/**
 * Wave 2-2D-A 共用舞台、投影与 3D 桥接（仅 asia / asiarivers / asiapop / malacca）。
 */
import {
  useCallback,
  useEffect,
  useMemo,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { geoEquirectangular, geoPath, type GeoProjection } from 'd3-geo';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { Theater3D } from '@/components/lab/Theater3D';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import type { LabEngineState } from '@/labs/shared/useLabEngine';
import {
  useLessonRuntime,
  type LessonRuntime,
} from '@/labs/7a/_lessonKit';
import '@/labs/7a/_lessonKit.css';

const STYLE_ID = 'lab7b-a-stage';

if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.a7-stage{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:440px;padding:4px;touch-action:none;user-select:none}
.a7-stage.paused{opacity:.45;filter:blur(1px)}
.a7-map{width:min(100%,720px);aspect-ratio:720/400;overflow:hidden;position:relative}
.a7-map svg{width:100%;height:100%;display:block;overflow:visible;filter:drop-shadow(0 12px 18px rgba(60,44,24,.1))}
.a7-readout{display:flex;flex-wrap:wrap;gap:8px 14px;justify-content:center;font-family:var(--sans);font-size:11px;color:var(--soft)}
.a7-readout b{color:var(--ink);font-weight:650}
.a7-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;border:1px solid var(--paper-edge);background:color-mix(in srgb,var(--surface) 90%,transparent)}
.a7-chip i{width:10px;height:10px;border-radius:50%;display:inline-block}
`;
  document.head.appendChild(style);
}

export const INK = '#2f261e';
export const SOFT = '#6f6150';
export const RED = '#b23a38';
export const GOLD = '#c06f17';
export const BLUE = '#2b67a3';
export const GREEN = '#2f7d4f';
export const SEA = '#b4cfda';

export function stageClass(paused: boolean): string {
  return paused ? 'a7-stage paused' : 'a7-stage';
}

export function useStepDefaults(
  runtime: LessonRuntime,
  defaults: Record<number, Record<string, unknown>>,
  stepViews?: Record<number, string>,
): void {
  const { state, patchExtra, engine } = runtime;
  useEffect(() => {
    const patch = defaults[state.step];
    if (patch) {
      const { view: viewKey, ...rest } = patch as Record<string, unknown> & { view?: string };
      if (Object.keys(rest).length > 0) patchExtra(rest);
      const vk = stepViews?.[state.step] ?? (typeof viewKey === 'string' ? viewKey : '');
      if (vk) engine.setView(vk);
    } else {
      const vk = stepViews?.[state.step];
      if (vk) engine.setView(vk);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, state.resetSeq]);
}

export function useEngineBridge(
  runtime: LessonRuntime,
  onPick?: (lon: number, lat: number, hitId?: string) => void,
): LabEngine3DBridge<LabEngineState> {
  const { engine } = runtime;
  return useMemo(() => {
    if (!onPick) return engine;
    return {
      ...engine,
      get state() {
        return engine.state;
      },
      pickAt3d: (lon, lat, hitId) => onPick(lon, lat, hitId),
    };
  }, [engine, onPick]);
}

export interface AsiaLabShellOptions {
  page: LessonRuntime['page'];
  steps: readonly string[];
  views: readonly TheaterViewOption[];
  initialExtra?: Record<string, unknown>;
  stepDefaults?: Record<number, Record<string, unknown>>;
  stepViews?: Record<number, string>;
  legend?: (step: number) => ReadonlyArray<LegendItem>;
  onPlay?: (step: number) => void;
  onReset?: () => void;
  onPick?: (lon: number, lat: number, hitId?: string) => void;
}

export function useAsiaLab(options: AsiaLabShellOptions) {
  const runtime = useLessonRuntime({
    page: options.page,
    steps: options.steps,
    views: options.views,
    initialExtra: options.initialExtra,
    onPlay: options.onPlay,
    onReset: options.onReset,
  });
  useStepDefaults(runtime, options.stepDefaults ?? {}, options.stepViews);
  const bridge = useEngineBridge(runtime, options.onPick);
  const displayState = useMemo(
    () => (options.legend ? { ...runtime.state, legend: options.legend(runtime.state.step) } : runtime.state),
    [options.legend, runtime.state],
  );
  const togglePlay = useCallback(() => {
    if (options.onPlay) options.onPlay(runtime.state.step);
    else runtime.engine.togglePlay?.();
  }, [options.onPlay, runtime.engine, runtime.state.step]);
  return { runtime, bridge, displayState, views: options.views, togglePlay };
}

export function AsiaLessonBook({
  runtime,
  views,
  bridge,
  displayState,
  stage,
  notes,
  stageFooter,
  zoomTitle,
  zoomContent,
  onTogglePlay,
}: {
  runtime: LessonRuntime;
  views: readonly TheaterViewOption[];
  bridge?: LabEngine3DBridge<LabEngineState>;
  displayState?: LabEngineState;
  stage: ReactNode;
  notes: ReactNode;
  stageFooter?: ReactNode;
  zoomTitle?: string;
  zoomContent?: ReactNode;
  onTogglePlay?: () => void;
}) {
  const { page, steps, state, engine } = runtime;
  const theaterState = displayState ?? state;
  return (
    <>
      <LabBookLayout
        page={page}
        steps={steps}
        step={state.step}
        onStep={runtime.setStep}
        onOpen3d={runtime.openTheater}
        onReset={runtime.reset}
        onTeach={() => (state.teachVisible ? engine.closeTeacher() : runtime.showTeacher())}
        stage={stage}
        notes={notes}
        stageFooter={
          <>
            {stageFooter}
            <button type="button" className="zoom-btn" onClick={() => runtime.setZoomOpen(true)} title="放大看图">
              放大
            </button>
          </>
        }
      />
      <TeacherDrawer open={state.teachVisible} onClose={() => engine.closeTeacher()} page={page} steps={steps} />
      <MapZoomLightbox
        open={runtime.zoomOpen}
        onClose={() => runtime.setZoomOpen(false)}
        page={page}
        title={zoomTitle ?? `${page.lab} · 实时矢量放大`}
        content={zoomContent ?? stage}
      />
      {state.full && views.length > 0 ? (
        <Theater3D
          page={page}
          steps={steps}
          views={views}
          state={theaterState}
          engine={bridge ?? engine}
          onStep={runtime.setStep}
          onSetView={engine.setView}
          onReset={runtime.reset}
          onClose={() => engine.finishClose()}
          onToggleTeacher={() => (state.teachVisible ? engine.closeTeacher() : runtime.showTeacher())}
          onTogglePlay={() => (onTogglePlay ? onTogglePlay() : engine.togglePlay?.())}
        />
      ) : null}
    </>
  );
}

export function MapStage({
  paused,
  children,
  footer,
}: {
  paused: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className={stageClass(paused)}>
      <div className="a7-map">{children}</div>
      {footer}
    </div>
  );
}

export function ReadoutChips({ items }: { items: ReadonlyArray<{ label: string; value: string; color?: string }> }) {
  return (
    <div className="a7-readout">
      {items.map((item) => (
        <span key={item.label} className="a7-chip">
          {item.color ? <i style={{ background: item.color }} /> : null}
          {item.label}：<b>{item.value}</b>
        </span>
      ))}
    </div>
  );
}

/** 亚洲沙盘与全球投影 */
export const ASIA_PROJ: GeoProjection = geoEquirectangular()
  .scale(520)
  .translate([360, 220])
  .center([95, 25]);

export const WORLD_PROJ: GeoProjection = geoEquirectangular().scale(130).translate([360, 200]).center([10, 10]);

export const asiaPath = geoPath(ASIA_PROJ);
export const worldPath = geoPath(WORLD_PROJ);

/** 东南亚沙盘（对齐 scenes3d/7b malacca 与 sea-CqdIyIsp.js 范围） */
export const SEA_PROJ: GeoProjection = geoEquirectangular().scale(780).translate([360, 235]).center([115, 8]);
export const seaPath = geoPath(SEA_PROJ);

export function projectXY(proj: GeoProjection, lon: number, lat: number): [number, number] | null {
  const p = proj([lon, lat]);
  if (!p) return null;
  return [p[0], p[1]];
}

export function invertLonLat(
  proj: GeoProjection,
  event: ReactPointerEvent<SVGSVGElement>,
): { lon: number; lat: number } | null {
  const svg = event.currentTarget;
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const pt = svg.createSVGPoint();
  pt.x = event.clientX;
  pt.y = event.clientY;
  const local = pt.matrixTransform(ctm.inverse());
  const ll = proj.invert?.([local.x, local.y]);
  if (!ll) return null;
  return { lon: ll[0], lat: ll[1] };
}

export function elevColor(m: number, dark: boolean): string {
  if (m < 0) return dark ? '#2a3d52' : SEA;
  if (m < 80) return dark ? '#4f6244' : '#e4f0d4';
  if (m < 300) return dark ? '#5a6b48' : '#c9dda8';
  if (m < 700) return dark ? '#6a7848' : '#b7cc86';
  if (m < 1200) return dark ? '#7d7344' : '#d2c07a';
  if (m < 2000) return dark ? '#8a7350' : '#c99a68';
  if (m < 3200) return dark ? '#9a6848' : '#b86b52';
  if (m < 4500) return dark ? '#a88880' : '#c4a090';
  return dark ? '#d0ccc8' : '#f4f1ec';
}

export function terrainRaster(
  lon0: number,
  lon1: number,
  lat0: number,
  lat1: number,
  cols: number,
  rows: number,
  sample: (lon: number, lat: number) => number,
  dark: boolean,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(cols, rows);
  for (let row = 0; row < rows; row += 1) {
    const lat = lat1 - ((row + 0.5) / rows) * (lat1 - lat0);
    for (let col = 0; col < cols; col += 1) {
      const lon = lon0 + ((col + 0.5) / cols) * (lon1 - lon0);
      const h = sample(lon, lat);
      const c = elevColor(h, dark);
      const i = (row * cols + col) * 4;
      const r = parseInt(c.slice(1, 3), 16);
      const g = parseInt(c.slice(3, 5), 16);
      const b = parseInt(c.slice(5, 7), 16);
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

export function useTerrainBg(
  deps: unknown[],
  lon0: number,
  lon1: number,
  lat0: number,
  lat1: number,
  sample: (lon: number, lat: number) => number,
): string {
  const dark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
  return useMemo(() => terrainRaster(lon0, lon1, lat0, lat1, 240, 150, sample, dark), [dark, ...deps]);
}

export function clipPathId(slug: string): string {
  return `${slug}-clip-${Math.random().toString(36).slice(2, 7)}`;
}

export const svgLabel: CSSProperties = {
  fontFamily: 'var(--hand, "LXGW WenKai Screen", cursive)',
  paintOrder: 'stroke',
  stroke: 'rgba(251,247,236,.75)',
  strokeWidth: 2,
};