/**
 * `/industry` 工业 · 东部沿海/长江沿线 + 东数西算（Pattern B · Batch C）
 *
 * 工厂/港口/科技园集群点亮；八大算力枢纽发光数据弧；低碳转型年份色调。
 * 状态：beltFilter / factorySite / showEastDataWest / lowCarbonYear / heavyEquipId
 * 机位：china / coastal / eastDataWest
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
  buildGlowArc,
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

export interface IndustryState extends BaseLab3DState {
  beltFilter?: string;
  factorySite?: string;
  showEastDataWest?: boolean;
  lowCarbonYear?: number;
  heavyEquipId?: string;
}

type Site = {
  key: string;
  name: string;
  lon: number;
  lat: number;
  belt: 'liaozhongnan' | 'jingjintang' | 'huninghang' | 'zhusanjiao' | 'changjiang' | 'west';
  kind: 'factory' | 'port' | 'tech' | 'energy';
};

const SITES: readonly Site[] = [
  { key: 'dalian', name: '大连港', lon: 121.6, lat: 38.9, belt: 'liaozhongnan', kind: 'port' },
  { key: 'shenyang', name: '沈阳装备', lon: 123.4, lat: 41.8, belt: 'liaozhongnan', kind: 'factory' },
  { key: 'tianjin', name: '天津港', lon: 117.2, lat: 39.1, belt: 'jingjintang', kind: 'port' },
  { key: 'tangshan', name: '唐山钢铁', lon: 118.2, lat: 39.6, belt: 'jingjintang', kind: 'factory' },
  { key: 'beijing', name: '北京科创', lon: 116.4, lat: 39.9, belt: 'jingjintang', kind: 'tech' },
  { key: 'shanghai', name: '上海港', lon: 121.5, lat: 31.2, belt: 'huninghang', kind: 'port' },
  { key: 'suzhou', name: '苏南制造', lon: 120.6, lat: 31.3, belt: 'huninghang', kind: 'factory' },
  { key: 'hangzhou', name: '杭州数字', lon: 120.2, lat: 30.3, belt: 'huninghang', kind: 'tech' },
  { key: 'ningbo', name: '宁波舟山港', lon: 121.8, lat: 29.9, belt: 'huninghang', kind: 'port' },
  { key: 'guangzhou', name: '广州港', lon: 113.3, lat: 23.1, belt: 'zhusanjiao', kind: 'port' },
  { key: 'shenzhen', name: '深圳科技', lon: 114.1, lat: 22.5, belt: 'zhusanjiao', kind: 'tech' },
  { key: 'dongguan', name: '东莞制造', lon: 113.8, lat: 23.0, belt: 'zhusanjiao', kind: 'factory' },
  { key: 'wuhan', name: '武汉光谷', lon: 114.3, lat: 30.5, belt: 'changjiang', kind: 'tech' },
  { key: 'chongqing', name: '重庆汽摩', lon: 106.5, lat: 29.6, belt: 'changjiang', kind: 'factory' },
  { key: 'nanjing', name: '南京石化', lon: 118.8, lat: 32.0, belt: 'changjiang', kind: 'factory' },
  { key: 'yibin', name: '宜宾动力', lon: 104.6, lat: 28.8, belt: 'changjiang', kind: 'energy' },
];

/** 东数西算 8 枢纽（示意） */
const HUBS: ReadonlyArray<{ key: string; name: string; lon: number; lat: number; east: boolean }> = [
  { key: 'jingjinji', name: '京津冀', lon: 116.4, lat: 39.9, east: true },
  { key: 'csj', name: '长三角', lon: 121.0, lat: 31.2, east: true },
  { key: 'yuegangao', name: '粤港澳', lon: 113.5, lat: 22.8, east: true },
  { key: 'lucheng', name: '成渝', lon: 104.5, lat: 30.5, east: false },
  { key: 'neimeng', name: '内蒙古', lon: 111.7, lat: 40.8, east: false },
  { key: 'guizhou', name: '贵州', lon: 106.7, lat: 26.6, east: false },
  { key: 'gansu', name: '甘肃', lon: 103.8, lat: 36.0, east: false },
  { key: 'ningxia', name: '宁夏', lon: 106.3, lat: 38.5, east: false },
];

/** 大国重器 → 示意厂址高亮（与 2D heavyEquipId 联动） */
const HEAVY_EQUIP_SITE: Readonly<Record<string, string>> = {
  c919: 'beijing',
  shield: 'nanjing',
  space: 'beijing',
  deepsea: 'dalian',
  hexie: 'shanghai',
  hualong: 'yibin',
  lngship: 'ningbo',
  nev: 'shenzhen',
};

const EDW_LINKS: ReadonlyArray<readonly [string, string]> = [
  ['jingjinji', 'neimeng'],
  ['csj', 'guizhou'],
  ['csj', 'gansu'],
  ['yuegangao', 'guizhou'],
  ['yuegangao', 'ningxia'],
  ['jingjinji', 'gansu'],
  ['csj', 'lucheng'],
  ['yuegangao', 'lucheng'],
];

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<IndustryState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#ffe0c0');
  const terrain = buildChinaTerrain({ tint: 'industry' });
  scene.add(terrain.root);

  const siteGroup = new THREE.Group();
  scene.add(siteGroup);
  const arcGroup = new THREE.Group();
  scene.add(arcGroup);
  const energyGroup = new THREE.Group();
  scene.add(energyGroup);

  const siteMeshes = new Map<string, THREE.Object3D>();

  for (const site of SITES) {
    const g = new THREE.Group();
    const { x, z } = lonLatToXZ(site.lon, site.lat);
    const y = terrain.sampleY(site.lon, site.lat);
    g.position.set(x, y, z);
    g.userData.siteKey = site.key;
    g.userData.belt = site.belt;

    if (site.kind === 'port') {
      const crane = makeBoxBuilding(0.12, 0.55, 0.12, '#6a7a88');
      crane.position.set(0, 0, 0);
      g.add(crane);
      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.06, 0.08),
        new THREE.MeshStandardMaterial({ color: '#c45c2a', metalness: 0.4, roughness: 0.45 }),
      );
      arm.position.set(0.2, 0.55, 0);
      g.add(arm);
      const quay = makeBoxBuilding(0.7, 0.08, 0.35, '#8a96a2');
      g.add(quay);
    } else if (site.kind === 'tech') {
      const tower = makeBoxBuilding(0.28, 0.7, 0.28, '#6a90c0', { emissive: '#3a70c0', emissiveIntensity: 0.35 });
      g.add(tower);
      const glass = makeBoxBuilding(0.22, 0.5, 0.22, '#a8d0f0', { emissive: '#4aa0e8', emissiveIntensity: 0.25 });
      glass.position.set(0.28, 0, 0.1);
      g.add(glass);
    } else if (site.kind === 'energy') {
      const plant = makeBoxBuilding(0.4, 0.35, 0.3, '#7a8a6a');
      g.add(plant);
      const stack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.07, 0.7, 8),
        new THREE.MeshStandardMaterial({ color: '#6a7068' }),
      );
      stack.position.set(0.15, 0.55, 0);
      g.add(stack);
    } else {
      const hall = makeBoxBuilding(0.55, 0.32, 0.4, '#8a7a6a');
      g.add(hall);
      const shed = makeBoxBuilding(0.35, 0.22, 0.5, '#6a7080');
      shed.position.set(0.35, 0, 0.05);
      g.add(shed);
    }

    // 选中光环
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.45, 24),
      new THREE.MeshBasicMaterial({ color: '#ffb84a', transparent: true, opacity: 0.0, side: THREE.DoubleSide }),
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.05;
    halo.name = 'halo';
    g.add(halo);

    siteGroup.add(g);
    siteMeshes.set(site.key, g);
  }

  // 东数西算枢纽与弧
  const hubPos = new Map<string, { lon: number; lat: number }>();
  for (const hub of HUBS) {
    hubPos.set(hub.key, { lon: hub.lon, lat: hub.lat });
    const { x, z } = lonLatToXZ(hub.lon, hub.lat);
    const node = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshStandardMaterial({
        color: hub.east ? '#5aa0ff' : '#7dffb0',
        emissive: hub.east ? '#3a70ff' : '#2ad080',
        emissiveIntensity: 0.9,
      }),
    );
    node.position.set(x, terrain.sampleY(hub.lon, hub.lat) + 0.35, z);
    node.userData.hubKey = hub.key;
    arcGroup.add(node);
  }
  for (const [a, b] of EDW_LINKS) {
    const from = hubPos.get(a)!;
    const to = hubPos.get(b)!;
    arcGroup.add(
      buildGlowArc([from.lon, from.lat], [to.lon, to.lat], terrain.sampleY, '#5ec8ff', 1.8 + Math.random() * 1.2),
    );
  }

  // 风光新能源基地（西部）
  for (const [lon, lat] of [
    [100, 40],
    [95, 38],
    [105, 38],
    [88, 43],
  ] as const) {
    const { x, z } = lonLatToXZ(lon, lat);
    const y = terrain.sampleY(lon, lat);
    for (let i = 0; i < 4; i += 1) {
      const turbine = new THREE.Group();
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.04, 0.7, 6),
        new THREE.MeshStandardMaterial({ color: '#d8dde4', metalness: 0.5, roughness: 0.35 }),
      );
      pole.position.y = 0.35;
      turbine.add(pole);
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.04, 0.06),
        new THREE.MeshStandardMaterial({ color: '#eef2f6' }),
      );
      blade.position.y = 0.7;
      turbine.add(blade);
      turbine.position.set(x + (i - 1.5) * 0.35, y, z + (i % 2) * 0.25);
      turbine.userData.spin = true;
      energyGroup.add(turbine);
    }
    const panel = makeBoxBuilding(0.9, 0.04, 0.5, '#1a3a6a', { emissive: '#1a4a8a', emissiveIntensity: 0.3 });
    panel.position.set(x, y, z - 0.6);
    energyGroup.add(panel);
  }

  let themeDark = isDarkTheme();
  let time = 0;

  const scrV = new THREE.Vector3();

  const definition: ThemedWorld3DDefinition<IndustryState> = {
    scene,
    exposure: 0.9,
    style: { bgTop: '#c8d4e0', bgBottom: '#e8e2d6' },
    theme: { dark: { bgTop: '#0a1018', bgBottom: '#121820', exposure: 0.72 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      return `${strOf(state, 'view', 'china')}|${strOf(state, 'beltFilter', 'all')}|${strOf(state, 'factorySite', '')}|${boolOf(state, 'showEastDataWest', true)}`;
    },

    pose(state, viewKey) {
      const view = viewKey || strOf(state, 'view', 'china');
      if (view === 'coastal') return poseAt(118, 30, terrain.sampleY, { az: -50, el: 42, dist: 18 });
      if (view === 'eastDataWest') return poseAt(108, 36, terrain.sampleY, { az: -20, el: 50, dist: 26 });
      const site =
        SITES.find((s) => s.key === strOf(state, 'factorySite', '')) ??
        (view === 'site' ? SITES[0] : undefined);
      if (site && view !== 'china') return poseAt(site.lon, site.lat, terrain.sampleY, { az: -35, el: 40, dist: 10 });
      return chinaOverviewPose(terrain.sampleY);
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      const playing = boolOf(state, 'play', false);
      time += playing ? dt : 0;

      const filter = strOf(state, 'beltFilter', 'all');
      const selected = strOf(state, 'factorySite', '');
      const heavyEquipId = strOf(state, 'heavyEquipId', 'c919');
      const equipSite = HEAVY_EQUIP_SITE[heavyEquipId] ?? '';
      for (const site of SITES) {
        const obj = siteMeshes.get(site.key);
        if (!obj) continue;
        const on =
          filter === 'all' ||
          filter === '' ||
          filter === site.belt ||
          (filter === 'coastal' && site.belt !== 'changjiang' && site.belt !== 'west') ||
          (filter === 'changjiang' && site.belt === 'changjiang');
        obj.visible = on;
        const halo = obj.getObjectByName('halo') as THREE.Mesh | undefined;
        const equipHit = equipSite && site.key === equipSite;
        if (halo) {
          const mat = halo.material as THREE.MeshBasicMaterial;
          mat.opacity = site.key === selected || equipHit ? 0.75 : 0;
          mat.color.set(equipHit ? '#ff9040' : '#ffb84a');
          if (site.key === selected || equipHit) halo.rotation.z = time * 0.8;
        }
        obj.scale.setScalar(site.key === selected || equipHit ? 1.25 : 1);
      }

      const showEdw = boolOf(state, 'showEastDataWest', true);
      arcGroup.visible = showEdw;
      if (showEdw) {
        arcGroup.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
          if (mat?.emissiveIntensity != null) {
            mat.emissiveIntensity = 0.7 + Math.sin(time * 2.5 + (mesh.id % 7)) * 0.25;
          }
        });
      }

      const year = numOf(state, 'lowCarbonYear', 2020);
      const green = Math.min(1, Math.max(0, (year - 2000) / 25));
      energyGroup.traverse((obj) => {
        if (obj.userData.spin) {
          obj.rotation.y += dt * (1.2 + green);
        }
      });
      energyGroup.visible = green > 0.15;
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const filter = strOf(state, 'beltFilter', 'all');
      for (const site of SITES) {
        if (filter !== 'all' && filter !== '' && filter !== site.belt && !(filter === 'coastal' && site.belt !== 'changjiang')) {
          continue;
        }
        tagLonLat(helper, site.key, site.name, site.lon, site.lat, terrain.sampleY, {
          size: site.key === strOf(state, 'factorySite', '') ? 0.95 : 0.76,
          op: alpha,
          dot: site.kind === 'tech' ? '#5aa0ff' : site.kind === 'port' ? '#c45c2a' : '#8a7a6a',
        }, 0.55);
      }
      if (boolOf(state, 'showEastDataWest', true)) {
        for (const hub of HUBS) {
          tagLonLat(helper, `hub-${hub.key}`, hub.name, hub.lon, hub.lat, terrain.sampleY, {
            key: hub.east ? '#5aa0ff' : '#7dffb0',
            size: 0.8,
            op: alpha * 0.9,
          }, 0.5);
        }
        const anchor = helper.scr(scrV.set(0, 2.6, 0));
        if (anchor) {
          helper.hand('edw', '东数西算 · 八大算力枢纽', anchor.x, anchor.y, {
            color: '#5ec8ff',
            size: 0.9,
            op: alpha,
          });
        }
      }
      const year = numOf(state, 'lowCarbonYear', 2020);
      const p = helper.scr(scrV.set(-8, 2.0, -6));
      if (p) helper.note('lc', p.x, p.y, p.x + 20, p.y - 28, `低碳转型 ${year}`, { key: '#7dffb0', op: alpha });
    },

    pick(raycaster, state, engine: LabEngine3DBridge<IndustryState>) {
      const objs = [...siteMeshes.values()];
      const hit = raycaster.intersectObjects(objs, true)[0];
      if (!hit) return;
      let obj: THREE.Object3D | null = hit.object;
      while (obj && !obj.userData.siteKey) obj = obj.parent;
      const key = String(obj?.userData.siteKey ?? '');
      if (!key) return;
      engine.patchState?.({ factorySite: key });
      void state;
    },

    dispose() {
      terrain.dispose();
      disposeObject3D(siteGroup);
      disposeObject3D(arcGroup);
      disposeObject3D(energyGroup);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<IndustryState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;
