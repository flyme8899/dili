/**
 * `/water` 南水北调 · 立体中国水系（Pattern B · Batch C）
 *
 * 长江/黄河/珠江/松花江河道随 `month` 丰枯呼吸；东/中/西三线发光输水脉 + 京津冀缺水高亮。
 * 状态：month / waterYear / transferLine / reservoirLevel；机位 china / middleRoute / eastRoute / jingjinji。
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
  clearGroup,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  numOf,
  pointOnLonLatPath,
  poseAt,
  strOf,
  tagLonLat,
  xzToLonLat,
} from './_helpersC';

export interface WaterState extends BaseLab3DState {
  month?: number;
  waterYear?: number;
  transferLine?: string;
  reservoirLevel?: number;
  riverKey?: string;
}

type RiverDef = {
  key: string;
  name: string;
  color: string;
  baseR: number;
  path: ReadonlyArray<readonly [number, number]>;
};

const RIVERS: readonly RiverDef[] = [
  {
    key: 'changjiang',
    name: '长江',
    color: '#2f7ab8',
    baseR: 0.07,
    path: [
      [90.5, 33.5],
      [97, 32.5],
      [104, 29.5],
      [106.5, 29.6],
      [111, 30.5],
      [114.3, 30.5],
      [117, 31.5],
      [118.8, 32.0],
      [121.5, 31.2],
    ],
  },
  {
    key: 'huanghe',
    name: '黄河',
    color: '#c48a3a',
    baseR: 0.055,
    path: [
      [96, 35],
      [100.5, 36.5],
      [103, 37.5],
      [106, 39.5],
      [110.5, 40.5],
      [112.5, 37.5],
      [113.5, 35],
      [115, 35.5],
      [118.5, 37.5],
    ],
  },
  {
    key: 'zhujiang',
    name: '珠江',
    color: '#3a9a8a',
    baseR: 0.04,
    path: [
      [104.5, 26],
      [108, 24.5],
      [110, 23.5],
      [112.5, 23.2],
      [113.5, 22.8],
    ],
  },
  {
    key: 'songhua',
    name: '松花江',
    color: '#4a88b8',
    baseR: 0.035,
    path: [
      [127.5, 42.5],
      [126.5, 45],
      [125, 46.5],
      [130, 47.5],
      [132.5, 48],
    ],
  },
];

/** 南水北调三线（示意折线） */
const SNWD = {
  east: [
    [118.8, 32.0],
    [118.5, 34],
    [117.2, 36.5],
    [116.8, 38.5],
    [116.4, 39.9],
  ] as const,
  mid: [
    [111.5, 32.7],
    [112.2, 34.5],
    [113.5, 36],
    [114.2, 38],
    [116.2, 39.8],
  ] as const,
  west: [
    [100.5, 34],
    [102, 36],
    [104, 37.5],
    [106, 38.5],
    [108.5, 39],
  ] as const,
};

const LABEL_POINTS: ReadonlyArray<{ id: string; text: string; lon: number; lat: number; color: string }> = [
  { id: 'bj', text: '京津冀', lon: 116.4, lat: 39.9, color: '#c45c2a' },
  { id: 'djk', text: '丹江口', lon: 111.5, lat: 32.7, color: '#2b67a3' },
  { id: 'sh', text: '长江口', lon: 121.5, lat: 31.2, color: '#2f7ab8' },
  { id: 'hh', text: '黄河口', lon: 118.5, lat: 37.5, color: '#c48a3a' },
];

function monthFlow(month: number): number {
  // 夏秋丰、冬春枯（示意）
  const m = ((month - 1) % 12) + 1;
  if (m >= 6 && m <= 9) return 1.25;
  if (m >= 3 && m <= 5) return 0.95;
  if (m === 10 || m === 11) return 1.05;
  return 0.72;
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<WaterState> {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#d7e4ea', 0.012);
  const lights = addWorldLights(scene, '#fff6e8');
  const terrain = buildChinaTerrain({ tint: 'water' });
  scene.add(terrain.root);

  const riverGroup = new THREE.Group();
  scene.add(riverGroup);
  const snwdGroup = new THREE.Group();
  scene.add(snwdGroup);
  const markerGroup = new THREE.Group();
  scene.add(markerGroup);

  const riverMeshes: Array<{ def: RiverDef; mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = [];
  const rebuildRivers = (flow: number): void => {
    clearGroup(riverGroup);
    riverMeshes.length = 0;
    for (const def of RIVERS) {
      const mesh = buildLonLatTube(def.path, terrain.sampleY, {
        color: def.color,
        radius: def.baseR * flow,
        emissive: def.color,
        emissiveIntensity: 0.25,
      }, 0.05);
      riverGroup.add(mesh);
      riverMeshes.push({ def, mesh, mat: mesh.material as THREE.MeshStandardMaterial });
    }
  };
  rebuildRivers(1);

  const snwdMeshes: Record<string, THREE.Mesh> = {};
  const rebuildSnwd = (): void => {
    clearGroup(snwdGroup);
    const styles: Array<[keyof typeof SNWD, string]> = [
      ['east', '#3aa0d8'],
      ['mid', '#2b67a3'],
      ['west', '#6ec4e8'],
    ];
    for (const [key, color] of styles) {
      const mesh = buildLonLatTube(SNWD[key], terrain.sampleY, {
        color,
        radius: 0.045,
        emissive: color,
        emissiveIntensity: 0.9,
        opacity: 0.95,
      }, 0.1);
      snwdGroup.add(mesh);
      snwdMeshes[key] = mesh;
    }
  };
  rebuildSnwd();

  // 水库柱（丹江口示意）
  const reservoir = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.28, 0.5, 12),
    new THREE.MeshStandardMaterial({
      color: '#3a8ec8',
      transparent: true,
      opacity: 0.75,
      emissive: '#1a5a88',
      emissiveIntensity: 0.4,
    }),
  );
  {
    const { x, z } = lonLatToXZ(111.5, 32.7);
    reservoir.position.set(x, terrain.sampleY(111.5, 32.7) + 0.35, z);
  }
  markerGroup.add(reservoir);

  // 输水指示粒子
  const droplets: THREE.Mesh[] = [];
  for (let i = 0; i < 9; i += 1) {
    const d = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#8fd0ff', emissive: '#4aa8e8', emissiveIntensity: 0.8 }),
    );
    droplets.push(d);
    markerGroup.add(d);
  }

  let themeDark = isDarkTheme();
  let lastFlow = 1;
  let pulseT = 0;
  let animMonth = 7;
  const pathScratch = new THREE.Vector3();
  const scrV = new THREE.Vector3();

  const definition: ThemedWorld3DDefinition<WaterState> = {
    scene,
    exposure: 0.95,
    style: { bgTop: '#cfe0ea', bgBottom: '#eef4f0', sky: '#cfe0ea' },
    theme: { dark: { bgTop: '#0e1620', bgBottom: '#152028', exposure: 0.78, envIntensity: 0.22 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      return `${strOf(state, 'view', 'china')}|${strOf(state, 'transferLine', 'all')}`;
    },

    pose(state, viewKey) {
      const view = viewKey || strOf(state, 'view', 'china');
      if (view === 'middleRoute') return poseAt(112.5, 35.5, terrain.sampleY, { az: -20, el: 42, dist: 16 });
      if (view === 'eastRoute') return poseAt(117.5, 35.5, terrain.sampleY, { az: -40, el: 40, dist: 15 });
      if (view === 'jingjinji') return poseAt(116.4, 39.5, terrain.sampleY, { az: -30, el: 45, dist: 12 });
      return chinaOverviewPose(terrain.sampleY);
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
        if (scene.fog instanceof THREE.FogExp2) scene.fog.color.set(dark ? '#101820' : '#d7e4ea');
      }

      let month = numOf(state, 'month', 7);
      if (boolOf(state, 'play', false)) {
        animMonth = (animMonth + dt * 1.2) % 12;
        month = animMonth < 1 ? 12 : animMonth;
      } else {
        animMonth = month;
      }
      const waterYear = numOf(state, 'waterYear', 2020);
      const yearStress = waterYear >= 1997 && waterYear <= 2002 ? 0.88 : waterYear >= 2010 ? 1.05 : 1;
      const flow = monthFlow(month) * yearStress;
      const riverKey = strOf(state, 'riverKey', 'changjiang');
      if (Math.abs(flow - lastFlow) > 0.02) {
        lastFlow = flow;
        rebuildRivers(flow);
      }
      pulseT += dt;
      const breath = 1 + Math.sin(pulseT * 1.6) * 0.06 * flow;
      for (const item of riverMeshes) {
        item.mesh.scale.set(1, breath, 1);
        const highlight = item.def.key === riverKey;
        item.mat.emissiveIntensity = highlight ? 0.55 + 0.2 * flow : 0.12 + 0.1 * flow;
        item.mat.opacity = highlight ? 1 : 0.82;
      }

      const line = strOf(state, 'transferLine', 'all');
      for (const key of ['east', 'mid', 'west'] as const) {
        const mesh = snwdMeshes[key];
        if (!mesh) continue;
        const on = line === 'all' || line === key || (line === 'middle' && key === 'mid');
        mesh.visible = on;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = on ? 0.75 + Math.sin(pulseT * 3 + key.length) * 0.2 : 0.1;
      }

      const level = clamp01(numOf(state, 'reservoirLevel', 0.7));
      reservoir.scale.y = 0.55 + level * 0.9;
      reservoir.position.y = terrain.sampleY(111.5, 32.7) + reservoir.scale.y * 0.25;

      // 水滴沿当前高亮线路移动
      const activePath =
        line === 'east' ? SNWD.east : line === 'west' ? SNWD.west : line === 'mid' || line === 'middle' ? SNWD.mid : SNWD.mid;
      for (let i = 0; i < droplets.length; i += 1) {
        const t = (pulseT * 0.12 + i / droplets.length) % 1;
        droplets[i].position.copy(pointOnLonLatPath(activePath, t, terrain.sampleY, 0.18, pathScratch));
        droplets[i].visible = line !== 'none';
      }

    },

    labels(helper: World3DLabelHelper, state, alpha) {
      for (const item of LABEL_POINTS) {
        tagLonLat(helper, item.id, item.text, item.lon, item.lat, terrain.sampleY, {
          dot: item.color,
          size: 0.86,
          op: alpha,
        });
      }
      const month = numOf(state, 'month', 7);
      const line = strOf(state, 'transferLine', 'all');
      const lineZh = line === 'east' ? '东线' : line === 'west' ? '西线' : line === 'mid' || line === 'middle' ? '中线' : '三线并输';
      const anchor = helper.scr(scrV.set(0, 2.2, 0));
      if (anchor) {
        helper.hand('meta', `${month} 月径流 · 南水北调${lineZh}`, anchor.x, anchor.y, {
          color: '#2b67a3',
          size: 0.9,
          op: alpha,
        });
      }
      for (const river of RIVERS) {
        const mid = river.path[Math.floor(river.path.length / 2)];
        tagLonLat(helper, `r-${river.key}`, river.name, mid[0], mid[1], terrain.sampleY, {
          key: river.color,
          size: 0.78,
          op: alpha * 0.92,
        }, 0.2);
      }
    },

    pick(raycaster, _state, engine: LabEngine3DBridge<WaterState>) {
      const hits = raycaster.intersectObject(terrain.mesh, false);
      if (!hits[0]) return;
      const lp = hits[0].point.clone();
      terrain.root.worldToLocal(lp);
      const { lon, lat } = xzToLonLat(lp.x, lp.z);
      engine.pickAt3d?.(lon, lat);
    },

    dispose() {
      terrain.dispose();
      clearGroup(riverGroup);
      clearGroup(snwdGroup);
      disposeObject3D(markerGroup);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

const module = createWorldSceneModule<WaterState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;
