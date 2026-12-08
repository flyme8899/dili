/**
 * `/russia` 俄罗斯地形 · 北冰洋海冰 · 铁路与油气（Pattern B · Wave 2-B）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DLabelHelper } from '@/contracts/scene3d';
import {
  createWorldSceneModule,
  releaseWorldResources,
  type ThemedWorld3DDefinition,
  type WorldHostContext,
} from '@/components/three/worldHost';
import {
  RUSSIA_REG,
  REGION_CAM,
  addRegionalLights,
  boolOf,
  buildRegionalTerrain,
  buildRegionalTube,
  clamp,
  disposeMeshes,
  latClipConstant,
  lonLatToXZ,
  numOf,
  poseAtRegion,
  russiaElevM,
  russiaLandMask,
  smoothstep,
  strOf,
  tagAt,
  xzToLonLat,
} from './_helpersB';

export interface RussiaState extends BaseLab3DState {
  sectionLat?: number;
  month?: number;
  railProgress?: number;
  energyLayer?: string;
  showIce?: boolean;
}

const TRANS_SIB: ReadonlyArray<readonly [number, number]> = [
  [37.6, 55.7],
  [48, 56],
  [60, 57],
  [75, 58],
  [90, 58.5],
  [104, 60],
  [120, 62],
  [132, 61],
  [131.9, 43.1],
];

const PIPE_N: ReadonlyArray<readonly [number, number]> = [
  [53, 68],
  [66, 66],
  [82, 64],
  [100, 62],
];
const PIPE_W: ReadonlyArray<readonly [number, number]> = [
  [50, 60],
  [70, 58],
  [90, 57],
  [110, 56],
];

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<RussiaState> {
  const scene = new THREE.Scene();
  const { applyTheme } = addRegionalLights(scene, '#e8f0ff');

  const terrain = buildRegionalTerrain(RUSSIA_REG, russiaElevM, russiaLandMask, 'polar');
  scene.add(terrain.root);

  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  terrain.material.clippingPlanes = [clipPlane];

  const rivers = ['ob', 'yenisei', 'lena'] as const;
  const riverPaths: Record<string, ReadonlyArray<readonly [number, number]>> = {
    ob: [
      [74, 66],
      [76, 64],
      [78, 62],
      [80, 58],
      [78, 55],
      [76, 52],
    ],
    yenisei: [
      [94, 72],
      [92, 68],
      [90, 64],
      [88, 60],
      [86, 56],
      [82, 52],
    ],
    lena: [
      [128, 70],
      [126, 66],
      [124, 62],
      [120, 58],
      [118, 54],
      [115, 50],
    ],
  };
  const riverMeshes: THREE.Mesh[] = [];
  for (const key of rivers) {
    const tube = buildRegionalTube(RUSSIA_REG, riverPaths[key], terrain.sampleY, {
      color: '#5aa8d8',
      radius: 0.045,
      opacity: 0.9,
      emissive: '#2a78a8',
      emissiveIntensity: 0.25,
    });
    tube.name = key;
    scene.add(tube);
    riverMeshes.push(tube);
  }

  const iceCap = new THREE.Mesh(
    new THREE.PlaneGeometry(RUSSIA_REG.worldW + 0.5, RUSSIA_REG.worldD * 0.35, 1, 1),
    new THREE.MeshStandardMaterial({
      color: '#e8f0f8',
      roughness: 0.25,
      metalness: 0.05,
      transparent: true,
      opacity: 0.82,
    }),
  );
  iceCap.rotation.x = -Math.PI / 2;
  iceCap.position.y = 0.015;
  iceCap.position.z = -RUSSIA_REG.worldD * 0.38;
  scene.add(iceCap);

  const railMesh = buildRegionalTube(RUSSIA_REG, TRANS_SIB, terrain.sampleY, {
    color: '#c84838',
    radius: 0.035,
    emissive: '#881818',
    emissiveIntensity: 0.35,
  });
  scene.add(railMesh);

  const train = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 0.12, 0.18),
    new THREE.MeshStandardMaterial({ color: '#2a3848', emissive: '#88a0c8', emissiveIntensity: 0.4 }),
  );
  scene.add(train);

  const pipeNorth = buildRegionalTube(RUSSIA_REG, PIPE_N, terrain.sampleY, {
    color: '#d8a838',
    radius: 0.028,
    emissive: '#a87818',
    emissiveIntensity: 0.4,
  });
  pipeNorth.name = 'pipe-north';
  const pipeWest = buildRegionalTube(RUSSIA_REG, PIPE_W, terrain.sampleY, {
    color: '#48c8a8',
    radius: 0.028,
    emissive: '#28a888',
    emissiveIntensity: 0.4,
  });
  pipeWest.name = 'pipe-west';
  scene.add(pipeNorth, pipeWest);

  const lngShip = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.14, 0.22),
    new THREE.MeshStandardMaterial({ color: '#e8eef2', emissive: '#88b8e8', emissiveIntensity: 0.35 }),
  );
  const lngPath: ReadonlyArray<readonly [number, number]> = [
    [70, 72],
    [48, 71.5],
    [29, 71],
  ];
  scene.add(lngShip);

  const disposables: THREE.Object3D[] = [iceCap, railMesh, train, pipeNorth, pipeWest, lngShip, ...riverMeshes];

  return {
    scene,
    exposure: 0.9,
    style: { bgTop: '#c8d8e8', bgBottom: '#e8ece8' },
    theme: { dark: { bgTop: '#0a1018', bgBottom: '#141c24', exposure: 0.74 } },
    cam: REGION_CAM,
    poseKey: (s) => `${s.view ?? 'overview'}`,
    pose(state, view) {
      const v = view || strOf(state, 'view', 'overview');
      if (v === 'slice') return poseAtRegion(RUSSIA_REG, 90, 62, terrain.sampleY, { az: 0, el: 26, dist: 20 });
      if (v === 'rail') return poseAtRegion(RUSSIA_REG, 100, 58, terrain.sampleY, { az: -75, el: 38, dist: 18 });
      if (v === 'arctic') return poseAtRegion(RUSSIA_REG, 75, 70, terrain.sampleY, { az: -20, el: 52, dist: 16 });
      return poseAtRegion(RUSSIA_REG, 85, 60, terrain.sampleY, { az: -28, el: 50, dist: 26 });
    },
    update(state, _dt, elapsed) {
      applyTheme(document.documentElement.dataset.theme === 'dark');
      clipPlane.constant = latClipConstant(RUSSIA_REG, numOf(state, 'sectionLat', 60));
      // 只在「纬线剖面」视角开剖剪并隐藏遮挡切口的托盘（worldHost 挂载时会复位 localClippingEnabled）
      const slicing = strOf(state, 'view', 'overview') === 'slice';
      host.renderer.localClippingEnabled = slicing;
      terrain.tray.visible = !slicing;

      const month = numOf(state, 'month', 7);
      const iceFactor = month <= 4 || month >= 10 ? 1 : 1 - smoothstep(4, 8, month) * smoothstep(10, 8, month);
      const showIce = boolOf(state, 'showIce', true);
      iceCap.visible = showIce;
      (iceCap.material as THREE.MeshStandardMaterial).opacity = showIce ? 0.55 + iceFactor * 0.35 : 0;

      const t = clamp(numOf(state, 'railProgress', 0.2), 0, 1);
      const idx = Math.floor(t * (TRANS_SIB.length - 1));
      const f = t * (TRANS_SIB.length - 1) - idx;
      const a = TRANS_SIB[Math.min(idx, TRANS_SIB.length - 1)];
      const b = TRANS_SIB[Math.min(idx + 1, TRANS_SIB.length - 1)];
      const lon = a[0] + (b[0] - a[0]) * f;
      const lat = a[1] + (b[1] - a[1]) * f;
      const pos = lonLatToXZ(RUSSIA_REG, lon, lat);
      const bPos = lonLatToXZ(RUSSIA_REG, b[0], b[1]);
      train.position.set(pos.x, terrain.sampleY(lon, lat) + 0.12, pos.z);
      train.rotation.y = Math.atan2(-(bPos.z - pos.z), bPos.x - pos.x);

      const layer = strOf(state, 'energyLayer', 'rail');
      railMesh.visible = layer === 'rail' || layer === 'all';
      pipeNorth.visible = layer === 'oil' || layer === 'gas' || layer === 'all';
      pipeWest.visible = layer === 'gas' || layer === 'all';
      lngShip.visible = layer === 'lng' || layer === 'all';

      const lt = (((elapsed * 0.05) % 1) + 1) % 1;
      const li = clamp(Math.floor(lt * (lngPath.length - 1)), 0, lngPath.length - 1);
      const lf = lt * (lngPath.length - 1) - li;
      const la = lngPath[li];
      const lb = lngPath[Math.min(li + 1, lngPath.length - 1)];
      const llon = la[0] + (lb[0] - la[0]) * lf;
      const llat = la[1] + (lb[1] - la[1]) * lf;
      const lpos = lonLatToXZ(RUSSIA_REG, llon, llat);
      const lbPos = lonLatToXZ(RUSSIA_REG, lb[0], lb[1]);
      lngShip.position.set(lpos.x, terrain.sampleY(llon, llat) + 0.14, lpos.z);
      lngShip.rotation.y = Math.atan2(-(lbPos.z - lpos.z), lbPos.x - lpos.x);
    },
    labels(helper: World3DLabelHelper, state, alpha) {
      helper.hand('title', '西低东高 · 北流大河与北极海冰', helper.VW * 0.5, helper.VH * 0.06, {
        color: '#3a68a8',
        size: 0.88,
        op: alpha,
      });
      tagAt(helper, RUSSIA_REG, 'msk', '莫斯科', 37.6, 55.7, terrain.sampleY, { op: alpha, size: 0.8 });
      tagAt(helper, RUSSIA_REG, 'vvo', '符拉迪沃斯托克', 131.9, 43.1, terrain.sampleY, { op: alpha, size: 0.78 });
      tagAt(helper, RUSSIA_REG, 'yak', '雅库茨克', 129.7, 62, terrain.sampleY, { op: alpha * 0.9, size: 0.76 });
      tagAt(helper, RUSSIA_REG, 'yamal', '亚马尔 LNG', 70, 72, terrain.sampleY, { op: alpha, size: 0.78, key: '#88c8f0' });
    },
    pick(raycaster, _state, engine: LabEngine3DBridge<RussiaState>) {
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const { lon, lat } = xzToLonLat(RUSSIA_REG, hit.point.x, hit.point.z);
      engine.pickAt3d?.(lon, lat, 'russia');
    },
    hover(raycaster) {
      return raycaster.intersectObject(terrain.mesh, false).length > 0;
    },
    dispose() {
      host.renderer.localClippingEnabled = false;
      terrain.dispose();
      disposeMeshes(...disposables);
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<RussiaState>(buildWorld);