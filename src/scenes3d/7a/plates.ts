/**
 * `/plates` 板块运动 · 大陆在漂移 —— Pattern B 世界场景。
 *
 * 对照规格 §3.1-13：「太平洋居中六大板块可从平面卷成 3D 拼图地球（板块沿缝隙轻微悬浮立体分离），
 * 叠加 3D 震源光点与火山锥，以及可实时挤压隆起山脉 / 俯冲海沟或拉张裂谷的 3D 地壳块状剖面」。
 *
 * 实现要点：
 * - 六大板块：把球面切成 4°×4° 经纬网格，用「多种子球面 Voronoi」把每个网格归入六大板块；
 *   每块板块单独生成带厚度的球壳（外表面贴离线程序化地球纹理 + 板块色，内表面与侧壁为纯色），
 *   沿板块缝隙向各自质心收缩出拼图缝，并可按 `splitAmount` / `pop` 悬浮立体分离；
 * - 卷球：顶点着色器把「太平洋居中的平面地图」与「球面」按 `curlProgress` 连续变形（位置与法线同步插值）；
 * - 震源与火山：沿板块边界自动布设震源光点（Points）与火山锥（InstancedMesh），随卷球同步变形；
 * - 地壳剖面：`boundaryMode = convergent`（俯冲海沟 + 造山带 + 火山弧 + 贝尼奥夫带震源）与
 *   `divergent`（裂谷 + 新洋壳 + 岩浆上涌）两种模式，用 ExtrudeGeometry 实时重建
 *   「地幔 / 俯冲板片 / 地幔楔 / 大陆地壳 / 海水」五层块状剖面，随 `pushAmount` 推挤；
 * - 明暗主题实时响应（读 `documentElement.dataset.theme`）、鼠标与触控手势（worldHost 统一托管）、
 *   点击板块 / 剖面图层高亮并回写状态、dispose 完整回收（含重建过的 ExtrudeGeometry）。
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DDefinition,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule } from '@/components/three/worldHost';
import { createEarthTexture, lonLatToVec3 } from '@/components/three/globeUtils';
import { canvas2d } from '@/components/three/room3d';

// ───────────────────────── 基础工具 ─────────────────────────
const DEG = Math.PI / 180;
const clamp = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, value));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, value: number): number => {
  const t = clamp((value - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const numOf = (state: BaseLab3DState, key: string, fallback: number): number => {
  const value = state[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};
const strOf = (state: BaseLab3DState, key: string, fallback: string): string => {
  const value = state[key];
  return typeof value === 'string' ? value : fallback;
};
const boolOf = (state: BaseLab3DState, key: string, fallback: boolean): boolean => {
  const value = state[key];
  return typeof value === 'boolean' ? value : fallback;
};
const isDark = (): boolean =>
  typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
const wrapLon = (lon: number): number => ((((lon + 180) % 360) + 360) % 360) - 180;
const makeRng = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

// ───────────────────────── 场景常量 ─────────────────────────
/** 地球半径 */
const R = 3;
/** 板块厚度 */
const THICK = 0.22;
/** 平面地图尺寸（360° × 180°） */
const FLAT_W = 12.6;
const FLAT_H = 6.3;
/** 板块向质心收缩系数（< 1 才有拼图缝） */
const GAP = 0.992;
const LON_STEP = 4;
const LAT_STEP = 4;

interface PlateDef {
  readonly key: string;
  readonly name: string;
  readonly color: string;
  /** 悬浮高度（板块立体分离时的错落） */
  readonly lift: number;
  /** 多种子球面 Voronoi：种子越多板块轮廓越接近教科书示意 */
  readonly seeds: ReadonlyArray<readonly [number, number]>;
}

const PLATES: readonly PlateDef[] = [
  {
    key: 'eurasia',
    name: '亚欧板块',
    color: '#d9b25f',
    lift: 0.16,
    seeds: [
      [60, 48],
      [110, 42],
      [130, 55],
      [20, 52],
      [80, 30],
      [45, 42],
      [135, 38],
    ],
  },
  {
    key: 'africa',
    name: '非洲板块',
    color: '#dd8a4c',
    lift: 0.06,
    seeds: [
      [20, 12],
      [25, -18],
      [45, 5],
      [10, 26],
      [30, -30],
    ],
  },
  {
    key: 'america',
    name: '美洲板块',
    color: '#7fb06b',
    lift: 0.11,
    seeds: [
      [-100, 42],
      [-115, 58],
      [-90, 20],
      [-60, -12],
      [-75, -40],
      [-120, 25],
    ],
  },
  {
    key: 'pacific',
    name: '太平洋板块',
    color: '#4a8db8',
    lift: 0,
    seeds: [
      [-160, 18],
      [175, 14],
      [-150, -22],
      [168, -26],
      [-175, 46],
      [178, 42],
      [-135, 0],
    ],
  },
  {
    key: 'indo',
    name: '印度洋板块',
    color: '#b274ac',
    lift: 0.09,
    seeds: [
      [78, -18],
      [100, -5],
      [115, -28],
      [60, -36],
      [78, 22],
      [52, 24],
      [135, -25],
      [95, -42],
    ],
  },
  {
    key: 'antarctica',
    name: '南极洲板块',
    color: '#9db8cc',
    lift: 0.2,
    seeds: [
      [0, -84],
      [0, -70],
      [90, -70],
      [-90, -70],
      [180, -72],
      [120, -76],
      [-120, -76],
    ],
  },
];

const SEED_VECTORS: THREE.Vector3[][] = PLATES.map((plate) =>
  plate.seeds.map(([lon, lat]) => lonLatToVec3(lon, lat)),
);

/** 球面 Voronoi：离哪个板块的种子最近就属于哪个板块 */
function plateAt(lon: number, lat: number): number {
  const point = lonLatToVec3(lon, lat);
  let best = 0;
  let bestDot = -2;
  for (let index = 0; index < SEED_VECTORS.length; index += 1) {
    for (const seed of SEED_VECTORS[index]) {
      const dot = point.dot(seed);
      if (dot > bestDot) {
        bestDot = dot;
        best = index;
      }
    }
  }
  return best;
}

// ───────────────────────── 卷球变形材质 ─────────────────────────
interface MorphUniforms {
  curl: { value: number };
  split: { value: number };
  sel: { value: number };
  selOn: { value: number };
}

function morphMaterial(
  material: THREE.MeshStandardMaterial,
  uniforms: MorphUniforms,
  key: string,
  sealSides = false,
): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCurl = uniforms.curl;
    shader.uniforms.uSplit = uniforms.split;
    shader.uniforms.uSel = uniforms.sel;
    shader.uniforms.uSelOn = uniforms.selOn;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vSeamOpen;
attribute vec3 aFlat;
attribute vec3 aFlat0;
attribute vec3 aSph0;
attribute vec3 aSphN;
attribute vec3 aFlatN;
attribute float aPlate;
attribute float aLift;
uniform float uCurl;
uniform float uSplit;
uniform float uSel;
uniform float uSelOn;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        'vec3 objectNormal = normalize(mix(aFlatN, aSphN, uCurl));',
      )
      .replace(
        '#include <begin_vertex>',
        `float plateSel = step(abs(aPlate - uSel), 0.5) * uSelOn;
float plateLift = (aLift + plateSel * 0.42) * uSplit;
// 默认分开量低于 0.72 时，球面和平面都用未收缩顶点，缝和高低差一起收掉。
// 拉开后才露出拼图缝。侧壁在合上时丢掉，避免共面的暗线。
float open = smoothstep(0.72, 1.15, uSplit);
vSeamOpen = open;
vec3 sphBase = mix(aSph0, position, open);
vec3 flatBase = mix(aFlat0, aFlat, open);
float liftAmt = plateLift * open;
vec3 plateSph = sphBase + normalize(sphBase) * liftAmt;
vec3 plateFlat = flatBase + vec3(0.0, liftAmt, 0.0);
vec3 transformed = mix(plateFlat, plateSph, uCurl);`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
varying float vSeamOpen;`,
    );
    if (sealSides) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
if (vSeamOpen < 0.04) discard;`,
      );
    }
  };
  material.customProgramCacheKey = () => key;
  return material;
}

// ───────────────────────── 板块几何 ─────────────────────────
interface Corner {
  sph: THREE.Vector3;
  flat: THREE.Vector3;
  /** 未向质心收缩的位置。平面图用它拼严，卷成地球后再露出拼图缝。 */
  sph0: THREE.Vector3;
  flat0: THREE.Vector3;
  sn: THREE.Vector3;
  fn: THREE.Vector3;
  u: number;
  v: number;
}

interface PlateMesh {
  mesh: THREE.Mesh;
  centroidFlat: THREE.Vector3;
  centroidSph: THREE.Vector3;
  cells: number;
}

const flatX = (lon: number): number => (lon / 180) * (FLAT_W / 2);
const flatZ = (lat: number): number => -(lat / 90) * (FLAT_H / 2);

function buildPlateMeshes(earth: THREE.Texture, uniforms: MorphUniforms): PlateMesh[] {
  const cols = Math.round(360 / LON_STEP);
  const rows = Math.round(180 / LAT_STEP);
  const owner = new Int8Array(cols * rows);
  const cellCenterFlat: THREE.Vector3[] = [];
  const cellCenterSph: THREE.Vector3[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const lon = -180 + (col + 0.5) * LON_STEP;
      const lat = -90 + (row + 0.5) * LAT_STEP;
      owner[row * cols + col] = plateAt(lon, lat);
      cellCenterFlat.push(new THREE.Vector3(flatX(lon), 0, flatZ(lat)));
      cellCenterSph.push(lonLatToVec3(lon, lat, undefined, R));
    }
  }

  // 各板块质心（平面与球面），用于收缩出拼图缝
  const centroidFlat = PLATES.map(() => new THREE.Vector3());
  const centroidSph = PLATES.map(() => new THREE.Vector3());
  const cellCount = PLATES.map(() => 0);
  for (let index = 0; index < owner.length; index += 1) {
    const plate = owner[index];
    centroidFlat[plate].add(cellCenterFlat[index]);
    centroidSph[plate].add(cellCenterSph[index]);
    cellCount[plate] += 1;
  }
  for (let plate = 0; plate < PLATES.length; plate += 1) {
    if (cellCount[plate] > 0) {
      centroidFlat[plate].multiplyScalar(1 / cellCount[plate]);
      centroidSph[plate].multiplyScalar(1 / cellCount[plate]);
    }
  }

  const outerMaterial = morphMaterial(
    new THREE.MeshStandardMaterial({ map: earth, vertexColors: true, roughness: 0.78, metalness: 0 }),
    uniforms,
    'plates-outer-weld2',
    false,
  );
  const sideMaterial = morphMaterial(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide }),
    uniforms,
    'plates-side-weld2',
    true,
  );

  const result: PlateMesh[] = [];
  for (let plate = 0; plate < PLATES.length; plate += 1) {
    const definition = PLATES[plate];
    const positions: number[] = [];
    const flats: number[] = [];
    const sph0s: number[] = [];
    const flat0s: number[] = [];
    const sphNormals: number[] = [];
    const flatNormals: number[] = [];
    const uvs: number[] = [];
    const plateAttr: number[] = [];
    const liftAttr: number[] = [];
    const colors: number[] = [];
    const tint = new THREE.Color(definition.color);
    const outerColor = new THREE.Color('#ffffff').lerp(tint, 0.46);
    const sideColor = tint.clone().multiplyScalar(0.62);
    let outerCount = 0;

    const push = (
      sph: THREE.Vector3,
      flat: THREE.Vector3,
      sph0: THREE.Vector3,
      flat0: THREE.Vector3,
      sn: THREE.Vector3,
      fn: THREE.Vector3,
      u: number,
      v: number,
      outer: boolean,
    ): void => {
      positions.push(sph.x, sph.y, sph.z);
      flats.push(flat.x, flat.y, flat.z);
      sph0s.push(sph0.x, sph0.y, sph0.z);
      flat0s.push(flat0.x, flat0.y, flat0.z);
      sphNormals.push(sn.x, sn.y, sn.z);
      flatNormals.push(fn.x, fn.y, fn.z);
      uvs.push(u, v);
      plateAttr.push(plate);
      liftAttr.push(definition.lift);
      const color = outer ? outerColor : sideColor;
      colors.push(color.r, color.g, color.b);
    };

    const cornerAt = (lon: number, lat: number): Corner => {
      const sph = lonLatToVec3(lon, lat, undefined, R);
      const sn = sph.clone().normalize();
      const flat = new THREE.Vector3(flatX(lon), 0, flatZ(lat));
      const shrunkSph = centroidSph[plate]
        .clone()
        .add(sph.clone().sub(centroidSph[plate]).multiplyScalar(GAP))
        .normalize()
        .multiplyScalar(R);
      const shrunkFlat = centroidFlat[plate]
        .clone()
        .add(flat.clone().sub(centroidFlat[plate]).multiplyScalar(GAP));
      shrunkFlat.y = 0;
      return {
        sph: shrunkSph,
        flat: shrunkFlat,
        sph0: sph,
        flat0: flat,
        sn,
        fn: new THREE.Vector3(0, 1, 0),
        u: (lon + 180) / 360,
        v: (lat + 90) / 180,
      };
    };

    const innerOf = (corner: Corner): { sph: THREE.Vector3; flat: THREE.Vector3; sph0: THREE.Vector3; flat0: THREE.Vector3; sn: THREE.Vector3; fn: THREE.Vector3 } => ({
      sph: corner.sph.clone().normalize().multiplyScalar(R - THICK),
      flat: new THREE.Vector3(corner.flat.x, -THICK, corner.flat.z),
      sph0: corner.sph0.clone().normalize().multiplyScalar(R - THICK),
      flat0: new THREE.Vector3(corner.flat0.x, -THICK, corner.flat0.z),
      sn: corner.sn.clone().negate(),
      fn: new THREE.Vector3(0, -1, 0),
    });

    const tri = (a: Corner, b: Corner, c: Corner, outer: boolean): void => {
      push(a.sph, a.flat, a.sph0, a.flat0, a.sn, a.fn, a.u, a.v, outer);
      push(b.sph, b.flat, b.sph0, b.flat0, b.sn, b.fn, b.u, b.v, outer);
      push(c.sph, c.flat, c.sph0, c.flat0, c.sn, c.fn, c.u, c.v, outer);
    };

    const wall = (a: Corner, b: Corner, towardSph: THREE.Vector3, towardFlat: THREE.Vector3): void => {
      const midSph = a.sph.clone().add(b.sph).multiplyScalar(0.5);
      const midFlat = a.flat.clone().add(b.flat).multiplyScalar(0.5);
      const tSph = b.sph.clone().sub(a.sph).normalize();
      const tFlat = b.flat.clone().sub(a.flat).normalize();
      const dSph = towardSph.clone().sub(midSph);
      const dFlat = towardFlat.clone().sub(midFlat);
      const nSph = dSph.sub(tSph.clone().multiplyScalar(dSph.dot(tSph))).normalize();
      const nFlat = dFlat.sub(tFlat.clone().multiplyScalar(dFlat.dot(tFlat))).normalize();
      nFlat.y = 0;
      if (nFlat.lengthSq() < 1e-6) nFlat.set(0, 0, 1);
      nFlat.normalize();
      const ai = innerOf(a);
      const bi = innerOf(b);
      const quad: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, number, number]> = [
        [a.sph, a.flat, a.sph0, a.flat0, nSph, nFlat, a.u, a.v],
        [b.sph, b.flat, b.sph0, b.flat0, nSph, nFlat, b.u, b.v],
        [bi.sph, bi.flat, bi.sph0, bi.flat0, nSph, nFlat, b.u, b.v],
        [ai.sph, ai.flat, ai.sph0, ai.flat0, nSph, nFlat, a.u, a.v],
      ];
      for (const index of [0, 1, 2, 0, 2, 3]) {
        const [sph, flat, sph0, flat0, sn, fn, u, v] = quad[index];
        push(sph, flat, sph0, flat0, sn, fn, u, v, false);
      }
    };

    const inner = (a: Corner, b: Corner, c: Corner): void => {
      const ia = innerOf(a);
      const ib = innerOf(b);
      const ic = innerOf(c);
      push(ia.sph, ia.flat, ia.sph0, ia.flat0, ia.sn, ia.fn, a.u, a.v, false);
      push(ib.sph, ib.flat, ib.sph0, ib.flat0, ib.sn, ib.fn, b.u, b.v, false);
      push(ic.sph, ic.flat, ic.sph0, ic.flat0, ic.sn, ic.fn, c.u, c.v, false);
    };

    // Pass 1：全部外表面（必须连续排在缓冲区最前面，才能让 addGroup(0, outerCount, 0) 精确覆盖全部外表面）
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const index = row * cols + col;
        if (owner[index] !== plate) continue;
        const lon0 = -180 + col * LON_STEP;
        const lon1 = lon0 + LON_STEP;
        const lat0 = -90 + row * LAT_STEP;
        const lat1 = lat0 + LAT_STEP;
        const c00 = cornerAt(lon0, lat0);
        const c10 = cornerAt(lon1, lat0);
        const c01 = cornerAt(lon0, lat1);
        const c11 = cornerAt(lon1, lat1);
        tri(c00, c10, c11, true);
        tri(c00, c11, c01, true);
        outerCount += 6;
      }
    }

    // Pass 2：全部内表面与侧壁（统一归入 addGroup(outerCount, total - outerCount, 1)）
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const index = row * cols + col;
        if (owner[index] !== plate) continue;
        const lon0 = -180 + col * LON_STEP;
        const lon1 = lon0 + LON_STEP;
        const lat0 = -90 + row * LAT_STEP;
        const lat1 = lat0 + LAT_STEP;
        const c00 = cornerAt(lon0, lat0);
        const c10 = cornerAt(lon1, lat0);
        const c01 = cornerAt(lon0, lat1);
        const c11 = cornerAt(lon1, lat1);
        inner(c00, c11, c10);
        inner(c00, c01, c11);
        // 侧壁：与相邻网格的板块不同才需要
        const neighbor = (dc: number, dr: number): number => {
          const nc = (col + dc + cols) % cols;
          const nr = row + dr;
          if (nr < 0 || nr >= rows) return plate;
          return owner[nr * cols + nc];
        };
        const centerFlat = cellCenterFlat[index];
        const centerSph = cellCenterSph[index];
        const edges: Array<[Corner, Corner, number, number, number, number]> = [
          [c00, c10, 0, -1, 0, -1],
          [c10, c11, 1, 0, 1, 0],
          [c11, c01, 0, 1, 0, 1],
          [c01, c00, -1, 0, -1, 0],
        ];
        for (const [a, b, dc, dr, sc, sr] of edges) {
          if (neighbor(dc, dr) === plate) continue;
          const nIndex = (row + sr + rows) % rows * cols + ((col + sc + cols) % cols);
          const valid = row + sr >= 0 && row + sr < rows;
          const towardSph = valid ? cellCenterSph[nIndex] : centerSph.clone().multiplyScalar(1.02);
          const towardFlat = valid
            ? cellCenterFlat[nIndex]
            : new THREE.Vector3(centerFlat.x * 1.05, 0, centerFlat.z * 1.05);
          wall(a, b, towardSph, towardFlat);
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aFlat', new THREE.Float32BufferAttribute(flats, 3));
    geometry.setAttribute('aFlat0', new THREE.Float32BufferAttribute(flat0s, 3));
    geometry.setAttribute('aSph0', new THREE.Float32BufferAttribute(sph0s, 3));
    geometry.setAttribute('aSphN', new THREE.Float32BufferAttribute(sphNormals, 3));
    geometry.setAttribute('aFlatN', new THREE.Float32BufferAttribute(flatNormals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('aPlate', new THREE.Float32BufferAttribute(plateAttr, 1));
    geometry.setAttribute('aLift', new THREE.Float32BufferAttribute(liftAttr, 1));
    const total = positions.length / 3;
    geometry.addGroup(0, outerCount, 0);
    geometry.addGroup(outerCount, total - outerCount, 1);
    geometry.computeBoundingSphere();
    // 着色器里做了卷球变形，包围球按两种形态的并集给足，避免被错误裁剪
    if (geometry.boundingSphere) geometry.boundingSphere.radius = Math.max(FLAT_W, R * 2) * 0.8;

    const mesh = new THREE.Mesh(geometry, [outerMaterial, sideMaterial]);
    mesh.name = `plate-${definition.key}`;
    mesh.userData = { plate, key: definition.key, name: definition.name };
    mesh.frustumCulled = false;
    result.push({
      mesh,
      centroidFlat: centroidFlat[plate],
      centroidSph: centroidSph[plate],
      cells: cellCount[plate],
    });
  }
  return result;
}

// ───────────────────────── 震源与火山 ─────────────────────────
interface Marker {
  plate: number;
  lon: number;
  lat: number;
  flat: THREE.Vector3;
  sph: THREE.Vector3;
  size: number;
}

function buildMarkers(plates: readonly PlateMesh[]): { quakes: Marker[]; volcanoes: Marker[] } {
  const quakes: Marker[] = [];
  const volcanoes: Marker[] = [];
  const random = makeRng(20240613);
  const cols = Math.round(360 / LON_STEP);
  const rows = Math.round(180 / LAT_STEP);
  for (let row = 1; row < rows - 1; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const lon = -180 + (col + 0.5) * LON_STEP;
      const lat = -90 + (row + 0.5) * LAT_STEP;
      const plate = plateAt(lon, lat);
      const right = plateAt(lon + LON_STEP, lat);
      const up = plateAt(lon, lat + LAT_STEP);
      if (right === plate && up === plate) continue;
      if (random() > 0.42) continue;
      const flat = new THREE.Vector3(flatX(lon), 0, flatZ(lat));
      const sph = lonLatToVec3(lon, lat, undefined, R);
      const marker: Marker = {
        plate,
        lon,
        lat,
        flat: plates[plate].centroidFlat
          .clone()
          .add(flat.clone().sub(plates[plate].centroidFlat).multiplyScalar(GAP)),
        sph: plates[plate].centroidSph
          .clone()
          .add(sph.clone().sub(plates[plate].centroidSph).multiplyScalar(GAP))
          .normalize()
          .multiplyScalar(R),
        size: 0.6 + random() * 0.9,
      };
      if (random() < 0.16) volcanoes.push(marker);
      else quakes.push(marker);
    }
  }
  // 教科书常点的几座火山（真实经纬度）
  const named: ReadonlyArray<readonly [number, number]> = [
    [138.7, 35.4],
    [37.35, -3.07],
    [-121.8, 46.2],
    [14.4, 40.8],
    [105.4, -6.1],
    [-78.4, -0.4],
    [147.9, -6.1],
    [-155.3, 19.4],
  ];
  for (const [lon, lat] of named) {
    const plate = plateAt(lon, lat);
    const flat = new THREE.Vector3(flatX(lon), 0, flatZ(lat));
    const sph = lonLatToVec3(lon, lat, undefined, R);
    volcanoes.push({
      plate,
      lon,
      lat,
      flat: plates[plate].centroidFlat
        .clone()
        .add(flat.clone().sub(plates[plate].centroidFlat).multiplyScalar(GAP)),
      sph: plates[plate].centroidSph
        .clone()
        .add(sph.clone().sub(plates[plate].centroidSph).multiplyScalar(GAP))
        .normalize()
        .multiplyScalar(R),
      size: 1.35,
    });
  }
  return { quakes, volcanoes };
}

function softDotTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = canvas2d(64, 64);
  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  gradient.addColorStop(0, 'rgba(255,246,214,1)');
  gradient.addColorStop(0.35, 'rgba(255,150,60,.95)');
  gradient.addColorStop(0.7, 'rgba(214,58,40,.55)');
  gradient.addColorStop(1, 'rgba(214,58,40,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// ───────────────────────── 地壳块状剖面 ─────────────────────────
const CX0 = -7;
const CX1 = 7;
const DEPTH = 4.6;
const BOTTOM = -4.8;
const SEA = -0.12;
const FRONT_Z = DEPTH / 2;

type BoundaryMode = 'convergent' | 'divergent';

interface CrustLayers {
  group: THREE.Group;
  mantle: THREE.Mesh;
  slab: THREE.Mesh;
  wedge: THREE.Mesh;
  crust: THREE.Mesh;
  water: THREE.Mesh;
  newLeft: THREE.Mesh;
  newRight: THREE.Mesh;
  magma: THREE.Mesh;
  /** 拉张模式下的左右两块大陆（挤出轮廓点） */
  leftBlockPoints: Array<[number, number]>;
  rightBlockPoints: Array<[number, number]>;
}

const extrudeProfile = (points: ReadonlyArray<readonly [number, number]>): THREE.BufferGeometry => {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: false, curveSegments: 1 });
  geometry.translate(0, 0, -DEPTH / 2);
  return geometry;
};

const sampleRange = (fn: (x: number) => number, from: number, to: number, steps: number): Array<[number, number]> => {
  const points: Array<[number, number]> = [];
  for (let index = 0; index <= steps; index += 1) {
    const x = lerp(from, to, index / steps);
    points.push([x, fn(x)]);
  }
  return points;
};

interface CrustProfile {
  slabTop: (x: number) => number;
  contTop: (x: number) => number;
  ridgeTop: (x: number) => number;
  gap: number;
  axis: number;
  toe: number;
  wedgeHeight: (x: number) => number;
}

function convergentProfile(push: number): CrustProfile {
  const slabTop = (x: number): number => {
    const trench = 0.95 * push * Math.exp(-(((x + 1.0) / 0.75) ** 2));
    const dip = x > 0 ? Math.min(1, x / 5.6) ** 1.15 * (1.15 + 1.75 * push) : 0;
    return -0.62 - trench - dip - 0.05 * Math.sin(x * 1.7 + 0.6);
  };
  const contTop = (x: number): number => {
    const toe = -0.95 * push * Math.exp(-(((x + 0.25) / 0.55) ** 2));
    const mountain = (0.25 + 1.55 * push) * Math.exp(-(((x - 2.3) / 1.35) ** 2));
    const hills = 0.12 * Math.sin(x * 2.3 + 1.1) + 0.06 * Math.sin(x * 5.1);
    return 0.18 + toe + mountain + hills * (0.4 + 0.6 * push);
  };
  return {
    slabTop,
    contTop,
    ridgeTop: () => 0,
    gap: 0,
    axis: 0,
    toe: -0.45,
    wedgeHeight: (x: number) => 0.95 * smoothstep(0.5, 3.2, x),
  };
}

function divergentProfile(push: number): CrustProfile {
  const gap = 0.3 + 1.45 * push;
  const axis = 0.1 + 0.1 * push;
  const blockTop = (x: number): number => {
    const side = Math.abs(x) - gap;
    const shoulder = 0.42 * push * Math.exp(-(((side - 0.5) / 0.75) ** 2));
    const hills = 0.12 * Math.sin(x * 2.1 + 0.7) + 0.06 * Math.sin(x * 4.7 + 2);
    return 0.2 + shoulder + hills * 0.8;
  };
  const ridgeTop = (x: number): number => {
    const dome = 0.45 * push * Math.exp(-((x / Math.max(0.2, gap * 0.75)) ** 2));
    const valley = 0.3 * push * Math.exp(-((x / Math.max(0.08, axis * 1.1)) ** 2));
    return -1.15 + dome - valley;
  };
  return {
    slabTop: () => -2.0,
    contTop: blockTop,
    ridgeTop,
    gap,
    axis,
    toe: 0,
    wedgeHeight: () => 0,
  };
}

function rebuildCrust(layers: CrustLayers, mode: BoundaryMode, push: number): void {
  const replace = (mesh: THREE.Mesh, points: ReadonlyArray<readonly [number, number]> | null): void => {
    mesh.geometry.dispose();
    if (!points || points.length < 3) {
      mesh.geometry = new THREE.BufferGeometry();
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    mesh.geometry = extrudeProfile(points);
  };

  if (mode === 'convergent') {
    const profile = convergentProfile(push);
    const { slabTop, contTop, wedgeHeight, toe } = profile;
    const slabBottom = (x: number): number => slabTop(x) - 0.46;
    const mantle: Array<[number, number]> = [
      [CX0, BOTTOM],
      [CX1, BOTTOM],
      ...sampleRange(slabBottom, CX1, CX0, 56),
    ];
    const slab: Array<[number, number]> = [
      ...sampleRange(slabTop, CX0, CX1, 56),
      ...sampleRange(slabBottom, CX1, CX0, 56),
    ];
    const wedge: Array<[number, number]> = [
      ...sampleRange((x) => slabTop(x) + wedgeHeight(x), toe, CX1, 44),
      ...sampleRange(slabTop, CX1, toe, 44),
    ];
    const crust: Array<[number, number]> = [
      ...sampleRange(contTop, toe, CX1, 60),
      ...sampleRange((x) => slabTop(x) + wedgeHeight(x), CX1, toe, 44),
    ];
    // 海水：海平面以下直到大陆前缘露出水面的位置
    let cross = toe;
    while (cross < CX1 && contTop(cross) < SEA) cross += 0.05;
    const surface = (x: number): number => (x >= toe ? contTop(x) : slabTop(x));
    const water: Array<[number, number]> = [
      [CX0, SEA],
      [cross, SEA],
      ...sampleRange(surface, cross, CX0, 48),
    ];
    replace(layers.mantle, mantle);
    replace(layers.slab, slab);
    replace(layers.wedge, wedge);
    replace(layers.crust, crust);
    replace(layers.water, water);
    replace(layers.newLeft, null);
    replace(layers.newRight, null);
    replace(layers.magma, null);
  } else {
    const profile = divergentProfile(push);
    const { contTop, ridgeTop, gap, axis } = profile;
    const base = -2.0;
    const mantle: Array<[number, number]> = [
      [CX0, BOTTOM],
      [CX1, BOTTOM],
      [CX1, base],
      [axis, base],
      [axis, base - 0.7],
      [-axis, base - 0.7],
      [-axis, base],
      [CX0, base],
    ];
    const left: Array<[number, number]> = [
      [CX0, base],
      ...sampleRange(contTop, CX0, -gap, 36),
      [-gap, base],
    ];
    const right: Array<[number, number]> = [
      [gap, base],
      ...sampleRange(contTop, gap, CX1, 36),
      [CX1, base],
    ];
    const newLeft: Array<[number, number]> = [
      [-gap, base],
      ...sampleRange(ridgeTop, -gap, -axis, 16),
      [-axis, base],
    ];
    const newRight: Array<[number, number]> = [
      [axis, base],
      ...sampleRange(ridgeTop, axis, gap, 16),
      [gap, base],
    ];
    const magma: Array<[number, number]> = [
      [-axis, base - 0.7],
      [axis, base - 0.7],
      [axis, ridgeTop(axis)],
      [-axis, ridgeTop(-axis)],
    ];
    const water: Array<[number, number]> = [
      [-gap, SEA],
      [gap, SEA],
      ...sampleRange(ridgeTop, gap, -gap, 24),
    ];
    replace(layers.mantle, mantle);
    replace(layers.slab, null);
    replace(layers.wedge, null);
    replace(layers.crust, null);
    replace(layers.water, water);
    replace(layers.newLeft, newLeft);
    replace(layers.newRight, newRight);
    replace(layers.magma, magma);
    layers.leftBlockPoints = left;
    layers.rightBlockPoints = right;
    return;
  }
  layers.leftBlockPoints = [];
  layers.rightBlockPoints = [];
}

// ───────────────────────── 状态 ─────────────────────────
interface PlatesState extends BaseLab3DState {
  curlProgress?: number;
  selectedPlate?: string | number;
  showQuakes?: boolean;
  showVolcanoes?: boolean;
  boundaryMode?: string;
  pushAmount?: number;
  splitAmount?: number;
  crustPart?: string;
}

function buildWorld(host: { renderer: THREE.WebGLRenderer; envTexture: THREE.Texture; coarse: boolean }): World3DDefinition<PlatesState> {
  const scene = new THREE.Scene();
  const dark = isDark();

  // ── 天空穹顶（随明暗主题换色） ──
  const skyGeometry = new THREE.SphereGeometry(300, 32, 16);
  const skyColors = new Float32Array(skyGeometry.attributes.position.count * 3);
  skyGeometry.setAttribute('color', new THREE.BufferAttribute(skyColors, 3));
  const sky = new THREE.Mesh(
    skyGeometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);
  const paintSky = (top: THREE.ColorRepresentation, bottom: THREE.ColorRepresentation): void => {
    const a = new THREE.Color(top);
    const b = new THREE.Color(bottom);
    const position = skyGeometry.attributes.position;
    const color = skyGeometry.attributes.color as THREE.BufferAttribute;
    for (let index = 0; index < position.count; index += 1) {
      const t = clamp(position.getY(index) / 300 * 0.5 + 0.5, 0, 1);
      const eased = t * t * (3 - 2 * t);
      color.setXYZ(index, lerp(b.r, a.r, eased), lerp(b.g, a.g, eased), lerp(b.b, a.b, eased));
    }
    color.needsUpdate = true;
  };
  paintSky(dark ? '#1c2733' : '#dce8ee', dark ? '#0e141b' : '#f6f1e6');

  // ── 灯光 ──
  const hemi = new THREE.HemisphereLight('#e9f1f8', '#6b5a40', dark ? 0.42 : 0.62);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff2da', dark ? 1.7 : 2.5);
  sun.position.set(-7, 11, 9);
  sun.castShadow = true;
  const shadowSize = host.coarse ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -11;
  sun.shadow.camera.right = 11;
  sun.shadow.camera.top = 8;
  sun.shadow.camera.bottom = -8;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 40;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const fill = new THREE.DirectionalLight('#cfe0f5', dark ? 0.32 : 0.55);
  fill.position.set(8, 4, -7);
  scene.add(fill);

  // ── 板块地球 ──
  const earth = createEarthTexture(host.renderer, { width: host.coarse ? 1024 : 2048, height: host.coarse ? 512 : 1024 });
  const uniforms: MorphUniforms = { curl: { value: 1 }, split: { value: 0.55 }, sel: { value: -1 }, selOn: { value: 0 } };
  const plates = buildPlateMeshes(earth.texture, uniforms);
  const globeGroup = new THREE.Group();
  globeGroup.name = 'plates-globe';
  for (const plate of plates) globeGroup.add(plate.mesh);

  // ── 步 4「海陆的未来推演」：按 2D 页的运动方向把各板块沿球面推走 ──
  // [向东, 向北]（与 2D 页 MOTION_ARROWS 一致，2D 的 dy 向下为南，这里已取反）
  const MOTION: Record<string, readonly [number, number]> = {
    eurasia: [18, -8],
    africa: [0, 15],
    america: [-18, 0],
    pacific: [-18, 12],
    indo: [0, 18],
    antarctica: [0, 0],
  };
  /** 50 百万年对应的最大位移角（弧度） */
  const FUTURE_MAX = 0.16;
  const futureAxes = PLATES.map((plate, index) => {
    const [east, north] = MOTION[plate.key] ?? [0, 0];
    const centroid = plates[index].centroidSph.clone().normalize();
    const eastTangent = new THREE.Vector3(0, 1, 0).cross(centroid);
    if (eastTangent.lengthSq() < 1e-6) eastTangent.set(1, 0, 0);
    eastTangent.normalize();
    const northTangent = centroid.clone().cross(eastTangent).normalize();
    const dir = eastTangent.multiplyScalar(east).addScaledVector(northTangent, north);
    const length = dir.length();
    const axis = length > 1e-6 ? centroid.clone().cross(dir).normalize() : new THREE.Vector3(0, 1, 0);
    return { axis, scale: length / 18, flatX: east / 18, flatZ: -north / 18 };
  });
  let futureNow = 0;
  scene.add(globeGroup);

  const markers = buildMarkers(plates);
  const quakeGeometry = new THREE.BufferGeometry();
  quakeGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(markers.quakes.length * 3), 3));
  const quakeMaterial = new THREE.PointsMaterial({
    size: 0.34,
    sizeAttenuation: true,
    map: softDotTexture(),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const quakePoints = new THREE.Points(quakeGeometry, quakeMaterial);
  quakePoints.frustumCulled = false;
  globeGroup.add(quakePoints);

  const volcanoGeometry = new THREE.ConeGeometry(0.085, 0.24, 8, 1);
  volcanoGeometry.translate(0, 0.12, 0);
  const volcanoMaterial = new THREE.MeshStandardMaterial({
    color: '#7c2f22',
    roughness: 0.7,
    emissive: '#ff5a1f',
    emissiveIntensity: 0.35,
  });
  const volcanoMesh = new THREE.InstancedMesh(volcanoGeometry, volcanoMaterial, markers.volcanoes.length);
  volcanoMesh.frustumCulled = false;
  globeGroup.add(volcanoMesh);

  // ── 地壳剖面 ──
  const crustGroup = new THREE.Group();
  crustGroup.name = 'plates-crust';
  crustGroup.visible = false;
  scene.add(crustGroup);
  const layerMaterial = (color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0, ...extra });
  const layers: CrustLayers = {
    group: crustGroup,
    mantle: new THREE.Mesh(new THREE.BufferGeometry(), layerMaterial('#c0501f', { emissive: '#7a1e05', emissiveIntensity: 0.35 })),
    slab: new THREE.Mesh(new THREE.BufferGeometry(), layerMaterial('#3d4a55', { roughness: 0.7 })),
    wedge: new THREE.Mesh(new THREE.BufferGeometry(), layerMaterial('#d9762f', { emissive: '#8a2a08', emissiveIntensity: 0.3 })),
    crust: new THREE.Mesh(new THREE.BufferGeometry(), layerMaterial('#c9a67a')),
    water: new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({ color: '#2f7fb0', roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.62 }),
    ),
    newLeft: new THREE.Mesh(new THREE.BufferGeometry(), layerMaterial('#39424b', { roughness: 0.7 })),
    newRight: new THREE.Mesh(new THREE.BufferGeometry(), layerMaterial('#39424b', { roughness: 0.7 })),
    magma: new THREE.Mesh(new THREE.BufferGeometry(), layerMaterial('#ff7a1a', { emissive: '#ff3d00', emissiveIntensity: 0.9 })),
    leftBlockPoints: [],
    rightBlockPoints: [],
  };
  const partNames: Record<string, string> = {
    mantle: '地幔',
    slab: '俯冲的大洋板块',
    wedge: '地幔楔',
    crust: '大陆地壳',
    water: '海水',
    newLeft: '新生的洋壳',
    newRight: '新生的洋壳',
    magma: '岩浆',
  };
  const layerMeshes: Array<[string, THREE.Mesh]> = [
    ['mantle', layers.mantle],
    ['slab', layers.slab],
    ['wedge', layers.wedge],
    ['crust', layers.crust],
    ['water', layers.water],
    ['newLeft', layers.newLeft],
    ['newRight', layers.newRight],
    ['magma', layers.magma],
  ];
  for (const [key, mesh] of layerMeshes) {
    mesh.userData = { part: key, name: partNames[key] };
    mesh.castShadow = key !== 'water';
    mesh.receiveShadow = true;
    crustGroup.add(mesh);
  }
  // 拉张模式下左右两块大陆（复用 crust 材质，另开两个网格）
  const leftBlock = new THREE.Mesh(new THREE.BufferGeometry(), layerMaterial('#c9a67a'));
  const rightBlock = new THREE.Mesh(new THREE.BufferGeometry(), layerMaterial('#c9a67a'));
  for (const mesh of [leftBlock, rightBlock]) {
    mesh.userData = { part: 'crust', name: '大陆地壳' };
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    crustGroup.add(mesh);
  }

  // 火山锥 / 岩浆通道 / 震源 / 运动箭头
  const volcanoCones: THREE.Mesh[] = [];
  const conduitMaterial = new THREE.MeshStandardMaterial({ color: '#ff6a12', emissive: '#ff3b00', emissiveIntensity: 1.1, roughness: 0.6 });
  const conduits: THREE.Mesh[] = [];
  const coneMaterial = new THREE.MeshStandardMaterial({ color: '#6b4a3a', roughness: 0.85, emissive: '#ff4a10', emissiveIntensity: 0.12 });
  for (let index = 0; index < 3; index += 1) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1, 14, 1), coneMaterial);
    cone.castShadow = true;
    cone.userData = { part: 'volcano', name: '火山' };
    crustGroup.add(cone);
    volcanoCones.push(cone);
    const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 1, 10, 1), conduitMaterial);
    conduit.userData = { part: 'magma', name: '岩浆通道' };
    crustGroup.add(conduit);
    conduits.push(conduit);
  }
  const foci: THREE.Mesh[] = [];
  const fociMaterial = new THREE.MeshBasicMaterial({ color: '#ffd166', toneMapped: false });
  for (let index = 0; index < 9; index += 1) {
    const focus = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), fociMaterial);
    focus.userData = { part: 'quake', name: '震源' };
    crustGroup.add(focus);
    foci.push(focus);
  }
  const arrowMaterial = new THREE.MeshBasicMaterial({ color: '#b23a38', toneMapped: false });
  const makeArrow = (): THREE.Group => {
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 10, 1), arrowMaterial);
    shaft.rotation.z = -Math.PI / 2;
    shaft.position.x = 0.5;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 12, 1), arrowMaterial);
    head.rotation.z = -Math.PI / 2;
    head.position.x = 1.1;
    group.add(shaft, head);
    group.userData = { shaft, head };
    return group;
  };
  const arrowLeft = makeArrow();
  const arrowRight = makeArrow();
  crustGroup.add(arrowLeft, arrowRight);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(26, 48),
    new THREE.ShadowMaterial({ opacity: dark ? 0.4 : 0.22 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = BOTTOM - 0.02;
  ground.receiveShadow = true;
  crustGroup.add(ground);

  // ── 运行状态 ──
  let themeDark = dark;
  let curl = 1;
  let split = 0.55;
  let push = 0.65;
  let lastCurl = -1;
  let lastSplit = -1;
  let lastMode: BoundaryMode | '' = '';
  let lastPush = -1;
  let selectedPlate = -1;
  let selectedPart = '';
  let spinAngle = 0;
  const scratch = new THREE.Vector3();
  const scratchUp = new THREE.Vector3(0, 1, 0);
  const scratchDir = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const scratchMatrix = new THREE.Matrix4();
  const scratchScale = new THREE.Vector3();
  const markerSph = new THREE.Vector3();
  const poseCrust = new THREE.Vector3(0, -1.2, 0);
  const poseGlobe = new THREE.Vector3(0, 0, 0);
  const labelPoint = new THREE.Vector3();
  const labelCenter = new THREE.Vector3();
  const inverse = new THREE.Matrix4();
  const localRay = new THREE.Ray();

  const updateMarkers = (): void => {
    const position = quakeGeometry.attributes.position as THREE.BufferAttribute;
    for (let index = 0; index < markers.quakes.length; index += 1) {
      const marker = markers.quakes[index];
      const lift = PLATES[marker.plate].lift * split + (marker.plate === selectedPlate ? 0.42 * split : 0);
      scratch.copy(marker.flat).addScaledVector(scratchUp, lift);
      scratchDir.copy(marker.sph).normalize();
      markerSph.copy(marker.sph).addScaledVector(scratchDir, lift);
      scratch.lerp(markerSph, curl);
      position.setXYZ(index, scratch.x, scratch.y, scratch.z);
    }
    position.needsUpdate = true;
    for (let index = 0; index < markers.volcanoes.length; index += 1) {
      const marker = markers.volcanoes[index];
      const lift = PLATES[marker.plate].lift * split + (marker.plate === selectedPlate ? 0.42 * split : 0);
      scratch.copy(marker.flat).addScaledVector(scratchUp, lift);
      scratchDir.copy(marker.sph).normalize();
      markerSph.copy(marker.sph).addScaledVector(scratchDir, lift);
      scratch.lerp(markerSph, curl);
      scratchDir.lerp(scratchUp, 1 - curl).normalize();
      scratchQuat.setFromUnitVectors(scratchUp, scratchDir);
      scratchScale.setScalar(marker.size);
      scratchMatrix.compose(scratch, scratchQuat, scratchScale);
      volcanoMesh.setMatrixAt(index, scratchMatrix);
    }
    volcanoMesh.instanceMatrix.needsUpdate = true;
  };

  const applyCrust = (mode: BoundaryMode, value: number): void => {
    rebuildCrust(layers, mode, value);
    // 拉张模式的两块大陆
    const apply = (mesh: THREE.Mesh, points: Array<[number, number]> | undefined): void => {
      mesh.geometry.dispose();
      if (!points || points.length < 3) {
        mesh.geometry = new THREE.BufferGeometry();
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      mesh.geometry = extrudeProfile(points);
    };
    apply(leftBlock, layers.leftBlockPoints);
    apply(rightBlock, layers.rightBlockPoints);
    const profile = mode === 'convergent' ? convergentProfile(value) : divergentProfile(value);
    // 火山与岩浆通道
    const spots: ReadonlyArray<readonly [number, number]> = [
      [2.25, 0.7],
      [3.05, -0.5],
      [3.75, 1.1],
    ];
    for (let index = 0; index < volcanoCones.length; index += 1) {
      const [x, z] = spots[index];
      const cone = volcanoCones[index];
      const conduit = conduits[index];
      if (mode !== 'convergent') {
        cone.visible = false;
        conduit.visible = false;
        continue;
      }
      cone.visible = true;
      conduit.visible = true;
      const height = 0.55 + 0.55 * value;
      cone.scale.set(1, height, 1);
      cone.position.set(x, profile.contTop(x) + height / 2 - 0.04, z);
      const from = profile.slabTop(x) + profile.wedgeHeight(x) * 0.4;
      const to = profile.contTop(x) + 0.05;
      const length = Math.max(0.1, to - from);
      conduit.scale.set(1, length, 1);
      conduit.position.set(x, from + length / 2, FRONT_Z + 0.03);
    }
    // 贝尼奥夫带震源
    for (let index = 0; index < foci.length; index += 1) {
      const focus = foci[index];
      if (mode !== 'convergent') {
        focus.visible = false;
        continue;
      }
      focus.visible = true;
      const x = 0.4 + index * 0.62;
      focus.position.set(x, profile.slabTop(x) - 0.05, FRONT_Z + 0.05);
      focus.userData.depth = index;
    }
    // 板块运动箭头
    const setArrow = (group: THREE.Group, x: number, y: number, dir: 1 | -1, length: number): void => {
      group.position.set(x, y, FRONT_Z + 0.06);
      group.scale.set(dir * length, 1, 1);
    };
    if (mode === 'convergent') {
      setArrow(arrowLeft, -5.2, profile.slabTop(-4.5) - 0.22, 1, 0.7 + 0.9 * value);
      setArrow(arrowRight, 5.6, profile.contTop(5.4) - 0.75, -1, 0.6 + 0.7 * value);
    } else {
      setArrow(arrowLeft, -3.4, -1.2, -1, 0.6 + 0.9 * value);
      setArrow(arrowRight, 3.4, -1.2, 1, 0.6 + 0.9 * value);
    }
  };

  /** 视角按钮 → 场景模式（显式点「剖开地壳」立即切剖面，点平面/俯看/斜看立即回地球） */
  const VIEW_MODE: Record<string, 'globe' | 'crust'> = {
    flat: 'globe',
    globe: 'globe',
    pacific: 'globe',
    tilt: 'globe',
    top: 'globe',
    crust: 'crust',
    section: 'crust',
  };

  const modeOf = (state: PlatesState): 'globe' | 'crust' => {
    // 1) 显式视角优先
    const byView = VIEW_MODE[strOf(state, 'view', '')];
    if (byView) return byView;
    // 2) 2D 页显式给出的场景模式
    const explicit = strOf(state, 'sceneMode', '');
    if (explicit === 'globe' || explicit === 'crust') return explicit;
    // 3) 兜底按步骤分流（不再用 boundaryMode / pushAmount 是否存在来判断——它们总在初始状态里，会把剖面永久锁死）
    return state.step === 1 ? 'crust' : 'globe';
  };

  const poseFor = (state: PlatesState): { target: THREE.Vector3; az: number; el: number; dist: number } => {
    const mode = modeOf(state);
    const view = state.view;
    if (mode === 'crust') {
      if (view === 'section' || view === 'crust') return { target: poseCrust, az: 0, el: 6, dist: 24 };
      if (view === 'top') return { target: poseCrust, az: 0, el: 78, dist: 26 };
      if (view === 'tilt') return { target: poseCrust, az: 32, el: 26, dist: 25 };
      return { target: poseCrust, az: 16, el: 20, dist: 24 };
    }
    const flat = curl < 0.5;
    if (view === 'top' || view === 'flat') return { target: poseGlobe, az: 0, el: 86, dist: 19 };
    if (view === 'tilt') return { target: poseGlobe, az: flat ? 18 : -72, el: flat ? 52 : 30, dist: flat ? 18 : 13 };
    if (view === 'section' || view === 'crust') return { target: poseGlobe, az: 0, el: 4, dist: 20 };
    return { target: poseGlobe, az: flat ? 0 : -90, el: flat ? 58 : 22, dist: flat ? 18 : 13.5 };
  };

  const definition: World3DDefinition<PlatesState> = {
    scene,
    exposure: 1.0,
    style: { bgTop: dark ? '#1c2733' : '#dce8ee', bgBottom: dark ? '#0e141b' : '#f6f1e6' },
    cam: { fov: 30, near: 0.5, far: 700, dist: [7, 42], el: [-8, 88], az: [-180, 180], pan: 9 },
    poseKey: (state) => `${modeOf(state)}|${state.view}`,
    pose: (state) => poseFor(state),
    update(state, dt, elapsed) {
      const nowDark = isDark();
      if (nowDark !== themeDark) {
        themeDark = nowDark;
        paintSky(nowDark ? '#1c2733' : '#dce8ee', nowDark ? '#0e141b' : '#f6f1e6');
        hemi.intensity = nowDark ? 0.42 : 0.62;
        sun.intensity = nowDark ? 1.7 : 2.5;
        fill.intensity = nowDark ? 0.32 : 0.55;
        scene.environmentIntensity = nowDark ? 0.22 : 0.34;
        (ground.material as THREE.ShadowMaterial).opacity = nowDark ? 0.4 : 0.22;
      }
      const mode = modeOf(state);
      globeGroup.visible = mode === 'globe';
      crustGroup.visible = mode === 'crust';

      const targetCurl = state.view === 'flat' ? 0 : clamp(numOf(state, 'curlProgress', 1), 0, 1);
      const targetSplit = clamp(numOf(state, 'splitAmount', boolOf(state, 'pop', false) ? 1 : 0.55), 0, 1.4);
      if (lastCurl < 0) {
        curl = targetCurl;
        split = targetSplit;
      } else {
        curl += (targetCurl - curl) * (1 - Math.exp(-dt * 3.2));
        split += (targetSplit - split) * (1 - Math.exp(-dt * 6));
      }
      uniforms.curl.value = curl;
      uniforms.split.value = split;

      const selection = state.selectedPlate;
      if (typeof selection === 'number') selectedPlate = selection;
      else if (typeof selection === 'string') {
        const found = PLATES.findIndex((plate) => plate.key === selection || plate.name === selection);
        selectedPlate = found;
      } else selectedPlate = -1;
      uniforms.sel.value = selectedPlate;
      uniforms.selOn.value = selectedPlate >= 0 ? 1 : 0;

      if (mode === 'globe') {
        if (boolOf(state, 'spin', false) && curl > 0.8) {
          spinAngle += dt * 0.3;
          globeGroup.rotation.y = spinAngle;
        }
        // 步 4：未来推演位移（futureMya 0 → 50 百万年），板块沿各自运动方向滑开
        const futureTarget = state.step === 3 ? clamp(numOf(state, 'futureMya', 0) / 50, 0, 1.2) : 0;
        futureNow += (futureTarget - futureNow) * (1 - Math.exp(-dt * 4));
        if (Math.abs(futureTarget - futureNow) < 1e-4) futureNow = futureTarget;
        for (let index = 0; index < plates.length; index += 1) {
          const mesh = plates[index].mesh;
          const motion = futureAxes[index];
          if (curl > 0.5) {
            mesh.quaternion.setFromAxisAngle(motion.axis, futureNow * FUTURE_MAX * motion.scale);
            mesh.position.set(0, 0, 0);
          } else {
            mesh.quaternion.identity();
            mesh.position.set(futureNow * FUTURE_MAX * R * motion.flatX, 0, futureNow * FUTURE_MAX * R * motion.flatZ);
          }
        }
        quakePoints.visible = boolOf(state, 'showQuakes', state.step === 2);
        volcanoMesh.visible = boolOf(state, 'showVolcanoes', state.step === 2);
        quakeMaterial.size = 0.3 + 0.06 * Math.sin(elapsed * 3.4);
        volcanoMaterial.emissiveIntensity = 0.3 + 0.18 * Math.sin(elapsed * 2.1);
        if (Math.abs(curl - lastCurl) > 1e-4 || Math.abs(split - lastSplit) > 1e-4) {
          lastCurl = curl;
          lastSplit = split;
          updateMarkers();
        }
      } else {
        const boundary: BoundaryMode = strOf(state, 'boundaryMode', 'convergent') === 'divergent' ? 'divergent' : 'convergent';
        const target = state.play
          ? 0.5 - 0.5 * Math.cos(elapsed * 0.85)
          : clamp(numOf(state, 'pushAmount', 0.65), 0, 1);
        push += (target - push) * (1 - Math.exp(-dt * 5));
        if (boundary !== lastMode || Math.abs(push - lastPush) > 0.004) {
          lastMode = boundary;
          lastPush = push;
          applyCrust(boundary, push);
        }
        for (let index = 0; index < foci.length; index += 1) {
          const focus = foci[index];
          const visible = boolOf(state, 'showQuakes', true);
          focus.visible = visible && boundary === 'convergent';
          const pulse = 0.8 + 0.5 * Math.max(0, Math.sin(elapsed * 4 - index * 0.7));
          focus.scale.setScalar(pulse);
        }
        conduitMaterial.emissiveIntensity = 0.9 + 0.35 * Math.sin(elapsed * 3);
      }
    },
    labels(helper: World3DLabelHelper, state: PlatesState, alpha: number) {
      const mode = modeOf(state);
      if (mode === 'globe') {
        // 球面形态下用「锚点深度是否比球心更远」判断是否转到背面
        const center = curl > 0.5 ? helper.scr(labelCenter.set(0, 0, 0)) : null;
        for (let index = 0; index < plates.length; index += 1) {
          const plate = plates[index];
          const lift = PLATES[index].lift * split + (index === selectedPlate ? 0.42 * split : 0);
          scratch.copy(plate.centroidFlat).addScaledVector(scratchUp, lift);
          scratchDir.copy(plate.centroidSph).normalize();
          if (futureNow > 1e-4) scratchDir.applyAxisAngle(futureAxes[index].axis, futureNow * FUTURE_MAX * futureAxes[index].scale);
          markerSph.copy(scratchDir).multiplyScalar(R + lift);
          scratch.lerp(markerSph, curl);
          if (futureNow > 1e-4) {
            scratch.x += (1 - curl) * futureNow * FUTURE_MAX * R * futureAxes[index].flatX;
            scratch.z += (1 - curl) * futureNow * FUTURE_MAX * R * futureAxes[index].flatZ;
          }
          // 转到地球自转后的世界坐标
          scratch.applyAxisAngle(scratchUp, globeGroup.rotation.y);
          const projected = helper.scr(scratch);
          if (!projected) continue;
          if (center && projected.z > center.z + 1e-4) continue;
          helper.tag(`plate-${index}`, PLATES[index].name, projected.x, projected.y, {
            dot: PLATES[index].color,
            op: alpha * (index === selectedPlate ? 1 : 0.92),
            size: index === selectedPlate ? 1.02 : 0.9,
          });
        }
        if (boolOf(state, 'showQuakes', state.step === 2)) {
          helper.hand('plates-quake', '震源（板块交界地带）', helper.VW * 0.5, helper.VH * 0.06, {
            color: '#b23a38',
            size: 0.86,
            op: alpha * 0.9,
          });
        }
      } else {
        const boundary: BoundaryMode = strOf(state, 'boundaryMode', 'convergent') === 'divergent' ? 'divergent' : 'convergent';
        const profile = boundary === 'convergent' ? convergentProfile(push) : divergentProfile(push);
        const at = (id: string, text: string, x: number, y: number, key: string, z = FRONT_Z + 0.05): void => {
          const projected = helper.scr(labelPoint.set(x, y, z));
          if (!projected) return;
          helper.tag(id, text, projected.x, projected.y, { key, op: alpha, size: 0.86 });
        };
        if (boundary === 'convergent') {
          at('cr-trench', '海沟', -1.0, profile.slabTop(-1.0) - 0.25, '#2b67a3');
          at('cr-slab', '俯冲的大洋板块', -4.6, profile.slabTop(-4.6) - 0.25, '#3d4a55');
          at('cr-mountain', '山脉（挤压隆起）', 2.3, profile.contTop(2.3) + 0.9, '#8a6a3f');
          at('cr-volcano', '火山', 3.05, profile.contTop(3.05) + 1.25, '#b23a38');
          at('cr-cont', '大陆板块', 5.6, profile.contTop(5.6) - 0.45, '#c9a67a');
          at('cr-mantle', '地幔', 0.4, BOTTOM + 0.7, '#c0501f');
          if (boolOf(state, 'showQuakes', true)) at('cr-quake', '震源', 1.6, profile.slabTop(1.6) - 0.35, '#c9771a');
        } else {
          at('cr-rift', '裂谷', 0, 0.35, '#b23a38');
          at('cr-new', '新生的洋壳', profile.gap * 0.55, -1.45, '#39424b');
          at('cr-magma', '岩浆上涌', 0, -2.5, '#ff6a12');
          at('cr-left', '大陆板块', -5.2, -0.9, '#c9a67a');
          at('cr-right', '大陆板块', 5.2, -0.9, '#c9a67a');
          at('cr-mantle2', '地幔', 0.4, BOTTOM + 0.7, '#c0501f');
        }
        if (selectedPart) {
          helper.hand('cr-part', `选中：${partNames[selectedPart] ?? selectedPart}`, helper.VW * 0.5, helper.VH * 0.06, {
            color: '#b23a38',
            size: 0.9,
            op: alpha,
          });
        }
      }
    },
    pick(raycaster: THREE.Raycaster, state: PlatesState, engine: LabEngine3DBridge<PlatesState>) {
      const mode = modeOf(state);
      if (mode === 'globe') {
        const plate = pickPlate(raycaster);
        if (plate < 0) return;
        engine.patchState?.({ selectedPlate: PLATES[plate].key });
        return;
      }
      const hits = raycaster.intersectObjects(crustGroup.children, false);
      const hit = hits.find((item) => (item.object.userData?.part as string | undefined));
      if (!hit) return;
      const part = hit.object.userData.part as string;
      selectedPart = part;
      engine.patchState?.({ crustPart: part });
      engine.pickAt3d?.(hit.point.x, hit.point.z, part);
    },
    hover(raycaster: THREE.Raycaster, state: PlatesState) {
      if (modeOf(state) === 'globe') return pickPlate(raycaster) >= 0;
      return raycaster.intersectObjects(crustGroup.children, false).some((item) => Boolean(item.object.userData?.part));
    },
    dispose() {
      earth.texture.dispose();
      for (const plate of plates) plate.mesh.geometry.dispose();
      quakeGeometry.dispose();
      volcanoGeometry.dispose();
      skyGeometry.dispose();
    },
  };

  /** 射线与「当前形态」的板块求交，返回板块序号（未命中返回 -1） */
  function pickPlate(raycaster: THREE.Raycaster): number {
    inverse.copy(globeGroup.matrixWorld).invert();
    localRay.copy(raycaster.ray).applyMatrix4(inverse);
    if (curl > 0.5) {
      const radius = R + 0.2;
      const origin = localRay.origin;
      const direction = localRay.direction;
      const b = origin.dot(direction);
      const c = origin.lengthSq() - radius * radius;
      const disc = b * b - c;
      if (disc < 0) return -1;
      const t = -b - Math.sqrt(disc);
      if (t <= 0) return -1;
      const point = origin.clone().addScaledVector(direction, t);
      const lon = Math.atan2(-point.z, point.x) / DEG;
      const lat = Math.asin(clamp(point.y / radius, -1, 1)) / DEG;
      return plateAt(lon, lat);
    }
    if (Math.abs(localRay.direction.y) < 1e-4) return -1;
    const t = -localRay.origin.y / localRay.direction.y;
    if (t <= 0) return -1;
    const point = localRay.origin.clone().addScaledVector(localRay.direction, t);
    const lon = wrapLon((point.x / (FLAT_W / 2)) * 180 + 180);
    const lat = clamp((-point.z / (FLAT_H / 2)) * 90, -90, 90);
    if (Math.abs(point.x) > FLAT_W / 2 || Math.abs(point.z) > FLAT_H / 2) return -1;
    return plateAt(lon, lat);
  }

  return definition;
}

export default createWorldSceneModule<PlatesState>((host) => buildWorld(host));
