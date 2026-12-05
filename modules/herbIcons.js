/**
 * 八大古风手绘灵植插画匹配 + 双轨灵植过滤（正文 AI 微标签优先 + 严格名称本体兜底）
 */

import { parseItemTag } from '../core/itemTagParser.js';
import { getCachedManorRole } from '../core/marketEngine.js';
import { getHerbImageUrl } from './assetRegistry.js';

// 硬性黑名单（无 AI 标签时的旧存档兜底）
const NON_PLANT_NAME_RE = /(灵石|仙石|仙玉|灵玉|贡献|积分|原石|矿石|陨铁|玄铁|寒铁|精铁|秘银|赤铜|精金|庚金|仙金|神金|黑曜|金砂|星辰砂|玉髓$|晶液|晶$|砂$|矿$|铁$|铜$|令牌|圣子令|宗主令|身份令|长老令|手令|腰牌|玉牌|铭牌|号牌|令$|牌$|玉简|玉佩|玉符|符箓|灵符|符$|佩$|阵盘|阵旗|法宝|灵宝|法器|仙器|古宝|飞剑|长剑|灵剑|短剑|剑$|刀$|枪$|戟$|斧$|锤$|盾$|甲$|袍$|衣$|裙$|靴$|冠$|簪$|戒$|镯$|铃$|钟$|塔$|印$|镜$|鼎$|炉$|丹炉|药鼎|丹药|灵丹|仙丹|丹$|丸$|散$|膏$|液$|水$|乳$|露$|酒$|茶壶|功法|秘籍|残卷|心法|剑诀|卷$|书$|谱$|图$|地图|信物|钥匙|兽丹|妖丹|内丹|精血|血$|骨骼|骸骨|骨$|兽皮|皮$|鳞片|鳞粉|鳞$|羽毛|羽$|爪$|牙$|魂珠|残魂|魂$|傀儡|储物袋|储物戒|袋$|囊$|匣$|盒$|瓶$|罐$|钵$|盆$|碗$|罩$|柜$|炉盖|石$|气$)/;

const PLANT_NAME_RE = /(草|花|莲|荷|兰|梅|桃|菊|牡丹|昙|葩|芝|菌|菇|茸|耳|参|根|根须|薯|首乌|黄精|茯苓|姜|果|实|枣|梨|莓|籽|种子|幼苗|芽|苗|叶|茶叶|藤|蔓|竹|柳|松|柏|灵植|仙植|灵药|仙药|灵谷|灵稻|灵麦|灵苞|菩提|雪莲|朱果|火莲|青莲|彼岸|还魂|建木|扶桑|灵木|神木|雷击木)/;

export function isPlantableItem(name, itemObj, state = null) {
  const n = String(name || '').trim();
  if (!n) return false;

  // 1. 优先采信仙庄私有缓存 manorRole（v1.9.0 无痕鉴宝）
  if (state) {
    const cachedRole = getCachedManorRole(state, 'bag', n, itemObj);
    if (cachedRole) return cachedRole.kind === 'herb';
  }

  // 2. 兼容老存档描述中的旧微标签
  const tag = parseItemTag(itemObj?.描述);
  if (tag) return tag.kind === 'herb';

  // 3. 旧存档无标签兜底
  if (NON_PLANT_NAME_RE.test(n)) return false;
  const type = String(itemObj?.类型 || itemObj?.分类 || '');
  if (/(灵植|灵药|草药|种子|灵果|药材)/.test(type)) return true;
  return PLANT_NAME_RE.test(n);
}

/**
 * 决定一株灵植对应 8 张手绘灵植图中的哪一张：
 * 优先读取私有缓存 manorRole，其次旧微标签，无标签时按名称+描述智能匹配
 */
export function resolveHerbImageKey(name, desc = '', state = null) {
  if (state && name) {
    const cachedRole = getCachedManorRole(state, 'bag', name);
    if (cachedRole && cachedRole.kind === 'herb' && cachedRole.herbKey) {
      return cachedRole.herbKey;
    }
  }
  const tag = parseItemTag(desc);
  if (tag && tag.kind === 'herb' && tag.herbKey) {
    return tag.herbKey;
  }
  const text = `${name || ''} ${desc || ''}`;
  if (/莲|荷|花|兰|梅|桃|菊|牡丹|昙|葩/.test(text)) return 'lotus';
  if (/参|根|薯|首乌|黄精|茯苓|姜/.test(text)) return 'ginseng';
  if (/芝|菌|菇|茸|耳/.test(text)) return 'lingzhi';
  if (/果|枣|梨|莓|籽|子|核|菩提|朱/.test(text)) return 'fruit';
  if (/冰|霜|雪|寒|玄冥|月|银|幽|太阴/.test(text)) return 'frost';
  if (/火|炎|焰|阳|赤|日|焚|龙血|熔/.test(text)) return 'flame';
  if (/茶|叶|木|竹|柳|藤|枝|桑|松|柏/.test(text)) return 'tea';
  return 'grass';
}

export function renderHerbSvg(name, desc = '', ready = false, size = 44, state = null) {
  const key = resolveHerbImageKey(name, desc, state);
  const url = getHerbImageUrl(key);
  const safeAlt = String(name || '灵植').replace(/"/g, '&quot;');
  return `<div class="herb-art-wrap ${ready ? 'is-ready' : ''}" style="width:${size}px;height:${size}px;">
    <img class="herb-art-img" src="${url}" alt="${safeAlt}" loading="lazy" />
  </div>`;
}
