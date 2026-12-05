// Shared by the four views, replay validation and the offline host. All inputs are plain data.
export function requireThat(ok, message) {
  if (!ok) throw new Error(message);
}

export function order(type, label, payload) {
  return {
    type,
    label,
    category: 'manor',
    payload: {
      costLow: 0,
      incomeLow: 0,
      maximumUnitLow: 1,
      items: [],
      narrative: '',
      details: '',
      ...payload,
    },
  };
}

// Draws depend on the effective turn and the relevant item, never a render or a queue ID.
export function draw(key) {
  let h = 2166136261;
  for (const c of String(key)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function turnKey(state, stat) {
  return JSON.stringify([stat?.主角?.姓名, state.eventState?.turn || 0, stat?.世界?.当前时间]);
}

export const realms = ['炼气', '筑基', '金丹', '元婴', '化神', '炼虚', '合体', '大乘', '渡劫'];
export function rankOf(realm) {
  const s = String(realm || '')
    .trim()
    .replace(/^练气/, '炼气');
  const immortal = ['真仙', '金仙', '玄仙', '仙帝', '超脱'].findIndex((r) => s.startsWith(r));
  if (immortal >= 0) return 10 + immortal;
  if (s.startsWith('半步超脱')) return 13;
  const human = realms.findIndex((r) => s.startsWith(r));
  if (human >= 0) return human + 1;
  const beast = /凶兽|灵兽|妖兽|妖王|妖皇|妖尊|妖圣|妖帝/.exec(s)?.[0];
  const tier =
    s.match(
      /^(?:妖族|妖修|大妖)?\s*([一二三四五六七八九1-9])阶(?!丹师|炼丹|炼器|器师|御兽师|灵植师|法器|灵药|丹药|阵师)/,
    ) ||
    ((beast || /大妖/.test(s)) && s.match(/([一二三四五六七八九1-9])阶/));
  if (tier) return +tier[1] || '零一二三四五六七八九'.indexOf(tier[1]);
  return ['凶兽', '灵兽', '妖兽', '妖王', '妖皇', '妖尊', '妖圣', '妖帝'].indexOf(beast) + 1;
}
export const bagItem = (name, qty = 1) => ({ source: 'bag', name, qty });
export function slotted(state, name) {
  return Object.values(state.facilities || {}).some((slots) =>
    Object.values(slots).some((s) => s.equipped?.name === name),
  );
}
export function usableBag(state, stat) {
  return Object.entries(stat?.主角?.储物袋 || {}).filter(
    ([name, it]) =>
      Number.isSafeInteger(+it?.数量) &&
      +it.数量 > 0 &&
      !slotted(state, name) &&
      !/令牌|任务物品|身份凭证|不可消耗|不可赠送|已失效|废丹/.test(name + ' ' + (it.描述 || '')) &&
      !/^(?:下|中|上|极)品灵石$/.test(name),
  );
}
export function relationStage(n) {
  return n >= 100 ? '至诚羁绊' : n >= 71 ? '信任期' : n >= 41 ? '松动期' : '试探期';
}

// 词条 176。只记本分支确实见过的道心归零，半点余数不写进原卡。
export function observeHeart(state, hero) {
  if (hero?.道心 === 0 || /道心曾归零|道心归零|重建道心|道心重建/.test(String(hero?.状态 || '')))
    state.heartRebuilding = true;
}
export function heartGain(state, hero, base, commit = false) {
  if (commit) observeHeart(state, hero);
  if (!(hero?.道心 > 0 && hero.道心 < 100) || /走火入魔|道心崩/.test(String(hero.状态 || ''))) return 0;
  const half = state.heartRebuilding || /道心曾归零|道心归零|重建道心|道心重建/.test(String(hero.状态 || ''));
  const points = half ? base + (state.heartHalf || 0) : base;
  const gain = Math.min(100 - hero.道心, half ? Math.floor(points / 2) : points);
  if (commit) {
    state.heartHalf = half && hero.道心 + gain < 100 ? points % 2 : 0;
    hero.道心 += gain;
  }
  return gain;
}
export function present(person) {
  return Boolean(
    person &&
      (person.生命 == null || Number(person.生命) > 0) &&
      !/陨落|死亡|身死|神魂俱灭|失踪|昏迷|被囚|失联|闭死关|重伤垂危|走火入魔|远行未归|不在场|无法出席|敌对|决裂|背叛|死仇/.test(
        person.状态 || '',
      ),
  );
}
export function people(stat, minimum = 60) {
  const rows = [];
  for (const source of ['道侣', '人物']) {
    for (const [name, person] of Object.entries(stat[source] || {})) {
      if (!present(person) || (source === '人物' && Object.hasOwn(stat.道侣 || {}, name))) continue;
      const score = Number(source === '道侣' ? person.亲密 : (person.好感 ?? person.好感度)) || 0;
      if (source === '人物' && score < minimum) continue;
      rows.push({
        name,
        source,
        score,
        realm: person.境界 || '境界未明',
        stage: source === '道侣' ? '道侣' : relationStage(score),
      });
    }
  }
  return rows;
}
export function rewardFriend(stat, name) {
  const who = people(stat, 0).find((p) => p.name === name);
  if (!who) return;
  const person = stat[who.source][name];
  const partner = who.source === '道侣';
  const value = Math.min(100, who.score + 2);
  person[partner ? '亲密' : '好感'] = value;
  if (!partner) person.关系阶段 = relationStage(value);
  const contact = stat.玉简?.[name];
  if (contact) {
    contact.好感度 = value;
    contact.关系 = partner ? '道侣' : person.关系阶段;
    if (person.境界) contact.境界 = person.境界;
  }
}
