/**
 * `/beijing` 北京地形 + 旧城中轴线 7.8km 沙盘（Pattern B · Batch A）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  buildLonLatTube,
  boolOf,
  clamp,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  makeBoxBuilding,
  numOf,
  poseAt,
  strOf,
  tagLonLat,
} from './_helpersA';

export interface BeijingState extends BaseLab3DState {
  sceneMode?: string;
  axisProgress?: number;
  selectedLandmark?: string;
  ringRoadLayer?: boolean;
  waterPolicy?: string;
}

const AXIS_LANDMARKS: ReadonlyArray<{
  key: string;
  name: string;
  lon: number;
  lat: number;
  color: string;
}> = [
  { key: 'bell', name: '钟鼓楼', lon: 116.39, lat: 39.94, color: '#8a6a48' },
  { key: 'jingshan', name: '景山', lon: 116.395, lat: 39.925, color: '#5a8a4a' },
  { key: 'palace', name: '故宫', lon: 116.397, lat: 39.916, color: '#c83838' },
  { key: 'tiananmen', name: '天安门', lon: 116.397, lat: 39.908, color: '#c83838' },
  { key: 'qianmen', name: '前门', lon: 116.398, lat: 39.898, color: '#a85848' },
  { key: 'yongding', name: '永定门', lon: 116.399, lat: 39.871, color: '#8a6848' },
];

const JM_CHANNEL: ReadonlyArray<readonly [number, number]> = [
  [116.15, 40.35],
  [116.22, 40.1],
  [116.28, 39.95],
  [116.35, 39.88],
];

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<BeijingState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#ffe8c8');
  const terrain = buildChinaTerrain({ tint: 'natural' });
  scene.add(terrain.root);

  const terrainDecor = new THREE.Group();
  const cityRoot = new THREE.Group();
  scene.add(terrainDecor, cityRoot);

  const water = buildLonLatTube(JM_CHANNEL, terrain.sampleY, {
    color: '#48a8d8',
    radius: 0.035,
    emissive: '#2888b8',
    emissiveIntensity: 0.55,
    opacity: 0.92,
  }, 0.05);
  terrainDecor.add(water);

  // 旧城凸字形沙盘（局部放大）
  const city = new THREE.Group();
  city.position.set(5.5, 0, -1);
  cityRoot.add(city);

  const pal = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 0.1, 4.0),
    new THREE.MeshStandardMaterial({ color: '#e8dcc8', roughness: 0.92 }),
  );
  pal.position.y = 0.05;
  city.add(pal);

  const southExt = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.1, 2.8),
    new THREE.MeshStandardMaterial({ color: '#e0d4c0', roughness: 0.92 }),
  );
  southExt.position.set(0.1, 0.05, 3.1);
  city.add(southExt);

  const axisLine = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.02, 6.8),
    new THREE.MeshStandardMaterial({ color: '#d8a840', emissive: '#c89828', emissiveIntensity: 0.6 }),
  );
  axisLine.position.set(-0.1, 0.12, 2.8);
  city.add(axisLine);

  const landmarks: THREE.Mesh[] = [];
  for (const lm of AXIS_LANDMARKS) {
    const h = lm.key === 'palace' ? 0.55 : lm.key === 'jingshan' ? 0.35 : 0.28;
    const b = makeBoxBuilding(lm.key === 'palace' ? 1.4 : 0.5, h, lm.key === 'palace' ? 1.0 : 0.45, lm.color, {
      emissive: lm.color,
      emissiveIntensity: 0.12,
    });
    const t = (lm.lat - 39.87) / (39.94 - 39.87);
    b.position.set(-0.1, 0, -0.6 + t * 6.8);
    b.userData.landmarkKey = lm.key;
    city.add(b);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(lm.key === 'palace' ? 0.95 : 0.34, 0.16, 4),
      new THREE.MeshStandardMaterial({ color: lm.key === 'palace' ? '#8a3030' : '#3e4650', roughness: 0.7 }),
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.set(b.position.x, h + 0.14, b.position.z);
    city.add(roof);
    landmarks.push(b);
  }

  const ring2 = new THREE.Mesh(
    new THREE.TorusGeometry(2.8, 0.03, 6, 48),
    new THREE.MeshStandardMaterial({ color: '#88a8c8', emissive: '#4878a8', emissiveIntensity: 0.35, transparent: true, opacity: 0.85 }),
  );
  ring2.rotation.x = Math.PI / 2;
  ring2.position.set(0.2, 0.14, 1.2);
  city.add(ring2);

  const walker = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 12, 10),
    new THREE.MeshStandardMaterial({ color: '#f0e040', emissive: '#e0c020', emissiveIntensity: 0.85 }),
  );
  walker.position.set(-0.1, 0.25, -0.6);
  city.add(walker);

  let themeDark = isDarkTheme();
  let axisT = 0;
  const scrV = new THREE.Vector3();
  const jmLon = 116.25;
  const jmLat = 40.1;
  const { x: jmX, z: jmZ } = lonLatToXZ(jmLon, jmLat);
  const resolveMode = (state: BeijingState, viewKey?: string): 'terrain' | 'oldCity' | 'axisWalk' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'oldCity' || v === 'axisWalk' || v === 'terrain') return v;
    const m = strOf(state, 'sceneMode', 'terrain');
    return m === 'oldCity' || m === 'axisWalk' ? m : 'terrain';
  };

  const definition: ThemedWorld3DDefinition<BeijingState> = {
    scene,
    exposure: 0.96,
    style: { bgTop: '#f0e4d0', bgBottom: '#faf4ea' },
    theme: { dark: { bgTop: '#1a1814', bgBottom: '#242018', exposure: 0.76 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      const mode = resolveMode(state);
      const landmark = mode === 'oldCity' || mode === 'axisWalk' ? strOf(state, 'selectedLandmark', '') : '';
      return `${mode}|${strOf(state, 'view', 'terrain')}|${landmark}`;
    },

    pose(state, viewKey) {
      const mode = resolveMode(state, viewKey);
      if (mode === 'oldCity' || mode === 'axisWalk') {
        return { target: new THREE.Vector3(5.5, 0.4, -0.2), az: mode === 'axisWalk' ? 14 : 0, el: mode === 'axisWalk' ? 28 : 38, dist: mode === 'axisWalk' ? 8.2 : 9.5 };
      }
      return poseAt(116.4, 40.2, terrain.sampleY, { az: -45, el: 42, dist: 14 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      const mode = resolveMode(state);
      const inCity = mode === 'oldCity' || mode === 'axisWalk';
      terrainDecor.visible = !inCity;
      cityRoot.visible = inCity;

      ring2.visible = boolOf(state, 'ringRoadLayer', true);

      axisT = Math.max(0, Math.min(1, numOf(state, 'axisProgress', 0)));
      walker.position.z = -0.6 + axisT * 6.8;
      const litCount = Math.floor(axisT * AXIS_LANDMARKS.length);
      const selected = strOf(state, 'selectedLandmark', '');
      for (let i = 0; i < landmarks.length; i += 1) {
        const lm = AXIS_LANDMARKS[i];
        const mat = landmarks[i].material as THREE.MeshStandardMaterial;
        const active = i <= litCount || lm.key === selected;
        mat.emissiveIntensity = active ? 0.55 : 0.08;
        landmarks[i].scale.y = active ? 1.08 : 1;
      }

      // 引水渠流动高光
      water.rotation.y += dt * 0.05;
      void dt;
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveMode(state);
      if (mode === 'oldCity' || mode === 'axisWalk') {
        const sel = strOf(state, 'selectedLandmark', '');
        const lm = AXIS_LANDMARKS.find((l) => l.key === sel) ?? AXIS_LANDMARKS[Math.min(AXIS_LANDMARKS.length - 1, Math.floor(axisT * AXIS_LANDMARKS.length))];
        const p = helper.scr(scrV.set(5.5, 1.2, -1 + walker.position.z));
        if (p && lm) {
          helper.tag('axis', `中轴线 · ${lm.name}`, p.x, p.y, { key: lm.color, size: 0.92, op: alpha });
        }
        const note = helper.scr(scrV.set(7.5, 0.8, 2));
        if (note) helper.hand('tu', '凸字形旧城格局', note.x, note.y, { color: '#c89828', size: 0.82, op: alpha });
        return;
      }
      tagLonLat(helper, 'bj', '北京', 116.4, 39.9, terrain.sampleY, { key: '#c83838', size: 0.9, op: alpha });
      tagLonLat(helper, 'ym', '燕山', 116.5, 40.5, terrain.sampleY, { size: 0.78, op: alpha });
      tagLonLat(helper, 'th', '太行山', 115.2, 39.8, terrain.sampleY, { size: 0.78, op: alpha });
      const wp = helper.scr(scrV.set(jmX, terrain.sampleY(jmLon, jmLat) + 0.3, jmZ));
      if (wp) helper.hand('jm', '京密引水渠', wp.x, wp.y, { color: '#48a8d8', size: 0.8, op: alpha });
    },

    pick(raycaster, state, engine: LabEngine3DBridge<BeijingState>) {
      if (resolveMode(state) === 'terrain') return;
      const hit = raycaster.intersectObjects([...landmarks, axisLine], false)[0];
      if (!hit) return;
      const key = String((hit.object as THREE.Mesh).userData.landmarkKey ?? '');
      if (key) {
        const lm = AXIS_LANDMARKS.find((l) => l.key === key);
        if (lm) {
          const t = clamp((lm.lat - 39.87) / (39.94 - 39.87), 0, 1);
          engine.patchState?.({ selectedLandmark: key, axisProgress: t });
          engine.pickAt3d?.(lm.lon, lm.lat, key);
        }
        return;
      }
      const local = hit.point.clone();
      city.worldToLocal(local);
      const t = clamp((local.z + 0.6) / 6.8, 0, 1);
      const lat = 39.87 + t * (39.94 - 39.87);
      const near = AXIS_LANDMARKS.reduce((best, item) =>
        Math.abs(item.lat - lat) < Math.abs(best.lat - lat) ? item : best,
      );
      engine.patchState?.({ axisProgress: t, selectedLandmark: near.key });
      engine.pickAt3d?.(116.397, lat, near.key);
    },

    dispose() {
      terrain.dispose();
      disposeObject3D(terrainDecor);
      disposeObject3D(cityRoot);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<BeijingState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;