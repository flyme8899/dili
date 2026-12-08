/**
 * `/mideast` 西亚三洲五海 · 油田航线 · 滴灌绿洲（Pattern B · Wave 2-B）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  MIDEAST_REG,
  REGION_CAM,
  addRegionalLights,
  boolOf,
  buildRegionalTerrain,
  buildRegionalTube,
  clamp,
  disposeMeshes,
  lonLatToXZ,
  mideastElevM,
  mideastLandMask,
  numOf,
  poseAtRegion,
  strOf,
  tagAt,
  xzToLonLat,
} from './_helpersB';

export interface MideastState extends BaseLab3DState {
  straitFocus?: string;
  oilRoute?: string;
  tankerT?: number;
  desalFlow?: number;
  showWaterStress?: boolean;
}

const OIL_ROUTES: Record<
  string,
  { name: string; color: string; path: ReadonlyArray<readonly [number, number]> }
> = {
  cape: {
    name: '好望角航线',
    color: '#e8a838',
    path: [
      [51, 26],
      [45, 20],
      [38, 12],
      [20, -5],
      [0, 5],
    ],
  },
  suez: {
    name: '苏伊士运河',
    color: '#48b8d8',
    path: [
      [51, 26],
      [45, 28],
      [38, 31],
      [32, 32],
    ],
  },
  malacca: {
    name: '马六甲航线',
    color: '#58c878',
    path: [
      [51, 26],
      [55, 22],
      [65, 18],
      [78, 10],
      [100, 5],
    ],
  },
};

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<MideastState> {
  const scene = new THREE.Scene();
  const { applyTheme } = addRegionalLights(scene, '#ffe0a8');

  const terrain = buildRegionalTerrain(MIDEAST_REG, mideastElevM, mideastLandMask, 'dry');
  scene.add(terrain.root);

  // 海域薄片
  const seas = ['红', '地中', '波斯湾', '里海'];
  const seaLabels = [
    { name: seas[0], lon: 38, lat: 22 },
    { name: seas[1], lon: 32, lat: 34 },
    { name: seas[2], lon: 51, lat: 27 },
    { name: seas[3], lon: 52, lat: 42 },
  ];
  for (const s of seaLabels) {
    const p = lonLatToXZ(MIDEAST_REG, s.lon, s.lat);
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(1.2, 24),
      new THREE.MeshStandardMaterial({ color: '#4a88b0', transparent: true, opacity: 0.55, roughness: 0.35 }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(p.x, terrain.sampleY(s.lon, s.lat) - 0.02, p.z);
    scene.add(water);
  }

  const routeMeshes: THREE.Mesh[] = [];
  const routeGroup = new THREE.Group();
  scene.add(routeGroup);
  for (const [key, def] of Object.entries(OIL_ROUTES)) {
    const clipped = def.path.filter(([lon, lat]) => lon >= MIDEAST_REG.lon0 - 5 && lon <= MIDEAST_REG.lon1 + 8);
    if (clipped.length < 2) continue;
    const tube = buildRegionalTube(MIDEAST_REG, clipped, terrain.sampleY, {
      color: def.color,
      radius: 0.032,
      emissive: def.color,
      emissiveIntensity: 0.35,
    });
    tube.name = key;
    routeGroup.add(tube);
    routeMeshes.push(tube);
  }

  const tanker = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.12, 0.2),
    new THREE.MeshStandardMaterial({ color: '#2a3848', emissive: '#d8a040', emissiveIntensity: 0.45 }),
  );
  scene.add(tanker);

  // 油井
  const rigs: THREE.Mesh[] = [];
  for (const [lon, lat] of [
    [50, 28],
    [52, 27],
    [54, 26],
    [48, 30],
  ] as const) {
    const { x, z } = lonLatToXZ(MIDEAST_REG, lon, lat);
    const rig = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.06, 0.35, 8),
      new THREE.MeshStandardMaterial({ color: '#3a3a3a', emissive: '#ff8820', emissiveIntensity: 0.5 }),
    );
    rig.position.set(x, terrain.sampleY(lon, lat) + 0.18, z);
    scene.add(rig);
    rigs.push(rig);
  }

  // 滴灌绿色唱片
  const dripGroup = new THREE.Group();
  scene.add(dripGroup);
  const discs: THREE.Mesh[] = [];
  for (let i = 0; i < 24; i += 1) {
    const lon = 42 + (i % 6) * 1.4;
    const lat = 24 + Math.floor(i / 6) * 1.1;
    const { x, z } = lonLatToXZ(MIDEAST_REG, lon, lat);
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.03, 20),
      new THREE.MeshStandardMaterial({ color: '#4a9a48', emissive: '#2a6a28', emissiveIntensity: 0.2 }),
    );
    disc.position.set(x, terrain.sampleY(lon, lat) + 0.05, z);
    dripGroup.add(disc);
    discs.push(disc);
  }

  const desalPipe = buildRegionalTube(
    MIDEAST_REG,
    [
      [50, 27],
      [48, 26],
      [46, 25],
      [44, 24],
    ],
    terrain.sampleY,
    { color: '#58c8e8', radius: 0.022, emissive: '#38a8c8', emissiveIntensity: 0.5 },
  );
  scene.add(desalPipe);

  const disposables: THREE.Object3D[] = [tanker, desalPipe, ...routeMeshes, ...rigs, ...discs];

  return {
    scene,
    exposure: 0.92,
    style: { bgTop: '#e8d8b8', bgBottom: '#f4ece0' },
    theme: { dark: { bgTop: '#181410', bgBottom: '#242018', exposure: 0.76 } },
    cam: REGION_CAM,
    poseKey: (s) => `${strOf(s, 'straitFocus', 'overview')}|${strOf(s, 'oilRoute', 'suez')}`,
    pose(state, view) {
      const focus = strOf(state, 'straitFocus', view || 'overview');
      if (focus === 'hormuz' || view === 'hormuz') {
        return poseAtRegion(MIDEAST_REG, 56, 26.5, terrain.sampleY, { az: -40, el: 38, dist: 14 });
      }
      if (focus === 'suez' || view === 'suez') {
        return poseAtRegion(MIDEAST_REG, 32.5, 30, terrain.sampleY, { az: 20, el: 42, dist: 16 });
      }
      if (focus === 'oasis' || view === 'oasis') {
        return poseAtRegion(MIDEAST_REG, 44, 25, terrain.sampleY, { az: -55, el: 32, dist: 12 });
      }
      return poseAtRegion(MIDEAST_REG, 45, 28, terrain.sampleY, { az: -32, el: 48, dist: 24 });
    },
    update(state, _dt, elapsed) {
      applyTheme(document.documentElement.dataset.theme === 'dark');

      const routeKey = strOf(state, 'oilRoute', 'suez');
      for (const m of routeMeshes) m.visible = m.name === routeKey;

      const def = OIL_ROUTES[routeKey] ?? OIL_ROUTES.suez;
      const t = clamp(numOf(state, 'tankerT', 0.35), 0, 1);
      const path = def.path.filter(([lon]) => lon >= MIDEAST_REG.lon0 - 2);
      if (path.length >= 2) {
        const u = t * (path.length - 1);
        const i = Math.floor(u);
        const f = u - i;
        const a = path[Math.min(i, path.length - 1)];
        const b = path[Math.min(i + 1, path.length - 1)];
        const lon = a[0] + (b[0] - a[0]) * f;
        const lat = a[1] + (b[1] - a[1]) * f;
        const p = lonLatToXZ(MIDEAST_REG, lon, lat);
        tanker.position.set(p.x, terrain.sampleY(lon, lat) + 0.15, p.z);
        tanker.rotation.y = elapsed * 1.5;
      }

      const flow = clamp(numOf(state, 'desalFlow', 0.6), 0, 1);
      (desalPipe.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.2 + flow * 0.65;
      dripGroup.visible = flow > 0.05;
      for (const d of discs) {
        d.scale.setScalar(0.85 + flow * 0.25 + 0.05 * Math.sin(elapsed * 2 + d.position.x));
      }

      const stress = boolOf(state, 'showWaterStress', false);
      (terrain.material as THREE.MeshStandardMaterial).color.set(stress ? '#b89878' : '#ffffff');
    },
    labels(helper: World3DLabelHelper, state, alpha) {
      const routeKey = strOf(state, 'oilRoute', 'suez');
      const def = OIL_ROUTES[routeKey];
      helper.hand('title', def ? `石油外运 · ${def.name}` : '西亚 · 三洲五海', helper.VW * 0.5, helper.VH * 0.06, {
        color: '#c06f17',
        size: 0.88,
        op: alpha,
      });
      tagAt(helper, MIDEAST_REG, 'hormuz', '霍尔木兹海峡', 56.3, 26.6, terrain.sampleY, { op: alpha, size: 0.8 });
      tagAt(helper, MIDEAST_REG, 'suez', '苏伊士运河', 32.3, 30, terrain.sampleY, { op: alpha, size: 0.8 });
      tagAt(helper, MIDEAST_REG, 'bos', '土耳其海峡', 29, 41, terrain.sampleY, { op: alpha, size: 0.78 });
      tagAt(helper, MIDEAST_REG, 'gulf', '波斯湾油田', 51, 27, terrain.sampleY, { op: alpha, key: '#e8a030', size: 0.82 });
    },
    pick(raycaster, _state, engine: LabEngine3DBridge<MideastState>) {
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const { lon, lat } = xzToLonLat(MIDEAST_REG, hit.point.x, hit.point.z);
      engine.pickAt3d?.(lon, lat, 'mideast');
    },
    hover(raycaster) {
      return raycaster.intersectObject(terrain.mesh, false).length > 0;
    },
    dispose() {
      terrain.dispose();
      disposeMeshes(...disposables);
    },
  };
}

export default createWorldSceneModule<MideastState>(buildWorld);