/**
 * 八年级下册 A 组 5 课（regions / north / northeast / loess / beijing）共用的 2D 辅助。
 *
 * - 只读复用 `src/labs/8a/_chinaShared.tsx`（投影、书册壳、右页通用块、cn8-* 样式）；
 * - 补充本组专用：区域投影、带裁切的区域图框、陆地图层、12 月胶囊、随堂小测、
 *   播放驱动（把 engine.play 变成 rAF 动画）以及与 3D 同口径的状态读取器。
 *
 * 仅被 `src/labs/8b/{regions,north,northeast,loess,beijing}.tsx` 引用。
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type SVGProps } from 'react';
import { geoConicEqualArea, type GeoPermissibleObjects, type GeoProjection } from 'd3-geo';
import { CHINA_ISLANDS, CHINA_MAIN, type LonLat } from '@/data/geo/chinaBase';
import type { LegendItem } from '@/contracts/scene3d';
import { isPageVisible } from '@/utils/pageVisible';
import {
  BLUE,
  CREAM,
  GOLD,
  GREEN,
  INK,
  LAND,
  PAPER,
  RED,
  SEA,
  SEA_DEEP,
  SOFT,
  STAGE_H,
  STAGE_W,
  ChinaLabShell,
  ChinaRaster,
  ChinaStage,
  Graticule,
  MiniBars,
  NotesBody,
  NotesHead,
  SouthSeaInset,
  StageHud,
  StageLegend,
  clamp,
  createChinaProjection,
  createInsetProjection,
  ensureChinaStyles,
  formatLat,
  formatLon,
  pointsToPath,
  pointerLonLat,
  round1,
  stagePoint,
  useChinaLesson,
  type RasterColor,
  type StageProj,
} from '../8a/_chinaShared';

export {
  BLUE,
  CREAM,
  GOLD,
  GREEN,
  INK,
  LAND,
  PAPER,
  RED,
  SEA,
  SEA_DEEP,
  SOFT,
  STAGE_H,
  STAGE_W,
  ChinaLabShell,
  ChinaRaster,
  ChinaStage,
  Graticule,
  MiniBars,
  NotesBody,
  NotesHead,
  SouthSeaInset,
  StageHud,
  StageLegend,
  clamp,
  createChinaProjection,
  createInsetProjection,
  ensureChinaStyles,
  formatLat,
  formatLon,
  pointsToPath,
  pointerLonLat,
  round1,
  stagePoint,
  useChinaLesson,
};
export type { RasterColor, StageProj, LonLat };

// ───────────────────────── 与 3D 同口径的状态读取器 ─────────────────────────
export function numOf(state: Record<string, unknown>, key: string, fallback: number): number {
  const value = state[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function strOf(state: Record<string, unknown>, key: string, fallback: string): string {
  const value = state[key];
  return typeof value === 'string' ? value : fallback;
}

export function boolOf(state: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const value = state[key];
  return typeof value === 'boolean' ? value : fallback;
}

// ───────────────────────── 样式注入（本组专用 cn8b-*） ─────────────────────────
const STYLE_ID = 'cn8b-stage-style';

const CSS = `
.cn8b-months{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px}
.cn8b-months button{padding:3px 0;border:1px solid var(--paper-edge);border-radius:6px;background:var(--surface);font-family:var(--sans);font-size:10.5px;line-height:1.3;color:var(--ink);cursor:pointer}
.cn8b-months button:hover{border-color:var(--line)}
.cn8b-months button.on{background:var(--ink);color:#fffdf6;border-color:var(--ink)}
.cn8b-cal{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:2px}
.cn8b-cal i{display:block;height:24px;border-radius:4px;background:var(--c,#e6d7ae);font-style:normal;font-family:var(--sans);font-size:9px;line-height:24px;text-align:center;color:#2f261e;opacity:.55}
.cn8b-cal i.on{opacity:1;outline:2px solid #b23a38;outline-offset:1px;font-weight:600}
.cn8b-panel{margin-top:6px;padding:8px 10px;border:1px solid var(--paper-edge);border-radius:8px;background:color-mix(in srgb,var(--surface) 92%,transparent)}
.cn8b-panel>h5{margin:0 0 4px;font-family:var(--sans);font-size:11px;color:var(--ink)}
.cn8b-hint{margin:4px 0 0;font-family:var(--sans);font-size:10.5px;line-height:1.5;color:var(--soft)}
.cn8b-split{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px}
.cn8b-tag{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:999px;background:var(--alt);font-family:var(--sans);font-size:10px;color:var(--soft)}
.cn8b-tag b{color:var(--ink);font-weight:600}
.cn8b-svg{display:block;width:100%;height:auto;border-radius:6px;background:rgba(255,253,246,.55)}
.cn8b-legend-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--c,#2f261e)}
.cn8b-rows{display:grid;gap:3px}
.cn8b-row{display:grid;grid-template-columns:96px 1fr 1fr;gap:6px;align-items:baseline;font-family:var(--sans);font-size:10.5px;line-height:1.45;color:var(--soft)}
.cn8b-row b{color:var(--ink);font-weight:600}
.cn8b-row>span:first-child{color:var(--ink);font-weight:600}
.mz-paper.is-custom .cn8b-panel{display:none}
`;

export function ensureChina8bStyles(): void {
  ensureChinaStyles();
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

ensureChina8bStyles();

// ───────────────────────── 区域投影 ─────────────────────────
export interface RegionBounds {
  readonly lon0: number;
  readonly lon1: number;
  readonly lat0: number;
  readonly lat1: number;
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

/** 区域图投影：等积圆锥，中央经线取区域中心，fitExtent 到经纬度框 */
export function createRegionProjection(
  bounds: RegionBounds,
  width: number = STAGE_W,
  height: number = STAGE_H,
  pad = 14,
): StageProj {
  const centerLon = (bounds.lon0 + bounds.lon1) / 2;
  const centerLat = (bounds.lat0 + bounds.lat1) / 2;
  const projection = geoConicEqualArea()
    .rotate([-centerLon, 0])
    .center([0, centerLat])
    .parallels([Math.max(5, centerLat - 6), Math.min(60, centerLat + 6)])
    .fitExtent(
      [
        [pad, pad],
        [width - pad, height - pad],
      ],
      toFeature([
        [bounds.lon0, bounds.lat0],
        [bounds.lon1, bounds.lat0],
        [bounds.lon1, bounds.lat1],
        [bounds.lon0, bounds.lat1],
      ]),
    );
  return makeProj(projection, width, height);
}

// ───────────────────────── 区域图框 ─────────────────────────
export function RegionMapFrame({
  width = STAGE_W,
  height = STAGE_H,
  raster,
  children,
  svgProps,
  label = '区域地图',
}: {
  width?: number;
  height?: number;
  raster?: ReactNode;
  children: ReactNode;
  svgProps?: SVGProps<SVGSVGElement>;
  label?: string;
}) {
  const auto = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `cn8b-clip-${auto}`;
  const { className: svgClassName, ...restSvgProps }: SVGProps<SVGSVGElement> = svgProps ?? {};
  const draggable = Boolean(restSvgProps.onPointerDown || restSvgProps.onPointerMove || restSvgProps.onTouchStart);
  return (
    <div className="cn8-map" style={{ aspectRatio: `${width} / ${height}` }}>
      {raster}
      <svg
        className={`cn8-svg${draggable ? ' cn8-drag' : ''}${svgClassName ? ` ${svgClassName}` : ''}`}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={label}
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

/** 陆地轮廓（大陆 + 台湾 / 海南 / 南海诸岛） */
export function LandLayer({
  proj,
  fill = LAND,
  stroke = '#5a4630',
  strokeWidth = 1,
  showIslands = true,
  opacity = 1,
}: {
  proj: StageProj;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  showIslands?: boolean;
  opacity?: number;
}) {
  const mainland = pointsToPath(proj, CHINA_MAIN, true);
  return (
    <g opacity={opacity} pointerEvents="none">
      <path d={mainland} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      {showIslands
        ? CHINA_ISLANDS.map((ring, index) => (
            <path key={index} d={pointsToPath(proj, ring, true)} fill={fill} stroke={stroke} strokeWidth={strokeWidth * 0.8} />
          ))
        : null}
    </g>
  );
}

/** 折线图层（河流 / 界线 / 管线） */
export function PathLayer({
  proj,
  path,
  color,
  width = 2,
  dash,
  opacity = 1,
  onClick,
}: {
  proj: StageProj;
  path: ReadonlyArray<LonLat>;
  color: string;
  width?: number;
  dash?: string;
  opacity?: number;
  onClick?: () => void;
}) {
  const d = pointsToPath(proj, path);
  if (!d) return null;
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={dash}
      opacity={opacity}
      style={onClick ? { cursor: 'pointer' } : undefined}
      onClick={onClick}
    />
  );
}

/** 点标注（城市 / 地标） */
export function DotLabel({
  at,
  label,
  color = RED,
  r = 4,
  onClick,
  active,
  fontSize = 10.5,
  anchor = 'start',
}: {
  at: readonly [number, number] | null;
  label: string;
  color?: string;
  r?: number;
  onClick?: () => void;
  active?: boolean;
  fontSize?: number;
  anchor?: 'start' | 'middle' | 'end';
}) {
  if (!at) return null;
  return (
    <g
      style={{ cursor: onClick ? 'pointer' : undefined }}
      onClick={onClick}
      opacity={active === false ? 0.35 : 1}
    >
      <circle cx={at[0]} cy={at[1]} r={active ? r + 1.5 : r} fill={color} stroke="#fffdf6" strokeWidth={1.1} />
      <text
        x={at[0] + (anchor === 'start' ? 7 : 0)}
        y={at[1] + (anchor === 'middle' ? -8 : 4)}
        fontSize={fontSize}
        textAnchor={anchor}
        fill={INK}
        className="cn8-label"
      >
        {label}
      </text>
    </g>
  );
}

// ───────────────────────── 播放驱动 ─────────────────────────
/** engine.play 为真时按 rAF 驱动动画；回调内应直接 patch 状态（3D 同步读取） */
export function usePlayDriver(active: boolean, tick: (dtSeconds: number) => void): void {
  const ref = useRef(tick);
  ref.current = tick;
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      if (!isPageVisible()) {
        last = now;
        raf = requestAnimationFrame(loop);
        return;
      }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      ref.current(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}

// ───────────────────────── 小组件 ─────────────────────────
/** 12 个月胶囊（step 0 为「1 月」） */
export function MonthPills({ value, onChange }: { value: number; onChange: (month: number) => void }) {
  return (
    <div className="cn8b-months">
      {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
        <button key={month} type="button" className={month === value ? 'on' : undefined} onClick={() => onChange(month)}>
          {month}月
        </button>
      ))}
    </div>
  );
}

/** 12 格农事历色带 */
export function MonthStrip({
  value,
  colors,
  onSelect,
}: {
  value: number;
  colors: readonly string[];
  onSelect?: (month: number) => void;
}) {
  return (
    <div className="cn8b-cal">
      {colors.map((color, index) => (
        <i
          key={index}
          className={index + 1 === value ? 'on' : undefined}
          style={{ ['--c' as string]: color, cursor: onSelect ? 'pointer' : undefined }}
          onClick={onSelect ? () => onSelect(index + 1) : undefined}
        >
          {index + 1}
        </i>
      ))}
    </div>
  );
}

/** 随堂小测（单选 + 解析） */
export function QuizBlock({
  index,
  total,
  question,
  options,
  answer,
  why,
  onNext,
}: {
  index: number;
  total: number;
  question: string;
  options: readonly string[];
  answer: string;
  why: string;
  onNext?: () => void;
}) {
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => {
    setPick(null);
  }, [index, question]);
  return (
    <div className="cn8-quiz">
      <p className="cn8-quiz-q">
        第 {index + 1} / {total} 题：{question}
      </p>
      <div className="cn8-quiz-opts">
        {options.map((option) => {
          const picked = pick === option;
          const correct = option === answer;
          const cls = pick === null ? '' : correct ? ' ok' : picked ? ' no' : '';
          return (
            <button key={option} type="button" className={`cn8-btn${cls}`} onClick={() => setPick(option)}>
              {option}
            </button>
          );
        })}
      </div>
      {pick !== null ? (
        <p className="cn8-quiz-fb">
          {pick === answer ? `答对了：${why}` : `正确答案：${answer}。${why}`}
        </p>
      ) : null}
      {onNext ? (
        <div className="cn8-tools">
          <button type="button" className="cn8-btn" onClick={onNext}>
            下一题 →
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** 面板：纸面卡片容器 */
export function Panel({
  title,
  children,
  style,
}: {
  title?: string;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div className="cn8b-panel" style={style}>
      {title ? <h5>{title}</h5> : null}
      {children}
    </div>
  );
}

export function LegendChips({ items }: { items: ReadonlyArray<LegendItem> }) {
  return (
    <div className="cn8-tools">
      {items.map(([label, color, kind]) => (
        <span className="cn8b-tag" key={`${label}-${color}`}>
          <i
            className={kind === 'dot' ? 'cn8b-legend-dot' : undefined}
            style={{
              ['--c' as string]: color,
              display: 'inline-block',
              width: kind === 'dot' ? 8 : 14,
              height: kind === 'dot' ? 8 : 3,
              borderRadius: 2,
              background: color,
            }}
          />
          {label}
        </span>
      ))}
    </div>
  );
}
