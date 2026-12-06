/**
 * 《道渊》玄天仙庄 · 玄玉洞天（拓展与工坊共用入口 v1.9.8）
 * - 纯浏览器 ES Modules，无构建步骤，锚定 import.meta.url，完全独立运行
 * - 全量预存待办队列 + 双通道灵机解析（多直连渠道/SSE流式/思考模型兼容） + MVU 异步防抢跑时序锁
 */

import {
  exportManorStateJson,
  importManorStateJson,
  loadManorState,
} from './core/manorState.js';
import {
  capturePreTurnBaseline,
  preparePendingForReroll,
  clearAllPendingOps,
  projectManorContext,
  refreshCompanionFloor,
  registerPromptSyncHook,
  settleTurnIfNeeded,
} from './core/pendingSyncEngine.js';
import { clearItemTaggingPrompt, syncItemTaggingPrompt } from './core/promptInjector.js';
import { warmCompanionLore } from './core/companionLoreReader.js';
import { installWhisperDisplay } from './core/whisperDisplay.js';
import {
  BUILTIN_MVU_PRESET,
  deleteApiEndpoint,
  fetchBrokerModels,
  onBrokerStatusChange,
  parseImportedPresetJson,
  resolveActivePreset,
  runStandaloneManorBroker,
  saveApiEndpoint,
  switchApiEndpoint,
  testBrokerConnection,
} from './core/aiBroker.js';
import {
  getHostDocument,
  getHostWindow,
  getLatestFloorCursor,
  getSTContext,
  loadSettings,
  saveSettings,
  showToast,
  subscribeHostEvents,
} from './core/stHostAdapter.js';
import { ensureImageLibraryLoaded } from './modules/portraitManager.js';
import { ManorHudController } from './modules/hudRenderer.js';

const EXTENSION_BASE_URL = new URL('./', import.meta.url).href;
const CLEANUP_KEY = '__daoyuanManorNativeCleanup';
const SETTINGS_STYLE_ID = 'dy-manor-ext-settings-style';

function ensureExternalSettingsStyle(doc) {
  if (!doc?.head) return;
  const href = `${EXTENSION_BASE_URL}style.css?v=1.9.8`;
  const existing =
    doc.getElementById(SETTINGS_STYLE_ID) ||
    [...doc.head.querySelectorAll('link[rel="stylesheet"]')].find((el) => {
      const h = el.getAttribute('href') || '';
      return h === href || /daoyuan-manor\/style\.css(?:\?|$)/i.test(h);
    });
  if (existing) return;
  const link = doc.createElement('link');
  link.id = SETTINGS_STYLE_ID;
  link.rel = 'stylesheet';
  link.href = href;
  doc.head.appendChild(link);
}

async function mountExtensionSettings(hud) {
  const doc = getHostDocument();
  const container = doc.getElementById('extensions_settings2') || doc.getElementById('extensions_settings');
  if (!container) return null;
  doc.getElementById(SETTINGS_STYLE_ID)?.remove();
  ensureExternalSettingsStyle(doc);
  doc.getElementById('dy-manor-ext-settings-root')?.remove();

  try {
    const res = await fetch(`${EXTENSION_BASE_URL}settings.html?v=1.9.8`, { cache: 'no-store' });
    if (!res.ok) return null;
    const html = await res.text();
    const wrapper = doc.createElement('div');
    wrapper.innerHTML = html;
    const rootNode = wrapper.firstElementChild;
    if (!rootNode) return null;
    container.appendChild(rootNode);

    const settings = loadSettings();
    const onlyDy = rootNode.querySelector('#dy-manor-only-daoyuan');
    const allowAcquired = rootNode.querySelector('#dy-manor-allow-acquired');
    const forceShow = rootNode.querySelector('#dy-manor-force-show');
    const autoSend = rootNode.querySelector('#dy-manor-auto-send');
    const importFile = rootNode.querySelector('#dy-manor-import-file');

    if (onlyDy) {
      onlyDy.checked = Boolean(settings.onlyDaoyuan);
      onlyDy.addEventListener('change', () => {
        saveSettings({ onlyDaoyuan: onlyDy.checked });
        syncItemTaggingPrompt();
        hud.refreshVisibility();
      });
    }
    if (allowAcquired) {
      allowAcquired.checked = settings.allowAcquiredManor !== false;
      allowAcquired.addEventListener('change', () => {
        saveSettings({ allowAcquiredManor: allowAcquired.checked });
        hud.render();
      });
    }
    if (forceShow) {
      forceShow.checked = Boolean(settings.forceShow);
      forceShow.addEventListener('change', () => {
        saveSettings({ forceShow: forceShow.checked });
        hud.refreshVisibility();
      });
    }
    if (autoSend) {
      autoSend.checked = Boolean(settings.autoSend);
      autoSend.addEventListener('change', () => {
        saveSettings({ autoSend: autoSend.checked });
        hud.render();
      });
    }

    /* ===== v1.9.8 双通道灵机解析与多直连渠道控件绑定 ===== */
    const modeInline = rootNode.querySelector('#dy-manor-mode-inline');
    const modeStandalone = rootNode.querySelector('#dy-manor-mode-standalone');
    const standaloneBox = rootNode.querySelector('#dy-manor-standalone-box');

    const endpointSelect = rootNode.querySelector('#dy-manor-endpoint-select');
    const endpointNameInput = rootNode.querySelector('#dy-manor-endpoint-name');
    const apiUrlInput = rootNode.querySelector('#dy-manor-api-url');
    const apiKeyInput = rootNode.querySelector('#dy-manor-api-key');
    const keyToggleBtn = rootNode.querySelector('#dy-manor-key-toggle');
    const apiModelInput = rootNode.querySelector('#dy-manor-api-model');
    const modelSelectEl = rootNode.querySelector('#dy-manor-model-select');
    const fetchModelsBtn = rootNode.querySelector('#dy-manor-fetch-models-btn');
    const apiTempInput = rootNode.querySelector('#dy-manor-api-temp');
    const apiTimeoutInput = rootNode.querySelector('#dy-manor-api-timeout');
    const apiStreamChk = rootNode.querySelector('#dy-manor-api-stream');
    const saveApiBtn = rootNode.querySelector('#dy-manor-save-api-btn');
    const addEndpointBtn = rootNode.querySelector('#dy-manor-add-endpoint-btn');
    const delEndpointBtn = rootNode.querySelector('#dy-manor-del-endpoint-btn');
    const testApiBtn = rootNode.querySelector('#dy-manor-test-api-btn');


    const presetSelect = rootNode.querySelector('#dy-manor-preset-select');
    const presetImportBtn = rootNode.querySelector('#dy-manor-preset-import-btn');
    const presetImportFile = rootNode.querySelector('#dy-manor-preset-import-file');
    const presetDeleteBtn = rootNode.querySelector('#dy-manor-preset-delete-btn');
    const presetSummary = rootNode.querySelector('#dy-manor-preset-summary');
    const customSysInput = rootNode.querySelector('#dy-manor-custom-system');
    const customPostInput = rootNode.querySelector('#dy-manor-custom-post');
    const enablePrefillChk = rootNode.querySelector('#dy-manor-enable-prefill');
    const prefillTextInput = rootNode.querySelector('#dy-manor-prefill-text');
    const statusBar = rootNode.querySelector('#dy-manor-api-status');
    const runApiBtn = rootNode.querySelector('#dy-manor-run-api-btn');

    const setStatus = (text, tone = '') => {
      if (!statusBar) return;
      statusBar.textContent = text;
      statusBar.classList.toggle('is-ok', tone === 'ok');
      statusBar.classList.toggle('is-err', tone === 'err');
    };

    const readDirectFormValues = () => {
      const tempVal = Number(apiTempInput?.value);
      const timeoutVal = Number(apiTimeoutInput?.value);
      return {
        name: endpointNameInput?.value.trim() || '',
        apiUrl: apiUrlInput?.value.trim() || '',
        apiKey: apiKeyInput?.value.trim() || '',
        apiModel: apiModelInput?.value.trim() || '',
        apiTemperature: Math.max(0, Math.min(2, Number.isFinite(tempVal) ? tempVal : 0.7)),
        apiTimeoutMs: Math.max(5000, Math.min(180000, timeoutVal || 45000)),
        apiStream: apiStreamChk ? apiStreamChk.checked : true,
      };
    };

    const renderModelSelect = (models = [], currentModel = '') => {
      if (!modelSelectEl) return;
      const list = Array.isArray(models) ? models.filter(Boolean) : [];
      modelSelectEl.innerHTML = '';
      if (!list.length) {
        modelSelectEl.hidden = true;
        return;
      }
      const placeholder = doc.createElement('option');
      placeholder.value = '';
      placeholder.textContent = `▼ 从已拉取的 ${list.length} 个模型中点选…`;
      modelSelectEl.appendChild(placeholder);
      for (const id of list) {
        const opt = doc.createElement('option');
        opt.value = id;
        opt.textContent = id;
        if (currentModel && id === currentModel) opt.selected = true;
        modelSelectEl.appendChild(opt);
      }
      modelSelectEl.hidden = false;
    };

    const fillDirectFormFromSettings = (cur = loadSettings()) => {
      const activeEp = (cur.savedApiEndpoints || []).find((e) => e.id === cur.activeEndpointId);
      if (endpointNameInput) endpointNameInput.value = activeEp?.name || '';
      if (apiUrlInput) apiUrlInput.value = cur.apiUrl || '';
      if (apiKeyInput) apiKeyInput.value = cur.apiKey || '';
      if (apiModelInput) apiModelInput.value = cur.apiModel || '';
      if (apiTempInput) apiTempInput.value = String(cur.apiTemperature ?? 0.7);
      if (apiTimeoutInput) apiTimeoutInput.value = String(cur.apiTimeoutMs ?? 45000);
      if (apiStreamChk) apiStreamChk.checked = cur.apiStream !== false;
      renderModelSelect(activeEp?.cachedModels?.length ? activeEp.cachedModels : cur.cachedModels, cur.apiModel || '');
    };

    const refreshEndpointDropdown = (cur = loadSettings()) => {
      if (!endpointSelect) return;
      const list = Array.isArray(cur.savedApiEndpoints) ? cur.savedApiEndpoints : [];
      endpointSelect.innerHTML = '';
      const blank = doc.createElement('option');
      blank.value = '';
      blank.textContent = list.length ? '（当前未选已存渠道 · 可直接编辑并保存）' : '尚无已保存渠道 · 填写下方参数后点「保存配置」';
      endpointSelect.appendChild(blank);
      for (const ep of list) {
        const opt = doc.createElement('option');
        opt.value = ep.id;
        opt.textContent = ep.apiModel ? `${ep.name}（${ep.apiModel}）` : ep.name;
        if (cur.activeEndpointId === ep.id) opt.selected = true;
        endpointSelect.appendChild(opt);
      }
      if (delEndpointBtn) delEndpointBtn.disabled = !cur.activeEndpointId || !list.some((e) => e.id === cur.activeEndpointId);
    };

    const syncModeVisibility = () => {
      const cur = loadSettings();
      const isStand = cur.aiMode === 'standalone';
      if (modeInline) modeInline.checked = !isStand;
      if (modeStandalone) modeStandalone.checked = isStand;
      if (standaloneBox) standaloneBox.hidden = !isStand;

    };

    const refreshPresetDropdown = () => {
      if (!presetSelect) return;
      const cur = loadSettings();
      presetSelect.innerHTML = '';
      const opts = [
        { id: 'builtin_mvu', name: BUILTIN_MVU_PRESET.name },
        ...(cur.savedPresets || []).map((p) => ({ id: p.id, name: `导入 · ${p.name}` })),
        { id: 'manual', name: '纯手动自定义模式' },
      ];
      for (const o of opts) {
        const el = doc.createElement('option');
        el.value = o.id;
        el.textContent = o.name;
        if (cur.activePresetId === o.id) el.selected = true;
        presetSelect.appendChild(el);
      }
      const active = resolveActivePreset(cur);
      if (presetDeleteBtn) presetDeleteBtn.disabled = !String(cur.activePresetId || '').startsWith('user:');
      if (presetSummary) {
        const preN = active.prePrompts?.length || 0;
        const postN = active.postPrompts?.length || 0;
        presetSummary.textContent =
          active.id === 'manual'
            ? '当前为纯手动模式：仅使用下方自定义前置/后置提示词与黄金上下文切片。'
            : `当前生效：${active.name}（前置 ${preN} 条 · 后置交接 ${postN} 条${active.assistantPrefill ? ' · 含预填词' : ''}）。`;
      }
    };

    // 初始化表单值
    fillDirectFormFromSettings(settings);
    refreshEndpointDropdown(settings);
    if (customSysInput) customSysInput.value = settings.customSystemPrompt || '';
    if (customPostInput) customPostInput.value = settings.customPostPrompt || '';
    if (enablePrefillChk) enablePrefillChk.checked = Boolean(settings.enablePrefill);
    if (prefillTextInput) prefillTextInput.value = settings.prefillText || '思考已结束。';
    syncModeVisibility();
    refreshPresetDropdown();

    const curManorState = loadManorState();
    if (curManorState.lastApiError) {
      setStatus(`上轮解析失败：${curManorState.lastApiError}`, 'err');
    }

    for (const radio of [modeInline, modeStandalone].filter(Boolean)) {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        saveSettings({ aiMode: radio.value === 'standalone' ? 'standalone' : 'inline' });
        syncModeVisibility();
        syncItemTaggingPrompt();
      });
    }

    endpointSelect?.addEventListener('change', () => {
      const next = switchApiEndpoint(endpointSelect.value);
      fillDirectFormFromSettings(next);
      refreshEndpointDropdown(next);
      const ep = (next.savedApiEndpoints || []).find((e) => e.id === next.activeEndpointId);
      if (ep) {
        setStatus(`已切换至直连渠道「${ep.name}」`, 'ok');
        showToast(`已切换至渠道「${ep.name}」`, 'info');
      }
    });

    apiUrlInput?.addEventListener('change', () => saveSettings({ apiUrl: apiUrlInput.value.trim() }));
    apiKeyInput?.addEventListener('change', () => saveSettings({ apiKey: apiKeyInput.value.trim() }));
    apiModelInput?.addEventListener('change', () => saveSettings({ apiModel: apiModelInput.value.trim() }));
    apiTempInput?.addEventListener('change', () => {
      const v = Math.max(0, Math.min(2, Number(apiTempInput.value) || 0.7));
      apiTempInput.value = String(v);
      saveSettings({ apiTemperature: v });
    });
    apiTimeoutInput?.addEventListener('change', () => {
      const v = Math.max(5000, Math.min(180000, Number(apiTimeoutInput.value) || 45000));
      apiTimeoutInput.value = String(v);
      saveSettings({ apiTimeoutMs: v });
    });
    apiStreamChk?.addEventListener('change', () => saveSettings({ apiStream: apiStreamChk.checked }));
    keyToggleBtn?.addEventListener('click', () => {
      if (!apiKeyInput) return;
      apiKeyInput.type = apiKeyInput.type === 'password' ? 'text' : 'password';
    });

    modelSelectEl?.addEventListener('change', () => {
      if (!modelSelectEl.value) return;
      if (apiModelInput) apiModelInput.value = modelSelectEl.value;
      saveSettings({ apiModel: modelSelectEl.value });
      const cur = loadSettings();
      if (cur.activeEndpointId) {
        const updated = saveApiEndpoint({ ...readDirectFormValues(), apiModel: modelSelectEl.value });
        refreshEndpointDropdown(updated);
      }
      setStatus(`已选用模型：${modelSelectEl.value}`, 'ok');
    });

    saveApiBtn?.addEventListener('click', () => {
      const form = readDirectFormValues();
      const updated = saveApiEndpoint(form, { createNew: false });
      fillDirectFormFromSettings(updated);
      refreshEndpointDropdown(updated);
      const ep = (updated.savedApiEndpoints || []).find((e) => e.id === updated.activeEndpointId);
      setStatus(`已保存直连配置「${ep?.name || '当前渠道'}」`, 'ok');
      showToast('独立 API 配置已保存', 'success');
    });

    addEndpointBtn?.addEventListener('click', () => {
      const form = readDirectFormValues();
      const updated = saveApiEndpoint(form, { createNew: true });
      fillDirectFormFromSettings(updated);
      refreshEndpointDropdown(updated);
      const ep = (updated.savedApiEndpoints || []).find((e) => e.id === updated.activeEndpointId);
      setStatus(`已另存新渠道「${ep?.name || '直连渠道'}」`, 'ok');
      showToast(`已另存新渠道「${ep?.name || '直连渠道'}」`, 'success');
    });

    delEndpointBtn?.addEventListener('click', () => {
      const cur = loadSettings();
      if (!cur.activeEndpointId) return;
      const updated = deleteApiEndpoint(cur.activeEndpointId);
      refreshEndpointDropdown(updated);
      if (endpointNameInput) endpointNameInput.value = '';
      setStatus('已删除当前选中的直连渠道。');
      showToast('已删除该直连渠道', 'info');
    });

    fetchModelsBtn?.addEventListener('click', async () => {
      const form = readDirectFormValues();
      saveSettings({ apiUrl: form.apiUrl, apiKey: form.apiKey });
      fetchModelsBtn.disabled = true;
      setStatus('正在拉取模型列表…');
      try {
        const models = await fetchBrokerModels(form);
        const curModel = apiModelInput?.value.trim() || models[0] || '';
        if (models.length && apiModelInput && !apiModelInput.value.trim()) {
          apiModelInput.value = models[0];
        }
        const cur = loadSettings();
        if (cur.activeEndpointId) {
          const updated = saveApiEndpoint({ ...readDirectFormValues(), apiModel: curModel, cachedModels: models });
          refreshEndpointDropdown(updated);
        } else {
          saveSettings({ apiModel: curModel, cachedModels: models });
        }
        renderModelSelect(models, curModel);
        setStatus(`已拉取 ${models.length} 个模型，可在下方下拉框直接点选。`, 'ok');
        showToast(`已拉取 ${models.length} 个可选模型`, 'success');
      } catch (err) {
        const reason = String(err?.message || err);
        setStatus(`拉取模型失败：${reason}`, 'err');
        showToast(`拉取模型失败：${reason}`, 'error');
      } finally {
        fetchModelsBtn.disabled = false;
      }
    });

    const handleTestConnection = async (btn) => {
      const form = readDirectFormValues();
      saveSettings({
        apiUrl: form.apiUrl,
        apiKey: form.apiKey,
        apiModel: form.apiModel,
        apiTemperature: form.apiTemperature,
        apiTimeoutMs: form.apiTimeoutMs,
        apiStream: form.apiStream,
      });
      if (btn) btn.disabled = true;
      setStatus('正在测试独立接口连接…');
      try {
        const r = await testBrokerConnection();
        setStatus(`连接成功 · 延迟 ${r.latencyMs}ms`, 'ok');
        showToast(`独立接口连接成功（${r.latencyMs}ms）`, 'success');
      } catch (err) {
        const reason = String(err?.message || err);
        setStatus(`连接失败：${reason}`, 'err');
        showToast(`连接失败：${reason}`, 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    };

    testApiBtn?.addEventListener('click', () => handleTestConnection(testApiBtn));

    presetSelect?.addEventListener('change', () => {
      saveSettings({ activePresetId: presetSelect.value });
      refreshPresetDropdown();
    });
    presetImportBtn?.addEventListener('click', () => presetImportFile?.click());
    presetImportFile?.addEventListener('change', async () => {
      const file = presetImportFile.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const imported = parseImportedPresetJson(text, file.name);
        const cur = loadSettings();
        const nextSaved = [...(cur.savedPresets || []), imported];
        const nextPatch = { savedPresets: nextSaved, activePresetId: imported.id };
        if (imported.assistantPrefill && prefillTextInput) {
          prefillTextInput.value = imported.assistantPrefill;
          nextPatch.prefillText = imported.assistantPrefill;
        }
        saveSettings(nextPatch);
        refreshPresetDropdown();
        setStatus(`已导入预设「${imported.name}」（前 ${imported.prePrompts.length} / 后 ${imported.postPrompts.length} 条）。`, 'ok');
        showToast(`已导入预设「${imported.name}」`, 'success');
      } catch (err) {
        const reason = String(err?.message || err);
        setStatus(`预设导入失败：${reason}`, 'err');
        showToast(`预设导入失败：${reason}`, 'error');
      }
      presetImportFile.value = '';
    });
    presetDeleteBtn?.addEventListener('click', () => {
      const cur = loadSettings();
      if (!String(cur.activePresetId || '').startsWith('user:')) return;
      const nextSaved = (cur.savedPresets || []).filter((p) => p.id !== cur.activePresetId);
      saveSettings({ savedPresets: nextSaved, activePresetId: 'builtin_mvu' });
      refreshPresetDropdown();
      setStatus('已删除该导入预设，恢复为内置 MVU 1.1 适配版。');
    });

    customSysInput?.addEventListener('change', () => saveSettings({ customSystemPrompt: customSysInput.value }));
    customPostInput?.addEventListener('change', () => saveSettings({ customPostPrompt: customPostInput.value }));
    enablePrefillChk?.addEventListener('change', () => saveSettings({ enablePrefill: enablePrefillChk.checked }));
    prefillTextInput?.addEventListener('change', () => saveSettings({ prefillText: prefillTextInput.value }));

    runApiBtn?.addEventListener('click', async () => {
      const cur = loadSettings();
      if (cur.aiMode !== 'standalone') {
        showToast('请先在上方切换为「独立 API 解析」模式再手动解析', 'warning');
        return;
      }
      runApiBtn.disabled = true;
      setStatus('正在向独立 API 发起合包解析…');
      try {
        const r = await runStandaloneManorBroker({
          onUpdated: () => {
            syncItemTaggingPrompt();
            hud.render();
          },
        });
        if (r.ok && r.skipped) {
          setStatus(r.reason || '当前无待解析项目。', 'ok');
          showToast(r.reason || '当前无待解析项目', 'info');
        } else if (r.ok) {
          const s = r.summary || {};
          const parts = [];
          if (s.market) parts.push(`鉴宝 ${s.market} 件`);
          if (s.profiles) parts.push(`终审 ${s.profiles} 人`);
          if (s.whispers) parts.push(`暗笺 ${s.whispers} 殿`);
          if (s.event) parts.push('奇遇 1 封');
          const msg = `解析完成：${parts.join(' · ') || '已落盘'}`;
          setStatus(msg, 'ok');
          showToast(`玄天仙庄 · ${msg}`, 'success');
          hud.render();
        }
      } finally {
        runApiBtn.disabled = false;
      }
    });

    const unsubBrokerStatus = onBrokerStatusChange((ev) => {
      if (ev.status === 'running') setStatus('独立 API 正在后台合包解析本轮仙庄动态…');
      else if (ev.status === 'error') setStatus(`独立 API 解析失败：${ev.reason}`, 'err');
      else if (ev.status === 'ok') {
        const s = ev.summary || {};
        const parts = [];
        if (s.market) parts.push(`鉴宝 ${s.market}`);
        if (s.profiles) parts.push(`终审 ${s.profiles}`);
        if (s.whispers) parts.push(`暗笺 ${s.whispers}`);
        if (s.event) parts.push('奇遇');
        setStatus(`本轮解析完成（${parts.join(' / ') || '无变更'}）`, 'ok');
      }
    });

    rootNode.querySelector('#dy-manor-open-btn')?.addEventListener('click', () => {
      hud.setOpen(true);
    });
    rootNode.querySelector('#dy-manor-sync-portraits-btn')?.addEventListener('click', async () => {
      await ensureImageLibraryLoaded(true);
      showToast('已同步道渊最新立绘库！', 'success');
      hud.render();
    });
    rootNode.querySelector('#dy-manor-export-btn')?.addEventListener('click', () => {
      const blob = new Blob([exportManorStateJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = url;
      a.download = `daoyuan-manor-save-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已导出当前会话庄园存档 JSON', 'success');
    });
    rootNode.querySelector('#dy-manor-import-btn')?.addEventListener('click', () => {
      importFile?.click();
    });
    importFile?.addEventListener('change', async () => {
      const file = importFile.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        importManorStateJson(text);
        syncItemTaggingPrompt();
        showToast('存档导入成功！', 'success');
        hud.render();
      } catch {
        showToast('导入失败：JSON 格式无效', 'error');
      }
      importFile.value = '';
    });

    return unsubBrokerStatus;
  } catch (err) {
    console.warn('[玄天仙庄] 挂载扩展设置页失败（本地预览可忽略）:', err);
    return null;
  }
}

export async function initDaoyuanManorExtension() {
  const hw = getHostWindow();
  if (typeof hw[CLEANUP_KEY] === 'function') {
    try { hw[CLEANUP_KEY](); } catch {}
  }

  registerPromptSyncHook(() => syncItemTaggingPrompt());

  const hud = new ManorHudController();
  const detachDisplay = installWhisperDisplay(getHostDocument());
  let disposed = false;
  const warm = async () => {
    try {
      await warmCompanionLore();
      if (disposed) return;
      refreshCompanionFloor();
      syncItemTaggingPrompt();
      hud.render();
    } catch (error) {
      console.warn('[玄天仙庄] 暂用本地人物资料', error);
    }
  };
  hud.onOpenCompanion = warm;
  const initial = await settleTurnIfNeeded(false);
  if (initial?.reason) showToast(initial.reason, 'warning');
  hud.mount();
  void warm();
  const unsubBrokerStatus = await mountExtensionSettings(hud);
  syncItemTaggingPrompt();

  let fallbackSettleTimer = null;
  let mvuUpdating = false;
  let mvuGuardTimer = null;
  let abortedFloor = null;
  let lastBeforeGenKey = '';
  let lastBeforeGenTs = 0;

  const latestReplySnapshot = () => {
    const cursor = getLatestFloorCursor();
    const last = getSTContext()?.chat?.[cursor.msgId] ?? getSTContext()?.chat?.at(-1);
    const body = last && !last.is_user ? String(last.swipes?.[last.swipe_id ?? 0] ?? last.mes ?? '') : '';
    return { cursorKey: cursor.key, rawLen: body.length, body };
  };

  const markCurrentFloorAborted = () => {
    const snap = latestReplySnapshot();
    abortedFloor = { cursorKey: snap.cursorKey, rawLen: snap.rawLen };
  };

  const isCurrentFloorAborted = () => {
    if (!abortedFloor) return false;
    const snap = latestReplySnapshot();
    if (snap.cursorKey !== abortedFloor.cursorKey || snap.rawLen !== abortedFloor.rawLen) {
      // 楼层已推进、切换分支或原地重新生成了新正文，自动解除旧残缺楼层封锁，绝不污染后续回合！
      abortedFloor = null;
      return false;
    }
    return true;
  };

  const clearFallbackTimer = () => {
    if (fallbackSettleTimer) {
      clearTimeout(fallbackSettleTimer);
      fallbackSettleTimer = null;
    }
  };
  const clearMvuGuard = () => {
    if (mvuGuardTimer) {
      clearTimeout(mvuGuardTimer);
      mvuGuardTimer = null;
    }
  };

  const runSettlementAndNotify = async (retryCount = 0) => {
    clearFallbackTimer();
    const res = await settleTurnIfNeeded(false);
    // 若新正文已渲染完毕但慢速/异步 MVU 尚未把 stat_data 写到新楼层，自动温和轮询重试最多 8 次（覆盖约 12 秒窗口）
    if (res?.waitingVariables && !disposed && retryCount < 8 && !mvuUpdating && !isCurrentFloorAborted()) {
      fallbackSettleTimer = setTimeout(() => {
        fallbackSettleTimer = null;
        if (!mvuUpdating && !isCurrentFloorAborted() && !disposed) {
          void runSettlementAndNotify(retryCount + 1);
        }
      }, 1500);
      return res;
    }
    if (res?.reason && !res.settled) showToast(res.reason, 'warning');
    if (res?.settled) {
      const msgs = [];
      if (res.committedOpsCount > 0) msgs.push(`${res.committedOpsCount} 项预存已随正文同步`);
      if (res.maturedNow > 0) msgs.push(`${res.maturedNow} 株灵植成熟可采收`);
      if (res.sparedMaterials?.length) msgs.push(`护材保住${res.sparedMaterials.join('、')}`);
      if (res.craftPromotions?.length) msgs.push(res.craftPromotions.join('、'));
      if (msgs.length) {
        showToast(`玄天仙庄：${msgs.join(' · ')}！`, 'success');
      }
      if (res.skippedOps?.length) {
        const labels = res.skippedOps.map((x) => `${x.label}（${x.reason}）`).join('；');
        showToast(`部分预存因剧情变动已自动略过：${labels}`, 'warning');
      }
    }
    if (res?.needsStandaloneBroker && !disposed) {
      void runStandaloneManorBroker({
        ops: res.appliedOps || [],
        onUpdated: () => {
          if (!disposed) {
            syncItemTaggingPrompt();
            hud.render();
          }
        },
      });
    }
    syncItemTaggingPrompt();
    hud.render();
    return res;
  };

  // 打开仙庄悬浮球或点击顶栏 ↻ 刷新时，顺带自愈检查是否存在因手机后台节流漏结算的已完成楼层
  hud.onOpenPanel = () => {
    if (!disposed && !mvuUpdating && !isCurrentFloorAborted()) {
      void runSettlementAndNotify(0);
    }
  };
  hud.onManualSync = async () => {
    if (!disposed && !mvuUpdating && !isCurrentFloorAborted()) {
      await runSettlementAndNotify(0);
    }
  };

  const hasInlineUpdateBlockInLatestReply = () => {
    const snap = latestReplySnapshot();
    return Boolean(snap.body && /<UpdateVariable\b/i.test(snap.body));
  };

  const unsub = subscribeHostEvents({
    onChatChanged: () => {
      mvuUpdating = false;
      abortedFloor = null;
      clearFallbackTimer();
      clearMvuGuard();
      warm();
    },
    onBeforeGenerate: (type, _opts, dryRun) => {
      if (dryRun === true || type === 'quiet') return;
      mvuUpdating = false;
      abortedFloor = null;
      clearFallbackTimer();
      clearMvuGuard();
      const restored = preparePendingForReroll(typeof type === 'string' ? type : '');
      const curKey = `${getLatestFloorCursor().key}:${loadManorState().pendingOps.map((o) => o.id).join(',')}`;
      const now = Date.now();
      if (curKey !== lastBeforeGenKey || now - lastBeforeGenTs > 350) {
        lastBeforeGenKey = curKey;
        lastBeforeGenTs = now;
        capturePreTurnBaseline(true);
      }
      syncItemTaggingPrompt();
      if (restored) hud.render();
    },
    onGenerationStopped: () => {
      // 玩家手动中止或生成报错中断：仅锁定当前残缺楼层快照不予结算，绝不波及后续新回合！
      mvuUpdating = false;
      markCurrentFloorAborted();
      clearFallbackTimer();
      clearMvuGuard();
      syncItemTaggingPrompt();
      hud.render();
    },
    onMvuStarted: () => {
      // v1.9.8 时序防抢跑：MVU 异步模型已启动，立即挂起短兜底定时器，静待 MVU 写库完成
      mvuUpdating = true;
      clearFallbackTimer();
      clearMvuGuard();
      mvuGuardTimer = setTimeout(() => {
        mvuGuardTimer = null;
        if (mvuUpdating && !disposed) {
          mvuUpdating = false;
          void runSettlementAndNotify(0);
        }
      }, 60000);
    },
    onMvuUpdated: () => {
      // 首选精准时机：MVU 已将新楼层变量彻底落盘，立即解除挂起并按序执行仙庄结算 -> 独立 API 解析
      mvuUpdating = false;
      abortedFloor = null;
      clearMvuGuard();
      void runSettlementAndNotify(0);
    },
    onMvuEndedOrFailed: () => {
      // MVU 变量更新报错失败（常伴随正文报错或截断）：仅锁定当前故障楼层快照，原样保留预存待重 Roll
      mvuUpdating = false;
      markCurrentFloorAborted();
      clearFallbackTimer();
      clearMvuGuard();
      syncItemTaggingPrompt();
      hud.render();
    },
    onMessageRendered: () => {
      // 若 MVU 异步更新已显式开始，或当前楼层正是刚发生生成中断/MVU失败的那一层，暂不启动兜底结算
      if (mvuUpdating) return;
      if (isCurrentFloorAborted()) return;
      clearFallbackTimer();
      // 若宿主存在活跃 Mvu 且正文不含内联 <UpdateVariable>，疑似外部异步 MVU 即将启动，温和放宽等待至 2600ms
      const hasActiveMvu = Boolean(hw.Mvu || window.Mvu);
      const delayMs = hasActiveMvu && !hasInlineUpdateBlockInLatestReply() ? 2600 : 950;
      fallbackSettleTimer = setTimeout(() => {
        fallbackSettleTimer = null;
        if (!mvuUpdating && !isCurrentFloorAborted() && !disposed) void runSettlementAndNotify(0);
      }, delayMs);
    },
    onFloorOrStateChanged: async () => {
      // 切档、删楼回退、重roll或异步 Mvu 就绪后同步校准快照
      mvuUpdating = false;
      clearMvuGuard();
      const result = await settleTurnIfNeeded(false);
      if (result?.reason) showToast(result.reason, 'warning');
      syncItemTaggingPrompt();
      hud.render();
    },
  });

  // 暴露全局 API 供调试或联动查询
  hw.DaoyuanManor = {
    version: '1.9.8',
    open: () => hud.setOpen(true),
    close: () => hud.setOpen(false),
    refresh: () => hud.render(),
    settleTurn: () => settleTurnIfNeeded(false).then(() => hud.render()),
    runBroker: () => runStandaloneManorBroker({ onUpdated: () => hud.render() }),
    clearPending: () => {
      clearAllPendingOps();
      hud.render();
    },
    getState: () => loadManorState(),
    getProjected: () => projectManorContext(),
  };

  hw[CLEANUP_KEY] = () => {
    disposed = true;
    detachDisplay();
    if (typeof unsubBrokerStatus === 'function') unsubBrokerStatus();
    clearFallbackTimer();
    clearMvuGuard();
    unsub();
    registerPromptSyncHook(null);
    clearItemTaggingPrompt();
    hud.destroy();
    const doc = getHostDocument();
    doc.getElementById('dy-manor-ext-settings-root')?.remove();
    doc.getElementById(SETTINGS_STYLE_ID)?.remove();
    delete hw.DaoyuanManor;
  };

  ensureImageLibraryLoaded(false).then(() => hud.render());
  setTimeout(() => {
    ensureImageLibraryLoaded(false).then(() => hud.render());
  }, 3200);
  return hud;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => initDaoyuanManorExtension(), { once: true });
} else {
  initDaoyuanManorExtension();
}
