/**
 * `/ethnic` 五十六个民族 · 双场景（Pattern B）
 *
 * ① `map`：中国沙盘上各民族聚居色块与发光标注点
 * ② `house`：6 种典型传统民居程序化模型缓慢旋转展示
 *
 * 状态：sceneMode / selectedEthnic / houseKey
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import {
  createWorldSceneModule,
  releaseWorldResources,
  type ThemedWorld3DDefinition,
  type WorldHostContext,
} from '@/components/three/worldHost';
import { placeProp } from '@/components/three/props';
import {
  DEFAULT_CAM,
  ETHNICS,
  HOUSES,
  buildChinaBaseMesh,
  chinaHeightM,
  disposeObject,
  heightToSandY,
  isDarkTheme,
  lonLatToSand,
  str,
} from './_helpersA';
import { inChinaLand } from './_helpersC';

export interface EthnicState extends BaseLab3DState {
  sceneMode?: string;
  selectedEthnic?: string;
  houseKey?: string;
}

type HouseKey = (typeof HOUSES)[number]['key'];

const HOUSE_KEYS = new Set<string>(HOUSES.map((h) => h.key));

function modeOf(state: EthnicState): 'map' | 'house' {
  const view = str<string>(state.view, '');
  if (view === 'house') return 'house';
  if (view === 'map' || view === 'focus') return 'map';
  const mode = str<string>(state.sceneMode, 'map');
  return mode === 'house' ? 'house' : 'map';
}

function houseKeyOf(state: EthnicState): HouseKey {
  const key = str<string>(state.houseKey, '');
  if (HOUSE_KEYS.has(key)) return key as HouseKey;
  const ethnic = ETHNICS.find((e) => e.key === str<string>(state.selectedEthnic, ''));
  if (ethnic && HOUSE_KEYS.has(ethnic.house)) return ethnic.house as HouseKey;
  return 'yurt';
}

function houseMeta(key: HouseKey) {
  return HOUSES.find((h) => h.key === key) ?? HOUSES[0];
}

// ───────────────────────── 材质 / 几何小工具（对齐 zones 民居风格） ─────────────────────────
const std = (
  color: string,
  opts: Partial<THREE.MeshStandardMaterialParameters> = {},
): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.05, ...opts });

const box = (
  w: number,
  h: number,
  d: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
  matOpts?: Partial<THREE.MeshStandardMaterialParameters>,
): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std(color, matOpts));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

const cyl = (
  rTop: number,
  rBottom: number,
  h: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
  seg = 16,
  matOpts?: Partial<THREE.MeshStandardMaterialParameters>,
): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), std(color, matOpts));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

const gable = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0): THREE.Mesh => {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geometry.translate(0, 0, -d / 2);
  const mesh = new THREE.Mesh(geometry, std(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
};

function clearGroup(group: THREE.Object3D): void {
  for (const child of [...group.children]) {
    group.remove(child);
    disposeObject(child);
  }
}

// ───────────────────────── 6 种传统民居 ─────────────────────────
function buildYurt(): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.55, 0.55, 0.42, '#f4f1e8', 0, 0, 0, 28));
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.56, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    std('#e8dcc0'),
  );
  dome.position.y = 0.42;
  dome.castShadow = true;
  g.add(dome);
  g.add(cyl(0.08, 0.08, 0.08, '#c9771a', 0, 0.95, 0, 12));
  g.add(box(1.12, 0.04, 1.12, '#c9771a', 0, 0.36, 0));
  g.add(box(0.16, 0.28, 0.04, '#b23a38', 0, 0, 0.54));
  // 地面毡毯
  g.add(cyl(0.72, 0.72, 0.03, '#8a6a3a', 0, -0.02, 0, 28, { roughness: 0.95 }));
  return g;
}

function buildBamboo(): THREE.Group {
  const g = new THREE.Group();
  // 高脚桩
  for (const [x, z] of [
    [-0.38, -0.28],
    [0.38, -0.28],
    [-0.38, 0.28],
    [0.38, 0.28],
    [0, -0.28],
    [0, 0.28],
  ] as const) {
    g.add(cyl(0.035, 0.04, 0.55, '#6b4a2c', x, 0, z, 8));
  }
  // 木地板 + 墙体
  g.add(box(1.0, 0.06, 0.72, '#a9814f', 0, 0.55, 0));
  g.add(box(0.9, 0.42, 0.62, '#c9a56a', 0, 0.61, 0));
  // 茅草四坡顶
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.48, 4), std('#b79a4e'));
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 1.28;
  roof.castShadow = true;
  g.add(roof);
  g.add(box(0.14, 0.22, 0.04, '#5b3b22', 0, 0.61, 0.32));
  // 竹丛点缀
  placeProp(g, 'bamboo', { x: -0.85, z: 0.45, s: 0.55, n: 5, y: 0 });
  placeProp(g, 'bamboo', { x: 0.9, z: -0.35, s: 0.48, n: 4, y: 0 });
  placeProp(g, 'banana', { x: 0.75, z: 0.5, s: 0.4, y: 0 });
  return g;
}

function buildDiaofang(): THREE.Group {
  const g = new THREE.Group();
  // 叠石碉楼
  const tiers: Array<[number, number, number, string]> = [
    [1.05, 0.55, 1.05, '#d8c8a8'],
    [0.92, 0.5, 0.92, '#cfc0a0'],
    [0.78, 0.48, 0.78, '#c4b494'],
    [0.62, 0.36, 0.62, '#b8a888'],
  ];
  let y = 0;
  for (const [w, h, d, color] of tiers) {
    g.add(box(w, h, d, color, 0, y, 0, { roughness: 0.92 }));
    y += h;
  }
  g.add(box(0.7, 0.06, 0.7, '#3d2c12', 0, y, 0));
  g.add(box(0.74, 0.05, 0.74, '#7a2e27', 0, y - 0.08, 0));
  // 小窗
  const windowMat = { color: '#2f261e', emissive: '#c9a24a', emissiveIntensity: 0.25 } as const;
  for (const level of [0.28, 0.78, 1.28]) {
    for (const x of [-0.28, 0.28]) {
      g.add(box(0.12, 0.12, 0.04, '#2f261e', x, level, 0.52, windowMat));
    }
    g.add(box(0.12, 0.12, 0.04, '#2f261e', 0, level, 0.52, windowMat));
  }
  g.add(box(0.16, 0.28, 0.04, '#3d2c12', 0, 0, 0.54));
  return g;
}

function buildDiaojiao(): THREE.Group {
  const g = new THREE.Group();
  // 斜坡桩：前矮后高
  const posts: Array<[number, number, number]> = [
    [-0.4, 0.35, 0.32],
    [0.4, 0.35, 0.32],
    [-0.4, 0.7, -0.32],
    [0.4, 0.7, -0.32],
    [0, 0.5, 0],
  ];
  for (const [x, h, z] of posts) g.add(cyl(0.03, 0.035, h, '#5b3b22', x, 0, z, 6));
  g.add(box(1.05, 0.05, 0.85, '#8a6238', 0, 0.7, 0));
  g.add(box(0.95, 0.4, 0.72, '#b8884a', 0, 0.75, 0));
  g.add(gable(1.15, 0.42, 0.9, '#6a3f22', 0, 1.15, 0));
  // 外廊栏杆
  g.add(box(1.0, 0.04, 0.04, '#5b3b22', 0, 0.95, 0.38));
  for (const x of [-0.4, -0.2, 0, 0.2, 0.4]) g.add(cyl(0.015, 0.015, 0.2, '#5b3b22', x, 0.75, 0.38, 5));
  g.add(box(0.12, 0.22, 0.04, '#4d2c16', 0, 0.75, 0.37));
  placeProp(g, 'tree', { x: -0.95, z: -0.2, h: 1.6, s: 0.35, c: '#3f7a3a', y: 0 });
  placeProp(g, 'shrub', { x: 0.85, z: 0.4, s: 0.35, c: '#5f8f45', y: 0 });
  return g;
}

function buildYaodong(): THREE.Group {
  const g = new THREE.Group();
  // 黄土崖壁
  const cliff = box(2.4, 1.6, 0.55, '#c9a56a', 0, 0, -0.15, { roughness: 0.96 });
  g.add(cliff);
  // 拱形窑洞口（圆柱卧放 + 内凹暗洞）
  for (const x of [-0.7, 0, 0.7]) {
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.2, 20, 1, false, 0, Math.PI),
      std('#8a6a3a'),
    );
    arch.rotation.z = Math.PI / 2;
    arch.rotation.y = Math.PI / 2;
    arch.position.set(x, 0.55, 0.14);
    arch.castShadow = true;
    g.add(arch);
    const cave = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.45, 18, 1, false, 0, Math.PI),
      std('#3a2a18', { roughness: 1 }),
    );
    cave.rotation.z = Math.PI / 2;
    cave.rotation.y = Math.PI / 2;
    cave.position.set(x, 0.55, -0.02);
    g.add(cave);
    // 门框
    g.add(box(0.08, 0.42, 0.04, '#5b3b22', x - 0.18, 0.12, 0.2));
    g.add(box(0.08, 0.42, 0.04, '#5b3b22', x + 0.18, 0.12, 0.2));
  }
  // 崖顶覆土
  g.add(box(2.5, 0.12, 0.7, '#8a9a4a', 0, 1.6, -0.12, { roughness: 0.95 }));
  placeProp(g, 'shrub', { x: -1.0, z: 0.45, s: 0.28, c: '#8a9a5e', y: 0 });
  placeProp(g, 'shrub', { x: 1.05, z: 0.4, s: 0.26, c: '#9c9c4a', y: 0 });
  return g;
}

function buildSiheyuan(): THREE.Group {
  const g = new THREE.Group();
  const wing = (w: number, h: number, d: number, x: number, z: number, rotY = 0) => {
    const wingG = new THREE.Group();
    wingG.add(box(w, h, d, '#f4f1e8', 0, 0, 0));
    wingG.add(gable(w + 0.08, 0.28, d + 0.06, '#3f4a52', 0, h, 0));
    wingG.position.set(x, 0, z);
    wingG.rotation.y = rotY;
    g.add(wingG);
  };
  // 北正房 · 东西厢 · 南倒座
  wing(1.4, 0.45, 0.42, 0, -0.85);
  wing(0.42, 0.38, 1.0, -0.95, 0, Math.PI / 2);
  wing(0.42, 0.38, 1.0, 0.95, 0, Math.PI / 2);
  wing(1.2, 0.36, 0.38, 0, 0.9);
  // 天井庭院
  g.add(box(1.35, 0.03, 1.2, '#c9b48a', 0, 0, 0.05, { roughness: 0.9 }));
  // 影壁 / 垂花门示意
  g.add(box(0.55, 0.42, 0.1, '#f4f1e8', 0, 0, 0.55));
  g.add(box(0.12, 0.28, 0.04, '#8b2e2e', 0, 0, 0.62));
  placeProp(g, 'tree', { x: -0.25, z: 0.1, h: 1.1, s: 0.28, c: '#3f7a3a', y: 0.03 });
  placeProp(g, 'pots', { x: 0.35, z: -0.15, s: 0.45, y: 0.03 });
  return g;
}

function buildHouse(key: HouseKey): THREE.Group {
  switch (key) {
    case 'yurt':
      return buildYurt();
    case 'bamboo':
      return buildBamboo();
    case 'diaofang':
      return buildDiaofang();
    case 'diaojiao':
      return buildDiaojiao();
    case 'yaodong':
      return buildYaodong();
    case 'siheyuan':
      return buildSiheyuan();
    default:
      return buildYurt();
  }
}

function ethnicSandPos(lon: number, lat: number): THREE.Vector3 {
  const [x, z] = lonLatToSand(lon, lat);
  const y = heightToSandY(chinaHeightM(lon, lat)) + 0.08;
  return new THREE.Vector3(x, y, z);
}

// ───────────────────────── 世界 ─────────────────────────
function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<EthnicState> {
  const scene = new THREE.Scene();

  // 柔和影棚灯光
  const hemi = new THREE.HemisphereLight('#f2efe6', '#8a7a62', 0.72);
  hemi.name = 'hemi';
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff4e0', 1.15);
  sun.position.set(10, 16, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 60;
  sun.shadow.camera.left = -18;
  sun.shadow.camera.right = 18;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -18;
  scene.add(sun);
  const fill = new THREE.DirectionalLight('#c8d8f0', 0.35);
  fill.position.set(-8, 8, -6);
  scene.add(fill);

  const mapRoot = new THREE.Group();
  mapRoot.name = 'mapRoot';
  const houseRoot = new THREE.Group();
  houseRoot.name = 'houseRoot';
  houseRoot.visible = false;
  scene.add(mapRoot, houseRoot);

  // —— map：中国底 + 民族色块 / 发光点 ——
  const china = buildChinaBaseMesh(0.24, '#cbb892');
  mapRoot.add(china);

  // 浅海底板
  const ocean = new THREE.Mesh(
    new THREE.CircleGeometry(18, 64),
    new THREE.MeshStandardMaterial({
      color: '#7aa0b4',
      transparent: true,
      opacity: 0.28,
      roughness: 0.55,
      metalness: 0.05,
    }),
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -0.06;
  ocean.receiveShadow = true;
  mapRoot.add(ocean);

  const markers = new THREE.Group();
  mapRoot.add(markers);

  type MarkerEntry = {
    ethnic: (typeof ETHNICS)[number];
    root: THREE.Group;
    blob: THREE.Mesh;
    cone: THREE.Mesh;
    glow: THREE.Mesh;
    baseY: number;
  };
  const entries: MarkerEntry[] = [];

  for (const ethnic of ETHNICS) {
    const root = new THREE.Group();
    const pos = ethnicSandPos(ethnic.lon, ethnic.lat);
    root.position.copy(pos);
    root.userData.ethnicKey = ethnic.key;
    root.userData.houseKey = ethnic.house;

    const shape = new THREE.Shape();
    const stepsN = 24;
    for (let s = 0; s <= stepsN; s += 1) {
      const ang = (s / stepsN) * Math.PI * 2;
      let reach = 0.45;
      for (let probe = 5.2; probe >= 0.45; probe -= 0.4) {
        const qlon = ethnic.lon + Math.cos(ang) * probe;
        const qlat = ethnic.lat + Math.sin(ang) * probe * 0.82;
        if (inChinaLand(qlon, qlat)) {
          reach = probe;
          break;
        }
      }
      const at = ethnicSandPos(ethnic.lon + Math.cos(ang) * reach, ethnic.lat + Math.sin(ang) * reach * 0.82);
      const lx = at.x - pos.x;
      const lz = at.z - pos.z;
      if (s === 0) shape.moveTo(lx, -lz);
      else shape.lineTo(lx, -lz);
    }
    const blob = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshStandardMaterial({
        color: ethnic.color,
        transparent: true,
        opacity: 0.42,
        roughness: 0.85,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.02;
    root.add(blob);

    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.1, 0.16, 8),
      new THREE.MeshStandardMaterial({
        color: ethnic.color,
        emissive: ethnic.color,
        emissiveIntensity: 0.45,
        roughness: 0.4,
        metalness: 0.1,
      }),
    );
    cone.position.y = 0.35;
    cone.castShadow = true;
    root.add(cone);

    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 12, 10),
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: ethnic.color,
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.9,
      }),
    );
    glow.position.y = 0.62;
    root.add(glow);

    markers.add(root);
    entries.push({ ethnic, root, blob, cone, glow, baseY: pos.y });
  }

  // —— house：展示台 + 民居组 ——
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(1.8, 2.0, 0.12, 48),
    std('#d8c8a8', { roughness: 0.7 }),
  );
  pedestal.position.y = -0.06;
  pedestal.receiveShadow = true;
  houseRoot.add(pedestal);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.85, 0.04, 8, 48),
    std('#c9771a', { roughness: 0.55, metalness: 0.15 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.01;
  houseRoot.add(ring);

  const houseHolder = new THREE.Group();
  houseHolder.position.y = 0.02;
  houseRoot.add(houseHolder);

  let currentHouseKey: HouseKey | '' = '';
  const ensureHouse = (key: HouseKey) => {
    if (key === currentHouseKey) return;
    clearGroup(houseHolder);
    const model = buildHouse(key);
    model.scale.setScalar(1.15);
    houseHolder.add(model);
    currentHouseKey = key;
  };
  ensureHouse('yurt');

  let themeDark = isDarkTheme();
  const applyTheme = (dark: boolean) => {
    hemi.intensity = dark ? 0.45 : 0.72;
    sun.intensity = dark ? 0.85 : 1.15;
    fill.intensity = dark ? 0.22 : 0.35;
    (ocean.material as THREE.MeshStandardMaterial).opacity = dark ? 0.18 : 0.28;
    (china.material as THREE.MeshStandardMaterial).color.set(dark ? '#8a7a58' : '#cbb892');
  };
  applyTheme(themeDark);

  const scrV = new THREE.Vector3();
  const scrOff = new THREE.Vector3();
  const labelLift = new THREE.Vector3(0, 0.85, 0);
  const poseT = new THREE.Vector3();

  return {
    scene,
    exposure: 1.0,
    style: { bgTop: '#e8efe6', bgBottom: '#f5efe4' },
    theme: { dark: { bgTop: '#10161c', bgBottom: '#1a222a', exposure: 0.78, envIntensity: 0.55 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      return `${modeOf(state)}|${str<string>(state.selectedEthnic, '')}|${houseKeyOf(state)}|${str<string>(state.view, '')}`;
    },

    pose(state, viewKey) {
      const mode = modeOf(state);
      if (mode === 'house' || viewKey === 'house') {
        return { target: poseT.set(0, 0.55, 0), az: 35, el: 22, dist: 5.2 };
      }
      const selectedKey = str<string>(state.selectedEthnic, '');
      const selected = ETHNICS.find((e) => e.key === selectedKey) ?? (viewKey === 'focus' ? ETHNICS[0] : undefined);
      if (selected && (viewKey === 'focus' || viewKey === selected.key || (viewKey !== 'map' && selectedKey === selected.key))) {
        const p = ethnicSandPos(selected.lon, selected.lat);
        return { target: poseT.copy(p).setY(p.y + 0.2), az: -40, el: 42, dist: 9 };
      }
      return { target: poseT.set(0, 0.4, 0), az: -35, el: 52, dist: 28 };
    },

    update(state, dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        applyTheme(dark);
      }

      const mode = modeOf(state);
      mapRoot.visible = mode === 'map';
      houseRoot.visible = mode === 'house';

      const selected = str<string>(state.selectedEthnic, '');
      for (const entry of entries) {
        const active = entry.ethnic.key === selected;
        const pulse = 0.85 + Math.sin(elapsed * 2.4 + entry.ethnic.lon * 0.1) * 0.15;
        entry.glow.scale.setScalar(active ? 1.35 * pulse : pulse);
        (entry.glow.material as THREE.MeshStandardMaterial).emissiveIntensity = active ? 1.2 : 0.7;
        (entry.cone.material as THREE.MeshStandardMaterial).emissiveIntensity = active ? 0.75 : 0.4;
        (entry.blob.material as THREE.MeshStandardMaterial).opacity = active ? 0.55 : 0.32;
        entry.root.position.y = entry.baseY + (active ? 0.06 : 0);
        entry.root.scale.setScalar(active ? 1.15 : 1);
      }

      if (mode === 'house') {
        const key = houseKeyOf(state);
        ensureHouse(key);
        houseHolder.rotation.y += dt * 0.35;
      }
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = modeOf(state);
      if (mode === 'house') {
        const key = houseKeyOf(state);
        const meta = houseMeta(key);
        const p = helper.scr(scrV.set(0, 1.7, 0));
        if (p) {
          helper.tag('house-name', `${meta.name} · ${meta.ethnic}`, p.x, p.y, {
            key: '#2b67a3',
            size: 0.95,
            op: alpha,
          });
        }
        helper.hand('house-tip', '缓慢旋转细看民居结构', helper.VW * 0.5, helper.VH * 0.92, {
          color: '#8a7a68',
          size: 0.78,
          op: alpha * 0.9,
        });
        return;
      }

      helper.hand(
        'ethnic-title',
        '民族分布 · 大杂居、小聚居、交错居住',
        helper.VW * 0.5,
        helper.VH * 0.06,
        { color: '#2b67a3', size: 0.88, op: alpha },
      );

      const selected = str<string>(state.selectedEthnic, '');
      for (const entry of entries) {
        const scr = helper.scr(scrOff.copy(entry.root.position).add(labelLift));
        if (!scr) continue;
        const active = entry.ethnic.key === selected;
        helper.tag(`e-${entry.ethnic.key}`, entry.ethnic.name, scr.x, scr.y, {
          key: entry.ethnic.color,
          size: active ? 0.9 : 0.76,
          op: alpha * (active ? 1 : 0.88),
        });
      }

      const sel = ETHNICS.find((e) => e.key === selected);
      if (sel) {
        helper.hand('ethnic-note', `${sel.name} · ${sel.note}`, helper.VW * 0.5, helper.VH * 0.93, {
          color: sel.color,
          size: 0.8,
          op: alpha,
        });
      }
    },

    pick(raycaster, state, engine: LabEngine3DBridge<EthnicState>) {
      if (modeOf(state) !== 'map') return;
      const hits = raycaster.intersectObjects(markers.children, true);
      const hit = hits[0];
      if (!hit) return;
      let obj: THREE.Object3D | null = hit.object;
      while (obj && !obj.userData.ethnicKey) obj = obj.parent;
      const ethnicKey = obj?.userData.ethnicKey as string | undefined;
      const nextHouse = obj?.userData.houseKey as string | undefined;
      if (!ethnicKey) return;
      const ethnic = ETHNICS.find((e) => e.key === ethnicKey);
      if (!ethnic) return;
      engine.patchState?.({
        selectedEthnic: ethnic.key,
        houseKey: nextHouse || ethnic.house,
      });
      engine.pickAt3d?.(ethnic.lon, ethnic.lat, ethnic.key);
    },

    hover(raycaster, state) {
      if (modeOf(state) !== 'map') return false;
      return raycaster.intersectObjects(markers.children, true).length > 0;
    },

    dispose() {
      disposeObject(mapRoot);
      disposeObject(houseRoot);
      sun.dispose();
      fill.dispose();
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<EthnicState>((host) => buildWorld(host));
