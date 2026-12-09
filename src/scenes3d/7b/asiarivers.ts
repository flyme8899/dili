/**
 * `/asiarivers` 亚洲河流与季风沙盘（Pattern B）。
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  ASIA_D,
  ASIA_W,
  SANDBOX_CAM,
  addSandboxLights,
  applySandboxTheme,
  boolOf,
  createAsiaTerrain,
  createBasePlate,
  createOceanPlane,
  defaultAsiaPose,
  elevToY,
  isDarkTheme,
  latToZ,
  lonToX,
  numOf,
  strOf,
  xToLon,
  zToLat,
  asiaElevM,
} from './_helpersA';

export interface AsiariversState extends BaseLab3DState {
  sliceAxis?: string;
  slicePos?: number;
  pourPoint?: { lon: number; lat: number } | null;
  month?: number;
  showRivers?: boolean;
  climateOverlay?: boolean;
}

const RIVERS: ReadonlyArray<{ key: string; name: string; pts: ReadonlyArray<readonly [number, number]> }> = [
  {
    key: 'yangtze',
    name: '长江',
    pts: [[90, 33], [98, 30], [104, 29], [110, 30], [118, 32], [121, 31]],
  },
  {
    key: 'yellow',
    name: '黄河',
    pts: [[96, 35], [102, 36], [108, 35], [112, 34], [118, 37]],
  },
  {
    key: 'ganges',
    name: '恒河',
    pts: [[82, 30], [84, 27], [88, 24], [90, 22]],
  },
  {
    key: 'indus',
    name: '印度河',
    pts: [[76, 36], [72, 32], [70, 28], [68, 24]],
  },
  {
    key: 'lena',
    name: '勒拿河',
    pts: [[110, 55], [118, 60], [125, 65], [130, 70]],
  },
  {
    key: 'ob',
    name: '鄂毕河',
    pts: [[88, 52], [75, 58], [70, 62], [68, 66]],
  },
];

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<AsiariversState> {
  const scene = new THREE.Scene();
  const sun = addSandboxLights(scene);
  scene.add(createBasePlate());
  scene.add(createOceanPlane());
  const terrain = createAsiaTerrain(168);
  scene.add(terrain.mesh);

  const riverGroup = new THREE.Group();
  scene.add(riverGroup);
  const riverMeshes: THREE.Line[] = [];
  for (const r of RIVERS) {
    const pts = r.pts.map(([lon, lat]) => new THREE.Vector3(lonToX(lon), terrain.sampleY(lon, lat) + 0.06, latToZ(lat)));
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: '#2b67a3', transparent: true, opacity: 0.88 }),
    );
    riverGroup.add(line);
    riverMeshes.push(line);
  }

  // 剖切面：竖直切墙。纬线剖面沿东西向（X）展开，经线剖面沿南北向（Z）展开
  const slicePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(ASIA_W + 2, 4),
    new THREE.MeshBasicMaterial({
      color: '#ffeecc',
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  slicePlane.visible = false;
  scene.add(slicePlane);

  const pourPts: THREE.Points[] = [];
  const POUR_N = 120;
  const pourGeo = new THREE.BufferGeometry();
  const pourPos = new Float32Array(POUR_N * 3);
  pourGeo.setAttribute('position', new THREE.BufferAttribute(pourPos, 3));
  const pourMat = new THREE.PointsMaterial({ color: '#4a9ee8', size: 0.12, transparent: true, opacity: 0.85 });
  const pour = new THREE.Points(pourGeo, pourMat);
  pour.visible = false;
  scene.add(pour);

  let pourOrigin: { lon: number; lat: number } | null = null;
  let pourT = 0;

  const ribbons: THREE.Line[] = [];
  for (let i = 0; i < 100; i += 1) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(24 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#3aa88a', transparent: true, opacity: 0.5 }));
    ribbons.push(line);
    scene.add(line);
  }

  let themeDark = isDarkTheme();
  const labelVec = new THREE.Vector3();

  return {
    scene,
    exposure: 0.94,
    style: { bgTop: '#d4e4f0', bgBottom: '#efe8dc' },
    theme: { dark: { bgTop: '#0f141c', bgBottom: '#182028', exposure: 0.82 } },
    cam: SANDBOX_CAM,
    poseKey: (s) => `${s.view}|${strOf(s, 'sliceAxis', 'lat')}`,
    pose: (state, view) => defaultAsiaPose(view || state.view || 'overview'),
    update(state, dt, elapsed) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        applySandboxTheme(scene, dark, { sun });
      }

      const axis = strOf(state, 'sliceAxis', 'lat');
      const pos = numOf(state, 'slicePos', axis === 'lon' ? 80 : 30);
      slicePlane.visible = state.view === 'slice';
      if (slicePlane.visible) {
        // 以前 rotation 写反：纬线剖面（沿 X 展开）被转成了沿 Z，经线剖面反之
        const alongX = axis === 'lat';
        slicePlane.rotation.y = alongX ? 0 : Math.PI / 2;
        slicePlane.scale.set(alongX ? 1 : (ASIA_D + 2) / (ASIA_W + 2), 1, 1);
        const x = alongX ? 0 : lonToX(pos);
        const z = alongX ? latToZ(pos) : 0;
        slicePlane.position.set(x, 1.2, z);
      }

      riverGroup.visible = boolOf(state, 'showRivers', true);
      const month = numOf(state, 'month', 7);
      const summer = month >= 4 && month <= 9;
      const step = numOf(state, 'step', 0);
      const climateOverlay = boolOf(state, 'climateOverlay', false);
      const ribbonsOn = state.view === 'monsoon' || step === 3 || climateOverlay;
      for (const line of ribbons) {
        line.visible = ribbonsOn;
        (line.material as THREE.LineBasicMaterial).color.set(summer ? '#3aa88a' : '#4a7db8');
      }
      let ri = 0;
      for (const line of ribbons) {
        if (!line.visible) continue;
        const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        let lon = 75 + (ri % 12) * 4 + Math.sin(elapsed * 0.35 + ri) * 0.15;
        let lat = (summer ? 8 + (ri % 8) : 42 - (ri % 10)) + Math.cos(elapsed * 0.28 + ri * 0.4) * 0.1;
        for (let s = 0; s < 24; s += 1) {
          const phase = elapsed * (summer ? 0.55 : -0.4) + s * 0.12 + ri;
          posAttr.setXYZ(
            s,
            lonToX(lon + Math.sin(phase) * 0.25),
            terrain.sampleY(lon, lat) + 0.4 + Math.sin(phase * 1.3) * 0.05,
            latToZ(lat + Math.cos(phase) * 0.2),
          );
          lon += summer ? 0.35 : -0.2;
          lat += summer ? 0.45 : -0.5;
        }
        posAttr.needsUpdate = true;
        ri += 1;
      }

      const pp = state.pourPoint as { lon?: number; lat?: number } | null | undefined;
      if (pp && typeof pp.lon === 'number' && typeof pp.lat === 'number') {
        pourOrigin = { lon: pp.lon, lat: pp.lat };
        pour.visible = true;
      } else if (pp === null) {
        pourOrigin = null;
        pour.visible = false;
      }
      if (pourOrigin && pour.visible) {
        pourT += dt;
        for (let i = 0; i < POUR_N; i += 1) {
          const ang = (i / POUR_N) * Math.PI * 2 + pourT;
          const dist = (pourT * 2 + i * 0.05) % 8;
          const lon = pourOrigin.lon + Math.cos(ang) * dist * 0.8;
          const lat = pourOrigin.lat + Math.sin(ang) * dist * 0.6;
          const y = terrain.sampleY(lon, lat) + 0.1 + Math.max(0, 0.5 - dist * 0.08);
          pourPos[i * 3] = lonToX(lon);
          pourPos[i * 3 + 1] = y;
          pourPos[i * 3 + 2] = latToZ(lat);
        }
        pourGeo.attributes.position.needsUpdate = true;
      } else {
        pour.visible = false;
      }
    },
    labels(helper, state, alpha) {
      helper.hand('hilo', '中部高、四周低 · 江河放射奔流', helper.VW * 0.5, helper.VH * 0.06, {
        color: '#2b67a3',
        size: 0.86,
        op: alpha,
      });
      if (state.view === 'monsoon' || numOf(state, 'month', 7) >= 4) {
        const m = numOf(state, 'month', 7);
        helper.tag('wind', m >= 4 && m <= 9 ? '夏季风 · 西南季风' : '冬季风 · 东北季风', helper.VW * 0.5, helper.VH * 0.93, {
          key: m >= 4 && m <= 9 ? '#2b8f6e' : '#4a7db8',
          op: alpha,
        });
      }
      const tibet = helper.scr(labelVec.set(lonToX(88), elevToY(4500) + 0.3, latToZ(32)));
      if (tibet) helper.tag('tp', '青藏高原', tibet.x, tibet.y, { op: alpha, size: 0.82 });
    },
    pick(raycaster, state, engine: LabEngine3DBridge<AsiariversState>) {
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const lon = xToLon(hit.point.x);
      const lat = zToLat(hit.point.z);
      if (asiaElevM(lon, lat) > 1200) {
        engine.pickAt3d?.(lon, lat, 'pour');
      } else {
        engine.pickAt3d?.(lon, lat, 'terrain');
      }
    },
    hover(raycaster) {
      return raycaster.intersectObject(terrain.mesh, false).length > 0;
    },
    dispose() {
      terrain.dispose();
      pourGeo.dispose();
      pourMat.dispose();
      for (const line of riverMeshes) {
        line.geometry.dispose();
        (line.material as THREE.Material).dispose();
      }
      for (const line of ribbons) {
        line.geometry.dispose();
        (line.material as THREE.Material).dispose();
      }
      slicePlane.geometry.dispose();
      (slicePlane.material as THREE.Material).dispose();
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<AsiariversState>((host) => buildWorld(host));