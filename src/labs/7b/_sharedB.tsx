/**
 * 七年级下册 7b · Wave 2-2D-B 五课共用 2D 壳（japan / india / russia / mideast / westeurope）
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { geoMercator, geoPath, type GeoProjection } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import type { CatalogPage } from '@/data/catalog';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { Theater3D } from '@/components/lab/Theater3D';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { visitPage } from '@/utils/storage';
import { useLabEngine, type LabEngineState } from '../shared/useLabEngine';
import { WAVE_B_QUIZZES, type WaveBQuizItem } from './_dataB';

export const STAGE_W = 900;
export const STAGE_H = 620;
export const INK = '#2f261e';
export const SOFT = '#6f6150';
export const RED = '#b23a38';
export const GOLD = '#c06f17';
export const BLUE = '#2b67a3';
export const GREEN = '#3d7a4f';
export const SEA = '#b4cfda';
export const LAND = '#e6d7ae';

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const round1 = (v: number) => Math.round(v * 10) / 10;

export function formatLat(lat: number): string {
  if (Math.abs(lat) < 0.05) return '0°';
  return `${Math.abs(lat).toFixed(1)}°${lat > 0 ? 'N' : 'S'}`;
}
export function formatLon(lon: number): string {
  if (Math.abs(lon) < 0.05) return '0°';
  return `${Math.abs(lon).toFixed(1)}°${lon > 0 ? 'E' : 'W'}`;
}

/** ConsolePanel PresetPills 用的 { key, label } 列表 */
export function pillItems(entries: ReadonlyArray<readonly [string, string]>) {
  return entries.map(([key, label]) => ({ key, label }));
}

export function viewPillItems(views: readonly TheaterViewOption[]) {
  return views.map(([key, label]) => ({ key, label }));
}

export function extraRecord<T extends object>(extra: T): Record<string, unknown> {
  return extra as Record<string, unknown>;
}

/** 单步播放：用 interval 驱动 2D 参数，与 3D play 状态同步（支持切步/卸载时清理定时器） */
export function createStepPlayHandlers(options: {
  getEngine: () => LabEngine3DBridge<LabEngineState>;
  patch: (partial: Record<string, unknown>) => void;
  timers: Record<number, { ms?: number; tick: () => void }>;
  onResetExtra?: () => void;
}): { onPlay: (step: number) => void; onReset: () => void; stop: () => void } {
  const intervalRef = { current: null as ReturnType<typeof setInterval> | null };
  const stop = () => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    try {
      options.getEngine()?.patchState?.({ play: false });
    } catch {
      /* 卸载期间忽略 */
    }
  };
  return {
    onPlay(step) {
      const spec = options.timers[step];
      if (!spec) {
        options.getEngine().togglePlay?.();
        return;
      }
      if (intervalRef.current !== null) {
        stop();
        return;
      }
      options.getEngine().patchState?.({ play: true });
      intervalRef.current = setInterval(spec.tick, spec.ms ?? 90);
    },
    onReset() {
      stop();
      options.onResetExtra?.();
    },
    stop,
  };
}

export function RegionalLessonQuiz({ page }: { page: CatalogPage }) {
  const bank = WAVE_B_QUIZZES[page.slug];
  if (!bank?.length) return <InteractiveQuiz page={page} />;
  return <RegionalQuizDeck items={bank} unit={page.unit} />;
}

function RegionalQuizDeck({ items, unit }: { items: readonly WaveBQuizItem[]; unit: string }) {
  const [qIndex, setQIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const item = items[qIndex] ?? items[0];
  const done = picked !== null;
  return (
    <section className="quiz">
      <div className="quiz-head">
        <span>
          随堂小测 <b>{qIndex + 1}</b> / {items.length}
        </span>
        <b>{unit}</b>
      </div>
      <p className="quiz-q">{item.q}</p>
      <div className="quiz-options">
        {item.options.map((option, i) => {
          const state =
            picked === null ? undefined : i === item.answer ? 'correct' : i === picked ? 'wrong' : 'muted';
          return (
            <button key={option} type="button" className={state} onClick={() => setPicked(i)} disabled={done}>
              {option}
            </button>
          );
        })}
      </div>
      {done ? (
        <div className={`quiz-result${picked === item.answer ? ' ok' : ' no'}`}>
          <b>{picked === item.answer ? '答对了。' : `参考答案：${item.options[item.answer]}`}</b>
          {item.hint ? <span>{item.hint}</span> : null}
        </div>
      ) : null}
      {done && qIndex < items.length - 1 ? (
        <button
          type="button"
          className="think-q"
          style={{ marginTop: 8 }}
          onClick={() => {
            setQIndex((v) => v + 1);
            setPicked(null);
          }}
        >
          下一题 →
        </button>
      ) : null}
    </section>
  );
}

const STYLE_ID = 'r7b-stage-style';
const CSS = `
.r7b-stage{position:relative;flex:1;display:flex;flex-direction:column;gap:6px;min-height:420px;touch-action:none;user-select:none}
.r7b-stage.paused{opacity:.45;filter:blur(1px)}
.r7b-map{position:relative;width:100%;max-width:940px;margin:0 auto;aspect-ratio:900/620;overflow:hidden}
.r7b-svg{position:absolute;inset:0;width:100%;height:100%;display:block;overflow:visible;touch-action:none}
.r7b-legend{position:absolute;z-index:2;top:4px;left:6px;display:grid;gap:3px;padding:6px 9px;border:1px solid var(--paper-edge);border-radius:8px;background:color-mix(in srgb,var(--surface) 88%,transparent);font-family:var(--sans);font-size:9px;color:var(--soft);pointer-events:none;max-width:min(92%,340px)}
.r7b-legend span{display:flex;align-items:center;gap:5px}
.r7b-legend i{display:inline-block;width:14px;height:3px;border-radius:2px;background:var(--c,#2f261e)}
.r7b-legend i.dot{width:8px;height:8px;border-radius:50%}
.r7b-legend i.fill{width:12px;height:9px;border-radius:2px}
.r7b-label{font-family:var(--hand,"LXGW WenKai Screen",cursive);paint-order:stroke;stroke:rgba(251,247,236,.78);stroke-width:2.4px}
.r7b-panel{padding:8px 10px;border:1px solid var(--paper-edge);border-radius:8px;background:color-mix(in srgb,var(--surface) 92%,transparent)}
.r7b-panel h5{margin:0 0 4px;font-size:11px;color:var(--ink)}
.r7b-chart{width:100%;display:block}
.r7b-chart.ar640x140{aspect-ratio:640/140}
.r7b-chart.ar400x120{aspect-ratio:400/120}
.r7b-chart.ar360x80{aspect-ratio:360/80}
.r7b-chart.ar360x100{aspect-ratio:360/100}
.r7b-chart.ar320x70{aspect-ratio:320/70}
.r7b-chart.ar320x160{aspect-ratio:320/160}
@media (max-width:640px){
.r7b-legend{position:static;margin:0 0 4px;max-width:none;display:flex;flex-wrap:wrap;gap:4px 10px}
.r7b-map{display:flex;flex-direction:column}
.r7b-svg{position:relative;flex:1;min-height:200px}
}
`;

function injectStyle() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  document.head.appendChild(el);
}

export interface RegionBox {
  lon0: number;
  lon1: number;
  lat0: number;
  lat1: number;
}

export interface RegionProj {
  project: (lon: number, lat: number) => [number, number];
  invert: (x: number, y: number) => [number, number] | null;
  path: ReturnType<typeof geoPath>;
}

export function createRegionProj(box: RegionBox): RegionProj {
  const pad = 22;
  const bbox = {
    type: 'MultiPoint' as const,
    coordinates: [
      [box.lon0, box.lat0],
      [box.lon1, box.lat1],
    ],
  };
  const projection = geoMercator().fitExtent(
    [
      [pad, pad],
      [STAGE_W - pad, STAGE_H - pad],
    ],
    bbox,
  ) as GeoProjection;
  const path = geoPath(projection);
  return {
    project: (lon, lat) => projection([lon, lat]) as [number, number],
    invert: (x, y) => (projection.invert?.([x, y]) as [number, number] | null) ?? null,
    path,
  };
}

export function useLandPaths() {
  return useMemo(() => {
    const land = feature(
      land110m as unknown as Topology,
      (land110m as unknown as Topology).objects.land as GeometryCollection,
    );
    return land;
  }, []);
}

export function pointsPath(proj: RegionProj, pts: ReadonlyArray<readonly [number, number]>): string {
  if (!pts.length) return '';
  return pts
    .map((p, i) => {
      const xy = proj.project(p[0], p[1]);
      return `${i ? 'L' : 'M'}${xy[0].toFixed(1)},${xy[1].toFixed(1)}`;
    })
    .join('');
}

export function TerrainProfile({
  samples,
  cut,
  width = 640,
  height = 140,
  sea = 0,
}: {
  samples: ReadonlyArray<{ x: number; elev: number; label?: string }>;
  cut?: number;
  width?: number;
  height?: number;
  sea?: number;
}) {
  const pad = { l: 28, r: 8, t: 12, b: 22 };
  const minE = Math.min(sea, ...samples.map((s) => s.elev));
  const maxE = Math.max(...samples.map((s) => s.elev), 0.5);
  const sx = (x: number) => pad.l + x * (width - pad.l - pad.r);
  const sy = (e: number) => pad.t + ((maxE - e) / (maxE - minE || 1)) * (height - pad.t - pad.b);
  const d = samples
    .map((s, i) => `${i ? 'L' : 'M'}${sx(s.x).toFixed(1)},${sy(s.elev).toFixed(1)}`)
    .join('');
  const seaY = sy(sea);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="100%" role="img" aria-label="地形剖面">
      <rect x={pad.l} y={seaY} width={width - pad.l - pad.r} height={height - seaY - pad.b} fill="#b8d4e8" opacity={0.45} />
      <path d={d} fill="none" stroke="#6b5a44" strokeWidth="2.2" />
      <path
        d={`${d} L${sx(1).toFixed(1)},${seaY.toFixed(1)} L${sx(0).toFixed(1)},${seaY.toFixed(1)} Z`}
        fill="#c4a878"
        opacity={0.55}
      />
      {typeof cut === 'number' ? (
        <line
          x1={sx(cut)}
          x2={sx(cut)}
          y1={pad.t}
          y2={height - pad.b}
          stroke={RED}
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />
      ) : null}
      {samples
        .filter((s) => s.label)
        .map((s) => (
          <text key={s.label} x={sx(s.x)} y={sy(s.elev) - 6} fontSize="9" textAnchor="middle" fill={INK} className="r7b-label">
            {s.label}
          </text>
        ))}
    </svg>
  );
}

export function StageShell({
  paused,
  legend,
  children,
  hud,
  onMapPointer,
}: {
  paused: boolean;
  legend: ReadonlyArray<LegendItem>;
  children: ReactNode;
  hud?: ReactNode;
  onMapPointer?: (e: ReactPointerEvent<SVGSVGElement>) => void;
}) {
  useEffect(() => injectStyle(), []);
  return (
    <div className={`r7b-stage${paused ? ' paused' : ''}`}>
      <div className="r7b-map">
        {legend.length ? (
          <div className="r7b-legend" aria-hidden>
            {legend.map(([label, color, kind]) => (
              <span key={label}>
                <i className={kind === 'dot' ? 'dot' : kind === 'fill' ? 'fill' : undefined} style={{ ['--c' as string]: color }} />
                {label}
              </span>
            ))}
          </div>
        ) : null}
        <svg className="r7b-svg" viewBox={`0 0 ${STAGE_W} ${STAGE_H}`} onPointerDown={onMapPointer}>
          {children}
        </svg>
      </div>
      {hud}
    </div>
  );
}

export function pointerLonLat(
  e: ReactPointerEvent<SVGElement>,
  proj: RegionProj,
): [number, number] | null {
  const target = e.currentTarget as SVGElement;
  const svg =
    target.ownerSVGElement ?? (target instanceof SVGSVGElement ? target : null);
  if (!svg) return null;
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const loc = pt.matrixTransform(ctm.inverse());
  return proj.invert(loc.x, loc.y);
}

export interface RegionalLessonOptions {
  readonly page: CatalogPage;
  readonly steps: readonly string[];
  readonly views: readonly TheaterViewOption[];
  readonly initialExtra?: Record<string, unknown>;
  readonly legend: (step: number) => ReadonlyArray<LegendItem>;
  readonly stepDefaults?: (step: number) => Record<string, unknown>;
  readonly onPlay?: (step: number) => void;
  readonly onStopPlay?: () => void;
  readonly onReset?: () => void;
  readonly bridge?: (engine: LabEngine3DBridge<LabEngineState>) => Partial<LabEngine3DBridge<LabEngineState>>;
}

export interface RegionalLessonRuntime {
  page: CatalogPage;
  steps: readonly string[];
  views: readonly TheaterViewOption[];
  state: LabEngineState;
  displayState: LabEngineState;
  engine: LabEngine3DBridge<LabEngineState>;
  paused2d: boolean;
  zoomOpen: boolean;
  thinkOpen: boolean;
  setZoomOpen: (open: boolean) => void;
  setThinkOpen: (open: boolean) => void;
  patch: (partial: Record<string, unknown>) => void;
  setStep: (step: number) => void;
  setView: (view: string) => void;
  reset: () => void;
  openTheater: () => void;
  toggleTeacher: () => void;
  togglePlay: () => void;
}

export function useRegionalLesson(options: RegionalLessonOptions): RegionalLessonRuntime {
  const { page, steps, views, initialExtra, legend, stepDefaults, onPlay, onStopPlay, onReset, bridge } = options;
  const [paused2d, setPaused2d] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);
  const viewKeys = useMemo(() => views.map(([k]) => k), [views]);
  const engineApi = useLabEngine({ page, steps, views: viewKeys, onPause2d: setPaused2d, initialExtra });
  const { state, engine } = engineApi;
  const patch = useCallback((partial: Record<string, unknown>) => engineApi.patchExtra(partial), [engineApi]);
  const patchRef = useRef(patch);
  patchRef.current = patch;
  const engineApiRef = useRef(engineApi);
  engineApiRef.current = engineApi;
  const stepDefaultsRef = useRef(stepDefaults);
  stepDefaultsRef.current = stepDefaults;
  const onPlayRef = useRef(onPlay);
  onPlayRef.current = onPlay;
  const onStopPlayRef = useRef(onStopPlay);
  onStopPlayRef.current = onStopPlay;
  const onResetRef = useRef(onReset);
  onResetRef.current = onReset;
  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;
  const legendRef = useRef(legend);
  legendRef.current = legend;

  useEffect(() => {
    document.title = `${page.lab} · 粒子先生的地理小册`;
    visitPage(page);
    if (new URLSearchParams(window.location.search).get('theater') === '1') engineApiRef.current.openTheater();
    return () => {
      onStopPlayRef.current?.();
      document.title = '粒子先生的地理小册';
    };
  }, [page]);

  const step = state.step;
  const resetSeq = state.resetSeq;
  useEffect(() => {
    onStopPlayRef.current?.();
    const defaults = stepDefaultsRef.current?.(step);
    if (!defaults) return;
    const { view, ...rest } = defaults as Record<string, unknown> & { view?: unknown };
    if (Object.keys(rest).length > 0) patchRef.current(rest);
    if (typeof view === 'string' && view) engineApiRef.current.setView(view);
  }, [step, resetSeq]);

  const togglePlay = useCallback(() => {
    if (onPlayRef.current) onPlayRef.current(engineApi.engine.state.step);
    else engineApi.engine.togglePlay?.();
  }, [engineApi.engine]);

  useEffect(() => {
    const onKey = () => togglePlay();
    window.addEventListener('lab-play', onKey);
    return () => window.removeEventListener('lab-play', onKey);
  }, [togglePlay]);

  const reset = useCallback(() => {
    onStopPlayRef.current?.();
    engineApi.engine.reset();
    const defaults0 = stepDefaultsRef.current?.(0);
    if (defaults0) {
      const { view, ...rest } = defaults0 as Record<string, unknown> & { view?: unknown };
      if (Object.keys(rest).length > 0) patchRef.current(rest);
      if (typeof view === 'string' && view) engineApiRef.current.setView(view);
    }
    setZoomOpen(false);
    setThinkOpen(false);
    onResetRef.current?.();
  }, [engineApi.engine]);

  const toggleTeacher = useCallback(() => {
    if (engineApi.engine.state.teachVisible) engineApi.engine.closeTeacher();
    else engineApi.showTeacher();
  }, [engineApi]);

  const merged = useMemo<LabEngine3DBridge<LabEngineState>>(() => {
    const extra = bridgeRef.current?.(engine) ?? {};
    return { ...engine, ...extra, get state() { return engine.state; } };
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

export function RegionalLabShell({
  rt,
  stage,
  notes,
}: {
  rt: RegionalLessonRuntime;
  stage: ReactNode;
  notes: ReactNode;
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
          <button type="button" className="zoom-btn" onClick={() => rt.setZoomOpen(true)} title="放大看图">
            放大
          </button>
        }
      />
      <TeacherDrawer open={state.teachVisible} onClose={() => engine.closeTeacher()} page={page} steps={steps} />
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

export function NotesHead({ steps, step, lead }: { steps: readonly string[]; step: number; lead: string }) {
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
        <RegionalLessonQuiz page={page} />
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