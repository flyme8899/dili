/**
 * Batch C 私有辅助（仅供 water / transport / ricewheat / industry / typhoon 使用）。
 * 中国立体沙盘：等距圆柱投影、程序化地形高度、管线/弧线、灯光与主题、资源回收。
 */
import * as THREE from 'three';
import { geoEquirectangular } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { BaseLab3DState, World3DPose } from '@/contracts/scene3d';
import { buildGenericHeightfield, fbm, relaxCliffs, valueNoise } from '@/components/three/terrainUtils';
import { worldLandMask } from '@/components/three/globeUtils';
import { PROVINCE_PARTS } from '@/data/geo/provinceRings';
import { CHINA_ISLANDS, CHINA_MAIN, type LonLat } from './_helpersA';

export const DEG = Math.PI / 180;

/** 中国示意经纬范围（含近海缓冲） */
/** 等距圆柱沙盘：东西向按 cos(35°N) 校正，与 2D 区域投影口径一致 */
const CN_WORLD_W = 28;
const CN_WORLD_D = CN_WORLD_W * (37 / (62 * Math.cos(35 * Math.PI / 180)));

export const CN = {
  lon0: 73,
  lon1: 135,
  lat0: 17.5,
  lat1: 54.5,
  worldW: CN_WORLD_W,
  worldD: CN_WORLD_D,
  /** 海拔米 → 世界 Y 夸张系数 */
  hScale: 0.00115,
} as const;

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, v: number): number => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const numOf = (state: BaseLab3DState, key: string, fallback: number): number => {
  const value = state[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};
export const strOf = (state: BaseLab3DState, key: string, fallback: string): string => {
  const value = state[key];
  return typeof value === 'string' ? value : fallback;
};
export const boolOf = (state: BaseLab3DState, key: string, fallback: boolean): boolean => {
  const value = state[key];
  return typeof value === 'boolean' ? value : fallback;
};
export const isDarkTheme = (): boolean =>
  typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

/** lon/lat → 世界 XZ（北为 -Z） */
export function lonLatToXZ(lon: number, lat: number): { x: number; z: number } {
  const u = (lon - CN.lon0) / (CN.lon1 - CN.lon0);
  const v = (lat - CN.lat0) / (CN.lat1 - CN.lat0);
  return {
    x: (u - 0.5) * CN.worldW,
    z: (0.5 - v) * CN.worldD,
  };
}

export function xzToLonLat(x: number, z: number): { lon: number; lat: number } {
  const u = x / CN.worldW + 0.5;
  const v = 0.5 - z / CN.worldD;
  return {
    lon: CN.lon0 + u * (CN.lon1 - CN.lon0),
    lat: CN.lat0 + v * (CN.lat1 - CN.lat0),
  };
}

export function heightToY(hMeters: number): number {
  return Math.max(hMeters, -80) * CN.hScale;
}

/**
 * 中国陆地栅格：省级外环 + 国界外环 + 岛屿，闭运算填省界缝，再把被陆地围住的空洞补上。
 * 顶点不再整片丢弃，否则邻国和国界缺口都会漏出底下的蓝海。
 */
const MASK_RES = 0.1;
const MASK_LON0 = 70;
const MASK_LAT0 = 15;
const MASK_LON1 = 140;
const MASK_LAT1 = 56;
const MASK_W = Math.ceil((MASK_LON1 - MASK_LON0) / MASK_RES);
const MASK_H = Math.ceil((MASK_LAT1 - MASK_LAT0) / MASK_RES);

function paintRing(grid: Uint8Array, ring: readonly LonLat[]): void {
  if (ring.length < 3) return;
  for (let row = 0; row < MASK_H; row += 1) {
    const lat = MASK_LAT0 + (row + 0.5) * MASK_RES;
    const xs: number[] = [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const y1 = ring[i][1];
      const y2 = ring[j][1];
      if ((y1 > lat) === (y2 > lat)) continue;
      const x1 = ring[i][0];
      const x2 = ring[j][0];
      xs.push(x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1));
    }
    xs.sort((a, b) => a - b);
    for (let p = 0; p + 1 < xs.length; p += 2) {
      let i0 = Math.floor((xs[p] - MASK_LON0) / MASK_RES);
      let i1 = Math.floor((xs[p + 1] - MASK_LON0) / MASK_RES);
      if (i1 < i0) {
        const swap = i0;
        i0 = i1;
        i1 = swap;
      }
      i0 = Math.max(0, i0);
      i1 = Math.min(MASK_W - 1, i1);
      const base = row * MASK_W;
      for (let col = i0; col <= i1; col += 1) grid[base + col] = 1;
    }
  }
}

/** 只圆山东、渤海的海陆交界。辽东颈、朝鲜、琼州海峡都不在这个范围里。 */
function inCoastBox(lon: number, lat: number): boolean {
  if (lon >= 123.4 || lon < 117.3 || lat < 34.8 || lat > 41.1) return false;
  if (lon >= 121.15 && lat >= 38.2) return false;
  return true;
}

function roundCoastCells(
  grid: Uint8Array,
  width: number,
  height: number,
  lonOf: (col: number) => number,
  latOf: (row: number) => number,
  passes: number,
): void {
  const at = (col: number, row: number): number => {
    if (col < 0 || row < 0 || col >= width || row >= height) return 0;
    return grid[row * width + col] ? 1 : 0;
  };
  for (let pass = 0; pass < passes; pass += 1) {
    const tipCol = new Int16Array(height);
    tipCol.fill(-1);
    for (let row = 0; row < height; row += 1) {
      const lat = latOf(row);
      if (lat < 36.9 || lat > 37.55) continue;
      for (let col = width - 1; col >= 0; col -= 1) {
        if (grid[row * width + col]) {
          tipCol[row] = col;
          break;
        }
      }
    }
    const cut: number[] = [];
    const add: number[] = [];
    for (let row = 1; row < height - 1; row += 1) {
      for (let col = 1; col < width - 1; col += 1) {
        if (!inCoastBox(lonOf(col), latOf(row))) continue;
        const id = row * width + col;
        const here = grid[id] ? 1 : 0;
        const left = at(col - 1, row);
        const right = at(col + 1, row);
        const up = at(col, row - 1);
        const down = at(col, row + 1);
        const neighbors = left + right + up + down;
        const seaNeighbor = neighbors < 4;
        if (!seaNeighbor && here) continue;
        if (!here && neighbors < 3) continue;
        if (here && neighbors >= 3) continue;
        if (here && neighbors === 2 && ((left && right) || (up && down))) continue;
        if (here) {
          if (tipCol[row] === col) continue;
          cut.push(id);
        } else if (neighbors >= 3) add.push(id);
      }
    }
    for (const id of cut) grid[id] = 0;
    for (const id of add) grid[id] = 1;
  }
}

/** 窗口里把岸线模糊后再压回 0/1。台阶被抹平，尖端最东点补回圆弧。 */
function openCoastDisk(
  grid: Uint8Array,
  width: number,
  height: number,
  lonOf: (col: number) => number,
  latOf: (row: number) => number,
  radius: number,
): void {
  const prefix = new Float32Array(Math.max(width, height) + 1);
  const horizontal = new Float32Array(width * height);
  for (let row = 0; row < height; row += 1) {
    const base = row * width;
    prefix[0] = 0;
    for (let col = 0; col < width; col += 1) prefix[col + 1] = prefix[col] + (grid[base + col] ? 1 : 0);
    for (let col = 0; col < width; col += 1) {
      const a = Math.max(0, col - radius);
      const b = Math.min(width - 1, col + radius);
      horizontal[base + col] = (prefix[b + 1] - prefix[a]) / (b - a + 1);
    }
  }
  const blurred = new Float32Array(width * height);
  for (let col = 0; col < width; col += 1) {
    prefix[0] = 0;
    for (let row = 0; row < height; row += 1) prefix[row + 1] = prefix[row] + horizontal[row * width + col];
    for (let row = 0; row < height; row += 1) {
      const a = Math.max(0, row - radius);
      const b = Math.min(height - 1, row + radius);
      blurred[row * width + col] = (prefix[b + 1] - prefix[a]) / (b - a + 1);
    }
  }
  let tipRow = -1;
  let tipX = -1;
  for (let row = 0; row < height; row += 1) {
    const lat = latOf(row);
    if (lat < 36.85 || lat > 37.6) continue;
    for (let col = width - 1; col >= 0; col -= 1) {
      if (!grid[row * width + col] || !inCoastBox(lonOf(col), lat)) continue;
      if (col > tipX) {
        tipX = col;
        tipRow = row;
      }
      break;
    }
  }
  for (let row = 0; row < height; row += 1) {
    const lat = latOf(row);
    for (let col = 0; col < width; col += 1) {
      if (!inCoastBox(lonOf(col), lat)) continue;
      const id = row * width + col;
      grid[id] = blurred[id] >= 0.5 ? 1 : 0;
    }
  }
  // 尖端补成半圆，东缘停在原来的最东一格，不把半岛缩短成一个刺。
  if (tipRow >= 0 && tipX >= 0) {
    const cap = Math.max(6, Math.round(radius * 0.45));
    for (let row = tipRow - cap; row <= tipRow + cap; row += 1) {
      if (row < 0 || row >= height) continue;
      for (let col = tipX - cap; col <= tipX; col += 1) {
        if (col < 0) continue;
        const d2 = (col - (tipX - cap * 0.35)) ** 2 + (row - tipRow) ** 2;
        if (d2 > cap * cap) continue;
        if (!inCoastBox(lonOf(col), latOf(row))) continue;
        grid[row * width + col] = 1;
      }
    }
  }
}

function buildChinaGrid(): Uint8Array {
  const grid = new Uint8Array(MASK_W * MASK_H);
  for (const parts of Object.values(PROVINCE_PARTS)) {
    for (const part of parts) paintRing(grid, part.outer);
  }
  paintRing(grid, CHINA_MAIN);
  for (const island of CHINA_ISLANDS) paintRing(grid, island);
  const outside = new Uint8Array(grid.length);
  const queue: number[] = [];
  const push = (index: number): void => {
    if (outside[index] || grid[index]) return;
    outside[index] = 1;
    queue.push(index);
  };
  for (let col = 0; col < MASK_W; col += 1) {
    push(col);
    push((MASK_H - 1) * MASK_W + col);
  }
  for (let row = 0; row < MASK_H; row += 1) {
    push(row * MASK_W);
    push(row * MASK_W + MASK_W - 1);
  }
  for (let qi = 0; qi < queue.length; qi += 1) {
    const index = queue[qi];
    const col = index % MASK_W;
    const row = (index - col) / MASK_W;
    if (col > 0) push(index - 1);
    if (col + 1 < MASK_W) push(index + 1);
    if (row > 0) push(index - MASK_W);
    if (row + 1 < MASK_H) push(index + MASK_W);
  }
  for (let index = 0; index < grid.length; index += 1) {
    if (!grid[index] && !outside[index]) grid[index] = 1;
  }
  roundCoastCells(
    grid,
    MASK_W,
    MASK_H,
    (col) => MASK_LON0 + (col + 0.5) * MASK_RES,
    (row) => MASK_LAT0 + (row + 0.5) * MASK_RES,
    2,
  );
  return grid;
}

const CHINA_GRID = buildChinaGrid();

/** 中国境内（含补上的内部空洞）。供民族分布等按国界裁切。 */
function chinaAmount(lon: number, lat: number): number {
  const x = (lon - MASK_LON0) / MASK_RES - 0.5;
  const y = (lat - MASK_LAT0) / MASK_RES - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const at = (col: number, row: number): number => {
    if (col < 0 || row < 0 || col >= MASK_W || row >= MASK_H) return 0;
    return CHINA_GRID[row * MASK_W + col];
  };
  const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
  const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

export function inChinaLand(lon: number, lat: number): boolean {
  return chinaAmount(lon, lat) >= 0.45;
}

export type LandKind = 'china' | 'foreign' | 'sea';

/** 海陆用全球海岸掩码，中国用省界栅格。不再用轴对齐的海域方框。 */
export function landKind(lon: number, lat: number): LandKind {
  if (chinaAmount(lon, lat) >= 0.45) return 'china';
  if (worldLandMask(lon, lat) >= 0.42) return 'foreign';
  return 'sea';
}

/** 1 = 中国，0.62 = 邻国陆地，0 = 海。 */
export function chinaLandMask(lon: number, lat: number): number {
  const kind = landKind(lon, lat);
  if (kind === 'china') return 1;
  if (kind === 'foreign') return 0.62;
  return 0;
}

/**
 * 程序化中国海拔（米）：青藏高原、塔里木/准噶尔、四川盆地、黄土高原、
 * 东北平原、东南丘陵、华北平原、云贵高原示意。
 */
export function chinaHeight(lon: number, lat: number): number {
  const kind = landKind(lon, lat);
  const coast = worldLandMask(lon, lat);
  if (kind === 'sea') return -35;
  if (kind === 'foreign') {
    const hForeign = 110 + fbm(lon * 0.16, lat * 0.16) * 140;
    return lerp(-35, hForeign, smoothstep(0.32, 0.62, coast));
  }

  let h = 180;
  // 青藏高原主体
  const tibet = smoothstep(95, 88, lon) * smoothstep(28, 36, lat) * smoothstep(40, 32, lat);
  h += tibet * 4200;
  // 喜马拉雅南缘抬升
  h += smoothstep(86, 92, lon) * smoothstep(30, 27, lat) * smoothstep(26, 28.5, lat) * 1800;
  // 塔里木盆地凹陷
  const tarim = smoothstep(75, 82, lon) * smoothstep(92, 88, lon) * smoothstep(36, 40, lat) * smoothstep(42, 39, lat);
  h += tarim * (-900);
  // 准噶尔
  h += smoothstep(82, 88, lon) * smoothstep(44, 46, lat) * smoothstep(48, 45, lat) * (-400);
  // 四川盆地
  const sichuan = smoothstep(102, 106, lon) * smoothstep(110, 107, lon) * smoothstep(28, 31, lat) * smoothstep(33, 30, lat);
  h += sichuan * (-700);
  // 黄土高原
  h += smoothstep(104, 110, lon) * smoothstep(34, 38, lat) * smoothstep(41, 37, lat) * 900;
  // 云贵高原
  h += smoothstep(100, 108, lon) * smoothstep(23, 27, lat) * smoothstep(29, 26, lat) * 1400;
  // 大兴安岭 / 长白
  h += smoothstep(118, 125, lon) * smoothstep(42, 48, lat) * 700;
  h += smoothstep(126, 130, lon) * smoothstep(41, 44, lat) * 900;
  // 东南丘陵
  h += smoothstep(110, 120, lon) * smoothstep(23, 28, lat) * 450;
  // 华北 / 长江中下游平原压低
  const plain =
    smoothstep(112, 120, lon) * smoothstep(30, 38, lat) * smoothstep(40, 35, lat) +
    smoothstep(112, 122, lon) * smoothstep(28, 32, lat) * 0.7;
  h -= plain * 350;
  // 东北平原
  h -= smoothstep(122, 128, lon) * smoothstep(43, 48, lat) * 280;
  // 秦岭山脉脊
  h += Math.exp(-Math.pow((lat - 34) / 1.2, 2)) * smoothstep(104, 112, lon) * 1100;
  // 噪声细节
  h += (fbm(lon * 0.35 + 2.2, lat * 0.4 + 5.1) - 0.45) * 420;
  h += (valueNoise(lon * 1.1, lat * 1.2) - 0.5) * 160;
  if (coast < 0.8) return lerp(-35, h, smoothstep(0.3, 0.8, coast));
  return h;
}

export type ChinaTerrainBundle = {
  root: THREE.Group;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  heights: Float32Array;
  sampleY: (lon: number, lat: number) => number;
  dispose: () => void;
};

let coastTexture: THREE.DataTexture | null = null;

/**
 * 把矢量岸线画进画布。row 0 对应南方（lat0），和地形 uv 的 v=0 一致。
 * 返回 0–255 覆盖度，抗锯齿边用来磨掉 0.1° 栅格的台阶。
 */
function rasterCoverage(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): Uint8Array {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: true });
  const out = new Uint8Array(width * height);
  if (!ctx) return out;
  ctx.clearRect(0, 0, width, height);
  draw(ctx);
  const image = ctx.getImageData(0, 0, width, height).data;
  for (let row = 0; row < height; row += 1) {
    const srcRow = (height - 1 - row) * width;
    const dstRow = row * width;
    for (let col = 0; col < width; col += 1) out[dstRow + col] = image[(srcRow + col) * 4 + 3];
  }
  return out;
}

function chaikinRing(ring: readonly LonLat[], passes: number): LonLat[] {
  let current: LonLat[] = ring.map((point) => [point[0], point[1]]);
  for (let pass = 0; pass < passes; pass += 1) {
    const next: LonLat[] = [];
    for (let i = 0; i < current.length; i += 1) {
      const a = current[i];
      const b = current[(i + 1) % current.length];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    current = next;
  }
  return current;
}

/** 110m 里落在沙盘窗口的环。只圆角，不换更碎的 50m，半岛仍是同一块填色。 */
function land110Rings(): LonLat[][] {
  const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
  const land = feature(topology, topology.objects.land) as {
    features?: Array<{ geometry?: { type?: string; coordinates?: unknown } }>;
  };
  const rings: LonLat[][] = [];
  for (const item of land.features ?? []) {
    const geometry = item.geometry;
    const coordinates = geometry?.coordinates;
    if (!coordinates || !geometry.type) continue;
    const polys = (geometry.type === 'Polygon' ? [coordinates] : coordinates) as number[][][][];
    for (const poly of polys) {
      for (const ring of poly) {
        let minLon = 180;
        let maxLon = -180;
        let minLat = 90;
        let maxLat = -90;
        for (const pt of ring) {
          if (pt[0] < minLon) minLon = pt[0];
          if (pt[0] > maxLon) maxLon = pt[0];
          if (pt[1] < minLat) minLat = pt[1];
          if (pt[1] > maxLat) maxLat = pt[1];
        }
        if (maxLon < CN.lon0 - 1 || minLon > CN.lon1 + 1 || maxLat < CN.lat0 - 1 || minLat > CN.lat1 + 1) continue;
        rings.push(ring as unknown as LonLat[]);
      }
    }
  }
  return rings;
}

function cnProjector(width: number, height: number) {
  const scale = width / ((CN.lon1 - CN.lon0) * DEG);
  return geoEquirectangular()
    .scale(scale)
    .translate([-CN.lon0 * DEG * scale, CN.lat1 * DEG * scale])
    .precision(0.7);
}

/** 沙盘范围的中国/全球陆地掩码。矢量岸线画在 0.025° 上，不再放大 0.1° 栅格。 */
function chinaCoastTexture(): THREE.DataTexture {
  if (coastTexture) return coastTexture;
  const res = 0.025;
  const width = Math.ceil((CN.lon1 - CN.lon0) / res);
  const height = Math.ceil((CN.lat1 - CN.lat0) / res);
  const projection = cnProjector(width, height);
  const trace = (ctx: CanvasRenderingContext2D, ring: readonly LonLat[]): void => {
    if (ring.length < 3) return;
    ctx.beginPath();
    for (let i = 0; i < ring.length; i += 1) {
      const point = projection([ring[i][0], ring[i][1]]);
      if (!point) continue;
      if (i === 0) ctx.moveTo(point[0], point[1]);
      else ctx.lineTo(point[0], point[1]);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  const china = rasterCoverage(width, height, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    trace(ctx, chaikinRing(CHINA_MAIN, 1));
    for (const island of CHINA_ISLANDS) trace(ctx, chaikinRing(island, 1));
    for (const parts of Object.values(PROVINCE_PARTS)) {
      for (const part of parts) trace(ctx, part.outer);
    }
  });
  const world = rasterCoverage(width, height, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    for (const ring of land110Rings()) trace(ctx, chaikinRing(ring, 2));
  });
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = china[i];
    data[i * 4 + 1] = world[i];
    data[i * 4 + 3] = 255;
  }
  // 被陆地围住的湖和描边缝补回陆地。只有连到贴图边缘的低值才是海。
  const seaAt = (col: number, row: number): boolean => {
    const i = (row * width + col) * 4;
    return data[i] < 16 && data[i + 1] < 16;
  };
  const outside = new Uint8Array(width * height);
  const queue: number[] = [];
  const push = (col: number, row: number): void => {
    if (col < 0 || row < 0 || col >= width || row >= height) return;
    const id = row * width + col;
    if (outside[id] || !seaAt(col, row)) return;
    outside[id] = 1;
    queue.push(id);
  };
  for (let col = 0; col < width; col += 1) {
    push(col, 0);
    push(col, height - 1);
  }
  for (let row = 0; row < height; row += 1) {
    push(0, row);
    push(width - 1, row);
  }
  for (let qi = 0; qi < queue.length; qi += 1) {
    const id = queue[qi];
    const col = id % width;
    const row = (id - col) / width;
    push(col - 1, row);
    push(col + 1, row);
    push(col, row - 1);
    push(col, row + 1);
  }
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const id = row * width + col;
      if (!outside[id] && seaAt(col, row)) data[id * 4] = 255;
    }
  }
  // 只填凹角。写中国通道，不擦全球陆地，朝鲜半岛轮廓保持填充结果。
  for (let pass = 0; pass < 2; pass += 1) {
    const add: number[] = [];
    for (let row = 1; row < height - 1; row += 1) {
      for (let col = 1; col < width - 1; col += 1) {
        const id = row * width + col;
        if (data[id * 4] >= 16 || data[id * 4 + 1] >= 16) continue;
        let landNeighbors = 0;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const neighbor = ((row + dr) * width + (col + dc)) * 4;
          if (data[neighbor] >= 128 || data[neighbor + 1] >= 128) landNeighbors += 1;
        }
        if (landNeighbors >= 3) add.push(id);
      }
    }
    for (const id of add) data[id * 4] = 255;
  }
  // 主视角绿陆被 regions 涂满后，轮廓是这张贴图的硬边。
  // 圆盘开运算只磨窗口里的台阶，尖端最东一列留住，写成 0/255，不留软边。
  const union = new Uint8Array(width * height);
  for (let i = 0; i < union.length; i += 1) union[i] = data[i * 4] >= 128 || data[i * 4 + 1] >= 128 ? 1 : 0;
  openCoastDisk(
    union,
    width,
    height,
    (col) => CN.lon0 + ((col + 0.5) / width) * (CN.lon1 - CN.lon0),
    (row) => CN.lat0 + ((row + 0.5) / height) * (CN.lat1 - CN.lat0),
    32,
  );
  for (let row = 1; row < height - 1; row += 1) {
    for (let col = 1; col < width - 1; col += 1) {
      const lat = CN.lat0 + ((row + 0.5) / height) * (CN.lat1 - CN.lat0);
      const lon = CN.lon0 + ((col + 0.5) / width) * (CN.lon1 - CN.lon0);
      if (!inCoastBox(lon, lat)) continue;
      const id = row * width + col;
      const value = union[id] ? 255 : 0;
      const before = data[id * 4] >= 128 || data[id * 4 + 1] >= 128 ? 255 : 0;
      if (value === before) continue;
      data[id * 4] = value;
      data[id * 4 + 1] = value;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.flipY = false;
  texture.needsUpdate = true;
  texture.userData.shared = true;
  coastTexture = texture;
  return texture;
}

export function buildChinaTerrain(options?: {
  seg?: number;
  tint?: 'natural' | 'agri' | 'industry' | 'disaster' | 'water';
}): ChinaTerrainBundle {
  const seg = options?.seg ?? (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 96 : 200);
  const tint = options?.tint ?? 'natural';

  const { geometry, heights } = buildGenericHeightfield({
    segU: seg,
    segV: Math.round(seg * (CN.worldD / CN.worldW)),
    heightAt: (u, v) => {
      const lon = CN.lon0 + u * (CN.lon1 - CN.lon0);
      const lat = CN.lat0 + v * (CN.lat1 - CN.lat0);
      return chinaHeight(lon, lat);
    },
    toWorld: (u, v) => {
      const lon = CN.lon0 + u * (CN.lon1 - CN.lon0);
      const lat = CN.lat0 + v * (CN.lat1 - CN.lat0);
      const { x, z } = lonLatToXZ(lon, lat);
      return [x, z];
    },
    scale: CN.hScale,
  });

  // 把 aH 抬到真实 Y，并写入顶点色
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const aH = geometry.getAttribute('aH') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const seaFlag = new Float32Array(pos.count);
  const cLow = new THREE.Color();
  const cMid = new THREE.Color();
  const cHigh = new THREE.Color();
  const cWork = new THREE.Color();
  const cSea = new THREE.Color('#3e86ae');
  if (tint === 'agri') {
    cLow.set('#c9b56a');
    cMid.set('#6f9e4a');
    cHigh.set('#8a9a6e');
  } else if (tint === 'industry') {
    cLow.set('#8a9aa8');
    cMid.set('#6f7f8e');
    cHigh.set('#5a6a78');
  } else if (tint === 'disaster') {
    cLow.set('#8a7a68');
    cMid.set('#6e7a5e');
    cHigh.set('#7a6e62');
  } else if (tint === 'water') {
    cLow.set('#9ab07a');
    cMid.set('#7a9460');
    cHigh.set('#8a9a78');
  } else {
    cLow.set('#7ea24a');
    cMid.set('#6d8a42');
    cHigh.set('#a06a3c');
  }

  const coastMap = chinaCoastTexture();
  const coastImage = coastMap.image as { data: Uint8Array; width: number; height: number };
  const coastPx = coastImage.data;
  const coastW = coastImage.width;
  const coastH = coastImage.height;
  // 贴图说是海的岸边顶点必须让片元裁切生效。否则 vSea 为 0，台阶整格都留着。
  const texelSea = (lon: number, lat: number): boolean => {
    const col = Math.round(((lon - CN.lon0) / (CN.lon1 - CN.lon0)) * (coastW - 1));
    const row = Math.round(((lat - CN.lat0) / (CN.lat1 - CN.lat0)) * (coastH - 1));
    if (col < 1 || row < 1 || col >= coastW - 1 || row >= coastH - 1) return true;
    const texel = (row * coastW + col) * 4;
    return coastPx[texel] < 108 && coastPx[texel + 1] < 108;
  };
  // 顶点落在海里，或贴着岸的凸角，都交给贴图裁。否则 vSea 为 0，台阶整格留在画面上。
  const textureSaysSea = (lon: number, lat: number): boolean => {
    if (!inCoastBox(lon, lat)) return false;
    if (lon > 122.35 && lat > 37.05 && lat < 37.55) return texelSea(lon, lat);
    if (texelSea(lon, lat)) return true;
    const step = 0.2;
    let seas = 0;
    if (texelSea(lon + step, lat)) seas += 1;
    if (texelSea(lon - step, lat)) seas += 1;
    if (texelSea(lon, lat + step)) seas += 1;
    if (texelSea(lon, lat - step)) seas += 1;
    return seas >= 2;
  };

  for (let i = 0; i < pos.count; i += 1) {
    const h = aH.getX(i);
    pos.setY(i, heightToY(h));
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const { lon, lat } = xzToLonLat(x, z);
    const kind = landKind(lon, lat);
    seaFlag[i] = kind === 'sea' || textureSaysSea(lon, lat) ? 1 : 0;
    if (kind === 'sea') {
      colors[i * 3] = cSea.r;
      colors[i * 3 + 1] = cSea.g;
      colors[i * 3 + 2] = cSea.b;
    } else if (kind === 'foreign') {
      const shade = 0.94 + 0.06 * fbm(lon * 0.2, lat * 0.2);
      colors[i * 3] = (104 / 255) * shade;
      colors[i * 3 + 1] = (102 / 255) * shade;
      colors[i * 3 + 2] = (96 / 255) * shade;
    } else {
      const t = smoothstep(600, 3200, h);
      cWork.copy(cLow).lerp(cMid, smoothstep(80, 1600, h)).lerp(cHigh, t);
      cWork.lerp(new THREE.Color('#e4e0d8'), smoothstep(5600, 6800, h));
      colors[i * 3] = cWork.r;
      colors[i * 3 + 1] = cWork.g;
      colors[i * 3 + 2] = cWork.b;
      if (lat > 32 && lat < 35 && lon > 105 && lon < 120) {
        colors[i * 3] = Math.min(1, colors[i * 3] * 1.08);
        colors[i * 3 + 1] = colors[i * 3 + 1] * 0.96;
      }
    }
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSea', new THREE.BufferAttribute(seaFlag, 1));
  relaxCliffs(geometry, seg + 1, 0.48, 5);
  geometry.computeVertexNormals();

  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.colorSpace = THREE.SRGBColorSpace;
  white.needsUpdate = true;
  white.userData.shared = true;
  const material = new THREE.MeshStandardMaterial({
    map: white,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    flatShading: false,
  });
  // 岸线和国界按高分辨率掩码在片元里裁，不再跟着顶点网格走出台阶。
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCoast = { value: coastMap };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aSea;
varying float vSea;`,
      )
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvSea = aSea;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uCoast;
varying float vSea;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec2 coast = texture2D(uCoast, vMapUv).rg;
  float china = coast.r;
  float land = coast.g;
  float cover = max(china, land);
  // 岸线三角形里 vSea 从 0 过渡到 1。阈值放低，矢量掩码才能盖过网格台阶。
  // 内陆顶点 vSea 接近 0，贴图里被围住的孔已补成陆地，不会挖成蓝洞。
  if (cover < 0.42 && vSea > 0.18) discard;
  float foreign = smoothstep(0.34, 0.52, land) * (1.0 - smoothstep(0.40, 0.62, china)) * smoothstep(0.15, 0.55, vSea);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.408, 0.400, 0.376), foreign);
}`,
      );
  };
  material.customProgramCacheKey = () => 'china-coast-mask-v3';
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.name = 'chinaTerrain';

  const root = new THREE.Group();
  root.name = 'chinaTerrainRoot';
  root.add(mesh);
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(CN.worldW, CN.worldD),
    new THREE.MeshBasicMaterial({ color: '#3e86ae' }),
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = heightToY(-70);
  ocean.name = 'chinaOcean';
  root.add(ocean);

  const sampleY = (lon: number, lat: number): number => heightToY(chinaHeight(lon, lat));

  return {
    root,
    mesh,
    material,
    heights,
    sampleY,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      ocean.geometry.dispose();
      (ocean.material as THREE.Material).dispose();
    },
  };
}

export type TubeStyle = {
  color: string;
  radius: number;
  tubularSegments?: number;
  radialSegments?: number;
  opacity?: number;
  emissive?: string;
  emissiveIntensity?: number;
};

/** 经纬折线 → 贴地 Tube */
export function buildLonLatTube(
  path: ReadonlyArray<readonly [number, number]>,
  sampleY: (lon: number, lat: number) => number,
  style: TubeStyle,
  yLift = 0.04,
): THREE.Mesh {
  const pts: THREE.Vector3[] = [];
  for (const [lon, lat] of path) {
    const { x, z } = lonLatToXZ(lon, lat);
    pts.push(new THREE.Vector3(x, sampleY(lon, lat) + yLift, z));
  }
  if (pts.length < 2) pts.push(pts[0]?.clone() ?? new THREE.Vector3(), new THREE.Vector3(0.1, 0, 0));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const geometry = new THREE.TubeGeometry(
    curve,
    style.tubularSegments ?? Math.max(24, pts.length * 6),
    style.radius,
    style.radialSegments ?? 6,
    false,
  );
  const material = new THREE.MeshStandardMaterial({
    color: style.color,
    roughness: 0.45,
    metalness: 0.15,
    transparent: (style.opacity ?? 1) < 1,
    opacity: style.opacity ?? 1,
    emissive: new THREE.Color(style.emissive ?? '#000000'),
    emissiveIntensity: style.emissiveIntensity ?? 0,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  return mesh;
}

/** 两点间发光抛物弧（东数西算等） */
export function buildGlowArc(
  from: readonly [number, number],
  to: readonly [number, number],
  sampleY: (lon: number, lat: number) => number,
  color: string,
  height = 2.4,
): THREE.Mesh {
  const a = lonLatToXZ(from[0], from[1]);
  const b = lonLatToXZ(to[0], to[1]);
  const ya = sampleY(from[0], from[1]) + 0.08;
  const yb = sampleY(to[0], to[1]) + 0.08;
  const mid = new THREE.Vector3((a.x + b.x) * 0.5, Math.max(ya, yb) + height, (a.z + b.z) * 0.5);
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(a.x, ya, a.z),
    mid,
    new THREE.Vector3(b.x, yb, b.z),
  );
  const geometry = new THREE.TubeGeometry(curve, 48, 0.035, 5, false);
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.85,
    roughness: 0.35,
    metalness: 0.2,
    transparent: true,
    opacity: 0.92,
  });
  return new THREE.Mesh(geometry, material);
}

export function addWorldLights(scene: THREE.Scene, accent = '#fff2dd'): {
  hemi: THREE.HemisphereLight;
  key: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
  applyTheme: (dark: boolean) => void;
} {
  const hemi = new THREE.HemisphereLight('#e8f0f6', '#8a7a68', 0.55);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(accent, 1.15);
  key.position.set(8, 14, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 40;
  key.shadow.camera.left = -16;
  key.shadow.camera.right = 16;
  key.shadow.camera.top = 14;
  key.shadow.camera.bottom = -14;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#b8d0e8', 0.35);
  fill.position.set(-8, 6, -4);
  scene.add(fill);

  const applyTheme = (dark: boolean): void => {
    hemi.intensity = dark ? 0.28 : 0.55;
    key.intensity = dark ? 0.7 : 1.15;
    fill.intensity = dark ? 0.22 : 0.35;
    hemi.color.set(dark ? '#9aa8b8' : '#e8f0f6');
    hemi.groundColor.set(dark ? '#2a2420' : '#8a7a68');
  };
  applyTheme(isDarkTheme());
  return { hemi, key, fill, applyTheme };
}

export const DEFAULT_CAM = {
  fov: 36,
  near: 0.2,
  far: 80,
  dist: [10, 42] as const,
  el: [18, 78] as const,
  az: [-160, 160] as const,
  pan: 10,
  panMode: 'ground' as const,
};

export function poseAt(
  lon: number,
  lat: number,
  sampleY: (lon: number, lat: number) => number,
  opts?: { az?: number; el?: number; dist?: number; yLift?: number },
): World3DPose {
  const { x, z } = lonLatToXZ(lon, lat);
  return {
    target: new THREE.Vector3(x, sampleY(lon, lat) + (opts?.yLift ?? 0.2), z),
    az: opts?.az ?? -35,
    el: opts?.el ?? 48,
    dist: opts?.dist ?? 22,
  };
}

export function chinaOverviewPose(sampleY: (lon: number, lat: number) => number): World3DPose {
  return poseAt(105, 35, sampleY, { az: -28, el: 52, dist: 30, yLift: 0.4 });
}

const _tagScr = new THREE.Vector3();

/** 标注辅助：经纬 → 屏幕 tag（防遮挡交给 labelLayer） */
export function tagLonLat(
  helper: {
    scr: (p: THREE.Vector3) => { x: number; y: number; z: number } | null;
    tag: (id: string, text: string, x: number, y: number, opts?: Record<string, unknown>) => number | null;
  },
  id: string,
  text: string,
  lon: number,
  lat: number,
  sampleY: (lon: number, lat: number) => number,
  opts?: Record<string, unknown>,
  yLift = 0.25,
): void {
  const { x, z } = lonLatToXZ(lon, lat);
  const p = helper.scr(_tagScr.set(x, sampleY(lon, lat) + yLift, z));
  if (p) helper.tag(id, text, p.x, p.y, opts);
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = mesh.material;
    if (!mats) return;
    for (const mat of Array.isArray(mats) ? mats : [mats]) {
      const m = mat as THREE.Material & { map?: THREE.Texture; emissiveMap?: THREE.Texture };
      m.map?.dispose();
      m.emissiveMap?.dispose();
      m.dispose();
    }
  });
}

export function clearGroup(group: THREE.Group): void {
  while (group.children.length) {
    const child = group.children.pop()!;
    disposeObject3D(child);
  }
}

/** 沿路径插值移动的小体（列车/水流指示） */
export function pointOnLonLatPath(
  path: ReadonlyArray<readonly [number, number]>,
  t: number,
  sampleY: (lon: number, lat: number) => number,
  yLift = 0.1,
  out?: THREE.Vector3,
): THREE.Vector3 {
  const v = out ?? new THREE.Vector3();
  if (path.length === 0) return v.set(0, 0, 0);
  if (path.length === 1) {
    const [lon, lat] = path[0];
    const { x, z } = lonLatToXZ(lon, lat);
    return v.set(x, sampleY(lon, lat) + yLift, z);
  }
  const u = clamp(t, 0, 1) * (path.length - 1);
  const i = Math.floor(u);
  const f = u - i;
  const a = path[Math.min(i, path.length - 1)];
  const b = path[Math.min(i + 1, path.length - 1)];
  const lon = lerp(a[0], b[0], f);
  const lat = lerp(a[1], b[1], f);
  const { x, z } = lonLatToXZ(lon, lat);
  return v.set(x, sampleY(lon, lat) + yLift, z);
}

/** 简易盒子建筑（工厂/温室） */
export function makeBoxBuilding(
  w: number,
  h: number,
  d: number,
  color: string,
  opts?: { emissive?: string; emissiveIntensity?: number },
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.7,
      metalness: 0.15,
      emissive: new THREE.Color(opts?.emissive ?? '#000000'),
      emissiveIntensity: opts?.emissiveIntensity ?? 0,
    }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.y = h / 2;
  return mesh;
}
