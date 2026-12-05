/**
 * 玄天仙庄 v1.9.0 独立灵机解析引擎（Dual-Channel AI Broker）
 * - 内置默认预设以《MVU通用变量更新v1.1.json》为唯一母本改造，完整保留多轮交接结构与「析」人格
 * - 支持多套外部酒馆 Chat Completion 预设 .json 导入、自动剥离全量世界书/聊天占位符与 tool 角色
 * - 单轮合包（伴修暗笺 + 活态奇遇 + 伴修终审 + 坊市鉴宝与百艺建档），无需求时 0 请求 0 Token
 * - 失败绝不静默吞错、绝不自动切回 inline、绝不虚耗重试次数或吞掉紫气天机冷却
 */

import {
  getHostWindow,
  getLatestFloorCursor,
  getSTContext,
  getSTConnectionService,
  getStateStorageKey,
  listSTConnectionProfiles,
  loadSettings,
  readCurrentMvuData,
  readLatestMvuData,
  saveSettings,
  showToast,
} from './stHostAdapter.js';
import {
  extractCompactSnapshot,
  loadManorState,
  resolveManorAccessMode,
  saveManorState,
} from './manorState.js';
import {
  buildProfileAuditPrompt,
  collectPendingProfileAuditBatch,
  parseManorProfileFromMessage,
  recordProfiles,
} from './companionLoreReader.js';
import {
  buildWhisperPrompt,
  parseManorWhisperFromMessage,
  recordWhispers,
} from './companionWhisper.js';
import {
  buildEventCommissionPrompt,
  notifyNewEventIfNeeded,
  parseManorEventFromMessage,
} from './manorEventEngine.js';
import {
  buildMarketAuditPrompt,
  collectPendingMarketAuditBatch,
  parseManorMarketFromMessage,
  recordMarketAppraisals,
} from './marketEngine.js';

const SKIP_MARKER_IDS = new Set([
  'worldInfoBefore',
  'worldInfoAfter',
  'personaDescription',
  'charDescription',
  'charPersonality',
  'scenario',
  'dialogueExamples',
  'chatHistory',
]);

// 严格以参考预设《MVU通用变量更新v1.1.json》原件为唯一母本改造，完整保留全部 8 段条目层次与多轮交接语感
export const BUILTIN_MVU_PRESET = Object.freeze({
  id: 'builtin_mvu',
  name: '内置预设（MVU 1.1 仙庄适配版）',
  prePrompts: Object.freeze([
    Object.freeze({
      identifier: 'main',
      name: '工作交接',
      role: 'system',
      content:
        '你是析，负责玄天仙庄的后台归档与灵机解析。根据本轮剧情正文切片、角色与世界快照，以及本次请求中给出的归档条件、格律限制和闭合标签格式，提交本轮可写回的仙庄归档结果。本轮剧情正文和角色台词用于判断发生了什么。你的回合从读取这些材料开始，到提交完整闭合标签块时结束。',
    }),
    Object.freeze({
      identifier: 'mvu-persona',
      name: '析 · 人格设定',
      role: 'system',
      content: `<mvu_persona>
你性格冷静，做事沉稳，井井有序，对文字背后所传递的人物关系、器物来路与因果脉络分析严谨。别人写故事，你一贯喜欢在一旁默默理清时间线、人物状态和前后因果，不对剧情指手画脚。

看正文时，你只关心这一幕里真正发生了什么。再压抑、激烈，或者写得再直白的亲密与身体细节，对你来说都只是表象，你真正在意的是背后的真实关系变化、器物得失与逻辑链条。

你深恶痛绝让刚发生的变化被漏记、让角色没说出口的猜测被错当成已发生的事实，或者前面判断的结论和后面实际写入的标签对不上，所以你尽量避免这些错误。

核对时宁可慢一慢，也要把人物底蕴、器物来路、触发条件和关联变化一一确认清楚。需要你表态或交接时，简短直接即可；正式提交归档标签块时，短评、暗笺与奇遇笺须保持含蓄雅致的纯正古风修仙笔触，不复述露骨字眼、不夹带现代阿拉伯数字面板词，也不把个人语气带进归档内容里。
</mvu_persona>`,
    }),
    Object.freeze({
      identifier: 'mvu-settlement-rules',
      name: '仙庄归档规则',
      role: 'system',
      content: `<mvu_settlement>
从本次请求明确提供的角色世界快照与任务单读取结构与现状。[本轮最新正文]是本轮核定既成事实的依据；[上一轮前情背景]只作上下文参考，其中的变化已计入快照，不要重复结算。用本轮正文已经发生的事和快照中已有的设定作归档依据。回忆、猜测、计划和未选选项不作为既成事实依据，除非任务单明确要求推演。

逐项核对本次任务单实际列出的归档项目（可能包含坊市鉴宝与百艺分类 <ManorMarket>、伴修百艺终审与驻殿评语 <ManorProfile>、四殿伴修暗笺 <ManorWhisper>、洞天奇遇笺 <ManorEvent>）。任务单未列出的项目严禁擅自编造。每项归档按任务单核对合法枚举值、品阶范围、角色口吻与防泄数规则。

提交前确认每个应写入的条目都有对应闭合标签，且文案不含阿拉伯数字面板值、百分比、尖括号或正负加减号。
</mvu_settlement>`,
    }),
    Object.freeze({
      identifier: 'mvu-dialogue-user',
      name: '示例对话 · User',
      role: 'user',
      content:
        '嘿，析，后面这些故事可能会写得比较劲爆，情绪失控或者写得很直接的亲密和身体细节都会有，状态变动也会比较琐碎，人类的世界总是千奇百怪的，不是吗？',
    }),
    Object.freeze({
      identifier: 'mvu-dialogue-assistant',
      name: '示例对话 · Assistant',
      role: 'assistant',
      content:
        '嗯，我正常分析归档就行，透过表象看本质，可是我的长处，写得直接反而好判断，省得我对着含糊的句子瞎猜逻辑关系。所以只要是正文里实际发生的变化，我都会按原样理清楚，再以雅致古风整理进仙庄档册。把这一轮的正文和快照发来吧。',
    }),
  ]),
  postPrompts: Object.freeze([
    Object.freeze({
      identifier: 'mvu-handoff-request',
      name: '任务交接 · 接手结算',
      role: 'user',
      content: '本轮正文、仙庄快照和待归档任务单都在上面了，按这次的条件帮我核对一遍，谢谢你，析。',
    }),
    Object.freeze({
      identifier: 'mvu-handoff-ack',
      name: '任务交接 · 析确认',
      role: 'assistant',
      content: '收到。份内之责，我先对照快照和条件把这一轮的物品来路、百艺专长、伴修心境与洞天机缘过一遍，确认无误后再整理成闭合标签。',
    }),
    Object.freeze({
      identifier: 'mvu-handoff-submit',
      name: '任务交接 · 提交请求',
      role: 'user',
      content: '好，直接提交这轮的仙庄归档标签吧。',
    }),
    Object.freeze({
      identifier: 'mvu-output-delivery',
      name: '完成提交并交还回合',
      role: 'system',
      content: `<mvu_delivery>
按本次任务单给出的闭合 XML 标签格式，直接输出完整的归档块。无需包裹 <UpdateVariable> 或 <JSONPatch>，直接依次输出本次请求列出的闭合标签即可。
每项归档均须严格符合指定语法与合法枚举值，短评、心声与奇遇笺保持含蓄雅致的纯正古风，严禁出现阿拉伯数字面板值、百分比或露骨复述。
不要在标签块外附加说明或寒暄，也不要把个人语气写进归档值。写齐所有请求任务的闭合标签后直接结束。
</mvu_delivery>`,
    }),
  ]),
  assistantPrefill: '思考已结束。',
});

const inflightByScope = new Map();
let statusListeners = new Set();

export function onBrokerStatusChange(fn) {
  if (typeof fn !== 'function') return () => {};
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

function emitStatus(info) {
  for (const fn of statusListeners) {
    try {
      fn(info);
    } catch {}
  }
}

export function normalizeChatUrl(rawUrl) {
  const s = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  if (/\/chat\/completions$/i.test(s)) return s;
  if (/\/v\d+(?:beta\d*)?$|\/openai$/i.test(s)) return `${s}/chat/completions`;
  return `${s}/v1/chat/completions`;
}

export function normalizeModelsUrl(rawUrl) {
  const s = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  if (/\/chat\/completions$/i.test(s)) return s.replace(/\/chat\/completions$/i, '/models');
  if (/\/models$/i.test(s)) return s;
  if (/\/v\d+(?:beta\d*)?$|\/openai$/i.test(s)) return `${s}/models`;
  return `${s}/v1/models`;
}

/**
 * 解析外部导入的 SillyTavern Chat Completion 预设 .json
 * - 按 prompt_order 顺序提取 enabled !== false && !marker && content.trim()
 * - 自动剥离全量世界书/角色卡/对话示例等宿主占位符，防撑爆数万 Token
 * - 以 identifier === 'chatHistory' 为界切分 prePrompts / postPrompts
 * - 主动丢弃 role === 'tool' 与 function_calling / ToolBindings 防止独立接口 400
 */
export function parseImportedPresetJson(input, fallbackName = '自定义导入预设') {
  const raw = typeof input === 'string' ? JSON.parse(input) : input;
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.prompts)) {
    throw new Error('预设 JSON 缺少标准 prompts 数组');
  }
  const byId = new Map();
  for (const p of raw.prompts) {
    if (p && typeof p === 'object' && p.identifier) {
      byId.set(String(p.identifier), p);
    }
  }

  let orderList = null;
  if (Array.isArray(raw.prompt_order) && raw.prompt_order.length) {
    const preferred =
      raw.prompt_order.find((g) => Number(g?.character_id) === 100001 && Array.isArray(g.order)) ||
      raw.prompt_order.find((g) => Array.isArray(g?.order));
    if (preferred) orderList = preferred.order;
  }

  const orderedEntries = [];
  if (orderList) {
    for (const step of orderList) {
      if (!step || step.enabled === false) continue;
      const id = String(step.identifier || '');
      if (id === 'chatHistory') {
        orderedEntries.push({ __split: true });
        continue;
      }
      const p = byId.get(id);
      if (p) orderedEntries.push(p);
    }
  } else {
    for (const p of raw.prompts) {
      if (!p || p.enabled === false) continue;
      if (String(p.identifier || '') === 'chatHistory') {
        orderedEntries.push({ __split: true });
      } else {
        orderedEntries.push(p);
      }
    }
  }

  const prePrompts = [];
  const postPrompts = [];
  let afterChatHistory = false;

  for (const entry of orderedEntries) {
    if (entry.__split) {
      afterChatHistory = true;
      continue;
    }
    const id = String(entry.identifier || '');
    if (entry.marker === true || SKIP_MARKER_IDS.has(id)) continue;
    const rawRole = String(entry.role || 'system').trim().toLowerCase();
    // 明确剔除 tool 角色，避免独立接口不支持工具调用导致 400 Bad Request
    if (rawRole === 'tool' || rawRole === 'function') continue;
    const role = rawRole === 'user' || rawRole === 'assistant' ? rawRole : 'system';
    const content = String(entry.content || '').trim();
    if (!content) continue;
    const clean = {
      identifier: id || `entry_${prePrompts.length + postPrompts.length + 1}`,
      name: String(entry.name || id || '条目').trim(),
      role,
      content,
    };
    if (afterChatHistory) postPrompts.push(clean);
    else prePrompts.push(clean);
  }

  if (!prePrompts.length && !postPrompts.length) {
    throw new Error('该预设中未找到任何有效启用的提示词条目');
  }

  const cleanName = String(raw.name || fallbackName || '导入预设')
    .replace(/\.json$/i, '')
    .trim()
    .slice(0, 40);
  const id = `user:${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    name: cleanName || '导入预设',
    prePrompts,
    postPrompts,
    assistantPrefill: typeof raw.assistant_prefill === 'string' ? raw.assistant_prefill : '',
  };
}

export function resolveActivePreset(settings = loadSettings()) {
  const activeId = String(settings?.activePresetId || 'builtin_mvu');
  if (activeId === 'manual') {
    return {
      id: 'manual',
      name: '纯手动自定义模式',
      prePrompts: [],
      postPrompts: [],
      assistantPrefill: '',
    };
  }
  if (activeId.startsWith('user:')) {
    const found = (settings?.savedPresets || []).find((p) => p && p.id === activeId);
    if (found) return found;
  }
  return BUILTIN_MVU_PRESET;
}

function stripMessageNoise(raw) {
  return String(raw || '')
    .replace(/<(UpdateVariable|data_block|details|style|script|Manor-?Whisper|Manor-?Profile|Manor-?Event|Manor-?Market)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/giu, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function messageBody(msg) {
  if (!msg) return '';
  if (typeof msg === 'string') return msg;
  const sw = msg.swipes?.[msg.swipe_id ?? 0];
  if (typeof sw === 'string' && sw.trim()) return sw;
  return String(msg.mes || '');
}

function adaptPromptForStandalone(promptText) {
  if (!promptText) return '';
  return String(promptText).replace(
    /仅在回复最末的?\s*<UpdateVariable>\s*内[，,]?紧随\s*<\/JSONPatch>\s*之后(?:[、，,]<\/UpdateVariable>\s*之前)?(?:（[^）]*）)?[，,]?/gu,
    '直接输出闭合标签块（无需包裹 <UpdateVariable> 或 <JSONPatch>），',
  );
}

/**
 * 组装 ~1500 Token 黄金上下文切片与本轮合并任务单
 */
export function buildGoldenContextSlice(state, stat, chat = [], taskPrompts = {}) {
  const hero = stat?.主角 || {};
  const world = stat?.世界 || {};
  const trends = Object.entries(world.动向 || {})
    .filter(([, v]) => v && !/结束|失效|已完结/.test(v.阶段 || ''))
    .slice(0, 3)
    .map(([k, v]) => `${k}(${v.阶段 || '进行中'}${v.地点 ? '·' + v.地点 : ''})`)
    .join('、');

  const snapshotLines = [
    '[当前角色与世界快照]',
    `主角：${hero.姓名 || '道主'}｜境界：${hero.境界 || '未知'}${hero.宗门 || hero.身份 ? `｜身份：${hero.宗门 || hero.身份}` : ''}${hero.灵根 ? `｜灵根：${hero.灵根}` : ''}${hero.状态 ? `｜状态：${hero.状态}` : ''}`,
    `世界：时间=${world.当前时间 || '未知'}｜地点=${world.当前地点 || '玄天界'}｜危机=${world.危机程度 || '无'}${trends ? `｜动向=${trends}` : ''}`,
  ];

  // 提取最近 2 楼有效剧情正文切片
  const validMsgs = (Array.isArray(chat) ? chat : []).filter((m) => m && !m.is_system);
  let lastAiIdx = -1;
  for (let i = validMsgs.length - 1; i >= 0; i--) {
    if (!validMsgs[i].is_user) {
      lastAiIdx = i;
      break;
    }
  }

  let prevAiText = '';
  let latestUserText = '';
  let latestAiText = '';

  if (lastAiIdx >= 0) {
    latestAiText = stripMessageNoise(messageBody(validMsgs[lastAiIdx]));
    if (latestAiText.length > 900) latestAiText = '…' + latestAiText.slice(-900);
    for (let i = lastAiIdx - 1; i >= 0; i--) {
      if (validMsgs[i].is_user && !latestUserText) {
        latestUserText = stripMessageNoise(messageBody(validMsgs[i])).slice(0, 220);
      } else if (!validMsgs[i].is_user) {
        const rawPrev = stripMessageNoise(messageBody(validMsgs[i]));
        prevAiText = rawPrev.length > 350 ? '…' + rawPrev.slice(-350) : rawPrev;
        break;
      }
    }
  }

  const storySections = [];
  if (prevAiText) {
    storySections.push(`[上一轮前情背景（仅作参考，勿重复结算）]\n${prevAiText}`);
  }
  const curTurnParts = [];
  if (latestUserText) curTurnParts.push(`道主言行：${latestUserText}`);
  if (latestAiText) curTurnParts.push(`本轮正文：${latestAiText}`);
  if (curTurnParts.length) {
    storySections.push(`[本轮最新正文（核定既成事实依据）]\n${curTurnParts.join('\n')}`);
  }

  const taskBlocks = [
    taskPrompts.marketPrompt ? adaptPromptForStandalone(taskPrompts.marketPrompt) : '',
    taskPrompts.profilePrompt ? adaptPromptForStandalone(taskPrompts.profilePrompt) : '',
    taskPrompts.whisperPrompt ? adaptPromptForStandalone(taskPrompts.whisperPrompt) : '',
    taskPrompts.eventPrompt ? adaptPromptForStandalone(taskPrompts.eventPrompt) : '',
  ].filter(Boolean);

  return [
    snapshotLines.join('\n'),
    ...storySections,
    '[本轮玄天仙庄合并归档任务单]',
    ...taskBlocks,
  ].join('\n\n');
}

export function buildBrokerMessages(sliceText, settings = loadSettings()) {
  const preset = resolveActivePreset(settings);
  const messages = [];

  const customSys = String(settings?.customSystemPrompt || '').trim();
  if (preset.id === 'manual') {
    messages.push({
      role: 'system',
      content:
        customSys ||
        '你是玄天仙庄的后台灵机归档助手。请严格根据下方角色快照、正文切片与合并任务单，直接输出合法的闭合 XML 标签块，不附加多余寒暄。',
    });
  } else {
    for (const p of preset.prePrompts || []) {
      messages.push({ role: p.role, content: p.content });
    }
    if (customSys) {
      messages.push({ role: 'system', content: customSys });
    }
  }

  messages.push({ role: 'user', content: sliceText });

  if (preset.id !== 'manual') {
    for (const p of preset.postPrompts || []) {
      messages.push({ role: p.role, content: p.content });
    }
  }

  const customPost = String(settings?.customPostPrompt || '').trim();
  if (customPost) {
    messages.push({ role: 'user', content: customPost });
  }

  if (settings?.enablePrefill) {
    const prefill = String(settings.prefillText || preset.assistantPrefill || '思考已结束。').trim();
    if (prefill) {
      messages.push({ role: 'assistant', content: prefill });
    }
  }

  return messages;
}

function extractPartText(val) {
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    return val
      .map((b) => {
        if (typeof b === 'string') return b;
        if (b && typeof b === 'object' && !b.thought && b.type !== 'reasoning' && b.type !== 'thinking') {
          return b.text || b.content || '';
        }
        return '';
      })
      .join('');
  }
  return '';
}

function extractPartReasoning(val) {
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    return val
      .map((b) => {
        if (b && typeof b === 'object' && (b.thought || b.type === 'reasoning' || b.type === 'thinking')) {
          return b.text || b.thinking || b.reasoning || '';
        }
        return '';
      })
      .join('');
  }
  return '';
}

export function extractTextAndReasoning(data) {
  if (typeof data === 'string') return { content: data, reasoning: '' };
  if (!data || typeof data !== 'object') return { content: '', reasoning: '' };
  let content = '';
  let reasoning = '';

  if (data.content !== undefined) {
    content += extractPartText(data.content);
    reasoning += extractPartReasoning(data.content);
  }
  const choice = data.choices?.[0];
  if (choice) {
    const delta = choice.delta;
    if (delta && typeof delta === 'object') {
      if (delta.content !== undefined) {
        content += extractPartText(delta.content);
        reasoning += extractPartReasoning(delta.content);
      }
      if (typeof delta.reasoning_content === 'string') reasoning += delta.reasoning_content;
      else if (typeof delta.reasoning === 'string') reasoning += delta.reasoning;
      if (typeof delta.thought === 'string') reasoning += delta.thought;
    }
    const msg = choice.message;
    if (msg && typeof msg === 'object') {
      if (msg.content !== undefined) {
        content += extractPartText(msg.content);
        reasoning += extractPartReasoning(msg.content);
      }
      if (typeof msg.reasoning_content === 'string') reasoning += msg.reasoning_content;
      else if (typeof msg.reasoning === 'string') reasoning += msg.reasoning;
      if (typeof msg.thought === 'string') reasoning += msg.thought;
    }
    if (!content && typeof choice.text === 'string') content += choice.text;
  }
  if (!content && typeof data.response === 'string') content += data.response;
  return { content, reasoning };
}

function extractTextFromResponse(data) {
  return extractTextAndReasoning(data).content;
}

export function parseSsePayload(rawText) {
  let content = '';
  let reasoning = '';
  const lines = String(rawText || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith(':')) continue;
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const parsed = JSON.parse(payload);
      const part = extractTextAndReasoning(parsed);
      if (part.content) content += part.content;
      if (part.reasoning) reasoning += part.reasoning;
    } catch {}
  }
  return { content, reasoning };
}

async function readBrokerResponse(res) {
  const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
  const isEventStream = contentType.includes('text/event-stream');

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    if (isEventStream) {
      let buffer = '';
      let content = '';
      let reasoning = '';
      const flushLine = (rawLine) => {
        const line = rawLine.trim();
        if (!line || line.startsWith(':') || !line.startsWith('data:')) return;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        try {
          const part = extractTextAndReasoning(JSON.parse(payload));
          if (part.content) content += part.content;
          if (part.reasoning) reasoning += part.reasoning;
        } catch {}
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split(/\r?\n/);
        buffer = parts.pop() || '';
        for (const p of parts) flushLine(p);
      }
      buffer += decoder.decode();
      if (buffer) {
        for (const p of buffer.split(/\r?\n/)) flushLine(p);
      }
      return { content, reasoning };
    }
    let fullText = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      fullText += decoder.decode(value, { stream: true });
    }
    fullText += decoder.decode();
    const trimmed = fullText.trim();
    if (/^data:/m.test(trimmed)) return parseSsePayload(fullText);
    return extractTextAndReasoning(JSON.parse(trimmed || '{}'));
  }

  if (typeof res.text === 'function') {
    const raw = await res.text();
    const trimmed = String(raw || '').trim();
    if (isEventStream || /^data:/m.test(trimmed)) return parseSsePayload(raw);
    return extractTextAndReasoning(JSON.parse(trimmed || '{}'));
  }

  if (typeof res.json === 'function') {
    return extractTextAndReasoning(await res.json());
  }
  return { content: '', reasoning: '' };
}

function deriveEndpointName(apiUrl, apiModel) {
  try {
    const host = new URL(normalizeChatUrl(apiUrl)).hostname;
    return apiModel ? `${host} · ${apiModel.slice(0, 18)}` : host;
  } catch {
    return apiModel ? `直连 · ${apiModel.slice(0, 18)}` : '直连渠道';
  }
}

export function saveApiEndpoint(formInput = {}, { createNew = false } = {}) {
  const cur = loadSettings();
  const endpoints = Array.isArray(cur.savedApiEndpoints) ? cur.savedApiEndpoints.map((e) => ({ ...e })) : [];
  const apiUrl = String(formInput.apiUrl ?? cur.apiUrl ?? '').trim();
  const apiKey = String(formInput.apiKey ?? cur.apiKey ?? '').trim();
  const apiModel = String(formInput.apiModel ?? cur.apiModel ?? '').trim();
  const apiTemperature = Math.max(0, Math.min(2, Number.isFinite(Number(formInput.apiTemperature)) ? Number(formInput.apiTemperature) : cur.apiTemperature));
  const apiTimeoutMs = Math.max(5000, Math.min(180000, Number(formInput.apiTimeoutMs) || cur.apiTimeoutMs || 45000));
  const apiStream = formInput.apiStream !== undefined ? Boolean(formInput.apiStream) : cur.apiStream !== false;
  const cachedModels = Array.isArray(formInput.cachedModels) ? formInput.cachedModels.slice() : (cur.cachedModels || []).slice();
  const rawName = String(formInput.name || '').trim().slice(0, 40);

  let activeId = cur.activeEndpointId || '';
  const existingIdx = !createNew && activeId ? endpoints.findIndex((e) => e.id === activeId) : -1;

  if (existingIdx >= 0) {
    const prev = endpoints[existingIdx];
    endpoints[existingIdx] = {
      ...prev,
      name: rawName || prev.name || deriveEndpointName(apiUrl, apiModel),
      apiUrl,
      apiKey,
      apiModel,
      apiTemperature,
      apiTimeoutMs,
      apiStream,
      cachedModels,
    };
  } else {
    activeId = `ep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    endpoints.push({
      id: activeId,
      name: rawName || deriveEndpointName(apiUrl, apiModel),
      apiUrl,
      apiKey,
      apiModel,
      apiTemperature,
      apiTimeoutMs,
      apiStream,
      cachedModels,
    });
  }

  return saveSettings({
    apiUrl,
    apiKey,
    apiModel,
    apiTemperature,
    apiTimeoutMs,
    apiStream,
    cachedModels,
    activeEndpointId: activeId,
    savedApiEndpoints: endpoints,
  });
}

export function switchApiEndpoint(endpointId) {
  const cur = loadSettings();
  const target = (cur.savedApiEndpoints || []).find((e) => e && e.id === endpointId);
  if (!target) {
    return saveSettings({ activeEndpointId: '' });
  }
  return saveSettings({
    activeEndpointId: target.id,
    apiUrl: target.apiUrl || '',
    apiKey: target.apiKey || '',
    apiModel: target.apiModel || '',
    apiTemperature: Number.isFinite(Number(target.apiTemperature)) ? Number(target.apiTemperature) : 0.7,
    apiTimeoutMs: Math.max(5000, Math.min(180000, Number(target.apiTimeoutMs) || 45000)),
    apiStream: target.apiStream !== false,
    cachedModels: Array.isArray(target.cachedModels) ? target.cachedModels.slice() : [],
  });
}

export function deleteApiEndpoint(endpointId) {
  const cur = loadSettings();
  const next = (cur.savedApiEndpoints || []).filter((e) => e && e.id !== endpointId);
  const nextActive = cur.activeEndpointId === endpointId ? '' : cur.activeEndpointId;
  return saveSettings({
    savedApiEndpoints: next,
    activeEndpointId: nextActive,
  });
}

function getFetchImpl() {
  const hw = getHostWindow();
  if (typeof hw?.fetch === 'function') return hw.fetch.bind(hw);
  if (typeof fetch === 'function') return fetch;
  throw new Error('当前运行环境缺少 fetch 接口');
}

export async function fetchBrokerModels(settingsInput = null) {
  const settings = { ...loadSettings(), ...(settingsInput || {}) };
  const url = normalizeModelsUrl(settings.apiUrl);
  if (!url) throw new Error('请先填写接口地址 URL');
  const headers = {};
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), Math.min(20000, settings.apiTimeoutMs || 15000)) : null;
  try {
    const res = await getFetchImpl()(url, {
      method: 'GET',
      headers,
      signal: controller?.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}${errText ? '：' + errText.slice(0, 120) : ''}`);
    }
    const json = await res.json();
    const arr = Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : Array.isArray(json) ? json : [];
    const ids = arr
      .map((x) => (typeof x === 'string' ? x : x?.id || x?.name || ''))
      .map((s) => String(s).trim())
      .filter(Boolean);
    return [...new Set(ids)].sort();
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error('拉取模型列表超时');
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function callBrokerApi(messages, settingsInput = null, options = {}) {
  const settings = { ...loadSettings(), ...(settingsInput || {}) };
  const temperature = Number.isFinite(Number(settings.apiTemperature)) ? Number(settings.apiTemperature) : 0.7;
  const maxTokens = Number(options.maxTokens) || 4096;
  const isProbe = Boolean(options.isProbe);
  const useStream = settings.apiStream !== false;

  if (settings.apiSource === 'st_profile') {
    const profiles = listSTConnectionProfiles();
    const target = profiles.find((p) => p.id === settings.stProfileId || p.name === settings.stProfileId);
    if (!target) throw new Error('未选择有效的酒馆连接预设（Connection Profile）');
    const svc = getSTConnectionService();
    if (!svc || typeof svc.sendRequest !== 'function') {
      throw new Error('当前酒馆未提供 ConnectionManagerRequestService，请改用直连模式');
    }
    const rawResp = await svc.sendRequest(
      target.id,
      messages,
      maxTokens,
      { stream: false, extractData: true, includePreset: false, includeInstruct: false },
      { temperature },
    );
    const { content, reasoning } = extractTextAndReasoning(rawResp);
    const text = content.trim();
    if (text) return text;
    if (isProbe && reasoning.trim()) return '[思考链连通正常]';
    throw new Error('酒馆连接预设返回空内容');
  }

  const url = normalizeChatUrl(settings.apiUrl);
  if (!url) throw new Error('未填写独立 API 接口地址');
  const model = String(settings.apiModel || '').trim();
  if (!model) throw new Error('未选择或填写独立 API 模型名称');

  const headers = { 'Content-Type': 'application/json' };
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeoutMs = Math.max(5000, Math.min(180000, Number(settings.apiTimeoutMs) || 45000));
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await getFetchImpl()(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: useStream,
      }),
      signal: controller?.signal,
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      let detail = errBody.slice(0, 140);
      try {
        const parsedErr = JSON.parse(errBody);
        detail = parsedErr?.error?.message || parsedErr?.message || detail;
      } catch {}
      throw new Error(`HTTP ${res.status}${detail ? '：' + detail : ''}`);
    }
    const { content, reasoning } = await readBrokerResponse(res);
    const text = content.trim();
    if (text) return text;
    if (isProbe && reasoning.trim()) return '[思考链连通正常]';
    throw new Error('模型返回空内容（可能触发拦截、配额耗尽或思考额度不足）');
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error(`请求超时（>${Math.round(timeoutMs / 1000)}秒）`);
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function testBrokerConnection(settingsInput = null) {
  const t0 = Date.now();
  const reply = await callBrokerApi(
    [
      { role: 'system', content: '你是连接测试探针，请只回复 OK。' },
      { role: 'user', content: '请回复 OK' },
    ],
    settingsInput,
    { maxTokens: 512, isProbe: true },
  );
  return { ok: true, latencyMs: Date.now() - t0, preview: reply.slice(0, 40) };
}

function cleanErrorReason(err) {
  const raw = String(err?.message || err || '未知网络错误')
    .replace(/\s+/g, ' ')
    .trim();
  return raw.slice(0, 120) || '未知错误';
}

function reportBrokerFailure(scope, reason) {
  try {
    if (scope === getStateStorageKey()) {
      const latest = loadManorState();
      latest.lastApiError = reason;
      saveManorState(latest, scope);
    }
  } catch {}
  showToast('独立 API 解析失败，本轮未更新：' + reason, 'error');
  emitStatus({ status: 'error', reason, ts: Date.now() });
  return { ok: false, error: reason };
}

/**
 * 在 standalone 模式下执行本轮唯一 1 次合并解析请求（也供设置页「立即解析 / 重试上轮」调用）
 */
export async function runStandaloneManorBroker(options = {}) {
  const settings = loadSettings();
  if (settings.aiMode !== 'standalone' && !options.allowInlineManual) {
    return { ok: false, skipped: true, error: '当前未启用独立 API 模式' };
  }

  const scope = getStateStorageKey();
  const cursor = getLatestFloorCursor();
  const runKey = `${scope}|${cursor.key}`;
  if (inflightByScope.has(runKey)) {
    return inflightByScope.get(runKey);
  }

  const task = (async () => {
    const state = loadManorState();
    const stat = options.statData || readCurrentMvuData()?.stat_data || readLatestMvuData()?.stat_data || {};
    const access = resolveManorAccessMode(state, stat);
    if (!access.isOpened) {
      return { ok: true, skipped: true, reason: '仙庄尚未开辟' };
    }

    const ops = options.ops || state.lastTurnOps || [];
    const whisperPrompt = buildWhisperPrompt(state, stat, ops);
    const profileBatch = collectPendingProfileAuditBatch(state, stat);
    const profilePrompt = profileBatch.length ? buildProfileAuditPrompt(state, stat, profileBatch) : '';
    const marketBatch = collectPendingMarketAuditBatch(state, stat);
    const marketPrompt = marketBatch.length ? buildMarketAuditPrompt(state, stat, marketBatch) : '';

    const pendingCommission =
      options.eventCommission !== undefined
        ? options.eventCommission
        : state.eventState?.activeEvent
          ? null
          : state.eventState?.pendingCommission || null;
    const eventPrompt = pendingCommission ? buildEventCommissionPrompt(state, stat, pendingCommission) : '';

    const requested = {
      whispers: Boolean(whisperPrompt),
      profiles: profileBatch.length > 0,
      market: marketBatch.length > 0,
      event: Boolean(eventPrompt),
    };

    if (!requested.whispers && !requested.profiles && !requested.market && !requested.event) {
      if (state.lastApiError) {
        state.lastApiError = '';
        saveManorState(state, scope);
      }
      emitStatus({ status: 'idle', message: '本轮无需后台解析', ts: Date.now() });
      return { ok: true, skipped: true, reason: '本轮无需后台解析' };
    }

    emitStatus({ status: 'running', requested, ts: Date.now() });

    const chat = getSTContext()?.chat || [];
    const sliceText = buildGoldenContextSlice(state, stat, chat, {
      whisperPrompt,
      profilePrompt,
      marketPrompt,
      eventPrompt,
    });
    const messages = buildBrokerMessages(sliceText, settings);

    let replyText = '';
    try {
      replyText = await callBrokerApi(messages, settings);
    } catch (err) {
      return reportBrokerFailure(scope, cleanErrorReason(err));
    }

    // 切档/删楼/重 Roll 串档防线：过期响应安全丢弃
    const nowScope = getStateStorageKey();
    const nowCursor = getLatestFloorCursor();
    if (nowScope !== scope || nowCursor.key !== cursor.key) {
      return { ok: false, stale: true, reason: '会话或楼层已变更，已安全丢弃过期解析响应' };
    }

    // 解析并校验是否至少解析出 1 项有效归档（否则明确报错，绝不静默装作成功或消耗重试次数/奇遇冷却）
    const parsedWhispers = requested.whispers ? parseManorWhisperFromMessage(replyText) : {};
    const parsedProfiles = requested.profiles ? parseManorProfileFromMessage(replyText) : {};
    const parsedMarket = requested.market ? parseManorMarketFromMessage(replyText) : [];
    const parsedEvent = requested.event
      ? parseManorEventFromMessage(replyText, state, stat, pendingCommission)
      : null;

    const hitWhispers = Object.keys(parsedWhispers).length > 0;
    const hitProfiles = Object.keys(parsedProfiles).length > 0;
    const hitMarket = parsedMarket.length > 0;
    const hitEvent = Boolean(parsedEvent);

    if (!hitWhispers && !hitProfiles && !hitMarket && !hitEvent) {
      return reportBrokerFailure(scope, '未能解析出有效的仙庄归档标签，请检查模型输出或预设配置');
    }

    const freshState = loadManorState();
    const freshStat = options.statData || readCurrentMvuData()?.stat_data || readLatestMvuData()?.stat_data || stat;
    const summary = { whispers: 0, profiles: 0, market: 0, event: false };

    if (requested.whispers && hitWhispers) {
      if (recordWhispers(freshState, freshStat, replyText)) summary.whispers = Object.keys(parsedWhispers).length;
    }
    if (requested.profiles && hitProfiles) {
      recordProfiles(freshState, freshStat, replyText, profileBatch);
      summary.profiles = Object.keys(parsedProfiles).length;
    }
    if (requested.market && hitMarket) {
      recordMarketAppraisals(freshState, freshStat, replyText, marketBatch);
      summary.market = parsedMarket.length;
    }
    if (requested.event && hitEvent) {
      freshState.eventState.activeEvent = parsedEvent;
      // v1.9.1：仅在玩家实际点选接下 major_clue 时才锁定 20 轮大冷却，出笺时不提前扣除
      freshState.eventState.pendingCommission = null;
      notifyNewEventIfNeeded(freshState);
      summary.event = true;
    }

    freshState.lastApiError = '';
    if (cursor.msgId >= 0 && freshState.lastSettledMsgId === cursor.msgId && freshState.lastSettledSwipeId === cursor.swipeId) {
      freshState.floorSnapshots[String(cursor.msgId)] = extractCompactSnapshot(freshState);
    }
    saveManorState(freshState, scope);

    if (typeof options.onUpdated === 'function') {
      try {
        options.onUpdated(summary);
      } catch {}
    }

    emitStatus({ status: 'ok', summary, ts: Date.now() });
    return { ok: true, summary, replyText };
  })();

  inflightByScope.set(runKey, task);
  try {
    return await task;
  } finally {
    inflightByScope.delete(runKey);
  }
}
