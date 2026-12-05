import { draw, order, rankOf, requireThat, slotted, turnKey } from './featureCommon.js';
import { pillIndex, pillRanges } from './breakthroughEngine.js';
import { companionPresence, readItemLoreSnippet } from './companionLoreReader.js';
import { dangerous } from './companionWhisper.js';
import { FACILITY_TAG_TO_SLOT, HERB_TAG_TO_KEY, stripItemTag } from './itemTagParser.js';

export const MAX_MARKET_AUDIT_BATCH = 6;
export const MAX_MARKET_AUDIT_ATTEMPTS = 2;

const VALID_SCOPES = new Set(['bag', 'gear', 'gongfa']);
const VALID_CATEGORIES = new Set(['破境丹', '丹药', '灵植', '妖材', '矿材', '器物', '符阵', '功法', '奇物']);
const VALID_QUALITIES = ['下品', '中品', '上品', '极品'];
const VALID_PROVENANCE = new Set(['clean', 'stolen', 'unsellable']);
const GONGFA_ROLE_TO_DOMAIN = {
  灵植: 'field',
  炼丹: 'alchemy',
  炼器: 'forge',
  御兽: 'pets',
  洞天: 'manor',
};

const CN_DIGITS = '零一二三四五六七八九';
const MARKET_STAT_LEAK_RE =
  /[<>%％]|[+＋−×÷=]\s*[0-9０-９]|(?:^|[^a-zA-Z])[+-][0-9０-９]|[0-9０-９]\s*[/／]\s*[0-9０-９]|[0-9０-９]{3,}|(?:好感度?|亲密度?|成功率|熟练度|损耗度|修为|道心|灵力|生命|精血|神识|等级|DC|Lv\.?|HP|MP)\s*[:：]?\s*[0-9０-９]/iu;

// 《道渊》v5.6 词条 365 官方价格区间 [lo, hi, unitLow]
const DAILY_PILLS = [
  [5, 20, 1],
  [1, 5, 100],
  [10, 50, 100],
  [1, 5, 10000],
  [10, 50, 10000],
  [100, 500, 10000],
  [10, 50, 1000000],
  [100, 500, 1000000],
];
const FORMATIONS = [
  [30, 50, 1],
  [3, 8, 100],
  [50, 150, 100],
  [5, 15, 10000],
  [50, 150, 10000],
  [500, 1500, 10000],
  [50, 150, 1000000],
  [500, 1500, 1000000],
];
const HERBS_BY_AGE = [
  [20, 50, 1],
  [10, 30, 100],
  [10, 50, 10000],
  [5, 30, 1000000],
];
const HERBS_BY_TIER = [
  [15, 45, 1],
  [40, 120, 1],
  [8, 25, 100],
  [20, 60, 100],
  [8, 30, 10000],
  [30, 80, 10000],
  [5, 25, 1000000],
  [25, 80, 1000000],
];
const BEAST_MATS = [
  [15, 60, 1],
  [4, 25, 100],
  [40, 250, 100],
  [4, 25, 10000],
  [40, 250, 10000],
  [4, 25, 1000000],
  [40, 250, 1000000],
  [180, 500, 1000000],
];
const ORE_MATS = [
  [15, 50, 1],
  [3, 15, 100],
  [30, 150, 100],
  [3, 20, 10000],
  [30, 200, 10000],
  [250, 900, 10000],
  [15, 80, 1000000],
  [120, 450, 1000000],
];
const MANUALS = [
  [10, 500, 1], // 1~2阶 凡/黄
  [10, 500, 1],
  [500, 2000, 100], // 3~4阶 玄
  [500, 2000, 100],
  [10, 50, 1000000], // 5~6阶 地
  [10, 50, 1000000],
  [80, 300, 1000000], // 7~8阶 天/上古孤本
  [80, 300, 1000000],
];
const ARTIFACTS = [
  [
    '仿制灵宝',
    5,
    10000,
    [
      [10, 25],
      [25, 50],
      [50, 90],
      [80, 140],
    ],
  ],
  [
    '通天灵宝',
    5,
    10000,
    [
      [10, 25],
      [30, 60],
      [100, 200],
      [250, 400],
    ],
  ],
  [
    '古宝',
    4,
    100,
    [
      [100, 200],
      [250, 400],
      [450, 650],
      [700, 1000],
    ],
  ],
  [
    '法宝',
    3,
    100,
    [
      [10, 20],
      [25, 40],
      [45, 65],
      [70, 100],
    ],
  ],
  [
    '法器',
    1,
    1,
    [
      [10, 30],
      [50, 100],
      [150, 300],
      [400, 800],
    ],
  ],
];

const HIGH_GEAR_BANDS = {
  伪仙器: { tier: 7, range: [30, 120, 1000000], rare: true },
  先天灵宝: { tier: 6, range: [80, 260, 1000000], rare: true },
};

const REALM_TIER_MAP = [
  [/渡劫|大乘/, 8],
  [/合体/, 7],
  [/炼虚/, 6],
  [/化神/, 5],
  [/元婴/, 4],
  [/金丹/, 3],
  [/筑基/, 2],
  [/炼气|练气/, 1],
];

const WILD_HAZARD_RE =
  /秘境|遗迹|古墓|绝地|魔渊|黑渊|万鬼窟|兽巢|葬仙坡|吞天流沙|海底深渊|荒野|深山|山脉|大漠|戈壁|沼泽|毒瘴|禁地|妖林|莽林|密林|荒原|古战场|冰原|雪原|极北|火山|地窟|溶洞|官道|途中|赶路|海域|孤岛|废墟/;
const DIRECT_VENUE_RE =
  /城|坊|市|镇|阁|楼|铺|关|港|渡|洛阳|神都|百花谷|杏临谷|万法|云符山|千阵岭|玉虚|昆仑|蜀山|须弥|青丘|摘星|宗门|外门|内门|庶务|执事|山庄|村|驿|集|街|墟|仙府|总舵|分舵|分部/;

const trends = [
  [
    /兽潮|魔灾|大战|血战|围剿|瘟疫|疫病/,
    '疗伤回灵丹药与药材',
    [25, 35, 40, 10],
    (x) =>
      ['灵植', '丹药'].includes(x.category) &&
      /疗伤|回灵|补气|止血|回春|续骨|复元|回气|治伤|恢复灵力|解毒/.test(x.text),
  ],
  [
    /大比|秘境|遗迹|天骄|试炼|破境/,
    '破境丹、器物与符阵',
    [25, 35, 45, 10],
    (x) => ['破境丹', '器物', '符阵'].includes(x.category),
  ],
  [/灵潮|丰收/, '灵植药材', [-10, -20, -25, -5], (x) => x.category === '灵植'],
  [/商盟垄断|封锁|禁运/, '受限物资', [15, 25, 35, 10], (x, t) => targeted(x, t, false)],
  [/拍卖|竞宝/, '相关珍品', [10, 20, 25, 5], (x, t) => x.rare && targeted(x, t, true)],
];

function targeted(x, t, rare) {
  const filters = [
    [/丹|药丸/, ['丹药', '破境丹']],
    [/灵草|药材|灵植|灵材/, ['灵植']],
    [/法宝|器物|法器|古宝/, ['器物']],
    [/阵盘|符箓|符阵/, ['符阵']],
    [/妖丹|兽材|矿石|灵材/, ['妖材', '矿材']],
    [/功法|秘籍|丹方|器谱/, ['功法']],
  ];
  const tags = filters.filter(([re]) => re.test(t)).flatMap(([, v]) => v);
  return tags.length ? tags.includes(x.category) : rare || ['灵植', '符阵', '丹药'].includes(x.category);
}

function winds(world) {
  const list = [];
  for (const [title, e] of Object.entries(world?.动向 || {})) {
    if (!e || /结束|失效|已完结/.test(e.阶段)) continue;
    const stage = ['起', '承', '转', '合'].includes(e.阶段) ? e.阶段 : '起';
    const pos = '起承转合'.indexOf(stage);
    const text = [title, e.类型, e.描述].join(' ');
    const rule =
      trends.find(([re]) => re.test(title + ' ' + (e.类型 || ''))) || trends.find(([re]) => re.test(text));
    if (!rule) continue;
    const [, label, rates, matches] = rule;
    const pct = rates[pos];
    const local =
      e.地点 &&
      world.当前地点 &&
      (String(world.当前地点).includes(e.地点) || String(e.地点).includes(world.当前地点));
    list.push({
      title,
      stage,
      pct,
      text,
      matches,
      priority: (local ? 10 : 0) + [2, 3, 4, 1][pos],
      summary: label + ' ' + (pct > 0 ? '↑' : '↓') + Math.abs(pct) + '%',
    });
  }
  return list.sort((a, b) => b.priority - a.priority || a.title.localeCompare(b.title, 'zh')).slice(0, 2);
}

function number(s) {
  if (!s) return 0;
  return Number(s) || '零一二三四五六七八九十'.indexOf(s);
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function twoDigitToCn(num) {
  if (num < 10) return CN_DIGITS[num];
  const tens = Math.floor(num / 10);
  const ones = num % 10;
  return (tens === 1 ? '十' : CN_DIGITS[tens] + '十') + (ones ? CN_DIGITS[ones] : '');
}

export function normalizeMarketNote(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = stripItemTag(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > 80 || MARKET_STAT_LEAK_RE.test(cleaned)) return '';
  const converted = cleaned
    .replace(/[０-９]/gu, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\d{1,2}/g, (m, idx, full) => {
      const n = Number(m);
      const prev = idx > 0 ? full[idx - 1] : '';
      const next = full[idx + m.length] || '';
      if (
        n === 2 &&
        !/[第初十百千万零]/.test(prev) &&
        /[日天夜年载月个位人次遍回炉盏株枚颗粒步丈里件成半炷更刻处座名]/.test(next)
      ) {
        return '两';
      }
      return twoDigitToCn(n);
    })
    .replace(/(?<=\S)\s*[-—–~～]+\s*(?=\S)/gu, '·')
    .replace(/·{2,}/gu, '·')
    .replace(/^·+|·+$/gu, '');
  if (/[<>0-9０-９%％]/.test(converted)) return '';
  const chars = Array.from(converted);
  if (chars.length < 6) return '';
  return chars.length > 28 ? chars.slice(0, 28).join('') : converted;
}

export function marketSignature(scope, item) {
  const lvl = String(item?.等级 || '').trim();
  const typ = String(item?.类型 || item?.分类 || '').trim();
  const desc = stripItemTag(item?.描述 || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
  return `${lvl}|${typ}|${desc}`;
}

const FACILITY_TAG_ALIASES = {
  主丹炉槽: '丹炉',
  丹鼎: '丹炉',
  淬火熔炉: '熔炉',
  锻炉: '熔炉',
  炼器炉: '熔炉',
  锻造砧台: '锻台',
  提纯器皿: '提纯器',
  锁香聚灵器: '锁香器',
  存药灵柜: '药柜',
  淬灵雷池: '淬炼池',
  器灵温养阵: '温养阵',
  栖灵兽巢: '兽巢',
  灵宠灵泉: '兽泉',
  御兽灵器: '御兽器',
  血脉育兽阵: '育兽阵',
  灵食喂养皿: '食盆',
};

export function normalizeManorRole(raw) {
  const s = String(raw || '').trim();
  if (!s || s === 'none') return 'none';
  const m = s.match(/^(herb|facility|gongfa)\s*[:：]\s*(.+)$/i);
  if (!m) return 'none';
  const kind = m[1].toLowerCase();
  const sub = m[2].trim();
  if (kind === 'herb') {
    if (HERB_TAG_TO_KEY[sub]) return `herb:${sub}`;
    const byKey = Object.entries(HERB_TAG_TO_KEY).find(([, v]) => v === sub);
    return byKey ? `herb:${byKey[0]}` : 'none';
  }
  if (kind === 'facility') {
    // v1.9.1 支持一器多槽：facility:丹炉,熔炉（兼容 , 、 / | 分隔，最多 4 个合法设施标签）
    const tokens = sub
      .split(/[,，、\/／|\s]+/u)
      .map((x) => x.trim())
      .filter(Boolean);
    const valid = [];
    for (const tk of tokens) {
      const canonical = FACILITY_TAG_ALIASES[tk] || tk;
      let tagName = '';
      if (FACILITY_TAG_TO_SLOT[canonical]) {
        tagName = canonical;
      } else {
        const bySlot = Object.entries(FACILITY_TAG_TO_SLOT).find(([, v]) => v === canonical || v === tk);
        if (bySlot) tagName = bySlot[0];
      }
      if (tagName && !valid.includes(tagName)) valid.push(tagName);
      if (valid.length >= 4) break;
    }
    return valid.length ? `facility:${valid.join(',')}` : 'none';
  }
  if (kind === 'gongfa') {
    if (GONGFA_ROLE_TO_DOMAIN[sub]) return `gongfa:${sub}`;
    const byDom = Object.entries(GONGFA_ROLE_TO_DOMAIN).find(([, v]) => v === sub);
    return byDom ? `gongfa:${byDom[0]}` : 'none';
  }
  return 'none';
}

export function parseManorRole(roleStr) {
  const norm = normalizeManorRole(roleStr);
  if (norm === 'none') return { kind: 'none', raw: 'none' };
  const [kind, sub] = norm.split(':');
  if (kind === 'herb') {
    return { kind: 'herb', herbKey: HERB_TAG_TO_KEY[sub] || 'grass', label: `灵植·${sub}`, raw: norm };
  }
  if (kind === 'facility') {
    const tags = sub
      .split(',')
      .map((x) => x.trim())
      .filter((x) => Boolean(FACILITY_TAG_TO_SLOT[x]));
    const slotKeys = [...new Set(tags.map((x) => FACILITY_TAG_TO_SLOT[x]))];
    return {
      kind: 'facility',
      slotKey: slotKeys[0] || '',
      slotKeys,
      tags,
      label: `设施·${tags.join('/')}`,
      raw: norm,
    };
  }
  if (kind === 'gongfa') {
    return { kind: 'gongfa', domain: GONGFA_ROLE_TO_DOMAIN[sub] || '', label: `功法·${sub}`, raw: norm };
  }
  return { kind: 'none', raw: 'none' };
}

export function getCachedAppraisal(state, scope, name, itemObj = null) {
  const key = `${scope}:${name}`;
  const entry = state?.marketAppraisals?.[key];
  if (!entry || typeof entry !== 'object') return null;
  if (itemObj && entry.sig && entry.sig !== marketSignature(scope, itemObj)) return null;
  return entry;
}

export function getCachedManorRole(state, scope, name, itemObj = null) {
  const entry = getCachedAppraisal(state, scope, name, itemObj);
  if (!entry) return null;
  return parseManorRole(entry.manorRole);
}

function skipFromMarket(scope, name, it) {
  if (!it || typeof it !== 'object') return true;
  if (scope === 'bag') {
    const qty = Number(it.数量);
    if (!Number.isSafeInteger(qty) || qty < 1) return true;
  }
  if (/^(下|中|上|极)品灵石$/.test(name)) return true;
  if (/令牌|身份牌|身份凭证|宗门贡献|任务凭证/.test(name)) return true;
  return false;
}

function detectTierFromText(text) {
  const m = text.match(/([一二三四五六七八九1-9])\s*阶/);
  if (m) return clamp(number(m[1]), 1, 9);
  for (const [re, t] of REALM_TIER_MAP) {
    if (re.test(text)) return t;
  }
  return 0;
}

function qualityIndex(text) {
  const q = VALID_QUALITIES.indexOf(text.match(/[下中上极]品(?!灵石)/)?.[0]);
  return q >= 0 ? q : -1;
}

function computeWearFactor(it) {
  const wear = Number(it?.损耗度 || 0);
  if (!(wear > 0)) return { wear: 0, factor: 1, damaged: false, destroyed: it?.状态 === '已损毁' };
  if (it?.状态 === '已损毁' || wear >= 100) return { wear, factor: 0, damaged: true, destroyed: true };
  return {
    wear,
    factor: Math.max(0.15, ((100 - wear) / 100) * 0.9),
    damaged: true,
    destroyed: false,
  };
}

function pillDivisor(name, text, tier) {
  const fasting = /辟谷丹/.test(name);
  const explicitLoose = /散装|按[粒枚颗]|单[粒枚颗]|每[粒枚颗]|每份一[粒枚颗]|[（(]一[粒枚颗][）)]/.test(text);
  const hasBottle = /瓶/.test(text) && !explicitLoose;
  if (hasBottle) return 1;
  if (fasting) return 10;
  const count = number(text.match(/(?:每|一|1)瓶[含装共约\s]*(\d+|十)[粒枚颗]/)?.[1]);
  if (count > 0) return count;
  return tier >= 4 ? 3 : 5;
}

// Lookup Entry 365 band by category, tier, quality and item text.
export function officialPriceBand(category, tier, quality, name, it) {
  const text = [it?.等级, it?.类型, name, stripItemTag(it?.描述 || '')].join(' ');
  const t = clamp(Number(tier) || 1, 1, 9);
  const qIdx = VALID_QUALITIES.includes(quality) ? VALID_QUALITIES.indexOf(quality) : Math.max(1, qualityIndex(text));
  if (category === '破境丹') {
    const pIdx = pillIndex(name);
    const idx = pIdx >= 0 ? pIdx : clamp(t - 1, 0, pillRanges.length - 1);
    return { range: pillRanges[idx], divisor: 1, blockedReason: '' };
  }
  if (category === '丹药') {
    const fasting = /辟谷丹/.test(name);
    const range = fasting ? [1, 1, 1] : DAILY_PILLS[clamp(t - 1, 0, DAILY_PILLS.length - 1)];
    return { range, divisor: pillDivisor(name, text, t), blockedReason: '' };
  }
  if (category === '符阵') {
    const isArr = /阵盘|阵旗|阵图|大阵/.test(text);
    const range = isArr
      ? FORMATIONS[clamp(t - 1, 0, FORMATIONS.length - 1)]
      : t === 1
        ? [5, 15, 1]
        : DAILY_PILLS[clamp(t - 1, 0, DAILY_PILLS.length - 1)];
    return { range, divisor: 1, blockedReason: '' };
  }
  if (category === '灵植') {
    const age = /绝地圣药/.test(text)
      ? 3
      : /万年|10000年/.test(text)
        ? 2
        : /千年|1000年/.test(text)
          ? 1
          : /百年|100年/.test(text)
            ? 0
            : -1;
    const range = age >= 0 ? HERBS_BY_AGE[age] : HERBS_BY_TIER[clamp(t - 1, 0, HERBS_BY_TIER.length - 1)];
    return { range, divisor: 1, blockedReason: '' };
  }
  if (category === '妖材') {
    return { range: BEAST_MATS[clamp(t - 1, 0, BEAST_MATS.length - 1)], divisor: 1, blockedReason: '' };
  }
  if (category === '矿材' || category === '奇物') {
    return { range: ORE_MATS[clamp(t - 1, 0, ORE_MATS.length - 1)], divisor: 1, blockedReason: '' };
  }
  if (category === '功法') {
    return { range: MANUALS[clamp(t - 1, 0, MANUALS.length - 1)], divisor: 1, blockedReason: '' };
  }
  if (category === '器物') {
    const headText = [it?.等级, it?.类型, name].join(' ');
    if (t >= 8 || (/真仙器/.test(headText) || (/仙器/.test(headText) && !/伪仙器/.test(headText)))) {
      return { range: null, divisor: 1, blockedReason: '仙道重器因果太重，凡俗商行难承其重' };
    }
    if (/伪仙器/.test(headText)) {
      return { range: HIGH_GEAR_BANDS.伪仙器.range, divisor: 1, blockedReason: '' };
    }
    if (/先天灵宝/.test(headText)) {
      return { range: HIGH_GEAR_BANDS.先天灵宝.range, divisor: 1, blockedReason: '' };
    }
    const matchedGear =
      ARTIFACTS.find(([k]) => headText.includes(k)) ||
      (!/可锻|用于炼制|炼制.*(?:法器|法宝|古宝|灵宝)|炼器矿石|炼器灵材/.test(text)
        ? ARTIFACTS.find(([k]) => text.includes(k))
        : null);
    if (matchedGear) {
      const [, , unit, grades] = matchedGear;
      return { range: [...grades[clamp(qIdx, 0, 3)], unit], divisor: 1, blockedReason: '' };
    }
    if (t === 7) {
      return { range: HIGH_GEAR_BANDS.伪仙器.range, divisor: 1, blockedReason: '' };
    }
    if (t === 6) {
      return { range: HIGH_GEAR_BANDS.先天灵宝.range, divisor: 1, blockedReason: '' };
    }
    const byTier = t >= 5 ? ARTIFACTS[0] : t === 4 ? ARTIFACTS[1] : t === 3 ? ARTIFACTS[2] : ARTIFACTS[3];
    const [, , unit, grades] = byTier;
    return { range: [...grades[clamp(qIdx, 0, 3)], unit], divisor: 1, blockedReason: '' };
  }
  return { range: ORE_MATS[clamp(t - 1, 0, ORE_MATS.length - 1)], divisor: 1, blockedReason: '' };
}

function interpolateBand(range, ratio, divisor = 1, wearFactor = 1) {
  if (!range) return 0;
  const [lo, hi, unit] = range;
  const r = clamp(Number.isFinite(ratio) ? ratio : 0.5, 0.05, 0.98);
  const raw = ((lo + (hi - lo) * r) * unit) / Math.max(1, divisor);
  const scaled = raw * wearFactor;
  if (divisor > 1 && scaled < 1 && scaled > 0) return Number(scaled.toFixed(4));
  return Math.max(1, Math.round(scaled));
}

function localProvenance(name, it) {
  const text = [name, it?.状态, stripItemTag(it?.描述 || '')].join(' ');
  if (/本命法宝|本命器物|本命绑定|不可交易|任务物品|任务专属|禁止出售|已绑定|不可出售/.test(text)) {
    return 'unsellable';
  }
  if (/夺宝所得|赃物|带血赃|他人本命|劫杀所得|血祭邪器|生魂血祭|通缉违禁/.test(text)) {
    return 'stolen';
  }
  return 'clean';
}

function identifyLocal(name, it) {
  const cleanDesc = stripItemTag(it?.描述 || '');
  const text = [it?.等级, it?.类型, name, cleanDesc].join(' ');
  const tier = detectTierFromText(text);
  const rawQ = qualityIndex(text);
  const q = rawQ >= 0 ? rawQ : 1; // 默认中品保底
  const ratio = rawQ >= 0 ? [0.1, 0.38, 0.7, 0.95][rawQ] : 0.5;
  const wearInfo = computeWearFactor(it);

  function build(category, level, range, rare = false, divisor = 1, at = ratio, opts = {}) {
    if (!range) return null;
    const [lo, hi, unit] = range;
    const factor = opts.applyWear ? wearInfo.factor : 1;
    // Keep exact midpoint/ratio alignment for standard undamaged items.
    const exactBase = (lo + (hi - lo) * at) * unit;
    const baseLow =
      opts.applyWear && wearInfo.damaged
        ? Math.max(1, Math.round((exactBase / divisor) * factor))
        : divisor > 1
          ? Math.round(exactBase) / divisor
          : Math.round(exactBase);
    return {
      category,
      tier: level,
      quality: VALID_QUALITIES[clamp(q, 0, 3)],
      rare,
      unit,
      text,
      baseLow,
      damaged: Boolean(opts.applyWear && wearInfo.damaged),
      wear: opts.applyWear ? wearInfo.wear : 0,
      destroyed: Boolean(opts.applyWear && wearInfo.destroyed),
      blockedReason: opts.blockedReason || '',
    };
  }

  // 1. 功法秘籍/玉简/残卷/丹方/器谱/拓本（须在废丹过滤前拦截丹方！）
  if (
    /丹方|器谱|秘籍|残卷|功法玉简|剑诀|心法|孤本|古籍|术法玉简|玉简|拓本|丹经|器典|丹典|秘典|真解/.test(
      name + ' ' + (it?.类型 || ''),
    ) ||
    (/(秘籍|残卷|丹方|器谱|功法拓本|上古孤本)/.test(text) && !/丹药|药丸|法宝|法器|灵植/.test(name))
  ) {
    const pIdx = pillIndex(name.replace(/丹方|残方|古方|方$/g, ''));
    let mTier = tier;
    if (!mTier && pIdx >= 0) mTier = pIdx + 1;
    if (!mTier) {
      if (/天阶|天品|上古孤本|仙阶/.test(text)) mTier = 7;
      else if (/地阶|地品/.test(text)) mTier = 5;
      else if (/玄阶|玄品/.test(text)) mTier = 3;
      else if (/黄阶|黄品/.test(text)) mTier = 2;
      else mTier = 1;
    }
    const range = MANUALS[clamp(mTier - 1, 0, MANUALS.length - 1)];
    return build('功法', mTier, range, mTier >= 4, 1, ratio);
  }

  // 废品/仿品/空瓶
  if (/丹渣|废丹|丹衣|仿品|假丹|丹药残片|药引而非|空瓶|已失效|过期失效/.test(text)) return null;

  // 2. 破境丹
  const pill = pillIndex(name);
  if (pill >= 0) {
    const pAt = rawQ >= 0 ? [0, 0.35, 0.7, 1][rawQ] : 0.5;
    return build('破境丹', pill + 1, pillRanges[pill], true, 1, pAt);
  }

  // 3. 高阶仙器 / 伪仙器 / 先天灵宝（优先识别器物本体头字段，避免“可锻通天灵宝”的矿材误判）
  const headText = [it?.等级, it?.类型, name].join(' ');
  const isMaterialItem =
    /妖丹|内丹|兽丹|精血|妖血|龙血|妖魂|兽皮|鳞片|逆鳞|妖骨|妖角|翎羽|毒囊|妖髓|精金|寒铁|玄铁|陨铁|秘银|星辰砂|火髓|寒髓|炎髓|雷击木|晶石|玉髓|神砂|庚金|玄冰|矿石|灵矿/.test(
      headText,
    ) || /矿石|灵材|矿材|妖材|材料/.test(String(it?.类型 || ''));
  if (!isMaterialItem && (/真仙器/.test(headText) || (/仙器/.test(headText) && !/伪仙器/.test(headText)))) {
    return {
      category: '器物',
      tier: Math.max(8, tier || 8),
      quality: VALID_QUALITIES[clamp(q, 0, 3)],
      rare: true,
      unit: 1000000,
      text,
      baseLow: 0,
      damaged: wearInfo.damaged,
      wear: wearInfo.wear,
      destroyed: wearInfo.destroyed,
      blockedReason: '仙道重器因果太重，凡俗商行难承其重',
    };
  }
  if (!isMaterialItem && /伪仙器/.test(headText)) {
    if (wearInfo.destroyed) {
      return { category: '器物', tier: 7, rare: true, unit: 1000000, text, baseLow: 0, destroyed: true, blockedReason: '器物已损毁，难作市价交割' };
    }
    return build('器物', Math.max(7, tier || 7), HIGH_GEAR_BANDS.伪仙器.range, true, 1, 0.5, { applyWear: true });
  }
  if (!isMaterialItem && /先天灵宝/.test(headText)) {
    const xianTier = q === 3 ? 7 : clamp(tier || 6, 6, 7);
    if (wearInfo.destroyed) {
      return { category: '器物', tier: xianTier, rare: true, unit: 1000000, text, baseLow: 0, destroyed: true, blockedReason: '器物已损毁，难作市价交割' };
    }
    return build('器物', xianTier, HIGH_GEAR_BANDS.先天灵宝.range, true, 1, 0.5, { applyWear: true });
  }

  // 4. 常规器物（严格对齐《道渊》v5.6 词条 239/307/308：法器1~2阶、法宝3阶/极品法宝4阶、古宝4阶、通天灵宝5~6阶）
  const gear = !isMaterialItem
    ? ARTIFACTS.find(([key]) => headText.includes(key)) ||
      (!/可锻|用于炼制|炼制.*(?:法器|法宝|古宝|灵宝)|炼器矿石|炼器灵材/.test(text)
        ? ARTIFACTS.find(([key]) => text.includes(key))
        : null)
    : null;
  if (gear && !/碎片|残片|图谱|胚料/.test(text)) {
    const [gName, baseLevel, unit, grades] = gear;
    let inferredLevel = baseLevel;
    if (gName === '法器') inferredLevel = q >= 2 ? 2 : 1;
    else if (gName === '法宝') inferredLevel = q === 3 ? 4 : 3;
    else if (gName === '古宝') inferredLevel = 4;
    else if (gName === '仿制灵宝') inferredLevel = 5;
    else if (gName === '通天灵宝') inferredLevel = /仿制/.test(text) ? 5 : rawQ >= 0 && q <= 1 ? 5 : 6;
    const effTier = tier || inferredLevel;
    if (wearInfo.destroyed) {
      return {
        category: '器物',
        tier: effTier,
        quality: VALID_QUALITIES[clamp(q, 0, 3)],
        rare: baseLevel >= 3,
        unit,
        text,
        baseLow: 0,
        damaged: true,
        wear: wearInfo.wear,
        destroyed: true,
        blockedReason: '器物已损毁，难作市价交割',
      };
    }
    return build('器物', effTier, [...grades[clamp(q, 0, 3)], unit], baseLevel >= 3, 1, 0.5, { applyWear: true });
  }

  // 5. 符阵
  if (/符箓|灵符|符纸成品|阵盘|阵旗/.test(text)) {
    const fTier = tier || 1;
    const range = /阵盘|阵旗/.test(text)
      ? FORMATIONS[clamp(fTier - 1, 0, FORMATIONS.length - 1)]
      : fTier === 1
        ? [5, 15, 1]
        : DAILY_PILLS[clamp(fTier - 1, 0, DAILY_PILLS.length - 1)];
    const fAt = rawQ >= 0 ? [0, 0.35, 0.7, 1][rawQ] : 0.5;
    return build('符阵', fTier, range, fTier >= 4, 1, fAt);
  }

  // 6. 丹药（含散装丹药保底）
  if (/丹|药丸/.test(name) && !/丹炉|丹火|丹砂|丹参|丹材|丹药材|丹书|丹鼎|丹方|妖丹|内丹|兽丹|金丹/.test(name)) {
    const fasting = /辟谷丹/.test(name);
    const dTier = fasting ? 1 : tier || 1;
    const divisor = pillDivisor(name, text, dTier);
    const dAt = rawQ >= 0 ? [0, 0.35, 0.7, 1][rawQ] : 0.5;
    return build('丹药', dTier, fasting ? [1, 1, 1] : DAILY_PILLS[clamp(dTier - 1, 0, DAILY_PILLS.length - 1)], dTier >= 5, divisor, dAt);
  }

  // 7. 妖兽材料（妖材 1~8阶）
  if (/妖丹|内丹|兽丹|精血|妖血|龙血|妖魂|兽皮|鳞片|逆鳞|妖骨|妖角|翎羽|毒囊|妖髓|兽爪|兽牙|兽核|妖核|兽筋|妖皮/.test(text)) {
    const bTier = clamp(tier || 1, 1, 8);
    return build('妖材', bTier, BEAST_MATS[bTier - 1], bTier >= 4, 1, ratio);
  }

  // 8. 炼器矿石灵材（矿材 1~8阶）
  if (/精金|寒铁|玄铁|陨铁|秘银|星辰砂|火髓|寒髓|炎髓|雷击木|晶石|玉髓|神砂|庚金|玄冰|矿石|灵矿|赤铜|黑曜|秘铜|铁精|灵铁|灵金|神铁|灵石矿|炎晶|冰晶|雷晶/.test(text)) {
    const oTier = clamp(tier || 1, 1, 8);
    return build('矿材', oTier, ORE_MATS[oTier - 1], oTier >= 4, 1, ratio);
  }

  // 9. 灵植（支持年份表 + 无年份但带阶位/灵植标签平滑映射）
  if (/药|灵植|灵材|草|参|芝|果|花|莲|根|藤|叶|木|灵茶/.test(text) && !/种子|幼苗/.test(text)) {
    const age = /绝地圣药/.test(text)
      ? 3
      : /万年|10000年/.test(text)
        ? 2
        : /千年|1000年/.test(text)
          ? 1
          : /百年|100年/.test(text)
            ? 0
            : -1;
    const hAt = rawQ >= 0 ? [0, 0.35, 0.7, 1][rawQ] : 0.5;
    if (age >= 0 && !/不足百年|未足百年|未满百年|尚未成熟/.test(text)) {
      const rare = /变异|异种/.test(text) && !/未变异|无变异|变异率/.test(text) && rawQ === 3;
      return build('灵植', Math.max(tier, age * 2 + 1), HERBS_BY_AGE[age], rare, 1, hAt);
    }
    if (tier >= 1 || /灵植|灵药|药草|主药|辅药|灵果|灵茶/.test(text)) {
      const hTier = clamp(tier || 1, 1, 8);
      const rare = (/变异|异种/.test(text) && !/未变异|无变异|变异率/.test(text) && rawQ === 3) || hTier >= 5;
      return build('灵植', hTier, HERBS_BY_TIER[hTier - 1], rare, 1, hAt);
    }
  }

  return null;
}

function buildInfoFromAppraisal(appraisal, name, it) {
  const cleanDesc = stripItemTag(it?.描述 || '');
  const text = [it?.等级, it?.类型, name, cleanDesc].join(' ');
  const wearInfo = computeWearFactor(it);
  const category = VALID_CATEGORIES.has(appraisal.category) ? appraisal.category : '奇物';
  const tier = clamp(Number(appraisal.tier) || 1, 1, 9);
  const quality = VALID_QUALITIES.includes(appraisal.quality) ? appraisal.quality : '中品';
  const ratio = clamp(Number(appraisal.ratio), 0.05, 0.98);
  const isGear = category === '器物';
  const rareAllowed =
    category === '破境丹' ||
    tier >= 4 ||
    (isGear && (tier >= 3 || /法宝|古宝|灵宝|伪仙器/.test(text))) ||
    (/变异|异种|圣药|孤本|古方/.test(text) && tier >= 2);
  const effRare = Boolean(appraisal.rare) && rareAllowed;

  if (category === '灵植' && /种子|幼苗/.test(text)) {
    return {
      category,
      tier,
      quality,
      rare: false,
      unit: 1,
      text,
      baseLow: 0,
      damaged: false,
      wear: 0,
      destroyed: false,
      blockedReason: '灵植种子与幼苗尚未长成，宜先入灵药园栽种',
    };
  }

  if (isGear && wearInfo.destroyed) {
    return {
      category,
      tier,
      quality,
      rare: effRare,
      unit: 1,
      text,
      baseLow: 0,
      damaged: true,
      wear: wearInfo.wear,
      destroyed: true,
      blockedReason: '器物已损毁，难作市价交割',
    };
  }

  const { range, divisor, blockedReason } = officialPriceBand(category, tier, quality, name, it);
  if (blockedReason || !range) {
    return {
      category,
      tier,
      quality,
      rare: effRare,
      unit: 1000000,
      text,
      baseLow: 0,
      damaged: isGear && wearInfo.damaged,
      wear: isGear ? wearInfo.wear : 0,
      destroyed: false,
      blockedReason: blockedReason || '仙道重器因果太重，凡俗商行难承其重',
    };
  }
  const baseLow = interpolateBand(range, ratio, divisor, isGear ? wearInfo.factor : 1);
  return {
    category,
    tier,
    quality,
    rare: effRare,
    unit: range[2] || 1,
    text,
    baseLow,
    damaged: isGear && wearInfo.damaged,
    wear: isGear ? wearInfo.wear : 0,
    destroyed: false,
    blockedReason: '',
  };
}

export function isCombatLocked(stat) {
  if (dangerous(stat)) return true;
  const crisis = String(stat?.世界?.危机程度 || '');
  const status = String(stat?.主角?.状态 || '');
  return /高|危急|极危|致命|生死|大危/.test(crisis) || /濒死|交战|战斗中|走火入魔/.test(status);
}

export function findMarketGuardian(stat) {
  let best = null;
  for (const source of ['道侣', '人物']) {
    const table = stat?.[source] || {};
    for (const [name, person] of Object.entries(table)) {
      if (!person || typeof person !== 'object') continue;
      if (source === '人物' && Object.hasOwn(stat?.道侣 || {}, name)) continue;
      if (companionPresence(stat, name) !== 'active') continue;
      if (source === '人物') {
        const favor = Number(person.好感 ?? person.好感度) || 0;
        if (favor < 80) continue;
      }
      const rank = rankOf(person.境界);
      if (!(rank > 0)) continue;
      if (!best || rank > best.rank) {
        best = { name, realm: String(person.境界 || ''), rank, source };
      }
    }
  }
  return best;
}

export function resolveMarketVenue(state, stat, channel = 'shop') {
  if (isCombatLocked(stat)) {
    return {
      mode: 'combat_locked',
      feePct: 0,
      runnerName: '',
      runnerRealm: '',
      runnerRank: 0,
      label: '正值凶险交锋，无暇分心交割坊市货殖',
    };
  }
  const loc = String(stat?.世界?.当前地点 || '').trim();
  const isDirect = !loc || (!WILD_HAZARD_RE.test(loc) && DIRECT_VENUE_RE.test(loc));
  if (isDirect) {
    return {
      mode: 'direct',
      feePct: 0,
      runnerName: '',
      runnerRealm: '',
      runnerRank: 0,
      label: '身处城坊宗门辖区 · 可当面交割（免转运费）',
    };
  }

  let runner = null;
  for (const hall of ['field', 'alchemy', 'forge', 'pets']) {
    const seat = state?.hallCompanions?.[hall];
    if (!seat?.name) continue;
    if (companionPresence(stat, seat.name) !== 'active') continue;
    const person = stat?.道侣?.[seat.name] || stat?.人物?.[seat.name] || {};
    const rank = rankOf(person.境界);
    if (!runner || rank > runner.rank) {
      runner = { name: seat.name, realm: String(person.境界 || ''), rank };
    }
  }
  if (runner) {
    return {
      mode: 'companion_errand',
      feePct: 0,
      runnerName: runner.name,
      runnerRealm: runner.realm,
      runnerRank: runner.rank,
      label: `身处野外险地 · 托在席伴修「${runner.name}」代赴就近坊市交割（免转运费）`,
    };
  }

  const label =
    channel === 'black'
      ? '身处荒野秘境 · 借黑金阁「鬼面」走私暗网跨域转运（加扣 5% 鬼面转运费）'
      : '身处荒野秘境 · 借万宝行商灵舟飞剑传物转运（加扣 5% 转运费）';
  return {
    mode: 'remote_courier',
    feePct: 5,
    runnerName: '',
    runnerRealm: '',
    runnerRank: 0,
    label,
  };
}

/**
 * 按《道渊》v5.6 词条 15 & 365 判定坊市「怀璧跨阶」对应使用大境界 useRank：
 * 法器=炼气(1)、法宝(含四阶极品法宝)=筑基(2)、古宝=金丹(3)、仿制/下中品通天灵宝=元婴(4)、
 * 上极品通天灵宝=化神(5)、先天灵宝=炼虚(6)、伪仙器=合体/大乘(7)；非器物类直接用 tier。
 */
export function resolveMarketUseRank(category, tier, name, it) {
  if (category !== '器物') return Math.max(0, Number(tier) || 0);
  const headText = [it?.等级, it?.类型, name].join(' ');
  const text = `${headText} ${stripItemTag(it?.描述 || '')}`;
  if (/真仙器|仙器/.test(headText) && !/伪仙器|仙器胚/.test(headText)) return 9;
  if (/伪仙器|仙器胚/.test(headText)) return 7;
  if (/先天灵宝/.test(headText)) return 6;
  if (/通天灵宝|仿制灵宝/.test(headText) || (/通天灵宝/.test(text) && !/可锻|用于炼制/.test(text))) {
    return /上品|极品/.test(headText) && !/仿制/.test(headText) ? 5 : 4;
  }
  if (/古宝/.test(headText) || (/古宝/.test(text) && !/可锻|用于炼制/.test(text))) return 3;
  if (/法宝/.test(headText) || (/法宝/.test(text) && !/可锻|用于炼制/.test(text))) return 2;
  if (/法器/.test(headText) || (/法器/.test(text) && !/可锻|用于炼制/.test(text))) return 1;
  const t = Math.max(1, Number(tier) || 1);
  if (t <= 2) return 1;
  if (t === 3) return 2;
  if (t === 4) return 3;
  if (t === 5) return 4;
  if (t === 6) return 5;
  return Math.min(9, t);
}

function evaluateRisk(heroRank, useRank, guardian) {
  if (!useRank || useRank <= 0) return 'none';
  const effHero = Math.max(1, heroRank || 1);
  const rawDiff = useRank - effHero;
  const crosses = heroRank > 0 && rawDiff >= 2;
  if (!crosses) return 'none';
  if (guardian && (guardian.rank >= useRank || (guardian.rank >= effHero + 2 && guardian.rank >= useRank - 1))) {
    return 'deterred';
  }
  const severe = (heroRank > 0 && rawDiff >= 3) || (effHero <= 1 && useRank >= 4);
  return severe ? 'severe' : 'minor';
}

export function marketView(state, stat) {
  const events = winds(stat?.世界);
  const items = [];
  const hero = stat?.主角 || {};
  const heroRank = rankOf(hero.境界);
  const guardian = findMarketGuardian(stat);
  const venue = resolveMarketVenue(state, stat, 'shop');
  const blackVenue = resolveMarketVenue(state, stat, 'black');
  const combatLocked = venue.mode === 'combat_locked';

  for (const source of ['bag', 'gear']) {
    const stock = (source === 'bag' ? hero.储物袋 : hero.器物) || {};
    for (const [name, it] of Object.entries(stock)) {
      if (skipFromMarket(source, name, it)) continue;
      const qty = source === 'bag' ? Number(it.数量) : 1;
      const cached = getCachedAppraisal(state, source, name, it);
      const info = cached ? buildInfoFromAppraisal(cached, name, it) : identifyLocal(name, it);
      const provenance = cached && VALID_PROVENANCE.has(cached.provenance) ? cached.provenance : localProvenance(name, it);
      const equippedInStory = /已装备|佩戴中|已穿戴/.test(String(it?.状态 || ''));
      const reserved =
        source === 'gear' &&
        state?.pendingOps?.some((o) => o.type === 'temper_artifact' && o.payload?.artifactName === name);

      let blocked = '';
      if (slotted(state, name)) blocked = '殿内设施已占用';
      else if (reserved) blocked = '本轮已有温养安排';
      else if (equippedInStory) blocked = '器物正佩戴使用中，须先卸下';
      else if (provenance === 'unsellable') blocked = '此物关涉命格或主线信物，三道渠道一律禁售';
      else if (info?.blockedReason) blocked = info.blockedReason;
      else if (!info) blocked = '暂难估价，待掌柜语义鉴宝或核对品阶计量';

      const wind = info && events.find((e) => e.matches(info, e.text));
      const useRank = info ? resolveMarketUseRank(info.category, info.tier, name, it) : 0;
      const riskLevel = info ? evaluateRisk(heroRank, useRank, guardian) : 'none';
      const risk = riskLevel === 'minor' || riskLevel === 'severe';

      const shop =
        !blocked &&
        !combatLocked &&
        provenance === 'clean' &&
        info.category !== '破境丹' &&
        riskLevel === 'none' &&
        info.tier <= 5;
      const auction = !blocked && !combatLocked && provenance === 'clean' && Boolean(info?.rare);
      const black =
        !blocked &&
        !combatLocked &&
        (provenance === 'stolen' || (provenance === 'clean' && (riskLevel === 'minor' || riskLevel === 'severe')));
      const blackMode = provenance === 'stolen' ? 'fence' : black ? 'dark_bid' : '';

      const fallbackBlocked =
        !blocked && !combatLocked && !shop && !auction && !black
          ? provenance === 'clean' && riskLevel === 'deterred' && !info?.rare
            ? '此物高阶却未入珍品拍录，常规商铺难接'
            : '当前渠道均暂不可收此物'
          : '';

      items.push({
        source,
        name,
        qty,
        category: info?.category || '其他',
        tier: info?.tier || 0,
        quality: info?.quality || '中品',
        provenance,
        rare: Boolean(info?.rare),
        damaged: Boolean(info?.damaged),
        wear: info?.wear || 0,
        baseLow: info?.baseLow || 0,
        maximumUnitLow: info?.unit || 1,
        changePct: wind?.pct || 0,
        reason: wind ? wind.title + ' · ' + wind.stage : '行市平稳',
        note: cached?.note || '',
        auditSource: cached ? 'ai' : 'local',
        shop,
        auction,
        black,
        blackMode,
        risk,
        riskLevel,
        guardian: riskLevel === 'deterred' ? guardian : null,
        blocked: blocked || fallbackBlocked,
      });
    }
  }

  return {
    events: events.map(({ title, stage, summary }) => ({ title, stage, summary })),
    guardian,
    venue,
    blackVenue,
    combatLocked,
    items,
  };
}

function settleAuction(priceLow, percent, riskLevel) {
  const grossLow = Math.round((priceLow * percent) / 100);
  const feeLow = Math.round((grossLow * 15) / 100);
  const afterCommission = grossLow - feeLow;
  const channelNetLow = riskLevel === 'minor' ? Math.round(afterCommission * 0.85) : afterCommission;
  const markdownLow = afterCommission - channelNetLow;
  return { grossLow, feeLow, markdownLow, channelNetLow };
}

function applyCourier(channelNetLow, venue) {
  if (venue.mode !== 'remote_courier') {
    return { courierFeeLow: 0, incomeLow: channelNetLow };
  }
  const courierFeeLow = Math.max(1, Math.round(channelNetLow * 0.05));
  return { courierFeeLow, incomeLow: channelNetLow - courierFeeLow };
}

export function marketQuote(state, stat, { source, name, qty, channel }) {
  const view = marketView(state, stat);
  requireThat(!view.combatLocked, view.venue.label || '正值凶险交锋，无暇分心交割坊市货殖');
  const item = view.items.find((i) => i.source === source && i.name === name);
  requireThat(
    item && (channel === 'shop' || channel === 'auction' || channel === 'black') && item[channel],
    item?.blocked || '此物不可通过所选渠道出售',
  );
  requireThat(Number.isSafeInteger(+qty) && +qty >= 1 && +qty <= item.qty, '库存不足或数量无效');

  const venue = resolveMarketVenue(state, stat, channel);
  const exact = (item.baseLow * qty * (100 + item.changePct)) / 100;
  const priceLow = Math.round(exact);
  requireThat(Number.isSafeInteger(priceLow * 260), '该笔金额超出精确计价范围，请分批交割');

  let lowMin = 0;
  let lowMax = 0;
  let feePct = 0;

  if (channel === 'shop') {
    const net = Math.round(exact * 0.6);
    const after = applyCourier(net, venue);
    lowMin = after.incomeLow;
    lowMax = after.incomeLow;
    feePct = 0;
  } else if (channel === 'auction') {
    const lo = applyCourier(settleAuction(priceLow, 150, item.riskLevel).channelNetLow, venue);
    const hi = applyCourier(settleAuction(priceLow, 260, item.riskLevel).channelNetLow, venue);
    lowMin = lo.incomeLow;
    lowMax = hi.incomeLow;
    feePct = 15;
  } else {
    const [minPct, maxPct] = item.provenance === 'stolen' ? [25, 40] : [80, 110];
    const lo = applyCourier(Math.round((priceLow * minPct) / 100), venue);
    const hi = applyCourier(Math.round((priceLow * maxPct) / 100), venue);
    lowMin = lo.incomeLow;
    lowMax = hi.incomeLow;
    feePct = 0;
  }

  requireThat(lowMin >= 1, '该批扣除费用后不足一枚下品灵石，请增加数量');

  return {
    ...item,
    qty: +qty,
    channel,
    venueMode: venue.mode,
    venueLabel: venue.label,
    runnerName: venue.runnerName,
    courierFeePct: venue.feePct,
    priceLow,
    lowMin,
    lowMax,
    feePct,
  };
}

export function makeSale(state, stat, options) {
  const q = marketQuote(state, stat, options);
  const { source, name, qty, channel, risk, riskLevel, maximumUnitLow, guardian } = q;
  const venue = resolveMarketVenue(state, stat, channel);
  const seedKey = turnKey(state, stat) + '|' + source + '|' + name + (channel === 'black' ? '|black' : '');

  let percent = 60;
  let grossLow = 0;
  let feeLow = 0;
  let markdownLow = 0;
  let channelNetLow = 0;

  if (channel === 'shop') {
    percent = 60;
    const exact = (q.baseLow * qty * (100 + q.changePct)) / 100;
    grossLow = Math.round(exact * 0.6);
    feeLow = 0;
    channelNetLow = grossLow;
  } else if (channel === 'auction') {
    percent = 150 + Math.floor(draw(seedKey) * 111);
    const res = settleAuction(q.priceLow, percent, riskLevel);
    grossLow = res.grossLow;
    feeLow = res.feeLow;
    markdownLow = res.markdownLow;
    channelNetLow = res.channelNetLow;
  } else {
    const isFence = q.provenance === 'stolen';
    percent = isFence ? 25 + Math.floor(draw(seedKey) * 16) : 80 + Math.floor(draw(seedKey) * 31);
    grossLow = Math.round((q.priceLow * percent) / 100);
    feeLow = 0;
    channelNetLow = grossLow;
  }

  const { courierFeeLow, incomeLow } = applyCourier(channelNetLow, venue);
  const channelTitle =
    channel === 'shop'
      ? '商铺现结'
      : channel === 'auction'
        ? '万宝楼寄拍'
        : q.provenance === 'stolen'
          ? '黑金阁销赃'
          : '黑金阁暗标';
  const label = `${channelTitle} · ${name} ×${qty}`;

  const world = stat?.世界 || {};
  const titles = new Set(winds(world).map((e) => e.title));
  const quoteWorld = {
    当前时间: world.当前时间,
    当前地点: world.当前地点,
    危机程度: world.危机程度,
    动向: Object.fromEntries(Object.entries(world.动向 || {}).filter(([title]) => titles.has(title))),
  };

  // 构建贴合渠道、环境与风险的叙事指令
  const narrativeParts = [];
  if (venue.mode === 'companion_errand') {
    narrativeParts.push(
      `道主身在野外不便现身城坊，遂取出「${name}」托付在席伴修${venue.runnerName}抽空往返就近坊市代赴${channelTitle}交割携回灵石，严禁写成道主从野外瞬移回城。`,
    );
  } else if (venue.mode === 'remote_courier') {
    narrativeParts.push(
      channel === 'black'
        ? `道主身处荒野秘境，借黑金阁「鬼面」走私暗网跨域接引暗中转运交割「${name}」（已扣鬼面转运费），严禁让道主从秘境凭空瞬移至街市。`
        : `道主身处荒野秘境，以飞剑传讯联系万宝行商灵舟跨域转运交割「${name}」（已扣转运费），严禁让道主从秘境凭空瞬移至街市。`,
    );
  } else if (channel === 'shop') {
    narrativeParts.push(`简述坊市正道商铺平稳交割「${name}」，银货两讫。`);
  } else if (channel === 'auction') {
    narrativeParts.push(`演绎万宝楼竞价落槌、扣佣结清「${name}」。`);
  } else if (q.provenance === 'stolen') {
    narrativeParts.push(`演绎道主佩戴蔽目面具踏入黑金阁金面暗桩，隔幕低价销赃「${name}」并隐秘交割。`);
  } else {
    narrativeParts.push(`演绎道主佩戴蔽目面具走黑金阁金面暗桩匿名暗标交割「${name}」，隐匿身份悄然脱手，不惹外界盯梢。`);
  }

  if (riskLevel === 'deterred' && guardian) {
    narrativeParts.push(
      `${guardian.name}（${guardian.realm}）在侧坐镇，隐而不发的高阶威压令掌柜与暗处窥伺者神色凛然，恭谨依规足额交割，宵小莫敢窥伺。`,
    );
  } else if (channel === 'auction' && riskLevel === 'minor') {
    narrativeParts.push(
      '怀璧小跨阶，掌柜看破底细借机试探压价，暗中亦有陌生神识悄然标记，勿另改锁价或凭空扣物。',
    );
  } else if (channel === 'auction' && riskLevel === 'severe') {
    narrativeParts.push(
      '【强制出楼截杀危机】道主孤身巨幅跨阶拍出重宝，依词条二七三万宝楼内守规银货两讫结清灵石，但刚踏出万宝楼禁制范围即遭暗中盯梢的高阶贪婪劫修或老怪尾随拦路截杀，立即展开生死围堵剧情（禁止轻描淡写略过），按主角真实遁术、护身器物或底牌判定脱身及代价。',
    );
  } else if (channel === 'black' && q.provenance === 'stolen' && risk) {
    narrativeParts.push('此乃高阶带血黑货，金面暗桩隔幕试探虚实、话里藏刀敲打，渲染黑市压迫感后依约现结。');
  }

  const detailParts = [
    channel === 'black' ? '依词条366与黑金阁暗市规则。' : '依词条366。',
    `${label}，${q.reason}，成交折下品${grossLow}`,
  ];
  if (feeLow > 0) detailParts.push(`万宝楼佣金${feeLow}`);
  if (markdownLow > 0) detailParts.push(`跨阶压价折让${markdownLow}`);
  if (courierFeeLow > 0) detailParts.push(`跨域转运费${courierFeeLow}`);
  detailParts.push(`净收${incomeLow}。原物及灵石由仙庄统一交割，勿在变量中重复增删。`);
  if (channel === 'auction' && riskLevel === 'severe') {
    detailParts.push('触发巨幅跨阶出楼截杀：务必在 <JSONPatch> 中将 /世界/危机程度 拉升为 "高"。');
  }

  return order('market_sale', label, {
    ...q,
    grossLow,
    feeLow,
    markdownLow,
    courierFeeLow,
    incomeLow,
    percent,
    maximumUnitLow,
    quoteWorld,
    quoteTurn: state.eventState?.turn || 0,
    ambushCrisis: channel === 'auction' && riskLevel === 'severe',
    items: [{ source, name, qty }],
    narrative: narrativeParts.join(''),
    details: detailParts.join('，'),
  });
}

/* ==================== <ManorMarket> 语义鉴宝与无痕百艺建档 ==================== */

function selectedMarketText(message) {
  if (typeof message === 'string') return message;
  if (!message || message.is_user || message.is_system) return '';
  const selected = message.swipes?.[message.swipe_id ?? 0];
  if (typeof selected === 'string' && selected.trim()) {
    if (!/<\/manor-?market\s*>/i.test(selected) && message.mes?.startsWith(selected)) return message.mes;
    return selected;
  }
  return String(message.mes || '');
}

function unescapeXml(s) {
  return String(s || '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseItemAttributes(attrText) {
  const obj = {};
  for (const m of String(attrText || '').matchAll(/([a-zA-Z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    obj[m[1]] = unescapeXml(m[2] ?? m[3] ?? '');
  }
  return obj;
}

function normalizeParsedMarketItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const scope = String(raw.scope || '').trim().toLowerCase();
  const name = String(raw.name || '').trim();
  if (!VALID_SCOPES.has(scope) || !name) return null;
  const category = VALID_CATEGORIES.has(String(raw.category || '').trim())
    ? String(raw.category).trim()
    : scope === 'gongfa'
      ? '功法'
      : '奇物';
  const tier = clamp(Math.round(Number(raw.tier) || 1), 1, 9);
  const quality = VALID_QUALITIES.includes(String(raw.quality || '').trim()) ? String(raw.quality).trim() : '中品';
  const provRaw = String(raw.provenance || 'clean').trim().toLowerCase();
  const provenance = VALID_PROVENANCE.has(provRaw) ? provRaw : 'clean';
  const rare = raw.rare === true || raw.rare === 1 || String(raw.rare || '').trim() === '1' || String(raw.rare || '').trim().toLowerCase() === 'true';
  const ratioNum = Number(raw.ratio);
  const ratio = Number.isFinite(ratioNum) ? clamp(ratioNum, 0.05, 0.98) : 0.5;
  const manorRole = normalizeManorRole(raw.manorRole ?? raw.role ?? 'none');
  const rawFacTier = Number(raw.facilityTier ?? raw.facTier ?? 0);
  const facilityTier = Number.isFinite(rawFacTier) && rawFacTier >= 1 && rawFacTier <= 9 ? Math.round(rawFacTier) : 0;
  const note = normalizeMarketNote(String(raw.note || ''));
  return {
    scope,
    name,
    category,
    tier,
    ...(facilityTier ? { facilityTier } : {}),
    quality,
    provenance,
    rare,
    ratio,
    manorRole,
    note,
  };
}

export function parseManorMarketFromMessage(message) {
  const text = selectedMarketText(message);
  if (!text) return [];
  const envelopes = [...text.matchAll(/<UpdateVariable\s*>([\s\S]*?)<\/UpdateVariable\s*>/gi)];
  const body = envelopes.length ? envelopes.at(-1)[1] : text;
  const out = new Map();

  for (const m of body.matchAll(/<manor-?market\s*>([\s\S]*?)<\/manor-?market\s*>/gi)) {
    const inner = m[1].trim();
    let matchedXml = false;
    for (const im of inner.matchAll(/<Item\b([^>]*?)(?:\/>|>(?:[\s\S]*?)<\/Item\s*>)/gi)) {
      matchedXml = true;
      const parsed = normalizeParsedMarketItem(parseItemAttributes(im[1]));
      if (parsed) out.set(`${parsed.scope}:${parsed.name}`, parsed);
    }
    if (!matchedXml && /^[\[{]/.test(inner.replace(/^\x60{3}(?:json)?\s*/i, ''))) {
      try {
        const rawJson = inner
          .replace(/^\x60{3}(?:json)?\s*/i, '')
          .replace(/\s*\x60{3}$/, '')
          .replace(/"(?:\\.|[^"\\])*"|,\s*(?=[}\]])/gs, (tk) => (tk[0] === ',' ? '' : tk));
        const parsedJson = JSON.parse(rawJson);
        const list = Array.isArray(parsedJson)
          ? parsedJson
          : Array.isArray(parsedJson?.items)
            ? parsedJson.items
            : [];
        for (const row of list) {
          const parsed = normalizeParsedMarketItem(row);
          if (parsed) out.set(`${parsed.scope}:${parsed.name}`, parsed);
        }
      } catch {}
    }
  }
  return [...out.values()];
}

export function collectPendingMarketAuditBatch(state, stat, maxBatch = MAX_MARKET_AUDIT_BATCH) {
  const hero = stat?.主角 || {};
  const appraisals = state?.marketAppraisals || {};
  const attempts = state?.marketAuditAttempts || {};
  const candidates = [];

  const scan = (scope, table, priorityBase) => {
    if (!table || typeof table !== 'object') return;
    for (const [name, it] of Object.entries(table)) {
      if (scope !== 'gongfa' && skipFromMarket(scope, name, it)) continue;
      if (scope === 'gongfa' && (!it || typeof it !== 'object')) continue;
      const key = `${scope}:${name}`;
      const sig = marketSignature(scope, it);
      const cached = appraisals[key];
      if (cached && cached.sig === sig) continue;
      const att = attempts[key];
      if (att && att.sig === sig && (Number(att.count) || 0) >= MAX_MARKET_AUDIT_ATTEMPTS) continue;
      const localUnpriced = scope !== 'gongfa' && !identifyLocal(name, it);
      candidates.push({
        key,
        scope,
        name,
        sig,
        level: String(it.等级 || '').trim(),
        type: String(it.类型 || it.分类 || '').trim(),
        status: String(it.状态 || '').trim(),
        desc: stripItemTag(it.描述 || '').replace(/\s+/g, ' ').trim().slice(0, 96),
        priority: priorityBase + (localUnpriced ? 20 : 0),
      });
    }
  };

  scan('gear', hero.器物, 30);
  scan('bag', hero.储物袋, 20);
  scan('gongfa', hero.功法, 10);

  candidates.sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key, 'zh'));
  return candidates.slice(0, maxBatch);
}

export function buildMarketAuditPrompt(state, stat, batch = null) {
  const list = Array.isArray(batch) ? batch.slice(0, MAX_MARKET_AUDIT_BATCH) : collectPendingMarketAuditBatch(state, stat);
  if (!list.length) return '';
  const heroSect = String(stat?.主角?.宗门 || stat?.主角?.身份 || '').trim();
  const herbKeys = Object.keys(HERB_TAG_TO_KEY)
    .filter((k) => ['仙莲', '灵参', '灵芝', '灵果', '寒霜', '赤炎', '灵茶', '灵草'].includes(k))
    .join('|');
  const facKeys = Object.keys(FACILITY_TAG_TO_SLOT).join('|');
  const lines = list.map((x) => {
    const meta = [x.level, x.type, x.status].filter(Boolean).join(' / ');
    const lore = readItemLoreSnippet(x.name, 180);
    return `- [${x.scope}] ${x.name}${meta ? `（${meta}）` : ''}：${x.desc || '暂无详述'}${lore ? `｜世界书原设定：${lore}` : ''}`;
  });
  return [
    '【迎客亭掌柜鉴宝与百艺建档 · 仅供面板后台】严禁在正文、对白或 <JSONPatch> 中修改原物描述、塞入方括号标签或提及鉴宝协议。',
    heroSect ? `主角所属身份参考：${heroSect}（本门合法配发、自炼或正当所得属 clean；仅杀人夺宝带血赃物、未抹烙印他人本命、邪祭违禁判 stolen；主角已绑定本命或主线关键任务信物判 unsellable）。` : '来路判别：清白自得/本门合法配发/无主遗藏判 clean；杀人夺宝带血赃物/他人本命/邪祭违禁判 stolen；主角已绑定本命或主线关键任务信物判 unsellable。',
    '逐件评定属性：category（破境丹|丹药|灵植|妖材|矿材|器物|符阵|功法|奇物）、tier（1~9，法器1~2/法宝3/极品法宝与古宝4/仿制通天灵宝5/正品通天灵宝与先天灵宝6/极品先天灵宝与伪仙器7）、quality（下品|中品|上品|极品）、provenance（clean|stolen|unsellable）、rare（0或1，能否入万宝楼寄拍）、ratio（0.05~0.98，同阶成色位置）、manorRole、可选 facilityTier（1~9，若世界书原设定显示为封印顶级异宝可高于表面等级）、note（15~28字古风掌柜批语，禁阿拉伯数字/百分比/正负号，连字符改用·）。',
    `manorRole 仅限：none；可栽种灵植填 herb:${herbKeys}；可装入仙庄大殿的设施填 facility:${facKeys}（兼通多殿的异宝支持逗号分隔多槽，如 facility:丹炉,熔炉）；仅限专精种田/炼丹/炼器/御兽/洞天温养的功法填 gongfa:灵植|炼丹|炼器|御兽|洞天（普通战斗/身法/兵器/令牌/成丹一律填 none）。`,
    ...lines,
    '仅在回复最末 <UpdateVariable> 内、紧随 </JSONPatch> 之后（与其他仙庄归档标签并列）输出闭合 <ManorMarket>：',
    '<ManorMarket>',
    '<Item scope="bag" name="示例灵材" category="矿材" tier="5" quality="上品" provenance="clean" rare="1" ratio="0.78" manorRole="facility:丹火" note="地肺阴火凝结千载之精髓，灵韵醇烈，堪入万宝雅拍" />',
    '</ManorMarket>',
  ].join('\n');
}

export function recordMarketAppraisals(state, stat, message, attemptedBatch = []) {
  const incoming = parseManorMarketFromMessage(message);
  state.marketAppraisals ||= {};
  state.marketAuditAttempts ||= {};
  let changed = false;
  const hero = stat?.主角 || {};
  const stockByScope = {
    bag: hero.储物袋 || {},
    gear: hero.器物 || {},
    gongfa: hero.功法 || {},
  };

  const hitKeys = new Set();
  for (const row of incoming) {
    const stock = stockByScope[row.scope];
    const obj = stock?.[row.name];
    if (!obj || typeof obj !== 'object') continue;
    const key = `${row.scope}:${row.name}`;
    const sig = marketSignature(row.scope, obj);
    hitKeys.add(key);
    const prev = state.marketAppraisals[key];
    const nextEntry = {
      sig,
      category: row.category,
      tier: row.tier,
      ...(row.facilityTier ? { facilityTier: row.facilityTier } : {}),
      quality: row.quality,
      provenance: row.provenance,
      rare: Boolean(row.rare),
      ratio: row.ratio,
      manorRole: row.manorRole,
      note: row.note || (prev?.sig === sig ? prev.note || '' : ''),
      ts: Date.now(),
    };
    const same =
      prev &&
      prev.sig === nextEntry.sig &&
      prev.category === nextEntry.category &&
      prev.tier === nextEntry.tier &&
      (prev.facilityTier || 0) === (nextEntry.facilityTier || 0) &&
      prev.quality === nextEntry.quality &&
      prev.provenance === nextEntry.provenance &&
      prev.rare === nextEntry.rare &&
      prev.ratio === nextEntry.ratio &&
      prev.manorRole === nextEntry.manorRole &&
      prev.note === nextEntry.note;
    if (!same || state.marketAuditAttempts[key]) {
      state.marketAppraisals[key] = same ? prev : nextEntry;
      delete state.marketAuditAttempts[key];
      changed = true;
    }
  }

  for (const item of attemptedBatch || []) {
    const key = item?.key || `${item?.scope}:${item?.name}`;
    if (!key || hitKeys.has(key)) continue;
    const prev = state.marketAuditAttempts[key];
    const count =
      prev && prev.sig === item.sig
        ? Math.min(MAX_MARKET_AUDIT_ATTEMPTS, (Number(prev.count) || 0) + 1)
        : 1;
    if (!prev || prev.sig !== item.sig || prev.count !== count) {
      state.marketAuditAttempts[key] = { sig: item.sig, count };
      changed = true;
    }
  }

  return changed;
}
