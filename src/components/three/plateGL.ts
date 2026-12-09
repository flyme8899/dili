/**
 * Pattern C：赛璐璐离屏 3D 插画板（1:1 复刻原站 plateGL-BHycAYOT.js 的服务接口）。
 *
 * - 8 阶阶梯 MeshToonMaterial + 墙体风化着色器（uGrime：雨痕、斑驳、墙脚返潮）；
 * - 基于 Reflector 的 AnimeWater 平面反射水波纹与天光高光；
 * - 程序化卡通道具（props 库）+ InstancedMesh 丘陵树林与草地野花；
 * - `renderPlate` 先由调用方画天空，再叠加离屏 3D 画面；`renderPlateInk` 输出单色墨线稿。
 */
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { PlateGLModelSpec, PlateGLRenderResult, PlateGLService } from '@/contracts/scene3d';
import { PROPS, createGrassGeometry, createHillGeometry, placeProp, type PropParams } from './props';

// ───────────────────────── 8 阶卡通渐变 ─────────────────────────
let gradientMap: THREE.DataTexture | null = null;

function toonGradient(): THREE.DataTexture {
  if (gradientMap) return gradientMap;
  const steps = 8;
  const data = new Uint8Array(steps * 4);
  for (let i = 0; i < steps; i += 1) {
    const value = Math.round(70 + (i / (steps - 1)) * 185);
    data[i * 4] = value;
    data[i * 4 + 1] = value;
    data[i * 4 + 2] = value;
    data[i * 4 + 3] = 255;
  }
  gradientMap = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  gradientMap.minFilter = THREE.NearestFilter;
  gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.generateMipmaps = false;
  gradientMap.needsUpdate = true;
  return gradientMap;
}

const GRIME_HEAD = `
  uniform float uGrime; uniform vec3 uGrimeC;
  float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float gNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y);
  }
  float gFbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * gNoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

/** 墙体风化：雨痕（竖向拉长噪声）+ 斑驳 + 墙脚返潮 */
function toonMaterial(color: string, grime = 0): THREE.MeshToonMaterial {
  const material = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
  if (grime > 0) {
    const uniform = { value: grime };
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uGrime = uniform;
      shader.uniforms.uGrimeC = { value: new THREE.Color('#6b5a44') };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGrimeW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGrimeW = (modelMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vGrimeW;\n${GRIME_HEAD}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  {
    vec2 gp = vec2(vGrimeW.x + vGrimeW.z, vGrimeW.y);
    float streak = gFbm(vec2(gp.x * 9.0, gp.y * 0.7)) * smoothstep(0.35, 0.9, gNoise(vec2(gp.x * 3.0, 1.0)));
    float blotch = gFbm(gp * 1.6 + 11.0);
    float damp = 1.0 - smoothstep(0.0, 0.9, vGrimeW.y);
    float g = clamp((streak * 0.5 + blotch * 0.35 + damp * 0.6) * uGrime, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, uGrimeC, g * 0.6);
  }`,
        );
    };
    material.customProgramCacheKey = () => 'plate-grime';
  }
  return material;
}

// ───────────────────────── AnimeWater ─────────────────────────
const waterShader = {
  name: 'AnimeWater',
  uniforms: {
    color: { value: null as THREE.Color | null },
    tDiffuse: { value: null as THREE.Texture | null },
    textureMatrix: { value: null as THREE.Matrix4 | null },
    uTime: { value: 0 },
    uSky: { value: new THREE.Color('#dfe7ea') },
    uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
  },
  vertexShader: `
    uniform mat4 textureMatrix;
    varying vec4 vUv; varying vec3 vW;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vW = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: `
    uniform vec3 color; uniform sampler2D tDiffuse; uniform float uTime; uniform vec3 uSky; uniform vec3 uSun;
    varying vec4 vUv; varying vec3 vW;
    float wHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float wNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
    }
    void main() {
      vec2 p = vW.xz * 1.4;
      float n = wNoise(p + vec2(uTime * 0.35, uTime * 0.22)) + 0.5 * wNoise(p * 2.3 - vec2(uTime * 0.4, uTime * 0.18));
      vec2 ripple = vec2(n - 0.75, wNoise(p.yx + 7.0 + uTime * 0.3) - 0.5) * 0.035;
      vec4 base = texture2DProj(tDiffuse, vUv + vec4(ripple * vUv.w, 0.0, 0.0));
      vec3 V = normalize(cameraPosition - vW);
      vec3 N = normalize(vec3(ripple.x * 6.0, 1.0, ripple.y * 6.0));
      float F = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
      float glint = pow(max(dot(reflect(-V, N), normalize(uSun)), 0.0), 180.0);
      vec3 c = mix(color, base.rgb, 0.55) + uSky * F * 0.35 + vec3(1.0) * glint * 0.9;
      // 赛璐璐式的硬边波光
      float band = step(0.72, wNoise(p * 3.1 + uTime * 0.5));
      c = mix(c, c * 1.12 + 0.04, band * 0.6);
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

// ───────────────────────── 部件解释 ─────────────────────────
interface PlatePart {
  kind?: string;
  x?: number;
  y?: number;
  z?: number;
  w?: number;
  h?: number;
  d?: number;
  r?: number;
  color?: string;
  roof?: string;
  grime?: number;
  s?: number;
}

function buildPart(part: PlatePart): THREE.Object3D {
  const group = new THREE.Group();
  const w = part.w ?? 2;
  const h = part.h ?? 1.6;
  const d = part.d ?? 1.4;
  const wallColor = part.color ?? '#f7f3ea';
  const roofColor = part.roof ?? '#3d4a52';
  const kind = part.kind ?? 'house';
  if (kind === 'cyl' || kind === 'tower') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 16), toonMaterial(wallColor, part.grime ?? 0.6));
    body.position.y = h / 2;
    body.castShadow = true;
    group.add(body);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(w * 0.62, h * 0.28, 16), toonMaterial(roofColor));
    cap.position.y = h + h * 0.14;
    cap.castShadow = true;
    group.add(cap);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toonMaterial(wallColor, part.grime ?? 0.7));
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    if (kind === 'house' || kind === 'gable') {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2 - 0.12, 0);
      shape.lineTo(w / 2 + 0.12, 0);
      shape.lineTo(0, h * 0.42);
      shape.closePath();
      const roofGeometry = new THREE.ExtrudeGeometry(shape, { depth: d + 0.24, bevelEnabled: false });
      roofGeometry.translate(0, 0, -(d + 0.24) / 2);
      const roof = new THREE.Mesh(roofGeometry, toonMaterial(roofColor));
      roof.position.y = h;
      roof.castShadow = true;
      group.add(roof);
    } else if (kind === 'hip') {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) * 0.62, h * 0.4, 4), toonMaterial(roofColor));
      roof.rotation.y = Math.PI / 4;
      roof.position.y = h + h * 0.2;
      roof.castShadow = true;
      group.add(roof);
    }
  }
  group.position.set(part.x ?? 0, part.y ?? 0, part.z ?? 0);
  if (part.r !== undefined) group.rotation.y = part.r;
  if (part.s !== undefined) group.scale.setScalar(part.s);
  return group;
}

function buildGround(model: PlateGLModelSpec): THREE.Object3D {
  const shape = new THREE.Shape();
  const size = 40;
  shape.moveTo(-size, -size);
  shape.lineTo(size, -size);
  shape.lineTo(size, size);
  shape.lineTo(-size, size);
  shape.closePath();
  for (const hole of model.holes ?? []) {
    const path = new THREE.Path();
    hole.forEach((point, index) => {
      if (index) path.lineTo(point[0], point[1]);
      else path.moveTo(point[0], point[1]);
    });
    path.closePath();
    shape.holes.push(path);
  }
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, toonMaterial(model.ground ?? '#cfe0c2'));
  mesh.receiveShadow = true;
  return mesh;
}

interface BuiltScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  water: Reflector | null;
  disposables: Array<{ dispose: () => void }>;
}

const sceneCache = new Map<string, BuiltScene>();

const isCoarsePointer = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

function buildScene(model: PlateGLModelSpec): BuiltScene {
  const scene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];
  const look = model.look ?? {};
  const sun = new THREE.Vector3(model.sun[0], model.sun[1], model.sun[2]).normalize();

  const hemi = new THREE.HemisphereLight(0xffffff, look.bounce ?? '#8a7a66', look.hemi ?? 0.9);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(look.sunColor ?? '#fff4e0', look.sun ?? 2.4);
  sunLight.position.copy(sun).multiplyScalar(30);
  sunLight.castShadow = true;
  const shadowSize = isCoarsePointer() ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  const span = look.shadowSpan ?? 18;
  sunLight.shadow.camera.left = -span;
  sunLight.shadow.camera.right = span;
  sunLight.shadow.camera.top = span;
  sunLight.shadow.camera.bottom = -span;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 80;
  sunLight.shadow.bias = -4e-4;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight);
  if (look.fog) scene.fog = new THREE.Fog(look.fog, look.fogNear ?? 30, look.fogFar ?? 90);

  const ground = buildGround(model);
  scene.add(ground);

  for (const part of [...(model.parts ?? []), ...(model.more ?? [])] as PlatePart[]) {
    scene.add(buildPart(part));
  }

  for (const prop of model.props ?? []) {
    const params = prop as PropParams;
    const key = (params.key as string) ?? (params.type as string) ?? '';
    if (PROPS[key]) placeProp(scene, key, params);
  }

  // 丘陵与树林（InstancedMesh）
  if (model.hills?.length) {
    const hillGeometry = createHillGeometry();
    const hillMaterial = toonMaterial('#8fb37a');
    const hills = new THREE.InstancedMesh(hillGeometry, hillMaterial, model.hills.length);
    const matrix = new THREE.Matrix4();
    model.hills.forEach((hill, index) => {
      const params = hill as PropParams;
      matrix.compose(
        new THREE.Vector3(params.x ?? 0, params.y ?? 0, params.z ?? 0),
        new THREE.Quaternion(),
        new THREE.Vector3(params.w ?? 3, params.h ?? 1.4, params.d ?? params.w ?? 3),
      );
      hills.setMatrixAt(index, matrix);
    });
    hills.castShadow = true;
    hills.receiveShadow = true;
    scene.add(hills);
    disposables.push(hillGeometry, hillMaterial);
  }
  if (model.grass?.length) {
    const grassGeometry = createGrassGeometry();
    const grassMaterial = toonMaterial('#7fae5a');
    const grass = new THREE.InstancedMesh(grassGeometry, grassMaterial, model.grass.length);
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    model.grass.forEach((blade, index) => {
      const params = blade as PropParams;
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), params.r ?? 0);
      matrix.compose(
        new THREE.Vector3(params.x ?? 0, params.y ?? 0, params.z ?? 0),
        quaternion,
        new THREE.Vector3(params.s ?? 1, params.s ?? 1, params.s ?? 1),
      );
      grass.setMatrixAt(index, matrix);
    });
    scene.add(grass);
    disposables.push(grassGeometry, grassMaterial);
  }

  // 水面
  let water: Reflector | null = null;
  if (model.water) {
    const shape = new THREE.Shape();
    model.water.poly.forEach((point, index) => {
      if (index) shape.lineTo(point[0], point[1]);
      else shape.moveTo(point[0], point[1]);
    });
    shape.closePath();
    const geometry = new THREE.ShapeGeometry(shape);
    geometry.rotateX(-Math.PI / 2);
    water = new Reflector(geometry, {
      clipBias: 0.003,
      textureWidth: 1024,
      textureHeight: 1024,
      color: new THREE.Color('#7fb3c8'),
      shader: waterShader as never,
    });
    water.position.y = model.water.y;
    const uniforms = (water.material as THREE.ShaderMaterial).uniforms;
    uniforms.uSky = { value: new THREE.Color(look.sky ?? '#dfe7ea') };
    uniforms.uSun = { value: sun.clone() };
    scene.add(water);
    disposables.push(geometry, water.getRenderTarget());
  }

  const camera = new THREE.PerspectiveCamera(model.cam.fov ?? 28, 1, 0.5, 400);
  camera.position.set(model.cam.pos[0], model.cam.pos[1], model.cam.pos[2]);
  camera.lookAt(model.cam.at[0], model.cam.at[1], model.cam.at[2]);
  camera.updateMatrixWorld();
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) disposables.push(mesh.geometry);
    const materials = [mesh.material].flat() as THREE.Material[];
    for (const material of materials) if (material) disposables.push(material);
  });
  return { scene, camera, water, disposables };
}

// ───────────────────────── 离屏渲染服务 ─────────────────────────
/** 墨线稿用的覆盖材质：模块级单例复用，避免每次 renderPlateInk 泄漏一个材质 */
let inkMaterial: THREE.MeshBasicMaterial | null = null;

function getInkMaterial(): THREE.MeshBasicMaterial {
  if (!inkMaterial) inkMaterial = new THREE.MeshBasicMaterial({ color: '#2f261e' });
  return inkMaterial;
}

interface Offscreen {
  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
}

let offscreen: Offscreen | null = null;

function getOffscreen(): Offscreen | null {
  if (offscreen) return offscreen;
  try {
    const canvas = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    offscreen = { renderer, canvas };
    return offscreen;
  } catch {
    return null;
  }
}

function getScene(model: PlateGLModelSpec): BuiltScene | null {
  const cached = sceneCache.get(model.key);
  if (cached) return cached;
  if (!getOffscreen()) return null;
  const built = buildScene(model);
  sceneCache.set(model.key, built);
  return built;
}

function renderToCanvas(model: PlateGLModelSpec, width: number, height: number, dprIn: number, ink: boolean): {
  canvas: HTMLCanvasElement;
  project: (worldPt: readonly [number, number, number]) => readonly [number, number, number];
  sunXY: readonly [number, number, number];
  side: 1 | -1;
  hz: number;
} | null {
  const built = getScene(model);
  const target = getOffscreen();
  if (!built || !target) return null;
  const dpr = Math.min(Math.max(dprIn, 1), 2);
  const { renderer, canvas } = target;
  const pixelWidth = Math.max(2, Math.round(width * dpr));
  const pixelHeight = Math.max(2, Math.round(height * dpr));
  renderer.setPixelRatio(1);
  renderer.setSize(pixelWidth, pixelHeight, false);
  const camera = built.camera;
  camera.aspect = pixelWidth / pixelHeight;
  camera.updateProjectionMatrix();
  if (built.water) {
    const uniforms = (built.water.material as THREE.ShaderMaterial).uniforms;
    uniforms.uTime.value = (performance.now() / 1000) % 1000;
  }
  if (ink) {
    const previousOverride = built.scene.overrideMaterial;
    built.scene.overrideMaterial = getInkMaterial();
    renderer.render(built.scene, camera);
    built.scene.overrideMaterial = previousOverride;
  } else {
    renderer.render(built.scene, camera);
  }
  const project = (worldPt: readonly [number, number, number]): readonly [number, number, number] => {
    const point = new THREE.Vector3(worldPt[0], worldPt[1], worldPt[2]).project(camera);
    return [((point.x + 1) / 2) * width, ((1 - point.y) / 2) * height, point.z];
  };
  const sun = new THREE.Vector3(model.sun[0], model.sun[1], model.sun[2]).normalize();
  const sunXY = project([sun.x * 100, sun.y * 100, sun.z * 100]);
  const center = project([model.cam.at[0], model.cam.at[1], model.cam.at[2]]);
  const side: 1 | -1 = sunXY[0] >= center[0] ? 1 : -1;
  // 地平线：相机水平方向的无穷远点
  const forward = new THREE.Vector3(model.cam.at[0], model.cam.at[1], model.cam.at[2])
    .sub(camera.position)
    .setY(0)
    .normalize();
  const horizon = project([camera.position.x + forward.x * 500, camera.position.y, camera.position.z + forward.z * 500]);
  return { canvas, project, sunXY, side, hz: horizon[1] };
}

export const plateGLService: PlateGLService = {
  glOK: () => getOffscreen() !== null,
  sceneReady: (model) => sceneCache.has(model.key),
  warmScene: (model) => {
    const built = getScene(model);
    const target = getOffscreen();
    if (!built || !target) return;
    try {
      target.renderer.compile(built.scene, built.camera);
    } catch {
      /* 预热失败不影响正式渲染 */
    }
  },
  renderPlate(model, width, height, dpr, drawSky): PlateGLRenderResult {
    const rendered = renderToCanvas(model, width, height, dpr, false);
    const out = document.createElement('canvas');
    out.width = Math.max(2, Math.round(width * dpr));
    out.height = Math.max(2, Math.round(height * dpr));
    const ctx = out.getContext('2d') as CanvasRenderingContext2D;
    if (!rendered) {
      drawSky(ctx, [0, 0, out.width, out.height], out.height * 0.6, 1);
      return { canvas: out, project: () => [0, 0, 0], sunXY: [0, 0, 0], side: 1, hz: out.height * 0.6 };
    }
    const hz = rendered.hz * dpr;
    drawSky(ctx, [0, 0, out.width, out.height], hz, rendered.side);
    ctx.drawImage(rendered.canvas, 0, 0, out.width, out.height);
    return {
      canvas: out,
      project: rendered.project,
      sunXY: rendered.sunXY,
      side: rendered.side,
      hz: rendered.hz,
    };
  },
  renderPlateInk(model, width, height, dpr, style): PlateGLRenderResult {
    const rendered = renderToCanvas(model, width, height, dpr, true);
    const out = document.createElement('canvas');
    out.width = Math.max(2, Math.round(width * dpr));
    out.height = Math.max(2, Math.round(height * dpr));
    const ctx = out.getContext('2d') as CanvasRenderingContext2D;
    ctx.fillStyle = (style?.paper as string) ?? '#fffdf6';
    ctx.fillRect(0, 0, out.width, out.height);
    if (rendered) {
      ctx.globalAlpha = (style?.alpha as number) ?? 0.85;
      ctx.drawImage(rendered.canvas, 0, 0, out.width, out.height);
      ctx.globalAlpha = 1;
    }
    return {
      canvas: out,
      project: rendered?.project ?? (() => [0, 0, 0]),
      sunXY: rendered?.sunXY,
      side: rendered?.side,
      hz: rendered?.hz,
    };
  },
};

/** 释放某个模型占用的 GPU 资源（供宿主在切换实验时调用） */
export function disposePlateScene(key: string): void {
  const built = sceneCache.get(key);
  if (!built) return;
  for (const item of built.disposables) {
    try {
      item.dispose();
    } catch {
      /* 忽略 */
    }
  }
  sceneCache.delete(key);
}
