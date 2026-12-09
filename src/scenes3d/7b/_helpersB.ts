/**
 * Wave 2-B 私有辅助（仅供 japan / india / russia / mideast / westeurope）。
 * 区域沙盘投影 + 程序化 DEM + 贴地管线。
 */
import * as THREE from 'three';
import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { World3DPose } from '@/contracts/scene3d';
import { buildGenericHeightfield, fbm, relaxCliffs, valueNoise } from '@/components/three/terrainUtils';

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

export type RegionalBounds = {
  lon0: number;
  lon1: number;
  lat0: number;
  lat1: number;
  worldW: number;
  worldD: number;
  hScale: number;
};

/**
 * 区域沙盘宽高比一律按中心纬度 cos(latMid) 校正：
 * worldW / worldD = Δlon·cos(latMid) / Δlat，
 * 否则高纬度的东西向会被拉宽（西欧 +67%、印度 +31%、日本 +14%）或低纬度被压窄。
 * 校正时保留较大的那一条边，避免沙盘超出视口。
 */
const aspectOf = (lon0: number, lon1: number, lat0: number, lat1: number): number =>
  ((lon1 - lon0) * Math.cos(((lat0 + lat1) / 2) * (Math.PI / 180))) / (lat1 - lat0);
const fitDepth = (w: number, ratio: number): number => Number((w / ratio).toFixed(2));
const fitWidth = (d: number, ratio: number): number => Number((d * ratio).toFixed(2));

export const JAPAN_REG: RegionalBounds = {
  lon0: 125,
  lon1: 148,
  lat0: 30,
  lat1: 46,
  worldW: 18,
  worldD: fitDepth(18, aspectOf(125, 148, 30, 46)),
  hScale: 0.00135,
};
export const INDIA_REG: RegionalBounds = {
  lon0: 68,
  lon1: 92,
  lat0: 6,
  lat1: 38,
  worldW: fitWidth(22, aspectOf(68, 92, 6, 38)),
  worldD: 22,
  hScale: 0.0011,
};
export const RUSSIA_REG: RegionalBounds = {
  lon0: 28,
  lon1: 142,
  lat0: 50,
  lat1: 74,
  worldW: 26,
  worldD: fitDepth(26, aspectOf(28, 142, 50, 74)),
  hScale: 0.0026,
};
export const MIDEAST_REG: RegionalBounds = {
  lon0: 24,
  lon1: 58,
  lat0: 12,
  lat1: 42,
  worldW: 22,
  worldD: fitDepth(22, aspectOf(24, 58, 12, 42)),
  hScale: 0.00105,
};
export const WEUROPE_REG: RegionalBounds = {
  lon0: -12,
  lon1: 28,
  lat0: 36,
  lat1: 72,
  worldW: fitWidth(22, aspectOf(-12, 28, 36, 72)),
  worldD: 22,
  hScale: 0.0011,
};

export function lonLatToXZ(reg: RegionalBounds, lon: number, lat: number): { x: number; z: number } {
  const u = (lon - reg.lon0) / (reg.lon1 - reg.lon0);
  const v = (lat - reg.lat0) / (reg.lat1 - reg.lat0);
  return { x: (u - 0.5) * reg.worldW, z: (0.5 - v) * reg.worldD };
}

export function xzToLonLat(reg: RegionalBounds, x: number, z: number): { lon: number; lat: number } {
  const u = x / reg.worldW + 0.5;
  const v = 0.5 - z / reg.worldD;
  return {
    lon: reg.lon0 + u * (reg.lon1 - reg.lon0),
    lat: reg.lat0 + v * (reg.lat1 - reg.lat0),
  };
}

// ───────────────────────── 真实陆地掩码（world-atlas/land-110m） ─────────────────────────
/**
 * 把项目已内置的 world-atlas/land-110m 栅格化成一张全球等距圆柱陆地掩码（模块级只建一次），
 * 供俄罗斯 / 中东 / 西欧沙盘使用：以前用矩形盒子拼陆地，把北海 / 英吉利海峡 / 波罗的海 /
 * 地中海 / 波斯湾 / 北冰洋都填成了陆地。
 */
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

/** 全球陆地掩码 0–1（双线性采样，海岸线平滑过渡） */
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

export function heightToY(reg: RegionalBounds, hMeters: number): number {
  return Math.max(hMeters, -400) * reg.hScale;
}

export function japanLandMask(lon: number, lat: number): number {
  const real = worldLandMask(lon, lat);
  if (real < 0.02) return 0;
  return clamp(real * (0.8 + 0.2 * valueNoise(lon * 0.2, lat * 0.2)), 0, 1);
}

export function japanElevM(lon: number, lat: number): number {
  const land = japanLandMask(lon, lat);
  if (land < 0.08) {
    const east = lon > 142 ? 1 : 0;
    return -east * 6800 - 120 - 80 * fbm(lon * 0.2, lat * 0.2);
  }
  let h = 80 + land * 420;
  h += 2600 * Math.exp(-(((lon - 138.7) / 0.28) ** 2 + ((lat - 35.36) / 0.32) ** 2));
  h += 900 * Math.exp(-(((lon - 140.8) / 0.5) ** 2 + ((lat - 38.2) / 0.6) ** 2));
  h += 700 * Math.exp(-(((lon - 130.8) / 0.45) ** 2 + ((lat - 33.2) / 0.5) ** 2));
  h += (fbm(lon * 0.45, lat * 0.45) - 0.45) * 380;
  return clamp(h, -8000, 3800);
}

export function indiaLandMask(lon: number, lat: number): number {
  const real = worldLandMask(lon, lat);
  if (real < 0.02) return 0;
  return clamp(real * (0.78 + 0.22 * valueNoise(lon * 0.15, lat * 0.15)), 0, 1);
}

export function indiaElevM(lon: number, lat: number): number {
  const land = indiaLandMask(lon, lat);
  if (land < 0.05) return -60 - 40 * fbm(lon * 0.15, lat * 0.15);
  let h = 40;
  // 喜马拉雅弧：lon 74–95、lat 27–35（南坡陡升）。
  // 旧写法 smoothstep(28, 24, lat) 参序写反 → 南印度 9000 m、喜马拉雅只剩 94 m。
  const himalaya = smoothstep(72, 76, lon) * smoothstep(96, 90, lon) * smoothstep(26, 30, lat) * smoothstep(38, 35, lat);
  h += himalaya * 5600;
  // 青藏高原南缘
  h += smoothstep(31, 34, lat) * smoothstep(76, 82, lon) * 1800;
  // 德干高原（半岛中南部）
  const deccan = smoothstep(72, 75, lon) * smoothstep(82, 79, lon) * smoothstep(22, 18, lat) * smoothstep(10, 13, lat);
  h += deccan * 900;
  // 恒河平原：把山地压平
  const gangetic = smoothstep(76, 80, lon) * smoothstep(90, 86, lon) * smoothstep(22, 25, lat) * smoothstep(31, 28, lat);
  h = lerp(h, 120 + 60 * valueNoise(lon * 0.3, lat * 0.3), gangetic * 0.75);
  h += (fbm(lon * 0.35, lat * 0.35) - 0.45) * 320;
  return lerp(-40, h, land);
}

export function russiaLandMask(lon: number, lat: number): number {
  // 真实陆地掩码：恢复北冰洋 / 喀拉海 / 巴伦支海海面（旧实现把 50°N 以北全当陆地）
  const real = worldLandMask(lon, lat);
  if (real < 0.02) return 0;
  return clamp(real * (0.85 + 0.15 * valueNoise(lon * 0.08, lat * 0.08)), 0, 1);
}

export function russiaElevM(lon: number, lat: number): number {
  const land = russiaLandMask(lon, lat);
  if (land < 0.05) return -40;
  const west = smoothstep(28, 48, lon);
  let h = 180 + west * 120;
  h += smoothstep(48, 75, lon) * 800;
  h += smoothstep(90, 120, lon) * 1400;
  h += smoothstep(80, 115, lon) * smoothstep(62, 68, lat) * 900;
  h -= smoothstep(80, 100, lon) * smoothstep(58, 62, lat) * 300;
  const urals = Math.exp(-(((lon - 60) / 2.5) ** 2 + ((lat - 58) / 6) ** 2)) * 1100;
  h += urals;
  h += (fbm(lon * 0.12, lat * 0.12) - 0.45) * 450;
  return lerp(-30, h, land);
}

export function mideastLandMask(lon: number, lat: number): number {
  // 真实陆地掩码：补回阿拉伯半岛、清除波斯湾 / 红海 / 地中海海面
  const real = worldLandMask(lon, lat);
  if (real < 0.02) return 0;
  return clamp(real * (0.78 + 0.22 * valueNoise(lon * 0.15, lat * 0.15)), 0, 1);
}

export function mideastElevM(lon: number, lat: number): number {
  const land = mideastLandMask(lon, lat);
  if (land < 0.1) return -80;
  let h = 200 + (1 - land) * 80;
  // 双向封口：避免单边 smoothstep 在阿拉伯半岛南端叠出假高山、托罗斯山归零
  const zagros =
    smoothstep(45, 47, lon) *
    smoothstep(58, 56, lon) *
    smoothstep(27, 29, lat) *
    smoothstep(38, 36, lat) *
    2800;
  const taurus =
    smoothstep(27, 29, lon) *
    smoothstep(44, 42, lon) *
    smoothstep(36, 37, lat) *
    smoothstep(41, 40, lat) *
    2100;
  const levant =
    smoothstep(35, 36, lon) *
    smoothstep(44, 43, lon) *
    smoothstep(14, 16, lat) *
    smoothstep(33, 31, lat) *
    1300;
  h += zagros + taurus + levant;
  const arabianPlateau =
    smoothstep(40, 43, lon) *
    smoothstep(57, 54, lon) *
    smoothstep(18, 20, lat) *
    smoothstep(32, 30, lat);
  h += arabianPlateau * (500 + 350 * valueNoise(lon * 0.18, lat * 0.18));
  const mesopotamia =
    smoothstep(43, 44, lon) *
    smoothstep(49, 48, lon) *
    smoothstep(29.5, 30.5, lat) *
    smoothstep(35, 34, lat);
  h = lerp(h, 80 + 70 * valueNoise(lon * 0.35, lat * 0.35), mesopotamia * 0.85);
  h += (fbm(lon * 0.25, lat * 0.25) - 0.45) * 380;
  return lerp(-60, h, land);
}

export function westEuropeLandMask(lon: number, lat: number): number {
  // 真实陆地掩码：恢复北海 / 英吉利海峡 / 波罗的海 / 地中海海面
  const real = worldLandMask(lon, lat);
  if (real < 0.02) return 0;
  return clamp(real * (0.8 + 0.2 * valueNoise(lon * 0.15, lat * 0.15)), 0, 1);
}

export function westEuropeElevM(lon: number, lat: number): number {
  const land = westEuropeLandMask(lon, lat);
  if (land < 0.08) return -50;
  let h = 120;
  const alps = Math.exp(-(((lon - 9) / 3.4) ** 2 + ((lat - 46) / 2.6) ** 2)) * 2400;
  // 斯堪的纳维亚山脉：lon 5–20、lat 60–70（旧写法参序错位，山落在丹麦 / 德国）
  const scandi = smoothstep(4, 7, lon) * smoothstep(22, 18, lon) * smoothstep(57, 61, lat) * smoothstep(72, 68, lat) * 1800;
  const pyrenees = Math.exp(-(((lon - (-1)) / 2) ** 2 + ((lat - 42.5) / 1.5) ** 2)) * 3200;
  const plain = smoothstep(-2, 12, lon) * smoothstep(55, 48, lat) * smoothstep(42, 50, lat);
  h += alps + scandi + pyrenees;
  h = lerp(h, 80 + 40 * valueNoise(lon * 0.25, lat * 0.25), plain * 0.7);
  h += (fbm(lon * 0.3, lat * 0.3) - 0.45) * 350;
  return lerp(-40, h, land);
}

export type RegionalTerrain = {
  root: THREE.Group;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  /** 沙盘底托盘：剖面模式下会遮挡切口，需要隐藏 */
  tray: THREE.Mesh;
  sampleY: (lon: number, lat: number) => number;
  dispose: () => void;
};

export function buildRegionalTerrain(
  reg: RegionalBounds,
  heightAt: (lon: number, lat: number) => number,
  landAt: (lon: number, lat: number) => number,
  tint: 'coastal' | 'dry' | 'polar' | 'lush' = 'coastal',
): RegionalTerrain {
  const seg = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 72 : 110;
  const { geometry } = buildGenericHeightfield({
    segU: seg,
    segV: Math.round(seg * (reg.worldD / reg.worldW)),
    heightAt: (u, v) => {
      const lon = reg.lon0 + u * (reg.lon1 - reg.lon0);
      const lat = reg.lat0 + v * (reg.lat1 - reg.lat0);
      return heightAt(lon, lat);
    },
    toWorld: (u, v) => {
      const lon = reg.lon0 + u * (reg.lon1 - reg.lon0);
      const lat = reg.lat0 + v * (reg.lat1 - reg.lat0);
      const { x, z } = lonLatToXZ(reg, lon, lat);
      return [x, z];
    },
    scale: reg.hScale,
  });

  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const aH = geometry.getAttribute('aH') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cLow = new THREE.Color();
  const cMid = new THREE.Color();
  const cHigh = new THREE.Color();
  const cSea = new THREE.Color('#5a8aa8');
  if (tint === 'dry') {
    cLow.set('#c4a878');
    cMid.set('#a89060');
    cHigh.set('#8a7858');
  } else if (tint === 'polar') {
    cLow.set('#3f7a45');
    cMid.set('#6d8a48');
    cHigh.set('#8a6840');
  } else if (tint === 'lush') {
    cLow.set('#8aba62');
    cMid.set('#6a9a48');
    cHigh.set('#9aaa78');
  } else {
    cLow.set('#b8c878');
    cMid.set('#6a9858');
    cHigh.set('#9a8a70');
  }

  for (let i = 0; i < pos.count; i += 1) {
    const h = aH.getX(i);
    pos.setY(i, heightToY(reg, h));
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const { lon, lat } = xzToLonLat(reg, x, z);
    const land = landAt(lon, lat);
    if (land < 0.35 || h < -20) {
      colors[i * 3] = cSea.r;
      colors[i * 3 + 1] = cSea.g;
      colors[i * 3 + 2] = cSea.b;
    } else {
      const t = smoothstep(400, 4500, h);
      const col = cLow.clone().lerp(cMid, smoothstep(80, 1200, h)).lerp(cHigh, t);
      const shade = 0.86 + 0.14 * land;
      colors[i * 3] = col.r * shade;
      colors[i * 3 + 1] = col.g * shade;
      colors[i * 3 + 2] = col.b * shade;
    }
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  relaxCliffs(geometry, seg + 1, 0.36, 6);
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;

  const tray = new THREE.Mesh(
    new THREE.BoxGeometry(reg.worldW + 1, 0.16, reg.worldD + 1),
    new THREE.MeshStandardMaterial({ color: '#4a6878', roughness: 0.95 }),
  );
  tray.position.y = heightToY(reg, -200) - 0.1;
  tray.receiveShadow = true;

  const root = new THREE.Group();
  root.add(tray, mesh);

  const sampleY = (lon: number, lat: number): number => heightToY(reg, heightAt(lon, lat));

  return {
    root,
    mesh,
    material,
    tray,
    sampleY,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      tray.geometry.dispose();
      (tray.material as THREE.Material).dispose();
    },
  };
}

export function buildRegionalTube(
  reg: RegionalBounds,
  path: ReadonlyArray<readonly [number, number]>,
  sampleY: (lon: number, lat: number) => number,
  style: {
    color: string;
    radius: number;
    opacity?: number;
    emissive?: string;
    emissiveIntensity?: number;
  },
  yLift = 0.05,
): THREE.Mesh {
  const pts: THREE.Vector3[] = [];
  for (const [lon, lat] of path) {
    const { x, z } = lonLatToXZ(reg, lon, lat);
    pts.push(new THREE.Vector3(x, sampleY(lon, lat) + yLift, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts.length >= 2 ? pts : [new THREE.Vector3(), new THREE.Vector3(0.1, 0, 0)]);
  const geometry = new THREE.TubeGeometry(curve, Math.max(32, pts.length * 8), style.radius, 6, false);
  const material = new THREE.MeshStandardMaterial({
    color: style.color,
    roughness: 0.4,
    metalness: 0.15,
    transparent: (style.opacity ?? 1) < 1,
    opacity: style.opacity ?? 1,
    emissive: new THREE.Color(style.emissive ?? '#000000'),
    emissiveIntensity: style.emissiveIntensity ?? 0,
  });
  return new THREE.Mesh(geometry, material);
}

export function buildRegionalArc(
  reg: RegionalBounds,
  from: readonly [number, number],
  to: readonly [number, number],
  sampleY: (lon: number, lat: number) => number,
  color: string,
  arcH = 2.2,
): THREE.Mesh {
  const a = lonLatToXZ(reg, from[0], from[1]);
  const b = lonLatToXZ(reg, to[0], to[1]);
  const ya = sampleY(from[0], from[1]) + 0.1;
  const yb = sampleY(to[0], to[1]) + 0.1;
  const mid = new THREE.Vector3((a.x + b.x) * 0.5, Math.max(ya, yb) + arcH, (a.z + b.z) * 0.5);
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(a.x, ya, a.z),
    mid,
    new THREE.Vector3(b.x, yb, b.z),
  );
  const geometry = new THREE.TubeGeometry(curve, 40, 0.03, 5, false);
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.75,
    transparent: true,
    opacity: 0.9,
    roughness: 0.35,
  });
  return new THREE.Mesh(geometry, material);
}

export function addRegionalLights(scene: THREE.Scene, keyColor = '#fff2df'): {
  key: THREE.DirectionalLight;
  applyTheme: (dark: boolean) => void;
} {
  const hemi = new THREE.HemisphereLight('#e8f0f6', '#8a7a68', 0.52);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(keyColor, 1.1);
  key.position.set(-6, 14, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 45;
  key.shadow.camera.left = -14;
  key.shadow.camera.right = 14;
  key.shadow.camera.top = 12;
  key.shadow.camera.bottom = -12;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#b8c8e0', 0.32);
  fill.position.set(10, 5, -6);
  scene.add(fill);
  const applyTheme = (dark: boolean): void => {
    hemi.intensity = dark ? 0.28 : 0.52;
    key.intensity = dark ? 0.72 : 1.1;
    fill.intensity = dark ? 0.2 : 0.32;
  };
  applyTheme(isDarkTheme());
  return { key, applyTheme };
}

export const REGION_CAM = {
  fov: 36,
  near: 0.2,
  far: 100,
  dist: [8, 46] as const,
  el: [12, 80] as const,
  az: [-180, 180] as const,
  pan: 10,
  panMode: 'ground' as const,
};

export function poseAtRegion(
  reg: RegionalBounds,
  lon: number,
  lat: number,
  sampleY: (lon: number, lat: number) => number,
  opts?: { az?: number; el?: number; dist?: number; yLift?: number },
): World3DPose {
  const { x, z } = lonLatToXZ(reg, lon, lat);
  return {
    target: new THREE.Vector3(x, sampleY(lon, lat) + (opts?.yLift ?? 0.25), z),
    az: opts?.az ?? -32,
    el: opts?.el ?? 46,
    dist: opts?.dist ?? 22,
  };
}

const _tagAtScr = new THREE.Vector3();

export function tagAt(
  helper: {
    scr: (p: THREE.Vector3) => { x: number; y: number; z: number } | null;
    tag: (id: string, text: string, x: number, y: number, opts?: Record<string, unknown>) => number | null;
  },
  reg: RegionalBounds,
  id: string,
  text: string,
  lon: number,
  lat: number,
  sampleY: (lon: number, lat: number) => number,
  opts?: Record<string, unknown>,
  yLift = 0.22,
): void {
  const { x, z } = lonLatToXZ(reg, lon, lat);
  const p = helper.scr(_tagAtScr.set(x, sampleY(lon, lat) + yLift, z));
  if (p) helper.tag(id, text, p.x, p.y, opts);
}

export function disposeMeshes(...roots: THREE.Object3D[]): void {
  for (const root of roots) {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const mats = mesh.material;
      if (!mats) return;
      for (const m of Array.isArray(mats) ? mats : [mats]) m.dispose();
    });
  }
}

export function latClipConstant(reg: RegionalBounds, lat: number): number {
  const { z } = lonLatToXZ(reg, (reg.lon0 + reg.lon1) * 0.5, lat);
  return z;
}

export function lonClipConstant(reg: RegionalBounds, lon: number): number {
  const { x } = lonLatToXZ(reg, lon, (reg.lat0 + reg.lat1) * 0.5);
  return x;
}