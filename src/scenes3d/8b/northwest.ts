/**
 * `/northwest` 西北干旱梯度 · 雨云西移 + 坎儿井剖面
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  clamp,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  makeBoxBuilding,
  numOf,
  nwRainMm,
  nwVegetationColor,
  poseAt,
  resolveSceneMode,
  strOf,
  tagLonLat,
  xzToLonLat,
} from './_helpersB';

export interface NorthwestState extends BaseLab3DState {
  sceneMode?: string;
  cloudLon?: number;
  karezFlow?: number;
  agriRegion?: string;
}

type NwMode = 'nwMap' | 'karez' | 'karezCut';

const NW_MODES: readonly NwMode[] = ['nwMap', 'karez', 'karezCut'];

const AGRI_MARKS: ReadonlyArray<{ key: string; name: string; lon: number; lat: number }> = [
  { key: 'hetao', name: '河套平原', lon: 107.5, lat: 40.8 },
  { key: 'ningxia', name: '宁夏平原', lon: 106.2, lat: 38.5 },
  { key: 'hexi', name: '河西走廊', lon: 99.5, lat: 39.2 },
  { key: 'xinjiang', name: '新疆绿洲', lon: 87.5, lat: 41.5 },
];

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<NorthwestState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#fff4d8');
  const terrainBundle = buildChinaTerrain({ tint: 'natural' });
  scene.add(terrainBundle.root);
  const { mesh: terrainMesh, sampleY, dispose: disposeTerrain } = terrainBundle;

  const mapRoot = new THREE.Group();
  const karezRoot = new THREE.Group();
  scene.add(mapRoot, karezRoot);
  karezRoot.visible = false;

  // 按经度着色西北植被带（顶面叠加薄片）
  const overlayVerts: THREE.Mesh[] = [];
  for (let lon = 82; lon <= 118; lon += 1.8) {
    for (let lat = 35; lat <= 48; lat += 1.6) {
      const { x, z } = lonLatToXZ(lon, lat);
      const y = sampleY(lon, lat);
      if (y < 0.02) continue;
      const patch = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.04, 0.5),
        new THREE.MeshStandardMaterial({ color: nwVegetationColor(lon), roughness: 0.9 }),
      );
      patch.position.set(x, y + 0.03, z);
      patch.userData.patchLon = lon;
      mapRoot.add(patch);
      overlayVerts.push(patch);
    }
  }

  const cloud = new THREE.Group();
  const cloudBody = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 12, 10),
    new THREE.MeshStandardMaterial({ color: '#e8eef4', transparent: true, opacity: 0.75, roughness: 1 }),
  );
  cloud.add(cloudBody);
  for (let i = 0; i < 4; i += 1) {
    const puff = cloudBody.clone();
    puff.scale.setScalar(0.55 + (i % 2) * 0.2);
    puff.position.set((i - 1.5) * 0.35, 0.1 + (i % 2) * 0.08, (i % 3) * 0.15);
    cloud.add(puff);
  }
  cloud.position.set(0, 2.2, 0);
  mapRoot.add(cloud);

  const rainDrops: THREE.Points | null = (() => {
    const n = 48;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      pos[i * 3] = (Math.random() - 0.5) * 0.6;
      pos[i * 3 + 1] = Math.random() * 0.8;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return new THREE.Points(geo, new THREE.PointsMaterial({ color: '#88b8e0', size: 0.05, transparent: true, opacity: 0.6 }));
  })();
  cloud.add(rainDrops);

  const jiuquan = makeBoxBuilding(0.2, 0.55, 0.2, '#d0d8e0', { emissive: '#ff6a3a', emissiveIntensity: 0.35 });
  const jq = lonLatToXZ(100.3, 40.9);
  jiuquan.position.set(jq.x, sampleY(100.3, 40.9) + 0.1, jq.z);
  mapRoot.add(jiuquan);

  // 坎儿井剖面沙盘
  karezRoot.position.set(11.4, 0.1, 1.2);
  const cutBase = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 0.18, 3.8),
    new THREE.MeshStandardMaterial({ color: '#a09078', roughness: 0.92 }),
  );
  karezRoot.add(cutBase);

  const layers: Array<{ name: string; color: string; y: number; h: number }> = [
    { name: '天山冰雪', color: '#eef2f8', y: 1.9, h: 0.45 },
    { name: '砾石透水层', color: '#b8a890', y: 1.35, h: 0.5 },
    { name: '粘土隔水层', color: '#8a7868', y: 0.85, h: 0.35 },
    { name: '地下暗渠', color: '#2a5068', y: 0.55, h: 0.22 },
  ];
  for (const layer of layers) {
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, layer.h, 1.2),
      new THREE.MeshStandardMaterial({ color: layer.color, roughness: 0.88 }),
    );
    block.position.set(0, layer.y, -0.6);
    karezRoot.add(block);
  }

  const shafts: THREE.Mesh[] = [];
  for (let i = 0; i < 7; i += 1) {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 1.4, 8),
      new THREE.MeshStandardMaterial({ color: '#6a5a48', roughness: 0.85 }),
    );
    shaft.position.set(-2.8 + i * 0.85, 0.75, 0.2);
    karezRoot.add(shaft);
    shafts.push(shaft);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.03, 6, 14),
      new THREE.MeshStandardMaterial({ color: '#e4d8c4', roughness: 0.85 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(shaft.position.x, 1.48, shaft.position.z);
    karezRoot.add(rim);
  }

  const channel = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 0.1, 0.18),
    new THREE.MeshStandardMaterial({
      color: '#4ac0ff',
      emissive: '#2088d0',
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.88,
    }),
  );
  channel.position.set(0, 0.52, 0.2);
  karezRoot.add(channel);

  const openDitch = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.08, 0.16),
    new THREE.MeshStandardMaterial({ color: '#5ab0e0', roughness: 0.3 }),
  );
  openDitch.position.set(3.2, 0.35, 0.35);
  karezRoot.add(openDitch);

  const laoba = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.4, 0.2, 16),
    new THREE.MeshStandardMaterial({ color: '#4a8aaa', transparent: true, opacity: 0.65 }),
  );
  laoba.position.set(3.9, 0.28, 0.5);
  karezRoot.add(laoba);

  const vineyard = new THREE.Group();
  for (let i = 0; i < 8; i += 1) {
    const vine = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.04, 0.35, 6),
      new THREE.MeshStandardMaterial({ color: '#5a8a42' }),
    );
    vine.position.set(3.5 + (i % 4) * 0.22, 0.2, 0.7 + Math.floor(i / 4) * 0.25);
    vineyard.add(vine);
  }
  karezRoot.add(vineyard);

  const flowCount = 40;
  const flowGeo = new THREE.BufferGeometry();
  const flowPos = new Float32Array(flowCount * 3);
  for (let i = 0; i < flowCount; i += 1) {
    flowPos[i * 3] = -2.8 + Math.random() * 5.6;
    flowPos[i * 3 + 1] = 0.52;
    flowPos[i * 3 + 2] = 0.2;
  }
  flowGeo.setAttribute('position', new THREE.BufferAttribute(flowPos, 3));
  const flowPts = new THREE.Points(
    flowGeo,
    new THREE.PointsMaterial({ color: '#a0e8ff', size: 0.06, transparent: true, opacity: 0.85 }),
  );
  karezRoot.add(flowPts);

  let themeDark = isDarkTheme();
  let time = 0;
  const scrV = new THREE.Vector3();
  const vegCol = new THREE.Color();

  const setMode = (mode: NwMode): void => {
    const karez = mode === 'karez' || mode === 'karezCut';
    mapRoot.visible = !karez;
    karezRoot.visible = karez;
    terrainMesh.visible = !karez;
    terrainBundle.root.children.forEach((c) => {
      if (c !== terrainMesh) c.visible = !karez;
    });
  };

  const definition: ThemedWorld3DDefinition<NorthwestState> = {
    scene,
    exposure: 0.92,
    style: { bgTop: '#e8dcc8', bgBottom: '#f0ece0' },
    theme: { dark: { bgTop: '#12100c', bgBottom: '#1a1814', exposure: 0.72 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      const mode = resolveSceneMode(state, 'sceneMode', state.view, NW_MODES, 'nwMap');
      if (mode === 'nwMap') {
        const lonBand = Math.round(numOf(state, 'cloudLon', 115) / 5) * 5;
        return `${mode}|${lonBand}|${strOf(state, 'agriRegion', 'hexi')}`;
      }
      return mode;
    },

    pose(state, viewKey) {
      const mode = resolveSceneMode(state, 'sceneMode', viewKey || state.view, NW_MODES, 'nwMap');
      if (mode === 'karez' || mode === 'karezCut') {
        return {
          target: new THREE.Vector3(11.4, 0.9, 1.2),
          az: mode === 'karezCut' ? -5 : -28,
          el: mode === 'karezCut' ? 22 : 36,
          dist: mode === 'karezCut' ? 6.5 : 9,
        };
      }
      const lon = numOf(state, 'cloudLon', 115);
      return poseAt(lon, 40, sampleY, { dist: 20, el: 50, az: -28 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      time += dt;
      const mode = resolveSceneMode(state, 'sceneMode', state.view, NW_MODES, 'nwMap');
      setMode(mode);

      const cloudLon = clamp(numOf(state, 'cloudLon', 115), 78, 118);
      const { x, z } = lonLatToXZ(cloudLon, 42);
      cloud.position.set(x, sampleY(cloudLon, 42) + 1.5, z);
      const rain = nwRainMm(cloudLon);
      const scale = 0.45 + (rain / 520) * 0.9;
      cloud.scale.setScalar(scale);
      const rp = flowGeo.getAttribute('position') as THREE.BufferAttribute;
      if (rainDrops) {
        rainDrops.visible = rain > 180;
        (rainDrops.material as THREE.PointsMaterial).opacity = clamp(rain / 400, 0, 0.65);
        const rainAttr = rainDrops.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < rainAttr.count; i += 1) {
          let y = rainAttr.getY(i) - dt * (2 + rain / 200);
          if (y < 0) y = 0.8;
          rainAttr.setY(i, y);
        }
        rainAttr.needsUpdate = true;
      }

      for (const p of overlayVerts) {
        const baseLon = typeof p.userData.patchLon === 'number' ? p.userData.patchLon : cloudLon;
        const near = Math.abs(p.position.x - x) < 1.4;
        (p.material as THREE.MeshStandardMaterial).color.copy(nwVegetationColor(near ? cloudLon : baseLon, vegCol));
      }

      jiuquan.scale.y = 1 + Math.sin(time * 2) * 0.05;

      if (karezRoot.visible) {
        const flow = Math.max(0.1, Math.min(1.5, numOf(state, 'karezFlow', 0.7)));
        for (let i = 0; i < flowCount; i += 1) {
          let px = rp.getX(i) + dt * (0.4 + flow);
          if (px > 3.3) px = -2.8;
          rp.setX(i, px);
          rp.setY(i, 0.52 + Math.sin(time * 5 + i) * 0.02);
        }
        rp.needsUpdate = true;
        (channel.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.45 + flow * 0.45;
      }
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveSceneMode(state, 'sceneMode', state.view, NW_MODES, 'nwMap');
      if (mode === 'karez' || mode === 'karezCut') {
        const p = helper.scr(scrV.set(11.4, 2.0, 1.2));
        if (p) helper.tag('kz', '坎儿井 · 暗渠防蒸发', p.x, p.y, { key: '#4ac0ff', size: 0.94, op: alpha });
        const s = helper.scr(scrV.set(9.5, 0.85, 1.5));
        if (s) helper.hand('shaft', '竖井 → 暗渠 → 涝坝', s.x, s.y, { color: '#6a5a48', size: 0.82, op: alpha });
        return;
      }
      const lon = numOf(state, 'cloudLon', 115);
      const rain = Math.round(nwRainMm(lon));
      const cscr = helper.scr(cloud.position);
      if (cscr) {
        helper.tag('cloud', `雨云 · 约 ${rain} mm`, cscr.x, cscr.y, { key: '#c8d8e8', size: 0.9, op: alpha });
      }
      tagLonLat(helper, 'jq', '酒泉发射中心', 100.3, 40.9, sampleY, { key: '#ff6a3a', size: 0.85, op: alpha });
      const agri = strOf(state, 'agriRegion', 'hexi');
      for (const m of AGRI_MARKS) {
        tagLonLat(helper, m.key, m.name, m.lon, m.lat, sampleY, {
          size: m.key === agri ? 0.88 : 0.75,
          op: alpha,
          key: m.key === agri ? '#6f9a4a' : undefined,
        });
      }
      tagLonLat(helper, 'nw', '西北内陆', 95, 42, sampleY, { size: 0.82, op: alpha, dot: '#c9a24a' });
    },

    pick(raycaster, state, engine: LabEngine3DBridge<NorthwestState>) {
      if (resolveSceneMode(state, 'sceneMode', state.view, NW_MODES, 'nwMap') !== 'nwMap') return;
      const hit = raycaster.intersectObject(terrainMesh, false)[0];
      if (!hit) return;
      const { lon, lat } = xzToLonLat(hit.point.x, hit.point.z);
      engine.pickAt3d?.(lon, lat, 'northwest');
    },

    dispose() {
      releaseWorldResources(scene);
      disposeTerrain();
      flowGeo.dispose();
      (flowPts.material as THREE.Material).dispose();
      if (rainDrops) {
        rainDrops.geometry.dispose();
        (rainDrops.material as THREE.Material).dispose();
      }
      disposeObject3D(mapRoot);
      disposeObject3D(karezRoot);
    },
  };

  return definition;
}

const module = createWorldSceneModule<NorthwestState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;