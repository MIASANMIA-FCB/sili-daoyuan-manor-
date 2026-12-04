/**
 * 多灵根主/副独立解析与百艺对口共鸣引擎 (v1.4.0)
 * - 精准拆分「主灵根（100% 发挥）」与「副灵根（70% 发挥）」，每条灵根按自身品阶独立结算：
 *   天品(×2.5) > 地品(×2.0) > 玄品(×1.5) > 黄品(×1.0) > 凡品(×0.6) > 废品(×0.3)
 * - 严格百艺对口：仅木/水/冰/土/火/丹/金/雷/器/兽生效；时空/剑/风/光/暗/轮回等斗法法则系标为无仙庄加成
 * - 自动剥离百字古风设定原文存入 loreText（供折叠抽屉查看），绝不误扫修辞文本
 */

export const ROOT_GRADES = [
  { key: '天', label: '天品', mult: 2.5, color: '#f8e4b8', bg: 'rgba(248,228,184,0.16)', border: 'rgba(248,228,184,0.62)' },
  { key: '地', label: '地品', mult: 2.0, color: '#7de0ce', bg: 'rgba(125,224,206,0.14)', border: 'rgba(125,224,206,0.55)' },
  { key: '玄', label: '玄品', mult: 1.5, color: '#9ec8f8', bg: 'rgba(158,200,248,0.14)', border: 'rgba(158,200,248,0.52)' },
  { key: '黄', label: '黄品', mult: 1.0, color: '#d8b878', bg: 'rgba(216,184,120,0.14)', border: 'rgba(216,184,120,0.48)' },
  { key: '凡', label: '凡品', mult: 0.6, color: '#a5b5b2', bg: 'rgba(165,181,178,0.12)', border: 'rgba(165,181,178,0.4)' },
  { key: '废', label: '废品', mult: 0.3, color: '#7a8080', bg: 'rgba(122,128,128,0.1)', border: 'rgba(122,128,128,0.34)' },
];

export const MAIN_ROOT_MULT = 1.0;
export const SUB_ROOT_MULT = 0.7;

const HALL_LABEL_MAP = {
  field: '灵药园',
  alchemy: '炼丹房',
  forge: '炼器房',
  pets: '灵宠房',
  none: '无（非百艺系）',
};

// 严格百艺对口规则（按优先级排列，同类专精优先于五行基础）
const CRAFT_ROOT_RULES = [
  {
    id: 'wood',
    group: 'field_wood',
    label: '木灵根',
    hall: 'field',
    re: /(木|青木|乙木|生命|建木|长生|草木|灵植)/,
    calc: (m) => ({
      growthPct: Math.round(20 * m),
      mutatePct: Math.round(8 * m),
    }),
    baseText: '生长+20% / 变异+8%',
    formatEffect: (v) => `灵田生长 +${v.growthPct}% · 变异率 +${v.mutatePct}%`,
  },
  {
    id: 'water',
    group: 'field_water',
    label: '水/冰灵根',
    hall: 'field',
    re: /(水|葵水|冰|寒霜|玄冥|润泽)/,
    calc: (m) => ({
      spiritCostDiscountPct: Math.min(45, Math.round(12 * m)),
      yieldBonusChance: Math.round(12 * m),
    }),
    baseText: '提纯省石12% / 增产+12%',
    formatEffect: (v) => `提纯省石 ${v.spiritCostDiscountPct}% · 额外增产 +${v.yieldBonusChance}%`,
  },
  {
    id: 'earth',
    group: 'field_earth',
    label: '土灵根',
    hall: 'field',
    re: /(土|戊土|厚土|息壤|山岳)/,
    calc: (m) => ({
      unlockDiscountPct: Math.min(40, Math.round(10 * m)),
      spiritPowerBoostPct: Math.round(12 * m),
    }),
    baseText: '开垦省石10% / 灵力+12%',
    formatEffect: (v) => `开垦省石 ${v.unlockDiscountPct}% · 灵田灵力 +${v.spiritPowerBoostPct}%`,
  },
  {
    id: 'alchemy_spec',
    group: 'alchemy',
    label: '丹灵根',
    hall: 'alchemy',
    re: /(丹|药)/,
    calc: (m) => ({
      alchemySuccess: Math.round(10 * m),
      alchemyQualityPct: Math.round(12 * m),
    }),
    baseText: '成丹+10% / 丹纹+12%',
    formatEffect: (v) => `炼丹成功率 +${v.alchemySuccess}% · 丹纹极品 +${v.alchemyQualityPct}%`,
  },
  {
    id: 'alchemy_fire',
    group: 'alchemy',
    label: '火灵根',
    hall: 'alchemy',
    re: /(火|离火|炎|纯阳|焚)/,
    calc: (m) => ({
      alchemySuccess: Math.round(7 * m),
      alchemyQualityPct: Math.round(8 * m),
    }),
    baseText: '成丹+7% / 丹纹+8%',
    formatEffect: (v) => `炼丹成功率 +${v.alchemySuccess}% · 丹纹极品 +${v.alchemyQualityPct}%`,
  },
  {
    id: 'forge_spec',
    group: 'forge',
    label: '器灵根',
    hall: 'forge',
    re: /(器|锻|铸)/,
    calc: (m) => ({
      forgeSuccess: Math.round(10 * m),
      forgeRepairBonus: Math.max(1, Math.round(2 * m)),
    }),
    baseText: '成器+10% / 温养+2/轮',
    formatEffect: (v) => `炼器成功率 +${v.forgeSuccess}% · 温养修复 +${v.forgeRepairBonus}%/轮`,
  },
  {
    id: 'forge_metal',
    group: 'forge',
    label: '金/雷灵根',
    hall: 'forge',
    re: /(金|庚金|雷|紫霄)/,
    calc: (m) => ({
      forgeSuccess: Math.round(7 * m),
      forgeRepairBonus: Math.max(1, Math.round(1.5 * m)),
    }),
    baseText: '成器+7% / 温养+1.5/轮',
    formatEffect: (v) => `炼器成功率 +${v.forgeSuccess}% · 温养修复 +${v.forgeRepairBonus}%/轮`,
  },
  {
    id: 'pet',
    group: 'pets',
    label: '兽/御灵根',
    hall: 'pets',
    re: /(兽|御兽|灵宠|万兽|驯兽)/,
    calc: (m) => ({
      petSpeedPct: Math.round(20 * m),
      extraPetSlot: m >= 1.4 ? 1 : 0,
    }),
    baseText: '驻守+20%（倍率≥1.4加1席）',
    formatEffect: (v) => `灵宠加速 +${v.petSpeedPct}%${v.extraPetSlot ? ` · 驻守席位 +${v.extraPetSlot}` : ''}`,
  },
];

function detectGradeInSegment(text, fallbackGrade = ROOT_GRADES[3]) {
  const s = String(text || '');
  for (const g of ROOT_GRADES) {
    if (s.includes(g.label) || s.includes(`${g.key}灵根`) || new RegExp(`^\\s*${g.key}[品阶·\\s]`).test(s) || s.includes(g.key)) {
      return g;
    }
  }
  return fallbackGrade;
}

function cleanRootTitle(rawSeg) {
  let s = String(rawSeg || '').trim();
  // 去掉开头的「主灵根：」「副灵根：」前缀
  s = s.replace(/^(主灵根|本源灵根|副灵根|辅灵根)\s*[:：]\s*/, '').trim();
  // 去掉括号内的冗长品阶说明（如 "(天灵根，天道宠儿)"）
  s = s.replace(/[（(][^）)]*[）)]/g, '').trim();
  // 若含冒号，仅取冒号前的灵根名头
  const colonIdx = s.search(/[:：]/);
  if (colonIdx > 0) {
    s = s.slice(0, colonIdx).trim();
  }
  // 若过长且含句号/逗号，截取第一小节
  if (s.length > 22) {
    const first = s.split(/[。，,;；\n]/)[0].trim();
    if (first) s = first;
  }
  return s;
}

export function extractSpiritRootText(hero) {
  if (!hero || typeof hero !== 'object') return '';
  const raw = hero.灵根 ?? hero.灵根属性 ?? hero.灵根品级 ?? '';
  if (typeof raw === 'string') {
    const grade = hero.灵根品级 && !raw.includes(hero.灵根品级) ? `${hero.灵根品级}·` : '';
    return `${grade}${raw}`.trim();
  }
  if (raw && typeof raw === 'object') {
    const parts = [];
    for (const k of ['品级', '品阶', '等级', '属性', '类型', '名称', '描述']) {
      if (raw[k]) parts.push(String(raw[k]));
    }
    if (parts.length) return parts.join('·');
    return Object.values(raw).filter(v => typeof v === 'string').join('·');
  }
  return '';
}

function buildSingleRootEntry(rawTitle, isMain, defaultGrade) {
  const title = cleanRootTitle(rawTitle);
  if (!title || title === '未知' || title === '无') return null;

  const grade = detectGradeInSegment(title, defaultGrade);
  const roleMult = isMain ? MAIN_ROOT_MULT : SUB_ROOT_MULT;
  const effMult = Number((grade.mult * roleMult).toFixed(2));
  const roleLabel = isMain ? '主灵根' : '副灵根';

  // 只在灵根名头里做严格百艺匹配（同一 group 只取最高优先级规则，避免“丹火”重复算两遍）
  const matchedRules = [];
  const usedGroups = new Set();
  for (const rule of CRAFT_ROOT_RULES) {
    if (usedGroups.has(rule.group)) continue;
    if (rule.re.test(title)) {
      usedGroups.add(rule.group);
      const vals = rule.calc(effMult);
      matchedRules.push({
        id: rule.id,
        label: rule.label,
        hall: rule.hall,
        hallLabel: HALL_LABEL_MAP[rule.hall],
        baseText: rule.baseText,
        values: vals,
        effectText: rule.formatEffect(vals),
      });
    }
  }

  const isUseful = matchedRules.length > 0;
  const roleFormulaTag = isMain ? '主脉1.0' : '副脉0.7';
  const formulaText = isUseful
    ? matchedRules
        .map(r => `${r.baseText} × ${grade.label}${grade.mult.toFixed(1)} × ${roleFormulaTag}`)
        .join('；')
    : '大道法则 / 斗法系 · 非仙庄百艺方向';
  const effectText = isUseful
    ? matchedRules.map(r => r.effectText).join('；')
    : '无仙庄百艺加成';

  return {
    title,
    isMain,
    roleLabel,
    roleMult,
    grade,
    effMult,
    isUseful,
    hall: isUseful ? matchedRules[0].hall : 'none',
    halls: isUseful ? Array.from(new Set(matchedRules.map(r => r.hall))) : [],
    hallLabel: isUseful ? Array.from(new Set(matchedRules.map(r => r.hallLabel))).join(' / ') : HALL_LABEL_MAP.none,
    matchedRules,
    formulaText,
    effectText,
  };
}

/**
 * 完整解析主角灵根（支持单灵根、五行多灵根、主灵根+百字设定+副灵根列表）
 */
export function analyzeSpiritRoot(hero) {
  const rawText = extractSpiritRootText(hero);
  const emptyBonuses = {
    growthPct: 0,
    mutatePct: 0,
    spiritCostDiscountPct: 0,
    yieldBonusChance: 0,
    unlockDiscountPct: 0,
    spiritPowerBoostPct: 0,
    alchemySuccess: 0,
    alchemyQualityPct: 0,
    forgeSuccess: 0,
    forgeRepairBonus: 0,
    nourishBoostPct: 0,
    petSpeedPct: 0,
    extraPetSlot: 0,
    globalBonusPct: 0,
  };

  if (!rawText || rawText === '未知') {
    return {
      rawText: '未探明灵根',
      shortTitle: '未探明灵根',
      loreText: '',
      grade: ROOT_GRADES[4],
      entries: [],
      matched: [],
      activeCount: 0,
      bonuses: emptyBonuses,
      summaryText: '尚未在人物属性中检测到灵根信息',
    };
  }

  // 1. 拆分主灵根段落与副灵根段落
  const subSplitRe = /(?:^|[。；;\n\s])\s*(?:副灵根|辅灵根)\s*[:：]\s*/;
  const subMatch = rawText.match(subSplitRe);
  let mainSection = rawText;
  let subSection = '';

  if (subMatch) {
    const idx = subMatch.index;
    mainSection = rawText.slice(0, idx).trim();
    subSection = rawText.slice(idx + subMatch[0].length).trim();
  }

  // 提取主灵根名头及可能附带的百字设定原文
  const mainTitle = cleanRootTitle(mainSection);
  const mainGrade = detectGradeInSegment(mainTitle || mainSection, ROOT_GRADES[3]);
  const loreText = rawText.length > 32 ? rawText : '';

  const entries = [];
  const mainEntry = buildSingleRootEntry(mainTitle || mainSection, true, mainGrade);
  if (mainEntry) entries.push(mainEntry);

  if (subSection) {
    const subParts = subSection
      .split(/[;；、,，\n]+/)
      .map(s => s.trim())
      .filter(Boolean);
    for (const seg of subParts) {
      const subEntry = buildSingleRootEntry(seg, false, ROOT_GRADES[3]);
      if (subEntry) entries.push(subEntry);
    }
  }

  // 2. 汇总所有生效灵根条目（每条独立计算后相加，透明无黑盒）
  const bonuses = { ...emptyBonuses };
  const matched = [];

  for (const entry of entries) {
    if (!entry.isUseful) continue;
    for (const r of entry.matchedRules) {
      matched.push({
        id: r.id,
        label: `${entry.isMain ? '主' : '副'}·${entry.title}`,
        shortRole: entry.isMain ? '主' : '副',
        hall: r.hall,
        grade: entry.grade,
        effMult: entry.effMult,
        formulaText: `${r.baseText} × ${entry.grade.label}${entry.grade.mult.toFixed(1)} × ${entry.isMain ? '主脉1.0' : '副脉0.7'}`,
        effectText: r.effectText,
      });
      for (const [k, v] of Object.entries(r.values)) {
        if (k === 'spiritCostDiscountPct') {
          bonuses[k] = Math.min(45, bonuses[k] + v);
        } else if (k === 'unlockDiscountPct') {
          bonuses[k] = Math.min(40, bonuses[k] + v);
        } else if (k === 'extraPetSlot') {
          bonuses[k] = Math.min(2, bonuses[k] + v);
        } else {
          bonuses[k] += v;
        }
      }
    }
  }

  const activeCount = entries.filter(e => e.isUseful).length;
  const highestGrade = entries.reduce((best, e) => (e.grade.mult > best.mult ? e.grade : best), mainGrade);
  const shortTitle = entries.length
    ? entries.map(e => `${e.isMain ? '主' : '副'}·${e.title}`).join(' / ')
    : mainTitle || rawText.slice(0, 18);

  const summaryText = matched.length
    ? matched.map(m => `${m.label}（${m.effectText}）`).join('；')
    : `${mainTitle || rawText.slice(0, 16)}（非仙庄百艺方向，暂未触发额外加成）`;

  return {
    rawText,
    shortTitle,
    loreText,
    grade: highestGrade,
    mainGrade,
    entries,
    matched,
    activeCount,
    bonuses,
    summaryText,
  };
}

export function getHallRootBadges(rootAnalysis, hallId) {
  if (!rootAnalysis || !rootAnalysis.matched?.length) return [];
  return rootAnalysis.matched.filter(m => m.hall === hallId);
}
