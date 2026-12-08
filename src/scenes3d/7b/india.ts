/**
 * `/india` 南亚次大陆 · 季风与作物 · 服务外包时差（Pattern B · Wave 2-B）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  INDIA_REG,
  REGION_CAM,
  addRegionalLights,
  boolOf,
  buildRegionalTerrain,
  clamp,
  disposeMeshes,
  indiaElevM,
  indiaLandMask,
  lonClipConstant,
  lonLatToXZ,
  lerp,
  numOf,
  poseAtRegion,
  smoothstep,
  strOf,
  tagAt,
  xzToLonLat,
} from './_helpersB';

export interface IndiaState extends BaseLab3DState {
  sectionLon?: number;
  month?: number;
  monsoonTiming?: string;
  monsoonStrength?: number;
  cropLayer?: string;
  hourUtc?: number;
}

function monsoonAdvance(month: number, timing: string): number {
  let m = month;
  if (timing === 'early') m += 1.2;
  if (timing === 'late') m -= 1.2;
  return clamp(m, 1, 12);
}

function floodStress(month: number, strength: number): number {
  const peak = month >= 6 && month <= 9 ? smoothstep(5.5, 7.5, month) * (1 - smoothstep(9, 10.5, month)) : 0;
  return peak * strength;
}

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<IndiaState> {
  const scene = new THREE.Scene();
  const { applyTheme } = addRegionalLights(scene, '#ffe8c8');

  const terrain = buildRegionalTerrain(INDIA_REG, indiaElevM, indiaLandMask, 'lush');
  scene.add(terrain.root);

  const clipPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
  host.renderer.localClippingEnabled = true;
  terrain.material.clippingPlanes = [clipPlane];

  // 季风粒子
  const WIND_N = 160;
  const windPos = new Float32Array(WIND_N * 3);
  const windGeo = new THREE.BufferGeometry();
  windGeo.setAttribute('position', new THREE.BufferAttribute(windPos, 3));
  const windPts = new THREE.Points(
    windGeo,
    new THREE.PointsMaterial({ color: '#48a8c8', size: 0.14, transparent: true, opacity: 0.65, depthWrite: false }),
  );
  scene.add(windPts);

  const cloudGeo = new THREE.PlaneGeometry(14, 3.5, 12, 2);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: '#a8c8d8',
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 1,
  });
  const cloudBand = new THREE.Mesh(cloudGeo, cloudMat);
  cloudBand.rotation.x = -0.2;
  scene.add(cloudBand);

  // 稻 / 麦贴片
  const cropGroup = new THREE.Group();
  scene.add(cropGroup);
  const cropMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 36; i += 1) {
    const lon = 74 + (i % 6) * 2.6;
    const lat = 14 + Math.floor(i / 6) * 2.8;
    const kind = lat > 22 ? 'rice' : 'wheat';
    const mat = new THREE.MeshStandardMaterial({
      color: kind === 'rice' ? '#4a8a48' : '#b8a040',
      emissive: kind === 'rice' ? '#2a5828' : '#887820',
      emissiveIntensity: 0.12,
    });
    const { x, z } = lonLatToXZ(INDIA_REG, lon, lat);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.35), mat);
    m.position.set(x, terrain.sampleY(lon, lat) + 0.06, z);
    m.userData.crop = kind;
    cropGroup.add(m);
    cropMeshes.push(m);
  }

  // 外包接单弧线（班加罗尔 → 欧美）
  const blr = lonLatToXZ(INDIA_REG, 77.6, 12.97);
  const north = lonLatToXZ(INDIA_REG, 72, 28);
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(blr.x, terrain.sampleY(77.6, 12.97) + 0.25, blr.z),
    new THREE.Vector3(0, 2.5, 0),
    new THREE.Vector3(north.x, terrain.sampleY(72, 28) + 0.3, north.z),
  );
  const linkTube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 32, 0.025, 5, false),
    new THREE.MeshStandardMaterial({ color: '#88d0ff', emissive: '#48a0d8', emissiveIntensity: 0.6 }),
  );
  scene.add(linkTube);

  return {
    scene,
    exposure: 0.93,
    style: { bgTop: '#d8e8f0', bgBottom: '#f2ebe0' },
    theme: { dark: { bgTop: '#101820', bgBottom: '#1a2228', exposure: 0.76 } },
    cam: REGION_CAM,
    poseKey: (s) => `${s.view ?? 'overview'}|${numOf(s, 'month', 7)}`,
    pose(state, view) {
      const v = view || strOf(state, 'view', 'overview');
      if (v === 'slice') return poseAtRegion(INDIA_REG, 78, 26, terrain.sampleY, { az: 0, el: 28, dist: 18 });
      if (v === 'monsoon') return poseAtRegion(INDIA_REG, 75, 18, terrain.sampleY, { az: -50, el: 42, dist: 20 });
      if (v === 'globe') return poseAtRegion(INDIA_REG, 78, 22, terrain.sampleY, { az: -80, el: 55, dist: 26 });
      return poseAtRegion(INDIA_REG, 79, 24, terrain.sampleY, { az: -32, el: 48, dist: 24 });
    },
    update(state, _dt, elapsed) {
      applyTheme(document.documentElement.dataset.theme === 'dark');
      const sectionLon = numOf(state, 'sectionLon', 80);
      clipPlane.constant = -lonClipConstant(INDIA_REG, sectionLon);

      const month = numOf(state, 'month', 7);
      const timing = strOf(state, 'monsoonTiming', 'normal');
      const strength = clamp(numOf(state, 'monsoonStrength', 1), 0.4, 1.6);
      const adv = monsoonAdvance(month, timing);
      const beltLat = lerp(8, 28, smoothstep(5, 9, adv));
      const belt = lonLatToXZ(INDIA_REG, 82, beltLat);
      cloudBand.position.set(belt.x, 2.2, belt.z);
      cloudMat.opacity = 0.15 + floodStress(month, strength) * 0.55;

      for (let i = 0; i < WIND_N; i += 1) {
        const phase = elapsed * 1.2 + i * 0.1;
        const lon = 72 + ((i * 5.3 + phase * 8) % 18);
        const lat = beltLat + Math.sin(phase + i) * 3;
        const { x, z } = lonLatToXZ(INDIA_REG, lon, lat);
        windPos[i * 3] = x + Math.sin(phase) * 0.3;
        windPos[i * 3 + 1] = 1.4 + (i % 7) * 0.06;
        windPos[i * 3 + 2] = z + Math.cos(phase) * 0.25;
      }
      windGeo.attributes.position.needsUpdate = true;
      windPts.visible = month >= 5 && month <= 10;

      const stress = floodStress(month, strength);
      const dryColor = new THREE.Color('#c8a060');
      const wetColor = new THREE.Color('#3a8848');
      for (const m of cropMeshes) {
        const c = (m.material as THREE.MeshStandardMaterial);
        c.color.copy(dryColor).lerp(wetColor, stress);
      }

      const layer = strOf(state, 'cropLayer', 'both');
      for (const m of cropMeshes) {
        m.visible = layer === 'both' || m.userData.crop === layer;
      }

      const hour = numOf(state, 'hourUtc', 6);
      linkTube.visible = hour >= 0 && hour <= 14;
      linkTube.rotation.y = elapsed * 0.15;
    },
    labels(helper: World3DLabelHelper, state, alpha) {
      const month = numOf(state, 'month', 7);
      helper.hand('title', `西南季风 · ${Math.round(month)} 月`, helper.VW * 0.5, helper.VH * 0.06, {
        color: '#2b8f6e',
        size: 0.88,
        op: alpha,
      });
      tagAt(helper, INDIA_REG, 'mum', '孟买', 72.8, 19.1, terrain.sampleY, { op: alpha, size: 0.8 });
      tagAt(helper, INDIA_REG, 'del', '新德里', 77.2, 28.6, terrain.sampleY, { op: alpha, size: 0.8 });
      tagAt(helper, INDIA_REG, 'blr', '班加罗尔', 77.6, 13, terrain.sampleY, { op: alpha, size: 0.78 });
      tagAt(helper, INDIA_REG, 'him', '喜马拉雅', 84, 28, terrain.sampleY, { op: alpha * 0.9, size: 0.82 });
    },
    pick(raycaster, _state, engine: LabEngine3DBridge<IndiaState>) {
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const { lon, lat } = xzToLonLat(INDIA_REG, hit.point.x, hit.point.z);
      engine.pickAt3d?.(lon, lat, 'india');
    },
    hover(raycaster) {
      return raycaster.intersectObject(terrain.mesh, false).length > 0;
    },
    dispose() {
      host.renderer.localClippingEnabled = false;
      terrain.dispose();
      windGeo.dispose();
      (windPts.material as THREE.Material).dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      linkTube.geometry.dispose();
      (linkTube.material as THREE.Material).dispose();
      disposeMeshes(...cropMeshes);
    },
  };
}

export default createWorldSceneModule<IndiaState>(buildWorld);