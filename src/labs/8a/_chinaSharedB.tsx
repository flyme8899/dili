/**
 * B 组（isotherm / monsoon / rivers / resources / landuse）专用 2D 中国底图与通用外壳。
 *
 * 只依赖 `src/data/geo/chinaClimate.ts` 与既有 Wave 0 框架组件，
 * 严禁引用 `_chinaShared.tsx` / `_chinaSharedC.tsx`（A / C 组并行文件）。
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { contours } from 'd3-contour';
import type { CatalogPage } from '@/data/catalog';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import { Theater3D } from '@/components/lab/Theater3D';
import { visitPage } from '@/utils/storage';
import { useLabEngine, type LabEngineState } from '../shared/useLabEngine';
import {
  CHINA_HAINAN,
  CHINA_ISLANDS,
  CHINA_MAINLAND,
  CHINA_TAIWAN,
  MAP_BOUNDS,
  SCS_BOUNDS,
  SCS_DASHES,
  SCS_ISLANDS,
  type LonLat,
  type MapBounds,
} from '@/data/geo/chinaClimate';

// ───────────────────────── 样式（一次注入） ─────────────────────────
const CSS = `
.cb-stage{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;gap:8px;min-height:420px;padding:10px 6px 12px;}
.cb-mapwrap{position:relative;flex:1;min-height:300px;display:flex;align-items:center;justify-content:center;}
.cb-map{width:100%;height:100%;max-height:100%;display:block;user-select:none;}
.cb-map.pick{cursor:crosshair;touch-action:none;}
.cb-sea{fill:#cfe3ea;}
.cb-grat{fill:none;stroke:rgba(60,90,110,.22);stroke-width:.8;stroke-dasharray:3 4;}
.cb-grat-label{font-family:var(--sans);font-size:11px;fill:rgba(60,90,110,.55);}
.cb-land{fill:#f7f1e0;stroke:var(--ink);stroke-width:1.6;stroke-linejoin:round;}
.cb-land-soft{fill:#efe6cf;stroke:rgba(47,38,30,.55);stroke-width:1;}
.cb-inset-box{fill:rgba(207,227,234,.92);stroke:var(--ink);stroke-width:1.1;}
.cb-inset-title{font-family:var(--sans);font-size:11px;fill:var(--soft);}
.cb-island{fill:var(--ink);}
.cb-dash{stroke:var(--red);stroke-width:1.8;stroke-linecap:round;}
.cb-city{fill:var(--surface);stroke:var(--ink);stroke-width:1.1;}
.cb-city-label{font-family:var(--sans);font-size:12px;fill:var(--ink);paint-order:stroke;stroke:var(--surface);stroke-width:3px;stroke-linejoin:round;}
.cb-note{font-family:var(--sans);font-size:12px;fill:var(--soft);paint-order:stroke;stroke:var(--surface);stroke-width:3px;}
.cb-hand{font-family:var(--hand);font-size:17px;fill:var(--ink);paint-order:stroke;stroke:var(--surface);stroke-width:3.5px;}
.cb-iso{fill:none;stroke:rgba(47,38,30,.55);stroke-width:1;}
.cb-iso-bold{fill:none;stroke:var(--red);stroke-width:2.4;}
.cb-river{fill:none;stroke:#2b8fd6;stroke-linecap:round;stroke-linejoin:round;}
.cb-river.in{fill:none;stroke:#6aa0b0;}
.cb-qh{fill:none;stroke:var(--blue);stroke-width:2.6;stroke-dasharray:7 4;}
.cb-probe{cursor:grab;}
.cb-probe:active{cursor:grabbing;}
.cb-panel{position:relative;flex:0 0 auto;border:1px solid var(--paper-edge);border-radius:10px;background:color-mix(in srgb,var(--surface) 92%,transparent);padding:8px 10px;}
.cb-panel h5{margin:0 0 6px;font-family:var(--sans);font-size:12px;font-weight:600;color:var(--soft);letter-spacing:.04em;}
.cb-panel svg{display:block;width:100%;height:auto;}
.cb-legend{position:absolute;left:8px;top:8px;z-index:3;display:flex;flex-wrap:wrap;gap:4px 10px;max-width:78%;padding:5px 9px;border:1px solid var(--paper-edge);border-radius:8px;background:color-mix(in srgb,var(--surface) 88%,transparent);font-family:var(--sans);font-size:11px;color:var(--soft);}
.cb-legend span{display:inline-flex;align-items:center;gap:4px;}
.cb-legend i{width:12px;height:8px;border-radius:2px;border:1px solid rgba(47,38,30,.25);}
.cb-legend i.line{height:0;border:0;border-top:2px solid currentColor;border-radius:0;}
.cb-legend i.dot{width:8px;height:8px;border-radius:50%;}
.cb-readout{position:absolute;right:8px;top:8px;z-index:3;padding:5px 9px;border:1px solid var(--paper-edge);border-radius:8px;background:color-mix(in srgb,var(--surface) 90%,transparent);font-family:var(--sans);font-size:12px;color:var(--ink);text-align:right;}
.cb-readout b{font-size:15px;color:var(--red);}
.cb-readout small{display:block;color:var(--soft);font-size:11px;}
.cb-sort{display:flex;flex-direction:column;gap:8px;}
.cb-sort-row{display:flex;flex-wrap:wrap;gap:6px;}
.cb-chip{padding:4px 10px;border:1px solid var(--paper-edge);border-radius:999px;background:var(--surface);color:var(--ink);font-family:var(--sans);font-size:12px;cursor:pointer;}
.cb-chip.on{border-color:var(--red);color:var(--red);box-shadow:0 0 0 2px rgba(178,58,56,.12);}
.cb-chip.ok{border-color:var(--green);color:var(--green);}
.cb-chip.no{border-color:var(--red);color:var(--red);text-decoration:line-through;}
.cb-bins{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
.cb-bin{min-height:56px;padding:6px 8px;border:1.5px dashed var(--paper-edge);border-radius:10px;background:color-mix(in srgb,var(--alt) 70%,transparent);}
.cb-bin.on{border-color:var(--blue);background:color-mix(in srgb,var(--blue) 8%,transparent);}
.cb-bin h6{margin:0 0 4px;font-family:var(--sans);font-size:12px;color:var(--soft);}
.cb-bin-items{display:flex;flex-wrap:wrap;gap:4px;}
.cb-bars{display:flex;flex-direction:column;gap:4px;}
.cb-bar{display:grid;grid-template-columns:74px 1fr 62px;align-items:center;gap:6px;font-family:var(--sans);font-size:12px;color:var(--ink);}
.cb-bar i{display:block;height:10px;border-radius:3px;background:var(--blue);}
.cb-bar b{text-align:right;font-weight:600;color:var(--soft);}
.cb-hintline{font-family:var(--sans);font-size:12px;color:var(--soft);}
.cb-wind{stroke-linecap:round;fill:none;}
.cb-flow{stroke-dasharray:10 8;animation:cb-flow 1.6s linear infinite;}
@keyframes cb-flow{to{stroke-dashoffset:-36;}}
.cb-paused .cb-flow{animation:none;}
@media (prefers-reduced-motion: reduce){.cb-flow{animation:none;}}
@media (max-width:760px){
  .cn8-grid2{grid-template-columns:1fr;}
}
@media (max-width:640px){
  .cb-stage{min-height:0;padding:4px 4px 8px;}
  .cb-mapwrap{flex-direction:column;align-items:stretch;justify-content:flex-start;min-height:0;}
  .cb-map{height:auto;max-height:none;}
  .cb-legend,.cb-readout{position:static;top:auto;right:auto;left:auto;max-width:100%;margin:0 0 4px;align-self:stretch;text-align:left;}
}
`;

/** 把 B 组样式注入到文档（幂等） */
function useChinaBStyles(): void {
  useEffect(() => {
    if (document.getElementById('cb-shared-style')) return;
    const el = document.createElement('style');
    el.id = 'cb-shared-style';
    el.textContent = CSS;
    document.head.appendChild(el);
  }, []);
}

// ───────────────────────── 投影 ─────────────────────────
export const MAP_W = 1000;
export const MAP_H = 740;

export interface Proj {
  readonly w: number;
  readonly h: number;
  readonly x: (lon: number) => number;
  readonly y: (lat: number) => number;
  readonly lon: (px: number) => number;
  readonly lat: (py: number) => number;
}

export function createProj(bounds: MapBounds, w: number, h: number): Proj {
  // 标准纬线取区域中心，按 cos(latMid) 校正横向比例；宽高比超出画框时居中留白，
  // 不再把经纬度框强行拉满 w×h（原实现会造成 10%–30% 的东西向拉伸）。
  const lonSpan = Math.max(1e-6, bounds.lon1 - bounds.lon0);
  const latSpan = Math.max(1e-6, bounds.lat1 - bounds.lat0);
  const latMid = (bounds.lat0 + bounds.lat1) / 2;
  const cosLat = Math.max(0.2, Math.min(1, Math.cos((latMid * Math.PI) / 180)));
  const sx = Math.max(1e-6, Math.min(w / (lonSpan * cosLat), h / latSpan) * cosLat);
  const sy = sx / cosLat;
  const ox = (w - lonSpan * sx) / 2;
  const oy = (h - latSpan * sy) / 2;
  return {
    w,
    h,
    x: (lon) => ox + (lon - bounds.lon0) * sx,
    y: (lat) => oy + (bounds.lat1 - lat) * sy,
    lon: (px) => bounds.lon0 + (px - ox) / sx,
    lat: (py) => bounds.lat1 - (py - oy) / sy,
  };
}

export const MAIN_PROJ = createProj(MAP_BOUNDS, MAP_W, MAP_H);

export function ringPath(pts: readonly LonLat[], proj: Proj, close = true): string {
  if (pts.length === 0) return '';
  let d = '';
  for (let i = 0; i < pts.length; i += 1) {
    const [lon, lat] = pts[i];
    d += `${i === 0 ? 'M' : 'L'}${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`;
  }
  return close ? `${d}Z` : d;
}

export function linePath(pts: readonly LonLat[], proj: Proj): string {
  return ringPath(pts, proj, false);
}

/** 中国陆地（大陆 + 台湾 + 海南）路径 */
export const CHINA_PATH = [
  ringPath(CHINA_MAINLAND, MAIN_PROJ),
  ...CHINA_ISLANDS.map((ring) => ringPath(ring, MAIN_PROJ)),
].join('');

// ───────────────────────── 等值线 / 色带 ─────────────────────────
export interface BandPath {
  readonly value: number;
  readonly d: string;
}

/**
 * 用 d3-contour 计算某一场的分级色带（≥ threshold 的区域），返回 SVG 路径。
 * 网格 y 方向向下 = 纬度递减，因此可直接映射到屏幕坐标。
 */
export function computeBands(opts: {
  bounds: MapBounds;
  proj: Proj;
  nx: number;
  ny: number;
  value: (lon: number, lat: number) => number;
  thresholds: readonly number[];
}): BandPath[] {
  const { bounds, proj, nx, ny, value, thresholds } = opts;
  const values = new Array<number>(nx * ny).fill(0);
  for (let j = 0; j < ny; j += 1) {
    const lat = bounds.lat1 - ((j + 0.5) / ny) * (bounds.lat1 - bounds.lat0);
    for (let i = 0; i < nx; i += 1) {
      const lon = bounds.lon0 + ((i + 0.5) / nx) * (bounds.lon1 - bounds.lon0);
      values[j * nx + i] = value(lon, lat);
    }
  }
  const generator = contours().size([nx, ny]).thresholds([...thresholds]);
  const polys = generator(values);
  return polys.map((poly) => {
    let d = '';
    for (const polygon of poly.coordinates) {
      for (const ring of polygon) {
        for (let k = 0; k < ring.length; k += 1) {
          const lon = bounds.lon0 + (ring[k][0] / nx) * (bounds.lon1 - bounds.lon0);
          const lat = bounds.lat1 - (ring[k][1] / ny) * (bounds.lat1 - bounds.lat0);
          const px = proj.x(lon);
          const py = proj.y(lat);
          d += `${k === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
        }
        d += 'Z';
      }
    }
    return { value: poly.value, d };
  });
}

/** 沿某条经线找场值首次穿过阈值的纬度（用于给等值线贴标签） */
export function crossLat(
  value: (lon: number, lat: number) => number,
  lon: number,
  threshold: number,
  bounds: MapBounds = MAP_BOUNDS,
  step = 0.25,
): number | null {
  let prevLat = bounds.lat1;
  let prev = value(lon, prevLat) - threshold;
  for (let lat = bounds.lat1 - step; lat >= bounds.lat0; lat -= step) {
    const cur = value(lon, lat) - threshold;
    if ((prev <= 0 && cur >= 0) || (prev >= 0 && cur <= 0)) {
      const t = prev === cur ? 0 : prev / (prev - cur);
      return prevLat + (lat - prevLat) * t;
    }
    prev = cur;
    prevLat = lat;
  }
  return null;
}

// ───────────────────────── 底图组件 ─────────────────────────
export interface ChinaMapChildProps {
  readonly proj: Proj;
  readonly clipId: string;
  readonly inset: Proj;
}

export interface ChinaMapProps {
  /** 陆地之上的图层（河流、城市、探针等） */
  readonly children?: (ctx: ChinaMapChildProps) => ReactNode;
  /** 点击 / 拖动地图时回调经纬度 */
  readonly onPick?: (lon: number, lat: number, phase: 'down' | 'move' | 'up') => void;
  readonly pickable?: boolean;
  readonly showScs?: boolean;
  readonly showGraticule?: boolean;
  readonly landFill?: string;
  readonly paused?: boolean;
  readonly className?: string;
}

/** 中国底图：海、经纬网、陆地轮廓、南海诸岛附图 */
export function ChinaMap({
  children,
  onPick,
  pickable,
  showScs = true,
  showGraticule = true,
  landFill,
  paused,
  className,
}: ChinaMapProps) {
  useChinaBStyles();
  const svgRef = useRef<SVGSVGElement>(null);
  const rawId = useId();
  const clipId = `cb-clip-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const proj = MAIN_PROJ;
  const inset = useMemo(() => createProj(SCS_BOUNDS, 172, 190), []);

  const graticule = useMemo(() => {
    if (!showGraticule) return null;
    const lines: { d: string; label: string; x: number; y: number }[] = [];
    for (let lon = 80; lon <= 130; lon += 10) {
      const x = proj.x(lon);
      lines.push({ d: `M${x.toFixed(1)},0L${x.toFixed(1)},${proj.h}`, label: `${lon}°E`, x, y: 14 });
    }
    for (let lat = 20; lat <= 50; lat += 10) {
      const y = proj.y(lat);
      lines.push({ d: `M0,${y.toFixed(1)}L${proj.w},${y.toFixed(1)}`, label: `${lat}°N`, x: 6, y: y - 4 });
    }
    return lines;
  }, [proj, showGraticule]);

  const toLonLat = useCallback(
    (clientX: number, clientY: number): { lon: number; lat: number } | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const ctm = svg.getScreenCTM();
      if (!ctm) return null;
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const local = pt.matrixTransform(ctm.inverse());
      if (local.x < 0 || local.y < 0 || local.x > proj.w || local.y > proj.h) return null;
      return { lon: proj.lon(local.x), lat: proj.lat(local.y) };
    },
    [proj],
  );

  const dragging = useRef(false);
  const handle = (phase: 'down' | 'move' | 'up') => (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!onPick) return;
    if (phase === 'down') {
      dragging.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (phase === 'move' && !dragging.current) return;
    if (phase === 'up') {
      dragging.current = false;
      return;
    }
    const ll = toLonLat(event.clientX, event.clientY);
    if (ll) onPick(ll.lon, ll.lat, phase);
  };

  const insetX = proj.w - inset.w - 12;
  const insetY = proj.h - inset.h - 12;

  return (
    <svg
      ref={svgRef}
      className={`cb-map${pickable || onPick ? ' pick' : ''}${paused ? ' cb-paused' : ''}${className ? ` ${className}` : ''}`}
      viewBox={`0 0 ${proj.w} ${proj.h}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="中国地图"
      onPointerDown={onPick ? handle('down') : undefined}
      onPointerMove={onPick ? handle('move') : undefined}
      onPointerUp={onPick ? handle('up') : undefined}
      onPointerCancel={onPick ? handle('up') : undefined}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={CHINA_PATH} />
        </clipPath>
        <clipPath id={`${clipId}-scs`}>
          <rect x={0} y={0} width={inset.w} height={inset.h} rx={6} />
        </clipPath>
      </defs>
      <rect className="cb-sea" x={0} y={0} width={proj.w} height={proj.h} />
      {graticule?.map((g) => (
        <g key={g.label}>
          <path className="cb-grat" d={g.d} />
          <text className="cb-grat-label" x={g.x} y={g.y}>
            {g.label}
          </text>
        </g>
      ))}
      <path className="cb-land" d={CHINA_PATH} style={landFill ? { fill: landFill } : undefined} />
      {children ? children({ proj, clipId, inset }) : null}
      {showScs ? (
        <g transform={`translate(${insetX},${insetY})`}>
          <rect className="cb-inset-box" x={0} y={0} width={inset.w} height={inset.h} rx={6} />
          <g clipPath={`url(#${clipId}-scs)`}>
            <path className="cb-land-soft" d={ringPath(CHINA_MAINLAND, inset)} />
            <path className="cb-land-soft" d={ringPath(CHINA_HAINAN, inset)} />
            <path className="cb-land-soft" d={ringPath(CHINA_TAIWAN, inset)} />
            {SCS_DASHES.map(([a, b], index) => (
              <line
                key={index}
                className="cb-dash"
                x1={inset.x(a[0])}
                y1={inset.y(a[1])}
                x2={inset.x(b[0])}
                y2={inset.y(b[1])}
              />
            ))}
            {SCS_ISLANDS.map((island) => (
              <g key={island.id}>
                <circle className="cb-island" cx={inset.x(island.lon)} cy={inset.y(island.lat)} r={2.2} />
                <text className="cb-inset-title" x={inset.x(island.lon) + 5} y={inset.y(island.lat) + 4}>
                  {island.name}
                </text>
              </g>
            ))}
            <text className="cb-inset-title" x={8} y={inset.h - 8}>
              南海诸岛
            </text>
          </g>
          <rect x={0} y={0} width={inset.w} height={inset.h} rx={6} fill="none" stroke="var(--paper-edge)" strokeWidth={1.2} />
        </g>
      ) : null}
    </svg>
  );
}

// ───────────────────────── 图例 / 读数 ─────────────────────────
export function MapLegend({ items }: { items: ReadonlyArray<LegendItem> }) {
  return (
    <div className="cb-legend">
      {items.map(([label, color, kind]) => (
        <span key={`${label}-${kind ?? ''}`}>
          <i className={kind === 'line' ? 'line' : kind === 'dot' ? 'dot' : undefined} style={kind === 'line' ? { color } : { background: color }} />
          {label}
        </span>
      ))}
    </div>
  );
}

export function MapReadout({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return (
    <div className="cb-readout">
      <span>{title}</span>
      <br />
      <b>{value}</b>
      {sub ? <small>{sub}</small> : null}
    </div>
  );
}

export function StageShell({ children }: { children: ReactNode }) {
  useChinaBStyles();
  return <div className="cb-stage">{children}</div>;
}

/** 地图容器：图例与读数绝对定位在地图上方 */
export function MapWrap({
  children,
  legend,
  readout,
}: {
  children: ReactNode;
  legend?: ReactNode;
  readout?: ReactNode;
}) {
  return (
    <div className="cb-mapwrap">
      {legend}
      {readout}
      {children}
    </div>
  );
}

// ───────────────────────── 通用实验引擎封装 ─────────────────────────
export interface ChinaLabOptions<T extends Record<string, unknown>> {
  readonly page: CatalogPage;
  readonly steps: readonly string[];
  readonly views: readonly TheaterViewOption[];
  readonly initial: T;
  readonly stepDefaults?: Record<number, Partial<T>>;
  readonly read: (state: LabEngineState) => T;
  /** 切换步骤时同步切换 3D 预设视角 */
  readonly stepViews?: Record<number, string>;
  readonly onPlay?: (ctx: { step: number; state: LabEngineState; engine: LabEngine3DBridge<LabEngineState> }) => void;
}

export function useChinaLab<T extends Record<string, unknown>>(options: ChinaLabOptions<T>) {
  const { page, steps, views, initial, stepDefaults, read, stepViews, onPlay } = options;
  const [paused2d, setPaused2d] = useState(false);
  const onPause2d = useCallback((paused: boolean) => setPaused2d(paused), []);
  const viewKeys = useMemo(() => views.map(([key]) => key), [views]);
  const initialRef = useRef(initial);
  const engineApi = useLabEngine({
    page,
    steps,
    views: viewKeys,
    onPause2d,
    initialExtra: initialRef.current as unknown as Record<string, unknown>,
  });
  const { state, engine } = engineApi;
  const extra = useMemo(() => read(state), [read, state]);
  const patchExtra = engineApi.patchExtra;
  const patchRef = useRef(patchExtra);
  patchRef.current = patchExtra;
  const patch = useCallback((partial: Partial<T>) => {
    patchRef.current(partial as Record<string, unknown>);
  }, []);

  useEffect(() => {
    document.title = `${page.lab} · 粒子先生的地理小册`;
    visitPage(page);
    if (new URLSearchParams(window.location.search).get('theater') === '1') {
      engineApi.openTheater();
    }
    return () => {
      document.title = '粒子先生的地理小册';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const defaultsRef = useRef(stepDefaults);
  defaultsRef.current = stepDefaults;
  const stepViewsRef = useRef(stepViews);
  stepViewsRef.current = stepViews;
  useEffect(() => {
    const defaults = defaultsRef.current?.[state.step];
    if (defaults && Object.keys(defaults).length > 0) {
      patchRef.current(defaults as Record<string, unknown>);
    }
    const view = stepViewsRef.current?.[state.step];
    if (view) engineApi.setView(view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, state.resetSeq]);

  const playRef = useRef(onPlay);
  playRef.current = onPlay;
  useEffect(() => {
    if (!playRef.current) return undefined;
    const handler = () => playRef.current?.({ step: state.step, state, engine });
    window.addEventListener('lab-play', handler);
    return () => window.removeEventListener('lab-play', handler);
  }, [engine, state]);

  const reset = useCallback(() => {
    engineApi.engine.reset();
  }, [engineApi.engine]);

  return { state, engine, engineApi, extra, patch, reset, paused2d };
}

// ───────────────────────── 通用外壳（书册 + 教师 + 放大 + 3D） ─────────────────────────
export interface ChinaLabShellProps {
  readonly page: CatalogPage;
  readonly steps: readonly string[];
  readonly views: readonly TheaterViewOption[];
  readonly state: LabEngineState;
  readonly engine: LabEngine3DBridge<LabEngineState>;
  readonly onStep: (index: number) => void;
  readonly onSetView: (key: string) => void;
  readonly onReset: () => void;
  readonly onTogglePlay: () => void;
  readonly onToggleTeacher: () => void;
  readonly stage: ReactNode;
  readonly notes: ReactNode;
  readonly legend?: ReadonlyArray<LegendItem>;
  readonly zoomTitle?: string;
  readonly stageFooter?: ReactNode;
  readonly engineApi: ReturnType<typeof useLabEngine>;
  readonly playActive?: boolean;
  readonly playLabels?: readonly [string, string];
}

export function ChinaLabShell({
  page,
  steps,
  views,
  state,
  engine,
  onStep,
  onSetView,
  onReset,
  onTogglePlay,
  onToggleTeacher,
  stage,
  notes,
  legend,
  zoomTitle,
  stageFooter,
  engineApi,
  playActive,
  playLabels,
}: ChinaLabShellProps) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const displayState = useMemo(
    () => (legend ? { ...state, legend } : state),
    [legend, state],
  );
  return (
    <>
      <LabBookLayout
        page={page}
        steps={steps}
        step={state.step}
        onStep={onStep}
        onOpen3d={engineApi.openTheater}
        onReset={onReset}
        onTeach={onToggleTeacher}
        stage={stage}
        notes={notes}
        stageFooter={
          <>
            {stageFooter}
            <button type="button" className="zoom-btn" onClick={() => setZoomOpen(true)} title="放大看图">
              放大
            </button>
          </>
        }
      />
      <TeacherDrawer open={state.teachVisible} onClose={() => engine.closeTeacher()} page={page} steps={steps} />
      <MapZoomLightbox
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        page={page}
        title={zoomTitle ?? `${page.lab} · 实时矢量放大`}
        content={stage}
      />
      {state.full ? (
        <Theater3D
          page={page}
          steps={steps}
          views={views}
          state={displayState}
          engine={engine}
          onStep={onStep}
          onSetView={onSetView}
          onReset={onReset}
          onClose={() => engine.finishClose()}
          onToggleTeacher={onToggleTeacher}
          onTogglePlay={onTogglePlay}
          playActive={playActive}
          playLabels={playLabels}
        />
      ) : null}
    </>
  );
}

/** 通用“教材知识点 + 想一想 + 随堂小测 + 翻页”尾部 */
export function ChinaNotesTail({
  page,
  steps,
  step,
  onStep,
  quiz,
  think,
}: {
  page: CatalogPage;
  steps: readonly string[];
  step: number;
  onStep: (index: number) => void;
  quiz: ReactNode;
  think: ReactNode;
}) {
  return (
    <>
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
      {think}
      {quiz}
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

/** “想一想”折叠块（与 Wave 0 样式一致） */
export function ThinkBlock({ page, extra }: { page: CatalogPage; extra?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="think">
      <button type="button" className="think-q" onClick={() => setOpen((value) => !value)}>
        <span>
          <em>想一想</em>
          {page.hint}
        </span>
        <b>{open ? '收起解析' : '看解析'}</b>
      </button>
      {open ? (
        <div className="think-a">
          <p>{page.play}</p>
          {extra ? <p className="think-muted">{extra}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

