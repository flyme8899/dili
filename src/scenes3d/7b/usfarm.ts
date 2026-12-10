/**
 * `/usfarm` 星空地球 + 美国农业带 + 玉米带农场微缩（Pattern B · Wave 2-C）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { lonLatToVec3 } from '@/components/three/globeUtils';
import {
  USA_BOX,
  USA_OUTLINE,
  DEFAULT_CAM,
  addWorldLights,
  usaHeight,
  buildGlobeEarth,
  buildGlobePatch,
  buildLonLatTubeRegion,
  buildRegionTerrain,
  buildStarPoints,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  makeBoxBuilding,
  numOf,
  boolOf,
  poseAtRegion,
  strOf,
  tagLonLatRegion,
} from './_helpersC';

export interface UsfarmState extends BaseLab3DState {
  sceneMode?: string;
  month?: number;
  selectedBelt?: string;
  dragCrop?: string;
  sectionLat?: number;
}

const EARTH_R = 1.5;

const BELT_COLORS: Record<string, string> = {
  corn: '#e8c838',
  wheat: '#d8b858',
  dairy: '#8ad878',
  cotton: '#f0f0e8',
  citrus: '#f0a030',
};

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<UsfarmState> {
  const scene = new THREE.Scene();
  const earthRoot = new THREE.Group();
  const usaRoot = new THREE.Group();
  const farmRoot = new THREE.Group();
  scene.add(earthRoot, usaRoot, farmRoot);
  usaRoot.visible = false;
  farmRoot.visible = false;
  farmRoot.position.set(9, 0, 0.5);

  const stars = buildStarPoints(380, 38, 55);
  earthRoot.add(stars);
  const globe = buildGlobeEarth(host, EARTH_R);
  earthRoot.add(globe.group);

  const usaHighlight = buildGlobePatch(EARTH_R, USA_OUTLINE, '#60a878', 0.3);
  // 挂到旋转地球节点下，随地球一起自转（以前挂 earthRoot，地球一转高亮就漂移）
  globe.earth.add(usaHighlight);

  const ak = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#80b0d8', emissive: '#4080a8', emissiveIntensity: 0.6 }),
  );
  lonLatToVec3(-150, 64, ak.position, EARTH_R * 1.02);
  globe.earth.add(ak);
  const hi = ak.clone();
  lonLatToVec3(-157, 21, hi.position, EARTH_R * 1.02);
  globe.earth.add(hi);

  const lights = addWorldLights(scene, '#b0c8e8');
  const amb = new THREE.AmbientLight('#304060', 0.35);
  scene.add(amb);
  if (host.software) {
    lights.key.intensity = 1.85;
    lights.hemi.intensity = 1.15;
    lights.fill.intensity = 0.75;
    amb.color.set('#f4efe4');
    amb.intensity = 0.72;
  } else {
    lights.key.intensity = 0.55;
  }
  const terrain = buildRegionTerrain(USA_BOX, usaHeight, 'usa');
  usaRoot.add(terrain.root);

  const lakesPath: ReadonlyArray<readonly [number, number]> = [
    [-87, 46],
    [-84, 44],
    [-81, 43],
    [-79, 42.5],
  ];
  usaRoot.add(
    buildLonLatTubeRegion(USA_BOX, lakesPath, terrain.sampleY, {
      color: '#4a90c0',
      radius: 0.08,
      opacity: 0.85,
      emissive: '#2060a0',
      emissiveIntensity: 0.3,
    }),
  );
  const missPath: ReadonlyArray<readonly [number, number]> = [
    [-91, 48],
    [-91, 42],
    [-91, 36],
    [-90, 32],
    [-89, 29],
  ];
  usaRoot.add(
    buildLonLatTubeRegion(USA_BOX, missPath, terrain.sampleY, {
      color: '#5098c8',
      radius: 0.05,
      emissive: '#3078a8',
      emissiveIntensity: 0.35,
    }),
  );

  const beltMeshes: THREE.Mesh[] = [];
  const belts: ReadonlyArray<{ key: string; lon: number; lat: number }> = [
    { key: 'corn', lon: -93, lat: 41 },
    { key: 'wheat', lon: -102, lat: 39 },
    { key: 'dairy', lon: -88, lat: 44 },
    { key: 'cotton', lon: -100, lat: 33 },
    { key: 'citrus', lon: -81, lat: 28 },
  ];
  for (const b of belts) {
    const patch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.04, 20),
      new THREE.MeshStandardMaterial({
        color: BELT_COLORS[b.key],
        emissive: BELT_COLORS[b.key],
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.75,
      }),
    );
    const { x, z } = lonLatToXZ(USA_BOX, b.lon, b.lat);
    patch.position.set(x, terrain.sampleY(b.lon, b.lat) + 0.06, z);
    usaRoot.add(patch);
    beltMeshes.push(patch);
    patch.userData.beltKey = b.key;
  }

  const sliceDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(USA_BOX.worldW * 1.05, 1.8),
    new THREE.MeshStandardMaterial({ color: '#88c0e8', transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }),
  );
  usaRoot.add(sliceDisc);

  const field = new THREE.Group();
  farmRoot.add(field);
  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(9, 0.12, 7),
    new THREE.MeshStandardMaterial({ color: '#3a6830', roughness: 0.9 }),
  );
  ground.receiveShadow = true;
  field.add(ground);

  const stalkMat = new THREE.MeshStandardMaterial({ color: '#3f8a32', roughness: 0.8 });
  const cropMat = stalkMat;
  const earMat = new THREE.MeshStandardMaterial({ color: '#e2c04a', roughness: 0.7 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#4ea03a', roughness: 0.75, side: THREE.DoubleSide });
  const stalkGeo = new THREE.CylinderGeometry(0.025, 0.04, 1, 5);
  const earGeo = new THREE.CylinderGeometry(0.035, 0.04, 0.16, 6);
  const leafGeo = new THREE.PlaneGeometry(0.22, 0.08);
  for (let row = 0; row < 11; row += 1) {
    for (let col = 0; col < 16; col += 1) {
      const h = 0.7 + ((row * 3 + col) % 4) * 0.08;
      const plant = new THREE.Group();
      const stalk = new THREE.Mesh(stalkGeo, stalkMat);
      stalk.scale.y = h;
      stalk.position.y = h / 2;
      const ear = new THREE.Mesh(earGeo, earMat);
      ear.position.set(0.04, h * 0.62, 0);
      ear.rotation.z = 0.5;
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.position.set(0.06, h * 0.45, 0);
      leaf.rotation.z = -0.6;
      plant.add(stalk, ear, leaf);
      plant.position.set(-3.6 + col * 0.42, 0.06, -2.2 + row * 0.42);
      field.add(plant);
    }
  }

  const pivot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8),
    new THREE.MeshStandardMaterial({ color: '#98a8b8', metalness: 0.5 }),
  );
  pivot.position.set(3.2, 1.1, 0.5);
  field.add(pivot);
  const arm = new THREE.Mesh(
    new THREE.BoxGeometry(3.5, 0.06, 0.06),
    new THREE.MeshStandardMaterial({ color: '#a8b8c8', metalness: 0.45 }),
  );
  arm.position.set(1.6, 2.15, 0.5);
  field.add(arm);

  const silo = makeBoxBuilding(0.7, 1.8, 0.7, '#d0d8e0', { emissive: '#8090a8', emissiveIntensity: 0.15 });
  silo.position.set(-3.5, 0, -2.5);
  field.add(silo);
  const barn = makeBoxBuilding(1.6, 1, 2.2, '#a05040');
  barn.position.set(-3.8, 0, 2);
  field.add(barn);

  let themeDark = isDarkTheme();
  const labelVec = new THREE.Vector3();
  const globeLabelVec = new THREE.Vector3();
  let spin = 0;
  let earthSpin = 0;
  const resolveMode = (state: UsfarmState, viewKey?: string): 'earth' | 'usa' | 'farm' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'earth' || v === 'farm') return v;
    if (v === 'usa' || v === 'slice') return 'usa';
    const m = strOf(state, 'sceneMode', 'earth');
    return m === 'usa' || m === 'farm' ? m : 'earth';
  };

  const definition: ThemedWorld3DDefinition<UsfarmState> = {
    scene,
    exposure: 0.92,
    style: { bgTop: '#0a1020', bgBottom: '#1a2840' },
    theme: { dark: { bgTop: '#050810', bgBottom: '#101828', exposure: 0.7 } },
    cam: { ...DEFAULT_CAM, dist: [3, 48] as const, far: 120 },

    poseKey(state) {
      return `${resolveMode(state)}|${strOf(state, 'view', '')}`;
    },

    pose(state, viewKey) {
      const mode = resolveMode(state, viewKey);
      if (mode === 'farm') {
        return { target: new THREE.Vector3(9, 0.8, 0.5), az: 32, el: 28, dist: 10 };
      }
      if (mode === 'usa') {
        return poseAtRegion(USA_BOX, -96, 39, terrain.sampleY, { az: -28, el: 46, dist: 24 });
      }
      return { target: new THREE.Vector3(0, 0, 0), az: -5, el: 32, dist: 4.5 };
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }

      const mode = resolveMode(state);
      earthRoot.visible = mode === 'earth';
      usaRoot.visible = mode === 'usa';
      farmRoot.visible = mode === 'farm';

      if (boolOf(state, 'spin', false)) earthSpin += dt * 0.08;
      globe.earth.rotation.y = earthSpin;

      const month = Math.max(1, Math.min(12, Math.round(numOf(state, 'month', 7))));
      if (mode === 'farm') {
        const growing = month >= 4 && month <= 9;
        cropMat.color.set(growing ? '#4a8838' : '#b89838');
        spin += dt * (month >= 6 && month <= 8 ? 0.5 : 0.1);
        arm.rotation.y = spin;
      }

      const sel = strOf(state, 'selectedBelt', 'all');
      for (const m of beltMeshes) {
        const key = m.userData.beltKey as string;
        const on = sel === 'all' || sel === key;
        (m.material as THREE.MeshStandardMaterial).opacity = on ? 0.85 : 0.2;
        (m.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 0.45 : 0.1;
      }

      const secLat = numOf(state, 'sectionLat', 40);
      const { z } = lonLatToXZ(USA_BOX, -95, secLat);
      sliceDisc.position.set(0, 0.9, z);
      const view = strOf(state, 'view', '');
      sliceDisc.visible = mode === 'usa' && (view === 'slice' || state.step === 1);
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveMode(state);
      if (mode === 'farm') {
        const p = helper.scr(labelVec.set(9, 1.6, 0.5));
        if (p) helper.tag('cf', `玉米带 · ${Math.round(numOf(state, 'month', 7))} 月`, p.x, p.y, { key: '#e8c838', op: alpha });
        return;
      }
      if (mode === 'earth') {
        lonLatToVec3(-95, 38, globeLabelVec, EARTH_R * 1.05);
        const v = globeLabelVec;
        globe.earth.localToWorld(v);
        const p = helper.scr(v);
        if (p) helper.tag('us', '美国本土', p.x, p.y, { key: '#60a878', size: 0.85, op: alpha });
        return;
      }
      tagLonLatRegion(helper, USA_BOX, 'lake', '五大湖', -84, 44, terrain.sampleY, { key: '#4a90c0', size: 0.8, op: alpha });
      tagLonLatRegion(helper, USA_BOX, 'miss', '密西西比河', -91, 35, terrain.sampleY, { key: '#5098c8', size: 0.78, op: alpha });
    },

    pick(raycaster, state, engine: LabEngine3DBridge<UsfarmState>) {
      if (resolveMode(state) !== 'usa') return;
      for (const m of beltMeshes) {
        const hit = raycaster.intersectObject(m, false)[0];
        if (hit) {
          engine.patchState?.({ selectedBelt: m.userData.beltKey as string });
          return;
        }
      }
    },

    dispose() {
      stars.geometry.dispose();
      (stars.material as THREE.Material).dispose();
      globe.dispose();
      terrain.dispose();
      disposeObject3D(earthRoot);
      disposeObject3D(usaRoot);
      disposeObject3D(farmRoot);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<UsfarmState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;