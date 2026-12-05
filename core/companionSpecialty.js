import { rankOf } from './featureCommon.js';

export const HALLS = { field: '灵药园', alchemy: '炼丹房', forge: '炼器房', pets: '灵宠房' };
const CN = '零一二三四五六七八九';
export function craftNumber(value) {
  const n = String(value ?? '')
    .trim()
    .match(/^(?:第)?([1-9一二三四五六七八九])(?:\s*阶|$)/)?.[1];
  return n ? Number(n) || CN.indexOf(n) : 0;
}
const styles = {
  alchemy: {
    name: '丹师',
    main: '炼丹(?:师|宗师|大师|天赋|圣体)|丹师|丹宗|丹道|药峰|丹圣|丹尊|试药推演|精通炼丹|可炼高阶丹药|丹术宗师|丹修|丹童|丹痴',
    affinity: /[火]灵根|火系|纯阳|异火|真火|朱雀|控火|弄焰|雷火|木火|丹火/,
    primary: 'alchemy',
  },
  forge: {
    name: '器师',
    main: '炼器(?:师|宗师|大师)|器师|铸剑|锻造|器宗|器道|器圣|精通炼器|精通炼灵|机关傀儡大师|炼器天赋|铸造师',
    affinity: /金灵根|金系|庚金|火灵根|火系|雷|剑诀|剑修|剑意|阵法|阵道|符文/,
    primary: 'forge',
  },
  field: {
    name: '灵植师',
    main: '灵植(?:师|夫|宗师)|药师|医修|符医|药王|辨药|催熟灵药|掌天瓶|小绿瓶|长青圣体|神农|精通药理|灵农',
    affinity: /木灵根|水灵根|木系|水系|草木|生机|春风|甘霖|冰灵根|寒霜|毒/,
    primary: 'growth',
  },
  pets: {
    name: '御兽师',
    main: '御兽(?:师|宗师)|驭兽|驯兽|育兽|通兽语|虫群|噬金虫|啼魂|九尾天狐族长|妖帝|妖圣|万蛛谷主|龙族族长',
    affinity: /妖族|妖脉|狐|龙|凤|狼|蛇|猫|鼠|孔雀|神猿|烛龙|灵族|音律|安神|幻术|神识强大/,
    primary: 'feed',
  },
};
for (const spec of Object.values(styles)) {
  spec.explicit = new RegExp(
    '(?:^|[^十百千万0-9])([一二三四五六七八九1-9])\\s*阶\\s*(?:的)?(?:' + spec.main + ')',
  );
  spec.profession = new RegExp(spec.main);
}

const craftRate = [4, 6, 8, 10, 12, 14, 16, 18, 20],
  care = [12, 16, 20, 25, 30, 36, 42, 48, 55];
const master = {
  alchemy: {
    alchemy: craftRate,
    alchemyQuality: [4, 7, 10, 14, 18, 22, 26, 30, 36],
    doublePill: [0, 0, 0, 0, 0, 4, 8, 12, 16],
    protectHerb: [0, 0, 0, 0, 0, 0, 8, 15, 20],
  },
  forge: {
    forge: craftRate,
    forgeRepair: [1, 1, 2, 2, 2, 3, 3, 4, 4],
    protectMat: [0, 0, 0, 0, 0, 6, 10, 15, 20],
  },
  field: { growth: care, mutate: [2, 3, 4, 5, 6, 8, 10, 12, 15], yieldBonus: [0, 0, 0, 0, 0, 5, 8, 12, 16] },
  pets: { feed: care, petSpeed: [4, 6, 8, 10, 12, 15, 18, 21, 25] },
};
const affinity = {
  alchemy: { alchemy: [3, 4, 6, 7, 8], alchemyQuality: [4, 5, 7, 8, 10] },
  forge: { forge: [3, 4, 6, 7, 8], forgeRepair: [1, 1, 1, 2, 2] },
  field: { growth: [8, 11, 15, 18, 22], mutate: [2, 3, 4, 4, 5] },
  pets: { feed: [10, 13, 17, 20, 24], petSpeed: [3, 5, 6, 8, 9] },
};
const calm = {
  alchemy: { alchemy: [1, 2, 3, 4, 4] },
  forge: { forge: [1, 2, 3, 4, 4] },
  field: { growth: [4, 5, 7, 9, 10] },
  pets: { feed: [5, 7, 9, 11, 12] },
};
const labels = {
  growth: '生长',
  mutate: '变异',
  yieldBonus: '增产',
  alchemy: '成丹',
  alchemyQuality: '品质',
  doublePill: '双丹',
  protectHerb: '护药',
  forge: '成器',
  forgeRepair: '温养修复',
  protectMat: '护材',
  feed: '投喂',
  petSpeed: '协同',
  alchemyMentorExp: '✦ 高阶指点 · 开炉熟练度',
  forgeMentorExp: '✦ 高阶指点 · 开炉熟练度',
};
export const emptyBonuses = () => Object.fromEntries(Object.keys(labels).map((k) => [k, 0]));
const giftedTalent = /天赋逆天|天赋绝世|丹圣|器圣|药王|造化入道|可炼高阶|炼丹圣体|炼器圣体|冠绝|宗师/;
const giftedTitle =
  /(?<!(?:被|为|替|向|忠于|拜|师从|跟随|伺候)[\u4e00-\u9fa5]{0,6})(?:宗主|峰主|首席|太上长老|大长老|长老)(?!(?:亲传|真传|弟子|之[徒女儿子]|门下|座下|手下|侍女|接班人|候选|收为|门人))/;
const novice = /略通|粗通|兼修|涉猎|初窥|学徒|药童|丹童/;
const career = /炼丹|丹术|炼器|炼灵|灵植|药理|御兽|驭兽/;
const craftContext = { alchemy: /炼丹|丹术/, forge: /炼器|炼灵/, field: /灵植|药理/, pets: /御兽|驭兽/ };
const positive = /精通|擅长|专精|兼修|涉猎|略通|粗通|初窥|学徒|以.+为业/;

// Keep numeric qualifications attached to the named profession. Neither realm numbers
// nor a different craft in the next clause can establish a craft's explicit grade.
export function evidence(hall, parts) {
  const spec = styles[hall];
  let main,
    match,
    plusTalent = '',
    plusTitle = '',
    minus = '';
  for (const { source, text } of parts) {
    const clean = text
      .replace(
        /(?:不会|并非|不是|不擅长|不通|不懂|毫无|未学过|冒充|假扮|并不精通|从未学过|没有)(?:任何)?[^，,。；;、\n]{1,18}/g,
        '',
      )
      .replace(
        /(?:向|请|寻访|拜访|师从|师父是|师尊是|曾拜)[^，,。；;、\n]{0,8}(?:丹师|器师|灵植师|御兽师)(?:请教|求助|求药|为师)?/g,
        '',
      )
      .replace(/(?:雕|绘|绣|刻|纹饰|图案|虚影|炉壁|衣襟)[^，。；\n]{0,12}(?:龙|凤|狐|狼|蛇|猫|鼠|孔雀)/g, '')
      .replace(/([金木水火土冰雷]{2,5})[双二三四五多]?灵根/g, (_, xs) =>
        Array.from(xs, (x) => x + '灵根').join('、'),
      );
    const explicit = clean.match(spec.explicit);
    if (explicit)
      return {
        grade: 'S',
        tier: craftNumber(explicit[1]),
        source,
        word: explicit[0].trim().replace(/^[^一二三四五六七八九1-9]+/, ''),
        adjust: 0,
      };
    for (const sentence of clean.split(/[。；;\n]/)) {
      let word = sentence.match(spec.profession)?.[0];
      if (!word && positive.test(sentence) && craftContext[hall].test(sentence)) {
        const group = sentence.match(/(?:精通|擅长|专精|兼修|涉猎|略通|粗通|初窥)[^，,。；;\n]{0,30}/g) || [];
        word =
          group.find((x) => craftContext[hall].test(x)) ||
          sentence.match(new RegExp(craftContext[hall].source + '学徒'))?.[0];
      }
      if (word === '丹宗') word = sentence.match(/[\u4e00-\u9fa5]{1,3}丹宗(?:(?:宗主|峰主|长老)?(?:亲传(?:弟子)?|真传|弟子|圣女)|宗主|峰主|长老)?/)?.[0] || word;
      if (word) main ||= { source, word };
      // Avoid elevating a craft on account of an unrelated item's speed or quality.
      for (const clause of sentence.split(/[，,]/)) {
        if (/冠绝/.test(clause) && /速度|容貌|姿容|战力/.test(clause)) continue;
        if (
          career.test(clause) &&
          !craftContext[hall].test(clause) &&
          !spec.profession.test(clause) &&
          !/宗主|峰主|首席|长老/.test(clause)
        )
          continue;
        plusTalent ||= clause.match(giftedTalent)?.[0] || '';
        plusTitle ||= clause.match(giftedTitle)?.[0] || '';
        if (spec.profession.test(clause) || craftContext[hall].test(clause) || !career.test(clause))
          minus ||= clause.match(novice)?.[0] || '';
      }
      const attr = sentence.match(spec.affinity)?.[0];
      if (attr) match ||= { source, word: attr };
    }
  }
  const plus = plusTalent || plusTitle;
  if (main) return { grade: 'S', ...main, adjust: minus ? -1 : plus ? 1 : 0, modifier: minus || plus };
  if (match) return { grade: 'A', ...match };
  return { grade: 'B' };
}
export function hasEvidence(parts) {
  return Object.keys(styles).some((h) => evidence(h, parts).grade !== 'B');
}
export function evaluate(hall, who, stat, parts, aiProfile = null) {
  const spec = styles[hall],
    hit = evidence(hall, parts);
  const rank = rankOf(who.realm),
    tierBand = rank <= 2 ? 0 : rank <= 4 ? 1 : rank <= 7 ? 2 : rank <= 9 ? 3 : 4;
  const baseTier = rank >= 10 ? 9 : Math.min(8, Math.max(1, rank));
  const localGrade = hit.grade;
  const localCraftTier = localGrade === 'S' ? hit.tier || Math.min(9, Math.max(1, baseTier + hit.adjust)) : 0;

  let grade = localGrade;
  let craftTier = localCraftTier;
  let audited = false;
  const aiHall = aiProfile?.halls?.[hall];
  if (aiHall && ['S', 'A', 'B'].includes(aiHall.grade)) {
    const aiTier = aiHall.grade === 'S' ? Math.min(9, Math.max(1, Number(aiHall.craftTier) || 1)) : 0;
    if (aiProfile.auditedRank === rank || rank === 0) {
      grade = aiHall.grade;
      craftTier = aiTier;
      audited = true;
    } else {
      // Smooth 1-turn transition after a major realm breakthrough while awaiting re-audit:
      // B/A characters never bounce back to fake S; S masters never drop below prior audited tier.
      grade = aiHall.grade;
      craftTier = grade === 'S' ? Math.min(9, Math.max(aiTier, localCraftTier)) : 0;
      audited = true;
    }
  }

  const specialty = craftTier ? CN[craftTier] + '阶' + spec.name : grade === 'A' ? '属性相生' : '静心相伴';
  const bonuses = emptyBonuses(),
    table = grade === 'S' ? master : grade === 'A' ? affinity : calm;
  for (const [key, values] of Object.entries(table[hall]))
    bonuses[key] = values[craftTier ? craftTier - 1 : tierBand];
  const bond = who.source === '道侣' ? who.score >= 80 : who.score >= 100;
  if (bond) bonuses[spec.primary] += hall === 'field' || hall === 'pets' ? 3 : 1;
  let mentorExpBonus = 0;
  if (craftTier && who.presence === 'active' && ['alchemy', 'forge'].includes(hall)) {
    const heroTier = craftNumber(stat.主角?.[hall === 'alchemy' ? '炼丹' : '炼器']?.阶级);
    if (craftTier > heroTier) mentorExpBonus = Math.min(8, 2 + (craftTier - heroTier) * 2);
    bonuses[hall + 'MentorExp'] = mentorExpBonus;
  }
  for (const k of Object.keys(bonuses)) {
    if (who.presence === 'remote') bonuses[k] = Math.ceil(bonuses[k] / 2);
    else if (who.presence !== 'active') bonuses[k] = 0;
  }
  const reason =
    audited && aiProfile?.tag
      ? '洞天识鉴 · ' + aiProfile.tag + (bond ? ' · 心意相通' : '')
      : (hit.word ? hit.source + ' · ' + hit.word : '依境界护持心神') +
        (craftTier
          ? hit.tier
            ? ' · 明载品阶'
            : ' · 境界推定' + (hit.modifier ? '（' + hit.modifier + '）' : '')
          : '') +
        (bond ? ' · 心意相通' : '');
  const effect =
    Object.entries(bonuses)
      .filter(([, n]) => n)
      .map(([k, n]) => labels[k] + ' +' + n + (/Repair|Exp/.test(k) ? '' : '%'))
      .join(' · ') || '调息期间暂无加成';
  const weight = Object.values(bonuses).reduce((sum, n) => sum + n, 0);
  return {
    rank,
    tierBand,
    grade,
    craftTier,
    specialty,
    matched: grade !== 'B',
    bonuses,
    mentorExpBonus,
    reason,
    effect,
    weight,
    auditSource: audited ? 'ai' : 'local',
  };
}
