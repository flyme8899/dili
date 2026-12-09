/**
 * `/north` 北方地区地形 + 华北平原麦田一年微缩（Pattern B · Batch A）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  buildLonLatTube,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  makeBoxBuilding,
  numOf,
  poseAt,
  strOf,
  tagLonLat,
  xzToLonLat,
} from './_helpersA';

export interface NorthState extends BaseLab3DState {
  sceneMode?: string;
  month?: number;
  soilLayer?: string;
  irrigationMode?: string;
  cityCompare?: string;
}

const NORTH_BOUNDS = { lon0: 108, lon1: 126, lat0: 32.5, lat1: 46 };

function inNorth(lon: number, lat: number): boolean {
  return lon >= NORTH_BOUNDS.lon0 && lon <= NORTH_BOUNDS.lon1 && lat >= NORTH_BOUNDS.lat0 && lat <= NORTH_BOUNDS.lat1;
}

function wheatFieldColor(month: number): string {
  if (month <= 2 || month === 12) return '#8a9a72';
  if (month >= 3 && month <= 4) return '#7faa55';
  if (month >= 5 && month <= 6) return '#c4b84a';
  if (month >= 7 && month <= 9) return '#b89838';
  return '#9a8a50';
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<NorthState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#fff0d0');
  const terrain = buildChinaTerrain({ tint: 'agri' });
  scene.add(terrain.root);

  const mapRoot = new THREE.Group();
  const fieldRoot = new THREE.Group();
  scene.add(mapRoot, fieldRoot);

  // 黑土 / 黄土示意贴片
  const soilMeshes: THREE.Mesh[] = [];
  const soilGeo = new THREE.BoxGeometry(1.1, 0.06, 1.1);
  const blackMat = new THREE.MeshStandardMaterial({ color: '#2a2218', roughness: 0.95 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: '#c4a060', roughness: 0.92 });
  for (const [lon, lat, kind] of [
    [125, 44, 'black'],
    [123, 46, 'black'],
    [115, 36, 'yellow'],
    [108, 38, 'loess'],
  ] as const) {
    const mesh = new THREE.Mesh(soilGeo, kind === 'black' ? blackMat : yellowMat);
    const { x, z } = lonLatToXZ(lon, lat);
    mesh.position.set(x, terrain.sampleY(lon, lat) + 0.06, z);
    mapRoot.add(mesh);
    soilMeshes.push(mesh);
  }

  const bohai = buildLonLatTube(
    [
      [117.5, 37],
      [119, 38.2],
      [120.5, 39],
      [122, 39.5],
    ],
    terrain.sampleY,
    { color: '#5a90b0', radius: 0.04, opacity: 0.85 },
    0.02,
  );
  mapRoot.add(bohai);

  // 麦田微缩沙盘
  const field = new THREE.Group();
  fieldRoot.add(field);
  field.position.set(8, 0, 2);

  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(9, 0.15, 7),
    new THREE.MeshStandardMaterial({ color: '#c8b888', roughness: 0.9 }),
  );
  ground.position.y = 0;
  ground.receiveShadow = true;
  field.add(ground);

  const cropMat = new THREE.MeshStandardMaterial({ color: wheatFieldColor(6), roughness: 0.88 });
  const crops: THREE.Mesh[] = [];
  for (let row = 0; row < 12; row += 1) {
    for (let col = 0; col < 16; col += 1) {
      const h = 0.08 + ((row * 7 + col * 3) % 5) * 0.04;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.35, h, 0.22), cropMat);
      m.position.set(-3.8 + col * 0.5, 0.08 + h / 2, -2.4 + row * 0.42);
      field.add(m);
      crops.push(m);
    }
  }

  const pivot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.8, 8),
    new THREE.MeshStandardMaterial({ color: '#8a98a8', metalness: 0.5 }),
  );
  pivot.position.set(2.8, 0.9, 0);
  field.add(pivot);
  const arm = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.05, 0.05),
    new THREE.MeshStandardMaterial({ color: '#9aa8b8', metalness: 0.45 }),
  );
  arm.position.set(1.6, 1.75, 0);
  field.add(arm);
  const sprinkler = new THREE.Group();
  sprinkler.position.set(0.6, 1.75, 0);
  field.add(sprinkler);
  const sprayGeo = new THREE.BufferGeometry();
  const sprayCount = 60;
  const sprayPos = new Float32Array(sprayCount * 3);
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
  const spray = new THREE.Points(
    sprayGeo,
    new THREE.PointsMaterial({ color: '#a8d8ff', size: 0.06, transparent: true, opacity: 0.65, depthWrite: false }),
  );
  field.add(spray);

  const dripLine = new THREE.Mesh(
    new THREE.BoxGeometry(6, 0.02, 0.04),
    new THREE.MeshStandardMaterial({ color: '#4a88c8', emissive: '#2a68a8', emissiveIntensity: 0.4 }),
  );
  dripLine.position.set(0, 0.12, 1.8);
  field.add(dripLine);

  const crackMat = new THREE.MeshStandardMaterial({ color: '#9a7a58', roughness: 0.95 });
  const cracks: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i += 1) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.8 + (i % 3) * 0.3, 0.02, 0.06), crackMat);
    c.position.set(-2 + (i % 4) * 1.4, 0.09, -1 + Math.floor(i / 4) * 2.2);
    c.rotation.y = (i % 2) * 0.4;
    field.add(c);
    cracks.push(c);
  }

  const barn = makeBoxBuilding(1.2, 0.9, 1.6, '#a85848');
  barn.position.set(-3.2, 0, -2.6);
  field.add(barn);

  let themeDark = isDarkTheme();
  let spinAngle = 0;
  const scrV = new THREE.Vector3();

  const resolveMode = (state: NorthState, viewKey?: string): 'northMap' | 'wheatField' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'wheatField') return 'wheatField';
    if (v === 'northMap') return 'northMap';
    return strOf(state, 'sceneMode', 'northMap') === 'wheatField' ? 'wheatField' : 'northMap';
  };

  const definition: ThemedWorld3DDefinition<NorthState> = {
    scene,
    exposure: 0.95,
    style: { bgTop: '#e0ead8', bgBottom: '#f2ebe0' },
    theme: { dark: { bgTop: '#101810', bgBottom: '#1a2018', exposure: 0.75 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      return `${resolveMode(state)}|${strOf(state, 'view', 'northMap')}|${numOf(state, 'month', 6)}`;
    },

    pose(state, viewKey) {
      const mode = resolveMode(state, viewKey);
      if (mode === 'wheatField') {
        return { target: new THREE.Vector3(8, 0.6, 2), az: 35, el: 28, dist: 9 };
      }
      return poseAt(118, 39, terrain.sampleY, { az: -32, el: 48, dist: 24 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      const mode = resolveMode(state);
      const inField = mode === 'wheatField';
      mapRoot.visible = !inField;
      fieldRoot.visible = inField;

      const month = Math.round(numOf(state, 'month', 6));
      cropMat.color.set(wheatFieldColor(month));

      const soil = strOf(state, 'soilLayer', 'all');
      blackMat.opacity = soil === 'black' || soil === 'all' ? 1 : 0.25;
      yellowMat.opacity = soil === 'yellow' || soil === 'loess' || soil === 'all' ? 1 : 0.25;
      blackMat.transparent = true;
      yellowMat.transparent = true;

      const irr = strOf(state, 'irrigationMode', 'none');
      pivot.visible = irr === 'pivot' || irr === 'all';
      arm.visible = pivot.visible;
      sprinkler.visible = pivot.visible;
      dripLine.visible = irr === 'drip' || irr === 'all';
      (spray.material as THREE.PointsMaterial).opacity = irr === 'pivot' || irr === 'all' ? 0.7 : 0.05;
      const springDrought = month >= 3 && month <= 5 && irr === 'none';
      for (const c of cracks) c.visible = springDrought;
      (ground.material as THREE.MeshStandardMaterial).color.set(springDrought ? '#c4a070' : '#c8b888');

      if (pivot.visible) {
        spinAngle += dt * (irr === 'pivot' ? 0.9 : 0.2);
        arm.rotation.y = spinAngle;
        sprinkler.position.x = 0.6 + Math.sin(spinAngle) * 1.2;
        const sp = sprayGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < sprayCount; i += 1) {
          const a = (i / sprayCount) * Math.PI * 0.6 + spinAngle;
          sp.setXYZ(i, sprinkler.position.x + Math.cos(a) * 0.6, 0.15 + Math.random() * 0.35, Math.sin(a) * 0.5);
        }
        sp.needsUpdate = true;
      }
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveMode(state);
      if (mode === 'wheatField') {
        const month = numOf(state, 'month', 6);
        const p = helper.scr(scrV.set(8, 1.8, 2));
        if (p) {
          helper.tag('wf', `华北平原 · ${month} 月农事`, p.x, p.y, { key: '#b89838', size: 0.92, op: alpha });
        }
        return;
      }
      tagLonLat(helper, 'ne', '东北黑土', 125, 44, terrain.sampleY, { key: '#2a2218', size: 0.82, op: alpha });
      tagLonLat(helper, 'hh', '华北平原', 115, 38, terrain.sampleY, { key: '#c4a060', size: 0.82, op: alpha });
      tagLonLat(helper, 'bo', '渤海黄海', 120, 38.5, terrain.sampleY, { key: '#5a90b0', size: 0.78, op: alpha }, 0.15);
    },

    pick(raycaster, state, engine: LabEngine3DBridge<NorthState>) {
      if (resolveMode(state) !== 'northMap') return;
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const lp = hit.point.clone();
      terrain.root.worldToLocal(lp);
      const { lon, lat } = xzToLonLat(lp.x, lp.z);
      if (!inNorth(lon, lat)) return;
      const cities: Array<{ key: string; lon: number; lat: number }> = [
        { key: 'qiqihaer', lon: 123.9, lat: 47.35 },
        { key: 'jinan', lon: 117.0, lat: 36.65 },
        { key: 'yanan', lon: 109.5, lat: 36.6 },
      ];
      let best = cities[1]!;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const city of cities) {
        const d = Math.hypot(city.lon - lon, city.lat - lat);
        if (d < bestDist) {
          bestDist = d;
          best = city;
        }
      }
      engine.patchState?.({ cityCompare: best.key });
      engine.pickAt3d?.(lon, lat, best.key);
    },

    dispose() {
      terrain.dispose();
      soilGeo.dispose();
      blackMat.dispose();
      yellowMat.dispose();
      cropMat.dispose();
      crackMat.dispose();
      sprayGeo.dispose();
      (spray.material as THREE.Material).dispose();
      disposeObject3D(mapRoot);
      disposeObject3D(fieldRoot);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<NorthState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;