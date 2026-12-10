/**
 * `/japan` 日本列岛 · 俯冲带 · 震源与工业带（Pattern B · Wave 2-B）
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
  JAPAN_REG,
  REGION_CAM,
  addRegionalLights,
  boolOf,
  buildRegionalArc,
  buildRegionalTerrain,
  clamp,
  disposeMeshes,
  japanElevM,
  japanLandMask,
  latClipConstant,
  lonLatToXZ,
  numOf,
  poseAtRegion,
  strOf,
  tagAt,
  xzToLonLat,
} from './_helpersB';

export interface JapanState extends BaseLab3DState {
  sectionLat?: number;
  subductProgress?: number;
  showQuakes?: boolean;
  resourceType?: string;
}

const QUAKES: ReadonlyArray<readonly [number, number, number]> = [
  [142.4, 38.1, 24],
  [141.2, 38.2, 18],
  [139.7, 35.7, 45],
  [138.5, 36.2, 32],
  [137.8, 34.5, 12],
  [136.2, 34.7, 38],
  [135.2, 33.5, 28],
  [133.8, 34.8, 55],
  [131.2, 33.2, 15],
  [129.0, 32.8, 22],
];

function buildWorld(host: WorldHostContext): ThemedWorld3DDefinition<JapanState> {
  const scene = new THREE.Scene();
  const { key: sun, applyTheme } = addRegionalLights(scene, '#cfe8ff');

  const terrain = buildRegionalTerrain(JAPAN_REG, japanElevM, japanLandMask, 'coastal');
  scene.add(terrain.root);

  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  terrain.material.clippingPlanes = [clipPlane];
  terrain.material.clipShadows = true;

  // 富士山锥
  const fuji = new THREE.Mesh(
    new THREE.ConeGeometry(0.35, 1.4, 16),
    new THREE.MeshStandardMaterial({ color: '#8a9aaa', roughness: 0.85, emissive: '#4a3038', emissiveIntensity: 0.08 }),
  );
  const fujiPos = lonLatToXZ(JAPAN_REG, 138.7, 35.36);
  const tokyo = lonLatToXZ(JAPAN_REG, 139.7, 35.7);
  const tpos = terrain.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  let fujiX = tokyo.x;
  let fujiZ = tokyo.z;
  let fujiY = terrain.sampleY(138.7, 35.36);
  let fujiLon = 138.73;
  let fujiLat = 35.36;
  let bestY = -1e9;
  for (let i = 0; i < tpos.count; i += 1) {
    const x = tpos.getX(i);
    const y = tpos.getY(i);
    const z = tpos.getZ(i);
    const { lon, lat } = xzToLonLat(JAPAN_REG, x, z);
    if (lon < 138.35 || lon > 139.05 || lat < 35.1 || lat > 35.6) continue;
    if (y > bestY) {
      bestY = y;
      fujiX = x;
      fujiZ = z;
      fujiY = y;
      fujiLon = lon;
      fujiLat = lat;
    }
  }
  fuji.position.set(fujiX, Math.max(fujiY, 0.12) + 0.02, fujiZ);
  fuji.scale.set(2.1, 2.4, 2.1);
  fuji.userData.fujiLon = fujiLon;
  fuji.userData.fujiLat = fujiLat;
  const fujiSnow = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.32, 12),
    new THREE.MeshStandardMaterial({ color: '#f4f7fb', roughness: 0.45 }),
  );
  fujiSnow.position.y = 0.62;
  fuji.add(fujiSnow);
  scene.add(fuji);

  // 俯冲板块剖面（东海岸下）
  const subductGroup = new THREE.Group();
  scene.add(subductGroup);
  const pacific = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.22, 5.5),
    new THREE.MeshStandardMaterial({ color: '#3a5878', emissive: '#1a2848', emissiveIntensity: 0.35, roughness: 0.7 }),
  );
  pacific.position.set(fujiPos.x + 2.2, -0.9, fujiPos.z);
  // 太平洋板块向西（-X）俯冲到日本列岛之下：必须绕 Z 轴倾斜，
  // 旧写法 rotation.x 是绕东西向轴倾斜，板块变成南北向下沉
  pacific.rotation.z = 0.55;
  subductGroup.add(pacific);
  const mantle = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 1.8, 0.35),
    new THREE.MeshStandardMaterial({ color: '#e85828', emissive: '#c83818', emissiveIntensity: 0.9 }),
  );
  mantle.position.set(fujiPos.x + 0.5, 0.4, fujiPos.z);
  subductGroup.add(mantle);

  // 海沟深蓝条
  const trench = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 0.08, 9),
    new THREE.MeshStandardMaterial({ color: '#1a4878', roughness: 0.3, metalness: 0.25 }),
  );
  trench.position.set(tokyo.x + 0.85, Math.max(terrain.sampleY(139.7, 35.7), 0) - 0.35, tokyo.z);
  trench.scale.set(1, 1, 0.45);
  scene.add(trench);

  // 震源散点
  const quakeGeo = new THREE.BufferGeometry();
  const qCount = QUAKES.length;
  const qPos = new Float32Array(qCount * 3);
  quakeGeo.setAttribute('position', new THREE.BufferAttribute(qPos, 3));
  const quakePts = new THREE.Points(
    quakeGeo,
    new THREE.PointsMaterial({ color: '#ff8844', size: 0.22, transparent: true, opacity: 0.85 }),
  );
  scene.add(quakePts);
  for (let i = 0; i < qCount; i += 1) {
    const [lon, lat, depth] = QUAKES[i];
    const { x, z } = lonLatToXZ(JAPAN_REG, lon, lat);
    qPos[i * 3] = x;
    qPos[i * 3 + 1] = terrain.sampleY(lon, lat) + 0.1 - depth * 0.008;
    qPos[i * 3 + 2] = z;
  }

  // 沿海工业灯带
  const industryPts: THREE.Vector3[] = [];
  for (let lon = 129; lon <= 141; lon += 0.35) {
    const lat = 34.2 + Math.sin(lon * 0.4) * 0.8;
    if (japanLandMask(lon, lat) < 0.5) continue;
    const { x, z } = lonLatToXZ(JAPAN_REG, lon, lat);
    industryPts.push(new THREE.Vector3(x, terrain.sampleY(lon, lat) + 0.12, z));
  }
  const indGeo = new THREE.BufferGeometry().setFromPoints(industryPts);
  const industryLine = new THREE.Line(
    indGeo,
    new THREE.LineBasicMaterial({ color: '#ffd080', transparent: true, opacity: 0.85 }),
  );
  scene.add(industryLine);

  const resourceGroup = new THREE.Group();
  scene.add(resourceGroup);
  const arcs: THREE.Mesh[] = [];
  const routes: Record<string, ReadonlyArray<readonly [number, number]>> = {
    oil: [
      [125.5, 30.8],
      [138, 34],
    ],
    gas: [
      [125.6, 33.2],
      [135, 33],
    ],
    coal: [
      [125.8, 35.5],
      [132, 33],
    ],
    iron: [
      [139, 30.5],
      [138, 35],
    ],
  };
  for (const [key, path] of Object.entries(routes)) {
    const arc = buildRegionalArc(JAPAN_REG, path[0], path[path.length - 1], terrain.sampleY, '#58a8e8', 2.8);
    arc.name = `route-${key}`;
    resourceGroup.add(arc);
    arcs.push(arc);
  }

  const disposables: THREE.Object3D[] = [fuji, pacific, mantle, trench, quakePts, industryLine, ...arcs];

  return {
    scene,
    exposure: 0.94,
    style: { bgTop: '#c8dce8', bgBottom: '#f0ebe4' },
    theme: { dark: { bgTop: '#0c141c', bgBottom: '#182028', exposure: 0.78 } },
    cam: REGION_CAM,
    poseKey: (s) => `${s.view ?? 'islands'}`,
    pose(state, view) {
      const v = view || strOf(state, 'view', 'islands');
      if (v === 'subduction') return poseAtRegion(JAPAN_REG, 139.2, 37.5, terrain.sampleY, { az: -15, el: 22, dist: 12 });
      if (v === 'industry') return poseAtRegion(JAPAN_REG, 135.5, 34.5, terrain.sampleY, { az: -55, el: 38, dist: 16 });
      return poseAtRegion(JAPAN_REG, 137.5, 37, terrain.sampleY, { az: -38, el: 48, dist: 20 });
    },
    update(state, _dt, elapsed) {
      applyTheme(isDarkThemeLocal());
      const sectionLat = numOf(state, 'sectionLat', 38);
      clipPlane.constant = latClipConstant(JAPAN_REG, sectionLat) + 0.02;
      // 仅「俯冲剖面」视角开局部剖剪并隐藏遮挡切口的托盘（首帧 step 0 不应误裁半个日本）
      const section = strOf(state, 'view', 'islands') === 'subduction';
      host.renderer.localClippingEnabled = section;
      terrain.tray.visible = !section;

      const prog = clamp(numOf(state, 'subductProgress', 0.35), 0, 1);
      // 全景也要看见俯冲：板块在岛弧东侧下插，剖面步只是把切口剖开
      subductGroup.visible = section;
      trench.visible = section;
      subductGroup.position.y = -0.4 + prog * 0.5;
      (mantle.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5 + prog * 0.6;

      const showQ = boolOf(state, 'showQuakes', true);
      quakePts.visible = showQ;
      (quakePts.material as THREE.PointsMaterial).opacity = 0.55 + 0.35 * Math.sin(elapsed * 3);

      const res = strOf(state, 'resourceType', 'oil');
      for (const arc of arcs) arc.visible = arc.name === `route-${res}` || res === 'all';

      fuji.rotation.y = elapsed * 0.08;
    },
    labels(helper: World3DLabelHelper, state, alpha) {
      const prog = numOf(state, 'subductProgress', 0.35);
      helper.hand(
        'title',
        prog > 0.4 ? '太平洋板块俯冲 · 地震火山带' : '日本列岛 · 多火山地震的岛国',
        helper.VW * 0.5,
        helper.VH * 0.06,
        { color: '#c06f17', size: 0.88, op: alpha },
      );
      tagAt(
        helper,
        JAPAN_REG,
        'fuji',
        '富士山',
        typeof fuji.userData.fujiLon === 'number' ? fuji.userData.fujiLon : 138.73,
        typeof fuji.userData.fujiLat === 'number' ? fuji.userData.fujiLat : 35.36,
        terrain.sampleY,
        { op: alpha, size: 0.82 },
      );
      tagAt(helper, JAPAN_REG, 'trench', '日本海沟', 143.5, 38, terrain.sampleY, { op: alpha * 0.9, size: 0.78 });
      for (const [id, name, lon, lat] of [
        ['tk', '东京', 139.7, 35.7],
        ['os', '大阪', 135.5, 34.7],
        ['sp', '札幌', 141.3, 43.1],
      ] as const) {
        tagAt(helper, JAPAN_REG, id, name, lon, lat, terrain.sampleY, { op: alpha * 0.85, size: 0.76 });
      }
    },
    pick(raycaster, _state, engine: LabEngine3DBridge<JapanState>) {
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const { lon, lat } = xzToLonLat(JAPAN_REG, hit.point.x, hit.point.z);
      engine.pickAt3d?.(lon, lat, 'japan');
    },
    hover(raycaster) {
      return raycaster.intersectObject(terrain.mesh, false).length > 0;
    },
    dispose() {
      host.renderer.localClippingEnabled = false;
      terrain.dispose();
      quakeGeo.dispose();
      (quakePts.material as THREE.Material).dispose();
      indGeo.dispose();
      (industryLine.material as THREE.Material).dispose();
      disposeMeshes(...disposables);
      releaseWorldResources(scene);
    },
  };
}

function isDarkThemeLocal(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
}

export default createWorldSceneModule<JapanState>(buildWorld);