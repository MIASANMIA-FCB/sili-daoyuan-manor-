/** 玄玉洞天 · 窗口、洞府图卷、导航与浮层。按面板自身宽度响应，可在桌面拖窄。 */
export const hudStyles = String.raw`
.xy-orb,.panel-window { position:fixed; font-family:var(--sans); line-height:1.45; color:var(--text); }
.xy-orb { z-index:2147483500; display:flex; align-items:center;justify-content:center; width:48px;height:48px;padding:3px;border:1px solid #d6b879;border-radius:100%;background:#123637;box-shadow:0 3px 12px #00120eb0,inset 0 0 0 2px #33605c;touch-action:none;user-select:none;cursor:grab;transition:transform .16s ease; }
.xy-orb:active { cursor:grabbing;transform:scale(.97) }
.xy-orb img {width:100%;height:100%;border-radius:50%;object-fit:cover;pointer-events:none }
.xy-orb-count {position:absolute;top:-5px;right:-5px;display:none;align-items:center;justify-content:center;min-width:19px;height:19px;padding:0 4px;border:1px solid #172b26;border-radius:18px;background:#efd393;color:#32271a;font:700 11px/1 var(--sans)}
.panel-window {z-index:2147483640;container:panel / inline-size;display:flex; flex-direction:column;isolation:isolate;overflow:hidden;border:1px solid #847550;border-radius:12px;background:linear-gradient(150deg,#102d31,#081d23 72%);box-shadow:0 22px 70px #010d12ab,0 0 0 2px #0d282866;opacity:0;visibility:hidden;pointer-events:none;transform:translateY(7px) scale(.987);transition:opacity .2s,transform .2s,visibility .2s; }
.panel-window.is-open {opacity:1;visibility:visible;pointer-events:auto;transform:none}
.panel-window button {font-family:inherit;cursor:pointer}
.panel-window button:disabled {cursor:not-allowed}
.panel-window :focus-visible,.xy-orb:focus-visible {outline:2px solid #f3d389;outline-offset:-3px}
.panel-window [hidden] {display:none!important}
.xy-topbar {display:grid;grid-template-columns:minmax(115px,1fr) auto auto;gap:14px;align-items:center;flex:none;padding:9px 17px 9px 19px;background:linear-gradient(100deg,#183a3d,#0c2227 82%);border-bottom:1px solid #b6985d70;touch-action:none;user-select:none;cursor:move}
.xy-brand {display:flex;align-items:center;gap:12px;min-width:0}
.xy-brand>.xy-sigil {width:34px;height:36px;padding:2px;color:var(--gold)}
.xy-brand div {display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 12px}
.xy-brand b {font:600 clamp(20px,2.35cqw,29px)/1.25 var(--serif);letter-spacing:.12em;white-space:nowrap}
.xy-brand small {font-size:11px;letter-spacing:.12em;color:#bdc7b8}
.xy-tools {display:flex;align-items:center;gap:6px}
.xy-tools button,.xy-back,.xy-nav-btn,.xy-subtabs button {border:0;color:var(--sub);background:transparent;white-space:nowrap}
.xy-tools button {min-height:40px;min-width:40px;font-size:12px;display:inline-flex;align-items:center;justify-content:center;gap:7px}
.xy-sync span:first-child {font:21px/1 var(--sans);color:var(--gold-hi)}
.xy-tools .xy-close {font:27px/1 var(--sans);font-weight:300;}
.xy-wallet {display:flex;justify-content:center;gap:16px;align-items:center;min-width:0;flex-wrap:wrap;row-gap:2px}
.xy-stone {display:inline-flex;align-items:center;gap:7px;color:var(--sub);font-size:12px;line-height:1.3;white-space:nowrap}
.xy-stone b {font:600 13px/1 var(--sans);color:var(--text);font-variant-numeric:tabular-nums}
.xy-stone i {width:7px;height:11px;background:linear-gradient(120deg,#f4e7f8 10%,#b39ac6 45%,#775788 46%,#ceb5e2);transform:rotate(18deg);clip-path:polygon(30% 0,75% 9%,100% 40%,66% 100%,14% 85%,0 43%)}
.xy-stone.tone-1 i {background:linear-gradient(120deg,#fff3c1,#b99c6b 46%,#8e6f43 48%,#e6c689)}
.xy-stone.tone-2 i {background:linear-gradient(120deg,#d2f8e6,#63b79a 46%,#437e68 48%,#98ddbb)}
.stage {position:relative;flex:1 1 0;min-height:0;overflow:hidden}
.resize-handle {position:absolute;bottom:0;right:0;width:15px;height:15px;z-index:7;cursor:nwse-resize;touch-action:none;background:repeating-linear-gradient(135deg,transparent 0 5px,#bea16a8c 6px 7px);clip-path:polygon(100% 0,100% 100%,0 100%)}
.xy-home,.xy-l2 {position:absolute;inset:0;min-width:0;min-height:0}
.xy-home {overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.xy-home.is-receded {visibility:hidden;pointer-events:none}
.xy-atlas {display:grid;gap:clamp(9px,1cqw,16px);padding:clamp(12px,1.6cqw,23px);min-height:100%;height:100%;grid-template-columns:1fr 1fr .98fr;grid-template-rows:minmax(130px,1.25fr) repeat(2,minmax(106px,1fr));grid-template-areas:"field field master" "alchemy forge master" "pets gift master"}
.xy-field {grid-area:field}.xy-alchemy{grid-area:alchemy}.xy-forge{grid-area:forge}.xy-pets{grid-area:pets}.xy-gift{grid-area:gift}.xy-master{grid-area:master}
.xy-art-card {display:block;text-align:left;isolation:isolate;overflow:hidden;position:relative;min-width:0;min-height:0;background:#123436;border:1px solid #a38b5caa;border-radius:5px;padding:0;color:var(--text);box-shadow:inset 0 0 0 1px #082426}
.xy-art-card:after {content:"";position:absolute;inset:5px;pointer-events:none;z-index:2;background:linear-gradient(var(--gold),var(--gold)) left top / 14px 1px,linear-gradient(var(--gold),var(--gold)) left top / 1px 14px,linear-gradient(var(--gold),var(--gold)) right bottom / 14px 1px,linear-gradient(var(--gold),var(--gold)) right bottom / 1px 14px;background-repeat:no-repeat;opacity:.68}
.xy-art,.xy-avatar,.hall-card-scrim {position:absolute;display:block;inset:0;width:100%;height:100%}
.xy-art,.xy-avatar {object-fit:cover;pointer-events:none;transition:transform .26s ease;object-position:center}
.xy-field .xy-art{object-position:65% 54%}.xy-forge .xy-art{object-position:57% 50%}.xy-alchemy .xy-art{object-position:57% 55%}
.xy-avatar {object-position:center 20%;background:none}
.hall-card-scrim {background:linear-gradient(0deg,#03191deb 0%,#041619a3 19%,transparent 65%),linear-gradient(110deg,#0b22264d,transparent 46%);pointer-events:none}
.xy-master .hall-card-scrim {background:linear-gradient(0deg,#03181af7,#04191cc9 13%,transparent 54%)}
.xy-card-text {position:absolute;left:clamp(12px,1.8cqw,26px);right:35px;bottom:clamp(10px,1.65cqw,27px);display:flex;flex-direction:column;align-items:flex-start;gap:4px;line-height:1.3;text-shadow:0 1px 4px #001014}
.xy-card-text b {font:600 clamp(19px,2.45cqw,34px)/1.25 var(--serif);letter-spacing:.12em;overflow-wrap:anywhere}
.xy-field .xy-card-text b,.xy-master .xy-card-text b {font-size:clamp(27px,3.4cqw,48px)}
.xy-card-text small {font:400 13px/1.4 var(--sans);color:#e5ebdc;letter-spacing:.035em}
.xy-master .xy-card-text {bottom:clamp(25px,4cqw,52px);gap:8px}
.xy-visit {display:block;color:#e8d8ad;border-top:1px solid #ddc49087;margin-top:10px;padding:9px 5px 0 0;font:600 14px/1.3 var(--serif)}
.xy-hall-sign,.xy-index,.xy-enter {position:absolute;display:grid;place-items:center;pointer-events:none}
.xy-hall-sign {top:12px;left:13px;filter:drop-shadow(0 1px 2px #001314);height:25px;width:25px;background:#0820279e;border:1px solid #c7aa707a;border-radius:3px}
.xy-hall-sign img {width:20px;height:20px}
.xy-index {right:15px;top:11px;color:#fff3cb;font:italic 14px/1.3 Georgia,serif;text-shadow:0 1px 4px #000}
.xy-enter {right:16px;bottom:13px;color:#efdb9e;font-size:18px}
.xy-overline,.xy-kicker {font:600 11px/1.4 var(--sans);color:#ecdcad;letter-spacing:.16em}
.xy-ritual {display:grid;grid-template-columns:minmax(0,1.12fr) minmax(285px,.88fr);height:100%;min-height:0;background:#0c272c}
.xy-ritual-art {position:relative;isolation:isolate;overflow:hidden;min-height:0}
.xy-ritual-art>img {display:block;width:100%;height:100%;object-fit:cover;object-position:center 50%}
.xy-ritual-art:after {content:"";position:absolute;inset:0;background:linear-gradient(180deg,#031c228c,transparent 39%,transparent 75%,#0c272c8a),linear-gradient(270deg,#0c272c70,transparent 26%);pointer-events:none}
.xy-ritual-title {position:absolute;z-index:1;inset:4% auto auto 7%;text-shadow:0 2px 9px #1b2626}
.xy-ritual-title h1 {padding:0;margin:4px 0 0;color:#fff0cc;font:600 clamp(39px,5.7cqw,78px)/1.22 var(--serif);letter-spacing:.11em}
.xy-vermilion {position:absolute;left:100%;bottom:12%;border:1px solid #f2aa87;background:#993e33d6;color:#ffecce;border-radius:2px;writing-mode:vertical-rl;padding:2px 1px;letter-spacing:.12em;font:11px/1 var(--serif)}
.xy-ritual-offer {display:flex;min-width:0;flex-direction:column;justify-content:safe center;align-items:stretch;overflow:auto;padding:clamp(20px,3.65cqw,58px);color:var(--text);background:radial-gradient(ellipse at 60% 16%,#28474777,transparent 65%)}
.xy-kicker {color:var(--gold);margin-bottom:12px}
.xy-ritual-offer h2 {margin:0;color:#f5edd9;font:600 clamp(23px,3.15cqw,43px)/1.3 var(--serif);letter-spacing:.04em}
.xy-lede {margin:9px 0 clamp(14px,2.6cqw,35px);font:400 clamp(15px,1.65cqw,22px)/1.55 var(--serif);color:#bdcec0}
.xy-ritual-offer details {flex:none;border-block:1px solid #d4b47457;font-size:13px}
.xy-ritual-offer summary {display:flex;gap:8px;justify-content:space-between;align-items:center;cursor:pointer;min-height:48px;list-style:none;color:#e8dfc9}
.xy-ritual-offer summary::-webkit-details-marker{display:none}
.xy-ritual-offer details[open] summary span{transform:rotate(180deg)}
.xy-ritual-offer dl {margin:0 0 16px;display:grid;gap:12px}
.xy-ritual-offer dt {font-weight:600;color:var(--gold-hi)}
.xy-ritual-offer dd {font-size:13px;line-height:1.65;margin:3px 0 0;color:var(--sub)}
.xy-account {display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;margin:18px 0 12px;font:12px/1.5 var(--sans);color:var(--sub)}
.xy-account strong {color:var(--gold-hi);font-weight:500}
.xy-ritual-btn {border:1px solid #f6e3aa;border-radius:4px;box-shadow:inset 0 0 0 3px #95784d80;background:linear-gradient(110deg,#e3c98f,#f5e4b5 48%,#c9ad73);color:#302e20;min-height:50px;padding:10px;font:700 clamp(15px,1.72cqw,22px)/1.25 var(--serif)!important;letter-spacing:.04em}
.xy-ritual-btn span {margin-left:6px}.xy-ritual-offer details[open] summary {color:var(--gold-hi)}.xy-ritual-btn:disabled {color:#aab4a8;background:#304444;border-color:#5b6b5e;box-shadow:none}
.xy-footnote {margin:10px 0 0;text-align:center;color:var(--sub);font-size:12px}
.pending-bar {display:none;flex:none;max-height:44%;min-height:0;flex-direction:column;background:linear-gradient(110deg,#293b34,#132c2d);border-bottom:1px solid #8a775a80}
.pending-bar.is-visible {display:flex}
.xy-ledger-head {width:100%;display:flex;flex:none;align-items:center;gap:10px;text-align:left;padding:6px 17px;min-height:44px;color:var(--text);background:transparent;border:none}
.xy-ledger-seal {font:600 14px var(--serif);width:23px;height:23px;display:grid;place-items:center;border:1px solid #b69c67;transform:rotate(-3deg);color:#ead2a0;border-radius:3px}
.xy-ledger-head span:nth-child(2) {display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 10px;min-width:0}
.xy-ledger-head b {font-size:13px;color:#eadbb7}
.xy-ledger-head small {font-size:12px;color:var(--sub)}
.xy-ledger-more {margin-left:auto;color:var(--gold-hi);white-space:nowrap;font-size:12px}
.xy-ledger-more i {font:16px/1 var(--sans)}
.xy-ledger-drawer {padding:2px 17px 10px;overflow:auto;overscroll-behavior:contain;border-top:1px solid #8c7c5544;background:#0d2528}
.xy-ledger-drawer ol {list-style:none;counter-reset:op;margin:0;padding:0}
.xy-ledger-drawer li {counter-increment:op;display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #ab98622e;font-size:13px}
.xy-ledger-drawer li:before {content:counter(op,decimal-leading-zero);font:italic 14px Georgia,serif;color:var(--gold)}
.xy-ledger-drawer li span {margin-right:auto;overflow-wrap:anywhere}
.xy-auto {font-size:12px;color:var(--sub);margin:8px 0}
.xy-auto b {color:var(--jade-hi);font-weight:500}
.xy-ledger-actions {display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;margin-top:6px}
.xy-l2 {visibility:hidden;display:flex;flex-direction:column;background:var(--bg0);pointer-events:none}
.xy-l2.is-open {visibility:visible;pointer-events:auto}
.xy-l2-bar,.xy-nav,.xy-subtabs {display:flex;min-width:0;flex:none;align-items:center}
.xy-l2-bar {gap:10px;background:#0c272c;padding:0 15px;border-bottom:1px solid #957e5054}
.xy-back {font:500 14px var(--sans)!important;color:var(--gold-hi);min-height:44px;padding:0 10px 0 0;border-right:1px solid #b99f6a55}
.xy-nav {gap:4px;flex:1 1 0;overflow:auto;overscroll-behavior-x:contain;scrollbar-width:thin;scrollbar-color:#6f806c #0b2528}
.xy-nav-btn {min-height:45px;padding:0 clamp(7px,.95cqw,16px);position:relative;color:var(--sub);font-size:13px}
.xy-nav-btn[aria-current="page"] {color:var(--gold-hi)}
.xy-nav-btn[aria-current="page"]:after {content:"";position:absolute;bottom:0;left:8px;right:8px;height:2px;background:var(--gold)}
.xy-subtabs {padding:5px 16px;gap:6px}
.xy-subtabs button {padding:6px 12px;min-height:34px;border:1px solid transparent;border-radius:4px;font-size:12px}
.xy-subtabs button[aria-pressed="true"]{border-color:#ad94614d;background:#1c3838;color:var(--text)}
.l2-body {flex:1 1 0;min-width:0;min-height:0;display:block;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:clamp(10px,1.45cqw,20px);scrollbar-color:#638177 #11282b}
.swap-modal {position:absolute;inset:0;z-index:8;display:none;align-items:center;justify-content:center;padding:20px;background:#021418bb;}
.swap-modal.is-open {display:flex}
.swap-box,.lightbox-box {background:linear-gradient(155deg,#1a383a,#0b252b);border:1px solid #b49a67ac;border-radius:10px;box-shadow:0 12px 40px #010c11a6;max-height:100%;overflow:auto;color:var(--text)}
.swap-box {width:min(100%,640px);padding:clamp(12px,2cqw,24px)}
.modal-head,.lightbox-bar {display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.modal-head {margin-bottom:12px}
.swap-list {display:grid;gap:8px;margin-top:12px}
.swap-list .list-row {padding:12px;border:1px solid var(--line);border-radius:5px;background:#112a2e;overflow-wrap:anywhere}
.swap-list .list-row-main {flex:1 1 210px;min-width:0}
.swap-list .hc-tag.gold {color:var(--gold-hi)}
.lightbox-box {overflow:hidden;width:max-content;max-width:100%;max-height:100%;display:flex;flex-direction:column;min-height:0}
.lightbox-img {display:block;min-height:0;width:100%;height:auto;flex:1 1 auto;object-fit:contain}
.lightbox-bar {flex:none;align-items:center;padding:8px 12px}
@media(hover:hover) { .xy-art-card:hover .xy-art {transform:scale(1.025)} .xy-art-card:hover,.xy-ritual-btn:hover {border-color:#e8d39e} .xy-tools button:hover,.xy-nav-btn:hover,.xy-back:hover {color:var(--gold-hi)}}
@media(max-width:680px){.resize-handle {display:none}.xy-topbar{cursor:default}.panel-window {max-height:calc(100dvh - max(12px,env(safe-area-inset-top)) - env(safe-area-inset-bottom));}}
@container panel (max-width:760px){
 .xy-topbar {grid-template-columns:minmax(0,1fr) auto;gap:0 8px;padding:3px 11px 6px}
 .xy-brand {gap:7px}.xy-brand>.xy-sigil {width:28px;height:28px}
 .xy-brand b {font-size:21px}.xy-brand div{gap:3px 7px}
 .xy-wallet {grid-column:1 / -1;grid-row:2;justify-content:space-evenly;gap:8px;border-top:1px solid #9c80553b;padding-top:6px}
 .xy-tools {grid-column:2;grid-row:1}.xy-tools button{min-width:42px;min-height:43px}.xy-sync span:nth-child(2){display:none}
 .xy-atlas {grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-areas:"master master" "field field" "alchemy forge" "pets gift";grid-template-rows:minmax(91px,1.02fr) minmax(75px,.83fr) repeat(2,minmax(80px,1fr));gap:8px;padding:9px}
 .xy-card-text {left:13px;right:23px;bottom:11px;gap:3px}
 .xy-card-text b,.xy-field .xy-card-text b {font-size:clamp(18px,5.3cqw,26px)}
 .xy-card-text small {font-size:12px}
 .xy-master .xy-card-text {top:0;bottom:0;right:44%;justify-content:center;gap:3px}
 .xy-master .xy-card-text b {font-size:clamp(21px,6cqw,29px);line-height:1.08;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
 .xy-master .xy-card-text .xy-overline {display:none}
 .xy-master .hall-card-scrim {background:linear-gradient(90deg,#051d21ea,#071f2399 32%,transparent 70%)}
 .xy-master .xy-avatar {left:auto;width:64%;object-position:center 23%;mask-image:linear-gradient(90deg,transparent,#000 19%)}
 .xy-visit {margin-top:2px;padding-top:4px;font-size:12px}
 .xy-hall-sign {top:8px;left:9px;width:22px;height:22px}.xy-hall-sign img{width:17px;height:17px}
 .xy-index {top:7px;right:9px;font-size:11px}.xy-enter {right:9px;bottom:11px;font-size:14px}
 .xy-ritual {display:flex;flex-direction:column;height:auto;min-height:100%}
 .xy-ritual-art {flex:1 0 auto;min-height:155px;height:clamp(155px,36dvh,440px)}
 .xy-ritual-art>img {position:absolute;inset:0;object-position:50% 48%}
 .xy-ritual-art:after {background:linear-gradient(180deg,#06202684,transparent 42%,transparent 68%,#0c272c)}
 .xy-ritual-title {top:4%;left:7%}.xy-ritual-title h1{font-size:clamp(36px,10cqw,60px)}.xy-ritual-title .xy-overline {font-size:10px}
 .xy-ritual-offer {flex:none;overflow:visible;padding:10px clamp(16px,6cqw,37px) max(15px,env(safe-area-inset-bottom));text-align:center;background:transparent}
 .xy-ritual-offer h2 {font-size:clamp(22px,6cqw,28px)}.xy-kicker{display:none}
 .xy-lede {margin:5px 0 12px;font-size:16px}.xy-ritual-offer summary {min-height:44px;justify-content:center}.xy-ritual-offer dl {text-align:left}
 .xy-ritual-btn {min-height:46px;font-size:16px!important}.xy-account{font-size:11px;margin:13px 0 9px}
 .xy-l2-bar {gap:3px;padding:0 9px}.xy-back {padding-right:7px}.xy-nav-btn{padding:0 9px;min-height:44px;font-size:13px}
 .xy-subtabs {padding:0 9px}.xy-subtabs button {min-height:44px;border-radius:0;border-width:0 0 1px}
 .xy-ledger-head {padding:4px 10px;gap:8px}.xy-ledger-head span:nth-child(2){gap:0 5px}.xy-ledger-head small{font-size:11px}
 .xy-ledger-drawer {padding:0 10px 8px}.xy-ledger-drawer button{min-height:44px}
 .swap-modal {padding:8px 0 0;align-items:flex-end}
 .swap-box,.lightbox-box {border-radius:12px 12px 0 0;width:100%;max-height:100%;padding-bottom:max(10px,env(safe-area-inset-bottom))}
 .lightbox-box {padding-bottom:0}.lightbox-bar {padding-bottom:max(10px,env(safe-area-inset-bottom))}
}
@container panel (max-width:360px){
 .xy-field .xy-hall-sign {left:auto;right:9px}
 .xy-field .xy-index {display:none}
 .xy-field .xy-card-text {bottom:8px}
 .xy-card-text small {font-size:11.5px}
}
@container panel (min-width:761px) and (max-width:920px){
 .xy-brand small {display:none}.xy-topbar {gap:6px;padding-inline:12px}.xy-wallet {gap:12px}
}
@media(prefers-reduced-motion:reduce){.xy-orb,.panel-window,.xy-art,.xy-avatar{transition:none!important;animation:none!important}}
`;

