/**
 * 玄天仙庄 Shadow DOM 悬浮窗主渲染与交互控制器 (v1.7.1)
 * - 全部建设与交互操作统一进入预存待办队列（enqueuePendingOp），零聊天输入框污染
 * - 顶栏下方实时展示「待随下轮正文同步」折叠条（支持单条撤销、一键清空与可选「闭关推进本轮」）
 * - 全界面基于 projectManorContext 乐观投影实时展示预扣后的可用灵石、库存与目标 MVU 成功率
 */

import {
  ACQUIRED_MANOR_OPEN_COST_LOW,
  BREAKTHROUGH_RECIPES,
  HALL_FACILITY_SLOTS,
  PLOT_SPIRIT_LEVELS,
  PLOT_UNLOCK_COSTS,
  describeFacilitySlotEffect,
  detectHerbTier,
  formatTierLabel,
  getBuildingTierInfo,
  getHerbAccelerateCost,
  getHerbMaxStage,
  getNextBuildingTierInfo,
} from '../core/manorData.js';
import {
  applyManorCostMultiplier,
  collectSwappableItems,
  formatStoneCost,
  getFacilityUpgradeCost,
  getSlotEffectiveTier,
  loadManorState,
} from '../core/manorState.js';
import {
  HALL_CN_NAMES,
  capturePreTurnBaseline,
  clearAllPendingOps,
  enqueuePendingOp,
  projectManorContext,
  removePendingOp,
  stableRoll,
  summarizePendingForQuickAdvance,
} from '../core/pendingSyncEngine.js';
import { syncItemTaggingPrompt } from '../core/promptInjector.js';
import {
  checkFarmingFortune,
  getHostDocument,
  getHostWindow,
  getStateStorageKey,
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
import { getCachedAppraisal } from '../core/marketEngine.js';
import { getHallImageUrl, getOrbIconUrl, getRitualImageUrl, getHomeArtUrl, getSealIconUrl } from './assetRegistry.js';
import { ensureImageLibraryLoaded, resolveUserPortrait, saveCustomPortrait } from './portraitManager.js';
import { hudStyles } from './hudStyles.js';
import { buildShadowStyles } from './themes.js';
import { esc, renderFacilityConfigTab } from './facilityUpgradeView.js';
import { renderHeroCompassTab, renderHeroRootsAndManorTab } from './heroOverviewView.js';
import {
  renderAlchemyWorkspace,
  renderFieldWorkspace,
  renderForgeWorkspace,
  renderGiftWorkspace,
  giftRecipients,
  renderPetFeedModal,
  renderPetsWorkspace,
  renderPlotActionModal,
} from './hallWorkspaces.js';

import { featureStyles } from './featureStyles.js';
import {
  eventSlip, featureDialog, featureOperation, newFeatureDraft, renderGuard, renderMarket,
  updateFeatureInput, walletStrip,
} from './featureViews.js';

const HOST_ID = 'dy-manor-shadow-host';

const HALLS = [
  ['field', '灵药园'], ['alchemy', '炼丹房'], ['forge', '炼器房'], ['pets', '灵宠房'], ['gift', '迎客亭'],
];
const LOCATIONS = [['hero', '道主总览'], ...HALLS];
const tabsFor = hall => hall === 'hero' ? {work:'天命罗盘',config:'命格与共鸣',guard:'破境护道'}
  : hall === 'gift' ? {work:'执笺赠礼',market:'坊市行市'}
  : {work:({field:'九亩灵田',alchemy:'丹方开炉',forge:'锻器温养',pets:'灵宠驻守'})[hall],config:'殿宇与器物'};
const rendered = new WeakMap();

// Keep unchanged DOM nodes, scroll containers, native disclosures and text composition alive on same-view updates.
function paint(el, markup) {
  if (!el || rendered.get(el) === markup) return;
  rendered.set(el, markup);
  if (!el.ownerDocument?.createElement) { el.innerHTML = markup; return; }
  const template = el.ownerDocument.createElement('template');
  template.innerHTML = markup;
  reconcile(el, template.content);
}
function reconcile(live, next) {
  let old = live.firstChild;
  for (const fresh of [...next.childNodes]) {
    if (!old) { live.appendChild(fresh); continue; }
    const following = old.nextSibling;
    if (old.nodeName !== fresh.nodeName || (old.id || '') !== (fresh.id || '')) {
      old.replaceWith(fresh);
    } else if (old.nodeType === 3 || old.nodeType === 8) {
      if (old.data !== fresh.data) old.data = fresh.data;
    } else if (old.nodeType === 1) {
      for (const a of [...old.attributes]) {
        if (fresh.hasAttribute(a.name)) continue;
        if (old.localName === 'details' && a.name === 'open') continue;
        if (old.localName === 'img' && a.name === 'hidden' && old.getAttribute('src') === fresh.getAttribute('src')) continue;
        old.removeAttribute(a.name);
      }
      for (const a of fresh.attributes) {
        if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value);
      }
      // Inputs are controlled by uiState. Avoid overwriting an active IME or moving the caret on no-op refresh.
      if (old.localName === 'input' || old.localName === 'textarea') {
        if (old.value !== fresh.value && old !== old.getRootNode().activeElement) old.value = fresh.value;
      } else {
        const selected = fresh.localName === 'select' ? fresh.value : null;
        if (!old.isEqualNode(fresh)) reconcile(old, fresh);
        if (selected !== null && old.value !== selected) old.value = selected;
      }
    }
    old = following;
  }
  while (old) { const following = old.nextSibling; old.remove(); old = following; }
}
function sigil(id) { return `<img class="xy-sigil" src="${esc(getSealIconUrl(id))}" alt="" />`; }
function activeModal(shadow) { return shadow?.querySelector?.('.swap-modal.is-open'); }

export class ManorHudController {
  constructor() {
    this.hostEl = null;
    this.shadow = null;
    this.styleEl = null;
    this.orbEl = null;
    this.badgeEl = null;
    this.winEl = null;
    this.isOpen = false;
    this._prevL2Route = '';

    this.scope = getStateStorageKey();
    this.resetDrafts();
  }

  resetDrafts() {
    this.uiState = {
      ...newFeatureDraft(),
      l2Open: false,
      activeHall: 'field',
      activeSubTab: 'work',
      selectedCard: 'field',
      pendingDrawerOpen: false,
      rootLoreOpen: false,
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

    this.styleEl = doc.createElement('style');
    this.styleEl.textContent = buildShadowStyles() + hudStyles + featureStyles;
    this.shadow.appendChild(this.styleEl);

    const wrap = doc.createElement('div');
    wrap.innerHTML = `
      <button type="button" class="xy-orb" id="dy-orb" aria-label="打开玄天仙庄" aria-controls="dy-win" aria-expanded="false" title="打开玄天仙庄">
        <img src="${getOrbIconUrl()}" alt="" />
        <span class="xy-event-mark" id="dy-event-mark" aria-hidden="true" hidden></span>
        <span class="xy-orb-count" id="dy-orb-badge" aria-hidden="true"></span>
      </button>
      <section class="panel-window" id="dy-win" role="dialog" aria-label="玄天仙庄" inert>
        <header class="xy-topbar" id="dy-topbar">
          <div class="xy-brand">${sigil('orb')}<div><b id="dy-brand-title">玄天仙庄</b><small id="dy-brand-sub"></small></div></div>
          <button type="button" class="xy-wallet" id="dy-stones" data-show-wallet="1" aria-haspopup="dialog" title="查阅四品灵石账"></button>
          <div class="xy-tools">
            <button type="button" id="dy-btn-sync" class="xy-sync" title="同步立绘库" aria-label="同步立绘库"><span aria-hidden="true">↻</span><span>同步立绘</span></button>
            <button type="button" class="xy-close" id="dy-btn-close" aria-label="收起仙庄">×</button>
          </div>
        </header>
        <aside class="xy-event" id="dy-event-bar" aria-label="洞天奇遇笺" hidden></aside>
        <aside class="pending-bar" id="dy-pending-bar" aria-label="预存玉简"></aside>
        <div class="stage">
          <main class="xy-home" id="dy-l1" aria-label="仙庄首页"></main>
          <section class="xy-l2" id="dy-l2" aria-label="殿内工作台" inert></section>
          <div class="swap-modal" id="dy-plot-modal" role="dialog" aria-modal="true" aria-label="灵田操作"></div>
          <div class="swap-modal" id="dy-swap-modal" role="dialog" aria-modal="true" aria-label="更换器物"></div>
          <div class="swap-modal" id="dy-pet-feed-modal" role="dialog" aria-modal="true" aria-label="灵宠投喂"></div>
          <div class="swap-modal" id="dy-lightbox-modal" role="dialog" aria-modal="true" aria-label="殿宇赏图"></div>
        </div>
        <div class="swap-modal" id="dy-feature-modal" role="dialog" aria-modal="true" aria-label="仙庄详情"></div>
        <div class="resize-handle" id="dy-resizer"></div>
      </section>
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
    this._unlisten?.();
    this.hostEl?.remove();
    this.hostEl = null;
    this.shadow = null;
  }

  getViewport() {
    const hw = getHostWindow();
    const vv = hw.visualViewport;
    return {
      offsetX: Math.round(vv?.offsetLeft || 0),
      offsetY: Math.round(vv?.offsetTop || 0),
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
      ? Math.max(1, vp.width - 12)
      : Math.min(vp.width - 24, Math.max(860, Math.min(1320, Math.round(vp.width * 0.74))));
    const defaultH = isMobile
      ? Math.max(1, Math.min(vp.height - 16, Math.round(vp.height * 0.94)))
      : Math.min(vp.height - 24, Math.max(560, Math.min(880, Math.round(vp.height * 0.82))));
    const defaultLeft = Math.max(6, Math.round((vp.width - defaultW) / 2));
    const defaultTop = Math.max(8, Math.round((vp.height - defaultH) / 2));

    const defaultOrbLeft = Math.max(10, vp.width - 66);
    const defaultOrbTop = mysticExists ? Math.min(vp.height - 60, 146) : 86;

    const w = isMobile ? defaultW : Math.min(vp.width - 10, Math.max(330, saved?.w || defaultW));
    const h = isMobile ? defaultH : Math.min(vp.height - 10, Math.max(380, saved?.h || defaultH));
    const left = isMobile ? defaultLeft + vp.offsetX : Math.max(5, Math.min(vp.width - w - 5, saved?.left ?? defaultLeft));
    const top = isMobile ? defaultTop + vp.offsetY : Math.max(5, Math.min(vp.height - h - 5, saved?.top ?? defaultTop));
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
    const saveWindow = this.isOpen && this.getViewport().width > 680;
    const or = this.orbEl.getBoundingClientRect();
    saveLayout({
      w: saveWindow && wr.width > 120 ? Math.round(wr.width) : prev.w,
      h: saveWindow && wr.height > 120 ? Math.round(wr.height) : prev.h,
      left: saveWindow && wr.width > 120 ? Math.round(wr.left) : prev.left,
      top: saveWindow && wr.width > 120 ? Math.round(wr.top) : prev.top,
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
    let movedOrb = false;

    this.orbEl.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const r = this.orbEl.getBoundingClientRect();
      movedOrb = false;
      dragOrb = { id: e.pointerId, sx: e.clientX, sy: e.clientY, left: r.left, top: r.top, moved: false };
      this.orbEl.setPointerCapture?.(e.pointerId);
    });
    this.orbEl.addEventListener('click', e => {
      if (!movedOrb || e.detail === 0) this.setOpen(!this.isOpen);
      movedOrb = false;
    });

    topbar.addEventListener('pointerdown', e => {
      if (e.button !== 0 || this.getViewport().width <= 680 || e.target.closest('button')) return;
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

    const onMove = e => {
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
        this.winEl.style.width = `${Math.max(330, Math.min(vp.width - this.winEl.getBoundingClientRect().left - 5, resizeWin.w + (e.clientX - resizeWin.sx)))}px`;
        this.winEl.style.height = `${Math.max(380, Math.min(vp.height - this.winEl.getBoundingClientRect().top - 5, resizeWin.h + (e.clientY - resizeWin.sy)))}px`;
      }
    };

    const onUp = e => {
      if (dragOrb && dragOrb.id === e.pointerId) {
        movedOrb = dragOrb.moved;
        dragOrb = null;
        if (movedOrb) this.persistLayout();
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
    hw.addEventListener('pointermove', onMove);
    hw.addEventListener('pointerup', onUp);
    hw.addEventListener('pointercancel', onUp);
    const onResize = () => this.applySavedLayout();
    hw.addEventListener('resize', onResize);
    hw.visualViewport?.addEventListener?.('resize', onResize);
    hw.visualViewport?.addEventListener?.('scroll', onResize);
    this._unlisten = () => {
      hw.removeEventListener('pointermove', onMove);
      hw.removeEventListener('pointerup', onUp);
      hw.removeEventListener('pointercancel', onUp);
      hw.removeEventListener('resize', onResize);
      hw.visualViewport?.removeEventListener?.('resize', onResize);
      hw.visualViewport?.removeEventListener?.('scroll', onResize);
    };
  }

  setOpen(open) {
    this.isOpen = Boolean(open);
    this.winEl.classList.toggle('is-open', this.isOpen);
    this.winEl.inert = !this.isOpen;
    this.orbEl.setAttribute?.('aria-expanded', String(this.isOpen));
    if (this.isOpen) {
      this.onOpenPanel?.();
      ensureImageLibraryLoaded(false).then(() => this.render());
      this.render();
      (activeModal(this.shadow)?.querySelector('button') || this.shadow.getElementById('dy-btn-close'))?.focus?.({ preventScroll: true });
    } else this.orbEl.focus?.({ preventScroll: true });
  }

  refreshVisibility() {
    const settings = loadSettings();
    const mvu = readLatestMvuData();
    const fortune = checkFarmingFortune(mvu?.stat_data);
    const cardOk = !settings.onlyDaoyuan || isDaoyuanCardActive();
    const allowAcquired = settings.allowAcquiredManor !== false;
    const visible = settings.forceShow || (cardOk && ((fortune.hasFortune && !fortune.suppressed) || allowAcquired));

    if (this.orbEl) this.orbEl.style.display = visible ? 'flex' : 'none';
    if (!visible && this.isOpen) this.setOpen(false);

    const state = loadManorState();
    const ready = state.plots.filter((p, i) => i < state.unlockedCount && p.herb && p.herb.stage >= p.herb.maxStage).length;
    const pendingLen = Array.isArray(state.pendingOps) ? state.pendingOps.length : 0;
    const badgeCount = pendingLen || ready;
    if (this.orbEl) this.orbEl.title = ['玄天仙庄', pendingLen ? `${pendingLen} 项预存` : '', ready ? `${ready} 株成熟` : ''].filter(Boolean).join(' · ');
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
    const scope = getStateStorageKey();
    if (scope !== this.scope) {
      this.scope = scope;
      this.resetDrafts();
      // Do not expose the last conversation's people, gift draft or market selection.
      paint(this.shadow?.getElementById('dy-l2'),'');
    }
    this.refreshVisibility();
    if (!this.shadow) return;
    const ctx = this.getRenderContext();
    if (!ctx.accessMode?.isOpened) {
      Object.assign(this.uiState, { l2Open: false, plotModalId: null, feedPetName: '', swapContext: null, lightbox: null });
    }
    this.renderTopBar(ctx);
    this.renderPendingBar(ctx);
    const event = this.shadow.getElementById('dy-event-bar');
    const slip = eventSlip(ctx,this.uiState);
    const isMajor = Boolean(slip && ctx.state.eventState?.activeEvent?.tier === 'major');
    event.hidden = !slip;
    event.classList?.toggle?.('xy-event-major', isMajor);
    paint(event,slip);
    const mark = this.shadow.getElementById('dy-event-mark');
    mark.hidden = !slip;
    mark.textContent = slip ? (isMajor ? '❖ 天机' : '✦ 奇遇') : '';
    mark.classList?.toggle?.('xy-event-mark-major', isMajor);
    this.orbEl.classList?.toggle?.('is-major-omen', isMajor);
    this.orbEl.classList?.toggle?.('is-daily-omen', Boolean(slip && !isMajor));
    this.orbEl.setAttribute?.('aria-label',slip ? (isMajor ? '打开玄天仙庄，有紫气天机笺' : '打开玄天仙庄，有洞天奇遇') : '打开玄天仙庄');
    if (slip) this.orbEl.title += isMajor ? ' · 有紫气天机笺' : ' · 有洞天奇遇';
    this.renderLevel1(ctx);
    this.renderLevel2(ctx);
    this.renderPlotModal(ctx);
    this.renderSwapModal(ctx);
    this.renderPetFeedModalView(ctx);
    this.renderLightboxModal();
    const modal = this.shadow.getElementById('dy-feature-modal');
    modal.setAttribute?.('aria-label',this.uiState.featureDialog === 'wallet' ? '四品灵石账' : '伴修席');
    this.showModal(modal,featureDialog(ctx,this.uiState));
  }

  renderTopBar({ stones, accessMode }) {
    this.shadow.getElementById('dy-brand-sub').textContent = accessMode?.isOrdinary ? '随身灵庄' : accessMode?.isInnate ? '先天福地' : accessMode?.isOpened ? '后天洞府' : '玄天界';
    paint(this.shadow.getElementById('dy-stones'),walletStrip(stones));
  }

  renderPendingBar(ctx) {
    const bar = this.shadow.getElementById('dy-pending-bar');
    const { pendingOps, autoSyncItems, frozenLow, hasPendingWork, accessMode } = ctx;
    const conflicts = ctx.invalidatedOps || [];
    const show = Boolean(conflicts.length || (accessMode?.isOpened && hasPendingWork));
    bar.classList.toggle('is-visible', show);
    if (!show) { this.uiState.pendingDrawerOpen = false; paint(bar, ''); return; }
    const open = this.uiState.pendingDrawerOpen;
    const summary = [
      conflicts.length ? `${conflicts.length} 项待核对` : '',
      pendingOps.length ? `${pendingOps.length} 项预存` : '',
      frozenLow > 0 ? `冻结 ${formatStoneCost(frozenLow)}` : '',
      ctx.incomeLow > 0 ? `待入账折合 ${formatStoneCost(ctx.incomeLow)}` : '',
      !pendingOps.length && autoSyncItems.length ? '有加成待同步' : '',
    ].filter(Boolean).join(' · ');
    paint(bar, `
      <button type="button" class="xy-ledger-head" data-toggle-pending-drawer="1" aria-expanded="${Boolean(open)}" aria-controls="dy-pending-items">
        <span class="xy-ledger-seal" aria-hidden="true">简</span><span><b>待随下轮正文同步</b><small>${esc(summary)}</small></span>
        <span class="xy-ledger-more">${open ? '收起' : '明细'} <i>${open ? '⌃' : '⌄'}</i></span>
      </button>
      <div class="xy-ledger-drawer" id="dy-pending-items" ${open ? '' : 'hidden'}>
        ${conflicts.length ? `<p class="xy-bad">以下玉简已保留，请核对原物或撤销后重选。</p>
           <ol>${conflicts.map(({op,reason}) => `<li><span>${esc(op.label)} · ${esc(reason)}</span><button type="button" class="pb-btn" data-undo-op="${esc(op.id)}">撤销</button></li>`).join('')}</ol>` : ''}
         <ol>${pendingOps.map(op => `<li><span>${esc(op.label)}</span><button type="button" class="pb-btn" data-undo-op="${esc(op.id)}">撤销</button></li>`).join('')}</ol>
        ${autoSyncItems.map(txt => `<p class="xy-auto"><b>自动差量</b> ${esc(txt)}</p>`).join('')}
        <div class="xy-ledger-actions">
          ${pendingOps.length || conflicts.length ? '<button type="button" class="pb-btn danger" data-clear-pending="1">清空预存</button>' : ''}
          ${!conflicts.length && loadSettings().autoSend !== false ? '<button type="button" class="pb-btn gold" data-quick-advance="1">闭关推进本轮</button>' : ''}
        </div>
      </div>`);
  }

  showModal(modal, html) {
    const wasOpen = modal.classList.contains('is-open');
    const isOpen = Boolean(html);
    if (isOpen && !wasOpen) this._modalInvoker = this.shadow.activeElement;
    paint(modal, html);
    modal.classList.toggle('is-open', isOpen);
    modal.inert = !isOpen;
    if (isOpen !== wasOpen) {
      const block = Boolean(activeModal(this.shadow));
      this.shadow.getElementById('dy-topbar').inert = block;
      this.shadow.getElementById('dy-pending-bar').inert = block;
      this.shadow.getElementById('dy-event-bar').inert = block;
      this.shadow.getElementById('dy-l1').inert = block || this.uiState.l2Open;
      this.shadow.getElementById('dy-l2').inert = block || !this.uiState.l2Open;
    }
    if (isOpen && !wasOpen) modal.querySelector?.('button,[tabindex="0"]')?.focus?.({preventScroll:true});
    if (!isOpen && wasOpen) {
      if (this._modalInvoker?.isConnected) this._modalInvoker.focus?.({preventScroll:true});
      else this.shadow.getElementById('dy-btn-close')?.focus?.({preventScroll:true});
      this._modalInvoker = null;
    }
  }

  renderPlotModal(ctx) {
    const modal = this.shadow.getElementById('dy-plot-modal');
    const html = renderPlotActionModal(ctx, this.uiState);
    this.showModal(modal, html);
  }

  renderPetFeedModalView(ctx) {
    const modal = this.shadow.getElementById('dy-pet-feed-modal');
    const html = renderPetFeedModal(ctx, this.uiState);
    this.showModal(modal, html);
  }

  renderLightboxModal() {
    const modal = this.shadow.getElementById('dy-lightbox-modal');
    const lb = this.uiState.lightbox;
    if (!lb) {
      this.showModal(modal, '');
      return;
    }
    const nameMap = { field: '灵药园', alchemy: '炼丹房', forge: '炼器房', pets: '灵宠房', gift: '迎客亭' };
    const tName = lb.hallId === 'gift' ? '临水迎客水榭' : `Lv.${lb.lv} ${getBuildingTierInfo(lb.hallId, lb.lv).name}`;
    this.showModal(modal, `
      <div class="lightbox-box">
        <img class="lightbox-img" src="${getHallImageUrl(lb.hallId, lb.lv)}" alt="${esc(nameMap[lb.hallId] || '殿宇')}" />
        <div class="lightbox-bar">
          <div>
            <b style="color:var(--gold-hi);font-size:15px;">${esc(nameMap[lb.hallId] || '殿宇')} · ${esc(tName)}</b>
          </div>
          <button type="button" class="pill-btn gold" data-close-lightbox="1">关闭赏图</button>
        </div>
      </div>
    `);
  }


  renderLevel1(ctx) {
    const home = this.shadow.getElementById('dy-l1');
    const { accessMode, state, stones, bonuses, craftSync, hero } = ctx;
    const allowOpen = loadSettings().allowAcquiredManor !== false;
    home.inert = Boolean(this.uiState.l2Open || activeModal(this.shadow));
    home.classList.toggle('is-receded', Boolean(this.uiState.l2Open));
    if (!accessMode?.isOpened) {
      const entering = !home.querySelector?.('#dy-gate-terms');
      const cost = ACQUIRED_MANOR_OPEN_COST_LOW;
      const short = Math.max(0, cost - stones.totalLow);
      paint(home, `<article class="xy-ritual">
        <div class="xy-ritual-art"><img src="${esc(getRitualImageUrl())}" alt="山水之间，一枚青玉璧显出洞天" />
          <div class="xy-ritual-title"><span class="xy-overline">玄天界 · 洞府初启</span><h1>芥子辟界</h1><i class="xy-vermilion">洞天</i></div>
        </div>
        <div class="xy-ritual-offer">
          <small class="xy-kicker">随 身 洞 府</small>
          <h2>炼化三阶芥子道胚</h2><p class="xy-lede">初得灵田一亩，五殿尽开。</p>
          <details id="dy-gate-terms"><summary>先天仙庄与后天洞府 <span aria-hidden="true">⌄</span></summary>
            <dl><div><dt>先天仙庄</dt><dd>身负未被压制的「真·种田流」可免费开启。自带两亩灵田，造价 1.0×，生长 +15%，成丹与成器成功率各 +5%。</dd></div>
            <div><dt>随身灵庄</dt><dd>普通「种田流」同样免费得两亩田，造价 1.0×。采收丰产率加 15 个百分点，亦更易招来窥伺。</dd></div>
            <div><dt>后天洞府</dt><dd>五十中品灵石开辟，自带一亩灵田。殿宇晋升、设施精炼、开垦、提纯与催熟耗石 1.25×。日后获此气运可无损晋升。</dd></div></dl>
          </details>
          <div class="xy-account"><span>四品通兑 · 自动找零</span><strong>${short ? `尚缺 ${esc(formatStoneCost(short))}` : '灵石充足'}</strong></div>
          ${allowOpen ? '' : '<p class="xy-footnote">后天辟界已关闭，可在仙庄设置中开启。</p>'}
          <button type="button" class="xy-ritual-btn" data-open-acquired-manor="1" ${short || !allowOpen ? 'disabled' : ''}>预存 ${esc(formatStoneCost(cost))} · 辟界 <span aria-hidden="true">→</span></button>
          <p class="xy-footnote">下轮随正文结算，结算前可撤销。</p>
        </div>
      </article>`);
      const terms = home.querySelector?.('#dy-gate-terms');
      if (entering && terms && this.winEl.clientWidth > 760 && home.clientHeight > 520) terms.open = true;
      return;
    }
    const ready = state.plots.slice(0,state.unlockedCount).filter(p => p.herb && p.herb.stage >= p.herb.maxStage).length;
    const heroName = String(hero.姓名 || '道友');
    const avatar = resolveUserPortrait(heroName);
    const realm = String(hero.境界 || '玄天界修士').split('（')[0];
    const statuses = {
      field: ready ? `可采收 ${ready} 株` : `已垦 ${state.unlockedCount} 亩`,
      alchemy: `成丹 ${craftSync.alchemy.targetMvu}%`,
      forge: `成器 ${craftSync.forge.targetMvu}%`,
      pets: `驻守 ${bonuses.activePets.length} / ${bonuses.maxPetSlots}`,
      gift: '执笺赠礼 · 坊市行市',
    };
    paint(home, `<div class="xy-atlas">
      <button type="button" class="xy-art-card xy-master" data-open-hero-overview="1" aria-label="${esc(heroName)}，道主百艺总览">
        <img class="xy-art" src="${esc(getHomeArtUrl('hero'))}" alt="" />
        ${avatar ? `<img class="xy-avatar" src="${esc(avatar)}" alt="" />` : ''}
        <span class="hall-card-scrim"></span>
        <span class="xy-card-text"><span class="xy-overline">玄天界 · 道主</span><b>${esc(heroName)}</b><small>${esc(realm)}</small><span class="xy-visit">道主总览　›</span></span>
      </button>
      ${HALLS.map(([id,name], i) => {
        const lv = state.buildings[id] || 1;
        const tier = id === 'gift' ? '' : `Lv.${lv}`;
        return `<button type="button" class="xy-art-card xy-hall xy-${id}" data-open-hall="${id}" aria-label="${name}，${tier} ${esc(statuses[id])}">
          <img class="xy-art" src="${esc(getHallImageUrl(id, lv))}" alt="" />
          <span class="hall-card-scrim"></span>
          <span class="xy-hall-sign">${sigil(id)}</span><span class="xy-index" aria-hidden="true">0${i+1}</span>
          <span class="xy-card-text"><b>${name}</b><small>${tier ? `<span>${tier}</span> · ` : ''}${esc(statuses[id])}</small></span>
          <span class="xy-enter" aria-hidden="true">↗</span>
        </button>`;
      }).join('')}
    </div>`);
  }

  renderLevel2(ctx) {
    const l2 = this.shadow.getElementById('dy-l2');
    l2.classList.toggle('is-open', this.uiState.l2Open);
    l2.inert = !this.uiState.l2Open || Boolean(activeModal(this.shadow));
    if (!this.uiState.l2Open) {
      this._prevL2Route = '';
      return;
    }

    const { activeHall } = this.uiState;
    const tabs = tabsFor(activeHall);
    if (!Object.hasOwn(tabs,this.uiState.activeSubTab)) this.uiState.activeSubTab = 'work';
    const { activeSubTab } = this.uiState;
    const curRoute = `${activeHall}:${activeSubTab}`;
    const isRouteChanged = this._prevL2Route !== curRoute;
    const prevBody = l2.querySelector?.('.l2-body');
    const prevScrollTop = !isRouteChanged && prevBody ? prevBody.scrollTop : 0;
    this._prevL2Route = curRoute;

    let bodyHtml = '';
    if (activeHall === 'hero') {
      bodyHtml = activeSubTab === 'guard' ? renderGuard(ctx,this.uiState) : activeSubTab === 'config'
        ? renderHeroRootsAndManorTab(ctx, this.uiState)
        : renderHeroCompassTab(ctx);
    } else if (activeHall === 'gift') {
      bodyHtml = activeSubTab === 'market' ? renderMarket(ctx,this.uiState) : renderGiftWorkspace(ctx, this.uiState);
    } else if (activeSubTab === 'work') {
      if (activeHall === 'field') bodyHtml = renderFieldWorkspace(ctx);
      else if (activeHall === 'alchemy') bodyHtml = renderAlchemyWorkspace(ctx, this.uiState);
      else if (activeHall === 'forge') bodyHtml = renderForgeWorkspace(ctx, this.uiState);
      else bodyHtml = renderPetsWorkspace(ctx);
    } else {
      const gauges = this.buildHallGauges(activeHall, ctx);
      bodyHtml = renderFacilityConfigTab(activeHall, ctx.state, ctx.bonuses, gauges, ctx.stat);
    }

    paint(l2, `
      <div class="xy-l2-bar">
        <button type="button" class="xy-back" data-close-l2="1" aria-label="返回庄园">‹ <span>庄园</span></button>
        <nav class="xy-nav" aria-label="仙庄殿宇">
        ${LOCATIONS.map(([id,name]) => `<button type="button" class="xy-nav-btn" data-switch-hall="${id}" aria-current="${activeHall === id ? 'page' : 'false'}">${name}</button>`).join('')}
        </nav>
      </div>
      <nav class="xy-subtabs" aria-label="本殿栏目">
        ${Object.entries(tabs).map(([key,label]) => `<button type="button" data-switch-subtab="${key}" aria-pressed="${activeSubTab === key}">${label}</button>`).join('')}
      </nav>
      <div class="l2-body" id="dy-body-${activeHall}-${activeSubTab}" data-route="${curRoute}">${bodyHtml}</div>`);
    const nextBody = l2.querySelector?.('.l2-body');
    if (nextBody) {
      nextBody.scrollTop = prevScrollTop;
      if (isRouteChanged) {
        const active = l2.querySelector?.('[aria-current="page"]');
        if (active?.parentElement) {
          const rail = active.parentElement;
          const dx = active.getBoundingClientRect().left - rail.getBoundingClientRect().left;
          if (dx < 0 || dx + active.offsetWidth > rail.clientWidth) rail.scrollLeft += dx - 8;
        }
        // Keep the scrolling surface stable during phone rotation and rapid route changes.
        if (!getHostWindow().matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
          nextBody.querySelector?.('.mw-mast-copy, .folio-cover-text, .folio-title')?.animate?.(
            [{opacity:.78},{opacity:1}],{duration:160,easing:'ease-out'}
          );
        }
      }
    }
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
    if (!sc) {
      this.showModal(modal, '');
      return;
    }
    const slotDef = (HALL_FACILITY_SLOTS[sc.hallId] || []).find(s => s.id === sc.slotId);
    const items = collectSwappableItems(ctx.stat, sc.hallId, slotDef, ctx.state);
    const curSlotState = ctx.state.facilities?.[sc.hallId]?.[sc.slotId] || { tier: 1 };
    const curEffTier = getSlotEffectiveTier(curSlotState);

    this.showModal(modal, `
      <div class="swap-box">
        <div class="modal-head">
          <div>
            <div class="sec-title">更换「${esc(slotDef?.slotName || '设施')}」</div>
            <div class="sec-sub">只列出适配此槽的原物与真实加成对比。装入后的加成随下轮正文同步。</div>
          </div>
          <button type="button" class="t-btn sq" aria-label="关闭器物选择" data-close-swap="1">×</button>
        </div>
        <div class="sec-sub">适配物品：${items.length} 件（当前槽位 ${formatTierLabel(curEffTier)}）</div>
        <div class="swap-list">
          ${
            items.length
              ? items
                  .map((it, idx) => {
                    const effect = describeFacilitySlotEffect(sc.hallId, sc.slotId, it.tier, curEffTier);
                    const multiTag =
                      Array.isArray(it.compatSlots) && it.compatSlots.length > 1
                        ? `<div class="sec-sub" style="margin-top:3px;color:var(--gold-hi);">兼适槽位：${esc(it.compatSlots.map((s) => s.label).join(' ／ '))}</div>`
                        : '';
                    const occupied = Boolean(it.occupiedLabel);
                    return `<div class="list-row" style="align-items:flex-start;">
                      <div class="list-row-main">
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                          <b style="color:var(--gold-hi);">${esc(it.name)}</b>
                          <span class="hc-tag gold">${formatTierLabel(it.tier)}</span>
                          <span class="hc-tag">${esc(it.sourceLabel)}</span>
                          ${it.levelText ? `<span class="hc-tag">${esc(it.levelText)}</span>` : ''}
                        </div>
                        <div class="sec-sub" style="margin-top:4px;color:var(--jade);">装入实效：${esc(effect.summary)}</div>
                        ${multiTag}
                      </div>
                      ${
                        occupied
                          ? `<button type="button" class="pill-btn" disabled title="同一实物同时只能镇守一处槽位">${esc(it.occupiedLabel)}（请先卸下）</button>`
                          : `<button type="button" class="pill-btn gold" data-equip-swap-idx="${idx}">预存装入</button>`
                      }
                    </div>`;
                  })
                  .join('')
              : '<div class="empty-box">暂无适配此槽的器物。<br/>当你在游历中获得对应的设施类物品后，就能在此更换。</div>'
          }
        </div>
      </div>
    `);
    this._lastSwapItems = items;
  }

  focusHomeCard() {
    const selector = this.uiState.selectedCard === 'hero' ? '[data-open-hero-overview]' : `[data-open-hall="${this.uiState.selectedCard}"]`;
    this.shadow.querySelector?.(selector)?.focus?.({preventScroll:true});
  }

  bindDelegatedEvents() {
    this.shadow.getElementById('dy-btn-close').onclick = () => this.setOpen(false);
    this.shadow.getElementById('dy-btn-sync').onclick = async () => {
      const btn = this.shadow.getElementById('dy-btn-sync');
      btn.disabled = true;
      try {
        await this.onManualSync?.();
        await ensureImageLibraryLoaded(true);
        showToast('已同步仙庄账目与道渊最新立绘库！', 'success');
        this.render();
      } catch {
        showToast('立绘库暂时无法同步，请稍后重试。', 'warning');
      } finally {
        btn.disabled = false;
      }
    };

    this.shadow.addEventListener('keydown', e => {
      if (!this.isOpen) return;
      const modal = activeModal(this.shadow);
      if (e.key === 'Tab' && modal) {
        const controls = [...modal.querySelectorAll('button:enabled,input:enabled,select:enabled,textarea:enabled,summary,[tabindex="0"]')].filter(node => node.getClientRects().length);
        const last = controls[controls.length - 1];
        const first = controls[0];
        if (first && e.shiftKey && this.shadow.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (first && !e.shiftKey && this.shadow.activeElement === last) { e.preventDefault(); first.focus(); }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (modal) {
          Object.assign(this.uiState, { plotModalId:null, feedPetName:'', swapContext:null, lightbox:null, featureDialog:'' });
          this.render();
        } else if (this.uiState.pendingDrawerOpen) {
          this.uiState.pendingDrawerOpen = false; this.renderPendingBar(this.getRenderContext());
          this.shadow.querySelector?.('[data-toggle-pending-drawer]')?.focus?.({preventScroll:true});
        } else if (this.uiState.l2Open) {
          this.uiState.l2Open = false; this.render(); this.focusHomeCard();
        } else this.setOpen(false);
        return;
      }
      if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('[role="button"]:not(button)')) {
        e.preventDefault(); e.target.click();
      }
    });
    this.shadow.addEventListener('error', e => {
      // An offline portrait falls back to the painted landscape or the name seal underneath.
      if (e.target?.matches?.('.xy-avatar, .folio-avatar img, .mw-portrait img, .xy-seat-art img')) e.target.hidden = true;
    }, true);
    this.shadow.addEventListener('input', e => {
      const t = e.target;
      if (t.id === 'dy-market-qty' && updateFeatureInput(this.uiState,t)) {
        this.renderLevel2(this.getRenderContext());
      } else if (t.id === 'dy-seed-search') {
        this.uiState.seedSearch = t.value;
        this.renderPlotModal(this.getRenderContext());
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
      if (updateFeatureInput(this.uiState,e.target)) {
        this.renderLevel2(this.getRenderContext());
      } else if (e.target.id === 'dy-gift-item-sel') {
        this.uiState.giftItemKey = e.target.value;
        this.uiState.giftQty = 1;
        this.uiState.giftDraftDirty = false;
        this.renderLevel2(this.getRenderContext());
      }
    });

    this.shadow.addEventListener('click', async e => {
      if (e.target.id === 'dy-feature-modal' || e.target.closest('[data-close-feature]')) {
        this.uiState.featureDialog = '';
        this.render();
        return;
      }
      const feature = e.target.closest('[data-show-wallet],[data-seat],[data-invite],[data-choice],[data-fold-event],[data-guard-recipe],[data-submit-guard],[data-sell]');
      if (feature) {
        if (feature.disabled) return;
        const ui = this.uiState, d = feature.dataset;
        if (d.showWallet || d.seat) {
          ui.featureDialog = d.seat || 'wallet';
          if (d.seat) this.onOpenCompanion?.();
        } else if (d.foldEvent) {
          ui.foldedEvent = ui.foldedEvent === d.foldEvent ? '' : d.foldEvent;
        } else if (d.guardRecipe) {
          if (!BREAKTHROUGH_RECIPES.some(r => r.id === d.guardRecipe)) return;
          Object.assign(ui,{activeHall:'alchemy',selectedCard:'alchemy',activeSubTab:'work',selectedRecipeId:d.guardRecipe});
        } else {
          try {
            const op = featureOperation(this.getRenderContext(),ui,feature);
            const q = enqueuePendingOp(op);
            if (!q.ok) throw new Error(q.reason);
            if (d.invite !== undefined) {
              // Immediately show the new sitter and their first note. Keep the drawer
              // open so a player can compare, withdraw, or inspect the next reply.
              this.render();
              const modal = this.shadow.getElementById('dy-feature-modal');
              const body = modal.querySelector('.xy-feature-sheet');
              if (body) body.scrollTop = 0;
              (modal.querySelector('.xy-current-seat') || modal.querySelector('[data-close-feature]'))?.focus({preventScroll:true});
              showToast(`已预存 · ${op.label}`, 'success');
              return;
            }
            if (d.sell) ui.marketQty = 1;
            if (d.submitGuard) Object.assign(ui,{guardLevel:0,guardAid:'',guardPerson:''});
            if (d.choice !== undefined) ui.foldedEvent = '';
            showToast(`已预存 · ${op.label}`, 'success');
          } catch (err) {
            showToast(err.message || '原物或人物已变动，请重选。','warning');
          }
        }
        this.render();
        if (d.guardRecipe) {
          const recipe = this.shadow.querySelector?.('[data-select-recipe][aria-pressed="true"]');
          recipe?.focus?.({preventScroll:true});
          recipe?.closest('.mw-panel')?.scrollIntoView?.({block:'nearest'});
        }
        return;
      }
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
        '[data-open-acquired-manor],[data-toggle-pending-drawer],[data-undo-op],[data-clear-pending],[data-quick-advance],[data-open-hero-overview],[data-toggle-root-lore],[data-open-hall],[data-close-l2],[data-switch-hall],[data-switch-subtab],[data-jump-hall],[data-open-plot-modal],[data-close-plot-modal],[data-unlock-plot],[data-upg-plot-sp],[data-plant-item],[data-harvest-plot],[data-harvest-all],[data-accel-plot],[data-uproot-plot],[data-upg-building],[data-upg-fac],[data-unequip-fac],[data-swap-fac],[data-close-swap],[data-equip-swap-idx],[data-select-recipe],[data-toggle-alch-mat],[data-start-alchemy],[data-start-custom-alchemy],[data-toggle-forge-mat],[data-start-forge],[data-temper-artifact],[data-toggle-pet],[data-feed-pet],[data-close-feed-modal],[data-confirm-feed-pet],[data-open-lightbox],[data-close-lightbox],[data-edit-portrait],[data-pick-rec],[data-gift-mood],[data-gift-next-phrase],[data-confirm-gift]'
      );
      if (!el || el.disabled) return;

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
        if (ctx.invalidatedOps?.length) { showToast('请先核对待办玉简。','warning'); return; }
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
      if (el.dataset.openHeroOverview) {
        this.uiState.selectedCard = 'hero';
        this.uiState.activeHall = 'hero';
        this.uiState.activeSubTab = 'work';
        this.uiState.plotModalId = null;
        this.uiState.l2Open = true;
        this.render();
        this.shadow.querySelector?.('[data-close-l2]')?.focus?.({preventScroll:true});
        return;
      }
      if (el.dataset.toggleRootLore) {
        this.uiState.rootLoreOpen = !this.uiState.rootLoreOpen;
        this.renderLevel2(ctx);
        return;
      }
      if (el.dataset.openHall) {
        this.uiState.selectedCard = el.dataset.openHall;
        this.uiState.activeHall = el.dataset.openHall;
        this.uiState.activeSubTab = 'work';
        this.uiState.plotModalId = null;
        this.uiState.l2Open = true;
        this.render();
        this.shadow.querySelector?.('[data-close-l2]')?.focus?.({preventScroll:true});
        return;
      }
      if (el.dataset.closeL2) {
        this.uiState.l2Open = false;
        this.uiState.plotModalId = null;
        this.render(); this.focusHomeCard();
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

      /* ===== 后天开辟随身洞府 ===== */
      if (el.dataset.openAcquiredManor) {
        if (ctx.accessMode?.isOpened || loadSettings().allowAcquiredManor === false) return;
        const costLow = ACQUIRED_MANOR_OPEN_COST_LOW;
        const q = enqueuePendingOp({
          type: 'open_acquired_manor',
          label: `炼化芥子道胚 · 开辟后天随身洞府（-${formatStoneCost(costLow)}）`,
          payload: { costLow },
        });
        if (!q.ok) { showToast(q.reason, 'warning'); return; }
        showToast('已预存辟界，五殿现已开放。下轮随正文扣除灵石，结算前可在明细中撤销。', 'success');
        this.render();
        const home = this.shadow.getElementById('dy-l1');
        home.scrollTop = 0;
        home.querySelector?.('[data-open-hero-overview]')?.focus?.({preventScroll:true});
        if (!getHostWindow().matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
          home.animate?.([{opacity:.55,transform:'scale(.99)'},{opacity:1,transform:'none'}],{duration:240,easing:'ease-out'});
        }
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
        const costLow = applyManorCostMultiplier(PLOT_UNLOCK_COSTS[idx],ctx.bonuses.costMultiplier,ctx.bonuses.root.bonuses.unlockDiscountPct);
        const q = enqueuePendingOp({
          type: 'unlock_plot',
          label: `开垦${plot.name}灵田（-${formatStoneCost(costLow)}）`,
          payload: { plotIdx: idx, costLow },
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
        const costLow = applyManorCostMultiplier(nextSp.cost,ctx.bonuses.costMultiplier,ctx.bonuses.root.bonuses.spiritCostDiscountPct);
        const q = enqueuePendingOp({
          type: 'upgrade_plot_spirit',
          label: `提纯${plot.name}灵田灵力至「${nextSp.name}」（-${formatStoneCost(costLow)}）`,
          payload: { plotIdx: idx, nextLv: nextSp.lv, nextName: nextSp.name, costLow },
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
        const cachedHerb = getCachedAppraisal(ctx.state, 'bag', itemName, bagItem);
        const hTier = cachedHerb?.tier ? Math.max(1, Math.min(9, Math.round(Number(cachedHerb.tier)))) : detectHerbTier(itemName, itemDesc);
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
        const costLow = applyManorCostMultiplier(getHerbAccelerateCost(hTier),ctx.bonuses.costMultiplier,ctx.bonuses.fieldAccelDiscountPct);
        const sp = PLOT_SPIRIT_LEVELS[(plot.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
        const maturing = Number(herb.stage) + 1 >= herb.maxStage;
        const dewBonus = maturing && !herb.mutated && ctx.state.eventState?.dew === plot.id ? (ctx.state.eventState?.dewBonus || 10) : 0;
        const mutatedOnMature = maturing && !herb.mutated &&
          stableRoll(ctx.state,`mature:${plot.id}:${herb.name}`) * 100 < sp.mutateBonus + ctx.bonuses.fieldMutatePct + dewBonus;
        const q = enqueuePendingOp({
          type: 'accel_plot',
          label: `催熟${plot.name}灵田「${herb.name}」1轮（-${formatStoneCost(costLow)}）`,
          payload: { plotIdx: idx, herbName: herb.name, costLow, mutatedOnMature, dewBonus },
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
          const extraYield = guaranteed + (stableRoll(ctx.state,`harvest:${p.id}:${herb.name}`) * 100 < remChance ? 1 : 0);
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
        const costLow = applyManorCostMultiplier(nextT.cost, ctx.bonuses.costMultiplier);
        const q = enqueuePendingOp({
          type: 'upgrade_building',
          label: `晋升${hallTitle}至「Lv.${curLv + 1} ${nextT.name}」（-${formatStoneCost(costLow)}）`,
          payload: { hallId, nextLv: curLv + 1, nextName: nextT.name, costLow },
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
        const costLow = applyManorCostMultiplier(getFacilityUpgradeCost(nextTier), ctx.bonuses.costMultiplier);
        const slotDef = (HALL_FACILITY_SLOTS[hallId] || []).find(s => s.id === slotId);
        const q = enqueuePendingOp({
          type: 'upgrade_facility',
          label: `精炼${HALL_CN_NAMES[hallId] || ''}「${slotDef?.slotName || slotId}」至${formatTierLabel(nextTier)}（-${formatStoneCost(costLow)}）`,
          payload: { hallId, slotId, slotName: slotDef?.slotName || slotId, nextTier, costLow },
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
              slotName: slotDef?.slotName || sc.slotId,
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
        const picked = (this.uiState.customAlchemyMats || []).filter(name => Number(ctx.hero?.储物袋?.[name]?.数量) > 0);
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
        const picked = (this.uiState.forgeSelectedMats || []).filter(name => Number(ctx.hero?.储物袋?.[name]?.数量) > 0);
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
        const cachedFeed = getCachedAppraisal(ctx.state, 'bag', itemName, bagItem);
        const tier = cachedFeed?.tier ? Math.max(1, Math.min(9, Math.round(Number(cachedFeed.tier)))) : detectHerbTier(itemName, bagItem.描述);
        const addFavor = Math.min(5, Math.round((3 + tier) * feedMult));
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
        const qty = Number(qtyInput?.value);
        const available = Math.max(0, Math.floor(Number(ctx.hero?.储物袋?.[itemName]?.数量) || 0));
        if (!Number.isSafeInteger(qty) || qty < 1 || qty > available) {
          const reason = available > 0 ? `请输入 1 至 ${available} 之间的整数。` : '该礼物已无可用库存，请重新选择。';
          showToast(reason, 'warning');
          qtyInput?.focus?.();
          qtyInput?.reportValidity?.();
          return;
        }
        const dialogue = draftTa?.value?.trim();
        if (!itemName || !dialogue) return;

        const rec = giftRecipients(ctx.stat).find(r => r.key === this.uiState.giftRecKey);
        if (!rec) { showToast('收帖人已变动，请重新选择。','warning'); this.render(); return; }

        const mood = this.uiState.giftMood || (rec.value < 0 ? 'evil' : rec.value >= 40 ? 'friendly' : 'neutral');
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
        this.uiState.giftItemKey = '';
        this.uiState.giftQty = 1;
        showToast(`已预存向「${rec.name}」赠礼「${itemName}」×${qty}！下一轮发消息将随正文自然触发反应`, 'success');
        this.render();
      }
    });
  }
}
