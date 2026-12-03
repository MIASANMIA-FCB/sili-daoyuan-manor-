/**
 * 《道渊》玄天仙庄 · 真·种田流（SillyTavern 原生第三方插件入口）
 * - 纯浏览器 ES Modules，无构建步骤，锚定 import.meta.url，完全独立运行不依赖魔眼视界
 * - 同时支持与 Huamuy/daoyuan-mystic-eye 友好共存（悬浮球自动错位 + 立绘缓存复用）
 */

import {
  exportManorStateJson,
  importManorStateJson,
  loadManorState,
  settleTurnIfNeeded,
} from './core/manorState.js';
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
    const themeSel = rootNode.querySelector('#dy-manor-theme-select');
    const onlyDy = rootNode.querySelector('#dy-manor-only-daoyuan');
    const forceShow = rootNode.querySelector('#dy-manor-force-show');
    const autoSend = rootNode.querySelector('#dy-manor-auto-send');
    const importFile = rootNode.querySelector('#dy-manor-import-file');

    if (themeSel) {
      themeSel.value = settings.theme;
      themeSel.addEventListener('change', () => {
        saveSettings({ theme: themeSel.value });
        hud.applyTheme(themeSel.value);
      });
    }
    if (onlyDy) {
      onlyDy.checked = Boolean(settings.onlyDaoyuan);
      onlyDy.addEventListener('change', () => {
        saveSettings({ onlyDaoyuan: onlyDy.checked });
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

  const hud = new ManorHudController();
  hud.mount();
  await mountExtensionSettings(hud);
  syncItemTaggingPrompt();

  const unsub = subscribeHostEvents(
    async () => {
      const res = await settleTurnIfNeeded(false);
      if (res?.maturedNow > 0) {
        showToast(`玄天仙庄有 ${res.maturedNow} 株灵植成熟可采收！`, 'success');
      }
      syncItemTaggingPrompt();
    },
    () => {
      syncItemTaggingPrompt();
      hud.render();
    }
  );

  // 暴露轻量全局 API 供调试或其他插件联动
  hw.DaoyuanManor = {
    version: '1.0.0',
    open: () => hud.setOpen(true),
    close: () => hud.setOpen(false),
    refresh: () => hud.render(),
    settleTurn: () => settleTurnIfNeeded(true).then(() => hud.render()),
    setTheme: (themeKey) => {
      saveSettings({ theme: themeKey });
      hud.applyTheme(themeKey);
    },
    getState: () => loadManorState(),
  };

  hw[CLEANUP_KEY] = () => {
    unsub();
    clearItemTaggingPrompt();
    hud.destroy();
    getHostDocument().getElementById('dy-manor-ext-settings-root')?.remove();
    delete hw.DaoyuanManor;
  };

  ensureImageLibraryLoaded(false).then(() => hud.render());
  // 延迟 3 秒二次补拉道渊工坊 MOD 立绘（防止工坊远端脚本晚于本扩展加载完成）
  setTimeout(() => {
    ensureImageLibraryLoaded(false).then(() => hud.render());
  }, 3200);
  return hud;
}

// 自动在 DOM 就绪后启动
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => initDaoyuanManorExtension(), { once: true });
} else {
  initDaoyuanManorExtension();
}
