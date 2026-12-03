/**
 * 玄天仙庄状态管理、三品灵石经济、防重算回合推进、器物替换与全局增益计算
 * 收益层次：整体殿宇大升阶(丰厚+质变词条) > 庄园共鸣 > 专精百艺功法 > 灵根共鸣 > 灵田提纯 > 殿内小设施(温和辅助)
 */

import {
  FACILITY_TIER_COSTS,
  HALL_FACILITY_SLOTS,
  PLOT_NAMES,
  PLOT_SPIRIT_LEVELS,
  detectItemTier,
  getBuildingTierInfo,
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
import { analyzeSpecializedGongfa } from './gongfaEngine.js';
import { isItemCompatibleWithSlot } from './slotCompat.js';

function createDefaultFacilities() {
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

export function getSlotEffectiveTier(slotState) {
  if (!slotState) return 1;
  if (slotState.equipped) {
    return Math.max(1, Math.min(9, Number(slotState.equipped.tier) || 1));
  }
  return Math.max(1, Math.min(9, Number(slotState.tier) || 1));
}

/**
 * 综合计算：整体殿宇(Lv.1~5丰厚) + 庄园共鸣 + 专精百艺功法 + 灵根共鸣 + 殿内设施(1~9阶温和辅助)
 */
export function computeManorBonuses(state, statData) {
  const hero = statData?.主角 || {};
  const root = analyzeSpiritRoot(hero);
  const gongfa = analyzeSpecializedGongfa(hero);
  const manorLv = getManorResonanceLevel(state);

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

  // 2. 灵药园（整体建筑大加成 + 专精灵植功法 + 灵根 + 殿内小设施温和辅助）
  const bFieldGrowth = [0, 0, 35, 80, 150, 260][fLv] || 0;
  const bFieldMutate = [0, 0, 6, 15, 28, 45][fLv] || 0;
  const bFieldYield = [0, 0, 10, 22, 40, 100][fLv] || 0; // Lv.5 含保底+1 & 50%再暴击
  const bAccelDiscount = [0, 0, 0, 15, 30, 45][fLv] || 0;

  const gfField = gongfa.active.field?.values || {};
  const fieldGrowthBase =
    bFieldGrowth +
    manorBonusPct +
    manorGlobalGongfa +
    (fTier('field', 'soil') - 1) * 4 +
    root.bonuses.growthPct +
    (gfField.growthPct || 0);
  const fieldMutatePct =
    bFieldMutate +
    manorMutateBonus +
    (fTier('field', 'array') - 1) * 2 +
    (fTier('field', 'shield') - 1) * 1 +
    root.bonuses.mutatePct +
    (gfField.mutatePct || 0);
  const fieldYieldBonusPct =
    bFieldYield +
    (fTier('field', 'water') - 1) * 3 +
    (fTier('field', 'tool') - 1) * 2 +
    root.bonuses.yieldBonusChance +
    (gfField.doubleHarvestChance || 0);
  const fieldAccelDiscountPct = Math.min(75, bAccelDiscount + (gfField.accelDiscountPct || 0));

  // 3. 炼丹房（整体建筑 + 共鸣 + 专精炼丹功法 + 灵根 + 设施温和辅助）
  const bAlchSuccess = [0, 0, 8, 16, 26, 38][aLv] || 0;
  const bAlchQuality = [0, 0, 10, 22, 38, 60][aLv] || 0;
  const bAlchDoublePill = [0, 0, 0, 15, 30, 50][aLv] || 0;
  const gfAlch = gongfa.active.alchemy?.values || {};

  const alchemySuccessBonus = Math.round(
    bAlchSuccess +
    manorCraftSuccess +
    Math.round(manorGlobalGongfa * 0.25) +
    (fTier('alchemy', 'cauldron') - 1) * 1.5 +
    (fTier('alchemy', 'fire') - 1) * 1.5 +
    (fTier('alchemy', 'cabinet') - 1) * 0.5 +
    root.bonuses.alchemySuccess +
    (gfAlch.successPct || 0)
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

  // 4. 炼器房（整体建筑 + 共鸣 + 专精炼器功法 + 灵根 + 设施温和辅助）
  const bForgeSuccess = [0, 0, 8, 16, 26, 38][fgLv] || 0;
  const bForgeRepair = [0, 1, 3, 6, 10, 16][fgLv] || 1;
  const bForgeProtectMat = [0, 0, 0, 20, 40, 55][fgLv] || 0;
  const gfForge = gongfa.active.forge?.values || {};

  const forgeSuccessBonus = Math.round(
    bForgeSuccess +
    manorCraftSuccess +
    Math.round(manorGlobalGongfa * 0.25) +
    (fTier('forge', 'anvil') - 1) * 1.5 +
    (fTier('forge', 'flame') - 1) * 1.5 +
    (fTier('forge', 'hammer') - 1) * 1 +
    (fTier('forge', 'thunder') - 1) * 0.5 +
    root.bonuses.forgeSuccess +
    (gfForge.successPct || 0)
  );
  const forgeRepairPerTurn =
    bForgeRepair +
    (fTier('forge', 'nourish') - 1) * 1 +
    Math.floor(root.bonuses.nourishBoostPct / 15) +
    (gfForge.repairPerTurn || 0);
  const forgeProtectMatChance = Math.min(85, bForgeProtectMat + (gfForge.protectMatChance || 0));

  // 5. 灵宠房（整体建筑扩席+协同 + 专精御兽功法 + 灵根 + 设施温和辅助）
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

  return {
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
  };
}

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
 * 回合结算（防重算保护：灵田生长 + 器灵温养 + 庄园共鸣反哺主角 + 灵宠自养成长）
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

  let repairedCount = 0;
  const shouldRepair = bonuses.forgeRepairPerTurn > 0;
  const shouldFeedHero = bonuses.manorLv >= 2 || (bonuses.gongfa.active.manor?.values?.heroFeedBonus || 0) > 0;
  const shouldFeedPets = bonuses.activePets.length > 0 && (bonuses.petTurnGrowth > 0 || bonuses.petTurnFavor > 0);

  if (shouldRepair || shouldFeedHero || shouldFeedPets) {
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
      if (shouldFeedHero && sd.主角) {
        const mpGain = ([0, 0, 5, 10, 18, 30][bonuses.manorLv] || 0) + (bonuses.gongfa.active.manor?.values?.heroFeedBonus || 0);
        const expGain = [0, 0, 0, 2, 4, 8][bonuses.manorLv] || 0;
        if (mpGain > 0 && typeof sd.主角.灵力 === 'number') {
          sd.主角.灵力 = Math.min(100, sd.主角.灵力 + mpGain);
        }
        if (expGain > 0 && typeof sd.主角.修为 === 'number') {
          sd.主角.修为 = Math.min(100, sd.主角.修为 + expGain);
        }
      }
      if (shouldFeedPets && sd.灵宠 && typeof sd.灵宠 === 'object') {
        for (const petName of bonuses.activePets) {
          const pet = sd.灵宠[petName];
          if (!pet || typeof pet !== 'object') continue;
          if (bonuses.petTurnGrowth > 0 && typeof pet.修为 === 'number') {
            pet.修为 = Math.min(100, pet.修为 + bonuses.petTurnGrowth);
          }
          if (bonuses.petTurnFavor > 0 && typeof pet.亲密度 === 'number') {
            pet.亲密度 = Math.min(100, pet.亲密度 + bonuses.petTurnFavor);
          }
        }
      }
      return true;
    });
  }

  return { settled: true, maturedNow, repairedCount };
}

export function getFacilityUpgradeCost(nextTier) {
  return FACILITY_TIER_COSTS[nextTier] || 12000;
}

export function getBuildingUpgradeCost(nextLv, hallId = 'field') {
  return getBuildingTierInfo(hallId, nextLv || 2)?.cost || 0;
}
