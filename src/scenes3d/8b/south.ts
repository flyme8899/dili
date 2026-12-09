/**
 * `/south` 南方地区 · 三场景（southMap / dujiangyan / fishRiceYear）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  buildDujiangyanDiorama,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  numOf,
  poseAt,
  resolveSceneMode,
  strOf,
  tagLonLat,
  tickDujiangyanFlow,
  xzToLonLat,
} from './_helpersB';

export interface SouthState extends BaseLab3DState {
  sceneMode?: string;
  month?: number;
  landformType?: string;
  cropCalendar?: string;
}

type SouthMode = 'southMap' | 'dujiangyan' | 'fishRiceYear';

const SOUTH_MODES: readonly SouthMode[] = ['southMap', 'dujiangyan', 'fishRiceYear'];

const LANDFORMS: ReadonlyArray<{ key: string; name: string; lon: number; lat: number }> = [
  { key: 'karst', name: '喀斯特峰林', lon: 106.5, lat: 25.5 },
  { key: 'danxia', name: '丹霞赤壁', lon: 114.5, lat: 28.2 },
  { key: 'hills', name: '东南丘陵茶园', lon: 117.5, lat: 27.8 },
  { key: 'basin', name: '四川盆地', lon: 104.5, lat: 30.5 },
];

function paddyColor(month: number): string {
  if (month >= 4 && month <= 6) return '#5a9a58';
  if (month >= 7 && month <= 9) return '#3f7a48';
  if (month === 10) return '#8aaa4a';
  return '#6a8a78';
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<SouthState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#e8f4e8');
  const terrain = buildChinaTerrain({ tint: 'agri' });
  scene.add(terrain.root);

  const mapRoot = new THREE.Group();
  const fishRoot = new THREE.Group();
  scene.add(mapRoot, fishRoot);
  fishRoot.visible = false;

  // 南方高亮地貌标柱
  const markers: THREE.Mesh[] = [];
  for (const lf of LANDFORMS) {
    const { x, z } = lonLatToXZ(lf.lon, lf.lat);
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.1, 0.35, 8),
      new THREE.MeshStandardMaterial({ color: '#c85a40', emissive: '#a04028', emissiveIntensity: 0.35 }),
    );
    pillar.position.set(x, terrain.sampleY(lf.lon, lf.lat) + 0.2, z);
    pillar.userData.landKey = lf.key;
    mapRoot.add(pillar);
    markers.push(pillar);

    if (lf.key === 'karst') {
      for (let i = 0; i < 5; i += 1) {
        const peak = new THREE.Mesh(
          new THREE.ConeGeometry(0.15 + (i % 2) * 0.05, 0.55 + i * 0.08, 5),
          new THREE.MeshStandardMaterial({ color: '#8a9a7a', roughness: 0.9 }),
        );
        const ang = (i / 5) * Math.PI * 2;
        peak.position.set(x + Math.cos(ang) * 0.45, pillar.position.y, z + Math.sin(ang) * 0.35);
        mapRoot.add(peak);
      }
    }
    if (lf.key === 'danxia') {
      const cliff = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.4, 0.2),
        new THREE.MeshStandardMaterial({ color: '#c86848', roughness: 0.85 }),
      );
      cliff.position.set(x + 0.2, pillar.position.y + 0.15, z);
      mapRoot.add(cliff);
    }
  }

  const djy = buildDujiangyanDiorama();
  scene.add(djy.root);
  djy.root.visible = false;

  // 鱼米之乡微缩
  fishRoot.position.set(11.5, 0.1, 2.2);
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(7, 0.2, 5.5),
    new THREE.MeshStandardMaterial({ color: '#6a8a5a', roughness: 0.92 }),
  );
  fishRoot.add(base);

  const paddyMat = new THREE.MeshStandardMaterial({ color: paddyColor(7), roughness: 0.75, metalness: 0.08 });
  const paddies: THREE.Mesh[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.05, 0.7), paddyMat.clone());
      pad.position.set(-1.4 + col * 0.95, 0.15, -0.8 + row * 0.85);
      fishRoot.add(pad);
      paddies.push(pad);
    }
  }

  const pond = new THREE.Mesh(
    new THREE.CircleGeometry(0.9, 20),
    new THREE.MeshStandardMaterial({ color: '#3a7a88', roughness: 0.2, metalness: 0.35, transparent: true, opacity: 0.78 }),
  );
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(1.6, 0.14, 0.5);
  fishRoot.add(pond);

  const teaTerraces: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i += 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.1 - i * 0.18, 0.08, 6, 28),
      new THREE.MeshStandardMaterial({ color: '#5f8a42', roughness: 0.85 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(-2.1, 0.22 + i * 0.12, 1.5);
    fishRoot.add(ring);
    teaTerraces.push(ring);
  }

  let themeDark = isDarkTheme();
  let time = 0;

  const scrV = new THREE.Vector3();

  const setVisible = (mode: SouthMode): void => {
    mapRoot.visible = mode === 'southMap';
    djy.root.visible = mode === 'dujiangyan';
    fishRoot.visible = mode === 'fishRiceYear';
  };

  const definition: ThemedWorld3DDefinition<SouthState> = {
    scene,
    exposure: 0.9,
    style: { bgTop: '#c8dcd0', bgBottom: '#e8efe4' },
    theme: { dark: { bgTop: '#0a1210', bgBottom: '#121a16', exposure: 0.72 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      const mode = resolveSceneMode(state, 'sceneMode', state.view, SOUTH_MODES, 'southMap');
      const month = numOf(state, 'month', 7);
      if (mode === 'southMap') {
        return `${mode}|${month}|${strOf(state, 'landformType', 'basin')}`;
      }
      if (mode === 'fishRiceYear') {
        return `${mode}|${month}|${strOf(state, 'cropCalendar', 'all')}`;
      }
      return `${mode}|${month}`;
    },

    pose(state, viewKey) {
      const mode = resolveSceneMode(state, 'sceneMode', viewKey || state.view, SOUTH_MODES, 'southMap');
      if (mode === 'dujiangyan') {
        return { target: new THREE.Vector3(11.8, 0.85, -0.8), az: -18, el: 38, dist: 8.5 };
      }
      if (mode === 'fishRiceYear') {
        return { target: new THREE.Vector3(11.5, 0.75, 2.2), az: 22, el: 34, dist: 9 };
      }
      const lf = strOf(state, 'landformType', 'basin');
      const meta = LANDFORMS.find((l) => l.key === lf) ?? LANDFORMS[3];
      return poseAt(meta.lon, meta.lat, terrain.sampleY, { dist: 16, el: 46, az: -32 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      time += dt;
      const mode = resolveSceneMode(state, 'sceneMode', state.view, SOUTH_MODES, 'southMap');
      setVisible(mode);

      const month = Math.round(numOf(state, 'month', 7));
      const landKey = strOf(state, 'landformType', 'basin');
      for (const m of markers) {
        const on = m.userData.landKey === landKey;
        (m.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 0.75 : 0.25;
        m.scale.y = on ? 1.25 : 1;
      }

      if (djy.root.visible) {
        const flow = month >= 6 && month <= 9 ? 1.1 : 0.85;
        tickDujiangyanFlow(djy.flowGeo, djy.neijiang, djy.waijiang, djy.flowCount, dt, time, flow);
      }

      if (fishRoot.visible) {
        const crop = strOf(state, 'cropCalendar', 'all');
        const col = paddyColor(month);
        for (const p of paddies) {
          const mat = p.material as THREE.MeshStandardMaterial;
          mat.color.set(col);
          const on = crop === 'all' || crop === 'paddy';
          mat.emissive.set(on ? '#1a4020' : '#000000');
          mat.emissiveIntensity = on ? 0.35 : 0;
          p.scale.setScalar(on ? 1.08 : 0.92);
        }
        const teaHue = month >= 4 && month <= 9 ? '#4f8a3a' : '#6a7a52';
        for (const t of teaTerraces) {
          const mat = t.material as THREE.MeshStandardMaterial;
          mat.color.set(teaHue);
          const on = crop === 'all' || crop === 'tea';
          mat.emissiveIntensity = on ? 0.25 : 0;
          t.scale.setScalar(on ? 1.05 : 0.9);
        }
        const fishOn = crop === 'all' || crop === 'fish';
        pond.position.y = 0.14 + Math.sin(time * 1.2) * 0.008;
        (pond.material as THREE.MeshStandardMaterial).opacity =
          0.45 + (fishOn ? 0.35 : 0.1) + (month >= 6 && month <= 9 ? 0.1 : 0);
        pond.scale.setScalar(fishOn ? 1.05 : 0.85);
      }
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveSceneMode(state, 'sceneMode', state.view, SOUTH_MODES, 'southMap');
      if (mode === 'dujiangyan') {
        const a = helper.scr(scrV.set(11.8, 1.75, -0.8));
        if (a) helper.tag('djy', '都江堰 · 天府之国', a.x, a.y, { key: '#3a8ec0', size: 0.95, op: alpha });
        const b = helper.scr(scrV.set(10.2, 0.75, -3.0));
        if (b) helper.tag('cd', '成都平原', b.x, b.y, { key: '#6f9a4a', size: 0.85, op: alpha });
        return;
      }
      if (mode === 'fishRiceYear') {
        const m = helper.scr(scrV.set(11.5, 1.8, 2.2));
        if (m) helper.tag('yr', `鱼米之乡 · ${numOf(state, 'month', 7)} 月`, m.x, m.y, { key: '#3d7a4f', size: 0.92, op: alpha });
        const p = helper.scr(scrV.set(13.1, 0.55, 2.7));
        if (p) helper.hand('pond', '水田 · 鱼塘 · 茶园', p.x, p.y, { color: '#5a8a6a', size: 0.82, op: alpha });
        return;
      }
      const landKey = strOf(state, 'landformType', 'basin');
      for (const lf of LANDFORMS) {
        tagLonLat(helper, lf.key, lf.name, lf.lon, lf.lat, terrain.sampleY, {
          key: lf.key === landKey ? '#c85a40' : '#5a7a5a',
          size: lf.key === landKey ? 0.9 : 0.78,
          op: alpha,
        });
      }
      tagLonLat(helper, 'south', '南方地区', 108, 28, terrain.sampleY, { size: 0.85, op: alpha, dot: '#3d7a4f' });
    },

    pick(raycaster, state, engine: LabEngine3DBridge<SouthState>) {
      if (resolveSceneMode(state, 'sceneMode', state.view, SOUTH_MODES, 'southMap') !== 'southMap') return;
      const hits = raycaster.intersectObjects(markers, false);
      const markerHit = hits[0];
      if (markerHit?.object.userData.landKey) {
        const { lon, lat } = xzToLonLat(markerHit.point.x, markerHit.point.z);
        engine.pickAt3d?.(lon, lat, 'south');
        return;
      }
      const terrainHit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!terrainHit) return;
      const { lon, lat } = xzToLonLat(terrainHit.point.x, terrainHit.point.z);
      engine.pickAt3d?.(lon, lat, 'south');
    },

    dispose() {
      releaseWorldResources(scene);
      terrain.dispose();
      djy.disposeExtras();
      disposeObject3D(mapRoot);
      disposeObject3D(fishRoot);
      disposeObject3D(djy.root);
    },
  };

  return definition;
}

const module = createWorldSceneModule<SouthState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;