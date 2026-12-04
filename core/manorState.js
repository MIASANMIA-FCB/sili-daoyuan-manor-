/**
 * 玄天仙庄状态管理、三品灵石经济、无损 v4→v5 迁移、楼层快照与全局增益计算
 * (v1.3.0 升级：新增 syncedMvuBuffs 差值锚点、pendingOps 预存队列与 floorSnapshots 楼层回溯快照)
 */

import {
  ACQUIRED_COST_MULTIPLIER,
  FACILITY_TIER_COSTS,
  HALL_FACILITY_SLOTS,
  INNATE_FORTUNE_BONUS,
  PLOT_NAMES,
  PLOT_SPIRIT_LEVELS,
  detectItemTier,
  getBuildingTierInfo,
} from './manorData.js';
import {
  checkFarmingFortune,
  getLegacyStateStorageKey,
  getStateStorageKey,
  readJson,
  writeJson,
} from './stHostAdapter.js';
import { analyzeSpiritRoot } from './spiritRootEngine.js';
import { analyzeSpecializedGongfa } from './gongfaEngine.js';
import { isItemCompatibleWithSlot } from './slotCompat.js';

const MAX_FLOOR_SNAPSHOTS = 24;

export function createDefaultFacilities() {
  const res = {};
  for (const [hallId, slots] of Object.entries(HALL_FACILITY_SLOTS)) {
    res[hallId] = {};
    for (const s of slots) {
      res[hallId][s.id] = {
        tier: 1,
        equipped: null,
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
    version: 5,
    acquiredOpened: false,
    unlockedCount: 2,
    buildings: { field: 1, alchemy: 1, forge: 1, pets: 1 },
    facilities: createDefaultFacilities(),
    plots,
    stationedPets: [],
    lastSettledMsgId: -1,
    lastSettledSwipeId: 0,
    totalHarvested: 0,
    syncedMvuBuffs: {
      alchemySuccess: 0,
      forgeSuccess: 0,
    },
    pendingOps: [],
    lastTurnOps: [],
    floorSnapshots: {},
    legacyTagAudit: {},
  };
}

export function normalizeState(raw) {
  const def = createDefaultState();
  if (!raw || typeof raw !== 'object') return def;

  const st = {
    ...def,
    ...raw,
    version: 5,
    buildings: {
      field: Math.max(1, Math.min(5, Number(raw.buildings?.field) || 1)),
      alchemy: Math.max(1, Math.min(5, Number(raw.buildings?.alchemy) || 1)),
      forge: Math.max(1, Math.min(5, Number(raw.buildings?.forge) || 1)),
      pets: Math.max(1, Math.min(5, Number(raw.buildings?.pets) || 1)),
    },
    facilities: createDefaultFacilities(),
    plots: def.plots.map((dp, i) => ({
      ...dp,
      ...(Array.isArray(raw.plots) && raw.plots[i] ? raw.plots[i] : {}),
      id: i,
      name: PLOT_NAMES[i],
    })),
    stationedPets: Array.isArray(raw.stationedPets) ? raw.stationedPets.slice() : [],
    syncedMvuBuffs: {
      alchemySuccess: Math.max(0, Number(raw.syncedMvuBuffs?.alchemySuccess) || 0),
      forgeSuccess: Math.max(0, Number(raw.syncedMvuBuffs?.forgeSuccess) || 0),
    },
    pendingOps: Array.isArray(raw.pendingOps) ? raw.pendingOps.filter(x => x && typeof x === 'object' && x.type) : [],
    lastTurnOps: Array.isArray(raw.lastTurnOps) ? raw.lastTurnOps.filter(x => x && typeof x === 'object' && x.type) : [],
    floorSnapshots: raw.floorSnapshots && typeof raw.floorSnapshots === 'object' ? { ...raw.floorSnapshots } : {},
    legacyTagAudit: raw.legacyTagAudit && typeof raw.legacyTagAudit === 'object' ? { ...raw.legacyTagAudit } : {},
  };

  if (raw.facilities && typeof raw.facilities === 'object') {
    for (const [hallId, slots] of Object.entries(HALL_FACILITY_SLOTS)) {
      for (const s of slots) {
        const saved = raw.facilities?.[hallId]?.[s.id];
        if (saved && typeof saved === 'object') {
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
  // 老存档兼容：已有任何建设/种植/升级进度则自动视为已开辟，免重复扣灵石
  if (raw.acquiredOpened === undefined) {
    const hasLegacyProgress =
      (Number(raw.unlockedCount) || 0) > 2 ||
      (Number(raw.totalHarvested) || 0) > 0 ||
      Object.values(st.buildings).some(lv => lv > 1) ||
      st.plots.some(p => Boolean(p.herb) || (p.spiritLv || 1) > 1) ||
      Object.values(st.facilities).some(hall =>
        Object.values(hall).some(s => (s.tier || 1) > 1 || Boolean(s.equipped))
      );
    st.acquiredOpened = hasLegacyProgress;
  } else {
    st.acquiredOpened = Boolean(raw.acquiredOpened);
  }
  st.unlockedCount = Math.max(1, Math.min(9, Number(st.unlockedCount) || 2));

  // 裁剪过旧的楼层快照，保持 localStorage 轻量
  const snapKeys = Object.keys(st.floorSnapshots)
    .map(k => Number(k))
    .filter(n => Number.isFinite(n))
    .sort((a, b) => a - b);
  while (snapKeys.length > MAX_FLOOR_SNAPSHOTS) {
    const dropKey = snapKeys.shift();
    delete st.floorSnapshots[String(dropKey)];
  }
  return st;
}

export function loadManorState() {
  const keyV5 = getStateStorageKey();
  const savedV5 = readJson(keyV5, null);
  if (savedV5) return normalizeState(savedV5);

  // 无损自动迁移旧版 v4 存档
  const savedV4 = readJson(getLegacyStateStorageKey(), null);
  if (savedV4) {
    const migrated = normalizeState(savedV4);
    writeJson(keyV5, migrated);
    return migrated;
  }
  return createDefaultState();
}

export function saveManorState(state) {
  const norm = normalizeState(state);
  writeJson(getStateStorageKey(), norm);
  return norm;
}

export function extractCompactSnapshot(state) {
  return {
    acquiredOpened: Boolean(state.acquiredOpened),
    unlockedCount: state.unlockedCount,
    buildings: structuredClone(state.buildings),
    facilities: structuredClone(state.facilities),
    plots: structuredClone(state.plots),
    stationedPets: structuredClone(state.stationedPets),
    totalHarvested: state.totalHarvested || 0,
    pendingOps: structuredClone(state.pendingOps || []),
    syncedMvuBuffs: structuredClone(state.syncedMvuBuffs),
    legacyTagAudit: structuredClone(state.legacyTagAudit || {}),
  };
}

export function applyCompactSnapshot(state, snap) {
  if (!snap || typeof snap !== 'object') return state;
  state.acquiredOpened = snap.acquiredOpened !== undefined ? Boolean(snap.acquiredOpened) : state.acquiredOpened;
  state.unlockedCount = snap.unlockedCount ?? state.unlockedCount;
  state.buildings = structuredClone(snap.buildings || state.buildings);
  state.facilities = structuredClone(snap.facilities || state.facilities);
  state.plots = structuredClone(snap.plots || state.plots);
  state.stationedPets = structuredClone(snap.stationedPets || []);
  state.totalHarvested = snap.totalHarvested ?? state.totalHarvested;
  // v1.5 及更早的快照没有队列字段，仍使用原有的重 Roll 兜底逻辑。
  if (Array.isArray(snap.pendingOps)) state.pendingOps = structuredClone(snap.pendingOps);
  state.syncedMvuBuffs = structuredClone(snap.syncedMvuBuffs || { alchemySuccess: 0, forgeSuccess: 0 });
  state.legacyTagAudit = structuredClone(snap.legacyTagAudit || {});
  return state;
}

export function exportManorStateJson() {
  return JSON.stringify(loadManorState(), null, 2);
}

export function importManorStateJson(jsonStr) {
  const parsed = JSON.parse(jsonStr);
  return saveManorState(parsed);
}

/**
 * 解析当前存档的仙庄归属模式：
 * - innate：天生拥有「真·种田流」气运（且未受压制），享先天福地加成与 1.0x 标准造价
 * - acquired：无气运但已耗费 10 上品灵石后天开辟随身洞府，享全部五殿玩法（造价 1.25x，初始 1 亩灵田）
 * - locked：无气运且尚未开辟，进入「芥子辟界」引导页且后台 0 Token 静默
 */
export function resolveManorAccessMode(state, statData) {
  const fortune = checkFarmingFortune(statData);
  const isInnate = Boolean(fortune.hasFortune && !fortune.suppressed);
  const isAcquiredOpened = Boolean(state?.acquiredOpened);
  const isOpened = isInnate || isAcquiredOpened;
  const mode = isInnate ? 'innate' : isOpened ? 'acquired' : 'locked';
  const costMultiplier = isInnate ? 1.0 : ACQUIRED_COST_MULTIPLIER;
  return {
    mode,
    isInnate,
    isAcquired: !isInnate && isOpened,
    isOpened,
    fortune,
    costMultiplier,
    badgeLabel: isInnate ? '先天仙庄 · 真种田流' : isOpened ? '后天随身洞府' : '芥子辟界 · 未开辟',
    shortName: isInnate ? '玄天仙庄' : '随身洞府',
    narrativeVenue: isInnate ? '随身「玄天仙庄」' : '后天开辟的随身芥子洞府',
  };
}

export function applyManorCostMultiplier(rawCostMid, costMultiplier = 1) {
  const raw = Math.max(0, Number(rawCostMid) || 0);
  if (raw === 0) return 0;
  return Math.max(1, Math.round(raw * (Number(costMultiplier) || 1)));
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

export function applySpiritStoneSpendToBag(statData, costMid) {
  const cost = Math.max(0, Math.round(Number(costMid) || 0));
  if (cost === 0) return true;
  const stones = readSpiritStones(statData);
  if (stones.totalMid < cost) return false;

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
}

export function formatStoneCost(midUnits) {
  const val = Math.max(0, Math.round(Number(midUnits) || 0));
  if (val === 0) return '免费';
  if (val >= 10000 && val % 10000 === 0) return `${val / 10000} 极品灵石`;
  if (val >= 10000) {
    const top = Math.floor(val / 10000);
    const hi = Math.floor((val % 10000) / 100);
    const mid = val % 100;
    return `${top}极品${hi ? ` ${hi}上品` : ''}${mid ? ` ${mid}中品` : ''}`;
  }
  if (val >= 100 && val % 100 === 0) return `${val / 100} 上品灵石`;
  if (val >= 100) return `${Math.floor(val / 100)}上品 ${val % 100}中品`;
  return `${val} 中品灵石`;
}

export function getSlotEffectiveTier(slotState) {
  if (!slotState) return 1;
  if (slotState.equipped) {
    return Math.max(1, Math.min(9, Number(slotState.equipped.tier) || 1));
  }
  return Math.max(1, Math.min(9, Number(slotState.tier) || 1));
}

/**
 * 检查正文中是否已消耗/损毁/赠送了原本装在仙庄设施槽位上的原物；若是则安全自动卸下
 */
export function sanitizeMissingEquippedItems(state, statData) {
  if (!statData?.主角) return [];
  const artifacts = statData.主角.器物 || {};
  const bag = statData.主角.储物袋 || {};
  const removed = [];

  for (const [hallId, slots] of Object.entries(HALL_FACILITY_SLOTS)) {
    for (const s of slots) {
      const slotSt = state.facilities?.[hallId]?.[s.id];
      const eq = slotSt?.equipped;
      if (!eq?.name) continue;
      const inArtifacts = Boolean(artifacts[eq.name] && artifacts[eq.name].状态 !== '已损毁');
      const inBag = Number(bag[eq.name]?.数量 || 0) > 0;
      if (!inArtifacts && !inBag) {
        removed.push({ hallId, slotId: s.id, name: eq.name });
        slotSt.equipped = null;
      }
    }
  }
  return removed;
}

/**
 * 综合计算：整体殿宇(Lv.1~5丰厚) + 庄园共鸣 + 专精百艺功法 + 灵根共鸣 + 殿内设施(1~9阶温和辅助)
 */
export function computeManorBonuses(state, statData) {
  const hero = statData?.主角 || {};
  const accessMode = resolveManorAccessMode(state, statData);
  const root = analyzeSpiritRoot(hero);
  const gongfa = analyzeSpecializedGongfa(hero);
  const manorLv = getManorResonanceLevel(state);
  const innateFieldGrowth = accessMode.isInnate ? INNATE_FORTUNE_BONUS.fieldGrowthPct : 0;
  const innateAlchSuccess = accessMode.isInnate ? INNATE_FORTUNE_BONUS.alchemySuccess : 0;
  const innateForgeSuccess = accessMode.isInnate ? INNATE_FORTUNE_BONUS.forgeSuccess : 0;

  const fLv = state.buildings.field || 1;
  const aLv = state.buildings.alchemy || 1;
  const fgLv = state.buildings.forge || 1;
  const pLv = state.buildings.pets || 1;

  // 1. 庄园总阶共鸣（全庄园大增幅）
  const manorBonusPct = [0, 0, 25, 60, 110, 180][manorLv] || 0;
  const manorCraftSuccess = [0, 0, 6, 12, 20, 30][manorLv] || 0;
  const manorMutateBonus = manorLv >= 5 ? 20 : manorLv >= 4 ? 8 : 0;
  const manorGlobalGongfa = gongfa.active.manor?.values?.globalPct || 0;

  const fTier = (hall, id) => getSlotEffectiveTier(state.facilities?.[hall]?.[id]);

  // 2. 灵药园
  const bFieldGrowth = [0, 0, 35, 80, 150, 260][fLv] || 0;
  const bFieldMutate = [0, 0, 6, 15, 28, 45][fLv] || 0;
  const bFieldYield = [0, 0, 10, 22, 40, 100][fLv] || 0;
  const bAccelDiscount = [0, 0, 0, 15, 30, 45][fLv] || 0;

  const gfField = gongfa.active.field?.values || {};
  const facFieldGrowth = (fTier('field', 'soil') - 1) * 4;
  const facFieldMutate = (fTier('field', 'array') - 1) * 2 + (fTier('field', 'shield') - 1) * 1;
  const fieldGrowthBase =
    bFieldGrowth +
    manorBonusPct +
    manorGlobalGongfa +
    facFieldGrowth +
    root.bonuses.growthPct +
    (gfField.growthPct || 0) +
    innateFieldGrowth;
  const fieldMutatePct =
    bFieldMutate +
    manorMutateBonus +
    facFieldMutate +
    root.bonuses.mutatePct +
    (gfField.mutatePct || 0);
  const fieldYieldBonusPct =
    bFieldYield +
    (fTier('field', 'water') - 1) * 3 +
    (fTier('field', 'tool') - 1) * 2 +
    root.bonuses.yieldBonusChance +
    (gfField.doubleHarvestChance || 0);
  const fieldAccelDiscountPct = Math.min(75, bAccelDiscount + (gfField.accelDiscountPct || 0));

  // 3. 炼丹房
  const bAlchSuccess = [0, 0, 8, 16, 26, 38][aLv] || 0;
  const bAlchQuality = [0, 0, 10, 22, 38, 60][aLv] || 0;
  const bAlchDoublePill = [0, 0, 0, 15, 30, 50][aLv] || 0;
  const gfAlch = gongfa.active.alchemy?.values || {};
  const facAlchSuccess = Math.round(
    (fTier('alchemy', 'cauldron') - 1) * 1.5 +
    (fTier('alchemy', 'fire') - 1) * 1.5 +
    (fTier('alchemy', 'cabinet') - 1) * 0.5
  );
  const manorAlchGongfa = Math.round(manorGlobalGongfa * 0.25);

  const alchemySuccessBonus = Math.round(
    bAlchSuccess +
    manorCraftSuccess +
    facAlchSuccess +
    root.bonuses.alchemySuccess +
    (gfAlch.successPct || 0) +
    manorAlchGongfa +
    innateAlchSuccess
  );
  const alchemyQualityPct = Math.round(
    bAlchQuality +
    (fTier('alchemy', 'purify') - 1) * 2.5 +
    (fTier('alchemy', 'condense') - 1) * 2 +
    root.bonuses.alchemyQualityPct +
    (gfAlch.qualityPct || 0)
  );
  const alchemyDoublePillChance = Math.min(85, bAlchDoublePill + (gfAlch.doublePillChance || 0));
  const alchemyProtectHerbChance = Math.min(85, (aLv >= 4 ? 20 : 0) + (gfAlch.protectMainHerbChance || 0));

  // 4. 炼器房
  const bForgeSuccess = [0, 0, 8, 16, 26, 38][fgLv] || 0;
  const bForgeRepair = [0, 1, 3, 6, 10, 16][fgLv] || 1;
  const bForgeProtectMat = [0, 0, 0, 20, 40, 55][fgLv] || 0;
  const gfForge = gongfa.active.forge?.values || {};
  const facForgeSuccess = Math.round(
    (fTier('forge', 'anvil') - 1) * 1.5 +
    (fTier('forge', 'flame') - 1) * 1.5 +
    (fTier('forge', 'hammer') - 1) * 1 +
    (fTier('forge', 'thunder') - 1) * 0.5
  );
  const manorForgeGongfa = Math.round(manorGlobalGongfa * 0.25);

  const forgeSuccessBonus = Math.round(
    bForgeSuccess +
    manorCraftSuccess +
    facForgeSuccess +
    root.bonuses.forgeSuccess +
    (gfForge.successPct || 0) +
    manorForgeGongfa +
    innateForgeSuccess
  );
  const forgeRepairPerTurn =
    bForgeRepair +
    (fTier('forge', 'nourish') - 1) * 1 +
    (root.bonuses.forgeRepairBonus || 0) +
    (gfForge.repairPerTurn || 0);
  const forgeProtectMatChance = Math.min(85, bForgeProtectMat + (gfForge.protectMatChance || 0));

  // 5. 灵宠房
  const bPetExtraSlots = [0, 0, 1, 1, 2, 3][pLv] || 0;
  const bPetSpeed = [0, 0, 25, 60, 110, 180][pLv] || 0;
  const bPetFeedBoost = [0, 0, 15, 35, 60, 100][pLv] || 0;
  const gfPets = gongfa.active.pets?.values || {};

  const nestBonusSlots = fTier('pets', 'nest') >= 9 ? 2 : fTier('pets', 'nest') >= 5 ? 1 : 0;
  const maxPetSlots = Math.min(8, 2 + bPetExtraSlots + nestBonusSlots + (root.bonuses.extraPetSlot || 0));
  const petsObj = statData?.灵宠 && typeof statData.灵宠 === 'object' ? statData.灵宠 : {};
  const activePets = (state.stationedPets || []).filter(n => Boolean(petsObj[n]));
  const petSpeedBonusPct = activePets.length > 0
    ? activePets.length * (12 + (fTier('pets', 'spring') - 1) * 2) + bPetSpeed + root.bonuses.petSpeedPct + (gfPets.petSpeedPct || 0)
    : 0;
  const petFeedBoostPct = bPetFeedBoost + (fTier('pets', 'bowl') - 1) * 5 + (gfPets.feedBoostPct || 0);
  const petTurnGrowth = (pLv >= 3 ? pLv - 1 : 0) + (gfPets.turnGrowth || 0);
  const petTurnFavor = (pLv >= 4 ? 1 : 0) + (gfPets.turnFavor || 0);

  const heroMpFeedPerTurn = ([0, 0, 5, 10, 18, 30][manorLv] || 0) + (gongfa.active.manor?.values?.heroFeedBonus || 0);
  const heroExpFeedPerTurn = [0, 0, 0, 2, 4, 8][manorLv] || 0;

  const breakdown = {
    alchemy: {
      building: bAlchSuccess,
      resonance: manorCraftSuccess,
      facilities: facAlchSuccess,
      root: root.bonuses.alchemySuccess,
      gongfa: (gfAlch.successPct || 0) + manorAlchGongfa,
      innate: innateAlchSuccess,
    },
    forge: {
      building: bForgeSuccess,
      resonance: manorCraftSuccess,
      facilities: facForgeSuccess,
      root: root.bonuses.forgeSuccess,
      gongfa: (gfForge.successPct || 0) + manorForgeGongfa,
      innate: innateForgeSuccess,
    },
    fieldGrowth: {
      building: bFieldGrowth,
      resonance: manorBonusPct,
      facilities: facFieldGrowth,
      root: root.bonuses.growthPct,
      gongfa: (gfField.growthPct || 0) + manorGlobalGongfa,
      pets: petSpeedBonusPct,
      innate: innateFieldGrowth,
    },
    fieldMutate: {
      building: bFieldMutate,
      resonance: manorMutateBonus,
      facilities: facFieldMutate,
      root: root.bonuses.mutatePct,
      gongfa: gfField.mutatePct || 0,
    },
  };

  return {
    accessMode,
    costMultiplier: accessMode.costMultiplier,
    innateFieldGrowth,
    innateAlchSuccess,
    innateForgeSuccess,
    root,
    gongfa,
    manorLv,
    manorBonusPct,
    manorCraftSuccess,
    fieldGrowthPct: fieldGrowthBase + petSpeedBonusPct,
    fieldMutatePct,
    fieldYieldBonusPct,
    fieldAccelDiscountPct,
    alchemySuccessBonus,
    alchemyQualityPct,
    alchemyDoublePillChance,
    alchemyProtectHerbChance,
    forgeSuccessBonus,
    forgeRepairPerTurn,
    forgeProtectMatChance,
    maxPetSlots,
    activePets,
    petSpeedBonusPct,
    petFeedBoostPct,
    petTurnGrowth,
    petTurnFavor,
    heroMpFeedPerTurn,
    heroExpFeedPerTurn,
    breakdown,
  };
}

/**
 * 计算炼丹 / 炼器「本体固有基础成功率」与「目标 MVU 成功率（含仙庄差值同步）」
 * 确保：
 * 1. 正文奇遇提升的基础成功率 100% 保留；
 * 2. 仙庄升级/装卸器物/灵根功法提升只同步净差值 ±Δ，绝不无限叠加；
 * 3. 即使触及 99% 上限再卸下器物，也能无损还原本体固有成功率。
 */
export function computeCraftSyncDelta(rawMvuStatData, syncedMvuBuffs, effBonuses) {
  const rawAlch = Math.max(0, Math.min(100, Number(rawMvuStatData?.主角?.炼丹?.成功率 ?? 0) || 0));
  const rawForge = Math.max(0, Math.min(100, Number(rawMvuStatData?.主角?.炼器?.成功率 ?? 0) || 0));

  const prevSyncedAlch = Math.max(0, Number(syncedMvuBuffs?.alchemySuccess ?? 0) || 0);
  const prevSyncedForge = Math.max(0, Number(syncedMvuBuffs?.forgeSuccess ?? 0) || 0);

  const intrinsicAlch = Math.max(0, rawAlch - prevSyncedAlch);
  const intrinsicForge = Math.max(0, rawForge - prevSyncedForge);

  const targetAlch = Math.min(99, Math.max(0, intrinsicAlch + (effBonuses?.alchemySuccessBonus || 0)));
  const targetForge = Math.min(99, Math.max(0, intrinsicForge + (effBonuses?.forgeSuccessBonus || 0)));

  const nextSyncedAlch = Math.max(0, targetAlch - intrinsicAlch);
  const nextSyncedForge = Math.max(0, targetForge - intrinsicForge);

  return {
    alchemy: {
      rawMvu: rawAlch,
      intrinsicBase: intrinsicAlch,
      manorBuff: effBonuses?.alchemySuccessBonus || 0,
      targetMvu: targetAlch,
      delta: targetAlch - rawAlch,
      nextSyncedBuff: nextSyncedAlch,
    },
    forge: {
      rawMvu: rawForge,
      intrinsicBase: intrinsicForge,
      manorBuff: effBonuses?.forgeSuccessBonus || 0,
      targetMvu: targetForge,
      delta: targetForge - rawForge,
      nextSyncedBuff: nextSyncedForge,
    },
  };
}

export function collectSwappableItems(statData, hallId, slotDef) {
  const results = [];
  const artifacts = statData?.主角?.器物 || {};
  const bag = statData?.主角?.储物袋 || {};
  const slotId = slotDef?.id;

  for (const [name, obj] of Object.entries(artifacts)) {
    if (!obj || typeof obj !== 'object') continue;
    if (obj.状态 === '已损毁') continue;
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

export function getFacilityUpgradeCost(nextTier) {
  return FACILITY_TIER_COSTS[nextTier] || 12000;
}

export function getBuildingUpgradeCost(nextLv, hallId = 'field') {
  return getBuildingTierInfo(hallId, nextLv || 2)?.cost || 0;
}
