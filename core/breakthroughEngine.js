import { BREAKTHROUGH_RECIPES } from './manorData.js';
import {
  bagItem,
  heartGain,
  order,
  people,
  rankOf,
  realms,
  requireThat,
  usableBag,
} from './featureCommon.js';

export const pillRanges = [
  [800, 1500, 1],
  [80, 150, 100],
  [800, 1500, 100],
  [50, 100, 10000],
  [300, 600, 10000],
  [10, 30, 1000000],
  [40, 80, 1000000],
  [100, 500, 1000000],
];
export function pillIndex(name) {
  const clean = String(name)
    .trim()
    .replace(/^(?:[【「（(]?(?:[一二三四五六七八1-8]阶|[下中上极]品|完美|无瑕)[】」）)]?[\s·]*)+/, '')
    .replace(/[（(【](?:[下中上极]品|[一二三四五六七八1-8]阶|一枚|单颗)[）)】]$/, '')
    .replace(/^[【「]|[】」]$/g, '');
  return BREAKTHROUGH_RECIPES.findIndex((x) => x.name === (clean === '结金丹' ? '凝金丹' : clean));
}
export const nonProduct = /丹方|丹渣|废丹|丹衣|仿品|假丹|丹药残片|药引而非|空瓶|已失效|过期失效/;
const arrays = [
  ['遮息小阵', 1, 1, 10],
  ['护园灵阵', 3, 2, 100],
  ['护山大阵', 5, 3, 1000],
  ['镇界玄阵', 7, 4, 10000],
  ['太初护道阵', 9, 5, 100000],
];
const num = (n) => Math.min(100, Math.max(0, Number(n) || 0));
function nextStep(realm) {
  const rank = rankOf(realm);
  const prefix = realms[rank - 1];
  const unknown = { kind: '待辨境界', next: '依当前道途与原卡判定', index: -1 };
  if (rank >= 10) return {kind:'已入仙界道境',next:'依仙界道途参悟',index:-1};
  if (!rank || !realm.replace(/^练气/,'炼气').startsWith(prefix) || /妖族|妖修/.test(realm)) return unknown;
  if (rank === 9) return { kind: '飞升天劫', next: '渡九重飞升劫', index: 7 };
  if (rank === 1) {
    const m = realm.match(/^(?:炼|练)气(?:期)?\s*第?(10|[1-9一二三四五六七八九十])\s*层/);
    const n = m ? +m[1] || '零一二三四五六七八九十'.indexOf(m[1]) : /圆满/.test(realm) ? 10 : 0;
    if (!n) return unknown;
    if (n < 10) return { kind: '小境界', next: '炼气' + '零一二三四五六七八九十'[n + 1] + '层', index: -1 };
  } else if (!/圆满/.test(realm)) {
    const i = ['初期', '中期', '后期'].findIndex((x) => realm.includes(x));
    return i < 0 ? unknown : { kind: '小境界', next: prefix + ['中期', '后期', '圆满'][i], index: -1 };
  }
  if (rank === 8) return { kind: '飞升备药', next: '修为再满入渡劫期', index: 7 };
  return { kind: '大境界天堑', next: realms[rank] + '初期', index: rank - 1 };
}
function aidOf(name, it) {
  const text = name + ' ' + it.描述;
  if (nonProduct.test(name) || pillIndex(name) >= 0 || /茶具|茶壶|茶树苗|种子|茶杯|丹炉/.test(name))
    return null;
  if (/灵茶|悟道茶|凝神茶|定心茶/.test(text)) return { name, heart: /上品|上等|极品/.test(text) ? 3 : 2 };
  if (!/丹|丸/.test(name) || !/护脉|定心|凝神|安神|宁心|稳固道心/.test(text)) return null;
  const strong = /极品/.test(text) && /护脉/.test(text);
  return { name, strong, heart: strong ? 5 : /上品|极品/.test(text) ? 4 : 3 };
}
export function guardView(state, stat) {
  const h = stat.主角 || {},
    realm = String(h.境界 || '境界未明').trim();
  const step = nextStep(realm),
    { kind, index } = step;
  const heart = num(h.道心),
    cultivation = num(h.修为);
  const heartName =
    heart >= 76 ? '磐石之志' : heart >= 51 ? '澄澈之心' : heart >= 26 ? '初窥门径' : '凡心未定';
  const checks = [],
    check = (status, text) => checks.push({ status, text });
  const prep = kind === '飞升备药',
    flying = kind === '飞升天劫';
  const recipe = BREAKTHROUGH_RECIPES[index],
    bag = usableBag(state, stat);
  const held =
    recipe &&
    bag.find(
      ([name, it]) =>
        pillIndex(name) === index &&
        !nonProduct.test(name) &&
        !/已失效|仿品|空瓶|仅为丹方|废丹/.test(it.描述 || ''),
    )?.[0];
  if (kind === '已入仙界道境') check('ok','已入仙界道境，依原卡仙界规则判定，不调用凡界破境丹方。');
  else if (kind === '待辨境界') check('warn', '当前道途或阶段未明确，暂不推断丹方、免检或突破结果。');
  else if (prep) check('warn', '大乘大圆满修为再满后依原卡入渡劫。此处仅提前备药，入渡劫不扣仙丹。');
  else if (flying) check('warn', '渡劫无小境界。依原卡飞升条件服仙丹，引动九重飞升劫。');
  else
    check(
      cultivation === 100 ? 'ok' : 'bad',
      cultivation === 100 ? '修为已满。' : '修为未满强冲必走火反噬，禁止抽签。',
    );
  if (recipe) {
    if (held) check('ok', '已持有' + held + '。' + (prep ? '留待飞升。' : '冲关时仍须实际服食。'));
    else
      check(
        prep ? 'warn' : 'bad',
        prep ? '尚未备妥渡劫仙丹。' : 'v5.6 铁律 · 无专属破境丹强冲 100% 根基反噬。尚缺' + recipe.name + '。',
      );
    if (index >= 4) check('warn', '自冲击炼虚起须领悟相应天地法则，请据实际剧情核实。');
  }
  if (kind === '小境界') {
    const root = JSON.stringify(h.灵根 ?? '').replace(/未达天品|非天品|不是天品/g, '');
    const talent = /天品|绝世道体/.test(root) || /绝世道体/.test(String(h.体质 || ''));
    check(
      talent && cultivation === 100 ? 'ok' : 'warn',
      talent
        ? '天品灵根或同级绝世道体须确认有效，修为满后小境界免检。'
        : '仅有效天品灵根或同级绝世道体满修为免检，其余按原卡抽签。',
    );
  }
  check(
    heart <= 25 ? 'bad' : heart >= 51 ? 'ok' : 'warn',
    heart <= 25
      ? '道心不稳，存在走火与降档风险。'
      : heart >= 76
        ? '磐石之志，可作强力改签依据。'
        : heart >= 51
          ? '澄澈之心，可作改签依据。'
          : '道心尚未达到正向改签门槛。',
  );
  const shield = state.facilities?.field?.shield;
  const tier = +(shield?.equipped ? shield.equipped.tier || 1 : shield?.tier || 1);
  const resonance = Math.min(...['field', 'alchemy', 'forge', 'pets'].map((k) => state.buildings?.[k] || 1));
  const available = arrays.flatMap(([name, t, r, costLow], i) =>
    tier >= t && resonance >= r ? [{ level: i + 1, name, costLow }] : [],
  );
  const aids = bag
    .map(([n, it]) => aidOf(n, it))
    .filter(Boolean)
    .map((a) => ({ ...a, baseHeart: a.heart, heart: heartGain(state, h, a.heart) }));
  if (state.heartRebuilding || h.道心 === 0)
    check('warn', '道心归零时仙庄不能代为重建。重建后，仙庄道心恢复永久减半。');
  return {
    realm,
    ...step,
    cultivation,
    heart,
    heartName,
    checks,
    recipeId: recipe?.id || '',
    pill: recipe?.name || '',
    held: held || '',
    arrays: available,
    aids,
    guards: people(stat, 71),
    tier,
    resonance,
    advice:
      '护园禁制' +
      tier +
      '阶 · 共鸣' +
      resonance +
      '阶。护山大阵及以上完整布设、极品护脉丹、强者或至诚道侣实际出手可作依据。仅负面签合计可升一至两档，暗伤、险地无护或凡心未定可降一档。筹备不保证破境。',
  };
}
export function makeGuard(state, stat, { level = 0, aid = '', guard = '' }) {
  requireThat(!state.guardPlan, '本轮已有护道筹备，请先撤回原单');
  const view = guardView(state, stat);
  const array = view.arrays.find((x) => x.level === Number(level));
  const tea = view.aids.find((x) => x.name === aid);
  const ally = view.guards.find((x) => x.name === guard);
  requireThat(Number(level) === 0 || array, '护园禁制或共鸣不足');
  requireThat(!aid || tea, '缺少所选辅助物');
  requireThat(!guard || ally, '护道人已离开或关系不足');
  requireThat(array || tea || ally, '请至少选择一项筹备');
  const heart = view.heart === 0 ? 0 : Math.min(tea?.heart || 0, 100 - view.heart);
  const reserve = view.kind === '飞升备药' ? '' : view.held;
  const narrative =
    [
      array && '开启' + array.name + '隔绝外扰',
      tea && '取用' + aid + '凝神',
      ally && '邀' + guard + '入庄护法，是否出手依实情而定',
    ]
      .filter(Boolean)
      .join('，') + '。仅筹备，须待道主明确冲关。';
  const details = [
    '依词条176、223、102、105、367。' +
      view.realm +
      ' → ' +
      view.next +
      '。修为' +
      view.cultivation +
      '，筹备前道心' +
      view.heart +
      '，辅助道心+' +
      heart +
      '（仙庄结算，勿重复）。',
    ...view.checks.map((c) => c.text),
    view.advice,
    '若先完成筹备且期间没有其他变化，按服用后道心' +
      (view.heart + heart) +
      '核对51与76的门槛，以冲关当时实况为准。筹备前的诊断不得替代实际判定。',
    array ? array.name + (array.level >= 3 ? '须实际布成才算完整护法大阵。' : '仅作基础遮护。') : '',
    tea?.strong ? '已选极品护脉辅助丹。' : '',
    ally ? [guard, ally.source, ally.realm, ally.stage].join(' · ') + '。受邀不等于实际强者护法。' : '',
    '先核实当下修为、实际服丹及法则。未满足强冲走原卡反噬，不抽签；天品免检只适用修为已满的小境界。符合抽判条件时仅用原卡基础签，绝、大凶、平、中吉、大吉，按实情修正，再区分大小境界结算。主丹仅实际服用时由剧情扣一次，未冲关不判突破。',
  ]
    .filter(Boolean)
    .join('\n');
  return order('guard_prepare', '洞天护道 · ' + view.realm, {
    level: Number(level),
    aid,
    guard,
    realm: view.realm,
    reserve,
    costLow: array?.costLow || 0,
    items: tea ? [bagItem(aid)] : [],
    heart,
    baseHeart: view.heart > 0 && view.heart < 100 ? tea?.baseHeart || 0 : 0,
    narrative,
    details,
  });
}
