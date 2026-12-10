/**
 * `/northeast` 东北三省山环水绕 + 积雪黑土纵切（Pattern B · Batch A）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  buildLonLatTube,
  boolOf,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  numOf,
  poseAt,
  strOf,
  tagLonLat,
} from './_helpersA';

export interface NortheastState extends BaseLab3DState {
  sliceDepth?: number;
  month?: number;
  showSnow?: boolean;
  showWetland?: boolean;
  industryLayer?: boolean;
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<NortheastState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#e8f0ff');
  const terrain = buildChinaTerrain({ tint: 'natural' });
  scene.add(terrain.root);

  const rims = new THREE.Group();
  scene.add(rims);

  const rockMat = new THREE.MeshStandardMaterial({ color: '#8a7560', roughness: 0.9 });
  const peakSnow = new THREE.MeshBasicMaterial({ color: '#f7f8fb' });
  const ranges: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    [[120.6, 52.4], [121.3, 50.2], [122.2, 47.6], [123.2, 45.2], [124.1, 43.2]],
    [[126.2, 49.5], [127.8, 48.8], [129.4, 48.2], [131.2, 47.5]],
    [[126.6, 43.5], [127.6, 42.6], [128.4, 41.8], [128.2, 41.1]],
  ];
  for (const path of ranges) {
    const samples = 10;
    for (let i = 0; i < samples; i += 1) {
      const t = i / (samples - 1);
      const f = t * (path.length - 1);
      const i0 = Math.min(path.length - 2, Math.floor(f));
      const u = f - i0;
      const lon = path[i0][0] * (1 - u) + path[i0 + 1][0] * u;
      const lat = path[i0][1] * (1 - u) + path[i0 + 1][1] * u;
      const { x, z } = lonLatToXZ(lon, lat);
      const h = 0.42 + (i % 3) * 0.16;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(0.18 + (i % 2) * 0.05, h, 6), rockMat);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.07, h * 0.32, 5), peakSnow);
      cap.position.y = h * 0.4;
      peak.add(cap);
      peak.position.set(x, terrain.sampleY(lon, lat) + h * 0.35, z);
      rims.add(peak);
    }
  }

  const rivers: ReadonlyArray<readonly [string, ReadonlyArray<readonly [number, number]>]> = [
    ['黑龙江', [[124, 51], [126, 49], [128, 48]]],
    ['松花江', [[126, 45], [126, 43], [125, 41]]],
    ['辽河', [[122, 42], [123, 41], [122.5, 40]]],
    ['乌苏里江', [[130, 48], [131, 46], [132, 45]]],
  ];
  const riverMeshes: THREE.Mesh[] = [];
  for (const [, path] of rivers) {
    const tube = buildLonLatTube(path, terrain.sampleY, { color: '#4a90c8', radius: 0.038, emissive: '#2868a0', emissiveIntensity: 0.35 }, 0.03);
    rims.add(tube);
    riverMeshes.push(tube);
  }

  // 积雪层
  const snowCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.01, 0.01, 0.01),
    new THREE.MeshStandardMaterial({ color: '#f0f6ff', transparent: true, opacity: 0.55, roughness: 0.4 }),
  );
  rims.add(snowCap);
  const snowPatches: THREE.Mesh[] = [];
  const snowGeo = new THREE.BoxGeometry(1.2, 0.08, 1.2);
  const snowMat = new THREE.MeshStandardMaterial({ color: '#eef6ff', transparent: true, opacity: 0.75, roughness: 0.35 });
  for (let lat = 41; lat <= 49; lat += 1.6) {
    for (let lon = 120; lon <= 130; lon += 1.8) {
      const s = new THREE.Mesh(snowGeo, snowMat);
      const { x, z } = lonLatToXZ(lon, lat);
      s.position.set(x, terrain.sampleY(lon, lat) + 0.12, z);
      rims.add(s);
      snowPatches.push(s);
    }
  }

  // 黑土剖面盒
  const cutGroup = new THREE.Group();
  cutGroup.position.set(6, 0, -4);
  scene.add(cutGroup);
  const cutBase = new THREE.Mesh(
    new THREE.BoxGeometry(4, 0.12, 3),
    new THREE.MeshStandardMaterial({ color: '#8a7a68', roughness: 0.92 }),
  );
  cutBase.position.y = 0;
  cutGroup.add(cutBase);
  const horizons: THREE.Mesh[] = [];
  const horizonColors = ['#1a120c', '#2a2018', '#6a5848', '#a89888'];
  const horizonH = [0.35, 0.28, 0.22, 0.5];
  let yAcc = 0.08;
  for (let i = 0; i < 4; i += 1) {
    const layer = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, horizonH[i], 2.4),
      new THREE.MeshStandardMaterial({ color: horizonColors[i], roughness: 0.95 }),
    );
    layer.position.y = yAcc + horizonH[i] / 2;
    cutGroup.add(layer);
    horizons.push(layer);
    yAcc += horizonH[i];
  }

  const wetland = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 0.9, 0.08, 16),
    new THREE.MeshStandardMaterial({ color: '#6a9890', transparent: true, opacity: 0.85 }),
  );
  const zhalong = lonLatToXZ(124.2, 47.2);
  wetland.position.set(zhalong.x, terrain.sampleY(124.2, 47.2) + 0.1, zhalong.z);
  rims.add(wetland);

  const oilPipe = buildLonLatTube(
    [[124.5, 46.2], [125.5, 45.6], [125, 44.8]],
    terrain.sampleY,
    { color: '#c87848', radius: 0.03, emissive: '#a85828', emissiveIntensity: 0.5 },
    0.12,
  );
  rims.add(oilPipe);

  let themeDark = isDarkTheme();
  let sliceDepth = 0.5;
  const scrV = new THREE.Vector3();

  const definition: ThemedWorld3DDefinition<NortheastState> = {
    scene,
    exposure: 0.92,
    style: { bgTop: '#dce8f4', bgBottom: '#ece8e0' },
    theme: { dark: { bgTop: '#0e1420', bgBottom: '#1a1e24', exposure: 0.72 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      return `${strOf(state, 'view', 'northeast')}|${boolOf(state, 'showSnow', true)}|${numOf(state, 'month', 1)}`;
    },

    pose(state, viewKey) {
      const vk = viewKey || strOf(state, 'view', 'northeast');
      if (vk === 'soilCut' || vk === 'slice') {
        return { target: new THREE.Vector3(6, 0.8, -4), az: 25, el: 22, dist: 8 };
      }
      if (vk === 'snow') return poseAt(125, 46, terrain.sampleY, { az: -40, el: 38, dist: 18 });
      return poseAt(125, 44, terrain.sampleY, { az: -35, el: 46, dist: 22 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      const month = numOf(state, 'month', 1);
      const winter = month <= 3 || month >= 11;
      const showSnow = boolOf(state, 'showSnow', winter);
      for (const s of snowPatches) s.visible = showSnow;
      snowMat.opacity = showSnow ? (dark ? 0.65 : 0.78) : 0.05;

      sliceDepth = Math.max(0, Math.min(1, numOf(state, 'sliceDepth', 0.5)));
      cutGroup.position.y = sliceDepth * 0.4;
      for (let i = 0; i < horizons.length; i += 1) {
        horizons[i].scale.x = 0.6 + sliceDepth * 0.5;
        horizons[i].visible = sliceDepth > 0.08;
      }

      wetland.visible = boolOf(state, 'showWetland', true);
      oilPipe.visible = boolOf(state, 'industryLayer', true);

      rims.rotation.y = Math.sin(dt * 0.02) * 0.0;
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const sd = numOf(state, 'sliceDepth', 0.5);
      if (sd > 0.2) {
        const p = helper.scr(scrV.set(6, 1.6, -4));
        if (p) helper.tag('soil', `黑土层剖面 · 腐殖质 ${(sd * 60 + 20).toFixed(0)} cm`, p.x, p.y, { key: '#2a2018', size: 0.88, op: alpha });
      }
      tagLonLat(helper, 'dxal', '大兴安岭', 122, 48, terrain.sampleY, { size: 0.82, op: alpha });
      tagLonLat(helper, 'xxal', '小兴安岭', 128, 48.5, terrain.sampleY, { size: 0.82, op: alpha });
      tagLonLat(helper, 'cbs', '长白山', 128, 42, terrain.sampleY, { size: 0.82, op: alpha });
      tagLonLat(helper, 'sj', '三江平原', 132, 47.2, terrain.sampleY, { size: 0.78, op: alpha });
      tagLonLat(helper, 'sn', '松嫩平原', 125, 46.2, terrain.sampleY, { size: 0.78, op: alpha });
      tagLonLat(helper, 'lh', '辽河平原', 123, 42.2, terrain.sampleY, { size: 0.78, op: alpha });
      if (boolOf(state, 'showWetland', true)) {
        tagLonLat(helper, 'zl', '扎龙湿地', 124.2, 47.2, terrain.sampleY, { key: '#6a9890', size: 0.8, op: alpha });
      }
    },

    pick(raycaster, state, engine: LabEngine3DBridge<NortheastState>) {
      const hit = raycaster.intersectObject(wetland, false)[0];
      if (hit) {
        engine.patchState?.({ showWetland: !boolOf(state, 'showWetland', true) });
        engine.pickAt3d?.(124.2, 47.2, 'wetland');
      }
    },

    dispose() {
      terrain.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      snowCap.geometry.dispose();
      (snowCap.material as THREE.Material).dispose();
      disposeObject3D(rims);
      disposeObject3D(cutGroup);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<NortheastState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;