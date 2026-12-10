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

function africaLandTexture(): THREE.DataTexture {
  const { lon0, lon1, lat0, lat1 } = AFRICA_BOX;
  const width = 420;
  const height = 280;
  const data = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const lat = lat0 + ((row + 0.5) / height) * (lat1 - lat0);
    for (let col = 0; col < width; col += 1) {
      const lon = lon0 + ((col + 0.5) / width) * (lon1 - lon0);
      const index = (row * width + col) * 4;
      data[index] = Math.round(worldLandMask(lon, lat) * 255);
      data[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  texture.flipY = false;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  texture.userData.shared = true;
  return texture;
}

/** 气候色按片元纬度铺到海岸线像素，避免顶点网格把雨林东缘切成直线。 */
function paintSavannaClimate(mesh: THREE.Mesh, box: { lat0: number; lat1: number }): void {
  const material = mesh.material as THREE.MeshStandardMaterial;
  const landMap = africaLandTexture();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAfrica = { value: landMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vLandUv;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvLandUv = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform sampler2D uAfrica;\nvarying vec2 vLandUv;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float land = texture2D(uAfrica, vLandUv).r;
  float lat = mix(${box.lat0.toFixed(1)}, ${box.lat1.toFixed(1)}, vLandUv.y);
  float eq = 1.0 - smoothstep(6.0, 14.0, abs(lat));
  float desert = smoothstep(16.0, 26.0, abs(lat));
  if (land > 0.22) {
    vec3 col = vec3(0.776, 0.635, 0.290);
    col = mix(col, vec3(0.110, 0.420, 0.220), eq);
    col = mix(col, vec3(0.902, 0.843, 0.643), desert * (1.0 - eq));
    diffuseColor.rgb = col;
  }
}`,
      );
  };
  material.customProgramCacheKey = () => 'savanna-climate-edge';
}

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
    if (africaHeight(lon, lat) <= -20) continue;
    const land = worldLandMask(lon, lat);
    const fade = (e0: number, e1: number, v: number): number => {
      const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    // 赤道雨林铺到同一套海岸线上，不再在内陆留一条竖直切边。
    const equator = 1 - fade(6, 14, Math.abs(lat));
    const desert = fade(16, 26, Math.abs(lat));
    const shore = fade(0.02, 0.22, land);
    bandColor.set('#c6a24a');
    bandColor.lerp(new THREE.Color('#1c6b38'), equator * shore);
    bandColor.lerp(new THREE.Color('#e6d7a4'), desert * (1 - equator));
    africaCol.setXYZ(i, bandColor.r, bandColor.g, bandColor.b);
  }
  africaCol.needsUpdate = true;
  paintSavannaClimate(terrain.mesh, AFRICA_BOX);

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

  const acacia = (px: number, pz: number): void => {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 0.7, 6),
      new THREE.MeshStandardMaterial({ color: '#6a5038' }),
    );
    trunk.position.set(px, 0.35, pz);
    field.add(trunk);
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 18, 14),
      new THREE.MeshStandardMaterial({ color: '#5a7a38' }),
    );
    crown.position.set(px, 0.85, pz);
    field.add(crown);
  };
  acacia(-2.2, 1.2);
  acacia(2.4, -1.8);
  acacia(0.5, 2);

  const herd = new THREE.Group();
  field.add(herd);
  const stripeCanvas = document.createElement('canvas');
  stripeCanvas.width = 64;
  stripeCanvas.height = 32;
  const stripeCtx = stripeCanvas.getContext('2d');
  if (stripeCtx) {
    stripeCtx.fillStyle = '#f6f3ec';
    stripeCtx.fillRect(0, 0, 64, 32);
    stripeCtx.fillStyle = '#1b1916';
    for (let x = 3; x < 64; x += 9) stripeCtx.fillRect(x, 0, 3, 32);
  }
  const stripeMap = new THREE.CanvasTexture(stripeCanvas);
  stripeMap.colorSpace = THREE.SRGBColorSpace;
  const zebraHide = new THREE.MeshBasicMaterial({ map: stripeMap });
  const gnuHide = new THREE.MeshBasicMaterial({ color: '#6a4226' });
  const gnuDark = new THREE.MeshBasicMaterial({ color: '#2e2118' });
  const zebraDark = new THREE.MeshBasicMaterial({ color: '#241f1b' });
  const quadruped = (striped: boolean): THREE.Group => {
    const g = new THREE.Group();
    const hide = striped ? zebraHide : gnuHide;
    const dark = striped ? zebraDark : gnuDark;
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), hide);
    body.scale.set(1.65, 0.72, 0.62);
    body.position.set(0, 0.48, 0);
    g.add(body);
    if (!striped) {
      const hump = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), dark);
      hump.scale.set(1.3, 0.7, 0.8);
      hump.position.set(-0.06, 0.64, 0);
      g.add(hump);
    }
    const legGeo = new THREE.CylinderGeometry(0.035, 0.028, 0.36, 6);
    for (const [x, z] of [[-0.22, 0.07], [-0.22, -0.07], [0.22, 0.07], [0.22, -0.07]] as const) {
      const leg = new THREE.Mesh(legGeo, dark);
      leg.position.set(x, 0.18, z);
      g.add(leg);
    }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.18, 8), hide);
    neck.position.set(0.36, 0.58, 0);
    neck.rotation.z = -0.9;
    g.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), hide);
    head.scale.set(1.25, 0.85, 0.75);
    head.position.set(0.5, 0.66, 0);
    g.add(head);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), hide);
    snout.scale.set(1.4, 0.7, 0.7);
    snout.position.set(0.6, 0.62, 0);
    g.add(snout);
    for (const z of [-0.04, 0.04]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), dark);
      ear.scale.set(0.6, 1.4, 0.4);
      ear.position.set(0.46, 0.74, z);
      g.add(ear);
      if (!striped) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.1, 5), dark);
        horn.position.set(0.48, 0.78, z);
        horn.rotation.z = z > 0 ? -0.4 : 0.4;
        g.add(horn);
      }
    }
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.22, 5), dark);
    tail.position.set(-0.4, 0.46, 0);
    tail.rotation.z = 1.1;
    g.add(tail);
    return g;
  };
  for (let i = 0; i < 8; i += 1) {
    const animal = quadruped(i % 2 === 1);
    animal.position.set(-2.4 + i * 0.72, 0.08, i % 2 === 0 ? 0.4 : -0.4);
    herd.add(animal);
  }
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