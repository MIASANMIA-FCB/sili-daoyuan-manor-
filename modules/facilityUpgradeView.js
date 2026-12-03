/**
 * 各殿「殿宇升级与设施配置」通用页签 + 庄园总阶共鸣 & 百艺护道真解面板
 * - 每殿独立古风建筑升阶名（Lv.1~5），整体升阶收益丰厚
 * - 横向双徽章条：灵根共鸣 + 百艺专精功法护道（绝不竖排错位）
 * - 5 个设施槽位：1~9 阶温和辅助增幅，支持自由替换为游戏原物
 */

import {
  HALL_FACILITY_SLOTS,
  MANOR_RESONANCE,
  formatTierLabel,
  getBuildingTierInfo,
  getNextBuildingTierInfo,
} from '../core/manorData.js';
import {
  formatStoneCost,
  getFacilityUpgradeCost,
  getSlotEffectiveTier,
} from '../core/manorState.js';
import { getHallRootBadges } from '../core/spiritRootEngine.js';
import { GONGFA_DOMAINS } from '../core/gongfaEngine.js';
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
  pets: { seal: '宠', title: '灵宠房', desc: '栖灵兽巢与灵泉育兽，建筑升阶扩大灵宠协同加速与驻守席位。' },
};

function renderGongfaPill(bonuses, hallId) {
  const dom = GONGFA_DOMAINS.find(d => d.id === hallId);
  const gf = bonuses.gongfa?.active?.[hallId];
  if (!gf) {
    return `<div class="gongfa-banner is-empty">☯ ${esc(dom?.label || '专精功法')}：${esc(dom?.emptyHint || '暂未修习')}（寻获【功法:${esc(dom?.tag || '')}】真解可激活）</div>`;
  }
  const perkHint = gf.values.perkName
    ? gf.values.perkUnlocked
      ? ` · ★${esc(gf.values.perkName)}已激活`
      : ` · 大成解锁「${esc(gf.values.perkName)}」`
    : '';
  return `<div class="gongfa-banner" style="border-color:${gf.grade.border};background:${gf.grade.bg};">
    ☯ <b style="color:${gf.grade.color};">${esc(gf.grade.label)} · ${esc(gf.name)}</b>（${esc(gf.mastery.stageLabel)} ${gf.mastery.prof}%）：${esc(gf.briefText)}${perkHint}
  </div>`;
}

export function renderHallHeroBanner(hallId, state, bonuses, gauges = []) {
  const meta = HALL_META[hallId] || HALL_META.field;
  const lv = state.buildings[hallId] || 1;
  const curT = getBuildingTierInfo(hallId, lv);
  const nextT = getNextBuildingTierInfo(hallId, lv);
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
            <div class="sec-title" style="text-shadow:0 2px 10px rgba(0,0,0,0.92);">${meta.title} · Lv.${lv} ${esc(curT.name)}</div>
            <div class="sec-sub" style="color:#d6e4e1;text-shadow:0 1px 6px rgba(0,0,0,0.92);">${esc(curT.bonusText)}</div>
          </div>
        </div>
      </div>

      <div class="hb-content">
        <div class="hb-resonance-row">
          ${
            rootBadges.length
              ? `<div class="root-banner">✦ ${esc(bonuses.root.grade.label)}灵根共鸣：${rootBadges
                  .map(b => `${esc(b.label)}（${esc(b.effectText)}）`)
                  .join(' · ')}</div>`
              : `<div class="root-banner" style="opacity:0.78;">✦ 当前灵根：${esc(bonuses.root.rawText)}（本殿暂未触发专属灵根共鸣）</div>`
          }
          ${renderGongfaPill(bonuses, hallId)}
        </div>

        <div class="hb-action-row">
          <span class="sec-sub">整体殿宇升阶带来丰厚主收益，四殿齐升触发庄园总阶共鸣</span>
          ${
            nextT
              ? `<button type="button" class="pill-btn gold" data-upg-building="${hallId}">✦ 预存晋升「${esc(nextT.name)}」· ${formatStoneCost(nextT.cost)}</button>`
              : `<span class="res-pill">✦ ${esc(curT.name)} · 极境</span>`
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
              : `<div class="slot-origin" style="color:var(--muted);">预置辅助设施（可耗灵石精炼升阶，或替换为游戏原物）</div>`
          }
          <div class="slot-desc">${esc(itemDesc)}</div>
          <div class="btn-row">
            ${
              !isCustom
                ? nextTier
                  ? `<button type="button" class="pill-btn gold" data-upg-fac="${hallId}:${slot.id}">预存升至${formatTierLabel(nextTier)} · ${formatStoneCost(upgCost)}</button>`
                  : `<span class="hc-tag gold">已至九阶圆满</span>`
                : `<button type="button" class="pill-btn danger" data-unequip-fac="${hallId}:${slot.id}">预存卸下</button>`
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
      <div class="sec-title">殿内辅助设施与器物配置（一阶 ~ 九阶 · 可自由替换）</div>
      <div class="sec-sub">殿内设施提供温和而持久的精细增幅；你在游历中获得的丹炉、异火、锻锤、聚灵阵、灵兽巢等器物，均可装入对应槽位并按原物描述生效。</div>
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
      const bT = getBuildingTierInfo(h.id, lv);
      const equippedCount = Object.values(state.facilities?.[h.id] || {}).filter(x => x?.equipped).length;
      return `<div class="list-row">
        <div class="list-row-main">
          <b style="color:var(--gold-hi);">${h.name} · Lv.${lv} ${esc(bT.name)}</b>
          <div class="sec-sub">${esc(bT.bonusText)}（专属器物 ${equippedCount}/5 槽）</div>
        </div>
        <button type="button" class="pill-btn" data-jump-hall="${h.id}">前往殿宇 →</button>
      </div>`;
    })
    .join('');

  const gongfaCards = GONGFA_DOMAINS.map(dom => {
    const gf = bonuses.gongfa?.active?.[dom.id];
    if (!gf) {
      return `<div class="gongfa-slot-card is-empty">
        <div class="slot-head">
          <span class="slot-name" style="color:var(--sub);">${esc(dom.label)}（${esc(dom.hallTitle)}）</span>
          <span class="hc-tag">未激活</span>
        </div>
        <div class="sec-sub">${esc(dom.emptyHint)}。仅特定百艺专精功法生效，普通战斗功法不计入。</div>
      </div>`;
    }
    const effPct = Math.round(gf.mastery.effectiveMult * 100);
    const isBottleneck = gf.mastery.prof >= 99 && gf.mastery.stageKey !== 'perfected';
    return `<div class="gongfa-slot-card" style="border-color:${gf.grade.border};">
      <div class="slot-head">
        <span class="slot-name" style="color:${gf.grade.color};">${esc(gf.name)}</span>
        <span class="gf-grade-tag" style="color:${gf.grade.color};background:${gf.grade.bg};border:1px solid ${gf.grade.border};">${esc(gf.grade.label)} · ${esc(dom.tag)}</span>
      </div>
      <div class="sec-sub">${esc(gf.mastery.stageLabel)} · 熟练度 ${gf.mastery.prof}/100 · 当前发挥 <b style="color:var(--gold-hi);">${effPct}%</b></div>
      <div class="gauge-track"><div class="gauge-fill gold" style="width:${Math.max(4, gf.mastery.prof)}%;"></div></div>
      <div class="sec-sub" style="color:var(--jade-hi);">${esc(gf.briefText)}</div>
      ${
        gf.values.perkName
          ? `<div class="sec-sub" style="color:${gf.values.perkUnlocked ? 'var(--gold-hi)' : 'var(--muted)'};">
              ${gf.values.perkUnlocked ? `★ 已激活词条【${esc(gf.values.perkName)}】：${esc(gf.values.perkDesc)}` : `🔒 大成解锁【${esc(gf.values.perkName)}】：${esc(gf.values.perkDesc)}`}
            </div>`
          : ''
      }
      ${isBottleneck ? `<div class="sec-sub" style="color:var(--gold-hi);">✦ 熟练度已臻瓶颈(99%)，可于正文中闭关感悟突破！</div>` : ''}
    </div>`;
  }).join('');

  return `
    <div class="hero-banner" style="padding:14px;">
      <div class="hb-left">
        <div class="hb-seal">庄</div>
        <div>
          <div class="sec-title">庄园总阶共鸣 · ${esc(res.title)}</div>
          <div class="sec-sub">${esc(res.desc)}${nextRes ? `（四殿齐达 Lv.${nextRes.lv} 自动晋升「${nextRes.title}」）` : '（已达太初道域极境）'}</div>
        </div>
      </div>
      <div class="hb-resonance-row" style="margin-top:10px;">
        <div class="root-banner">✦ 当前灵根：<b>${esc(bonuses.root.rawText)}</b>（${esc(bonuses.root.grade.label)} ×${bonuses.root.grade.mult.toFixed(1)}）</div>
        <div class="gongfa-banner">☯ 百艺护道真解：已激活 <b>${bonuses.gongfa?.totalLearned || 0}/5</b> 门专精功法</div>
      </div>
    </div>

    <div class="glass-box">
      <div class="sec-title">百艺护道真解（天地玄黄凡 · 大成解锁专属词条）</div>
      <div class="sec-sub">仅当主角习得明确用于灵植、炼丹、炼器、御兽或洞天温养的专精功法时激活；发挥比例随功法境界由 10%（未入门）逐层跃升至 120%（圆满极境），日常种田炼丹炼器亦会反哺对应功法熟练度。</div>
      <div class="gongfa-slot-grid">${gongfaCards}</div>
    </div>

    <div class="glass-box" style="display:flex;flex-direction:column;gap:8px;">
      <div class="sec-title">四殿晋升总览</div>
      ${rows}
    </div>
  `;
}
