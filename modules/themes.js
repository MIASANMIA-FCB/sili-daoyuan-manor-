/**
 * 新中式器物四套主题 + Shadow DOM 完整隔离样式表
 * 对齐已确认的一级双栏与全屏二级面板视觉规范
 */

export const THEMES = {
  'pine-gold': {
    label: '青黛鎏金',
    bg0: '#0a1518',
    bg1: '#102127',
    cardBg: 'rgba(13, 27, 32, 0.72)',
    cardHover: 'rgba(19, 38, 44, 0.86)',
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
    cardBg: 'rgba(22, 21, 26, 0.78)',
    cardHover: 'rgba(34, 31, 36, 0.9)',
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
    cardBg: 'rgba(12, 36, 41, 0.72)',
    cardHover: 'rgba(18, 49, 55, 0.86)',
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
    cardBg: 'rgba(34, 18, 31, 0.76)',
    cardHover: 'rgba(48, 25, 44, 0.88)',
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
  return `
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

/* 悬浮入口灵珠 */
.launcher-orb {
  position: fixed; z-index: 2147483000;
  height: 40px; padding: 0 14px 0 10px; border-radius: 999px;
  display: flex; align-items: center; gap: 8px; cursor: grab;
  background: linear-gradient(145deg, var(--bg1), var(--bg0));
  border: 1px solid rgba(216, 184, 120, 0.62);
  box-shadow: 0 10px 28px rgba(0,0,0,0.56), inset 0 1px 0 rgba(255,255,255,0.22);
  color: var(--gold-hi); font-size: 13px; letter-spacing: 1.5px;
  user-select: none; touch-action: none; transition: box-shadow 0.2s, border-color 0.2s;
}
.launcher-orb:hover { border-color: var(--gold-hi); box-shadow: 0 0 22px rgba(216,184,120,0.38), 0 10px 28px rgba(0,0,0,0.62); }
.launcher-orb:active { cursor: grabbing; }
.launcher-seal {
  width: 24px; height: 24px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: radial-gradient(circle at 35% 30%, rgba(248,228,184,0.32), rgba(114,199,184,0.12));
  border: 1px solid var(--gold); font-size: 13px; font-weight: 700; color: var(--gold-hi);
}
.launcher-badge {
  min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px;
  background: linear-gradient(135deg, #f3cf7c, #c89640); color: #161108;
  font-size: 11px; font-weight: 700; display: none; align-items: center; justify-content: center;
  font-family: ui-monospace, Consolas, monospace;
}

/* 主悬浮窗容器 */
.panel-window {
  position: fixed; z-index: 2147483001;
  display: none; flex-direction: column; overflow: hidden;
  border-radius: 16px;
  background:
    radial-gradient(120% 80% at 15% 0%, rgba(114, 199, 184, 0.14), transparent 55%),
    radial-gradient(100% 70% at 90% 100%, rgba(216, 184, 120, 0.14), transparent 55%),
    linear-gradient(160deg, var(--bg1), var(--bg0));
  border: 1px solid rgba(216, 184, 120, 0.52);
  box-shadow: 0 26px 72px rgba(0,0,0,0.72), inset 0 1px 0 rgba(255,255,255,0.2);
  backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
}
.panel-window.is-open { display: flex; }

.drag-strip {
  cursor: move; touch-action: none;
}
.resize-handle {
  position: absolute; right: 0; bottom: 0; width: 18px; height: 18px; z-index: 40;
  cursor: nwse-resize; touch-action: none;
  background: linear-gradient(135deg, transparent 50%, rgba(216,184,120,0.52) 50%, transparent 62%, rgba(216,184,120,0.52) 74%, transparent 86%);
}

/* 顶栏 */
.topbar {
  min-height: 48px; padding: 8px 16px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  background: linear-gradient(180deg, rgba(14, 28, 33, 0.86), rgba(9, 19, 23, 0.62));
  border-bottom: 1px solid rgba(216, 184, 120, 0.28);
}
.brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
.brand-seal {
  width: 28px; height: 28px; border-radius: 8px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(145deg, rgba(216,184,120,0.28), rgba(114,199,184,0.12));
  border: 1px solid rgba(216,184,120,0.68); color: var(--gold-hi); font-weight: 700; font-size: 15px;
}
.brand-title { font-size: 18px; font-weight: 700; letter-spacing: 2px; color: var(--gold-hi); white-space: nowrap; }
.brand-sub { font-size: 11.5px; color: var(--sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.top-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.stone-pill {
  display: inline-flex; align-items: center; gap: 9px; padding: 4px 12px; border-radius: 999px;
  background: rgba(6, 13, 16, 0.72); border: 1px solid rgba(216,184,120,0.34);
  font-size: 11.5px; color: var(--sub); white-space: nowrap;
}
.st-item { display: inline-flex; align-items: center; gap: 4px; }
.st-item b { color: var(--text); font-family: ui-monospace, Consolas, monospace; font-weight: 700; }
.st-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
.st-top { background: #e8a8ff; box-shadow: 0 0 6px #e8a8ff; }
.st-hi  { background: #f3d284; box-shadow: 0 0 6px #f3d284; }
.st-mid { background: #7de0ce; box-shadow: 0 0 5px #7de0ce; }

.t-btn {
  height: 28px; padding: 0 11px; border-radius: 999px;
  border: 1px solid rgba(216,184,120,0.38); background: rgba(255,255,255,0.05);
  color: var(--gold-hi); font-family: inherit; font-size: 11.5px; cursor: pointer;
  display: inline-flex; align-items: center; gap: 4px; transition: all 0.18s;
}
.t-btn:hover { background: rgba(216,184,120,0.22); border-color: var(--gold-hi); }
.t-btn.sq { width: 28px; padding: 0; justify-content: center; font-size: 15px; }

/* 主体舞台 */
.stage { position: relative; flex: 1; min-height: 0; overflow: hidden; }

/* ===== 一级双栏主面板（完全复刻参考图排版） ===== */
.l1-dual {
  position: absolute; inset: 0;
  display: grid; grid-template-columns: 49% 51%;
  min-height: 0; overflow: hidden;
}
.l1-left {
  display: flex; flex-direction: column; gap: 10px;
  padding: 12px 14px 12px 16px; min-height: 0; overflow-y: auto;
  border-right: 1px solid rgba(216,184,120,0.18);
  scrollbar-width: thin; scrollbar-color: rgba(216,184,120,0.32) transparent;
}
.filter-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex-shrink: 0; }
.filter-pill {
  padding: 4px 12px; border-radius: 999px; font-size: 11.5px;
  border: 1px solid rgba(216,184,120,0.28); background: rgba(255,255,255,0.04);
  color: var(--sub);
}
.filter-pill.active {
  background: linear-gradient(135deg, rgba(216,184,120,0.36), rgba(168,126,58,0.2));
  border-color: var(--gold-hi); color: var(--gold-hi); font-weight: 700;
}

.hall-list { display: flex; flex-direction: column; gap: 9px; flex: 1; }
.hall-card {
  position: relative; border-radius: 13px; padding: 11px 14px; cursor: pointer;
  background: var(--card); border: 1px solid rgba(216,184,120,0.22);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.1);
  display: flex; flex-direction: column; gap: 7px;
  transition: border-color 0.2s, background 0.2s, box-shadow 0.2s, transform 0.2s;
}
.hall-card:hover, .hall-card.selected {
  background: var(--card-hi); border-color: var(--gold-hi);
  box-shadow: 0 0 22px rgba(216,184,120,0.24), inset 0 1px 0 rgba(255,255,255,0.2);
  transform: translateY(-1px);
}
.hc-top { display: flex; align-items: center; gap: 10px; }
.hc-seal {
  width: 34px; height: 34px; border-radius: 50%; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  border: 1px solid rgba(216,184,120,0.65);
  background: radial-gradient(circle at 35% 30%, rgba(216,184,120,0.22), rgba(7,14,17,0.75));
  color: var(--gold-hi); font-size: 16px; font-weight: 700;
}
.hc-head { flex: 1; min-width: 0; }
.hc-title-row { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.hc-name { font-size: 16px; font-weight: 700; color: var(--gold-hi); letter-spacing: 1px; }
.hc-tier { font-size: 11.5px; color: var(--jade-hi); }
.hc-desc { font-size: 11.5px; color: var(--sub); line-height: 1.45; margin-top: 2px; }
.hc-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding-top: 6px; border-top: 1px solid rgba(255,255,255,0.07);
  font-size: 11px; color: var(--sub);
}
.hc-tags { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.hc-tag {
  padding: 1px 8px; border-radius: 999px;
  background: rgba(114,199,184,0.12); border: 1px solid rgba(114,199,184,0.3); color: var(--jade-hi);
}
.hc-tag.gold { background: rgba(216,184,120,0.16); border-color: rgba(216,184,120,0.45); color: var(--gold-hi); }
.hc-enter { color: var(--gold-hi); font-weight: 600; white-space: nowrap; }

/* 右侧：跟随酒馆的 User 主角面板 */
.l1-right {
  position: relative; min-height: 0; overflow: hidden;
  background: radial-gradient(circle at 55% 28%, rgba(114,199,184,0.22), rgba(7,14,17,0.92));
  display: flex; flex-direction: column; justify-content: flex-end;
}
.hero-bg-img {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; object-position: center top;
  filter: brightness(0.92) contrast(1.03);
}
.hero-bg-fallback {
  position: absolute; inset: 0;
  display: flex; align-items: center; justify-content: center;
  background: radial-gradient(circle at 50% 34%, rgba(216,184,120,0.16), transparent 58%),
              linear-gradient(180deg, rgba(16,36,42,0.7), rgba(6,13,16,0.96));
  color: rgba(248,228,184,0.22); font-size: 96px; font-weight: 700;
}
.hero-grad {
  position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(180deg, rgba(7,14,17,0.18) 0%, rgba(7,14,17,0.08) 42%, rgba(7,14,17,0.86) 76%, rgba(6,12,15,0.96) 100%);
}
.hero-top-badge {
  position: absolute; top: 12px; right: 14px; z-index: 4;
  padding: 4px 12px; border-radius: 999px; font-size: 11.5px;
  background: rgba(8, 17, 21, 0.76); backdrop-filter: blur(10px);
  border: 1px solid rgba(216,184,120,0.52); color: var(--gold-hi);
}
.hero-vertical-name {
  position: absolute; top: 52px; right: 18px; z-index: 4;
  writing-mode: vertical-rl; letter-spacing: 5px; font-size: 24px; font-weight: 700;
  color: rgba(250, 242, 224, 0.92); text-shadow: 0 3px 14px rgba(0,0,0,0.85);
  pointer-events: none;
}
.hero-card {
  position: relative; z-index: 5; margin: 14px; padding: 14px 16px; border-radius: 14px;
  background: linear-gradient(155deg, rgba(12, 24, 29, 0.86), rgba(7, 14, 18, 0.92));
  backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(216,184,120,0.42);
  box-shadow: 0 14px 36px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.16);
  display: flex; flex-direction: column; gap: 9px;
}
.hero-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.hero-id { display: flex; align-items: center; gap: 10px; min-width: 0; }
.hero-name { font-size: 18px; font-weight: 700; color: var(--gold-hi); }
.hero-realm { font-size: 11.5px; color: var(--sub); }
.res-pill {
  padding: 4px 11px; border-radius: 999px; font-size: 11.5px; white-space: nowrap;
  background: linear-gradient(135deg, rgba(216,184,120,0.28), rgba(168,126,58,0.14));
  border: 1px solid rgba(216,184,120,0.62); color: var(--gold-hi); font-weight: 700;
}
.root-banner {
  padding: 6px 10px; border-radius: 9px; font-size: 11.5px; line-height: 1.45;
  background: rgba(114, 199, 184, 0.12); border: 1px solid rgba(114, 199, 184, 0.34);
  color: var(--jade-hi);
}
.hero-stats {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px 10px;
  font-size: 11.5px; color: var(--text);
}
.hero-stat { display: flex; align-items: center; gap: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hero-stat i { color: var(--gold); font-style: normal; font-size: 10px; }
.hero-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px; }
.hero-note { font-size: 11px; color: var(--sub); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ===== 二级全屏面板 ===== */
.l2-overlay {
  position: absolute; inset: 0; z-index: 20; display: none; flex-direction: column;
  background:
    radial-gradient(110% 70% at 85% 0%, rgba(114, 199, 184, 0.14), transparent 55%),
    linear-gradient(160deg, var(--bg1), var(--bg0));
}
.l2-overlay.is-open { display: flex; }

.l2-header {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 9px 16px; border-bottom: 1px solid rgba(216,184,120,0.26);
  background: rgba(8, 17, 21, 0.78); flex-shrink: 0;
}
.l2-nav { display: flex; align-items: center; gap: 6px; overflow-x: auto; scrollbar-width: none; }
.l2-nav::-webkit-scrollbar { display: none; }
.nav-pill {
  padding: 5px 13px; border-radius: 999px; border: 1px solid transparent;
  background: transparent; color: var(--sub); font-family: inherit; font-size: 12.5px;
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
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 8px 16px 0 16px; flex-shrink: 0;
}
.subtab-group { display: inline-flex; gap: 6px; padding: 3px; border-radius: 999px; background: rgba(6,13,16,0.62); border: 1px solid rgba(216,184,120,0.24); }
.subtab-btn {
  padding: 5px 14px; border-radius: 999px; border: 0; background: transparent;
  color: var(--sub); font-family: inherit; font-size: 12px; cursor: pointer; transition: all 0.18s;
}
.subtab-btn.active {
  background: linear-gradient(135deg, rgba(216,184,120,0.38), rgba(168,126,58,0.22));
  color: var(--gold-hi); font-weight: 700;
}

.l2-body {
  flex: 1; min-height: 0; overflow-y: auto; padding: 12px 16px 16px 16px;
  display: flex; flex-direction: column; gap: 12px;
  scrollbar-width: thin; scrollbar-color: rgba(216,184,120,0.32) transparent;
}

/* 通用玻璃卡、英雄横幅、仪表盘 */
.glass-box {
  border-radius: 13px; padding: 13px 15px;
  background: var(--card); border: 1px solid rgba(216,184,120,0.24);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.12);
}
.hero-banner {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
  border-radius: 13px; padding: 12px 15px;
  background: linear-gradient(135deg, rgba(18, 36, 41, 0.8), rgba(9, 18, 22, 0.84));
  border: 1px solid rgba(216,184,120,0.42);
}
.hb-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
.hb-seal {
  width: 44px; height: 44px; border-radius: 50%; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  border: 1.5px solid var(--gold); background: radial-gradient(circle, rgba(216,184,120,0.24), rgba(6,13,16,0.8));
  color: var(--gold-hi); font-size: 20px; font-weight: 700;
}
.sec-title { font-size: 16px; font-weight: 700; color: var(--gold-hi); letter-spacing: 1px; }
.sec-sub { font-size: 11.5px; color: var(--sub); line-height: 1.5; margin-top: 2px; }

.gauge-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px 14px; margin-top: 10px; }
.gauge-item { display: flex; flex-direction: column; gap: 4px; }
.gauge-row { display: flex; justify-content: space-between; font-size: 11.5px; color: var(--sub); }
.gauge-row b { color: var(--gold-hi); font-family: ui-monospace, Consolas, monospace; }
.gauge-track { height: 5px; border-radius: 999px; background: rgba(255,255,255,0.1); overflow: hidden; }
.gauge-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #56a897, #9ff2e2); }
.gauge-fill.gold { background: linear-gradient(90deg, #c69948, #fae5b5); }

/* 灵药园九宫格 + 详情分栏 */
.split-2 { display: grid; grid-template-columns: 1.35fr 1fr; gap: 12px; align-items: start; }
.plots-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; }
.plot-tile {
  position: relative; border-radius: 12px; padding: 10px 8px; min-height: 114px; cursor: pointer;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
  background: rgba(11, 22, 26, 0.72); border: 1px solid rgba(114,199,184,0.26);
  transition: all 0.18s;
}
.plot-tile:hover { border-color: var(--gold); transform: translateY(-2px); }
.plot-tile.selected { border-color: var(--gold-hi); box-shadow: 0 0 18px rgba(216,184,120,0.3); }
.plot-tile.ready { border-color: rgba(248,228,184,0.82); background: linear-gradient(155deg, rgba(46,38,20,0.56), rgba(14,20,22,0.78)); }
.plot-tile.locked { opacity: 0.76; border-style: dashed; border-color: rgba(216,184,120,0.28); }
.plot-tl { position: absolute; top: 5px; left: 7px; font-size: 10px; color: var(--muted); }
.plot-tr { position: absolute; top: 5px; right: 6px; font-size: 9.5px; padding: 1px 6px; border-radius: 999px; background: rgba(0,0,0,0.45); border: 1px solid currentColor; }
.plot-name { font-size: 12.5px; font-weight: 700; color: var(--text); text-align: center; }
.plot-bar { width: 82%; height: 4px; border-radius: 999px; background: rgba(255,255,255,0.1); overflow: hidden; }
.plot-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #58a898, #9ef0e0); }
.plot-tile.ready .plot-bar-fill { background: linear-gradient(90deg, #c69a49, #f9e4b4); }

/* 设施与器物可替换槽位卡片 */
.slot-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(245px, 1fr)); gap: 10px; }
.slot-card {
  border-radius: 12px; padding: 12px; background: rgba(10, 20, 24, 0.72);
  border: 1px solid rgba(216,184,120,0.24); display: flex; flex-direction: column; gap: 7px;
}
.slot-card.custom-equipped {
  border-color: rgba(114, 199, 184, 0.65);
  background: linear-gradient(155deg, rgba(16, 36, 40, 0.78), rgba(9, 18, 22, 0.84));
}
.slot-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
.slot-name { font-size: 13.5px; font-weight: 700; color: var(--gold-hi); }
.slot-tier { font-size: 10.5px; padding: 1px 7px; border-radius: 999px; background: rgba(216,184,120,0.16); border: 1px solid rgba(216,184,120,0.45); color: var(--gold-hi); }
.slot-pips { display: flex; gap: 3px; }
.slot-pip { flex: 1; height: 4px; border-radius: 2px; background: rgba(255,255,255,0.1); }
.slot-pip.on { background: linear-gradient(90deg, #6dc4b4, #f0d494); }
.slot-desc { font-size: 11.5px; color: var(--sub); line-height: 1.5; flex: 1; }
.slot-origin { font-size: 10.5px; color: var(--jade-hi); }

/* 配方卡（炼丹房突破丹方） */
.recipe-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 9px; }
.recipe-card {
  border-radius: 12px; padding: 11px 12px; cursor: pointer;
  background: rgba(10, 20, 24, 0.7); border: 1px solid rgba(216,184,120,0.22);
  display: flex; flex-direction: column; gap: 6px; transition: all 0.18s;
}
.recipe-card:hover, .recipe-card.active {
  border-color: var(--gold-hi); background: rgba(22, 38, 42, 0.86);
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
.btn-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.pill-btn {
  padding: 6px 13px; border-radius: 999px; border: 1px solid rgba(114,199,184,0.45);
  background: rgba(114,199,184,0.12); color: #def7f1; font-family: inherit; font-size: 12px;
  cursor: pointer; transition: all 0.18s;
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
  background: rgba(7, 14, 17, 0.76); border: 1px solid rgba(255,255,255,0.18);
  border-radius: 10px; color: var(--text); font-family: inherit; font-size: 12.5px; padding: 7px 11px; outline: none;
}
.g-input:focus, .g-select:focus, .g-textarea:focus { border-color: var(--gold); }
.g-textarea { width: 100%; min-height: 82px; resize: vertical; line-height: 1.6; }

.list-row {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 9px 12px; border-radius: 10px; background: rgba(10, 19, 23, 0.64);
  border: 1px solid rgba(255,255,255,0.09);
}
.portrait-box {
  width: 48px; height: 58px; border-radius: 9px; flex-shrink: 0; overflow: hidden;
  border: 1px solid rgba(216,184,120,0.54); background: rgba(7,13,16,0.85);
  display: flex; align-items: center; justify-content: center; color: var(--gold-hi); font-size: 16px; cursor: pointer;
}
.portrait-box img { width: 100%; height: 100%; object-fit: cover; object-position: center top; }

.entity-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.entity-card {
  border-radius: 12px; padding: 11px; background: rgba(11, 21, 25, 0.72);
  border: 1px solid rgba(255,255,255,0.1); display: flex; flex-direction: column; gap: 8px;
}
.entity-card.on { border-color: rgba(114,199,184,0.72); box-shadow: 0 0 16px rgba(114,199,184,0.16); }

.empty-box {
  padding: 18px; text-align: center; color: var(--muted); font-size: 12px;
  border: 1px dashed rgba(255,255,255,0.14); border-radius: 12px; line-height: 1.7;
}

/* 替换器物弹窗 */
.swap-modal {
  position: absolute; inset: 0; z-index: 35; display: none;
  align-items: center; justify-content: center; padding: 14px;
  background: rgba(4, 10, 13, 0.76); backdrop-filter: blur(12px);
}
.swap-modal.is-open { display: flex; }
.swap-box {
  width: 100%; max-width: 540px; max-height: 86%; overflow-y: auto;
  border-radius: 14px; padding: 16px;
  background: linear-gradient(155deg, var(--bg1), var(--bg0));
  border: 1px solid rgba(216,184,120,0.55);
  display: flex; flex-direction: column; gap: 10px;
}

@media (max-width: 720px) {
  .topbar { padding: 6px 10px; flex-wrap: wrap; }
  .stone-pill { order: 3; width: 100%; justify-content: space-around; font-size: 10.5px; }
  .l1-dual { grid-template-columns: 1fr; overflow-y: auto; }
  .l1-left { border-right: 0; border-bottom: 1px solid rgba(216,184,120,0.18); overflow-y: visible; }
  .l1-right { min-height: 320px; }
  .hero-stats { grid-template-columns: repeat(2, 1fr); }
  .split-2 { grid-template-columns: 1fr; }
  .plots-grid { gap: 7px; }
  .slot-grid, .recipe-grid, .entity-grid { grid-template-columns: 1fr; }
}
`;
}
