/**
 * `/monsoon` 立体亚洲东部冬夏季风流线与雨带逐月推移（Pattern B）。
 *
 * 状态：season / month / play / showIsohyets / rainYear
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  CHINA_LABELS,
  SANDBOX_CAM,
  addSandboxLights,
  annualRainMm,
  applySandboxTheme,
  boolOf,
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
  xToLon,
  zToLat,
} from './_helpersB';

export interface MonsoonState extends BaseLab3DState {
  season?: string;
  month?: number;
  play?: boolean;
  showIsohyets?: boolean;
  rainYear?: number;
}

/** 雨带中心纬度随月份推移（华南→江淮→华北→南撤） */
function rainBeltLat(month: number): number {
  const m = ((Math.round(month) - 1) % 12) + 1;
  const table = [22, 23, 25, 27, 29, 31, 34, 36, 33, 28, 24, 22];
  return table[m - 1];
}

function seasonOf(state: MonsoonState): 'winter' | 'summer' {
  const s = strOf(state, 'season', '');
  if (s === 'winter' || s === 'summer') return s;
  const month = numOf(state, 'month', 7);
  return month <= 3 || month >= 11 ? 'winter' : 'summer';
}

interface Ribbon {
  line: THREE.Line;
  positions: Float32Array;
  seed: number;
  kind: 'winter' | 'summer';
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<MonsoonState> {
  const scene = new THREE.Scene();
  const sun = addSandboxLights(scene, { sun: 1.05 });
  const hemi = scene.getObjectByName('hemi') as THREE.HemisphereLight;
  scene.add(createBasePlate(-0.2));
  scene.add(createOceanPlane(-0.05));

  const terrain = createChinaTerrain({ seg: 80, tint: '#c5d6b8' });
  scene.add(terrain.mesh);

  // 青藏高原屏障高亮环
  const barrier = new THREE.Mesh(
    new THREE.TorusGeometry(2.8, 0.06, 8, 48),
    new THREE.MeshStandardMaterial({
      color: '#a08060',
      emissive: '#8a6a40',
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.7,
    }),
  );
  barrier.rotation.x = Math.PI / 2;
  barrier.position.set(lonToX(90), elevToY(4200) + 0.15, latToZ(33));
  barrier.scale.set(1.4, 1.0, 0.9);
  scene.add(barrier);

  // 流线丝带
  const ribbons: Ribbon[] = [];
  const ribbonGroup = new THREE.Group();
  scene.add(ribbonGroup);
  const N = 140;
  const SEGS = 28;
  for (let i = 0; i < N; i += 1) {
    const positions = new Float32Array(SEGS * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const winter = i % 2 === 0;
    const mat = new THREE.LineBasicMaterial({
      color: winter ? '#4a7db8' : '#3aa88a',
      transparent: true,
      opacity: 0.55,
    });
    const line = new THREE.Line(geo, mat);
    ribbonGroup.add(line);
    ribbons.push({ line, positions, seed: i * 17.13, kind: winter ? 'winter' : 'summer' });
  }

  // 雨带云幕
  const beltGeo = new THREE.PlaneGeometry(16, 2.4, 24, 4);
  const beltMat = new THREE.MeshStandardMaterial({
    color: '#8aabb8',
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 1,
  });
  const rainBelt = new THREE.Mesh(beltGeo, beltMat);
  rainBelt.rotation.x = -0.15;
  scene.add(rainBelt);

  // 云粒子
  const CLOUD_N = 220;
  const cloudPos = new Float32Array(CLOUD_N * 3);
  const cloudGeo = new THREE.BufferGeometry();
  cloudGeo.setAttribute('position', new THREE.BufferAttribute(cloudPos, 3));
  const cloudMat = new THREE.PointsMaterial({
    color: '#e8eef2',
    size: 0.18,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const clouds = new THREE.Points(cloudGeo, cloudMat);
  scene.add(clouds);

  // 等降水线 800 / 400
  const makeIso = (mm: number, color: string): THREE.Line => {
    const pts: THREE.Vector3[] = [];
    for (let lat = 20; lat <= 48; lat += 0.6) {
      // 找该纬度上接近 mm 的经度（示意：东湿西干）
      let bestLon = 110;
      let best = 1e9;
      for (let lon = 85; lon <= 122; lon += 0.8) {
        const d = Math.abs(annualRainMm(lon, lat) - mm);
        if (d < best) {
          best = d;
          bestLon = lon;
        }
      }
      const y = elevToY(Math.max(0, chinaElevM(bestLon, lat))) + 0.08;
      pts.push(new THREE.Vector3(lonToX(bestLon), y, latToZ(lat)));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 });
    return new THREE.Line(geo, mat);
  };
  const iso800 = makeIso(800, '#2b67a3');
  const iso400 = makeIso(400, '#c07828');
  scene.add(iso800, iso400);

  let themeDark = isDarkTheme();
  applySandboxTheme(scene, themeDark, { sun, hemi });
  terrain.material.uniforms.uDark.value = themeDark ? 1 : 0;

  let animMonth = 7;

  const advect = (
    lon: number,
    lat: number,
    season: 'winter' | 'summer',
    t: number,
  ): { lon: number; lat: number } => {
    if (season === 'winter') {
      // 西北/东北季风：自北向南、自西略偏东
      return { lon: lon + 0.35 + 0.15 * Math.sin(t + lat), lat: lat - 0.55 };
    }
    // 夏季：东南/西南暖湿气流
    const fromSW = lon < 105;
    return {
      lon: lon + (fromSW ? 0.45 : -0.15),
      lat: lat + (fromSW ? 0.4 : 0.5),
    };
  };

  const updateRibbons = (season: 'winter' | 'summer', elapsed: number): void => {
    for (let i = 0; i < ribbons.length; i += 1) {
      const r = ribbons[i];
      const show = r.kind === season;
      r.line.visible = show;
      if (!show) continue;
      (r.line.material as THREE.LineBasicMaterial).opacity = 0.35 + 0.25 * Math.sin(elapsed * 2 + r.seed);
      let lon = 75 + ((r.seed * 13) % 55);
      let lat = season === 'winter' ? 48 - ((r.seed * 7) % 20) : 16 + ((r.seed * 9) % 18);
      if (season === 'summer' && i % 3 === 0) {
        lon = 95 + ((r.seed * 5) % 30);
        lat = 12 + ((r.seed * 3) % 10);
      }
      const phase = elapsed * (season === 'winter' ? 0.9 : 1.2) + r.seed;
      lon += Math.sin(phase) * 2;
      for (let s = 0; s < SEGS; s += 1) {
        const y = elevToY(Math.max(0, chinaElevM(lon, lat))) + 0.35 + s * 0.02;
        r.positions[s * 3] = lonToX(lon);
        r.positions[s * 3 + 1] = y;
        r.positions[s * 3 + 2] = latToZ(lat);
        const next = advect(lon, lat, season, phase + s * 0.2);
        lon = next.lon;
        lat = next.lat;
      }
      const attr = r.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      attr.needsUpdate = true;
    }
  };

  const scrV = new THREE.Vector3();

  return {
    scene,
    exposure: 0.92,
    style: { bgTop: '#d8e8f0', bgBottom: '#f2ebe0' },
    theme: { dark: { bgTop: '#0e141c', bgBottom: '#182028', exposure: 0.8 } },
    cam: SANDBOX_CAM,
    poseKey: (state) => `${state.view}|${seasonOf(state)}|${numOf(state, 'month', 7)}`,
    pose: (state, view) => {
      const v = view || strOf(state, 'view', '');
      if (v === 'overview') return defaultChinaPose('overview', 0.9);
      if (v === 'eastAsia') return defaultChinaPose('eastAsia', 0.9);
      const key = v || (seasonOf(state) === 'winter' ? 'winter' : 'rainbelt');
      return defaultChinaPose(key, 0.9);
    },
    update(state, dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        applySandboxTheme(scene, dark, { sun, hemi });
        terrain.material.uniforms.uDark.value = dark ? 1 : 0;
        cloudMat.color.set(dark ? '#9aa8b4' : '#e8eef2');
      }

      const month = numOf(state, 'month', 7);
      animMonth = month;
      void dt;
      const season = seasonOf({ ...state, month });
      updateRibbons(season, elapsed);

      const beltLat = rainBeltLat(month);
      rainBelt.position.set(lonToX(112), 1.6 + 0.2 * Math.sin(elapsed), latToZ(beltLat));
      beltMat.opacity = season === 'summer' ? 0.4 + 0.12 * Math.sin(elapsed * 2) : 0.12;
      rainBelt.visible = season === 'summer' || (month >= 4 && month <= 10);

      for (let i = 0; i < CLOUD_N; i += 1) {
        const u = (i / CLOUD_N + elapsed * 0.02) % 1;
        const lon = 100 + u * 30 + Math.sin(i + elapsed) * 2;
        const lat = beltLat + Math.sin(i * 1.7 + elapsed) * 2.5;
        cloudPos[i * 3] = lonToX(lon);
        cloudPos[i * 3 + 1] = 1.8 + (i % 5) * 0.08;
        cloudPos[i * 3 + 2] = latToZ(lat);
      }
      cloudGeo.attributes.position.needsUpdate = true;
      clouds.visible = rainBelt.visible;

      const showIso = boolOf(state, 'showIsohyets', true);
      iso800.visible = showIso;
      iso400.visible = showIso;
      barrier.rotation.z = elapsed * 0.05;
    },
    labels(helper: World3DLabelHelper, state: MonsoonState, alpha: number) {
      const season = seasonOf(state);
      const month = numOf(state, 'month', season === 'winter' ? 1 : 7);
      helper.hand(
        'mono-title',
        season === 'winter'
          ? '冬季风 · 寒冷干燥（西北 / 东北风）'
          : `夏季风 · 暖湿气流 · ${Math.round(month)} 月雨带 ≈ ${rainBeltLat(month).toFixed(0)}°N`,
        helper.VW * 0.5,
        helper.VH * 0.06,
        { color: season === 'winter' ? '#4a7db8' : '#2b8f6e', size: 0.88, op: alpha },
      );
      if (boolOf(state, 'showIsohyets', true)) {
        const a = helper.scr(scrV.set(lonToX(112), 0.6, latToZ(34)));
        const b = helper.scr(scrV.set(lonToX(108), 0.5, latToZ(40)));
        if (a) helper.tag('iso800', '800mm', a.x, a.y, { key: '#2b67a3', op: alpha, size: 0.8 });
        if (b) helper.tag('iso400', '400mm', b.x, b.y, { key: '#c07828', op: alpha, size: 0.8 });
      }
      const plateau = helper.scr(scrV.set(lonToX(90), elevToY(4200) + 0.4, latToZ(33)));
      if (plateau) helper.tag('tp', '青藏高原屏障', plateau.x, plateau.y, { op: alpha * 0.9, size: 0.82 });
      for (const city of ['gz', 'wh', 'bj'] as const) {
        const c = CHINA_LABELS.find((x) => x.id === city);
        if (!c) continue;
        const scr = helper.scr(scrV.set(lonToX(c.lon), elevToY(chinaElevM(c.lon, c.lat)) + 0.2, latToZ(c.lat)));
        if (scr) helper.tag(`m-${c.id}`, c.name, scr.x, scr.y, { op: alpha * 0.85, size: 0.78 });
      }
      const year = numOf(state, 'rainYear', 0);
      if (year >= 1956) {
        helper.hand('yr', `年际旱涝示意 · ${year}`, helper.VW * 0.5, helper.VH * 0.93, {
          color: '#8a5a2b',
          size: 0.8,
          op: alpha * 0.85,
        });
      }
    },
    pick(raycaster, _state, engine: LabEngine3DBridge<MonsoonState>) {
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const lon = xToLon(hit.point.x);
      const lat = zToLat(hit.point.z);
      engine.pickAt3d?.(lon, lat, 'monsoon');
    },
    hover(raycaster) {
      return raycaster.intersectObject(terrain.mesh, false).length > 0;
    },
    dispose() {
      terrain.dispose();
      for (const r of ribbons) {
        r.line.geometry.dispose();
        (r.line.material as THREE.Material).dispose();
      }
      beltGeo.dispose();
      beltMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      iso800.geometry.dispose();
      (iso800.material as THREE.Material).dispose();
      iso400.geometry.dispose();
      (iso400.material as THREE.Material).dispose();
      barrier.geometry.dispose();
      (barrier.material as THREE.Material).dispose();
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<MonsoonState>((host) => buildWorld(host));
