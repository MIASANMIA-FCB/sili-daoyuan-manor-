/**
 * 玄天仙庄 v1.3.0 全量预存待办队列（Pending Queue）与双向 MVU 同步对账引擎
 *
 * 核心机制（对齐魔眼视界预存设计 + 《道渊》v5.5.7 ZOD 规范）：
 * 1. 面板点击即预存：所有建设、种田、炼丹、锻器、温养、投喂、赠礼操作全部进入 pendingOps，
 *    通过事件溯源投影（projectManorContext）实时计算冻结后的可用灵石、可用储物袋库存与预览等级，支持任意单条撤销与清空。
 * 2. 零输入框污染：绝不篡改玩家聊天输入框草稿；发送消息时通过 depth:1 瞬态提示词随下一轮正文自然演绎。
 * 3. 下一轮收尾自动对账与差值同步（Delta Sync）：
 *    - 炼丹/炼器常驻成功率按 syncedMvuBuffs 净差值同步进 MVU（保留正文奇遇涨点，绝不无限叠加）；
 *    - 炼丹/炼器开炉自动校准 次数+1 与 熟练度增长，满 100 自动晋升阶级（未入门→一阶→二阶…）并清零熟练度；
 *    - 对口百艺专精功法熟练度反哺（卡 99 待正文突破境界）；
 *    - 洞天每轮被动温养（修复法宝损耗度、反哺主角灵力/修为、驻守灵宠成长）；
 *    - 智能幂等防重扣/防漏改核账 + 按楼层快照（floorSnapshots）完美支持重roll（Swipe）与删楼回退。
 */

import {
  PLOT_SPIRIT_LEVELS,
  advanceCraftSkillObject,
  formatTierLabel,
} from './manorData.js';
import {
  applyCompactSnapshot,
  applySpiritStoneSpendToBag,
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
import { applyGongfaProficiencyGain } from './gongfaEngine.js';
import { collectPendingLegacyAuditBatch, reconcileLegacyAuditAfterTurn } from './legacyTagAuditor.js';
import {
  getLatestFloorCursor,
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

let preTurnBaselineCache = null;
let activeSettlePromise = null;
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
  if (cur < qty) return false;
  const next = cur - qty;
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
export function applySinglePendingOp(op, effState, effStat) {
  if (!op || !op.type) return { ok: false, reason: '无效预存指令' };
  const p = op.payload || {};

  switch (op.type) {
    case 'open_acquired_manor': {
      const cost = Math.max(0, Number(p.costMid) || 0);
      if (effState.acquiredOpened) return { ok: false, reason: '随身洞府已开辟，无需重复消耗灵石' };
      if (!applySpiritStoneSpendToBag(effStat, cost)) {
        return { ok: false, reason: `可用灵石不足（开辟随身洞府需 ${formatStoneCost(cost)}）` };
      }
      effState.acquiredOpened = true;
      effState.unlockedCount = Math.max(1, Math.min(effState.unlockedCount || 1, 1));
      return { ok: true };
    }

    case 'unlock_plot': {
      const idx = Number(p.plotIdx);
      const cost = Math.max(0, Number(p.costMid) || 0);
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
      const cost = Math.max(0, Number(p.costMid) || 0);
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
      const cost = Math.max(0, Number(p.costMid) || 0);
      const plot = effState.plots?.[idx];
      const herb = plot?.herb;
      if (!herb || herb.stage >= herb.maxStage) {
        return { ok: false, reason: '该灵植已成熟或灵田为空，无需催熟' };
      }
      if (!applySpiritStoneSpendToBag(effStat, cost)) {
        return { ok: false, reason: `可用灵石不足（催熟需 ${formatStoneCost(cost)}）` };
      }
      herb.stage = Math.min(herb.maxStage, Number((herb.stage + 1).toFixed(2)));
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
      const cost = Math.max(0, Number(p.costMid) || 0);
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
      const cost = Math.max(0, Number(p.costMid) || 0);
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
      const inArt = Boolean(effStat?.主角?.器物?.[item.name] && effStat.主角.器物[item.name].状态 !== '已损毁');
      const inBag = Number(effStat?.主角?.储物袋?.[item.name]?.数量 || 0) > 0;
      if (!inArt && !inBag) {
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
      for (const m of mats) deductBagItem(effStat, m, 1);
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
      for (const m of mats) deductBagItem(effStat, m, 1);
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
  if (unequippedMissing.length && !committedStateInput) {
    saveManorState(committed);
  }

  const effState = safeClone(committed);
  const effStat = safeClone(rawStat);
  const validOps = [];
  const invalidatedOps = [];

  for (const op of committed.pendingOps || []) {
    const res = applySinglePendingOp(op, effState, effStat);
    if (res.ok) validOps.push(op);
    else invalidatedOps.push({ op, reason: res.reason });
  }

  if (invalidatedOps.length && !committedStateInput) {
    committed.pendingOps = validOps;
    saveManorState(committed);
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
  const frozenMid = validOps.reduce((acc, op) => acc + Math.max(0, Number(op.payload?.costMid) || 0), 0);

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
    frozenMid,
    accessMode,
    bonuses: effBonuses,
    craftSync,
    pendingOps: validOps,
    autoSyncItems,
    hasPendingWork: validOps.length > 0 || autoSyncItems.length > 0,
  };
}

export function capturePreTurnBaseline() {
  const mvu = readLatestMvuData();
  if (!mvu?.stat_data) return null;
  const cursor = getLatestFloorCursor();
  const curState = loadManorState();
  const { batch: auditBatch } = collectPendingLegacyAuditBatch(mvu.stat_data, curState.legacyTagAudit || {});
  preTurnBaselineCache = {
    cursorKey: cursor.key,
    msgId: cursor.msgId,
    statData: safeClone(mvu.stat_data),
    auditBatch: safeClone(auditBatch),
    ts: Date.now(),
  };
  return preTurnBaselineCache;
}

// 同步本楼已编辑的待办列表，使返回到原 AI 楼层时也能继续原队列。
function savePendingRevision(state) {
  const cursor = getLatestFloorCursor();
  const snap = state.floorSnapshots?.[String(cursor.msgId)];
  if (snap && cursor.msgId === state.lastSettledMsgId && cursor.swipeId === state.lastSettledSwipeId) {
    snap.pendingOps = safeClone(state.pendingOps);
  }
  saveManorState(state);
}

export function enqueuePendingOp({ type, label, category = 'manor', payload = {} }) {
  const state = loadManorState();
  const projected = projectManorContext(state);

  const op = {
    id: makeOpId(),
    ts: Date.now(),
    type,
    category,
    label,
    payload,
  };

  const testState = safeClone(projected.state);
  const testStat = safeClone(projected.stat);
  const check = applySinglePendingOp(op, testState, testStat);
  if (!check.ok) {
    return { ok: false, reason: check.reason };
  }

  if (!preTurnBaselineCache) {
    capturePreTurnBaseline();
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
    if (res.ok) kept.push(op);
    else pruned.push(op.label);
  }

  state.pendingOps = kept;
  savePendingRevision(state);
  notifyPromptSync();
  return { removed: true, pruned, totalPending: kept.length };
}

export function clearAllPendingOps() {
  const state = loadManorState();
  const count = state.pendingOps.length;
  state.pendingOps = [];
  savePendingRevision(state);
  notifyPromptSync();
  return { cleared: count };
}

export function summarizePendingForQuickAdvance(projected = null) {
  const ctx = projected || projectManorContext();
  const labels = ctx.pendingOps.map(o => o.label.replace(/（.*?）/g, '')).slice(0, 4);
  if (labels.length) {
    return labels.join('、') + (ctx.pendingOps.length > 4 ? `等${ctx.pendingOps.length}项庶务` : '');
  }
  if (ctx.autoSyncItems.length) {
    return `吸纳仙庄共鸣灵机（${ctx.autoSyncItems.join('，')}）`;
  }
  return '';
}

export function buildTurnSyncPrompt(projected = null) {
  const ctx = projected || projectManorContext();
  const { pendingOps, craftSync, accessMode } = ctx;
  if (!accessMode?.isOpened) return '';
  const venue = accessMode.narrativeVenue || '随身「玄天仙庄」';

  const hasOps = pendingOps.length > 0;
  const hasDelta = craftSync.alchemy.delta !== 0 || craftSync.forge.delta !== 0;
  if (!hasOps && !hasDelta) return '';

  const narrativeLines = [];
  const mvuGuideLines = [];

  for (const op of pendingOps) {
    const p = op.payload || {};
    if (op.type === 'open_acquired_manor') {
      narrativeLines.push(
        `- 【芥子辟界·开辟随身洞府】主角耗费 ${formatStoneCost(p.costMid || 1000)} 购置并炼化三阶「芥子道胚」阵基，以神念后天开辟出一座随身芥子洞府（初具药园、丹室、器坊、兽栏与迎客水榭雏形）。`
      );
    } else if (op.type === 'alchemy_brew') {
      const gfPart = p.gongfaName ? `，运转${p.gongfaGrade}《${p.gongfaName}》` : '';
      const doublePart = p.doublePillChance > 0 ? `，一炉双丹几率 ${p.doublePillChance}%` : '';
      const protectPart = p.protectHerbChance > 0 ? `，炸炉护住主药几率 ${p.protectHerbChance}%` : '';
      narrativeLines.push(
        `- 【开炉炼丹】主角在${venue}「${p.hallTierName}」催动【${p.cauldronDesc}】与【${p.fireDesc}】${gfPart}，投入实有药材【${(p.matsUsed || []).join('、')}】各1份，开炉炼制${p.tier ? formatTierLabel(p.tier) : ''}丹药「${p.pillName}」${p.realm ? `（用于${p.realm}）` : ''}（当前综合炼丹成功率 ${p.successRate}%，丹纹极品率 +${p.qualityPct}%${doublePart}${protectPart}）。`
      );
      mvuGuideLines.push(
        `- 炼丹结算：请结合综合成功率 ${p.successRate}% 判定成丹或炸炉；若成丹请将「${p.pillName}」（触发极品丹纹或一炉双丹请体现实物数量/描述）写入 \`主角.储物袋\`；将 \`/主角/炼丹/次数\` +1，按成败增加 \`/主角/炼丹/熟练度\`（成功+20~30，失败+1~5）；若熟练度达到 100，须按《道渊》规则同步将 \`/主角/炼丹/阶级\` 晋升一阶（未入门→一阶→二阶…）并将 \`/主角/炼丹/熟练度\` 置 0。`
      );
    } else if (op.type === 'forge_craft') {
      const gfPart = p.gongfaName ? `，施展${p.gongfaGrade}《${p.gongfaName}》` : '';
      const protectPart = p.protectMatChance > 0 ? `，失败护住主材几率 ${p.protectMatChance}%` : '';
      narrativeLines.push(
        `- 【开炉锻器】主角在${venue}「${p.hallTierName}」以【${p.anvilDesc}】与【${p.flameDesc}】熔炼实有灵材【${(p.matsUsed || []).join('、')}】各1份${gfPart}，锻造「${p.targetName}」（当前综合炼器成功率 ${p.successRate}%${protectPart}）。`
      );
      mvuGuideLines.push(
        `- 锻器结算：请结合综合成功率 ${p.successRate}% 判定成器或失败；若成器请将「${p.targetName}」按《道渊》规范写入 \`主角.器物\`（含等级、类型、损耗度:0、状态:正常、≥30字描述）；将 \`/主角/炼器/次数\` +1，按成败增加 \`/主角/炼器/熟练度\`（成功+20~30，失败+1~5）；若熟练度达到 100，须将 \`/主角/炼器/阶级\` 晋升一阶并将 \`/主角/炼器/熟练度\` 置 0。`
      );
    } else if (op.type === 'send_gift') {
      narrativeLines.push(
        `- 【迎客亭赠礼】主角取出「${p.itemName}」×${p.qty} 赠予${p.recRole || ''}「${p.recName}」（态度：${p.moodLabel}），言辞行动：${p.dialogue}`
      );
      mvuGuideLines.push(
        `- 赠礼反馈：请根据「${p.recName}」的性格、当前关系与赠礼态度，在正文中描写其反应，并在 \`UpdateVariable\` 中相应调整其好感度/亲密与心声。`
      );
    } else if (op.type === 'feed_pet') {
      narrativeLines.push(
        `- 【灵宠饲喂】主角在灵宠房取出「${p.itemName}」×1 投喂灵宠「${p.petName}」（亲密+${p.addFavor}、灵力+${p.addMp}、修为+${p.addExp}）。`
      );
    } else if (op.type === 'temper_artifact') {
      narrativeLines.push(
        `- 【器灵温养】主角将「${p.artifactName}」置于炼器房温养阵中引灵脉修复损耗。`
      );
    } else {
      narrativeLines.push(`- 【洞天内务】${op.label}`);
    }
  }

  if (craftSync.alchemy.delta !== 0) {
    mvuGuideLines.push(
      `- 仙庄丹道加成同步：\`/主角/炼丹/成功率\` 现应为 ${craftSync.alchemy.targetMvu}（本体基础 ${craftSync.alchemy.intrinsicBase} + 仙庄丹房/灵根/丹诀净加成 ${craftSync.alchemy.manorBuff}）。`
    );
  }
  if (craftSync.forge.delta !== 0) {
    mvuGuideLines.push(
      `- 仙庄器道加成同步：\`/主角/炼器/成功率\` 现应为 ${craftSync.forge.targetMvu}（本体基础 ${craftSync.forge.intrinsicBase} + 仙庄器房/灵根/器典净加成 ${craftSync.forge.manorBuff}）。`
    );
  }

  const parts = ['[玄天仙庄·本轮预存事务与MVU同步单]'];
  if (narrativeLines.length) {
    parts.push(`一、本轮主角已在${venue}预存执行以下动作，请自然融入本轮剧情（建设种田可简笔带过，辟界/开炉炼丹/锻器/赠礼请重点演绎）：`);
    parts.push(...narrativeLines);
  }
  if (mvuGuideLines.length) {
    parts.push('二、本轮 MVU 变量更新对齐说明（严禁对整个 炼丹/炼器 对象直接 replace，须精确到子路径）：');
    parts.push(...mvuGuideLines);
  }
  parts.push(
    '（注：仙庄内务的固定三品灵石找零扣除、播种/开炉/赠礼的原物扣除、成熟灵植采收入袋及洞天被动温养，插件会在本轮收尾自动精准对账补齐，请勿在 UpdateVariable 中对同一份耗材或灵石重复二次扣除。）'
  );
  return parts.join('\n');
}

function summarizeDeterministicLedger(ops, bonuses) {
  const ledger = {
    totalStoneCostMid: 0,
    bagConsumed: {},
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
    ledger.totalStoneCostMid += Math.max(0, Number(p.costMid) || 0);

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

/**
 * 回合推进、预存提交与幂等 MVU 对账引擎
 */
export async function settleTurnIfNeeded(force = false) {
  if (activeSettlePromise) return activeSettlePromise;

  activeSettlePromise = (async () => {
    const cursor = getLatestFloorCursor();
    const state = loadManorState();

    // 0. 首次加载新存档/中途装插件时：仅锚定当前楼层基准快照，绝不在页面刷新瞬间误推进一轮
    if (!force && state.lastSettledMsgId < 0 && cursor.msgId >= 0) {
      state.lastSettledMsgId = cursor.msgId;
      state.lastSettledSwipeId = cursor.swipeId;
      state.floorSnapshots[String(cursor.msgId)] = extractCompactSnapshot(state);
      saveManorState(state);
      notifyPromptSync();
      return { settled: false, anchoredInitialFloor: true };
    }

    // 1. 检测删楼回退
    if (!force && cursor.msgId >= 0 && state.lastSettledMsgId >= 0 && cursor.msgId < state.lastSettledMsgId) {
      const snapKeys = Object.keys(state.floorSnapshots || {})
        .map(Number)
        .filter(n => Number.isFinite(n) && n <= cursor.msgId)
        .sort((a, b) => b - a);
      if (snapKeys.length > 0) {
        applyCompactSnapshot(state, state.floorSnapshots[String(snapKeys[0])]);
      }
      // 已删除时间线的快照不能被以后复用同一楼层号的新正文读取。
      for (const key of Object.keys(state.floorSnapshots || {})) {
        if (Number(key) > cursor.msgId) delete state.floorSnapshots[key];
      }
      state.lastSettledMsgId = cursor.msgId;
      state.lastSettledSwipeId = cursor.swipeId;
      saveManorState(state);
      notifyPromptSync();
      return { settled: false, rolledBack: true };
    }

    // 玩家刚发完消息、AI 尚未生成回复楼层时不提前结算
    if (!force && cursor.isUser) {
      return { settled: false, waitingAssistant: true };
    }

    const isSwipeRegen =
      !force &&
      cursor.msgId >= 0 &&
      cursor.msgId === state.lastSettledMsgId &&
      cursor.swipeId !== state.lastSettledSwipeId;

    const isNewAssistantTurn =
      force ||
      (cursor.msgId >= 0 && cursor.msgId > state.lastSettledMsgId);

    if (!isSwipeRegen && !isNewAssistantTurn) {
      const curMvu = readLatestMvuData();
      if (curMvu?.stat_data) {
        const dropped = sanitizeMissingEquippedItems(state, curMvu.stat_data);
        if (dropped.length) saveManorState(state);
      }
      notifyPromptSync();
      return { settled: false };
    }

    // 2. 同楼层重roll（Swipe）：从上一楼层快照还原庄园与该轮预存操作
    if (isSwipeRegen) {
      const prevKeys = Object.keys(state.floorSnapshots || {})
        .map(Number)
        .filter(n => Number.isFinite(n) && n < cursor.msgId)
        .sort((a, b) => b - a);
      const previous = prevKeys.length ? state.floorSnapshots[String(prevKeys[0])] : null;
      if (previous) applyCompactSnapshot(state, previous);
      if (!Array.isArray(previous?.pendingOps) && !state.pendingOps.length && Array.isArray(state.lastTurnOps) && state.lastTurnOps.length) {
        state.pendingOps = safeClone(state.lastTurnOps);
      }
    } else if (cursor.msgId >= 1) {
      const prevAnchor = String(cursor.msgId - 1);
      if (!state.floorSnapshots?.[prevAnchor]) {
        state.floorSnapshots[prevAnchor] = extractCompactSnapshot(state);
      }
    }

    const afterMvu = readLatestMvuData();
    const afterStat = afterMvu?.stat_data || {};
    const baselineStat = preTurnBaselineCache?.statData || afterStat;

    // 3. 将本轮预存操作正式提交到庄园状态
    sanitizeMissingEquippedItems(state, afterStat);
    const opsToCommit = safeClone(state.pendingOps || []);
    const tempStatForReplay = safeClone(baselineStat);
    const appliedOps = [];
    for (const op of opsToCommit) {
      const res = applySinglePendingOp(op, state, tempStatForReplay);
      if (res.ok) appliedOps.push(op);
    }

    // 3.5 未开辟洞府（纯战斗档）时仅更新楼层游标与快照，不触发任何仙庄MVU写入与静默补标
    const postAccess = resolveManorAccessMode(state, afterStat);
    if (!postAccess.isOpened) {
      state.pendingOps = [];
      if (cursor.msgId >= 0) {
        state.lastSettledMsgId = cursor.msgId;
        state.lastSettledSwipeId = cursor.swipeId;
        state.floorSnapshots[String(cursor.msgId)] = extractCompactSnapshot(state);
      }
      saveManorState(state);
      preTurnBaselineCache = null;
      notifyPromptSync();
      return { settled: false, lockedManor: true };
    }
    if (postAccess.isInnate && state.unlockedCount < 2) {
      state.unlockedCount = 2;
    }

    // 4. 结算本轮灵田生长（本轮新种下的灵植从 0 起步，此前已在田里的推进 1 轮）
    const bonuses = computeManorBonuses(state, afterStat);
    let maturedNow = 0;
    for (let i = 0; i < state.unlockedCount; i++) {
      const plot = state.plots[i];
      if (!plot?.herb) continue;
      if (plot.herb.plantedThisTurn) {
        delete plot.herb.plantedThisTurn;
        continue;
      }
      if (plot.herb.stage >= plot.herb.maxStage) continue;
      const sp = PLOT_SPIRIT_LEVELS[(plot.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
      const step = sp.growth * (1 + bonuses.fieldGrowthPct / 100);
      plot.herb.stage = Math.min(plot.herb.maxStage, Number((plot.herb.stage + step).toFixed(2)));
      if (plot.herb.stage >= plot.herb.maxStage) {
        maturedNow++;
        if (!plot.herb.mutated && Math.random() * 100 < sp.mutateBonus + bonuses.fieldMutatePct) {
          plot.herb.mutated = true;
        }
      }
    }
    for (const p of state.plots) {
      delete p.pendingNew;
      delete p.pendingSpirit;
    }

    // 5. 汇总本轮确定性账本并与最新楼层 MVU 做幂等核账补齐
    const ledger = summarizeDeterministicLedger(appliedOps, bonuses);
    const prevSyncedBuffs = safeClone(state.syncedMvuBuffs || { alchemySuccess: 0, forgeSuccess: 0 });
    let nextSyncedBuffs = safeClone(prevSyncedBuffs);
    const craftPromotions = [];
    let repairedCount = 0;
    const sentAuditBatch = Array.isArray(preTurnBaselineCache?.auditBatch)
      ? preTurnBaselineCache.auditBatch
      : collectPendingLegacyAuditBatch(baselineStat, state.legacyTagAudit || {}).batch;
    let nextLegacyTagAudit = safeClone(state.legacyTagAudit || {});
    let legacyTaggedCount = 0;
    let legacyRepairedDescCount = 0;

    await mutateMvuData((sd) => {
      if (!sd.主角 || typeof sd.主角 !== 'object') sd.主角 = {};
      if (!sd.主角.储物袋 || typeof sd.主角.储物袋 !== 'object') sd.主角.储物袋 = {};
      if (!sd.主角.炼丹 || typeof sd.主角.炼丹 !== 'object') {
        sd.主角.炼丹 = { 阶级: '未入门', 熟练度: 0, 成功率: 0, 次数: 0 };
      }
      if (!sd.主角.炼器 || typeof sd.主角.炼器 !== 'object') {
        sd.主角.炼器 = { 阶级: '未入门', 熟练度: 0, 成功率: 0, 次数: 0 };
      }

      // 5.1 三品灵石扣除核账
      if (ledger.totalStoneCostMid > 0) {
        const baseStones = readSpiritStones(baselineStat);
        const curStones = readSpiritStones(sd);
        const alreadyDeducted = Math.max(0, baseStones.totalMid - curStones.totalMid);
        const unpaidMid = Math.max(0, ledger.totalStoneCostMid - alreadyDeducted);
        if (unpaidMid > 0) {
          applySpiritStoneSpendToBag(sd, Math.min(curStones.totalMid, unpaidMid));
        }
      }

      // 5.2 消耗原物核账
      const baseBag = baselineStat?.主角?.储物袋 || {};
      const curBag = sd.主角.储物袋;
      for (const [itemName, reqQty] of Object.entries(ledger.bagConsumed)) {
        const bQty = Math.max(0, Number(baseBag[itemName]?.数量 || 0));
        const cQty = Math.max(0, Number(curBag[itemName]?.数量 || 0));
        const alreadyConsumed = Math.max(0, bQty - cQty);
        const remConsume = Math.max(0, reqQty - alreadyConsumed);
        if (remConsume > 0 && curBag[itemName]) {
          const nextQ = Math.max(0, cQty - remConsume);
          if (nextQ <= 0) delete curBag[itemName];
          else curBag[itemName].数量 = nextQ;
        }
      }

      // 5.3 采收灵植产出入袋核账
      for (const [outName, info] of Object.entries(ledger.bagProduced)) {
        const bQty = Math.max(0, Number(baseBag[outName]?.数量 || 0));
        const cQty = Math.max(0, Number(curBag[outName]?.数量 || 0));
        const alreadyAdded = Math.max(0, cQty - bQty);
        const remAdd = Math.max(0, info.qty - alreadyAdded);
        if (remAdd > 0) {
          addBagItem(sd, outName, remAdd, info.desc);
        }
      }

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
          for (const b of ledger.alchemyBrews) {
            const pillAdded = Number(curBag[b.pillName]?.数量 || 0) > Number(baseBag[b.pillName]?.数量 || 0);
            const estGain = pillAdded || (Number(b.successRate) || 0) >= 55 ? 25 : 4;
            addProf += estGain;
          }
        }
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
          for (const fc of ledger.forgeCrafts) {
            const artCreated = Boolean(sd.主角?.器物?.[fc.targetName] && !baselineStat?.主角?.器物?.[fc.targetName]);
            const estGain = artCreated || (Number(fc.successRate) || 0) >= 55 ? 25 : 4;
            addProf += estGain;
          }
        }
        const res = advanceCraftSkillObject(curForge, addProf, missingCount);
        if (res.promoted) craftPromotions.push(`器道晋升「${res.toTier}」`);
      } else if (Number(sd.主角.炼器.熟练度 || 0) >= 100) {
        const res = advanceCraftSkillObject(sd.主角.炼器, 0, 0);
        if (res.promoted) craftPromotions.push(`器道晋升「${res.toTier}」`);
      }

      // 5.6 百艺专精功法熟练度反哺（安全卡 99 待突破）
      for (const [dom, mult] of Object.entries(ledger.gongfaGains)) {
        if (mult > 0) {
          applyGongfaProficiencyGain(sd, dom, mult);
        }
      }

      // 5.7 炼丹 / 炼器常驻成功率差值同步（Delta Sync）
      const postBonuses = computeManorBonuses(state, sd);
      const baseAlchRaw = Math.max(0, Number(baselineStat?.主角?.炼丹?.成功率 ?? sd.主角.炼丹.成功率 ?? 0));
      const baseForgeRaw = Math.max(0, Number(baselineStat?.主角?.炼器?.成功率 ?? sd.主角.炼器.成功率 ?? 0));
      const curAlchRaw = Math.max(0, Number(sd.主角.炼丹.成功率 || 0));
      const curForgeRaw = Math.max(0, Number(sd.主角.炼器.成功率 || 0));

      const baseIntrinsicAlch = Math.max(0, baseAlchRaw - prevSyncedBuffs.alchemySuccess);
      const baseIntrinsicForge = Math.max(0, baseForgeRaw - prevSyncedBuffs.forgeSuccess);
      const expectedTargetAlch = Math.min(99, baseIntrinsicAlch + postBonuses.alchemySuccessBonus);
      const expectedTargetForge = Math.min(99, baseIntrinsicForge + postBonuses.forgeSuccessBonus);

      let finalAlchRate = expectedTargetAlch;
      if (curAlchRaw !== baseAlchRaw && curAlchRaw !== expectedTargetAlch) {
        const storyBump = curAlchRaw - baseAlchRaw;
        if (storyBump > 0 && storyBump !== postBonuses.alchemySuccessBonus - prevSyncedBuffs.alchemySuccess) {
          finalAlchRate = Math.min(99, Math.max(0, baseIntrinsicAlch + storyBump + postBonuses.alchemySuccessBonus));
        }
      }
      let finalForgeRate = expectedTargetForge;
      if (curForgeRaw !== baseForgeRaw && curForgeRaw !== expectedTargetForge) {
        const storyBump = curForgeRaw - baseForgeRaw;
        if (storyBump > 0 && storyBump !== postBonuses.forgeSuccessBonus - prevSyncedBuffs.forgeSuccess) {
          finalForgeRate = Math.min(99, Math.max(0, baseIntrinsicForge + storyBump + postBonuses.forgeSuccessBonus));
        }
      }

      sd.主角.炼丹.成功率 = finalAlchRate;
      sd.主角.炼器.成功率 = finalForgeRate;
      nextSyncedBuffs = {
        alchemySuccess: Math.max(0, Math.min(postBonuses.alchemySuccessBonus, finalAlchRate - baseIntrinsicAlch)),
        forgeSuccess: Math.max(0, Math.min(postBonuses.forgeSuccessBonus, finalForgeRate - baseIntrinsicForge)),
      };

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

      // 5.9 庄园共鸣与洞天心法每轮反哺主角灵力与修为
      const mpGain = ([0, 0, 5, 10, 18, 30][postBonuses.manorLv] || 0) + (postBonuses.gongfa.active.manor?.values?.heroFeedBonus || 0);
      const expGain = [0, 0, 0, 2, 4, 8][postBonuses.manorLv] || 0;
      if (mpGain > 0 && typeof sd.主角.灵力 === 'number') {
        sd.主角.灵力 = Math.min(100, sd.主角.灵力 + mpGain);
      }
      if (expGain > 0 && typeof sd.主角.修为 === 'number') {
        sd.主角.修为 = Math.min(100, sd.主角.修为 + expGain);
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
            pet.亲密度 = Math.min(100, pet.亲密度 + postBonuses.petTurnFavor);
          }
        }
      }

      // 5.11 旧档存量静默补标无损护航与核验归档（不弹提示，防描述被截断或数值误损）
      if (sentAuditBatch.length > 0) {
        const auditRes = reconcileLegacyAuditAfterTurn({
          sentBatch: sentAuditBatch,
          baselineStat,
          curStat: sd,
          legacyTagAudit: state.legacyTagAudit || {},
          ledger,
        });
        nextLegacyTagAudit = auditRes.nextAudit;
        legacyTaggedCount = auditRes.taggedCount;
        legacyRepairedDescCount = auditRes.repairedDescCount;
      }

      for (const [k, v] of Object.entries(curBag)) {
        if (!v || Number(v.数量 || 0) <= 0) delete curBag[k];
      }
      return true;
    });

    state.syncedMvuBuffs = nextSyncedBuffs;
    state.legacyTagAudit = nextLegacyTagAudit;
    state.lastTurnOps = appliedOps;
    state.pendingOps = [];
    if (cursor.msgId >= 0) {
      state.lastSettledMsgId = cursor.msgId;
      state.lastSettledSwipeId = cursor.swipeId;
      state.floorSnapshots[String(cursor.msgId)] = extractCompactSnapshot(state);
    }
    saveManorState(state);
    preTurnBaselineCache = null;
    notifyPromptSync();

    return {
      settled: true,
      committedOpsCount: appliedOps.length,
      maturedNow,
      repairedCount,
      craftPromotions,
      legacyTaggedCount,
      legacyRepairedDescCount,
    };
  })();

  try {
    return await activeSettlePromise;
  } finally {
    activeSettlePromise = null;
  }
}
