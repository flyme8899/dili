/**
 * `/sanjiang` 三江源 · 沼泽块状剖面 · 生态移民（Pattern B · 8b Batch C）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  buildLonLatTube,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  numOf,
  poseAt,
  smoothstep,
  strOf,
  tagLonLat,
  xzToLonLat,
} from './_helpersC';

export interface SanjiangState extends BaseLab3DState {
  sceneMode?: string;
  meltRate?: number;
  cutActive?: boolean;
  expeditionYear?: number;
  parkZone?: string;
}

const PARKS = [
  { key: 'yangtze', name: '长江源区', lon: 94.2, lat: 34.8 },
  { key: 'yellow', name: '黄河源区', lon: 96.5, lat: 35.2 },
  { key: 'lancang', name: '澜沧江源区', lon: 95.8, lat: 33.2 },
];

const EXPEDITIONS: Record<number, { label: string; lon: number; lat: number }> = {
  1952: { label: '约古宗列曲', lon: 94.8, lat: 35.5 },
  1978: { label: '卡日曲考察', lon: 96.2, lat: 34.9 },
  1985: { label: '黄河正源认定', lon: 96.5, lat: 35.2 },
};

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<SanjiangState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#f0f8ff');

  const mapRoot = new THREE.Group();
  const blockRoot = new THREE.Group();
  const villageRoot = new THREE.Group();
  scene.add(mapRoot, blockRoot, villageRoot);
  blockRoot.visible = false;
  villageRoot.visible = false;

  const terrain = buildChinaTerrain({ tint: 'water', seg: 108 });
  mapRoot.add(terrain.root);

  const rivers = [
    { name: '长江', color: '#3a8fd8', path: [[92.4, 34.6], [94, 33.5], [96, 32], [98, 31]] as const },
    { name: '黄河', color: '#d4a84a', path: [[96.5, 35.2], [97, 34], [98.5, 33]] as const },
    { name: '澜沧江', color: '#4ab0a0', path: [[94.5, 33.5], [95.5, 32.5], [97, 31.5]] as const },
  ];
  for (const r of rivers) {
    mapRoot.add(
      buildLonLatTube(r.path, terrain.sampleY, {
        color: r.color,
        radius: 0.04,
        emissive: r.color,
        emissiveIntensity: 0.45,
      }, 0.08),
    );
  }

  const meltPts = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.PointsMaterial({ color: '#a8d8ff', size: 0.08, transparent: true, opacity: 0.7 }),
  );
  const meltCount = 90;
  const meltArr = new Float32Array(meltCount * 3);
  meltPts.geometry.setAttribute('position', new THREE.BufferAttribute(meltArr, 3));
  mapRoot.add(meltPts);

  for (const p of PARKS) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.42, 24),
      new THREE.MeshBasicMaterial({ color: '#3d8a5a', transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    const { x, z } = lonLatToXZ(p.lon, p.lat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, terrain.sampleY(p.lon, p.lat) + 0.12, z);
    ring.userData.zone = p.key;
    mapRoot.add(ring);
  }

  // 地质块状剖面
  const block = new THREE.Group();
  const layerColors = ['#5a8a48', '#6a9a88', '#3a5a8a', '#1a2848'];
  const layerHeights = [0.35, 0.28, 0.32, 0.4];
  let y = 0;
  for (let i = 0; i < 4; i += 1) {
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(5, layerHeights[i], 2.2),
      new THREE.MeshStandardMaterial({ color: layerColors[i], roughness: 0.85 }),
    );
    slab.position.y = y + layerHeights[i] / 2;
    y += layerHeights[i];
    block.add(slab);
  }
  const waterPockets: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i += 1) {
    const w = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#6ab0d8', transparent: true, opacity: 0.75 }),
    );
    w.position.set(-1.2 + i * 0.55, 0.55 + (i % 2) * 0.15, 0.3);
    block.add(w);
    waterPockets.push(w);
  }
  blockRoot.add(block);

  // 牧场 vs 新村
  const pasture = new THREE.Group();
  pasture.position.set(-2.2, 0, 0);
  const tent = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 0.5, 8),
    new THREE.MeshStandardMaterial({ color: '#d8c8a0' }),
  );
  tent.position.y = 0.25;
  pasture.add(tent);
  villageRoot.add(pasture);

  const newVillage = new THREE.Group();
  newVillage.position.set(2, 0, 0);
  for (let i = 0; i < 4; i += 1) {
    const house = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.35, 0.45),
      new THREE.MeshStandardMaterial({ color: '#e8e0d0', roughness: 0.8 }),
    );
    house.position.set((i % 2) * 0.7 - 0.35, 0.175, Math.floor(i / 2) * 0.6 - 0.3);
    newVillage.add(house);
  }
  const solarRoof = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.04, 0.5),
    new THREE.MeshStandardMaterial({ color: '#2a4060', metalness: 0.5 }),
  );
  solarRoof.position.set(0, 0.55, 0);
  newVillage.add(solarRoof);
  villageRoot.add(newVillage);

  const groundV = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 4),
    new THREE.MeshStandardMaterial({ color: '#7a8a68' }),
  );
  groundV.rotation.x = -Math.PI / 2;
  villageRoot.add(groundV);

  let themeDark = isDarkTheme();
  const resolveMode = (state: SanjiangState, viewKey?: string): 'sanjiangMap' | 'marshBlock' | 'village' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'sanjiangMap' || v === 'marshBlock' || v === 'village') return v;
    const m = strOf(state, 'sceneMode', 'sanjiangMap');
    return m === 'marshBlock' || m === 'village' ? m : 'sanjiangMap';
  };

  return {
    scene,
    exposure: 0.98,
    style: { bgTop: '#ddeaf2', bgBottom: '#f0f6fa' },
    theme: { dark: { bgTop: '#101820', bgBottom: '#182430', exposure: 0.8 } },
    cam: DEFAULT_CAM,
    cutOnPose: true,
    poseKey: (s) => `${resolveMode(s)}|${s.view}`,
    pose: (state, view) => {
      const mode = resolveMode(state, view);
      if (mode === 'marshBlock') {
        return { target: new THREE.Vector3(0, 0.7, 0), az: 35, el: 22, dist: 9 };
      }
      if (mode === 'village') {
        return { target: new THREE.Vector3(0, 0.25, 0), az: -20, el: 30, dist: 11 };
      }
      return poseAt(95, 34.5, terrain.sampleY, { az: -18, el: 48, dist: 20, yLift: 0.45 });
    },
    update(state, dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }

      const mode = resolveMode(state);
      mapRoot.visible = mode === 'sanjiangMap';
      blockRoot.visible = mode === 'marshBlock';
      villageRoot.visible = mode === 'village';
      blockRoot.scale.x = boolCut(state) ? 1 : 0.92;
      block.rotation.y = boolCut(state) ? 0.35 : 0.15;

      const melt = numOf(state, 'meltRate', 0.5);
      for (let i = 0; i < meltCount; i += 1) {
        const lon = 92 + (i % 10) * 0.45;
        const lat = 34.5 + Math.floor(i / 10) * 0.2;
        const { x, z } = lonLatToXZ(lon, lat);
        const t = (elapsed * (0.3 + melt * 0.8) + i * 0.05) % 1;
        meltArr[i * 3] = x + Math.sin(i) * 0.1;
        meltArr[i * 3 + 1] = terrain.sampleY(lon, lat) + 0.4 - t * (0.3 + melt * 0.5);
        meltArr[i * 3 + 2] = z;
      }
      meltPts.geometry.attributes.position.needsUpdate = true;
      (meltPts.material as THREE.PointsMaterial).opacity = 0.25 + melt * 0.6;

      const zone = strOf(state, 'parkZone', 'yangtze');
      mapRoot.children.forEach((c) => {
        if (c instanceof THREE.Mesh && c.geometry instanceof THREE.RingGeometry) {
          c.visible = !zone || c.userData.zone === zone || zone === 'all';
        }
      });

      const marshDepth = 0.55 + melt * 0.45;
      for (const w of waterPockets) {
        w.scale.y = marshDepth * (0.85 + Math.sin(elapsed * 2 + w.position.x) * 0.12);
        w.position.y = 0.42 - melt * 0.18 + (w.position.x % 0.2) * 0.08;
      }
    },
    labels(helper: World3DLabelHelper, state: SanjiangState, alpha: number) {
      const mode = resolveMode(state);
      if (mode === 'marshBlock') {
        helper.hand('marsh', '宽谷沼泽 · 草甸 → 地下水 → 多年冻土隔水层', helper.VW * 0.5, helper.VH * 0.07, {
          color: '#3a6a8a',
          size: 0.86,
          op: alpha,
        });
        const layers = ['草甸沼泽', '冰川补给带', '不透水冻土层'];
        layers.forEach((t, i) => {
          helper.hand(`ly-${i}`, t, helper.VW * 0.12, helper.VH * (0.22 + i * 0.12), { size: 0.78, op: alpha * 0.9 });
        });
        return;
      }
      if (mode === 'village') {
        helper.hand('vill', '传统牧场 ↔ 生态移民新村', helper.VW * 0.5, helper.VH * 0.07, { color: '#5a7a48', size: 0.85, op: alpha });
        return;
      }
      const year = numOf(state, 'expeditionYear', 1985);
      const exp = EXPEDITIONS[year] ?? EXPEDITIONS[1985];
      helper.hand('sj', `中华水塔 · ${year}年 ${exp.label}`, helper.VW * 0.5, helper.VH * 0.06, { color: '#2a6a9a', size: 0.87, op: alpha });
      tagLonLat(helper, 'exp', exp.label, exp.lon, exp.lat, terrain.sampleY, { key: '#e8c040', op: alpha }, 0.3);
      for (const p of PARKS) {
        tagLonLat(helper, p.key, p.name, p.lon, p.lat, terrain.sampleY, { op: alpha * 0.85, size: 0.76 }, 0.2);
      }
    },
    pick(raycaster, state, engine: LabEngine3DBridge<SanjiangState>) {
      if (resolveMode(state) !== 'sanjiangMap') return;
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const { lon, lat } = xzToLonLat(hit.point.x, hit.point.z);
      engine.pickAt3d?.(lon, lat, 'sanjiang');
    },
    hover(raycaster, state) {
      if (resolveMode(state) !== 'sanjiangMap') return true;
      return raycaster.intersectObject(terrain.mesh, false).length > 0;
    },
    dispose() {
      releaseWorldResources(scene);
      terrain.dispose();
      meltPts.geometry.dispose();
      (meltPts.material as THREE.Material).dispose();
      disposeObject3D(blockRoot);
      disposeObject3D(villageRoot);
    },
  };
}

function boolCut(state: SanjiangState): boolean {
  const v = state.cutActive;
  return typeof v === 'boolean' ? v : true;
}

export default createWorldSceneModule<SanjiangState>((host) => buildWorld(host));