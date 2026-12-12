/**
 * `/settlement` 城镇与乡村（Pattern B 宿主 · 3D 河谷微缩沙盘）。
 *
 * - 沙盘：弯曲河流、冲积平地、两侧山坡、公路与拱桥（程序化高度场 + 顶点色 + 木质沙盘底座与地质剖面裙边）；
 * - 选址建村：点击沙盘任选地块（河边平地 / 缓坡台地 / 山坡），按「地形平坦 · 水源充足 · 交通便利」实时评估；
 * - 建筑群随 `urbanYear` 由几栋农舍逐步演变为高楼林立的城镇（InstancedMesh 墙体 + 屋顶）；
 * - `floodToggle` 开启洪水测试：水位上涨淹没低洼处，被淹建筑变色并统计；
 * - `heritageKey` 切换宏村 / 福建土楼 / 平遥 / 丽江 4 座特色古村落微缩建筑；明暗主题实时调整日光与背景。
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  Scene3DModule,
  World3DDefinition,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule, type WorldHostContext } from '@/components/three/worldHost';
import { clamp, rng, smooth } from '@/components/three/room3d';
import { buildGenericHeightfield, fbm } from '@/components/three/terrainUtils';
import { createFlag, createTreeGeometries, placeProp } from '@/components/three/props';

const V3 = THREE.Vector3;

export interface SettlementState extends BaseLab3DState {
  /** 发展进度 0—100（传入 1900—2020 的年份会自动换算） */
  urbanYear?: number;
  /** 村址：riverside 河边平地 / terrace 缓坡台地 / hill 山坡 */
  siteChoice?: string;
  floodToggle?: boolean;
  /** 特色古村落：hongcun 宏村 / tulou 福建土楼 / pingyao 平遥 / lijiang 丽江 */
  heritageKey?: string;
}

const isDark = (): boolean => document.documentElement.dataset.theme === 'dark';
const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
const str = <T extends string>(value: unknown, fallback: T): T => (typeof value === 'string' ? (value as T) : fallback);

// ───────────────────────── 沙盘尺寸与地形 ─────────────────────────
const W = 24;
const D = 16;
const SEG_U = 168;
const SEG_V = 112;
const BASE_Y = -1.2;

const riverZ = (x: number): number => 1.6 * Math.sin(x * 0.32) + 0.5 * Math.sin(x * 0.13 + 1);
const roadZ = (x: number): number => riverZ(x) + 2.6 * (1 - 2 * smooth(-2.2, 2.2, x));
const WATER_Y = 0;
const FLOOD_Y = 0.46;
const HERITAGE_Y = 1.15;

const heightAtWorld = (x: number, z: number): number => {
  const zc = riverZ(x);
  const d = Math.abs(z - zc);
  const bank = smooth(0.5, 0.98, d);
  let h = -0.42 * (1 - bank) + 0.04 * bank;
  const plain = smooth(3.2, 7.6, d);
  h += plain * (1.5 + 1.5 * fbm(x * 0.17 + 7.3, z * 0.17 + 3.1));
  h += (z < zc ? 1.25 : 0.5) * plain;
  h += (fbm(x * 0.55 + 11, z * 0.55 + 5) - 0.5) * 0.1 * bank;
  // 河岸微高的天然堤
  h += 0.05 * Math.exp(-Math.pow((d - 1.05) / 0.3, 2));
  // 特色古村落展示台：把地形整平成一块小台地
  const hr = Math.hypot(x - 9.3, z + 6.1);
  if (hr < 2.4) h = HERITAGE_Y * (1 - smooth(1.3, 2.4, hr)) + h * smooth(1.3, 2.4, hr);
  return h;
};

const SITES: Record<string, { x: number; z: number; factor: number; zh: string }> = {
  riverside: { x: 1.6, z: riverZ(1.6) + 1.7, factor: 1, zh: '河边平地' },
  terrace: { x: -5.2, z: riverZ(-5.2) + 4.6, factor: 0.72, zh: '缓坡台地' },
  hill: { x: 5.4, z: riverZ(5.4) - 7.2, factor: 0.36, zh: '山坡' },
};

interface SiteEval {
  flat: string;
  water: string;
  traffic: string;
  score: number;
  verdict: string;
}

const evaluateSite = (x: number, z: number): SiteEval => {
  const h = heightAtWorld(x, z);
  const slope = Math.abs(heightAtWorld(x + 0.4, z) - h) + Math.abs(heightAtWorld(x, z + 0.4) - h);
  const riverDistance = Math.abs(z - riverZ(x));
  const roadDistance = Math.abs(z - roadZ(x));
  const flat = slope < 0.12 ? '地形平坦' : slope < 0.4 ? '地形较缓' : '地形起伏大';
  const water = riverDistance < 3.6 ? '水源充足' : riverDistance < 7 ? '水源一般' : '水源缺乏';
  const traffic = roadDistance < 2.4 ? '交通便利' : roadDistance < 5 ? '交通一般' : '交通不便';
  let score = 0;
  score += slope < 0.12 ? 2 : slope < 0.4 ? 1 : 0;
  score += riverDistance < 3.6 ? 2 : riverDistance < 7 ? 1 : 0;
  score += roadDistance < 2.4 ? 2 : roadDistance < 5 ? 1 : 0;
  const verdict = score >= 5 ? '适宜建村' : score >= 3 ? '条件一般' : '不适宜建村';
  return { flat, water, traffic, score, verdict };
};

// ───────────────────────── 建模小工具 ─────────────────────────
const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });

const box = (w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

const cyl = (rTop: number, rBottom: number, h: number, material: THREE.Material, x = 0, y = 0, z = 0, seg = 16): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), material);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

const gable = (w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geometry.translate(0, 0, -d / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
};

/** 传统民居：白墙 / 灰墙 + 黛瓦双坡顶 */
const folkHouse = (wallColor: string, roofColor: string, w = 0.3, d = 0.2, h = 0.16): THREE.Group => {
  const g = new THREE.Group();
  g.add(box(w, h, d, std(wallColor), 0, 0, 0));
  g.add(gable(w + 0.06, 0.1, d + 0.05, std(roofColor), 0, h, 0));
  return g;
};

// ───────────────────────── 4 座特色古村落微缩 ─────────────────────────
const HERITAGE: Record<string, { zh: string; note: string; build: () => THREE.Group }> = {
  hongcun: {
    zh: '宏村',
    note: '徽派白墙黛瓦，绕月沼而居',
    build() {
      const g = new THREE.Group();
      g.add(box(1.5, 0.04, 1.1, std('#cfc7b6'), 0, 0, 0));
      // 月沼（半月形水塘）
      const pond = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.02, 24, 1, false, Math.PI, Math.PI), std('#6fb0cf', { roughness: 0.2 }));
      pond.position.set(0, 0.05, 0.12);
      g.add(pond);
      const houses: Array<[number, number, number]> = [
        [-0.5, -0.3, 0], [-0.18, -0.36, 0], [0.16, -0.36, 0], [0.48, -0.28, 0],
        [-0.56, 0.1, 1], [0.56, 0.1, -1], [-0.34, 0.4, 0], [0.34, 0.4, 0],
      ];
      for (const [x, z, rot] of houses) {
        const house = folkHouse('#f7f4ee', '#2c3338', 0.34, 0.22, 0.2);
        // 徽派马头墙：高出屋面的阶梯山墙
        const wallMat = std('#f7f4ee');
        house.add(box(0.04, 0.16, 0.24, wallMat, -0.16, 0.18, 0));
        house.add(box(0.04, 0.12, 0.16, wallMat, -0.16, 0.28, 0));
        house.add(box(0.04, 0.16, 0.24, wallMat, 0.16, 0.18, 0));
        house.add(box(0.04, 0.12, 0.16, wallMat, 0.16, 0.28, 0));
        house.position.set(x, 0.04, z);
        house.rotation.y = rot * (Math.PI / 2);
        g.add(house);
      }
      // 小拱桥
      const bridge = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 8, 20, Math.PI), std('#b9b2a4'));
      bridge.position.set(0, 0.04, 0.44);
      g.add(bridge);
      placeProp(g, 'tree', { x: -0.66, y: 0.04, z: -0.42, s: 0.16, h: 2 });
      return g;
    },
  },
  tulou: {
    zh: '福建土楼',
    note: '环形夯土楼，聚族而居',
    build() {
      const g = new THREE.Group();
      g.add(box(1.5, 0.04, 1.1, std('#cfc7b6'), 0, 0, 0));
      const ring = (radius: number, height: number, x: number, z: number): void => {
        const wall = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.04, height, 28, 1, true), std('#c99a62', { side: THREE.DoubleSide }));
        wall.position.set(x, 0.04 + height / 2, z);
        wall.castShadow = true;
        g.add(wall);
        const roof = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.98, 0.06, 8, 28), std('#4a4038'));
        roof.rotation.x = Math.PI / 2;
        roof.position.set(x, 0.04 + height, z);
        roof.scale.set(1, 1, 0.55);
        g.add(roof);
        const yard = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.72, 24), std('#d9cfae'));
        yard.rotation.x = -Math.PI / 2;
        yard.position.set(x, 0.045, z);
        g.add(yard);
      };
      ring(0.42, 0.3, -0.22, 0);
      ring(0.24, 0.2, 0.46, -0.2);
      // 方楼
      g.add(box(0.3, 0.2, 0.3, std('#c99a62'), 0.42, 0.04, 0.28));
      g.add(gable(0.34, 0.08, 0.32, std('#4a4038'), 0.42, 0.24, 0.28));
      placeProp(g, 'tree', { x: -0.62, y: 0.04, z: -0.38, s: 0.15, h: 2 });
      return g;
    },
  },
  pingyao: {
    zh: '平遥古城',
    note: '城墙环绕的明清县城',
    build() {
      const g = new THREE.Group();
      g.add(box(1.5, 0.04, 1.1, std('#cfc7b6'), 0, 0, 0));
      // 城墙
      const wall = std('#8f8a80');
      g.add(box(1.36, 0.16, 0.08, wall, 0, 0.04, -0.46));
      g.add(box(1.36, 0.16, 0.08, wall, 0, 0.04, 0.46));
      g.add(box(0.08, 0.16, 0.92, wall, -0.64, 0.04, 0));
      g.add(box(0.08, 0.16, 0.92, wall, 0.64, 0.04, 0));
      // 城门楼
      g.add(box(0.34, 0.1, 0.14, std('#7a4a34'), 0, 0.2, -0.46));
      g.add(gable(0.42, 0.12, 0.18, std('#3f4a52'), 0, 0.3, -0.46));
      // 城内院落
      for (const [x, z] of [[-0.36, -0.16], [0, -0.16], [0.36, -0.16], [-0.36, 0.18], [0, 0.18], [0.36, 0.18]] as const) {
        const house = folkHouse('#9a958c', '#4a4f55', 0.26, 0.2, 0.14);
        house.position.set(x, 0.04, z);
        g.add(house);
      }
      // 中心市楼
      g.add(box(0.16, 0.26, 0.16, std('#8a3b2a'), 0, 0.04, 0.02));
      g.add(gable(0.24, 0.1, 0.2, std('#3f4a52'), 0, 0.3, 0.02));
      return g;
    },
  },
  lijiang: {
    zh: '丽江古城',
    note: '纳西民居与玉河石桥',
    build() {
      const g = new THREE.Group();
      g.add(box(1.5, 0.04, 1.1, std('#cfc7b6'), 0, 0, 0));
      // 玉河
      const river = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.012, 0.16), std('#6fb0cf', { roughness: 0.2 }));
      river.position.set(0, 0.045, 0.05);
      g.add(river);
      // 石拱桥
      const bridge = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 24, Math.PI), std('#b9b2a4'));
      bridge.position.set(0, 0.04, 0.05);
      bridge.rotation.y = Math.PI / 2;
      g.add(bridge);
      // 纳西民居（两层、悬山瓦顶）
      for (const [x, z, rot] of [[-0.46, -0.26, 0], [0, -0.3, 0], [0.46, -0.26, 0], [-0.5, 0.34, 0], [0.5, 0.34, 0]] as const) {
        const house = folkHouse('#d9c8a8', '#4a4f55', 0.32, 0.22, 0.2);
        house.position.set(x, 0.04, z);
        house.rotation.y = rot;
        g.add(house);
      }
      placeProp(g, 'willow', { x: -0.24, y: 0.04, z: 0.28, s: 0.14 });
      placeProp(g, 'willow', { x: 0.24, y: 0.04, z: -0.12, s: 0.14 });
      return g;
    },
  },
};

const HERITAGE_POS = new V3(9.3, 0, -6.1);

// ───────────────────────── 相机机位 ─────────────────────────
const POSES: Record<string, { az: number; el: number; dist: number; target: [number, number, number] }> = {
  overview: { az: 0, el: 38, dist: 26, target: [0, 0.2, 0] },
  tilt: { az: 32, el: 26, dist: 26, target: [0, 0.2, 0] },
  top: { az: 0, el: 82, dist: 27, target: [0, 0, 0] },
  valley: { az: -18, el: 30, dist: 22, target: [0, 0.2, 0.5] },
  river: { az: 14, el: 24, dist: 11, target: [0.4, 0.2, 0.6] },
  heritage: { az: 24, el: 34, dist: 7.6, target: [9.3, 0.5, -6.1] },
};

interface Lot {
  x: number;
  z: number;
  y: number;
  w: number;
  d: number;
  rot: number;
  suitability: number;
}

const factory = (host: WorldHostContext): World3DDefinition<SettlementState> => {
  const { renderer } = host;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.3;

  // 灯光：暖日光 + 天光
  const hemi = new THREE.HemisphereLight('#eaf2fb', '#6b5a40', 0.75);
  const sun = new THREE.DirectionalLight('#fff1dc', 3.1);
  sun.position.set(-9, 15, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(host.coarse ? 1024 : 2048, host.coarse ? 1024 : 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 48;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.bias = -8e-4;
  sun.shadow.normalBias = 0.03;
  const fill = new THREE.DirectionalLight('#d4e1f2', 0.5);
  fill.position.set(8, 5, -6);
  scene.add(hemi, sun, fill);

  // ── 地形 ──
  const toWorld = (u: number, v: number): [number, number] => [(u - 0.5) * W, (v - 0.5) * D];
  const { geometry: terrainGeometry, heights } = buildGenericHeightfield({
    segU: SEG_U,
    segV: SEG_V,
    heightAt: (u, v) => {
      const [x, z] = toWorld(u, v);
      return heightAtWorld(x, z);
    },
    toWorld,
    scale: 1,
  });
  const cols = SEG_U + 1;
  const rows = SEG_V + 1;
  const position = terrainGeometry.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(cols * rows * 3);
  const grass = new THREE.Color('#7fae5a');
  const field = new THREE.Color('#c9b862');
  const sand = new THREE.Color('#dcc99a');
  const forest = new THREE.Color('#4f8a4b');
  const rock = new THREE.Color('#9a8f86');
  const snow = new THREE.Color('#eef3f6');
  const scratch = new THREE.Color();
  for (let i = 0; i < cols * rows; i += 1) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const h = heights[i];
    position.setY(i, h);
    const d = Math.abs(z - riverZ(x));
    const patch = fbm(x * 0.6 + 3, z * 0.6 + 9);
    scratch.copy(grass);
    if (d < 1.0) scratch.copy(sand);
    else if (h < 0.2) scratch.lerp(field, patch > 0.55 ? 0.75 : 0.15);
    else if (h < 1.3) scratch.lerp(forest, smooth(0.2, 1.3, h) * 0.8);
    else scratch.lerp(rock, smooth(1.3, 2.6, h));
    if (h > 3.1) scratch.lerp(snow, smooth(3.1, 3.8, h) * 0.6);
    colors[i * 3] = scratch.r;
    colors[i * 3 + 1] = scratch.g;
    colors[i * 3 + 2] = scratch.b;
  }
  terrainGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeometry.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 }));
  terrain.receiveShadow = true;
  terrain.castShadow = true;
  scene.add(terrain);

  // 沙盘裙边（地质剖面）+ 木质底座
  const skirtPositions: number[] = [];
  const skirtColors: number[] = [];
  const skirtIndices: number[] = [];
  const perimeter: number[] = [];
  for (let col = 0; col < cols; col += 1) perimeter.push(col);
  for (let row = 1; row < rows; row += 1) perimeter.push(row * cols + (cols - 1));
  for (let col = cols - 2; col >= 0; col -= 1) perimeter.push((rows - 1) * cols + col);
  for (let row = rows - 2; row >= 1; row -= 1) perimeter.push(row * cols);
  const soilTop = new THREE.Color('#b08a5e');
  const soilBottom = new THREE.Color('#6b5137');
  for (let i = 0; i < perimeter.length; i += 1) {
    const index = perimeter[i];
    const x = position.getX(index);
    const z = position.getZ(index);
    const h = heights[index];
    skirtPositions.push(x, h, z, x, BASE_Y, z);
    skirtColors.push(soilTop.r, soilTop.g, soilTop.b, soilBottom.r, soilBottom.g, soilBottom.b);
    const next = (i + 1) % perimeter.length;
    const a = i * 2;
    const b = i * 2 + 1;
    const c = next * 2;
    const d = next * 2 + 1;
    skirtIndices.push(a, b, c, c, b, d);
  }
  const skirtGeometry = new THREE.BufferGeometry();
  skirtGeometry.setAttribute('position', new THREE.Float32BufferAttribute(skirtPositions, 3));
  skirtGeometry.setAttribute('color', new THREE.Float32BufferAttribute(skirtColors, 3));
  skirtGeometry.setIndex(skirtIndices);
  skirtGeometry.computeVertexNormals();
  const skirt = new THREE.Mesh(skirtGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
  scene.add(skirt);
  const tray = new THREE.Mesh(
    new THREE.BoxGeometry(W + 0.6, 0.5, D + 0.6),
    new THREE.MeshPhysicalMaterial({ color: '#6a3c1e', roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.3 }),
  );
  tray.position.y = BASE_Y - 0.25;
  tray.receiveShadow = true;
  tray.castShadow = true;
  scene.add(tray);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), std('#e9dfcc', { roughness: 0.95 }));
  table.rotation.x = -Math.PI / 2;
  table.position.y = BASE_Y - 0.5;
  table.receiveShadow = true;
  scene.add(table);

  // ── 河流 ──
  const riverPositions: number[] = [];
  const riverUvs: number[] = [];
  const riverIndices: number[] = [];
  const RIVER_STEPS = 120;
  for (let i = 0; i <= RIVER_STEPS; i += 1) {
    const x = -W / 2 + (i / RIVER_STEPS) * W;
    const zc = riverZ(x);
    riverPositions.push(x, 0, zc - 0.75, x, 0, zc + 0.75);
    riverUvs.push(i / RIVER_STEPS, 0, i / RIVER_STEPS, 1);
    if (i < RIVER_STEPS) {
      const a = i * 2;
      riverIndices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const riverGeometry = new THREE.BufferGeometry();
  riverGeometry.setAttribute('position', new THREE.Float32BufferAttribute(riverPositions, 3));
  riverGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(riverUvs, 2));
  riverGeometry.setIndex(riverIndices);
  const waterUniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color('#4f9ac9') }, uDeep: { value: new THREE.Color('#1f5f8f') }, uOpacity: { value: 0.88 } };
  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform vec3 uDeep; uniform float uOpacity; varying vec2 vUv;
      void main(){
        float w = sin(vUv.x * 60.0 - uTime * 2.2) * 0.5 + 0.5;
        float w2 = sin(vUv.x * 23.0 + vUv.y * 9.0 + uTime * 1.4) * 0.5 + 0.5;
        float edge = smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
        vec3 c = mix(uDeep, uColor, 0.35 + 0.4 * w * w2) * (0.75 + 0.25 * edge);
        gl_FragColor = vec4(c, uOpacity);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const river = new THREE.Mesh(riverGeometry, waterMaterial);
  river.position.y = WATER_Y;
  river.renderOrder = 2;
  scene.add(river);

  // 洪水水面
  const floodMaterial = new THREE.MeshStandardMaterial({ color: '#3f86b8', transparent: true, opacity: 0, roughness: 0.15, depthWrite: false });
  const floodPlane = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floodMaterial);
  floodPlane.rotation.x = -Math.PI / 2;
  floodPlane.position.y = WATER_Y;
  floodPlane.visible = false;
  floodPlane.renderOrder = 3;
  scene.add(floodPlane);

  // ── 公路与拱桥 ──
  const roadPositions: number[] = [];
  const roadIndices: number[] = [];
  const ROAD_STEPS = 120;
  for (let i = 0; i <= ROAD_STEPS; i += 1) {
    const x = -W / 2 + 0.2 + (i / ROAD_STEPS) * (W - 0.4);
    const zc = roadZ(x);
    const deck = Math.max(heightAtWorld(x, zc), WATER_Y + 0.14) + 0.03;
    roadPositions.push(x, deck, zc - 0.26, x, deck, zc + 0.26);
    if (i < ROAD_STEPS) {
      const a = i * 2;
      roadIndices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const roadGeometry = new THREE.BufferGeometry();
  roadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeometry.setIndex(roadIndices);
  roadGeometry.computeVertexNormals();
  const road = new THREE.Mesh(roadGeometry, std('#d9cdb6', { roughness: 0.9 }));
  road.receiveShadow = true;
  scene.add(road);
  // 桥：路面在河面以上，加栏杆与桥墩
  const bridgeX = 0;
  const bridgeZ = roadZ(bridgeX);
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(bridgeX, WATER_Y, bridgeZ);
  for (const side of [-1, 1]) {
    bridgeGroup.add(box(2.4, 0.06, 0.05, std('#b9ad96'), 0, 0.2, side * 0.26));
    for (const x of [-1.1, -0.55, 0, 0.55, 1.1]) bridgeGroup.add(box(0.05, 0.14, 0.05, std('#b9ad96'), x, 0.12, side * 0.26));
  }
  for (const x of [-0.6, 0.6]) bridgeGroup.add(box(0.14, 0.34, 0.5, std('#a89a84'), x, -0.2, 0));
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 24, Math.PI), std('#a89a84'));
  arch.position.set(0, -0.02, 0);
  arch.rotation.y = Math.PI / 2;
  bridgeGroup.add(arch);
  scene.add(bridgeGroup);

  // ── 树木 ──
  const rand = rng(20261122);
  const treeGeometries = createTreeGeometries();
  const treeSpots: Array<{ x: number; y: number; z: number; s: number; pine: boolean }> = [];
  for (let i = 0; i < 2600 && treeSpots.length < (host.coarse ? 500 : 1100); i += 1) {
    const x = (rand() - 0.5) * (W - 0.6);
    const z = (rand() - 0.5) * (D - 0.6);
    const h = heightAtWorld(x, z);
    if (h < 0.35 || h > 3.2) continue;
    if (Math.abs(z - roadZ(x)) < 0.5) continue;
    if (Math.hypot(x - HERITAGE_POS.x, z - HERITAGE_POS.z) < 3.8) continue;
    treeSpots.push({ x, y: h, z, s: 0.5 + rand() * 0.5, pine: h > 1.9 });
  }
  const broadleaf = new THREE.InstancedMesh(
    treeGeometries.broadleaf,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
    Math.max(1, treeSpots.filter((spot) => !spot.pine).length),
  );
  const pine = new THREE.InstancedMesh(
    treeGeometries.pine,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
    Math.max(1, treeSpots.filter((spot) => spot.pine).length),
  );
  const dummy = new THREE.Object3D();
  let bi = 0;
  let pi = 0;
  for (const spot of treeSpots) {
    dummy.position.set(spot.x, spot.y - 0.02, spot.z);
    dummy.scale.setScalar(spot.s);
    dummy.rotation.y = rand() * Math.PI * 2;
    dummy.updateMatrix();
    if (spot.pine) pine.setMatrixAt(pi++, dummy.matrix);
    else broadleaf.setMatrixAt(bi++, dummy.matrix);
  }
  broadleaf.castShadow = true;
  pine.castShadow = true;
  broadleaf.count = bi;
  pine.count = pi;
  scene.add(broadleaf, pine);

  // ── 建筑地块 ──
  const lots: Lot[] = [];
  for (let i = 0; i < 4000 && lots.length < 260; i += 1) {
    const x = (rand() - 0.5) * (W - 1.6);
    const z = (rand() - 0.5) * (D - 1.2);
    const h = heightAtWorld(x, z);
    const riverDistance = Math.abs(z - riverZ(x));
    if (riverDistance < 1.15 || h < 0.02 || h > 1.5) continue;
    if (Math.abs(z - roadZ(x)) < 0.55) continue;
    if (Math.abs(x - HERITAGE_POS.x) < 1.4 && Math.abs(z - HERITAGE_POS.z) < 1.2) continue;
    if (lots.some((lot) => Math.hypot(lot.x - x, lot.z - z) < 0.62)) continue;
    const slope = Math.abs(heightAtWorld(x + 0.4, z) - h) + Math.abs(heightAtWorld(x, z + 0.4) - h);
    lots.push({
      x,
      z,
      y: h,
      w: 0.34 + rand() * 0.14,
      d: 0.26 + rand() * 0.12,
      rot: Math.round(rand() * 3) * (Math.PI / 2) + (rand() - 0.5) * 0.3,
      suitability: slope < 0.12 ? 1 : slope < 0.4 ? 0.7 : 0.4,
    });
  }

  const wallGeometry = new THREE.BoxGeometry(1, 1, 1);
  wallGeometry.translate(0, 0.5, 0);
  const roofGeometry = new THREE.ConeGeometry(0.72, 1, 4);
  roofGeometry.rotateY(Math.PI / 4);
  roofGeometry.translate(0, 0.5, 0);
  const wallMesh = new THREE.InstancedMesh(wallGeometry, new THREE.MeshStandardMaterial({ roughness: 0.85 }), Math.max(1, lots.length));
  const roofMesh = new THREE.InstancedMesh(roofGeometry, new THREE.MeshStandardMaterial({ roughness: 0.75 }), Math.max(1, lots.length));
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  roofMesh.castShadow = true;
  wallMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  roofMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  wallMesh.frustumCulled = false;
  roofMesh.frustumCulled = false;
  scene.add(wallMesh, roofMesh);

  const wallColor = new THREE.Color();
  const roofColor = new THREE.Color();
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new V3();
  const scale = new V3();
  let buildKey = '';
  let buildingCount = 0;
  let towerCount = 0;
  let floodedCount = 0;

  const rebuildBuildings = (progress: number, site: { x: number; z: number }, waterLevel: number, flat: boolean): void => {
    const key = `${progress.toFixed(2)}|${site.x.toFixed(2)}|${site.z.toFixed(2)}|${waterLevel.toFixed(3)}|${flat ? 1 : 0}`;
    if (key === buildKey) return;
    buildKey = key;
    buildingCount = 0;
    towerCount = 0;
    floodedCount = 0;
    for (let i = 0; i < lots.length; i += 1) {
      const lot = lots[i];
      const dc = Math.hypot(lot.x - site.x, lot.z - site.z);
      const threshold = 5 + (dc * 6.5) / lot.suitability;
      const grown = clamp((progress - threshold) / 7, 0, 1);
      const active = grown > 0.02;
      const flooded = active && lot.y < waterLevel - 0.02;
      let height = 0.24;
      let roofHeight = 0.14;
      let wallHex = '#f1e7d4';
      let roofHex = '#b5523b';
      if (dc < 2.6 && progress > 52) {
        height = 0.8 + ((progress - 52) / 48) * 1.7 * (1 - dc / 3.4);
        roofHeight = 0.05;
        wallHex = '#9fc4d8';
        roofHex = '#5c6b78';
        if (active) towerCount += 1;
      } else if (dc < 5.2 && progress > 18) {
        height = 0.4 + ((progress - 18) / 82) * 0.35;
        roofHeight = 0.16;
        wallHex = '#efe2c8';
        roofHex = '#7d8a94';
      }
      if (flooded) floodedCount += 1;
      if (active) buildingCount += 1;
      const grow = active ? 0.25 + 0.75 * smooth(0, 1, grown) : 0;
      const flatK = flat ? 0.12 : 1;
      euler.set(0, lot.rot, 0);
      quat.setFromEuler(euler);
      pos.set(lot.x, lot.y - 0.02, lot.z);
      scale.set(lot.w * grow, Math.max(0.001, height * grow * flatK), lot.d * grow);
      matrix.compose(pos, quat, scale);
      wallMesh.setMatrixAt(i, matrix);
      wallColor.set(flooded ? '#5f8fb8' : wallHex);
      wallMesh.setColorAt(i, wallColor);
      pos.set(lot.x, lot.y - 0.02 + height * grow * flatK, lot.z);
      scale.set(lot.w * grow * 1.12, Math.max(0.001, roofHeight * grow * flatK), lot.d * grow * 1.12);
      matrix.compose(pos, quat, scale);
      roofMesh.setMatrixAt(i, matrix);
      roofColor.set(flooded ? '#3f6f98' : roofHex);
      roofMesh.setColorAt(i, roofColor);
    }
    wallMesh.instanceMatrix.needsUpdate = true;
    roofMesh.instanceMatrix.needsUpdate = true;
    if (wallMesh.instanceColor) wallMesh.instanceColor.needsUpdate = true;
    if (roofMesh.instanceColor) roofMesh.instanceColor.needsUpdate = true;
  };

  // ── 村址小旗 ──
  const flag = createFlag('#b23a38');
  flag.group.scale.setScalar(0.9);
  scene.add(flag.group);

  // ── 特色古村落 ──
  const heritageRoot = new THREE.Group();
  heritageRoot.position.set(HERITAGE_POS.x, HERITAGE_Y + 0.02, HERITAGE_POS.z);
  scene.add(heritageRoot);
  const heritageBase = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 1.5), std('#d8cfbc'));
  heritageBase.position.y = -0.24;
  heritageBase.castShadow = true;
  heritageBase.receiveShadow = true;
  heritageRoot.add(heritageBase);

  // 可点击的小牌坊：切换 4 座特色古村落
  const pickables: THREE.Object3D[] = [];
  const tabletKeys = Object.keys(HERITAGE);
  tabletKeys.forEach((key, index) => {
    const tablet = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.12, 0.04),
      std(['#b23a38', '#c9771a', '#2b67a3', '#3d7a4f'][index % 4], { roughness: 0.6 }),
    );
    tablet.position.set(HERITAGE_POS.x - 0.9 + index * 0.6, heritageRoot.position.y + 0.2, HERITAGE_POS.z + 1.15);
    tablet.castShadow = true;
    tablet.userData.pickKey = `heritage:${key}`;
    scene.add(tablet);
    pickables.push(tablet);
  });
  // 可点击的水位标尺：洪水测试开关
  const gaugeX = -2.6;
  const gaugeZ = riverZ(gaugeX) + 0.95;
  const gauge = new THREE.Group();
  gauge.position.set(gaugeX, 0, gaugeZ);
  const gaugePost = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.1), std('#fdfaf2'));
  gaugePost.position.y = 0.5;
  gaugePost.castShadow = true;
  gauge.add(gaugePost);
  for (let i = 0; i < 5; i += 1) {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.11), std(i % 2 ? '#b23a38' : '#2b67a3'));
    mark.position.y = 0.14 + i * 0.18;
    gauge.add(mark);
  }
  const gaugeCap = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.16, 4), std('#b23a38'));
  gaugeCap.position.y = 1.08;
  gaugeCap.rotation.y = Math.PI / 4;
  gauge.add(gaugeCap);
  gauge.traverse((node) => {
    node.userData.pickKey = 'flood';
  });
  scene.add(gauge);
  pickables.push(gauge);
  let heritageKeyNow = '';
  const setHeritage = (key: string): void => {
    if (key === heritageKeyNow) return;
    heritageKeyNow = key;
    for (const child of [...heritageRoot.children]) {
      if (child === heritageBase) continue;
      heritageRoot.remove(child);
      child.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        for (const material of [mesh.material].flat() as THREE.Material[]) material?.dispose();
      });
    }
    const item = HERITAGE[key];
    if (!item) return;
    const model = item.build();
    model.scale.setScalar(1.85);
    heritageRoot.add(model);
  };

  // ── 主题 ──
  let themeDark: boolean | null = null;
  let frameTick = 0;
  const applyTheme = (dark: boolean): void => {
    themeDark = dark;
    hemi.intensity = dark ? 0.28 : 0.75;
    sun.intensity = dark ? 2.3 : 3.1;
    fill.intensity = dark ? 0.2 : 0.5;
    (table.material as THREE.MeshStandardMaterial).color.set(dark ? '#231c17' : '#e9dfcc');
    waterUniforms.uColor.value.set(dark ? '#3f86b8' : '#4f9ac9');
    renderer.toneMappingExposure = dark ? 0.9 : 1;
    const bg = document.querySelector<HTMLElement>('.th-bg');
    if (bg) {
      bg.style.background = dark
        ? 'linear-gradient(180deg, #14161b 0%, #26211c 100%)'
        : 'linear-gradient(180deg, #dfe9ee 0%, #f3ecdc 100%)';
    }
  };

  // ── 运行时 ──
  const tmp = new V3();
  let site = { x: SITES.riverside.x, z: SITES.riverside.z };
  let siteName = SITES.riverside.zh;
  let playProgress = -1;
  let floodT = 0;
  let hoverEval: { x: number; z: number; eval: SiteEval } | null = null;

  const hitTerrain = (raycaster: THREE.Raycaster): { x: number; z: number } | null => {
    const hit = raycaster.intersectObject(terrain, false)[0];
    if (!hit) return null;
    return { x: hit.point.x, z: hit.point.z };
  };

  const classifySite = (x: number, z: number): { key: string; zh: string } => {
    const h = heightAtWorld(x, z);
    const riverDistance = Math.abs(z - riverZ(x));
    if (h > 0.9) return { key: 'hill', zh: '山坡' };
    if (riverDistance < 3.6) return { key: 'riverside', zh: '河边平地' };
    return { key: 'terrace', zh: '缓坡台地' };
  };

  const normalizeProgress = (value: number): number => (value > 1000 ? clamp(((value - 1900) / 120) * 100, 0, 100) : clamp(value, 0, 100));

  /**
   * 视角 vs 选中古村的优先级（审计 P1-6）：
   * 以前只要选过古村，全景 / 河谷 / 河岸等按钮就被锁死在古村机位。
   * 规则：viewSeq 递增（用户或 2D 显式 setView）→ 视角优先；
   * heritageKey 自身变化（2D 面板或 3D 拾取重新选古村）→ 古村机位优先。
   */
  let lockViewSeq: number | undefined;
  let lockHeritageKey: string | undefined;
  let viewWins = false;
  const syncViewPriority = (state: SettlementState): void => {
    const heritage = str(state.heritageKey, '');
    if (heritage !== lockHeritageKey) {
      lockHeritageKey = heritage;
      viewWins = false;
    }
    if (state.viewSeq !== lockViewSeq) {
      lockViewSeq = state.viewSeq;
      viewWins = true;
    }
  };

  const definition: World3DDefinition<SettlementState> = {
    scene,
    exposure: 1,
    style: { bgTop: '#dfe9ee', bgBottom: '#f3ecdc' },
    cam: { fov: 30, near: 0.5, far: 160, dist: [4, 40], el: [6, 86], az: [-180, 180], pan: 11 },

    clampCam(camPosNow) {
      camPosNow.y = Math.max(camPosNow.y, 0.8);
    },

    poseKey(state) {
      return `${state.view}|${state.step}|${str(state.heritageKey, '')}`;
    },

    pose(state, viewKey) {
      syncViewPriority(state);
      const heritage = str(state.heritageKey, '');
      const p = viewKey === 'heritage' || (!viewWins && heritage) ? POSES.heritage : POSES[viewKey] ?? POSES.overview;
      return { target: new V3(...p.target), az: p.az, el: p.el, dist: p.dist };
    },

    update(state, dt, elapsed) {
      const dark = isDark();
      frameTick += 1;
      if (dark !== themeDark || frameTick % 30 === 0) applyTheme(dark);

      // 村址
      const choice = SITES[str(state.siteChoice, 'riverside')] ?? SITES.riverside;
      if (state.siteChoice === 'custom') {
        if (typeof state.siteX === 'number' && typeof state.siteZ === 'number') {
          site = { x: state.siteX, z: state.siteZ };
          siteName = str(state.siteName, '自选地块');
        }
      } else {
        site = { x: choice.x, z: choice.z };
        siteName = choice.zh;
      }
      const factor = state.siteChoice === 'custom' ? clamp(evaluateSite(site.x, site.z).score / 6, 0.25, 1) : choice.factor;

      // 发展进度（步骤 1 乡村、步骤 2 城镇、步骤 3 选址对比）
      if (state.play) {
        playProgress = playProgress < 0 ? 0 : (playProgress + dt * 7) % 100;
      } else {
        playProgress = -1;
      }
      const stepYear = state.step === 0 ? 22 : state.step === 1 ? 86 : 48;
      const progress = (playProgress >= 0 ? playProgress : normalizeProgress(num(state.urbanYear, stepYear))) * factor;

      // 洪水
      const floodOn = bool(state.floodToggle, false);
      floodT += ((floodOn ? 1 : 0) - floodT) * (1 - Math.exp(-dt * 2.2));
      const waterLevel = WATER_Y + (FLOOD_Y - WATER_Y) * floodT;
      floodPlane.visible = floodT > 0.01;
      floodPlane.position.y = waterLevel;
      floodMaterial.opacity = 0.62 * floodT;
      river.position.y = waterLevel;

      rebuildBuildings(progress, site, waterLevel, state.pop === true);
      flag.group.position.set(site.x, heightAtWorld(site.x, site.z), site.z);
      flag.uniforms.uTime.value = elapsed;

      setHeritage(str(state.heritageKey, ''));
      heritageRoot.visible = heritageKeyNow !== '';
      waterUniforms.uTime.value = elapsed;
    },

    labels(helper: World3DLabelHelper, state: SettlementState, alpha: number) {
      // 村址评估
      const siteTop = helper.scr(tmp.set(site.x, heightAtWorld(site.x, site.z) + 1.1, site.z));
      const siteEval = evaluateSite(site.x, site.z);
      if (siteTop) {
        helper.tag('site', `村址：${siteName} · ${siteEval.flat} · ${siteEval.water} · ${siteEval.traffic}`, siteTop.x, siteTop.y, {
          key: siteEval.score >= 5 ? '#3d7a4f' : siteEval.score >= 3 ? '#c9771a' : '#b23a38',
          size: 0.9,
          op: alpha,
        });
      }
      // 规模读数
      const townTop = helper.scr(tmp.set(site.x + 2.2, heightAtWorld(site.x, site.z) + 2.4, site.z));
      if (townTop) {
        helper.tag('scale', `建筑 ${buildingCount} 栋 · 高楼 ${towerCount} 栋`, townTop.x, townTop.y, { key: '#2b67a3', size: 0.86, op: alpha });
      }
      // 洪水读数
      if (floodT > 0.05) {
        const floodPos = helper.scr(tmp.set(site.x - 3, 0.9, site.z + 1.5));
        if (floodPos) {
          helper.tag('flood', `洪水位 +${(waterLevelNow() * 100).toFixed(0)} cm · 淹没 ${floodedCount} 栋`, floodPos.x, floodPos.y, {
            key: '#2b67a3',
            size: 0.88,
            op: alpha * floodT,
          });
        }
      }
      // 河流 / 公路 / 桥
      const riverPos = helper.scr(tmp.set(-6.5, 0.25, riverZ(-6.5)));
      if (riverPos) helper.hand('river', '河流', riverPos.x, riverPos.y, { color: '#1f5f8f', size: 0.9, op: alpha });
      const bridgePos = helper.scr(tmp.set(bridgeX, 0.75, bridgeZ));
      if (bridgePos) helper.hand('bridge', '公路桥', bridgePos.x, bridgePos.y, { color: '#4a3f34', size: 0.82, op: alpha });
      const hillPos = helper.scr(tmp.set(-3, heightAtWorld(-3, -6.4) + 0.4, -6.4));
      if (hillPos) helper.hand('hill', '山坡', hillPos.x, hillPos.y, { color: '#3d7a4f', size: 0.86, op: alpha });
      const plainPos = helper.scr(tmp.set(-7, 0.25, riverZ(-7) + 2.2));
      if (plainPos) helper.hand('plain', '冲积平地', plainPos.x, plainPos.y, { color: '#7a6a3a', size: 0.86, op: alpha });
      // 特色古村落
      if (heritageKeyNow) {
        const item = HERITAGE[heritageKeyNow];
        const top = helper.scr(tmp.set(HERITAGE_POS.x, heritageRoot.position.y + 1.0, HERITAGE_POS.z));
        if (top && item) helper.tag('heritage', `${item.zh} · ${item.note}`, top.x, top.y, { key: '#b23a38', size: 0.9, op: alpha });
      }
      // 牌坊与水尺提示
      tabletKeys.forEach((key, index) => {
        const p = helper.scr(tmp.set(HERITAGE_POS.x - 0.9 + index * 0.6, heritageRoot.position.y + 0.48, HERITAGE_POS.z + 1.15));
        if (!p) return;
        helper.tag(`tablet-${key}`, HERITAGE[key].zh, p.x, p.y, {
          size: 0.78,
          op: alpha * (heritageKeyNow === key ? 1 : 0.8),
          fill: heritageKeyNow === key ? '#fff3d6' : undefined,
        });
      });
      const gaugePos = helper.scr(tmp.set(gaugeX, 1.32, gaugeZ));
      if (gaugePos) {
        helper.tag('gauge', bool(state.floodToggle, false) ? '水尺 · 洪水测试中（点击关闭）' : '水尺 · 点击开启洪水测试', gaugePos.x, gaugePos.y, {
          key: '#2b67a3',
          size: 0.8,
          op: alpha,
        });
      }
      // 悬停选址预览
      if (hoverEval) {
        const p = helper.scr(tmp.set(hoverEval.x, heightAtWorld(hoverEval.x, hoverEval.z) + 0.15, hoverEval.z));
        if (p) {
          helper.note(
            'hover',
            p.x,
            p.y,
            p.x + 22,
            p.y - 28,
            `点这里建村：${hoverEval.eval.verdict}（${hoverEval.eval.flat}、${hoverEval.eval.water}、${hoverEval.eval.traffic}）`,
            { key: hoverEval.eval.score >= 5 ? '#3d7a4f' : '#b23a38', op: alpha },
          );
        }
      }
      void state;
    },

    hover(raycaster) {
      if (raycaster.intersectObjects(pickables, true).length) {
        hoverEval = null;
        return true;
      }
      const hit = hitTerrain(raycaster);
      if (!hit || heightAtWorld(hit.x, hit.z) < 0.03) {
        hoverEval = null;
        return false;
      }
      hoverEval = { x: hit.x, z: hit.z, eval: evaluateSite(hit.x, hit.z) };
      return true;
    },

    pick(raycaster, state, engine) {
      const hitPickable = raycaster.intersectObjects(pickables, true)[0];
      if (hitPickable) {
        const key = str<string>(hitPickable.object.userData.pickKey, '');
        if (key === 'flood') {
          engine.patchState?.({ floodToggle: !bool(state.floodToggle, false) });
        } else if (key.startsWith('heritage:')) {
          const next = key.slice('heritage:'.length);
          engine.patchState?.({ heritageKey: str(state.heritageKey, '') === next ? '' : next });
        }
        return;
      }
      const hit = hitTerrain(raycaster);
      if (!hit) return;
      // 河面以下不能建村
      if (heightAtWorld(hit.x, hit.z) < 0.03) return;
      const kind = classifySite(hit.x, hit.z);
      site = { x: hit.x, z: hit.z };
      siteName = kind.zh;
      engine.patchState?.({ siteChoice: 'custom', siteName: kind.zh, siteX: Math.round(hit.x * 10) / 10, siteZ: Math.round(hit.z * 10) / 10 });
    },

    dispose() {
      wallMesh.dispose();
      roofMesh.dispose();
      broadleaf.dispose();
      pine.dispose();
    },
  };

  const waterLevelNow = (): number => WATER_Y + (FLOOD_Y - WATER_Y) * floodT;

  return definition;
};

const module = createWorldSceneModule<SettlementState>(factory);

export default module as unknown as Scene3DModule<BaseLab3DState>;
