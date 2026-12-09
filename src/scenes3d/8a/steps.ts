/**
 * `/steps` 从青藏到东海 · 可切开的中国三级阶梯地形（Pattern B · createWorldSceneModule）。
 *
 * 青藏高原（>4000m）→ 高原盆地（1000–2000m）→ 东部平原（<500m）；
 * ClippingPlane 沿 36°N / 30°N / 经线剖切；阶梯分界山脉与水电站落差标注。
 * 状态：sliceAxis / slicePos / showStairs / showHydro / landformType / mountainGroup
 * 机位：overview / slice36 / slice30 / hydro
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DLabelHelper,
  World3DPose,
} from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { buildGenericHeightfield } from '@/components/three/terrainUtils';
import {
  CN_BOX,
  CN_SAND_DEPTH,
  DEFAULT_CAM,
  STAIR_RANGES,
  bool,
  chinaHeightM,
  disposeObject,
  heightToSandY,
  isDarkTheme,
  isInChina,
  lonLatToSand,
  sandToLonLat,
  stairLevel,
  str,
} from './_helpersA';

export interface StepsState extends BaseLab3DState {
  sliceAxis?: 'lat' | 'lon';
  slicePos?: number;
  showStairs?: boolean;
  showHydro?: boolean;
  landformType?: string;
  mountainGroup?: string;
}

type SliceAxis = 'lat' | 'lon';

const HT_SCALE = 4.2 / 5000;

const TIER_COLORS = {
  1: new THREE.Color('#7a4f9a'),
  2: new THREE.Color('#a07848'),
  3: new THREE.Color('#5f9a58'),
  sea: new THREE.Color('#6a8fa8'),
} as const;

const LANDFORMS = ['plateau', 'basin', 'plain', 'hill', 'mountain'] as const;

/** 长江阶梯落差示意水电站 */
const HYDRO_SITES = [
  { id: 'source', name: '江源落差', lon: 94.5, lat: 33.2, note: '一→二阶梯' },
  { id: 'hengduan', name: '金沙江梯级', lon: 100.2, lat: 28.5, note: '横断深切' },
  { id: 'sanxia', name: '三峡电站', lon: 110.9, lat: 30.9, note: '二→三阶梯' },
  { id: 'gezhou', name: '葛洲坝', lon: 111.3, lat: 30.7, note: '下游梯级' },
] as const;

const TIER_LABELS = [
  { id: 't1', text: '第一阶梯', lon: 90, lat: 34, color: '#7a4f9a' },
  { id: 't2', text: '第二阶梯', lon: 105, lat: 36, color: '#a07848' },
  { id: 't3', text: '第三阶梯', lon: 118, lat: 32, color: '#5f9a58' },
] as const;

function axisOf(state: StepsState): SliceAxis {
  return str<string>(state.sliceAxis, 'lat') === 'lon' ? 'lon' : 'lat';
}

function posOf(state: StepsState, view?: string): number {
  const v = view || state.view;
  if (typeof state.slicePos === 'number' && Number.isFinite(state.slicePos)) return state.slicePos;
  if (v === 'slice30') return 30;
  if (v === 'slice36') return 36;
  if (axisOf(state) === 'lon') return 105;
  return 36;
}

function sampleY(lon: number, lat: number): number {
  return heightToSandY(chinaHeightM(lon, lat));
}

function buildCrossSection(
  axis: SliceAxis,
  pos: number,
  samples = 96,
): { geometry: THREE.BufferGeometry; mid: THREE.Vector3 } {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new THREE.Color();
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;

  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    let lon: number;
    let lat: number;
    if (axis === 'lat') {
      lat = pos;
      lon = CN_BOX.lon0 + t * (CN_BOX.lon1 - CN_BOX.lon0);
    } else {
      lon = pos;
      lat = CN_BOX.lat0 + t * (CN_BOX.lat1 - CN_BOX.lat0);
    }
    const [x, z] = lonLatToSand(lon, lat);
    const h = chinaHeightM(lon, lat);
    const yTop = Math.max(0.02, heightToSandY(Math.max(h, 0)));
    const yBot = -0.35;
    const land = isInChina(lon, lat) && h > 0;
    const level = land ? stairLevel(h) : 3;
    color.copy(land ? TIER_COLORS[level] : TIER_COLORS.sea);

    const base = positions.length / 3;
    positions.push(x, yBot, z, x, yTop, z);
    colors.push(color.r, color.g, color.b, color.r * 1.08, color.g * 1.08, color.b * 1.08);
    sumX += x;
    sumY += yTop * 0.5;
    sumZ += z;

    if (i < samples) {
      const a = base;
      const b = base + 1;
      const c = base + 2;
      const d = base + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const n = samples + 1;
  return {
    geometry,
    mid: new THREE.Vector3(sumX / n, sumY / n, sumZ / n),
  };
}

function makeRangeMarker(color: string): THREE.Group {
  const g = new THREE.Group();
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 14, 12),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.55,
      roughness: 0.45,
      metalness: 0.1,
    }),
  );
  sphere.position.y = 0.12;
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.045, 0.7, 8),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.55 }),
  );
  stem.position.y = -0.28;
  g.add(sphere, stem);
  return g;
}

function makeDamMarker(): THREE.Group {
  const g = new THREE.Group();
  const dam = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.35, 0.12),
    new THREE.MeshStandardMaterial({
      color: '#4a6f88',
      emissive: '#2b67a3',
      emissiveIntensity: 0.45,
      roughness: 0.55,
      metalness: 0.2,
    }),
  );
  dam.position.y = 0.18;
  const spray = new THREE.Mesh(
    new THREE.ConeGeometry(0.12, 0.35, 8),
    new THREE.MeshStandardMaterial({
      color: '#7ec8e8',
      emissive: '#3aa0d8',
      emissiveIntensity: 0.7,
      transparent: true,
      opacity: 0.85,
    }),
  );
  spray.position.set(0, -0.05, 0.18);
  spray.rotation.x = Math.PI;
  g.add(dam, spray);
  return g;
}

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<StepsState> {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#e4ebe6', 0.011);

  const hemi = new THREE.HemisphereLight('#eef4fb', '#6f6352', 0.72);
  hemi.name = 'hemi';
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.35);
  sun.position.set(-10, 16, 7);
  sun.castShadow = true;
  const shadowSize = host.coarse ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -18;
  sun.shadow.camera.right = 18;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 55;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const fill = new THREE.DirectionalLight('#cfe0f5', 0.45);
  fill.position.set(9, 5, -8);
  scene.add(fill);

  const tray = new THREE.Mesh(
    new THREE.BoxGeometry(CN_BOX.world + 1.4, 0.22, CN_SAND_DEPTH + 1.2),
    new THREE.MeshStandardMaterial({ color: '#5d4631', roughness: 0.92 }),
  );
  tray.position.y = -0.42;
  tray.receiveShadow = true;
  scene.add(tray);

  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(CN_BOX.world + 0.6, CN_SAND_DEPTH + 0.5),
    new THREE.MeshStandardMaterial({
      color: '#6fa3b8',
      roughness: 0.35,
      metalness: 0.08,
      transparent: true,
      opacity: 0.55,
    }),
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -0.08;
  ocean.receiveShadow = true;
  scene.add(ocean);

  const segU = host.coarse ? 80 : 140;
  const segV = Math.round(segU * (CN_SAND_DEPTH / CN_BOX.world));
  const field = buildGenericHeightfield({
    segU,
    segV,
    heightAt: (u, v) => {
      const lon = CN_BOX.lon0 + u * (CN_BOX.lon1 - CN_BOX.lon0);
      const lat = CN_BOX.lat0 + v * (CN_BOX.lat1 - CN_BOX.lat0);
      return chinaHeightM(lon, lat);
    },
    toWorld: (u, v) => {
      const lon = CN_BOX.lon0 + u * (CN_BOX.lon1 - CN_BOX.lon0);
      const lat = CN_BOX.lat0 + v * (CN_BOX.lat1 - CN_BOX.lat0);
      return lonLatToSand(lon, lat);
    },
    scale: HT_SCALE,
  });

  const posAttr = field.geometry.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cWork = new THREE.Color();
  for (let i = 0; i < field.heights.length; i += 1) {
    const h = field.heights[i];
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const [lon, lat] = sandToLonLat(x, z);
    const land = isInChina(lon, lat) && h > 0;
    posAttr.setY(i, land ? heightToSandY(h) : Math.min(heightToSandY(Math.max(h, 0)), -0.05));
    if (!land) {
      cWork.copy(TIER_COLORS.sea);
    } else {
      cWork.copy(TIER_COLORS[stairLevel(h)]);
      // 海拔微差加深纹理
      const shade = 0.88 + 0.12 * Math.min(1, h / 5000);
      cWork.multiplyScalar(shade);
    }
    colors[i * 3] = cWork.r;
    colors[i * 3 + 1] = cWork.g;
    colors[i * 3 + 2] = cWork.b;
  }
  posAttr.needsUpdate = true;
  field.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  field.geometry.computeVertexNormals();

  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
    clippingPlanes: [clipPlane],
    clipShadows: true,
  });
  const terrain = new THREE.Mesh(field.geometry, terrainMat);
  terrain.castShadow = true;
  terrain.receiveShadow = true;
  terrain.name = 'stepsTerrain';
  scene.add(terrain);

  // 剖面墙
  let wallGeo = buildCrossSection('lat', 36).geometry;
  const wallMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.04,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.name = 'sliceWall';
  wall.visible = false;
  scene.add(wall);

  // 剖切示意线（玻璃带）
  const sliceRibbon = new THREE.Mesh(
    new THREE.PlaneGeometry(CN_BOX.world * 1.05, 5.2, 1, 1),
    new THREE.MeshPhysicalMaterial({
      color: '#d8ecf8',
      transparent: true,
      opacity: 0.16,
      roughness: 0.12,
      metalness: 0.05,
      transmission: 0.4,
      thickness: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
      clippingPlanes: [],
    }),
  );
  sliceRibbon.visible = false;
  scene.add(sliceRibbon);

  // 分界山脉标记
  const stairsGroup = new THREE.Group();
  stairsGroup.name = 'stairRanges';
  scene.add(stairsGroup);
  type RangeEntry = { name: string; lon: number; lat: number; group: 'first' | 'second'; root: THREE.Group };
  const rangeEntries: RangeEntry[] = [];
  for (const r of STAIR_RANGES.first) {
    const root = makeRangeMarker('#9b59b6');
    const y = sampleY(r.lon, r.lat) + 0.35;
    const [x, z] = lonLatToSand(r.lon, r.lat);
    root.position.set(x, y, z);
    root.userData = { name: r.name, group: 'first' };
    stairsGroup.add(root);
    rangeEntries.push({ name: r.name, lon: r.lon, lat: r.lat, group: 'first', root });
  }
  for (const r of STAIR_RANGES.second) {
    const root = makeRangeMarker('#d4a24c');
    const y = sampleY(r.lon, r.lat) + 0.35;
    const [x, z] = lonLatToSand(r.lon, r.lat);
    root.position.set(x, y, z);
    root.userData = { name: r.name, group: 'second' };
    stairsGroup.add(root);
    rangeEntries.push({ name: r.name, lon: r.lon, lat: r.lat, group: 'second', root });
  }

  // 山脉连线（一二阶分界示意）
  const makeRangeLine = (
    pts: ReadonlyArray<{ lon: number; lat: number }>,
    color: string,
  ): THREE.Line => {
    const vectors = pts.map((p) => {
      const [x, z] = lonLatToSand(p.lon, p.lat);
      return new THREE.Vector3(x, sampleY(p.lon, p.lat) + 0.12, z);
    });
    const geo = new THREE.BufferGeometry().setFromPoints(vectors);
    return new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85, toneMapped: false }),
    );
  };
  const firstLine = makeRangeLine(STAIR_RANGES.first, '#9b59b6');
  const secondLine = makeRangeLine(STAIR_RANGES.second, '#d4a24c');
  stairsGroup.add(firstLine, secondLine);

  // 水电站
  const hydroGroup = new THREE.Group();
  hydroGroup.name = 'hydro';
  scene.add(hydroGroup);
  const hydroEntries: Array<{ site: (typeof HYDRO_SITES)[number]; root: THREE.Group }> = [];
  for (const site of HYDRO_SITES) {
    const root = makeDamMarker();
    const [x, z] = lonLatToSand(site.lon, site.lat);
    root.position.set(x, sampleY(site.lon, site.lat) + 0.2, z);
    root.userData = { id: site.id, name: site.name };
    hydroGroup.add(root);
    hydroEntries.push({ site, root });
  }

  // 长江示意管线（水能落差路径）
  const yangtzePts = [
    [94.5, 33.2],
    [97, 32.5],
    [100.2, 28.5],
    [104, 29.5],
    [106.5, 29.6],
    [110.9, 30.9],
    [111.3, 30.7],
    [114.3, 30.5],
    [118.8, 32.0],
    [121.5, 31.2],
  ] as const;
  const yangtzeCurve = new THREE.CatmullRomCurve3(
    yangtzePts.map(([lon, lat]) => {
      const [x, z] = lonLatToSand(lon, lat);
      return new THREE.Vector3(x, sampleY(lon, lat) + 0.08, z);
    }),
  );
  const yangtzeGeo = new THREE.TubeGeometry(yangtzeCurve, 64, 0.045, 6, false);
  const yangtzeMat = new THREE.MeshStandardMaterial({
    color: '#2f7ab8',
    emissive: '#1a4f78',
    emissiveIntensity: 0.35,
    roughness: 0.45,
    transparent: true,
    opacity: 0.9,
  });
  const yangtze = new THREE.Mesh(yangtzeGeo, yangtzeMat);
  yangtze.visible = false;
  scene.add(yangtze);

  let themeDark = isDarkTheme();
  let lastAxis: SliceAxis = 'lat';
  let lastPos = 36;
  let clipEnabled = false;
  let wallMid = new THREE.Vector3(0, 1.2, 0);
  const scrV = new THREE.Vector3();
  const scrOff = new THREE.Vector3();

  const applyTheme = (dark: boolean): void => {
    themeDark = dark;
    hemi.intensity = dark ? 0.42 : 0.72;
    sun.intensity = dark ? 1.55 : 2.35;
    fill.intensity = dark ? 0.28 : 0.45;
    (scene.fog as THREE.FogExp2).color.set(dark ? '#121820' : '#e4ebe6');
    (tray.material as THREE.MeshStandardMaterial).color.set(dark ? '#3a2e24' : '#5d4631');
  };
  applyTheme(themeDark);

  const updateSlice = (axis: SliceAxis, pos: number, enabled: boolean): void => {
    clipEnabled = enabled;
    lastAxis = axis;
    lastPos = pos;

    if (axis === 'lat') {
      const [, z] = lonLatToSand(105, pos);
      // 保留北侧（更高纬度、更负 z 一侧？lonLatToSand: 高纬 → 更小 z）
      // 剖切：去掉切片南侧，露出朝北看的剖面
      clipPlane.normal.set(0, 0, 1);
      clipPlane.constant = -z;
      sliceRibbon.rotation.set(0, 0, 0);
      sliceRibbon.position.set(0, 1.6, z);
      sliceRibbon.scale.set(1, 1, 1);
    } else {
      const [x] = lonLatToSand(pos, 35);
      clipPlane.normal.set(1, 0, 0);
      clipPlane.constant = -x;
      sliceRibbon.rotation.set(0, Math.PI / 2, 0);
      sliceRibbon.position.set(x, 1.6, 0);
      sliceRibbon.scale.set(CN_SAND_DEPTH / CN_BOX.world, 1, 1);
    }

    terrainMat.clippingPlanes = enabled ? [clipPlane] : [];
    host.renderer.localClippingEnabled = enabled;
    sliceRibbon.visible = enabled;

    wallGeo.dispose();
    const built = buildCrossSection(axis, pos);
    wallGeo = built.geometry;
    wall.geometry = wallGeo;
    wallMid = built.mid;
    wall.visible = enabled;
  };

  updateSlice('lat', 36, false);

  const poseFor = (view: string, state: StepsState): World3DPose => {
    const axis = axisOf(state);
    const pos = posOf(state, view);
    if (view === 'slice36' || (view === 'slice' && pos === 36)) {
      const [, z] = lonLatToSand(105, 36);
      return { target: new THREE.Vector3(0, 1.1, z), az: 8, el: 18, dist: 26 };
    }
    if (view === 'slice30' || (view === 'slice' && pos === 30)) {
      const [, z] = lonLatToSand(105, 30);
      return { target: new THREE.Vector3(0.5, 1.0, z), az: 12, el: 16, dist: 25 };
    }
    if (view === 'hydro') {
      const [x, z] = lonLatToSand(110.9, 30.9);
      return { target: new THREE.Vector3(x, 0.9, z), az: -55, el: 28, dist: 14 };
    }
    if (axis === 'lon' && (view === 'slice' || state.view === 'slice')) {
      const [x] = lonLatToSand(pos, 35);
      return { target: new THREE.Vector3(x, 1.1, 0), az: 95, el: 18, dist: 24 };
    }
    return { target: new THREE.Vector3(0, 0.6, 0), az: -38, el: 42, dist: 36 };
  };

  const definition: ThemedWorld3DDefinition<StepsState> = {
    scene,
    exposure: 0.96,
    style: { bgTop: '#d5e4ea', bgBottom: '#f1ebe2', sky: '#d5e4ea' },
    theme: { dark: { bgTop: '#0e1620', bgBottom: '#182028', exposure: 0.8, envIntensity: 0.22 } },
    cam: { ...DEFAULT_CAM, dist: [10, 52], el: [8, 72] },

    poseKey(state) {
      return `${state.view}|${axisOf(state)}|${posOf(state)}|${bool(state.showHydro, false)}|${bool(state.showStairs, true)}`;
    },

    pose(state, viewKey) {
      return poseFor(viewKey || state.view || 'overview', state);
    },

    update(state, _dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) applyTheme(dark);

      const view = state.view || 'overview';
      const axis = axisOf(state);
      const pos = posOf(state, view);
      const slicing =
        view === 'slice36' || view === 'slice30' || view === 'slice' || view === 'northSouth' || view === 'qinghai';
      if (axis !== lastAxis || Math.abs(pos - lastPos) > 0.05 || slicing !== clipEnabled) {
        updateSlice(axis, pos, slicing);
      }

      const showStairs = bool(state.showStairs, true);
      const groupFilter = str<string>(state.mountainGroup, 'all');
      stairsGroup.visible = showStairs;
      if (showStairs) {
        for (const entry of rangeEntries) {
          const on =
            groupFilter === 'all' ||
            groupFilter === entry.group ||
            groupFilter === entry.name;
          entry.root.visible = on;
          entry.root.scale.setScalar(1 + 0.08 * Math.sin(elapsed * 2.2 + entry.lon * 0.1));
        }
        firstLine.visible = groupFilter === 'all' || groupFilter === 'first';
        secondLine.visible = groupFilter === 'all' || groupFilter === 'second';
      }

      const showHydro = bool(state.showHydro, view === 'hydro');
      hydroGroup.visible = showHydro;
      yangtze.visible = showHydro;
      if (showHydro) {
        yangtzeMat.emissiveIntensity = 0.3 + 0.25 * (0.5 + 0.5 * Math.sin(elapsed * 2.4));
        for (const entry of hydroEntries) {
          entry.root.position.y = sampleY(entry.site.lon, entry.site.lat) + 0.2 + 0.04 * Math.sin(elapsed * 3 + entry.site.lon);
        }
      }

      // 地貌类型：略调地形曝光色（高亮某类）
      const landform = str<string>(state.landformType, 'all');
      if ((LANDFORMS as readonly string[]).includes(landform)) {
        const boost = landform === 'plateau' || landform === 'mountain' ? 1.08 : landform === 'plain' ? 0.95 : 1;
        terrainMat.color.setRGB(boost, boost, boost);
      } else {
        terrainMat.color.setRGB(1, 1, 1);
      }

      sliceRibbon.material &&
        ((sliceRibbon.material as THREE.MeshPhysicalMaterial).opacity =
          0.12 + 0.06 * (0.5 + 0.5 * Math.sin(elapsed * 1.4)));
    },

    labels(helper: World3DLabelHelper, state: StepsState, alpha: number) {
      helper.hand(
        'steps-title',
        '西高东低 · 三级阶梯',
        helper.VW * 0.5,
        helper.VH * 0.055,
        { color: '#2b67a3', size: 0.9, op: alpha },
      );

      for (const tier of TIER_LABELS) {
        const [x, z] = lonLatToSand(tier.lon, tier.lat);
        const scr = helper.scr(scrV.set(x, sampleY(tier.lon, tier.lat) + 0.55, z));
        if (!scr) continue;
        helper.tag(`tier-${tier.id}`, tier.text, scr.x, scr.y, {
          key: tier.color,
          size: 0.86,
          op: alpha * 0.95,
        });
      }

      if (stairsGroup.visible) {
        for (const entry of rangeEntries) {
          if (!entry.root.visible) continue;
          const scr = helper.scr(scrOff.copy(entry.root.position).add(scrV.set(0, 0.45, 0)));
          if (!scr) continue;
          helper.tag(`rng-${entry.name}`, entry.name, scr.x, scr.y, {
            key: entry.group === 'first' ? '#9b59b6' : '#d4a24c',
            size: 0.74,
            op: alpha * 0.9,
          });
        }
      }

      if (hydroGroup.visible) {
        for (const entry of hydroEntries) {
          const scr = helper.scr(scrOff.copy(entry.root.position).add(scrV.set(0, 0.5, 0)));
          if (!scr) continue;
          helper.note(
            `hydro-${entry.site.id}`,
            scr.x,
            scr.y,
            scr.x + 22,
            scr.y - 28,
            `${entry.site.name}\n${entry.site.note}`,
            { key: '#2b67a3', op: alpha },
          );
        }
      }

      if (wall.visible) {
        const axis = axisOf(state);
        const pos = posOf(state);
        const label = axis === 'lat' ? `${pos.toFixed(0)}°N 剖面` : `${pos.toFixed(0)}°E 剖面`;
        const scr = helper.scr(scrOff.copy(wallMid).add(scrV.set(0, 1.2, 0)));
        if (scr) {
          helper.tag('slice-lab', label, scr.x, scr.y, { key: '#2b67a3', size: 0.82, op: alpha });
        }
      }
    },

    pick(raycaster, _state, engine: LabEngine3DBridge<StepsState>) {
      const hits = raycaster.intersectObjects([...stairsGroup.children, ...hydroGroup.children], true);
      const hit = hits[0];
      if (!hit) {
        const terrainHit = raycaster.intersectObject(terrain, false)[0];
        if (!terrainHit) return;
        const [lon, lat] = sandToLonLat(terrainHit.point.x, terrainHit.point.z);
        engine.pickAt3d?.(lon, lat, 'terrain');
        if (axisOf(engine.state) === 'lat') engine.patchState?.({ slicePos: Math.round(lat * 10) / 10 });
        else engine.patchState?.({ slicePos: Math.round(lon * 10) / 10 });
        return;
      }
      let obj: THREE.Object3D | null = hit.object;
      while (obj && !obj.userData.name && !obj.userData.id) obj = obj.parent;
      if (!obj) return;
      if (obj.userData.group) {
        engine.patchState?.({ mountainGroup: obj.userData.group as string });
        engine.pickAt3d?.(0, 0, obj.userData.name as string);
      } else if (obj.userData.id) {
        engine.patchState?.({ showHydro: true });
        engine.pickAt3d?.(0, 0, obj.userData.id as string);
      }
    },

    hover(raycaster) {
      return (
        raycaster.intersectObjects([...stairsGroup.children, ...hydroGroup.children, terrain], true).length > 0
      );
    },

    dispose() {
      terrainMat.clippingPlanes = [];
      host.renderer.localClippingEnabled = false;
      field.geometry.dispose();
      terrainMat.dispose();
      wallGeo.dispose();
      wallMat.dispose();
      yangtzeGeo.dispose();
      yangtzeMat.dispose();
      disposeObject(stairsGroup);
      disposeObject(hydroGroup);
      disposeObject(sliceRibbon);
      disposeObject(tray);
      disposeObject(ocean);
      releaseWorldResources(scene);
      scene.clear();
    },
  };

  return definition;
}

export default createWorldSceneModule<StepsState>((host) => buildWorld(host));
