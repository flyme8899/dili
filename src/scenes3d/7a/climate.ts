/**
 * `/climate` 北京的一年 —— Pattern B 世界场景。
 *
 * 对照规格 §3.1-17：「北京四合院 / 胡同微缩院落的一年物候 3D 沙盘：随 `month` 变换正午太阳高度角、投影长度、
 * 植物抽芽 / 盛夏绿荫 / 金秋红叶 / 冬雪覆盖与雨雪粒子，右侧联动 3D 双轴气候柱」。
 *
 * 实现要点：
 * - 四合院沙盘：正房、东西厢房、倒座房、院墙、大门、院中柿子树、石桌与胡同；屋面 / 地面 / 树冠随月份换色；
 * - 真实太阳几何：按所选城市纬度与月份计算太阳赤纬 δ 与正午太阳高度 h = 90° − |φ − δ|，
 *   主光方向随之改变并投射真实阴影；院中「表」（立杆）的影长 = 杆高 ÷ tan h，可随 `showSunAngle` 显示光路与角度弧；
 * - 雨雪粒子：降水量取所选城市当月降水量，气温低于 0°C 时改为降雪；
 * - 3D 双轴气候柱：12 根蓝色降水柱 + 12 个红色气温球与折线，当前月份高亮；`compareCity` 时叠加第二座城市；
 * - 明暗主题、鼠标与触控手势、点击拾取（点柱子换月份 / 点树换月 / 点太阳开关角度标注）与完整 dispose。
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DDefinition,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule } from '@/components/three/worldHost';
import { canvas2d } from '@/components/three/room3d';

// ───────────────────────── 工具 ─────────────────────────
const DEG = Math.PI / 180;
const clamp = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, value));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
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

// ───────────────────────── 城市气候数据（多年平均，示意） ─────────────────────────
interface CityClimate {
  readonly name: string;
  readonly lat: number;
  readonly temp: readonly number[];
  readonly rain: readonly number[];
}
const CITIES: Record<string, CityClimate> = {
  beijing: {
    name: '北京',
    lat: 39.9,
    temp: [-3.1, -0.7, 5.0, 13.1, 19.9, 24.4, 26.2, 25.0, 19.9, 13.1, 5.0, -1.5],
    rain: [3, 6, 10, 22, 36, 74, 192, 146, 48, 22, 10, 3],
  },
  shanghai: {
    name: '上海',
    lat: 31.2,
    temp: [4.8, 6.6, 10.9, 16.4, 21.5, 25.2, 28.6, 28.2, 23.9, 18.2, 12.4, 6.9],
    rain: [62, 70, 95, 105, 120, 180, 145, 130, 140, 65, 55, 45],
  },
  guangzhou: {
    name: '广州',
    lat: 23.1,
    temp: [13.6, 15.2, 18.1, 22.6, 26.0, 27.8, 28.9, 28.6, 27.2, 24.0, 19.4, 15.1],
    rain: [45, 65, 95, 180, 280, 300, 230, 250, 190, 80, 45, 30],
  },
  chengdu: {
    name: '成都',
    lat: 30.7,
    temp: [5.6, 7.5, 11.8, 17.2, 21.6, 24.4, 26.1, 25.8, 21.9, 17.0, 11.9, 7.0],
    rain: [10, 20, 35, 60, 95, 120, 200, 180, 110, 45, 20, 10],
  },
  harbin: {
    name: '哈尔滨',
    lat: 45.8,
    temp: [-18.3, -14.0, -4.0, 6.6, 14.6, 20.4, 23.0, 21.4, 14.4, 5.9, -5.0, -15.0],
    rain: [4, 5, 10, 22, 40, 70, 140, 110, 45, 20, 8, 5],
  },
  urumqi: {
    name: '乌鲁木齐',
    lat: 43.8,
    temp: [-12.6, -9.0, -0.4, 10.0, 17.5, 22.6, 24.5, 22.8, 16.5, 7.5, -2.0, -10.0],
    rain: [10, 12, 20, 32, 40, 45, 60, 45, 25, 20, 15, 12],
  },
  taipei: {
    name: '台北',
    lat: 25.0,
    temp: [16.5, 17.2, 19.0, 22.5, 25.4, 27.6, 29.3, 29.0, 27.2, 24.2, 20.6, 17.6],
    rain: [85, 130, 160, 180, 230, 320, 250, 280, 220, 120, 70, 60],
  },
};
const CITY_KEYS = Object.keys(CITIES);
const MONTH_DAY = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349];
const MONTH_NAMES = ['1 月', '2 月', '3 月', '4 月', '5 月', '6 月', '7 月', '8 月', '9 月', '10 月', '11 月', '12 月'];

/** 物候：树叶量、叶色、开花（0–1） */
const LEAFINESS = [0, 0, 0.3, 0.65, 0.92, 1, 1, 1, 0.86, 0.56, 0.2, 0];
const LEAF_COLORS = ['#7a6a58', '#7a6a58', '#a8d08a', '#7cc46a', '#4f9a48', '#3d7a3a', '#3d7a3a', '#3d7a3a', '#d9802f', '#c0392b', '#d9a441', '#7a6a58'];
const BLOSSOM = [0, 0, 0.85, 0.6, 0, 0, 0, 0, 0, 0, 0, 0];
const PHENOLOGY = [
  '隆冬：落叶休眠，偶有降雪',
  '冬末：气温仍低，积雪未消',
  '早春：抽芽开花',
  '仲春：新叶舒展',
  '暮春：绿叶成荫',
  '初夏：绿荫浓郁，雨水增多',
  '盛夏：最热最多雨',
  '夏末：高温多雨',
  '初秋：天高气爽，叶色转黄',
  '深秋：红叶满院',
  '初冬：叶落草黄',
  '隆冬：落叶休眠，偶有降雪',
];

/** 太阳赤纬（度） */
const declination = (month: number): number => 23.44 * Math.sin((2 * Math.PI * (MONTH_DAY[month] - 81)) / 365);
/** 月份（小数，0–12）→ 积日（平滑插值，12 月到次年 1 月跨年连续） */
const dayOfYear = (month: number): number => {
  const wrapped = ((month % 12) + 12) % 12;
  const index = Math.floor(wrapped);
  const fraction = wrapped - index;
  const from = MONTH_DAY[index];
  const to = index === 11 ? MONTH_DAY[0] + 365 : MONTH_DAY[index + 1];
  return from + (to - from) * fraction;
};
/** 连续月份的太阳赤纬（度）：用于让正午太阳高度 / 影长随月份平滑过渡 */
const declinationAt = (month: number): number => 23.44 * Math.sin((2 * Math.PI * (dayOfYear(month) - 81)) / 365);

function softDot(color: string): THREE.CanvasTexture {
  const [canvas, ctx] = canvas2d(64, 64);
  const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

interface ClimateState extends BaseLab3DState {
  month?: number;
  selectedCity?: string;
  compareCity?: string;
  showSunAngle?: boolean;
}

function buildWorld(host: { renderer: THREE.WebGLRenderer; envTexture: THREE.Texture; coarse: boolean }): World3DDefinition<ClimateState> {
  const scene = new THREE.Scene();
  const dark = isDark();

  const skyGeometry = new THREE.SphereGeometry(340, 32, 16);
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
      const t = clamp((position.getY(index) / 340) * 0.5 + 0.5, 0, 1);
      const eased = t * t * (3 - 2 * t);
      color.setXYZ(index, lerp(b.r, a.r, eased), lerp(b.g, a.g, eased), lerp(b.b, a.b, eased));
    }
    color.needsUpdate = true;
  };

  const hemi = new THREE.HemisphereLight('#eef4fb', '#6f6352', dark ? 0.45 : 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff2d6', dark ? 1.9 : 2.9);
  sun.castShadow = true;
  const shadowSize = host.coarse ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -20;
  sun.shadow.camera.right = 20;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight('#cfe0f5', dark ? 0.3 : 0.55);
  fill.position.set(-10, 6, -8);
  scene.add(fill);

  // ═════════════════════ 四合院沙盘 ═════════════════════
  const CX = -5;
  const CZ = 0;
  const courtyard = new THREE.Group();
  courtyard.name = 'climate-courtyard';
  scene.add(courtyard);

  const groundMaterial = new THREE.MeshStandardMaterial({ color: '#b9b3a6', roughness: 0.92 });
  const ground = new THREE.Mesh(new THREE.BoxGeometry(40, 0.5, 26), groundMaterial);
  ground.position.set(2, -0.25, 0);
  ground.receiveShadow = true;
  courtyard.add(ground);
  const yard = new THREE.Mesh(
    new THREE.BoxGeometry(10.4, 0.06, 10.4),
    new THREE.MeshStandardMaterial({ color: '#a8a297', roughness: 0.9 }),
  );
  yard.position.set(CX, 0.03, CZ);
  yard.receiveShadow = true;
  courtyard.add(yard);
  const lawn = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.08, 2.6),
    new THREE.MeshStandardMaterial({ color: '#7fa35a', roughness: 0.95 }),
  );
  lawn.position.set(CX - 2.2, 0.05, CZ + 1.6);
  lawn.receiveShadow = true;
  courtyard.add(lawn);
  const lane = new THREE.Mesh(
    new THREE.BoxGeometry(40, 0.05, 3.2),
    new THREE.MeshStandardMaterial({ color: '#8f8a80', roughness: 0.95 }),
  );
  lane.position.set(2, 0.025, CZ + 8.2);
  lane.receiveShadow = true;
  courtyard.add(lane);

  const wallMaterial = new THREE.MeshStandardMaterial({ color: '#d9d2c3', roughness: 0.9 });
  const roofMaterial = new THREE.MeshStandardMaterial({ color: '#5f6b73', roughness: 0.75 });
  const woodMaterial = new THREE.MeshStandardMaterial({ color: '#8a4b32', roughness: 0.7 });
  const doorMaterial = new THREE.MeshStandardMaterial({ color: '#a52a22', roughness: 0.6 });

  const roofPrism = (width: number, depth: number, height: number): THREE.BufferGeometry => {
    const shape = new THREE.Shape([
      new THREE.Vector2(-depth / 2, 0),
      new THREE.Vector2(depth / 2, 0),
      new THREE.Vector2(0, height),
    ]);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    geometry.translate(0, 0, -width / 2);
    geometry.rotateY(Math.PI / 2);
    return geometry;
  };

  const makeHall = (width: number, depth: number, height: number, roofHeight: number): THREE.Group => {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMaterial);
    body.position.y = height / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    const roof = new THREE.Mesh(roofPrism(width + 0.5, depth + 0.6, roofHeight), roofMaterial);
    roof.position.y = height;
    roof.castShadow = true;
    roof.receiveShadow = true;
    group.add(roof);
    const eave = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, 0.12, depth + 0.7), woodMaterial);
    eave.position.y = height + 0.02;
    group.add(eave);
    return group;
  };

  const northHall = makeHall(6.4, 2.2, 2.3, 1.1);
  northHall.position.set(CX, 0, CZ - 3.9);
  courtyard.add(northHall);
  const southHall = makeHall(6.4, 1.8, 1.9, 0.9);
  southHall.position.set(CX, 0, CZ + 3.9);
  courtyard.add(southHall);
  const westHall = makeHall(5.2, 2.0, 2.0, 0.95);
  westHall.rotation.y = Math.PI / 2;
  westHall.position.set(CX - 3.9, 0, CZ);
  courtyard.add(westHall);
  const eastHall = makeHall(5.2, 2.0, 2.0, 0.95);
  eastHall.rotation.y = Math.PI / 2;
  eastHall.position.set(CX + 3.9, 0, CZ);
  courtyard.add(eastHall);
  const gate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.1, 0.5), doorMaterial);
  gate.position.set(CX + 4.4, 1.05, CZ + 5.2);
  gate.castShadow = true;
  courtyard.add(gate);

  // 院中柿子树
  const tree = new THREE.Group();
  tree.position.set(CX + 1.4, 0, CZ + 0.6);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.8, 8), new THREE.MeshStandardMaterial({ color: '#5d4631', roughness: 0.9 }));
  trunk.position.y = 0.9;
  trunk.castShadow = true;
  tree.add(trunk);
  const crown = new THREE.Group();
  crown.position.y = 1.7;
  const leafMaterial = new THREE.MeshStandardMaterial({ color: '#3d7a3a', roughness: 0.85 });
  const blossomMaterial = new THREE.MeshStandardMaterial({ color: '#f6c6d0', roughness: 0.8, transparent: true, opacity: 0 });
  const crownBlobs: THREE.Mesh[] = [];
  const blossomBlobs: THREE.Mesh[] = [];
  for (const [bx, by, bz, r] of [
    [0, 0.5, 0, 0.95],
    [0.7, 0.25, 0.2, 0.7],
    [-0.65, 0.3, -0.15, 0.72],
    [0.1, 1.05, -0.1, 0.66],
    [-0.2, 0.2, 0.6, 0.6],
    [0.25, 0.3, -0.6, 0.58],
  ]) {
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), leafMaterial);
    blob.position.set(bx, by, bz);
    blob.castShadow = true;
    crown.add(blob);
    crownBlobs.push(blob);
    const flower = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.55, 1), blossomMaterial);
    flower.position.set(bx * 1.25, by * 1.15 + 0.1, bz * 1.25);
    crown.add(flower);
    blossomBlobs.push(flower);
  }
  tree.add(crown);
  tree.userData = { part: 'tree', name: '院中柿子树' };
  courtyard.add(tree);

  // 石桌石凳
  const stone = new THREE.MeshStandardMaterial({ color: '#8f8a80', roughness: 0.8 });
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 20), stone);
  table.position.set(CX - 0.6, 0.62, CZ - 1.2);
  const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.6, 12), stone);
  tableLeg.position.set(CX - 0.6, 0.3, CZ - 1.2);
  courtyard.add(table, tableLeg);
  for (const [sx, sz] of [
    [-1.5, -1.2],
    [0.3, -1.2],
    [-0.6, -0.3],
  ]) {
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.42, 12), stone);
    stool.position.set(CX + sx, 0.21, CZ + sz);
    stool.castShadow = true;
    courtyard.add(stool);
  }

  // 「表」：立杆 + 影长标尺
  const GNOMON_H = 1.7;
  const gnomon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, GNOMON_H, 12),
    new THREE.MeshStandardMaterial({ color: '#2f261e', roughness: 0.6 }),
  );
  const GNOMON_X = CX - 1.2;
  const GNOMON_Z = CZ + 2.4;
  gnomon.position.set(GNOMON_X, GNOMON_H / 2, GNOMON_Z);
  gnomon.castShadow = true;
  courtyard.add(gnomon);
  const shadowMarker = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.03, 1),
    new THREE.MeshBasicMaterial({ color: '#b23a38', toneMapped: false }),
  );
  shadowMarker.position.set(GNOMON_X, 0.09, GNOMON_Z);
  courtyard.add(shadowMarker);

  // 太阳、日弧、正午光路与角度弧
  const SUN_DIST = 24;
  const sunBall = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 24, 16),
    new THREE.MeshBasicMaterial({ color: '#ffe28a', toneMapped: false, fog: false }),
  );
  sunBall.userData = { part: 'sun', name: '太阳' };
  const sunHalo = new THREE.Mesh(
    new THREE.SphereGeometry(2.3, 24, 16),
    new THREE.MeshBasicMaterial({ color: '#fff2c4', transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false, fog: false }),
  );
  courtyard.add(sunBall, sunHalo);
  const ARC_POINTS = 64;
  const arcGeometry = new THREE.BufferGeometry();
  arcGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_POINTS * 3), 3));
  const sunArc = new THREE.Line(arcGeometry, new THREE.LineBasicMaterial({ color: '#e5a13a', toneMapped: false, transparent: true, opacity: 0.85 }));
  sunArc.frustumCulled = false;
  courtyard.add(sunArc);
  const rayMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 1, 8),
    new THREE.MeshBasicMaterial({ color: '#f2b632', toneMapped: false, transparent: true, opacity: 0.8 }),
  );
  courtyard.add(rayMesh);
  const ANGLE_POINTS = 24;
  const angleGeometry = new THREE.BufferGeometry();
  angleGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ANGLE_POINTS * 3), 3));
  const angleArc = new THREE.Line(angleGeometry, new THREE.LineBasicMaterial({ color: '#b23a38', toneMapped: false }));
  angleArc.frustumCulled = false;
  courtyard.add(angleArc);

  // 雨雪粒子
  const DROP_COUNT = 420;
  const rainPositions = new Float32Array(DROP_COUNT * 6);
  const snowPositions = new Float32Array(DROP_COUNT * 3);
  const dropSeeds = new Float32Array(DROP_COUNT * 4);
  for (let index = 0; index < DROP_COUNT; index += 1) {
    dropSeeds[index * 4] = (hash2(index, 3) - 0.5) * 30;
    dropSeeds[index * 4 + 1] = (hash2(index, 5) - 0.5) * 22;
    dropSeeds[index * 4 + 2] = hash2(index, 7);
    dropSeeds[index * 4 + 3] = 0.7 + hash2(index, 9) * 0.6;
  }
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMaterial = new THREE.LineBasicMaterial({ color: '#5f86ad', transparent: true, opacity: 0, depthWrite: false });
  const rain = new THREE.LineSegments(rainGeometry, rainMaterial);
  rain.frustumCulled = false;
  courtyard.add(rain);
  const snowGeometry = new THREE.BufferGeometry();
  snowGeometry.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const snowMaterial = new THREE.PointsMaterial({
    size: 0.22,
    sizeAttenuation: true,
    map: softDot('rgba(255,255,255,1)'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const snow = new THREE.Points(snowGeometry, snowMaterial);
  snow.frustumCulled = false;
  courtyard.add(snow);

  // ═════════════════════ 3D 双轴气候柱 ═════════════════════
  const chart = new THREE.Group();
  chart.name = 'climate-chart';
  const CHART_X0 = 5.6;
  const CHART_DX = 0.72;
  const CHART_Z = -1.2;
  chart.position.set(0, 0, CHART_Z);
  scene.add(chart);
  const panelCanvas = canvas2d(1024, 512);
  const panelTexture = new THREE.CanvasTexture(panelCanvas[0]);
  panelTexture.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(9.6, 4.8),
    new THREE.MeshBasicMaterial({ map: panelTexture, toneMapped: false }),
  );
  panel.position.set(CHART_X0 + CHART_DX * 5.5, 3.0, -0.4);
  chart.add(panel);
  const panelBack = new THREE.Mesh(new THREE.BoxGeometry(9.9, 5.1, 0.2), new THREE.MeshStandardMaterial({ color: '#6f5a44', roughness: 0.85 }));
  panelBack.position.set(CHART_X0 + CHART_DX * 5.5, 3.0, -0.52);
  panelBack.castShadow = true;
  chart.add(panelBack);

  const barGeometry = new THREE.BoxGeometry(0.46, 1, 0.46);
  barGeometry.translate(0, 0.5, 0);
  const bars: THREE.Mesh[] = [];
  for (let index = 0; index < 12; index += 1) {
    const material = new THREE.MeshStandardMaterial({ color: '#2b67a3', roughness: 0.5 });
    const bar = new THREE.Mesh(barGeometry, material);
    bar.position.set(CHART_X0 + index * CHART_DX, 0.6, 0);
    bar.castShadow = true;
    bar.userData = { part: 'month', month: index };
    chart.add(bar);
    bars.push(bar);
  }
  const dotGeometry = new THREE.SphereGeometry(0.16, 14, 10);
  const dots: THREE.Mesh[] = [];
  const compareDots: THREE.Mesh[] = [];
  const compareBars: THREE.Mesh[] = [];
  for (let index = 0; index < 12; index += 1) {
    const dot = new THREE.Mesh(dotGeometry, new THREE.MeshStandardMaterial({ color: '#b23a38', roughness: 0.4, emissive: '#7a1712', emissiveIntensity: 0.3 }));
    dot.userData = { part: 'month', month: index };
    chart.add(dot);
    dots.push(dot);
    const compareDot = new THREE.Mesh(dotGeometry, new THREE.MeshStandardMaterial({ color: '#c9771a', roughness: 0.4 }));
    compareDot.visible = false;
    chart.add(compareDot);
    compareDots.push(compareDot);
    const compareBar = new THREE.Mesh(barGeometry, new THREE.MeshStandardMaterial({ color: '#7fb3d9', roughness: 0.5, transparent: true, opacity: 0.85 }));
    compareBar.position.set(CHART_X0 + index * CHART_DX, 0.6, 1.0);
    compareBar.visible = false;
    chart.add(compareBar);
    compareBars.push(compareBar);
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
  const tempLine = new THREE.Line(lineGeometry, new THREE.LineBasicMaterial({ color: '#b23a38', toneMapped: false }));
  tempLine.frustumCulled = false;
  chart.add(tempLine);
  const compareLineGeometry = new THREE.BufferGeometry();
  compareLineGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
  const compareLine = new THREE.Line(compareLineGeometry, new THREE.LineBasicMaterial({ color: '#c9771a', toneMapped: false }));
  compareLine.frustumCulled = false;
  compareLine.visible = false;
  chart.add(compareLine);
  const monthMarker = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 5.2, 0.06),
    new THREE.MeshBasicMaterial({ color: '#b23a38', transparent: true, opacity: 0.16, toneMapped: false, depthWrite: false }),
  );
  monthMarker.position.set(CHART_X0, 3.2, -0.2);
  chart.add(monthMarker);

  const tempY = (temperature: number): number => 1.0 + (temperature + 20) * 0.115;
  const rainY = (rain: number): number => 0.6 + (rain / 320) * 4.2;

  const paintPanel = (city: CityClimate, compare: CityClimate | null): void => {
    const [, ctx] = panelCanvas;
    ctx.fillStyle = '#fbf6e9';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#2f261e';
    ctx.font = '700 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${city.name} · 气温（红线）与降水（蓝柱）`, 28, 52);
    ctx.font = '500 20px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#6f6150';
    ctx.fillText(
      compare
        ? `对比：${compare.name}（橙线 / 浅蓝柱）`
        : '红线＝各月气温　蓝柱＝各月降水。北京 1 月最冷、7 月最热，雨热同期',
      28,
      86,
    );
    ctx.strokeStyle = 'rgba(47,38,30,.18)';
    ctx.lineWidth = 2;
    for (let index = 0; index <= 4; index += 1) {
      const y = 120 + index * 84;
      ctx.beginPath();
      ctx.moveTo(64, y);
      ctx.lineTo(980, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#6f6150';
    ctx.font = '500 18px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    for (let index = 0; index < 12; index += 1) {
      ctx.fillText(String(index + 1), 110 + index * 72, 496);
    }
    panelTexture.needsUpdate = true;
  };

  // ── 运行状态 ──
  let themeDark = dark;
  let lastKey = '';
  let currentMonth = 6;
  let currentCity: CityClimate = CITIES.beijing;
  let currentCompare: CityClimate | null = null;
  let showAngle = true;
  /** 平滑后的月份（0–12 小数），让太阳方位与影长连续变化而不是逐月跳变 */
  let monthFloat = 6;
  let currentMonthFloat = 6;
  let lastMonthSeen = -1;
  let lastMonthChangeAt = 0;
  const scratch = new THREE.Vector3();
  const scratchColor = new THREE.Color();
  const poseCompare = new THREE.Vector3(CHART_X0 + CHART_DX * 5.5, 2.6, CHART_Z);
  const poseTop = new THREE.Vector3(1, 1, 0);
  const poseDefault = new THREE.Vector3(1, 2, 0);
  const sceneOrigin = new THREE.Vector3(CX, 0, CZ);
  const gnomonTop = new THREE.Vector3(GNOMON_X, GNOMON_H, GNOMON_Z);
  const unitY = new THREE.Vector3(0, 1, 0);
  const rayMid = new THREE.Vector3();
  const labelPoint = new THREE.Vector3();

  const cityOf = (state: ClimateState): CityClimate => {
    const key = strOf(state, 'selectedCity', '');
    if (CITIES[key]) return CITIES[key];
    const byName = CITY_KEYS.find((item) => CITIES[item].name === key);
    return byName ? CITIES[byName] : CITIES.beijing;
  };
  const compareOf = (state: ClimateState): CityClimate | null => {
    const key = strOf(state, 'compareCity', '');
    if (CITIES[key]) return CITIES[key];
    const byName = CITY_KEYS.find((item) => CITIES[item].name === key);
    return byName ? CITIES[byName] : null;
  };

  const poseFor = (state: ClimateState): { target: THREE.Vector3; az: number; el: number; dist: number } => {
    // 第 4 步看四合院和正午太阳高度；其余步骤对准气温折线与降水柱。
    if (state.view === 'sunAngle') {
      return { target: new THREE.Vector3(CX, 3.2, CZ), az: 180, el: 18, dist: 20 };
    }
    if (state.view === 'compare' || !state.view) {
      return { target: poseCompare, az: 0, el: 14, dist: 15 };
    }
    if (state.view === 'top') return { target: poseTop, az: 0, el: 78, dist: 44 };
    if (state.view === 'tilt') return { target: poseDefault, az: 34, el: 26, dist: 40 };
    return { target: poseCompare, az: 12, el: 18, dist: 16 };
  };

  const definition: World3DDefinition<ClimateState> = {
    scene,
    exposure: 1.0,
    style: { bgTop: dark ? '#1c2733' : '#dcebf2', bgBottom: dark ? '#0e141b' : '#f7f2e7' },
    cam: { fov: 30, near: 0.5, far: 900, dist: [8, 60], el: [-4, 88], az: [-180, 180], pan: 16 },
    poseKey: (state) => `${state.view}`,
    pose: (state) => poseFor(state),
    update(state, dt, elapsed) {
      const nowDark = isDark();
      if (nowDark !== themeDark) {
        themeDark = nowDark;
        hemi.intensity = nowDark ? 0.45 : 0.8;
        fill.intensity = nowDark ? 0.3 : 0.55;
        scene.environmentIntensity = nowDark ? 0.22 : 0.34;
      }
      // 月份以 2D 状态为准（2D 的 play 定时器每 2.2s 推进一次，3D 打开时仍在跑），
      // 不再用 elapsed 自推月份（否则 3D 与 2D 月份不同步）。
      const stateMonth = clamp(Math.round(numOf(state, 'month', 7)), 1, 12);
      if (stateMonth !== lastMonthSeen) {
        lastMonthSeen = stateMonth;
        lastMonthChangeAt = performance.now();
      }
      const month = clamp(lastMonthSeen - 1, 0, 11);
      // 圆形最短路径阻尼逼近
      let monthDelta = month - monthFloat;
      monthDelta = ((monthDelta + 6) % 12 + 12) % 12 - 6;
      monthFloat = (((monthFloat + monthDelta * (1 - Math.exp(-dt * 4.5))) % 12) + 12) % 12;
      currentMonthFloat = monthFloat;
      const city = cityOf(state);
      const compare = compareOf(state);
      const showSunAngle = boolOf(state, 'showSunAngle', true);
      currentMonth = month;
      currentCity = city;
      currentCompare = compare;
      showAngle = showSunAngle;

      // ── 太阳几何 ──
      const delta = declinationAt(monthFloat);
      const altitude = 90 - Math.abs(city.lat - delta);
      const altitudeRad = altitude * DEG;
      scratch.set(0, Math.sin(altitudeRad), Math.cos(altitudeRad)).normalize();
      const sunVis = 9.5;
      sunBall.position.copy(sceneOrigin).addScaledVector(scratch, sunVis);
      sunHalo.position.copy(sunBall.position);
      sun.position.copy(sceneOrigin).addScaledVector(scratch, 46);
      sun.target.position.copy(sceneOrigin);
      sun.intensity = (nowDark ? 1.9 : 2.9) * (0.75 + 0.25 * Math.sin(altitudeRad));
      hemi.intensity = (nowDark ? 0.45 : 0.8) * (0.85 + 0.15 * Math.sin(altitudeRad));

      // 日弧
      const arcAttribute = arcGeometry.attributes.position as THREE.BufferAttribute;
      const phi = city.lat * DEG;
      const deltaRad = delta * DEG;
      for (let index = 0; index < ARC_POINTS; index += 1) {
        const omega = (-100 + (index / (ARC_POINTS - 1)) * 200) * DEG;
        const east = -Math.cos(deltaRad) * Math.sin(omega);
        const north = Math.cos(phi) * Math.sin(deltaRad) - Math.sin(phi) * Math.cos(deltaRad) * Math.cos(omega);
        const up = Math.sin(phi) * Math.sin(deltaRad) + Math.cos(phi) * Math.cos(deltaRad) * Math.cos(omega);
        arcAttribute.setXYZ(index, sceneOrigin.x + east * 9.5, Math.max(0.2, up * 9.5), sceneOrigin.z - north * 9.5);
      }
      arcAttribute.needsUpdate = true;

      // 正午光路与角度弧
      rayMesh.visible = showSunAngle;
      angleArc.visible = showSunAngle;
      if (showSunAngle) {
        rayMid.copy(gnomonTop).addScaledVector(scratch, 7);
        rayMesh.position.copy(rayMid);
        rayMesh.scale.set(1, 14, 1);
        rayMesh.quaternion.setFromUnitVectors(unitY, scratch);
        const angleAttribute = angleGeometry.attributes.position as THREE.BufferAttribute;
        for (let index = 0; index < ANGLE_POINTS; index += 1) {
          const a = (index / (ANGLE_POINTS - 1)) * altitudeRad;
          angleAttribute.setXYZ(index, GNOMON_X, 0.1 + Math.sin(a) * 2.2, GNOMON_Z + Math.cos(a) * 2.2);
        }
        angleAttribute.needsUpdate = true;
      }

      // 影长标尺
      const shadowLength = GNOMON_H / Math.max(0.15, Math.tan(altitudeRad));
      shadowMarker.scale.z = Math.min(8, shadowLength);
      shadowMarker.position.z = GNOMON_Z - Math.min(8, shadowLength) / 2;

      // ── 物候 ──
      const leafiness = LEAFINESS[month];
      const leafColor = LEAF_COLORS[month];
      leafMaterial.color.lerp(scratchColor.set(leafColor), 1 - Math.exp(-dt * 3));
      for (let index = 0; index < crownBlobs.length; index += 1) {
        const blob = crownBlobs[index];
        const target = 0.35 + leafiness * 0.65;
        blob.scale.setScalar(blob.scale.x + (target - blob.scale.x) * (1 - Math.exp(-dt * 3)));
      }
      blossomMaterial.opacity += (BLOSSOM[month] - blossomMaterial.opacity) * (1 - Math.exp(-dt * 3));
      for (const flower of blossomBlobs) flower.visible = blossomMaterial.opacity > 0.02;

      const temperature = city.temp[month];
      const precipitation = city.rain[month];
      const snowAmount = temperature < 0 ? clamp(-temperature / 10, 0.35, 1) : 0;
      const rainAmount = temperature >= 0 ? clamp(precipitation / 150, 0, 1) : 0;
      const cover = clamp(snowAmount * 0.9 + (month === 11 ? 0.15 : 0), 0, 1);
      groundMaterial.color.lerp(scratchColor.set(cover > 0.05 ? '#eef3f6' : '#b9b3a6'), 1 - Math.exp(-dt * 2));
      roofMaterial.color.lerp(scratchColor.set(cover > 0.05 ? '#e8eef2' : '#5f6b73'), 1 - Math.exp(-dt * 2));
      (lawn.material as THREE.MeshStandardMaterial).color.lerp(
        scratchColor.set(cover > 0.05 ? '#eef3f6' : month >= 9 && month <= 10 ? '#b9a55a' : '#7fa35a'),
        1 - Math.exp(-dt * 2),
      );

      // 雨雪
      rainMaterial.opacity += (rainAmount * 0.8 - rainMaterial.opacity) * (1 - Math.exp(-dt * 3));
      rain.visible = rainMaterial.opacity > 0.02;
      if (rain.visible) {
        for (let index = 0; index < DROP_COUNT; index += 1) {
          const x = dropSeeds[index * 4] + 2;
          const z = dropSeeds[index * 4 + 1];
          const fall = (dropSeeds[index * 4 + 2] + elapsed * dropSeeds[index * 4 + 3] * 1.2) % 1;
          const y = 11 - fall * 11;
          const offset = index * 6;
          rainPositions[offset] = x;
          rainPositions[offset + 1] = y;
          rainPositions[offset + 2] = z;
          rainPositions[offset + 3] = x + 0.06;
          rainPositions[offset + 4] = y + 0.5;
          rainPositions[offset + 5] = z;
        }
        (rainGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
      snowMaterial.opacity += (snowAmount * 0.95 - snowMaterial.opacity) * (1 - Math.exp(-dt * 3));
      snow.visible = snowMaterial.opacity > 0.02;
      if (snow.visible) {
        for (let index = 0; index < DROP_COUNT; index += 1) {
          const fall = (dropSeeds[index * 4 + 2] + elapsed * dropSeeds[index * 4 + 3] * 0.2) % 1;
          snowPositions[index * 3] = dropSeeds[index * 4] + 2 + Math.sin(elapsed + index) * 0.3;
          snowPositions[index * 3 + 1] = 11 - fall * 11;
          snowPositions[index * 3 + 2] = dropSeeds[index * 4 + 1] + Math.cos(elapsed * 0.8 + index) * 0.3;
        }
        (snowGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }

      // ── 气候柱 ──
      const key = `${city.name}|${compare?.name ?? ''}`;
      if (key !== lastKey) {
        lastKey = key;
        paintPanel(city, compare);
      }
      const lineAttribute = lineGeometry.attributes.position as THREE.BufferAttribute;
      const compareAttribute = compareLineGeometry.attributes.position as THREE.BufferAttribute;
      for (let index = 0; index < 12; index += 1) {
        const x = CHART_X0 + index * CHART_DX;
        const active = index === month;
        const bar = bars[index];
        const targetHeight = Math.max(0.06, rainY(city.rain[index]) - 0.6);
        bar.scale.y += (targetHeight - bar.scale.y) * (1 - Math.exp(-dt * 6));
        const material = bar.material as THREE.MeshStandardMaterial;
        material.color.set(active ? '#1f5bb8' : '#2b67a3');
        material.emissive.set(active ? '#1f5bb8' : '#000000');
        material.emissiveIntensity = active ? 0.35 : 0;
        dots[index].position.set(x, tempY(city.temp[index]), 0.35);
        dots[index].scale.setScalar(active ? 1.5 : 1);
        lineAttribute.setXYZ(index, x, tempY(city.temp[index]), 0.35);
        const compareBar = compareBars[index];
        const compareDot = compareDots[index];
        compareBar.visible = Boolean(compare);
        compareDot.visible = Boolean(compare);
        if (compare) {
          compareBar.scale.y = Math.max(0.06, rainY(compare.rain[index]) - 0.6);
          compareDot.position.set(x, tempY(compare.temp[index]), 1.35);
          compareAttribute.setXYZ(index, x, tempY(compare.temp[index]), 1.35);
        }
      }
      lineAttribute.needsUpdate = true;
      compareAttribute.needsUpdate = true;
      compareLine.visible = Boolean(compare);
      monthMarker.position.x = CHART_X0 + month * CHART_DX;
    },
    labels(helper: World3DLabelHelper, state: ClimateState, alpha: number) {
      const tag = (id: string, text: string, point: THREE.Vector3, key: string, size = 0.84): void => {
        const projected = helper.scr(point);
        if (!projected) return;
        helper.tag(id, text, projected.x, projected.y, { key, op: alpha, size });
      };
      const month = currentMonth;
      const city = currentCity;
      const delta = declinationAt(currentMonthFloat);
      const altitude = 90 - Math.abs(city.lat - delta);
      const shadowLength = GNOMON_H / Math.max(0.15, Math.tan(altitude * DEG));
      tag('sun', `正午太阳高度 ${altitude.toFixed(1)}°`, labelPoint.set(sunBall.position.x, sunBall.position.y + 1.6, sunBall.position.z), '#c9771a', 0.9);
      tag('shadow', `影长 ≈ ${shadowLength.toFixed(2)}（杆高 ${GNOMON_H}）`, labelPoint.set(GNOMON_X, 0.5, GNOMON_Z - shadowLength * 0.5), '#b23a38', 0.8);
      tag('tree', `柿子树 · ${PHENOLOGY[month]}`, labelPoint.set(tree.position.x, 3.6, tree.position.z), '#3d7a4f', 0.86);
      tag('yard', `${city.name} · ${MONTH_NAMES[month]}　气温 ${city.temp[month].toFixed(1)}°C　降水 ${city.rain[month]} 毫米`, labelPoint.set(CX, 4.6, CZ - 3.9), '#2f261e', 0.9);
      if (showAngle) tag('angle', `${altitude.toFixed(0)}°`, labelPoint.set(GNOMON_X, 1.4, GNOMON_Z + 2.4), '#b23a38', 0.8);
      const hottest = city.temp.indexOf(Math.max(...city.temp));
      const coldest = city.temp.indexOf(Math.min(...city.temp));
      const wettest = city.rain.indexOf(Math.max(...city.rain));
      tag('hot', `最热月 ${hottest + 1} 月`, labelPoint.set(CHART_X0 + hottest * CHART_DX, tempY(city.temp[hottest]) + 0.5, CHART_Z + 0.35), '#b23a38', 0.78);
      tag('cold', `最冷月 ${coldest + 1} 月`, labelPoint.set(CHART_X0 + coldest * CHART_DX, tempY(city.temp[coldest]) - 0.5, CHART_Z + 0.35), '#2b67a3', 0.78);
      tag('wet', `最多雨月 ${wettest + 1} 月`, labelPoint.set(CHART_X0 + wettest * CHART_DX, rainY(city.rain[wettest]) + 0.4, CHART_Z), '#1f5bb8', 0.78);
      if (currentCompare) {
        tag('compare', `对比：${currentCompare.name}`, labelPoint.set(CHART_X0 + CHART_DX * 5.5, 5.9, CHART_Z + 1.0), '#c9771a', 0.82);
      }
    },
    pick(raycaster: THREE.Raycaster, state: ClimateState, engine: LabEngine3DBridge<ClimateState>) {
      const hits = raycaster.intersectObjects([...bars, ...dots, tree, sunBall], true);
      const hit = hits.find((item) => Boolean(item.object.userData?.part));
      if (!hit) return;
      const part = hit.object.userData.part as string;
      if (part === 'month') {
        engine.patchState?.({ month: (hit.object.userData.month as number) + 1 });
        return;
      }
      if (part === 'tree') {
        engine.patchState?.({ month: ((currentMonth + 1) % 12) + 1 });
        return;
      }
      engine.patchState?.({ showSunAngle: !showAngle });
    },
    hover(raycaster: THREE.Raycaster) {
      return raycaster.intersectObjects([...bars, ...dots, tree, sunBall], true).some((item) => Boolean(item.object.userData?.part));
    },
    dispose() {
      panelTexture.dispose();
      rainGeometry.dispose();
      snowGeometry.dispose();
      arcGeometry.dispose();
      angleGeometry.dispose();
      lineGeometry.dispose();
      compareLineGeometry.dispose();
      skyGeometry.dispose();
    },
  };

  return definition;
}

export default createWorldSceneModule<ClimateState>((host) => buildWorld(host));
