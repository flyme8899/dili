/**
 * `/westeurope` 欧洲西部地形 · 西风暖流 · 乳畜业与地标（Pattern B · Wave 2-B）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DLabelHelper } from '@/contracts/scene3d';
import {
  createWorldSceneModule,
  releaseWorldResources,
  type ThemedWorld3DDefinition,
  type WorldHostContext,
} from '@/components/three/worldHost';
import {
  WEUROPE_REG,
  REGION_CAM,
  addRegionalLights,
  buildRegionalTerrain,
  buildRegionalTube,
  clamp,
  disposeMeshes,
  lonClipConstant,
  lonLatToXZ,
  numOf,
  poseAtRegion,
  strOf,
  tagAt,
  westEuropeElevM,
  westEuropeLandMask,
  xzToLonLat,
} from './_helpersB';

export interface WestEuropeState extends BaseLab3DState {
  sectionLon?: number;
  westerlyStrength?: number;
  subregion?: string;
  agriMode?: string;
  landmarkId?: string;
}

const LANDMARKS: Record<string, { name: string; lon: number; lat: number }> = {
  fjord: { name: '挪威峡湾', lon: 6.5, lat: 62 },
  alps: { name: '阿尔卑斯', lon: 9, lat: 46.5 },
  louvre: { name: '卢浮宫', lon: 2.3, lat: 48.86 },
  colosseum: { name: '罗马斗兽场', lon: 12.5, lat: 41.9 },
  train: { name: '中欧班列终点', lon: 13.4, lat: 52.5 },
};

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<WestEuropeState> {
  const scene = new THREE.Scene();
  const { applyTheme } = addRegionalLights(scene, '#f0f4ff');

  const terrain = buildRegionalTerrain(WEUROPE_REG, westEuropeElevM, westEuropeLandMask, 'lush');
  scene.add(terrain.root);

  const clipPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
  terrain.material.clippingPlanes = [clipPlane];
  const agriGreen = new THREE.Color('#4a8848');
  const agriGold = new THREE.Color('#b8a040');

  const gulfStream = buildRegionalTube(
    WEUROPE_REG,
    [
      [-11.8, 46],
      [-6, 50],
      [-2, 53],
      [2, 56],
      [6, 61],
    ],
    terrain.sampleY,
    { color: '#d84848', radius: 0.04, emissive: '#b82828', emissiveIntensity: 0.55 },
    0.08,
  );
  scene.add(gulfStream);

  const WIND_N = 120;
  const windPos = new Float32Array(WIND_N * 3);
  const windGeo = new THREE.BufferGeometry();
  windGeo.setAttribute('position', new THREE.BufferAttribute(windPos, 3));
  const windPts = new THREE.Points(
    windGeo,
    new THREE.PointsMaterial({ color: '#88b8e8', size: 0.12, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  scene.add(windPts);

  const pasture = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 3.5, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#6a9a48', roughness: 0.95, side: THREE.DoubleSide }),
  );
  const pastPos = lonLatToXZ(WEUROPE_REG, 5, 52);
  pasture.rotation.x = -Math.PI / 2;
  pasture.position.set(pastPos.x, terrain.sampleY(5, 52) + 0.04, pastPos.z);
  scene.add(pasture);

  const cows: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i += 1) {
    const cow = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.14, 0.1),
      new THREE.MeshStandardMaterial({ color: '#f0ece8', roughness: 0.85 }),
    );
    cow.position.set(pastPos.x - 1.5 + (i % 4) * 0.7, terrain.sampleY(5, 52) + 0.1, pastPos.z - 0.8 + Math.floor(i / 4) * 0.6);
    scene.add(cow);
    cows.push(cow);
  }

  const landmarkGroup = new THREE.Group();
  scene.add(landmarkGroup);
  const landmarkMeshes: THREE.Mesh[] = [];
  for (const [key, lm] of Object.entries(LANDMARKS)) {
    const { x, z } = lonLatToXZ(WEUROPE_REG, lm.lon, lm.lat);
    const mesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, key === 'alps' ? 0.55 : 0.28, 6),
      new THREE.MeshStandardMaterial({
        color: key === 'fjord' ? '#5a8898' : '#b8a888',
        emissive: '#c87818',
        emissiveIntensity: 0.25,
      }),
    );
    mesh.position.set(x, terrain.sampleY(lm.lon, lm.lat) + 0.2, z);
    mesh.name = key;
    landmarkGroup.add(mesh);
    landmarkMeshes.push(mesh);
  }

  /**
   * 视角 vs 选中地标的优先级（同 language / settlement）：
   * viewSeq 递增（用户或 2D 显式 setView）→ 视角优先；landmarkId 自身变化 → 地标机位优先。
   */
  let lockViewSeq: number | undefined;
  let lockLandmark: string | undefined;
  let viewWins = false;
  const syncViewPriority = (state: WestEuropeState): void => {
    const lm = strOf(state, 'landmarkId', '');
    if (lm !== lockLandmark) {
      lockLandmark = lm;
      viewWins = false;
    }
    if (state.viewSeq !== lockViewSeq) {
      lockViewSeq = state.viewSeq;
      viewWins = true;
    }
  };

  return {
    scene,
    exposure: 0.94,
    style: { bgTop: '#d0dce8', bgBottom: '#f0ebe8' },
    theme: { dark: { bgTop: '#101418', bgBottom: '#1a2028', exposure: 0.78 } },
    cam: REGION_CAM,
    poseKey: (s) => `${strOf(s, 'landmarkId', '')}|${s.view ?? 'overview'}`,
    pose(state, view) {
      const v = view || strOf(state, 'view', 'overview');
      const lm = strOf(state, 'landmarkId', '');
      // 选中地标只在用户没有显式切视角时接管机位（同 language / settlement 的修复）
      if (lm && LANDMARKS[lm] && !viewWins) {
        const L = LANDMARKS[lm];
        return poseAtRegion(WEUROPE_REG, L.lon, L.lat, terrain.sampleY, { az: -30, el: 32, dist: 10 });
      }
      if (v === 'slice') return poseAtRegion(WEUROPE_REG, 8, 50, terrain.sampleY, { az: 0, el: 28, dist: 18 });
      if (v === 'alps') return poseAtRegion(WEUROPE_REG, 9, 46.5, terrain.sampleY, { az: -45, el: 38, dist: 12 });
      if (v === 'fjord') return poseAtRegion(WEUROPE_REG, 6.5, 62, terrain.sampleY, { az: 15, el: 42, dist: 14 });
      return poseAtRegion(WEUROPE_REG, 8, 52, terrain.sampleY, { az: -28, el: 48, dist: 24 });
    },
    update(state, _dt, elapsed) {
      applyTheme(document.documentElement.dataset.theme === 'dark');
      clipPlane.constant = -lonClipConstant(WEUROPE_REG, numOf(state, 'sectionLon', 5));
      // 只在「经线剖面」视角开剖剪并隐藏遮挡切口的托盘（worldHost 挂载时会复位 localClippingEnabled）
      const slicing = strOf(state, 'view', 'overview') === 'slice';
      host.renderer.localClippingEnabled = slicing;
      terrain.tray.visible = !slicing;
      syncViewPriority(state);

      const west = clamp(numOf(state, 'westerlyStrength', 0.85), 0, 1.5);
      (gulfStream.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.25 + west * 0.55;

      for (let i = 0; i < WIND_N; i += 1) {
        const phase = elapsed * (0.8 + west * 0.6) + i * 0.12;
        const lon = -10 + ((phase * 4 + i * 3) % 28);
        const lat = 48 + Math.sin(phase) * 8;
        const { x, z } = lonLatToXZ(WEUROPE_REG, lon, lat);
        windPos[i * 3] = x + west * 0.4;
        windPos[i * 3 + 1] = 1.2 + (i % 5) * 0.05;
        windPos[i * 3 + 2] = z + Math.cos(phase) * 0.3;
      }
      windGeo.attributes.position.needsUpdate = true;
      (windPts.material as THREE.PointsMaterial).opacity = 0.25 + west * 0.45;

      const agri = strOf(state, 'agriMode', 'dairy');
      (pasture.material as THREE.MeshStandardMaterial).color.copy(agriGold).lerp(agriGreen, west * (agri === 'dairy' ? 1 : 0.5));
      pasture.visible = agri === 'dairy' || agri === 'mixed';

      const sub = strOf(state, 'subregion', 'all');
      const highlight =
        sub === 'north'
          ? (lon: number, lat: number) => lat > 55
          : sub === 'south'
            ? (lon: number, lat: number) => lat < 46
            : sub === 'central'
              ? (lon: number, lat: number) => lat >= 46 && lat <= 55 && lon > 5 && lon < 16
              : () => true;

      const sel = strOf(state, 'landmarkId', '');
      for (const m of landmarkMeshes) {
        m.visible = !sel || m.name === sel;
        const lm = LANDMARKS[m.name];
        m.scale.setScalar(highlight(lm.lon, lm.lat) ? 1 : 0.55);
        (m.material as THREE.MeshStandardMaterial).emissiveIntensity = m.name === sel ? 0.85 : 0.25;
      }

      for (const c of cows) c.position.y = terrain.sampleY(5, 52) + 0.1 + Math.sin(elapsed + c.position.x) * 0.02;
    },
    labels(helper: World3DLabelHelper, state, alpha) {
      const west = numOf(state, 'westerlyStrength', 0.85);
      helper.hand(
        'title',
        `西风 ${(west * 100).toFixed(0)}% · 北大西洋暖流`,
        helper.VW * 0.5,
        helper.VH * 0.06,
        { color: '#3a68a8', size: 0.88, op: alpha },
      );
      tagAt(helper, WEUROPE_REG, 'lon', '伦敦', 0, 51.5, terrain.sampleY, { op: alpha, size: 0.8 });
      tagAt(helper, WEUROPE_REG, 'par', '巴黎', 2.3, 48.9, terrain.sampleY, { op: alpha, size: 0.8 });
      tagAt(helper, WEUROPE_REG, 'ber', '柏林', 13.4, 52.5, terrain.sampleY, { op: alpha, size: 0.78 });
      const lm = strOf(state, 'landmarkId', '');
      if (lm && LANDMARKS[lm]) {
        const L = LANDMARKS[lm];
        tagAt(helper, WEUROPE_REG, 'lm', L.name, L.lon, L.lat, terrain.sampleY, { op: alpha, key: '#c87818', size: 0.85 });
      }
    },
    pick(raycaster, state, engine: LabEngine3DBridge<WestEuropeState>) {
      const lmHit = raycaster.intersectObjects(landmarkMeshes, false)[0];
      if (lmHit?.object.name) {
        engine.pickAt3d?.(0, 0, lmHit.object.name);
        return;
      }
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const { lon, lat } = xzToLonLat(WEUROPE_REG, hit.point.x, hit.point.z);
      engine.pickAt3d?.(lon, lat, 'westeurope');
    },
    hover(raycaster) {
      return (
        raycaster.intersectObject(terrain.mesh, false).length > 0 ||
        raycaster.intersectObjects(landmarkMeshes, false).length > 0
      );
    },
    dispose() {
      host.renderer.localClippingEnabled = false;
      terrain.dispose();
      gulfStream.geometry.dispose();
      (gulfStream.material as THREE.Material).dispose();
      windGeo.dispose();
      (windPts.material as THREE.Material).dispose();
      pasture.geometry.dispose();
      (pasture.material as THREE.Material).dispose();
      disposeMeshes(...cows, ...landmarkMeshes);
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<WestEuropeState>(buildWorld);