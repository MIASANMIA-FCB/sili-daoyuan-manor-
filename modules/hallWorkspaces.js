/**
 * 五大殿宇「工作区」页签渲染器
 * - 灵药园工作区：玄天九亩灵田（初始2块→9块）、单田灵力提纯、8类灵植SVG、强制消耗原物播种/采收
 * - 炼丹房工作区：《道渊》玄天界1-8阶突破丹药官方配方速选 + 自由炼丹 + 显示已装备丹炉/火源原物描述 + 开炉指令
 * - 炼器房工作区：锻造新器 + 器物栏损耗度监测与器灵温养修复
 * - 灵宠房工作区：多灵宠齐驻守（含立绘）+ 灵植/丹药喂养
 * - 迎客亭工作区：道侣/人物/灵宠赠礼结缘（强制消耗原物 + 三态情绪快回每态5句）
 */

import {
  BREAKTHROUGH_RECIPES,
  GIFT_TEMPLATES,
  HALL_FACILITY_SLOTS,
  PLOT_SPIRIT_LEVELS,
  PLOT_UNLOCK_COSTS,
  formatTierLabel,
} from '../core/manorData.js';
import { formatStoneCost, getSlotEffectiveTier } from '../core/manorState.js';
import { isPlantableItem, renderHerbSvg } from './herbIcons.js';
import { resolveEntityPortrait } from './portraitManager.js';
import { esc, renderHallHeroBanner } from './facilityUpgradeView.js';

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

/* ==================== 1. 灵药园工作区 ==================== */
export function renderFieldWorkspace(ctx, uiState) {
  const { stat, state, bonuses } = ctx;
  const bag = stat?.主角?.储物袋 || {};
  const plots = state.plots;
  const selIdx = Math.max(0, Math.min(8, uiState.selectedPlotId || 0));
  const selPlot = plots[selIdx];
  const isSelUnlocked = selIdx < state.unlockedCount;

  const readyCount = plots.filter((p, i) => i < state.unlockedCount && p.herb && p.herb.stage >= p.herb.maxStage).length;
  const gauges = [
    { label: '已开垦灵田', valText: `${state.unlockedCount}/9 亩`, pct: (state.unlockedCount / 9) * 100 },
    { label: '综合生长加速', valText: `+${bonuses.fieldGrowthPct}%`, pct: Math.min(100, 18 + bonuses.fieldGrowthPct / 2.5), gold: true },
    { label: '珍稀变异概率', valText: `+${bonuses.fieldMutatePct}%`, pct: Math.min(100, 10 + bonuses.fieldMutatePct * 1.6) },
    { label: '当前成熟可采', valText: `${readyCount} 株`, pct: readyCount > 0 ? 100 : 6, gold: readyCount > 0 },
  ];

  // 九宫格灵田
  const gridHtml = plots
    .map((p, idx) => {
      const unlocked = idx < state.unlockedCount;
      const sp = PLOT_SPIRIT_LEVELS[(p.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
      const isSelected = idx === selIdx;
      if (!unlocked) {
        const nextToUnlock = idx === state.unlockedCount;
        const rawCost = PLOT_UNLOCK_COSTS[idx] || 10000;
        const cost = Math.max(1, Math.round(rawCost * (1 - (bonuses.root.bonuses.unlockDiscountPct || 0) / 100)));
        return `<div class="plot-tile locked ${isSelected ? 'selected' : ''}" data-select-plot="${idx}">
          <span class="plot-tl">${p.name}</span>
          <div style="font-size:18px;opacity:0.6;">🔒</div>
          <div class="plot-name" style="color:var(--sub);">${nextToUnlock ? '可开垦' : '未开垦'}</div>
          <div style="font-size:10.5px;color:var(--gold);">${formatStoneCost(cost)}</div>
        </div>`;
      }
      if (!p.herb) {
        return `<div class="plot-tile ${isSelected ? 'selected' : ''}" data-select-plot="${idx}">
          <span class="plot-tl">${p.name}</span>
          <span class="plot-tr" style="color:${sp.color};">灵力·${sp.name}</span>
          <div style="font-size:22px;color:var(--jade);opacity:0.7;">＋</div>
          <div class="plot-name" style="color:var(--sub);">空置 · 点击播种</div>
        </div>`;
      }
      const pct = Math.min(100, Math.round((p.herb.stage / p.herb.maxStage) * 100));
      const ready = p.herb.stage >= p.herb.maxStage;
      return `<div class="plot-tile ${ready ? 'ready' : ''} ${isSelected ? 'selected' : ''}" data-select-plot="${idx}">
        <span class="plot-tl">${p.name}</span>
        <span class="plot-tr" style="color:${sp.color};">灵力·${sp.name}</span>
        ${renderHerbSvg(p.herb.name, p.herb.desc, ready)}
        <div class="plot-name">${esc(p.herb.name)}</div>
        <div class="plot-bar"><div class="plot-bar-fill" style="width:${pct}%;"></div></div>
        <div style="font-size:10.5px;color:${ready ? 'var(--gold-hi)' : 'var(--sub)'};">${
          ready ? (p.herb.mutated ? '✦ 变异成熟可采' : '✦ 成熟可采') : `${p.herb.stage}/${p.herb.maxStage}轮`
        }</div>
      </div>`;
    })
    .join('');

  // 右侧选中灵田详情与播种区
  let detailHtml = '';
  if (!isSelUnlocked) {
    const canUnlockNow = selIdx === state.unlockedCount;
    const rawCost = PLOT_UNLOCK_COSTS[selIdx] || 10000;
    const cost = Math.max(1, Math.round(rawCost * (1 - (bonuses.root.bonuses.unlockDiscountPct || 0) / 100)));
    detailHtml = `
      <div class="sec-title">${selPlot.name}灵田 · 荒壤未垦</div>
      <div class="sec-sub" style="margin-top:6px;">玄天仙庄初始仅辟 2 亩灵田，需循序耗费中/上/极品灵石破除荒禁，最多可扩至九亩。</div>
      <div class="btn-row" style="margin-top:12px;">
        ${
          canUnlockNow
            ? `<button type="button" class="pill-btn gold" data-unlock-plot="${selIdx}">✦ 开垦${selPlot.name}灵田 · ${formatStoneCost(cost)}</button>`
            : `<span class="hc-tag">请先开垦前一块灵田（${plots[state.unlockedCount]?.name || ''}）</span>`
        }
      </div>
    `;
  } else {
    const sp = PLOT_SPIRIT_LEVELS[(selPlot.spiritLv || 1) - 1] || PLOT_SPIRIT_LEVELS[0];
    const nextSp = PLOT_SPIRIT_LEVELS[selPlot.spiritLv || 1] || null;
    const spCost = nextSp
      ? Math.max(1, Math.round(nextSp.cost * (1 - (bonuses.root.bonuses.spiritCostDiscountPct || 0) / 100)))
      : 0;

    // 储物袋可播种灵植列表
    const bagItems = Object.entries(bag)
      .filter(([k, v]) => Number(v?.数量 || 0) > 0 && (uiState.showAllSeedBag || isPlantableItem(k, v)))
      .filter(([k]) => !uiState.seedSearch || k.includes(uiState.seedSearch));

    detailHtml = `
      <div class="slot-head">
        <span class="sec-title">${selPlot.name}灵田 · 详情</span>
        <span class="slot-tier" style="color:${sp.color};border-color:${sp.color};">灵力·${sp.name} (Lv.${sp.lv}/5)</span>
      </div>
      <div class="sec-sub">生长倍率 ×${sp.growth} · 基础变异率 +${sp.mutateBonus}%</div>
      <div class="btn-row">
        ${
          nextSp
            ? `<button type="button" class="pill-btn gold" data-upg-plot-sp="${selIdx}">提纯灵力 → ${nextSp.name} · ${formatStoneCost(spCost)}</button>`
            : `<span class="hc-tag gold">✦ 此田灵力已臻仙品极境</span>`
        }
      </div>
      <hr style="border:0;border-top:1px solid rgba(255,255,255,0.08);margin:10px 0;"/>
      ${
        selPlot.herb
          ? `
            <div style="display:flex;align-items:center;gap:10px;">
              ${renderHerbSvg(selPlot.herb.name, selPlot.herb.desc, selPlot.herb.stage >= selPlot.herb.maxStage)}
              <div>
                <div style="font-size:15px;font-weight:700;color:var(--gold-hi);">${esc(selPlot.herb.name)}${
                  selPlot.herb.mutated ? ' <span class="hc-tag gold">变异极品</span>' : ''
                }</div>
                <div class="sec-sub">进度：${selPlot.herb.stage} / ${selPlot.herb.maxStage} 轮</div>
              </div>
            </div>
            <div class="btn-row" style="margin-top:10px;">
              ${
                selPlot.herb.stage >= selPlot.herb.maxStage
                  ? `<button type="button" class="pill-btn gold" data-harvest-plot="${selIdx}">✦ 采收灵植入袋</button>`
                  : `<span class="hc-tag">随对话轮次自动生长，驻守灵宠可加速</span>`
              }
              <button type="button" class="pill-btn danger" data-uproot-plot="${selIdx}">铲除重种</button>
            </div>
          `
          : `
            <div class="sec-title" style="font-size:13.5px;">选择灵植播种（强制消耗原物 1 份）</div>
            <div style="display:flex;gap:6px;margin-top:6px;">
              <input type="text" class="g-input" id="dy-seed-search" style="flex:1;" value="${esc(uiState.seedSearch || '')}" placeholder="搜索灵草/灵果名称..." />
              <button type="button" class="pill-btn" data-toggle-all-seed="1">${uiState.showAllSeedBag ? '仅看灵植' : '显示全部'}</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;max-height:210px;overflow-y:auto;">
              ${
                bagItems.length
                  ? bagItems
                      .map(
                        ([name, obj]) => `<div class="list-row">
                          <div style="min-width:0;">
                            <b style="color:var(--text);font-size:12.5px;">${esc(name)}</b> <span style="font-size:11px;color:var(--jade-hi);">×${obj.数量}</span>
                            <div class="sec-sub" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(obj.描述 || '灵植材料')}</div>
                          </div>
                          <button type="button" class="pill-btn gold" data-plant-item="${esc(name)}" data-plant-plot="${selIdx}">播种</button>
                        </div>`
                      )
                      .join('')
                  : `<div class="empty-box">储物袋中暂无可种植的灵植灵药（矿石、法宝与丹药已自动过滤）。</div>`
              }
            </div>
          `
      }
    `;
  }

  return `
    ${renderHallHeroBanner('field', state, bonuses, gauges)}
    <div class="split-2">
      <div class="glass-box">
        <div class="slot-head" style="margin-bottom:8px;">
          <span class="sec-title">玄天九亩灵田</span>
          <span class="sec-sub">点击地块查看详情 / 播种 / 提纯灵力</span>
        </div>
        <div class="plots-grid">${gridHtml}</div>
      </div>
      <div class="glass-box">${detailHtml}</div>
    </div>
  `;
}

/* ==================== 2. 炼丹房工作区（突破丹方速选 + 自由炼丹） ==================== */
export function renderAlchemyWorkspace(ctx, uiState) {
  const { stat, state, bonuses } = ctx;
  const hero = stat?.主角 || {};
  const alch = hero.炼丹 || {};
  const bag = hero.储物袋 || {};

  const baseRate = Number(alch.成功率 || 0);
  const totalRate = Math.min(99, baseRate + bonuses.alchemySuccessBonus);
  const gauges = [
    { label: '炼丹综合成功率', valText: `${totalRate}%（基础${baseRate}% + 加成${bonuses.alchemySuccessBonus}%）`, pct: totalRate, gold: true },
    { label: '炼丹阶级 / 熟练度', valText: `${alch.阶级 || '未入门'} · ${Number(alch.熟练度 || 0)}%`, pct: Number(alch.熟练度 || 0) },
    { label: '丹纹极品率加成', valText: `+${bonuses.alchemyQualityPct}%`, pct: Math.min(100, 12 + bonuses.alchemyQualityPct) },
    { label: '已炼丹次数', valText: `${Number(alch.次数 || 0)} 炉`, pct: Math.min(100, Number(alch.次数 || 0) * 5) },
  ];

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
          ${allMainReady ? '✦ 主药齐备，可开炉炼制' : `主药出处：${esc(r.source)}`}
        </div>
      </div>
    `;
  }).join('');

  return `
    ${renderHallHeroBanner('alchemy', state, bonuses, gauges)}
    <div class="glass-box">
      <div class="slot-head">
        <div>
          <div class="sec-title">《道渊》玄天界突破丹方速选（一阶 ~ 八阶）</div>
          <div class="sec-sub">角色卡规定突破大境界必须使用对应突破丹药与指定主药；点选丹方即可核对储物袋药材并一键生成开炉指令。</div>
        </div>
      </div>
      <div class="recipe-grid" style="margin-top:10px;">${recipeCardsHtml}</div>
    </div>

    <div class="glass-box">
      <div class="slot-head">
        <div>
          <div class="sec-title">当前丹炉与火源配置 · 开炉炼制「${esc(activeRecipe.name)}」</div>
          <div class="sec-sub">${esc(activeRecipe.note)}</div>
        </div>
        <button type="button" class="pill-btn gold" data-start-alchemy="${activeRecipe.id}">✦ 依此丹方开炉炼丹</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;margin-top:9px;">
        ${equippedList
          .slice(0, 3)
          .map(
            f => `<div class="list-row" style="flex-direction:column;align-items:flex-start;gap:3px;">
              <div style="font-size:12px;"><b style="color:var(--gold-hi);">${esc(f.slotName)}：${esc(f.name)}</b> <span class="hc-tag gold">${f.tierLabel}</span></div>
              <div class="sec-sub" style="font-size:10.5px;">${esc(f.desc)}</div>
            </div>`
          )
          .join('')}
      </div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
        <input type="text" class="g-input" id="dy-custom-pill-name" style="flex:1;min-width:180px;" value="${esc(uiState.customPillName || '')}" placeholder="或自由炼丹：输入自定义丹药名与投入灵药（如：培元丹 / 百年黄精）" />
        <button type="button" class="pill-btn" data-start-custom-alchemy="1">自由开炉炼丹</button>
      </div>
    </div>
  `;
}

/* ==================== 3. 炼器房工作区（锻造新器 + 器物温养） ==================== */
export function renderForgeWorkspace(ctx, uiState) {
  const { stat, state, bonuses } = ctx;
  const hero = stat?.主角 || {};
  const forge = hero.炼器 || {};
  const artifacts = hero.器物 || {};

  const baseRate = Number(forge.成功率 || 0);
  const totalRate = Math.min(99, baseRate + bonuses.forgeSuccessBonus);
  const gauges = [
    { label: '炼器综合成功率', valText: `${totalRate}%（基础${baseRate}% + 加成${bonuses.forgeSuccessBonus}%）`, pct: totalRate, gold: true },
    { label: '炼器阶级 / 熟练度', valText: `${forge.阶级 || '未入门'} · ${Number(forge.熟练度 || 0)}%`, pct: Number(forge.熟练度 || 0) },
    { label: '器灵每轮自动修复', valText: `-${bonuses.forgeRepairPerTurn} 损耗度/轮`, pct: Math.min(100, bonuses.forgeRepairPerTurn * 10) },
    { label: '已锻造次数', valText: `${Number(forge.次数 || 0)} 次`, pct: Math.min(100, Number(forge.次数 || 0) * 5) },
  ];

  const artRows = Object.entries(artifacts).map(([name, obj]) => {
    const wear = Math.max(0, Math.min(100, Number(obj?.损耗度 || 0)));
    return `<div class="list-row">
      <div style="flex:1;min-width:0;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <b style="color:var(--gold-hi);">${esc(name)}</b>
          <span class="hc-tag gold">${esc(obj?.等级 || '法器')}</span>
          <span class="hc-tag">${esc(obj?.类型 || '器物')}</span>
          <span style="font-size:11px;color:${wear > 30 ? 'var(--crimson)' : 'var(--jade-hi)'};">损耗度 ${wear}% · ${esc(obj?.状态 || '正常')}</span>
        </div>
        <div class="sec-sub" style="margin-top:3px;">${esc(obj?.描述 || '暂无描述')}</div>
      </div>
      <button type="button" class="pill-btn" data-temper-artifact="${esc(name)}">温养/淬炼</button>
    </div>`;
  });

  return `
    ${renderHallHeroBanner('forge', state, bonuses, gauges)}
    <div class="glass-box">
      <div class="sec-title">开炉锻造新器</div>
      <div class="sec-sub">结合当前炼器房已装备的锻台、炉火、神锤与雷池器物，向酒馆发起高成功率锻造指令。</div>
      <div style="display:flex;gap:8px;margin-top:9px;flex-wrap:wrap;">
        <input type="text" class="g-input" id="dy-forge-name" style="flex:1;min-width:160px;" value="${esc(uiState.forgeTargetName || '')}" placeholder="欲锻造的法器/法宝名称（如：青莲灵剑）" />
        <input type="text" class="g-input" id="dy-forge-mats" style="flex:1.2;min-width:180px;" value="${esc(uiState.forgeMaterials || '')}" placeholder="投入主辅材料（如：天外陨铁、庚金精石）" />
        <button type="button" class="pill-btn gold" data-start-forge="1">✦ 开炉锻器</button>
      </div>
    </div>

    <div class="glass-box" style="display:flex;flex-direction:column;gap:8px;">
      <div class="sec-title">主角器物栏 · 温养与淬炼（每轮自动修复 -${bonuses.forgeRepairPerTurn}% 损耗）</div>
      ${artRows.length ? artRows.join('') : '<div class="empty-box">当前 MVU 器物栏暂无器物。</div>'}
    </div>
  `;
}

/* ==================== 4. 灵宠房工作区（多宠齐驻 + 喂养） ==================== */
export function renderPetsWorkspace(ctx) {
  const { stat, state, bonuses } = ctx;
  const petsObj = stat?.灵宠 && typeof stat.灵宠 === 'object' ? stat.灵宠 : {};
  const bag = stat?.主角?.储物袋 || {};
  const entries = Object.entries(petsObj);

  const gauges = [
    { label: '驻守灵宠席位', valText: `${bonuses.activePets.length} / ${bonuses.maxPetSlots} 席`, pct: (bonuses.activePets.length / Math.max(1, bonuses.maxPetSlots)) * 100, gold: true },
    { label: '灵宠协同生长加速', valText: `+${bonuses.petSpeedBonusPct}%`, pct: Math.min(100, 10 + bonuses.petSpeedBonusPct) },
  ];

  const feedItems = Object.entries(bag).filter(([k, v]) => Number(v?.数量 || 0) > 0 && !/灵石|仙石/.test(k));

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
            <div class="sec-sub">亲密 ${Number(obj?.亲密度 || 0)} · 灵力 ${Number(obj?.灵力 || 0)}</div>
          </div>
        </div>
        <div class="sec-sub">${esc(obj?.神通 || obj?.性格 || '随侍左右，助益灵田生长。')}</div>
        <div class="btn-row">
          <button type="button" class="pill-btn ${isOn ? 'danger' : 'gold'}" data-toggle-pet="${esc(name)}">${
            isOn ? '撤回驻守' : '派遣驻守灵田'
          }</button>
          <button type="button" class="pill-btn" data-feed-pet="${esc(name)}">投喂灵物</button>
        </div>
      </div>
    `;
  });

  return `
    ${renderHallHeroBanner('pets', state, bonuses, gauges)}
    <div class="glass-box">
      <div class="slot-head" style="margin-bottom:8px;">
        <span class="sec-title">收录灵宠（点击头像可自定义立绘）</span>
        <span class="sec-sub">可投喂袋内物品：${feedItems.length} 种</span>
      </div>
      ${cards.length ? `<div class="entity-grid">${cards.join('')}</div>` : '<div class="empty-box">当前 MVU 灵宠栏暂无契约灵宠。</div>'}
    </div>
  `;
}

/* ==================== 5. 迎客亭工作区（赠礼结缘） ==================== */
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
      <div class="sec-title">迎客亭 · 赠礼结缘（强制消耗储物袋原物）</div>
      <div class="sec-sub">选择赠礼对象与储物袋原物，支持友好 / 平淡 / 恶意三态快回（每态 5 句可自由切换编辑）。</div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px;margin-top:10px;max-height:168px;overflow-y:auto;">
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
                    <div style="min-width:0;flex:1;">
                      <div style="font-size:12.5px;font-weight:700;color:var(--gold-hi);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(r.name)}</div>
                      <div class="sec-sub" style="font-size:10.5px;">${esc(r.role)} · 好感 ${r.favor}</div>
                    </div>
                  </div>`;
                })
                .join('')
            : '<div class="empty-box" style="grid-column:1/-1;">当前对话中尚未检测到道侣、人物或灵宠。</div>'
        }
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center;">
        <select class="g-select" id="dy-gift-item-sel" style="flex:1;min-width:180px;">
          ${
            bagEntries.length
              ? bagEntries
                  .map(([k, v]) => `<option value="${esc(k)}" ${k === activeItemName ? 'selected' : ''}>${esc(k)}（库存 ${v.数量}）</option>`)
                  .join('')
              : '<option value="">储物袋暂无可赠原物</option>'
          }
        </select>
        <input type="number" class="g-input" id="dy-gift-qty" min="1" max="${maxQty}" value="${qty}" style="width:80px;" />
        <button type="button" class="pill-btn ${mood === 'friendly' ? 'gold' : ''}" data-gift-mood="friendly">友好(5句)</button>
        <button type="button" class="pill-btn ${mood === 'neutral' ? 'gold' : ''}" data-gift-mood="neutral">平淡(5句)</button>
        <button type="button" class="pill-btn ${mood === 'evil' ? 'danger' : ''}" data-gift-mood="evil">恶意(5句)</button>
        <button type="button" class="pill-btn" data-gift-next-phrase="1">换一句 (${vIdx + 1}/5)</button>
      </div>

      <textarea class="g-textarea" id="dy-gift-draft" style="margin-top:9px;">${esc(previewMsg)}</textarea>
      <div class="btn-row" style="justify-content:flex-end;">
        <button type="button" class="pill-btn gold" data-confirm-gift="1" ${!activeRec || !activeItemName ? 'disabled' : ''}>✦ 扣除原物并写入赠礼指令</button>
      </div>
    </div>
  `;
}
