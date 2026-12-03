/**
 * 各殿「殿宇升级与设施配置」通用页签渲染器
 * - 建筑整体升阶 Lv.1~5（触发庄园总阶共鸣）
 * - 5 个设施槽位：默认普通一阶设施可逐阶升至九阶，或随时替换为储物袋/器物栏中的真实器物（按原物描述展示效果）
 */

import {
  BUILDING_TIERS,
  HALL_FACILITY_SLOTS,
  MANOR_RESONANCE,
  formatTierLabel,
} from '../core/manorData.js';
import {
  formatStoneCost,
  getFacilityUpgradeCost,
  getSlotEffectiveTier,
} from '../core/manorState.js';
import { getHallRootBadges } from '../core/spiritRootEngine.js';
import { stripItemTag } from '../core/itemTagParser.js';
import { getHallImageUrl } from './assetRegistry.js';

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const HALL_META = {
  field: { seal: '田', title: '灵药园', desc: '玄天九亩灵田与息壤培育，建筑升阶全面抬升灵植生长与变异率。' },
  alchemy: { seal: '丹', title: '炼丹房', desc: '地火丹鼎与提纯静室，建筑升阶与器物配置直接抬升成丹率与丹纹品阶。' },
  forge: { seal: '器', title: '炼器房', desc: '淬火雷池与器灵温养阵，建筑升阶增幅锻造成功率与法宝自动修复。' },
  pets: { seal: '宠', title: '灵宠房', desc: '栖灵兽巢与灵泉育兽，建筑升阶扩大灵宠协同加速收益。' },
};

export function renderHallHeroBanner(hallId, state, bonuses, gauges = []) {
  const meta = HALL_META[hallId] || HALL_META.field;
  const lv = state.buildings[hallId] || 1;
  const curT = BUILDING_TIERS[lv - 1] || BUILDING_TIERS[0];
  const nextT = BUILDING_TIERS[lv] || null;
  const rootBadges = getHallRootBadges(bonuses.root, hallId);

  const bgUrl = getHallImageUrl(hallId, lv);

  return `
    <div class="hero-banner">
      <div class="hb-stage">
        <img class="hb-stage-img" src="${bgUrl}" alt="${meta.title}" loading="lazy" />
        <div class="hb-stage-grad"></div>
        <button type="button" class="hb-zoom-btn" data-open-lightbox="${hallId}:${lv}">✦ 赏全图</button>
        <div class="hb-stage-title">
          <div class="hb-seal">${meta.seal}</div>
          <div style="min-width:0;flex:1;">
            <div class="sec-title" style="text-shadow:0 2px 10px rgba(0,0,0,0.9);">${meta.title} · Lv.${lv} ${esc(curT.name)}</div>
            <div class="sec-sub" style="color:#d6e4e1;text-shadow:0 1px 6px rgba(0,0,0,0.9);">${esc(curT.bonusText)}</div>
          </div>
        </div>
      </div>

      <div class="hb-content">
        ${
          rootBadges.length
            ? `<div class="root-banner" style="width:100%;">✦ ${esc(bonuses.root.grade.label)}灵根共鸣：${rootBadges
                .map(b => `${esc(b.label)}（${esc(b.effectText)}）`)
                .join(' · ')}</div>`
            : ''
        }
        <div class="hb-action-row">
          <span class="sec-sub">提升整体殿宇品阶，四区齐升触发庄园总阶共鸣</span>
          ${
            nextT
              ? `<button type="button" class="pill-btn gold" data-upg-building="${hallId}">晋升「${esc(nextT.name)}」· ${formatStoneCost(nextT.cost)}</button>`
              : `<span class="res-pill">✦ 太初仙宫极境</span>`
          }
        </div>
        ${
          gauges.length
            ? `<div class="gauge-grid" style="width:100%;margin-top:2px;">
                ${gauges
                  .map(
                    g => `<div class="gauge-item">
                      <div class="gauge-row"><span>${esc(g.label)}</span><b>${esc(g.valText)}</b></div>
                      <div class="gauge-track"><div class="gauge-fill ${g.gold ? 'gold' : ''}" style="width:${Math.min(100, Math.max(4, g.pct))}%;"></div></div>
                    </div>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>
    </div>
  `;
}

export function renderFacilityConfigTab(hallId, state, bonuses, gauges = []) {
  const slots = HALL_FACILITY_SLOTS[hallId] || [];
  const facMap = state.facilities?.[hallId] || {};

  const cardsHtml = slots
    .map(slot => {
      const st = facMap[slot.id] || { tier: 1, equipped: null };
      const isCustom = Boolean(st.equipped && st.equipped.name);
      const effTier = getSlotEffectiveTier(st);
      const itemName = isCustom ? st.equipped.name : slot.defaultName;
      const itemDesc = isCustom ? stripItemTag(st.equipped.desc || '按原物描述生效') : slot.defaultDesc;
      const nextTier = effTier < 9 ? effTier + 1 : 0;
      const upgCost = nextTier ? getFacilityUpgradeCost(nextTier) : 0;

      let pips = '';
      for (let i = 1; i <= 9; i++) {
        pips += `<span class="slot-pip ${i <= effTier ? 'on' : ''}"></span>`;
      }

      return `
        <div class="slot-card ${isCustom ? 'custom-equipped' : ''}">
          <div class="slot-head">
            <span class="slot-name">${esc(slot.slotName)} · ${esc(itemName)}</span>
            <span class="slot-tier">${formatTierLabel(effTier)}</span>
          </div>
          <div class="slot-pips" title="品阶：${formatTierLabel(effTier)}（一阶至九阶）">${pips}</div>
          ${
            isCustom
              ? `<div class="slot-origin">✦ 已装备游戏原物（${st.equipped.source === 'artifact' ? '器物栏' : '储物袋'}${
                  st.equipped.levelText ? ' · ' + esc(st.equipped.levelText) : ''
                }）</div>`
              : `<div class="slot-origin" style="color:var(--muted);">预置普通设施（可耗灵石升阶，或替换为游戏内获得的器物）</div>`
          }
          <div class="slot-desc">${esc(itemDesc)}</div>
          <div class="btn-row">
            ${
              !isCustom
                ? nextTier
                  ? `<button type="button" class="pill-btn gold" data-upg-fac="${hallId}:${slot.id}">升至${formatTierLabel(nextTier)} · ${formatStoneCost(upgCost)}</button>`
                  : `<span class="hc-tag gold">已至九阶圆满</span>`
                : `<button type="button" class="pill-btn danger" data-unequip-fac="${hallId}:${slot.id}">卸下换回默认</button>`
            }
            <button type="button" class="pill-btn" data-swap-fac="${hallId}:${slot.id}">更换器物</button>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    ${renderHallHeroBanner(hallId, state, bonuses, gauges)}
    <div class="glass-box">
      <div class="sec-title">殿内设施与器物配置（一阶 ~ 九阶 · 可自由替换）</div>
      <div class="sec-sub">预置设施默认从一阶起步；你在游历中获得的丹炉、异火、锻锤、聚灵阵、灵兽巢等器物，均可直接装入对应槽位并严格按原物描述生效。</div>
      <div class="slot-grid" style="margin-top:10px;">${cardsHtml}</div>
    </div>
  `;
}

export function renderManorOverviewTab(state, bonuses) {
  const res = MANOR_RESONANCE[bonuses.manorLv - 1] || MANOR_RESONANCE[0];
  const nextRes = MANOR_RESONANCE[bonuses.manorLv] || null;
  const rows = [
    { id: 'field', name: '灵药园' },
    { id: 'alchemy', name: '炼丹房' },
    { id: 'forge', name: '炼器房' },
    { id: 'pets', name: '灵宠房' },
  ]
    .map(h => {
      const lv = state.buildings[h.id] || 1;
      const bT = BUILDING_TIERS[lv - 1];
      const equippedCount = Object.values(state.facilities?.[h.id] || {}).filter(x => x?.equipped).length;
      return `<div class="list-row">
        <div>
          <b style="color:var(--gold-hi);">${h.name} · Lv.${lv} ${esc(bT.name)}</b>
          <div class="sec-sub">已替换专属器物 ${equippedCount}/5 槽</div>
        </div>
        <button type="button" class="pill-btn" data-jump-hall="${h.id}">前往殿宇 →</button>
      </div>`;
    })
    .join('');

  return `
    <div class="hero-banner">
      <div class="hb-left">
        <div class="hb-seal">庄</div>
        <div>
          <div class="sec-title">庄园总阶共鸣 · ${esc(res.title)}</div>
          <div class="sec-sub">${esc(res.desc)}${nextRes ? `（四区齐达 Lv.${nextRes.lv} 自动晋升）` : '（已达最高共鸣）'}</div>
        </div>
      </div>
      <span class="res-pill">当前灵根：${esc(bonuses.root.rawText)}</span>
    </div>
    <div class="glass-box" style="display:flex;flex-direction:column;gap:8px;">
      <div class="sec-title">四区殿宇进度</div>
      ${rows}
    </div>
  `;
}
