/**
 * 正文 AI 物品与百艺功法微标签动态注入器
 * 仅在检测到《道渊》角色卡 + 主角拥有「真·种田流」气运时通过 SillyTavern 原生 setExtensionPrompt 注入，
 * 切到其他角色卡或无此气运时自动置空，0 污染。
 */

import { checkFarmingFortune, getHostWindow, getSTContext, isDaoyuanCardActive, readLatestMvuData } from './stHostAdapter.js';

const PROMPT_KEY = 'daoyuan_manor_item_tagging_v1';

const ITEM_TAGGING_INSTRUCTION = `[玄天仙庄物品与百艺功法暗标规则]
当你在 MVU 变量中向「主角.储物袋」「主角.器物」或「主角.功法」新增条目时，请仅对确属下列用途的条目在「描述」末尾附带唯一一个对应标签（普通兵器、防具、令牌、灵石、成丹、矿石，以及普通战斗/身法/防御功法严禁加标签）：
1. 可栽种培育的植物/种子/灵根茎果，依外观选一：【灵植:仙莲】（花莲兰葩）、【灵植:灵参】（参类根茎）、【灵植:灵芝】（芝茸菌菇）、【灵植:灵果】（果实种子）、【灵植:寒霜】（冰霜寒月草）、【灵植:赤炎】（炎火纯阳草）、【灵植:灵茶】（灵茶古木枝藤）、【灵植:灵草】（通用灵草）。
2. 可装入仙庄殿堂作为设施的器物，依用途选一：【设施:灵壤/灵泉/聚灵阵/农具/护园阵/丹炉/丹火/提纯器/锁香器/药柜/锻台/熔炉/锻锤/淬炼池/温养阵/兽巢/兽泉/御兽器/育兽阵/食盆】。
3. 专精修仙百艺的特殊功法（仅限明确用于种田、炼丹、炼器、御兽或洞天温养的法门），依用途选一：【功法:灵植】、【功法:炼丹】、【功法:炼器】、【功法:御兽】、【功法:洞天】。`;

export function syncItemTaggingPrompt() {
  const hw = getHostWindow();
  const ctx = getSTContext();
  const setPromptFn = ctx?.setExtensionPrompt || hw.setExtensionPrompt;
  if (typeof setPromptFn !== 'function') return;

  const mvu = readLatestMvuData();
  const fortune = checkFarmingFortune(mvu?.stat_data);
  const shouldInject = isDaoyuanCardActive() && fortune.hasFortune;

  try {
    // position=1 (in_chat), depth=2, scan=false, role=0 (system)
    setPromptFn(PROMPT_KEY, shouldInject ? ITEM_TAGGING_INSTRUCTION : '', 1, 2, false, 0);
  } catch {
    try {
      setPromptFn(PROMPT_KEY, shouldInject ? ITEM_TAGGING_INSTRUCTION : '', 1, 2);
    } catch {}
  }
}

export function clearItemTaggingPrompt() {
  const hw = getHostWindow();
  const ctx = getSTContext();
  const setPromptFn = ctx?.setExtensionPrompt || hw.setExtensionPrompt;
  if (typeof setPromptFn !== 'function') return;
  try { setPromptFn(PROMPT_KEY, '', 1, 2); } catch {}
}
