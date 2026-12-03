/**
 * 新中式器物四套主题 + Shadow DOM 完整隔离样式表 (v1.3.0)
 * - PC 与手机端始终保持【左右双栏分隔】主界面
 * - 新增顶栏下方「待随下轮正文同步（预存待办栏）」及折叠明细抽屉样式
 */

export const THEMES = {
  'pine-gold': {
    label: '青黛鎏金',
    bg0: '#0a1518',
    bg1: '#102127',
    cardBg: 'rgba(13, 27, 32, 0.76)',
    cardHover: 'rgba(19, 38, 44, 0.9)',
    gold: '#d8b878',
    goldHi: '#f8e4b8',
    jade: '#72c7b8',
    jadeHi: '#b4f4e7',
    crimson: '#e06c75',
    text: '#f4ede0',
    textSub: '#a5bab7',
    textMuted: '#6a807e',
  },
  'obsidian-gold': {
    label: '玄墨暗金',
    bg0: '#0c0c0e',
    bg1: '#17161a',
    cardBg: 'rgba(22, 21, 26, 0.8)',
    cardHover: 'rgba(34, 31, 36, 0.92)',
    gold: '#cfa65c',
    goldHi: '#fae2ad',
    jade: '#9fb8c7',
    jadeHi: '#d4e8f4',
    crimson: '#df6972',
    text: '#f5efe3',
    textSub: '#b0aba2',
    textMuted: '#757068',
  },
  'jade-celestial': {
    label: '瑶池青玉',
    bg0: '#08181b',
    bg1: '#0f2d33',
    cardBg: 'rgba(12, 36, 41, 0.76)',
    cardHover: 'rgba(18, 49, 55, 0.9)',
    gold: '#c8b47b',
    goldHi: '#f3e7c3',
    jade: '#5ad6c4',
    jadeHi: '#b8fff3',
    crimson: '#e2747e',
    text: '#eef7f5',
    textSub: '#9ec4be',
    textMuted: '#638b86',
  },
  'crimson-lotus': {
    label: '绛紫丹霞',
    bg0: '#160d15',
    bg1: '#261423',
    cardBg: 'rgba(34, 18, 31, 0.78)',
    cardHover: 'rgba(48, 25, 44, 0.9)',
    gold: '#dfae74',
    goldHi: '#fde3ba',
    jade: '#d48fb0',
    jadeHi: '#f7cde1',
    crimson: '#f06c7c',
    text: '#f8edf0',
    textSub: '#c5a5b2',
    textMuted: '#866977',
  },
};

export function buildShadowStyles(themeKey = 'pine-gold') {
  const t = THEMES[themeKey] || THEMES['pine-gold'];
  const css = `
:host {
  all: initial;
  font-family: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "Microsoft YaHei", serif;
  color: ${t.text};
  --bg0: ${t.bg0};
  --bg1: ${t.bg1};
  --card: ${t.cardBg};
  --card-hi: ${t.cardHover};
  --gold: ${t.gold};
  --gold-hi: ${t.goldHi};
  --jade: ${t.jade};
  --jade-hi: ${t.jadeHi};
  --crimson: ${t.crimson};
  --text: ${t.text};
  --sub: ${t.textSub};
  --muted: ${t.textMuted};
}
* { box-sizing: border-box; margin: 0; padding: 0; }

/* 悬浮入口灵珠（纯圆形青玉鎏金仙印） */
.launcher-orb {
  position: fixed; z-index: 2147483500;
  width: 46px; height: 46px; padding: 0; border-radius: 50%;
  display: flex; align-items: center; justify-content: center; cursor: grab;
  background: radial-gradient(circle, var(--bg1), var(--bg0));
  border: 1.5px solid rgba(216, 184, 120, 0.78);
  box-shadow: 0 8px 24px rgba(0,0,0,0.62), 0 0 14px rgba(216,184,120,0.22);
  user-select: none; touch-action: none; transition: box-shadow 0.2s, border-color 0.2s, transform 0.2s;
}
.launcher-orb:hover { border-color: var(--gold-hi); transform: scale(1.06); box-shadow: 0 0 24px rgba(248,228,184,0.45), 0 10px 28px rgba(0,0,0,0.65); }
.launcher-orb:active { cursor: grabbing; }
.launcher-seal {
  width: 100%; height: 100%; border-radius: 50%; overflow: hidden;
  display: flex; align-items: center; justify-content: center;
}
.launcher-seal img { width: 100%; height: 100%; object-fit: cover; display: block; }
.launcher-badge {
  position: absolute; top: -4px; right: -4px;
  min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px;
  background: linear-gradient(135deg, #f3cf7c, #c89640); color: #161108;
  border: 1px solid #0b161a;
  font-size: 10.5px; font-weight: 700; display: none; align-items: center; justify-content: center;
  font-family: ui-monospace, Consolas, monospace;
}

/* 主悬浮窗容器 */
.panel-window {
  container-type: inline-size; container-name: panel;
  position: fixed; z-index: 2147483645;
  display: none; flex-direction: column; overflow: hidden;
  border-radius: 16px;
  background:
    radial-gradient(120% 80% at 15% 0%, rgba(114, 199, 184, 0.14), transparent 55%),
    radial-gradient(100% 70% at 90% 100%, rgba(216, 184, 120, 0.14), transparent 55%),
    linear-gradient(160deg, var(--bg1), var(--bg0));
  border: 1px solid rgba(216, 184, 120, 0.52);
  box-shadow: 0 26px 72px rgba(0,0,0,0.78), inset 0 1px 0 rgba(255,255,255,0.2);
  backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
}
.panel-window.is-open { display: flex; }

.drag-strip { cursor: move; touch-action: none; }
.resize-handle {
  position: absolute; right: 0; bottom: 0; width: 18px; height: 18px; z-index: 40;
  cursor: nwse-resize; touch-action: none;
  background: linear-gradient(135deg, transparent 50%, rgba(216,184,120,0.52) 50%, transparent 62%, rgba(216,184,120,0.52) 74%, transparent 86%);
}

/* 顶栏 */
.topbar {
  min-height: 46px; padding: 7px 14px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  background: linear-gradient(180deg, rgba(14, 28, 33, 0.88), rgba(9, 19, 23, 0.66));
  border-bottom: 1px solid rgba(216, 184, 120, 0.28);
}
.brand { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; }
.brand-seal {
  width: 26px; height: 26px; border-radius: 7px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(145deg, rgba(216,184,120,0.28), rgba(114,199,184,0.12));
  border: 1px solid rgba(216,184,120,0.68); color: var(--gold-hi); font-weight: 700; font-size: 14px;
}
.brand-title { font-size: 16.5px; font-weight: 700; letter-spacing: 1.5px; color: var(--gold-hi); white-space: nowrap; }
.brand-sub { font-size: 11.5px; color: var(--sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.top-right { display: flex; align-items: center; gap: 7px; flex-shrink: 0; }
.stone-pill {
  display: inline-flex; align-items: center; gap: 8px; padding: 4px 11px; border-radius: 999px;
  background: rgba(6, 13, 16, 0.76); border: 1px solid rgba(216,184,120,0.34);
  font-size: 11.5px; color: var(--sub); white-space: nowrap;
}
.st-item { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.st-item b { color: var(--text); font-family: ui-monospace, Consolas, monospace; font-weight: 700; }
.st-frozen {
  color: var(--gold-hi); font-size: 10.5px; padding-left: 5px;
  border-left: 1px solid rgba(216,184,120,0.3);
}
.st-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
.st-top { background: #e8a8ff; box-shadow: 0 0 6px #e8a8ff; }
.st-hi  { background: #f3d284; box-shadow: 0 0 6px #f3d284; }
.st-mid { background: #7de0ce; box-shadow: 0 0 5px #7de0ce; }

.t-btn {
  height: 28px; padding: 0 11px; border-radius: 999px; flex-shrink: 0; white-space: nowrap;
  border: 1px solid rgba(216,184,120,0.38); background: rgba(255,255,255,0.06);
  color: var(--gold-hi); font-family: inherit; font-size: 11.5px; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; gap: 4px; transition: all 0.18s;
}
.t-btn:hover { background: rgba(216,184,120,0.22); border-color: var(--gold-hi); }
.t-btn.sq { width: 28px; padding: 0; font-size: 15px; }

/* ===== v1.3.0 预存待办与下一轮随正文同步栏 ===== */
.pending-bar {
  display: none; flex-direction: column; flex-shrink: 0;
  background: linear-gradient(90deg, rgba(36, 30, 18, 0.9), rgba(14, 30, 34, 0.92));
  border-bottom: 1px solid rgba(248, 228, 184, 0.42);
  box-shadow: inset 0 -1px 0 rgba(216, 184, 120, 0.15);
}
.pending-bar.is-visible { display: flex; }
.pb-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 6px 14px; flex-wrap: wrap;
}
.pb-info {
  display: flex; align-items: center; gap: 7px; min-width: 0; flex: 1;
  font-size: 11.5px; color: var(--gold-hi);
}
.pb-dot {
  width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0;
  background: var(--gold-hi); box-shadow: 0 0 8px var(--gold-hi);
}
.pb-summary {
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.pb-actions {
  display: flex; align-items: center; gap: 6px; flex-shrink: 0; flex-wrap: wrap;
}
.pb-btn {
  height: 25px; padding: 0 10px; border-radius: 999px; cursor: pointer;
  font-family: inherit; font-size: 11px; white-space: nowrap;
  border: 1px solid rgba(216,184,120,0.42); background: rgba(255,255,255,0.06);
  color: var(--text); transition: all 0.16s;
}
.pb-btn:hover { border-color: var(--gold-hi); background: rgba(216,184,120,0.2); color: var(--gold-hi); }
.pb-btn.gold {
  border-color: rgba(248,228,184,0.75);
  background: linear-gradient(135deg, rgba(216,184,120,0.42), rgba(168,126,58,0.24));
  color: var(--gold-hi); font-weight: 700;
}
.pb-btn.danger {
  border-color: rgba(224,108,117,0.5); background: rgba(224,108,117,0.12); color: #ffc2c7;
}
.pb-drawer {
  display: none; flex-direction: column; gap: 5px;
  padding: 6px 14px 9px 14px; max-height: 170px;
  overflow-y: auto; -webkit-overflow-scrolling: touch;
  border-top: 1px dashed rgba(216,184,120,0.24);
  background: rgba(6, 13, 16, 0.65);
}
.pb-drawer.is-open { display: flex; }
.pb-item {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 5px 9px; border-radius: 8px; font-size: 11.5px;
  background: rgba(15, 29, 34, 0.76); border: 1px solid rgba(216,184,120,0.2);
}
.pb-item.is-auto {
  border-color: rgba(114,199,184,0.35); background: rgba(12, 31, 33, 0.72); color: var(--jade-hi);
}
.pb-item-text { flex: 1; min-width: 0; word-break: break-word; line-height: 1.4; }

/* 主体舞台 */
.stage {
  position: relative; flex: 1 1 auto; height: 0; min-height: 0; overflow: hidden;
}

/* ===== 一级主面板：全端始终保持【左右双栏分隔】 ===== */
.l1-dual {
  position: absolute; inset: 0; width: 100%; height: 100%;
  display: grid;
  grid-template-columns: 48% 52%;
  grid-template-rows: minmax(0, 1fr);
  min-height: 0; overflow: hidden;
}
.l1-left {
  height: 100%; min-height: 0;
  overflow-y: auto; overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  touch-action: pan-y;
  display: flex; flex-direction: column; gap: 9px;
  padding: 12px 12px 18px 14px;
  border-right: 1px solid rgba(216,184,120,0.2);
  scrollbar-width: thin; scrollbar-color: rgba(216,184,120,0.32) transparent;
}
.filter-row {
  display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; flex-shrink: 0;
  overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch;
}
.filter-row::-webkit-scrollbar { display: none; }
.filter-pill {
  padding: 3px 10px; border-radius: 999px; font-size: 11px; white-space: nowrap; flex-shrink: 0;
  border: 1px solid rgba(216,184,120,0.28); background: rgba(255,255,255,0.04);
  color: var(--sub);
}
.filter-pill.active {
  background: linear-gradient(135deg, rgba(216,184,120,0.36), rgba(168,126,58,0.2));
  border-color: var(--gold-hi); color: var(--gold-hi); font-weight: 700;
}

.hall-list { display: flex; flex-direction: column; gap: 9px; flex: 0 0 auto; padding-bottom: 6px; }
.hall-card {
  position: relative; border-radius: 12px; padding: 11px 13px; cursor: pointer; flex-shrink: 0;
  background: var(--card); border: 1px solid rgba(216,184,120,0.24);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.1);
  display: flex; flex-direction: column; gap: 6px; overflow: hidden;
  transition: border-color 0.2s, background 0.2s, box-shadow 0.2s;
}
.hall-card-bg {
  position: absolute; top: 0; right: 0; bottom: 0; width: 68%;
  object-fit: cover; object-position: 74% 48%; pointer-events: none; z-index: 0;
  opacity: 0.72; transition: opacity 0.25s ease, transform 0.35s ease;
  -webkit-mask-image: linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.38) 32%, rgba(0,0,0,0.96) 100%);
  mask-image: linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.38) 32%, rgba(0,0,0,0.96) 100%);
}
.hall-card:hover .hall-card-bg, .hall-card.selected .hall-card-bg {
  opacity: 0.88; transform: scale(1.04);
}
.hall-card > *:not(.hall-card-bg) { position: relative; z-index: 1; }
.hall-card:hover, .hall-card.selected {
  background: var(--card-hi); border-color: var(--gold-hi);
  box-shadow: 0 0 18px rgba(216,184,120,0.22), inset 0 1px 0 rgba(255,255,255,0.2);
}
.hc-top { display: flex; align-items: flex-start; gap: 9px; }
.hc-seal {
  width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0; margin-top: 1px;
  display: flex; align-items: center; justify-content: center;
  border: 1px solid rgba(216,184,120,0.65);
  background: radial-gradient(circle at 35% 30%, rgba(216,184,120,0.22), rgba(7,14,17,0.75));
  color: var(--gold-hi); font-size: 15px; font-weight: 700;
}
.hc-head { flex: 1; min-width: 0; }
.hc-title-row { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.hc-name { font-size: 15.5px; font-weight: 700; color: var(--gold-hi); letter-spacing: 1px; white-space: nowrap; }
.hc-tier { font-size: 11px; color: var(--jade-hi); white-space: nowrap; }
.hc-desc {
  font-size: 11.5px; color: var(--sub); line-height: 1.42; margin-top: 2px;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.hc-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  padding-top: 6px; border-top: 1px solid rgba(255,255,255,0.07);
  font-size: 11px; color: var(--sub);
}
.hc-tags { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; min-width: 0; }
.hc-tag {
  padding: 1px 7px; border-radius: 999px; white-space: nowrap; font-size: 10.5px;
  background: rgba(114,199,184,0.12); border: 1px solid rgba(114,199,184,0.3); color: var(--jade-hi);
}
.hc-tag.gold { background: rgba(216,184,120,0.16); border: 1px solid rgba(216,184,120,0.45); color: var(--gold-hi); }
.hc-enter { color: var(--gold-hi); font-weight: 600; white-space: nowrap; flex-shrink: 0; }

/* 右侧：跟随酒馆的 User 主角立绘面板 */
.l1-right {
  position: relative; height: 100%; min-height: 0; overflow: hidden;
  background: radial-gradient(circle at 55% 28%, rgba(114,199,184,0.22), rgba(7,14,17,0.94));
  display: flex; flex-direction: column; justify-content: flex-end;
}
.hero-bg-img {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; object-position: center top;
  filter: brightness(0.94) contrast(1.03);
  pointer-events: none;
}
.hero-bg-fallback {
  position: absolute; inset: 0; pointer-events: none;
  display: flex; align-items: center; justify-content: center;
  background: radial-gradient(circle at 50% 34%, rgba(216,184,120,0.18), transparent 58%),
              linear-gradient(180deg, rgba(16,36,42,0.7), rgba(6,13,16,0.96));
  color: rgba(248,228,184,0.22); font-size: 84px; font-weight: 700;
}
.hero-grad {
  position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(180deg, rgba(7,14,17,0.16) 0%, rgba(7,14,17,0.06) 38%, rgba(7,14,17,0.84) 72%, rgba(6,12,15,0.96) 100%);
}
.hero-top-badge {
  position: absolute; top: 10px; right: 10px; z-index: 4;
  padding: 3px 10px; border-radius: 999px; font-size: 11px; white-space: nowrap;
  background: rgba(8, 17, 21, 0.78); backdrop-filter: blur(10px);
  border: 1px solid rgba(216,184,120,0.52); color: var(--gold-hi);
}
.hero-vertical-name {
  position: absolute; top: 46px; right: 14px; z-index: 4;
  writing-mode: vertical-rl; letter-spacing: 4px; font-size: 22px; font-weight: 700;
  color: rgba(250, 242, 224, 0.92); text-shadow: 0 3px 14px rgba(0,0,0,0.88);
  pointer-events: none;
}
.hero-card {
  position: relative; z-index: 5; margin: 12px; padding: 12px 14px; border-radius: 13px;
  max-height: 62%; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y;
  background: linear-gradient(155deg, rgba(12, 24, 29, 0.86), rgba(7, 14, 18, 0.93));
  backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(216,184,120,0.42);
  box-shadow: 0 14px 36px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.16);
  display: flex; flex-direction: column; gap: 8px;
  scrollbar-width: thin;
}
.hero-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.hero-id { display: flex; align-items: center; gap: 8px; min-width: 0; }
.hero-name { font-size: 16.5px; font-weight: 700; color: var(--gold-hi); }
.hero-realm { font-size: 11px; color: var(--sub); }
.res-pill {
  padding: 3px 10px; border-radius: 999px; font-size: 11px; white-space: nowrap;
  background: linear-gradient(135deg, rgba(216,184,120,0.28), rgba(168,126,58,0.14));
  border: 1px solid rgba(216,184,120,0.62); color: var(--gold-hi); font-weight: 700;
}
.root-banner {
  padding: 6px 9px; border-radius: 9px; font-size: 11px; line-height: 1.45;
  background: rgba(114, 199, 184, 0.12); border: 1px solid rgba(114, 199, 184, 0.34);
  color: var(--jade-hi);
}
.hero-stats {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px 8px;
  font-size: 11px; color: var(--text);
}
.hero-stat { display: flex; align-items: center; gap: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hero-stat i { color: var(--gold); font-style: normal; font-size: 10px; flex-shrink: 0; }
.hero-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px; }
.hero-note { font-size: 10.5px; color: var(--sub); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0; }

/* ===== 二级全屏面板 ===== */
.l2-overlay {
  position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0;
  z-index: 20; display: none; flex-direction: column; overflow: hidden;
  background:
    radial-gradient(110% 70% at 85% 0%, rgba(114, 199, 184, 0.14), transparent 55%),
    linear-gradient(160deg, var(--bg1), var(--bg0));
}
.l2-overlay.is-open { display: flex; }

.l2-header {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 8px 14px; border-bottom: 1px solid rgba(216,184,120,0.26);
  background: rgba(8, 17, 21, 0.82); flex-shrink: 0;
}
.l2-nav {
  display: flex; align-items: center; gap: 6px; width: 100%;
  overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; touch-action: pan-x;
}
.l2-nav::-webkit-scrollbar { display: none; }
.nav-pill {
  padding: 5px 12px; border-radius: 999px; border: 1px solid transparent; flex-shrink: 0;
  background: transparent; color: var(--sub); font-family: inherit; font-size: 12px;
  cursor: pointer; white-space: nowrap; transition: all 0.18s;
}
.nav-pill:hover { color: var(--text); background: rgba(255,255,255,0.06); }
.nav-pill.active {
  background: linear-gradient(135deg, rgba(216,184,120,0.34), rgba(168,126,58,0.16));
  border-color: var(--gold-hi); color: var(--gold-hi); font-weight: 700;
}
.nav-pill.back {
  border-color: rgba(216,184,120,0.45); background: rgba(216,184,120,0.1); color: var(--gold-hi);
}

.l2-subtabs {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 14px 4px 14px; flex-shrink: 0; overflow-x: auto; scrollbar-width: none;
}
.l2-subtabs::-webkit-scrollbar { display: none; }
.subtab-group { display: inline-flex; gap: 4px; padding: 3px; border-radius: 999px; background: rgba(6,13,16,0.68); border: 1px solid rgba(216,184,120,0.24); flex-shrink: 0; }
.subtab-btn {
  padding: 5px 13px; border-radius: 999px; border: 0; background: transparent; white-space: nowrap;
  color: var(--sub); font-family: inherit; font-size: 11.5px; cursor: pointer; transition: all 0.18s;
}
.subtab-btn.active {
  background: linear-gradient(135deg, rgba(216,184,120,0.38), rgba(168,126,58,0.22));
  color: var(--gold-hi); font-weight: 700;
}

.l2-body {
  flex: 1 1 auto; height: 0; min-height: 0;
  overflow-y: auto; overflow-x: hidden;
  -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y;
  padding: 10px 14px 20px 14px;
  display: flex; flex-direction: column; gap: 12px;
  scrollbar-width: thin; scrollbar-color: rgba(216,184,120,0.32) transparent;
}

/* 通用玻璃卡、精简单行摘要条、英雄横幅、仪表盘 */
.compact-strip {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px;
  padding: 8px 12px; border-radius: 11px; flex-shrink: 0; max-width: 100%; min-width: 0;
  background: linear-gradient(135deg, rgba(16, 33, 38, 0.8), rgba(9, 18, 22, 0.86));
  border: 1px solid rgba(216,184,120,0.34);
  font-size: 11.5px; color: var(--sub);
}
.compact-strip b { color: var(--gold-hi); }
.compact-tags { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }

.glass-box {
  border-radius: 13px; padding: 12px 13px; flex-shrink: 0;
  max-width: 100%; min-width: 0; overflow: hidden;
  background: var(--card); border: 1px solid rgba(216,184,120,0.24);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.12);
}
.hero-banner {
  position: relative;
  display: flex; flex-direction: column;
  border-radius: 13px; padding: 0; flex-shrink: 0;
  max-width: 100%; min-width: 0; overflow: hidden;
  background: linear-gradient(160deg, rgba(14, 28, 33, 0.92), rgba(8, 16, 20, 0.96));
  border: 1px solid rgba(216,184,120,0.46);
}
.hb-stage {
  position: relative; width: 100%; height: 170px; overflow: hidden;
  border-bottom: 1px solid rgba(216,184,120,0.28);
  background: #071115;
}
.hb-stage-img {
  width: 100%; height: 100%; object-fit: cover; object-position: 80% 46%;
  transform: scale(1.36); transform-origin: 82% 46%;
  display: block; filter: contrast(1.06) brightness(0.98);
}
.hb-stage-grad {
  position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(180deg, rgba(6,13,16,0.08) 0%, rgba(6,13,16,0.06) 44%, rgba(7,15,19,0.88) 100%);
}
.hb-zoom-btn {
  position: absolute; top: 10px; right: 10px; z-index: 3;
  padding: 4px 11px; border-radius: 999px; cursor: pointer;
  border: 1px solid rgba(248,228,184,0.68);
  background: rgba(7, 15, 19, 0.78); backdrop-filter: blur(8px);
  color: var(--gold-hi); font-family: inherit; font-size: 11px;
  transition: all 0.18s;
}
.hb-zoom-btn:hover { background: rgba(216,184,120,0.32); border-color: var(--gold-hi); }
.hb-stage-title {
  position: absolute; left: 12px; right: 12px; bottom: 10px; z-index: 3;
  display: flex; align-items: center; gap: 10px; min-width: 0;
}
.hb-content {
  padding: 12px 14px 14px 14px;
  display: flex; flex-direction: column; gap: 9px; min-width: 0;
}
.hb-resonance-row {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 8px; width: 100%;
}
.gongfa-banner {
  padding: 6px 9px; border-radius: 9px; font-size: 11px; line-height: 1.45;
  background: rgba(216, 184, 120, 0.11); border: 1px solid rgba(216, 184, 120, 0.36);
  color: var(--gold-hi);
}
.gongfa-banner.is-empty {
  background: rgba(255, 255, 255, 0.04); border: 1px dashed rgba(216, 184, 120, 0.25);
  color: var(--sub);
}
.gongfa-slot-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
  gap: 9px; margin-top: 9px;
}
.gongfa-slot-card {
  border-radius: 11px; padding: 10px 11px;
  background: rgba(9, 19, 23, 0.78); border: 1px solid rgba(216, 184, 120, 0.28);
  display: flex; flex-direction: column; gap: 6px; min-width: 0;
}
.gongfa-slot-card.is-empty {
  border-style: dashed; border-color: rgba(255, 255, 255, 0.14); opacity: 0.82;
}
.gf-grade-tag {
  display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 999px;
  font-size: 10.5px; font-weight: 700; white-space: nowrap;
}
.hb-action-row {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
}
.mat-pick-grid {
  display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; max-height: 124px;
  overflow-y: auto; -webkit-overflow-scrolling: touch;
}
.mat-pick-btn {
  padding: 4px 10px; border-radius: 999px; font-size: 11px; cursor: pointer; font-family: inherit;
  border: 1px solid rgba(255,255,255,0.16); background: rgba(7,14,17,0.7); color: var(--sub);
  transition: all 0.16s;
}
.mat-pick-btn.on {
  border-color: var(--gold-hi); background: rgba(216,184,120,0.24); color: var(--gold-hi); font-weight: 700;
}

.herb-art-wrap {
  border-radius: 10px; overflow: hidden; flex-shrink: 0;
  border: 1px solid rgba(114,199,184,0.45);
  background: #081317;
  box-shadow: 0 4px 12px rgba(0,0,0,0.45);
}
.herb-art-wrap.is-ready {
  border-color: var(--gold-hi);
  box-shadow: 0 0 14px rgba(248,228,184,0.42);
}
.herb-art-img { width: 100%; height: 100%; object-fit: cover; display: block; }

.lightbox-box {
  position: relative; width: 100%; max-width: 960px; max-height: 92%;
  border-radius: 14px; overflow: hidden;
  border: 1px solid rgba(248,228,184,0.62); background: #050c0f;
  box-shadow: 0 24px 68px rgba(0,0,0,0.88);
  display: flex; flex-direction: column;
}
.lightbox-img {
  width: 100%; height: auto; max-height: 76vh;
  object-fit: contain; display: block; background: #050c0f;
}
.lightbox-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 10px 14px; background: rgba(8,17,21,0.94); border-top: 1px solid rgba(216,184,120,0.28);
  flex-shrink: 0;
}
.hb-left { display: flex; align-items: center; gap: 11px; min-width: 0; flex: 1; }
.hb-seal {
  width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  border: 1.5px solid var(--gold); background: radial-gradient(circle, rgba(216,184,120,0.24), rgba(6,13,16,0.8));
  color: var(--gold-hi); font-size: 18px; font-weight: 700;
}
.sec-title { font-size: 15px; font-weight: 700; color: var(--gold-hi); letter-spacing: 0.8px; }
.sec-sub { font-size: 11.5px; color: var(--sub); line-height: 1.48; margin-top: 2px; word-break: break-word; }

.gauge-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr)); gap: 8px 14px; margin-top: 8px; }
.gauge-item { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.gauge-row { display: flex; justify-content: space-between; gap: 6px; font-size: 11px; color: var(--sub); }
.gauge-row b { color: var(--gold-hi); font-family: ui-monospace, Consolas, monospace; }
.gauge-track { height: 5px; border-radius: 999px; background: rgba(255,255,255,0.1); overflow: hidden; }
.gauge-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #56a897, #9ff2e2); }
.gauge-fill.gold { background: linear-gradient(90deg, #c69948, #fae5b5); }

/* 灵药园严格等宽 3×3 九宫格 */
.plots-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
  max-width: 100%;
}
.plot-tile {
  position: relative; border-radius: 12px; padding: 24px 6px 10px 6px; min-height: 116px;
  min-width: 0; width: 100%; cursor: pointer;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
  background: rgba(11, 22, 26, 0.74); border: 1px solid rgba(114,199,184,0.28);
  transition: all 0.18s; overflow: hidden;
}
.plot-tile:hover { border-color: var(--gold); transform: translateY(-2px); }
.plot-tile.ready { border-color: rgba(248,228,184,0.85); background: linear-gradient(155deg, rgba(46,38,20,0.58), rgba(14,20,22,0.8)); box-shadow: 0 0 14px rgba(216,184,120,0.22); }
.plot-tile.locked { opacity: 0.78; border-style: dashed; border-color: rgba(216,184,120,0.28); }
.plot-tl { position: absolute; top: 5px; left: 6px; font-size: 9.5px; color: var(--muted); }
.plot-tr { position: absolute; top: 5px; right: 5px; font-size: 9px; padding: 1px 5px; border-radius: 999px; background: rgba(0,0,0,0.45); border: 1px solid currentColor; white-space: nowrap; }
.plot-name { font-size: 12px; font-weight: 700; color: var(--text); text-align: center; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.plot-bar { width: 84%; height: 4px; border-radius: 999px; background: rgba(255,255,255,0.1); overflow: hidden; }
.plot-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #58a898, #9ef0e0); }
.plot-tile.ready .plot-bar-fill { background: linear-gradient(90deg, #c69a49, #f9e4b4); }

/* 设施与器物可替换槽位卡片 */
.slot-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr)); gap: 10px; }
.slot-card {
  border-radius: 12px; padding: 12px; min-width: 0; max-width: 100%;
  background: rgba(10, 20, 24, 0.74); border: 1px solid rgba(216,184,120,0.24);
  display: flex; flex-direction: column; gap: 7px;
}
.slot-card.custom-equipped {
  border-color: rgba(114, 199, 184, 0.65);
  background: linear-gradient(155deg, rgba(16, 36, 40, 0.78), rgba(9, 18, 22, 0.84));
}
.slot-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }
.slot-name { font-size: 13.5px; font-weight: 700; color: var(--gold-hi); word-break: break-word; }
.slot-tier { font-size: 10.5px; padding: 1px 7px; border-radius: 999px; background: rgba(216,184,120,0.16); border: 1px solid rgba(216,184,120,0.45); color: var(--gold-hi); white-space: nowrap; }
.slot-pips { display: flex; gap: 3px; }
.slot-pip { flex: 1; height: 4px; border-radius: 2px; background: rgba(255,255,255,0.1); }
.slot-pip.on { background: linear-gradient(90deg, #6dc4b4, #f0d494); }
.slot-desc { font-size: 11.5px; color: var(--sub); line-height: 1.5; flex: 1; word-break: break-word; }
.slot-origin { font-size: 10.5px; color: var(--jade-hi); }

/* 配方卡 */
.recipe-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 215px), 1fr)); gap: 9px; }
.recipe-card {
  border-radius: 12px; padding: 11px 12px; cursor: pointer; min-width: 0; max-width: 100%;
  background: rgba(10, 20, 24, 0.72); border: 1px solid rgba(216,184,120,0.22);
  display: flex; flex-direction: column; gap: 6px; transition: all 0.18s;
}
.recipe-card:hover, .recipe-card.active {
  border-color: var(--gold-hi); background: rgba(22, 38, 42, 0.88);
  box-shadow: 0 0 16px rgba(216,184,120,0.2);
}
.mat-list { display: flex; flex-wrap: wrap; gap: 5px; }
.mat-chip {
  font-size: 10.5px; padding: 2px 7px; border-radius: 999px;
  border: 1px solid rgba(255,255,255,0.16); background: rgba(0,0,0,0.3); color: var(--sub);
}
.mat-chip.ok { border-color: rgba(114,199,184,0.55); color: var(--jade-hi); background: rgba(114,199,184,0.12); }
.mat-chip.miss { border-color: rgba(224,108,117,0.5); color: #ffb9bf; background: rgba(224,108,117,0.12); }

/* 通用按钮、表单、列表与头像 */
.btn-row { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 6px; }
.pill-btn {
  padding: 6px 12px; border-radius: 999px; border: 1px solid rgba(114,199,184,0.45);
  background: rgba(114,199,184,0.12); color: #def7f1; font-family: inherit; font-size: 12px;
  cursor: pointer; white-space: nowrap; flex-shrink: 0; transition: all 0.18s;
}
.pill-btn:hover { border-color: var(--jade-hi); background: rgba(114,199,184,0.26); }
.pill-btn.gold {
  border-color: rgba(216,184,120,0.68);
  background: linear-gradient(135deg, rgba(216,184,120,0.34), rgba(168,126,58,0.18));
  color: var(--gold-hi); font-weight: 700;
}
.pill-btn.gold:hover { border-color: var(--gold-hi); background: linear-gradient(135deg, rgba(216,184,120,0.5), rgba(168,126,58,0.3)); }
.pill-btn.danger { border-color: rgba(224,108,117,0.55); background: rgba(224,108,117,0.14); color: #ffc0c5; }
.pill-btn:disabled { opacity: 0.4; pointer-events: none; }

.g-input, .g-select, .g-textarea {
  background: rgba(7, 14, 17, 0.78); border: 1px solid rgba(255,255,255,0.18);
  border-radius: 10px; color: var(--text); font-family: inherit; font-size: 12.5px; padding: 7px 11px; outline: none;
  max-width: 100%; min-width: 0;
}
.g-input:focus, .g-select:focus, .g-textarea:focus { border-color: var(--gold); }
.g-textarea { width: 100%; min-height: 82px; resize: vertical; line-height: 1.6; }

.list-row {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 9px 11px; border-radius: 10px; background: rgba(10, 19, 23, 0.66);
  border: 1px solid rgba(255,255,255,0.09); max-width: 100%; min-width: 0;
}
.list-row-main { flex: 1; min-width: 0; }
.list-row-desc {
  font-size: 11px; color: var(--sub); line-height: 1.42; margin-top: 2px;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  overflow: hidden; word-break: break-word;
}
.portrait-box {
  width: 48px; height: 58px; border-radius: 9px; flex-shrink: 0; overflow: hidden;
  border: 1px solid rgba(216,184,120,0.54); background: rgba(7,13,16,0.85);
  display: flex; align-items: center; justify-content: center; color: var(--gold-hi); font-size: 16px; cursor: pointer;
}
.portrait-box img { width: 100%; height: 100%; object-fit: cover; object-position: center top; }

.entity-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 215px), 1fr)); gap: 10px; }
.entity-card {
  border-radius: 12px; padding: 11px; min-width: 0; max-width: 100%;
  background: rgba(11, 21, 25, 0.74); border: 1px solid rgba(255,255,255,0.1);
  display: flex; flex-direction: column; gap: 8px;
}
.entity-card.on { border-color: rgba(114,199,184,0.72); box-shadow: 0 0 16px rgba(114,199,184,0.16); }

.empty-box {
  padding: 16px; text-align: center; color: var(--muted); font-size: 12px;
  border: 1px dashed rgba(255,255,255,0.14); border-radius: 12px; line-height: 1.65;
}

.swap-modal {
  position: absolute; inset: 0; z-index: 35; display: none;
  align-items: center; justify-content: center; padding: 12px;
  background: rgba(4, 10, 13, 0.78); backdrop-filter: blur(12px);
}
.swap-modal.is-open { display: flex; }
.swap-box {
  width: 100%; max-width: 480px; max-height: 86%;
  overflow-y: auto; -webkit-overflow-scrolling: touch; touch-action: pan-y;
  border-radius: 14px; padding: 14px 15px;
  background: linear-gradient(155deg, var(--bg1), var(--bg0));
  border: 1px solid rgba(216,184,120,0.58);
  box-shadow: 0 20px 56px rgba(0,0,0,0.75);
  display: flex; flex-direction: column; gap: 10px;
}
.modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; flex-wrap: nowrap; }
.modal-head > :first-child { flex: 1; min-width: 0; }
.modal-head .t-btn { flex-shrink: 0; }
.swap-list {
  display: flex; flex-direction: column; gap: 8px; max-height: 360px;
  overflow-y: auto; -webkit-overflow-scrolling: touch; touch-action: pan-y;
}

/* ===== 宽屏桌面适配 ===== */
@container panel (min-width: 900px) {
  .topbar { padding: 9px 22px; min-height: 52px; }
  .pb-head { padding: 7px 22px; }
  .pb-drawer { padding: 8px 22px 11px 22px; }
  .brand-title { font-size: 19px; }
  .l1-dual { grid-template-columns: 44% 56%; }
  .l1-left { padding: 16px 16px 24px 22px; gap: 12px; }
  .filter-pill { padding: 4px 12px; font-size: 12px; }
  .hall-list { gap: 12px; }
  .hall-card { padding: 14px 16px; gap: 9px; border-radius: 14px; }
  .hc-seal { width: 40px; height: 40px; font-size: 18px; }
  .hc-name { font-size: 18px; }
  .hc-tier { font-size: 12px; }
  .hc-desc { font-size: 12.5px; }
  .hc-foot { font-size: 12px; }
  .hc-tag { font-size: 11.5px; padding: 2px 9px; }
  .hero-top-badge { top: 16px; right: 18px; font-size: 12px; padding: 4px 13px; }
  .hero-vertical-name { top: 62px; right: 26px; font-size: 30px; letter-spacing: 6px; }
  .hero-card { margin: 20px; padding: 16px 20px; max-height: 54%; gap: 10px; }
  .hero-name { font-size: 21px; }
  .hero-realm { font-size: 12.5px; }
  .root-banner { font-size: 12.5px; padding: 8px 12px; }
  .hero-stats { font-size: 12.5px; gap: 7px 12px; }
  .hero-note { font-size: 11.5px; }

  .l2-header { padding: 10px 28px; }
  .l2-subtabs { padding: 10px 28px 4px 28px; }
  .nav-pill { font-size: 13px; padding: 6px 16px; }
  .subtab-btn { font-size: 12.5px; padding: 6px 16px; }
  .l2-body { padding: 16px 28px 30px 28px; gap: 14px; }
  .sec-title { font-size: 16.5px; }
  .sec-sub { font-size: 12.5px; }
  .compact-strip { font-size: 12.5px; padding: 10px 16px; }
  .glass-box { padding: 16px 18px; }
  .plots-grid { gap: 12px; max-width: 780px; margin: 0 auto; }
  .plot-tile { min-height: 140px; padding-top: 28px; }
  .plot-name { font-size: 13.5px; }
  .slot-grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr)); gap: 12px; }
  .recipe-grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: 11px; }
  .entity-grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: 12px; }
  .swap-box { max-width: 560px; padding: 18px 20px; }
  .swap-list { max-height: 420px; }
}

@container panel (min-width: 1280px) {
  .brand-title { font-size: 21px; }
  .hc-name { font-size: 19px; }
  .hero-card { max-height: 50%; }
  .plots-grid { max-width: 880px; }
  .plot-tile { min-height: 156px; }
  .l2-body { padding-left: 40px; padding-right: 40px; }
}

/* ===== 窄屏/手机竖屏精细适配 ===== */
@media (max-width: 680px) {
  .topbar { padding: 6px 10px; flex-wrap: wrap; gap: 6px; }
  .pb-head { padding: 6px 10px; gap: 6px; }
  .pb-drawer { padding: 6px 10px 8px 10px; }
  .pb-summary { white-space: normal; }
  .brand-title { font-size: 14.5px; letter-spacing: 1px; }
  .brand-sub { display: none; }
  .top-right { width: 100%; justify-content: space-between; gap: 6px; }
  .stone-pill { flex: 1; justify-content: space-around; font-size: 10.5px; padding: 3px 8px; gap: 5px; overflow-x: auto; }

  .l1-dual {
    grid-template-columns: 47% 53%;
    grid-template-rows: minmax(0, 1fr);
  }
  .l1-left {
    padding: 8px 7px 18px 8px;
    gap: 7px;
  }
  .filter-pill { padding: 2px 7px; font-size: 10px; }
  .hall-list { gap: 7px; }
  .hall-card { padding: 8px 9px; border-radius: 10px; gap: 5px; }
  .hc-top { gap: 7px; }
  .hc-seal { width: 25px; height: 25px; font-size: 12.5px; }
  .hc-name { font-size: 13.5px; letter-spacing: 0.5px; }
  .hc-tier { font-size: 9.5px; }
  .hc-desc { font-size: 10px; line-height: 1.35; -webkit-line-clamp: 2; }
  .hc-foot { padding-top: 4px; font-size: 9.5px; gap: 4px; }
  .hc-tag { padding: 1px 5px; font-size: 9.5px; }

  .hero-top-badge { top: 8px; right: 8px; padding: 2px 8px; font-size: 10px; }
  .hero-vertical-name { top: 38px; right: 10px; font-size: 18px; letter-spacing: 3px; }
  .hero-card {
    margin: 7px; padding: 9px 10px; border-radius: 11px;
    max-height: 64%; gap: 6px;
  }
  .hero-name { font-size: 14px; }
  .hero-realm { font-size: 10px; }
  .res-pill { padding: 2px 7px; font-size: 9.5px; }
  .root-banner { padding: 5px 7px; font-size: 10px; line-height: 1.38; }
  .hero-stats { grid-template-columns: repeat(2, 1fr); gap: 4px 6px; font-size: 10px; }
  .hero-foot { flex-direction: column; align-items: stretch; gap: 5px; }
  .hero-note { font-size: 9.5px; }
  .hero-foot .pill-btn { width: 100%; text-align: center; padding: 5px 8px; font-size: 11px; }

  .plots-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
  .plot-tile { min-height: 102px; padding: 22px 4px 8px 4px; }
  .plot-name { font-size: 11px; }
  .slot-grid, .recipe-grid, .entity-grid { grid-template-columns: minmax(0, 1fr); }
}
`;
  return mirrorNarrowToContainer(css);
}

function mirrorNarrowToContainer(css) {
  const m = css.match(/@media \(max-width: 680px\) \{([\s\S]*)\n\}\s*$/);
  if (!m) return css;
  return css + '\n@container panel (max-width: 680px) {' + m[1] + '\n}\n';
}
