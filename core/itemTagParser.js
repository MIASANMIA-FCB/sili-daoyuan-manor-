/**
 * 正文 AI 物品微标签解析器（兼容《道渊》Zod Schema，无损复用合法「描述」字段）
 * - 灵植二合一标签：【灵植:仙莲|灵参|灵芝|灵果|寒霜|赤炎|灵茶|灵草】
 * - 殿堂设施标签：【设施:灵壤|灵泉|聚灵阵|农具|护园阵|丹炉|丹火|提纯器|锁香器|药柜|锻台|熔炉|锻锤|淬炼池|温养阵|兽巢|兽泉|御兽器|育兽阵|食盆】
 */

export const HERB_TAG_TO_KEY = {
  仙莲: 'lotus',
  莲花: 'lotus',
  灵参: 'ginseng',
  根茎: 'ginseng',
  灵芝: 'lingzhi',
  菌菇: 'lingzhi',
  灵果: 'fruit',
  仙果: 'fruit',
  寒霜: 'frost',
  冰霜: 'frost',
  赤炎: 'flame',
  炎火: 'flame',
  灵茶: 'tea',
  灵木: 'tea',
  灵草: 'grass',
};

export const FACILITY_TAG_TO_SLOT = {
  灵壤: 'field:soil',
  灵泉: 'field:water',
  聚灵阵: 'field:array',
  农具: 'field:tool',
  护园阵: 'field:shield',
  丹炉: 'alchemy:cauldron',
  丹火: 'alchemy:fire',
  提纯器: 'alchemy:purify',
  锁香器: 'alchemy:condense',
  药柜: 'alchemy:cabinet',
  锻台: 'forge:anvil',
  熔炉: 'forge:flame',
  锻锤: 'forge:hammer',
  淬炼池: 'forge:thunder',
  温养阵: 'forge:nourish',
  兽巢: 'pets:nest',
  兽泉: 'pets:spring',
  御兽器: 'pets:bell',
  育兽阵: 'pets:array',
  食盆: 'pets:bowl',
};

const TAG_RE = /【\s*(灵植|可种|设施)\s*[:：]?\s*([^】\s]*)\s*】/;

export function parseItemTag(desc) {
  const text = String(desc || '');
  const m = text.match(TAG_RE);
  if (!m) return null;

  const rawType = m[1];
  const sub = (m[2] || '').trim();

  if (rawType === '灵植' || rawType === '可种') {
    const herbKey = HERB_TAG_TO_KEY[sub] || 'grass';
    return {
      kind: 'herb',
      herbKey,
      label: sub ? `灵植·${sub}` : '可种灵植',
      rawTag: m[0],
    };
  }

  if (rawType === '设施') {
    const slotKey = FACILITY_TAG_TO_SLOT[sub] || '';
    if (!slotKey) return null;
    return {
      kind: 'facility',
      slotKey,
      label: `设施·${sub}`,
      rawTag: m[0],
    };
  }
  return null;
}

export function stripItemTag(desc) {
  return String(desc || '').replace(TAG_RE, '').replace(/【\s*功法\s*[:：]\s*[^】\s]*\s*】/g, '').trim();
}
