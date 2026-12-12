/**
 * Wave 2-A 私有辅助（asia / asiarivers / asiapop / malacca）。
 * 严禁改为通用共享文件名，避免与并行 Wave 2-B/C 冲突。
 */
import * as THREE from 'three';
import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import { fbm, relaxCliffs, valueNoise } from '@/components/three/terrainUtils';
import type { World3DPose } from '@/contracts/scene3d';

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, v: number): number => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const numOf = (state: Record<string, unknown>, key: string, fallback: number): number => {
  const value = state[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};
export const strOf = (state: Record<string, unknown>, key: string, fallback: string): string => {
  const value = state[key];
  return typeof value === 'string' ? value : fallback;
};
export const boolOf = (state: Record<string, unknown>, key: string, fallback: boolean): boolean => {
  const value = state[key];
  return typeof value === 'boolean' ? value : fallback;
};
export const isDarkTheme = (): boolean =>
  typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

/** 亚洲沙盘范围 */
export const ASIA_LON0 = 40;
export const ASIA_LON1 = 150;
export const ASIA_LAT0 = -10;
export const ASIA_LAT1 = 55;
export const ASIA_W = 24;
/**
 * 沙盘进深：按区域中心纬度 cos(latMid) 校正宽高比，
 * 使东西向 1° 与南北向 1° 的实际长度一致（110°×cos22.5° : 65° ≈ 1.563）。
 */
export const ASIA_D = Number((ASIA_W / (((ASIA_LON1 - ASIA_LON0) * Math.cos(((ASIA_LAT0 + ASIA_LAT1) / 2) * (Math.PI / 180))) / (ASIA_LAT1 - ASIA_LAT0))).toFixed(2));
export const HT_SCALE = 0.00058;

export const lonToX = (lon: number): number => ((lon - ASIA_LON0) / (ASIA_LON1 - ASIA_LON0) - 0.5) * ASIA_W;
export const latToZ = (lat: number): number => -((lat - ASIA_LAT0) / (ASIA_LAT1 - ASIA_LAT0) - 0.5) * ASIA_D;
export const xToLon = (x: number): number => ((x / ASIA_W) + 0.5) * (ASIA_LON1 - ASIA_LON0) + ASIA_LON0;
export const zToLat = (z: number): number => ((-z / ASIA_D) + 0.5) * (ASIA_LAT1 - ASIA_LAT0) + ASIA_LAT0;
export const elevToY = (m: number): number => m * HT_SCALE;

export const SANDBOX_CAM = {
  fov: 30,
  near: 0.4,
  far: 120,
  dist: [8, 42] as [number, number],
  el: [-8, 72] as [number, number],
  az: [-180, 180] as [number, number],
};

// ─── 真实陆地掩码（world-atlas/land-110m · 2048×1024） ───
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

/** 全球陆地掩码 0–1（双线性采样） */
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

export function inAsiaLand(lon: number, lat: number): boolean {
  if (lon < ASIA_LON0 || lon > ASIA_LON1 || lat < ASIA_LAT0 || lat > ASIA_LAT1) return false;
  return worldLandMask(lon, lat) > 0.12;
}

/** 示意亚洲 DEM：中部高、四周低 */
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

export function addSandboxLights(scene: THREE.Scene, opts?: { sun?: number }): THREE.DirectionalLight {
  const hemi = new THREE.HemisphereLight(0xe4edf4, 0xc5b59a, 0.52);
  hemi.name = 'hemi';
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0dc, opts?.sun ?? 1.12);
  sun.position.set(-9, 15, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 14;
  sun.shadow.camera.bottom = -14;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 45;
  sun.name = 'sun';
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xaec0d8, 0.32);
  fill.position.set(11, 5, -7);
  scene.add(fill);
  return sun;
}

export function applySandboxTheme(
  scene: THREE.Scene,
  dark: boolean,
  lights: { sun: THREE.DirectionalLight },
): void {
  const hemi = scene.getObjectByName('hemi') as THREE.HemisphereLight | undefined;
  if (dark) {
    lights.sun.intensity = 0.82;
    if (hemi) {
      hemi.intensity = 0.34;
      hemi.color.set('#8fa0b0');
      hemi.groundColor.set('#2a3038');
    }
  } else {
    lights.sun.intensity = 1.12;
    if (hemi) {
      hemi.intensity = 0.52;
      hemi.color.set('#e4edf4');
      hemi.groundColor.set('#c5b59a');
    }
  }
}

export function createBasePlate(y = -0.12): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(ASIA_W + 1.4, 0.16, ASIA_D + 1.4),
    new THREE.MeshStandardMaterial({ color: '#3e6d84', roughness: 0.9 }),
  );
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}

export function createOceanPlane(y = -0.04): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(ASIA_W + 0.5, ASIA_D + 0.5),
    new THREE.MeshStandardMaterial({
      color: '#6499b0',
      roughness: 0.35,
      metalness: 0.12,
      transparent: true,
      opacity: 0.86,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}

export interface AsiaTerrainBundle {
  mesh: THREE.Mesh;
  sampleY: (lon: number, lat: number) => number;
  dispose: () => void;
}

export function createAsiaTerrain(seg = 72, tint = '#c8d4b0'): AsiaTerrainBundle {
  const geo = new THREE.PlaneGeometry(ASIA_W, ASIA_D, seg, seg);
  // 先把平面放平（法线朝 +Y），再写高程；否则高程会被后面的 rotateX 甩到 -Z，地形竖成墙
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const heights = new Float32Array(pos.count);
  const col = new THREE.Color();
  const low = new THREE.Color(tint === '#c8d4b0' ? '#8eb86e' : tint);
  const mid = new THREE.Color('#c8aa70');
  const high = new THREE.Color('#9e8468');
  const snow = new THREE.Color('#efeae0');

  for (let i = 0; i < pos.count; i += 1) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const u = px / ASIA_W + 0.5;
    const v = -pz / ASIA_D + 0.5;
    const lon = ASIA_LON0 + u * (ASIA_LON1 - ASIA_LON0);
    const lat = ASIA_LAT0 + v * (ASIA_LAT1 - ASIA_LAT0);
    const h = asiaElevM(lon, lat);
    heights[i] = h;
    pos.setXYZ(i, px, elevToY(h), pz);
    if (h < 0) {
      col.set('#4a7a98');
    } else {
      col.copy(low).lerp(mid, smoothstep(200, 1800, h)).lerp(high, smoothstep(1800, 3800, h)).lerp(snow, smoothstep(4000, 5400, h));
    }
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  relaxCliffs(geo, seg + 1, 0.38, 6);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;

  const sampleY = (lon: number, lat: number): number => elevToY(asiaElevM(lon, lat));

  return {
    mesh,
    sampleY,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

export function defaultAsiaPose(view: string, lift = 1): World3DPose {
  const sampleLift = (_lat: number, y: number): number => y + elevToY(800) * 0.15 * lift;
  const at = (lon: number, lat: number, y = 0): THREE.Vector3 =>
    new THREE.Vector3(lonToX(lon), sampleLift(lat, y), latToZ(lat));
  switch (view) {
    case 'eastAsia':
      return { target: at(118, 35, 0.4), az: 18, el: 38, dist: 18 };
    case 'southAsia':
      return { target: at(80, 22, 0.35), az: -12, el: 40, dist: 16 };
    case 'westAsia':
      return { target: at(55, 32, 0.3), az: -28, el: 36, dist: 17 };
    case 'slice':
      return { target: at(95, 30, 0.5), az: 16, el: 36, dist: 23 };
    case 'monsoon':
      return { target: at(105, 25, 0.45), az: 200, el: 34, dist: 20 };
    default:
      return { target: at(95, 28, 0.35), az: 8, el: 48, dist: 26 };
  }
}

/** 人口/GDP 示意柱高度因子 */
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

// ─── 马六甲 / 东南亚（对齐 sea-CqdIyIsp.js 坐标系） ───
export const SEA_EXT = [89, -11.6, 141, 29] as const;
export const SEA_ORIGIN_LON = 115;
export const SEA_ORIGIN_LAT = 9;
const SEA_TE = 40;
const SEA_KX = (111.32 * Math.cos((SEA_ORIGIN_LAT * Math.PI) / 180)) / SEA_TE;
const SEA_KZ = 110.6 / SEA_TE;

export const seaToX = (lon: number): number => (lon - SEA_ORIGIN_LON) * SEA_KX;
export const seaToZ = (lat: number): number => -(lat - SEA_ORIGIN_LAT) * SEA_KZ;
export const seaLon = (x: number): number => SEA_ORIGIN_LON + x / SEA_KX;
export const seaLat = (z: number): number => SEA_ORIGIN_LAT - z / SEA_KZ;

export const MALACCA_CAM = {
  fov: 30,
  near: 0.5,
  far: 2400,
  dist: [10, 460] as [number, number],
  el: [-6, 88] as [number, number],
  az: [-180, 180] as [number, number],
};

export const H_EXAG_15 = 15;
export const H_EXAG_32 = 32;

export const heightWorld = (m: number, exag: number): number => (m > 0 ? (m / (SEA_TE * 1000)) * exag : (m / (SEA_TE * 1000)) * H_EXAG_15);

export interface SeaCountry {
  code: string;
  name: string;
  cap: string;
  label: [number, number];
  capAt: [number, number];
  area: number;
  dist: number;
}

export const SEA_COUNTRIES: readonly SeaCountry[] = [
  { code: 'IDN', name: '印度尼西亚', cap: '雅加达', label: [118, -2], capAt: [106.8, -6.2], area: 190, dist: 210 },
  { code: 'MYS', name: '马来西亚', cap: '吉隆坡', label: [108, 4], capAt: [101.7, 3.1], area: 33, dist: 110 },
  { code: 'SGP', name: '新加坡', cap: '新加坡', label: [103.9, 1.3], capAt: [103.8, 1.3], area: 0.07, dist: 55 },
  { code: 'THA', name: '泰国', cap: '曼谷', label: [101, 14], capAt: [100.5, 13.8], area: 51, dist: 110 },
  { code: 'VNM', name: '越南', cap: '河内', label: [106, 18], capAt: [105.8, 21], area: 33, dist: 110 },
  { code: 'PHL', name: '菲律宾', cap: '马尼拉', label: [122, 12], capAt: [121, 14.6], area: 30, dist: 110 },
  { code: 'MMR', name: '缅甸', cap: '内比都', label: [96, 20], capAt: [96.1, 19.8], area: 68, dist: 110 },
  { code: 'LAO', name: '老挝', cap: '万象', label: [104, 18], capAt: [102.6, 18], area: 24, dist: 110 },
  { code: 'KHM', name: '柬埔寨', cap: '金边', label: [105, 12], capAt: [104.9, 11.5], area: 18, dist: 110 },
  { code: 'BRN', name: '文莱', cap: '斯里巴加湾', label: [114.5, 4.5], capAt: [114.9, 4.9], area: 0.6, dist: 55 },
  { code: 'TLS', name: '东帝汶', cap: '帝力', label: [125.5, -8.5], capAt: [125.6, -8.6], area: 1.5, dist: 55 },
];

export function seaElevM(lon: number, lat: number): number {
  if (lon < SEA_EXT[0] || lon > SEA_EXT[2] || lat < SEA_EXT[1] || lat > SEA_EXT[3]) return -1;
  const land = worldLandMask(lon, lat);
  if (land < 0.08) {
    return -40 - 60 * valueNoise(lon * 0.12, lat * 0.12);
  }
  let h = 80 + land * 120;
  const thai = Math.exp(-(((lon - 100) / 4) ** 2 + ((lat - 16) / 5) ** 2)) * 2200;
  h = Math.max(h, thai);
  const annam = Math.exp(-(((lon - 105) / 3) ** 2 + ((lat - 14) / 4) ** 2)) * 1800;
  h = Math.max(h, annam);
  const borneo = Math.exp(-(((lon - 116) / 5) ** 2 + ((lat - 2) / 4) ** 2)) * 2000;
  h = Math.max(h, borneo);
  const png = Math.exp(-(((lon - 135) / 4) ** 2 + ((lat - -6) / 3) ** 2)) * 2400;
  h = Math.max(h, png);
  h += (fbm(lon * 0.45, lat * 0.4) - 0.45) * 400;
  return h > 20 ? h : -20;
}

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
  // 东帝汶 2022 年获准加入（2002 只是恢复独立），不能写 2002
  if (y >= 2022) out.add('TLS');
  return out;
}

export const MONTH_ZH = ['', '1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'] as const;

export function monsoonWindColor(month: number): string {
  return month >= 4 && month <= 9 ? '#c8551f' : '#2f6fad';
}