/**
 * `/asia` 世界第一大洲 · 亚洲地球仪与分界/分区（Pattern G + worldHost）。
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { addLights, buildGlobeRig, buildRoom, canvas2d, clamp } from '@/components/three/room3d';
import { DEG, createEarthTexture, lonLatToVec3, vec3ToLonLat, wrapLon } from '@/components/three/globeUtils';
import { valueNoise } from '@/components/three/terrainUtils';
import { boolOf, isDarkTheme, strOf } from './_helpersA';

export interface AsiaState extends BaseLab3DState {
  boundaryFocus?: string;
  subregion?: string;
  showLatBands?: boolean;
  overlayContinent?: string;
}

const SUBREGIONS = [
  { key: 'east', name: '东亚', color: '#c06f17', lon: 115, lat: 35 },
  { key: 'southeast', name: '东南亚', color: '#2f7d4f', lon: 108, lat: 8 },
  { key: 'south', name: '南亚', color: '#b23a38', lon: 78, lat: 22 },
  { key: 'central', name: '中亚', color: '#d8b98a', lon: 65, lat: 42 },
  { key: 'west', name: '西亚', color: '#edc66f', lon: 48, lat: 32 },
  { key: 'north', name: '北亚', color: '#9bb8d0', lon: 100, lat: 62 },
] as const;

function inAsia(lat: number, lon: number): boolean {
  const lo = wrapLon(lon);
  if (lat < -10 || lat > 77) return false;
  if (lo > 25 && lo < 170 && lat > 5 && lat < 75) return true;
  if (lo > 40 && lo < 95 && lat > -8 && lat < 40) return true;
  return valueNoise(lo * 0.15, lat * 0.18) > 0.55 && lat > -5 && lo > 95;
}

function buildAsiaHighlightTexture(renderer: THREE.WebGLRenderer, coarse: boolean): THREE.CanvasTexture {
  const w = coarse ? 1024 : 2048;
  const h = w / 2;
  const earth = createEarthTexture(renderer, { width: w, height: h });
  const [canvas, ctx] = canvas2d(w, h);
  ctx.drawImage(earth.canvas, 0, 0);
  earth.texture.dispose();
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y += 1) {
    const lat = 90 - ((y + 0.5) / h) * 180;
    for (let x = 0; x < w; x += 1) {
      const lon = ((x + 0.5) / w) * 360 - 180;
      const i = (y * w + x) * 4;
      if (d[i + 2] > d[i] + 35) continue;
      if (!inAsia(lat, lon)) {
        d[i] *= 0.72;
        d[i + 1] *= 0.72;
        d[i + 2] *= 0.75;
        continue;
      }
      d[i] = Math.min(255, d[i] * 1.08 + 18);
      d[i + 1] = Math.min(255, d[i + 1] * 1.05 + 8);
      d[i + 2] = Math.min(255, d[i + 2] * 0.95);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function arcOnSphere(
  lon0: number,
  lat0: number,
  lon1: number,
  lat1: number,
  segments: number,
  r = 1.002,
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const lon = lon0 + (lon1 - lon0) * t;
    const lat = lat0 + (lat1 - lat0) * t;
    pts.push(lonLatToVec3(lon, lat, new THREE.Vector3(), r));
  }
  return pts;
}

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<AsiaState> {
  const scene = new THREE.Scene();
  const lights = addLights(scene);
  buildRoom(host.renderer, scene);
  const rig = buildGlobeRig(host.renderer, { texture: host.envTexture } as unknown as THREE.WebGLRenderTarget, scene);
  const { spinG } = rig;

  const earthTex = buildAsiaHighlightTexture(host.renderer, host.coarse);
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(1, host.coarse ? 80 : 128, host.coarse ? 56 : 80),
    new THREE.MeshStandardMaterial({ map: earthTex, roughness: 0.92, metalness: 0.05 }),
  );
  globe.castShadow = true;
  globe.receiveShadow = true;
  spinG.add(globe);

  const boundaryMat = new THREE.LineBasicMaterial({ color: '#b23a38', transparent: true, opacity: 0.92 });
  const ural = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(arcOnSphere(60, 50, 60, 68, 24)),
    boundaryMat,
  );
  const suez = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(arcOnSphere(32, 30, 32, 12, 20)),
    boundaryMat,
  );
  const bering = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(arcOnSphere(-169, 66, -169, 58, 16)),
    boundaryMat,
  );
  spinG.add(ural, suez, bering);

  const bandMat = new THREE.MeshBasicMaterial({
    color: '#f0c36a',
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const tropic = new THREE.Mesh(new THREE.TorusGeometry(1.015, 0.012, 8, 96), bandMat);
  tropic.rotation.x = Math.PI / 2;
  spinG.add(tropic);

  let spin = 0;
  let globeRy = (-(95 + 90) * DEG);
  const subLabelVec = new THREE.Vector3();
  const viewFocusLon: Record<string, number> = {
    asia: 95,
    ural: 60,
    suez: 32,
    bering: -169,
  };

  return {
    scene,
    exposure: 1,
    style: { bgTop: '#e8eff6', bgBottom: '#f4ede3' },
    theme: { dark: { bgTop: '#121820', bgBottom: '#1a222c', exposure: 0.88 } },
    cam: { fov: 30, near: 0.35, far: 22, dist: [3.6, 12], el: [-6, 72], az: [-80, 80] },
    // 只含视角：boundaryFocus / subregion 只改线条与标注透明度，不影响机位
    poseKey: (s) => `${s.view}`,
    pose(state, view) {
      const v = view || state.view || 'asia';
      // 地球在 y=0，Y0 是底座。对准底座会把北半球裁出画面，只剩南半球。
      const target = new THREE.Vector3(0, -0.15, 0);
      switch (v) {
        case 'ural':
          return { target, az: 12, el: 28, dist: 7.6 };
        case 'suez':
          return { target, az: -8, el: 22, dist: 7.8 };
        case 'bering':
          return { target, az: 18, el: 36, dist: 8 };
        default:
          return { target, az: 0, el: 16, dist: 8.4 };
      }
    },
    update(state, dt) {
      const dark = isDarkTheme();
      lights.camFill.intensity = dark ? 0.9 : 1.1;
      const view = strOf(state, 'view', 'asia');
      const focusLon = viewFocusLon[view] ?? 95;
      const targetRy = -(focusLon + 90) * DEG;
      const spinOn = boolOf(state, 'spin', false) && view === 'asia';
      if (spinOn) spin += dt * 0.08;
      const wantRy = view === 'asia' ? targetRy + spin : targetRy;
      globeRy += (wantRy - globeRy) * Math.min(1, dt * 4.5);
      spinG.rotation.y = globeRy;
      tropic.visible = boolOf(state, 'showLatBands', true);
      const focus = strOf(state, 'boundaryFocus', '');
      (ural.material as THREE.LineBasicMaterial).opacity = focus && focus !== 'eurasia' ? 0.35 : 0.92;
      (suez.material as THREE.LineBasicMaterial).opacity = focus && focus !== 'africa' ? 0.35 : 0.92;
      (bering.material as THREE.LineBasicMaterial).opacity = focus && focus !== 'americas' ? 0.35 : 0.92;
    },
    labels(helper: World3DLabelHelper, state: AsiaState, alpha: number) {
      helper.hand('title', '亚洲 · 世界面积最大的大洲', helper.VW * 0.5, helper.VH * 0.06, {
        color: '#c06f17',
        size: 0.9,
        op: alpha,
      });
      const sub = strOf(state, 'subregion', '');
      for (const r of SUBREGIONS) {
        const p = lonLatToVec3(r.lon, r.lat, subLabelVec, 1.04);
        globe.localToWorld(p);
        const scr = helper.scr(p);
        if (!scr) continue;
        const on = !sub || sub === r.key;
        helper.tag(`sr-${r.key}`, r.name, scr.x, scr.y, {
          key: r.color,
          op: alpha * (on ? 1 : 0.45),
          size: on ? 0.88 : 0.78,
        });
      }
      if (boolOf(state, 'showLatBands', true)) {
        helper.hand('lat', '跨寒、温、热三带（北极圈—北回归线—赤道—南回归线）', helper.VW * 0.5, helper.VH * 0.93, {
          color: '#8a5a28',
          size: 0.78,
          op: alpha * 0.9,
        });
      }
    },
    pick(raycaster, _state, engine: LabEngine3DBridge<AsiaState>) {
      const hit = raycaster.intersectObject(globe, false)[0];
      if (!hit) return;
      const local = globe.worldToLocal(hit.point.clone());
      const [lon, lat] = vec3ToLonLat(local);
      engine.pickAt3d?.(wrapLon(lon), lat, 'asia');
    },
    hover(raycaster) {
      return raycaster.intersectObject(globe, false).length > 0;
    },
    dispose() {
      earthTex.dispose();
      globe.geometry.dispose();
      (globe.material as THREE.Material).dispose();
      ural.geometry.dispose();
      suez.geometry.dispose();
      bering.geometry.dispose();
      tropic.geometry.dispose();
      bandMat.dispose();
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<AsiaState>((host) => buildWorld(host));