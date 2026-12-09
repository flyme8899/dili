/**
 * Batch C（water / transport / ricewheat / industry / typhoon）专用 2D 中国底图与通用交互辅助。
 *
 * - 投影：d3-geo 等积圆锥（Albers）投影，适配中国大陆 + 台湾 + 海南；
 * - 南海诸岛附图：独立小投影 + 断续线 + 岛礁注记；
 * - 线路流向动画、台风涡旋、图表与通用书册外壳（LabBookLayout + Theater3D + 教师抽屉 + 放大镜）。
 *
 * 严禁与 A/B 组的 `_chinaShared.tsx` / `_chinaSharedB.tsx` 互相引用，本文件完全自包含。
 */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { geoConicEqualArea, geoGraticule, geoPath, type GeoProjection } from 'd3-geo';
import type { LabEngine3DBridge, TheaterViewOption } from '@/contracts/scene3d';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { Theater3D } from '@/components/lab/Theater3D';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import type { CatalogPage } from '@/data/catalog';
import {
  CHINA_ISLANDS,
  CHINA_MAINLAND,
  NEIGHBOR_LAND,
  NINE_DASH_LINE,
  SOUTH_CHINA_SEA_ISLANDS,
  pathPoint,
  type LonLat,
} from '@/data/geo/chinaEconomy';
import type { LabEngineState } from '../shared/useLabEngine';
import { isPageVisible } from '@/utils/pageVisible';

/* ───────────────────────── 基础常量 ───────────────────────── */

export const VIEW_W = 900;
export const VIEW_H = 660;

export const INK = '#2f261e';
export const SOFT = '#6f6150';
export const PAPER = '#fbf7ec';
export const SURFACE = '#fffdf6';
export const RED = '#b23a38';
export const GOLD = '#e5b45a';
export const AMBER = '#c06f17';
export const BLUE = '#2b67a3';
export const GREEN = '#3d7a4f';
export const SEA = '#cfe0e6';
export const SEA_DEEP = '#b9d2dc';
export const LAND = '#f4ecd8';
export const NEIGHBOR = '#ece4d2';

const HAND_FONT = '"LXGW WenKai Screen", "Kaiti SC", "STKaiti", "KaiTi", cursive';
const SONG_FONT = '"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif';

const round1 = (value: number): number => Math.round(value * 10) / 10;

const closeRing = (ring: readonly LonLat[]): number[][] => {
  const coords = ring.map(([lon, lat]) => [lon, lat] as number[]);
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) coords.push([first[0], first[1]]);
  return coords;
};

const chinaFeature = {
  type: 'MultiPolygon' as const,
  coordinates: [[closeRing(CHINA_MAINLAND)], ...CHINA_ISLANDS.map((ring) => [closeRing(ring)])],
};

const neighborFeature = {
  type: 'MultiPolygon' as const,
  coordinates: NEIGHBOR_LAND.map((ring) => [closeRing(ring)]),
};

/* ───────────────────────── 投影 ───────────────────────── */

export interface ChinaProjection {
  readonly projection: GeoProjection;
  readonly width: number;
  readonly height: number;
  /** 经纬度 → SVG 坐标 */
  readonly xy: (lon: number, lat: number) => readonly [number, number];
  /** SVG 坐标 → 经纬度 */
  readonly lonlat: (x: number, y: number) => LonLat;
  /** 折线 → SVG path d */
  readonly line: (pts: readonly LonLat[]) => string;
  readonly mainlandPath: string;
  readonly islandsPath: string;
  readonly neighborPath: string;
  readonly graticulePath: string;
  /** 主图可用矩形（避开右下角南海附图） */
  readonly frame: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
}

export function createChinaProjection(width = VIEW_W, height = VIEW_H): ChinaProjection {
  const insetW = 132;
  const insetH = 176;
  const frame = { x0: 16, y0: 16, x1: width - insetW - 24, y1: height - 18 };
  const projection = geoConicEqualArea()
    .rotate([-104, 0])
    .parallels([25, 47])
    .fitExtent(
      [
        [frame.x0, frame.y0],
        [frame.x1, frame.y1],
      ],
      chinaFeature as never,
    );
  const scale = projection.scale();
  const translate = projection.translate();
  if (!Number.isFinite(scale) || !Number.isFinite(translate[0]) || !Number.isFinite(translate[1])) {
    projection.scale(1).translate([(frame.x0 + frame.x1) / 2, (frame.y0 + frame.y1) / 2]);
  }
  const path = geoPath(projection);
  const xy = (lon: number, lat: number): readonly [number, number] => {
    const p = projection([lon, lat]);
    return p && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? ([p[0], p[1]] as const) : ([0, 0] as const);
  };
  const lonlat = (x: number, y: number): LonLat => {
    const p = projection.invert?.([x, y]);
    return p && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? [round1(p[0]), round1(p[1])] : [104, 35];
  };
  const line = (pts: readonly LonLat[]): string =>
    pts
      .map(([lon, lat], index) => {
        const [x, y] = xy(lon, lat);
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  const graticule = geoGraticule().step([10, 10]).extent([
    [60, 10],
    [150, 60],
  ])();
  return {
    projection,
    width,
    height,
    xy,
    lonlat,
    line,
    mainlandPath: path(chinaFeature as never) ?? '',
    islandsPath: path({ type: 'MultiPolygon', coordinates: CHINA_ISLANDS.map((ring) => [closeRing(ring)]) } as never) ?? '',
    neighborPath: path(neighborFeature as never) ?? '',
    graticulePath: path(graticule as never) ?? '',
    frame,
  };
}

export function useChinaProjection(): ChinaProjection {
  return useMemo(() => createChinaProjection(), []);
}

/* ───────────────────────── 动画时钟 ───────────────────────── */

/** rAF 驱动的动画时钟（秒）；paused 或标签页隐藏时停止推进，避免 3D 剧场打开或后台继续重绘 */
export function useClock(paused = false, fps = 20): number {
  const [t, setT] = useState(0);
  const frame = useRef(0);
  useEffect(() => {
    if (paused) return undefined;
    let raf = 0;
    let start = performance.now();
    const tick = (now: number) => {
      if (!isPageVisible()) {
        start = now;
        raf = requestAnimationFrame(tick);
        return;
      }
      if (now - start >= 1000 / fps) {
        start = now;
        frame.current += 1;
        setT((value) => value + 1 / fps);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, fps]);
  return t;
}

/* ───────────────────────── 舞台 SVG ───────────────────────── */

export interface ChinaStageProps {
  readonly proj: ChinaProjection;
  readonly children?: ReactNode;
  readonly paused?: boolean;
  readonly onPick?: (lon: number, lat: number, event: ReactPointerEvent<SVGSVGElement>) => void;
  readonly showGraticule?: boolean;
  readonly showInset?: boolean;
  readonly seaTint?: string;
  readonly landTint?: string;
  readonly className?: string;
}

export function ChinaStage({
  proj,
  children,
  paused = false,
  onPick,
  showGraticule = true,
  showInset = true,
  seaTint = SEA,
  landTint = LAND,
  className,
}: ChinaStageProps) {
  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!onPick) return;
    const svg = event.currentTarget;
    const rect = svg.getBoundingClientRect();
    const scaleX = proj.width / Math.max(1, rect.width);
    const scaleY = proj.height / Math.max(1, rect.height);
    const x = (event.clientX - rect.left) * scaleX;
    const y = (event.clientY - rect.top) * scaleY;
    const [lon, lat] = proj.lonlat(x, y);
    onPick(lon, lat, event);
  };

  return (
    <div className={`cn8c-stage${paused ? ' is-paused' : ''}${className ? ` ${className}` : ''}`}>
      <svg
        className="cn8c-svg"
        viewBox={`0 0 ${proj.width} ${proj.height}`}
        role="img"
        aria-label="中国地图"
        onPointerDown={handlePointerDown}
      >
        <defs>
          <linearGradient id="cn8c-sea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={seaTint} />
            <stop offset="1" stopColor={SEA_DEEP} />
          </linearGradient>
          <filter id="cn8c-soft" x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="2.4" />
          </filter>
          <clipPath id="cn8c-stage-clip">
            <rect x="0" y="0" width={proj.width} height={proj.height} rx="6" />
          </clipPath>
        </defs>
        <g clipPath="url(#cn8c-stage-clip)">
          <rect x="0" y="0" width={proj.width} height={proj.height} fill="url(#cn8c-sea)" />
          <path d={proj.neighborPath} fill={NEIGHBOR} stroke="#d8cdb6" strokeWidth="0.6" />
          {showGraticule ? (
            <path d={proj.graticulePath} fill="none" stroke="#8aa8b8" strokeWidth="0.5" strokeDasharray="3 5" opacity="0.55" />
          ) : null}
          <path d={proj.mainlandPath} fill={landTint} stroke="#6f6150" strokeWidth="1.1" strokeLinejoin="round" />
          <path d={proj.islandsPath} fill={landTint} stroke="#6f6150" strokeWidth="0.9" strokeLinejoin="round" />
          {/* 附图放在教学图层之前，避免铁路/航线/台风路径被小图遮挡 */}
          {showInset ? <SouthChinaSeaInset proj={proj} /> : null}
          {children}
        </g>
        <Compass x={proj.frame.x1 - 26} y={proj.frame.y0 + 26} />
      </svg>
    </div>
  );
}

/** 南海诸岛附图 */
export function SouthChinaSeaInset({ proj }: { proj: ChinaProjection }) {
  const insetW = 132;
  const insetH = 176;
  const x = proj.width - insetW - 14;
  const y = proj.height - insetH - 14;
  const insetProjection = useMemo(() => {
    const box = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [105, 3],
          [123, 3],
          [123, 23],
          [105, 23],
          [105, 3],
        ],
      ],
    };
    const insetProjection = geoConicEqualArea()
      .rotate([-114, 0])
      .parallels([8, 18])
      .fitExtent(
        [
          [x + 8, y + 20],
          [x + insetW - 8, y + insetH - 8],
        ],
        box as never,
      );
    if (
      !Number.isFinite(insetProjection.scale()) ||
      !Number.isFinite(insetProjection.translate()[0]) ||
      !Number.isFinite(insetProjection.translate()[1])
    ) {
      insetProjection.scale(1).translate([x + insetW / 2, y + insetH / 2]);
    }
    return insetProjection;
  }, [x, y]);
  const path = useMemo(() => geoPath(insetProjection), [insetProjection]);
  const china = useMemo(() => path(chinaFeature as never) ?? '', [path]);
  const neighbor = useMemo(() => path(neighborFeature as never) ?? '', [path]);
  const pt = (lon: number, lat: number): readonly [number, number] => {
    const p = insetProjection([lon, lat]);
    return p && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? ([p[0], p[1]] as const) : ([x, y] as const);
  };
  return (
    <g className="cn8c-inset">
      <clipPath id="cn8c-inset-clip">
        <rect x={x} y={y} width={insetW} height={insetH} rx="6" />
      </clipPath>
      <rect x={x} y={y} width={insetW} height={insetH} rx="6" fill="#d6e6ec" stroke="#6f6150" strokeWidth="1" />
      <g clipPath="url(#cn8c-inset-clip)">
        <path d={neighbor} fill={NEIGHBOR} stroke="#d8cdb6" strokeWidth="0.5" />
        <path d={china} fill={LAND} stroke="#6f6150" strokeWidth="0.8" />
        {NINE_DASH_LINE.map(([a, b], index) => {
          const [ax, ay] = pt(a[0], a[1]);
          const [bx, by] = pt(b[0], b[1]);
          return (
            <line
              key={index}
              x1={ax}
              y1={ay}
              x2={bx}
              y2={by}
              stroke="#8a4f3a"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          );
        })}
        {SOUTH_CHINA_SEA_ISLANDS.map((island) => {
          const [px, py] = pt(island.lon, island.lat);
          return (
            <g key={island.key}>
              <circle cx={px} cy={py} r="2" fill="#b23a38" />
              <text x={px + 4} y={py + 3} fontSize="7" fill={INK} fontFamily={SONG_FONT}>
                {island.name}
              </text>
            </g>
          );
        })}
      </g>
      <rect x={x} y={y} width={insetW} height={insetH} rx="6" fill="none" stroke="#6f6150" strokeWidth="1" />
      <text x={x + insetW / 2} y={y + 13} textAnchor="middle" fontSize="9" fill={INK} fontFamily={SONG_FONT}>
        南海诸岛
      </text>
    </g>
  );
}

export function Compass({ x, y }: { x: number; y: number }) {
  return (
    <g className="cn8c-compass" transform={`translate(${x}, ${y})`}>
      <circle r="13" fill={SURFACE} stroke={SOFT} strokeWidth="0.8" opacity="0.9" />
      <path d="M0,-10 L3.4,2 L0,-0.6 L-3.4,2 Z" fill={RED} />
      <path d="M0,10 L3.4,-2 L0,0.6 L-3.4,-2 Z" fill={SOFT} opacity="0.7" />
      <text x="0" y="-14" textAnchor="middle" fontSize="8" fill={INK} fontFamily={SONG_FONT}>
        北
      </text>
    </g>
  );
}

/* ───────────────────────── 线路与标注 ───────────────────────── */

export interface LineProps {
  readonly proj: ChinaProjection;
  readonly path: readonly LonLat[];
  readonly color: string;
  readonly width?: number;
  readonly dash?: string;
  /** 流向动画（true 时沿路径方向流动） */
  readonly flow?: boolean;
  readonly opacity?: number;
  readonly glow?: boolean;
  readonly onClick?: () => void;
  readonly className?: string;
}

export function MapLine({ proj, path, color, width = 2, dash, flow, opacity = 1, glow, onClick, className }: LineProps) {
  const d = useMemo(() => proj.line(path), [proj, path]);
  return (
    <g className={className} onClick={onClick} style={onClick ? { cursor: 'pointer' } : undefined}>
      {glow ? <path d={d} fill="none" stroke={color} strokeWidth={width * 2.6} opacity={0.22} strokeLinecap="round" /> : null}
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={dash}
        opacity={opacity}
        className={flow ? 'cn8c-flow' : undefined}
      />
    </g>
  );
}

/** 沿路径移动的小圆点（t 为 0–1 的进度，可循环） */
export function FlowDots({
  proj,
  path,
  t,
  count = 4,
  color = '#ffffff',
  stroke = '#2b67a3',
  r = 3,
  opacity = 1,
}: {
  proj: ChinaProjection;
  path: readonly LonLat[];
  t: number;
  count?: number;
  color?: string;
  stroke?: string;
  r?: number;
  opacity?: number;
}) {
  const dots = [];
  for (let i = 0; i < count; i += 1) {
    const u = (((t + i / count) % 1) + 1) % 1;
    const [lon, lat] = pathPoint(path, u);
    const [x, y] = proj.xy(lon, lat);
    dots.push(<circle key={i} cx={x} cy={y} r={r} fill={color} stroke={stroke} strokeWidth="1" opacity={opacity} />);
  }
  return <g className="cn8c-dots">{dots}</g>;
}

export interface MapLabelProps {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly color?: string;
  readonly size?: number;
  readonly anchor?: 'start' | 'middle' | 'end';
  readonly dot?: string;
  readonly dx?: number;
  readonly dy?: number;
  readonly weight?: number;
  readonly opacity?: number;
}

export function MapLabel({ x, y, text, color = INK, size = 11, anchor = 'start', dot, dx = 0, dy = 0, weight = 500, opacity = 1 }: MapLabelProps) {
  return (
    <g className="cn8c-label" transform={`translate(${x + dx}, ${y + dy})`} opacity={opacity}>
      {dot ? <circle cx={0} cy={-size * 0.32} r={Math.max(2, size * 0.22)} fill={dot} stroke="#fff" strokeWidth="0.6" /> : null}
      <text
        x={dot ? size * 0.45 : 0}
        y={0}
        textAnchor={anchor}
        fontSize={size}
        fontWeight={weight}
        fill={color}
        fontFamily={SONG_FONT}
        stroke="#fbf7ec"
        strokeWidth="2.4"
        paintOrder="stroke"
      >
        {text}
      </text>
    </g>
  );
}

/** 经纬度点标注 */
export function PointLabel({
  proj,
  lon,
  lat,
  text,
  color,
  size,
  dot,
  dy = -6,
  dx = 0,
  anchor = 'middle',
  onClick,
  active,
}: {
  proj: ChinaProjection;
  lon: number;
  lat: number;
  text: string;
  color?: string;
  size?: number;
  dot?: string;
  dy?: number;
  dx?: number;
  anchor?: 'start' | 'middle' | 'end';
  onClick?: () => void;
  active?: boolean;
}) {
  const [x, y] = proj.xy(lon, lat);
  return (
    <g onClick={onClick} style={onClick ? { cursor: 'pointer' } : undefined}>
      <circle
        cx={x}
        cy={y}
        r={active ? 5.2 : 3.6}
        fill={dot ?? color ?? INK}
        stroke="#fff"
        strokeWidth={active ? 1.6 : 1}
      />
      <MapLabel x={x} y={y} text={text} color={color} size={size} anchor={anchor} dx={dx} dy={dy} weight={active ? 700 : 500} />
    </g>
  );
}

/* ───────────────────────── 台风涡旋 ───────────────────────── */

export function TyphoonVortex({
  x,
  y,
  radius,
  strength,
  spin = true,
}: {
  x: number;
  y: number;
  radius: number;
  strength: number;
  spin?: boolean;
}) {
  const arms = [0, 1, 2];
  const armPath = (index: number): string => {
    const pts: string[] = [];
    for (let i = 0; i <= 30; i += 1) {
      const t = i / 30;
      const ang = index * ((Math.PI * 2) / 3) + t * Math.PI * 2.1;
      const r = radius * (0.18 + t * 0.82);
      pts.push(`${i === 0 ? 'M' : 'L'}${(Math.cos(ang) * r).toFixed(1)},${(Math.sin(ang) * r * 0.92).toFixed(1)}`);
    }
    return pts.join(' ');
  };
  return (
    <g transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)})`}>
      <circle r={radius * 1.05} fill="#ffffff" opacity={0.18 + strength * 0.14} filter="url(#cn8c-soft)" />
      <g className={spin ? 'cn8c-rot' : undefined}>
        {arms.map((index) => (
          <path
            key={index}
            d={armPath(index)}
            fill="none"
            stroke="#f4f8fb"
            strokeWidth={Math.max(2, radius * 0.16)}
            strokeLinecap="round"
            opacity={0.5 + strength * 0.35}
          />
        ))}
        {arms.map((index) => (
          <path
            key={`in-${index}`}
            d={armPath(index)}
            fill="none"
            stroke="#8fb4cc"
            strokeWidth={Math.max(1, radius * 0.07)}
            strokeLinecap="round"
            opacity={0.45 + strength * 0.3}
          />
        ))}
      </g>
      <circle r={radius * 0.2} fill="#7fa8c4" opacity="0.75" />
      <circle r={radius * 0.09} fill="#e8f2f8" />
    </g>
  );
}

/* ───────────────────────── 小图表 ───────────────────────── */

export interface BarDatum {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly color?: string;
  readonly note?: string;
}

/** 横向条形图（HTML） */
export function BarList({
  data,
  max,
  unit = '',
  highlight,
  onSelect,
}: {
  data: readonly BarDatum[];
  max?: number;
  unit?: string;
  highlight?: string;
  onSelect?: (key: string) => void;
}) {
  const top = max ?? Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="cn8c-bars">
      {data.map((item) => (
        <button
          key={item.key}
          type="button"
          className={`cn8c-bar${highlight === item.key ? ' on' : ''}`}
          onClick={onSelect ? () => onSelect(item.key) : undefined}
          disabled={!onSelect}
        >
          <span className="cn8c-bar-name">{item.label}</span>
          <i style={{ width: `${Math.max(2, (item.value / top) * 100)}%`, background: item.color ?? BLUE }} />
          <b>
            {item.value}
            {unit}
          </b>
          {item.note ? <small>{item.note}</small> : null}
        </button>
      ))}
    </div>
  );
}

/** 折线 / 柱状小图（SVG） */
export function SparkChart({
  data,
  width = 300,
  height = 120,
  color = BLUE,
  unit = '',
  highlightIndex,
  type = 'line',
  onSelect,
}: {
  data: readonly { readonly label: string; readonly value: number }[];
  width?: number;
  height?: number;
  color?: string;
  unit?: string;
  highlightIndex?: number;
  type?: 'line' | 'bar';
  onSelect?: (index: number) => void;
}) {
  const pad = 22;
  const max = Math.max(...data.map((d) => d.value), 1);
  const min = type === 'line' ? Math.min(...data.map((d) => d.value), 0) : 0;
  const span = Math.max(1, max - min);
  const stepX = data.length > 1 ? (width - pad * 2) / (data.length - 1) : 0;
  const yOf = (value: number): number => height - pad - ((value - min) / span) * (height - pad * 2);
  const points = data.map((item, index) => [pad + index * stepX, yOf(item.value)] as const);
  const d = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg className="cn8c-spark" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="统计图">
      <line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} stroke={SOFT} strokeWidth="0.8" />
      {type === 'line' ? <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" /> : null}
      {data.map((item, index) => {
        const [x, y] = points[index];
        const on = highlightIndex === index;
        return (
          <g key={item.label} onClick={onSelect ? () => onSelect(index) : undefined} style={onSelect ? { cursor: 'pointer' } : undefined}>
            {type === 'bar' ? (
              <rect
                x={x - Math.max(3, stepX * 0.3)}
                y={y}
                width={Math.max(6, stepX * 0.6)}
                height={height - pad - y}
                fill={color}
                opacity={on ? 1 : 0.55}
                rx="2"
              />
            ) : (
              <circle cx={x} cy={y} r={on ? 4 : 2.4} fill={on ? RED : color} />
            )}
            {index % Math.ceil(data.length / 6) === 0 ? (
              <text x={x} y={height - 6} textAnchor="middle" fontSize="8" fill={SOFT} fontFamily={SONG_FONT}>
                {item.label}
              </text>
            ) : null}
            {on ? (
              <text x={x} y={y - 6} textAnchor="middle" fontSize="9" fill={RED} fontFamily={SONG_FONT}>
                {item.value}
                {unit}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

/* ───────────────────────── 通用书册外壳 ───────────────────────── */

interface ChinaLabFrameProps {
  readonly page: CatalogPage;
  readonly steps: readonly string[];
  readonly views: readonly TheaterViewOption[];
  readonly state: LabEngineState;
  /** 传给 Theater3D 的状态（可覆盖 legend） */
  readonly displayState?: LabEngineState;
  readonly engine: LabEngine3DBridge<LabEngineState>;
  readonly step: number;
  readonly onStep: (index: number) => void;
  readonly onOpen3d: () => void;
  readonly onReset: () => void;
  readonly onTeach: () => void;
  readonly onTogglePlay: () => void;
  readonly teacherOpen: boolean;
  readonly stage: ReactNode;
  readonly notes: ReactNode;
  readonly zoomOpen: boolean;
  readonly onZoom: (open: boolean) => void;
  readonly zoomTitle?: string;
}

export function ChinaLabFrame({
  page,
  steps,
  views,
  state,
  displayState,
  engine,
  step,
  onStep,
  onOpen3d,
  onReset,
  onTeach,
  onTogglePlay,
  teacherOpen,
  stage,
  notes,
  zoomOpen,
  onZoom,
  zoomTitle,
}: ChinaLabFrameProps) {
  return (
    <>
      <Cn8Styles />
      <LabBookLayout
        page={page}
        steps={steps}
        step={step}
        onStep={onStep}
        onOpen3d={onOpen3d}
        onReset={onReset}
        onTeach={onTeach}
        stage={stage}
        notes={notes}
        stageFooter={
          <button type="button" className="zoom-btn" onClick={() => onZoom(true)} title="放大看图">
            放大
          </button>
        }
      />
      <TeacherDrawer open={teacherOpen} onClose={() => engine.closeTeacher()} page={page} steps={steps} />
      <MapZoomLightbox
        open={zoomOpen}
        onClose={() => onZoom(false)}
        page={page}
        title={zoomTitle ?? `${page.lab} · 实时矢量放大`}
        content={stage}
      />
      {state.full ? (
        <Theater3D
          page={page}
          steps={steps}
          views={views}
          state={displayState ?? state}
          engine={engine}
          onStep={onStep}
          onSetView={engine.setView}
          onReset={onReset}
          onClose={() => engine.finishClose()}
          onToggleTeacher={onTeach}
          onTogglePlay={onTogglePlay}
        />
      ) : null}
    </>
  );
}

/* ───────────────────────── 通用小部件 ───────────────────────── */

export function NoteBox({ title, children, tone }: { title?: string; children: ReactNode; tone?: 'info' | 'warn' | 'ok' }) {
  return (
    <div className={`cn8c-note${tone ? ` ${tone}` : ''}`}>
      {title ? <b className="cn8c-note-title">{title}</b> : null}
      {children}
    </div>
  );
}

export function KeyValue({ items }: { items: readonly (readonly [string, string])[] }) {
  return (
    <dl className="cn8c-kv">
      {items.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ───────────────────────── 样式 ───────────────────────── */

const STYLE_ID = 'cn8c-shared-style';
const CSS = `
.cn8c-stage { position: relative; width: 100%; overflow: hidden; }
.cn8c-svg { display: block; width: 100%; height: auto; overflow: hidden; touch-action: manipulation; user-select: none; }
.cn8c-stage.is-paused .cn8c-svg * { animation-play-state: paused !important; }
.cn8c-flow { stroke-dasharray: 9 7; animation: cn8c-dash 1.1s linear infinite; }
@keyframes cn8c-dash { to { stroke-dashoffset: -16; } }
.cn8c-rot { animation: cn8c-rot 5.5s linear infinite; transform-box: fill-box; transform-origin: center; }
@keyframes cn8c-rot { to { transform: rotate(-360deg); } }
.cn8c-pulse { animation: cn8c-pulse 2.4s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
@keyframes cn8c-pulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 0.9; } }
.cn8c-bars { display: grid; gap: 5px; }
.cn8c-bar { display: grid; grid-template-columns: 76px 1fr 62px; align-items: center; gap: 8px; width: 100%; padding: 4px 6px; border: 1px solid transparent; border-radius: 6px; background: transparent; font: inherit; color: inherit; text-align: left; cursor: pointer; }
.cn8c-bar:disabled { cursor: default; opacity: 1; color: inherit; }
.cn8c-bar.on { border-color: var(--blue, #2b67a3); background: rgba(43, 103, 163, 0.08); }
.cn8c-bar-name { font-size: 12px; }
.cn8c-bar i { display: block; height: 9px; border-radius: 5px; min-width: 3px; }
.cn8c-bar b { font-size: 12px; text-align: right; font-variant-numeric: tabular-nums; }
.cn8c-bar small { grid-column: 1 / -1; font-size: 11px; color: var(--soft, #6f6150); }
.cn8c-spark { display: block; width: 100%; height: auto; }
.cn8c-note { margin: 8px 0; padding: 8px 10px; border-radius: 8px; background: rgba(43, 103, 163, 0.07); border-left: 3px solid var(--blue, #2b67a3); font-size: 12.5px; line-height: 1.6; }
.cn8c-note.warn { background: rgba(178, 58, 56, 0.08); border-left-color: var(--red, #b23a38); }
.cn8c-note.ok { background: rgba(61, 122, 79, 0.08); border-left-color: var(--green, #3d7a4f); }
.cn8c-note > .cn8c-note-title { display: block; margin-bottom: 2px; }
.cn8c-kv { display: grid; gap: 4px; margin: 8px 0; }
.cn8c-kv > div { display: grid; grid-template-columns: 96px 1fr; gap: 8px; font-size: 12.5px; }
.cn8c-kv dt { color: var(--soft, #6f6150); }
.cn8c-kv dd { margin: 0; }
.cn8c-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; margin: 0 6px 6px 0; border: 1px solid var(--line, #8a7c68); border-radius: 999px; background: var(--surface, #fffdf6); font: inherit; font-size: 12.5px; color: var(--ink, #2f261e); cursor: grab; touch-action: none; }
.cn8c-chip i { width: 9px; height: 9px; border-radius: 50%; background: var(--chip, #2b67a3); }
.cn8c-chip.on { border-color: var(--blue, #2b67a3); box-shadow: 0 0 0 2px rgba(43, 103, 163, 0.18); }
.cn8c-chip.sel { border-style: dashed; }
.cn8c-pills { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
.cn8c-pill { padding: 4px 10px; border: 1px solid var(--line, #8a7c68); border-radius: 999px; background: var(--surface, #fffdf6); font: inherit; font-size: 12px; color: var(--ink, #2f261e); cursor: pointer; }
.cn8c-pill.on { background: var(--blue, #2b67a3); border-color: var(--blue, #2b67a3); color: #fff; }
.cn8c-card { padding: 8px 10px; border: 1px solid rgba(138, 124, 104, 0.35); border-radius: 8px; background: var(--surface, #fffdf6); font-size: 12.5px; line-height: 1.6; }
.cn8c-grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.cn8c-mono { font-variant-numeric: tabular-nums; }
.cn8c-hint { font-size: 11.5px; color: var(--soft, #6f6150); }
.cn8c-zone { cursor: pointer; }
.cn8c-zone:hover rect { stroke-width: 2; }
@media (max-width:760px){.cn8c-grid2 { grid-template-columns: 1fr; }}
`;

export function Cn8Styles() {
  return (
    <style id={STYLE_ID} dangerouslySetInnerHTML={{ __html: CSS }} />
  );
}

export { HAND_FONT, SONG_FONT };
export type { LonLat };
