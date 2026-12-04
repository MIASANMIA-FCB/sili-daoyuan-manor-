// 仅在 ShadowRoot 内注入。工作台按本身宽度排版，以兼容可缩放的桌面窗口。
const bookStyles = `
.mw-book,
.mw-dialog {
  --mw-line: rgba(202, 183, 133, 0.29);
  --mw-edge: rgba(129, 167, 157, 0.24);
  --mw-ink: #0b2227;
  --mw-panel: #142d31;
  --mw-paper: #eee3cb;
  --mw-muted: #b3c7c0;
  --mw-gold: #e1c28d;
  --mw-jade: #a4dcc3;
  --mw-text: #f1ede1;
  --mw-danger: #f3b8a6;
  --mw-title: var(--serif, "Songti SC", "Noto Serif CJK SC", "SimSun", serif);
  color: var(--mw-text);
  text-align: left;
  line-height: 1.55;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  box-sizing: border-box;
}
.mw-book *,
.mw-dialog * {
  box-sizing: border-box;
}
.mw-book {
  display: grid;
  gap: 14px;
  container: mw / inline-size;
  min-width: 0;
}
.mw-book :is(h2, h3, h4, p, dl, dd, ul),
.mw-dialog :is(h3, h4, p) {
  margin: 0;
}
.mw-book :is(h2, h3, h4),
.mw-dialog :is(h3, h4) {
  font-family: var(--mw-title);
  font-weight: 650;
  line-height: 1.25;
  color: var(--mw-text);
  letter-spacing: 0.045em;
}
.mw-book h2 {
  font-size: clamp(25px, 3.4vw, 40px);
}
.mw-book h3,
.mw-dialog h3 {
  font-size: 21px;
}
.mw-book h4,
.mw-dialog h4 {
  font-size: 17px;
}
.mw-book :is(button, textarea, input, select),
.mw-dialog :is(button, textarea, input, select) {
  font: inherit;
}
.mw-book button,
.mw-dialog button {
  cursor: pointer;
}
.mw-book :is(button, input, select, textarea):focus-visible,
.mw-dialog :is(button, input, select, textarea):focus-visible {
  outline: 2px solid #b2e8d0;
  outline-offset: 2px;
  z-index: 1;
}
.mw-book p,
.mw-dialog p {
  color: var(--mw-muted);
  overflow-wrap: anywhere;
}
.mw-book :is(small, dt),
.mw-dialog small {
  font-size: 12px;
  color: var(--mw-muted);
}
.mw-book button,
.mw-book strong,
.mw-dialog button,
.mw-dialog strong {
  overflow-wrap: anywhere;
}
.mw-kicker {
  font-size: 11px;
  line-height: 1.4;
  letter-spacing: 0.12em;
  color: var(--mw-gold);
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-family: var(--mw-title);
  flex-wrap: wrap;
}
.mw-kicker i {
  display: inline-block;
  width: 28px;
  height: 1px;
  background: var(--mw-gold);
  opacity: 0.6;
}
.mw-kicker img {
  width: 24px;
  height: 24px;
  object-fit: contain;
}
.mw-mast,
.mw-panorama {
  position: relative;
  overflow: hidden;
  isolation: isolate;
  background: #173638;
}
.mw-mast {
  border: 1px solid var(--mw-line);
  border-radius: 4px;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  min-height: 187px;
}
.mw-mast-art,
.mw-panorama-art {
  width: 100%;
  height: 100%;
  position: absolute;
  inset: 0;
  object-fit: cover;
  z-index: -2;
  pointer-events: none;
}
.mw-mast-art {
  object-position: 50% 46%;
}
.mw-mast:before,
.mw-panorama:before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    linear-gradient(90deg, rgba(5, 21, 26, 0.84), rgba(7, 26, 30, 0.37) 52%, rgba(5, 17, 21, 0.07)),
    linear-gradient(0deg, rgba(4, 17, 20, 0.76), transparent 77%);
  pointer-events: none;
}
.mw-mast:after,
.mw-panorama:after {
  content: "";
  position: absolute;
  inset: 6px;
  border: 1px solid rgba(229, 201, 145, 0.7);
  clip-path: polygon(
    0 0,
    18px 0,
    18px 1px,
    1px 1px,
    1px 18px,
    0 18px,
    0 0,
    100% 0,
    100% 18px,
    calc(100% - 1px) 18px,
    calc(100% - 1px) 1px,
    calc(100% - 18px) 1px,
    calc(100% - 18px) 0
  );
  pointer-events: none;
}
.mw-mast-copy {
  padding: 20px clamp(16px, 4%, 32px) 15px;
  max-width: 80%;
}
.mw-mast-copy h2,
.mw-estate-title h2 {
  color: #fbf0d8;
  margin: 7px 0 4px;
  text-shadow: 0 2px 6px #06181d;
}
.mw-mast-copy p,
.mw-estate-title p {
  font-size: 13px;
  color: #ebe6d4;
  text-shadow: 0 1px 4px #04191b;
}
.mw-mast-copy p span {
  color: var(--mw-gold);
  padding: 0 0.25em;
}
.mw-facts {
  display: flex;
  flex-wrap: wrap;
  position: relative;
  gap: 8px 24px;
  align-items: baseline;
  padding: 9px clamp(16px, 4%, 32px);
  border-top: 1px solid rgba(198, 178, 124, 0.32);
  background: rgba(6, 25, 28, 0.77);
}
.mw-facts > div {
  display: flex;
  align-items: baseline;
  gap: 7px;
}
.mw-facts dd {
  color: #f2d598;
  font-weight: 600;
}
.mw-panel,
.mw-skill-ledger {
  min-width: 0;
  background: linear-gradient(135deg, rgba(25, 53, 55, 0.98), rgba(13, 34, 39, 0.98));
  border: 1px solid var(--mw-edge);
  border-radius: 4px;
}
.mw-panel-body {
  padding: clamp(14px, 3%, 25px);
}
.mw-heading {
  display: flex;
  gap: 12px;
  align-items: center;
  margin: 0 0 17px;
}
.mw-ordinal {
  font: 500 17px/1 var(--mw-title);
  color: var(--mw-gold);
  border: 1px solid var(--mw-line);
  width: 32px;
  height: 38px;
  display: grid;
  place-items: center;
  flex: none;
  position: relative;
  background: rgba(208, 179, 125, 0.04);
}
.mw-ordinal:before,
.mw-ordinal:after {
  content: "";
  position: absolute;
  left: 4px;
  right: 4px;
  height: 1px;
  background: var(--mw-line);
}
.mw-ordinal:before {
  top: 3px;
}
.mw-ordinal:after {
  bottom: 3px;
}
.mw-heading p {
  font-size: 12px;
  margin-top: 4px;
}
.mw-between,
.mw-slot-title,
.mw-gauge-label,
.mw-actions,
.mw-craft-foot {
  display: flex;
  gap: 9px;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}
.mw-between > .mw-heading {
  margin: 0;
}
.mw-between:has(> .mw-heading) {
  margin-bottom: 17px;
}
.mw-actions {
  justify-content: flex-start;
}
.mw-book .mw-action,
.mw-dialog .mw-action,
.mw-zoom,
.mw-dialog .mw-close,
.mw-moods button {
  border: 1px solid var(--mw-line);
  border-radius: 3px;
  padding: 8px 14px;
  min-height: 44px;
  color: var(--mw-text);
  background: #1d393c;
  line-height: 1.35;
  font-size: 13px;
  font-weight: 550;
  letter-spacing: 0.025em;
  white-space: normal;
}
.mw-book .mw-action-gold,
.mw-dialog .mw-action-gold {
  background: linear-gradient(150deg, #f0d9a6, #cfac6f);
  color: #2b261d;
  border-color: #e9ca91;
}
.mw-book .mw-action-warn,
.mw-dialog .mw-action-warn {
  color: var(--mw-danger);
  border-color: #865d53;
}
.mw-book button:disabled,
.mw-dialog button:disabled {
  background: #26393a;
  color: #a7b4ae;
  border-color: #475b59;
  cursor: not-allowed;
}
@media (hover: hover) {
  .mw-book
    :is(.mw-action, .mw-plot, .mw-recipe, .mw-pick, .mw-guest button, .mw-moods button):not(:disabled):hover,
  .mw-dialog button:not(:disabled):hover {
    border-color: #e4c586;
    box-shadow: inset 0 0 0 1px rgba(203, 179, 125, 0.16);
  }
}
.mw-affinity {
  display: flex;
  gap: 8px 20px;
  flex-wrap: wrap;
  margin-top: 13px;
  padding-top: 9px;
  border-top: 1px solid var(--mw-edge);
  font-size: 12px;
  color: var(--mw-jade);
}
.mw-empty {
  padding: 20px;
  max-width: 100%;
  background: rgba(5, 23, 26, 0.52);
  border: 1px dashed var(--mw-edge);
  border-radius: 3px;
  font-size: 13px;
  text-align: center;
}
.mw-unit {
  display: inline-block;
  white-space: nowrap;
}
.mw-meter {
  height: 4px;
  overflow: hidden;
  background: #33494a;
  border-radius: 2px;
}
.mw-meter i {
  display: block;
  height: 100%;
  background: #8bceb3;
  border-radius: 2px;
}
.mw-meter.mw-gilt i {
  background: #d6b779;
}
.mw-plot-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.mw-plot {
  display: grid;
  justify-items: center;
  align-content: start;
  grid-template-rows: auto 1fr auto auto auto;
  min-width: 0;
  min-height: 148px;
  position: relative;
  isolation: isolate;
  padding: 10px;
  gap: 5px;
  border: 1px solid #426158;
  background: radial-gradient(ellipse at 50% 36%, rgba(48, 107, 77, 0.38), transparent 71%), #152e2c;
  border-radius: 4px;
  color: var(--mw-text);
  text-align: center;
}
.mw-plot.is-locked,
.mw-plot.is-next {
  background: linear-gradient(160deg, #1c302e, #132325);
  border-color: #3b504b;
}
.mw-plot.is-locked .mw-plot-name {
  color: #b2c1ba;
}
.mw-plot.is-next {
  border-color: #817553;
}
.mw-plot.is-ready {
  border-color: #ab915b;
  background: radial-gradient(ellipse at 50% 42%, rgba(145, 117, 50, 0.3), transparent 75%), #21372c;
}
.mw-plot-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 3px;
  width: 100%;
  flex-wrap: wrap;
}
.mw-plot-top strong {
  font: 550 14px var(--mw-title);
  color: var(--mw-text);
}
.mw-plot-top small {
  font-size: 11px;
}
.mw-plot-art {
  display: grid;
  place-content: center;
  align-self: center;
  min-height: 46px;
}
.mw-symbol {
  width: 36px;
  height: 36px;
  color: #9abfa9;
}
.is-locked .mw-symbol {
  color: #738e80;
}
.mw-plot.is-ready .mw-plot-status,
.mw-plot.is-next .mw-plot-status {
  color: var(--mw-gold);
}
.mw-plot-status {
  font-size: 12px;
  line-height: 1.3;
  color: var(--mw-muted);
  align-self: end;
}
.mw-plot-name {
  font: 600 15px/1.35 var(--mw-title);
}
.mw-plot .mw-meter {
  width: min(80%, 150px);
}
.mw-book .herb-art-wrap,
.mw-dialog .herb-art-wrap {
  flex: none;
  display: inline-flex;
  overflow: hidden;
  border-radius: 50%;
  border: 1px solid var(--mw-line);
  background: #20382e;
}
.mw-book .herb-art-img,
.mw-dialog .herb-art-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.mw-panorama {
  min-height: 180px;
  aspect-ratio: 3.1/1;
  display: flex;
  align-items: flex-end;
  border-radius: 3px 3px 0 0;
}
.mw-estate-title {
  padding: 18px clamp(16px, 4%, 32px);
  max-width: 92%;
}
.mw-estate .mw-zoom {
  position: absolute;
  right: 10px;
  top: 10px;
  color: #f7efd9;
  background: rgba(7, 25, 28, 0.92);
  border-color: #b39b70;
  min-height: 44px;
}
.mw-ascend {
  display: flex;
  align-items: center;
  gap: 14px;
  justify-content: space-between;
  flex-wrap: wrap;
}
.mw-ascend h3 {
  margin: 4px 0;
}
.mw-ascend p {
  font-size: 13px;
}
.mw-source-list {
  display: grid;
  gap: 6px;
  border-top: 1px solid var(--mw-edge);
  padding-top: 11px;
  margin-top: 12px;
}
.mw-source-list p {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 12px;
  font-size: 12px;
}
.mw-source-list b,
.mw-origin,
.mw-skill-ledger > p b {
  color: var(--mw-jade);
  font-weight: 550;
}
.mw-gauges {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(140px, 100%), 1fr));
  gap: 12px;
  padding-top: 12px;
}
.mw-gauge-label {
  font-size: 12px;
  margin-bottom: 4px;
}
.mw-gauge-label strong {
  color: var(--mw-gold);
}
.mw-slots,
.mw-objects,
.mw-pets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(235px, 100%), 1fr));
  gap: 10px;
}
.mw-slot,
.mw-pet,
.mw-object,
.mw-tools > div {
  padding: 14px;
  border: 1px solid var(--mw-edge);
  border-radius: 3px;
  background: rgba(6, 23, 26, 0.48);
  min-width: 0;
}
.mw-slot {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.mw-slot-set {
  border-color: #577c6c;
  box-shadow: inset 2px 0 #7cb998;
}
.mw-slot-title {
  align-items: baseline;
  margin-top: 9px;
}
.mw-slot-title b {
  font-size: 13px;
  color: var(--mw-gold);
  font-weight: 550;
}
.mw-slot p,
.mw-object p {
  font-size: 13px;
}
.mw-origin {
  font-size: 12px;
}
.mw-pips {
  display: flex;
  gap: 7px;
  padding: 3px 1px;
}
.mw-pips i {
  height: 7px;
  width: 7px;
  border: 1px solid #6c7664;
  transform: rotate(45deg);
}
.mw-pips .on {
  background: var(--mw-gold);
  border-color: var(--mw-gold);
}
.mw-slot footer {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: auto;
  padding-top: 4px;
}
`;
const atelierStyles = `
.mw-skill-ledger {
  padding: 12px clamp(16px, 3%, 23px);
  border-top: 2px solid rgba(206, 172, 113, 0.58);
}
.mw-skill-ledger > .mw-between strong {
  font: 600 16px var(--mw-title);
  color: var(--mw-gold);
}
.mw-skill-ledger > .mw-between span {
  font-size: 12px;
  color: var(--mw-muted);
}
.mw-skill-ledger > .mw-between i {
  padding: 0 4px;
  font-style: normal;
}
.mw-skill-ledger > .mw-meter {
  margin: 8px 0;
}
.mw-skill-ledger > p {
  font-size: 12px;
}
.mw-skill-ledger > p strong {
  color: var(--mw-gold);
}
.mw-recipe-layout,
.mw-gift-layout {
  display: grid;
  grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
  gap: 14px;
  align-items: start;
}
.mw-recipes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.mw-recipe {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  flex-direction: column;
  text-align: left;
  line-height: 1.4;
  gap: 4px;
  min-width: 0;
  padding: 9px 11px;
  border: 1px solid var(--mw-edge);
  border-left: 2px solid #527266;
  border-radius: 2px;
  background: #143033;
  color: var(--mw-text);
}
.mw-recipe[aria-pressed="true"] {
  border-color: #9f8c63;
  border-left: 3px solid #d8bc83;
  background: linear-gradient(110deg, rgba(187, 169, 112, 0.16), rgba(122, 154, 132, 0.05));
}
.mw-recipe small {
  color: var(--mw-gold);
  font-size: 11px;
}
.mw-recipe strong {
  font: 600 16px var(--mw-title);
}
.mw-recipe span {
  color: var(--mw-muted);
  font-size: 11px;
}
.mw-prescription {
  border: 1px solid #8b7d5c;
  border-radius: 3px;
  background: linear-gradient(130deg, #2b3e36, #163235 72%);
  padding: 16px;
  position: relative;
  width: 100%;
  min-width: 0;
}
.mw-prescription h3 {
  margin: 8px 0 4px;
  font-size: 24px;
}
.mw-prescription > b {
  font-size: 12px;
  color: var(--mw-gold);
}
.mw-prescription p {
  font-size: 13px;
  margin: 7px 0;
}
.mw-two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 12px 0;
  border-top: 1px solid var(--mw-line);
  border-bottom: 1px solid var(--mw-line);
  padding: 10px 0;
}
.mw-two h4 {
  font-size: 14px;
  color: var(--mw-gold);
}
.mw-two ul {
  list-style: none;
  margin: 4px 0 0;
  padding: 0;
}
.mw-two li {
  display: flex;
  align-items: baseline;
  gap: 5px;
  justify-content: space-between;
  font-size: 12px;
  flex-wrap: wrap;
  padding: 3px 0;
}
.mw-two li b {
  font-size: 11px;
  color: var(--mw-muted);
  font-weight: 500;
}
.mw-two li .mw-good {
  color: var(--mw-jade);
}
.mw-two li .mw-lack {
  color: var(--mw-danger);
}
.mw-craft-foot p {
  font-size: 12px;
}
.mw-tools {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr));
  gap: 9px;
}
.mw-tools > div {
  display: grid;
  gap: 3px;
}
.mw-tools small {
  color: var(--mw-gold);
}
.mw-tools p {
  font-size: 12px;
}
.mw-craft-form,
.mw-input {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.mw-craft-form {
  gap: 14px;
}
.mw-input span {
  font-size: 12px;
  color: var(--mw-muted);
}
.mw-input :is(input, select),
.mw-letter textarea {
  appearance: auto;
  border: 1px solid #4d6a65;
  background: #09282d;
  color: var(--mw-text);
  border-radius: 3px;
  padding: 9px 10px;
  width: 100%;
  min-width: 0;
  min-height: 44px;
  line-height: 1.5;
  font-size: 14px;
}
.mw-input input::placeholder {
  color: #a6b4ab;
}
.mw-picks {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
}
.mw-pick {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  min-height: 44px;
  max-width: 100%;
  border: 1px solid #3c5854;
  border-radius: 3px;
  background: #113034;
  color: var(--mw-text);
  padding: 6px 12px;
  font-size: 13px;
  line-height: 1.3;
}
.mw-pick i {
  color: #a1c8b4;
  font-style: normal;
}
.mw-pick[aria-pressed="true"] {
  background: #214a43;
  border-color: #82b39c;
}
.mw-pick[aria-pressed="true"] i {
  color: #d6edcc;
}
.mw-object .mw-between {
  align-items: flex-start;
}
.mw-object h4 {
  margin: 4px 0;
}
.mw-object p {
  margin: 9px 0;
}
.mw-object .mw-gauge-label {
  margin-top: 12px;
}
.mw-seats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(110px, 100%), 1fr));
  gap: 7px;
}
.mw-seats > div {
  padding: 9px 12px;
  border: 1px dashed #55716b;
  min-width: 0;
}
.mw-seats strong,
.mw-seats small {
  display: block;
}
.mw-seats strong {
  font: 600 16px var(--mw-title);
  margin-top: 6px;
  color: #adc5bb;
}
.mw-seats > .is-taken {
  border: 1px solid #86a08a;
  background: #173932;
}
.mw-seats > .is-taken strong {
  color: var(--mw-gold);
}
.mw-pet {
  display: grid;
  grid-template-columns: minmax(74px, 0.7fr) minmax(0, 1.3fr);
  align-content: start;
  gap: 12px;
}
.mw-pet.is-on {
  border-color: #667d68;
}
.mw-portrait {
  display: block;
  min-width: 0;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  padding: 0;
  border: 1px solid var(--mw-line);
  border-radius: 3px;
  background: radial-gradient(ellipse at 48% 35%, #335852, #122a2f 82%);
  color: var(--mw-gold);
}
.mw-pet > .mw-portrait {
  aspect-ratio: 4/5;
  min-height: 98px;
  max-height: 156px;
}
.mw-portrait img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 25%;
}
.mw-portrait span {
  font: 400 30px var(--mw-title);
}
.mw-portrait i {
  position: absolute;
  right: 3px;
  bottom: 3px;
  font-size: 10px;
  padding: 1px 3px;
  border-radius: 2px;
  background: rgba(6, 25, 27, 0.82);
  color: #eee2c6;
  font-style: normal;
}
.mw-pet-info {
  align-self: center;
}
.mw-pet-info h4 {
  margin: 5px 0;
  font-size: 20px;
}
.mw-pet-info > small,
.mw-object small {
  color: var(--mw-gold);
}
.mw-pet-info p,
.mw-pet-bottom > p {
  font-size: 12px;
}
.mw-pet-numbers {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 8px !important;
}
.mw-pet-numbers dt {
  font-size: 10px;
}
.mw-pet-numbers dd {
  color: var(--mw-jade);
}
.mw-pet-bottom {
  grid-column: 1/-1;
}
.mw-pet-bottom > p {
  margin-bottom: 8px;
}
.mw-gift-layout > .mw-panel-body {
  padding: 16px;
}
.mw-guests {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(130px, 100%), 1fr));
  gap: 6px;
}
.mw-guest {
  display: grid;
  grid-template-columns: 47px 1fr;
  gap: 6px;
  align-items: stretch;
  border: 1px solid var(--mw-edge);
  border-radius: 3px;
  padding: 5px;
  min-width: 0;
  background: rgba(9, 31, 33, 0.68);
}
.mw-guest.is-selected {
  border-color: #bea26b;
  background: rgba(145, 135, 85, 0.13);
}
.mw-guest .mw-portrait {
  min-height: 65px;
  align-self: stretch;
}
.mw-guest button[data-pick-rec] {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
  justify-content: center;
  text-align: left;
  border: 0;
  color: var(--mw-text);
  background: transparent;
  padding: 3px 2px;
  min-width: 0;
}
.mw-guest button[data-pick-rec] strong {
  font-family: var(--mw-title);
  font-size: 15px;
}
.mw-guest button[data-pick-rec] span,
.mw-guest button[data-pick-rec] small {
  font-size: 11px;
  color: var(--mw-muted);
}
.mw-gift-items {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(64px, 0.32fr);
  gap: 8px;
}
.mw-moods {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin: 12px 0;
}
.mw-moods button {
  min-width: 52px;
  padding: 8px 12px;
  color: var(--mw-muted);
  background: #173337;
}
.mw-moods button[aria-pressed="true"] {
  border-color: #a79973;
  color: #f1d8a7;
  background: #34433a;
}
.mw-moods button[data-gift-mood="evil"][aria-pressed="true"] {
  color: #ffd2bb;
  background: #553d35;
  border-color: #b78870;
}
.mw-letter {
  position: relative;
  border: 1px solid #c3ac7c;
  padding: 13px;
  background: linear-gradient(125deg, #eee4ca, #dfcda6);
  border-radius: 2px;
}
.mw-letter label {
  font: 600 16px var(--mw-title);
  color: #54452f;
}
.mw-letter textarea {
  display: block;
  resize: vertical;
  color: #342f24;
  border: 0;
  border-radius: 0;
  padding: 9px 0 11px;
  background: repeating-linear-gradient(
      transparent 0,
      transparent 27px,
      rgba(117, 95, 56, 0.18) 27px,
      rgba(117, 95, 56, 0.18) 28px
    )
    left 8px/100% 28px;
  line-height: 28px;
  font-family: var(--mw-title);
  font-size: 15px;
  min-height: 102px;
}
.mw-letter > span {
  position: absolute;
  top: 10px;
  right: 12px;
  width: 19px;
  height: 21px;
  border: 1px solid #a04c3e;
  text-align: center;
  color: #9e4d40;
  font: 600 14px/19px var(--mw-title);
  pointer-events: none;
}
.mw-gift-actions {
  justify-content: space-between;
  margin-top: 14px;
}
.mw-dialog .mw-dialog-head {
  display: flex;
  flex: none;
  gap: 10px;
  align-items: flex-start;
  justify-content: space-between;
  border-bottom: 1px solid var(--mw-line);
  padding-bottom: 13px;
  margin-bottom: 14px;
}
.mw-dialog .mw-dialog-head h3 {
  margin: 4px 0;
}
.mw-dialog .mw-close {
  min-width: 44px;
  padding: 4px 8px;
  font-size: 24px;
  line-height: 1;
  background: #10292d;
}
.mw-dialog .mw-dialog-body {
  display: grid;
  gap: 14px;
  min-width: 0;
}
.mw-dialog .mw-callout {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 14px;
  background: #102b2e;
  border: 1px solid var(--mw-edge);
}
.mw-callout > div {
  flex: 1;
  min-width: 0;
}
.mw-callout .mw-meter {
  margin-top: 6px;
}
.mw-callout p,
.mw-dialog .mw-dialog-body > p {
  font-size: 13px;
}
.mw-dialog .mw-stock-list {
  display: grid;
  gap: 6px;
}
.mw-stock-row {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 8px;
  background: #173236;
  border: 1px solid var(--mw-edge);
  border-radius: 3px;
  padding: 8px;
}
.mw-stock-row > div {
  min-width: 0;
}
.mw-stock-row h4 {
  font-size: 15px;
}
.mw-stock-row span,
.mw-stock-row p {
  font-size: 12px;
}
.mw-stock-row span {
  color: var(--mw-jade);
}
.mw-stock-row p {
  margin-top: 3px;
}
@container mw (max-width:640px) {
  .mw-mast {
    min-height: 154px;
  }
  .mw-mast-copy {
    max-width: 93%;
    padding-top: 15px;
  }
  .mw-mast-copy h2 {
    font-size: 29px;
  }
  .mw-mast-copy p,
  .mw-estate-title p {
    font-size: 12px;
  }
  .mw-facts {
    gap: 6px 12px;
  }
  .mw-recipe-layout,
  .mw-gift-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .mw-recipes {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .mw-recipe {
    padding: 7px;
  }
  .mw-recipe span {
    display: none;
  }
  .mw-slots {
    grid-template-columns: repeat(auto-fit, minmax(min(174px, 100%), 1fr));
  }
  .mw-plot {
    min-height: 134px;
  }
  .mw-slot p {
    font-size: 12px;
  }
}
@container mw (max-width:420px) {
  .mw-panel-body,
  .mw-gift-layout > .mw-panel-body {
    padding: 12px;
  }
  .mw-heading {
    gap: 8px;
  }
  .mw-heading h3 {
    font-size: 19px;
  }
  .mw-heading p {
    line-height: 1.45;
  }
  .mw-facts {
    padding: 7px 12px;
  }
  .mw-facts > div {
    gap: 4px;
  }
  .mw-facts dd {
    font-size: 13px;
  }
  .mw-facts dt {
    font-size: 11px;
  }
  .mw-mast-copy {
    padding: 14px 12px 10px;
  }
  .mw-plot-grid {
    gap: 4px;
  }
  .mw-plot {
    padding: 6px 3px;
    gap: 3px;
    min-height: 121px;
  }
  .mw-plot-top {
    justify-content: center;
    gap: 1px 4px;
  }
  .mw-plot-top strong {
    font-size: 12px;
  }
  .mw-plot-top small {
    font-size: 10px;
  }
  .mw-plot-name {
    font-size: 14px;
  }
  .mw-plot-art {
    min-height: 36px;
  }
  .mw-plot .mw-symbol {
    height: 28px;
    width: 28px;
  }
  .mw-plot-status {
    font-size: 11px;
  }
  .mw-prescription {
    padding: 12px;
  }
  .mw-two {
    gap: 8px;
  }
  .mw-recipes {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .mw-recipe {
    padding: 6px;
    min-height: 44px;
    flex-direction: row;
    align-items: center;
    justify-content: flex-start;
    gap: 6px;
  }
  .mw-recipe strong {
    font-size: 14px;
  }
  .mw-recipe small {
    font-size: 11px;
    white-space: nowrap;
  }
  .mw-slots,
  .mw-pets {
    grid-template-columns: minmax(0, 1fr);
  }
  .mw-panorama {
    min-height: 160px;
    aspect-ratio: auto;
  }
  .mw-estate-title {
    padding: 12px;
  }
  .mw-gift-actions .mw-action {
    padding-inline: 9px;
  }
}
@media (pointer: coarse) {
  .mw-dialog .mw-input input,
  .mw-book .mw-input :is(input, select),
  .mw-book .mw-letter textarea {
    font-size: 16px;
  }
}
@container panel (max-width:450px) {
  .mw-stock-row {
    grid-template-columns: 36px minmax(0, 1fr) auto;
    align-items: center;
    gap: 7px;
  }
  .mw-stock-row > .mw-action {
    padding-inline: 9px;
  }
  .mw-stock-row .herb-art-wrap {
    max-width: 36px;
    max-height: 36px;
  }
  .mw-dialog .mw-callout {
    padding: 9px;
  }
}
`;
export const workspaceStyles = bookStyles + atelierStyles;
