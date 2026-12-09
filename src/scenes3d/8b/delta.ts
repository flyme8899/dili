/**
 * `/delta` 长江三角洲 · deltaMap + 江南水乡 waterTown
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { placeProp } from '@/components/three/props';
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
  resolveSceneMode,
  strOf,
  tagLonLat,
  xzToLonLat,
} from './_helpersB';

export interface DeltaState extends BaseLab3DState {
  sceneMode?: string;
  boatProgress?: number;
  selectedTown?: string;
  cityYear?: number;
}

type DeltaMode = 'deltaMap' | 'waterTown' | 'boatView';

const DELTA_MODES: readonly DeltaMode[] = ['deltaMap', 'waterTown', 'boatView'];

const TOWNS = [
  { key: 'zhouzhuang', name: '周庄', lon: 120.85, lat: 31.12 },
  { key: 'wuzhen', name: '乌镇', lon: 120.49, lat: 30.74 },
  { key: 'suzhou', name: '苏州园林', lon: 120.62, lat: 31.32 },
  { key: 'shanghai', name: '上海', lon: 121.47, lat: 31.23 },
] as const;

const BOAT_PATH: ReadonlyArray<readonly [number, number]> = [
  [120.85, 31.12],
  [120.65, 31.05],
  [120.49, 30.74],
  [120.9, 31.15],
  [121.2, 31.2],
  [121.47, 31.23],
];

function skylineHeight(year: number): number {
  return 0.15 + ((year - 1985) / 40) * 0.85;
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<DeltaState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#f0f4ea');
  const terrain = buildChinaTerrain({ tint: 'water' });
  scene.add(terrain.root);

  const mapRoot = new THREE.Group();
  const townRoot = new THREE.Group();
  scene.add(mapRoot, townRoot);
  townRoot.visible = false;

  // 长江 / 海岸「弓与箭」
  const yangtze = buildLonLatTube(
    [
      [104, 30.5],
      [112, 30.5],
      [118, 31.5],
      [121, 31.5],
      [122.5, 31.2],
    ],
    terrain.sampleY,
    { color: '#4a9ac8', radius: 0.055, emissive: '#2a7098', emissiveIntensity: 0.55 },
    0.06,
  );
  mapRoot.add(yangtze);

  const coast = buildLonLatTube(
    [
      [119, 32.5],
      [120.5, 31.8],
      [121.5, 31.2],
      [122, 30.5],
    ],
    terrain.sampleY,
    { color: '#6ab0d0', radius: 0.04, emissive: '#3a8098', emissiveIntensity: 0.35 },
    0.05,
  );
  mapRoot.add(coast);

  const cityLights: THREE.Mesh[] = [];
  for (const town of TOWNS) {
    const { x, z } = lonLatToXZ(town.lon, town.lat);
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      new THREE.MeshStandardMaterial({ color: '#ffe8a0', emissive: '#ffb84a', emissiveIntensity: 0.85 }),
    );
    glow.position.set(x, terrain.sampleY(town.lon, town.lat) + 0.14, z);
    glow.userData.townKey = town.key;
    mapRoot.add(glow);
    cityLights.push(glow);
  }

  // 水乡沙盘（赛璐璐风简化）
  townRoot.position.set(11.2, 0.08, 0.5);
  const canal = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.08, 1.1),
    new THREE.MeshStandardMaterial({ color: '#4a8a98', roughness: 0.18, metalness: 0.35, transparent: true, opacity: 0.82 }),
  );
  canal.position.y = 0.1;
  townRoot.add(canal);

  for (let i = 0; i < 6; i += 1) {
    const house = makeBoxBuilding(0.42, 0.35, 0.38, '#f2f0e8');
    house.position.set(-2.4 + i * 0.75, 0, -0.85 + (i % 2) * 0.5);
    townRoot.add(house);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.22, 4),
      new THREE.MeshStandardMaterial({ color: '#3a4248', roughness: 0.75 }),
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.set(house.position.x, 0.42, house.position.z);
    townRoot.add(roof);
  }

  const bridgeArch = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.06, 8, 20, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#a8a098', roughness: 0.7 }),
  );
  bridgeArch.rotation.z = Math.PI / 2;
  bridgeArch.position.set(0.2, 0.35, 0);
  townRoot.add(bridgeArch);

  placeProp(townRoot, 'willow', { x: -1.8, y: 0.25, z: 0.9 });
  placeProp(townRoot, 'willow', { x: 2.0, y: 0.25, z: -0.6 });
  placeProp(townRoot, 'lantern', { x: -0.5, y: 0.55, z: -0.7 });

  const boat = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.12, 0.22),
    new THREE.MeshStandardMaterial({ color: '#5a4030', roughness: 0.85 }),
  );
  hull.position.y = 0.16;
  boat.add(hull);
  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.22, 0.28, 8, 1, true, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#2a3840', side: THREE.DoubleSide, roughness: 0.8 }),
  );
  canopy.position.set(0, 0.32, 0);
  boat.add(canopy);
  townRoot.add(boat);

  const shSkyline = new THREE.Group();
  shSkyline.position.set(3.2, 0.2, 0);
  townRoot.add(shSkyline);
  const towers: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i += 1) {
    const h = 0.35 + i * 0.22;
    const tower = makeBoxBuilding(0.18, h, 0.18, '#d0dce8', { emissive: '#8ab0d0', emissiveIntensity: 0.15 });
    tower.position.set(i * 0.28 - 0.5, 0, 1.2);
    shSkyline.add(tower);
    towers.push(tower);
  }

  let themeDark = isDarkTheme();
  let time = 0;
  const scrV = new THREE.Vector3();
  const scrOff = new THREE.Vector3();
  const canalEmissiveDark = new THREE.Color('#1a3040');
  const canalEmissiveLight = new THREE.Color('#2a5060');
  const canalMat = canal.material as THREE.MeshStandardMaterial;

  const setMode = (mode: DeltaMode): void => {
    mapRoot.visible = mode === 'deltaMap';
    townRoot.visible = mode === 'waterTown' || mode === 'boatView';
  };

  const definition: ThemedWorld3DDefinition<DeltaState> = {
    scene,
    exposure: 0.91,
    style: { bgTop: '#d4e4e8', bgBottom: '#f0ece4' },
    theme: { dark: { bgTop: '#0c1418', bgBottom: '#141c22', exposure: 0.74 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      const mode = resolveSceneMode(state, 'sceneMode', state.view, DELTA_MODES, 'deltaMap');
      return `${mode}|${strOf(state, 'selectedTown', 'zhouzhuang')}`;
    },

    pose(state, viewKey) {
      const mode = resolveSceneMode(state, 'sceneMode', viewKey || state.view, DELTA_MODES, 'deltaMap');
      if (mode === 'waterTown' || mode === 'boatView') {
        const t = numOf(state, 'boatProgress', 0.3);
        return {
          target: new THREE.Vector3(11.2 + t * 0.8, 0.55, 0.5),
          az: mode === 'boatView' ? -8 : -28,
          el: mode === 'boatView' ? 22 : 36,
          dist: mode === 'boatView' ? 5.5 : 8.5,
        };
      }
      return poseAt(120.8, 31.2, terrain.sampleY, { dist: 18, el: 48, az: -35 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      time += dt;
      const mode = resolveSceneMode(state, 'sceneMode', state.view, DELTA_MODES, 'deltaMap');
      setMode(mode);

      const townKey = strOf(state, 'selectedTown', 'zhouzhuang');
      for (const g of cityLights) {
        const on = g.userData.townKey === townKey;
        g.scale.setScalar(on ? 1.35 : 1);
        (g.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 1.1 : 0.75;
      }

      if (townRoot.visible) {
        const t = Math.max(0, Math.min(1, numOf(state, 'boatProgress', 0)));
        const pathT = t;
        const seg = pathT * (BOAT_PATH.length - 1);
        const i = Math.floor(seg);
        const f = seg - i;
        const a = BOAT_PATH[Math.min(i, BOAT_PATH.length - 1)];
        const b = BOAT_PATH[Math.min(i + 1, BOAT_PATH.length - 1)];
        const lx = a[0] + (b[0] - a[0]) * f;
        const ly = a[1] + (b[1] - a[1]) * f;
        const localX = (lx - 120.5) * 2.8;
        const localZ = (ly - 31) * 3.2;
        boat.position.set(localX, 0, localZ);
        boat.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.sin(time * 2) * 0.05;

        const year = numOf(state, 'cityYear', 2025);
        const scale = skylineHeight(year);
        for (let j = 0; j < towers.length; j += 1) {
          towers[j].scale.y = scale * (0.85 + j * 0.08);
          towers[j].position.y = 0;
        }
        canalMat.emissive.copy(dark ? canalEmissiveDark : canalEmissiveLight);
        canalMat.emissiveIntensity = 0.12 + Math.sin(time) * 0.04;
      }
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveSceneMode(state, 'sceneMode', state.view, DELTA_MODES, 'deltaMap');
      if (mode === 'waterTown' || mode === 'boatView') {
        const anchor = helper.scr(scrV.set(11.2, 1.6, 0.5));
        if (anchor) {
          helper.tag('wt', '江南水乡 · 乌篷船', anchor.x, anchor.y, { key: '#4a8a98', size: 0.92, op: alpha });
        }
        const sh = helper.scr(scrOff.copy(boat.position).add(townRoot.position).add(scrV.set(0, 0.5, 0)));
        if (sh) {
          helper.hand('boat', `驶向上海 · ${Math.round(numOf(state, 'boatProgress', 0) * 100)}%`, sh.x, sh.y, {
            color: '#ffb84a',
            size: 0.82,
            op: alpha,
          });
        }
        return;
      }
      tagLonLat(helper, 'yt', '长江（箭）', 118, 31.5, terrain.sampleY, { key: '#4a9ac8', size: 0.88, op: alpha });
      tagLonLat(helper, 'coast', '海岸（弓）', 121, 31.5, terrain.sampleY, { key: '#6ab0d0', size: 0.82, op: alpha });
      for (const town of TOWNS) {
        tagLonLat(helper, town.key, town.name, town.lon, town.lat, terrain.sampleY, {
          size: strOf(state, 'selectedTown', '') === town.key ? 0.9 : 0.76,
          op: alpha,
        });
      }
    },

    pick(raycaster, state, engine: LabEngine3DBridge<DeltaState>) {
      const mode = resolveSceneMode(state, 'sceneMode', state.view, DELTA_MODES, 'deltaMap');
      if (mode !== 'deltaMap') return;
      const hit = raycaster.intersectObjects(cityLights, false)[0];
      if (hit?.object.userData.townKey) {
        const town = TOWNS.find((t) => t.key === hit.object.userData.townKey);
        if (town) engine.pickAt3d?.(town.lon, town.lat, 'delta');
        return;
      }
      const terrainHit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!terrainHit) return;
      const { lon, lat } = xzToLonLat(terrainHit.point.x, terrainHit.point.z);
      engine.pickAt3d?.(lon, lat, 'delta');
    },

    dispose() {
      releaseWorldResources(scene);
      terrain.dispose();
      disposeObject3D(mapRoot);
      disposeObject3D(townRoot);
    },
  };

  return definition;
}

const module = createWorldSceneModule<DeltaState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;