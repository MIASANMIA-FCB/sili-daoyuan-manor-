/**
 * 玄天仙庄 Shadow DOM 悬浮窗主渲染与交互控制器
 * - 样式完全隔离在 Shadow DOM 中（借鉴 daoyuan-mystic-eye 架构）
 * - 一级面板：左五殿无图玻璃卡 + 右跟随酒馆的 User 主角立绘面板
 * - 二级面板：全屏展开（返回按钮 + 五殿切换 + 每殿「工作区 / 殿宇升级与设施配置」双页签）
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
import { applyGongfaProficiencyGain } from '../core/gongfaEngine.js';
import {
  collectSwappableItems,
  computeManorBonuses,
  formatStoneCost,
  getFacilityUpgradeCost,
  loadManorState,
  readSpiritStones,
  saveManorState,
  spendSpiritStones,
} from '../core/manorState.js';
import {
  checkFarmingFortune,
  fillOrSendTavernPrompt,
  getHostDocument,
  getHostWindow,
  hasMysticEyeInstalled,
  isDaoyuanCardActive,
  loadLayout,
  loadSettings,
  mutateMvuData,
  readLatestMvuData,
  saveLayout,
  showToast,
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
      activeSubTab: 'work', // 'work' | 'config'
      selectedCard: 'field',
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
      swapContext: null, // { hallId, slotId }
      feedPetName: '',
      lightbox: null, // { hallId, lv }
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

    // 若已安装魔眼视界，默认悬浮球自动错开避免重叠
    const defaultOrbLeft = Math.max(10, vp.width - 62);
    const defaultOrbTop = mysticExists ? Math.min(vp.height - 64, 146) : 86;

    // 手机竖屏强制贴合当前视口宽高，避免旧桌面尺寸缓存撑破屏幕导致下半截划不动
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
    const wr = this.winEl.getBoundingClientRect();
    const or = this.orbEl.getBoundingClientRect();
    const prev = loadLayout() || {};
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
        this.orbEl.style.left = `${Math.max(6, Math.min(vp.width - 120, dragOrb.left + dx))}px`;
        this.orbEl.style.top = `${Math.max(6, Math.min(vp.height - 46, dragOrb.top + dy))}px`;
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
    if (this.badgeEl) {
      this.badgeEl.style.display = ready > 0 ? 'inline-flex' : 'none';
      this.badgeEl.textContent = String(ready);
    }
  }

  getRenderContext() {
    const mvu = readLatestMvuData() || { stat_data: {} };
    const stat = mvu.stat_data || {};
    const hero = stat.主角 || {};
    const state = loadManorState();
    const stones = readSpiritStones(stat);
    const fortune = checkFarmingFortune(stat);
    const bonuses = computeManorBonuses(state, stat);
    return { mvu, stat, hero, state, stones, fortune, bonuses };
  }

  render() {
    this.refreshVisibility();
    if (!this.shadow) return;
    const ctx = this.getRenderContext();
    this.renderTopBar(ctx);
    this.renderLevel1(ctx);
    this.renderLevel2(ctx);
    this.renderPlotModal(ctx);
    this.renderSwapModal(ctx);
    this.renderPetFeedModalView(ctx);
    this.renderLightboxModal();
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

  renderTopBar(ctx) {
    const { hero, stones, bonuses } = ctx;
    const res = MANOR_RESONANCE[bonuses.manorLv - 1] || MANOR_RESONANCE[0];
    this.shadow.getElementById('dy-brand-sub').textContent = `玄天界 · ${res.title}`;
    this.shadow.getElementById('dy-stones').innerHTML = `
      <span class="st-item"><i class="st-dot st-top"></i>极品 <b>${stones.极品灵石}</b></span>
      <span class="st-item"><i class="st-dot st-hi"></i>上品 <b>${stones.上品灵石}</b></span>
      <span class="st-item"><i class="st-dot st-mid"></i>中品 <b>${stones.中品灵石}</b></span>
    `;
  }

  renderLevel1(ctx) {
    const { stat, hero, state, stones, fortune, bonuses } = ctx;
    const l1 = this.shadow.getElementById('dy-l1');
    const readyCount = state.plots.filter((p, i) => i < state.unlockedCount && p.herb && p.herb.stage >= p.herb.maxStage).length;
    const plantedCount = state.plots.filter((p, i) => i < state.unlockedCount && p.herb).length;
    const alch = hero.炼丹 || {};
    const forge = hero.炼器 || {};
    const petsObj = stat.灵宠 && typeof stat.灵宠 === 'object' ? stat.灵宠 : {};
    const res = MANOR_RESONANCE[bonuses.manorLv - 1] || MANOR_RESONANCE[0];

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
          { text: `成功率 ${Math.min(99, Number(alch.成功率 || 0) + bonuses.alchemySuccessBonus)}%`, gold: true },
          { text: `★ 熟练 ${Number(alch.熟练度 || 0)}%`, gold: false },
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
          { text: `成功率 ${Math.min(99, Number(forge.成功率 || 0) + bonuses.forgeSuccessBonus)}%`, gold: true },
          { text: `★ 温养 -${bonuses.forgeRepairPerTurn}/轮`, gold: false },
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
        desc: '消耗储物袋原物赠礼结缘（三态情绪快回），查看庄园总阶共鸣。',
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
        <div class="hero-top-badge">✦ ${fortune.hasFortune ? (fortune.suppressed ? `气运受压·${esc(fortune.suppressedText)}` : '真·种田流 · 生效中') : '玄天仙庄 · 预览'}</div>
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
            <div class="hero-stat"><i>✦</i> 炼丹 +${bonuses.alchemySuccessBonus}%</div>
            <div class="hero-stat"><i>✦</i> 炼器 +${bonuses.forgeSuccessBonus}%</div>
            <div class="hero-stat"><i>✦</i> 灵宠 ${bonuses.activePets.length}/${bonuses.maxPetSlots}</div>
            <div class="hero-stat"><i>✦</i> 生长 +${bonuses.fieldGrowthPct}%</div>
            <div class="hero-stat"><i>✦</i> 灵石 ${stones.totalMid}中</div>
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
    const { hero, state, bonuses } = ctx;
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
      const totalRate = Math.min(99, Number(alch.成功率 || 0) + bonuses.alchemySuccessBonus);
      return [
        { label: '综合炼丹成功率', valText: `${totalRate}%`, pct: totalRate, gold: true },
        { label: '丹道熟练度', valText: `${Number(alch.熟练度 || 0)}%`, pct: Number(alch.熟练度 || 0) },
        { label: '丹纹极品率加成', valText: `+${bonuses.alchemyQualityPct}%`, pct: Math.min(100, 12 + bonuses.alchemyQualityPct) },
      ];
    }
    if (hallId === 'forge') {
      const forge = hero.炼器 || {};
      const totalRate = Math.min(99, Number(forge.成功率 || 0) + bonuses.forgeSuccessBonus);
      return [
        { label: '综合炼器成功率', valText: `${totalRate}%`, pct: totalRate, gold: true },
        { label: '器道熟练度', valText: `${Number(forge.熟练度 || 0)}%`, pct: Number(forge.熟练度 || 0) },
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
            <div class="sec-sub">仅列出器物栏与储物袋中确属此类设施的物品，效果按原物描述生效。</div>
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
                        <div class="sec-sub" style="margin-top:4px;">${esc(it.desc)}</div>
                      </div>
                      <button type="button" class="pill-btn gold" data-equip-swap-idx="${idx}">装入</button>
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
      } else if (t.id === 'dy-forge-mats') {
        this.uiState.forgeMaterials = t.value;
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
      } else if (e.target.id === 'dy-alchemy-auto-deduct') {
        this.uiState.alchemyAutoDeduct = Boolean(e.target.checked);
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

      const el = e.target.closest('[data-open-hall],[data-close-l2],[data-switch-hall],[data-switch-subtab],[data-jump-hall],[data-open-plot-modal],[data-close-plot-modal],[data-unlock-plot],[data-upg-plot-sp],[data-plant-item],[data-harvest-plot],[data-harvest-all],[data-accel-plot],[data-uproot-plot],[data-upg-building],[data-upg-fac],[data-unequip-fac],[data-swap-fac],[data-close-swap],[data-equip-swap-idx],[data-select-recipe],[data-toggle-alch-mat],[data-start-alchemy],[data-start-custom-alchemy],[data-toggle-forge-mat],[data-start-forge],[data-temper-artifact],[data-toggle-pet],[data-feed-pet],[data-close-feed-modal],[data-confirm-feed-pet],[data-open-lightbox],[data-close-lightbox],[data-edit-portrait],[data-pick-rec],[data-gift-mood],[data-gift-next-phrase],[data-confirm-gift]');
      if (!el) return;

      const settings = loadSettings();
      const ctx = this.getRenderContext();

      // 导航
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

      // 灵药园弹窗操作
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
        const st = loadManorState();
        if (idx !== st.unlockedCount || st.unlockedCount >= 9) return;
        const rawCost = PLOT_UNLOCK_COSTS[idx] || 10000;
        const cost = Math.max(1, Math.round(rawCost * (1 - (ctx.bonuses.root.bonuses.unlockDiscountPct || 0) / 100)));
        const paid = await spendSpiritStones(cost);
        if (!paid.ok) { showToast(paid.reason, 'warning'); return; }
        st.unlockedCount++;
        saveManorState(st);
        showToast(`成功开垦 ${st.plots[idx].name}灵田！`, 'success');
        this.render();
        return;
      }
      if (el.dataset.upgPlotSp !== undefined) {
        const idx = Number(el.dataset.upgPlotSp);
        const st = loadManorState();
        const plot = st.plots[idx];
        const nextSp = PLOT_SPIRIT_LEVELS[plot?.spiritLv || 1];
        if (!nextSp) return;
        const cost = Math.max(1, Math.round(nextSp.cost * (1 - (ctx.bonuses.root.bonuses.spiritCostDiscountPct || 0) / 100)));
        const paid = await spendSpiritStones(cost);
        if (!paid.ok) { showToast(paid.reason, 'warning'); return; }
        plot.spiritLv = nextSp.lv;
        saveManorState(st);
        showToast(`${plot.name}灵田灵力已提纯至「${nextSp.name}」！`, 'success');
        this.render();
        return;
      }
      if (el.dataset.plantItem) {
        const itemName = el.dataset.plantItem;
        const plotIdx = Number(el.dataset.plantPlot);
        const st = loadManorState();
        if (plotIdx >= st.unlockedCount || st.plots[plotIdx].herb) return;
        let itemDesc = '';
        const res = await mutateMvuData(sd => {
          const bag = sd.主角?.储物袋;
          if (!bag?.[itemName] || Number(bag[itemName].数量 || 0) < 1) return false;
          itemDesc = String(bag[itemName].描述 || '');
          bag[itemName].数量 = Number(bag[itemName].数量) - 1;
          if (bag[itemName].数量 <= 0) delete bag[itemName];
          return true;
        });
        if (!res.ok) { showToast('储物袋原物不足，无法播种', 'warning'); return; }
        const hTier = detectHerbTier(itemName, itemDesc);
        st.plots[plotIdx].herb = {
          name: itemName,
          desc: itemDesc,
          tier: hTier,
          stage: 0,
          maxStage: getHerbMaxStage(hTier),
          mutated: false,
        };
        saveManorState(st);
        this.uiState.plotModalId = null;
        showToast(`已消耗「${itemName}」×1 播入${st.plots[plotIdx].name}灵田（${formatTierLabel(hTier)}，${getHerbMaxStage(hTier)}轮成熟）`, 'success');
        this.render();
        return;
      }
      if (el.dataset.accelPlot !== undefined) {
        const idx = Number(el.dataset.accelPlot);
        const st = loadManorState();
        const plot = st.plots[idx];
        const herb = plot?.herb;
        if (!herb || herb.stage >= herb.maxStage) return;
        const hTier = herb.tier || detectHerbTier(herb.name, herb.desc);
        const rawCost = getHerbAccelerateCost(hTier);
        const cost = Math.max(1, Math.round(rawCost * (1 - (ctx.bonuses.fieldAccelDiscountPct || 0) / 100)));
        const paid = await spendSpiritStones(cost);
        if (!paid.ok) { showToast(paid.reason, 'warning'); return; }
        const sp = PLOT_SPIRIT_LEVELS[(plot.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
        herb.stage = Math.min(herb.maxStage, Number((herb.stage + 1).toFixed(2)));
        if (herb.stage >= herb.maxStage && !herb.mutated && Math.random() * 100 < sp.mutateBonus + ctx.bonuses.fieldMutatePct) {
          herb.mutated = true;
        }
        saveManorState(st);
        showToast(
          herb.stage >= herb.maxStage
            ? `催熟成功！「${herb.name}」已成熟可采收！`
            : `已耗 ${formatStoneCost(cost)} 催熟「${herb.name}」1 轮（${herb.stage}/${herb.maxStage}）`,
          'success'
        );
        this.render();
        return;
      }
      if (el.dataset.harvestAll) {
        const st = loadManorState();
        const readyPlots = st.plots.filter((p, i) => i < st.unlockedCount && p.herb && p.herb.stage >= p.herb.maxStage);
        if (!readyPlots.length) return;
        const gains = [];
        let gfGain = null;
        const res = await mutateMvuData(sd => {
          if (!sd.主角) sd.主角 = {};
          if (!sd.主角.储物袋) sd.主角.储物袋 = {};
          for (const p of readyPlots) {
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
            const prev = sd.主角.储物袋[outName];
            sd.主角.储物袋[outName] = { 描述: prev?.描述 || outDesc, 数量: Number(prev?.数量 || 0) + yieldQty };
            gains.push(`${outName}×${yieldQty}`);
          }
          gfGain = applyGongfaProficiencyGain(sd, 'field', Math.min(3, readyPlots.length));
          return true;
        });
        if (!res.ok) { showToast(res.reason || '一键采收写入储物袋失败', 'warning'); return; }
        let total = 0;
        for (const p of readyPlots) {
          st.plots[p.id].herb = null;
          total += 2;
        }
        st.totalHarvested = (st.totalHarvested || 0) + total;
        saveManorState(st);
        this.uiState.plotModalId = null;
        const gfMsg = gfGain ? (gfGain.bottleneck ? `；「${gfGain.name}」已臻瓶颈(99%)待突破` : `；「${gfGain.name}」熟练+${gfGain.gained}`) : '';
        showToast(`一键采收成功！共入袋：${gains.join('、')}${gfMsg}`, 'success');
        this.render();
        return;
      }
      if (el.dataset.harvestPlot !== undefined) {
        const idx = Number(el.dataset.harvestPlot);
        const st = loadManorState();
        const plot = st.plots[idx];
        const herb = plot?.herb;
        if (!herb || herb.stage < herb.maxStage) return;
        const sp = PLOT_SPIRIT_LEVELS[(plot.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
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
        let gfGain = null;
        const res = await mutateMvuData(sd => {
          if (!sd.主角) sd.主角 = {};
          if (!sd.主角.储物袋) sd.主角.储物袋 = {};
          const prev = sd.主角.储物袋[outName];
          sd.主角.储物袋[outName] = { 描述: prev?.描述 || outDesc, 数量: Number(prev?.数量 || 0) + yieldQty };
          gfGain = applyGongfaProficiencyGain(sd, 'field', 1);
          return true;
        });
        if (!res.ok) { showToast(res.reason || '采收写入储物袋失败', 'warning'); return; }
        st.plots[idx].herb = null;
        st.totalHarvested = (st.totalHarvested || 0) + yieldQty;
        saveManorState(st);
        this.uiState.plotModalId = null;
        const gfMsg = gfGain ? (gfGain.bottleneck ? `；「${gfGain.name}」已臻瓶颈(99%)` : `；「${gfGain.name}」熟练+${gfGain.gained}`) : '';
        showToast(`采收成功！获得「${outName}」×${yieldQty} 已入储物袋${gfMsg}`, 'success');
        this.render();
        return;
      }
      if (el.dataset.uprootPlot !== undefined) {
        const idx = Number(el.dataset.uprootPlot);
        const st = loadManorState();
        st.plots[idx].herb = null;
        saveManorState(st);
        this.uiState.plotModalId = null;
        showToast('已清理该块灵田', 'info');
        this.render();
        return;
      }

      // 殿宇建筑升阶
      if (el.dataset.upgBuilding) {
        const hallId = el.dataset.upgBuilding;
        const st = loadManorState();
        const curLv = st.buildings[hallId] || 1;
        const nextT = getNextBuildingTierInfo(hallId, curLv);
        if (!nextT) return;
        const paid = await spendSpiritStones(nextT.cost);
        if (!paid.ok) { showToast(paid.reason, 'warning'); return; }
        st.buildings[hallId] = curLv + 1;
        saveManorState(st);
        showToast(`殿宇成功晋升为「Lv.${curLv + 1} ${nextT.name}」！`, 'success');
        this.render();
        return;
      }

      // 设施 1~9 阶升级 & 替换器物
      if (el.dataset.upgFac) {
        const [hallId, slotId] = el.dataset.upgFac.split(':');
        const st = loadManorState();
        const fac = st.facilities?.[hallId]?.[slotId];
        if (!fac || fac.equipped || fac.tier >= 9) return;
        const nextTier = fac.tier + 1;
        const paid = await spendSpiritStones(getFacilityUpgradeCost(nextTier));
        if (!paid.ok) { showToast(paid.reason, 'warning'); return; }
        fac.tier = nextTier;
        saveManorState(st);
        showToast(`设施已升阶至「${formatTierLabel(nextTier)}」！`, 'success');
        this.render();
        return;
      }
      if (el.dataset.unequipFac) {
        const [hallId, slotId] = el.dataset.unequipFac.split(':');
        const st = loadManorState();
        if (st.facilities?.[hallId]?.[slotId]) {
          st.facilities[hallId][slotId].equipped = null;
          saveManorState(st);
          showToast('已卸下原物，恢复预置设施', 'info');
          this.render();
        }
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
          const st = loadManorState();
          st.facilities[sc.hallId][sc.slotId].equipped = {
            name: item.name,
            source: item.source,
            tier: item.tier,
            levelText: item.levelText,
            typeText: item.typeText,
            desc: item.desc,
          };
          saveManorState(st);
          this.uiState.swapContext = null;
          showToast(`已将「${item.name}（${formatTierLabel(item.tier)}）」装入殿内！`, 'success');
          this.render();
        }
        return;
      }

      // 殿宇大图灯箱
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

      // 炼丹房（严格检测并强制扣除储物袋实物）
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
        const deductedNames = [];
        let missingMain = '';
        const deductRes = await mutateMvuData(sd => {
          const bag = sd.主角?.储物袋 || {};
          const findKey = mName => {
            if (bag[mName]?.数量 > 0) return mName;
            for (const [k, v] of Object.entries(bag)) {
              if (Number(v?.数量 || 0) > 0 && (k.includes(mName) || mName.includes(k))) return k;
            }
            return '';
          };
          const mainKeys = [];
          for (const m of recipe.mainMats) {
            const k = findKey(m);
            if (!k) { missingMain = m; return false; }
            mainKeys.push(k);
          }
          const auxKeys = [];
          for (const a of recipe.auxMats) {
            const k = findKey(a);
            if (k) auxKeys.push(k);
          }
          for (const k of [...mainKeys, ...auxKeys]) {
            if (bag[k]?.数量 > 0) {
              bag[k].数量 = Number(bag[k].数量) - 1;
              if (bag[k].数量 <= 0) delete bag[k];
              deductedNames.push(k);
            }
          }
          applyGongfaProficiencyGain(sd, 'alchemy', 1.2);
          return true;
        });
        if (!deductRes.ok) {
          showToast(missingMain ? `储物袋缺少核心主药「${missingMain}」，禁止凭空开炉` : '储物袋药材不足，无法开炉', 'warning');
          return;
        }
        const fac = ctx.state.facilities.alchemy;
        const cauldron = fac.cauldron.equipped ? `${fac.cauldron.equipped.name}（${stripItemTag(fac.cauldron.equipped.desc)}）` : `${formatTierLabel(fac.cauldron.tier)}青铜丹炉`;
        const fire = fac.fire.equipped ? `${fac.fire.equipped.name}（${stripItemTag(fac.fire.equipped.desc)}）` : `${formatTierLabel(fac.fire.tier)}丹火`;
        const totalRate = Math.min(99, Number(ctx.hero.炼丹?.成功率 || 0) + ctx.bonuses.alchemySuccessBonus);
        const gfAlch = ctx.bonuses.gongfa?.active?.alchemy;
        const gfText = gfAlch ? `并运转${gfAlch.grade.label}丹诀《${gfAlch.name}》（${gfAlch.mastery.stageLabel}）` : '';
        const perkText = ctx.bonuses.alchemyDoublePillChance > 0 ? `（一炉双丹几率约 ${ctx.bonuses.alchemyDoublePillChance}%）` : '';
        const alchTierName = getBuildingTierInfo('alchemy', ctx.state.buildings.alchemy).name;
        const prompt = `我在玄天仙庄「${alchTierName}」静心凝神，催动【${cauldron}】与【${fire}】${gfText}，结合自身「${ctx.bonuses.root.rawText}」亲和与丹房阵法（综合炼丹成功率约 ${totalRate}%，丹纹极品率 +${ctx.bonuses.alchemyQualityPct}%）${perkText}，按《道渊》丹方投入实有药材【${deductedNames.join('、')}】各1份（已从储物袋扣除），正式开炉炼制${formatTierLabel(recipe.tier)}突破丹药「${recipe.name}」（用于${recipe.realm}）。`;
        fillOrSendTavernPrompt(prompt, settings.autoSend);
        showToast(`已扣除「${deductedNames.join('、')}」，开炉炼丹指令已${settings.autoSend ? '发送' : '填入输入框'}！`, 'success');
        this.render();
        return;
      }
      if (el.dataset.startCustomAlchemy) {
        const picked = (this.uiState.customAlchemyMats || []).slice();
        if (!picked.length) {
          showToast('请先从储物袋勾选至少 1 味真实药材，不允许凭空开炉', 'warning');
          return;
        }
        let missing = '';
        const deductRes = await mutateMvuData(sd => {
          const bag = sd.主角?.储物袋 || {};
          for (const k of picked) {
            if (!bag[k] || Number(bag[k].数量 || 0) < 1) { missing = k; return false; }
          }
          for (const k of picked) {
            bag[k].数量 = Number(bag[k].数量) - 1;
            if (bag[k].数量 <= 0) delete bag[k];
          }
          applyGongfaProficiencyGain(sd, 'alchemy', 1);
          return true;
        });
        if (!deductRes.ok) {
          showToast(missing ? `储物袋缺少「${missing}」，无法开炉` : '扣除药材失败', 'warning');
          return;
        }
        const fac = ctx.state.facilities.alchemy;
        const cauldron = fac.cauldron.equipped ? `${fac.cauldron.equipped.name}（${stripItemTag(fac.cauldron.equipped.desc)}）` : `${formatTierLabel(fac.cauldron.tier)}青铜丹炉`;
        const fire = fac.fire.equipped ? `${fac.fire.equipped.name}（${stripItemTag(fac.fire.equipped.desc)}）` : `${formatTierLabel(fac.fire.tier)}丹火`;
        const totalRate = Math.min(99, Number(ctx.hero.炼丹?.成功率 || 0) + ctx.bonuses.alchemySuccessBonus);
        const pillName = (this.uiState.customPillName || '').trim() || '灵丹';
        const gfAlch = ctx.bonuses.gongfa?.active?.alchemy;
        const gfText = gfAlch ? `并运转${gfAlch.grade.label}丹诀《${gfAlch.name}》` : '';
        const alchTierName = getBuildingTierInfo('alchemy', ctx.state.buildings.alchemy).name;
        const prompt = `我在玄天仙庄「${alchTierName}」催动【${cauldron}】与【${fire}】${gfText}（综合成功率约 ${totalRate}%，丹纹极品率 +${ctx.bonuses.alchemyQualityPct}%），投入储物袋实有灵药【${picked.join('、')}】各1份（已扣除），正式开炉炼制「${pillName}」。`;
        this.uiState.customAlchemyMats = [];
        fillOrSendTavernPrompt(prompt, settings.autoSend);
        showToast(`已扣除「${picked.join('、')}」，自由炼丹指令已${settings.autoSend ? '发送' : '填入输入框'}！`, 'success');
        this.render();
        return;
      }

      // 炼器房（严格检测并强制扣除储物袋真实灵材）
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
        let missing = '';
        const deductRes = await mutateMvuData(sd => {
          const bag = sd.主角?.储物袋 || {};
          for (const k of picked) {
            if (!bag[k] || Number(bag[k].数量 || 0) < 1) { missing = k; return false; }
          }
          for (const k of picked) {
            bag[k].数量 = Number(bag[k].数量) - 1;
            if (bag[k].数量 <= 0) delete bag[k];
          }
          applyGongfaProficiencyGain(sd, 'forge', 1.2);
          return true;
        });
        if (!deductRes.ok) {
          showToast(missing ? `储物袋缺少「${missing}」，无法开炉锻器` : '扣除材料失败', 'warning');
          return;
        }
        const name = (this.uiState.forgeTargetName || '').trim() || '灵器';
        const fac = ctx.state.facilities.forge;
        const anvil = fac.anvil.equipped ? fac.anvil.equipped.name : `${formatTierLabel(fac.anvil.tier)}玄铁锻台`;
        const flame = fac.flame.equipped ? fac.flame.equipped.name : `${formatTierLabel(fac.flame.tier)}淬火熔炉`;
        const totalRate = Math.min(99, Number(ctx.hero.炼器?.成功率 || 0) + ctx.bonuses.forgeSuccessBonus);
        const gfForge = ctx.bonuses.gongfa?.active?.forge;
        const gfText = gfForge ? `并施展${gfForge.grade.label}器典《${gfForge.name}》（${gfForge.mastery.stageLabel}）` : '';
        const forgeTierName = getBuildingTierInfo('forge', ctx.state.buildings.forge).name;
        const prompt = `我步入玄天仙庄「${forgeTierName}」，以【${anvil}】承坯、引【${flame}】熔炼实有灵材【${picked.join('、')}】各1份（已从储物袋扣除）${gfText}，借自身「${ctx.bonuses.root.rawText}」与炼器房加成（综合成功率约 ${totalRate}%），全力锻造「${name}」。`;
        this.uiState.forgeSelectedMats = [];
        fillOrSendTavernPrompt(prompt, settings.autoSend);
        showToast(`已扣除「${picked.join('、')}」，锻造指令已${settings.autoSend ? '发送' : '填入输入框'}！`, 'success');
        this.render();
        return;
      }
      if (el.dataset.temperArtifact) {
        const artName = el.dataset.temperArtifact;
        const prompt = `我将「${artName}」置于玄天仙庄炼器房器灵温养阵中，引动灵脉元气与淬火雷池细细温养修复其损耗，稳固器灵灵韵。`;
        fillOrSendTavernPrompt(prompt, settings.autoSend);
        showToast('器物温养指令已填入输入框！', 'success');
        return;
      }

      // 灵宠房工作区
      if (el.dataset.togglePet) {
        const petName = el.dataset.togglePet;
        const st = loadManorState();
        const idx = st.stationedPets.indexOf(petName);
        if (idx >= 0) {
          st.stationedPets.splice(idx, 1);
          showToast(`已撤回「${petName}」的灵田驻守`, 'info');
        } else {
          if (st.stationedPets.length >= ctx.bonuses.maxPetSlots) {
            showToast(`当前栖灵兽巢最多同时驻守 ${ctx.bonuses.maxPetSlots} 只灵宠，请升阶兽巢或替换高阶兽巢器物`, 'warning');
            return;
          }
          st.stationedPets.push(petName);
          showToast(`已派遣「${petName}」驻守灵田，加快灵植生长！`, 'success');
        }
        saveManorState(st);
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
        if (!itemName || !petName) return;
        let gainedText = '';
        let gfGain = null;
        const feedMult = 1 + (ctx.bonuses.petFeedBoostPct || 0) / 100;
        const res = await mutateMvuData(sd => {
          const bag = sd.主角?.储物袋;
          const pet = sd.灵宠?.[petName];
          if (!bag?.[itemName] || Number(bag[itemName].数量 || 0) < 1 || !pet) return false;
          const tier = detectHerbTier(itemName, bag[itemName].描述);
          bag[itemName].数量 = Number(bag[itemName].数量) - 1;
          if (bag[itemName].数量 <= 0) delete bag[itemName];
          const addFavor = Math.min(20, Math.round((3 + tier) * feedMult));
          const addMp = Math.min(60, Math.round((12 + tier * 3) * feedMult));
          const addExp = Math.min(40, Math.round((4 + tier * 2) * feedMult));
          pet.亲密度 = Math.min(100, (Number(pet.亲密度 || 0) || 0) + addFavor);
          pet.灵力 = Math.min(100, (Number(pet.灵力 || 0) || 0) + addMp);
          pet.修为 = Math.min(100, (Number(pet.修为 || 0) || 0) + addExp);
          gainedText = `亲密+${addFavor}、灵力+${addMp}、修为+${addExp}`;
          gfGain = applyGongfaProficiencyGain(sd, 'pets', 1);
          return true;
        });
        if (!res.ok) { showToast('投喂失败：储物袋物品不足或未找到该灵宠', 'warning'); return; }
        this.uiState.feedPetName = '';
        const prompt = `我在玄天仙庄灵宠房取出「${itemName}」×1 喂给「${petName}」，它欢欣吞服炼化，气息愈发灵动（${gainedText}）。`;
        fillOrSendTavernPrompt(prompt, settings.autoSend);
        const gfMsg = gfGain ? (gfGain.bottleneck ? `；「${gfGain.name}」已臻瓶颈(99%)` : `；「${gfGain.name}」熟练+${gfGain.gained}`) : '';
        showToast(`投喂「${petName}」成功！${gainedText}${gfMsg}`, 'success');
        this.render();
        return;
      }

      // 自定义人物/灵宠立绘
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

      // 迎客亭赠礼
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
        const text = draftTa?.value?.trim();
        if (!itemName || !text) return;

        const res = await mutateMvuData(sd => {
          const bag = sd.主角?.储物袋;
          if (!bag?.[itemName] || Number(bag[itemName].数量 || 0) < qty) return false;
          bag[itemName].数量 = Number(bag[itemName].数量) - qty;
          if (bag[itemName].数量 <= 0) delete bag[itemName];
          return true;
        });
        if (!res.ok) { showToast('储物袋原物数量不足，无法赠送', 'warning'); return; }
        fillOrSendTavernPrompt(text, settings.autoSend);
        this.uiState.giftDraftDirty = false;
        showToast(`已消耗「${itemName}」×${qty}，赠礼指令已写入！`, 'success');
        this.render();
      }
    });
  }
}
