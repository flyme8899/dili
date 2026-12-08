import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  LabEngine3DBridge,
  LegendItem,
  TheaterViewOption,
} from '@/contracts/scene3d';
import type { CatalogPage } from '@/data/catalog';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { Theater3D } from '@/components/lab/Theater3D';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { visitPage } from '@/utils/storage';
import { useLabEngine, type LabEngineState } from '../shared/useLabEngine';
import './_lessonKit.css';

export interface LessonRuntimeOptions {
  page: CatalogPage;
  steps: readonly string[];
  /** 传入空数组即为纯 2D 实验。 */
  views?: readonly TheaterViewOption[];
  initialExtra?: Record<string, unknown>;
  legend?: (step: number) => ReadonlyArray<LegendItem>;
  /** 复位时清空本课自己的局部 UI 状态。 */
  onReset?: () => void;
  /** 空格 / P 键对应的本课主播放动作。 */
  onPlay?: (step: number) => void;
}

export interface LessonRuntime {
  page: CatalogPage;
  steps: readonly string[];
  views: readonly TheaterViewOption[];
  state: LabEngineState;
  displayState: LabEngineState;
  engine: LabEngine3DBridge<LabEngineState>;
  paused2d: boolean;
  zoomOpen: boolean;
  setZoomOpen: (open: boolean) => void;
  reset: () => void;
  setStep: (step: number) => void;
  openTheater: () => void;
  showTeacher: () => void;
  patchExtra: (partial: Record<string, unknown>) => void;
  resetExtra: () => void;
}

/**
 * 7a 每课共用的状态壳：实验引擎、标题/访问记录、剧场深链、播放快捷键与复位。
 * 各课只需要负责自己的 2D 舞台和右侧控制台内容。
 */
export function useLessonRuntime({
  page,
  steps,
  views = [],
  initialExtra,
  legend,
  onReset,
  onPlay,
}: LessonRuntimeOptions): LessonRuntime {
  const [paused2d, setPaused2d] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const viewKeys = useMemo(() => views.map(([key]) => key), [views]);
  const engineApi = useLabEngine({
    page,
    steps,
    views: viewKeys.length ? viewKeys : ['front'],
    onPause2d: setPaused2d,
    initialExtra,
  });
  const { state, engine } = engineApi;

  useEffect(() => {
    document.title = `${page.lab} · 粒子先生的地理小册`;
    visitPage(page);
    if (new URLSearchParams(window.location.search).get('theater') === '1') {
      engineApi.openTheater();
    }
    return () => {
      document.title = '粒子先生的地理小册';
    };
    // 只在进入本课时执行一次；engineApi 每次渲染都是新对象，不能作为依赖。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  useEffect(() => {
    const onLabPlay = () => onPlay?.(state.step);
    window.addEventListener('lab-play', onLabPlay);
    return () => window.removeEventListener('lab-play', onLabPlay);
  }, [onPlay, state.step]);

  const displayState = useMemo(
    () => (legend ? { ...state, legend: legend(state.step) } : state),
    [legend, state],
  );

  const reset = useCallback(() => {
    engineApi.engine.reset();
    setZoomOpen(false);
    onReset?.();
  }, [engineApi.engine, onReset]);

  return {
    page,
    steps,
    views,
    state,
    displayState,
    engine,
    paused2d,
    zoomOpen,
    setZoomOpen,
    reset,
    setStep: engineApi.setStep,
    openTheater: engineApi.openTheater,
    showTeacher: engineApi.showTeacher,
    patchExtra: engineApi.patchExtra,
    resetExtra: engineApi.resetExtra,
  };
}

export interface LessonBookProps {
  runtime: LessonRuntime;
  stage: ReactNode;
  notes: ReactNode;
  stageFooter?: ReactNode;
  zoomTitle?: string;
  zoomContent?: ReactNode;
  /** 需要额外桥接方法时传入。 */
  bridge?: LabEngine3DBridge<LabEngineState>;
  /** 需要在剧场里覆盖图例等字段时传入。 */
  theaterState?: LabEngineState;
  onTogglePlay?: () => void;
  playActive?: boolean;
  playLabels?: readonly [offLabel: string, onLabel: string];
}

export function LessonBook({
  runtime,
  stage,
  notes,
  stageFooter,
  zoomTitle,
  zoomContent,
  bridge,
  theaterState,
  onTogglePlay,
  playActive,
  playLabels,
}: LessonBookProps) {
  const { page, steps, views, state, engine } = runtime;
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
            <button
              type="button"
              className="zoom-btn"
              onClick={() => runtime.setZoomOpen(true)}
              title="放大看图"
            >
              放大
            </button>
          </>
        }
      />
      <TeacherDrawer
        open={state.teachVisible}
        onClose={() => engine.closeTeacher()}
        page={page}
        steps={steps}
      />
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
          state={theaterState ?? runtime.displayState}
          engine={bridge ?? engine}
          onStep={runtime.setStep}
          onSetView={engine.setView}
          onReset={runtime.reset}
          onClose={() => engine.finishClose()}
          onToggleTeacher={() => (state.teachVisible ? engine.closeTeacher() : runtime.showTeacher())}
          onTogglePlay={() => (onTogglePlay ? onTogglePlay() : engine.togglePlay?.())}
          playActive={playActive}
          playLabels={playLabels}
        />
      ) : null}
    </>
  );
}

export function LessonPager({
  step,
  total,
  onStep,
}: {
  step: number;
  total: number;
  onStep: (step: number) => void;
}) {
  return (
    <div className="pager">
      <button type="button" disabled={step === 0} onClick={() => onStep(step - 1)}>
        ← 上一步
      </button>
      <span>
        {Array.from({ length: total }, (_, index) => (
          <i key={index} className={index === step ? 'on' : undefined} />
        ))}
      </span>
      <button type="button" disabled={step === total - 1} onClick={() => onStep(step + 1)}>
        下一步 →
      </button>
    </div>
  );
}

export function LessonNotesHead({
  step,
  total,
  title,
  lead,
}: {
  step: number;
  total: number;
  title: string;
  lead: string;
}) {
  return (
    <div className="n-head">
      <span className="n-step">
        知识点 <b>{step + 1}</b> / {total}
      </span>
      <h2 className="n-sub">{title}</h2>
      <p className="n-lead">{lead}</p>
    </div>
  );
}

export function LessonPoints({ page, step }: { page: CatalogPage; step: number }) {
  return (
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
  );
}

export function LessonThink({
  page,
  note,
}: {
  page: CatalogPage;
  note?: string;
}) {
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
          {note ? <p className="think-muted">{note}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

export function LessonQuiz({ page }: { page: CatalogPage }) {
  return <InteractiveQuiz page={page} />;
}

/** 稳定的取数器：只接受 state 中真实存在的类型，避免 3D 读取到 NaN。 */
export function numOf(
  state: LabEngineState,
  key: string,
  fallback: number,
): number {
  const value = state[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function boolOf(
  state: LabEngineState,
  key: string,
  fallback: boolean,
): boolean {
  const value = state[key];
  return typeof value === 'boolean' ? value : fallback;
}

export function strOf(
  state: LabEngineState,
  key: string,
  fallback: string,
): string {
  const value = state[key];
  return typeof value === 'string' && value ? value : fallback;
}
