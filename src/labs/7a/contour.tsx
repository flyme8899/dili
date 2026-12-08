import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pageBySlug } from '@/data/catalog';
import {
  ISLAND_BANDS,
  ISLAND_PARTS,
  ISLAND_PEAK,
  ISLAND_PEAK2,
  ISLAND_SADDLE,
  bandForHeight,
  islandHeight,
  landmark,
} from '@/data/island';
import type { LabEngine3DBridge, TheaterViewOption } from '@/contracts/scene3d';
import type { LabEngineState } from '@/labs/shared/useLabEngine';
import { useLabEngine } from '@/labs/shared/useLabEngine';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { Theater3D } from '@/components/lab/Theater3D';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import {
  ControlSection,
  PresetPills,
  Readout,
  TickSlider,
  ToggleSwitch,
} from '@/components/lab/ConsolePanel';
import { visitPage } from '@/utils/storage';
import {
  CONTOUR_ROUTES,
  ContourStage,
  PART_MARKS,
  paintContourMap,
  type ContourMapRect,
  type ContourSceneState,
  type UV,
} from './contourStage';
import './contour.css';

const page = pageBySlug.get('contour')!;

const STEP_KEYS = ['alt', 'line', 'part', 'tint'] as const;
type StepKey = (typeof STEP_KEYS)[number];

const LESSONS = [
  {
    key: 'alt',
    name: '海拔和相对高度',
    caption: '从海平面量起，小岛上每个地方都有自己的高度',
  },
  {
    key: 'line',
    name: '等高线',
    caption: '海水每涨 100 米，就在岸边留下一圈线',
  },
  {
    key: 'part',
    name: '山体的部位',
    caption: '在等高线地形图上找山峰、山脊、山谷、鞍部和陡崖',
  },
  {
    key: 'tint',
    name: '分层设色地形图',
    caption: '在等高线之间涂上颜色，一种颜色表示一段海拔',
  },
] as const;

const STEPS = LESSONS.map((lesson) => lesson.name);

const VIEWS: readonly TheaterViewOption[] = [
  ['side', '侧面看', '侧面'],
  ['tilt', '斜着看', '斜看'],
  ['top', '从正上方看', '正上方'],
];

const VIEW_KEYS = VIEWS.map(([key]) => key);

const INITIAL_EXTRA = {
  water: 0,
  interval: 100,
  tint: 0,
  part: null as string | null,
  flagA: [ISLAND_PEAK.u, ISLAND_PEAK.v] as [number, number],
  flagB: [0.45, 0.8] as [number, number],
  probe: null as [number, number] | null,
  allLines: true,
  kinds: true,
  routes: true,
  mark: 0,
};

const LIGHT = landmark('light');
const VILLAGE = landmark('village');

const COMPARES = [
  {
    key: 'peaks',
    label: '主峰 vs 东峰',
    a: [ISLAND_PEAK.u, ISLAND_PEAK.v] as UV,
    b: [ISLAND_PEAK2.u, ISLAND_PEAK2.v] as UV,
  },
  {
    key: 'top',
    label: '主峰 vs 渔村',
    a: [ISLAND_PEAK.u, ISLAND_PEAK.v] as UV,
    b: [VILLAGE.u, VILLAGE.v] as UV,
  },
  {
    key: 'light',
    label: '灯塔 vs 渔村',
    a: [LIGHT.u, LIGHT.v] as UV,
    b: [VILLAGE.u, VILLAGE.v] as UV,
  },
  {
    key: 'east',
    label: '东峰 vs 灯塔',
    a: [ISLAND_PEAK2.u, ISLAND_PEAK2.v] as UV,
    b: [LIGHT.u, LIGHT.v] as UV,
  },
] as const;

interface ChoiceQuestion {
  readonly q: string;
  readonly options: readonly string[];
  readonly answer: number;
  readonly why: string;
}

const ALT_QS: readonly ChoiceQuestion[] = [
  {
    q: '甲地海拔 1500 米，乙地海拔 600 米。两地的相对高度是多少？',
    options: ['900 米', '2100 米', '600 米'],
    answer: 0,
    why: '相对高度是两地海拔的差：1500 − 600 = 900 米。',
  },
  {
    q: '一座山峰海拔 2000 米，山脚下的村子海拔 400 米。山峰比村子高多少米？',
    options: ['400 米', '1600 米', '2400 米'],
    answer: 1,
    why: '比一比两地谁高、高多少，算的就是相对高度：2000 − 400 = 1600 米。',
  },
  {
    q: '某地的海拔是 −150 米，这说明什么？',
    options: ['比海平面高 150 米', '比海平面低 150 米', '比山脚低 150 米'],
    answer: 1,
    why: '海拔从海平面算起，海平面是 0 米。比海平面还低的地方，海拔写成负数。',
  },
  {
    q: '甲、乙两地的相对高度是 300 米，甲地海拔 500 米，乙地比甲地低。乙地海拔多少？',
    options: ['200 米', '300 米', '800 米'],
    answer: 0,
    why: '乙地比甲地低 300 米：500 − 300 = 200 米。',
  },
];

const LINE_QS: readonly ChoiceQuestion[] = [
  {
    q: '同一条等高线上的各点，海拔怎么样？',
    options: ['都相等', '越往东越高', '不一定'],
    answer: 0,
    why: '等高线就是把海拔相同的点连成的线，同一条线上的点海拔都相等。',
  },
  {
    q: '在等高距为 100 米的图上，A 点在 300 米和 400 米两条等高线之间。A 点的海拔可能是多少？',
    options: ['250 米', '350 米', '450 米'],
    answer: 1,
    why: 'A 点比 300 米高、比 400 米低，只能在 300—400 米之间。',
  },
  {
    q: '同一幅等高线地形图上，等高线越密集，说明坡怎么样？',
    options: ['越陡', '越缓', '和坡没关系'],
    answer: 0,
    why: '等高线密，说明走很短的水平距离就升高一个等高距，坡陡；等高线稀疏，坡缓。',
  },
  {
    q: '一幅图上相邻的两条等高线，一条是 200 米，一条是 400 米。这幅图的等高距是多少？',
    options: ['100 米', '200 米', '400 米'],
    answer: 1,
    why: '等高距是相邻两条等高线的高度差：400 − 200 = 200 米。',
  },
];

const TINT_QS: readonly ChoiceQuestion[] = [
  {
    q: '分层设色地形图上，蓝色一般表示什么？',
    options: ['海洋、湖泊等水域', '平原', '高山'],
    answer: 0,
    why: '蓝色表示水域，蓝色越深，水越深。',
  },
  {
    q: '小岛南边渔村一带涂的是绿色。这里的海拔大约在什么范围？',
    options: ['200 米以下', '500—1000 米', '1000 米以上'],
    answer: 0,
    why: '看图例：绿色是 0—200 米。',
  },
  {
    q: '从海边往主峰走，颜色从绿到黄、再到褐色。这说明海拔怎样变化？',
    options: ['越来越高', '越来越低', '没有变化'],
    answer: 0,
    why: '这幅图的图例从绿色到黄色、再到褐色，表示的海拔一段比一段高。',
  },
  {
    q: '小岛南部那片绿色的平地，海拔多在 200 米以下，地面平坦。它属于哪种地形？',
    options: ['山地', '平原', '丘陵'],
    answer: 1,
    why: '平原海拔多在 200 米以下，地面平坦开阔。',
  },
];

const PART_WHY: Record<string, string> = {
  甲: '甲处的等高线闭合，数值从中间向四周越来越小，是山峰（东峰）。',
  乙: '乙处的等高线向海拔低的地方（西南）凸出，是山脊。',
  丙: '丙处的等高线向海拔高的地方（北）凸出，是山谷，谷里还有一条小河。',
  丁: '丁处在主峰和东峰两座山峰之间，比两边的山峰低，是鞍部。',
  戊: '戊处有好几条等高线重叠在一起，是陡崖。',
};

const PART_ANSWER: Record<string, string> = Object.fromEntries(PART_MARKS.map((item) => [item.mark, item.answer]));

const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const bool = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

const uv = (value: unknown, fallback: UV): UV => {
  if (Array.isArray(value) && value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
    return [value[0], value[1]];
  }
  return fallback;
};

const sameUV = (a: UV, b: UV): boolean => Math.abs(a[0] - b[0]) < 0.008 && Math.abs(a[1] - b[1]) < 0.008;

function terrainType(height: number): string {
  if (height < 0) return '海洋';
  if (height < 200) return '平原';
  if (height < 500) return '丘陵';
  return '山地';
}

function stepKeyOf(step: number): StepKey {
  return STEP_KEYS[Math.max(0, Math.min(STEP_KEYS.length - 1, step))];
}

function sceneStateFrom(state: LabEngineState): ContourSceneState {
  const step = Math.max(0, Math.min(3, Math.round(num(state.step, 0))));
  const key = stepKeyOf(step);
  return {
    step,
    water: num(state.water, 0),
    interval: num(state.interval, 100),
    tint: num(state.tint, key === 'tint' ? 1 : 0) > 0.5,
    allLines: bool(state.allLines, true),
    part: typeof state.part === 'string' ? state.part : null,
    kinds: bool(state.kinds, true),
    routes: bool(state.routes, true),
    flagA: uv(state.flagA, [ISLAND_PEAK.u, ISLAND_PEAK.v]),
    flagB: uv(state.flagB, [VILLAGE.u, VILLAGE.v]),
    probe: Array.isArray(state.probe) ? uv(state.probe, [0, 0]) : null,
    labels: true,
  };
}

function ContourQuiz({ stepKey }: { stepKey: StepKey }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [partMark, setPartMark] = useState('甲');
  const [partPicked, setPartPicked] = useState<string | null>(null);

  useEffect(() => {
    setIndex(0);
    setPicked(null);
    setPartMark('甲');
    setPartPicked(null);
  }, [stepKey]);

  if (stepKey === 'part') {
    const answerKey = PART_ANSWER[partMark];
    return (
      <section className="quiz ct-quiz">
        <div className="quiz-head">
          <span>随堂小测 · 图上判读</span>
          <b>5 题</b>
        </div>
        <div className="ct-mark-tabs" role="tablist" aria-label="判读点">
          {PART_MARKS.map((item) => (
            <button
              key={item.mark}
              type="button"
              role="tab"
              aria-selected={partMark === item.mark}
              className={partMark === item.mark ? 'on' : undefined}
              onClick={() => {
                setPartMark(item.mark);
                setPartPicked(null);
              }}
            >
              {item.mark}
            </button>
          ))}
        </div>
        <p className="quiz-q">图中{partMark}处是什么山体部位？</p>
        <div className="quiz-options">
          {ISLAND_PARTS.map((item) => {
            const state =
              partPicked === null
                ? undefined
                : item.key === answerKey
                  ? 'correct'
                  : item.key === partPicked
                    ? 'wrong'
                    : 'muted';
            return (
              <button
                key={item.key}
                type="button"
                className={state}
                onClick={() => setPartPicked(item.key)}
                disabled={partPicked !== null}
              >
                {item.name}
              </button>
            );
          })}
        </div>
        {partPicked ? (
          <div className={`quiz-result${partPicked === answerKey ? ' ok' : ' no'}`}>
            <b>
              {partPicked === answerKey
                ? '答对了。'
                : `再想一想，答案是「${ISLAND_PARTS.find((item) => item.key === answerKey)?.name ?? ''}」。`}
            </b>
            <span>{PART_WHY[partMark]}</span>
          </div>
        ) : null}
      </section>
    );
  }

  const questions = stepKey === 'alt' ? ALT_QS : stepKey === 'line' ? LINE_QS : TINT_QS;
  const question = questions[index] ?? questions[0];
  return (
    <section className="quiz ct-quiz">
      <div className="quiz-head">
        <span>随堂小测 · {LESSONS.find((lesson) => lesson.key === stepKey)?.name}</span>
        <b>
          {index + 1} / {questions.length}
        </b>
      </div>
      <p className="quiz-q">{question.q}</p>
      <div className="quiz-options">
        {question.options.map((option, optionIndex) => {
          const state =
            picked === null
              ? undefined
              : optionIndex === question.answer
                ? 'correct'
                : optionIndex === picked
                  ? 'wrong'
                  : 'muted';
          return (
            <button
              key={option}
              type="button"
              className={state}
              onClick={() => setPicked(optionIndex)}
              disabled={picked !== null}
            >
              {option}
            </button>
          );
        })}
      </div>
      {picked !== null ? (
        <div className={`quiz-result${picked === question.answer ? ' ok' : ' no'}`}>
          <b>{picked === question.answer ? '答对了。' : `再想一想，答案是「${question.options[question.answer]}」。`}</b>
          <span>{question.why}</span>
        </div>
      ) : null}
      <div className="ct-quiz-nav">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => {
            setIndex((value) => Math.max(0, value - 1));
            setPicked(null);
          }}
        >
          ← 上一题
        </button>
        <button
          type="button"
          disabled={index >= questions.length - 1}
          onClick={() => {
            setIndex((value) => Math.min(questions.length - 1, value + 1));
            setPicked(null);
          }}
        >
          下一题 →
        </button>
      </div>
    </section>
  );
}

export default function ContourLab() {
  const [paused2d, setPaused2d] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [sheetZoom, setSheetZoom] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);
  const [focusMark, setFocusMark] = useState<string | null>(null);
  const onPause2d = useCallback((paused: boolean) => setPaused2d(paused), []);
  const engineApi = useLabEngine({
    page,
    steps: STEPS,
    views: VIEW_KEYS,
    onPause2d,
    initialExtra: INITIAL_EXTRA,
  });
  const { state } = engineApi;
  const stepKey = stepKeyOf(state.step);
  const tintOn = num(state.tint, stepKey === 'tint' ? 1 : 0) > 0.5;
  const water = num(state.water, 0);
  const interval = num(state.interval, 100);
  const flagA = uv(state.flagA, [ISLAND_PEAK.u, ISLAND_PEAK.v]);
  const flagB = uv(state.flagB, [VILLAGE.u, VILLAGE.v]);
  const probe = Array.isArray(state.probe) ? uv(state.probe, [0, 0]) : null;
  const part = typeof state.part === 'string' ? state.part : null;
  const allLines = bool(state.allLines, true);
  const kinds = bool(state.kinds, true);
  const routes = bool(state.routes, true);
  const play = Boolean(state.play);

  const stateRef = useRef(state);
  stateRef.current = state;
  const patchRef = useRef(engineApi.patchExtra);
  patchRef.current = engineApi.patchExtra;
  const viewRectRef = useRef<ContourMapRect | null>(null);
  const waterRef = useRef(water);
  waterRef.current = water;

  const sceneState = useMemo<ContourSceneState>(
    () => ({
      step: Math.round(num(state.step, 0)),
      water,
      interval,
      tint: tintOn,
      allLines,
      part,
      kinds,
      routes,
      flagA,
      flagB,
      probe,
      focusMark,
      labels: true,
    }),
    [allLines, flagA, flagB, focusMark, interval, kinds, part, probe, routes, state.step, tintOn, water],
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
  }, []);

  useEffect(() => {
    const key = stepKeyOf(state.step);
    setFocusMark(null);
    if (key === 'line') {
      patchRef.current({ water: 200, interval: 100, mark: 200, allLines: true, routes: true, tint: 0 });
      engineApi.engine.patchState?.({ pop: true });
    } else if (key === 'tint') {
      patchRef.current({ water: 0, tint: 1, kinds: true, mark: 0 });
      engineApi.engine.patchState?.({ pop: false });
    } else if (key === 'part') {
      patchRef.current({ water: 0, tint: 0, mark: 9999, part: stateRef.current.part ?? 'peak' });
      engineApi.engine.patchState?.({ pop: true });
    } else {
      patchRef.current({ water: 0, tint: 0, mark: 0 });
      engineApi.engine.patchState?.({ pop: true });
    }
  }, [state.step]);

  useEffect(() => {
    if (!play || stepKey !== 'line' || state.full) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      if (now - last >= 45) {
        last = now;
        const next = Math.round((waterRef.current + 12) % 1120);
        patchRef.current({ water: next, mark: next });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [play, state.full, stepKey]);

  useEffect(() => {
    if (stepKey !== 'line') return;
    if (Math.abs(water - num(stateRef.current.mark, 0)) > 0.5) {
      patchRef.current({ mark: water });
    }
  }, [stepKey, water]);

  useEffect(() => {
    const onPlay = () => engineApi.engine.togglePlay?.();
    window.addEventListener('lab-play', onPlay);
    return () => window.removeEventListener('lab-play', onPlay);
  }, [engineApi.engine]);

  const engine3d = useMemo(() => {
    const base = engineApi.engine;
    const proxy = Object.create(base) as LabEngine3DBridge<LabEngineState>;
    proxy.setFlagAt = (key, next) => {
      if (!next) return;
      patchRef.current({ [key === 'A' ? 'flagA' : 'flagB']: [next[0], next[1]] });
    };
    proxy.probeAt = (next) => {
      patchRef.current({ probe: [next[0], next[1]] });
    };
    proxy.pickPart = (next) => {
      patchRef.current({ part: next });
      setFocusMark(PART_MARKS.find((item) => item.answer === next)?.mark ?? null);
    };
    proxy.paintMap = (canvas) => {
      const rect = paintContourMap(canvas, sceneStateFrom(stateRef.current));
      return { x0: rect.x0, y0: rect.y0, x1: rect.x1, y1: rect.y1 };
    };
    proxy.bookView = () => {
      const rect = viewRectRef.current;
      if (!rect) return { az: 0, el: 62, ox: 0, oy: 0, w: 1, h: 1, s: 1 };
      return { az: 0, el: 62, ox: rect.x0, oy: rect.y0, w: rect.size, h: rect.size, s: 1 };
    };
    proxy.togglePop = () => {
      base.patchState?.({ pop: !Boolean(stateRef.current.pop) });
    };
    return proxy;
  }, [engineApi.engine]);

  const setFlag = useCallback((key: 'A' | 'B', next: UV) => {
    patchRef.current({ [key === 'A' ? 'flagA' : 'flagB']: [next[0], next[1]] });
  }, []);

  const setProbe = useCallback((next: UV) => {
    patchRef.current({ probe: [next[0], next[1]] });
  }, []);

  const setPart = useCallback((next: string) => {
    patchRef.current({ part: next });
    setFocusMark(PART_MARKS.find((item) => item.answer === next)?.mark ?? null);
  }, []);

  const setWater = useCallback((next: number) => {
    patchRef.current({ water: next, mark: next });
  }, []);

  const setIntervalValue = useCallback((next: number) => {
    patchRef.current({ interval: next });
  }, []);

  const setTint = useCallback((next: boolean) => {
    patchRef.current({ tint: next ? 1 : 0 });
  }, []);

  const setAllLines = useCallback((next: boolean) => {
    patchRef.current({ allLines: next });
  }, []);

  const setKinds = useCallback((next: boolean) => {
    patchRef.current({ kinds: next });
  }, []);

  const setRoutes = useCallback((next: boolean) => {
    patchRef.current({ routes: next });
  }, []);

  const onViewRect = useCallback((rect: ContourMapRect) => {
    viewRectRef.current = rect;
  }, []);

  const reset = useCallback(() => {
    engineApi.engine.reset();
    patchRef.current(INITIAL_EXTRA);
    setFocusMark(null);
    setZoomOpen(false);
    setSheetZoom(false);
    setThinkOpen(false);
  }, [engineApi.engine]);

  const lesson = LESSONS[Math.max(0, Math.min(3, state.step))];
  const activeCompare =
    COMPARES.find((item) => sameUV(item.a, flagA) && sameUV(item.b, flagB))?.key ?? 'custom';
  const aHeight = Math.round(islandHeight(flagA[0], flagA[1]));
  const bHeight = Math.round(islandHeight(flagB[0], flagB[1]));
  const diff = Math.abs(aHeight - bHeight);
  const probeHeight = probe ? islandHeight(probe[0], probe[1]) : null;
  const probeBand = probeHeight === null ? null : bandForHeight(probeHeight);
  const activePart = ISLAND_PARTS.find((item) => item.key === part) ?? null;
  const drawnContours = stepKey === 'line' ? Math.floor(water / interval) + 1 : 0;

  const stepControls = (
    <>
      {stepKey === 'alt' ? (
        <ControlSection title="比一比两处的高度" note="拖动小旗或选一组">
          <PresetPills
            items={COMPARES.map(({ key, label }) => ({ key, label }))}
            active={activeCompare}
            onSelect={(key) => {
              const pair = COMPARES.find((item) => item.key === key);
              if (!pair) return;
              patchRef.current({ flagA: [pair.a[0], pair.a[1]], flagB: [pair.b[0], pair.b[1]] });
              setFocusMark(null);
            }}
          />
          <div className="ct-flag-readouts">
            <Readout label="A 海拔" value={aHeight} unit=" 米" tone="red" />
            <Readout label="B 海拔" value={bHeight} unit=" 米" tone="blue" />
          </div>
        </ControlSection>
      ) : null}

      {stepKey === 'line' ? (
        <ControlSection title="让海水涨起来" note="每涨一个等高距留一圈线">
          <TickSlider label="海平面" value={water} min={0} max={1100} step={10} unit=" 米" onChange={setWater} />
          <PresetPills
            items={[
              { key: '50', label: '等高距 50 米' },
              { key: '100', label: '100 米' },
              { key: '200', label: '200 米' },
            ]}
            active={String(interval)}
            onSelect={(key) => setIntervalValue(Number(key))}
          />
          <ToggleSwitch checked={allLines} onChange={setAllLines} label="显示全部等高线" hint="把还没被海水淹到的线也淡淡画出来" />
          <ToggleSwitch checked={routes} onChange={setRoutes} label="比较甲、乙两条路线" hint="从 100 米爬到 500 米，谁更陡" />
          <ToggleSwitch checked={play} onChange={() => engineApi.engine.togglePlay?.()} label="自动涨水" hint="省去反复拖动，观察线一圈圈出现" />
        </ControlSection>
      ) : null}

      {stepKey === 'part' ? (
        <ControlSection title="选一个山体部位" note="也可以直接点图上的甲—戊">
          <div className="ct-part-cards">
            {ISLAND_PARTS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={part === item.key ? 'on' : undefined}
                onClick={() => setPart(item.key)}
                style={{ ['--pc' as string]: item.color }}
              >
                <i />
                <b>{item.name}</b>
              </button>
            ))}
          </div>
          {activePart ? (
            <p className="ct-part-hint">
              <b style={{ color: activePart.color }}>{activePart.name}</b>
              {activePart.hint}
            </p>
          ) : null}
        </ControlSection>
      ) : null}

      {stepKey === 'tint' ? (
        <>
          <ControlSection title="给地图上色" note="一种颜色表示一段海拔">
            <ToggleSwitch checked={tintOn} onChange={setTint} label="分层设色" hint="用 6 档颜色表示不同海拔" />
            <ToggleSwitch checked={kinds} onChange={setKinds} label="标出平原 / 丘陵 / 山地" hint="把地形类型写在图上" />
          </ControlSection>
          <div className="ct-band-legend">
            {ISLAND_BANDS.map((band) => (
              <div key={band.key} className={probeBand?.key === band.key ? 'on' : undefined}>
                <i style={{ background: band.color }} />
                <span>{band.label}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}

      <div className="n-readouts">
        {stepKey === 'alt' ? (
          <>
            <Readout label="相对高度" value={diff} unit=" 米" tone="green" />
            <Readout label="A 点" value={aHeight} unit=" 米" tone="red" />
            <Readout label="B 点" value={bHeight} unit=" 米" tone="blue" />
          </>
        ) : null}
        {stepKey === 'line' ? (
          <>
            <Readout label="海平面" value={Math.round(water)} unit=" 米" tone="blue" />
            <Readout label="等高距" value={interval} unit=" 米" tone="amber" />
            <Readout label="已留等高线" value={drawnContours} unit=" 圈" tone="red" />
          </>
        ) : null}
        {stepKey === 'part' ? (
          <>
            <Readout label="当前部位" value={activePart?.name ?? '未选'} tone="red" />
            <Readout label="图上判读" value={focusMark ? `${focusMark} 处` : '点击甲—戊'} tone="blue" />
            <Readout label="等高线" value="越密坡越陡" tone="green" />
          </>
        ) : null}
        {stepKey === 'tint' ? (
          <>
            <Readout label="探针海拔" value={probeHeight === null ? '点图测量' : Math.round(probeHeight)} unit={probeHeight === null ? '' : ' 米'} tone="red" />
            <Readout label="色带" value={probeBand?.label ?? '未测量'} tone="amber" />
            <Readout label="地形类型" value={probeHeight === null ? '—' : terrainType(probeHeight)} tone="green" />
          </>
        ) : null}
      </div>
    </>
  );

  const notes = (
    <>
      <div className="n-head">
        <span className="n-step">
          知识点 <b>{state.step + 1}</b> / 4
        </span>
        <h2 className="n-sub">{lesson.name}</h2>
        <p className="n-lead">
          {lesson.caption} · {page.sub}
        </p>
      </div>
      <div className="n-body">
        {stepControls}

        {stepKey === 'line' ? (
          <div className="ct-route-readouts">
            {CONTOUR_ROUTES.map((route) => (
              <div key={route.key} style={{ ['--rc' as string]: route.tone }}>
                <b>
                  {route.name} · {route.slopeLabel}
                </b>
                <span>
                  水平 {(route.run / 1000).toFixed(1)} km · 坡度约 {route.slope}%
                </span>
              </div>
            ))}
          </div>
        ) : null}

        <section className="points">
          <h4>教材知识点</h4>
          <ol>
            {page.points.map((point, index) => (
              <li
                key={point}
                className={index === Math.min(state.step, page.points.length - 1) ? 'on' : undefined}
              >
                <i>{index + 1}</i>
                <span>{point}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="think">
          <button type="button" className="think-q" onClick={() => setThinkOpen((open) => !open)}>
            <span>
              <em>想一想</em>
              {page.hint}
            </span>
            <b>{thinkOpen ? '收起解析' : '看解析'}</b>
          </button>
          {thinkOpen ? (
            <div className="think-a">
              <p>{page.play}</p>
              <p className="think-muted">
                先看等高线的疏密和弯曲方向，再把它和“山峰、山脊、山谷、鞍部、陡崖”一一对上。
              </p>
            </div>
          ) : null}
        </section>

        <ContourQuiz stepKey={stepKey} />
      </div>
      <div className="pager">
        <button type="button" disabled={state.step === 0} onClick={() => engineApi.setStep(state.step - 1)}>
          ← 上一步
        </button>
        <span>
          {STEPS.map((_, index) => (
            <i key={index} className={index === state.step ? 'on' : undefined} />
          ))}
        </span>
        <button
          type="button"
          disabled={state.step === STEPS.length - 1}
          onClick={() => engineApi.setStep(state.step + 1)}
        >
          下一步 →
        </button>
      </div>
    </>
  );

  return (
    <>
      <LabBookLayout
        page={page}
        steps={STEPS}
        step={state.step}
        onStep={engineApi.setStep}
        onOpen3d={engineApi.openTheater}
        onReset={reset}
        onTeach={() => (state.teachVisible ? engineApi.engine.closeTeacher() : engineApi.showTeacher())}
        stage={
          <ContourStage
            step={state.step}
            water={water}
            interval={interval}
            tint={tintOn}
            allLines={allLines}
            part={part}
            kinds={kinds}
            routes={routes}
            flagA={flagA}
            flagB={flagB}
            probe={probe}
            focusMark={focusMark}
            paused={paused2d}
            onFlag={setFlag}
            onProbe={setProbe}
            onPickPart={setPart}
            onViewRect={onViewRect}
          />
        }
        notes={notes}
        stageFooter={
          <>
            <button type="button" className="zoom-btn" onClick={() => setZoomOpen(true)} title="放大看等高线图">
              放大
            </button>
            <button type="button" className="zoom-btn" onClick={() => setSheetZoom(true)} title="看书页插图">
              书页
            </button>
          </>
        }
      />
      <TeacherDrawer
        open={state.teachVisible}
        onClose={() => engineApi.engine.closeTeacher()}
        page={page}
        steps={STEPS}
      />
      <MapZoomLightbox open={sheetZoom} onClose={() => setSheetZoom(false)} page={page} />
      <MapZoomLightbox
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        page={page}
        title="一座小岛 · 等高线地形图"
        content={
          <ContourStage
            step={sceneState.step}
            water={sceneState.water}
            interval={sceneState.interval}
            tint={sceneState.tint}
            allLines={sceneState.allLines}
            part={sceneState.part}
            kinds={sceneState.kinds}
            routes={sceneState.routes}
            flagA={sceneState.flagA}
            flagB={sceneState.flagB}
            probe={sceneState.probe}
            focusMark={sceneState.focusMark}
            onFlag={setFlag}
            onProbe={setProbe}
            onPickPart={setPart}
          />
        }
      />
      {state.full ? (
        <Theater3D
          page={page}
          steps={STEPS}
          views={VIEWS}
          state={state}
          engine={engine3d}
          onStep={engineApi.setStep}
          onSetView={engineApi.setView}
          onReset={reset}
          onClose={() => engine3d.finishClose()}
          onToggleTeacher={() => (state.teachVisible ? engine3d.closeTeacher() : engineApi.showTeacher())}
          onTogglePlay={() => engine3d.togglePlay?.()}
          playLabels={['自动涨水', '暂停涨水']}
          consoleExtra={stepControls}
        />
      ) : null}
    </>
  );
}
