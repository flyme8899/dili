/**
 * 书房剧场核心引擎（1:1 复刻原站 room3d-HVC8fXL_.js）。
 *
 * 包含：舞台与 PMREM 环境、5 灯影棚、水彩晕开入场着色器（growable）、实木书房与布面精装书、
 * 经典木座黄铜地球仪支架、自转流动箭头、预热 warmUp，以及相机姿态/缓动常量。
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createLabelLayer } from './labelLayer';

export { createLabelLayer };
export type { LabelLayer } from './labelLayer';

const DEG = Math.PI / 180;
const INK = '#2f261e';
const RED = '#b23a38';

// ───────────────────────── 核心常量 ─────────────────────────
export const TILT = 23.5;
export const RING = 1.1;
export const RW = 0.068;
export const RT = 0.034;
export const Y0 = -1.724;
export const ZW = -1.45;
export const D0 = 7.6;
export const FOV = 30;

export interface Pose {
  az: number;
  el: number;
  roll: number;
  dist?: number;
}

export const POSES: Record<string, Pose> = {
  flat: { az: 0, el: 12, roll: 0 },
  front: { az: -24, el: 15, roll: 0 },
  north: { az: 90, el: 90 - TILT, roll: 90 },
  south: { az: -90, el: -66.5, roll: 90 },
};

export const AZ: readonly [number, number] = [-80, 80];
export const EL: readonly [number, number] = [-6, 72];
export const DIST: readonly [number, number] = [3.4, 14];
export const ENTER = 2000;
export const EXIT = 1100;
export const GROW0 = 0.3;
export const GROW1 = 40;

// ───────────────────────── 缓动 ─────────────────────────
export const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const easeIO = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** cubic-bezier(x1, y1, x2, y2) 求值（牛顿迭代） */
export function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number): number => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number): number => ((ay * t + by) * t + cy) * t;
  const sampleDeriv = (t: number): number => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number): number => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i += 1) {
      const dx = sampleX(t) - x;
      const d = sampleDeriv(t);
      if (Math.abs(dx) < 1e-5 || Math.abs(d) < 1e-6) break;
      t -= dx / d;
    }
    return sampleY(clamp(t, 0, 1));
  };
}

export const morphIn = bezier(0.22, 0.8, 0.2, 1);
export const morphOut = bezier(0.5, 0, 0.2, 1);
export const cutEase = bezier(0.45, 0, 0.2, 1);

/** 轻微回弹的落定曲线 */
export function fall(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const knee = 0.84;
  if (t < knee) {
    const s = t / knee;
    return s * s * (1.6 - 0.6 * s);
  }
  const a = (t - knee) / (1 - knee);
  return 1 - 0.035 * Math.sin(Math.PI * a) * (1 - 0.35 * a);
}

export const sine = (t: number): number => 0.5 - Math.cos(Math.PI * t) / 2;
export const growAt = (t: number): number => GROW0 * Math.pow(GROW1 / GROW0, t);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const lerpPose = (from: Pose, to: Pose, t: number): Required<Pose> => ({
  az: lerp(from.az, to.az, t),
  el: lerp(from.el, to.el, t),
  roll: lerp(from.roll, to.roll, t),
  dist: lerp(from.dist ?? D0, to.dist ?? D0, t),
});

/** 可复现的线性同余随机数 */
export const rng = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
};

export const calm = (): boolean =>
  document.body.classList.contains('still') || matchMedia('(prefers-reduced-motion: reduce)').matches;

export const SLOW: number =
  typeof location !== 'undefined' ? clamp(Number(new URLSearchParams(location.search).get('slowmo')) || 1, 1, 20) : 1;

/** 让出一帧，避免长任务卡住主线程 */
export const yieldFrame = (): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, 0));

// ───────────────────────── 贴图工具 ─────────────────────────
export function canvas2d(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d') as CanvasRenderingContext2D];
}

export function asTexture(canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer, srgb = true): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

export function woodTexture(
  renderer: THREE.WebGLRenderer,
  { w = 2048, h = 1024, tones, seed = 3, lines = 340 }: { w?: number; h?: number; tones: string[]; seed?: number; lines?: number },
): THREE.Texture {
  // 小尺寸直接写像素。软件渲染上第一次 Canvas2D 描边会卡大约一分半，和分辨率几乎无关。
  if (w * h <= 512 * 512) {
    const data = new Uint8Array(w * h * 4);
    const rand = rng(seed);
    const rgb = tones.map((hex) => {
      const n = Number.parseInt(hex.slice(1), 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
    });
    for (let y = 0; y < h; y += 1) {
      const f = (y / Math.max(1, h - 1)) * (rgb.length - 1);
      const i0 = Math.min(rgb.length - 1, Math.floor(f));
      const i1 = Math.min(rgb.length - 1, i0 + 1);
      const u = f - i0;
      const c0 = rgb[i0];
      const c1 = rgb[i1];
      for (let x = 0; x < w; x += 1) {
        const grain = Math.sin(x * 0.07 + y * 0.15) * 7;
        const i = (y * w + x) * 4;
        data[i] = c0[0] * (1 - u) + c1[0] * u + grain;
        data[i + 1] = c0[1] * (1 - u) + c1[1] * u + grain * 0.86;
        data[i + 2] = c0[2] * (1 - u) + c1[2] * u + grain * 0.7;
        data[i + 3] = 255;
      }
    }
    const bands = Math.min(lines, 48);
    for (let n = 0; n < bands; n += 1) {
      const y0 = Math.floor(rand() * h);
      const shift = (rand() - 0.5) * 28;
      for (let x = 0; x < w; x += 1) {
        const y = Math.min(h - 1, Math.max(0, y0 + Math.floor(Math.sin(x * 0.04 + n) * 2)));
        const i = (y * w + x) * 4;
        data[i] += shift;
        data[i + 1] += shift * 0.85;
        data[i + 2] += shift * 0.65;
      }
    }
    const texture = new THREE.DataTexture(data, w, h);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
    return texture;
  }
  const [canvas, ctx] = canvas2d(w, h);
  const rand = rng(seed);
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  tones.forEach((tone, index) => gradient.addColorStop(index / (tones.length - 1), tone));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < lines; i += 1) {
    const y0 = rand() * h;
    const amp = 2 + rand() * 12;
    const freq = 1 + Math.floor(rand() * 3);
    const phase = rand() * 6.28;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y =
        y0 +
        Math.sin((x / w) * Math.PI * 2 * freq + phase) * amp +
        Math.sin((x / w) * Math.PI * 2 * (freq + 2) + phase * 2) * amp * 0.25;
      if (x) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    const dark = rand() < 0.62;
    ctx.strokeStyle = dark ? `rgba(28,12,3,${0.05 + rand() * 0.13})` : `rgba(255,212,160,${0.03 + rand() * 0.06})`;
    ctx.lineWidth = 0.6 + rand() * 2.4;
    ctx.stroke();
  }
  const image = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (rand() - 0.5) * 12;
    image.data[i] += n;
    image.data[i + 1] += n * 0.9;
    image.data[i + 2] += n * 0.8;
  }
  ctx.putImageData(image, 0, 0);
  return asTexture(canvas, renderer);
}

/** 米白拉毛灰泥墙。软件渲染用纯色像素，不走 Canvas2D，墙色仍是米白。 */
export function plasterTexture(renderer: THREE.WebGLRenderer, simple = false): THREE.Texture {
  if (simple) {
    const data = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i += 1) {
      data[i * 4] = 239;
      data[i * 4 + 1] = 230;
      data[i * 4 + 2] = 212;
      data[i * 4 + 3] = 255;
    }
    const texture = new THREE.DataTexture(data, 4, 4);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.needsUpdate = true;
    return texture;
  }
  const [canvas, ctx] = canvas2d(512, 512);
  const rand = rng(17);
  const image = ctx.createImageData(512, 512);
  for (let i = 0; i < 512 * 512; i += 1) {
    const v = 236 + (rand() - 0.5) * 16;
    image.data[i * 4] = v;
    image.data[i * 4 + 1] = v * 0.985;
    image.data[i * 4 + 2] = v * 0.955;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  for (let i = 0; i < 60; i += 1) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 40 + rand() * 90;
    const alpha = 0.012 + rand() * 0.018;
    const rgb = rand() < 0.5 ? '120,95,60' : '255,255,255';
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, `rgba(${rgb},${alpha})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
  return asTexture(canvas, renderer);
}

/** 书页条纹。软件渲染直接写像素，避开第一次 Canvas2D 描边的长时间初始化。 */
export function pagesTexture(renderer: THREE.WebGLRenderer, fast = false): THREE.Texture {
  if (fast) {
    const w = 32;
    const h = 64;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      const line = y % 2 === 0;
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        data[i] = line ? 214 : 239;
        data[i + 1] = line ? 196 : 230;
        data[i + 2] = line ? 168 : 210;
        data[i + 3] = 255;
      }
    }
    const texture = new THREE.DataTexture(data, w, h);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.needsUpdate = true;
    return texture;
  }
  const [canvas, ctx] = canvas2d(256, 256);
  const rand = rng(5);
  ctx.fillStyle = '#efe6d2';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    ctx.fillStyle = `rgba(120,96,64,${0.05 + rand() * 0.1})`;
    ctx.fillRect(0, y, 256, 1);
  }
  return asTexture(canvas, renderer);
}

/** 烫金书脊。软件渲染用像素条，不在画布上逐点填。 */
export function spineTexture(renderer: THREE.WebGLRenderer, base: string, fast = false): THREE.Texture {
  if (fast) {
    const n = Number.parseInt(base.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    const w = 32;
    const h = 8;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const gold = x < 3 || x > 28;
        const i = (y * w + x) * 4;
        data[i] = gold ? 212 : r;
        data[i + 1] = gold ? 168 : g;
        data[i + 2] = gold ? 64 : b;
        data[i + 3] = 255;
      }
    }
    const texture = new THREE.DataTexture(data, w, h);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    return texture;
  }
  const [canvas, ctx] = canvas2d(512, 64);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = 'rgba(232,196,120,.85)';
  for (const x of [30, 40, 472, 482]) ctx.fillRect(x, 0, 4, 64);
  const rand = rng(9);
  for (let i = 0; i < 1400; i += 1) {
    ctx.fillStyle = `rgba(0,0,0,${rand() * 0.08})`;
    ctx.fillRect(rand() * 512, rand() * 64, 2, 1);
  }
  return asTexture(canvas, renderer);
}

/** 黄铜子午环刻度（1024×2048，0° 为红色数字）。软件渲染用像素刻度，不描边。 */
export function ringTexture(renderer: THREE.WebGLRenderer, fast = false): THREE.Texture {
  if (fast) {
    const w = 32;
    const h = 128;
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      data[i * 4] = 201;
      data[i * 4 + 1] = 156;
      data[i * 4 + 2] = 76;
      data[i * 4 + 3] = 255;
    }
    for (let deg = -80; deg <= 80; deg += 10) {
      const y = Math.round(h / 2 - (deg / 90) * (h * 0.42));
      if (y < 0 || y >= h) continue;
      for (let x = 2; x < 10; x += 1) {
        const i = (y * w + x) * 4;
        data[i] = 48;
        data[i + 1] = 28;
        data[i + 2] = 4;
      }
    }
    const mid = Math.floor(h / 2) * w;
    for (let x = 12; x < 20; x += 1) {
      const i = (mid + x) * 4;
      data[i] = 122;
      data[i + 1] = 31;
      data[i + 2] = 20;
    }
    const texture = new THREE.DataTexture(data, w, h);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
    texture.repeat.set(1 / 1.2, 1 / 2.4);
    texture.offset.set(0, 0.5);
    texture.needsUpdate = true;
    return texture;
  }
  const S = 853.3333333333334;
  const [canvas, ctx] = canvas2d(1024, 2048);
  const rand = rng(7);
  const px = (radius: number, angle: number): number => Math.cos(angle) * radius * S;
  const py = (radius: number, angle: number): number => 2048 / 2 - Math.sin(angle) * radius * S;
  const inner = RING - RW / 2;
  ctx.fillStyle = '#c99c4c';
  ctx.fillRect(0, 0, 1024, 2048);
  for (let i = 0; i < 220; i += 1) {
    const radius = inner + RW * rand();
    const a0 = -Math.PI / 2 + rand() * 0.5;
    const a1 = Math.PI / 2 - rand() * 0.5;
    ctx.beginPath();
    ctx.arc(0, 2048 / 2, radius * S, -a1, -a0);
    ctx.lineWidth = 0.6 + rand() * 1.4;
    ctx.strokeStyle = rand() < 0.55 ? `rgba(255,236,190,${0.08 + rand() * 0.12})` : `rgba(80,50,10,${0.06 + rand() * 0.1})`;
    ctx.stroke();
  }
  for (let deg = -89; deg <= 89; deg += 1) {
    const major = deg % 10 === 0;
    const mid = deg % 5 === 0;
    const angle = deg * DEG;
    const from = inner + 0.003;
    const to = from + RW * (major ? 0.4 : mid ? 0.28 : 0.15);
    ctx.beginPath();
    ctx.moveTo(px(from, angle), py(from, angle));
    ctx.lineTo(px(to, angle), py(to, angle));
    ctx.lineWidth = major ? 3 : mid ? 2.2 : 1.3;
    ctx.strokeStyle = mid ? 'rgba(48,28,4,.92)' : 'rgba(48,28,4,.62)';
    ctx.stroke();
  }
  ctx.font = `600 ${Math.round(RW * 0.46 * S)}px "Noto Serif SC","Songti SC",serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let deg = -80; deg <= 80; deg += 10) {
    const angle = deg * DEG;
    const radius = inner + RW * 0.69;
    ctx.save();
    ctx.translate(px(radius, angle), py(radius, angle));
    ctx.rotate(-angle + Math.PI / 2);
    ctx.fillStyle = 'rgba(255,240,196,.6)';
    ctx.fillText(String(Math.abs(deg)), 1.2, 1.6);
    ctx.fillStyle = deg === 0 ? '#7a1f14' : 'rgba(46,28,4,.94)';
    ctx.fillText(String(Math.abs(deg)), 0, 0);
    ctx.restore();
  }
  const texture = asTexture(canvas, renderer);
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.repeat.set(1 / 1.2, 1 / 2.4);
  texture.offset.set(0, 0.5);
  return texture;
}

/** 圆角矩形接触阴影。软件渲染直接写像素，不创建画布。 */
export function rectShadowTexture(renderer: THREE.WebGLRenderer, n = 0.6, a = 0.5, fast = false): THREE.Texture {
  if (fast) {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = Math.abs(((x + 0.5) / size) * 2 - 1);
        const dy = Math.abs(((y + 0.5) / size) * 2 - 1);
        const ex = Math.max(0, dx - n) / (1 - n);
        const ey = Math.max(0, dy - n) / (1 - n);
        const u = Math.min(1, Math.hypot(ex, ey));
        const alpha = Math.pow(1 - u * u * (3 - 2 * u), 1.5) * a;
        const i = (y * size + x) * 4;
        data[i] = 22;
        data[i + 1] = 12;
        data[i + 2] = 4;
        data[i + 3] = Math.round(255 * alpha);
      }
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.needsUpdate = true;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    return texture;
  }
  const [canvas, ctx] = canvas2d(128, 128);
  const image = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y += 1) {
    for (let x = 0; x < 128; x += 1) {
      const dx = Math.abs(((x + 0.5) / 128) * 2 - 1);
      const dy = Math.abs(((y + 0.5) / 128) * 2 - 1);
      const ex = Math.max(0, dx - n) / (1 - n);
      const ey = Math.max(0, dy - n) / (1 - n);
      const u = Math.min(1, Math.hypot(ex, ey));
      const alpha = Math.pow(1 - u * u * (3 - 2 * u), 1.5) * a;
      const i = (y * 128 + x) * 4;
      image.data[i] = 22;
      image.data[i + 1] = 12;
      image.data[i + 2] = 4;
      image.data[i + 3] = Math.round(255 * alpha);
    }
  }
  ctx.putImageData(image, 0, 0);
  return asTexture(canvas, renderer, false);
}

/** 线性渐隐贴图 */
export function fadeTexture(renderer: THREE.WebGLRenderer, from: number, to: number, fast = false): THREE.Texture {
  if (fast) {
    const h = 32;
    const data = new Uint8Array(h * 4);
    for (let y = 0; y < h; y += 1) {
      const t = y / (h - 1);
      const alpha = from * (1 - t) + to * t;
      data[y * 4] = 24;
      data[y * 4 + 1] = 13;
      data[y * 4 + 2] = 4;
      data[y * 4 + 3] = Math.round(255 * alpha);
    }
    const texture = new THREE.DataTexture(data, 1, h);
    texture.needsUpdate = true;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    return texture;
  }
  const [canvas, ctx] = canvas2d(4, 128);
  const gradient = ctx.createLinearGradient(0, 0, 0, 128);
  gradient.addColorStop(0, `rgba(24,13,4,${from})`);
  gradient.addColorStop(1, `rgba(24,13,4,${to})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 4, 128);
  const texture = asTexture(canvas, renderer, false);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/** 柔边圆形接触阴影 */
export function blobTexture(renderer: THREE.WebGLRenderer, fast = false): THREE.Texture {
  if (fast) {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const t = Math.min(1, Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2);
        const alpha = t < 0.42 ? 0.62 + (0.36 - 0.62) * (t / 0.42) : 0.36 * (1 - (t - 0.42) / 0.58);
        const i = (y * size + x) * 4;
        data[i] = 20;
        data[i + 1] = 10;
        data[i + 2] = 2;
        data[i + 3] = Math.round(255 * Math.max(0, alpha));
      }
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.needsUpdate = true;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    return texture;
  }
  const [canvas, ctx] = canvas2d(256, 256);
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(20,10,2,.62)');
  gradient.addColorStop(0.42, 'rgba(20,10,2,.36)');
  gradient.addColorStop(1, 'rgba(20,10,2,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  return asTexture(canvas, renderer, false);
}

// ───────────────────────── 水彩晕开入场 ─────────────────────────
export const growU = {
  uGrowR: { value: 100 },
  uGrowO: { value: new THREE.Vector3(0, Y0, 0) },
};

export const GROW_HEAD = `
  uniform float uGrowR; uniform vec3 uGrowO; varying vec3 vGrowW;
  float gh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float gn(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(gh(i), gh(i + vec3(1, 0, 0)), f.x), mix(gh(i + vec3(0, 1, 0)), gh(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(gh(i + vec3(0, 0, 1)), gh(i + vec3(1, 0, 1)), f.x), mix(gh(i + vec3(0, 1, 1)), gh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float growDist() {
    float d = distance(vGrowW, uGrowO);
    float n = gn(vGrowW * 2.4) * 0.6 + gn(vGrowW * 6.5) * 0.4;
    return d + (n - 0.5) * (0.3 + 0.12 * min(uGrowR, 4.0));
  }`;

/** 给任意材质注入「水彩晕开」入场：半径之外的片元丢弃，边缘叠一圈暖棕色水渍 */
export function growable<T extends THREE.Material>(material: T): T {
  const previous = material.onBeforeCompile as ((shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => void) | undefined;
  const customKey = material.customProgramCacheKey;
  const hasCustomKey = typeof customKey === 'function' && customKey !== THREE.Material.prototype.customProgramCacheKey;
  const hasCustomCompile = typeof previous === 'function' && previous !== THREE.Material.prototype.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    Object.assign(shader.uniforms, growU);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vGrowW;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
  vGrowW = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${GROW_HEAD}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
        if (uGrowR < 60.0) {
          float gd = growDist();
          float ga = 1.0 - smoothstep(uGrowR - 0.26, uGrowR, gd);
          if (ga < 0.004) discard;
          // 水彩晕开的边：颜色在边缘积得深一点、暖一点，像一圈水渍
          float rim = smoothstep(uGrowR - 0.38, uGrowR - 0.1, gd);
          outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.74, 0.62, 0.48), rim * 0.75);
          diffuseColor.a *= ga;
        }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () =>
    `grow-${hasCustomKey ? (customKey as () => string)() : hasCustomCompile ? `${material.type}-${previous?.toString()}` : material.type}`;
  material.transparent = true;
  return material;
}

// ───────────────────────── 平面/线框辅助材质 ─────────────────────────
export const FLAT_VS =
  'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

export const FLAT_FS = `
  uniform vec3 uColor; uniform float uA1, uA2, uDash, uGap, uLen, uFade, uAlongY; varying vec2 vUv;
  void main() {
    float u = mix(vUv.x, vUv.y, uAlongY);
    float a = mix(uA1, uA2, u) * uFade;
    if (uDash > 0.0 && mod(u * uLen, uDash + uGap) > uDash) discard;
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }`;

export const PLANE_FS = `
  uniform vec3 uColor; uniform float uIn, uOut, uR; varying vec2 vUv;
  void main() {
    float r = length(vUv * 2.0 - 1.0) * uR;
    float a = r < 1.0 ? uIn : uOut * (1.0 - smoothstep(1.0, uR, r)) + uOut * 0.8 * (1.0 - smoothstep(1.0, 1.035, r));
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }`;

export function planeMat(color: THREE.ColorRepresentation, inner: number, outer: number, radius: number, depthTest: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uIn: { value: inner },
      uOut: { value: outer },
      uR: { value: radius },
    },
    vertexShader: FLAT_VS,
    fragmentShader: PLANE_FS,
    transparent: true,
    depthTest,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function flatMat(
  color: THREE.ColorRepresentation,
  { a1 = 1, a2 = 1, dash = 0, gap = 0, len = 1, alongY = false }: { a1?: number; a2?: number; dash?: number; gap?: number; len?: number; alongY?: boolean } = {},
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uA1: { value: a1 },
      uA2: { value: a2 },
      uDash: { value: dash },
      uGap: { value: gap },
      uLen: { value: len },
      uFade: { value: 1 },
      uAlongY: { value: alongY ? 1 : 0 },
    },
    vertexShader: FLAT_VS,
    fragmentShader: FLAT_FS,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
}

/** 单位圆柱（沿 +Y，底面在原点），供 tube() 拉伸成连线 */
export const tubeGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
tubeGeo.translate(0, 0.5, 0);

export function tube(from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.ShaderMaterial, renderOrder: number): THREE.Mesh {
  const delta = new THREE.Vector3().subVectors(to, from);
  const length = delta.length();
  const mesh = new THREE.Mesh(tubeGeo, material);
  mesh.position.copy(from);
  mesh.scale.set(radius, length, radius);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  mesh.renderOrder = renderOrder;
  if (material.uniforms) material.uniforms.uLen.value = length;
  return mesh;
}

// ───────────────────────── 舞台与灯光 ─────────────────────────
export interface Stage {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  envRT: THREE.WebGLRenderTarget;
  camera: THREE.PerspectiveCamera;
}

export function createStage(): Stage {
  const canvas = document.createElement('canvas');
  canvas.className = 'th-gl';
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(1);
  renderer.setSize(64, 64, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.26;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);
  return { canvas, renderer, scene, envRT, camera };
}

export interface StudioLights {
  key: THREE.SpotLight;
  fill: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  room: THREE.PointLight;
  camFill: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
}

/** 影棚 5 灯：天光 + 主光（投影）+ 冷补光 + 暖轮廓光 + 室内顶灯，外加动态相机补光 */
export function addLights(scene: THREE.Scene): StudioLights {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const shadowSize = coarse ? 1024 : 2048;
  const hemi = new THREE.HemisphereLight(0xe8eff6, 0x4a3120, 0.5);
  scene.add(hemi);
  const key = new THREE.SpotLight(0xffe0b2, 3.5, 0, 0.6, 1, 0);
  key.position.set(-5.2, 7.6, 6.4);
  key.target.position.set(0.2, -0.7, -0.9);
  key.castShadow = true;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.radius = 7;
  key.shadow.blurSamples = 16;
  key.shadow.bias = -6e-4;
  key.shadow.normalBias = 0.02;
  key.shadow.camera.near = 5;
  key.shadow.camera.far = 22;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xd4e1f2, 0.34);
  fill.position.set(7, 2.5, 6);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffd2e6, 1.15);
  rim.position.set(4, 5, -5);
  scene.add(rim);
  const room = new THREE.PointLight(0xffea84, 9, 26, 1.6);
  room.position.set(1.5, 4.8, 3.5);
  scene.add(room);
  const camFill = new THREE.DirectionalLight(0xfff7e4, 0);
  scene.add(camFill);
  return { key, fill, rim, room, camFill, hemi };
}

// ───────────────────────── 书房 ─────────────────────────
export interface Room {
  props: THREE.Group;
  books: THREE.Group;
  fades: THREE.Material[];
  contactMats: THREE.Material[];
  contact: (texture: THREE.Texture, w: number, h: number, opacity?: number) => THREE.Mesh;
  fadeMat: <T extends THREE.Material>(material: T) => T;
}

export function buildRoom(renderer: THREE.WebGLRenderer, scene: THREE.Scene, software = false): Room {
  const deskWood = woodTexture(renderer, {
    w: software ? 512 : 2048,
    h: software ? 256 : 1024,
    tones: ['#6a3c1e', '#80502b', '#6e4223', '#5c331a'],
    seed: 3,
    lines: software ? 80 : 340,
  });
  const floorWood = woodTexture(renderer, {
    w: software ? 512 : 2048,
    h: software ? 256 : 1024,
    tones: ['#7b5a3e', '#8d6a4a', '#74543a'],
    seed: 23,
    lines: software ? 70 : 260,
  });
  floorWood.repeat.set(3, 3);
  const plaster = plasterTexture(renderer, software);
  plaster.repeat.set(software ? 1 : 7, software ? 1 : 3);
  const pages = pagesTexture(renderer, software);
  const fades: THREE.Material[] = [];
  const fadeMat = <T extends THREE.Material>(material: T): T => {
    fades.push(material);
    // 软件渲染不上水彩入场。那套 onBeforeCompile 会让每个材质单独编一套大着色器。
    return software ? material : growable(material);
  };
  const props = new THREE.Group();
  scene.add(props);
  const floorY = Y0 - 0.16 - 2.5;
  const wallMat = fadeMat(new THREE.MeshStandardMaterial({ color: '#efe5d3', map: plaster, roughness: 0.96 }));
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), wallMat);
  backWall.position.set(0, floorY + 5.5, ZW);
  backWall.receiveShadow = true;
  props.add(backWall);
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(10, 11), wallMat);
    wall.position.set(side * 11, floorY + 5.5, ZW + 5);
    wall.rotation.y = -side * (Math.PI / 2);
    wall.receiveShadow = true;
    props.add(wall);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 12), fadeMat(new THREE.MeshStandardMaterial({ map: floorWood, roughness: 0.7 })));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, floorY, ZW + 6);
  floor.receiveShadow = true;
  props.add(floor);
  const skirt = new THREE.Mesh(
    new THREE.BoxGeometry(26, 0.32, 0.05),
    fadeMat(new THREE.MeshStandardMaterial({ color: '#dccfb8', roughness: 0.8 })),
  );
  skirt.position.set(0, floorY + 0.16, ZW + 0.025);
  props.add(skirt);

  const deskMat = fadeMat(
    software
      ? new THREE.MeshLambertMaterial({ map: deskWood })
      : new THREE.MeshPhysicalMaterial({ map: deskWood, roughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.22 }),
  );
  const desk = new THREE.Mesh(new RoundedBoxGeometry(12, 0.16, 4.7, 3, 0.035), deskMat);
  desk.position.set(-0.6, Y0 - 0.08, ZW + 2.35 + 0.01);
  desk.receiveShadow = true;
  desk.castShadow = true;
  props.add(desk);

  const legMat = fadeMat(new THREE.MeshStandardMaterial({ color: '#4d2c16', roughness: 0.6 }));
  for (const [x, z] of [
    [-6.3, ZW + 0.35],
    [5.1, ZW + 0.35],
    [-6.3, ZW + 4.4],
    [5.1, ZW + 4.4],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.5, 0.2), legMat);
    leg.position.set(x, floorY + 1.25, z);
    leg.castShadow = true;
    props.add(leg);
  }

  // 接触阴影（柔边圆斑 / 桌面渐隐 / 书堆下的矩形阴影）
  const contactMats: THREE.Material[] = [];
  const contact = (texture: THREE.Texture, w: number, h: number, opacity = 1): THREE.Mesh => {
    const plain = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      opacity,
    });
    const material = software ? plain : growable(plain);
    contactMats.push(material);
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  };
  const blob = blobTexture(renderer, software);
  const blobBig = contact(blob, 1.75, 1.75);
  blobBig.rotation.x = -Math.PI / 2;
  blobBig.position.set(0.07, Y0 + 0.002, 0.03);
  props.add(blobBig);
  const blobSmall = contact(blob, 1.18, 1.18);
  blobSmall.rotation.x = -Math.PI / 2;
  blobSmall.position.set(0, Y0 + 0.003, 0);
  props.add(blobSmall);
  const deskBackFade = contact(fadeTexture(renderer, 0, 0.38, software), 12.2, 0.8);
  deskBackFade.position.set(-0.6, Y0 + 0.4, ZW + 0.004);
  props.add(deskBackFade);
  const deskFrontFade = contact(fadeTexture(renderer, 0.3, 0, software), 12.2, 0.6);
  deskFrontFade.rotation.x = -Math.PI / 2;
  deskFrontFade.position.set(-0.6, Y0 + 0.002, ZW + 0.3);
  props.add(deskFrontFade);

  const pageMat = fadeMat(new THREE.MeshStandardMaterial({ map: pages, roughness: 0.92 }));
  const books = new THREE.Group();
  books.position.set(-3.45, Y0, -0.42);
  props.add(books);
  (
    [
      [1.75, 0.2, 1.28, '#7a2e27', 0.06],
      [1.6, 0.17, 1.18, '#2e475b', -0.1],
      [1.68, 0.23, 1.22, '#5b6638', 0.03],
    ] as const
  ).forEach(([w, h, d, color, rotY], index, all) => {
    const cover = fadeMat(
      software
        ? new THREE.MeshLambertMaterial({ color })
        : new THREE.MeshPhysicalMaterial({ color, roughness: 0.78, sheen: 0.4, sheenColor: new THREE.Color('#ffe9cc') }),
    );
    const spine = fadeMat(
      software
        ? new THREE.MeshLambertMaterial({ map: spineTexture(renderer, color, true) })
        : new THREE.MeshPhysicalMaterial({ map: spineTexture(renderer, color), roughness: 0.75 }),
    );
    const book = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.012), [pageMat, pageMat, cover, cover, spine, pageMat]);
    const stackY = all.slice(0, index).reduce((sum, item) => sum + item[1], 0) + h / 2;
    book.position.set(index * 0.05, stackY, 0);
    book.rotation.y = rotY;
    book.castShadow = true;
    book.receiveShadow = true;
    books.add(book);
    if (!index) {
      const shadow = contact(rectShadowTexture(renderer, 0.62, 0.55, software), w + 0.5, d + 0.5);
      shadow.rotation.set(-Math.PI / 2, 0, rotY);
      shadow.position.set(-3.45, Y0 + 0.002, -0.42);
      props.add(shadow);
    }
  });

  return { props, books, fades, contactMats, contact, fadeMat };
}

// ───────────────────────── 黄铜木座地球仪支架 ─────────────────────────
export interface GlobeRig {
  rig: THREE.Group;
  tiltG: THREE.Group;
  spinG: THREE.Group;
  ring: THREE.Mesh;
  stand: THREE.Mesh;
  joint: THREE.Mesh;
  brassSide: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;
  axleMat: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;
  rigMats: THREE.Material[];
  ringMats: THREE.Material[];
}

export function buildGlobeRig(
  renderer: THREE.WebGLRenderer,
  envRT: THREE.WebGLRenderTarget,
  scene: THREE.Scene,
  software = false,
): GlobeRig {
  const wood = woodTexture(renderer, {
    w: software ? 256 : 512,
    h: software ? 128 : 512,
    tones: ['#4a2812', '#6a3d20', '#55301a'],
    seed: 11,
    lines: software ? 24 : 120,
  });
  wood.rotation = Math.PI / 2;
  wood.repeat.set(1, 3);
  const rig = new THREE.Group();
  scene.add(rig);
  const tiltG = new THREE.Group();
  tiltG.rotation.z = -TILT * DEG;
  rig.add(tiltG);
  const spinG = new THREE.Group();
  tiltG.add(spinG);

  const brassSide = software
    ? new THREE.MeshLambertMaterial({ color: '#d4a854' })
    : new THREE.MeshStandardMaterial({
        color: '#d4a854',
        metalness: 1,
        roughness: 0.3,
        envMap: envRT.texture,
        envMapIntensity: 1.25,
      });
  const ringFace = software
    ? new THREE.MeshLambertMaterial({ map: ringTexture(renderer, true) })
    : new THREE.MeshStandardMaterial({
        map: ringTexture(renderer),
        metalness: 1,
        roughness: 0.32,
        envMap: envRT.texture,
        envMapIntensity: 1.2,
      });
  const shape = new THREE.Shape();
  shape.absarc(0, 0, RING + RW / 2, -Math.PI / 2, Math.PI / 2, false);
  shape.absarc(0, 0, RING - RW / 2, Math.PI / 2, -Math.PI / 2, true);
  const ringGeo = new THREE.ExtrudeGeometry(shape, {
    depth: RT,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: software ? 48 : 200,
  });
  ringGeo.translate(0, 0, -RT / 2);
  const ring = new THREE.Mesh(ringGeo, [ringFace, brassSide]);
  ring.castShadow = true;
  ring.receiveShadow = true;
  tiltG.add(ring);

  const axleMat = software
    ? new THREE.MeshLambertMaterial({ color: '#4a3415' })
    : new THREE.MeshStandardMaterial({ color: '#4a3415', metalness: 0.9, roughness: 0.35 });
  const outer = RING + RW / 2;
  for (const dir of [1, -1]) {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, outer - 0.98 + 0.03, 16), axleMat);
    axle.position.y = (dir * (0.98 + outer + 0.03)) / 2;
    axle.castShadow = true;
    tiltG.add(axle);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.03, 24, 16), brassSide);
    cap.position.y = dir * (outer + 0.03);
    cap.castShadow = true;
    tiltG.add(cap);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), brassSide);
    knob.position.y = dir * 0.998;
    knob.rotation.x = dir > 0 ? 0 : Math.PI;
    tiltG.add(knob);
  }

  const standMat = software
    ? new THREE.MeshLambertMaterial({ map: wood })
    : new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.4, clearcoat: 0.75, clearcoatRoughness: 0.22 });
  const top = -1.1340000000000001 - 0.07 - Y0;
  const foot = 0.108;
  const span = top - foot;
  const profile = (
    [
      [1, 0.078],
      [0.94, 0.07],
      [0.9, 0.044],
      [0.86, 0.044],
      [0.76, 0.07],
      [0.64, 0.078],
      [0.5, 0.052],
      [0.34, 0.03],
      [0.16, 0.034],
      [0.13, 0.058],
      [0.08, 0.058],
      [0.05, 0.032],
      [0, 0.032],
    ] as const
  ).map(([k, r]) => new THREE.Vector2(r, top - k * span));
  const spline = new THREE.SplineCurve(profile).getPoints(140);
  const standProfile = (
    [
      [0, 0],
      [0.485, 0],
      [0.5, 0.01],
      [0.502, 0.034],
      [0.492, 0.05],
      [0.47, 0.06],
      [0.4, 0.064],
      [0.338, 0.066],
      [0.338, 0.092],
      [0.328, 0.103],
      [0.29, 0.108],
      [0.1, 0.108],
    ] as const
  )
    .map(([r, y]) => new THREE.Vector2(r, y))
    .concat(spline, [new THREE.Vector2(0, top)]);
  const stand = new THREE.Mesh(new THREE.LatheGeometry(standProfile, software ? 28 : 128), standMat);
  stand.position.y = Y0;
  stand.castShadow = true;
  stand.receiveShadow = true;
  rig.add(stand);

  const jointProfile = (
    [
      [0.046, 0],
      [0.034, 0.01],
      [0.027, 0.03],
      [0.04, 0.045],
      [0.04, 0.06],
      [0.026, 0.07],
      [0.022, 0.08],
    ] as const
  ).map(([r, y]) => new THREE.Vector2(r, top + y));
  const joint = new THREE.Mesh(new THREE.LatheGeometry(jointProfile, software ? 16 : 48), brassSide);
  joint.position.y = Y0;
  joint.castShadow = true;
  rig.add(joint);

  return {
    rig,
    tiltG,
    spinG,
    ring,
    stand,
    joint,
    brassSide,
    axleMat,
    rigMats: [standMat],
    ringMats: [brassSide, ringFace, axleMat],
  };
}

// ───────────────────────── 自转流动箭头 ─────────────────────────
export interface SpinArrow {
  spinArrow: THREE.Group;
  flowMat: THREE.ShaderMaterial;
  spinTip: THREE.Vector3;
}

export function buildSpinArrow(parent: THREE.Object3D): SpinArrow {
  const flowMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(RED) },
      uShift: { value: 0 },
      uFlow: { value: 0 },
    },
    vertexShader: FLAT_VS,
    fragmentShader: `uniform vec3 uColor; uniform float uShift, uFlow; varying vec2 vUv;
      void main() { if (uFlow > 0.5 && fract(vUv.x * 9.0 - uShift) > 0.62) discard; gl_FragColor = vec4(uColor, 1.0);
      #include <colorspace_fragment>
      }`,
  });
  const spinArrow = new THREE.Group();
  parent.add(spinArrow);
  spinArrow.visible = false;
  spinArrow.position.y = -0.36;
  const arc = new THREE.Group();
  arc.rotation.y = -114 * DEG;
  const ring = (width: number): THREE.RingGeometry => new THREE.RingGeometry(1.1, width, 8, 120, 100 * DEG);
  const glow = new THREE.Mesh(
    ring(0.013),
    new THREE.MeshBasicMaterial({ color: '#fdfaf2', transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }),
  );
  const dashes = new THREE.Mesh(ring(0.0065), flowMat);
  glow.rotation.x = dashes.rotation.x = -Math.PI / 2;
  glow.renderOrder = 10;
  dashes.renderOrder = 11;
  arc.add(glow, dashes);
  const tipAngle = -14 * DEG;
  const dir = new THREE.Vector3(-Math.sin(tipAngle), 0, -Math.cos(tipAngle));
  const tip = new THREE.Mesh(
    new THREE.ConeGeometry(0.024, 0.066, 18),
    new THREE.MeshBasicMaterial({ color: RED, toneMapped: false }),
  );
  tip.position.set(Math.cos(tipAngle) * 1.1, 0, -Math.sin(tipAngle) * 1.1).addScaledVector(dir, 0.028);
  tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  tip.renderOrder = 11;
  spinArrow.add(arc, tip);
  return { spinArrow, flowMat, spinTip: new THREE.Vector3(0, 0, 1.1) };
}

// ───────────────────────── 预热 ─────────────────────────
/** 逐纹理上传 + 异步编译着色器 + 首帧空渲染，避免打开瞬间卡顿掉帧 */
export async function warmUp(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  extraUniforms: ReadonlyArray<Record<string, { value?: unknown }>> = [],
): Promise<void> {
  const textures = new Set<THREE.Texture>();
  const collect = (value: unknown): void => {
    if (value && (value as THREE.Texture).isTexture && !(value as THREE.Texture).isRenderTargetTexture) {
      textures.add(value as THREE.Texture);
    }
  };
  scene.traverse((object) => {
    const node = object as THREE.Mesh;
    for (const material of [node.material, node.customDepthMaterial].flat() as THREE.Material[]) {
      if (!material) continue;
      for (const value of Object.values(material)) collect(value);
      const uniforms = (material as unknown as { uniforms?: Record<string, { value?: unknown }> }).uniforms;
      if (uniforms) for (const uniform of Object.values(uniforms)) collect(uniform?.value);
    }
  });
  for (const group of extraUniforms) for (const uniform of Object.values(group)) collect(uniform?.value);
  for (const texture of textures) {
    await yieldFrame();
    renderer.initTexture(texture);
  }
  await yieldFrame();
  if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
  else renderer.compile(scene, camera);
  await yieldFrame();
  renderer.render(scene, camera);
}

export { INK, RED, DEG };
