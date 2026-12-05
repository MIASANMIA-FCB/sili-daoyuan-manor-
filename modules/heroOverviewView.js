/** 道主玉册 · 仅使用引擎的结算投影。 */
import { HALL_FACILITY_SLOTS, MANOR_RESONANCE, getBuildingTierInfo } from '../core/manorData.js';
import { GONGFA_DOMAINS } from '../core/gongfaEngine.js';
import { seated } from '../core/hallCompanionEngine.js';
import { resolveUserPortrait } from './portraitManager.js';
import { esc } from './facilityUpgradeView.js';
import { getHomeArtUrl, getSealIconUrl } from './assetRegistry.js';
function polarPoint(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

/**
 * 构建五维百艺天命罗盘 SVG 动态雷达图
 */
function renderFiveDimensionRadar(ctx) {
  const { state, bonuses, craftSync } = ctx;
  const cx = 120;
  const cy = 120;
  const maxR = 79;

  const dims = [
    {
      label: '灵植培育',
      valText: `+${bonuses.fieldGrowthPct}%`,
      score: Math.min(100, Math.max(14, Math.round(18 + bonuses.fieldGrowthPct * 0.22 + state.unlockedCount * 4))),
      angle: 0,
    },
    {
      label: '丹道造诣',
      valText: `${craftSync.alchemy.targetMvu}%`,
      score: Math.min(100, Math.max(12, craftSync.alchemy.targetMvu)),
      angle: 72,
    },
    {
      label: '器道神工',
      valText: `${craftSync.forge.targetMvu}%`,
      score: Math.min(100, Math.max(12, craftSync.forge.targetMvu)),
      angle: 144,
    },
    {
      label: '万灵御兽',
      valText: `${bonuses.activePets.length}/${bonuses.maxPetSlots}席`,
      score: Math.min(
        100,
        Math.max(
          14,
          Math.round(
            16 +
              bonuses.maxPetSlots * 8 +
              bonuses.petSpeedBonusPct * 0.25 +
              (bonuses.root.bonuses.petSpeedPct || 0) * 0.4,
          ),
        ),
      ),
      angle: 216,
    },
    {
      label: '洞天底蕴',
      valText: `${bonuses.manorLv}阶共鸣`,
      score: Math.min(100, Math.max(16, bonuses.manorLv * 18 + (bonuses.gongfa?.totalLearned || 0) * 4)),
      angle: 288,
    },
  ];

  const poly = (f) =>
    dims
      .map((d) =>
        polarPoint(cx, cy, maxR * f(d), d.angle)
          .map((x) => x.toFixed(2))
          .join(','),
      )
      .join(' ');
  const edge = (r, d) => polarPoint(cx, cy, r, d.angle);
  return `<div class="folio-radar">
  <svg class="ov-radar-svg" viewBox="0 0 240 240" role="img" aria-label="五维百艺相对评分，轴序从灵植顺时针排列。下方列有实际值。">
    <defs><radialGradient id="dyChartJade"><stop stop-color="#b7eed7" stop-opacity=".46"/><stop offset="1" stop-color="#508877" stop-opacity=".25"/></radialGradient></defs>
    <circle cx="${cx}" cy="${cy}" r="107" fill="none" stroke="#b6a277" stroke-opacity=".5"/>
    ${Array.from({ length: 60 }, (_, i) => {
      const [x, y] = polarPoint(cx, cy, 107, i * 6),
        [u, v] = polarPoint(cx, cy, i % 5 ? 105 : 101, i * 6);
      return `<path d="M${x} ${y}L${u} ${v}" stroke="#b6a277" stroke-opacity=".65"/>`;
    }).join('')}
    ${[0.25, 0.5, 0.75, 1].map((n) => `<polygon points="${poly(() => n)}" fill="none" stroke="#809d91" stroke-opacity=".3"/>`).join('')}
    ${dims
      .map((d) => {
        const [x, y] = edge(maxR, d);
        return `<path d="M120 120L${x} ${y}" stroke="#86a493" stroke-opacity=".4" stroke-dasharray="2 4"/>`;
      })
      .join('')}
    <polygon class="folio-polygon" points="${poly((d) => d.score / 100)}" fill="url(#dyChartJade)" stroke="#a7e3c9" stroke-width="2.5"/>
    ${dims
      .map((d) => {
        const [x, y] = edge((maxR * d.score) / 100, d),
          [a, b] = edge(91, d);
        return `<circle cx="${x}" cy="${y}" r="3.2" stroke="#354d47" fill="#eed39e"/><text x="${a}" y="${b + 4}" text-anchor="middle" fill="#ecd7b3" font-size="13">${esc(d.label[0])}</text>`;
      })
      .join('')}
  </svg>
  <dl class="folio-axis">${dims.map((d) => `<div><dt>${esc(d.label)}</dt><dd>${esc(d.valText)}</dd></div>`).join('')}</dl>
</div>`;
}

const sourceNames = {
  base: '本体',
  building: '殿宇',
  resonance: '共鸣',
  facilities: '设施',
  root: '灵根',
  gongfa: '功法',
  pets: '灵宠',
  innate: '先天福地',
  companion: '伴修',
};
const colors = {
  base: '#c5c5ad',
  building: '#ceac72',
  resonance: '#ba9db5',
  facilities: '#93b1c0',
  root: '#88baa7',
  gongfa: '#d19c80',
  pets: '#bbbf84',
  innate: '#edcf91',
  companion: '#8acdcf',
};
const chapter = (n, title, detail = '') =>
  `<header class="folio-heading"><span>${n}</span><div><h3>${title}</h3>${detail ? `<p>${detail}</p>` : ''}</div></header>`;
function breakdown(title, total, values, cap) {
  const parts = Object.entries(values).filter(([k, v]) => sourceNames[k] && Number(v) > 0),
    sum = parts.reduce((n, [, v]) => n + Number(v), 0);
  const denom = Math.max(cap || total, sum, 1),
    reached = cap === 99 && total >= cap;
  return `<section class="folio-source"><header><h4>${title}</h4><b>${total}%${reached ? '<small>已封顶</small>' : ''}</b></header>
 <div class="folio-strip" aria-hidden="true">${parts.map(([k, v]) => `<i style="width:${(v / denom) * 100}%;background:${colors[k]}"></i>`).join('')}</div>
 <ul>${parts.length ? parts.map(([k, v]) => `<li><i style="background:${colors[k]}"></i>${sourceNames[k]} <b>+${Number(v)}%</b></li>`).join('') : '<li>尚无加成</li>'}</ul></section>`;
}
function craft(title, id, skill, rate, detail) {
  const value = Math.max(0, Math.min(100, Number(skill.熟练度) || 0));
  return `<article class="folio-craft ${id}"><div class="folio-ring"><svg class="ov-ring-svg" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" fill="none" stroke="#2e4948" stroke-width="4"/><circle cx="50" cy="50" r="44" fill="none" stroke="${id === 'alchemy' ? '#dbba7f' : '#9bd4c1'}" stroke-width="4" pathLength="100" stroke-dasharray="${value} 100" transform="rotate(-90 50 50)"/></svg><div><b>${value}</b><small>熟练度</small></div></div>
 <div><div class="folio-eyebrow">${esc(skill.阶级 || '未入门')}</div><h4>${title}</h4><p>成功率 ${rate}% · 累计 ${Number(skill.次数) || 0} 次</p><small>${detail}</small></div></article>`;
}
function companionSources(ctx) {
  const halls = {field:'灵药园',alchemy:'炼丹房',forge:'炼器房',pets:'灵宠房'};
  const entries = Object.entries(halls).map(([id,title])=>{
    const p = seated(ctx.state,ctx.stat,id);
    if (!p) return '';
    const status = p.presence === 'remote' ? '远游留韵 · 半效' : p.presence === 'paused' ? '调息暂歇' : '在席协理';
    return `<article><h4>${title} · ${esc(p.name)}</h4>
      <small>${esc(p.specialty)} · ${status}</small><p>${esc(p.effect)}</p></article>`;
  }).join('');
  if (!entries) return '';
  return `<section class="folio-paper">${chapter('肆','四殿伴修','以下为各席贡献，已计入对应收益。双丹、护药与护材各以 85% 为限。')}
    <div class="xy-folio-seats">${entries}</div></section>`;
}
export function renderHeroCompassTab(ctx) {
  const { hero, bonuses: b, craftSync: c } = ctx,
    bd = b.breakdown;
  const name = String(hero.姓名 || '道友'),
    realm = String(hero.境界 || '玄天界修士').split('（')[0],
    avatar = resolveUserPortrait(name);
  const passives = [
    ['每轮回灵', `+${b.heroMpFeedPerTurn}`],
    ['神识 / 道心', `+${b.heroSpiritFeedPerTurn} / +${b.heroHeartFeedPerTurn}`],
    ['法宝损耗', `−${b.forgeRepairPerTurn}%/轮`],
    ['灵宠自养', `+${b.petTurnGrowth} 修 / +${b.petTurnFavor} 亲`],
  ];
  return `<article class="jade-folio"><header class="folio-cover"><img class="folio-cover-art" alt="" src="${getHomeArtUrl('compass')}"><div class="folio-cover-ink"></div>
 <button type="button" class="folio-avatar" data-edit-portrait="${esc(name)}" aria-label="更换${esc(name)}的立绘"><b aria-hidden="true">${esc(Array.from(name)[0])}</b>${avatar ? `<img alt="" src="${esc(avatar)}">` : ''}</button>
 <div class="folio-cover-text"><div class="folio-eyebrow"><img class="folio-seal" src="${getSealIconUrl('hero')}" alt=""> 道主玉册　／　上卷</div><h2>${esc(name)}</h2><p>${esc(realm)} · ${esc(MANOR_RESONANCE[b.manorLv - 1]?.title || '初辟洞天')}</p></div></header>
 <dl class="folio-passives">${passives.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
 <div class="folio-grid"><section class="folio-paper">${chapter('壹', '五维百艺', '罗盘绘相对强弱，旁列实际数值。')}${renderFiveDimensionRadar(ctx)}</section>
 <section class="folio-paper">${chapter('贰', '丹器修业', '环上记熟练度，满百随结算晋阶。')}
 ${craft('丹道修业', 'alchemy', hero.炼丹 || {}, c.alchemy.targetMvu, `丹纹 +${b.alchemyQualityPct}% · 双丹 ${b.alchemyDoublePillChance}% · 护药 ${b.alchemyProtectHerbChance}%`)}
 ${craft('器道修业', 'forge', hero.炼器 || {}, c.forge.targetMvu, `温养 −${b.forgeRepairPerTurn}%/轮 · 失败护材 ${b.forgeProtectMatChance}%`)}</section></div>
 <section class="folio-paper">${chapter('叁', '收益来源', '色条与图例逐项对应，成功率上限为 99%。')}<div class="folio-breakdowns">
 ${breakdown('炼丹成功率', c.alchemy.targetMvu, { base: c.alchemy.intrinsicBase, ...bd.alchemy }, 99)}
 ${breakdown('炼器成功率', c.forge.targetMvu, { base: c.forge.intrinsicBase, ...bd.forge }, 99)}
 ${breakdown('灵田生长加速', b.fieldGrowthPct, bd.fieldGrowth, 220)}
 ${breakdown('灵植珍稀变异', b.fieldMutatePct, bd.fieldMutate, 100)}</div></section>${companionSources(ctx)}</article>`;
}
export function renderHeroRootsAndManorTab(ctx, uiState) {
  const { state, bonuses: b } = ctx,
    r = b.root,
    res = MANOR_RESONANCE[b.manorLv - 1],
    next = MANOR_RESONANCE[b.manorLv];
  const roots = r.entries
    .map(
      (
        e,
      ) => `<article class="folio-root ${e.isMain ? 'main' : 'sub'}"><div class="folio-eyebrow">${e.isMain ? '主脉　100%' : '副脉　70%'} <span>${esc(e.grade.label)}</span></div>
 <h4>${esc(e.title)}</h4><p>${esc(e.hallLabel)} · ${e.grade.mult.toFixed(1)} × ${e.isMain ? '1.0' : '0.7'} = ${Number(e.effMult)}</p>
 <p class="folio-math">${esc(e.formulaText)}</p><strong>${e.isUseful ? esc(e.effectText) : '无仙庄加成 · 0'}</strong></article>`,
    )
    .join('');
  const domains = GONGFA_DOMAINS.map((d) => {
    const f = b.gongfa?.active?.[d.id];
    return `<article class="folio-domain"><img src="${getSealIconUrl(d.id)}" alt=""><div><div class="folio-eyebrow">${esc(d.label)}</div><h4>${f ? esc(f.name) : '未激活'}</h4>
 ${f ? `<p>${esc(f.grade.label)} · ${esc(f.mastery.stageLabel)} · 熟练度 ${Number(f.mastery.prof)}/100 · 发挥 ${Math.round(f.mastery.effectiveMult * 100)}%</p><div class="gauge-track"><div class="gauge-fill" style="width:${Math.min(100, Math.max(0, f.mastery.prof))}%"></div></div><p>${esc(f.briefText)}</p>${f.values.perkName ? `<p>${f.values.perkUnlocked ? '已激活' : '大成解锁'} · ${esc(f.values.perkName)}　${esc(f.values.perkDesc)}</p>` : ''}${f.mastery.prof >= 99 && f.mastery.stageKey !== 'perfected' ? '<small>已至瓶颈，可在正文中突破</small>' : ''}` : `<p>${esc(d.emptyHint)}</p>`}</div></article>`;
  }).join('');
  const halls = [
    ['field', '灵药园'],
    ['alchemy', '炼丹房'],
    ['forge', '炼器房'],
    ['pets', '灵宠房'],
  ]
    .map(([id, label]) => {
      const lv = state.buildings[id],
        tier = getBuildingTierInfo(id, lv),
        eq = (HALL_FACILITY_SLOTS[id] || []).map((s) => state.facilities?.[id]?.[s.id]?.equipped).filter(Boolean);
      return `<div class="folio-hall"><img src="${getSealIconUrl(id)}" alt=""><div><h4>${label} · Lv.${lv} ${esc(tier.name)}</h4><p>${esc(tier.bonusText)}</p>${eq.length ? `<small>镇殿原物　${eq.map((x) => `${esc(x.name)}（${esc(x.tier)} 阶）`).join('、')}</small>` : ''}</div><button type="button" class="pill-btn" data-jump-hall="${id}">入殿 ›</button></div>`;
    })
    .join('');
  return `<article class="jade-folio"><header class="folio-title"><div class="folio-eyebrow">道主玉册　／　中卷</div><h2>灵根命格</h2><p>主脉十成，副脉七成。逐条查阅品阶与百艺所得。</p>
 <p>${ctx.accessMode?.isGolden ? '真·种田流 · 生长加快 15%，成丹与成器各加 5 个百分点。' : ctx.accessMode?.isOrdinary ? '种田流 · 额外丰产率加 15 个百分点，怀璧易招窥伺。' : '后天洞府 · 建设与催熟耗石为常价的 1.25 倍。'}</p></header>
 <section class="folio-paper">${chapter('壹', '主副灵根', '天 ×2.5　地 ×2.0　玄 ×1.5　黄 ×1.0　凡 ×0.6　废 ×0.3')}<div class="folio-roots">${roots || '<p>尚未探明灵根。</p>'}</div>
 ${r.loreText ? `<button class="folio-lore-btn" data-toggle-root-lore="1" type="button" aria-expanded="${Boolean(uiState.rootLoreOpen)}">${uiState.rootLoreOpen ? '收起' : '展开'}灵根设定原文 ${uiState.rootLoreOpen ? '▴' : '▾'}</button>${uiState.rootLoreOpen ? `<blockquote>${esc(r.loreText)}</blockquote>` : ''}` : ''}</section>
 <section class="folio-paper">${chapter('贰', '百艺护道', `已习 ${b.gongfa?.totalLearned || 0} 类专精功法`)}<div class="folio-domains">${domains}</div></section>
 <section class="folio-paper">${chapter('叁', '庄园总阶共鸣', esc(res?.title || ''))}<p>${esc(res?.desc || '')}</p><p>${next ? `四殿齐达 Lv.${next.lv}，晋升「${esc(next.title)}」。` : '已达太初道域极境。'}</p>${halls}</section></article>`;
}
