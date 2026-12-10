/**
 * `/rivers` 立体中国水系模型 + 黄河下游地上河三维剖面（Pattern B）。
 *
 * 状态：sceneMode / river / boatT / showBasins / siltLoad
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  SANDBOX_CAM,
  addSandboxLights,
  applySandboxTheme,
  boolOf,
  buildSmoothTube,
  chinaElevM,
  createBasePlate,
  createChinaTerrain,
  createOceanPlane,
  defaultChinaPose,
  elevToY,
  isDarkTheme,
  latToZ,
  lonToX,
  numOf,
  strOf,
} from './_helpersB';

export interface RiversState extends BaseLab3DState {
  sceneMode?: string;
  river?: string;
  boatT?: number;
  showBasins?: boolean;
  siltLoad?: number;
}

type LonLat = readonly [number, number];

const CHANGJIANG: LonLat[] = [
  [90.5, 33.5],
  [94, 32.5],
  [98, 31],
  [102, 30],
  [104.5, 29.5],
  [106.5, 29.6],
  [111, 30.7],
  [112.2, 30.3],
  [114.3, 30.5],
  [116, 30.0],
  [118.8, 32.0],
  [121.5, 31.4],
];

const HUANGHE: LonLat[] = [
  [96, 35],
  [100, 36.5],
  [103, 37.5],
  [106, 39],
  [110, 40.5],
  [111.5, 39],
  [110.5, 35.5],
  [113, 35],
  [115, 35.2],
  [117, 37],
  [119, 37.5],
];

const TARIM: LonLat[] = [
  [80, 38],
  [82, 39],
  [84, 40],
  [86, 40.5],
];

function pathWorld(path: LonLat[]): THREE.Vector3[] {
  return path.map(([lon, lat]) => {
    const h = Math.max(0, chinaElevM(lon, lat));
    return new THREE.Vector3(lonToX(lon), elevToY(h) + 0.06, latToZ(lat));
  });
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<RiversState> {
  const scene = new THREE.Scene();
  const sun = addSandboxLights(scene);
  const hemi = scene.getObjectByName('hemi') as THREE.HemisphereLight;
  scene.add(createBasePlate(-0.2));
  scene.add(createOceanPlane(-0.04));

  const basinRoot = new THREE.Group();
  basinRoot.name = 'basin';
  scene.add(basinRoot);
  const hangingRoot = new THREE.Group();
  hangingRoot.name = 'hanging';
  hangingRoot.visible = false;
  scene.add(hangingRoot);

  const terrain = createChinaTerrain({ seg: 84, tint: '#c8c0a8' });
  basinRoot.add(terrain.mesh);

  const cjPts = pathWorld(CHANGJIANG);
  const hhPts = pathWorld(HUANGHE);
  const trPts = pathWorld(TARIM);
  const cjRiver = buildSmoothTube(cjPts, 0.055, '#2b8fd6', 96);
  const hhRiver = buildSmoothTube(hhPts, 0.048, '#d4a017', 80);
  const trRiver = buildSmoothTube(trPts, 0.03, '#6aa0b0', 32);
  basinRoot.add(cjRiver, hhRiver, trRiver);

  // 淡水湖 / 咸水湖示意
  const makeLake = (lon: number, lat: number, rx: number, rz: number, fresh: boolean): THREE.Mesh => {
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(1, 24),
      new THREE.MeshStandardMaterial({
        color: fresh ? '#4a9ec8' : '#8a9a6a',
        roughness: 0.25,
        metalness: 0.15,
        transparent: true,
        opacity: 0.85,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(lonToX(lon), elevToY(Math.max(0, chinaElevM(lon, lat))) + 0.05, latToZ(lat));
    mesh.scale.set(rx, rz, 1);
    return mesh;
  };
  const lakes = [
    makeLake(116.2, 30.1, 0.55, 0.35, true), // 鄱阳
    makeLake(112.4, 29.3, 0.5, 0.32, true), // 洞庭
    makeLake(100.2, 37.0, 0.7, 0.5, false), // 青海湖
  ];
  const lakeGroup = new THREE.Group();
  lakes.forEach((l) => lakeGroup.add(l));
  basinRoot.add(lakeGroup);

  // 小船
  const boat = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.08, 0.12),
    new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.55 }),
  );
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.08, 0.09),
    new THREE.MeshStandardMaterial({ color: '#f5e6c8' }),
  );
  cabin.position.set(-0.02, 0.08, 0);
  boat.add(hull, cabin);
  basinRoot.add(boat);

  const cjCurve = new THREE.CatmullRomCurve3(cjPts);
  const hhCurve = new THREE.CatmullRomCurve3(hhPts);

  // 三峡水电站示意块
  const threeGorges = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 0.45, 0.18),
    new THREE.MeshStandardMaterial({ color: '#6a7a88', metalness: 0.3, roughness: 0.45 }),
  );
  threeGorges.position.copy(pathWorld([[111, 30.7]])[0]).add(new THREE.Vector3(0, 0.25, 0));
  basinRoot.add(threeGorges);

  // ── 地上河剖面沙盘 ──
  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(10, 0.2, 4),
    new THREE.MeshStandardMaterial({ color: '#cbb892', roughness: 0.9 }),
  );
  ground.position.y = -0.1;
  hangingRoot.add(ground);

  // 两岸城市房屋
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 6; i += 1) {
      const h = 0.35 + (i % 3) * 0.15;
      const house = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, h, 0.3),
        new THREE.MeshStandardMaterial({ color: i % 2 ? '#e8dcc8' : '#d4c4a8', roughness: 0.85 }),
      );
      house.position.set(-3 + i * 1.1, h / 2, side * 1.55);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 0.16, 4),
        new THREE.MeshStandardMaterial({ color: '#5c656e', roughness: 0.7 }),
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.set(house.position.x, h + 0.08, house.position.z);
      hangingRoot.add(house, roof);
    }
  }

  // 河床明显高于两岸屋顶：下游地上河
  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 0.42, 1.15),
    new THREE.MeshStandardMaterial({ color: '#c2a06a', roughness: 0.95 }),
  );
  bed.position.set(0, 1.55, 0);
  hangingRoot.add(bed);

  // 堤坝
  const leveeL = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 0.55, 0.22),
    new THREE.MeshStandardMaterial({ color: '#8a7a5a', roughness: 0.9 }),
  );
  leveeL.position.set(0, 1.75, -0.62);
  const leveeR = leveeL.clone();
  leveeR.position.z = 0.62;
  hangingRoot.add(leveeL, leveeR);

  // 含沙水流，中间一条浅滩
  const water = new THREE.Mesh(
    new THREE.BoxGeometry(8.8, 0.16, 0.78),
    new THREE.MeshStandardMaterial({
      color: '#c4a04a',
      transparent: true,
      opacity: 0.9,
      roughness: 0.28,
    }),
  );
  water.position.set(0, 1.82, 0);
  hangingRoot.add(water);
  const sandbar = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.06, 0.28),
    new THREE.MeshStandardMaterial({ color: '#e4d2a0', roughness: 0.9 }),
  );
  sandbar.position.set(0.6, 1.9, 0.08);
  hangingRoot.add(sandbar);

  // 冲刷粒子
  const SILT_N = 80;
  const siltPos = new Float32Array(SILT_N * 3);
  const siltGeo = new THREE.BufferGeometry();
  siltGeo.setAttribute('position', new THREE.BufferAttribute(siltPos, 3));
  const siltMat = new THREE.PointsMaterial({ color: '#a07830', size: 0.07, transparent: true, opacity: 0.7 });
  const siltPts = new THREE.Points(siltGeo, siltMat);
  hangingRoot.add(siltPts);

  let themeDark = isDarkTheme();
  applySandboxTheme(scene, themeDark, { sun, hemi });
  terrain.material.uniforms.uDark.value = themeDark ? 1 : 0;
  let boatTLocal = 0;
  const boatLift = new THREE.Vector3(0, 0.08, 0);
  const labelLift = new THREE.Vector3(0, 0.2, 0);
  const boatTagLift = new THREE.Vector3(0, 0.25, 0);
  const scrV = new THREE.Vector3();
  const scrOff = new THREE.Vector3();

  return {
    scene,
    exposure: 0.94,
    style: { bgTop: '#d9e6ee', bgBottom: '#f4efe6' },
    theme: { dark: { bgTop: '#101820', bgBottom: '#1a2430', exposure: 0.8 } },
    cam: SANDBOX_CAM,
    cutOnPose: true,
    poseKey: (state) => `${strOf(state, 'sceneMode', 'basin')}|${state.view}|${strOf(state, 'river', 'changjiang')}`,
    pose: (state, view) => {
      const mode = strOf(state, 'sceneMode', 'basin');
      if (mode === 'hangingRiver' || view === 'hangingRiver') return defaultChinaPose('hangingRiver', 0.5);
      if (view === 'boat') return defaultChinaPose('boat', 0.5);
      return defaultChinaPose(view || 'basin', 0.8);
    },
    update(state, dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        applySandboxTheme(scene, dark, { sun, hemi });
        terrain.material.uniforms.uDark.value = dark ? 1 : 0;
      }

      const mode = strOf(state, 'sceneMode', state.view === 'hangingRiver' ? 'hangingRiver' : 'basin');
      const hanging = mode === 'hangingRiver';
      basinRoot.visible = !hanging;
      hangingRoot.visible = hanging;

      lakeGroup.visible = boolOf(state, 'showBasins', true);

      const river = strOf(state, 'river', 'changjiang') === 'huanghe' ? 'huanghe' : 'changjiang';
      cjRiver.visible = !hanging;
      hhRiver.visible = !hanging;
      trRiver.visible = !hanging && boolOf(state, 'showBasins', true);
      (cjRiver.material as THREE.MeshStandardMaterial).emissiveIntensity = river === 'changjiang' ? 0.35 : 0.12;
      (hhRiver.material as THREE.MeshStandardMaterial).emissiveIntensity = river === 'huanghe' ? 0.4 : 0.12;

      // 2D 页在 state.play 时按 100ms 推进 state.boatT；3D 做环形平滑跟随避免双倍速抖动，
      // 仅当未提供 state.boatT 时才由 3D 自行推进。
      const hasExternalT = typeof state.boatT === 'number' && Number.isFinite(state.boatT);
      if (hasExternalT) {
        const targetT = ((state.boatT as number) % 1 + 1) % 1;
        const delta = ((targetT - boatTLocal + 1.5) % 1) - 0.5;
        boatTLocal = ((boatTLocal + delta * Math.min(1, dt * 12)) % 1 + 1) % 1;
      } else if (state.play) {
        boatTLocal = (boatTLocal + dt * 0.06) % 1;
      }
      const t = boatTLocal;
      const curve = river === 'huanghe' ? hhCurve : cjCurve;
      const pos = curve.getPointAt(THREE.MathUtils.clamp(t, 0, 1));
      const tan = curve.getTangentAt(THREE.MathUtils.clamp(t, 0, 1));
      boat.position.copy(pos).add(boatLift);
      boat.rotation.y = Math.atan2(tan.x, tan.z);
      boat.visible = !hanging;

      const silt = numOf(state, 'siltLoad', 0.6);
      water.position.y = 0.72 + silt * 0.22;
      bed.scale.y = 0.85 + silt * 0.45;
      bed.position.y = 0.35 + silt * 0.2;
      (water.material as THREE.MeshStandardMaterial).color.setRGB(0.65 + silt * 0.2, 0.55 - silt * 0.15, 0.25);
      for (let i = 0; i < SILT_N; i += 1) {
        siltPos[i * 3] = -4 + ((i * 0.17 + elapsed * (0.6 + silt)) % 8);
        siltPos[i * 3 + 1] = water.position.y + 0.05;
        siltPos[i * 3 + 2] = (Math.sin(i + elapsed * 2) * 0.2);
      }
      siltGeo.attributes.position.needsUpdate = true;
      siltPts.visible = hanging;
    },
    labels(helper: World3DLabelHelper, state: RiversState, alpha: number) {
      const mode = strOf(state, 'sceneMode', 'basin');
      if (mode === 'hangingRiver') {
        helper.hand('hr-title', '黄河下游地上河 · 河床高于两岸', helper.VW * 0.5, helper.VH * 0.07, {
          color: '#a06720',
          size: 0.9,
          op: alpha,
        });
        const a = helper.scr(scrV.set(0, 1.1, 0));
        const b = helper.scr(scrV.set(-2, 0.4, 1.35));
        if (a) helper.tag('bed', '悬河河床', a.x, a.y, { key: '#c2a06a', op: alpha, size: 0.85 });
        if (b) helper.tag('kaifeng', '开封城房屋', b.x, b.y, { op: alpha * 0.9, size: 0.8 });
        helper.hand('silt', `含沙量示意 ${(numOf(state, 'siltLoad', 0.6) * 100).toFixed(0)}% · 束水攻沙`, helper.VW * 0.5, helper.VH * 0.93, {
          color: '#8a5a2b',
          size: 0.8,
          op: alpha,
        });
        return;
      }
      helper.hand('rv-title', '长江 / 黄河水系 · 源头放小船入海', helper.VW * 0.5, helper.VH * 0.06, {
        color: '#2b67a3',
        size: 0.88,
        op: alpha,
      });
      const tags: Array<[string, string, THREE.Vector3]> = [
        ['src-cj', '长江源头', cjPts[0]],
        ['yx', '宜昌', pathWorld([[111.3, 30.7]])[0]],
        ['hk', '湖口', pathWorld([[116.2, 29.75]])[0]],
        ['mouth-cj', '入海口', cjPts[cjPts.length - 1]],
        ['src-hh', '黄河源头', hhPts[0]],
        ['mouth-hh', '黄河口', hhPts[hhPts.length - 1]],
      ];
      for (const [id, text, p] of tags) {
        const scr = helper.scr(scrOff.copy(p).add(labelLift));
        if (scr) helper.tag(id, text, scr.x, scr.y, { op: alpha * 0.88, size: 0.78 });
      }
      const bp = helper.scr(scrOff.copy(boat.position).add(boatTagLift));
      if (bp) helper.tag('boat', '小船', bp.x, bp.y, { key: '#c0392b', op: alpha, size: 0.85 });
    },
    pick(raycaster, state, engine: LabEngine3DBridge<RiversState>) {
      if (strOf(state, 'sceneMode', 'basin') === 'hangingRiver') {
        engine.patchState?.({ sceneMode: 'basin' });
        return;
      }
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      // 点靠近黄河则切黄河
      const dH = hit.point.distanceTo(hhCurve.getPointAt(0.5));
      const dC = hit.point.distanceTo(cjCurve.getPointAt(0.5));
      engine.patchState?.({ river: dH < dC ? 'huanghe' : 'changjiang' });
      engine.pickAt3d?.(hit.point.x, hit.point.z, 'river');
    },
    hover(raycaster, state) {
      if (strOf(state, 'sceneMode', 'basin') === 'hangingRiver') return true;
      return raycaster.intersectObject(terrain.mesh, false).length > 0;
    },
    dispose() {
      terrain.dispose();
      for (const mesh of [cjRiver, hhRiver, trRiver, threeGorges, ground, bed, leveeL, leveeR, water, hull, cabin]) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      lakes.forEach((l) => {
        l.geometry.dispose();
        (l.material as THREE.Material).dispose();
      });
      siltGeo.dispose();
      siltMat.dispose();
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<RiversState>((host) => buildWorld(host));
