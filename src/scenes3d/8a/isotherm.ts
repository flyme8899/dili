/**
 * `/isotherm` 气温当高度 + 1 月 0°C 透明玻璃板立体气温地形图（Pattern B · createWorldSceneModule）。
 *
 * 规格：1/7 月气温映射为网格高度；0°C 冰蓝玻璃板切秦岭—淮河；探针哈尔滨→海口读温。
 * 状态：month / probeLat / probeLon / showZeroPlane / tempZone / sliceMode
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
  QINLING_HUAIHE,
  SANDBOX_CAM,
  addSandboxLights,
  applySandboxTheme,
  boolOf,
  createBasePlate,
  createOceanPlane,
  createTempHeightTerrain,
  defaultChinaPose,
  inChina,
  isDarkTheme,
  latToZ,
  lonLatToWorld,
  lonToX,
  LON0,
  LON1,
  LAT0,
  LAT1,
  WORLD_D,
  WORLD_W,
  numOf,
  strOf,
  tempAt,
} from './_helpersB';

export interface IsothermState extends BaseLab3DState {
  month?: number;
  probeLat?: number;
  probeLon?: number;
  showZeroPlane?: boolean;
  tempZone?: string;
  sliceMode?: string;
}

function monthOf(state: IsothermState): number {
  const m = numOf(state, 'month', 1);
  return m === 7 ? 7 : 1;
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<IsothermState> {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xe8eef2, 0.012);
  const sun = addSandboxLights(scene);
  const hemi = scene.getObjectByName('hemi') as THREE.HemisphereLight;
  scene.add(createBasePlate(-0.55));
  const ocean = createOceanPlane(-0.42);
  ocean.visible = false;
  scene.add(ocean);

  const terrain = createTempHeightTerrain(1, 92);
  scene.add(terrain.mesh);

  // 0°C 玻璃板
  const zeroGeo = new THREE.PlaneGeometry(20, 14, 1, 1);
  const zeroMat = new THREE.MeshPhysicalMaterial({
    color: '#9fd4f0',
    transparent: true,
    opacity: 0.28,
    roughness: 0.05,
    metalness: 0.05,
    transmission: 0.65,
    thickness: 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const zeroPlane = new THREE.Mesh(zeroGeo, zeroMat);
  zeroPlane.rotation.x = -Math.PI / 2;
  zeroPlane.position.y = terrain.tempToY(0);
  zeroPlane.name = 'zeroPlane';
  scene.add(zeroPlane);

  // 秦岭—淮河发光线（贴在 0°C 板附近）
  const qhPts = QINLING_HUAIHE.map(([lon, lat]) => lonLatToWorld(lon, lat, 0));
  for (const p of qhPts) p.y = terrain.tempToY(0) + 0.02;
  const qhCurve = new THREE.CatmullRomCurve3(qhPts);
  const qhGeo = new THREE.TubeGeometry(qhCurve, 64, 0.2, 8, false);
  const qhMat = new THREE.MeshStandardMaterial({
    color: '#2b67a3',
    emissive: '#2b67a3',
    emissiveIntensity: 0.7,
    roughness: 0.4,
  });
  const qhLine = new THREE.Mesh(qhGeo, qhMat);
  scene.add(qhLine);
  const zeroTagCanvas = document.createElement('canvas');
  zeroTagCanvas.width = 512;
  zeroTagCanvas.height = 128;
  const zeroCtx = zeroTagCanvas.getContext('2d');
  if (zeroCtx) {
    zeroCtx.fillStyle = '#f4f8fc';
    zeroCtx.fillRect(0, 0, 512, 128);
    zeroCtx.fillStyle = '#1d4e89';
    zeroCtx.font = 'bold 42px sans-serif';
    zeroCtx.fillText('1月 0°C · 秦岭—淮河', 24, 78);
  }
  const zeroTag = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 0.8),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(zeroTagCanvas), toneMapped: false, side: THREE.DoubleSide }),
  );
  zeroTag.position.set(lonToX(104), terrain.tempToY(0) + 1.15, latToZ(33.2));
  scene.add(zeroTag);
  const profile = new THREE.Group();
  const nsCities: ReadonlyArray<readonly [string, number, number, number]> = [
    ['哈尔滨', 126.6, 45.8, -18],
    ['北京', 116.4, 39.9, -4],
    ['武汉', 114.3, 30.6, 3],
    ['广州', 113.3, 23.1, 14],
    ['海口', 110.3, 20.0, 18],
  ];
  nsCities.forEach(([name, lon, lat, temp]) => {
    const h = 0.45 + Math.abs(temp) * 0.045;
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, h, 0.22),
      new THREE.MeshStandardMaterial({ color: temp < 0 ? '#2f6eae' : '#d06048', roughness: 0.55 }),
    );
    const y0 = terrain.tempToY(0);
    bar.position.set(lonToX(lon), y0 + (temp >= 0 ? h / 2 : -h / 2), latToZ(lat));
    profile.add(bar);
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(255,250,240,0.94)';
      ctx.fillRect(0, 0, 256, 96);
      ctx.fillStyle = temp < 0 ? '#1d4e89' : '#8a3030';
      ctx.font = 'bold 36px sans-serif';
      ctx.fillText(`${name} ${temp}°C`, 16, 60);
    }
    const tag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 0.5),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, toneMapped: false, side: THREE.DoubleSide }),
    );
    tag.position.set(lonToX(lon) + 0.9, y0 + h * 0.5 + 0.35, latToZ(lat));
    profile.add(tag);
  });
  scene.add(profile);

  // 温度计探针
  const probeGroup = new THREE.Group();
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.2, 8),
    new THREE.MeshStandardMaterial({ color: '#f2f2f0', roughness: 0.4 }),
  );
  stem.position.y = 0.6;
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 16, 12),
    new THREE.MeshStandardMaterial({ color: '#c0392b', emissive: '#c0392b', emissiveIntensity: 0.35 }),
  );
  const mercury = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.9, 8),
    new THREE.MeshStandardMaterial({ color: '#e74c3c', emissive: '#e74c3c', emissiveIntensity: 0.4 }),
  );
  mercury.position.y = 0.55;
  probeGroup.add(stem, bulb, mercury);
  scene.add(probeGroup);

  // 南北剖面半透明墙（sliceMode）
  const sliceGeo = new THREE.PlaneGeometry(16, 6, 1, 1);
  const sliceMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.12,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const sliceWall = new THREE.Mesh(sliceGeo, sliceMat);
  sliceWall.visible = false;
  scene.add(sliceWall);

  let themeDark = isDarkTheme();
  applySandboxTheme(scene, themeDark, { sun, hemi });
  terrain.material.uniforms.uDark.value = themeDark ? 1 : 0;

  let lastMonth = 1;
  let probeLon = 126.6;
  let probeLat = 45.8;

  const placeProbe = (lon: number, lat: number): number => {
    probeLon = lon;
    probeLat = lat;
    const t = tempAt(lastMonth, lon, lat);
    const y = terrain.sampleY(lon, lat);
    probeGroup.position.set(lonToX(lon), y + 0.05, latToZ(lat));
    const fill = Math.max(0.15, Math.min(0.95, (t + 25) / 55));
    mercury.scale.y = fill;
    mercury.position.y = 0.15 + fill * 0.45;
    (bulb.material as THREE.MeshStandardMaterial).color.set(t < 0 ? '#3a7bd5' : '#e74c3c');
    return t;
  };

  placeProbe(probeLon, probeLat);

  const scrV = new THREE.Vector3();
  const scrOff = new THREE.Vector3();
  const qhNotePos = new THREE.Vector3();

  const hitTerrain = (raycaster: THREE.Raycaster): { lon: number; lat: number } | null => {
    const hit = raycaster.intersectObject(terrain.mesh, false)[0];
    if (!hit) return null;
    const lon = THREE.MathUtils.clamp(((hit.point.x / WORLD_W) + 0.5) * (LON1 - LON0) + LON0, LON0, LON1);
    const lat = THREE.MathUtils.clamp(((-hit.point.z / WORLD_D) + 0.5) * (LAT1 - LAT0) + LAT0, LAT0, LAT1);
    if (!inChina(lon, lat)) return null;
    return { lon, lat };
  };

  return {
    scene,
    exposure: 0.95,
    style: { bgTop: '#d5e4ef', bgBottom: '#f3eee4' },
    theme: { dark: { bgTop: '#121820', bgBottom: '#1a222c', exposure: 0.82 } },
    cam: SANDBOX_CAM,
    poseKey: (state) => `${state.view}|${monthOf(state)}|${strOf(state, 'sliceMode', '')}`,
    pose: (state, view) => {
      const v = view || strOf(state, 'view', '');
      if (v === 'overview') return defaultChinaPose('overview', 0.6);
      if (v === 'northSouth') return defaultChinaPose('northSouth', 0.3);
      const key = v || (monthOf(state) === 7 ? 'jul' : 'jan');
      return defaultChinaPose(key, monthOf(state) === 7 ? 1.4 : 0.3);
    },
    update(state, _dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        applySandboxTheme(scene, dark, { sun, hemi });
        terrain.material.uniforms.uDark.value = dark ? 1 : 0;
        (scene.fog as THREE.FogExp2).color.set(dark ? '#121820' : '#e8eef2');
      }

      const month = monthOf(state);
      if (month !== lastMonth) {
        lastMonth = month;
        terrain.setMonth(month);
        zeroPlane.position.y = terrain.tempToY(0);
        for (let i = 0; i < qhPts.length; i += 1) qhPts[i].y = terrain.tempToY(0) + 0.02;
        qhLine.geometry.dispose();
        qhLine.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(qhPts), 48, 0.035, 6, false);
      }

      zeroPlane.visible = boolOf(state, 'showZeroPlane', true);
      qhLine.visible = month === 1 && zeroPlane.visible;
      zeroMat.opacity = 0.22 + 0.06 * Math.sin(elapsed * 1.2);

      const lon = numOf(state, 'probeLon', probeLon);
      const lat = numOf(state, 'probeLat', probeLat);
      placeProbe(lon, lat);

      const view = strOf(state, 'view', '');
      const slice = strOf(state, 'sliceMode', '');
      if (slice === 'ns' || slice === 'northSouth' || view === 'northSouth') {
        sliceWall.visible = true;
        sliceWall.rotation.set(0, 0, 0);
        sliceWall.position.set(lonToX(110), 1.2, 0);
      } else if (slice === 'ew' || slice === 'qinghai') {
        sliceWall.visible = true;
        sliceWall.rotation.set(0, Math.PI / 2, 0);
        sliceWall.position.set(0, 1.2, latToZ(30));
      } else {
        sliceWall.visible = false;
      }

      // 温度带高亮：略抬探针区域呼吸
      probeGroup.position.y += Math.sin(elapsed * 3) * 0.01;
    },
    labels(helper: World3DLabelHelper, state: IsothermState, alpha: number) {
      const month = monthOf(state);
      const t = tempAt(month, probeLon, probeLat);
      const p = helper.scr(scrOff.copy(probeGroup.position).add(scrV.set(0, 1.1, 0)));
      if (p) {
        helper.tag('probe-temp', `${t.toFixed(1)}℃`, p.x, p.y, {
          key: t < 0 ? '#3a7bd5' : '#c0392b',
          op: alpha,
          size: 1.05,
        });
      }
      helper.hand(
        'iso-title',
        month === 1 ? '1 月气温地形 · 0℃ 玻璃板 ≈ 秦岭—淮河' : '7 月气温地形 · 南北温差小，青藏仍冷',
        helper.VW * 0.5,
        helper.VH * 0.06,
        { color: '#2b67a3', size: 0.88, op: alpha * 0.95 },
      );
      for (const city of CHINA_LABELS) {
        if (!inChina(city.lon, city.lat)) continue;
        const y = terrain.sampleY(city.lon, city.lat);
        const scr = helper.scr(scrV.set(lonToX(city.lon), y + 0.15, latToZ(city.lat)));
        if (!scr) continue;
        helper.tag(`c-${city.id}`, city.name, scr.x, scr.y, { op: alpha * 0.85, size: 0.78 });
      }
      if (month === 1 && boolOf(state, 'showZeroPlane', true)) {
        const mid = QINLING_HUAIHE[3];
        const scr = helper.scr(
          qhNotePos.set(lonToX(mid[0]), terrain.tempToY(0) + 0.08, latToZ(mid[1])),
        );
        if (scr) helper.note('qh-note', scr.x - 40, scr.y - 28, scr.x + 40, scr.y + 10, '秦岭—淮河 · 1月0℃', { op: alpha * 0.9 });
      }
      const zone = strOf(state, 'tempZone', '');
      if (zone) {
        helper.hand('zone', `温度带：${zone}`, helper.VW * 0.5, helper.VH * 0.92, {
          color: '#8a5a2b',
          size: 0.82,
          op: alpha,
        });
      }
    },
    pick(raycaster, state, engine: LabEngine3DBridge<IsothermState>) {
      const hit = hitTerrain(raycaster);
      if (!hit) return;
      engine.patchState?.({ probeLon: Math.round(hit.lon * 10) / 10, probeLat: Math.round(hit.lat * 10) / 10 });
      engine.pickAt3d?.(hit.lon, hit.lat, 'probe');
      void state;
    },
    hover(raycaster) {
      return hitTerrain(raycaster) != null;
    },
    dispose() {
      terrain.dispose();
      zeroGeo.dispose();
      zeroMat.dispose();
      qhGeo.dispose();
      qhMat.dispose();
      if (qhLine.geometry !== qhGeo) qhLine.geometry.dispose();
      sliceGeo.dispose();
      sliceMat.dispose();
      stem.geometry.dispose();
      (stem.material as THREE.Material).dispose();
      bulb.geometry.dispose();
      (bulb.material as THREE.Material).dispose();
      mercury.geometry.dispose();
      (mercury.material as THREE.Material).dispose();
      releaseWorldResources(scene);
    },
  };
}

const isothermScene = createWorldSceneModule<IsothermState>((host) => buildWorld(host));
export default isothermScene;
