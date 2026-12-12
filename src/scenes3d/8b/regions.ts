/**
 * `/regions` 四大地理区域 + 秦岭—淮河立体分界（Pattern B · Batch A）
 *
 * 状态：dividerLat / overlayLayer / selectedRegion
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { REGION_QUIZ } from '@/data/geo/chinaRegionsNorth';
import {
  DEFAULT_CAM,
  GEO_REGIONS,
  QINLING_HUAIHE,
  addWorldLights,
  buildChinaTerrain,
  buildLonLatTube,
  chinaOverviewPose,
  disposeObject3D,
  geoRegionAt,
  inChina,
  isDarkTheme,
  lonLatToXZ,
  numOf,
  poseAt,
  regionColorFor,
  strOf,
  tagLonLat,
  xzToLonLat,
} from './_helpersA';

export interface RegionsState extends BaseLab3DState {
  dividerLat?: number;
  overlayLayer?: string;
  selectedRegion?: string;
  quizStep?: number;
}

type OverlayKind = 'terrain' | 'rain' | 'temp';

function overlayOf(state: RegionsState): OverlayKind {
  const o = strOf(state, 'overlayLayer', 'terrain');
  return o === 'rain' || o === 'temp' ? o : 'terrain';
}

function dividerLatOf(state: RegionsState): number {
  return Math.max(31.5, Math.min(35.5, numOf(state, 'dividerLat', 34)));
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<RegionsState> {
  const scene = new THREE.Scene();
  // 软件光栅没有 MSAA。只在本场景把绘图缓冲放大一倍，页面缩回时岸线阶梯被滤成约一个像素的过渡，几何位置不变。
  scene.userData.coastAa = true;
  const lights = addWorldLights(scene, '#fff6e8');
  const terrain = buildChinaTerrain({ tint: 'natural' });
  scene.add(terrain.root);

  // 四大区域直接染在地形上，不再铺一格一格的方块
  const regionPos = terrain.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const regionCol = terrain.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
  const baseColors = new Float32Array(regionCol.array);
  const paintTint = new THREE.Color();
  const paintRegions = (dividerLat: number, overlay: OverlayKind, selected: string): void => {
    for (let i = 0; i < regionPos.count; i += 1) {
      const { lon, lat } = xzToLonLat(regionPos.getX(i), regionPos.getZ(i));
      const stride = regionCol.itemSize;
      if (!inChina(lon, lat)) {
        regionCol.setXYZ(i, baseColors[i * stride], baseColors[i * stride + 1], baseColors[i * stride + 2]);
        continue;
      }
      regionColorFor(lon, lat, dividerLat, overlay, paintTint);
      if (selected) {
        const here = geoRegionAt(lon, lat, dividerLat);
        if (here !== selected) paintTint.lerp(new THREE.Color('#c8c2b4'), 0.72);
      }
      regionCol.setXYZ(i, paintTint.r, paintTint.g, paintTint.b);
    }
    regionCol.needsUpdate = true;
  };

  // 秦岭—淮河光幕（随 dividerLat 南北平移）
  const qhRoot = new THREE.Group();
  scene.add(qhRoot);
  const qhMat = new THREE.MeshStandardMaterial({
    color: '#e07830',
    emissive: '#c86018',
    emissiveIntensity: 0.85,
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const qhWhite = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  qhWhite.needsUpdate = true;
  qhMat.map = qhWhite;
  qhMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vQhUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvQhUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vQhUv;')
      .replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
{
  float qhEdge = min(min(vQhUv.x, 1.0 - vQhUv.x), min(vQhUv.y, 1.0 - vQhUv.y));
  float qhW = clamp(fwidth(qhEdge), 0.003, 0.012);
  diffuseColor.a *= smoothstep(0.0, qhW, qhEdge);
}`,
      );
  };
  qhMat.customProgramCacheKey = () => 'qh-wall-aa-v4';
  const qhWall = new THREE.Mesh(new THREE.PlaneGeometry(18, 1.6, 24, 4), qhMat);
  qhWall.rotation.x = -Math.PI / 2 + 0.65;
  qhRoot.add(qhWall);
  const qhLine = buildLonLatTube(QINLING_HUAIHE, terrain.sampleY, {
    color: '#ff8844',
    radius: 0.055,
    emissive: '#ff6622',
    emissiveIntensity: 0.9,
  }, 0.14);
  qhRoot.add(qhLine);

  // 冷空气粒子（北侧蓝、南侧暖）
  const coldCount = 220;
  const coldGeo = new THREE.BufferGeometry();
  const coldPos = new Float32Array(coldCount * 3);
  const coldVel: Array<{ lon: number; lat: number; spd: number }> = [];
  for (let i = 0; i < coldCount; i += 1) {
    const lon = 104 + Math.random() * 14;
    const lat = 38 + Math.random() * 8;
    const { x, z } = lonLatToXZ(lon, lat);
    coldPos[i * 3] = x;
    coldPos[i * 3 + 1] = terrain.sampleY(lon, lat) + 0.3 + Math.random() * 0.8;
    coldPos[i * 3 + 2] = z;
    coldVel.push({ lon, lat, spd: 4 + Math.random() * 8 });
  }
  coldGeo.setAttribute('position', new THREE.BufferAttribute(coldPos, 3));
  const coldPts = new THREE.Points(
    coldGeo,
    new THREE.PointsMaterial({ color: '#88c8ff', size: 0.12, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  scene.add(coldPts);

  let themeDark = isDarkTheme();
  let dividerLat = 34;
  const scrV = new THREE.Vector3();

  const definition: ThemedWorld3DDefinition<RegionsState> = {
    scene,
    exposure: 0.94,
    style: { bgTop: '#dce8f0', bgBottom: '#efe8d8' },
    theme: { dark: { bgTop: '#121820', bgBottom: '#1a1e24', exposure: 0.76 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      return `${strOf(state, 'view', 'china')}|${overlayOf(state)}|${numOf(state, 'quizStep', 0)}`;
    },

    pose(state, viewKey) {
      const vk = viewKey || strOf(state, 'view', 'china');
      if (vk === 'qinling' || vk === 'northSouth') return poseAt(110, 33.5, terrain.sampleY, { az: -75, el: 22, dist: 16 });
      if (vk === 'northwest') return poseAt(88, 38, terrain.sampleY, { az: 10, el: 40, dist: 20 });
      if (vk === 'qinghai') return poseAt(92, 34, terrain.sampleY, { az: -15, el: 34, dist: 18 });
      return chinaOverviewPose(terrain.sampleY);
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
        terrain.material.roughness = dark ? 0.96 : 0.92;
      }
      dividerLat = dividerLatOf(state);
      const overlay = overlayOf(state);
      const selected = strOf(state, 'selectedRegion', '');

      paintRegions(dividerLat, overlay, selected);

      // 秦岭光幕沿纬线移动
      const { z } = lonLatToXZ(110, dividerLat);
      qhWall.position.set(0, terrain.sampleY(110, dividerLat) + 0.9, z);
      qhRoot.position.set(0, 0, z - lonLatToXZ(110, 34).z);

      const pos = coldGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < coldCount; i += 1) {
        const v = coldVel[i];
        v.lat -= dt * 0.35 * (v.spd / 8);
        if (v.lat <= dividerLat + 0.25) {
          v.lat = 46 + Math.random() * 2;
          v.lon = 106 + Math.random() * 10;
        }
        const { x, z: pz } = lonLatToXZ(v.lon, v.lat);
        pos.setX(i, x + Math.sin(v.lat * 2 + i) * 0.08);
        pos.setZ(i, pz);
        pos.setY(i, terrain.sampleY(v.lon, v.lat) + 0.35 + (i % 5) * 0.05);
      }
      pos.needsUpdate = true;
      (coldPts.material as THREE.PointsMaterial).color.set(dark ? '#6aa0d8' : '#88c8ff');
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const overlay = overlayOf(state);
      const names: Record<OverlayKind, string> = {
        terrain: '四大地理区域',
        rain: '降水量示意',
        temp: '1 月气温示意',
      };
      const anchor = helper.scr(scrV.set(0, 2.4, 0));
      if (anchor) {
        helper.hand('mode', `${names[overlay]} · 秦岭—淮河 ${dividerLatOf(state).toFixed(1)}°N`, anchor.x, anchor.y, {
          color: '#e07830',
          size: 0.9,
          op: alpha,
        });
      }
      tagLonLat(helper, 'qh', '秦岭—淮河分界线', 112, dividerLatOf(state), terrain.sampleY, {
        key: '#ff8844',
        size: 0.88,
        op: alpha,
      }, 0.45);
      const qs = Math.max(0, Math.min(REGION_QUIZ.length - 1, Math.round(numOf(state, 'quizStep', 0))));
      const quiz = REGION_QUIZ[qs];
      const quizAnchor = helper.scr(scrV.set(-6, 2.1, 4));
      if (quiz && quizAnchor) {
        helper.hand('quiz', `闯关 ${qs + 1}/${REGION_QUIZ.length} · ${quiz.q.slice(0, 18)}…`, quizAnchor.x, quizAnchor.y, {
          color: '#5a8a4a',
          size: 0.82,
          op: alpha * 0.95,
        });
      }
      for (const r of GEO_REGIONS) {
        const lon = r.key === 'northwest' ? 90 : r.key === 'north' ? 115 : r.key === 'southwest' ? 88 : 112;
        const lat = r.key === 'north' ? 40 : r.key === 'south' ? 26 : r.key === 'southwest' ? 31 : 42;
        const sel = strOf(state, 'selectedRegion', '');
        tagLonLat(
          helper,
          r.key,
          r.name,
          lon,
          lat,
          terrain.sampleY,
          { key: r.color, size: sel && sel !== r.key ? 0.7 : 0.86, op: alpha * (sel && sel !== r.key ? 0.45 : 1) },
          0.35,
        );
      }
    },

    pick(raycaster, state, engine: LabEngine3DBridge<RegionsState>) {
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const { lon, lat } = xzToLonLat(hit.point.x, hit.point.z);
      if (!inChina(lon, lat)) return;
      const div = dividerLatOf(state);
      const region = geoRegionAt(lon, lat, div);
      engine.patchState?.({ selectedRegion: region });
      engine.pickAt3d?.(lon, lat, region);
    },

    dispose() {
      terrain.dispose();
      coldGeo.dispose();
      (coldPts.material as THREE.Material).dispose();
      qhMat.dispose();
      qhWall.geometry.dispose();
      disposeObject3D(qhRoot);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<RegionsState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;