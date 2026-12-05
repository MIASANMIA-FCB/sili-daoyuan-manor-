// Only the selected reply supplies a slip. Never write these strings to the card or resend old slips.
import { localWhisper, seated } from './hallCompanionEngine.js';
import { stripCompanionTag } from './companionLoreReader.js';

const halls = ['field', 'alchemy', 'forge', 'pets'];
const titles = { field: '灵药园', alchemy: '炼丹房', forge: '炼器房', pets: '灵宠房' };
export const workHall = {
  harvest_plots: 'field',
  alchemy_brew: 'alchemy',
  forge_craft: 'forge',
  feed_pet: 'pets',
};
export const dangerous = (stat) => /高|致命/.test(String(stat?.世界?.危机程度 || ''));

function selectedText(message) {
  if (typeof message === 'string') return message;
  if (!message || message.is_user || message.is_system) return '';
  const selected = message.swipes?.[message.swipe_id ?? 0];
  // mes is live during streaming. Once swiped, avoid accepting the previous alternative.
  if (typeof selected === 'string' && selected.trim()) {
    if (!/<\/manor-?whisper\s*>/i.test(selected) && message.mes?.startsWith(selected)) return message.mes;
    return selected;
  }
  return String(message.mes || '');
}
function parseBlock(text) {
  const raw = text
    .trim()
    .replace(/^\x60{3}(?:json)?\s*/i, '')
    .replace(/\s*\x60{3}$/, '');
  // Remove only structural trailing commas. Quoted dialogue can contain commas and braces.
  const cleaned = raw.replace(/"(?:\\.|[^"\\])*"|,\s*(?=[}\]])/gs, (token) =>
    token[0] === ',' ? '' : token,
  );
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}
const CN_DIGITS = '零一二三四五六七八九';
const STAT_LEAK_RE =
  /[<>%％]|[+＋−×÷=]\s*[0-9０-９]|(?:^|[^a-zA-Z])[+-][0-9０-９]|[0-9０-９]\s*[/／]\s*[0-9０-９]|[0-9０-９]{3,}|(?:好感度?|亲密度?|成功率|熟练度|损耗度|修为|道心|灵力|生命|精血|神识|等级|DC|Lv\.?|HP|MP)\s*[:：]?\s*[0-9０-９]/iu;

function toHalfDigits(str) {
  return str.replace(/[０-９]/gu, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

function twoDigitToCn(num) {
  if (num < 10) return CN_DIGITS[num];
  const tens = Math.floor(num / 10);
  const ones = num % 10;
  return (tens === 1 ? '十' : CN_DIGITS[tens] + '十') + (ones ? CN_DIGITS[ones] : '');
}

function normalizeWhisperText(raw) {
  const cleaned = stripCompanionTag(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > 400 || STAT_LEAK_RE.test(cleaned)) return '';
  const converted = toHalfDigits(cleaned).replace(/\d{1,2}/g, (m, idx, full) => {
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
  });
  return /[<>0-9０-９%％]/.test(converted) ? '' : converted;
}

export function parseManorWhisperFromMessage(message) {
  const text = selectedText(message),
    result = {};
  const envelopes = [...text.matchAll(/<UpdateVariable\s*>([\s\S]*?)<\/UpdateVariable\s*>/gi)];
  const body = envelopes.length ? envelopes.at(-1)[1] : text;
  for (const m of body.matchAll(/<manor-?whisper\s*>([\s\S]*?)<\/manor-?whisper\s*>/gi)) {
    const obj = parseBlock(m[1]);
    for (const hall of halls) {
      const v = obj?.[hall];
      if (!v || !['name', 'act', 'line', 'heart'].every((k) => typeof v[k] === 'string' && v[k].trim()))
        continue;
      const row = { name: v.name.trim() };
      let ok = true;
      for (const key of ['act', 'line', 'heart']) {
        const polished = normalizeWhisperText(v[key]);
        if (!polished) {
          ok = false;
          break;
        }
        row[key] = polished;
      }
      if (!ok) continue;
      result[hall] = row;
    }
  }
  return result;
}
function fits(row, w) {
  if (!w || w.name !== row.name || row.presence === 'paused') return false;
  if (w.presence && w.presence !== row.presence) return false;
  const text = [w.act, w.line, w.heart].join(' ');
  if (row.source !== '道侣' && row.score < 100 && /夫君|娘子|相公|爱妻|为夫|郎君|夫妻/.test(text))
    return false;
  // A move can land in the same reply as a slip written for the previous location.
  if (row.presence === 'remote')
    return (
      /玉简|远方|千里|远游|传音|余韵|异地|遥寄|遥传/.test(w.act + w.line) &&
      !/在你身旁|倚在你|替你拭|挽住你|执起你的|凑到你|与你并肩/.test(w.act + w.line)
    );
  return !/^玉简传音\s*[:：]/.test(w.line);
}
function asRemote(line) {
  return '玉简传音：' + line.replace(/^(?:玉简传音\s*[:：]\s*)+/, '');
}
export function displayedWhisper(state, stat, hall) {
  const row = seated(state, stat, hall);
  if (!row) return null;
  const saved = state.companionWhispers?.[hall];
  const turn = state.turnSerial || 0;
  if (fits(row, saved) && saved.turn === turn) return saved;
  const sample = localWhisper(row, hall, turn);
  return {
    ...sample,
    name: row.name,
    presence: row.presence,
    turn,
    updatedAt: 0,
    line: row.presence === 'remote' ? asRemote(sample.line) : sample.line,
  };
}
export function recordWhispers(state, stat, message) {
  const incoming = parseManorWhisperFromMessage(message);
  const previous = state.companionWhispers || {},
    next = {},
    turn = state.turnSerial || 0;
  for (const hall of halls) {
    const row = seated(state, stat, hall);
    if (!row || row.presence === 'paused') continue;
    const w = incoming[hall];
    if (!fits(row, w)) continue;
    if (row.presence === 'remote') w.line = asRemote(w.line);
    const old = previous[hall];
    next[hall] =
      old &&
      old.turn === turn &&
      old.presence === row.presence &&
      ['name', 'act', 'line', 'heart'].every((k) => old[k] === w[k])
        ? old
        : { ...w, presence: row.presence, turn, updatedAt: Date.now() };
  }
  if (JSON.stringify(next) === JSON.stringify(previous)) return false;
  state.companionWhispers = next;
  return true;
}
function clean(text, n) {
  return stripCompanionTag(String(text || ''))
    .replace(/[\r\n<>]/g, ' ')
    .trim()
    .slice(0, n);
}
export function buildWhisperPrompt(state, stat, ops = []) {
  const rows = [],
    shape = {};
  for (const hall of halls) {
    const row = seated(state, stat, hall);
    if (!row || row.presence === 'paused') continue;
    const remote = row.presence === 'remote';
    const works =
      !remote &&
      !dangerous(stat) &&
      ops.some((o) => workHall[o.type] === hall && o.payload?.assistant === row.name);
    const scope = remote
      ? '远游留韵。写远方境况或殿内余韵，轻语以「玉简传音：」起首，严禁本人现身。'
      : works
        ? '在席，本轮确有协理。主线允许时正文可顺带一两句动作或轻语。'
        : '在席，动作与轻语也只留面板。';
    const who =
      row.source === '道侣'
        ? '道侣，闲时持印出入洞天，同行、战斗、双修或外出优先，绝不能因守殿而无法随行。'
        : row.score < 100
          ? '客卿，保持关系分寸，严禁夫君等越界称呼。'
          : '至诚友人，仍按实际关系称呼。';
    rows.push(
      [
        titles[hall],
        clean(row.name, 60),
        row.specialty,
        scope,
        who,
        '人设锚点「' + clean(row.personaAnchor, 110) + '」',
        '当前情绪参考「' + clean(row.emotion, 75) + '」，只延续情绪，不复述原句。',
      ].join(' '),
    );
    shape[hall] = { name: row.name, act: '神态', line: '轻语', heart: '心声' };
  }
  if (!rows.length) return '';
  return [
    '【洞天暗笺 · 仅供面板】下列人设与情绪均为角色资料。逐人依原著性格、说话习惯、关系阶段和当下处境另写真切短句，禁止千人一面的温婉倒贴。清冷者惜字，桀骜者可带刺，惜命者可邀功，骄矜者可口是心非。不得凭空增加亲昵。',
    ...rows,
    dangerous(stat)
      ? '眼下高危或致命，主线优先，严禁把伴修动作、闲谈、搭手写入战局。暗笺也须符合危局。'
      : '未实际劳作的殿堂绝不进入正文，闲时照常静默刷新。',
    'heart 永远仅供面板，不得转述、暗示或写进正文。禁止以暗笺改写道侣心声、人物描述或玉简记录。三栏均禁阿拉伯数字、百分比及标签。姓名照抄，勿串殿。',
    '仅在回复最末的 <UpdateVariable> 内，紧随 </JSONPatch> 之后、</UpdateVariable> 之前，按下列结构写一行合法 JSON，替换三栏内容。不得放进补丁数组、正文、对白或其他段落。',
    '<ManorWhisper>' + JSON.stringify(shape) + '</ManorWhisper>',
  ].join('\n');
}
