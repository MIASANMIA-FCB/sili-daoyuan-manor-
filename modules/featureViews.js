/** 玄玉洞天 · 行市、护道、奇遇与伴修。只展示投影，报价与资格统一由各引擎审查。 */
import { marketView, marketQuote, makeSale } from '../core/marketEngine.js';
import { guardView, makeGuard } from '../core/breakthroughEngine.js';
import { companionList, makeSeat, seated } from '../core/hallCompanionEngine.js';
import { displayedWhisper } from '../core/companionWhisper.js';
import { stripCompanionTag } from '../core/companionLoreReader.js';
import { availableChoices, makeChoice } from '../core/manorEventEngine.js';
import { readSpiritStones, formatStoneCost } from '../core/manorState.js';
import { getHomeArtUrl, getSealIconUrl } from './assetRegistry.js';
import { esc, seatPortrait, workHeading } from './facilityUpgradeView.js';

const names = { field:'灵药园', alchemy:'炼丹房', forge:'炼器房', pets:'灵宠房' };
const denominations = ['极品', '上品', '中品', '下品'];
const cost = (low,unit) => !low ? '0 下品灵石' : low < 1 ? esc(Number(low.toFixed(4))) + ' 下品灵石' : esc(formatStoneCost(low,unit));
const pct = n => Math.max(0, Math.min(100, Number(n) || 0));
const delta = n => n > 0 ? `↑ ${n}%` : n < 0 ? `↓ ${-n}%` : '平稳';
const option = (value, label, selected) =>
  `<option value="${esc(value)}"${String(value) === String(selected) ? ' selected' : ''}>${esc(label)}</option>`;
const select = (id, title, options, disabled = false) =>
  `<label class="mw-input"><span>${esc(title)}</span><select id="${id}" ${disabled ? 'disabled' : ''}>${options}</select></label>`;
const line = (key, value) => `<div><dt>${esc(key)}</dt><dd>${value}</dd></div>`;
const action = (attrs, text, disabled = false, kind = '') =>
  `<button type="button" class="mw-action ${kind ? 'mw-action-' + kind : ''}" ${attrs} ${disabled ? 'disabled' : ''}>${esc(text)}</button>`;

export function newFeatureDraft() {
  return { featureDialog:'', marketItem:'', marketQty:1, marketFilter:'', guardLevel:0, guardAid:'', guardPerson:'', foldedEvent:'' };
}

export function walletStrip(stones) {
  return denominations.map((label,i) => {
    const amount = Number(stones[label + '灵石']) || 0;
    return `<span class="xy-stone tone-${i}" title="可用${label}灵石 ${amount}"><i aria-hidden="true"></i><span>${label[0]}<span class="xy-grade">品</span></span><b>${amount}</b></span>`;
  }).join('');
}

function drawer(title, eyebrow, body) {
  return `<section class="swap-box mw-dialog xy-feature-sheet">
    <header class="mw-dialog-head"><div><span class="mw-kicker">${esc(eyebrow)}</span><h3>${esc(title)}</h3></div>
      <button type="button" class="mw-close" aria-label="关闭" data-close-feature="1">×</button></header>
    <div class="mw-dialog-body">${body}</div></section>`;
}

export function featureDialog(ctx, ui) {
  const hall = ui.featureDialog;
  if (hall === 'wallet') {
    const raw = readSpiritStones(ctx.rawStat);
    return drawer('四品灵石账', '储物袋 · 交割', `<div class="xy-balance">
      <b>品阶</b><b>实有</b><b>当前可用</b>
      ${denominations.map(k => `<span>${k}</span><span>${raw[k+'灵石'] || 0}</span><strong>${ctx.stones[k+'灵石'] || 0}</strong>`).join('')}
      </div><dl class="xy-facts">
      ${line('冻结折合',cost(ctx.frozenLow))}${line('待交割折合',cost(ctx.incomeLow))}
      ${line('可用合计',ctx.stones.totalLow.toLocaleString('zh-CN') + ' 下品')}</dl>
      <p>每高一品可拆为下一品百枚。花用时优先取低品，按需找零。交割收入随下一轮到账，暂不可支用。</p>`);
  }
  if (!names[hall] || !ctx.accessMode?.isOpened) return '';
  const occupant = ctx.state.hallCompanions?.[hall];
  const person = seated(ctx.state,ctx.stat,hall);
  const list = companionList(ctx.state,ctx.stat,hall).filter(p=>p.presence==='active' && p.name!==occupant?.name);
  const withdraw = action('data-invite=""','撤回',false,'warn');
  let current = '<p class="xy-seat-guide">此席尚空。择一位同修，即可展开初见暗笺。</p>';
  if (person) {
    const whisper = displayedWhisper(ctx.state,ctx.stat,hall);
    const remote = person.presence==='remote';
    const latest = Boolean(whisper?.updatedAt);
    const status = remote?'远游留韵 · 半效':person.presence==='paused'?'调息暂歇':'在席协理';
    const hallLv = Number(ctx.state.buildings?.[hall] || 1);
    const liveObj = ctx.stat?.[person.source]?.[person.name];
    const expVal = typeof liveObj?.修为 === 'number' ? liveObj.修为 : null;
    const expHint =
      person.presence === 'active' && hallLv >= 3
        ? expVal != null && expVal >= 99
          ? ' 灵脉已温养至九十九圆满前夕，静候正文契机破境。'
          : ` 本殿灵脉每轮温养修为 +${hallLv >= 5 ? 2 : 1}（协力另加一，卡九十九待正文破境）。`
        : '';
    const guidance = (remote?'远游期间保留半数助益。重逢即复席，暂不指点或累计协力。':
      person.presence==='paused'?'留席调息，暂缓助益与协力。':
      person.source==='道侣'?'闲时归殿，出行仍可随道主同行。':'每两轮实际协力，可增进一次情谊。') + expHint;
    const spoken = String(whisper?.line||'').replace(/^玉简传音\s*[:：]\s*/u,'').replace(/^[“「『]|[”」』]$/gu,'');
    current = `<article class="xy-current-seat" tabindex="-1" aria-label="${esc(person.name)}的伴修席" data-presence="${esc(person.presence)}">
      <header class="xy-sitter">${seatPortrait(ctx.stat,person)}
        <div><div class="xy-who"><h4>${esc(person.name)}</h4><span class="xy-presence">${status}</span></div>${identity(person)}</div>
        ${withdraw}</header>
      ${specialty(person)}
      <p class="xy-seat-guide">${guidance}</p>
      <section class="xy-whisper" aria-live="polite" aria-atomic="true">
        <header><h4>洞天暗笺</h4><small>${person.presence==='paused'?'暂歇':latest?'近笺':remote?'远音':'初见'}</small></header>
        <dl>
          <div><dt>${remote?'远游神态':'驻殿神态'}</dt><dd data-whisper="act">${clean(whisper?.act)}</dd></div>
          <div><dt>${remote?'玉简传音':'殿中轻语'}</dt><dd data-whisper="line">${spoken?'「'+clean(spoken)+'」':'暂未传言'}</dd></div>
          <div class="xy-heart"><dt><span>心声</span><b>暗藏心声</b></dt><dd data-whisper="heart">${clean(whisper?.heart || '静候下一笺。')}</dd></div>
        </dl>
      </section>
    </article>`;
  } else if (occupant) {
    current = `<div class="xy-seat-active"><p>${esc(occupant.name)} 暂无协力。可先撤回，或等待下轮核对。</p>${withdraw}</div>`;
  }
  return drawer('伴修席', names[hall]+' · 邀友同修', `
    ${current}
    <section class="xy-roster"><header><h4>可邀同修名录</h4><small>${list.length} 人</small></header>
    <p class="xy-seat-guide">道侣与好感达六十的在场友人可邀。每人只驻一殿，换殿会腾出旧席。下列助益均按${names[hall]}计。</p>
    <div class="xy-guests">${list.map(p=>`<article data-candidate="${esc(p.name)}">
      <header class="xy-sitter">${seatPortrait(ctx.stat,p)}
        <div><h4>${esc(p.name)}${p.hall?' · '+names[p.hall]:''}</h4>${identity(p)}</div>
        ${action(`data-invite="${esc(p.name)}"`,p.hall?'换至此殿':occupant?'替换入席':'邀约入驻',false,'gold')}</header>
      ${specialty(p)}
      <p class="xy-glimpse">${clean(p.note)}</p>
    </article>`).join('') || '<p class="mw-empty">暂无其他可邀同修。</p>'}</div></section>`);
}

const clean = text => esc(stripCompanionTag(String(text||'')));
function identity(p) {
  const label = p.source==='道侣'?'亲密':'好感';
  const parts = [...new Set([p.source,p.realm,p.stage].filter(Boolean))];
  return `<small>${clean(parts.join(' · '))} · ${label} ${esc(p.score)}</small>`;
}
function specialty(p) {
  return `<div class="xy-specialty" data-audit-source="${esc(p.auditSource || 'local')}"><span>${clean(p.specialty)}</span><small>${clean(p.reason)}</small></div>
    <p class="xy-benefit">${clean(String(p.effect||'').split(' · ✦ 高阶指点')[0])}</p>
    ${p.mentorExpBonus ? `<p data-mentor>✦ 高阶指点　开炉熟练度 +${esc(p.mentorExpBonus)}</p>`:''}`;
}

export function eventSlip(ctx, ui) {
  const ev = ctx.state.eventState?.activeEvent;
  if (!ev || !ctx.accessMode?.isOpened) return '';
  const open = ui.foldedEvent !== ev.id;
  const isMajor = ev.tier === 'major';
  return `<button type="button" class="xy-event-head" data-fold-event="${esc(ev.id)}" aria-expanded="${open}" aria-controls="dy-event-content">
    <span>${isMajor ? '❖ 紫气天机笺' : '✦ 洞天奇遇笺'}</span><b>${esc(ev.title)}</b><small>仅留本轮 · 逾时流散 · ${open ? '收卷 ︿' : '展卷 ﹀'}</small></button>
    <div id="dy-event-content" ${open ? '' : 'hidden'}><p>${esc(ev.text)}</p>
    <div class="xy-choices">${availableChoices(ctx.state,ctx.stat).map(c => `<button type="button" data-event-id="${esc(ev.id)}" data-choice="${esc(c.id)}" ${c.effect==='major_clue' ? 'data-major-choice="1"' : ''} ${c.blocked ? 'disabled' : ''}>
      ${esc(c.label)}${c.effect==='major_clue' && !c.blocked ? '<small class="xy-major-tag">✦ 立卷入【机遇】· 开启后续机缘线索</small>' : ''}${c.hint ? `<small>${esc(c.hint)}</small>` : ''}${c.blocked ? `<small class="xy-bad">${esc(c.blocked)}</small>` : ''}</button>`).join('')}</div></div>`;
}

const itemKey = i => JSON.stringify([i.source, i.name]);
function saleOptions(ui, channel) {
  const [source,name] = JSON.parse(ui.marketItem);
  return {source,name,qty:Number(ui.marketQty),channel};
}
function provenanceBadge(item) {
  if (item.provenance === 'stolen') return '<span class="xy-badge xy-badge-stolen">黑货赃物 · 仅黑金阁收</span>';
  if (item.provenance === 'unsellable') return '<span class="xy-badge xy-badge-lock">命格信物 · 三道禁售</span>';
  return '<span class="xy-badge xy-badge-clean">来路清白</span>';
}
function channelCard(ctx,ui,item,channel,combatLocked) {
  const auction = channel === 'auction';
  const black = channel === 'black';
  const isFence = black && item.provenance === 'stolen';
  let quote, error = combatLocked ? '正值凶险交锋，无暇分心交割坊市货殖' : item.blocked;
  if (!error && !item[channel]) {
    if (channel === 'shop') {
      error = item.provenance === 'stolen'
        ? '正道商铺拒收黑货赃物'
        : item.category === '破境丹'
          ? '破境丹须赴万宝楼寄拍'
          : item.riskLevel !== 'none' || item.tier > 5
            ? '跨阶或高阶重宝，普通商铺难承其重'
            : '此物不由商铺收购';
    } else if (auction) {
      error = item.provenance === 'stolen' ? '万宝楼拒收带血黑货' : '尚未达到万宝楼珍品寄拍门槛';
    } else {
      error = '清白常规小货无须走暗桩，请赴正道商铺';
    }
  }
  if (!error) {
    try { quote = marketQuote(ctx.state,ctx.stat,saleOptions(ui,channel)); }
    catch(e) { error = e.message; }
  }
  const range = quote && quote.lowMin !== quote.lowMax;
  const title = auction ? '万宝楼寄拍' : black ? (isFence ? '黑金阁 · 金面销赃' : '黑金阁 · 金面暗标') : '正道商铺';
  const subtitle = auction
    ? (item.riskLevel === 'minor'
        ? '1.50～2.60 倍成交，扣佣 15% 后因跨阶再折八五成'
        : '行市价的 1.50～2.60 倍成交，扣佣金 15%')
    : black
      ? (isFence
          ? '带血赃物照单全收 · 行市价 0.25～0.40 倍现结（免佣）'
          : '蔽目匿名暗标 · 行市价 0.80～1.10 倍现结（免佣免盯梢）')
      : '按行市价六成现结，免佣金，零风声外泄';
  const btnText = auction ? '预存寄拍' : black ? (isFence ? '预存销赃' : '预存暗标') : '预存现结';
  const courierHint = quote && quote.venueMode === 'remote_courier'
    ? (black ? ' · 已扣 5% 鬼面转运费' : ' · 已扣 5% 灵舟转运费')
    : '';
  return `<article class="xy-channel ${black ? 'xy-channel-black' : ''}" data-channel="${channel}">
    <h4>${title}</h4>
    <small>${subtitle}</small>
    <div>${quote ? `<small>行市合计 ${cost(quote.priceLow,item.maximumUnitLow)} · ${range ? '实收区间' : '交割实收'}${courierHint}</small><strong>${cost(quote.lowMin,item.maximumUnitLow)}${range ? ' 至 ' + cost(quote.lowMax,item.maximumUnitLow) : ''}</strong>` : `<p>${esc(error)}</p>`}</div>
    ${action(`data-sell="${channel}" data-item="${esc(itemKey(item))}"`,btnText,!quote,black ? 'warn' : 'gold')}
  </article>`;
}

export function renderMarket(ctx,ui) {
  const {events,items,venue,blackVenue,combatLocked} = marketView(ctx.state,ctx.stat);
  const categories = [...new Set(items.map(i => i.category).filter(Boolean))];
  if (!categories.includes(ui.marketFilter)) ui.marketFilter = '';
  const shown = items.filter(i => !ui.marketFilter || i.category === ui.marketFilter);
  if (!ui.marketItem && shown.length) ui.marketItem = itemKey(shown.find(i => !i.blocked) || shown[0]);
  const item = shown.find(i => itemKey(i) === ui.marketItem);
  const options = (item ? '' : option('',shown.length ? '请选择新的原物' : '暂无此类原物','')) +
    shown.map(i => option(itemKey(i),`${i.name} · ${i.source === 'gear' ? '器物' : '袋中'} ×${i.qty}${i.provenance === 'stolen' ? ' · 黑货' : ''}${i.blocked ? ' · 暂禁' : ''}`,ui.marketItem)).join('');
  const orders = ctx.pendingOps.filter(op => op.type === 'market_sale');
  const riskBanner = item
    ? item.riskLevel === 'deterred' && item.guardian
      ? `<p class="xy-guardian-banner">✦ ${esc(item.guardian.name)}（${esc(item.guardian.realm)}）在侧坐镇，宵小莫敢窥伺</p>`
      : item.riskLevel === 'severe'
        ? '<div class="xy-severe-warn"><strong>大凶预警：巨幅跨阶露白！</strong>万宝楼虽守规银货两讫，但踏出楼门必遭高阶劫修或老怪尾随截杀！（求稳可改走黑金阁匿名暗标）</div>'
        : item.riskLevel === 'minor'
          ? '<p class="xy-warn">怀璧小跨阶 · 万宝楼掌柜看破底细压价至八五成，且惹十轮窥探余波；亦可改走黑金阁匿名暗标免盯梢。</p>'
          : ''
    : '';
  const venueNotice = combatLocked
    ? `<div class="xy-severe-warn">${esc(venue.label)}</div>`
    : `<p class="xy-venue-bar" data-venue="${esc(venue.mode)}">${esc(venue.label)}${venue.mode === 'remote_courier' && item?.black ? `；黑金阁走「鬼面」走私暗网（同扣 5% 转运费）` : ''}</p>`;
  return `<div class="mw-book xy-market">
    <header class="mw-mast xy-market-head"><img class="mw-mast-art" src="${esc(getHomeArtUrl('gift'))}" alt="">
    <div class="mw-mast-copy"><span class="mw-kicker"><img src="${esc(getSealIconUrl('gift'))}" alt="">迎客亭 <i></i> 三道行市</span>
      <h2>玄天行市风向笺</h2>${events.map(e => `<p><b>${esc(e.title)} · ${esc(e.stage)}</b>　${esc(e.summary)}</p>`).join('') || '<p>四方平静，行市如常。</p>'}</div></header>
    ${venueNotice}
    <div class="xy-dual">
      <section class="mw-panel mw-panel-body xy-stack">${workHeading('壹','择物问价','可用数量已扣除预存占用。')}
        ${select('dy-market-filter','品类',option('','全部品类',ui.marketFilter)+categories.map(c=>option(c,c,ui.marketFilter)).join(''))}
        ${select('dy-market-item','可查原物',options,!shown.length)}
        ${item ? `<label class="mw-input"><span>出货数量 · 可用 ${item.qty}</span><input id="dy-market-qty" type="number" min="1" max="${item.qty}" step="1" value="${esc(ui.marketQty)}"></label>
          <div class="xy-market-tags">${provenanceBadge(item)}${item.damaged ? `<span class="xy-badge xy-badge-wear">器身磨损折价（损耗 ${esc(item.wear)}%）</span>` : ''}${item.rare ? '<span class="xy-badge xy-badge-rare">可入雅拍</span>' : ''}</div>
          <dl class="xy-facts">${line('品类',esc([item.category,item.tier ? item.tier+' 阶' : '',item.quality].filter(Boolean).join(' · ')))}
          ${line('单份基准',item.baseLow ? cost(item.baseLow,item.maximumUnitLow) : '暂难估价')}
          ${line('行市',`<span class="${item.changePct < 0 ? 'xy-bad' : 'xy-good'}">${delta(item.changePct)}</span>`)}</dl>
          ${item.note ? `<p class="xy-market-note">掌柜批语：「${esc(item.note)}」</p>` : ''}
          <p>${esc(item.reason)}</p>${item.blocked ? `<p class="xy-bad">${esc(item.blocked)}</p>` : ''}` : '<p>可查阅袋中原物与器物栏。无可靠市价、身份凭证及已占用原物均不可出货。</p>'}
      </section>
      <section class="mw-panel mw-panel-body xy-stack">${workHeading('贰','三道择行','预存时锁定行情，下轮入账后方可支用。')}
        ${item ? `${riskBanner}
          <div class="xy-channels">${['shop','auction','black'].map(c=>channelCard(ctx,ui,item,c,combatLocked)).join('')}</div>` : '<p>择物后可比对正道商铺、万宝楼寄拍与黑金阁暗桩报价。</p>'}
      </section>
    </div>
    <section class="mw-panel mw-panel-body xy-stack">${workHeading('叁','待交割账目')}
      ${orders.map(({label,payload:p})=>`<article><h4>${esc(label)}</h4>
        <p>${esc(p.reason)} · 行市总价 ${cost(p.priceLow,p.maximumUnitLow)}${p.venueMode === 'companion_errand' ? ` · 托「${esc(p.runnerName)}」代赴坊市` : p.venueMode === 'remote_courier' ? (p.channel === 'black' ? ' · 鬼面暗网转运' : ' · 万宝灵舟转运') : ''}</p>
        <dl class="xy-facts">${line('成交 · '+p.percent+'%',cost(p.grossLow,p.maximumUnitLow))}
        ${p.feeLow ? line('万宝楼佣金',cost(p.feeLow,p.maximumUnitLow)) : ''}
        ${p.markdownLow ? line('跨阶压价折让',cost(p.markdownLow,p.maximumUnitLow)) : ''}
        ${p.courierFeeLow ? line(p.channel === 'black' ? '鬼面转运费（5%）' : '灵舟转运费（5%）',cost(p.courierFeeLow,p.maximumUnitLow)) : ''}
        ${line('实收',cost(p.incomeLow,p.maximumUnitLow))}</dl></article>`).join('') || '<p>尚无待交割的交易。</p>'}
      <div class="mw-between"><strong>待入账折合　${cost(ctx.incomeLow)}</strong>${action('data-show-wallet="1"','查阅灵石账')}</div>
    </section>
  </div>`;
}


const guardOptions = ui => ({level:Number(ui.guardLevel),aid:ui.guardAid,guard:ui.guardPerson});
export function renderGuard(ctx,ui) {
  const g = guardView(ctx.state,ctx.stat);
  const plan = ctx.state.guardPlan;
  const locked = Boolean(plan);
  // A reserved pill has been removed from projected stock. Distinguish it from a missing pill.
  if (plan?.reserve && plan.realm === g.realm) {
    const pillCheck = g.checks.find(c => c.text.includes('无专属破境丹') || c.text.startsWith('已持有'));
    if (pillCheck) Object.assign(pillCheck,{status:'ok',text:plan.reserve+'已为本次筹备留用，冲关时仍须实际服食。'});
  }
  const array = g.arrays.find(a => a.level === Number(ui.guardLevel));
  const aid = g.aids.find(a => a.name === ui.guardAid);
  if (!array) ui.guardLevel = 0;
  if (!aid) ui.guardAid = '';
  if (!g.guards.some(p => p.name === ui.guardPerson)) ui.guardPerson = '';
  let error = '';
  if (!locked) {
    try { const order=makeGuard(ctx.state,ctx.stat,guardOptions(ui));
      if (order.payload.costLow > ctx.stones.totalLow) error = '可用灵石不足，请另选阵法。';
    }
    catch(e) { error = e.message; }
  }
  return `<article class="jade-folio mw-book xy-guard">
    <header class="folio-cover"><img class="folio-cover-art" alt="" src="${esc(getHomeArtUrl('compass'))}"><div class="folio-cover-ink"></div>
      <div class="folio-cover-text"><div class="folio-eyebrow"><img class="folio-seal" src="${esc(getSealIconUrl('hero'))}" alt=""> 道主玉册　／　下卷 · 破境护道</div>
        <h2>${esc(g.realm || '境界待明')}${g.next ? ' → '+esc(g.next) : ''}</h2>
        <div class="xy-progress"><label>修为　${pct(g.cultivation)} / 100<meter min="0" max="100" value="${pct(g.cultivation)}"></meter></label>
        <label>道心　${pct(g.heart)} · ${esc(g.heartName)}<meter min="0" max="100" value="${pct(g.heart)}"></meter></label></div></div>
    </header>
    <div class="xy-dual">
      <section class="folio-paper xy-stack">${workHeading('壹','天堑审查',g.kind)}
        <ul class="xy-checks">${g.checks.map(c => `<li class="xy-${esc(c.status)}"><b>${c.status === 'ok' ? '✓' : c.status === 'bad' ? '！' : '◇'}</b>${esc(c.text)}</li>`).join('')}</ul>
        ${g.recipeId ? action(`data-guard-recipe="${esc(g.recipeId)}"`,`前往丹房查看丹方${g.pill ? ' · '+g.pill : ''}`) : ''}
        <div class="xy-signs"><h4>天道签运</h4><p>绝　›　大凶　›　平　›　中吉　›　大吉</p><p>${esc(g.advice)}</p>
          <p>道心达到五十一或七十六，可为冲关增添底气。主丹与法则等前置条件仍须满足。</p></div>
      </section>
      <section class="folio-paper xy-stack">${workHeading('贰','洞天护法筹备','三项可自由组合。阵法依据护园禁制与四殿共鸣。')}
        ${locked ? `<p class="xy-good">本轮已有筹备，所选物资已留用。可在预存玉简查看或撤销。</p>
          <dl class="xy-facts">${line('阵法',esc(g.arrays.find(a=>a.level===plan.level)?.name || '未开启'))}
          ${line('阵基耗石',cost(plan.costLow))}${line('定志',esc(plan.aid || '未取用'))}
          ${line('预计道心',pct(g.heart+plan.heart)+' / 100')}${line('护道人',esc(plan.guard || '未邀约'))}
          ${plan.reserve ? line('留用主丹',esc(plan.reserve)) : ''}</dl>` : `
        ${select('dy-guard-level','启阵隔绝外邪',option(0,'暂不开阵',ui.guardLevel)+g.arrays.map(a => option(a.level,`${a.name} · ${formatStoneCost(a.costLow)}`,ui.guardLevel)).join(''),locked)}
        ${select('dy-guard-aid','凝神定志 · 取一份',option('',g.aids.length ? '暂不取用' : '暂无可用灵茶或辅助丹',ui.guardAid)+g.aids.map(a => option(a.name,`${a.name} · 道心 +${a.heart}`,ui.guardAid)).join(''),locked || !g.aids.length)}
        ${select('dy-guard-person','邀约护道人 · 道侣或好感达到七十一的友人',option('',g.guards.length ? '暂不邀约' : '暂无可邀护道人',ui.guardPerson)+g.guards.map(p=>option(p.name,[p.name,p.source,p.realm,p.score].filter(Boolean).join(' · '),ui.guardPerson)).join(''),locked || !g.guards.length)}
        <dl class="xy-facts">${line('阵基耗石',cost(array?.costLow))}${line('预计道心',(g.heart > 0 ? pct(Number(g.heart)+(aid?.heart || 0)) : 0)+' / 100')}</dl>`}
        <p>筹备随下轮执行。主丹须在实际冲关时服用，请在正文说明冲关意图与护道人是否出手。</p>
        ${error ? `<small>${esc(error)}</small>` : ''}
        ${action('data-submit-guard="1"','✦ 预存护道冲关筹备',locked || !!error,'gold')}
      </section>
    </div></article>`;
}

// Read the current selection again on submission. A stale click must never apply to a different item or event.
export function featureOperation(ctx,ui,button) {
  const {state,stat} = ctx, d = button.dataset;
  if (d.sell) {
    if (d.item !== ui.marketItem) throw new Error('所选原物已变动，请重新核价。');
    return makeSale(state,stat,saleOptions(ui,d.sell));
  }
  if (d.submitGuard) return makeGuard(state,stat,guardOptions(ui));
  if (d.invite !== undefined) return makeSeat(state,stat,{hall:ui.featureDialog,name:d.invite});
  if (d.choice !== undefined) return makeChoice(state,stat,{id:d.eventId,choice:d.choice});
  return null;
}

export function updateFeatureInput(ui,input) {
  switch(input.id) {
    case 'dy-market-filter': ui.marketFilter=input.value; ui.marketItem=''; ui.marketQty=1; break;
    case 'dy-market-item': ui.marketItem=input.value; ui.marketQty=1; break;
    case 'dy-market-qty': ui.marketQty=input.value; break;
    case 'dy-guard-level': ui.guardLevel=Number(input.value); break;
    case 'dy-guard-aid': ui.guardAid=input.value; break;
    case 'dy-guard-person': ui.guardPerson=input.value; break;
    default: return false;
  }
  return true;
}

