/**
 * Wave 2-B 私有辅助（仅供 japan / india / russia / mideast / westeurope）。
 * 区域沙盘投影 + 程序化 DEM + 贴地管线。
 */
import * as THREE from 'three';
import type { World3DPose } from '@/contracts/scene3d';
import { buildGenericHeightfield, fbm, valueNoise } from '@/components/three/terrainUtils';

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

export const JAPAN_REG: RegionalBounds = {
  lon0: 125,
  lon1: 148,
  lat0: 30,
  lat1: 46,
  worldW: 18,
  worldD: 14,
  hScale: 0.00135,
};
export const INDIA_REG: RegionalBounds = {
  lon0: 68,
  lon1: 92,
  lat0: 6,
  lat1: 38,
  worldW: 20,
  worldD: 22,
  hScale: 0.0011,
};
export const RUSSIA_REG: RegionalBounds = {
  lon0: 28,
  lon1: 142,
  lat0: 50,
  lat1: 74,
  worldW: 26,
  worldD: 16,
  hScale: 0.00095,
};
export const MIDEAST_REG: RegionalBounds = {
  lon0: 24,
  lon1: 58,
  lat0: 12,
  lat1: 42,
  worldW: 22,
  worldD: 20,
  hScale: 0.00105,
};
export const WEUROPE_REG: RegionalBounds = {
  lon0: -12,
  lon1: 28,
  lat0: 36,
  lat1: 72,
  worldW: 24,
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

export function heightToY(reg: RegionalBounds, hMeters: number): number {
  return Math.max(hMeters, -400) * reg.hScale;
}

export function japanLandMask(lon: number, lat: number): number {
  let m = 0;
  const islands: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [140, 41, 145.5, 45.8, 1],
    [129, 33, 142, 41.5, 1.1],
    [131.5, 33, 135, 35.2, 0.7],
    [130, 31.5, 134.5, 34, 0.85],
  ];
  for (const [l0, la0, l1, la1, w] of islands) {
    if (lon >= l0 && lon <= l1 && lat >= la0 && lat <= la1) m = Math.max(m, w);
  }
  m += 0.35 * Math.exp(-(((lon - 138.7) / 0.35) ** 2 + ((lat - 35.4) / 0.45) ** 2));
  return clamp(m, 0, 1);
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
  if (lon < 72 || lon > 90 || lat < 8 || lat > 36) {
    if (lon > 92 && lon < 96 && lat > 20 && lat < 26) return 0.9;
    return 0;
  }
  let m = 1;
  if (lat > 8 && lat < 12 && lon > 76) m *= smoothstep(12, 8, lat);
  if (lon < 74) m *= smoothstep(72, 75, lon);
  return clamp(m, 0, 1);
}

export function indiaElevM(lon: number, lat: number): number {
  const land = indiaLandMask(lon, lat);
  if (land < 0.05) return -60 - 40 * fbm(lon * 0.15, lat * 0.15);
  let h = 40;
  const himalaya = smoothstep(88, 78, lon) * smoothstep(28, 24, lat);
  h += himalaya * 6500;
  h += smoothstep(84, 82, lon) * smoothstep(30, 26, lat) * 2200;
  const deccan = smoothstep(74, 80, lon) * smoothstep(18, 12, lat) * smoothstep(22, 16, lat);
  h += deccan * 900;
  const gangetic = smoothstep(80, 88, lon) * smoothstep(30, 24, lat) * (1 - deccan * 0.5);
  h = lerp(h, 120 + 60 * valueNoise(lon * 0.3, lat * 0.3), gangetic * 0.75);
  h += (fbm(lon * 0.35, lat * 0.35) - 0.45) * 320;
  return lerp(-40, h, land);
}

export function russiaLandMask(lon: number, lat: number): number {
  if (lat < regCoastLat(lon)) return 0;
  if (lon > 135 && lat < 62) return smoothstep(135, 142, lon) * 0.5;
  return clamp(0.85 + 0.15 * valueNoise(lon * 0.08, lat * 0.08), 0, 1);
}

function regCoastLat(lon: number): number {
  if (lon < 40) return 51.5;
  if (lon < 60) return 52;
  if (lon < 90) return 53;
  if (lon < 120) return 55;
  return 58;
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
  let m = 0.15;
  if (lon > 34 && lon < 56 && lat > 24 && lat < 40) m = 0.85;
  if (lon > 42 && lon < 50 && lat > 30 && lat < 38) m = 1;
  if (lon > 46 && lon < 52 && lat > 24 && lat < 30) m = 0.9;
  if (lon > 28 && lon < 36 && lat > 29 && lat < 35) m = 0.75;
  if (lon > 50 && lon < 58 && lat > 24 && lat < 32) m = 0.8;
  if (lat < 20 && lon > 52) m *= 0.4;
  return clamp(m, 0, 1);
}

export function mideastElevM(lon: number, lat: number): number {
  const land = mideastLandMask(lon, lat);
  if (land < 0.1) return -80;
  let h = 200 + (1 - land) * 80;
  const zagros = smoothstep(48, 52, lon) * smoothstep(36, 28, lat) * 2800;
  const taurus = smoothstep(36, 40, lon) * smoothstep(38, 34, lat) * 2200;
  const levant = smoothstep(34, 36, lon) * smoothstep(32, 30, lat) * 1200;
  h += zagros + taurus + levant;
  const arabian = smoothstep(42, 58, lon) * smoothstep(32, 18, lat) * 800;
  h += arabian * valueNoise(lon * 0.2, lat * 0.2);
  h += (fbm(lon * 0.25, lat * 0.25) - 0.45) * 380;
  return lerp(-60, h, land);
}

export function westEuropeLandMask(lon: number, lat: number): number {
  let m = 0;
  if (lon > -6 && lon < 25 && lat > 36 && lat < 71) m = 0.9;
  if (lon > 5 && lon < 16 && lat > 47 && lat < 55) m = 1;
  if (lon > -10 && lon < 0 && lat > 42 && lat < 50) m = 0.85;
  if (lon > 8 && lon < 12 && lat > 45 && lat < 48) m = Math.max(m, 0.95);
  if (lat > 60 && lon < 5) m *= smoothstep(72, 65, lat);
  return clamp(m, 0, 1);
}

export function westEuropeElevM(lon: number, lat: number): number {
  const land = westEuropeLandMask(lon, lat);
  if (land < 0.08) return -50;
  let h = 120;
  const alps = Math.exp(-(((lon - 9) / 3) ** 2 + ((lat - 46) / 2.2) ** 2)) * 4200;
  const scandi = smoothstep(5, 25, lon) * smoothstep(65, 58, lat) * 1800;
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
    cLow.set('#b8c8d0');
    cMid.set('#98a8b0');
    cHigh.set('#e8eef2');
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
  const p = helper.scr(new THREE.Vector3(x, sampleY(lon, lat) + yLift, z));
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