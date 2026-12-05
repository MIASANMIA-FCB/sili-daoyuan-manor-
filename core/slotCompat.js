/**
 * 殿内设施槽位「器物适配规则」
 * 严格只依据【物品名称】与【器物类型字段】判定，绝不扫描描述文本，
 * 杜绝“描述里写了某某神木 / 阵眼就把令牌塞进兽巢”这类误判；
 * 令牌、灵石、功法、成丹、兵器防具等明显不属于任何设施的物品一律拒收。
 */

import { parseItemTag } from './itemTagParser.js';
import { parseManorRole } from './marketEngine.js';
import { readItemLoreSnippet } from './companionLoreReader.js';
import { HALL_FACILITY_SLOTS } from './manorData.js';

const HALL_SHORT_NAMES = {
  field: '灵药园',
  alchemy: '炼丹房',
  forge: '炼器房',
  pets: '灵宠房',
};

const LORE_SLOT_RULES = {
  'alchemy:cauldron': /(?:可用于炼丹|炼丹[、,，与和及]?炼器|炼丹成功率|丹炉|药鼎|丹鼎)/,
  'forge:flame': /(?:可用于[^。；]*炼器|炼丹[、,，与和及]?炼器|炼器成功率|熔炉|锻炉|炼器炉)/,
  'alchemy:fire': /(?:异火|天地灵火|丹火|地肺灵火)/,
  'field:soil': /(?:息壤|神壤|五色灵土|灵壤)/,
  'field:water': /(?:灵泉|仙泉|三光神水|催熟灵草|催熟灵药|甘露)/,
  'pets:nest': /(?:独立空间[^。；]*(?:灵兽|妖兽|灵宠|育虫)|育兽|兽巢)/,
};

// 全局硬拒：通货、令牌信物、典籍功法、成丹、兵器、防具、储物类
const GLOBAL_REJECT_RE =
  /(灵石|仙石|仙玉|令牌|令$|腰牌|玉牌|铭牌|号牌|身份牌|玉简|功法|秘籍|心法|残卷|剑诀|储物袋|储物戒|丹$|丸$|散$|帝兵|兵$|(?<!刻)刀$|剑$|枪$|戟$|斧$|弓$|盾$|甲$|袍$|衣$|裙$|靴$|冠$|簪$|戒$|镯$)/;

export const SLOT_RULES = {
  /* ===== 灵药园 ===== */
  'field:soil': {
    name: /(息壤|灵壤|神壤|土壤|灵土|神土|五行土|五色土|黄土|黑土|赤土|息土|泥|灵肥|肥|地乳|地脉)/,
    type: /(土壤|耕作|灵田)/,
  },
  'field:water': {
    name: /(灵泉|神泉|仙泉|甘露|灵液|灵乳|玉液|净水|神水|无根水|灵雨|净瓶|玉净瓶|葫芦|水精|水玉|灵潭)/,
    type: /(灌溉|灵泉)/,
  },
  'field:array': {
    name: /(阵盘|阵旗|阵图|阵眼|阵基|聚灵|灵阵|玉柱|灵脉)/,
    type: /(聚灵|阵法)/,
  },
  'field:tool': {
    name: /(锄|镰|铲|耙|采药|药篓|药铲|药剪|玉剪)/,
    type: /(农具|采药)/,
  },
  'field:shield': {
    name: /(禁制|护园|护山|护罩|防护阵|结界|屏障|守护阵|灵幡|防风阵|伞)/,
    type: /(镇邪|护阵|结界)/,
  },

  /* ===== 炼丹房 ===== */
  'alchemy:cauldron': {
    name: /(炉|鼎|丹炉|药鼎|丹鼎)/,
    type: /(炼丹|丹炉)/,
    reject: /(熔炉|锻炉|炼器炉)/,
  },
  'alchemy:fire': {
    name: /(火|焰|炎|火种|地火|真火|灵火|异火|火精|火髓|炎晶)/,
    type: /(异火|丹火|火源)/,
    reject: /(炉|鼎)/,
  },
  'alchemy:purify': {
    name: /(钵|碾|臼|药杵|玉盏|滤|提纯|净瓶|玉碗|玉盘|盏)/,
    type: /(提纯)/,
  },
  'alchemy:condense': {
    name: /(炉盖|丹盖|香炉|锁香|凝香|聚灵|聚气|香囊|烟罩|丹罩|灵罩)/,
    type: /(聚灵)/,
  },
  'alchemy:cabinet': {
    name: /(药柜|药匣|药箱|药盒|药橱|玉盒|玉匣|冰玉盒|寒玉|玉柜|灵柜|储药)/,
    type: /(储药|药柜)/,
  },

  /* ===== 炼器房 ===== */
  'forge:anvil': {
    name: /(砧|锻台|锻造台|铁砧|神砧|祭坛|炼器台)/,
    type: /(锻造台|炼器台)/,
  },
  'forge:flame': {
    name: /(熔炉|锻炉|炼器炉|地心火|地火|熔岩|岩浆|真火|灵火|异火|天火|火种|火精|火髓|炎晶|熔炎|火|焰|炎)/,
    type: /(异火|熔炼|火源)/,
    reject: /(丹炉|药鼎|丹鼎)/,
  },
  'forge:hammer': {
    name: /(锤|钳|刻刀|符笔|凿|锻器)/,
    type: /(锻造工具|锻器)/,
  },
  'forge:thunder': {
    name: /(雷池|淬灵池|淬火池|淬火槽|雷晶|雷髓|雷|寒潭|淬灵液|淬火液|冰魄)/,
    type: /(淬炼|淬火)/,
  },
  'forge:nourish': {
    name: /(温养|器灵|养器|剑匣|剑池|养剑|聚灵阵|灵脉|阵盘|阵台|灵阵|养灵|玉盘)/,
    type: /(温养|聚灵|阵法)/,
  },

  /* ===== 灵宠房 ===== */
  'pets:nest': {
    name: /(兽巢|灵巢|兽栏|兽苑|灵兽袋|御兽袋|驯兽袋|兽园|灵窝|栖灵|兽屋|灵树|灵宠袋|兽笼|巢)/,
    type: /(御兽|兽巢)/,
  },
  'pets:spring': {
    name: /(灵泉|神泉|仙泉|甘露|灵乳|灵液|灵潭|化形泉|生命泉|兽泉|灵池|玉池|兽池)/,
    type: /(灵泉|化形)/,
  },
  'pets:bell': {
    name: /(御兽|驯兽|驭兽|兽铃|铃|笛|哨|兽牌|兽印|兽环|灵兽环|兽鞭|驯兽鞭)/,
    type: /(御兽|驯兽|驭兽)/,
  },
  'pets:array': {
    name: /(育兽阵|血脉|阵碑|图腾|石碑|阵盘|灵阵|兽阵|养兽阵|聚灵阵)/,
    type: /(育兽|血脉|聚灵)/,
  },
  'pets:bowl': {
    name: /(食盆|食槽|灵盆|兽盆|喂养|灵食皿|兽碗|灵皿|食盒|玉盘|玉碗|玉盏)/,
    type: /(喂养)/,
  },
};

/**
 * 判断某物品是否可装入指定设施槽位
 * 四轨判定（v1.9.1 一器多槽 + 0-Token 世界书直读）：
 * 1. 优先采信仙庄私有缓存 `state.marketAppraisals` 的 `manorRole`（支持单槽与多槽 facility:丹炉,熔炉，none/herb/gongfa 直接拒收）；
 * 2. 兼容老存档原卡描述中的旧微标签（【设施:丹炉】等，只读不写入）；
 * 3. 0-Token 世界书《物品/法宝/功法》全文功能设定直读（通用识别多槽异宝与催熟灵液器物，严禁放行纯攻伐兵器令牌）；
 * 4. 未审定物品回退至严格名称与类型规则（绝不扫描 MVU 描述文本）。
 */
export function isItemCompatibleWithSlot(hallId, slotId, name, typeText = '', desc = '', manorRole = null) {
  const n = String(name || '').trim();
  const t = String(typeText || '').trim();
  if (!n) return false;

  const targetKey = `${hallId}:${slotId}`;
  if (manorRole !== null && manorRole !== undefined) {
    const parsedRole = typeof manorRole === 'string' ? parseManorRole(manorRole) : manorRole;
    if (parsedRole && parsedRole.kind) {
      if (parsedRole.kind !== 'facility') return false;
      if (Array.isArray(parsedRole.slotKeys) && parsedRole.slotKeys.length) {
        return parsedRole.slotKeys.includes(targetKey);
      }
      return parsedRole.slotKey === targetKey;
    }
  }

  const tag = parseItemTag(desc);
  if (tag) {
    if (tag.kind === 'facility') return tag.slotKey === targetKey;
    return false; // 标了【灵植:...】的物品绝不进设施槽
  }

  if (GLOBAL_REJECT_RE.test(n)) return false;

  // 0-Token 世界书全文设定直读（不受外观长段落截断影响）
  const loreRule = LORE_SLOT_RULES[targetKey];
  if (loreRule) {
    const lore = readItemLoreSnippet(n, 0);
    if (lore && loreRule.test(lore)) {
      if (targetKey === 'alchemy:fire' && /(?:炉|鼎)/.test(n)) {
        // 丹炉/巨鼎本体不误入纯火源槽
      } else {
        return true;
      }
    }
  }

  const rule = SLOT_RULES[targetKey];
  if (!rule) return false;
  if (rule.reject && rule.reject.test(n)) return false;
  if (rule.name.test(n)) return true;
  if (t && rule.type && rule.type.test(t)) return true;
  return false;
}

/**
 * 列出某物品在全部四殿 20 槽中所有兼适的设施槽位（供更换弹窗展示多槽兼适标签）
 */
export function collectCompatibleSlotsForItem(name, typeText = '', desc = '', manorRole = null) {
  const hits = [];
  for (const [hId, slots] of Object.entries(HALL_FACILITY_SLOTS)) {
    for (const s of slots) {
      if (isItemCompatibleWithSlot(hId, s.id, name, typeText, desc, manorRole)) {
        hits.push({
          hallId: hId,
          slotId: s.id,
          key: `${hId}:${s.id}`,
          label: `${HALL_SHORT_NAMES[hId] || hId}·${s.slotName}`,
        });
      }
    }
  }
  return hits;
}
