/**
 * `/savanna` 撒哈拉以南非洲地形 + 塞伦盖蒂角马迁徙微缩（Pattern B · Wave 2-C）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  AFRICA_BOX,
  DEFAULT_CAM,
  addWorldLights,
  africaHeight,
  buildLonLatTubeRegion,
  buildRegionTerrain,
  disposeObject3D,
  isDarkTheme,
  lonLatToXZ,
  numOf,
  boolOf,
  poseAtRegion,
  savannaGrassColor,
  strOf,
  worldLandMask,
  tagLonLatRegion,
  xzToLonLat,
} from './_helpersC';

export interface SavannaState extends BaseLab3DState {
  sceneMode?: string;
  sectionLat?: number;
  month?: number;
  play?: boolean;
  showMigration?: boolean;
  tradeLayer?: string;
}

const MIGRATION_MONTH_T: ReadonlyArray<number> = [0, 0.05, 0.15, 0.35, 0.55, 0.7, 0.85, 0.95, 0.88, 0.75, 0.5, 0.2];

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<SavannaState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#ffd8a0');
  const terrain = buildRegionTerrain(AFRICA_BOX, africaHeight, 'savanna');
  scene.add(terrain.root);
  const africaPos = terrain.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const africaCol = terrain.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
  const bandColor = new THREE.Color();
  for (let i = 0; i < africaPos.count; i += 1) {
    const { lon, lat } = xzToLonLat(AFRICA_BOX, africaPos.getX(i), africaPos.getZ(i));
    const land = worldLandMask(lon, lat);
    if (land < 0.42) continue;
    const fade = (e0: number, e1: number, v: number): number => {
      const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    // 只按纬度分带，再被海岸线裁切。赤道雨林、两侧草原、南北沙漠都跟着大陆轮廓走。
    const equator = 1 - fade(5, 12, Math.abs(lat));
    const desert = fade(15, 23, Math.abs(lat));
    const coast = fade(0.42, 0.68, land);
    bandColor.set('#c6a24a');
    bandColor.lerp(new THREE.Color('#1c6b38'), equator * coast);
    bandColor.lerp(new THREE.Color('#e6d7a4'), desert * (1 - equator));
    africaCol.setXYZ(i, bandColor.r, bandColor.g, bandColor.b);
  }
  africaCol.needsUpdate = true;

  const mapRoot = new THREE.Group();
  const serengetiRoot = new THREE.Group();
  scene.add(mapRoot, serengetiRoot);
  serengetiRoot.position.set(9, 0, -1);
  serengetiRoot.visible = false;

  const kili = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 1.8, 10),
    new THREE.MeshStandardMaterial({ color: '#e8f0f8', roughness: 0.75 }),
  );
  const { x: kx, z: kz } = lonLatToXZ(AFRICA_BOX, 37.35, -3.07);
  kili.position.set(kx, terrain.sampleY(37.35, -3.07) + 0.9, kz);
  mapRoot.add(kili);

  const riftTube = buildLonLatTubeRegion(
    AFRICA_BOX,
    [
      [36, -4],
      [36.2, -2],
      [36, 0],
      [35.8, 2],
      [36, 4],
      [36.5, 6],
    ],
    terrain.sampleY,
    { color: '#8a4030', radius: 0.05, emissive: '#602820', emissiveIntensity: 0.4 },
  );
  mapRoot.add(riftTube);

  const railPath: ReadonlyArray<readonly [number, number]> = [
    [39.28, -6.8],
    [37, -3],
    [35, 0],
    [32, 5],
    [30, 8],
  ];
  mapRoot.add(
    buildLonLatTubeRegion(AFRICA_BOX, railPath, terrain.sampleY, {
      color: '#d85040',
      radius: 0.035,
      emissive: '#a03020',
      emissiveIntensity: 0.55,
    }),
  );

  // 只在裂谷附近留一条窄剖面，避免整块大陆立成一面墙
  const slicePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 1.15),
    new THREE.MeshStandardMaterial({
      color: '#88b8d8',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  mapRoot.add(slicePlane);

  const field = new THREE.Group();
  serengetiRoot.add(field);
  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(8, 0.12, 6.5),
    new THREE.MeshStandardMaterial({ color: '#9a9048', roughness: 0.9 }),
  );
  ground.receiveShadow = true;
  field.add(ground);

  const grassMat = new THREE.MeshStandardMaterial({ color: savannaGrassColor(6), roughness: 0.88 });
  // 南北对称气候带：雨林—草原—沙漠，不再用方格草地
  const climateBands: ReadonlyArray<readonly [number, string]> = [
    [-2.4, '#c4a36a'],
    [-1.15, '#c6b24a'],
    [0, '#2f7a3a'],
    [1.15, '#c6b24a'],
    [2.4, '#c4a36a'],
  ];
  for (const [z, color] of climateBands) {
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(7.4, 0.06, 1.05),
      new THREE.MeshStandardMaterial({ color, roughness: 0.9 }),
    );
    band.position.set(0, 0.1, z);
    field.add(band);
  }

  const acacia = (px: number, pz: number): void => {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 0.7, 6),
      new THREE.MeshStandardMaterial({ color: '#6a5038' }),
    );
    trunk.position.set(px, 0.35, pz);
    field.add(trunk);
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#5a7a38' }),
    );
    crown.position.set(px, 0.85, pz);
    field.add(crown);
  };
  acacia(-2.2, 1.2);
  acacia(2.4, -1.8);
  acacia(0.5, 2);

  const pond = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.9, 0.03, 24),
    new THREE.MeshStandardMaterial({ color: '#4a88b0', roughness: 0.2, metalness: 0.15 }),
  );
  pond.position.set(-1.2, 0.08, -0.6);
  field.add(pond);

  const herd = new THREE.Group();
  field.add(herd);
  const ungulate = new THREE.Shape();
  ungulate.moveTo(0.64, 0.56);
  ungulate.lineTo(0.56, 0.68);
  ungulate.lineTo(0.44, 0.58);
  ungulate.quadraticCurveTo(0.12, 0.54, -0.3, 0.48);
  ungulate.lineTo(-0.5, 0.54);
  ungulate.lineTo(-0.4, 0.4);
  ungulate.lineTo(-0.36, 0);
  ungulate.lineTo(-0.26, 0);
  ungulate.lineTo(-0.28, 0.32);
  ungulate.lineTo(-0.06, 0.3);
  ungulate.lineTo(-0.02, 0);
  ungulate.lineTo(0.08, 0);
  ungulate.lineTo(0.06, 0.3);
  ungulate.lineTo(0.24, 0.32);
  ungulate.lineTo(0.22, 0);
  ungulate.lineTo(0.32, 0);
  ungulate.lineTo(0.36, 0.36);
  ungulate.lineTo(0.5, 0.48);
  ungulate.lineTo(0.66, 0.5);
  ungulate.closePath();
  const beastGeo = new THREE.ExtrudeGeometry(ungulate, { depth: 0.14, bevelEnabled: false, curveSegments: 6 });
  beastGeo.translate(0, 0, -0.07);
  const stripeCanvas = document.createElement('canvas');
  stripeCanvas.width = 128;
  stripeCanvas.height = 64;
  const stripeCtx = stripeCanvas.getContext('2d');
  if (stripeCtx) {
    stripeCtx.fillStyle = '#f3f0e8';
    stripeCtx.fillRect(0, 0, 128, 64);
    stripeCtx.fillStyle = '#1a1814';
    for (let x = 6; x < 128; x += 16) stripeCtx.fillRect(x, 0, 6, 64);
  }
  const stripeMap = new THREE.CanvasTexture(stripeCanvas);
  stripeMap.colorSpace = THREE.SRGBColorSpace;
  const zebraMat = new THREE.MeshBasicMaterial({ map: stripeMap });
  const gnuMat = new THREE.MeshBasicMaterial({ color: '#6b4428' });
  const quadruped = (striped: boolean): THREE.Group => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(beastGeo, striped ? zebraMat : gnuMat);
    body.scale.set(0.78, 0.78, 0.78);
    g.add(body);
    return g;
  };
  for (let i = 0; i < 8; i += 1) {
    const animal = quadruped(i % 2 === 1);
    animal.position.set(-2.4 + i * 0.72, 0.08, i % 2 === 0 ? 0.4 : -0.4);
    herd.add(animal);
  }
  const waterHole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 0.04, 16),
    new THREE.MeshStandardMaterial({ color: '#5088a8' }),
  );
  waterHole.position.set(1.8, 0.07, 0.4);
  field.add(waterHole);

  let themeDark = isDarkTheme();
  const labelVec = new THREE.Vector3();
  let migrateT = 0.35;
  let playPhase = 0;
  const resolveMode = (state: SavannaState, viewKey?: string): 'africa' | 'serengeti' => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'serengeti') return 'serengeti';
    if (v === 'africa' || v === 'rift') return 'africa';
    return strOf(state, 'sceneMode', 'africa') === 'serengeti' ? 'serengeti' : 'africa';
  };

  const definition: ThemedWorld3DDefinition<SavannaState> = {
    scene,
    exposure: 0.98,
    style: { bgTop: '#f0e4c8', bgBottom: '#faf5e8' },
    theme: { dark: { bgTop: '#1a1810', bgBottom: '#221e18', exposure: 0.72 } },
    cam: { ...DEFAULT_CAM, far: 90 },

    poseKey(state) {
      return `${resolveMode(state)}|${strOf(state, 'view', '')}`;
    },

    pose(state, viewKey) {
      const mode = resolveMode(state, viewKey);
      if (mode === 'serengeti') {
        return { target: new THREE.Vector3(9, 0.6, -1), az: 6, el: 16, dist: 12 };
      }
      if (viewKey === 'rift') {
        return poseAtRegion(AFRICA_BOX, 36.5, 0, terrain.sampleY, { az: -10, el: 38, dist: 16 });
      }
      return poseAtRegion(AFRICA_BOX, 20, 2, terrain.sampleY, { az: -20, el: 58, dist: 28 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }

      const mode = resolveMode(state);
      const inSerengeti = mode === 'serengeti';
      mapRoot.visible = !inSerengeti;
      serengetiRoot.visible = inSerengeti;
      // 微缩模式隐藏地形，否则非洲地形会把塞伦盖蒂小景埋掉（穿模）
      terrain.root.visible = !inSerengeti;

      const month = clampMonth(numOf(state, 'month', 6));
      grassMat.color.set(savannaGrassColor(month));

      const secLat = numOf(state, 'sectionLat', -2);
      const { z } = lonLatToXZ(AFRICA_BOX, 20, secLat);
      slicePlane.position.set(0, 0.9, z);
      slicePlane.visible = !inSerengeti && state.step === 0;

      const showMig = boolOf(state, 'showMigration', true);
      herd.visible = showMig && inSerengeti;

      if (inSerengeti && showMig) {
        const play = boolOf(state, 'play', false);
        if (play) playPhase += dt;
        const baseT = MIGRATION_MONTH_T[month - 1] ?? 0.5;
        migrateT = play ? (playPhase * 0.08) % 1 : baseT;
        const count = herd.children.length;
        herd.children.forEach((animal, i) => {
          const u = (migrateT + i / count) % 1;
          const x = -3.1 + u * 6.2;
          const savannaSide = i % 2 === 0 ? 0.85 : -0.85;
          animal.position.set(x, 0.1, savannaSide);
          animal.rotation.y = migrateT > 0.5 ? Math.PI : 0;
        });
      }

      const trade = strOf(state, 'tradeLayer', 'none');
      riftTube.visible = trade !== 'off';
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveMode(state);
      if (mode === 'serengeti') {
        const p = helper.scr(labelVec.set(9, 1.6, -1));
        if (p) {
          helper.tag(
            'sg',
            `塞伦盖蒂 · ${Math.round(numOf(state, 'month', 6))} 月`,
            p.x,
            p.y,
            { key: '#c06f17', size: 0.9, op: alpha },
          );
        }
        return;
      }
      tagLonLatRegion(helper, AFRICA_BOX, 'rift', '东非大裂谷', 36, 0, terrain.sampleY, { key: '#8a4030', size: 0.82, op: alpha });
      tagLonLatRegion(helper, AFRICA_BOX, 'kili', '乞力马扎罗', 37.35, -3.07, terrain.sampleY, { key: '#e8f0f8', size: 0.78, op: alpha }, 1.2);
      tagLonLatRegion(helper, AFRICA_BOX, 'rail', '蒙内铁路', 39, -4, terrain.sampleY, { key: '#d85040', size: 0.75, op: alpha });
    },

    pick(raycaster, state, engine: LabEngine3DBridge<SavannaState>) {
      if (resolveMode(state) !== 'africa') return;
      const hit = raycaster.intersectObject(terrain.mesh, false)[0];
      if (!hit) return;
      const lp = hit.point.clone();
      terrain.root.worldToLocal(lp);
      const lon = AFRICA_BOX.lon0 + ((lp.x / AFRICA_BOX.worldW) + 0.5) * (AFRICA_BOX.lon1 - AFRICA_BOX.lon0);
      const lat = AFRICA_BOX.lat0 + (0.5 - lp.z / AFRICA_BOX.worldD) * (AFRICA_BOX.lat1 - AFRICA_BOX.lat0);
      engine.patchState?.({ sectionLat: Math.round(lat * 10) / 10 });
    },

    dispose() {
      terrain.dispose();
      disposeObject3D(mapRoot);
      disposeObject3D(serengetiRoot);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

function clampMonth(m: number): number {
  return Math.max(1, Math.min(12, Math.round(m)));
}

const module = createWorldSceneModule<SavannaState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;