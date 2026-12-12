/**
 * `/australia` 澳大利亚地形剖面 + 混合农场微缩（Pattern B · Wave 2-C）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  AU_BOX,
  DEFAULT_CAM,
  addWorldLights,
  australiaHeight,
  buildLonLatTubeRegion,
  buildRegionTerrain,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  makeBoxBuilding,
  numOf,
  poseAtRegion,
  strOf,
  tagLonLatRegion,
} from './_helpersC';

export interface AustraliaState extends BaseLab3DState {
  sceneMode?: string;
  sectionLat?: number;
  month?: number;
  showRainfall?: boolean;
  sheepBelt?: string;
  animalId?: string;
  mineLayer?: string;
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<AustraliaState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#fff4d8');
  const terrain = buildRegionTerrain(AU_BOX, australiaHeight, 'au');
  scene.add(terrain.root);

  const mapRoot = new THREE.Group();
  const farmRoot = new THREE.Group();
  scene.add(mapRoot, farmRoot);
  farmRoot.position.set(8.5, 0, 1.5);
  farmRoot.visible = false;

  // 纬线剖面：沿东西向展开的竖直切面（宽 = 沙盘宽，高 1.6），z 随剖面纬度变化
  const slicePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(AU_BOX.worldW * 1.05, 1.6),
    new THREE.MeshStandardMaterial({ color: '#a8d0e8', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
  );
  mapRoot.add(slicePlane);
  updateSliceAtLat(-25);

  const rainRings: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i += 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.2 + i * 1.4, 0.04, 6, 48),
      new THREE.MeshStandardMaterial({
        color: i < 2 ? '#4a88c8' : '#c4a858',
        transparent: true,
        opacity: 0.45,
        emissive: '#3060a0',
        emissiveIntensity: 0.25,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = terrain.sampleY(135, -30) + 0.08;
    mapRoot.add(ring);
    rainRings.push(ring);
  }

  const minePath: ReadonlyArray<readonly [number, number]> = [
    [118, -22],
    [122, -24],
    [128, -26],
    [134, -28],
    [140, -30],
  ];
  mapRoot.add(
    buildLonLatTubeRegion(AU_BOX, minePath, terrain.sampleY, {
      color: '#c87840',
      radius: 0.03,
      emissive: '#a05020',
      emissiveIntensity: 0.5,
    }),
  );
  const port = makeBoxBuilding(0.35, 0.5, 0.6, '#6a8098', { emissive: '#406080', emissiveIntensity: 0.3 });
  const rooMat = new THREE.MeshStandardMaterial({ color: '#8a5a32', roughness: 0.82 });
  const addRoo = (lon: number, lat: number): void => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.12), rooMat);
    body.position.y = 0.22;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.045), rooMat);
    tail.position.set(-0.2, 0.16, 0);
    tail.rotation.z = 0.45;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), rooMat);
    head.position.set(0.12, 0.34, 0);
    g.add(body, tail, head);
    const p = lonLatToXZ(AU_BOX, lon, lat);
    g.position.set(p.x, terrain.sampleY(lon, lat), p.z);
    mapRoot.add(g);
  };
  addRoo(145.5, -33.5);
  addRoo(138, -34);
  const { x: px, z: pz } = lonLatToXZ(AU_BOX, 133, -32);
  port.position.set(px, terrain.sampleY(133, -32), pz);
  mapRoot.add(port);

  const field = new THREE.Group();
  farmRoot.add(field);
  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(7.5, 0.1, 6),
    new THREE.MeshStandardMaterial({ color: '#b8a870', roughness: 0.92 }),
  );
  ground.receiveShadow = true;
  field.add(ground);

  const wheatMat = new THREE.MeshStandardMaterial({ color: '#c8b848' });
  const sheepMat = new THREE.MeshStandardMaterial({ color: '#e8e4d8' });
  const crops: THREE.Mesh[] = [];
  for (let i = 0; i < 20; i += 1) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.25), wheatMat);
    w.position.set(-2.5 + (i % 5) * 1.1, 0.08, -1.8 + Math.floor(i / 5) * 0.9);
    field.add(w);
    crops.push(w);
  }
  const sheep: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i += 1) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), sheepMat);
    s.position.set(1.2 + (i % 4) * 0.5, 0.14, 0.5 + Math.floor(i / 4) * 0.6);
    field.add(s);
    sheep.push(s);
  }
  const shed = makeBoxBuilding(1.4, 0.7, 1, '#a85848');
  shed.position.set(-2.8, 0, 2);
  field.add(shed);
  const combine = makeBoxBuilding(0.9, 0.45, 0.55, '#d85030', { emissive: '#802010', emissiveIntensity: 0.2 });
  combine.position.set(1.5, 0, -1.8);
  field.add(combine);

  let themeDark = isDarkTheme();
  const labelVec = new THREE.Vector3();

  function updateSliceAtLat(lat: number): void {
    const { z } = lonLatToXZ(AU_BOX, 135, lat);
    slicePlane.position.set(0, 0.85, z);
  }

  const resolveMode = (state: AustraliaState, viewKey?: string): 'continent' | 'farm' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'farm') return 'farm';
    if (v === 'continent' || v === 'slice') return 'continent';
    return strOf(state, 'sceneMode', 'continent') === 'farm' ? 'farm' : 'continent';
  };

  const definition: ThemedWorld3DDefinition<AustraliaState> = {
    scene,
    exposure: 1.0,
    style: { bgTop: '#e8f0f8', bgBottom: '#f5f0e8' },
    theme: { dark: { bgTop: '#101820', bgBottom: '#182028', exposure: 0.75 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      return `${resolveMode(state)}|${strOf(state, 'view', '')}`;
    },

    pose(state, viewKey) {
      const mode = resolveMode(state, viewKey);
      if (mode === 'farm') {
        return { target: new THREE.Vector3(8.5, 0.6, 1.5), az: 35, el: 30, dist: 9 };
      }
      if (viewKey === 'slice') {
        return poseAtRegion(AU_BOX, 132, -25, terrain.sampleY, { az: 5, el: 35, dist: 18 });
      }
      return poseAtRegion(AU_BOX, 134, -28, terrain.sampleY, { az: -30, el: 48, dist: 22 });
    },

    update(state) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      const mode = resolveMode(state);
      const onFarm = mode === 'farm';
      mapRoot.visible = !onFarm;
      farmRoot.visible = onFarm;
      // 微缩模式隐藏地形，否则澳大利亚地形会把混合农场小景埋掉（穿模）
      terrain.root.visible = !onFarm;

      const month = Math.max(1, Math.min(12, Math.round(numOf(state, 'month', 6))));
      const showRain = state.showRainfall !== false;
      for (const r of rainRings) r.visible = showRain && !onFarm;

      const belt = strOf(state, 'sheepBelt', 'all');
      wheatMat.opacity = belt === 'wheat' || belt === 'all' || onFarm ? 1 : 0.25;
      sheepMat.opacity = belt === 'sheep' || belt === 'all' || onFarm ? 1 : 0.25;
      wheatMat.transparent = true;
      sheepMat.transparent = true;

      const mineOn = strOf(state, 'mineLayer', 'on') !== 'off';
      port.visible = mineOn && !onFarm;

      if (onFarm) {
        const harvest = month >= 11 || month <= 2;
        combine.visible = harvest;
        wheatMat.color.set(harvest ? '#d8c050' : '#8a9858');
        for (const s of sheep) {
          s.position.y = 0.14 + (month >= 5 && month <= 8 ? 0.02 : 0);
        }
      }

      updateSliceAtLat(numOf(state, 'sectionLat', -25));
      slicePlane.visible = !onFarm && strOf(state, 'view', '') === 'slice';
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      if (resolveMode(state) === 'farm') {
        const p = helper.scr(labelVec.set(8.5, 1.5, 1.5));
        if (p) helper.tag('farm', `混合农场 · ${Math.round(numOf(state, 'month', 6))} 月`, p.x, p.y, { key: '#c06f17', op: alpha });
        return;
      }
      tagLonLatRegion(helper, AU_BOX, 'dfs', '大分水岭', 148, -28, terrain.sampleY, { key: '#6a8a68', size: 0.8, op: alpha });
      tagLonLatRegion(helper, AU_BOX, 'art', '大自流盆地', 138, -26, terrain.sampleY, { key: '#c4a86a', size: 0.78, op: alpha });
      tagLonLatRegion(helper, AU_BOX, 'port', '铁矿港口', 133, -32, terrain.sampleY, { key: '#c87840', size: 0.75, op: alpha }, 0.6);
    },

    pick(raycaster, state, engine: LabEngine3DBridge<AustraliaState>) {
      if (resolveMode(state) !== 'continent') return;
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (hit) engine.patchState?.({ sheepBelt: 'sheep' });
    },

    dispose() {
      terrain.dispose();
      disposeObject3D(mapRoot);
      disposeObject3D(farmRoot);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<AustraliaState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;