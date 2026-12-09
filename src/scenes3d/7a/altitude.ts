/**
 * `/altitude` 山顶为什么冷 —— Pattern B 世界场景（三视角联动）。
 *
 * 对照规格 §3.1-15：
 * ① `mountain` 乞力马扎罗式赤道高山 3D 垂直带谱沙盘：热带稀树草原 → 热带雨林 → 山地草甸 → 高山荒漠 → 动态雪线，
 *    3D 登山小人随 `elevationM` 沿登山路线上下移动，旁边的 3D 温度计水银柱按「每升高 100 米降 0.6°C」实时升降；
 * ② `globe` 全球气温 3D 等温面地球仪：按纬度 + 海陆 + 季节（`month` / `hemi`）计算气温场，
 *    球面着色并实时重算 0°C / 10°C / 20°C 等温线；
 * ③ `sandwater` 沙盘与水盆日照升温对比装置：同一盏灯下沙升温快、降温也快，水升温慢、降温慢，
 *    背后的 3D 温度曲线随 `sandWaterStep` 逐步生长。
 *
 * 联动字段：`elevationM`、`baseTemp`（雪线 = baseTemp ÷ 0.6 × 100 米）、`month`、`hemi`、`sandWaterStep`、
 * `sceneMode`；缺省时按 `step` 给出合理默认。明暗主题、鼠标与触控手势、点击拾取与完整 dispose 均已实现。
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DDefinition,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule } from '@/components/three/worldHost';
import { createEarthTexture } from '@/components/three/globeUtils';
import { createTreeGeometries } from '@/components/three/props';
import { canvas2d } from '@/components/three/room3d';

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

// ───────────────────────── 垂直带谱常量 ─────────────────────────
/** 沙盘上「海拔 6000 米」对应的世界高度 */
const PEAK_M = 6000;
const PEAK_Y = 7.4;
const HALF = 8;
interface Band {
  readonly key: string;
  readonly name: string;
  readonly from: number;
  readonly to: number;
  readonly color: string;
}
const BANDS: readonly Band[] = [
  { key: 'savanna', name: '热带稀树草原', from: 0, to: 1000, color: '#c8b65a' },
  { key: 'forest', name: '热带雨林', from: 1000, to: 2200, color: '#3d7a3a' },
  { key: 'meadow', name: '山地草甸', from: 2200, to: 3600, color: '#8cae5b' },
  { key: 'alpine', name: '高山荒漠', from: 3600, to: 5000, color: '#9b8d79' },
];
const SNOW_COLOR = '#f4f8fb';
/** 每升高 100 米气温下降 0.6°C */
const LAPSE = 0.6;

const metersToY = (meters: number): number => (clamp(meters, 0, PEAK_M) / PEAK_M) * PEAK_Y;

/** 乞力马扎罗式火山锥：宽缓山体 + 平顶 + 火山口（示意，不按比例） */
function mountainMeters(x: number, z: number): number {
  const radius = Math.hypot(x, z);
  const t = clamp(1 - radius / 7.7, 0, 1);
  const cone = Math.pow(t, 1.5);
  const capped = Math.min(cone, 0.93) + 0.07 * smoothstep(0.82, 1, cone);
  const crater = 0.075 * Math.exp(-((radius / 0.6) ** 2));
  const noise = (fbm(x * 0.55 + 5, z * 0.55 + 9) - 0.5) * 0.12 * (0.25 + t);
  return clamp(capped - crater + noise, 0, 1) * PEAK_M;
}

/** 登山路线：自山脚沿螺旋线登到火山口沿 */
function pathPoint(t: number, out: THREE.Vector3): THREE.Vector3 {
  const radius = lerp(7.3, 0.72, t);
  const angle = 0.6 + t * 0.95;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  return out.set(x, metersToY(mountainMeters(x, z)), z);
}

/** 沿登山路线找到海拔为 meters 的位置 */
function pathAtMeters(meters: number, out: THREE.Vector3): THREE.Vector3 {
  let lo = 0;
  let hi = 1;
  for (let index = 0; index < 24; index += 1) {
    const mid = (lo + hi) / 2;
    pathPoint(mid, out);
    if (mountainMeters(out.x, out.z) < meters) lo = mid;
    else hi = mid;
  }
  return pathPoint((lo + hi) / 2, out);
}

// ───────────────────────── 气温色阶 ─────────────────────────
const TEMP_STOPS: ReadonlyArray<readonly [number, string]> = [
  [-35, '#241f6b'],
  [-20, '#2f4fa8'],
  [-10, '#3f86c8'],
  [0, '#a6dcea'],
  [10, '#72c06f'],
  [20, '#f2d24b'],
  [28, '#ea7b2d'],
  [36, '#b3261e'],
];
const tempLerpColor = new THREE.Color();
function tempColor(temperature: number, out: THREE.Color): THREE.Color {
  if (temperature <= TEMP_STOPS[0][0]) return out.set(TEMP_STOPS[0][1]);
  for (let index = 1; index < TEMP_STOPS.length; index += 1) {
    const [t1, c1] = TEMP_STOPS[index];
    const [t0, c0] = TEMP_STOPS[index - 1];
    if (temperature <= t1) {
      const k = (temperature - t0) / (t1 - t0);
      return out.set(c0).lerp(tempLerpColor.set(c1), k);
    }
  }
  return out.set(TEMP_STOPS[TEMP_STOPS.length - 1][1]);
}

// ───────────────────────── 状态 ─────────────────────────
interface AltitudeState extends BaseLab3DState {
  sceneMode?: string;
  elevationM?: number;
  baseTemp?: number;
  month?: number;
  hemi?: string;
  sandWaterStep?: number;
}

const R = 3;

/** 沙水实验四个步骤的目标温度（沙、水） */
const SAND_WATER_STEPS: ReadonlyArray<readonly [label: string, sand: number, water: number, lamp: number]> = [
  ['开始日照', 20, 20, 1],
  ['日照中：沙升温快', 33, 24.5, 1],
  ['停止日照：沙降温快', 24, 23, 0],
  ['夜里：水反而更暖', 18, 21.5, 0],
];

function buildWorld(host: { renderer: THREE.WebGLRenderer; envTexture: THREE.Texture; coarse: boolean }): World3DDefinition<AltitudeState> {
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
  paintSky(dark ? '#1c2733' : '#dcebf2', dark ? '#0e141b' : '#f7f2e7');

  const hemi = new THREE.HemisphereLight('#eef4fb', '#6f6352', dark ? 0.45 : 0.75);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff2d8', dark ? 1.8 : 2.7);
  sun.position.set(-8, 13, 8);
  sun.castShadow = true;
  const shadowSize = host.coarse ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -14;
  sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 14;
  sun.shadow.camera.bottom = -14;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const fill = new THREE.DirectionalLight('#cfe0f5', dark ? 0.3 : 0.5);
  fill.position.set(9, 4, -8);
  scene.add(fill);

  // ═════════════════════ ① 高山垂直带谱沙盘 ═════════════════════
  const mountain = new THREE.Group();
  mountain.name = 'altitude-mountain';
  scene.add(mountain);

  const SEG = host.coarse ? 72 : 110;
  const terrainGeometry = new THREE.BufferGeometry();
  const vertexCount = (SEG + 1) * (SEG + 1);
  const terrainPositions = new Float32Array(vertexCount * 3);
  const terrainColors = new Float32Array(vertexCount * 3);
  const terrainHeights = new Float32Array(vertexCount);
  for (let row = 0; row <= SEG; row += 1) {
    for (let col = 0; col <= SEG; col += 1) {
      const index = row * (SEG + 1) + col;
      const x = -HALF + (col / SEG) * HALF * 2;
      const z = -HALF + (row / SEG) * HALF * 2;
      const meters = mountainMeters(x, z);
      terrainHeights[index] = meters;
      terrainPositions[index * 3] = x;
      terrainPositions[index * 3 + 1] = metersToY(meters);
      terrainPositions[index * 3 + 2] = z;
    }
  }
  const terrainIndices: number[] = [];
  for (let row = 0; row < SEG; row += 1) {
    for (let col = 0; col < SEG; col += 1) {
      const a = row * (SEG + 1) + col;
      const b = a + 1;
      const c = a + SEG + 1;
      const d = c + 1;
      terrainIndices.push(a, c, b, b, c, d);
    }
  }
  terrainGeometry.setAttribute('position', new THREE.BufferAttribute(terrainPositions, 3));
  terrainGeometry.setAttribute('color', new THREE.BufferAttribute(terrainColors, 3));
  terrainGeometry.setIndex(terrainIndices);
  terrainGeometry.computeVertexNormals();
  const terrainMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  const terrain = new THREE.Mesh(terrainGeometry, terrainMaterial);
  terrain.receiveShadow = true;
  terrain.castShadow = true;
  mountain.add(terrain);

  const block = new THREE.Mesh(
    new THREE.BoxGeometry(HALF * 2 + 0.3, 1.5, HALF * 2 + 0.3),
    new THREE.MeshStandardMaterial({ color: '#8b6b4a', roughness: 0.92 }),
  );
  block.position.y = -0.76;
  block.receiveShadow = true;
  mountain.add(block);
  const blockBase = new THREE.Mesh(
    new THREE.BoxGeometry(HALF * 2 + 0.9, 0.35, HALF * 2 + 0.9),
    new THREE.MeshStandardMaterial({ color: '#5d4631', roughness: 0.9 }),
  );
  blockBase.position.y = -1.68;
  mountain.add(blockBase);

  // 植被：稀树草原（稀疏阔叶）+ 雨林（密）+ 草甸（稀疏针叶）
  const treeGeometries = createTreeGeometries();
  const treeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const scatter = (geometry: THREE.BufferGeometry, count: number, from: number, to: number, minScale: number, maxScale: number, seed: number): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, treeMaterial, count);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    let placed = 0;
    let attempt = 0;
    while (placed < count && attempt < count * 24) {
      attempt += 1;
      const x = (hash2(attempt, seed) - 0.5) * HALF * 2;
      const z = (hash2(attempt, seed + 7) - 0.5) * HALF * 2;
      const meters = mountainMeters(x, z);
      if (meters < from || meters > to) continue;
      position.set(x, metersToY(meters) - 0.02, z);
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(attempt, seed + 13) * Math.PI * 2);
      const s = lerp(minScale, maxScale, hash2(attempt, seed + 21));
      scale.set(s, s * (0.9 + hash2(attempt, seed + 29) * 0.3), s);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(placed, matrix);
      placed += 1;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  mountain.add(scatter(treeGeometries.broadleaf, host.coarse ? 60 : 150, 0, 1000, 0.5, 0.85, 11));
  mountain.add(scatter(treeGeometries.broadleaf, host.coarse ? 320 : 820, 1000, 2200, 0.55, 0.95, 23));
  mountain.add(scatter(treeGeometries.pine, host.coarse ? 40 : 110, 2200, 3300, 0.45, 0.75, 37));

  // 登山小人
  const climber = new THREE.Group();
  const jacket = new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.7 });
  const skin = new THREE.MeshStandardMaterial({ color: '#e8b98f', roughness: 0.8 });
  const pack = new THREE.MeshStandardMaterial({ color: '#2f4a63', roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.32, 6, 12), jacket);
  body.position.y = 0.36;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), skin);
  head.position.y = 0.72;
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.14), pack);
  backpack.position.set(0, 0.42, -0.17);
  const legLeft = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.2, 4, 8), pack);
  legLeft.position.set(-0.07, 0.13, 0);
  const legRight = legLeft.clone();
  legRight.position.x = 0.07;
  climber.add(body, head, backpack, legLeft, legRight);
  climber.scale.setScalar(1.5);
  climber.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) mesh.castShadow = true;
  });
  climber.userData = { part: 'climber', name: '登山者' };
  mountain.add(climber);

  // 3D 温度计
  const thermometer = new THREE.Group();
  thermometer.position.set(HALF + 1.5, -1.5, 1.2);
  const tubeGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 4.2, 20, 1, true),
    new THREE.MeshStandardMaterial({ color: '#eaf4fb', roughness: 0.08, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  );
  tubeGlass.position.y = 2.9;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 16), new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.3 }));
  bulb.position.y = 0.4;
  const mercury = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 1, 14, 1),
    new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.3, emissive: '#7a1712', emissiveIntensity: 0.35 }),
  );
  mercury.position.y = 0.8;
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 4.6, 0.12),
    new THREE.MeshStandardMaterial({ color: '#f4ecdc', roughness: 0.85 }),
  );
  board.position.set(0, 2.6, -0.22);
  const ticks: THREE.Mesh[] = [];
  const tickMaterial = new THREE.MeshBasicMaterial({ color: '#2f261e' });
  for (let index = 0; index <= 12; index += 1) {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(index % 2 === 0 ? 0.34 : 0.2, 0.025, 0.02), tickMaterial);
    tick.position.set(0.34, 0.8 + index * 0.3, -0.14);
    thermometer.add(tick);
    ticks.push(tick);
  }
  thermometer.add(tubeGlass, bulb, mercury, board);
  mountain.add(thermometer);

  // 峰顶飘雪
  const SNOW_COUNT = 260;
  const snowPositions = new Float32Array(SNOW_COUNT * 3);
  const snowSeeds = new Float32Array(SNOW_COUNT * 3);
  for (let index = 0; index < SNOW_COUNT; index += 1) {
    snowSeeds[index * 3] = (hash2(index, 41) - 0.5) * 3.4;
    snowSeeds[index * 3 + 1] = hash2(index, 43);
    snowSeeds[index * 3 + 2] = (hash2(index, 47) - 0.5) * 3.4;
  }
  const snowGeometry = new THREE.BufferGeometry();
  snowGeometry.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const snowMaterial = new THREE.PointsMaterial({
    size: 0.16,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    color: '#ffffff',
  });
  const snowPoints = new THREE.Points(snowGeometry, snowMaterial);
  snowPoints.frustumCulled = false;
  mountain.add(snowPoints);

  // ═════════════════════ ② 全球气温等温面地球仪 ═════════════════════
  const globe = new THREE.Group();
  globe.name = 'altitude-globe';
  globe.visible = false;
  scene.add(globe);
  const earth = createEarthTexture(host.renderer, { width: 1024, height: 512 });
  // 从程序化地球贴图里取海陆掩膜（海面像素蓝通道显著高于红通道）
  const landMask = new Uint8Array(360 * 180);
  {
    const ctx = earth.canvas.getContext('2d');
    if (ctx) {
      const image = ctx.getImageData(0, 0, earth.canvas.width, earth.canvas.height);
      const data = image.data;
      for (let lat = 0; lat < 180; lat += 1) {
        for (let lon = 0; lon < 360; lon += 1) {
          const px = Math.min(earth.canvas.width - 1, Math.floor(((lon + 0.5) / 360) * earth.canvas.width));
          const py = Math.min(earth.canvas.height - 1, Math.floor(((lat + 0.5) / 180) * earth.canvas.height));
          const index = (py * earth.canvas.width + px) * 4;
          landMask[lat * 360 + lon] = data[index + 2] > data[index] + 40 ? 0 : 1;
        }
      }
    }
  }
  const isLandAt = (lon: number, lat: number): boolean => {
    const li = ((Math.round(lon + 180) % 360) + 360) % 360;
    const la = clamp(Math.round(90 - lat), 0, 179);
    return landMask[la * 360 + li] === 1;
  };

  const GLOBE_SEG_W = 144;
  const GLOBE_SEG_H = 96;
  const globeGeometry = new THREE.SphereGeometry(R, GLOBE_SEG_W, GLOBE_SEG_H);
  const globeColors = new Float32Array(globeGeometry.attributes.position.count * 3);
  globeGeometry.setAttribute('color', new THREE.BufferAttribute(globeColors, 3));
  const globeMaterial = new THREE.MeshStandardMaterial({ map: earth.texture, vertexColors: true, roughness: 0.8 });
  const globeMesh = new THREE.Mesh(globeGeometry, globeMaterial);
  globe.add(globeMesh);
  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.05, 48, 32),
    new THREE.MeshBasicMaterial({ color: '#a8d4f5', transparent: true, opacity: 0.14, side: THREE.BackSide, depthWrite: false }),
  );
  globe.add(atmosphere);

  const ISOTHERMS = [-20, -10, 0, 10, 20] as const;
  const isothermColors: Record<number, string> = { [-20]: '#6a4fa3', [-10]: '#3f86c8', 0: '#ffffff', 10: '#f2d24b', 20: '#ea7b2d' };
  const isothermLines = new Map<number, { north: THREE.Line; south: THREE.Line }>();
  const ISO_STEPS = 180;
  for (const value of ISOTHERMS) {
    const make = (): THREE.Line => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ISO_STEPS + 1) * 3), 3));
      const line = new THREE.Line(
        geometry,
        new THREE.LineBasicMaterial({ color: isothermColors[value], toneMapped: false, transparent: true, opacity: 0.95 }),
      );
      line.frustumCulled = false;
      globe.add(line);
      return line;
    };
    isothermLines.set(value, { north: make(), south: make() });
  }

  const tempAt = (lon: number, lat: number, month: number): number => {
    const absLat = Math.abs(lat);
    const base = 28 - 46 * Math.pow(Math.sin(absLat * DEG), 1.7);
    const season = Math.cos(((month - 1) / 12) * Math.PI * 2);
    const hemiSign = lat >= 0 ? 1 : -1;
    const seasonal = -season * hemiSign * (absLat / 90) * 20;
    const land = isLandAt(lon, lat) ? 1 : 0;
    const continental = land * (-season * hemiSign * (absLat / 90) * 8 + 1.5);
    // 极地冰盖：保证气温随纬度单调递减，等温线才能稳定求解
    const polarCap = -10 * smoothstep(68, 90, absLat);
    return base + seasonal + continental + polarCap;
  };

  // ═════════════════════ ③ 沙盘与水盆日照升温对比装置 ═════════════════════
  const lab = new THREE.Group();
  lab.name = 'altitude-sandwater';
  lab.visible = false;
  scene.add(lab);
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(13, 0.4, 7.4),
    new THREE.MeshStandardMaterial({ color: '#8a6a48', roughness: 0.85 }),
  );
  table.position.y = -0.2;
  table.receiveShadow = true;
  lab.add(table);
  const trayMaterial = new THREE.MeshStandardMaterial({ color: '#d8dee3', roughness: 0.4, metalness: 0.3 });
  const sand = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 0.5, 2.8),
    new THREE.MeshStandardMaterial({ color: '#d9b676', roughness: 0.95 }),
  );
  sand.position.set(-2.7, 0.25, 0.4);
  const water = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 0.46, 2.8),
    new THREE.MeshStandardMaterial({ color: '#3d86bd', roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.86 }),
  );
  water.position.set(2.7, 0.23, 0.4);
  const trayLeft = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.6, 3.1), trayMaterial);
  trayLeft.position.set(-2.7, 0.02, 0.4);
  const trayRight = trayLeft.clone();
  trayRight.position.x = 2.7;
  for (const mesh of [sand, water, trayLeft, trayRight]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    lab.add(mesh);
  }
  const makeThermometer = (x: number): { group: THREE.Group; mercury: THREE.Mesh } => {
    const group = new THREE.Group();
    group.position.set(x, 0.4, 0.4);
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 1.9, 14, 1, true),
      new THREE.MeshStandardMaterial({ color: '#eef6fb', roughness: 0.08, transparent: true, opacity: 0.4, side: THREE.DoubleSide }),
    );
    glass.position.y = 1.15;
    const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.3 }));
    bulbMesh.position.y = 0.16;
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1, 10, 1),
      new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.3, emissive: '#7a1712', emissiveIntensity: 0.35 }),
    );
    group.add(glass, bulbMesh, column);
    lab.add(group);
    return { group, mercury: column };
  };
  const sandThermometer = makeThermometer(-2.7);
  const waterThermometer = makeThermometer(2.7);

  // 台灯（模拟太阳）
  const lamp = new THREE.Group();
  lamp.position.set(0, 0, -0.6);
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.18, 24), new THREE.MeshStandardMaterial({ color: '#3b434a', roughness: 0.5, metalness: 0.4 }));
  lampBase.position.y = 0.09;
  const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.2, 10), new THREE.MeshStandardMaterial({ color: '#3b434a', roughness: 0.5, metalness: 0.4 }));
  lampArm.position.set(0, 2.7, -0.5);
  lampArm.rotation.x = 0.18;
  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 1.1, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: '#c9771a', roughness: 0.5, side: THREE.DoubleSide }),
  );
  lampShade.position.set(0, 5.2, 0.3);
  const lampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 18, 14),
    new THREE.MeshBasicMaterial({ color: '#fff1b8', toneMapped: false }),
  );
  lampBulb.position.set(0, 4.85, 0.3);
  const lampLight = new THREE.PointLight('#ffe9a8', 0, 26, 1.2);
  lampLight.position.set(0, 4.6, 0.4);
  const lampCone = new THREE.Mesh(
    new THREE.ConeGeometry(3.2, 4.6, 28, 1, true),
    new THREE.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  );
  lampCone.position.set(0, 2.4, 0.4);
  lamp.add(lampBase, lampArm, lampShade, lampBulb, lampLight, lampCone);
  lab.add(lamp);

  // 温度曲线板
  const chart = new THREE.Group();
  chart.position.set(0, 0.1, -3.2);
  const chartBoard = new THREE.Mesh(
    new THREE.BoxGeometry(8.4, 4.4, 0.14),
    new THREE.MeshStandardMaterial({ color: '#f6efdf', roughness: 0.9 }),
  );
  chartBoard.position.y = 2.3;
  chart.add(chartBoard);
  const CHART_POINTS = 48;
  const sandCurveGeometry = new THREE.BufferGeometry();
  sandCurveGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CHART_POINTS * 3), 3));
  const waterCurveGeometry = new THREE.BufferGeometry();
  waterCurveGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CHART_POINTS * 3), 3));
  const sandCurve = new THREE.Line(sandCurveGeometry, new THREE.LineBasicMaterial({ color: '#c0392b', toneMapped: false }));
  const waterCurve = new THREE.Line(waterCurveGeometry, new THREE.LineBasicMaterial({ color: '#2b67a3', toneMapped: false }));
  sandCurve.frustumCulled = false;
  waterCurve.frustumCulled = false;
  chart.add(sandCurve, waterCurve);
  const chartDots: THREE.Mesh[] = [];
  const dotGeometry = new THREE.SphereGeometry(0.09, 10, 8);
  for (let index = 0; index < 8; index += 1) {
    const dot = new THREE.Mesh(dotGeometry, new THREE.MeshBasicMaterial({ color: index % 2 === 0 ? '#c0392b' : '#2b67a3', toneMapped: false }));
    chart.add(dot);
    chartDots.push(dot);
  }
  lab.add(chart);

  /** 沙水实验全过程（0→1）的温度曲线 */
  const sandSeries = (t: number): number => {
    if (t < 0.5) return 20 + 13 * smoothstep(0, 0.5, t);
    return 33 - 15 * smoothstep(0.5, 1, t);
  };
  const waterSeries = (t: number): number => {
    if (t < 0.5) return 20 + 4.5 * smoothstep(0, 0.5, t);
    return 24.5 - 3 * smoothstep(0.5, 1, t);
  };

  // ── 运行状态 ──
  let themeDark = dark;
  let lastSnowline = -1;
  let lastMonth = -99;
  let lastHemi = '';
  let climberMeters = 1200;
  let sandTemp = 20;
  let waterTemp = 20;
  let lastStep = -1;
  let spinAngle = 0;
  const scratch = new THREE.Vector3();
  const scratchColor = new THREE.Color();
  const snowColor = new THREE.Color(SNOW_COLOR);
  const bandColors = BANDS.map((band) => new THREE.Color(band.color));
  const poseTargetOrigin = new THREE.Vector3();
  const poseTargetSand = new THREE.Vector3(0, 1.6, 0);
  const poseTargetMountain = new THREE.Vector3(0, 2.6, 0);
  const labelPoint = new THREE.Vector3();
  const axisY = new THREE.Vector3(0, 1, 0);

  /**
   * 视角按钮 → 场景模式的显式锁定。
   * 2D 侧 initialExtra 始终带 sceneMode（默认 'mountain'），若直接让它优先，
   * 「看气温地球 / 看沙水实验」两个视角按钮就永远切不动模式（审计 P0-5）。
   * 规则：viewSeq 递增（用户或 2D 显式 setView）时按 view 锁定模式；
   * sceneMode 自身变化（步骤切换 / 面板模式开关）时解除锁定，让 2D 意图重新生效。
   */
  let viewModeLock: 'mountain' | 'globe' | 'sandwater' | null = null;
  let lockViewSeq: number | undefined;
  let lockSceneMode: string | undefined;
  const syncViewModeLock = (state: AltitudeState): void => {
    const sceneMode = strOf(state, 'sceneMode', '');
    if (sceneMode !== lockSceneMode) {
      lockSceneMode = sceneMode;
      viewModeLock = null;
    }
    if (state.viewSeq !== lockViewSeq) {
      lockViewSeq = state.viewSeq;
      const view = state.view;
      viewModeLock = view === 'mountain' || view === 'globe' || view === 'sandwater' ? view : null;
    }
  };

  const modeOf = (state: AltitudeState): 'mountain' | 'globe' | 'sandwater' => {
    syncViewModeLock(state);
    // 用户显式点视角按钮（viewSeq 递增）指定了模式 → 优先于 initialExtra 里的默认 sceneMode
    if (viewModeLock) return viewModeLock;
    const explicit = strOf(state, 'sceneMode', '');
    if (explicit === 'mountain' || explicit === 'globe' || explicit === 'sandwater') return explicit;
    if (typeof state.sandWaterStep === 'number') return 'sandwater';
    if (state.view === 'sandwater') return 'sandwater';
    if (state.view === 'globe') return 'globe';
    return state.step === 2 ? 'globe' : 'mountain';
  };

  const poseFor = (state: AltitudeState): { target: THREE.Vector3; az: number; el: number; dist: number } => {
    const mode = modeOf(state);
    if (mode === 'globe') {
      const hemi = strOf(state, 'hemi', 'N');
      const az = hemi === 'S' ? 110 : -154;
      const el = hemi === 'S' ? -18 : 18;
      poseTargetOrigin.set(0, 0, 0);
      if (state.view === 'top') return { target: poseTargetOrigin, az, el: hemi === 'S' ? -78 : 78, dist: 12 };
      return { target: poseTargetOrigin, az, el, dist: 12 };
    }
    if (mode === 'sandwater') {
      if (state.view === 'top') return { target: poseTargetSand, az: 0, el: 78, dist: 20 };
      if (state.view === 'tilt') return { target: poseTargetSand, az: 34, el: 24, dist: 20 };
      return { target: poseTargetSand, az: 10, el: 18, dist: 19 };
    }
    if (state.view === 'top') return { target: poseTargetMountain, az: 0, el: 76, dist: 28 };
    if (state.view === 'tilt') return { target: poseTargetMountain, az: 42, el: 30, dist: 27 };
    return { target: poseTargetMountain, az: 24, el: 14, dist: 26 };
  };

  const repaintTerrain = (snowline: number): void => {
    const color = terrainGeometry.attributes.color as THREE.BufferAttribute;
    for (let index = 0; index < vertexCount; index += 1) {
      const meters = terrainHeights[index];
      scratchColor.copy(bandColors[0]);
      for (let band = 1; band < BANDS.length; band += 1) {
        const blend = smoothstep(BANDS[band].from - 60, BANDS[band].from + 60, meters);
        scratchColor.lerp(bandColors[band], blend);
      }
      const snow = smoothstep(snowline - 70, snowline + 70, meters);
      scratchColor.lerp(snowColor, snow);
      // 轻微的坡面明暗变化
      const shade = 0.92 + 0.16 * fbm(terrainPositions[index * 3] * 1.4 + 3, terrainPositions[index * 3 + 2] * 1.4 + 7);
      color.setXYZ(index, scratchColor.r * shade, scratchColor.g * shade, scratchColor.b * shade);
    }
    color.needsUpdate = true;
  };

  const repaintGlobe = (month: number): void => {
    const position = globeGeometry.attributes.position;
    const color = globeGeometry.attributes.color as THREE.BufferAttribute;
    for (let index = 0; index < position.count; index += 1) {
      const x = position.getX(index);
      const y = position.getY(index);
      const z = position.getZ(index);
      const lon = Math.atan2(-z, x) / DEG;
      const lat = Math.asin(clamp(y / R, -1, 1)) / DEG;
      tempColor(tempAt(lon, lat, month), scratchColor);
      color.setXYZ(index, scratchColor.r, scratchColor.g, scratchColor.b);
    }
    color.needsUpdate = true;

    for (const value of ISOTHERMS) {
      const pair = isothermLines.get(value);
      if (!pair) continue;
      for (const [line, sign] of [
        [pair.north, 1],
        [pair.south, -1],
      ] as Array<[THREE.Line, number]>) {
        const attribute = line.geometry.attributes.position as THREE.BufferAttribute;
        for (let step = 0; step <= ISO_STEPS; step += 1) {
          const lon = -180 + (step / ISO_STEPS) * 360;
          let lo = 0;
          let hi = 89.5;
          for (let iteration = 0; iteration < 18; iteration += 1) {
            const mid = (lo + hi) / 2;
            if (tempAt(lon, mid * sign, month) > value) lo = mid;
            else hi = mid;
          }
          const lat = ((lo + hi) / 2) * sign;
          const radius = R * 1.012;
          const cos = Math.cos(lat * DEG);
          attribute.setXYZ(step, cos * Math.cos(lon * DEG) * radius, Math.sin(lat * DEG) * radius, -cos * Math.sin(lon * DEG) * radius);
        }
        attribute.needsUpdate = true;
      }
    }
  };

  const definition: World3DDefinition<AltitudeState> = {
    scene,
    exposure: 1.0,
    style: { bgTop: dark ? '#1c2733' : '#dcebf2', bgBottom: dark ? '#0e141b' : '#f7f2e7' },
    cam: { fov: 30, near: 0.5, far: 800, dist: [7, 44], el: [-40, 88], az: [-180, 180], pan: 9 },
    // poseKey 只含离散量（模式 / 视角 / 南北半球开关），不含 elevationM、baseTemp、month 等连续滑块，
    // 因此拖滑块不会把相机拽回预设机位；hemi 是离散开关且决定地球仪朝向，故保留。
    poseKey: (state) => `${modeOf(state)}|${state.view}|${strOf(state, 'hemi', 'N')}`,
    pose: (state) => poseFor(state),
    update(state, dt, elapsed) {
      const nowDark = isDark();
      if (nowDark !== themeDark) {
        themeDark = nowDark;
        paintSky(nowDark ? '#1c2733' : '#dcebf2', nowDark ? '#0e141b' : '#f7f2e7');
        hemi.intensity = nowDark ? 0.45 : 0.75;
        sun.intensity = nowDark ? 1.8 : 2.7;
        fill.intensity = nowDark ? 0.3 : 0.5;
        scene.environmentIntensity = nowDark ? 0.22 : 0.34;
      }
      const mode = modeOf(state);
      mountain.visible = mode === 'mountain';
      globe.visible = mode === 'globe';
      lab.visible = mode === 'sandwater';

      if (mode === 'mountain') {
        const baseTemp = clamp(numOf(state, 'baseTemp', 27), -10, 40);
        const snowline = clamp((baseTemp / LAPSE) * 100, 0, PEAK_M);
        if (Math.abs(snowline - lastSnowline) > 4) {
          lastSnowline = snowline;
          repaintTerrain(snowline);
        }
        const targetMeters = clamp(numOf(state, 'elevationM', 1200), 0, PEAK_M - 60);
        climberMeters += (targetMeters - climberMeters) * (1 - Math.exp(-dt * 5));
        pathAtMeters(climberMeters, scratch);
        climber.position.copy(scratch);
        pathPoint(clamp((climberMeters / PEAK_M) + 0.02, 0, 1), scratch);
        climber.lookAt(scratch.x, climber.position.y, scratch.z);
        const temperature = baseTemp - (LAPSE * climberMeters) / 100;
        const level = clamp((temperature + 20) / 60, 0.02, 1);
        mercury.scale.y = level * 4.0;
        mercury.position.y = 0.8 + (level * 4.0) / 2;
        // 雪线以上的飘雪
        const snowy = clamp((climberMeters - snowline) / 500, 0, 1);
        snowMaterial.opacity += (snowy * 0.9 - snowMaterial.opacity) * (1 - Math.exp(-dt * 3));
        snowPoints.visible = snowMaterial.opacity > 0.02;
        if (snowPoints.visible) {
          for (let index = 0; index < SNOW_COUNT; index += 1) {
            const fall = (snowSeeds[index * 3 + 1] + elapsed * 0.22) % 1;
            snowPositions[index * 3] = snowSeeds[index * 3] + Math.sin(elapsed + index) * 0.2;
            snowPositions[index * 3 + 1] = PEAK_Y + 1.2 - fall * 3.2;
            snowPositions[index * 3 + 2] = snowSeeds[index * 3 + 2] + Math.cos(elapsed * 0.8 + index) * 0.2;
          }
          (snowGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        }
        return;
      }

      if (mode === 'globe') {
        const month = clamp(Math.round(numOf(state, 'month', 7)), 1, 12);
        const hemi = strOf(state, 'hemi', 'N');
        if (month !== lastMonth || hemi !== lastHemi) {
          lastMonth = month;
          lastHemi = hemi;
          repaintGlobe(month);
        }
        if (boolOf(state, 'spin', false)) {
          spinAngle += dt * 0.25;
          globe.rotation.y = spinAngle;
        }
        return;
      }

      // ── 沙水实验 ──
      const stepValue = state.play
        ? Math.floor((elapsed / 2.4) % SAND_WATER_STEPS.length)
        : clamp(Math.round(numOf(state, 'sandWaterStep', 0)), 0, SAND_WATER_STEPS.length - 1);
      const [, targetSand, targetWater, lampOn] = SAND_WATER_STEPS[stepValue];
      sandTemp += (targetSand - sandTemp) * (1 - Math.exp(-dt * 2.2));
      waterTemp += (targetWater - waterTemp) * (1 - Math.exp(-dt * 1.6));
      const sandLevel = clamp((sandTemp - 10) / 30, 0.05, 1) * 1.7;
      sandThermometer.mercury.scale.y = sandLevel;
      sandThermometer.mercury.position.y = 0.3 + sandLevel / 2;
      const waterLevel = clamp((waterTemp - 10) / 30, 0.05, 1) * 1.7;
      waterThermometer.mercury.scale.y = waterLevel;
      waterThermometer.mercury.position.y = 0.3 + waterLevel / 2;
      lampLight.intensity += ((lampOn ? 26 : 0) - lampLight.intensity) * (1 - Math.exp(-dt * 4));
      (lampBulb.material as THREE.MeshBasicMaterial).color.set(lampOn ? '#fff1b8' : '#8b8f93');
      (lampCone.material as THREE.MeshBasicMaterial).opacity = (lampOn ? 0.12 : 0.02) * (lampLight.intensity / 26);

      const progress = clamp((stepValue + 0.0001) / (SAND_WATER_STEPS.length - 1), 0.02, 1);
      const sandAttribute = sandCurveGeometry.attributes.position as THREE.BufferAttribute;
      const waterAttribute = waterCurveGeometry.attributes.position as THREE.BufferAttribute;
      for (let index = 0; index < CHART_POINTS; index += 1) {
        const t = (index / (CHART_POINTS - 1)) * progress;
        const x = -3.6 + t * 7.2;
        sandAttribute.setXYZ(index, x, 0.7 + (sandSeries(t) - 10) * 0.11, 0.1);
        waterAttribute.setXYZ(index, x, 0.7 + (waterSeries(t) - 10) * 0.11, 0.1);
      }
      sandAttribute.needsUpdate = true;
      waterAttribute.needsUpdate = true;
      const sandNow = sandSeries(progress);
      const waterNow = waterSeries(progress);
      chartDots[0].position.set(-3.6 + progress * 7.2, 0.7 + (sandNow - 10) * 0.11, 0.12);
      chartDots[1].position.set(-3.6 + progress * 7.2, 0.7 + (waterNow - 10) * 0.11, 0.12);
      for (let index = 2; index < chartDots.length; index += 1) {
        chartDots[index].visible = false;
      }
      lastStep = stepValue;
      void lastStep;
    },
    labels(helper: World3DLabelHelper, state: AltitudeState, alpha: number) {
      const mode = modeOf(state);
      const tag = (id: string, text: string, point: THREE.Vector3, key: string, size = 0.84): void => {
        const projected = helper.scr(point);
        if (!projected) return;
        helper.tag(id, text, projected.x, projected.y, { key, op: alpha, size });
      };
      if (mode === 'mountain') {
        const baseTemp = clamp(numOf(state, 'baseTemp', 27), -10, 40);
        const snowline = clamp((baseTemp / LAPSE) * 100, 0, PEAK_M);
        for (const band of BANDS) {
          const top = Math.min(band.to, snowline);
          if (top - band.from < 120) continue;
          const mid = (band.from + top) / 2;
          pathAtMeters(mid, scratch);
          scratch.x *= 1.12;
          scratch.z *= 1.12;
          tag(`band-${band.key}`, `${band.name} ${Math.round(band.from)}–${Math.round(top)} 米`, scratch, band.color);
        }
        if (snowline < PEAK_M - 80) {
          pathAtMeters(snowline, scratch);
          scratch.x *= 1.16;
          scratch.z *= 1.16;
          tag('snowline', `雪线 ≈ ${Math.round(snowline)} 米（0°C）`, scratch, '#7fb3d5', 0.9);
        }
        const temperature = baseTemp - (LAPSE * climberMeters) / 100;
        tag('climber', `登山者 海拔 ${Math.round(climberMeters)} 米 · ${temperature.toFixed(1)}°C`, labelPoint.set(climber.position.x, climber.position.y + 1.5, climber.position.z), '#b23a38', 0.9);
        tag('thermo', `温度计 ${temperature.toFixed(1)}°C`, labelPoint.set(HALF + 1.5, 3.6, 1.2), '#c0392b');
        tag('peak', '乞力马扎罗山（示意）', labelPoint.set(0, PEAK_Y + 0.6, 0), '#2f261e', 0.9);
        return;
      }
      if (mode === 'globe') {
        const center = helper.scr(labelPoint.set(0, 0, 0));
        const month = clamp(Math.round(numOf(state, 'month', 7)), 1, 12);
        for (const value of ISOTHERMS) {
          const pair = isothermLines.get(value);
          if (!pair) continue;
          const attribute = pair.north.geometry.attributes.position as THREE.BufferAttribute;
          const step = Math.round(((100 + 180) / 360) * ISO_STEPS);
          scratch.set(attribute.getX(step), attribute.getY(step), attribute.getZ(step));
          scratch.applyAxisAngle(axisY, globe.rotation.y);
          const projected = helper.scr(scratch);
          if (!projected) continue;
          if (center && projected.z > center.z) continue;
          helper.tag(`iso-${value}`, `${value}°C 等温线`, projected.x, projected.y, {
            key: isothermColors[value],
            op: alpha * 0.92,
            size: 0.78,
          });
        }
        helper.hand('globe-legend', `${month} 月平均气温 · 纬度越高气温越低`, helper.VW * 0.5, helper.VH * 0.06, {
          color: '#2b67a3',
          size: 0.86,
          op: alpha * 0.9,
        });
        return;
      }
      const stepValue = clamp(Math.round(numOf(state, 'sandWaterStep', 0)), 0, SAND_WATER_STEPS.length - 1);
      tag('sand', `沙 ${sandTemp.toFixed(1)}°C`, labelPoint.set(-2.7, 2.6, 0.4), '#c0392b', 0.9);
      tag('water', `水 ${waterTemp.toFixed(1)}°C`, labelPoint.set(2.7, 2.6, 0.4), '#2b67a3', 0.9);
      tag('lamp', SAND_WATER_STEPS[stepValue][0], labelPoint.set(0, 6.1, 0.3), '#c9771a', 0.9);
      helper.hand('sw-legend', '同样的日照：沙升温快、降温也快；水升温慢、降温慢', helper.VW * 0.5, helper.VH * 0.06, {
        color: '#2f261e',
        size: 0.84,
        op: alpha * 0.9,
      });
    },
    pick(raycaster: THREE.Raycaster, state: AltitudeState, engine: LabEngine3DBridge<AltitudeState>) {
      const mode = modeOf(state);
      if (mode === 'mountain') {
        const hits = raycaster.intersectObject(terrain, false);
        if (!hits.length) return;
        const point = hits[0].point;
        const meters = (point.y / PEAK_Y) * PEAK_M;
        engine.patchState?.({ elevationM: Math.round(clamp(meters, 0, PEAK_M - 60)) });
        engine.pickAt3d?.(point.x, point.z, 'terrain');
        return;
      }
      if (mode === 'globe') {
        const hits = raycaster.intersectObject(globeMesh, false);
        if (!hits.length) return;
        labelPoint.copy(hits[0].point).applyAxisAngle(axisY, -globe.rotation.y);
        const point = labelPoint;
        const lon = Math.atan2(-point.z, point.x) / DEG;
        const lat = Math.asin(clamp(point.y / R, -1, 1)) / DEG;
        const month = clamp(Math.round(numOf(state, 'month', 7)), 1, 12);
        engine.patchState?.({ hemi: lat >= 0 ? 'N' : 'S' });
        engine.pickAt3d?.(lon, lat, 'globe');
        void month;
        return;
      }
      const hits = raycaster.intersectObjects([sand, water], false);
      if (!hits.length) return;
      const point = hits[0].point;
      engine.patchState?.({ sandWaterStep: (clamp(Math.round(numOf(state, 'sandWaterStep', 0)), 0, 3) + 1) % 4 });
      engine.pickAt3d?.(point.x, point.z, hits[0].object === sand ? 'sand' : 'water');
    },
    hover(raycaster: THREE.Raycaster, state: AltitudeState) {
      const mode = modeOf(state);
      if (mode === 'mountain') return raycaster.intersectObject(terrain, false).length > 0;
      if (mode === 'globe') return raycaster.intersectObject(globeMesh, false).length > 0;
      return raycaster.intersectObjects([sand, water], false).length > 0;
    },
    dispose() {
      earth.texture.dispose();
      terrainGeometry.dispose();
      globeGeometry.dispose();
      snowGeometry.dispose();
      sandCurveGeometry.dispose();
      waterCurveGeometry.dispose();
      skyGeometry.dispose();
    },
  };

  return definition;
}

export default createWorldSceneModule<AltitudeState>((host) => buildWorld(host));
