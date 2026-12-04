/**
 * 《道渊》玄天仙庄 · 真·种田流（SillyTavern 原生第三方插件入口 v1.6.0）
 * - 纯浏览器 ES Modules，无构建步骤，锚定 import.meta.url，完全独立运行
 * - 全量预存待办队列 + 下一轮随正文双向 MVU 同步 + 智能核账防漏补齐
 */

import {
  exportManorStateJson,
  importManorStateJson,
  loadManorState,
} from './core/manorState.js';
import {
  capturePreTurnBaseline,
  clearAllPendingOps,
  projectManorContext,
  registerPromptSyncHook,
  settleTurnIfNeeded,
} from './core/pendingSyncEngine.js';
import { clearItemTaggingPrompt, syncItemTaggingPrompt } from './core/promptInjector.js';
import {
  getHostDocument,
  getHostWindow,
  loadSettings,
  saveSettings,
  showToast,
  subscribeHostEvents,
} from './core/stHostAdapter.js';
import { ensureImageLibraryLoaded } from './modules/portraitManager.js';
import { ManorHudController } from './modules/hudRenderer.js';

const EXTENSION_BASE_URL = new URL('./', import.meta.url).href;
const CLEANUP_KEY = '__daoyuanManorNativeCleanup';

async function mountExtensionSettings(hud) {
  const doc = getHostDocument();
  const container = doc.getElementById('extensions_settings2') || doc.getElementById('extensions_settings');
  if (!container) return;
  if (doc.getElementById('dy-manor-ext-settings-root')) return;

  try {
    const res = await fetch(`${EXTENSION_BASE_URL}settings.html`);
    if (!res.ok) return;
    const html = await res.text();
    const wrapper = doc.createElement('div');
    wrapper.innerHTML = html;
    const rootNode = wrapper.firstElementChild;
    if (!rootNode) return;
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
        hud.refreshVisibility();
      });
    }
    if (allowAcquired) {
      allowAcquired.checked = settings.allowAcquiredManor !== false;
      allowAcquired.addEventListener('change', () => {
        saveSettings({ allowAcquiredManor: allowAcquired.checked });
        hud.refreshVisibility();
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
  } catch (err) {
    console.warn('[玄天仙庄] 挂载扩展设置页失败（本地预览可忽略）:', err);
  }
}

export async function initDaoyuanManorExtension() {
  const hw = getHostWindow();
  if (typeof hw[CLEANUP_KEY] === 'function') {
    try { hw[CLEANUP_KEY](); } catch {}
  }

  registerPromptSyncHook(() => syncItemTaggingPrompt());

  const hud = new ManorHudController();
  hud.mount();
  await mountExtensionSettings(hud);
  syncItemTaggingPrompt();

  let fallbackSettleTimer = null;

  const runSettlementAndNotify = async () => {
    if (fallbackSettleTimer) {
      clearTimeout(fallbackSettleTimer);
      fallbackSettleTimer = null;
    }
    const res = await settleTurnIfNeeded(false);
    if (res?.settled) {
      const msgs = [];
      if (res.committedOpsCount > 0) msgs.push(`${res.committedOpsCount} 项预存已随正文同步`);
      if (res.maturedNow > 0) msgs.push(`${res.maturedNow} 株灵植成熟可采收`);
      if (res.craftPromotions?.length) msgs.push(res.craftPromotions.join('、'));
      if (msgs.length) {
        showToast(`玄天仙庄：${msgs.join(' · ')}！`, 'success');
      }
    }
    syncItemTaggingPrompt();
    hud.render();
  };

  const unsub = subscribeHostEvents({
    onBeforeGenerate: () => {
      capturePreTurnBaseline();
      syncItemTaggingPrompt();
    },
    onMvuUpdated: () => {
      // 首选精准时机：MVU 已将新楼层 UpdateVariable 写入 stat_data，立即核账对账并推进仙庄回合
      runSettlementAndNotify();
    },
    onMessageRendered: () => {
      // 兜底时机：若本轮 AI 未输出 UpdateVariable 块（950ms 内未触发 mvu_variable_update_ended），仍确保仙庄预存与灵田正常结算
      if (fallbackSettleTimer) clearTimeout(fallbackSettleTimer);
      fallbackSettleTimer = setTimeout(() => {
        fallbackSettleTimer = null;
        runSettlementAndNotify();
      }, 950);
    },
    onFloorOrStateChanged: async () => {
      // 切档、删楼回退或重roll后同步校准快照
      await settleTurnIfNeeded(false);
      syncItemTaggingPrompt();
      hud.render();
    },
  });

  // 暴露全局 API 供调试或联动查询
  hw.DaoyuanManor = {
    version: '1.6.0',
    open: () => hud.setOpen(true),
    close: () => hud.setOpen(false),
    refresh: () => hud.render(),
    settleTurn: () => settleTurnIfNeeded(true).then(() => hud.render()),
    clearPending: () => {
      clearAllPendingOps();
      hud.render();
    },
    getState: () => loadManorState(),
    getProjected: () => projectManorContext(),
  };

  hw[CLEANUP_KEY] = () => {
    if (fallbackSettleTimer) clearTimeout(fallbackSettleTimer);
    unsub();
    registerPromptSyncHook(null);
    clearItemTaggingPrompt();
    hud.destroy();
    getHostDocument().getElementById('dy-manor-ext-settings-root')?.remove();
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
