/**
 * `/hkmacao` 珠江口 · 港珠澳大桥 + 维港城市沙盘
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  buildGlowArc,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  makeBoxBuilding,
  numOf,
  poseAt,
  resolveSceneMode,
  strOf,
  tagLonLat,
  xzToLonLat,
} from './_helpersB';

export interface HkmacaoState extends BaseLab3DState {
  sceneMode?: string;
  driveProgress?: number;
  reclaimYear?: number;
  showGbaLinks?: boolean;
}

type HkMode = 'pearlRiver' | 'victoriaHarbor' | 'bridgeTunnel';

const HK_MODES: readonly HkMode[] = ['pearlRiver', 'victoriaHarbor', 'bridgeTunnel'];

const BRIDGE_PATH: ReadonlyArray<readonly [number, number]> = [
  [113.55, 22.25],
  [113.85, 22.15],
  [113.98, 22.12],
  [113.65, 22.08],
  [113.45, 22.12],
];

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<HkmacaoState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#fff0d8');
  const terrain = buildChinaTerrain({ tint: 'natural' });
  scene.add(terrain.root);

  const pearlRoot = new THREE.Group();
  const harborRoot = new THREE.Group();
  scene.add(pearlRoot, harborRoot);
  harborRoot.visible = false;

  const estuary = new THREE.Mesh(
    new THREE.CircleGeometry(2.2, 36),
    new THREE.MeshStandardMaterial({ color: '#5a9ab8', roughness: 0.25, metalness: 0.2, transparent: true, opacity: 0.75 }),
  );
  estuary.rotation.x = -Math.PI / 2;
  const ex = lonLatToXZ(113.8, 22.2);
  estuary.position.set(ex.x, terrain.sampleY(113.8, 22.2) + 0.04, ex.z);
  pearlRoot.add(estuary);

  for (const [name, lon, lat] of [
    ['香港', 114.17, 22.32],
    ['澳门', 113.54, 22.19],
    ['深圳', 114.05, 22.55],
    ['珠海', 113.58, 22.27],
  ] as const) {
    const { x, z } = lonLatToXZ(lon, lat);
    const block = makeBoxBuilding(0.22, 0.18, 0.2, '#e8e0d0', { emissive: '#ffb86a', emissiveIntensity: 0.25 });
    block.position.set(x, terrain.sampleY(lon, lat) + 0.08, z);
    block.userData.city = name;
    pearlRoot.add(block);
  }

  // 港珠澳示意：桥 + 岛 + 隧道剖切组（局部沙盘）
  const hzmb = new THREE.Group();
  hzmb.position.set(11.5, 0.12, -0.5);
  pearlRoot.add(hzmb);

  const seaPlane = new THREE.Mesh(
    new THREE.BoxGeometry(7.5, 0.06, 2.6),
    new THREE.MeshStandardMaterial({ color: '#3a7a98', roughness: 0.3, metalness: 0.25 }),
  );
  seaPlane.position.y = 0.08;
  hzmb.add(seaPlane);

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 0.06, 0.42),
    new THREE.MeshStandardMaterial({ color: '#d5dbe3', metalness: 0.35, roughness: 0.45 }),
  );
  deck.position.set(-0.4, 0.48, 0);
  hzmb.add(deck);
  const cableMat = new THREE.MeshStandardMaterial({ color: '#f2f4f6', metalness: 0.6, roughness: 0.3 });
  const towerMat = new THREE.MeshStandardMaterial({ color: '#c5ccd4', metalness: 0.55, roughness: 0.35 });
  for (const x of [-2.1, 1.15]) {
    for (const z of [-0.16, 0.16]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.7, 0.08), towerMat);
      leg.position.set(x, 0.9, z);
      hzmb.add(leg);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.42), towerMat);
    beam.position.set(x, 1.55, 0);
    hzmb.add(beam);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.16), towerMat);
    cap.position.set(x, 1.72, 0);
    hzmb.add(cap);
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k += 1) {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 4), cableMat);
        cable.position.set(x + side * (0.35 + k * 0.28), 1.15 - k * 0.08, 0);
        cable.rotation.z = side * (0.7 + k * 0.08);
        hzmb.add(cable);
      }
    }
  }
  const shoreMat = new THREE.MeshStandardMaterial({ color: '#8a9a62', roughness: 0.9 });
  const lantau = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.18, 7), shoreMat);
  lantau.position.set(-3.4, 0.16, 0.35);
  hzmb.add(lantau);
  const macau = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 0.16, 6), new THREE.MeshStandardMaterial({ color: '#9aa86e', roughness: 0.9 }));
  macau.position.set(3.3, 0.14, -0.2);
  hzmb.add(macau);

  const islandA = makeBoxBuilding(0.55, 0.28, 0.5, '#c8b89a');
  islandA.position.set(1.6, 0, 0);
  hzmb.add(islandA);
  const islandB = makeBoxBuilding(0.5, 0.26, 0.48, '#bfb094');
  islandB.position.set(2.35, 0, 0);
  hzmb.add(islandB);

  const tunnel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 1.6, 14),
    new THREE.MeshStandardMaterial({ color: '#7a8a98', transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
  );
  tunnel.rotation.z = Math.PI / 2;
  tunnel.position.set(2.0, 0.14, 0);
  hzmb.add(tunnel);

  const car = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.08, 0.1),
    new THREE.MeshStandardMaterial({ color: '#ff6a4a', emissive: '#ff4020', emissiveIntensity: 0.5 }),
  );
  car.position.y = 0.48;
  hzmb.add(car);

  const ship = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.12, 0.18),
    new THREE.MeshStandardMaterial({ color: '#d8dce4', metalness: 0.3, roughness: 0.5 }),
  );
  ship.position.set(2.0, 0.55, 0.35);
  hzmb.add(ship);

  const gbaLinks: THREE.Object3D[] = [];
  if (true) {
    gbaLinks.push(buildGlowArc([114.05, 22.55], [113.54, 22.19], terrain.sampleY, '#ffb84a', 1.2));
    gbaLinks.push(buildGlowArc([114.17, 22.32], [113.58, 22.27], terrain.sampleY, '#5ab0ff', 1.0));
    for (const l of gbaLinks) pearlRoot.add(l);
  }

  // 维港沙盘
  harborRoot.position.set(11.2, 0.1, 2.4);
  const reclaimBase = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 0.15, 4.2),
    new THREE.MeshStandardMaterial({ color: '#8a9a7a', roughness: 0.9 }),
  );
  harborRoot.add(reclaimBase);

  const peak = new THREE.Mesh(
    new THREE.ConeGeometry(1.8, 2.2, 6),
    new THREE.MeshStandardMaterial({ color: '#4a7a42', roughness: 0.88 }),
  );
  peak.position.set(-2.0, 1.0, -0.8);
  harborRoot.add(peak);

  const harborSea = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.06, 1.8),
    new THREE.MeshStandardMaterial({ color: '#4a8aaa', roughness: 0.2, metalness: 0.3 }),
  );
  harborSea.position.set(0.5, 0.08, 1.0);
  harborRoot.add(harborSea);

  const skyline: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i += 1) {
    const h = 0.35 + (i % 4) * 0.35;
    const b = makeBoxBuilding(0.22, h, 0.22, '#dce4f0', { emissive: '#8aa8d0', emissiveIntensity: 0.2 });
    b.position.set(-0.8 + i * 0.45, 0, 0.2 + (i % 2) * 0.3);
    harborRoot.add(b);
    skyline.push(b);
  }

  let themeDark = isDarkTheme();
  let time = 0;

  const scrV = new THREE.Vector3();

  const drivePoseBand = (t: number): number => {
    if (t < 0.3) return 0;
    if (t < 0.85) return 1;
    return 2;
  };

  const setMode = (mode: HkMode): void => {
    pearlRoot.visible = mode === 'pearlRiver' || mode === 'bridgeTunnel';
    harborRoot.visible = mode === 'victoriaHarbor';
    // 桥隧 / 维港是局部沙盘，整张中国地形会把镜头糊成一片浅绿
    terrain.root.visible = mode === 'pearlRiver';
    hzmb.position.y = mode === 'bridgeTunnel' ? 0.35 : 0.12;
    (tunnel.material as THREE.MeshStandardMaterial).opacity = mode === 'bridgeTunnel' ? 0.72 : 0.45;
  };

  const definition: ThemedWorld3DDefinition<HkmacaoState> = {
    scene,
    exposure: 0.9,
    style: { bgTop: '#c8d8e8', bgBottom: '#ece8dc' },
    theme: { dark: { bgTop: '#0a1018', bgBottom: '#121820', exposure: 0.72 } },
    cam: { ...DEFAULT_CAM, dist: [7, 38] },

    poseKey(state) {
      const mode = resolveSceneMode(state, 'sceneMode', state.view, HK_MODES, 'pearlRiver');
      const band = mode === 'pearlRiver' ? drivePoseBand(numOf(state, 'driveProgress', 0)) : 0;
      return `${mode}|${state.view}|${band}`;
    },

    pose(state, viewKey) {
      const mode = resolveSceneMode(state, 'sceneMode', viewKey || state.view, HK_MODES, 'pearlRiver');
      if (mode === 'victoriaHarbor') {
        return { target: new THREE.Vector3(11.2, 0.9, 2.4), az: -22, el: 32, dist: 8.5 };
      }
      if (mode === 'bridgeTunnel') {
        return { target: new THREE.Vector3(11.5, 0.7, -0.5), az: 28, el: 28, dist: 12 };
      }
      const t = numOf(state, 'driveProgress', 0);
      if (t > 0.3 && t < 0.85) {
        return poseAt(BRIDGE_PATH[2][0], BRIDGE_PATH[2][1], terrain.sampleY, { dist: 14, el: 38, az: -20 });
      }
      return poseAt(113.9, 22.25, terrain.sampleY, { dist: 16, el: 44, az: -30 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      time += dt;
      const mode = resolveSceneMode(state, 'sceneMode', state.view, HK_MODES, 'pearlRiver');
      setMode(mode);

      const progress = Math.max(0, Math.min(1, numOf(state, 'driveProgress', 0)));
      car.position.x = -2.8 + progress * 5.6;
      ship.position.x = 2.0 + Math.sin(time * 0.6) * 0.15;
      ship.position.z = 0.35 + Math.cos(time * 0.5) * 0.08;
      ship.visible = mode === 'bridgeTunnel' || progress > 0.4;

      const showLinks = state.showGbaLinks !== false;
      for (const l of gbaLinks) l.visible = showLinks && pearlRoot.visible;

      const year = numOf(state, 'reclaimYear', 2020);
      const reclaim = Math.max(0, Math.min(1, (year - 1985) / 40));
      for (let i = 0; i < skyline.length; i += 1) {
        skyline[i].scale.y = 0.5 + reclaim * (0.7 + (i % 3) * 0.25);
        skyline[i].position.set(
          -0.8 + i * 0.45 + reclaim * 0.25,
          0,
          0.2 + (i % 2) * 0.3 + reclaim * 0.15,
        );
      }
      harborSea.scale.x = 1 + reclaim * 0.35;
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveSceneMode(state, 'sceneMode', state.view, HK_MODES, 'pearlRiver');
      if (mode === 'victoriaHarbor') {
        const p = helper.scr(scrV.set(11.2, 2.0, 2.4));
        if (p) helper.tag('vh', '维多利亚港 · 上天入海', p.x, p.y, { key: '#5a8aaa', size: 0.94, op: alpha });
        const h = helper.scr(scrV.set(9.3, 1.4, 1.6));
        if (h) helper.tag('peak', '太平山郊野公园', h.x, h.y, { key: '#4a7a42', size: 0.82, op: alpha });
        return;
      }
      if (mode === 'bridgeTunnel' || pearlRoot.visible) {
        const a = helper.scr(scrV.set(11.5, 1.2, -0.5));
        if (a) {
          helper.tag(
            'hzmb',
            mode === 'bridgeTunnel' ? '海底隧道 · 头顶轮船' : '港珠澳大桥 55km',
            a.x,
            a.y,
            { key: '#e0e6ee', size: 0.92, op: alpha },
          );
        }
      }
      tagLonLat(helper, 'hk', '香港', 114.17, 22.32, terrain.sampleY, { size: 0.88, op: alpha });
      tagLonLat(helper, 'mo', '澳门', 113.54, 22.19, terrain.sampleY, { size: 0.85, op: alpha });
      tagLonLat(helper, 'sz', '深圳', 114.05, 22.55, terrain.sampleY, { size: 0.82, op: alpha });
    },

    pick(raycaster, state, engine: LabEngine3DBridge<HkmacaoState>) {
      const mode = resolveSceneMode(state, 'sceneMode', state.view, HK_MODES, 'pearlRiver');
      if (mode !== 'pearlRiver' && mode !== 'bridgeTunnel') return;
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const { lon, lat } = xzToLonLat(hit.point.x, hit.point.z);
      engine.pickAt3d?.(lon, lat, 'hkmacao');
    },

    dispose() {
      releaseWorldResources(scene);
      terrain.dispose();
      disposeObject3D(pearlRoot);
      disposeObject3D(harborRoot);
    },
  };

  return definition;
}

const module = createWorldSceneModule<HkmacaoState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;