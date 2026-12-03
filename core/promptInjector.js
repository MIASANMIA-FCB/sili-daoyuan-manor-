/**
 * 正文 AI 暗标规则与预存事务瞬态动态注入器 (v1.3.0)
 * 仅在检测到《道渊》角色卡 + 主角拥有「真·种田流」气运时通过 SillyTavern 原生 setExtensionPrompt 注入：
 * 1. depth:2 常驻轻量物品与百艺功法微标签规则（~180字）
 * 2. depth:1 瞬态「本轮预存事务与 MVU 同步单」（平时为空 0 Token，仅当有预存操作或加成差值时自动挂载，结算完立即清空）
 */

import { checkFarmingFortune, getHostWindow, getSTContext, isDaoyuanCardActive, readLatestMvuData } from './stHostAdapter.js';
import { buildTurnSyncPrompt, projectManorContext } from './pendingSyncEngine.js';

const PROMPT_TAGGING_KEY = 'daoyuan_manor_item_tagging_v1';
const PROMPT_PENDING_KEY = 'daoyuan_manor_pending_sync_v1';

const ITEM_TAGGING_INSTRUCTION = `[玄天仙庄物品与百艺功法暗标规则]
当你在 MVU 变量中向「主角.储物袋」「主角.器物」或「主角.功法」新增条目时，请仅对确属下列用途的条目在「描述」末尾附带唯一一个对应标签（普通兵器、防具、令牌、灵石、成丹、矿石，以及普通战斗/身法/防御功法严禁加标签）：
1. 可栽种培育的植物/种子/灵根茎果，依外观选一：【灵植:仙莲】（花莲兰葩）、【灵植:灵参】（参类根茎）、【灵植:灵芝】（芝茸菌菇）、【灵植:灵果】（果实种子）、【灵植:寒霜】（冰霜寒月草）、【灵植:赤炎】（炎火纯阳草）、【灵植:灵茶】（灵茶古木枝藤）、【灵植:灵草】（通用灵草）。
2. 可装入仙庄殿堂作为设施的器物，依用途选一：【设施:灵壤/灵泉/聚灵阵/农具/护园阵/丹炉/丹火/提纯器/锁香器/药柜/锻台/熔炉/锻锤/淬炼池/温养阵/兽巢/兽泉/御兽器/育兽阵/食盆】。
3. 专精修仙百艺的特殊功法（仅限明确用于种田、炼丹、炼器、御兽或洞天温养的法门），依用途选一：【功法:灵植】、【功法:炼丹】、【功法:炼器】、【功法:御兽】、【功法:洞天】。`;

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
  const fortune = checkFarmingFortune(mvu?.stat_data);
  const shouldInject = isDaoyuanCardActive() && fortune.hasFortune && !fortune.suppressed;

  writeExtensionPrompt(PROMPT_TAGGING_KEY, shouldInject ? ITEM_TAGGING_INSTRUCTION : '', 2);

  if (!shouldInject) {
    writeExtensionPrompt(PROMPT_PENDING_KEY, '', 1);
    return;
  }

  const projected = projectManorContext(null, mvu?.stat_data || {});
  const pendingPrompt = buildTurnSyncPrompt(projected);
  writeExtensionPrompt(PROMPT_PENDING_KEY, pendingPrompt, 1);
}

export function clearItemTaggingPrompt() {
  writeExtensionPrompt(PROMPT_TAGGING_KEY, '', 2);
  writeExtensionPrompt(PROMPT_PENDING_KEY, '', 1);
}
