/** 玄玉洞天 · 二级页与浮笺，共用原主题色与浮窗容器断点。 */
export const featureStyles = `
.xy-wallet{border:1px solid transparent;border-radius:4px;background:transparent;min-height:40px;padding:4px 8px}
.xy-wallet:hover{border-color:var(--line)}
.xy-stone.tone-3 i{background:linear-gradient(120deg,#f4f3eb,#afc4c8 46%,#607a82 48%,#adc2cd)}
.xy-subtabs button{min-width:0}
.xy-subtabs:has([data-switch-subtab=market]) button{flex:1;max-width:200px}
.xy-orb.is-major-omen{border-color:#e6c2ff !important;box-shadow:0 0 0 2px #26143d,0 0 18px #c884ff,0 0 30px rgba(221,185,119,.55) !important;animation:xy-orb-major-pulse 2.2s ease-in-out infinite}
.xy-orb.is-daily-omen{border-color:#e8cb8e !important;box-shadow:0 0 0 2px #0f2c2b,0 0 14px rgba(145,216,188,.72),0 0 22px rgba(221,185,119,.45) !important}
@keyframes xy-orb-major-pulse{0%,100%{box-shadow:0 0 0 2px #26143d,0 0 16px #c884ff,0 0 26px rgba(221,185,119,.5)}50%{box-shadow:0 0 0 3px #311750,0 0 24px #e5b7ff,0 0 36px rgba(240,213,157,.78)}}
.xy-event-mark{position:absolute;left:50%;bottom:-9px;transform:translateX(-50%);white-space:nowrap;padding:1px 7px;border-radius:999px;font:600 11px/1.35 var(--serif);letter-spacing:.06em;background:linear-gradient(135deg,#183a39,#0f2627);color:#f3d89b;border:1px solid #ddb977;box-shadow:0 2px 8px rgba(4,16,18,.82);pointer-events:none}
.xy-event-mark-major{background:linear-gradient(135deg,#432069,#221238);color:#f9e8ff;border-color:#e6c2ff;box-shadow:0 0 0 1px #ddb977,0 2px 12px rgba(199,141,242,.85);animation:xy-major-pulse 2.4s ease-in-out infinite}
@keyframes xy-major-pulse{0%,100%{transform:translateX(-50%) scale(1);box-shadow:0 0 0 1px #ddb977,0 2px 10px rgba(199,141,242,.75)}50%{transform:translateX(-50%) scale(1.08);box-shadow:0 0 0 1px #f0d59d,0 2px 16px rgba(229,195,255,.95)}}
@media(prefers-reduced-motion:reduce){.xy-event-mark-major,.xy-orb.is-major-omen{animation:none}}
.xy-event{min-height:0;flex:0 1 auto;max-height:32%;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:0 clamp(12px,2cqw,24px);border-block:1px solid #9e844e;background:linear-gradient(102deg,#4c493376,#1a3636 40%,#102b30 92%,#665b3338);box-shadow:inset 3px 0 #b6965c,inset -3px 0 #b6965c}
.xy-event-major{border-block:1px solid #b589d6;background:repeating-linear-gradient(135deg,#c998f00d 0 2px,transparent 2px 11px),linear-gradient(102deg,#3c265988,#192c38 42%,#102530 88%,#6b4e8f48);box-shadow:inset 3px 0 #c998f0,inset -3px 0 #ddb977,inset 0 0 18px #7b4cb02e}
.xy-event-major .xy-event-head span{color:#e9c8ff;text-shadow:0 0 10px #c998f066}
.xy-event-major .xy-choices button[data-major-choice]{border-color:#c698ea;background:linear-gradient(135deg,#251e3d,#112b33);color:#f3d7ff}
.xy-event-major .xy-choices button[data-major-choice]:hover:enabled{border-color:#f0d59d}
.xy-choices small.xy-major-tag{color:#e6c4ff;font-weight:600;margin-top:2px}
.xy-event-head{width:100%;display:flex;align-items:center;gap:12px;padding:9px 0;text-align:left;border:none;background:transparent}
.xy-event-head span,.xy-event-head b{font:600 16px/1.5 var(--serif);color:var(--gold-hi)}
.xy-event-head b{color:var(--text);overflow-wrap:anywhere}
.xy-event-head small{margin-left:auto;white-space:nowrap;color:var(--sub)}
.xy-event p{font:15px/1.75 var(--serif);color:var(--text);overflow-wrap:anywhere}
.xy-choices{display:flex;gap:8px;flex-wrap:wrap;padding:10px 0 14px}
.xy-choices button{text-align:left;max-width:100%;min-height:42px;overflow-wrap:anywhere;background:#0f2c2e;border:1px solid #ae915f;border-radius:5px;padding:6px 12px;color:var(--gold-hi)}
.xy-choices button:hover:enabled{border-color:var(--jade)}
.xy-choices button:last-child{background:transparent;border-color:transparent;color:var(--sub)}
.xy-choices small{display:block;color:var(--sub);font-size:12px}
.xy-event:not([hidden])+.pending-bar{max-height:28%}
.xy-event:not([hidden]):has(+.pending-bar .xy-ledger-drawer:not([hidden])){max-height:15%}
.mw-book .xy-seat{position:absolute;top:14px;right:16px;z-index:1;min-width:58px;max-width:90px;display:grid;justify-items:center;gap:6px;background:transparent;border:0;padding:2px;color:var(--gold-hi)}
.xy-seat-art{display:grid;place-items:center;width:54px;height:54px;position:relative;flex:none;color:var(--gold-hi);background:radial-gradient(#234641,#0b2527);border:1px solid #d7bc7f;border-radius:50%;box-shadow:0 0 0 3px #0b2828df,0 0 0 4px #a68f5a,0 4px 12px #07191c90;font:24px var(--serif)}
.xy-seat-art img{position:absolute;inset:3px;width:calc(100% - 6px);height:calc(100% - 6px);object-fit:cover;object-position:center 24%;border-radius:50%}
.xy-seat:hover .xy-seat-art{border-color:var(--jade-hi)}
.xy-seat>span:last-child{max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:2px 8px;background:#0a2226e8;border:1px solid var(--line);border-radius:3px;font:600 13px/1.5 var(--serif)}
.mw-mast:has(.xy-seat) .mw-mast-copy{max-width:calc(100% - 90px)}
.mw-panorama .xy-seat{left:17px;right:auto}
.mw-panorama:has(.xy-seat){width:100%;max-width:100%;min-width:0;min-height:250px;padding-top:102px;aspect-ratio:auto}
.mw-panorama:has(.xy-seat) .mw-estate-title{min-width:0;overflow-wrap:anywhere}
.xy-feature-sheet{width:min(100%,610px);overscroll-behavior:contain}
.xy-balance{display:grid;grid-template-columns:1fr 1fr 1.1fr;gap:9px;padding:15px;background:#0b2428;border:1px solid var(--line);overflow-wrap:anywhere}
.xy-balance>*:nth-child(3n+2),.xy-balance>*:nth-child(3n){text-align:right}
.xy-balance>b,.xy-channel h4{color:var(--gold-hi)}
.xy-balance strong,.xy-guests strong,.xy-seat-active strong{color:var(--jade)}
.xy-guests{display:grid;gap:10px}
.xy-guests article,.xy-seat-active{display:flex;align-items:center;gap:18px;justify-content:space-between;border:1px solid var(--line);border-radius:6px;padding:16px;background:#102a2e}
.xy-guests article>div,.xy-seat-active>div{flex:1;min-width:0;overflow-wrap:anywhere}
.xy-guests h4{margin:3px 0}
.xy-guests p,.xy-seat-active p{font-size:13px;line-height:1.65}
.xy-stack{display:grid;align-content:start;gap:14px;min-width:0;overflow-wrap:anywhere}
.xy-dual{display:grid;grid-template-columns:minmax(0,.95fr) minmax(0,1.25fr);gap:14px}
.xy-market-head .mw-mast-copy{max-width:100%;background:linear-gradient(0deg,#031b20bb,transparent)}
.xy-market-head .mw-mast-copy p{margin-top:8px;font-size:14px}
.xy-market-head b,.xy-channel strong{color:var(--gold-hi)}
.xy-facts{display:grid;gap:9px;border-block:1px solid var(--line);padding:12px 0}
.xy-facts>div{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.xy-facts dd{text-align:right;color:var(--gold-hi);overflow-wrap:anywhere}
.xy-channels{display:grid;gap:10px}
.xy-channel,.xy-signs{display:grid;gap:8px;padding:16px;border:1px solid var(--line);background:#0d262b;border-radius:5px}
.xy-channel-black{border-color:#785b4c;background:linear-gradient(135deg,#24191c,#111d22)}
.xy-channel-black h4{color:#e6b48c}
.xy-channel strong{display:block;font-size:17px}
.xy-venue-bar{margin:0;padding:10px 14px;border:1px solid #4d7068;border-radius:5px;background:#102b30;color:var(--jade);font-size:13px;line-height:1.6}
.xy-venue-bar[data-venue=remote_courier]{border-color:#8d7448;color:var(--gold-hi)}
.xy-guardian-banner{margin:0;padding:10px 12px;border:1px solid #59a88d;border-radius:5px;background:linear-gradient(120deg,#163e37,#0d2a2a);color:#aef0d8;font:600 13px/1.6 var(--serif)}
.xy-severe-warn{padding:11px 13px;border:1px solid #c9584f;border-left:4px solid #e06a5f;border-radius:5px;background:rgba(92,24,22,.58);color:#ffd2cb;font-size:13px;line-height:1.65}
.xy-severe-warn strong{color:#ff9c8f;display:block;margin-bottom:2px}
.xy-market-tags{display:flex;flex-wrap:wrap;gap:6px}
.xy-badge{display:inline-block;padding:2px 8px;border-radius:3px;font-size:12px;border:1px solid var(--line);background:#122e33;color:var(--sub)}
.xy-badge-clean{border-color:#4d8a78;color:var(--jade)}
.xy-badge-stolen{border-color:#b65b53;color:#ffbfb7;background:#3a1c1c}
.xy-badge-lock{border-color:#8b7b57;color:var(--gold-hi);background:#2d2618}
.xy-badge-wear{border-color:#9e814d;color:#f0cf93}
.xy-badge-rare{border-color:#b388d9;color:#e8c7ff;background:#271c36}
.xy-market-note{margin:0;padding:8px 10px;border-left:2px solid var(--gold);background:rgba(24,48,50,.55);font:14px/1.65 var(--serif);color:var(--text)}
.xy-signs p{font-size:13px;line-height:1.7}
.xy-signs p:first-of-type{color:var(--gold-hi)}
.xy-progress{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:10px;max-width:460px}
.xy-progress label{font-size:13px;color:var(--gold-hi)}
.xy-progress meter{display:block;width:100%;height:12px}
.xy-progress meter::-webkit-meter-bar{background:#354e4d;border:none}
.xy-progress meter::-webkit-meter-optimum-value{background:var(--jade)}
.xy-progress label+label meter::-webkit-meter-optimum-value{background:var(--gold)}
.xy-guard .folio-cover-text{width:100%}
.xy-seat>span:last-child small{display:block;line-height:1.4;font:12px/1.45 var(--serif)}
.xy-seat [data-presence=active]{color:var(--jade)}
.xy-seat [data-presence=remote]{color:var(--gold-hi)}
.xy-seat [data-presence=paused]{color:#b5c0c0}
.mw-book .mw-mast:has(.xy-seat [data-presence]) .mw-mast-copy{min-height:142px}
.mw-book .mw-panorama:has(.xy-seat [data-presence]){padding-top:136px}
.xy-feature-sheet:has(.xy-roster){scrollbar-width:thin;scrollbar-color:#837958 #142e31}
.xy-feature-sheet:has(.xy-roster) .mw-dialog-head{position:sticky;top:calc(-1 * clamp(12px,2cqw,24px));z-index:2;padding:6px 2px 9px;background:#162f33}
.xy-current-seat,.xy-roster,.xy-guests article{display:grid;grid-template-columns:minmax(0,1fr);justify-content:stretch;align-items:start;min-width:0;overflow-wrap:anywhere;gap:10px}
.xy-current-seat{padding:clamp(14px,3cqw,22px);border:1px solid #8a7852;border-radius:6px;background:linear-gradient(125deg,#21403c 0,#112d31 52%,#10272b 100%)}
.xy-current-seat:focus-visible{outline:2px solid var(--jade);outline-offset:1px}
@container panel (min-width:681px){
 .xy-feature-sheet:has(.xy-roster){width:min(100%,680px);padding:15px}
 .xy-feature-sheet:has(.xy-roster) .mw-dialog-head{top:-15px}
 .xy-current-seat{padding:16px;gap:8px}
}
.xy-sitter{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:16px;align-items:center}
.xy-sitter>div{min-width:0}
.xy-sitter .xy-seat-art{width:50px;height:50px;margin:4px}
.xy-current-seat .xy-seat-art{width:64px;height:64px}
.xy-sitter h4,.xy-feature-sheet .xy-who h4{font:600 21px/1.4 var(--serif);color:var(--text)}
.xy-feature-sheet .xy-sitter small{display:block;line-height:1.6;margin-top:3px}
.xy-feature-sheet .xy-sitter button{min-height:44px}
.xy-who,.xy-specialty,.xy-whisper header,.xy-roster>header{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px}
.xy-presence,.xy-specialty>span{font:600 13px/1.5 var(--serif);padding:2px 8px;border-radius:3px;border:1px solid currentColor}
.xy-presence{color:var(--jade)}
[data-presence=remote] .xy-presence{color:var(--gold-hi)}
[data-presence=paused] .xy-presence,[data-presence=paused] .xy-benefit{color:#b3bdbd}
.xy-specialty{border-top:1px solid var(--line);padding-top:11px}
.xy-specialty>span{color:var(--gold-hi);border-color:#89754c;background:#1e322e}
.xy-specialty small{flex:1 1 14em;line-height:1.65}
.xy-feature-sheet .xy-benefit,.xy-feature-sheet [data-mentor]{margin:0;color:var(--jade);font-size:14px;line-height:1.6}
.xy-feature-sheet [data-mentor]{color:var(--gold-hi)}
.xy-feature-sheet .xy-seat-guide,.xy-feature-sheet .xy-glimpse{margin:0;font-size:13px;line-height:1.7;color:var(--sub)}
.xy-feature-sheet .xy-glimpse{font:15px/1.7 var(--serif);color:var(--text)}
.xy-roster{padding-top:6px}
.xy-whisper{margin-top:4px;padding:14px clamp(12px,3cqw,22px);background:linear-gradient(135deg,#183537,#081d23);border:1px solid #81734e;border-inline:3px double #a78857;box-shadow:inset 0 0 12px #001b2066}
.xy-whisper header,.xy-roster>header{justify-content:space-between}
.xy-whisper h4,.xy-roster>header h4{letter-spacing:.13em;color:var(--gold-hi)}
.xy-whisper dl{display:grid;gap:12px;margin:12px 0 0;padding:12px 0 0;border-top:1px solid var(--line)}
.xy-whisper dl>div{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:baseline;gap:12px}
.xy-whisper dt{font-size:12px;color:var(--sub)}
.xy-whisper dd{margin:0;font:16px/1.8 var(--serif);color:var(--text)}
.xy-whisper [data-whisper=line]{color:var(--jade)}
.xy-whisper dl>.xy-heart{padding:11px 13px;align-items:center;border:1px solid #9a8252;border-radius:3px;background:repeating-linear-gradient(135deg,#a6904808 0 2px,transparent 2px 9px),#163137}
.xy-heart dt span{display:inline-block;border:1px solid #c69660;letter-spacing:.1em;border-radius:4px;padding:2px 5px;color:#edbe89;font:600 14px/1.5 var(--serif)}
.xy-heart dt b{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.xy-whisper .xy-heart dd{color:#f3d496}
.xy-folio-seats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:10px;margin-top:14px}
.xy-folio-seats article{border:1px solid var(--line);padding:14px;overflow-wrap:anywhere}
.xy-folio-seats article small{display:block;line-height:1.65;margin:6px 0;color:var(--sub)}
.xy-folio-seats article p{color:var(--jade);line-height:1.7}
.xy-folio-seats article [data-mentor]{color:var(--gold-hi)}
.xy-checks{display:grid;gap:10px;list-style:none}
.xy-checks li{display:flex;gap:9px}
.xy-checks b{flex:none;text-align:center;width:18px}
.xy-ok,.xy-good,.xy-stack p.xy-good{color:var(--jade)}
.xy-warn{color:var(--gold-hi)}
.xy-bad,.xy-stack p.xy-bad,.xy-choices small.xy-bad{color:var(--crimson)}
@container mw (max-width:710px){
 .xy-dual{grid-template-columns:minmax(0,1fr)}
 .xy-progress{grid-template-columns:minmax(0,1fr);gap:5px}
 .mw-book .xy-seat{right:10px;top:12px;max-width:78px}
 .mw-book .mw-panorama .xy-seat{left:13px;right:auto}
 .xy-seat .xy-seat-art{width:44px;height:44px}
 .mw-mast:has(.xy-seat) .mw-mast-copy{max-width:calc(100% - 70px)}
 .xy-market-head h2{font-size:23px}
}
@container panel (max-width:680px){
 .xy-current-seat{gap:7px;padding:12px}
 .xy-current-seat .xy-specialty{padding-top:8px}
 .xy-current-seat .xy-whisper{padding:10px 12px}
 .xy-current-seat .xy-whisper dl{margin-top:7px;padding-top:8px;gap:8px}
 .xy-current-seat .xy-whisper dd{font-size:15px;line-height:1.65}
 .xy-feature-sheet:has(.xy-roster) .mw-dialog-head{margin-bottom:9px;padding-block:4px 6px;align-items:center}
 .xy-feature-sheet:has(.xy-roster) .mw-dialog-head h3{display:inline;margin-left:11px;font-size:18px}
 .xy-feature-sheet:has(.xy-roster) .mw-dialog-head .mw-kicker{display:inline}
 .xy-topbar .xy-wallet{min-height:42px;padding:2px 0;gap:3px 8px}
 .xy-subtabs{gap:0}
 .xy-subtabs button{flex:1;padding-inline:2px}
 .xy-subtabs:has([data-switch-subtab=market]) button{max-width:none}
 .xy-event-head{min-height:44px;gap:7px}
 .xy-event-head span,.xy-event-head b{font-size:13px}
 .xy-event-head span{white-space:nowrap}
 .xy-event-head small{font-size:11px}
 .xy-choices button{width:100%;min-height:44px}
 .xy-guests article,.xy-seat-active{flex-wrap:wrap;gap:10px;padding:14px}
 .xy-sitter{gap:10px}
 .xy-current-seat .xy-seat-art,.xy-sitter .xy-seat-art{width:42px;height:42px}
 .xy-whisper dl>div{grid-template-columns:minmax(0,1fr);gap:3px}
 .xy-whisper dl>.xy-heart{gap:7px}
 .xy-feature-sheet .xy-sitter button{padding:8px 10px}
 .xy-market .mw-input :is(input,select),.xy-guard .mw-input select{font-size:16px}
}
@container panel (max-width:390px){
 .xy-guests .xy-sitter{grid-template-columns:auto minmax(0,1fr)}
 .xy-guests .xy-sitter button{grid-column:1/-1;width:100%}
 .xy-wallet .xy-grade{display:none}
 .xy-stone{gap:4px}
}
@media(max-height:540px){
 .xy-feature-sheet:has(.xy-roster) .mw-dialog-head{position:static}
 .xy-event:not([hidden]){max-height:23%}
 .xy-event:not([hidden])+.pending-bar{max-height:22%}
 .xy-event:not([hidden]):has(+.pending-bar .xy-ledger-drawer:not([hidden])){max-height:42px}
 .xy-topbar .xy-wallet{min-height:28px}
}
`;

