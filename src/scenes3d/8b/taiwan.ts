/**
 * `/taiwan` 台湾岛地形 · 东西剖切 + 冰期海平面连陆
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  chinaHeight,
  clamp,
  disposeObject3D,
  heightToY,
  isDarkTheme,
  lonLatToXZ,
  numOf,
  poseAt,
  strOf,
  tagLonLat,
} from './_helpersB';

export interface TaiwanState extends BaseLab3DState {
  sectionX?: number;
  seaLevelM?: number;
  showPop?: boolean;
  econPeriod?: string;
}

function taiwanFocusTerrain(): THREE.Mesh {
  const seg = 64;
  const geo = new THREE.PlaneGeometry(5.5, 3.2, seg, Math.round(seg * 0.55));
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const lon = 119.5 + (x / 5.5 + 0.5) * 3.2;
    const lat = 23.2 + (z / 3.2 + 0.5) * 2.4;
    const h = chinaHeight(lon, lat);
    const y = heightToY(h);
    pos.setY(i, y);
    const t = clamp((h + 120) / 4200, 0, 1);
    colors[i * 3] = 0.35 + t * 0.35;
    colors[i * 3 + 1] = 0.55 + t * 0.2;
    colors[i * 3 + 2] = 0.3 + t * 0.15;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.03 }));
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<TaiwanState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#dceaf4');
  const terrain = buildChinaTerrain({ tint: 'natural' });
  scene.add(terrain.root);

  const island = taiwanFocusTerrain();
  island.position.set(0, 0, 0);
  island.receiveShadow = true;
  island.castShadow = true;
  scene.add(island);

  const slicePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(4.5, 3.5),
    new THREE.MeshStandardMaterial({
      color: '#8ab0ff',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      emissive: '#4060c0',
      emissiveIntensity: 0.35,
      depthWrite: false,
    }),
  );
  scene.add(slicePlane);

  const yushan = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.55, 8),
    new THREE.MeshStandardMaterial({ color: '#eef2f6', emissive: '#a0c0e0', emissiveIntensity: 0.25 }),
  );
  const yp = lonLatToXZ(120.95, 23.47);
  yushan.position.set(yp.x, heightToY(3952) + 0.05, yp.z);
  scene.add(yushan);

  const straitPos = lonLatToXZ(119.6, 24.0);

  const straitWater = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.12, 2.8),
    new THREE.MeshStandardMaterial({
      color: '#4a90b8',
      transparent: true,
      opacity: 0.72,
      roughness: 0.2,
      metalness: 0.35,
    }),
  );
  straitWater.position.set(straitPos.x, heightToY(-40), straitPos.z);
  scene.add(straitWater);

  const landBridge = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.08, 2.8),
    new THREE.MeshStandardMaterial({ color: '#8a9a6a', roughness: 0.88 }),
  );
  landBridge.position.set(straitPos.x, heightToY(-55), straitPos.z);
  landBridge.visible = false;
  scene.add(landBridge);

  const popBars: THREE.Mesh[] = [];
  const econLights = new THREE.Group();
  for (const [lon, lat, period] of [
    [120.25, 23.9, '1950s'],
    [120.55, 24.1, '1970s'],
    [121.0, 24.5, '1990s'],
    [121.25, 25.0, '2020s'],
  ] as const) {
    const { x, z } = lonLatToXZ(lon, lat);
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 8),
      new THREE.MeshStandardMaterial({
        color: '#ffb860',
        emissive: '#ff8040',
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.9,
      }),
    );
    dot.position.set(x, heightToY(chinaHeight(lon, lat)) + 0.22, z);
    dot.userData.econPeriod = period;
    econLights.add(dot);
  }
  scene.add(econLights);

  for (const [lon, lat, h] of [
    [120.2, 23.0, 0.25],
    [120.65, 23.5, 0.4],
    [121.0, 24.0, 0.15],
    [121.5, 25.0, 0.08],
  ] as const) {
    const { x, z } = lonLatToXZ(lon, lat);
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, h, 0.12),
      new THREE.MeshStandardMaterial({ color: '#ff9090', emissive: '#ff4040', emissiveIntensity: 0.4 }),
    );
    bar.position.set(x, heightToY(chinaHeight(lon, lat)) + h / 2 + 0.05, z);
    scene.add(bar);
    popBars.push(bar);
  }

  let themeDark = isDarkTheme();
  let time = 0;
  const scrV = new THREE.Vector3();

  const definition: ThemedWorld3DDefinition<TaiwanState> = {
    scene,
    exposure: 0.9,
    style: { bgTop: '#b8d4e8', bgBottom: '#e4ece8' },
    theme: { dark: { bgTop: '#081018', bgBottom: '#101820', exposure: 0.7 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      return `${state.view}|${numOf(state, 'seaLevelM', 0) < -40 ? 1 : 0}`;
    },

    pose(state, viewKey) {
      const sea = numOf(state, 'seaLevelM', 0);
      if (viewKey === 'straitBridge' || sea < -40) {
        return poseAt(119.5, 24.5, (lon, lat) => heightToY(chinaHeight(lon, lat)), { dist: 14, el: 40, az: -25 });
      }
      if (viewKey === 'slice') {
        const sx = numOf(state, 'sectionX', 0.5);
        const lon = 119.8 + sx * 2.4;
        return poseAt(lon, 23.8, (l, la) => heightToY(chinaHeight(l, la)), { dist: 10, el: 28, az: 90 });
      }
      return poseAt(121.0, 23.8, (lon, lat) => heightToY(chinaHeight(lon, lat)), { dist: 16, el: 48, az: -32 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      time += dt;

      const sx = clamp(numOf(state, 'sectionX', 0.5), 0, 1);
      const sliceLon = 119.8 + sx * 2.4;
      const slicePos = lonLatToXZ(sliceLon, 23.8);
      slicePlane.position.set(slicePos.x, heightToY(800) * 0.5 + 0.2, slicePos.z);
      slicePlane.rotation.y = Math.PI / 2;

      const seaM = clamp(numOf(state, 'seaLevelM', 0), -120, 0);
      const expose = clamp((-seaM) / 120, 0, 1);
      const waterY = heightToY(seaM);
      straitWater.position.set(straitPos.x, waterY, straitPos.z);
      straitWater.scale.y = 0.35 + (1 - expose) * 0.65;
      (straitWater.material as THREE.MeshStandardMaterial).opacity = 0.35 + (1 - expose) * 0.45;
      landBridge.visible = expose > 0.12;
      landBridge.position.set(straitPos.x, heightToY(-55), straitPos.z);
      landBridge.scale.y = 0.4 + expose * 0.8;

      const econPeriod = strOf(state, 'econPeriod', '2020s');
      econLights.visible = econPeriod.length > 0;
      for (const child of econLights.children) {
        const mesh = child as THREE.Mesh;
        const key = String(mesh.userData.econPeriod ?? '');
        const on = key === econPeriod;
        mesh.visible = on;
        if (mesh.material instanceof THREE.MeshStandardMaterial) {
          mesh.material.emissiveIntensity = on ? 1.1 : 0.15;
          mesh.material.opacity = on ? 1 : 0.4;
        }
      }

      const showPop = state.showPop !== false;
      for (const b of popBars) b.visible = showPop;

      yushan.rotation.y = time * 0.2;
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const sx = numOf(state, 'sectionX', 0.5);
      tagLonLat(helper, 'tw', '台湾岛', 121.0, 23.8, (lon, lat) => heightToY(chinaHeight(lon, lat)), {
        size: 0.92,
        op: alpha,
        key: '#4a90b8',
      });
      tagLonLat(helper, 'ys', '玉山 3952m', 120.95, 23.47, () => heightToY(3952), { size: 0.88, op: alpha, key: '#eef2f6' });
      const seaM = numOf(state, 'seaLevelM', 0);
      const anchor = helper.scr(scrV.set(slicePlane.position.x, heightToY(1200), slicePlane.position.z));
      if (anchor) {
        helper.hand('slice', `东西剖切 ${Math.round(sx * 100)}%`, anchor.x, anchor.y, { color: '#8ab0ff', size: 0.85, op: alpha });
      }
      const s = helper.scr(scrV.set(straitPos.x, waterLabelY(seaM), straitPos.z));
      if (s) {
        helper.tag('sea', `海平面 ${seaM} m${seaM < -30 ? ' · 海峡成陆' : ''}`, s.x, s.y, {
          key: '#4a90b8',
          size: 0.86,
          op: alpha,
        });
      }
      const period = strOf(state, 'econPeriod', '');
      if (period) {
        const p = helper.scr(scrV.set(yp.x, heightToY(2000), yp.z));
        if (p) helper.note('econ', p.x, p.y - 12, p.x, p.y - 36, `外向型经济 · ${period}`, { op: alpha * 0.9 });
      }
    },

    pick(raycaster, _state, engine: LabEngine3DBridge<TaiwanState>) {
      const hit = raycaster.intersectObject(island, false)[0];
      if (!hit) return;
      engine.pickAt3d?.(hit.point.x, hit.point.z, 'taiwan');
    },

    dispose() {
      releaseWorldResources(scene);
      terrain.dispose();
      island.geometry.dispose();
      (island.material as THREE.Material).dispose();
      slicePlane.geometry.dispose();
      (slicePlane.material as THREE.Material).dispose();
      yushan.geometry.dispose();
      (yushan.material as THREE.Material).dispose();
      straitWater.geometry.dispose();
      (straitWater.material as THREE.Material).dispose();
      landBridge.geometry.dispose();
      (landBridge.material as THREE.Material).dispose();
      for (const b of popBars) {
        b.geometry.dispose();
        (b.material as THREE.Material).dispose();
      }
    },
  };

  return definition;
}

function waterLabelY(seaM: number): number {
  return heightToY(seaM) + 0.35;
}

const module = createWorldSceneModule<TaiwanState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;