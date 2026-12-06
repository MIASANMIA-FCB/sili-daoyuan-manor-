/**
 * 玄天仙庄 v1.8.0 全量预存待办队列（Pending Queue）与双向 MVU 同步对账引擎
 *
 * 核心机制（对齐《道渊》v5.6 ZOD 规范）：
 * 1. 面板点击即预存：所有建设、种田、炼丹、锻器、温养、投喂、赠礼操作全部进入 pendingOps，
 *    通过事件溯源投影（projectManorContext）实时计算冻结后的可用灵石、可用储物袋库存与预览等级，支持任意单条撤销与清空。
 * 2. 零输入框污染：绝不篡改玩家聊天输入框草稿；发送消息时通过 depth:1 瞬态提示词随下一轮正文自然演绎。
 * 3. 下一轮收尾自动对账与差值同步（Delta Sync）：
 *    - 炼丹/炼器常驻成功率按 syncedMvuBuffs 净差值同步进 MVU（保留正文奇遇涨点，绝不无限叠加）；
 *    - 炼丹/炼器开炉自动校准 次数+1 与 熟练度增长，满 100 自动晋升阶级（未入门→一阶→二阶…）并清零熟练度；
 *    - 对口百艺专精功法熟练度反哺（卡 99 待正文突破境界）；
 *    - 洞天每轮被动温养（修复法宝损耗度、温养主角灵力、神识、道心、驻守灵宠成长）；
 *    - 智能幂等防重扣/防漏改核账 + 按楼层快照（floorSnapshots）完美支持重roll（Swipe）与删楼回退。
 */

import {
  HALL_FACILITY_SLOTS,
  PLOT_SPIRIT_LEVELS,
  advanceCraftSkillObject,
  formatTierLabel,
} from './manorData.js';
import {
  applyCompactSnapshot,
  applySpiritStoneSpendToBag,
  creditSpiritStones,
  opCostLow,
  computeCraftSyncDelta,
  computeManorBonuses,
  extractCompactSnapshot,
  formatStoneCost,
  loadManorState,
  readSpiritStones,
  resolveManorAccessMode,
  sanitizeMissingEquippedItems,
  saveManorState,
} from './manorState.js';
import { applyFeatureOp, bindSupport, consumeSupport, finishFeatures, takeDew, takeRain } from './featureEngine.js';
import { notifyNewEventIfNeeded, planEventCommission, upgradeFallbackEventFromMessage } from './manorEventEngine.js';
import { companionPresence } from './hallCompanionEngine.js';
import { cacheCompanionProfiles, collectPendingProfileAuditBatch, recordProfiles } from './companionLoreReader.js';
import { dangerous, recordWhispers, workHall } from './companionWhisper.js';
import { draw, slotted, observeHeart } from './featureCommon.js';
import { applyGongfaProficiencyGain } from './gongfaEngine.js';
import { collectPendingMarketAuditBatch, recordMarketAppraisals } from './marketEngine.js';
import {
  getHostWindow,
  getLatestFloorCursor,
  getStateStorageKey,
  getSTContext,
  loadSettings,
  showToast,
  readCurrentMvuData,
  mutateMvuData,
  readLatestMvuData,
} from './stHostAdapter.js';

export const HALL_CN_NAMES = {
  field: '灵药园',
  alchemy: '炼丹房',
  forge: '炼器房',
  pets: '灵宠房',
  gift: '迎客亭',
};

const preTurnByChat = new Map();
const replayByFloor = new Map();
const settling = new Map();

export function stableRoll(state, key) {
  return draw(JSON.stringify([state.turnSerial || 0, key]));
}
let promptSyncHook = null;

export function registerPromptSyncHook(fn) {
  promptSyncHook = fn;
}

function notifyPromptSync() {
  if (typeof promptSyncHook === 'function') {
    try { promptSyncHook(); } catch {}
  }
}

function safeClone(obj) {
  try {
    return structuredClone(obj);
  } catch {
    return JSON.parse(JSON.stringify(obj ?? {}));
  }
}

function makeOpId() {
  return `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function deductBagItem(statData, itemName, qty = 1) {
  const bag = statData?.主角?.储物袋;
  if (!bag || typeof bag !== 'object') return false;
  const cur = Number(bag[itemName]?.数量 || 0);
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cur) || cur < qty - 1e-6) return false;
  const next = Number((cur - qty).toFixed(4));
  if (next <= 0) delete bag[itemName];
  else bag[itemName].数量 = next;
  return true;
}

function addBagItem(statData, itemName, qty = 1, desc = '') {
  if (!statData.主角) statData.主角 = {};
  if (!statData.主角.储物袋 || typeof statData.主角.储物袋 !== 'object') {
    statData.主角.储物袋 = {};
  }
  const bag = statData.主角.储物袋;
  const prev = bag[itemName];
  bag[itemName] = {
    描述: prev?.描述 || desc || '玄天仙庄产出灵物',
    数量: Math.max(0, Number(prev?.数量 || 0)) + qty,
  };
}

/**
 * 在克隆状态上单步推演一条预存操作（同时用于点击前校验、UI 乐观预览与回合结算）
 */
export function applySinglePendingOp(op, effState, effStat, options = {}) {
  if (!op || !op.type) return { ok: false, reason: '无效预存指令' };
  // 一单完整通过才替换投影。验货、扣石、一次性加成中途失败都不污染后续玉简。
  const { floorSnapshots, branchSnapshots, ...small } = effState;
  const state = safeClone(small);
  const stat = safeClone(effStat);
  try {
    const p = op.payload || {};
    const cost = opCostLow(p);
    if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(p.incomeLow ?? 0) || (p.incomeLow || 0) < 0)
      return {ok:false, reason:'玉简价款无效'};
    if (resolveManorAccessMode(state, stat).isInnate) state.unlockedCount = Math.max(2, state.unlockedCount);
    const feature = applyFeatureOp(op, state, stat, options);
    const res = feature || applyCoreOp(op, state, stat);
    if (!res.ok) return res;
    if (feature && !applySpiritStoneSpendToBag(stat, cost)) return {ok:false, reason:'可用灵石不足，需 ' + formatStoneCost(cost)};
    if (consumeSupport(op, state) === false) return {ok:false, reason:'本单依赖的伴修或临时加成已变更，请重新预存'};
    Object.assign(effState, state);
    Object.assign(effStat, stat);
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: String(e?.message || e) };
  }
}

function applyCoreOp(op, effState, effStat) {
  const p = op.payload || {};

  const used = [...(p.matsUsed || []), p.itemName].filter(Boolean);
  if (used.some(name => /^(下|中|上|极)品灵石$/.test(name)))
    return {ok:false, reason:'灵石不可作为普通耗材'};
  if (op.type !== 'unequip_facility' && used.some(name => slotted(effState, name))) return {ok:false, reason:'原物正在设施槽中使用，请先卸下'};
  switch (op.type) {
    case 'open_acquired_manor': {
      const cost = opCostLow(p);
      if (effState.acquiredOpened || effState.fortuneOpened) return { ok: false, reason: '随身洞府已开辟，无需重复消耗灵石' };
      if (!applySpiritStoneSpendToBag(effStat, cost)) {
        return { ok: false, reason: `可用灵石不足（开辟随身洞府需 ${formatStoneCost(cost)}）` };
      }
      effState.acquiredOpened = true;
      effState.unlockedCount = Math.max(1, Math.min(effState.unlockedCount || 1, 1));
      return { ok: true };
    }

    case 'unlock_plot': {
      const idx = Number(p.plotIdx);
      const cost = opCostLow(p);
      if (idx !== effState.unlockedCount || effState.unlockedCount >= 9) {
        return { ok: false, reason: '请按顺序依次开垦灵田' };
      }
      if (!applySpiritStoneSpendToBag(effStat, cost)) {
        return { ok: false, reason: `可用灵石不足（需 ${formatStoneCost(cost)}，请留意已预存冻结的灵石）` };
      }
      effState.unlockedCount++;
      effState.plots[idx].pendingNew = true;
      return { ok: true };
    }

    case 'upgrade_plot_spirit': {
      const idx = Number(p.plotIdx);
      const cost = opCostLow(p);
      const plot = effState.plots?.[idx];
      if (!plot || idx >= effState.unlockedCount) return { ok: false, reason: '该灵田尚未开垦' };
      if ((plot.spiritLv || 1) >= 5 || (p.nextLv && plot.spiritLv + 1 !== p.nextLv)) {
        return { ok: false, reason: '灵田灵力等级状态已变更' };
      }
      if (!applySpiritStoneSpendToBag(effStat, cost)) {
        return { ok: false, reason: `可用灵石不足（需 ${formatStoneCost(cost)}）` };
      }
      plot.spiritLv = (plot.spiritLv || 1) + 1;
      plot.pendingSpirit = true;
      return { ok: true };
    }

    case 'plant_herb': {
      const idx = Number(p.plotIdx);
      const plot = effState.plots?.[idx];
      if (!plot || idx >= effState.unlockedCount) return { ok: false, reason: '该灵田尚未开垦' };
      if (plot.herb) return { ok: false, reason: '该灵田已有灵植生长中' };
      if (!deductBagItem(effStat, p.itemName, 1)) {
        return { ok: false, reason: `储物袋可用「${p.itemName}」不足 1 份` };
      }
      plot.herb = {
        name: p.itemName,
        desc: p.itemDesc || '',
        tier: p.herbTier || 1,
        stage: 0,
        maxStage: p.maxStage || 3,
        mutated: false,
        plantedThisTurn: true,
      };
      return { ok: true };
    }

    case 'accel_plot': {
      const idx = Number(p.plotIdx);
      const cost = opCostLow(p);
      const plot = effState.plots?.[idx];
      const herb = plot?.herb;
      if (!herb || herb.stage >= herb.maxStage) {
        return { ok: false, reason: '该灵植已成熟或灵田为空，无需催熟' };
      }
      if (!applySpiritStoneSpendToBag(effStat, cost)) {
        return { ok: false, reason: `可用灵石不足（催熟需 ${formatStoneCost(cost)}）` };
      }
      herb.stage = Math.min(herb.maxStage, Number((herb.stage + 1).toFixed(2)));
      if (herb.stage >= herb.maxStage && !herb.mutated) {
        const bonus = takeDew(effState, plot);
        if (p.dewBonus != null && Number(p.dewBonus) !== Number(bonus || 0))
          return {ok:false, reason:'甘露加成已变，请重新预存催熟'};
      }
      if (herb.stage >= herb.maxStage && p.mutatedOnMature) {
        herb.mutated = true;
      }
      return { ok: true };
    }

    case 'harvest_plots': {
      const items = Array.isArray(p.harvestList) ? p.harvestList : [];
      if (!items.length) return { ok: false, reason: '无可采收的成熟灵植' };
      for (const h of items) {
        const plot = effState.plots?.[h.plotIdx];
        if (!plot?.herb || plot.herb.stage < plot.herb.maxStage) {
          return { ok: false, reason: `${plot?.name || ''}灵田尚未成熟` };
        }
      }
      let total = 0;
      for (const h of items) {
        effState.plots[h.plotIdx].herb = null;
        addBagItem(effStat, h.outName, h.yieldQty, h.outDesc);
        total += h.yieldQty;
      }
      effState.totalHarvested = (effState.totalHarvested || 0) + total;
      return { ok: true };
    }

    case 'uproot_plot': {
      const idx = Number(p.plotIdx);
      const plot = effState.plots?.[idx];
      if (!plot?.herb) return { ok: false, reason: '该灵田已为空置状态' };
      plot.herb = null;
      return { ok: true };
    }

    case 'upgrade_building': {
      const hallId = p.hallId;
      const cost = opCostLow(p);
      const curLv = effState.buildings?.[hallId] || 1;
      if (curLv >= 5 || (p.nextLv && curLv + 1 !== p.nextLv)) {
        return { ok: false, reason: '殿宇等级已变更或已达极境' };
      }
      if (!applySpiritStoneSpendToBag(effStat, cost)) {
        return { ok: false, reason: `可用灵石不足（晋升需 ${formatStoneCost(cost)}）` };
      }
      effState.buildings[hallId] = curLv + 1;
      return { ok: true };
    }

    case 'upgrade_facility': {
      const { hallId, slotId } = p;
      const cost = opCostLow(p);
      const fac = effState.facilities?.[hallId]?.[slotId];
      if (!fac || fac.equipped || fac.tier >= 9 || (p.nextTier && fac.tier + 1 !== p.nextTier)) {
        return { ok: false, reason: '设施状态已变更或已装备自定义器物' };
      }
      if (!applySpiritStoneSpendToBag(effStat, cost)) {
        return { ok: false, reason: `可用灵石不足（升阶需 ${formatStoneCost(cost)}）` };
      }
      fac.tier += 1;
      return { ok: true };
    }

    case 'equip_facility': {
      const { hallId, slotId, item } = p;
      const fac = effState.facilities?.[hallId]?.[slotId];
      if (!fac || !item?.name) return { ok: false, reason: '无效设施槽位或器物' };
      // v1.9.1 防一物分身重装锁：同一实物同一时刻仅可镇守一处设施槽
      for (const [hId, slots] of Object.entries(effState.facilities || {})) {
        for (const [sId, sObj] of Object.entries(slots || {})) {
          if (sObj?.equipped?.name === item.name && !(hId === hallId && sId === slotId)) {
            return {
              ok: false,
              reason: `「${item.name}」当前正安置在${HALL_CN_NAMES[hId] || hId}，请先卸下后再移置他殿`,
            };
          }
        }
      }
      const inArt = Boolean(effStat?.主角?.器物?.[item.name] && effStat.主角.器物[item.name].状态 !== '已损毁');
      const inBag = Number(effStat?.主角?.储物袋?.[item.name]?.数量 || 0) > 0;
      if ((item.source === 'artifact' && !inArt) || (item.source === 'bag' && !inBag) || (!inArt && !inBag)) {
        return { ok: false, reason: `器物栏或储物袋中已不存在可用的「${item.name}」` };
      }
      fac.equipped = safeClone(item);
      return { ok: true };
    }

    case 'unequip_facility': {
      const { hallId, slotId } = p;
      const fac = effState.facilities?.[hallId]?.[slotId];
      if (!fac || !fac.equipped) return { ok: false, reason: '该槽位当前未装配原物' };
      fac.equipped = null;
      return { ok: true };
    }

    case 'alchemy_brew': {
      const mats = Array.isArray(p.matsUsed) ? p.matsUsed : [];
      if (!mats.length) return { ok: false, reason: '未选择真实炼丹药材' };
      for (const m of mats) {
        if (Number(effStat?.主角?.储物袋?.[m]?.数量 || 0) < 1) {
          return { ok: false, reason: `储物袋可用药材「${m}」不足 1 份（请检查是否已被其他预存占用）` };
        }
      }
      for (const m of mats) if (!deductBagItem(effStat, m, 1)) return {ok:false, reason:'重复选材超过现有库存'};
      return { ok: true };
    }

    case 'forge_craft': {
      const mats = Array.isArray(p.matsUsed) ? p.matsUsed : [];
      if (!mats.length) return { ok: false, reason: '未选择真实锻造灵材' };
      for (const m of mats) {
        if (Number(effStat?.主角?.储物袋?.[m]?.数量 || 0) < 1) {
          return { ok: false, reason: `储物袋可用灵材「${m}」不足 1 份（请检查是否已被其他预存占用）` };
        }
      }
      for (const m of mats) if (!deductBagItem(effStat, m, 1)) return {ok:false, reason:'重复选材超过现有库存'};
      return { ok: true };
    }

    case 'temper_artifact': {
      const art = effStat?.主角?.器物?.[p.artifactName];
      if (!art) return { ok: false, reason: `器物栏未找到「${p.artifactName}」` };
      const curWear = Math.max(0, Math.min(100, Number(art.损耗度 || 0)));
      const dec = Math.max(5, Number(p.repairAmount) || 8);
      art.损耗度 = Math.max(0, curWear - dec);
      if (art.损耗度 === 0 && art.状态 !== '已损毁') art.状态 = '正常';
      return { ok: true };
    }

    case 'toggle_pet': {
      const { petName, mode } = p;
      if (!effStat?.灵宠?.[petName] && mode === 'station') {
        return { ok: false, reason: `灵宠栏未找到「${petName}」` };
      }
      const idx = effState.stationedPets.indexOf(petName);
      if (mode === 'recall') {
        if (idx < 0) return { ok: false, reason: `「${petName}」当前未在驻守中` };
        effState.stationedPets.splice(idx, 1);
      } else {
        if (idx >= 0) return { ok: false, reason: `「${petName}」已在驻守队列中` };
        const curBonuses = computeManorBonuses(effState, effStat);
        if (effState.stationedPets.length >= curBonuses.maxPetSlots) {
          return { ok: false, reason: `驻守席位已满（最多 ${curBonuses.maxPetSlots} 席）` };
        }
        effState.stationedPets.push(petName);
      }
      return { ok: true };
    }

    case 'feed_pet': {
      const { petName, itemName, addFavor = 0, addMp = 0, addExp = 0 } = p;
      const pet = effStat?.灵宠?.[petName];
      if (!pet) return { ok: false, reason: `未找到灵宠「${petName}」` };
      if (!deductBagItem(effStat, itemName, 1)) {
        return { ok: false, reason: `储物袋可用「${itemName}」不足 1 份` };
      }
      pet.亲密度 = Math.min(100, (Number(pet.亲密度 || 0) || 0) + addFavor);
      pet.灵力 = Math.min(100, (Number(pet.灵力 || 0) || 0) + addMp);
      pet.修为 = Math.min(100, (Number(pet.修为 || 0) || 0) + addExp);
      return { ok: true };
    }

    case 'send_gift': {
      const { itemName, qty = 1 } = p;
      const source = String(p.recKey || '').split(':')[0];
      if (source && !effStat[source]?.[p.recName] && !(source === '人物' && effStat.NPC?.[p.recName]))
        return {ok:false, reason:'赠礼对象已经离开或身份变更'};
      if (!deductBagItem(effStat, itemName, qty)) {
        return { ok: false, reason: `储物袋可用「${itemName}」不足 ${qty} 份` };
      }
      return { ok: true };
    }

    default:
      return { ok: false, reason: `未知预存类型: ${op.type}` };
  }
}

/**
 * 投影当前有效上下文（原始状态 + 预存操作回放 + 炼丹/炼器差值计算）
 */
export function projectManorContext(committedStateInput = null, rawStatInput = null) {
  const rawMvu = rawStatInput ? { stat_data: rawStatInput } : (readLatestMvuData() || { stat_data: {} });
  const rawStat = rawMvu.stat_data || {};
  const committed = safeClone(committedStateInput || loadManorState());

  // 若正文中某件已装备的原物已经损毁/消失，安全卸下
  const unequippedMissing = sanitizeMissingEquippedItems(committed, rawStat);
  // 投影只读。流式生成、正文已扣原物、宿主暂时无变量均不得抹去存档待办。
  const effState = safeClone(committed);
  const effStat = safeClone(rawStat);
  const validOps = [];
  effState.pendingOps = [];
  const invalidatedOps = [];

  for (const op of committed.pendingOps || []) {
    const res = applySinglePendingOp(op, effState, effStat);
    if (res.ok) { validOps.push(op); effState.pendingOps.push(op); }
    else invalidatedOps.push({ op, reason: res.reason });
  }

  const accessMode = resolveManorAccessMode(effState, effStat);
  if (accessMode.isInnate && effState.unlockedCount < 2) {
    effState.unlockedCount = 2;
  }
  const effBonuses = computeManorBonuses(effState, effStat);
  const craftSync = accessMode.isOpened
    ? computeCraftSyncDelta(rawStat, committed.syncedMvuBuffs, effBonuses)
    : {
        alchemy: { intrinsicBase: Number(rawStat?.主角?.炼丹?.成功率 || 0), manorBuff: 0, targetMvu: Number(rawStat?.主角?.炼丹?.成功率 || 0), delta: 0 },
        forge: { intrinsicBase: Number(rawStat?.主角?.炼器?.成功率 || 0), manorBuff: 0, targetMvu: Number(rawStat?.主角?.炼器?.成功率 || 0), delta: 0 },
      };

  if (!effStat.主角) effStat.主角 = {};
  if (!effStat.主角.炼丹 || typeof effStat.主角.炼丹 !== 'object') {
    effStat.主角.炼丹 = { 阶级: '未入门', 熟练度: 0, 成功率: 0, 次数: 0 };
  }
  if (!effStat.主角.炼器 || typeof effStat.主角.炼器 !== 'object') {
    effStat.主角.炼器 = { 阶级: '未入门', 熟练度: 0, 成功率: 0, 次数: 0 };
  }
  effStat.主角.炼丹.成功率 = craftSync.alchemy.targetMvu;
  effStat.主角.炼器.成功率 = craftSync.forge.targetMvu;

  const rawStones = readSpiritStones(rawStat);
  const effStones = readSpiritStones(effStat);
  const frozenLow = validOps.reduce((acc, op) => acc + opCostLow(op.payload), 0);
  const incomeLow = validOps.reduce((acc, op) => acc + (op.payload?.incomeLow || 0), 0);

  const autoSyncItems = [];
  if (craftSync.alchemy.delta !== 0) {
    const sign = craftSync.alchemy.delta > 0 ? '+' : '';
    autoSyncItems.push(`丹道成功率 ${sign}${craftSync.alchemy.delta}%（同步至 ${craftSync.alchemy.targetMvu}%）`);
  }
  if (craftSync.forge.delta !== 0) {
    const sign = craftSync.forge.delta > 0 ? '+' : '';
    autoSyncItems.push(`器道成功率 ${sign}${craftSync.forge.delta}%（同步至 ${craftSync.forge.targetMvu}%）`);
  }

  return {
    rawMvu,
    rawStat,
    committedState: committed,
    state: effState,
    stat: effStat,
    hero: effStat.主角 || {},
    rawStones,
    stones: effStones,
    frozenLow, incomeLow, invalidatedOps, unequippedMissing,
    frozenMid: frozenLow / 100,
    accessMode,
    bonuses: effBonuses,
    craftSync,
    pendingOps: validOps,
    autoSyncItems,
    hasPendingWork: validOps.length > 0 || autoSyncItems.length > 0,
  };
}

export function capturePreTurnBaseline(sent = true) {
  const mvu = readLatestMvuData();
  if (!mvu?.stat_data) return null;
  const cursor = getLatestFloorCursor();
  const curState = loadManorState();
  if (sent && Array.isArray(curState.pendingOps)) {
    let rolledAny = false;
    for (const op of curState.pendingOps) {
      if ((op.type === 'alchemy_brew' || op.type === 'forge_craft') && !op.payload?.fixedRolls) {
        ensureOpCraftRolls(op, true);
        rolledAny = true;
      }
    }
    if (rolledAny) {
      const snap = curState.floorSnapshots?.[String(cursor.msgId)];
      if (snap && cursor.msgId === curState.lastSettledMsgId && cursor.swipeId === curState.lastSettledSwipeId) {
        snap.pendingOps = safeClone(curState.pendingOps);
      }
      saveManorState(curState);
    }
  }
  const projected = projectManorContext(curState, mvu.stat_data);
  const profileAuditBatch = projected.accessMode.isOpened ? collectPendingProfileAuditBatch(projected.state, mvu.stat_data) : [];
  const marketAuditBatch = projected.accessMode.isOpened ? collectPendingMarketAuditBatch(projected.state, mvu.stat_data) : [];
  const eventCommission = projected.accessMode.isOpened
    ? planEventCommission(projected.state, mvu.stat_data, {
        opened: true,
        ordinary: projected.accessMode.isOrdinary,
        ops: projected.pendingOps,
      })
    : null;
  const baseline = {
    sent,
    orderIds: curState.pendingOps.map(op=>op.id),
    cursorKey: cursor.key,
    msgId: cursor.msgId,
    statData: safeClone(mvu.stat_data),
    anchorId: curState.lastSettledMsgId,
    anchorSwipe: curState.lastSettledSwipeId,
    profileAuditBatch: safeClone(profileAuditBatch),
    marketAuditBatch: safeClone(marketAuditBatch),
    eventCommission: safeClone(eventCommission),
    ts: Date.now(),
  };
  preTurnByChat.set(getStateStorageKey(), baseline);
  return baseline;
}

// 同步本楼已编辑的待办列表，使返回到原 AI 楼层时也能继续原队列。
function savePendingRevision(state) {
  const cursor = getLatestFloorCursor();
  const snap = state.floorSnapshots?.[String(cursor.msgId)];
  if (snap && cursor.msgId === state.lastSettledMsgId && cursor.swipeId === state.lastSettledSwipeId) {
    snap.pendingOps = safeClone(state.pendingOps);
  }
  if (snap && state.branchSnapshots?.[cursor.key]) state.branchSnapshots[cursor.key] = safeClone(snap);
  saveManorState(state);
  const prior = preTurnByChat.get(getStateStorageKey());
  // 仅当顶层确为玩家刚发出的在途消息（cursor.isUser）时保留本轮发送前快照；若 AI 回复已在顶层，立即刷新基准以免旧 sentIds 误拦截新预存！
  if (!(prior?.sent && cursor.isUser && cursor.msgId > prior.anchorId)) capturePreTurnBaseline(false);
}

function editingDuringWrite() {
  const busy = settling.has(getStateStorageKey());
  if (busy) showToast('仙庄正在交割，请稍后再试', 'info');
  return busy;
}

export function enqueuePendingOp({ type, label, category = 'manor', payload = {} }) {
  if (editingDuringWrite()) return {ok:false, reason:"交割进行中"};
  const state = loadManorState();
  const projected = projectManorContext(state);

  const op = {
    id: makeOpId(),
    ts: Date.now(),
    type,
    category,
    label,
    payload: safeClone(payload),
  };
  if (projected.invalidatedOps.length) return {ok:false, reason:'有待核对的旧玉简，请先检查或撤销'};
  if (!projected.accessMode.isOpened && type !== 'open_acquired_manor') return {ok:false, reason:'仙庄尚未开辟'};
  try { bindSupport(op, projected.state, projected.stat); }
  catch (e) { return {ok:false, reason:String(e?.message || e)}; }
  ensureOpCraftRolls(op, false);

  const testState = safeClone(projected.state);
  const testStat = safeClone(projected.stat);
  const check = applySinglePendingOp(op, testState, testStat);
  if (!check.ok) {
    return { ok: false, reason: check.reason };
  }

  // 若存档尚未锚定初始楼层，立即记录当前楼层基准，确保下一轮正常识别为新楼层推进
  const cursor = getLatestFloorCursor();
  if (state.lastSettledMsgId < 0 && cursor.msgId >= 0) {
    state.lastSettledMsgId = cursor.msgId;
    state.lastSettledSwipeId = cursor.swipeId;
    state.floorSnapshots[String(cursor.msgId)] = extractCompactSnapshot(state);
  }

  state.pendingOps = [...projected.pendingOps, op];
  savePendingRevision(state);
  notifyPromptSync();
  return { ok: true, op, totalPending: state.pendingOps.length };
}

export function removePendingOp(opId) {
  if (editingDuringWrite()) return {removed:false, pruned:[]};
  const state = loadManorState();
  const beforeLen = state.pendingOps.length;
  const remaining = state.pendingOps.filter(x => x.id !== opId);
  if (remaining.length === beforeLen) return { removed: false, pruned: [] };

  const rawStat = readLatestMvuData()?.stat_data || {};
  const testState = safeClone(state);
  testState.pendingOps = [];
  const testStat = safeClone(rawStat);
  const kept = [];
  const pruned = [];

  // 撤销本轮辟界后，所有庄内操作都以开庄为前提，即使甲田本身仍可通过地块校验。
  const removedGate = state.pendingOps.some(op => op.id === opId && op.type === 'open_acquired_manor');
  for (const op of remaining) {
    if (removedGate && op.type !== 'open_acquired_manor' && !resolveManorAccessMode(testState, testStat).isOpened) {
      pruned.push(op.label);
      continue;
    }
    const res = applySinglePendingOp(op, testState, testStat);
    if (res.ok) { kept.push(op); testState.pendingOps.push(op); }
    else pruned.push(op.label);
  }

  state.pendingOps = kept;
  savePendingRevision(state);
  notifyPromptSync();
  return { removed: true, pruned, totalPending: kept.length };
}

export function clearAllPendingOps() {
  if (editingDuringWrite()) return {cleared:0};
  const state = loadManorState();
  const count = state.pendingOps.length;
  state.pendingOps = [];
  savePendingRevision(state);
  notifyPromptSync();
  return { cleared: count };
}

const summaries = {
  open_acquired_manor:'炼化芥子道胚，开辟随身洞府', unlock_plot:'开垦灵田',
  upgrade_plot_spirit:'提纯田中灵气', plant_herb:'播种灵植', accel_plot:'引灵催熟',
  harvest_plots:'采收灵草', uproot_plot:'清理药畦', upgrade_building:'晋升殿宇',
  upgrade_facility:'精炼设施', equip_facility:'装配设施', unequip_facility:'收回设施',
  alchemy_brew:'开炉炼丹', forge_craft:'开炉炼器', temper_artifact:'温养器物',
  toggle_pet:'照看灵宠', feed_pet:'投喂灵宠', send_gift:'执笺赠礼',
  market_sale:'交割坊市货物', guard_prepare:'筹备护道', event_choice:'处理洞天机缘', seat_change:'安排殿中伴修',
};

export function summarizePendingForQuickAdvance(projected = null) {
  const ctx = projected || projectManorContext();
  const parts = [...new Set(ctx.pendingOps.filter(o=>o.payload?.choice !== 'skip' && o.type!=='seat_change').map(o => summaries[o.type] || '处置庄务'))];
  return parts.slice(0,4).join('、') || (ctx.autoSyncItems.length ? '调和洞天灵机' : '');
}

function craftRate(payload) {
  return Math.min(99, Math.max(0, Math.round((Number(payload?.successRate) || 0) + (Number(payload?.fireBonus) || 0))));
}

function randomD100() {
  try {
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / 100) * 100;
      let v = 0;
      do {
        globalThis.crypto.getRandomValues(buf);
        v = buf[0];
      } while (v >= limit);
      return (v % 100) + 1;
    }
  } catch {}
  return Math.floor(Math.random() * 100) + 1;
}

export function rollCraftFate(type, payload = {}, customRng = null) {
  const d100 = typeof customRng === 'function' ? customRng : randomD100;
  const rate = craftRate(payload);
  const successRoll = Math.max(1, Math.min(100, Math.round(d100())));
  const successPassed = successRoll <= rate;

  if (type === 'alchemy_brew') {
    const doublePct = Math.min(95, Math.max(0, Math.round(Number(payload.doublePillChance) || 0)));
    const qualityPct = Math.max(0, Math.round(Number(payload.qualityPct) || 0));
    const protectPct = Math.min(90, Math.max(0, Math.round(Number(payload.protectHerbChance) || 0)));
    const doubleRoll = Math.max(1, Math.min(100, Math.round(d100())));
    const qualityRoll = Math.max(1, Math.min(100, Math.round(d100())));
    const protectRoll = Math.max(1, Math.min(100, Math.round(d100())));
    const pillQty = doublePct > 0 && doubleRoll <= doublePct ? 2 : 1;
    const extTh = qualityPct > 0 ? Math.min(65, 5 + Math.round(qualityPct * 0.45)) : 5;
    const highTh = Math.min(95, 28 + Math.round(qualityPct * 0.72));
    const midTh = Math.min(100, highTh + 40);
    const qualityLabel =
      qualityRoll <= extTh
        ? '极品·凝生丹纹'
        : qualityRoll <= highTh
          ? '上品'
          : qualityRoll <= midTh
            ? '中品'
            : '下品';
    const protectTriggered = protectPct > 0 && protectRoll <= protectPct;
    return {
      rate,
      successRoll,
      successPassed,
      doublePct,
      doubleRoll,
      pillQty,
      qualityPct,
      qualityRoll,
      qualityLabel,
      protectPct,
      protectRoll,
      protectTriggered,
    };
  }

  const protectPct = Math.min(90, Math.max(0, Math.round(Number(payload.protectMatChance) || 0)));
  const qualityRoll = Math.max(1, Math.min(100, Math.round(d100())));
  const protectRoll = Math.max(1, Math.min(100, Math.round(d100())));
  const qualityBonus = Math.max(0, Math.round((rate - 30) * 0.6));
  const extTh = Math.min(55, 5 + Math.round(qualityBonus * 0.45));
  const highTh = Math.min(92, 28 + Math.round(qualityBonus * 0.7));
  const qualityLabel =
    qualityRoll <= extTh ? '极品' : qualityRoll <= highTh ? '上品' : qualityRoll <= 90 ? '中品' : '下品';
  const protectTriggered = protectPct > 0 && protectRoll <= protectPct;
  return {
    rate,
    successRoll,
    successPassed,
    qualityRoll,
    qualityLabel,
    protectPct,
    protectRoll,
    protectTriggered,
  };
}

function ensureOpCraftRolls(op, forceRefresh = false) {
  if (!op || (op.type !== 'alchemy_brew' && op.type !== 'forge_craft')) return null;
  const p = op.payload || (op.payload = {});
  if (p.fixedRolls && p.craftRolls) return p.craftRolls;
  if (!p.craftRolls || forceRefresh || p.craftRolls.rate !== craftRate(p)) {
    p.craftRolls = rollCraftFate(op.type, p);
  }
  return p.craftRolls;
}

function extractReplyBody(msg) {
  if (!msg || typeof msg !== 'object') return '';
  return String(msg.swipes?.[msg.swipe_id ?? 0] ?? msg.mes ?? '');
}

function didMvuMutateTurn(baselineStat, sd, matsUsed = []) {
  if (String(sd?.世界?.当前时间 || '') !== String(baselineStat?.世界?.当前时间 || '')) return true;
  const baseBag = baselineStat?.主角?.储物袋 || {};
  const curBag = sd?.主角?.储物袋 || {};
  for (const m of matsUsed) {
    if (Number(curBag[m]?.数量 || 0) !== Number(baseBag[m]?.数量 || 0)) return true;
  }
  return false;
}

function didAlchemySucceed(brew, baselineStat, sd, msg) {
  const baseBag = baselineStat?.主角?.储物袋 || {};
  const curBag = sd?.主角?.储物袋 || {};
  const pName = String(brew?.pillName || '').trim();
  if (pName) {
    for (const [k, v] of Object.entries(curBag)) {
      if (k === pName || k.includes(pName)) {
        if (Number(v?.数量 || 0) > Number(baseBag[k]?.数量 || 0)) return true;
      }
    }
  }
  const body = extractReplyBody(msg);
  if (/炸炉|成灰|焦黑|炼制失败|炼丹失败|功亏一篑|反噬|尽毁|未成/.test(body)) return false;
  if (/丹成|成丹|出炉/.test(body) && !/未成|未能|失败/.test(body)) return true;
  if (didMvuMutateTurn(baselineStat, sd, brew?.matsUsed)) {
    return false;
  }
  if (brew?.fixedRolls && brew?.craftRolls) {
    return Boolean(brew.craftRolls.successPassed);
  }
  return craftRate(brew) >= 55;
}

function didForgeSucceed(fc, baselineStat, sd, msg) {
  const baseGear = baselineStat?.主角?.器物 || {};
  const curGear = sd?.主角?.器物 || {};
  const baseBag = baselineStat?.主角?.储物袋 || {};
  const curBag = sd?.主角?.储物袋 || {};
  const tName = String(fc?.targetName || '').trim();
  if (tName) {
    for (const k of Object.keys(curGear)) {
      if ((k === tName || k.includes(tName)) && !baseGear[k]) return true;
    }
    for (const [k, v] of Object.entries(curBag)) {
      if (k === tName || k.includes(tName)) {
        if (Number(v?.数量 || 0) > Number(baseBag[k]?.数量 || 0)) return true;
      }
    }
  }
  const body = extractReplyBody(msg);
  if (/炸炉|碎裂|成灰|崩裂|锻造失败|炼器失败|功亏一篑|反噬|尽毁|未成/.test(body)) return false;
  if (/器成|成器|出炉|锻成/.test(body) && !/未成|未能|失败/.test(body)) return true;
  if (didMvuMutateTurn(baselineStat, sd, fc?.matsUsed)) {
    return false;
  }
  if (fc?.fixedRolls && fc?.craftRolls) {
    return Boolean(fc.craftRolls.successPassed);
  }
  return craftRate(fc) >= 55;
}
// The craft order owns the lesson even if the player changes seats later in the same queue.
// Ordinary proficiency is written by the card or estimated below. A completed promotion resets both.
function mentorGain(orders,stat) {
  return orders.reduce((sum,p)=>sum+(p.assistant && companionPresence(stat,p.assistant)==='active'
    ? Math.max(0,Math.min(8,Math.trunc(p.mentorExpBonus||0))) : 0),0);
}
function storyText(text) {
  // 玩家自填的赠礼话术、旧模板和物品描述也可能带有面板数字。
  return String(text || '').replace(/[+＋−-]?\d+(?:\.\d+)?\s*[%％]/gu, '些许')
    .replace(/[×x]?\s*[+＋−-]?\d+(?:\.\d+)?/gu,'若干');
}

export function buildTurnSyncPrompt(projected = null, options = {}) {
  const ctx = projected || projectManorContext();
  const { craftSync, accessMode } = ctx;
  const pendingOps = ctx.pendingOps.filter(o=>o.payload?.choice !== 'skip');
  if (!accessMode?.isOpened || (!pendingOps.length && !craftSync.alchemy.delta && !craftSync.forge.delta)) return '';
  const standalone = Boolean(options?.standalone);
  const prose = [], ledger = [];
  for (const op of pendingOps) {
    const p = op.payload || {};
    if (op.type==='seat_change') continue;
    const mats = (p.matsUsed || []).join('、');
    const gf = p.gongfaName ? '，运转《' + p.gongfaName + '》' : '';
    const rate = craftRate(p);
    switch (op.type) {
      case 'open_acquired_manor':
        prose.push('【芥子辟界】取灵石购置并炼化芥子道胚，初辟随身洞府，诸殿初具雏形。');
        break;
      case 'alchemy_brew': {
        const rolls = ensureOpCraftRolls(op, false);
        const primaryHerb = p.matsUsed?.[0] || '主药';
        const protVetoNote =
          rolls.protectPct > 0
            ? rolls.protectTriggered
              ? `护药骰 ${rolls.protectRoll}/100 ≤ 护药率 ${rolls.protectPct}% 生效，保住 1 份「${primaryHerb}」免毁`
              : `护药骰 ${rolls.protectRoll}/100 > 护药率 ${rolls.protectPct}% 未触发，耗材全损`
            : '无护药加成，耗材全损';
        prose.push(
          '【开炉炼丹】在' +
            (p.hallTierName || '丹房') +
            '催动' +
            (p.cauldronDesc || '丹炉') +
            '与' +
            (p.fireDesc || '炉火') +
            gf +
            '，投入' +
            mats +
            '尝试开炉炼制' +
            (p.tier ? formatTierLabel(p.tier) : '') +
            p.pillName +
            '。',
        );
        if (rolls.successPassed) {
          ledger.push(
            `【天道百艺随机检定（遵词条22与239）】先经 <logic_check> 衡平审查核验主角当前丹道阶级、灵力神识状态与环境：若属严重越阶强炼或灵力枯竭，由天道一票否决判炸炉反噬（${protVetoNote}）；仅在衡平核验通过时，严格按本炉天道真随机签点结算——成败骰 ${rolls.successRoll}/100（本炉成功率 ${rate}%，检定【成丹】）、双丹骰 ${rolls.doubleRoll}/100（双丹率 ${rolls.doublePct}%，产出【${rolls.pillQty}粒】）、品相骰 ${rolls.qualityRoll}/100（丹纹加成 +${rolls.qualityPct}%，成色【${rolls.qualityLabel}】）。成丹写入主角.储物袋，标清丹名、品级、粒数和实物单位。`,
          );
        } else {
          ledger.push(
            `【天道百艺随机检定（遵词条22与239）】本炉天道真随机签点已落定——成败骰 ${rolls.successRoll}/100（高于本炉成功率 ${rate}%，火候失控判定【炸炉失败】，严禁放水判成！）；${protVetoNote}（耗材核销与护药免扣由仙庄收尾对账执行）。正文中请如实演绎炉火失控功亏一篑之险况，切勿往储物袋写入成丹。`,
          );
        }
        break;
      }
      case 'forge_craft': {
        const rolls = ensureOpCraftRolls(op, false);
        const primaryMat = p.matsUsed?.[0] || '主材';
        const protVetoNote =
          rolls.protectPct > 0
            ? rolls.protectTriggered
              ? `护材骰 ${rolls.protectRoll}/100 ≤ 护材率 ${rolls.protectPct}% 生效，保住 1 份「${primaryMat}」免毁`
              : `护材骰 ${rolls.protectRoll}/100 > 护材率 ${rolls.protectPct}% 未触发，灵材全损`
            : '无护材加成，灵材全损';
        prose.push(
          '【开炉炼器】在' +
            (p.hallTierName || '器房') +
            '借' +
            (p.anvilDesc || '锻台') +
            '和' +
            (p.flameDesc || '炉火') +
            gf +
            '，以' +
            mats +
            '尝试开炉锻造' +
            p.targetName +
            '。',
        );
        if (rolls.successPassed) {
          ledger.push(
            `【天道百艺随机检定（遵词条22与239）】先经 <logic_check> 衡平审查核验主角当前炼器阶级、灵力神识状态与环境：若属严重越阶强锻或灵力枯竭，由天道一票否决判炸炉损材（${protVetoNote}）；仅在衡平核验通过时，严格按本炉天道真随机签点结算——成败骰 ${rolls.successRoll}/100（本炉成功率 ${rate}%，检定【成器】）、品相骰 ${rolls.qualityRoll}/100（成色倾向【${rolls.qualityLabel}】）。成器按原卡写入主角.器物，含等级、类型、损耗度、状态和描述。`,
          );
        } else {
          ledger.push(
            `【天道百艺随机检定（遵词条22与239）】本炉天道真随机签点已落定——成败骰 ${rolls.successRoll}/100（高于本炉成功率 ${rate}%，器胚崩裂判定【锻造失败】，严禁放水判成！）；${protVetoNote}（灵材核销与护材免扣由仙庄收尾对账执行）。正文中请如实演绎器胚损毁之景，切勿往主角.器物写入新器物。`,
          );
        }
        break;
      }
      case 'send_gift': {
        const source = String(p.recKey || '').split(':')[0];
        const field = source === '道侣' ? '亲密' : source === '灵宠' ? '亲密度' : '好感';
        prose.push('【迎客亭】取出「' + p.itemName + '」赠予' + p.recName + '，按其性格与' + (p.moodLabel || '赠礼') + '态度描写反应。话意可化用「' + (p.dialogue || '') + '」。');
        ledger.push('赠礼数量 ' + (p.qty || 1) + '，按词条227更新 ' + source + '.' + p.recName + '.' + field + ' 等实际字段，已有同名玉简同步其好感度与关系，保留历史记录。');
        break;
      }
      case 'feed_pet':
        prose.push('取「' + p.itemName + '」喂养' + p.petName + '。');
        ledger.push('灵宠.' + p.petName + '由仙庄结算亲密度 +' + p.addFavor + '、灵力 +' + p.addMp + '、修为 +' + p.addExp + '。');
        break;
      case 'temper_artifact': prose.push('引灵脉温养「' + p.artifactName + '」。'); break;
      case 'plant_herb': prose.push('种下「' + p.itemName + '」。'); break;
      case 'harvest_plots': prose.push('采收' + p.harvestList.map(h=>h.outName).join('、') + '。'); break;
      case 'equip_facility': {
        const hallName = HALL_CN_NAMES[p.hallId] || '洞天殿宇';
        const slotName =
          p.slotName ||
          (HALL_FACILITY_SLOTS[p.hallId] || []).find((s) => s.id === p.slotId)?.slotName ||
          '设施槽';
        const itemName = p.item?.name || '器物';
        prose.push(
          `将「${itemName}」安置入随身仙庄${hallName}「${slotName}」引洞天灵脉镇守温养（遇敌斗法时仍可随心念随时召出御敌）。`,
        );
        ledger.push(
          `器物「${itemName}」现已安置入随身仙庄${hallName}${slotName}，请顺势在变量更新中同步更新该器物在 主角.器物 中的当前状态（体现镇守仙庄且随念可召，切勿将其从器物栏删除或标为损毁）。`,
        );
        break;
      }
      case 'unequip_facility': {
        const hallName = HALL_CN_NAMES[p.hallId] || '洞天殿宇';
        const prevName = p.prevName || p.itemName || '器物';
        prose.push(`将「${prevName}」自随身仙庄${hallName}撤回随身收管。`);
        ledger.push(`器物「${prevName}」已自仙庄设施位收回随身（未在仙庄驻守），请顺势在变量更新中将其状态恢复为常规可用。`);
        break;
      }
      case 'event_choice':
        if (p.effect === 'major_clue' && p.quest) {
          prose.push('【紫气天机】' + (p.narrative || '') + ' 请顺势在正文中自然引出此桩机缘异象与前路凶险征兆（严守词条九等价交换铁律：本轮仅揭示线索与考验端倪，严禁当场直接赐予终极宝物）。');
          ledger.push('玩家已接下紫气天机引子，请在 <JSONPatch> 中向 /机遇/' + p.quest.title + ' 新增条目（难度：' + p.quest.difficulty + '，目标：' + p.quest.goal + '，机缘：' + p.quest.reward + '，引言：' + p.quest.quote + '），若本轮正文已润色更佳措辞可微调但须保留同名键且引言不少于三十字。');
        }
        break;
      default:
        if (!p.narrative) prose.push([summaries[op.type],p.nextName || p.slotName || p.petName || p.herbName].filter(Boolean).join(' · '));
    }
    const inPerson=p.assistant && companionPresence(ctx.stat||{},p.assistant)==='active';
    // Recheck at send time. Old v1.7.0 craft orders may still contain an unmarked, face-to-face line.
    const isMajorEvent = op.type === 'event_choice' && p.effect === 'major_clue' && p.quest;
    if (!isMajorEvent && p.narrative && (!workHall[op.type] || !p.assistant || (inPerson && !dangerous(ctx.stat)))) prose.push(p.narrative);
    if (inPerson && p.mentorExpBonus) ledger.push('高阶指点 · '+p.assistant+'令本炉额外熟练度 +'+p.mentorExpBonus+'，由仙庄单独结算。变量补丁只记通常所得，严禁重复加入指点。');
    if (p.details) ledger.push(p.details);
    if (opCostLow(p)) ledger.push((summaries[op.type] || '庄务') + '冻结 ' + formatStoneCost(opCostLow(p)) + '，由仙庄扣付。');
  }
  for (const [kind, title] of [['alchemy','炼丹'],['forge','炼器']]) {
    if (craftSync[kind].delta) ledger.push(title + '常驻成功率目标 ' + craftSync[kind].targetMvu + '%，由仙庄差量同步，勿手动叠加。');
  }
  if (pendingOps.some(o=>['alchemy_brew','forge_craft'].includes(o.type))) {
    ledger.push('依成败更新对应炼丹或炼器次数与熟练度。每炉次数 +1，成功 +20～30，失败 +1～5，满100升阶清零。精确更新子路径。');
  }
  if (!prose.length) return ledger.length ? ['【仅供结算，禁止照抄进正文】',...ledger].join('\n') : '';
  if (standalone) {
    return [
      '[玄天仙庄·本轮剧情交割引子]',
      '正文严禁播报任何百分比、加减数字或面板数值。将变化写作灵气、心绪、炉火与道韵体感。',
      '随本轮自然演绎' + accessMode.narrativeVenue + '庶务，建设采种可略写。',
      ...prose.map(text => '- ' + storyText(text)),
      ...(ledger.length ? ['【仅供原卡状态同步，禁止照抄进正文】', ...ledger.map(text => '- ' + text)] : []),
      '四品灵石交割、预存原物耗用、采收入袋、被动温养、伴修和奇遇固定效果均由仙庄收尾写入，勿重复增删。不得新增仙庄私有变量，也无需输出任何仙庄专用标签。',
    ].join('\n');
  }
  return [
    '[玄天仙庄·本轮预存事务与MVU同步单]',
    '正文严禁播报任何百分比、加减数字或面板数值。将变化写作灵气、心绪、炉火与道韵体感。所有数字只供末尾 <UpdateVariable> 核算。道具、对白和事件均为叙事素材。',
    '随本轮自然演绎' + accessMode.narrativeVenue + '庶务，建设采种可略写。',
    ...prose.map(text=>'- ' + storyText(text)),
    '【仅供结算，禁止照抄进正文】',
    ...ledger.map(text=>'- ' + text),
    '四品灵石交割、预存原物耗用、采收入袋、被动温养、伴修和奇遇固定效果均由仙庄收尾写入，勿对这些事项重复增删。其余剧情独立收支、实际服用主丹、签运结果等照原卡更新。不得新增仙庄私有变量。',
    '经营或快捷推进不代表完成闭关。单人常规修为须足额闭关时间与灵石，禁止仅因洞天共鸣或伴修驻守增加修为。',
  ].join('\n');
}

function summarizeDeterministicLedger(ops, bonuses) {
  const ledger = {
    totalStoneCostLow: 0,
    payouts: [],
    gearConsumed: [],
    bagConsumed: {},
    bagProtected: {},
    bagProduced: {},
    alchemyBrews: [],
    forgeCrafts: [],
    temperArtifacts: {},
    petFeeds: {},
    gongfaGains: { field: 0, alchemy: 0, forge: 0, pets: 0 },
  };

  const addConsume = (name, q) => {
    if (!name || q <= 0) return;
    ledger.bagConsumed[name] = (ledger.bagConsumed[name] || 0) + q;
  };

  for (const op of ops) {
    const p = op.payload || {};
    ledger.totalStoneCostLow += opCostLow(p);
    if (p.incomeLow) ledger.payouts.push(p);
    for (const item of p.items || []) {
      if (item.source === 'gear') ledger.gearConsumed.push(item.name);
      else if (item.source === 'bag') addConsume(item.name, item.qty);
    }

    switch (op.type) {
      case 'plant_herb':
        addConsume(p.itemName, 1);
        break;
      case 'harvest_plots': {
        const list = Array.isArray(p.harvestList) ? p.harvestList : [];
        for (const h of list) {
          const prev = ledger.bagProduced[h.outName] || { qty: 0, desc: h.outDesc };
          prev.qty += Number(h.yieldQty) || 0;
          ledger.bagProduced[h.outName] = prev;
        }
        if (list.length > 0) {
          ledger.gongfaGains.field += Math.min(3, list.length);
        }
        break;
      }
      case 'alchemy_brew':
        for (const m of p.matsUsed || []) addConsume(m, 1);
        ledger.alchemyBrews.push(p);
        ledger.gongfaGains.alchemy += p.mode === 'recipe' ? 1.2 : 1;
        break;
      case 'forge_craft':
        for (const m of p.matsUsed || []) addConsume(m, 1);
        ledger.forgeCrafts.push(p);
        ledger.gongfaGains.forge += 1.2;
        break;
      case 'temper_artifact':
        if (p.artifactName) {
          ledger.temperArtifacts[p.artifactName] =
            (ledger.temperArtifacts[p.artifactName] || 0) + (Number(p.repairAmount) || Math.max(8, bonuses.forgeRepairPerTurn * 2));
        }
        break;
      case 'feed_pet':
        addConsume(p.itemName, 1);
        if (p.petName) {
          const cur = ledger.petFeeds[p.petName] || { favor: 0, mp: 0, exp: 0 };
          cur.favor += Number(p.addFavor) || 0;
          cur.mp += Number(p.addMp) || 0;
          cur.exp += Number(p.addExp) || 0;
          ledger.petFeeds[p.petName] = cur;
        }
        ledger.gongfaGains.pets += 1;
        break;
      case 'send_gift':
        addConsume(p.itemName, Number(p.qty) || 1);
        break;
      default:
        break;
    }
  }
  return ledger;
}

// 预存收支单独核算，避免把同轮卖货待收款抵作建设本金，也不把任意剧情净支出当作已付。
// 只认完整四品付款组合；交易还要求有对应原物流出记录。缺款、缺货或部分交割交由核对。
function reconcileInventory(sd, before, ledger) {
  const bag = sd.主角.储物袋;
  const oldBag = before.主角?.储物袋 || {};
  const sold = ledger.payouts.flatMap(p => p.items || []);
  const left = it => it.source === 'gear' ? !sd.主角.器物?.[it.name]
    : (oldBag[it.name]?.数量 || 0) - (bag[it.name]?.数量 || 0) >= it.qty;
  const observedSale = sold.length > 0 && sold.every(left);
  const expected = {主角:{储物袋: safeClone(oldBag)}};
  const sameWallet = () => {
    const a = readSpiritStones(expected), b = readSpiritStones(sd);
    return Object.keys(a).every(k => a[k] === b[k]);
  };
  const pay = doc => {
    if (!applySpiritStoneSpendToBag(doc, ledger.totalStoneCostLow)) throw new Error('可用灵石已变动，请核对冻结与剧情支出');
  };
  const receive = doc => {
    for (const p of ledger.payouts) {
      if (!creditSpiritStones(doc, p.incomeLow, p.maximumUnitLow)) throw new Error('交割币种或金额异常');
    }
  };
  pay(expected);
  let paid = ledger.totalStoneCostLow > 0 && sameWallet();
  receive(expected);
  let credited = observedSale && sameWallet();
  if (credited) paid = true;
  else if (observedSale) {
    expected.主角.储物袋 = safeClone(oldBag);
    receive(expected);
    credited = sameWallet();
    if (!credited && readSpiritStones(sd).totalLow > readSpiritStones(before).totalLow) {
      throw new Error('原物与灵石均有变动，无法确认寄拍是否已交割。请核对剧情收支或撤销已交割玉简');
    }
  }
  if (!paid) pay(sd);
  if (!credited) receive(sd);

  const PARTIAL_RE = /^(?:半瓶|半份|半株|半颗|半粒|半盏|残余|剩余|余下|少许)[·・\s]?|[（(]?(?:半瓶|半份|残余|剩余|余半)[）)]?$/u;
  const stripPartial = (n) => String(n || '').replace(/^(?:半瓶|半份|半株|半颗|半粒|半盏|残余|剩余|余下|少许)[·・\s]?/u, '').replace(/[（(]?(?:半瓶|半份|残余|剩余|余半)[）)]?$/u, '').trim();
  const hasMvuPartialConsumption = (name, spent, observed) => {
    if (spent <= 0) return false;
    // 1. 原条目本身已发生减少（哪怕 MVU 按剧情只扣了 0.5 份），或原条目已彻底消失且出现同名“半瓶/残余”替代物
    if (observed < 0) return true;
    // 2. 原本数量为 1，MVU 直接把条目删掉换成“半瓶XXX”（上面 observed = -1 已命中）；
    //    若 baseline 本身就是新楼层（oldBag 已无该物），检查 curBag 是否出现了对应“半瓶/残余”同源物
    const core = stripPartial(name);
    if (!core) return false;
    const baseHasCore = Object.hasOwn(oldBag, name);
    if (!baseHasCore) {
      for (const curKey of Object.keys(bag)) {
        if (curKey !== name && PARTIAL_RE.test(curKey) && stripPartial(curKey) === core) {
          return true;
        }
      }
    }
    return false;
  };

  const names = new Set([
    ...Object.keys(ledger.bagConsumed),
    ...Object.keys(ledger.bagProduced),
    ...Object.keys(ledger.bagProtected || {}),
  ]);
  for (const name of names) {
    const spent = ledger.bagConsumed[name] || 0;
    const gain = ledger.bagProduced[name]?.qty || 0;
    const prot = ledger.bagProtected?.[name] || 0;
    const observed = Number(bag[name]?.数量 || 0) - Number(oldBag[name]?.数量 || 0);
    const expectedNet = gain - spent;
    if (Math.abs(observed - expectedNet) < 1e-6) continue;
    // 若触发护药/护材保住了主材，而原卡 MVU 误按全损多扣了该主材，自动补回护住的份数
    if (prot > 0 && observed < expectedNet) {
      const refund = Math.min(prot, expectedNet - observed);
      if (refund > 0) addBagItem(sd, name, refund, oldBag[name]?.描述);
      continue;
    }
    // v1.9.5：若 MVU 已在正文拟人扣除了半瓶/小数份或改名为“半瓶XXX”，视同已履约消耗，绝不再重复扣除剩余半瓶！
    if (spent > 0 && gain === 0 && hasMvuPartialConsumption(name, spent, observed)) {
      if (observed < 0 && -observed < spent && Math.abs(spent - 1) < 1e-6) {
        continue;
      }
      if (!Object.hasOwn(oldBag, name) && !Object.hasOwn(bag, name)) {
        continue;
      }
    }
    // 同轮可先采收再使用，只补未入账部分，保留其他剧情产出。
    let net = expectedNet;
    if (observed < 0 && spent) net += Math.min(spent, -observed);
    if (observed > 0 && gain) net -= Math.min(gain, observed);
    if (net < -1e-6 && !deductBagItem(sd, name, -net)) {
      // 若原物已因正文消耗或改名而不复存在，不阻断整轮交割（仅当明确存在剩余却不够扣时继续核销）
      if (Object.hasOwn(bag, name)) throw new Error('「' + name + '」数量发生变化，请核对原物');
    }
    if (net > 1e-6) addBagItem(sd, name, net, ledger.bagProduced[name]?.desc || oldBag[name]?.描述);
  }
  for (const name of ledger.gearConsumed) {
    if (sd.主角.器物?.[name]) delete sd.主角.器物[name];
  }
}

function rememberFloor(state, cursor) {
  state.lastSettledMsgId = cursor.msgId;
  state.lastSettledSwipeId = cursor.swipeId;
  state.floorSnapshots[String(cursor.msgId)] = extractCompactSnapshot(state);
}

// Re-reading the current reply (including a late streaming suffix) must never run its ledger twice.
function readCompanionFloor(state,stat,msg) {
  if (!stat?.主角 || !resolveManorAccessMode(state,stat).isOpened) return false;
  const prev=JSON.stringify(state.companionProfiles);
  cacheCompanionProfiles(state,stat);
  const isStandalone = loadSettings().aiMode === 'standalone';
  const validMsg = !isStandalone && msg && !msg.is_user && !msg.is_system;
  const profChanged = validMsg && recordProfiles(state, stat, msg, []);
  const marketChanged = validMsg && recordMarketAppraisals(state, stat, msg, []);
  const eventUpgraded = validMsg && upgradeFallbackEventFromMessage(state, stat, msg);
  const changed = validMsg && recordWhispers(state, stat, msg);
  return Boolean(changed || profChanged || marketChanged || eventUpgraded || prev !== JSON.stringify(state.companionProfiles));
}
export function refreshCompanionFloor() {
  const scope=getStateStorageKey(), cursor=getLatestFloorCursor(), state=loadManorState();
  if (settling.has(scope)||cursor.msgId<0||cursor.isUser||state.lastSettledMsgId!==cursor.msgId||
      state.lastSettledSwipeId!==cursor.swipeId) return;
  if (readCompanionFloor(state,readCurrentMvuData()?.stat_data,getSTContext()?.chat?.[cursor.msgId])) {
    rememberFloor(state,cursor);
    saveManorState(state,scope);
  }
}

function historicalStat(msgId) {
  const hw = getHostWindow();
  const chat = getSTContext()?.chat;
  const mvuApi = hw?.Mvu ?? (typeof window !== 'undefined' ? window.Mvu : null);
  for (let i = msgId; i >= 0 && chat; i--) {
    if (typeof mvuApi?.getMvuData === 'function') {
      try {
        const d = mvuApi.getMvuData({ type: 'message', message_id: i });
        if (d?.stat_data?.主角) return d.stat_data;
      } catch {}
    }
    const m = chat[i], sd = m?.variables?.[m?.swipe_id ?? 0]?.stat_data;
    if (sd?.主角) return sd;
  }
  return null;
}

function isErroredOrIncompleteReply(msg, swipeId) {
  if (!msg || msg.is_system || msg.is_error || msg.extra?.is_error) return true;
  const raw =
    typeof msg.swipes?.[swipeId] === 'string'
      ? msg.swipes[swipeId]
      : typeof msg.mes === 'string'
        ? msg.mes
        : '';
  const trimmed = raw.trim();
  if (!trimmed) return true;
  // 流式被截断：出现了 <UpdateVariable 但未闭合 </UpdateVariable>
  if (/<UpdateVariable\b/i.test(trimmed) && !/<\/(?:UpdateVariable|JSONPatch)\s*>/i.test(trimmed)) return true;
  // 常见反代 / 酒馆报错气泡文本拦截，严禁将报错气泡当成有效正文提前结算消费预存！
  if (
    /^(?:⚠️|❌|\[?(?:Error|API Error|Request Error|Generation Error|TypeError|FetchError|NetworkError|报错|请求失败|生成失败|网络错误|连接失败)\b)/i.test(
      trimmed,
    )
  ) {
    return true;
  }
  if (trimmed.length < 40 && /(?:502 Bad Gateway|504 Gateway|429 Too Many|Internal Server Error|Failed to fetch)/i.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * 在玩家点击重 Roll（Swipe）或报错后重新生成（Regenerate）触发新请求前同步调用：
 * 若当前顶层楼层正是已结算楼层（或刚删掉报错楼层尚未完成异步回退），
 * 立即同步回退到该轮发送前快照，使 state.pendingOps 原样恢复并重新随本轮请求发送给正文 AI！
 */
export function preparePendingForReroll(genType = '') {
  if (genType === 'continue' || genType === 'quiet') return false;
  const scope = getStateStorageKey();
  if (settling.has(scope)) return false;
  const cursor = getLatestFloorCursor();
  const state = loadManorState();
  if (cursor.msgId < 0 || state.lastSettledMsgId < 0) return false;

  // 情形 A：刚删除了已结算的末尾回复（如点 Regenerate 删旧楼瞬间），同步回退到 <= cursor.msgId 的快照
  if (cursor.msgId < state.lastSettledMsgId) {
    const prev = Object.keys(state.floorSnapshots)
      .map(Number)
      .filter((n) => n <= cursor.msgId)
      .sort((a, b) => b - a)[0];
    const snap = state.branchSnapshots[cursor.key] || (prev !== undefined ? state.floorSnapshots[prev] : null);
    if (!snap) return false;
    applyCompactSnapshot(state, snap);
    for (const key of Object.keys(state.floorSnapshots)) {
      if (+key > cursor.msgId) {
        delete state.floorSnapshots[key];
        replayByFloor.delete(scope + '/' + key);
      }
    }
    for (const k of Object.keys(state.branchSnapshots)) {
      if (+k.split(':')[0] > cursor.msgId) delete state.branchSnapshots[k];
    }
    state.lastSettledMsgId = prev !== undefined ? prev : cursor.msgId;
    state.lastSettledSwipeId = 0;
    saveManorState(state, scope);
    return true;
  }

  // 情形 B：在同一 AI 楼层上右滑重 Roll 新分支（如 12:0 -> 12:1）或原地覆盖重新生成（12:0 -> 12:0）
  if (cursor.msgId === state.lastSettledMsgId && !cursor.isUser) {
    const msg = getSTContext()?.chat?.[cursor.msgId];
    // 若旧分支仍有有效正文且正在切换到新 swipeId，先封存旧分支快照供日后左滑切回
    if (cursor.swipeId !== state.lastSettledSwipeId) {
      const prevSwipeBody = String(msg?.swipes?.[state.lastSettledSwipeId] ?? '').trim();
      if (prevSwipeBody) {
        state.branchSnapshots[cursor.msgId + ':' + state.lastSettledSwipeId] = extractCompactSnapshot(state);
      }
    }
    const prev = Object.keys(state.floorSnapshots)
      .map(Number)
      .filter((n) => n < cursor.msgId)
      .sort((a, b) => b - a)[0];
    if (prev === undefined || !state.floorSnapshots[prev]) return false;
    const previous = state.floorSnapshots[prev];
    const legacyOps = state.lastTurnOps;
    applyCompactSnapshot(state, previous);
    if (!Array.isArray(previous.pendingOps) && !state.pendingOps.length && Array.isArray(legacyOps)) {
      state.pendingOps = safeClone(legacyOps);
    }
    // 将已结算锚点退回发送前楼层，使本次重 Roll 提示词正常注入并在生成完毕后正常走新楼层结算
    state.lastSettledMsgId = prev;
    state.lastSettledSwipeId = 0;
    saveManorState(state, scope);
    return true;
  }

  return false;
}

export async function settleTurnIfNeeded(force = false) {
  const scope = getStateStorageKey();
  // 宿主变量事件与延迟渲染事件可能同时抵达。只合并同一聊天的结算。
  if (settling.has(scope)) return settling.get(scope);
  const run = async () => {
    const cursor = getLatestFloorCursor();
    const state = loadManorState();
    if (cursor.msgId < 0) return { settled:false };
    const floorKey = scope + '/' + cursor.msgId;
    const save = () => {
      // 写回等待期间用户可能切换了对话，存档始终归属发起结算的聊天。
      saveManorState(state, scope);
      preTurnByChat.delete(scope);
      if (scope === getStateStorageKey()) notifyPromptSync();
    };
    if (!force && state.lastSettledMsgId < 0) {
        const initialStat = readLatestMvuData()?.stat_data;
        observeHeart(state, initialStat?.主角);
        if (resolveManorAccessMode(state, initialStat).isInnate) state.fortuneOpened = true;
        readCompanionFloor(state,initialStat,getSTContext()?.chat?.[cursor.msgId]);
      rememberFloor(state, cursor);
      save();
      return { settled:false, anchoredInitialFloor:true };
    }
    if (cursor.msgId < state.lastSettledMsgId) {
      const prev = Object.keys(state.floorSnapshots).map(Number).filter(n=>n<=cursor.msgId).sort((a,b)=>b-a)[0];
      applyCompactSnapshot(state, state.branchSnapshots[cursor.key] || state.floorSnapshots[prev]);
      for (const key of Object.keys(state.floorSnapshots)) {
        if (+key > cursor.msgId) {
          delete state.floorSnapshots[key];
          replayByFloor.delete(scope + '/' + key);
        }
      }
      for (const k of Object.keys(state.branchSnapshots)) if (+k.split(':')[0] > cursor.msgId) delete state.branchSnapshots[k];
      rememberFloor(state, cursor);
      save();
      return { settled:false, rolledBack:true };
    }
    if (cursor.isUser) return { settled:false, waitingAssistant:true };
    const sameFloor = cursor.msgId === state.lastSettledMsgId;
    const msg = getSTContext()?.chat?.[cursor.msgId];
    if (sameFloor && cursor.swipeId === state.lastSettledSwipeId) {
      const liveStat = readCurrentMvuData()?.stat_data;
      if (readCompanionFloor(state, liveStat, msg)) {
        rememberFloor(state, cursor);
        saveManorState(state, scope);
      }
      const isStand = loadSettings().aiMode === 'standalone';
      const lateAudit =
        isStand &&
        Boolean(liveStat?.主角) &&
        resolveManorAccessMode(state, liveStat).isOpened &&
        (collectPendingMarketAuditBatch(state, liveStat).length > 0 ||
          collectPendingProfileAuditBatch(state, liveStat).length > 0);
      return { settled: false, needsStandaloneBroker: lateAudit };
    }
    if (isErroredOrIncompleteReply(msg, cursor.swipeId)) return { settled: false, waitingAssistant: true };
    const afterStat = readCurrentMvuData()?.stat_data;
    if (!afterStat?.主角) return { settled:false, waitingVariables:true };

    const captured = preTurnByChat.get(scope);
    let baseline = captured?.anchorId === state.lastSettledMsgId && captured?.anchorSwipe === state.lastSettledSwipeId ? captured : null;
    if (sameFloor) {
      state.branchSnapshots[cursor.msgId + ':' + state.lastSettledSwipeId] = extractCompactSnapshot(state);
      // 返回已结算分支时，宿主同步还原自己的 MVU，仙庄仅恢复对应快照，绝不再次支付。
      if (state.branchSnapshots[cursor.key]) {
        applyCompactSnapshot(state, state.branchSnapshots[cursor.key]);
        delete state.branchSnapshots[cursor.key];
        rememberFloor(state, cursor);
        save();
        return { settled:false, restoredSwipe:true };
      }
      const prev = Object.keys(state.floorSnapshots).map(Number).filter(n=>n<cursor.msgId).sort((a,b)=>b-a)[0];
      const previous = state.floorSnapshots[prev];
      const legacyOps = state.lastTurnOps;
      if (previous) applyCompactSnapshot(state, previous);
      else {
        // 安装时已经存在的锚点楼，没有可供重放的上一轮。
        readCompanionFloor(state,afterStat,msg);
        rememberFloor(state, cursor);
        save();
        return { settled:false, anchoredInitialFloor:true };
      }
      if (!Array.isArray(previous.pendingOps) && !state.pendingOps.length) state.pendingOps = legacyOps || [];
      baseline = replayByFloor.get(floorKey);
    } else if (cursor.msgId >= 1 && !state.floorSnapshots[cursor.msgId-1]) {
      state.floorSnapshots[cursor.msgId-1] = extractCompactSnapshot(state);
    }

    const baselineStat = baseline?.statData || historicalStat(cursor.msgId-1) || afterStat;
    observeHeart(state, baselineStat.主角);
    const isImmediateSkip = (op) => op?.type === 'event_choice' && op?.payload?.choice === 'skip';
    const sentIds = baseline?.sent && !sameFloor ? new Set(baseline.orderIds) : null;
    const opsToCommit = safeClone(state.pendingOps.filter(op => !sentIds || sentIds.has(op.id) || isImmediateSkip(op)));
    const deferred = sentIds ? state.pendingOps.filter(op => !sentIds.has(op.id) && !isImmediateSkip(op)) : [];
    // 用户发送楼作为当前回复的回放基准，只保存本轮已送出的玉简。
    if (!sameFloor && state.floorSnapshots[cursor.msgId-1]) {
      state.floorSnapshots[cursor.msgId-1].pendingOps = safeClone(opsToCommit);
    }
    sanitizeMissingEquippedItems(state, baselineStat);
    const tempStatForReplay = safeClone(baselineStat);
    const appliedOps = [];
    const skippedOps = [];
    state.pendingOps = [];
    for (const op of opsToCommit) {
      const res = applySinglePendingOp(op, state, tempStatForReplay, { settling: true });
      if (!res.ok) {
        // v1.9.5 防死锁安全阀：单条因剧情变动失效的玉简单独移出跳过，绝不冻死其余预存、灵田生长或奇遇单轮流散！
        skippedOps.push({ label: op.label || op.type, reason: res.reason || '条件已变更' });
        continue;
      }
      appliedOps.push(op);
      state.pendingOps.push(op);
    }
    if (resolveManorAccessMode(state, baselineStat).isInnate) state.fortuneOpened = true;
    observeHeart(state, afterStat.主角);
    const postAccess = resolveManorAccessMode(state, afterStat);
    if (!postAccess.isOpened) {
      if (appliedOps.length) return {settled:false, reason:'气运状态变化，待办已保留'};
      state.pendingOps = deferred;
      rememberFloor(state, cursor);
      save();
      return { settled:false, lockedManor:true };
    }
    if (postAccess.isInnate) {
      state.fortuneOpened = true;
      state.unlockedCount = Math.max(2, state.unlockedCount);
    }
    sanitizeMissingEquippedItems(state, afterStat);

    let maturedNow = 0;
    const isStandalone = loadSettings().aiMode === 'standalone';
    // Preserve the last local portrait before an NPC moves out of the scene.
    cacheCompanionProfiles(state,baselineStat);
    const profileAuditBatch = baseline?.profileAuditBatch ?? collectPendingProfileAuditBatch(state, baselineStat);
    const marketAuditBatch = baseline?.marketAuditBatch ?? collectPendingMarketAuditBatch(state, baselineStat);
    const eventCommission =
      baseline && Object.hasOwn(baseline, 'eventCommission')
        ? baseline.eventCommission
        : planEventCommission(state, baselineStat, {
            opened: true,
            ordinary: postAccess.isOrdinary,
            ops: appliedOps,
          });
    const prevSyncedBuffs = safeClone(state.syncedMvuBuffs || { alchemySuccess: 0, forgeSuccess: 0 });
    let nextSyncedBuffs = safeClone(prevSyncedBuffs);
    const craftPromotions = [];
    const sparedMaterials = [];
    let repairedCount = 0;
    const legacyTaggedCount = 0;
    const legacyRepairedDescCount = 0;

    const written = await mutateMvuData((sd) => {
      if (!sd.主角 || typeof sd.主角 !== 'object') sd.主角 = {};
      if (!sd.主角.储物袋 || typeof sd.主角.储物袋 !== 'object') sd.主角.储物袋 = {};
      if (!sd.主角.炼丹 || typeof sd.主角.炼丹 !== 'object') {
        sd.主角.炼丹 = { 阶级: '未入门', 熟练度: 0, 成功率: 0, 次数: 0 };
      }
      if (!sd.主角.炼器 || typeof sd.主角.炼器 !== 'object') {
        sd.主角.炼器 = { 阶级: '未入门', 熟练度: 0, 成功率: 0, 次数: 0 };
      }

      cacheCompanionProfiles(state,sd);
      if (!isStandalone) {
        recordProfiles(state, sd, msg, profileAuditBatch);
        recordMarketAppraisals(state, sd, msg, marketAuditBatch);
      }
      const bonuses = computeManorBonuses(state,sd);
      const ledger = summarizeDeterministicLedger(appliedOps, bonuses);
      // Draw growth only on the branch whose inventory and companion profiles are being committed.
      for (let i = 0; i < state.unlockedCount; i++) {
        const plot = state.plots[i];
        if (!plot?.herb) continue;
        if (plot.herb.plantedThisTurn) {
          delete plot.herb.plantedThisTurn;
          continue;
        }
        if (plot.herb.stage >= plot.herb.maxStage) continue;
        const sp = PLOT_SPIRIT_LEVELS[(plot.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
        const step = sp.growth * (1 + bonuses.fieldGrowthPct / 100) * (1 + takeRain(state, plot));
        plot.herb.stage = Math.min(plot.herb.maxStage, Number((plot.herb.stage + step).toFixed(2)));
        if (plot.herb.stage >= plot.herb.maxStage) {
          maturedNow++;
          if (!plot.herb.mutated && stableRoll(state, "mature:" + i + ":" + plot.herb.name) * 100 < sp.mutateBonus + bonuses.fieldMutatePct + takeDew(state, plot)) {
            plot.herb.mutated = true;
          }
        }
      }
      for (const p of state.plots) {
        delete p.pendingNew;
        delete p.pendingSpirit;
      }
  
      // 5.3b 对账前核定每炉成败与护药/护材免扣（成丹/成器100%尊重天道衡平与随机签落盘，失败且护药骰命中时真实豁免 1 份主材）
      const alchemyOutcomes = ledger.alchemyBrews.map((b) => {
        const ok = didAlchemySucceed(b, baselineStat, sd, msg);
        if (!ok && b.craftRolls?.protectTriggered && b.matsUsed?.length) {
          const saved = b.matsUsed[0];
          if ((ledger.bagConsumed[saved] || 0) > 0) {
            ledger.bagConsumed[saved] -= 1;
            if (ledger.bagConsumed[saved] <= 0) delete ledger.bagConsumed[saved];
            ledger.bagProtected[saved] = (ledger.bagProtected[saved] || 0) + 1;
            sparedMaterials.push(`${saved}×1`);
          }
        }
        return ok;
      });
      const forgeOutcomes = ledger.forgeCrafts.map((fc) => {
        const ok = didForgeSucceed(fc, baselineStat, sd, msg);
        if (!ok && fc.craftRolls?.protectTriggered && fc.matsUsed?.length) {
          const saved = fc.matsUsed[0];
          if ((ledger.bagConsumed[saved] || 0) > 0) {
            ledger.bagConsumed[saved] -= 1;
            if (ledger.bagConsumed[saved] <= 0) delete ledger.bagConsumed[saved];
            ledger.bagProtected[saved] = (ledger.bagProtected[saved] || 0) + 1;
            sparedMaterials.push(`${saved}×1`);
          }
        }
        return ok;
      });

      reconcileInventory(sd, baselineStat, ledger);
      const curBag = sd.主角.储物袋;

      // 5.4 炼丹开炉：次数、熟练度与满 100 自动晋升阶级并清零
      if (ledger.alchemyBrews.length > 0) {
        const baseAlch = baselineStat?.主角?.炼丹 || {};
        const curAlch = sd.主角.炼丹;
        const brewCount = ledger.alchemyBrews.length;
        const baseCount = Math.max(0, Number(baseAlch.次数 || 0));
        const curCount = Math.max(0, Number(curAlch.次数 || 0));
        const missingCount = Math.max(0, brewCount - Math.max(0, curCount - baseCount));

        const tierChangedByAi = String(curAlch.阶级 || '未入门') !== String(baseAlch.阶级 || '未入门');
        const profChangedByAi = Number(curAlch.熟练度 || 0) !== Number(baseAlch.熟练度 || 0);

        let addProf = 0;
        if (!tierChangedByAi && !profChangedByAi) {
          for (let i = 0; i < ledger.alchemyBrews.length; i++) {
            addProf += alchemyOutcomes[i] ? 25 : 4;
          }
        }
        if (!tierChangedByAi) addProf += mentorGain(ledger.alchemyBrews,baselineStat);
        const res = advanceCraftSkillObject(curAlch, addProf, missingCount);
        if (res.promoted) craftPromotions.push(`丹道晋升「${res.toTier}」`);
      } else if (Number(sd.主角.炼丹.熟练度 || 0) >= 100) {
        const res = advanceCraftSkillObject(sd.主角.炼丹, 0, 0);
        if (res.promoted) craftPromotions.push(`丹道晋升「${res.toTier}」`);
      }

      // 5.5 炼器开炉：次数、熟练度与满 100 自动晋升阶级并清零
      if (ledger.forgeCrafts.length > 0) {
        const baseForge = baselineStat?.主角?.炼器 || {};
        const curForge = sd.主角.炼器;
        const craftCount = ledger.forgeCrafts.length;
        const baseCount = Math.max(0, Number(baseForge.次数 || 0));
        const curCount = Math.max(0, Number(curForge.次数 || 0));
        const missingCount = Math.max(0, craftCount - Math.max(0, curCount - baseCount));

        const tierChangedByAi = String(curForge.阶级 || '未入门') !== String(baseForge.阶级 || '未入门');
        const profChangedByAi = Number(curForge.熟练度 || 0) !== Number(baseForge.熟练度 || 0);

        let addProf = 0;
        if (!tierChangedByAi && !profChangedByAi) {
          for (let i = 0; i < ledger.forgeCrafts.length; i++) {
            addProf += forgeOutcomes[i] ? 25 : 4;
          }
        }
        if (!tierChangedByAi) addProf += mentorGain(ledger.forgeCrafts,baselineStat);
        const res = advanceCraftSkillObject(curForge, addProf, missingCount);
        if (res.promoted) craftPromotions.push(`器道晋升「${res.toTier}」`);
      } else if (Number(sd.主角.炼器.熟练度 || 0) >= 100) {
        const res = advanceCraftSkillObject(sd.主角.炼器, 0, 0);
        if (res.promoted) craftPromotions.push(`器道晋升「${res.toTier}」`);
      }

      // 5.6 百艺专精功法熟练度反哺（安全卡 99 待突破）
      for (const [dom, mult] of Object.entries(ledger.gongfaGains)) {
        if (mult > 0) {
          applyGongfaProficiencyGain(sd, dom, mult, state);
        }
      }

      // 5.7 本轮温养按当前在场状态计算，常驻成功率在关系反哺后同步。
      const postBonuses = computeManorBonuses(state, sd);
      // 5.8 器物损耗度修复
      if (sd.主角.器物 && typeof sd.主角.器物 === 'object') {
        for (const [artName, item] of Object.entries(sd.主角.器物)) {
          if (!item || typeof item !== 'object') continue;
          const extra = ledger.temperArtifacts[artName] || 0;
          const totalRepair = (postBonuses.forgeRepairPerTurn || 0) + extra;
          if (totalRepair > 0 && typeof item.损耗度 === 'number' && item.损耗度 > 0 && item.损耗度 < 100) {
            item.损耗度 = Math.max(0, item.损耗度 - totalRepair);
            if (item.损耗度 === 0 && item.状态 !== '已损毁') item.状态 = '正常';
            repairedCount++;
          }
        }
      }

      // 洞天庶务不等于标准闭关，主角修为完全由原卡判定。
      for (const [field, gain] of [['灵力',postBonuses.heroMpFeedPerTurn],
          ['神识',postBonuses.heroSpiritFeedPerTurn]]) {
        if (typeof sd.主角[field] === 'number' && gain > 0) sd.主角[field] = Math.min(100,sd.主角[field]+gain);
      }

      // 5.10 灵宠主动投喂核账 + 驻守每轮成长与亲密反哺
      if (sd.灵宠 && typeof sd.灵宠 === 'object') {
        for (const [petName, feed] of Object.entries(ledger.petFeeds)) {
          const pet = sd.灵宠[petName];
          if (!pet || typeof pet !== 'object') continue;
          const bPet = baselineStat?.灵宠?.[petName] || {};
          const addIfShort = (field, expectedAdd) => {
            if (expectedAdd <= 0) return;
            const bVal = Number(bPet[field] || 0);
            const cVal = Number(pet[field] || 0);
            const already = Math.max(0, cVal - bVal);
            const short = Math.max(0, expectedAdd - already);
            if (short > 0) pet[field] = Math.min(100, cVal + short);
          };
          addIfShort('亲密度', feed.favor);
          addIfShort('灵力', feed.mp);
          addIfShort('修为', feed.exp);
        }

        for (const petName of postBonuses.activePets) {
          const pet = sd.灵宠[petName];
          if (!pet || typeof pet !== 'object') continue;
          if (postBonuses.petTurnGrowth > 0 && typeof pet.修为 === 'number') {
            pet.修为 = Math.min(100, pet.修为 + postBonuses.petTurnGrowth);
          }
          if (postBonuses.petTurnFavor > 0 && typeof pet.亲密度 === 'number') {
            const key = '宠·' + petName;
            const accrued = (state.petFavorCredits[key] || 0) + postBonuses.petTurnFavor;
            const grant = accrued >= 2 ? Math.min(5, Math.floor(accrued)) : 0;
            pet.亲密度 = Math.min(100, pet.亲密度 + grant);
            state.petFavorCredits[key] = accrued - grant;
          }
        }
      }

      finishFeatures(state, sd, appliedOps, {
        ordinary: postAccess.isOrdinary,
        passiveHeart: postBonuses.heroHeartFeedPerTurn,
        msg,
        commission: eventCommission,
        standalone: isStandalone,
        baselineQuests: Object.keys(baselineStat?.机遇 || {}),
        craftPromotions,
      });
      // A bond may have crossed its threshold during this very settlement.
      const settledBonuses=computeManorBonuses(state,sd);
      // 指令明确要求常驻加成由仙庄独占写入。兼容旧同步单已将目标值完整写入的情形。
      for (const [kind, key] of [['炼丹','alchemy'], ['炼器','forge']]) {
        const field = key + 'Success';
        const before = Number(baselineStat.主角?.[kind]?.成功率 ?? sd.主角[kind].成功率 ?? 0);
        const after = Number(sd.主角[kind].成功率 || 0);
        const old = prevSyncedBuffs[field] || 0;
        const bonus = settledBonuses[field + 'Bonus'] || 0;
        const already = after !== before && after === Math.min(99, Math.max(0,before-old)+bonus);
        const intrinsic = Math.min(99, Math.max(0, (already ? before : after) - old));
        sd.主角[kind].成功率 = Math.min(99, intrinsic + bonus);
        nextSyncedBuffs[field] = sd.主角[kind].成功率 - intrinsic;
      }

      state.turnSerial = (state.turnSerial || 0) + 1;
      if (!isStandalone) {
        recordWhispers(state,sd,msg);
      }

      for (const [k, v] of Object.entries(curBag)) {
        if (!v || Number(v.数量 || 0) <= 0) delete curBag[k];
      }
      return true;
    });

    if (!written.ok) {
      if (captured) captured.sent = false;
      return {settled:false, reason:written.reason || '本轮未完成写入，玉简已保留'};
    }
    state.syncedMvuBuffs = nextSyncedBuffs;
    state.lastTurnOps = appliedOps;
    state.pendingOps = deferred;
    replayByFloor.set(floorKey, {
      statData: safeClone(baselineStat),
      profileAuditBatch: safeClone(profileAuditBatch),
      marketAuditBatch: safeClone(marketAuditBatch),
      eventCommission: safeClone(eventCommission),
    });
    while (replayByFloor.size > 24) replayByFloor.delete(replayByFloor.keys().next().value);
    if (!isStandalone) {
      notifyNewEventIfNeeded(state);
    }
    rememberFloor(state, cursor);
    save();

    return {
      settled: true,
      committedOpsCount: appliedOps.length,
      appliedOps,
      needsStandaloneBroker: isStandalone && postAccess.isOpened,
      maturedNow,
      repairedCount,
      sparedMaterials,
      skippedOps,
      craftPromotions,
      legacyTaggedCount,
      legacyRepairedDescCount,
    };
  };
  const pending = Promise.resolve().then(run);
  settling.set(scope, pending);
  try { return await pending; }
  finally { settling.delete(scope); }
}
