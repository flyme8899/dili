/**
 * `/weather` 看懂天气预报 —— Pattern B 世界场景（双模式）。
 *
 * 对照规格 §3.1-14：
 * ① `station` 微缩气象观测站：白色百叶箱、翻斗雨量筒、随 `windLevel` 旋转的风杯与随风摆动的风向标、
 *    随风弯曲的树、雨 / 雪 / 雷 / 雾（霾、沙尘）粒子特效，以及立在场地边的「18 种常用天气符号」牌；
 * ② `satGlobe` 卫星云图 3D 地球：绿陆蓝海底图 + 多层半透明旋转云层 + 城市天气柱标（柱高 = 年降水量）。
 *
 * 联动字段：`sceneMode`、`symbolA` / `symbolB`（18 种天气符号）、`windDir`（风的来向）、`windLevel`（0–12 级）、
 * `cloudLayer`（云层数）、`selectedCity`、`selectedDevice`；缺省时按 `step` / `play` 给出合理默认。
 * 明暗主题实时响应；点击设备或城市柱标高亮并回写状态；dispose 完整回收。
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  World3DDefinition,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule } from '@/components/three/worldHost';
import { createEarthTexture, lonLatToVec3 } from '@/components/three/globeUtils';
import { canvas2d } from '@/components/three/room3d';

// ───────────────────────── 工具 ─────────────────────────
const DEG = Math.PI / 180;
const clamp = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, value));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const numOf = (state: BaseLab3DState, key: string, fallback: number): number => {
  const value = state[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};
const strOf = (state: BaseLab3DState, key: string, fallback: string): string => {
  const value = state[key];
  return typeof value === 'string' ? value : fallback;
};
const boolOf = (state: BaseLab3DState, key: string, fallback: boolean): boolean => {
  const value = state[key];
  return typeof value === 'boolean' ? value : fallback;
};
const isDark = (): boolean =>
  typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

function hash2(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x: number, y: number): number {
  let sum = 0;
  let amp = 0.5;
  for (let i = 0; i < 4; i += 1) {
    sum += amp * valueNoise(x, y);
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 17.1;
    amp *= 0.5;
  }
  return sum;
}

// ───────────────────────── 18 种常用天气符号 ─────────────────────────
interface SymbolDef {
  readonly key: string;
  readonly name: string;
}
const SYMBOLS: readonly SymbolDef[] = [
  { key: 'sun', name: '晴' },
  { key: 'cloudy', name: '多云' },
  { key: 'overcast', name: '阴' },
  { key: 'shower', name: '阵雨' },
  { key: 'thunder', name: '雷阵雨' },
  { key: 'hail', name: '雷阵雨伴冰雹' },
  { key: 'sleet', name: '雨夹雪' },
  { key: 'rain1', name: '小雨' },
  { key: 'rain2', name: '中雨' },
  { key: 'rain3', name: '大雨' },
  { key: 'rain4', name: '暴雨' },
  { key: 'snowshower', name: '阵雪' },
  { key: 'snow1', name: '小雪' },
  { key: 'snow2', name: '中雪' },
  { key: 'snow3', name: '大雪' },
  { key: 'fog', name: '雾' },
  { key: 'haze', name: '霾' },
  { key: 'dust', name: '沙尘暴' },
];
const SYMBOL_COLS = 6;
const SYMBOL_ROWS = 3;
const symbolIndex = (key: string): number => SYMBOLS.findIndex((item) => item.key === key);
const symbolName = (key: string): string => SYMBOLS.find((item) => item.key === key)?.name ?? key;

type Effect = 'sun' | 'cloud' | 'rain' | 'snow' | 'thunder' | 'fog' | 'dust';
const effectOf = (key: string): Effect => {
  if (key === 'sun') return 'sun';
  if (key === 'cloudy' || key === 'overcast') return 'cloud';
  if (key === 'shower' || key === 'sleet' || key.startsWith('rain')) return 'rain';
  if (key === 'thunder' || key === 'hail') return 'thunder';
  if (key.startsWith('snow')) return 'snow';
  if (key === 'fog' || key === 'haze') return 'fog';
  return 'dust';
};

/** 在画布上画一个天气符号（对齐教材常用图例：雾 = 三条横线、霾 = 躺 8、沙尘暴 = 带箭头的 S） */
function drawSymbol(ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, size: number): void {
  const ink = '#2f261e';
  const blue = '#2b67a3';
  const amber = '#c9771a';
  ctx.save();
  ctx.translate(cx, cy);
  const s = size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, s * 0.07);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;

  const cloud = (ox: number, oy: number, k: number, fill = '#ffffff'): void => {
    ctx.beginPath();
    ctx.arc(ox - 0.28 * s * k, oy, 0.2 * s * k, Math.PI * 0.5, Math.PI * 1.5);
    ctx.arc(ox - 0.05 * s * k, oy - 0.14 * s * k, 0.24 * s * k, Math.PI * 1.05, Math.PI * 1.9);
    ctx.arc(ox + 0.24 * s * k, oy - 0.02 * s * k, 0.2 * s * k, Math.PI * 1.4, Math.PI * 0.5);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  };
  const sun = (ox: number, oy: number, r: number): void => {
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#f2b632';
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = amber;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(ox + Math.cos(a) * r * 1.3, oy + Math.sin(a) * r * 1.3);
      ctx.lineTo(ox + Math.cos(a) * r * 1.75, oy + Math.sin(a) * r * 1.75);
      ctx.stroke();
    }
    ctx.strokeStyle = ink;
  };
  const drops = (count: number, snow = false): void => {
    for (let i = 0; i < count; i += 1) {
      const x = -0.26 * s + (count === 1 ? 0.26 * s : (i / (count - 1)) * 0.52 * s);
      ctx.beginPath();
      if (snow) {
        ctx.arc(x, 0.34 * s, s * 0.045, 0, Math.PI * 2);
        ctx.fillStyle = blue;
        ctx.fill();
      } else {
        ctx.strokeStyle = blue;
        ctx.moveTo(x, 0.26 * s);
        ctx.lineTo(x - s * 0.05, 0.42 * s);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = ink;
  };
  const bolt = (): void => {
    ctx.beginPath();
    ctx.moveTo(0.04 * s, 0.2 * s);
    ctx.lineTo(-0.08 * s, 0.34 * s);
    ctx.lineTo(0.04 * s, 0.34 * s);
    ctx.lineTo(-0.06 * s, 0.5 * s);
    ctx.strokeStyle = amber;
    ctx.stroke();
    ctx.strokeStyle = ink;
  };

  switch (key) {
    case 'sun':
      sun(0, 0, s * 0.2);
      break;
    case 'cloudy':
      sun(-0.16 * s, -0.14 * s, s * 0.14);
      cloud(0.06 * s, 0.06 * s, 0.95);
      break;
    case 'overcast':
      cloud(-0.08 * s, -0.08 * s, 0.8, '#dfe3e6');
      cloud(0.1 * s, 0.1 * s, 0.9);
      break;
    case 'shower':
      cloud(0, -0.1 * s, 0.95);
      drops(2);
      break;
    case 'thunder':
      cloud(0, -0.14 * s, 0.95);
      bolt();
      break;
    case 'hail':
      cloud(0, -0.16 * s, 0.95);
      bolt();
      ctx.beginPath();
      ctx.arc(0.2 * s, 0.4 * s, s * 0.045, 0, Math.PI * 2);
      ctx.fillStyle = blue;
      ctx.fill();
      break;
    case 'sleet':
      cloud(0, -0.1 * s, 0.95);
      drops(1);
      ctx.beginPath();
      ctx.arc(0.16 * s, 0.38 * s, s * 0.045, 0, Math.PI * 2);
      ctx.fillStyle = blue;
      ctx.fill();
      break;
    case 'rain1':
      cloud(0, -0.1 * s, 0.95);
      drops(1);
      break;
    case 'rain2':
      cloud(0, -0.1 * s, 0.95);
      drops(2);
      break;
    case 'rain3':
      cloud(0, -0.1 * s, 0.95);
      drops(3);
      break;
    case 'rain4':
      cloud(0, -0.14 * s, 1.0);
      drops(4);
      break;
    case 'snowshower':
      cloud(0, -0.1 * s, 0.95);
      drops(2, true);
      break;
    case 'snow1':
      cloud(0, -0.1 * s, 0.95);
      drops(1, true);
      break;
    case 'snow2':
      cloud(0, -0.1 * s, 0.95);
      drops(2, true);
      break;
    case 'snow3':
      cloud(0, -0.1 * s, 0.95);
      drops(3, true);
      break;
    case 'fog':
      for (const y of [-0.18, 0, 0.18]) {
        ctx.beginPath();
        ctx.moveTo(-0.34 * s, y * s);
        ctx.lineTo(0.34 * s, y * s);
        ctx.stroke();
      }
      break;
    case 'haze':
      ctx.beginPath();
      ctx.ellipse(-0.17 * s, 0, 0.17 * s, 0.11 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0.17 * s, 0, 0.17 * s, 0.11 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    default:
      // 沙尘暴：带箭头的 “S”
      ctx.beginPath();
      ctx.moveTo(0.2 * s, -0.22 * s);
      ctx.bezierCurveTo(-0.26 * s, -0.3 * s, -0.24 * s, 0.02 * s, 0, 0);
      ctx.bezierCurveTo(0.24 * s, -0.02 * s, 0.26 * s, 0.3 * s, -0.2 * s, 0.22 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.2 * s, 0.22 * s);
      ctx.lineTo(-0.06 * s, 0.14 * s);
      ctx.moveTo(-0.2 * s, 0.22 * s);
      ctx.lineTo(-0.08 * s, 0.3 * s);
      ctx.stroke();
      break;
  }
  ctx.restore();
}

function symbolAtlas(): THREE.CanvasTexture {
  const tile = 128;
  const [canvas, ctx] = canvas2d(tile * SYMBOL_COLS, tile * SYMBOL_ROWS);
  ctx.fillStyle = '#fffdf6';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = 'rgba(47,38,30,.16)';
  ctx.lineWidth = 2;
  for (let row = 0; row < SYMBOL_ROWS; row += 1) {
    for (let col = 0; col < SYMBOL_COLS; col += 1) {
      const x = col * tile;
      const y = row * tile;
      ctx.strokeRect(x + 1, y + 1, tile - 2, tile - 2);
      const symbol = SYMBOLS[row * SYMBOL_COLS + col];
      drawSymbol(ctx, symbol.key, x + tile / 2, y + tile / 2 - 6, tile * 0.72);
      ctx.fillStyle = '#2f261e';
      ctx.font = '600 17px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(symbol.name, x + tile / 2, y + tile - 12);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function softDot(color: string): THREE.CanvasTexture {
  const [canvas, ctx] = canvas2d(64, 64);
  const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function cloudTexture(seed: number): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const [canvas, ctx] = canvas2d(width, height);
  const image = ctx.createImageData(width, height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = (x / width) * 8;
      const v = (y / height) * 4;
      const n = fbm(u + seed * 3.7, v + seed * 1.9);
      const band = Math.exp(-Math.pow((y / height - 0.5) / 0.34, 2));
      const alpha = clamp((n - 0.42) * 3.4, 0, 1) * band;
      const index = (y * width + x) * 4;
      image.data[index] = 255;
      image.data[index + 1] = 255;
      image.data[index + 2] = 255;
      image.data[index + 3] = Math.round(alpha * 235);
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

/** 把程序化自然地球贴图改色成卫星云图风格：绿陆、蓝海、高纬冰雪 */
function satelliteRecolor(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  for (let index = 0; index < data.length; index += 4) {
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    const lum = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
    if (b > r + 40) {
      data[index] = 14 + lum * 46;
      data[index + 1] = 62 + lum * 96;
      data[index + 2] = 122 + lum * 96;
    } else {
      const ice = clamp((lum - 0.78) * 5, 0, 1);
      data[index] = lerp(52 + lum * 96, 236, ice);
      data[index + 1] = lerp(112 + lum * 112, 242, ice);
      data[index + 2] = lerp(54 + lum * 62, 248, ice);
    }
  }
  ctx.putImageData(image, 0, 0);
}

// ───────────────────────── 城市数据（多年平均，示意） ─────────────────────────
interface CityDef {
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly temp: number;
  readonly rain: number;
}
const CITIES: readonly CityDef[] = [
  { name: '北京', lon: 116.4, lat: 39.9, temp: 12.9, rain: 572 },
  { name: '上海', lon: 121.5, lat: 31.2, temp: 16.6, rain: 1170 },
  { name: '广州', lon: 113.3, lat: 23.1, temp: 22.3, rain: 1736 },
  { name: '成都', lon: 104.1, lat: 30.7, temp: 16.4, rain: 918 },
  { name: '西安', lon: 108.9, lat: 34.3, temp: 14.6, rain: 573 },
  { name: '哈尔滨', lon: 126.6, lat: 45.8, temp: 4.9, rain: 530 },
  { name: '乌鲁木齐', lon: 87.6, lat: 43.8, temp: 7.3, rain: 294 },
  { name: '台北', lon: 121.5, lat: 25.0, temp: 23.0, rain: 2400 },
  { name: '东京', lon: 139.7, lat: 35.7, temp: 15.4, rain: 1530 },
  { name: '伦敦', lon: -0.1, lat: 51.5, temp: 11.0, rain: 615 },
  { name: '纽约', lon: -74.0, lat: 40.7, temp: 12.9, rain: 1268 },
  { name: '悉尼', lon: 151.2, lat: -33.9, temp: 18.0, rain: 1213 },
  { name: '开罗', lon: 31.2, lat: 30.0, temp: 21.4, rain: 25 },
  { name: '里约', lon: -43.2, lat: -22.9, temp: 23.6, rain: 1173 },
  { name: '孟买', lon: 72.9, lat: 19.1, temp: 27.2, rain: 2213 },
  { name: '新加坡', lon: 103.8, lat: 1.3, temp: 26.9, rain: 2166 },
];
const citySymbol = (city: CityDef): string => {
  if (city.rain > 1500) return 'rain3';
  if (city.rain > 800) return 'shower';
  if (city.temp < 6) return 'snow1';
  if (city.rain < 100) return 'sun';
  return 'cloudy';
};
const effectColor: Record<Effect, string> = {
  sun: '#e5a13a',
  cloud: '#8f9aa5',
  rain: '#2b67a3',
  snow: '#cfe3f2',
  thunder: '#6a4fa3',
  fog: '#b9b3a6',
  dust: '#b98a4f',
};

// ───────────────────────── 状态 ─────────────────────────
interface WeatherState extends BaseLab3DState {
  sceneMode?: string;
  symbolA?: string;
  symbolB?: string;
  windDir?: number;
  windLevel?: number;
  cloudLayer?: number | string;
  selectedCity?: string;
  selectedDevice?: string;
}

const R = 3;

function buildWorld(host: { renderer: THREE.WebGLRenderer; envTexture: THREE.Texture; coarse: boolean }): World3DDefinition<WeatherState> {
  const scene = new THREE.Scene();
  const sceneFog = new THREE.Fog('#dfe7ea', 60, 240);
  scene.fog = sceneFog;
  const dark = isDark();

  // ── 天空 ──
  const skyGeometry = new THREE.SphereGeometry(320, 32, 16);
  skyGeometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(skyGeometry.attributes.position.count * 3), 3));
  const sky = new THREE.Mesh(
    skyGeometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);
  const skyTop = new THREE.Color();
  const skyBottom = new THREE.Color();
  const paintSky = (top: string, bottom: string): void => {
    skyTop.set(top);
    skyBottom.set(bottom);
    const position = skyGeometry.attributes.position;
    const color = skyGeometry.attributes.color as THREE.BufferAttribute;
    for (let index = 0; index < position.count; index += 1) {
      const t = clamp((position.getY(index) / 320) * 0.5 + 0.5, 0, 1);
      const eased = t * t * (3 - 2 * t);
      color.setXYZ(index, lerp(skyBottom.r, skyTop.r, eased), lerp(skyBottom.g, skyTop.g, eased), lerp(skyBottom.b, skyTop.b, eased));
    }
    color.needsUpdate = true;
  };

  // ── 灯光 ──
  const hemi = new THREE.HemisphereLight('#eef4fb', '#6f6352', 0.7);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3d6', 2.6);
  sun.position.set(9, 14, 6);
  sun.castShadow = true;
  const shadowSize = host.coarse ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -13;
  sun.shadow.camera.right = 13;
  sun.shadow.camera.top = 13;
  sun.shadow.camera.bottom = -13;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const flash = new THREE.PointLight('#cfe3ff', 0, 60, 1.4);
  flash.position.set(-2, 7, 2);
  scene.add(flash);

  // ═════════════════════ ① 微缩气象观测站 ═════════════════════
  const station = new THREE.Group();
  station.name = 'weather-station';
  scene.add(station);
  const devices: THREE.Object3D[] = [];

  const groundMaterial = new THREE.MeshStandardMaterial({ color: '#7fa15a', roughness: 0.95 });
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 0.5, 56, 1), groundMaterial);
  ground.position.y = -0.25;
  ground.receiveShadow = true;
  station.add(ground);
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(9.06, 9.06, 0.5, 56, 1, true),
    new THREE.MeshStandardMaterial({ color: '#8a6f4d', roughness: 0.9 }),
  );
  rim.position.y = -0.26;
  station.add(rim);
  const path = new THREE.Mesh(
    new THREE.CircleGeometry(1.1, 24),
    new THREE.MeshStandardMaterial({ color: '#c8b28a', roughness: 0.95 }),
  );
  path.rotation.x = -Math.PI / 2;
  path.position.set(-0.6, 0.012, 1.6);
  path.scale.set(1.6, 3.2, 1);
  path.receiveShadow = true;
  station.add(path);

  const white = new THREE.MeshStandardMaterial({ color: '#f8f6f0', roughness: 0.6 });
  const metal = new THREE.MeshStandardMaterial({ color: '#b9c0c6', roughness: 0.35, metalness: 0.6 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#4a545c', roughness: 0.5, metalness: 0.4 });
  const red = new THREE.MeshStandardMaterial({ color: '#b23a38', roughness: 0.5 });
  const markDevice = (group: THREE.Object3D, key: string, name: string): void => {
    group.userData = { device: key, name };
    group.traverse((child) => {
      child.userData = { device: key, name };
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    devices.push(group);
  };

  // 百叶箱
  const screen = new THREE.Group();
  screen.position.set(-3.2, 0, 0.8);
  for (const [x, z] of [
    [-0.36, -0.26],
    [0.36, -0.26],
    [-0.36, 0.26],
    [0.36, 0.26],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.0, 8), white);
    leg.position.set(x, 0.5, z);
    screen.add(leg);
  }
  const screenBody = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.7, 0.62), white);
  screenBody.position.y = 1.35;
  screen.add(screenBody);
  for (let index = 0; index < 6; index += 1) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.035, 0.7), white);
    slat.position.y = 1.06 + index * 0.115;
    slat.rotation.x = 0.0;
    screen.add(slat);
  }
  const screenRoof = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.3, 4, 1), white);
  screenRoof.rotation.y = Math.PI / 4;
  screenRoof.scale.set(1.05, 1, 0.85);
  screenRoof.position.y = 1.86;
  screen.add(screenRoof);
  const thermometer = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 10), red);
  thermometer.position.set(0.2, 1.32, 0.36);
  screen.add(thermometer);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), red);
  bulb.position.set(0.2, 1.08, 0.36);
  screen.add(bulb);
  markDevice(screen, 'screen', '百叶箱');

  // 翻斗雨量筒
  const gauge = new THREE.Group();
  gauge.position.set(-1.0, 0, 2.3);
  const gaugeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.12, 20), darkMetal);
  gaugeBase.position.y = 0.06;
  gauge.add(gaugeBase);
  const gaugeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.86, 24, 1, true), metal);
  gaugeBody.position.y = 0.55;
  gauge.add(gaugeBody);
  const gaugeFunnel = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.06, 0.22, 24, 1, true), metal);
  gaugeFunnel.position.y = 1.08;
  gauge.add(gaugeFunnel);
  const gaugeGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.25, 0.5, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: '#d8ecf7', roughness: 0.1, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  );
  gaugeGlass.position.y = 0.45;
  gauge.add(gaugeGlass);
  const bucket = new THREE.Group();
  bucket.position.y = 0.42;
  const bucketLeft = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.16), darkMetal);
  bucketLeft.position.x = -0.1;
  const bucketRight = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.16), darkMetal);
  bucketRight.position.x = 0.1;
  bucket.add(bucketLeft, bucketRight);
  gauge.add(bucket);
  markDevice(gauge, 'gauge', '翻斗雨量筒');

  // 风杆：风杯 + 风向标 + 风向袋
  const mast = new THREE.Group();
  mast.position.set(2.6, 0, -0.6);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.4, 12), metal);
  pole.position.y = 1.7;
  mast.add(pole);
  const anemometer = new THREE.Group();
  anemometer.position.y = 3.42;
  for (let index = 0; index < 3; index += 1) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 6), darkMetal);
    arm.rotation.z = Math.PI / 2;
    const holder = new THREE.Group();
    holder.rotation.y = (index / 3) * Math.PI * 2;
    arm.position.x = 0.25;
    holder.add(arm);
    const cup = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI), darkMetal);
    cup.position.x = 0.5;
    holder.add(cup);
    anemometer.add(holder);
  }
  mast.add(anemometer);
  const vane = new THREE.Group();
  vane.position.y = 3.0;
  const vaneRod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 8), darkMetal);
  vaneRod.rotation.z = Math.PI / 2;
  vane.add(vaneRod);
  const vaneHead = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 10), red);
  vaneHead.rotation.z = -Math.PI / 2;
  vaneHead.position.x = 0.62;
  vane.add(vaneHead);
  const vaneTail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.02), red);
  vaneTail.position.x = -0.6;
  vane.add(vaneTail);
  mast.add(vane);
  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.9, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: '#e2693a', roughness: 0.8, side: THREE.DoubleSide }),
  );
  sock.position.set(0.5, 2.3, 0);
  sock.rotation.z = -Math.PI / 2;
  mast.add(sock);
  markDevice(mast, 'wind', '风杯与风向标');

  // 树（树冠随风弯曲）
  const trees: THREE.Group[] = [];
  const crowns: THREE.Group[] = [];
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: '#6b4a2c', roughness: 0.9 });
  const leafMaterial = new THREE.MeshStandardMaterial({ color: '#4f8b46', roughness: 0.85 });
  const makeTree = (x: number, z: number, scale: number): void => {
    const tree = new THREE.Group();
    tree.position.set(x, 0, z);
    tree.scale.setScalar(scale);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 1.5, 8), trunkMaterial);
    trunk.position.y = 0.75;
    tree.add(trunk);
    const crown = new THREE.Group();
    crown.position.y = 1.45;
    for (const [cx, cy, cz, r] of [
      [0, 0.45, 0, 0.62],
      [0.35, 0.2, 0.12, 0.42],
      [-0.3, 0.28, -0.1, 0.45],
      [0.05, 0.85, -0.05, 0.4],
    ]) {
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leafMaterial);
      blob.position.set(cx, cy, cz);
      crown.add(blob);
    }
    tree.add(crown);
    crowns.push(crown);
    markDevice(tree, 'tree', '树（随风弯曲）');
    station.add(tree);
    trees.push(tree);
  };
  makeTree(4.6, 2.2, 1.15);
  makeTree(-5.2, -2.6, 0.95);
  makeTree(-0.4, -5.6, 1.05);

  // 18 种天气符号牌
  const atlas = symbolAtlas();
  const board = new THREE.Group();
  board.position.set(0.4, 0, -3.6);
  const boardPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 2.7),
    new THREE.MeshBasicMaterial({ map: atlas, toneMapped: false }),
  );
  boardPlane.position.y = 2.35;
  board.add(boardPlane);
  const boardBack = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.9, 0.1), new THREE.MeshStandardMaterial({ color: '#6f5a44', roughness: 0.8 }));
  boardBack.position.set(0, 2.35, -0.06);
  board.add(boardBack);
  for (const x of [-2.3, 2.3]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 8), new THREE.MeshStandardMaterial({ color: '#6f5a44', roughness: 0.8 }));
    post.position.set(x, 0.55, -0.06);
    board.add(post);
  }
  const frameA = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.92, 0.04),
    new THREE.MeshBasicMaterial({ color: '#b23a38', transparent: true, opacity: 0.0, toneMapped: false }),
  );
  const frameB = frameA.clone();
  frameA.position.z = 0.03;
  frameB.position.z = 0.03;
  board.add(frameA, frameB);
  markDevice(board, 'board', '天气符号牌');

  station.add(screen, gauge, mast, board);

  // 云、太阳、雾团
  const cloudMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
  const clouds: THREE.Group[] = [];
  const makeCloud = (x: number, y: number, z: number, scale: number): void => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.scale.setScalar(scale);
    for (const [cx, cy, cz, r] of [
      [0, 0, 0, 0.9],
      [0.9, -0.1, 0.1, 0.7],
      [-0.85, -0.12, -0.1, 0.72],
      [0.3, 0.35, -0.2, 0.6],
      [-0.35, 0.28, 0.2, 0.55],
    ]) {
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), cloudMaterial);
      blob.position.set(cx, cy, cz);
      group.add(blob);
    }
    station.add(group);
    clouds.push(group);
  };
  makeCloud(-4, 6.2, -3, 1.4);
  makeCloud(2.5, 6.8, -1.5, 1.7);
  makeCloud(5.5, 6.0, 3, 1.2);
  makeCloud(-1, 7.2, 4.5, 1.5);

  const sunBall = new THREE.Mesh(new THREE.SphereGeometry(0.9, 24, 16), new THREE.MeshBasicMaterial({ color: '#ffe28a', toneMapped: false, fog: false }));
  sunBall.position.set(8, 10, -9);
  station.add(sunBall);
  const sunHalo = new THREE.Mesh(
    new THREE.SphereGeometry(1.9, 24, 16),
    new THREE.MeshBasicMaterial({ color: '#fff2c4', transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false, fog: false }),
  );
  sunHalo.position.copy(sunBall.position);
  station.add(sunHalo);

  const fogMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false });
  const fogBanks: THREE.Mesh[] = [];
  for (let index = 0; index < 6; index += 1) {
    const bank = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), fogMaterial);
    bank.scale.set(4.6, 0.9, 3.2);
    bank.position.set(-6 + index * 2.6, 0.9 + (index % 3) * 0.5, -3 + ((index * 2.3) % 7));
    bank.visible = false;
    station.add(bank);
    fogBanks.push(bank);
  }

  // 雨（线段）与雪（点）
  const RAIN_COUNT = 520;
  const rainPositions = new Float32Array(RAIN_COUNT * 6);
  const rainSeeds = new Float32Array(RAIN_COUNT * 4);
  for (let index = 0; index < RAIN_COUNT; index += 1) {
    rainSeeds[index * 4] = (hash2(index, 1) - 0.5) * 20;
    rainSeeds[index * 4 + 1] = (hash2(index, 2) - 0.5) * 20;
    rainSeeds[index * 4 + 2] = hash2(index, 3);
    rainSeeds[index * 4 + 3] = 0.7 + hash2(index, 4) * 0.6;
  }
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMaterial = new THREE.LineBasicMaterial({ color: '#5f86ad', transparent: true, opacity: 0, depthWrite: false });
  const rain = new THREE.LineSegments(rainGeometry, rainMaterial);
  rain.frustumCulled = false;
  station.add(rain);

  const SNOW_COUNT = 560;
  const snowPositions = new Float32Array(SNOW_COUNT * 3);
  const snowSeeds = new Float32Array(SNOW_COUNT * 4);
  for (let index = 0; index < SNOW_COUNT; index += 1) {
    snowSeeds[index * 4] = (hash2(index, 11) - 0.5) * 20;
    snowSeeds[index * 4 + 1] = (hash2(index, 12) - 0.5) * 20;
    snowSeeds[index * 4 + 2] = hash2(index, 13);
    snowSeeds[index * 4 + 3] = 0.6 + hash2(index, 14) * 0.8;
  }
  const snowGeometry = new THREE.BufferGeometry();
  snowGeometry.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const snowMaterial = new THREE.PointsMaterial({
    size: 0.2,
    sizeAttenuation: true,
    map: softDot('rgba(255,255,255,1)'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const snow = new THREE.Points(snowGeometry, snowMaterial);
  snow.frustumCulled = false;
  station.add(snow);

  // 闪电
  const boltPoints = new Float32Array(12 * 3);
  const boltGeometry = new THREE.BufferGeometry();
  boltGeometry.setAttribute('position', new THREE.BufferAttribute(boltPoints, 3));
  const bolt = new THREE.Line(boltGeometry, new THREE.LineBasicMaterial({ color: '#fff6c9', toneMapped: false, fog: false }));
  bolt.frustumCulled = false;
  bolt.visible = false;
  station.add(bolt);

  // 选中高亮环
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.045, 8, 40),
    new THREE.MeshBasicMaterial({ color: '#b23a38', toneMapped: false }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.visible = false;
  station.add(ring);

  // ═════════════════════ ② 卫星云图地球 ═════════════════════
  const globe = new THREE.Group();
  globe.name = 'weather-globe';
  globe.visible = false;
  scene.add(globe);
  const earth = createEarthTexture(host.renderer, { width: host.coarse ? 1024 : 2048, height: host.coarse ? 512 : 1024 });
  satelliteRecolor(earth.canvas);
  earth.texture.needsUpdate = true;
  const earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(R, 96, 64),
    new THREE.MeshStandardMaterial({ map: earth.texture, roughness: 0.85, metalness: 0 }),
  );
  globe.add(earthMesh);
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.06, 48, 32),
    new THREE.MeshBasicMaterial({ color: '#9fd0ff', transparent: true, opacity: 0.16, side: THREE.BackSide, depthWrite: false }),
  );
  globe.add(halo);
  const cloudLayers: THREE.Mesh[] = [];
  const cloudLayerMaterials: THREE.MeshBasicMaterial[] = [];
  for (let index = 0; index < 3; index += 1) {
    const material = new THREE.MeshBasicMaterial({
      map: cloudTexture(index + 1),
      transparent: true,
      opacity: 0.9 - index * 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(R * (1.012 + index * 0.018), 64, 40), material);
    mesh.rotation.y = index * 1.7;
    globe.add(mesh);
    cloudLayers.push(mesh);
    cloudLayerMaterials.push(material);
  }

  interface CityNode {
    def: CityDef;
    column: THREE.Mesh;
    cap: THREE.Mesh;
    anchor: THREE.Vector3;
    height: number;
    symbol: string;
  }
  const cityNodes: CityNode[] = [];
  const columnGeometry = new THREE.CylinderGeometry(0.07, 0.07, 1, 10, 1);
  columnGeometry.translate(0, 0.5, 0);
  const capGeometry = new THREE.SphereGeometry(0.12, 12, 10);
  const up = new THREE.Vector3(0, 1, 0);
  for (const def of CITIES) {
    const symbol = citySymbol(def);
    const effect = effectOf(symbol);
    const height = 0.25 + (def.rain / 2400) * 1.5;
    const material = new THREE.MeshStandardMaterial({
      color: effectColor[effect],
      roughness: 0.5,
      emissive: effectColor[effect],
      emissiveIntensity: 0.25,
    });
    const column = new THREE.Mesh(columnGeometry, material);
    const normal = lonLatToVec3(def.lon, def.lat).normalize();
    column.position.copy(normal).multiplyScalar(R * 1.005);
    column.quaternion.setFromUnitVectors(up, normal);
    column.scale.set(1, height, 1);
    column.userData = { city: def.name };
    const cap = new THREE.Mesh(capGeometry, material);
    cap.position.copy(normal).multiplyScalar(R * 1.005 + height);
    cap.userData = { city: def.name };
    globe.add(column, cap);
    cityNodes.push({ def, column, cap, anchor: normal.clone().multiplyScalar(R * 1.005 + height + 0.22), height, symbol });
  }

  // ── 运行状态 ──
  let themeDark = dark;
  let vaneAngle = 0;
  let cupAngle = 0;
  let bucketAngle = 0;
  let bucketCount = 0;
  let bucketTimer = 0;
  let spinAngle = 0;
  let selectedDevice = '';
  let selectedCity = '';
  let currentSymbolA = 'cloudy';
  const scratch = new THREE.Vector3();
  const scratchColor = new THREE.Color();
  const groundBase = new THREE.Color('#7fa15a');
  const groundWet = new THREE.Color('#5d7c47');
  const groundSnow = new THREE.Color('#eef3f6');
  const poseGlobe = new THREE.Vector3(0, 0, 0);
  const poseWind = new THREE.Vector3(2.6, 2.4, -0.6);
  const poseTop = new THREE.Vector3(0, 1, 0);
  const poseTilt = new THREE.Vector3(0, 1.6, 0);
  const poseStation = new THREE.Vector3(0, 1.8, 0);
  const labelCenter = new THREE.Vector3();

  const modeOf = (state: WeatherState): 'station' | 'satGlobe' => {
    const explicit = strOf(state, 'sceneMode', '');
    if (explicit === 'station' || explicit === 'satGlobe') return explicit;
    return state.step === 2 ? 'satGlobe' : 'station';
  };

  const symbolAOf = (state: WeatherState, elapsed: number): string => {
    // play=true（自动巡览）时正常轮播 18 种天气符号，不被默认的 symbolA 屏蔽
    if (state.play) return SYMBOLS[Math.floor(elapsed / 2.6) % SYMBOLS.length].key;
    const explicit = strOf(state, 'symbolA', '');
    if (explicit) return explicit;
    return state.step === 1 ? 'rain2' : 'cloudy';
  };
  const symbolBOf = (state: WeatherState): string => strOf(state, 'symbolB', 'fog');

  const poseFor = (state: WeatherState): { target: THREE.Vector3; az: number; el: number; dist: number } => {
    const mode = modeOf(state);
    if (mode === 'satGlobe') {
      if (state.view === 'top') return { target: poseGlobe, az: -154, el: 78, dist: 12 };
      if (state.view === 'tilt') return { target: poseGlobe, az: -120, el: 34, dist: 12.5 };
      return { target: poseGlobe, az: -154, el: 20, dist: 12 };
    }
    if (state.view === 'wind') return { target: poseWind, az: -34, el: 12, dist: 15 };
    if (state.view === 'top') return { target: poseTop, az: 0, el: 80, dist: 26 };
    if (state.view === 'tilt') return { target: poseTilt, az: 34, el: 26, dist: 24 };
    return { target: poseStation, az: 16, el: 16, dist: 23 };
  };

  const definition: World3DDefinition<WeatherState> = {
    scene,
    exposure: 1.0,
    style: { bgTop: dark ? '#1c2733' : '#dce8ee', bgBottom: dark ? '#0e141b' : '#f6f1e6' },
    cam: { fov: 30, near: 0.5, far: 800, dist: [7, 42], el: [-4, 88], az: [-180, 180], pan: 8 },
    poseKey: (state) => `${modeOf(state)}|${state.view}`,
    pose: (state) => poseFor(state),
    update(state, dt, elapsed) {
      const nowDark = isDark();
      const mode = modeOf(state);
      station.visible = mode === 'station';
      globe.visible = mode === 'satGlobe';

      if (nowDark !== themeDark) {
        themeDark = nowDark;
        hemi.intensity = nowDark ? 0.4 : 0.7;
        sun.intensity = nowDark ? 1.8 : 2.6;
        scene.environmentIntensity = nowDark ? 0.2 : 0.32;
      }

      if (mode === 'satGlobe') {
        const layerValue = state.cloudLayer;
        let layers = 2;
        if (typeof layerValue === 'number') layers = clamp(Math.round(layerValue), 0, 3);
        else if (typeof layerValue === 'string') {
          layers = layerValue === 'none' ? 0 : layerValue === 'low' ? 1 : layerValue === 'mid' ? 2 : 3;
        }
        for (let index = 0; index < cloudLayers.length; index += 1) {
          const mesh = cloudLayers[index];
          mesh.visible = index < layers;
          mesh.rotation.y += dt * (0.045 + index * 0.022) * (boolOf(state, 'spin', true) ? 1 : 0.15);
          cloudLayerMaterials[index].opacity = (0.92 - index * 0.2) * (nowDark ? 0.8 : 1);
        }
        if (boolOf(state, 'spin', false)) {
          spinAngle += dt * 0.25;
          globe.rotation.y = spinAngle;
        }
        selectedCity = strOf(state, 'selectedCity', '');
        for (const node of cityNodes) {
          const active = node.def.name === selectedCity;
          const pulse = 1 + (active ? 0.25 + 0.1 * Math.sin(elapsed * 4) : 0);
          node.column.scale.set(pulse, node.height * (active ? 1.12 : 1), pulse);
          const material = node.column.material as THREE.MeshStandardMaterial;
          material.emissiveIntensity = active ? 0.75 : 0.25;
          const normal = lonLatToVec3(node.def.lon, node.def.lat).normalize();
          node.cap.position.copy(normal).multiplyScalar(R * 1.005 + node.height * (active ? 1.12 : 1));
        }
        paintSky(nowDark ? '#141c26' : '#cfe2ee', nowDark ? '#0b1016' : '#eef3f1');
        sceneFog.near = 120;
        sceneFog.far = 400;
        return;
      }

      // ── 观测站模式 ──
      const symbolA = symbolAOf(state, elapsed);
      currentSymbolA = symbolA;
      const symbolB = symbolBOf(state);
      const effect = effectOf(symbolA);
      const windLevel = clamp(numOf(state, 'windLevel', state.step === 1 ? 6 : 4), 0, 12);
      const windDir = numOf(state, 'windDir', 315);
      const windSpeed = windLevel / 12;
      // 风的来向（气象风向）→ 风吹去的水平方向
      const fromRad = windDir * DEG;
      const toX = -Math.sin(fromRad);
      const toZ = Math.cos(fromRad);
      // 风向标箭头指向风的来向（+X = 东，-Z = 北；rotation.y = θ 时箭头朝 (cos θ, 0, -sin θ)）
      const targetVane = Math.atan2(toZ, -toX);
      let delta = targetVane - vaneAngle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      vaneAngle += delta * (1 - Math.exp(-dt * 4));
      vane.rotation.y = vaneAngle + Math.sin(elapsed * (2 + windLevel)) * 0.05 * (0.3 + windSpeed);
      cupAngle += dt * (0.4 + windLevel * 1.5);
      anemometer.rotation.y = cupAngle;
      // 风向袋：锥尖顺风飘（rotation.z 先把锥轴放平并随风小下垂，再由 rotation.y 定方位）
      sock.rotation.z = -Math.PI / 2 - (1 - windSpeed) * 0.9 + Math.sin(elapsed * 3) * 0.06 * (0.4 + windSpeed);
      sock.rotation.y = Math.atan2(-toZ, toX);

      // 树冠随风弯曲
      for (let index = 0; index < trees.length; index += 1) {
        const crown = crowns[index];
        const sway = Math.sin(elapsed * (1.6 + windLevel * 0.25) + index * 1.3) * (0.03 + windSpeed * 0.09);
        const bend = 0.05 + windSpeed * 0.42 + sway;
        crown.rotation.set(toZ * bend, 0, -toX * bend);
      }

      // 云与日照
      const cloudiness = effect === 'sun' ? 0.15 : effect === 'cloud' ? 0.6 : effect === 'fog' || effect === 'dust' ? 0.7 : 1;
      for (let index = 0; index < clouds.length; index += 1) {
        const group = clouds[index];
        group.position.x += toX * windSpeed * dt * 1.6;
        group.position.z += toZ * windSpeed * dt * 1.6;
        if (group.position.x > 12) group.position.x -= 24;
        if (group.position.x < -12) group.position.x += 24;
        if (group.position.z > 12) group.position.z -= 24;
        if (group.position.z < -12) group.position.z += 24;
        group.scale.setScalar((0.9 + cloudiness * 0.7) * (index % 2 ? 1.4 : 1.2));
      }
      scratchColor.set(effect === 'sun' ? '#ffffff' : effect === 'cloud' ? '#e9edf0' : effect === 'snow' ? '#d5dbe0' : '#7d8791');
      cloudMaterial.color.lerp(scratchColor, 1 - Math.exp(-dt * 4));
      sunBall.visible = effect === 'sun' || effect === 'cloud';
      sunHalo.visible = sunBall.visible;
      (sunHalo.material as THREE.MeshBasicMaterial).opacity = effect === 'sun' ? 0.34 : 0.14;
      const targetSun = effect === 'sun' ? 2.9 : effect === 'cloud' ? 2.1 : effect === 'fog' || effect === 'dust' ? 1.4 : 1.2;
      sun.intensity += (targetSun - sun.intensity) * (1 - Math.exp(-dt * 3));
      hemi.intensity = (nowDark ? 0.4 : 0.7) * (effect === 'sun' ? 1 : effect === 'cloud' ? 0.9 : 0.72);

      // 雨
      const rainAmount = effect === 'rain' ? 0.55 : effect === 'thunder' ? 1 : 0;
      rainMaterial.opacity += (rainAmount * 0.75 - rainMaterial.opacity) * (1 - Math.exp(-dt * 4));
      rain.visible = rainMaterial.opacity > 0.02;
      if (rain.visible) {
        const slantX = toX * windSpeed * 1.6;
        const slantZ = toZ * windSpeed * 1.6;
        for (let index = 0; index < RAIN_COUNT; index += 1) {
          const x = rainSeeds[index * 4];
          const z = rainSeeds[index * 4 + 1];
          const phase = rainSeeds[index * 4 + 2];
          const speed = rainSeeds[index * 4 + 3];
          const fall = (phase + elapsed * speed * 1.35) % 1;
          const y = 9.5 - fall * 9.5;
          const offset = index * 6;
          rainPositions[offset] = x + slantX * fall * 4;
          rainPositions[offset + 1] = y;
          rainPositions[offset + 2] = z + slantZ * fall * 4;
          rainPositions[offset + 3] = rainPositions[offset] - slantX * 0.22;
          rainPositions[offset + 4] = y + 0.5;
          rainPositions[offset + 5] = rainPositions[offset + 2] - slantZ * 0.22;
        }
        (rainGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }

      // 雪
      const snowAmount = effect === 'snow' ? 1 : 0;
      snowMaterial.opacity += (snowAmount * 0.95 - snowMaterial.opacity) * (1 - Math.exp(-dt * 3));
      snow.visible = snowMaterial.opacity > 0.02;
      if (snow.visible) {
        for (let index = 0; index < SNOW_COUNT; index += 1) {
          const x = snowSeeds[index * 4];
          const z = snowSeeds[index * 4 + 1];
          const phase = snowSeeds[index * 4 + 2];
          const speed = snowSeeds[index * 4 + 3];
          const fall = (phase + elapsed * speed * 0.22) % 1;
          snowPositions[index * 3] = x + toX * windSpeed * fall * 5 + Math.sin(elapsed * 1.4 + index) * 0.25;
          snowPositions[index * 3 + 1] = 9 - fall * 9;
          snowPositions[index * 3 + 2] = z + toZ * windSpeed * fall * 5 + Math.cos(elapsed * 1.1 + index) * 0.25;
        }
        (snowGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }

      // 闪电
      const thundering = effect === 'thunder';
      if (thundering) {
        const cycle = elapsed % 3.4;
        const strike = cycle > 2.2 && cycle < 2.36;
        bolt.visible = strike || (cycle > 2.5 && cycle < 2.58);
        flash.intensity = strike ? 60 : cycle > 2.5 && cycle < 2.58 ? 28 : 0;
        if (bolt.visible) {
          const seed = Math.floor(elapsed / 3.4);
          for (let index = 0; index < 12; index += 1) {
            const t = index / 11;
            boltPoints[index * 3] = -3 + t * 1.6 + (hash2(index, seed) - 0.5) * 1.1;
            boltPoints[index * 3 + 1] = 6.4 - t * 6.4;
            boltPoints[index * 3 + 2] = 1 + (hash2(index + 31, seed) - 0.5) * 0.9;
          }
          (boltGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        }
      } else {
        bolt.visible = false;
        flash.intensity = 0;
      }

      // 雾 / 霾 / 沙尘
      const fogAmount = effect === 'fog' ? 1 : effect === 'dust' ? 0.75 : 0;
      fogMaterial.opacity += (fogAmount * 0.2 - fogMaterial.opacity) * (1 - Math.exp(-dt * 3));
      fogMaterial.color.set(effect === 'dust' ? '#d9b98a' : '#ffffff');
      for (let index = 0; index < fogBanks.length; index += 1) {
        const bank = fogBanks[index];
        bank.visible = fogMaterial.opacity > 0.01;
        bank.position.x += toX * (0.25 + windSpeed) * dt;
        bank.position.z += toZ * (0.25 + windSpeed) * dt;
        if (bank.position.x > 9) bank.position.x -= 18;
        if (bank.position.x < -9) bank.position.x += 18;
        if (bank.position.z > 9) bank.position.z -= 18;
        if (bank.position.z < -9) bank.position.z += 18;
      }
      sceneFog.near = effect === 'fog' ? 14 : effect === 'dust' ? 18 : 60;
      sceneFog.far = effect === 'fog' ? 46 : effect === 'dust' ? 56 : 240;
      sceneFog.color.set(nowDark ? '#1c2733' : effect === 'dust' ? '#e2cfae' : '#dfe7ea');

      // 地面干湿 / 积雪
      const targetGround = effect === 'snow' ? groundSnow : effect === 'rain' || effect === 'thunder' ? groundWet : groundBase;
      groundMaterial.color.lerp(targetGround, 1 - Math.exp(-dt * 2.5));
      groundMaterial.roughness = effect === 'rain' || effect === 'thunder' ? 0.55 : 0.95;

      // 翻斗雨量筒
      if (rainAmount > 0) {
        bucketTimer += dt * (0.5 + rainAmount);
        const next = Math.floor(bucketTimer / 0.8);
        if (next !== bucketCount) {
          bucketCount = next;
          bucketAngle = bucketAngle > 0 ? -0.38 : 0.38;
        }
      }
      bucket.rotation.z += (bucketAngle - bucket.rotation.z) * (1 - Math.exp(-dt * 9));

      // 符号牌高亮框
      const place = (frame: THREE.Mesh, key: string): void => {
        const index = symbolIndex(key);
        const material = frame.material as THREE.MeshBasicMaterial;
        if (index < 0) {
          material.opacity = 0;
          return;
        }
        const col = index % SYMBOL_COLS;
        const row = Math.floor(index / SYMBOL_COLS);
        frame.position.set(-2.25 + col * 0.9, 3.2 - row * 0.9, 0.03);
        material.opacity = 0.85;
      };
      place(frameA, symbolA);
      place(frameB, symbolB);

      // 选中设备高亮环
      selectedDevice = strOf(state, 'selectedDevice', '');
      const device = devices.find((item) => item.userData.device === selectedDevice);
      ring.visible = Boolean(device);
      if (device) {
        ring.position.set(device.position.x, 0.06, device.position.z);
        const scale = selectedDevice === 'board' ? 3.2 : selectedDevice === 'wind' ? 0.9 : 1.1;
        ring.scale.setScalar(scale);
      }

      paintSky(
        effect === 'sun' ? (nowDark ? '#1f2c3a' : '#bfe0f2') : effect === 'cloud' ? (nowDark ? '#1c2630' : '#d5e3ec') : nowDark ? '#161d25' : '#b9c6d0',
        nowDark ? '#0d1218' : '#f1ede2',
      );
    },
    labels(helper: World3DLabelHelper, state: WeatherState, alpha: number) {
      const mode = modeOf(state);
      if (mode === 'satGlobe') {
        const center = helper.scr(labelCenter.set(0, 0, 0));
        for (const node of cityNodes) {
          scratch.copy(node.anchor).applyAxisAngle(up, globe.rotation.y);
          const projected = helper.scr(scratch);
          if (!projected) continue;
          if (center && projected.z > center.z) continue;
          const active = node.def.name === selectedCity;
          helper.tag(`city-${node.def.name}`, `${node.def.name} ${symbolName(node.symbol)} ${node.def.rain}mm`, projected.x, projected.y, {
            dot: effectColor[effectOf(node.symbol)],
            op: alpha * (active ? 1 : 0.86),
            size: active ? 0.98 : 0.8,
          });
        }
        helper.hand('sat-legend', '卫星云图：绿陆 · 蓝海 · 越白云越厚', helper.VW * 0.5, helper.VH * 0.06, {
          color: '#2b67a3',
          size: 0.86,
          op: alpha * 0.9,
        });
        return;
      }
      const symbolA = currentSymbolA;
      const windLevel = clamp(numOf(state, 'windLevel', state.step === 1 ? 6 : 4), 0, 12);
      const windDir = numOf(state, 'windDir', 315);
      const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
      const windName = dirs[Math.round((((windDir % 360) + 360) % 360) / 45) % 8];
      const at = (id: string, text: string, x: number, y: number, z: number, key: string): void => {
        const projected = helper.scr(labelCenter.set(x, y, z));
        if (!projected) return;
        helper.tag(id, text, projected.x, projected.y, { key, op: alpha, size: 0.84 });
      };
      at('dev-screen', '百叶箱（温度计）', -3.2, 2.35, 0.8, '#8a6a3f');
      at('dev-gauge', `翻斗雨量筒${bucketCount ? ` · 已翻 ${bucketCount} 次` : ''}`, -1.0, 1.5, 2.3, '#2b67a3');
      at('dev-wind', `风向标：${windName}风 ${windLevel} 级`, 2.6, 3.95, -0.6, '#b23a38');
      at('dev-tree', '树（随风弯曲）', 4.6, 3.0, 2.2, '#3d7a4f');
      at('dev-board', `天气符号牌 · ${symbolName(symbolA)}`, 0.4, 4.05, -3.6, '#2f261e');
      if (selectedDevice) {
        const device = devices.find((item) => item.userData.device === selectedDevice);
        if (device) {
          helper.hand('dev-selected', `选中：${device.userData.name as string}`, helper.VW * 0.5, helper.VH * 0.06, {
            color: '#b23a38',
            size: 0.9,
            op: alpha,
          });
        }
      }
    },
    pick(raycaster: THREE.Raycaster, state: WeatherState, engine: LabEngine3DBridge<WeatherState>) {
      if (modeOf(state) === 'satGlobe') {
        const hits = raycaster.intersectObjects(globe.children, false);
        const hit = hits.find((item) => Boolean(item.object.userData?.city));
        if (!hit) return;
        const city = hit.object.userData.city as string;
        engine.patchState?.({ selectedCity: city });
        return;
      }
      const hits = raycaster.intersectObjects(devices, true);
      const hit = hits.find((item) => Boolean(item.object.userData?.device));
      if (!hit) return;
      const key = hit.object.userData.device as string;
      engine.patchState?.({ selectedDevice: key });
      engine.pickAt3d?.(hit.point.x, hit.point.z, key);
    },
    hover(raycaster: THREE.Raycaster, state: WeatherState) {
      if (modeOf(state) === 'satGlobe') {
        return raycaster.intersectObjects(globe.children, false).some((item) => Boolean(item.object.userData?.city));
      }
      return raycaster.intersectObjects(devices, true).some((item) => Boolean(item.object.userData?.device));
    },
    dispose() {
      earth.texture.dispose();
      atlas.dispose();
      rainGeometry.dispose();
      snowGeometry.dispose();
      boltGeometry.dispose();
      skyGeometry.dispose();
    },
  };

  return definition;
}

export default createWorldSceneModule<WeatherState>((host) => buildWorld(host));
