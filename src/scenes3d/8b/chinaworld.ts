/**
 * `/chinaworld` 北斗地球 · 深圳 1980–2025 · 塞罕坝林海（Pattern B + G · 8b Batch C）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { createEarthTexture, lonLatToVec3 } from '@/components/three/globeUtils';
import {
  DEFAULT_CAM,
  addWorldLights,
  boolOf,
  disposeObject3D,
  isDarkTheme,
  lerp,
  makeBoxBuilding,
  numOf,
  smoothstep,
  strOf,
} from './_helpersC';

export interface ChinaworldState extends BaseLab3DState {
  sceneMode?: string;
  globeLayer?: string;
  shenzhenYear?: number;
  saihanbaYear?: number;
  timelineYear?: number;
}

const EARTH_R = 1.55;
/** 让东经 105°（中国）朝向 +Z 相机。 */
const CHINA_YAW = (195 * Math.PI) / 180;

const BEIDOU_ORBITS = [
  { inc: 0.12, raan: 0.4, count: 8 },
  { inc: 0.55, raan: 1.2, count: 6 },
  { inc: -0.08, raan: 2.1, count: 5 },
];

const SHIPPING: ReadonlyArray<readonly [number, number]>[] = [
  [[121.5, 31], [130, 20], [145, 10], [160, 5], [-170, 8]],
  [[114, 22], [118, 8], [100, -5], [80, -10], [45, 12]],
];

const TRAIN_EURASIA: ReadonlyArray<readonly [number, number]> = [
  [116.4, 39.9],
  [105, 43],
  [87, 45],
  [60, 50],
  [40, 52],
  [20, 50],
  [10, 48],
];

const PEACE_ZONES: ReadonlyArray<{ name: string; lon: number; lat: number }> = [
  { name: '维和任务区', lon: 32, lat: 4 },
  { name: '黎以', lon: 35.5, lat: 33.8 },
  { name: '马里', lon: -3, lat: 17 },
];

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<ChinaworldState> {
  const { renderer, coarse } = host;
  const scene = new THREE.Scene();
  const earthRoot = new THREE.Group();
  const shenzhenRoot = new THREE.Group();
  const saihanbaRoot = new THREE.Group();
  scene.add(earthRoot, shenzhenRoot, saihanbaRoot);
  shenzhenRoot.visible = false;
  saihanbaRoot.visible = false;

  // 星空
  const stars = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.PointsMaterial({ color: '#ffffff', size: 0.04, transparent: true, opacity: 0.85 }),
  );
  const starN = 400;
  const starPos = new Float32Array(starN * 3);
  for (let i = 0; i < starN; i += 1) {
    const r = 42 + Math.random() * 18;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    starPos[i * 3 + 1] = r * Math.cos(ph);
    starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  stars.geometry.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  earthRoot.add(stars);

  const earthTex = createEarthTexture(renderer, {
    width: coarse ? 1024 : 2048,
    height: coarse ? 512 : 1024,
  });
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R, coarse ? 64 : 96, coarse ? 48 : 64),
    new THREE.MeshStandardMaterial({ map: earthTex.texture, roughness: 0.92, metalness: 0.02 }),
  );
  earthRoot.add(earth);

  const orbitGroup = new THREE.Group();
  const satMeshes: THREE.Mesh[] = [];
  for (const orb of BEIDOU_ORBITS) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(EARTH_R * 1.35, 0.008, 8, 128),
      new THREE.MeshBasicMaterial({ color: '#6ab0ff', transparent: true, opacity: 0.45 }),
    );
    ring.rotation.x = orb.inc;
    ring.rotation.z = orb.raan;
    orbitGroup.add(ring);
    for (let i = 0; i < orb.count; i += 1) {
      const sat = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.06, 0.12),
        new THREE.MeshStandardMaterial({ color: '#c0d8ff', emissive: '#6090ff', emissiveIntensity: 0.9 }),
      );
      const angle = (i / orb.count) * Math.PI * 2;
      sat.position.set(Math.cos(angle) * EARTH_R * 1.35, Math.sin(angle) * 0.15, Math.sin(angle) * EARTH_R * 1.35);
      sat.userData.orbit = { inc: orb.inc, raan: orb.raan, phase: angle, speed: 0.15 + i * 0.02 };
      orbitGroup.add(sat);
      satMeshes.push(sat);
    }
  }
  earthRoot.add(orbitGroup);

  const routeGroup = new THREE.Group();
  const tmp = new THREE.Vector3();
  for (const path of SHIPPING) {
    const pts: THREE.Vector3[] = [];
    for (const [lon, lat] of path) {
      lonLatToVec3(lon, lat, tmp, EARTH_R * 1.02);
      pts.push(tmp.clone());
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 64, 0.012, 5, false),
      new THREE.MeshStandardMaterial({ color: '#ff9060', emissive: '#ff6030', emissiveIntensity: 0.7, transparent: true, opacity: 0.85 }),
    );
    routeGroup.add(tube);
  }
  const trainPts: THREE.Vector3[] = [];
  for (const [lon, lat] of TRAIN_EURASIA) {
    lonLatToVec3(lon, lat, tmp, EARTH_R * 1.02);
    trainPts.push(tmp.clone());
  }
  const trainCurve = new THREE.CatmullRomCurve3(trainPts);
  routeGroup.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(trainCurve, 48, 0.01, 5, false),
      new THREE.MeshStandardMaterial({ color: '#ff4040', emissive: '#cc2020', emissiveIntensity: 0.65 }),
    ),
  );
  earth.add(routeGroup);

  const peaceGroup = new THREE.Group();
  for (const p of PEACE_ZONES) {
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#3d8a5a', emissive: '#60c080', emissiveIntensity: 1 }),
    );
    lonLatToVec3(p.lon, p.lat, dot.position, EARTH_R * 1.03);
    peaceGroup.add(dot);
  }
  earth.add(peaceGroup);

  const earthLights = addWorldLights(scene, '#c8d8f0');
  earthLights.key.intensity = 0.4;
  const ambEarth = new THREE.AmbientLight('#304060', 0.35);
  earthRoot.add(ambEarth);

  // 深圳沙盘
  const szGround = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 5),
    new THREE.MeshStandardMaterial({ color: '#8a9a78', roughness: 0.9 }),
  );
  szGround.rotation.x = -Math.PI / 2;
  shenzhenRoot.add(szGround);
  const buildings: THREE.Mesh[] = [];
  const skyscraper = makeBoxBuilding(0.35, 2.2, 0.35, '#a8c0e0', { emissive: '#6080b0', emissiveIntensity: 0.3 });
  skyscraper.position.set(0.5, 0, 0);
  buildings.push(skyscraper);
  shenzhenRoot.add(skyscraper);
  const tower = makeBoxBuilding(0.5, 3.5, 0.45, '#d0e0f8', { emissive: '#90b0e8', emissiveIntensity: 0.45 });
  tower.position.set(-0.8, 0, -0.5);
  buildings.push(tower);
  shenzhenRoot.add(tower);
  const huts: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i += 1) {
    const hut = makeBoxBuilding(0.35, 0.2, 0.3, '#c8b090');
    hut.position.set(-2 + i * 0.5, 0, 1.2 + (i % 2) * 0.4);
    huts.push(hut);
    shenzhenRoot.add(hut);
  }
  const rice = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 1.2),
    new THREE.MeshStandardMaterial({ color: '#6a9a48' }),
  );
  rice.rotation.x = -Math.PI / 2;
  rice.position.set(-1.5, 0.02, 0.5);
  shenzhenRoot.add(rice);

  // 塞罕坝
  const sbGround = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 6),
    new THREE.MeshStandardMaterial({ color: '#c4a878', roughness: 0.95 }),
  );
  sbGround.rotation.x = -Math.PI / 2;
  saihanbaRoot.add(sbGround);
  const FOREST_N = 1200;
  const treeGeo = new THREE.ConeGeometry(0.12, 0.45, 5);
  const treeMat = new THREE.MeshStandardMaterial({ color: '#2d6a3a', roughness: 0.88 });
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, FOREST_N);
  trees.count = 0;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < FOREST_N; i += 1) {
    dummy.position.set((Math.random() - 0.5) * 8, 0.22, (Math.random() - 0.5) * 5);
    dummy.rotation.y = Math.random() * Math.PI;
    dummy.scale.setScalar(0.7 + Math.random() * 0.6);
    dummy.updateMatrix();
    trees.setMatrixAt(i, dummy.matrix);
  }
  saihanbaRoot.add(trees);

  const groundLights = addWorldLights(scene, '#fff4d8');

  let themeDark = isDarkTheme();
  const chinaLabelPos = new THREE.Vector3();
  const resolveMode = (state: ChinaworldState, viewKey?: string): 'earth' | 'shenzhen' | 'saihanba' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'earth' || v === 'shenzhen' || v === 'saihanba') return v;
    const m = strOf(state, 'sceneMode', 'earth');
    return m === 'shenzhen' || m === 'saihanba' ? m : 'earth';
  };

  return {
    scene,
    exposure: 0.92,
    style: { bgTop: '#050814', bgBottom: '#1a2840' },
    theme: { dark: { bgTop: '#020408', bgBottom: '#0a1020', exposure: 0.75 } },
    cam: { ...DEFAULT_CAM, far: 120, dist: [8, 50] },
    cutOnPose: true,
    poseKey: (s) => `${resolveMode(s)}|${s.view}`,
    pose: (state, view) => {
      const mode = resolveMode(state, view);
      if (mode === 'shenzhen') {
        return { target: new THREE.Vector3(0, 0.8, 0), az: -42, el: 38, dist: 13 };
      }
      if (mode === 'saihanba') {
        return { target: new THREE.Vector3(0, 0.3, 0), az: -25, el: 42, dist: 14 };
      }
      return { target: new THREE.Vector3(0, 0.15, 0), az: -18, el: 22, dist: 7.4 };
    },
    update(state, dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        groundLights.applyTheme(dark);
      }

      const mode = resolveMode(state);
      earthRoot.visible = mode === 'earth';
      shenzhenRoot.visible = mode === 'shenzhen';
      saihanbaRoot.visible = mode === 'saihanba';

      const layer = strOf(state, 'globeLayer', 'beidou');
      orbitGroup.visible = layer === 'beidou' || layer === 'all';
      routeGroup.visible = layer === 'shipping' || layer === 'all';
      peaceGroup.visible = layer === 'peacekeeping' || layer === 'all';

      const spinning = boolOf(state, 'play', false);
      earth.rotation.y = CHINA_YAW + (spinning ? elapsed * 0.12 : 0);
      earth.updateMatrixWorld();
      orbitGroup.rotation.y = elapsed * 0.04;
      for (const sat of satMeshes) {
        const o = sat.userData.orbit as { phase: number; speed: number };
        const a = o.phase + elapsed * o.speed;
        sat.position.set(Math.cos(a) * EARTH_R * 1.35, Math.sin(a * 2) * 0.12, Math.sin(a) * EARTH_R * 1.35);
      }

      const szYear = numOf(state, 'shenzhenYear', numOf(state, 'timelineYear', 1980));
      const grow = smoothstep(1980, 2025, szYear);
      for (const h of huts) h.visible = grow < 0.35;
      rice.visible = grow < 0.5;
      for (const b of buildings) {
        const s = lerp(0.15, 1, grow);
        b.scale.set(s, s, s);
        b.visible = grow > 0.2;
      }
      tower.visible = grow > 0.55;
      skyscraper.visible = grow > 0.35;

      const sbYear = numOf(state, 'saihanbaYear', 1962);
      const forest = smoothstep(1962, 2020, sbYear);
      trees.count = Math.floor(lerp(0, FOREST_N, forest));
      trees.instanceMatrix.needsUpdate = true;
      (sbGround.material as THREE.MeshStandardMaterial).color.setRGB(
        lerp(0.72, 0.45, forest),
        lerp(0.58, 0.55, forest),
        lerp(0.38, 0.32, forest),
      );
    },
    labels(helper: World3DLabelHelper, state: ChinaworldState, alpha: number) {
      const mode = resolveMode(state);
      if (mode === 'shenzhen') {
        helper.hand('sz', `深圳 · ${numOf(state, 'shenzhenYear', 1980).toFixed(0)}年`, helper.VW * 0.5, helper.VH * 0.07, {
          color: '#4080c0',
          size: 0.88,
          op: alpha,
        });
        return;
      }
      if (mode === 'saihanba') {
        helper.hand('sb', `塞罕坝 · ${numOf(state, 'saihanbaYear', 1962).toFixed(0)}年 荒漠→林海`, helper.VW * 0.5, helper.VH * 0.07, {
          color: '#2d6a3a',
          size: 0.86,
          op: alpha,
        });
        return;
      }
      helper.hand('cw', '中国力量 · 北斗 · 远洋航线 · 维和', helper.VW * 0.5, helper.VH * 0.06, { color: '#90b8e8', size: 0.9, op: alpha });
      lonLatToVec3(105, 35, chinaLabelPos, EARTH_R * 1.05);
      chinaLabelPos.applyMatrix4(earth.matrixWorld);
      const scr = helper.scr(chinaLabelPos);
      if (scr) helper.tag('china', '中国', scr.x, scr.y, { key: '#e04040', op: alpha, size: 0.85 });
    },
    pick(_r, state, engine: LabEngine3DBridge<ChinaworldState>) {
      const mode = resolveMode(state);
      engine.pickAt3d?.(0, 0, mode === 'earth' ? 'chinaworld' : 'chinaworld-home');
    },
    hover() {
      return true;
    },
    dispose() {
      releaseWorldResources(scene);
      earthTex.texture.dispose();
      earth.geometry.dispose();
      (earth.material as THREE.Material).dispose();
      stars.geometry.dispose();
      (stars.material as THREE.Material).dispose();
      disposeObject3D(orbitGroup);
      disposeObject3D(routeGroup);
      disposeObject3D(peaceGroup);
      disposeObject3D(shenzhenRoot);
      treeGeo.dispose();
      treeMat.dispose();
      disposeObject3D(saihanbaRoot);
    },
  };
}

export default createWorldSceneModule<ChinaworldState>((host) => buildWorld(host));