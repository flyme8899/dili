/**
 * `/landuse` 梯田与耕林草土地利用立体场景（Pattern B · 三场景）。
 *
 * 状态：zoneMode / landType / terraceStep / show400mm
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { createTreeGeometries } from '@/components/three/props';
import {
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
  inChina,
  isDarkTheme,
  latToZ,
  lonToX,
  numOf,
  strOf,
} from './_helpersB';

export interface LanduseState extends BaseLab3DState {
  zoneMode?: string;
  landType?: string;
  terraceStep?: number;
  show400mm?: boolean;
}

type ZoneMode = 'china' | 'terrace' | 'northwest';

function zoneOf(state: LanduseState): ZoneMode {
  const z = strOf(state, 'zoneMode', state.view || 'china');
  if (z === 'terrace' || z === 'northwest' || z === 'china') return z;
  if (state.view === 'terrace' || state.view === 'northwest') return state.view as ZoneMode;
  return 'china';
}

const _landColorWork = new THREE.Color();

function landColor(lon: number, lat: number, filter: string, out = _landColorWork): THREE.Color {
  const rain = annualRainMm(lon, lat);
  const elev = chinaElevM(lon, lat);
  let kind = 'desert';
  if (elev > 3500) kind = 'grass';
  else if (rain >= 800 && lat < 34) kind = 'forest';
  else if (rain >= 400) kind = filter === 'forest' ? 'forest' : 'crop';
  else if (rain >= 200) kind = 'grass';
  if (filter && filter !== 'all' && filter !== kind) {
    return out.set('#b0a898');
  }
  const colors: Record<string, string> = {
    crop: '#d2c45a',
    forest: '#3f7a3a',
    grass: '#7a9a4a',
    desert: '#d2b48c',
  };
  return out.set(colors[kind] ?? '#c8b890');
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<LanduseState> {
  const scene = new THREE.Scene();
  const sun = addSandboxLights(scene);
  const hemi = scene.getObjectByName('hemi') as THREE.HemisphereLight;

  const chinaRoot = new THREE.Group();
  const terraceRoot = new THREE.Group();
  const nwRoot = new THREE.Group();
  scene.add(chinaRoot, terraceRoot, nwRoot);

  chinaRoot.add(createBasePlate(-0.18));
  chinaRoot.add(createOceanPlane(-0.03));
  const terrain = createChinaTerrain({ seg: 78, tint: '#c9d4a8' });
  chinaRoot.add(terrain.mesh);

  // 土地利用色块柱（示意网格）
  const patches = new THREE.Group();
  chinaRoot.add(patches);
  const patchMeshes: Array<{ mesh: THREE.Mesh; lon: number; lat: number }> = [];
  for (let lat = 20; lat <= 48; lat += 2.2) {
    for (let lon = 78; lon <= 128; lon += 2.4) {
      if (!inChina(lon, lat)) continue;
      if (Math.random() > 0.55) continue;
      const h = 0.08 + Math.random() * 0.12;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, h, 0.38),
        new THREE.MeshStandardMaterial({ color: landColor(lon, lat, 'all'), roughness: 0.85 }),
      );
      mesh.position.set(lonToX(lon), elevToY(Math.max(0, chinaElevM(lon, lat))) + h / 2 + 0.02, latToZ(lat));
      patches.add(mesh);
      patchMeshes.push({ mesh, lon, lat });
    }
  }

  // 400mm 线
  const isoPts: THREE.Vector3[] = [];
  for (let lat = 22; lat <= 48; lat += 0.7) {
    let bestLon = 105;
    let best = 1e9;
    for (let lon = 90; lon <= 120; lon += 0.7) {
      const d = Math.abs(annualRainMm(lon, lat) - 400);
      if (d < best) {
        best = d;
        bestLon = lon;
      }
    }
    isoPts.push(new THREE.Vector3(lonToX(bestLon), elevToY(Math.max(0, chinaElevM(bestLon, lat))) + 0.1, latToZ(lat)));
  }
  const iso400 = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(isoPts),
    new THREE.LineBasicMaterial({ color: '#c07828', transparent: true, opacity: 0.9 }),
  );
  chinaRoot.add(iso400);

  // ── 梯田演示 ──
  terraceRoot.add(createBasePlate(-0.5));
  const hillGeo = new THREE.ConeGeometry(3.2, 2.4, 32, 1, true);
  const hillMat = new THREE.MeshStandardMaterial({ color: '#8a6a45', roughness: 0.95, side: THREE.DoubleSide });
  const hill = new THREE.Mesh(hillGeo, hillMat);
  hill.position.set(0, 0.2, 0);
  terraceRoot.add(hill);

  const terraceSteps: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i += 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.6 - i * 0.4, 0.16, 8, 40),
      new THREE.MeshStandardMaterial({ color: '#6f8f3a', roughness: 0.8 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.4 + i * 0.38;
    ring.visible = false;
    terraceRoot.add(ring);
    terraceSteps.push(ring);
  }
  const berms: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i += 1) {
    const berm = new THREE.Mesh(
      new THREE.TorusGeometry(2.55 - i * 0.4, 0.05, 6, 36),
      new THREE.MeshStandardMaterial({ color: '#9a8a70', roughness: 0.9 }),
    );
    berm.rotation.x = Math.PI / 2;
    berm.position.y = -0.28 + i * 0.38;
    berm.visible = false;
    terraceRoot.add(berm);
    berms.push(berm);
  }
  const waterRings: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i += 1) {
    const w = new THREE.Mesh(
      new THREE.TorusGeometry(2.45 - i * 0.4, 0.1, 6, 36),
      new THREE.MeshStandardMaterial({
        color: '#5aa0c8',
        transparent: true,
        opacity: 0.55,
        roughness: 0.2,
      }),
    );
    w.rotation.x = Math.PI / 2;
    w.position.y = -0.32 + i * 0.38;
    w.visible = false;
    terraceRoot.add(w);
    waterRings.push(w);
  }

  // 水土流失粒子
  const ERODE_N = 60;
  const erodePos = new Float32Array(ERODE_N * 3);
  const erodeGeo = new THREE.BufferGeometry();
  erodeGeo.setAttribute('position', new THREE.BufferAttribute(erodePos, 3));
  const erodeMat = new THREE.PointsMaterial({ color: '#8a5a30', size: 0.06, transparent: true, opacity: 0.7 });
  const erode = new THREE.Points(erodeGeo, erodeMat);
  terraceRoot.add(erode);

  // ── 西北垂直带 ──
  nwRoot.add(createBasePlate(-0.3));
  const bands: Array<{ name: string; color: string; y0: number; h: number }> = [
    { name: '雪山冰雪', color: '#eef2f6', y0: 2.4, h: 0.55 },
    { name: '宜林', color: '#3f6a3a', y0: 1.85, h: 0.5 },
    { name: '宜草', color: '#8a9a4a', y0: 1.35, h: 0.45 },
    { name: '宜耕', color: '#d2c45a', y0: 0.9, h: 0.4 },
    { name: '宜湿', color: '#5a8a9a', y0: 0.5, h: 0.35 },
    { name: '沙地', color: '#d2b48c', y0: 0.1, h: 0.35 },
  ];
  const bandMeshes: THREE.Mesh[] = [];
  for (const band of bands) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2 - band.y0 * 0.25, 2.5 - band.y0 * 0.2, band.h, 24),
      new THREE.MeshStandardMaterial({ color: band.color, roughness: 0.85 }),
    );
    mesh.position.y = band.y0;
    nwRoot.add(mesh);
    bandMeshes.push(mesh);
  }
  const trees = createTreeGeometries();
  const treeMesh = new THREE.InstancedMesh(
    trees.pine,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
    24,
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 1.5, 2.05, Math.sin(a) * 1.5);
    dummy.scale.setScalar(0.35 + (i % 5) * 0.04);
    dummy.updateMatrix();
    treeMesh.setMatrixAt(i, dummy.matrix);
  }
  nwRoot.add(treeMesh);

  let themeDark = isDarkTheme();
  applySandboxTheme(scene, themeDark, { sun, hemi });
  terrain.material.uniforms.uDark.value = themeDark ? 1 : 0;

  const setMode = (mode: ZoneMode): void => {
    chinaRoot.visible = mode === 'china';
    terraceRoot.visible = mode === 'terrace';
    nwRoot.visible = mode === 'northwest';
  };
  setMode('china');

  const scrV = new THREE.Vector3();

  return {
    scene,
    exposure: 0.95,
    style: { bgTop: '#dfe8e0', bgBottom: '#f3eee2' },
    theme: { dark: { bgTop: '#121a14', bgBottom: '#1a221c', exposure: 0.8 } },
    cam: { ...SANDBOX_CAM, dist: [6, 48] },
    cutOnPose: true,
    poseKey: (state) => `${zoneOf(state)}|${state.view}|${Math.round(numOf(state, 'terraceStep', 0))}`,
    pose: (state, view) => {
      const mode = zoneOf(state);
      if (mode === 'terrace' || view === 'terrace') return defaultChinaPose('terrace', 0.6);
      if (mode === 'northwest' || view === 'northwest') return defaultChinaPose('northwest', 1.2);
      return defaultChinaPose(view || 'china', 0.7);
    },
    update(state, _dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        applySandboxTheme(scene, dark, { sun, hemi });
        terrain.material.uniforms.uDark.value = dark ? 1 : 0;
      }
      const mode = zoneOf(state);
      setMode(mode);

      const landType = strOf(state, 'landType', 'all');
      for (const p of patchMeshes) {
        (p.mesh.material as THREE.MeshStandardMaterial).color.copy(landColor(p.lon, p.lat, landType));
      }
      iso400.visible = boolOf(state, 'show400mm', true);

      const step = Math.max(0, Math.min(4, Math.round(numOf(state, 'terraceStep', 0))));
      // 0 陡坡 → 1 切平 → 2 砌埂 → 3 引水 → 4 水土保持完成
      for (let i = 0; i < 5; i += 1) {
        terraceSteps[i].visible = step >= 1 && i <= Math.max(0, step);
        berms[i].visible = step >= 2 && i <= step;
        waterRings[i].visible = step >= 3 && i <= step;
        if (waterRings[i].visible) {
          (waterRings[i].material as THREE.MeshStandardMaterial).opacity = 0.4 + 0.15 * Math.sin(elapsed * 2 + i);
        }
      }
      hillMat.color.set(step >= 4 ? '#6f8f3a' : '#8a6a45');
      const eroding = step < 4;
      erode.visible = eroding && mode === 'terrace';
      if (erode.visible) {
        for (let i = 0; i < ERODE_N; i += 1) {
          const a = (i / ERODE_N) * Math.PI * 2;
          const r = 0.5 + (i % 7) * 0.25;
          erodePos[i * 3] = Math.cos(a + elapsed) * r;
          erodePos[i * 3 + 1] = 1.6 - ((elapsed * (1.2 - step * 0.2) + i * 0.05) % 2.2);
          erodePos[i * 3 + 2] = Math.sin(a + elapsed) * r;
        }
        erodeGeo.attributes.position.needsUpdate = true;
        erodeMat.opacity = 0.75 - step * 0.15;
      }

      // 西北带轻微呼吸
      if (mode === 'northwest') {
        bandMeshes.forEach((m, i) => {
          m.position.y = bands[i].y0 + Math.sin(elapsed * 1.5 + i) * 0.02;
        });
      }
    },
    labels(helper: World3DLabelHelper, state: LanduseState, alpha: number) {
      const mode = zoneOf(state);
      if (mode === 'terrace') {
        const step = Math.round(numOf(state, 'terraceStep', 0));
        const texts = ['陡坡易流失', '① 切平梯面', '② 砌石埂', '③ 引水蓄墒', '④ 水土保持'];
        helper.hand('ter-title', `水平梯田修筑 · ${texts[Math.min(4, step)]}`, helper.VW * 0.5, helper.VH * 0.07, {
          color: '#4a7a30',
          size: 0.9,
          op: alpha,
        });
        return;
      }
      if (mode === 'northwest') {
        helper.hand('nw-title', '西北干旱区 · 雪山到盆地的宜林/草/耕/湿/沙', helper.VW * 0.5, helper.VH * 0.07, {
          color: '#8a6a30',
          size: 0.88,
          op: alpha,
        });
        bands.forEach((band, i) => {
          const scr = helper.scr(scrV.set(2.4, band.y0, 0));
          if (scr) helper.tag(`b-${i}`, band.name, scr.x, scr.y, { op: alpha * 0.9, size: 0.78 });
        });
        return;
      }
      helper.hand('lu-title', '中国耕 / 林 / 草 / 荒漠分布', helper.VW * 0.5, helper.VH * 0.06, {
        color: '#2b67a3',
        size: 0.88,
        op: alpha,
      });
      if (boolOf(state, 'show400mm', true)) {
        const mid = helper.scr(isoPts[Math.floor(isoPts.length / 2)]);
        if (mid) helper.tag('iso400', '400mm 年等降水量线', mid.x, mid.y, { key: '#c07828', op: alpha, size: 0.8 });
      }
      const lt = strOf(state, 'landType', '');
      if (lt) {
        helper.hand('lt', `当前类型：${lt}`, helper.VW * 0.5, helper.VH * 0.93, {
          color: '#8a5a2b',
          size: 0.8,
          op: alpha,
        });
      }
    },
    pick(raycaster, state, engine: LabEngine3DBridge<LanduseState>) {
      const mode = zoneOf(state);
      if (mode === 'terrace') {
        const step = Math.min(4, Math.round(numOf(state, 'terraceStep', 0)) + 1);
        engine.patchState?.({ terraceStep: step });
        return;
      }
      if (mode === 'northwest') {
        const hits = raycaster.intersectObjects(bandMeshes, false);
        if (hits[0]) {
          const idx = bandMeshes.indexOf(hits[0].object as THREE.Mesh);
          if (idx >= 0) engine.patchState?.({ landType: bands[idx].name });
        }
        return;
      }
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      engine.pickAt3d?.(hit.point.x, hit.point.z, 'landuse');
    },
    hover(raycaster, state) {
      const mode = zoneOf(state);
      if (mode === 'terrace') return true;
      if (mode === 'northwest') return raycaster.intersectObjects(bandMeshes, false).length > 0;
      return raycaster.intersectObject(terrain.mesh, false).length > 0;
    },
    dispose() {
      terrain.dispose();
      iso400.geometry.dispose();
      (iso400.material as THREE.Material).dispose();
      patchMeshes.forEach(({ mesh }) => {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      });
      hillGeo.dispose();
      hillMat.dispose();
      [...terraceSteps, ...berms, ...waterRings].forEach((m) => {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      erodeGeo.dispose();
      erodeMat.dispose();
      bandMeshes.forEach((m) => {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      trees.broadleaf.dispose();
      trees.pine.dispose();
      (treeMesh.material as THREE.Material).dispose();
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<LanduseState>((host) => buildWorld(host));
