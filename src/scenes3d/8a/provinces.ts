/**
 * `/provinces` 三十四个省级行政区（Pattern B · 基于 `createWorldSceneModule`）。
 *
 * - 34 块暖色纸木 ExtrudeGeometry 拼图，按省/自治区/直辖市/特别行政区四色；
 * - 筛选高亮（类型 / 沿海 / 长江 / 黄河），点选浮起翻转看简称印章与行政中心；
 * - 再点可放入/取出拼图板（placedProvs）；stampMode 强化印章面；
 * - 视角 top / tilt / detail。
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DDefinition,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import {
  createWorldSceneModule,
  releaseWorldResources,
  type ThemedWorld3DDefinition,
  type WorldHostContext,
} from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  PROVINCES,
  type ProvinceDef,
  type ProvGroup,
  bool,
  buildChinaBaseMesh,
  disposeObject,
  isDarkTheme,
  lonLatToSand,
  str,
  type LonLat,
} from './_helpersA';
import { PROVINCE_PARTS, type ProvincePart } from '@/data/geo/provinceRings';

type FilterGroup =
  | 'all'
  | ProvGroup
  | 'coastal'
  | 'yangtze'
  | 'yellow';

type ViewKey = 'top' | 'tilt' | 'detail';

export interface ProvincesState extends BaseLab3DState {
  filterGroup?: FilterGroup | string;
  selectedProv?: string;
  placedProvs?: string[] | unknown;
  stampMode?: boolean;
}

const FILTER_LABEL: Record<FilterGroup, string> = {
  all: '全部 34 个省级行政区',
  province: '省（23）',
  autonomous: '自治区（5）',
  municipality: '直辖市（4）',
  sar: '特别行政区（2）',
  coastal: '沿海省级行政区',
  yangtze: '长江干流相关',
  yellow: '黄河干流相关',
};

const GROUP_EMISSIVE: Record<ProvGroup, string> = {
  province: '#8a6a28',
  autonomous: '#2f6a38',
  municipality: '#8a3a28',
  sar: '#2a4a7a',
};

const TILE_DEPTH = 0.28;
const LIFT_Y = 0.35;
const PLACED_Y = -0.04;

const V3 = THREE.Vector3;

const normalizeView = (key: string): ViewKey => {
  switch (key) {
    case 'top':
    case 'north':
    case 'overview':
      return 'top';
    case 'detail':
    case 'section':
    case 'focus':
      return 'detail';
    default:
      return 'tilt';
  }
};

const normalizeFilter = (value: unknown): FilterGroup => {
  const key = typeof value === 'string' && value ? value : 'all';
  switch (key) {
    case 'province':
    case 'autonomous':
    case 'municipality':
    case 'sar':
    case 'coastal':
    case 'yangtze':
    case 'yellow':
    case 'all':
      return key;
    default:
      return 'all';
  }
};

function matchesFilter(def: ProvinceDef, filter: FilterGroup): boolean {
  if (filter === 'all') return true;
  if (filter === 'coastal') return def.coastal;
  if (filter === 'yangtze') return def.yangtze;
  if (filter === 'yellow') return def.yellow;
  return def.group === filter;
}

function readPlaced(value: unknown): Set<string> {
  if (!Array.isArray(value)) return new Set();
  return new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function extrudePart(part: ProvincePart): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const plot = (ring: readonly LonLat[], path: THREE.Shape | THREE.Path): void => {
    ring.forEach(([lon, lat], index) => {
      const [x, z] = lonLatToSand(lon, lat);
      if (index === 0) path.moveTo(x, -z);
      else path.lineTo(x, -z);
    });
  };
  plot(part.outer, shape);
  for (const hole of part.holes) {
    const path = new THREE.Path();
    plot(hole, path);
    shape.holes.push(path);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: TILE_DEPTH,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function makeStampTexture(abbr: string, name: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // 暖木底
  ctx.fillStyle = '#e8d2a8';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.42, 0, Math.PI * 2);
  ctx.fill();

  // 朱红印章圈
  ctx.strokeStyle = '#c0392b';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.36, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#b71c1c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(size * 0.34)}px "Songti SC","Noto Serif SC",serif`;
  ctx.fillText(abbr, size / 2, size / 2 - 8);

  ctx.font = `${Math.round(size * 0.1)}px "Songti SC","Noto Serif SC",serif`;
  ctx.fillStyle = '#7a2a1a';
  ctx.fillText(name.length > 4 ? name.slice(0, 4) : name, size / 2, size / 2 + size * 0.22);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

interface ProvTile {
  def: ProvinceDef;
  group: THREE.Group;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  stamp: THREE.Mesh;
  stampMat: THREE.MeshBasicMaterial;
  stampMap: THREE.CanvasTexture;
  cx: number;
  cz: number;
  lift: number;
  flip: number;
}

function buildWorld(_host: WorldHostContext): World3DDefinition<ProvincesState> {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xe8dfd0, 0.006);

  const hemi = new THREE.HemisphereLight(0xfff6e8, 0x6a7a68, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe6c8, 1.15);
  sun.position.set(12, 22, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 60;
  sun.shadow.camera.left = -20;
  sun.shadow.camera.right = 20;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -18;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xc8d8e8, 0.35);
  fill.position.set(-10, 8, -12);
  scene.add(fill);

  // 书桌木板底座
  const deskGeo = new THREE.BoxGeometry(32, 0.35, 26);
  const deskMat = new THREE.MeshStandardMaterial({
    color: '#8b6a45',
    roughness: 0.88,
    metalness: 0.04,
  });
  const desk = new THREE.Mesh(deskGeo, deskMat);
  desk.position.y = -0.32;
  desk.receiveShadow = true;
  scene.add(desk);

  // 浅色拼图底板
  const plateGeo = new THREE.BoxGeometry(30, 0.12, 24);
  const plateMat = new THREE.MeshStandardMaterial({
    color: '#dcc9a4',
    roughness: 0.92,
    metalness: 0.02,
  });
  const plate = new THREE.Mesh(plateGeo, plateMat);
  plate.position.y = -0.12;
  plate.receiveShadow = true;
  scene.add(plate);

  const root = new THREE.Group();
  scene.add(root);
  const chinaBase = buildChinaBaseMesh(0.08, '#d9c7a4');
  chinaBase.position.y = -0.16;
  root.add(chinaBase);

  const tiles: ProvTile[] = [];
  const pickables: THREE.Object3D[] = [];
  const byId = new Map<string, ProvTile>();

  for (const def of PROVINCES) {
    const parts = PROVINCE_PARTS[def.id] ?? [{ outer: def.ring, holes: [] }];
    const geo = extrudePart(parts[0]);
    const material = new THREE.MeshStandardMaterial({
      color: def.color,
      roughness: 0.78,
      metalness: 0.05,
      emissive: new THREE.Color(GROUP_EMISSIVE[def.group]),
      emissiveIntensity: 0.05,
    });
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.provId = def.id;
    for (const extra of parts.slice(1)) {
      const island = new THREE.Mesh(extrudePart(extra), material);
      island.castShadow = true;
      island.receiveShadow = true;
      mesh.add(island);
    }

    const [cx, cz] = lonLatToSand(def.lon, def.lat);
    const stampMap = makeStampTexture(def.abbr, def.name);
    const stampMat = new THREE.MeshBasicMaterial({
      map: stampMap,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const stampScale = Math.max(0.35, Math.min(1.1, Math.sqrt(Math.max(def.area, 0.2)) * 0.22));
    const stamp = new THREE.Mesh(new THREE.CircleGeometry(stampScale, 28), stampMat);
    // 贴在挤出块底面（随 mesh 翻转后朝上）；本地坐标相对 mesh
    stamp.rotation.x = Math.PI / 2;
    stamp.position.set(cx, -0.02, cz);
    stamp.visible = false;
    const face = stamp.clone();
    face.position.set(cx, TILE_DEPTH + 0.03, cz);
    face.visible = true;
    mesh.add(face);
    mesh.add(stamp);

    // group 置于质心，mesh 反向偏移 → 绕质心翻转
    const group = new THREE.Group();
    group.position.set(cx, 0, cz);
    mesh.position.set(-cx, 0, -cz);
    group.add(mesh);

    root.add(group);
    pickables.push(mesh);

    const tile: ProvTile = {
      def,
      group,
      mesh,
      material,
      stamp,
      stampMat,
      stampMap,
      cx,
      cz,
      lift: 0,
      flip: 0,
    };
    tiles.push(tile);
    byId.set(def.id, tile);
  }

  const scratch = new V3();
  let themeDark = isDarkTheme();

  const applyTheme = (dark: boolean): void => {
    themeDark = dark;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.set(dark ? 0x12161c : 0xe8dfd0);
      scene.fog.density = dark ? 0.01 : 0.006;
    }
    hemi.intensity = dark ? 0.55 : 0.85;
    sun.intensity = dark ? 0.75 : 1.15;
    deskMat.color.set(dark ? '#4a3828' : '#8b6a45');
    plateMat.color.set(dark ? '#5a4a34' : '#dcc9a4');
  };
  applyTheme(themeDark);

  const tileColorWork = new THREE.Color();
  const tileDimColor = new THREE.Color();

  const world: ThemedWorld3DDefinition<ProvincesState> = {
    scene,
    exposure: 0.95,
    style: { bgTop: '#e6eef4', bgBottom: '#f3ebe0' },
    theme: { dark: { bgTop: '#0e131a', bgBottom: '#1a1712', exposure: 0.82, envIntensity: 0.2 } },
    cam: {
      ...DEFAULT_CAM,
      dist: [10, 52],
      el: [18, 86],
    },
    poseKey(state) {
      const view = normalizeView(str(state.view, 'tilt'));
      const selected = str(state.selectedProv, '');
      const filter = normalizeFilter(state.filterGroup);
      return `${view}|${selected}|${filter}|${bool(state.stampMode, true) ? 1 : 0}`;
    },
    pose(state, viewKey) {
      const view = normalizeView(viewKey || str(state.view, 'tilt'));
      const selected = str(state.selectedProv, '');
      const tile = selected ? byId.get(selected) : undefined;
      const target = new V3(tile ? tile.cx : 0, 0.2, tile ? tile.cz : 0);

      if (view === 'top') {
        return { target: new V3(0, 0, 0), az: 0, el: 82, dist: 34 };
      }
      if (view === 'detail' && tile) {
        return { target, az: 18, el: 42, dist: 11 };
      }
      return { target: new V3(0.5, 0.1, 0.2), az: 28, el: 48, dist: 30 };
    },
    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) applyTheme(dark);

      const filter = normalizeFilter(state.filterGroup);
      const selected = str(state.selectedProv, '');
      const placed = readPlaced(state.placedProvs);
      const stampOn = bool(state.stampMode, true);
      const ease = 1 - Math.exp(-dt * 8);

      for (const tile of tiles) {
        const matched = matchesFilter(tile.def, filter);
        const isSelected = tile.def.id === selected;
        const isPlaced = placed.has(tile.def.id);

        const wantLift = isSelected ? LIFT_Y : isPlaced ? PLACED_Y : 0;
        const wantFlip = isSelected && stampOn ? Math.PI : 0;
        tile.lift = lerp(tile.lift, wantLift, ease);
        tile.flip = lerp(tile.flip, wantFlip, ease);

        tile.group.position.set(tile.cx, tile.lift, tile.cz);
        tile.mesh.position.set(-tile.cx, 0, -tile.cz);
        tile.mesh.rotation.x = tile.flip;

        const showStamp = isSelected && stampOn && tile.flip > 0.45;
        tile.stamp.visible = showStamp;
        tile.stampMat.opacity = showStamp
          ? Math.min(1, Math.max(0, (tile.flip - 0.45) / (Math.PI - 0.45)))
          : 0;

        // 材质：筛选高亮 / 未匹配压暗 / 选中发光 / 已放置略深
        const base = tileColorWork.set(tile.def.color);
        if (!matched) {
          base.lerp(tileDimColor.set(dark ? '#2a2a28' : '#b0a898'), 0.55);
          tile.material.opacity = 0.42;
          tile.material.transparent = true;
          tile.material.emissiveIntensity = 0.02;
        } else {
          tile.material.opacity = 1;
          tile.material.transparent = false;
          if (isSelected) {
            base.offsetHSL(0, 0.04, 0.06);
            tile.material.emissiveIntensity = 0.35;
          } else if (filter !== 'all') {
            tile.material.emissiveIntensity = 0.22;
          } else if (isPlaced) {
            base.offsetHSL(0, -0.05, -0.08);
            tile.material.emissiveIntensity = 0.08;
          } else {
            tile.material.emissiveIntensity = 0.05;
          }
        }
        tile.material.color.copy(base);
        tile.material.emissive.set(GROUP_EMISSIVE[tile.def.group]);
        if (dark) tile.material.color.multiplyScalar(0.85);
      }
    },
    labels(helper: World3DLabelHelper, state: ProvincesState, alpha: number) {
      const filter = normalizeFilter(state.filterGroup);
      const selected = str(state.selectedProv, '');
      const placed = readPlaced(state.placedProvs);
      const stampOn = bool(state.stampMode, true);

      helper.hand('prov-filter', FILTER_LABEL[filter], helper.VW * 0.5, helper.fs * 3.2, {
        color: darkLabelColor(),
        size: 0.86,
        op: alpha * 0.92,
      });

      helper.hand(
        'prov-count',
        placed.size > 0 ? `已放入 ${placed.size} / 34` : '34 个省级行政区 · 简称与省会',
        helper.VW * 0.5,
        helper.VH - helper.fs * 4.6,
        { color: '#8a6a3a', size: 0.78, op: alpha * 0.85 },
      );

      const sel = selected ? byId.get(selected) : undefined;
      if (sel) {
        const y = sel.lift + (stampOn ? 0.55 : 0.42);
        const at = helper.scr(scratch.set(sel.cx, y, sel.cz));
        if (at) {
          helper.tag('sel-name', `${sel.def.name}（${sel.def.abbr}）`, at.x, at.y - helper.fs * 0.2, {
            dot: sel.def.color,
            op: alpha,
            size: 1.02,
            fill: 'rgba(255,250,236,.94)',
            color: '#2f261e',
          });
          helper.tag('sel-cap', `行政中心 · ${sel.def.capital}`, at.x, at.y + helper.fs * 1.35, {
            op: alpha * 0.95,
            size: 0.86,
            fill: 'rgba(255,248,236,.9)',
            color: '#4a3424',
          });
          const x1 = Math.min(helper.VW - 40, at.x + helper.VW * 0.14);
          const y1 = Math.max(40, at.y - helper.VH * 0.12);
          helper.note(
            'sel-note',
            at.x,
            at.y,
            x1,
            y1,
            stampOn ? `印章「${sel.def.abbr}」· 再点可${placed.has(sel.def.id) ? '取出' : '放入'}拼图` : `再点可${placed.has(sel.def.id) ? '取出' : '放入'}拼图`,
            { key: sel.def.color, op: alpha },
          );
        }
      } else {
        for (const tile of tiles) {
          if (!matchesFilter(tile.def, filter)) continue;
          if (tile.def.id === 'HE') continue;
          const labelAt: Record<string, [number, number]> = {
            HB: [112.2, 31.05],
          };
          const shifted = labelAt[tile.def.id];
          const anchor = shifted ? lonLatToSand(shifted[0], shifted[1]) : [tile.cx, tile.cz];
          const at = helper.scr(scratch.set(anchor[0], 0.48, anchor[1]));
          if (!at) continue;
          helper.tag(`f-${tile.def.id}`, `${tile.def.abbr}·${tile.def.capital}`, at.x, at.y, {
            op: alpha * 0.94,
            size: 0.64,
            dot: tile.def.color,
            fill: 'rgba(255,250,236,.94)',
            color: '#2c241c',
          });
        }
        const hebei = tiles.find((tile) => tile.def.id === 'HE');
        const beijing = tiles.find((tile) => tile.def.id === 'BJ');
        if (hebei && beijing) {
          const bj = helper.scr(scratch.set(beijing.cx, 0.48, beijing.cz));
          if (bj) {
            helper.tag('f-HE', `${hebei.def.abbr}·${hebei.def.capital}`, bj.x + 40, bj.y + 74, {
              op: alpha * 0.94,
              size: 0.6,
              dot: hebei.def.color,
              fill: 'rgba(255,250,236,.94)',
              color: '#2c241c',
            });
          }
        }
      }
    },
    pick(raycaster, state, engine: LabEngine3DBridge<ProvincesState>) {
      const hits = raycaster.intersectObjects(pickables, false);
      if (!hits.length) {
        if (str(state.selectedProv, '')) engine.patchState?.({ selectedProv: '' });
        return;
      }
      const id = hits[0].object.userData.provId as string | undefined;
      if (!id) return;

      const selected = str(state.selectedProv, '');
      const placed = readPlaced(state.placedProvs);

      if (selected === id) {
        // 再次点击：切换放入/取出
        const next = new Set(placed);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        engine.patchState?.({
          placedProvs: Array.from(next),
          selectedProv: id,
        });
        return;
      }

      engine.patchState?.({ selectedProv: id });
    },
    hover(raycaster) {
      return raycaster.intersectObjects(pickables, false).length > 0;
    },
    dispose() {
      disposeObject(root);
      desk.geometry.dispose();
      deskMat.dispose();
      plate.geometry.dispose();
      plateMat.dispose();
      releaseWorldResources(scene);
    },
  };

  return world;
}

function darkLabelColor(): string {
  return isDarkTheme() ? '#e8e0d0' : '#3a3228';
}

const provincesScene = createWorldSceneModule<ProvincesState>(buildWorld);

export default provincesScene;
