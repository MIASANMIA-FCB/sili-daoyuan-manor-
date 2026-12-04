/**
 * SillyTavern / MVU / TavernHelper 宿主持久化与跨帧桥接层 (v1.3.0)
 * - 零输入框污染（Zero Chat-Input Writes）：日常操作全走预存队列，绝不覆盖玩家输入框草稿
 * - 最新有效楼层防空白回溯（Latest-Valid-Floor Anti-Blank Anchoring）：流式生成期间自动回溯最近有效 stat_data
 * - 完整捕获发送前基准事件、MVU 变量解析完成事件、楼层重roll（Swipe）与删楼回退事件
 */

const SETTINGS_KEY = 'daoyuan_manor_ext_settings_v1';
const STATE_PREFIX_V5 = 'daoyuan_manor_save_v5:';
const STATE_PREFIX_V4 = 'daoyuan_manor_save_v4:';
const LAYOUT_KEY = 'daoyuan_manor_layout_v5';

export const DEFAULT_SETTINGS = {
  onlyDaoyuan: true,
  allowAcquiredManor: true, // v1.5.0：允许无「真·种田流」气运角色耗费灵石后天开辟随身洞府
  forceShow: false,
  autoSend: true, // v1.3.0 映射为「显示闭关推进本轮快捷按钮」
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
  // 老存档保留原样，读取时忽略已停用的配色选择。
  const { theme: _retiredTheme, ...settings } = readJson(SETTINGS_KEY, {}) || {};
  return { ...DEFAULT_SETTINGS, ...settings };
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
  return STATE_PREFIX_V5 + getChatScopeId();
}

export function getLegacyStateStorageKey() {
  return STATE_PREFIX_V4 + getChatScopeId();
}

/**
 * 获取当前最新楼层游标（同时返回 msgId 与 swipeId，精准区分新楼层、重roll与删楼回退）
 */
export function getLatestFloorCursor() {
  const ctx = getSTContext();
  if (Array.isArray(ctx?.chat) && ctx.chat.length > 0) {
    const msgId = ctx.chat.length - 1;
    const msg = ctx.chat[msgId];
    const swipeId = Number(msg?.swipe_id ?? 0) || 0;
    const isUser = Boolean(msg?.is_user);
    return {
      msgId,
      swipeId,
      isUser,
      key: `${msgId}:${swipeId}`,
    };
  }
  const hw = getHostWindow();
  try {
    const fn = hw.getLastMessageId || hw.TavernHelper?.getLastMessageId;
    if (typeof fn === 'function') {
      const id = Number(fn());
      if (Number.isFinite(id) && id >= 0) {
        return { msgId: id, swipeId: 0, isUser: false, key: `${id}:0` };
      }
    }
  } catch {}
  if (hw.__DY_MANOR_MOCK_CURSOR__) {
    return hw.__DY_MANOR_MOCK_CURSOR__;
  }
  return { msgId: -1, swipeId: 0, isUser: false, key: '-1:0' };
}

export function getLatestMessageId() {
  return getLatestFloorCursor().msgId;
}

function isValidStatContainer(vars) {
  return Boolean(vars && typeof vars === 'object' && vars.stat_data && typeof vars.stat_data === 'object');
}

function hasPopulatedHero(vars) {
  return Boolean(isValidStatContainer(vars) && vars.stat_data.主角 && typeof vars.stat_data.主角 === 'object');
}

/**
 * 读取最新有效楼层 MVU 数据（魔眼同款防空白回溯：当新消息刚发出或流式生成尚未产出 stat_data.主角 时，
 * 自动逆序回溯最近一层有效快照，杜绝中途面板闪烁空白或灵石归零）
 */
export function readLatestMvuData() {
  const hw = getHostWindow();
  const ctx = getSTContext();

  // 1. 优先 Mvu.getMvuData 最新消息（须校验含有效主角快照）
  try {
    if (hw.Mvu && typeof hw.Mvu.getMvuData === 'function') {
      const data = hw.Mvu.getMvuData({ type: 'message', message_id: 'latest' });
      if (hasPopulatedHero(data)) return data;
    }
  } catch {}

  // 2. 逆序回溯 SillyTavern 聊天记录中最近一层含有效 stat_data.主角 的楼层
  try {
    if (Array.isArray(ctx?.chat)) {
      for (let i = ctx.chat.length - 1; i >= 0; i--) {
        if (hw.Mvu && typeof hw.Mvu.getMvuData === 'function') {
          try {
            const d = hw.Mvu.getMvuData({ type: 'message', message_id: i });
            if (hasPopulatedHero(d)) return d;
          } catch {}
        }
        const msg = ctx.chat[i];
        const swipeId = msg?.swipe_id ?? 0;
        const vars = msg?.variables?.[swipeId] || msg?.variables?.[0];
        if (hasPopulatedHero(vars)) return vars;
      }
      // 若处于开局第 0 层，回退检查任意含 stat_data 的楼层
      for (let i = ctx.chat.length - 1; i >= 0; i--) {
        const msg = ctx.chat[i];
        const swipeId = msg?.swipe_id ?? 0;
        const vars = msg?.variables?.[swipeId] || msg?.variables?.[0];
        if (isValidStatContainer(vars)) return vars;
      }
    }
  } catch {}

  // 3. TavernHelper.getVariables 兜底（message -> chat）
  try {
    const th = hw.TavernHelper || hw;
    if (typeof th.getVariables === 'function') {
      const msgVars = th.getVariables({ type: 'message', message_id: 'latest' });
      if (isValidStatContainer(msgVars)) return msgVars;
      const chatVars = th.getVariables({ type: 'chat' });
      if (isValidStatContainer(chatVars)) return chatVars;
    }
  } catch {}

  // 4. Mvu chat 级兜底
  try {
    if (hw.Mvu && typeof hw.Mvu.getMvuData === 'function') {
      const chatData = hw.Mvu.getMvuData({ type: 'chat' });
      if (isValidStatContainer(chatData)) return chatData;
    }
  } catch {}

  // 5. 本地预览 / 单元测试 mock 兜底
  try {
    if (hw.__DY_MANOR_MOCK_MVU__) return hw.__DY_MANOR_MOCK_MVU__;
  } catch {}
  return null;
}

/**
 * 写入/补齐当前最新 AI 楼层 MVU 数据（仅用于回合收尾核账防漏兜底）
 */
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
  // 3. 直接同步 ctx.chat 最新消息变量兜底
  try {
    const ctx = getSTContext();
    if (Array.isArray(ctx?.chat) && ctx.chat.length > 0) {
      const last = ctx.chat[ctx.chat.length - 1];
      const swipeId = last?.swipe_id ?? 0;
      const vars = last?.variables?.[swipeId] || last?.variables?.[0];
      if (vars && vars.stat_data) {
        const cloned = structuredClone(vars);
        const res = await mutator(cloned.stat_data, cloned);
        if (res === false) return { ok: false };
        last.variables[swipeId] = cloned;
        if (typeof ctx.saveChat === 'function') await ctx.saveChat();
        return { ok: true, data: cloned };
      }
    }
  } catch {}
  // 4. 本地预览 / 单元测试 mock 兜底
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

/**
 * 仅在玩家主动点击「✦ 闭关推进本轮」快捷挂机按钮时调用：
 * 自动发送一条简短闭关推进消息触发下一轮生成，且不破坏玩家输入框里原有的未发草稿。
 */
export async function triggerQuickTurnAdvance(actionSummary = '') {
  const hw = getHostWindow();
  const doc = getHostDocument();
  const msg = actionSummary
    ? `【玄天仙庄·洞天庶务】我在随身玄天仙庄中从容处置诸殿事务（${actionSummary}），运转洞天灵脉，静待灵机演化。`
    : '【玄天仙庄·潜心经营】我在随身玄天仙庄内巡视灵田、温养丹器，静待洞天灵脉流转。';

  // 1. 优先使用 TavernHelper.triggerSlash（完全不触碰 #send_textarea 原有草稿）
  try {
    const th = hw.TavernHelper || hw;
    if (typeof th.triggerSlash === 'function') {
      await th.triggerSlash(`/send ${msg} | /trigger`);
      return true;
    }
  } catch {}

  // 2. SillyTavern DOM 发送兜底（若输入框原本有草稿，发送后还原）
  const ta = doc.getElementById('send_textarea');
  const sendBtn = doc.getElementById('send_but');
  if (ta && sendBtn) {
    const prevDraft = ta.value || '';
    ta.value = msg;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.dispatchEvent(new Event('change', { bubbles: true }));
    sendBtn.click();
    if (prevDraft && prevDraft !== msg) {
      setTimeout(() => {
        if (!ta.value) {
          ta.value = prevDraft;
          ta.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }, 120);
    }
    return true;
  }

  // 3. 本地测试钩子兜底
  if (typeof hw.__DY_MANOR_ON_QUICK_ADVANCE__ === 'function') {
    await hw.__DY_MANOR_ON_QUICK_ADVANCE__(msg);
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

/**
 * 订阅宿主全生命周期事件：
 * - onBeforeGenerate: 玩家点击发送 / AI 开始生成前（锁定发送前 MVU 快照与瞬态 Prompt）
 * - onMvuUpdated: MVU 完成新楼层 `<UpdateVariable>` 解析（首选精准结算与对账时机）
 * - onMessageRendered: AI 消息渲染完毕（用于无 MVU 更新块时的延迟兜底结算）
 * - onFloorOrStateChanged: 切档、重roll（Swipe）、删楼、编辑消息或立绘更新
 */
export function subscribeHostEvents(handlers = {}) {
  const {
    onBeforeGenerate,
    onMvuUpdated,
    onMessageRendered,
    onFloorOrStateChanged,
  } = typeof handlers === 'function'
    ? { onMessageRendered: handlers, onFloorOrStateChanged: arguments[1] }
    : handlers;

  const stops = [];
  const hw = getHostWindow();
  const ctx = getSTContext();

  // 1. SillyTavern eventSource
  try {
    const es = ctx?.eventSource || hw.eventSource;
    const et = ctx?.eventTypes || hw.event_types;
    if (es && typeof es.on === 'function' && et) {
      const beforeEvs = [
        et.MESSAGE_SENT,
        et.GENERATION_AFTER_COMMANDS,
        et.GENERATION_STARTED,
        et.CHAT_COMPLETION_PROMPT_READY,
      ].filter(Boolean);
      const uniqueBefore = Array.from(new Set(beforeEvs));
      const hBefore = () => { try { onBeforeGenerate?.(); } catch {} };
      uniqueBefore.forEach(ev => {
        es.on(ev, hBefore);
        stops.push(() => es.removeListener?.(ev, hBefore));
      });

      const recvEv = et.CHARACTER_MESSAGE_RENDERED || et.MESSAGE_RECEIVED;
      if (recvEv) {
        const hRecv = () => {
          try { onMessageRendered?.(); } catch {}
        };
        es.on(recvEv, hRecv);
        stops.push(() => es.removeListener?.(recvEv, hRecv));
      }

      const changeEvs = [
        et.CHAT_CHANGED,
        et.MESSAGE_EDITED,
        et.MESSAGE_SWIPED,
        et.MESSAGE_DELETED,
      ].filter(Boolean);
      const hChanged = (payload) => {
        try { onFloorOrStateChanged?.(payload); } catch {}
      };
      Array.from(new Set(changeEvs)).forEach(ev => {
        es.on(ev, hChanged);
        stops.push(() => es.removeListener?.(ev, hChanged));
      });
    }
  } catch {}

  // 2. TavernHelper / Mvu 事件监听（捕获 MVU 变量解析完成）
  try {
    const evOn = hw.eventOn || hw.TavernHelper?.eventOn;
    if (typeof evOn === 'function') {
      const mvuEventNames = new Set(['mvu_variable_update_ended']);
      const mvuConst = hw.Mvu?.events?.VARIABLE_UPDATE_ENDED;
      if (typeof mvuConst === 'string' && mvuConst) mvuEventNames.add(mvuConst);

      const hMvu = () => {
        try { onMvuUpdated?.(); } catch {}
      };
      for (const evName of mvuEventNames) {
        const sub = evOn(evName, hMvu);
        if (sub && typeof sub.stop === 'function') stops.push(() => sub.stop());
        else if (typeof sub === 'function') stops.push(sub);
      }
    }
  } catch {}

  // 3. 监听道渊工坊 MOD / 状态栏立绘更新广播事件
  try {
    const onImgChanged = () => { try { onFloorOrStateChanged?.(); } catch {} };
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
