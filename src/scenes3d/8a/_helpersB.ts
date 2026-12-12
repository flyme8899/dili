/**
 * Batch B 私有辅助（仅供 isotherm / monsoon / rivers / resources / landuse 使用）。
 * 严禁改名为通用共享文件，避免与并行 Batch A/C 冲突。
 */
import * as THREE from 'three';
import { worldLandMask } from '@/components/three/globeUtils';
import { buildGenericHeightfield, fbm, valueNoise } from '@/components/three/terrainUtils';
import type { World3DPose } from '@/contracts/scene3d';

// ───────────────────────── 基础工具 ─────────────────────────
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

// ───────────────────────── 中国沙盘投影 ─────────────────────────
/** 沙盘覆盖范围（含近海与周边，便于季风/海域） */
export const LON0 = 70;
export const LON1 = 140;
export const LAT0 = 15;
export const LAT1 = 55;
const COS_LAT_35 = Math.cos((35 * Math.PI) / 180);
/** 世界单位宽度（东西） */
export const WORLD_W = 22;
/** 世界单位深度（南北）：cos(35°) 校正纵横比 */
export const WORLD_D = WORLD_W * ((LAT1 - LAT0) / ((LON1 - LON0) * COS_LAT_35));
/** 海拔米 → 世界 Y 夸张系数 */
export const HT_SCALE = 0.00115;

export const lonToX = (lon: number): number => ((lon - LON0) / (LON1 - LON0) - 0.5) * WORLD_W;
export const latToZ = (lat: number): number => -((lat - LAT0) / (LAT1 - LAT0) - 0.5) * WORLD_D;
export const xToLon = (x: number): number => ((x / WORLD_W) + 0.5) * (LON1 - LON0) + LON0;
export const zToLat = (z: number): number => ((-z / WORLD_D) + 0.5) * (LAT1 - LAT0) + LAT0;
export const elevToY = (meters: number): number => meters * HT_SCALE;

export const lonLatToWorld = (lon: number, lat: number, elevM = 0): THREE.Vector3 =>
  new THREE.Vector3(lonToX(lon), elevToY(elevM), latToZ(lat));

/** 粗略中国陆地掩膜（含台湾 / 海南 / 南海诸岛示意） */
export function inChina(lon: number, lat: number): boolean {
  if (lon < 73 || lon > 135 || lat < 18 || lat > 53.6) {
    // 海南
    if (lon > 108.5 && lon < 111.2 && lat > 18.1 && lat < 20.2) return true;
    // 台湾
    if (lon > 119.8 && lon < 122.1 && lat > 21.8 && lat < 25.4) return true;
    // 南海诸岛示意
    if (lon > 109 && lon < 118 && lat > 8 && lat < 18) {
      return valueNoise(lon * 0.4, lat * 0.5) > 0.78;
    }
    return false;
  }
  // 主体大陆轮廓：用几段边界近似
  const west = lon < 80 ? smoothstep(73, 80, lon) : 1;
  const northCut = lat > 48 ? 1 - smoothstep(48, 53.5, lat) * (lon < 120 ? 0.35 : 0.7) : 1;
  // 东北突出
  if (lon > 120 && lat > 40) {
    if (lon > 135 || lat > 53.5) return false;
    if (lon > 130 && lat < 42) return false;
  }
  // 西北收缩（塔里木以西）
  if (lon < 85 && lat > 40) {
    if (lat > 48 && lon < 87) return lon > 80;
  }
  // 西南缅甸边界收缩
  if (lon < 98 && lat < 28) {
    if (lon < 92 && lat < 26) return false;
    if (lon < 97 && lat < 22) return false;
  }
  // 东南海岸：大致 lon 随 lat 收束
  if (lon > 118 && lat < 30) {
    const coast = 122 + (30 - lat) * 0.05;
    if (lon > coast + 1.2) return false;
  }
  if (lon > 122 && lat < 38 && lat > 30) return false;
  return west * northCut > 0.15;
}

/** 示意 DEM：青藏高原 + 阶梯 + 山脉带 + 盆地凹陷 */
export function chinaElevM(lon: number, lat: number): number {
  if (!inChina(lon, lat) && !(lon > 105 && lon < 125 && lat > 18 && lat < 42)) {
    // 海域浅床
    return -80 - 40 * valueNoise(lon * 0.15, lat * 0.15);
  }
  let h = 120;
  // 第一阶梯：青藏高原
  const plateau = smoothstep(95, 85, lon) * smoothstep(27, 36, lat) * smoothstep(40, 32, lat);
  h += plateau * 4200;
  // 横断/昆仑/祁连
  h += 1800 * Math.exp(-(((lon - 98) / 8) ** 2 + ((lat - 32) / 4) ** 2));
  h += 1200 * Math.exp(-(((lon - 92) / 10) ** 2 + ((lat - 36) / 3) ** 2));
  // 第二阶梯：内蒙古高原 / 黄土高原 / 云贵
  h += 900 * smoothstep(110, 100, lon) * smoothstep(32, 42, lat) * (1 - plateau);
  h += 1100 * Math.exp(-(((lon - 105) / 6) ** 2 + ((lat - 26) / 4) ** 2));
  // 大兴安岭—太行—巫山—雪峰
  const ridge =
    Math.exp(-(((lon - 122) / 3) ** 2 + ((lat - 48) / 5) ** 2)) * 900 +
    Math.exp(-(((lon - 113) / 2.2) ** 2 + ((lat - 38) / 5) ** 2)) * 1100 +
    Math.exp(-(((lon - 110) / 2.5) ** 2 + ((lat - 30) / 4) ** 2)) * 1000 +
    Math.exp(-(((lon - 110) / 3) ** 2 + ((lat - 27) / 3) ** 2)) * 900;
  h += ridge;
  // 盆地凹陷：四川、塔里木、准噶尔
  h -= 900 * Math.exp(-(((lon - 105) / 3.5) ** 2 + ((lat - 30.5) / 2.2) ** 2));
  h -= 700 * Math.exp(-(((lon - 82) / 6) ** 2 + ((lat - 39) / 3) ** 2)) * plateau;
  h -= 500 * Math.exp(-(((lon - 86) / 5) ** 2 + ((lat - 45) / 3) ** 2));
  // 东部平原
  const eastPlain = smoothstep(105, 118, lon) * smoothstep(22, 42, lat);
  h = lerp(h, 80 + 60 * valueNoise(lon * 0.3, lat * 0.3), eastPlain * 0.72);
  // 台湾中央山脉 / 海南五指
  if (lon > 120 && lon < 122 && lat > 22 && lat > 21.8 && lat < 25.4) {
    h += 2800 * Math.exp(-(((lon - 121) / 0.4) ** 2 + ((lat - 23.5) / 1.2) ** 2));
  }
  if (lon > 109 && lon < 111 && lat > 18.5 && lat < 19.8) {
    h += 900 * Math.exp(-(((lon - 109.7) / 0.4) ** 2 + ((lat - 19) / 0.4) ** 2));
  }
  h += (fbm(lon * 0.35, lat * 0.35) - 0.45) * 280;
  return clamp(h, -120, 5800);
}

/** 1 月平均气温示意（℃）：北冷南暖，青藏更冷，大致 0°C ≈ 秦岭—淮河（与 2D chinaClimate 口径对齐） */
export function janTempC(lon: number, lat: number): number {
  const elev = Math.max(0, chinaElevM(lon, lat));
  let t = 34 - lat * 1.0;
  if (elev > 1500) t -= (elev - 1500) / 200;
  else if (elev > 800) t -= (elev - 800) / 400;
  if (lon > 105 && lat > 38) t -= (lat - 38) * 0.5;
  if (lon > 118 && lat > 42) t -= (lat - 42) * 0.6;
  if (lat < 20 && lon > 108) t += 4;
  if (lon < 100 && lat > 35) t -= 2;
  return t + (valueNoise(lon * 0.2, lat * 0.2) - 0.5) * 1.2;
}

/** 7 月平均气温示意（℃）：全国高温，青藏仍冷 */
export function julTempC(lon: number, lat: number): number {
  const elev = Math.max(0, chinaElevM(lon, lat));
  let t = 30 - Math.abs(lat - 28) * 0.12;
  t -= elev / 150;
  if (lon < 100 && lat > 30) t -= 2;
  if (lat > 45) t -= 3;
  return t + (valueNoise(lon * 0.18 + 3, lat * 0.18) - 0.5) * 0.8;
}

export function tempAt(month: number, lon: number, lat: number): number {
  const m = month <= 3 || month >= 11 ? 1 : month >= 5 && month <= 9 ? 7 : month;
  if (m === 1) return janTempC(lon, lat);
  if (m === 7) return julTempC(lon, lat);
  // 过渡月：在 1/7 间插值
  const t = smoothstep(1, 7, m);
  return lerp(janTempC(lon, lat), julTempC(lon, lat), t);
}

/** 年降水量示意（mm） */
export function annualRainMm(lon: number, lat: number): number {
  let r = 1400 - (lat - 18) * 28;
  r -= Math.max(0, 110 - lon) * 18;
  // 青藏高原雨影
  if (lon < 100 && lat > 28 && lat < 40) r *= 0.35;
  // 东南沿海增强
  if (lon > 110 && lat < 30) r += 400;
  // 西北极干
  if (lon < 105 && lat > 36) r = Math.min(r, 180);
  return clamp(r + (fbm(lon * 0.2, lat * 0.2) - 0.5) * 120, 20, 2800);
}

// ───────────────────────── 灯光 / 底座 ─────────────────────────
export function addSandboxLights(scene: THREE.Scene, opts?: { sun?: number; fill?: number }): THREE.DirectionalLight {
  const hemi = new THREE.HemisphereLight(0xe8f0f6, 0xc2b49a, 0.55);
  hemi.name = 'hemi';
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2df, opts?.sun ?? 1.15);
  sun.position.set(-8, 14, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 40;
  sun.shadow.camera.left = -14;
  sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.name = 'sun';
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xb7c9e0, opts?.fill ?? 0.35);
  fill.position.set(10, 6, -8);
  fill.name = 'fill';
  scene.add(fill);
  return sun;
}

export function applySandboxTheme(
  scene: THREE.Scene,
  dark: boolean,
  lights: { sun: THREE.DirectionalLight; hemi?: THREE.HemisphereLight },
): void {
  const hemi = lights.hemi ?? (scene.getObjectByName('hemi') as THREE.HemisphereLight | undefined);
  if (dark) {
    lights.sun.intensity = 0.85;
    lights.sun.color.set('#d7e0ea');
    if (hemi) {
      hemi.intensity = 0.35;
      hemi.color.set('#9aa8b8');
      hemi.groundColor.set('#2a3038');
    }
  } else {
    lights.sun.intensity = 1.15;
    lights.sun.color.set('#fff2df');
    if (hemi) {
      hemi.intensity = 0.55;
      hemi.color.set('#e8f0f6');
      hemi.groundColor.set('#c2b49a');
    }
  }
}

/** 木质底座平板 */
export function createBasePlate(y = -0.08): THREE.Mesh {
  const geo = new THREE.BoxGeometry(WORLD_W + 1.6, 0.18, WORLD_D + 1.6);
  const mat = new THREE.MeshStandardMaterial({
    color: '#c4a57a',
    roughness: 0.82,
    metalness: 0.05,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  mesh.name = 'basePlate';
  return mesh;
}

export function createOceanPlane(y = -0.02): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(WORLD_W + 0.4, WORLD_D + 0.4, 1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: '#6fa0b8',
    roughness: 0.35,
    metalness: 0.15,
    transparent: true,
    opacity: 0.88,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  mesh.name = 'ocean';
  return mesh;
}

// ───────────────────────── 高度场地形 ─────────────────────────
export interface ChinaTerrainBundle {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  heights: Float32Array;
  sampleY: (lon: number, lat: number) => number;
  dispose: () => void;
}

const TERRAIN_VERT = /* glsl */ `
attribute float aH;
attribute vec2 aG;
varying float vH;
varying vec2 vLonLat;
varying float vSlope;
uniform float uYScale;
uniform vec4 uBounds; // lon0 lon1 lat0 lat1
void main() {
  vH = aH;
  vLonLat = vec2(mix(uBounds.x, uBounds.y, uv.x), mix(uBounds.z, uBounds.w, uv.y));
  vSlope = length(aG) * 0.0004;
  vec3 transformed = vec3(position.x, aH * uYScale, position.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
}
`;

const TERRAIN_FRAG = /* glsl */ `
varying float vH;
varying vec2 vLonLat;
varying float vSlope;
uniform float uDark;
uniform float uSeaLevel;
uniform vec3 uTint;
float landMask(vec2 ll) {
  // 与 TS inChina 近似的软边（避免着色器里完整多边形）
  float lon = ll.x;
  float lat = ll.y;
  float m = 1.0;
  m *= smoothstep(72.0, 78.0, lon);
  m *= 1.0 - smoothstep(133.0, 136.0, lon);
  m *= smoothstep(17.5, 20.0, lat);
  m *= 1.0 - smoothstep(53.0, 55.0, lat);
  if (lon > 122.0 && lat < 38.0 && lat > 30.0) m *= 0.05;
  return clamp(m, 0.0, 1.0);
}
void main() {
  float mask = landMask(vLonLat);
  if (mask < 0.08 && vH < uSeaLevel + 40.0) discard;
  vec3 low = vec3(0.45, 0.62, 0.38);
  vec3 mid = vec3(0.72, 0.68, 0.48);
  vec3 high = vec3(0.82, 0.82, 0.78);
  vec3 snow = vec3(0.95, 0.96, 0.98);
  float t = smoothstep(0.0, 1200.0, vH);
  float t2 = smoothstep(1200.0, 3500.0, vH);
  float t3 = smoothstep(3500.0, 5000.0, vH);
  vec3 col = mix(low, mid, t);
  col = mix(col, high, t2);
  col = mix(col, snow, t3);
  col = mix(col, uTint, 0.12);
  col *= 1.0 - vSlope * 0.35;
  if (uDark > 0.5) col *= 0.72;
  float alpha = mix(0.15, 1.0, mask);
  gl_FragColor = vec4(col, alpha);
}
`;

export function createChinaTerrain(opts?: {
  seg?: number;
  tint?: THREE.ColorRepresentation;
  yScale?: number;
  heightAt?: (lon: number, lat: number) => number;
}): ChinaTerrainBundle {
  const seg = opts?.seg ?? 96;
  const yScale = opts?.yScale ?? HT_SCALE;
  const heightAt = opts?.heightAt ?? ((lon, lat) => chinaElevM(lon, lat));
  const field = buildGenericHeightfield({
    segU: seg,
    segV: Math.round(seg * (WORLD_D / WORLD_W)),
    heightAt: (u, v) => {
      const lon = lerp(LON0, LON1, u);
      const lat = lerp(LAT0, LAT1, v);
      return heightAt(lon, lat);
    },
    toWorld: (u, v) => {
      const lon = lerp(LON0, LON1, u);
      const lat = lerp(LAT0, LAT1, v);
      return [lonToX(lon), latToZ(lat)];
    },
    scale: yScale,
  });
  // bake Y into positions for raycasting / simpler materials when needed
  const pos = field.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < field.heights.length; i += 1) {
    pos.setY(i, field.heights[i] * yScale);
  }
  pos.needsUpdate = true;
  field.geometry.computeVertexNormals();

  const material = new THREE.ShaderMaterial({
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG,
    uniforms: {
      uYScale: { value: yScale },
      uBounds: { value: new THREE.Vector4(LON0, LON1, LAT0, LAT1) },
      uDark: { value: 0 },
      uSeaLevel: { value: 0 },
      uTint: { value: new THREE.Color(opts?.tint ?? '#d8c9a8') },
    },
    transparent: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(field.geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'chinaTerrain';

  const sampleY = (lon: number, lat: number): number => heightAt(lon, lat) * yScale;

  return {
    mesh,
    geometry: field.geometry,
    material,
    heights: field.heights,
    sampleY,
    dispose: () => {
      field.geometry.dispose();
      material.dispose();
    },
  };
}

/** 气温→高度专用地形（暖高冷低） */
export function createTempHeightTerrain(month: number, seg = 88): ChinaTerrainBundle & {
  setMonth: (m: number) => void;
  tempToY: (t: number) => number;
} {
  const TEMP_Y = 0.085; // 每 ℃ 世界高度
  const tempToY = (t: number): number => t * TEMP_Y;
  let currentMonth = month;
  const heightAt = (lon: number, lat: number): number => {
    const land = worldLandMask(lon, lat);
    if (land < 0.45 || !inChina(lon, lat)) return -6;
    // 四周也要是陆地，否则海南、台湾这种小岛会立成一根气温柱
    const around =
      (worldLandMask(lon + 0.9, lat) +
        worldLandMask(lon - 0.9, lat) +
        worldLandMask(lon, lat + 0.9) +
        worldLandMask(lon, lat - 0.9)) /
      4;
    const solid = Math.min(land, around);
    const temp = tempAt(currentMonth, lon, lat);
    return lerp(-6, temp, smoothstep(0.45, 0.82, solid));
  };
  const bundle = createChinaTerrain({
    seg,
    yScale: TEMP_Y,
    heightAt: (lon, lat) => heightAt(lon, lat),
    tint: '#c9d8e6',
  });
  // 换气温色带
  const landW = 480;
  const landH = 280;
  const landData = new Uint8Array(landW * landH);
  for (let row = 0; row < landH; row += 1) {
    const lat = LAT1 - ((row + 0.5) / landH) * (LAT1 - LAT0);
    for (let col = 0; col < landW; col += 1) {
      const lon = LON0 + ((col + 0.5) / landW) * (LON1 - LON0);
      landData[row * landW + col] = Math.round(worldLandMask(lon, lat) * 255);
    }
  }
  const landTex = new THREE.DataTexture(landData, landW, landH, THREE.RedFormat);
  landTex.colorSpace = THREE.NoColorSpace;
  landTex.wrapS = THREE.ClampToEdgeWrapping;
  landTex.wrapT = THREE.ClampToEdgeWrapping;
  landTex.magFilter = THREE.LinearFilter;
  landTex.minFilter = THREE.LinearFilter;
  landTex.needsUpdate = true;
  bundle.material.uniforms.uLand = { value: landTex };
  bundle.material.onBeforeCompile = () => undefined;
  bundle.material.fragmentShader = /* glsl */ `
varying float vH;
varying vec2 vLonLat;
varying float vSlope;
uniform float uDark;
uniform float uSeaLevel;
uniform vec3 uTint;
uniform sampler2D uLand;
uniform vec4 uBounds;
float landMask(vec2 ll) {
  vec2 uv = vec2(
    (ll.x - uBounds.x) / (uBounds.y - uBounds.x),
    (uBounds.w - ll.y) / (uBounds.w - uBounds.z)
  );
  return texture2D(uLand, clamp(uv, 0.0, 1.0)).r;
}
void main() {
  float mask = landMask(vLonLat);
  if (mask < 0.5) discard;
  // vH 这里存的是气温 ℃
  float t = vH;
  vec3 cold = vec3(0.25, 0.45, 0.85);
  vec3 zero = vec3(0.75, 0.88, 0.95);
  vec3 warm = vec3(0.92, 0.45, 0.28);
  vec3 hot = vec3(0.85, 0.18, 0.18);
  vec3 col = mix(cold, zero, smoothstep(-20.0, 0.0, t));
  col = mix(col, warm, smoothstep(0.0, 18.0, t));
  col = mix(col, hot, smoothstep(18.0, 32.0, t));
  col *= 1.0 - vSlope * 0.2;
  if (uDark > 0.5) col *= 0.75;
  gl_FragColor = vec4(col, 0.96);
}
`;
  bundle.material.needsUpdate = true;

  const rebuild = (m: number): void => {
    currentMonth = m;
    const pos = bundle.geometry.getAttribute('position') as THREE.BufferAttribute;
    const aH = bundle.geometry.getAttribute('aH') as THREE.BufferAttribute;
    const cols = Math.sqrt(bundle.heights.length); // approx — use uv
    const uv = bundle.geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < aH.count; i += 1) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      const lon = lerp(LON0, LON1, u);
      const lat = lerp(LAT0, LAT1, v);
      const t = heightAt(lon, lat);
      aH.setX(i, t);
      bundle.heights[i] = t;
      pos.setY(i, t * TEMP_Y);
    }
    aH.needsUpdate = true;
    pos.needsUpdate = true;
    bundle.geometry.computeVertexNormals();
    void cols;
  };

  return {
    ...bundle,
    tempToY,
    setMonth: rebuild,
    sampleY: (lon, lat) => tempToY(heightAt(lon, lat)),
  };
}

// ───────────────────────── 曲线 / 管线 ─────────────────────────
export function buildSmoothTube(
  points: ReadonlyArray<THREE.Vector3>,
  radius: number,
  color: THREE.ColorRepresentation,
  tubular = 64,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => p.clone()));
  const geo = new THREE.TubeGeometry(curve, tubular, radius, 6, false);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.45,
    metalness: 0.1,
    emissive: new THREE.Color(color),
    emissiveIntensity: 0.18,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

export function polyLineGeometry(points: ReadonlyArray<THREE.Vector3>): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry().setFromPoints(points.map((p) => p.clone()));
  return geo;
}

/** 常用标注点 */
export const CHINA_LABELS: ReadonlyArray<{ id: string; name: string; lon: number; lat: number }> = [
  { id: 'bj', name: '北京', lon: 116.4, lat: 39.9 },
  { id: 'sh', name: '上海', lon: 121.5, lat: 31.2 },
  { id: 'gz', name: '广州', lon: 113.3, lat: 23.1 },
  { id: 'wh', name: '武汉', lon: 114.3, lat: 30.6 },
  { id: 'cd', name: '成都', lon: 104.1, lat: 30.7 },
  { id: 'ls', name: '拉萨', lon: 91.1, lat: 29.7 },
  { id: 'wlmq', name: '乌鲁木齐', lon: 87.6, lat: 43.8 },
  { id: 'heb', name: '哈尔滨', lon: 126.6, lat: 45.8 },
  { id: 'hk', name: '海口', lon: 110.3, lat: 20.0 },
  { id: 'xa', name: '西安', lon: 108.9, lat: 34.3 },
];

export const QINLING_HUAIHE: ReadonlyArray<readonly [number, number]> = [
  [104.5, 34.2],
  [108, 34.0],
  [110.5, 33.6],
  [113, 33.0],
  [115.5, 32.8],
  [118, 32.5],
  [120.5, 32.2],
];

export function defaultChinaPose(viewKey: string, targetY = 0.6): World3DPose {
  const T = (x: number, y: number, z: number, az: number, el: number, dist: number): World3DPose => ({
    target: new THREE.Vector3(x, y, z),
    az,
    el,
    dist,
  });
  const poses: Record<string, World3DPose> = {
    overview: T(0, targetY, 0, -35, 42, 28),
    top: T(0, 0.2, 0, 0, 78, 26),
    tilt: T(0, targetY, 0, -50, 32, 24),
    east: T(4, targetY, 1, -90, 35, 22),
    west: T(-4, targetY * 1.4, -1, 20, 38, 24),
    north: T(2, targetY, -3, -20, 40, 22),
    south: T(1, targetY * 0.8, 3, -40, 36, 22),
    qinghai: T(-5, 2.2, -0.5, -10, 28, 16),
    northSouth: T(2, 0.8, 0, -90, 18, 20),
    jan: T(1, 0.4, 0, -40, 38, 26),
    jul: T(1, 1.2, 0, -40, 38, 26),
    eastAsia: T(2, 0.8, 0, -45, 40, 30),
    rainbelt: T(3, 0.6, 1, -60, 35, 22),
    winter: T(1, 0.5, -1, -25, 36, 26),
    basin: T(0, 0.8, 0, -40, 42, 28),
    boat: T(2, 0.5, 1, -70, 28, 16),
    hangingRiver: T(0, 0.4, 0, 0, 18, 12),
    northCoal: T(2, 0.7, -2, -30, 40, 20),
    marine: T(5, 0.2, 2, -100, 32, 18),
    china: T(0, 0.6, 0, -35, 42, 28),
    terrace: T(0, 0.5, 0, -20, 28, 10),
    northwest: T(-4, 1.0, -1, 10, 32, 18),
  };
  return poses[viewKey] ?? poses.overview;
}

export const SANDBOX_CAM = {
  fov: 36,
  near: 0.2,
  far: 120,
  dist: [8, 48] as const,
  el: [8, 82] as const,
  az: [-180, 180] as const,
  pan: 10,
  panMode: 'ground' as const,
};
