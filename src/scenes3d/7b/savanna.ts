/**
 * `/savanna` 撒哈拉以南非洲地形 + 塞伦盖蒂角马迁徙微缩（Pattern B · Wave 2-C）
 */
import * as THREE from 'three';
import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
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

let africaLandMap: THREE.DataTexture | null = null;

/** 非洲海岸按 land-110m 矢量栅格化，色带边界跟着海岸走，而不是顶点网格的直边。 */
function africaLandTexture(): THREE.DataTexture {
  if (africaLandMap) return africaLandMap;
  const { lon0, lon1, lat0, lat1 } = AFRICA_BOX;
  const res = 0.07;
  const width = Math.ceil((lon1 - lon0) / res);
  const height = Math.ceil((lat1 - lat0) / res);
  const scale = width / ((lon1 - lon0) * (Math.PI / 180));
  const projection = geoEquirectangular()
    .scale(scale)
    .translate([-lon0 * (Math.PI / 180) * scale, lat1 * (Math.PI / 180) * scale])
    .precision(0.7);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(width * height * 4);
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
    const land = feature(topology, topology.objects.land);
    const path = geoPath(projection, ctx);
    ctx.beginPath();
    path(land as never);
    ctx.fill();
    ctx.stroke();
    const image = ctx.getImageData(0, 0, width, height).data;
    for (let row = 0; row < height; row += 1) {
      const src = (height - 1 - row) * width;
      const dst = row * width;
      for (let col = 0; col < width; col += 1) {
        const cover = image[(src + col) * 4 + 3];
        const index = (dst + col) * 4;
        data[index] = cover;
        data[index + 3] = 255;
      }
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
  africaLandMap = texture;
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
  float lat = mix(${box.lat0.toFixed(2)}, ${box.lat1.toFixed(2)}, vLandUv.y);
  float a = abs(lat);
  float eq = 1.0 - smoothstep(4.5, 11.5, a);
  float desert = smoothstep(14.0, 22.0, a);
  vec3 col = vec3(0.776, 0.608, 0.227);
  col = mix(col, vec3(0.047, 0.275, 0.133), eq);
  col = mix(col, vec3(0.965, 0.902, 0.710), desert * (1.0 - eq));
  float shore = smoothstep(0.20, 0.62, land);
  vec3 sea = vec3(0.306, 0.478, 0.580);
  vec3 lin = pow(max(mix(sea, col, shore), vec3(0.0)), vec3(2.2));
  diffuseColor.rgb = lin;
}`,
      );
  };
  material.customProgramCacheKey = () => 'savanna-climate-lin-coast';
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
    const fade = (e0: number, e1: number, v: number): number => {
      const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    // 顶点色只做纬度底色。海岸曲线由片元里的矢量掩码决定。
    const equator = 1 - fade(6, 14, Math.abs(lat));
    const desert = fade(16, 26, Math.abs(lat));
    bandColor.set('#c69b3a');
    bandColor.lerp(new THREE.Color('#0c4622'), equator);
    bandColor.lerp(new THREE.Color('#f6e6b5'), desert * (1 - equator));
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

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6a5038', roughness: 0.86 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#4f7a34', roughness: 0.9 });
  const leafDark = new THREE.MeshStandardMaterial({ color: '#3d6628', roughness: 0.9 });
  const acacia = (px: number, pz: number): void => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.92, 8), trunkMat);
    trunk.position.set(px, 0.46, pz);
    field.add(trunk);
    // 短枝托住伞状树冠，树冠是几块压扁的厚冠，不是圆球，也不是薄圆盘
    for (const [dx, dz, rot] of [[0.16, 0.05, 0.35], [-0.12, -0.08, -0.4]] as const) {
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.28, 6), trunkMat);
      limb.position.set(px + dx * 0.4, 0.96, pz + dz * 0.4);
      limb.rotation.z = rot;
      field.add(limb);
    }
    const crowns: Array<[number, number, number, number, number, number, THREE.Material]> = [
      [0, 1.02, 0, 0.78, 0.2, 0.62, leafMat],
      [0.28, 1.05, -0.1, 0.52, 0.18, 0.48, leafMat],
      [-0.22, 1.04, 0.14, 0.46, 0.16, 0.42, leafDark],
    ];
    for (const [dx, y, dz, rx, sy, rz, mat] of crowns) {
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat);
      crown.scale.set(rx, sy, rz);
      crown.position.set(px + dx, y, pz + dz);
      field.add(crown);
    }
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
    stripeCtx.fillStyle = '#f4f1ea';
    stripeCtx.fillRect(0, 0, 64, 32);
    stripeCtx.fillStyle = '#1a1814';
    let x = 2;
    while (x < 64) {
      const w = 2 + (x % 3);
      stripeCtx.fillRect(x, 0, w, 32);
      x += w + 4 + (x % 3);
    }
  }
  const stripeMap = new THREE.CanvasTexture(stripeCanvas);
  stripeMap.colorSpace = THREE.SRGBColorSpace;
  const zebraHide = new THREE.MeshBasicMaterial({ map: stripeMap });
  const gnuHide = new THREE.MeshBasicMaterial({ color: '#6a4226' });
  const gnuDark = new THREE.MeshBasicMaterial({ color: '#2e2118' });
  const zebraDark = new THREE.MeshBasicMaterial({ color: '#241f1b' });
  const bodyGeo = new THREE.SphereGeometry(0.26, 16, 12);
  const headGeo = new THREE.SphereGeometry(0.1, 12, 10);
  const upperLeg = new THREE.CylinderGeometry(0.048, 0.036, 0.2, 7);
  const lowerLeg = new THREE.CylinderGeometry(0.028, 0.02, 0.18, 6);
  const hoofGeo = new THREE.SphereGeometry(0.028, 6, 5);
  const quadruped = (striped: boolean): THREE.Group => {
    const g = new THREE.Group();
    const hide = striped ? zebraHide : gnuHide;
    const dark = striped ? zebraDark : gnuDark;
    const body = new THREE.Mesh(bodyGeo, hide);
    body.scale.set(striped ? 1.95 : 1.35, striped ? 0.62 : 0.88, striped ? 0.5 : 0.72);
    body.position.set(striped ? -0.02 : 0, striped ? 0.5 : 0.48, 0);
    g.add(body);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(striped ? 0.15 : 0.17, 12, 10), hide);
    chest.scale.set(striped ? 0.85 : 1.15, striped ? 0.95 : 0.82, striped ? 0.82 : 0.9);
    chest.position.set(striped ? 0.22 : 0.1, striped ? 0.5 : 0.6, 0);
    g.add(chest);
    const rump = new THREE.Mesh(new THREE.SphereGeometry(striped ? 0.13 : 0.12, 10, 8), hide);
    rump.scale.set(0.95, striped ? 0.8 : 0.7, 0.78);
    rump.position.set(striped ? -0.32 : -0.22, striped ? 0.54 : 0.5, 0);
    g.add(rump);
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(striped ? 0.055 : 0.07, striped ? 0.085 : 0.1, striped ? 0.34 : 0.22, 8),
      hide,
    );
    neck.position.set(striped ? 0.4 : 0.28, striped ? 0.7 : 0.66, 0);
    neck.rotation.z = striped ? -1.05 : -0.55;
    g.add(neck);
    if (striped) {
      for (let i = 0; i < 4; i += 1) {
        const mane = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), dark);
        mane.scale.set(0.45, 1.35, 0.4);
        mane.position.set(0.28 + i * 0.07, 0.78 + i * 0.035, 0);
        g.add(mane);
      }
    }
    const head = new THREE.Mesh(headGeo, hide);
    head.scale.set(striped ? 1.2 : 1.55, striped ? 0.82 : 0.72, striped ? 0.68 : 0.62);
    head.position.set(striped ? 0.58 : 0.48, striped ? 0.82 : 0.74, 0);
    g.add(head);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(striped ? 0.05 : 0.055, 8, 6), hide);
    snout.scale.set(striped ? 1.7 : 1.85, 0.62, 0.58);
    snout.position.set(striped ? 0.72 : 0.64, striped ? 0.76 : 0.68, 0);
    g.add(snout);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), dark);
    nose.scale.set(1.1, 0.7, 0.7);
    nose.position.set(striped ? 0.78 : 0.72, striped ? 0.75 : 0.66, 0);
    g.add(nose);
    if (!striped) {
      const beard = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), dark);
      beard.scale.set(0.55, 2.4, 0.45);
      beard.position.set(0.58, 0.58, 0);
      g.add(beard);
    }
    for (const z of [-1, 1] as const) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), dark);
      ear.scale.set(0.45, striped ? 1.5 : 1.15, 0.35);
      ear.position.set(striped ? 0.52 : 0.42, striped ? 0.92 : 0.84, z * (striped ? 0.045 : 0.05));
      g.add(ear);
      if (!striped) {
        const horn = new THREE.Group();
        horn.position.set(0.4, 0.78, z * 0.07);
        const boss = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), dark);
        horn.add(boss);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.034, 0.16, 6), dark);
        base.position.set(z * 0.06, 0.05, 0);
        base.rotation.z = z * -1.05;
        horn.add(base);
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.024, 0.18, 6), dark);
        tip.position.set(z * 0.12, 0.14, 0);
        tip.rotation.z = z * 0.7;
        horn.add(tip);
        g.add(horn);
      }
    }
    for (const [x, z] of [[-0.28, 0.07], [-0.28, -0.07], [0.24, 0.07], [0.24, -0.07]] as const) {
      const thigh = new THREE.Mesh(upperLeg, striped ? hide : dark);
      thigh.position.set(x, 0.3, z);
      g.add(thigh);
      const shin = new THREE.Mesh(lowerLeg, dark);
      shin.position.set(x, 0.12, z);
      g.add(shin);
      const hoof = new THREE.Mesh(hoofGeo, dark);
      hoof.scale.set(0.85, 0.45, 0.7);
      hoof.position.set(x, 0.03, z);
      g.add(hoof);
    }
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.28, 5), dark);
    tail.position.set(striped ? -0.46 : -0.38, 0.48, 0);
    tail.rotation.z = 0.7;
    g.add(tail);
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), dark);
    tuft.scale.set(0.7, 1.1, 0.7);
    tuft.position.set(striped ? -0.56 : -0.48, 0.36, 0);
    g.add(tuft);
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