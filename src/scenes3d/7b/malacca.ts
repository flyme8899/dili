/**
 * `/malacca` 东南亚十字路口（Pattern B · 对齐 sea-CqdIyIsp.js 四步状态与机位）。
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  H_EXAG_15,
  H_EXAG_32,
  MALACCA_CAM,
  MONTH_ZH,
  SEA_COUNTRIES,
  SEA_EXT,
  aseanMembers,
  heightWorld,
  monsoonWindColor,
  numOf,
  seaElevM,
  seaLat,
  seaLon,
  seaToX,
  seaToZ,
  strOf,
} from './_helpersA';

export interface MalaccaState extends BaseLab3DState {
  country?: string;
  view1?: string;
  month?: number;
  secLat?: number;
  city?: string;
  train?: number;
  year?: number;
  crop?: string;
  river?: string;
}

const CITY_MARKERS = [
  { city: '曼谷', at: [100.5, 13.8] as const, river: 'chao' },
  { city: '河内', at: [105.8, 21] as const, river: 'red' },
  { city: '万象', at: [102.6, 18] as const, river: 'mekong' },
  { city: '金边', at: [104.9, 11.5] as const, river: 'mekong' },
  { city: '仰光', at: [96.2, 16.8] as const, river: 'irawaddy' },
  { city: '吉隆坡', at: [101.7, 3.1] as const, river: 'kelang' },
];

const RAIL_PTS: ReadonlyArray<readonly [number, number]> = [
  [102.7, 22.0],
  [101.0, 21.9],
  [100.8, 20.3],
  [102.4, 19.5],
  [101.8, 18.2],
  [102.3, 17.5],
  [102.6, 16.8],
];

function buildTerrainMesh(exag: number): THREE.Mesh {
  const lon0 = SEA_EXT[0];
  const lon1 = SEA_EXT[2];
  const lat0 = SEA_EXT[1];
  const lat1 = SEA_EXT[3];
  const cols = 64;
  const rows = 48;
  const geo = new THREE.PlaneGeometry(
    seaToX(lon1) - seaToX(lon0),
    seaToZ(lat0) - seaToZ(lat1),
    cols,
    rows,
  );
  // 先把平面放平（法线朝 +Y），再写高程；否则高程会被后面的 rotateX 甩到 -Z，地形竖成墙 / 首帧塌成细带
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cx = (seaToX(lon0) + seaToX(lon1)) / 2;
  const cz = (seaToZ(lat0) + seaToZ(lat1)) / 2;
  const terrainColLand = new THREE.Color('#86b36c');
  const terrainColSea = new THREE.Color('#4f86ab');
  const terrainColScratch = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const lx = cx + px;
    const lz = cz + pz;
    const lon = seaLon(lx);
    const lat = seaLat(lz);
    const h = seaElevM(lon, lat);
    const y = heightWorld(h, exag);
    pos.setXYZ(i, lx, y, lz);
    const c = terrainColScratch.copy(h > 50 ? terrainColLand : terrainColSea);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02, side: THREE.DoubleSide }),
  );
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

function heightAt(lon: number, lat: number, exag: number): number {
  return heightWorld(seaElevM(lon, lat), exag);
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<MalaccaState> {
  const host = _host;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#dfe7ea', 300, 900);
  const hemi = new THREE.HemisphereLight(0xd4e4f0, 0x8f8470, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d8, 2.2);
  sun.position.set(-12, 18, 10);
  sun.castShadow = true;
  scene.add(sun);

  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4);
  const clippingPlanes = [clipPlane];

  const terrain = buildTerrainMesh(H_EXAG_15);
  (terrain.material as THREE.MeshStandardMaterial).clippingPlanes = clippingPlanes;
  scene.add(terrain);

  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshStandardMaterial({
      color: '#5a9cc4',
      transparent: true,
      opacity: 0.42,
      roughness: 0.25,
      depthWrite: false,
      clippingPlanes,
    }),
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = 0.02;
  scene.add(ocean);

  const countryGroup = new THREE.Group();
  scene.add(countryGroup);
  const countryMeshes: Record<string, THREE.Mesh> = {};
  for (const c of SEA_COUNTRIES) {
    const r = c.code === 'IDN' ? 18 : c.code === 'SGP' || c.code === 'BRN' || c.code === 'TLS' ? 2.5 : 8;
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(r, 32),
      new THREE.MeshBasicMaterial({
        color: '#d9d2bd',
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(seaToX(c.label[0]), 0.08, seaToZ(c.label[1]));
    mesh.userData.code = c.code;
    countryGroup.add(mesh);
    countryMeshes[c.code] = mesh;
  }

  const shipGroup = new THREE.Group();
  scene.add(shipGroup);
  const malaccaCurve = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(seaToX(94), 0.1, seaToZ(6)),
    new THREE.Vector3(seaToX(98), 0.1, seaToZ(4.3)),
    new THREE.Vector3(seaToX(100.6), 0.1, seaToZ(3.4)),
    new THREE.Vector3(seaToX(103.8), 0.1, seaToZ(1.3)),
  ],
  false,
  'centripetal',
  );
  const sundaCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(seaToX(94), 0.1, seaToZ(6)),
      new THREE.Vector3(seaToX(104), 0.1, seaToZ(-6)),
      new THREE.Vector3(seaToX(115), 0.1, seaToZ(-7)),
    ],
    false,
    'centripetal',
  );
  const ships: Array<{ mesh: THREE.Group; curve: THREE.CatmullRomCurve3; route: 'malacca' | 'sunda'; t: number; speed: number }> = [];
  for (let i = 0; i < 8; i += 1) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.35, 0.5), new THREE.MeshStandardMaterial({ color: '#2f4a6b' }));
    hull.position.y = 0.18;
    g.add(hull);
    g.scale.setScalar(1.4);
    shipGroup.add(g);
    ships.push({
      mesh: g,
      curve: i % 2 === 0 ? malaccaCurve : sundaCurve,
      route: i % 2 === 0 ? 'malacca' : 'sunda',
      t: i / 8,
      speed: i % 2 === 0 ? 0.012 : 0.018,
    });
  }

  const windCount = 400;
  const windGeo = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2.4, 0.55),
    new THREE.MeshBasicMaterial({ color: '#c8551f', transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    windCount,
  );
  windGeo.frustumCulled = false;
  scene.add(windGeo);

  const cloudGroup = new THREE.Group();
  scene.add(cloudGroup);
  const clouds: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i += 1) {
    const cloud = new THREE.Mesh(
      new THREE.SphereGeometry(3.5, 12, 10),
      new THREE.MeshStandardMaterial({
        color: '#e9edf1',
        transparent: true,
        opacity: 0.75,
        emissive: '#6b7785',
        emissiveIntensity: 0.5,
      }),
    );
    cloud.position.set(seaToX(108 + i * 3), 5 + (i % 3), seaToZ(-2 + (i % 4)));
    cloudGroup.add(cloud);
    clouds.push(cloud);
  }

  // 河流：与 2D 的 river 字段对齐（以前只有一条“湄公河”，且错用了铁路线点）
  const RIVER_PATHS: Record<string, ReadonlyArray<readonly [number, number]>> = {
    mekong: [
      [99.5, 25.5],
      [100.5, 23.5],
      [101.5, 21.5],
      [102.2, 20.0],
      [102.6, 18.0],
      [103.5, 16.5],
      [104.5, 14.5],
      [105.2, 12.5],
      [104.9, 11.5],
      [105.5, 10.5],
      [106.2, 9.8],
    ],
    chao: [
      [99.5, 18.5],
      [100.1, 17.5],
      [100.5, 16.2],
      [100.6, 15.0],
      [100.5, 13.8],
    ],
    red: [
      [103.0, 22.6],
      [104.5, 22.2],
      [105.2, 21.6],
      [105.8, 21.0],
      [106.3, 20.4],
    ],
    irawaddy: [
      [97.2, 24.5],
      [96.6, 22.5],
      [96.0, 20.5],
      [95.3, 18.5],
      [95.8, 16.8],
      [95.2, 15.8],
    ],
    kelang: [
      [101.3, 3.6],
      [101.55, 3.3],
      [101.75, 3.1],
    ],
  };
  const RIVER_ZH: Record<string, string> = {
    mekong: '湄公河',
    chao: '湄南河',
    red: '红河',
    irawaddy: '伊洛瓦底江',
    kelang: '巴生河',
  };
  const rivers = new THREE.Group();
  scene.add(rivers);
  const riverMeshes: Record<string, THREE.Mesh> = {};
  for (const [key, pts] of Object.entries(RIVER_PATHS)) {
    const mat = new THREE.MeshBasicMaterial({ color: '#2f79c2', transparent: true, opacity: 0.85 });
    const curve = new THREE.CatmullRomCurve3(
      pts.map(([lon, lat]) => new THREE.Vector3(seaToX(lon), heightAt(lon, lat, H_EXAG_15) + 0.05, seaToZ(lat))),
      false,
      'centripetal',
    );
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.12, 6, false), mat);
    mesh.userData.river = key;
    rivers.add(mesh);
    riverMeshes[key] = mesh;
  }

  // 作物（2D 的 crop：rice / rubber / oil）：中南半岛上的小片农田色块
  const CROP_ZH: Record<string, string> = { rice: '水稻', rubber: '橡胶', oil: '油棕' };
  const CROP_COLOR: Record<string, string> = { rice: '#8fc85a', rubber: '#2f6b3f', oil: '#c98a2e' };
  const CROP_SPOTS: ReadonlyArray<readonly [number, number]> = [
    [100.5, 15.5],
    [101.2, 14.2],
    [102.8, 15.2],
    [103.5, 13.5],
    [105.5, 16.5],
    [105.2, 18.2],
    [104.2, 20.3],
    [98.5, 17.5],
    [99.2, 15.8],
    [101.8, 12.2],
    [103.0, 11.8],
    [106.5, 14.2],
  ];
  const cropMat = new THREE.MeshStandardMaterial({ color: CROP_COLOR.rice, roughness: 0.9 });
  const cropGeo = new THREE.PlaneGeometry(1.8, 1.3);
  const cropGroup = new THREE.Group();
  const cropPatches: THREE.Mesh[] = [];
  for (const [lon, lat] of CROP_SPOTS) {
    const patch = new THREE.Mesh(cropGeo, cropMat);
    patch.rotation.x = -Math.PI / 2;
    patch.userData.lon = lon;
    patch.userData.lat = lat;
    cropGroup.add(patch);
    cropPatches.push(patch);
  }
  scene.add(cropGroup);

  const sliceGroup = new THREE.Group();
  sliceGroup.visible = false;
  scene.add(sliceGroup);

  const railCurve = new THREE.CatmullRomCurve3(
    RAIL_PTS.map(([lon, lat]) => new THREE.Vector3(seaToX(lon), heightAt(lon, lat, H_EXAG_15) + 0.05, seaToZ(lat))),
    false,
    'centripetal',
  );
  const railLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(railCurve.getPoints(80)),
    new THREE.LineBasicMaterial({ color: '#c0392f' }),
  );
  scene.add(railLine);

  const train = new THREE.Group();
  const loco = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 0.6), new THREE.MeshStandardMaterial({ color: '#b23a38' }));
  loco.position.y = 0.35;
  train.add(loco);
  for (let i = 0; i < 4; i += 1) {
    const car = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.4, 0.5), new THREE.MeshStandardMaterial({ color: '#f6f6f0' }));
    car.position.set(-1.2 - i * 0.95, 0.3, 0);
    train.add(car);
  }
  scene.add(train);

  const cities: THREE.Group[] = [];
  for (const cm of CITY_MARKERS) {
    const g = new THREE.Group();
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 10), new THREE.MeshStandardMaterial({ color: '#fffdf6' }));
    pin.position.y = 0.6;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshStandardMaterial({ color: '#b23a38' }));
    cap.position.y = 1.3;
    g.add(pin, cap);
    cities.push(g);
    scene.add(g);
  }

  let terrainExag = H_EXAG_15;
  let targetExag = H_EXAG_15;
  let lastRebuildExag = H_EXAG_15;
  let clipBlend = 0;
  let trainT = 0.35;
  let lastStep = -1;
  const dummy = new THREE.Object3D();
  const windScratch = new THREE.Vector3();
  const labelScr = new THREE.Vector3();
  const labelOff = new THREE.Vector3();
  const poseScr = new THREE.Vector3();

  const rebuildTerrainHeights = (exag: number, withNormals: boolean): void => {
    const geo = terrain.geometry as THREE.BufferGeometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const lon = seaLon(lx);
      const lat = seaLat(lz);
      pos.setY(i, heightWorld(seaElevM(lon, lat), exag));
    }
    pos.needsUpdate = true;
    if (withNormals) geo.computeVertexNormals();
  };

  const updateClip = (secLat: number, blend: number): void => {
    const zCut = seaToZ(secLat);
    clipPlane.constant = zCut + blend * 0.01;
    clipPlane.normal.set(0, 0, -1);
    sliceGroup.visible = blend > 0.02;
    // 只在真正剖切时才开局部剖剪，否则会把 16°N 以南的整片地形误裁掉
    host.renderer.localClippingEnabled = blend > 0.01;
  };

  const seaPose = (state: MalaccaState, view: string): { target: THREE.Vector3; az: number; el: number; dist: number } => {
    const o = (lon: number, lat: number, y = 0) => poseScr.set(seaToX(lon), y, seaToZ(lat));
    const step = numOf(state, 'step', 0);
    if (step === 0) {
      if (view === 'strait') return { target: o(100.6, 3.4), az: -40, el: 30, dist: 70 };
      if (view === 'scs') return { target: o(108.5, 8), az: 118, el: 22, dist: 150 };
      const cc = state.country ? SEA_COUNTRIES.find((x) => x.code === state.country) : null;
      if (cc) {
        return {
          target: o(cc.label[0], cc.label[1], 0.5),
          az: 6,
          el: 52,
          dist: cc.dist,
        };
      }
      return { target: o(114.5, 7.5), az: 4, el: 56, dist: 300 };
    }
    if (step === 1) {
      if (view === 'mainland') return { target: o(101.5, 15.5, 1), az: 200, el: 34, dist: 150 };
      if (view === 'islands') return { target: o(114, -1, 1), az: 12, el: 34, dist: 170 };
      return { target: o(114.5, 7), az: 4, el: 52, dist: 300 };
    }
    if (step === 2) {
      const sec = numOf(state, 'secLat', 16);
      if (view === 'cut') return { target: o(101, sec + 1.6), az: 0, el: 24, dist: 72 };
      const city = state.city ? CITY_MARKERS.find((x) => x.city === state.city) : null;
      if (city) {
        return { target: o(city.at[0], city.at[1], 0.5), az: 8, el: 44, dist: 55 };
      }
      return { target: o(101.2, 18), az: 6, el: 58, dist: 165 };
    }
    if (view === 'train') {
      const t = THREE.MathUtils.clamp(typeof state.train === 'number' && Number.isFinite(state.train) ? state.train : trainT, 0, 1);
      const p = railCurve.getPointAt(t);
      return { target: poseScr.set(p.x, p.y + 1, p.z), az: 24, el: 38, dist: 72 };
    }
    return { target: o(104, 17), az: 8, el: 52, dist: 190 };
  };

  return {
    scene,
    exposure: 1,
    style: { sky: '#dfe7ea', bgTop: '#dfe7ea', bgBottom: '#f0ebe3' },
    theme: { dark: { bgTop: '#121820', bgBottom: '#1c242c', exposure: 0.88 } },
    cam: MALACCA_CAM,
    clampCam(pos) {
      if (pos.y < -3.5) pos.y = -3.5;
    },
    poseKey(state) {
      const step = numOf(state, 'step', 0);
      // 不含 secLat（连续滑块）：拖剖切纬度不应把相机拽回预设机位
      if (step === 0) return `0|${state.view ?? ''}|${state.country ?? ''}`;
      if (step === 2) return `${state.view}|${state.city ?? ''}`;
      if (step === 3 && state.view === 'train') return 'train';
      return `${step}|${state.view ?? ''}`;
    },
    pose: (state, view) => seaPose(state, view || state.view || ''),
    update(state, dt, elapsed) {
      const step = numOf(state, 'step', 0);
      if (step !== lastStep) {
        lastStep = step;
        clipBlend = step === 2 && state.view === 'cut' ? 0 : 0;
      }
      targetExag = step === 2 ? H_EXAG_32 : H_EXAG_15;
      terrainExag += (targetExag - terrainExag) * Math.min(1, dt * 2.5);
      const settled = Math.abs(targetExag - terrainExag) < 0.05;
      if (settled) terrainExag = targetExag;
      const moved = Math.abs(lastRebuildExag - terrainExag);
      // 夸张系数连续插值时不要每帧重算法线，按可见步长更新顶点
      if (moved > 0.35 || (settled && moved > 1e-3)) {
        rebuildTerrainHeights(terrainExag, settled || moved > 1.2);
        lastRebuildExag = terrainExag;
      }

      const secLat = numOf(state, 'secLat', 16);
      const wantCut = step === 2 && strOf(state, 'view', '') === 'cut';
      clipBlend += ((wantCut ? 1 : 0) - clipBlend) * Math.min(1, dt * 3);
      updateClip(secLat, clipBlend);

      countryGroup.visible = step === 0 || step === 1 || step === 3;
      shipGroup.visible = step === 0;
      windGeo.visible = step === 1;
      cloudGroup.visible = step === 1;
      cropGroup.visible = step === 1;
      rivers.visible = step === 2 || step === 3;
      railLine.visible = step === 3;
      train.visible = step === 3;

      // 2D 的 view1：步骤 0 选航线（malacca / sunda），步骤 1 选天气（noon / storm）
      const view1 = strOf(state, 'view1', '');
      if (shipGroup.visible) {
        for (const s of ships) s.mesh.visible = !view1 || view1 === s.route;
      }
      if (cloudGroup.visible) {
        const storm = view1 === 'storm';
        for (let i = 0; i < clouds.length; i += 1) {
          const cloud = clouds[i];
          const material = cloud.material as THREE.MeshStandardMaterial;
          cloud.scale.setScalar(storm ? 1.55 : 1);
          material.opacity = storm ? 0.92 : 0.75;
          material.color.set(storm ? '#b9c2cc' : '#e9edf1');
        }
      }
      if (cropGroup.visible) {
        const crop = strOf(state, 'crop', 'rice');
        cropMat.color.set(CROP_COLOR[crop] ?? CROP_COLOR.rice);
        for (const patch of cropPatches) {
          const lon = patch.userData.lon as number;
          const lat = patch.userData.lat as number;
          patch.position.set(seaToX(lon), heightAt(lon, lat, terrainExag) + 0.08, seaToZ(lat));
        }
      }
      if (rivers.visible) {
        const river = strOf(state, 'river', 'mekong');
        for (const [key, mesh] of Object.entries(riverMeshes)) {
          const material = mesh.material as THREE.MeshBasicMaterial;
          const on = !river || key === river;
          material.opacity = on ? 0.9 : 0.28;
          material.color.set(on ? '#2f79c2' : '#7fa9c9');
        }
      }

      const sel = strOf(state, 'country', '');
      for (const [code, mesh] of Object.entries(countryMeshes)) {
        const mat = mesh.material as THREE.MeshBasicMaterial;
        if (step === 3) {
          const members = aseanMembers(numOf(state, 'year', 2025));
          mat.color.set(members.has(code) ? '#d9d2bd' : '#c8c0a8');
          mat.opacity = members.has(code) ? 0.72 : 0.35;
        } else {
          mat.color.set(code === sel ? '#e8c3b0' : '#d9d2bd');
          mat.opacity = code === sel ? 0.9 : 0.55;
        }
      }

      if (shipGroup.visible) {
        for (const s of ships) {
          s.t = (s.t + dt * s.speed) % 1;
          const p = s.curve.getPointAt(s.t);
          const q = s.curve.getPointAt(Math.min(1, s.t + 0.004));
          s.mesh.position.copy(p);
          s.mesh.rotation.y = Math.atan2(-(q.z - p.z), q.x - p.x);
        }
      }

      if (windGeo.visible) {
        const month = numOf(state, 'month', 7);
        const summer = month >= 4 && month <= 9;
        (windGeo.material as THREE.MeshBasicMaterial).color.set(monsoonWindColor(month));
        for (let i = 0; i < windCount; i += 1) {
          const lon = SEA_EXT[0] + ((i * 17) % 100) / 100 * (SEA_EXT[2] - SEA_EXT[0]);
          const lat = SEA_EXT[1] + ((i * 31) % 100) / 100 * (SEA_EXT[3] - SEA_EXT[1]);
          const y = heightAt(lon, lat, terrainExag) + 2.8;
          windScratch.set(seaToX(lon) + Math.sin(elapsed + i) * 0.4, y, seaToZ(lat));
          dummy.position.copy(windScratch);
          dummy.rotation.y = summer ? -1.2 : 0.6;
          dummy.scale.set(1, 0.4 + (i % 5) * 0.08, 1);
          dummy.updateMatrix();
          windGeo.setMatrixAt(i, dummy.matrix);
        }
        windGeo.instanceMatrix.needsUpdate = true;
      }

      if (cloudGroup.visible) {
        for (let i = 0; i < clouds.length; i += 1) {
          clouds[i].position.y = 4.5 + Math.sin(elapsed * 0.5 + i) * 0.5;
        }
      }
      if (step === 2) {
        for (let i = 0; i < cities.length; i += 1) {
          const cm = CITY_MARKERS[i];
          const y = heightAt(cm.at[0], cm.at[1], terrainExag);
          cities[i].position.set(seaToX(cm.at[0]), y, seaToZ(cm.at[1]));
          const cap = cities[i].children[1] as THREE.Mesh;
          cap.scale.setScalar(state.city === cm.city ? 1.5 : 1);
        }
      }

      if (train.visible) {
        trainT =
          typeof state.train === 'number' && Number.isFinite(state.train)
            ? THREE.MathUtils.clamp(state.train, 0, 1)
            : (trainT + dt / 40) % 1;
        const pos = railCurve.getPointAt(trainT);
        const next = railCurve.getPointAt(Math.min(1, trainT + 0.003));
        train.position.set(pos.x, pos.y + 0.08, pos.z);
        train.rotation.y = Math.atan2(-(next.z - pos.z), next.x - pos.x);
      }
    },
    labels(helper: World3DLabelHelper, state, alpha) {
      const step = numOf(state, 'step', 0);
      const exag = terrainExag;
      const hAt = (lon: number, lat: number) => heightAt(lon, lat, exag) + 0.3;
      const scr = (lon: number, lat: number) => {
        labelScr.set(seaToX(lon), hAt(lon, lat), seaToZ(lat));
        return helper.scr(labelScr);
      };

      if (step === 0 || step === 3) {
        const members = step === 3 ? aseanMembers(numOf(state, 'year', 2025)) : null;
        for (const c of SEA_COUNTRIES) {
          const p = scr(c.label[0], c.label[1]);
          if (!p) continue;
          helper.hand(`c-${c.code}`, c.name, p.x, p.y, {
            color: state.country === c.code ? '#b23a38' : members && !members.has(c.code) ? 'rgba(43,36,28,0.45)' : 'rgba(43,36,28,0.92)',
            size: c.code === 'SGP' || c.code === 'BRN' || c.code === 'TLS' ? 0.8 : 1.05,
            weight: 900,
            op: alpha,
          });
        }
      }
      if (step === 0) {
        const mal = scr(100.6, 3.4);
        if (mal) helper.tag('malacca', '马六甲海峡', mal.x - helper.fs * 0.4, mal.y, { key: '#b23a38', align: 'right', size: 0.9, op: alpha });
        helper.tag('ve', '高度放大了 15 倍', helper.VW * (helper.VW > 760 ? 0.3 : 0.5), helper.VH - helper.fs * 3.2, {
          size: 0.8,
          op: alpha * 0.9,
        });
      }
      if (step === 1) {
        const m = numOf(state, 'month', 7);
        const summer = m >= 4 && m <= 9;
        helper.tag(
          'wind',
          `${MONTH_ZH[Math.round(m)]}的近地面风${m === 3 || m === 10 ? '（季风转换）' : summer ? '：中南半岛吹西南季风' : '：中南半岛吹东北季风'}`,
          helper.VW * (helper.VW > 760 ? 0.3 : 0.5),
          helper.VH - helper.fs * 3.2,
          { dot: monsoonWindColor(m), size: 0.86, op: alpha },
        );
        if (clouds[1]) {
          labelOff.copy(clouds[1].position);
          labelOff.y += 5.6;
          const cb = helper.scr(labelOff);
          if (cb) helper.tag('cb', '积雨云：午后的对流雨', cb.x, cb.y, { size: 0.8, op: alpha });
        }
        const crop = strOf(state, 'crop', 'rice');
        const view1 = strOf(state, 'view1', '');
        labelScr.set(seaToX(100.5), heightAt(100.5, 15.5, exag) + 1.2, seaToZ(15.5));
        const cropAt = helper.scr(labelScr);
        if (cropAt) {
          helper.tag('crop', `作物：${CROP_ZH[crop] ?? CROP_ZH.rice}（${view1 === 'storm' ? '午后对流雨' : '热带雨林气候'}）`, cropAt.x, cropAt.y, {
            key: CROP_COLOR[crop] ?? CROP_COLOR.rice,
            size: 0.82,
            op: alpha,
          });
        }
      }
      if (step === 2) {
        helper.tag('ve', '高度放大了 32 倍', helper.VW * (helper.VW > 760 ? 0.3 : 0.5), helper.VH - helper.fs * 3.2, {
          size: 0.8,
          op: alpha * 0.9,
        });
        if (clipBlend > 0.5) {
          const cut = scr(101, numOf(state, 'secLat', 16));
          if (cut) {
            helper.tag('cut', `切口 · 北纬 ${numOf(state, 'secLat', 16).toFixed(1)}°`, cut.x, cut.y, {
              fill: '#2b67a3',
              color: '#fffdf6',
              size: 0.86,
              op: alpha * clipBlend,
            });
          }
        }
        const river = strOf(state, 'river', '');
        if (river && RIVER_PATHS[river]) {
          const mid = RIVER_PATHS[river][Math.floor(RIVER_PATHS[river].length / 2)];
          const at = scr(mid[0], mid[1]);
          if (at) helper.tag('river', RIVER_ZH[river] ?? river, at.x, at.y, { key: '#2f79c2', size: 0.82, op: alpha });
        }
        for (const cm of CITY_MARKERS) {
          if (clipBlend > 0.5 && cm.at[1] < numOf(state, 'secLat', 16)) continue;
          const p = scr(cm.at[0], cm.at[1]);
          if (p) helper.tag(`ct-${cm.city}`, cm.city, p.x, p.y, { dot: '#b23a38', size: state.city === cm.city ? 0.92 : 0.8, op: alpha });
        }
      }
      if (step === 3) {
        labelOff.copy(train.position).y += 1.2;
        const tr = helper.scr(labelOff);
        if (tr) helper.tag('train', '中老铁路的列车', tr.x, tr.y - helper.fs * 0.5, { dot: '#2e8b57', size: 0.8, op: alpha });
        helper.tag(
          'asean',
          `红线：中老铁路（示意） · ${numOf(state, 'year', 2025)} 年东盟 ${aseanMembers(numOf(state, 'year', 2025)).size} 国`,
          helper.VW * (helper.VW > 760 ? 0.3 : 0.5),
          helper.VH - helper.fs * 3.2,
          { size: 0.8, op: alpha * 0.9 },
        );
      }
    },
    pick(raycaster, state, engine: LabEngine3DBridge<MalaccaState>) {
      const step = numOf(state, 'step', 0);
      if (step !== 0 && step !== 2) return;
      const hit = raycaster.intersectObject(terrain, false)[0];
      if (!hit) return;
      const p = hit.point;
      const lon = seaLon(p.x);
      const lat = seaLat(p.z);
      engine.pickAt3d?.(lon, lat, step === 0 ? 'country' : 'city');
    },
    hover(raycaster, state) {
      const step = numOf(state, 'step', 0);
      return (step === 0 || step === 2) && raycaster.intersectObject(terrain, false).length > 0;
    },
    dispose() {
      host.renderer.localClippingEnabled = false;
      terrain.geometry.dispose();
      (terrain.material as THREE.Material).dispose();
      ocean.geometry.dispose();
      (ocean.material as THREE.Material).dispose();
      windGeo.geometry.dispose();
      (windGeo.material as THREE.Material).dispose();
      for (const c of clouds) {
        c.geometry.dispose();
        (c.material as THREE.Material).dispose();
      }
      rivers.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) (m.material as THREE.Material).dispose();
      });
      cropGeo.dispose();
      cropMat.dispose();
      railLine.geometry.dispose();
      (railLine.material as THREE.Material).dispose();
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<MalaccaState>((host) => buildWorld(host));