/**
 * 玄天仙庄状态管理、三品灵石经济、防重算回合推进、器物替换与全局增益计算
 */

import {
  BUILDING_TIERS,
  FACILITY_TIER_COSTS,
  HALL_FACILITY_SLOTS,
  MANOR_RESONANCE,
  PLOT_NAMES,
  PLOT_SPIRIT_LEVELS,
  detectItemTier,
} from './manorData.js';
import {
  getLatestMessageId,
  getStateStorageKey,
  mutateMvuData,
  readJson,
  readLatestMvuData,
  writeJson,
} from './stHostAdapter.js';
import { analyzeSpiritRoot } from './spiritRootEngine.js';
import { isItemCompatibleWithSlot } from './slotCompat.js';

function createDefaultFacilities() {
  const res = {};
  for (const [hallId, slots] of Object.entries(HALL_FACILITY_SLOTS)) {
    res[hallId] = {};
    for (const s of slots) {
      res[hallId][s.id] = {
        tier: 1, // 预置普通设施从一阶开始（1~9阶）
        equipped: null, // 若替换为玩家器物/物品：{ name, source: 'artifact'|'bag', tier, levelText, typeText, desc }
      };
    }
  }
  return res;
}

export function createDefaultState() {
  const plots = [];
  for (let i = 0; i < 9; i++) {
    plots.push({
      id: i,
      name: PLOT_NAMES[i],
      spiritLv: 1,
      herb: null,
    });
  }
  return {
    version: 4,
    unlockedCount: 2,
    buildings: { field: 1, alchemy: 1, forge: 1, pets: 1 },
    facilities: createDefaultFacilities(),
    plots,
    stationedPets: [],
    lastSettledMsgId: -1,
    totalHarvested: 0,
  };
}

export function normalizeState(raw) {
  const def = createDefaultState();
  if (!raw || typeof raw !== 'object') return def;
  const st = {
    ...def,
    ...raw,
    buildings: { ...def.buildings, ...(raw.buildings || {}) },
    facilities: createDefaultFacilities(),
    plots: def.plots.map((dp, i) => ({
      ...dp,
      ...(Array.isArray(raw.plots) && raw.plots[i] ? raw.plots[i] : {}),
      id: i,
      name: PLOT_NAMES[i],
    })),
    stationedPets: Array.isArray(raw.stationedPets) ? raw.stationedPets : [],
  };
  if (raw.facilities && typeof raw.facilities === 'object') {
    for (const [hallId, slots] of Object.entries(HALL_FACILITY_SLOTS)) {
      for (const s of slots) {
        const saved = raw.facilities?.[hallId]?.[s.id];
        if (saved && typeof saved === 'object') {
          // 已装备的器物若不适配该槽位（旧版本误装的令牌等），自动卸下
          const eq = saved.equipped && saved.equipped.name ? saved.equipped : null;
          const eqOk = eq && isItemCompatibleWithSlot(hallId, s.id, eq.name, eq.typeText, eq.desc);
          st.facilities[hallId][s.id] = {
            tier: Math.max(1, Math.min(9, Number(saved.tier) || 1)),
            equipped: eqOk ? eq : null,
          };
        }
      }
    }
  }
  st.unlockedCount = Math.max(2, Math.min(9, Number(st.unlockedCount) || 2));
  return st;
}

export function loadManorState() {
  return normalizeState(readJson(getStateStorageKey(), null));
}

export function saveManorState(state) {
  const norm = normalizeState(state);
  writeJson(getStateStorageKey(), norm);
  return norm;
}

export function exportManorStateJson() {
  return JSON.stringify(loadManorState(), null, 2);
}

export function importManorStateJson(jsonStr) {
  const parsed = JSON.parse(jsonStr);
  return saveManorState(parsed);
}

export function getManorResonanceLevel(state) {
  const b = state?.buildings || {};
  return Math.max(1, Math.min(5, Math.min(b.field || 1, b.alchemy || 1, b.forge || 1, b.pets || 1)));
}

/**
 * 三品灵石系统（仅中品 / 上品 / 极品，1:100 换算）
 */
export function readSpiritStones(statData) {
  const bag = statData?.主角?.储物袋 || {};
  const mid = Math.max(0, Number(bag['中品灵石']?.数量 ?? 0) || 0);
  const high = Math.max(0, Number(bag['上品灵石']?.数量 ?? 0) || 0);
  const top = Math.max(0, Number(bag['极品灵石']?.数量 ?? 0) || 0);
  return {
    中品灵石: mid,
    上品灵石: high,
    极品灵石: top,
    totalMid: mid + high * 100 + top * 10000,
  };
}

export function formatStoneCost(midUnits) {
  const val = Math.max(0, Math.round(Number(midUnits) || 0));
  if (val === 0) return '免费';
  if (val >= 10000 && val % 10000 === 0) return `${val / 10000} 极品灵石`;
  if (val >= 10000) return `${Math.floor(val / 10000)}极品 ${Math.floor((val % 10000) / 100)}上品`;
  if (val >= 100 && val % 100 === 0) return `${val / 100} 上品灵石`;
  if (val >= 100) return `${Math.floor(val / 100)}上品 ${val % 100}中品`;
  return `${val} 中品灵石`;
}

export async function spendSpiritStones(midUnits) {
  const cost = Math.max(0, Math.round(Number(midUnits) || 0));
  if (cost === 0) return { ok: true };

  let failReason = '';
  const res = await mutateMvuData((statData) => {
    const stones = readSpiritStones(statData);
    if (stones.totalMid < cost) {
      failReason = `灵石不足（需 ${formatStoneCost(cost)}，当前合计折合 ${stones.totalMid} 中品灵石）`;
      return false;
    }
    const remaining = stones.totalMid - cost;
    const newTop = Math.floor(remaining / 10000);
    const newHigh = Math.floor((remaining % 10000) / 100);
    const newMid = remaining % 100;

    if (!statData.主角) statData.主角 = {};
    if (!statData.主角.储物袋 || typeof statData.主角.储物袋 !== 'object') statData.主角.储物袋 = {};
    const bag = statData.主角.储物袋;

    const setStone = (k, qty, desc) => {
      if (qty > 0) {
        bag[k] = { 描述: bag[k]?.描述 || desc, 数量: qty };
      } else if (bag[k]) {
        delete bag[k];
      }
    };
    setStone('极品灵石', newTop, '天地灵脉凝结的至纯极品灵石');
    setStone('上品灵石', newHigh, '蕴含磅礴灵气的上品灵石');
    setStone('中品灵石', newMid, '玄天界通用中品灵石');
    return true;
  });

  if (!res.ok) return { ok: false, reason: failReason || res.reason || '扣除灵石失败' };
  return { ok: true };
}

/**
 * 读取某个设施槽位的当前有效品阶（1~9阶）
 */
export function getSlotEffectiveTier(slotState) {
  if (!slotState) return 1;
  if (slotState.equipped) {
    return Math.max(1, Math.min(9, Number(slotState.equipped.tier) || 1));
  }
  return Math.max(1, Math.min(9, Number(slotState.tier) || 1));
}

/**
 * 综合计算庄园建筑 + 可替换设施(1~9阶) + 灵根共鸣(天地玄黄凡) + 庄园总阶共鸣的全部数值加成
 */
export function computeManorBonuses(state, statData) {
  const hero = statData?.主角 || {};
  const root = analyzeSpiritRoot(hero);
  const manorLv = getManorResonanceLevel(state);
  const manorBonusPct = [0, 0, 15, 35, 65, 110][manorLv] || 0;
  const bMult = (lv) => [0, 0, 15, 35, 65, 110][lv] || 0;

  const fTier = (hall, id) => getSlotEffectiveTier(state.facilities?.[hall]?.[id]);

  // 灵药园
  const fieldGrowthPct =
    bMult(state.buildings.field) +
    manorBonusPct +
    (fTier('field', 'soil') - 1) * 10 +
    root.bonuses.growthPct;
  const fieldMutatePct =
    (fTier('field', 'array') - 1) * 4 +
    (state.buildings.field - 1) * 3 +
    root.bonuses.mutatePct;
  const fieldYieldBonusPct =
    (fTier('field', 'water') - 1) * 6 +
    (fTier('field', 'tool') - 1) * 4 +
    root.bonuses.yieldBonusChance;

  // 炼丹房
  const alchemySuccessBonus =
    (state.buildings.alchemy - 1) * 4 +
    (manorLv >= 2 ? 4 : 0) + (manorLv >= 4 ? 8 : 0) +
    (fTier('alchemy', 'cauldron') - 1) * 3 +
    (fTier('alchemy', 'fire') - 1) * 3 +
    root.bonuses.alchemySuccess;
  const alchemyQualityPct =
    (fTier('alchemy', 'purify') - 1) * 5 +
    (fTier('alchemy', 'condense') - 1) * 4 +
    root.bonuses.alchemyQualityPct;

  // 炼器房
  const forgeSuccessBonus =
    (state.buildings.forge - 1) * 4 +
    (manorLv >= 2 ? 4 : 0) + (manorLv >= 4 ? 8 : 0) +
    (fTier('forge', 'anvil') - 1) * 3 +
    (fTier('forge', 'flame') - 1) * 3 +
    (fTier('forge', 'hammer') - 1) * 2 +
    root.bonuses.forgeSuccess;
  const forgeRepairPerTurn =
    1 + (fTier('forge', 'nourish') - 1) * 2 + Math.floor(root.bonuses.nourishBoostPct / 15);

  // 灵宠房
  const maxPetSlots = Math.min(
    6,
    2 + Math.floor((fTier('pets', 'nest') - 1) / 2) + (root.bonuses.extraPetSlot || 0)
  );
  const petsObj = statData?.灵宠 && typeof statData.灵宠 === 'object' ? statData.灵宠 : {};
  const activePets = (state.stationedPets || []).filter(n => Boolean(petsObj[n]));
  const petSpeedBonusPct =
    activePets.length * (10 + (fTier('pets', 'spring') - 1) * 4) +
    (activePets.length > 0 ? root.bonuses.petSpeedPct : 0);

  return {
    root,
    manorLv,
    manorBonusPct,
    fieldGrowthPct: fieldGrowthPct + petSpeedBonusPct,
    fieldMutatePct,
    fieldYieldBonusPct,
    alchemySuccessBonus,
    alchemyQualityPct,
    forgeSuccessBonus,
    forgeRepairPerTurn,
    maxPetSlots,
    activePets,
    petSpeedBonusPct,
  };
}

/**
 * 收集玩家 MVU `主角.器物` 与 `主角.储物袋` 中可装入某殿堂设施槽位的器物/物品
 */
export function collectSwappableItems(statData, hallId, slotDef) {
  const results = [];
  const artifacts = statData?.主角?.器物 || {};
  const bag = statData?.主角?.储物袋 || {};
  const slotId = slotDef?.id;

  for (const [name, obj] of Object.entries(artifacts)) {
    if (!obj || typeof obj !== 'object') continue;
    const typeText = String(obj.类型 || '');
    const desc = String(obj.描述 || '暂无描述');
    if (!isItemCompatibleWithSlot(hallId, slotId, name, typeText, desc)) continue;
    results.push({
      name,
      source: 'artifact',
      sourceLabel: '器物栏',
      tier: detectItemTier(name, obj),
      levelText: String(obj.等级 || ''),
      typeText,
      desc,
    });
  }

  for (const [name, obj] of Object.entries(bag)) {
    if (!obj || typeof obj !== 'object' || Number(obj.数量 || 0) <= 0) continue;
    const desc = String(obj.描述 || '暂无描述');
    if (!isItemCompatibleWithSlot(hallId, slotId, name, '', desc)) continue;
    results.push({
      name,
      source: 'bag',
      sourceLabel: `储物袋×${obj.数量}`,
      tier: detectItemTier(name, obj),
      levelText: '',
      typeText: '',
      desc,
    });
  }

  results.sort((a, b) => b.tier - a.tier);
  return results;
}

/**
 * 回合结算（带楼层 ID 防重算保护：删除/重roll 同一楼层不重复推进）
 */
export async function settleTurnIfNeeded(force = false) {
  const msgId = getLatestMessageId();
  const state = loadManorState();
  if (!force && msgId >= 0 && msgId <= state.lastSettledMsgId) {
    return { settled: false };
  }

  const mvu = readLatestMvuData();
  const statData = mvu?.stat_data || {};
  const bonuses = computeManorBonuses(state, statData);

  // 1. 推进灵田生长
  let maturedNow = 0;
  for (let i = 0; i < state.unlockedCount; i++) {
    const plot = state.plots[i];
    if (!plot?.herb) continue;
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

  if (msgId >= 0) state.lastSettledMsgId = msgId;
  saveManorState(state);

  // 2. 器灵温养自动修复受损器物 + 高阶庄园共鸣反哺主角灵力
  let repairedCount = 0;
  const shouldRepair = bonuses.forgeRepairPerTurn > 0;
  const shouldFeedHero = bonuses.manorLv >= 3;
  if (shouldRepair || shouldFeedHero) {
    await mutateMvuData((sd) => {
      if (shouldRepair && sd.主角?.器物 && typeof sd.主角.器物 === 'object') {
        for (const item of Object.values(sd.主角.器物)) {
          if (item && typeof item.损耗度 === 'number' && item.损耗度 > 0 && item.损耗度 < 100) {
            item.损耗度 = Math.max(0, item.损耗度 - bonuses.forgeRepairPerTurn);
            if (item.损耗度 === 0 && item.状态 !== '已损毁') item.状态 = '正常';
            repairedCount++;
          }
        }
      }
      if (shouldFeedHero && sd.主角 && typeof sd.主角.灵力 === 'number') {
        sd.主角.灵力 = Math.min(100, sd.主角.灵力 + bonuses.manorLv * 2);
      }
      return true;
    });
  }

  return { settled: true, maturedNow, repairedCount };
}

export function getFacilityUpgradeCost(nextTier) {
  return FACILITY_TIER_COSTS[nextTier] || 12000;
}

export function getBuildingUpgradeCost(nextLv) {
  return BUILDING_TIERS[(nextLv || 2) - 1]?.cost || 0;
}
