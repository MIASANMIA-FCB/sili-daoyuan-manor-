/**
 * 百艺专精功法护道引擎（严格对齐《道渊》v5.5.7 stat_data.主角.功法）
 * - 只识别明确带有百艺用途角标【功法:灵植|炼丹|炼器|御兽|洞天】或严格专精描述的功法；普通战斗/身法/防御功法不生效！
 * - 品阶梯度：天阶 > 地阶 > 玄阶 > 黄阶 > 凡阶
 * - 功法境界发挥曲线：未入门(10%~15%) → 入门(25%~35%) → 小成(50%~65%) → 大成(80%~95%,解锁专属词条!) → 圆满/化境(120%极境破限!)
 * - 百艺实操反哺：按品阶难度增加对口功法熟练度（最高卡点至 99/100，提醒玩家在正文突破）
 */

import { getCachedManorRole } from './marketEngine.js';

export const GONGFA_DOMAINS = [
  { id: 'field', tag: '灵植', label: '灵植真解', hallTitle: '灵药园', emptyHint: '暂未修习灵植专精功法' },
  { id: 'alchemy', tag: '炼丹', label: '丹道秘典', hallTitle: '炼丹房', emptyHint: '暂未修习炼丹专精功法' },
  { id: 'forge', tag: '炼器', label: '器道真传', hallTitle: '炼器房', emptyHint: '暂未修习炼器专精功法' },
  { id: 'pets', tag: '御兽', label: '御兽仙诀', hallTitle: '灵宠房', emptyHint: '暂未修习御兽专精功法' },
  { id: 'manor', tag: '洞天', label: '洞天心法', hallTitle: '庄园总枢', emptyHint: '暂未修习洞天运转心法' },
];

export const GONGFA_GRADES = [
  { key: '天', label: '天阶', rank: 5, color: '#f8e4b8', bg: 'rgba(248,228,184,0.16)', border: 'rgba(248,228,184,0.62)', profGain: 1 },
  { key: '地', label: '地阶', rank: 4, color: '#e2a8ff', bg: 'rgba(226,168,255,0.16)', border: 'rgba(226,168,255,0.58)', profGain: 2 },
  { key: '玄', label: '玄阶', rank: 3, color: '#7de0ce', bg: 'rgba(125,224,206,0.14)', border: 'rgba(125,224,206,0.52)', profGain: 3 },
  { key: '黄', label: '黄阶', rank: 2, color: '#e6c07b', bg: 'rgba(230,192,123,0.14)', border: 'rgba(230,192,123,0.48)', profGain: 6 },
  { key: '凡', label: '凡阶', rank: 1, color: '#a5b5b2', bg: 'rgba(165,181,178,0.12)', border: 'rgba(165,181,178,0.4)', profGain: 7 },
];

const GONGFA_TAG_RE = /【\s*功法\s*[:：]\s*(灵植|炼丹|炼器|御兽|洞天)\s*】/;

const TAG_TO_DOMAIN = {
  灵植: 'field',
  炼丹: 'alchemy',
  炼器: 'forge',
  御兽: 'pets',
  洞天: 'manor',
};

// 旧存档严格兜底（仅匹配明确注明百艺用途的专精词，绝不误判普通火系/雷系/木系战斗功法）
const STRICT_FALLBACK_RULES = [
  { domain: 'alchemy', re: /(炼丹|丹道|控火凝丹|成丹率|丹诀|丹经|丹典|丹方秘术|炼药术|九转凝丹)/ },
  { domain: 'forge', re: /(炼器|器道|锻器|铸器|百炼锤法|锻造法宝|铭刻器纹|器典|器谱|神工锻造)/ },
  { domain: 'field', re: /(灵植|种田|催熟灵草|培育灵药|草木通灵|灵田|农经|百草培元|嫁接育种|育植)/ },
  { domain: 'pets', re: /(御兽|驭兽|驯兽|育兽|饲灵|灵宠契约|万兽通灵|妖兽血脉培育|兽诀|兽典)/ },
  { domain: 'manor', re: /(洞天运转|福地温养|灵脉汇聚|洞天心法|岁月流速阵|仙庄总纲)/ },
];

// 各领域按品阶（凡1/黄2/玄3/地4/天5）的满额基准数值（100% 发挥时）
const DOMAIN_BASE_TABLE = {
  field: {
    1: { growthPct: 10, mutatePct: 2, accelDiscountPct: 0, doubleHarvestChance: 0, perkName: '', perkDesc: '' },
    2: { growthPct: 20, mutatePct: 5, accelDiscountPct: 10, doubleHarvestChance: 0, perkName: '聚灵省石', perkDesc: '灵石催熟消耗降低 10%' },
    3: { growthPct: 35, mutatePct: 10, accelDiscountPct: 20, doubleHarvestChance: 15, perkName: '青木丰穰', perkDesc: '催熟省 20% 灵石，采收 15% 多得 1 株' },
    4: { growthPct: 55, mutatePct: 16, accelDiscountPct: 30, doubleHarvestChance: 30, perkName: '息壤孕灵', perkDesc: '催熟省 30% 灵石，采收 30% 多得 1 株' },
    5: { growthPct: 85, mutatePct: 25, accelDiscountPct: 40, doubleHarvestChance: 50, perkName: '草木造化', perkDesc: '催熟省 40% 灵石，采收 50% 双倍暴击' },
  },
  alchemy: {
    1: { successPct: 4, qualityPct: 2, doublePillChance: 0, protectMainHerbChance: 0, perkName: '', perkDesc: '' },
    2: { successPct: 8, qualityPct: 5, doublePillChance: 0, protectMainHerbChance: 0, perkName: '凝神控火', perkDesc: '丹道熟练度积累加快' },
    3: { successPct: 14, qualityPct: 10, doublePillChance: 15, protectMainHerbChance: 0, perkName: '一炉双丹', perkDesc: '成丹时 15% 概率额外多结 1 枚同品丹药' },
    4: { successPct: 22, qualityPct: 18, doublePillChance: 30, protectMainHerbChance: 35, perkName: '护药凝丹', perkDesc: '30% 一炉双丹，炸炉 35% 保住主药' },
    5: { successPct: 32, qualityPct: 30, doublePillChance: 50, protectMainHerbChance: 60, perkName: '九转凝丹', perkDesc: '50% 一炉双丹，炸炉 60% 护住主药不毁' },
  },
  forge: {
    1: { successPct: 4, repairPerTurn: 1, protectMatChance: 0, qualityBoostChance: 0, perkName: '', perkDesc: '' },
    2: { successPct: 8, repairPerTurn: 2, protectMatChance: 0, qualityBoostChance: 0, perkName: '百炼稳坯', perkDesc: '器道熟练度积累加快' },
    3: { successPct: 14, repairPerTurn: 4, protectMatChance: 25, qualityBoostChance: 0, perkName: '护材留胚', perkDesc: '锻造失败 25% 概率保住核心灵材' },
    4: { successPct: 22, repairPerTurn: 7, protectMatChance: 45, qualityBoostChance: 25, perkName: '神火淬灵', perkDesc: '失败 45% 保主材，25% 成器品质跃升' },
    5: { successPct: 32, repairPerTurn: 12, protectMatChance: 70, qualityBoostChance: 45, perkName: '神工天成', perkDesc: '失败 70% 保主材，45% 跃升极品灵韵' },
  },
  pets: {
    1: { petSpeedPct: 10, turnGrowth: 1, turnFavor: 0, feedBoostPct: 0, doubleDropChance: 0, perkName: '', perkDesc: '' },
    2: { petSpeedPct: 20, turnGrowth: 2, turnFavor: 0, feedBoostPct: 20, doubleDropChance: 0, perkName: '饲灵化元', perkDesc: '投喂灵草/丹药收益提升 20%' },
    3: { petSpeedPct: 35, turnGrowth: 3, turnFavor: 1, feedBoostPct: 35, doubleDropChance: 0, perkName: '灵犀通意', perkDesc: '投喂收益 +35%，每轮额外亲密 +1' },
    4: { petSpeedPct: 55, turnGrowth: 5, turnFavor: 2, feedBoostPct: 55, doubleDropChance: 25, perkName: '妖血返祖', perkDesc: '投喂收益 +55%，25% 驻守双倍灵韵' },
    5: { petSpeedPct: 85, turnGrowth: 8, turnFavor: 3, feedBoostPct: 80, doubleDropChance: 45, perkName: '万灵朝宗', perkDesc: '投喂收益 +80%，45% 驻守双倍灵韵' },
  },
  manor: {
    1: { globalPct: 4, heroFeedBonus: 0, perkName: '', perkDesc: '' },
    2: { globalPct: 8, heroFeedBonus: 1, perkName: '聚脉吐纳', perkDesc: '全庄园运转 +8%，每轮额外反哺灵力' },
    3: { globalPct: 15, heroFeedBonus: 2, perkName: '洞天周天', perkDesc: '全庄园运转 +15%，灵脉反哺增强' },
    4: { globalPct: 25, heroFeedBonus: 4, perkName: '福地洞天', perkDesc: '全庄园运转 +25%，四殿全面共鸣' },
    5: { globalPct: 40, heroFeedBonus: 6, perkName: '太初洞天', perkDesc: '全庄园运转 +40%，大道灵脉自生' },
  },
};

export function stripGongfaTag(desc) {
  return String(desc || '').replace(GONGFA_TAG_RE, '').trim();
}

export function detectGongfaGrade(typeText = '', desc = '', name = '') {
  const text = `${typeText} ${name} ${desc}`;
  if (/(天阶|天品|仙品|神品|帝经|圣典|大道级)/.test(text)) return GONGFA_GRADES[0];
  if (/(地阶|地品|圣品|王阶)/.test(text)) return GONGFA_GRADES[1];
  if (/(玄阶|玄品)/.test(text)) return GONGFA_GRADES[2];
  if (/(黄阶|黄品)/.test(text)) return GONGFA_GRADES[3];
  return GONGFA_GRADES[4];
}

/**
 * 解析功法境界与熟练度 -> 严格按 10% → 25% → 50% → 80%(解锁词条) → 120%(圆满极境) 梯度返回发挥倍率
 */
export function parseGongfaMastery(realmText = '', proficiency = 0) {
  const r = String(realmText || '').trim();
  const prof = Math.max(0, Math.min(100, Number(proficiency) || 0));
  const pRatio = prof / 100;

  if (/(圆满|化境|大圆满|登峰造极|返璞归真|第九重|第九层|第十|圆满境)/.test(r)) {
    return { stageKey: 'perfected', stageLabel: r || '圆满', baseMult: 1.0, effectiveMult: 1.2, perkUnlocked: true, prof };
  }
  if (/(大成|第六重|第七重|第八重|第六层|第七层|第八层|融会贯通)/.test(r)) {
    return { stageKey: 'master', stageLabel: r || '大成', baseMult: 0.8, effectiveMult: Number((0.8 + pRatio * 0.15).toFixed(2)), perkUnlocked: true, prof };
  }
  if (/(小成|第三重|第四重|第五重|第三层|第四层|第五层|炉火纯青|娴熟)/.test(r)) {
    return { stageKey: 'adept', stageLabel: r || '小成', baseMult: 0.5, effectiveMult: Number((0.5 + pRatio * 0.15).toFixed(2)), perkUnlocked: false, prof };
  }
  if (/(入门|初成|初窥|第一重|第二重|第一层|第二层)/.test(r) && !/未入门/.test(r)) {
    return { stageKey: 'novice', stageLabel: r || '入门', baseMult: 0.25, effectiveMult: Number((0.25 + pRatio * 0.1).toFixed(2)), perkUnlocked: false, prof };
  }
  return { stageKey: 'unlearned', stageLabel: r || '未入门', baseMult: 0.1, effectiveMult: Number((0.1 + pRatio * 0.05).toFixed(2)), perkUnlocked: false, prof };
}

/**
 * 判断某门功法是否属于五大百艺专精功法（先认仙庄私有 manorRole 缓存，再认旧显式角标，再认严格专精词，普通战斗功法返回 ''）
 */
export function detectGongfaDomain(name = '', obj = {}, state = null) {
  if (state) {
    const cachedRole = getCachedManorRole(state, 'gongfa', name, obj);
    if (cachedRole) {
      if (cachedRole.kind === 'gongfa' && cachedRole.domain) {
        return { domain: cachedRole.domain, tagged: true };
      }
      if (cachedRole.kind === 'none') {
        return { domain: '', tagged: true };
      }
    }
  }
  const desc = String(obj?.描述 || '');
  const typeText = String(obj?.类型 || '');
  const tagMatch = desc.match(GONGFA_TAG_RE) || typeText.match(GONGFA_TAG_RE);
  if (tagMatch && TAG_TO_DOMAIN[tagMatch[1]]) {
    return { domain: TAG_TO_DOMAIN[tagMatch[1]], tagged: true };
  }
  const combined = `${name} ${typeText} ${desc}`;
  for (const rule of STRICT_FALLBACK_RULES) {
    if (rule.re.test(combined)) {
      return { domain: rule.domain, tagged: false };
    }
  }
  return { domain: '', tagged: false };
}

function scaleDomainValues(domain, gradeRank, mastery) {
  const base = DOMAIN_BASE_TABLE[domain]?.[gradeRank] || DOMAIN_BASE_TABLE[domain][1];
  const m = mastery.effectiveMult;
  const perkOn = mastery.perkUnlocked;
  const perkHyper = mastery.stageKey === 'perfected' ? 1.2 : 1.0;

  if (domain === 'field') {
    return {
      growthPct: Math.round(base.growthPct * m),
      mutatePct: Math.round(base.mutatePct * m),
      accelDiscountPct: perkOn ? Math.min(55, Math.round(base.accelDiscountPct * perkHyper)) : 0,
      doubleHarvestChance: perkOn ? Math.min(75, Math.round(base.doubleHarvestChance * perkHyper)) : 0,
      perkName: base.perkName,
      perkDesc: base.perkDesc,
      perkUnlocked: perkOn && Boolean(base.perkName),
      score: base.growthPct * m + (perkOn ? 15 : 0),
    };
  }
  if (domain === 'alchemy') {
    return {
      successPct: Math.round(base.successPct * m),
      qualityPct: Math.round(base.qualityPct * m),
      doublePillChance: perkOn ? Math.min(75, Math.round(base.doublePillChance * perkHyper)) : 0,
      protectMainHerbChance: perkOn ? Math.min(80, Math.round(base.protectMainHerbChance * perkHyper)) : 0,
      perkName: base.perkName,
      perkDesc: base.perkDesc,
      perkUnlocked: perkOn && Boolean(base.perkName),
      score: base.successPct * m + (perkOn ? 10 : 0),
    };
  }
  if (domain === 'forge') {
    return {
      successPct: Math.round(base.successPct * m),
      repairPerTurn: Math.max(0, Math.round(base.repairPerTurn * m)),
      protectMatChance: perkOn ? Math.min(85, Math.round(base.protectMatChance * perkHyper)) : 0,
      qualityBoostChance: perkOn ? Math.min(65, Math.round(base.qualityBoostChance * perkHyper)) : 0,
      perkName: base.perkName,
      perkDesc: base.perkDesc,
      perkUnlocked: perkOn && Boolean(base.perkName),
      score: base.successPct * m + (perkOn ? 10 : 0),
    };
  }
  if (domain === 'pets') {
    return {
      petSpeedPct: Math.round(base.petSpeedPct * m),
      turnGrowth: Math.max(0, Math.round(base.turnGrowth * m)),
      turnFavor: Math.max(0, Math.round(base.turnFavor * m)),
      feedBoostPct: perkOn ? Math.round(base.feedBoostPct * perkHyper) : 0,
      doubleDropChance: perkOn ? Math.min(65, Math.round(base.doubleDropChance * perkHyper)) : 0,
      perkName: base.perkName,
      perkDesc: base.perkDesc,
      perkUnlocked: perkOn && Boolean(base.perkName),
      score: base.petSpeedPct * m + (perkOn ? 15 : 0),
    };
  }
  return {
    globalPct: Math.round(base.globalPct * m),
    heroFeedBonus: perkOn ? Math.round(base.heroFeedBonus * perkHyper) : 0,
    perkName: base.perkName,
    perkDesc: base.perkDesc,
    perkUnlocked: perkOn && Boolean(base.perkName),
    score: base.globalPct * m + (perkOn ? 10 : 0),
  };
}

export function formatGongfaBrief(entry) {
  if (!entry) return '';
  const v = entry.values;
  const pct = Math.round(entry.mastery.effectiveMult * 100);
  if (entry.domain === 'field') {
    return `生长+${v.growthPct}% · 变异+${v.mutatePct}%（发挥${pct}%）`;
  }
  if (entry.domain === 'alchemy') {
    return `成丹+${v.successPct}% · 丹纹+${v.qualityPct}%（发挥${pct}%）`;
  }
  if (entry.domain === 'forge') {
    return `成器+${v.successPct}% · 温养-${v.repairPerTurn}%/轮（发挥${pct}%）`;
  }
  if (entry.domain === 'pets') {
    return `驻守+${v.petSpeedPct}% · 成长+${v.turnGrowth}/轮（发挥${pct}%）`;
  }
  return `全庄园+${v.globalPct}%（发挥${pct}%）`;
}

/**
 * 扫描 stat_data.主角.功法，提取五大百艺专精槽位的最佳护道功法
 */
export function analyzeSpecializedGongfa(hero, state = null) {
  const rawMap = hero?.功法 && typeof hero.功法 === 'object' ? hero.功法 : {};
  const byDomain = { field: [], alchemy: [], forge: [], pets: [], manor: [] };

  for (const [name, obj] of Object.entries(rawMap)) {
    if (!obj || typeof obj !== 'object') continue;
    const { domain, tagged } = detectGongfaDomain(name, obj, state);
    if (!domain || !byDomain[domain]) continue;
    const grade = detectGongfaGrade(obj.类型, obj.描述, name);
    const mastery = parseGongfaMastery(obj.境界, obj.熟练度);
    const values = scaleDomainValues(domain, grade.rank, mastery);
    const entry = {
      name,
      domain,
      tagged,
      typeText: String(obj.类型 || ''),
      desc: stripGongfaTag(obj.描述 || ''),
      grade,
      mastery,
      values,
    };
    entry.briefText = formatGongfaBrief(entry);
    byDomain[domain].push(entry);
  }

  const active = {};
  for (const d of Object.keys(byDomain)) {
    byDomain[d].sort((a, b) => b.values.score - a.values.score);
    active[d] = byDomain[d][0] || null;
  }

  return {
    active,
    byDomain,
    totalLearned: Object.values(active).filter(Boolean).length,
  };
}

/**
 * 百艺实操反哺对口专精功法熟练度（安全卡点至 99/100，不越权改境界）
 * 在 mutateMvuData 回调内调用。
 */
export function applyGongfaProficiencyGain(statData, domain, multiplier = 1, state = null) {
  const hero = statData?.主角;
  if (!hero?.功法 || typeof hero.功法 !== 'object') return null;
  const analysis = analyzeSpecializedGongfa(hero, state);
  const top = analysis.active[domain];
  if (!top) return null;

  const target = hero.功法[top.name];
  if (!target || typeof target !== 'object') return null;

  const cur = Math.max(0, Math.min(100, Number(target.熟练度 || 0) || 0));
  if (cur >= 99) {
    return { name: top.name, gradeLabel: top.grade.label, gained: 0, now: cur, bottleneck: true };
  }
  const gain = Math.max(1, Math.round(top.grade.profGain * multiplier));
  const next = Math.min(99, cur + gain);
  target.熟练度 = next;
  return {
    name: top.name,
    gradeLabel: top.grade.label,
    gained: next - cur,
    now: next,
    bottleneck: next >= 99,
  };
}
