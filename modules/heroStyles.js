/** 道主玉册。图表的文字图例独立于 SVG，在极窄浮窗中仍可阅读。 */
export const heroStyles = `
.jade-folio{display:grid;gap:14px;min-width:0;padding:2px 0 10px}
.jade-folio :is(h2,h3,h4){font-family:var(--serif);letter-spacing:.045em;color:var(--text);line-height:1.35}
.jade-folio h2{font-size:clamp(23px,4cqw,42px);font-weight:600}.jade-folio h3{font-size:clamp(19px,2.4cqw,25px);font-weight:600}.jade-folio h4{font-size:16px}
.jade-folio p,.jade-folio small{color:var(--sub);line-height:1.55;overflow-wrap:anywhere}
.folio-seal{width:20px;height:20px;vertical-align:middle}.folio-eyebrow{color:var(--gold-hi);font:600 11px/1.6 var(--sans);letter-spacing:.14em}
.folio-cover{min-height:154px;position:relative;isolation:isolate;display:flex;align-items:center;gap:22px;padding:24px 5%;border:1px solid var(--line);border-radius:7px;overflow:hidden;background:#122d31}
.folio-cover-art,.folio-cover-ink{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:75% 58%;z-index:-2}
.folio-cover-ink{z-index:-1;background:linear-gradient(90deg,#0c2428 0%,rgba(11,31,35,.85) 37%,rgba(11,31,35,.12) 80%)}
.folio-cover-text{min-width:0;overflow-wrap:anywhere}.folio-cover-text p{color:#e9e4d5;margin-top:3px}
.folio-avatar{width:88px;height:88px;border-radius:50%;flex:none;display:grid;place-items:center;position:relative;border:1px solid var(--gold);padding:5px;background:#0e2b2e;color:var(--jade-hi);font:35px var(--serif);box-shadow:0 0 0 4px #193c3b,0 0 0 5px #7d8469}
.folio-avatar::before{content:"";position:absolute;inset:-9px;border:1px dashed #a2916a;border-radius:50%;pointer-events:none}.folio-avatar img{position:absolute;inset:5px;width:calc(100% - 10px);height:calc(100% - 10px);object-fit:cover;object-position:center 25%;border-radius:50%}
.folio-passives{display:grid;grid-template-columns:repeat(4,1fr);padding:12px 2%;border-block:1px solid var(--line);background:#102b2f}.folio-passives>div{padding:2px 12px;border-inline-start:1px solid var(--line)}.folio-passives>div:first-child{border:0}
.folio-passives dt,.folio-axis dt{font-size:12px;color:var(--sub)}.folio-passives dd{color:var(--jade-hi);font:600 17px/1.55 var(--serif)}
.folio-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px}
.folio-paper{min-width:0;background:linear-gradient(132deg,#1b393c,#122a2e 70%);border:1px solid var(--line);padding:clamp(14px,2.2cqw,22px);border-radius:6px}
.folio-heading{display:flex;align-items:flex-start;gap:12px;margin:0 0 13px}.folio-heading>span{color:var(--gold);border:1px solid var(--line);font:16px/27px var(--serif);width:28px;text-align:center;flex:none}.folio-heading p,.folio-title p{font-size:13px;margin-top:3px}
.folio-radar{display:grid;grid-template-columns:minmax(125px,2fr) minmax(96px,1fr);align-items:center;gap:12px}
.ov-radar-svg{width:100%;max-height:240px;min-width:0}
.folio-axis{display:grid;gap:5px}.folio-axis>div{border-bottom:1px solid #354d4c;padding-bottom:3px}.folio-axis dd{color:var(--jade-hi);font-weight:600}
.folio-craft{display:flex;gap:14px;align-items:center;padding:13px 0;border-top:1px solid var(--line)}.folio-craft p,.folio-domain p,.folio-hall p{font-size:13px}
.folio-ring{position:relative;flex:0 0 68px;aspect-ratio:1}.ov-ring-svg{width:100%;height:100%}.folio-ring>div{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.2}.folio-ring b{color:var(--gold-hi);font:22px var(--serif)}.folio-ring small{font-size:10px}
.folio-breakdowns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 24px}
.folio-source{padding:10px 0;border-top:1px solid var(--line)}.folio-source header{display:flex;gap:8px;align-items:center;justify-content:space-between}.folio-source header b{color:var(--gold-hi);font-size:17px}.folio-source header small{font:11px var(--sans);margin-left:3px}
.folio-strip{height:7px;display:flex;background:#0c2327;border-radius:2px;overflow:hidden;margin:10px 0}.folio-source ul{display:flex;list-style:none;gap:3px 12px;flex-wrap:wrap}.folio-source li{font-size:12px;color:var(--sub)}.folio-source li i{display:inline-block;width:7px;height:7px;margin-right:4px;border-radius:50%}
.folio-title{padding:8px 0 13px;border-bottom:1px solid var(--line)}
.folio-roots,.folio-domains{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));gap:8px}.folio-root,.folio-domain{padding:13px;background:#10292e;border-left:2px solid #78ac9f;min-width:0}.folio-root.main{border-color:var(--gold);background:#263836}.folio-root:not(.main) .folio-eyebrow{color:var(--jade-hi)}.folio-root .folio-eyebrow{display:flex;justify-content:space-between;gap:6px}.folio-root h4{margin:4px 0}.folio-root p{font-size:13px}.folio-root strong{display:block;color:var(--jade-hi);font-size:14px;margin-top:7px}.folio-root .folio-math{border-top:1px solid #39524c;padding-top:5px;margin-top:5px}
.folio-lore-btn{padding:8px 0;background:transparent;color:var(--gold-hi);border:0;min-height:44px}.jade-folio blockquote{border-inline-start:2px solid var(--gold);padding:8px 12px;color:var(--sub);background:#122829;font-family:var(--serif);white-space:pre-wrap;overflow-wrap:anywhere}
.folio-domain,.folio-hall{display:flex;gap:12px}.folio-domain img,.folio-hall img{width:30px;height:30px;flex:none}.folio-domain .gauge-track{margin:6px 0}.folio-hall{align-items:center;flex-wrap:wrap;padding:12px 0;border-bottom:1px solid #374d49}.folio-hall:last-child{border:0}.folio-hall>div{flex:1 1 150px;min-width:0}.folio-hall small{display:block}
@keyframes dyUnfoldCompass{from{opacity:.45;transform:scale(.82)}to{opacity:1;transform:scale(1)}}
@media(prefers-reduced-motion:no-preference){.xy-l2.is-open .folio-polygon{transform-origin:120px 120px;animation:dyUnfoldCompass 220ms ease-out both}}
@container panel (max-width:840px){.folio-grid{grid-template-columns:1fr}.folio-radar{grid-template-columns:minmax(112px,1.3fr) 1fr}.folio-radar svg{max-height:210px}}
@container panel (max-width:565px){.jade-folio,.folio-grid{gap:9px}.folio-cover{min-height:125px;padding:15px 18px;gap:15px}.folio-avatar{width:58px;height:58px}.folio-passives{grid-template-columns:repeat(2,1fr);row-gap:8px}.folio-passives>div:nth-child(3){border:0}.folio-passives dd{font-size:15px}.folio-breakdowns{grid-template-columns:1fr;gap:2px}.folio-paper{padding:12px}.folio-roots,.folio-domains{grid-template-columns:1fr}.folio-craft{padding:10px 0}.folio-axis>div{display:flex;gap:5px;justify-content:space-between;flex-wrap:wrap}}
`;
