/**
 * 地形/沙盘公共工具（1:1 复刻原站 island-BNTSAbTI.js + c-Bh2rozOp.js 中的 CPU 侧地形管线）。
 *
 * 高度函数与等高线复用 `src/data/island.ts`（原站 island-BNTSAbTI.js 的 1:1 移植），
 * 这里补充：世界坐标映射、河道追踪与河宽曲线、顶点场（AO/曲率/湿度）、高度场网格、
 * 沿高度场求交、树木与渔村散布。
 */
import * as THREE from 'three';
import {
  ISLAND_PEAK,
  ISLAND_PEAK2,
  ISLAND_SCALE_METERS,
  islandHeight,
  islandGrid,
  ISLAND_GRID,
  type UV,
} from '@/data/island';

// ───────────────────────── 世界坐标映射（原站 e-BRUP-7Ic.js / c-Bh2rozOp.js） ─────────────────────────
/** 小岛在 uv 域里的裁切框 */
export const ISLAND_BOX = { u0: 0.08, u1: 0.92, v0: 0.15, v1: 0.91 } as const;
/** uv → 世界单位 */
export const ISLAND_WORLD = 30;
/** 米 → 世界单位（3 / 8000） */
export const ISLAND_HT = 3 / ISLAND_SCALE_METERS;
export const ISLAND_KZL = ISLAND_HT * ISLAND_WORLD;
/** 地质箱底（米）与海床钳制（米） */
export const ISLAND_ZB = -270;
export const ISLAND_ZF = -150;
export const ISLAND_Y0 = ISLAND_ZB * ISLAND_KZL;
/** 场景曝光（原站 Ft） */
export const ISLAND_EXPOSURE = 0.74;

export const uvToX = (u: number): number => (u - 0.5) * ISLAND_WORLD;
export const uvToZ = (v: number): number => (v - 0.53) * ISLAND_WORLD;
export const xToU = (x: number): number => x / ISLAND_WORLD + 0.5;
export const zToV = (z: number): number => z / ISLAND_WORLD + 0.53;

/** 海拔（米）→ 世界 Y；hs 为立体缩放，hk 为压平系数（1 = 完全压平） */
export const heightToY = (h: number, hs = 1, hk = 1): number =>
  ISLAND_Y0 + (Math.max(h, ISLAND_ZF) - ISLAND_ZB) * ISLAND_KZL * hs + 0.03 * (1 - hk);

/** 原站的高度夸大曲线 Ya */
export const heightExaggeration = (t: number): number =>
  t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.5 * Math.pow(t - 1, 3) + 1.5 * Math.pow(t - 1, 2);

export const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, v: number): number => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// ───────────────────────── CPU 噪声（原站 me/no/m0） ─────────────────────────
export function hash2(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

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

/** 坡度（米/米），原站 so() */
export const islandSlope = (u: number, v: number): number =>
  Math.hypot(islandHeight(u + 0.002, v) - islandHeight(u - 0.002, v), islandHeight(u, v + 0.002) - islandHeight(u, v - 0.002)) /
  (0.004 * ISLAND_SCALE_METERS);

// ───────────────────────── 河道（原站 ja / Na / f0 / ao） ─────────────────────────
export interface RiverPath {
  pts: Array<[number, number]>;
  /** 沿程河宽（uv） */
  w: number[];
  /** 沿程河岸湿度 0..1 */
  a: number[];
  main: boolean;
}

export interface RiverTrace {
  pts: Array<[number, number]>;
  end: 'sea' | 'join';
  at?: number;
}

/** 从 (u, v) 出发顺坡而下追踪河道；join 给出时可并入主河道 */
export function traceRiver(u: number, v: number, join: ReadonlyArray<readonly [number, number]> | null = null): RiverTrace {
  const pts: Array<[number, number]> = [[u, v]];
  let cu = u;
  let cv = v;
  let du = 0;
  let dv = 0;
  let best = islandHeight(u, v);
  let stall = 0;
  let bestIndex = 0;
  for (let step = 0; step < 1500; step += 1) {
    const gu = (islandHeight(cu + 0.0015, cv) - islandHeight(cu - 0.0015, cv)) / 0.003;
    const gv = (islandHeight(cu, cv + 0.0015) - islandHeight(cu, cv - 0.0015)) / 0.003;
    const gl = Math.hypot(gu, gv) || 1;
    du = du * 0.55 - gu / gl;
    dv = dv * 0.55 - gv / gl;
    const dl = Math.hypot(du, dv) || 1;
    cu += (du / dl) * 0.0016;
    cv += (dv / dl) * 0.0016;
    const h = islandHeight(cu, cv);
    pts.push([cu, cv]);
    if (h < -3) return { pts, end: 'sea' };
    if (join) {
      let nearest = 1;
      let index = -1;
      join.forEach((point, i) => {
        const distance = Math.hypot(point[0] - cu, point[1] - cv);
        if (distance < nearest) {
          nearest = distance;
          index = i;
        }
      });
      if (nearest < 0.004) {
        pts.push([join[index][0], join[index][1]]);
        return { pts, end: 'join', at: index };
      }
    }
    if (h < best - 0.5) {
      best = h;
      stall = 0;
      bestIndex = pts.length - 1;
    } else if (++stall > 60) {
      pts.length = bestIndex + 1;
      break;
    }
  }
  const last = pts[pts.length - 1];
  const rx = last[0] - 0.5;
  const ry = last[1] - 0.53;
  const rl = Math.hypot(rx, ry) || 1;
  for (let i = 1; i < 200; i += 1) {
    const point: [number, number] = [last[0] + (rx / rl) * 0.002 * i, last[1] + (ry / rl) * 0.002 * i];
    pts.push(point);
    if (islandHeight(point[0], point[1]) < -3) break;
  }
  return { pts, end: 'sea' };
}

/** Chaikin 细分 */
export function chaikin(points: ReadonlyArray<readonly [number, number]>, rounds = 2): Array<[number, number]> {
  let current = points.map((point) => [point[0], point[1]] as [number, number]);
  for (let r = 0; r < rounds; r += 1) {
    const next: Array<[number, number]> = [current[0]];
    for (let i = 0; i < current.length - 1; i += 1) {
      const a = current[i];
      const b = current[i + 1];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  return current;
}

function dressRiver(
  river: { pts: Array<[number, number]>; w0: number; w1: number; main: boolean },
): RiverPath {
  const pts = river.pts;
  const count = pts.length;
  const widths: number[] = [];
  const alphas: number[] = [];
  const centers: Array<[number, number]> = [];
  let phase = hash2(count, 3) * 6.283;
  let peak = 0;
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    const h = islandHeight(pts[i][0], pts[i][1]);
    const width = lerp(river.w0, river.w1, Math.pow(t, 0.8));
    peak = Math.max(peak, clamp(25 - h, 0, 21) / 21);
    const w = width * (river.main ? 1 + 1.4 * peak : 1);
    if (i) {
      phase += (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * 2 * Math.PI) / (width * 16);
    }
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(count - 1, i + 1)];
    const tx = next[0] - prev[0];
    const ty = next[1] - prev[1];
    const tl = Math.hypot(tx, ty) || 1;
    const flat = 1 - clamp((islandSlope(pts[i][0], pts[i][1]) - 0.04) / 0.16, 0, 1);
    const taper = clamp(t / 0.1, 0, 1) * (river.main ? 1 : clamp((1 - t) / 0.07, 0, 1));
    const meander = width * 1.3 * flat * taper * clamp((h - 14) / 26, 0, 1) * (Math.sin(phase) + 0.3 * Math.sin(phase * 2.3 + 1.7));
    centers.push([pts[i][0] - (ty / tl) * meander, pts[i][1] + (tx / tl) * meander]);
    const alpha = river.main ? clamp(t / 0.12, 0, 1) : clamp((t - 0.05) / 0.4, 0, 1);
    widths.push(w * (0.35 + 0.65 * alpha));
    alphas.push(alpha);
  }
  return { pts: centers, w: widths, a: alphas, main: river.main };
}

let riverCache: RiverPath[] | null = null;

/** 主河道 + 4 条支流（原站 ao） */
export function islandRivers(): readonly RiverPath[] {
  if (riverCache) return riverCache;
  let main = traceRiver(0.518, 0.43).pts;
  const tail = ISLAND_VALLEY_TAIL.filter((point) => point[1] > main[main.length - 1][1] + 0.01).map(
    (point) => [point[0], point[1]] as [number, number],
  );
  if (islandHeight(main[main.length - 1][0], main[main.length - 1][1]) > 0) main = main.concat(tail);
  const smoothed = chaikin(main, 3);
  const rivers: RiverPath[] = [dressRiver({ pts: smoothed, w0: 0.0022, w1: 0.006, main: true })];
  for (const [u, v, width] of [
    [0.36, 0.31, 0.0013],
    [0.25, 0.47, 0.0013],
    [0.3, 0.6, 0.0013],
    [0.7, 0.55, 0.0013],
  ] as const) {
    const branch = traceRiver(u, v, smoothed);
    rivers.push(dressRiver({ pts: chaikin(branch.pts, 2), w0: width * 0.8, w1: width * 1.7, main: false }));
  }
  riverCache = rivers;
  return rivers;
}

const ISLAND_VALLEY_TAIL: ReadonlyArray<readonly [number, number]> = [
  [0.535, 0.64],
  [0.545, 0.72],
  [0.555, 0.8],
  [0.56, 0.86],
];

/** 是否靠近河道（原站 oo） */
export function nearRiver(u: number, v: number, radius: number): boolean {
  return islandRivers().some((river) =>
    river.pts.some((point, index) => index % 3 === 0 && river.a[index] > 0.35 && Math.hypot(point[0] - u, point[1] - v) < radius),
  );
}

// ───────────────────────── 渔村农田（原站 qn / pa） ─────────────────────────
export interface FieldSpec {
  c: readonly [number, number];
  w: number;
  h: number;
  a: number;
  col: string;
  z: number;
}

export const ISLAND_FIELDS: readonly FieldSpec[] = (
  [
    { c: [0.385, 0.77], w: 0.034, h: 0.02, a: -0.25, col: '#d9d79c' },
    { c: [0.405, 0.735], w: 0.03, h: 0.018, a: -0.3, col: '#cfd6a0' },
    { c: [0.505, 0.775], w: 0.03, h: 0.02, a: 0.15, col: '#e2d79f' },
  ] as const
).map((field) => ({ ...field, z: Math.round(islandHeight(field.c[0], field.c[1])) }));

/** 木栈桥两端（原站 Tn） */
export const ISLAND_PIER: ReadonlyArray<readonly [number, number]> = [
  [0.452, 0.83],
  [0.456, 0.872],
];

export const ISLAND_VILLAGE: UV = { u: 0.45, v: 0.8 };
export const ISLAND_LIGHT: UV = { u: 0.765, v: 0.36 };

// ───────────────────────── 顶点场与高度场网格（原站 v0） ─────────────────────────
export interface TerrainFields {
  aAO: Float32Array;
  aCv: Float32Array;
  aM: Float32Array;
  /** 双线性采样湿度 */
  mAt: (u: number, v: number) => number;
}

const AO_SCALE = ISLAND_HT * ISLAND_EXPOSURE;

/** 8 方向地平线 AO + 曲率 + 湿度 */
export function buildTerrainFields(segU: number, segV: number): TerrainFields {
  const cols = segU + 1;
  const rows = segV + 1;
  const count = cols * rows;
  const du = (ISLAND_BOX.u1 - ISLAND_BOX.u0) / segU;
  const dv = (ISLAND_BOX.v1 - ISLAND_BOX.v0) / segV;
  const aAO = new Float32Array(count);
  const aCv = new Float32Array(count);
  const aM = new Float32Array(count);
  const heights = new Float32Array(count);
  const gradients = new Float32Array(count * 2);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col;
      const u = ISLAND_BOX.u0 + col * du;
      const v = ISLAND_BOX.v0 + row * dv;
      heights[index] = islandHeight(u, v);
      gradients[index * 2] = ((islandHeight(u + du, v) - islandHeight(u - du, v)) / (2 * du)) * ISLAND_HT;
      gradients[index * 2 + 1] = ((islandHeight(u, v + dv) - islandHeight(u, v - dv)) / (2 * dv)) * ISLAND_HT;
    }
  }
  const at = (col: number, row: number): number =>
    Math.max(heights[clamp(row, 0, segV) * cols + clamp(col, 0, segU)], ISLAND_ZF);
  const dirs: Array<[number, number]> = Array.from({ length: 8 }, (_, i) => [
    Math.cos((i * Math.PI) / 4),
    Math.sin((i * Math.PI) / 4),
  ]);
  const distances = [1.5, 3, 5, 8, 12, 18, 26];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col;
      const h0 = at(col, row);
      const gx = gradients[index * 2] * ISLAND_EXPOSURE;
      const gy = gradients[index * 2 + 1] * ISLAND_EXPOSURE;
      let horizon = 0;
      let near = 0;
      let far = 0;
      for (const [cx, cy] of dirs) {
        let maxSlope = -9;
        for (const distance of distances) {
          const slope = ((at(Math.round(col + cx * distance), Math.round(row + cy * distance)) - h0) * AO_SCALE) / (distance * du);
          if (slope > maxSlope) maxSlope = slope;
        }
        const directional = gx * cx + gy * cy;
        horizon += Math.max(0, maxSlope / Math.hypot(1, maxSlope) - directional / Math.hypot(1, directional));
        near += at(Math.round(col + cx * 3), Math.round(row + cy * 3));
        far += at(Math.round(col + cx * 9), Math.round(row + cy * 9));
      }
      aAO[index] = clamp(1 - (horizon / 8) * 1.8, 0.3, 1);
      const curvature = clamp(((near / 8 - h0) * 0.6 + (far / 8 - h0) * 0.4) / 16, -1.5, 1.5);
      aCv[index] = curvature;
      const u = ISLAND_BOX.u0 + col * du;
      const v = ISLAND_BOX.v0 + row * dv;
      aM[index] =
        0.74 +
        curvature * 0.3 +
        (fbm(u * 38, v * 38) - 0.5) -
        (Math.hypot(gradients[index * 2], gradients[index * 2 + 1]) / 3) * 0.14;
    }
  }
  const mAt = (u: number, v: number): number => {
    const fu = clamp((u - ISLAND_BOX.u0) / du, 0, segU - 0.001);
    const fv = clamp((v - ISLAND_BOX.v0) / dv, 0, segV - 0.001);
    const iu = Math.floor(fu);
    const iv = Math.floor(fv);
    const tu = fu - iu;
    const tv = fv - iv;
    const base = iv * cols + iu;
    return (aM[base] * (1 - tu) + aM[base + 1] * tu) * (1 - tv) + (aM[base + cols] * (1 - tu) + aM[base + cols + 1] * tu) * tv;
  };
  return { aAO, aCv, aM, mAt };
}

export interface HeightfieldMesh {
  geometry: THREE.BufferGeometry;
  fields: TerrainFields;
  segU: number;
  segV: number;
  /** 高度（米）数组，行优先 */
  heights: Float32Array;
  /** 梯度（dh/du, dh/dv）数组 */
  gradients: Float32Array;
}

/** 构建 330 × g 细分高度场网格（顶点 y 由着色器按 aH 实时形变） */
export function buildHeightfieldMesh(segU = 330, segV = Math.round((330 * (ISLAND_BOX.v1 - ISLAND_BOX.v0)) / (ISLAND_BOX.u1 - ISLAND_BOX.u0))): HeightfieldMesh {
  const cols = segU + 1;
  const rows = segV + 1;
  const count = cols * rows;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const aH = new Float32Array(count);
  const aG = new Float32Array(count * 2);
  const du = (ISLAND_BOX.u1 - ISLAND_BOX.u0) / segU;
  const dv = (ISLAND_BOX.v1 - ISLAND_BOX.v0) / segV;
  const heights = new Float32Array(count);
  const gradients = new Float32Array(count * 2);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col;
      const u = ISLAND_BOX.u0 + col * du;
      const v = ISLAND_BOX.v0 + row * dv;
      const h = islandHeight(u, v);
      heights[index] = h;
      aH[index] = h;
      positions[index * 3] = uvToX(u);
      positions[index * 3 + 1] = 0;
      positions[index * 3 + 2] = uvToZ(v);
      uvs[index * 2] = col / segU;
      uvs[index * 2 + 1] = row / segV;
      const gx = (islandHeight(u + du, v) - islandHeight(u - du, v)) / (2 * du);
      const gy = (islandHeight(u, v + dv) - islandHeight(u, v - dv)) / (2 * dv);
      gradients[index * 2] = gx;
      gradients[index * 2 + 1] = gy;
      // 着色器里的 aG 是「米 → 世界」后的坡度分量
      aG[index * 2] = gx * ISLAND_HT;
      aG[index * 2 + 1] = gy * ISLAND_HT;
    }
  }
  const fields = buildTerrainFields(segU, segV);
  const indices = new Uint32Array(segU * segV * 6);
  let cursor = 0;
  for (let row = 0; row < segV; row += 1) {
    for (let col = 0; col < segU; col += 1) {
      const a = row * cols + col;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[cursor++] = a;
      indices[cursor++] = c;
      indices[cursor++] = b;
      indices[cursor++] = b;
      indices[cursor++] = c;
      indices[cursor++] = d;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aH', new THREE.BufferAttribute(aH, 1));
  geometry.setAttribute('aG', new THREE.BufferAttribute(aG, 2));
  geometry.setAttribute('aAO', new THREE.BufferAttribute(fields.aAO, 1));
  geometry.setAttribute('aCv', new THREE.BufferAttribute(fields.aCv, 1));
  geometry.setAttribute('aM', new THREE.BufferAttribute(fields.aM, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 40);
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-20, -6, -20), new THREE.Vector3(20, 12, 20));
  return { geometry, fields, segU, segV, heights, gradients };
}

/** 沿射线与高度场求交（二分法，原站 ka()）；返回 uv 与命中点 */
export function raycastHeightfield(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  hs: number,
  hk: number,
  maxDistance = 400,
): { u: number; v: number; point: THREE.Vector3; height: number } | null {
  const surface = (x: number, z: number): number => {
    const u = xToU(x);
    const v = zToV(z);
    if (u < ISLAND_BOX.u0 || u > ISLAND_BOX.u1 || v < ISLAND_BOX.v0 || v > ISLAND_BOX.v1) return -1e9;
    return heightToY(islandHeight(u, v), hs, hk);
  };
  let prev = 0;
  let prevDiff = origin.y + direction.y * 0 - surface(origin.x, origin.z);
  if (prevDiff < 0) return null;
  const steps = 220;
  for (let i = 1; i <= steps; i += 1) {
    const t = (i / steps) * maxDistance;
    const x = origin.x + direction.x * t;
    const y = origin.y + direction.y * t;
    const z = origin.z + direction.z * t;
    const diff = y - surface(x, z);
    if (diff < 0) {
      let lo = prev;
      let hi = t;
      for (let k = 0; k < 24; k += 1) {
        const mid = (lo + hi) / 2;
        const mx = origin.x + direction.x * mid;
        const my = origin.y + direction.y * mid;
        const mz = origin.z + direction.z * mid;
        if (my - surface(mx, mz) < 0) hi = mid;
        else lo = mid;
      }
      const x2 = origin.x + direction.x * lo;
      const z2 = origin.z + direction.z * lo;
      const u = xToU(x2);
      const v = zToV(z2);
      if (u < ISLAND_BOX.u0 || u > ISLAND_BOX.u1 || v < ISLAND_BOX.v0 || v > ISLAND_BOX.v1) return null;
      const height = islandHeight(u, v);
      return { u, v, point: new THREE.Vector3(x2, heightToY(height, hs, hk), z2), height };
    }
    prev = t;
    prevDiff = diff;
  }
  void prevDiff;
  return null;
}

// ───────────────────────── 树木与渔村散布（原站 x0 / g0） ─────────────────────────
export interface TreeInstance {
  u: number;
  v: number;
  z: number;
  pine: boolean;
  k: number;
  shade: number;
  ry: number;
}

export function scatterTrees(limit: number, mAt?: (u: number, v: number) => number): TreeInstance[] {
  const trees: TreeInstance[] = [];
  for (let v = ISLAND_BOX.v0; v < ISLAND_BOX.v1; v += 0.0042) {
    for (let u = ISLAND_BOX.u0; u < ISLAND_BOX.u1; u += 0.0042) {
      const ju = u + (hash2(Math.round(u * 1e4), Math.round(v * 1e4)) - 0.5) * 0.0042;
      const jv = v + (hash2(Math.round(v * 1e4), Math.round(u * 1e4) + 9) - 0.5) * 0.0042;
      const h = islandHeight(ju, jv);
      if (h < 22 || h > 900) continue;
      const slope = islandSlope(ju, jv);
      const g = hash2(Math.round(ju * 1e5), Math.round(jv * 1e5));
      const moisture = (mAt ? mAt(ju, jv) : fbm(ju * 38, jv * 38)) + (g - 0.5) * 0.14;
      const noiseH = h + (valueNoise(ju * 40, jv * 40) - 0.5) * 110;
      const forest = moisture > 0.515 && noiseH > 45 && noiseH < 950;
      const lone = !forest && hash2(Math.round(ju * 1e5), 3) < 0.14 && moisture > 0.3;
      if (!forest && !lone) continue;
      if (slope > 0.78) continue;
      const near = (center: UV, radius: number): boolean => Math.hypot(ju - center.u, jv - center.v) < radius;
      if (near(ISLAND_VILLAGE, 0.04) || near(ISLAND_LIGHT, 0.02)) continue;
      if (ISLAND_FIELDS.some((field) => near({ u: field.c[0], v: field.c[1] }, Math.max(field.w, field.h) * 0.7))) continue;
      if (nearRiver(ju, jv, 0.0045)) continue;
      trees.push({
        u: ju,
        v: jv,
        z: h,
        pine: h > 430 + g * 200 || g < 0.1,
        k: 0.75 + hash2(Math.round(jv * 1e5), 11) * 0.5,
        shade: hash2(Math.round(jv * 1e5), 7),
        ry: g * 6.283,
      });
    }
  }
  if (trees.length > limit) {
    const keep = limit / trees.length;
    return trees.filter((tree) => hash2(Math.round(tree.u * 1e5), Math.round(tree.v * 1e5) + 5) < keep);
  }
  return trees;
}

export interface HouseInstance {
  u: number;
  v: number;
  z: number;
  ry: number;
  roof: string;
  s: number;
}

export function scatterVillage(): HouseInstance[] {
  const houses: HouseInstance[] = [];
  for (let i = 0; i < 160 && houses.length < 30; i += 1) {
    const angle = hash2(i, 1) * Math.PI * 2;
    const radius = Math.sqrt(hash2(i, 2)) * 0.034;
    const u = ISLAND_VILLAGE.u + Math.cos(angle) * radius * 1.3;
    const v = ISLAND_VILLAGE.v + Math.sin(angle) * radius * 0.7 - 0.004;
    const h = islandHeight(u, v);
    if (h < 6 || islandSlope(u, v) > 0.25 || nearRiver(u, v, 0.006)) continue;
    if (houses.some((house) => Math.hypot(house.u - u, house.v - v) < 0.0055)) continue;
    houses.push({
      u,
      v,
      z: h,
      ry: Math.round(hash2(i, 3) * 2) * (Math.PI / 2) + 0.25,
      roof: hash2(i, 4) < 0.7 ? '#b5523b' : '#7d8a94',
      s: 0.8 + hash2(i, 5) * 0.5,
    });
  }
  return houses;
}

// ───────────────────────── 通用高度场（供后续波次的区域沙盘复用） ─────────────────────────
export interface HeightfieldOptions {
  segU: number;
  segV: number;
  /** 返回海拔（米） */
  heightAt: (u: number, v: number) => number;
  /** uv → 世界坐标 */
  toWorld: (u: number, v: number) => [x: number, z: number];
  /** 米 → 世界单位 */
  scale: number;
  u0?: number;
  u1?: number;
  v0?: number;
  v1?: number;
}

/** 通用高度场：位置 + uv + aH + aG（坡度分量），供 Pattern B/T 沙盘着色器复用 */
export function buildGenericHeightfield(options: HeightfieldOptions): {
  geometry: THREE.BufferGeometry;
  heights: Float32Array;
  gradients: Float32Array;
} {
  const { segU, segV, heightAt, toWorld, scale } = options;
  const u0 = options.u0 ?? 0;
  const u1 = options.u1 ?? 1;
  const v0 = options.v0 ?? 0;
  const v1 = options.v1 ?? 1;
  const cols = segU + 1;
  const rows = segV + 1;
  const count = cols * rows;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const aH = new Float32Array(count);
  const aG = new Float32Array(count * 2);
  const heights = new Float32Array(count);
  const gradients = new Float32Array(count * 2);
  const du = (u1 - u0) / segU;
  const dv = (v1 - v0) / segV;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col;
      const u = u0 + col * du;
      const v = v0 + row * dv;
      const h = heightAt(u, v);
      const [x, z] = toWorld(u, v);
      heights[index] = h;
      aH[index] = h;
      positions[index * 3] = x;
      positions[index * 3 + 1] = 0;
      positions[index * 3 + 2] = z;
      uvs[index * 2] = col / segU;
      uvs[index * 2 + 1] = row / segV;
      const gx = (heightAt(u + du, v) - heightAt(u - du, v)) / (2 * du);
      const gy = (heightAt(u, v + dv) - heightAt(u, v - dv)) / (2 * dv);
      gradients[index * 2] = gx;
      gradients[index * 2 + 1] = gy;
      aG[index * 2] = gx * scale;
      aG[index * 2 + 1] = gy * scale;
    }
  }
  const indices = new Uint32Array(segU * segV * 6);
  // 根据 toWorld 的手性自动判定三角形绕序：保证法线始终朝向 +Y（向上），
  // 避免纬度向北（-Z）递增的区域沙盘被背面剔除成透明/只见底托盘。
  const [x00, z00] = toWorld(u0, v0);
  const [x10, z10] = toWorld(u1, v0);
  const [x01, z01] = toWorld(u0, v1);
  const flipWinding = (z01 - z00) * (x10 - x00) - (x01 - x00) * (z10 - z00) < 0;
  let cursor = 0;
  for (let row = 0; row < segV; row += 1) {
    for (let col = 0; col < segU; col += 1) {
      const a = row * cols + col;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (flipWinding) {
        indices[cursor++] = a;
        indices[cursor++] = b;
        indices[cursor++] = c;
        indices[cursor++] = b;
        indices[cursor++] = d;
        indices[cursor++] = c;
      } else {
        indices[cursor++] = a;
        indices[cursor++] = c;
        indices[cursor++] = b;
        indices[cursor++] = b;
        indices[cursor++] = c;
        indices[cursor++] = d;
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aH', new THREE.BufferAttribute(aH, 1));
  geometry.setAttribute('aG', new THREE.BufferAttribute(aG, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return { geometry, heights, gradients };
}

/**
 * 把过陡的相邻高差收成斜坡。海岸和山脊不再立成竖直墙或单片三角坡。
 * cols 是网格的列数（segU + 1）。
 */
export function relaxCliffs(geometry: THREE.BufferGeometry, cols: number, maxSlope = 0.42, passes = 6): void {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!pos || cols < 2) return;
  const count = pos.count;
  const rows = Math.round(count / cols);
  if (rows * cols !== count) return;
  const y = new Float32Array(count);
  const next = new Float32Array(count);
  for (let i = 0; i < count; i += 1) y[i] = pos.getY(i);
  for (let pass = 0; pass < passes; pass += 1) {
    next.set(y);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const i = r * cols + c;
        let yi = y[i];
        const xi = pos.getX(i);
        const zi = pos.getZ(i);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const cc = c + dc;
          const rr = r + dr;
          if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
          const j = rr * cols + cc;
          const dist = Math.max(0.05, Math.hypot(pos.getX(j) - xi, pos.getZ(j) - zi));
          const cap = y[j] + maxSlope * dist;
          if (yi > cap) yi = cap;
        }
        next[i] = yi;
      }
    }
    y.set(next);
  }
  for (let i = 0; i < count; i += 1) pos.setY(i, y[i]);
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}

export { ISLAND_PEAK, ISLAND_PEAK2, islandHeight, islandGrid, ISLAND_GRID, ISLAND_SCALE_METERS };
