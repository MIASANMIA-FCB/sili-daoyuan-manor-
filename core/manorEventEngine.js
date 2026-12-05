import { bagItem, draw, order, people, present, rankOf, requireThat, turnKey, usableBag } from './featureCommon.js';
import { stripCompanionTag } from './companionLoreReader.js';
import { seated } from './hallCompanionEngine.js';
import { showToast } from './stHostAdapter.js';

export const EVENT_COSTS = ['free', 'stones_small', 'stones_mid', 'bag_tea', 'bag_pill', 'bag_food', 'bag_herb'];
export const DAILY_EVENT_EFFECTS = [
  'none',
  'plot_boost',
  'plot_mutate',
  'next_alchemy_fire',
  'next_forge_fire',
  'craft_alchemy_exp',
  'craft_forge_exp',
  'artifact_repair',
  'hero_spirit_calm',
  'bond_companion',
  'bond_pet',
];
export const MAJOR_EVENT_EFFECTS = [...DAILY_EVENT_EFFECTS, 'major_clue'];

export function emptyEvents() {
  return {
    activeEvent: null,
    pendingCommission: null,
    notifiedEventId: '',
    turn: 0,
    handled: 0,
    last: '',
    lastMajorTurn: -99,
    fire: null,
    dew: null,
    dewBonus: 0,
    rain: null,
    riskUntil: 0,
  };
}

const notifiedEventIds = new Set();

export function resetNotifiedEventIds() {
  notifiedEventIds.clear();
}

export function notifyNewEventIfNeeded(state) {
  const ev = state?.eventState?.activeEvent;
  if (!ev?.id) return false;
  if (state.eventState.notifiedEventId === ev.id || notifiedEventIds.has(ev.id)) return false;
  state.eventState.notifiedEventId = ev.id;
  notifiedEventIds.add(ev.id);
  if (ev.tier === 'major') {
    showToast(`❖ 紫气天机显现：「${ev.title}」· 机不可失，仅留本轮！`, 'warning');
  } else {
    showToast(`✦ 洞天奇遇：「${ev.title}」（仅留本轮，逾时流散）`, 'info');
  }
  return true;
}

export function shortLoc(stat, fallback = '玄天外域') {
  const raw = String(stat?.世界?.当前地点 || '')
    .replace(/[\[【（(][\s\S]*$/u, '')
    .replace(/[，。；,;][\s\S]*$/u, '')
    .trim();
  if (!raw) return fallback;
  const segs = raw
    .split(/[·・\/／\s]+/u)
    .map((x) => x.trim())
    .filter(Boolean);
  if (!segs.length) return fallback;
  // 去掉末尾明显属于环境长句描写的片段（保留完整地名）
  while (segs.length > 1 && Array.from(segs.at(-1)).length > 16) segs.pop();
  const last = segs.at(-1);
  if (segs.length >= 2) {
    const pair = `${segs[segs.length - 2]}·${last}`;
    if (Array.from(pair).length <= 14) return pair;
  }
  return last || fallback;
}

const skip = { id: 'skip', label: '暂且略过', hint: '合起玉笺，下一轮结算后重新计时。' };
const pick = (xs, seed) => xs[Math.floor(draw(seed) * xs.length)];
const allPlanted = (s) => (s.plots || []).slice(0, s.unlockedCount).filter((p) => p.herb);
const plants = (s) => allPlanted(s).filter((p) => p.herb.tier >= 4 || p.herb.mutated);
const young = (p) => p.herb && p.herb.stage < p.herb.maxStage;
const pets = (s, d) => (s.stationedPets || []).filter((n) => present(d?.灵宠?.[n]));

const food = /灵食|兽粮|宠粮|兽食|饲灵|灵果/;
const tea = /灵茶|悟道茶|凝神茶|茶/;
const pill = /回灵丹|回气丹|补气丹|疗伤丹|辟谷丹|养气丹|凝神丹|护脉丹/;
const herbRe = /灵草|灵药|药草|主药|辅药|灵参|黄精|雪莲|青莲|血精草|天青花|凝露草|灵芝|仙莲|灵植/;
const forbiddenBagRe =
  /丹方|残渣|种子|废丹|筑基丹|凝金丹|化婴丹|相生神游丹|虚合破元丹|天罡合体丹|虚灵丹|渡劫仙丹|飞升丹/;

const supply = (s, d, re) =>
  usableBag(s, d).find(([n, it]) => re.test(n + ' ' + (it.描述 || '')) && !forbiddenBagRe.test(n))?.[0] || '';
const needs = {
  food,
  tea,
  pill,
  herb: herbRe,
  bag_food: food,
  bag_tea: tea,
  bag_pill: pill,
  bag_herb: herbRe,
};
const costNeedLabel = {
  bag_tea: '一份灵茶',
  bag_pill: '一份日常丹药',
  bag_food: '一份灵食或灵果',
  bag_herb: '一份普通灵草',
};

const choice = (id, label, hint, extra = {}) => ({ id, label, hint, ...extra });

function totalStonesLow(stat) {
  const b = stat?.主角?.储物袋 || {};
  return (
    Math.max(0, Number(b.下品灵石?.数量) || 0) +
    Math.max(0, Number(b.中品灵石?.数量) || 0) * 100 +
    Math.max(0, Number(b.上品灵石?.数量) || 0) * 10000 +
    Math.max(0, Number(b.极品灵石?.数量) || 0) * 1000000
  );
}

export function stonesCostByRank(rank, kind) {
  if (kind === 'stones_small') {
    return rank <= 1 ? 10 : rank === 2 ? 50 : rank === 3 ? 200 : rank === 4 ? 800 : 3000;
  }
  if (kind === 'stones_mid') {
    return rank <= 1 ? 25 : rank === 2 ? 100 : rank === 3 ? 500 : rank === 4 ? 2000 : 8000;
  }
  return 0;
}

function formatLowCost(low) {
  if (!low) return '无消耗';
  if (low >= 100 && low % 100 === 0) return low / 100 + ' 中品灵石';
  return low + ' 下品灵石';
}

function manorResonanceLv(state) {
  const b = state?.buildings || {};
  return Math.max(1, Math.min(5, Math.min(b.field || 1, b.alchemy || 1, b.forge || 1, b.pets || 1)));
}

function isUnsafeForEvent(stat) {
  return (
    /高|危急|极危|致命|生死|大危|紧急|强制/.test(String(stat?.世界?.危机程度 || '')) ||
    /濒死|交战|战斗中|走火入魔|强制剧情/.test(String(stat?.主角?.状态 || ''))
  );
}

function hasOrdinaryFarmingFortune(stat) {
  const f = stat?.主角?.气运 || {};
  const gold = f['真·种田流'] && !/压制/.test(String(f['真·种田流']?.压制状态 || ''));
  const ord = f['种田流'] && !/压制/.test(String(f['种田流']?.压制状态 || ''));
  return Boolean(ord && !gold);
}

// Pure trigger & hard-coded two-tier rarity planner (88% daily vs 12%/15% major + 20-turn major lock).
// v1.9.1：全部奇遇仅留本轮、逾时自动流散——若玩家本轮未点选 event_choice，视同旧笺将流散，不阻塞本轮正常 Roll！
export function planEventCommission(state, stat, options = {}) {
  if (options.opened === false) return null;
  const e = { ...emptyEvents(), ...(state?.eventState || {}) };
  if (isUnsafeForEvent(stat)) return null;
  const ops = options.ops ?? state?.pendingOps ?? [];
  if (ops.some((o) => o.type === 'event_choice')) return null;
  const exposure = ops.some(
    (o) => o.type === 'market_sale' && o.payload?.risk && (!o.payload?.channel || o.payload?.channel === 'auction'),
  );
  if (exposure) return null;

  const nextTurn = Number.isInteger(options.turnOverride) ? options.turnOverride : (e.turn || 0) + 1;
  const ordinary = Boolean(options.ordinary ?? hasOrdinaryFarmingFortune(stat));
  const risk = nextTurn <= (e.riskUntil || 0);

  // Explicit commission pre-booked by preview or deterministic caller (still guarded by safety & activeEvent).
  if (e.pendingCommission && typeof e.pendingCommission === 'object') {
    const pre = e.pendingCommission;
    const requestedMajor = pre.tier === 'major';
    const majorAllowed =
      requestedMajor &&
      (pre.forceMajor ||
        (nextTurn >= 6 &&
          nextTurn - (e.lastMajorTurn ?? -99) >= 20 &&
          Object.keys(stat?.机遇 || {}).length < 16));
    const tier = majorAllowed ? 'major' : 'daily';
    return {
      id: pre.id || `ev_${nextTurn}_${tier}`,
      turn: nextTurn,
      tier,
      seed: pre.seed || JSON.stringify([stat?.主角?.姓名, nextTurn, stat?.世界?.当前时间]) + '|ev_v180',
      ordinary,
      risk,
      prebooked: true,
    };
  }

  const ready = e.handled === 0 ? nextTurn >= 3 : nextTurn - e.handled >= 5;
  if (!ready) return null;

  const seed = JSON.stringify([stat?.主角?.姓名, nextTurn, stat?.世界?.当前时间]) + '|ev_v180';
  const triggerChance = ordinary || risk ? 0.32 : 0.25;
  if (draw(seed + '|roll') >= triggerChance) return null;

  const manorLv = manorResonanceLv(state);
  const majorChance = manorLv >= 4 ? 0.15 : 0.12;
  const questCount = Object.keys(stat?.机遇 || {}).length;
  const majorAllowed =
    nextTurn >= 6 &&
    nextTurn - (e.lastMajorTurn ?? -99) >= 20 &&
    questCount < 16 &&
    draw(seed + '|major') < majorChance;
  const tier = majorAllowed ? 'major' : 'daily';
  return {
    id: `ev_${nextTurn}_${tier}`,
    turn: nextTurn,
    tier,
    seed,
    ordinary,
    risk,
  };
}

// Text sanitizer shared for <ManorEvent> parsing.
const CN_DIGITS = '零一二三四五六七八九';
const EVENT_STAT_LEAK_RE =
  /[<>%％]|[+＋−×÷=]\s*[0-9０-９]|(?:^|[^a-zA-Z])[+-][0-9０-９]|[0-9０-９]\s*[/／]\s*[0-9０-９]|[0-9０-９]{3,}\s*(?:灵石|修为|道心|灵力|生命|好感|亲密|熟练度|成功率)|(?:好感度?|亲密度?|成功率|熟练度|损耗度|修为|道心|灵力|生命|精血|神识|等级|DC|Lv\.?|HP|MP)\s*[:：]?\s*[0-9０-９]/iu;

function twoDigitToCn(num) {
  if (num < 10) return CN_DIGITS[num];
  const tens = Math.floor(num / 10);
  const ones = num % 10;
  return (tens === 1 ? '十' : CN_DIGITS[tens] + '十') + (ones ? CN_DIGITS[ones] : '');
}

function polishEventText(raw, minLen, maxLen) {
  if (typeof raw !== 'string') return '';
  const cleaned = stripCompanionTag(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned || EVENT_STAT_LEAK_RE.test(cleaned)) return '';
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
    });
  if (/[<>%％]/.test(converted) || /\d{3,}/.test(converted)) return '';
  const chars = Array.from(converted);
  if (chars.length < minLen) return '';
  return chars.length > maxLen ? chars.slice(0, maxLen).join('') : converted;
}

export function ensureMinQuote(quote, fallback = '') {
  let q = stripCompanionTag(String(quote || '')).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  const extra = stripCompanionTag(String(fallback || '')).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  if (Array.from(q).length < 30 && extra && !q.includes(extra)) {
    q = q ? extra + ' ' + q : extra;
  }
  if (Array.from(q).length < 30) {
    q = (q ? q + ' ' : '') + '此番洞天紫气牵引天机，福祸相倚，仍须道主择机亲赴险地以证因果。';
  }
  return q;
}

function selectedEventText(message) {
  if (typeof message === 'string') return message;
  if (!message || message.is_user || message.is_system) return '';
  const selected = message.swipes?.[message.swipe_id ?? 0];
  if (typeof selected === 'string' && selected.trim()) {
    if (!/<\/manor-?event\s*>/i.test(selected) && message.mes?.startsWith(selected)) return message.mes;
    return selected;
  }
  return String(message.mes || '');
}

function parseJsonBlock(text) {
  const raw = String(text || '')
    .trim()
    .replace(/^\x60{3}(?:json)?\s*/i, '')
    .replace(/\s*\x60{3}$/, '');
  const cleaned = raw.replace(/"(?:\\.|[^"\\])*"|,\s*(?=[}\]])/gs, (token) =>
    token[0] === ',' ? '' : token,
  );
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

export function buildEventCommissionPrompt(state, stat, commission) {
  if (!commission) return '';
  const isMajor = commission.tier === 'major';
  const loc = shortLoc(stat, '玄天界');
  const trends = Object.entries(stat?.世界?.动向 || {})
    .slice(0, 2)
    .map(([k, v]) => `${k}(${v?.阶段 || '进行中'})`)
    .join('、');
  const planted = allPlanted(state)
    .slice(0, 3)
    .map((p) => `${p.name}:${p.herb.name}(${p.herb.stage >= p.herb.maxStage ? '已熟' : '生长中'})`)
    .join('、');
  const petList = pets(state, stat).slice(0, 3).join('、');
  const seats = ['field', 'alchemy', 'forge', 'pets']
    .map((h) => seated(state, stat, h))
    .filter((r) => r && r.presence === 'active')
    .map((r) => `${r.name}(${r.specialty}/${r.temperament})`)
    .join('、');
  const bagAvail = [
    ['bag_tea', supply(state, stat, tea)],
    ['bag_pill', supply(state, stat, pill)],
    ['bag_food', supply(state, stat, food)],
    ['bag_herb', supply(state, stat, herbRe)],
  ]
    .filter(([, name]) => name)
    .map(([code, name]) => `${code}(${name})`)
    .join('、');
  const heroRank = rankOf(stat?.主角?.境界);
  const ctxLines = [
    `外界：${loc}${trends ? '，动向：' + trends : ''}${commission.ordinary || commission.risk ? '，怀璧/窥探余波' : ''}`,
    planted ? `灵田：${planted}` : '',
    petList ? `驻宠：${petList}` : '',
    seats ? `在席伴修：${seats}` : '',
    `可用耗材：${bagAvail || '仅建议用 free 或少量灵石'}（境界参考：${stat?.主角?.境界 || '未知'}，small=${stonesCostByRank(heroRank, 'stones_small')}下品/mid=${stonesCostByRank(heroRank, 'stones_mid')}下品）`,
  ]
    .filter(Boolean)
    .join('；')
    .slice(0, 260);

  const validCosts = EVENT_COSTS.join('|');
  const validEffects = (isMajor ? MAJOR_EVENT_EFFECTS : DAILY_EVENT_EFFECTS).join('|');
  const tierInstruction = isMajor
    ? '本封为稀有【❖ 紫气天机笺（大机缘档）】！请结合外界主线与庄内实况，创作一桩高格调重磅异象（如古阵残碑共鸣、前古丹器残卷显迹、异种灵脉牵引秘境暗门），给出 2～3 个抉择：至少 1 个进取抉择使用 "effect":"major_clue"（搭配合理消耗如 stones_mid 或可用 bag_*，严禁直接赐予神装，须完整填写 clue 与 quest:{title,difficulty,goal,reward,quote(≥30字古风引言)}），且至少 1 个稳妥保守抉择使用 "cost":"free" 配日常安全收益。'
    : '本封为【✦ 洞天奇遇笺（日常造化档）】！请围绕外界余韵映照洞天、伴修与灵宠趣事、灵田丹器异象自由创作 1 封生动小奇遇（2～3 个抉择，至少 1 个 "cost":"free"）。严禁输出 major_clue 或 quest，绝不乱抛外界支线任务抢戏！';

  const example = isMajor
    ? {
        title: '古丹残碑映紫霞',
        text: '三十至一百二十字古风情境描写，严禁出现百分比或面板加减数字。',
        choices: [
          {
            id: 'c1',
            label: '耗石推演阵纹',
            cost: 'stones_mid',
            effect: 'major_clue',
            target: '',
            clue: '阵纹显露一处前古药庐秘境坐标与寒煞禁制征兆。',
            quest: {
              title: '寒潭古丹庐遗迹',
              difficulty: '困难',
              goal: '循洞天紫气指引查明寒潭禁制虚实并破阵探秘',
              reward: '前古残缺丹方与异种寒莲线索',
              quote: '玄天洞天内残碑突现紫气共鸣，隐约映出千里外寒潭深处的前古丹庐门户，阵纹森严杀机暗藏，须择机备妥丹药亲往一探。',
            },
          },
          { id: 'c2', label: '敛息静参残意', cost: 'free', effect: 'hero_spirit_calm', target: '' },
        ],
      }
    : {
        title: '灵露映霞小趣',
        text: '三十至一百二十字古风情境描写，严禁出现百分比或面板加减数字。',
        choices: [
          { id: 'c1', label: '引气润泽灵田', cost: 'free', effect: 'plot_boost', target: '' },
          { id: 'c2', label: '烹茶静悟丹意', cost: 'bag_tea', effect: 'craft_alchemy_exp', target: '' },
        ],
      };

  return [
    '【活态洞天奇遇约稿 · 仅供面板】正文、对白及心声严禁提及约稿、按钮或枚举码；所有数值结算由仙庄完成，文案严禁含阿拉伯数字面板值、百分比或正负加减号。',
    '实况快照：' + ctxLines,
    tierInstruction,
    `合法 cost：${validCosts}；合法 effect：${validEffects}。`,
    '仅在回复最末的 <UpdateVariable> 内，紧随 </JSONPatch> 之后、</UpdateVariable> 之前（与 <ManorWhisper>/<ManorProfile> 并列），输出一行合法 JSON：',
    '<ManorEvent>' + JSON.stringify(example) + '</ManorEvent>',
  ].join('\n');
}

function uniqueQuestTitle(rawTitle, stat) {
  const existing = stat?.机遇 || {};
  let title = rawTitle;
  if (!Object.hasOwn(existing, title)) return title;
  for (const suffix of ['·新踪', '·秘闻', '·再现', '·异兆']) {
    const candidate = (title + suffix).slice(0, 20);
    if (!Object.hasOwn(existing, candidate)) return candidate;
  }
  return title.slice(0, 17) + '·余卷';
}

export function parseManorEventFromMessage(message, state, stat, commission) {
  const text = selectedEventText(message);
  if (!text) return null;
  const envelopes = [...text.matchAll(/<UpdateVariable\s*>([\s\S]*?)<\/UpdateVariable\s*>/gi)];
  const body = envelopes.length ? envelopes.at(-1)[1] : text;
  const matches = [...body.matchAll(/<manor-?event\s*>([\s\S]*?)<\/manor-?event\s*>/gi)];
  if (!matches.length) return null;

  const isMajor = commission?.tier === 'major';
  const tier = isMajor ? 'major' : 'daily';

  for (const m of matches.reverse()) {
    const obj = parseJsonBlock(m[1]);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
    const title = polishEventText(obj.title, 2, 18);
    const story = polishEventText(obj.text, 15, 160);
    if (!title || !story || !Array.isArray(obj.choices)) continue;

    const validChoices = [];
    const usedIds = new Set(['skip']);
    for (let i = 0; i < obj.choices.length && validChoices.length < 3; i++) {
      const rawC = obj.choices[i];
      if (!rawC || typeof rawC !== 'object') continue;
      const label = polishEventText(rawC.label, 2, 12);
      if (!label) continue;
      let cid = String(rawC.id || `c${i + 1}`)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '');
      if (!cid || usedIds.has(cid)) cid = `c${i + 1}`;
      usedIds.add(cid);

      const cost = EVENT_COSTS.includes(rawC.cost) ? rawC.cost : 'free';
      let effect = MAJOR_EVENT_EFFECTS.includes(rawC.effect) ? rawC.effect : 'none';
      const target = polishEventText(String(rawC.target || ''), 1, 24);
      const clue = rawC.clue ? polishEventText(String(rawC.clue), 2, 120) : '';
      let quest = null;

      // Hard code gate: daily tier NEVER allows major_clue or quest!
      if (!isMajor && effect === 'major_clue') {
        effect = 'hero_spirit_calm';
      }

      if (effect === 'major_clue') {
        const rq = rawC.quest && typeof rawC.quest === 'object' ? rawC.quest : {};
        const qTitle = polishEventText(rq.title || title, 2, 20) || title;
        const allowedDiff = ['普通', '困难', '极危', '九死一生'];
        const diff = allowedDiff.includes(rq.difficulty) ? rq.difficulty : '困难';
        const goal = polishEventText(rq.goal || clue || '循紫气指引探查险地虚实', 4, 80) || '循洞天紫气指引探查险地虚实';
        const reward = polishEventText(rq.reward || '前古丹器残卷与异种灵材线索', 4, 80) || '前古丹器残卷与异种灵材线索';
        const rawQuote = polishEventText(rq.quote || '', 2, 180);
        quest = {
          title: uniqueQuestTitle(qTitle, stat),
          difficulty: diff,
          goal,
          reward,
          quote: ensureMinQuote(rawQuote, story),
        };
      }

      validChoices.push({
        id: cid,
        label,
        cost,
        effect,
        target,
        clue: isMajor || effect !== 'major_clue' ? clue : '',
        ...(quest ? { quest } : {}),
      });
    }

    if (validChoices.length < 2) continue;

    // Anti-deadlock rule: ensure at least one 'free' choice AND at least one currently affordable choice.
    if (!validChoices.some((c) => c.cost === 'free')) {
      const idx = validChoices.findIndex((c) => c.effect !== 'major_clue');
      validChoices[idx >= 0 ? idx : 0].cost = 'free';
    }
    const probeEvent = {
      id: commission?.id || turnKey(state, stat) + '|ai_' + tier,
      type: 'ai_' + tier,
      tier,
      source: 'ai',
      turn: commission?.turn || (state?.eventState?.turn || 0) + 1,
      title,
      text: story,
      choices: validChoices,
    };
    const checked = validChoices.map((c) => resolveDynamicChoice(state, stat, probeEvent, c));
    if (checked.every((c) => c.blocked)) {
      validChoices[0].cost = 'free';
    }

    probeEvent.choices = [...validChoices, { ...skip }];
    return probeEvent;
  }
  return null;
}

// Built-in local fallback templates for major tier (when AI omits or breaks <ManorEvent>).
export function makeMajorFallbackEvent(s, d, commission = null) {
  const key = commission?.id || turnKey(s, d) + '|major_fallback';
  const seed = commission?.seed || key;
  const helper = Object.values(s.hallCompanions || {}).find((p) => people(d).some((w) => w.name === p?.name));
  const loc = shortLoc(d, '玄天外域');
  const variants = [
    {
      title: '古丹残碑映紫霞',
      text: `洞天灵脉骤起紫气，药园深处一角虚影浮现半块前古丹道残碑，似与${loc}某处尘封药庐遥相呼应。`,
      choices: [
        {
          id: 'deduce',
          label: '耗石推演碑纹',
          cost: 'stones_mid',
          effect: 'major_clue',
          target: helper?.name || '',
          clue: `残碑紫气指向${loc}深处一处前古药庐秘境，外围禁制森严、煞气犹存，须备妥手段亲赴查探。`,
          quest: {
            title: uniqueQuestTitle('紫霞古丹庐遗迹', d),
            difficulty: '困难',
            goal: `循洞天残碑紫气指引，前往${loc}查明古丹庐外围禁制并探寻秘藏`,
            reward: '前古失传丹方残卷与异种千年灵药线索',
            quote: `玄天洞天内紫气骤涌，虚空中映出半块前古丹碑铭文，遥指${loc}深处尘封已久的古丹庐门户，阵纹杀机未熄，唯有备足灵丹法宝亲赴险地，方能一窥其中造化。`,
          },
        },
        { id: 'calm', label: '静参残碑丹意', cost: 'free', effect: 'craft_alchemy_exp', target: '' },
      ],
    },
    {
      title: '界壁感应秘境暗门',
      text: `洞天护阵边缘紫气氤氲，一道古老器纹穿透界壁微微震颤，仿佛牵引着${loc}外围一处残破洞府的暗门气机。`,
      choices: [
        {
          id: 'trace_gate',
          label: '引石定标暗门',
          cost: 'stones_mid',
          effect: 'major_clue',
          target: helper?.name || '',
          clue: `界壁震颤定下${loc}秘境暗门方位，其间残留上古炼器雷火禁制，凶险与机缘并存。`,
          quest: {
            title: uniqueQuestTitle('雷火古器府暗门', d),
            difficulty: '极危',
            goal: `依界壁定标赶赴${loc}外围，破开上古雷火残阵探查秘境暗门`,
            reward: '上古炼器器谱残篇与罕见天外灵材线索',
            quote: `仙庄界壁偶受紫气天机牵引，捕捉到${loc}之外一座上古器修秘府暗门的微弱坐标。门内雷火残禁历经万载仍具杀威，不可轻进，须择机筹谋周全后亲往探幽。`,
          },
        },
        { id: 'temper', label: '采气润养神识', cost: 'free', effect: 'hero_spirit_calm', target: '' },
      ],
    },
  ];
  const tpl = pick(variants, seed + '|major_tpl');
  return {
    id: key,
    type: 'major_fallback',
    tier: 'major',
    source: 'fallback',
    turn: commission?.turn || (s?.eventState?.turn || 0) + 1,
    title: tpl.title,
    text: tpl.text,
    choices: [...tpl.choices, { ...skip }],
  };
}

// Legacy 6 daily templates + 'major' preview constructor (100% compatible with v1.7.0 tests & preview).
export function makeEvent(s, d, type) {
  if (type === 'major') return makeMajorFallbackEvent(s, d);
  const key = turnKey(s, d) + '|' + type,
    choose = (xs) => pick(xs, key);
  const ev = { id: key, type, tier: 'daily', source: 'fallback', choices: [] };
  switch (type) {
    case 'beast': {
      const p = choose(plants(s));
      if (!p) return null;
      const item = supply(s, d, food);
      Object.assign(ev, {
        title: '灵兽夜窥药畦',
        text: '月下枝叶轻摇，一双琥珀色的眼睛正望着' + p.name + '的' + p.herb.name + '。',
      });
      ev.choices.push(
        choice('away', '温和驱离', '护住药畦，任它归山。'),
        choice('feed', '以灵食结缘', item ? '赠出' + item + '一份，循迹寻访。' : '需要一份灵食或灵果。', {
          supply: 'food',
          item,
          clue: '灵兽离去的足迹指向山涧，留下可追寻的栖息线索。',
        }),
      );
      break;
    }
    case 'dew': {
      const p = choose(plants(s).filter(young));
      if (!p) return null;
      Object.assign(ev, {
        title: '紫气甘露洗练',
        text: '晨雾未散，紫气凝露，悬在' + p.name + '的' + p.herb.name + '叶尖。',
        plot: p.id,
        herb: p.herb.name,
      });
      ev.choices.push(
        choice('rain', '引露润田', p.name + '本轮额外生长一次。'),
        choice('dew', '凝露养灵', p.name + '本株下一次成熟变异判定 +10%。'),
      );
      break;
    }
    case 'guest': {
      const who = choose(people(d));
      if (!who) return null;
      Object.assign(ev, {
        title: '丹香引客',
        person: who.name,
        text: '炉香绕过回廊，' + who.name + '循香来访，正立在檐下等你。',
      });
      const leaf = supply(s, d, tea),
        medicine = supply(s, d, pill);
      ev.choices.push(
        choice('talk', '闲叙片刻', '相谈近况，不消耗物品。'),
        choice('tea', '邀客品茶', leaf ? '取用' + leaf + '一份，关系 +2。' : '需要一份灵茶。', {
          supply: 'tea',
          item: leaf,
          friend: who.name,
        }),
        choice(
          'pill',
          '赠丹送行',
          medicine ? '赠出' + medicine + '一份，关系 +2。' : '需要一份可赠日常丹药。',
          { supply: 'pill', item: medicine, friend: who.name },
        ),
      );
      break;
    }
    case 'fire':
      Object.assign(ev, {
        title: '地肺火脉潮涌',
        text: '地底传来悠长低鸣，炉壁泛起赤金微光。趁火候未散，可引入一处炉膛。',
      });
      ev.choices.push(
        choice('alchemy', '引入丹炉', '下一炉成丹 +8%，上限 99%。'),
        choice('forge', '引入器炉', '下一炉成器 +8%，上限 99%。'),
      );
      break;
    case 'relic': {
      const pet = choose(pets(s, d));
      if (!pet) return null;
      Object.assign(ev, {
        title: '灵宠刨获遗珍线索',
        pet,
        text: pet + '衔来一截刻有旧纹的树根，频频回望泉眼旁的松土。',
      });
      ev.choices.push(
        choice('praise', '抚背嘉许', '驻宠亲密度 +2。', { pet }),
        choice('trace', '随它探寻', '记下线索，宝物仍待亲自探寻。', {
          clue: '松土下露出半道旧纹，纹路延向灵泉深处。',
        }),
      );
      break;
    }
    case 'spy': {
      const helper = Object.values(s.hallCompanions || {}).find((p) =>
        people(d).some((w) => w.name === p?.name),
      );
      Object.assign(ev, {
        title: '宵小窥探护庄阵',
        text: '阵外竹影摇曳，禁制边缘掠过一道陌生神识，似在探问洞天虚实。',
      });
      ev.choices.push(
        choice('hide', '隐匿灵息', '收敛气息，静候窥探者离去。'),
        choice('seal', '加固禁制', '阵基消耗 10 下品，遮断本次窥探。', { costLow: 10 }),
      );
      if (helper)
        ev.choices.push(
          choice('assist', '请' + helper.name + '协查', '一同察看阵外痕迹，关系 +2。', {
            friend: helper.name,
            clue: '护庄阵外残留陌生气息，可循此查访。',
          }),
        );
      break;
    }
    default:
      return null;
  }
  ev.choices.push({ ...skip });
  return ev;
}

function findMatchingPlot(s, target, needUnmutated = false) {
  const candidates = allPlanted(s).filter((p) => young(p) && (!needUnmutated || !p.herb.mutated));
  if (!candidates.length) return null;
  if (target) {
    const exact = candidates.find((p) => p.herb.name.includes(target) || target.includes(p.herb.name) || p.name === target);
    if (exact) return exact;
  }
  return candidates[0];
}

function findDamagedArtifact(d, target) {
  const entries = Object.entries(d?.主角?.器物 || {}).filter(
    ([, it]) => it && typeof it === 'object' && it.状态 !== '已损毁' && Number(it.损耗度) > 0 && Number(it.损耗度) < 100,
  );
  if (!entries.length) return '';
  if (target) {
    const exact = entries.find(([n]) => n.includes(target) || target.includes(n));
    if (exact) return exact[0];
  }
  entries.sort((a, b) => Number(b[1].损耗度) - Number(a[1].损耗度));
  return entries[0][0];
}

function findPresentCompanion(s, d, target) {
  const list = people(d);
  if (!list.length) return '';
  if (target) {
    const exact = list.find((p) => p.name === target || target.includes(p.name));
    if (exact) return exact.name;
  }
  const activeSeat = Object.values(s.hallCompanions || {}).find((p) => list.some((w) => w.name === p?.name));
  return activeSeat?.name || list[0].name;
}

function findStationedPet(s, d, target) {
  const list = pets(s, d);
  if (!list.length) return '';
  if (target) {
    const exact = list.find((n) => n === target || target.includes(n));
    if (exact) return exact;
  }
  return list[0];
}

function resolveDynamicChoice(s, d, ev, c) {
  if (c.id === 'skip') return { ...c, blocked: '' };
  const rank = rankOf(d?.主角?.境界);
  let costLow = 0;
  let item = '';
  let blocked = '';
  let costText = '';

  if (c.cost === 'stones_small' || c.cost === 'stones_mid') {
    costLow = stonesCostByRank(rank, c.cost);
    costText = `消耗 ${formatLowCost(costLow)}`;
    if (totalStonesLow(d) < costLow) blocked = `可用灵石不足（需 ${formatLowCost(costLow)}）`;
  } else if (c.cost && needs[c.cost]) {
    item = supply(s, d, needs[c.cost]);
    if (item) costText = `消耗「${item}」一份`;
    else {
      costText = `需${costNeedLabel[c.cost] || '对应物品'}`;
      blocked = `缺少${costNeedLabel[c.cost] || '对应物品'}`;
    }
  }

  let eff = c.effect || 'none';
  if (ev.tier !== 'major' && eff === 'major_clue') eff = 'hero_spirit_calm';

  let plot = null;
  let friend = '';
  let pet = '';
  let artifact = '';
  let expGain = 0;
  let repairAmount = 0;
  let effText = '';

  switch (eff) {
    case 'plot_boost': {
      const p = findMatchingPlot(s, c.target, false);
      if (p) {
        plot = p.id;
        effText = `${p.name}（${p.herb.name}）本轮额外生长一次`;
      } else {
        eff = 'hero_spirit_calm';
        effText = '灵力 +12 · 神识 +6 · 道心 +2';
      }
      break;
    }
    case 'plot_mutate': {
      const p = s.eventState?.dew == null ? findMatchingPlot(s, c.target, true) : null;
      if (p) {
        plot = p.id;
        effText = `${p.name}（${p.herb.name}）下次成熟变异判定 +12%`;
      } else {
        eff = 'hero_spirit_calm';
        effText = '灵力 +12 · 神识 +6 · 道心 +2';
      }
      break;
    }
    case 'next_alchemy_fire':
      if (!s.eventState?.fire) {
        effText = '下一炉成丹 +8%（封顶 99%）';
      } else {
        eff = 'craft_alchemy_exp';
        expGain = 10;
        effText = '炼丹熟练度 +10';
      }
      break;
    case 'next_forge_fire':
      if (!s.eventState?.fire) {
        effText = '下一炉成器 +8%（封顶 99%）';
      } else {
        eff = 'craft_forge_exp';
        expGain = 10;
        effText = '炼器熟练度 +10';
      }
      break;
    case 'craft_alchemy_exp':
      expGain = 10;
      effText = '炼丹熟练度 +10';
      break;
    case 'craft_forge_exp':
      expGain = 10;
      effText = '炼器熟练度 +10';
      break;
    case 'artifact_repair': {
      artifact = findDamagedArtifact(d, c.target);
      if (artifact) {
        repairAmount = 12;
        effText = `「${artifact}」损耗度 -12`;
      } else {
        eff = 'craft_forge_exp';
        expGain = 8;
        effText = '炼器熟练度 +8';
      }
      break;
    }
    case 'hero_spirit_calm':
      effText = '灵力 +12 · 神识 +6 · 道心 +2';
      break;
    case 'bond_companion': {
      friend = findPresentCompanion(s, d, c.target);
      if (friend) {
        effText = `${friend}情谊 +2`;
      } else {
        eff = 'hero_spirit_calm';
        effText = '灵力 +12 · 神识 +6 · 道心 +2';
      }
      break;
    }
    case 'bond_pet': {
      pet = findStationedPet(s, d, c.target);
      if (pet) {
        effText = `${pet}亲密度 +3 · 灵宠修为 +4`;
      } else {
        eff = 'hero_spirit_calm';
        effText = '灵力 +12 · 神识 +6 · 道心 +2';
      }
      break;
    }
    case 'major_clue': {
      if (c.target) {
        const list = people(d);
        const exact = list.find((p) => p.name === c.target || c.target.includes(p.name));
        if (exact) friend = exact.name;
      }
      effText =
        '立卷入【机遇】· 引出后续机缘线索' + (friend ? `（${friend}协查情谊 +2）` : '');
      break;
    }
    default:
      eff = 'none';
      effText = '稳妥收束，道心微宁 +1';
      break;
  }

  const hint = [costText, effText].filter(Boolean).join('，') + '。';
  return {
    ...c,
    resolvedEffect: eff,
    costLow,
    item,
    plot,
    friend,
    pet,
    artifact,
    expGain,
    repairAmount,
    hint,
    blocked,
  };
}

function legacyReason(s, d, ev, c) {
  if (c.id === 'skip') return '';
  if (ev.person && !people(d).some((p) => p.name === ev.person)) return '来客已离开';
  if (ev.pet && !pets(s, d).includes(ev.pet)) return '灵宠已离开驻守席';
  if (ev.type === 'dew') {
    const p = s.plots?.[ev.plot];
    if (!p?.herb || p.herb.name !== ev.herb || !young(p)) return '该株已成熟或离田';
    if (c.id === 'dew' && (s.eventState.dew != null || p.herb.mutated)) return '已有甘露或该株已变异';
  }
  if (ev.type === 'fire' && s.eventState.fire) return '尚有未用火脉';
  if (
    c.id === 'assist' &&
    (!Object.values(s.hallCompanions || {}).some((p) => p?.name === c.friend) ||
      !people(d).some((p) => p.name === c.friend))
  )
    return '伴修已离席';
  if (c.supply && !c.item) return '缺少对应物品';
  if (c.costLow && totalStonesLow(d) < c.costLow) return '可用灵石不足';
  return '';
}

export function availableChoices(s, d) {
  const ev = s.eventState?.activeEvent;
  return (ev?.choices || []).map((c) => {
    if (c.id !== 'skip' && c.effect) return resolveDynamicChoice(s, d, ev, c);
    if (c.supply) {
      const item = supply(s, d, needs[c.supply]);
      const hint = item
        ? '消耗' + item + '一份，' + (c.friend ? '关系 +2。' : '获得寻访线索。')
        : '缺少对应物品。';
      c = { ...c, item, hint };
    }
    return { ...c, blocked: legacyReason(s, d, ev, c) };
  });
}

export function makeChoice(s, d, { id, choice: selection }) {
  const ev = s.eventState?.activeEvent;
  requireThat(ev && id === ev.id, '奇遇已变更');
  const c = availableChoices(s, d).find((x) => x.id === selection);
  requireThat(c && !c.blocked, c?.blocked || '此项不可用');
  const skipped = c.id === 'skip';
  const eff = !skipped && c.effect ? c.resolvedEffect || c.effect : '';
  const quest = eff === 'major_clue' && ev.tier === 'major' && c.quest ? { ...c.quest } : null;
  const plotId = c.effect ? c.plot : (ev.plot ?? null);

  return order('event_choice', ev.title + ' · ' + c.label, {
    id,
    choice: c.id,
    eventType: ev.type,
    eventTier: ev.tier || 'daily',
    effect: eff,
    costLow: c.costLow || 0,
    items: c.item ? [bagItem(c.item)] : [],
    friend: c.friend || '',
    pet: c.pet || '',
    plot: plotId,
    artifact: c.artifact || '',
    expGain: c.expGain || 0,
    repairAmount: c.repairAmount || 0,
    clue: c.clue || '',
    quest,
    narrative: skipped
      ? ''
      : ev.text + ' 道主选择' + c.label + '。' + (c.clue || '') + (c.item ? '取用' + c.item + '。' : ''),
    details: skipped
      ? '略过此笺，不在正文展开。'
      : quest
        ? '紫气天机引子：' + c.hint + ' 立卷入原卡机遇，严禁当场直接发宝。'
        : c.hint + ' 由仙庄结算。线索须日后探寻，勿直接发宝。',
  });
}

export function chooseEvent(s, p) {
  const e = (s.eventState = { ...emptyEvents(), ...s.eventState });
  e.activeEvent = null;
  e.last = p.eventType;
  // read as the turn being committed, not the previous floor
  e.handled = e.turn + 1;
  if (p.choice === 'skip') return;
  // v1.9.1：仅当玩家实际接下紫气天机非略过选项时，才扣除 20 轮大机缘长冷却
  if (p.eventTier === 'major' || p.tier === 'major' || p.effect === 'major_clue') {
    e.lastMajorTurn = (e.turn || 0) + 1;
  }
  if (p.eventType === 'fire') e.fire = p.choice;
  if (p.eventType === 'dew') {
    e[p.choice] = p.plot;
    if (p.choice === 'dew') e.dewBonus = 10;
  }
  if (p.effect === 'plot_boost' && p.plot != null) e.rain = p.plot;
  if (p.effect === 'plot_mutate' && p.plot != null) {
    e.dew = p.plot;
    e.dewBonus = 12;
  }
  if (p.effect === 'next_alchemy_fire') e.fire = 'alchemy';
  if (p.effect === 'next_forge_fire') e.fire = 'forge';
}

function makeDailyFallbackEvent(s, d, ops, { ordinary = false, risk = false, seed = '' } = {}) {
  const e = s.eventState;
  const hot =
    (ops || []).some((o) => ['alchemy_brew', 'forge_craft'].includes(o.type)) ||
    Math.max(s.buildings?.alchemy || 0, s.buildings?.forge || 0) >= 3;
  const weights = {
    beast: 20,
    dew: 15,
    guest: hot ? 20 : 0,
    fire: hot && !e.fire ? 20 : 0,
    relic: 15,
    spy: ordinary || risk ? 10 * (ordinary ? 1.5 : 1) * (risk ? 2 : 1) : 0,
  };
  const pool = Object.entries(weights)
    .filter(([, w]) => w)
    .map(([t, w]) => ({ event: makeEvent(s, d, t), weight: t === e.last ? w / 2 : w }))
    .filter((x) => x.event);
  if (!pool.length) return null;
  let roll = draw((seed || turnKey(s, d)) + '|type') * pool.reduce((a, x) => a + x.weight, 0);
  for (const x of pool) {
    if ((roll -= x.weight) < 0) {
      x.event.turn = e.turn;
      return x.event;
    }
  }
  return pool[0].event;
}

export function upgradeFallbackEventFromMessage(s, d, msg) {
  const e = s?.eventState;
  if (!msg || !e?.activeEvent || e.activeEvent.source !== 'fallback' || e.activeEvent.turn !== e.turn)
    return false;
  const commission = {
    id: `ev_${e.turn}_${e.activeEvent.tier || 'daily'}`,
    turn: e.turn,
    tier: e.activeEvent.tier || 'daily',
  };
  const parsed = parseManorEventFromMessage(msg, s, d, commission);
  if (!parsed) return false;
  e.activeEvent = parsed;
  return true;
}

export function advanceEvents(s, d, ops = [], options = {}) {
  const e = (s.eventState = { ...emptyEvents(), ...s.eventState });
  // v1.9.1：全部奇遇统一「仅留本轮 · 逾时流散」。若本轮未通过 event_choice 处理，自动清空旧笺且不锁死 5 轮冷却或 20 轮大冷却。
  if (e.activeEvent) {
    e.activeEvent = null;
  }
  e.turn++;
  const auctionRiskOps = (ops || []).filter(
    (o) => o.type === 'market_sale' && o.payload?.risk && (!o.payload?.channel || o.payload?.channel === 'auction'),
  );
  const exposure = auctionRiskOps.length > 0;
  if (exposure) {
    const hasSevere = auctionRiskOps.some((o) => o.payload?.riskLevel === 'severe');
    e.riskUntil = Math.max(e.riskUntil || 0, e.turn + (hasSevere ? 12 : 10));
  }

  const hasExplicit = Object.hasOwn(options, 'commission');
  const commission = hasExplicit
    ? options.commission
    : planEventCommission(s, d, {
        opened: true,
        ordinary: options.ordinary,
        ops,
        turnOverride: e.turn,
      });

  if (options.standalone) {
    if (commission && !e.activeEvent && !exposure && !isUnsafeForEvent(d)) {
      e.pendingCommission = { ...commission, turn: e.turn };
    }
    return;
  }

  e.pendingCommission = null;

  if (!commission || e.activeEvent || exposure || isUnsafeForEvent(d)) return;

  const aiEvent = options.msg ? parseManorEventFromMessage(options.msg, s, d, commission) : null;
  if (aiEvent) {
    e.activeEvent = aiEvent;
    return;
  }

  // Fallback when AI omits or returns malformed <ManorEvent> (or offline deterministic test).
  if (commission.tier === 'major') {
    e.activeEvent = makeMajorFallbackEvent(s, d, commission);
    return;
  }
  e.activeEvent = makeDailyFallbackEvent(s, d, ops, {
    ordinary: Boolean(options.ordinary ?? commission.ordinary),
    risk: e.turn <= e.riskUntil,
    seed: commission.seed,
  });
}
