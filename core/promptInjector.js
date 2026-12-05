/**
 * 双通道灵机注入器 (v1.9.0)
 * - 1A 无痕升级：彻底退役 depth:2 往原卡描述硬塞【灵植/设施/功法:...】的微标签指令，统一由私有缓存 state.marketAppraisals.manorRole 接管；
 * - inline（随正文输出，默认）：depth:1 注入本轮预存同步单、伴修终审 <ManorProfile> + 坊市鉴宝 <ManorMarket>、四殿暗笺 <ManorWhisper>、洞天奇遇 <ManorEvent>；
 * - standalone（独立 API 解析）：平时对正文主模型 100% 零字符、0 Token 注入；仅当玩家主动预存操作或存在丹器加成差量时，挂载极简纯叙事同步单（不含任何 XML 标签格式要求）。
 */

import { getHostWindow, getSTContext, isDaoyuanCardActive, loadSettings, readLatestMvuData } from './stHostAdapter.js';
import { buildTurnSyncPrompt, projectManorContext } from './pendingSyncEngine.js';
import { buildWhisperPrompt } from './companionWhisper.js';
import { collectPendingProfileAuditBatch, buildProfileAuditPrompt } from './companionLoreReader.js';
import { collectPendingMarketAuditBatch, buildMarketAuditPrompt } from './marketEngine.js';
import { planEventCommission, buildEventCommissionPrompt } from './manorEventEngine.js';

export const PROMPT_TAGGING_KEY = 'daoyuan_manor_item_tagging_v1';
export const PROMPT_PENDING_KEY = 'daoyuan_manor_pending_sync_v1';
export const PROMPT_LEGACY_AUDIT_KEY = 'daoyuan_manor_legacy_audit_v1';
export const PROMPT_WHISPER_KEY = 'daoyuan_manor_whisper_v1';
export const PROMPT_EVENT_KEY = 'daoyuan_manor_event_v1';

function writeExtensionPrompt(key, content, depth = 2) {
  const hw = getHostWindow();
  const ctx = getSTContext();
  const setPromptFn = ctx?.setExtensionPrompt || hw.setExtensionPrompt;
  if (typeof setPromptFn !== 'function') return;
  try {
    // position=1 (in_chat), depth, scan=false, role=0 (system)
    setPromptFn(key, content || '', 1, depth, false, 0);
  } catch {
    try {
      setPromptFn(key, content || '', 1, depth);
    } catch {}
  }
}

export function syncItemTaggingPrompt() {
  const mvu = readLatestMvuData();
  const rawStat = mvu?.stat_data || {};
  const settings = loadSettings();
  const projected = projectManorContext(null, rawStat);
  const cardOk = !settings.onlyDaoyuan || isDaoyuanCardActive();
  const shouldInject = cardOk && Boolean(projected.accessMode?.isOpened);

  // 1A 铁律：两种模式均彻底清空 depth:2 原卡描述微标签注入，实现零原卡字段污染
  writeExtensionPrompt(PROMPT_TAGGING_KEY, '', 2);

  if (!shouldInject) {
    writeExtensionPrompt(PROMPT_WHISPER_KEY, '', 1);
    writeExtensionPrompt(PROMPT_PENDING_KEY, '', 1);
    writeExtensionPrompt(PROMPT_LEGACY_AUDIT_KEY, '', 1);
    writeExtensionPrompt(PROMPT_EVENT_KEY, '', 1);
    return;
  }

  const isStandalone = settings.aiMode === 'standalone';
  const pendingPrompt = buildTurnSyncPrompt(projected, { standalone: isStandalone });
  writeExtensionPrompt(PROMPT_PENDING_KEY, pendingPrompt, 1);

  if (isStandalone) {
    // 独立 API 解析模式：所有后台鉴定、伴修暗笺与奇遇约稿全部清零，平时对主模型 0 字符 0 Token 注入
    writeExtensionPrompt(PROMPT_LEGACY_AUDIT_KEY, '', 1);
    writeExtensionPrompt(PROMPT_WHISPER_KEY, '', 1);
    writeExtensionPrompt(PROMPT_EVENT_KEY, '', 1);
    return;
  }

  // inline 随正文输出模式：合并 <ManorProfile> 与 <ManorMarket> 至 audit 槽位
  const profileBatch = collectPendingProfileAuditBatch(projected.state, rawStat);
  const profileAudit = profileBatch.length ? buildProfileAuditPrompt(projected.state, rawStat, profileBatch) : '';
  const marketBatch = collectPendingMarketAuditBatch(projected.state, rawStat);
  const marketAudit = marketBatch.length ? buildMarketAuditPrompt(projected.state, rawStat, marketBatch) : '';
  writeExtensionPrompt(PROMPT_LEGACY_AUDIT_KEY, [profileAudit, marketAudit].filter(Boolean).join('\n'), 1);

  writeExtensionPrompt(PROMPT_WHISPER_KEY, buildWhisperPrompt(projected.state, projected.stat, projected.pendingOps), 1);

  const eventCommission = planEventCommission(projected.state, rawStat, {
    opened: true,
    ordinary: projected.accessMode?.isOrdinary,
    ops: projected.pendingOps,
  });
  writeExtensionPrompt(
    PROMPT_EVENT_KEY,
    eventCommission ? buildEventCommissionPrompt(projected.state, rawStat, eventCommission) : '',
    1,
  );
}

export function clearItemTaggingPrompt() {
  writeExtensionPrompt(PROMPT_WHISPER_KEY, '', 1);
  writeExtensionPrompt(PROMPT_TAGGING_KEY, '', 2);
  writeExtensionPrompt(PROMPT_PENDING_KEY, '', 1);
  writeExtensionPrompt(PROMPT_LEGACY_AUDIT_KEY, '', 1);
  writeExtensionPrompt(PROMPT_EVENT_KEY, '', 1);
}
