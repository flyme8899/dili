/**
 * `/world` 七个大洲，四片大洋（Pattern B · 基于 `createWorldSceneModule`）。
 *
 * - 顶点着色器实现「展开的世界海陆立体浮雕图 ↔ 卷曲成 3D 地球仪」连续变形（`curlProgress: 0→1`）：
 *   先把平面地图绕竖轴弯成圆柱，再收拢纬圈成球，法线由有限差分实时求出；
 * - 立体凸出七大洲地形与深浅海盆（陆地抬升、大陆架浅蓝、深海盆下沉）；
 * - 蒙特卡洛落点红蓝珠雨（陆地为红珠、海洋为蓝珠），实时给出海陆面积比估计；
 * - 点击大洲 / 大洋高亮浮起并读面积（CPU 端同款变形公式的粗网格代理做拾取）。
 */
import * as THREE from 'three';
import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { BaseLab3DState, LabEngine3DBridge, World3DDefinition } from '@/contracts/scene3d';
import { createWorldSceneModule, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { canvas2d, clamp, lerp, rng, smooth } from '@/components/three/room3d';
import { canvasAspect, createEarthTexture, DEG } from '@/components/three/globeUtils';

const V3 = THREE.Vector3;

const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
const str = (value: unknown, fallback: string): string => (typeof value === 'string' && value ? value : fallback);
const isDark = (): boolean => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

const R = 1;
const SEG_X = 360;
const SEG_Y = 180;
const MASK_W = 720;
const MASK_H = 360;

interface RegionDef {
  key: string;
  name: string;
  area: string;
  center: [number, number];
  /** 椭圆：中心经度、中心纬度、经向半径、纬向半径 */
  ell: ReadonlyArray<readonly [number, number, number, number]>;
}

const CONTINENTS: readonly RegionDef[] = [
  { key: 'asia', name: '亚洲', area: '4400 万 km²', center: [95, 42], ell: [[95, 42, 62, 30], [60, 25, 30, 14]] },
  { key: 'africa', name: '非洲', area: '3020 万 km²', center: [20, 4], ell: [[20, 4, 28, 34]] },
  { key: 'northamerica', name: '北美洲', area: '2420 万 km²', center: [-100, 46], ell: [[-100, 46, 44, 28], [-85, 18, 14, 10]] },
  { key: 'southamerica', name: '南美洲', area: '1790 万 km²', center: [-60, -18], ell: [[-60, -18, 24, 32]] },
  { key: 'antarctica', name: '南极洲', area: '1400 万 km²', center: [0, -84], ell: [[0, -84, 180, 10]] },
  { key: 'europe', name: '欧洲', area: '1016 万 km²', center: [22, 52], ell: [[22, 52, 30, 16]] },
  { key: 'oceania', name: '大洋洲', area: '897 万 km²', center: [135, -25], ell: [[135, -25, 28, 16]] },
];

const OCEANS: readonly RegionDef[] = [
  { key: 'pacific', name: '太平洋', area: '18134 万 km²', center: [-160, 5], ell: [[-160, 5, 62, 48], [178, 8, 30, 42]] },
  { key: 'atlantic', name: '大西洋', area: '9431 万 km²', center: [-32, 12], ell: [[-32, 12, 24, 48]] },
  { key: 'indian', name: '印度洋', area: '7412 万 km²', center: [78, -22], ell: [[78, -22, 34, 30]] },
  { key: 'arctic', name: '北冰洋', area: '1226 万 km²', center: [0, 85], ell: [[0, 85, 180, 9]] },
];

// ───────────────────────── GLSL ─────────────────────────
const MORPH_GLSL = `
  uniform float uCurl, uR, uRelief, uSelLift;
  uniform vec4 uSelA, uSelB;
  vec3 morphPos(vec2 ll, float s) {
    float s1 = smoothstep(0.0, 0.62, s);
    float s2 = smoothstep(0.38, 1.0, s);
    float c = s1 / uR;
    float phi = ll.x * s1;
    float ax = c > 1e-4 ? sin(phi) / c : ll.x * uR;
    float az = c > 1e-4 ? -(1.0 - cos(phi)) / c + uR * s1 : 0.0;
    float k = mix(1.0, cos(ll.y), s2);
    float y = mix(uR * ll.y, uR * sin(ll.y), s2);
    return vec3(ax * k, y, az * k);
  }
  float ellMask(vec2 llDeg, vec4 e) {
    if (e.z <= 0.0) return 0.0;
    float dl = llDeg.x - e.x;
    dl = mod(dl + 180.0, 360.0) - 180.0;
    float d = length(vec2(dl / e.z, (llDeg.y - e.y) / e.w));
    return 1.0 - smoothstep(0.74, 1.0, d);
  }
  float selMask(vec2 llDeg) {
    return max(ellMask(llDeg, uSelA), ellMask(llDeg, uSelB));
  }
`;

const RELIEF_VS = `
  attribute vec2 aLL; attribute float aH; attribute vec2 aG; attribute float aS;
  varying vec2 vUv; varying vec3 vN; varying vec3 vWP; varying float vH; varying float vS; varying vec2 vLL; varying float vSel;
  ${MORPH_GLSL}
  void main() {
    float e = 0.006;
    vec3 p0 = morphPos(aLL, uCurl);
    vec3 px = morphPos(aLL + vec2(e, 0.0), uCurl);
    vec3 py = morphPos(aLL + vec2(0.0, e), uCurl);
    vec3 c = cross(px - p0, py - p0);
    vec3 n = length(c) > 1e-10 ? normalize(c) : mix(vec3(0.0, 0.0, 1.0), normalize(p0), uCurl);
    vec3 t = normalize(px - p0 + vec3(1e-6, 0.0, 0.0));
    vec3 b = normalize(py - p0 + vec3(0.0, 1e-6, 0.0));
    float sel = selMask(aLL * 57.29578);
    float disp = aH * uRelief + sel * uSelLift;
    vec3 pos = p0 + n * disp;
    float sc = uRelief / max(0.3, cos(aLL.y));
    vN = normalize(n - (t * aG.x + b * aG.y) * sc);
    vWP = pos;
    vUv = uv;
    vH = aH;
    vS = aS;
    vLL = aLL * 57.29578;
    vSel = sel;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const RELIEF_FS = `
  uniform sampler2D uMap; uniform vec3 uLight; uniform float uDim, uSelKind;
  varying vec2 vUv; varying vec3 vN; varying vec3 vWP; varying float vH; varying float vS; varying vec2 vLL; varying float vSel;
  void main() {
    vec3 n = normalize(vN);
    vec4 tex = texture2D(uMap, vUv);
    float isLand = smoothstep(-0.03, 0.05, tex.r - tex.b);
    vec3 deep = vec3(0.035, 0.13, 0.29);
    vec3 shallow = vec3(0.15, 0.45, 0.66);
    vec3 sea = mix(deep, shallow, clamp(vS, 0.0, 1.0));
    vec3 base = mix(sea, tex.rgb, isLand);
    base *= 1.0 + 0.2 * clamp(vH, -1.0, 1.0);
    float diff = clamp(dot(n, normalize(uLight)), 0.0, 1.0);
    vec3 col = base * (0.42 + 0.74 * diff);
    vec3 selCol = uSelKind > 1.5 ? vec3(0.13, 0.38, 0.74) : vec3(0.78, 0.24, 0.2);
    col = mix(col, selCol * (0.62 + 0.5 * diff), vSel * 0.44);
    col += selCol * vSel * 0.1;
    gl_FragColor = vec4(col * uDim, 1.0);
    #include <colorspace_fragment>
  }
`;

const BEAD_VS = `
  attribute vec2 aLL; attribute float aPhase; attribute float aKind;
  uniform float uTime, uPx;
  varying vec3 vColor; varying float vAlpha;
  ${MORPH_GLSL}
  void main() {
    vec3 p0 = morphPos(aLL, uCurl);
    vec3 px = morphPos(aLL + vec2(0.006, 0.0), uCurl);
    vec3 py = morphPos(aLL + vec2(0.0, 0.006), uCurl);
    vec3 c = cross(px - p0, py - p0);
    vec3 n = length(c) > 1e-10 ? normalize(c) : mix(vec3(0.0, 0.0, 1.0), normalize(p0), uCurl);
    float t = fract(uTime * 0.3 + aPhase);
    float fall = (1.0 - t) * (1.0 - t);
    vec3 pos = p0 + n * (0.02 + fall * 0.85);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    vColor = mix(vec3(0.8, 0.2, 0.18), vec3(0.14, 0.4, 0.76), aKind);
    vAlpha = (1.0 - smoothstep(0.86, 1.0, t)) * (0.4 + 0.6 * (1.0 - fall));
    gl_PointSize = uPx * (2.2 + 2.6 * (1.0 - fall));
  }
`;

const BEAD_FS = `
  uniform float uDim;
  varying vec3 vColor; varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.28, d) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * uDim, a);
    #include <colorspace_fragment>
  }
`;

// ───────────────────────── CPU 端同款变形（拾取与标注用） ─────────────────────────
function morphCPU(lon: number, lat: number, s: number, out: THREE.Vector3): THREE.Vector3 {
  const s1 = smooth(0, 0.62, s);
  const s2 = smooth(0.38, 1, s);
  const c = s1 / R;
  const phi = lon * s1;
  const ax = c > 1e-4 ? Math.sin(phi) / c : lon * R;
  const az = c > 1e-4 ? -(1 - Math.cos(phi)) / c + R * s1 : 0;
  const k = lerp(1, Math.cos(lat), s2);
  const y = lerp(R * lat, R * Math.sin(lat), s2);
  return out.set(ax * k, y, az * k);
}

/** 值噪声（可复现） */
function makeNoise(seed: number): (x: number, y: number) => number {
  const SIZE = 128;
  const table = new Float32Array(SIZE * SIZE);
  const rand = rng(seed);
  for (let i = 0; i < table.length; i += 1) table[i] = rand();
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % SIZE) + SIZE) % SIZE;
    const x1 = (x0 + 1) % SIZE;
    const y0 = (((yi % SIZE) + SIZE) % SIZE) * SIZE;
    const y1 = (((yi + 1) % SIZE) + SIZE) % SIZE;
    const a = table[y0 + x0];
    const b = table[y0 + x1];
    const c = table[y1 + x0];
    const d = table[y1 + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function boxBlur(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  let current = src;
  for (let pass = 0; pass < 2; pass += 1) {
    const tmp = new Float32Array(current.length);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let sum = 0;
        for (let k = -radius; k <= radius; k += 1) {
          const xx = (((x + k) % w) + w) % w;
          sum += current[y * w + xx];
        }
        tmp[y * w + x] = sum / (radius * 2 + 1);
      }
    }
    const out = new Float32Array(current.length);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let sum = 0;
        for (let k = -radius; k <= radius; k += 1) {
          const yy = clamp(y + k, 0, h - 1);
          sum += tmp[yy * w + x];
        }
        out[y * w + x] = sum / (radius * 2 + 1);
      }
    }
    current = out;
  }
  return current;
}

interface Fields {
  height: Float32Array;
  shelf: Float32Array;
  land: Float32Array;
}

function buildFields(): Fields {
  const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
  const land = feature(topology, topology.objects.land);
  const [canvas, ctx] = canvas2d(MASK_W, MASK_H);
  const projection = geoEquirectangular()
    .scale(MASK_W / (2 * Math.PI))
    .translate([MASK_W / 2, MASK_H / 2])
    .precision(0.2);
  const path = geoPath(projection, ctx);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  path(land as never);
  ctx.fill();
  const data = ctx.getImageData(0, 0, MASK_W, MASK_H).data;
  const mask = new Float32Array(MASK_W * MASK_H);
  for (let i = 0; i < mask.length; i += 1) mask[i] = data[i * 4] / 255;
  const soft = boxBlur(mask, MASK_W, MASK_H, 2);
  const shelf = boxBlur(mask, MASK_W, MASK_H, 7);
  const noise = makeNoise(977);
  const height = new Float32Array(MASK_W * MASK_H);
  for (let y = 0; y < MASK_H; y += 1) {
    const lat = 90 - ((y + 0.5) / MASK_H) * 180;
    for (let x = 0; x < MASK_W; x += 1) {
      const i = y * MASK_W + x;
      const n =
        noise(x * 0.035, y * 0.035) * 0.55 + noise(x * 0.09 + 7.3, y * 0.09 + 2.1) * 0.3 + noise(x * 0.21 + 3.3, y * 0.21 + 9.4) * 0.15;
      const isLand = smooth(0.34, 0.66, soft[i]);
      const mountain = Math.pow(n, 1.6) * (0.55 + 0.45 * Math.exp(-Math.pow((Math.abs(lat) - 32) / 18, 2)));
      const landH = 0.28 + 0.72 * mountain;
      const seaH = -(1 - shelf[i]) * 0.8;
      height[i] = lerp(seaH, landH, isLand);
    }
  }
  return { height, shelf, land: mask };
}

const sampleField = (field: Float32Array, lon: number, lat: number): number => {
  const x = clamp(((lon + 180) / 360) * MASK_W, 0, MASK_W - 1);
  const y = clamp(((90 - lat) / 180) * MASK_H, 0, MASK_H - 1);
  return field[Math.round(y) * MASK_W + Math.round(x)];
};

async function buildWorld(host: WorldHostContext): Promise<World3DDefinition<BaseLab3DState>> {
  const { renderer } = host;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.2;

  const fields = buildFields();
  const earth = createEarthTexture(renderer, { width: host.coarse ? 2048 : 4096, height: host.coarse ? 1024 : 2048 });

  // ── 浮雕网格 ──
  const segX = host.coarse ? 240 : SEG_X;
  const segY = host.coarse ? 120 : SEG_Y;
  const vx = segX + 1;
  const vy = segY + 1;
  const count = vx * vy;
  const position = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const aLL = new Float32Array(count * 2);
  const aH = new Float32Array(count);
  const aG = new Float32Array(count * 2);
  const aS = new Float32Array(count);
  for (let j = 0; j < vy; j += 1) {
    const lat = 90 - (j / segY) * 180;
    for (let i = 0; i < vx; i += 1) {
      const lon = -180 + (i / segX) * 360;
      const k = j * vx + i;
      const h = sampleField(fields.height, lon, lat);
      const hx = sampleField(fields.height, lon + 1, lat);
      const hy = sampleField(fields.height, lon, lat + 1);
      position[k * 3] = R * lon * DEG;
      position[k * 3 + 1] = R * lat * DEG;
      position[k * 3 + 2] = 0;
      uv[k * 2] = i / segX;
      uv[k * 2 + 1] = 1 - j / segY;
      aLL[k * 2] = lon * DEG;
      aLL[k * 2 + 1] = lat * DEG;
      aH[k] = h;
      aG[k * 2] = (hx - h) / DEG;
      aG[k * 2 + 1] = (hy - h) / DEG;
      aS[k] = sampleField(fields.shelf, lon, lat);
    }
  }
  const index = new Uint32Array(segX * segY * 6);
  let ptr = 0;
  for (let j = 0; j < segY; j += 1) {
    for (let i = 0; i < segX; i += 1) {
      const a = j * vx + i;
      const b = a + 1;
      const c = a + vx;
      const d = c + 1;
      index[ptr++] = a;
      index[ptr++] = c;
      index[ptr++] = b;
      index[ptr++] = b;
      index[ptr++] = c;
      index[ptr++] = d;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aLL', new THREE.BufferAttribute(aLL, 2));
  geo.setAttribute('aH', new THREE.BufferAttribute(aH, 1));
  geo.setAttribute('aG', new THREE.BufferAttribute(aG, 2));
  geo.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.boundingSphere = new THREE.Sphere(new V3(), 12);

  const sharedU = {
    uCurl: { value: 0 },
    uR: { value: R },
    uRelief: { value: 0.085 },
    uSelLift: { value: 0 },
    uSelA: { value: new THREE.Vector4() },
    uSelB: { value: new THREE.Vector4() },
  };
  const reliefU = {
    ...sharedU,
    uMap: { value: earth.texture },
    uLight: { value: new V3(-0.5, 0.72, 0.8).normalize() },
    uDim: { value: 1 },
    uSelKind: { value: 0 },
  };
  const relief = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms: reliefU,
      vertexShader: RELIEF_VS,
      fragmentShader: RELIEF_FS,
      side: THREE.DoubleSide,
    }),
  );
  relief.frustumCulled = false;
  scene.add(relief);

  // ── 蒙特卡洛落点珠雨 ──
  const beadMax = host.coarse ? 1600 : 4000;
  const beadRand = rng(60221);
  const beadLL = new Float32Array(beadMax * 2);
  const beadPhase = new Float32Array(beadMax);
  const beadKind = new Float32Array(beadMax);
  let landBeads = 0;
  for (let i = 0; i < beadMax; i += 1) {
    const lon = beadRand() * 360 - 180;
    const lat = Math.asin(beadRand() * 2 - 1) / DEG;
    beadLL[i * 2] = lon * DEG;
    beadLL[i * 2 + 1] = lat * DEG;
    beadPhase[i] = beadRand();
    const isLand = sampleField(fields.land, lon, lat) > 0.5;
    beadKind[i] = isLand ? 0 : 1;
    if (isLand) landBeads += 1;
  }
  const beadGeo = new THREE.BufferGeometry();
  beadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(beadMax * 3), 3));
  beadGeo.setAttribute('aLL', new THREE.BufferAttribute(beadLL, 2));
  beadGeo.setAttribute('aPhase', new THREE.BufferAttribute(beadPhase, 1));
  beadGeo.setAttribute('aKind', new THREE.BufferAttribute(beadKind, 1));
  beadGeo.boundingSphere = new THREE.Sphere(new V3(), 12);
  const beadU = { ...sharedU, uTime: { value: 0 }, uPx: { value: 1 }, uDim: { value: 1 } };
  const beads = new THREE.Points(
    beadGeo,
    new THREE.ShaderMaterial({
      uniforms: beadU,
      vertexShader: BEAD_VS,
      fragmentShader: BEAD_FS,
      transparent: true,
      depthWrite: false,
    }),
  );
  beads.frustumCulled = false;
  scene.add(beads);
  const landRatio = landBeads / beadMax;

  // ── 拾取代理（粗网格，CPU 端同款变形） ──
  const PX = 72;
  const PY = 36;
  const proxyPos = new Float32Array((PX + 1) * (PY + 1) * 3);
  const proxyUv = new Float32Array((PX + 1) * (PY + 1) * 2);
  const proxyIndex: number[] = [];
  for (let j = 0; j <= PY; j += 1) {
    for (let i = 0; i <= PX; i += 1) {
      const k = j * (PX + 1) + i;
      proxyUv[k * 2] = i / PX;
      proxyUv[k * 2 + 1] = 1 - j / PY;
      if (i < PX && j < PY) {
        const a = k;
        const b = k + 1;
        const c = k + PX + 1;
        const d = c + 1;
        proxyIndex.push(a, c, b, b, c, d);
      }
    }
  }
  const proxyGeo = new THREE.BufferGeometry();
  proxyGeo.setAttribute('position', new THREE.BufferAttribute(proxyPos, 3));
  proxyGeo.setAttribute('uv', new THREE.BufferAttribute(proxyUv, 2));
  proxyGeo.setIndex(proxyIndex);
  proxyGeo.boundingSphere = new THREE.Sphere(new V3(), 12);
  const proxy = new THREE.Mesh(proxyGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  proxy.frustumCulled = false;
  const tmp = new V3();
  let proxyCurl = -1;
  const updateProxy = (curl: number): void => {
    if (Math.abs(curl - proxyCurl) < 1e-4) return;
    proxyCurl = curl;
    for (let j = 0; j <= PY; j += 1) {
      const lat = (90 - (j / PY) * 180) * DEG;
      for (let i = 0; i <= PX; i += 1) {
        const lon = (-180 + (i / PX) * 360) * DEG;
        morphCPU(lon, lat, curl, tmp);
        const k = (j * (PX + 1) + i) * 3;
        proxyPos[k] = tmp.x;
        proxyPos[k + 1] = tmp.y;
        proxyPos[k + 2] = tmp.z;
      }
    }
    proxyGeo.attributes.position.needsUpdate = true;
  };

  const scratch = new V3();
  const normTmp = new V3();
  const camNorm = new V3();
  const camPos = new V3(0, 0, 8);
  let curl = 0;
  let selKind = 0;
  /** spin：卷成地球后缓慢自转的角度 */
  let spinAngle = 0;
  const spinAxis = new V3(0, 1, 0);
  /** play：落点珠雨从 0 落满的进度计时 */
  let playClock = 0;
  /** 当前实际绘制的落点颗数（play 时为动画值） */
  let shownSamples = 0;

  const regionAt = (lon: number, lat: number): { kind: 1 | 2; def: RegionDef } | null => {
    const onLand = sampleField(fields.land, lon, lat) > 0.5;
    const list = onLand ? CONTINENTS : OCEANS;
    for (const def of list) {
      for (const e of def.ell) {
        const dl = ((((lon - e[0]) % 360) + 540) % 360) - 180;
        const d = Math.hypot(dl / e[2], (lat - e[1]) / e[3]);
        if (d < 0.95) return { kind: onLand ? 1 : 2, def };
      }
    }
    return null;
  };

  const setSelection = (kind: number, def: RegionDef | null): void => {
    selKind = kind;
    reliefU.uSelKind.value = kind;
    if (def) {
      const a = def.ell[0];
      const b = def.ell[1];
      sharedU.uSelA.value.set(a[0], a[1], a[2], a[3]);
      sharedU.uSelB.value.set(b ? b[0] : 0, b ? b[1] : 0, b ? b[2] : 0, b ? b[3] : 0);
    } else {
      sharedU.uSelA.value.set(0, 0, 0, 0);
      sharedU.uSelB.value.set(0, 0, 0, 0);
    }
  };

  const viewCurl = (view: string): number => {
    switch (view) {
      case 'tilt':
        return 0.42;
      case 'top':
      case 'section':
      case 'globe':
      case 'pacific':
      case 'atlantic':
        return 1;
      default:
        return 0;
    }
  };

  let lastCurlProp: number | undefined;
  let lastViewKey = '';
  let lastViewSeq = -1;
  let viewCurlWins = false;

  const world: ThemedWorld3DDefinition<BaseLab3DState> = {
    scene,
    exposure: 1,
    style: { bgTop: '#dde6ea', bgBottom: '#f7f2e7' },
    theme: { dark: { bgTop: '#141a22', bgBottom: '#1f2630', exposure: 0.94, envIntensity: 0.16 } },
    cam: { fov: 34, near: 0.1, far: 60, dist: [1.6, 16], el: [-85, 88], az: [-180, 180] },
    clampCam(position) {
      camPos.copy(position);
    },
    poseKey(state) {
      return `world|${str(state.view, 'overview')}|${str(state.selectedContinent, '')}|${str(state.selectedOcean, '')}`;
    },
    pose(state, viewKey) {
      const view = str(viewKey, 'overview');
      const target = new V3(0, 0, 0);
      // 平面地图宽 2π、高 π：按视口宽高比自适应相机距离，保证整张地图完整入镜
      const aspect = canvasAspect(renderer.domElement);
      const tanHalf = Math.tan((34 * DEG) / 2);
      const flatDist = clamp(Math.max(3.55 / (tanHalf * aspect), 1.9 / tanHalf), 3.2, 15);
      const sel = str(state.selectedContinent, '') || str(state.selectedOcean, '');
      const def = [...CONTINENTS, ...OCEANS].find((item) => item.key === sel);
      const focusAz = def && viewCurl(view) > 0.5 ? Math.atan2(Math.sin(def.center[0] * DEG), Math.cos(def.center[0] * DEG)) / DEG : null;
      switch (view) {
        case 'tilt':
          return { target, az: 0, el: 30, dist: flatDist * 1.04 };
        case 'top':
          return { target, az: 0, el: 78, dist: 4.6 };
        case 'pacific':
          return { target, az: -160, el: 14, dist: 4.3 };
        case 'atlantic':
          return { target, az: -30, el: 14, dist: 4.3 };
        case 'section':
        case 'globe':
          return { target, az: focusAz ?? 20, el: 16, dist: 4.3 };
        default:
          return { target, az: 0, el: 0, dist: flatDist };
      }
    },
    update(state, dt, elapsed) {
      const dark = isDark();
      const view = str(state.view, 'overview');
      const curlProp = typeof state.curlProgress === 'number' ? clamp(state.curlProgress, 0, 1) : undefined;
      if (view !== lastViewKey || state.viewSeq !== lastViewSeq) {
        lastViewKey = view;
        lastViewSeq = state.viewSeq;
        viewCurlWins = true;
      }
      if (curlProp !== lastCurlProp) {
        lastCurlProp = curlProp;
        if (lastViewSeq >= 0 && view === 'overview') viewCurlWins = false;
        else if (curlProp !== undefined && Math.abs(curlProp - viewCurl(view)) > 0.01 && lastViewKey === view) {
          viewCurlWins = false;
        }
      }
      const target = !viewCurlWins && curlProp !== undefined ? curlProp : viewCurl(view);
      curl = lerp(curl, target, 1 - Math.exp(-dt / 0.35));
      sharedU.uCurl.value = curl;
      // pop：把地形浮雕与选中大洲/大洋的抬升夸张化（立体凸起 ↔ 平铺地图）
      const pop = bool(state.pop, false);
      sharedU.uRelief.value = lerp(0.085, 0.06, curl) * (pop ? 2.4 : 1);
      sharedU.uSelLift.value = lerp(sharedU.uSelLift.value, selKind ? (pop ? 0.24 : 0.09) : 0, 0.14);
      reliefU.uDim.value = dark ? 0.92 : 1;

      // spin：卷成地球后自动自转（平面地图不转）
      if (bool(state.spin, false) && curl > 0.6) spinAngle += dt * 0.28;
      relief.rotation.y = spinAngle;
      beads.rotation.y = spinAngle;
      proxy.rotation.y = spinAngle;
      proxy.updateMatrixWorld();

      const continent = str(state.selectedContinent, '');
      const ocean = str(state.selectedOcean, '');
      const def = CONTINENTS.find((item) => item.key === continent) ?? OCEANS.find((item) => item.key === ocean) ?? null;
      setSelection(def ? (OCEANS.includes(def) ? 2 : 1) : 0, def);

      const samples = clamp(Math.round(num(state.sampleCount, state.step === 0 ? 1600 : 900)), 0, beadMax);
      // play：落点珠雨从 0 颗一颗颗落满（4s 落满 + 2s 停留循环）
      if (bool(state.play, false)) {
        playClock += dt;
        const base = samples > 0 ? samples : Math.min(beadMax, 1600);
        const cycle = (playClock % 6) / 4;
        shownSamples = Math.round(base * clamp(cycle, 0, 1));
      } else {
        playClock = 0;
        shownSamples = samples;
      }
      beadGeo.setDrawRange(0, shownSamples);
      beads.visible = shownSamples > 0;
      beadU.uTime.value = elapsed;
      beadU.uPx.value = Math.min(2.5, renderer.getPixelRatio());
      beadU.uDim.value = dark ? 0.95 : 1;

      updateProxy(curl);
    },
    labels(helper, state, alpha) {
      const showContinents = bool(state.showContinents, state.step >= 1);
      const showOceans = bool(state.showOceans, state.step >= 2);
      const selKey = str(state.selectedContinent, '') || str(state.selectedOcean, '');
      const place = (def: RegionDef, kind: 1 | 2, index: number): void => {
        const p = morphCPU(def.center[0] * DEG, def.center[1] * DEG, curl, scratch);
        if (spinAngle !== 0) p.applyAxisAngle(spinAxis, spinAngle);
        const facing = curl > 0.5 ? normTmp.copy(scratch).normalize().dot(camNorm.copy(camPos).normalize()) : 1;
        if (facing < 0.08) return;
        const at = helper.scr(p);
        if (!at) return;
        const selected = def.key === selKey;
        helper.tag(`${kind === 1 ? 'c' : 'o'}${index}`, def.name, at.x, at.y, {
          dot: kind === 1 ? '#b23a38' : '#2b67a3',
          op: alpha * (selected ? 1 : 0.9),
          size: selected ? 1 : 0.86,
          fill: selected ? 'rgba(255,250,236,.95)' : undefined,
          color: selected ? '#2f261e' : undefined,
        });
      };
      if (showContinents) CONTINENTS.forEach((def, index) => place(def, 1, index));
      if (showOceans) OCEANS.forEach((def, index) => place(def, 2, index));

      const continent = str(state.selectedContinent, '');
      const ocean = str(state.selectedOcean, '');
      const def = CONTINENTS.find((item) => item.key === continent) ?? OCEANS.find((item) => item.key === ocean);
      if (def) {
        const selPoint = morphCPU(def.center[0] * DEG, def.center[1] * DEG, curl, scratch);
        if (spinAngle !== 0) selPoint.applyAxisAngle(spinAxis, spinAngle);
        const at = helper.scr(selPoint);
        if (at) {
          helper.note(
            'sel',
            at.x,
            at.y,
            clamp(at.x + helper.VW * 0.16, 40, helper.VW - 40),
            clamp(at.y - helper.VH * 0.12, 40, helper.VH - 40),
            `${def.name} · 面积约 ${def.area}`,
            { key: ocean ? '#2b67a3' : '#b23a38', op: alpha },
          );
        }
      }

      const samples = clamp(Math.round(num(state.sampleCount, state.step === 0 ? 1600 : 900)), 0, beadMax);
      helper.hand(
        'ratio',
        `落点 ${shownSamples || samples} 颗 · 陆地约 ${(landRatio * 100).toFixed(0)}%，海洋约 ${((1 - landRatio) * 100).toFixed(0)}%`,
        helper.VW * 0.5,
        helper.VH - helper.fs * 9.5,
        { color: '#2f261e', size: 0.84, op: alpha * 0.9 },
      );
    },
    pick(raycaster, _state, engine: LabEngine3DBridge<BaseLab3DState>) {
      const hits = raycaster.intersectObject(proxy, false);
      if (!hits.length || !hits[0].uv) {
        engine.patchState?.({ selectedContinent: '', selectedOcean: '' });
        return;
      }
      const lon = (hits[0].uv.x - 0.5) * 360;
      const lat = (hits[0].uv.y - 0.5) * 180;
      const found = regionAt(lon, lat);
      if (!found) {
        engine.patchState?.({ selectedContinent: '', selectedOcean: '' });
        return;
      }
      if (found.kind === 1) engine.patchState?.({ selectedContinent: found.def.key, selectedOcean: '' });
      else engine.patchState?.({ selectedOcean: found.def.key, selectedContinent: '' });
    },
    hover(raycaster) {
      return raycaster.intersectObject(proxy, false).length > 0;
    },
    dispose() {
      proxyGeo.dispose();
      (proxy.material as THREE.Material).dispose();
      earth.texture.dispose();
    },
  };
  return world;
}

const worldScene = createWorldSceneModule<BaseLab3DState>(buildWorld);

export default worldScene;
