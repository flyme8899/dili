/**
 * Wave 2-C 私有辅助（savanna / australia / usfarm / rainforest / antarctica）。
 */
import * as THREE from 'three';
import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { World3DPose, World3DLabelHelper } from '@/contracts/scene3d';
import type { WorldHostContext } from '@/components/three/worldHost';
import { createEarthTexture, lonLatToVec3 } from '@/components/three/globeUtils';
import { buildGenericHeightfield, fbm, relaxCliffs, valueNoise, smoothstep, clamp, lerp } from '@/components/three/terrainUtils';

export {
  clamp,
  lerp,
  smoothstep,
  DEFAULT_CAM,
  addWorldLights,
  numOf,
  strOf,
  boolOf,
  isDarkTheme,
  disposeObject3D,
  makeBoxBuilding,
  buildLonLatTube,
  buildGlowArc,
  clearGroup,
  pointOnLonLatPath,
} from '../8a/_helpersC';

export type RegionBox = {
  lon0: number;
  lon1: number;
  lat0: number;
  lat1: number;
  worldW: number;
  worldD: number;
  hScale: number;
};

/**
 * 区域沙盘宽高比按中心纬度 cos(latMid) 校正：
 * worldW / worldD = Δlon·cos(latMid) / Δlat；保留较大的那条边，避免沙盘超出视口。
 */
const aspectOf = (lon0: number, lon1: number, lat0: number, lat1: number): number =>
  ((lon1 - lon0) * Math.cos(((lat0 + lat1) / 2) * (Math.PI / 180))) / (lat1 - lat0);
const fitDepth = (w: number, ratio: number): number => Number((w / ratio).toFixed(2));
const fitWidth = (d: number, ratio: number): number => Number((d * ratio).toFixed(2));

export const AFRICA_BOX: RegionBox = {
  lon0: -18,
  lon1: 52,
  lat0: -35,
  lat1: 18,
  worldW: 26,
  worldD: fitDepth(26, aspectOf(-18, 52, -35, 18)),
  hScale: 0.00105,
};

export const AU_BOX: RegionBox = {
  lon0: 112,
  lon1: 154,
  lat0: -44,
  lat1: -10,
  worldW: 18,
  worldD: fitDepth(18, aspectOf(112, 154, -44, -10)),
  hScale: 0.0012,
};

export const USA_BOX: RegionBox = {
  lon0: -125,
  lon1: -66,
  lat0: 24,
  lat1: 50,
  worldW: 24,
  worldD: fitDepth(24, aspectOf(-125, -66, 24, 50)),
  hScale: 0.0011,
};

export const BRAZIL_BOX: RegionBox = {
  lon0: -74,
  lon1: -34,
  lat0: -34,
  lat1: 6,
  worldW: fitWidth(20, aspectOf(-74, -34, -34, 6)),
  worldD: 20,
  hScale: 0.00105,
};

export function lonLatToXZ(box: RegionBox, lon: number, lat: number): { x: number; z: number } {
  const u = (lon - box.lon0) / (box.lon1 - box.lon0);
  const v = (lat - box.lat0) / (box.lat1 - box.lat0);
  return { x: (u - 0.5) * box.worldW, z: (0.5 - v) * box.worldD };
}

export function xzToLonLat(box: RegionBox, x: number, z: number): { lon: number; lat: number } {
  const u = x / box.worldW + 0.5;
  const v = 0.5 - z / box.worldD;
  return {
    lon: box.lon0 + u * (box.lon1 - box.lon0),
    lat: box.lat0 + v * (box.lat1 - box.lat0),
  };
}

export function heightToY(box: RegionBox, hMeters: number): number {
  return Math.max(hMeters, -120) * box.hScale;
}

// ───────────────────────── 真实陆地掩码（world-atlas/land-110m） ─────────────────────────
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

/** 全球陆地掩码 0–1（双线性采样，2048×1024 模块级缓存） */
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

export type RegionTerrain = {
  root: THREE.Group;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  sampleY: (lon: number, lat: number) => number;
  dispose: () => void;
};

export function buildRegionTerrain(
  box: RegionBox,
  heightAt: (lon: number, lat: number) => number,
  tint: 'savanna' | 'au' | 'usa' | 'brazil' | 'ice' = 'savanna',
): RegionTerrain {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const seg = coarse ? 88 : 128;
  const { geometry } = buildGenericHeightfield({
    segU: seg,
    segV: Math.round(seg * (box.worldD / box.worldW)),
    heightAt: (u, v) => {
      const lon = box.lon0 + u * (box.lon1 - box.lon0);
      const lat = box.lat0 + v * (box.lat1 - box.lat0);
      return heightAt(lon, lat);
    },
    toWorld: (u, v) => {
      const lon = box.lon0 + u * (box.lon1 - box.lon0);
      const lat = box.lat0 + v * (box.lat1 - box.lat0);
      const { x, z } = lonLatToXZ(box, lon, lat);
      return [x, z];
    },
    scale: box.hScale,
  });

  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const aH = geometry.getAttribute('aH') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cLow = new THREE.Color();
  const cMid = new THREE.Color();
  const cHigh = new THREE.Color();
  const cSea = new THREE.Color('#5f8aa0');

  if (tint === 'au') {
    cLow.set('#c4a86a');
    cMid.set('#9a8a58');
    cHigh.set('#8a7a68');
  } else if (tint === 'usa') {
    cLow.set('#b8c878');
    cMid.set('#7a9a58');
    cHigh.set('#6a7a88');
  } else if (tint === 'brazil') {
    cLow.set('#3a6a38');
    cMid.set('#2a5830');
    cHigh.set('#5a7048');
  } else if (tint === 'ice') {
    cLow.set('#e8f0f8');
    cMid.set('#d0e4f0');
    cHigh.set('#b8d8ec');
  } else {
    cLow.set('#c4a858');
    cMid.set('#8a9a48');
    cHigh.set('#6a7a5a');
  }

  for (let i = 0; i < pos.count; i += 1) {
    const h = aH.getX(i);
    pos.setY(i, heightToY(box, h));
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const { lon, lat } = xzToLonLat(box, x, z);
    const land = heightAt(lon, lat) > -20;
    if (!land || h < 0) {
      colors[i * 3] = cSea.r;
      colors[i * 3 + 1] = cSea.g;
      colors[i * 3 + 2] = cSea.b;
    } else {
      const t = smoothstep(400, 4500, h);
      const col = cLow.clone().lerp(cMid, smoothstep(100, 1200, h)).lerp(cHigh, t);
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  relaxCliffs(geometry, seg + 1, 0.34, 7);
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.03,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  const root = new THREE.Group();
  root.add(mesh);

  const tray = new THREE.Mesh(
    new THREE.BoxGeometry(box.worldW + 1, 0.15, box.worldD + 1),
    new THREE.MeshStandardMaterial({ color: '#4a7088', roughness: 0.95 }),
  );
  tray.position.y = heightToY(box, -100) - 0.1;
  tray.receiveShadow = true;
  root.add(tray);

  const sampleY = (lon: number, lat: number): number => heightToY(box, heightAt(lon, lat));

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

export function poseAtRegion(
  box: RegionBox,
  lon: number,
  lat: number,
  sampleY: (lon: number, lat: number) => number,
  opts?: { az?: number; el?: number; dist?: number; yLift?: number },
): World3DPose {
  const { x, z } = lonLatToXZ(box, lon, lat);
  return {
    target: new THREE.Vector3(x, sampleY(lon, lat) + (opts?.yLift ?? 0.25), z),
    az: opts?.az ?? -32,
    el: opts?.el ?? 46,
    dist: opts?.dist ?? 24,
  };
}

const _tagRegionScr = new THREE.Vector3();

export function tagLonLatRegion(
  helper: World3DLabelHelper,
  box: RegionBox,
  id: string,
  text: string,
  lon: number,
  lat: number,
  sampleY: (lon: number, lat: number) => number,
  opts?: Record<string, unknown>,
  yLift = 0.3,
): void {
  const { x, z } = lonLatToXZ(box, lon, lat);
  const p = helper.scr(_tagRegionScr.set(x, sampleY(lon, lat) + yLift, z));
  if (p) helper.tag(id, text, p.x, p.y, opts);
}

export function buildLonLatTubeRegion(
  box: RegionBox,
  path: ReadonlyArray<readonly [number, number]>,
  sampleY: (lon: number, lat: number) => number,
  style: { color: string; radius: number; opacity?: number; emissive?: string; emissiveIntensity?: number },
  yLift = 0.05,
): THREE.Mesh {
  const pts: THREE.Vector3[] = [];
  for (const [lon, lat] of path) {
    const { x, z } = lonLatToXZ(box, lon, lat);
    pts.push(new THREE.Vector3(x, sampleY(lon, lat) + yLift, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts.length >= 2 ? pts : [new THREE.Vector3(), new THREE.Vector3(0.1, 0, 0)]);
  const geometry = new THREE.TubeGeometry(curve, Math.max(24, pts.length * 5), style.radius, 6, false);
  const material = new THREE.MeshStandardMaterial({
    color: style.color,
    emissive: new THREE.Color(style.emissive ?? '#000'),
    emissiveIntensity: style.emissiveIntensity ?? 0,
    roughness: 0.45,
    transparent: (style.opacity ?? 1) < 1,
    opacity: style.opacity ?? 1,
  });
  return new THREE.Mesh(geometry, material);
}

export function buildStarPoints(count: number, r0: number, r1: number): THREE.Points {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const r = r0 + Math.random() * (r1 - r0);
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.cos(ph);
    pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(
    geo,
    new THREE.PointsMaterial({ color: '#ffffff', size: 0.035, transparent: true, opacity: 0.82, depthWrite: false }),
  );
}

export function buildGlobeEarth(
  host: WorldHostContext,
  radius: number,
): { group: THREE.Group; earth: THREE.Mesh; dispose: () => void } {
  const { renderer, coarse } = host;
  const tex = createEarthTexture(renderer, {
    width: coarse ? 1024 : 2048,
    height: coarse ? 512 : 1024,
  });
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(radius, coarse ? 64 : 96, coarse ? 48 : 64),
    new THREE.MeshStandardMaterial({ map: tex.texture, roughness: 0.92, metalness: 0.02 }),
  );
  const group = new THREE.Group();
  group.add(earth);
  return {
    group,
    earth,
    dispose: () => {
      tex.texture.dispose();
      earth.geometry.dispose();
      (earth.material as THREE.Material).dispose();
    },
  };
}

/** @deprecated 直接用 buildGlobePatch（它按真实经纬轮廓生成并可直接挂到旋转地球节点下） */
export function highlightPatchOnGlobe(
  group: THREE.Group,
  ring: ReadonlyArray<readonly [number, number]>,
  radius: number,
  color: string,
): THREE.Mesh {
  const hull = buildGlobePatch(radius, ring, color, 0.35);
  group.add(hull);
  return hull;
}

/**
 * 在球面上按经纬轮廓（lon/lat 环）生成高亮片。
 * 顶点一律用与地球贴图相同的 lonLatToVec3 约定生成，并返回可直接挂到旋转地球节点下的 Mesh，
 * 这样高亮会跟着地球一起转（以前挂在外层 earthRoot 上，地球自转后高亮漂移 / 落入北太平洋）。
 */
export function buildGlobePatch(
  radius: number,
  outline: ReadonlyArray<readonly [number, number]>,
  color: string,
  opacity = 0.3,
  step = 1.5,
): THREE.Mesh {
  const inside = (lon: number, lat: number): boolean => {
    let hit = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
      const [xi, yi] = outline[i];
      const [xj, yj] = outline[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  let lon0 = Infinity;
  let lon1 = -Infinity;
  let lat0 = Infinity;
  let lat1 = -Infinity;
  for (const [lon, lat] of outline) {
    lon0 = Math.min(lon0, lon);
    lon1 = Math.max(lon1, lon);
    lat0 = Math.min(lat0, lat);
    lat1 = Math.max(lat1, lat);
  }
  const positions: number[] = [];
  const indices: number[] = [];
  const tmp = new THREE.Vector3();
  const r = radius * 1.004;
  const cols = Math.max(1, Math.ceil((lon1 - lon0) / step));
  const rows = Math.max(1, Math.ceil((lat1 - lat0) / step));
  const push = (lon: number, lat: number): number => {
    lonLatToVec3(lon, lat, tmp, r);
    positions.push(tmp.x, tmp.y, tmp.z);
    return positions.length / 3 - 1;
  };
  for (let i = 0; i < cols; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const a0 = lon0 + (i / cols) * (lon1 - lon0);
      const a1 = lon0 + ((i + 1) / cols) * (lon1 - lon0);
      const b0 = lat0 + (j / rows) * (lat1 - lat0);
      const b1 = lat0 + ((j + 1) / rows) * (lat1 - lat0);
      if (!inside((a0 + a1) / 2, (b0 + b1) / 2)) continue;
      const v0 = push(a0, b0);
      const v1 = push(a1, b0);
      const v2 = push(a1, b1);
      const v3 = push(a0, b1);
      indices.push(v0, v1, v2, v0, v2, v3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
}

/** 美国本土简化轮廓（经度, 纬度） */
export const USA_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [-124.7, 48.4],
  [-123.1, 49.0],
  [-117.0, 49.0],
  [-104.0, 49.0],
  [-95.2, 49.0],
  [-94.6, 48.6],
  [-89.5, 48.0],
  [-84.5, 46.5],
  [-82.5, 43.0],
  [-79.0, 43.2],
  [-76.0, 44.5],
  [-71.5, 45.0],
  [-69.2, 47.3],
  [-67.0, 44.8],
  [-70.0, 43.5],
  [-70.8, 42.5],
  [-71.5, 41.3],
  [-74.0, 40.5],
  [-75.5, 38.5],
  [-76.0, 36.8],
  [-75.5, 35.2],
  [-78.0, 33.9],
  [-81.0, 31.5],
  [-80.0, 27.0],
  [-81.2, 25.2],
  [-82.8, 28.0],
  [-84.0, 30.0],
  [-88.0, 30.3],
  [-90.0, 29.2],
  [-93.8, 29.7],
  [-97.2, 27.8],
  [-97.5, 25.8],
  [-99.5, 27.5],
  [-101.5, 29.8],
  [-103.5, 29.0],
  [-106.5, 31.8],
  [-111.0, 31.3],
  [-114.8, 32.5],
  [-117.1, 32.5],
  [-120.5, 34.5],
  [-122.5, 37.8],
  [-124.4, 40.4],
];

/** 巴西简化轮廓（经度, 纬度） */
export const BRAZIL_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [-60.0, 4.5],
  [-52.0, 4.5],
  [-50.0, 1.5],
  [-48.5, -1.0],
  [-44.0, -2.5],
  [-38.5, -3.8],
  [-35.0, -5.5],
  [-34.8, -8.0],
  [-38.5, -13.0],
  [-39.0, -17.5],
  [-41.0, -22.0],
  [-44.5, -23.2],
  [-48.5, -26.0],
  [-49.5, -29.5],
  [-53.0, -33.7],
  [-57.5, -30.5],
  [-58.0, -25.5],
  [-57.8, -22.0],
  [-55.5, -18.0],
  [-58.0, -16.0],
  [-60.5, -15.0],
  [-65.0, -11.0],
  [-69.5, -11.0],
  [-73.5, -7.5],
  [-70.0, -4.2],
  [-69.5, -1.0],
  [-67.0, 1.5],
  [-64.0, 3.8],
];

export function savannaGrassColor(month: number): string {
  const m = Math.round(month);
  if (m >= 4 && m <= 5) return '#c8b848';
  if (m >= 11 || m <= 2) return '#7a8a42';
  if (m >= 6 && m <= 10) return '#4a7a38';
  return '#9a9848';
}

export function africaHeight(lon: number, lat: number): number {
  const land = worldLandMask(lon, lat);
  if (land < 0.04) return -40;
  let h = 400;
  h += smoothstep(-12, 4, lat) * smoothstep(18, 8, lat) * 600;
  h +=
    smoothstep(35, 37, lon) *
    smoothstep(43, 41, lon) *
    smoothstep(5, 7, lat) *
    smoothstep(15, 13, lat) *
    4200;
  h +=
    smoothstep(31, 33, lon) *
    smoothstep(38, 36, lon) *
    smoothstep(-2, 0, lat) *
    smoothstep(8, 6, lat) *
    1800;
  // 东非大裂谷：两侧台地抬高，中间一条窄谷。不要用取模台阶，否则会立成一堵锯齿墙。
  const riftBand = Math.exp(-Math.pow((lon - 36) / 3.2, 2)) * smoothstep(-12, -4, lat) * smoothstep(14, 6, lat);
  const riftFloor = Math.exp(-Math.pow((lon - 35.6) / 0.55, 2)) * smoothstep(-10, -2, lat) * smoothstep(10, 4, lat);
  h += riftBand * 900;
  h -= riftFloor * 1100;
  h += smoothstep(10, 18, lon) * smoothstep(-5, 5, lat) * 900;
  h += (fbm(lon * 0.2, lat * 0.22) - 0.4) * 500;
  return lerp(-40, h, clamp(land * 1.15, 0, 1));
}

export function australiaHeight(lon: number, lat: number): number {
  const land = worldLandMask(lon, lat);
  if (land < 0.04) return -50;
  let h = 200;
  h += smoothstep(114, 128, lon) * smoothstep(-28, -18, lat) * 600;
  h -= smoothstep(136, 142, lon) * smoothstep(-26, -22, lat) * 400;
  h += smoothstep(145, 152, lon) * smoothstep(-38, -28, lat) * 1200;
  h += smoothstep(138, 150, lon) * smoothstep(-30, -18, lat) * 800;
  h += (fbm(lon * 0.35, lat * 0.4) - 0.45) * 280;
  return lerp(-50, h, clamp(land * 1.1, 0, 1));
}

export function usaHeight(lon: number, lat: number): number {
  const land = worldLandMask(lon, lat);
  if (land < 0.04) return -60;
  let h = 300;
  h += smoothstep(-115, -105, lon) * smoothstep(38, 44, lat) * 2800;
  h += smoothstep(-125, -118, lon) * smoothstep(42, 48, lat) * 1800;
  h -= smoothstep(-115, -95, lon) * smoothstep(38, 42, lat) * 200;
  h += smoothstep(-90, -78, lon) * smoothstep(30, 40, lat) * 600;
  h += (fbm(lon * 0.25, lat * 0.3) - 0.45) * 400;
  return lerp(-60, h, clamp(land * 1.1, 0, 1));
}

export function brazilHeight(lon: number, lat: number): number {
  const land = worldLandMask(lon, lat);
  if (land < 0.04) return -45;
  let h = 150;
  h -= smoothstep(-68, -58, lon) * smoothstep(-8, 2, lat) * 80;
  h += smoothstep(-58, -48, lon) * smoothstep(-22, -8, lat) * 900;
  h += smoothstep(-50, -42, lon) * smoothstep(-15, -5, lat) * 400;
  h += (fbm(lon * 0.28, lat * 0.32) - 0.42) * 350;
  return lerp(-45, h, clamp(land * 1.1, 0, 1));
}