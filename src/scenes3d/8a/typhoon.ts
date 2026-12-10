/**
 * `/typhoon` 自然灾害 · 台风 / 都江堰 / 山谷小镇（Pattern B · Batch C）
 *
 * 三场景：disasterMap（台风眼螺旋 + 地震/滑坡带）、dujiangyan（鱼嘴/飞沙堰/宝瓶口沙盘）、
 * valleyTown（暴雨泥石流与高地避险）。
 * 状态：sceneMode / typhoonProgress / disasterType / floodFlow
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  Scene3DModule,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  boolOf,
  buildChinaTerrain,
  chinaOverviewPose,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  makeBoxBuilding,
  numOf,
  poseAt,
  strOf,
  tagLonLat,
  xzToLonLat,
} from './_helpersC';

export interface TyphoonState extends BaseLab3DState {
  sceneMode?: string;
  typhoonProgress?: number;
  disasterType?: string;
  floodFlow?: number;
}

/** 台风路径示意：菲律宾海 → 东南沿海登陆 → 内陆衰减 */
const TYPHOON_PATH: ReadonlyArray<readonly [number, number]> = [
  [128, 18],
  [125, 20],
  [122, 22],
  [119.5, 23.5],
  [117, 25],
  [114, 26.5],
  [111, 28],
];

const QUAKE_BELT: ReadonlyArray<readonly [number, number]> = [
  [98, 28],
  [102, 30],
  [104, 32],
  [103, 35],
  [105, 38],
];

function pathPoint(t: number): { lon: number; lat: number } {
  const u = Math.max(0, Math.min(1, t)) * (TYPHOON_PATH.length - 1);
  const i = Math.floor(u);
  const f = u - i;
  const a = TYPHOON_PATH[Math.min(i, TYPHOON_PATH.length - 1)];
  const b = TYPHOON_PATH[Math.min(i + 1, TYPHOON_PATH.length - 1)];
  return { lon: a[0] + (b[0] - a[0]) * f, lat: a[1] + (b[1] - a[1]) * f };
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<TyphoonState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#e8f0ff');
  const terrain = buildChinaTerrain({ tint: 'disaster' });
  scene.add(terrain.root);

  const mapRoot = new THREE.Group();
  scene.add(mapRoot);
  const djyRoot = new THREE.Group();
  scene.add(djyRoot);
  const valleyRoot = new THREE.Group();
  scene.add(valleyRoot);
  djyRoot.visible = false;
  valleyRoot.visible = false;

  // ── 台风螺旋云墙 ──
  const typhoon = new THREE.Group();
  mapRoot.add(typhoon);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: '#dfe8f2',
    transparent: true,
    opacity: 0.55,
    roughness: 1,
    depthWrite: false,
  });
  const arms: THREE.Mesh[] = [];
  for (let a = 0; a < 3; a += 1) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i += 1) {
      const t = i / 40;
      const ang = a * ((Math.PI * 2) / 3) + t * Math.PI * 2.4;
      const r = 0.25 + t * 1.8;
      pts.push(new THREE.Vector3(Math.cos(ang) * r, 0.15 + (1 - t) * 0.35, Math.sin(ang) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.12, 6, false), cloudMat.clone());
    typhoon.add(arm);
    arms.push(arm);
  }
  const eye = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.28, 0.5, 16, 1, true),
    new THREE.MeshStandardMaterial({
      color: '#8ab0d0',
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      emissive: '#406888',
      emissiveIntensity: 0.3,
    }),
  );
  typhoon.add(eye);

  // 风暴潮带（登陆沿岸）
  const surge = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 1.4, 32),
    new THREE.MeshBasicMaterial({ color: '#3a8ec8', transparent: true, opacity: 0.0, side: THREE.DoubleSide }),
  );
  surge.rotation.x = -Math.PI / 2;
  mapRoot.add(surge);

  // 地震带光点
  const quakeGroup = new THREE.Group();
  mapRoot.add(quakeGroup);
  for (const [lon, lat] of QUAKE_BELT) {
    const { x, z } = lonLatToXZ(lon, lat);
    const p = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#ff6a3a', emissive: '#ff3a1a', emissiveIntensity: 0.8 }),
    );
    p.position.set(x, terrain.sampleY(lon, lat) + 0.15, z);
    quakeGroup.add(p);
  }
  // 滑坡示意锥
  for (const [lon, lat] of [
    [103, 31],
    [105, 28],
    [110, 27],
  ] as const) {
    const { x, z } = lonLatToXZ(lon, lat);
    const slide = new THREE.Mesh(
      new THREE.ConeGeometry(0.25, 0.35, 5),
      new THREE.MeshStandardMaterial({ color: '#8a6a48', roughness: 0.95 }),
    );
    slide.position.set(x, terrain.sampleY(lon, lat) + 0.1, z);
    slide.rotation.z = 0.4;
    mapRoot.add(slide);
  }

  // ── 都江堰沙盘 ──
  djyRoot.position.set(11.5, 0.15, -1);
  const djyGround = new THREE.Mesh(
    new THREE.BoxGeometry(6.5, 0.2, 4.5),
    new THREE.MeshStandardMaterial({ color: '#7a8a62', roughness: 0.9 }),
  );
  djyRoot.add(djyGround);

  // 岷江上游
  const riverMat = new THREE.MeshStandardMaterial({
    color: '#3a8ec0',
    transparent: true,
    opacity: 0.8,
    metalness: 0.2,
    roughness: 0.3,
    emissive: '#1a5078',
    emissiveIntensity: 0.25,
  });
  const minjiang = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 3.8), riverMat);
  minjiang.position.set(0, 0.2, 0);
  djyRoot.add(minjiang);

  // 鱼嘴分水堤
  const yuzui = new THREE.Mesh(
    new THREE.ConeGeometry(0.35, 0.9, 4),
    new THREE.MeshStandardMaterial({ color: '#c8b898', roughness: 0.85 }),
  );
  yuzui.rotation.x = Math.PI / 2;
  yuzui.position.set(0, 0.28, 0.2);
  djyRoot.add(yuzui);

  // 内江 / 外江
  const neijiang = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.1, 2.2), riverMat.clone());
  neijiang.position.set(-0.55, 0.18, -0.9);
  neijiang.rotation.y = 0.25;
  djyRoot.add(neijiang);
  const waijiang = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 2.4), riverMat.clone());
  waijiang.position.set(0.55, 0.18, -0.9);
  waijiang.rotation.y = -0.2;
  djyRoot.add(waijiang);

  // 飞沙堰
  const feisha = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.12, 0.25),
    new THREE.MeshStandardMaterial({ color: '#a09078', roughness: 0.8 }),
  );
  feisha.position.set(-0.2, 0.22, -0.35);
  djyRoot.add(feisha);

  // 宝瓶口
  const baoping = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.08, 8, 16, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#8a7a68', roughness: 0.75 }),
  );
  baoping.rotation.y = Math.PI / 2;
  baoping.position.set(-0.9, 0.3, -1.6);
  djyRoot.add(baoping);

  // 分水粒子
  const flowCount = 80;
  const flowGeo = new THREE.BufferGeometry();
  const flowPos = new Float32Array(flowCount * 3);
  const flowSide = new Float32Array(flowCount);
  for (let i = 0; i < flowCount; i += 1) {
    flowSide[i] = i < flowCount * 0.4 ? 0 : 1; // 四六分水：40% 内江
    flowPos[i * 3] = (Math.random() - 0.5) * 0.4;
    flowPos[i * 3 + 1] = 0.28;
    flowPos[i * 3 + 2] = 1.5 - Math.random() * 0.5;
  }
  flowGeo.setAttribute('position', new THREE.BufferAttribute(flowPos, 3));
  flowGeo.setAttribute('aSide', new THREE.BufferAttribute(flowSide, 1));
  const flowPts = new THREE.Points(
    flowGeo,
    new THREE.PointsMaterial({ color: '#8fd0ff', size: 0.06, transparent: true, opacity: 0.85 }),
  );
  djyRoot.add(flowPts);

  const plain = new THREE.Mesh(
    new THREE.CircleGeometry(1.2, 24),
    new THREE.MeshStandardMaterial({ color: '#6f9a4a', roughness: 0.9 }),
  );
  plain.rotation.x = -Math.PI / 2;
  plain.position.set(-1.6, 0.12, -2.2);
  djyRoot.add(plain);

  // ── 山谷小镇 ──
  valleyRoot.position.set(11.5, 0.1, 2.5);
  const valleyBase = new THREE.Mesh(
    new THREE.BoxGeometry(6, 0.25, 5),
    new THREE.MeshStandardMaterial({ color: '#6a7a58', roughness: 0.92 }),
  );
  valleyRoot.add(valleyBase);

  // 两侧山体
  for (const sx of [-1, 1]) {
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(1.8, 2.4, 5),
      new THREE.MeshStandardMaterial({ color: '#5a6e48', roughness: 0.9 }),
    );
    hill.position.set(sx * 2.1, 1.1, -0.5);
    valleyRoot.add(hill);
  }

  // 沟谷
  const gulch = new THREE.Mesh(
    new THREE.BoxGeometry(0.8, 0.15, 3.5),
    new THREE.MeshStandardMaterial({ color: '#7a6a50', roughness: 0.95 }),
  );
  gulch.position.set(0, 0.2, 0.2);
  valleyRoot.add(gulch);

  // 低洼村镇
  const townLow = new THREE.Group();
  for (let i = 0; i < 5; i += 1) {
    const house = makeBoxBuilding(0.28, 0.22 + (i % 2) * 0.08, 0.25, '#e8dcc8');
    house.position.set(-0.5 + i * 0.28, 0.15, 1.2);
    townLow.add(house);
  }
  valleyRoot.add(townLow);

  // 高地避险点
  const highGround = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 0.85, 0.35, 8),
    new THREE.MeshStandardMaterial({ color: '#8aaa6a', roughness: 0.85 }),
  );
  highGround.position.set(1.6, 0.35, 0.8);
  valleyRoot.add(highGround);
  const shelter = makeBoxBuilding(0.4, 0.3, 0.35, '#f0e8d8');
  shelter.position.set(1.6, 0.35, 0.8);
  valleyRoot.add(shelter);

  // 避险路线
  const escapePts = [
    new THREE.Vector3(0, 0.3, 1.2),
    new THREE.Vector3(0.5, 0.4, 1.0),
    new THREE.Vector3(1.0, 0.5, 0.9),
    new THREE.Vector3(1.6, 0.6, 0.8),
  ];
  const escape = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(escapePts), 24, 0.04, 5, false),
    new THREE.MeshStandardMaterial({ color: '#ffb84a', emissive: '#ff9020', emissiveIntensity: 0.6 }),
  );
  valleyRoot.add(escape);

  // 泥石流粒子
  const debrisCount = 100;
  const debrisGeo = new THREE.BufferGeometry();
  const debrisPos = new Float32Array(debrisCount * 3);
  for (let i = 0; i < debrisCount; i += 1) {
    debrisPos[i * 3] = (Math.random() - 0.5) * 0.5;
    debrisPos[i * 3 + 1] = 1.5 + Math.random();
    debrisPos[i * 3 + 2] = -1.5 - Math.random();
  }
  debrisGeo.setAttribute('position', new THREE.BufferAttribute(debrisPos, 3));
  const debris = new THREE.Points(
    debrisGeo,
    new THREE.PointsMaterial({ color: '#6a4a28', size: 0.08, transparent: true, opacity: 0.85 }),
  );
  valleyRoot.add(debris);

  // 暴雨
  const rainCount = 200;
  const rainGeo = new THREE.BufferGeometry();
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i += 1) {
    rainPos[i * 3] = (Math.random() - 0.5) * 5;
    rainPos[i * 3 + 1] = Math.random() * 3;
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * 4;
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.Points(
    rainGeo,
    new THREE.PointsMaterial({ color: '#a8c8e0', size: 0.03, transparent: true, opacity: 0.55 }),
  );
  valleyRoot.add(rain);

  let themeDark = isDarkTheme();
  let time = 0;
  const scrV = new THREE.Vector3();
  const poseT = new THREE.Vector3();

  const setMode = (mode: string): void => {
    mapRoot.visible = mode === 'disasterMap' || mode === '';
    djyRoot.visible = mode === 'dujiangyan';
    valleyRoot.visible = mode === 'valleyTown';
    // 都江堰 / 山谷小镇是局部沙盘，整张中国地形会把镜头糊成灰绿
    terrain.root.visible = mode !== 'dujiangyan' && mode !== 'valleyTown';
  };

  const resolveMode = (state: TyphoonState, viewKey?: string): 'disasterMap' | 'dujiangyan' | 'valleyTown' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'dujiangyan') return 'dujiangyan';
    if (v === 'valleyTown') return 'valleyTown';
    if (v === 'disasterMap' || v === 'coast') return 'disasterMap';
    const m = strOf(state, 'sceneMode', 'disasterMap');
    return m === 'dujiangyan' || m === 'valleyTown' ? m : 'disasterMap';
  };

  const definition: ThemedWorld3DDefinition<TyphoonState> = {
    scene,
    exposure: 0.88,
    style: { bgTop: '#b8c8d8', bgBottom: '#e0e4e0' },
    theme: { dark: { bgTop: '#0a1018', bgBottom: '#12181e', exposure: 0.7 } },
    cam: { ...DEFAULT_CAM, dist: [8, 40] },

    poseKey(state) {
      return `${resolveMode(state)}|${strOf(state, 'view', '')}`;
    },

    pose(state, viewKey) {
      const mode = resolveMode(state, viewKey);
      if (mode === 'dujiangyan') {
        return { target: poseT.set(11.5, 0.8, -1), az: -15, el: 40, dist: 8 };
      }
      if (mode === 'valleyTown') {
        return { target: poseT.set(11.5, 0.9, 2.5), az: 25, el: 35, dist: 8.5 };
      }
      if (viewKey === 'coast') {
        return poseAt(119.5, 24.5, terrain.sampleY, { az: -45, el: 38, dist: 14 });
      }
      const t = numOf(state, 'typhoonProgress', 0.45);
      const p = pathPoint(t);
      if (t > 0.55) return poseAt(p.lon, p.lat, terrain.sampleY, { az: -40, el: 42, dist: 14 });
      return chinaOverviewPose(terrain.sampleY);
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
        cloudMat.color.set(dark ? '#8a98a8' : '#dfe8f2');
      }
      const playing = boolOf(state, 'play', false);
      time += playing ? dt : 0;
      const mode = resolveMode(state);
      setMode(mode);

      let progress = Math.max(0, Math.min(1, numOf(state, 'typhoonProgress', 0.45)));
      if (playing && mode === 'disasterMap') {
        progress = (progress + dt * 0.04) % 1;
      }
      const pos = pathPoint(progress);
      const { x, z } = lonLatToXZ(pos.lon, pos.lat);
      const y = terrain.sampleY(pos.lon, pos.lat) + 0.8;
      typhoon.position.set(x, y, z);
      typhoon.rotation.y = time * 1.4;
      const strength = 1 - progress * 0.55;
      typhoon.scale.setScalar(0.85 + strength * 0.6);
      for (const arm of arms) {
        (arm.material as THREE.MeshStandardMaterial).opacity = 0.35 + strength * 0.35;
      }

      // 登陆后风暴潮
      const landfall = progress > 0.45 && progress < 0.85;
      surge.visible = landfall && mapRoot.visible;
      if (landfall) {
        const lp = pathPoint(0.55);
        const lz = lonLatToXZ(lp.lon, lp.lat);
        surge.position.set(lz.x, terrain.sampleY(lp.lon, lp.lat) + 0.06, lz.z);
        const pulse = (time * 0.8) % 1;
        surge.scale.setScalar(0.8 + pulse * 1.4);
        (surge.material as THREE.MeshBasicMaterial).opacity = (1 - pulse) * 0.45;
      }

      const dtype = strOf(state, 'disasterType', 'typhoon');
      quakeGroup.visible = dtype === 'quake' || dtype === 'all' || dtype === '';
      typhoon.visible = dtype === 'typhoon' || dtype === 'all' || dtype === '';

      // 都江堰水流
      if (djyRoot.visible) {
        const flow = Math.max(0.2, Math.min(1.5, numOf(state, 'floodFlow', 0.8)));
        const attr = flowGeo.getAttribute('position') as THREE.BufferAttribute;
        const side = flowGeo.getAttribute('aSide') as THREE.BufferAttribute;
        for (let i = 0; i < flowCount; i += 1) {
          let z = attr.getZ(i) - dt * (0.6 + flow);
          let x = attr.getX(i);
          const s = side.getX(i);
          if (z < -2.0) {
            z = 1.6;
            x = (Math.random() - 0.5) * 0.35;
          }
          // 过鱼嘴后左右分流
          if (z < 0.2) {
            x += (s < 0.5 ? -1 : 1) * dt * 0.35 * flow;
          }
          attr.setXYZ(i, x, 0.28 + Math.sin(time * 4 + i) * 0.02, z);
        }
        attr.needsUpdate = true;
        (neijiang.material as THREE.MeshStandardMaterial).opacity = 0.55 + flow * 0.3;
        (waijiang.material as THREE.MeshStandardMaterial).opacity = 0.55 + flow * 0.25;
      }

      // 山谷泥石流 / 暴雨
      if (valleyRoot.visible) {
        const flow = Math.max(0, Math.min(1, numOf(state, 'floodFlow', 0.6)));
        const rp = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < rainCount; i += 1) {
          let y = rp.getY(i) - dt * (4 + flow * 6);
          if (y < 0) y = 2.5 + Math.random();
          rp.setY(i, y);
        }
        rp.needsUpdate = true;
        (rain.material as THREE.PointsMaterial).opacity = 0.25 + flow * 0.5;

        const dp = debrisGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < debrisCount; i += 1) {
          let z = dp.getZ(i) + dt * (0.8 + flow * 2.2);
          let y = dp.getY(i) - dt * (0.4 + flow);
          if (z > 2.2 || y < 0.2) {
            z = -1.6 - Math.random();
            y = 1.2 + Math.random() * 0.8;
            dp.setX(i, (Math.random() - 0.5) * 0.45);
          }
          dp.setY(i, y);
          dp.setZ(i, z);
        }
        dp.needsUpdate = true;
        debris.visible = flow > 0.25;
        escape.visible = flow > 0.2;
        (escape.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.4 + Math.sin(time * 3) * 0.3;
      }
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveMode(state);
      if (mode === 'dujiangyan') {
        const p = helper.scr(scrV.set(11.5, 1.8, -1));
        if (p) helper.tag('djy', '都江堰 · 鱼嘴分水', p.x, p.y, { key: '#3a8ec0', size: 0.95, op: alpha });
        const a = helper.scr(scrV.set(11.5, 0.9, -0.8));
        if (a) helper.hand('fs', '飞沙堰排沙 · 宝瓶口控流', a.x, a.y + 18, { color: '#8a7a68', size: 0.8, op: alpha });
        const b = helper.scr(scrV.set(10.0, 0.7, -3.2));
        if (b) helper.tag('plain', '成都平原', b.x, b.y, { key: '#6f9a4a', size: 0.82, op: alpha });
        return;
      }
      if (mode === 'valleyTown') {
        const p = helper.scr(scrV.set(11.5, 2.2, 2.5));
        if (p) helper.tag('vt', '山谷小镇 · 避险演练', p.x, p.y, { key: '#ffb84a', size: 0.95, op: alpha });
        const h = helper.scr(scrV.set(13.1, 1.0, 3.3));
        if (h) helper.tag('high', '高地避险点', h.x, h.y, { key: '#8aaa6a', size: 0.85, op: alpha });
        const l = helper.scr(scrV.set(11.5, 0.6, 3.7));
        if (l) helper.hand('low', '低洼聚落 · 泥石流通道', l.x, l.y, { color: '#8a4a28', size: 0.8, op: alpha });
        return;
      }
      const progress = numOf(state, 'typhoonProgress', 0.45);
      const pos = pathPoint(progress);
      tagLonLat(helper, 'eye', progress < 0.5 ? '台风眼逼近' : '登陆衰减', pos.lon, pos.lat, terrain.sampleY, {
        key: '#4a90c0',
        size: 0.92,
        op: alpha,
      }, 1.0);
      tagLonLat(helper, 'se', '东南沿海', 118, 24, terrain.sampleY, { size: 0.8, op: alpha, dot: '#3a8ec8' });
      if (quakeGroup.visible) {
        tagLonLat(helper, 'qb', '南北地震带', 103, 33, terrain.sampleY, { key: '#ff6a3a', size: 0.82, op: alpha });
      }
      const level = progress < 0.35 ? '蓝色' : progress < 0.5 ? '黄色' : progress < 0.7 ? '橙色' : '红色';
      const anchor = helper.scr(scrV.set(0, 2.5, 0));
      if (anchor) {
        helper.hand('warn', `台风预警 · ${level}`, anchor.x, anchor.y, {
          color: progress < 0.5 ? '#e0c040' : '#e05030',
          size: 0.9,
          op: alpha,
        });
      }
    },

    pick(raycaster, state, engine: LabEngine3DBridge<TyphoonState>) {
      if (resolveMode(state, strOf(state, 'view', '')) !== 'disasterMap') return;
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const lp = hit.point.clone();
      terrain.root.worldToLocal(lp);
      const { lon, lat } = xzToLonLat(lp.x, lp.z);
      engine.pickAt3d?.(lon, lat);
    },

    dispose() {
      terrain.dispose();
      disposeObject3D(mapRoot);
      disposeObject3D(djyRoot);
      disposeObject3D(valleyRoot);
      flowGeo.dispose();
      (flowPts.material as THREE.Material).dispose();
      debrisGeo.dispose();
      (debris.material as THREE.Material).dispose();
      rainGeo.dispose();
      (rain.material as THREE.Material).dispose();
      for (const arm of arms) {
        arm.geometry.dispose();
        (arm.material as THREE.Material).dispose();
      }
      cloudMat.dispose();
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<TyphoonState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;
