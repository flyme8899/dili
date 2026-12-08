/**
 * `/solar` 太阳系的座位表（Pattern B · 基于 `createWorldSceneModule`）。
 *
 * - 深空星野穹顶（星点粒子 + 银河带 Shader）+ 发光太阳（米粒组织噪声 + 日冕 + 光晕）；
 * - 八大行星程序化纹理（类地岩质 / 气态条纹 / 冰巨星）、土星环、小行星带 InstancedMesh；
 * - 绿色半透明宜居带环形带、地球大气壳层与「离太阳远近 → 冰雪 / 干旱」实时着色；
 * - 中国航天器微缩：天宫（近地轨道空间站）、嫦娥（地月转移 + 月面着陆器）、天问（地火转移弧）；
 * - 4 级天体尺度（轨道半径按 `au^exp` 对数压缩）+ 点击行星聚焦读参数；
 * - 明暗主题：暗色主题下压暗星野与曝光（`data-theme` 实时读取）。
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, World3DDefinition } from '@/contracts/scene3d';
import { createWorldSceneModule, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { asTexture, canvas2d, clamp, lerp, rng, smooth } from '@/components/three/room3d';
import { createEarthTexture, DEG } from '@/components/three/globeUtils';

const V3 = THREE.Vector3;

// ───────────────────────── 状态读取工具 ─────────────────────────
const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
const str = (value: unknown, fallback: string): string => (typeof value === 'string' && value ? value : fallback);
const isDark = (): boolean => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

// ───────────────────────── 天体数据（真实比例 + 示意放大） ─────────────────────────
interface PlanetDef {
  key: string;
  name: string;
  /** 距太阳（天文单位） */
  au: number;
  /** 示意半径（世界单位） */
  radius: number;
  /** 真实半径（地球 = 1） */
  realRadius: number;
  /** 公转周期（年） */
  period: number;
  color: string;
  accent: string;
  kind: 'rock' | 'gas' | 'ice';
  tilt: number;
  temp: string;
  seed: number;
  ring?: { inner: number; outer: number };
}

const PLANETS: readonly PlanetDef[] = [
  { key: 'mercury', name: '水星', au: 0.39, radius: 0.09, realRadius: 0.38, period: 0.241, color: '#9c948a', accent: '#6f675f', kind: 'rock', tilt: 0.03, temp: '-180 ~ 430 ℃', seed: 11 },
  { key: 'venus', name: '金星', au: 0.72, radius: 0.14, realRadius: 0.95, period: 0.615, color: '#e2c07a', accent: '#b98c46', kind: 'rock', tilt: 177, temp: '约 465 ℃', seed: 23 },
  { key: 'earth', name: '地球', au: 1, radius: 0.15, realRadius: 1, period: 1, color: '#2f6fb0', accent: '#3d7a4f', kind: 'rock', tilt: 23.5, temp: '约 15 ℃', seed: 37 },
  { key: 'mars', name: '火星', au: 1.52, radius: 0.11, realRadius: 0.53, period: 1.881, color: '#c0583a', accent: '#7d2f1d', kind: 'rock', tilt: 25.2, temp: '约 -63 ℃', seed: 41 },
  { key: 'jupiter', name: '木星', au: 5.2, radius: 0.5, realRadius: 11.2, period: 11.86, color: '#d9b68a', accent: '#a05a3a', kind: 'gas', tilt: 3.1, temp: '约 -110 ℃', seed: 53 },
  { key: 'saturn', name: '土星', au: 9.58, radius: 0.42, realRadius: 9.45, period: 29.46, color: '#e4cf9c', accent: '#a8905c', kind: 'gas', tilt: 26.7, temp: '约 -140 ℃', seed: 67, ring: { inner: 1.32, outer: 2.3 } },
  { key: 'uranus', name: '天王星', au: 19.2, radius: 0.28, realRadius: 4, period: 84.01, color: '#a9dfe6', accent: '#6fb4c2', kind: 'ice', tilt: 97.8, temp: '约 -195 ℃', seed: 71 },
  { key: 'neptune', name: '海王星', au: 30.05, radius: 0.27, realRadius: 3.88, period: 164.8, color: '#4f79d8', accent: '#2b3f96', kind: 'ice', tilt: 28.3, temp: '约 -200 ℃', seed: 83 },
];

/** 4 级天体尺度：轨道半径 = k · au^exp（exp 越大越接近真实比例） */
interface ScaleLevel {
  name: string;
  exp: number;
  k: number;
  sun: number;
  size: number;
  dist: number;
}
const LEVELS: readonly ScaleLevel[] = [
  { name: '太阳系全景', exp: 0.55, k: 3.2, sun: 1.15, size: 1, dist: 66 },
  { name: '内太阳系', exp: 0.8, k: 1.6, sun: 0.55, size: 1.1, dist: 22 },
  { name: '地月系', exp: 0.8, k: 1.6, sun: 0.34, size: 1.2, dist: 4.4 },
  { name: '太阳近景', exp: 0.55, k: 3.2, sun: 1.15, size: 1, dist: 8.6 },
];

const HZ_INNER = 0.95;
const HZ_OUTER = 1.67;
const EARTH_YEAR_SEC = 26;

type ViewKey = 'overview' | 'ecliptic' | 'earth' | 'habitable';
const normalizeView = (key: string): ViewKey => {
  switch (key) {
    case 'ecliptic':
    case 'top':
    case 'north':
    case 'south':
      return 'ecliptic';
    case 'earth':
    case 'section':
      return 'earth';
    case 'habitable':
      return 'habitable';
    default:
      return 'overview';
  }
};

type MissionId = 'none' | 'tiangong' | 'change' | 'tianwen';
const MISSIONS: ReadonlyArray<{ id: MissionId; name: string; note: string }> = [
  { id: 'none', name: '不显示', note: '' },
  { id: 'tiangong', name: '天宫空间站', note: '近地轨道 · 约 400 千米' },
  { id: 'change', name: '嫦娥探月', note: '地月转移 → 月面着陆' },
  { id: 'tianwen', name: '天问探火', note: '地火转移轨道' },
];

// ───────────────────────── GLSL ─────────────────────────
const NOISE_GLSL = `
  float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n3(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
`;

const DOME_VS = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DOME_FS = `
  uniform vec3 uBase, uBand; uniform float uTime, uDim;
  varying vec3 vDir;
  ${NOISE_GLSL}
  void main() {
    vec3 d = normalize(vDir);
    vec3 axis = normalize(vec3(0.28, 0.88, 0.38));
    float h = abs(dot(d, axis));
    float band = exp(-pow(h / 0.24, 2.0));
    float n = fbm3(d * 3.1 + vec3(0.0, uTime * 0.012, 0.0));
    float dust = fbm3(d * 7.3 + 3.1);
    vec3 col = uBase + uBand * band * (0.25 + 1.1 * n) * (0.45 + 0.75 * dust);
    gl_FragColor = vec4(col * uDim, 1.0);
    #include <colorspace_fragment>
  }
`;

const STAR_VS = `
  attribute float aSize; attribute float aPhase; attribute vec3 aTint;
  uniform float uTime, uPx;
  varying float vTw; varying vec3 vTint;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vTw = 0.7 + 0.3 * sin(uTime * 1.6 + aPhase);
    vTint = aTint;
    gl_PointSize = aSize * uPx;
  }
`;

const STAR_FS = `
  uniform float uDim;
  varying float vTw; varying vec3 vTint;
  void main() {
    float a = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(vTint * vTw * uDim, a);
  }
`;

const SUN_VS = `
  varying vec3 vN; varying vec3 vP;
  void main() {
    vN = normalize(normalMatrix * normal);
    vP = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SUN_FS = `
  uniform vec3 uHot, uWarm, uCool; uniform float uTime, uGain;
  varying vec3 vN; varying vec3 vP;
  ${NOISE_GLSL}
  void main() {
    float n = fbm3(vP * 3.2 + vec3(0.0, uTime * 0.16, 0.0));
    float g = fbm3(vP * 9.0 - vec3(uTime * 0.22, 0.0, 0.0));
    float limb = pow(clamp(vN.z, 0.0, 1.0), 0.45);
    vec3 col = mix(uCool, uWarm, smoothstep(0.25, 0.75, n));
    col = mix(col, uHot, smoothstep(0.55, 0.95, g) * 0.75);
    col *= (0.62 + 0.5 * limb) * uGain;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const CORONA_FS = `
  uniform vec3 uColor; uniform float uPower, uAlpha;
  varying vec3 vN; varying vec3 vP;
  void main() {
    float rim = 1.0 - clamp(vN.z, 0.0, 1.0);
    float a = pow(rim, uPower) * uAlpha;
    gl_FragColor = vec4(uColor * a, a);
    #include <colorspace_fragment>
  }
`;

const BODY_VS = `
  varying vec2 vUv; varying vec3 vWN; varying vec3 vWP; varying vec3 vVN;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWP = wp.xyz;
    vWN = normalize(mat3(modelMatrix) * normal);
    vVN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BODY_FS = `
  uniform sampler2D uMap; uniform vec3 uSun, uTint; uniform float uIce, uDry, uIsEarth, uNight, uDim, uGlow;
  varying vec2 vUv; varying vec3 vWN; varying vec3 vWP;
  void main() {
    vec3 n = normalize(vWN);
    vec3 l = normalize(uSun - vWP);
    float d = dot(n, l);
    float day = smoothstep(-0.14, 0.24, d);
    vec4 tex = texture2D(uMap, vUv);
    vec3 base = tex.rgb;
    if (uIsEarth > 0.5) {
      float lat = vUv.y * 2.0 - 1.0;
      float isLand = smoothstep(-0.02, 0.06, tex.r - tex.b);
      // 干旱：陆地转成沙黄
      base = mix(base, vec3(0.74, 0.56, 0.3), uDry * isLand * 0.9);
      // 冰雪：极地冰盖向低纬扩张
      float edge = mix(0.97, -0.05, uIce);
      float ice = smoothstep(edge, edge + 0.1, abs(lat));
      base = mix(base, vec3(0.9, 0.95, 1.0), ice * 0.95);
    }
    base = mix(base, uTint, 0.08);
    float lit = mix(0.035 + uNight, 1.12, day);
    vec3 col = base * lit;
    // 晨昏线附近一圈暖色散射
    col += vec3(1.0, 0.42, 0.16) * 0.22 * smoothstep(-0.02, 0.1, d) * (1.0 - smoothstep(0.1, 0.42, d));
    col += base * uGlow;
    gl_FragColor = vec4(col * uDim, 1.0);
    #include <colorspace_fragment>
  }
`;

const ATMO_FS = `
  uniform vec3 uColor; uniform float uAlpha, uDay;
  varying vec3 vVN;
  void main() {
    float rim = 1.0 - clamp(vVN.z, 0.0, 1.0);
    float a = pow(rim, 2.4) * uAlpha * (0.35 + 0.65 * uDay);
    gl_FragColor = vec4(uColor * a, a);
    #include <colorspace_fragment>
  }
`;

const BAND_FS = `
  uniform vec3 uColor; uniform float uAlpha, uTime;
  varying vec2 vUv;
  void main() {
    float r = vUv.x;
    float edge = smoothstep(0.0, 0.16, r) * (1.0 - smoothstep(0.84, 1.0, r));
    float pulse = 0.82 + 0.18 * sin(uTime * 1.3 + r * 9.0);
    float a = edge * uAlpha * pulse;
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }
`;

// ───────────────────────── 程序化行星纹理 ─────────────────────────
function paintBody(renderer: THREE.WebGLRenderer, def: PlanetDef): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const [canvas, ctx] = canvas2d(W, H);
  const rand = rng(def.seed);
  ctx.fillStyle = def.color;
  ctx.fillRect(0, 0, W, H);
  if (def.kind === 'gas' || def.kind === 'ice') {
    const bands = def.kind === 'gas' ? 26 : 12;
    for (let i = 0; i < bands; i += 1) {
      const y = (i / bands) * H;
      const h = (H / bands) * (0.6 + rand() * 1.4);
      ctx.globalAlpha = 0.25 + rand() * 0.4;
      ctx.fillStyle = rand() < 0.5 ? def.accent : '#fff6e2';
      ctx.fillRect(0, y, W, h);
    }
    ctx.globalAlpha = 1;
    // 条纹湍流
    for (let i = 0; i < 90; i += 1) {
      const y = rand() * H;
      const amp = 2 + rand() * 6;
      const phase = rand() * 6.28;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const yy = y + Math.sin((x / W) * Math.PI * 2 * (1 + Math.floor(rand() * 2)) + phase) * amp;
        if (x) ctx.lineTo(x, yy);
        else ctx.moveTo(x, yy);
      }
      ctx.strokeStyle = rand() < 0.5 ? `rgba(255,240,214,${0.05 + rand() * 0.12})` : `rgba(60,30,10,${0.05 + rand() * 0.12})`;
      ctx.lineWidth = 1 + rand() * 3;
      ctx.stroke();
    }
    if (def.key === 'jupiter') {
      // 大红斑
      const g = ctx.createRadialGradient(W * 0.62, H * 0.64, 2, W * 0.62, H * 0.64, 34);
      g.addColorStop(0, 'rgba(190,82,48,.9)');
      g.addColorStop(1, 'rgba(190,82,48,0)');
      ctx.fillStyle = g;
      ctx.fillRect(W * 0.62 - 40, H * 0.64 - 24, 80, 48);
    }
  } else {
    for (let i = 0; i < 240; i += 1) {
      const x = rand() * W;
      const y = rand() * H;
      const r = 4 + rand() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const tone = rand() < 0.5 ? def.accent : '#ffffff';
      g.addColorStop(0, `${tone}44`);
      g.addColorStop(1, `${tone}00`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 46; i += 1) {
      const x = rand() * W;
      const y = 20 + rand() * (H - 40);
      const r = 2 + rand() * 7;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20,14,10,.22)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - r * 0.2, y - r * 0.2, r * 0.72, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,246,230,.14)';
      ctx.fill();
    }
    if (def.key === 'mars') {
      ctx.fillStyle = 'rgba(250,250,255,.75)';
      ctx.fillRect(0, 0, W, 9);
      ctx.fillRect(0, H - 9, W, 9);
    }
  }
  const texture = asTexture(canvas, renderer);
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function ringTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const [canvas, ctx] = canvas2d(256, 8);
  const rand = rng(97);
  for (let x = 0; x < 256; x += 1) {
    const u = x / 255;
    const gap = u > 0.56 && u < 0.62 ? 0.15 : 1;
    const a = (0.25 + 0.6 * rand()) * gap * smooth(0, 0.06, u) * (1 - smooth(0.9, 1, u));
    ctx.fillStyle = `rgba(${216 + Math.round(rand() * 30)},${190 + Math.round(rand() * 30)},${140 + Math.round(rand() * 30)},${a.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, 8);
  }
  const texture = asTexture(canvas, renderer);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function glowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = canvas2d(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,246,214,1)');
  g.addColorStop(0.22, 'rgba(255,206,120,.62)');
  g.addColorStop(0.55, 'rgba(255,150,60,.16)');
  g.addColorStop(1, 'rgba(255,140,50,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// ───────────────────────── 世界构建 ─────────────────────────
interface PlanetNode {
  def: PlanetDef;
  group: THREE.Group;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  orbit: THREE.LineLoop;
  angle: number;
  radius: number;
}

async function buildWorld(host: WorldHostContext): Promise<World3DDefinition<BaseLab3DState>> {
  const { renderer } = host;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.05;
  const system = new THREE.Group();
  scene.add(system);

  // ── 星野穹顶 + 银河带 ──
  const domeU = {
    uBase: { value: new THREE.Color('#05070f') },
    uBand: { value: new THREE.Color('#3a4a7a') },
    uTime: { value: 0 },
    uDim: { value: 1 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(180, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: domeU,
      vertexShader: DOME_VS,
      fragmentShader: DOME_FS,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  dome.renderOrder = -10;
  scene.add(dome);

  const starCount = host.coarse ? 1400 : 3200;
  const starPos = new Float32Array(starCount * 3);
  const starSize = new Float32Array(starCount);
  const starPhase = new Float32Array(starCount);
  const starTint = new Float32Array(starCount * 3);
  const rand = rng(20241208);
  for (let i = 0; i < starCount; i += 1) {
    const u = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    starPos[i * 3] = Math.cos(a) * s * 170;
    starPos[i * 3 + 1] = u * 170;
    starPos[i * 3 + 2] = Math.sin(a) * s * 170;
    starSize[i] = 1.1 + Math.pow(rand(), 3) * 3.4;
    starPhase[i] = rand() * 6.28;
    const warm = rand();
    starTint[i * 3] = 0.75 + warm * 0.25;
    starTint[i * 3 + 1] = 0.78 + warm * 0.14;
    starTint[i * 3 + 2] = 1 - warm * 0.28;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
  starGeo.setAttribute('aTint', new THREE.BufferAttribute(starTint, 3));
  const starU = { uTime: { value: 0 }, uPx: { value: 1 }, uDim: { value: 1 } };
  const stars = new THREE.Points(
    starGeo,
    new THREE.ShaderMaterial({
      uniforms: starU,
      vertexShader: STAR_VS,
      fragmentShader: STAR_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  scene.add(stars);

  // ── 太阳 ──
  const sunG = new THREE.Group();
  system.add(sunG);
  const sunU = {
    uHot: { value: new THREE.Color('#fffbe8') },
    uWarm: { value: new THREE.Color('#ffc24a') },
    uCool: { value: new THREE.Color('#f07a1c') },
    uTime: { value: 0 },
    uGain: { value: 1 },
  };
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 48),
    new THREE.ShaderMaterial({ uniforms: sunU, vertexShader: SUN_VS, fragmentShader: SUN_FS }),
  );
  sunG.add(sunMesh);
  const coronaU = { uColor: { value: new THREE.Color('#ff9b3c') }, uPower: { value: 2.2 }, uAlpha: { value: 0.9 } };
  const corona = new THREE.Mesh(
    new THREE.SphereGeometry(1.22, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: coronaU,
      vertexShader: SUN_VS,
      fragmentShader: CORONA_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    }),
  );
  sunG.add(corona);
  const sunGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.85,
    }),
  );
  sunG.add(sunGlow);
  const sunLight = new THREE.PointLight(0xfff0d0, 60, 0, 1.2);
  sunG.add(sunLight);

  // ── 行星 ──
  const earth = createEarthTexture(renderer, { width: 2048, height: 1024 });
  const bodyGeo = new THREE.SphereGeometry(1, 64, 48);
  const orbitGeo = new THREE.BufferGeometry();
  {
    const pts: number[] = [];
    for (let i = 0; i < 180; i += 1) {
      const a = (i / 180) * Math.PI * 2;
      pts.push(Math.cos(a), 0, -Math.sin(a));
    }
    orbitGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  }
  const nodes: PlanetNode[] = PLANETS.map((def, index) => {
    const group = new THREE.Group();
    system.add(group);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: def.key === 'earth' ? earth.texture : paintBody(renderer, def) },
        uSun: { value: new V3() },
        uTint: { value: new THREE.Color(def.accent) },
        uIce: { value: 0 },
        uDry: { value: 0 },
        uIsEarth: { value: def.key === 'earth' ? 1 : 0 },
        uNight: { value: 0 },
        uDim: { value: 1 },
        uGlow: { value: 0 },
      },
      vertexShader: BODY_VS,
      fragmentShader: BODY_FS,
    });
    const mesh = new THREE.Mesh(bodyGeo, material);
    mesh.userData.planetIndex = index;
    mesh.rotation.z = def.tilt * DEG;
    group.add(mesh);
    const orbit = new THREE.LineLoop(
      orbitGeo,
      new THREE.LineBasicMaterial({ color: 0x8fa6c8, transparent: true, opacity: 0.34, depthWrite: false }),
    );
    system.add(orbit);
    return { def, group, mesh, material, orbit, angle: (index * 2.399963 + 0.6) % (Math.PI * 2), radius: def.radius };
  });
  const earthNode = nodes[2];

  // 土星环
  const saturnRing = new THREE.Mesh(
    new THREE.RingGeometry(PLANETS[5].ring?.inner ?? 1.3, PLANETS[5].ring?.outer ?? 2.3, 96, 1),
    new THREE.MeshBasicMaterial({
      map: ringTexture(renderer),
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      opacity: 0.9,
    }),
  );
  {
    const pos = saturnRing.geometry.attributes.position;
    const uv = saturnRing.geometry.attributes.uv;
    const inner = PLANETS[5].ring?.inner ?? 1.3;
    const outer = PLANETS[5].ring?.outer ?? 2.3;
    for (let i = 0; i < pos.count; i += 1) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      uv.setXY(i, (r - inner) / (outer - inner), 0.5);
    }
    uv.needsUpdate = true;
  }
  saturnRing.rotation.x = Math.PI / 2;
  nodes[5].mesh.add(saturnRing);

  // 地球大气壳层 + 月球
  const atmoU = { uColor: { value: new THREE.Color('#7fc4ff') }, uAlpha: { value: 0.7 }, uDay: { value: 1 } };
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(1.08, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: atmoU,
      vertexShader: BODY_VS,
      fragmentShader: ATMO_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    }),
  );
  earthNode.group.add(atmo);
  const moonG = new THREE.Group();
  earthNode.group.add(moonG);
  const moonMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: paintBody(renderer, { ...PLANETS[0], key: 'moon', color: '#c9c5bd', accent: '#8b877f', seed: 131 }) },
      uSun: { value: new V3() },
      uTint: { value: new THREE.Color('#8b877f') },
      uIce: { value: 0 },
      uDry: { value: 0 },
      uIsEarth: { value: 0 },
      uNight: { value: 0 },
      uDim: { value: 1 },
      uGlow: { value: 0 },
    },
    vertexShader: BODY_VS,
    fragmentShader: BODY_FS,
  });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), moonMat);
  moonG.add(moon);

  // ── 小行星带 ──
  const beltCount = host.coarse ? 420 : 1100;
  const belt = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshLambertMaterial({ color: 0x8a7f72, flatShading: true }),
    beltCount,
  );
  const beltRand = rng(4242);
  const beltData: Array<{ r: number; a: number; y: number; s: number }> = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < beltCount; i += 1) {
    const u = beltRand();
    beltData.push({
      r: 0.62 + u * 0.36,
      a: beltRand() * Math.PI * 2,
      y: (beltRand() - 0.5) * 0.05,
      s: 0.012 + Math.pow(beltRand(), 3) * 0.05,
    });
  }
  const beltG = new THREE.Group();
  beltG.add(belt);
  system.add(beltG);

  // ── 宜居带 ──
  const bandU = { uColor: { value: new THREE.Color('#3fbf7f') }, uAlpha: { value: 0.2 }, uTime: { value: 0 } };
  const hzGeo = new THREE.RingGeometry(1, 2, 128, 1);
  {
    const pos = hzGeo.attributes.position;
    const uv = hzGeo.attributes.uv;
    for (let i = 0; i < pos.count; i += 1) uv.setXY(i, (Math.hypot(pos.getX(i), pos.getY(i)) - 1) / 1, 0.5);
    uv.needsUpdate = true;
  }
  const hzBand = new THREE.Mesh(
    hzGeo,
    new THREE.ShaderMaterial({
      uniforms: bandU,
      vertexShader: DOME_VS.replace('vDir = position;', 'vDir = position; vUv = uv;').replace(
        'varying vec3 vDir;',
        'varying vec3 vDir; varying vec2 vUv;',
      ),
      fragmentShader: BAND_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  // 宜居带几何按当前尺度的内外半径重建（保持真圆环；不能用 scale(rIn, rOut, 1) 拉成椭圆）
  let hzKey = '';
  const setHzBand = (inner: number, outer: number): void => {
    const key = `${inner.toFixed(4)}|${outer.toFixed(4)}`;
    if (key === hzKey) return;
    hzKey = key;
    const geo = new THREE.RingGeometry(inner, outer, 128, 1);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i += 1) uv.setXY(i, (Math.hypot(pos.getX(i), pos.getY(i)) - inner) / Math.max(1e-6, outer - inner), 0.5);
    uv.needsUpdate = true;
    hzBand.geometry.dispose();
    hzBand.geometry = geo;
  };
  hzBand.rotation.x = -Math.PI / 2;
  hzBand.position.y = -0.002;
  hzBand.scale.set(1, 1, 1);
  system.add(hzBand);

  // ── 航天器 ──
  const missionG = new THREE.Group();
  system.add(missionG);
  const stationG = new THREE.Group();
  const stationBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: '#e9e4d8', metalness: 0.5, roughness: 0.4 }),
  );
  stationBody.rotation.z = Math.PI / 2;
  const panelMat = new THREE.MeshStandardMaterial({ color: '#2b4f9c', metalness: 0.6, roughness: 0.3, emissive: '#0d1d45' });
  const panelA = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.5), panelMat);
  const panelB = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.3, 0.12), panelMat);
  panelA.position.set(0, 0, 0);
  panelB.position.set(0, 0.18, 0);
  stationG.add(stationBody, panelA, panelB);
  const stationOrbit = new THREE.LineLoop(
    orbitGeo,
    new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  const stationRing = new THREE.Group();
  stationRing.add(stationOrbit, stationG);
  stationRing.rotation.x = 41.5 * DEG;
  earthNode.group.add(stationRing);

  const changeG = new THREE.Group();
  moonG.add(changeG);
  const arcPts: number[] = [];
  for (let i = 0; i <= 48; i += 1) {
    const u = i / 48;
    arcPts.push(0.476 + u * 0.524, Math.sin(u * Math.PI) * 0.22, 0);
  }
  const changeArc = new THREE.Line(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(arcPts, 3)),
    new THREE.LineBasicMaterial({ color: 0x9be3ff, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  changeG.add(changeArc);
  const lander = new THREE.Mesh(
    new THREE.ConeGeometry(0.05, 0.09, 6),
    new THREE.MeshStandardMaterial({ color: '#f0c75e', metalness: 0.6, roughness: 0.35, emissive: '#5a3d08' }),
  );
  changeG.add(lander);

  const tianwenG = new THREE.Group();
  system.add(tianwenG);
  const twArc = new THREE.Line(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(65 * 3), 3)),
    new THREE.LineBasicMaterial({ color: 0xff9d6b, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  twArc.frustumCulled = false;
  tianwenG.add(twArc);
  const probe = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.09, 0),
    new THREE.MeshStandardMaterial({ color: '#ffb38a', metalness: 0.5, roughness: 0.4, emissive: '#5a1f08' }),
  );
  tianwenG.add(probe);

  const pickables: THREE.Object3D[] = [sunMesh, ...nodes.map((node) => node.mesh)];
  const scratch = new V3();
  const sunWorld = new V3();
  const camPos = new V3(0, 20, 50);
  let focusIndex = 2;
  let lastBeltKey = '';

  const orbitRadius = (au: number, lv: number): number => LEVELS[lv].k * Math.pow(au, LEVELS[lv].exp);

  const layout = (lv: number, realSize: boolean, auDist: number, focus: number): void => {
    const spec = LEVELS[lv];
    sunG.scale.setScalar(spec.sun);
    sunGlow.scale.setScalar(5.4);
    sunLight.intensity = 46 * spec.sun * spec.sun;
    setHzBand(orbitRadius(HZ_INNER, lv), orbitRadius(HZ_OUTER, lv));
    nodes.forEach((node, index) => {
      const au = index === 2 ? auDist : node.def.au;
      const radius = orbitRadius(au, lv);
      node.orbit.scale.set(radius, 1, radius);
      node.orbit.position.y = -0.004;
      let size = (realSize ? node.def.realRadius * 0.12 : node.def.radius) * spec.size;
      if (index === focus) size *= 1.5;
      if (lv === 2 && index === 2) size *= 2.5;
      if (realSize && index !== 2) size = Math.min(size, 1.5);
      node.radius = size;
      node.mesh.scale.setScalar(size);
      if (index === 5) saturnRing.scale.setScalar(1);
    });
    const beltKey = `${lv}`;
    if (beltKey !== lastBeltKey) {
      lastBeltKey = beltKey;
      const inner = orbitRadius(2.2, lv);
      const outer = orbitRadius(3.2, lv);
      beltData.forEach((item, index) => {
        const r = lerp(inner, outer, (item.r - 0.62) / 0.36);
        dummy.position.set(Math.cos(item.a) * r, item.y * r, -Math.sin(item.a) * r);
        dummy.rotation.set(item.a * 3, item.a * 5, item.a * 7);
        dummy.scale.setScalar(item.s * (lv === 0 ? 1 : 0.6));
        dummy.updateMatrix();
        belt.setMatrixAt(index, dummy.matrix);
      });
      belt.instanceMatrix.needsUpdate = true;
      belt.computeBoundingSphere();
    }
  };

  const world: ThemedWorld3DDefinition<BaseLab3DState> = {
    scene,
    exposure: 1,
    style: { bgTop: '#070b18', bgBottom: '#0d1326' },
    theme: { dark: { bgTop: '#03050c', bgBottom: '#070b16', exposure: 0.95, envIntensity: 0.04 } },
    cam: { fov: 35, near: 0.05, far: 520, dist: [1.2, 130], el: [-80, 88], az: [-180, 180] },
    clampCam(position) {
      camPos.copy(position);
    },
    poseKey(state) {
      const view = normalizeView(str(state.view, 'overview'));
      const lv = clamp(Math.round(num(state.scaleLevel, 0)), 0, 3);
      const focus = clamp(Math.round(num(state.planetOrder, 3)) - 1, 0, 7);
      const follow = view === 'earth' ? Math.round((earthNode.angle / DEG) / 4) : 0;
      return `${view}|${lv}|${focus}|${follow}`;
    },
    pose(state, viewKey) {
      const view = normalizeView(viewKey);
      const lv = clamp(Math.round(num(state.scaleLevel, 0)), 0, 3);
      const spec = LEVELS[lv];
      const target = new V3(0, 0, 0);
      let az = 24;
      let el = 30;
      let dist = spec.dist;
      if (view === 'ecliptic') {
        az = 0;
        el = 86;
      } else if (view === 'earth') {
        target.copy(earthNode.group.position);
        az = 20;
        el = 16;
        dist = lv === 2 ? spec.dist : 3.4;
      } else if (view === 'habitable') {
        az = 0;
        el = 58;
        dist = spec.dist * 0.6;
      } else if (lv === 2) {
        target.copy(earthNode.group.position);
        az = 26;
        el = 22;
      }
      return { target, az, el, dist };
    },
    update(state, dt, elapsed) {
      const lv = clamp(Math.round(num(state.scaleLevel, 0)), 0, 3);
      focusIndex = clamp(Math.round(num(state.planetOrder, 3)) - 1, 0, 7);
      const realSize = bool(state.realSize, false);
      const auDist = clamp(num(state.auDist, 1), 0.3, 2.4);
      const run = bool(state.orbitRun, bool(state.play, true));
      const atm = clamp(num(state.atmGreenhouse, 1), 0, 2);
      const mission = str(state.missionId, 'none') as MissionId;
      const dark = isDark();

      layout(lv, realSize, auDist, focusIndex);

      // 公转
      const step = run ? dt : 0;
      nodes.forEach((node, index) => {
        node.angle += (step * Math.PI * 2) / (node.def.period * EARTH_YEAR_SEC);
        const au = index === 2 ? auDist : node.def.au;
        const r = orbitRadius(au, lv);
        node.group.position.set(Math.cos(node.angle) * r, 0, -Math.sin(node.angle) * r);
        node.mesh.rotation.y += dt * (index === 2 ? 0.5 : 0.35);
        const focus = index === focusIndex ? 1 : 0;
        node.material.uniforms.uGlow.value = lerp(node.material.uniforms.uGlow.value as number, focus * 0.16, 0.15);
        node.material.uniforms.uDim.value = dark ? 0.92 : 1;
      });
      beltG.rotation.y += dt * 0.035;

      // 地球：离太阳远近 → 温度 → 冰雪 / 干旱
      const tempC = 255 / Math.sqrt(auDist) - 273 + atm * 33;
      const ice = clamp(0.12 + (5 - tempC) / 45, 0, 1);
      const dry = clamp((tempC - 20) / 40, 0, 1);
      earthNode.material.uniforms.uIce.value = lerp(earthNode.material.uniforms.uIce.value as number, ice, 0.12);
      earthNode.material.uniforms.uDry.value = lerp(earthNode.material.uniforms.uDry.value as number, dry, 0.12);
      atmoU.uAlpha.value = lerp(atmoU.uAlpha.value, 0.2 + atm * 0.5, 0.12);
      atmo.scale.setScalar(earthNode.radius * (1 + 0.02 + atm * 0.035));

      // 太阳与光照方向
      sunU.uTime.value = elapsed;
      sunU.uGain.value = dark ? 0.92 : 1.05;
      sunWorld.set(0, 0, 0);
      for (const node of nodes) {
        node.material.uniforms.uSun.value.copy(sunWorld);
        node.mesh.updateMatrixWorld();
      }
      moonMat.uniforms.uSun.value.copy(sunWorld);
      atmoU.uDay.value = 1;

      // 月球
      const moonDist = earthNode.radius * 2.1;
      moonG.rotation.y = elapsed * 0.5;
      moon.scale.setScalar(earthNode.radius * 0.27);
      moon.position.set(moonDist, 0, 0);

      // 宜居带
      const inHz = auDist >= HZ_INNER && auDist <= HZ_OUTER;
      bandU.uTime.value = elapsed;
      bandU.uAlpha.value = lerp(bandU.uAlpha.value, inHz ? 0.22 : 0.1, 0.1);
      bandU.uColor.value.set(inHz ? '#3fbf7f' : '#c9a13a');

      // 航天器
      stationRing.visible = mission === 'tiangong';
      changeG.visible = mission === 'change';
      tianwenG.visible = mission === 'tianwen';
      if (mission === 'tiangong') {
        const r = earthNode.radius * 1.32;
        stationOrbit.scale.set(r, 1, r);
        stationG.position.set(Math.cos(elapsed * 1.4) * r, 0, -Math.sin(elapsed * 1.4) * r);
        stationG.rotation.y = elapsed * 1.4;
        stationG.scale.setScalar(Math.max(0.6, earthNode.radius * 5));
      } else if (mission === 'change') {
        changeArc.scale.set(moonDist, moonDist * 0.5, moonDist);
        lander.position.set(moonDist, moon.position.y + earthNode.radius * 0.3, 0);
        lander.scale.setScalar(Math.max(0.5, earthNode.radius * 4));
      } else if (mission === 'tianwen') {
        const rE = orbitRadius(auDist, lv);
        const rM = orbitRadius(PLANETS[3].au, lv);
        const attr = twArc.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i <= 64; i += 1) {
          const u = i / 64;
          const a = earthNode.angle + u * Math.PI;
          const r = lerp(rE, rM, smooth(0, 1, u));
          attr.setXYZ(i, Math.cos(a) * r, Math.sin(u * Math.PI) * r * 0.06, -Math.sin(a) * r);
        }
        attr.needsUpdate = true;
        const u = (elapsed * 0.12) % 1;
        const a = earthNode.angle + u * Math.PI;
        const r = lerp(rE, rM, smooth(0, 1, u));
        probe.position.set(Math.cos(a) * r, Math.sin(u * Math.PI) * r * 0.06, -Math.sin(a) * r);
        probe.rotation.y = elapsed * 2;
      }

      // 主题与星空（穹顶与星点跟随相机，避免视差）
      dome.position.copy(camPos);
      stars.position.copy(camPos);
      domeU.uTime.value = elapsed;
      domeU.uDim.value = dark ? 0.8 : 1;
      starU.uTime.value = elapsed;
      starU.uPx.value = Math.min(2.5, renderer.getPixelRatio()) * (host.coarse ? 0.9 : 1.1);
      starU.uDim.value = dark ? 0.85 : 1;
      coronaU.uAlpha.value = dark ? 0.8 : 0.95;
    },
    labels(helper, state, alpha) {
      const lv = clamp(Math.round(num(state.scaleLevel, 0)), 0, 3);
      const spec = LEVELS[lv];
      const atm = clamp(num(state.atmGreenhouse, 1), 0, 2);
      const auDist = clamp(num(state.auDist, 1), 0.3, 2.4);
      const mission = str(state.missionId, 'none') as MissionId;
      const sunAt = helper.scr(scratch.set(0, spec.sun * 1.28, 0));
      if (sunAt) helper.tag('sun', '太阳', sunAt.x, sunAt.y, { dot: '#f2a93b', op: alpha, size: 0.95 });

      nodes.forEach((node, index) => {
        const p = scratch.copy(node.group.position);
        p.y += node.radius * 1.5 + 0.02;
        const at = helper.scr(p);
        if (!at) return;
        const focused = index === focusIndex;
        helper.tag(`p${index}`, node.def.name, at.x, at.y, {
          dot: node.def.color,
          op: alpha * (focused ? 1 : 0.85),
          size: focused ? 1.02 : 0.86,
          fill: focused ? 'rgba(255,250,236,.94)' : undefined,
          color: focused ? '#2f261e' : undefined,
        });
      });

      // 聚焦行星参数卡
      const node = nodes[focusIndex];
      const base = helper.scr(scratch.copy(node.group.position));
      if (base) {
        const x1 = clamp(base.x + helper.VW * 0.16, 40, helper.VW - 40);
        const y1 = clamp(base.y - helper.VH * 0.14, 40, helper.VH - 40);
        helper.note(
          'focus',
          base.x,
          base.y,
          x1,
          y1,
          `${node.def.name} · 距太阳 ${node.def.au} AU · 公转 ${node.def.period} 年`,
          { key: node.def.color, op: alpha },
        );
        helper.hand('focus-temp', node.def.temp, x1 + 12, y1 + helper.fs * 1.5, {
          align: 'left',
          size: 0.8,
          color: '#f6efe0',
          op: alpha * 0.9,
        });
      }

      // 地球读数
      const tempC = 255 / Math.sqrt(auDist) - 273 + atm * 33;
      const eAt = helper.scr(scratch.copy(earthNode.group.position).setY(earthNode.group.position.y - earthNode.radius * 1.9));
      if (eAt) {
        const inHz = auDist >= HZ_INNER && auDist <= HZ_OUTER;
        helper.tag(
          'earth-t',
          `地表均温约 ${tempC.toFixed(0)} ℃ · ${inHz ? '在宜居带内' : auDist < HZ_INNER ? '太热：冰雪消融' : '太冷：冰封'}`,
          eAt.x,
          eAt.y,
          { dot: inHz ? '#3fbf7f' : '#c9771a', op: alpha, size: 0.82 },
        );
      }

      // 宜居带 / 小行星带
      const hzAt = helper.scr(scratch.set(orbitRadius((HZ_INNER + HZ_OUTER) / 2, lv) * 0.72, 0, orbitRadius((HZ_INNER + HZ_OUTER) / 2, lv) * 0.7));
      if (hzAt) helper.hand('hz', '宜居带', hzAt.x, hzAt.y, { color: '#7fe0a8', size: 0.82, op: alpha * 0.9 });
      const beltAt = helper.scr(scratch.set(-orbitRadius(2.6, lv), 0, orbitRadius(2.6, lv) * 0.55));
      if (beltAt && lv !== 3) helper.hand('belt', '小行星带', beltAt.x, beltAt.y, { color: '#cbbfae', size: 0.78, op: alpha * 0.85 });

      // 航天器
      const info = MISSIONS.find((item) => item.id === mission);
      if (info && info.note) {
        const anchor =
          mission === 'tiangong'
            ? scratch.copy(stationG.getWorldPosition(new V3()))
            : mission === 'change'
              ? scratch.copy(lander.getWorldPosition(new V3()))
              : scratch.copy(probe.getWorldPosition(new V3()));
        const at = helper.scr(anchor);
        if (at) helper.note('mission', at.x, at.y, clamp(at.x + helper.VW * 0.1, 40, helper.VW - 40), at.y - helper.VH * 0.1, `${info.name} · ${info.note}`, { key: '#ffd27a', op: alpha });
      }

      // 尺度层级
      helper.hand('level', `尺度 ${lv + 1}/4 · ${spec.name}`, helper.VW * 0.5, helper.VH - helper.fs * 9.5, {
        color: '#f6efe0',
        size: 0.8,
        op: alpha * 0.85,
      });
    },
    pick(raycaster, state, engine: LabEngine3DBridge<BaseLab3DState>) {
      const hits = raycaster.intersectObjects(pickables, false);
      if (!hits.length) return;
      const index = hits[0].object.userData.planetIndex as number | undefined;
      if (index === undefined) {
        engine.patchState?.({ scaleLevel: 3 });
        return;
      }
      engine.patchState?.({ planetOrder: index + 1 });
    },
    hover(raycaster) {
      return raycaster.intersectObjects(pickables, false).length > 0;
    },
    dispose() {
      earth.texture.dispose();
      starGeo.dispose();
    },
  };
  return world;
}

const solarScene = createWorldSceneModule<BaseLab3DState>(buildWorld);

export default solarScene;
