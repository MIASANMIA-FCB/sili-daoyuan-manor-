/**
 * 正文 AI 物品微标签动态注入器
 * 仅在检测到《道渊》角色卡 + 主角拥有「真·种田流」气运时通过 SillyTavern 原生 setExtensionPrompt 注入，
 * 切到其他角色卡或无此气运时自动置空，0 污染。
 */

import { checkFarmingFortune, getHostWindow, getSTContext, isDaoyuanCardActive, readLatestMvuData } from './stHostAdapter.js';

const PROMPT_KEY = 'daoyuan_manor_item_tagging_v1';

const ITEM_TAGGING_INSTRUCTION = `[玄天仙庄物品分类暗标规则]
当你在 MVU 变量中向「主角.储物袋」或「主角.器物」新增物品时，请根据该物在剧情中的真实本质与外观，在「描述」末尾附带唯一一个对应标签（普通兵器、防具、令牌、灵石、成丹、矿石、功法等非下列用途的物品严禁加标签）：
1. 可栽种培育的植物/种子/灵根茎果，依最贴切外观选一：【灵植:仙莲】（花莲兰葩）、【灵植:灵参】（参类根茎）、【灵植:灵芝】（芝茸菌菇）、【灵植:灵果】（果实种子）、【灵植:寒霜】（冰霜寒月草）、【灵植:赤炎】（炎火纯阳草）、【灵植:灵茶】（灵茶古木枝藤）、【灵植:灵草】（其他通用灵草）。
2. 可装入仙庄殿堂作为设施的器物，依用途选一：【设施:灵壤/灵泉/聚灵阵/农具/护园阵/丹炉/丹火/提纯器/锁香器/药柜/锻台/熔炉/锻锤/淬炼池/温养阵/兽巢/兽泉/御兽器/育兽阵/食盆】。`;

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
