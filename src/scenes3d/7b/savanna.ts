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
  const flatCrown = (radius: number, height: number): THREE.LatheGeometry => new THREE.LatheGeometry([
    new THREE.Vector2(radius * 0.08, 0),
    new THREE.Vector2(radius * 0.42, height * 0.14),
    new THREE.Vector2(radius * 0.78, height * 0.4),
    new THREE.Vector2(radius, height * 0.64),
    new THREE.Vector2(radius * 0.94, height * 0.88),
    new THREE.Vector2(radius * 0.5, height),
    new THREE.Vector2(0.01, height),
  ], 18);
  const acacia = (px: number, pz: number): void => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 0.78, 8), trunkMat);
    trunk.position.set(px, 0.39, pz);
    field.add(trunk);
    // 外廓高度仍约 0.5，和分层球冠一样厚，顶面改平，不再是圆球也不再是薄圆盘
    const crown = new THREE.Mesh(flatCrown(0.72, 0.5), leafMat);
    crown.position.set(px, 0.68, pz);
    field.add(crown);
    const cap = new THREE.Mesh(flatCrown(0.46, 0.42), leafDark);
    cap.position.set(px, 0.74, pz);
    field.add(cap);
  };
  acacia(-2.2, 1.2);
  acacia(2.4, -1.8);
  acacia(0.5, 2);

  const herd = new THREE.Group();
  field.add(herd);
  const stripeCanvas = document.createElement('canvas');
  stripeCanvas.width = 128;
  stripeCanvas.height = 96;
  const stripeCtx = stripeCanvas.getContext('2d');
  if (stripeCtx) {
    stripeCtx.fillStyle = '#f3efe4';
    stripeCtx.fillRect(0, 0, 128, 96);
    stripeCtx.fillStyle = '#16130f';
    let y = 2;
    while (y < 94) {
      const band = 2 + (y % 5);
      const gap = (y % 11 === 0) ? 22 : (y % 5 === 0) ? 8 : 0;
      stripeCtx.fillRect(gap, y, 128 - gap * 2, band);
      if (y % 7 === 0) stripeCtx.fillRect(0, y + band, 36, 1);
      y += band + 3 + (y % 3);
    }
  }
  const stripeMap = new THREE.CanvasTexture(stripeCanvas);
  stripeMap.colorSpace = THREE.SRGBColorSpace;
  stripeMap.wrapS = THREE.RepeatWrapping;
  stripeMap.wrapT = THREE.ClampToEdgeWrapping;
  const zebraHide = new THREE.MeshStandardMaterial({ map: stripeMap, roughness: 0.84, metalness: 0 });
  const gnuHide = new THREE.MeshStandardMaterial({ color: '#6e4a2c', roughness: 0.88, metalness: 0 });
  const gnuDark = new THREE.MeshStandardMaterial({ color: '#241910', roughness: 0.8, metalness: 0 });
  const zebraDark = new THREE.MeshStandardMaterial({ color: '#1c1814', roughness: 0.8, metalness: 0 });
  type Section = { x: number; y: number; ry: number; rz: number };
  const loft = (samples: Section[], around = 40): THREE.BufferGeometry => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    samples.forEach((sample, index) => {
      for (let step = 0; step < around; step += 1) {
        const angle = (step / around) * Math.PI * 2;
        positions.push(sample.x, sample.y + Math.cos(angle) * sample.ry, Math.sin(angle) * sample.rz);
        uvs.push(step / around, index / Math.max(1, samples.length - 1));
      }
    });
    for (let index = 0; index < samples.length - 1; index += 1) {
      for (let step = 0; step < around; step += 1) {
        const a = index * around + step;
        const b = index * around + ((step + 1) % around);
        const c = a + around;
        const d = b + around;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  };
  const smoothSpine = (keys: Section[], count: number): Section[] => {
    const n = keys.length;
    const at = (index: number): Section => keys[Math.max(0, Math.min(n - 1, index))];
    const out: Section[] = [];
    for (let i = 0; i < count; i += 1) {
      const t = (i / (count - 1)) * (n - 1);
      const i0 = Math.min(n - 2, Math.floor(t));
      const f = t - i0;
      const f2 = f * f;
      const f3 = f2 * f;
      const mix = (sel: (sample: Section) => number): number => {
        const a = sel(at(i0 - 1));
        const b = sel(at(i0));
        const c = sel(at(i0 + 1));
        const d = sel(at(i0 + 2));
        return 0.5 * ((2 * b) + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f2 + (-a + 3 * b - 3 * c + d) * f3);
      };
      out.push({ x: mix((s) => s.x), y: mix((s) => s.y), ry: Math.max(0.008, mix((s) => s.ry)), rz: Math.max(0.008, mix((s) => s.rz)) });
    }
    return out;
  };
  const zebraKeys: Section[] = [
    { x: -0.66, y: 0.58, ry: 0.03, rz: 0.026 },
    { x: -0.5, y: 0.64, ry: 0.1, rz: 0.075 },
    { x: -0.32, y: 0.62, ry: 0.145, rz: 0.105 },
    { x: -0.12, y: 0.58, ry: 0.162, rz: 0.118 },
    { x: 0.06, y: 0.57, ry: 0.155, rz: 0.112 },
    { x: 0.2, y: 0.62, ry: 0.13, rz: 0.092 },
    { x: 0.32, y: 0.72, ry: 0.085, rz: 0.062 },
    { x: 0.44, y: 0.84, ry: 0.062, rz: 0.048 },
    { x: 0.56, y: 0.9, ry: 0.058, rz: 0.044 },
    { x: 0.68, y: 0.86, ry: 0.046, rz: 0.034 },
    { x: 0.8, y: 0.82, ry: 0.028, rz: 0.022 },
    { x: 0.88, y: 0.8, ry: 0.016, rz: 0.014 },
  ];
  const gnuKeys: Section[] = [
    { x: -0.52, y: 0.48, ry: 0.04, rz: 0.032 },
    { x: -0.36, y: 0.52, ry: 0.11, rz: 0.09 },
    { x: -0.18, y: 0.56, ry: 0.145, rz: 0.12 },
    { x: -0.02, y: 0.66, ry: 0.17, rz: 0.14 },
    { x: 0.1, y: 0.76, ry: 0.19, rz: 0.155 },
    { x: 0.22, y: 0.66, ry: 0.15, rz: 0.13 },
    { x: 0.34, y: 0.54, ry: 0.12, rz: 0.11 },
    { x: 0.46, y: 0.5, ry: 0.105, rz: 0.1 },
    { x: 0.58, y: 0.5, ry: 0.09, rz: 0.088 },
    { x: 0.7, y: 0.48, ry: 0.062, rz: 0.07 },
    { x: 0.82, y: 0.46, ry: 0.032, rz: 0.04 },
  ];
  const zebraBody = loft(smoothSpine(zebraKeys, 28), 42);
  const gnuBody = loft(smoothSpine(gnuKeys, 28), 42);
  const legLoft = (hipBack: boolean): THREE.BufferGeometry => loft([
    { x: 0, y: 0.4, ry: hipBack ? 0.048 : 0.042, rz: 0.034 },
    { x: hipBack ? -0.01 : 0.012, y: 0.3, ry: 0.036, rz: 0.028 },
    { x: hipBack ? -0.028 : 0.02, y: 0.2, ry: 0.026, rz: 0.02 },
    { x: hipBack ? -0.02 : 0.012, y: 0.12, ry: 0.018, rz: 0.015 },
    { x: hipBack ? -0.012 : 0.008, y: 0.06, ry: 0.016, rz: 0.014 },
    { x: hipBack ? -0.008 : 0.006, y: 0.028, ry: 0.02, rz: 0.016 },
    { x: hipBack ? -0.006 : 0.004, y: 0.012, ry: 0.022, rz: 0.018 },
  ], 16);
  const hindLeg = legLoft(true);
  const foreLeg = legLoft(false);
  const quadruped = (striped: boolean): THREE.Group => {
    const g = new THREE.Group();
    const hide = striped ? zebraHide : gnuHide;
    const dark = striped ? zebraDark : gnuDark;
    g.add(new THREE.Mesh(striped ? zebraBody : gnuBody, hide));
    if (striped) {
      const mane = new THREE.Mesh(loft(smoothSpine([
        { x: 0.28, y: 0.78, ry: 0.012, rz: 0.008 },
        { x: 0.42, y: 0.9, ry: 0.02, rz: 0.01 },
        { x: 0.56, y: 0.98, ry: 0.018, rz: 0.008 },
        { x: 0.66, y: 0.94, ry: 0.01, rz: 0.006 },
      ], 8), 8), dark);
      g.add(mane);
    } else {
      const beard = new THREE.Mesh(loft([
        { x: 0.66, y: 0.46, ry: 0.02, rz: 0.016 },
        { x: 0.68, y: 0.36, ry: 0.018, rz: 0.014 },
        { x: 0.7, y: 0.26, ry: 0.01, rz: 0.008 },
      ], 10), dark);
      g.add(beard);
    }
    for (const z of [-1, 1] as const) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(striped ? 0.016 : 0.018, striped ? 0.08 : 0.06, 10), dark);
      ear.position.set(striped ? 0.6 : 0.54, striped ? 0.96 : 0.58, z * (striped ? 0.028 : 0.04));
      ear.rotation.z = striped ? -0.15 : 0.35;
      g.add(ear);
      if (!striped) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.62, 0.56, z * 0.045),
          new THREE.Vector3(0.68, 0.6, z * 0.12),
          new THREE.Vector3(0.66, 0.74, z * 0.16),
          new THREE.Vector3(0.58, 0.88, z * 0.08),
        ]);
        g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.014, 8, false), dark));
      }
    }
    const hips = striped
      ? [[-0.28, 0.07], [-0.28, -0.07], [0.18, 0.065], [0.18, -0.065]]
      : [[-0.22, 0.08], [-0.22, -0.08], [0.12, 0.075], [0.12, -0.075]];
    hips.forEach(([x, z], index) => {
      const leg = new THREE.Mesh(index < 2 ? hindLeg : foreLeg, striped ? hide : dark);
      leg.position.set(x, 0, z);
      g.add(leg);
    });
    const tail = new THREE.Mesh(loft([
      { x: striped ? -0.62 : -0.48, y: 0.58, ry: 0.012, rz: 0.01 },
      { x: striped ? -0.78 : -0.62, y: 0.4, ry: 0.008, rz: 0.008 },
      { x: striped ? -0.86 : -0.7, y: 0.28, ry: 0.022, rz: 0.016 },
    ], 10), dark);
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