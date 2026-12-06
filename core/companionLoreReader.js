import { getHostWindow, getSTContext } from './stHostAdapter.js';
import { rankOf, relationStage } from './featureCommon.js';
import { hasEvidence } from './companionSpecialty.js';

export const MAX_PROFILE_AUDIT_BATCH = 2;
export const MAX_PROFILE_AUDIT_ATTEMPTS = 2;
const PROFILE_HALLS = ['field', 'alchemy', 'forge', 'pets'];
const CN_DIGITS = '零一二三四五六七八九';
const PROFILE_STAT_LEAK_RE =
  /[<>%％]|[+＋−×÷=]\s*[0-9０-９]|(?:^|[^a-zA-Z])[+-][0-9０-９]|[0-9０-９]\s*[/／]\s*[0-9０-９]|[0-9０-９]{3,}|(?:好感度?|亲密度?|成功率|熟练度|损耗度|修为|道心|灵力|生命|精血|神识|等级|DC|Lv\.?|HP|MP)\s*[:：]?\s*[0-9０-９]/iu;

const tag = /【\s*百艺\s*[:：]\s*([^】\r\n]*)】/gu;
const validTag =
  /^(?:[一二三四五六七八九1-9]阶(?:丹师|器师|灵植师|御兽师)|火系|木系|金系|水系|雷系|剑修|阵道|音律|妖脉|纯战)$/;
export const stripCompanionTag = (value) => String(value ?? '').replace(tag, '');
function compact(value, n = 160) {
  if (value == null) return '';
  return stripCompanionTag(typeof value === 'object' ? JSON.stringify(value) : value)
    .replace(/[<>]/g, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, n);
}
const firstTag = (value) =>
  Array.from(String(value || '').matchAll(tag), (m) => m[1].trim()).find((x) => validTag.test(x));
const esc = (s) => Array.from(s, (c) => ('\\^$.*+?()[]{}|'.includes(c) ? '\\' + c : c)).join('');
const own = (table, name) => (table && Object.hasOwn(table, name) ? table[name] : undefined);
const hosts = () => {
  if (typeof window === 'undefined') return [];
  const hw = getHostWindow();
  return [...new Set([hw, hw?.TavernHelper, window, window.TavernHelper].filter(Boolean))];
};
function context() {
  const ctx = typeof window === 'undefined' ? null : getSTContext();
  return ctx || {};
}
function flatten(x) {
  if (!x || typeof x !== 'object') return [];
  if (typeof x.content === 'string') return [x];
  return Object.values(x.entries && !Array.isArray(x) ? x.entries : x).flatMap(flatten);
}
const groupTitle = /群像|关键人物|人物(?:总览|一览|名录|汇总)|角色(?:一览|总览|名录|汇总)/;
const excluded =
  /^(?:物品|法宝|灵兽|灵宠|地点|势力|宗门|功法|详情[:：]|仙界地点|仙界势力|系统|规则|核心规则|-|\[)/;
const heading = /^(?:仙界|妖族|详细)?(?:人物|角色)(?:详情|设定|档案)?[:：]\s*(.+)$/;
const itemHeading = /^(?:物品|法宝|灵宝|仙器|奇物|功法|丹药|详情)(?:详情|设定|档案)?\s*[:：]\s*(.+)$/;
function buildIndex(entries) {
  const direct = new Map(),
    keywords = new Map(),
    groups = [],
    memo = new Map(),
    itemDirect = new Map(),
    itemKeywords = new Map(),
    itemMemo = new Map();
  function add(map, name, entry) {
    if (!name) return;
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(entry);
  }
  for (const e of entries) {
    if (e.enabled === false || e.enabled === 0 || e.enabled === 'false' || e.disable === true) continue;
    const title = String(e.comment || '').trim();
    const itemNamed = title.match(itemHeading)?.[1]?.trim();
    if (itemNamed && !groupTitle.test(title)) {
      add(itemDirect, itemNamed, e);
      for (const key of [e.key, e.keys].flat()) if (typeof key === 'string') add(itemKeywords, key.trim(), e);
      continue;
    }
    if (groupTitle.test(title) || (Number(e.id ?? e.uid) === 36 && /关键人物/.test(e.content))) {
      groups.push(e);
      continue;
    }
    if (excluded.test(title)) {
      if (/^(?:物品|法宝|灵宝|仙器|奇物|功法|丹药)/.test(title)) {
        for (const key of [e.key, e.keys].flat()) if (typeof key === 'string') add(itemKeywords, key.trim(), e);
      }
      continue;
    }
    const named = title.match(heading)?.[1]?.trim();
    add(direct, named || title, e);
    // A named individual entry must never be attributed to another person via a trigger alias.
    if (named) continue;
    for (const key of [e.key, e.keys].flat()) if (typeof key === 'string') add(keywords, key.trim(), e);
  }
  return { direct, keywords, groups, memo, itemDirect, itemKeywords, itemMemo };
}
function localSources() {
  const ctx = context(),
    card = ctx.characters?.[ctx.characterId];
  const mock = hosts().find((h) => h.__DY_MANOR_MOCK_LOREBOOK__)?.__DY_MANOR_MOCK_LOREBOOK__;
  const embedded = card?.data?.character_book?.entries ?? card?.character_book?.entries;
  const scope = JSON.stringify([
    ctx.chatId,
    ctx.characterId,
    card?.avatar,
    card?.name,
    ctx.chatMetadata?.world_info,
  ]);
  return { scope, mock, embedded, ctx };
}
let cache,
  epoch = 0;
function current() {
  const src = localSources();
  if (!cache || src.scope !== cache.scope || src.mock !== cache.mock || src.embedded !== cache.embedded) {
    cache = {
      scope: src.scope,
      mock: src.mock,
      embedded: src.embedded,
      index: buildIndex([...flatten(src.mock), ...flatten(src.embedded)]),
    };
  }
  return cache;
}
function bookNames(value) {
  if (typeof value === 'string') return value.trim() ? [value.trim()] : [];
  if (Array.isArray(value)) return value.flatMap(bookNames);
  if (!value || typeof value !== 'object') return [];
  return [
    'name',
    'bookName',
    'primary',
    'additional',
    'primaryLorebook',
    'additionalLorebooks',
    'books',
  ].flatMap((k) => bookNames(value[k]));
}
async function safeRead(api, method, ...args) {
  try {
    return typeof api[method] === 'function' ? await api[method](...args) : undefined;
  } catch {
    return undefined;
  }
}
// Only read existing books. Never create a chat book. Discard stale responses after a chat switch.
export async function warmCompanionLore() {
  const seq = ++epoch,
    initial = current(),
    src = localSources(),
    apis = hosts();
  const methods = [
    'getCurrentCharPrimaryLorebook',
    'getCharLorebooks',
    'getChatLorebook',
    'getCurrentChatLorebook',
  ];
  const names = await Promise.all(apis.flatMap((api) => methods.map((method) => safeRead(api, method))));
  names.push(
    src.ctx.chatMetadata?.world_info,
    src.ctx.characters?.[src.ctx.characterId]?.data?.extensions?.world,
  );
  const books = [...new Set(names.flatMap(bookNames))].sort();
  const fields = ['uid', 'comment', 'key', 'keys', 'content', 'enabled'];
  const pages = await Promise.all(
    books.flatMap((book) =>
      apis.map(async (api) => {
        let entries = await safeRead(api, 'getLorebookEntries', book, { fields });
        if (entries == null)
          entries = await safeRead(api, 'getLorebookEntries', book, {
            fields: fields.filter((k) => k !== 'keys'),
          });
        return flatten(entries);
      }),
    ),
  );
  if (seq !== epoch || current() !== initial) return false;
  const entries = [...pages.flat(), ...flatten(src.mock), ...flatten(src.embedded)];
  const signature = JSON.stringify([
    books,
    entries.map((e) => [e.uid ?? e.id, e.comment, e.key, e.keys, e.enabled, e.disable, e.content]),
  ]);
  if (initial.signature === signature) return false;
  initial.index = buildIndex(entries);
  initial.signature = signature;
  return true;
}

function cleanLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((x) =>
      x
        .trim()
        .replace(/^[#>*\s·•\-]+/, '')
        .replace(/\*\*/g, '')
        .trim(),
    )
    .filter(Boolean);
}
const cut =
  /^(?:[【\[]\s*)?(?:[^：:]{0,12}[\/／])?(?:事迹|过往事迹|人际关系|相关人物|过往经历|本命器灵)(?:\s*[】\]:：]|$)/;
function extract(entries) {
  const body = [],
    personalities = [],
    speech = [],
    titles = [];
  let realm = '';
  for (const entry of new Set(entries)) {
    const lines = cleanLines(entry.content);
    const cutAt = lines.findIndex((x) => cut.test(x.replace(/^[【\[]|[】\]]$/g, '')));
    const ownLines = cutAt < 0 ? lines : lines.slice(0, cutAt);
    body.push(ownLines.join('\n'));
    for (let i = 0; i < ownLines.length; i++) {
      const m = ownLines[i].match(/^([^：:]{1,20})\s*(?:[:：]\s*(.*)|$)/);
      if (!m) continue;
      const k = m[1].trim(),
        v = compact(m[2] || ownLines[i + 1]);
      if (/^(?:核心性格矛盾|核心性格|性格|性格特点|性情|性格特征)$/.test(k)) personalities.push(v);
      if (/^(?:说话习惯|语气|口癖|说话方式|言行习惯|语言风格|行为习惯|习惯)$/.test(k)) speech.push(v);
      if (/^(?:职位|身份|头衔|称号)$/.test(k)) titles.push(v);
      if (/^境界(?:\/实力)?$/.test(k)) realm ||= v.split(/[，；,;]/)[0];
    }
  }
  const fallback =
    body
      .join('\n')
      .split('\n')
      .find((x) => /心智|为人|性情|生性/.test(x)) ||
    body
      .join('\n')
      .split('\n')
      .find((x) => /气质/.test(x)) ||
    '';
  return {
    body: [...new Set(body)].join('\n'),
    personality: personalities[0] || fallback,
    speech: speech[0] || '',
    title: titles[0] || '',
    realm,
  };
}
export function readCompanionLore(name) {
  const { direct, keywords, groups, memo } = current().index;
  if (memo.has(name)) return memo.get(name);
  let entries = direct.get(name) || keywords.get(name);
  if (!entries) {
    const line = new RegExp(
      '^(?:[^：:]{1,28}[·・\\s])?' + esc(name) + '(?:[（(][^）)]{0,16}[）)])?\\s*[:：]',
    );
    entries = [];
    for (const g of groups)
      for (const x of cleanLines(g.content)) if (line.test(x)) entries.push({ content: x });
  }
  const result = extract(entries);
  memo.set(name, result);
  return result;
}

/**
 * 0-Token 本地直读世界书《物品/法宝/功法》设定摘要（严禁混入伴修人物索引）
 */
const ITEM_HIGH_SIGNAL_RE =
  /(?:品级|等级|阶级|类型|本源|核心产物|特性|功能|功效|作用|可用于|催熟|缩短[^。；]*周期|炼丹|炼器|温养|育兽|育虫|神水|灵泉|造化露|异火|神雷|息壤|限制|禁忌)/;

export function readItemLoreSnippet(name, maxLen = 0) {
  const key = String(name || '').trim();
  if (!key) return '';
  const { itemDirect, itemKeywords, itemMemo } = current().index;
  const limit = Number(maxLen) > 0 ? Number(maxLen) : 0;
  const cacheKey = `${key}|${limit}`;
  if (itemMemo.has(cacheKey)) return itemMemo.get(cacheKey);
  const entries = itemDirect.get(key) || itemKeywords.get(key) || [];
  if (!entries.length) {
    itemMemo.set(cacheKey, '');
    return '';
  }
  const allLines = [...new Set(entries)].flatMap((e) => cleanLines(e.content)).filter(Boolean);
  let snippet = '';
  if (limit <= 0) {
    snippet = compact(allLines.join('；'), 2400);
  } else {
    const hi = [];
    const rest = [];
    for (const ln of allLines) {
      if (ITEM_HIGH_SIGNAL_RE.test(ln)) hi.push(ln);
      else rest.push(ln);
    }
    snippet = compact([...hi, ...rest].join('；'), limit);
  }
  itemMemo.set(cacheKey, snippet);
  return snippet;
}

const dead = /陨落|死亡|身死|神魂俱灭|敌对|决裂|背叛|死仇|死敌|陌路/;
const resting = /昏迷|被囚|失联|失踪|闭死关|重伤垂危|走火入魔|不省人事/;
export function companionPresence(stat, name) {
  const spouse = own(stat.道侣, name),
    person = own(stat.人物, name),
    jade = own(stat.玉简, name);
  const local = spouse || person;
  if (local) {
    if (!spouse && !(Number(local.好感 ?? local.好感度) >= 60)) return null;
    const status = [local.状态, local.关系, local.关系阶段].filter(Boolean).join(' ');
    if (dead.test(status)) return null;
    return (local.生命 != null && Number(local.生命) <= 0) ||
      resting.test(status) ||
      (!spouse && /远行未归|不在场|无法出席/.test(status))
      ? 'paused'
      : 'active';
  }
  if (
    !jade ||
    !(Number(jade.好感度) >= 60) ||
    /敌对|仇|决裂|背叛|死敌|陌路|陨落|死亡|身死|神魂俱灭/.test([jade.关系, jade.状态].join(' '))
  )
    return null;
  return 'remote';
}
function localRecord(stat, name) {
  const spouse = own(stat.道侣, name),
    person = own(stat.人物, name),
    jade = own(stat.玉简, name);
  const source = spouse ? '道侣' : person ? '人物' : '玉简',
    row = spouse || person || jade || {};
  const field = spouse ? '背景' : person ? '描述' : '';
  const score = Number(spouse ? spouse.亲密 : person ? (person.好感 ?? person.好感度) : jade?.好感度) || 0;
  return { spouse, person, jade, source, row, field, score };
}
const namesOf = (s, d) => [
  ...new Set([
    ...Object.keys(d.道侣 || {}),
    ...Object.keys(d.人物 || {}),
    ...Object.values(s.hallCompanions || {})
      .map((p) => p?.name)
      .filter(Boolean),
  ]),
];
function liveProfile(stat, name) {
  const { row, source, spouse, person } = localRecord(stat, name);
  if (source === '玉简') return {};
  const parts = [];
  for (const [label, p, keys] of [
    ['道侣', spouse, ['背景', '神通', '种族', '外观', '灵根', '体质', '性格', '头衔', '描述', '境界']],
    ['人物', person, ['头衔', '身份', '描述', '性格', '神通', '种族', '灵根', '体质', '境界']],
  ]) {
    for (const k of keys) {
      const text = compact(p?.[k], 440);
      if (text) parts.push({ source: label + k, text });
    }
  }
  return {
    parts,
    personality: compact(row.性格),
    title: compact(person?.头衔 ?? person?.身份),
    background: compact(row.背景 ?? row.描述),
  };
}
function recent(name, stat) {
  const chat = (context().chat || []).slice(-20).reverse();
  const others = Object.keys({ ...stat.人物, ...stat.道侣, ...stat.玉简 }).filter(
    (n) => n !== name && n.length > 1,
  );
  const found = [];
  for (const m of chat) {
    const text = String(m.swipes?.[m.swipe_id] ?? m.mes ?? '')
      .replace(/<(UpdateVariable|data_block|Manor-?Whisper|Manor-?Profile|Manor-?Event|Manor-?Market)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/giu, ' ')
      .replace(/<[^>]*>/g, ' ');
    for (const hit of text.matchAll(new RegExp(esc(name), 'gu'))) {
      let a = text
        .slice(Math.max(0, hit.index - 100), hit.index)
        .split(/[。！？；\n]/)
        .pop();
      let b = text.slice(hit.index + name.length, hit.index + name.length + 100).split(/[。！？；\n]/)[0];
      for (const n of others) {
        if (a.includes(n))
          a = a
            .slice(a.lastIndexOf(n) + n.length)
            .split(/[，,]/)
            .slice(1)
            .join('，');
        if (b.includes(n)) b = b.slice(0, b.indexOf(n));
      }
      found.push(compact(a + name + b, 202));
      if (found.length >= 4) return found.join('\n');
    }
  }
  return found.join('\n');
}

function recentMemo(name, stat) {
  const ctx = context(),
    chat = ctx.chat || [],
    last = chat.at(-1);
  const index = current().index,
    stamp = [
      chat.length,
      last?.swipe_id,
      last?.mes,
      last?.swipes?.[last?.swipe_id],
      Object.keys(stat.人物 || {}).join(','),
    ];
  if (!index.recent || stamp.some((x, i) => index.stamp[i] !== x)) {
    index.recent = new Map();
    index.stamp = stamp;
  }
  if (!index.recent.has(name)) index.recent.set(name, recent(name, stat));
  return index.recent.get(name);
}
export function temperamentOf(text) {
  if (/疯批|疯狂|桀骜|邪修|狠辣|冷艳|偏执|丹痴|傲娇|骄矜|乖戾|狂傲/.test(text) && !/清冷孤高/.test(text))
    return '冷艳桀骜';
  if (/跳脱|怂萌|爱装|惜命|俏皮|活泼|古灵精怪|顽皮|贪玩|爱玩|装腔|调皮|看乐子/.test(text)) return '灵动跳脱';
  if (/慵懒|魅惑|妩媚|撩人|风情|随性散漫|妖娆/.test(text)) return '慵懒魅惑';
  if (/清冷|孤高|高冷|寡言|清寒|冷淡|疏冷|冷傲|淡漠|冷峻|不苟言笑|冷若冰霜/.test(text)) return '清冷孤高';
  if (/温婉|温柔|温和|雅致|恬静|娴静|温润|柔和|端雅|文雅/.test(text)) return '温婉雅致';
  return '沉稳老练';
}
// Keep complete clauses where possible. The relationship limit always survives shortening.
function phrase(value, n) {
  const raw = compact(value, 200);
  if (raw.length <= n) return raw.replace(/[，、。；,;。]+$/u, '');
  const part = raw.slice(0, n),
    i = part.search(/[，、。；,;][^，、。；,;]*$/u);
  return i >= 3 ? part.slice(0, i) : part.slice(0, n - 1) + '…';
}
function persona(who, lore, live, beauty) {
  const { source, score, stage } = who;
  const partner = source === '道侣';
  const lock = partner
    ? '道侣（亲密' +
      score +
      '），' +
      (score >= 80 ? '熟稔相知，依性情表达温存或占有，勿强作甜腻' : '依当下亲疏与心境行事，不强作亲昵')
    : '友人·' +
      stage +
      '（好感' +
      score +
      '），' +
      (score >= 100
        ? '至诚知己，仍守原有称谓，勿擅定婚盟'
        : score >= 71
          ? '默契关切，含蓄克制，严禁夫妻称呼'
          : '保持客卿礼数与审慎试探，严禁越界亲昵');
  const traits = [lore.personality, lore.speech, live.personality].filter(Boolean);
  const identity = live.title || compact(beauty?.头衔) || lore.title;
  const temperament = temperamentOf(
    traits.join(' ') || [identity, live.background, lore.body.slice(0, 350)].join(' '),
  );
  const phrases = [
    phrase(lore.personality, 30),
    phrase(lore.speech, 15),
    phrase(live.personality, 16),
    phrase(identity, 12),
    phrase(live.background, 14),
    beauty?.仙姿 ? '仪容' + phrase(beauty.仙姿, 12) : '',
  ].filter(Boolean);
  const portrait = [...new Set(phrases)].join('，') || temperament + '，身世未明，言行从简，不擅加过往';
  const intro = lock + '。';
  const suffix = '。依其口吻、情绪与关系行事，勿编造新身世。';
  const brief = phrase(portrait, 110 - intro.length - 1);
  const personaAnchor = (intro + brief + (intro.length + brief.length < 50 ? suffix : '。')).slice(0, 110);
  return { temperament, personaAnchor };
}

// No writes to save data during render. Reusable local evidence is persisted only at
// explicit snapshot boundaries. The unabridged world book stays in the transient index.
export function companionProfile(s, d, name) {
  const { source, row, score, field, jade } = localRecord(d, name);
  const old = own(s.companionProfiles, name) || {};
  const lore = readCompanionLore(name),
    beauty = own(d.绝色榜, name);
  let live = source === '玉简' ? old.live || {} : liveProfile(d, name);
  if (source === '道侣' && old.live?.title && !live.title) live = { ...live, title: old.live.title };
  const parts = [];
  if (lore.body) parts.push({ source: '世界书', text: lore.body });
  parts.push(...(live.parts || []));
  if (live.title) parts.push({ source: '人物头衔', text: live.title });
  if (beauty?.头衔) parts.push({ source: '绝色榜头衔', text: compact(beauty.头衔) });
  // Gossip is a style hint only and cannot establish a craft or qualification.
  const contextHints = [compact(beauty?.仙姿, 48), compact(beauty?.群芳谱, 30)].filter(Boolean).join(' · ');
  if (/妖帝|妖圣/.test(row.境界 || jade?.境界 || ''))
    parts.push({ source: '妖族境界', text: row.境界 || jade.境界 });
  let chatEvidence = old.chatEvidence || '';
  if (!lore.body && !hasEvidence(parts)) {
    const scan = source === '玉简' && chatEvidence ? '' : recentMemo(name, d);
    if (scan && hasEvidence([{ text: scan }])) chatEvidence = scan;
    if (chatEvidence) parts.push({ source: '近期正文', text: chatEvidence });
  }
  const inferredTag = firstTag(row[field]) || (validTag.test(old.inferredTag) ? old.inferredTag : '');
  if (inferredTag && !lore.body && !hasEvidence(parts))
    parts.push({ source: '曾核实的专长', text: inferredTag });
  const who = {
    name,
    source,
    score,
    stage: source === '道侣' ? '道侣' : relationStage(score),
    realm: compact(row.境界) || compact(jade?.境界) || lore.realm || '境界未明',
    presence: companionPresence(d, name),
  };
  const mood = source === '道侣' ? row.心声 : source === '人物' ? row.描述 : jade?.关系;
  const emotion = [compact(row.状态, 24), compact(mood, 56)].filter(Boolean).join(' · ');
  return {
    who,
    parts,
    contextHints,
    emotion,
    ...persona(who, lore, live, beauty),
    saved: {
      ...old,
      live,
      chatEvidence,
      ...(inferredTag ? { inferredTag } : {}),
      tagAudited: Boolean(old.tagAudited || inferredTag),
    },
  };
}
export function saveProfile(state, name, profile) {
  state.companionProfiles ||= {};
  Object.defineProperty(state.companionProfiles, name, {
    value: profile,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}
export function cacheCompanionProfiles(state, stat) {
  const seated = new Set(Object.values(state.hallCompanions || {}).map((p) => p?.name));
  for (const name of namesOf(state, stat)) {
    if (!companionPresence(stat, name)) continue;
    const saved = companionProfile(state, stat, name).saved;
    // The complete travel evidence is needed only for occupants. Avoid persisting a
    // duplicate copy of every resident's biography in each of the 24 floor snapshots.
    if (!seated.has(name)) saved.live = { title: saved.live?.title || '' };
    saveProfile(state, name, saved);
  }
}

function selectedProfileText(message) {
  if (typeof message === 'string') return message;
  if (!message || message.is_user || message.is_system) return '';
  const selected = message.swipes?.[message.swipe_id ?? 0];
  if (typeof selected === 'string' && selected.trim()) {
    if (!/<\/manor-?profile\s*>/i.test(selected) && message.mes?.startsWith(selected)) return message.mes;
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
function twoDigitToCn(num) {
  if (num < 10) return CN_DIGITS[num];
  const tens = Math.floor(num / 10);
  const ones = num % 10;
  return (tens === 1 ? '十' : CN_DIGITS[tens] + '十') + (ones ? CN_DIGITS[ones] : '');
}
export function normalizeProfileTag(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = stripCompanionTag(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > 48 || PROFILE_STAT_LEAK_RE.test(cleaned)) return '';
  const converted = cleaned
    .replace(/[０-９]/gu, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\d{1,2}/g, (m, idx, full) => {
      const n = Number(m);
      const prev = idx > 0 ? full[idx - 1] : '';
      const next = full[idx + m.length] || '';
      if (
        n === 2 &&
        !/[第初十百千万零]/.test(prev) &&
        /[日天夜年载月个位人次遍回炉盏株枚颗粒步丈里件成半炷更刻]/.test(next)
      ) {
        return '两';
      }
      return twoDigitToCn(n);
    })
    .replace(/(?<=\S)\s*[-—–~～]+\s*(?=\S)/gu, '·')
    .replace(/·{2,}/gu, '·')
    .replace(/^·+|·+$/gu, '');
  if (/[<>0-9０-９%％+＋−-]/.test(converted)) return '';
  const len = Array.from(converted).length;
  return len >= 2 && len <= 24 ? converted : '';
}
export function normalizeProfileNote(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = stripCompanionTag(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > 96 || PROFILE_STAT_LEAK_RE.test(cleaned)) return '';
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
  if (/[<>0-9０-９%％]/.test(converted)) return '';
  const len = Array.from(converted).length;
  return len >= 8 && len <= 64 ? converted : '';
}
function parseProfileHallGrade(raw) {
  if (raw && typeof raw === 'object') {
    const g = String(raw.grade || '')
      .trim()
      .toUpperCase();
    const t = Number(raw.craftTier ?? raw.tier ?? 0);
    if (g === 'S' && Number.isInteger(t) && t >= 1 && t <= 9) return { grade: 'S', craftTier: t };
    if ((g === 'A' || g === 'B') && (!t || t === 0)) return { grade: g, craftTier: 0 };
    return null;
  }
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const sMatch = s.match(/^[Ss]\s*([1-9])$/);
  if (sMatch) return { grade: 'S', craftTier: Number(sMatch[1]) };
  const cnMatch = s.match(
    /^(?:第)?([1-9一二三四五六七八九])\s*阶(?:\s*(?:炼?丹(?:师|宗师|大师|圣|尊)|炼?器(?:师|宗师|大师|圣)|灵植(?:师|宗师|夫)|药师|医修|御兽(?:师|宗师)|驭兽(?:师|宗师)|宗师|大师|匠师))?$/,
  );
  if (cnMatch) {
    const t = Number(cnMatch[1]) || CN_DIGITS.indexOf(cnMatch[1]);
    if (t >= 1 && t <= 9) return { grade: 'S', craftTier: t };
  }
  if (/^(?:[Aa]|属性相生|相生)$/.test(s)) return { grade: 'A', craftTier: 0 };
  if (/^(?:[Bb]|静心相伴|纯战|无专长)$/.test(s)) return { grade: 'B', craftTier: 0 };
  return null;
}
function isValidAiProfile(ai) {
  if (!ai || typeof ai !== 'object' || !ai.halls || typeof ai.halls !== 'object' || !ai.tag) return false;
  return PROFILE_HALLS.every((h) => {
    const v = ai.halls[h];
    if (!v || typeof v !== 'object') return false;
    if (v.grade === 'S') return Number.isInteger(v.craftTier) && v.craftTier >= 1 && v.craftTier <= 9;
    return (v.grade === 'A' || v.grade === 'B') && v.craftTier === 0;
  });
}
export function parseManorProfileFromMessage(message) {
  const text = selectedProfileText(message);
  if (!text) return {};
  const envelopes = [...text.matchAll(/<UpdateVariable\s*>([\s\S]*?)<\/UpdateVariable\s*>/gi)];
  const body = envelopes.length ? envelopes.at(-1)[1] : text;
  const result = {};
  for (const m of body.matchAll(/<manor-?profile\s*>([\s\S]*?)<\/manor-?profile\s*>/gi)) {
    const obj = parseJsonBlock(m[1]);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
    for (const [rawName, val] of Object.entries(obj)) {
      const name = String(rawName || '').trim();
      if (!name || !val || typeof val !== 'object') continue;
      const rawHalls = val.halls;
      if (!rawHalls || typeof rawHalls !== 'object') continue;
      const halls = {};
      let ok = true;
      for (const h of PROFILE_HALLS) {
        const parsed = parseProfileHallGrade(rawHalls[h]);
        if (!parsed) {
          ok = false;
          break;
        }
        halls[h] = parsed;
      }
      if (!ok) continue;
      const tag = normalizeProfileTag(val.tag);
      if (!tag) continue;
      const note = normalizeProfileNote(val.note);
      const rawNotes = val.notes && typeof val.notes === 'object' && !Array.isArray(val.notes) ? val.notes : null;
      const hallAlias = { field: '灵药园', alchemy: '炼丹房', forge: '炼器房', pets: '灵宠房' };
      const notes = {};
      if (rawNotes) {
        for (const h of PROFILE_HALLS) {
          const hn = normalizeProfileNote(rawNotes[h] ?? rawNotes[hallAlias[h]]);
          if (hn) notes[h] = hn;
        }
      }
      result[name] = {
        halls,
        tag,
        ...(Object.keys(notes).length ? { notes } : {}),
        ...(note ? { note } : {}),
      };
    }
  }
  return result;
}

export function hasCompleteHallNotes(notes) {
  if (!notes || typeof notes !== 'object') return false;
  return PROFILE_HALLS.every((h) => typeof notes[h] === 'string' && notes[h].trim().length >= 8);
}
function buildAuditSummary(state, stat, name) {
  const { source, row, spouse, person, jade } = localRecord(stat, name);
  const old = own(state.companionProfiles, name) || {};
  const lore = readCompanionLore(name);
  const beauty = own(stat.绝色榜, name);
  const live = source === '玉简' ? old.live || {} : liveProfile(stat, name);
  const segments = [];
  const push = (label, raw, max = 90) => {
    const t = compact(raw, max);
    if (!t) return;
    if (segments.some((x) => x.includes(t))) return;
    segments.push(label ? `${label}：${t}` : t);
  };
  // Never include 绝色榜.群芳谱 gossip; only trusted fields & truncated lore body.
  push('头衔', live.title || beauty?.头衔 || lore.title, 36);
  const entity = spouse || person || {};
  push('背景', entity.背景 ?? entity.描述 ?? live.background, 96);
  push('灵根体质', [entity.灵根, entity.体质, entity.种族].filter(Boolean).join('、'), 48);
  push('神通', entity.神通, 54);
  if (lore.body) push('档案', lore.body, 110);
  if (source === '玉简' && jade?.关系) push('玉简关系', jade.关系, 36);
  const scan = old.chatEvidence || (!lore.body ? recentMemo(name, stat) : '');
  if (scan) push('近闻', scan, 72);
  const joined = segments.join('；');
  if (!joined) return '设定简略，依已知剧情与常理审定。';
  return joined.length <= 180 ? joined : phrase(joined, 180);
}
export function collectPendingProfileAuditBatch(state, stat) {
  const seatedNames = PROFILE_HALLS.map((h) => state?.hallCompanions?.[h]?.name).filter(Boolean);
  const spouseNames = Object.keys(stat?.道侣 || {});
  const personNames = Object.keys(stat?.人物 || {}).sort((a, b) => {
    const sa = Number(stat.人物[a]?.好感 ?? stat.人物[a]?.好感度) || 0;
    const sb = Number(stat.人物[b]?.好感 ?? stat.人物[b]?.好感度) || 0;
    return sb - sa;
  });
  const ordered = [...new Set([...seatedNames, ...spouseNames, ...personNames])];
  const batch = [];
  for (const name of ordered) {
    const presence = companionPresence(stat, name);
    if (!presence) continue;
    const prof = companionProfile(state, stat, name);
    const curRank = rankOf(prof.who.realm);
    const saved = own(state?.companionProfiles, name) || {};
    const ai = saved.aiProfile;
    const needsFirst = !isValidAiProfile(ai);
    const needsRealmReaudit = !needsFirst && curRank > 0 && ai.auditedRank !== curRank;
    const needsNotesUpgrade =
      !needsFirst && !needsRealmReaudit && Boolean(ai?.note) && !hasCompleteHallNotes(ai?.notes);
    if (!needsFirst && !needsRealmReaudit && !needsNotesUpgrade) continue;
    const attemptPhase = needsNotesUpgrade ? `${curRank}:notes4` : String(curRank);
    const attempts = saved.profileAuditAttempts;
    if (
      attempts &&
      String(attempts.phase ?? attempts.rank) === attemptPhase &&
      (Number(attempts.count) || 0) >= MAX_PROFILE_AUDIT_ATTEMPTS
    ) {
      continue;
    }
    const baseTier = curRank >= 10 ? 9 : curRank > 0 ? Math.min(8, curRank) : 0;
    batch.push({
      name,
      realm: prof.who.realm,
      rank: curRank,
      attemptPhase,
      needsNotesUpgrade,
      baseTier,
      presence,
      source: prof.who.source,
      summary: buildAuditSummary(state, stat, name),
    });
    if (batch.length >= MAX_PROFILE_AUDIT_BATCH) break;
  }
  return batch;
}
export function buildProfileAuditPrompt(state, stat, batch = null) {
  const list = Array.isArray(batch) ? batch.slice(0, MAX_PROFILE_AUDIT_BATCH) : collectPendingProfileAuditBatch(state, stat);
  if (!list.length) return '';
  const shape = Object.fromEntries(
    list.map((item) => [
      item.name,
      {
        halls: { field: 'B', alchemy: 'B', forge: 'B', pets: 'B' },
        tag: '四至十四字古风判词',
        notes: {
          field: '十六至三十四字灵药园未入席专属识人评语',
          alchemy: '十六至三十四字炼丹房未入席专属识人评语',
          forge: '十六至三十四字炼器房未入席专属识人评语',
          pets: '十六至三十四字灵宠房未入席专属识人评语',
        },
      },
    ]),
  );
  return [
    '【洞天识鉴 · 伴修百艺静默终审】仅供面板后台定阶，正文、对白及心声严禁提及审定、定阶、品阶码或任何数值；严禁在 <JSONPatch> 中修改道侣.背景、人物.描述或新增仙庄字段。',
    '逐人依据下列真实设定（勿轻信挂名虚衔或市井传闻），为四殿分别评定唯一代码：field（灵植/药理医道）、alchemy（炼丹）、forge（炼器/铸剑/炼灵/机关阵器）、pets（御兽/虫群/妖族统御）。',
    '定阶规则："S1"～"S9" 表示确属该殿专职百艺宗匠（设定明载几阶直取该阶；未载品阶按境界基准阶：炼气1/筑基2/金丹3/元婴4/化神5/炼虚6/合体7/大乘渡劫8/仙界五境9，本人执掌宗主或峰主或身怀绝世逆天天赋圣体可加一阶，仅系亲传弟子无绝世天赋不得虚加，兼修学徒减一阶；隐世大能按真实隐匿造诣定阶；挂名虚职、不通此道、逢炼必炸者严禁判S，一律判"B"或仅灵根相合判"A"）；"A" 表示非专职但灵根/神通/剑意/阵法/妖脉相生契合；"B" 表示纯战或无关体系静心相伴。',
    'tag 写 4～14 字古风识鉴短签（概括真实底蕴，禁阿拉伯数字、百分比、<> 及正负号）；notes 按 field/alchemy/forge/pets 四殿分别写 16～34 字未入席专属识人评语（将该角色真实身世、功法、灵根或性情分别与【灵药园草木润养 / 炼丹房炉火守关 / 炼器房淬器铭纹 / 灵宠房豢兽安灵】结合，四殿切入点与措辞须各不相同，严禁四殿雷同复读，严禁写成已经在殿内干活的动作，禁数字与百分比）。',
    ...list.map(
      (x) =>
        `- ${x.name}（${x.realm}${x.baseTier ? '，境界基准' + CN_DIGITS[x.baseTier] + '阶' : ''}）：${x.summary}`,
    ),
    '仅在回复最末的 <UpdateVariable> 内，紧随 </JSONPatch> 之后、</UpdateVariable> 之前（若同时有 <ManorWhisper> 则并列放置），输出一行合法 JSON，替换下方示例值：',
    '<ManorProfile>' + JSON.stringify(shape) + '</ManorProfile>',
  ].join('\n');
}
export function recordProfiles(state, stat, message, attemptedBatch = []) {
  const incoming = parseManorProfileFromMessage(message);
  const attemptedByName = new Map((attemptedBatch || []).filter((x) => x?.name).map((x) => [x.name, x]));
  let changed = false;
  for (const item of attemptedBatch || []) {
    const name = item?.name;
    if (!name) continue;
    const got = incoming[name];
    // 若本次专门为了补齐四殿 notes 而发起升级重审，但模型仍未给出完整 notes，计入防死循环尝试次数
    const upgradeMissed = Boolean(item.needsNotesUpgrade && (!got || !hasCompleteHallNotes(got.notes)));
    if (got && !upgradeMissed) continue;
    const old = own(state.companionProfiles, name) || {};
    const prev = old.profileAuditAttempts;
    const rank = Number.isInteger(item.rank) ? item.rank : 0;
    const phase = String(item.attemptPhase ?? rank);
    const count =
      prev && String(prev.phase ?? prev.rank) === phase
        ? Math.min(MAX_PROFILE_AUDIT_ATTEMPTS, (Number(prev.count) || 0) + 1)
        : 1;
    if (!prev || String(prev.phase ?? prev.rank) !== phase || prev.count !== count) {
      saveProfile(state, name, { ...old, profileAuditAttempts: { rank, phase, count } });
      changed = true;
    }
  }
  for (const [name, audited] of Object.entries(incoming)) {
    if (!companionPresence(stat, name)) continue;
    const prof = companionProfile(state, stat, name);
    const curRank = rankOf(prof.who.realm);
    const old = own(state.companionProfiles, name) || {};
    const prev = old.aiProfile;
    const sameRankPrev = prev?.auditedRank === curRank ? prev : null;
    const mergedNotes = {
      ...(sameRankPrev?.notes || {}),
      ...(audited.notes || {}),
    };
    const hasNotes = Object.keys(mergedNotes).length > 0;
    const nextNote = audited.note || (sameRankPrev?.note || '');
    const same =
      prev &&
      prev.auditedRank === curRank &&
      prev.tag === audited.tag &&
      (prev.note || '') === nextNote &&
      JSON.stringify(prev.notes || {}) === JSON.stringify(mergedNotes) &&
      JSON.stringify(prev.halls) === JSON.stringify(audited.halls);
    const batchItem = attemptedByName.get(name);
    const keepUpgradeCounter = Boolean(batchItem?.needsNotesUpgrade && !hasCompleteHallNotes(mergedNotes));
    if (same && (!old.profileAuditAttempts || keepUpgradeCounter)) continue;
    const next = {
      ...old,
      aiProfile: same
        ? prev
        : {
            auditedRank: curRank,
            halls: audited.halls,
            tag: audited.tag,
            ...(hasNotes ? { notes: mergedNotes } : {}),
            ...(nextNote ? { note: nextNote } : {}),
            updatedAt: Date.now(),
          },
    };
    if (!keepUpgradeCounter) {
      delete next.profileAuditAttempts;
    }
    saveProfile(state, name, next);
    changed = true;
  }
  return changed;
}
