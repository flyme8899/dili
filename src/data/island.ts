import { contours as d3Contours } from 'd3-contour';

/**
 * 「一座小岛」共享地形模型。
 *
 * 1:1 复刻自公开实验分块 island-BNTSAbTI.js：
 * - 坐标域 u, v ∈ [0, 1]，水平尺度 S = 8000 m；
 * - 双高斯主峰 + 两条山脊 + 东侧陡崖 + 周期微起伏 + 南向河谷 + 椭圆海盆；
 * - 181 × 181 采样网格与 d3-contour 等高线缓存。
 */

export const ISLAND_SCALE_METERS = 8000;
export const ISLAND_GRID = 181;

export interface UV {
  readonly u: number;
  readonly v: number;
}

export interface UVZ extends UV {
  readonly z: number;
}

export interface IslandLandmark extends UVZ {
  readonly key: 'peak' | 'peak2' | 'saddle' | 'light' | 'village';
  readonly name: string;
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

const sigmoid = (value: number): number => 1 / (1 + Math.exp(-value));

/** 点到线段的距离与线段参数 t。 */
function segmentDistance(
  x: number,
  y: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): readonly [distance: number, t: number] {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)));
  return [Math.hypot(x - (x0 + dx * t), y - (y0 + dy * t)), t];
}

/**
 * 确定性解析高度函数（米）。参数为归一化坐标 u, v。
 */
export function islandHeight(u: number, v: number): number {
  const gaussian = (cx: number, cy: number, sigma: number) =>
    Math.exp(-((u - cx) ** 2 + (v - cy) ** 2) / (2 * sigma * sigma));

  let height = 60 + 760 * gaussian(0.37, 0.4, 0.12) + 500 * gaussian(0.66, 0.35, 0.085);

  {
    const [distance, t] = segmentDistance(u, v, 0.335, 0.47, 0.16, 0.73);
    height += (400 - 260 * t) * Math.exp(-distance * distance / (2 * 0.034 * 0.034));
  }

  {
    const [distance, t] = segmentDistance(u, v, 0.645, 0.45, 0.615, 0.64);
    height += (190 - 150 * t) * Math.exp(-distance * distance / (2 * 0.033 * 0.033));
  }

  {
    const ridgeMask = Math.exp(-Math.pow((v - 0.36) / 0.1, 4));
    const westShoulder = sigmoid((u - 0.6) / 0.025);
    const eastCliff = 1 - sigmoid((u - 0.78) / 0.0022);
    height += 250 * ridgeMask * westShoulder * eastCliff;
  }

  height += 22 * Math.sin(u * 14 + 1.3) * Math.sin(v * 12 + 0.4) + 10 * Math.sin(u * 31 + v * 27);

  {
    const [distance] = segmentDistance(u, v, 0.515, 0.44, 0.56, 0.9);
    height -= Math.max(0, height - 40) * 0.55 * Math.exp(-distance * distance / (2 * 0.026 * 0.026));
  }

  const basin = Math.hypot((u - 0.5) / 0.42, (v - 0.53) / 0.38) + 0.05 * Math.sin(u * 9) * Math.cos(v * 7);
  height -= 720 * smoothstep(0.74, 1, basin);

  return height;
}

let heightGrid: Float64Array | null = null;

/** 181 × 181 高度采样（行优先，v 为行）。 */
export function islandGrid(): Float64Array {
  if (heightGrid) return heightGrid;
  const size = ISLAND_GRID;
  const grid = new Float64Array(size * size);
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      grid[column + row * size] = islandHeight(column / (size - 1), row / (size - 1));
    }
  }
  heightGrid = grid;
  return grid;
}

const gridToUV = ([x, y]: readonly [number, number]): readonly [number, number] => [
  (x - 0.5) / (ISLAND_GRID - 1),
  (y - 0.5) / (ISLAND_GRID - 1),
];

export type IslandContourRing = readonly (readonly [number, number])[];
export type IslandContourPolygon = readonly IslandContourRing[];

const contourCache = new Map<number, readonly IslandContourPolygon[]>();

/**
 * 返回某一海拔的等高线（归一化 u/v 坐标）。
 * 外层数组是一项或多项闭合等高线，内层是点列。
 */
export function islandContours(level: number): readonly IslandContourPolygon[] {
  const cached = contourCache.get(level);
  if (cached) return cached;

  const generator = d3Contours()
    .size([ISLAND_GRID, ISLAND_GRID])
    .thresholds([level]);

  const [first] = generator(Array.from(islandGrid()));
  const polygons = (first?.coordinates ?? []).map((polygon) =>
    polygon.map((ring) => ring.map(([x, y]) => gridToUV([x, y]))),
  );
  contourCache.set(level, polygons);
  return polygons;
}

/** 平面距离（米）。 */
export function islandDistance(a: UV, b: UV): number {
  return Math.hypot(b.u - a.u, b.v - a.v) * ISLAND_SCALE_METERS;
}

function roundUVZ([u, v, z]: readonly [number, number, number]): UVZ {
  const round4 = (value: number) => Math.round(value * 1e4) / 1e4;
  return { u: round4(u), v: round4(v), z: Math.round(z) };
}

/** 从 seed 出发的局部爬山，用于求主峰/东峰。 */
function hillClimb(u: number, v: number, sign = 1, step = 0.01): readonly [number, number, number] {
  let point: [number, number, number] = [u, v, islandHeight(u, v)];
  for (let delta = step; delta > 1e-5; delta *= 0.6) {
    let moved = true;
    while (moved) {
      moved = false;
      for (const [du, dv] of [
        [delta, 0],
        [-delta, 0],
        [0, delta],
        [0, -delta],
        [delta, delta],
        [-delta, delta],
        [delta, -delta],
        [-delta, -delta],
      ]) {
        const next = islandHeight(point[0] + du, point[1] + dv);
        if (sign * (next - point[2]) > 0) {
          point = [point[0] + du, point[1] + dv, next];
          moved = true;
        }
      }
    }
  }
  return point;
}

/** 沿两点连线寻找最低点（鞍部）。 */
function lowestAlongLine(
  start: readonly [number, number],
  end: readonly [number, number],
): readonly [number, number, number] {
  let best: [number, number, number] | null = null;
  for (let t = 0.08; t <= 0.92; t += 0.01) {
    const x = start[0] + (end[0] - start[0]) * t;
    const y = start[1] + (end[1] - start[1]) * t;
    const nx = -(end[1] - start[1]);
    const ny = end[0] - start[0];
    const length = Math.hypot(nx, ny);
    let local: [number, number, number] | null = null;
    for (let offset = -0.12; offset <= 0.12; offset += 0.0015) {
      const px = x + (nx / length) * offset;
      const py = y + (ny / length) * offset;
      const z = islandHeight(px, py);
      if (!local || z > local[2]) local = [px, py, z];
    }
    if (local && (!best || local[2] < best[2])) best = local;
  }
  return best ?? [0.5, 0.5, 0];
}

const peak = roundUVZ(hillClimb(0.35, 0.44));
const peak2 = roundUVZ(hillClimb(0.665, 0.355));
const saddle = roundUVZ(lowestAlongLine([peak.u, peak.v], [peak2.u, peak2.v]));

export const ISLAND_PEAK = peak;
export const ISLAND_PEAK2 = peak2;
export const ISLAND_SADDLE = saddle;

/** 山脊（主峰向西南）。 */
export const ISLAND_RIDGE: readonly UV[] = [
  { u: 0.34, v: 0.47 },
  { u: 0.3, v: 0.52 },
  { u: 0.26, v: 0.58 },
  { u: 0.22, v: 0.64 },
  { u: 0.19, v: 0.69 },
];

/** 山谷（南向河道）。 */
export const ISLAND_VALLEY: readonly UV[] = [
  { u: 0.52, v: 0.42 },
  { u: 0.515, v: 0.48 },
  { u: 0.525, v: 0.56 },
  { u: 0.535, v: 0.64 },
  { u: 0.545, v: 0.72 },
  { u: 0.555, v: 0.8 },
  { u: 0.56, v: 0.86 },
];

/** 陡崖（东侧）。 */
export const ISLAND_CLIFF: readonly UV[] = [
  { u: 0.781, v: 0.29 },
  { u: 0.782, v: 0.33 },
  { u: 0.782, v: 0.37 },
  { u: 0.781, v: 0.41 },
  { u: 0.779, v: 0.44 },
];

export const ISLAND_LANDMARKS: readonly IslandLandmark[] = [
  { ...peak, key: 'peak', name: '主峰' },
  { ...peak2, key: 'peak2', name: '东峰' },
  { ...saddle, key: 'saddle', name: '鞍部' },
  { u: 0.765, v: 0.36, z: Math.round(islandHeight(0.765, 0.36)), key: 'light', name: '灯塔' },
  { u: 0.45, v: 0.8, z: Math.round(islandHeight(0.45, 0.8)), key: 'village', name: '渔村' },
];

export function landmark(key: IslandLandmark['key']): IslandLandmark {
  return ISLAND_LANDMARKS.find((item) => item.key === key) as IslandLandmark;
}

export function heightAtLandmark(key: IslandLandmark['key']): number {
  return landmark(key).z;
}

/** 海拔分级设色（与 UI 图例严格一致）。 */
export const ISLAND_BANDS = [
  { key: 'deep', min: -Infinity, max: -100, color: '#a9cadb', label: '< -100 m' },
  { key: 'sea', min: -100, max: 0, color: '#c9e0e8', label: '-100 ~ 0 m' },
  { key: 'plain', min: 0, max: 200, color: '#9fcb8a', label: '0 ~ 200 m' },
  { key: 'hill', min: 200, max: 500, color: '#cfdc95', label: '200 ~ 500 m' },
  { key: 'lowMountain', min: 500, max: 1000, color: '#ecd38f', label: '500 ~ 1000 m' },
  { key: 'mountain', min: 1000, max: Infinity, color: '#d39f69', label: '> 1000 m' },
] as const;

export function bandForHeight(height: number): (typeof ISLAND_BANDS)[number] {
  return ISLAND_BANDS.find((band) => height >= band.min && height < band.max) ?? ISLAND_BANDS[0];
}

/** 五大地形部位的颜色（山峰/山脊/山谷/鞍部/陡崖）。 */
export const ISLAND_PARTS = [
  { key: 'peak', name: '山峰', color: '#b23a38', hint: '等高线闭合，中间高、四周低' },
  { key: 'ridge', name: '山脊', color: '#c06f17', hint: '等高线向海拔低处凸出' },
  { key: 'valley', name: '山谷', color: '#2b67a3', hint: '等高线向海拔高处凸出' },
  { key: 'saddle', name: '鞍部', color: '#7b4fa0', hint: '两个山峰之间的低地' },
  { key: 'cliff', name: '陡崖', color: '#3d4a52', hint: '等高线重叠，坡度极陡' },
] as const;

