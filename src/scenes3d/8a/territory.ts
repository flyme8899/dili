/**
 * `/territory` 中国在哪里（Pattern B · 基于 `createWorldSceneModule`）。
 *
 * 双场景：
 * - `earth`（默认）：星野 + 地球仪高亮中国海陆位置，可选叠亮俄/巴/哈/日轮廓对比；`hourUtc` 驱动日照。
 * - `china`：挤出中国疆域沙盘，四至发光立柱、邻国边界灯带、渤黄东南四海水体、台琼与诸岛标注。
 *
 * 机位：`earth` / `china` / `southSea`；明暗主题跟随 `document.documentElement.dataset.theme`。
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DDefinition } from '@/contracts/scene3d';
import {
  createWorldSceneModule,
  releaseWorldResources,
  type ThemedWorld3DDefinition,
  type WorldHostContext,
} from '@/components/three/worldHost';
import { createEarthTexture, DEG, lonLatToVec3 } from '@/components/three/globeUtils';
import { clamp, lerp, rng } from '@/components/three/room3d';
import {
  CHINA_ISLANDS,
  CHINA_MAIN,
  DEFAULT_CAM,
  EXTREMES,
  NEIGHBORS,
  SEAS,
  bool,
  buildChinaBaseMesh,
  disposeObject,
  extrudeLonLatRing,
  isDarkTheme,
  lonLatToSand,
  num,
  str,
  type LonLat,
} from './_helpersA';

const V3 = THREE.Vector3;

// ───────────────────────── 状态 ─────────────────────────
export interface TerritoryState extends BaseLab3DState {
  sceneMode?: string;
  compareCountry?: string;
  extremePoint?: string;
  hourUtc?: number;
  seaLayer?: string;
}

type SceneMode = 'earth' | 'china';
type ViewKey = 'earth' | 'china' | 'southSea';
type CompareKey = 'none' | 'ru' | 'br' | 'kz' | 'jp';
type ExtremeKey = 'north' | 'south' | 'west' | 'east' | 'all' | 'none';
type SeaKey = 'all' | 'bohai' | 'yellow' | 'east' | 'south' | 'none';

const EARTH_R = 1.6;

const COMPARE: Record<
  Exclude<CompareKey, 'none'>,
  { name: string; color: string; note: string; ring: LonLat[] }
> = {
  ru: {
    name: '俄罗斯',
    color: '#6a8ec4',
    note: '世界面积最大 · 跨寒温带',
    ring: [
      [30, 60],
      [60, 70],
      [100, 72],
      [140, 68],
      [160, 62],
      [170, 55],
      [140, 50],
      [120, 52],
      [90, 50],
      [60, 55],
      [40, 52],
      [28, 56],
    ],
  },
  br: {
    name: '巴西',
    color: '#3f9a6a',
    note: '南半球大国 · 跨赤道热带',
    ring: [
      [-74, 5],
      [-60, 5],
      [-50, 0],
      [-40, -5],
      [-35, -15],
      [-40, -25],
      [-48, -30],
      [-55, -28],
      [-65, -20],
      [-72, -10],
      [-74, 0],
    ],
  },
  kz: {
    name: '哈萨克斯坦',
    color: '#c9a13a',
    note: '内陆国 · 与中国西北接壤',
    ring: [
      [48, 48],
      [55, 52],
      [70, 54],
      [82, 50],
      [85, 45],
      [80, 42],
      [70, 42],
      [58, 43],
      [50, 45],
    ],
  },
  jp: {
    name: '日本',
    color: '#c45a4a',
    note: '岛国 · 隔海相望 · 纬度相近',
    ring: [
      [129.5, 33],
      [131, 31.5],
      [135, 34],
      [139, 35],
      [141, 38],
      [145, 43],
      [142, 45],
      [140, 41],
      [136, 37],
      [132, 35],
      [130, 34],
    ],
  },
};

const ISLAND_MARKERS = [
  { key: 'taiwan', name: '台湾岛', lon: 121.0, lat: 23.7, note: '我国最大岛屿', color: '#e8c06a' },
  { key: 'hainan', name: '海南岛', lon: 109.8, lat: 19.2, note: '我国第二大岛', color: '#7fbf7a' },
  { key: 'diaoyu', name: '钓鱼岛', lon: 123.47, lat: 25.74, note: '东海 · 固有领土', color: '#f0a060' },
  { key: 'nansha', name: '南沙群岛', lon: 114.2, lat: 10.2, note: '南海诸岛', color: '#6ab0d4' },
  { key: 'xisha', name: '西沙群岛', lon: 112.3, lat: 16.8, note: '南海诸岛', color: '#6ab0d4' },
  { key: 'zhongsha', name: '中沙群岛', lon: 114.8, lat: 15.5, note: '南海诸岛', color: '#6ab0d4' },
  { key: 'dongsha', name: '东沙群岛', lon: 116.7, lat: 20.7, note: '南海诸岛', color: '#6ab0d4' },
] as const;

const SEA_AREA: Record<Exclude<SeaKey, 'all' | 'none'>, { rx: number; rz: number }> = {
  bohai: { rx: 1.6, rz: 1.35 },
  yellow: { rx: 2.4, rz: 2.8 },
  east: { rx: 3.2, rz: 3.6 },
  south: { rx: 5.2, rz: 5.8 },
};

/** `str` 泛型会把 fallback 字面量收窄；这里统一读成宽 `string`。 */
const readStr = (value: unknown, fallback: string): string => str<string>(value, fallback);

function sceneModeOf(state: TerritoryState): SceneMode {
  const view = readStr(state.view, '');
  if (view === 'earth') return 'earth';
  if (view === 'china' || view === 'southSea') return 'china';
  const explicit = readStr(state.sceneMode, '');
  if (explicit === 'earth' || explicit === 'china') return explicit;
  return 'earth';
}

function viewOf(state: TerritoryState, viewKey?: string): ViewKey {
  const key = readStr(viewKey ?? state.view, 'earth');
  if (key === 'china' || key === 'southSea' || key === 'earth') return key;
  return sceneModeOf(state) === 'china' ? 'china' : 'earth';
}

function compareOf(state: TerritoryState): CompareKey {
  const raw = readStr(state.compareCountry, 'none').toLowerCase();
  if (raw === 'ru' || raw === 'br' || raw === 'kz' || raw === 'jp') return raw;
  if (raw === 'russia') return 'ru';
  if (raw === 'brazil') return 'br';
  if (raw === 'kazakhstan' || raw === 'kazakh') return 'kz';
  if (raw === 'japan') return 'jp';
  return 'none';
}

function extremeOf(state: TerritoryState): ExtremeKey {
  const raw = readStr(state.extremePoint, 'all').toLowerCase();
  if (raw === 'north' || raw === 'south' || raw === 'west' || raw === 'east' || raw === 'all') return raw;
  if (raw === 'mohe') return 'north';
  if (raw === 'zengmu' || raw === 'james') return 'south';
  if (raw === 'pamir') return 'west';
  if (raw === 'heilong' || raw === 'ussuri') return 'east';
  if (!raw || raw === 'none' || raw === 'off') return 'none';
  return 'all';
}

function seaOf(state: TerritoryState): SeaKey {
  const raw = readStr(state.seaLayer, 'all').toLowerCase();
  if (raw === 'bohai' || raw === 'yellow' || raw === 'east' || raw === 'south' || raw === 'all') return raw;
  if (raw === 'huang') return 'yellow';
  if (raw === 'dong') return 'east';
  if (raw === 'nan') return 'south';
  if (raw === 'none' || raw === 'off') return 'none';
  return 'all';
}

// ───────────────────────── 几何工具 ─────────────────────────
function ringCentroid(ring: ReadonlyArray<LonLat>): [number, number] {
  let lon = 0;
  let lat = 0;
  for (const [a, b] of ring) {
    lon += a;
    lat += b;
  }
  const n = Math.max(1, ring.length);
  return [lon / n, lat / n];
}

/** 经纬环 → 球面填充扇形（示意高亮斑） */
function createSpherePatch(ring: ReadonlyArray<LonLat>, radius: number): THREE.BufferGeometry {
  const [clon, clat] = ringCentroid(ring);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const center = lonLatToVec3(clon, clat, new V3(), radius);
  positions.push(center.x, center.y, center.z);
  normals.push(center.x / radius, center.y / radius, center.z / radius);
  const tmp = new V3();
  for (let i = 0; i < ring.length; i += 1) {
    lonLatToVec3(ring[i][0], ring[i][1], tmp, radius);
    positions.push(tmp.x, tmp.y, tmp.z);
    normals.push(tmp.x / radius, tmp.y / radius, tmp.z / radius);
  }
  for (let i = 1; i <= ring.length; i += 1) {
    const next = i === ring.length ? 1 : i + 1;
    indices.push(0, i, next);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

/** 经纬环 → 球面轮廓线 */
function createSphereOutline(ring: ReadonlyArray<LonLat>, radius: number): THREE.BufferGeometry {
  const pts: number[] = [];
  const tmp = new V3();
  for (const [lon, lat] of ring) {
    lonLatToVec3(lon, lat, tmp, radius);
    pts.push(tmp.x, tmp.y, tmp.z);
  }
  if (ring.length) {
    lonLatToVec3(ring[0][0], ring[0][1], tmp, radius);
    pts.push(tmp.x, tmp.y, tmp.z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

function makeGlowSprite(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,220,160,1)');
  grad.addColorStop(0.25, 'rgba(255,160,60,0.55)');
  grad.addColorStop(0.55, 'rgba(255,120,40,0.18)');
  grad.addColorStop(1, 'rgba(255,100,30,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSeaTexture(base: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  g.addColorStop(0, base);
  g.addColorStop(0.55, base);
  g.addColorStop(1, 'rgba(20,50,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // 轻波纹
  ctx.globalAlpha = 0.18;
  ctx.strokeStyle = '#dff4ff';
  for (let i = 0; i < 8; i += 1) {
    ctx.beginPath();
    const y = 40 + i * 28;
    for (let x = 0; x <= 256; x += 8) {
      const yy = y + Math.sin(x * 0.05 + i) * 3;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ───────────────────────── 世界构建 ─────────────────────────
async function buildWorld(host: WorldHostContext): Promise<World3DDefinition<TerritoryState>> {
  const { renderer, coarse } = host;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.28;

  const earthRoot = new THREE.Group();
  const chinaRoot = new THREE.Group();
  scene.add(earthRoot, chinaRoot);

  // ═══ EARTH MODE ═══
  const hemiEarth = new THREE.HemisphereLight('#9ec8ff', '#1a2430', 0.55);
  earthRoot.add(hemiEarth);
  const sunDir = new THREE.DirectionalLight('#fff2d8', 1.35);
  sunDir.position.set(4, 2, 2);
  earthRoot.add(sunDir);
  const fillEarth = new THREE.AmbientLight('#6a7a90', 0.22);
  earthRoot.add(fillEarth);

  // 星野
  const starCount = coarse ? 900 : 2200;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  const rand = rng(20261208);
  for (let i = 0; i < starCount; i += 1) {
    const u = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const r = 55 + rand() * 40;
    starPos[i * 3] = Math.cos(a) * s * r;
    starPos[i * 3 + 1] = u * r;
    starPos[i * 3 + 2] = Math.sin(a) * s * r;
    const warm = rand();
    starCol[i * 3] = 0.75 + warm * 0.25;
    starCol[i * 3 + 1] = 0.8 + warm * 0.15;
    starCol[i * 3 + 2] = 1 - warm * 0.3;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const starMat = new THREE.PointsMaterial({
    size: coarse ? 0.12 : 0.09,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    sizeAttenuation: true,
    blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -8;
  earthRoot.add(stars);

  // 远空穹顶
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(90, 32, 24),
    new THREE.MeshBasicMaterial({
      color: '#050814',
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  dome.renderOrder = -10;
  earthRoot.add(dome);

  // 地球本体
  const earthTex = createEarthTexture(renderer, {
    width: coarse ? 1024 : 2048,
    height: coarse ? 512 : 1024,
  });
  const earthMat = new THREE.MeshStandardMaterial({
    map: earthTex.texture,
    roughness: 0.78,
    metalness: 0.04,
  });
  const earthMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, coarse ? 64 : 96, coarse ? 48 : 72), earthMat);
  earthMesh.castShadow = true;
  earthMesh.receiveShadow = true;
  earthMesh.userData.pickId = 'earth';
  earthRoot.add(earthMesh);

  // 大气辉光壳
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R * 1.045, 48, 32),
    new THREE.MeshBasicMaterial({
      color: '#7ec8ff',
      transparent: true,
      opacity: 0.14,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  earthRoot.add(atmo);

  // 中国高亮填充 + 轮廓
  const chinaFill = new THREE.Mesh(
    createSpherePatch(CHINA_MAIN, EARTH_R * 1.012),
    new THREE.MeshBasicMaterial({
      color: '#ff8a3a',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  chinaFill.renderOrder = 2;
  chinaFill.userData.pickId = 'china-highlight';
  earthRoot.add(chinaFill);

  const chinaOutline = new THREE.Line(
    createSphereOutline(CHINA_MAIN, EARTH_R * 1.014),
    new THREE.LineBasicMaterial({
      color: '#ffc078',
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  chinaOutline.renderOrder = 3;
  earthRoot.add(chinaOutline);

  // 对比国轮廓
  const compareGroup = new THREE.Group();
  earthRoot.add(compareGroup);
  const compareMeshes: Record<Exclude<CompareKey, 'none'>, { fill: THREE.Mesh; line: THREE.Line }> = {} as never;
  (Object.keys(COMPARE) as Array<Exclude<CompareKey, 'none'>>).forEach((key) => {
    const def = COMPARE[key];
    const fill = new THREE.Mesh(
      createSpherePatch(def.ring, EARTH_R * 1.01),
      new THREE.MeshBasicMaterial({
        color: def.color,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    fill.visible = false;
    fill.userData.pickId = `compare-${key}`;
    fill.userData.compareKey = key;
    const line = new THREE.Line(
      createSphereOutline(def.ring, EARTH_R * 1.012),
      new THREE.LineBasicMaterial({
        color: def.color,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    line.visible = false;
    compareGroup.add(fill, line);
    compareMeshes[key] = { fill, line };
  });

  // 北京钉
  const beijingPin = new THREE.Group();
  {
    const tip = lonLatToVec3(116.4, 39.9, new V3(), EARTH_R * 1.01);
    beijingPin.position.copy(tip);
    beijingPin.lookAt(tip.clone().multiplyScalar(2));
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.008, 0.12, 8),
      new THREE.MeshStandardMaterial({ color: '#f0e6d0', metalness: 0.5, roughness: 0.35 }),
    );
    stem.rotation.x = Math.PI / 2;
    stem.position.z = 0.06;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 12, 10),
      new THREE.MeshBasicMaterial({ color: '#ff4d3a', toneMapped: false }),
    );
    head.position.z = 0.13;
    beijingPin.add(stem, head);
    beijingPin.userData.pickId = 'beijing';
  }
  earthRoot.add(beijingPin);

  // 太平洋方位指示环（示意）
  const pacificRing = new THREE.Mesh(
    new THREE.TorusGeometry(EARTH_R * 1.08, 0.006, 8, 96),
    new THREE.MeshBasicMaterial({
      color: '#4a90c8',
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  pacificRing.rotation.x = Math.PI / 2;
  earthRoot.add(pacificRing);

  // ═══ CHINA MODE ═══
  const hemiChina = new THREE.HemisphereLight('#e8f0ff', '#8a7a60', 0.7);
  chinaRoot.add(hemiChina);
  const sunChina = new THREE.DirectionalLight('#fff5e0', 1.15);
  sunChina.position.set(12, 22, 8);
  sunChina.castShadow = true;
  sunChina.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  sunChina.shadow.bias = -0.0002;
  chinaRoot.add(sunChina);
  const ambChina = new THREE.AmbientLight('#c8d0dc', 0.35);
  chinaRoot.add(ambChina);

  // 沙盘底板
  const plate = new THREE.Mesh(
    new THREE.CircleGeometry(18, 64),
    new THREE.MeshStandardMaterial({
      color: '#d8cbb0',
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = -0.22;
  plate.receiveShadow = true;
  chinaRoot.add(plate);

  const plateRim = new THREE.Mesh(
    new THREE.TorusGeometry(18.05, 0.08, 8, 80),
    new THREE.MeshStandardMaterial({ color: '#a89878', roughness: 0.7, metalness: 0.15 }),
  );
  plateRim.rotation.x = -Math.PI / 2;
  plateRim.position.y = -0.18;
  chinaRoot.add(plateRim);

  // 挤出中国大陆
  const mainland = buildChinaBaseMesh(0.32, '#c9b48a');
  (mainland.material as THREE.MeshStandardMaterial).emissive = new THREE.Color('#3a2a12');
  (mainland.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.04;
  mainland.userData.pickId = 'mainland';
  chinaRoot.add(mainland);

  // 海南等岛屿挤出
  const islandGroup = new THREE.Group();
  chinaRoot.add(islandGroup);
  CHINA_ISLANDS.forEach((ring, i) => {
    if (ring.length < 3) return;
    const mesh = new THREE.Mesh(
      extrudeLonLatRing(ring, 0.2, 0.015),
      new THREE.MeshStandardMaterial({
        color: i === 0 ? '#8fbf7a' : '#c9b48a',
        roughness: 0.8,
        metalness: 0.04,
      }),
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.pickId = `island-${i}`;
    islandGroup.add(mesh);
  });

  // 台湾挤出（独立）
  const taiwanRing: LonLat[] = [
    [121.0, 25.35],
    [120.75, 24.9],
    [120.9, 23.5],
    [121.2, 22.7],
    [121.55, 22.05],
    [120.9, 21.95],
    [120.5, 22.6],
    [120.3, 23.5],
    [120.4, 24.5],
    [120.7, 25.2],
    [121.0, 25.35],
  ];
  const taiwanMesh = new THREE.Mesh(
    extrudeLonLatRing(taiwanRing, 0.28, 0.02),
    new THREE.MeshStandardMaterial({ color: '#e0c070', roughness: 0.75, metalness: 0.05, emissive: '#4a3810', emissiveIntensity: 0.08 }),
  );
  taiwanMesh.castShadow = true;
  taiwanMesh.userData.pickId = 'taiwan';
  chinaRoot.add(taiwanMesh);

  // 四海水体
  const seaGroup = new THREE.Group();
  chinaRoot.add(seaGroup);
  const seaMeshes: Array<{
    key: Exclude<SeaKey, 'all' | 'none'>;
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    name: string;
  }> = [];
  const seaTextures: THREE.CanvasTexture[] = [];
  SEAS.forEach((sea) => {
    const key = sea.key as Exclude<SeaKey, 'all' | 'none'>;
    const area = SEA_AREA[key];
    const tex = makeSeaTexture(sea.color);
    seaTextures.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: sea.color,
      transparent: true,
      opacity: 0.55,
      roughness: 0.22,
      metalness: 0.08,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 48), mat);
    mesh.scale.set(area.rx, area.rz, 1);
    mesh.rotation.x = -Math.PI / 2;
    const [x, z] = lonLatToSand(sea.lon, sea.lat);
    mesh.position.set(x, -0.05, z);
    mesh.userData.pickId = `sea-${key}`;
    mesh.userData.seaKey = key;
    seaGroup.add(mesh);
    seaMeshes.push({ key, mesh, mat, name: sea.name });
  });

  // 四至发光立柱
  const extremeGroup = new THREE.Group();
  chinaRoot.add(extremeGroup);
  const glowTex = makeGlowSprite();
  const extremeNodes: Array<{
    key: string;
    name: string;
    note: string;
    pillar: THREE.Mesh;
    glow: THREE.Sprite;
    mat: THREE.MeshStandardMaterial;
    pos: THREE.Vector3;
  }> = [];
  EXTREMES.forEach((ex) => {
    const [x, z] = lonLatToSand(ex.lon, ex.lat);
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const h = ex.key === 'south' ? 2.8 : 2.2;
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffb060',
      emissive: '#ff7a28',
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.25,
    });
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, h, 10), mat);
    pillar.position.y = h / 2;
    pillar.castShadow = true;
    pillar.userData.pickId = `extreme-${ex.key}`;
    pillar.userData.extremeKey = ex.key;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshBasicMaterial({ color: '#ffe0a0', toneMapped: false }),
    );
    cap.position.y = h + 0.05;
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.7,
      }),
    );
    glow.position.y = h * 0.7;
    glow.scale.setScalar(1.8);
    g.add(pillar, cap, glow);
    extremeGroup.add(g);
    extremeNodes.push({
      key: ex.key,
      name: ex.name,
      note: ex.note,
      pillar,
      glow,
      mat,
      pos: new V3(x, h + 0.35, z),
    });
  });

  // 邻国边界灯带（沿大陆轮廓采样发光线段） + 邻国标记点
  const neighborGroup = new THREE.Group();
  chinaRoot.add(neighborGroup);
  const borderPts: THREE.Vector3[] = [];
  for (let i = 0; i < CHINA_MAIN.length; i += 2) {
    const [lon, lat] = CHINA_MAIN[i];
    const [x, z] = lonLatToSand(lon, lat);
    borderPts.push(new V3(x, 0.34, z));
  }
  const borderLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(borderPts),
    new THREE.LineBasicMaterial({
      color: '#ff9a4a',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  neighborGroup.add(borderLine);

  // 边界光点带
  const borderDotCount = Math.min(borderPts.length, coarse ? 60 : 120);
  const borderDotPos = new Float32Array(borderDotCount * 3);
  for (let i = 0; i < borderDotCount; i += 1) {
    const p = borderPts[Math.floor((i / borderDotCount) * borderPts.length)];
    borderDotPos[i * 3] = p.x;
    borderDotPos[i * 3 + 1] = 0.38;
    borderDotPos[i * 3 + 2] = p.z;
  }
  const borderDotGeo = new THREE.BufferGeometry();
  borderDotGeo.setAttribute('position', new THREE.BufferAttribute(borderDotPos, 3));
  const borderDots = new THREE.Points(
    borderDotGeo,
    new THREE.PointsMaterial({
      color: '#ffc078',
      size: 0.14,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  neighborGroup.add(borderDots);

  const neighborMarkers: Array<{ name: string; mesh: THREE.Mesh; pos: THREE.Vector3 }> = [];
  NEIGHBORS.forEach((nb, i) => {
    const [x, z] = lonLatToSand(nb.lon, nb.lat);
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshStandardMaterial({
        color: '#7aa0c8',
        emissive: '#2a4a70',
        emissiveIntensity: 0.35,
        roughness: 0.45,
        metalness: 0.2,
      }),
    );
    mesh.position.set(x, 0.45, z);
    mesh.userData.pickId = `neighbor-${i}`;
    mesh.userData.neighborName = nb.name;
    neighborGroup.add(mesh);
    neighborMarkers.push({ name: nb.name, mesh, pos: new V3(x, 0.7, z) });
  });

  // 岛屿标注小球
  const islandMarkers: Array<{
    key: string;
    name: string;
    note: string;
    mesh: THREE.Mesh;
    pos: THREE.Vector3;
  }> = [];
  ISLAND_MARKERS.forEach((m) => {
    const [x, z] = lonLatToSand(m.lon, m.lat);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshStandardMaterial({
        color: m.color,
        emissive: m.color,
        emissiveIntensity: 0.35,
        roughness: 0.4,
      }),
    );
    mesh.position.set(x, 0.42, z);
    mesh.userData.pickId = `marker-${m.key}`;
    mesh.userData.markerKey = m.key;
    chinaRoot.add(mesh);
    islandMarkers.push({ key: m.key, name: m.name, note: m.note, mesh, pos: new V3(x, 0.75, z) });
  });

  // 拾取列表
  const earthPickables: THREE.Object3D[] = [
    earthMesh,
    chinaFill,
    beijingPin,
    ...Object.values(compareMeshes).map((c) => c.fill),
  ];
  const chinaPickables: THREE.Object3D[] = [
    mainland,
    taiwanMesh,
    ...extremeNodes.map((n) => n.pillar),
    ...seaMeshes.map((s) => s.mesh),
    ...neighborMarkers.map((n) => n.mesh),
    ...islandMarkers.map((m) => m.mesh),
  ];

  const scratch = new V3();
  const axisY = new V3(0, 1, 0);
  const camFollow = new V3();
  let themeDark = isDarkTheme();
  let earthSpin = 0;

  const applyTheme = (dark: boolean): void => {
    themeDark = dark;
    starMat.opacity = dark ? 0.95 : 0.55;
    (dome.material as THREE.MeshBasicMaterial).color.set(dark ? '#03050c' : '#1a2840');
    hemiEarth.intensity = dark ? 0.4 : 0.65;
    sunDir.intensity = dark ? 1.15 : 1.4;
    hemiChina.intensity = dark ? 0.45 : 0.75;
    sunChina.intensity = dark ? 0.95 : 1.2;
    ambChina.intensity = dark ? 0.22 : 0.4;
    (plate.material as THREE.MeshStandardMaterial).color.set(dark ? '#3a3428' : '#d8cbb0');
    (mainland.material as THREE.MeshStandardMaterial).color.set(dark ? '#8a7858' : '#c9b48a');
  };
  applyTheme(themeDark);

  const setMode = (mode: SceneMode): void => {
    earthRoot.visible = mode === 'earth';
    chinaRoot.visible = mode === 'china';
  };
  setMode('earth');

  const world: ThemedWorld3DDefinition<TerritoryState> = {
    scene,
    exposure: 1.05,
    style: { bgTop: '#dfe8f2', bgBottom: '#f3efe4' },
    theme: {
      dark: { bgTop: '#050814', bgBottom: '#0c1420', exposure: 0.92, envIntensity: 0.18 },
    },
    cam: {
      ...DEFAULT_CAM,
      fov: 40,
      dist: [4, 70],
      el: [8, 82],
      az: [-180, 180],
      far: 260,
    },
    clampCam(position) {
      camFollow.copy(position);
    },
    cutOnPose: true,
    poseKey(state) {
      return `${sceneModeOf(state)}|${viewOf(state)}|${compareOf(state)}|${extremeOf(state)}|${seaOf(state)}`;
    },
    pose(state, viewKey) {
      const mode = sceneModeOf(state);
      const view = viewOf(state, viewKey);
      if (mode === 'earth' || view === 'earth') {
        // 面向亚太：中国大致朝向相机
        return { target: new V3(0, 0.05, 0), az: -115, el: 22, dist: 6.2 };
      }
      if (view === 'southSea') {
        const [x, z] = lonLatToSand(114, 12);
        return { target: new V3(x, 0.2, z), az: 15, el: 48, dist: 14 };
      }
      // china overview
      return { target: new V3(0.5, 0.4, 0.2), az: 28, el: 52, dist: 32 };
    },
    update(state, dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) applyTheme(dark);

      const mode = sceneModeOf(state);
      setMode(mode);

      const hour = clamp(num(state.hourUtc, 6), 0, 24);
      const compare = compareOf(state);
      const extreme = extremeOf(state);
      const seaLayer = seaOf(state);
      const spin = bool(state.spin, false);

      if (mode === 'earth') {
        // 日照：太阳经度 ≈ (12 - hour) × 15°
        const sunLon = (12 - hour) * 15;
        const sunLat = 10;
        lonLatToVec3(sunLon, sunLat, scratch, 8);
        sunDir.position.copy(scratch);
        sunDir.target.position.set(0, 0, 0);
        sunDir.target.updateMatrixWorld();

        if (spin || bool(state.play, false)) {
          earthSpin += dt * 0.08;
        } else {
          // 缓慢把北京侧转向观察者（示意）
          earthSpin = lerp(earthSpin, (-105 + sunLon) * DEG * 0.15, 0.04);
        }
        earthMesh.rotation.y = earthSpin;
        chinaFill.rotation.y = earthSpin;
        chinaOutline.rotation.y = earthSpin;
        compareGroup.rotation.y = earthSpin;
        beijingPin.rotation.y = 0;
        // 钉随地球转：钉挂在地球子树上更干净，这里手动同步
        lonLatToVec3(116.4, 39.9, scratch, EARTH_R * 1.01);
        scratch.applyAxisAngle(axisY, earthSpin);
        beijingPin.position.copy(scratch);
        beijingPin.lookAt(scratch.multiplyScalar(2));

        (Object.keys(compareMeshes) as Array<Exclude<CompareKey, 'none'>>).forEach((key) => {
          const on = compare === key;
          compareMeshes[key].fill.visible = on;
          compareMeshes[key].line.visible = on;
          const mat = compareMeshes[key].fill.material as THREE.MeshBasicMaterial;
          mat.opacity = on ? 0.28 + 0.08 * Math.sin(elapsed * 2.2) : 0;
        });

        (chinaFill.material as THREE.MeshBasicMaterial).opacity = 0.36 + 0.08 * Math.sin(elapsed * 1.6);
        stars.rotation.y = elapsed * 0.01;
        stars.position.copy(camFollow);
        dome.position.copy(camFollow);
        pacificRing.rotation.z = elapsed * 0.05;
      } else {
        // china sandbox animations
        extremeNodes.forEach((node) => {
          const selected = extreme === 'all' || extreme === node.key;
          const focus = extreme === node.key;
          node.pillar.visible = extreme !== 'none';
          node.glow.visible = selected && extreme !== 'none';
          node.mat.emissiveIntensity = selected ? (focus ? 0.95 : 0.55) : 0.12;
          const pulse = 1 + (focus ? 0.08 * Math.sin(elapsed * 3.2) : 0);
          node.glow.scale.setScalar((focus ? 2.4 : 1.6) * pulse);
          (node.glow.material as THREE.SpriteMaterial).opacity = selected ? (focus ? 0.9 : 0.55) : 0.15;
        });

        seaMeshes.forEach((sea) => {
          const show = seaLayer === 'all' || seaLayer === sea.key;
          sea.mesh.visible = seaLayer !== 'none' && show;
          const focus = seaLayer === sea.key;
          sea.mat.opacity = focus ? 0.72 : seaLayer === 'all' ? 0.48 : 0.2;
          sea.mesh.position.y = -0.05 + (focus ? 0.02 * Math.sin(elapsed * 2) : 0);
          sea.mesh.rotation.z = elapsed * (focus ? 0.08 : 0.03);
        });

        neighborMarkers.forEach((nb, i) => {
          nb.mesh.rotation.y = elapsed * 0.6 + i * 0.2;
          nb.mesh.position.y = 0.45 + 0.04 * Math.sin(elapsed * 1.5 + i);
        });

        (borderDots.material as THREE.PointsMaterial).opacity = 0.55 + 0.3 * Math.sin(elapsed * 1.8);
        islandMarkers.forEach((m, i) => {
          m.mesh.position.y = 0.42 + 0.05 * Math.sin(elapsed * 2 + i);
        });
      }
    },
    labels(helper, state, alpha) {
      const mode = sceneModeOf(state);
      const compare = compareOf(state);
      const extreme = extremeOf(state);
      const seaLayer = seaOf(state);
      const hour = clamp(num(state.hourUtc, 6), 0, 24);

      if (mode === 'earth') {
        const bj = helper.scr(beijingPin.getWorldPosition(scratch));
        if (bj) {
          helper.tag('bj', '北京', bj.x, bj.y, { dot: '#ff4d3a', op: alpha, size: 0.92 });
        }
        lonLatToVec3(105, 35, scratch, EARTH_R * 1.06);
        scratch.applyAxisAngle(new V3(0, 1, 0), earthSpin);
        const cnAt = helper.scr(scratch);
        if (cnAt) {
          helper.tag('cn', '中国', cnAt.x, cnAt.y, {
            dot: '#ff8a3a',
            op: alpha,
            size: 1.02,
            fill: 'rgba(255,248,236,.94)',
            color: '#2f261e',
          });
          helper.hand('cn-note', '亚洲东部 · 太平洋西岸', cnAt.x, cnAt.y + helper.fs * 1.6, {
            color: '#f6efe0',
            size: 0.78,
            op: alpha * 0.88,
          });
        }

        if (compare !== 'none') {
          const def = COMPARE[compare];
          const [clon, clat] = ringCentroid(def.ring);
          lonLatToVec3(clon, clat, scratch, EARTH_R * 1.08);
          scratch.applyAxisAngle(new V3(0, 1, 0), earthSpin);
          const at = helper.scr(scratch);
          if (at) {
            helper.note(
              'cmp',
              at.x,
              at.y,
              clamp(at.x + helper.VW * 0.14, 40, helper.VW - 40),
              clamp(at.y - helper.VH * 0.1, 40, helper.VH - 40),
              `${def.name} · ${def.note}`,
              { key: def.color, op: alpha },
            );
          }
        }

        helper.hand('hour', `世界时 ${hour.toFixed(0).padStart(2, '0')}:00 · 日照示意`, helper.VW * 0.5, helper.VH - helper.fs * 4.8, {
          color: '#f6efe0',
          size: 0.8,
          op: alpha * 0.85,
        });
        helper.hand('area', '陆地面积约 960 万 km²', helper.VW * 0.5, helper.fs * 3.2, {
          color: '#ffd7a0',
          size: 0.82,
          op: alpha * 0.9,
        });
        return;
      }

      // china labels
      extremeNodes.forEach((node) => {
        if (extreme === 'none') return;
        const selected = extreme === 'all' || extreme === node.key;
        if (!selected) return;
        const at = helper.scr(node.pos);
        if (!at) return;
        const focus = extreme === node.key || extreme === 'all';
        helper.tag(`ex-${node.key}`, node.name, at.x, at.y, {
          dot: '#ff9a40',
          op: alpha * (focus ? 1 : 0.75),
          size: extreme === node.key ? 1.05 : 0.88,
        });
        if (extreme === node.key) {
          helper.note(
            'ex-note',
            at.x,
            at.y,
            clamp(at.x + helper.VW * 0.12, 36, helper.VW - 36),
            clamp(at.y - helper.VH * 0.1, 36, helper.VH - 36),
            node.note,
            { key: '#ff9a40', op: alpha },
          );
        }
      });

      seaMeshes.forEach((sea) => {
        if (seaLayer === 'none') return;
        if (seaLayer !== 'all' && seaLayer !== sea.key) return;
        const at = helper.scr(scratch.copy(sea.mesh.position).setY(0.35));
        if (!at) return;
        helper.tag(`sea-${sea.key}`, sea.name, at.x, at.y, {
          dot: '#5aa8d4',
          op: alpha * (seaLayer === sea.key ? 1 : 0.8),
          size: seaLayer === sea.key ? 1 : 0.84,
        });
      });

      islandMarkers.forEach((m) => {
        const southFocus = viewOf(state) === 'southSea';
        const isSouth = m.key.includes('sha') || m.key === 'nansha' || m.key === 'xisha' || m.key === 'zhongsha' || m.key === 'dongsha';
        if (southFocus && !isSouth && m.key !== 'hainan') return;
        const at = helper.scr(m.pos);
        if (!at) return;
        helper.tag(`is-${m.key}`, m.name, at.x, at.y, { dot: '#e8c06a', op: alpha * 0.9, size: 0.8 });
        if (southFocus && isSouth) {
          helper.hand(`isn-${m.key}`, m.note, at.x, at.y + helper.fs * 1.4, {
            color: '#d8ecff',
            size: 0.72,
            op: alpha * 0.85,
          });
        }
      });

      // 邻国：全部用 hand，避免过密；聚焦时 note
      const showAllNb = extreme === 'all' || extreme === 'none';
      neighborMarkers.forEach((nb, i) => {
        if (!showAllNb && i > 5) return;
        const at = helper.scr(nb.pos);
        if (!at) return;
        helper.hand(`nb-${i}`, nb.name, at.x, at.y, {
          color: '#b8d0e8',
          size: 0.72,
          op: alpha * 0.75,
        });
      });

      helper.hand('cn-title', '中国疆域沙盘 · 14 陆上邻国 · 四海', helper.VW * 0.5, helper.fs * 3.2, {
        color: '#f6efe0',
        size: 0.82,
        op: alpha * 0.88,
      });
    },
    pick(raycaster, state, engine: LabEngine3DBridge<TerritoryState>) {
      const mode = sceneModeOf(state);
      const list = mode === 'earth' ? earthPickables : chinaPickables;
      const hits = raycaster.intersectObjects(list, true);
      if (!hits.length) return;
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj && !obj.userData.pickId) obj = obj.parent;
      if (!obj) return;
      const id = String(obj.userData.pickId ?? '');

      if (mode === 'earth') {
        if (id.startsWith('compare-')) {
          engine.patchState?.({ compareCountry: obj.userData.compareKey });
          return;
        }
        if (id === 'china-highlight' || id === 'beijing') {
          engine.patchState?.({ sceneMode: 'china', view: 'china' });
          return;
        }
        return;
      }

      if (id.startsWith('extreme-')) {
        engine.patchState?.({ extremePoint: obj.userData.extremeKey });
        return;
      }
      if (id.startsWith('sea-')) {
        engine.patchState?.({ seaLayer: obj.userData.seaKey });
        return;
      }
      if (id === 'taiwan' || id.startsWith('marker-')) {
        engine.patchState?.({ view: 'southSea', sceneMode: 'china' });
        return;
      }
      if (id.startsWith('neighbor-')) {
        engine.patchState?.({ extremePoint: 'all' });
      }
    },
    hover(raycaster, state) {
      const mode = sceneModeOf(state);
      const list = mode === 'earth' ? earthPickables : chinaPickables;
      return raycaster.intersectObjects(list, true).length > 0;
    },
    dispose() {
      earthTex.texture.dispose();
      starGeo.dispose();
      starMat.dispose();
      glowTex.dispose();
      for (const t of seaTextures) t.dispose();
      borderDotGeo.dispose();
      disposeObject(earthRoot);
      disposeObject(chinaRoot);
      releaseWorldResources(scene);
    },
  };

  return world;
}

const territoryScene = createWorldSceneModule<TerritoryState>(buildWorld);

export default territoryScene;
