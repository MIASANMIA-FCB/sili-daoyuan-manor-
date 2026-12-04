/**
 * 本地美术素材路径注册表（基于 import.meta.url，离线/酒馆本地秒加载，零外链依赖）
 */

const ASSETS_BASE = new URL('../assets/', import.meta.url).href;

export function getOrbIconUrl() {
  return `${ASSETS_BASE}orb_icon.jpg`;
}

export function getHallImageUrl(hallId, lv = 1) {
  if (hallId === 'gift') return `${ASSETS_BASE}gift_pavilion.jpg`;
  const level = Math.max(1, Math.min(5, Math.round(Number(lv) || 1)));
  const valid = ['field', 'alchemy', 'forge', 'pets'].includes(hallId) ? hallId : 'field';
  return `${ASSETS_BASE}${valid}_lv${level}.jpg`;
}

const HERB_FILES = {
  lotus: 'herb_lotus.jpg',
  ginseng: 'herb_ginseng.jpg',
  lingzhi: 'herb_lingzhi.jpg',
  fruit: 'herb_fruit.jpg',
  frost: 'herb_frost.jpg',
  flame: 'herb_flame.jpg',
  tea: 'herb_tea.jpg',
  grass: 'herb_grass.jpg',
};

export function getHerbImageUrl(herbKey = 'grass') {
  const file = HERB_FILES[herbKey] || HERB_FILES.grass;
  return `${ASSETS_BASE}${file}`;
}

// v1.6.0 独立美术；四殿各级插画仍由 getHallImageUrl 读取。
const HALL_ART = new Set(['field', 'alchemy', 'forge', 'pets', 'gift']);
export function getRitualImageUrl() {
  return `${ASSETS_BASE}jade-gate.webp`;
}
export function getHomeArtUrl(id = 'hero') {
  return `${ASSETS_BASE}${id === 'hero' ? 'mountain-scroll' : HALL_ART.has(id) ? 'vignette-' + id : 'vignette-compass'}.webp`;
}
export function getSealIconUrl(id = 'orb') {
  return `${ASSETS_BASE}seal-${HALL_ART.has(id) || id === 'hero' ? id : 'orb'}.svg`;
}
