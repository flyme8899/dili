/**
 * `/language` 语言和宗教（Pattern B 宿主 · 3D 语言/宗教传播地球 + 三大宗教微缩建筑群）。
 *
 * - 左：3D 地球，联合国六种正式语言与三大宗教的发光传播弧线（按 `timelineYear` 逐段生长），
 *   高亮弧线上有沿弧飞行的光点；点击球面选中最近的语言；
 * - 右：石砌广场上的三座微缩建筑——哥特式尖顶教堂、穹顶宣礼塔清真寺、飞檐宝塔佛寺；
 *   切换语言 / 宗教 / 音频短语时，对应建筑向外发出动态声波光环；
 * - `play` 自动巡览六种语言（步骤 1—2）或三大宗教（步骤 3）；明暗主题实时调整暖金建筑打光与背景。
 *
 * 联动状态：`selectedLang` / `religion` / `timelineYear` / `buildingKey` / `audioPhrase`（缺省有合理默认值）。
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
import { canvas2d, clamp } from '@/components/three/room3d';
import { DEG, createEarthTexture, lonLatToVec3, vec3ToLonLat, wrapLon } from '@/components/three/globeUtils';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);

export interface LanguageState extends BaseLab3DState {
  selectedLang?: string;
  religion?: string;
  timelineYear?: number;
  buildingKey?: string;
  audioPhrase?: string;
}

const isDark = (): boolean => document.documentElement.dataset.theme === 'dark';
const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const str = <T extends string>(value: unknown, fallback: T): T => (typeof value === 'string' ? (value as T) : fallback);
const shortest = (angle: number): number => {
  let x = (angle + Math.PI) % (Math.PI * 2);
  if (x < 0) x += Math.PI * 2;
  return x - Math.PI;
};

// ───────────────────────── 数据：六种正式语言 / 三大宗教 ─────────────────────────
interface Spread {
  lat: number;
  lon: number;
  y0: number;
  y1: number;
}

interface LangItem {
  key: string;
  zh: string;
  phrase: string;
  pinyin: string;
  color: string;
  origin: { lat: number; lon: number };
  note: string;
  spread: readonly Spread[];
}

const s = (lat: number, lon: number, y0: number, y1: number): Spread => ({ lat, lon, y0, y1 });

export const LANGS: readonly LangItem[] = [
  {
    key: 'zh', zh: '汉语', phrase: '你好', pinyin: 'Nǐ hǎo', color: '#c8452e', origin: { lat: 34, lon: 108 },
    note: '使用人数最多', spread: [s(35, 139, 1600, 1900), s(1.3, 103.8, 1700, 1950), s(-6, 107, 1700, 1950), s(14.6, 121, 1600, 1900), s(45, -73, 1850, 1980), s(49, -123, 1880, 1990), s(21, 106, 1700, 1950)],
  },
  {
    key: 'en', zh: '英语', phrase: 'Hello', pinyin: 'Hello', color: '#2b67a3', origin: { lat: 51.5, lon: -0.1 },
    note: '使用范围最广', spread: [s(40, -74, 1600, 1780), s(-33.9, 151.2, 1780, 1900), s(28.6, 77.2, 1750, 1950), s(1.3, 103.8, 1800, 1960), s(-26.2, 28, 1800, 1950), s(6.5, 3.4, 1850, 1960), s(-1.3, 36.8, 1900, 1970)],
  },
  {
    key: 'fr', zh: '法语', phrase: 'Bonjour', pinyin: 'Bonjour', color: '#7b4fa0', origin: { lat: 48.8, lon: 2.3 },
    note: '欧洲、非洲多国', spread: [s(5.3, -4, 1600, 1900), s(36.8, 3, 1600, 1850), s(14.7, -17, 1650, 1900), s(-18.9, 47.5, 1750, 1920), s(45.5, -73.6, 1650, 1850), s(50.8, 4.4, 1600, 1800)],
  },
  {
    key: 'ru', zh: '俄语', phrase: 'Привет', pinyin: 'Privet', color: '#3d7a4f', origin: { lat: 55.7, lon: 37.6 },
    note: '俄罗斯及周边', spread: [s(43.2, 76.9, 1700, 1900), s(41.3, 69.3, 1700, 1900), s(59.9, 30.3, 1500, 1750), s(53.9, 27.6, 1500, 1750), s(50.4, 30.5, 1500, 1750)],
  },
  {
    key: 'es', zh: '西班牙语', phrase: '¡Hola!', pinyin: 'Hola', color: '#c9771a', origin: { lat: 40.4, lon: -3.7 },
    note: '拉丁美洲多国', spread: [s(19.4, -99.1, 1520, 1700), s(-34.6, -58.4, 1530, 1700), s(-33.4, -70.6, 1540, 1700), s(4.7, -74, 1530, 1700), s(-12, -77, 1530, 1700), s(14.6, -90.5, 1530, 1700)],
  },
  {
    key: 'ar', zh: '阿拉伯语', phrase: 'مرحبا', pinyin: 'Marhaban', color: '#1d4f86', origin: { lat: 24.7, lon: 46.7 },
    note: '西亚、北非多国', spread: [s(30, 31.2, 640, 900), s(33.9, 35.5, 640, 900), s(33.6, -7.6, 700, 1000), s(36.8, 3, 700, 1000), s(25.2, 55.3, 650, 900), s(15.4, 44.2, 620, 900)],
  },
];

interface ReligionItem {
  key: string;
  zh: string;
  building: string;
  buildingZh: string;
  color: string;
  origin: { lat: number; lon: number };
  spread: readonly Spread[];
}

export const RELIGIONS: readonly ReligionItem[] = [
  {
    key: 'christian', zh: '基督教', building: 'church', buildingZh: '哥特式尖顶教堂', color: '#c8452e', origin: { lat: 31.8, lon: 35.2 },
    spread: [s(41.9, 12.5, 40, 400), s(48.8, 2.3, 100, 600), s(40, -74, 1500, 1750), s(-23.5, -46.6, 1500, 1800), s(6.5, 3.4, 1500, 1900), s(-33.9, 151.2, 1780, 1900), s(55.7, 37.6, 900, 1400)],
  },
  {
    key: 'islam', zh: '伊斯兰教', building: 'mosque', buildingZh: '穹顶宣礼塔清真寺', color: '#3d7a4f', origin: { lat: 21.4, lon: 39.8 },
    spread: [s(30, 31.2, 640, 900), s(33.9, 35.5, 640, 900), s(41, 29, 700, 1100), s(6.5, 3.4, 1000, 1500), s(24.7, 46.7, 610, 800), s(33.6, -7.6, 700, 1100), s(1.3, 103.8, 1200, 1600)],
  },
  {
    key: 'buddhism', zh: '佛教', building: 'temple', buildingZh: '飞檐宝塔佛寺', color: '#c9771a', origin: { lat: 25.6, lon: 85.1 },
    spread: [s(27.5, 90.5, -480, -200), s(16.8, 96.2, -400, 100), s(13.7, 100.5, -300, 300), s(35, 138, 500, 800), s(28.6, 77.2, -300, 100), s(34, 108, 0, 600), s(-7, 110, 300, 800)],
  },
];

const LANG_BY_KEY = new Map(LANGS.map((item) => [item.key, item]));
const RELIGION_BY_KEY = new Map(RELIGIONS.map((item) => [item.key, item]));
const RELIGION_BY_BUILDING = new Map(RELIGIONS.map((item) => [item.building, item]));

// ───────────────────────── 建模小工具 ─────────────────────────
const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...extra });
const glowMat = (color: string, intensity = 1.2): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.5 });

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

const cone = (r: number, h: number, material: THREE.Material, x = 0, y = 0, z = 0, seg = 4): THREE.Mesh => {
  const geometry = new THREE.ConeGeometry(r, h, seg);
  geometry.rotateY(Math.PI / 4);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  return mesh;
};

/** 三棱柱屋顶：截面底边沿 Z（span），沿 X 方向拉伸 len */
const prismX = (span: number, h: number, len: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
  const shape = new THREE.Shape();
  shape.moveTo(-span / 2, 0);
  shape.lineTo(span / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
  geometry.translate(0, 0, -len / 2);
  geometry.rotateY(Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
};

const dome = (r: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
};

// ───────────────────────── 三座宗教建筑 ─────────────────────────
function buildChurch(): THREE.Group {
  const g = new THREE.Group();
  const stone = std('#ece4d3');
  const roof = std('#4a5560', { roughness: 0.7 });
  const gold = std('#d4a854', { metalness: 0.8, roughness: 0.3 });
  const glass = glowMat('#ffd98a', 1.4);
  const blue = glowMat('#6aa8e8', 1.1);
  g.add(box(1.05, 0.05, 0.66, std('#d8cfbc'), 0, 0, 0));
  // 中殿 + 屋顶
  g.add(box(0.86, 0.46, 0.42, stone, 0, 0.05, 0));
  g.add(prismX(0.5, 0.3, 0.9, roof, 0, 0.51, 0));
  // 横厅
  g.add(box(0.24, 0.44, 0.7, stone, 0.14, 0.05, 0));
  g.add(cone(0.26, 0.24, roof, 0.14, 0.49, 0));
  // 西立面双塔 + 尖顶
  for (const side of [-1, 1]) {
    g.add(box(0.18, 1.15, 0.18, stone, -0.56, 0.05, side * 0.17));
    g.add(cone(0.1, 0.42, roof, -0.56, 1.2, side * 0.17, 8));
    g.add(box(0.018, 0.14, 0.018, gold, -0.56, 1.62, side * 0.17));
    g.add(box(0.08, 0.016, 0.016, gold, -0.56, 1.7, side * 0.17));
    g.add(box(0.03, 0.16, 0.06, glass, -0.56, 0.42, side * 0.17 + 0.1));
  }
  // 玫瑰窗与侧窗
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 24), blue);
  rose.rotation.z = Math.PI / 2;
  rose.position.set(-0.435, 0.38, 0);
  g.add(rose);
  for (const side of [-1, 1]) {
    for (const x of [-0.26, -0.06, 0.32]) g.add(box(0.06, 0.2, 0.02, glass, x, 0.16, side * 0.215));
  }
  g.add(box(0.02, 0.18, 0.1, std('#5b3b22'), -0.435, 0.05, 0));
  g.userData.topY = 1.84;
  g.userData.buildingKey = 'church';
  return g;
}

function buildMosque(): THREE.Group {
  const g = new THREE.Group();
  const wall = std('#f3ead8');
  const teal = std('#3f8f8a', { roughness: 0.55 });
  const gold = std('#d4a854', { metalness: 0.8, roughness: 0.3 });
  const glass = glowMat('#ffe0a0', 1.3);
  g.add(box(1.15, 0.05, 1.05, std('#d8cfbc'), 0, 0, 0));
  g.add(box(0.8, 0.42, 0.8, wall, 0, 0.05, 0));
  g.add(dome(0.34, teal, 0, 0.47, 0));
  g.add(cyl(0.02, 0.03, 0.14, gold, 0, 0.81, 0, 10));
  const crescent = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 8, 24, Math.PI * 1.5), gold);
  crescent.position.set(0, 0.99, 0);
  crescent.rotation.z = Math.PI * 0.75;
  g.add(crescent);
  // 宣礼塔
  for (const [x, z] of [[-0.5, -0.46], [0.5, -0.46], [-0.5, 0.46], [0.5, 0.46]] as const) {
    g.add(cyl(0.042, 0.05, 1.1, wall, x, 0.05, z, 14));
    const balcony = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 8, 20), gold);
    balcony.rotation.x = Math.PI / 2;
    balcony.position.set(x, 0.82, z);
    g.add(balcony);
    g.add(cone(0.062, 0.26, teal, x, 1.15, z, 12));
  }
  // 拱门与窗
  g.add(box(0.16, 0.22, 0.02, glass, 0, 0.05, 0.405));
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 16, 1, false, 0, Math.PI), glass);
  arch.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  arch.position.set(0, 0.27, 0.405);
  g.add(arch);
  for (const x of [-0.26, 0.26]) g.add(box(0.07, 0.16, 0.02, glass, x, 0.16, 0.405));
  for (const side of [-1, 1]) {
    for (const z of [-0.2, 0.2]) g.add(box(0.02, 0.16, 0.07, glass, side * 0.405, 0.16, z));
  }
  // 庭院小水池
  g.add(cyl(0.11, 0.12, 0.04, std('#7fb7d6', { roughness: 0.2 }), 0, 0.05, 0.46, 20));
  g.userData.topY = 1.02;
  g.userData.buildingKey = 'mosque';
  return g;
}

function buildTemple(): THREE.Group {
  const g = new THREE.Group();
  const red = std('#b23a38');
  const roof = std('#3f4a52', { roughness: 0.7 });
  const gold = std('#d4a854', { metalness: 0.8, roughness: 0.3 });
  const stone = std('#cfc7b6');
  g.add(box(1.3, 0.06, 0.95, stone, 0, 0, 0));
  // 大殿
  g.add(box(0.7, 0.3, 0.46, red, -0.22, 0.06, 0));
  const hallRoof = cone(0.6, 0.26, roof, -0.22, 0.36, 0);
  hallRoof.scale.set(1.12, 1, 0.82);
  g.add(hallRoof);
  g.add(box(0.46, 0.03, 0.04, gold, -0.22, 0.6, 0));
  for (const x of [-0.5, -0.3, -0.14, 0.06]) g.add(cyl(0.022, 0.022, 0.3, std('#8a2b28'), x, 0.06, 0.25, 10));
  g.add(box(0.2, 0.2, 0.02, glowMat('#ffcf7a', 1.0), -0.22, 0.06, 0.235));
  // 五层宝塔
  for (let tier = 0; tier < 5; tier += 1) {
    const w = 0.34 - tier * 0.045;
    const y = 0.06 + tier * 0.16;
    g.add(box(w, 0.1, w, red, 0.4, y, 0));
    g.add(box(w + 0.13, 0.024, w + 0.13, roof, 0.4, y + 0.1, 0));
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const tip = cone(0.026, 0.05, roof, 0.4 + sx * (w / 2 + 0.06), y + 0.11, sz * (w / 2 + 0.06), 6);
      tip.rotation.set(sz * -0.5, 0, sx * 0.5);
      g.add(tip);
    }
  }
  g.add(cyl(0.012, 0.02, 0.2, gold, 0.4, 0.86, 0, 10));
  const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), gold);
  jewel.position.set(0.4, 1.08, 0);
  g.add(jewel);
  g.userData.topY = 1.1;
  g.userData.buildingKey = 'temple';
  return g;
}

// ───────────────────────── 场景布局 ─────────────────────────
const GLOBE_POS = new V3(-2.3, 0.12, 0);
const PLAZA_POS = new V3(2.4, -0.95, 0);
const BUILDING_POS: Record<string, THREE.Vector3> = {
  church: new V3(1.1, -0.95, -0.8),
  mosque: new V3(3.7, -0.95, -0.75),
  temple: new V3(2.4, -0.95, 1.2),
};

const POSES: Record<string, { az: number; el: number; dist: number; target: [number, number, number] }> = {
  overview: { az: 0, el: 14, dist: 12.5, target: [0.2, -0.35, 0] },
  tilt: { az: 32, el: 30, dist: 12.5, target: [0.2, -0.35, 0] },
  top: { az: 0, el: 74, dist: 13, target: [0.2, -0.35, 0] },
  globe: { az: 0, el: 12, dist: 5.6, target: [-2.3, 0.12, 0] },
  globeTilt: { az: 28, el: 28, dist: 5.8, target: [-2.3, 0.12, 0] },
  globeTop: { az: 0, el: 70, dist: 6.2, target: [-2.3, 0.12, 0] },
  church: { az: 8, el: 14, dist: 8.6, target: [2.2, 0.35, -1.15] },
  mosque: { az: -20, el: 18, dist: 3.6, target: [3.7, -0.45, -0.75] },
  temple: { az: 12, el: 20, dist: 3.6, target: [2.4, -0.45, 1.2] },
};

const SEGMENTS = 48;
const RADIAL = 5;

interface ArcItem {
  group: 'lang' | 'religion';
  key: string;
  curve: THREE.CatmullRomCurve3;
  mesh: THREE.Mesh;
  y0: number;
  y1: number;
}

const factory = (host: WorldHostContext): World3DDefinition<LanguageState> => {
  const { renderer } = host;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.28;

  // 灯光：暖金主光 + 冷补光 + 轮廓光
  const hemi = new THREE.HemisphereLight('#fff2dc', '#4a3320', 0.6);
  const key = new THREE.DirectionalLight('#ffe2b0', 2.8);
  key.position.set(-3.5, 7, 6.5);
  key.castShadow = true;
  const shadowSize = host.coarse ? 1024 : 2048;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 30;
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 5;
  key.shadow.camera.bottom = -5;
  key.shadow.bias = -8e-4;
  key.shadow.normalBias = 0.02;
  const fill = new THREE.DirectionalLight('#cfe0f5', 0.55);
  fill.position.set(6, 3, 5);
  const rim = new THREE.DirectionalLight('#ffb37a', 1.2);
  rim.position.set(2, 5, -7);
  scene.add(hemi, key, fill, rim);

  // 地面
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), std('#e6d8c0', { roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.96;
  floor.receiveShadow = true;
  scene.add(floor);

  // 地球
  const earthRaw = createEarthTexture(renderer, { width: 1024, height: 512 });
  const globeG = new THREE.Group();
  globeG.position.copy(GLOBE_POS);
  scene.add(globeG);
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(1, 72, 54),
    new THREE.MeshStandardMaterial({ map: earthRaw.texture, roughness: 0.85, metalness: 0.02 }),
  );
  earth.castShadow = true;
  earth.receiveShadow = true;
  globeG.add(earth);
  const atmosMaterial = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#ffd9a8') }, uPower: { value: 2.5 }, uOpacity: { value: 0.5 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uPower; uniform float uOpacity; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), uPower); gl_FragColor = vec4(uColor, f * uOpacity); }',
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });
  const atmos = new THREE.Mesh(new THREE.SphereGeometry(1.06, 48, 32), atmosMaterial);
  atmos.position.copy(GLOBE_POS);
  scene.add(atmos);
  // 地球支架
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 1.0, 20), std('#6a3c1e', { roughness: 0.5 }));
  stand.position.set(GLOBE_POS.x, -0.5, GLOBE_POS.z);
  stand.castShadow = true;
  scene.add(stand);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.08, 40), std('#6a3c1e', { roughness: 0.5 }));
  foot.position.set(GLOBE_POS.x, -0.92, GLOBE_POS.z);
  foot.castShadow = true;
  foot.receiveShadow = true;
  scene.add(foot);

  // 传播弧线
  const arcs: ArcItem[] = [];
  const arcMaterial = (color: string): THREE.MeshBasicMaterial =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false });
  const addArcs = (group: 'lang' | 'religion', key: string, color: string, origin: { lat: number; lon: number }, spread: readonly Spread[]): void => {
    const a = lonLatToVec3(origin.lon, origin.lat, new V3(), 1);
    for (const target of spread) {
      const b = lonLatToVec3(target.lon, target.lat, new V3(), 1);
      const angle = Math.max(1e-3, a.angleTo(b));
      const points: THREE.Vector3[] = [];
      for (let i = 0; i <= SEGMENTS; i += 1) {
        const t = i / SEGMENTS;
        const p = new V3()
          .copy(a)
          .multiplyScalar(Math.sin((1 - t) * angle) / Math.sin(angle))
          .addScaledVector(b, Math.sin(t * angle) / Math.sin(angle));
        p.multiplyScalar(1.012 + (0.1 + 0.3 * (angle / Math.PI)) * Math.sin(Math.PI * t));
        points.push(p);
      }
      const curve = new THREE.CatmullRomCurve3(points);
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, SEGMENTS, 0.0055, RADIAL, false), arcMaterial(color));
      globeG.add(mesh);
      arcs.push({ group, key, curve, mesh, y0: target.y0, y1: target.y1 });
    }
    // 起源点
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    dot.position.copy(a).multiplyScalar(1.012);
    dot.userData.originKey = key;
    dot.userData.originGroup = group;
    globeG.add(dot);
  };
  for (const lang of LANGS) addArcs('lang', lang.key, lang.color, lang.origin, lang.spread);
  for (const religion of RELIGIONS) addArcs('religion', religion.key, religion.color, religion.origin, religion.spread);

  // 弧线上的飞行光点
  const cometMaterial = new THREE.MeshBasicMaterial({ color: '#fff6d8', toneMapped: false });
  const comets: THREE.Mesh[] = [];
  for (let i = 0; i < 20; i += 1) {
    const comet = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), cometMaterial);
    comet.visible = false;
    globeG.add(comet);
    comets.push(comet);
  }

  // 广场与建筑
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.55, 0.06, 64), std('#d9d0bd', { roughness: 0.9 }));
  plaza.position.copy(PLAZA_POS).add(new V3(0, -0.03, 0));
  plaza.receiveShadow = true;
  scene.add(plaza);
  const plazaRing = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.02, 8, 96), std('#c9a25a', { metalness: 0.6, roughness: 0.4 }));
  plazaRing.rotation.x = Math.PI / 2;
  plazaRing.position.copy(PLAZA_POS);
  scene.add(plazaRing);

  const factCanvas = document.createElement('canvas');
  factCanvas.width = 1024;
  factCanvas.height = 420;
  const factCtx = factCanvas.getContext('2d');
  if (factCtx) {
    factCtx.fillStyle = '#f6f0e4';
    factCtx.fillRect(0, 0, 1024, 420);
    factCtx.fillStyle = '#8c2f2a';
    factCtx.font = 'bold 52px "PingFang SC", "Microsoft YaHei", sans-serif';
    factCtx.fillText('汉语：世界上使用人数最多', 46, 100);
    factCtx.fillStyle = '#1d4e89';
    factCtx.fillText('英语：世界上使用范围最广', 46, 190);
    factCtx.fillStyle = '#3a342c';
    factCtx.font = '34px "PingFang SC", "Microsoft YaHei", sans-serif';
    factCtx.fillText('你好   Hello   Bonjour   Привет   Hola   مرحبا', 46, 290);
    factCtx.fillText('三大宗教：基督教 · 伊斯兰教 · 佛教', 46, 360);
  }
  const factTex = new THREE.CanvasTexture(factCanvas);
  factTex.colorSpace = THREE.SRGBColorSpace;
  const factBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 1.56),
    new THREE.MeshBasicMaterial({ map: factTex, toneMapped: false }),
  );
  factBoard.position.set(2.35, 0.85, -2.45);
  scene.add(factBoard);

  const buildings: Record<string, THREE.Group> = {
    church: buildChurch(),
    mosque: buildMosque(),
    temple: buildTemple(),
  };
  const buildingList: THREE.Group[] = [];
  for (const [key, group] of Object.entries(buildings)) {
    group.position.copy(BUILDING_POS[key]);
    group.scale.setScalar(0.95);
    scene.add(group);
    buildingList.push(group);
    // 建筑底座色环
    const religion = RELIGION_BY_BUILDING.get(key);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.014, 8, 64),
      new THREE.MeshBasicMaterial({ color: religion?.color ?? '#c8452e', transparent: true, opacity: 0.55, toneMapped: false }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(BUILDING_POS[key]).add(new V3(0, 0.01, 0));
    scene.add(ring);
  }

  // 声波光环
  const waveRings: THREE.Mesh[] = [];
  const waveT: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.02, 8, 64),
      new THREE.MeshBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.visible = false;
    scene.add(ring);
    waveRings.push(ring);
    waveT.push(-1);
  }
  let waveKey = 'church';
  const triggerWaves = (key: string, color: string): void => {
    waveKey = key;
    for (let i = 0; i < waveRings.length; i += 1) {
      waveT[i] = -i * 0.28;
      (waveRings[i].material as THREE.MeshBasicMaterial).color.set(color);
    }
  };

  // ── 主题 ──
  let themeDark: boolean | null = null;
  let frameTick = 0;
  const applyTheme = (dark: boolean): void => {
    themeDark = dark;
    hemi.intensity = dark ? 0.22 : 0.6;
    key.intensity = dark ? 2.4 : 2.8;
    fill.intensity = dark ? 0.22 : 0.55;
    rim.intensity = dark ? 1.7 : 1.2;
    (floor.material as THREE.MeshStandardMaterial).color.set(dark ? '#2b221b' : '#e6d8c0');
    renderer.toneMappingExposure = dark ? 0.95 : 1;
    const bg = document.querySelector<HTMLElement>('.th-bg');
    if (bg) {
      bg.style.background = dark
        ? 'linear-gradient(180deg, #15130f 0%, #2c231a 100%)'
        : 'linear-gradient(180deg, #f1e7d4 0%, #dcc9a8 100%)';
    }
  };

  // ── 运行时 ──
  const camPos = new V3(0, 3, 12);
  const camDir = new V3(0, 0.2, 1);
  const tmp = new V3();
  const tmp2 = new V3();
  let theta = 0;
  let spinGoal = 0;
  let cycleT = 0;
  let cycleIndex = -1;
  let lastTrigger = '';
  let hoverKey = '';
  let currentPhrase = LANGS[0].phrase;
  let currentPinyin = LANGS[0].pinyin;

  const hitGlobe = (raycaster: THREE.Raycaster): { lon: number; lat: number } | null => {
    const hit = raycaster.intersectObject(earth, false)[0];
    if (!hit) return null;
    const local = earth.worldToLocal(hit.point.clone());
    const [lon, lat] = vec3ToLonLat(local);
    return { lon: wrapLon(lon), lat };
  };

  const buildingOf = (object: THREE.Object3D | null): string => {
    let node: THREE.Object3D | null = object;
    while (node) {
      if (typeof node.userData?.buildingKey === 'string') return node.userData.buildingKey as string;
      node = node.parent;
    }
    return '';
  };

  const nearestLang = (lat: number, lon: number): LangItem => {
    let best = LANGS[0];
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const lang of LANGS) {
      let dLon = Math.abs(lon - lang.origin.lon);
      if (dLon > 180) dLon = 360 - dLon;
      const distance = Math.hypot(lat - lang.origin.lat, dLon * Math.cos(lat * DEG));
      if (distance < bestDistance) {
        bestDistance = distance;
        best = lang;
      }
    }
    return best;
  };

  /** 当前聚焦的语言 / 宗教（由步骤与状态共同决定） */
  const focusOf = (state: LanguageState): { lang: LangItem | null; religion: ReligionItem | null; building: string } => {
    const religionKey = str(state.religion, state.step === 2 ? 'christian' : '');
    const religion = RELIGION_BY_KEY.get(religionKey) ?? null;
    const lang = LANG_BY_KEY.get(str(state.selectedLang, state.step === 0 ? 'zh' : '')) ?? null;
    // 建筑机位只由显式选择的 buildingKey 决定；宗教默认只驱动弧线与声波
    const building = str(state.buildingKey, '');
    return { lang, religion, building };
  };

  /**
   * 视角 vs 选中建筑的优先级（审计 P1-6）：
   * 以前只要点选过建筑 / 宗教，focus.building 就会把全景 / 地球 / 斜看等按钮永久锁死。
   * 规则：viewSeq 递增（用户或 2D 显式 setView）→ 视角优先；
   * buildingKey 自身变化（2D 面板或 3D 拾取重新选建筑）→ 建筑机位优先。
   */
  let lockViewSeq: number | undefined;
  let lockBuildingKey: string | undefined;
  let viewWins = false;
  const syncViewPriority = (state: LanguageState): void => {
    const building = str(state.buildingKey, '');
    if (building !== lockBuildingKey) {
      lockBuildingKey = building;
      viewWins = false;
    }
    if (state.viewSeq !== lockViewSeq) {
      lockViewSeq = state.viewSeq;
      viewWins = true;
    }
  };

  const definition: World3DDefinition<LanguageState> = {
    scene,
    exposure: 1,
    style: { bgTop: '#f1e7d4', bgBottom: '#dcc9a8' },
    cam: { fov: 30, near: 0.5, far: 80, dist: [2.6, 18], el: [-12, 80], az: [-180, 180], pan: 4.5 },

    clampCam(camPosNow, target) {
      camPos.copy(camPosNow);
      camDir.copy(camPosNow).sub(target).normalize();
    },

    poseKey(state) {
      const focus = focusOf(state);
      // 不含 religion / lang：它们不影响机位，纳入会让选语言时相机被拽回预设
      return `${state.view}|${state.step}|${focus.building}`;
    },

    pose(state, viewKey) {
      syncViewPriority(state);
      const focus = focusOf(state);
      const landmark = viewKey === 'church' || viewKey === 'mosque' || viewKey === 'temple';
      if (landmark) {
        const p = POSES[viewKey];
        return { target: new V3(...p.target), az: p.az, el: p.el, dist: p.dist };
      }
      // 只有在用户没有显式切视角时，选中的建筑才接管机位
      if (!viewWins && focus.building && POSES[focus.building]) {
        const p = POSES[focus.building];
        return { target: new V3(...p.target), az: p.az, el: p.el, dist: p.dist };
      }
      if (viewKey === 'overview') {
        const p = POSES.overview;
        return { target: new V3(...p.target), az: p.az, el: p.el, dist: p.dist };
      }
      if (viewKey === 'globe') {
        const p = POSES.globe;
        return { target: new V3(...p.target), az: p.az, el: p.el, dist: p.dist };
      }
      if (viewKey === 'tilt' || viewKey === 'top') {
        const p = state.step === 2 ? POSES[viewKey] : viewKey === 'tilt' ? POSES.globeTilt : POSES.globeTop;
        return { target: new V3(...p.target), az: p.az, el: p.el, dist: p.dist };
      }
      const fallback = state.step === 2 ? POSES.overview : POSES.globe;
      return { target: new V3(...fallback.target), az: fallback.az, el: fallback.el, dist: fallback.dist };
    },

    update(state, dt, elapsed) {
      const dark = isDark();
      frameTick += 1;
      if (dark !== themeDark || frameTick % 30 === 0) applyTheme(dark);

      // play：自动巡览
      if (state.play) {
        cycleT += dt;
        const period = 2.6;
        const index = Math.floor(cycleT / period);
        if (index !== cycleIndex) {
          cycleIndex = index;
          if (state.step === 2) {
            const religion = RELIGIONS[index % RELIGIONS.length];
            triggerWaves(religion.building, religion.color);
          } else {
            const lang = LANGS[index % LANGS.length];
            currentPhrase = lang.phrase;
            currentPinyin = lang.pinyin;
            triggerWaves(focusOf(state).building || 'church', lang.color);
          }
        }
      } else {
        cycleIndex = -1;
        cycleT = 0;
      }

      const focus = focusOf(state);
      const showAllLangs = state.step === 1 && !focus.religion;

      // 语言 / 宗教切换时触发声波
      const triggerId = `${state.audioPhrase ?? ''}|${focus.lang?.key ?? ''}|${focus.religion?.key ?? ''}|${focus.building}|${state.play ? cycleIndex : ''}`;
      if (triggerId !== lastTrigger) {
        lastTrigger = triggerId;
        const lang = focus.lang ?? LANGS[0];
        if (!state.play) {
          currentPhrase = str(state.audioPhrase, lang.phrase);
          currentPinyin = lang.pinyin;
        }
        const building = focus.building || (focus.religion ? focus.religion.building : 'church');
        triggerWaves(building, focus.religion ? focus.religion.color : lang.color);
      }

      // 地球朝向
      const target = focus.religion ? focus.religion.origin : focus.lang ? focus.lang.origin : { lat: 30, lon: 60 };
      if (state.spin) spinGoal += dt * 0.22;
      else spinGoal = -target.lon * DEG - Math.atan2(camDir.z, camDir.x);
      theta += shortest(spinGoal - theta) * (1 - Math.exp(-dt * 4));
      globeG.rotation.y = theta;

      // 弧线：时间线生长 + 高亮
      const year = num(state.timelineYear, 2020);
      for (const arc of arcs) {
        const material = arc.mesh.material as THREE.MeshBasicMaterial;
        const active = arc.group === 'religion' ? arc.key === focus.religion?.key : showAllLangs || arc.key === focus.lang?.key;
        const targetOpacity = active ? 0.92 : arc.group === 'religion' && !focus.religion ? 0.14 : 0.12;
        material.opacity += (targetOpacity - material.opacity) * (1 - Math.exp(-dt * 6));
        const grow = clamp((year - arc.y0) / Math.max(1, arc.y1 - arc.y0), 0, 1);
        arc.mesh.geometry.setDrawRange(0, Math.floor(grow * SEGMENTS) * RADIAL * 6);
      }

      // 飞行光点
      const activeArcs = arcs.filter((arc) => (arc.group === 'religion' ? arc.key === focus.religion?.key : showAllLangs || arc.key === focus.lang?.key));
      for (let i = 0; i < comets.length; i += 1) {
        const comet = comets[i];
        if (!activeArcs.length) {
          comet.visible = false;
          continue;
        }
        const arc = activeArcs[i % activeArcs.length];
        const grow = clamp((year - arc.y0) / Math.max(1, arc.y1 - arc.y0), 0, 1);
        if (grow <= 0.02) {
          comet.visible = false;
          continue;
        }
        // 注意：elapsed 在首帧可能略小于 0，JS 的 % 会保留符号，必须先归一化到 [0, 1)
        const phase = (((elapsed * 0.32 + i * 0.137) % 1) + 1) % 1;
        const t = clamp(phase * grow, 0, 1);
        comet.position.copy(arc.curve.getPoint(t));
        comet.visible = true;
      }

      // 声波光环
      const base = BUILDING_POS[waveKey] ?? BUILDING_POS.church;      const topY = (buildings[waveKey]?.userData.topY as number) ?? 1.2;
      for (let i = 0; i < waveRings.length; i += 1) {
        waveT[i] += dt / 1.7;
        const t = waveT[i];
        const ring = waveRings[i];
        if (t < 0 || t > 1) {
          ring.visible = false;
          continue;
        }
        ring.visible = true;
        ring.position.set(base.x, base.y + topY * 1.05 + t * 0.35, base.z);
        ring.scale.setScalar(0.2 + t * 2.1);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.75;
      }
      atmosMaterial.uniforms.uOpacity.value = dark ? 0.45 : 0.14;
      // pop 为 true 时把建筑压平成立面卡片
      const flatTarget = state.pop === true ? 0.15 : 0.95;
      for (const group of buildingList) {
        group.scale.y += (flatTarget - group.scale.y) * (1 - Math.exp(-dt * 6));
      }
    },

    labels(helper: World3DLabelHelper, state: LanguageState, alpha: number) {
      const focus = focusOf(state);
      const showAllLangs = state.step === 1 && !focus.religion;
      // 语言起源点标注
      for (const lang of LANGS) {
        const on = showAllLangs || lang.key === focus.lang?.key;
        if (!on) continue;
        lonLatToVec3(lang.origin.lon, lang.origin.lat, tmp, 1.05);
        const world = globeG.localToWorld(tmp);
        const facing = tmp2.copy(world).sub(GLOBE_POS).normalize().dot(camDir);
        if (facing < 0.1) continue;
        const p = helper.scr(world);
        if (!p) continue;
        helper.tag(`lang-${lang.key}`, `${lang.zh}「${lang.phrase}」`, p.x, p.y, {
          dot: lang.color,
          size: 0.9,
          op: alpha * clamp((facing - 0.1) / 0.2, 0, 1),
        });
      }
      // 宗教起源点标注
      for (const religion of RELIGIONS) {
        if (religion.key !== focus.religion?.key) continue;
        lonLatToVec3(religion.origin.lon, religion.origin.lat, tmp, 1.05);
        const world = globeG.localToWorld(tmp);
        const p = helper.scr(world);
        if (p) helper.tag(`rel-${religion.key}`, `${religion.zh} · 发源地`, p.x, p.y, { dot: religion.color, size: 0.9, op: alpha });
      }
      // 建筑标注
      for (const religion of RELIGIONS) {
        const base = BUILDING_POS[religion.building];
        const top = helper.scr(tmp.set(base.x, base.y + 1.25, base.z));
        if (!top) continue;
        const on = focus.building === religion.building || hoverKey === religion.building;
        helper.tag(`b-${religion.building}`, `${religion.zh} · ${religion.buildingZh}`, top.x, top.y, {
          key: religion.color,
          size: on ? 0.92 : 0.8,
          op: alpha * (on ? 1 : 0.8),
        });
      }
      // 当前短语（声波光环对应）；只聚焦宗教时不显示语言短语
      const waveBase = BUILDING_POS[waveKey] ?? BUILDING_POS.church;
      const phrasePos = helper.scr(tmp.set(waveBase.x, waveBase.y + 0.2, waveBase.z + 0.7));
      if (phrasePos && (focus.lang || state.play || !focus.religion)) {
        helper.hand('phrase', `「${currentPhrase}」 ${currentPinyin}`, phrasePos.x, phrasePos.y, {
          color: '#8a3b1e',
          size: 1.0,
          op: alpha,
        });
      }
      const year = num(state.timelineYear, 2020);
      const head = helper.scr(tmp.set(GLOBE_POS.x, GLOBE_POS.y + 1.28, GLOBE_POS.z));
      if (head) {
        helper.tag('year', `传播时间线 · 公元 ${year < 0 ? `前 ${Math.abs(year)}` : year} 年`, head.x, head.y, { key: '#c9771a', size: 0.86, op: alpha });
      }
    },

    hover(raycaster) {
      const hitBuilding = raycaster.intersectObjects(buildingList, true)[0];
      if (hitBuilding) {
        hoverKey = buildingOf(hitBuilding.object);
        return true;
      }
      hoverKey = '';
      return hitGlobe(raycaster) !== null;
    },

    pick(raycaster, state, engine) {
      const hitBuilding = raycaster.intersectObjects(buildingList, true)[0];
      if (hitBuilding) {
        const key = buildingOf(hitBuilding.object);
        const religion = RELIGION_BY_BUILDING.get(key);
        if (religion) engine.patchState?.({ buildingKey: key, religion: religion.key });
        return;
      }
      const hit = hitGlobe(raycaster);
      if (!hit) return;
      const lang = nearestLang(hit.lat, hit.lon);
      engine.patchState?.({ selectedLang: lang.key, buildingKey: '', religion: '' });
      void state;
    },

    dispose() {
      for (const arc of arcs) {
        arc.mesh.geometry.dispose();
        (arc.mesh.material as THREE.Material).dispose();
      }
    },
  };

  return definition;
};

const module = createWorldSceneModule<LanguageState>(factory);

export default module as unknown as Scene3DModule<BaseLab3DState>;
