/**
 * Batch B 私有辅助（south / delta / hkmacao / taiwan / northwest）。
 * 复用 8a Batch C 中国沙盘工具，并补充本批次场景专用函数。
 */
import * as THREE from 'three';
import type { BaseLab3DState } from '@/contracts/scene3d';

export {
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  buildGlowArc,
  buildLonLatTube,
  chinaHeight,
  chinaLandMask,
  chinaOverviewPose,
  clearGroup,
  clamp,
  disposeObject3D,
  heightToY,
  isDarkTheme,
  lonLatToXZ,
  lerp,
  makeBoxBuilding,
  numOf,
  pointOnLonLatPath,
  poseAt,
  smoothstep,
  strOf,
  tagLonLat,
  xzToLonLat,
  CN,
  COS_MID_LAT,
} from './_helpersC';

import { lerp, smoothstep, strOf as strOfInner } from './_helpersC';

export function resolveSceneMode<T extends string>(
  state: BaseLab3DState,
  key: string,
  view: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const m = strOfInner(state, key, '');
  if (allowed.includes(m as T)) return m as T;
  if (allowed.includes(view as T)) return view as T;
  return fallback;
}

/** 西北自东向西示意年降水量（mm，大兴安岭东侧 → 塔里木西缘） */
export function nwRainMm(lon: number): number {
  const t = smoothstep(80, 122, lon);
  return lerp(45, 520, t);
}

const _nwVegColor = new THREE.Color();

export function nwVegetationColor(lon: number, out?: THREE.Color): THREE.Color {
  const c = out ?? _nwVegColor;
  const rain = nwRainMm(lon);
  if (rain >= 380) return c.set('#4f8a42');
  if (rain >= 220) return c.set('#8aaa52');
  if (rain >= 110) return c.set('#c4b068');
  return c.set('#d8bc8a');
}

/** 都江堰微缩沙盘（鱼嘴 / 飞沙堰 / 宝瓶口 + 粒子分水） */
export function buildDujiangyanDiorama(): {
  root: THREE.Group;
  flowGeo: THREE.BufferGeometry;
  flowPts: THREE.Points;
  neijiang: THREE.Mesh;
  waijiang: THREE.Mesh;
  flowCount: number;
  disposeExtras: () => void;
} {
  const root = new THREE.Group();
  root.position.set(11.8, 0.15, -0.8);

  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(6.5, 0.2, 4.8),
    new THREE.MeshStandardMaterial({ color: '#7a8a62', roughness: 0.9 }),
  );
  root.add(ground);

  const riverMat = new THREE.MeshStandardMaterial({
    color: '#3a8ec0',
    transparent: true,
    opacity: 0.82,
    metalness: 0.2,
    roughness: 0.3,
    emissive: '#1a5078',
    emissiveIntensity: 0.22,
  });
  const minjiang = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 3.9), riverMat);
  minjiang.position.set(0, 0.2, 0.15);
  root.add(minjiang);

  const yuzui = new THREE.Mesh(
    new THREE.ConeGeometry(0.38, 0.95, 4),
    new THREE.MeshStandardMaterial({ color: '#c8b898', roughness: 0.85 }),
  );
  yuzui.rotation.x = Math.PI / 2;
  yuzui.position.set(0, 0.28, 0.35);
  root.add(yuzui);

  const neijiang = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 2.3), riverMat.clone());
  neijiang.position.set(-0.58, 0.18, -0.85);
  neijiang.rotation.y = 0.22;
  root.add(neijiang);
  const waijiang = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 2.5), riverMat.clone());
  waijiang.position.set(0.58, 0.18, -0.85);
  waijiang.rotation.y = -0.18;
  root.add(waijiang);

  const feisha = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.12, 0.28),
    new THREE.MeshStandardMaterial({ color: '#a09078', roughness: 0.8 }),
  );
  feisha.position.set(-0.22, 0.22, -0.32);
  root.add(feisha);

  const baoping = new THREE.Mesh(
    new THREE.TorusGeometry(0.3, 0.08, 8, 16, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#8a7a68', roughness: 0.75 }),
  );
  baoping.rotation.y = Math.PI / 2;
  baoping.position.set(-0.95, 0.32, -1.65);
  root.add(baoping);

  const plain = new THREE.Mesh(
    new THREE.CircleGeometry(1.25, 24),
    new THREE.MeshStandardMaterial({ color: '#6f9a4a', roughness: 0.9 }),
  );
  plain.rotation.x = -Math.PI / 2;
  plain.position.set(-1.65, 0.12, -2.25);
  root.add(plain);

  const flowCount = 88;
  const flowGeo = new THREE.BufferGeometry();
  const flowPos = new Float32Array(flowCount * 3);
  const flowSide = new Float32Array(flowCount);
  for (let i = 0; i < flowCount; i += 1) {
    flowSide[i] = i < flowCount * 0.4 ? 0 : 1;
    flowPos[i * 3] = (Math.random() - 0.5) * 0.4;
    flowPos[i * 3 + 1] = 0.28;
    flowPos[i * 3 + 2] = 1.55 - Math.random() * 0.45;
  }
  flowGeo.setAttribute('position', new THREE.BufferAttribute(flowPos, 3));
  flowGeo.setAttribute('aSide', new THREE.BufferAttribute(flowSide, 1));
  const flowMat = new THREE.PointsMaterial({ color: '#8fd0ff', size: 0.06, transparent: true, opacity: 0.85 });
  const flowPts = new THREE.Points(flowGeo, flowMat);
  root.add(flowPts);

  return {
    root,
    flowGeo,
    flowPts,
    neijiang,
    waijiang,
    flowCount,
    disposeExtras: () => {
      flowGeo.dispose();
      flowMat.dispose();
    },
  };
}

export function tickDujiangyanFlow(
  flowGeo: THREE.BufferGeometry,
  neijiang: THREE.Mesh,
  waijiang: THREE.Mesh,
  flowCount: number,
  dt: number,
  time: number,
  strength: number,
): void {
  const attr = flowGeo.getAttribute('position') as THREE.BufferAttribute;
  const side = flowGeo.getAttribute('aSide') as THREE.BufferAttribute;
  for (let i = 0; i < flowCount; i += 1) {
    let z = attr.getZ(i) - dt * (0.55 + strength);
    let x = attr.getX(i);
    const s = side.getX(i);
    if (z < -2.05) {
      z = 1.65;
      x = (Math.random() - 0.5) * 0.35;
    }
    if (z < 0.25) {
      x += (s < 0.5 ? -1 : 1) * dt * 0.32 * strength;
    }
    attr.setXYZ(i, x, 0.28 + Math.sin(time * 4 + i) * 0.02, z);
  }
  attr.needsUpdate = true;
  (neijiang.material as THREE.MeshStandardMaterial).opacity = 0.5 + strength * 0.35;
  (waijiang.material as THREE.MeshStandardMaterial).opacity = 0.5 + strength * 0.28;
}