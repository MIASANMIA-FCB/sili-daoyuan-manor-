/**
 * 多源立绘引擎
 * 1. 右侧主角立绘：直接跟随当前 SillyTavern User 头像/人设立绘（不硬编码、不依赖魔眼）。
 * 2. 灵宠/道侣/NPC 立绘：多 CDN 镜像 + 道渊缓存 + 魔眼缓存复用（若已安装）+ 称谓模糊匹配 + 玩家自定义覆盖。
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

let remoteEntities = null;
let fetching = false;

export function saveCustomPortrait(name, url) {
  if (!name) return;
  const map = readJson(CUSTOM_PORTRAIT_KEY, {});
  const cleaned = String(url || '').trim();
  if (cleaned) map[name] = cleaned;
  else delete map[name];
  writeJson(CUSTOM_PORTRAIT_KEY, map);
}

/**
 * 获取当前酒馆 User（主角）的头像/立绘 URL
 * 优先级：用户自定义主角覆盖 > SillyTavern 当前选中人设/User头像 DOM > power_user.persona_selected > 兜底空值
 */
export function resolveUserPortrait(heroName = '') {
  const custom = readJson(CUSTOM_PORTRAIT_KEY, {});
  if (custom.__USER__) return custom.__USER__;
  if (heroName && custom[heroName]) return custom[heroName];

  const hw = getHostWindow();
  const doc = getHostDocument();

  // 1. 直接读取酒馆顶部/人设栏当前 User 头像 <img>
  try {
    const selectors = [
      '#user_avatar_block .avatar-container.selected img',
      '#user_avatar_block img',
      '.mes[is_user="true"] .avatar img',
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

  // 2. 读取 SillyTavern power_user.persona_selected / user_avatar
  try {
    const ctx = getSTContext();
    const avatar = ctx?.powerUserSettings?.persona_selected || hw.power_user?.persona_selected || hw.user_avatar;
    if (avatar && typeof avatar === 'string') {
      if (/^(https?:|data:|\/)/i.test(avatar)) return avatar;
      return `/User Avatars/${encodeURIComponent(avatar)}`;
    }
  } catch {}

  // 3. 若用户装了魔眼视界，可读取其当前主角立绘作为补充
  try {
    if (hw.DaoyuanMysticEye && typeof hw.DaoyuanMysticEye.getUserPortraitUrl === 'function') {
      const u = hw.DaoyuanMysticEye.getUserPortraitUrl();
      if (u) return u;
    }
  } catch {}

  // 4. 本地预览 mock 兜底
  try {
    if (hw.__DY_MANOR_MOCK_USER_AVATAR__) return hw.__DY_MANOR_MOCK_USER_AVATAR__;
  } catch {}

  return '';
}

function stripTitle(name) {
  return String(name || '')
    .replace(/（.*?）|\(.*?\)|【.*?】/g, '')
    .replace(/(长老|圣女|掌门|宗主|老祖|妖帝|妖圣|仙子|真人|道君|师姐|师妹|师兄|公子|小姐|姑娘|前辈|魔尊|女帝)$/g, '')
    .trim();
}

export async function ensureImageLibraryLoaded(force = false) {
  if (fetching) return Boolean(remoteEntities);
  if (remoteEntities && !force) return true;

  if (!force) {
    const cached = readJson(IMAGES_CACHE_KEY, null);
    if (cached && typeof cached === 'object') {
      const pool = cached.data || cached.entities || cached;
      if (pool && typeof pool === 'object' && Object.keys(pool).length > 5) {
        remoteEntities = pool;
        return true;
      }
    }
  }

  fetching = true;
  try {
    for (const url of IMAGES_MIRRORS) {
      try {
        const res = await fetch(url, { cache: force ? 'no-cache' : 'default' });
        if (!res.ok) continue;
        const json = await res.json();
        const pool = json?.entities || json?.characters || json;
        if (pool && typeof pool === 'object') {
          remoteEntities = pool;
          writeJson(IMAGES_CACHE_KEY, { ts: Date.now(), data: pool });
          return true;
        }
      } catch {}
    }
  } finally {
    fetching = false;
  }
  return Boolean(remoteEntities);
}

function pickUrlFromEntry(entry) {
  if (!entry) return '';
  if (typeof entry === 'string') return entry;
  if (Array.isArray(entry)) {
    for (const it of entry) {
      const u = pickUrlFromEntry(it);
      if (u) return u;
    }
    return '';
  }
  if (typeof entry === 'object') {
    return entry.url || entry.src || entry.image || entry.portrait || entry.default || pickUrlFromEntry(Object.values(entry)[0]);
  }
  return '';
}

export function resolveEntityPortrait(name, entityObj = null) {
  const key = String(name || '').trim();
  if (!key) return '';

  // 1. 本插件自定义覆盖
  const custom = readJson(CUSTOM_PORTRAIT_KEY, {});
  if (custom[key]) return custom[key];

  // 2. 实体对象自带 URL
  const direct = entityObj?.立绘 || entityObj?.头像 || entityObj?.portrait || entityObj?.avatar;
  if (typeof direct === 'string' && /^(https?:|data:|\/)/i.test(direct)) return direct;

  // 3. 道渊立绘偏好表
  const prefs = readJson(PORTRAIT_PREF_KEY, {});
  if (prefs && typeof prefs === 'object') {
    const p = prefs[key] || prefs[stripTitle(key)];
    const u = pickUrlFromEntry(p);
    if (u) return u;
  }

  // 4. 魔眼视界全局立绘缓存复用（若存在）
  try {
    const hw = getHostWindow();
    if (hw.DaoyuanMysticEye && typeof hw.DaoyuanMysticEye.getPortraitUrl === 'function') {
      const u = hw.DaoyuanMysticEye.getPortraitUrl(key);
      if (u) return u;
    }
  } catch {}

  // 5. 道渊远端立绘库模糊匹配
  const pool = remoteEntities || readJson(IMAGES_CACHE_KEY, null)?.data;
  if (pool && typeof pool === 'object') {
    const base = stripTitle(key);
    const hit = pool[key] || pool[base];
    if (hit) {
      const u = pickUrlFromEntry(hit);
      if (u) return u;
    }
    for (const [k, v] of Object.entries(pool)) {
      if (k.includes(base) || base.includes(stripTitle(k))) {
        const u = pickUrlFromEntry(v);
        if (u) return u;
      }
    }
  }
  return '';
}
