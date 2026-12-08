import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ISLAND_BANDS,
  ISLAND_CLIFF,
  ISLAND_GRID,
  ISLAND_LANDMARKS,
  ISLAND_PARTS,
  ISLAND_PEAK,
  ISLAND_PEAK2,
  ISLAND_RIDGE,
  ISLAND_SADDLE,
  ISLAND_SCALE_METERS,
  ISLAND_VALLEY,
  bandForHeight,
  islandContours,
  islandHeight,
} from '@/data/island';

export type UV = readonly [number, number];

export interface ContourSceneState {
  readonly step: number;
  readonly water: number;
  readonly interval: number;
  readonly tint: boolean;
  readonly allLines: boolean;
  readonly part: string | null;
  readonly kinds: boolean;
  readonly routes: boolean;
  readonly flagA: UV;
  readonly flagB: UV;
  readonly probe: UV | null;
  readonly focusMark?: string | null;
  readonly hover?: UV | null;
  readonly labels?: boolean;
}

export interface ContourMapRect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly size: number;
}

interface RGB {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

const hexToRgb = (color: string): RGB => {
  if (color.startsWith('rgb')) {
    const [r, g, b] = color
      .slice(color.indexOf('(') + 1, -1)
      .split(',')
      .map((part) => Number.parseFloat(part.trim()));
    return { r, g, b };
  }
  return {
    r: parseInt(color.slice(1, 3), 16),
    g: parseInt(color.slice(3, 5), 16),
    b: parseInt(color.slice(5, 7), 16),
  };
};

const mixRgb = (a: RGB, b: RGB, t: number): RGB => ({
  r: Math.round(a.r + (b.r - a.r) * t),
  g: Math.round(a.g + (b.g - a.g) * t),
  b: Math.round(a.b + (b.b - a.b) * t),
});

const rgbCss = (color: RGB): string => `rgb(${color.r},${color.g},${color.b})`;

const mixHex = (a: string, b: string, t: number): string => rgbCss(mixRgb(hexToRgb(a), hexToRgb(b), t));

const scaleRgb = (color: RGB, factor: number): RGB => ({
  r: clamp(Math.round(color.r * factor), 0, 255),
  g: clamp(Math.round(color.g * factor), 0, 255),
  b: clamp(Math.round(color.b * factor), 0, 255),
});

const INK = '#2f261e';
const SOFT = '#6f6150';
const PAPER = '#fbf7ec';
const SURFACE = '#fffdf6';
const RED = '#b23a38';
const BLUE = '#2b67a3';
const AMBER = '#c06f17';
const GREEN = '#3d7a4f';
const PURPLE = '#7b4fa0';
const CLIFF = '#3d4a52';

const HAND_FONT = '"LXGW WenKai Screen", "Kaiti SC", "STKaiti", "KaiTi", cursive';
const SONG_FONT = '"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif';

const LAND_RAMP: ReadonlyArray<readonly [number, string]> = [
  [0, '#9fcb8a'],
  [200, '#cfdc95'],
  [500, '#ecd38f'],
  [1000, '#d39f69'],
  [1200, '#c58b5f'],
];

function rampColor(height: number): string {
  if (height <= LAND_RAMP[0][0]) return LAND_RAMP[0][1];
  for (let index = 1; index < LAND_RAMP.length; index += 1) {
    const [stop, color] = LAND_RAMP[index];
    if (height <= stop) {
      const [prevStop, prevColor] = LAND_RAMP[index - 1];
      return mixHex(prevColor, color, (height - prevStop) / (stop - prevStop));
    }
  }
  return LAND_RAMP[LAND_RAMP.length - 1][1];
}

function seaColor(height: number): string {
  const t = clamp(-height / 620, 0, 1);
  return mixHex('#cfe6ec', '#9cc3d6', t);
}

function bandColor(height: number): string {
  return bandForHeight(height).color;
}

function heightAt(point: UV): number {
  return islandHeight(point[0], point[1]);
}

const TERRAIN_SIZE = 320;
const terrainCache = new Map<string, HTMLCanvasElement>();

function terrainTexture(tint: boolean): HTMLCanvasElement {
  const key = tint ? 'tint' : 'relief';
  const cached = terrainCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = TERRAIN_SIZE;
  canvas.height = TERRAIN_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const image = ctx.createImageData(TERRAIN_SIZE, TERRAIN_SIZE);
  const data = image.data;
  const epsilon = 0.0025;
  for (let y = 0; y < TERRAIN_SIZE; y += 1) {
    const v = y / (TERRAIN_SIZE - 1);
    for (let x = 0; x < TERRAIN_SIZE; x += 1) {
      const u = x / (TERRAIN_SIZE - 1);
      const z = islandHeight(u, v);
      const dzdu = (islandHeight(u + epsilon, v) - islandHeight(u - epsilon, v)) / (2 * epsilon);
      const dzdv = (islandHeight(u, v + epsilon) - islandHeight(u, v - epsilon)) / (2 * epsilon);
      const light = clamp(1.02 - dzdu * 0.00035 - dzdv * 0.00025, 0.72, 1.16);
      let color: RGB;
      if (z < 0) {
        color = hexToRgb(tint ? bandColor(z) : seaColor(z));
      } else {
        color = hexToRgb(tint ? bandColor(z) : rampColor(z));
        color = scaleRgb(color, light);
      }
      const grain = 0.975 + ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) * 0.012;
      color = scaleRgb(color, grain);
      const index = (x + y * TERRAIN_SIZE) * 4;
      data[index] = color.r;
      data[index + 1] = color.g;
      data[index + 2] = color.b;
      data[index + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  terrainCache.set(key, canvas);
  return canvas;
}

const contourPathCache = new Map<number, Path2D>();

function contourPath(level: number): Path2D {
  const cached = contourPathCache.get(level);
  if (cached) return cached;
  const path = new Path2D();
  const polygons = islandContours(level);
  for (const polygon of polygons) {
    for (const ring of polygon) {
      if (ring.length < 2) continue;
      const [first, ...rest] = ring;
      path.moveTo(first[0], first[1]);
      for (const point of rest) path.lineTo(point[0], point[1]);
      path.closePath();
    }
  }
  contourPathCache.set(level, path);
  return path;
}

function mapRect(width: number, height: number): ContourMapRect {
  const pad = Math.max(14, Math.min(width, height) * 0.045);
  const size = Math.min(width - pad * 2, height - pad * 2);
  return {
    x0: (width - size) / 2,
    y0: (height - size) / 2,
    x1: (width + size) / 2,
    y1: (height + size) / 2,
    size,
  };
}

interface PartMark {
  readonly mark: string;
  readonly at: UV;
  readonly answer: string;
}

export const PART_MARKS: readonly PartMark[] = [
  { mark: '甲', at: [ISLAND_PEAK2.u, ISLAND_PEAK2.v - 0.004], answer: 'peak' },
  { mark: '乙', at: [0.27, 0.565], answer: 'ridge' },
  { mark: '丙', at: [0.528, 0.6], answer: 'valley' },
  { mark: '丁', at: [ISLAND_SADDLE.u, ISLAND_SADDLE.v], answer: 'saddle' },
  { mark: '戊', at: [0.79, 0.37], answer: 'cliff' },
];

interface RouteSpec {
  readonly key: 'a' | 'b';
  readonly name: string;
  readonly tone: string;
  readonly bearing: number;
  readonly slopeLabel: string;
  readonly from: UV;
  readonly to: UV;
  readonly run: number;
  readonly slope: number;
}

function pointAtHeight(origin: UV, bearingDeg: number, target: number): UV {
  const angle = (bearingDeg * Math.PI) / 180;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let low = 0;
  let high = 0.62;
  for (let index = 0; index < 48; index += 1) {
    const mid = (low + high) / 2;
    const u = origin[0] + dx * mid;
    const v = origin[1] + dy * mid;
    if (islandHeight(u, v) >= target) low = mid;
    else high = mid;
  }
  return [origin[0] + dx * low, origin[1] + dy * low];
}

function makeRoute(key: 'a' | 'b', name: string, tone: string, bearing: number, slopeLabel: string): RouteSpec {
  const from = pointAtHeight([ISLAND_PEAK.u, ISLAND_PEAK.v], bearing, 100);
  const to = pointAtHeight([ISLAND_PEAK.u, ISLAND_PEAK.v], bearing, 500);
  const run = Math.hypot(to[0] - from[0], to[1] - from[1]) * ISLAND_SCALE_METERS;
  const slope = Math.round((400 / Math.max(run, 1)) * 100);
  return { key, name, tone, bearing, slopeLabel, from, to, run, slope };
}

export const CONTOUR_ROUTES: readonly RouteSpec[] = [
  makeRoute('a', '甲', '#b23a38', 112.5, '缓'),
  makeRoute('b', '乙', '#2b67a3', 270, '陡'),
];

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: {
    size?: number;
    color?: string;
    align?: CanvasTextAlign;
    font?: string;
    halo?: boolean;
    weight?: string;
  } = {},
): void {
  const size = options.size ?? 11;
  ctx.save();
  ctx.font = `${options.weight ?? '600'} ${size}px ${options.font ?? HAND_FONT}`;
  ctx.textAlign = options.align ?? 'left';
  ctx.textBaseline = 'middle';
  if (options.halo !== false) {
    ctx.strokeStyle = 'rgba(251,247,236,.92)';
    ctx.lineWidth = 3.4;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = options.color ?? INK;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawCapsule(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: { color?: string; fill?: string; align?: 'left' | 'center' | 'right' } = {},
): void {
  const size = 10;
  ctx.save();
  ctx.font = `600 ${size}px ${HAND_FONT}`;
  const width = ctx.measureText(text).width + 14;
  const height = 19;
  const align = options.align ?? 'left';
  const left = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
  const top = y - height / 2;
  const radius = 9.5;
  ctx.beginPath();
  ctx.moveTo(left + radius, top);
  ctx.lineTo(left + width - radius, top);
  ctx.arcTo(left + width, top, left + width, top + radius, radius);
  ctx.lineTo(left + width, top + height - radius);
  ctx.arcTo(left + width, top + height, left + width - radius, top + height, radius);
  ctx.lineTo(left + radius, top + height);
  ctx.arcTo(left, top + height, left, top + height - radius, radius);
  ctx.lineTo(left, top + radius);
  ctx.arcTo(left, top, left + radius, top, radius);
  ctx.closePath();
  ctx.fillStyle = options.fill ?? 'rgba(255,253,246,.94)';
  ctx.fill();
  ctx.strokeStyle = options.color ?? 'rgba(47,38,30,.35)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = options.color ?? INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + width / 2, y + 0.5);
  ctx.restore();
}

function drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, key: 'A' | 'B', color: string, value: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(47,38,30,.28)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 8, 3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(47,38,30,.16)';
  ctx.fill();

  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 26);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + 0.8, y - 26);
  ctx.lineTo(x + 18, y - 20.5);
  ctx.lineTo(x + 0.8, y - 14);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(47,38,30,.55)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = '#fff9ec';
  ctx.font = `700 9px ${SONG_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(key, x + 7.2, y - 20.2);
  ctx.restore();
  drawCapsule(ctx, `${key} ${value} 米`, x + 9, y + 15, { color, align: 'center' });
}

function drawHouse(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1): void {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.7;
  ctx.fillStyle = SURFACE;
  ctx.beginPath();
  ctx.rect(x - 5 * scale, y - 4 * scale, 10 * scale, 7 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#c8695a';
  ctx.beginPath();
  ctx.moveTo(x - 6.5 * scale, y - 4 * scale);
  ctx.lineTo(x, y - 9 * scale);
  ctx.lineTo(x + 6.5 * scale, y - 4 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawLighthouse(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.8;
  ctx.fillStyle = '#f4efe6';
  ctx.beginPath();
  ctx.moveTo(x - 4, y);
  ctx.lineTo(x - 2.4, y - 15);
  ctx.lineTo(x + 2.4, y - 15);
  ctx.lineTo(x + 4, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.rect(x - 3, y - 18, 6, 3.5);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y - 19, 1.6, Math.PI, 0);
  ctx.fillStyle = '#e5b45a';
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(229,180,90,.65)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - 3, y - 17);
  ctx.lineTo(x - 12, y - 22);
  ctx.moveTo(x + 3, y - 17);
  ctx.lineTo(x + 12, y - 22);
  ctx.stroke();
  ctx.restore();
}

function drawPartHighlight(ctx: CanvasRenderingContext2D, size: number, part: string | null, toPx: (uv: UV) => UV): void {
  if (!part) return;
  const info = ISLAND_PARTS.find((item) => item.key === part);
  if (!info) return;
  ctx.save();
  ctx.strokeStyle = info.color;
  ctx.fillStyle = info.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const [px, py] = toPx([ISLAND_PEAK.u, ISLAND_PEAK.v]);
  if (part === 'peak') {
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.arc(px, py, size * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, size * 0.075, 0, Math.PI * 2);
    ctx.stroke();
    drawCapsule(ctx, '山峰 · 中间高四周低', px, py - size * 0.105, { color: info.color, align: 'center' });
  } else if (part === 'ridge') {
    ctx.globalAlpha = 0.2;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ISLAND_RIDGE.forEach((point, index) => {
      const [x, y] = toPx([point.u, point.v]);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    ctx.stroke();
    const [lx, ly] = toPx([ISLAND_RIDGE[2].u, ISLAND_RIDGE[2].v]);
    drawCapsule(ctx, '山脊 · 向低处凸出', lx, ly - 16, { color: info.color, align: 'center' });
  } else if (part === 'valley') {
    ctx.strokeStyle = info.color;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ISLAND_VALLEY.forEach((point, index) => {
      const [x, y] = toPx([point.u, point.v]);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3.2;
    ctx.stroke();
    const [lx, ly] = toPx([ISLAND_VALLEY[3].u, ISLAND_VALLEY[3].v]);
    drawCapsule(ctx, '山谷 · 向高处凸出', lx, ly + 18, { color: info.color, align: 'center' });
  } else if (part === 'saddle') {
    const [sx, sy] = toPx([ISLAND_SADDLE.u, ISLAND_SADDLE.v]);
    ctx.globalAlpha = 0.14;
    ctx.beginPath();
    ctx.arc(sx, sy, size * 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, size * 0.06, 0, Math.PI * 2);
    ctx.stroke();
    drawCapsule(ctx, '鞍部 · 两峰之间', sx, sy - size * 0.09, { color: info.color, align: 'center' });
  } else if (part === 'cliff') {
    ctx.lineWidth = 3;
    ctx.beginPath();
    ISLAND_CLIFF.forEach((point, index) => {
      const [x, y] = toPx([point.u, point.v]);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    for (let index = 0; index < ISLAND_CLIFF.length - 1; index += 1) {
      const [x0, y0] = toPx([ISLAND_CLIFF[index].u, ISLAND_CLIFF[index].v]);
      const [x1, y1] = toPx([ISLAND_CLIFF[index + 1].u, ISLAND_CLIFF[index + 1].v]);
      const steps = 4;
      for (let tick = 1; tick < steps; tick += 1) {
        const t = tick / steps;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t;
        ctx.beginPath();
        ctx.moveTo(x - 4, y + 4);
        ctx.lineTo(x + 4, y - 4);
        ctx.stroke();
      }
    }
    const [lx, ly] = toPx([ISLAND_CLIFF[2].u, ISLAND_CLIFF[2].v]);
    drawCapsule(ctx, '陡崖 · 等高线重叠', lx + 4, ly - 18, { color: info.color, align: 'left' });
  }
  ctx.restore();
}

function drawRoutes(
  ctx: CanvasRenderingContext2D,
  toPx: (uv: UV) => UV,
  size: number,
): void {
  for (const route of CONTOUR_ROUTES) {
    const [x0, y0] = toPx(route.from);
    const [x1, y1] = toPx(route.to);
    const mx = (x0 + x1) / 2 + (route.key === 'a' ? -8 : 8);
    const my = (y0 + y1) / 2 + (route.key === 'a' ? 10 : -10);
    ctx.save();
    ctx.strokeStyle = route.tone;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.setLineDash(route.key === 'a' ? [] : [6, 4]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(mx, my, x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = route.tone;
    ctx.beginPath();
    ctx.arc(x0, y0, 3.4, 0, Math.PI * 2);
    ctx.arc(x1, y1, 3.4, 0, Math.PI * 2);
    ctx.fill();
    drawCapsule(ctx, `${route.name} ${route.slopeLabel}`, mx, my, {
      color: route.tone,
      align: 'center',
      fill: 'rgba(255,253,246,.92)',
    });
    ctx.restore();
  }
  void size;
}

function drawLandmarks(ctx: CanvasRenderingContext2D, toPx: (uv: UV) => UV): void {
  const peak = toPx([ISLAND_PEAK.u, ISLAND_PEAK.v]);
  const peak2 = toPx([ISLAND_PEAK2.u, ISLAND_PEAK2.v]);
  const saddle = toPx([ISLAND_SADDLE.u, ISLAND_SADDLE.v]);
  const lighthouse = toPx([0.765, 0.36]);
  const village = toPx([0.45, 0.8]);

  ctx.save();
  ctx.fillStyle = RED;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(peak[0], peak[1] - 5);
  ctx.lineTo(peak[0] - 4.5, peak[1] + 1.5);
  ctx.lineTo(peak[0] + 4.5, peak[1] + 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  drawText(ctx, `主峰 ${ISLAND_PEAK.z} 米`, peak[0] + 7, peak[1] - 4, { color: RED, size: 11 });

  ctx.save();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(peak2[0], peak2[1], 4.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  drawText(ctx, `东峰 ${ISLAND_PEAK2.z} 米`, peak2[0] + 7, peak2[1] - 2, { color: AMBER, size: 10 });

  drawText(ctx, '鞍部', saddle[0] - 4, saddle[1] + 13, { color: PURPLE, size: 9, align: 'right' });

  drawLighthouse(ctx, lighthouse[0], lighthouse[1]);
  drawText(ctx, '灯塔', lighthouse[0] + 8, lighthouse[1] - 12, { color: '#8a5a2b', size: 9 });

  drawHouse(ctx, village[0] - 7, village[1], 0.9);
  drawHouse(ctx, village[0] + 4, village[1] + 2, 0.8);
  drawHouse(ctx, village[0] - 1, village[1] - 6, 0.75);
  drawText(ctx, '渔村', village[0] + 8, village[1] - 4, { color: '#8a5a2b', size: 9 });

  void ISLAND_LANDMARKS;
}

function drawCompass(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(255,253,246,.82)';
  ctx.strokeStyle = 'rgba(47,38,30,.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -radius + 4);
  ctx.lineTo(0, radius - 4);
  ctx.moveTo(-radius + 4, 0);
  ctx.lineTo(radius - 4, 0);
  ctx.strokeStyle = 'rgba(47,38,30,.18)';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -radius + 5);
  ctx.lineTo(-4, 4);
  ctx.lineTo(4, 4);
  ctx.closePath();
  ctx.fillStyle = RED;
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = `700 9px ${SONG_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -radius - 8);
  ctx.restore();
}

function drawScale(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const km = size * (1000 / ISLAND_SCALE_METERS);
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + km, y);
  ctx.moveTo(x, y - 3);
  ctx.lineTo(x, y + 3);
  ctx.moveTo(x + km, y - 3);
  ctx.lineTo(x + km, y + 3);
  ctx.moveTo(x + km / 2, y - 2);
  ctx.lineTo(x + km / 2, y + 2);
  ctx.stroke();
  drawText(ctx, '0', x, y + 11, { size: 8, color: SOFT, align: 'center', halo: false });
  drawText(ctx, '1 km', x + km, y + 11, { size: 8, color: SOFT, align: 'center', halo: false });
  ctx.restore();
}

function drawWaterOverlay(
  ctx: CanvasRenderingContext2D,
  rect: ContourMapRect,
  water: number,
): void {
  if (water <= -700 || water >= 1300) return;
  const polygons = islandContours(water);
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x0, rect.y0, rect.size, rect.size);
  const toPx = (uv: UV): UV => [rect.x0 + uv[0] * rect.size, rect.y0 + uv[1] * rect.size];
  for (const polygon of polygons) {
    for (const ring of polygon) {
      if (ring.length < 2) continue;
      const [first, ...rest] = ring;
      const [fx, fy] = toPx(first);
      ctx.moveTo(fx, fy);
      for (const point of rest) {
        const [px, py] = toPx(point);
        ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
  }
  ctx.fillStyle = 'rgba(65,130,168,.08)';
  ctx.fill('evenodd');

  ctx.beginPath();
  for (const polygon of polygons) {
    for (const ring of polygon) {
      if (ring.length < 2) continue;
      const [first, ...rest] = ring;
      const [fx, fy] = toPx(first);
      ctx.moveTo(fx, fy);
      for (const point of rest) {
        const [px, py] = toPx(point);
        ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
  }
  ctx.strokeStyle = 'rgba(43,103,163,.9)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}

export function drawContourScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: ContourSceneState,
): ContourMapRect {
  const rect = mapRect(width, height);
  const { x0, y0, size } = rect;
  const toPx = (uv: UV): UV => [x0 + uv[0] * size, y0 + uv[1] * size];

  ctx.save();
  ctx.clearRect(0, 0, width, height);
  const paper = ctx.createLinearGradient(0, 0, width, height);
  paper.addColorStop(0, '#fbf7ec');
  paper.addColorStop(0.55, '#f7f0e0');
  paper.addColorStop(1, '#efe4cf');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, size, size);
  ctx.clip();

  const texture = terrainTexture(state.tint);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(texture, x0, y0, size, size);

  drawWaterOverlay(ctx, rect, state.water);

  const showContours = true;
  if (showContours) {
    const baseInterval = state.step === 1 ? state.interval : state.step === 3 ? 200 : 100;
    const levels: number[] = [];
    for (let level = 0; level <= 1100; level += baseInterval) levels.push(level);
    for (const level of levels) {
      const path = contourPath(level);
      const below = level <= state.water + 0.1;
      const major = level % 500 === 0;
      const active = state.step === 1 && Math.abs(level - state.water) <= state.interval / 2;
      if (state.step === 1 && !state.allLines && !below && !active) continue;
      ctx.save();
      ctx.translate(x0, y0);
      ctx.scale(size, size);
      ctx.strokeStyle = active
        ? 'rgba(43,103,163,.95)'
        : state.step === 3 && state.tint
          ? 'rgba(74,63,52,.25)'
          : below
            ? 'rgba(74,63,52,.58)'
            : 'rgba(74,63,52,.24)';
      ctx.lineWidth = (active ? 1.8 : major ? 1.15 : 0.7) / size;
      if (!below && state.step === 1) ctx.setLineDash([3 / size, 3 / size]);
      ctx.stroke(path);
      ctx.restore();
    }
  }

  drawPartHighlight(ctx, size, state.step === 2 ? state.part : null, toPx);

  if (state.step === 1 && state.routes) drawRoutes(ctx, toPx, size);

  const river = ISLAND_VALLEY;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(43,103,163,.62)';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  let drawing = false;
  river.forEach((point) => {
    if (islandHeight(point.u, point.v) < 2) {
      if (drawing) drawing = false;
      return;
    }
    const [px, py] = toPx([point.u, point.v]);
    if (!drawing) {
      ctx.moveTo(px, py);
      drawing = true;
    } else {
      ctx.lineTo(px, py);
    }
  });
  ctx.stroke();
  ctx.strokeStyle = 'rgba(143,189,214,.9)';
  ctx.lineWidth = 1.7;
  ctx.stroke();
  ctx.restore();

  if (state.kinds && state.step === 3) {
    drawText(ctx, '平原', ...toPx([0.47, 0.73]), { color: '#3d7a4f', size: 10, align: 'center' });
    drawText(ctx, '丘陵', ...toPx([0.235, 0.63]), { color: '#8a6a2a', size: 10, align: 'center' });
    drawText(ctx, '山地', ...toPx([0.43, 0.33]), { color: '#8a5a2b', size: 10, align: 'center' });
  }

  drawLandmarks(ctx, toPx);

  if (state.step === 2) {
    for (const item of PART_MARKS) {
      const [px, py] = toPx(item.at);
      const focused = state.focusMark === item.mark;
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, focused ? 12 : 9, 0, Math.PI * 2);
      ctx.fillStyle = focused ? 'rgba(178,58,56,.18)' : 'rgba(255,253,246,.88)';
      ctx.fill();
      ctx.strokeStyle = focused ? RED : 'rgba(47,38,30,.38)';
      ctx.lineWidth = focused ? 2 : 0.9;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `700 9px ${SONG_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.mark, px, py + 0.5);
      ctx.restore();
    }
  }

  const [ax, ay] = toPx(state.flagA);
  const [bx, by] = toPx(state.flagB);
  drawFlag(ctx, ax, ay, 'A', RED, Math.round(heightAt(state.flagA)));
  drawFlag(ctx, bx, by, 'B', BLUE, Math.round(heightAt(state.flagB)));

  if (state.probe) {
    const [px, py] = toPx(state.probe);
    const z = islandHeight(state.probe[0], state.probe[1]);
    const band = bandForHeight(z);
    ctx.save();
    ctx.strokeStyle = RED;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, py - 18);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py - 21, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = band.color;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawCapsule(ctx, `${Math.round(z)} 米`, px, py - 34, { color: RED, align: 'center' });
  }

  if (state.hover) {
    const [hx, hy] = toPx(state.hover);
    const z = islandHeight(state.hover[0], state.hover[1]);
    ctx.save();
    ctx.strokeStyle = 'rgba(47,38,30,.38)';
    ctx.lineWidth = 0.8;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x0, hy);
    ctx.lineTo(x0 + size, hy);
    ctx.moveTo(hx, y0);
    ctx.lineTo(hx, y0 + size);
    ctx.stroke();
    ctx.restore();
    drawCapsule(ctx, `海拔 ${Math.round(z)} 米`, hx + 10, hy - 12, { align: 'left' });
  }

  ctx.restore();

  ctx.save();
  ctx.strokeStyle = 'rgba(120,100,72,.34)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x0 + 0.5, y0 + 0.5, size - 1, size - 1);
  ctx.restore();

  drawCompass(ctx, x0 + size - 24, y0 + 26, 13);
  drawScale(ctx, x0 + 10, y0 + size - 16, size);
  drawText(ctx, '一座小岛 · 等高线地形图', x0 + 10, y0 + 14, {
    size: 10,
    color: SOFT,
    font: SONG_FONT,
    weight: '500',
    halo: true,
  });
  if (state.water > 0.5) {
    drawCapsule(ctx, `海平面 ${Math.round(state.water)} 米`, x0 + size - 8, y0 + size - 24, {
      color: BLUE,
      align: 'right',
    });
  }
  ctx.restore();
  return rect;
}

export function paintContourMap(
  canvas: HTMLCanvasElement,
  state: ContourSceneState,
): ContourMapRect {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { x0: 0, y0: 0, x1: canvas.width, y1: canvas.height, size: Math.min(canvas.width, canvas.height) };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return drawContourScene(ctx, canvas.width, canvas.height, { ...state, labels: true });
}

interface ContourStageProps {
  readonly step: number;
  readonly water: number;
  readonly interval: number;
  readonly tint: boolean;
  readonly allLines: boolean;
  readonly part: string | null;
  readonly kinds: boolean;
  readonly routes: boolean;
  readonly flagA: UV;
  readonly flagB: UV;
  readonly probe: UV | null;
  readonly focusMark?: string | null;
  readonly paused?: boolean;
  readonly onFlag: (key: 'A' | 'B', uv: UV, release?: boolean) => void;
  readonly onProbe: (uv: UV) => void;
  readonly onPickPart: (part: string) => void;
  readonly onViewRect?: (rect: ContourMapRect) => void;
}

type DragState = { readonly key: 'A' | 'B'; readonly pointerId: number } | null;

export function ContourStage({
  step,
  water,
  interval,
  tint,
  allLines,
  part,
  kinds,
  routes,
  flagA,
  flagB,
  probe,
  focusMark,
  paused,
  onFlag,
  onProbe,
  onPickPart,
  onViewRect,
}: ContourStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rectRef = useRef<ContourMapRect | null>(null);
  const dragRef = useRef<DragState>(null);
  const hoverRef = useRef<UV | null>(null);
  const [size, setSize] = useState({ width: 640, height: 560 });
  const [hover, setHover] = useState<UV | null>(null);
  const [dragging, setDragging] = useState<'A' | 'B' | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize({ width: Math.max(280, width), height: Math.max(280, height) });
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rect = drawContourScene(ctx, size.width, size.height, {
      step,
      water,
      interval,
      tint,
      allLines,
      part,
      kinds,
      routes,
      flagA,
      flagB,
      probe,
      focusMark: focusMark ?? null,
      hover,
      labels: true,
    });
    rectRef.current = rect;
    onViewRect?.(rect);
  }, [allLines, flagA, flagB, focusMark, hover, interval, kinds, onViewRect, part, probe, routes, size, step, tint, water]);

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): UV | null => {
    const canvas = canvasRef.current;
    const rect = rectRef.current;
    if (!canvas || !rect) return null;
    const bounds = canvas.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    if (x < rect.x0 || x > rect.x1 || y < rect.y0 || y > rect.y1) return null;
    return [(x - rect.x0) / rect.size, (y - rect.y0) / rect.size];
  };

  const screenPoint = (uv: UV): UV | null => {
    const rect = rectRef.current;
    if (!rect) return null;
    return [rect.x0 + uv[0] * rect.size, rect.y0 + uv[1] * rect.size];
  };

  const hitFlag = (uv: UV): 'A' | 'B' | null => {
    const a = screenPoint(flagA);
    const b = screenPoint(flagB);
    const rect = rectRef.current;
    if (!a || !b || !rect) return null;
    const px = rect.x0 + uv[0] * rect.size;
    const py = rect.y0 + uv[1] * rect.size;
    const da = Math.hypot(px - a[0], py - (a[1] - 10));
    const db = Math.hypot(px - b[0], py - (b[1] - 10));
    if (da < 22 && da <= db) return 'A';
    if (db < 22) return 'B';
    return null;
  };

  const hitMark = (uv: UV): string | null => {
    for (const item of PART_MARKS) {
      if (Math.hypot(uv[0] - item.at[0], uv[1] - item.at[1]) < 0.035) return item.answer;
    }
    return null;
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const uv = pointFromEvent(event);
    if (!uv) return;
    const flag = hitFlag(uv);
    if (flag && (step === 0 || step === 1 || step === 3)) {
      dragRef.current = { key: flag, pointerId: event.pointerId };
      setDragging(flag);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (step === 2) {
      const picked = hitMark(uv);
      if (picked) {
        onPickPart(picked);
        return;
      }
    }
    onProbe(uv);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const uv = pointFromEvent(event);
    if (!uv) {
      hoverRef.current = null;
      setHover(null);
      return;
    }
    const drag = dragRef.current;
    if (drag) {
      onFlag(drag.key, uv, false);
      return;
    }
    const previous = hoverRef.current;
    if (!previous || Math.abs(previous[0] - uv[0]) > 0.004 || Math.abs(previous[1] - uv[1]) > 0.004) {
      hoverRef.current = uv;
      setHover(uv);
    }
  };

  const endDrag = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const uv = pointFromEvent(event);
    if (uv) onFlag(drag.key, uv, true);
    dragRef.current = null;
    setDragging(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div className={`ct-shell${paused ? ' paused' : ''}`}>
      <div className="ct-map-wrap" ref={hostRef}>
        <canvas
          ref={canvasRef}
          className={`ct-map${dragging ? ' dragging' : ''}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerLeave={() => {
            if (!dragRef.current) {
              hoverRef.current = null;
              setHover(null);
            }
          }}
          role="img"
          aria-label="一座小岛等高线地形图，可拖动 A、B 小旗，点击量海拔"
        />
        <div className="ct-corner-note">
          <span>{step === 0 ? '拖动 A / B 小旗' : step === 1 ? '拖动海平面，看等高线一圈圈出现' : step === 2 ? '点图上的甲—戊，判断部位' : '点岛上任意一处，量海拔'}</span>
        </div>
      </div>
      <ContourProfile
        flagA={flagA}
        flagB={flagB}
        water={water}
        step={step}
        tint={tint}
      />
    </div>
  );
}

interface ContourProfileProps {
  readonly flagA: UV;
  readonly flagB: UV;
  readonly water: number;
  readonly step: number;
  readonly tint: boolean;
}

function ContourProfile({ flagA, flagB, water, step }: ContourProfileProps) {
  const width = 600;
  const height = 116;
  const left = 30;
  const right = 10;
  const top = 10;
  const bottom = 18;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const minHeight = -120;
  const maxHeight = 1120;

  const useFlagLine = step === 0;
  const start: UV = useFlagLine ? [flagA[0] * 0.8 + flagB[0] * 0.2, flagA[1] * 0.8 + flagB[1] * 0.2] : [0.03, 0.55];
  const end: UV = useFlagLine ? [flagA[0] * 0.2 + flagB[0] * 0.8, flagA[1] * 0.2 + flagB[1] * 0.8] : [0.97, 0.55];

  const samples = 80;
  const points = Array.from({ length: samples + 1 }, (_, index) => {
    const t = index / samples;
    const u = start[0] + (end[0] - start[0]) * t;
    const v = start[1] + (end[1] - start[1]) * t;
    return { t, z: islandHeight(u, v) };
  });

  const xFor = (t: number): number => left + t * plotWidth;
  const yFor = (z: number): number => top + (1 - (z - minHeight) / (maxHeight - minHeight)) * plotHeight;

  const terrainPath = [
    `M ${xFor(0)} ${yFor(minHeight)}`,
    ...points.map((point) => `L ${xFor(point.t).toFixed(2)} ${yFor(point.z).toFixed(2)}`),
    `L ${xFor(1)} ${yFor(minHeight)}`,
    'Z',
  ].join(' ');

  const waterY = yFor(water);
  const waterPath = water > minHeight
    ? `M ${xFor(0)} ${waterY.toFixed(2)} L ${xFor(1)} ${waterY.toFixed(2)} L ${xFor(1)} ${yFor(minHeight)} L ${xFor(0)} ${yFor(minHeight)} Z`
    : null;

  const flagT = (uv: UV): number => {
    if (!useFlagLine) return uv[0];
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    return clamp(((uv[0] - start[0]) * dx + (uv[1] - start[1]) * dy) / (dx * dx + dy * dy), 0, 1);
  };
  const at = flagT(flagA);
  const bt = flagT(flagB);
  const az = islandHeight(flagA[0], flagA[1]);
  const bz = islandHeight(flagB[0], flagB[1]);
  const diff = Math.abs(az - bz);

  return (
    <svg className="ct-profile" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="小岛剖面图">
      <rect x="0" y="0" width={width} height={height} rx="4" fill="rgba(255,253,246,.72)" />
      <line x1={left} y1={top} x2={left} y2={height - bottom} stroke="rgba(47,38,30,.32)" strokeWidth="0.8" />
      <line x1={left} y1={height - bottom} x2={width - right} y2={height - bottom} stroke="rgba(47,38,30,.32)" strokeWidth="0.8" />
      {[0, 500, 1000].map((level) => (
        <g key={level}>
          <line
            x1={left}
            y1={yFor(level)}
            x2={width - right}
            y2={yFor(level)}
            stroke="rgba(47,38,30,.14)"
            strokeDasharray="3 3"
            strokeWidth="0.7"
          />
          <text x={left - 4} y={yFor(level) + 3} textAnchor="end" fontSize="7" fill={SOFT} fontFamily={SONG_FONT}>
            {level}
          </text>
        </g>
      ))}
      <path d={terrainPath} fill="#d8c69c" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
      {waterPath ? <path d={waterPath} fill="rgba(75,139,175,.4)" /> : null}
      <line x1={xFor(0)} y1={waterY} x2={xFor(1)} y2={waterY} stroke={BLUE} strokeWidth="1.2" strokeDasharray="4 3" />
      <text x={xFor(0) + 4} y={waterY - 3} fontSize="7" fill={BLUE} fontFamily={SONG_FONT}>
        海平面 {Math.round(water)} m
      </text>
      <line x1={xFor(at)} y1={top} x2={xFor(at)} y2={height - bottom} stroke="rgba(178,58,56,.45)" strokeWidth="0.8" strokeDasharray="3 3" />
      <line x1={xFor(bt)} y1={top} x2={xFor(bt)} y2={height - bottom} stroke="rgba(43,103,163,.45)" strokeWidth="0.8" strokeDasharray="3 3" />
      <path d={`M ${xFor(at)} ${yFor(az)} L ${xFor(at) + 7} ${yFor(az) - 7} L ${xFor(at) + 7} ${yFor(az) + 3} Z`} fill={RED} stroke={INK} strokeWidth="0.5" />
      <path d={`M ${xFor(bt)} ${yFor(bz)} L ${xFor(bt) + 7} ${yFor(bz) - 7} L ${xFor(bt) + 7} ${yFor(bz) + 3} Z`} fill={BLUE} stroke={INK} strokeWidth="0.5" />
      <text x={xFor(at) + 3} y={top + 8} fontSize="8" fill={RED} fontFamily={SONG_FONT}>
        A {Math.round(az)}m
      </text>
      <text x={xFor(bt) + 3} y={top + 8} fontSize="8" fill={BLUE} fontFamily={SONG_FONT}>
        B {Math.round(bz)}m
      </text>
      <line
        x1={xFor(at)}
        y1={Math.min(yFor(az), yFor(bz)) - 10}
        x2={xFor(bt)}
        y2={Math.min(yFor(az), yFor(bz)) - 10}
        stroke={GREEN}
        strokeWidth="1.2"
      />
      <path
        d={`M ${xFor(at)} ${Math.min(yFor(az), yFor(bz)) - 10} l 5 -3 l 0 6 z`}
        fill={GREEN}
        transform={`translate(${xFor(at) - 5},0)`}
      />
      <path
        d={`M ${xFor(bt)} ${Math.min(yFor(az), yFor(bz)) - 10} l -5 -3 l 0 6 z`}
        fill={GREEN}
        transform={`translate(${xFor(bt) + 5},0)`}
      />
      <text
        x={(xFor(at) + xFor(bt)) / 2}
        y={Math.min(yFor(az), yFor(bz)) - 14}
        textAnchor="middle"
        fontSize="8"
        fill={GREEN}
        fontFamily={SONG_FONT}
      >
        相对高度 {Math.round(diff)} m
      </text>
      <text x={width - right} y={height - 4} textAnchor="end" fontSize="7.5" fill={SOFT} fontFamily={SONG_FONT}>
        {useFlagLine ? '沿 A—B 的剖面（示意）' : '东西向剖面（示意）'}
      </text>
    </svg>
  );
}

export { contourPath as _contourPath };
