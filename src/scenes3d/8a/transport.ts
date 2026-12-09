/**
 * `/transport` 交通运输 · 八纵八横 + 超级工程（Pattern B · Batch C）
 *
 * 双场景：chinaNet（高铁/高速发光网 + 等时涟漪 + 动车）与 engineering（花江桥/港珠澳/青藏/墨脱微缩）。
 * 状态：sceneMode / netLayer / originCity / isoHours / projectId
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  Scene3DModule,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  boolOf,
  buildChinaTerrain,
  buildLonLatTube,
  chinaOverviewPose,
  clearGroup,
  disposeObject3D,
  heightToY,
  isDarkTheme,
  lonLatToXZ,
  makeBoxBuilding,
  numOf,
  pointOnLonLatPath,
  poseAt,
  strOf,
  tagLonLat,
} from './_helpersC';

export interface TransportState extends BaseLab3DState {
  sceneMode?: string;
  netLayer?: string;
  originCity?: string;
  isoHours?: number;
  projectId?: string;
}

type City = { key: string; name: string; lon: number; lat: number };

const CITIES: readonly City[] = [
  { key: 'beijing', name: '北京', lon: 116.4, lat: 39.9 },
  { key: 'shanghai', name: '上海', lon: 121.5, lat: 31.2 },
  { key: 'guangzhou', name: '广州', lon: 113.3, lat: 23.1 },
  { key: 'wuhan', name: '武汉', lon: 114.3, lat: 30.5 },
  { key: 'chengdu', name: '成都', lon: 104.1, lat: 30.6 },
  { key: 'xian', name: '西安', lon: 108.9, lat: 34.3 },
  { key: 'zhengzhou', name: '郑州', lon: 113.6, lat: 34.8 },
  { key: 'harbin', name: '哈尔滨', lon: 126.6, lat: 45.8 },
  { key: 'urumqi', name: '乌鲁木齐', lon: 87.6, lat: 43.8 },
  { key: 'lhasa', name: '拉萨', lon: 91.1, lat: 29.6 },
];

const HSR_LINES: ReadonlyArray<{ name: string; color: string; path: ReadonlyArray<readonly [number, number]> }> = [
  {
    name: '京沪',
    color: '#3d8bfd',
    path: [
      [116.4, 39.9],
      [117.2, 36.7],
      [118.8, 32.0],
      [120.2, 31.3],
      [121.5, 31.2],
    ],
  },
  {
    name: '京广',
    color: '#5aa0ff',
    path: [
      [116.4, 39.9],
      [114.5, 38],
      [113.6, 34.8],
      [114.3, 30.5],
      [113.0, 28.2],
      [113.3, 23.1],
    ],
  },
  {
    name: '沪昆',
    color: '#4ec4ff',
    path: [
      [121.5, 31.2],
      [120.1, 30.3],
      [115.9, 28.7],
      [112.9, 28.2],
      [106.5, 29.6],
      [102.7, 25.0],
    ],
  },
  {
    name: '陇海兰新',
    color: '#7ab8ff',
    path: [
      [121.5, 31.2],
      [118.8, 32.0],
      [113.6, 34.8],
      [108.9, 34.3],
      [103.8, 36.0],
      [98.5, 39.7],
      [87.6, 43.8],
    ],
  },
  {
    name: '哈大',
    color: '#6aa8ff',
    path: [
      [126.6, 45.8],
      [125.3, 43.8],
      [123.4, 41.8],
      [121.6, 38.9],
    ],
  },
  {
    name: '成渝贵广',
    color: '#59c0e8',
    path: [
      [104.1, 30.6],
      [106.5, 29.6],
      [108.3, 22.8],
      [113.3, 23.1],
    ],
  },
];

const HW_LINES: ReadonlyArray<{ path: ReadonlyArray<readonly [number, number]> }> = [
  { path: [[116.4, 39.9], [112.5, 37.8], [108.9, 34.3], [104.1, 30.6]] },
  { path: [[121.5, 31.2], [118.8, 32], [114.3, 30.5], [106.5, 29.6]] },
  { path: [[113.3, 23.1], [110.3, 25.3], [104.1, 30.6], [91.1, 29.6]] },
];

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<TransportState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#ffe8c8');
  const terrain = buildChinaTerrain({ tint: 'industry' });
  scene.add(terrain.root);

  const netRoot = new THREE.Group();
  scene.add(netRoot);
  const engRoot = new THREE.Group();
  scene.add(engRoot);
  engRoot.visible = false;

  const hsrGroup = new THREE.Group();
  const hwGroup = new THREE.Group();
  netRoot.add(hsrGroup, hwGroup);

  for (const line of HSR_LINES) {
    hsrGroup.add(
      buildLonLatTube(line.path, terrain.sampleY, {
        color: line.color,
        radius: 0.038,
        emissive: line.color,
        emissiveIntensity: 0.7,
      }, 0.08),
    );
  }
  for (const line of HW_LINES) {
    hwGroup.add(
      buildLonLatTube(line.path, terrain.sampleY, {
        color: '#c9a24a',
        radius: 0.028,
        emissive: '#8a6a20',
        emissiveIntensity: 0.25,
      }, 0.05),
    );
  }

  // 城市灯点
  const cityMeshes = new Map<string, THREE.Mesh>();
  for (const city of CITIES) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 10, 10),
      new THREE.MeshStandardMaterial({ color: '#ffe6a0', emissive: '#ffb84a', emissiveIntensity: 0.9 }),
    );
    const { x, z } = lonLatToXZ(city.lon, city.lat);
    m.position.set(x, terrain.sampleY(city.lon, city.lat) + 0.12, z);
    m.userData.cityKey = city.key;
    netRoot.add(m);
    cityMeshes.set(city.key, m);
  }

  // 动车
  const trains: Array<{ mesh: THREE.Mesh; path: ReadonlyArray<readonly [number, number]>; speed: number; t: number }> = [];
  for (let i = 0; i < HSR_LINES.length; i += 1) {
    const mesh = makeBoxBuilding(0.22, 0.08, 0.08, '#e8f2ff', { emissive: '#6ab0ff', emissiveIntensity: 0.6 });
    mesh.geometry = new THREE.BoxGeometry(0.28, 0.07, 0.09);
    netRoot.add(mesh);
    trains.push({ mesh, path: HSR_LINES[i].path, speed: 0.08 + i * 0.01, t: i * 0.13 });
  }

  // 等时涟漪
  const rippleMat = new THREE.MeshBasicMaterial({
    color: '#5aa0ff',
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ripples = [0, 1, 2].map(() => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.48, 48), rippleMat.clone());
    ring.rotation.x = -Math.PI / 2;
    netRoot.add(ring);
    return ring;
  });

  // ── 超级工程微缩（桌面右侧沙盘）──
  const diorama = new THREE.Group();
  diorama.position.set(11.5, 0.2, -2);
  engRoot.add(diorama);
  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.2, 0.18, 32),
    new THREE.MeshStandardMaterial({ color: '#6f8a6a', roughness: 0.9 }),
  );
  ground.position.y = -0.05;
  diorama.add(ground);

  const projects = new Map<string, THREE.Group>();

  const makeBridge = (): THREE.Group => {
    const g = new THREE.Group();
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.08, 0.35),
      new THREE.MeshStandardMaterial({ color: '#d8dde4', metalness: 0.4, roughness: 0.4 }),
    );
    deck.position.y = 1.1;
    g.add(deck);
    for (const x of [-1.5, 1.5]) {
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 1.8, 0.18),
        new THREE.MeshStandardMaterial({ color: '#8a93a0', metalness: 0.5, roughness: 0.35 }),
      );
      tower.position.set(x, 0.9, 0);
      g.add(tower);
    }
    // 悬索
    const cableMat = new THREE.MeshStandardMaterial({ color: '#c9d2dc', metalness: 0.6, roughness: 0.3 });
    for (let i = 0; i < 12; i += 1) {
      const t = i / 11;
      const x = -2 + t * 4;
      const y = 1.1 + Math.sin(t * Math.PI) * 0.55;
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 5), cableMat);
      cable.position.set(x, y, 0);
      g.add(cable);
    }
    const canyon = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.8, 1.6),
      new THREE.MeshStandardMaterial({ color: '#6a5a48', roughness: 0.95 }),
    );
    canyon.position.y = 0.2;
    g.add(canyon);
    return g;
  };

  const makeHzmb = (): THREE.Group => {
    const g = new THREE.Group();
    const sea = new THREE.Mesh(
      new THREE.CircleGeometry(3, 40),
      new THREE.MeshStandardMaterial({ color: '#3a7a98', roughness: 0.35, metalness: 0.2 }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = 0.02;
    g.add(sea);
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.06, 0.22),
      new THREE.MeshStandardMaterial({ color: '#dfe6ee', metalness: 0.35, roughness: 0.45 }),
    );
    bridge.position.set(-0.4, 0.35, 0);
    g.add(bridge);
    const island = makeBoxBuilding(0.5, 0.35, 0.5, '#c8b89a');
    island.position.set(1.2, 0, 0);
    g.add(island);
    const tunnel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 1.4, 12),
      new THREE.MeshStandardMaterial({ color: '#7a8a98', transparent: true, opacity: 0.55 }),
    );
    tunnel.rotation.z = Math.PI / 2;
    tunnel.position.set(2.0, 0.12, 0);
    g.add(tunnel);
    return g;
  };

  const makeTibetRail = (): THREE.Group => {
    const g = new THREE.Group();
    const plateau = new THREE.Mesh(
      new THREE.BoxGeometry(5, 0.4, 2.4),
      new THREE.MeshStandardMaterial({ color: '#9a8f78', roughness: 0.92 }),
    );
    plateau.position.y = 0.15;
    g.add(plateau);
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.05, 0.18),
      new THREE.MeshStandardMaterial({ color: '#d0d6de', emissive: '#6a90c0', emissiveIntensity: 0.25 }),
    );
    rail.position.y = 0.55;
    g.add(rail);
    // 热棒
    for (let i = 0; i < 8; i += 1) {
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6),
        new THREE.MeshStandardMaterial({ color: '#b0b8c0', metalness: 0.7, roughness: 0.3 }),
      );
      rod.position.set(-1.8 + i * 0.5, 0.55, 0.35);
      g.add(rod);
    }
    return g;
  };

  const makeMotuo = (): THREE.Group => {
    const g = new THREE.Group();
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(2.2, 2.0, 5),
      new THREE.MeshStandardMaterial({ color: '#5f7a4e', roughness: 0.9 }),
    );
    hill.position.y = 0.9;
    g.add(hill);
    const roadPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i += 1) {
      const t = i / 40;
      const ang = t * Math.PI * 3.2;
      const r = 1.8 - t * 1.2;
      roadPts.push(new THREE.Vector3(Math.cos(ang) * r, 0.2 + t * 1.5, Math.sin(ang) * r));
    }
    const curve = new THREE.CatmullRomCurve3(roadPts);
    const road = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 80, 0.05, 5, false),
      new THREE.MeshStandardMaterial({ color: '#c2a878', roughness: 0.85 }),
    );
    g.add(road);
    return g;
  };

  projects.set('bridge', makeBridge());
  projects.set('hzmb', makeHzmb());
  projects.set('tibetRail', makeTibetRail());
  projects.set('motuo', makeMotuo());
  for (const g of projects.values()) {
    g.visible = false;
    diorama.add(g);
  }
  projects.get('bridge')!.visible = true;

  let themeDark = isDarkTheme();
  let time = 0;

  const setMode = (mode: string): void => {
    const eng = mode === 'engineering';
    netRoot.visible = !eng;
    engRoot.visible = eng;
  };

  const showProject = (id: string): void => {
    const key = id === 'huajiang' || id === 'bridge' ? 'bridge'
      : id === 'hkzhuhai' || id === 'hzmb' ? 'hzmb'
        : id === 'qingzang' || id === 'tibetRail' ? 'tibetRail'
          : id === 'motuo' ? 'motuo' : 'bridge';
    for (const [k, g] of projects) g.visible = k === key;
  };

  const resolveMode = (state: TransportState, viewKey?: string): 'chinaNet' | 'engineering' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'bridge' || v === 'tibetRail') return 'engineering';
    if (v === 'chinaNet' || v === 'city') return 'chinaNet';
    return strOf(state, 'sceneMode', 'chinaNet') === 'engineering' ? 'engineering' : 'chinaNet';
  };
  const resolveProject = (state: TransportState): string => {
    const v = strOf(state, 'view', '');
    if (v === 'tibetRail') return 'tibetRail';
    const pid = strOf(state, 'projectId', 'bridge');
    if (v === 'bridge') return pid;
    if (pid === 'qingzang' || pid === 'tibetRail') return 'tibetRail';
    if (pid === 'huajiang') return 'bridge';
    if (pid === 'hkzhuhai' || pid === 'hzmb') return 'hzmb';
    if (pid === 'motuo') return 'motuo';
    return pid;
  };

  const pathScratch = new THREE.Vector3();
  const scrV = new THREE.Vector3();
  const poseT = new THREE.Vector3();

  const definition: ThemedWorld3DDefinition<TransportState> = {
    scene,
    exposure: 0.92,
    style: { bgTop: '#d8e2ea', bgBottom: '#efe8dc' },
    theme: { dark: { bgTop: '#0c1218', bgBottom: '#141a22', exposure: 0.75 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      return `${resolveMode(state)}|${strOf(state, 'view', '')}|${resolveProject(state)}|${strOf(state, 'originCity', 'beijing')}`;
    },

    pose(state, viewKey) {
      const mode = resolveMode(state, viewKey);
      if (mode === 'engineering') {
        return {
          target: poseT.set(11.5, 0.8, -2),
          az: -25,
          el: 32,
          dist: 9,
        };
      }
      if (viewKey === 'chinaNet') return chinaOverviewPose(terrain.sampleY);
      const city = CITIES.find((c) => c.key === strOf(state, 'originCity', 'beijing')) ?? CITIES[0];
      return poseAt(city.lon, city.lat, terrain.sampleY, { az: -35, el: 50, dist: 14 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      const playing = boolOf(state, 'play', false);
      time += playing ? dt : 0;
      const mode = resolveMode(state);
      setMode(mode);
      showProject(resolveProject(state));

      const layer = strOf(state, 'netLayer', 'hsr');
      const showNetLayer = layer !== 'none';
      hsrGroup.visible = showNetLayer && (layer === 'hsr' || layer === 'all' || layer === '');
      hwGroup.visible = showNetLayer && (layer === 'highway' || layer === 'hw' || layer === 'all');

      const motion = playing ? dt : 0;
      for (const train of trains) {
        train.t = (train.t + motion * train.speed) % 1;
        train.mesh.position.copy(pointOnLonLatPath(train.path, train.t, terrain.sampleY, 0.14, pathScratch));
        train.mesh.visible = netRoot.visible && hsrGroup.visible;
      }

      const origin = CITIES.find((c) => c.key === strOf(state, 'originCity', 'beijing')) ?? CITIES[0];
      const { x, z } = lonLatToXZ(origin.lon, origin.lat);
      const y = terrain.sampleY(origin.lon, origin.lat) + 0.05;
      const hours = Math.max(1, numOf(state, 'isoHours', 4));
      for (let i = 0; i < ripples.length; i += 1) {
        const ring = ripples[i];
        const phase = (time * 0.35 + i / ripples.length) % 1;
        const r = 0.6 + phase * (1.2 + hours * 0.55);
        ring.scale.setScalar(r);
        ring.position.set(x, y, z);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * 0.4;
        ring.visible = netRoot.visible;
      }

      for (const [key, mesh] of cityMeshes) {
        const on = key === origin.key;
        mesh.scale.setScalar(on ? 1.45 : 1);
        (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 1.2 : 0.7;
      }
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveMode(state);
      if (mode === 'engineering') {
        const id = resolveProject(state);
        const title =
          id === 'hzmb' || id === 'hkzhuhai' ? '港珠澳桥岛隧'
            : id === 'qingzang' || id === 'tibetRail' ? '青藏铁路·以桥代路'
              : id === 'motuo' ? '墨脱盘山公路'
                : '花江峡谷大桥';
        const p = helper.scr(scrV.set(11.5, 2.4, -2));
        if (p) helper.tag('proj', title, p.x, p.y, { key: '#3d8bfd', size: 0.95, op: alpha });
        return;
      }
      for (const city of CITIES) {
        tagLonLat(helper, city.key, city.name, city.lon, city.lat, terrain.sampleY, {
          size: city.key === strOf(state, 'originCity', 'beijing') ? 0.95 : 0.78,
          op: alpha,
          dot: '#ffb84a',
        });
      }
      const hours = numOf(state, 'isoHours', 4);
      const anchor = helper.scr(scrV.set(0, 2.4, 0));
      if (anchor) {
        helper.hand('iso', `高铁等时圈 · ${hours.toFixed(0)} 小时`, anchor.x, anchor.y, {
          color: '#3d8bfd',
          size: 0.88,
          op: alpha,
        });
      }
    },

    pick(raycaster, state, engine: LabEngine3DBridge<TransportState>) {
      if (resolveMode(state) === 'engineering') return;
      const hits = raycaster.intersectObjects([...cityMeshes.values()], false);
      const hit = hits[0];
      if (!hit) return;
      const key = String(hit.object.userData.cityKey ?? '');
      if (!key) return;
      engine.patchState?.({ originCity: key });
      engine.setView('chinaNet');
    },

    dispose() {
      terrain.dispose();
      disposeObject3D(netRoot);
      disposeObject3D(engRoot);
      clearGroup(hsrGroup);
      clearGroup(hwGroup);
      releaseWorldResources(scene);
      void heightToY;
    },
  };

  return definition;
}

const module = createWorldSceneModule<TransportState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;
