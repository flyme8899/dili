/**
 * `/huline` 胡焕庸线 · 3D 中国立体人口柱状地图（Pattern B · createWorldSceneModule）。
 *
 * 数千根 InstancedMesh 人口柱（暖→红）+ 可平移/旋转的发光红玻璃黑河—腾冲线；
 * 东南柱林如山、西北稀疏平缓。状态：censusYear / lineOffset / lineAngle / showDots / comparePair。
 * 机位：overview / southeast / northwest。
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import {
  createWorldSceneModule,
  releaseWorldResources,
  type ThemedWorld3DDefinition,
  type WorldHostContext,
} from '@/components/three/worldHost';
import {
  CN_BOX,
  DEFAULT_CAM,
  HU_LINE,
  PROVINCES,
  bool,
  buildChinaBaseMesh,
  disposeObject,
  huSide,
  isDarkTheme,
  isInChina,
  lonLatToSand,
  num,
  popDensity,
  str,
} from './_helpersA';

export interface HulineState extends BaseLab3DState {
  censusYear?: 2000 | 2010 | 2020 | number;
  lineOffset?: number;
  lineAngle?: number;
  showDots?: boolean;
  comparePair?: string;
}

type CensusYear = 2000 | 2010 | 2020;

const WARM_LOW = new THREE.Color('#f2d7a0');
const WARM_MID = new THREE.Color('#e87840');
const WARM_HIGH = new THREE.Color('#c02818');

const POSES: Record<string, { az: number; el: number; dist: number; target: [number, number, number] }> = {
  overview: { az: -28, el: 48, dist: 34, target: [0.5, 0.6, 0.2] },
  southeast: { az: 18, el: 36, dist: 22, target: [5.2, 1.2, 2.4] },
  northwest: { az: -58, el: 42, dist: 24, target: [-5.5, 0.4, -1.8] },
};

function censusOf(state: HulineState): CensusYear {
  const y = num(state.censusYear, 2020);
  if (y <= 2005) return 2000;
  if (y <= 2015) return 2010;
  return 2020;
}

function densityColor(t: number, out: THREE.Color): THREE.Color {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  if (x < 0.5) return out.copy(WARM_LOW).lerp(WARM_MID, x * 2);
  return out.copy(WARM_MID).lerp(WARM_HIGH, (x - 0.5) * 2);
}

function heightFromDensity(d: number): number {
  return Math.max(0.06, Math.log1p(d) * 0.55);
}

interface Sample {
  lon: number;
  lat: number;
  x: number;
  z: number;
}

function parseComparePair(raw: string): { a: string; b: string } | null {
  const m = raw.toLowerCase().match(/^([a-z]{2})-([a-z]{2})$/);
  if (!m) return null;
  return { a: m[1].toUpperCase(), b: m[2].toUpperCase() };
}

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<HulineState> {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xe9e2d4, 0.011);

  const hemi = new THREE.HemisphereLight('#f4efe4', '#8a7a62', 0.55);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#fff4e6', 1.35);
  key.position.set(-10, 18, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(host.coarse ? 1024 : 2048, host.coarse ? 1024 : 2048);
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 50;
  key.shadow.camera.left = -18;
  key.shadow.camera.right = 18;
  key.shadow.camera.top = 16;
  key.shadow.camera.bottom = -16;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#ffc8a0', 0.85);
  rim.position.set(12, 8, -14);
  scene.add(rim);
  const fill = new THREE.DirectionalLight('#a8c4d8', 0.35);
  fill.position.set(4, 6, 12);
  scene.add(fill);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(22, 64),
    new THREE.MeshStandardMaterial({ color: '#d8cdb8', roughness: 0.95, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.08;
  ground.receiveShadow = true;
  scene.add(ground);

  const chinaBase = buildChinaBaseMesh(0.26, '#cbb892');
  chinaBase.position.y = 0;
  scene.add(chinaBase);
  const baseTopY = 0.26;

  // ── 采样网格 → InstancedMesh 人口柱 ──
  const step = host.coarse ? 1.35 : 0.85;
  const samples: Sample[] = [];
  for (let lat = CN_BOX.lat0 + 0.4; lat <= CN_BOX.lat1 - 0.3; lat += step) {
    for (let lon = CN_BOX.lon0 + 0.5; lon <= CN_BOX.lon1 - 0.4; lon += step) {
      if (!isInChina(lon, lat)) continue;
      const [x, z] = lonLatToSand(lon, lat);
      samples.push({ lon, lat, x, z });
    }
  }

  const colGeo = new THREE.BoxGeometry(1, 1, 1);
  colGeo.translate(0, 0.5, 0);
  const colMat = new THREE.MeshStandardMaterial({
    roughness: 0.55,
    metalness: 0.08,
    vertexColors: false,
  });
  const columns = new THREE.InstancedMesh(colGeo, colMat, Math.max(1, samples.length));
  columns.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  columns.castShadow = !host.coarse;
  columns.receiveShadow = true;
  columns.frustumCulled = false;
  scene.add(columns);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let columnYear: CensusYear | null = null;

  const rebuildColumns = (year: CensusYear): void => {
    if (columnYear === year) return;
    columnYear = year;
    let maxD = 1;
    const densities = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i += 1) {
      const d = popDensity(samples[i].lon, samples[i].lat, year);
      densities[i] = d;
      if (d > maxD) maxD = d;
    }
    const colW = host.coarse ? 0.42 : 0.32;
    for (let i = 0; i < samples.length; i += 1) {
      const s = samples[i];
      const d = densities[i];
      const h = heightFromDensity(d);
      const t = Math.pow(d / maxD, 0.55);
      densityColor(t, color);
      dummy.position.set(s.x, baseTopY, s.z);
      dummy.scale.set(colW, h, colW);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      columns.setMatrixAt(i, dummy.matrix);
      columns.setColorAt(i, color);
    }
    columns.count = samples.length;
    columns.instanceMatrix.needsUpdate = true;
    if (columns.instanceColor) columns.instanceColor.needsUpdate = true;
  };
  rebuildColumns(2020);

  // ── 点子图（可选） ──
  const dotGeo = new THREE.SphereGeometry(0.09, 8, 6);
  const dotMat = new THREE.MeshStandardMaterial({
    color: '#c0392b',
    emissive: '#c0392b',
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });
  const maxDots = host.coarse ? 180 : 420;
  const dots = new THREE.InstancedMesh(dotGeo, dotMat, maxDots);
  dots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dots.visible = false;
  scene.add(dots);

  let dotsBuiltFor: CensusYear | null = null;
  const rebuildDots = (year: CensusYear): void => {
    if (dotsBuiltFor === year) return;
    dotsBuiltFor = year;
    const ranked = samples
      .map((s) => ({ s, d: popDensity(s.lon, s.lat, year) }))
      .sort((a, b) => b.d - a.d)
      .slice(0, maxDots);
    for (let i = 0; i < ranked.length; i += 1) {
      const { s, d } = ranked[i];
      const h = heightFromDensity(d);
      dummy.position.set(s.x, baseTopY + h + 0.12, s.z);
      dummy.scale.setScalar(0.7 + Math.min(1.4, d / 200));
      dummy.updateMatrix();
      dots.setMatrixAt(i, dummy.matrix);
    }
    dots.count = ranked.length;
    dots.instanceMatrix.needsUpdate = true;
  };

  // ── 胡焕庸线红玻璃板 ──
  const [ax0, az0] = lonLatToSand(HU_LINE.a.lon, HU_LINE.a.lat);
  const [bx0, bz0] = lonLatToSand(HU_LINE.b.lon, HU_LINE.b.lat);
  const lineLen0 = Math.hypot(bx0 - ax0, bz0 - az0);
  const lineMid0 = new THREE.Vector3((ax0 + bx0) / 2, baseTopY + 2.4, (az0 + bz0) / 2);
  const baseYaw = Math.atan2(bx0 - ax0, bz0 - az0);

  const glassGeo = new THREE.BoxGeometry(0.18, 4.8, lineLen0 + 1.2);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#e02020',
    emissive: '#ff2020',
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.32,
    roughness: 0.08,
    metalness: 0.05,
    transmission: 0.55,
    thickness: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.copy(lineMid0);
  glass.castShadow = false;
  scene.add(glass);

  const edgeGeo = new THREE.BoxGeometry(0.05, 4.85, lineLen0 + 1.25);
  const edgeMat = new THREE.MeshBasicMaterial({
    color: '#ff5555',
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    toneMapped: false,
  });
  const edge = new THREE.Mesh(edgeGeo, edgeMat);
  glass.add(edge);

  const makeEndpoint = (): THREE.Mesh =>
    new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 16, 12),
      new THREE.MeshStandardMaterial({
        color: '#c0392b',
        emissive: '#c0392b',
        emissiveIntensity: 0.6,
      }),
    );
  const endpointA = makeEndpoint();
  const endpointB = makeEndpoint();
  scene.add(endpointA, endpointB);

  const placeHuLine = (offset: number, angleDeg: number): void => {
    const rad = (angleDeg * Math.PI) / 180;
    const yaw = baseYaw + rad;
    // 法向偏移（沙盘 xz）：与线垂直
    const nx = Math.cos(yaw);
    const nz = -Math.sin(yaw);
    const ox = nx * offset * 0.55;
    const oz = nz * offset * 0.55;
    glass.position.set(lineMid0.x + ox, lineMid0.y, lineMid0.z + oz);
    glass.rotation.set(0, yaw, 0);

    const half = lineLen0 * 0.5;
    const dx = Math.sin(yaw) * half;
    const dz = Math.cos(yaw) * half;
    endpointA.position.set(glass.position.x - dx, baseTopY + 0.28, glass.position.z - dz);
    endpointB.position.set(glass.position.x + dx, baseTopY + 0.28, glass.position.z + dz);
  };
  placeHuLine(0, 0);

  // ── 对比省柱（江苏 vs 青海等） ──
  const compareGroup = new THREE.Group();
  scene.add(compareGroup);
  const makeComparePillar = (hex: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.34, 1, 10),
      new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.25,
        roughness: 0.45,
      }),
    );
    mesh.castShadow = true;
    return mesh;
  };
  const compareA = makeComparePillar('#d94a2a');
  const compareB = makeComparePillar('#4a7ab0');
  compareGroup.add(compareA, compareB);
  compareGroup.visible = false;

  // SE/NW 人口份额缓存
  let shareKey = '';
  let seShare = 0.94;
  let nwShare = 0.06;

  const recomputeShares = (year: CensusYear, offset: number, angle: number): void => {
    const key = `${year}|${offset.toFixed(2)}|${angle.toFixed(2)}`;
    if (key === shareKey) return;
    shareKey = key;
    let se = 0;
    let nw = 0;
    const stride = host.coarse ? 2 : 1;
    for (let i = 0; i < samples.length; i += stride) {
      const s = samples[i];
      const d = popDensity(s.lon, s.lat, year);
      const side = huSide(s.lon, s.lat, offset, angle);
      if (side >= 0) se += d;
      else nw += d;
    }
    const total = se + nw || 1;
    seShare = se / total;
    nwShare = nw / total;
  };

  let themeDark = isDarkTheme();
  const applyTheme = (dark: boolean): void => {
    themeDark = dark;
    hemi.intensity = dark ? 0.28 : 0.55;
    key.intensity = dark ? 1.05 : 1.35;
    rim.intensity = dark ? 1.1 : 0.85;
    fill.intensity = dark ? 0.2 : 0.35;
    (ground.material as THREE.MeshStandardMaterial).color.set(dark ? '#2a2620' : '#d8cdb8');
    (chinaBase.material as THREE.MeshStandardMaterial).color.set(dark ? '#6a5e48' : '#cbb892');
    (scene.fog as THREE.FogExp2).color.set(dark ? '#121820' : '#e9e2d4');
    glassMat.emissiveIntensity = dark ? 0.7 : 0.45;
  };
  applyTheme(themeDark);

  const tmpV = new THREE.Vector3();
  const tmpCmp = new THREE.Vector3();
  const poseT = new THREE.Vector3();

  return {
    scene,
    exposure: 0.98,
    style: { bgTop: '#e4ebe8', bgBottom: '#f3eee2' },
    theme: { dark: { bgTop: '#10161c', bgBottom: '#1a222a', exposure: 0.82, envIntensity: 0.22 } },
    cam: { ...DEFAULT_CAM, dist: [10, 52], el: [8, 78] },
    poseKey: (state) => `${state.view}|${censusOf(state)}`,
    pose: (_state, view) => {
      const p = POSES[view] ?? POSES.overview;
      return {
        target: poseT.set(p.target[0], p.target[1], p.target[2]),
        az: p.az,
        el: p.el,
        dist: p.dist,
      };
    },
    update(state, _dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) applyTheme(dark);

      const year = censusOf(state);
      rebuildColumns(year);

      const offset = num(state.lineOffset, 0);
      const angle = num(state.lineAngle, 0);
      placeHuLine(offset, angle);
      glassMat.opacity = 0.26 + 0.08 * Math.sin(elapsed * 1.4);
      edgeMat.opacity = 0.4 + 0.2 * Math.sin(elapsed * 1.8);
      glassMat.emissiveIntensity = (dark ? 0.55 : 0.35) + 0.2 * (0.5 + 0.5 * Math.sin(elapsed * 2.2));

      const show = bool(state.showDots, false);
      dots.visible = show;
      if (show) rebuildDots(year);

      recomputeShares(year, offset, angle);

      const pair = parseComparePair(str(state.comparePair, ''));
      if (pair) {
        const pa = PROVINCES.find((p) => p.id === pair.a);
        const pb = PROVINCES.find((p) => p.id === pair.b);
        if (pa && pb) {
          compareGroup.visible = true;
          const da = popDensity(pa.lon, pa.lat, year);
          const db = popDensity(pb.lon, pb.lat, year);
          const ha = heightFromDensity(da) * 1.35 + 0.4;
          const hb = heightFromDensity(db) * 1.35 + 0.4;
          const [xa, za] = lonLatToSand(pa.lon, pa.lat);
          const [xb, zb] = lonLatToSand(pb.lon, pb.lat);
          compareA.position.set(xa, baseTopY + ha / 2, za);
          compareA.scale.set(1, ha, 1);
          compareB.position.set(xb, baseTopY + hb / 2, zb);
          compareB.scale.set(1, hb, 1);
        } else {
          compareGroup.visible = false;
        }
      } else {
        compareGroup.visible = false;
      }

      endpointA.position.y = baseTopY + 0.28 + Math.sin(elapsed * 2.4) * 0.04;
      endpointB.position.y = baseTopY + 0.28 + Math.sin(elapsed * 2.4 + 1.2) * 0.04;
    },
    labels(helper: World3DLabelHelper, state: HulineState, alpha: number) {
      const year = censusOf(state);
      const offset = num(state.lineOffset, 0);
      const angle = num(state.lineAngle, 0);
      recomputeShares(year, offset, angle);

      const aScr = helper.scr(endpointA.position);
      if (aScr) {
        helper.tag('hu-a', HU_LINE.a.name, aScr.x, aScr.y - 14, {
          key: '#c0392b',
          op: alpha,
          size: 0.95,
        });
      }
      const bScr = helper.scr(endpointB.position);
      if (bScr) {
        helper.tag('hu-b', HU_LINE.b.name, bScr.x, bScr.y - 14, {
          key: '#c0392b',
          op: alpha,
          size: 0.95,
        });
      }

      const [sx, sz] = lonLatToSand(118, 30);
      const seScr = helper.scr(tmpV.set(sx, baseTopY + 2.2, sz));
      if (seScr) {
        helper.tag('se-dense', `东南稠密 · ${(seShare * 100).toFixed(0)}%`, seScr.x, seScr.y, {
          key: '#c0392b',
          op: alpha * 0.95,
          size: 0.88,
        });
      }
      const [nx, nz] = lonLatToSand(92, 38);
      const nwScr = helper.scr(tmpV.set(nx, baseTopY + 0.9, nz));
      if (nwScr) {
        helper.tag('nw-sparse', `西北稀疏 · ${(nwShare * 100).toFixed(0)}%`, nwScr.x, nwScr.y, {
          key: '#4a6a88',
          op: alpha * 0.95,
          size: 0.88,
        });
      }

      helper.hand(
        'hu-title',
        `胡焕庸线 · ${year} 年人口密度柱 · 东南约 ${(seShare * 100).toFixed(0)}% / 西北约 ${(nwShare * 100).toFixed(0)}%`,
        helper.VW * 0.5,
        helper.VH * 0.06,
        { color: '#2b67a3', size: 0.86, op: alpha * 0.95 },
      );

      const pair = parseComparePair(str(state.comparePair, ''));
      if (pair && compareGroup.visible) {
        const pa = PROVINCES.find((p) => p.id === pair.a);
        const pb = PROVINCES.find((p) => p.id === pair.b);
        if (pa && pb) {
          const da = popDensity(pa.lon, pa.lat, year);
          const db = popDensity(pb.lon, pb.lat, year);
          const sa = helper.scr(
            tmpCmp.copy(compareA.position).setY(compareA.position.y + compareA.scale.y * 0.55),
          );
          const sb = helper.scr(
            tmpV.copy(compareB.position).setY(compareB.position.y + compareB.scale.y * 0.55),
          );
          if (sa) {
            helper.tag('cmp-a', `${pa.name} · ${Math.round(da)}人/km²`, sa.x, sa.y - 10, {
              key: '#d94a2a',
              op: alpha,
              size: 0.82,
            });
          }
          if (sb) {
            helper.tag('cmp-b', `${pb.name} · ${Math.round(db)}人/km²`, sb.x, sb.y - 10, {
              key: '#4a7ab0',
              op: alpha,
              size: 0.82,
            });
          }
        }
      }

      const midScr = helper.scr(glass.position);
      if (midScr) {
        helper.note(
          'hu-note',
          midScr.x - 52,
          midScr.y - 36,
          midScr.x + 52,
          midScr.y + 8,
          '黑河—腾冲 · 胡焕庸线',
          { op: alpha * 0.9 },
        );
      }
    },
    pick(_raycaster, _state, engine: LabEngine3DBridge<HulineState>) {
      engine.pickAt3d?.(0, 0, 'huline');
    },
    hover() {
      return false;
    },
    dispose() {
      columns.dispose();
      dots.dispose();
      disposeObject(scene);
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<HulineState>((host) => buildWorld(host));
