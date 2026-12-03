/**
 * 玄天仙庄核心数据表（严格对齐《道渊》v5.5.7 世界观）
 * - 灵石三品体系：中品 / 上品 / 极品灵石（1:100 换算，无下品灵石）
 * - 设施与器物品阶：一阶 ~ 九阶（支持预置普通设施逐阶升级，也支持替换为玩家储物袋/器物栏中的真实器物，效果严格按原物描述展示）
 * - 炼丹房突破丹方：完整收录《道渊》玄天界一阶至八阶突破丹药精确主/辅药配方
 */

export const TIER_LABELS = ['', '一阶', '二阶', '三阶', '四阶', '五阶', '六阶', '七阶', '八阶', '九阶'];

export const PLOT_NAMES = ['甲号', '乙号', '丙号', '丁号', '戊号', '己号', '庚号', '辛号', '壬号'];

// 灵石统一折算为「中品灵石」单位（1 上品 = 100 中品，1 极品 = 10000 中品）
// 开垦灵田（在原基础上 ×10，更具修仙养成挑战感）
export const PLOT_UNLOCK_COSTS = [0, 0, 200, 600, 1500, 4000, 10000, 25000, 100000];

// 单块灵田灵力/肥力提纯（原基础上 ×10）
export const PLOT_SPIRIT_LEVELS = [
  { lv: 1, name: '低', color: '#9ab0ad', growth: 1, mutateBonus: 0, cost: 0 },
  { lv: 2, name: '中', color: '#7de0ce', growth: 1.25, mutateBonus: 5, cost: 250 },
  { lv: 3, name: '高', color: '#8ac6f8', growth: 1.6, mutateBonus: 12, cost: 1200 },
  { lv: 4, name: '极', color: '#f3d284', growth: 2.0, mutateBonus: 22, cost: 6000 },
  { lv: 5, name: '仙', color: '#e8a8ff', growth: 2.6, mutateBonus: 35, cost: 30000 },
];

// 四大整体建筑升阶（原基础上 ×10，且四阶与五阶再次翻倍！）
export const BUILDING_TIERS = [
  { lv: 1, name: '茅庐', cost: 0, bonusText: '初辟简室，承载基础灵气运转' },
  { lv: 2, name: '雅筑', cost: 800, bonusText: '青瓦飞檐，本殿收益 +15%，设施承载更稳' },
  { lv: 3, name: '灵阁', cost: 4000, bonusText: '重檐聚灵，本殿收益 +35%，灵脉共鸣加深' },
  { lv: 4, name: '玄殿', cost: 40000, bonusText: '琼楼玉宇，本殿收益 +65%，引动周天元气' },
  { lv: 5, name: '太初仙宫', cost: 200000, bonusText: '九霄仙阙，本殿收益 +110%，臻至玄天极境' },
];

export const MANOR_RESONANCE = [
  { lv: 1, title: '一阶 · 初开洞天', desc: '四区齐达 Lv.1：灵田生长基准运转，丹器入门稳固' },
  { lv: 2, title: '二阶 · 灵脉初成', desc: '四区齐达 Lv.2：全庄园收益 +15%，炼丹/炼器成功率额外 +4%' },
  { lv: 3, title: '三阶 · 福地洞天', desc: '四区齐达 Lv.3：全庄园收益 +35%，每轮自动反哺主角灵力与道心' },
  { lv: 4, title: '四阶 · 玄天仙庄', desc: '四区齐达 Lv.4：全庄园收益 +65%，炼丹/炼器成功率额外 +12%' },
  { lv: 5, title: '五阶 · 太初道域', desc: '四区齐达 Lv.5：全庄园收益 +110%，灵植变异率与高阶成丹率大幅跃升' },
];

// 预置小设施从一阶升至九阶的灵石消耗（原基础上 ×10，单位：中品灵石）
export const FACILITY_TIER_COSTS = [0, 0, 150, 450, 1200, 3200, 8000, 20000, 50000, 120000];

// 按草药 1~9 阶区分：灵石催熟 1 轮消耗（单位：中品灵石）与成熟所需总轮数
export const HERB_ACCELERATE_COSTS = [0, 30, 80, 200, 600, 1800, 5000, 15000, 40000, 100000];
export const HERB_MAX_STAGES = [0, 3, 4, 5, 6, 7, 8, 9, 10, 12];

export function detectHerbTier(name, desc = '') {
  const n = String(name || '');
  const d = String(desc || '');
  const text = `${n} ${d}`;
  // 1. 优先识别显式阶位（九阶→一阶）
  const cnMap = { '九阶': 9, '八阶': 8, '七阶': 7, '六阶': 6, '五阶': 5, '四阶': 4, '三阶': 3, '二阶': 2, '一阶': 1 };
  for (const [k, v] of Object.entries(cnMap)) {
    if (text.includes(k)) return v;
  }
  const numM = text.match(/([1-9])\s*阶/);
  if (numM) return Number(numM[1]);
  // 2. 精准匹配《道渊》官方突破丹药主/辅药阶位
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
  return HERB_ACCELERATE_COSTS[t] || 30;
}

export function getHerbMaxStage(tier) {
  const t = Math.max(1, Math.min(9, Math.round(Number(tier) || 1)));
  return HERB_MAX_STAGES[t] || 5;
}

// 四大殿宇各自 5 个可替换设施/器物槽位（预置普通一阶设施，玩家可逐阶升至九阶，也可随时替换为游戏内获得的真实器物）
export const HALL_FACILITY_SLOTS = {
  field: [
    { id: 'soil', slotName: '灵壤槽', defaultName: '普通黑灵土', defaultDesc: '寻常耕作灵壤，随品阶提升可加快灵植生长进度。' },
    { id: 'water', slotName: '灌溉灵泉', defaultName: '山泉引水渠', defaultDesc: '基础引水灌溉设施，随品阶提升增加灵植丰收与额外产出几率。' },
    { id: 'array', slotName: '聚灵阵盘', defaultName: '简陋聚灵阵', defaultDesc: '汇聚周遭游离灵气，随品阶提升提高灵植变异为珍稀灵药的概率。' },
    { id: 'tool', slotName: '农耕灵具', defaultName: '凡铁灵锄', defaultDesc: '松土除杂与采摘工具，随品阶提升减少灵植损耗并提升采收品质。' },
    { id: 'shield', slotName: '护园禁制', defaultName: '竹篱防风阵', defaultDesc: '隔绝外邪虫瘴与灵气外泄，随品阶提升稳固高阶灵植药性。' },
  ],
  alchemy: [
    { id: 'cauldron', slotName: '主丹炉槽', defaultName: '普通青铜丹炉', defaultDesc: '最基础的凡俗丹炉，随品阶提升稳固炉温并提高成丹成功率。' },
    { id: 'fire', slotName: '丹火火源', defaultName: '凡木炭火灶', defaultDesc: '基础控火热源，若替换为地火、妖火或天地异火可大幅提升高阶成丹率。' },
    { id: 'purify', slotName: '提纯器皿', defaultName: '粗瓷滤药钵', defaultDesc: '用于研磨萃取药液杂质，随品阶提升减少废丹损耗并提升丹纹品质。' },
    { id: 'condense', slotName: '锁香聚灵器', defaultName: '木制凝香罩', defaultDesc: '凝炼丹香药气不散，随品阶提升加快炼丹熟练度积累。' },
    { id: 'cabinet', slotName: '存药灵柜', defaultName: '普通松木药柜', defaultDesc: '恒温存放采收灵药，随品阶提升防止高阶主药药力流失。' },
  ],
  forge: [
    { id: 'anvil', slotName: '锻造砧台', defaultName: '普通玄铁锻台', defaultDesc: '承接捶打锻造的铁砧，随品阶提升增强法器坯体稳固度与成功率。' },
    { id: 'flame', slotName: '淬火熔炉', defaultName: '风箱红炭炉', defaultDesc: '熔炼矿石精金的火炉，可替换为地心熔炎或异火熔炉。' },
    { id: 'hammer', slotName: '锻器神锤', defaultName: '凡铁大锤', defaultDesc: '千锤百炼的锻造工具，随品阶提升激发器胚灵性。' },
    { id: 'thunder', slotName: '淬灵雷池', defaultName: '冷泉淬火槽', defaultDesc: '用于法宝定型与引雷淬炼，随品阶提升提升高阶法宝成器品阶。' },
    { id: 'nourish', slotName: '器灵温养阵', defaultName: '基础温养石台', defaultDesc: '每轮自动修复器物栏中受损法宝的损耗度，品阶越高修复越快。' },
  ],
  pets: [
    { id: 'nest', slotName: '栖灵兽巢', defaultName: '干草木栅栏', defaultDesc: '灵宠休憩栖息之所，随品阶提升逐步增加可同时驻守的灵宠席位。' },
    { id: 'spring', slotName: '灵宠灵泉', defaultName: '石槽饮水池', defaultDesc: '供灵宠饮用洗练筋骨，随品阶提升加快驻守灵宠带来的灵田生长加成。' },
    { id: 'bell', slotName: '御兽灵器', defaultName: '普通铜铃铛', defaultDesc: '安抚灵宠心神与传达神念，随品阶提升提升灵宠亲密度获取。' },
    { id: 'array', slotName: '血脉育兽阵', defaultName: '简易聚气圈', defaultDesc: '温养灵宠妖丹与血脉，随品阶提升每轮额外滋养灵宠灵力。' },
    { id: 'bowl', slotName: '灵食喂养皿', defaultName: '粗陶食盆', defaultDesc: '盛放灵果灵药喂养灵宠，随品阶提升放大喂食后的亲密与修为收益。' },
  ],
};

/**
 * 《道渊》v5.5.7 玄天界 一阶至八阶 突破丹药精确配方表
 * 注：世界书仅规定「核心主药」与「常见辅药」名称，未规定份数；突破大境界若无对应突破丹药必遭心魔反噬。
 */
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

// 迎客亭三态情绪快回（每态 5 句）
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

/**
 * 根据名称、等级、描述推断器物/物品的一阶至九阶品阶
 */
export function detectItemTier(name, obj) {
  const text = `${name || ''} ${obj?.等级 || ''} ${obj?.品阶 || ''} ${obj?.描述 || ''}`;
  const cnMap = { '九阶': 9, '八阶': 8, '七阶': 7, '六阶': 6, '五阶': 5, '四阶': 4, '三阶': 3, '二阶': 2, '一阶': 1 };
  for (const [k, v] of Object.entries(cnMap)) {
    if (text.includes(k)) return v;
  }
  const numM = text.match(/([1-9])\s*阶/);
  if (numM) return Number(numM[1]);
  if (/仙器|帝兵/.test(text)) return 9;
  if (/伪仙器|仙器胚/.test(text)) return 8;
  if (/先天灵宝/.test(text)) return 7;
  if (/通天灵宝|仿制灵宝/.test(text)) return 6;
  if (/古宝/.test(text)) return 5;
  if (/极品法宝|本命法宝/.test(text)) return 4;
  if (/法宝/.test(text)) return 3;
  if (/顶阶法器|上品法器/.test(text)) return 2;
  return 1;
}

export function formatTierLabel(tier) {
  const t = Math.max(1, Math.min(9, Math.round(Number(tier) || 1)));
  return TIER_LABELS[t] || '一阶';
}
