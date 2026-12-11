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

const flatEarthCache = new Map<string, Uint8Array>();

/**
 * 不创建画布的等距圆柱底图。软件渲染上第一次 Canvas2D 会卡约一分半，
 * 五带冷启动改走这条扫描线填充，大陆仍是 land-110m 的多边形，不是横条。
 */
export function rasterFlatEarthPixels(width: number, height: number): Uint8Array {
  const key = `${width}x${height}`;
  const hit = flatEarthCache.get(key);
  if (hit) return hit;
  const scale = width / (2 * Math.PI);
  const project = (lon: number, lat: number): [number, number] => [
    lon * DEG * scale + width / 2,
    height / 2 - lat * DEG * scale,
  ];
  const land = getLand() as { features?: Array<{ geometry?: { type?: string; coordinates?: unknown } }> };
  const buckets: number[][] = Array.from({ length: height }, () => []);
  const addEdge = (x0: number, y0: number, x1: number, y1: number): void => {
    if (y0 === y1) return;
    // 跨日界线的弦会把整行涂成陆地。环在 ±180 已被切开，这条弦丢掉。
    if (Math.abs(x1 - x0) > width * 0.5) return;
    const yStart = Math.ceil(Math.min(y0, y1));
    const yStop = Math.min(height - 1, Math.floor(Math.max(y0, y1) - 1e-6));
    if (yStop < yStart) return;
    const wind = y1 > y0 ? 1 : -1;
    const dx = (x1 - x0) / (y1 - y0);
    let y = Math.max(0, yStart);
    let x = x0 + (y - y0) * dx;
    for (; y <= yStop; y += 1, x += dx) {
      buckets[y].push(x, wind);
    }
  };
  for (const item of land.features ?? []) {
    const geometry = item.geometry;
    if (!geometry?.coordinates || !geometry.type) continue;
    const polys = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) as number[][][][];
    for (const poly of polys) {
      for (const ring of poly) {
        for (let i = 0; i < ring.length - 1; i += 1) {
          const a = project(ring[i][0], ring[i][1]);
          const b = project(ring[i + 1][0], ring[i + 1][1]);
          addEdge(a[0], a[1], b[0], b[1]);
        }
      }
    }
  }
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const bucket = buckets[y];
    if (bucket.length < 4) continue;
    const count = bucket.length / 2;
    const order = Array.from({ length: count }, (_, index) => index);
    order.sort((i, j) => bucket[i * 2] - bucket[j * 2]);
    let wind = 0;
    let cursor = 0;
    for (const index of order) {
      const x = bucket[index * 2];
      const next = Math.max(0, Math.min(width, Math.round(x)));
      if (wind !== 0 && next > cursor) mask.fill(1, y * width + cursor, y * width + next);
      wind += bucket[index * 2 + 1];
      cursor = next;
    }
  }
  const ocean: Array<[number, number, number, number]> = [
    [0, 0x12, 0x36, 0x5a],
    [0.18, 0x14, 0x45, 0x6f],
    [0.5, 0x1a, 0x5c, 0x8c],
    [0.82, 0x14, 0x45, 0x6f],
    [1, 0x12, 0x36, 0x5a],
  ];
  const biome: Array<[number, number, number, number]> = [
    [0, 0xf4, 0xf7, 0xfa],
    [0.12, 0xb9, 0xc7, 0xb4],
    [0.27, 0x5f, 0x85, 0x57],
    [0.39, 0xc2, 0xb0, 0x6e],
    [0.5, 0x4f, 0x8a, 0x4b],
    [0.62, 0x6f, 0x8f, 0x4c],
    [0.76, 0x7f, 0x9a, 0x78],
    [0.92, 0xf2, 0xf6, 0xf9],
    [1, 0xff, 0xff, 0xff],
  ];
  const sample = (stops: Array<[number, number, number, number]>, t: number): [number, number, number] => {
    let i = 0;
    while (i < stops.length - 2 && t > stops[i + 1][0]) i += 1;
    const a = stops[i];
    const b = stops[i + 1];
    const u = a[0] === b[0] ? 0 : (t - a[0]) / (b[0] - a[0]);
    return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u];
  };
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const t = (y + 0.5) / height;
    const sea = sample(ocean, t);
    const ground = sample(biome, t);
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const color = mask[y * width + x] ? ground : sea;
      data[i] = color[0];
      data[i + 1] = color[1];
      data[i + 2] = color[2];
      data[i + 3] = 255;
    }
  }
  flatEarthCache.set(key, data);
  return data;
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

/** 经度方向闭合的海面噪声。x = 0 与 x = width 取同一值，日界线两侧不再差一截。 */
function periodicSeaNoise(x: number, y: number, width: number, height: number): number {
  const period = 90;
  const nx = (x / width) * period;
  const ny = (y / height) * 45;
  const xw = nx - Math.floor(nx / period) * period;
  const blend = xw / period;
  const n0 = valueNoise(xw * 0.6, ny * 0.6);
  const n1 = valueNoise((xw - period) * 0.6, ny * 0.6);
  return n0 * (1 - blend) + n1 * blend;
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

  // 2) 大陆架。软件渲染的五带底图不描这三刀宽线：SwiftShader 上整幅陆地描边是分钟级，
  // 而且日界线裁切会被描成一条竖缝。大陆轮廓仍用下面这一次矢量填充。
  if (relief) {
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
  }

  // 3) 陆地：裁剪后按纬度铺生物群系渐变。一次填充，不改成逐行扫描。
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
        const n = periodicSeaNoise(x, y, width, height) - 0.5;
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
  // 中央太平洋对着经度 ±180。大陆架描边会沿日界线裁切留下一条浅竖线。
  // 只在中纬开阔海面，用带内的海色按同一套闭合噪声重写这条约 3°，左右缘因此同色。
  // 不改陆地面，也不在整圈上做宽色带，球面左缘不会多出一条暗带。
  if (relief) {
    const image = ctx.getImageData(0, 0, width, height);
    const pixels = image.data;
    const bleed = Math.max(2, Math.round((width * 3.2) / 360));
    const isLand = (r: number, g: number, b: number): boolean =>
      (g > b + 8 && r > 60 && b < 210) || (r > 210 && g > 210 && b > 210);
    for (let y = 0; y < height; y += 1) {
      const lat = 90 - ((y + 0.5) / height) * 180;
      if (Math.abs(lat) > 55) continue;
      const row = y * width * 4;
      const leftRef = row + bleed * 4;
      const rightRef = row + (width - 1 - bleed) * 4;
      const leftSea = !isLand(pixels[leftRef], pixels[leftRef + 1], pixels[leftRef + 2]);
      const rightSea = !isLand(pixels[rightRef], pixels[rightRef + 1], pixels[rightRef + 2]);
      if (!leftSea || !rightSea) continue;
      const nLeft = periodicSeaNoise(bleed, y, width, height);
      const nRight = periodicSeaNoise(width - 1 - bleed, y, width, height);
      for (let k = 0; k < bleed; k += 1) {
        const pairs = [
          [k, leftRef, nLeft],
          [width - 1 - k, rightRef, nRight],
        ] as const;
        for (const [x, ref, nRef] of pairs) {
          const i = row + x * 4;
          if (isLand(pixels[i], pixels[i + 1], pixels[i + 2])) continue;
          const dn = periodicSeaNoise(x, y, width, height) - nRef;
          pixels[i] = pixels[ref] + dn * 6;
          pixels[i + 1] = pixels[ref + 1] + dn * 8;
          pixels[i + 2] = pixels[ref + 2] + dn * 10;
        }
      }
      for (let k = 0; k < 2; k += 1) {
        const iL = row + k * 4;
        const iR = row + (width - 1 - k) * 4;
        if (isLand(pixels[iL], pixels[iL + 1], pixels[iL + 2]) || isLand(pixels[iR], pixels[iR + 1], pixels[iR + 2])) continue;
        for (let c = 0; c < 3; c += 1) {
          const avg = (pixels[iL + c] + pixels[iR + c]) * 0.5;
          pixels[iL + c] = avg;
          pixels[iR + c] = avg;
        }
      }
    }
    ctx.putImageData(image, 0, 0);
  }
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
  // 只补凹角，不把陆地擦成海。朝鲜半岛和窄海峡都留在这张全球掩码里。
  for (let pass = 0; pass < 2; pass += 1) {
    const add: number[] = [];
    for (let y = 1; y < LAND_MASK_H - 1; y += 1) {
      for (let x = 1; x < LAND_MASK_W - 1; x += 1) {
        const id = y * LAND_MASK_W + x;
        if (data[id] >= 128) continue;
        let landNeighbors = 0;
        if (data[id - 1] >= 128) landNeighbors += 1;
        if (data[id + 1] >= 128) landNeighbors += 1;
        if (data[id - LAND_MASK_W] >= 128) landNeighbors += 1;
        if (data[id + LAND_MASK_W] >= 128) landNeighbors += 1;
        if (landNeighbors >= 3) add.push(id);
      }
    }
    for (const id of add) data[id] = 255;
  }
  // 顶点海陆跟着这张掩码走。只模糊山东和渤海，朝鲜半岛（经度 ≥ 123.6）和辽东颈不写。
  const maskLon = (x: number): number => ((x + 0.5) / LAND_MASK_W) * 360 - 180;
  const maskLat = (y: number): number => 90 - ((y + 0.5) / LAND_MASK_H) * 180;
  const inShandong = (x: number, y: number): boolean => {
    const lon = maskLon(x);
    const lat = maskLat(y);
    if (lon >= 123.6 || lon < 117.2 || lat < 34.6) return false;
    if (lon >= 121.15 && lat >= 38.15) return false;
    const shandong = lon <= 122.98 && lat <= 38.1;
    const bohai = lon <= 120.9 && lat >= 37.5 && lat <= 41.2;
    return shandong || bohai;
  };
  const x0 = Math.max(1, Math.round(((117.2 + 180) / 360) * LAND_MASK_W));
  const x1 = Math.min(LAND_MASK_W - 2, Math.round(((122.98 + 180) / 360) * LAND_MASK_W));
  const yNorth = Math.max(1, Math.round(((90 - 41.2) / 180) * LAND_MASK_H));
  const ySouth = Math.min(LAND_MASK_H - 2, Math.round(((90 - 34.6) / 180) * LAND_MASK_H));
  const rad = 4;
  const horizontal = new Float32Array(LAND_MASK_W * LAND_MASK_H);
  const yFrom = Math.max(0, yNorth - rad);
  const yTo = Math.min(LAND_MASK_H - 1, ySouth + rad);
  for (let y = yFrom; y <= yTo; y += 1) {
    const prefix = new Float32Array(LAND_MASK_W + 1);
    const base = y * LAND_MASK_W;
    for (let x = 0; x < LAND_MASK_W; x += 1) prefix[x + 1] = prefix[x] + (data[base + x] >= 128 ? 1 : 0);
    for (let x = 0; x < LAND_MASK_W; x += 1) {
      const a = Math.max(0, x - rad);
      const b = Math.min(LAND_MASK_W - 1, x + rad);
      horizontal[base + x] = (prefix[b + 1] - prefix[a]) / (b - a + 1);
    }
  }
  for (let y = yNorth; y <= ySouth; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      if (!inShandong(x, y)) continue;
      let sum = 0;
      let count = 0;
      for (let yy = y - rad; yy <= y + rad; yy += 1) {
        if (yy < 0 || yy >= LAND_MASK_H) continue;
        sum += horizontal[yy * LAND_MASK_W + x];
        count += 1;
      }
      data[y * LAND_MASK_W + x] = sum / count >= 0.5 ? 255 : 0;
    }
  }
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
