/**
 * 八年级上册（8a）A 组 5 课共用的 2D 中国底图工具：
 * - 中国底图投影（等积圆锥）与南海诸岛附图投影；
 * - 舞台外壳（纸面图例 / 读数条 / 栅格底图 + SVG 矢量叠加）；
 * - 实验状态引擎桥接（与 3D 剧场共享同一份 state）；
 * - 右页「教材知识点 / 想一想 / 随堂小测 / 翻页器」通用块；
 * - 本组自带的 `cn8-*` 样式（注入 <head>，不触碰全局 styles）。
 *
 * 仅被 `src/labs/8a/{territory,provinces,huline,ethnic,steps}.tsx` 引用。
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type SVGProps,
} from 'react';
import { geoConicEqualArea, geoMercator, type GeoPermissibleObjects, type GeoProjection } from 'd3-geo';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import type { CatalogPage } from '@/data/catalog';
import { CHINA_ISLANDS, CHINA_MAIN, ISLAND_MARKS, NINE_DASH, type LonLat } from '@/data/geo/chinaBase';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { Theater3D } from '@/components/lab/Theater3D';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { visitPage } from '@/utils/storage';
import { useLabEngine, type LabEngineState } from '../shared/useLabEngine';

// ───────────────────────── 常量与配色 ─────────────────────────
export const STAGE_W = 900;
export const STAGE_H = 640;

export const INK = '#2f261e';
export const SOFT = '#6f6150';
export const RED = '#b23a38';
export const GOLD = '#c98a2e';
export const BLUE = '#2b67a3';
export const GREEN = '#3d7a4f';
export const SEA = '#b4cfda';
export const SEA_DEEP = '#8fb4c6';
export const PAPER = '#fbf7ec';
export const LAND = '#e6d7ae';
export const CREAM = '#f3ead7';

export const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
export const round1 = (value: number): number => Math.round(value * 10) / 10;

export function formatLat(lat: number): string {
  if (Math.abs(lat) < 0.05) return '0°';
  return `${Math.abs(lat).toFixed(1)}°${lat > 0 ? 'N' : 'S'}`;
}

export function formatLon(lon: number): string {
  if (Math.abs(lon) < 0.05) return '0°';
  return `${Math.abs(lon).toFixed(1)}°${lon > 0 ? 'E' : 'W'}`;
}

// ───────────────────────── 样式注入 ─────────────────────────
const STYLE_ID = 'cn8-stage-style';

const CSS = `
.cn8-stage{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;gap:6px;min-height:0;padding:2px 2px 10px;overflow:auto;user-select:none}
.cn8-stage.paused{opacity:.45;filter:blur(1px)}
.cn8-map{position:relative;flex:0 0 auto;width:100%;max-width:940px;margin:0 auto;aspect-ratio:900/640}
.cn8-raster{position:absolute;inset:0;width:100%;height:100%;display:block;aspect-ratio:900/640;object-fit:contain;border-radius:6px}
.cn8-svg{position:absolute;inset:0;width:100%;height:100%;display:block;overflow:visible}
.cn8-svg.cn8-flow{position:static;height:auto}
.cn8-svg.cn8-drag{touch-action:none}
.cn8-label{font-family:var(--hand,"LXGW WenKai Screen","Kaiti SC","STKaiti","KaiTi",cursive);paint-order:stroke;stroke:rgba(251,247,236,.78);stroke-width:2.6px;stroke-linejoin:round}
.cn8-label.cn8-plain{stroke:none}
.cn8-legend{position:absolute;z-index:3;top:2px;left:4px;display:grid;gap:3px;padding:7px 10px;border:1px solid var(--paper-edge);border-radius:8px;background:color-mix(in srgb,var(--surface) 88%,transparent);box-shadow:0 4px 12px rgba(60,44,24,.06);font-family:var(--sans);font-size:9px;color:var(--soft);pointer-events:none}
.cn8-legend span{display:flex;align-items:center;gap:5px;white-space:nowrap}
.cn8-legend i{display:inline-block;width:14px;height:3px;border-radius:2px;background:var(--c,#2f261e)}
.cn8-legend i.dot{width:8px;height:8px;border-radius:50%}
.cn8-legend i.fill{width:12px;height:10px;border-radius:2px}
.cn8-legend i.dash{height:0;background:none;border-top:2px dashed var(--c,#2f261e)}
.cn8-hud{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center}
.cn8-chip{display:inline-flex;gap:6px;align-items:baseline;padding:4px 10px;border:1px solid var(--paper-edge);border-radius:999px;background:color-mix(in srgb,var(--surface) 90%,transparent);font-family:var(--sans);font-size:10.5px;line-height:1.35;color:var(--soft)}
.cn8-chip b{color:var(--ink);font-size:11.5px;font-weight:600}
.cn8-tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.cn8-btn{padding:4px 10px;border:1px solid var(--paper-edge);border-radius:999px;background:var(--surface);font-family:var(--sans);font-size:11px;line-height:1.3;color:var(--ink);cursor:pointer}
.cn8-btn:hover{border-color:var(--line)}
.cn8-btn.on{background:var(--ink);color:#fffdf6;border-color:var(--ink)}
.cn8-btn:disabled{opacity:.45;cursor:not-allowed}
.cn8-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:6px}
.cn8-card{position:relative;padding:0;border:0;background:none;font-family:var(--sans);cursor:pointer;perspective:600px}
.cn8-card .cn8-card-in{position:relative;display:block;min-height:62px;padding:7px 8px;border:1px solid var(--paper-edge);border-radius:8px;background:var(--surface);box-shadow:0 2px 6px -4px rgba(60,44,24,.35);transition:transform .35s cubic-bezier(.22,.8,.2,1),background .2s;text-align:left}
.cn8-card:hover .cn8-card-in{border-color:var(--line)}
.cn8-card.on .cn8-card-in{transform:translateY(-3px) rotate(-1.2deg);background:#fff8e6;border-color:var(--gold)}
.cn8-card.placed .cn8-card-in{background:#eef4ea;border-color:#9dbb8e}
.cn8-card.dim{opacity:.35}
.cn8-card b{display:block;font-size:12.5px;color:var(--ink)}
.cn8-card small{display:block;margin-top:2px;font-size:10px;color:var(--soft)}
.cn8-card .cn8-stamp{position:absolute;top:5px;right:6px;width:24px;height:24px;border:1.6px solid var(--red);border-radius:5px;color:var(--red);font-family:var(--hand,cursive);font-size:14px;line-height:21px;text-align:center;transform:rotate(6deg);opacity:.9}
.cn8-card .cn8-cat{display:inline-block;margin-top:4px;padding:1px 5px;border-radius:999px;font-size:9px;color:#fffdf6}
.cn8-bars{display:grid;gap:4px}
.cn8-bar{display:grid;grid-template-columns:74px 1fr 58px;gap:6px;align-items:center;font-family:var(--sans);font-size:11px;color:var(--soft)}
.cn8-bar b{color:var(--ink);font-weight:600;text-align:right}
.cn8-bar i{display:block;height:9px;border-radius:5px;background:var(--c,#2b67a3)}
.cn8-table{width:100%;border-collapse:collapse;font-family:var(--sans);font-size:11px;line-height:1.45}
.cn8-table th,.cn8-table td{padding:3px 6px;border-bottom:1px dashed var(--paper-edge);text-align:left;color:var(--soft)}
.cn8-table th{color:var(--ink);font-weight:600}
.cn8-kv{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-family:var(--sans);font-size:11px;line-height:1.45;color:var(--soft)}
.cn8-kv b{color:var(--ink);font-weight:600}
.cn8-note{margin:0;font-family:var(--sans);font-size:11px;line-height:1.55;color:var(--soft)}
.cn8-quiz{display:grid;gap:6px}
.cn8-quiz-q{margin:0;font-family:var(--sans);font-size:12px;color:var(--ink)}
.cn8-quiz-opts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.cn8-quiz-opts button{padding:6px 8px;border:1px solid var(--paper-edge);border-radius:8px;background:var(--surface);font-family:var(--sans);font-size:11.5px;color:var(--ink);cursor:pointer;text-align:left}
.cn8-quiz-opts button.ok{border-color:#3d7a4f;background:#eaf4e6}
.cn8-quiz-opts button.no{border-color:#b23a38;background:#f8e6e2}
.cn8-quiz-fb{margin:0;padding:6px 8px;border-radius:8px;background:var(--alt);font-family:var(--sans);font-size:11px;line-height:1.5;color:var(--soft)}
.cn8-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px}
.cn8-panel{padding:8px 10px;border:1px solid var(--paper-edge);border-radius:8px;background:color-mix(in srgb,var(--surface) 92%,transparent)}
.cn8-panel h5{margin:0 0 4px;font-family:var(--sans);font-size:11px;color:var(--ink)}
.cn8-scroll{max-height:260px;overflow:auto}
.mz-paper.is-custom .cn8-stage{pointer-events:none;min-height:0;padding:0}
.mz-paper.is-custom .cn8-legend,.mz-paper.is-custom .cn8-hud{display:none}
.mz-paper.is-custom .cn8-map{max-width:760px}
@media (max-width:760px){.cn8-grid2{grid-template-columns:1fr}}
@media (max-width:640px){
  .cn8-stage{min-height:0;overflow:visible}
  .cn8-legend{position:static;top:auto;left:auto;display:flex;flex-wrap:wrap;max-width:100%;pointer-events:auto}
  .cn8-hud{gap:4px}
}
`;

export function ensureChinaStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

ensureChinaStyles();

// ───────────────────────── 投影 ─────────────────────────
export interface StageProj {
  readonly projection: GeoProjection;
  readonly width: number;
  readonly height: number;
  project: (lon: number, lat: number) => [number, number] | null;
  invert: (x: number, y: number) => [number, number] | null;
}

function toFeature(points: ReadonlyArray<LonLat>): GeoPermissibleObjects {
  return {
    type: 'MultiPoint',
    coordinates: points.map(([lon, lat]) => [lon, lat] as [number, number]),
  } as GeoPermissibleObjects;
}

function makeProj(projection: GeoProjection, width: number, height: number): StageProj {
  return {
    projection,
    width,
    height,
    project(lon, lat) {
      const point = projection([lon, lat]);
      if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
      return [point[0], point[1]];
    },
    invert(x, y) {
      const inverse = projection.invert?.([x, y]);
      if (!inverse || !Number.isFinite(inverse[0]) || !Number.isFinite(inverse[1])) return null;
      return [inverse[0], inverse[1]];
    },
  };
}

/** 中国全图：等积圆锥投影（中央经线 104°E，标准纬线 25°N / 47°N） */
export function createChinaProjection(
  width: number = STAGE_W,
  height: number = STAGE_H,
  pad = 16,
): StageProj {
  const points: LonLat[] = [...CHINA_MAIN, ...CHINA_ISLANDS.flat()];
  const projection = geoConicEqualArea()
    .rotate([-104, 0])
    .center([0, 36])
    .parallels([25, 47])
    .fitExtent(
      [
        [pad, pad],
        [width - pad, height - pad],
      ],
      toFeature(points),
    );
  return makeProj(projection, width, height);
}

/** 南海诸岛附图：墨卡托投影，固定经纬度框 */
export function createInsetProjection(
  x: number,
  y: number,
  w: number,
  h: number,
  lon0 = 105,
  lon1 = 123,
  lat0 = 3,
  lat1 = 23,
): StageProj {
  const projection = geoMercator().fitExtent(
    [
      [x, y],
      [x + w, y + h],
    ],
    toFeature([
      [lon0, lat0],
      [lon1, lat0],
      [lon1, lat1],
      [lon0, lat1],
    ]),
  );
  return makeProj(projection, w + x, h + y);
}

/** 经纬度点列 → SVG path 字符串 */
export function pointsToPath(
  proj: StageProj,
  points: ReadonlyArray<LonLat>,
  close = false,
): string {
  const parts: string[] = [];
  for (const [lon, lat] of points) {
    const at = proj.project(lon, lat);
    if (!at) continue;
    parts.push(`${parts.length === 0 ? 'M' : 'L'}${at[0].toFixed(1)},${at[1].toFixed(1)}`);
  }
  if (!parts.length) return '';
  return close ? `${parts.join(' ')} Z` : parts.join(' ');
}

/** 屏幕坐标（SVG viewBox 内）→ 经纬度 */
export function stagePoint(
  event: { clientX: number; clientY: number },
  element: Element,
  width: number = STAGE_W,
  height: number = STAGE_H,
): [number, number] {
  const rect = element.getBoundingClientRect();
  return [
    ((event.clientX - rect.left) / Math.max(1, rect.width)) * width,
    ((event.clientY - rect.top) / Math.max(1, rect.height)) * height,
  ];
}

export function pointerLonLat(
  event: { clientX: number; clientY: number },
  element: Element,
  proj: StageProj,
): [number, number] | null {
  const [x, y] = stagePoint(event, element, proj.width, proj.height);
  return proj.invert(x, y);
}

// ───────────────────────── 舞台部件 ─────────────────────────
export function StageLegend({ items }: { items: ReadonlyArray<LegendItem> }) {
  return (
    <div className="cn8-legend" aria-label="图例">
      {items.map(([label, color, kind]) => (
        <span key={`${label}-${color}`}>
          <i
            className={kind === 'dot' ? 'dot' : kind === 'fill' ? 'fill' : kind === 'dash' ? 'dash' : 'line'}
            style={{ ['--c' as string]: color }}
          />
          {label}
        </span>
      ))}
    </div>
  );
}

export function StageHud({ items }: { items: ReadonlyArray<readonly [string, string]> }) {
  return (
    <div className="cn8-hud">
      {items.map(([label, value]) => (
        <span className="cn8-chip" key={label}>
          <b>{label}</b>
          {value}
        </span>
      ))}
    </div>
  );
}

export function ChinaStage({
  children,
  legend,
  hud,
  paused,
}: {
  children: ReactNode;
  legend?: ReadonlyArray<LegendItem>;
  hud?: ReadonlyArray<readonly [string, string]>;
  paused?: boolean;
}) {
  return (
    <div className={`cn8-stage${paused ? ' paused' : ''}`}>
      {legend && legend.length ? <StageLegend items={legend} /> : null}
      {children}
      {hud && hud.length ? <StageHud items={hud} /> : null}
    </div>
  );
}

/** 纸面地图框：可选栅格底图（Canvas）+ 矢量叠加（SVG） */
export function ChinaMapFrame({
  width = STAGE_W,
  height = STAGE_H,
  raster,
  children,
  svgProps,
}: {
  width?: number;
  height?: number;
  raster?: ReactNode;
  children: ReactNode;
  svgProps?: SVGProps<SVGSVGElement>;
}) {
  const clipId = `cn8-map-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { className: svgClassName, ...restSvgProps }: SVGProps<SVGSVGElement> = svgProps ?? {};
  const draggable = Boolean(restSvgProps.onPointerDown || restSvgProps.onPointerMove || restSvgProps.onTouchStart);
  return (
    <div className="cn8-map" style={{ aspectRatio: `${width} / ${height}` }}>
      {raster}
      <svg
        className={`cn8-svg${draggable ? ' cn8-drag' : ''}${svgClassName ? ` ${svgClassName}` : ''}`}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="中国地理底图"
        {...restSvgProps}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={width} height={height} rx={6} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>{children}</g>
      </svg>
    </div>
  );
}

export type RasterColor = readonly [number, number, number, number];

/** 栅格底图：按 cell 采样经纬度 → 颜色，绘制到 Canvas（供地形 / 人口密度 / 民族分布使用） */
export function ChinaRaster({
  proj,
  width = STAGE_W,
  height = STAGE_H,
  cell = 3,
  colorAt,
  className,
  style,
}: {
  proj: StageProj;
  width?: number;
  height?: number;
  cell?: number;
  colorAt: (lon: number, lat: number) => RasterColor | null;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const cols = Math.max(1, Math.ceil(width / cell));
    const rows = Math.max(1, Math.ceil(height / cell));
    const off = document.createElement('canvas');
    off.width = cols;
    off.height = rows;
    const octx = off.getContext('2d');
    if (!octx) return;
    const image = octx.createImageData(cols, rows);
    for (let j = 0; j < rows; j += 1) {
      for (let i = 0; i < cols; i += 1) {
        const inverse = proj.invert((i + 0.5) * cell, (j + 0.5) * cell);
        if (!inverse) continue;
        const color = colorAt(inverse[0], inverse[1]);
        if (!color) continue;
        const offset = (j * cols + i) * 4;
        image.data[offset] = color[0];
        image.data[offset + 1] = color[1];
        image.data[offset + 2] = color[2];
        image.data[offset + 3] = color[3];
      }
    }
    octx.putImageData(image, 0, 0);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
  }, [cell, colorAt, height, proj, width]);

  return <canvas ref={ref} className={`cn8-raster${className ? ` ${className}` : ''}`} style={style} />;
}

/** 南海诸岛附图（右下角小图框） */
export function SouthSeaInset({
  x,
  y,
  w = 132,
  h = 168,
  showNames = true,
  showDashes = true,
}: {
  x: number;
  y: number;
  w?: number;
  h?: number;
  showNames?: boolean;
  showDashes?: boolean;
}) {
  const proj = useMemo(() => createInsetProjection(x, y, w, h), [x, y, w, h]);
  const clipId = `cn8-inset-${Math.round(x)}-${Math.round(y)}`;
  const mainland = useMemo(() => pointsToPath(proj, CHINA_MAIN, true), [proj]);
  const islands = useMemo(() => CHINA_ISLANDS.map((ring) => pointsToPath(proj, ring, true)), [proj]);
  const dashes = useMemo(() => NINE_DASH.map((seg) => pointsToPath(proj, seg)), [proj]);
  const marks = useMemo(
    () =>
      ISLAND_MARKS.filter((m) => ['hainan', 'dongsha', 'xisha', 'zhongsha', 'nansha', 'zengmu'].includes(m.key)).map((m) => ({
        mark: m,
        at: proj.project(m.lon, m.lat),
      })),
    [proj],
  );

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <rect x={x} y={y} width={w} height={h} rx="4" />
        </clipPath>
      </defs>
      <rect x={x} y={y} width={w} height={h} rx="4" fill={SEA} stroke={INK} strokeWidth="0.9" />
      <g clipPath={`url(#${clipId})`}>
        <path d={mainland} fill="none" stroke="#6b5a44" strokeWidth="0.9" />
        {islands.map((d, index) => (
          <path key={index} d={d} fill={LAND} stroke="#6b5a44" strokeWidth="0.5" />
        ))}
        {showDashes
          ? dashes.map((d, index) => (
              <path key={index} d={d} fill="none" stroke={RED} strokeWidth="1.5" strokeLinecap="round" />
            ))
          : null}
        {marks.map(({ mark, at }) =>
          at ? (
            <g key={mark.key}>
              <circle cx={at[0]} cy={at[1]} r="2.2" fill={mark.color} stroke={INK} strokeWidth="0.5" />
              {showNames ? (
                <text x={at[0] + 4} y={at[1] + 3} fontSize="8" fill={INK} className="cn8-label">
                  {mark.name}
                </text>
              ) : null}
            </g>
          ) : null,
        )}
      </g>
      <text x={x + 6} y={y + 13} fontSize="9" fill={INK} className="cn8-label">
        南海诸岛
      </text>
    </g>
  );
}

/** 简易经纬网（10° 间隔） */
export function Graticule({
  proj,
  lon0 = 70,
  lon1 = 140,
  lat0 = 15,
  lat1 = 56,
  step = 10,
  stroke = INK,
  opacity = 0.14,
}: {
  proj: StageProj;
  lon0?: number;
  lon1?: number;
  lat0?: number;
  lat1?: number;
  step?: number;
  stroke?: string;
  opacity?: number;
}) {
  const lines = useMemo(() => {
    const out: { d: string; label: string; at: [number, number] | null; vertical: boolean }[] = [];
    for (let lon = lon0; lon <= lon1; lon += step) {
      const pts: LonLat[] = [];
      for (let lat = lat0; lat <= lat1; lat += 2) pts.push([lon, lat]);
      out.push({ d: pointsToPath(proj, pts), label: `${lon}°E`, at: proj.project(lon, lat0 + 1), vertical: true });
    }
    for (let lat = lat0; lat <= lat1; lat += step) {
      const pts: LonLat[] = [];
      for (let lon = lon0; lon <= lon1; lon += 2) pts.push([lon, lat]);
      out.push({ d: pointsToPath(proj, pts), label: `${lat}°N`, at: proj.project(lon0 + 1, lat), vertical: false });
    }
    return out;
  }, [proj, lon0, lon1, lat0, lat1, step]);

  return (
    <g opacity={opacity} pointerEvents="none">
      {lines.map((line, index) => (
        <path key={index} d={line.d} fill="none" stroke={stroke} strokeWidth="0.6" />
      ))}
    </g>
  );
}

// ───────────────────────── 实验运行时 ─────────────────────────
export interface ChinaLessonOptions {
  readonly page: CatalogPage;
  readonly steps: readonly string[];
  readonly views: readonly TheaterViewOption[];
  readonly initialExtra?: Record<string, unknown>;
  /** 当前步骤的 3D 剧场图例 */
  readonly legend: (step: number) => ReadonlyArray<LegendItem>;
  /** 切换步骤时写入的默认扩展状态 */
  readonly stepDefaults?: (step: number) => Record<string, unknown>;
  /** 空格 / P 键对应的本课主播放动作 */
  readonly onPlay?: (step: number) => void;
  /** 复位时清空本课自己的局部 UI 状态 */
  readonly onReset?: () => void;
  /** 追加 3D 桥接方法（如 pickAt3d） */
  readonly bridge?: (engine: LabEngine3DBridge<LabEngineState>) => Partial<LabEngine3DBridge<LabEngineState>>;
}

export interface ChinaLessonRuntime {
  readonly page: CatalogPage;
  readonly steps: readonly string[];
  readonly views: readonly TheaterViewOption[];
  readonly state: LabEngineState;
  readonly displayState: LabEngineState;
  readonly engine: LabEngine3DBridge<LabEngineState>;
  readonly paused2d: boolean;
  readonly zoomOpen: boolean;
  readonly thinkOpen: boolean;
  readonly setZoomOpen: (open: boolean) => void;
  readonly setThinkOpen: (open: boolean) => void;
  readonly patch: (partial: Record<string, unknown>) => void;
  readonly setStep: (step: number) => void;
  readonly setView: (view: string) => void;
  readonly reset: () => void;
  readonly openTheater: () => void;
  readonly toggleTeacher: () => void;
  readonly togglePlay: () => void;
}

/** 8a A 组每课共用的状态壳：引擎、标题、访问记录、剧场深链、播放快捷键与复位 */
export function useChinaLesson(options: ChinaLessonOptions): ChinaLessonRuntime {
  const { page, steps, views, initialExtra, legend, stepDefaults, onPlay, onReset, bridge } = options;
  const [paused2d, setPaused2d] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);
  const viewKeys = useMemo(() => views.map(([key]) => key), [views]);

  const engineApi = useLabEngine({
    page,
    steps,
    views: viewKeys,
    onPause2d: setPaused2d,
    initialExtra,
  });
  const { state, engine } = engineApi;

  const patch = useCallback(
    (partial: Record<string, unknown>) => {
      engineApi.patchExtra(partial);
    },
    [engineApi],
  );
  const patchRef = useRef(patch);
  patchRef.current = patch;
  const setViewRef = useRef(engineApi.setView);
  setViewRef.current = engineApi.setView;
  const engineRef = useRef(engineApi.engine);
  engineRef.current = engineApi.engine;

  const stepDefaultsRef = useRef(stepDefaults);
  stepDefaultsRef.current = stepDefaults;
  const onPlayRef = useRef(onPlay);
  onPlayRef.current = onPlay;
  const onResetRef = useRef(onReset);
  onResetRef.current = onReset;
  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;
  const legendRef = useRef(legend);
  legendRef.current = legend;

  useEffect(() => {
    document.title = `${page.lab} · 粒子先生的地理小册`;
    visitPage(page);
    if (new URLSearchParams(window.location.search).get('theater') === '1') {
      engineApi.openTheater();
    }
    return () => {
      document.title = '粒子先生的地理小册';
    };
  }, [page]);

  const step = state.step;
  const resetSeq = state.resetSeq;
  useEffect(() => {
    const defaults = stepDefaultsRef.current?.(step);
    if (!defaults) return;
    const { view, ...rest } = defaults as Record<string, unknown> & { view?: unknown };
    if (Object.keys(rest).length > 0) patchRef.current(rest);
    // view 是引擎基础字段（不在 extra 里），单独走 setView 才能触发 3D 相机飞行
    if (typeof view === 'string' && view) setViewRef.current(view);
  }, [step, resetSeq]);

  const togglePlay = useCallback(() => {
    const handler = onPlayRef.current;
    if (handler) handler(engineRef.current.state.step);
    else engineRef.current.togglePlay?.();
  }, []);

  useEffect(() => {
    const onKey = () => togglePlay();
    window.addEventListener('lab-play', onKey);
    return () => window.removeEventListener('lab-play', onKey);
  }, [togglePlay]);

  const reset = useCallback(() => {
    engineRef.current.reset();
    setZoomOpen(false);
    setThinkOpen(false);
    onResetRef.current?.();
  }, []);

  const toggleTeacher = useCallback(() => {
    if (engineRef.current.state.teachVisible) engineRef.current.closeTeacher();
    else engineApi.showTeacher();
  }, [engineApi.showTeacher]);

  const merged = useMemo<LabEngine3DBridge<LabEngineState>>(() => {
    const extra = bridgeRef.current?.(engine) ?? {};
    return {
      ...engine,
      ...extra,
      get state() {
        return engine.state;
      },
    };
  }, [engine]);

  const displayState = useMemo<LabEngineState>(
    () => ({ ...state, legend: legendRef.current(state.step) }),
    [state],
  );

  return {
    page,
    steps,
    views,
    state,
    displayState,
    engine: merged,
    paused2d,
    zoomOpen,
    thinkOpen,
    setZoomOpen,
    setThinkOpen,
    patch,
    setStep: engineApi.setStep,
    setView: engineApi.setView,
    reset,
    openTheater: engineApi.openTheater,
    toggleTeacher,
    togglePlay,
  };
}

/** 书册外壳：2D 舞台 + 右页 + 教师抽屉 + 放大灯箱 + 3D 剧场 */
export function ChinaLabShell({
  rt,
  stage,
  notes,
  stageFooter,
}: {
  rt: ChinaLessonRuntime;
  stage: ReactNode;
  notes: ReactNode;
  stageFooter?: ReactNode;
}) {
  const { page, steps, state, displayState, engine } = rt;
  return (
    <>
      <LabBookLayout
        page={page}
        steps={steps}
        step={state.step}
        onStep={rt.setStep}
        onOpen3d={rt.openTheater}
        onReset={rt.reset}
        onTeach={rt.toggleTeacher}
        stage={stage}
        notes={notes}
        stageFooter={
          stageFooter ?? (
            <button type="button" className="zoom-btn" onClick={() => rt.setZoomOpen(true)} title="放大看图">
              放大
            </button>
          )
        }
      />
      <TeacherDrawer
        open={state.teachVisible}
        onClose={() => engine.closeTeacher()}
        page={page}
        steps={steps}
      />
      <MapZoomLightbox
        open={rt.zoomOpen}
        onClose={() => rt.setZoomOpen(false)}
        page={page}
        title={`${page.lab} · 实时矢量放大`}
        content={stage}
      />
      {state.full ? (
        <Theater3D
          page={page}
          steps={steps}
          views={rt.views}
          state={displayState}
          engine={engine}
          onStep={rt.setStep}
          onSetView={rt.setView}
          onReset={rt.reset}
          onClose={() => engine.finishClose()}
          onToggleTeacher={rt.toggleTeacher}
          onTogglePlay={rt.togglePlay}
        />
      ) : null}
    </>
  );
}

// ───────────────────────── 右页通用块 ─────────────────────────
export function NotesHead({
  steps,
  step,
  lead,
}: {
  steps: readonly string[];
  step: number;
  lead: string;
}) {
  return (
    <div className="n-head">
      <span className="n-step">
        知识点 <b>{step + 1}</b> / {steps.length}
      </span>
      <h2 className="n-sub">{steps[step]}</h2>
      <p className="n-lead">{lead}</p>
    </div>
  );
}

/** 右页主体：先放本课控制台 / 读数，再接教材知识点、想一想、随堂小测与翻页器 */
export function NotesBody({
  page,
  steps,
  step,
  onStep,
  thinkOpen,
  onToggleThink,
  thinkExtra,
  children,
}: {
  page: CatalogPage;
  steps: readonly string[];
  step: number;
  onStep: (step: number) => void;
  thinkOpen: boolean;
  onToggleThink: () => void;
  thinkExtra?: string;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="n-body">
        {children}
        <section className="points">
          <h4>教材知识点</h4>
          <ol>
            {page.points.map((point, index) => (
              <li key={point} className={index === step ? 'on' : undefined}>
                <i>{index + 1}</i>
                <span>{point}</span>
              </li>
            ))}
          </ol>
        </section>
        <section className="think">
          <button type="button" className="think-q" onClick={onToggleThink}>
            <span>
              <em>想一想</em>
              {page.hint}
            </span>
            <b>{thinkOpen ? '收起解析' : '看解析'}</b>
          </button>
          {thinkOpen ? (
            <div className="think-a">
              <p>{page.play}</p>
              {thinkExtra ? <p className="think-muted">{thinkExtra}</p> : null}
            </div>
          ) : null}
        </section>
        <InteractiveQuiz page={page} />
      </div>
      <div className="pager">
        <button type="button" disabled={step === 0} onClick={() => onStep(step - 1)}>
          ← 上一步
        </button>
        <span>
          {steps.map((_, index) => (
            <i key={index} className={index === step ? 'on' : undefined} />
          ))}
        </span>
        <button type="button" disabled={step === steps.length - 1} onClick={() => onStep(step + 1)}>
          下一步 →
        </button>
      </div>
    </>
  );
}

/** 简易读数条（控制台内） */
export function MiniBars({
  items,
  max,
  unit = '',
}: {
  items: ReadonlyArray<{ readonly label: string; readonly value: number; readonly color: string }>;
  max?: number;
  unit?: string;
}) {
  const top = max ?? Math.max(1, ...items.map((item) => item.value));
  return (
    <div className="cn8-bars">
      {items.map((item) => (
        <div className="cn8-bar" key={item.label}>
          <span>{item.label}</span>
          <i style={{ width: `${Math.max(2, (item.value / top) * 100)}%`, ['--c' as string]: item.color }} />
          <b>
            {item.value}
            {unit}
          </b>
        </div>
      ))}
    </div>
  );
}

export type StagePointerEvent = ReactPointerEvent<SVGSVGElement>;
