/**
 * 8 大类古风灵植 SVG 立绘 + 严格植物本体过滤
 * 绝不因为描述里出现“由某某神木铸就”而把令牌/法宝/矿石/灵石误判为可种植灵植！
 */

// 硬性黑名单（仅检查物品名称）：通货、令牌信物、法宝器物、成丹成药、矿石晶石、功法典籍、妖兽材料等一票否决
const NON_PLANT_NAME_RE = /(灵石|仙石|仙玉|灵玉|贡献|积分|原石|矿石|陨铁|玄铁|寒铁|精铁|秘银|赤铜|精金|庚金|仙金|神金|黑曜|金砂|星辰砂|玉髓$|晶液|晶$|砂$|矿$|铁$|铜$|令牌|圣子令|宗主令|身份令|长老令|手令|腰牌|玉牌|铭牌|号牌|令$|牌$|玉简|玉佩|玉符|符箓|灵符|符$|佩$|阵盘|阵旗|法宝|灵宝|法器|仙器|古宝|飞剑|长剑|灵剑|短剑|剑$|刀$|枪$|戟$|斧$|锤$|盾$|甲$|袍$|衣$|裙$|靴$|冠$|簪$|戒$|镯$|铃$|钟$|塔$|印$|镜$|鼎$|炉$|丹炉|药鼎|丹药|灵丹|仙丹|丹$|丸$|散$|膏$|液$|水$|乳$|露$|酒$|茶壶|功法|秘籍|残卷|心法|剑诀|卷$|书$|谱$|图$|地图|信物|钥匙|兽丹|妖丹|内丹|精血|血$|骨骼|骸骨|骨$|兽皮|皮$|鳞片|鳞粉|鳞$|羽毛|羽$|爪$|牙$|魂珠|残魂|魂$|傀儡|储物袋|储物戒|袋$|囊$|匣$|盒$|瓶$|罐$|钵$|盆$|碗$|罩$|柜$|炉盖|石$|气$)/;

// 严格正向植物本体名称特征（只匹配物品名称本身，绝不扫描描述文本）
const PLANT_NAME_RE = /(草|花|莲|荷|兰|梅|桃|菊|牡丹|昙|葩|芝|菌|菇|茸|耳|参|根|根须|薯|首乌|黄精|茯苓|姜|果|实|枣|梨|莓|籽|种子|幼苗|芽|苗|叶|茶叶|藤|蔓|竹|柳|松|柏|灵植|仙植|灵药|仙药|灵谷|灵稻|灵麦|灵苞|菩提|雪莲|朱果|火莲|青莲|彼岸|还魂|建木|扶桑|灵木|神木|雷击木)/;

export function isPlantableItem(name, itemObj) {
  const n = String(name || '').trim();
  if (!n) return false;
  // 1. 名称命中非植物黑名单 -> 绝对不可种植（一票否决）
  if (NON_PLANT_NAME_RE.test(n)) return false;
  // 2. 明确标注植物类型 -> 允许
  const type = String(itemObj?.类型 || itemObj?.分类 || '');
  if (/(灵植|灵药|草药|种子|灵果|药材)/.test(type)) return true;
  // 3. 名称本身具备植物本体特征 -> 允许
  if (PLANT_NAME_RE.test(n)) return true;
  return false;
}

export function renderHerbSvg(name, note, ready = false) {
  const text = `${name || ''} ${note || ''}`;
  const glow = ready ? '#f9e3ad' : '#95eedd';
  const sec = ready ? '#d8b468' : '#65bcae';

  // 1. 莲花/仙葩系
  if (/莲|荷|花|兰|梅|桃|菊|牡丹|昙|葩/.test(text)) {
    return `<svg width="38" height="38" viewBox="0 0 44 44" fill="none">
      <circle cx="22" cy="22" r="17" fill="${ready ? 'rgba(248,224,160,0.14)' : 'rgba(114,199,184,0.1)'}"/>
      <path d="M22 7 C17 14 17 23 22 29 C27 23 27 14 22 7 Z" fill="rgba(248,228,184,0.24)" stroke="${glow}" stroke-width="1.4"/>
      <path d="M22 29 C13 27 8 20 9 13 C14 15 19 20 22 29 Z" fill="rgba(114,199,184,0.18)" stroke="${sec}" stroke-width="1.3"/>
      <path d="M22 29 C31 27 36 20 35 13 C30 15 25 20 22 29 Z" fill="rgba(114,199,184,0.18)" stroke="${sec}" stroke-width="1.3"/>
      <path d="M12 32 Q22 36 32 32" stroke="${sec}" stroke-width="1.4" stroke-linecap="round"/>
      <circle cx="22" cy="18" r="2.2" fill="${glow}"/></svg>`;
  }
  // 2. 灵参/根茎系
  if (/参|根|薯|首乌|黄精|茯苓|姜/.test(text)) {
    return `<svg width="38" height="38" viewBox="0 0 44 44" fill="none">
      <path d="M22 15 C17 19 17 27 22 33 C27 27 27 19 22 15 Z" fill="rgba(216,184,120,0.22)" stroke="${glow}" stroke-width="1.4"/>
      <path d="M19 27 L13 36 M25 27 L31 36 M22 33 L21 39 M22 15 L22 7 M22 11 L15 7 M22 11 L29 7" stroke="${sec}" stroke-width="1.35" stroke-linecap="round"/>
      <circle cx="15" cy="7" r="2" fill="${glow}"/><circle cx="29" cy="7" r="2" fill="${glow}"/><circle cx="22" cy="6" r="2.2" fill="${glow}"/></svg>`;
  }
  // 3. 灵芝/菌菇系
  if (/芝|菌|菇|茸|耳/.test(text)) {
    return `<svg width="38" height="38" viewBox="0 0 44 44" fill="none">
      <path d="M9 22 C9 12 35 12 35 22 C29 24 15 24 9 22 Z" fill="rgba(142,240,222,0.22)" stroke="${glow}" stroke-width="1.4"/>
      <path d="M14 19 Q22 15 30 19" stroke="${sec}" stroke-width="1.1" stroke-dasharray="2 2"/>
      <path d="M19 23 L17 35 M25 23 L27 35 M14 35 H30" stroke="${sec}" stroke-width="1.4" stroke-linecap="round"/>
      <circle cx="14" cy="11" r="1.4" fill="${glow}"/><circle cx="31" cy="10" r="1.6" fill="${glow}"/></svg>`;
  }
  // 4. 仙果/灵实系
  if (/果|桃|枣|梨|莓|籽|子|核|菩提|朱/.test(text)) {
    return `<svg width="38" height="38" viewBox="0 0 44 44" fill="none">
      <path d="M11 11 Q22 8 33 14" stroke="${sec}" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M22 11 V17" stroke="${sec}" stroke-width="1.3"/>
      <path d="M22 17 C15 17 13 24 16 30 C18 34 22 36 22 36 C22 36 26 34 28 30 C31 24 29 17 22 17 Z" fill="rgba(243,190,120,0.25)" stroke="${glow}" stroke-width="1.5"/>
      <circle cx="19" cy="23" r="1.8" fill="#fff" opacity="0.65"/></svg>`;
  }
  // 5. 寒霜/冰月系
  if (/冰|霜|雪|寒|玄冥|月|银|幽/.test(text)) {
    return `<svg width="38" height="38" viewBox="0 0 44 44" fill="none">
      <polygon points="22,6 26,18 38,22 26,26 22,38 18,26 6,22 18,18" fill="rgba(160,238,255,0.22)" stroke="#a8f0ff" stroke-width="1.3"/>
      <circle cx="22" cy="22" r="4.5" fill="rgba(255,255,255,0.35)" stroke="#d6f8ff" stroke-width="1.2"/></svg>`;
  }
  // 6. 炎火/赤阳系
  if (/火|炎|焰|阳|赤|日|焚|龙血/.test(text)) {
    return `<svg width="38" height="38" viewBox="0 0 44 44" fill="none">
      <path d="M22 6 C29 15 33 21 31 29 C29 35 25 37 22 37 C19 37 15 35 13 29 C11 21 15 15 22 6 Z" fill="rgba(235,120,85,0.26)" stroke="#f6b27e" stroke-width="1.4"/>
      <path d="M22 17 C25 22 26 26 22 32 C18 26 19 22 22 17 Z" fill="rgba(255,232,165,0.42)" stroke="#fde2a3" stroke-width="1.1"/></svg>`;
  }
  // 7. 古木/灵茶/藤蔓系
  if (/茶|叶|木|竹|柳|藤|枝|桑|松|柏/.test(text)) {
    return `<svg width="38" height="38" viewBox="0 0 44 44" fill="none">
      <path d="M14 36 Q20 22 30 10" stroke="${sec}" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M20 26 C12 24 10 18 14 14 C19 15 21 20 20 26 Z" fill="rgba(114,199,184,0.24)" stroke="${glow}" stroke-width="1.3"/>
      <path d="M25 18 C32 18 35 13 33 9 C28 9 25 13 25 18 Z" fill="rgba(216,184,120,0.2)" stroke="${glow}" stroke-width="1.3"/>
      <path d="M23 28 C29 29 33 25 32 21 C27 21 24 24 23 28 Z" fill="rgba(114,199,184,0.2)" stroke="${sec}" stroke-width="1.2"/></svg>`;
  }
  // 8. 默认：流光灵草
  return `<svg width="38" height="38" viewBox="0 0 44 44" fill="none">
    <path d="M22 36 V13" stroke="${sec}" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M22 29 C14 27 10 21 12 16 C17 17 21 22 22 29 Z" fill="rgba(114,199,184,0.2)" stroke="${glow}" stroke-width="1.3"/>
    <path d="M22 24 C30 22 34 16 32 11 C27 12 23 17 22 24 Z" fill="rgba(216,184,120,0.2)" stroke="${glow}" stroke-width="1.3"/>
    <path d="M16 36 Q22 33 28 36" stroke="${sec}" stroke-width="1.3" stroke-linecap="round"/>
    <circle cx="22" cy="10" r="2.4" fill="${glow}"/></svg>`;
}
