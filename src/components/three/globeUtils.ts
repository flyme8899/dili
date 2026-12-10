/**
 * 地球仪/球面类场景的公共工具（1:1 复刻原站 c-B-gbQlD_.js 的调色板、步骤与经纬度文案，
 * 并按规格用 world-atlas/land-110m 离线程序化生成 4096×2048 物理地球纹理，零外链）。
 */
import * as THREE from 'three';
import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import { asTexture, canvas2d } from './room3d';

export const DEG = Math.PI / 180;

/** 原站调色板（c-B-gbQlD_.js 的 C） */
export const PALETTE = {
  ink: '#2f261e',
  ink2: '#4a3f34',
  soft: '#6f6150',
  surface: '#fffdf6',
  red: '#b23a38',
  amber: '#c9771a',
  amberHi: '#d9650f',
  blue: '#2b67a3',
  blueHi: '#1f5bb8',
  pm: '#1d4f86',
  trop: '#a8550f',
  polar: '#3a6f9a',
  hemi: '#7b4fa0',
  ok: '#3d7a4f',
} as const;

export const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/** 剧场首帧 clientWidth 常为 0：用 canvas 属性与 window 兜底，避免 aspect=0 投影矩阵异常 */
export function canvasAspect(canvas: HTMLCanvasElement, min = 0.45, max = 3): number {
  const w = canvas.clientWidth || canvas.width || (typeof window !== 'undefined' ? window.innerWidth : 16);
  const h = Math.max(
    1,
    canvas.clientHeight || canvas.height || (typeof window !== 'undefined' ? window.innerHeight : 9),
  );
  return clamp(w / h, min, max);
}

/** 把经度折回 [-180, 180) */
export const wrapLon = (lon: number): number => ((((lon + 180) % 360) + 360) % 360) - 180;

export interface LatCode {
  zh: string;
  code: string;
}

export const latCode = (lat: number): LatCode => {
  const value = Math.round(lat * 10) / 10;
  if (value === 0) return { zh: '赤道', code: '0°' };
  if (Math.abs(value) === 90) return { zh: value > 0 ? '北极点' : '南极点', code: `90°${value > 0 ? 'N' : 'S'}` };
  return { zh: `${value > 0 ? '北纬' : '南纬'} ${Math.abs(value)}°`, code: `${Math.abs(value)}°${value > 0 ? 'N' : 'S'}` };
};

export const lonCode = (lon: number): LatCode => {
  const value = Math.round(wrapLon(lon) * 10) / 10;
  if (value === 0) return { zh: '0° 经线', code: '0°' };
  if (Math.abs(value) === 180) return { zh: '180° 经线', code: '180°' };
  return { zh: `${value > 0 ? '东经' : '西经'} ${Math.abs(value)}°`, code: `${Math.abs(value)}°${value > 0 ? 'E' : 'W'}` };
};

export const latBand = (lat: number): string => {
  const value = Math.round(Math.abs(lat) * 10) / 10;
  if (value === 30) return '低、中纬度的分界';
  if (value === 60) return '中、高纬度的分界';
  if (value < 30) return '低纬度';
  if (value < 60) return '中纬度';
  return '高纬度';
};

export const hemiNS = (lat: number): string => (lat > 0 ? '北半球' : lat < 0 ? '南半球' : '南北半球的分界');

export const hemiEW = (lon: number): string => {
  const value = wrapLon(lon);
  if (value === -20 || value === 160) return '东西半球的分界';
  return value > -20 && value < 160 ? '东半球' : '西半球';
};

export interface GlobeStep {
  key: 'globe' | 'lat' | 'lon' | 'grid';
  name: string;
  caption: string;
}

/** /globe 四步（原站 c-B-gbQlD_.js 的 L） */
export const GLOBE_STEPS: readonly GlobeStep[] = [
  { key: 'globe', name: '认识地球仪', caption: '桌上的地球仪' },
  { key: 'lat', name: '纬线和纬度', caption: '地球仪上的纬线' },
  { key: 'lon', name: '经线和经度', caption: '地球仪上的经线' },
  { key: 'grid', name: '用经纬网定位', caption: '经纬网' },
];

export interface GlobeCity {
  n: string;
  lat: number;
  lon: number;
}

export const GLOBE_CITIES: readonly GlobeCity[] = [
  { n: '北京', lat: 39.9, lon: 116.4 },
  { n: '伦敦', lat: 51.5, lon: -0.1 },
  { n: '纽约', lat: 40.7, lon: -74 },
  { n: '悉尼', lat: -33.9, lon: 151.2 },
  { n: '开普敦', lat: -33.9, lon: 18.4 },
  { n: '里约热内卢', lat: -22.9, lon: -43.2 },
];

export interface GlobeChallenge {
  lat: number;
  lon: number;
  where: string;
}

/** 定位挑战目标（原站 c-B-gbQlD_.js 的 a） */
export const GLOBE_CHALLENGES: readonly GlobeChallenge[] = [
  { lat: 30, lon: 120, where: '中国杭州附近' },
  { lat: 0, lon: 0, where: '大西洋的几内亚湾，赤道与本初子午线的交点' },
  { lat: 40, lon: -74, where: '美国纽约附近' },
  { lat: -34, lon: 18, where: '南非开普敦附近' },
  { lat: 60, lon: 30, where: '俄罗斯圣彼得堡附近' },
  { lat: -23.5, lon: -46.6, where: '巴西圣保罗附近，紧挨着南回归线' },
  { lat: 35.7, lon: 139.7, where: '日本东京' },
];

/** 经纬度 → 单位球坐标（与原站 globe 场景的 uo() 一致：x=cos(lat)cos(lon), y=sin(lat), z=-cos(lat)sin(lon)） */
export function lonLatToVec3(lon: number, lat: number, out = new THREE.Vector3(), radius = 1): THREE.Vector3 {
  return out.set(
    Math.cos(lat * DEG) * Math.cos(lon * DEG) * radius,
    Math.sin(lat * DEG) * radius,
    -Math.cos(lat * DEG) * Math.sin(lon * DEG) * radius,
  );
}

/** 单位球坐标 → [经度, 纬度] */
export function vec3ToLonLat(point: THREE.Vector3): [number, number] {
  const lon = Math.atan2(-point.z, point.x) / DEG;
  return [lon, Math.asin(clamp(point.y, -1, 1)) / DEG];
}

// ───────────────────────── 程序化物理地球纹理 ─────────────────────────
let landFeature: ReturnType<typeof feature> | null = null;

function getLand(): ReturnType<typeof feature> {
  if (!landFeature) {
    const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
    landFeature = feature(topology, topology.objects.land);
  }
  return landFeature;
}

type LandRing = number[][];

/** 取出 land-110m 的外环和湖环。偶奇填充会把湖留成海。 */
function landPolygons(): LandRing[][] {
  const land = getLand() as {
    features?: Array<{ geometry?: { type?: string; coordinates?: unknown } }>;
    geometry?: { type?: string; coordinates?: unknown };
  };
  const features = land.features ?? [land];
  const polygons: LandRing[][] = [];
  for (const item of features) {
    const geometry = item.geometry;
    if (!geometry?.coordinates) continue;
    if (geometry.type === 'Polygon') polygons.push(geometry.coordinates as LandRing[]);
    else if (geometry.type === 'MultiPolygon') {
      for (const polygon of geometry.coordinates as LandRing[][]) polygons.push(polygon);
    }
  }
  return polygons;
}

const landCoverCache = new Map<string, Uint8Array>();

/**
 * 等距圆柱陆地掩码。岸线按纬度扫描，跨日界线的边先切开。
 * 不走画布描边：软件渲染上把整条世界海岸描几遍会卡数分钟，
 * 而短边直接配对会把大陆涂成横条。
 */
export function rasterLandCover(width: number, height: number): Uint8Array {
  const key = `${width}x${height}`;
  const cached = landCoverCache.get(key);
  if (cached) return cached;
  const hits: number[][] = Array.from({ length: height }, () => []);
  const rowOf = (lat: number): number => ((90 - lat) / 180) * height - 0.5;
  const emit = (x1: number, y1: number, x2: number, y2: number): void => {
    if (Math.abs(x2 - x1) > 180) {
      const x2u = x2 + (x1 > 0 ? 360 : -360);
      const edge = x1 > 0 ? 180 : -180;
      const denom = x2u - x1;
      if (Math.abs(denom) < 1e-9) return;
      const t = (edge - x1) / denom;
      const yc = y1 + t * (y2 - y1);
      emit(x1, y1, edge, yc);
      emit(-edge, yc, x2, y2);
      return;
    }
    if (y1 === y2) return;
    const yTop = Math.max(y1, y2);
    const yBot = Math.min(y1, y2);
    let rowA = Math.ceil(rowOf(yTop) - 1e-9);
    let rowB = Math.floor(rowOf(yBot) + 1e-9);
    if (rowA < 0) rowA = 0;
    if (rowB >= height) rowB = height - 1;
    for (let row = rowA; row <= rowB; row += 1) {
      const lat = 90 - ((row + 0.5) / height) * 180;
      if (lat > yTop || lat < yBot) continue;
      const t = (lat - y1) / (y2 - y1);
      if (t < -1e-6 || t > 1 + 1e-6) continue;
      hits[row].push(x1 + t * (x2 - x1));
    }
  };
  for (const polygon of landPolygons()) {
    for (const ring of polygon) {
      for (let i = 0; i < ring.length - 1; i += 1) {
        emit(ring[i][0], ring[i][1], ring[i + 1][0], ring[i + 1][1]);
      }
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
        emit(last[0], last[1], first[0], first[1]);
      }
    }
  }
  const mask = new Uint8Array(width * height);
  for (let row = 0; row < height; row += 1) {
    const xs = hits[row].sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      let c0 = Math.ceil(((xs[i] + 180) / 360) * width - 0.5);
      let c1 = Math.floor(((xs[i + 1] + 180) / 360) * width - 0.5);
      if (c1 < c0) continue;
      if (c0 < 0) c0 = 0;
      if (c1 >= width) c1 = width - 1;
      const base = row * width;
      for (let col = c0; col <= c1; col += 1) mask[base + col] = 1;
    }
  }
  landCoverCache.set(key, mask);
  return mask;
}

/** 256×256 随机表，供双线性值噪声使用（比逐像素哈希快一个数量级） */
const NOISE_SIZE = 256;
const noiseTable = (() => {
  const table = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  let state = 20240607;
  for (let i = 0; i < table.length; i += 1) {
    state = (state * 16807) % 2147483647;
    table[i] = (state - 1) / 2147483646;
  }
  return table;
})();

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const x0 = xi & 255;
  const x1 = (xi + 1) & 255;
  const y0 = (yi & 255) * NOISE_SIZE;
  const y1 = ((yi + 1) & 255) * NOISE_SIZE;
  const a = noiseTable[y0 + x0];
  const b = noiseTable[y0 + x1];
  const c = noiseTable[y1 + x0];
  const d = noiseTable[y1 + x1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export interface EarthTextureResult {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
}

const earthBaseBySize = new Map<string, HTMLCanvasElement>();

/** 按分辨率缓存的程序化底图（只生成一次；调用方拿到独立 canvas 拷贝再封装纹理） */
function earthBaseCanvas(width: number, height: number, relief = true): HTMLCanvasElement {
  const key = `${width}x${height}${relief ? '' : ':flat'}`;
  const hit = earthBaseBySize.get(key);
  if (hit) return hit;
  const [canvas, ctx] = canvas2d(width, height);
  const land = getLand();
  const projection = geoEquirectangular()
    .scale(width / (2 * Math.PI))
    .translate([width / 2, height / 2])
    .precision(0.2);
  const path = geoPath(projection, ctx);

  // 1) 海洋：赤道暖蓝、两极深蓝
  const ocean = ctx.createLinearGradient(0, 0, 0, height);
  ocean.addColorStop(0, '#12365a');
  ocean.addColorStop(0.18, '#14456f');
  ocean.addColorStop(0.5, '#1a5c8c');
  ocean.addColorStop(0.82, '#14456f');
  ocean.addColorStop(1, '#12365a');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, width, height);

  // 2) 大陆架：沿海岸线由宽到窄叠三层浅蓝
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  path(land as never);
  for (const [lineWidth, alpha] of [
    [width * 0.012, 0.1],
    [width * 0.007, 0.14],
    [width * 0.003, 0.2],
  ]) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = `rgba(96,168,206,${alpha})`;
    ctx.stroke();
  }
  ctx.restore();

  // 3) 陆地：裁剪后按纬度铺生物群系渐变
  ctx.save();
  ctx.beginPath();
  path(land as never);
  ctx.clip();
  const landGradient = ctx.createLinearGradient(0, 0, 0, height);
  const stops: Array<[number, string]> = [
    [0, '#f4f7fa'],
    [0.06, '#eef3f6'],
    [0.12, '#b9c7b4'],
    [0.2, '#7f9a78'],
    [0.27, '#5f8557'],
    [0.33, '#8f9a5e'],
    [0.39, '#c2b06e'],
    [0.44, '#b79a5c'],
    [0.5, '#4f8a4b'],
    [0.56, '#3f7a41'],
    [0.62, '#6f8f4c'],
    [0.69, '#a89a5e'],
    [0.76, '#7f9a78'],
    [0.84, '#c6d0d6'],
    [0.92, '#f2f6f9'],
    [1, '#ffffff'],
  ];
  for (const [offset, color] of stops) landGradient.addColorStop(offset, color);
  ctx.fillStyle = landGradient;
  ctx.fillRect(0, 0, width, height);

  // 4) 柔和山脉地形着色 + 沙漠/森林斑块（逐像素，值噪声）。软件渲染可跳过，气候色带另算。
  if (!relief) {
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    path(land as never);
    ctx.lineWidth = Math.max(1, width / 2048);
    ctx.strokeStyle = 'rgba(18,42,66,.28)';
    ctx.stroke();
    ctx.restore();
    earthBaseBySize.set(key, canvas);
    return canvas;
  }
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const invW = 1 / width;
  const invH = 1 / height;
  for (let y = 0; y < height; y += 1) {
    const lat = 90 - (y + 0.5) * invH * 180;
    const absLat = Math.abs(lat);
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // 海洋像素（蓝通道显著高于红通道）只加极轻微的深浅变化
      const isSea = b > r + 40;
      const nx = x * invW * 90;
      const ny = y * invH * 45;
      if (isSea) {
        const n = valueNoise(nx * 0.6, ny * 0.6) - 0.5;
        data[i] = r + n * 6;
        data[i + 1] = g + n * 8;
        data[i + 2] = b + n * 10;
        continue;
      }
      const ridge = valueNoise(nx, ny) * 0.55 + valueNoise(nx * 2.1 + 13.7, ny * 2.1 + 5.3) * 0.3 + valueNoise(nx * 4.7 + 3.1, ny * 4.7 + 9.2) * 0.15;
      // 山脉：噪声高处更亮（雪线/岩石），低处更暗（植被）
      const relief = (ridge - 0.5) * 46;
      // 干旱带（15°–32°）偏黄，湿热带偏绿
      const dry = Math.exp(-Math.pow((absLat - 24) / 9, 2)) * (valueNoise(nx * 0.35 + 40, ny * 0.35 + 11) - 0.35);
      const wet = Math.exp(-Math.pow(absLat / 12, 2)) * 0.35;
      let nr = r + relief + dry * 40 - wet * 26;
      let ng = g + relief + dry * 22 - wet * 6;
      let nb = b + relief * 0.8 - dry * 26 - wet * 20;
      // 高纬冰雪
      if (absLat > 62) {
        const snow = Math.min(1, (absLat - 62) / 14) * (0.55 + ridge * 0.6);
        nr += (236 - nr) * snow;
        ng += (242 - ng) * snow;
        nb += (248 - nb) * snow;
      }
      data[i] = nr;
      data[i + 1] = ng;
      data[i + 2] = nb;
    }
  }
  ctx.putImageData(image, 0, 0);
  ctx.restore();

  // 5) 海岸墨线（很淡，让海陆交界在球面上更干净）
  ctx.save();
  ctx.beginPath();
  path(land as never);
  ctx.lineWidth = Math.max(1, width / 2048);
  ctx.strokeStyle = 'rgba(18,42,66,.28)';
  ctx.stroke();
  ctx.restore();

  earthBaseBySize.set(key, canvas);
  return canvas;
}

/**
 * 4096×2048 程序化物理地球：自然海洋深浅渐变 + 海岸浅滩 + 纬度生物群系陆地 + 柔和山脉地形着色。
 * 完全离线（world-atlas/land-110m + d3-geo），不请求任何外部图片。
 */
export function createEarthTexture(
  renderer: THREE.WebGLRenderer,
  { width = 4096, height = 2048, relief = true }: { width?: number; height?: number; relief?: boolean } = {},
): EarthTextureResult {
  const base = earthBaseCanvas(width, height, relief);
  const [canvas, ctx] = canvas2d(width, height);
  ctx.drawImage(base, 0, 0, width, height);
  const texture = asTexture(canvas, renderer);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return { canvas, texture };
}

// ───────────────────────── 全球陆地掩码（2048×1024 · 模块级缓存） ─────────────────────────
const LAND_MASK_W = 2048;
const LAND_MASK_H = 1024;
let landMaskCache: Uint8Array | null = null;

function landMaskData(): Uint8Array {
  if (landMaskCache) return landMaskCache;
  const canvas = document.createElement('canvas');
  canvas.width = LAND_MASK_W;
  canvas.height = LAND_MASK_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    landMaskCache = new Uint8Array(LAND_MASK_W * LAND_MASK_H);
    return landMaskCache;
  }
  const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
  const land = feature(topology, topology.objects.land);
  const projection = geoEquirectangular()
    .scale(LAND_MASK_W / (2 * Math.PI))
    .translate([LAND_MASK_W / 2, LAND_MASK_H / 2])
    .precision(0.2);
  const path = geoPath(projection, ctx);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  path(land as never);
  ctx.fill();
  const rgba = ctx.getImageData(0, 0, LAND_MASK_W, LAND_MASK_H).data;
  const data = new Uint8Array(LAND_MASK_W * LAND_MASK_H);
  for (let i = 0; i < data.length; i += 1) data[i] = rgba[i * 4] > 127 ? 255 : 0;
  landMaskCache = data;
  return data;
}

/** 全球陆地掩码 0–1（双线性采样，与场景 helpers 中的同名函数语义一致） */
export function worldLandMask(lon: number, lat: number): number {
  const data = landMaskData();
  const fx = Math.min(LAND_MASK_W - 1.001, Math.max(0, ((lon + 180) / 360) * LAND_MASK_W - 0.5));
  const fy = Math.min(LAND_MASK_H - 1.001, Math.max(0, ((90 - lat) / 180) * LAND_MASK_H - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const at = (x: number, y: number): number => data[y * LAND_MASK_W + x] / 255;
  const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
  const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

/** 判断某个经纬度是否落在陆地上（用陆地多边形做射线法，供后续波次的数据球使用） */
export function isLand(lon: number, lat: number): boolean {
  const land = getLand() as unknown as { features?: Array<{ geometry: { type: string; coordinates: unknown } }> };
  const point: [number, number] = [lon, lat];
  const inRing = (ring: number[][]): boolean => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const polygons = (geometry: { type: string; coordinates: unknown }): number[][][][] => {
    if (geometry.type === 'Polygon') return [geometry.coordinates as number[][][]];
    if (geometry.type === 'MultiPolygon') return geometry.coordinates as number[][][][];
    return [];
  };
  void point;
  for (const item of land.features ?? []) {
    for (const polygon of polygons(item.geometry)) {
      if (polygon.length && inRing(polygon[0])) return true;
    }
  }
  return false;
}
