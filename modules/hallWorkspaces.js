/**
 * 五大殿宇核心功能页签 (v1.3.0)
 * - 全部交互均对接预存待办队列，按投影后的可用库存与目标 MVU 成功率实时展示
 * - 炼丹与炼器对称展示当前阶级、熟练度（满 100 随正文自动升阶清零）与炼制次数
 */

import {
  BREAKTHROUGH_RECIPES,
  GIFT_TEMPLATES,
  HALL_FACILITY_SLOTS,
  PLOT_SPIRIT_LEVELS,
  PLOT_UNLOCK_COSTS,
  detectHerbTier,
  formatTierLabel,
  getBuildingTierInfo,
  getHerbAccelerateCost,
} from '../core/manorData.js';
import { formatStoneCost, getSlotEffectiveTier } from '../core/manorState.js';
import { getHallRootBadges } from '../core/spiritRootEngine.js';
import { stripItemTag } from '../core/itemTagParser.js';
import { isPlantableItem, renderHerbSvg } from './herbIcons.js';
import { resolveEntityPortrait } from './portraitManager.js';
import { esc } from './facilityUpgradeView.js';

function getBagQty(bag, matName) {
  if (!bag || typeof bag !== 'object') return 0;
  if (bag[matName]?.数量 > 0) return Number(bag[matName].数量);
  for (const [k, v] of Object.entries(bag)) {
    if (Number(v?.数量 || 0) > 0 && (k.includes(matName) || matName.includes(k))) {
      return Number(v.数量);
    }
  }
  return 0;
}

function summarizeEquippedFacilities(state, hallId) {
  const slots = HALL_FACILITY_SLOTS[hallId] || [];
  const fac = state.facilities?.[hallId] || {};
  return slots.map(s => {
    const st = fac[s.id] || { tier: 1, equipped: null };
    const tier = getSlotEffectiveTier(st);
    const isCustom = Boolean(st.equipped?.name);
    return {
      slotName: s.slotName,
      name: isCustom ? st.equipped.name : s.defaultName,
      tierLabel: formatTierLabel(tier),
      isCustom,
      desc: isCustom ? st.equipped.desc : s.defaultDesc,
    };
  });
}

function renderRootTag(bonuses, hallId) {
  const badges = getHallRootBadges(bonuses.root, hallId);
  if (!badges.length) return '';
  return `<span class="hc-tag gold">✦ ${esc(bonuses.root.grade.label)}${esc(badges[0].label)}</span>`;
}

function renderGongfaTag(bonuses, hallId) {
  const gf = bonuses.gongfa?.active?.[hallId];
  if (!gf) return '';
  return `<span class="hc-tag" style="color:${gf.grade.color};border-color:${gf.grade.border};background:${gf.grade.bg};">☯ ${esc(gf.grade.label)}·${esc(gf.name)}</span>`;
}

/* ==================== 1. 灵药园：九亩灵田 ==================== */
export function renderFieldWorkspace(ctx) {
  const { state, bonuses } = ctx;
  const plots = state.plots;
  const readyCount = plots.filter((p, i) => i < state.unlockedCount && p.herb && p.herb.stage >= p.herb.maxStage).length;
  const bTier = getBuildingTierInfo('field', state.buildings.field);

  const gridHtml = plots
    .map((p, idx) => {
      const unlocked = idx < state.unlockedCount;
      const sp = PLOT_SPIRIT_LEVELS[(p.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
      if (!unlocked) {
        const nextToUnlock = idx === state.unlockedCount;
        const rawCost = PLOT_UNLOCK_COSTS[idx] || 10000;
        const cost = Math.max(1, Math.round(rawCost * (1 - (bonuses.root.bonuses.unlockDiscountPct || 0) / 100)));
        return `<div class="plot-tile locked" data-open-plot-modal="${idx}">
          <span class="plot-tl">${p.name}</span>
          <div style="font-size:17px;opacity:0.65;">🔒</div>
          <div class="plot-name" style="color:var(--sub);">${nextToUnlock ? '点击预垦' : '未开垦'}</div>
          <div style="font-size:10px;color:var(--gold);white-space:nowrap;">${formatStoneCost(cost)}</div>
        </div>`;
      }
      if (!p.herb) {
        return `<div class="plot-tile" data-open-plot-modal="${idx}">
          <span class="plot-tl">${p.name}${p.pendingNew ? '·新' : ''}</span>
          <span class="plot-tr" style="color:${sp.color};">灵·${sp.name}</span>
          <div style="font-size:21px;color:var(--jade);opacity:0.78;">＋</div>
          <div class="plot-name" style="color:var(--sub);">点击播种</div>
        </div>`;
      }
      const pct = Math.min(100, Math.round((p.herb.stage / p.herb.maxStage) * 100));
      const ready = p.herb.stage >= p.herb.maxStage;
      return `<div class="plot-tile ${ready ? 'ready' : ''}" data-open-plot-modal="${idx}">
        <span class="plot-tl">${p.name}</span>
        <span class="plot-tr" style="color:${sp.color};">灵·${sp.name}</span>
        ${renderHerbSvg(p.herb.name, p.herb.desc, ready)}
        <div class="plot-name">${esc(p.herb.name)}</div>
        <div class="plot-bar"><div class="plot-bar-fill" style="width:${pct}%;"></div></div>
        <div style="font-size:10px;color:${ready ? 'var(--gold-hi)' : 'var(--sub)'};white-space:nowrap;">${
          ready
            ? p.herb.mutated
              ? '✦ 变异成熟'
              : '✦ 可采收'
            : p.herb.plantedThisTurn
              ? `⏳ 待种 (0/${p.herb.maxStage}轮)`
              : `${p.herb.stage}/${p.herb.maxStage}轮`
        }</div>
      </div>`;
    })
    .join('');

  return `
    <div class="compact-strip">
      <span><b>灵药园 · Lv.${state.buildings.field} ${esc(bTier.name)}</b></span>
      <div class="compact-tags">
        <span class="hc-tag">已垦 ${state.unlockedCount}/9</span>
        <span class="hc-tag">生长 +${bonuses.fieldGrowthPct}%</span>
        <span class="hc-tag">变异 +${bonuses.fieldMutatePct}%</span>
        ${readyCount > 0 ? `<span class="hc-tag gold">✦ ${readyCount}株成熟</span>` : ''}
        ${renderRootTag(bonuses, 'field')}
        ${renderGongfaTag(bonuses, 'field')}
      </div>
    </div>
    <div class="glass-box">
      <div class="slot-head" style="margin-bottom:8px;">
        <div>
          <span class="sec-title">玄天九亩灵田</span>
          <div class="sec-sub">轻点任意地块即可预存播种 / 催熟 / 提纯 / 采收（随下一轮正文同步落库）</div>
        </div>
        ${
          readyCount > 0
            ? `<button type="button" class="pill-btn gold" data-harvest-all="1">✦ 一键预存采收 (${readyCount}株)</button>`
            : ''
        }
      </div>
      <div class="plots-grid">${gridHtml}</div>
    </div>
  `;
}

/* ==================== 灵田点击操作居中弹窗 ==================== */
export function renderPlotActionModal(ctx, uiState) {
  const idx = uiState.plotModalId;
  if (idx === null || idx === undefined || idx < 0 || idx > 8) return '';

  const { stat, state, bonuses } = ctx;
  const bag = stat?.主角?.储物袋 || {};
  const plot = state.plots[idx];
  const unlocked = idx < state.unlockedCount;

  if (!unlocked) {
    const canUnlockNow = idx === state.unlockedCount;
    const rawCost = PLOT_UNLOCK_COSTS[idx] || 10000;
    const cost = Math.max(1, Math.round(rawCost * (1 - (bonuses.root.bonuses.unlockDiscountPct || 0) / 100)));
    return `
      <div class="swap-box">
        <div class="modal-head">
          <span class="sec-title">${plot.name}灵田 · 荒壤未垦</span>
          <button type="button" class="t-btn sq" data-close-plot-modal="1">×</button>
        </div>
        <div class="sec-sub">预存开垦将冻结对应灵石并立即解锁播种预览，下一轮随正文正式扣除灵石。</div>
        <div class="btn-row" style="justify-content:flex-end;">
          ${
            canUnlockNow
              ? `<button type="button" class="pill-btn gold" data-unlock-plot="${idx}">✦ 预存开垦${plot.name}灵田 · ${formatStoneCost(cost)}</button>`
              : `<span class="hc-tag">请先依次开垦 ${state.plots[state.unlockedCount]?.name || ''}灵田</span>`
          }
        </div>
      </div>
    `;
  }

  const sp = PLOT_SPIRIT_LEVELS[(plot.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
  const nextSp = PLOT_SPIRIT_LEVELS[plot.spiritLv || 1] || null;
  const spCost = nextSp
    ? Math.max(1, Math.round(nextSp.cost * (1 - (bonuses.root.bonuses.spiritCostDiscountPct || 0) / 100)))
    : 0;

  if (plot.herb) {
    const ready = plot.herb.stage >= plot.herb.maxStage;
    const pct = Math.min(100, Math.round((plot.herb.stage / plot.herb.maxStage) * 100));
    const hTier = plot.herb.tier || detectHerbTier(plot.herb.name, plot.herb.desc);
    const rawAccelCost = getHerbAccelerateCost(hTier);
    const accelCost = Math.max(1, Math.round(rawAccelCost * (1 - (bonuses.fieldAccelDiscountPct || 0) / 100)));
    return `
      <div class="swap-box">
        <div class="modal-head">
          <span class="sec-title">${plot.name}灵田 · ${esc(plot.herb.name)}</span>
          <button type="button" class="t-btn sq" data-close-plot-modal="1">×</button>
        </div>
        <div style="display:flex;align-items:center;gap:12px;">
          ${renderHerbSvg(plot.herb.name, plot.herb.desc, ready, 64)}
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span class="hc-tag gold">${formatTierLabel(hTier)}灵植</span>
              <span class="slot-tier" style="color:${sp.color};border-color:${sp.color};">灵力·${sp.name} (Lv.${sp.lv}/5)</span>
              ${plot.herb.mutated ? '<span class="hc-tag gold">✦ 变异极品</span>' : ''}
              ${plot.herb.plantedThisTurn ? '<span class="hc-tag">⏳ 本轮预存播种</span>' : ''}
            </div>
            <div class="sec-sub" style="margin-top:4px;">生长进度：${plot.herb.stage} / ${plot.herb.maxStage} 轮（${pct}%）</div>
            <div class="plot-bar" style="width:100%;margin-top:5px;"><div class="plot-bar-fill" style="width:${pct}%;"></div></div>
          </div>
        </div>
        <div class="btn-row" style="justify-content:space-between;">
          <div class="btn-row" style="margin-top:0;">
            ${
              nextSp
                ? `<button type="button" class="pill-btn" data-upg-plot-sp="${idx}">预存提纯→${nextSp.name} · ${formatStoneCost(spCost)}</button>`
                : `<span class="hc-tag gold">灵力·仙品极境</span>`
            }
            <button type="button" class="pill-btn danger" data-uproot-plot="${idx}">铲除</button>
          </div>
          ${
            ready
              ? `<button type="button" class="pill-btn gold" data-harvest-plot="${idx}">✦ 预存采收入袋</button>`
              : `<button type="button" class="pill-btn gold" data-accel-plot="${idx}">✦ 预存催熟1轮 · ${formatStoneCost(accelCost)}</button>`
          }
        </div>
      </div>
    `;
  }

  const plantableItems = Object.entries(bag)
    .filter(([k, v]) => Number(v?.数量 || 0) > 0 && isPlantableItem(k, v))
    .filter(([k]) => !uiState.seedSearch || k.includes(uiState.seedSearch));

  return `
    <div class="swap-box">
      <div class="modal-head">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="sec-title">${plot.name}灵田 · 选择灵植播种</span>
          <span class="slot-tier" style="color:${sp.color};border-color:${sp.color};">灵力·${sp.name} (×${sp.growth})</span>
        </div>
        <button type="button" class="t-btn sq" data-close-plot-modal="1">×</button>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <span class="sec-sub">预扣储物袋原物 1 份，随下一轮正文正式落库播种</span>
        ${
          nextSp
            ? `<button type="button" class="pill-btn" data-upg-plot-sp="${idx}">预存提纯→${nextSp.name} · ${formatStoneCost(spCost)}</button>`
            : `<span class="hc-tag gold">✦ 灵力·仙品极境</span>`
        }
      </div>
      <input type="text" class="g-input" id="dy-seed-search" style="width:100%;" value="${esc(uiState.seedSearch || '')}" placeholder="搜索袋内可用灵草 / 灵果 / 灵药..." />
      <div style="display:flex;flex-direction:column;gap:7px;max-height:260px;overflow-y:auto;-webkit-overflow-scrolling:touch;">
        ${
          plantableItems.length
            ? plantableItems
                .map(([name, obj]) => {
                  const hTier = detectHerbTier(name, obj.描述);
                  return `<div class="list-row">
                    ${renderHerbSvg(name, obj.描述, false, 38)}
                    <div class="list-row-main">
                      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                        <b style="color:var(--text);font-size:12.5px;">${esc(name)}</b>
                        <span class="hc-tag gold">${formatTierLabel(hTier)}</span>
                        <span style="font-size:11px;color:var(--jade-hi);">可用×${obj.数量}</span>
                      </div>
                      <div class="list-row-desc">${esc(stripItemTag(obj.描述 || '可种植灵植'))}</div>
                    </div>
                    <button type="button" class="pill-btn gold" data-plant-item="${esc(name)}" data-plant-plot="${idx}">预存播种</button>
                  </div>`;
                })
                .join('')
            : '<div class="empty-box">储物袋中暂无可用的可种植灵植、灵果或药材种子。<br/>（灵石、令牌、法宝、矿石与成丹已自动过滤）</div>'
        }
      </div>
    </div>
  `;
}

/* ==================== 2. 炼丹房：丹方开炉 ==================== */
export function renderAlchemyWorkspace(ctx, uiState) {
  const { stat, state, bonuses, craftSync } = ctx;
  const hero = stat?.主角 || {};
  const alch = hero.炼丹 || {};
  const bag = hero.储物袋 || {};
  const bTier = getBuildingTierInfo('alchemy', state.buildings.alchemy);

  const totalRate = craftSync?.alchemy?.targetMvu ?? Math.min(99, Number(alch.成功率 || 0));
  const deltaAlch = craftSync?.alchemy?.delta || 0;
  const equippedList = summarizeEquippedFacilities(state, 'alchemy');
  const selectedRecipeId = uiState.selectedRecipeId || BREAKTHROUGH_RECIPES[0].id;
  const activeRecipe = BREAKTHROUGH_RECIPES.find(r => r.id === selectedRecipeId) || BREAKTHROUGH_RECIPES[0];

  const recipeCardsHtml = BREAKTHROUGH_RECIPES.map(r => {
    const mainStatus = r.mainMats.map(m => ({ name: m, qty: getBagQty(bag, m) }));
    const allMainReady = mainStatus.every(x => x.qty > 0);
    return `
      <div class="recipe-card ${r.id === activeRecipe.id ? 'active' : ''}" data-select-recipe="${r.id}">
        <div class="slot-head">
          <span class="slot-name">${esc(r.name)}</span>
          <span class="slot-tier">${formatTierLabel(r.tier)} · ${esc(r.realm)}</span>
        </div>
        <div class="mat-list">
          ${mainStatus
            .map(m => `<span class="mat-chip ${m.qty > 0 ? 'ok' : 'miss'}">主药·${esc(m.name)} ${m.qty > 0 ? `✓(${m.qty})` : '缺'}</span>`)
            .join('')}
        </div>
        <div class="sec-sub" style="font-size:10.5px;">辅药：${r.auxMats.map(m => `${m}(${getBagQty(bag, m)})`).join('、')}</div>
        <div style="font-size:10.5px;color:${allMainReady ? 'var(--jade-hi)' : 'var(--muted)'};">
          ${allMainReady ? '✦ 主药齐备，可预存开炉' : `出处：${esc(r.source)}`}
        </div>
      </div>
    `;
  }).join('');

  const activeMainReady = activeRecipe.mainMats.every(m => getBagQty(bag, m) > 0);
  const missingMainList = activeRecipe.mainMats.filter(m => getBagQty(bag, m) <= 0);
  const bagHerbMaterials = Object.entries(bag).filter(
    ([k, v]) => Number(v?.数量 || 0) > 0 && (isPlantableItem(k, v) || /(灵乳|灵髓|晶液|露|血|木屑|鳞粉|玄黄)/.test(k)) && !/灵石|仙石|令牌|令$|丹$|丸$/.test(k)
  );
  const pickedAlchMats = Array.isArray(uiState.customAlchemyMats) ? uiState.customAlchemyMats.filter(m => Number(bag[m]?.数量 || 0) > 0) : [];

  return `
    <div class="compact-strip">
      <span><b>炼丹房 · Lv.${state.buildings.alchemy} ${esc(bTier.name)}</b></span>
      <div class="compact-tags">
        <span class="hc-tag gold">综合成功率 ${totalRate}%${deltaAlch !== 0 ? ` (待同步${deltaAlch > 0 ? '+' : ''}${deltaAlch}%)` : ''}</span>
        <span class="hc-tag">丹纹 +${bonuses.alchemyQualityPct}%</span>
        ${bonuses.alchemyDoublePillChance > 0 ? `<span class="hc-tag gold">双丹 ${bonuses.alchemyDoublePillChance}%</span>` : ''}
        <span class="hc-tag">${esc(alch.阶级 || '未入门')} · 熟练${Number(alch.熟练度 || 0)}/100 · ${Number(alch.次数 || 0)}炉</span>
        ${renderRootTag(bonuses, 'alchemy')}
        ${renderGongfaTag(bonuses, 'alchemy')}
      </div>
    </div>

    <div class="glass-box">
      <div class="slot-head">
        <div>
          <div class="sec-title">已选丹方：${esc(activeRecipe.name)}（${formatTierLabel(activeRecipe.tier)}）</div>
          <div class="sec-sub">${esc(activeRecipe.note)}</div>
        </div>
        <button type="button" class="pill-btn gold" data-start-alchemy="${activeRecipe.id}" ${activeMainReady ? '' : 'disabled'}>${
          activeMainReady ? '✦ 预存开炉炼丹' : `缺主药：${esc(missingMainList.join('、'))}`
        }</button>
      </div>
      <div class="sec-sub" style="margin-top:5px;color:${activeMainReady ? 'var(--jade-hi)' : 'var(--crimson)'};">
        ${
          activeMainReady
            ? '✦ 预扣核心主药（及已有辅药）各 1 份，下一轮随正文开炉并同步 MVU 次数与熟练度（满 100 自动升阶清零）'
            : `⚠ 储物袋可用库存缺少核心主药「${esc(missingMainList.join('、'))}」，天道法则禁止凭空开炉`
        }
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:6px;margin-top:8px;">
        ${equippedList
          .slice(0, 2)
          .map(
            f => `<div class="list-row" style="flex-direction:column;align-items:flex-start;gap:2px;padding:7px 9px;">
              <div style="font-size:11.5px;"><b style="color:var(--gold-hi);">${esc(f.slotName)}：${esc(f.name)}</b> <span class="hc-tag gold">${f.tierLabel}</span></div>
              <div class="list-row-desc">${esc(stripItemTag(f.desc))}</div>
            </div>`
          )
          .join('')}
      </div>
      <hr style="border:0;border-top:1px solid rgba(255,255,255,0.08);margin:10px 0;"/>
      <div class="sec-sub">自由炼丹（勾选储物袋真实可用药材，预存开炉随下一轮正文结算）：</div>
      <div class="mat-pick-grid">
        ${
          bagHerbMaterials.length
            ? bagHerbMaterials
                .map(([k, v]) => {
                  const on = pickedAlchMats.includes(k);
                  return `<button type="button" class="mat-pick-btn ${on ? 'on' : ''}" data-toggle-alch-mat="${esc(k)}">${on ? '✓ ' : ''}${esc(k)} ×${v.数量}</button>`;
                })
                .join('')
            : '<span class="sec-sub" style="color:var(--muted);">储物袋暂无可用于炼丹的真实灵药材料</span>'
        }
      </div>
      <div style="display:flex;gap:7px;margin-top:8px;flex-wrap:wrap;">
        <input type="text" class="g-input" id="dy-custom-pill-name" style="flex:1;min-width:150px;" value="${esc(uiState.customPillName || '')}" placeholder="输入欲炼丹药名（如：培元丹）" />
        <button type="button" class="pill-btn gold" data-start-custom-alchemy="1" ${pickedAlchMats.length ? '' : 'disabled'}>✦ 预存自由开炉 (${pickedAlchMats.length}味)</button>
      </div>
    </div>

    <div class="glass-box">
      <div class="sec-title" style="margin-bottom:8px;">玄天界突破丹方速选（一阶 ~ 八阶）</div>
      <div class="recipe-grid">${recipeCardsHtml}</div>
    </div>
  `;
}

/* ==================== 3. 炼器房：锻器温养 ==================== */
export function renderForgeWorkspace(ctx, uiState) {
  const { stat, state, bonuses, craftSync } = ctx;
  const hero = stat?.主角 || {};
  const forge = hero.炼器 || {};
  const artifacts = hero.器物 || {};
  const bTier = getBuildingTierInfo('forge', state.buildings.forge);

  const totalRate = craftSync?.forge?.targetMvu ?? Math.min(99, Number(forge.成功率 || 0));
  const deltaForge = craftSync?.forge?.delta || 0;

  const artRows = Object.entries(artifacts).map(([name, obj]) => {
    const wear = Math.max(0, Math.min(100, Number(obj?.损耗度 || 0)));
    return `<div class="list-row">
      <div class="list-row-main">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <b style="color:var(--gold-hi);">${esc(name)}</b>
          <span class="hc-tag gold">${esc(obj?.等级 || '法器')}</span>
          <span style="font-size:10.5px;color:${wear > 30 ? 'var(--crimson)' : 'var(--jade-hi)'};">损耗 ${wear}%</span>
        </div>
        <div class="list-row-desc">${esc(stripItemTag(obj?.描述 || '暂无描述'))}</div>
      </div>
      <button type="button" class="pill-btn" data-temper-artifact="${esc(name)}">预存温养</button>
    </div>`;
  });

  const bag = hero.储物袋 || {};
  const bagForgeMaterials = Object.entries(bag).filter(
    ([k, v]) => Number(v?.数量 || 0) > 0 && !/灵石|仙石|令牌|腰牌|玉牌|令$|丹$|丸$|散$|功法|秘籍|玉简|储物/.test(k)
  );
  const pickedForgeMats = Array.isArray(uiState.forgeSelectedMats) ? uiState.forgeSelectedMats.filter(m => Number(bag[m]?.数量 || 0) > 0) : [];

  return `
    <div class="compact-strip">
      <span><b>炼器房 · Lv.${state.buildings.forge} ${esc(bTier.name)}</b></span>
      <div class="compact-tags">
        <span class="hc-tag gold">综合成功率 ${totalRate}%${deltaForge !== 0 ? ` (待同步${deltaForge > 0 ? '+' : ''}${deltaForge}%)` : ''}</span>
        <span class="hc-tag">温养 -${bonuses.forgeRepairPerTurn}%/轮</span>
        ${bonuses.forgeProtectMatChance > 0 ? `<span class="hc-tag gold">护材 ${bonuses.forgeProtectMatChance}%</span>` : ''}
        <span class="hc-tag">${esc(forge.阶级 || '未入门')} · 熟练${Number(forge.熟练度 || 0)}/100 · ${Number(forge.次数 || 0)}次</span>
        ${renderRootTag(bonuses, 'forge')}
        ${renderGongfaTag(bonuses, 'forge')}
      </div>
    </div>

    <div class="glass-box">
      <div class="sec-title">开炉锻造新器（勾选储物袋真实灵材，预存随下一轮正文锻造同步 MVU）</div>
      <div class="mat-pick-grid">
        ${
          bagForgeMaterials.length
            ? bagForgeMaterials
                .map(([k, v]) => {
                  const on = pickedForgeMats.includes(k);
                  return `<button type="button" class="mat-pick-btn ${on ? 'on' : ''}" data-toggle-forge-mat="${esc(k)}">${on ? '✓ ' : ''}${esc(k)} ×${v.数量}</button>`;
                })
                .join('')
            : '<span class="sec-sub" style="color:var(--muted);">储物袋暂无可用于锻造的真实灵材，无法凭空开炉</span>'
        }
      </div>
      <div style="display:flex;gap:7px;margin-top:9px;flex-wrap:wrap;">
        <input type="text" class="g-input" id="dy-forge-name" style="flex:1;min-width:150px;" value="${esc(uiState.forgeTargetName || '')}" placeholder="欲锻造法宝名称（如：青莲灵剑）" />
        <button type="button" class="pill-btn gold" data-start-forge="1" ${pickedForgeMats.length ? '' : 'disabled'}>✦ 预存开炉锻器 (${pickedForgeMats.length}种)</button>
      </div>
    </div>

    <div class="glass-box" style="display:flex;flex-direction:column;gap:8px;">
      <div class="sec-title">主角器物栏 · 器灵温养（每轮自动修复 + 可预存专精温养）</div>
      ${artRows.length ? artRows.join('') : '<div class="empty-box">当前器物栏暂无器物。</div>'}
    </div>
  `;
}

/* ==================== 4. 灵宠房：灵宠驻守 ==================== */
export function renderPetsWorkspace(ctx) {
  const { stat, state, bonuses } = ctx;
  const petsObj = stat?.灵宠 && typeof stat.灵宠 === 'object' ? stat.灵宠 : {};
  const entries = Object.entries(petsObj);
  const bTier = getBuildingTierInfo('pets', state.buildings.pets);

  const cards = entries.map(([name, obj]) => {
    const isOn = bonuses.activePets.includes(name);
    const url = resolveEntityPortrait(name, obj);
    return `
      <div class="entity-card ${isOn ? 'on' : ''}">
        <div style="display:flex;gap:10px;align-items:center;">
          <div class="portrait-box" data-edit-portrait="${esc(name)}" title="点击自定义立绘">
            ${url ? `<img src="${esc(url)}" alt="${esc(name)}"/>` : esc(name.slice(0, 1))}
          </div>
          <div style="min-width:0;flex:1;">
            <div style="font-size:14px;font-weight:700;color:var(--gold-hi);">${esc(name)}</div>
            <div class="sec-sub">${esc(obj?.种族 || '灵兽')} · ${esc(obj?.境界 || '一阶')}</div>
            <div class="sec-sub">亲密 ${Number(obj?.亲密度 || 0)} · 灵力 ${Number(obj?.灵力 || 0)} · 修为 ${Number(obj?.修为 || 0)}</div>
          </div>
        </div>
        <div class="list-row-desc">${esc(obj?.神通 || obj?.性格 || '随侍左右，助益灵田生长。')}</div>
        <div class="btn-row">
          <button type="button" class="pill-btn ${isOn ? 'danger' : 'gold'}" data-toggle-pet="${esc(name)}">${
            isOn ? '撤回驻守' : '派遣驻守'
          }</button>
          <button type="button" class="pill-btn" data-feed-pet="${esc(name)}">预存投喂</button>
        </div>
      </div>
    `;
  });

  return `
    <div class="compact-strip">
      <span><b>灵宠房 · Lv.${state.buildings.pets} ${esc(bTier.name)}</b></span>
      <div class="compact-tags">
        <span class="hc-tag gold">驻守 ${bonuses.activePets.length}/${bonuses.maxPetSlots} 席</span>
        <span class="hc-tag">灵田加速 +${bonuses.petSpeedBonusPct}%</span>
        ${bonuses.petFeedBoostPct > 0 ? `<span class="hc-tag">投喂 +${bonuses.petFeedBoostPct}%</span>` : ''}
        ${renderRootTag(bonuses, 'pets')}
        ${renderGongfaTag(bonuses, 'pets')}
      </div>
    </div>
    <div class="glass-box">
      ${cards.length ? `<div class="entity-grid">${cards.join('')}</div>` : '<div class="empty-box">当前 MVU 灵宠栏暂无契约灵宠。</div>'}
    </div>
  `;
}

/* ==================== 灵宠预存投喂弹窗 ==================== */
export function renderPetFeedModal(ctx, uiState) {
  const petName = uiState.feedPetName;
  if (!petName) return '';
  const bag = ctx.stat?.主角?.储物袋 || {};
  const edible = Object.entries(bag).filter(
    ([k, v]) => Number(v?.数量 || 0) > 0 && (isPlantableItem(k, v) || /(丹|丸|果|肉|乳|露|灵食|兽粮)/.test(k)) && !/灵石|仙石/.test(k)
  );
  return `
    <div class="swap-box">
      <div class="modal-head">
        <div>
          <span class="sec-title">预存投喂灵宠 · ${esc(petName)}</span>
          <div class="sec-sub">选择储物袋可用灵植、灵果或丹药（预扣 1 份），随下一轮正文同步提升亲密、灵力与修为。</div>
        </div>
        <button type="button" class="t-btn sq" data-close-feed-modal="1">×</button>
      </div>
      <div class="swap-list">
        ${
          edible.length
            ? edible
                .map(([name, obj]) => {
                  const tier = detectHerbTier(name, obj.描述);
                  return `<div class="list-row">
                    ${renderHerbSvg(name, obj.描述, false, 36)}
                    <div class="list-row-main">
                      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                        <b style="color:var(--text);font-size:12.5px;">${esc(name)}</b>
                        <span class="hc-tag gold">${formatTierLabel(tier)}</span>
                        <span style="font-size:11px;color:var(--jade-hi);">可用×${obj.数量}</span>
                      </div>
                      <div class="list-row-desc">${esc(stripItemTag(obj.描述 || '灵物'))}</div>
                    </div>
                    <button type="button" class="pill-btn gold" data-confirm-feed-pet="${esc(name)}">预存投喂</button>
                  </div>`;
                })
                .join('')
            : '<div class="empty-box">储物袋中暂无可用于投喂的灵植、灵果或丹药。</div>'
        }
      </div>
    </div>
  `;
}

/* ==================== 5. 迎客亭：赠礼结缘 ==================== */
export function renderGiftWorkspace(ctx, uiState) {
  const { stat } = ctx;
  const bag = stat?.主角?.储物袋 || {};
  const recipients = [];

  for (const [n, o] of Object.entries(stat?.道侣 || {})) {
    recipients.push({ key: `道侣:${n}`, name: n, role: '道侣', favor: Number(o?.亲密 ?? 100), obj: o });
  }
  for (const [n, o] of Object.entries(stat?.人物 || stat?.NPC || {})) {
    recipients.push({ key: `人物:${n}`, name: n, role: o?.身份 || '人物', favor: Number(o?.好感度 ?? o?.好感 ?? 0), obj: o });
  }
  for (const [n, o] of Object.entries(stat?.灵宠 || {})) {
    recipients.push({ key: `灵宠:${n}`, name: n, role: '灵宠', favor: Number(o?.亲密度 ?? 50), obj: o });
  }

  const activeRec = recipients.find(r => r.key === uiState.giftRecKey) || recipients[0] || null;
  const bagEntries = Object.entries(bag).filter(([k, v]) => Number(v?.数量 || 0) > 0 && !/灵石|仙石/.test(k));
  const activeItemName = bagEntries.find(([k]) => k === uiState.giftItemKey)?.[0] || bagEntries[0]?.[0] || '';
  const maxQty = activeItemName ? Number(bag[activeItemName]?.数量 || 1) : 1;
  const qty = Math.max(1, Math.min(maxQty, Number(uiState.giftQty || 1)));

  const mood = uiState.giftMood || (activeRec && activeRec.favor < 0 ? 'evil' : activeRec && activeRec.favor >= 40 ? 'friendly' : 'neutral');
  const pool = GIFT_TEMPLATES[mood] || GIFT_TEMPLATES.neutral;
  const vIdx = ((uiState.giftVariantIdx || 0) % pool.length + pool.length) % pool.length;
  const previewMsg =
    uiState.giftDraftDirty && uiState.giftDraftText
      ? uiState.giftDraftText
      : pool[vIdx]
          .replace(/\{target\}/g, activeRec?.name || '道友')
          .replace(/\{item\}/g, activeItemName || '灵物')
          .replace(/\{qty\}/g, String(qty));

  return `
    <div class="glass-box">
      <div class="sec-title">赠礼结缘（预扣储物袋原物，随下一轮正文自然演绎且不占用聊天输入框）</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,155px),1fr));gap:8px;margin-top:9px;max-height:160px;overflow-y:auto;">
        ${
          recipients.length
            ? recipients
                .map(r => {
                  const url = resolveEntityPortrait(r.name, r.obj);
                  return `<div class="list-row" style="cursor:pointer;border-color:${
                    activeRec?.key === r.key ? 'var(--gold-hi)' : 'rgba(255,255,255,0.1)'
                  };" data-pick-rec="${esc(r.key)}">
                    <div class="portrait-box" style="width:38px;height:46px;font-size:13px;" data-edit-portrait="${esc(r.name)}">
                      ${url ? `<img src="${esc(url)}" alt="${esc(r.name)}"/>` : esc(r.name.slice(0, 1))}
                    </div>
                    <div class="list-row-main">
                      <div style="font-size:12.5px;font-weight:700;color:var(--gold-hi);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(r.name)}</div>
                      <div class="sec-sub" style="font-size:10.5px;">${esc(r.role)} · 好感 ${r.favor}</div>
                    </div>
                  </div>`;
                })
                .join('')
            : '<div class="empty-box" style="grid-column:1/-1;">当前对话中尚未检测到道侣、人物或灵宠。</div>'
        }
      </div>

      <div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:11px;align-items:center;">
        <select class="g-select" id="dy-gift-item-sel" style="flex:1;min-width:150px;">
          ${
            bagEntries.length
              ? bagEntries
                  .map(([k, v]) => `<option value="${esc(k)}" ${k === activeItemName ? 'selected' : ''}>${esc(k)}（可用 ${v.数量}）</option>`)
                  .join('')
              : '<option value="">储物袋暂无可赠原物</option>'
          }
        </select>
        <input type="number" class="g-input" id="dy-gift-qty" min="1" max="${maxQty}" value="${qty}" style="width:72px;" />
        <button type="button" class="pill-btn ${mood === 'friendly' ? 'gold' : ''}" data-gift-mood="friendly">友好</button>
        <button type="button" class="pill-btn ${mood === 'neutral' ? 'gold' : ''}" data-gift-mood="neutral">平淡</button>
        <button type="button" class="pill-btn ${mood === 'evil' ? 'danger' : ''}" data-gift-mood="evil">恶意</button>
        <button type="button" class="pill-btn" data-gift-next-phrase="1">换一句 (${vIdx + 1}/5)</button>
      </div>

      <textarea class="g-textarea" id="dy-gift-draft" style="margin-top:9px;">${esc(previewMsg)}</textarea>
      <div class="btn-row" style="justify-content:flex-end;">
        <button type="button" class="pill-btn gold" data-confirm-gift="1" ${!activeRec || !activeItemName ? 'disabled' : ''}>✦ 加入本轮预存赠礼</button>
      </div>
    </div>
  `;
}
