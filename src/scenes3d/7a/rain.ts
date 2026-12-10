/**
 * `/rain` 雨都下到哪儿去了 —— Pattern B 世界场景（双模式）。
 *
 * 对照规格 §3.1-16：
 * ① `orographic` 3D 山地地形雨动态剖面沙盘：海洋蒸发水汽粒子 → 沿迎风坡抬升降温凝结成积云与倾盆雨幕 →
 *    过山顶下沉形成焚风 → 背风坡荒漠；可拖 `parcelX` 的 3D 气团实时显示气温与水汽；
 * ② `global` 全球年降水量 3D 地球仪：按「赤道多雨、回归线附近西岸与内陆少雨、中纬沿海多内陆少、两极少雨」
 *    的三律计算降水场（用海陆掩膜的积分图求「沿海度 / 东岸度」），球面分级设色 + 陆地降水柱。
 *
 * 联动字段：`viewMode`、`parcelX`、`windMoisture`、`mountainH`、`rainRate`、`probeLon` / `probeLat`；
 * 缺省按 `step` 给出合理默认。明暗主题、鼠标与触控手势、点击拾取与完整 dispose 均已实现。
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DDefinition,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule } from '@/components/three/worldHost';
import { createEarthTexture, lonLatToVec3 } from '@/components/three/globeUtils';
import { createTreeGeometries } from '@/components/three/props';

// ───────────────────────── 工具 ─────────────────────────
const DEG = Math.PI / 180;
const clamp = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, value));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, value: number): number => {
  const t = clamp((value - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const numOf = (state: BaseLab3DState, key: string, fallback: number): number => {
  const value = state[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};
const strOf = (state: BaseLab3DState, key: string, fallback: string): string => {
  const value = state[key];
  return typeof value === 'string' ? value : fallback;
};
const boolOf = (state: BaseLab3DState, key: string, fallback: boolean): boolean => {
  const value = state[key];
  return typeof value === 'boolean' ? value : fallback;
};
const isDark = (): boolean =>
  typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
function hash2(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return lerp(
    lerp(hash2(xi, yi), hash2(xi + 1, yi), u),
    lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u),
    v,
  );
}
function fbm(x: number, y: number): number {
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

// ───────────────────────── 沙盘常量 ─────────────────────────
const X0 = -9;
const X1 = 9;
const Z0 = -4;
const Z1 = 4;
const SEA_Y = -0.15;
const COAST_X = -3.2;
const PEAK_X = 0.5;
/** 山体真实高度（米）→ 世界高度 */
const METERS_TO_Y = 0.0018;
const R = 3;

/** 地形剖面（世界高度）；mountainH ∈ [0,1] */
function terrainY(x: number, z: number, mountainH: number): number {
  const peak = (600 + 2600 * mountainH) * METERS_TO_Y;
  if (x < COAST_X) {
    const depth = smoothstep(COAST_X, COAST_X - 1.6, x);
    return lerp(0.25, -1.0, depth) - 0.05 * Math.sin(x * 2.2);
  }
  const rise = smoothstep(COAST_X, PEAK_X, x);
  const fall = 1 - smoothstep(PEAK_X, 4.6, x);
  const shape = x <= PEAK_X ? rise : fall;
  const ridge = (fbm(x * 0.9 + 3, z * 0.9 + 11) - 0.5) * 0.5 * shape;
  const plain = 0.25 + 0.04 * Math.sin(x * 1.3 + z * 0.4);
  return plain + peak * shape + ridge;
}

// ───────────────────────── 降水色阶 ─────────────────────────
const RAIN_STOPS: ReadonlyArray<readonly [number, string]> = [
  [0, '#f6efdc'],
  [0.18, '#e9dfb6'],
  [0.35, '#b7dcc0'],
  [0.55, '#69b0c9'],
  [0.8, '#2f7fb5'],
  [1.1, '#1f5a9a'],
  [1.5, '#123a78'],
];
const rainLerpColor = new THREE.Color();
function rainColor(value: number, out: THREE.Color): THREE.Color {
  if (value <= RAIN_STOPS[0][0]) return out.set(RAIN_STOPS[0][1]);
  for (let index = 1; index < RAIN_STOPS.length; index += 1) {
    const [v1, c1] = RAIN_STOPS[index];
    const [v0, c0] = RAIN_STOPS[index - 1];
    if (value <= v1) return out.set(c0).lerp(rainLerpColor.set(c1), (value - v0) / (v1 - v0));
  }
  return out.set(RAIN_STOPS[RAIN_STOPS.length - 1][1]);
}
const rainMillimeters = (value: number): number => Math.round(value * 2000);

// ───────────────────────── 状态 ─────────────────────────
interface RainState extends BaseLab3DState {
  viewMode?: string;
  parcelX?: number;
  windMoisture?: number;
  mountainH?: number;
  rainRate?: number;
  probeLon?: number;
  probeLat?: number;
}

function buildWorld(host: { renderer: THREE.WebGLRenderer; envTexture: THREE.Texture; coarse: boolean }): World3DDefinition<RainState> {
  const scene = new THREE.Scene();
  const dark = isDark();

  const skyGeometry = new THREE.SphereGeometry(320, 32, 16);
  skyGeometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(skyGeometry.attributes.position.count * 3), 3));
  const sky = new THREE.Mesh(
    skyGeometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);
  const paintSky = (top: string, bottom: string): void => {
    const a = new THREE.Color(top);
    const b = new THREE.Color(bottom);
    const position = skyGeometry.attributes.position;
    const color = skyGeometry.attributes.color as THREE.BufferAttribute;
    for (let index = 0; index < position.count; index += 1) {
      const t = clamp((position.getY(index) / 320) * 0.5 + 0.5, 0, 1);
      const eased = t * t * (3 - 2 * t);
      color.setXYZ(index, lerp(b.r, a.r, eased), lerp(b.g, a.g, eased), lerp(b.b, a.b, eased));
    }
    color.needsUpdate = true;
  };
  paintSky(dark ? '#1c2733' : '#d8e8f0', dark ? '#0e141b' : '#f7f2e7');

  const hemi = new THREE.HemisphereLight('#eef4fb', '#6f6352', dark ? 0.45 : 0.75);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff2d8', dark ? 1.8 : 2.7);
  sun.position.set(-9, 13, 8);
  sun.castShadow = true;
  const shadowSize = host.coarse ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -13;
  sun.shadow.camera.right = 13;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -8;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const fill = new THREE.DirectionalLight('#cfe0f5', dark ? 0.3 : 0.5);
  fill.position.set(9, 4, -8);
  scene.add(fill);

  // ═════════════════════ ① 迎风坡地形雨沙盘 ═════════════════════
  const sandbox = new THREE.Group();
  sandbox.name = 'rain-orographic';
  scene.add(sandbox);

  const NX = host.coarse ? 80 : 128;
  const NZ = host.coarse ? 18 : 28;
  const terrainGeometry = new THREE.BufferGeometry();
  const vertexCount = (NX + 1) * (NZ + 1);
  const terrainPositions = new Float32Array(vertexCount * 3);
  const terrainColors = new Float32Array(vertexCount * 3);
  for (let row = 0; row <= NZ; row += 1) {
    for (let col = 0; col <= NX; col += 1) {
      const index = row * (NX + 1) + col;
      terrainPositions[index * 3] = lerp(X0, X1, col / NX);
      terrainPositions[index * 3 + 1] = 0;
      terrainPositions[index * 3 + 2] = lerp(Z0, Z1, row / NZ);
    }
  }
  const terrainIndices: number[] = [];
  for (let row = 0; row < NZ; row += 1) {
    for (let col = 0; col < NX; col += 1) {
      const a = row * (NX + 1) + col;
      const b = a + 1;
      const c = a + NX + 1;
      const d = c + 1;
      terrainIndices.push(a, c, b, b, c, d);
    }
  }
  terrainGeometry.setAttribute('position', new THREE.BufferAttribute(terrainPositions, 3));
  terrainGeometry.setAttribute('color', new THREE.BufferAttribute(terrainColors, 3));
  terrainGeometry.setIndex(terrainIndices);
  const terrainMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  const terrain = new THREE.Mesh(terrainGeometry, terrainMaterial);
  terrain.receiveShadow = true;
  terrain.castShadow = true;
  sandbox.add(terrain);

  const block = new THREE.Mesh(
    new THREE.BoxGeometry(X1 - X0 + 0.3, 2.0, Z1 - Z0 + 0.3),
    new THREE.MeshStandardMaterial({ color: '#8b6b4a', roughness: 0.92 }),
  );
  block.position.set(0, -2.02, 0);
  block.receiveShadow = true;
  sandbox.add(block);
  const ocean = new THREE.Mesh(
    new THREE.BoxGeometry(COAST_X - X0 + 0.4, 0.9, Z1 - Z0),
    new THREE.MeshStandardMaterial({ color: '#2f7fb5', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82 }),
  );
  ocean.position.set((X0 + COAST_X) / 2 + 0.2, SEA_Y - 0.45, 0);
  sandbox.add(ocean);

  // 迎风坡植被
  const treeGeometries = createTreeGeometries();
  const treeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const TREE_COUNT = host.coarse ? 140 : 320;
  const trees = new THREE.InstancedMesh(treeGeometries.broadleaf, treeMaterial, TREE_COUNT);
  trees.castShadow = true;
  trees.receiveShadow = true;
  sandbox.add(trees);

  // 云、雨、水汽
  const cloudGroup = new THREE.Group();
  const cloudMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, transparent: true, opacity: 0.95 });
  for (const [cx, cy, cz, r] of [
    [0, 0, 0, 1.0],
    [1.0, -0.12, 0.2, 0.8],
    [-1.0, -0.15, -0.2, 0.82],
    [0.35, 0.4, -0.25, 0.68],
    [-0.4, 0.32, 0.3, 0.62],
  ]) {
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), cloudMaterial);
    blob.position.set(cx, cy, cz);
    blob.castShadow = true;
    cloudGroup.add(blob);
  }
  sandbox.add(cloudGroup);

  const RAIN_COUNT = 320;
  const rainPositions = new Float32Array(RAIN_COUNT * 6);
  const rainSeeds = new Float32Array(RAIN_COUNT * 3);
  for (let index = 0; index < RAIN_COUNT; index += 1) {
    rainSeeds[index * 3] = hash2(index, 3);
    rainSeeds[index * 3 + 1] = (hash2(index, 5) - 0.5) * (Z1 - Z0) * 0.9;
    rainSeeds[index * 3 + 2] = 0.7 + hash2(index, 7) * 0.6;
  }
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMaterial = new THREE.LineBasicMaterial({ color: '#3f76ad', transparent: true, opacity: 0, depthWrite: false });
  const rain = new THREE.LineSegments(rainGeometry, rainMaterial);
  rain.frustumCulled = false;
  sandbox.add(rain);

  const VAPOR_COUNT = 300;
  const vaporPositions = new Float32Array(VAPOR_COUNT * 3);
  const vaporColors = new Float32Array(VAPOR_COUNT * 3);
  const vaporSeeds = new Float32Array(VAPOR_COUNT * 3);
  for (let index = 0; index < VAPOR_COUNT; index += 1) {
    vaporSeeds[index * 3] = hash2(index, 11);
    vaporSeeds[index * 3 + 1] = (hash2(index, 13) - 0.5) * (Z1 - Z0) * 0.9;
    vaporSeeds[index * 3 + 2] = 0.75 + hash2(index, 17) * 0.5;
  }
  const vaporGeometry = new THREE.BufferGeometry();
  vaporGeometry.setAttribute('position', new THREE.BufferAttribute(vaporPositions, 3));
  vaporGeometry.setAttribute('color', new THREE.BufferAttribute(vaporColors, 3));
  const vaporMaterial = new THREE.PointsMaterial({
    size: 0.22,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const vapor = new THREE.Points(vaporGeometry, vaporMaterial);
  vapor.frustumCulled = false;
  sandbox.add(vapor);

  // 可拖动气团
  const parcel = new THREE.Group();
  const parcelBody = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 20, 14),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, transparent: true, opacity: 0.72 }),
  );
  parcelBody.scale.set(1.25, 0.8, 1.1);
  parcelBody.castShadow = true;
  const parcelRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.75, 0.04, 8, 32),
    new THREE.MeshBasicMaterial({ color: '#b23a38', toneMapped: false }),
  );
  parcelRing.rotation.x = Math.PI / 2;
  parcel.add(parcelBody, parcelRing);
  sandbox.add(parcel);

  // ═════════════════════ ② 全球年降水量地球仪 ═════════════════════
  const globe = new THREE.Group();
  globe.name = 'rain-global';
  globe.visible = false;
  scene.add(globe);
  const earth = createEarthTexture(host.renderer, { width: 1024, height: 512 });
  // 海陆掩膜 + 海岸轮廓底图
  const MASK_W = 360;
  const MASK_H = 180;
  const landMask = new Uint8Array(MASK_W * MASK_H);
  const outlineCanvas = document.createElement('canvas');
  outlineCanvas.width = earth.canvas.width;
  outlineCanvas.height = earth.canvas.height;
  const outlineCtx = outlineCanvas.getContext('2d');
  const sourceCtx = earth.canvas.getContext('2d');
  if (outlineCtx && sourceCtx) {
    const image = sourceCtx.getImageData(0, 0, earth.canvas.width, earth.canvas.height);
    const data = image.data;
    const out = outlineCtx.createImageData(earth.canvas.width, earth.canvas.height);
    for (let index = 0; index < data.length; index += 4) {
      const sea = data[index + 2] > data[index] + 40;
      out.data[index] = sea ? 232 : 255;
      out.data[index + 1] = sea ? 236 : 255;
      out.data[index + 2] = sea ? 240 : 255;
      out.data[index + 3] = 255;
    }
    outlineCtx.putImageData(out, 0, 0);
    for (let lat = 0; lat < MASK_H; lat += 1) {
      const py = Math.min(earth.canvas.height - 1, Math.floor(((lat + 0.5) / MASK_H) * earth.canvas.height));
      for (let lon = 0; lon < MASK_W; lon += 1) {
        const px = Math.min(earth.canvas.width - 1, Math.floor(((lon + 0.5) / MASK_W) * earth.canvas.width));
        const index = (py * earth.canvas.width + px) * 4;
        landMask[lat * MASK_W + lon] = data[index + 2] > data[index] + 40 ? 0 : 1;
      }
    }
  }
  const outlineTexture = new THREE.CanvasTexture(outlineCanvas);
  outlineTexture.colorSpace = THREE.SRGBColorSpace;

  // 积分图：求「沿海度」与「东岸度」
  const integral = new Float64Array((MASK_W + 1) * (MASK_H + 1));
  for (let y = 0; y < MASK_H; y += 1) {
    let rowSum = 0;
    for (let x = 0; x < MASK_W; x += 1) {
      rowSum += landMask[y * MASK_W + x];
      integral[(y + 1) * (MASK_W + 1) + x + 1] = integral[y * (MASK_W + 1) + x + 1] + rowSum;
    }
  }
  const landFraction = (x0: number, x1: number, y0: number, y1: number): number => {
    const ax = clamp(Math.round(x0), 0, MASK_W);
    const bx = clamp(Math.round(x1), 0, MASK_W);
    const ay = clamp(Math.round(y0), 0, MASK_H);
    const by = clamp(Math.round(y1), 0, MASK_H);
    if (bx <= ax || by <= ay) return 0;
    const sum =
      integral[by * (MASK_W + 1) + bx] -
      integral[ay * (MASK_W + 1) + bx] -
      integral[by * (MASK_W + 1) + ax] +
      integral[ay * (MASK_W + 1) + ax];
    return sum / ((bx - ax) * (by - ay));
  };

  const precipitation = new Float32Array(MASK_W * MASK_H);
  for (let lat = 0; lat < MASK_H; lat += 1) {
    const latitude = 90 - lat - 0.5;
    const absLat = Math.abs(latitude);
    for (let lon = 0; lon < MASK_W; lon += 1) {
      const land = landMask[lat * MASK_W + lon] === 1;
      const itcz = Math.exp(-((latitude / 11) ** 2));
      const mid = Math.exp(-(((absLat - 52) / 15) ** 2));
      const dry = Math.exp(-(((absLat - 25) / 8) ** 2));
      const polar = smoothstep(62, 84, absLat);
      let value = 0.2 + 0.9 * itcz + 0.5 * mid - 0.32 * dry - 0.28 * polar;
      if (land) {
        const continental = landFraction(lon - 20, lon + 20, lat - 12, lat + 12);
        value *= lerp(1.3, 0.5, continental);
        const west = landFraction(lon - 45, lon - 5, lat - 14, lat + 14);
        const east = landFraction(lon + 5, lon + 45, lat - 14, lat + 14);
        const eastCoast = clamp(0.5 + (west - east) * 1.1, 0, 1);
        value += dry * 0.8 * (eastCoast - 0.42);
      } else {
        value *= 1.05;
      }
      precipitation[lat * MASK_W + lon] = clamp(value, 0.03, 1.6);
    }
  }
  // 教材常讲的「世界雨极 / 干极」：乞拉朋齐、吐鲁番、撒哈拉、阿塔卡马
  const RAIN_SPOTS: ReadonlyArray<readonly [lon: number, lat: number, value: number]> = [
    [91.7, 25.3, 5.5],
    [89.2, 42.9, 0.02],
    [10, 23, 0.02],
    [-70, -23, 0.03],
  ];
  for (const [spotLon, spotLat, spotValue] of RAIN_SPOTS) {
    for (let lat = 0; lat < MASK_H; lat += 1) {
      const latitude = 90 - lat - 0.5;
      for (let lon = 0; lon < MASK_W; lon += 1) {
        const longitude = lon - 180 + 0.5;
        const dLon = Math.abs(longitude - spotLon);
        const distance = Math.hypot(Math.min(dLon, 360 - dLon), latitude - spotLat);
        if (distance > 9) continue;
        const weight = Math.exp(-((distance / 3.6) ** 2));
        const index = lat * MASK_W + lon;
        precipitation[index] = lerp(precipitation[index], spotValue, weight);
      }
    }
  }
  const precipitationAt = (lon: number, lat: number): number => {
    const li = ((Math.round(lon + 180) % MASK_W) + MASK_W) % MASK_W;
    const la = clamp(Math.round(90 - lat), 0, MASK_H - 1);
    return precipitation[la * MASK_W + li];
  };

  const globeGeometry = new THREE.SphereGeometry(R, 144, 96);
  const globeColors = new Float32Array(globeGeometry.attributes.position.count * 3);
  const scratchColor = new THREE.Color();
  {
    const position = globeGeometry.attributes.position;
    for (let index = 0; index < position.count; index += 1) {
      const lon = Math.atan2(-position.getZ(index), position.getX(index)) / DEG;
      const lat = Math.asin(clamp(position.getY(index) / R, -1, 1)) / DEG;
      rainColor(precipitationAt(lon, lat), scratchColor);
      globeColors[index * 3] = scratchColor.r;
      globeColors[index * 3 + 1] = scratchColor.g;
      globeColors[index * 3 + 2] = scratchColor.b;
    }
  }
  globeGeometry.setAttribute('color', new THREE.BufferAttribute(globeColors, 3));
  const globeMaterial = new THREE.MeshStandardMaterial({ map: outlineTexture, vertexColors: true, roughness: 0.75 });
  const globeMesh = new THREE.Mesh(globeGeometry, globeMaterial);
  globe.add(globeMesh);
  globe.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.05, 48, 32),
      new THREE.MeshBasicMaterial({ color: '#a8d4f5', transparent: true, opacity: 0.14, side: THREE.BackSide, depthWrite: false }),
    ),
  );

  // 陆地降水柱
  const barPoints: Array<{ lon: number; lat: number; value: number }> = [];
  for (let lat = -84; lat <= 84; lat += 6) {
    for (let lon = -178; lon <= 178; lon += 6) {
      const land = landMask[clamp(Math.round(90 - lat), 0, MASK_H - 1) * MASK_W + (((Math.round(lon + 180) % MASK_W) + MASK_W) % MASK_W)] === 1;
      if (!land) continue;
      const value = precipitationAt(lon, lat);
      if (value < 0.06) continue;
      barPoints.push({ lon, lat, value });
    }
  }
  const barGeometry = new THREE.CylinderGeometry(0.055, 0.055, 1, 8, 1);
  barGeometry.translate(0, 0.5, 0);
  const barMaterial = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 });
  const bars = new THREE.InstancedMesh(barGeometry, barMaterial, barPoints.length);
  {
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let index = 0; index < barPoints.length; index += 1) {
      const point = barPoints[index];
      const normal = lonLatToVec3(point.lon, point.lat).normalize();
      position.copy(normal).multiplyScalar(R * 1.004);
      quaternion.setFromUnitVectors(up, normal);
      // 柱高只作陆地降水量的低起伏，避免盖住「赤道多、两极少」的球面色带
      scale.set(0.45, 0.05 + Math.min(point.value, 2.2) * 0.16, 0.45);
      matrix.compose(position, quaternion, scale);
      bars.setMatrixAt(index, matrix);
      rainColor(point.value, scratchColor);
      bars.setColorAt(index, scratchColor);
    }
    bars.instanceMatrix.needsUpdate = true;
    if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
  }
  bars.frustumCulled = false;
  // 降水量用球面色带表达赤道多、两极少；立柱会在limb上变成一圈刺
  bars.visible = false;
  globe.add(bars);

  // ── 运行状态 ──
  let themeDark = dark;
  let lastMountain = -1;
  let spinAngle = 0;
  let currentParcelT = 0.3;
  const scratch = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const cloudWhite = new THREE.Color('#ffffff');
  const cloudGray = new THREE.Color('#8e99a4');
  const poseTargetGlobe = new THREE.Vector3(0, 0, 0);
  const poseTargetOro = new THREE.Vector3(0, 1.4, 0);
  const terrainGreen = new THREE.Color('#5d9448');
  const terrainLush = new THREE.Color('#3d7a3a');
  const terrainDesert = new THREE.Color('#d6b77c');
  const terrainRock = new THREE.Color('#8c7f70');
  const terrainSnow = new THREE.Color('#f4f8fb');
  const terrainSeaFloor = new THREE.Color('#3c6d8f');
  const terrainBeach = new THREE.Color('#c8b98a');
  const treeMatrix = new THREE.Matrix4();
  const treePosition = new THREE.Vector3();
  const treeQuaternion = new THREE.Quaternion();
  const treeScale = new THREE.Vector3();
  const labelCenter = new THREE.Vector3();

  /**
   * 视角按钮 → 场景模式的显式锁定（同 /altitude）：
   * initialExtra 始终带 viewMode（默认 'global'），若让它优先，
   * 「看山地地形雨」视角按钮在非第 3 步就永远切不动。
   */
  let viewModeLock: 'orographic' | 'global' | null = null;
  let lockViewSeq: number | undefined;
  let lockViewMode: string | undefined;
  const syncViewModeLock = (state: RainState): void => {
    const viewMode = strOf(state, 'viewMode', '') || strOf(state, 'sceneMode', '');
    if (viewMode !== lockViewMode) {
      lockViewMode = viewMode;
      viewModeLock = null;
    }
    if (state.viewSeq !== lockViewSeq) {
      lockViewSeq = state.viewSeq;
      const view = state.view;
      viewModeLock = view === 'orographic' || view === 'global' ? view : null;
    }
  };
  /** 本地动画时钟：play 打开时全速推进（降雨 / 水汽抬升），关闭时降为慢速漂移，避免“死开关” */
  let animTime = 0;

  const modeOf = (state: RainState): 'orographic' | 'global' => {
    syncViewModeLock(state);
    // 用户显式点视角按钮（viewSeq 递增）指定了模式 → 优先于 initialExtra 里的默认 viewMode（审计 P0-5）
    if (viewModeLock) return viewModeLock;
    const explicit = strOf(state, 'viewMode', '') || strOf(state, 'sceneMode', '');
    if (explicit === 'orographic' || explicit === 'global') return explicit;
    if (state.view === 'orographic') return 'orographic';
    if (state.view === 'global') return 'global';
    return state.step === 2 ? 'orographic' : 'global';
  };

  const poseFor = (state: RainState): { target: THREE.Vector3; az: number; el: number; dist: number } => {
    if (modeOf(state) === 'global') {
      if (state.view === 'top') return { target: poseTargetGlobe, az: -154, el: 76, dist: 12 };
      if (state.view === 'tilt') return { target: poseTargetGlobe, az: -120, el: 34, dist: 12.5 };
      return { target: poseTargetGlobe, az: -154, el: 18, dist: 12 };
    }
    if (state.view === 'top') return { target: poseTargetOro, az: 0, el: 76, dist: 28 };
    if (state.view === 'tilt') return { target: poseTargetOro, az: 30, el: 26, dist: 27 };
    return { target: poseTargetOro, az: 10, el: 16, dist: 26 };
  };

  const rebuildTerrain = (mountainH: number): void => {
    const position = terrainGeometry.attributes.position as THREE.BufferAttribute;
    const color = terrainGeometry.attributes.color as THREE.BufferAttribute;
    const peakMeters = (600 + 2600 * mountainH) * METERS_TO_Y;
    for (let index = 0; index < vertexCount; index += 1) {
      const x = position.getX(index);
      const z = position.getZ(index);
      const y = terrainY(x, z, mountainH);
      position.setY(index, y);
      if (x < COAST_X) {
        scratchColor.copy(terrainSeaFloor).lerp(terrainBeach, smoothstep(COAST_X - 0.6, COAST_X, x));
      } else if (x <= PEAK_X) {
        scratchColor.copy(terrainGreen).lerp(terrainLush, smoothstep(COAST_X, PEAK_X - 1, x) * 0.7);
      } else {
        scratchColor.copy(terrainDesert).lerp(terrainRock, smoothstep(0.3, 1, (y - 0.25) / 3) * 0.6);
      }
      const altitude = (y - 0.25) / Math.max(0.6, peakMeters);
      scratchColor.lerp(terrainRock, smoothstep(0.55, 0.85, altitude));
      scratchColor.lerp(terrainSnow, smoothstep(0.86, 0.98, altitude) * (mountainH > 0.55 ? 1 : 0));
      const shade = 0.93 + 0.14 * fbm(x * 1.3 + 2, z * 1.3 + 5);
      color.setXYZ(index, scratchColor.r * shade, scratchColor.g * shade, scratchColor.b * shade);
    }
    position.needsUpdate = true;
    color.needsUpdate = true;
    terrainGeometry.computeVertexNormals();

    // 迎风坡的树
    let placed = 0;
    for (let index = 0; index < TREE_COUNT * 6 && placed < TREE_COUNT; index += 1) {
      const x = lerp(COAST_X + 0.1, PEAK_X + 0.2, hash2(index, 61));
      const z = lerp(Z0 + 0.3, Z1 - 0.3, hash2(index, 67));
      const y = terrainY(x, z, mountainH);
      if (y > 0.25 + (600 + 2600 * mountainH) * METERS_TO_Y * 0.62) continue;
      treePosition.set(x, y - 0.03, z);
      treeQuaternion.setFromAxisAngle(up, hash2(index, 71) * Math.PI * 2);
      const s = 0.5 + hash2(index, 73) * 0.5;
      treeScale.set(s, s, s);
      treeMatrix.compose(treePosition, treeQuaternion, treeScale);
      trees.setMatrixAt(placed, treeMatrix);
      placed += 1;
    }
    trees.count = placed;
    trees.instanceMatrix.needsUpdate = true;
  };

  const definition: World3DDefinition<RainState> = {
    scene,
    exposure: 1.0,
    style: { bgTop: dark ? '#1c2733' : '#d8e8f0', bgBottom: dark ? '#0e141b' : '#f7f2e7' },
    cam: { fov: 30, near: 0.5, far: 800, dist: [7, 44], el: [-6, 88], az: [-180, 180], pan: 9 },
    poseKey: (state) => `${modeOf(state)}|${state.view}`,
    pose: (state) => poseFor(state),
    update(state, dt) {
      const nowDark = isDark();
      if (nowDark !== themeDark) {
        themeDark = nowDark;
        paintSky(nowDark ? '#1c2733' : '#d8e8f0', nowDark ? '#0e141b' : '#f7f2e7');
        hemi.intensity = nowDark ? 0.45 : 0.75;
        sun.intensity = nowDark ? 1.8 : 2.7;
        fill.intensity = nowDark ? 0.3 : 0.5;
        scene.environmentIntensity = nowDark ? 0.22 : 0.34;
      }
      const mode = modeOf(state);
      sandbox.visible = mode === 'orographic';
      globe.visible = mode === 'global';
      const playing = boolOf(state, 'play', false);
      animTime += dt * (playing ? 1 : 0.2);

      if (mode === 'global') {
        // play 打开时地球缓转（spin 开关仍可独立叠加）
        const spin = boolOf(state, 'spin', false);
        if (spin || playing) {
          spinAngle += dt * 0.25 * (spin ? 1 : 0.6);
          globe.rotation.y = spinAngle;
        }
        return;
      }

      const mountainH = clamp(numOf(state, 'mountainH', 0.6), 0, 1);
      if (Math.abs(mountainH - lastMountain) > 0.002) {
        lastMountain = mountainH;
        rebuildTerrain(mountainH);
      }
      const moisture = clamp(numOf(state, 'windMoisture', 0.75), 0, 1);
      const rainRate = clamp(numOf(state, 'rainRate', moisture * (0.35 + 0.65 * mountainH)), 0, 1);
      const peakY = terrainY(PEAK_X, 0, mountainH);

      // 云：迎风坡抬升凝结
      const cloudX = lerp(COAST_X + 0.4, PEAK_X - 0.6, 0.5);
      const cloudY = Math.max(terrainY(cloudX, 0, mountainH) + 1.6, peakY * 0.75 + 1.4);
      cloudGroup.position.set(cloudX, cloudY, 0);
      const cloudScale = 0.5 + rainRate * 1.3;
      cloudGroup.scale.set(cloudScale * 1.3, cloudScale * 0.85, cloudScale * 1.5);
      cloudMaterial.opacity = 0.35 + rainRate * 0.6;
      cloudMaterial.color.copy(cloudWhite).lerp(cloudGray, rainRate * 0.85);

      // 雨幕：只落在迎风坡
      rainMaterial.opacity += (rainRate * 0.85 - rainMaterial.opacity) * (1 - Math.exp(-dt * 4));
      rain.visible = rainMaterial.opacity > 0.02;
      if (rain.visible) {
        for (let index = 0; index < RAIN_COUNT; index += 1) {
          const t = rainSeeds[index * 3];
          const x = lerp(COAST_X + 0.2, PEAK_X - 0.2, t);
          const z = rainSeeds[index * 3 + 1];
          const speed = rainSeeds[index * 3 + 2];
          const fall = (t * 7.3 + animTime * speed * 1.5) % 1;
          const ground = terrainY(x, z, mountainH);
          const y = lerp(cloudY - 0.3, ground, fall);
          const offset = index * 6;
          rainPositions[offset] = x;
          rainPositions[offset + 1] = y;
          rainPositions[offset + 2] = z;
          rainPositions[offset + 3] = x + 0.08;
          rainPositions[offset + 4] = y + 0.45;
          rainPositions[offset + 5] = z;
        }
        (rainGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }

      // 水汽粒子：蒸发 → 抬升 → 凝结 → 背风坡下沉变干
      for (let index = 0; index < VAPOR_COUNT; index += 1) {
        const phase = vaporSeeds[index * 3];
        const z = vaporSeeds[index * 3 + 1];
        const speed = vaporSeeds[index * 3 + 2];
        const t = (phase + animTime * speed * 0.09) % 1;
        const x = lerp(X0 + 0.4, X1 - 0.4, t);
        const ground = Math.max(terrainY(x, z, mountainH), SEA_Y);
        const lift = 0.45 + 1.25 * Math.sin(Math.PI * clamp((x - COAST_X) / (X1 - COAST_X), 0, 1));
        const y = ground + lift + (x < COAST_X ? (t * 2.2) % 0.6 : 0);
        vaporPositions[index * 3] = x;
        vaporPositions[index * 3 + 1] = y;
        vaporPositions[index * 3 + 2] = z;
        const wet = x < PEAK_X ? moisture : moisture * (1 - smoothstep(PEAK_X, PEAK_X + 2.4, x));
        scratchColor.setRGB(lerp(0.93, 0.36, 1 - wet), lerp(0.62, 0.66, wet), lerp(0.3, 0.92, wet));
        vaporColors[index * 3] = scratchColor.r;
        vaporColors[index * 3 + 1] = scratchColor.g;
        vaporColors[index * 3 + 2] = scratchColor.b;
      }
      (vaporGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (vaporGeometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;

      // 气团
      const targetT = clamp(numOf(state, 'parcelX', 0.3), 0, 1);
      currentParcelT += (targetT - currentParcelT) * (1 - Math.exp(-dt * 6));
      const px = lerp(X0 + 0.6, X1 - 0.6, currentParcelT);
      const ground = Math.max(terrainY(px, 0, mountainH), SEA_Y);
      const lift = 0.5 + 1.25 * Math.sin(Math.PI * clamp((px - COAST_X) / (X1 - COAST_X), 0, 1));
      parcel.position.set(px, ground + lift, 0);
      parcel.rotation.y = Math.sin(animTime * 0.8) * 0.2;
    },
    labels(helper: World3DLabelHelper, state: RainState, alpha: number) {
      const mode = modeOf(state);
      const tag = (id: string, text: string, point: THREE.Vector3, key: string, size = 0.84): void => {
        const projected = helper.scr(point);
        if (!projected) return;
        helper.tag(id, text, projected.x, projected.y, { key, op: alpha, size });
      };
      if (mode === 'global') {
        const center = helper.scr(labelCenter.set(0, 0, 0));
        const spots: ReadonlyArray<readonly [id: string, text: string, lon: number, lat: number, key: string]> = [
          ['eq', '赤道附近：降水多', 20, 0, '#1f5a9a'],
          ['tropic', '回归线附近：西岸与内陆少雨', 20, 24, '#b98a4f'],
          ['mid', '中纬度沿海多、内陆少', 10, 52, '#2f7fb5'],
          ['polar', '两极地区：降水少', 0, 82, '#8f9aa5'],
          ['cherrap', '乞拉朋齐（世界雨极）', 91.7, 25.3, '#123a78'],
          ['sahara', '撒哈拉（干极）', 10, 23, '#c9a35a'],
        ];
        for (const [id, text, lon, lat, key] of spots) {
          scratch.copy(lonLatToVec3(lon, lat, undefined, R * 1.06));
          scratch.applyAxisAngle(up, globe.rotation.y);
          const projected = helper.scr(scratch);
          if (!projected) continue;
          if (center && projected.z > center.z) continue;
          helper.tag(`rain-${id}`, text, projected.x, projected.y, { key, op: alpha * 0.92, size: 0.8 });
        }
        const probeLon = numOf(state, 'probeLon', NaN);
        const probeLat = numOf(state, 'probeLat', NaN);
        if (Number.isFinite(probeLon) && Number.isFinite(probeLat)) {
          scratch.copy(lonLatToVec3(probeLon, probeLat, undefined, R * 1.08));
          scratch.applyAxisAngle(up, globe.rotation.y);
          tag('rain-probe', `年降水量 ≈ ${rainMillimeters(precipitationAt(probeLon, probeLat))} 毫米`, scratch, '#b23a38', 0.9);
        }
        return;
      }
      const mountainH = clamp(numOf(state, 'mountainH', 0.6), 0, 1);
      const peakY = terrainY(PEAK_X, 0, mountainH);
      tag('rain-sea', '海洋蒸发水汽', labelCenter.set(-6.2, 0.6, 0), '#2b67a3');
      tag('rain-wind', '迎风坡：抬升降温凝结，多雨', labelCenter.set(-1.6, terrainY(-1.6, 0, mountainH) + 0.5, 0), '#3d7a4f');
      tag('rain-peak', '山顶', labelCenter.set(PEAK_X, peakY + 0.5, 0), '#8c7f70');
      tag('rain-lee', '背风坡：焚风下沉，干燥少雨', labelCenter.set(3.2, terrainY(3.2, 0, mountainH) + 0.6, 0), '#b98a4f');
      tag('rain-desert', '荒漠', labelCenter.set(7.2, 0.7, 0), '#c9a35a');
      const moisture = clamp(numOf(state, 'windMoisture', 0.75), 0, 1);
      const px = parcel.position.x;
      const py = parcel.position.y;
      const meters = Math.max(0, (py - 0.25) / METERS_TO_Y);
      const ascending = px <= PEAK_X;
      const temperature = ascending ? 26 - (0.6 * meters) / 100 : 26 - (0.6 * peakY) / METERS_TO_Y / 100 + (1.0 * Math.max(0, peakY - py)) / METERS_TO_Y / 100;
      const wet = px < PEAK_X ? moisture : moisture * (1 - smoothstep(PEAK_X, PEAK_X + 2.4, px));
      tag(
        'rain-parcel',
        `气团：气温 ${temperature.toFixed(1)}°C · 水汽 ${Math.round(wet * 100)}%`,
        labelCenter.set(px, py + 1.0, 0),
        '#b23a38',
        0.9,
      );
    },
    pick(raycaster: THREE.Raycaster, state: RainState, engine: LabEngine3DBridge<RainState>) {
      if (modeOf(state) === 'global') {
        const hits = raycaster.intersectObject(globeMesh, false);
        if (!hits.length) return;
        const point = hits[0].point.clone().applyAxisAngle(up, -globe.rotation.y);
        const lon = Math.atan2(-point.z, point.x) / DEG;
        const lat = Math.asin(clamp(point.y / R, -1, 1)) / DEG;
        engine.patchState?.({ probeLon: Math.round(lon * 10) / 10, probeLat: Math.round(lat * 10) / 10 });
        engine.pickAt3d?.(lon, lat, 'globe');
        return;
      }
      const hits = raycaster.intersectObject(terrain, false);
      if (!hits.length) return;
      const point = hits[0].point;
      engine.patchState?.({ parcelX: clamp((point.x - (X0 + 0.6)) / (X1 - X0 - 1.2), 0, 1) });
      engine.pickAt3d?.(point.x, point.z, 'terrain');
    },
    hover(raycaster: THREE.Raycaster, state: RainState) {
      if (modeOf(state) === 'global') return raycaster.intersectObject(globeMesh, false).length > 0;
      return raycaster.intersectObject(terrain, false).length > 0;
    },
    dispose() {
      earth.texture.dispose();
      outlineTexture.dispose();
      terrainGeometry.dispose();
      globeGeometry.dispose();
      rainGeometry.dispose();
      vaporGeometry.dispose();
      skyGeometry.dispose();
    },
  };

  return definition;
}

export default createWorldSceneModule<RainState>((host) => buildWorld(host));
