/**
 * 八年级下册（8b）C 组 4 课（tarim / plateau / sanjiang / chinaworld）专用 2D 辅助。
 *
 * - 只读复用 `src/labs/8a/_chinaShared.tsx`（cn8-* 样式、中国底图投影、栅格底图、书册壳与右页通用块）；
 * - 本组自带 `cc-*` 样式（一次注入，不触碰全局 styles）；
 * - 区域等距圆柱投影（与 3D 场景 `lonLatToXZ` 同一映射）与可拾取的区域图框；
 * - `useC8Lab`：带类型的状态壳（步骤默认值 / 视角 / 播放 / 3D 桥接 pickAt3d）。
 *
 * 严禁修改 `src/labs/8a/**`、`_china8bSharedA/B.tsx` 与目录外任何文件。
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
import { geoConicEqualArea, type GeoPermissibleObjects } from 'd3-geo';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import type { CatalogPage } from '@/data/catalog';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import { Theater3D } from '@/components/lab/Theater3D';
import { visitPage } from '@/utils/storage';
import { useLabEngine, type LabEngineState } from '../shared/useLabEngine';
import {
  ChinaMapFrame,
  ChinaRaster,
  Graticule,
  NotesBody,
  NotesHead,
  MiniBars,
  SouthSeaInset,
  StageLegend,
  StageHud,
  clamp,
  createChinaProjection,
  ensureChinaStyles,
  formatLat,
  formatLon,
  pointsToPath,
  round1,
  stagePoint,
  pointerLonLat,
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
  type RasterColor,
  type StageProj,
} from '../8a/_chinaShared';
import { CHINA_ISLANDS, CHINA_MAIN, isInChina, valueNoise, type LonLat } from '@/data/geo/chinaBase';

export { CHINA_ISLANDS, CHINA_MAIN, isInChina, valueNoise };
export type { LonLat };

export {
  ChinaMapFrame,
  ChinaRaster,
  Graticule,
  MiniBars,
  NotesBody,
  NotesHead,
  SouthSeaInset,
  StageLegend,
  StageHud,
  clamp,
  createChinaProjection,
  ensureChinaStyles,
  formatLat,
  formatLon,
  pointsToPath,
  round1,
  stagePoint,
  pointerLonLat,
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
};
export type { RasterColor, StageProj };

// ───────────────────────── 样式（一次注入） ─────────────────────────
const STYLE_ID = 'cc8b-stage-style';

const CSS = `
.cc-stage{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;gap:8px;min-height:0;padding:6px 6px 12px;user-select:none;overflow-y:auto}
.cc-stage.paused{opacity:.5;filter:blur(1px)}
.cc-map{position:relative;width:min(100%,680px);max-height:min(340px,46vh);margin:0 auto;overflow:hidden;flex:0 0 auto}
.cc-raster{position:absolute;inset:0;width:100%;height:100%;display:block;border-radius:6px}
.cc-svg{position:absolute;inset:0;width:100%;height:100%;display:block;overflow:hidden}
.cc-svg.cc-static{position:static;height:auto;width:100%}
.cc-svg.cc-pick{cursor:crosshair;touch-action:none}
.cc-label{font-family:var(--hand,"LXGW WenKai Screen","Kaiti SC","STKaiti","KaiTi",cursive);paint-order:stroke;stroke:rgba(251,247,236,.82);stroke-width:2.6px;stroke-linejoin:round}
.cc-label.cc-plain{stroke:none}
.cc-note{font-family:var(--sans);font-size:11px;fill:#6f6150;paint-order:stroke;stroke:rgba(251,247,236,.85);stroke-width:2.4px}
.cc-diagram{display:block;width:100%;height:auto;border:1px solid var(--paper-edge);border-radius:10px;background:color-mix(in srgb,var(--surface) 92%,transparent)}
.cc-flow{stroke-dasharray:9 7;animation:cc-flow 1.5s linear infinite}
.cc-stage.paused .cc-flow,.cc-paused .cc-flow{animation:none}
@keyframes cc-flow{to{stroke-dashoffset:-32}}
@media (prefers-reduced-motion: reduce){.cc-flow{animation:none}}
.cc-pill-row{display:flex;flex-wrap:wrap;gap:6px}
.cc-mini{font-family:var(--sans);font-size:10.5px;color:var(--soft)}
.cc-muted{color:var(--soft)}
`;

export function ensureC8Styles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

ensureChinaStyles();
ensureC8Styles();

// ───────────────────────── 投影 ─────────────────────────
export interface BoxBounds {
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

/** 区域等积圆锥投影：中央经线取区域中心，标准纬线取中心 ±6°，避免等距圆柱的横向拉伸。 */
export function createRegionProj(
  bounds: BoxBounds,
  width: number,
  height: number,
  pad = 10,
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
  if (
    !Number.isFinite(projection.scale()) ||
    !Number.isFinite(projection.translate()[0]) ||
    !Number.isFinite(projection.translate()[1])
  ) {
    projection.scale(1).translate([width / 2, height / 2]);
  }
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

// ───────────────────────── 海拔配色 ─────────────────────────
const ELEV_STOPS: ReadonlyArray<readonly [number, readonly [number, number, number]]> = [
  [0, [214, 226, 196]],
  [500, [232, 226, 186]],
  [1000, [226, 204, 160]],
  [1500, [214, 184, 140]],
  [2500, [196, 162, 122]],
  [3500, [176, 142, 112]],
  [4500, [186, 156, 122]],
  [5200, [214, 206, 196]],
  [6200, [246, 246, 250]],
];

/** 海拔（米）→ 纸面分层设色 */
export function elevColor(h: number): RasterColor {
  const stops = ELEV_STOPS;
  if (h <= stops[0][0]) return [...stops[0][1], 255] as RasterColor;
  for (let i = 0; i < stops.length - 1; i += 1) {
    const [h0, c0] = stops[i];
    const [h1, c1] = stops[i + 1];
    if (h >= h0 && h <= h1) {
      const t = (h - h0) / (h1 - h0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * t),
        Math.round(c0[1] + (c1[1] - c0[1]) * t),
        Math.round(c0[2] + (c1[2] - c0[2]) * t),
        255,
      ];
    }
  }
  const last = stops[stops.length - 1][1];
  return [last[0], last[1], last[2], 255];
}

export const ELEV_LEGEND: ReadonlyArray<readonly [string, string]> = [
  ['<1000 m', '#e2dcc0'],
  ['1000—2500 m', '#d6b88c'],
  ['2500—4000 m', '#c09a76'],
  ['>4000 m', '#c6bcb6'],
  ['雪线以上', '#f6f6fa'],
];

// ───────────────────────── 区域图框 ─────────────────────────
export interface RegionFrameProps {
  readonly proj: StageProj;
  readonly width: number;
  readonly height: number;
  readonly raster?: ReactNode;
  readonly children?: ReactNode;
  /** 点击 / 拖动时回调经纬度 */
  readonly onPick?: (lon: number, lat: number, phase: 'down' | 'move' | 'up') => void;
  readonly svgProps?: SVGProps<SVGSVGElement>;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly label?: string;
}

export function RegionFrame({
  proj,
  width,
  height,
  raster,
  children,
  onPick,
  svgProps,
  className,
  style,
  label,
}: RegionFrameProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const clipId = `cc-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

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
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * width;
    const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * height;
    const ll = proj.invert(x, y);
    if (ll) onPick(ll[0], ll[1], phase);
  };

  return (
    <div
      className={`cc-map${className ? ` ${className}` : ''}`}
      style={{ aspectRatio: `${width} / ${height}`, ...style }}
    >
      {raster}
      <svg
        ref={svgRef}
        className={`cc-svg${onPick ? ' cc-pick' : ''}`}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={label ?? '区域地图'}
        onPointerDown={onPick ? handle('down') : undefined}
        onPointerMove={onPick ? handle('move') : undefined}
        onPointerUp={onPick ? handle('up') : undefined}
        onPointerCancel={onPick ? handle('up') : undefined}
        {...svgProps}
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

/** 中国国界轮廓（区域图内） */
export function ChinaOutline({
  proj,
  stroke = '#6b5a44',
  fill = 'none',
  width = 1.2,
}: {
  proj: StageProj;
  stroke?: string;
  fill?: string;
  width?: number;
}) {
  const main = useMemo(() => pointsToPath(proj, CHINA_MAIN, true), [proj]);
  const islands = useMemo(() => CHINA_ISLANDS.map((ring) => pointsToPath(proj, ring, true)), [proj]);
  return (
    <g pointerEvents="none">
      <path d={main} fill={fill} stroke={stroke} strokeWidth={width} strokeLinejoin="round" />
      {islands.map((d, index) => (
        <path key={index} d={d} fill={fill} stroke={stroke} strokeWidth={width * 0.8} />
      ))}
    </g>
  );
}

/** 区域经纬网（5° 间隔） */
export function RegionGraticule({
  proj,
  bounds,
  step = 5,
}: {
  proj: StageProj;
  bounds: BoxBounds;
  step?: number;
}) {
  return (
    <Graticule
      proj={proj}
      lon0={Math.ceil(bounds.lon0 / step) * step}
      lon1={Math.floor(bounds.lon1 / step) * step}
      lat0={Math.ceil(bounds.lat0 / step) * step}
      lat1={Math.floor(bounds.lat1 / step) * step}
      step={step}
    />
  );
}

// ───────────────────────── 舞台小部件 ─────────────────────────
export function C8Panel({
  title,
  children,
  hint,
}: {
  title?: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div className="cn8-panel">
      {title ? <h5>{title}</h5> : null}
      {children}
      {hint ? <p className="cn8-note">{hint}</p> : null}
    </div>
  );
}

export function C8Stage({
  children,
  paused,
  legend,
  hud,
}: {
  children: ReactNode;
  paused?: boolean;
  legend?: ReadonlyArray<LegendItem>;
  hud?: ReadonlyArray<readonly [string, string]>;
}) {
  return (
    <div className={`cc-stage${paused ? ' paused' : ''}`}>
      {legend && legend.length ? <StageLegend items={legend} /> : null}
      {children}
      {hud && hud.length ? <StageHud items={hud} /> : null}
    </div>
  );
}

/** 沿经纬度折线取 t∈[0,1] 处的点（与 3D `pointOnLonLatPath` 同口径的线性插值） */
export function pointOnPath(path: ReadonlyArray<LonLat>, t: number): LonLat {
  if (path.length === 0) return [0, 0];
  if (path.length === 1) return path[0];
  const k = clamp(t, 0, 1);
  const lens: number[] = [];
  let total = 0;
  for (let i = 0; i < path.length - 1; i += 1) {
    const dx = path[i + 1][0] - path[i][0];
    const dy = path[i + 1][1] - path[i][1];
    const len = Math.hypot(dx, dy);
    lens.push(len);
    total += len;
  }
  if (total <= 0) return path[0];
  let target = k * total;
  for (let i = 0; i < lens.length; i += 1) {
    if (target <= lens[i] || i === lens.length - 1) {
      const ratio = lens[i] <= 0 ? 0 : clamp(target / lens[i], 0, 1);
      return [
        path[i][0] + (path[i + 1][0] - path[i][0]) * ratio,
        path[i][1] + (path[i + 1][1] - path[i][1]) * ratio,
      ];
    }
    target -= lens[i];
  }
  return path[path.length - 1];
}

/** 静态示意 SVG（书页内原理图） */
export function DiagramSvg({
  viewBox,
  children,
  label,
  className,
}: {
  viewBox: string;
  children: ReactNode;
  label: string;
  className?: string;
}) {
  return (
    <svg
      className={`cc-svg cc-static cc-diagram${className ? ` ${className}` : ''}`}
      viewBox={viewBox}
      role="img"
      aria-label={label}
    >
      {children}
    </svg>
  );
}

// ───────────────────────── 状态壳 ─────────────────────────
export interface C8PlayContext<T extends Record<string, unknown>> {
  readonly step: number;
  readonly extra: T;
  readonly patch: (partial: Partial<T>) => void;
  readonly engine: LabEngine3DBridge<LabEngineState>;
}

export interface C8LabOptions<T extends Record<string, unknown>> {
  readonly page: CatalogPage;
  readonly steps: readonly string[];
  readonly views: readonly TheaterViewOption[];
  readonly initial: T;
  readonly read: (state: LabEngineState) => T;
  readonly legend: (step: number) => ReadonlyArray<LegendItem>;
  readonly stepDefaults?: Record<number, Partial<T> & { view?: string }>;
  readonly onPlay?: (ctx: C8PlayContext<T>) => void;
  readonly onReset?: () => void;
  readonly bridge?: Partial<LabEngine3DBridge<LabEngineState>>;
}

export interface C8Runtime<T extends Record<string, unknown>> {
  readonly page: CatalogPage;
  readonly steps: readonly string[];
  readonly views: readonly TheaterViewOption[];
  readonly state: LabEngineState;
  readonly extra: T;
  readonly legend: ReadonlyArray<LegendItem>;
  readonly engine: LabEngine3DBridge<LabEngineState>;
  readonly engineApi: ReturnType<typeof useLabEngine>;
  readonly paused2d: boolean;
  readonly zoomOpen: boolean;
  readonly thinkOpen: boolean;
  readonly setZoomOpen: (open: boolean) => void;
  readonly setThinkOpen: (open: boolean) => void;
  readonly patch: (partial: Partial<T>) => void;
  readonly setStep: (step: number) => void;
  readonly setView: (view: string) => void;
  readonly reset: () => void;
  readonly openTheater: () => void;
  readonly toggleTeacher: () => void;
  readonly togglePlay: () => void;
}

/**
 * C 组状态壳：与 3D 剧场共享同一份 `LabEngineState`。
 * 步骤切换时写入本课默认值并同步 3D 预设视角（只在 step 变化时执行一次）。
 */
export function useC8Lab<T extends Record<string, unknown>>(options: C8LabOptions<T>): C8Runtime<T> {
  const { page, steps, views, initial, read, legend, stepDefaults, onPlay, onReset, bridge } = options;
  const [paused2d, setPaused2d] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);
  const viewKeys = useMemo(() => views.map(([key]) => key), [views]);
  const initialRef = useRef(initial);

  const engineApi = useLabEngine({
    page,
    steps,
    views: viewKeys,
    onPause2d: setPaused2d,
    initialExtra: initialRef.current as unknown as Record<string, unknown>,
  });
  const { state, engine } = engineApi;

  const extra = useMemo(() => read(state), [read, state]);
  const legendItems = useMemo(() => legend(state.step), [legend, state.step]);

  const patchExtraRef = useRef(engineApi.patchExtra);
  patchExtraRef.current = engineApi.patchExtra;
  const setViewRef = useRef(engineApi.setView);
  setViewRef.current = engineApi.setView;
  const openTheaterRef = useRef(engineApi.openTheater);
  openTheaterRef.current = engineApi.openTheater;
  const showTeacherRef = useRef(engineApi.showTeacher);
  showTeacherRef.current = engineApi.showTeacher;

  const patch = useCallback((partial: Partial<T>) => {
    patchExtraRef.current(partial as Record<string, unknown>);
  }, []);

  const setStep = useCallback(
    (step: number) => {
      engine.goStep(step);
    },
    [engine],
  );
  const setView = useCallback((view: string) => {
    setViewRef.current(view);
  }, []);

  useEffect(() => {
    document.title = `${page.lab} · 粒子先生的地理小册`;
    visitPage(page);
    if (new URLSearchParams(window.location.search).get('theater') === '1') {
      openTheaterRef.current();
    }
    return () => {
      document.title = '粒子先生的地理小册';
    };
  }, [page]);

  const defaultsRef = useRef(stepDefaults);
  defaultsRef.current = stepDefaults;
  const step = state.step;
  const resetSeq = state.resetSeq;
  useEffect(() => {
    const defaults = defaultsRef.current?.[step];
    if (!defaults) return;
    const { view, ...rest } = defaults as Record<string, unknown> & { view?: unknown };
    if (Object.keys(rest).length > 0) patchExtraRef.current(rest);
    if (typeof view === 'string' && view) setViewRef.current(view);
  }, [step, resetSeq]);

  const onPlayRef = useRef(onPlay);
  onPlayRef.current = onPlay;
  const extraRef = useRef(extra);
  extraRef.current = extra;
  const engineRef = useRef(engine);
  engineRef.current = engine;

  const togglePlay = useCallback(() => {
    const handler = onPlayRef.current;
    if (handler) {
      handler({ step: engineRef.current.state.step, extra: extraRef.current, patch, engine: engineRef.current });
    } else {
      engineRef.current.togglePlay?.();
    }
  }, [patch]);

  useEffect(() => {
    const onKey = () => togglePlay();
    window.addEventListener('lab-play', onKey);
    return () => window.removeEventListener('lab-play', onKey);
  }, [togglePlay]);

  const onResetRef = useRef(onReset);
  onResetRef.current = onReset;

  const reset = useCallback(() => {
    engineRef.current.reset();
    setZoomOpen(false);
    setThinkOpen(false);
    onResetRef.current?.();
  }, []);

  const toggleTeacher = useCallback(() => {
    if (engineRef.current.state.teachVisible) engineRef.current.closeTeacher();
    else showTeacherRef.current();
  }, []);

  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;
  const merged = useMemo<LabEngine3DBridge<LabEngineState>>(() => {
    const extraBridge = bridgeRef.current ?? {};
    return {
      ...engine,
      ...extraBridge,
      get state() {
        return engine.state;
      },
    };
  }, [engine]);

  return {
    page,
    steps,
    views,
    state,
    extra,
    legend: legendItems,
    engine: merged,
    engineApi,
    paused2d,
    zoomOpen,
    thinkOpen,
    setZoomOpen,
    setThinkOpen,
    patch,
    setStep,
    setView,
    reset,
    openTheater: engineApi.openTheater,
    toggleTeacher,
    togglePlay,
  };
}

/** 书册外壳：2D 舞台 + 右页 + 教师抽屉 + 放大灯箱 + 3D 剧场 */
export function C8LabShell<T extends Record<string, unknown>>({
  rt,
  stage,
  notes,
  legend,
  zoomTitle,
  stageFooter,
}: {
  rt: C8Runtime<T>;
  stage: ReactNode;
  notes: ReactNode;
  legend?: ReadonlyArray<LegendItem>;
  zoomTitle?: string;
  stageFooter?: ReactNode;
}) {
  const { page, steps, views, state, engine } = rt;
  const legendItems = legend ?? rt.legend;
  const displayState = useMemo<LabEngineState>(
    () => ({ ...state, legend: legendItems }),
    [legendItems, state],
  );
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
          <>
            {stageFooter}
            <button type="button" className="zoom-btn" onClick={() => rt.setZoomOpen(true)} title="放大看图">
              放大
            </button>
          </>
        }
      />
      <TeacherDrawer open={state.teachVisible} onClose={() => engine.closeTeacher()} page={page} steps={steps} />
      <MapZoomLightbox
        open={rt.zoomOpen}
        onClose={() => rt.setZoomOpen(false)}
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

/** 把 3D 拾取坐标（世界 XZ 或经纬度）统一换算成经纬度 */
export function pickToLonLat(xOrLon: number, zOrLat: number): { lon: number; lat: number } | null {
  if (xOrLon >= 60 && xOrLon <= 145 && zOrLat >= 0 && zOrLat <= 60) {
    return { lon: xOrLon, lat: zOrLat };
  }
  // 3D 中国沙盘世界坐标：CN = { lon0:73, lon1:135, lat0:17.5, lat1:54.5, worldW:28, worldD:22 }
  const lon = (xOrLon / 28 + 0.5) * (135 - 73) + 73;
  const lat = (0.5 - zOrLat / 22) * (54.5 - 17.5) + 17.5;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  return { lon, lat };
}
