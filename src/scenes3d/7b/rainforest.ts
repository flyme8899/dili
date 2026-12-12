/**
 * `/rainforest` 星空地球·巴西地形·雨林垂直剖面（Pattern B · Wave 2-C）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { lonLatToVec3 } from '@/components/three/globeUtils';
import { smoothstep } from '@/components/three/terrainUtils';
import {
  BRAZIL_BOX,
  BRAZIL_OUTLINE,
  DEFAULT_CAM,
  addWorldLights,
  brazilHeight,
  buildGlobeEarth,
  buildGlobePatch,
  buildLonLatTubeRegion,
  buildRegionTerrain,
  buildStarPoints,
  disposeObject3D,
  boolOf,
  isDarkTheme,
  lonLatToXZ,
  numOf,
  poseAtRegion,
  strOf,
  tagLonLatRegion,
} from './_helpersC';

export interface RainforestState extends BaseLab3DState {
  sceneMode?: string;
  canopyHeight?: number;
  deforestYear?: number;
  cropMetric?: string;
}

const EARTH_R = 1.48;

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<RainforestState> {
  const scene = new THREE.Scene();
  const earthRoot = new THREE.Group();
  const brazilRoot = new THREE.Group();
  const canopyRoot = new THREE.Group();
  scene.add(earthRoot, brazilRoot, canopyRoot);
  brazilRoot.visible = false;
  canopyRoot.visible = false;
  canopyRoot.position.set(7.5, 0, -0.5);

  earthRoot.add(buildStarPoints(360, 36, 52));
  const globe = buildGlobeEarth(host, EARTH_R);
  earthRoot.add(globe.group);
  const brGlow = buildGlobePatch(EARTH_R, BRAZIL_OUTLINE, '#38a050', 0.34);
  // 挂到旋转地球节点下，随地球一起自转（以前挂 earthRoot 且经纬范围错位，巴西落到北太平洋）
  globe.earth.add(brGlow);

  const lights = addWorldLights(scene, '#a8c8e0');
  const canopyAmbient = new THREE.AmbientLight('#203040', 0.32);
  scene.add(canopyAmbient);
  if (host.software) {
    lights.key.intensity = 1.85;
    lights.hemi.intensity = 1.15;
    lights.fill.intensity = 0.75;
    canopyAmbient.color.set('#f4efe4');
    canopyAmbient.intensity = 0.72;
  } else {
    lights.key.intensity = 0.55;
  }
  const terrain = buildRegionTerrain(BRAZIL_BOX, brazilHeight, 'brazil');
  brazilRoot.add(terrain.root);

  const amazonPath: ReadonlyArray<readonly [number, number]> = [
    [-70, -3],
    [-60, -2],
    [-55, -3],
    [-52, -5],
    [-50, -2],
  ];
  brazilRoot.add(
    buildLonLatTubeRegion(BRAZIL_BOX, amazonPath, terrain.sampleY, {
      color: '#3080a8',
      radius: 0.06,
      emissive: '#1060a0',
      emissiveIntensity: 0.4,
    }),
  );

  const deforestPatches: THREE.Mesh[] = [];
  for (let i = 0; i < 24; i += 1) {
    const patch = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.03, 0.35),
      new THREE.MeshStandardMaterial({ color: '#8a7058', roughness: 0.95 }),
    );
    const lon = -62 + (i % 6) * 2.2;
    const lat = -12 - Math.floor(i / 6) * 2.5;
    const { x, z } = lonLatToXZ(BRAZIL_BOX, lon, lat);
    patch.position.set(x, terrain.sampleY(lon, lat) + 0.05, z);
    patch.userData.spawnYear = 1980 + i * 1.8;
    brazilRoot.add(patch);
    deforestPatches.push(patch);
  }

  const road = buildLonLatTubeRegion(
    BRAZIL_BOX,
    [
      [-58, -10],
      [-55, -8],
      [-52, -5],
      [-50, -3],
    ],
    terrain.sampleY,
    { color: '#6a6058', radius: 0.025, emissive: '#403830', emissiveIntensity: 0.2 },
  );
  brazilRoot.add(road);

  const canopy = new THREE.Group();
  canopyRoot.add(canopy);
  const layers = [
    { name: '乔木层', y: 4.2, color: '#1a4828', h: 0.55 },
    { name: '树冠层', y: 3.2, color: '#2a6838', h: 0.45 },
    { name: '灌木层', y: 1.6, color: '#3a7848', h: 0.4 },
    { name: '地表', y: 0.35, color: '#4a5838', h: 0.28 },
  ];
  const layerMeshes: THREE.Mesh[] = [];
  for (const L of layers) {
    // 分层画在剖面上，不再用几块横板把林子盖住
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.04, 0.04),
      new THREE.MeshStandardMaterial({ color: L.color, roughness: 0.8 }),
    );
    band.position.set(-2.2, L.y, 0);
    band.visible = false;
    band.userData.layerName = L.name;
    canopy.add(band);
    layerMeshes.push(band);
  }
  const trunkGeo = new THREE.CylinderGeometry(0.045, 0.07, 1, 6);
  const crownGeo = new THREE.ConeGeometry(0.55, 0.7, 8);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6a4632', roughness: 0.9 });
  const crownMat = new THREE.MeshStandardMaterial({ color: '#1c6a34', roughness: 0.82 });
  const crownDeep = new THREE.MeshStandardMaterial({ color: '#145428', roughness: 0.84 });
  for (let i = 0; i < 16; i += 1) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const height = 1.5 + (i % 5) * 0.5;
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.scale.y = height;
    trunk.position.y = height / 2;
    const lower = new THREE.Mesh(crownGeo, crownDeep);
    lower.position.y = height * 0.72;
    lower.scale.set(1.15, 0.85, 1.15);
    const upper = new THREE.Mesh(crownGeo, crownMat);
    upper.position.y = height * 0.95;
    upper.scale.set(0.75, 0.7, 0.75);
    tree.add(trunk, lower, upper);
    tree.position.set(-0.6 + col * 1.15, 0.08, -1.6 + row * 1.15);
    canopy.add(tree);
  }

  const beamGeo = new THREE.CylinderGeometry(0.15, 0.4, 4.5, 8, 1, true);
  const beamMat = new THREE.MeshStandardMaterial({
    color: '#fff8c0',
    emissive: '#ffe080',
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0.8, 2.5, 0.5);
  canopy.add(beam);

  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(6, 0.1, 6),
    new THREE.MeshStandardMaterial({ color: '#2a2818' }),
  );
  floor.position.y = 0.05;
  if (host.software) (floor.material as THREE.MeshStandardMaterial).color.set('#5d7348');
  canopy.add(floor);

  let themeDark = isDarkTheme();
  const labelVec = new THREE.Vector3();
  const globeLabelVec = new THREE.Vector3();
  let earthSpin = 0;
  const resolveMode = (state: RainforestState, viewKey?: string): 'earth' | 'brazil' | 'canopy' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'earth' || v === 'brazil' || v === 'canopy') return v;
    const m = strOf(state, 'sceneMode', 'earth');
    return m === 'brazil' || m === 'canopy' ? m : 'earth';
  };

  const definition: ThemedWorld3DDefinition<RainforestState> = {
    scene,
    exposure: 0.9,
    style: host.software
      ? { bgTop: '#6e94aa', bgBottom: '#d7e3d6' }
      : { bgTop: '#081018', bgBottom: '#142030' },
    theme: { dark: { bgTop: '#040810', bgBottom: '#0c1820', exposure: 0.68 } },
    cam: { ...DEFAULT_CAM, dist: [3, 45] as const, far: 100 },

    poseKey(state) {
      return `${resolveMode(state)}|${strOf(state, 'view', '')}`;
    },

    pose(state, viewKey) {
      const mode = resolveMode(state, viewKey);
      if (mode === 'canopy') {
        return { target: new THREE.Vector3(7.5, 2.4, 0), az: 20, el: 24, dist: 13 };
      }
      if (mode === 'brazil') {
        return poseAtRegion(BRAZIL_BOX, -58, -12, terrain.sampleY, { az: -25, el: 44, dist: 22 });
      }
      return { target: new THREE.Vector3(0, 0, 0), az: 35, el: -10, dist: 4.4 };
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }

      const mode = resolveMode(state);
      earthRoot.visible = mode === 'earth';
      brazilRoot.visible = mode === 'brazil';
      canopyRoot.visible = mode === 'canopy';

      if (boolOf(state, 'spin', false)) earthSpin += dt * 0.07;
      globe.earth.rotation.y = earthSpin;

      const year = numOf(state, 'deforestYear', 2000);
      for (const p of deforestPatches) {
        const y0 = p.userData.spawnYear as number;
        p.visible = year >= y0;
        p.scale.setScalar(smoothstep(y0, y0 + 4, year));
      }

      const probeH = numOf(state, 'canopyHeight', 2.5);
      for (const slab of layerMeshes) {
        const y = slab.position.y;
        const lit = Math.abs(y - probeH) < 1.1;
        (slab.material as THREE.MeshStandardMaterial).emissive.set(lit ? '#60a060' : '#000000');
        (slab.material as THREE.MeshStandardMaterial).emissiveIntensity = lit ? 0.35 : 0;
      }
      beamMat.opacity = 0.15 + smoothstep(3, 4.5, probeH) * 0.25;
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveMode(state);
      if (mode === 'canopy') {
        const p = helper.scr(labelVec.set(7.5, 4.5, -0.5));
        if (p) helper.tag('can', '雨林垂直分层', p.x, p.y, { key: '#2a6838', op: alpha });
        return;
      }
      if (mode === 'earth') {
        lonLatToVec3(-55, -10, globeLabelVec, EARTH_R * 1.05);
        const v = globeLabelVec;
        globe.earth.localToWorld(v);
        const p = helper.scr(v);
        if (p) helper.tag('br', '巴西', p.x, p.y, { key: '#38a050', op: alpha });
        return;
      }
      tagLonLatRegion(helper, BRAZIL_BOX, 'amz', '亚马孙河', -58, -3, terrain.sampleY, { key: '#3080a8', size: 0.82, op: alpha });
      const p = helper.scr(labelVec.set(0, terrain.sampleY(-55, -12) + 0.8, 0));
      if (p && numOf(state, 'deforestYear', 2000) > 1990) {
        helper.tag('def', `毁林 ${Math.round(numOf(state, 'deforestYear', 2000))}`, p.x, p.y, { key: '#8a7058', size: 0.75, op: alpha });
      }
    },

    pick(raycaster, state, engine: LabEngine3DBridge<RainforestState>) {
      if (resolveMode(state) !== 'brazil') return;
      const hit = raycaster.intersectObjects(deforestPatches, false)[0];
      if (hit) engine.patchState?.({ deforestYear: (hit.object.userData.spawnYear as number) + 2 });
    },

    dispose() {
      globe.dispose();
      terrain.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      disposeObject3D(earthRoot);
      disposeObject3D(brazilRoot);
      disposeObject3D(canopyRoot);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<RainforestState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;