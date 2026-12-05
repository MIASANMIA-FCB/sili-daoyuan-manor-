// 玄天仙庄 v1.7.1 · 五殿工作台。视图从预存投影读取，所有写入由 HUD 统一分发。
import {
  BREAKTHROUGH_RECIPES,
  GIFT_TEMPLATES,
  HALL_FACILITY_SLOTS,
  PLOT_SPIRIT_LEVELS,
  PLOT_UNLOCK_COSTS,
  describeFacilitySlotEffect,
  detectHerbTier,
  formatTierLabel,
  getHerbAccelerateCost,
} from '../core/manorData.js';
import { applyManorCostMultiplier, formatStoneCost, getSlotEffectiveTier } from '../core/manorState.js';
import { getHallRootBadges } from '../core/spiritRootEngine.js';
import { stripItemTag } from '../core/itemTagParser.js';
import { getCachedAppraisal } from '../core/marketEngine.js';
import { isPlantableItem, renderHerbSvg } from './herbIcons.js';
import { resolveEntityPortrait } from './portraitManager.js';
import { esc, renderWorkMast, workHeading } from './facilityUpgradeView.js';

const qtyOf = (obj) => Math.max(0, Number(obj?.数量) || 0);
const percent = (n) => Math.max(0, Math.min(100, Number(n) || 0));
// 混合品级只在两种灵石之间换行，避免窄屏将同一品级的数字和名称拆开。
const costLabel = (cost) =>
  formatStoneCost(cost)
    .split(/\s+/)
    .map((part) => `<span class="mw-unit">${esc(part)}</span>`)
    .join(' ');
const formAction = (attrs, text, kind = '', disabled = false) =>
  `<button type="button" class="mw-action${kind ? ` mw-action-${kind}` : ''}" ${attrs}${disabled ? ' disabled' : ''}>${esc(text)}</button>`;
const empty = (text) => `<p class="mw-empty">${esc(text)}</p>`;
const meter = (value, gold = false) =>
  `<div class="mw-meter${gold ? ' mw-gilt' : ''}" aria-hidden="true"><i style="width:${percent(value)}%"></i></div>`;
const book = (hall, contents) => `<div class="mw-book mw-${hall}">${contents}</div>`;
const panel = (inner) => `<section class="mw-panel mw-panel-body">${inner}</section>`;
const svg = (d, extra = '') =>
  `<svg class="mw-symbol ${extra}" aria-hidden="true" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const sproutGlyph = svg(
  '<path d="M20 33V19m0 5C12 24 8 17 9 12c7 0 12 5 11 12Zm0-5C20 10 25 7 32 7c0 7-4 13-12 12ZM8 32c7-5 17-5 24 0"/>',
);
const hillGlyph = svg('<path d="m3 30 10-12 5 6L26 12l11 18M8 33h24"/><circle cx="11" cy="10" r="2.5"/>');
const plotCost = applyManorCostMultiplier;
const unlockPrice = (idx, b) =>
  plotCost(PLOT_UNLOCK_COSTS[idx] ?? 10000, b.costMultiplier, b.root.bonuses.unlockDiscountPct);
function sources(b, hall) {
  const roots = getHallRootBadges(b.root, hall),
    gf = b.gongfa?.active?.[hall];
  if (!roots.length && !gf) return '';
  return `<div class="mw-affinity">${roots.length ? `<span>灵根 · ${esc(roots.map((r) => r.label).join('、'))}</span>` : ''}${gf ? `<span>功法 · ${esc(gf.grade.label)} ${esc(gf.name)}</span>` : ''}</div>`;
}

export function renderFieldWorkspace({ state, stat, bonuses: b }) {
  const ripe = state.plots.filter(
    (p, i) => i < state.unlockedCount && p.herb && p.herb.stage >= p.herb.maxStage,
  ).length;
  const plots = state.plots
    .map((p, i) => {
      const locked = i >= state.unlockedCount,
        h = p.herb,
        next = i === state.unlockedCount;
      const sp = PLOT_SPIRIT_LEVELS[(p.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
      const ready = !locked && h && h.stage >= h.maxStage;
      const status = locked
        ? next
          ? '可开垦'
          : '未开垦'
        : !h
          ? '待播种'
          : ready
            ? h.mutated
              ? '变异成熟'
              : '可采收'
            : h.plantedThisTurn
              ? '本轮待播'
              : `成长 ${Number(h.stage) || 0}/${Number(h.maxStage) || 0} 轮`;
      const level = locked ? '荒壤' : `${sp.name}品`;
      return `<button type="button" class="mw-plot ${locked ? (next ? 'is-next' : 'is-locked') : ready ? 'is-ready' : h ? 'is-grown' : 'is-idle'}" data-open-plot-modal="${i}" aria-label="${esc(`${p.name}灵田，${h && !locked ? h.name + '，' : ''}${status}`)}">
      <span class="mw-plot-top"><strong>${esc(p.name)}${p.pendingNew ? ' · 新' : ''}</strong><small>${esc(level)}</small></span>
      <span class="mw-plot-art">${locked ? hillGlyph : h ? renderHerbSvg(h.name, h.desc, ready, 46, state) : sproutGlyph}</span>
      <span class="mw-plot-name">${esc(locked ? (next ? '开垦灵田' : '未开垦') : h ? h.name : '播种灵植')}</span>
      ${!locked && h ? meter((h.stage / Math.max(1, h.maxStage)) * 100, ready) : ''}
      <span class="mw-plot-status">${locked ? costLabel(unlockPrice(i, b)) : esc(!h ? `生长 ×${sp.growth}` : status)}</span></button>`;
    })
    .join('');
  return book(
    'field',
    renderWorkMast('field', state, [
      ['已垦', `${state.unlockedCount}/9`],
      ['生长', `+${b.fieldGrowthPct}%`],
      ['变异', `+${b.fieldMutatePct}%`],
      ['丰产', `+${b.fieldYieldBonusPct}%`],
    ], stat) +
      panel(
        `<div class="mw-between">${workHeading('壹', '九亩药畦', '点选田块查看灵力、作物与可用操作。')}${ripe ? formAction('data-harvest-all="1"', `一键预存采收 · ${ripe} 株`, 'gold') : ''}</div><div class="mw-plot-grid">${plots}</div>${sources(b, 'field')}`,
      ),
  );
}

function dialog(kind, kicker, title, inner) {
  const name = kind === 'feed' ? 'feed' : 'plot';
  return `<section class="swap-box mw-dialog" role="dialog" aria-modal="true" aria-labelledby="mw-${name}-dialog-title">
    <header class="mw-dialog-head"><div><span class="mw-kicker">${esc(kicker)}</span><h3 id="mw-${name}-dialog-title">${esc(title)}</h3></div>
    <button type="button" class="mw-close" data-close-${name}-modal="1" aria-label="关闭">×</button></header>
    <div class="mw-dialog-body">${inner}</div></section>`;
}

function bagRow(name, obj, attrs, label, state = null) {
  const cached = state ? getCachedAppraisal(state, 'bag', name, obj) : null;
  const tier = cached?.tier ? Math.max(1, Math.min(9, Math.round(Number(cached.tier)))) : detectHerbTier(name, obj.描述);
  return `<article class="mw-stock-row">${renderHerbSvg(name, obj.描述, false, 42, state)}<div><h4>${esc(name)}</h4><span>${formatTierLabel(tier)} · 可用 ${qtyOf(obj)} 份</span><p>${esc(stripItemTag(obj.描述 || ''))}</p></div>${formAction(attrs, label, 'gold')}</article>`;
}

export function renderPlotActionModal({ stat, state, bonuses: b }, ui) {
  const i = ui.plotModalId;
  if (i === null || i === undefined || !state.plots[i]) return '';
  const p = state.plots[i],
    bag = stat?.主角?.储物袋 || {};
  if (i >= state.unlockedCount) {
    const next = i === state.unlockedCount;
    return dialog(
      'plot',
      '灵药园 · 垦田',
      `${p.name}灵田`,
      `<div class="mw-callout">${hillGlyph}<div><h4>荒壤未垦</h4><p>${next ? '预存后可立即播种，灵石随下一轮正文结算。' : `请先开垦${esc(state.plots[state.unlockedCount]?.name || '')}灵田。`}</p></div></div>
      ${next ? formAction(`data-unlock-plot="${i}"`, `预存开垦 · ${formatStoneCost(unlockPrice(i, b))}`, 'gold') : ''}`,
    );
  }
  const sp = PLOT_SPIRIT_LEVELS[(p.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0],
    next = PLOT_SPIRIT_LEVELS[p.spiritLv || 1];
  const refine = next
    ? formAction(
        `data-upg-plot-sp="${i}"`,
        `提纯至${next.name}品 · ${formatStoneCost(plotCost(next.cost, b.costMultiplier, b.root.bonuses.spiritCostDiscountPct))}`,
      )
    : '<span class="mw-origin">灵力已至仙品</span>';
  const h = p.herb;
  if (h) {
    const ready = h.stage >= h.maxStage,
      tier = h.tier || detectHerbTier(h.name, h.desc);
    return dialog(
      'plot',
      `${p.name}药畦 · ${sp.name}品灵壤`,
      h.name,
      `<div class="mw-callout">${renderHerbSvg(h.name, h.desc, ready, 64, state)}
      <div><h4>${formatTierLabel(tier)}灵植${h.mutated ? ' · 变异极品' : ''}</h4><p>${h.plantedThisTurn ? '本轮预存播种 · ' : ''}生长 ${Number(h.stage) || 0} / ${Number(h.maxStage) || 0} 轮 · 地力 Lv.${sp.lv}/5</p>${state.eventState?.dew === p.id ? '<p>紫气甘露 · 下次变异判定提高十个百分点。</p>' : ''}${meter((h.stage / Math.max(1, h.maxStage)) * 100, ready)}</div></div>
      <div class="mw-actions">${ready ? formAction(`data-harvest-plot="${i}"`, '预存采收入袋', 'gold') : formAction(`data-accel-plot="${i}"`, `预存催熟一轮 · ${formatStoneCost(plotCost(getHerbAccelerateCost(tier), b.costMultiplier, b.fieldAccelDiscountPct))}`, 'gold')}
      ${refine}${formAction(`data-uproot-plot="${i}"`, '预存铲除', 'warn')}</div>`,
    );
  }
  const items = Object.entries(bag).filter(([k, v]) => qtyOf(v) > 0 && isPlantableItem(k, v, state));
  const shown = items.filter(([k]) => !ui.seedSearch || k.includes(ui.seedSearch));
  return dialog(
    'plot',
    `${p.name}药畦 · ${sp.name}品灵壤`,
    '选择灵植播种',
    `<div class="mw-between"><p>灵力倍率 ×${sp.growth}。每次预扣袋内原物一份。</p>${refine}</div>
    <label class="mw-input"><span>检索灵植</span><input type="search" id="dy-seed-search" value="${esc(ui.seedSearch || '')}" autocomplete="off" placeholder="输入草木名称" /></label>
    <div class="mw-stock-list">${
      shown.length
        ? shown
            .map(([k, v]) => bagRow(k, v, `data-plant-item="${esc(k)}" data-plant-plot="${i}"`, '预存播种', state))
            .join('')
        : empty(
            items.length ? '没有找到相符的灵植，请换一个名称。' : '储物袋里还没有可种植的灵草、灵果或种子。',
          )
    }</div>`,
  );
}
function bagQty(bag, name) {
  if (qtyOf(bag[name])) return qtyOf(bag[name]);
  const hit = Object.entries(bag).find(([k, v]) => qtyOf(v) > 0 && (k.includes(name) || name.includes(k)));
  return hit ? qtyOf(hit[1]) : 0;
}

function craftHead(hall, ctx, skill) {
  const b = ctx.bonuses,
    isAlch = hall === 'alchemy',
    sync = ctx.craftSync?.[hall],
    br = b.breakdown[hall];
  const rate = sync?.targetMvu ?? Math.min(99, Number(skill.成功率 || 0)),
    d = sync?.delta || 0;
  const facts = [
    [isAlch ? '成丹率' : '成器率', `${rate}%`],
    isAlch ? ['丹纹', `+${b.alchemyQualityPct}%`] : ['每轮温养', `-${b.forgeRepairPerTurn}%`],
  ];
  if (isAlch && b.alchemyDoublePillChance > 0) facts.push(['双丹', `${b.alchemyDoublePillChance}%`]);
  if (isAlch && b.alchemyProtectHerbChance > 0) facts.push(['护药', `${b.alchemyProtectHerbChance}%`]);
  if (!isAlch && b.forgeProtectMatChance > 0) facts.push(['护材', `${b.forgeProtectMatChance}%`]);
  const fire = ctx.state.eventState?.fire === hall;
  const mentor = isAlch ? b.breakdown.companion?.alchemyMentorExp : b.breakdown.companion?.forgeMentorExp;
  if (fire) facts.unshift(['火脉 · 下炉', `${Math.min(99, rate + 8)}%`]);
  const parts = [
    ['本体', sync?.intrinsicBase || 0],
    [isAlch ? '丹房' : '器房', br.building],
    ['共鸣', br.resonance],
    ['设施', br.facilities],
    ['灵根', br.root],
    [isAlch ? '丹诀' : '器典', br.gongfa],
    ['先天福地', br.innate || 0],
    ['伴修', br.companion || 0],
  ];
  return (
    renderWorkMast(hall, ctx.state, facts, ctx.stat) +
    `<div class="mw-skill-ledger"><div class="mw-between"><strong>${esc(skill.阶级 || '未入门')}</strong>
     <span>熟练 ${Number(skill.熟练度) || 0}/100 <i>·</i> 炼制 ${Number(skill.次数) || 0} 次</span></div>
     ${meter(skill.熟练度, true)}${mentor ? `<p data-mentor><strong>✦ 高阶指点</strong>　每次开炉熟练度 +${mentor}</p>` : ''}<p><b>成功率构成</b> ${parts.map(([n, v]) => `${n} ${Number(v) || 0}%`).join(' · ')}${d ? `<strong> · 待同步 ${d > 0 ? '+' : ''}${d}%</strong>` : ''}</p>${fire ? '<p>地肺火脉尚在。下一炉成功率临时增加八个百分点，上限 99%。</p>' : ''}${sources(b, hall)}</div>`
  );
}

function choiceMaterials(entries, picked, attribute) {
  if (!entries.length) return empty('储物袋中暂无可用于本次开炉的材料。');
  return `<div class="mw-picks">${entries
    .map(
      ([
        k,
        v,
      ]) => `<button type="button" class="mw-pick" ${attribute}="${esc(k)}" aria-pressed="${picked.includes(k)}">
    <i aria-hidden="true">${picked.includes(k) ? '✓' : '+'}</i><span>${esc(k)}</span><small>×${qtyOf(v)}</small></button>`,
    )
    .join('')}</div>`;
}

function namedCraft(hall, entries, picked, name) {
  const alch = hall === 'alchemy',
    attr = alch ? 'data-toggle-alch-mat' : 'data-toggle-forge-mat',
    id = alch ? 'dy-custom-pill-name' : 'dy-forge-name';
  return `<div class="mw-craft-form">${choiceMaterials(entries, picked, attr)}<label class="mw-input"><span>${alch ? '丹药名称' : '法宝名称'}</span>
    <input type="text" id="${id}" value="${esc(name || '')}" placeholder="${alch ? '如：培元丹' : '如：青莲灵剑'}" autocomplete="off" /></label>
    <div class="mw-between"><small>已选 ${picked.length} 种 · 每种预扣一份</small>
    ${formAction(alch ? 'data-start-custom-alchemy="1"' : 'data-start-forge="1"', alch ? '预存自由开炉' : '预存开炉锻器', 'gold', !picked.length)}</div></div>`;
}

export function renderAlchemyWorkspace(ctx, ui) {
  const hero = ctx.stat?.主角 || {},
    bag = hero.储物袋 || {},
    state = ctx.state;
  const selected = BREAKTHROUGH_RECIPES.find((r) => r.id === ui.selectedRecipeId) || BREAKTHROUGH_RECIPES[0];
  const recipes = BREAKTHROUGH_RECIPES.map(
    (
      r,
    ) => `<button class="mw-recipe" type="button" aria-pressed="${r.id === selected.id}" data-select-recipe="${r.id}">
      <small>${formatTierLabel(r.tier)}</small><strong>${esc(r.name)}</strong><span>${r.mainMats.every((m) => bagQty(bag, m) > 0) ? '主药齐备' : '待集主药'}</span></button>`,
  ).join('');
  const materialLines = (list, required) =>
    list
      .map((name) => {
        const q = bagQty(bag, name);
        return `<li><span>${esc(name)}</span><b class="${q ? 'mw-good' : required ? 'mw-lack' : ''}">${q ? `可用 ${q}` : required ? '缺主药' : '暂无'}</b></li>`;
      })
      .join('');
  const missing = selected.mainMats.filter((m) => bagQty(bag, m) <= 0);
  const items = Object.entries(bag).filter(
    ([k, v]) =>
      qtyOf(v) > 0 &&
      (isPlantableItem(k, v, state) || /(灵乳|灵髓|晶液|露|血|木屑|鳞粉|玄黄)/.test(k)) &&
      !/灵石|仙石|令牌|令$|丹$|丸$/.test(k),
  );
  const picked = (Array.isArray(ui.customAlchemyMats) ? ui.customAlchemyMats : []).filter(
    (m) => qtyOf(bag[m]) > 0,
  );
  const facilities = (HALL_FACILITY_SLOTS.alchemy || [])
    .slice(0, 2)
    .map((s) => {
      const f = state.facilities?.alchemy?.[s.id] || { tier: 1 },
        e = f.equipped,
        effTier = getSlotEffectiveTier(f),
        effectText = e ? describeFacilitySlotEffect('alchemy', s.id, effTier).summary : s.defaultDesc;
      return `<div><small>${esc(s.slotName)} · ${formatTierLabel(effTier)}</small><b>${esc(e?.name || s.defaultName)}</b><p>${esc(effectText)}</p></div>`;
    })
    .join('');
  return book(
    'alchemy',
    craftHead('alchemy', ctx, hero.炼丹 || {}) +
      panel(`${workHeading('壹', '突破丹方', '翻阅八阶丹方，择方查验主药与辅药。')}
    <div class="mw-recipe-layout"><div class="mw-recipes">${recipes}</div><article class="mw-prescription">
      <span class="mw-kicker">已选丹方 <i></i> ${formatTierLabel(selected.tier)}</span><h3>${esc(selected.name)}</h3><b>${esc(selected.realm)}</b><p>${esc(selected.note)}</p>
      <div class="mw-two"><div><h4>主药</h4><ul>${materialLines(selected.mainMats, true)}</ul></div><div><h4>辅药</h4><ul>${materialLines(selected.auxMats, false)}</ul></div></div>
      <p><b>出处</b> ${esc(selected.source)}</p><div class="mw-craft-foot"><p>${missing.length ? `尚缺${esc(missing.join('、'))}。` : '主药及已有辅药各预扣一份。'}</p>
      ${formAction(`data-start-alchemy="${selected.id}"`, '预存开炉炼丹', 'gold', missing.length > 0)}</div>
    </article></div>`) +
      panel(
        `${workHeading('贰', '自由开炉', '从储物袋择药，可为新丹命名。')}${namedCraft('alchemy', items, picked, ui.customPillName)}`,
      ) +
      panel(`${workHeading('叁', '炉火与丹鼎')}<div class="mw-tools">${facilities}</div>`),
  );
}

export function renderForgeWorkspace(ctx, ui) {
  const hero = ctx.stat?.主角 || {},
    bag = hero.储物袋 || {},
    art = Object.entries(hero.器物 || {});
  const items = Object.entries(bag).filter(
    ([k, v]) => qtyOf(v) > 0 && !/灵石|仙石|令牌|腰牌|玉牌|令$|丹$|丸$|散$|功法|秘籍|玉简|储物/.test(k),
  );
  const picked = (Array.isArray(ui.forgeSelectedMats) ? ui.forgeSelectedMats : []).filter(
    (m) => qtyOf(bag[m]) > 0,
  );
  return book(
    'forge',
    craftHead('forge', ctx, hero.炼器 || {}) +
      panel(
        `${workHeading('壹', '选材锻器', '点选袋中灵材，预存后随下一轮正文锻造。')}${namedCraft('forge', items, picked, ui.forgeTargetName)}`,
      ) +
      panel(`${workHeading('贰', '器灵温养', `每轮自动修复 ${ctx.bonuses.forgeRepairPerTurn}% 损耗，也可选定器物另行预存温养。`)}
      <div class="mw-objects">${
        art.length
          ? art
              .map(([n, v]) => {
                const wear = percent(v?.损耗度);
                return `<article class="mw-object"><div class="mw-between"><div><small>${esc(v?.等级 || '法器')}</small><h4>${esc(n)}</h4></div>${formAction(`data-temper-artifact="${esc(n)}"`, '预存温养')}</div>
          <p>${esc(stripItemTag(v?.描述 || '暂无器物描述'))}</p><div class="mw-gauge-label"><span>当前损耗</span><strong>${wear}%</strong></div>${meter(wear, true)}</article>`;
              })
              .join('')
          : empty('器物栏暂无器物，获得法器后可在此温养。')
      }</div>`),
  );
}

function portraitButton(name, entity) {
  const url = resolveEntityPortrait(name, entity),
    alt = esc(name);
  return `<button type="button" class="mw-portrait" data-edit-portrait="${alt}" aria-label="更换${alt}的立绘" title="更换立绘"><span aria-hidden="true">${esc(Array.from(name)[0] || '灵')}</span>${url ? `<img src="${esc(url)}" alt="${alt}" loading="lazy" decoding="async" />` : ''}
    <i aria-hidden="true">换绘</i></button>`;
}

export function renderPetsWorkspace({ stat, state, bonuses: b }) {
  const pets = Object.entries(stat?.灵宠 || {});
  const facts = [
    ['驻守', `${b.activePets.length}/${b.maxPetSlots}`],
    ['田间加速', `+${b.petSpeedBonusPct}%`],
  ];
  if (b.petFeedBoostPct > 0) facts.push(['投喂增益', `+${b.petFeedBoostPct}%`]);
  const cards = pets
    .map(([name, p]) => {
      const active = b.activePets.includes(name);
      return `<article class="mw-pet${active ? ' is-on' : ''}">${portraitButton(name, p)}<div class="mw-pet-info"><small>${active ? '驻守中' : '未驻守'} · ${esc(p?.种族 || '灵兽')}</small>
       <h4>${esc(name)}</h4><p>${esc(p?.境界 || '一阶')}</p><dl class="mw-pet-numbers">${[
         ['亲密', p?.亲密度],
         ['灵力', p?.灵力],
         ['修为', p?.修为],
       ]
         .map(([n, v]) => `<div><dt>${n}</dt><dd>${Number(v) || 0}</dd></div>`)
         .join('')}</dl>
       </div><div class="mw-pet-bottom"><p>${esc(p?.神通 || p?.性格 || '随侍左右，助益灵田生长。')}</p><div class="mw-actions">
       ${formAction(`data-toggle-pet="${esc(name)}"`, active ? '撤回驻守' : '派遣驻守', active ? '' : 'gold')}${formAction(`data-feed-pet="${esc(name)}"`, '投喂灵物')}</div></div></article>`;
    })
    .join('');
  return book(
    'pets',
    renderWorkMast('pets', state, facts, stat) +
      panel(`${workHeading('壹', '驻守灵契')}
       <div class="mw-seats">${Array.from({ length: b.maxPetSlots }, (_, i) => `<div class="${b.activePets[i] ? 'is-taken' : ''}"><small>灵席 ${String(i + 1).padStart(2, '0')}</small><strong>${esc(b.activePets[i] || '空席')}</strong></div>`).join('')}</div>
       ${sources(b, 'pets')}`) +
      panel(
        `${workHeading('贰', '契下灵宠', '轻触立绘可更换画像。')}${cards ? `<div class="mw-pets">${cards}</div>` : empty('尚未结契灵宠，结契后可在此驻守与投喂。')}`,
      ),
  );
}

export function renderPetFeedModal({ stat, state }, ui) {
  const pet = ui.feedPetName;
  if (!pet) return '';
  const edibles = Object.entries(stat?.主角?.储物袋 || {}).filter(
    ([k, v]) =>
      qtyOf(v) > 0 &&
      (isPlantableItem(k, v, state) || /(丹|丸|果|肉|乳|露|灵食|兽粮)/.test(k)) &&
      !/灵石|仙石/.test(k),
  );
  return dialog(
    'feed',
    '灵宠房 · 饲养',
    `投喂${pet}`,
    `<p>每次预扣一份灵物。下一轮正文结算后，将提升灵宠的亲密、灵力与修为。</p>
    <div class="mw-stock-list">${edibles.length ? edibles.map(([k, v]) => bagRow(k, v, `data-confirm-feed-pet="${esc(k)}"`, '预存投喂', state)).join('') : empty('储物袋里暂无可投喂的灵植、灵果或丹药。')}</div>`,
  );
}

export function giftRecipients(stat) {
  return [
      ...Object.entries(stat?.道侣 || {}).map(([n, o]) => ({
        key: `道侣:${n}`,
        name: n,
        role: '道侣',
        stat: '亲密',
        value: Number(o?.亲密 ?? 0),
        entity: o,
      })),
      ...Object.entries(stat?.人物 || stat?.NPC || {}).filter(([n]) => !Object.hasOwn(stat?.道侣 || {}, n)).map(([n, o]) => ({
        key: `人物:${n}`,
        name: n,
        role: o?.头衔 || o?.身份 || '人物',
        stat: '好感',
        value: Number(o?.好感 ?? o?.好感度 ?? 0),
        entity: o,
      })),
      ...Object.entries(stat?.灵宠 || {}).map(([n, o]) => ({
        key: `灵宠:${n}`,
        name: n,
        role: '灵宠',
        stat: '亲密',
        value: Number(o?.亲密度 ?? 0),
        entity: o,
      })),
    ];
}

export function renderGiftWorkspace({ stat, state }, ui) {
  const bag = stat?.主角?.储物袋 || {}, people = giftRecipients(stat);
  // Keep the chosen identity stable even when the host removes or reorders contacts.
  if (!ui.giftRecKey && people.length) ui.giftRecKey = people[0].key;
  const rec = people.find((r) => r.key === ui.giftRecKey),
    items = Object.entries(bag).filter(([k, v]) => qtyOf(v) > 0 && !/灵石|仙石/.test(k));
  if (!ui.giftItemKey && items.length) ui.giftItemKey = items[0][0];
  const item = items.find(([k]) => k === ui.giftItemKey)?.[0] || '',
    available = item ? qtyOf(bag[item]) : 1;
  const qty = Math.max(1, Math.min(available, Math.floor(Number(ui.giftQty) || 1))),
    mood = ui.giftMood || (rec && rec.value < 0 ? 'evil' : rec && rec.value >= 40 ? 'friendly' : 'neutral');
  const pool = GIFT_TEMPLATES[mood] || GIFT_TEMPLATES.neutral,
    n = (((ui.giftVariantIdx || 0) % pool.length) + pool.length) % pool.length;
  const draft = ui.giftDraftDirty
    ? ui.giftDraftText
    : pool[n]
        .replace(/×\{qty\}/g, '')
        .replace(/\{target\}/g, () => rec?.name || '道友')
        .replace(/\{item\}/g, () => item || '灵物')
        .replace(/\{qty\}/g, String(qty));
  const peopleList = people
    .map(
      (
        r,
      ) => `<article class="mw-guest${r.key === rec?.key ? ' is-selected' : ''}">${portraitButton(r.name, r.entity)}
     <button type="button" data-pick-rec="${esc(r.key)}" aria-pressed="${r.key === rec?.key}"><strong>${esc(r.name)}</strong><span>${esc(r.role)}</span><small>${esc(r.stat)} ${esc(r.value)}</small></button></article>`,
    )
    .join('');
  return book(
    'gift',
    renderWorkMast('gift', state) +
      `<div class="mw-gift-layout">` +
      panel(`${workHeading('壹', '亭中来客', '点选姓名递帖，点选画像换绘。')}
    ${peopleList ? `<div class="mw-guests">${peopleList}</div>` : empty('暂无可赠礼的道侣、人物或灵宠。')}`) +
      panel(`${workHeading('贰', '题笺赠礼', rec ? `写给${rec.name}的拜帖` : '请先选择收帖人。')}
      <div class="mw-gift-items"><label class="mw-input"><span>随帖礼物</span><select id="dy-gift-item-sel" ${items.length ? '' : 'disabled'}>${
        items.length
          ? (item ? '' : '<option value="" selected>请重新选择礼物</option>') + items
              .map(
                ([k, v]) =>
                  `<option value="${esc(k)}" ${k === item ? 'selected' : ''}>${esc(k)} · 可用 ${qtyOf(v)} 份</option>`,
              )
              .join('')
          : '<option value="">暂无可赠原物</option>'
      }</select></label>
        <label class="mw-input"><span>数量</span><input id="dy-gift-qty" type="number" min="1" step="1" max="${available}" value="${qty}" ${items.length ? '' : 'disabled'}></label></div>
      <div class="mw-moods" role="group" aria-label="赠言语气">${[
        ['friendly', '友好'],
        ['neutral', '平淡'],
        ['evil', '恶意'],
      ]
        .map(
          ([v, t]) => `<button type="button" data-gift-mood="${v}" aria-pressed="${mood === v}">${t}</button>`,
        )
        .join('')}</div>
      <div class="mw-letter"><label for="dy-gift-draft">赠言</label><textarea id="dy-gift-draft" rows="4">${esc(draft)}</textarea><span aria-hidden="true">笺</span></div>
      <div class="mw-actions mw-gift-actions">${formAction('data-gift-next-phrase="1"', `换一句 · ${n + 1}/${pool.length}`)}${formAction('data-confirm-gift="1"', '预存赠礼', 'gold', !item || !rec)}</div>`) +
      `</div>`,
  );
}
