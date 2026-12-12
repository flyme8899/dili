/**
 * `/antarctica` 星空极地对比·南极冰盖·科考站一年（Pattern B · Wave 2-C）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { lonLatToVec3 } from '@/components/three/globeUtils';
import { smoothstep, clamp } from '@/components/three/terrainUtils';
import {
  DEFAULT_CAM,
  addWorldLights,
  buildGlobeEarth,
  buildStarPoints,
  boolOf,
  disposeObject3D,
  isDarkTheme,
  makeBoxBuilding,
  numOf,
  strOf,
  worldLandMask,
} from './_helpersC';

export interface AntarcticaState extends BaseLab3DState {
  sceneMode?: string;
  month?: number;
  stationId?: string;
  siteLon?: number;
  siteLat?: number;
  seaIceYear?: number;
}

const EARTH_R = 1.52;

const CHINA_STATIONS: ReadonlyArray<{ id: string; name: string; lon: number; lat: number }> = [
  { id: 'greatwall', name: '长城站', lon: -58.96, lat: -62.22 },
  { id: 'zhongshan', name: '中山站', lon: 76.37, lat: -69.37 },
  { id: 'kunlun', name: '昆仑站', lon: 77.09, lat: -80.25 },
  { id: 'taishan', name: '泰山站', lon: 76.58, lat: -73.85 },
  { id: 'qinling', name: '秦岭站', lon: 163.71, lat: -74.93 },
  { id: 'yellowriver', name: '黄河站', lon: 11.25, lat: 78.92 },
];

function antarcticaLandMask(lon: number, lat: number): boolean {
  return lat < -60 && worldLandMask(lon, lat) > 0.35;
}

/**
 * 冰盖高程（米）：内陆冰穹最高（≈3800 m），向海岸逐渐变薄到接近海面。
 * （旧实现把 smoothstep(-72,-62) 用反了，海岸比内陆还高 3000 m）
 */
function iceHeight(lon: number, lat: number): number {
  if (!antarcticaLandMask(lon, lat)) return -80;
  const dome = smoothstep(-66, -84, lat);
  return 200 + dome * 3600 + (Math.sin(lon * 0.08) * 0.5 + 0.5) * 300;
}

/** 冰盖沙盘采用与 2D 页一致的矩形展开（lon -180—180，lat -90—-58） */
const PLATE_W = 22;
const PLATE_D = 18;
const PLATE_LON0 = -180;
const PLATE_LON1 = 180;
const PLATE_LAT0 = -90;
const PLATE_LAT1 = -58;
const plateX = (lon: number): number => ((lon - PLATE_LON0) / (PLATE_LON1 - PLATE_LON0) - 0.5) * PLATE_W;
const plateZ = (lat: number): number => (0.5 - (lat - PLATE_LAT0) / (PLATE_LAT1 - PLATE_LAT0)) * PLATE_D;
const plateLon = (x: number): number => PLATE_LON0 + (x / PLATE_W + 0.5) * (PLATE_LON1 - PLATE_LON0);
const plateLat = (z: number): number => PLATE_LAT0 + (0.5 - z / PLATE_D) * (PLATE_LAT1 - PLATE_LAT0);

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<AntarcticaState> {
  const scene = new THREE.Scene();
  const earthRoot = new THREE.Group();
  const iceRoot = new THREE.Group();
  const stationRoot = new THREE.Group();
  scene.add(earthRoot, iceRoot, stationRoot);
  iceRoot.visible = false;
  stationRoot.visible = false;
  stationRoot.position.set(8, 0, 0);

  earthRoot.add(buildStarPoints(400, 40, 58));
  const globe = buildGlobeEarth(host, EARTH_R);
  earthRoot.add(globe.group);

  // 北极海冰：球冠默认绕 +Y（北极），不能再 rotation.x = π 翻到南极；
  // 并且要挂在旋转地球节点下，否则地球自转时冰盖不跟着转
  const arcticIce = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R * 1.008, 48, 24, 0, Math.PI * 2, 0, 0.22),
    new THREE.MeshStandardMaterial({ color: '#e8f4ff', transparent: true, opacity: 0.55, depthWrite: false }),
  );
  globe.earth.add(arcticIce);

  // 南极冰架：theta 从北极量起，南纬 66°–78° 对应 theta ≈ 2.72–2.94（以前写在 0.72 落到了北纬 36–49°）
  const antShelf = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R * 1.006, 32, 16, 0, Math.PI * 2, Math.PI - 0.35, 0.35),
    new THREE.MeshStandardMaterial({ color: '#d0e8f8', transparent: true, opacity: 0.45, depthWrite: false }),
  );
  globe.earth.add(antShelf);

  const lights = addWorldLights(scene, '#c0d8f0');
  lights.key.intensity = 0.5;
  scene.add(new THREE.AmbientLight('#283848', 0.38));
  const icePlate = new THREE.Group();
  iceRoot.add(icePlate);
  const seg = 48;
  const W = PLATE_W;
  const D = PLATE_D;
  const geo = new THREE.PlaneGeometry(W, D, seg, seg);
  // 先把平面放平（法线朝 +Y）再写高程；否则高程会被 rotateX 甩到 -Z，冰盖塌成窄带
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cIce = new THREE.Color('#e8f4fc');
  const cRock = new THREE.Color('#8a98a8');
  const plateColScratch = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const lon = plateLon(x);
    const lat = plateLat(z);
    const h = iceHeight(lon, lat) * 0.0009;
    pos.setY(i, h);
    const t = smoothstep(1200, 3500, iceHeight(lon, lat));
    const col = plateColScratch.copy(cIce).lerp(cRock, t * 0.35);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const iceMesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.05 }),
  );
  iceMesh.receiveShadow = true;
  icePlate.add(iceMesh);

  const stationMarkers: THREE.Mesh[] = [];
  for (const st of CHINA_STATIONS) {
    if (st.lat > 0) continue;
    const pin = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.35, 6),
      new THREE.MeshStandardMaterial({ color: '#e85040', emissive: '#c03020', emissiveIntensity: 0.7 }),
    );
    // 与冰盖网格完全相同的经纬投影（以前一个用 ±60°、一个用 ±180°，相差 100°）
    pin.position.set(plateX(st.lon), iceHeight(st.lon, st.lat) * 0.0009 + 0.2, plateZ(st.lat));
    pin.userData.stationId = st.id;
    icePlate.add(pin);
    stationMarkers.push(pin);
  }

  const windCount = 120;
  const windGeo = new THREE.BufferGeometry();
  const windPos = new Float32Array(windCount * 3);
  windGeo.setAttribute('position', new THREE.BufferAttribute(windPos, 3));
  const wind = new THREE.Points(
    windGeo,
    new THREE.PointsMaterial({ color: '#c0e0ff', size: 0.08, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  icePlate.add(wind);

  const stationScene = new THREE.Group();
  stationRoot.add(stationScene);
  const plat = new THREE.Mesh(
    new THREE.BoxGeometry(8, 0.15, 6),
    new THREE.MeshStandardMaterial({ color: '#e8f0f8', roughness: 0.4 }),
  );
  plat.receiveShadow = true;
  stationScene.add(plat);

  // 中山站一类：高脚集装箱模块（红/蓝），不是冰上一个白盒子
  const stiltMat = new THREE.MeshStandardMaterial({ color: '#6a7278', metalness: 0.45, roughness: 0.4 });
  const moduleColors = ['#c23b32', '#2f5f9a', '#d8dde2'];
  moduleColors.forEach((color, i) => {
    const mod = makeBoxBuilding(1.5, 0.55, 0.85, color);
    mod.position.set(-1.6 + i * 1.7, 0.55, i === 1 ? 0.2 : -0.4);
    stationScene.add(mod);
    for (const [sx, sz] of [[-0.55, -0.3], [0.55, -0.3], [-0.55, 0.3], [0.55, 0.3]] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.55, 6), stiltMat);
      leg.position.set(mod.position.x + sx, 0.28, mod.position.z + sz);
      stationScene.add(leg);
    }
  });
  const link = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.28, 0.45),
    new THREE.MeshStandardMaterial({ color: '#d8dde2', roughness: 0.6 }),
  );
  link.position.set(0.1, 0.95, -0.1);
  stationScene.add(link);
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.07, 2.4, 8),
    new THREE.MeshStandardMaterial({ color: '#c8cdd2', metalness: 0.5, roughness: 0.35 }),
  );
  mast.position.set(2.4, 1.2, 1.1);
  stationScene.add(mast);
  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.04, 16),
    new THREE.MeshStandardMaterial({ color: '#e8eef2', metalness: 0.6, roughness: 0.3 }),
  );
  dish.rotation.x = 0.8;
  dish.position.set(2.4, 2.35, 1.1);
  stationScene.add(dish);

  const sunOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 16, 12),
    new THREE.MeshStandardMaterial({ color: '#fff8d0', emissive: '#ffe080', emissiveIntensity: 1.2 }),
  );
  stationScene.add(sunOrb);

  const auroraMat = new THREE.MeshBasicMaterial({
    color: '#60ffa0',
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const aurora = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.5), auroraMat);
  aurora.position.set(0, 3.5, -2);
  stationScene.add(aurora);

  const penguinCount = 16;
  const pengGeo = new THREE.ConeGeometry(0.06, 0.18, 5);
  const pengMat = new THREE.MeshStandardMaterial({ color: '#1a1a28' });
  const penguins = new THREE.InstancedMesh(pengGeo, pengMat, penguinCount);
  stationScene.add(penguins);
  const tmp = new THREE.Object3D();
  for (let i = 0; i < penguinCount; i += 1) {
    tmp.position.set(-2.5 + (i % 4) * 1.2, 0.12, 1 + Math.floor(i / 4) * 0.8);
    tmp.updateMatrix();
    penguins.setMatrixAt(i, tmp.matrix);
  }

  let themeDark = isDarkTheme();
  let earthSpin = 0;
  let windPhase = 0;
  const labelVec = new THREE.Vector3();
  const globeLabelVec = new THREE.Vector3();
  const resolveMode = (state: AntarcticaState, viewKey?: string): 'earth' | 'icecap' | 'station' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'earth' || v === 'icecap' || v === 'station') return v;
    const m = strOf(state, 'sceneMode', 'earth');
    return m === 'icecap' || m === 'station' ? m : 'earth';
  };

  const definition: ThemedWorld3DDefinition<AntarcticaState> = {
    scene,
    exposure: 0.88,
    style: { bgTop: '#0a1420', bgBottom: '#1a2838' },
    theme: { dark: { bgTop: '#060c14', bgBottom: '#101c28', exposure: 0.65 } },
    cam: { ...DEFAULT_CAM, dist: [2.6, 50] as const, el: [-89, 80] as const, az: [-180, 180] as const, far: 110 },

    poseKey(state) {
      return `${resolveMode(state)}|${strOf(state, 'view', '')}`;
    },

    pose(state, viewKey) {
      const mode = resolveMode(state, viewKey);
      if (mode === 'station') {
        return { target: new THREE.Vector3(8, 1.2, 0), az: 40, el: 26, dist: 10 };
      }
      if (mode === 'icecap') {
        return { target: new THREE.Vector3(0, 0.8, 0), az: -35, el: 42, dist: 20 };
      }
      // 默认从南极上空看，南极大陆占画面主体
      return { target: new THREE.Vector3(0, -0.2, 0), az: 30, el: -84, dist: 4.6 };
    },

    update(state, dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }

      const mode = resolveMode(state);
      earthRoot.visible = mode === 'earth';
      iceRoot.visible = mode === 'icecap';
      stationRoot.visible = mode === 'station';

      if (boolOf(state, 'spin', false)) earthSpin += dt * 0.05;
      globe.earth.rotation.y = earthSpin;

      const iceYear = numOf(state, 'seaIceYear', 2010);
      const iceFrac = clamp(1 - (iceYear - 1979) / 46 * 0.38, 0.42, 1);
      (arcticIce.material as THREE.MeshStandardMaterial).opacity = 0.35 + iceFrac * 0.35;

      const month = Math.max(1, Math.min(12, Math.round(numOf(state, 'month', 1))));
      const sel = strOf(state, 'stationId', 'zhongshan');
      for (const pin of stationMarkers) {
        const on = pin.userData.stationId === sel;
        (pin.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 1.2 : 0.35;
        pin.scale.setScalar(on ? 1.3 : 1);
      }

      if (mode === 'icecap') {
        windPhase += dt;
        const sp = windGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < windCount; i += 1) {
          const a = (i / windCount) * Math.PI * 2 + windPhase * 0.8;
          const r = 2 + (i % 7) * 0.4;
          sp.setXYZ(i, Math.cos(a) * r, 0.5 + (i % 5) * 0.15, Math.sin(a) * r);
        }
        sp.needsUpdate = true;
      }

      if (mode === 'station') {
        const summer = month >= 10 || month <= 2;
        const winter = month >= 4 && month <= 8;
        const dayT = (month / 12) * Math.PI * 2;
        sunOrb.position.set(Math.cos(dayT) * 2.8, 0.8 + Math.sin(dayT) * 1.5, Math.sin(dayT) * 1.2);
        sunOrb.visible = summer || month === 3 || month === 9;
        aurora.visible = winter;
        auroraMat.opacity = winter ? 0.25 + Math.sin(elapsed * 2) * 0.12 : 0;
        penguins.visible = summer || month === 12;
      }
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveMode(state);
      if (mode === 'station') {
        const p = helper.scr(labelVec.set(8, 2.8, 0));
        if (p) helper.tag('st', `南极站 · ${Math.round(numOf(state, 'month', 1))} 月`, p.x, p.y, { key: '#e8f4fc', op: alpha });
        return;
      }
      if (mode === 'icecap') {
        const st = CHINA_STATIONS.find((s) => s.id === strOf(state, 'stationId', 'zhongshan'));
        if (st && st.lat < 0) {
          labelVec.set(plateX(st.lon), iceHeight(st.lon, st.lat) * 0.0009 + 0.6, plateZ(st.lat));
          const p = helper.scr(labelVec);
          if (p) helper.tag('pin', `${st.name} · 冰面 ${Math.round(iceHeight(st.lon, st.lat))} 米`, p.x, p.y, { key: '#e85040', size: 0.82, op: alpha });
        }
        return;
      }
      lonLatToVec3(10, -72, globeLabelVec, EARTH_R * 1.02);
      globe.earth.localToWorld(globeLabelVec);
      let p = helper.scr(globeLabelVec);
      if (p) helper.tag('ant', '南极大陆', p.x, p.y, { key: '#d0e8f8', size: 0.9, op: alpha });
      for (const st of CHINA_STATIONS) {
        if (st.lat > -60) continue;
        lonLatToVec3(st.lon, st.lat, globeLabelVec, EARTH_R * 1.05);
        globe.earth.localToWorld(globeLabelVec);
        const sp = helper.scr(globeLabelVec);
        if (sp) {
          const nudge =
            st.id === 'kunlun'
              ? [-56, -22]
              : st.id === 'taishan'
                ? [48, 4]
                : st.id === 'zhongshan'
                  ? [-46, 16]
                  : st.id === 'qinling'
                    ? [28, -18]
                    : [0, 0];
          helper.tag(`st-${st.id}`, st.name, sp.x + nudge[0], sp.y + nudge[1], { key: '#e85040', size: 0.74, op: alpha * 0.95 });
        }
      }
      lonLatToVec3(0, 85, globeLabelVec, EARTH_R * 1.04);
      globe.earth.localToWorld(globeLabelVec);
      p = helper.scr(globeLabelVec);
      if (p) helper.tag('arc', `北极海冰 ${Math.round(numOf(state, 'seaIceYear', 2010))}`, p.x, p.y, { key: '#e8f4ff', size: 0.78, op: alpha });
    },

    pick(raycaster, state, engine: LabEngine3DBridge<AntarcticaState>) {
      if (resolveMode(state) !== 'icecap') return;
      for (const pin of stationMarkers) {
        if (raycaster.intersectObject(pin, false)[0]) {
          engine.patchState?.({ stationId: pin.userData.stationId as string });
        }
      }
    },

    dispose() {
      globe.dispose();
      geo.dispose();
      (iceMesh.material as THREE.Material).dispose();
      windGeo.dispose();
      (wind.material as THREE.Material).dispose();
      pengGeo.dispose();
      pengMat.dispose();
      auroraMat.dispose();
      aurora.geometry.dispose();
      disposeObject3D(earthRoot);
      disposeObject3D(iceRoot);
      disposeObject3D(stationRoot);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<AntarcticaState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;