/**
 * `/resources` 立体自然资源与矿产/海洋资源分布地图（Pattern B）。
 *
 * 状态：layer / categoryFilter / routeKey / depletionYear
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

export interface ResourcesState extends BaseLab3DState {
  layer?: string;
  categoryFilter?: string;
  routeKey?: string;
  depletionYear?: number;
}

type Layer = 'coal' | 'oil' | 'rare' | 'marine' | 'all';

interface Site {
  id: string;
  name: string;
  lon: number;
  lat: number;
  layer: Exclude<Layer, 'all'>;
  kind: 'pillar' | 'rig' | 'crystal' | 'fishery' | 'salt' | 'platform';
}

const SITES: readonly Site[] = [
  { id: 'sx-coal', name: '山西煤田', lon: 112.5, lat: 37.8, layer: 'coal', kind: 'pillar' },
  { id: 'nm-coal', name: '鄂尔多斯煤', lon: 109.8, lat: 39.6, layer: 'coal', kind: 'pillar' },
  { id: 'xj-coal', name: '准噶尔煤', lon: 87.5, lat: 44.0, layer: 'coal', kind: 'pillar' },
  { id: 'dq-oil', name: '大庆油田', lon: 125.0, lat: 46.6, layer: 'oil', kind: 'rig' },
  { id: 'sl-oil', name: '胜利油田', lon: 118.5, lat: 37.5, layer: 'oil', kind: 'rig' },
  { id: 'th-oil', name: '塔里木油气', lon: 84.0, lat: 39.5, layer: 'oil', kind: 'rig' },
  { id: 'sc-gas', name: '四川气田', lon: 104.5, lat: 30.2, layer: 'oil', kind: 'rig' },
  { id: 'jx-rare', name: '赣南离子型稀土', lon: 115.0, lat: 25.8, layer: 'rare', kind: 'crystal' },
  { id: 'nmg-rare', name: '白云鄂博', lon: 109.9, lat: 41.8, layer: 'rare', kind: 'crystal' },
  { id: 'sc-rare', name: '攀西钒钛', lon: 101.7, lat: 26.6, layer: 'rare', kind: 'crystal' },
  { id: 'zhoushan', name: '舟山渔场', lon: 122.2, lat: 30.0, layer: 'marine', kind: 'fishery' },
  { id: 'bohai', name: '渤海渔场', lon: 120.0, lat: 38.5, layer: 'marine', kind: 'fishery' },
  { id: 'beibu', name: '北部湾渔场', lon: 109.0, lat: 20.5, layer: 'marine', kind: 'fishery' },
  { id: 'changlu', name: '长芦盐场', lon: 117.8, lat: 38.9, layer: 'marine', kind: 'salt' },
  { id: 'offshore', name: '南海油气平台', lon: 114.0, lat: 18.5, layer: 'marine', kind: 'platform' },
];

function layerOf(state: ResourcesState): Layer {
  const layer = strOf(state, 'layer', 'all');
  if (layer === 'coal' || layer === 'oil' || layer === 'rare' || layer === 'marine') return layer;
  const filter = strOf(state, 'categoryFilter', '');
  if (filter === 'coal' || filter === 'oil' || filter === 'rare' || filter === 'marine') return filter;
  return 'all';
}

function siteIsRenewable(site: Site): boolean {
  return site.layer === 'marine' && (site.kind === 'fishery' || site.kind === 'salt');
}

function siteMatchesCategory(site: Site, state: ResourcesState, layer: Layer): boolean {
  const cf = strOf(state, 'categoryFilter', '');
  if (cf === 'renew') return siteIsRenewable(site);
  if (cf === 'non') return !siteIsRenewable(site);
  return layer === 'all' || site.layer === layer;
}

const ROUTE_PATHS: Readonly<Record<string, ReadonlyArray<readonly [number, number]>>> = {
  马六甲航线: [
    [121.5, 31.2],
    [122, 26],
    [118, 18],
    [108, 8],
    [100, 2],
  ],
  太平洋航线: [
    [121.5, 31.2],
    [128, 34],
    [145, 38],
    [165, 42],
    [180, 44],
  ],
};

const ROUTE_LABELS: Readonly<Record<string, string>> = {
  马六甲航线: '马六甲航线',
  太平洋航线: '太平洋航线',
  '': '隐藏航线',
};

function makePillar(color: string, h: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.16, h, 6),
    new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.2, emissive: color, emissiveIntensity: 0.15 }),
  );
  mesh.castShadow = true;
  return mesh;
}

function makeRig(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.06, 0.28),
    new THREE.MeshStandardMaterial({ color: '#6a6e72' }),
  );
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.03, 0.7, 6),
    new THREE.MeshStandardMaterial({ color: '#c0c4c8', metalness: 0.5, roughness: 0.4 }),
  );
  mast.position.y = 0.38;
  const arm = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.04, 0.04),
    new THREE.MeshStandardMaterial({ color: '#d4a017' }),
  );
  arm.position.set(0.12, 0.65, 0);
  g.add(base, mast, arm);
  return g;
}

function makeCrystal(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.18, 0),
    new THREE.MeshStandardMaterial({
      color: '#7ec8e3',
      emissive: '#3a9ec8',
      emissiveIntensity: 0.45,
      metalness: 0.3,
      roughness: 0.25,
    }),
  );
  mesh.castShadow = true;
  return mesh;
}

function makeBuoy(color: string): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 12, 10),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25 }),
  );
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<ResourcesState> {
  const scene = new THREE.Scene();
  const sun = addSandboxLights(scene, { sun: 1.2 });
  const hemi = scene.getObjectByName('hemi') as THREE.HemisphereLight;
  scene.add(createBasePlate(-0.18));
  scene.add(createOceanPlane(-0.03));

  const terrain = createChinaTerrain({ seg: 72, tint: '#d2c6a8' });
  scene.add(terrain.mesh);

  const markers = new THREE.Group();
  scene.add(markers);
  const entries: Array<{ site: Site; root: THREE.Object3D; baseY: number }> = [];

  for (const site of SITES) {
    const root = new THREE.Group();
    const y0 = elevToY(Math.max(0, chinaElevM(site.lon, site.lat))) + 0.05;
    root.position.set(lonToX(site.lon), y0, latToZ(site.lat));
    let body: THREE.Object3D;
    if (site.kind === 'pillar') body = makePillar('#1a1a1a', 0.55 + Math.random() * 0.35);
    else if (site.kind === 'rig') body = makeRig();
    else if (site.kind === 'crystal') body = makeCrystal();
    else if (site.kind === 'salt') body = makeBuoy('#f2f0e6');
    else if (site.kind === 'platform') body = makeRig();
    else body = makeBuoy('#2b8fd6');
    if (site.kind === 'pillar') body.position.y = 0.35;
    else if (site.kind === 'crystal') body.position.y = 0.22;
    else if (site.kind === 'rig' || site.kind === 'platform') body.position.y = 0;
    else body.position.y = 0.14;
    root.add(body);
    root.userData.siteId = site.id;
    markers.add(root);
    entries.push({ site, root, baseY: y0 });
  }

  const routePtsToVectors = (pts: ReadonlyArray<readonly [number, number]>): THREE.Vector3[] =>
    pts.map(([lon, lat], i) => new THREE.Vector3(lonToX(lon), 0.1 + (pts.length - i) * 0.01, latToZ(lat)));

  let routeCurve = new THREE.CatmullRomCurve3(routePtsToVectors(ROUTE_PATHS['马六甲航线']));
  let routeGeo = new THREE.TubeGeometry(routeCurve, 48, 0.025, 5, false);
  let lastRouteKey = '马六甲航线';
  const routeMat = new THREE.MeshStandardMaterial({
    color: '#2b67a3',
    emissive: '#2b67a3',
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.85,
  });
  const route = new THREE.Mesh(routeGeo, routeMat);
  scene.add(route);

  const ship = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.1, 0.14),
    new THREE.MeshStandardMaterial({ color: '#c0392b' }),
  );
  scene.add(ship);

  let themeDark = isDarkTheme();
  applySandboxTheme(scene, themeDark, { sun, hemi });
  terrain.material.uniforms.uDark.value = themeDark ? 1 : 0;
  const pop = new Map<string, number>();

  const scrOff = new THREE.Vector3();
  const labelLift = new THREE.Vector3(0, 0.55, 0);

  return {
    scene,
    exposure: 0.96,
    style: { bgTop: '#e4ebe8', bgBottom: '#f5f0e6' },
    theme: { dark: { bgTop: '#12181e', bgBottom: '#1c242c', exposure: 0.82 } },
    cam: SANDBOX_CAM,
    poseKey: (state) => `${state.view}|${layerOf(state)}`,
    pose: (state, view) => {
      const layer = layerOf(state);
      if (view === 'northCoal' || layer === 'coal') return defaultChinaPose('northCoal', 0.7);
      if (view === 'marine' || layer === 'marine') return defaultChinaPose('marine', 0.3);
      return defaultChinaPose(view || 'overview', 0.7);
    },
    update(state, dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        applySandboxTheme(scene, dark, { sun, hemi });
        terrain.material.uniforms.uDark.value = dark ? 1 : 0;
      }
      const layer = layerOf(state);
      const routeKey = strOf(state, 'routeKey', '马六甲航线');
      if (routeKey !== lastRouteKey) {
        lastRouteKey = routeKey;
        const path = ROUTE_PATHS[routeKey] ?? (routeKey === '' ? [] : ROUTE_PATHS['马六甲航线']);
        routeCurve = new THREE.CatmullRomCurve3(
          path.length ? routePtsToVectors(path) : [new THREE.Vector3(), new THREE.Vector3()],
        );
        route.geometry.dispose();
        routeGeo.dispose();
        routeGeo = new THREE.TubeGeometry(routeCurve, 48, 0.025, 5, false);
        route.geometry = routeGeo;
      }

      for (const entry of entries) {
        const show = siteMatchesCategory(entry.site, state, layer);
        entry.root.visible = show;
        if (show) {
          const cur = pop.get(entry.site.id) ?? 0;
          const next = Math.min(1, cur + dt * 2.4);
          pop.set(entry.site.id, next);
          const bounce = 1 - Math.pow(1 - next, 3);
          entry.root.position.y = entry.baseY + bounce * 0.35;
          entry.root.scale.setScalar(0.4 + bounce * 0.6);
          if (entry.site.kind === 'crystal') entry.root.rotation.y = elapsed * 1.2;
        } else {
          pop.set(entry.site.id, 0);
        }
      }

      route.visible = (layer === 'all' || layer === 'marine' || routeKey !== '') && routeKey !== '';
      const validCurve = route.visible && routeCurve.getLength() > 1e-4;
      if (validCurve) {
        const t = (((elapsed * 0.08) % 1) + 1) % 1;
        const p = routeCurve.getPointAt(t);
        const tan = routeCurve.getTangentAt(t);
        ship.position.copy(p);
        ship.rotation.y = Math.atan2(tan.x, tan.z);
      }
      ship.visible = validCurve;

      // 枯竭年份略压低煤柱高度
      const year = numOf(state, 'depletionYear', 0);
      if (year > 1980) {
        const shrink = Math.min(0.55, (year - 1980) / 80);
        for (const entry of entries) {
          if (entry.site.layer === 'coal' && entry.root.visible) {
            entry.root.scale.y = Math.max(0.35, entry.root.scale.y * (1 - shrink));
          }
        }
      }
    },
    labels(helper: World3DLabelHelper, state: ResourcesState, alpha: number) {
      const layer = layerOf(state);
      const routeKey = strOf(state, 'routeKey', '马六甲航线');
      const titles: Record<Layer, string> = {
        all: '自然资源立体分布 · 切换图层看煤 / 油气 / 三稀 / 海洋',
        coal: '煤炭资源 · 北多南少、西多东少',
        oil: '油气盆地与钻井架',
        rare: '三稀金属与战略矿产',
        marine: '近海渔场 · 盐场 · 油气平台 · 远洋航线',
      };
      helper.hand('res-title', titles[layer], helper.VW * 0.5, helper.VH * 0.06, {
        color: '#2b67a3',
        size: 0.86,
        op: alpha,
      });
      for (const entry of entries) {
        if (!entry.root.visible) continue;
        const scr = helper.scr(scrOff.copy(entry.root.position).add(labelLift));
        if (!scr) continue;
        helper.tag(`r-${entry.site.id}`, entry.site.name, scr.x, scr.y, { op: alpha * 0.88, size: 0.76 });
      }
      if (route.visible) {
        const mid = helper.scr(routeCurve.getPointAt(0.55));
        if (mid) helper.tag('route', ROUTE_LABELS[routeKey] ?? routeKey, mid.x, mid.y, {
          key: '#2b67a3',
          op: alpha,
          size: 0.8,
        });
      }
    },
    pick(raycaster, _state, engine: LabEngine3DBridge<ResourcesState>) {
      const hits = raycaster.intersectObjects(markers.children, true);
      const hit = hits[0];
      if (!hit) return;
      let obj: THREE.Object3D | null = hit.object;
      while (obj && !obj.userData.siteId) obj = obj.parent;
      const id = obj?.userData.siteId as string | undefined;
      if (!id) return;
      const site = SITES.find((s) => s.id === id);
      if (!site) return;
      engine.patchState?.({ layer: site.layer });
      engine.pickAt3d?.(site.lon, site.lat, id);
    },
    hover(raycaster) {
      return raycaster.intersectObjects(markers.children, true).length > 0;
    },
    dispose() {
      terrain.dispose();
      routeGeo.dispose();
      routeMat.dispose();
      ship.geometry.dispose();
      (ship.material as THREE.Material).dispose();
      markers.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      });
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<ResourcesState>((host) => buildWorld(host));
