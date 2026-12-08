/**
 * Wave 2-C 私有辅助（savanna / australia / usfarm / rainforest / antarctica）。
 */
import * as THREE from 'three';
import type { World3DPose, World3DLabelHelper } from '@/contracts/scene3d';
import type { WorldHostContext } from '@/components/three/worldHost';
import { createEarthTexture, lonLatToVec3 } from '@/components/three/globeUtils';
import { buildGenericHeightfield, fbm, valueNoise, smoothstep, clamp, lerp } from '@/components/three/terrainUtils';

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

export const AFRICA_BOX: RegionBox = {
  lon0: -18,
  lon1: 52,
  lat0: -35,
  lat1: 18,
  worldW: 26,
  worldD: 22,
  hScale: 0.00105,
};

export const AU_BOX: RegionBox = {
  lon0: 112,
  lon1: 154,
  lat0: -44,
  lat1: -10,
  worldW: 18,
  worldD: 14,
  hScale: 0.0012,
};

export const USA_BOX: RegionBox = {
  lon0: -125,
  lon1: -66,
  lat0: 24,
  lat1: 50,
  worldW: 24,
  worldD: 16,
  hScale: 0.0011,
};

export const BRAZIL_BOX: RegionBox = {
  lon0: -74,
  lon1: -34,
  lat0: -34,
  lat1: 6,
  worldW: 16,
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
  const p = helper.scr(new THREE.Vector3(x, sampleY(lon, lat) + yLift, z));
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

export function highlightPatchOnGlobe(
  group: THREE.Group,
  ring: ReadonlyArray<readonly [number, number]>,
  radius: number,
  color: string,
): THREE.Mesh {
  const pts: THREE.Vector3[] = [];
  const tmp = new THREE.Vector3();
  for (const [lon, lat] of ring) {
    lonLatToVec3(lon, lat, tmp, radius * 1.003);
    pts.push(tmp.clone());
  }
  if (pts.length < 3) return new THREE.Mesh();
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const hull = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.004, 32, 32),
    new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  group.add(hull);
  geo.dispose();
  return hull;
}

export function savannaGrassColor(month: number): string {
  const m = Math.round(month);
  if (m >= 4 && m <= 5) return '#c8b848';
  if (m >= 11 || m <= 2) return '#7a8a42';
  if (m >= 6 && m <= 10) return '#4a7a38';
  return '#9a9848';
}

export function africaHeight(lon: number, lat: number): number {
  let h = 400;
  h += smoothstep(-12, 4, lat) * smoothstep(18, 8, lat) * 600;
  h += smoothstep(28, 36, lat) * smoothstep(42, 34, lat) * 1800;
  h += smoothstep(34, 30, lat) * smoothstep(38, 36, lon) * smoothstep(42, 40, lon) * 5000;
  const rift = Math.exp(-Math.pow((lon - 36) / 4.5, 2)) * smoothstep(-8, 2, lat) * smoothstep(12, 4, lat);
  h += rift * 2200;
  h -= rift * smoothstep(0.2, 0.8, Math.abs((lon - 36) % 3)) * 1800;
  h += smoothstep(10, 18, lon) * smoothstep(-5, 5, lat) * 900;
  h += (fbm(lon * 0.2, lat * 0.22) - 0.4) * 500;
  if (lat < -34 || lon < -16 || lon > 50) h = -40;
  return h;
}

export function australiaHeight(lon: number, lat: number): number {
  let h = 200;
  h += smoothstep(114, 128, lon) * smoothstep(-28, -18, lat) * 600;
  h -= smoothstep(136, 142, lon) * smoothstep(-26, -22, lat) * 400;
  h += smoothstep(145, 152, lon) * smoothstep(-38, -28, lat) * 1200;
  h += smoothstep(138, 150, lon) * smoothstep(-30, -18, lat) * 800;
  h += (fbm(lon * 0.35, lat * 0.4) - 0.45) * 280;
  const inAu =
    lon > 113 && lon < 154 && lat > -44 && lat < -10 && (lat > -39 || lon < 130 || lat > -35);
  return inAu ? h : -50;
}

export function usaHeight(lon: number, lat: number): number {
  let h = 300;
  h += smoothstep(-115, -105, lon) * smoothstep(38, 44, lat) * 2800;
  h += smoothstep(-125, -118, lon) * smoothstep(42, 48, lat) * 1800;
  h -= smoothstep(-115, -95, lon) * smoothstep(38, 42, lat) * 200;
  h += smoothstep(-90, -78, lon) * smoothstep(30, 40, lat) * 600;
  h += (fbm(lon * 0.25, lat * 0.3) - 0.45) * 400;
  if (lon < -126 || lon > -64 || lat < 23 || lat > 51) return -60;
  return h;
}

export function brazilHeight(lon: number, lat: number): number {
  let h = 150;
  h -= smoothstep(-68, -58, lon) * smoothstep(-8, 2, lat) * 80;
  h += smoothstep(-58, -48, lon) * smoothstep(-22, -8, lat) * 900;
  h += smoothstep(-50, -42, lon) * smoothstep(-15, -5, lat) * 400;
  h += (fbm(lon * 0.28, lat * 0.32) - 0.42) * 350;
  if (lon < -75 || lon > -33 || lat < -35 || lat > 7) return -45;
  return h;
}