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
  // v1.9.0 新增双通道灵机解析与预设管理配置（仅存本地设置键，绝不随仙庄存档 JSON 导出）
  aiMode: 'inline', // 'inline'（随正文输出，默认） | 'standalone'（独立 API 解析）
  apiSource: 'direct', // 'direct'（OpenAI 兼容直连） | 'st_profile'（复用酒馆连接预设）
  apiUrl: '', // 直连地址（兼容域名、/v1 或完整 /v1/chat/completions）
  apiKey: '', // 仅存本地 localStorage 设置项，严禁随存档导出
  apiModel: '', // 模型 ID
  stProfileId: '', // 酒馆 ConnectionManager 连接预设 ID 或名称
  apiTimeoutMs: 45000, // 请求超时毫秒
  apiTemperature: 0.7, // 采样温度
  apiStream: true, // v1.9.1：启用 SSE 流式请求（推荐反代与思考模型开启）
  activeEndpointId: '', // v1.9.1：当前激活的已保存直连渠道 ID
  savedApiEndpoints: [], // v1.9.1：[{ id, name, apiUrl, apiKey, apiModel, apiTemperature, apiTimeoutMs, apiStream, cachedModels }]（严禁随游戏存档导出）
  cachedModels: [], // v1.9.1：最近一次拉取到的模型列表缓存
  activePresetId: 'builtin_mvu', // 'builtin_mvu' | 'manual' | 'user:<id>'
  savedPresets: [], // [{ id, name, prePrompts, postPrompts, assistantPrefill }]
  customSystemPrompt: '', // 自定义前置 System 提示词
  customPostPrompt: '', // 自定义后置交接词
  enablePrefill: false, // 是否追加末尾 Assistant 预填（默认关闭以兼容严格 user 结尾接口）
  prefillText: '思考已结束。', // 启用末尾预填时的 Assistant 文本
};

export function listSTConnectionProfiles() {
  const ctx = getSTContext();
  const hw = getHostWindow();
  const raw =
    ctx?.extensionSettings?.connectionManager?.profiles ||
    hw?.extension_settings?.connectionManager?.profiles ||
    [];
  const arr = Array.isArray(raw) ? raw : Object.values(raw || {});
  return arr
    .filter((p) => p && typeof p === 'object' && (p.id || p.name))
    .map((p) => ({
      id: String(p.id || p.name),
      name: String(p.name || p.id),
      api: String(p.api || p.type || ''),
      model: String(p.model || ''),
      raw: p,
    }));
}

export function getSTConnectionService() {
  const ctx = getSTContext();
  const hw = getHostWindow();
  return (
    ctx?.ConnectionManagerRequestService ||
    hw?.ConnectionManagerRequestService ||
    hw?.SillyTavern?.ConnectionManagerRequestService ||
    window?.ConnectionManagerRequestService ||
    null
  );
}

export function getHostWindow() {
  try {
    // Workshop scripts may expose a helper in their own frame while the chat and
    // its document live on the parent. The standalone preview has its own context.
    if (window.parent !== window && window.parent?.SillyTavern) return window.parent;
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
    return true;
  } catch { return false; }
}

export function loadSettings() {
  // 老存档保留原样，读取时忽略已停用的配色选择。
  const { theme: _retiredTheme, ...settings } = readJson(SETTINGS_KEY, {}) || {};
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  merged.aiMode = merged.aiMode === 'standalone' ? 'standalone' : 'inline';
  merged.apiSource = 'direct';
  merged.savedPresets = Array.isArray(merged.savedPresets) ? merged.savedPresets : [];
  merged.apiStream = merged.apiStream !== false;
  merged.activeEndpointId = String(merged.activeEndpointId || '');
  merged.savedApiEndpoints = Array.isArray(merged.savedApiEndpoints) ? merged.savedApiEndpoints : [];
  merged.cachedModels = Array.isArray(merged.cachedModels) ? merged.cachedModels : [];
  merged.apiTimeoutMs = Math.max(5000, Math.min(180000, Number(merged.apiTimeoutMs) || 45000));
  merged.apiTemperature = Math.max(0, Math.min(2, Number.isFinite(Number(merged.apiTemperature)) ? Number(merged.apiTemperature) : 0.7));
  return merged;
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
    const fn = hw.getLastMessageId || hw.TavernHelper?.getLastMessageId || window.getLastMessageId || window.TavernHelper?.getLastMessageId;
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
  return Boolean(isValidStatContainer(vars) && vars.stat_data.主角 && typeof vars.stat_data.主角 === 'object' && Object.keys(vars.stat_data.主角).length);
}

/**
 * 读取最新有效楼层 MVU 数据（防空白回溯：当新消息刚发出或流式生成尚未产出 stat_data.主角 时，
 * 自动逆序回溯最近一层有效快照，杜绝中途面板闪烁空白或灵石归零）
 */
export function readLatestMvuData() {
  const hw = getHostWindow();
  const ctx = getSTContext();

  // 1. 优先 Mvu.getMvuData 最新消息（须校验含有效主角快照）
  try {
    if (typeof (hw.Mvu ?? window.Mvu)?.getMvuData === 'function') {
      const data = (hw.Mvu ?? window.Mvu).getMvuData({ type: 'message', message_id: 'latest' });
      if (hasPopulatedHero(data)) return data;
    }
  } catch {}

  // 2. 逆序回溯 SillyTavern 聊天记录中最近一层含有效 stat_data.主角 的楼层
  try {
    if (Array.isArray(ctx?.chat)) {
      for (let i = ctx.chat.length - 1; i >= 0; i--) {
        if (typeof (hw.Mvu ?? window.Mvu)?.getMvuData === 'function') {
          try {
            const d = (hw.Mvu ?? window.Mvu).getMvuData({ type: 'message', message_id: i });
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
    const th = hw.TavernHelper || window.TavernHelper || hw;
    if (typeof th.getVariables === 'function') {
      const msgVars = th.getVariables({ type: 'message', message_id: 'latest' });
      if (isValidStatContainer(msgVars)) return msgVars;
      const chatVars = th.getVariables({ type: 'chat' });
      if (isValidStatContainer(chatVars)) return chatVars;
    }
  } catch {}

  // 4. Mvu chat 级兜底
  try {
    if (typeof (hw.Mvu ?? window.Mvu)?.getMvuData === 'function') {
      const chatData = (hw.Mvu ?? window.Mvu).getMvuData({ type: 'chat' });
      if (isValidStatContainer(chatData)) return chatData;
    }
  } catch {}

  // 5. 本地预览 / 单元测试 mock 兜底
  try {
    if (hw.__DY_MANOR_MOCK_MVU__) return hw.__DY_MANOR_MOCK_MVU__;
  } catch {}
  return null;
}

// 逆序回溯只供面板读取。写回必须命中当前分支，不允许用上一楼数据填充空白流式楼。
export function readCurrentMvuData() {
  const hw = getHostWindow();
  const latest = { type: 'message', message_id: 'latest' };
  const mvuApi = hw.Mvu ?? window.Mvu;
  try {
    const m = mvuApi?.getMvuData?.(latest);
    if (hasPopulatedHero(m)) return m;
  } catch {}
  const cursor = getLatestFloorCursor();
  if (cursor.msgId >= 0 && !cursor.isUser) {
    try {
      const mById = mvuApi?.getMvuData?.({ type: 'message', message_id: cursor.msgId });
      if (hasPopulatedHero(mById)) return mById;
    } catch {}
  }
  const last = getSTContext()?.chat?.at(-1);
  const direct = last?.variables?.[last?.swipe_id ?? 0];
  if (hasPopulatedHero(direct)) return direct;
  try {
    const m = (hw.TavernHelper || window.TavernHelper || hw).getVariables?.(latest);
    if (hasPopulatedHero(m)) return m;
  } catch {}
  return hasPopulatedHero(hw.__DY_MANOR_MOCK_MVU__) ? hw.__DY_MANOR_MOCK_MVU__ : null;
}

// 只生成一次完整副本；如果宿主已有写入接口却写入失败，保留预存供重试，避免多路重复扣账。
export async function mutateMvuData(mutator) {
  const hw = getHostWindow();
  const ctx = getSTContext();
  const th = hw.TavernHelper || window.TavernHelper || hw;
  const cursor = getLatestFloorCursor();
  const key = getStateStorageKey();
  const latest = { type: 'message', message_id: 'latest' };
  const current = readCurrentMvuData();
  if (!current) return { ok: false, reason: '当前楼层变量尚未就绪' };
  try {
    const cloned = structuredClone(current);
    const res = await mutator(cloned.stat_data, cloned);
    if (res === false) return { ok: false };
    if (key !== getStateStorageKey() || cursor.key !== getLatestFloorCursor().key) {
      return { ok: false, reason: '楼层已变更，未提交旧账' };
    }
    if (typeof (hw.Mvu ?? window.Mvu)?.replaceMvuData === 'function') {
      if (await (hw.Mvu ?? window.Mvu).replaceMvuData(cloned, latest) === false) throw new Error('宿主拒绝写入');
    } else if (typeof th.replaceVariables === 'function') {
      await th.replaceVariables(cloned, latest);
    } else if (ctx?.chat?.at(-1)?.variables?.[cursor.swipeId]) {
      const last = ctx.chat.at(-1);
      const previous = last.variables[cursor.swipeId];
      last.variables[cursor.swipeId] = cloned;
      try { await ctx.saveChat?.(); }
      catch (e) { last.variables[cursor.swipeId] = previous; throw e; }
    } else if (typeof th.insertOrAssignVariables === 'function') {
      await th.insertOrAssignVariables({ stat_data: cloned.stat_data }, latest);
    } else if (hw.__DY_MANOR_MOCK_MVU__?.stat_data) {
      Object.assign(hw.__DY_MANOR_MOCK_MVU__.stat_data, cloned.stat_data);
    } else return { ok: false, reason: '宿主暂不支持写入当前楼层' };
    return { ok: true, data: cloned };
  } catch (err) {
    return { ok: false, reason: '本轮未交割，已保留玉简。' + String(err?.message || err) };
  }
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
  const choices = [];
  for (const [key, info] of Object.entries(statData?.主角?.气运 || {})) {
    const name = key.trim().replace(/[·・\s]/gu, '');
    if (name !== '真种田流' && name !== '种田流') continue;
    const sup = String(info?.压制状态 ?? '').trim();
    const suppressed = !/^(?:正常|无|未压制|未受压制|未被压制|未遭压制|无压制|已解除|未压制状态|false|0)?$/i.test(sup);
    choices.push({ hasFortune: true, key, info, golden: name === '真种田流', suppressed, suppressedText: sup });
  }
  choices.sort((a,b) => Number(a.suppressed)-Number(b.suppressed) || Number(b.golden)-Number(a.golden));
  return choices[0] || { hasFortune: false, golden: false, suppressed: false, suppressedText: '' };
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
    const th = hw.TavernHelper || window.TavernHelper || hw;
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
    onChatChanged,
    onBeforeGenerate,
    onGenerationStopped,
    onMvuStarted,
    onMvuUpdated,
    onMvuEndedOrFailed,
    onMessageRendered,
    onFloorOrStateChanged,
  } = typeof handlers === 'function'
    ? { onMessageRendered: handlers, onFloorOrStateChanged: arguments[1] }
    : handlers;

  const stops = [];
  const hw = getHostWindow();
  const ctx = getSTContext();

  let unsubscribed = false;
  stops.push(() => {
    unsubscribed = true;
  });

  // 统一合并 SillyTavern eventTypes / event_types（下划线历史兼容） / TavernHelper tavern_events 与标准字符串兜底
  const et = {
    MESSAGE_SENT: 'message_sent',
    GENERATION_AFTER_COMMANDS: 'generation_after_commands',
    GENERATION_STARTED: 'generation_started',
    CHAT_COMPLETION_PROMPT_READY: 'chat_completion_prompt_ready',
    GENERATION_STOPPED: 'generation_stopped',
    CHARACTER_MESSAGE_RENDERED: 'character_message_rendered',
    MESSAGE_RECEIVED: 'message_received',
    CHAT_CHANGED: 'chat_changed',
    MESSAGE_EDITED: 'message_edited',
    MESSAGE_UPDATED: 'message_updated',
    MESSAGE_SWIPED: 'message_swiped',
    MESSAGE_DELETED: 'message_deleted',
    ...(window.tavern_events || {}),
    ...(hw.tavern_events || {}),
    ...(hw.event_types || {}),
    ...(ctx?.event_types || {}),
    ...(ctx?.eventTypes || {}),
  };

  let esBound = false;
  // 1. SillyTavern eventSource
  try {
    const es = ctx?.eventSource || hw.eventSource;
    if (es && typeof es.on === 'function') {
      esBound = true;
      const beforeEvs = [
        et.MESSAGE_SENT,
        et.GENERATION_AFTER_COMMANDS,
        et.GENERATION_STARTED,
        et.CHAT_COMPLETION_PROMPT_READY,
      ].filter(Boolean);
      const uniqueBefore = Array.from(new Set(beforeEvs));
      const hBefore = (...args) => { try { onBeforeGenerate?.(...args); } catch {} };
      uniqueBefore.forEach(ev => {
        es.on(ev, hBefore);
        stops.push(() => (es.removeListener || es.off)?.call(es, ev, hBefore));
      });

      if (et.GENERATION_STOPPED && typeof onGenerationStopped === 'function') {
        const hStop = () => { try { onGenerationStopped(); } catch {} };
        es.on(et.GENERATION_STOPPED, hStop);
        stops.push(() => (es.removeListener || es.off)?.call(es, et.GENERATION_STOPPED, hStop));
      }

      const recvEvs = Array.from(new Set([et.CHARACTER_MESSAGE_RENDERED, et.MESSAGE_RECEIVED].filter(Boolean)));
      if (recvEvs.length) {
        const hRecv = () => {
          try { onMessageRendered?.(); } catch {}
        };
        recvEvs.forEach(ev => {
          es.on(ev, hRecv);
          stops.push(() => (es.removeListener || es.off)?.call(es, ev, hRecv));
        });
      }

      const changeEvs = [
        et.CHAT_CHANGED,
        et.MESSAGE_EDITED,
        et.MESSAGE_UPDATED,
        et.MESSAGE_SWIPED,
        et.MESSAGE_DELETED,
      ].filter(Boolean);
      if (et.CHAT_CHANGED && onChatChanged) {
        es.on(et.CHAT_CHANGED, onChatChanged);
        stops.push(() => (es.removeListener || es.off)?.call(es, et.CHAT_CHANGED, onChatChanged));
      }
      const hChanged = (payload) => {
        try { onFloorOrStateChanged?.(payload); } catch {}
      };
      Array.from(new Set(changeEvs)).forEach(ev => {
        es.on(ev, hChanged);
        stops.push(() => (es.removeListener || es.off)?.call(es, ev, hChanged));
      });
    }
  } catch {}

  // 2. TavernHelper / Mvu 事件监听（含工坊 iframe 跨帧补绑 + CDN 异步 Mvu 晚初始化追踪！）
  try {
    const evOn = window.eventOn || window.TavernHelper?.eventOn || hw.eventOn || hw.TavernHelper?.eventOn;
    if (typeof evOn === 'function') {
      const boundPairs = new Set();
      const bindEvOn = (evName, fn, tag) => {
        if (typeof fn !== 'function' || typeof evName !== 'string' || !evName) return;
        const pairKey = `${tag}:${evName}`;
        if (boundPairs.has(pairKey)) return;
        boundPairs.add(pairKey);
        const handler = (...args) => {
          try { fn(...args); } catch {}
        };
        const sub = evOn(evName, handler);
        if (sub && typeof sub.stop === 'function') stops.push(() => sub.stop());
        else if (typeof sub === 'function') stops.push(sub);
      };

      // 若当前子帧未能直接拿到主窗口 eventSource，通过 TavernHelper eventOn 全量兜底订阅酒馆生命周期事件
      if (!esBound) {
        for (const ev of [et.MESSAGE_SENT, et.GENERATION_AFTER_COMMANDS, et.GENERATION_STARTED, et.CHAT_COMPLETION_PROMPT_READY]) {
          bindEvOn(ev, onBeforeGenerate, 'before');
        }
        bindEvOn(et.GENERATION_STOPPED, onGenerationStopped, 'stop');
        bindEvOn(et.CHARACTER_MESSAGE_RENDERED, onMessageRendered, 'recv');
        bindEvOn(et.MESSAGE_RECEIVED, onMessageRendered, 'recv');
        bindEvOn(et.CHAT_CHANGED, onChatChanged, 'chat');
        for (const ev of [et.CHAT_CHANGED, et.MESSAGE_EDITED, et.MESSAGE_UPDATED, et.MESSAGE_SWIPED, et.MESSAGE_DELETED]) {
          bindEvOn(ev, onFloorOrStateChanged, 'change');
        }
      }

      // 兼容已知 Mvu / MagVarUpdate 全部事件常量名
      for (const n of ['mvu_variable_update_started', 'mag_variable_update_started', '[Mvu]variable_update_started']) {
        bindEvOn(n, onMvuStarted, 'mvu_start');
      }
      for (const n of ['mvu_variable_update_ended', 'mag_variable_update_ended', '[Mvu]variable_update_ended']) {
        bindEvOn(n, onMvuUpdated, 'mvu_end');
      }
      for (const n of [
        'mvu_variable_update_failed',
        'mvu_variable_update_error',
        'mag_variable_update_failed',
        'mag_variable_update_error',
        '[Mvu]variable_update_failed',
      ]) {
        bindEvOn(n, onMvuEndedOrFailed, 'mvu_fail');
      }
      bindEvOn('daoyuan_mvu_manual_updated', onFloorOrStateChanged, 'mvu_manual');

      const bindFromMvuObject = (mvuObj, triggerCatchUp = false) => {
        const me = mvuObj?.events;
        if (!me || typeof me !== 'object') return false;
        bindEvOn(me.VARIABLE_UPDATE_STARTED, onMvuStarted, 'mvu_start');
        bindEvOn(me.VARIABLE_UPDATE_ENDED, onMvuUpdated, 'mvu_end');
        bindEvOn(me.VARIABLE_UPDATE_FAILED, onMvuEndedOrFailed, 'mvu_fail');
        bindEvOn(me.VARIABLE_INITIALIZED, onFloorOrStateChanged, 'mvu_init');
        if (triggerCatchUp && !unsubscribed) {
          try { onFloorOrStateChanged?.(); } catch {}
        }
        return true;
      };

      const hasInitialMvu = bindFromMvuObject(hw.Mvu ?? window.Mvu, false);
      if (!hasInitialMvu) {
        const waitGlobal = window.waitGlobalInitialized || hw.waitGlobalInitialized;
        if (typeof waitGlobal === 'function') {
          Promise.resolve(waitGlobal.call(window.waitGlobalInitialized ? window : hw, 'Mvu'))
            .then((resolvedMvu) => {
              if (!unsubscribed) bindFromMvuObject(resolvedMvu || hw.Mvu || window.Mvu, true);
            })
            .catch(() => {});
        }
        let pollTicks = 0;
        const mvuBootPoll = setInterval(() => {
          pollTicks++;
          if (unsubscribed || bindFromMvuObject(hw.Mvu ?? window.Mvu, true) || pollTicks >= 40) {
            clearInterval(mvuBootPoll);
          }
        }, 400);
        stops.push(() => clearInterval(mvuBootPoll));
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
