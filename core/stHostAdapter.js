/**
 * SillyTavern / MVU / TavernHelper 宿主持久化与跨帧桥接层
 * 借鉴 daoyuan-mystic-eye 的原生插件框架，同时 100% 支持无魔眼独立运行。
 */

const SETTINGS_KEY = 'daoyuan_manor_ext_settings_v1';
const STATE_PREFIX = 'daoyuan_manor_save_v4:';
const LAYOUT_KEY = 'daoyuan_manor_layout_v5';

export const DEFAULT_SETTINGS = {
  theme: 'pine-gold',
  onlyDaoyuan: true,
  forceShow: false,
  autoSend: false,
};

export function getHostWindow() {
  try {
    if (window.SillyTavern || window.Mvu || window.TavernHelper) return window;
    if (window.parent && (window.parent.SillyTavern || window.parent.Mvu || window.parent.TavernHelper)) {
      return window.parent;
    }
  } catch {}
  return window;
}

export function getHostDocument() {
  return getHostWindow().document;
}

export function getSTContext() {
  const hw = getHostWindow();
  try {
    if (hw.SillyTavern && typeof hw.SillyTavern.getContext === 'function') {
      return hw.SillyTavern.getContext();
    }
  } catch {}
  return null;
}

export function getStorage() {
  try { return getHostWindow().localStorage; } catch { return window.localStorage; }
}

export function readJson(key, fallback) {
  try {
    const raw = getStorage().getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key, val) {
  try {
    getStorage().setItem(key, JSON.stringify(val));
  } catch {}
}

export function loadSettings() {
  return { ...DEFAULT_SETTINGS, ...(readJson(SETTINGS_KEY, {}) || {}) };
}

export function saveSettings(patch) {
  const next = { ...loadSettings(), ...(patch || {}) };
  writeJson(SETTINGS_KEY, next);
  return next;
}

export function loadLayout() {
  return readJson(LAYOUT_KEY, null);
}

export function saveLayout(layout) {
  writeJson(LAYOUT_KEY, layout);
}

export function getChatScopeId() {
  const ctx = getSTContext();
  if (ctx?.chatId) return String(ctx.chatId);
  const hw = getHostWindow();
  try {
    if (typeof hw.getCurrentChatId === 'function') {
      const id = hw.getCurrentChatId();
      if (id) return String(id);
    }
  } catch {}
  const mvu = readLatestMvuData();
  const name = mvu?.stat_data?.主角?.姓名;
  return name ? `hero_${name}` : 'default_chat';
}

export function getStateStorageKey() {
  return STATE_PREFIX + getChatScopeId();
}

export function getLatestMessageId() {
  const ctx = getSTContext();
  if (Array.isArray(ctx?.chat) && ctx.chat.length > 0) {
    return ctx.chat.length - 1;
  }
  const hw = getHostWindow();
  try {
    if (typeof hw.getLastMessageId === 'function') {
      return hw.getLastMessageId();
    }
    if (hw.TavernHelper && typeof hw.TavernHelper.getLastMessageId === 'function') {
      return hw.TavernHelper.getLastMessageId();
    }
  } catch {}
  return -1;
}

export function readLatestMvuData() {
  const hw = getHostWindow();
  // 1. 优先 Mvu.getMvuData
  try {
    if (hw.Mvu && typeof hw.Mvu.getMvuData === 'function') {
      const data = hw.Mvu.getMvuData({ type: 'message', message_id: 'latest' });
      if (data && data.stat_data) return data;
    }
  } catch {}
  // 2. TavernHelper.getVariables 兜底
  try {
    const th = hw.TavernHelper || hw;
    if (typeof th.getVariables === 'function') {
      const vars = th.getVariables({ type: 'message', message_id: 'latest' });
      if (vars && vars.stat_data) return vars;
    }
  } catch {}
  // 3. SillyTavern chat 最新消息 variables 兜底
  try {
    const ctx = getSTContext();
    if (Array.isArray(ctx?.chat)) {
      for (let i = ctx.chat.length - 1; i >= 0; i--) {
        const msg = ctx.chat[i];
        const swipeId = msg?.swipe_id ?? 0;
        const vars = msg?.variables?.[swipeId] || msg?.variables?.[0];
        if (vars && vars.stat_data) return vars;
      }
    }
  } catch {}
  // 4. 本地预览 mock 兜底
  try {
    if (hw.__DY_MANOR_MOCK_MVU__) return hw.__DY_MANOR_MOCK_MVU__;
  } catch {}
  return null;
}

export async function mutateMvuData(mutator) {
  const hw = getHostWindow();
  // 1. 优先 Mvu.replaceMvuData
  try {
    if (hw.Mvu && typeof hw.Mvu.getMvuData === 'function' && typeof hw.Mvu.replaceMvuData === 'function') {
      const current = hw.Mvu.getMvuData({ type: 'message', message_id: 'latest' });
      if (current && current.stat_data) {
        const cloned = structuredClone(current);
        const res = await mutator(cloned.stat_data, cloned);
        if (res === false) return { ok: false };
        await hw.Mvu.replaceMvuData(cloned, { type: 'message', message_id: 'latest' });
        return { ok: true, data: cloned };
      }
    }
  } catch (err) {
    console.warn('[玄天仙庄] Mvu.replaceMvuData 失败，尝试兜底方案:', err);
  }
  // 2. TavernHelper.insertOrAssignVariables 兜底
  try {
    const th = hw.TavernHelper || hw;
    const current = readLatestMvuData();
    if (current && current.stat_data && typeof th.insertOrAssignVariables === 'function') {
      const cloned = structuredClone(current);
      const res = await mutator(cloned.stat_data, cloned);
      if (res === false) return { ok: false };
      await th.insertOrAssignVariables({ stat_data: cloned.stat_data }, { type: 'message', message_id: 'latest' });
      return { ok: true, data: cloned };
    }
  } catch {}
  // 3. 本地预览 mock 兜底
  if (hw.__DY_MANOR_MOCK_MVU__?.stat_data) {
    const res = await mutator(hw.__DY_MANOR_MOCK_MVU__.stat_data, hw.__DY_MANOR_MOCK_MVU__);
    if (res === false) return { ok: false };
    return { ok: true, data: hw.__DY_MANOR_MOCK_MVU__ };
  }
  return { ok: false, reason: '未检测到 MVU 变量系统（请确认在《道渊》对话中运行）' };
}

export function isDaoyuanCardActive() {
  const ctx = getSTContext();
  const charName = String(ctx?.name2 || ctx?.characters?.[ctx?.characterId]?.name || '');
  if (/道渊/.test(charName)) return true;
  const mvu = readLatestMvuData();
  if (mvu?.stat_data?.主角 && (mvu.stat_data.主角.气运 || mvu.stat_data.主角.储物袋 || mvu.stat_data.主角.灵根)) {
    return true;
  }
  return false;
}

export function checkFarmingFortune(statData) {
  const fortunes = statData?.主角?.气运;
  if (!fortunes || typeof fortunes !== 'object') {
    return { hasFortune: false, suppressed: false, suppressedText: '' };
  }
  for (const [key, val] of Object.entries(fortunes)) {
    if (key.includes('真·种田流') || key.includes('真种田流') || key === '种田流') {
      const sup = String(val?.压制状态 || '');
      const suppressed = Boolean(sup && sup !== '正常' && sup !== '无' && sup !== '未压制');
      return { hasFortune: true, key, info: val, suppressed, suppressedText: sup };
    }
  }
  return { hasFortune: false, suppressed: false, suppressedText: '' };
}

export function hasMysticEyeInstalled() {
  const hw = getHostWindow();
  const doc = getHostDocument();
  return Boolean(
    hw.DaoyuanMysticEye ||
    doc.getElementById('nyp-mvu-floating-drawer') ||
    doc.getElementById('nyp-mvu-launcher')
  );
}

export function fillOrSendTavernPrompt(text, autoSend = false) {
  const hw = getHostWindow();
  const doc = getHostDocument();
  const msg = String(text || '').trim();
  if (!msg) return false;

  if (autoSend) {
    try {
      const th = hw.TavernHelper || hw;
      if (typeof th.triggerSlash === 'function') {
        th.triggerSlash(`/send ${msg} | /trigger`);
        return true;
      }
    } catch {}
  }

  const ta = doc.getElementById('send_textarea');
  if (ta) {
    ta.value = msg;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.dispatchEvent(new Event('change', { bubbles: true }));
    ta.focus();
    if (autoSend) {
      const sendBtn = doc.getElementById('send_but');
      if (sendBtn) sendBtn.click();
    }
    return true;
  }
  return false;
}

export function showToast(message, type = 'info') {
  const hw = getHostWindow();
  try {
    if (hw.toastr && typeof hw.toastr[type] === 'function') {
      hw.toastr[type](message, '玄天仙庄');
      return;
    }
  } catch {}
  console.log(`[玄天仙庄][${type}] ${message}`);
}

export function subscribeHostEvents(onTurnAdvance, onStateRefresh) {
  const stops = [];
  const hw = getHostWindow();
  const ctx = getSTContext();

  // 1. SillyTavern eventSource
  try {
    const es = ctx?.eventSource || hw.eventSource;
    const et = ctx?.eventTypes || hw.event_types;
    if (es && typeof es.on === 'function' && et) {
      const hRecv = () => { onTurnAdvance?.(); onStateRefresh?.(); };
      const hChanged = () => { onStateRefresh?.(); };
      const recvEv = et.CHARACTER_MESSAGE_RENDERED || et.MESSAGE_RECEIVED;
      if (recvEv) {
        es.on(recvEv, hRecv);
        stops.push(() => es.removeListener?.(recvEv, hRecv));
      }
      [et.CHAT_CHANGED, et.MESSAGE_EDITED, et.MESSAGE_SWIPED, et.MESSAGE_DELETED].filter(Boolean).forEach(ev => {
        es.on(ev, hChanged);
        stops.push(() => es.removeListener?.(ev, hChanged));
      });
    }
  } catch {}

  // 2. TavernHelper eventOn (MVU_VARIABLE_UPDATE_ENDED)
  try {
    const evOn = hw.eventOn || hw.TavernHelper?.eventOn;
    if (typeof evOn === 'function') {
      const hMvu = () => { onStateRefresh?.(); };
      const s1 = evOn('mvu_variable_update_ended', hMvu);
      if (s1 && typeof s1.stop === 'function') stops.push(() => s1.stop());
      else if (typeof s1 === 'function') stops.push(s1);
    }
  } catch {}

  // 3. 监听道渊工坊 MOD / 状态栏立绘更新广播事件
  try {
    const onImgChanged = () => { onStateRefresh?.(); };
    hw.addEventListener('daoyuan_portraits_changed', onImgChanged);
    hw.addEventListener('daoyuan_images_changed', onImgChanged);
    stops.push(() => {
      hw.removeEventListener('daoyuan_portraits_changed', onImgChanged);
      hw.removeEventListener('daoyuan_images_changed', onImgChanged);
    });
  } catch {}

  return () => {
    while (stops.length) {
      try { stops.pop()(); } catch {}
    }
  };
}
