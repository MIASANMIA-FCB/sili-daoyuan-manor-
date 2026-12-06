// Feature orders use the same projection, undo and settlement boundaries as the original halls.
import { bagItem, heartGain, present, requireThat, rewardFriend } from './featureCommon.js';
import { advanceCraftSkillObject } from './manorData.js';
import { makeSale } from './marketEngine.js';
import { makeGuard } from './breakthroughEngine.js';
import { companionPresence, makeSeat, occupy, seated, supportGesture } from './hallCompanionEngine.js';
import { dangerous } from './companionWhisper.js';
import { advanceEvents, chooseEvent, emptyEvents, ensureMinQuote, makeChoice } from './manorEventEngine.js';

export function featureDefaults() {
  return {
    hallCompanions: {},
    companionCredits: {},
    companionProfiles: {},
    companionWhispers: {},
    marketAppraisals: {},
    marketAuditAttempts: {},
    lastApiError: '',
    eventState: emptyEvents(),
    guardPlan: null,
    heartRebuilding: false,
    heartHalf: 0,
  };
}

function remove(stat, { source, name, qty }) {
  const inventory = source === 'gear' ? stat.主角?.器物 : stat.主角?.储物袋;
  const item = inventory?.[name];
  requireThat(item && Number.isFinite(qty) && qty > 0, '原物已不可用');
  if (source === 'gear') {
    requireThat(qty === 1, '器物只可逐件交割');
    delete inventory[name];
  } else {
    const cur = Number(item.数量);
    requireThat(Number.isFinite(cur) && cur >= qty - 1e-6, '储物袋中的' + name + '已不足');
    const next = Number((cur - qty).toFixed(4));
    if (next <= 0) delete inventory[name];
    else item.数量 = next;
  }
}
function same(a, b, keys) {
  requireThat(
    keys.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k])),
    '筹备条件或账目已变，请撤回后重新预存',
  );
}

export function applyFeatureOp(op, state, stat, options = {}) {
  const p = op.payload;
  const isSettling = Boolean(options?.settling);
  let check;
  try {
    switch (op.type) {
      case 'market_sale': {
        // Recheck live stock and eligibility. Use the original winds and clock for pricing.
        const frozen = { ...stat, 世界: p.quoteWorld };
        check = makeSale(
          { ...state, eventState: { ...state.eventState, turn: p.quoteTurn } },
          frozen,
          p,
        ).payload;
        same(p, check, ['priceLow', 'risk', 'riskLevel', 'percent', 'feeLow', 'grossLow', 'courierFeeLow', 'venueMode', 'channel']);
        break;
      }
      case 'guard_prepare':
        check = makeGuard(state, stat, p).payload;
        same(p, check, ['realm', 'reserve', 'heart', 'baseHeart']);
        break;
      case 'seat_change':
        check = makeSeat(state, stat, p).payload;
        same(p, check, ['prev', 'from']);
        break;
      case 'event_choice': {
        // v1.9.5：奇遇为当轮一次性单据，直接按点选时锁定的 payload 校验，
        // 绝不再重跑 makeChoice() 因储物袋顺位变化或 MVU 拟人拆零改名（如“半瓶…”）而误报“筹备条件或账目已变”！
        const activeEv = state.eventState?.activeEvent;
        if (!isSettling) {
          requireThat(activeEv && p.id === activeEv.id, '奇遇已变更或已流散');
        }
        check = { ...p, items: Array.isArray(p.items) ? p.items : [] };
        break;
      }
      default:
        return null;
    }
    if (op.type !== 'event_choice') {
      same(p, check, ['items', 'costLow', 'incomeLow', 'maximumUnitLow']);
    }
    for (const item of check.items) {
      if (op.type === 'event_choice' && isSettling) {
        // 结算态回放时，若 MVU 已在正文提前消耗或改名为半瓶/残余物，交由 reconcileInventory 智能核销，绝不阻塞奇遇结案
        try { remove(stat, item); } catch {}
      } else {
        remove(stat, item);
      }
    }
    if (op.type === 'seat_change') occupy(state, check);
    if (op.type === 'event_choice') chooseEvent(state, check);
    if (op.type === 'guard_prepare') {
      // Main pill is reserved only in the projection. Actual ingestion belongs to the story.
      if (check.reserve) remove(stat, bagItem(check.reserve));
      state.guardPlan = { ...check };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error.message };
  }
}

const support = {
  harvest_plots: ['field', '在旁分拣新采的灵草'],
  alchemy_brew: ['alchemy', '在旁照看丹火'],
  forge_craft: ['forge', '在侧协理炉火'],
  feed_pet: ['pets', '俯身安抚灵宠，帮忙分食'],
};
export function bindSupport(op, state, stat) {
  const info = support[op.type];
  if (!info) return;
  const [hall, action] = info,
    p = op.payload,
    person = seated(state, stat, hall);
  const active = person?.presence === 'active';
  p.assistant = active ? person.name : '';
  p.seatAtOrder = state.hallCompanions?.[hall]?.name || '';
  p.mentorExpBonus = active ? person.mentorExpBonus || 0 : 0;
  if (active) {
    if (!dangerous(stat)) {
      const gesture = supportGesture(person, hall, state.turnSerial);
      p.supportNarrative = `${person.name}${action}，${gesture}。依其「${person.specialty}」所长和${person.temperament}的性情顺笔带过，守住关系分寸。`;
      p.narrative = (p.narrative || '') + p.supportNarrative;
    }
    p.details =
      (p.details || '') + '伴修协力由仙庄每人每轮至多记一次，满两轮结算关系+2，勿重复增加关系或修为。';
  }
  if (hall === 'alchemy' || hall === 'forge') {
    p.fireBonus = state.eventState?.fire === hall ? 8 : 0;
    if (p.fireBonus) p.narrative = (p.narrative || '') + '此前引来的地肺火脉融入本炉，余势随之散尽。';
  }
}
export function consumeSupport(op, state) {
  const p = op.payload,
    hall = support[op.type]?.[0],
    e = state.eventState;
  if (p.seatAtOrder != null && p.seatAtOrder !== (state.hallCompanions?.[hall]?.name || '')) return false;
  if (p.fireBonus != null) {
    if (p.fireBonus !== (e?.fire === hall ? 8 : 0)) return false;
    if (p.fireBonus) e.fire = null;
  }
  if (e && (op.type === 'uproot_plot' || op.type === 'harvest_plots')) {
    const ids = op.type === 'uproot_plot' ? [+p.plotIdx] : p.harvestList.map((x) => +x.plotIdx);
    for (const k of ['rain', 'dew']) if (ids.includes(e[k])) e[k] = null;
  }
  return true;
}
function take(state, plot, key, amount) {
  const e = state.eventState;
  if (!plot?.herb || e?.[key] == null || e[key] !== plot.id) return 0;
  e[key] = null;
  return amount;
}
export const takeRain = (s, p) => take(s, p, 'rain', 1);
export function takeDew(s, p) {
  const e = s.eventState;
  if (!p?.herb || e?.dew == null || e.dew !== p.id) return 0;
  const bonus = Number(e.dewBonus) || 10;
  e.dew = null;
  e.dewBonus = 0;
  return bonus;
}

export function finishFeatures(state, stat, ops, options = {}) {
  const helpers = new Set(),
    rewards = [];
  for (const op of ops) {
    const p = op.payload;
    if (support[op.type] && p.assistant) helpers.add(p.assistant);
    if (op.type === 'guard_prepare' && p.baseHeart) heartGain(state, stat.主角, p.baseHeart, true);
    if (op.type === 'event_choice' && p.choice !== 'skip') {
      if (!p.effect) {
        if (p.friend) rewards.push(p.friend);
        const pet = stat.灵宠?.[p.pet];
        if (p.pet && present(pet)) pet.亲密度 = Math.min(100, (+pet.亲密度 || 0) + 2);
      } else {
        switch (p.effect) {
          case 'none':
            heartGain(state, stat.主角, 1, true);
            break;
          case 'hero_spirit_calm':
            if (typeof stat.主角?.灵力 === 'number') stat.主角.灵力 = Math.min(100, stat.主角.灵力 + 12);
            if (typeof stat.主角?.神识 === 'number') stat.主角.神识 = Math.min(100, stat.主角.神识 + 6);
            heartGain(state, stat.主角, 2, true);
            break;
          case 'craft_alchemy_exp': {
            if (!stat.主角.炼丹 || typeof stat.主角.炼丹 !== 'object')
              stat.主角.炼丹 = { 阶级: '未入门', 熟练度: 0, 成功率: 0, 次数: 0 };
            const res = advanceCraftSkillObject(stat.主角.炼丹, p.expGain || 10, 0);
            if (res.promoted && Array.isArray(options.craftPromotions))
              options.craftPromotions.push(`丹道晋升「${res.toTier}」`);
            break;
          }
          case 'craft_forge_exp': {
            if (!stat.主角.炼器 || typeof stat.主角.炼器 !== 'object')
              stat.主角.炼器 = { 阶级: '未入门', 熟练度: 0, 成功率: 0, 次数: 0 };
            const res = advanceCraftSkillObject(stat.主角.炼器, p.expGain || 10, 0);
            if (res.promoted && Array.isArray(options.craftPromotions))
              options.craftPromotions.push(`器道晋升「${res.toTier}」`);
            break;
          }
          case 'artifact_repair': {
            const gear = stat.主角?.器物 || {};
            let item = p.artifact ? gear[p.artifact] : null;
            if (!item || item.状态 === '已损毁' || !(Number(item.损耗度) > 0 && Number(item.损耗度) < 100)) {
              const fallback = Object.values(gear)
                .filter((x) => x && typeof x === 'object' && x.状态 !== '已损毁' && Number(x.损耗度) > 0 && Number(x.损耗度) < 100)
                .sort((a, b) => Number(b.损耗度) - Number(a.损耗度))[0];
              item = fallback || null;
            }
            if (item && typeof item.损耗度 === 'number') {
              item.损耗度 = Math.max(0, item.损耗度 - (p.repairAmount || 12));
              if (item.损耗度 === 0 && item.状态 !== '已损毁') item.状态 = '正常';
            }
            break;
          }
          case 'bond_companion':
            if (p.friend) rewards.push(p.friend);
            break;
          case 'bond_pet': {
            const pet = stat.灵宠?.[p.pet];
            if (p.pet && present(pet)) {
              pet.亲密度 = Math.min(100, (+pet.亲密度 || 0) + 3);
              if (typeof pet.修为 === 'number') pet.修为 = Math.min(100, pet.修为 + 4);
            }
            break;
          }
          case 'major_clue': {
            if (p.friend) rewards.push(p.friend);
            if (p.quest?.title) {
              if (!stat.机遇 || typeof stat.机遇 !== 'object' || Array.isArray(stat.机遇)) stat.机遇 = {};
              const q = p.quest;
              const baseKeys = new Set(options.baselineQuests || []);
              const coreTitle = q.title.replace(/·(?:新踪|秘闻|再现|异兆|余卷)$/, '');
              const aiKey = Object.hasOwn(stat.机遇, q.title)
                ? q.title
                : Object.keys(stat.机遇).find(
                    (k) => !baseKeys.has(k) && (k.includes(coreTitle) || coreTitle.includes(k)),
                  );
              if (aiKey && stat.机遇[aiKey] && typeof stat.机遇[aiKey] === 'object') {
                const entry = stat.机遇[aiKey];
                if (!entry.难度) entry.难度 = q.difficulty || '困难';
                if (!entry.目标) entry.目标 = q.goal || '';
                if (!entry.机缘) entry.机缘 = q.reward || '';
                entry.引言 = ensureMinQuote(entry.引言, q.quote);
              } else if (Object.keys(stat.机遇).length < 20) {
                stat.机遇[q.title] = {
                  难度: q.difficulty || '困难',
                  目标: q.goal || '',
                  机缘: q.reward || '',
                  引言: ensureMinQuote(q.quote, p.clue),
                };
              }
            }
            break;
          }
          default:
            break;
        }
      }
    }
  }
  state.guardPlan = null;
  heartGain(state, stat.主角, options.passiveHeart || 0, true);
  for (const [hall, seat] of Object.entries(state.hallCompanions || {})) {
    const presence = companionPresence(stat, seat?.name);
    if (!presence) {
      delete state.hallCompanions[hall];
      if (state.companionWhispers) delete state.companionWhispers[hall];
      if (state.companionCredits) delete state.companionCredits['人·' + seat?.name];
    } else {
      seat.source = stat.道侣?.[seat.name] ? '道侣' : presence === 'remote' ? '玉简' : '人物';
      seat.presence = presence;
      // 2A：大殿达到三阶及以上且在席协理时，洞天灵脉每轮温和滋养伴修修为，最高卡 99 待正文契机破境（绝不触碰主角修为）。
      if (presence === 'active') {
        const hallLv = Number(state.buildings?.[hall] || 1);
        const baseExp = hallLv >= 5 ? 2 : hallLv >= 3 ? 1 : 0;
        const expGain = baseExp > 0 ? baseExp + (helpers.has(seat.name) ? 1 : 0) : 0;
        const target = stat.道侣?.[seat.name] || stat.人物?.[seat.name];
        if (expGain > 0 && target && typeof target.修为 === 'number' && target.修为 < 99) {
          target.修为 = Math.min(99, target.修为 + expGain);
        }
      }
    }
  }
  state.companionCredits ||= {};
  for (const name of helpers) {
    if (companionPresence(stat, name) !== 'active') continue;
    const key = '人·' + name;
    if (state.companionCredits[key] === 1) {
      delete state.companionCredits[key];
      rewards.push(name);
    } else state.companionCredits[key] = 1;
  }
  for (const name of rewards) rewardFriend(stat, name);
  advanceEvents(state, stat, ops, options);
}
