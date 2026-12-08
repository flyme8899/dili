/**
 * 八年级上册（8a）B 组 5 课共用中国地理数据。
 *
 * 服务的 2D 实验：isotherm / monsoon / rivers / resources / landuse。
 *
 * 口径：
 * - 气温 / 降水 / 海拔场按真实城市与秦岭—淮河、昆仑—祁连等锚点校准；
 *   与 3D 场景保持同一教学口径，具体数值以本文件为准。
 * - 轮廓、河流、站点等为教学示意（课本插图级），不按制图精度绘制。
 * - 统计数据标注了来源口径（全国国土调查 / 教材图表 / 示意），示意数据在字段名或注释中写明。
 *
 * 本文件不依赖 three.js，可被 2D 书页直接引用。
 */

// ───────────────────────── 数学与噪声 ─────────────────────────
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, v: number): number => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 与 terrainUtils.hash2 逐行一致 */
export function hash2(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** 与 terrainUtils.valueNoise 逐行一致 */
export function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** 与 terrainUtils.fbm 逐行一致 */
export function fbm(x: number, y: number): number {
  let sum = 0;
  let amp = 0.5;
  for (let i = 0; i < 4; i += 1) {
    sum += amp * valueNoise(x, y);
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 17.1;
    amp *= 0.5;
  }
  return sum;
}

// ───────────────────────── 范围（与 3D 沙盘一致） ─────────────────────────
/** 3D 沙盘覆盖范围 */
export const SANDBOX = { lon0: 70, lon1: 140, lat0: 15, lat1: 55 } as const;
/** 2D 书页中国图范围（主图） */
export const MAP_BOUNDS = { lon0: 72, lon1: 136, lat0: 17, lat1: 54 } as const;
/** 南海诸岛附图范围 */
export const SCS_BOUNDS = { lon0: 105, lon1: 123, lat0: 3, lat1: 23 } as const;

export type LonLat = readonly [number, number];

export interface MapBounds {
  readonly lon0: number;
  readonly lon1: number;
  readonly lat0: number;
  readonly lat1: number;
}

// ───────────────────────── 中国轮廓（示意） ─────────────────────────
/** 大陆轮廓，顺时针自漠河起 */
export const CHINA_MAINLAND: readonly LonLat[] = [
  [122.4, 53.5],
  [123.9, 53.5],
  [125.5, 53.1],
  [126.6, 52.8],
  [127.5, 50.2],
  [129.5, 49.4],
  [130.7, 48.9],
  [132.5, 47.9],
  [134.5, 48.3],
  [135.1, 48.5],
  [134.6, 47.4],
  [133.9, 46.5],
  [133.2, 45.6],
  [132.9, 45.0],
  [131.2, 44.0],
  [130.6, 42.9],
  [129.9, 42.9],
  [129.0, 42.4],
  [128.2, 42.0],
  [127.0, 41.8],
  [126.2, 41.1],
  [125.4, 40.6],
  [124.4, 40.1],
  [123.3, 39.7],
  [122.2, 39.3],
  [121.6, 38.9],
  [121.9, 39.6],
  [122.1, 40.5],
  [121.5, 40.9],
  [120.9, 40.7],
  [120.2, 40.1],
  [119.6, 39.9],
  [118.5, 39.1],
  [117.7, 39.0],
  [118.2, 38.2],
  [118.9, 37.8],
  [119.5, 37.2],
  [120.3, 37.7],
  [120.7, 37.8],
  [121.4, 37.5],
  [122.1, 37.4],
  [122.7, 37.2],
  [122.4, 36.9],
  [121.2, 36.5],
  [120.4, 36.1],
  [119.6, 35.4],
  [119.3, 35.0],
  [119.3, 34.7],
  [120.3, 34.2],
  [120.9, 33.0],
  [121.5, 32.2],
  [121.9, 31.7],
  [121.9, 30.9],
  [120.9, 30.3],
  [121.9, 29.9],
  [122.0, 29.2],
  [121.3, 28.4],
  [120.9, 28.0],
  [120.2, 27.2],
  [119.6, 26.0],
  [118.8, 25.2],
  [118.1, 24.4],
  [117.2, 23.6],
  [116.7, 23.3],
  [115.5, 22.7],
  [114.2, 22.3],
  [113.6, 22.6],
  [113.5, 22.1],
  [112.4, 21.7],
  [111.2, 21.5],
  [110.4, 21.2],
  [110.2, 20.3],
  [109.7, 20.9],
  [109.1, 21.5],
  [108.3, 21.6],
  [108.0, 21.5],
  [107.0, 21.9],
  [106.7, 22.0],
  [105.3, 23.3],
  [104.0, 22.6],
  [103.0, 22.5],
  [102.2, 22.4],
  [101.6, 21.2],
  [101.2, 21.5],
  [100.0, 21.5],
  [99.2, 22.1],
  [98.7, 24.0],
  [97.6, 24.0],
  [97.5, 25.5],
  [98.2, 26.5],
  [98.7, 27.6],
  [98.3, 28.2],
  [97.3, 28.2],
  [96.2, 29.0],
  [95.0, 29.0],
  [94.0, 28.6],
  [92.0, 27.8],
  [91.5, 27.9],
  [90.5, 28.0],
  [89.0, 27.3],
  [88.1, 27.9],
  [86.9, 27.9],
  [85.2, 28.3],
  [84.0, 28.8],
  [82.0, 30.2],
  [81.0, 30.4],
  [79.8, 30.9],
  [79.0, 32.0],
  [78.7, 33.5],
  [78.0, 34.6],
  [77.8, 35.5],
  [76.0, 35.8],
  [75.0, 36.8],
  [74.5, 37.2],
  [73.8, 38.5],
  [73.7, 39.4],
  [73.5, 39.4],
  [73.6, 40.5],
  [74.0, 41.0],
  [75.5, 40.5],
  [76.5, 41.0],
  [78.0, 41.2],
  [80.0, 42.2],
  [80.5, 43.0],
  [80.0, 44.0],
  [82.0, 45.2],
  [83.0, 46.0],
  [85.5, 47.0],
  [87.0, 49.1],
  [88.0, 48.3],
  [90.5, 47.5],
  [91.0, 46.5],
  [93.0, 45.0],
  [95.5, 44.3],
  [96.4, 42.7],
  [97.5, 42.7],
  [99.5, 42.6],
  [101.5, 42.5],
  [103.5, 41.9],
  [105.0, 41.6],
  [107.5, 42.4],
  [109.5, 43.0],
  [111.5, 43.8],
  [112.0, 45.0],
  [114.5, 45.5],
  [116.5, 46.5],
  [118.0, 47.8],
  [119.5, 48.0],
  [117.5, 49.5],
  [116.0, 50.0],
  [115.5, 51.0],
  [117.0, 51.7],
  [119.0, 52.5],
  [120.0, 52.6],
  [121.5, 53.3],
  [122.4, 53.5],
];

export const CHINA_TAIWAN: readonly LonLat[] = [
  [121.0, 25.3],
  [121.9, 25.0],
  [121.6, 24.0],
  [121.4, 23.0],
  [120.9, 22.0],
  [120.2, 22.6],
  [120.1, 23.5],
  [120.6, 24.5],
  [121.0, 25.3],
];

export const CHINA_HAINAN: readonly LonLat[] = [
  [108.6, 19.2],
  [109.5, 19.9],
  [110.6, 20.1],
  [111.0, 19.6],
  [110.5, 18.7],
  [109.6, 18.2],
  [108.7, 18.5],
  [108.6, 19.2],
];

export const CHINA_ISLANDS: readonly (readonly LonLat[])[] = [CHINA_TAIWAN, CHINA_HAINAN];

/** 南海诸岛（示意点） */
export const SCS_ISLANDS: readonly { id: string; name: string; lon: number; lat: number }[] = [
  { id: 'dongsha', name: '东沙群岛', lon: 116.7, lat: 20.7 },
  { id: 'xisha', name: '西沙群岛', lon: 112.3, lat: 16.8 },
  { id: 'zhongsha', name: '中沙群岛', lon: 114.4, lat: 15.8 },
  { id: 'nansha', name: '南沙群岛', lon: 114.3, lat: 9.5 },
  { id: 'huangyan', name: '黄岩岛', lon: 117.8, lat: 15.1 },
];

/** 南海断续线（示意，每段两个端点） */
export const SCS_DASHES: readonly (readonly [LonLat, LonLat])[] = [
  [[121.5, 21.5], [121.2, 19.5]],
  [[120.0, 17.5], [119.5, 15.5]],
  [[119.0, 13.0], [118.5, 11.0]],
  [[117.5, 8.5], [116.5, 6.5]],
  [[114.5, 4.5], [112.5, 3.8]],
  [[110.5, 4.5], [109.5, 6.5]],
  [[109.0, 9.0], [108.8, 11.0]],
  [[109.5, 13.5], [110.0, 15.5]],
  [[110.5, 17.0], [111.0, 18.5]],
];

function pointInRing(lon: number, lat: number, ring: readonly LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** 点是否落在 2D 轮廓内（大陆 + 台湾 + 海南） */
export function pointInChina(lon: number, lat: number): boolean {
  if (pointInRing(lon, lat, CHINA_MAINLAND)) return true;
  return CHINA_ISLANDS.some((ring) => pointInRing(lon, lat, ring));
}

// ───────────────────────── 场函数（与 3D _helpersB 逐行一致） ─────────────────────────
/** 粗略中国陆地掩膜（含台湾 / 海南 / 南海诸岛示意） */
export function inChina(lon: number, lat: number): boolean {
  if (lon < 73 || lon > 135 || lat < 18 || lat > 53.6) {
    // 海南
    if (lon > 108.5 && lon < 111.2 && lat > 18.1 && lat < 20.2) return true;
    // 台湾
    if (lon > 119.8 && lon < 122.1 && lat > 21.8 && lat < 25.4) return true;
    // 南海诸岛示意
    if (lon > 109 && lon < 118 && lat > 8 && lat < 18) {
      return valueNoise(lon * 0.4, lat * 0.5) > 0.78;
    }
    return false;
  }
  // 主体大陆轮廓：用几段边界近似
  const west = lon < 80 ? smoothstep(73, 80, lon) : 1;
  const northCut = lat > 48 ? 1 - smoothstep(48, 53.5, lat) * (lon < 120 ? 0.35 : 0.7) : 1;
  // 东北突出
  if (lon > 120 && lat > 40) {
    if (lon > 135 || lat > 53.5) return false;
    if (lon > 130 && lat < 42) return false;
  }
  // 西北收缩（塔里木以西）
  if (lon < 85 && lat > 40) {
    if (lat > 48 && lon < 87) return lon > 80;
  }
  // 西南缅甸边界收缩
  if (lon < 98 && lat < 28) {
    if (lon < 92 && lat < 26) return false;
    if (lon < 97 && lat < 22) return false;
  }
  // 东南海岸：大致 lon 随 lat 收束
  if (lon > 118 && lat < 30) {
    const coast = 122 + (30 - lat) * 0.05;
    if (lon > coast + 1.2) return false;
  }
  if (lon > 122 && lat < 38 && lat > 30) return false;
  return west * northCut > 0.15;
}

/** 示意 DEM：青藏高原 + 阶梯 + 山脉带 + 盆地凹陷 */
export function chinaElevM(lon: number, lat: number): number {
  if (!inChina(lon, lat) && !(lon > 105 && lon < 125 && lat > 18 && lat < 42)) {
    // 海域浅床
    return -80 - 40 * valueNoise(lon * 0.15, lat * 0.15);
  }
  let h = 120;
  // 第一阶梯：青藏高原
  const plateau = smoothstep(100, 88, lon) * smoothstep(27, 30, lat) * smoothstep(40, 35, lat);
  h += plateau * 4200;
  // 横断/昆仑/祁连
  h += 1800 * Math.exp(-(((lon - 98) / 5) ** 2 + ((lat - 32) / 4) ** 2));
  h += 1200 * Math.exp(-(((lon - 92) / 10) ** 2 + ((lat - 36) / 3) ** 2));
  // 秦岭（主脊 2600–3000m）
  const qinling = Math.exp(-(((lon - 108.5) / 8) ** 2 + ((lat - 33.7) / 0.38) ** 2));
  h += 2450 * qinling;
  // 黄土高原（塬、梁、峁起伏 1000–1500m）
  h += 1300 * Math.exp(-(((lon - 108.8) / 4.2) ** 2 + ((lat - 36.8) / 1.8) ** 2));
  // 第二阶梯：内蒙古高原 / 黄土高原 / 云贵
  h += 900 * smoothstep(110, 100, lon) * smoothstep(32, 42, lat) * (1 - plateau);
  h += 1100 * Math.exp(-(((lon - 105) / 6) ** 2 + ((lat - 26) / 4) ** 2));
  // 大兴安岭—太行—巫山—雪峰
  const ridge =
    Math.exp(-(((lon - 122) / 3) ** 2 + ((lat - 48) / 5) ** 2)) * 900 +
    Math.exp(-(((lon - 113) / 2.2) ** 2 + ((lat - 38) / 5) ** 2)) * 1100 +
    Math.exp(-(((lon - 110) / 2.5) ** 2 + ((lat - 30) / 4) ** 2)) * 1000 +
    Math.exp(-(((lon - 110) / 3) ** 2 + ((lat - 27) / 3) ** 2)) * 900;
  h += ridge;
  // 盆地凹陷：四川、塔里木、准噶尔
  h -= 900 * Math.exp(-(((lon - 105) / 3.5) ** 2 + ((lat - 30.5) / 2.2) ** 2));
  h -= 700 * Math.exp(-(((lon - 82) / 6) ** 2 + ((lat - 39) / 3) ** 2)) * plateau;
  h -= 500 * Math.exp(-(((lon - 86) / 5) ** 2 + ((lat - 45) / 3) ** 2));
  // 东部平原
  const eastPlain = smoothstep(105, 118, lon) * smoothstep(22, 42, lat);
  const plainGate = 1 - 0.85 * Math.exp(-(((lat - 33.7) / 1.1) ** 2));
  h = lerp(h, 80 + 60 * valueNoise(lon * 0.3, lat * 0.3), eastPlain * 0.72 * plainGate);
  // 台湾中央山脉 / 海南五指
  if (lon > 120 && lon < 122 && lat > 22 && lat > 21.8 && lat < 25.4) {
    h += 2800 * Math.exp(-(((lon - 121) / 0.4) ** 2 + ((lat - 23.5) / 1.2) ** 2));
  }
  if (lon > 109 && lon < 111 && lat > 18.5 && lat < 19.8) {
    h += 900 * Math.exp(-(((lon - 109.7) / 0.4) ** 2 + ((lat - 19) / 0.4) ** 2));
  }
  h += (fbm(lon * 0.35, lat * 0.35) - 0.45) * 280;
  return clamp(h, -120, 5800);
}

/** 1 月平均气温示意（℃）：北冷南暖，青藏更冷，大致 0°C ≈ 秦岭—淮河 */
export function janTempC(lon: number, lat: number): number {
  const elev = Math.max(0, chinaElevM(lon, lat));
  // 实测锚点：漠河 -28、哈尔滨 -18、北京 -5、西安 0、武汉 3、广州 13、海口 18
  const anchors: readonly (readonly [number, number])[] = [
    [53, -28],
    [45.8, -18],
    [39.9, -5],
    [34.3, 0],
    [30.6, 3],
    [23.1, 13],
    [20, 18],
    [16.8, 21],
  ];
  let t: number;
  if (lat >= anchors[0][0]) {
    t = anchors[0][1] + (lat - anchors[0][0]) * ((anchors[0][1] - anchors[1][1]) / (anchors[0][0] - anchors[1][0]));
  } else if (lat <= anchors[anchors.length - 1][0]) {
    const a = anchors[anchors.length - 2];
    const b = anchors[anchors.length - 1];
    t = b[1] + (lat - b[0]) * ((b[1] - a[1]) / (b[0] - a[0]));
  } else {
    t = anchors[anchors.length - 1][1];
    for (let i = 0; i < anchors.length - 1; i += 1) {
      const a = anchors[i];
      const b = anchors[i + 1];
      if (lat <= a[0] && lat >= b[0]) {
        t = a[1] + ((lat - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
        break;
      }
    }
  }
  // 0°C 等温线沿秦岭—淮河由西向东略向南弯
  t -= 2.1 * smoothstep(110, 120, lon) * smoothstep(30.8, 33.2, lat) * (1 - smoothstep(34.5, 37, lat));
  // 仅青藏、横断等西部高地启用气温直减，避免影响秦岭—淮河与低海拔城市
  const highland =
    smoothstep(1200, 3000, elev) * smoothstep(104, 100, lon) * smoothstep(26, 29, lat);
  t -= (highland * Math.max(0, elev - 1500)) / 330;
  return t + (valueNoise(lon * 0.2, lat * 0.2) - 0.5) * 0.8;
}

/** 7 月平均气温示意（℃）：全国高温，青藏仍冷 */
export function julTempC(lon: number, lat: number): number {
  const elev = Math.max(0, chinaElevM(lon, lat));
  let t = 30 - Math.abs(lat - 28) * 0.12;
  const highland = smoothstep(1000, 2600, elev);
  t -= (highland * Math.max(0, elev - 1000)) / 190;
  if (lon < 100 && lat > 30) t -= 2;
  if (lat > 45) t -= 3;
  return t + (valueNoise(lon * 0.18 + 3, lat * 0.18) - 0.5) * 0.8;
}

/** 按月取气温（1/7 月为实测月，4/10 月为过渡插值） */
export function tempAt(month: number, lon: number, lat: number): number {
  const m = month <= 3 || month >= 11 ? 1 : month >= 5 && month <= 9 ? 7 : month;
  if (m === 1) return janTempC(lon, lat);
  if (m === 7) return julTempC(lon, lat);
  const t = smoothstep(1, 7, m);
  return lerp(janTempC(lon, lat), julTempC(lon, lat), t);
}

/** 在纬向控制点表上线性插值经度 */
function lonAtLat(table: readonly (readonly [number, number])[], lat: number): number {
  if (lat >= table[0][0]) return table[0][1];
  for (let i = 0; i < table.length - 1; i += 1) {
    const [lat0, lon0] = table[i];
    const [lat1, lon1] = table[i + 1];
    if (lat <= lat0 && lat >= lat1) {
      const t = (lat0 - lat) / Math.max(1e-6, lat0 - lat1);
      return lon0 + (lon1 - lon0) * t;
    }
  }
  return table[table.length - 1][1];
}

/** 800mm 与 400mm 年等降水量线的东西位置（沿真实秦岭—淮河、大兴安岭—长城） */
const RAIN_800_LON: readonly (readonly [number, number])[] = [
  [50, 130],
  [46, 127],
  [42, 120],
  [38, 115],
  [34, 111.5],
  [32, 112.5],
  [30, 104.5],
  [26, 109],
  [22, 109],
  [18, 107],
];

const RAIN_400_LON: readonly (readonly [number, number])[] = [
  [50, 121],
  [46, 116.5],
  [42, 111.5],
  [38, 107],
  [34, 103.5],
  [32, 101],
  [30, 99],
  [26, 101],
  [22, 100.5],
  [18, 99],
];

/** 年降水量示意（mm） */
export function annualRainMm(lon: number, lat: number): number {
  const lon800 = lonAtLat(RAIN_800_LON, lat);
  const lon400 = lonAtLat(RAIN_400_LON, lat);
  let r: number;
  if (lon >= lon800) {
    const grad = 190 - 120 * smoothstep(24, 30, lat) - 20 * smoothstep(30, 42, lat);
    r = 800 + (lon - lon800) * grad;
  } else if (lon >= lon400) {
    const t = clamp((lon - lon400) / Math.max(1e-6, lon800 - lon400), 0, 1);
    r = 400 + 400 * (t ** 2.2);
  } else {
    const scale = 9 + 4 * smoothstep(25, 40, lat);
    r = 400 * Math.exp(-(lon400 - lon) / scale);
  }
  // 东南沿海、海南岛与四川盆地局地增强
  r += 120 * Math.exp(-(((lon - 113) / 8) ** 2 + ((lat - 23) / 5) ** 2));
  r += 430 * Math.exp(-(((lon - 110) / 2.4) ** 2 + ((lat - 19.5) / 1.8) ** 2));
  r += 250 * Math.exp(-(((lon - 104.5) / 2) ** 2 + ((lat - 30) / 2.5) ** 2));
  // 西南季风与青藏高原南部河谷
  r += 700 * Math.exp(-(((lon - 99) / 8.5) ** 2 + ((lat - 26) / 2.5) ** 2));
  r += 330 * Math.exp(-(((lon - 93) / 3) ** 2 + ((lat - 29.5) / 3) ** 2));
  // 华北、东北局地少雨
  r -= 150 * Math.exp(-(((lon - 116.5) / 3.5) ** 2 + ((lat - 40) / 3.5) ** 2));
  r -= 220 * Math.exp(-(((lon - 127) / 7) ** 2 + ((lat - 45) / 5) ** 2));
  return clamp(r + (fbm(lon * 0.2, lat * 0.2) - 0.5) * 90, 15, 2800);
}

// ───────────────────────── 城市与秦岭—淮河 ─────────────────────────
export interface ChinaCity {
  readonly id: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
}

/** 与 3D CHINA_LABELS 完全一致 */
export const CHINA_LABELS: readonly ChinaCity[] = [
  { id: 'bj', name: '北京', lon: 116.4, lat: 39.9 },
  { id: 'sh', name: '上海', lon: 121.5, lat: 31.2 },
  { id: 'gz', name: '广州', lon: 113.3, lat: 23.1 },
  { id: 'wh', name: '武汉', lon: 114.3, lat: 30.6 },
  { id: 'cd', name: '成都', lon: 104.1, lat: 30.7 },
  { id: 'ls', name: '拉萨', lon: 91.1, lat: 29.7 },
  { id: 'wlmq', name: '乌鲁木齐', lon: 87.6, lat: 43.8 },
  { id: 'heb', name: '哈尔滨', lon: 126.6, lat: 45.8 },
  { id: 'hk', name: '海口', lon: 110.3, lat: 20.0 },
  { id: 'xa', name: '西安', lon: 108.9, lat: 34.3 },
];

/** 气温课额外用到的城市 */
export const CLIMATE_CITIES: readonly ChinaCity[] = [
  { id: 'mohe', name: '漠河', lon: 122.5, lat: 53.0 },
  { id: 'sansha', name: '三沙', lon: 112.3, lat: 16.8 },
  { id: 'qqhr', name: '齐齐哈尔', lon: 123.9, lat: 47.3 },
  { id: 'tlp', name: '吐鲁番', lon: 89.2, lat: 42.9 },
  { id: 'wdl', name: '五道梁', lon: 93.1, lat: 35.2 },
  { id: 'kunming', name: '昆明', lon: 102.7, lat: 25.0 },
];

/** 秦岭—淮河一线（与 3D QINLING_HUAIHE 完全一致） */
export const QINLING_HUAIHE: readonly LonLat[] = [
  [104.5, 34.2],
  [108, 34.0],
  [110.5, 33.6],
  [113, 33.0],
  [115.5, 32.8],
  [118, 32.5],
  [120.5, 32.2],
];

/** 400mm 年等降水量线（东北—西南走向，示意） */
export const ISO_RAIN_400: readonly LonLat[] = [
  [121.0, 50.0],
  [119.7, 47.5],
  [118.0, 45.0],
  [115.8, 43.0],
  [113.2, 41.5],
  [110.8, 39.5],
  [108.2, 37.5],
  [105.8, 35.5],
  [103.5, 34.0],
  [101.0, 32.0],
  [99.0, 30.0],
  [100.0, 28.0],
  [101.0, 26.0],
  [101.8, 24.0],
  [100.5, 22.0],
  [99.5, 19.0],
];

// ───────────────────────── 气温分级与温度带 ─────────────────────────
export interface BandSpec {
  readonly value: number;
  readonly color: string;
  readonly label: string;
}

/** 1 月气温分级（课本图 2.6 口径） */
export const JAN_BANDS: readonly BandSpec[] = [
  { value: -24, color: '#274c86', label: '≤ −24℃' },
  { value: -18, color: '#3a6aa8', label: '−24 ~ −18℃' },
  { value: -12, color: '#5589bd', label: '−18 ~ −12℃' },
  { value: -6, color: '#7fabd2', label: '−12 ~ −6℃' },
  { value: 0, color: '#b5d3e2', label: '−6 ~ 0℃' },
  { value: 6, color: '#e3e6c2', label: '0 ~ 6℃' },
  { value: 12, color: '#f2dd9c', label: '6 ~ 12℃' },
  { value: 18, color: '#eeb877', label: '12 ~ 18℃' },
  { value: 24, color: '#e08a58', label: '≥ 18℃' },
];

/** 7 月气温分级（课本图 2.7 口径） */
export const JUL_BANDS: readonly BandSpec[] = [
  { value: 8, color: '#3a6aa8', label: '≤ 8℃' },
  { value: 16, color: '#7fabd2', label: '8 ~ 16℃' },
  { value: 20, color: '#e3e6c2', label: '16 ~ 20℃' },
  { value: 24, color: '#f2dd9c', label: '20 ~ 24℃' },
  { value: 28, color: '#eeb877', label: '24 ~ 28℃' },
  { value: 32, color: '#e08a58', label: '≥ 28℃' },
];

export function tempBands(month: number): readonly BandSpec[] {
  return month === 7 ? JUL_BANDS : JAN_BANDS;
}

export type TempZoneKey = 'tropical' | 'subtropical' | 'warm' | 'mid' | 'cold' | 'plateau';

export interface TempZone {
  readonly key: TempZoneKey;
  readonly name: string;
  readonly color: string;
  readonly accumulated: string;
  readonly note: string;
  readonly ring: readonly LonLat[];
}

/** 五个温度带 + 青藏高原区（示意边界） */
export const TEMP_ZONES: readonly TempZone[] = [
  {
    key: 'cold',
    name: '寒温带',
    color: '#3a6aa8',
    accumulated: '＜1600℃',
    note: '只在黑龙江省北部，冬季漫长严寒',
    ring: [
      [121.0, 53.6],
      [126.5, 53.6],
      [126.5, 50.4],
      [123.0, 50.0],
      [120.5, 50.6],
      [121.0, 53.6],
    ],
  },
  {
    key: 'mid',
    name: '中温带',
    color: '#7fb0cf',
    accumulated: '1600 ~ 3400℃',
    note: '东北、内蒙古和新疆北部，冬季寒冷',
    ring: [
      [73.0, 49.0],
      [87.0, 49.5],
      [96.0, 46.0],
      [110.0, 44.5],
      [118.0, 45.5],
      [124.0, 50.0],
      [127.0, 50.5],
      [134.0, 48.5],
      [131.0, 42.5],
      [121.0, 40.5],
      [117.0, 41.5],
      [110.0, 41.5],
      [104.0, 42.5],
      [96.0, 42.5],
      [88.0, 44.0],
      [80.0, 42.5],
      [73.5, 40.5],
      [73.0, 49.0],
    ],
  },
  {
    key: 'warm',
    name: '暖温带',
    color: '#f0cf85',
    accumulated: '3400 ~ 4500℃',
    note: '华北平原、黄土高原和塔里木盆地',
    ring: [
      [73.5, 40.5],
      [80.0, 42.5],
      [88.0, 44.0],
      [96.0, 42.5],
      [104.0, 42.5],
      [110.0, 41.5],
      [117.0, 41.5],
      [121.0, 40.5],
      [122.5, 37.0],
      [119.5, 34.5],
      [115.5, 32.8],
      [110.5, 33.6],
      [104.5, 34.2],
      [100.0, 33.5],
      [95.0, 36.0],
      [88.0, 37.5],
      [78.0, 36.5],
      [73.5, 38.5],
      [73.5, 40.5],
    ],
  },
  {
    key: 'subtropical',
    name: '亚热带',
    color: '#8cc07a',
    accumulated: '4500 ~ 8000℃',
    note: '秦岭—淮河以南的广大地区',
    ring: [
      [98.0, 28.0],
      [104.5, 34.2],
      [110.5, 33.6],
      [115.5, 32.8],
      [119.5, 34.5],
      [122.5, 31.0],
      [121.5, 28.0],
      [118.5, 24.5],
      [114.0, 22.3],
      [110.0, 21.0],
      [106.5, 22.0],
      [101.0, 21.5],
      [98.0, 24.0],
      [98.0, 28.0],
    ],
  },
  {
    key: 'tropical',
    name: '热带',
    color: '#e88a58',
    accumulated: '＞8000℃',
    note: '海南岛、雷州半岛、云南南部和台湾南部',
    ring: [
      [98.0, 24.0],
      [101.0, 21.5],
      [106.5, 22.0],
      [110.0, 21.0],
      [114.0, 22.3],
      [118.5, 24.5],
      [121.0, 22.0],
      [120.9, 21.8],
      [112.0, 21.6],
      [111.0, 18.0],
      [108.5, 18.2],
      [106.0, 21.0],
      [100.0, 21.0],
      [98.0, 24.0],
    ],
  },
  {
    key: 'plateau',
    name: '青藏高原区',
    color: '#c9c9cf',
    accumulated: '＜2000℃',
    note: '海拔高、气温低，是独特的高原气候区',
    ring: [
      [78.0, 36.5],
      [88.0, 37.5],
      [95.0, 36.0],
      [100.0, 33.5],
      [102.5, 30.5],
      [100.0, 28.0],
      [98.0, 28.0],
      [95.0, 28.5],
      [88.0, 27.5],
      [82.0, 29.5],
      [78.5, 32.5],
      [78.0, 36.5],
    ],
  },
];

/** 某地所属温度带（先用边界环，再按海拔兜底） */
export function tempZoneAt(lon: number, lat: number): TempZone {
  const order: readonly TempZoneKey[] = ['plateau', 'cold', 'tropical', 'mid', 'warm', 'subtropical'];
  for (const key of order) {
    const zone = TEMP_ZONES.find((item) => item.key === key);
    if (zone && pointInRing(lon, lat, zone.ring)) return zone;
  }
  if (chinaElevM(lon, lat) > 3200) return TEMP_ZONES.find((z) => z.key === 'plateau')!;
  return TEMP_ZONES.find((z) => z.key === 'warm')!;
}

// ───────────────────────── 降水与干湿区 ─────────────────────────
/** 年降水量分级（mm） */
export const RAIN_BANDS: readonly BandSpec[] = [
  { value: 200, color: '#d9bd86', label: '＜200mm 干旱区' },
  { value: 400, color: '#cfd08c', label: '200 ~ 400mm 半干旱区' },
  { value: 800, color: '#9fc97e', label: '400 ~ 800mm 半湿润区' },
  { value: 1600, color: '#5aa56c', label: '800 ~ 1600mm 湿润区' },
];
export const RAIN_BASE_COLOR = '#e6cfa0';

export type DryWetKey = 'humid' | 'semiHumid' | 'semiArid' | 'arid';

export interface DryWetZone {
  readonly key: DryWetKey;
  readonly name: string;
  readonly range: string;
  readonly color: string;
  readonly note: string;
}

export const DRY_WET_ZONES: readonly DryWetZone[] = [
  { key: 'humid', name: '湿润区', range: '年降水量 ＞800mm', color: '#5aa56c', note: '东南部广大地区，森林和农田为主' },
  { key: 'semiHumid', name: '半湿润区', range: '400 ~ 800mm', color: '#9fc97e', note: '东北平原、华北平原、黄土高原南部' },
  { key: 'semiArid', name: '半干旱区', range: '200 ~ 400mm', color: '#cfd08c', note: '内蒙古高原东部、黄土高原北部、青藏高原东南部' },
  { key: 'arid', name: '干旱区', range: '＜200mm', color: '#d9bd86', note: '西北内陆，荒漠和绿洲' },
];

export function dryWetAt(lon: number, lat: number): DryWetZone {
  const rain = annualRainMm(lon, lat);
  if (rain >= 800) return DRY_WET_ZONES[0];
  if (rain >= 400) return DRY_WET_ZONES[1];
  if (rain >= 200) return DRY_WET_ZONES[2];
  return DRY_WET_ZONES[3];
}

// ───────────────────────── 季风与雨带 ─────────────────────────
export type MonsoonSeason = 'winter' | 'summer';

export function seasonOfMonth(month: number): MonsoonSeason {
  const m = ((Math.round(month) - 1) % 12) + 1;
  return m <= 3 || m >= 11 ? 'winter' : 'summer';
}

/** 雨带中心纬度随月份推移（教学口径） */
export function rainBeltLat(month: number): number {
  const m = ((Math.round(month) - 1) % 12) + 1;
  const table = [20, 21, 23, 25, 27, 29, 33, 34, 30, 26, 22, 20];
  return table[m - 1];
}

/** 雨带到达的典型地区（教学口径） */
export function rainBeltName(month: number): string {
  const m = ((Math.round(month) - 1) % 12) + 1;
  if (m <= 3 || m >= 11) return '冬季 · 雨带退出大陆';
  if (m === 4) return '华南前汛期';
  if (m === 5) return '华南 → 南岭';
  if (m === 6) return '长江中下游 · 梅雨';
  if (m === 7) return '华北、东北 · 雨季';
  if (m === 8) return '华北、东北 · 雨季';
  if (m === 9) return '雨带南撤 · 华西秋雨';
  return '雨带退到华南';
}

export interface WindVec {
  /** 经度方向分量（东为正） */
  readonly dx: number;
  /** 纬度方向分量（北为正） */
  readonly dy: number;
  readonly label: string;
}

/**
 * 近地面风向（示意）。
 * 冬季：西北季风（北方）+ 东北季风（东部沿海以南）；夏季：东南季风（太平洋）+ 西南季风（印度洋）。
 * 方向表示“风吹向哪里”。
 */
export function monsoonWind(lon: number, lat: number, season: MonsoonSeason): WindVec {
  if (season === 'winter') {
    if (lat < 32 && lon > 108) {
      return { dx: -0.45, dy: -0.55, label: '东北季风' };
    }
    return { dx: 0.35, dy: -0.6, label: '西北季风' };
  }
  if (lon < 105) {
    return { dx: 0.45, dy: 0.42, label: '西南季风' };
  }
  return { dx: -0.35, dy: 0.52, label: '东南季风' };
}

/** 冬夏季风源地（示意） */
export const MONSOON_SOURCES: readonly {
  id: string;
  season: MonsoonSeason;
  name: string;
  lon: number;
  lat: number;
  note: string;
}[] = [
  { id: 'mongolia', season: 'winter', name: '蒙古—西伯利亚', lon: 105, lat: 50, note: '冬季风源地 · 寒冷干燥' },
  { id: 'pacific', season: 'summer', name: '太平洋', lon: 132, lat: 22, note: '东南季风源地 · 温暖湿润' },
  { id: 'indian', season: 'summer', name: '印度洋', lon: 92, lat: 12, note: '西南季风源地 · 温暖湿润' },
];

/** 季风区与非季风区分界线（示意，大兴安岭—阴山—贺兰山—巴颜喀拉—冈底斯山） */
export const MONSOON_BOUNDARY: readonly LonLat[] = [
  [122.5, 51.5],
  [120.0, 48.0],
  [116.5, 44.0],
  [112.0, 41.5],
  [108.0, 39.5],
  [106.0, 37.5],
  [102.0, 35.5],
  [98.0, 33.5],
  [94.0, 31.5],
  [88.0, 30.5],
  [82.0, 30.5],
  [79.0, 31.5],
];

/** 四地各月降水量（mm，教学示意，量级取自教材气候图） */
export const MONTHLY_RAIN: readonly { id: string; name: string; lon: number; lat: number; values: readonly number[] }[] = [
  { id: 'gz', name: '广州', lon: 113.3, lat: 23.1, values: [48, 70, 98, 180, 280, 300, 270, 250, 190, 80, 45, 35] },
  { id: 'wh', name: '武汉', lon: 114.3, lat: 30.6, values: [50, 65, 105, 135, 190, 220, 210, 120, 80, 70, 50, 30] },
  { id: 'bj', name: '北京', lon: 116.4, lat: 39.9, values: [3, 6, 10, 22, 35, 70, 190, 145, 45, 20, 10, 3] },
  { id: 'tlp', name: '吐鲁番', lon: 89.2, lat: 42.9, values: [1, 1, 2, 4, 7, 10, 12, 8, 4, 2, 1, 1] },
];

export const MONTH_NAMES = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'] as const;

/** 全国年降水量年际变化（1956—2022，示意）：围绕多年平均波动，标注典型旱涝年 */
export const ANNUAL_RAIN_SERIES: readonly { year: number; mm: number; tag?: '涝' | '旱' }[] = (() => {
  const out: { year: number; mm: number; tag?: '涝' | '旱' }[] = [];
  for (let year = 1956; year <= 2022; year += 1) {
    const base = 650 + 55 * Math.sin((year - 1956) * 0.9) + 40 * Math.sin((year - 1956) * 0.37 + 1.3);
    const jitter = (hash2(year, 7) - 0.5) * 110;
    const mm = Math.round((base + jitter) / 5) * 5;
    out.push({ year, mm });
  }
  const mark = (year: number, tag: '涝' | '旱', delta: number) => {
    const item = out.find((row) => row.year === year);
    if (item) {
      item.mm = item.mm + delta;
      item.tag = tag;
    }
  };
  mark(1959, '旱', -140);
  mark(1963, '涝', 130);
  mark(1972, '旱', -120);
  mark(1998, '涝', 150);
  mark(2010, '涝', 110);
  mark(2022, '旱', -130);
  return out;
})();

// ───────────────────────── 河流与湖泊 ─────────────────────────
export interface RiverSpec {
  readonly id: string;
  readonly name: string;
  readonly kind: '外流河' | '内流河';
  readonly sea: string;
  readonly width: number;
  readonly pts: readonly LonLat[];
  readonly lengthKm: number;
}

/** 主要河流（示意走向；长江/黄河/塔里木河与 3D 场景控制点完全一致） */
export const RIVERS: readonly RiverSpec[] = [
  {
    id: 'changjiang',
    name: '长江',
    kind: '外流河',
    sea: '东海',
    width: 5,
    lengthKm: 6300,
    pts: [
      [90.5, 33.5],
      [94, 32.5],
      [98, 31],
      [102, 30],
      [104.5, 29.5],
      [106.5, 29.6],
      [111, 30.7],
      [112.2, 30.3],
      [114.3, 30.5],
      [116, 30.0],
      [118.8, 32.0],
      [121.5, 31.4],
    ],
  },
  {
    id: 'huanghe',
    name: '黄河',
    kind: '外流河',
    sea: '渤海',
    width: 4,
    lengthKm: 5464,
    pts: [
      [96, 35],
      [100, 36.5],
      [103, 37.5],
      [106, 39],
      [110, 40.5],
      [111.5, 39],
      [110.5, 35.5],
      [113, 35],
      [115, 35.2],
      [117, 37],
      [119, 37.5],
    ],
  },
  {
    id: 'tarim',
    name: '塔里木河',
    kind: '内流河',
    sea: '台特玛湖',
    width: 2.4,
    lengthKm: 2179,
    pts: [
      [80, 38],
      [82, 39],
      [84, 40],
      [86, 40.5],
      [88, 40.2],
    ],
  },
  {
    id: 'zhujiang',
    name: '珠江',
    kind: '外流河',
    sea: '南海',
    width: 3.4,
    lengthKm: 2214,
    pts: [
      [104.5, 25.2],
      [107, 24.5],
      [109.5, 23.5],
      [111.5, 23.2],
      [113.5, 22.9],
    ],
  },
  {
    id: 'heilongjiang',
    name: '黑龙江',
    kind: '外流河',
    sea: '鄂霍次克海',
    width: 3.4,
    lengthKm: 4440,
    pts: [
      [116.5, 49.5],
      [119.5, 50.5],
      [122.5, 52.5],
      [126.5, 51.5],
      [129.5, 49.5],
      [132.5, 48.0],
      [135.0, 48.4],
    ],
  },
  {
    id: 'liaohe',
    name: '辽河',
    kind: '外流河',
    sea: '渤海',
    width: 2.2,
    lengthKm: 1345,
    pts: [
      [123.5, 43.0],
      [123.0, 41.5],
      [122.2, 40.8],
      [121.8, 40.6],
    ],
  },
  {
    id: 'haihe',
    name: '海河',
    kind: '外流河',
    sea: '渤海',
    width: 2.2,
    lengthKm: 1090,
    pts: [
      [113.5, 39.5],
      [115.0, 39.2],
      [116.8, 39.1],
      [117.7, 39.0],
    ],
  },
  {
    id: 'huaihe',
    name: '淮河',
    kind: '外流河',
    sea: '黄海',
    width: 2.4,
    lengthKm: 1000,
    pts: [
      [114.0, 32.4],
      [116.0, 32.6],
      [117.5, 32.9],
      [118.8, 33.3],
      [119.8, 34.0],
    ],
  },
  {
    id: 'yaluzangbu',
    name: '雅鲁藏布江',
    kind: '外流河',
    sea: '印度洋',
    width: 2.6,
    lengthKm: 2057,
    pts: [
      [82.0, 30.5],
      [86.0, 29.3],
      [90.0, 29.3],
      [94.5, 29.5],
      [95.5, 28.5],
    ],
  },
  {
    id: 'nujiang',
    name: '怒江',
    kind: '外流河',
    sea: '印度洋',
    width: 2,
    lengthKm: 2013,
    pts: [
      [92.0, 32.0],
      [96.0, 29.5],
      [98.5, 26.5],
      [98.8, 24.5],
    ],
  },
  {
    id: 'lancangjiang',
    name: '澜沧江',
    kind: '外流河',
    sea: '南海',
    width: 2.2,
    lengthKm: 2161,
    pts: [
      [94.0, 33.0],
      [97.5, 30.5],
      [99.5, 27.0],
      [100.5, 23.5],
      [100.8, 21.5],
    ],
  },
  {
    id: 'heihunei',
    name: '额尔齐斯河',
    kind: '外流河',
    sea: '北冰洋',
    width: 2,
    lengthKm: 4248,
    pts: [
      [87.5, 47.8],
      [89.5, 47.5],
      [87.0, 48.5],
      [85.5, 49.0],
    ],
  },
];

/** 外流区与内流区分界线（示意） */
export const EXTERNAL_INTERNAL_BOUNDARY: readonly LonLat[] = [
  [121.5, 51.5],
  [119.0, 47.5],
  [116.0, 43.5],
  [112.0, 41.0],
  [107.5, 39.0],
  [103.0, 37.5],
  [98.0, 36.0],
  [92.0, 35.0],
  [86.0, 35.5],
  [80.0, 36.5],
  [76.0, 37.5],
];

/** 湖泊（示意） */
export const LAKES: readonly {
  id: string;
  name: string;
  lon: number;
  lat: number;
  fresh: boolean;
  rx: number;
  ry: number;
  note: string;
}[] = [
  { id: 'poyang', name: '鄱阳湖', lon: 116.2, lat: 30.1, fresh: true, rx: 9, ry: 6, note: '我国最大淡水湖，吞吐型' },
  { id: 'dongting', name: '洞庭湖', lon: 112.4, lat: 29.3, fresh: true, rx: 8, ry: 5, note: '吞吐型淡水湖' },
  { id: 'taihu', name: '太湖', lon: 120.2, lat: 31.2, fresh: true, rx: 5, ry: 4, note: '长江三角洲淡水湖' },
  { id: 'hongze', name: '洪泽湖', lon: 118.6, lat: 33.3, fresh: true, rx: 5, ry: 4, note: '南水北调东线湖泊' },
  { id: 'qinghai', name: '青海湖', lon: 100.2, lat: 37.0, fresh: false, rx: 11, ry: 7, note: '我国最大湖泊（咸水湖）' },
  { id: 'namtso', name: '纳木错', lon: 90.6, lat: 30.7, fresh: false, rx: 6, ry: 4, note: '青藏高原咸水湖' },
  { id: 'bosten', name: '博斯腾湖', lon: 87.0, lat: 41.9, fresh: false, rx: 5, ry: 3, note: '内流区湖泊' },
];

/** 长江 / 黄河纵剖面：[距源头里程 km, 海拔 m]（示意，里程按教材上中下游分段） */
export interface RiverProfile {
  readonly id: 'changjiang' | 'huanghe';
  readonly name: string;
  readonly source: string;
  readonly mouth: string;
  readonly totalKm: number;
  readonly points: readonly (readonly [number, number])[];
  readonly marks: readonly { km: number; name: string; note: string }[];
  readonly reaches: readonly { name: string; fromKm: number; toKm: number; note: string; color: string }[];
}

export const RIVER_PROFILES: readonly RiverProfile[] = [
  {
    id: 'changjiang',
    name: '长江',
    source: '唐古拉山脉主峰各拉丹冬峰',
    mouth: '东海',
    totalKm: 6300,
    points: [
      [0, 5400],
      [500, 4950],
      [1000, 4300],
      [1500, 3600],
      [2000, 2700],
      [2500, 1800],
      [3000, 1100],
      [3400, 320],
      [3800, 190],
      [4200, 130],
      [4500, 80],
      [5000, 45],
      [5400, 20],
      [5900, 8],
      [6300, 0],
    ],
    marks: [
      { km: 0, name: '各拉丹冬峰', note: '长江源头，海拔约 5400 米' },
      { km: 1500, name: '玉树', note: '通天河与金沙江分界' },
      { km: 3400, name: '宜宾', note: '金沙江与岷江汇合，始称长江' },
      { km: 4500, name: '宜昌（三峡）', note: '上游与中游分界 · 三峡水电站' },
      { km: 5400, name: '湖口', note: '中游与下游分界' },
      { km: 6300, name: '入海口', note: '注入东海' },
    ],
    reaches: [
      { name: '上游', fromKm: 0, toKm: 4500, note: '落差大、水能丰富、多峡谷', color: '#2b67a3' },
      { name: '中游', fromKm: 4500, toKm: 5400, note: '河道弯曲、湖泊众多、易洪涝', color: '#3d7a4f' },
      { name: '下游', fromKm: 5400, toKm: 6300, note: '江阔水深、航运便利', color: '#c9771a' },
    ],
  },
  {
    id: 'huanghe',
    name: '黄河',
    source: '巴颜喀拉山脉',
    mouth: '渤海',
    totalKm: 5464,
    points: [
      [0, 4800],
      [300, 4300],
      [600, 3900],
      [900, 3400],
      [1300, 2600],
      [1700, 1900],
      [2100, 1400],
      [2500, 1050],
      [2900, 950],
      [3472, 1000],
      [3800, 780],
      [4100, 560],
      [4400, 330],
      [4668, 120],
      [5000, 75],
      [5464, 20],
    ],
    marks: [
      { km: 0, name: '巴颜喀拉山', note: '黄河源头' },
      { km: 1700, name: '兰州', note: '上游水能开发' },
      { km: 3472, name: '河口镇', note: '上游与中游分界' },
      { km: 4100, name: '黄土高原', note: '中游流经黄土高原，泥沙多' },
      { km: 4668, name: '桃花峪', note: '中游与下游分界' },
      { km: 5464, name: '入海口', note: '注入渤海' },
    ],
    reaches: [
      { name: '上游', fromKm: 0, toKm: 3472, note: '水清、落差大、水能集中', color: '#2b67a3' },
      { name: '中游', fromKm: 3472, toKm: 4668, note: '流经黄土高原，含沙量大', color: '#c9771a' },
      { name: '下游', fromKm: 4668, toKm: 5464, note: '地上河、易决口泛滥', color: '#b23a38' },
    ],
  },
];

/** 三峡水利枢纽（示意数据） */
export const THREE_GORGES = {
  name: '三峡水电站',
  lon: 111.0,
  lat: 30.7,
  damHeightM: 185,
  installedMw: 22500,
  note: '世界上装机容量最大的水电站，具有防洪、发电、航运等功能',
} as const;

/** 地上河横剖面参数（黄河下游开封段，示意） */
export const HANGING_RIVER = {
  name: '黄河下游“地上河”',
  bedAboveGroundM: 4,
  leveeHeightM: 14,
  riverWidthM: 600,
  note: '中游带来的泥沙在下游平原沉积，河床逐年抬高，形成河床高于两岸地面的“悬河”',
} as const;

/** 凌汛河段（示意） */
export const ICE_FLOOD_SEGMENTS: readonly {
  id: string;
  name: string;
  from: LonLat;
  to: LonLat;
  months: readonly number[];
  note: string;
}[] = [
  {
    id: 'hetao',
    name: '宁夏—内蒙古河套段',
    from: [106.3, 38.5],
    to: [111.2, 40.6],
    months: [11, 12, 3],
    note: '河流由低纬流向高纬：初冬下游先结冰、初春上游先解冻，冰凌堵塞河道',
  },
  {
    id: 'shandong',
    name: '山东下游段',
    from: [116.5, 36.2],
    to: [118.9, 37.8],
    months: [12, 1, 3],
    note: '由西南流向东北，同样会出现凌汛',
  },
];

/** 河流课堂要点 */
export const RIVER_NOTES: readonly { id: string; title: string; text: string }[] = [
  { id: 'exin', title: '外流河与内流河', text: '最终流入海洋的是外流河，分布在东部季风区；最终没有流入海洋的是内流河，主要在西北内陆。' },
  { id: 'lake', title: '湖泊有咸有淡', text: '外流湖有河流流出，湖水不断交换，含盐少，是淡水湖；内流湖只有河水注入，水分主要靠蒸发带走，盐分积累成咸水湖。' },
  { id: 'gold', title: '黄金水道', text: '长江干支流通航里程长、货运量大，是我国最重要的内河航道，被称为“黄金水道”。' },
  { id: 'silt', title: '束水攻沙', text: '黄河下游修建堤防约束水流，增大流速冲刷河床泥沙，是治理地上河的重要思路。' },
];

// ───────────────────────── 自然资源 ─────────────────────────
export type ResourceLayer = 'coal' | 'oil' | 'rare' | 'marine';

export interface ResourceSite {
  readonly id: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly layer: ResourceLayer;
  readonly kind: 'pillar' | 'rig' | 'crystal' | 'fishery' | 'salt' | 'platform';
  readonly note: string;
}

/** 与 3D resources.ts 的 SITES 完全一致（另加说明文字） */
export const RESOURCE_SITES: readonly ResourceSite[] = [
  { id: 'sx-coal', name: '山西煤田', lon: 112.5, lat: 37.8, layer: 'coal', kind: 'pillar', note: '我国最大的煤炭基地之一' },
  { id: 'nm-coal', name: '鄂尔多斯煤', lon: 109.8, lat: 39.6, layer: 'coal', kind: 'pillar', note: '煤炭储量丰富的能源基地' },
  { id: 'xj-coal', name: '准噶尔煤', lon: 87.5, lat: 44.0, layer: 'coal', kind: 'pillar', note: '新疆煤炭资源丰富' },
  { id: 'dq-oil', name: '大庆油田', lon: 125.0, lat: 46.6, layer: 'oil', kind: 'rig', note: '我国最大的陆上油田' },
  { id: 'sl-oil', name: '胜利油田', lon: 118.5, lat: 37.5, layer: 'oil', kind: 'rig', note: '渤海湾盆地重要油田' },
  { id: 'th-oil', name: '塔里木油气', lon: 84.0, lat: 39.5, layer: 'oil', kind: 'rig', note: '西气东输的气源地之一' },
  { id: 'sc-gas', name: '四川气田', lon: 104.5, lat: 30.2, layer: 'oil', kind: 'rig', note: '天然气资源丰富' },
  { id: 'jx-rare', name: '赣南离子型稀土', lon: 115.0, lat: 25.8, layer: 'rare', kind: 'crystal', note: '我国稀土资源分布广泛' },
  { id: 'nmg-rare', name: '白云鄂博', lon: 109.9, lat: 41.8, layer: 'rare', kind: 'crystal', note: '稀土与铁矿共生矿' },
  { id: 'sc-rare', name: '攀西钒钛', lon: 101.7, lat: 26.6, layer: 'rare', kind: 'crystal', note: '钒钛磁铁矿' },
  { id: 'zhoushan', name: '舟山渔场', lon: 122.2, lat: 30.0, layer: 'marine', kind: 'fishery', note: '我国最大的渔场' },
  { id: 'bohai', name: '渤海渔场', lon: 120.0, lat: 38.5, layer: 'marine', kind: 'fishery', note: '北方重要渔场' },
  { id: 'beibu', name: '北部湾渔场', lon: 109.0, lat: 20.5, layer: 'marine', kind: 'fishery', note: '南海北部渔场' },
  { id: 'changlu', name: '长芦盐场', lon: 117.8, lat: 38.9, layer: 'marine', kind: 'salt', note: '我国最大的盐场' },
  { id: 'offshore', name: '南海油气平台', lon: 114.0, lat: 18.5, layer: 'marine', kind: 'platform', note: '近海油气田开发' },
];

export const RESOURCE_LAYER_INFO: readonly {
  key: ResourceLayer | 'all';
  name: string;
  color: string;
  title: string;
  note: string;
}[] = [
  { key: 'all', name: '全部', color: '#2b67a3', title: '自然资源立体分布', note: '煤 / 油气 / 三稀 / 海洋四类一起看' },
  { key: 'coal', name: '煤炭', color: '#3a3029', title: '煤炭资源 · 北多南少、西多东少', note: '山西、内蒙古、陕西、新疆是主要产煤省区' },
  { key: 'oil', name: '油气', color: '#c9771a', title: '油气盆地与钻井架', note: '东北、华北、西北和海上都有油气田' },
  { key: 'rare', name: '三稀', color: '#3a9ec8', title: '三稀金属与战略矿产', note: '稀土、钒钛等战略矿产' },
  { key: 'marine', name: '海洋', color: '#2b8fd6', title: '近海渔场 · 盐场 · 油气平台 · 远洋航线', note: '从近海走向远洋' },
];

/** 远洋航线（示意；3D 场景里的航线走向固定，routeKey 用作标签文字） */
export const SEA_ROUTES: readonly { key: string; name: string; note: string }[] = [
  { key: '马六甲航线', name: '马六甲航线', note: '上海 → 马六甲海峡 → 印度洋 → 欧洲' },
  { key: '太平洋航线', name: '太平洋航线', note: '上海 → 太平洋 → 北美' },
  { key: '', name: '隐藏航线', note: '不显示远洋航线' },
];

/** 煤炭储量省级分布（示意占比 %） */
export const COAL_RESERVES: readonly { name: string; share: number }[] = [
  { name: '山西', share: 23 },
  { name: '内蒙古', share: 22 },
  { name: '陕西', share: 10 },
  { name: '新疆', share: 9 },
  { name: '贵州', share: 5 },
  { name: '河南', share: 4 },
  { name: '山东', share: 3 },
  { name: '其他', share: 24 },
];

/** 可再生 / 非可再生 分类卡（教材口径） */
export const RESOURCE_SORT_ITEMS: readonly {
  id: string;
  name: string;
  renewable: boolean;
  note: string;
}[] = [
  { id: 'coal', name: '煤炭', renewable: false, note: '用一点少一点' },
  { id: 'oil', name: '石油', renewable: false, note: '不可再生' },
  { id: 'gas', name: '天然气', renewable: false, note: '不可再生' },
  { id: 'iron', name: '铁矿', renewable: false, note: '不可再生' },
  { id: 'land', name: '土地', renewable: true, note: '合理利用可以不断更新' },
  { id: 'water', name: '水', renewable: true, note: '参与水循环' },
  { id: 'forest', name: '森林', renewable: true, note: '生物资源，可再生' },
  { id: 'fish', name: '鱼虾', renewable: true, note: '生物资源，可再生' },
  { id: 'solar', name: '太阳能', renewable: true, note: '清洁可再生' },
  { id: 'wind', name: '风能', renewable: true, note: '清洁可再生' },
];

/** 总量与人均（教材图表口径，约数） */
export const RESOURCE_TOTALS: readonly {
  id: string;
  name: string;
  total: string;
  perCapita: string;
  world: string;
  note: string;
}[] = [
  { id: 'land', name: '陆地面积', total: '960 万平方千米（世界第三）', perCapita: '约 0.68 公顷', world: '世界人均约 2 公顷', note: '总量大、人均少' },
  { id: 'arable', name: '耕地', total: '约 19.18 亿亩', perCapita: '约 1.36 亩', world: '世界人均约 2.7 亩', note: '守住 18 亿亩耕地红线' },
  { id: 'water', name: '水资源', total: '约 2.8 万亿立方米（世界第六）', perCapita: '约 2000 立方米', world: '世界人均的 1/4', note: '南丰北缺、夏秋多冬春少' },
  { id: 'coal', name: '煤炭', total: '储量丰富（世界前列）', perCapita: '低于世界人均', world: '—', note: '非可再生，用一点少一点' },
];

/** 资源枯竭型城市（示意） */
export const DEPLETION_CITIES: readonly { name: string; lon: number; lat: number; note: string }[] = [
  { name: '阜新', lon: 121.6, lat: 42.0, note: '煤炭资源枯竭型城市' },
  { name: '大同', lon: 113.3, lat: 40.1, note: '煤炭资源型城市转型' },
  { name: '抚顺', lon: 123.9, lat: 41.9, note: '煤炭资源枯竭型城市' },
];

// ───────────────────────── 土地资源 ─────────────────────────
export type LandKind = 'crop' | 'forest' | 'grass' | 'desert';

/** 与 3D landuse.ts 的 landColor 判定逐行一致（filter 为空或 all 时返回真实类型） */
export function landKindAt(lon: number, lat: number): LandKind {
  const rain = annualRainMm(lon, lat);
  const elev = chinaElevM(lon, lat);
  let kind: LandKind = 'desert';
  if (elev > 3500) kind = 'grass';
  else if (rain >= 800 && lat < 34) kind = 'forest';
  else if (lat >= 42 && lon >= 120 && (lon >= 126 || elev >= 500)) kind = 'forest';
  else if (rain >= 400) kind = 'crop';
  else if (rain >= 200) kind = 'grass';
  return kind;
}

export const LAND_KINDS: readonly { key: LandKind; name: string; color: string; note: string }[] = [
  { key: 'crop', name: '耕地', color: '#d2c45a', note: '东部湿润、半湿润区为主' },
  { key: 'forest', name: '林地', color: '#3f7a3a', note: '东北、西南和东南山区' },
  { key: 'grass', name: '草地', color: '#7a9a4a', note: '西部干旱、半干旱区为主' },
  { key: 'desert', name: '荒漠', color: '#d2b48c', note: '西北内陆极干旱区' },
];

export const LAND_FILTERS: readonly { key: LandKind | 'all'; name: string; color: string }[] = [
  { key: 'all', name: '全部', color: '#8a7c68' },
  { key: 'crop', name: '耕地', color: '#d2c45a' },
  { key: 'forest', name: '林地', color: '#3f7a3a' },
  { key: 'grass', name: '草地', color: '#7a9a4a' },
  { key: 'desert', name: '荒漠', color: '#d2b48c' },
];

/** 第三次全国国土调查八种利用类型（约数，亿亩 / 占比 %） */
export const LAND_TYPES_2021: readonly { id: string; name: string; yiMu: number; share: number; color: string }[] = [
  { id: 'crop', name: '耕地', yiMu: 19.18, share: 13.3, color: '#d2c45a' },
  { id: 'orchard', name: '种植园用地', yiMu: 2.13, share: 1.5, color: '#c9a94a' },
  { id: 'forest', name: '林地', yiMu: 42.6, share: 29.6, color: '#3f7a3a' },
  { id: 'grass', name: '草地', yiMu: 39.7, share: 27.6, color: '#7a9a4a' },
  { id: 'wetland', name: '湿地', yiMu: 3.52, share: 2.4, color: '#5a9ab0' },
  { id: 'urban', name: '城镇村及工矿用地', yiMu: 5.3, share: 3.7, color: '#b0685a' },
  { id: 'transport', name: '交通运输用地', yiMu: 1.1, share: 0.8, color: '#8a7c68' },
  { id: 'water', name: '水域及水利设施用地', yiMu: 5.4, share: 3.8, color: '#4a8fc0' },
];

/** 图 3.1 六国人均土地面积（公顷/人，由国土面积与人口估算） */
export const LAND_PER_CAPITA: readonly { id: string; name: string; hectares: number; note: string }[] = [
  { id: 'au', name: '澳大利亚', hectares: 29.8, note: '地广人稀' },
  { id: 'ca', name: '加拿大', hectares: 26.3, note: '地广人稀' },
  { id: 'ru', name: '俄罗斯', hectares: 11.9, note: '国土面积最大' },
  { id: 'br', name: '巴西', hectares: 3.96, note: '—' },
  { id: 'us', name: '美国', hectares: 2.98, note: '—' },
  { id: 'cn', name: '中国', hectares: 0.68, note: '陆地面积世界第三，人均远低于世界平均' },
];
export const WORLD_LAND_PER_CAPITA = 1.86;

/** 梯田修筑步骤（与 3D landuse 的 terraceStep 0..4 一致） */
export const TERRACE_STEPS: readonly { step: number; name: string; text: string; color: string }[] = [
  { step: 0, name: '陡坡', text: '坡陡土薄，一遇暴雨水土就顺坡流走', color: '#8a6a45' },
  { step: 1, name: '① 切平梯面', text: '沿等高线把坡面切成一级级平台', color: '#a08860' },
  { step: 2, name: '② 砌石埂', text: '在梯面外沿垒起石埂，挡住水土', color: '#9a8a70' },
  { step: 3, name: '③ 引水蓄墒', text: '修渠引水，旱时能浇、涝时能排', color: '#5aa0c8' },
  { step: 4, name: '④ 水土保持', text: '坡面变绿，泥沙不再流失，粮食稳产', color: '#6f8f3a' },
];

/** 西北干旱区垂直带（与 3D landuse 的 bands 一致） */
export const NORTHWEST_BANDS: readonly { name: string; color: string; y0: number; h: number; use: string }[] = [
  { name: '雪山冰雪', color: '#eef2f6', y0: 2.4, h: 0.55, use: '冰雪水源，孕育绿洲' },
  { name: '宜林', color: '#3f6a3a', y0: 1.85, h: 0.5, use: '山地降水较多，宜林则林' },
  { name: '宜草', color: '#8a9a4a', y0: 1.35, h: 0.45, use: '半干旱草原，宜草则草' },
  { name: '宜耕', color: '#d2c45a', y0: 0.9, h: 0.4, use: '山前绿洲，宜耕则耕' },
  { name: '宜湿', color: '#5a8a9a', y0: 0.5, h: 0.35, use: '河湖湿地，宜湿则湿' },
  { name: '沙地', color: '#d2b48c', y0: 0.1, h: 0.35, use: '沙漠，宜沙则沙' },
];

/** 三条控制线 */
export const CONTROL_LINES: readonly { id: string; name: string; value: string; note: string }[] = [
  { id: 'arable', name: '耕地保护红线', value: '18 亿亩', note: '必须守住的耕地底线' },
  { id: 'eco', name: '生态保护红线', value: '约 315 万平方千米', note: '生态功能极重要、极脆弱的区域' },
  { id: 'urban', name: '城镇开发边界', value: '城市扩张的边界', note: '防止城镇无序蔓延' },
];

/** 首批国家公园 */
export const NATIONAL_PARKS: readonly { id: string; name: string; lon: number; lat: number; note: string }[] = [
  { id: 'sanjiangyuan', name: '三江源', lon: 94.5, lat: 34.5, note: '长江、黄河、澜沧江源头' },
  { id: 'panda', name: '大熊猫', lon: 103.0, lat: 31.0, note: '四川、陕西、甘肃' },
  { id: 'tiger', name: '东北虎豹', lon: 129.5, lat: 43.5, note: '吉林、黑龙江' },
  { id: 'hainan', name: '海南热带雨林', lon: 109.7, lat: 19.0, note: '海南岛中部' },
  { id: 'wuyi', name: '武夷山', lon: 117.8, lat: 27.6, note: '福建、江西交界' },
];
