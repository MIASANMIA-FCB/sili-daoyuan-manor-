/**
 * 玄天仙庄状态管理、四品灵石经济、无损 v4→v5 迁移、楼层快照与全局增益计算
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
  showToast,
  writeJson,
} from './stHostAdapter.js';
import { analyzeSpiritRoot } from './spiritRootEngine.js';
import { analyzeSpecializedGongfa } from './gongfaEngine.js';
import { collectCompatibleSlotsForItem, isItemCompatibleWithSlot } from './slotCompat.js';
import { getCachedAppraisal, getCachedManorRole } from './marketEngine.js';
import { readItemLoreSnippet } from './companionLoreReader.js';

import { featureDefaults } from './featureEngine.js';
import { companionBonuses } from './hallCompanionEngine.js';

const MAX_FLOOR_SNAPSHOTS = 24;
// 浏览器配额不足时保留本会话最新账本，避免已写入 MVU、但旧游标仍然触发重结。
const unsavedByChat = new Map();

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
    ...featureDefaults(),
    branchSnapshots: {},
    turnSerial: 0,
    petFavorCredits: {},
    acquiredOpened: false,
    fortuneOpened: false,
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

// 旧预存记录原价，含 0 的新字段始终优先。历史单、分支快照和导入档同样只转换一次。
export function opCostLow(payload) {
  const cost = Number(payload?.costLow ?? (Number(payload?.costMid ?? 0) * 100));
  return Number.isSafeInteger(Math.round(cost)) && cost >= 0 ? Math.round(cost) : NaN;
}

function migrateCosts(snap) {
  for (const op of [...(snap?.pendingOps || []), ...(snap?.lastTurnOps || [])]) {
    const p = op?.payload;
    if (p && p.costLow == null && p.costMid != null && Number.isFinite(opCostLow(p))) p.costLow = opCostLow(p);
  }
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

  for (const [k, fallback] of Object.entries(featureDefaults())) {
    if (fallback && typeof fallback === 'object' && !Array.isArray(fallback)) st[k] = { ...fallback, ...(raw[k] || {}) };
  }
  migrateCosts(st);
  for (const snap of Object.values(st.floorSnapshots)) migrateCosts(snap);
  st.branchSnapshots = { ...(raw.branchSnapshots || {}) };
  for (const snap of Object.values(st.branchSnapshots)) migrateCosts(snap);

  if (raw.facilities && typeof raw.facilities === 'object') {
    for (const [hallId, slots] of Object.entries(HALL_FACILITY_SLOTS)) {
      for (const s of slots) {
        const saved = raw.facilities?.[hallId]?.[s.id];
        if (saved && typeof saved === 'object') {
          const eq = saved.equipped && saved.equipped.name ? saved.equipped : null;
          // 已装配原物可能来自旧版短描述。新装配仍按槽位校验，读档时不因描述规则变化丢弃原引用。
          st.facilities[hallId][s.id] = {
            tier: Math.max(1, Math.min(9, Number(saved.tier) || 1)),
            equipped: eq,
          };
        }
      }
    }
  }
  // 老存档兼容：已有任何建设/种植/升级进度则自动视为已开辟，免重复扣灵石
  {
    const hasLegacyProgress =
      (Number(raw.unlockedCount) || 0) > 2 ||
      (Number(raw.totalHarvested) || 0) > 0 ||
      Object.values(st.buildings).some(lv => lv > 1) ||
      st.plots.some(p => Boolean(p.herb) || (p.spiritLv || 1) > 1) ||
      Object.values(st.facilities).some(hall =>
        Object.values(hall).some(s => (s.tier || 1) > 1 || Boolean(s.equipped))
      );
    st.acquiredOpened = Boolean(raw.acquiredOpened);
    st.fortuneOpened = Boolean(raw.fortuneOpened || (!st.acquiredOpened && (
      hasLegacyProgress || st.stationedPets.length || Object.values(st.hallCompanions).some(Boolean) ||
      st.lastTurnOps.length || st.syncedMvuBuffs.alchemySuccess || st.syncedMvuBuffs.forgeSuccess
    )));
    // 更早版本没有开庄字段，保留其自动迁移标志。
    if (raw.acquiredOpened === undefined && st.fortuneOpened) st.acquiredOpened = true;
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
  for (const key of Object.keys(st.branchSnapshots)) {
    if (!Object.hasOwn(st.floorSnapshots, key.split(':')[0])) delete st.branchSnapshots[key];
  }
  return st;
}

export function loadManorState() {
  const keyV5 = getStateStorageKey();
  const savedV5 = unsavedByChat.get(keyV5) || readJson(keyV5, null);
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

export function saveManorState(state, storageKey = getStateStorageKey()) {
  const norm = normalizeState(state);
  if (writeJson(storageKey, norm)) unsavedByChat.delete(storageKey);
  else {
    unsavedByChat.set(storageKey, structuredClone(norm));
    showToast('本地存档写入失败，进度暂存于本页。请在关闭或刷新前导出仙庄存档并检查浏览器存储空间。', 'error');
  }
  return norm;
}

function extraSnapshot(state) {
  const defaults = { ...featureDefaults(), turnSerial: 0, petFavorCredits: {}, lastTurnOps: [], fortuneOpened: false };
  for (const key of Object.keys(defaults)) defaults[key] = structuredClone(state[key] ?? defaults[key]);
  return defaults;
}

export function extractCompactSnapshot(state) {
  return {
    ...extraSnapshot(state),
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
  const restoreLast = !Array.isArray(snap.lastTurnOps) ? state.lastTurnOps : snap.lastTurnOps;
  Object.assign(state, extraSnapshot({ ...snap, lastTurnOps: restoreLast }));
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
 * - innate：天生拥有任一种田气运（且未受压制），享先天福地加成与 1.0x 标准造价
 * - acquired：无气运但已耗费 50 中品灵石后天开辟随身洞府，享全部五殿玩法（造价 1.25x，初始 1 亩灵田）
 * - locked：无气运且尚未开辟，进入「芥子辟界」引导页且后台 0 Token 静默
 */
export function resolveManorAccessMode(state, statData) {
  const fortune = checkFarmingFortune(statData);
  const isInnate = Boolean(fortune.hasFortune && !fortune.suppressed);
  const isGolden = isInnate && fortune.golden;
  const isOrdinary = isInnate && !fortune.golden;
  const isAcquiredOpened = Boolean(state?.acquiredOpened || state?.fortuneOpened);
  const isOpened = isInnate || isAcquiredOpened;
  const mode = isInnate ? 'innate' : isOpened ? 'acquired' : 'locked';
  const costMultiplier = isInnate ? 1.0 : ACQUIRED_COST_MULTIPLIER;
  return {
    mode,
    isInnate, isGolden, isOrdinary,
    isAcquired: !isInnate && isOpened,
    isOpened,
    fortune,
    costMultiplier,
    badgeLabel: isGolden ? '先天仙庄 · 真种田流' : isOrdinary ? '随身灵庄 · 种田流' : isOpened ? '后天随身洞府' : '芥子辟界 · 未开辟',
    shortName: isOrdinary ? '随身灵庄' : isInnate ? '玄天仙庄' : '随身洞府',
    narrativeVenue: isOrdinary ? '随身灵庄' : isInnate ? '随身「玄天仙庄」' : '后天开辟的随身芥子洞府',
  };
}

export function applyManorCostMultiplier(rawCostLow, costMultiplier = 1, discountPercent = 0) {
  const raw = Math.max(0, Number(rawCostLow) || 0);
  if (raw === 0) return 0;
  return Math.max(1, Math.round(raw * (Number(costMultiplier) || 1) * (100 - Math.max(0, Math.min(100, discountPercent || 0))) / 100));
}

export function getManorResonanceLevel(state) {
  const b = state?.buildings || {};
  return Math.max(1, Math.min(5, Math.min(b.field || 1, b.alchemy || 1, b.forge || 1, b.pets || 1)));
}

const STONES = [['下品灵石', 1], ['中品灵石', 100], ['上品灵石', 10000], ['极品灵石', 1000000]];

export function readSpiritStones(statData) {
  const bag = statData?.主角?.储物袋 || {};
  const stones = { totalLow: 0 };
  for (const [name, unit] of STONES) {
    const n = Number(bag[name]?.数量);
    stones[name] = Number.isSafeInteger(n) && n > 0 ? n : 0;
    stones.totalLow += stones[name] * unit;
  }
  stones.totalMid = stones.totalLow / 100; // 仅保留旧读取接口
  return stones;
}

function distribute(stones, amount, maxUnit) {
  for (let i = STONES.length - 1; i >= 0; i--) {
    const [name, unit] = STONES[i];
    if (unit > maxUnit) continue;
    stones[name] += Math.floor(amount / unit);
    amount %= unit;
  }
}

function writeStones(statData, stones) {
  const bag = (statData.主角 ??= {}).储物袋 ??= {};
  for (const [name] of STONES) {
    if (!stones[name]) delete bag[name];
    else if (bag[name]) bag[name].数量 = stones[name];
    else bag[name] = { 描述: '玄天界通行的' + name, 数量: stones[name] };
  }
}

// 低品优先，只拆最后不足支付的那一枚高品。找零与其他存量分别计算，杜绝自动升品。
export function applySpiritStoneSpendToBag(statData, costLow) {
  if (!Number.isSafeInteger(costLow) || costLow < 0) return false;
  if (!costLow) return true;
  const stones = readSpiritStones(statData);
  if (!Number.isSafeInteger(stones.totalLow) || stones.totalLow < costLow) return false;
  let due = costLow;
  for (const [name, unit] of STONES) {
    const used = Math.min(stones[name], Math.ceil(due / unit));
    stones[name] -= used;
    due -= used * unit;
    if (due <= 0) {
      distribute(stones, -due, unit / 100);
      writeStones(statData, stones);
      return true;
    }
  }
  return false;
}

// 交割按该品类实际计价品阶及其下级找零，不顺手合并袋中原有灵石。
export function creditSpiritStones(statData, incomeLow, maximumUnitLow = 1) {
  const stones = readSpiritStones(statData);
  if (!Number.isSafeInteger(incomeLow) || incomeLow < 0 || !Number.isSafeInteger(stones.totalLow + incomeLow)
      || !STONES.some(([,u]) => u === maximumUnitLow)) return false;
  if (incomeLow) {
    distribute(stones, incomeLow, maximumUnitLow);
    writeStones(statData, stones);
  }
  return true;
}

export function formatStoneCost(lowUnits, maximumUnitLow = 1000000) {
  let left = Math.max(0, Math.round(Number(lowUnits) || 0));
  if (!left) return '免费';
  const parts = [];
  for (let i = STONES.length - 1; i >= 0; i--) {
    const [name, unit] = STONES[i];
    if (unit > maximumUnitLow) continue;
    const count = Math.floor(left / unit);
    if (count) parts.push(count + ' ' + name.slice(0, 2));
    left %= unit;
  }
  return parts.join(' ') + '灵石';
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
function resolveLiveFacilityItemTier(name, obj, state, scopeKey = 'gear') {
  if (!obj || typeof obj !== 'object') return 0;
  const loreText = readItemLoreSnippet(name, 0);
  const localTier = detectItemTier(name, obj, loreText);
  const cached = state ? getCachedAppraisal(state, scopeKey, name, obj) : null;
  const facTier = cached?.facilityTier ? Math.max(1, Math.min(9, Math.round(Number(cached.facilityTier)))) : 0;
  const semTier = cached?.tier ? Math.max(1, Math.min(9, Math.round(Number(cached.tier)))) : 0;
  if (facTier) return Math.max(facTier, localTier);
  if (semTier) return Math.max(semTier, localTier);
  return localTier;
}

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
      const available = eq.source === 'artifact' ? inArtifacts : eq.source === 'bag' ? inBag : inArtifacts || inBag;
      if (!available) {
        removed.push({ hallId, slotId: s.id, name: eq.name });
        slotSt.equipped = null;
        continue;
      }
      // v1.9.8：若已镇守在槽的原物在剧情中晋升品阶、重炼蜕变或完成新一轮鉴宝定阶，实时同步最新阶位与描述，免拆装即刻涨加成！
      const useArt = eq.source === 'artifact' ? true : eq.source === 'bag' ? false : inArtifacts;
      const liveObj = useArt ? artifacts[eq.name] : bag[eq.name];
      if (liveObj && typeof liveObj === 'object') {
        const liveTier = resolveLiveFacilityItemTier(eq.name, liveObj, state, useArt ? 'gear' : 'bag');
        const nextLevelText = useArt ? String(liveObj.等级 || '') : eq.levelText || '';
        const levelChanged = Boolean(eq.levelText && nextLevelText && eq.levelText !== nextLevelText);
        if (liveTier > 0) {
          eq.tier = levelChanged ? liveTier : Math.max(Number(eq.tier) || 1, liveTier);
        }
        if (nextLevelText) eq.levelText = nextLevelText;
        if (useArt && liveObj.类型) eq.typeText = String(liveObj.类型);
        if (liveObj.描述) eq.desc = String(liveObj.描述);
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
  const gongfa = analyzeSpecializedGongfa(hero, state);
  const manorLv = getManorResonanceLevel(state);
  const companion = companionBonuses(state, statData);
  const innateYield = accessMode.isOrdinary ? 15 : 0;
  const innateFieldGrowth = accessMode.isGolden ? INNATE_FORTUNE_BONUS.fieldGrowthPct : 0;
  const innateAlchSuccess = accessMode.isGolden ? INNATE_FORTUNE_BONUS.alchemySuccess : 0;
  const innateForgeSuccess = accessMode.isGolden ? INNATE_FORTUNE_BONUS.forgeSuccess : 0;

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
    innateFieldGrowth + companion.growth;
  const fieldMutatePct =
    bFieldMutate +
    manorMutateBonus +
    facFieldMutate +
    root.bonuses.mutatePct +
    (gfField.mutatePct || 0) + companion.mutate;
  const fieldYieldBonusPct =
    bFieldYield +
    (fTier('field', 'water') - 1) * 3 +
    (fTier('field', 'tool') - 1) * 2 +
    root.bonuses.yieldBonusChance +
    (gfField.doubleHarvestChance || 0) + innateYield + companion.yieldBonus;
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
    innateAlchSuccess + companion.alchemy
  );
  const alchemyQualityPct = Math.round(
    bAlchQuality +
    (fTier('alchemy', 'purify') - 1) * 2.5 +
    (fTier('alchemy', 'condense') - 1) * 2 +
    root.bonuses.alchemyQualityPct +
    (gfAlch.qualityPct || 0) + companion.alchemyQuality
  );
  const alchemyDoublePillChance = Math.min(85, bAlchDoublePill + (gfAlch.doublePillChance || 0) + companion.doublePill);
  const alchemyProtectHerbChance = Math.min(85, (aLv >= 4 ? 20 : 0) + (gfAlch.protectMainHerbChance || 0) + companion.protectHerb);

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
    innateForgeSuccess + companion.forge
  );
  const forgeRepairPerTurn =
    bForgeRepair +
    (fTier('forge', 'nourish') - 1) * 1 +
    (root.bonuses.forgeRepairBonus || 0) +
    (gfForge.repairPerTurn || 0) + companion.forgeRepair;
  const forgeProtectMatChance = Math.min(85, bForgeProtectMat + (gfForge.protectMatChance || 0) + companion.protectMat);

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
    ? activePets.length * (12 + (fTier('pets', 'spring') - 1) * 2) + bPetSpeed + root.bonuses.petSpeedPct + (gfPets.petSpeedPct || 0) + companion.petSpeed
    : 0;
  const petFeedBoostPct = bPetFeedBoost + (fTier('pets', 'bowl') - 1) * 5 + (gfPets.feedBoostPct || 0) + companion.feed;
  const petTurnGrowth = (pLv >= 3 ? pLv - 1 : 0) + (gfPets.turnGrowth || 0);
  const petTurnFavor = (pLv >= 4 ? 1 : 0) + (gfPets.turnFavor || 0);

  const heroMpFeedPerTurn = ([0, 0, 5, 10, 18, 30][manorLv] || 0) + (gongfa.active.manor?.values?.heroFeedBonus || 0);
  const heroSpiritFeedPerTurn = [0, 0, 2, 4, 6, 8][manorLv] || 0;
  const heroHeartFeedPerTurn = manorLv >= 3 ? 1 : 0;

  const breakdown = {
    companion,
    alchemy: {
      companion: companion.alchemy,
      building: bAlchSuccess,
      resonance: manorCraftSuccess,
      facilities: facAlchSuccess,
      root: root.bonuses.alchemySuccess,
      gongfa: (gfAlch.successPct || 0) + manorAlchGongfa,
      innate: innateAlchSuccess,
    },
    forge: {
      companion: companion.forge,
      building: bForgeSuccess,
      resonance: manorCraftSuccess,
      facilities: facForgeSuccess,
      root: root.bonuses.forgeSuccess,
      gongfa: (gfForge.successPct || 0) + manorForgeGongfa,
      innate: innateForgeSuccess,
    },
    fieldGrowth: {
      companion: companion.growth,
      building: bFieldGrowth,
      resonance: manorBonusPct,
      facilities: facFieldGrowth,
      root: root.bonuses.growthPct,
      gongfa: (gfField.growthPct || 0) + manorGlobalGongfa,
      pets: petSpeedBonusPct,
      innate: innateFieldGrowth,
    },
    fieldMutate: {
      companion: companion.mutate,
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
    alchemyMentorExp: companion.alchemyMentorExp,
    forgeMentorExp: companion.forgeMentorExp,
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
    heroSpiritFeedPerTurn,
    heroHeartFeedPerTurn,
    innateYield,
    companion,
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

const HALL_TITLE_MAP = { field: '灵药园', alchemy: '炼丹房', forge: '炼器房', pets: '灵宠房' };

function findEquippedSlotInfo(state, itemName) {
  if (!state?.facilities || !itemName) return null;
  for (const [hId, slots] of Object.entries(state.facilities)) {
    for (const [sId, slotObj] of Object.entries(slots || {})) {
      if (slotObj?.equipped?.name === itemName) {
        const slotName = (HALL_FACILITY_SLOTS[hId] || []).find((s) => s.id === sId)?.slotName || sId;
        return {
          hallId: hId,
          slotId: sId,
          slotKey: `${hId}:${sId}`,
          label: `已在${HALL_TITLE_MAP[hId] || hId}镇守`,
          detail: `${HALL_TITLE_MAP[hId] || hId}·${slotName}`,
        };
      }
    }
  }
  return null;
}

export function collectSwappableItems(statData, hallId, slotDef, state = null) {
  const results = [];
  const artifacts = statData?.主角?.器物 || {};
  const bag = statData?.主角?.储物袋 || {};
  const slotId = slotDef?.id;
  const targetKey = `${hallId}:${slotId}`;

  const resolveTier = (name, obj, cached) => {
    const loreText = readItemLoreSnippet(name, 0);
    const localTier = detectItemTier(name, obj, loreText);
    const facTier = cached?.facilityTier ? Math.max(1, Math.min(9, Math.round(Number(cached.facilityTier)))) : 0;
    const semTier = cached?.tier ? Math.max(1, Math.min(9, Math.round(Number(cached.tier)))) : 0;
    if (facTier) return Math.max(facTier, localTier);
    if (semTier) return Math.max(semTier, localTier);
    return localTier;
  };

  for (const [name, obj] of Object.entries(artifacts)) {
    if (!obj || typeof obj !== 'object') continue;
    if (obj.状态 === '已损毁') continue;
    const typeText = String(obj.类型 || '');
    const desc = String(obj.描述 || '暂无描述');
    const cached = state ? getCachedAppraisal(state, 'gear', name, obj) : null;
    const role = state ? getCachedManorRole(state, 'gear', name, obj) : null;
    if (!isItemCompatibleWithSlot(hallId, slotId, name, typeText, desc, role)) continue;
    const occupied = findEquippedSlotInfo(state, name);
    const occupiedElsewhere = occupied && occupied.slotKey !== targetKey ? occupied : null;
    results.push({
      name,
      source: 'artifact',
      sourceLabel: '器物栏',
      tier: resolveTier(name, obj, cached),
      levelText: String(obj.等级 || ''),
      typeText,
      desc,
      compatSlots: collectCompatibleSlotsForItem(name, typeText, desc, role),
      occupiedLabel: occupiedElsewhere ? occupiedElsewhere.label : '',
      occupiedSlotKey: occupiedElsewhere ? occupiedElsewhere.slotKey : '',
    });
  }

  for (const [name, obj] of Object.entries(bag)) {
    if (!obj || typeof obj !== 'object' || Number(obj.数量 || 0) <= 0) continue;
    const desc = String(obj.描述 || '暂无描述');
    const cached = state ? getCachedAppraisal(state, 'bag', name, obj) : null;
    const role = state ? getCachedManorRole(state, 'bag', name, obj) : null;
    if (!isItemCompatibleWithSlot(hallId, slotId, name, '', desc, role)) continue;
    const occupied = findEquippedSlotInfo(state, name);
    const occupiedElsewhere = occupied && occupied.slotKey !== targetKey ? occupied : null;
    results.push({
      name,
      source: 'bag',
      sourceLabel: `储物袋×${obj.数量}`,
      tier: resolveTier(name, obj, cached),
      levelText: '',
      typeText: '',
      desc,
      compatSlots: collectCompatibleSlotsForItem(name, '', desc, role),
      occupiedLabel: occupiedElsewhere ? occupiedElsewhere.label : '',
      occupiedSlotKey: occupiedElsewhere ? occupiedElsewhere.slotKey : '',
    });
  }

  results.sort((a, b) => b.tier - a.tier);
  return results;
}

export function getFacilityUpgradeCost(nextTier) {
  return FACILITY_TIER_COSTS[nextTier] || 0;
}

export function getBuildingUpgradeCost(nextLv, hallId = 'field') {
  return getBuildingTierInfo(hallId, nextLv || 2)?.cost || 0;
}
