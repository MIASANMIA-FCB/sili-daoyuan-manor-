/**
 * 玄天仙庄 Shadow DOM 悬浮窗主渲染与交互控制器 (v1.3.0)
 * - 全部建设与交互操作统一进入预存待办队列（enqueuePendingOp），零聊天输入框污染
 * - 顶栏下方实时展示「待随下轮正文同步」折叠条（支持单条撤销、一键清空与可选「闭关推进本轮」）
 * - 全界面基于 projectManorContext 乐观投影实时展示预扣后的可用灵石、库存与目标 MVU 成功率
 */

import {
  BREAKTHROUGH_RECIPES,
  HALL_FACILITY_SLOTS,
  MANOR_RESONANCE,
  PLOT_SPIRIT_LEVELS,
  PLOT_UNLOCK_COSTS,
  detectHerbTier,
  formatTierLabel,
  getBuildingTierInfo,
  getHerbAccelerateCost,
  getHerbMaxStage,
  getNextBuildingTierInfo,
} from '../core/manorData.js';
import {
  collectSwappableItems,
  formatStoneCost,
  getFacilityUpgradeCost,
  loadManorState,
} from '../core/manorState.js';
import {
  HALL_CN_NAMES,
  capturePreTurnBaseline,
  clearAllPendingOps,
  enqueuePendingOp,
  projectManorContext,
  removePendingOp,
  summarizePendingForQuickAdvance,
} from '../core/pendingSyncEngine.js';
import { syncItemTaggingPrompt } from '../core/promptInjector.js';
import {
  checkFarmingFortune,
  getHostDocument,
  getHostWindow,
  hasMysticEyeInstalled,
  isDaoyuanCardActive,
  loadLayout,
  loadSettings,
  readLatestMvuData,
  saveLayout,
  showToast,
  triggerQuickTurnAdvance,
} from '../core/stHostAdapter.js';
import { stripItemTag } from '../core/itemTagParser.js';
import { getHallImageUrl, getOrbIconUrl } from './assetRegistry.js';
import { ensureImageLibraryLoaded, resolveUserPortrait, saveCustomPortrait } from './portraitManager.js';
import { buildShadowStyles } from './themes.js';
import { esc, renderFacilityConfigTab, renderManorOverviewTab } from './facilityUpgradeView.js';
import {
  renderAlchemyWorkspace,
  renderFieldWorkspace,
  renderForgeWorkspace,
  renderGiftWorkspace,
  renderPetFeedModal,
  renderPetsWorkspace,
  renderPlotActionModal,
} from './hallWorkspaces.js';

const HOST_ID = 'dy-manor-shadow-host';

export class ManorHudController {
  constructor() {
    this.hostEl = null;
    this.shadow = null;
    this.styleEl = null;
    this.orbEl = null;
    this.badgeEl = null;
    this.winEl = null;
    this.isOpen = false;

    this.uiState = {
      l2Open: false,
      activeHall: 'field',
      activeSubTab: 'work',
      selectedCard: 'field',
      pendingDrawerOpen: false,
      plotModalId: null,
      seedSearch: '',
      selectedRecipeId: BREAKTHROUGH_RECIPES[0].id,
      customPillName: '',
      customAlchemyMats: [],
      forgeTargetName: '',
      forgeSelectedMats: [],
      giftRecKey: '',
      giftItemKey: '',
      giftQty: 1,
      giftMood: '',
      giftVariantIdx: 0,
      giftDraftText: '',
      giftDraftDirty: false,
      swapContext: null,
      feedPetName: '',
      lightbox: null,
    };
  }

  mount() {
    const doc = getHostDocument();
    const existing = doc.getElementById(HOST_ID);
    if (existing) existing.remove();

    this.hostEl = doc.createElement('div');
    this.hostEl.id = HOST_ID;
    this.shadow = this.hostEl.attachShadow({ mode: 'open' });

    const settings = loadSettings();
    this.styleEl = doc.createElement('style');
    this.styleEl.textContent = buildShadowStyles(settings.theme);
    this.shadow.appendChild(this.styleEl);

    const wrap = doc.createElement('div');
    wrap.innerHTML = `
      <div class="launcher-orb" id="dy-orb" title="打开玄天仙庄">
        <span class="launcher-seal"><img src="${getOrbIconUrl()}" alt="玄天仙庄" /></span>
        <span class="launcher-badge" id="dy-orb-badge">0</span>
      </div>
      <div class="panel-window" id="dy-win">
        <div class="topbar drag-strip" id="dy-topbar">
          <div class="brand">
            <span class="brand-seal">渊</span>
            <span class="brand-title">玄天仙庄 · 真种田流</span>
            <span class="brand-sub" id="dy-brand-sub">玄天界</span>
          </div>
          <div class="top-right">
            <div class="stone-pill" id="dy-stones"></div>
            <button type="button" class="t-btn" id="dy-btn-sync">同步立绘</button>
            <button type="button" class="t-btn sq" id="dy-btn-close" title="收起">×</button>
          </div>
        </div>
        <div class="pending-bar" id="dy-pending-bar"></div>
        <div class="stage">
          <div class="l1-dual" id="dy-l1"></div>
          <div class="l2-overlay" id="dy-l2"></div>
          <div class="swap-modal" id="dy-plot-modal"></div>
          <div class="swap-modal" id="dy-swap-modal"></div>
          <div class="swap-modal" id="dy-pet-feed-modal"></div>
          <div class="swap-modal" id="dy-lightbox-modal"></div>
        </div>
        <div class="resize-handle" id="dy-resizer"></div>
      </div>
    `;
    this.shadow.appendChild(wrap);
    doc.body.appendChild(this.hostEl);

    this.orbEl = this.shadow.getElementById('dy-orb');
    this.badgeEl = this.shadow.getElementById('dy-orb-badge');
    this.winEl = this.shadow.getElementById('dy-win');

    this.applySavedLayout();
    this.bindWindowDragAndResize();
    this.bindDelegatedEvents();
    this.refreshVisibility();
    this.render();
  }

  destroy() {
    this.hostEl?.remove();
    this.hostEl = null;
    this.shadow = null;
  }

  applyTheme(themeKey) {
    if (this.styleEl) {
      this.styleEl.textContent = buildShadowStyles(themeKey);
    }
  }

  getViewport() {
    const hw = getHostWindow();
    const vv = hw.visualViewport;
    return {
      width: Math.round(vv?.width || hw.innerWidth || 1024),
      height: Math.round(vv?.height || hw.innerHeight || 768),
    };
  }

  applySavedLayout() {
    const vp = this.getViewport();
    const saved = loadLayout();
    const isMobile = vp.width <= 680;
    const mysticExists = hasMysticEyeInstalled();

    const defaultW = isMobile
      ? Math.max(320, vp.width - 12)
      : Math.min(vp.width - 24, Math.max(860, Math.min(1320, Math.round(vp.width * 0.74))));
    const defaultH = isMobile
      ? Math.max(420, Math.round(vp.height * 0.88))
      : Math.min(vp.height - 24, Math.max(560, Math.min(880, Math.round(vp.height * 0.82))));
    const defaultLeft = Math.max(6, Math.round((vp.width - defaultW) / 2));
    const defaultTop = Math.max(8, Math.round((vp.height - defaultH) / 2));

    const defaultOrbLeft = Math.max(10, vp.width - 66);
    const defaultOrbTop = mysticExists ? Math.min(vp.height - 60, 146) : 86;

    const w = isMobile ? defaultW : Math.min(vp.width - 10, Math.max(330, saved?.w || defaultW));
    const h = isMobile ? defaultH : Math.min(vp.height - 10, Math.max(380, saved?.h || defaultH));
    const left = isMobile ? defaultLeft : Math.max(5, Math.min(vp.width - w - 5, saved?.left ?? defaultLeft));
    const top = isMobile ? defaultTop : Math.max(5, Math.min(vp.height - h - 5, saved?.top ?? defaultTop));
    const orbLeft = Math.max(6, Math.min(vp.width - 54, saved?.orbLeft ?? defaultOrbLeft));
    const orbTop = Math.max(6, Math.min(vp.height - 54, saved?.orbTop ?? defaultOrbTop));

    this.winEl.style.width = `${w}px`;
    this.winEl.style.height = `${h}px`;
    this.winEl.style.left = `${left}px`;
    this.winEl.style.top = `${top}px`;
    this.orbEl.style.left = `${orbLeft}px`;
    this.orbEl.style.top = `${orbTop}px`;
  }

  persistLayout() {
    if (!this.winEl || !this.orbEl) return;
    const prev = loadLayout() || {};
    const wr = this.winEl.getBoundingClientRect();
    const or = this.orbEl.getBoundingClientRect();
    saveLayout({
      w: wr.width > 120 ? Math.round(wr.width) : prev.w,
      h: wr.height > 120 ? Math.round(wr.height) : prev.h,
      left: wr.width > 120 ? Math.round(wr.left) : prev.left,
      top: wr.width > 120 ? Math.round(wr.top) : prev.top,
      orbLeft: or.width > 20 ? Math.round(or.left) : prev.orbLeft,
      orbTop: or.width > 20 ? Math.round(or.top) : prev.orbTop,
    });
  }

  bindWindowDragAndResize() {
    const hw = getHostWindow();
    const topbar = this.shadow.getElementById('dy-topbar');
    const resizer = this.shadow.getElementById('dy-resizer');
    let dragOrb = null;
    let dragWin = null;
    let resizeWin = null;

    this.orbEl.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const r = this.orbEl.getBoundingClientRect();
      dragOrb = { id: e.pointerId, sx: e.clientX, sy: e.clientY, left: r.left, top: r.top, moved: false };
      this.orbEl.setPointerCapture?.(e.pointerId);
    });
    this.orbEl.addEventListener('click', () => {
      if (!dragOrb?.moved) this.setOpen(!this.isOpen);
    });

    topbar.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const r = this.winEl.getBoundingClientRect();
      dragWin = { id: e.pointerId, sx: e.clientX, sy: e.clientY, left: r.left, top: r.top };
      topbar.setPointerCapture?.(e.pointerId);
    });

    resizer.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const r = this.winEl.getBoundingClientRect();
      resizeWin = { id: e.pointerId, sx: e.clientX, sy: e.clientY, w: r.width, h: r.height };
      resizer.setPointerCapture?.(e.pointerId);
    });

    hw.addEventListener('pointermove', e => {
      const vp = this.getViewport();
      if (dragOrb && dragOrb.id === e.pointerId) {
        const dx = e.clientX - dragOrb.sx;
        const dy = e.clientY - dragOrb.sy;
        if (Math.hypot(dx, dy) > 5) dragOrb.moved = true;
        this.orbEl.style.left = `${Math.max(6, Math.min(vp.width - 54, dragOrb.left + dx))}px`;
        this.orbEl.style.top = `${Math.max(6, Math.min(vp.height - 54, dragOrb.top + dy))}px`;
      }
      if (dragWin && dragWin.id === e.pointerId) {
        const wr = this.winEl.getBoundingClientRect();
        this.winEl.style.left = `${Math.max(5, Math.min(vp.width - wr.width - 5, dragWin.left + (e.clientX - dragWin.sx)))}px`;
        this.winEl.style.top = `${Math.max(5, Math.min(vp.height - wr.height - 5, dragWin.top + (e.clientY - dragWin.sy)))}px`;
      }
      if (resizeWin && resizeWin.id === e.pointerId) {
        this.winEl.style.width = `${Math.max(330, Math.min(vp.width - 10, resizeWin.w + (e.clientX - resizeWin.sx)))}px`;
        this.winEl.style.height = `${Math.max(380, Math.min(vp.height - 10, resizeWin.h + (e.clientY - resizeWin.sy)))}px`;
      }
    });

    const onUp = e => {
      if (dragOrb && dragOrb.id === e.pointerId) {
        const m = dragOrb.moved;
        dragOrb = null;
        if (m) this.persistLayout();
      }
      if (dragWin && dragWin.id === e.pointerId) {
        dragWin = null;
        this.persistLayout();
      }
      if (resizeWin && resizeWin.id === e.pointerId) {
        resizeWin = null;
        this.persistLayout();
      }
    };
    hw.addEventListener('pointerup', onUp);
    hw.addEventListener('pointercancel', onUp);
    hw.addEventListener('resize', () => this.applySavedLayout());
  }

  setOpen(open) {
    this.isOpen = Boolean(open);
    this.winEl.classList.toggle('is-open', this.isOpen);
    if (this.isOpen) {
      ensureImageLibraryLoaded(false).then(() => this.render());
      this.render();
    }
  }

  refreshVisibility() {
    const settings = loadSettings();
    const mvu = readLatestMvuData();
    const fortune = checkFarmingFortune(mvu?.stat_data);
    const cardOk = !settings.onlyDaoyuan || isDaoyuanCardActive();
    const visible = settings.forceShow || (cardOk && fortune.hasFortune);

    if (this.orbEl) this.orbEl.style.display = visible ? 'flex' : 'none';
    if (!visible && this.isOpen) this.setOpen(false);

    const state = loadManorState();
    const ready = state.plots.filter((p, i) => i < state.unlockedCount && p.herb && p.herb.stage >= p.herb.maxStage).length;
    const pendingLen = Array.isArray(state.pendingOps) ? state.pendingOps.length : 0;
    const badgeCount = ready > 0 ? ready : pendingLen;
    if (this.badgeEl) {
      this.badgeEl.style.display = badgeCount > 0 ? 'inline-flex' : 'none';
      this.badgeEl.textContent = String(badgeCount);
    }
  }

  getRenderContext() {
    const projected = projectManorContext();
    const fortune = checkFarmingFortune(projected.stat);
    return {
      ...projected,
      mvu: projected.rawMvu,
      fortune,
    };
  }

  render() {
    this.refreshVisibility();
    if (!this.shadow) return;
    const ctx = this.getRenderContext();
    this.renderTopBar(ctx);
    this.renderPendingBar(ctx);
    this.renderLevel1(ctx);
    this.renderLevel2(ctx);
    this.renderPlotModal(ctx);
    this.renderSwapModal(ctx);
    this.renderPetFeedModalView(ctx);
    this.renderLightboxModal();
  }

  renderTopBar(ctx) {
    const { stones, frozenMid, bonuses } = ctx;
    const res = MANOR_RESONANCE[bonuses.manorLv - 1] || MANOR_RESONANCE[0];
    this.shadow.getElementById('dy-brand-sub').textContent = `玄天界 · ${res.title}`;
    this.shadow.getElementById('dy-stones').innerHTML = `
      <span class="st-item" title="已扣除当前预存冻结后的可用极品灵石"><i class="st-dot st-top"></i>极品 <b>${stones.极品灵石}</b></span>
      <span class="st-item" title="已扣除当前预存冻结后的可用上品灵石"><i class="st-dot st-hi"></i>上品 <b>${stones.上品灵石}</b></span>
      <span class="st-item" title="已扣除当前预存冻结后的可用中品灵石"><i class="st-dot st-mid"></i>中品 <b>${stones.中品灵石}</b></span>
      ${frozenMid > 0 ? `<span class="st-frozen">预扣 ${esc(formatStoneCost(frozenMid))}</span>` : ''}
    `;
  }

  renderPendingBar(ctx) {
    const bar = this.shadow.getElementById('dy-pending-bar');
    if (!bar) return;

    const { pendingOps, autoSyncItems, frozenMid, hasPendingWork } = ctx;
    bar.classList.toggle('is-visible', hasPendingWork);
    if (!hasPendingWork) {
      bar.innerHTML = '';
      this.uiState.pendingDrawerOpen = false;
      return;
    }

    const settings = loadSettings();
    const showQuickBtn = settings.autoSend !== false;

    const summaryParts = [];
    if (pendingOps.length > 0) summaryParts.push(`已预存 ${pendingOps.length} 项操作`);
    if (frozenMid > 0) summaryParts.push(`冻结 ${formatStoneCost(frozenMid)}`);
    if (autoSyncItems.length > 0) summaryParts.push(autoSyncItems.join(' · '));

    bar.innerHTML = `
      <div class="pb-head">
        <div class="pb-info">
          <span class="pb-dot"></span>
          <span class="pb-summary">待随下轮正文同步 MVU：<b>${esc(summaryParts.join(' ｜ '))}</b></span>
        </div>
        <div class="pb-actions">
          <button type="button" class="pb-btn" data-toggle-pending-drawer="1">${
            this.uiState.pendingDrawerOpen ? '收起明细 ▴' : `明细 (${pendingOps.length + autoSyncItems.length}) ▾`
          }</button>
          ${
            showQuickBtn
              ? `<button type="button" class="pb-btn gold" data-quick-advance="1" title="无需打字，自动发送一条闭关推进消息使预存立即随下一轮正文生效">✦ 闭关推进本轮</button>`
              : ''
          }
          ${
            pendingOps.length > 0
              ? `<button type="button" class="pb-btn danger" data-clear-pending="1">清空预存</button>`
              : ''
          }
        </div>
      </div>
      <div class="pb-drawer ${this.uiState.pendingDrawerOpen ? 'is-open' : ''}">
        ${pendingOps
          .map(
            (op, idx) => `<div class="pb-item">
              <span class="pb-item-text">${idx + 1}. ${esc(op.label)}</span>
              <button type="button" class="pb-btn danger" data-undo-op="${esc(op.id)}">撤销</button>
            </div>`
          )
          .join('')}
        ${autoSyncItems
          .map(
            txt => `<div class="pb-item is-auto">
              <span class="pb-item-text">✦ [自动差值反哺] ${esc(txt)}（随下一轮正文自动同步至 MVU）</span>
            </div>`
          )
          .join('')}
      </div>
    `;
  }

  renderPlotModal(ctx) {
    const modal = this.shadow.getElementById('dy-plot-modal');
    const html = renderPlotActionModal(ctx, this.uiState);
    modal.classList.toggle('is-open', Boolean(html));
    modal.innerHTML = html;
  }

  renderPetFeedModalView(ctx) {
    const modal = this.shadow.getElementById('dy-pet-feed-modal');
    const html = renderPetFeedModal(ctx, this.uiState);
    modal.classList.toggle('is-open', Boolean(html));
    modal.innerHTML = html;
  }

  renderLightboxModal() {
    const modal = this.shadow.getElementById('dy-lightbox-modal');
    const lb = this.uiState.lightbox;
    modal.classList.toggle('is-open', Boolean(lb));
    if (!lb) {
      modal.innerHTML = '';
      return;
    }
    const nameMap = { field: '灵药园', alchemy: '炼丹房', forge: '炼器房', pets: '灵宠房', gift: '迎客亭' };
    const tName = lb.hallId === 'gift' ? '临水迎客水榭' : `Lv.${lb.lv} ${getBuildingTierInfo(lb.hallId, lb.lv).name}`;
    modal.innerHTML = `
      <div class="lightbox-box">
        <img class="lightbox-img" src="${getHallImageUrl(lb.hallId, lb.lv)}" alt="${esc(nameMap[lb.hallId] || '殿宇')}" />
        <div class="lightbox-bar">
          <div>
            <b style="color:var(--gold-hi);font-size:15px;">${esc(nameMap[lb.hallId] || '殿宇')} · ${esc(tName)}（高清完整全景）</b>
          </div>
          <button type="button" class="pill-btn gold" data-close-lightbox="1">关闭赏图</button>
        </div>
      </div>
    `;
  }

  renderLevel1(ctx) {
    const { stat, hero, state, stones, fortune, bonuses, craftSync } = ctx;
    const l1 = this.shadow.getElementById('dy-l1');
    const readyCount = state.plots.filter((p, i) => i < state.unlockedCount && p.herb && p.herb.stage >= p.herb.maxStage).length;
    const plantedCount = state.plots.filter((p, i) => i < state.unlockedCount && p.herb).length;
    const alch = hero.炼丹 || {};
    const forge = hero.炼器 || {};
    const petsObj = stat.灵宠 && typeof stat.灵宠 === 'object' ? stat.灵宠 : {};
    const res = MANOR_RESONANCE[bonuses.manorLv - 1] || MANOR_RESONANCE[0];

    const alchTotalRate = craftSync?.alchemy?.targetMvu ?? Math.min(99, Number(alch.成功率 || 0));
    const forgeTotalRate = craftSync?.forge?.targetMvu ?? Math.min(99, Number(forge.成功率 || 0));

    const halls = [
      {
        id: 'field',
        lv: state.buildings.field,
        seal: '田',
        name: '灵药园',
        tier: `Lv.${state.buildings.field} ${getBuildingTierInfo('field', state.buildings.field).name}`,
        desc: '玄天九亩灵田与息壤培育，耗中/上/极品灵石扩垦提纯灵力。',
        tags: [
          { text: `灵田 ${state.unlockedCount}/9`, gold: false },
          { text: readyCount > 0 ? `★ ${readyCount}株成熟` : `★ ${plantedCount}株生长`, gold: readyCount > 0 },
        ],
      },
      {
        id: 'alchemy',
        lv: state.buildings.alchemy,
        seal: '丹',
        name: '炼丹房',
        tier: `Lv.${state.buildings.alchemy} ${getBuildingTierInfo('alchemy', state.buildings.alchemy).name}`,
        desc: '玄天界一至八阶突破丹方速选开炉，丹炉与异火槽可自由替换。',
        tags: [
          { text: `成功率 ${alchTotalRate}%`, gold: true },
          { text: `★ ${alch.阶级 || '未入门'} (${Number(alch.熟练度 || 0)}%)`, gold: false },
        ],
      },
      {
        id: 'forge',
        lv: state.buildings.forge,
        seal: '器',
        name: '炼器房',
        tier: `Lv.${state.buildings.forge} ${getBuildingTierInfo('forge', state.buildings.forge).name}`,
        desc: '开炉锻造与器灵温养自动修复法宝损耗，锻台炉火随心装配。',
        tags: [
          { text: `成功率 ${forgeTotalRate}%`, gold: true },
          { text: `★ ${forge.阶级 || '未入门'} (-${bonuses.forgeRepairPerTurn}/轮)`, gold: false },
        ],
      },
      {
        id: 'pets',
        lv: state.buildings.pets,
        seal: '宠',
        name: '灵宠房',
        tier: `Lv.${state.buildings.pets} ${getBuildingTierInfo('pets', state.buildings.pets).name}`,
        desc: '多只灵宠齐驻加速灵田生长，支持立绘同步与灵物喂养。',
        tags: [
          { text: `驻守 ${bonuses.activePets.length}/${bonuses.maxPetSlots} 席`, gold: bonuses.activePets.length > 0 },
          { text: `★ 收录 ${Object.keys(petsObj).length} 只`, gold: false },
        ],
      },
      {
        id: 'gift',
        lv: 1,
        seal: '礼',
        name: '迎客亭',
        tier: '赠礼结缘 · 总览',
        desc: '预存消耗储物袋原物赠礼结缘（三态情绪快回），查看庄园总阶共鸣。',
        tags: [
          { text: `道侣 ${Object.keys(stat.道侣 || {}).length} 位`, gold: false },
          { text: '★ 结缘录', gold: true },
        ],
      },
    ];

    const heroName = String(hero.姓名 || '道友');
    const heroRealm = String(hero.境界 || '玄天界修士').split('（')[0];
    const userAvatarUrl = resolveUserPortrait(heroName);

    l1.innerHTML = `
      <div class="l1-left">
        <div class="filter-row">
          <span class="filter-pill active">全部 5 殿</span>
          <span class="filter-pill">灵田 ${state.unlockedCount}/9</span>
          <span class="filter-pill">成熟 ${readyCount} 株</span>
        </div>
        <div class="hall-list">
          ${halls
            .map(
              h => `<div class="hall-card ${this.uiState.selectedCard === h.id ? 'selected' : ''}" data-open-hall="${h.id}">
                <img class="hall-card-bg" src="${getHallImageUrl(h.id, h.lv)}" alt="${h.name}" loading="lazy" />
                <div class="hc-top">
                  <div class="hc-seal">${h.seal}</div>
                  <div class="hc-head">
                    <div class="hc-title-row">
                      <span class="hc-name">${h.name}</span>
                      <span class="hc-tier">${esc(h.tier)}</span>
                    </div>
                    <div class="hc-desc">${esc(h.desc)}</div>
                  </div>
                </div>
                <div class="hc-foot">
                  <div class="hc-tags">
                    ${h.tags.map(t => `<span class="hc-tag ${t.gold ? 'gold' : ''}">${esc(t.text)}</span>`).join('')}
                  </div>
                  <span class="hc-enter">踏入 ›</span>
                </div>
              </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="l1-right">
        ${
          userAvatarUrl
            ? `<img class="hero-bg-img" src="${esc(userAvatarUrl)}" alt="${esc(heroName)}" />`
            : `<div class="hero-bg-fallback">${esc(heroName.slice(0, 1))}</div>`
        }
        <div class="hero-grad"></div>
        <div class="hero-top-badge">✦ ${fortune.hasFortune ? (fortune.suppressed ? `气运受压·${esc(fortune.suppressedText)}` : '真·种田流 · 双向同步中') : '玄天仙庄 · 预览'}</div>
        <div class="hero-vertical-name">${esc(heroName)}</div>

        <div class="hero-card">
          <div class="hero-head">
            <div class="hero-id">
              <div class="hc-seal" style="width:32px;height:32px;font-size:14px;">主</div>
              <div>
                <div class="hero-name">${esc(heroName)}</div>
                <div class="hero-realm">${esc(heroRealm)} · 玄天界</div>
              </div>
            </div>
            <span class="res-pill">${esc(res.title.split('·')[0].trim())}共鸣</span>
          </div>

          <div class="root-banner">
            ✦ 灵根：<b>${esc(bonuses.root.rawText)}</b>（${esc(bonuses.root.grade.label)} ×${bonuses.root.grade.mult.toFixed(1)}）<br/>
            ${esc(bonuses.root.summaryText)}
            ${
              bonuses.gongfa?.totalLearned > 0
                ? `<br/>☯ 百艺专精功法护道：已激活 <b>${bonuses.gongfa.totalLearned}/5</b> 门`
                : ''
            }
          </div>

          <div class="hero-stats">
            <div class="hero-stat"><i>✦</i> 灵田 ${state.unlockedCount}/9</div>
            <div class="hero-stat"><i>✦</i> 炼丹 ${alchTotalRate}% (+${bonuses.alchemySuccessBonus}%)</div>
            <div class="hero-stat"><i>✦</i> 炼器 ${forgeTotalRate}% (+${bonuses.forgeSuccessBonus}%)</div>
            <div class="hero-stat"><i>✦</i> 灵宠 ${bonuses.activePets.length}/${bonuses.maxPetSlots}</div>
            <div class="hero-stat"><i>✦</i> 生长 +${bonuses.fieldGrowthPct}%</div>
            <div class="hero-stat"><i>✦</i> 可用 ${stones.totalMid}中</div>
          </div>

          <div class="hero-foot">
            <span class="hero-note">${esc(res.desc)}</span>
            <button type="button" class="pill-btn gold" data-open-hall="${this.uiState.selectedCard || 'field'}">✦ 踏入殿宇</button>
          </div>
        </div>
      </div>
    `;
  }

  renderLevel2(ctx) {
    const l2 = this.shadow.getElementById('dy-l2');
    l2.classList.toggle('is-open', this.uiState.l2Open);
    if (!this.uiState.l2Open) return;

    const { activeHall, activeSubTab } = this.uiState;
    const navItems = [
      { id: 'field', label: '灵药园' },
      { id: 'alchemy', label: '炼丹房' },
      { id: 'forge', label: '炼器房' },
      { id: 'pets', label: '灵宠房' },
      { id: 'gift', label: '迎客亭' },
    ];

    const tabLabels =
      activeHall === 'gift'
        ? { work: '赠礼结缘', config: '庄园共鸣' }
        : {
            work:
              activeHall === 'field'
                ? '九亩灵田'
                : activeHall === 'alchemy'
                  ? '丹方开炉'
                  : activeHall === 'forge'
                    ? '锻器温养'
                    : '灵宠驻守',
            config: '殿宇与器物',
          };

    let bodyHtml = '';
    if (activeSubTab === 'work') {
      if (activeHall === 'field') bodyHtml = renderFieldWorkspace(ctx);
      else if (activeHall === 'alchemy') bodyHtml = renderAlchemyWorkspace(ctx, this.uiState);
      else if (activeHall === 'forge') bodyHtml = renderForgeWorkspace(ctx, this.uiState);
      else if (activeHall === 'pets') bodyHtml = renderPetsWorkspace(ctx);
      else bodyHtml = renderGiftWorkspace(ctx, this.uiState);
    } else {
      if (activeHall === 'gift') {
        bodyHtml = renderManorOverviewTab(ctx.state, ctx.bonuses);
      } else {
        const gauges = this.buildHallGauges(activeHall, ctx);
        bodyHtml = renderFacilityConfigTab(activeHall, ctx.state, ctx.bonuses, gauges);
      }
    }

    l2.innerHTML = `
      <div class="l2-header">
        <div class="l2-nav">
          <button type="button" class="nav-pill back" data-close-l2="1">← 返回庄园</button>
          ${navItems
            .map(n => `<button type="button" class="nav-pill ${activeHall === n.id ? 'active' : ''}" data-switch-hall="${n.id}">${n.label}</button>`)
            .join('')}
        </div>
      </div>
      <div class="l2-subtabs">
        <div class="subtab-group">
          <button type="button" class="subtab-btn ${activeSubTab === 'work' ? 'active' : ''}" data-switch-subtab="work">${tabLabels.work}</button>
          <button type="button" class="subtab-btn ${activeSubTab === 'config' ? 'active' : ''}" data-switch-subtab="config">${tabLabels.config}</button>
        </div>
      </div>
      <div class="l2-body">${bodyHtml}</div>
    `;
  }

  buildHallGauges(hallId, ctx) {
    const { hero, state, bonuses, craftSync } = ctx;
    if (hallId === 'field') {
      const readyCount = state.plots.filter((p, i) => i < state.unlockedCount && p.herb && p.herb.stage >= p.herb.maxStage).length;
      return [
        { label: '已开垦灵田', valText: `${state.unlockedCount}/9 亩`, pct: (state.unlockedCount / 9) * 100 },
        { label: '综合生长加速', valText: `+${bonuses.fieldGrowthPct}%`, pct: Math.min(100, 18 + bonuses.fieldGrowthPct / 2.5), gold: true },
        { label: '珍稀变异概率', valText: `+${bonuses.fieldMutatePct}%`, pct: Math.min(100, 10 + bonuses.fieldMutatePct * 1.6) },
        { label: '当前成熟可采', valText: `${readyCount} 株`, pct: readyCount > 0 ? 100 : 6, gold: readyCount > 0 },
      ];
    }
    if (hallId === 'alchemy') {
      const alch = hero.炼丹 || {};
      const totalRate = craftSync?.alchemy?.targetMvu ?? Math.min(99, Number(alch.成功率 || 0));
      return [
        { label: 'MVU 同步炼丹成功率', valText: `${totalRate}%`, pct: totalRate, gold: true },
        { label: `丹道品阶 (${alch.阶级 || '未入门'})`, valText: `${Number(alch.熟练度 || 0)}/100`, pct: Number(alch.熟练度 || 0) },
        { label: '丹纹极品率加成', valText: `+${bonuses.alchemyQualityPct}%`, pct: Math.min(100, 12 + bonuses.alchemyQualityPct) },
      ];
    }
    if (hallId === 'forge') {
      const forge = hero.炼器 || {};
      const totalRate = craftSync?.forge?.targetMvu ?? Math.min(99, Number(forge.成功率 || 0));
      return [
        { label: 'MVU 同步炼器成功率', valText: `${totalRate}%`, pct: totalRate, gold: true },
        { label: `器道品阶 (${forge.阶级 || '未入门'})`, valText: `${Number(forge.熟练度 || 0)}/100`, pct: Number(forge.熟练度 || 0) },
        { label: '每轮器灵温养修复', valText: `-${bonuses.forgeRepairPerTurn}%/轮`, pct: Math.min(100, bonuses.forgeRepairPerTurn * 10) },
      ];
    }
    if (hallId === 'pets') {
      return [
        { label: '驻守灵宠席位', valText: `${bonuses.activePets.length}/${bonuses.maxPetSlots} 席`, pct: (bonuses.activePets.length / Math.max(1, bonuses.maxPetSlots)) * 100, gold: true },
        { label: '灵宠协同加速', valText: `+${bonuses.petSpeedBonusPct}%`, pct: Math.min(100, 10 + bonuses.petSpeedBonusPct) },
      ];
    }
    return [];
  }

  renderSwapModal(ctx) {
    const modal = this.shadow.getElementById('dy-swap-modal');
    const sc = this.uiState.swapContext;
    modal.classList.toggle('is-open', Boolean(sc));
    if (!sc) {
      modal.innerHTML = '';
      return;
    }
    const slotDef = (HALL_FACILITY_SLOTS[sc.hallId] || []).find(s => s.id === sc.slotId);
    const items = collectSwappableItems(ctx.stat, sc.hallId, slotDef);

    modal.innerHTML = `
      <div class="swap-box">
        <div class="modal-head">
          <div>
            <div class="sec-title">更换「${esc(slotDef?.slotName || '设施')}」</div>
            <div class="sec-sub">仅列出器物栏与储物袋中确属此类设施的可用物品，装入后加成差值随下一轮正文同步进 MVU。</div>
          </div>
          <button type="button" class="t-btn sq" data-close-swap="1">×</button>
        </div>
        <div class="sec-sub">适配物品：${items.length} 件</div>
        <div class="swap-list">
          ${
            items.length
              ? items
                  .map(
                    (it, idx) => `<div class="list-row" style="align-items:flex-start;">
                      <div class="list-row-main">
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                          <b style="color:var(--gold-hi);">${esc(it.name)}</b>
                          <span class="hc-tag gold">${formatTierLabel(it.tier)}</span>
                          <span class="hc-tag">${esc(it.sourceLabel)}</span>
                          ${it.levelText ? `<span class="hc-tag">${esc(it.levelText)}</span>` : ''}
                        </div>
                        <div class="sec-sub" style="margin-top:4px;">${esc(stripItemTag(it.desc))}</div>
                      </div>
                      <button type="button" class="pill-btn gold" data-equip-swap-idx="${idx}">预存装入</button>
                    </div>`
                  )
                  .join('')
              : '<div class="empty-box">暂无适配此槽的器物。<br/>当你在游历中获得对应的设施类物品后，就能在此更换。</div>'
          }
        </div>
      </div>
    `;
    this._lastSwapItems = items;
  }

  bindDelegatedEvents() {
    this.shadow.getElementById('dy-btn-close').onclick = () => this.setOpen(false);
    this.shadow.getElementById('dy-btn-sync').onclick = async () => {
      const btn = this.shadow.getElementById('dy-btn-sync');
      btn.textContent = '同步中...';
      await ensureImageLibraryLoaded(true);
      btn.textContent = '同步立绘';
      showToast('已同步道渊最新立绘库！', 'success');
      this.render();
    };

    this.shadow.addEventListener('input', e => {
      const t = e.target;
      if (t.id === 'dy-seed-search') {
        this.uiState.seedSearch = t.value;
        this.renderPlotModal(this.getRenderContext());
        const inp = this.shadow.getElementById('dy-seed-search');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      } else if (t.id === 'dy-custom-pill-name') {
        this.uiState.customPillName = t.value;
      } else if (t.id === 'dy-forge-name') {
        this.uiState.forgeTargetName = t.value;
      } else if (t.id === 'dy-gift-qty') {
        this.uiState.giftQty = Math.max(1, Number(t.value) || 1);
        this.uiState.giftDraftDirty = false;
        this.renderLevel2(this.getRenderContext());
      } else if (t.id === 'dy-gift-draft') {
        this.uiState.giftDraftText = t.value;
        this.uiState.giftDraftDirty = true;
      }
    });

    this.shadow.addEventListener('change', e => {
      if (e.target.id === 'dy-gift-item-sel') {
        this.uiState.giftItemKey = e.target.value;
        this.uiState.giftQty = 1;
        this.uiState.giftDraftDirty = false;
        this.renderLevel2(this.getRenderContext());
      }
    });

    this.shadow.addEventListener('click', async e => {
      if (e.target.id === 'dy-plot-modal') {
        this.uiState.plotModalId = null;
        this.renderPlotModal(this.getRenderContext());
        return;
      }
      if (e.target.id === 'dy-swap-modal') {
        this.uiState.swapContext = null;
        this.renderSwapModal(this.getRenderContext());
        return;
      }
      if (e.target.id === 'dy-pet-feed-modal') {
        this.uiState.feedPetName = '';
        this.renderPetFeedModalView(this.getRenderContext());
        return;
      }
      if (e.target.id === 'dy-lightbox-modal') {
        this.uiState.lightbox = null;
        this.renderLightboxModal();
        return;
      }

      const el = e.target.closest(
        '[data-toggle-pending-drawer],[data-undo-op],[data-clear-pending],[data-quick-advance],[data-open-hall],[data-close-l2],[data-switch-hall],[data-switch-subtab],[data-jump-hall],[data-open-plot-modal],[data-close-plot-modal],[data-unlock-plot],[data-upg-plot-sp],[data-plant-item],[data-harvest-plot],[data-harvest-all],[data-accel-plot],[data-uproot-plot],[data-upg-building],[data-upg-fac],[data-unequip-fac],[data-swap-fac],[data-close-swap],[data-equip-swap-idx],[data-select-recipe],[data-toggle-alch-mat],[data-start-alchemy],[data-start-custom-alchemy],[data-toggle-forge-mat],[data-start-forge],[data-temper-artifact],[data-toggle-pet],[data-feed-pet],[data-close-feed-modal],[data-confirm-feed-pet],[data-open-lightbox],[data-close-lightbox],[data-edit-portrait],[data-pick-rec],[data-gift-mood],[data-gift-next-phrase],[data-confirm-gift]'
      );
      if (!el) return;

      const ctx = this.getRenderContext();

      /* ===== 预存待办栏控制 ===== */
      if (el.dataset.togglePendingDrawer) {
        this.uiState.pendingDrawerOpen = !this.uiState.pendingDrawerOpen;
        this.renderPendingBar(ctx);
        return;
      }
      if (el.dataset.undoOp) {
        const res = removePendingOp(el.dataset.undoOp);
        if (res.removed) {
          const extra = res.pruned.length ? `（联动撤回依赖项：${res.pruned.join('、')}）` : '';
          showToast(`已撤销该条预存操作${extra}`, 'info');
          this.render();
        }
        return;
      }
      if (el.dataset.clearPending) {
        const res = clearAllPendingOps();
        if (res.cleared > 0) {
          showToast(`已清空全部 ${res.cleared} 项预存，冻结灵石与材料已恢复`, 'info');
          this.render();
        }
        return;
      }
      if (el.dataset.quickAdvance) {
        capturePreTurnBaseline();
        syncItemTaggingPrompt();
        const summary = summarizePendingForQuickAdvance(ctx);
        const sent = await triggerQuickTurnAdvance(summary);
        if (sent) {
          showToast('已发起闭关推进，本轮预存将随正文生成自动同步至 MVU！', 'success');
        } else {
          showToast('未检测到酒馆发送框，请在酒馆对话中任意发送一条消息即可同步', 'warning');
        }
        return;
      }

      /* ===== 导航 ===== */
      if (el.dataset.openHall) {
        this.uiState.selectedCard = el.dataset.openHall;
        this.uiState.activeHall = el.dataset.openHall;
        this.uiState.activeSubTab = 'work';
        this.uiState.plotModalId = null;
        this.uiState.l2Open = true;
        this.render();
        return;
      }
      if (el.dataset.closeL2) {
        this.uiState.l2Open = false;
        this.uiState.plotModalId = null;
        this.render();
        return;
      }
      if (el.dataset.switchHall || el.dataset.jumpHall) {
        this.uiState.activeHall = el.dataset.switchHall || el.dataset.jumpHall;
        this.uiState.selectedCard = this.uiState.activeHall;
        this.uiState.activeSubTab = 'work';
        this.uiState.plotModalId = null;
        this.render();
        return;
      }
      if (el.dataset.switchSubtab) {
        this.uiState.activeSubTab = el.dataset.switchSubtab;
        this.uiState.plotModalId = null;
        this.render();
        return;
      }

      /* ===== 灵药园预存操作 ===== */
      if (el.dataset.openPlotModal !== undefined) {
        this.uiState.plotModalId = Number(el.dataset.openPlotModal) || 0;
        this.uiState.seedSearch = '';
        this.renderPlotModal(ctx);
        return;
      }
      if (el.dataset.closePlotModal) {
        this.uiState.plotModalId = null;
        this.renderPlotModal(ctx);
        return;
      }
      if (el.dataset.unlockPlot !== undefined) {
        const idx = Number(el.dataset.unlockPlot);
        const plot = ctx.state.plots[idx];
        if (!plot || idx !== ctx.state.unlockedCount || ctx.state.unlockedCount >= 9) return;
        const rawCost = PLOT_UNLOCK_COSTS[idx] || 10000;
        const costMid = Math.max(1, Math.round(rawCost * (1 - (ctx.bonuses.root.bonuses.unlockDiscountPct || 0) / 100)));
        const q = enqueuePendingOp({
          type: 'unlock_plot',
          label: `开垦${plot.name}灵田（-${formatStoneCost(costMid)}）`,
          payload: { plotIdx: idx, costMid },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        showToast(`已预存开垦 ${plot.name}灵田（下一轮随正文扣灵石落库，可随时撤销）`, 'success');
        this.render();
        return;
      }
      if (el.dataset.upgPlotSp !== undefined) {
        const idx = Number(el.dataset.upgPlotSp);
        const plot = ctx.state.plots[idx];
        const nextSp = PLOT_SPIRIT_LEVELS[plot?.spiritLv || 1];
        if (!plot || !nextSp) return;
        const costMid = Math.max(1, Math.round(nextSp.cost * (1 - (ctx.bonuses.root.bonuses.spiritCostDiscountPct || 0) / 100)));
        const q = enqueuePendingOp({
          type: 'upgrade_plot_spirit',
          label: `提纯${plot.name}灵田灵力至「${nextSp.name}」（-${formatStoneCost(costMid)}）`,
          payload: { plotIdx: idx, nextLv: nextSp.lv, nextName: nextSp.name, costMid },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        showToast(`已预存提纯 ${plot.name}灵田至「${nextSp.name}」！`, 'success');
        this.render();
        return;
      }
      if (el.dataset.plantItem) {
        const itemName = el.dataset.plantItem;
        const plotIdx = Number(el.dataset.plantPlot);
        const plot = ctx.state.plots[plotIdx];
        const bagItem = ctx.stat?.主角?.储物袋?.[itemName];
        if (!plot || !bagItem) { showToast('可用原物不足，无法播种', 'warning'); return; }
        const itemDesc = String(bagItem.描述 || '');
        const hTier = detectHerbTier(itemName, itemDesc);
        const maxStage = getHerbMaxStage(hTier);
        const q = enqueuePendingOp({
          type: 'plant_herb',
          label: `在${plot.name}灵田播种「${itemName}」（消耗×1）`,
          payload: { plotIdx, itemName, itemDesc, herbTier: hTier, maxStage },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        this.uiState.plotModalId = null;
        showToast(`已预存播种「${itemName}」×1 入${plot.name}灵田（随下轮正文同步）`, 'success');
        this.render();
        return;
      }
      if (el.dataset.accelPlot !== undefined) {
        const idx = Number(el.dataset.accelPlot);
        const plot = ctx.state.plots[idx];
        const herb = plot?.herb;
        if (!herb || herb.stage >= herb.maxStage) return;
        const hTier = herb.tier || detectHerbTier(herb.name, herb.desc);
        const rawCost = getHerbAccelerateCost(hTier);
        const costMid = Math.max(1, Math.round(rawCost * (1 - (ctx.bonuses.fieldAccelDiscountPct || 0) / 100)));
        const sp = PLOT_SPIRIT_LEVELS[(plot.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
        const mutatedOnMature = !herb.mutated && Math.random() * 100 < sp.mutateBonus + ctx.bonuses.fieldMutatePct;
        const q = enqueuePendingOp({
          type: 'accel_plot',
          label: `催熟${plot.name}灵田「${herb.name}」1轮（-${formatStoneCost(costMid)}）`,
          payload: { plotIdx: idx, herbName: herb.name, costMid, mutatedOnMature },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        showToast(`已预存灵石催熟「${herb.name}」1轮！`, 'success');
        this.render();
        return;
      }
      if (el.dataset.harvestAll || el.dataset.harvestPlot !== undefined) {
        const targetPlots = el.dataset.harvestAll
          ? ctx.state.plots.filter((p, i) => i < ctx.state.unlockedCount && p.herb && p.herb.stage >= p.herb.maxStage)
          : [ctx.state.plots[Number(el.dataset.harvestPlot)]].filter(p => p?.herb && p.herb.stage >= p.herb.maxStage);

        if (!targetPlots.length) return;
        const harvestList = targetPlots.map(p => {
          const herb = p.herb;
          const sp = PLOT_SPIRIT_LEVELS[(p.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
          const totalChance = (ctx.bonuses.fieldYieldBonusPct || 0) + (sp.yieldBonus || 0);
          const guaranteed = Math.floor(totalChance / 100);
          const remChance = totalChance % 100;
          const extraYield = guaranteed + (Math.random() * 100 < remChance ? 1 : 0);
          const yieldQty = 2 + extraYield;
          const outName = herb.mutated ? `极品·${herb.name}` : herb.name;
          const cleanDesc = stripItemTag(herb.desc || '');
          const outDesc = herb.mutated
            ? `${cleanDesc || herb.name}（玄天仙庄灵田变异极品，药力远胜寻常）`
            : herb.desc || '玄天仙庄灵田悉心培育而成的成熟灵植';
          return { plotIdx: p.id, plotName: p.name, herbName: herb.name, outName, outDesc, yieldQty, mutated: Boolean(herb.mutated) };
        });

        const gainText = harvestList.map(h => `${h.outName}×${h.yieldQty}`).join('、');
        const q = enqueuePendingOp({
          type: 'harvest_plots',
          label: `采收成熟灵植入袋：${gainText}`,
          payload: { harvestList },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        this.uiState.plotModalId = null;
        showToast(`已预存采收：${gainText}（本轮即可直接用于播种或炼丹，下一轮随正文正式入袋）`, 'success');
        this.render();
        return;
      }
      if (el.dataset.uprootPlot !== undefined) {
        const idx = Number(el.dataset.uprootPlot);
        const plot = ctx.state.plots[idx];
        if (!plot?.herb) return;
        const q = enqueuePendingOp({
          type: 'uproot_plot',
          label: `铲除清理${plot.name}灵田（「${plot.herb.name}」）`,
          payload: { plotIdx: idx, herbName: plot.herb.name },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        this.uiState.plotModalId = null;
        showToast(`已预存清理${plot.name}灵田`, 'info');
        this.render();
        return;
      }

      /* ===== 殿宇建筑与内部设施预存升级/替换 ===== */
      if (el.dataset.upgBuilding) {
        const hallId = el.dataset.upgBuilding;
        const curLv = ctx.state.buildings[hallId] || 1;
        const nextT = getNextBuildingTierInfo(hallId, curLv);
        if (!nextT) return;
        const hallTitle = HALL_CN_NAMES[hallId] || '殿宇';
        const q = enqueuePendingOp({
          type: 'upgrade_building',
          label: `晋升${hallTitle}至「Lv.${curLv + 1} ${nextT.name}」（-${formatStoneCost(nextT.cost)}）`,
          payload: { hallId, nextLv: curLv + 1, nextName: nextT.name, costMid: nextT.cost },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        showToast(`已预存晋升「Lv.${curLv + 1} ${nextT.name}」，加成差值将随下一轮正文同步进 MVU！`, 'success');
        this.render();
        return;
      }

      if (el.dataset.upgFac) {
        const [hallId, slotId] = el.dataset.upgFac.split(':');
        const fac = ctx.state.facilities?.[hallId]?.[slotId];
        if (!fac || fac.equipped || fac.tier >= 9) return;
        const nextTier = fac.tier + 1;
        const costMid = getFacilityUpgradeCost(nextTier);
        const slotDef = (HALL_FACILITY_SLOTS[hallId] || []).find(s => s.id === slotId);
        const q = enqueuePendingOp({
          type: 'upgrade_facility',
          label: `精炼${HALL_CN_NAMES[hallId] || ''}「${slotDef?.slotName || slotId}」至${formatTierLabel(nextTier)}（-${formatStoneCost(costMid)}）`,
          payload: { hallId, slotId, slotName: slotDef?.slotName || slotId, nextTier, costMid },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        showToast(`已预存升阶「${slotDef?.slotName || '设施'}」至${formatTierLabel(nextTier)}！`, 'success');
        this.render();
        return;
      }

      if (el.dataset.unequipFac) {
        const [hallId, slotId] = el.dataset.unequipFac.split(':');
        const fac = ctx.state.facilities?.[hallId]?.[slotId];
        if (!fac?.equipped) return;
        const prevName = fac.equipped.name;
        const q = enqueuePendingOp({
          type: 'unequip_facility',
          label: `卸下${HALL_CN_NAMES[hallId] || ''}槽位原物「${prevName}」`,
          payload: { hallId, slotId, prevName },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        showToast(`已预存卸下「${prevName}」，加成差值将在下一轮同步校准`, 'info');
        this.render();
        return;
      }

      if (el.dataset.swapFac) {
        const [hallId, slotId] = el.dataset.swapFac.split(':');
        this.uiState.swapContext = { hallId, slotId };
        this.renderSwapModal(ctx);
        return;
      }
      if (el.dataset.closeSwap) {
        this.uiState.swapContext = null;
        this.renderSwapModal(ctx);
        return;
      }
      if (el.dataset.equipSwapIdx !== undefined) {
        const item = this._lastSwapItems?.[Number(el.dataset.equipSwapIdx)];
        const sc = this.uiState.swapContext;
        if (item && sc) {
          const slotDef = (HALL_FACILITY_SLOTS[sc.hallId] || []).find(s => s.id === sc.slotId);
          const q = enqueuePendingOp({
            type: 'equip_facility',
            label: `将「${item.name}（${formatTierLabel(item.tier)}）」装入${slotDef?.slotName || '设施槽'}`,
            payload: {
              hallId: sc.hallId,
              slotId: sc.slotId,
              item: {
                name: item.name,
                source: item.source,
                tier: item.tier,
                levelText: item.levelText,
                typeText: item.typeText,
                desc: item.desc,
              },
            },
          });
          if (!q.ok) { showToast(q.reason, 'warning'); return; }
          this.uiState.swapContext = null;
          showToast(`已预存装入「${item.name}」，加成差值将随下一轮正文同步进 MVU！`, 'success');
          this.render();
        }
        return;
      }

      /* ===== 灯箱 ===== */
      if (el.dataset.openLightbox) {
        const [hallId, lvStr] = el.dataset.openLightbox.split(':');
        this.uiState.lightbox = { hallId, lv: Number(lvStr) || 1 };
        this.renderLightboxModal();
        return;
      }
      if (el.dataset.closeLightbox) {
        this.uiState.lightbox = null;
        this.renderLightboxModal();
        return;
      }

      /* ===== 炼丹房预存开炉 ===== */
      if (el.dataset.selectRecipe) {
        this.uiState.selectedRecipeId = el.dataset.selectRecipe;
        this.render();
        return;
      }
      if (el.dataset.toggleAlchMat) {
        const mat = el.dataset.toggleAlchMat;
        const arr = this.uiState.customAlchemyMats || [];
        const i = arr.indexOf(mat);
        if (i >= 0) arr.splice(i, 1);
        else arr.push(mat);
        this.uiState.customAlchemyMats = arr;
        this.renderLevel2(ctx);
        return;
      }
      if (el.dataset.startAlchemy) {
        const recipe = BREAKTHROUGH_RECIPES.find(r => r.id === el.dataset.startAlchemy);
        if (!recipe) return;
        const bag = ctx.stat?.主角?.储物袋 || {};
        const findKey = mName => {
          if (bag[mName]?.数量 > 0) return mName;
          for (const [k, v] of Object.entries(bag)) {
            if (Number(v?.数量 || 0) > 0 && (k.includes(mName) || mName.includes(k))) return k;
          }
          return '';
        };
        const matsUsed = [];
        for (const m of recipe.mainMats) {
          const k = findKey(m);
          if (!k) {
            showToast(`可用库存缺少核心主药「${m}」，禁止凭空开炉`, 'warning');
            return;
          }
          matsUsed.push(k);
        }
        for (const a of recipe.auxMats) {
          const k = findKey(a);
          if (k && !matsUsed.includes(k)) matsUsed.push(k);
        }

        const fac = ctx.state.facilities.alchemy;
        const cauldronDesc = fac.cauldron.equipped
          ? `${fac.cauldron.equipped.name}（${stripItemTag(fac.cauldron.equipped.desc)}）`
          : `${formatTierLabel(fac.cauldron.tier)}青铜丹炉`;
        const fireDesc = fac.fire.equipped
          ? `${fac.fire.equipped.name}（${stripItemTag(fac.fire.equipped.desc)}）`
          : `${formatTierLabel(fac.fire.tier)}丹火`;
        const successRate = ctx.craftSync.alchemy.targetMvu;
        const gfAlch = ctx.bonuses.gongfa?.active?.alchemy;
        const hallTierName = getBuildingTierInfo('alchemy', ctx.state.buildings.alchemy).name;

        const q = enqueuePendingOp({
          type: 'alchemy_brew',
          label: `开炉炼制${formatTierLabel(recipe.tier)}「${recipe.name}」（耗材：${matsUsed.join('、')}）`,
          payload: {
            mode: 'recipe',
            recipeId: recipe.id,
            pillName: recipe.name,
            tier: recipe.tier,
            realm: recipe.realm,
            matsUsed,
            successRate,
            qualityPct: ctx.bonuses.alchemyQualityPct,
            doublePillChance: ctx.bonuses.alchemyDoublePillChance,
            protectHerbChance: ctx.bonuses.alchemyProtectHerbChance,
            cauldronDesc,
            fireDesc,
            gongfaName: gfAlch?.name || '',
            gongfaGrade: gfAlch?.grade?.label || '',
            hallTierName,
          },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        showToast(`已预存开炉炼制「${recipe.name}」！下一轮发消息将随正文自动炼制并同步 MVU`, 'success');
        this.render();
        return;
      }
      if (el.dataset.startCustomAlchemy) {
        const picked = (this.uiState.customAlchemyMats || []).slice();
        if (!picked.length) {
          showToast('请先从储物袋勾选至少 1 味真实药材，不允许凭空开炉', 'warning');
          return;
        }
        const pillName = (this.uiState.customPillName || '').trim() || '灵丹';
        const fac = ctx.state.facilities.alchemy;
        const cauldronDesc = fac.cauldron.equipped
          ? `${fac.cauldron.equipped.name}（${stripItemTag(fac.cauldron.equipped.desc)}）`
          : `${formatTierLabel(fac.cauldron.tier)}青铜丹炉`;
        const fireDesc = fac.fire.equipped
          ? `${fac.fire.equipped.name}（${stripItemTag(fac.fire.equipped.desc)}）`
          : `${formatTierLabel(fac.fire.tier)}丹火`;
        const successRate = ctx.craftSync.alchemy.targetMvu;
        const gfAlch = ctx.bonuses.gongfa?.active?.alchemy;
        const hallTierName = getBuildingTierInfo('alchemy', ctx.state.buildings.alchemy).name;

        const q = enqueuePendingOp({
          type: 'alchemy_brew',
          label: `自由开炉炼制「${pillName}」（耗材：${picked.join('、')}）`,
          payload: {
            mode: 'custom',
            pillName,
            tier: 0,
            realm: '',
            matsUsed: picked,
            successRate,
            qualityPct: ctx.bonuses.alchemyQualityPct,
            doublePillChance: ctx.bonuses.alchemyDoublePillChance,
            protectHerbChance: ctx.bonuses.alchemyProtectHerbChance,
            cauldronDesc,
            fireDesc,
            gongfaName: gfAlch?.name || '',
            gongfaGrade: gfAlch?.grade?.label || '',
            hallTierName,
          },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        this.uiState.customAlchemyMats = [];
        showToast(`已预存自由开炉炼制「${pillName}」！下一轮将随正文同步结算`, 'success');
        this.render();
        return;
      }

      /* ===== 炼器房预存开炉与温养 ===== */
      if (el.dataset.toggleForgeMat) {
        const mat = el.dataset.toggleForgeMat;
        const arr = this.uiState.forgeSelectedMats || [];
        const i = arr.indexOf(mat);
        if (i >= 0) arr.splice(i, 1);
        else arr.push(mat);
        this.uiState.forgeSelectedMats = arr;
        this.renderLevel2(ctx);
        return;
      }
      if (el.dataset.startForge) {
        const picked = (this.uiState.forgeSelectedMats || []).slice();
        if (!picked.length) {
          showToast('请先从储物袋勾选至少 1 种真实锻造材料，不允许凭空锻器', 'warning');
          return;
        }
        const targetName = (this.uiState.forgeTargetName || '').trim() || '灵器';
        const fac = ctx.state.facilities.forge;
        const anvilDesc = fac.anvil.equipped ? fac.anvil.equipped.name : `${formatTierLabel(fac.anvil.tier)}玄铁锻台`;
        const flameDesc = fac.flame.equipped ? fac.flame.equipped.name : `${formatTierLabel(fac.flame.tier)}淬火熔炉`;
        const successRate = ctx.craftSync.forge.targetMvu;
        const gfForge = ctx.bonuses.gongfa?.active?.forge;
        const hallTierName = getBuildingTierInfo('forge', ctx.state.buildings.forge).name;

        const q = enqueuePendingOp({
          type: 'forge_craft',
          label: `开炉锻造「${targetName}」（耗材：${picked.join('、')}）`,
          payload: {
            targetName,
            matsUsed: picked,
            successRate,
            protectMatChance: ctx.bonuses.forgeProtectMatChance,
            anvilDesc,
            flameDesc,
            gongfaName: gfForge?.name || '',
            gongfaGrade: gfForge?.grade?.label || '',
            hallTierName,
          },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        this.uiState.forgeSelectedMats = [];
        showToast(`已预存开炉锻造「${targetName}」！下一轮将随正文锻器并同步 MVU`, 'success');
        this.render();
        return;
      }
      if (el.dataset.temperArtifact) {
        const artName = el.dataset.temperArtifact;
        const already = ctx.pendingOps.some(o => o.type === 'temper_artifact' && o.payload?.artifactName === artName);
        if (already) {
          showToast(`「${artName}」已在本轮预存温养队列中`, 'info');
          return;
        }
        const repairAmount = Math.max(8, (ctx.bonuses.forgeRepairPerTurn || 1) * 2);
        const q = enqueuePendingOp({
          type: 'temper_artifact',
          label: `器灵温养「${artName}」（额外修复损耗 -${repairAmount}%）`,
          payload: { artifactName: artName, repairAmount },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        showToast(`已预存温养「${artName}」，下一轮随正文修复损耗！`, 'success');
        this.render();
        return;
      }

      /* ===== 灵宠房预存派遣与投喂 ===== */
      if (el.dataset.togglePet) {
        const petName = el.dataset.togglePet;
        const isOn = ctx.bonuses.activePets.includes(petName);
        const mode = isOn ? 'recall' : 'station';
        const q = enqueuePendingOp({
          type: 'toggle_pet',
          label: isOn ? `撤回灵宠「${petName}」驻守` : `派遣灵宠「${petName}」驻守灵田`,
          payload: { petName, mode },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        showToast(isOn ? `已预存撤回「${petName}」` : `已预存派遣「${petName}」驻守灵田！`, 'success');
        this.render();
        return;
      }
      if (el.dataset.feedPet) {
        this.uiState.feedPetName = el.dataset.feedPet;
        this.renderPetFeedModalView(ctx);
        return;
      }
      if (el.dataset.closeFeedModal) {
        this.uiState.feedPetName = '';
        this.renderPetFeedModalView(ctx);
        return;
      }
      if (el.dataset.confirmFeedPet) {
        const itemName = el.dataset.confirmFeedPet;
        const petName = this.uiState.feedPetName;
        const bagItem = ctx.stat?.主角?.储物袋?.[itemName];
        if (!itemName || !petName || !bagItem) return;
        const feedMult = 1 + (ctx.bonuses.petFeedBoostPct || 0) / 100;
        const tier = detectHerbTier(itemName, bagItem.描述);
        const addFavor = Math.min(20, Math.round((3 + tier) * feedMult));
        const addMp = Math.min(60, Math.round((12 + tier * 3) * feedMult));
        const addExp = Math.min(40, Math.round((4 + tier * 2) * feedMult));

        const q = enqueuePendingOp({
          type: 'feed_pet',
          label: `投喂灵宠「${petName}」食「${itemName}」（亲密+${addFavor}/灵力+${addMp}/修为+${addExp}）`,
          payload: { petName, itemName, addFavor, addMp, addExp },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        this.uiState.feedPetName = '';
        showToast(`已预存投喂「${petName}」，下一轮随正文更新灵宠数值！`, 'success');
        this.render();
        return;
      }

      /* ===== 自定义立绘 ===== */
      if (el.dataset.editPortrait) {
        const name = el.dataset.editPortrait;
        const hw = getHostWindow();
        const url = hw.prompt(`为「${name}」设置自定义立绘 URL（留空恢复默认自动匹配）：`, '');
        if (url !== null) {
          saveCustomPortrait(name, url);
          showToast('立绘已更新！', 'success');
          this.render();
        }
        return;
      }

      /* ===== 迎客亭预存赠礼 ===== */
      if (el.dataset.pickRec) {
        this.uiState.giftRecKey = el.dataset.pickRec;
        this.uiState.giftDraftDirty = false;
        this.render();
        return;
      }
      if (el.dataset.giftMood) {
        this.uiState.giftMood = el.dataset.giftMood;
        this.uiState.giftDraftDirty = false;
        this.render();
        return;
      }
      if (el.dataset.giftNextPhrase) {
        this.uiState.giftVariantIdx = (this.uiState.giftVariantIdx || 0) + 1;
        this.uiState.giftDraftDirty = false;
        this.render();
        return;
      }
      if (el.dataset.confirmGift) {
        const itemSel = this.shadow.getElementById('dy-gift-item-sel');
        const qtyInput = this.shadow.getElementById('dy-gift-qty');
        const draftTa = this.shadow.getElementById('dy-gift-draft');
        const itemName = itemSel?.value;
        const qty = Math.max(1, Number(qtyInput?.value) || 1);
        const dialogue = draftTa?.value?.trim();
        if (!itemName || !dialogue) return;

        const recipients = [];
        for (const [n, o] of Object.entries(ctx.stat?.道侣 || {})) recipients.push({ key: `道侣:${n}`, name: n, role: '道侣', favor: Number(o?.亲密 ?? 100) });
        for (const [n, o] of Object.entries(ctx.stat?.人物 || ctx.stat?.NPC || {})) recipients.push({ key: `人物:${n}`, name: n, role: o?.身份 || '人物', favor: Number(o?.好感度 ?? o?.好感 ?? 0) });
        for (const [n, o] of Object.entries(ctx.stat?.灵宠 || {})) recipients.push({ key: `灵宠:${n}`, name: n, role: '灵宠', favor: Number(o?.亲密度 ?? 50) });
        const rec = recipients.find(r => r.key === this.uiState.giftRecKey) || recipients[0];
        if (!rec) return;

        const mood = this.uiState.giftMood || (rec.favor < 0 ? 'evil' : rec.favor >= 40 ? 'friendly' : 'neutral');
        const moodMap = { friendly: '友好结缘', neutral: '平淡礼数', evil: '羞辱震慑' };

        const q = enqueuePendingOp({
          type: 'send_gift',
          label: `赠予${rec.role}「${rec.name}」：${itemName}×${qty}（${moodMap[mood] || '礼数'}）`,
          payload: {
            recKey: rec.key,
            recName: rec.name,
            recRole: rec.role,
            itemName,
            qty,
            mood,
            moodLabel: moodMap[mood] || '平淡',
            dialogue,
          },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        this.uiState.giftDraftDirty = false;
        showToast(`已预存向「${rec.name}」赠礼「${itemName}」×${qty}！下一轮发消息将随正文自然触发反应`, 'success');
        this.render();
      }
    });
  }
}
