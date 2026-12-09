/**
 * Wave 2-2D-C 区域地理实验共用外壳（仅本并行批次使用）。
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { CatalogPage } from '@/data/catalog';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import { Theater3D } from '@/components/lab/Theater3D';
import { visitPage } from '@/utils/storage';
import { useLabEngine, type LabEngineState } from '../shared/useLabEngine';
import type { LonLat, MapBounds } from './_dataC';

const CSS = `
.w7c-stage{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;gap:8px;min-height:420px;padding:10px 6px 12px;}
.w7c-mapwrap{position:relative;flex:1;min-height:300px;display:flex;align-items:center;justify-content:center;}
.w7c-map{width:100%;height:100%;max-height:100%;display:block;touch-action:none;user-select:none;}
.w7c-map.pick{cursor:crosshair;}
.w7c-sea{fill:#cfe3ea;}
.w7c-grat{fill:none;stroke:rgba(60,90,110,.22);stroke-width:.8;stroke-dasharray:3 4;}
.w7c-grat-label{font-family:var(--sans);font-size:11px;fill:rgba(60,90,110,.55);}
.w7c-land{fill:#f0e6c8;stroke:var(--ink);stroke-width:1.6;stroke-linejoin:round;}
.w7c-legend{position:absolute;left:8px;top:8px;z-index:3;display:flex;flex-wrap:wrap;gap:4px 10px;max-width:78%;padding:5px 9px;border:1px solid var(--paper-edge);border-radius:8px;background:color-mix(in srgb,var(--surface) 88%,transparent);font-family:var(--sans);font-size:11px;color:var(--soft);}
.w7c-legend span{display:inline-flex;align-items:center;gap:4px;}
.w7c-legend i{width:12px;height:8px;border-radius:2px;border:1px solid rgba(47,38,30,.25);}
.w7c-legend i.line{height:0;border:0;border-top:2px solid currentColor;border-radius:0;}
.w7c-legend i.dot{width:8px;height:8px;border-radius:50%;}
.w7c-readout{position:absolute;right:8px;top:8px;z-index:3;padding:5px 9px;border:1px solid var(--paper-edge);border-radius:8px;background:color-mix(in srgb,var(--surface) 90%,transparent);font-family:var(--sans);font-size:12px;color:var(--ink);text-align:right;}
.w7c-readout b{font-size:15px;color:var(--red);}
.w7c-readout small{display:block;color:var(--soft);font-size:11px;}
.w7c-panel{flex:0 0 auto;border:1px solid var(--paper-edge);border-radius:10px;background:color-mix(in srgb,var(--surface) 92%,transparent);padding:8px 10px;}
.w7c-panel h5{margin:0 0 6px;font-family:var(--sans);font-size:12px;font-weight:600;color:var(--soft);}
.w7c-panel svg{display:block;width:100%;height:auto;}
.w7c-chip{padding:4px 10px;border:1px solid var(--paper-edge);border-radius:999px;background:var(--surface);color:var(--ink);font-family:var(--sans);font-size:12px;cursor:pointer;}
.w7c-chip.on{border-color:#c06f17;color:#c06f17;box-shadow:0 0 0 2px rgba(192,111,23,.12);}
.w7c-hintline{font-family:var(--sans);font-size:12px;color:var(--soft);}
@media (max-width:640px){
.w7c-mapwrap{flex-direction:column;align-items:stretch;}
.w7c-legend{position:relative;left:auto;top:auto;z-index:3;max-width:100%;margin-bottom:6px;}
.w7c-readout{position:relative;right:auto;top:auto;z-index:3;text-align:left;margin-bottom:6px;}
.w7c-panel svg{min-height:88px;}
.w7c-stage{min-height:360px;}
}
`;

function useW7cStyles(): void {
  useEffect(() => {
    if (document.getElementById('w7c-style')) return;
    const el = document.createElement('style');
    el.id = 'w7c-style';
    el.textContent = CSS;
    document.head.appendChild(el);
  }, []);
}

export interface Proj {
  readonly w: number;
  readonly h: number;
  readonly x: (lon: number) => number;
  readonly y: (lat: number) => number;
  readonly lon: (px: number) => number;
  readonly lat: (py: number) => number;
}

export function createProj(bounds: MapBounds, w: number, h: number): Proj {
  const sx = w / (bounds.lon1 - bounds.lon0);
  const sy = h / (bounds.lat1 - bounds.lat0);
  return {
    w,
    h,
    x: (lon) => (lon - bounds.lon0) * sx,
    y: (lat) => (bounds.lat1 - lat) * sy,
    lon: (px) => bounds.lon0 + px / sx,
    lat: (py) => bounds.lat1 - py / sy,
  };
}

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

export function MapLegend({ items }: { items: ReadonlyArray<LegendItem> }) {
  return (
    <div className="w7c-legend">
      {items.map(([label, color, kind]) => (
        <span key={`${label}-${kind ?? ''}`}>
          <i
            className={kind === 'line' ? 'line' : kind === 'dot' ? 'dot' : undefined}
            style={kind === 'line' ? { color } : { background: color }}
          />
          {label}
        </span>
      ))}
    </div>
  );
}

export function MapReadout({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return (
    <div className="w7c-readout">
      <span>{title}</span>
      <br />
      <b>{value}</b>
      {sub ? <small>{sub}</small> : null}
    </div>
  );
}

export function StageShell({ children }: { children: ReactNode }) {
  useW7cStyles();
  return <div className="w7c-stage">{children}</div>;
}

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
    <div className="w7c-mapwrap">
      {legend}
      {readout}
      {children}
    </div>
  );
}

export interface RegionMapProps {
  readonly bounds: MapBounds;
  readonly landPath: string;
  readonly width?: number;
  readonly height?: number;
  readonly onPick?: (lon: number, lat: number, phase: 'down' | 'move' | 'up') => void;
  readonly pickable?: boolean;
  readonly children?: (ctx: { proj: Proj; clipId: string }) => ReactNode;
}

export function RegionMap({ bounds, landPath, width = 960, height = 640, onPick, pickable, children }: RegionMapProps) {
  useW7cStyles();
  const svgRef = useRef<SVGSVGElement>(null);
  const rawId = useId();
  const clipId = `w7c-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const proj = useMemo(() => createProj(bounds, width, height), [bounds, width, height]);

  const graticule = useMemo(() => {
    const lines: { d: string; label: string; x: number; y: number }[] = [];
    const lonStep = (bounds.lon1 - bounds.lon0) / 6;
    const latStep = (bounds.lat1 - bounds.lat0) / 5;
    for (let i = 0; i <= 6; i += 1) {
      const lon = bounds.lon0 + lonStep * i;
      const x = proj.x(lon);
      lines.push({ d: `M${x.toFixed(1)},0L${x.toFixed(1)},${proj.h}`, label: `${Math.round(lon)}°`, x, y: 14 });
    }
    for (let j = 0; j <= 5; j += 1) {
      const lat = bounds.lat0 + latStep * j;
      const y = proj.y(lat);
      lines.push({ d: `M0,${y.toFixed(1)}L${proj.w},${y.toFixed(1)}`, label: `${Math.round(lat)}°`, x: 6, y: y - 4 });
    }
    return lines;
  }, [bounds, proj]);

  const toLonLat = useCallback(
    (clientX: number, clientY: number) => {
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

  return (
    <svg
      ref={svgRef}
      className={`w7c-map${pickable || onPick ? ' pick' : ''}`}
      viewBox={`0 0 ${proj.w} ${proj.h}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      onPointerDown={onPick ? handle('down') : undefined}
      onPointerMove={onPick ? handle('move') : undefined}
      onPointerUp={onPick ? handle('up') : undefined}
      onPointerCancel={onPick ? handle('up') : undefined}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={landPath} />
        </clipPath>
      </defs>
      <rect className="w7c-sea" x={0} y={0} width={proj.w} height={proj.h} />
      {graticule.map((g) => (
        <g key={g.label}>
          <path className="w7c-grat" d={g.d} />
          <text className="w7c-grat-label" x={g.x} y={g.y}>
            {g.label}
          </text>
        </g>
      ))}
      <path className="w7c-land" d={landPath} />
      {children ? children({ proj, clipId }) : null}
    </svg>
  );
}

export interface World7bLabOptions<T extends Record<string, unknown>> {
  readonly page: CatalogPage;
  readonly steps: readonly string[];
  readonly views: readonly TheaterViewOption[];
  readonly initial: T;
  readonly stepDefaults?: Record<number, Partial<T>>;
  readonly read: (state: LabEngineState) => T;
  readonly stepViews?: Record<number, string>;
}

export function useWorld7bLab<T extends Record<string, unknown>>(options: World7bLabOptions<T>) {
  const { page, steps, views, initial, stepDefaults, read, stepViews } = options;
  const [paused2d, setPaused2d] = useState(false);
  const onPause2d = useCallback((paused: boolean) => setPaused2d(paused), []);
  const viewKeys = useMemo(() => views.map(([key]) => key), [views]);
  const engineApi = useLabEngine({
    page,
    steps,
    views: viewKeys,
    onPause2d,
    initialExtra: initial as unknown as Record<string, unknown>,
  });
  const { state, engine } = engineApi;
  const extra = useMemo(() => read(state), [read, state]);
  const patch = useCallback(
    (partial: Partial<T>) => {
      engineApi.patchExtra(partial as Record<string, unknown>);
    },
    [engineApi],
  );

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
      engineApi.patchExtra(defaults as Record<string, unknown>);
    }
    const view = stepViewsRef.current?.[state.step];
    if (view) engineApi.setView(view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, state.resetSeq]);

  const reset = useCallback(() => {
    engineApi.engine.reset();
  }, [engineApi.engine]);

  const syncView = useCallback(
    (key: string, scenePatch?: Record<string, unknown>) => {
      engineApi.setView(key);
      if (scenePatch) engineApi.patchExtra(scenePatch);
    },
    [engineApi],
  );

  return { state, engine, engineApi, extra, patch, reset, paused2d, syncView };
}

export interface World7bShellProps {
  readonly page: CatalogPage;
  readonly steps: readonly string[];
  readonly views: readonly TheaterViewOption[];
  readonly state: LabEngineState;
  readonly engine: LabEngine3DBridge<LabEngineState>;
  readonly engineApi: ReturnType<typeof useWorld7bLab>;
  readonly onStep: (index: number) => void;
  readonly onSetView: (key: string) => void;
  readonly onReset: () => void;
  readonly onTogglePlay: () => void;
  readonly onToggleTeacher: () => void;
  readonly stage: ReactNode;
  readonly notes: ReactNode;
  readonly legend?: ReadonlyArray<LegendItem>;
  readonly zoomTitle?: string;
}

export function World7bShell({
  page,
  steps,
  views,
  state,
  engine,
  engineApi,
  onStep,
  onSetView,
  onReset,
  onTogglePlay,
  onToggleTeacher,
  stage,
  notes,
  legend,
  zoomTitle,
}: World7bShellProps) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const displayState = useMemo(() => (legend ? { ...state, legend } : state), [legend, state]);
  return (
    <>
      <LabBookLayout
        page={page}
        steps={steps}
        step={state.step}
        onStep={onStep}
        onOpen3d={engineApi.engineApi.openTheater}
        onReset={onReset}
        onTeach={onToggleTeacher}
        stage={stage}
        notes={notes}
        stageFooter={
          <button type="button" className="zoom-btn" onClick={() => setZoomOpen(true)} title="放大看图">
            放大
          </button>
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
        />
      ) : null}
    </>
  );
}

export function NotesTail({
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

export function ThinkBlock({ page, extra }: { page: CatalogPage; extra?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="think">
      <button type="button" className="think-q" onClick={() => setOpen((v) => !v)}>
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