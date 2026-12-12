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
    const crown = new THREE.Mesh(flatCrown(0.6, 0.46), leafMat);
    crown.position.set(px, 0.68, pz);
    field.add(crown);
    const cap = new THREE.Mesh(flatCrown(0.46, 0.42), leafDark);
    cap.position.set(px, 0.74, pz);
    field.add(cap);
  };
  acacia(-2.95, -3.1);
  acacia(1.25, -3.15);
  acacia(2.8, -2.95);

  const herd = new THREE.Group();
  field.add(herd);
  const paintCanvas = (width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) draw(ctx);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    return map;
  };
  const stripeMap = paintCanvas(128, 96, (ctx) => {
    ctx.fillStyle = '#f4efe4';
    ctx.fillRect(0, 0, 128, 96);
    ctx.fillStyle = '#1a1612';
    let y = 1;
    while (y < 94) {
      const band = 3 + (y % 4);
      const gap = y % 9 === 0 ? 18 : y % 5 === 0 ? 6 : 0;
      ctx.fillRect(gap, y, 128 - gap * 2, band);
      y += band + 2 + (y % 3);
    }
  });
  const spotMap = paintCanvas(128, 128, (ctx) => {
    ctx.fillStyle = '#e2b15a';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#6a3d22';
    for (let i = 0; i < 18; i += 1) {
      const cx = (i * 37) % 128;
      const cy = (i * 53) % 128;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 10 + (i % 3) * 3, 7 + (i % 2) * 3, i * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const zebraHide = new THREE.MeshStandardMaterial({ map: stripeMap, roughness: 0.72, metalness: 0 });
  const gnuHide = new THREE.MeshStandardMaterial({ color: '#8a6238', roughness: 0.78, metalness: 0 });
  const gnuDark = new THREE.MeshStandardMaterial({ color: '#2a1c14', roughness: 0.7, metalness: 0 });
  const zebraDark = new THREE.MeshStandardMaterial({ color: '#1c1814', roughness: 0.62, metalness: 0 });
  const giraffeHide = new THREE.MeshStandardMaterial({ map: spotMap, roughness: 0.74, metalness: 0 });
  const giraffeDark = new THREE.MeshStandardMaterial({ color: '#5c3418', roughness: 0.7, metalness: 0 });
  const elephantHide = new THREE.MeshStandardMaterial({ color: '#8d8a84', roughness: 0.9, metalness: 0 });
  const elephantDark = new THREE.MeshStandardMaterial({ color: '#5e5a56', roughness: 0.84, metalness: 0 });
  const tuskMat = new THREE.MeshStandardMaterial({ color: '#f3efe2', roughness: 0.45, metalness: 0.05 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1a120c', roughness: 0.35, metalness: 0.08 });
  const upperLeg = new THREE.CylinderGeometry(0.07, 0.055, 0.3, 10);
  const lowerLeg = new THREE.CylinderGeometry(0.046, 0.038, 0.24, 8);
  const giraffeUpper = new THREE.CylinderGeometry(0.055, 0.046, 0.46, 8);
  const giraffeLower = new THREE.CylinderGeometry(0.042, 0.036, 0.4, 8);
  const pillarLeg = new THREE.CylinderGeometry(0.09, 0.08, 0.42, 10);
  const spineMesh = (samples: Array<{ x: number; y: number; ry: number; rz: number }>): THREE.BufferGeometry => {
    const around = 32;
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
  const zebraSpine = [
    { x: -0.72, y: 0.46, ry: 0.022, rz: 0.02 },
    { x: -0.6, y: 0.56, ry: 0.05, rz: 0.05 },
    { x: -0.46, y: 0.64, ry: 0.14, rz: 0.13 },
    { x: -0.2, y: 0.64, ry: 0.18, rz: 0.16 },
    { x: 0.08, y: 0.66, ry: 0.18, rz: 0.16 },
    { x: 0.24, y: 0.72, ry: 0.16, rz: 0.14 },
    { x: 0.38, y: 0.84, ry: 0.15, rz: 0.13 },
    { x: 0.54, y: 0.86, ry: 0.12, rz: 0.1 },
    { x: 0.68, y: 0.8, ry: 0.055, rz: 0.045 },
  ];
  const gnuSpine = [
    { x: -0.52, y: 0.5, ry: 0.06, rz: 0.065 },
    { x: -0.34, y: 0.58, ry: 0.15, rz: 0.14 },
    { x: -0.12, y: 0.66, ry: 0.2, rz: 0.18 },
    { x: 0.08, y: 0.78, ry: 0.22, rz: 0.2 },
    { x: 0.24, y: 0.62, ry: 0.15, rz: 0.16 },
    { x: 0.36, y: 0.5, ry: 0.11, rz: 0.12 },
    { x: 0.5, y: 0.46, ry: 0.1, rz: 0.11 },
    { x: 0.64, y: 0.42, ry: 0.08, rz: 0.09 },
    { x: 0.76, y: 0.4, ry: 0.045, rz: 0.05 },
  ];
  const quadruped = (striped: boolean): THREE.Group => {
    const g = new THREE.Group();
    const hide = striped ? zebraHide : gnuHide;
    const dark = striped ? zebraDark : gnuDark;
    const body = new THREE.Mesh(spineMesh(striped ? zebraSpine : gnuSpine), hide);
    g.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(striped ? 0.04 : 0.05, striped ? 0.1 : 0.09, 10), dark);
    nose.rotation.z = -Math.PI / 2;
    nose.position.set(striped ? 0.74 : 0.8, striped ? 0.8 : 0.4, 0);
    g.add(nose);
    if (striped) {
      const mane = new THREE.Mesh(spineMesh([
        { x: 0.28, y: 0.86, ry: 0.032, rz: 0.034 },
        { x: 0.4, y: 0.98, ry: 0.028, rz: 0.03 },
        { x: 0.5, y: 1.0, ry: 0.02, rz: 0.022 },
      ]), dark);
      g.add(mane);
    } else {
      const beard = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 8), dark);
      beard.position.set(0.7, 0.26, 0);
      beard.rotation.z = Math.PI;
      g.add(beard);
    }
    for (const z of [-1, 1] as const) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), eyeMat);
      eye.position.set(striped ? 0.5 : 0.66, striped ? 0.9 : 0.46, z * (striped ? 0.07 : 0.055));
      g.add(eye);
      const ear = new THREE.Mesh(new THREE.ConeGeometry(striped ? 0.032 : 0.03, striped ? 0.09 : 0.07, 8), dark);
      ear.position.set(striped ? 0.4 : 0.52, striped ? 0.98 : 0.52, z * (striped ? 0.06 : 0.06));
      ear.rotation.z = striped ? -0.35 : 0.4;
      g.add(ear);
      if (!striped) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, z * 0.02),
          new THREE.Vector3(z * 0.08, 0.05, z * 0.02),
          new THREE.Vector3(z * 0.16, 0.16, 0),
          new THREE.Vector3(z * 0.06, 0.28, -z * 0.02),
        ]);
        const horn = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.018, 6, false), dark);
        horn.position.set(0.5, 0.5, 0);
        g.add(horn);
      }
    }
    const frontX = striped ? 0.16 : 0.1;
    const backX = striped ? -0.3 : -0.22;
    for (const [x, z] of [[backX, 0.09], [backX, -0.09], [frontX, 0.085], [frontX, -0.085]] as const) {
      const thigh = new THREE.Mesh(upperLeg, striped ? hide : dark);
      thigh.position.set(x, 0.34, z);
      thigh.rotation.z = x < 0 ? 0.16 : -0.1;
      g.add(thigh);
      const shin = new THREE.Mesh(lowerLeg, striped ? hide : dark);
      shin.position.set(x + (x < 0 ? -0.03 : 0.02), 0.12, z);
      shin.rotation.z = x < 0 ? -0.1 : 0.06;
      g.add(shin);
      const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.032, 0.048), dark);
      hoof.position.set(x + (x < 0 ? -0.02 : 0.015), 0.016, z);
      g.add(hoof);
    }
    const tail = new THREE.Mesh(
      new THREE.CylinderGeometry(striped ? 0.014 : 0.02, striped ? 0.01 : 0.014, striped ? 0.26 : 0.28, 8),
      dark,
    );
    if (striped) {
      // 短杆从臀部里伸出来，尾毛接在杆端，中间不留缝。
      tail.position.set(-0.68, 0.48, 0);
      tail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.88, -0.48, 0).normalize());
    } else {
      tail.position.set(-0.5, 0.5, 0);
      tail.rotation.z = 1.15;
    }
    g.add(tail);
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(striped ? 0.05 : 0.04, 8, 6), dark);
    // 角马杆长 0.28，中心 (-0.5, 0.5)，绕 Z 转 1.15 后杆端在 (-0.628, 0.557)。球心落在杆端，中间不留缝。
    tuft.position.set(striped ? -0.8 : -0.628, striped ? 0.41 : 0.557, 0);
    g.add(tuft);
    return g;
  };
  const giraffe = (): THREE.Group => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(spineMesh([
      { x: -0.42, y: 0.72, ry: 0.05, rz: 0.05 },
      { x: -0.22, y: 0.78, ry: 0.13, rz: 0.11 },
      { x: 0.02, y: 0.8, ry: 0.15, rz: 0.12 },
      { x: 0.22, y: 0.86, ry: 0.1, rz: 0.08 },
      { x: 0.28, y: 1.15, ry: 0.055, rz: 0.05 },
      { x: 0.3, y: 1.5, ry: 0.05, rz: 0.045 },
      { x: 0.42, y: 1.72, ry: 0.06, rz: 0.05 },
      { x: 0.58, y: 1.7, ry: 0.035, rz: 0.03 },
    ]), giraffeHide);
    g.add(body);
    for (const z of [-1, 1] as const) {
      const ossicone = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.08, 6), giraffeDark);
      ossicone.position.set(0.4, 1.78, z * 0.03);
      g.add(ossicone);
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.06, 6), giraffeDark);
      ear.position.set(0.36, 1.7, z * 0.05);
      ear.rotation.z = 0.6;
      g.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), eyeMat);
      eye.position.set(0.5, 1.7, z * 0.035);
      g.add(eye);
    }
    const frontX = 0.16;
    const backX = -0.22;
    for (const [x, z] of [[backX, 0.07], [backX, -0.07], [frontX, 0.065], [frontX, -0.065]] as const) {
      const thigh = new THREE.Mesh(giraffeUpper, giraffeHide);
      thigh.position.set(x, 0.58, z);
      g.add(thigh);
      const shin = new THREE.Mesh(giraffeLower, giraffeHide);
      shin.position.set(x, 0.2, z);
      g.add(shin);
      const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.045), giraffeDark);
      hoof.position.set(x, 0.016, z);
      g.add(hoof);
    }
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.012, 0.28, 6), giraffeDark);
    tail.position.set(-0.4, 0.62, 0);
    tail.rotation.z = 1.1;
    g.add(tail);
    return g;
  };
  const elephant = (): THREE.Group => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(spineMesh([
      { x: -0.55, y: 0.62, ry: 0.1, rz: 0.12 },
      { x: -0.28, y: 0.7, ry: 0.22, rz: 0.2 },
      { x: 0.02, y: 0.72, ry: 0.24, rz: 0.22 },
      { x: 0.28, y: 0.68, ry: 0.2, rz: 0.18 },
      { x: 0.46, y: 0.62, ry: 0.12, rz: 0.12 },
    ]), elephantHide);
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), elephantHide);
    head.scale.set(1.1, 0.95, 0.9);
    head.position.set(0.58, 0.58, 0);
    g.add(head);
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.68, 0.52, 0),
      new THREE.Vector3(0.78, 0.32, 0),
      new THREE.Vector3(0.74, 0.14, 0),
      new THREE.Vector3(0.66, 0.04, 0),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 12, 0.035, 8, false), elephantDark));
    for (const z of [-1, 1] as const) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), elephantHide);
      ear.scale.set(0.22, 1.15, 0.9);
      ear.position.set(0.42, 0.66, z * 0.22);
      g.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), eyeMat);
      eye.position.set(0.7, 0.64, z * 0.08);
      g.add(eye);
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.16, 6), tuskMat);
      tusk.position.set(0.72, 0.42, z * 0.05);
      tusk.rotation.z = Math.PI / 2 + 0.5;
      g.add(tusk);
    }
    for (const [x, z] of [[-0.28, 0.12], [-0.28, -0.12], [0.22, 0.11], [0.22, -0.11]] as const) {
      const leg = new THREE.Mesh(pillarLeg, elephantHide);
      leg.position.set(x, 0.22, z);
      g.add(leg);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.085, 0.04, 8), elephantDark);
      foot.position.set(x, 0.02, z);
      g.add(foot);
    }
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.014, 0.28, 6), elephantDark);
    tail.position.set(-0.52, 0.48, 0);
    tail.rotation.z = 1.15;
    g.add(tail);
    return g;
  };
  const lineup: Array<readonly [THREE.Group, number, number]> = [
    [elephant(), -3.15, 2.15],
    [quadruped(true), -1.85, 2.55],
    [quadruped(false), -2.55, 1.7],
    [quadruped(true), 1.15, 2.55],
    [giraffe(), 2.05, 2.35],
    [quadruped(false), 3.15, 2.5],
  ];
  for (const [animal, x, z] of lineup) {
    animal.position.set(x, 0.08, z);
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
        // 前排斑马和大象靠近镜头，后排角马、长颈鹿在画面更高处，屏幕上互不重叠。
        // 树在台面后缘。月份只让整队平移最多 0.12，间距保持不变。
        const slotX = [2.15, -1.55, 1.4, 0.4, -0.45, -2.2];
        const slotZ = [2.05, 2.55, -1.9, 2.6, -1.95, -1.7];
        const shift = Math.max(-0.12, Math.min(0.12, (migrateT - 0.85) * 0.5));
        herd.children.forEach((animal, i) => {
          animal.position.set((slotX[i] ?? 0) + shift, 0.1, slotZ[i] ?? 1.2);
          animal.rotation.y = migrateT > 0.5 ? Math.PI : 0;
        });
      }

      const trade = strOf(state, 'tradeLayer', 'none');
      riftTube.visible = trade !== 'off';
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      const mode = resolveMode(state);
      if (mode === 'serengeti') {
        // 标签放在树冠上方的中央空白，不压到任何动物。
        const p = helper.scr(labelVec.set(9, 2.42, -1.35));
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