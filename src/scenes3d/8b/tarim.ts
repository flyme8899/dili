/**
 * `/tarim` 塔里木盆地 · 沙漠公路 · 西气东输（Pattern B · 8b Batch C）
 * sceneMode: basin | desertRoad | pipeline — sectionLon, month, gasLine
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  CN,
  addWorldLights,
  buildChinaTerrain,
  buildLonLatTube,
  chinaOverviewPose,
  clamp,
  disposeObject3D,
  heightToY,
  isDarkTheme,
  lonLatToXZ,
  lerp,
  numOf,
  pointOnLonLatPath,
  poseAt,
  smoothstep,
  strOf,
  tagLonLat,
} from './_helpersC';

export interface TarimState extends BaseLab3DState {
  sceneMode?: string;
  sectionLon?: number;
  month?: number;
  gasLine?: string;
}

const GAS_LINE1: ReadonlyArray<readonly [number, number]> = [
  [84.2, 41.3],
  [92, 42],
  [98, 40],
  [104, 38],
  [108.9, 34.3],
  [112, 35],
  [116.4, 39.9],
  [120, 31.5],
  [121.5, 31.2],
];

const GAS_LINE2: ReadonlyArray<readonly [number, number]> = [
  [90, 39],
  [95, 37],
  [102, 34],
  [108, 33],
  [113, 30],
  [118, 28],
  [113.3, 23.1],
];

const OASES: ReadonlyArray<{ name: string; lon: number; lat: number }> = [
  { name: '库尔勒', lon: 86.1, lat: 41.7 },
  { name: '阿克苏', lon: 80.2, lat: 41.2 },
  { name: '喀什', lon: 75.9, lat: 39.5 },
  { name: '和田', lon: 79.9, lat: 37.1 },
  { name: '若羌', lon: 88.2, lat: 39.0 },
];

function meltFactor(month: number): number {
  const m = clamp(month, 1, 12);
  if (m <= 3 || m >= 11) return 0.08;
  if (m >= 5 && m <= 9) return 1;
  return smoothstep(3, 5, m) * (1 - smoothstep(9, 11, m));
}

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<TarimState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#ffd8a8');

  const basinRoot = new THREE.Group();
  const roadRoot = new THREE.Group();
  const pipeRoot = new THREE.Group();
  scene.add(basinRoot, roadRoot, pipeRoot);
  roadRoot.visible = false;
  pipeRoot.visible = false;

  const terrain = buildChinaTerrain({ tint: 'natural', seg: 110 });
  basinRoot.add(terrain.root);
  const terrainPipe = buildChinaTerrain({ tint: 'industry', seg: 96 });
  pipeRoot.add(terrainPipe.root);

  const clipPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
  terrain.material.clippingPlanes = [clipPlane];
  terrain.material.clipShadows = true;

  // 塔克拉玛干沙丘带
  const duneGroup = new THREE.Group();
  duneGroup.name = 'dunes';
  for (let i = 0; i < 48; i += 1) {
    const lon = 77 + (i % 8) * 1.1 + (i % 3) * 0.2;
    const lat = 37.5 + Math.floor(i / 8) * 0.45;
    const { x, z } = lonLatToXZ(lon, lat);
    const y = terrain.sampleY(lon, lat);
    const dune = new THREE.Mesh(
      new THREE.SphereGeometry(0.35 + (i % 5) * 0.06, 12, 8),
      new THREE.MeshStandardMaterial({ color: '#c9a86a', roughness: 0.95 }),
    );
    dune.scale.set(1.6, 0.35, 1.1);
    dune.position.set(x, y + 0.08, z);
    duneGroup.add(dune);
  }
  basinRoot.add(duneGroup);

  // 融水粒子
  const MELT_N = 120;
  const meltPos = new Float32Array(MELT_N * 3);
  const meltGeo = new THREE.BufferGeometry();
  meltGeo.setAttribute('position', new THREE.BufferAttribute(meltPos, 3));
  const meltMat = new THREE.PointsMaterial({ color: '#6ec8ff', size: 0.09, transparent: true, opacity: 0.85 });
  const meltPts = new THREE.Points(meltGeo, meltMat);
  basinRoot.add(meltPts);

  const oasisMeshes: THREE.Mesh[] = [];
  for (const o of OASES) {
    const { x, z } = lonLatToXZ(o.lon, o.lat);
    const base = terrain.sampleY(o.lon, o.lat);
    const g = new THREE.Group();
    const palm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.03, 0.18, 6),
      new THREE.MeshStandardMaterial({ color: '#5a4a32' }),
    );
    palm.position.y = 0.09;
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#3d8a4a', roughness: 0.8 }),
    );
    crown.position.y = 0.22;
    const pad = new THREE.Mesh(
      new THREE.CircleGeometry(0.22, 16),
      new THREE.MeshStandardMaterial({ color: '#4a9a58', roughness: 0.9 }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.02;
    g.add(pad, palm, crown);
    g.position.set(x, base, z);
    oasisMeshes.push(pad);
    basinRoot.add(g);
  }

  // 沙漠公路微缩
  const roadPath: ReadonlyArray<readonly [number, number]> = [
    [86, 41.8],
    [84.5, 40.5],
    [83, 39.8],
    [82, 39.2],
    [81, 38.8],
  ];
  const roadY = 0;
  const roadBed = new THREE.Mesh(
    new THREE.BoxGeometry(7.5, 0.12, 1.1),
    new THREE.MeshStandardMaterial({ color: '#4a4035', roughness: 0.95 }),
  );
  roadBed.position.set(0, roadY, 0);
  roadRoot.add(roadBed);
  const asphalt = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 0.06, 0.65),
    new THREE.MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.7 }),
  );
  asphalt.position.set(0, roadY + 0.08, 0);
  roadRoot.add(asphalt);
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 14; i += 1) {
      const cell = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.04, 0.42),
        new THREE.MeshStandardMaterial({ color: i % 2 ? '#5a6a48' : '#4a5a38', roughness: 0.9 }),
      );
      cell.position.set(-3.2 + i * 0.48, roadY + 0.05, side * 0.55);
      roadRoot.add(cell);
      const tree = new THREE.Mesh(
        new THREE.ConeGeometry(0.08, 0.22, 6),
        new THREE.MeshStandardMaterial({ color: '#2d6a3a' }),
      );
      tree.position.set(-3.2 + i * 0.48, roadY + 0.18, side * 0.85);
      roadRoot.add(tree);
    }
  }
  const roadSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.25, 0.35, 0.04),
    new THREE.MeshStandardMaterial({ color: '#2060a8', emissive: '#2060a8', emissiveIntensity: 0.35 }),
  );
  roadSign.position.set(2.8, roadY + 0.35, 0.45);
  roadRoot.add(roadSign);

  const gas1 = buildLonLatTube(GAS_LINE1, terrainPipe.sampleY, {
    color: '#ff8c42',
    radius: 0.042,
    emissive: '#ff6a20',
    emissiveIntensity: 0.75,
  }, 0.12);
  const gas2 = buildLonLatTube(GAS_LINE2, terrainPipe.sampleY, {
    color: '#ffb347',
    radius: 0.038,
    emissive: '#ff9020',
    emissiveIntensity: 0.65,
  }, 0.1);
  pipeRoot.add(gas1, gas2);

  const flowDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 10),
    new THREE.MeshStandardMaterial({ color: '#fff4e0', emissive: '#ffaa44', emissiveIntensity: 1.2 }),
  );
  pipeRoot.add(flowDot);

  let themeDark = isDarkTheme();
  let flowT = 0;
  const flowPathPos = new THREE.Vector3();
  const resolveMode = (state: TarimState, viewKey?: string): 'basin' | 'desertRoad' | 'pipeline' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'basin' || v === 'desertRoad' || v === 'pipeline') return v;
    const m = strOf(state, 'sceneMode', 'basin');
    return m === 'desertRoad' || m === 'pipeline' ? m : 'basin';
  };

  const applyClip = (sectionLon: number): void => {
    const { x } = lonLatToXZ(sectionLon, 39);
    clipPlane.normal.set(1, 0, 0);
    clipPlane.constant = -x;
  };

  return {
    scene,
    exposure: themeDark ? 0.82 : 0.96,
    style: { bgTop: '#e8dcc8', bgBottom: '#f5efe4' },
    theme: { dark: { bgTop: '#1a1814', bgBottom: '#252018', exposure: 0.78 } },
    cam: { ...DEFAULT_CAM, far: 100, dist: [10, 46] },
    cutOnPose: true,
    poseKey: (s) => `${resolveMode(s)}|${s.view}`,
    pose: (state, view) => {
      const mode = resolveMode(state, view);
      if (mode === 'desertRoad') {
        return { target: new THREE.Vector3(0, 0.25, 0), az: -25, el: 32, dist: 11 };
      }
      if (mode === 'pipeline') {
        return chinaOverviewPose(terrainPipe.sampleY);
      }
      return poseAt(81, 39.5, terrain.sampleY, { az: 18, el: 44, dist: 16, yLift: 0.5 });
    },
    update(state, dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }

      const mode = resolveMode(state);
      basinRoot.visible = mode === 'basin';
      roadRoot.visible = mode === 'desertRoad';
      pipeRoot.visible = mode === 'pipeline';
      host.renderer.localClippingEnabled = mode === 'basin';

      const sectionLon = numOf(state, 'sectionLon', 84);
      if (mode === 'basin') applyClip(sectionLon);

      const month = numOf(state, 'month', 7);
      const mf = meltFactor(month);
      meltPts.visible = mode === 'basin' && mf > 0.12;
      meltMat.opacity = 0.35 + mf * 0.55;
      for (let i = 0; i < MELT_N; i += 1) {
        const lon = 74 + (i % 12) * 0.9;
        const lat = 40.5 - (i % 5) * 0.25;
        const { x, z } = lonLatToXZ(lon, lat);
        const y0 = terrain.sampleY(lon, lat) + 0.35;
        const t = (elapsed * (0.4 + mf) + i * 0.07) % 1;
        meltPos[i * 3] = lerp(x, lonLatToXZ(80 + (i % 8) * 0.5, 38.5).x, t);
        meltPos[i * 3 + 1] = y0 - t * (0.5 + mf * 0.4);
        meltPos[i * 3 + 2] = lerp(z, lonLatToXZ(80, 38 + (i % 6) * 0.3).z, t);
      }
      meltGeo.attributes.position.needsUpdate = true;

      for (const o of oasisMeshes) {
        const s = 0.85 + mf * 0.35;
        o.scale.set(s, s, s);
      }

      const gasLine = strOf(state, 'gasLine', 'both');
      gas1.visible = gasLine === '1' || gasLine === 'both';
      gas2.visible = gasLine === '2' || gasLine === 'both';

      if (state.play || mode === 'pipeline') flowT = (flowT + dt * 0.12) % 1;
      const activePath = gasLine === '2' ? GAS_LINE2 : GAS_LINE1;
      pointOnLonLatPath(activePath, flowT, terrainPipe.sampleY, 0.15, flowPathPos);
      flowDot.position.copy(flowPathPos);
      flowDot.visible = mode === 'pipeline';

      duneGroup.rotation.y = Math.sin(elapsed * 0.15) * 0.02;
    },
    labels(helper: World3DLabelHelper, state: TarimState, alpha: number) {
      const mode = resolveMode(state);
      if (mode === 'desertRoad') {
        helper.hand('dr-title', '塔里木沙漠公路 · 草方格固沙 + 防护林带', helper.VW * 0.5, helper.VH * 0.07, {
          color: '#8a6a30',
          size: 0.88,
          op: alpha,
        });
        return;
      }
      if (mode === 'pipeline') {
        helper.hand('pipe-title', '西气东输 · 一线 / 二线天然气管道', helper.VW * 0.5, helper.VH * 0.06, {
          color: '#c45a20',
          size: 0.88,
          op: alpha,
        });
        tagLonLat(helper, 'sh', '上海', 121.5, 31.2, terrainPipe.sampleY, { op: alpha }, 0.3);
        tagLonLat(helper, 'gz', '广州', 113.3, 23.1, terrainPipe.sampleY, { op: alpha }, 0.28);
        tagLonLat(helper, 'xj', '轮南', 84.2, 41.3, terrainPipe.sampleY, { op: alpha * 0.9 }, 0.25);
        return;
      }
      helper.hand('basin-title', `塔里木盆地 · ${numOf(state, 'sectionLon', 84).toFixed(0)}°E 剖切 · ${numOf(state, 'month', 7)}月融水`, helper.VW * 0.5, helper.VH * 0.06, {
        color: '#9a7038',
        size: 0.86,
        op: alpha,
      });
      tagLonLat(helper, 'tianshan', '天山', 85, 43, terrain.sampleY, { key: '#e8e8f0', op: alpha }, 0.4);
      tagLonLat(helper, 'kunlun', '昆仑山', 80, 36, terrain.sampleY, { key: '#d8d0c0', op: alpha }, 0.45);
      tagLonLat(helper, 'taklamakan', '塔克拉玛干', 82.5, 38.5, terrain.sampleY, { key: '#c9a86a', op: alpha }, 0.2);
      for (const o of OASES) {
        tagLonLat(helper, `o-${o.name}`, o.name, o.lon, o.lat, terrain.sampleY, { op: alpha * 0.88, size: 0.75 }, 0.15);
      }
    },
    pick(raycaster, state, engine: LabEngine3DBridge<TarimState>) {
      const mode = resolveMode(state);
      const hit = raycaster.intersectObject(mode === 'pipeline' ? terrainPipe.mesh : terrain.mesh, false)[0];
      if (!hit) return;
      const lx = (hit.point.x / CN.worldW + 0.5) * (CN.lon1 - CN.lon0) + CN.lon0;
      engine.pickAt3d?.(lx, 0, 'tarim');
    },
    hover(raycaster, state) {
      const mode = resolveMode(state);
      const mesh = mode === 'pipeline' ? terrainPipe.mesh : terrain.mesh;
      return raycaster.intersectObject(mesh, false).length > 0;
    },
    dispose() {
      host.renderer.localClippingEnabled = false;
      releaseWorldResources(scene);
      terrain.dispose();
      terrainPipe.dispose();
      meltGeo.dispose();
      meltMat.dispose();
      disposeObject3D(duneGroup);
      disposeObject3D(roadRoot);
      disposeObject3D(gas1);
      disposeObject3D(gas2);
      flowDot.geometry.dispose();
      (flowDot.material as THREE.Material).dispose();
    },
  };
}

export default createWorldSceneModule<TarimState>((host) => buildWorld(host));