/** Wave 2-2D-A 静态数据（asia / asiarivers / asiapop / malacca） */

import { valueNoise, fbm } from '@/components/three/terrainUtils';

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, v: number): number => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const ASIA_LON0 = 40;
export const ASIA_LON1 = 150;
export const ASIA_LAT0 = -10;
export const ASIA_LAT1 = 55;

export function inAsiaLand(lon: number, lat: number): boolean {
  if (lon < ASIA_LON0 || lon > ASIA_LON1 || lat < ASIA_LAT0 || lat > ASIA_LAT1) return false;
  if (lat < -5 && lon > 105 && lon < 130) return valueNoise(lon * 0.35, lat * 0.4) > 0.42;
  if (lon > 42 && lon < 78 && lat > 10 && lat < 35) return true;
  if (lon > 68 && lon < 92 && lat > 5 && lat < 38) return true;
  if (lon > 95 && lon < 110 && lat > 20 && lat < 50) return true;
  if (lon > 105 && lon < 125 && lat > 18 && lat < 42) return true;
  if (lon > 118 && lon < 135 && lat > 38 && lat < 53) return true;
  if (lon > 125 && lon < 145 && lat > 30 && lat < 52) return lon < 142 || lat > 48;
  if (lon > 50 && lon < 75 && lat > 35 && lat < 55) return true;
  if (lon > 75 && lon < 92 && lat > 35 && lat < 48) return true;
  if (lon > 88 && lon < 108 && lat > 32 && lat < 42) return true;
  return false;
}

/** 与 3D 沙盘一致的示意 DEM */
export function asiaElevM(lon: number, lat: number): number {
  if (!inAsiaLand(lon, lat)) {
    return -60 - 80 * valueNoise(lon * 0.12, lat * 0.12);
  }
  let h = 80;
  const tibet = Math.exp(-(((lon - 88) / 9) ** 2 + ((lat - 32) / 7) ** 2));
  h += tibet * 4800;
  const pamir = Math.exp(-(((lon - 74) / 5) ** 2 + ((lat - 38) / 4) ** 2)) * 3800;
  h += pamir;
  const himalaya = Math.exp(-(((lon - 82) / 6) ** 2 + ((lat - 28) / 3) ** 2)) * 3200;
  h += himalaya;
  const altai = Math.exp(-(((lon - 90) / 8) ** 2 + ((lat - 48) / 5) ** 2)) * 2200;
  h += altai;
  const deccan = Math.exp(-(((lon - 78) / 7) ** 2 + ((lat - 18) / 6) ** 2)) * 900;
  h += deccan;
  const eastPlain = smoothstep(108, 118, lon) * smoothstep(22, 42, lat);
  h = lerp(h, 120 + 80 * valueNoise(lon * 0.2, lat * 0.2), eastPlain * 0.65);
  const siberia = smoothstep(48, 42, lat) * smoothstep(62, 120, lon);
  h = lerp(h, 200 + 400 * valueNoise(lon * 0.08, lat * 0.06), siberia * 0.35);
  h += (fbm(lon * 0.25, lat * 0.25) - 0.45) * 320;
  return clamp(h, -120, 6000);
}

export function popFactor(lon: number, lat: number): number {
  if (!inAsiaLand(lon, lat)) return 0.02;
  let f = 0.08;
  for (const [cl, clo, w, s] of [
    [36, 116, 1, 5],
    [28, 77, 0.9, 4.5],
    [23, 113, 0.75, 3.5],
    [35, 139, 0.7, 3],
    [14.6, 121, 0.55, 2.8],
    [13, 100, 0.45, 3],
    [31, 121, 0.65, 2.5],
    [55.7, 37.6, 0.55, 4],
    [33.3, 44.4, 0.35, 3],
    [24.7, 46.7, 0.3, 2.8],
  ] as const) {
    const d = Math.hypot((lon - clo) / s, (lat - cl) / (s * 0.8));
    f += w * Math.exp(-d * d);
  }
  return clamp(f, 0, 1.8);
}

export function gdpFactor(lon: number, lat: number, year: number): number {
  const y = clamp(year, 1950, 2024);
  const era = (y - 1950) / 74;
  let f = popFactor(lon, lat) * (0.35 + era * 0.85);
  if (lon > 100 && lon < 125 && lat > 30 && lat < 42) f *= 1.2 + era * 0.4;
  if (lon > 125 && lon < 140 && lat > 33 && lat < 40) f *= 1.1 + era * 0.3;
  return clamp(f, 0, 2.2);
}

export const CONTINENT_SHAPES: ReadonlyArray<{
  key: string;
  name: string;
  area: number;
  color: string;
  ell: ReadonlyArray<readonly [number, number, number, number]>;
}> = [
  { key: 'asia', name: '亚洲', area: 4400, color: '#c06f17', ell: [[95, 42, 62, 30], [60, 25, 30, 14]] },
  { key: 'africa', name: '非洲', area: 3020, color: '#c9771a', ell: [[20, 4, 28, 34]] },
  { key: 'northamerica', name: '北美洲', area: 2420, color: '#8a4f6e', ell: [[-100, 46, 44, 28], [-85, 18, 14, 10]] },
  { key: 'southamerica', name: '南美洲', area: 1790, color: '#3d7a4f', ell: [[-60, -18, 24, 32]] },
  { key: 'antarctica', name: '南极洲', area: 1400, color: '#2b67a3', ell: [[0, -84, 180, 10]] },
  { key: 'europe', name: '欧洲', area: 1016, color: '#2b7471', ell: [[22, 52, 30, 16]] },
  { key: 'oceania', name: '大洋洲', area: 897, color: '#e5b45a', ell: [[135, -25, 28, 16]] },
];

export const ASIA_SUBREGIONS = [
  { key: 'east', name: '东亚', color: '#c06f17', lon: 115, lat: 35 },
  { key: 'southeast', name: '东南亚', color: '#2f7d4f', lon: 108, lat: 8 },
  { key: 'south', name: '南亚', color: '#b23a38', lon: 78, lat: 22 },
  { key: 'central', name: '中亚', color: '#d8b98a', lon: 65, lat: 42 },
  { key: 'west', name: '西亚', color: '#edc66f', lon: 48, lat: 32 },
  { key: 'north', name: '北亚', color: '#9bb8d0', lon: 100, lat: 62 },
] as const;

export const ASIA_BOUNDARIES = [
  { key: 'eurasia', name: '亚欧分界', lon: 60, lat: 58, label: '乌拉尔—里海—黑海' },
  { key: 'africa', name: '亚非分界', lon: 32.3, lat: 30, label: '苏伊士运河' },
  { key: 'americas', name: '亚美分界', lon: -169, lat: 65, label: '白令海峡' },
] as const;

export const ASIA_RIVERS: ReadonlyArray<{ key: string; name: string; pts: ReadonlyArray<readonly [number, number]> }> = [
  { key: 'yangtze', name: '长江', pts: [[90, 33], [98, 30], [104, 29], [110, 30], [118, 32], [121, 31]] },
  { key: 'yellow', name: '黄河', pts: [[96, 35], [102, 36], [108, 35], [112, 34], [118, 37]] },
  { key: 'ganges', name: '恒河', pts: [[82, 30], [84, 27], [88, 24], [90, 22]] },
  { key: 'indus', name: '印度河', pts: [[76, 36], [72, 32], [70, 28], [68, 24]] },
  { key: 'lena', name: '勒拿河', pts: [[110, 55], [118, 60], [125, 65], [130, 70]] },
  { key: 'ob', name: '鄂毕河', pts: [[88, 52], [75, 58], [70, 62], [68, 66]] },
];

export const CONTINENT_POP: ReadonlyArray<{ key: string; name: string; color: string }> = [
  { key: 'asia', name: '亚洲', color: '#c06f17' },
  { key: 'africa', name: '非洲', color: '#c9771a' },
  { key: 'europe', name: '欧洲', color: '#2b7471' },
  { key: 'northamerica', name: '北美洲', color: '#8a4f6e' },
  { key: 'southamerica', name: '南美洲', color: '#3d7a4f' },
  { key: 'oceania', name: '大洋洲', color: '#e5b45a' },
];

/** 1950–2023 各大洲人口（十亿，示意） */
export function continentPopBillions(key: string, year: number): number {
  const y = clamp(year, 1950, 2023);
  const t = (y - 1950) / 73;
  const base: Record<string, [number, number]> = {
    asia: [1.4, 4.75],
    africa: [0.23, 1.45],
    europe: [0.55, 0.74],
    northamerica: [0.17, 0.37],
    southamerica: [0.17, 0.44],
    oceania: [0.008, 0.045],
  };
  const b = base[key];
  if (!b) return 0;
  return b[0] + (b[1] - b[0]) * t ** (key === 'africa' ? 0.85 : 1);
}

export const SEA_EXT = [89, -11.6, 141, 29] as const;

export const SEA_COUNTRIES = [
  { code: 'IDN', name: '印度尼西亚', cap: '雅加达', label: [118, -2] as const, capAt: [106.8, -6.2] as const },
  { code: 'MYS', name: '马来西亚', cap: '吉隆坡', label: [108, 4] as const, capAt: [101.7, 3.1] as const },
  { code: 'SGP', name: '新加坡', cap: '新加坡', label: [103.9, 1.3] as const, capAt: [103.8, 1.3] as const },
  { code: 'THA', name: '泰国', cap: '曼谷', label: [101, 14] as const, capAt: [100.5, 13.8] as const },
  { code: 'VNM', name: '越南', cap: '河内', label: [106, 18] as const, capAt: [105.8, 21] as const },
  { code: 'PHL', name: '菲律宾', cap: '马尼拉', label: [122, 12] as const, capAt: [121, 14.6] as const },
  { code: 'MMR', name: '缅甸', cap: '内比都', label: [96, 20] as const, capAt: [96.1, 19.8] as const },
  { code: 'LAO', name: '老挝', cap: '万象', label: [104, 18] as const, capAt: [102.6, 18] as const },
  { code: 'KHM', name: '柬埔寨', cap: '金边', label: [105, 12] as const, capAt: [104.9, 11.5] as const },
  { code: 'BRN', name: '文莱', cap: '斯里巴加湾', label: [114.5, 4.5] as const, capAt: [114.9, 4.9] as const },
  { code: 'TLS', name: '东帝汶', cap: '帝力', label: [125.5, -8.5] as const, capAt: [125.6, -8.6] as const },
] as const;

export const PENINSULA_CITIES = [
  { city: '曼谷', at: [100.5, 13.8] as const, river: '湄南河' },
  { city: '河内', at: [105.8, 21] as const, river: '红河' },
  { city: '万象', at: [102.6, 18] as const, river: '湄公河' },
  { city: '金边', at: [104.9, 11.5] as const, river: '湄公河' },
  { city: '仰光', at: [96.2, 16.8] as const, river: '伊洛瓦底江' },
  { city: '吉隆坡', at: [101.7, 3.1] as const, river: '克朗河' },
] as const;

export function aseanMembers(year: number): ReadonlySet<string> {
  const y = clamp(year, 1967, 2025);
  const out = new Set<string>(['IDN', 'MYS', 'PHL', 'SGP', 'THA']);
  if (y >= 1984) out.add('BRN');
  if (y >= 1995) out.add('VNM');
  if (y >= 1997) {
    out.add('LAO');
    out.add('MMR');
  }
  if (y >= 1999) out.add('KHM');
  if (y >= 2022) out.add('TLS');
  return out;
}

export const MONTH_ZH = ['', '1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'] as const;

export function monsoonWindColor(month: number): string {
  return month >= 4 && month <= 9 ? '#c8551f' : '#2f6fad';
}

/** 东南亚示意高程（米） */
export function seaElevM(lon: number, lat: number): number {
  if (lon < SEA_EXT[0] || lon > SEA_EXT[2] || lat < SEA_EXT[1] || lat > SEA_EXT[3]) return -1;
  let h = 80;
  const indoArc = smoothstep(95, 110, lon) * smoothstep(-8, 6, lat);
  h += indoArc * 800;
  const indoIsl = valueNoise(lon * 0.8, lat * 0.7);
  if (indoArc > 0.3 && indoIsl < 0.38) h = -40 - 60 * indoIsl;
  const thai = Math.exp(-(((lon - 100) / 4) ** 2 + ((lat - 16) / 5) ** 2)) * 2200;
  h = Math.max(h, thai);
  const annam = Math.exp(-(((lon - 105) / 3) ** 2 + ((lat - 14) / 4) ** 2)) * 1800;
  h = Math.max(h, annam);
  const borneo = Math.exp(-(((lon - 116) / 5) ** 2 + ((lat - 2) / 4) ** 2)) * 2000;
  h = Math.max(h, borneo);
  h += (fbm(lon * 0.45, lat * 0.4) - 0.45) * 400;
  return h > 20 ? h : -20;
}