/**
 * 玄天仙庄核心数据表（严格对齐《道渊》v5.6 世界观）
 * - 灵石四品体系：下品 / 中品 / 上品 / 极品灵石（相邻 1:100）
 * - 四大殿宇专属古风晋升名（Lv.1~Lv.5 各具特色，升阶收益丰厚）
 * - 殿内设施 1~9 阶定位为精细辅助增幅，与整体殿宇大升阶拉开层次
 * - 炼丹 / 炼器品阶序列：对齐《道渊》原卡 ZOD 规则（未入门 → 一阶 ~ 十二阶，熟练度满 100 升阶并清零）
 */

export const TIER_LABELS = ['', '一阶', '二阶', '三阶', '四阶', '五阶', '六阶', '七阶', '八阶', '九阶'];

export const CRAFT_SKILL_LADDER = [
  '未入门',
  '一阶',
  '二阶',
  '三阶',
  '四阶',
  '五阶',
  '六阶',
  '七阶',
  '八阶',
  '九阶',
  '十阶',
  '十一阶',
  '十二阶',
];

export const PLOT_NAMES = ['甲号', '乙号', '丙号', '丁号', '戊号', '己号', '庚号', '辛号', '壬号'];

// 公开价格表及新预存单统一使用整数下品，旧接口单独保留中品单位。
export const ACQUIRED_MANOR_OPEN_COST_LOW = 5000;
export const ACQUIRED_MANOR_OPEN_COST_MID = ACQUIRED_MANOR_OPEN_COST_LOW / 100;
export const ACQUIRED_COST_MULTIPLIER = 1.25; // 后天洞府建设/开垦/提纯/催熟灵石消耗倍率
export const INNATE_FORTUNE_BONUS = { fieldGrowthPct: 15, alchemySuccess: 5, forgeSuccess: 5 };
export const PLOT_UNLOCK_COSTS = [0, 80, 300, 1000, 4000, 15000, 60000, 250000, 1000000];

// 单块灵田灵力/肥力提纯（收益大幅强化，升至「仙」品立竿见影！）
export const PLOT_SPIRIT_LEVELS = [
  { lv: 1, name: '低', color: '#9ab0ad', growth: 1.0, mutateBonus: 0, yieldBonus: 0, cost: 0 },
  { lv: 2, name: '中', color: '#7de0ce', growth: 1.5, mutateBonus: 8, yieldBonus: 10, cost: 300 },
  { lv: 3, name: '高', color: '#8ac6f8', growth: 2.2, mutateBonus: 18, yieldBonus: 25, cost: 3000 },
  { lv: 4, name: '极', color: '#f3d284', growth: 3.2, mutateBonus: 32, yieldBonus: 45, cost: 30000 },
  { lv: 5, name: '仙', color: '#e8a8ff', growth: 4.5, mutateBonus: 50, yieldBonus: 80, cost: 300000 },
];

// 四大整体殿宇专属古风名称与丰厚升阶收益（Lv.1~Lv.5）
export const HALL_BUILDING_TIERS = {
  field: [
    { lv: 1, name: '竹篱药畦', cost: 0, bonusText: '初辟荒畦，引山泉滋养凡草灵苗' },
    { lv: 2, name: '青芜药庐', cost: 800, bonusText: '灵田生长 +35% · 变异率 +6% · 额外丰收 +10%' },
    { lv: 3, name: '翠微聚灵阁', cost: 8000, bonusText: '灵田生长 +80% · 变异率 +15% · 丰收 +22% · 催熟省石 15%' },
    { lv: 4, name: '琼华百草殿', cost: 80000, bonusText: '灵田生长 +150% · 变异率 +28% · 丰收 +40% · 催熟省石 30%' },
    { lv: 5, name: '建木造化仙圃', cost: 500000, bonusText: '灵田生长 +260% · 变异率 +45% · 采收保底多产 1 株且 50% 再暴击！' },
  ],
  alchemy: [
    { lv: 1, name: '岩窟丹舍', cost: 0, bonusText: '简陋丹室，承基础丹火与药鼎运转' },
    { lv: 2, name: '青石丹庐', cost: 800, bonusText: '成丹成功率 +8% · 丹纹极品率 +10% · 炉温渐稳' },
    { lv: 3, name: '紫烟丹鼎阁', cost: 8000, bonusText: '成丹成功率 +16% · 极品率 +22% · 15% 概率一炉双丹' },
    { lv: 4, name: '九龙离火殿', cost: 80000, bonusText: '成丹成功率 +26% · 极品率 +38% · 30% 一炉双丹 · 炸炉护药' },
    { lv: 5, name: '太清九转丹宫', cost: 500000, bonusText: '成丹成功率 +38% · 极品率 +60% · 50% 一炉双丹，丹香成劫！' },
  ],
  forge: [
    { lv: 1, name: '山崖铁棚', cost: 0, bonusText: '倚崖搭棚，仅能锻打寻常法器器胚' },
    { lv: 2, name: '玄石锻坊', cost: 800, bonusText: '成器成功率 +8% · 每轮器灵温养修复 +2%' },
    { lv: 3, name: '引雷铸剑阁', cost: 8000, bonusText: '成器成功率 +16% · 每轮温养 +5% · 失败 20% 护住主材' },
    { lv: 4, name: '万钧神锻殿', cost: 80000, bonusText: '成器成功率 +26% · 每轮温养 +9% · 失败 40% 护主材' },
    { lv: 5, name: '天工紫霄器宫', cost: 500000, bonusText: '成器成功率 +38% · 每轮温养 +15% · 锻造灵宝自带神韵！' },
  ],
  pets: [
    { lv: 1, name: '竹溪兽栏', cost: 0, bonusText: '竹栅清溪，可容灵宠栖息随侍' },
    { lv: 2, name: '栖灵小筑', cost: 800, bonusText: '驻守席位 +1 · 协同加速 +25% · 投喂收益 +15%' },
    { lv: 3, name: '灵泉御兽阁', cost: 8000, bonusText: '驻守席位 +1 · 协同加速 +60% · 投喂 +35% · 每轮自养修为' },
    { lv: 4, name: '万灵化形殿', cost: 80000, bonusText: '驻守席位 +2 · 协同加速 +110% · 投喂 +60% · 灵宠修为速增' },
    { lv: 5, name: '太古万兽仙囿', cost: 500000, bonusText: '驻守席位 +3 · 协同加速 +180% · 投喂翻倍，万灵朝宗！' },
  ],
};

export const BUILDING_TIERS = HALL_BUILDING_TIERS.field;

export function getBuildingTierInfo(hallId, lv = 1) {
  const list = HALL_BUILDING_TIERS[hallId] || HALL_BUILDING_TIERS.field;
  const idx = Math.max(0, Math.min(list.length - 1, (Number(lv) || 1) - 1));
  return list[idx];
}

export function getNextBuildingTierInfo(hallId, curLv = 1) {
  const list = HALL_BUILDING_TIERS[hallId] || HALL_BUILDING_TIERS.field;
  return list[Number(curLv) || 1] || null;
}

export const MANOR_RESONANCE = [
  { lv: 1, title: '一阶 · 山野灵庐', desc: '四殿齐达 Lv.1：仙庄初辟，四殿基础运转' },
  { lv: 2, title: '二阶 · 清幽洞府', desc: '四殿齐达 Lv.2：全庄园运转 +25% · 丹器成功率 +6% · 每轮反哺主角灵力 +5、神识 +2' },
  { lv: 3, title: '三阶 · 福地洞天', desc: '四殿齐达 Lv.3：全庄园运转 +60% · 丹器成功率 +12% · 每轮反哺灵力 +10、神识 +4、道心 +1' },
  { lv: 4, title: '四阶 · 玄天仙庄', desc: '四殿齐达 Lv.4：全庄园运转 +110% · 丹器成功率 +20% · 每轮反哺灵力 +18、神识 +6、道心 +1' },
  { lv: 5, title: '五阶 · 太初道域', desc: '四殿齐达 Lv.5：全庄园运转 +180% · 丹器 +30% · 灵植变异 +20% · 每轮反哺灵力 +30、神识 +8、道心 +1！' },
];

export const FACILITY_TIER_COSTS = [0, 0, 100, 500, 2000, 8000, 30000, 150000, 800000, 5000000];

export const HERB_ACCELERATE_COSTS = [0, 20, 80, 500, 2000, 10000, 50000, 300000, 2000000, 10000000];
export const HERB_MAX_STAGES = [0, 3, 4, 5, 6, 7, 8, 9, 10, 12];

export function detectHerbTier(name, desc = '') {
  const n = String(name || '');
  const d = String(desc || '');
  const text = `${n} ${d}`;
  const cnMap = { '九阶': 9, '八阶': 8, '七阶': 7, '六阶': 6, '五阶': 5, '四阶': 4, '三阶': 3, '二阶': 2, '一阶': 1 };
  for (const [k, v] of Object.entries(cnMap)) {
    if (text.includes(k)) return v;
  }
  const numM = text.match(/([1-9])\s*阶/);
  if (numM) return Number(numM[1]);
  if (/云界灵芝|赤阳仙茸|玄冰玉莲|界心莲|混沌道果|超脱不死花|仙药/.test(n)) return 9;
  if (/朱雀果|仙界遗种/.test(n)) return 8;
  if (/九转还魂草|血玉参|珑心兰|朱月莲|龙血提/.test(n)) return 7;
  if (/三元归一果/.test(n)) return 6;
  if (/九天雷击木/.test(n)) return 5;
  if (/虚空花|悟道茶|龙血藤|彼岸花/.test(n)) return 4;
  if (/九曲灵参|造化青莲|七彩月兰|养魂木/.test(n)) return 3;
  if (/天青花|千年紫丹参|血精草|千年/.test(text)) return 2;
  if (/万年|十万年/.test(text)) return 6;
  return 1;
}

export function getHerbAccelerateCost(tier) {
  const t = Math.max(1, Math.min(9, Math.round(Number(tier) || 1)));
  return HERB_ACCELERATE_COSTS[t] || 20;
}

export function getHerbMaxStage(tier) {
  const t = Math.max(1, Math.min(9, Math.round(Number(tier) || 1)));
  return HERB_MAX_STAGES[t] || 5;
}

export const HALL_FACILITY_SLOTS = {
  field: [
    { id: 'soil', slotName: '灵壤槽', defaultName: '普通黑灵土', defaultDesc: '基础耕作灵壤，每升一阶小幅加快灵植生长（+4%/阶）。' },
    { id: 'water', slotName: '灌溉灵泉', defaultName: '山泉引水渠', defaultDesc: '基础引水灌溉设施，每升一阶小幅提升灵植丰收几率（+3%/阶）。' },
    { id: 'array', slotName: '聚灵阵盘', defaultName: '简陋聚灵阵', defaultDesc: '汇聚周遭游离灵气，每升一阶小幅提升珍稀变异率（+2%/阶）。' },
    { id: 'tool', slotName: '农耕灵具', defaultName: '凡铁灵锄', defaultDesc: '松土除杂与采摘工具，每升一阶小幅提升采收额外产出（+2%/阶）。' },
    { id: 'shield', slotName: '护园禁制', defaultName: '竹篱防风阵', defaultDesc: '隔绝外邪虫瘴与灵气外泄，稳固高阶灵植药性（+1%变异/阶）。' },
  ],
  alchemy: [
    { id: 'cauldron', slotName: '主丹炉槽', defaultName: '普通青铜丹炉', defaultDesc: '基础凡俗丹炉，每升一阶小幅稳固炉温并提升成丹率（+1.5%/阶）。' },
    { id: 'fire', slotName: '丹火火源', defaultName: '凡木炭火灶', defaultDesc: '基础控火热源，可替换为地火、妖火或天地异火（+1.5%/阶）。' },
    { id: 'purify', slotName: '提纯器皿', defaultName: '粗瓷滤药钵', defaultDesc: '萃取药液杂质，每升一阶小幅提升丹纹极品率（+2.5%/阶）。' },
    { id: 'condense', slotName: '锁香聚灵器', defaultName: '木制凝香罩', defaultDesc: '凝炼丹香药气不散，每升一阶小幅增幅极品率（+2%/阶）。' },
    { id: 'cabinet', slotName: '存药灵柜', defaultName: '普通松木药柜', defaultDesc: '恒温存放采收灵药，防止高阶主药药力流失（+0.5%成丹/阶）。' },
  ],
  forge: [
    { id: 'anvil', slotName: '锻造砧台', defaultName: '普通玄铁锻台', defaultDesc: '承接捶打锻造的铁砧，每升一阶小幅提升成器率（+1.5%/阶）。' },
    { id: 'flame', slotName: '淬火熔炉', defaultName: '风箱红炭炉', defaultDesc: '熔炼矿石精金的火炉，可替换为地心熔炎或异火熔炉（+1.5%/阶）。' },
    { id: 'hammer', slotName: '锻器神锤', defaultName: '凡铁大锤', defaultDesc: '千锤百炼的锻造工具，每升一阶微幅激发器胚灵性（+1%/阶）。' },
    { id: 'thunder', slotName: '淬灵雷池', defaultName: '冷泉淬火槽', defaultDesc: '用于法宝定型与引雷淬炼，每升一阶微幅增幅成器品质（+0.5%/阶）。' },
    { id: 'nourish', slotName: '器灵温养阵', defaultName: '基础温养石台', defaultDesc: '每轮自动修复器物栏受损法宝损耗度（+1%/阶）。' },
  ],
  pets: [
    { id: 'nest', slotName: '栖灵兽巢', defaultName: '干草木栅栏', defaultDesc: '灵宠休憩栖息之所，升至五阶/九阶额外扩增驻守席位。' },
    { id: 'spring', slotName: '灵宠灵泉', defaultName: '石槽饮水池', defaultDesc: '供灵宠饮用洗练筋骨，每升一阶小幅提升驻守加速（+2%/阶）。' },
    { id: 'bell', slotName: '御兽灵器', defaultName: '普通铜铃铛', defaultDesc: '安抚灵宠心神与传达神念，小幅增幅投喂亲密收益。' },
    { id: 'array', slotName: '血脉育兽阵', defaultName: '简易聚气圈', defaultDesc: '温养灵宠妖丹与血脉，每轮微幅滋养驻守灵宠灵力。' },
    { id: 'bowl', slotName: '灵食喂养皿', defaultName: '粗陶食盆', defaultDesc: '盛放灵果灵药喂养灵宠，每升一阶小幅放大投喂收益（+5%/阶）。' },
  ],
};

export const BREAKTHROUGH_RECIPES = [
  {
    id: 'zhuji',
    tier: 1,
    name: '筑基丹',
    realm: '炼气 → 筑基',
    mainMats: ['蒲灵果', '玉髓芝'],
    auxMats: ['百年黄精', '凝露草', '地心火莲'],
    source: '幽林血沼（沉骨泥潭）',
    note: '宗门晋升外门门槛；主药血气重，服食破境需稳固神智。',
  },
  {
    id: 'ningjin',
    tier: 2,
    name: '凝金丹',
    realm: '筑基 → 金丹',
    mainMats: ['金灵玉髓'],
    auxMats: ['天青花', '千年紫丹参', '血精草'],
    source: '庚金剑冢（剑意绝峰深处）',
    note: '别名结金丹；炼化金灵玉髓需承受剑意穿心剧痛。',
  },
  {
    id: 'huaying',
    tier: 3,
    name: '化婴丹',
    realm: '金丹 → 元婴',
    mainMats: ['九曲灵参', '造化青莲莲子'],
    auxMats: ['养魂木屑', '万年灵乳', '七彩月兰'],
    source: '琉璃净月宫（净月瑶池）',
    note: '突破元婴必备，且破境时须同时渡过心魔劫。',
  },
  {
    id: 'shenyou',
    tier: 4,
    name: '相生神游丹',
    realm: '元婴 → 化神',
    mainMats: ['五行灵髓', '虚空花'],
    auxMats: ['悟道茶叶', '龙血藤', '彼岸花'],
    source: '五行碎层（空间风暴区）',
    note: '虚空花无形无相，离体三息需以极品灵玉封存。',
  },
  {
    id: 'poyuan',
    tier: 5,
    name: '虚合破元丹',
    realm: '化神 → 炼虚',
    mainMats: ['空灵晶液'],
    auxMats: ['星辰砂', '九天雷击木', '无根神水'],
    source: '无垠沙海镜像（世界树之影）',
    note: '圣女/核心传承专属；自炼虚起突破须额外领悟天地法则。',
  },
  {
    id: 'heti',
    tier: 6,
    name: '天罡合体丹',
    realm: '炼虚 → 合体',
    mainMats: ['三元归一果'],
    auxMats: ['阳噬金', '万年玉髓'],
    source: '陨圣乱墟（仙孽骨岭）',
    note: '宗门战略储备级丹药，长老会方可动用。',
  },
  {
    id: 'xuling',
    tier: 7,
    name: '虚灵丹',
    realm: '合体 → 大乘',
    mainMats: ['九转还魂草根须'],
    auxMats: ['血玉参', '珑心兰', '朱月莲', '龙血提'],
    source: '黄泉冥河引（阎罗奈何石下）',
    note: '镇宗底蕴级；采药仅可取还魂草根须，本体不可轻触。',
  },
  {
    id: 'dujie',
    tier: 8,
    name: '渡劫仙丹',
    realm: '大乘圆满 → 渡劫飞升',
    mainMats: ['玄黄之气'],
    auxMats: ['朱雀果', '玄武鳞粉'],
    source: '天渊起源地（道初之眼最底）',
    note: '成丹必引丹劫；服食后方可引动九重飞升天劫（雷/心魔/法则劫）。',
  },
];

export const GIFT_TEMPLATES = {
  friendly: [
    '我含笑取出亲手在玄天仙庄温养多日的「{item}」×{qty}，轻轻递到{target}手中：“此物灵韵纯正，正合你此刻修行所用，莫要推辞。”',
    '我将装有「{item}」×{qty}的玉匣推至{target}面前，温声道：“近来仙庄灵脉日盛，得此佳品第一时间便想到留给你。”',
    '我拂袖取出一份氤氲着清香的「{item}」×{qty}交予{target}：“一点心意，愿助你早日精进道途，平安顺遂。”',
    '我目光柔和地看向{target}，将「{item}」×{qty}放入其掌心：“收好吧，日后若还缺什么灵物，尽管与我直言。”',
    '我取出珍藏的「{item}」×{qty}赠与{target}，浅笑道：“好物当配佳人，此物留在你身旁方不负其灵性。”',
  ],
  neutral: [
    '我神色平静，从储物袋中取出「{item}」×{qty}置于案上，推向{target}：“此物权作结个善缘，道友请收下。”',
    '我拱手一礼，将「{item}」×{qty}递给{target}：“玄天界行走不易，这份灵物聊表薄意，望日后互通有无。”',
    '我取出「{item}」×{qty}交予{target}，语气不卑不亢：“恰逢仙庄略有盈余，赠予道友，顺祝道途坦荡。”',
    '我手指轻叩玉匣，将内中「{item}」×{qty}送至{target}身前：“一点微末灵物，不成敬意，还请笑纳。”',
    '我将「{item}」×{qty}递出，淡然道：“此物于我暂且无用，倒正契合{target}，不如赠予你。”',
  ],
  evil: [
    '我冷笑一声，随手将「{item}」×{qty}抛到{target}脚边：“赏你的。拿了东西便少在我面前碍眼，免得脏了我的道心。”',
    '我眸光微寒，将「{item}」×{qty}凌空掷向{target}：“区区薄礼权作打发，若识趣便早些滚远些。”',
    '我唇角勾起一丝讥诮，把「{item}」×{qty}按在{target}胸前：“别说我欺负弱者，这东西给你补补底气，省得下次输得太难看。”',
    '我眼神冷淡地睨着{target}，将「{item}」×{qty}丢在石案上：“拿着这笔买命钱赶紧走，莫要再让我看见你。”',
    '我轻拂衣袖，将「{item}」×{qty}送至{target}面前，声音透着寒意：“收好这份大礼——记住了，欠我的因果可没这么容易了结。”',
  ],
};

export function detectLoreTreasureBoost(loreText = '') {
  const s = String(loreText || '');
  if (!s) return 0;
  if (/(?:玄天界顶级异宝|上古至宝|先天至宝|仙界至宝|仙界重宝|仙界遗宝|通天至宝|镇界神物|顶级异宝|辅助类至宝|上古异宝[^。；]*至宝)/.test(s)) {
    return 7;
  }
  return 0;
}

/**
 * 严格对齐《道渊》v5.6 词条 15 / 239 / 307 / 308 统一百艺器物品阶（1～9阶）
 * - 支持传入世界书设定文本 loreText：通用识别受界域压制的顶级异宝/仙界残宝，保底赋予 7 阶百艺待遇
 */
export function detectItemTier(name, obj, loreText = '') {
  const text = `${name || ''} ${obj?.等级 || ''} ${obj?.品阶 || ''} ${obj?.类型 || ''} ${obj?.描述 || ''}`;
  const head = `${name || ''} ${obj?.等级 || ''} ${obj?.品阶 || ''} ${obj?.类型 || ''}`;
  const loreBoost = detectLoreTreasureBoost(loreText);
  const cnMap = { '九阶': 9, '八阶': 8, '七阶': 7, '六阶': 6, '五阶': 5, '四阶': 4, '三阶': 3, '二阶': 2, '一阶': 1 };
  let explicit = 0;
  for (const [k, v] of Object.entries(cnMap)) {
    if (head.includes(k)) {
      explicit = v;
      break;
    }
  }
  if (!explicit) {
    const numM = head.match(/([1-9])\s*阶/) || text.match(/([1-9])\s*阶/);
    if (numM) explicit = Number(numM[1]);
    else {
      for (const [k, v] of Object.entries(cnMap)) {
        if (text.includes(k)) {
          explicit = v;
          break;
        }
      }
    }
  }
  if (explicit) return Math.max(explicit, loreBoost);

  let inferred = 1;
  if (/真仙器|仙界仙器|帝兵/.test(text)) inferred = 9;
  else if (/仙器/.test(text) && !/伪仙器|仙器胚/.test(text)) inferred = 8;
  else if (/伪仙器|仙器胚/.test(text)) inferred = 7;
  else if (/极品先天灵宝/.test(text)) inferred = 7;
  else if (/先天灵宝/.test(text)) inferred = 6;
  else if (/正品通天灵宝|(?:上品|极品)通天灵宝/.test(text)) inferred = 6;
  else if (/仿制(?:通天)?灵宝|(?:下品|中品)通天灵宝/.test(text)) inferred = 5;
  else if (/通天灵宝/.test(text)) inferred = 6;
  else if (/古宝|极品法宝|本命法宝/.test(text)) inferred = 4;
  else if (/法宝/.test(text)) inferred = 3;
  else if (/(?:顶阶|上品|极品)法器/.test(text)) inferred = 2;
  return Math.max(inferred, loreBoost);
}

const SLOT_ID_ALIASES = {
  furnace: 'flame',
  purifier: 'purify',
  seal: 'condense',
  pool: 'thunder',
  nurture: 'nourish',
  charm: 'bell',
  formation: 'array',
};

function fmtNum(n) {
  return Number(n.toFixed(2)).toString();
}

/**
 * 纯计算：严格对齐 manorState.js computeManorBonuses 各设施槽位实效加成与差值对比
 * 供仙庄「殿宇与器物」与「更换器物」弹窗展示，彻底替代照抄 MVU 原物描述
 */
export function describeFacilitySlotEffect(hallId, rawSlotId, tier, currentEffectiveTier = null) {
  const slotId = SLOT_ID_ALIASES[rawSlotId] || rawSlotId;
  const t = Math.max(1, Math.min(9, Math.round(Number(tier) || 1)));
  const cur = currentEffectiveTier != null ? Math.max(1, Math.min(9, Math.round(Number(currentEffectiveTier) || 1))) : null;
  const key = `${hallId}:${slotId}`;

  const specs = {
    'field:soil': { label: '灵植生长速度', perTier: 4, unit: '%', extra: '' },
    'field:water': { label: '灵植丰收几率', perTier: 3, unit: '%', extra: '' },
    'field:array': { label: '灵植珍稀变异率', perTier: 2, unit: '%', extra: '' },
    'field:tool': { label: '采收额外产出率', perTier: 2, unit: '%', extra: '' },
    'field:shield': { label: '护园稳固变异率', perTier: 1, unit: '%', extra: t >= 5 ? '（满五阶可助破境阵基）' : '' },
    'alchemy:cauldron': { label: '开炉成丹率', perTier: 1.5, unit: '%', extra: '' },
    'alchemy:fire': { label: '地火成丹率', perTier: 1.5, unit: '%', extra: '' },
    'alchemy:purify': { label: '极品丹纹率', perTier: 2.5, unit: '%', extra: '' },
    'alchemy:condense': { label: '锁香极品率', perTier: 2, unit: '%', extra: '' },
    'alchemy:cabinet': { label: '存药成丹率', perTier: 0.5, unit: '%', extra: '' },
    'forge:anvil': { label: '开炉成器率', perTier: 1.5, unit: '%', extra: '' },
    'forge:flame': { label: '熔炉成器率', perTier: 1.5, unit: '%', extra: '' },
    'forge:hammer': { label: '锻锤成器率', perTier: 1, unit: '%', extra: '' },
    'forge:thunder': { label: '淬灵成器率', perTier: 0.5, unit: '%', extra: '' },
    'forge:nourish': { label: '每轮自动修复器物损耗', perTier: 1, unit: ' 点', extra: '' },
    'pets:nest': {
      label: '驻守灵宠席位',
      custom: (lv) => (lv >= 9 ? '额外 +2 席' : lv >= 5 ? '额外 +1 席' : '基础席位（五阶起扩席）'),
      perTier: 0,
      unit: ' 席',
      slotsOf: (lv) => (lv >= 9 ? 2 : lv >= 5 ? 1 : 0),
    },
    'pets:spring': { label: '灵宠协同加速', perTier: 2, unit: '%/宠', extra: '' },
    'pets:bell': { label: '御兽安抚亲密增益', perTier: 2, unit: '%', extra: '' },
    'pets:array': { label: '血脉灵力温养', perTier: 2, unit: '%', extra: '' },
    'pets:bowl': { label: '灵宠投喂吸收效率', perTier: 5, unit: '%', extra: '' },
  };

  const s = specs[key] || { label: '殿内百艺增幅', perTier: 1, unit: '%', extra: '' };
  if (s.custom) {
    const valText = s.custom(t);
    let deltaText = '';
    if (cur != null && s.slotsOf) {
      const diff = s.slotsOf(t) - s.slotsOf(cur);
      deltaText = diff === 0 ? '与当前持平' : diff > 0 ? `较当前槽位 +${diff} 席` : `较当前槽位 ${diff} 席`;
    }
    return {
      label: s.label,
      valueText: valText,
      deltaText,
      summary: `${s.label} ${valText}${deltaText ? `（${deltaText}）` : ''}`,
    };
  }

  const val = t * s.perTier;
  const valText = `+${fmtNum(val)}${s.unit}`;
  let deltaText = '';
  if (cur != null) {
    const diff = Number(((t - cur) * s.perTier).toFixed(2));
    if (diff === 0) deltaText = '与当前持平';
    else deltaText = diff > 0 ? `较当前槽位 +${fmtNum(diff)}${s.unit}` : `较当前槽位 ${fmtNum(diff)}${s.unit}`;
  }
  const summary = `${s.label} ${valText}${deltaText ? `（${deltaText}）` : ''}${s.extra || ''}`;
  return { label: s.label, valueText: valText, deltaText, summary };
}

export function formatTierLabel(tier) {
  const t = Math.max(1, Math.min(9, Math.round(Number(tier) || 1)));
  return TIER_LABELS[t] || '一阶';
}

/**
 * 获取当前炼丹/炼器阶级在《道渊》序列中的下标及下一阶名称
 */
export function resolveNextCraftTier(currentTierStr = '未入门') {
  const clean = String(currentTierStr || '未入门').trim();
  const idx = CRAFT_SKILL_LADDER.findIndex(t => clean.includes(t));
  const curIdx = idx >= 0 ? idx : 0;
  const curLabel = CRAFT_SKILL_LADDER[curIdx];
  const nextLabel = CRAFT_SKILL_LADDER[Math.min(CRAFT_SKILL_LADDER.length - 1, curIdx + 1)];
  return {
    curIdx,
    curLabel,
    nextLabel,
    canAdvance: curIdx < CRAFT_SKILL_LADDER.length - 1,
  };
}

/**
 * 对齐《道渊》原卡 ZOD 规则推进炼丹/炼器熟练度：
 * 当 熟练度 >= 100 时，直接晋升 阶级（未入门 → 一阶 → 二阶…）并将 熟练度 清零。
 */
export function advanceCraftSkillObject(skillObj, addProf = 0, addCount = 0) {
  if (!skillObj || typeof skillObj !== 'object') return { promoted: false };
  const curCount = Math.max(0, Math.round(Number(skillObj.次数 || 0) || 0));
  let curProf = Math.max(0, Number(skillObj.熟练度 || 0) || 0);
  let curTier = String(skillObj.阶级 || '未入门').trim() || '未入门';

  skillObj.次数 = curCount + Math.max(0, Math.round(addCount));
  curProf += Math.max(0, Math.round(addProf));

  let promoted = false;
  let fromTier = curTier;
  while (curProf >= 100) {
    const info = resolveNextCraftTier(curTier);
    if (!info.canAdvance) {
      curProf = 100;
      break;
    }
    curTier = info.nextLabel;
    curProf = 0; // 严格对齐《道渊》原卡规则：满 100 升阶并清 0
    promoted = true;
  }

  skillObj.阶级 = curTier;
  skillObj.熟练度 = Math.max(0, Math.min(100, curProf));
  return {
    promoted,
    fromTier,
    toTier: curTier,
    proficiency: skillObj.熟练度,
    count: skillObj.次数,
  };
}
