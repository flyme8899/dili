import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ISLAND_BANDS,
  ISLAND_CLIFF,
  ISLAND_LANDMARKS,
  ISLAND_PARTS,
  ISLAND_PEAK,
  ISLAND_PEAK2,
  ISLAND_RIDGE,
  ISLAND_SADDLE,
  ISLAND_SCALE_METERS,
  ISLAND_VALLEY,
  bandForHeight,
  islandContours,
  islandHeight,
} from '@/data/island';
import type { BookViewSnapshot, PaintedMapRect } from '@/contracts/scene3d';

export type UV = readonly [number, number];
export type ContourViewKey = 'side' | 'tilt' | 'top';

export interface ContourSceneState {
  readonly step: number;
  readonly view: ContourViewKey;
  readonly water: number;
  readonly mark: number;
  readonly interval: number;
  readonly tint: boolean;
  readonly allLines: boolean;
  readonly part: string | null;
  readonly kinds: boolean;
  readonly routes: boolean;
  readonly flagA: UV;
  readonly flagB: UV;
  readonly snapA?: string | null;
  readonly snapB?: string | null;
  readonly probe: UV | null;
  /** 测验模式下仅展示当前题字母标，答题前隐藏部位答案防剧透 */
  readonly quizMark?: string | null;
  readonly quizAnswerPart?: string | null;
  readonly quizAnswered?: boolean;
  readonly labels?: boolean;
}

export interface ContourMapRect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly size: number;
}

// ───────────────────────── 原站 2.5D 水箱常量与数据 ─────────────────────────
export const VIEW_ANGLES: Record<ContourViewKey, { readonly az: number; readonly el: number }> = {
  side: { az: 0, el: 3 },
  tilt: { az: 36, el: 34 },
  top: { az: 0, el: 90 },
};

const BOX = { u0: 0.08, u1: 0.92, v0: 0.15, v1: 0.91 } as const;
const VCU = (BOX.u0 + BOX.u1) / 2; // 0.5
const VCV = (BOX.v0 + BOX.v1) / 2; // 0.53
const CORNERS: readonly UV[] = [
  [BOX.u0, BOX.v0],
  [BOX.u1, BOX.v0],
  [BOX.u1, BOX.v1],
  [BOX.u0, BOX.v1],
];
const ZF = -150;
const ZB = -270;
const WATER_MAX = 1100;
const EXAG = 3 / ISLAND_SCALE_METERS;
const SLICE_STEP = 12.5;
const DEG = Math.PI / 180;

const INK = '#2f261e';
const INK2 = '#4a3f34';
const SURFACE = '#fffdf6';
const RED = '#b23a38';
const BLUE = '#2b67a3';
const GREEN = '#3d7a4f';
const ROOF = '#c8695a';
const RIVER = '#5f93b3';
const CONTOUR_BROWN = '#a0683a';
const CLIFF_GRAY = '#b9b0a2';

const HAND_FONT = '"LXGW WenKai Screen", "LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", serif';
const SONG_FONT = '"Young Serif", "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif';

const RELIEF_RAMP: ReadonlyArray<readonly [number, string]> = [
  [0, '#eadcb0'],
  [14, '#dcdaa6'],
  [60, '#cdd69f'],
  [170, '#bacd94'],
  [320, '#a8c28a'],
  [470, '#afba88'],
  [610, '#bdb88e'],
  [760, '#c6b48f'],
  [900, '#c4b295'],
  [1000, '#d0c7b4'],
  [1100, '#ded7c8'],
];

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, v: number): number => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const inBox = (u: number, v: number): boolean => u >= BOX.u0 && u <= BOX.u1 && v >= BOX.v0 && v <= BOX.v1;

function hexToRgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return (
    '#' +
    ca
      .map((v, i) => Math.round(v + (cb[i] - v) * clamp(t, 0, 1)).toString(16).padStart(2, '0'))
      .join('')
  );
}

function reliefColor(z: number): string {
  if (z <= RELIEF_RAMP[0][0]) return RELIEF_RAMP[0][1];
  for (let i = 1; i < RELIEF_RAMP.length; i += 1) {
    if (z <= RELIEF_RAMP[i][0]) {
      const [z0, c0] = RELIEF_RAMP[i - 1];
      const [z1, c1] = RELIEF_RAMP[i];
      return mixHex(c0, c1, (z - z0) / (z1 - z0));
    }
  }
  return RELIEF_RAMP[RELIEF_RAMP.length - 1][1];
}

function shadeSkirt(hex: string, tone: number): string {
  return mixHex(hex, '#4b3b2a', [0.02, 0.08, 0.17][tone] ?? 0.08);
}

function hash3(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function noise2(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash3(ix, iy, seed);
  const b = hash3(ix + 1, iy, seed);
  const c = hash3(ix, iy + 1, seed);
  const d = hash3(ix + 1, iy + 1, seed);
  return (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy) * 2 - 1;
}

const JITTER = 0.0014;
function jitterUV(u: number, v: number): [number, number] {
  return [
    u + JITTER * (noise2(u * 70, v * 70, 1) + 0.4 * noise2(u * 160, v * 160, 3)),
    v + JITTER * (noise2(u * 70, v * 70, 2) + 0.4 * noise2(u * 160, v * 160, 4)),
  ];
}

function segDist(p: UV, a: UV, b: UV): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}

function polylineDist(p: UV, line: readonly UV[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i += 1) {
    best = Math.min(best, segDist(p, line[i - 1], line[i]));
  }
  return best;
}

const CLIFF_UV: readonly UV[] = ISLAND_CLIFF.map((p) => [p.u, p.v]);
const VALLEY_UV: readonly UV[] = ISLAND_VALLEY.map((p) => [p.u, p.v]);
const RIDGE_UV: readonly UV[] = ISLAND_RIDGE.map((p) => [p.u, p.v]);

// ───────────────────────── 判读标点与登山路线（配色与原站完全对齐） ─────────────────────────
export interface PartMark {
  readonly mark: string;
  readonly at: UV;
  readonly answer: string;
}

export const PART_MARKS: readonly PartMark[] = [
  { mark: '甲', at: [ISLAND_PEAK2.u, ISLAND_PEAK2.v - 0.004], answer: 'peak' },
  { mark: '乙', at: [0.27, 0.565], answer: 'ridge' },
  { mark: '丙', at: [0.528, 0.6], answer: 'valley' },
  { mark: '丁', at: [ISLAND_SADDLE.u, ISLAND_SADDLE.v], answer: 'saddle' },
  { mark: '戊', at: [0.79, 0.37], answer: 'cliff' },
];

export interface RouteSpec {
  readonly key: 'a' | 'b';
  readonly name: string;
  readonly tone: string;
  readonly bearing: number;
  readonly slopeLabel: string;
  readonly from: UV;
  readonly to: UV;
  readonly run: number;
  readonly runRounded: number;
  readonly slope: number;
}

function pointAtHeight(origin: UV, bearingDeg: number, target: number): UV {
  const angle = bearingDeg * DEG;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let low = 0;
  let high = 0.6;
  for (let i = 0; i < 50; i += 1) {
    const mid = (low + high) / 2;
    if (islandHeight(origin[0] + dx * mid, origin[1] + dy * mid) >= target) low = mid;
    else high = mid;
  }
  return [origin[0] + dx * low, origin[1] + dy * low];
}

function makeRoute(key: 'a' | 'b', name: string, tone: string, bearing: number, slopeLabel: string): RouteSpec {
  const from = pointAtHeight([ISLAND_PEAK.u, ISLAND_PEAK.v], bearing, 100);
  const to = pointAtHeight([ISLAND_PEAK.u, ISLAND_PEAK.v], bearing, 500);
  const run = Math.hypot(to[0] - from[0], to[1] - from[1]) * ISLAND_SCALE_METERS;
  const runRounded = Math.round(run / 10) * 10;
  const slope = Math.round((400 / Math.max(run, 1)) * 100);
  return { key, name, tone, bearing, slopeLabel, from, to, run, runRounded, slope };
}

/** 对齐原站：甲路蓝（缓、约 1100 米）、乙路红（陡、约 310 米） */
export const CONTOUR_ROUTES: readonly RouteSpec[] = [
  makeRoute('a', '甲', BLUE, 112.5, '缓'),
  makeRoute('b', '乙', RED, 270, '陡'),
];

export const LANDFORM_SPOTS = [
  { key: 'plain', name: '平原', at: [0.47, 0.73] as UV, range: '海拔多在 200 米以下', look: '地面平坦，在图上是一大片绿色' },
  { key: 'hill', name: '丘陵', at: [0.235, 0.63] as UV, range: '海拔多在 500 米以下', look: '起伏和缓，坡不陡' },
  { key: 'mount', name: '山地', at: [0.43, 0.33] as UV, range: '海拔多在 500 米以上', look: '山峰连绵，坡陡谷深' },
] as const;

export const LANDMARK_MAP = {
  peak: { key: 'peak', name: '主峰', at: [ISLAND_PEAK.u, ISLAND_PEAK.v] as UV, z: ISLAND_PEAK.z },
  peak2: { key: 'peak2', name: '东峰', at: [ISLAND_PEAK2.u, ISLAND_PEAK2.v] as UV, z: ISLAND_PEAK2.z },
  light: { key: 'light', name: '灯塔', at: [0.765, 0.36] as UV, z: Math.round(islandHeight(0.765, 0.36)) },
  village: { key: 'village', name: '渔村', at: [0.45, 0.8] as UV, z: Math.round(islandHeight(0.45, 0.8)) },
} as const;

export type SnapLandmarkKey = keyof typeof LANDMARK_MAP;

// ───────────────────────── 预计算 12.5m 分层切片与静态装饰 ─────────────────────────
interface SliceRing {
  readonly n: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly nx: Float32Array;
  readonly ny: Float32Array;
  readonly tone: Uint8Array;
  readonly hole: boolean;
  readonly px: Float32Array;
  readonly py: Float32Array;
}

interface SliceLayer {
  readonly L: number;
  readonly rings: SliceRing[];
}

const LIGHT_DIR = (() => {
  const len = Math.hypot(-1, -0.12);
  return [-1 / len, -0.12 / len] as const;
})();

let sliceCache: SliceLayer[] | null = null;

function getSlices(): SliceLayer[] {
  if (sliceCache) return sliceCache;
  const levels: number[] = [];
  for (let z = -125; z <= ISLAND_PEAK.z; z += SLICE_STEP) levels.push(z);
  sliceCache = levels.map((L) => {
    const rings: SliceRing[] = [];
    for (const poly of islandContours(L)) {
      poly.forEach((rawRing, rIdx) => {
        const closed =
          rawRing.length > 1 &&
          rawRing[0][0] === rawRing[rawRing.length - 1][0] &&
          rawRing[0][1] === rawRing[rawRing.length - 1][1];
        const pts = closed ? rawRing.slice(0, -1) : rawRing;
        const n = pts.length;
        if (n < 3) return;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const nx = new Float32Array(n);
        const ny = new Float32Array(n);
        const tone = new Uint8Array(n);
        let area = 0;
        for (let i = 0; i < n; i += 1) {
          const [ju, jv] = jitterUV(pts[i][0], pts[i][1]);
          x[i] = clamp(ju, BOX.u0, BOX.u1);
          y[i] = clamp(jv, BOX.v0, BOX.v1);
          const j = (i + 1) % n;
          area += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1];
        }
        const orient = (area > 0 ? 1 : -1) * (rIdx ? -1 : 1);
        for (let i = 0; i < n; i += 1) {
          const j = (i + 1) % n;
          const dx = x[j] - x[i];
          const dy = y[j] - y[i];
          const len = Math.hypot(dx, dy) || 1;
          nx[i] = (orient * dy) / len;
          ny[i] = (-orient * dx) / len;
          const dot = nx[i] * LIGHT_DIR[0] + ny[i] * LIGHT_DIR[1];
          tone[i] = dot > 0.35 ? 0 : dot > -0.35 ? 1 : 2;
          if (L > 60 && nx[i] > 0.3 && polylineDist([x[i], y[i]], CLIFF_UV) < 0.022) tone[i] = 3;
        }
        rings.push({ n, x, y, nx, ny, tone, hole: rIdx > 0, px: new Float32Array(n), py: new Float32Array(n) });
      });
    }
    return { L, rings };
  });
  return sliceCache;
}

function sliceIndexFor(slices: SliceLayer[], z: number): number {
  let lo = 0;
  let hi = slices.length - 1;
  if (z < slices[0].L) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (slices[mid].L <= z) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function snapSliceZ(z: number): number {
  const s = getSlices();
  return s[sliceIndexFor(s, z)].L;
}

const makePrng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const gradAt = (u: number, v: number): [number, number] => [
  (islandHeight(u + 0.004, v) - islandHeight(u - 0.004, v)) / 0.008,
  (islandHeight(u, v + 0.004) - islandHeight(u, v - 0.004)) / 0.008,
];

const FARM_FIELDS = [
  { c: [0.385, 0.77] as UV, w: 0.034, h: 0.02, a: -0.25, col: '#d9d79c' },
  { c: [0.405, 0.735] as UV, w: 0.03, h: 0.018, a: -0.3, col: '#cfd6a0' },
  { c: [0.505, 0.775] as UV, w: 0.03, h: 0.02, a: 0.15, col: '#e2d79f' },
].map((f) => ({ ...f, z: islandHeight(f.c[0], f.c[1]) }));

interface TreeProp {
  readonly u: number;
  readonly v: number;
  readonly z: number;
  readonly g: [number, number];
  readonly kind: 'round' | 'pine';
  readonly k: number;
  readonly dark: boolean;
}

const DECOR_TREES: readonly TreeProp[] = (() => {
  const rand = makePrng(11);
  const out: TreeProp[] = [];
  const nearFarm = (p: UV) => FARM_FIELDS.some((f) => Math.hypot(p[0] - f.c[0], p[1] - f.c[1]) < Math.max(f.w, f.h) * 0.75 + 0.012);
  const trySpot = (u: number, v: number, minZ: number, maxZ: number) => {
    const z = islandHeight(u, v);
    if (z < minZ || z > maxZ || !inBox(u, v)) return null;
    if (polylineDist([u, v], VALLEY_UV) < 0.016) return null;
    if (Math.hypot(u - LANDMARK_MAP.village.at[0], v - LANDMARK_MAP.village.at[1]) < 0.045) return null;
    if (Math.hypot(u - LANDMARK_MAP.light.at[0], v - LANDMARK_MAP.light.at[1]) < 0.03) return null;
    if (nearFarm([u, v])) return null;
    const g = gradAt(u, v);
    if (Math.hypot(g[0], g[1]) > 8500) return null;
    return { u, v, z, g };
  };
  const groves: ReadonlyArray<[number, number, number]> = [
    [0.27, 0.6, 0.045],
    [0.33, 0.67, 0.035],
    [0.46, 0.6, 0.035],
    [0.6, 0.58, 0.04],
    [0.69, 0.66, 0.04],
    [0.75, 0.52, 0.03],
    [0.21, 0.47, 0.04],
    [0.43, 0.3, 0.03],
    [0.57, 0.47, 0.025],
  ];
  for (const [cx, cy, rad] of groves) {
    for (let i = 0; i < 80; i += 1) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * rad;
      const spot = trySpot(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist * 0.8, 25, 640);
      if (spot && !out.some((o) => Math.hypot(o.u - spot.u, o.v - spot.v) < 0.0125)) {
        out.push({ ...spot, kind: 'round', k: 0.75 + rand() * 0.45, dark: rand() < 0.5 });
      }
    }
  }
  for (let i = 0; i < 500; i += 1) {
    const spot = trySpot(0.15 + rand() * 0.7, 0.2 + rand() * 0.6, 430, 840);
    if (spot && !out.some((o) => Math.hypot(o.u - spot.u, o.v - spot.v) < 0.03)) {
      out.push({ ...spot, kind: 'pine', k: 0.8 + rand() * 0.3, dark: false });
    }
  }
  return out;
})();

const VILLAGE_HOUSES = [
  [-0.022, 0.004],
  [-0.004, -0.012],
  [0.016, 0.002],
  [0.004, 0.014],
  [-0.016, 0.018],
  [0.03, -0.01],
].map(([du, dv], idx) => {
  const at: UV = [LANDMARK_MAP.village.at[0] + du, LANDMARK_MAP.village.at[1] + dv];
  return { at, z: islandHeight(at[0], at[1]), roof: idx % 3 === 1 ? '#b9785f' : ROOF };
});

const PIER_ENDS: readonly [UV, UV] = [
  [0.452, 0.83],
  [0.456, 0.872],
];

const RIVER_SAMPLES: readonly [number, number, number][] = (() => {
  const out: [number, number, number][] = [];
  for (let i = 0; i < VALLEY_UV.length - 1; i += 1) {
    for (let k = 0; k < 8; k += 1) {
      if (i === 0 && k < 4) continue;
      const t = k / 8;
      const u = lerp(VALLEY_UV[i][0], VALLEY_UV[i + 1][0], t);
      const v = lerp(VALLEY_UV[i][1], VALLEY_UV[i + 1][1], t);
      const z = islandHeight(u, v);
      out.push([u, v, z]);
      if (z < 0) return out;
    }
  }
  return out;
})();

const WAVE_SPOTS: readonly UV[] = [
  [0.12, 0.2],
  [0.88, 0.2],
  [0.11, 0.86],
  [0.87, 0.85],
  [0.66, 0.88],
  [0.1, 0.55],
  [0.9, 0.62],
  [0.62, 0.18],
  [0.3, 0.18],
  [0.28, 0.88],
];

function leftmostCorner(azRad: number): UV {
  const ca = Math.cos(azRad);
  const sa = Math.sin(azRad);
  let best: { c: UV; xr: number; yr: number } | null = null;
  for (const c of CORNERS) {
    const dx = c[0] - VCU;
    const dy = c[1] - VCV;
    const xr = dx * ca - dy * sa;
    const yr = dx * sa + dy * ca;
    if (!best || xr < best.xr - 1e-6 || (Math.abs(xr - best.xr) < 1e-6 && yr > best.yr)) {
      best = { c, xr, yr };
    }
  }
  return best!.c;
}

// ───────────────────────── 投影器 ─────────────────────────
interface Projection {
  readonly az: number;
  readonly el: number;
  readonly ca: number;
  readonly sa: number;
  readonly se: number;
  readonly ce: number;
  readonly top: number;
  readonly s: number;
  readonly ox: number;
  readonly oy: number;
  readonly K: number;
  readonly P: (u: number, v: number, z?: number) => [number, number];
  readonly T: readonly [number, number];
}

function buildProjection(
  width: number,
  height: number,
  azDeg: number,
  elDeg: number,
  step: number,
  water: number,
  padTop: number,
  padBottom: number,
): Projection {
  const az = azDeg * DEG;
  const el = elDeg * DEG;
  const ca = Math.cos(az);
  const sa = Math.sin(az);
  const se = Math.sin(el);
  const ce = Math.cos(el);
  const top = smoothstep(70, 88, elDeg);
  const raw = (u: number, v: number, z: number): [number, number] => {
    const dx = u - VCU;
    const dy = v - VCV;
    return [dx * ca - dy * sa, (dx * sa + dy * ca) * se - z * EXAG * ce];
  };
  const topZ = lerp(step === 1 ? WATER_MAX : Math.max(water, 0), 0, top);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const acc = ([x, y]: [number, number]) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const [u, v] of CORNERS) {
    acc(raw(u, v, ZB));
    acc(raw(u, v, topZ));
  }
  acc(raw(ISLAND_PEAK.u, ISLAND_PEAK.v, ISLAND_PEAK.z + 115));
  acc(raw(ISLAND_PEAK2.u, ISLAND_PEAK2.v, ISLAND_PEAK2.z + 115));
  if (step <= 1) {
    const lc = leftmostCorner(az);
    acc(raw(lc[0], lc[1], lerp(1150, 0, top)));
  }
  if (top > 0) {
    const mTop = lerp(0, 0.14, top);
    const mBot = lerp(0, 0.2, top);
    const mSide = lerp(0, 0.04, top);
    for (const [u, v] of [
      [BOX.u0 - mSide, BOX.v0 - mTop],
      [BOX.u1 + mSide, BOX.v0 - mTop],
      [BOX.u0 - mSide, BOX.v1 + mBot],
      [BOX.u1 + mSide, BOX.v1 + mBot],
    ]) {
      acc(raw(u, v, 0));
    }
  }
  const rulerW = step <= 1 ? 42 * (1 - top) : 0;
  const sidePad = 14;
  const availW = Math.max(80, width - sidePad * 2 - rulerW);
  const availH = Math.max(80, height - padTop - padBottom);
  const s = Math.max(40, Math.min(availW / (maxX - minX), availH / (maxY - minY)));
  const ox = sidePad + rulerW + (availW - (maxX - minX) * s) / 2 - minX * s;
  const oy = padTop + (availH - (maxY - minY) * s) / 2 - minY * s;
  const K = EXAG * s * ce;
  return {
    az,
    el,
    ca,
    sa,
    se,
    ce,
    top,
    s,
    ox,
    oy,
    K,
    P: (u: number, v: number, z = 0) => {
      const dx = u - VCU;
      const dy = v - VCV;
      return [ox + (dx * ca - dy * sa) * s, oy + (dx * sa + dy * ca) * s * se - z * K];
    },
    T: [sa, ca],
  };
}

function unprojectTerrain(proj: Projection, sx: number, sy: number): [number, number] | null {
  const { ca, sa, se, s, ox, oy, K } = proj;
  const mx = (sx - ox) / s;
  for (let z = ISLAND_PEAK.z + 10; z >= -150; z -= 6) {
    const my = (sy - oy + z * K) / (s * Math.max(se, 0.05));
    const u = VCU + mx * ca + my * sa;
    const v = VCV - mx * sa + my * ca;
    if (inBox(u, v) && snapSliceZ(islandHeight(u, v)) >= z - 6) return [u, v];
  }
  return null;
}

// ───────────────────────── 纸张噪点缓存 ─────────────────────────
let paperPatternCanvas: HTMLCanvasElement | null = null;
function getPaperPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (!paperPatternCanvas && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const g = c.getContext('2d');
    if (g) {
      const img = g.createImageData(160, 160);
      const rand = makePrng(41);
      for (let i = 0; i < 25600; i += 1) {
        const v = rand();
        img.data[i * 4] = 102;
        img.data[i * 4 + 1] = 84;
        img.data[i * 4 + 2] = 56;
        img.data[i * 4 + 3] = Math.round(v * v * 24);
      }
      g.putImageData(img, 0, 0);
      paperPatternCanvas = c;
    }
  }
  return paperPatternCanvas ? ctx.createPattern(paperPatternCanvas, 'repeat') : null;
}

// ───────────────────────── 核心绘制管线（2.5D 水箱 ↔ 2D 地形图） ─────────────────────────
type Box2D = [number, number, number, number];

function segIntersect(a: UV, b: UV, c: UV, d: UV): [number, number] | null {
  const denom = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
  if (Math.abs(denom) < 1e-12) return null;
  const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / denom;
  const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] : null;
}

function convexHull(pts: [number, number][]): [number, number][] {
  const sorted = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [];
  for (const p of sorted) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  const hi: [number, number][] = [];
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const p = sorted[i];
    while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop();
    hi.push(p);
  }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

function wobblePt(x: number, y: number): [number, number] {
  return [x + 1.1 * noise2(x * 0.06, y * 0.06, 5), y + 1.1 * noise2(x * 0.06, y * 0.06, 6)];
}

function wobblePath(ctx: CanvasRenderingContext2D, pts: readonly [number, number][], close = false): void {
  if (!pts.length) return;
  let cur = wobblePt(pts[0][0], pts[0][1]);
  ctx.moveTo(cur[0], cur[1]);
  const end = close ? pts.length : pts.length - 1;
  for (let i = 1; i <= end; i += 1) {
    const a = pts[i - 1];
    const b = pts[i % pts.length];
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.min(40, Math.max(1, Math.ceil(dist / 9)));
    for (let k = 1; k <= steps; k += 1) {
      cur = wobblePt(lerp(a[0], b[0], k / steps), lerp(a[1], b[1], k / steps));
      ctx.lineTo(cur[0], cur[1]);
    }
  }
  if (close) ctx.closePath();
}

function drawPoly(
  ctx: CanvasRenderingContext2D,
  pts: readonly [number, number][],
  fill: string | CanvasGradient | null,
  stroke?: string | null,
  lw = 1,
): void {
  ctx.beginPath();
  pts.forEach((p, idx) => (idx ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

function drawPeakTri(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.62);
  ctx.lineTo(x + r * 0.55, y + r * 0.38);
  ctx.lineTo(x - r * 0.55, y + r * 0.38);
  ctx.closePath();
  ctx.fillStyle = INK;
  ctx.fill();
}

function drawLightIcon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = RED;
  ctx.fill();
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    ctx.moveTo(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45);
    ctx.lineTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7);
  }
  ctx.strokeStyle = RED;
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

/** 标准地形图陡崖符号：粗实线 + 单侧向低处（东侧）短齿 */
function drawCliffSymbol(ctx: CanvasRenderingContext2D, pts: readonly [number, number][], toothLen: number, side = -1): void {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  let carry = 0;
  const gap = Math.max(3, toothLen * 1.1);
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (dist < 1e-6) continue;
    const nx = (-(b[1] - a[1]) / dist) * side;
    const ny = ((b[0] - a[0]) / dist) * side;
    for (let d = gap / 2 - carry; d < dist; d += gap) {
      const px = a[0] + ((b[0] - a[0]) * d) / dist;
      const py = a[1] + ((b[1] - a[1]) * d) / dist;
      ctx.moveTo(px, py);
      ctx.lineTo(px + nx * toothLen, py + ny * toothLen);
    }
    carry = (carry + dist) % gap;
  }
  ctx.stroke();
  ctx.restore();
}

interface RenderArgs {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  readonly proj: Projection;
  readonly state: ContourSceneState;
  readonly overlayOnly?: boolean;
  readonly baseOnly?: boolean;
  readonly uiBoxes?: Box2D[];
}

function renderContour25D({ ctx, width, height, proj, state, overlayOnly, baseOnly, uiBoxes = [] }: RenderArgs): void {
  const slices = getSlices();
  const L = clamp(proj.s * 0.024, 10.5, 16);
  const top = proj.top;
  const notTop = 1 - top;
  const useTint = state.step === 3 && state.tint;
  const interval = state.step === 1 ? state.interval : 100;
  const placed: Box2D[] = uiBoxes.slice();

  const shouldDrawLine = (z: number): boolean => {
    if (z < 0) return false;
    if (z === 0) return true;
    if (z % interval !== 0 || state.step === 0) return false;
    if (state.step === 1) return state.allLines || z <= state.mark + 0.1;
    return true;
  };

  const sliceFill = (z: number): string => {
    if (useTint) return bandForHeight(z).color;
    if (z < 0) return mixHex('#cfbf98', '#b9a780', clamp(-z / 150, 0, 1));
    return mixHex(reliefColor(z), '#faf6ea', top);
  };

  const lineStyle = (z: number, submerged: boolean): { color: string; w: number; a: number } => {
    if (z === 0) return { color: submerged ? '#3d5d6e' : INK, w: lerp(0.9, 1.3, top), a: submerged ? 0.5 : lerp(0.75, 0.9, top) };
    const major = z % 500 === 0;
    const col = useTint ? '#7a5634' : mixHex('#6b4527', CONTOUR_BROWN, top);
    return {
      color: submerged ? '#3d5d6e' : col,
      w: lerp(1, major ? 1.7 : 1.05, top),
      a: submerged ? 0.45 : lerp(0.85, 0.92, top),
    };
  };

  const drawText = (
    text: string,
    x: number,
    y: number,
    opts: { size?: number; color?: string; align?: CanvasTextAlign; font?: 'serif' | 'hand'; weight?: number; ang?: number; halo?: string | null; alpha?: number } = {},
  ) => {
    const size = opts.size ?? L;
    ctx.save();
    ctx.globalAlpha *= opts.alpha ?? 1;
    ctx.font = `${opts.weight ?? 400} ${size}px ${opts.font === 'serif' ? SONG_FONT : HAND_FONT}`;
    ctx.textAlign = opts.align ?? 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.translate(x, y);
    if (opts.ang) ctx.rotate(opts.ang);
    if (opts.halo !== null) {
      ctx.strokeStyle = opts.halo ?? 'rgba(255,253,246,.92)';
      ctx.lineWidth = Math.max(2.4, size * 0.3);
      ctx.strokeText(text, 0, 0);
    }
    ctx.fillStyle = opts.color ?? INK2;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };

  const measureTextW = (text: string, size: number, font = HAND_FONT): number => {
    ctx.save();
    ctx.font = `400 ${size}px ${font}`;
    const w = ctx.measureText(text).width;
    ctx.restore();
    return w;
  };

  const fitsBox = (box: Box2D): boolean =>
    !placed.some((p) => box[0] < p[0] + p[2] && box[0] + box[2] > p[0] && box[1] < p[1] + p[3] && box[1] + box[3] > p[1]);

  const drawCapsule = (
    text: string,
    x: number,
    y: number,
    opts: { size?: number; color?: string; fill?: string; align?: 'left' | 'center' | 'right'; red?: boolean; alpha?: number } = {},
  ) => {
    const size = opts.size ?? clamp(L * 1.0, 11, 16);
    ctx.save();
    ctx.globalAlpha *= opts.alpha ?? 1;
    ctx.font = `400 ${size}px ${HAND_FONT}`;
    const w = ctx.measureText(text).width + size * 1.25;
    const h = size * 1.7;
    const left = opts.align === 'left' ? x : opts.align === 'right' ? x - w : x - w / 2;
    const topY = y - h / 2;
    const col = opts.color ?? (opts.red ? RED : INK);
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(left, topY, w, h, h / 2);
    else ctx.rect(left, topY, w, h);
    ctx.fillStyle = opts.fill ?? (opts.red ? '#fff4ef' : SURFACE);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = col;
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, left + w / 2, topY + h / 2 + size * 0.04);
    ctx.restore();
    placed.push([left, topY, w, h]);
  };

  const placeCapsule = (
    text: string,
    candidates: readonly [number, number][],
    opts: { size?: number; color?: string; fill?: string; align?: 'left' | 'center' | 'right'; red?: boolean } = {},
  ) => {
    const size = opts.size ?? clamp(L * 1.0, 11, 16);
    const w = measureTextW(text, size) + size * 1.25;
    const h = size * 1.7;
    const rectFor = ([cx, cy]: [number, number]): Box2D => [
      opts.align === 'left' ? cx : opts.align === 'right' ? cx - w : cx - w / 2,
      cy - h / 2,
      w,
      h,
    ];
    const picked =
      candidates.find((pt) => {
        const r = rectFor(pt);
        return r[0] > 2 && r[0] + r[2] < width - 2 && r[1] > 2 && r[1] + r[3] < height - 2 && fitsBox(r);
      }) ?? candidates[0];
    drawCapsule(text, picked[0], picked[1], opts);
  };

  const surfacePt = (u: number, v: number, dz = 0): [number, number] =>
    proj.P(u, v, Math.max(snapSliceZ(islandHeight(u, v)), 0) + dz);

  // ── 底层（水箱、地形切片、地图框、等高线注记） ──
  if (!overlayOnly) {
    // 1. 绘图纸底色与方格
    ctx.fillStyle = '#f2ead8';
    ctx.fillRect(0, 0, width, height);
    const stepPx = clamp(proj.s / 24, 14, 40);
    const gx0 = ((proj.ox % stepPx) + stepPx) % stepPx;
    const gy0 = ((proj.oy % stepPx) + stepPx) % stepPx;
    ctx.beginPath();
    for (let x = gx0; x < width; x += stepPx) {
      const rx = Math.round(x) + 0.5;
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx, height);
    }
    for (let y = gy0; y < height; y += stepPx) {
      const ry = Math.round(y) + 0.5;
      ctx.moveTo(0, ry);
      ctx.lineTo(width, ry);
    }
    ctx.strokeStyle = 'rgba(138,124,104,.15)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const pat = getPaperPattern(ctx);
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, width, height);
    }

    // 2. 俯视纸面图幅底纸
    if (top > 0.02) {
      ctx.save();
      ctx.globalAlpha = top;
      const p0 = proj.P(BOX.u0 - 0.035, BOX.v0 - 0.13, 0);
      const p1 = proj.P(BOX.u1 + 0.035, BOX.v1 + 0.19, 0);
      const x0 = Math.min(p0[0], p1[0]);
      const y0 = Math.min(p0[1], p1[1]);
      const w = Math.abs(p1[0] - p0[0]);
      const h = Math.abs(p1[1] - p0[1]);
      const sh = clamp(proj.s * 0.012, 3, 8);
      ctx.fillStyle = 'rgba(205,191,168,.75)';
      ctx.beginPath();
      wobblePath(ctx, [[x0 + sh, y0 + sh], [x0 + w + sh, y0 + sh], [x0 + w + sh, y0 + h + sh], [x0 + sh, y0 + h + sh]], true);
      ctx.fill();
      ctx.fillStyle = SURFACE;
      ctx.beginPath();
      wobblePath(ctx, [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]], true);
      ctx.fill();
      if (pat) {
        ctx.save();
        ctx.clip();
        ctx.fillStyle = pat;
        ctx.fillRect(x0, y0, w, h);
        ctx.restore();
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.restore();
    }

    // 3. 2.5D 水箱体、地质底层与分层切片
    const boxAt = (z: number) => CORNERS.map(([u, v]) => proj.P(u, v, z));
    const frontFaces = [
      { n: [0, 1] as const, a: CORNERS[3], b: CORNERS[2] },
      { n: [1, 0] as const, a: CORNERS[2], b: CORNERS[1] },
      { n: [0, -1] as const, a: CORNERS[1], b: CORNERS[0] },
      { n: [-1, 0] as const, a: CORNERS[0], b: CORNERS[3] },
    ].filter((f) => f.n[0] * proj.T[0] + f.n[1] * proj.T[1] > 0.001);

    if (notTop > 0.02) {
      ctx.save();
      ctx.globalAlpha = notTop * 0.75;
      ctx.fillStyle = 'rgba(205,191,168,.8)';
      const off = clamp(proj.s * 0.018, 5, 14);
      const hull = convexHull([...boxAt(ZB), ...boxAt(Math.max(state.water, 0))].map(([x, y]) => [x + off, y + off * 0.75]));
      drawPoly(ctx, hull, 'rgba(205,191,168,.8)');
      ctx.restore();
    }

    drawPoly(ctx, boxAt(ZF), useTint ? ISLAND_BANDS[0].color : mixHex('#c9b48c', '#9cc3d6', top));

    // 按切片分组挂载微缩树/田/村/灯塔
    const propScale = clamp(proj.s / 640, 0.6, 1.55);
    const propsBySlice = new Map<number, Array<() => void>>();
    const addProp = (idx: number, fn: () => void) => {
      const list = propsBySlice.get(idx);
      if (list) list.push(fn);
      else propsBySlice.set(idx, [fn]);
    };
    if (notTop >= 0.02) {
      const stepsFor = (m: number) => Math.ceil(m / SLICE_STEP);
      for (const tree of DECOR_TREES) {
        if (tree.z < state.water + 5) continue;
        const back = tree.g[0] * proj.T[0] + tree.g[1] * proj.T[1] < 0;
        addProp(sliceIndexFor(slices, tree.z) + (back ? stepsFor(70) : 0), () => {
          const [tx, ty] = proj.P(tree.u, tree.v, snapSliceZ(tree.z));
          const k = propScale * tree.k;
          ctx.save();
          ctx.globalAlpha = notTop;
          ctx.lineJoin = 'round';
          ctx.fillStyle = 'rgba(90,70,40,.18)';
          ctx.beginPath();
          if (tree.kind === 'round') {
            ctx.ellipse(tx + 2.4 * k, ty + 0.4 * k, 3.8 * k, 1.4 * k, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(tx, ty - 3.6 * k, 3.7 * k, 0, Math.PI * 2);
            ctx.fillStyle = tree.dark ? '#8fae79' : '#a5c28d';
            ctx.fill();
            ctx.strokeStyle = 'rgba(47,38,30,.55)';
            ctx.lineWidth = 0.6;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(tx - 1.2 * k, ty - 4.8 * k, 1.1 * k, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,.28)';
            ctx.fill();
          } else {
            ctx.ellipse(tx + 2.2 * k, ty + 0.4 * k, 3 * k, 1.1 * k, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(tx, ty - 10.5 * k);
            ctx.lineTo(tx - 3.5 * k, ty - 1.2 * k);
            ctx.lineTo(tx + 3.5 * k, ty - 1.2 * k);
            ctx.closePath();
            ctx.fillStyle = '#809f6c';
            ctx.fill();
            ctx.strokeStyle = 'rgba(47,38,30,.6)';
            ctx.lineWidth = 0.6;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(tx, ty - 1.4 * k);
            ctx.strokeStyle = '#7b5a3c';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          ctx.restore();
        });
      }
      for (const f of FARM_FIELDS) {
        if (f.z <= state.water + 3) continue;
        addProp(sliceIndexFor(slices, f.z) + stepsFor(20), () => {
          const z = snapSliceZ(f.z);
          const ca = Math.cos(f.a);
          const sa = Math.sin(f.a);
          const corners = (
            [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ] as const
          ).map(([sx, sy]) => proj.P(f.c[0] + (sx * f.w * ca - sy * f.h * sa) / 2, f.c[1] + (sx * f.w * sa + sy * f.h * ca) / 2, z));
          ctx.save();
          ctx.globalAlpha = notTop;
          drawPoly(ctx, corners, f.col, 'rgba(47,38,30,.35)', 0.6);
          ctx.beginPath();
          for (let i = 1; i < 5; i += 1) {
            const t = i / 5;
            ctx.moveTo(lerp(corners[0][0], corners[3][0], t), lerp(corners[0][1], corners[3][1], t));
            ctx.lineTo(lerp(corners[1][0], corners[2][0], t), lerp(corners[1][1], corners[2][1], t));
          }
          ctx.strokeStyle = 'rgba(120,110,60,.35)';
          ctx.lineWidth = 0.6;
          ctx.stroke();
          ctx.restore();
        });
      }
      for (const house of VILLAGE_HOUSES) {
        if (house.z <= state.water + 3) continue;
        addProp(sliceIndexFor(slices, house.z) + stepsFor(30), () => {
          const [hx, hy] = proj.P(house.at[0], house.at[1], snapSliceZ(house.z));
          const k = propScale;
          ctx.save();
          ctx.globalAlpha = notTop;
          ctx.lineWidth = 0.7;
          ctx.strokeStyle = INK;
          ctx.lineJoin = 'round';
          ctx.fillStyle = 'rgba(90,70,40,.2)';
          ctx.fillRect(hx - 3 * k, hy - 1 * k, 9 * k, 2.4 * k);
          ctx.beginPath();
          ctx.rect(hx - 4.2 * k, hy - 5 * k, 8.4 * k, 5 * k);
          ctx.fillStyle = '#f3e6c8';
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(hx - 5.2 * k, hy - 4.8 * k);
          ctx.lineTo(hx, hy - 8.8 * k);
          ctx.lineTo(hx + 5.2 * k, hy - 4.8 * k);
          ctx.closePath();
          ctx.fillStyle = house.roof;
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#f2e2b0';
          ctx.fillRect(hx - 1.2 * k, hy - 3.5 * k, 2.4 * k, 2.2 * k);
          ctx.strokeRect(hx - 1.2 * k, hy - 3.5 * k, 2.4 * k, 2.2 * k);
          ctx.restore();
        });
      }
      if (LANDMARK_MAP.light.z > state.water) {
        addProp(sliceIndexFor(slices, LANDMARK_MAP.light.z) + stepsFor(80), () => {
          const [lx, ly] = proj.P(LANDMARK_MAP.light.at[0], LANDMARK_MAP.light.at[1], snapSliceZ(LANDMARK_MAP.light.z));
          const k = propScale;
          ctx.save();
          ctx.globalAlpha = notTop;
          ctx.lineWidth = 0.75;
          ctx.strokeStyle = INK;
          ctx.lineJoin = 'round';
          ctx.fillStyle = 'rgba(90,70,40,.2)';
          ctx.fillRect(lx - 1 * k, ly - 1 * k, 8 * k, 2.2 * k);
          ctx.beginPath();
          ctx.moveTo(lx - 3.2 * k, ly);
          ctx.lineTo(lx - 2.1 * k, ly - 14 * k);
          ctx.lineTo(lx + 2.1 * k, ly - 14 * k);
          ctx.lineTo(lx + 3.2 * k, ly);
          ctx.closePath();
          ctx.fillStyle = SURFACE;
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(lx - 2.75 * k, ly - 4.6 * k);
          ctx.lineTo(lx + 2.75 * k, ly - 4.6 * k);
          ctx.lineTo(lx + 2.45 * k, ly - 8.4 * k);
          ctx.lineTo(lx - 2.45 * k, ly - 8.4 * k);
          ctx.closePath();
          ctx.fillStyle = RED;
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.rect(lx - 2.3 * k, ly - 17.3 * k, 4.6 * k, 3.3 * k);
          ctx.fillStyle = '#f6dc8e';
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(lx - 2.9 * k, ly - 17.3 * k);
          ctx.lineTo(lx, ly - 20.2 * k);
          ctx.lineTo(lx + 2.9 * k, ly - 17.3 * k);
          ctx.closePath();
          ctx.fillStyle = RED;
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        });
      }
    }

    const drawSlice = (sl: SliceLayer, prevZ: number, curZ: number, fillCol: string, stroke: { color: string; w: number; a: number } | null) => {
      const dh = (curZ - prevZ) * proj.K;
      for (const ring of sl.rings) {
        for (let i = 0; i < ring.n; i += 1) {
          const [px, py] = proj.P(ring.x[i], ring.y[i], curZ);
          ring.px[i] = px;
          ring.py[i] = py;
        }
      }
      if (dh > 0.08) {
        for (let tone = 0; tone < 4; tone += 1) {
          ctx.beginPath();
          let any = false;
          for (const ring of sl.rings) {
            for (let i = 0; i < ring.n; i += 1) {
              if (ring.tone[i] !== tone || ring.nx[i] * proj.T[0] + ring.ny[i] * proj.T[1] <= 0.02) continue;
              const j = i + 1 === ring.n ? 0 : i + 1;
              const x0 = ring.px[i];
              const y0 = ring.py[i];
              const x1 = ring.px[j];
              const y1 = ring.py[j];
              if (x1 >= x0) {
                ctx.moveTo(x0, y0);
                ctx.lineTo(x1, y1);
                ctx.lineTo(x1, y1 + dh);
                ctx.lineTo(x0, y0 + dh);
              } else {
                ctx.moveTo(x1, y1);
                ctx.lineTo(x0, y0);
                ctx.lineTo(x0, y0 + dh);
                ctx.lineTo(x1, y1 + dh);
              }
              ctx.closePath();
              any = true;
            }
          }
          if (any) {
            ctx.fillStyle = tone === 3 ? mixHex(mixHex(CLIFF_GRAY, '#4b3b2a', 0.06), '#faf6ea', top) : shadeSkirt(fillCol, tone);
            ctx.fill();
          }
        }
      }
      ctx.beginPath();
      for (const ring of sl.rings) {
        ctx.moveTo(ring.px[0], ring.py[0]);
        for (let i = 1; i < ring.n; i += 1) ctx.lineTo(ring.px[i], ring.py[i]);
        ctx.closePath();
      }
      ctx.fillStyle = fillCol;
      ctx.fill('evenodd');
      if (stroke) {
        ctx.lineJoin = 'round';
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.w;
        ctx.globalAlpha = stroke.a;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    };

    // 水下切片
    let idx = 0;
    for (; idx < slices.length && slices[idx].L < state.water; idx += 1) {
      const sl = slices[idx];
      const prevZ = idx ? slices[idx - 1].L : ZF;
      const depth = clamp((state.water - sl.L) / 500, 0, 1);
      const base = sliceFill(sl.L);
      const col = useTint ? base : mixHex(mixHex(base, '#6f9cb3', 0.18 + 0.4 * depth), '#b7d6e3', top);
      drawSlice(sl, prevZ, sl.L, col, shouldDrawLine(sl.L) ? lineStyle(sl.L, true) : null);
    }

    // 半透明海面 + 波纹
    ctx.save();
    ctx.globalAlpha = useTint ? lerp(0.5, 0.3, top) : lerp(0.6, 0.8, top);
    drawPoly(ctx, boxAt(state.water), useTint ? '#a9cadb' : mixHex('#a3c6d6', '#c4dde7', top));
    ctx.restore();

    if (notTop > 0.05) {
      ctx.save();
      ctx.globalAlpha = notTop * 0.75;
      ctx.strokeStyle = '#6f97ad';
      ctx.lineWidth = 0.8;
      for (const [wu, wv] of WAVE_SPOTS) {
        const u = lerp(BOX.u0, BOX.u1, wu);
        const v = lerp(BOX.v0, BOX.v1, wv);
        if (islandHeight(u, v) > state.water - 10) continue;
        const [wx, wy] = proj.P(u, v, state.water);
        const r = clamp(proj.s / 120, 3, 8);
        ctx.beginPath();
        ctx.moveTo(wx - 2 * r, wy);
        ctx.quadraticCurveTo(wx - r, wy - r * 0.9, wx, wy);
        ctx.quadraticCurveTo(wx + r, wy - r * 0.9, wx + 2 * r, wy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 水箱前壁（地质底壁 + 透明蓝色水墙随水位升高）
    if (notTop > 0.02) {
      ctx.save();
      ctx.globalAlpha = notTop;
      for (const face of frontFaces) {
        const dark = Math.abs(face.n[0]) > 0.5 ? 0.12 : 0;
        const wallQuad = (z0: number, z1: number): [number, number][] => [
          proj.P(face.a[0], face.a[1], z1),
          proj.P(face.b[0], face.b[1], z1),
          proj.P(face.b[0], face.b[1], z0),
          proj.P(face.a[0], face.a[1], z0),
        ];
        drawPoly(ctx, wallQuad(ZB, ZF), mixHex('#c9ab82', INK, dark), INK, 0.9);
        ctx.beginPath();
        for (const gz of [ZB + 40, ZB + 80]) {
          const p0 = proj.P(face.a[0], face.a[1], gz);
          const p1 = proj.P(face.b[0], face.b[1], gz);
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
        }
        ctx.strokeStyle = 'rgba(120,92,60,.45)';
        ctx.lineWidth = 0.6;
        ctx.stroke();

        const midU = (face.a[0] + face.b[0]) / 2;
        const midV = (face.a[1] + face.b[1]) / 2;
        const topP = proj.P(midU, midV, state.water);
        const botP = proj.P(midU, midV, ZF);
        const grad = ctx.createLinearGradient(topP[0], topP[1], botP[0], botP[1] + 0.01);
        grad.addColorStop(0, mixHex('#b0d0dc', INK, dark));
        grad.addColorStop(1, mixHex('#86aec2', INK, dark));
        ctx.save();
        ctx.globalAlpha *= 0.86;
        drawPoly(ctx, wallQuad(ZF, state.water), grad);
        ctx.restore();
        drawPoly(ctx, wallQuad(ZF, state.water), null, INK, 0.9);
      }
      ctx.restore();
    }

    // 水上切片 + 浪花 + 海岸水线 + 树林房屋灯塔
    const shoreIdx = idx;
    for (; idx < slices.length; idx += 1) {
      const sl = slices[idx];
      const prevZ = Math.max(idx ? slices[idx - 1].L : ZF, state.water);
      if (idx === shoreIdx && notTop > 0.02) {
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.globalAlpha = notTop;
        ctx.beginPath();
        for (const ring of sl.rings) {
          for (let i = 0; i <= ring.n; i += 1) {
            const p = proj.P(ring.x[i % ring.n], ring.y[i % ring.n], state.water);
            if (i) ctx.lineTo(p[0], p[1]);
            else ctx.moveTo(p[0], p[1]);
          }
        }
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.lineWidth = clamp(proj.s / 170, 2.5, 4.8);
        ctx.stroke();
        ctx.restore();
      }
      drawSlice(sl, prevZ, sl.L, sliceFill(sl.L), shouldDrawLine(sl.L) ? lineStyle(sl.L, false) : null);
      if (idx === shoreIdx && state.step === 1 && state.water > 1) {
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (const ring of sl.rings) {
          for (let i = 0; i <= ring.n; i += 1) {
            const p = proj.P(ring.x[i % ring.n], ring.y[i % ring.n], state.water);
            if (i) ctx.lineTo(p[0], p[1]);
            else ctx.moveTo(p[0], p[1]);
          }
        }
        ctx.strokeStyle = BLUE;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }
      const fns = propsBySlice.get(idx);
      if (fns) fns.forEach((fn) => fn());
    }
    for (const [k, fns] of propsBySlice) {
      if (k >= slices.length) fns.forEach((fn) => fn());
    }

    // 河流
    const riverPts = RIVER_SAMPLES.filter((pt) => pt[2] > state.water - 4).map(([u, v, z]) => {
      const [ju, jv] = jitterUV(u, v);
      return proj.P(ju, jv, Math.max(snapSliceZ(z), state.water));
    });
    if (riverPts.length >= 2) {
      const rw = lerp(clamp(proj.s / 300, 1.6, 3.4), 1.7, top);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      riverPts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.strokeStyle = RIVER;
      ctx.lineWidth = rw;
      ctx.stroke();
      if (rw > 1.8) {
        ctx.strokeStyle = '#acd2e3';
        ctx.lineWidth = rw * 0.38;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 木栈桥与小船
    if (notTop >= 0.02) {
      if (state.water <= 4) {
        const [p0, p1] = PIER_ENDS.map(([u, v]) => proj.P(u, v, 8));
        const [b0, b1] = PIER_ENDS.map(([u, v]) => proj.P(u, v, 0));
        ctx.save();
        ctx.globalAlpha = notTop;
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#7b5a3c';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let t = 0.15; t <= 1; t += 0.28) {
          ctx.moveTo(lerp(p0[0], p1[0], t), lerp(p0[1], p1[1], t));
          ctx.lineTo(lerp(b0[0], b1[0], t), lerp(b0[1], b1[1], t) + 1.5 * propScale);
        }
        ctx.stroke();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.4 * propScale;
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.stroke();
        ctx.strokeStyle = '#c99a62';
        ctx.lineWidth = 2.4 * propScale;
        ctx.stroke();
        ctx.restore();
      }
      const drawBoat = (u: number, v: number, sc: number, sail: boolean) => {
        const [bx, by] = proj.P(u, v, state.water);
        const k = propScale * sc;
        ctx.save();
        ctx.globalAlpha = notTop;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(255,255,255,.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(bx, by + 1.6 * k, 10 * k, 2 * k, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(bx - 8 * k, by - 2.6 * k);
        ctx.lineTo(bx + 8 * k, by - 2.6 * k);
        ctx.lineTo(bx + 5.4 * k, by + 1.8 * k);
        ctx.lineTo(bx - 5.4 * k, by + 1.8 * k);
        ctx.closePath();
        ctx.fillStyle = ROOF;
        ctx.fill();
        ctx.stroke();
        if (sail) {
          ctx.beginPath();
          ctx.moveTo(bx, by - 2.6 * k);
          ctx.lineTo(bx, by - 14 * k);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(bx + 1 * k, by - 13 * k);
          ctx.lineTo(bx + 8 * k, by - 5 * k);
          ctx.lineTo(bx + 1 * k, by - 5 * k);
          ctx.closePath();
          ctx.fillStyle = SURFACE;
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      };
      if (state.water < 4) drawBoat(0.462, 0.872, 0.75, false);
      drawBoat(0.82, 0.86, 1, true);
    }

    // 4. 俯视标准地图整饰（双图框、标题、指北针、比例尺、图例）
    const frameAlpha = smoothstep(0.55, 1, top);
    if (frameAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = frameAlpha;
      const inner = boxAt(0);
      drawPoly(ctx, inner, null, INK, 1.1);
      const gap = clamp(proj.s * 0.008, 3, 6);
      drawPoly(
        ctx,
        [
          [inner[0][0] - gap, inner[0][1] - gap],
          [inner[1][0] + gap, inner[1][1] - gap],
          [inner[2][0] + gap, inner[2][1] + gap],
          [inner[3][0] - gap, inner[3][1] + gap],
        ],
        null,
        INK,
        2.1,
      );
      const title = state.step === 3 && state.tint ? '小岛分层设色地形图' : state.step === 0 ? '小岛地形图' : '小岛等高线地形图';
      const [tx, ty] = proj.P(VCU, BOX.v0 - 0.068, 0);
      drawText(title, tx, ty, { size: clamp(proj.s * 0.036, 14, 28), font: 'serif', color: INK, weight: 600, halo: null });

      // 指北针
      const [nx, ny] = proj.P(BOX.u1 - 0.05, BOX.v0 + 0.07, 0);
      const nr = clamp(proj.s * 0.026, 8, 18);
      ctx.beginPath();
      ctx.moveTo(nx, ny - nr);
      ctx.lineTo(nx + nr * 0.42, ny + nr * 0.55);
      ctx.lineTo(nx, ny + nr * 0.25);
      ctx.closePath();
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(nx, ny - nr);
      ctx.lineTo(nx - nr * 0.42, ny + nr * 0.55);
      ctx.lineTo(nx, ny + nr * 0.25);
      ctx.closePath();
      ctx.fillStyle = SURFACE;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.9;
      ctx.stroke();
      drawText('北', nx, ny - nr * 1.55, { size: clamp(nr * 0.88, 10, 15), color: INK });

      // 线段比例尺 0 — 1 — 2 千米
      const kmPx = proj.s / (ISLAND_SCALE_METERS / 1000);
      const [sx, sy] = proj.P(BOX.u0, BOX.v1 + 0.05, 0);
      const sh = clamp(proj.s * 0.009, 3.5, 6);
      const sf = clamp(proj.s * 0.021, 9.5, 14);
      for (let b = 0; b < 2; b += 1) {
        ctx.fillStyle = b ? SURFACE : INK;
        ctx.fillRect(sx + b * kmPx, sy, kmPx, sh);
      }
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.9;
      ctx.strokeRect(sx, sy, 2 * kmPx, sh);
      for (let b = 0; b <= 2; b += 1) drawText(String(b), sx + b * kmPx, sy + sh + sf * 0.9, { size: sf, color: INK, halo: null });
      drawText('千米', sx + 2 * kmPx + sf * 1.6, sy + sh + sf * 0.9, { size: sf, color: INK, halo: null });

      // 地图图例（普通图例 / 分层设色色阶条）
      const compact = proj.s < 390;
      const lf = compact ? Math.max(8.8, sf * 0.86) : sf;
      const [lx0, ly0] = proj.P(BOX.u0 + 0.36, BOX.v1 + (compact ? 0.04 : 0.05), 0);
      const [lxMax] = proj.P(BOX.u1, BOX.v1 + 0.05, 0);
      const rowH = compact ? lf * 1.45 : lf * 1.82;
      const iconW = lf * 1.6;
      let cx = lx0;
      let cy = ly0;
      const legendItems: Array<[string, string, string]> = [];
      if (useTint) {
        const count = ISLAND_BANDS.length;
        const bw = Math.min((lxMax - lx0 - lf * 1.5) / count, lf * 3.9);
        const bh = lf * 0.82;
        const barY = cy + lf * 0.28;
        ISLAND_BANDS.forEach((band, bi) => {
          ctx.fillStyle = band.color;
          ctx.fillRect(lx0 + bi * bw, barY - bh / 2, bw, bh);
        });
        ctx.strokeStyle = 'rgba(47,38,30,.55)';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(lx0, barY - bh / 2, count * bw, bh);
        ['水深 100', '0', '200', '500', '1000'].forEach((lbl, bi) => {
          const tx2 = lx0 + (bi + 1) * bw;
          ctx.beginPath();
          ctx.moveTo(tx2, barY + bh / 2);
          ctx.lineTo(tx2, barY + bh / 2 + 3);
          ctx.stroke();
          drawText(lbl, tx2, barY + bh / 2 + lf * 0.82, { size: lf * 0.88, color: INK, halo: null });
        });
        drawText('米', lx0 + count * bw + 4, barY, { size: lf, color: INK, align: 'left', halo: null });
        cy += rowH * (compact ? 1.24 : 1.45);
        legendItems.push(['line', '#7a5634', '等高线（米）'], ['peak', INK, '山峰（米）']);
      } else {
        legendItems.push(
          ['line', CONTOUR_BROWN, '等高线（米）'],
          ['peak', INK, '山峰（米）'],
          ['river', RIVER, '河流'],
          ['cliff', INK, '陡崖'],
          ['town', ROOF, '渔村'],
          ['light', RED, '灯塔'],
        );
      }
      for (const [kind, col, text] of legendItems) {
        const itemW = iconW + 6 + measureTextW(text, lf) + lf * (compact ? 0.8 : 1.05);
        if (cx + itemW > lxMax + lf && cx > lx0) {
          cx = lx0;
          cy += rowH;
        }
        const iy = cy + lf * 0.3;
        ctx.save();
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = 1.2;
        if (kind === 'line') {
          ctx.beginPath();
          ctx.moveTo(cx, iy);
          ctx.bezierCurveTo(cx + iconW * 0.3, iy - 4, cx + iconW * 0.7, iy + 4, cx + iconW, iy);
          ctx.stroke();
        } else if (kind === 'river') {
          ctx.lineWidth = 1.7;
          ctx.beginPath();
          ctx.moveTo(cx, iy + 2);
          ctx.bezierCurveTo(cx + iconW * 0.3, iy - 4, cx + iconW * 0.7, iy + 4, cx + iconW, iy - 2);
          ctx.stroke();
        } else if (kind === 'peak') {
          drawPeakTri(ctx, cx + iconW / 2, iy, lf * 0.75);
        } else if (kind === 'cliff') {
          drawCliffSymbol(ctx, [[cx, iy - 1], [cx + iconW, iy - 1]], lf * 0.35, 1);
        } else if (kind === 'town') {
          ctx.fillRect(cx + iconW / 2 - lf * 0.32, iy - lf * 0.32, lf * 0.64, lf * 0.64);
          ctx.strokeStyle = INK;
          ctx.lineWidth = 0.8;
          ctx.strokeRect(cx + iconW / 2 - lf * 0.32, iy - lf * 0.32, lf * 0.64, lf * 0.64);
        } else if (kind === 'light') {
          drawLightIcon(ctx, cx + iconW / 2, iy, lf * 0.8);
        }
        ctx.restore();
        drawText(text, cx + iconW + 5, iy, { size: lf, color: INK, align: 'left', halo: null });
        cx += itemW;
      }
      ctx.restore();
    }

    // 5. 俯视等高线数值注记 + 符号（山峰数值、渔村、灯塔、单侧陡崖短齿）
    const symAlpha = smoothstep(0.6, 1, top);
    if (symAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = symAlpha;
      const sf = clamp(proj.s * 0.021, 9.5, 14.5);

      // 沿两座山峰辐射线标注等高线数值
      const makeRays = (orig: UV, degs: readonly number[]) =>
        degs.map((d) => ({
          a: [orig[0] + Math.cos(d * DEG) * 0.012, orig[1] + Math.sin(d * DEG) * 0.012] as UV,
          b: [orig[0] + Math.cos(d * DEG) * 0.6, orig[1] + Math.sin(d * DEG) * 0.6] as UV,
        }));
      const rays = [
        ...makeRays([ISLAND_PEAK.u, ISLAND_PEAK.v], [72, 200, 250, 110, 170]),
        ...makeRays([ISLAND_PEAK2.u, ISLAND_PEAK2.v], [-80, -40, 10]),
      ];
      const usedLabels: Array<[number, number, number]> = [];
      for (const sl of slices) {
        if (sl.L <= 0 || !shouldDrawLine(sl.L) || sl.L % interval !== 0) continue;
        const txt = String(sl.L);
        const tw = measureTextW(txt, sf * 0.92) + 4;
        for (const ring of sl.rings) {
          if (ring.hole) continue;
          let hit: { x: number; y: number; ang: number } | null = null;
          for (const ray of rays) {
            for (let i = 0; i < ring.n && !hit; i += 1) {
              const j = (i + 1) % ring.n;
              const inter = segIntersect([ring.x[i], ring.y[i]], [ring.x[j], ring.y[j]], ray.a, ray.b);
              if (!inter) continue;
              const [px, py] = proj.P(inter[0], inter[1], sl.L);
              if (!usedLabels.some((u) => Math.hypot(u[0] - px, u[1] - py) < (u[2] + tw) / 2 + 3)) {
                hit = { x: px, y: py, ang: Math.atan2(ring.y[j] - ring.y[i], ring.x[j] - ring.x[i]) };
              }
            }
            if (hit) break;
          }
          if (!hit) continue;
          let ang = hit.ang;
          if (ang > Math.PI / 2) ang -= Math.PI;
          if (ang < -Math.PI / 2) ang += Math.PI;
          usedLabels.push([hit.x, hit.y, tw]);
          ctx.save();
          ctx.translate(hit.x, hit.y);
          ctx.rotate(ang);
          ctx.fillStyle = useTint ? sliceFill(sl.L) : '#faf6ea';
          ctx.fillRect(-tw / 2, -sf * 0.5, tw, sf);
          ctx.restore();
          drawText(txt, hit.x, hit.y, { size: sf * 0.92, color: useTint ? '#5a3a22' : CONTOUR_BROWN, ang, halo: null });
        }
      }

      // 峰顶符号与数值
      for (const key of ['peak', 'peak2'] as const) {
        const lm = LANDMARK_MAP[key];
        const [px, py] = proj.P(lm.at[0], lm.at[1], lm.z);
        drawPeakTri(ctx, px, py, sf * 0.9);
        drawText(String(lm.z), px + sf * 0.5, py - sf * 0.95, { size: sf, color: INK, align: 'left' });
      }
      // 渔村符号
      const [vx, vy] = proj.P(LANDMARK_MAP.village.at[0], LANDMARK_MAP.village.at[1], 0);
      ctx.fillStyle = ROOF;
      ctx.fillRect(vx - sf * 0.38, vy - sf * 0.38, sf * 0.76, sf * 0.76);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.8;
      ctx.strokeRect(vx - sf * 0.38, vy - sf * 0.38, sf * 0.76, sf * 0.76);
      drawText('渔村', vx + sf * 0.7, vy, { size: sf, color: INK, align: 'left' });
      // 灯塔符号（文字在左侧避免和陡崖重叠，也避开东峰 839）
      const [lx, ly] = proj.P(LANDMARK_MAP.light.at[0], LANDMARK_MAP.light.at[1], 0);
      drawLightIcon(ctx, lx, ly, sf * 1.1);
      drawText('灯塔', lx - sf * 0.75, ly + sf * 0.15, { size: sf, color: INK, align: 'right' });
      // 陡崖标准单侧向东短齿
      drawCliffSymbol(
        ctx,
        CLIFF_UV.map(([u, v]) => proj.P(u + 0.004, v, 0)),
        sf * 0.42,
        -1,
      );
      ctx.restore();
    }
  }

  if (baseOnly) return;

  // ── 互动叠加层（随步骤专属绘制） ──
  const drawRuler = (alpha: number) => {
    if (alpha < 0.02) return null;
    const corner = leftmostCorner(proj.az);
    const atZ = (z: number) => proj.P(corner[0], corner[1], z);
    const [rx, ry0] = atZ(0);
    const [, ryTop] = atZ(1100);
    const rw = clamp(proj.s * 0.012, 5, 9);
    const rf = clamp(L * 0.9, 9.5, 13.5);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = SURFACE;
    ctx.fillRect(rx - rw, ryTop, rw, ry0 - ryTop);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.9;
    ctx.strokeRect(rx - rw, ryTop, rw, ry0 - ryTop);
    ctx.beginPath();
    for (let z = 0; z <= 1100; z += 50) {
      const [, y] = atZ(z);
      const tw = z % 100 ? rw * 0.4 : rw * 0.8;
      ctx.moveTo(rx - rw, y);
      ctx.lineTo(rx - rw + tw, y);
    }
    ctx.lineWidth = 0.8;
    ctx.stroke();
    for (let z = 0; z <= 1000; z += 200) {
      const [, y] = atZ(z);
      drawText(String(z), rx - rw - 4, y, { size: rf, color: INK2, align: 'right' });
    }
    drawText('米', rx - rw - 4, atZ(1100)[1], { size: rf, color: INK2, align: 'right' });
    ctx.restore();
    return { x: rx - rw, w: rw, at: atZ };
  };

  const drawVerticalMeasure = (x: number, y0: number, y1: number, col: string, label?: string, align: 'left' | 'right' = 'right') => {
    ctx.save();
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
    ctx.stroke();
    const arrow = (y: number, dir: number) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3.2, y + dir * 6);
      ctx.lineTo(x + 3.2, y + dir * 6);
      ctx.closePath();
      ctx.fill();
    };
    arrow(Math.min(y0, y1), 1);
    arrow(Math.max(y0, y1), -1);
    ctx.beginPath();
    ctx.moveTo(x - 4, y0);
    ctx.lineTo(x + 4, y0);
    ctx.moveTo(x - 4, y1);
    ctx.lineTo(x + 4, y1);
    ctx.stroke();
    ctx.restore();
    if (label) {
      drawCapsule(label, align === 'left' ? x - 6 : x + 6, (y0 + y1) / 2, {
        align: align === 'left' ? 'right' : 'left',
        color: col,
        fill: col === RED ? '#fff4ef' : SURFACE,
        size: clamp(L * 0.94, 10.5, 15),
      });
    }
  };

  const drawFlag = (pt: UV, col: string) => {
    const z = Math.max(snapSliceZ(islandHeight(pt[0], pt[1])), 0);
    const [fx, fy] = proj.P(pt[0], pt[1], z);
    const k = clamp(proj.s / 560, 0.75, 1.55);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(90,70,40,.22)';
    ctx.beginPath();
    ctx.ellipse(fx + 2 * k, fy + 0.5, 3.2 * k, 1.2 * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, fy - 24 * k);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(fx, fy - 24 * k);
    ctx.lineTo(fx + 12 * k, fy - 20 * k);
    ctx.lineTo(fx, fy - 15.5 * k);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(fx, fy, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = SURFACE;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
    return { x: fx, y: fy, topY: fy - 24 * k, z };
  };

  const partPoints = (key: string): readonly UV[] =>
    key === 'peak'
      ? [[ISLAND_PEAK.u, ISLAND_PEAK.v], [ISLAND_PEAK2.u, ISLAND_PEAK2.v]]
      : key === 'ridge'
        ? RIDGE_UV
        : key === 'valley'
          ? VALLEY_UV.slice(1)
          : key === 'saddle'
            ? [[ISLAND_SADDLE.u, ISLAND_SADDLE.v]]
            : CLIFF_UV;

  const drawPartOverlay = (partKey: string, withLabels: boolean) => {
    const info = ISLAND_PARTS.find((p) => p.key === partKey);
    if (!info) return;
    const col = info.color;
    const fs = clamp(L, 11, 15.5);
    const dz = 8 * notTop;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (partKey === 'peak') {
      // 同时高亮主峰 (1000m 圈) 和东峰 (800m 圈)
      for (const [lev, center] of [
        [1000, [ISLAND_PEAK.u, ISLAND_PEAK.v] as UV],
        [800, [ISLAND_PEAK2.u, ISLAND_PEAK2.v] as UV],
      ] as const) {
        const ring = slices
          .find((s) => s.L === lev)
          ?.rings.filter((r) => !r.hole)
          .sort((a, b) => Math.hypot(a.x[0] - center[0], a.y[0] - center[1]) - Math.hypot(b.x[0] - center[0], b.y[0] - center[1]))[0];
        if (ring) {
          ctx.beginPath();
          for (let i = 0; i <= ring.n; i += 1) {
            const p = proj.P(ring.x[i % ring.n], ring.y[i % ring.n], lev);
            if (i) ctx.lineTo(p[0], p[1]);
            else ctx.moveTo(p[0], p[1]);
          }
          ctx.strokeStyle = col;
          ctx.lineWidth = 2.6;
          ctx.stroke();
        }
      }
      for (const k of ['peak', 'peak2'] as const) {
        const lm = LANDMARK_MAP[k];
        const [px, py] = proj.P(lm.at[0], lm.at[1], snapSliceZ(lm.z) + dz);
        ctx.beginPath();
        ctx.moveTo(px, py - 9);
        ctx.lineTo(px + 7, py + 3);
        ctx.lineTo(px - 7, py + 3);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = SURFACE;
        ctx.lineWidth = 1;
        ctx.stroke();
        if (withLabels) {
          placeCapsule(`山峰 ${lm.z} 米`, [[px, py - fs * 1.9], [px + fs * 4, py - fs], [px - fs * 4, py - fs]], { color: col, size: fs });
        }
      }
    } else if (partKey === 'saddle') {
      const [sx, sy] = proj.P(ISLAND_SADDLE.u, ISLAND_SADDLE.v, snapSliceZ(ISLAND_SADDLE.z) + dz);
      ctx.beginPath();
      ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(123,79,160,.2)';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sx - 3.5, sy - 3.5);
      ctx.lineTo(sx + 3.5, sy + 3.5);
      ctx.moveTo(sx + 3.5, sy - 3.5);
      ctx.lineTo(sx - 3.5, sy + 3.5);
      ctx.stroke();
      if (withLabels) {
        placeCapsule(`鞍部 约 ${ISLAND_SADDLE.z} 米`, [[sx, sy - fs * 2], [sx, sy + fs * 2]], { color: col, size: fs });
      }
    } else {
      const pts = partPoints(partKey).map(([u, v]) => surfacePt(u, v, dz));
      ctx.strokeStyle = col;
      ctx.lineWidth = partKey === 'cliff' ? 3.2 : 2.6;
      if (partKey !== 'cliff') ctx.setLineDash([8, 5]);
      ctx.beginPath();
      wobblePath(ctx, pts);
      ctx.stroke();
      ctx.setLineDash([]);
      if (partKey !== 'cliff') {
        const dirPts = partKey === 'ridge' ? pts : pts.slice().reverse();
        for (const frac of [0.35, 0.7]) {
          const i = Math.max(1, Math.round(frac * (dirPts.length - 1)));
          const a = dirPts[i - 1];
          const b = dirPts[i];
          const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
          ctx.save();
          ctx.translate(b[0], b[1]);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(5, 0);
          ctx.lineTo(-5, -5);
          ctx.lineTo(-2.5, 0);
          ctx.lineTo(-5, 5);
          ctx.closePath();
          ctx.fillStyle = col;
          ctx.fill();
          ctx.restore();
        }
      }
      const mid = pts[Math.floor(pts.length / 2)];
      if (withLabels) {
        const cands: [number, number][] =
          partKey === 'ridge'
            ? [[mid[0] - fs * 3, mid[1]], [mid[0] - fs * 2, mid[1] + fs * 2]]
            : partKey === 'valley'
              ? [[mid[0] + fs * 3, mid[1]], [mid[0] + fs * 3, mid[1] + fs * 2]]
              : [[mid[0] + fs * 3.2, mid[1]], [mid[0] + fs * 2.5, mid[1] - fs * 2]];
        placeCapsule(info.name, cands, { color: col, size: fs });
      }
    }
    ctx.restore();
  };

  if (state.step === 0) {
    const ruler = drawRuler(notTop);
    const snapAKey = state.snapA as SnapLandmarkKey | null | undefined;
    const snapBKey = state.snapB as SnapLandmarkKey | null | undefined;
    const zA = snapAKey && LANDMARK_MAP[snapAKey] ? LANDMARK_MAP[snapAKey].z : Math.round(islandHeight(state.flagA[0], state.flagA[1]));
    const zB = snapBKey && LANDMARK_MAP[snapBKey] ? LANDMARK_MAP[snapBKey].z : Math.round(islandHeight(state.flagB[0], state.flagB[1]));
    const fA = drawFlag(state.flagA, RED);
    const fB = drawFlag(state.flagB, BLUE);

    if (ruler && notTop > 0.05) {
      const xA = ruler.x + ruler.w + clamp(L * 0.72, 8, 12);
      const xB = xA + clamp(L * 0.72, 8, 12);
      const xRel = xB + clamp(L * 1.05, 11, 17);
      const y0 = ruler.at(0)[1];
      const yA = ruler.at(fA.z)[1];
      const yB = ruler.at(fB.z)[1];
      ctx.save();
      ctx.globalAlpha = notTop;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      for (const [fl, uv, col, xLine] of [
        [fA, state.flagA, RED, xA],
        [fB, state.flagB, BLUE, xB],
      ] as const) {
        const p = proj.P(uv[0], uv[1], fl.z);
        const rp = ruler.at(fl.z);
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(Math.max(xLine, xRel) + 4, rp[1]);
        ctx.lineTo(ruler.x + ruler.w, rp[1]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.strokeStyle = BLUE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ruler.x - 38, y0);
      ctx.lineTo(xB + 4, y0);
      ctx.stroke();
      drawText('海平面', ruler.x - 20, y0 + L * 0.95, { size: clamp(L * 0.88, 10, 13.5), color: BLUE });
      drawVerticalMeasure(xA, y0, yA, RED);
      drawVerticalMeasure(xB, y0, yB, BLUE);
      if (Math.abs(zA - zB) > 4) {
        drawVerticalMeasure(xRel, Math.min(yA, yB), Math.max(yA, yB), GREEN, `相对高度 ${Math.abs(zA - zB)} 米`, 'right');
      }
      ctx.restore();
    }

    for (const [fl, snap, zVal, col] of [
      [fA, snapAKey, zA, RED],
      [fB, snapBKey, zB, BLUE],
    ] as const) {
      const name = snap && LANDMARK_MAP[snap] ? LANDMARK_MAP[snap].name : null;
      const lbl = name ? `${name} 海拔 ${zVal} 米` : `海拔约 ${zVal} 米`;
      placeCapsule(
        lbl,
        [
          [fl.x, fl.topY - L * 1.3],
          [fl.x + L * 5, fl.topY - L * 0.4],
          [fl.x - L * 5, fl.topY - L * 0.4],
          [fl.x, fl.y + L * 1.6],
        ],
        { color: col, size: clamp(L * 0.94, 10.5, 15) },
      );
    }
  } else if (state.step === 1) {
    const ruler = drawRuler(notTop);
    if (ruler && notTop > 0.05) {
      const [, wy] = ruler.at(state.water);
      const ax = ruler.x + ruler.w;
      ctx.save();
      ctx.globalAlpha = notTop;
      ctx.beginPath();
      ctx.moveTo(ax + 1, wy);
      ctx.lineTo(ax + 10, wy - 5.5);
      ctx.lineTo(ax + 10, wy + 5.5);
      ctx.closePath();
      ctx.fillStyle = BLUE;
      ctx.fill();
      ctx.restore();
      drawCapsule(state.water <= 0.5 ? '海面 0 米' : `海面涨到 ${Math.round(state.water)} 米`, ax + 12, wy, {
        align: 'left',
        color: BLUE,
        size: clamp(L * 0.94, 10.5, 15),
      });
    }
    if (state.routes) {
      for (const rt of CONTOUR_ROUTES) {
        const pts: [number, number][] = [];
        for (let i = 0; i <= 24; i += 1) {
          const t = i / 24;
          pts.push(surfacePt(lerp(rt.from[0], rt.to[0], t), lerp(rt.from[1], rt.to[1], t), 6 * notTop));
        }
        ctx.save();
        ctx.strokeStyle = rt.tone;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        wobblePath(ctx, pts);
        ctx.stroke();
        ctx.setLineDash([]);
        for (const ep of [pts[0], pts[24]]) {
          ctx.beginPath();
          ctx.arc(ep[0], ep[1], 3.3, 0, Math.PI * 2);
          ctx.fillStyle = rt.tone;
          ctx.fill();
          ctx.strokeStyle = SURFACE;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();
        const mid = pts[12];
        const end = pts[24];
        const text = `${rt.name}：走约 ${rt.runRounded} 米，升高 400 米`;
        placeCapsule(
          text,
          rt.key === 'a'
            ? [[mid[0] + L * 6.5, mid[1] + L * 1.2], [mid[0], mid[1] + L * 2]]
            : [[mid[0] - L * 6, mid[1] - L * 1.2], [mid[0] + L * 6, mid[1] - L * 1.4], [end[0], end[1] - L * 2]],
          { color: rt.tone, size: clamp(L * 0.92, 10.5, 15) },
        );
      }
    }
  } else if (state.step === 2) {
    if (state.quizMark) {
      // 测验模式防剧透：答题前只显示单个红圆标，答完后叠加无字部位图形
      if (state.quizAnswered && state.quizAnswerPart) {
        drawPartOverlay(state.quizAnswerPart, false);
      }
      const mk = PART_MARKS.find((m) => m.mark === state.quizMark);
      if (mk) {
        const [mx, my] = surfacePt(mk.at[0], mk.at[1], 6 * notTop);
        const r = clamp(L * 0.95, 10, 14);
        ctx.save();
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fillStyle = RED;
        ctx.fill();
        ctx.strokeStyle = SURFACE;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
        drawText(mk.mark, mx, my + 0.5, { size: r * 1.15, color: '#fff', halo: null, weight: 600 });
      }
    } else if (state.part) {
      drawPartOverlay(state.part, true);
    }
  } else if (state.step === 3) {
    if (state.kinds) {
      for (const lf of LANDFORM_SPOTS) {
        const [lx, ly] = surfacePt(lf.at[0], lf.at[1], 10 * notTop);
        drawCapsule(lf.name, lx, ly, { size: clamp(L * 1.02, 11.5, 16), color: INK });
      }
    }
    if (state.probe) {
      const z = Math.round(islandHeight(state.probe[0], state.probe[1]));
      const [px, py] = surfacePt(state.probe[0], state.probe[1], 0);
      const band = bandForHeight(z);
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fillStyle = RED;
      ctx.fill();
      ctx.strokeStyle = SURFACE;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      const label = z < 0 ? `海里，水深约 ${-z} 米` : `海拔约 ${z} 米（${band.label}）`;
      placeCapsule(label, [[px, py - L * 1.8], [px, py + L * 1.8], [px + L * 6, py]], { red: true, size: clamp(L * 0.94, 10.5, 15) });
    }
  }
  void ISLAND_LANDMARKS;
}

/** 供 3D 剧场桌边伴生纸面小地图绘制清晰俯视等高线图（1:1 对齐原站 paintMap） */
export function paintContourMap(canvas: HTMLCanvasElement, state: ContourSceneState): PaintedMapRect {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { x0: 0, y0: 0, x1: 1, y1: 1 };
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const proj = buildProjection(w, h, 0, 90, 2, 0, 16, 16);
  renderContour25D({
    ctx,
    width: w,
    height: h,
    proj,
    state: { ...state, step: 2, view: 'top', water: 0, interval: 100, mark: 9999, allLines: true, tint: false, part: null, quizMark: null },
    baseOnly: true,
  });
  const [x0, y0] = proj.P(BOX.u0 - 0.035, BOX.v0 - 0.13, 0);
  const [x1, y1] = proj.P(BOX.u1 + 0.035, BOX.v1 + 0.19, 0);
  return {
    x0: clamp(Math.min(x0, x1) / w, 0, 1),
    y0: clamp(Math.min(y0, y1) / h, 0, 1),
    x1: clamp(Math.max(x0, x1) / w, 0, 1),
    y1: clamp(Math.max(y0, y1) / h, 0, 1),
  };
}

// ───────────────────────── React 2.5D 水箱舞台组件 ─────────────────────────
export interface ContourStageProps {
  readonly step: number;
  readonly view: ContourViewKey;
  readonly water: number;
  readonly mark: number;
  readonly interval: number;
  readonly tint: boolean;
  readonly allLines: boolean;
  readonly part: string | null;
  readonly kinds: boolean;
  readonly routes: boolean;
  readonly flagA: UV;
  readonly flagB: UV;
  readonly snapA?: string | null;
  readonly snapB?: string | null;
  readonly probe: UV | null;
  readonly quizMark?: string | null;
  readonly quizAnswerPart?: string | null;
  readonly quizAnswered?: boolean;
  readonly paused?: boolean;
  readonly compact?: boolean;
  readonly onViewChange?: (view: ContourViewKey) => void;
  readonly onFlag: (key: 'A' | 'B', uv: UV, snap: string | null, release?: boolean) => void;
  readonly onProbe: (uv: UV) => void;
  readonly onPickPart: (part: string) => void;
  readonly onStepWater?: (delta: 1 | -1) => void;
  readonly onBookView?: (snap: BookViewSnapshot) => void;
}

type DragInfo = { readonly key: 'A' | 'B'; readonly pointerId: number } | null;

const STAGE_VIEWS: readonly [ContourViewKey, string, string][] = [
  ['side', '侧面看', '侧面'],
  ['tilt', '斜着看', '斜看'],
  ['top', '从正上方看', '正上方'],
];

const STEP_HINTS: readonly string[] = [
  '拖动两面小旗，量一量两个地方的海拔',
  '拖右页的滑块，或在图上滚动滚轮，让海水涨上来',
  '点一点图上的山峰、山谷……或者右页的按钮',
  '点地图上的任意一处，看看那里有多高',
];

export function ContourStage({
  step,
  view,
  water,
  mark,
  interval,
  tint,
  allLines,
  part,
  kinds,
  routes,
  flagA,
  flagB,
  snapA,
  snapB,
  probe,
  quizMark,
  quizAnswerPart,
  quizAnswered,
  paused,
  compact,
  onViewChange,
  onFlag,
  onProbe,
  onPickPart,
  onStepWater,
  onBookView,
}: ContourStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cacheCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cacheKeyRef = useRef('');
  const projRef = useRef<Projection | null>(null);
  const dragRef = useRef<DragInfo>(null);
  const wheelTimeRef = useRef(0);

  const [size, setSize] = useState({ width: 640, height: 520 });
  const [cursor, setCursor] = useState<string>('default');
  const [dragging, setDragging] = useState<'A' | 'B' | null>(null);

  // 平滑相机角度插值状态
  const camRef = useRef({
    az: VIEW_ANGLES[view].az,
    el: VIEW_ANGLES[view].el,
    fromAz: VIEW_ANGLES[view].az,
    fromEl: VIEW_ANGLES[view].el,
    toAz: VIEW_ANGLES[view].az,
    toEl: VIEW_ANGLES[view].el,
    t0: 0,
    dur: 0,
    targetView: view,
  });

  const latestRef = useRef({
    step,
    view,
    water,
    mark,
    interval,
    tint,
    allLines,
    part,
    kinds,
    routes,
    flagA,
    flagB,
    snapA,
    snapB,
    probe,
    quizMark,
    quizAnswerPart,
    quizAnswered,
    paused,
    size,
    onBookView,
  });
  latestRef.current = {
    step,
    view,
    water,
    mark,
    interval,
    tint,
    allLines,
    part,
    kinds,
    routes,
    flagA,
    flagB,
    snapA,
    snapB,
    probe,
    quizMark,
    quizAnswerPart,
    quizAnswered,
    paused,
    size,
    onBookView,
  };

  // 容器尺寸监听
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const sync = (w: number, h: number) => {
      const rw = Math.max(240, Math.round(w));
      const rh = Math.max(240, Math.round(h));
      setSize((prev) => (prev.width === rw && prev.height === rh ? prev : { width: rw, height: rh }));
    };
    const rect = host.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) sync(rect.width, rect.height);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      sync(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  // 视角切换平滑过渡
  const animTriggerRef = useRef(0);
  const [animTick, setAnimTick] = useState(0);
  useEffect(() => {
    const cam = camRef.current;
    if (cam.targetView === view) return;
    cam.targetView = view;
    const dst = VIEW_ANGLES[view];
    let dAz = dst.az - cam.az;
    while (dAz > 180) dAz -= 360;
    while (dAz < -180) dAz += 360;
    cam.fromAz = cam.az;
    cam.fromEl = cam.el;
    cam.toAz = cam.az + dAz;
    cam.toEl = dst.el;
    cam.t0 = performance.now();
    cam.dur = 950;
    animTriggerRef.current += 1;
    setAnimTick(animTriggerRef.current);
  }, [view]);

  // 渲染函数 + 动画循环
  useEffect(() => {
    if (paused) return;
    let raf = 0;

    const paint = (now: number) => {
      const cur = latestRef.current;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const cam = camRef.current;
      let animating = false;
      if (cam.dur > 0) {
        const u = clamp((now - cam.t0) / cam.dur, 0, 1);
        const e = easeCubic(u);
        cam.az = lerp(cam.fromAz, cam.toAz, e);
        cam.el = lerp(cam.fromEl, cam.toEl, e);
        if (u >= 1) {
          cam.dur = 0;
          cam.az = ((cam.az % 360) + 360) % 360;
          if (cam.az > 180) cam.az -= 360;
        } else {
          animating = true;
        }
      }

      const { width, height } = cur.size;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.round(width * dpr);
      const ph = Math.round(height * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
        cacheKeyRef.current = '';
      }
      if (!cacheCanvasRef.current) cacheCanvasRef.current = document.createElement('canvas');
      const cache = cacheCanvasRef.current;
      if (cache.width !== pw || cache.height !== ph) {
        cache.width = pw;
        cache.height = ph;
        cacheKeyRef.current = '';
      }

      const padTop = compact ? 16 : 38;
      const padBot = compact ? 16 : 56;
      const proj = buildProjection(width, height, cam.az, cam.el, cur.step, cur.water, padTop, padBot);
      projRef.current = proj;
      cur.onBookView?.({ az: cam.az, el: cam.el, ox: proj.ox, oy: proj.oy, w: width, h: height, s: proj.s });

      const sceneState: ContourSceneState = {
        step: cur.step,
        view: cur.view,
        water: cur.water,
        mark: cur.mark,
        interval: cur.interval,
        tint: cur.tint,
        allLines: cur.allLines,
        part: cur.part,
        kinds: cur.kinds,
        routes: cur.routes,
        flagA: cur.flagA,
        flagB: cur.flagB,
        snapA: cur.snapA,
        snapB: cur.snapB,
        probe: cur.probe,
        quizMark: cur.quizMark,
        quizAnswerPart: cur.quizAnswerPart,
        quizAnswered: cur.quizAnswered,
      };

      const key = [
        pw,
        ph,
        cam.az.toFixed(2),
        cam.el.toFixed(2),
        cur.water.toFixed(1),
        cur.step,
        cur.interval,
        cur.mark,
        cur.allLines ? 1 : 0,
        cur.tint ? 1 : 0,
        compact ? 1 : 0,
      ].join('|');

      if (key !== cacheKeyRef.current) {
        cacheKeyRef.current = key;
        const cctx = cache.getContext('2d');
        if (cctx) {
          cctx.setTransform(1, 0, 0, 1, 0, 0);
          cctx.clearRect(0, 0, pw, ph);
          cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderContour25D({ ctx: cctx, width, height, proj, state: sceneState, baseOnly: true });
        }
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, pw, ph);
        ctx.drawImage(cache, 0, 0);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const uiBoxes: Box2D[] = compact
          ? []
          : [
              [8, 6, Math.min(width - 16, 300), 32],
              [8, height - 48, Math.min(width - 16, 260), 42],
            ];
        renderContour25D({ ctx, width, height, proj, state: sceneState, overlayOnly: true, uiBoxes });
      }

      if (animating) raf = requestAnimationFrame(paint);
    };

    paint(performance.now());
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [
    allLines,
    animTick,
    compact,
    flagA,
    flagB,
    interval,
    kinds,
    mark,
    part,
    paused,
    probe,
    quizAnswerPart,
    quizAnswered,
    quizMark,
    routes,
    size,
    snapA,
    snapB,
    step,
    tint,
    view,
    water,
  ]);

  // 第 2 步滚轮调水位（对齐原站）
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !onStepWater || compact) return;
    const onWheel = (event: WheelEvent) => {
      if (latestRef.current.step !== 1) return;
      event.preventDefault();
      const now = performance.now();
      if (now - wheelTimeRef.current < 150 || Math.abs(event.deltaY) < 4) return;
      wheelTimeRef.current = now;
      onStepWater(event.deltaY > 0 ? -1 : 1);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [compact, onStepWater]);

  const localXY = (event: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return [
      ((event.clientX - bounds.left) * size.width) / Math.max(1, bounds.width),
      ((event.clientY - bounds.top) * size.height) / Math.max(1, bounds.height),
    ];
  };

  const hitFlag = (sx: number, sy: number): 'A' | 'B' | null => {
    const proj = projRef.current;
    if (!proj || step !== 0) return null;
    for (const key of ['B', 'A'] as const) {
      const pt = key === 'A' ? flagA : flagB;
      const z = Math.max(snapSliceZ(islandHeight(pt[0], pt[1])), 0);
      const [fx, fy] = proj.P(pt[0], pt[1], z);
      const k = clamp(proj.s / 560, 0.75, 1.55);
      if (Math.abs(sx - fx - 4 * k) < 16 * k && sy > fy - 30 * k && sy < fy + 12) return key;
    }
    return null;
  };

  const hitPart = (sx: number, sy: number): string | null => {
    const proj = projRef.current;
    if (!proj || step !== 2 || quizMark) return null;
    let best: string | null = null;
    let bestDist = 28;
    const partPts: Record<string, readonly UV[]> = {
      peak: [[ISLAND_PEAK.u, ISLAND_PEAK.v], [ISLAND_PEAK2.u, ISLAND_PEAK2.v]],
      ridge: RIDGE_UV,
      valley: VALLEY_UV.slice(1),
      saddle: [[ISLAND_SADDLE.u, ISLAND_SADDLE.v]],
      cliff: CLIFF_UV,
    };
    for (const info of ISLAND_PARTS) {
      for (const [u, v] of partPts[info.key] ?? []) {
        const [px, py] = proj.P(u, v, Math.max(snapSliceZ(islandHeight(u, v)), 0));
        const d = Math.hypot(px - sx, py - sy);
        if (d < bestDist) {
          bestDist = d;
          best = info.key;
        }
      }
    }
    return best;
  };

  const snapLandmark = (pt: UV): SnapLandmarkKey | null => {
    const proj = projRef.current;
    if (!proj) return null;
    const [sx, sy] = proj.P(pt[0], pt[1], Math.max(snapSliceZ(islandHeight(pt[0], pt[1])), 0));
    let best: SnapLandmarkKey | null = null;
    let bestD = 22;
    for (const key of Object.keys(LANDMARK_MAP) as SnapLandmarkKey[]) {
      const lm = LANDMARK_MAP[key];
      const [lx, ly] = proj.P(lm.at[0], lm.at[1], Math.max(snapSliceZ(lm.z), 0));
      const d = Math.hypot(lx - sx, ly - sy);
      if (d < bestD) {
        bestD = d;
        best = key;
      }
    }
    return best;
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const proj = projRef.current;
    if (!proj) return;
    const [sx, sy] = localXY(event);
    const fl = hitFlag(sx, sy);
    if (fl) {
      event.stopPropagation();
      dragRef.current = { key: fl, pointerId: event.pointerId };
      setDragging(fl);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    const picked = hitPart(sx, sy);
    if (picked) {
      event.stopPropagation();
      onPickPart(picked);
      return;
    }
    if (step === 3) {
      const hit = unprojectTerrain(proj, sx, sy);
      if (hit) {
        event.stopPropagation();
        onProbe(hit);
      }
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const proj = projRef.current;
    if (!proj) return;
    const [sx, sy] = localXY(event);
    const drag = dragRef.current;
    if (!drag) {
      const next = hitFlag(sx, sy) ? 'grab' : hitPart(sx, sy) ? 'pointer' : step === 3 ? 'crosshair' : 'default';
      if (next !== cursor) setCursor(next);
      return;
    }
    if (event.pointerId !== drag.pointerId) return;
    const hit = unprojectTerrain(proj, sx, sy);
    if (!hit) return;
    const snap = snapLandmark(hit);
    onFlag(drag.key, snap ? LANDMARK_MAP[snap].at : hit, snap, false);
  };

  const endDrag = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const proj = projRef.current;
    if (proj) {
      const [sx, sy] = localXY(event);
      const hit = unprojectTerrain(proj, sx, sy);
      if (hit) {
        const snap = snapLandmark(hit);
        onFlag(drag.key, snap ? LANDMARK_MAP[snap].at : hit, snap, true);
      }
    }
    dragRef.current = null;
    setDragging(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div className={`ct-shell${paused ? ' paused' : ''}${compact ? ' compact' : ''}`}>
      <div className="ct-map-wrap" ref={hostRef}>
        <canvas
          ref={canvasRef}
          className={`ct-map${dragging ? ' dragging' : ''}`}
          style={{ cursor: dragging ? 'grabbing' : cursor }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          role="img"
          aria-label="书桌上一只小水箱，箱里是一座小岛模型：可以让海水涨落，从侧面、斜着、正上方看"
        />
        {!compact ? (
          <>
            <div className="ct-stage-hint">{STEP_HINTS[step] ?? STEP_HINTS[0]}</div>
            {onViewChange ? (
              <div className="ct-view-bar" role="radiogroup" aria-label="2D 视角切换">
                {STAGE_VIEWS.map(([key, longLabel, shortLabel]) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={view === key}
                    className={view === key ? 'on' : undefined}
                    onClick={() => onViewChange(key)}
                    title={`${longLabel}（V）`}
                  >
                    <span className="long">{longLabel}</span>
                    <span className="short">{shortLabel}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
