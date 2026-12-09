/**
 * `/ricewheat` 农业 · 南稻北麦 + 智能温室（Pattern B · Batch C）
 *
 * 双场景：chinaAgri（秦岭—淮河南北水田/麦浪 + 四带熟制随 month 变色）与 greenhouse（智能温室漫游）。
 * 状态：sceneMode / month / cropLayer / greenhouseTemp / greenhouseLight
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
  buildLonLatTube,
  chinaOverviewPose,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  makeBoxBuilding,
  numOf,
  poseAt,
  strOf,
  tagLonLat,
} from './_helpersC';

export interface RiceWheatState extends BaseLab3DState {
  sceneMode?: string;
  month?: number;
  cropLayer?: string;
  greenhouseTemp?: number;
  greenhouseLight?: number;
}

const QINLING_HUAIHE: ReadonlyArray<readonly [number, number]> = [
  [104, 34],
  [108, 34],
  [111, 33.5],
  [114, 33],
  [117, 33],
  [119.5, 33.2],
];

const LINE_400MM: ReadonlyArray<readonly [number, number]> = [
  [118, 50],
  [116, 45],
  [112, 40],
  [108, 36],
  [104, 33],
  [100, 30],
  [95, 28],
];

const CROP_ZONES: ReadonlyArray<{
  key: string;
  name: string;
  lon: number;
  lat: number;
  kind: 'rice' | 'wheat' | 'pasture' | 'oasis';
}> = [
  { key: 'dongbei', name: '东北春麦/玉米', lon: 125, lat: 45, kind: 'wheat' },
  { key: 'huabei', name: '华北冬小麦', lon: 115, lat: 36, kind: 'wheat' },
  { key: 'changjiang', name: '长江水稻', lon: 115, lat: 30, kind: 'rice' },
  { key: 'huanan', name: '华南双季稻', lon: 113, lat: 23.5, kind: 'rice' },
  { key: 'nw', name: '西北牧区', lon: 100, lat: 40, kind: 'pasture' },
  { key: 'xj', name: '绿洲农业', lon: 86, lat: 41, kind: 'oasis' },
];

function wheatColor(month: number): string {
  if (month >= 3 && month <= 5) return '#7f9a4a';
  if (month >= 6 && month <= 7) return '#c9b24a';
  if (month >= 8 && month <= 10) return '#a8883a';
  return '#8a9a6e';
}

function riceColor(month: number): string {
  if (month >= 4 && month <= 6) return '#5f9a58';
  if (month >= 7 && month <= 9) return '#3f7a48';
  if (month === 10) return '#8aaa4a';
  return '#6a8a78';
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<RiceWheatState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#fff3d8');
  const terrain = buildChinaTerrain({ tint: 'agri' });
  scene.add(terrain.root);

  const mapRoot = new THREE.Group();
  scene.add(mapRoot);
  const greenRoot = new THREE.Group();
  scene.add(greenRoot);
  greenRoot.visible = false;

  // 秦岭—淮河光幕
  const divide = buildLonLatTube(QINLING_HUAIHE, terrain.sampleY, {
    color: '#e07030',
    radius: 0.05,
    emissive: '#e07030',
    emissiveIntensity: 0.85,
  }, 0.12);
  mapRoot.add(divide);

  const line400 = buildLonLatTube(LINE_400MM, terrain.sampleY, {
    color: '#4aa0c8',
    radius: 0.035,
    emissive: '#2a7098',
    emissiveIntensity: 0.55,
    opacity: 0.9,
  }, 0.1);
  mapRoot.add(line400);

  // 作物色块（Instanced 薄板）
  const patchGeo = new THREE.BoxGeometry(0.85, 0.06, 0.85);
  const riceMat = new THREE.MeshStandardMaterial({ color: riceColor(7), roughness: 0.85, metalness: 0.05 });
  const wheatMat = new THREE.MeshStandardMaterial({ color: wheatColor(6), roughness: 0.88 });
  const pastureMat = new THREE.MeshStandardMaterial({ color: '#7a9a5a', roughness: 0.9 });
  const oasisMat = new THREE.MeshStandardMaterial({ color: '#5aaa6a', emissive: '#2a6a3a', emissiveIntensity: 0.2 });

  const patches: Array<{ mesh: THREE.Mesh; kind: string; lon: number; lat: number }> = [];
  for (const zone of CROP_ZONES) {
    const mat =
      zone.kind === 'rice' ? riceMat
        : zone.kind === 'wheat' ? wheatMat
          : zone.kind === 'pasture' ? pastureMat
            : oasisMat;
    const mesh = new THREE.Mesh(patchGeo, mat);
    const { x, z } = lonLatToXZ(zone.lon, zone.lat);
    mesh.position.set(x, terrain.sampleY(zone.lon, zone.lat) + 0.05, z);
    mesh.userData.zoneKey = zone.key;
    mapRoot.add(mesh);
    patches.push({ mesh, kind: zone.kind, lon: zone.lon, lat: zone.lat });
    // 周围散布小块
    for (let i = 0; i < 5; i += 1) {
      const m = new THREE.Mesh(patchGeo, mat);
      const ang = (i / 5) * Math.PI * 2;
      m.position.set(x + Math.cos(ang) * 1.1, mesh.position.y, z + Math.sin(ang) * 0.9);
      m.scale.setScalar(0.55 + (i % 3) * 0.1);
      mapRoot.add(m);
      patches.push({ mesh: m, kind: zone.kind, lon: zone.lon, lat: zone.lat });
    }
  }

  // 水面水田镜面（南方）
  const paddyMat = new THREE.MeshStandardMaterial({
    color: '#3a7a68',
    metalness: 0.35,
    roughness: 0.25,
    transparent: true,
    opacity: 0.72,
  });
  for (const [lon, lat] of [
    [116, 29.5],
    [113, 28],
    [119, 30.5],
    [112, 24],
  ] as const) {
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.7, 20), paddyMat);
    water.rotation.x = -Math.PI / 2;
    const { x, z } = lonLatToXZ(lon, lat);
    water.position.set(x, terrain.sampleY(lon, lat) + 0.04, z);
    mapRoot.add(water);
  }

  // ── 智能温室 ──
  const gh = new THREE.Group();
  gh.position.set(12, 0.15, 1.5);
  greenRoot.add(gh);

  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 0.12, 4.4),
    new THREE.MeshStandardMaterial({ color: '#d8d2c4', roughness: 0.85 }),
  );
  floor.position.y = 0;
  gh.add(floor);

  const glassMat = new THREE.MeshStandardMaterial({
    color: '#cfe8f4',
    transparent: true,
    opacity: 0.28,
    roughness: 0.15,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.8, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), glassMat);
  dome.position.y = 0.06;
  gh.add(dome);

  const frameMat = new THREE.MeshStandardMaterial({ color: '#8aa0b0', metalness: 0.55, roughness: 0.4 });
  for (let i = 0; i < 6; i += 1) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.4, 0.06), frameMat);
    beam.position.set(-2.2 + i * 0.88, 1.2, -1.8);
    gh.add(beam);
  }

  // 无土栽培架
  const racks: THREE.Group[] = [];
  for (let r = 0; r < 3; r += 1) {
    const rack = new THREE.Group();
    rack.position.set(-1.6 + r * 1.5, 0.1, 0.2);
    for (let level = 0; level < 3; level += 1) {
      const shelf = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.05, 2.2),
        new THREE.MeshStandardMaterial({ color: '#9aa8b4', metalness: 0.4, roughness: 0.45 }),
      );
      shelf.position.y = 0.35 + level * 0.55;
      rack.add(shelf);
      for (let p = 0; p < 6; p += 1) {
        const plant = new THREE.Mesh(
          new THREE.SphereGeometry(0.08, 8, 8),
          new THREE.MeshStandardMaterial({ color: '#4c9a4a', roughness: 0.7 }),
        );
        plant.position.set(-0.4 + (p % 3) * 0.4, 0.45 + level * 0.55, -0.7 + Math.floor(p / 3) * 0.9);
        rack.add(plant);
      }
    }
    gh.add(rack);
    racks.push(rack);
  }

  // 补光灯
  const growLights: THREE.PointLight[] = [];
  for (let i = 0; i < 3; i += 1) {
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.06, 0.2),
      new THREE.MeshStandardMaterial({ color: '#222', emissive: '#ff6ad5', emissiveIntensity: 0.8 }),
    );
    lamp.position.set(-1.5 + i * 1.5, 2.35, 0.2);
    gh.add(lamp);
    const pl = new THREE.PointLight('#ff80e0', 0.6, 4);
    pl.position.copy(lamp.position);
    gh.add(pl);
    growLights.push(pl);
  }

  // 雾化粒子
  const mistGeo = new THREE.BufferGeometry();
  const mistCount = 120;
  const mistPos = new Float32Array(mistCount * 3);
  for (let i = 0; i < mistCount; i += 1) {
    mistPos[i * 3] = (Math.random() - 0.5) * 4;
    mistPos[i * 3 + 1] = 0.4 + Math.random() * 1.6;
    mistPos[i * 3 + 2] = (Math.random() - 0.5) * 2.5;
  }
  mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
  const mist = new THREE.Points(
    mistGeo,
    new THREE.PointsMaterial({ color: '#dff4ff', size: 0.05, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  gh.add(mist);

  const sensor = makeBoxBuilding(0.2, 0.35, 0.2, '#e8eef4', { emissive: '#4ac8ff', emissiveIntensity: 0.5 });
  sensor.position.set(2.2, 0, 1.4);
  gh.add(sensor);

  let themeDark = isDarkTheme();
  let time = 0;
  let animMonth = 6;
  const resolveMode = (state: RiceWheatState, viewKey?: string): 'chinaAgri' | 'greenhouse' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'greenhouseInside' || v === 'greenhouse') return 'greenhouse';
    if (v === 'chinaAgri' || v === 'divide') return 'chinaAgri';
    const m = strOf(state, 'sceneMode', 'chinaAgri');
    return m === 'greenhouse' || m === 'greenhouseInside' ? 'greenhouse' : 'chinaAgri';
  };

  const scrV = new THREE.Vector3();
  const poseT = new THREE.Vector3();

  const definition: ThemedWorld3DDefinition<RiceWheatState> = {
    scene,
    exposure: 0.96,
    style: { bgTop: '#dde8c8', bgBottom: '#f3efe0' },
    theme: { dark: { bgTop: '#10160e', bgBottom: '#1a2018', exposure: 0.78 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      const mode = resolveMode(state);
      return `${mode}|${strOf(state, 'view', '')}|${numOf(state, 'month', 6)}`;
    },

    pose(state, viewKey) {
      const mode = resolveMode(state, viewKey);
      if (mode === 'greenhouse') {
        return { target: poseT.set(12, 1.1, 1.5), az: 20, el: 18, dist: 6.5 };
      }
      if (viewKey === 'chinaAgri') return chinaOverviewPose(terrain.sampleY);
      return poseAt(114, 33, terrain.sampleY, { az: -30, el: 48, dist: 18 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      const playing = boolOf(state, 'play', false);
      time += playing ? dt : 0;
      const mode = resolveMode(state);
      const inGh = mode === 'greenhouse';
      mapRoot.visible = !inGh;
      greenRoot.visible = inGh;

      let month = Math.round(numOf(state, 'month', 6));
      if (playing && !inGh) {
        animMonth = (animMonth + dt * 1.0) % 12;
        month = animMonth < 1 ? 12 : Math.round(animMonth);
      } else {
        animMonth = month;
      }
      riceMat.color.set(riceColor(month));
      wheatMat.color.set(wheatColor(month));
      pastureMat.color.set(month >= 5 && month <= 9 ? '#6f9a4a' : '#8a9a6e');

      const layer = strOf(state, 'cropLayer', 'all');
      for (const p of patches) {
        p.mesh.visible =
          layer === 'all' ||
          layer === '' ||
          layer === p.kind ||
          (layer === 'ricewheat' && (p.kind === 'rice' || p.kind === 'wheat'));
      }

      const temp = numOf(state, 'greenhouseTemp', 26);
      const light = numOf(state, 'greenhouseLight', 0.7);
      for (const pl of growLights) {
        pl.intensity = 0.25 + light * 1.1;
        pl.color.set(temp > 30 ? '#ff90c8' : '#ff80e0');
      }
      (mist.material as THREE.PointsMaterial).opacity = 0.25 + Math.min(1, Math.abs(temp - 24) / 20) * 0.35;
      const pos = mist.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < mistCount; i += 1) {
        let y = pos.getY(i) + dt * 0.15;
        if (y > 2.2) y = 0.35;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;

      // 培养架轻微呼吸
      for (let i = 0; i < racks.length; i += 1) {
        racks[i].position.y = 0.1 + Math.sin(time * 1.2 + i) * 0.01;
      }
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveMode(state);
      if (mode === 'greenhouse') {
        const temp = numOf(state, 'greenhouseTemp', 26);
        const light = numOf(state, 'greenhouseLight', 0.7);
        const p = helper.scr(scrV.set(12, 2.6, 1.5));
        if (p) {
          helper.tag('gh', `智能温室 · ${temp.toFixed(0)}℃ · 光照 ${(light * 100).toFixed(0)}%`, p.x, p.y, {
            key: '#4c9a4a',
            size: 0.92,
            op: alpha,
          });
        }
        const note = helper.scr(scrV.set(14.2, 1.2, 2.9));
        if (note) helper.hand('sensor', '温湿光 / CO₂ 传感器', note.x, note.y, { color: '#4ac8ff', size: 0.8, op: alpha });
        return;
      }
      tagLonLat(helper, 'qh', '秦岭—淮河', 112, 33.2, terrain.sampleY, { key: '#e07030', size: 0.9, op: alpha }, 0.3);
      tagLonLat(helper, 'l400', '400mm 等降水量线', 108, 36, terrain.sampleY, { key: '#4aa0c8', size: 0.8, op: alpha }, 0.25);
      for (const zone of CROP_ZONES) {
        tagLonLat(helper, zone.key, zone.name, zone.lon, zone.lat, terrain.sampleY, {
          size: 0.78,
          op: alpha * 0.95,
          dot: zone.kind === 'rice' ? '#3f7a48' : zone.kind === 'wheat' ? '#c9b24a' : '#7a9a5a',
        });
      }
      const month = numOf(state, 'month', 6);
      const anchor = helper.scr(scrV.set(0, 2.3, 0));
      if (anchor) {
        helper.hand('cal', `${month} 月农事 · 南稻北麦`, anchor.x, anchor.y, { color: '#5a7a3a', size: 0.88, op: alpha });
      }
    },

    pick(raycaster, state, engine: LabEngine3DBridge<RiceWheatState>) {
      if (resolveMode(state) !== 'chinaAgri') return;
      const objs = patches.map((p) => p.mesh);
      const hit = raycaster.intersectObjects(objs, false)[0];
      if (!hit) return;
      const key = String(hit.object.userData.zoneKey ?? '');
      const zone = CROP_ZONES.find((z) => z.key === key);
      if (zone) engine.patchState?.({ cropLayer: zone.kind });
    },

    dispose() {
      terrain.dispose();
      disposeObject3D(mapRoot);
      disposeObject3D(greenRoot);
      patchGeo.dispose();
      riceMat.dispose();
      wheatMat.dispose();
      pastureMat.dispose();
      oasisMat.dispose();
      paddyMat.dispose();
      mistGeo.dispose();
      (mist.material as THREE.Material).dispose();
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<RiceWheatState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;
