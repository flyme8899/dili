/**
 * `/people` 人口的分布（Pattern B 宿主 · 3D 世界人口密度地球仪）。
 *
 * - 在真实海陆球面上用 `InstancedMesh` 竖立数千根暖红光柱，柱高与色阶随人口密度与年份动态生长；
 * - 高亮东亚 / 南亚 / 欧洲西部 / 北美洲东部四大稠密区，以及撒哈拉 / 亚马孙 / 青藏 / 极地等稀疏区；
 * - `year` 10 亿（1800）→ 80 亿（2022）联动柱高与球面密度色阶；`play` 自动播放人口增长；
 * - `raceLayer` 叠加三大人种分布底图（教材传统分类，仅作分布示意）；`showDensity` 切换密度色阶底图；
 * - `pop` 在「立体光柱 / 压平圆点」之间切换；明暗主题实时调整影棚光与背景。
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  Scene3DModule,
  World3DDefinition,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule, type WorldHostContext } from '@/components/three/worldHost';
import { blobTexture, canvas2d, clamp, smooth } from '@/components/three/room3d';
import { DEG, createEarthTexture, latCode, lonCode, lonLatToVec3, vec3ToLonLat, wrapLon } from '@/components/three/globeUtils';
import { hash2 } from '@/components/three/terrainUtils';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);

export interface PeopleState extends BaseLab3DState {
  /** 年份（1800—2022）；若传入 1—8.2 则视为「世界人口（亿）」并换算 */
  year?: number;
  showDensity?: boolean;
  selectedRegion?: string;
  raceLayer?: boolean;
}

const isDark = (): boolean => document.documentElement.dataset.theme === 'dark';
const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
const str = <T extends string>(value: unknown, fallback: T): T => (typeof value === 'string' ? (value as T) : fallback);
const shortest = (angle: number): number => {
  let x = (angle + Math.PI) % (Math.PI * 2);
  if (x < 0) x += Math.PI * 2;
  return x - Math.PI;
};

// ───────────────────────── 人口时间线 ─────────────────────────
/** 世界人口（亿）随年份的变化（与 2D people.tsx 的 POP_TABLE 对齐，联合国估算，示意） */
const POP_TABLE: ReadonlyArray<readonly [year: number, billions: number]> = [
  [1800, 10],
  [1850, 12.6],
  [1900, 16.5],
  [1930, 20],
  [1950, 25],
  [1960, 30.3],
  [1970, 37],
  [1980, 44.5],
  [1990, 53.2],
  [2000, 61.5],
  [2010, 70],
  [2022, 80],
  [2025, 82],
];
const YEAR_MIN = 1800;
const YEAR_MAX = 2025;

const populationOf = (year: number): number => {
  const y = clamp(year, YEAR_MIN, YEAR_MAX);
  for (let i = 1; i < POP_TABLE.length; i += 1) {
    const [y0, p0] = POP_TABLE[i - 1];
    const [y1, p1] = POP_TABLE[i];
    if (y <= y1) return p0 + ((p1 - p0) * (y - y0)) / (y1 - y0);
  }
  return POP_TABLE[POP_TABLE.length - 1][1];
};

/**
 * 把三种输入统一成年份：
 * - 年份（1800—2025）；
 * - 世界人口（亿，10—82）；
 * - 世界人口（十亿，1—8.2）。
 */
const normalizeYear = (value: number): number => {
  if (value >= 1700) return clamp(value, YEAR_MIN, YEAR_MAX);
  // 9 < value < 1700 → 单位是「亿」；<= 9 → 单位是「十亿」
  const yi = value > 9 ? clamp(value, POP_TABLE[0][1], POP_TABLE[POP_TABLE.length - 1][1]) : clamp(value * 10, POP_TABLE[0][1], POP_TABLE[POP_TABLE.length - 1][1]);
  for (let i = 1; i < POP_TABLE.length; i += 1) {
    const [y0, p0] = POP_TABLE[i - 1];
    const [y1, p1] = POP_TABLE[i];
    if (yi <= p1) return y0 + ((y1 - y0) * (yi - p0)) / (p1 - p0);
  }
  return YEAR_MAX;
};

// ───────────────────────── 人口密度模型（示意） ─────────────────────────
interface Center {
  lat: number;
  lon: number;
  /** 权重（≈ 相对密度） */
  w: number;
  /** 影响半径（度） */
  s: number;
  /** 0 = 早期增长（欧洲、东亚、南亚），1 = 晚期增长（非洲、拉美） */
  era: number;
}

const c = (lat: number, lon: number, w: number, s: number, era: number): Center => ({ lat, lon, w, s, era });

const CENTERS: readonly Center[] = [
  // 亚洲东部
  c(36, 116, 1.0, 5.5, 0), c(31, 121, 0.95, 4.2, 0), c(23, 113, 0.8, 3.6, 0), c(30, 105, 0.7, 4.0, 0),
  c(35, 138, 0.85, 3.0, 0), c(37, 127, 0.6, 2.6, 0), c(34, 108, 0.55, 4.2, 0), c(45, 126, 0.4, 4.0, 0),
  // 亚洲南部
  c(26, 82, 1.0, 5.0, 0), c(20, 78, 0.8, 5.2, 0), c(24, 90, 0.9, 3.4, 0), c(31, 73, 0.6, 3.8, 0),
  c(13, 78, 0.5, 4.0, 0), c(23, 72, 0.5, 3.0, 0),
  // 东南亚
  c(-7, 110, 0.9, 3.2, 0.3), c(15, 105, 0.45, 3.8, 0.3), c(14, 100, 0.5, 3.0, 0.3), c(14.6, 121, 0.55, 2.6, 0.4),
  c(21, 105.8, 0.5, 2.8, 0.3), c(16, 96, 0.35, 3.2, 0.3),
  // 欧洲西部
  c(50, 5, 0.9, 4.6, 0), c(48, 2, 0.75, 3.6, 0), c(45, 10, 0.7, 3.6, 0), c(52, -1.5, 0.8, 2.8, 0),
  c(42, 12, 0.6, 3.0, 0), c(40, -3.7, 0.5, 3.4, 0), c(52, 21, 0.5, 4.2, 0), c(55.7, 37.6, 0.6, 4.0, 0),
  c(59, 18, 0.3, 3.6, 0), c(41, 29, 0.5, 3.4, 0),
  // 北美洲东部
  c(40, -75, 0.9, 4.2, 0), c(41, -87, 0.7, 4.4, 0), c(34, -84, 0.5, 4.0, 0), c(43, -79, 0.55, 3.4, 0),
  c(34, -118, 0.6, 2.8, 0.3), c(30, -95, 0.5, 3.6, 0.3), c(19.4, -99.1, 0.7, 3.2, 0.6), c(45, -122, 0.25, 3.0, 0.2),
  // 非洲
  c(30, 31, 0.8, 2.4, 0.6), c(26, 32, 0.45, 2.2, 0.6), c(6.5, 3.4, 0.6, 3.2, 1), c(9, 38.7, 0.45, 3.6, 1),
  c(-1.3, 36.8, 0.35, 3.2, 1), c(-26.2, 28, 0.4, 3.2, 0.8), c(33, -7.6, 0.3, 3.0, 0.8), c(36, 3, 0.25, 3.4, 0.9),
  c(-6, 39, 0.25, 3.0, 1), c(12, -2, 0.2, 3.4, 1),
  // 拉丁美洲
  c(-23.5, -46.6, 0.75, 3.6, 0.6), c(-22.9, -43.2, 0.5, 2.8, 0.6), c(-34.6, -58.4, 0.5, 3.2, 0.6),
  c(4.7, -74, 0.4, 3.0, 0.7), c(-12, -77, 0.3, 2.6, 0.7), c(10, -66, 0.25, 3.0, 0.7), c(-33.4, -70.6, 0.3, 2.6, 0.6),
  // 西亚与中亚
  c(35.7, 51.4, 0.45, 3.6, 0.5), c(33.3, 44.4, 0.35, 3.2, 0.7), c(41.3, 69.3, 0.3, 3.4, 0.4), c(24.7, 46.7, 0.3, 3.0, 0.8),
  // 大洋洲
  c(-33.9, 151.2, 0.4, 2.6, 0.4), c(-37.8, 144.9, 0.35, 2.4, 0.4), c(-36.8, 174.8, 0.2, 2.0, 0.4),
];

const inBox = (lat: number, lon: number, lat0: number, lat1: number, lon0: number, lon1: number): boolean =>
  lat >= Math.min(lat0, lat1) && lat <= Math.max(lat0, lat1) && lon >= Math.min(lon0, lon1) && lon <= Math.max(lon0, lon1);

/** 宜居程度（0—1）：沙漠、极地、高山、密林人口稀少 */
export function habitability(lat: number, lon: number): number {
  const a = Math.abs(lat);
  if (lat < -60) return 0.01;
  if (a > 68) return 0.03;
  if (a > 58) return 0.14;
  if (inBox(lat, lon, 15, 32, -17, 35)) return 0.04; // 撒哈拉
  if (inBox(lat, lon, 12, 32, 35, 60)) return 0.05; // 阿拉伯半岛
  if (inBox(lat, lon, 20, 30, 60, 72)) return 0.08;
  if (inBox(lat, lon, -32, -18, 115, 145)) return 0.05; // 澳大利亚内陆
  if (inBox(lat, lon, -30, -17, 12, 25)) return 0.1; // 卡拉哈里
  if (inBox(lat, lon, 38, 50, 80, 115)) return 0.08; // 戈壁、塔克拉玛干
  if (inBox(lat, lon, 36, 46, 55, 75)) return 0.1; // 中亚荒漠
  if (inBox(lat, lon, -10, 5, -78, -48)) return 0.12; // 亚马孙
  if (inBox(lat, lon, -6, 5, 8, 30)) return 0.15; // 刚果盆地
  if (inBox(lat, lon, -5, 5, 100, 150)) return 0.32; // 马来群岛雨林
  if (inBox(lat, lon, 28, 40, 75, 102)) return 0.06; // 青藏高原
  if (inBox(lat, lon, -40, 5, -80, -65)) return 0.1; // 安第斯
  if (inBox(lat, lon, 55, 70, -170, -60)) return 0.04; // 加拿大北部、阿拉斯加
  if (inBox(lat, lon, 60, 75, 60, 180)) return 0.05; // 西伯利亚北部
  return 1;
}

interface DensitySample {
  /** 2022 年相对密度（0—1） */
  d: number;
  /** 增长时代（0 早 → 1 晚） */
  era: number;
}

export function densityAt(lat: number, lon: number): DensitySample {
  const hab = habitability(lat, lon);
  const cos = Math.max(0.2, Math.cos(lat * DEG));
  let sum = 0;
  let eraSum = 0;
  for (const center of CENTERS) {
    const dLat = lat - center.lat;
    let dLon = Math.abs(lon - center.lon);
    if (dLon > 180) dLon = 360 - dLon;
    const dist2 = dLat * dLat + dLon * cos * (dLon * cos);
    const g = Math.exp(-dist2 / (2 * center.s * center.s));
    if (g < 1e-3) continue;
    sum += center.w * g;
    eraSum += center.era * center.w * g;
  }
  const background = 0.035 * hab * (0.6 + hash2(Math.round(lon * 3), Math.round(lat * 3)) * 0.8);
  const d = Math.min(1, sum * (0.25 + 0.75 * hab) * 0.9 + background);
  return { d, era: sum > 1e-4 ? eraSum / sum : 1 };
}

/** 某一年份的相对柱高系数：早期增长区先长，晚期增长区后长 */
const yearFactor = (year: number, era: number): number => {
  const early = smooth(1800, 1980, year);
  const late = smooth(1930, 2022, year);
  return (0.18 + 0.82 * (early * (1 - era) + late * era)) * (populationOf(year) / POP_TABLE[POP_TABLE.length - 1][1]);
};

// ───────────────────────── 区域标注 ─────────────────────────
interface RegionInfo {
  key: string;
  zh: string;
  lat: number;
  lon: number;
  r: number;
  note: string;
  dense: boolean;
}

export const DENSE_REGIONS: readonly RegionInfo[] = [
  { key: 'eastAsia', zh: '亚洲东部', lat: 35, lon: 116, r: 17, note: '季风平原，雨热同期', dense: true },
  { key: 'southAsia', zh: '亚洲南部', lat: 23, lon: 79, r: 14, note: '恒河平原与印度半岛', dense: true },
  { key: 'europe', zh: '欧洲西部', lat: 50, lon: 8, r: 13, note: '平原广阔，气候温和', dense: true },
  { key: 'northAmerica', zh: '北美洲东部', lat: 40, lon: -80, r: 13, note: '大西洋沿岸平原', dense: true },
];

export const SPARSE_REGIONS: readonly RegionInfo[] = [
  { key: 'sahara', zh: '撒哈拉沙漠', lat: 23, lon: 10, r: 16, note: '极端干旱', dense: false },
  { key: 'amazon', zh: '亚马孙雨林', lat: -4, lon: -62, r: 12, note: '过于湿热', dense: false },
  { key: 'tibet', zh: '青藏高原', lat: 33, lon: 88, r: 10, note: '海拔高、气温低', dense: false },
  { key: 'australia', zh: '澳大利亚中西部', lat: -25, lon: 130, r: 13, note: '干旱沙漠', dense: false },
  { key: 'arctic', zh: '北极地区', lat: 72, lon: 40, r: 12, note: '极端寒冷', dense: false },
  { key: 'antarctica', zh: '南极大陆', lat: -80, lon: 0, r: 14, note: '冰雪覆盖', dense: false },
];

const ALL_REGIONS = [...DENSE_REGIONS, ...SPARSE_REGIONS];
/**
 * 2D 侧区域 key 别名：people.tsx 历史/并行版本用过 westEurope / eastNorthAmerica / polar，
 * 3D 统一映射到本文件的规范 key，避免选中区域后 3D 不高亮。
 */
const REGION_ALIASES: Readonly<Record<string, string>> = {
  westEurope: 'europe',
  eastNorthAmerica: 'northAmerica',
  polar: 'antarctica',
  antarctic: 'antarctica',
  arcticRegion: 'arctic',
  oceania: 'australia',
};
const REGION_BY_KEY = new Map<string, RegionInfo>(ALL_REGIONS.map((item) => [item.key, item]));
for (const [alias, canonical] of Object.entries(REGION_ALIASES)) {
  const target = REGION_BY_KEY.get(canonical);
  if (target) REGION_BY_KEY.set(alias, target);
}
for (const item of ALL_REGIONS) REGION_BY_KEY.set(item.zh, item);
/** 把 2D 侧任意区域 key / 中文名解析为 3D 规范区域 */
const regionOf = (key: unknown): RegionInfo | null => (typeof key === 'string' && key ? REGION_BY_KEY.get(key) ?? null : null);

// ───────────────────────── 贴图：密度色阶 / 人种分布 ─────────────────────────
const RAMP: ReadonlyArray<readonly [number, number, number]> = [
  [122, 31, 26],
  [190, 52, 40],
  [224, 78, 46],
  [245, 138, 60],
  [252, 196, 96],
  [255, 238, 190],
];

const rampColor = (t: number): readonly [number, number, number] => {
  const x = clamp(t, 0, 1) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  const f = x - i;
  const a = RAMP[i];
  const b = RAMP[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
};

/** 三大人种（教材传统分类，仅作分布示意） */
const RACES: ReadonlyArray<{ key: string; zh: string; color: readonly [number, number, number]; hex: string }> = [
  { key: 'yellow', zh: '黄色人种', color: [233, 196, 106], hex: '#e9c46a' },
  { key: 'white', zh: '白色人种', color: [244, 236, 226], hex: '#f4ece2' },
  { key: 'black', zh: '黑色人种', color: [122, 74, 50], hex: '#7a4a32' },
];

const raceIndexAt = (lat: number, lon: number): number => {
  const jitter = (hash2(Math.round(lon * 2), Math.round(lat * 2)) - 0.5) * 3;
  const la = lat + jitter;
  const lo = lon + jitter;
  // 黑色人种：非洲中部和南部、大洋洲西北部
  if (inBox(la, lo, -35, 12, -18, 42)) return 2;
  if (inBox(la, lo, -25, -12, 118, 145)) return 2;
  // 黄色人种：亚洲东部、东南部与北部
  if (inBox(la, lo, 18, 55, 95, 150)) return 0;
  if (inBox(la, lo, -12, 18, 95, 150)) return 0;
  if (inBox(la, lo, 45, 72, 60, 180)) return 0;
  // 白色人种：欧洲、北非、西亚、南亚西部、北美、大洋洲东南
  if (inBox(la, lo, 30, 72, -12, 60)) return 1;
  if (inBox(la, lo, 12, 40, 60, 95)) return 1;
  if (inBox(la, lo, 15, 72, -170, -50)) return 1;
  if (inBox(la, lo, -45, -12, 110, 180)) return 1;
  if (inBox(la, lo, -55, 12, -80, -35)) return 1;
  return 1;
};

interface MaskedEarth {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  mask: Uint8Array;
  w: number;
  h: number;
}

function buildDensityTexture(renderer: THREE.WebGLRenderer, earth: MaskedEarth): THREE.CanvasTexture {
  // 密度底图按 512×256 计算（每像素约 50 个聚落中心的高斯叠加），再由纹理过滤放大
  const w = 512;
  const h = 256;
  const [canvas, ctx] = canvas2d(w, h);
  const image = ctx.createImageData(w, h);
  const data = image.data;
  for (let y = 0; y < h; y += 1) {
    const lat = 90 - ((y + 0.5) / h) * 180;
    const ey = Math.min(earth.h - 1, Math.max(0, Math.floor(((90 - lat) / 180) * earth.h)));
    for (let x = 0; x < w; x += 1) {
      const lon = ((x + 0.5) / w) * 360 - 180;
      const ex = Math.min(earth.w - 1, Math.max(0, Math.floor(((lon + 180) / 360) * earth.w)));
      const index = (y * w + x) * 4;
      if (!earth.mask[ey * earth.w + ex]) {
        // 海洋：深蓝，突出陆地密度
        data[index] = 44;
        data[index + 1] = 86;
        data[index + 2] = 128;
        data[index + 3] = 255;
        continue;
      }
      const { d } = densityAt(lat, lon);
      const [r, g, b] = rampColor(Math.pow(d, 0.55));
      data[index] = r;
      data[index + 1] = g;
      data[index + 2] = b;
      data[index + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function buildRaceTexture(renderer: THREE.WebGLRenderer, earth: MaskedEarth): THREE.CanvasTexture {
  const { w, h } = earth;
  const [canvas, ctx] = canvas2d(w, h);
  ctx.drawImage(earth.canvas, 0, 0);
  const image = ctx.getImageData(0, 0, w, h);
  const data = image.data;
  for (let y = 0; y < h; y += 1) {
    const lat = 90 - ((y + 0.5) / h) * 180;
    for (let x = 0; x < w; x += 1) {
      const index = y * w + x;
      if (!earth.mask[index]) {
        data[index * 4] = data[index * 4] * 0.6;
        data[index * 4 + 1] = data[index * 4 + 1] * 0.66;
        data[index * 4 + 2] = data[index * 4 + 2] * 0.74;
        continue;
      }
      const lon = ((x + 0.5) / w) * 360 - 180;
      const race = RACES[raceIndexAt(lat, lon)];
      const lum = (data[index * 4] * 0.3 + data[index * 4 + 1] * 0.55 + data[index * 4 + 2] * 0.15) / 255;
      const k = 0.62 + lum * 0.6;
      data[index * 4] = Math.min(255, race.color[0] * k);
      data[index * 4 + 1] = Math.min(255, race.color[1] * k);
      data[index * 4 + 2] = Math.min(255, race.color[2] * k);
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

// ───────────────────────── 相机机位 ─────────────────────────
const POSES: Record<string, { az: number; el: number; dist: number }> = {
  overview: { az: 0, el: 18, dist: 6.6 },
  tilt: { az: 30, el: 32, dist: 6.8 },
  top: { az: 0, el: 74, dist: 7 },
  eurasia: { az: 0, el: 22, dist: 5.4 },
  americas: { az: 0, el: 16, dist: 5.6 },
  global: { az: 0, el: 12, dist: 7.6 },
};

// ───────────────────────── 场景工厂 ─────────────────────────
const factory = (host: WorldHostContext): World3DDefinition<PeopleState> => {
  const { renderer } = host;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.22;

  // 灯光：暖色主光 + 冷补光 + 轮廓光
  const hemi = new THREE.HemisphereLight('#fff3e2', '#3a2a1c', 0.55);
  const key = new THREE.DirectionalLight('#ffe7c4', 2.6);
  key.position.set(-4, 5.5, 6);
  key.castShadow = true;
  const shadowSize = host.coarse ? 1024 : 2048;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 24;
  const sc = key.shadow.camera;
  sc.left = -3.4;
  sc.right = 3.4;
  sc.top = 3.4;
  sc.bottom = -3.4;
  key.shadow.bias = -8e-4;
  key.shadow.normalBias = 0.02;
  const fill = new THREE.DirectionalLight('#cfe0f5', 0.5);
  fill.position.set(6, 2, 4);
  const rim = new THREE.DirectionalLight('#ff9a6b', 1.2);
  rim.position.set(3, 4, -6);
  scene.add(hemi, key, fill, rim);

  // 地面 + 接触阴影
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(40, 64),
    new THREE.MeshStandardMaterial({ color: '#e9dcc6', roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.42;
  floor.receiveShadow = true;
  scene.add(floor);
  const blob = blobTexture(renderer);
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = -1.415;
  scene.add(contact);

  // 地球
  const size = host.coarse ? 1024 : 2048;
  const earthRaw = createEarthTexture(renderer, { width: size, height: size / 2 });
  const earthCtx = earthRaw.canvas.getContext('2d') as CanvasRenderingContext2D;
  const earthPixels = earthCtx.getImageData(0, 0, size, size / 2).data;
  const mask = new Uint8Array(size * (size / 2));
  for (let i = 0; i < mask.length; i += 1) mask[i] = earthPixels[i * 4 + 2] > earthPixels[i * 4] + 40 ? 0 : 1;
  const earthData: MaskedEarth = { canvas: earthRaw.canvas, texture: earthRaw.texture, mask, w: size, h: size / 2 };
  const densityTexture = buildDensityTexture(renderer, earthData);
  const raceTexture = buildRaceTexture(renderer, earthData);

  const globeG = new THREE.Group();
  scene.add(globeG);
  const earthMaterial = new THREE.MeshStandardMaterial({ map: earthRaw.texture, roughness: 0.85, metalness: 0.02 });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 72), earthMaterial);
  earth.castShadow = true;
  earth.receiveShadow = true;
  globeG.add(earth);

  const atmosMaterial = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#ffc89a') }, uPower: { value: 2.4 }, uOpacity: { value: 0.5 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uPower; uniform float uOpacity; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), uPower); gl_FragColor = vec4(uColor, f * uOpacity); }',
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });
  const atmos = new THREE.Mesh(new THREE.SphereGeometry(1.06, 48, 32), atmosMaterial);
  scene.add(atmos);

  // ── 人口光柱 ──
  const step = host.coarse ? 2.5 : 1.6;
  interface Pillar {
    dir: THREE.Vector3;
    d: number;
    era: number;
  }
  const pillars: Pillar[] = [];
  for (let lat = -86; lat <= 86; lat += step) {
    const rowStep = step / Math.max(0.25, Math.cos(lat * DEG));
    for (let lon = -180; lon < 180; lon += Math.min(30, rowStep)) {
      const jLat = lat + (hash2(Math.round(lon * 7), Math.round(lat * 7)) - 0.5) * step * 0.7;
      const jLon = lon + (hash2(Math.round(lat * 5), Math.round(lon * 5)) - 0.5) * step * 0.7;
      const px = Math.min(size - 1, Math.max(0, Math.floor(((jLon + 180) / 360) * size)));
      const py = Math.min(size / 2 - 1, Math.max(0, Math.floor(((90 - jLat) / 180) * (size / 2))));
      if (!mask[py * size + px]) continue;
      const sample = densityAt(jLat, jLon);
      if (sample.d < 0.012) continue;
      pillars.push({ dir: lonLatToVec3(wrapLon(jLon), jLat, new V3(), 1), d: sample.d, era: sample.era });
    }
  }
  const pillarGeometry = new THREE.BoxGeometry(1, 1, 1);
  pillarGeometry.translate(0, 0.5, 0);
  const pillarMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const pillarMesh = new THREE.InstancedMesh(pillarGeometry, pillarMaterial, Math.max(1, pillars.length));
  pillarMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pillarMesh.frustumCulled = false;
  pillarMesh.castShadow = false;
  globeG.add(pillarMesh);

  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const pos = new V3();
  const scale = new V3();
  const color = new THREE.Color();
  let pillarKey = '';
  const rebuildPillars = (year: number, pop: boolean, dim: number): void => {
    const key = `${year.toFixed(1)}|${pop ? 1 : 0}|${dim.toFixed(2)}`;
    if (key === pillarKey) return;
    pillarKey = key;
    for (let i = 0; i < pillars.length; i += 1) {
      const pillar = pillars[i];
      const h = (0.012 + Math.pow(pillar.d, 0.62) * 0.34) * yearFactor(year, pillar.era);
      quat.setFromUnitVectors(UP, pillar.dir);
      pos.copy(pillar.dir);
      scale.set(pop ? 0.009 : 0.016, pop ? h : 0.008, pop ? 0.009 : 0.016);
      matrix.compose(pos, quat, scale);
      pillarMesh.setMatrixAt(i, matrix);
      const [r, g, b] = rampColor(Math.pow(pillar.d, 0.6) * (0.35 + 0.65 * yearFactor(year, pillar.era)));
      color.setRGB((r / 255) * dim, (g / 255) * dim, (b / 255) * dim, THREE.SRGBColorSpace);
      pillarMesh.setColorAt(i, color);
    }
    pillarMesh.instanceMatrix.needsUpdate = true;
    if (pillarMesh.instanceColor) pillarMesh.instanceColor.needsUpdate = true;
  };

  // ── 区域高亮环 ──
  const ringGroup = new THREE.Group();
  globeG.add(ringGroup);
  const ringMeshes = new Map<string, THREE.Mesh>();
  for (const region of ALL_REGIONS) {
    const geometry = new THREE.TorusGeometry(Math.sin(region.r * DEG) * 1.004, 0.006, 6, 96);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: region.dense ? '#ffd76a' : '#8fd0ff',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    // 把环放到以区域中心为极点的纬线圈上
    const center = lonLatToVec3(region.lon, region.lat, new V3(), 1);
    mesh.quaternion.setFromUnitVectors(UP, center);
    mesh.position.copy(center).multiplyScalar(Math.cos(region.r * DEG));
    ringGroup.add(mesh);
    ringMeshes.set(region.key, mesh);
  }

  // ── 主题 ──
  let themeDark: boolean | null = null;
  let frameTick = 0;
  const applyTheme = (dark: boolean): void => {
    themeDark = dark;
    hemi.intensity = dark ? 0.2 : 0.55;
    key.intensity = dark ? 2.2 : 2.6;
    fill.intensity = dark ? 0.2 : 0.5;
    rim.intensity = dark ? 1.7 : 1.2;
    (floor.material as THREE.MeshStandardMaterial).color.set(dark ? '#2a211b' : '#e9dcc6');
    (contact.material as THREE.MeshBasicMaterial).opacity = dark ? 0.6 : 0.9;
    renderer.toneMappingExposure = dark ? 0.95 : 1;
    const bg = document.querySelector<HTMLElement>('.th-bg');
    if (bg) {
      bg.style.background = dark
        ? 'linear-gradient(180deg, #14110f 0%, #2a1f18 100%)'
        : 'linear-gradient(180deg, #efe6d6 0%, #d9c8ad 100%)';
    }
  };

  // ── 运行时 ──
  const camPos = new V3(0, 2, 6);
  const camDir = new V3(0, 0.2, 1);
  const tmp = new V3();
  const tmp2 = new V3();
  let theta = 0;
  let spinGoal = 0;
  let playYear = YEAR_MAX;
  /** 播放时从 1800 自动长到 2025（与 2D 滑块上限一致） */
  let hoverInfo: { lon: number; lat: number; d: number } | null = null;
  let pulse = 0;

  const hitGlobe = (raycaster: THREE.Raycaster): { lon: number; lat: number } | null => {
    const hit = raycaster.intersectObject(earth, false)[0];
    if (!hit) return null;
    const local = earth.worldToLocal(hit.point.clone());
    const [lon, lat] = vec3ToLonLat(local);
    return { lon: wrapLon(lon), lat };
  };

  const nearestRegion = (lat: number, lon: number): RegionInfo => {
    let best = ALL_REGIONS[0];
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const region of ALL_REGIONS) {
      const dLat = lat - region.lat;
      let dLon = Math.abs(lon - region.lon);
      if (dLon > 180) dLon = 360 - dLon;
      const distance = Math.hypot(dLat, dLon * Math.cos(lat * DEG)) / region.r;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = region;
      }
    }
    return best;
  };

  const focusOf = (state: PeopleState): { lon: number; lat: number } => {
    const region = regionOf(state.selectedRegion);
    if (region) return { lon: region.lon, lat: region.lat };
    if (state.step === 1) return { lon: 20, lat: 15 };
    if (state.step === 2) return { lon: 100, lat: 30 };
    return { lon: 100, lat: 32 };
  };

  const definition: World3DDefinition<PeopleState> = {
    scene,
    exposure: 1,
    style: { bgTop: '#efe6d6', bgBottom: '#d9c8ad' },
    cam: { fov: 30, near: 0.5, far: 60, dist: [3.2, 13], el: [-78, 78], az: [-180, 180], pan: 0.6 },

    clampCam(camPosNow, target) {
      camPos.copy(camPosNow);
      camDir.copy(camPosNow).sub(target).normalize();
    },

    poseKey(state) {
      return `${state.view}|${state.step}`;
    },

    pose(state, viewKey) {
      const base = POSES[viewKey] ?? POSES.overview;
      return { target: new V3(0, -0.06, 0), az: base.az, el: base.el, dist: base.dist };
    },

    update(state, dt) {
      const dark = isDark();
      frameTick += 1;
      if (dark !== themeDark || frameTick % 30 === 0) applyTheme(dark);

      // 年份：play 时从 1800 自动长到 2022
      if (state.play) {
        playYear += dt * 16;
        if (playYear > YEAR_MAX) playYear = YEAR_MIN;
      } else {
        playYear = normalizeYear(num(state.year, YEAR_MAX));
      }
      const year = playYear;

      const focus = focusOf(state);
      if (state.spin) spinGoal += dt * 0.22;
      else spinGoal = -focus.lon * DEG - Math.atan2(camDir.z, camDir.x);
      theta += shortest(spinGoal - theta) * (1 - Math.exp(-dt * 4));
      globeG.rotation.y = theta;

      // 底图切换（pop 为 true 时把光柱压平成圆点）
      const showDensity = bool(state.showDensity, true);
      const race = bool(state.raceLayer, false);
      const targetMap = race ? raceTexture : showDensity ? densityTexture : earthRaw.texture;
      const liveMaterial = earth.material as THREE.MeshStandardMaterial;
      if (liveMaterial.map !== targetMap) {
        liveMaterial.map = targetMap;
        liveMaterial.needsUpdate = true;
      }
      rebuildPillars(year, state.pop !== true, race ? 0.55 : 1);

      // 区域高亮
      pulse = (pulse + dt * 1.6) % 1;
      const selected = regionOf(state.selectedRegion);
      for (const region of ALL_REGIONS) {
        const mesh = ringMeshes.get(region.key);
        if (!mesh) continue;
        const material = mesh.material as THREE.MeshBasicMaterial;
        const on = selected?.key === region.key;
        const stepMatch = state.step === 0 ? region.dense : state.step === 1 ? !region.dense : false;
        const target = on ? 0.95 : stepMatch ? 0.4 : 0;
        material.opacity += (target - material.opacity) * (1 - Math.exp(-dt * 6));
        mesh.scale.setScalar(on ? 1 + pulse * 0.05 : 1);
      }
      atmosMaterial.uniforms.uOpacity.value = dark ? 0.45 : 0.14;
    },

    labels(helper: World3DLabelHelper, state: PeopleState, alpha: number) {
      const year = playYear;
      const billions = populationOf(year);
      // 年份 / 人口读数
      const top = helper.scr(tmp.set(0, 1.3, 0));
      if (top) {
        helper.tag('pop', `${Math.round(year)} 年 · 世界人口约 ${billions.toFixed(1)} 亿`, top.x, top.y, {
          key: '#c8452e',
          size: 0.98,
          op: alpha,
        });
      }
      // 区域标注
      const selected = regionOf(state.selectedRegion);
      for (const region of ALL_REGIONS) {
        const on = selected?.key === region.key;
        const stepMatch = state.step === 0 ? region.dense : state.step === 1 ? !region.dense : false;
        if (!on && !stepMatch && state.step !== 2) continue;
        lonLatToVec3(region.lon, region.lat, tmp, 1.04);
        const world = globeG.localToWorld(tmp);
        const facing = tmp2.copy(world).normalize().dot(camDir);
        if (facing < 0.1) continue;
        const p = helper.scr(world);
        if (!p) continue;
        helper.tag(`r-${region.key}`, `${region.zh} · ${region.note}`, p.x, p.y, {
          dot: region.dense ? '#ffd76a' : '#8fd0ff',
          size: on ? 0.95 : 0.82,
          op: alpha * clamp((facing - 0.1) / 0.2, 0, 1),
        });
      }
      // 人种图例
      if (bool(state.raceLayer, false)) {
        RACES.forEach((race, index) => {
          helper.tag(`race-${race.key}`, race.zh, helper.VW * 0.5 - 120 + index * 120, helper.VH - 96, {
            dot: race.hex,
            size: 0.82,
            op: alpha,
          });
        });
      }
      // 悬停读数
      if (hoverInfo) {
        lonLatToVec3(hoverInfo.lon, hoverInfo.lat, tmp, 1.03);
        const p = helper.scr(globeG.localToWorld(tmp));
        if (p) {
          const region = nearestRegion(hoverInfo.lat, hoverInfo.lon);
          helper.note(
            'hover',
            p.x,
            p.y,
            p.x + 24,
            p.y - 30,
            `${latCode(hoverInfo.lat).code} ${lonCode(hoverInfo.lon).code} · 密度约 ${Math.round(hoverInfo.d * 1200)} 人/km²（${region.zh}）`,
            { key: '#c8452e', op: alpha },
          );
        }
      }
    },

    hover(raycaster) {
      const hit = hitGlobe(raycaster);
      if (!hit) {
        hoverInfo = null;
        return false;
      }
      hoverInfo = { lon: hit.lon, lat: hit.lat, d: densityAt(hit.lat, hit.lon).d };
      return true;
    },

    pick(raycaster, state, engine) {
      const hit = hitGlobe(raycaster);
      if (!hit) return;
      const region = nearestRegion(hit.lat, hit.lon);
      engine.patchState?.({ selectedRegion: region.key });
      void state;
    },

    dispose() {
      pillarMesh.dispose();
      densityTexture.dispose();
      raceTexture.dispose();
    },
  };

  return definition;
};

const module = createWorldSceneModule<PeopleState>(factory);

export default module as unknown as Scene3DModule<BaseLab3DState>;
