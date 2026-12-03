/**
 * 全源六层立绘同步引擎（完整兼容《道渊》v5.5.7 本体状态栏 1.9.9 + 道渊工坊 MOD + 天道战斗判定 + 魔眼视界）
 *
 * 为什么之前 MOD 人物（如「白岐」）会空白？
 * - MOD 人物立绘不在 GitHub 原版 images.json 中，而是由《道渊工坊》脚本 `DaoyuanWorkshopAPI.getImages()` 动态提供，
 *   且状态栏自定义/缓存立绘存储在 IndexedDB (`daoyuan_statusbar_custom_portraits` / `daoyuan_statusbar_portraits`) 中。
 * 本模块完整打通全部 6 层数据源，确保原版人物、MOD 人物、灵宠与主角立绘 100% 同步！
 */

import { getHostDocument, getHostWindow, getSTContext, readJson, writeJson } from '../core/stHostAdapter.js';

const CUSTOM_PORTRAIT_KEY = 'daoyuan_manor_custom_portraits_v1';
const IMAGES_CACHE_KEY = 'daoyuan_images_cache_v2';
const PORTRAIT_PREF_KEY = 'daoyuan_portrait_preferences_v2';

const IMAGES_MIRRORS = [
  'https://testingcf.jsdelivr.net/gh/YttriumCarbide/Daoyuan@main/images.json',
  'https://cdn.jsdelivr.net/gh/YttriumCarbide/Daoyuan@main/images.json',
  'https://gcore.jsdelivr.net/gh/YttriumCarbide/Daoyuan@main/images.json',
  'https://raw.githubusercontent.com/YttriumCarbide/Daoyuan/main/images.json',
];

// 内存缓存池
let idbCustomPortraits = {};          // 来自 daoyuan_statusbar_custom_portraits & nyp_daoyuan_custom_portraits_db
let idbStatusBarCatalogChars = null;  // 来自 daoyuan_statusbar_portraits -> catalogs -> last-successful-v1
let workshopEntities = {};            // 来自 DaoyuanWorkshopAPI.getImages()（MOD 人物核心来源！）
let remoteEntities = null;            // 来自远端 images.json / daoyuan_images_cache_v2
let loadingPromise = null;

export function saveCustomPortrait(name, url) {
  if (!name) return;
  const map = readJson(CUSTOM_PORTRAIT_KEY, {});
  const cleaned = String(url || '').trim();
  if (cleaned) map[name] = cleaned;
  else delete map[name];
  writeJson(CUSTOM_PORTRAIT_KEY, map);
}

/**
 * 读取 IndexedDB 工具函数（在宿主窗口同源上下文打开，只读不改）
 */
function readIdbRecord(idbFactory, dbName, storeName, key) {
  return new Promise(resolve => {
    if (!idbFactory || typeof idbFactory.open !== 'function') {
      resolve(null);
      return;
    }
    let settled = false;
    const done = val => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    const timer = setTimeout(() => done(null), 1800);
    try {
      const req = idbFactory.open(dbName);
      req.onerror = () => { clearTimeout(timer); done(null); };
      req.onsuccess = () => {
        const db = req.result;
        try {
          if (!db.objectStoreNames.contains(storeName)) {
            db.close();
            clearTimeout(timer);
            done(null);
            return;
          }
          const tx = db.transaction(storeName, 'readonly');
          const store = tx.objectStore(storeName);
          const getReq = key !== undefined ? store.get(key) : store.getAll();
          const keysReq = key === undefined && typeof store.getAllKeys === 'function' ? store.getAllKeys() : null;
          tx.oncomplete = () => {
            clearTimeout(timer);
            db.close();
            if (key !== undefined) {
              done(getReq.result ?? null);
            } else if (keysReq) {
              const out = {};
              const ks = keysReq.result || [];
              const vs = getReq.result || [];
              for (let i = 0; i < ks.length; i++) out[String(ks[i])] = vs[i];
              done(out);
            } else {
              done(getReq.result ?? null);
            }
          };
          tx.onerror = () => { clearTimeout(timer); db.close(); done(null); };
        } catch {
          clearTimeout(timer);
          try { db.close(); } catch {}
          done(null);
        }
      };
    } catch {
      clearTimeout(timer);
      done(null);
    }
  });
}

/**
 * 跨窗口与同源 iframe 搜寻对象（用于定位 DaoyuanWorkshopAPI / getPortraitUrl / portraitPools）
 */
function getCandidateWindows() {
  const hw = getHostWindow();
  const doc = getHostDocument();
  const wins = new Set([hw, window]);
  try { if (window.parent) wins.add(window.parent); } catch {}
  try { if (window.top) wins.add(window.top); } catch {}
  try {
    const iframes = doc.querySelectorAll('iframe');
    for (const f of iframes) {
      try {
        if (f.contentWindow) wins.add(f.contentWindow);
      } catch {}
    }
  } catch {}
  return Array.from(wins);
}

/**
 * 拉取《道渊工坊》MOD 人物立绘（支持轮询等待工坊脚本初始化）
 */
async function loadWorkshopModPortraits(waitMs = 2200) {
  const deadline = Date.now() + waitMs;
  let api = null;

  while (Date.now() <= deadline) {
    for (const w of getCandidateWindows()) {
      try {
        if (w?.DaoyuanWorkshopAPI && typeof w.DaoyuanWorkshopAPI.getImages === 'function') {
          api = w.DaoyuanWorkshopAPI;
          break;
        }
      } catch {}
    }
    if (api) break;
    if (waitMs <= 0) break;
    await new Promise(r => setTimeout(r, 180));
  }

  if (!api) return false;

  try {
    const payload = await Promise.race([
      api.getImages(),
      new Promise(resolve => setTimeout(() => resolve(null), 2500)),
    ]);
    const entities = payload?.data?.entities || payload?.entities || payload?.characters;
    if (entities && typeof entities === 'object') {
      workshopEntities = { ...workshopEntities, ...entities };
      return true;
    }
  } catch {}
  return false;
}

/**
 * 加载状态栏与魔眼视界的 IndexedDB 立绘库
 */
async function loadAllIndexedDbPortraits() {
  const hw = getHostWindow();
  const idb = hw.indexedDB || window.indexedDB;
  if (!idb) return;

  // 1. 道渊状态栏 1.9.9 自定义立绘库: daoyuan_statusbar_custom_portraits -> portraits
  const sbCustom = await readIdbRecord(idb, 'daoyuan_statusbar_custom_portraits', 'portraits');
  if (sbCustom && typeof sbCustom === 'object') {
    for (const [k, v] of Object.entries(sbCustom)) {
      const u = pickUrlFromEntry(v);
      if (u) idbCustomPortraits[k] = u;
    }
  }

  // 2. 魔眼视界自定义立绘库: nyp_daoyuan_custom_portraits_db -> portraits
  const nypCustom = await readIdbRecord(idb, 'nyp_daoyuan_custom_portraits_db', 'portraits');
  if (nypCustom && typeof nypCustom === 'object') {
    for (const [k, v] of Object.entries(nypCustom)) {
      const cleanKey = String(k).replace(/^(idb:daoyuan-portrait:|char_)/, '');
      const u = pickUrlFromEntry(v);
      if (u && !idbCustomPortraits[cleanKey]) idbCustomPortraits[cleanKey] = u;
    }
  }

  // 3. 道渊状态栏已缓存图鉴: daoyuan_statusbar_portraits -> catalogs -> last-successful-v1
  const catalogRec = await readIdbRecord(idb, 'daoyuan_statusbar_portraits', 'catalogs', 'last-successful-v1');
  const chars = catalogRec?.catalog?.characters || catalogRec?.characters || catalogRec?.data?.entities;
  if (chars && typeof chars === 'object') {
    idbStatusBarCatalogChars = chars;
  }
}

/**
 * 初始化/刷新全源立绘库（含工坊 MOD、IndexedDB 与远端镜像）
 */
export async function ensureImageLibraryLoaded(force = false) {
  if (loadingPromise && !force) return loadingPromise;

  loadingPromise = (async () => {
    // 并行拉取 IndexedDB 与 道渊工坊 MOD 立绘
    await Promise.all([
      loadAllIndexedDbPortraits(),
      loadWorkshopModPortraits(force ? 2500 : 1800),
    ]);

    // 读取本地缓存的远端 images.json
    if (!force && !remoteEntities) {
      const cached = readJson(IMAGES_CACHE_KEY, null);
      const pool = cached?.data?.entities || cached?.data || cached?.entities;
      if (pool && typeof pool === 'object' && Object.keys(pool).length > 5) {
        remoteEntities = pool;
      }
    }

    // 若需要强制同步或尚无任何目录缓存，拉取远端镜像
    if (force || (!remoteEntities && !idbStatusBarCatalogChars)) {
      for (const url of IMAGES_MIRRORS) {
        try {
          const res = await fetch(url, { cache: force ? 'no-cache' : 'default' });
          if (!res.ok) continue;
          const json = await res.json();
          const pool = json?.data?.entities || json?.entities || json?.characters || json;
          if (pool && typeof pool === 'object') {
            remoteEntities = pool;
            writeJson(IMAGES_CACHE_KEY, { ts: Date.now(), data: pool });
            break;
          }
        } catch {}
      }
    }
    return true;
  })();

  try {
    return await loadingPromise;
  } finally {
    loadingPromise = null;
  }
}

/**
 * 获取当前酒馆 User（主角）的头像/立绘 URL
 * 完整支持 PC 与手机端（优先调用 TavernHelper.getCurrentPersonaId()，与道渊状态栏 1.9.9 一致）
 */
export function resolveUserPortrait(heroName = '') {
  const custom = readJson(CUSTOM_PORTRAIT_KEY, {});
  if (custom.__USER__) return custom.__USER__;
  if (heroName && custom[heroName]) return custom[heroName];

  const hw = getHostWindow();
  const doc = getHostDocument();

  // 1. 道渊状态栏 1.9.9 同款：TavernHelper.getCurrentPersonaId() -> /thumbnail?type=persona&file=...
  try {
    const th = hw.TavernHelper || window.TavernHelper;
    if (th && typeof th.getCurrentPersonaId === 'function') {
      const pid = th.getCurrentPersonaId();
      if (pid && typeof pid === 'string') {
        const origin = hw.location?.origin || window.location.origin;
        return `${origin}/thumbnail?type=persona&file=${encodeURIComponent(pid)}`;
      }
    }
  } catch {}

  // 2. 读取酒馆 DOM 当前选中人设/聊天消息中的 User 头像
  try {
    const selectors = [
      '#user_avatar_block .avatar-container.selected img',
      '.mes[is_user="true"] .avatar img',
      '#user_avatar_block img',
      '#persona_controls img',
    ];
    for (const sel of selectors) {
      const img = doc.querySelector(sel);
      const src = img?.getAttribute('src') || img?.src;
      if (src && !src.includes('none') && !src.endsWith('/')) {
        return src;
      }
    }
  } catch {}

  // 3. 读取 SillyTavern power_user.persona_selected / user_avatar
  try {
    const ctx = getSTContext();
    const avatar = ctx?.powerUserSettings?.persona_selected || hw.power_user?.persona_selected || hw.user_avatar;
    if (avatar && typeof avatar === 'string') {
      if (/^(https?:|data:|\/)/i.test(avatar)) return avatar;
      const origin = hw.location?.origin || '';
      return `${origin}/thumbnail?type=persona&file=${encodeURIComponent(avatar)}`;
    }
  } catch {}

  // 4. 魔眼视界主角立绘兜底（若存在）
  try {
    if (hw.DaoyuanMysticEye && typeof hw.DaoyuanMysticEye.getUserPortraitUrl === 'function') {
      const u = hw.DaoyuanMysticEye.getUserPortraitUrl();
      if (u) return u;
    }
  } catch {}

  return '';
}

/**
 * 生成候选匹配名列表（对齐道渊状态栏 Pa/Aa + 括号别名拆解 + 称谓剥离）
 */
function buildNameVariants(rawName) {
  const s = String(rawName || '').trim();
  if (!s) return [];
  const set = new Set([s]);
  // 去中点
  set.add(s.replace(/[·・]/g, ''));
  // 提取括号内外名称，例如 "青衣(绛鳞王)" -> "青衣", "绛鳞王"
  const m = s.match(/^(.+?)[（(【](.+?)[）)】]$/);
  if (m) {
    set.add(m[1].trim());
    set.add(m[2].trim());
  }
  const stripped = s
    .replace(/（.*?）|\(.*?\)|【.*?】/g, '')
    .replace(/(长老|圣女|掌门|宗主|老祖|妖帝|妖圣|仙子|真人|道君|师姐|师妹|师兄|公子|小姐|姑娘|前辈|魔尊|女帝)$/g, '')
    .trim();
  if (stripped) {
    set.add(stripped);
    set.add(stripped.replace(/[·・]/g, ''));
  }
  return Array.from(set).filter(Boolean);
}

function pickUrlFromEntry(entry, preferredTheme = '', preferredIdx = 0) {
  if (!entry) return '';
  if (typeof entry === 'string') return entry;
  if (Array.isArray(entry)) {
    if (!entry.length) return '';
    // Schema v2 images 数组: [{ url, theme, ... }]
    if (preferredTheme) {
      const themed = entry.filter(x => x && typeof x === 'object' && x.theme === preferredTheme && x.url);
      if (themed.length) return themed[preferredIdx % themed.length].url;
    }
    const defThemed = entry.filter(x => x && typeof x === 'object' && (!x.theme || x.theme === 'default') && x.url);
    if (defThemed.length) return defThemed[preferredIdx % defThemed.length].url;
    const item = entry[preferredIdx % entry.length] || entry[0];
    return pickUrlFromEntry(item);
  }
  if (typeof entry === 'object') {
    if (typeof entry.url === 'string' && entry.url) return entry.url;
    if (typeof entry.src === 'string' && entry.src) return entry.src;
    if (typeof entry.dataUrl === 'string' && entry.dataUrl) return entry.dataUrl;
    if (typeof entry.portrait === 'string' && entry.portrait) return entry.portrait;
    // Schema v2 entity: { type: 'character', images: [...] }
    if (Array.isArray(entry.images)) {
      return pickUrlFromEntry(entry.images, preferredTheme, preferredIdx);
    }
    // StatusBar catalog.characters[name]: { default: [{url}], female: [{url}], ... }
    if (preferredTheme && entry[preferredTheme]) {
      const u = pickUrlFromEntry(entry[preferredTheme], '', preferredIdx);
      if (u) return u;
    }
    if (entry.default) {
      const u = pickUrlFromEntry(entry.default, '', preferredIdx);
      if (u) return u;
    }
    for (const val of Object.values(entry)) {
      const u = pickUrlFromEntry(val, preferredTheme, preferredIdx);
      if (u) return u;
    }
  }
  return '';
}

function getUserThemeAndIndex(variants, gender = '') {
  const themeMap = readJson('daoyuan_portrait_theme', {}) || {};
  const idxMap = readJson('daoyuan_portrait_theme_index', {}) || {};
  const prefV2 = readJson(PORTRAIT_PREF_KEY, {}) || {};
  const femaleMap = readJson('daoyuan_female_portraits', {}) || {};
  const specialMap = readJson('daoyuan_special_portraits', {}) || {};

  for (const v of variants) {
    const theme =
      themeMap[v] ||
      prefV2?.activeThemes?.[v] ||
      (specialMap[v] ? 'special' : '') ||
      (femaleMap[v] || /^女/.test(String(gender || '')) ? 'female' : '');
    const idx = Number(idxMap[`${v}:${theme || 'default'}`] ?? prefV2?.indices?.[v] ?? 0) || 0;
    if (theme || idx) return { theme, idx };
  }
  return { theme: /^女/.test(String(gender || '')) ? 'female' : 'default', idx: 0 };
}

/**
 * 解析任意人物 / 道侣 / 灵宠（含道渊工坊 MOD 人物）的立绘 URL
 */
export function resolveEntityPortrait(name, entityObj = null) {
  const variants = buildNameVariants(name);
  if (!variants.length) return '';

  // 1. 本插件自定义立绘覆盖
  const manorCustom = readJson(CUSTOM_PORTRAIT_KEY, {}) || {};
  for (const v of variants) {
    if (manorCustom[v]) return manorCustom[v];
  }

  // 2. 实体对象自身可能携带的立绘字段
  if (entityObj && typeof entityObj === 'object') {
    for (const k of ['立绘', '头像', '图片', 'portrait', 'avatar', 'image', 'img', 'url']) {
      const val = entityObj[k];
      if (typeof val === 'string' && /^(https?:|data:|\/)/i.test(val)) return val;
    }
  }

  // 3. 道渊状态栏 & 魔眼 IndexedDB 自定义立绘 + localStorage 自定义立绘
  const lsCustom1 = readJson('daoyuan_custom_portraits', {}) || {};
  const lsCustom2 = readJson('daoyuan_custom_user_portraits', {}) || {};
  const prefV2 = readJson(PORTRAIT_PREF_KEY, {}) || {};
  for (const v of variants) {
    if (idbCustomPortraits[v]) return idbCustomPortraits[v];
    if (lsCustom1[v]) return pickUrlFromEntry(lsCustom1[v]);
    if (lsCustom2[v]) return pickUrlFromEntry(lsCustom2[v]);
    if (prefV2?.customImages?.[v]) return pickUrlFromEntry(prefV2.customImages[v]);
  }

  const { theme, idx } = getUserThemeAndIndex(variants, entityObj?.性别);

  // 4. 《道渊工坊》MOD 人物立绘（DaoyuanWorkshopAPI.getImages() —— 如「白岐」等 MOD 角色！）
  for (const v of variants) {
    if (workshopEntities[v]) {
      const u = pickUrlFromEntry(workshopEntities[v], theme, idx);
      if (u) return u;
    }
  }
  for (const [k, entry] of Object.entries(workshopEntities)) {
    const cleanK = k.replace(/[·・]/g, '');
    if (variants.some(v => v.length >= 2 && (cleanK.includes(v) || v.includes(cleanK)))) {
      const u = pickUrlFromEntry(entry, theme, idx);
      if (u) return u;
    }
  }

  // 5. 跨帧调用宿主/状态栏现成的 getPortraitUrl / DaoyuanMysticEye / portraitPools
  for (const w of getCandidateWindows()) {
    try {
      if (typeof w.getPortraitUrl === 'function') {
        for (const v of variants) {
          const u = w.getPortraitUrl(v);
          if (typeof u === 'string' && u) return u;
        }
      }
      if (w.DaoyuanMysticEye && typeof w.DaoyuanMysticEye.getPortraitUrl === 'function') {
        for (const v of variants) {
          const u = w.DaoyuanMysticEye.getPortraitUrl(v);
          if (typeof u === 'string' && u) return u;
        }
      }
      if (w.portraitPools && typeof w.portraitPools === 'object') {
        for (const v of variants) {
          const u = pickUrlFromEntry(w.portraitPools[theme]?.[v] || w.portraitPools.default?.[v]);
          if (u) return u;
        }
      }
    } catch {}
  }

  // 6. 状态栏 IndexedDB 缓存图鉴 (`daoyuan_statusbar_portraits`)
  if (idbStatusBarCatalogChars && typeof idbStatusBarCatalogChars === 'object') {
    for (const v of variants) {
      if (idbStatusBarCatalogChars[v]) {
        const u = pickUrlFromEntry(idbStatusBarCatalogChars[v], theme, idx);
        if (u) return u;
      }
    }
  }

  // 7. 远端 images.json / daoyuan_images_cache_v2 精确与模糊匹配
  const cachedV2 = readJson(IMAGES_CACHE_KEY, null);
  const pool = remoteEntities || cachedV2?.data?.entities || cachedV2?.data;
  if (pool && typeof pool === 'object') {
    for (const v of variants) {
      if (pool[v]) {
        const u = pickUrlFromEntry(pool[v], theme, idx);
        if (u) return u;
      }
    }
    for (const [k, entry] of Object.entries(pool)) {
      const cleanK = k.replace(/[·・]/g, '');
      if (variants.some(v => v.length >= 2 && (cleanK.includes(v) || v.includes(cleanK)))) {
        const u = pickUrlFromEntry(entry, theme, idx);
        if (u) return u;
      }
    }
  }

  // 8. 终极实机 DOM 兜底：直接从页面已渲染的状态栏 iframe 或魔眼 ShadowRoot 中提取同名角色 <img>！
  try {
    const roots = [getHostDocument()];
    const nypHost = getHostDocument().getElementById('nyp-mvu-floating-drawer');
    if (nypHost?.shadowRoot) roots.push(nypHost.shadowRoot);
    for (const f of getHostDocument().querySelectorAll('iframe')) {
      try { if (f.contentDocument) roots.push(f.contentDocument); } catch {}
    }
    for (const root of roots) {
      for (const img of root.querySelectorAll('img')) {
        const meta = `${img.alt || ''} ${img.title || ''} ${img.dataset?.name || ''} ${img.dataset?.char || ''}`;
        if (meta && variants.some(v => meta.includes(v))) {
          const src = img.getAttribute('src') || img.src;
          if (src && !src.includes('none')) return src;
        }
      }
    }
  } catch {}

  return '';
}
