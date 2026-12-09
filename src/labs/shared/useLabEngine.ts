import { useCallback, useMemo, useRef, useState } from 'react';
import type { BaseLab3DState, LabEngine3DBridge, LegendItem, Scene3DLabSlug } from '@/contracts/scene3d';
import type { CatalogPage } from '@/data/catalog';

export interface LabEngineState extends BaseLab3DState {
  readonly slug: Scene3DLabSlug | string;
  readonly stepTitle: string;
  readonly views: readonly string[];
}

export interface LabEngineOptions {
  readonly page: CatalogPage;
  readonly steps: readonly string[];
  readonly views: readonly string[];
  readonly onPause2d: (paused: boolean) => void;
  /** 实验特定的扩展状态（如 globe 的 lat/lon/cam、contour 的 flags 等）。 */
  readonly initialExtra?: Record<string, unknown>;
}

/**
 * 复位后的状态快照。只保留初始 extra 与外壳字段，
 * 避免把播放过程中写进 stateRef 的临时键（如 boatT）继续通知给 3D。
 */
export function projectResetState(
  previous: Pick<LabEngineState, 'slug' | 'views' | 'full' | 'closing' | 'panel' | 'teachVisible' | 'viewSeq' | 'legend'>,
  initialExtra: Record<string, unknown>,
  firstView: string,
  stepTitle: string,
  nextResetSeq: number,
): LabEngineState {
  const legend = Array.isArray(initialExtra.legend)
    ? (initialExtra.legend as LabEngineState['legend'])
    : previous.legend;
  return {
    ...initialExtra,
    slug: previous.slug,
    views: previous.views,
    legend,
    full: previous.full,
    closing: previous.closing,
    panel: previous.panel,
    teachVisible: previous.teachVisible,
    viewSeq: previous.viewSeq,
    step: 0,
    stepTitle,
    view: firstView,
    freeCam: false,
    resetSeq: nextResetSeq,
    spin: false,
    play: false,
    pop: false,
  };
}

/**
 * 通用实验状态引擎：实现 scene3d.ts 的 LabEngine3DBridge，
 * 让 2D 书页、右侧控制台、教师抽屉与 3D 剧场共享同一份状态。
 */
export function useLabEngine({ page, steps, views, onPause2d, initialExtra }: LabEngineOptions) {
  const [step, setStep] = useState(0);
  const [full, setFull] = useState(false);
  const [closing, setClosing] = useState(false);
  const [panel, setPanel] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth > 760));
  const [teachVisible, setTeachVisible] = useState(false);
  const [view, setView] = useState(views[0] ?? 'front');
  const [freeCam, setFreeCam] = useState(false);
  const [viewSeq, setViewSeq] = useState(0);
  const [resetSeq, setResetSeq] = useState(0);
  const [spin, setSpin] = useState(false);
  const [play, setPlay] = useState(false);
  const [pop, setPop] = useState(false);
  const initialExtraRef = useRef<Record<string, unknown>>(initialExtra ?? {});
  const [extra, setExtra] = useState<Record<string, unknown>>(() => initialExtraRef.current);

  const defaultLegend: ReadonlyArray<LegendItem> = useMemo(
    () => [
      [steps[step] ?? page.name, page.bookId === '7a' ? '#b23a38' : page.bookId === '7b' ? '#c06f17' : page.bookId === '8a' ? '#2b67a3' : '#3d7a4f', 'line'],
      [page.unit, '#e5b45a', 'dot'],
      ['当前步骤', '#2f261e', 'fill'],
    ],
    [page, step, steps],
  );

  const legend: ReadonlyArray<LegendItem> = Array.isArray(extra.legend)
    ? (extra.legend as ReadonlyArray<LegendItem>)
    : defaultLegend;

  const state: LabEngineState = {
    ...extra,
    slug: page.slug,
    views,
    step,
    stepTitle: steps[step] ?? page.name,
    full,
    closing,
    panel,
    teachVisible,
    view,
    freeCam,
    viewSeq,
    resetSeq,
    legend,
    spin,
    play,
    pop,
  };

  const stateRef = useRef(state);
  stateRef.current = state;
  const listeners = useRef(new Set<(next: LabEngineState) => void>());

  const clampStep = useCallback(
    (index: number) => {
      const max = Math.max(0, steps.length - 1);
      if (!Number.isFinite(index)) return 0;
      return Math.max(0, Math.min(max, Math.round(index)));
    },
    [steps.length],
  );

  const setStepSafe = useCallback(
    (index: number) => {
      const next = clampStep(index);
      const changed = next !== stateRef.current.step;
      setStep(next);
      if (changed) setPlay(false);
      stateRef.current = {
        ...stateRef.current,
        step: next,
        stepTitle: steps[next] ?? page.name,
        ...(changed ? { play: false } : null),
      };
    },
    [clampStep, page.name, steps],
  );

  const engine = useMemo<LabEngine3DBridge<LabEngineState>>(() => {
    const notify = () => {
      for (const listener of listeners.current) listener(stateRef.current);
    };
    return {
      get state() {
        return stateRef.current;
      },
      subscribe(listener) {
        listeners.current.add(listener);
        return () => listeners.current.delete(listener);
      },
      setPaused2d: onPause2d,
      finishClose() {
        setClosing(false);
        setFull(false);
        stateRef.current = { ...stateRef.current, closing: false, full: false };
      },
      closeFull() {
        setClosing(true);
        stateRef.current = { ...stateRef.current, closing: true };
      },
      togglePanel(open) {
        const next = open === undefined ? !stateRef.current.panel : open;
        setPanel(next);
        stateRef.current = { ...stateRef.current, panel: next };
      },
      goStep(index) {
        setStepSafe(index);
        notify();
      },
      setView(key) {
        const nextSeq = stateRef.current.viewSeq + 1;
        setView(key);
        setFreeCam(false);
        setViewSeq(nextSeq);
        stateRef.current = { ...stateRef.current, view: key, freeCam: false, viewSeq: nextSeq };
        notify();
      },
      reset() {
        const firstView = views[0] ?? 'front';
        const nextSeq = stateRef.current.resetSeq + 1;
        const next = projectResetState(
          stateRef.current,
          initialExtraRef.current,
          firstView,
          steps[0] ?? page.name,
          nextSeq,
        );
        setStep(0);
        setView(firstView);
        setFreeCam(false);
        setResetSeq(nextSeq);
        setSpin(false);
        setPlay(false);
        setPop(false);
        setExtra(initialExtraRef.current);
        stateRef.current = next;
        notify();
      },
      leaveView() {
        setFreeCam(true);
        stateRef.current = { ...stateRef.current, freeCam: true };
        notify();
      },
      closeTeacher() {
        setTeachVisible(false);
        stateRef.current = { ...stateRef.current, teachVisible: false };
      },
      toggleSpin() {
        const next = !stateRef.current.spin;
        setSpin(next);
        stateRef.current = { ...stateRef.current, spin: next };
        notify();
      },
      togglePlay() {
        const next = !stateRef.current.play;
        setPlay(next);
        stateRef.current = { ...stateRef.current, play: next };
        notify();
      },
      togglePop() {
        const next = !stateRef.current.pop;
        setPop(next);
        stateRef.current = { ...stateRef.current, pop: next };
        notify();
      },
      patchState(partial) {
        const nextPatch: Record<string, unknown> = {};
        if (typeof partial.step === 'number') {
          const nextStep = clampStep(partial.step);
          setStep(nextStep);
          nextPatch.step = nextStep;
          nextPatch.stepTitle = steps[nextStep] ?? page.name;
        }
        if (typeof partial.view === 'string') {
          const nextSeq = stateRef.current.viewSeq + 1;
          setView(partial.view);
          setFreeCam(false);
          setViewSeq(nextSeq);
          nextPatch.view = partial.view;
          nextPatch.freeCam = false;
          nextPatch.viewSeq = nextSeq;
        }
        if (typeof partial.spin === 'boolean') {
          setSpin(partial.spin);
          nextPatch.spin = partial.spin;
        }
        if (typeof partial.play === 'boolean') {
          setPlay(partial.play);
          nextPatch.play = partial.play;
        }
        if (typeof partial.pop === 'boolean') {
          setPop(partial.pop);
          nextPatch.pop = partial.pop;
        }
        if (typeof partial.panel === 'boolean') {
          setPanel(partial.panel);
          nextPatch.panel = partial.panel;
        }
        if (typeof partial.teachVisible === 'boolean') {
          setTeachVisible(partial.teachVisible);
          nextPatch.teachVisible = partial.teachVisible;
        }
        if (typeof partial.full === 'boolean') {
          setFull(partial.full);
          nextPatch.full = partial.full;
        }
        const {
          step: _step,
          view: _view,
          spin: _spin,
          play: _play,
          pop: _pop,
          panel: _panel,
          teachVisible: _teachVisible,
          full: _full,
          ...rest
        } = partial;
        if (Object.keys(rest).length > 0) {
          setExtra((current) => ({ ...current, ...rest }));
          Object.assign(nextPatch, rest);
        }
        if (Object.keys(nextPatch).length > 0) {
          stateRef.current = { ...stateRef.current, ...nextPatch };
        }
        notify();
      },
    };
  }, [clampStep, onPause2d, page.name, setStepSafe, steps, views]);

  const openTheater = useCallback(() => {
    const defaultPanel = typeof window === 'undefined' ? true : window.innerWidth > 760;
    setFull(true);
    setClosing(false);
    setPanel(defaultPanel);
    stateRef.current = { ...stateRef.current, full: true, closing: false, panel: defaultPanel };
  }, []);

  const closeTheater = useCallback(() => {
    setClosing(true);
    stateRef.current = { ...stateRef.current, closing: true };
  }, []);

  const showTeacher = useCallback(() => {
    setTeachVisible(true);
    stateRef.current = { ...stateRef.current, teachVisible: true };
  }, []);

  const setViewAndSync = useCallback(
    (key: string) => {
      engine.setView(key);
    },
    [engine],
  );

  const patchExtra = useCallback((partial: Record<string, unknown>) => {
    stateRef.current = { ...stateRef.current, ...partial };
    setExtra((current) => ({ ...current, ...partial }));
    for (const listener of listeners.current) listener(stateRef.current);
  }, []);

  const resetExtra = useCallback(() => {
    setExtra(initialExtraRef.current);
    stateRef.current = { ...stateRef.current, ...initialExtraRef.current };
  }, []);

  return {
    state,
    engine,
    openTheater,
    closeTheater,
    showTeacher,
    setStep: setStepSafe,
    setView: setViewAndSync,
    setSpin,
    setPlay,
    setPop,
    setPanel,
    patchExtra,
    resetExtra,
  };
}
