/**
 * `/tshirt` 发展与合作（Pattern B 宿主 · 3D 全球供应链与臭氧洞地球仪）。
 *
 * - HDI 分色陆地（极高 / 高 / 中 / 低 四档，示意）+ 自然地表切换（`showHdi`）；
 * - T 恤 7 个供应链节点：棉田 → 纺纱 → 织布 → 印染 → 缝制 → 港口 → 衣柜，发光 3D 弧线随 `supplyStep` 逐段点亮，
 *   沿线有动态货轮 / 中欧班列 / 货机微缩图标（`transportMode` 可整体切换运输方式）；
 * - 1979—2025 南极上空半透明紫色臭氧洞动态呼吸层（`ozoneYear` 控制面积）；
 * - 步骤 2 叠加「南北对话 / 南南合作」示例弧线；`play` 自动播放供应链旅程或臭氧洞演变；明暗主题实时调整星空与光照。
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
import { canvas2d, clamp, rng } from '@/components/three/room3d';
import { DEG, createEarthTexture, lonLatToVec3, vec3ToLonLat, wrapLon } from '@/components/three/globeUtils';
import { hash2 } from '@/components/three/terrainUtils';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);

export interface TshirtState extends BaseLab3DState {
  /** 供应链进度 0—7（7 = 全部点亮） */
  supplyStep?: number;
  /** 运输方式：ship 货轮 / rail 中欧班列 / air 货机；缺省按各段默认 */
  transportMode?: string;
  /** 臭氧洞年份 1979—2025 */
  ozoneYear?: number;
  showHdi?: boolean;
}

const isDark = (): boolean => document.documentElement.dataset.theme === 'dark';
const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
const str = <T extends string>(value: unknown, fallback: T): T => (typeof value === 'string' ? (value as T) : fallback);
const shortest = (angle: number): number => {
  let x = (angle + Math.PI) % (Math.PI * 2);
  if (x < 0) x += Math.PI * 2;
  return x - Math.PI;
};

// ───────────────────────── 供应链节点 ─────────────────────────
interface Node {
  key: string;
  zh: string;
  place: string;
  lat: number;
  lon: number;
  note: string;
}

export const NODES: readonly Node[] = [
  { key: 'cotton', zh: '棉田', place: '中国新疆', lat: 41.2, lon: 80.3, note: '种出棉花' },
  { key: 'spin', zh: '纺纱', place: '中国河南', lat: 34.7, lon: 113.6, note: '棉纤维纺成纱线' },
  { key: 'weave', zh: '织布', place: '土耳其', lat: 41.0, lon: 29.0, note: '纱线织成坯布' },
  { key: 'dye', zh: '印染', place: '意大利', lat: 45.8, lon: 9.1, note: '染上颜色与图案' },
  { key: 'sew', zh: '缝制', place: '越南', lat: 10.8, lon: 106.7, note: '裁剪缝成 T 恤' },
  { key: 'port', zh: '港口', place: '中国深圳', lat: 22.6, lon: 114.3, note: '装进集装箱' },
  { key: 'closet', zh: '衣柜', place: '美国纽约', lat: 40.7, lon: -74.0, note: '走进你的衣柜' },
];

type Mode = 'ship' | 'rail' | 'air';
const LEG_MODES: readonly Mode[] = ['rail', 'rail', 'rail', 'ship', 'ship', 'ship'];
const MODE_ZH: Record<Mode, string> = { ship: '货轮', rail: '中欧班列', air: '货机' };

// ───────────────────────── 臭氧洞面积（万 km²，示意） ─────────────────────────
const OZONE_TABLE: ReadonlyArray<readonly [year: number, area: number]> = [
  [1979, 100],
  [1985, 1800],
  [1990, 2100],
  [2000, 2800],
  [2006, 2950],
  [2015, 2600],
  [2022, 2480],
  [2025, 2300],
];
const ozoneArea = (year: number): number => {
  const y = clamp(year, 1979, 2025);
  for (let i = 1; i < OZONE_TABLE.length; i += 1) {
    const [y0, a0] = OZONE_TABLE[i - 1];
    const [y1, a1] = OZONE_TABLE[i];
    if (y <= y1) return a0 + ((a1 - a0) * (y - y0)) / (y1 - y0);
  }
  return OZONE_TABLE[OZONE_TABLE.length - 1][1];
};

// ───────────────────────── HDI 分色（示意） ─────────────────────────
const HDI_TIERS: ReadonlyArray<{ zh: string; color: readonly [number, number, number]; hex: string }> = [
  { zh: '极高', color: [31, 111, 184], hex: '#1f6fb8' },
  { zh: '高', color: [88, 166, 201], hex: '#58a6c9' },
  { zh: '中', color: [240, 195, 106], hex: '#f0c36a' },
  { zh: '低', color: [217, 99, 58], hex: '#d9633a' },
];

const inBox = (lat: number, lon: number, lat0: number, lat1: number, lon0: number, lon1: number): boolean =>
  lat >= Math.min(lat0, lat1) && lat <= Math.max(lat0, lat1) && lon >= Math.min(lon0, lon1) && lon <= Math.max(lon0, lon1);

/** 人类发展指数分档（按主要地区框选，示意） */
const hdiTierAt = (lat: number, lon: number): number => {
  const jitter = (hash2(Math.round(lon * 2), Math.round(lat * 2)) - 0.5) * 2.4;
  const la = lat + jitter;
  const lo = lon + jitter;
  const low: ReadonlyArray<readonly [number, number, number, number]> = [
    [-35, 12, -18, 42], // 撒哈拉以南非洲
    [24, 38, 60, 72], // 巴基斯坦、阿富汗
  ];
  for (const [a, b, c2, d] of low) if (inBox(la, lo, a, b, c2, d)) return 3;
  const veryHigh: ReadonlyArray<readonly [number, number, number, number]> = [
    [35, 72, -12, 40], // 欧洲
    [25, 72, -170, -50], // 北美
    [-45, -12, 110, 180], // 澳新
    [30, 46, 126, 146], // 日本、韩国
    [1, 8, 100, 106], // 新加坡
    [28, 36, 34, 36], // 以色列
    [22, 26, 54, 57], // 阿联酋
  ];
  for (const [a, b, c2, d] of veryHigh) if (inBox(la, lo, a, b, c2, d)) return 0;
  const high: ReadonlyArray<readonly [number, number, number, number]> = [
    [18, 55, 95, 126], // 中国东部
    [-10, 18, 95, 126],
    [-55, 12, -82, -34], // 南美南部
    [12, 42, -18, 42], // 北非
    [40, 72, 40, 95], // 中亚、俄罗斯
    [-35, -10, 115, 152], // 澳大利亚
    [12, 40, 35, 60], // 西亚
    [-35, -15, 15, 35], // 南非
    [5, 25, 100, 122], // 东南亚
  ];
  for (const [a, b, c2, d] of high) if (inBox(la, lo, a, b, c2, d)) return 1;
  return Math.abs(lat) > 45 ? 1 : 2;
};

// ───────────────────────── 运输工具微缩模型 ─────────────────────────
const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });

function buildShip(): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.014, 0.075), std('#b23a38'));
  hull.position.y = 0.007;
  g.add(hull);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, 0.05), std('#f1e7d4'));
  deck.position.set(0, 0.02, -0.006);
  g.add(deck);
  for (const [x, z, color] of [[-0.006, -0.014, '#2b67a3'], [0.006, -0.014, '#c9771a'], [0, 0.006, '#3d7a4f']] as const) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.014), std(color));
    box.position.set(x, 0.03, z);
    g.add(box);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.016, 0.012), std('#fdfaf2'));
  bridge.position.set(0, 0.034, 0.03);
  g.add(bridge);
  return g;
}

function buildTrain(): THREE.Group {
  const g = new THREE.Group();
  const loco = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.018, 0.03), std('#2b67a3'));
  loco.position.set(0, 0.012, 0.03);
  g.add(loco);
  for (const [z, color] of [[0.004, '#c8452e'], [-0.02, '#3d7a4f'], [-0.044, '#c9771a']] as const) {
    const car = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.022), std(color));
    car.position.set(0, 0.011, z);
    g.add(car);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.003, 0.1), std('#3d4a52'));
  rail.position.set(0, 0.002, 0);
  g.add(rail);
  return g;
}

function buildPlane(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, 0.075, 10), std('#fdfaf2'));
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.014;
  g.add(body);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.003, 0.016), std('#d4e1f2'));
  wing.position.set(0, 0.014, 0.004);
  g.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.003, 0.01), std('#d4e1f2'));
  tail.position.set(0, 0.02, -0.032);
  g.add(tail);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.016, 0.012), std('#b23a38'));
  fin.position.set(0, 0.022, -0.032);
  g.add(fin);
  return g;
}

// ───────────────────────── 相机机位 ─────────────────────────
const POSES: Record<string, { az: number; el: number; dist: number }> = {
  overview: { az: 0, el: 20, dist: 6.4 },
  tilt: { az: 30, el: 32, dist: 6.6 },
  top: { az: 0, el: 74, dist: 7 },
  supply: { az: 0, el: 24, dist: 4.8 },
  southPole: { az: 0, el: -68, dist: 6.4 },
  europeAsia: { az: 0, el: 26, dist: 5.4 },
};

const SEGMENTS = 48;
const RADIAL = 5;

interface Arc {
  from: number;
  to: number;
  curve: THREE.CatmullRomCurve3;
  mesh: THREE.Mesh;
  lift: number;
}

interface CoopArc {
  key: 'northSouth' | 'southSouth';
  zh: string;
  curve: THREE.CatmullRomCurve3;
  mesh: THREE.Mesh;
  color: string;
}

/** 当前挂载的引擎桥（由外层 mountScene 捕获，destroy 时清空），用于 3D → 2D 回写 */
let engineRef: LabEngine3DBridge<TshirtState> | null = null;

const factory = (host: WorldHostContext): World3DDefinition<TshirtState> => {
  const { renderer } = host;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.25;

  // 灯光
  const hemi = new THREE.HemisphereLight('#eaf2fb', '#2a2622', 0.6);
  const key = new THREE.DirectionalLight('#fff4e2', 2.7);
  key.position.set(-4, 5, 6);
  const fill = new THREE.DirectionalLight('#bcd4f2', 0.45);
  fill.position.set(6, 2, 4);
  const rim = new THREE.DirectionalLight('#8fb8ff', 1.1);
  rim.position.set(2, 3, -6);
  scene.add(hemi, key, fill, rim);

  // 星空
  const rand = rng(77123);
  const starPositions = new Float32Array(1400 * 3);
  const starColors = new Float32Array(1400 * 3);
  for (let i = 0; i < 1400; i += 1) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - u * u));
    starPositions[i * 3] = r * Math.cos(theta) * 42;
    starPositions[i * 3 + 1] = u * 42;
    starPositions[i * 3 + 2] = r * Math.sin(theta) * 42;
    const tint = rand();
    starColors[i * 3] = 0.85 + tint * 0.15;
    starColors[i * 3 + 1] = 0.86 + tint * 0.1;
    starColors[i * 3 + 2] = 0.9 + (1 - tint) * 0.1;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeometry.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMaterial = new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false });
  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);

  // ── 地球 ──
  const size = host.coarse ? 1024 : 2048;
  const earthRaw = createEarthTexture(renderer, { width: size, height: size / 2 });
  const earthCtx = earthRaw.canvas.getContext('2d') as CanvasRenderingContext2D;
  const pixels = earthCtx.getImageData(0, 0, size, size / 2).data;
  const mask = new Uint8Array(size * (size / 2));
  for (let i = 0; i < mask.length; i += 1) mask[i] = pixels[i * 4 + 2] > pixels[i * 4] + 40 ? 0 : 1;
  // HDI 分色底图
  const hdiW = 1024;
  const hdiH = 512;
  const [hdiCanvas, hdiCtx] = canvas2d(hdiW, hdiH);
  hdiCtx.drawImage(earthRaw.canvas, 0, 0, hdiW, hdiH);
  const hdiImage = hdiCtx.getImageData(0, 0, hdiW, hdiH);
  const hdiData = hdiImage.data;
  for (let y = 0; y < hdiH; y += 1) {
    const lat = 90 - ((y + 0.5) / hdiH) * 180;
    const ey = Math.min(size / 2 - 1, Math.max(0, Math.floor(((90 - lat) / 180) * (size / 2))));
    for (let x = 0; x < hdiW; x += 1) {
      const lon = ((x + 0.5) / hdiW) * 360 - 180;
      const ex = Math.min(size - 1, Math.max(0, Math.floor(((lon + 180) / 360) * size)));
      const index = (y * hdiW + x) * 4;
      if (!mask[ey * size + ex]) {
        hdiData[index] *= 0.55;
        hdiData[index + 1] *= 0.62;
        hdiData[index + 2] *= 0.72;
        continue;
      }
      const tier = HDI_TIERS[hdiTierAt(lat, lon)];
      const lum = (hdiData[index] * 0.3 + hdiData[index + 1] * 0.55 + hdiData[index + 2] * 0.15) / 255;
      const k = 0.6 + lum * 0.62;
      hdiData[index] = Math.min(255, tier.color[0] * k);
      hdiData[index + 1] = Math.min(255, tier.color[1] * k);
      hdiData[index + 2] = Math.min(255, tier.color[2] * k);
    }
  }
  hdiCtx.putImageData(hdiImage, 0, 0);
  const hdiTexture = new THREE.CanvasTexture(hdiCanvas);
  hdiTexture.colorSpace = THREE.SRGBColorSpace;
  hdiTexture.wrapS = THREE.RepeatWrapping;
  hdiTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const globeG = new THREE.Group();
  scene.add(globeG);
  const earthMaterial = new THREE.MeshStandardMaterial({ map: hdiTexture, roughness: 0.85, metalness: 0.02 });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 72), earthMaterial);
  globeG.add(earth);
  const atmosMaterial = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#8fc4ff') }, uPower: { value: 2.4 }, uOpacity: { value: 0.6 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uPower; uniform float uOpacity; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), uPower); gl_FragColor = vec4(uColor, f * uOpacity); }',
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });
  const atmos = new THREE.Mesh(new THREE.SphereGeometry(1.07, 48, 32), atmosMaterial);
  scene.add(atmos);

  // ── 供应链弧线 ──
  const arcCurve = (a: { lat: number; lon: number }, b: { lat: number; lon: number }, lift: number): THREE.CatmullRomCurve3 => {
    const va = lonLatToVec3(a.lon, a.lat, new V3(), 1);
    const vb = lonLatToVec3(b.lon, b.lat, new V3(), 1);
    const angle = Math.max(1e-3, va.angleTo(vb));
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= SEGMENTS; i += 1) {
      const t = i / SEGMENTS;
      const p = new V3()
        .copy(va)
        .multiplyScalar(Math.sin((1 - t) * angle) / Math.sin(angle))
        .addScaledVector(vb, Math.sin(t * angle) / Math.sin(angle));
      p.multiplyScalar(1.012 + lift * Math.sin(Math.PI * t));
      points.push(p);
    }
    return new THREE.CatmullRomCurve3(points);
  };

  const arcs: Arc[] = [];
  for (let i = 0; i < NODES.length - 1; i += 1) {
    const lift = 0.08 + 0.3 * (Math.acos(clamp(lonLatToVec3(NODES[i].lon, NODES[i].lat).dot(lonLatToVec3(NODES[i + 1].lon, NODES[i + 1].lat)), -1, 1)) / Math.PI);
    const curve = arcCurve(NODES[i], NODES[i + 1], lift);
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, SEGMENTS, 0.006, RADIAL, false),
      new THREE.MeshBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
    );
    globeG.add(mesh);
    arcs.push({ from: i, to: i + 1, curve, mesh, lift });
  }

  // 节点标记
  const nodeMarkers: THREE.Mesh[] = [];
  const markerMaterial = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: '#fff3c4', toneMapped: false });
  NODES.forEach((node, index) => {
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), markerMaterial());
    marker.position.copy(lonLatToVec3(node.lon, node.lat, new V3(), 1.012));
    marker.userData.nodeIndex = index;
    globeG.add(marker);
    nodeMarkers.push(marker);
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.04, 0.004, 6, 28),
      new THREE.MeshBasicMaterial({ color: '#c8452e', toneMapped: false }),
    );
    halo.position.copy(marker.position);
    halo.quaternion.setFromUnitVectors(new V3(0, 0, 1), marker.position.clone().normalize());
    halo.userData.nodeIndex = index;
    globeG.add(halo);
    nodeMarkers.push(halo);
  });

  // 运输工具（每段 3 种，按模式显示）
  const icons: Array<Record<Mode, THREE.Group>> = arcs.map(() => ({ ship: buildShip(), rail: buildTrain(), air: buildPlane() }));
  for (const set of icons) {
    for (const model of Object.values(set)) {
      model.visible = false;
      model.scale.setScalar(1.25);
      globeG.add(model);
    }
  }

  // ── 南北对话 / 南南合作示例弧线 ──
  const coopArcs: CoopArc[] = [];
  const coop = (key: CoopArc['key'], zh: string, color: string, a: [number, number], b: [number, number]): void => {
    const curve = arcCurve({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }, 0.2);
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, SEGMENTS, 0.0055, RADIAL, false),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
    globeG.add(mesh);
    coopArcs.push({ key, zh, curve, mesh, color });
  };
  coop('northSouth', '南北对话', '#2b67a3', [50, 5], [35, 116]);
  coop('northSouth', '南北对话', '#2b67a3', [39, -77], [35, 116]);
  coop('southSouth', '南南合作', '#c8452e', [35, 116], [6, 3]);
  coop('southSouth', '南南合作', '#c8452e', [35, 116], [-6, 39]);
  coop('southSouth', '南南合作', '#c8452e', [35, 116], [14, 105]);

  // ── 臭氧洞 ──
  const ozoneUniforms = {
    uRadius: { value: 0.4 },
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uColor: { value: new THREE.Color('#8a4fd0') },
  };
  const ozoneMaterial = new THREE.ShaderMaterial({
    uniforms: ozoneUniforms,
    vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uRadius; uniform float uTime; uniform float uOpacity; uniform vec3 uColor; varying vec3 vPos;
      void main(){
        float ang = acos(clamp(-normalize(vPos).y, -1.0, 1.0));
        float body = 1.0 - smoothstep(uRadius * 0.55, uRadius, ang);
        float breathe = 0.86 + 0.14 * sin(uTime * 1.3 + ang * 7.0);
        gl_FragColor = vec4(uColor, body * uOpacity * breathe);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ozone = new THREE.Mesh(new THREE.SphereGeometry(1.025, 48, 24, 0, Math.PI * 2, Math.PI - 0.8, 0.8), ozoneMaterial);
  ozone.renderOrder = 4;
  globeG.add(ozone);

  // ── 主题 ──
  let themeDark: boolean | null = null;
  let frameTick = 0;
  const applyTheme = (dark: boolean): void => {
    themeDark = dark;
    hemi.intensity = dark ? 0.42 : 0.6;
    key.intensity = dark ? 2.5 : 2.7;
    fill.intensity = dark ? 0.3 : 0.45;
    rim.intensity = dark ? 1.5 : 1.1;
    starMaterial.opacity = dark ? 0.9 : 0;
    stars.visible = dark;
    renderer.toneMappingExposure = dark ? 1 : 0.98;
    const bg = document.querySelector<HTMLElement>('.th-bg');
    if (bg) {
      bg.style.background = dark
        ? 'linear-gradient(180deg, #05070d 0%, #101826 100%)'
        : 'linear-gradient(180deg, #dfe7ea 0%, #f6f1e6 100%)';
    }
  };

  // ── 运行时 ──
  const camPos = new V3(0, 2, 6);
  const camDir = new V3(0, 0.2, 1);
  const tmp = new V3();
  const tmp2 = new V3();
  const tangent = new V3();
  let theta = 0;
  let spinGoal = 0;
  let playStep = 7;
  let playOzone = 2022;
  let pushedSupplyStage = -1;
  let pushedOzoneYear = -1;
  let hoverNode = -1;

  const hitGlobe = (raycaster: THREE.Raycaster): { lon: number; lat: number } | null => {
    const hit = raycaster.intersectObject(earth, false)[0];
    if (!hit) return null;
    const local = earth.worldToLocal(hit.point.clone());
    const [lon, lat] = vec3ToLonLat(local);
    return { lon: wrapLon(lon), lat };
  };

  const nodeAt = (object: THREE.Object3D | null): number => {
    let node: THREE.Object3D | null = object;
    while (node) {
      if (typeof node.userData?.nodeIndex === 'number') return node.userData.nodeIndex as number;
      node = node.parent;
    }
    return -1;
  };

  const nearestNode = (lat: number, lon: number): number => {
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    NODES.forEach((node, index) => {
      let dLon = Math.abs(lon - node.lon);
      if (dLon > 180) dLon = 360 - dLon;
      const distance = Math.hypot(lat - node.lat, dLon * Math.cos(lat * DEG));
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });
    return best;
  };

  const focusOf = (state: TshirtState, supplyStep: number): { lon: number; lat: number } => {
    if (state.view === 'southPole' || (state.step === 2 && state.view !== 'supply')) return { lon: 0, lat: -72 };
    if (state.view === 'europeAsia') return { lon: 60, lat: 38 };
    // 步骤 1「一件 T 恤的旅行」跟随当前供应链节点（以前被写死的 {40,20} 拦住，节点机位永远不跟随）
    const step = clamp(supplyStep, 0, 7);
    if (step >= 1 && step <= NODES.length) {
      const node = NODES[step - 1];
      return { lon: node.lon, lat: node.lat };
    }
    if (state.step === 1) return { lon: 40, lat: 20 };
    return { lon: 80, lat: 28 };
  };

  const definition: World3DDefinition<TshirtState> = {
    scene,
    exposure: 1,
    style: { bgTop: '#dfe7ea', bgBottom: '#f6f1e6' },
    cam: { fov: 30, near: 0.5, far: 120, dist: [3, 13], el: [-85, 85], az: [-180, 180], pan: 0.6 },

    clampCam(camPosNow, target) {
      camPos.copy(camPosNow);
      camDir.copy(camPosNow).sub(target).normalize();
    },

    poseKey(state) {
      // 不含 supplyStep：播放时它每帧连续变化，纳入会把相机反复拽回预设机位
      return `${state.view}|${state.step}`;
    },

    pose(state, viewKey) {
      const base = POSES[viewKey] ?? POSES.overview;
      // 步骤 3 看臭氧洞：把相机压到南半球上空
      const el = state.step === 2 && viewKey !== 'supply' ? Math.min(base.el, -48) : base.el;
      return { target: new V3(0, 0, 0), az: base.az, el, dist: base.dist };
    },

    update(state, dt, elapsed) {
      const dark = isDark();
      frameTick += 1;
      if (dark !== themeDark || frameTick % 30 === 0) applyTheme(dark);

      // 供应链进度：与 2D 步骤 1「一件 T 恤的旅行」对齐（以前写在 step===0，永远不自动推进），
      // 并把整数阶段回写 2D（supplyStep），让 2D 的节点高亮 / 计数同步。
      const playingSupply = Boolean(state.play) && state.step === 1;
      if (playingSupply) {
        playStep += dt * 0.45;
        if (playStep >= 7.999) playStep = 0;
        const stage = Math.floor(playStep);
        if (stage !== pushedSupplyStage) {
          pushedSupplyStage = stage;
          engineRef?.patchState?.({ supplyStep: stage });
        }
      } else {
        playStep = clamp(num(state.supplyStep, 7), 0, 7);
        pushedSupplyStage = -1;
      }
      const supplyStep = playStep;

      // 臭氧洞年份（步骤 2），同样回写 2D 让滑块 / 读数跟随
      if (state.play && state.step === 2) {
        playOzone += dt * 3.2;
        if (playOzone > 2025) playOzone = 1979;
        const year = Math.round(playOzone);
        if (year !== pushedOzoneYear) {
          pushedOzoneYear = year;
          engineRef?.patchState?.({ ozoneYear: year });
        }
      } else {
        playOzone = num(state.ozoneYear, 2022);
        pushedOzoneYear = -1;
      }
      const ozoneYear = clamp(playOzone, 1979, 2025);

      // 底图
      const showHdi = bool(state.showHdi, state.step >= 1);
      const targetMap = showHdi ? hdiTexture : earthRaw.texture;
      if (earthMaterial.map !== targetMap) {
        earthMaterial.map = targetMap;
        earthMaterial.needsUpdate = true;
      }

      // 地球朝向
      const focus = focusOf(state, supplyStep);
      if (state.spin) spinGoal += dt * 0.22;
      else spinGoal = -focus.lon * DEG - Math.atan2(camDir.z, camDir.x);
      theta += shortest(spinGoal - theta) * (1 - Math.exp(-dt * 4));
      globeG.rotation.y = theta;

      // 弧线与运输工具
      const mode = str<Mode | ''>(state.transportMode, '');
      arcs.forEach((arc, index) => {
        const grow = clamp(supplyStep - 1 - index, 0, 1);
        arc.mesh.geometry.setDrawRange(0, Math.floor(grow * SEGMENTS) * RADIAL * 6);
        const material = arc.mesh.material as THREE.MeshBasicMaterial;
        const active = grow > 0 && grow < 1;
        material.opacity = grow <= 0 ? 0 : active ? 1 : 0.8;
        material.color.set(active ? '#fff3c4' : '#ffd76a');
        const legMode: Mode = mode || LEG_MODES[index];
        const set = icons[index];
        for (const [key, model] of Object.entries(set) as Array<[Mode, THREE.Group]>) {
          model.visible = key === legMode && grow > 0.02;
          if (!model.visible) continue;
          const t = clamp(((elapsed * 0.3 + index * 0.21) % 1) * Math.max(0.05, grow), 0, 1);
          const p = arc.curve.getPoint(t);
          model.position.copy(p);
          arc.curve.getTangent(t, tangent);
          model.up.copy(p).normalize();
          model.lookAt(tmp.copy(p).add(tangent));
        }
      });

      // 节点高亮
      nodeMarkers.forEach((marker) => {
        const index = marker.userData.nodeIndex as number;
        const reached = index < supplyStep;
        const current = Math.abs(supplyStep - 1 - index) < 0.6;
        const material = marker.material as THREE.MeshBasicMaterial;
        if (marker.geometry.type === 'TorusGeometry') {
          material.color.set(current ? '#ffd76a' : reached ? '#c8452e' : '#7a6a5a');
          marker.scale.setScalar(current ? 1.25 + Math.sin(elapsed * 4) * 0.12 : 1);
        } else {
          material.color.set(reached ? '#fff3c4' : '#9a8f86');
          marker.scale.setScalar(current ? 1.5 : 1);
        }
      });

      // 合作弧线（步骤 2）
      for (const arc of coopArcs) {
        const material = arc.mesh.material as THREE.MeshBasicMaterial;
        const target = state.step === 1 ? 0.85 : 0;
        material.opacity += (target - material.opacity) * (1 - Math.exp(-dt * 5));
        arc.mesh.visible = material.opacity > 0.02;
      }

      // 臭氧洞
      const showOzone = state.step === 2 || typeof state.ozoneYear === 'number';
      const area = ozoneArea(ozoneYear);
      ozoneUniforms.uRadius.value = 0.1 + 0.52 * Math.sqrt(area / 2950);
      ozoneUniforms.uTime.value = elapsed;
      ozoneUniforms.uOpacity.value += ((showOzone ? 0.55 : 0) - ozoneUniforms.uOpacity.value) * (1 - Math.exp(-dt * 4));
      ozone.visible = ozoneUniforms.uOpacity.value > 0.01;
      atmosMaterial.uniforms.uOpacity.value = dark ? 0.45 : 0.14;
    },

    labels(helper: World3DLabelHelper, state: TshirtState, alpha: number) {
      const supplyStep = playStep;
      // 节点标注
      NODES.forEach((node, index) => {
        const reached = index < supplyStep;
        if (!reached && state.step !== 0) return;
        lonLatToVec3(node.lon, node.lat, tmp, 1.05);
        const world = globeG.localToWorld(tmp.clone());
        const facing = tmp2.copy(world).normalize().dot(camDir);
        if (facing < 0.08) return;
        const p = helper.scr(world);
        if (!p) return;
        helper.tag(`node-${node.key}`, `${index + 1} ${node.zh} · ${node.place}`, p.x, p.y, {
          dot: reached ? '#ffd76a' : '#9a8f86',
          size: index === Math.round(supplyStep) - 1 ? 0.95 : 0.8,
          op: alpha * clamp((facing - 0.08) / 0.2, 0, 1) * (reached ? 1 : 0.6),
        });
      });
      // 运输方式读数
      const legIndex = clamp(Math.floor(supplyStep) - 1, 0, arcs.length - 1);
      const legMode: Mode = str<Mode | ''>(state.transportMode, '') || LEG_MODES[legIndex];
      const head = helper.scr(tmp.set(0, 1.28, 0));
      if (head) {
        helper.tag('mode', `第 ${legIndex + 1} 段运输：${MODE_ZH[legMode]}（点击地球可切换节点）`, head.x, head.y, {
          key: '#c8452e',
          size: 0.88,
          op: alpha,
        });
      }
      // HDI 图例
      if (bool(state.showHdi, state.step >= 1)) {
        HDI_TIERS.forEach((tier, index) => {
          helper.tag(`hdi-${index}`, `人类发展指数 ${tier.zh}`, helper.VW * 0.5 - 210 + index * 140, helper.VH - 96, {
            dot: tier.hex,
            size: 0.78,
            op: alpha,
          });
        });
      }
      // 合作弧线标注
      if (state.step === 1) {
        coopArcs.forEach((arc, index) => {
          const mid = arc.curve.getPoint(0.5);
          const world = globeG.localToWorld(mid.clone());
          const facing = tmp2.copy(world).normalize().dot(camDir);
          if (facing < 0.1) return;
          const p = helper.scr(world);
          if (p) helper.hand(`coop-${index}`, arc.zh, p.x, p.y, { color: arc.color, size: 0.86, op: alpha });
        });
      }
      // 臭氧洞读数
      if (ozone.visible) {
        const pole = helper.scr(globeG.localToWorld(tmp.set(0, -1.05, 0).clone()));
        if (pole) {
          helper.tag('ozone', `臭氧洞 · ${Math.round(playOzone)} 年 · 面积约 ${Math.round(ozoneArea(clamp(playOzone, 1979, 2025)))} 万 km²（示意）`, pole.x, pole.y, {
            key: '#8a4fd0',
            size: 0.88,
            op: alpha,
          });
        }
      }
    },

    hover(raycaster) {
      const hitMarker = raycaster.intersectObjects(nodeMarkers, false)[0];
      if (hitMarker) {
        hoverNode = nodeAt(hitMarker.object);
        return true;
      }
      hoverNode = -1;
      return hitGlobe(raycaster) !== null;
    },

    pick(raycaster, state, engine) {
      const hitMarker = raycaster.intersectObjects(nodeMarkers, false)[0];
      if (hitMarker) {
        const index = nodeAt(hitMarker.object);
        if (index >= 0) engine.patchState?.({ supplyStep: index + 1 });
        return;
      }
      const hit = hitGlobe(raycaster);
      if (!hit) return;
      const index = nearestNode(hit.lat, hit.lon);
      engine.patchState?.({ supplyStep: index + 1 });
      void state;
    },

    dispose() {
      hdiTexture.dispose();
      starGeometry.dispose();
      starMaterial.dispose();
    },
  };

  return definition;
};

const module = createWorldSceneModule<TshirtState>(factory);

/**
 * 外层包一层只为拿到 ctx.engine（不改 worldHost）：3D 自动推进供应链 / 臭氧洞时
 * 需要把 supplyStep / ozoneYear 回写给 2D，destroy() 时清理引用。
 */
const tshirtScene: Scene3DModule<TshirtState> = {
  prepareStage: (options) => module.prepareStage(options),
  async mountScene(ctx) {
    engineRef = ctx.engine;
    const handle = await module.mountScene(ctx);
    return {
      open: () => handle.open(),
      close: (done) => handle.close(done),
      destroy() {
        engineRef = null;
        handle.destroy();
      },
    };
  },
};

export default tshirtScene as unknown as Scene3DModule<BaseLab3DState>;
