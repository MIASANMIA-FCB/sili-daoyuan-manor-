/**
 * 灵根共鸣与品阶适配引擎
 * 严格遵循《道渊》世界观品阶规律：天品(×2.5) > 地品(×2.0) > 玄品(×1.5) > 黄品(×1.1) > 凡品(×0.7)
 * 自动读取 stat_data.主角.灵根（兼容字符串或对象格式），计算各殿宇专属丰厚加成。
 */

export const ROOT_GRADES = [
  { key: '天', label: '天品', mult: 2.5, color: '#f8e4b8' },
  { key: '地', label: '地品', mult: 2.0, color: '#9cf2e1' },
  { key: '玄', label: '玄品', mult: 1.5, color: '#9ec8f8' },
  { key: '黄', label: '黄品', mult: 1.1, color: '#d8b878' },
  { key: '凡', label: '凡品', mult: 0.7, color: '#9aa8a6' },
  { key: '废', label: '废品', mult: 0.4, color: '#7a8080' },
];

const ROOT_ELEMENTS = [
  {
    id: 'wood',
    label: '木灵根',
    hall: 'field',
    re: /(木|青木|乙木|生命|建木|长生|草木)/,
    baseEffects: { growthPct: 24, mutatePct: 8 },
    format: (m) => `灵田生长 +${Math.round(24 * m)}% · 变异率 +${Math.round(8 * m)}%`,
  },
  {
    id: 'water',
    label: '水/冰灵根',
    hall: 'field',
    re: /(水|葵水|冰|寒霜|玄冥|润泽)/,
    baseEffects: { spiritCostDiscountPct: 12, yieldBonusChance: 14 },
    format: (m) => `灵力提纯消耗 -${Math.min(45, Math.round(12 * m))}% · 额外增产 +${Math.round(14 * m)}%`,
  },
  {
    id: 'earth',
    label: '土灵根',
    hall: 'field',
    re: /(土|戊土|厚土|息壤|山岳)/,
    baseEffects: { unlockDiscountPct: 10, spiritPowerBoostPct: 14 },
    format: (m) => `开垦灵田消耗 -${Math.min(40, Math.round(10 * m))}% · 灵田灵力增幅 +${Math.round(14 * m)}%`,
  },
  {
    id: 'alchemy',
    label: '火/丹灵根',
    hall: 'alchemy',
    re: /(火|离火|炎|阳|丹|药|焚)/,
    baseEffects: { alchemySuccess: 10, alchemyQualityPct: 12 },
    format: (m) => `炼丹成功率 +${Math.round(10 * m)}% · 丹纹极品率 +${Math.round(12 * m)}%`,
  },
  {
    id: 'forge',
    label: '金/雷/器灵根',
    hall: 'forge',
    re: /(金|庚金|雷|紫霄|器|剑|锻|锋)/,
    baseEffects: { forgeSuccess: 10, nourishBoostPct: 25 },
    format: (m) => `炼器成功率 +${Math.round(10 * m)}% · 器物温养效率 +${Math.round(25 * m)}%`,
  },
  {
    id: 'pet',
    label: '兽/御灵根',
    hall: 'pets',
    re: /(兽|御兽|灵宠|万兽|妖|灵通|生灵)/,
    baseEffects: { petSpeedPct: 24, extraPetSlot: 1 },
    format: (m) => `灵宠驻守加速 +${Math.round(24 * m)}%${m >= 1.5 ? ' · 驻守席位 +1' : ''}`,
  },
  {
    id: 'chaos',
    label: '异种/天道灵根',
    hall: 'all',
    re: /(混沌|鸿蒙|先天|五行|太初|阴阳|全属性|时空|轮回|风|光|暗)/,
    baseEffects: { globalBonusPct: 12 },
    format: (m) => `全庄园四区增益 +${Math.round(12 * m)}%`,
  },
];

export function extractSpiritRootText(hero) {
  if (!hero || typeof hero !== 'object') return '';
  const raw = hero.灵根 ?? hero.灵根属性 ?? hero.灵根品级 ?? '';
  if (typeof raw === 'string') {
    const grade = hero.灵根品级 && !raw.includes(hero.灵根品级) ? `${hero.灵根品级}` : '';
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

export function analyzeSpiritRoot(hero) {
  const rawText = extractSpiritRootText(hero);
  if (!rawText) {
    return {
      rawText: '未探明灵根',
      grade: ROOT_GRADES[4],
      matched: [],
      bonuses: {
        growthPct: 0,
        mutatePct: 0,
        spiritCostDiscountPct: 0,
        yieldBonusChance: 0,
        unlockDiscountPct: 0,
        spiritPowerBoostPct: 0,
        alchemySuccess: 0,
        alchemyQualityPct: 0,
        forgeSuccess: 0,
        nourishBoostPct: 0,
        petSpeedPct: 0,
        extraPetSlot: 0,
        globalBonusPct: 0,
      },
      summaryText: '尚未在人物属性中检测到灵根信息',
    };
  }

  let grade = ROOT_GRADES[3]; // 未标明品阶时默认黄品
  for (const g of ROOT_GRADES) {
    if (rawText.includes(g.key)) {
      grade = g;
      break;
    }
  }

  const matched = [];
  const bonuses = {
    growthPct: 0,
    mutatePct: 0,
    spiritCostDiscountPct: 0,
    yieldBonusChance: 0,
    unlockDiscountPct: 0,
    spiritPowerBoostPct: 0,
    alchemySuccess: 0,
    alchemyQualityPct: 0,
    forgeSuccess: 0,
    nourishBoostPct: 0,
    petSpeedPct: 0,
    extraPetSlot: 0,
    globalBonusPct: 0,
  };

  for (const el of ROOT_ELEMENTS) {
    if (el.re.test(rawText)) {
      matched.push({
        id: el.id,
        label: el.label,
        hall: el.hall,
        effectText: el.format(grade.mult),
      });
      for (const [k, v] of Object.entries(el.baseEffects)) {
        if (k === 'extraPetSlot') {
          if (grade.mult >= 1.5) bonuses.extraPetSlot += v;
        } else if (k === 'spiritCostDiscountPct') {
          bonuses[k] = Math.min(45, bonuses[k] + Math.round(v * grade.mult));
        } else if (k === 'unlockDiscountPct') {
          bonuses[k] = Math.min(40, bonuses[k] + Math.round(v * grade.mult));
        } else {
          bonuses[k] += Math.round(v * grade.mult);
        }
      }
    }
  }

  // 混沌/全属性灵根反哺各区
  if (bonuses.globalBonusPct > 0) {
    bonuses.growthPct += bonuses.globalBonusPct;
    bonuses.alchemySuccess += Math.round(bonuses.globalBonusPct * 0.6);
    bonuses.alchemyQualityPct += Math.round(bonuses.globalBonusPct * 0.7);
    bonuses.forgeSuccess += Math.round(bonuses.globalBonusPct * 0.6);
    bonuses.petSpeedPct += bonuses.globalBonusPct;
  }

  const summaryText = matched.length
    ? matched.map(m => `${m.label}（${m.effectText}）`).join('；')
    : `${grade.label}灵根（基础灵气亲和 ×${grade.mult.toFixed(1)}）`;

  return { rawText, grade, matched, bonuses, summaryText };
}

export function getHallRootBadges(rootAnalysis, hallId) {
  if (!rootAnalysis || !rootAnalysis.matched.length) return [];
  return rootAnalysis.matched.filter(m => m.hall === hallId || m.hall === 'all');
}
