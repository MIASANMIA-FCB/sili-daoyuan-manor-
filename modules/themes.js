/** 玄玉洞天 · 单一 Shadow DOM 视觉体系。窗口布局在 hudStyles.js。 */
import { heroStyles } from './heroStyles.js';
import { workspaceStyles } from './workspaceStyles.js';

const baseStyles = `
:host{
  all:initial;color-scheme:dark;--bg0:#081d23;--bg1:#142e32;--card:#163137;--card-hi:#203f41;--text:#f3ebdd;--sub:#c1d2cb;--muted:#a1b7af;--jade:#91d8bc;--jade-hi:#c0ecdc;--gold:#ddb977;--gold-hi:#f1d7a5;--crimson:#f49686;--line:rgba(211,188,139,.32);
  --serif:"Noto Serif SC","Source Han Serif SC","Songti SC","STSong","SimSun",serif;--sans:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;
  font:14px/1.55 var(--sans);color:var(--text);text-align:start;letter-spacing:normal;font-variant-numeric:tabular-nums;
}
*,*::before,*::after{box-sizing:border-box}
:where(div,h1,h2,h3,h4,p,ul,ol,li,figure,dl,dd,dt,blockquote){margin:0;padding:0}
:where(button,input,textarea,select){font:inherit;color:inherit}
:where(button,select,summary){cursor:pointer} button{touch-action:manipulation} [hidden]{display:none!important}
:where(input,select,textarea){min-width:0;max-width:100%;accent-color:var(--jade)}
:where(button,[role="button"],select,textarea,summary,input):focus-visible{outline:2px solid var(--jade-hi);outline-offset:2px}
button:disabled,button[aria-disabled="true"]{opacity:.55;cursor:not-allowed}
:where(img,svg){vertical-align:middle}
:where(.pill-btn,.pb-btn,.t-btn,.hb-zoom-btn,.mat-pick-btn){display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:36px;padding:6px 12px;border:1px solid var(--line);border-radius:5px;background:#173639;color:var(--text);line-height:1.35;font-size:13px}
:where(.pill-btn,.pb-btn,.t-btn,.mat-pick-btn):hover:enabled{border-color:var(--jade)}
:where(.pill-btn,.pb-btn,.t-btn).gold{background:linear-gradient(145deg,#ecd6a8,#c9aa70);border-color:#c3a678;color:#2c261a;font-weight:650}
:where(.pill-btn,.pb-btn,.t-btn).danger{color:#ffc5b9;border-color:#815d52;background:#392e2d}
:where(.t-btn,.pill-btn).sq{min-width:38px;padding:4px}
:where(.g-select,.g-input,.g-textarea){border:1px solid var(--line);background:#0c2226;color:var(--text);padding:8px 10px;border-radius:5px}
:where(.g-select option){background:#122b2f;color:var(--text)}
:where(.glass-box){min-width:0;border:1px solid var(--line);border-radius:7px;background:linear-gradient(135deg,#19373b,#11292e);padding:14px}
:where(.slot-head,.btn-row,.list-row){display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
:where(.slot-name,.sec-title){font-family:var(--serif);font-size:16px;font-weight:650;color:var(--gold-hi)}
:where(.sec-sub){color:var(--sub);font-size:13px;line-height:1.6;overflow-wrap:anywhere}
:where(.btn-row){justify-content:flex-start}
:where(.empty-box){padding:16px;color:var(--muted);border:1px dashed var(--line);border-radius:5px}
:where(.hc-tag,.res-pill,.gf-grade-tag){font-size:12px;color:var(--sub)}
:where(.gauge-track){height:4px;background:#31494b;overflow:hidden;border-radius:2px}
:where(.gauge-fill){height:100%;background:var(--jade)}.gauge-fill.gold{background:var(--gold)}
@container panel (max-width:680px){:where(.pill-btn,.pb-btn,.t-btn,.hb-zoom-btn,.mat-pick-btn,.g-select){min-height:44px}}
`;
export function buildShadowStyles(){
  return baseStyles + heroStyles + workspaceStyles;
}
