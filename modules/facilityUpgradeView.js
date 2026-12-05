// 玄天仙庄 v1.7.1 · 殿宇卷首、晋升与陈设
import {
  HALL_FACILITY_SLOTS,
  describeFacilitySlotEffect,
  formatTierLabel,
  getBuildingTierInfo,
  getNextBuildingTierInfo,
} from '../core/manorData.js';
import {
  applyManorCostMultiplier,
  formatStoneCost,
  getFacilityUpgradeCost,
  getSlotEffectiveTier,
} from '../core/manorState.js';
import { seated } from '../core/hallCompanionEngine.js';
import { displayedWhisper } from '../core/companionWhisper.js';
import { resolveEntityPortrait } from './portraitManager.js';
import { getHallRootBadges } from '../core/spiritRootEngine.js';
import { GONGFA_DOMAINS } from '../core/gongfaEngine.js';
import { stripItemTag } from '../core/itemTagParser.js';
import { getHallImageUrl, getHomeArtUrl, getSealIconUrl } from './assetRegistry.js';

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const HALLS = {
  field: { name: '灵药园', chapter: '壹', line: '甲乙九畦，静候芳时。' },
  alchemy: { name: '炼丹房', chapter: '贰', line: '披方检药，候火成丹。' },
  forge: { name: '炼器房', chapter: '叁', line: '百炼成形，以灵养器。' },
  pets: { name: '灵宠房', chapter: '肆', line: '山泽有灵，长伴修行。' },
  gift: { name: '迎客亭', chapter: '伍', line: '临水设席，赠物结缘。' },
};
const clamp = (value) => Math.max(0, Math.min(100, Number(value) || 0));

export function workHeading(number, title, note = '') {
  return `<header class="mw-heading"><span class="mw-ordinal" aria-hidden="true">${esc(number)}</span><div><h3>${esc(title)}</h3>${note ? `<p>${esc(note)}</p>` : ''}</div></header>`;
}

export function seatPortrait(stat, person) {
  const url = person ? resolveEntityPortrait(person.name, stat?.[person.source]?.[person.name] || {}) : '';
  return `<span class="xy-seat-art" aria-hidden="true">${person ? esc(Array.from(person.name)[0]) : '＋'}${url ? `<img src="${esc(url)}" alt="" loading="lazy" decoding="async">` : ''}</span>`;
}

function seatButton(hall, state, stat) {
  if (hall === 'gift') return '';
  const seat = state.hallCompanions?.[hall];
  const live = seat && seated(state, stat, hall);
  const line = live && displayedWhisper(state,stat,hall)?.line;
  const tag = !live ? '待核对' : live.presence === 'remote' ? '远游留韵' :
    live.presence === 'paused' ? '调息暂歇' : live.specialty;
  const title = seat ? [seat.name,tag,live?.effect,line].filter(Boolean).join(' · ') : '邀约一位道侣或友人入驻';
  return `<button type="button" class="xy-seat" data-seat="${hall}" aria-haspopup="dialog" title="${esc(title)}" aria-label="${HALLS[hall].name}伴修席，${esc(title)}">
    ${seatPortrait(stat, live || seat)}<span>${esc(seat ? seat.name : '伴修席')}${seat ? `<small data-presence="${esc(live?.presence || 'paused')}">${esc(tag)}</small>` : ''}</span></button>`;
}

export function renderWorkMast(hallId, state, facts = [], stat = {}) {
  const h = HALLS[hallId],
    lv = state.buildings[hallId];
  const subtitle = hallId === 'gift' ? '临水茶榭' : `Lv.${lv} ${getBuildingTierInfo(hallId, lv).name}`;
  return `<header class="mw-mast">
    <img class="mw-mast-art" src="${esc(getHomeArtUrl(hallId))}" alt="" decoding="async" />
    ${seatButton(hallId, state, stat)}
    <div class="mw-mast-copy"><span class="mw-kicker"><img src="${esc(getSealIconUrl(hallId))}" alt="" />仙庄五殿 <i></i> 卷${h.chapter}</span>
    <h2>${h.name}</h2><p>${esc(subtitle)} <span>／</span> ${h.line}</p></div>
    ${facts.length ? `<dl class="mw-facts">${facts.map(([name, value]) => `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>` : ''}
  </header>`;
}

function sources(hallId, bonuses) {
  const badges = getHallRootBadges(bonuses.root, hallId);
  const gf = bonuses.gongfa?.active?.[hallId],
    domain = GONGFA_DOMAINS.find((d) => d.id === hallId);
  const roots = badges.length
    ? badges.map((b) => `${b.label} · ${b.effectText}`).join('；')
    : '本殿暂无对口灵根加成';
  const perk = gf?.values?.perkName
    ? ` · ${gf.values.perkUnlocked ? '已激活' : '大成解锁'}「${gf.values.perkName}」`
    : '';
  const art = gf
    ? `${gf.grade.label} · ${gf.name}（${gf.mastery.stageLabel} ${gf.mastery.prof}%） ${gf.briefText}${perk}`
    : domain?.emptyHint || '暂未修习本殿专精功法';
  return `<div class="mw-source-list"><p><b>灵根加持</b><span>${esc(roots)}</span></p><p><b>功法护道</b><span>${esc(art)}</span></p></div>`;
}

export function renderHallHeroBanner(hallId, state, bonuses, gauges = [], stat = {}) {
  const h = HALLS[hallId],
    lv = state.buildings[hallId] || 1;
  const cur = getBuildingTierInfo(hallId, lv),
    next = getNextBuildingTierInfo(hallId, lv);
  return `<section class="mw-panel mw-estate">
    <div class="mw-panorama"><img class="mw-panorama-art" src="${esc(getHallImageUrl(hallId, lv))}" alt="${h.name} · ${esc(cur.name)}" />
      ${seatButton(hallId, state, stat)}
      <button type="button" class="mw-zoom" data-open-lightbox="${hallId}:${lv}">赏全图 <span aria-hidden="true">⤢</span></button>
      <div class="mw-estate-title"><span class="mw-kicker"><img src="${esc(getSealIconUrl(hallId))}" alt=""/>${h.name} <i></i> Lv.${lv}</span><h2>${esc(cur.name)}</h2><p>${esc(cur.bonusText)}</p></div>
    </div>
    <div class="mw-panel-body">
      ${
        next
          ? `<div class="mw-ascend"><div><div class="mw-kicker">下一阶 <i></i> Lv.${next.lv}</div><h3>${esc(next.name)}</h3><p>${esc(next.bonusText)}</p></div>
        <button class="mw-action mw-action-gold" type="button" data-upg-building="${hallId}">预存晋升 · ${esc(formatStoneCost(applyManorCostMultiplier(next.cost, bonuses.costMultiplier)))}</button></div>`
          : `<p class="mw-simply"><b>${esc(cur.name)}</b> · 已达五阶圆满</p>`
      }
      ${
        gauges.length
          ? `<div class="mw-gauges">${gauges
              .map(
                (
                  g,
                ) => `<div><div class="mw-gauge-label"><span>${esc(g.label)}</span><strong>${esc(g.valText)}</strong></div>
          <div class="mw-meter ${g.gold ? 'mw-gilt' : ''}"><i style="width:${clamp(g.pct)}%"></i></div></div>`,
              )
              .join('')}</div>`
          : ''
      }
      ${sources(hallId, bonuses)}
    </div>
  </section>`;
}

export function renderFacilityConfigTab(hallId, state, bonuses, gauges = [], stat = {}) {
  const items = HALL_FACILITY_SLOTS[hallId] || [],
    slots = state.facilities?.[hallId] || {};
  const cards = items
    .map((spec, index) => {
      const st = slots[spec.id] || { tier: 1 },
        eq = st.equipped?.name ? st.equipped : null;
      const tier = getSlotEffectiveTier(st),
        next = tier < 9 ? tier + 1 : 0,
        key = `${hallId}:${spec.id}`;
      const slotEffect = describeFacilitySlotEffect(hallId, spec.id, tier);
      return `<article class="mw-slot${eq ? ' mw-slot-set' : ''}">
      <header><span class="mw-kicker">器位 ${String(index + 1).padStart(2, '0')} <i></i> ${esc(spec.slotName)}</span>
      <div class="mw-slot-title"><h4>${esc(eq?.name || spec.defaultName)}</h4><b>${formatTierLabel(tier)}</b></div></header>
      <div class="mw-pips" aria-label="第 ${tier} 阶，共九阶">${Array.from({ length: 9 }, (_, i) => `<i class="${i < tier ? 'on' : ''}" aria-hidden="true"></i>`).join('')}</div>
      <span class="mw-origin">${eq ? `已装原物 · ${eq.source === 'artifact' ? '器物栏' : '储物袋'}${eq.levelText ? ` · ${esc(eq.levelText)}` : ''}` : '殿内预置设施'}</span>
      <p class="mw-slot-effect">${esc(eq ? `当前实效：${slotEffect.summary}` : `${slotEffect.summary} · ${spec.defaultDesc}`)}</p>
      <footer>${
        eq
          ? `<button class="mw-action mw-action-warn" type="button" data-unequip-fac="${key}">预存卸下</button>`
          : next
            ? `<button class="mw-action mw-action-gold" type="button" data-upg-fac="${key}">升至${formatTierLabel(next)} · ${esc(formatStoneCost(applyManorCostMultiplier(getFacilityUpgradeCost(next), bonuses.costMultiplier)))}</button>`
            : `<span class="mw-origin">九阶圆满</span>`
      }
        <button type="button" class="mw-action" data-swap-fac="${key}">更换器物</button></footer>
      </article>`;
    })
    .join('');
  return `<div class="mw-book mw-${hallId}">${renderHallHeroBanner(hallId, state, bonuses, gauges, stat)}
    <section class="mw-panel mw-panel-body">${workHeading('贰', '镇殿陈设', '预置设施可精炼至九阶，也可装入相合的储物袋或器物栏原物。')}
    <div class="mw-slots">${cards}</div></section></div>`;
}
