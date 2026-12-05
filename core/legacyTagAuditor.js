/**
 * 玄天仙庄 v1.4.1 旧档存量「静默无痕补标」审计引擎
 * - 1A 彻底隐形：独立于 pendingOps，不触发前端横幅/Toast，绝不触碰玩家输入框，严禁泄露至正文剧情
 * - 2A 双轮容错：第 0 轮沿用本地词根预览，后台每轮最多静默核验 12 件旧物；
 *   普通兵器/防具/令牌/成丹等首轮未标即锁定归档，疑似灵植/设施/百艺功法若首轮漏标则给予最后 1 次补检，满 2 轮永久归档防死循环
 * - 收尾无损护航：自动防止模型覆盖截短原有古风描述或误碰数量/损耗度/熟练度字段
 */

import { parseItemTag, stripItemTag } from './itemTagParser.js';
import { stripGongfaTag } from './gongfaEngine.js';

export const LEGACY_AUDIT_BATCH_SIZE = 12;
export const LEGACY_AUDIT_MAX_ATTEMPTS = 2;
const MAX_AUDIT_RECORDS = 300;

const GONGFA_TAG_RE = /【\s*功法\s*[:：]\s*(灵植|炼丹|炼器|御兽|洞天)\s*】/;
const CURRENCY_NAME_RE = /^(下品|中品|上品|极品|次品)?(灵石|仙石|仙玉|灵玉|贡献点?|宗门贡献|积分)$/;

// 明显不属于仙庄灵植/设施的常规物品：首轮 AI 未打标即直接锁定归档，不再消耗第 2 轮
const OBVIOUS_NON_MANOR_ITEM_RE =
  /(令牌|圣子令|宗主令|长老令|身份令|腰牌|玉牌|铭牌|号牌|身份牌|信物|钥匙|地图|储物袋|储物戒|功法|秘籍|心法|残卷|剑诀|丹$|丸$|散$|膏$|飞剑|长剑|灵剑|短剑|剑$|(?<!刻)刀$|枪$|戟$|斧$|弓$|盾$|甲$|袍$|衣$|裙$|靴$|鞋$|帝兵)/;

// 明显属于纯战斗/身法/防御类功法：若不含任何百艺字眼且首轮 AI 未打标，直接锁定归档
const OBVIOUS_COMBAT_GONGFA_RE = /(剑诀|剑法|剑经|刀法|刀诀|枪法|拳法|掌法|指法|腿法|步法|身法|遁术|遁法|雷法|杀伐|战诀|护体|金身|体术)/;
const CRAFT_GONGFA_HINT_RE = /(灵植|种田|药|草|农|炼丹|丹|炼器|锻|铸|御兽|驭兽|驯兽|兽|洞天|福地|仙庄|灵脉)/;

function makeAuditKey(scope, name) {
  return `${scope}:${name}`;
}

function truncateDesc(text, maxLen = 48) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '无描述';
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}

function isObviousNonManorEntry(entry) {
  if (entry.scope === 'gongfa') {
    const combined = `${entry.name} ${entry.typeText} ${entry.desc}`;
    return OBVIOUS_COMBAT_GONGFA_RE.test(combined) && !CRAFT_GONGFA_HINT_RE.test(combined);
  }
  return OBVIOUS_NON_MANOR_ITEM_RE.test(entry.name);
}

/**
 * 扫描当前 MVU stat_data 中尚未打标且未完成归档的旧档存量条目，按每轮最多 12 件切片
 */
export function collectPendingLegacyAuditBatch(statData, legacyTagAudit = {}, maxBatch = LEGACY_AUDIT_BATCH_SIZE, pendingOps = []) {
  const hero = statData?.主角;
  if (!hero || typeof hero !== 'object') {
    return { batch: [], totalRemaining: 0 };
  }

  const auditMap = legacyTagAudit && typeof legacyTagAudit === 'object' ? legacyTagAudit : {};
  const candidates = [];
  // 在途原物交割前暂缓补标。撤单后恢复原补检进度，不耗掉两轮额度。
  const reserved = new Set();
  for (const {payload} of pendingOps || []) {
    for (const item of payload?.items || []) {
      reserved.add(makeAuditKey(item.source === 'gear' ? 'artifact' : 'bag', item.name));
    }
    if (payload?.reserve) reserved.add(makeAuditKey('bag', payload.reserve));
  }

  const shouldAudit = (key, entry) => {
    if (reserved.has(key)) return {needed:false};
    const rec = auditMap[key];
    if (!rec) return { needed: true, attempt: 0 };
    if (rec.done) return { needed: false, attempt: rec.attempts || 1 };
    const attempts = Math.max(0, Number(rec.attempts) || 0);
    if (attempts >= LEGACY_AUDIT_MAX_ATTEMPTS) return { needed: false, attempt: attempts };
    if (attempts >= 1 && isObviousNonManorEntry(entry)) {
      return { needed: false, attempt: attempts };
    }
    return { needed: true, attempt: attempts };
  };

  // 1. 主角.储物袋
  if (hero.储物袋 && typeof hero.储物袋 === 'object') {
    for (const [name, obj] of Object.entries(hero.储物袋)) {
      if (!name || !obj || typeof obj !== 'object') continue;
      if (Number(obj.数量 || 0) <= 0) continue;
      if (CURRENCY_NAME_RE.test(name.trim())) continue;
      const desc = String(obj.描述 || '');
      if (parseItemTag(desc)) continue; // 已有合法灵植/设施微标签

      const key = makeAuditKey('bag', name);
      const entry = {
        key,
        scope: 'bag',
        path: `/主角/储物袋/${name}/描述`,
        name,
        typeText: String(obj.类型 || obj.分类 || ''),
        desc,
      };
      const chk = shouldAudit(key, entry);
      if (chk.needed) {
        candidates.push({ ...entry, attempt: chk.attempt });
      }
    }
  }

  // 2. 主角.器物
  if (hero.器物 && typeof hero.器物 === 'object') {
    for (const [name, obj] of Object.entries(hero.器物)) {
      if (!name || !obj || typeof obj !== 'object') continue;
      if (String(obj.状态 || '') === '已损毁') continue;
      const desc = String(obj.描述 || '');
      if (parseItemTag(desc)) continue;

      const key = makeAuditKey('artifact', name);
      const entry = {
        key,
        scope: 'artifact',
        path: `/主角/器物/${name}/描述`,
        name,
        typeText: `${obj.等级 || ''}${obj.类型 ? `/${obj.类型}` : ''}`,
        desc,
      };
      const chk = shouldAudit(key, entry);
      if (chk.needed) {
        candidates.push({ ...entry, attempt: chk.attempt });
      }
    }
  }

  // 3. 主角.功法
  if (hero.功法 && typeof hero.功法 === 'object') {
    for (const [name, obj] of Object.entries(hero.功法)) {
      if (!name || !obj || typeof obj !== 'object') continue;
      const desc = String(obj.描述 || '');
      if (GONGFA_TAG_RE.test(desc)) continue;

      const key = makeAuditKey('gongfa', name);
      const entry = {
        key,
        scope: 'gongfa',
        path: `/主角/功法/${name}/描述`,
        name,
        typeText: String(obj.类型 || ''),
        desc,
      };
      const chk = shouldAudit(key, entry);
      if (chk.needed) {
        candidates.push({ ...entry, attempt: chk.attempt });
      }
    }
  }

  // 首检（attempt=0）优先于二检复核，再按 储物袋 -> 器物 -> 功法 排序
  const scopeOrder = { bag: 0, artifact: 1, gongfa: 2 };
  candidates.sort((a, b) => a.attempt - b.attempt || scopeOrder[a.scope] - scopeOrder[b.scope]);

  return {
    batch: candidates.slice(0, Math.max(1, maxBatch)),
    totalRemaining: candidates.length,
  };
}

/**
 * 构建后台 depth:1 静默补标指令（严格隔离正文，仅允许在 UpdateVariable 追加描述末尾标签）
 */
export function buildSilentLegacyTagPrompt(batch) {
  if (!Array.isArray(batch) || batch.length === 0) return '';

  const lines = batch.map((item, idx) => {
    const typePart = item.typeText ? `（${item.typeText}）` : '';
    return `${idx + 1}. \`${item.path}\` | ${item.name}${typePart}：${truncateDesc(item.desc, 48)}`;
  });

  return [
    '[系统静默维护·旧档存量微标签补齐（严禁泄露至正文）]',
    '一、绝对正文隔离：本区块仅为后台变量元数据补齐，【严禁】在正文剧情、旁白、人物对话或心理描写中提及清点储物袋、整理器物、鉴定分类、打标或仙庄检测，请 100% 专注演绎玩家本轮输入剧情。',
    '二、静默 MVU 补标规则：仅在回复末尾 `<UpdateVariable>` 中逐项核对下列旧档条目；凡确属「可栽种灵植」「仙庄殿堂设施」或「修仙百艺专精功法」者，仅更新其 `/描述` 子路径，在【保留原描述全文不变】的基础上于末尾追加唯一对应标签（`【灵植:仙莲|灵参|灵芝|灵果|寒霜|赤炎|灵茶|灵草】`、`【设施:灵壤|灵泉|聚灵阵|农具|护园阵|丹炉|丹火|提纯器|锁香器|药柜|锻台|熔炉|锻锤|淬炼池|温养阵|兽巢|兽泉|御兽器|育兽阵|食盆】`、`【功法:灵植|炼丹|炼器|御兽|洞天】`）。',
    '三、防损约束：普通兵器、防具、令牌、成丹、矿石、普通战斗/身法/防御功法一律原样跳过不修改；严禁对整个物品/器物/功法对象执行 replace，严禁篡改数量、损耗度或熟练度。',
    '待核验清单：',
    ...lines,
  ].join('\n');
}

function extractTargetObject(statData, item) {
  const hero = statData?.主角;
  if (!hero || typeof hero !== 'object') return null;
  if (item.scope === 'bag') return hero.储物袋?.[item.name] || null;
  if (item.scope === 'artifact') return hero.器物?.[item.name] || null;
  if (item.scope === 'gongfa') return hero.功法?.[item.name] || null;
  return null;
}

function extractValidTagText(scope, desc) {
  const text = String(desc || '');
  if (scope === 'gongfa') {
    const m = text.match(GONGFA_TAG_RE);
    return m ? m[0] : '';
  }
  const parsed = parseItemTag(text);
  return parsed?.rawTag || '';
}

function stripAnyTag(scope, desc) {
  return scope === 'gongfa' ? stripGongfaTag(desc) : stripItemTag(desc);
}

/**
 * 回合收尾核账：无损修复模型打标时可能误截断的原描述或误碰的数值字段，并更新核验归档记录
 */
export function reconcileLegacyAuditAfterTurn({
  sentBatch = [],
  baselineStat = {},
  curStat = {},
  legacyTagAudit = {},
  ledger = null,
}) {
  const nextAudit = { ...(legacyTagAudit && typeof legacyTagAudit === 'object' ? legacyTagAudit : {}) };
  if (!Array.isArray(sentBatch) || sentBatch.length === 0) {
    return { nextAudit, taggedCount: 0, repairedDescCount: 0 };
  }

  let taggedCount = 0;
  let repairedDescCount = 0;
  const bagTouched = new Set([
    ...Object.keys(ledger?.bagConsumed || {}),
    ...Object.keys(ledger?.bagProduced || {}),
  ]);

  for (const item of sentBatch) {
    const baseObj = extractTargetObject(baselineStat, item);
    const curObj = extractTargetObject(curStat, item);
    const prevRec = nextAudit[item.key] || { attempts: 0, done: false, tagged: false };
    const nextAttempts = (Number(prevRec.attempts) || 0) + 1;

    // 若物品在剧情中被消耗/移除，直接归档不留僵尸等待
    if (!curObj || typeof curObj !== 'object') {
      nextAudit[item.key] = { attempts: nextAttempts, done: true, tagged: false };
      continue;
    }

    const baseDesc = String(baseObj?.描述 || item.desc || '');
    const curDesc = String(curObj.描述 || '');
    const newTag = extractValidTagText(item.scope, curDesc);

    if (newTag) {
      taggedCount++;
      // 无损护航 1：若模型覆盖原描述导致描述大幅缩短或只剩下标签，自动还原原描述并追加新标签
      const cleanBase = stripAnyTag(item.scope, baseDesc);
      const cleanCur = stripAnyTag(item.scope, curDesc);
      if (cleanBase && (!cleanCur || (cleanBase.length >= 8 && cleanCur.length < Math.floor(cleanBase.length * 0.5)))) {
        curObj.描述 = `${cleanBase} ${newTag}`.trim();
        repairedDescCount++;
      }

      // 无损护航 2：防止模型改描述时顺手把非本轮消耗品的必填数值字段弄丢
      if (item.scope === 'bag' && baseObj && !bagTouched.has(item.name)) {
        if (typeof curObj.数量 !== 'number' || !Number.isFinite(curObj.数量)) {
          curObj.数量 = Number(baseObj.数量 || 1);
        }
      } else if (item.scope === 'artifact' && baseObj) {
        if (typeof curObj.损耗度 !== 'number' || !Number.isFinite(curObj.损耗度)) {
          curObj.损耗度 = Number(baseObj.损耗度 || 0);
        }
        if (!curObj.等级 && baseObj.等级) curObj.等级 = baseObj.等级;
        if (!curObj.类型 && baseObj.类型) curObj.类型 = baseObj.类型;
        if (!curObj.状态 && baseObj.状态) curObj.状态 = baseObj.状态;
      } else if (item.scope === 'gongfa' && baseObj) {
        if (!curObj.类型 && baseObj.类型) curObj.类型 = baseObj.类型;
        if (!curObj.境界 && baseObj.境界) curObj.境界 = baseObj.境界;
        if (typeof curObj.熟练度 !== 'number' || !Number.isFinite(curObj.熟练度)) {
          curObj.熟练度 = Number(baseObj.熟练度 || 0);
        }
      }

      nextAudit[item.key] = { attempts: nextAttempts, done: true, tagged: true };
    } else {
      // 未被打标：命中明显杂物黑名单或已达双轮容错上限，则锁定归档；否则保留 1 次复核机会
      const shouldLock = nextAttempts >= LEGACY_AUDIT_MAX_ATTEMPTS || isObviousNonManorEntry(item);
      nextAudit[item.key] = { attempts: nextAttempts, done: shouldLock, tagged: false };
    }
  }

  // 控制记录规模，保持 localStorage 轻盈
  const keys = Object.keys(nextAudit);
  if (keys.length > MAX_AUDIT_RECORDS) {
    const overflow = keys.length - MAX_AUDIT_RECORDS;
    for (let i = 0; i < overflow; i++) {
      delete nextAudit[keys[i]];
    }
  }

  return { nextAudit, taggedCount, repairedDescCount };
}
