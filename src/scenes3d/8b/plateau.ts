/**
 * `/plateau` 青藏高原 · 拉萨河谷一日 · 光伏羊（Pattern B · 8b Batch C）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  buildLonLatTube,
  clamp,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  lerp,
  makeBoxBuilding,
  numOf,
  pointOnLonLatPath,
  poseAt,
  strOf,
  tagLonLat,
  xzToLonLat,
} from './_helpersC';

export interface PlateauState extends BaseLab3DState {
  sceneMode?: string;
  hourOfDay?: number;
  fieldElevation?: number;
  railProgress?: number;
  solarTilt?: number;
}

/** 青藏铁路西宁—拉萨（与 2D `QINGHAI_TIBET_RAIL` 一致） */
const RAIL_PATH: ReadonlyArray<readonly [number, number]> = [
  [101.8, 36.6],
  [99.5, 36.9],
  [97.4, 37.3],
  [95.8, 37],
  [94.9, 36.4],
  [93.3, 35.3],
  [92.1, 34.2],
  [91.1, 31.6],
  [90.6, 30.3],
  [91.1, 29.7],
];

const SOURCES: ReadonlyArray<{ name: string; lon: number; lat: number }> = [
  { name: '沱沱河', lon: 92.4, lat: 34.6 },
  { name: '澜沧江源', lon: 94.5, lat: 33.5 },
  { name: '雅江', lon: 95.2, lat: 29.8 },
];

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<PlateauState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#fff8e8');

  const mapRoot = new THREE.Group();
  const lhasaRoot = new THREE.Group();
  const solarRoot = new THREE.Group();
  scene.add(mapRoot, lhasaRoot, solarRoot);
  lhasaRoot.visible = false;
  solarRoot.visible = false;

  const terrain = buildChinaTerrain({ tint: 'natural', seg: 120 });
  mapRoot.add(terrain.root);

  // 雪线高光片
  const snowCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 12, 10),
    new THREE.MeshStandardMaterial({ color: '#f4f8fc', roughness: 0.35, emissive: '#c8d8f0', emissiveIntensity: 0.15 }),
  );
  const everest = lonLatToXZ(86.9, 27.9);
  snowCap.position.set(everest.x, terrain.sampleY(86.9, 27.9) + 0.55, everest.z);
  snowCap.scale.set(1.8, 0.9, 1.6);
  mapRoot.add(snowCap);

  const rail = buildLonLatTube(
    RAIL_PATH,
    terrain.sampleY,
    { color: '#6a5040', radius: 0.032, emissive: '#3a2818', emissiveIntensity: 0.2 },
    0.1,
  );
  mapRoot.add(rail);

  const train = new THREE.Group();
  const loco = makeBoxBuilding(0.35, 0.12, 0.1, '#d4382a', { emissive: '#ff6040', emissiveIntensity: 0.35 });
  train.add(loco);
  mapRoot.add(train);

  for (const s of SOURCES) {
    const tube = buildLonLatTube(
      [[s.lon, s.lat], [s.lon + 2, s.lat - 1.5], [s.lon + 6, s.lat - 4]],
      terrain.sampleY,
      { color: '#4a9ad8', radius: 0.028, emissive: '#3080c0', emissiveIntensity: 0.4 },
      0.06,
    );
    mapRoot.add(tube);
  }

  // 拉萨河谷一日
  const valleyGround = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 5, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#8a9a6a', roughness: 0.92 }),
  );
  valleyGround.rotation.x = -Math.PI / 2;
  valleyGround.receiveShadow = true;
  lhasaRoot.add(valleyGround);
  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 0.35),
    new THREE.MeshStandardMaterial({ color: '#5ab0d8', roughness: 0.2, metalness: 0.1 }),
  );
  river.rotation.x = -Math.PI / 2;
  river.position.set(0, 0.02, 0.3);
  lhasaRoot.add(river);
  const potala = makeBoxBuilding(1.2, 0.55, 0.9, '#c0392b');
  potala.position.set(-1.5, 0, -0.8);
  potala.scale.y = 1.4;
  lhasaRoot.add(potala);
  const sunOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 16, 12),
    new THREE.MeshStandardMaterial({ color: '#ffe8a0', emissive: '#ffcc55', emissiveIntensity: 1.1 }),
  );
  lhasaRoot.add(sunOrb);
  const sunLight = new THREE.PointLight('#fff0c8', 0, 18);
  lhasaRoot.add(sunLight);

  // 光伏羊村落
  const field = new THREE.Mesh(
    new THREE.PlaneGeometry(6.2, 4.2, 16, 12),
    new THREE.MeshStandardMaterial({ color: '#c4b48a', roughness: 0.92 }),
  );
  {
    const fp = field.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i += 1) {
      const x = fp.getX(i);
      const y = fp.getY(i);
      fp.setZ(i, Math.sin(x * 0.9) * 0.16 + Math.cos(y * 0.7) * 0.12);
    }
    field.geometry.computeVertexNormals();
  }
  field.rotation.x = -Math.PI / 2;
  field.position.set(-0.5, 0.03, 0);
  solarRoot.add(field);
  const diao = makeBoxBuilding(0.7, 0.45, 0.65, '#8a6a50');
  diao.position.set(1.8, 0, -0.6);
  solarRoot.add(diao);
  const solarFarm: THREE.Mesh[] = [];
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 5; c += 1) {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.04, 0.35),
        new THREE.MeshStandardMaterial({ color: '#2a3a5a', metalness: 0.6, roughness: 0.25 }),
      );
      panel.position.set(-1.4 + c * 0.7, 0.25, -0.5 + r * 0.55);
      panel.rotation.x = -0.55;
      solarRoot.add(panel);
      solarFarm.push(panel);
    }
  }
  const SHEEP_N = 18;
  const sheepGroup = new THREE.Group();
  for (let i = 0; i < SHEEP_N; i += 1) {
    const sheep = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#f0ece0', roughness: 0.85 }),
    );
    sheep.position.set((i % 6) * 0.35 - 0.9, 0.1, Math.floor(i / 6) * 0.4 + 0.3);
    sheepGroup.add(sheep);
  }
  solarRoot.add(sheepGroup);

  let themeDark = isDarkTheme();
  let railT = 0;
  const railPathPos = new THREE.Vector3();
  const resolveMode = (state: PlateauState, viewKey?: string): 'plateauMap' | 'lhasaDay' | 'villageSolar' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'lhasaDay' || v === 'villageSolar' || v === 'plateauMap') return v;
    const m = strOf(state, 'sceneMode', 'plateauMap');
    return m === 'lhasaDay' || m === 'villageSolar' ? m : 'plateauMap';
  };

  return {
    scene,
    exposure: 1.02,
    style: { bgTop: '#dce8f4', bgBottom: '#eef4f8' },
    theme: { dark: { bgTop: '#0e1420', bgBottom: '#1a2438', exposure: 0.82 } },
    cam: DEFAULT_CAM,
    cutOnPose: true,
    poseKey: (s) => `${resolveMode(s)}|${s.view}`,
    pose: (state, view) => {
      const mode = resolveMode(state, view);
      if (mode === 'lhasaDay') {
        return { target: new THREE.Vector3(0, 0.4, 0), az: -40, el: 28, dist: 12 };
      }
      if (mode === 'villageSolar') {
        return { target: new THREE.Vector3(0.3, 0.2, 0), az: -55, el: 34, dist: 10 };
      }
      return poseAt(95, 32, terrain.sampleY, { az: -12, el: 50, dist: 24, yLift: 0.6 });
    },
    update(state, dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }

      const mode = resolveMode(state);
      mapRoot.visible = mode === 'plateauMap';
      lhasaRoot.visible = mode === 'lhasaDay';
      solarRoot.visible = mode === 'villageSolar';

      let rp = numOf(state, 'railProgress', railT);
      if (state.play) rp = (rp + dt * 0.05) % 1;
      railT = rp;
      pointOnLonLatPath(RAIL_PATH, rp, terrain.sampleY, 0.14, railPathPos);
      train.position.copy(railPathPos);
      train.rotation.y = elapsed * 0.5;

      const hour = numOf(state, 'hourOfDay', 12);
      const sunAngle = ((hour - 6) / 12) * Math.PI;
      const r = 4.2;
      sunOrb.position.set(Math.cos(sunAngle) * r, Math.max(0.15, Math.sin(sunAngle) * r + 0.5), 1.5);
      sunLight.position.copy(sunOrb.position);
      sunLight.intensity = mode === 'lhasaDay' ? 0.6 + Math.max(0, Math.sin(sunAngle)) * 2.2 : 0;
      const tempSwing = 8 * Math.cos(((hour - 14) / 24) * Math.PI * 2);
      (valleyGround.material as THREE.MeshStandardMaterial).color.setRGB(
        0.42 + tempSwing * 0.01,
        0.48 + tempSwing * 0.015,
        0.35 - tempSwing * 0.008,
      );

      const elev = numOf(state, 'fieldElevation', 3600);
      const freeze = clamp((elev - 3800) / 800, 0, 1);
      (field.material as THREE.MeshStandardMaterial).color.setRGB(
        lerp(0.35, 0.65, 1 - freeze),
        lerp(0.55, 0.35, freeze),
        lerp(0.25, 0.4, freeze),
      );

      const tilt = numOf(state, 'solarTilt', 28) * (Math.PI / 180);
      for (const p of solarFarm) p.rotation.x = -tilt;
      sheepGroup.position.x = Math.sin(elapsed * 0.3) * 0.15;
    },
    labels(helper: World3DLabelHelper, state: PlateauState, alpha: number) {
      const mode = resolveMode(state);
      if (mode === 'lhasaDay') {
        const h = numOf(state, 'hourOfDay', 12);
        helper.hand('lhasa', `拉萨河谷 · ${h.toFixed(0)}时 · 强辐射与昼夜温差`, helper.VW * 0.5, helper.VH * 0.07, {
          color: '#c9a030',
          size: 0.86,
          op: alpha,
        });
        return;
      }
      if (mode === 'villageSolar') {
        const elev = numOf(state, 'fieldElevation', 3600);
        helper.hand('solar', `光伏羊 · 青稞田海拔 ${elev.toFixed(0)}m · 冻害 ${(clamp((elev - 3800) / 800, 0, 1) * 100).toFixed(0)}%`, helper.VW * 0.5, helper.VH * 0.07, {
          color: '#3d7a4f',
          size: 0.85,
          op: alpha,
        });
        return;
      }
      helper.hand('plateau', '世界屋脊 · 青藏铁路 · 大江之源', helper.VW * 0.5, helper.VH * 0.06, { color: '#4a6a8a', size: 0.88, op: alpha });
      tagLonLat(helper, 'ls', '拉萨', 91.1, 29.7, terrain.sampleY, { op: alpha }, 0.35);
      tagLonLat(helper, 'qz', '青藏高原', 92, 33, terrain.sampleY, { key: '#e8f0f8', op: alpha }, 0.5);
      tagLonLat(helper, 'ev', '珠穆朗玛', 86.9, 27.9, terrain.sampleY, { op: alpha * 0.9 }, 0.6);
    },
    pick(raycaster, state, engine: LabEngine3DBridge<PlateauState>) {
      const mode = resolveMode(state);
      if (mode !== 'plateauMap') {
        engine.pickAt3d?.(0, 0, 'plateau');
        return;
      }
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const { lon, lat } = xzToLonLat(hit.point.x, hit.point.z);
      engine.pickAt3d?.(lon, lat, 'plateau');
    },
    hover() {
      return true;
    },
    dispose() {
      releaseWorldResources(scene);
      terrain.dispose();
      disposeObject3D(mapRoot);
      disposeObject3D(lhasaRoot);
      disposeObject3D(solarRoot);
    },
  };
}

export default createWorldSceneModule<PlateauState>((host) => buildWorld(host));