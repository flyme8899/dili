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
      },
      closeFull() {
        setClosing(true);
      },
      togglePanel(open) {
        setPanel((current) => (open === undefined ? !current : open));
      },
      goStep(index) {
        const next = Math.max(0, Math.min(steps.length - 1, index));
        setStep(next);
        notify();
      },
      setView(key) {
        setView(key);
        setFreeCam(false);
        setViewSeq((value) => value + 1);
        notify();
      },
      reset() {
        setStep(0);
        setView(views[0] ?? 'front');
        setFreeCam(false);
        setResetSeq((value) => value + 1);
        setSpin(false);
        setPlay(false);
        setPop(false);
        setExtra(initialExtraRef.current);
        notify();
      },
      leaveView() {
        setFreeCam(true);
        notify();
      },
      closeTeacher() {
        setTeachVisible(false);
      },
      toggleSpin() {
        setSpin((value) => !value);
        notify();
      },
      togglePlay() {
        setPlay((value) => !value);
        notify();
      },
      togglePop() {
        setPop((value) => !value);
        notify();
      },
      patchState(partial) {
        if (typeof partial.step === 'number') setStep(partial.step);
        if (typeof partial.view === 'string') setView(partial.view);
        if (typeof partial.spin === 'boolean') setSpin(partial.spin);
        if (typeof partial.play === 'boolean') setPlay(partial.play);
        if (typeof partial.pop === 'boolean') setPop(partial.pop);
        if (typeof partial.panel === 'boolean') setPanel(partial.panel);
        if (typeof partial.teachVisible === 'boolean') setTeachVisible(partial.teachVisible);
        if (typeof partial.full === 'boolean') setFull(partial.full);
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
          stateRef.current = { ...stateRef.current, ...rest };
        }
        notify();
      },
    };
  }, [onPause2d, steps.length, views]);

  const openTheater = useCallback(() => {
    setFull(true);
    setClosing(false);
    setPanel(typeof window === 'undefined' ? true : window.innerWidth > 760);
  }, []);

  const closeTheater = useCallback(() => {
    setClosing(true);
  }, []);

  const showTeacher = useCallback(() => setTeachVisible(true), []);

  const setViewAndSync = useCallback(
    (key: string) => {
      engine.setView(key);
    },
    [engine],
  );

  const patchExtra = useCallback((partial: Record<string, unknown>) => {
    setExtra((current) => {
      const next = { ...current, ...partial };
      stateRef.current = { ...stateRef.current, ...partial };
      return next;
    });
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
    setStep,
    setView: setViewAndSync,
    setSpin,
    setPlay,
    setPop,
    setPanel,
    patchExtra,
    resetExtra,
  };
}
