/**
 * `/japan` 日本 · 多火山地震的岛国（7b Wave 2-2D-B）
 * 3D 联动：sectionLat, subductProgress, showQuakes, resourceType · 视角 islands/subduction/industry
 */
import { useCallback, useMemo, useRef } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  JAPAN_ISLANDS,
  JAPAN_PYRAMID,
  JAPAN_QUAKES,
  JAPAN_RESOURCES,
  japanHonshuProfile,
} from './_dataB';
import {
  BLUE,
  GOLD,
  GREEN,
  INK,
  LAND,
  NotesBody,
  NotesHead,
  RED,
  RegionalLabShell,
  SEA,
  STAGE_H,
  STAGE_W,
  StageShell,
  TerrainProfile,
  createRegionProj,
  formatLat,
  pointerLonLat,
  useLandPaths,
  useRegionalLesson,
  extraRecord,
  pillItems,
  viewPillItems,
  createStepPlayHandlers,
  clamp,
} from './_sharedB';

const page = pageBySlug.get('japan')!;
const STEPS = ['四大岛与地形剖面', '地震火山与俯冲带', '人口老龄化金字塔', '资源进口与工业带'] as const;
const VIEWS: TheaterViewOption[] = [
  ['islands', '列岛全景', '列岛'],
  ['subduction', '俯冲剖面', '俯冲'],
  ['industry', '沿海工业带', '工业'],
];
const BOX = { lon0: 127, lon1: 146, lat0: 30, lat1: 46 };

interface JapanExtra {
  sectionLat: number;
  subductProgress: number;
  showQuakes: boolean;
  resourceType: string;
  year: number;
}

const INITIAL: JapanExtra = {
  sectionLat: 38,
  subductProgress: 0.35,
  showQuakes: true,
  resourceType: 'oil',
  year: 2024,
};

const STEP_DEFAULTS: Record<number, Partial<JapanExtra> & { view?: string }> = {
  0: { sectionLat: 36, view: 'islands' },
  1: { subductProgress: 0.55, showQuakes: true, view: 'subduction' },
  2: { year: 2024, view: 'islands' },
  3: { resourceType: 'oil', view: 'industry' },
};

const LEADS = [
  '日本由北海道、本州、四国、九州四大岛和附近小岛组成；横穿本州的地形剖面可见山地、平原与海沟。',
  '日本位于环太平洋火山地震带上，太平洋板块向欧亚板块俯冲，地震震源多分布在沿海至海沟一带。',
  '少子老龄化使劳动力减少、老年抚养比升高；对比 1950 与 2070 可看到“倒金字塔”趋势。',
  '资源贫乏需大量进口能源与矿产，工业集中在太平洋沿岸与濑户内海沿岸两大地带。',
];

function readExtra(state: LabEngineState): JapanExtra {
  return {
    sectionLat: typeof state.sectionLat === 'number' ? state.sectionLat : INITIAL.sectionLat,
    subductProgress: typeof state.subductProgress === 'number' ? state.subductProgress : INITIAL.subductProgress,
    showQuakes: typeof state.showQuakes === 'boolean' ? state.showQuakes : true,
    resourceType: typeof state.resourceType === 'string' ? state.resourceType : 'oil',
    year: typeof state.year === 'number' ? state.year : 2024,
  };
}

export default function JapanLab() {
  const land = useLandPaths();
  const proj = useMemo(() => createRegionProj(BOX), []);

  const legend = useCallback((step: number): LegendItem[] => {
    if (step === 0) return [['四大岛', GOLD, 'fill'], ['剖面线', '#b23a38', 'line']];
    if (step === 1) return [['震源点', '#ff8844', 'dot'], ['俯冲带', BLUE, 'line']];
    if (step === 2) return [['老年人口', '#c06f17', 'fill'], ['劳动年龄', GREEN, 'fill']];
    return [['进口航线', BLUE, 'line'], ['沿海工业带', '#ffd080', 'line']];
  }, []);

  const rtRef = useRef<ReturnType<typeof useRegionalLesson> | null>(null);
  const subDirRef = useRef(1);
  const yearDirRef = useRef(1);
  const resKeys = JAPAN_RESOURCES.map((r) => r.key);
  const resIdxRef = useRef(0);

  const playHandlers = useMemo(
    () =>
      createStepPlayHandlers({
        getEngine: () => rtRef.current!.engine,
        patch: (p) => rtRef.current!.patch(p),
        timers: {
          1: {
            tick: () => {
              const rt = rtRef.current!;
              const v = readExtra(rt.state).subductProgress + subDirRef.current * 0.06;
              if (v >= 1) {
                subDirRef.current = -1;
                rt.patch({ subductProgress: 1 });
              } else if (v <= 0) {
                subDirRef.current = 1;
                rt.patch({ subductProgress: 0 });
              } else rt.patch({ subductProgress: v });
            },
          },
          2: {
            ms: 320,
            tick: () => {
              const rt = rtRef.current!;
              let y = readExtra(rt.state).year + yearDirRef.current * 5;
              if (y >= 2070) {
                y = 2070;
                yearDirRef.current = -1;
              } else if (y <= 1950) {
                y = 1950;
                yearDirRef.current = 1;
              }
              rt.patch({ year: y });
            },
          },
          3: {
            ms: 1400,
            tick: () => {
              resIdxRef.current = (resIdxRef.current + 1) % resKeys.length;
              rtRef.current!.patch({ resourceType: resKeys[resIdxRef.current] });
            },
          },
        },
        onResetExtra: () => {
          subDirRef.current = 1;
          yearDirRef.current = 1;
          resIdxRef.current = 0;
        },
      }),
    [resKeys],
  );

  const rt = useRegionalLesson({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: extraRecord(INITIAL),
    legend,
    stepDefaults: (s) => STEP_DEFAULTS[s] ?? {},
    onPlay: playHandlers.onPlay,
    onStopPlay: playHandlers.stop,
    onReset: playHandlers.onReset,
    bridge: (engine) => ({
      pickAt3d(lon, lat) {
        const st = engine.state;
        const step = st.step;
        if (step === 0 || step === 1) engine.patchState?.({ sectionLat: lat });
        else if (step === 3) engine.patchState?.({ resourceType: lon < 135 ? 'coal' : 'oil' });
      },
    }),
  });
  rtRef.current = rt;

  const extra = readExtra(rt.state);
  const profile = japanHonshuProfile(extra.sectionLat);
  const cut = clamp01((extra.sectionLat - 33) / 10);

  const onMapPointer = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (rt.state.step >= 2) return;
      const ll = pointerLonLat(e, proj);
      if (!ll) return;
      rt.patch({ sectionLat: clamp(ll[1], 33, 43) });
    },
    [proj, rt],
  );

  const pyramid = JAPAN_PYRAMID[extra.year] ?? JAPAN_PYRAMID[2024];

  const stage = (
    <StageShell paused={rt.paused2d} legend={rt.displayState.legend} onMapPointer={onMapPointer} hud={
      <div className="n-readouts">
        <Readout label="剖面纬度" value={formatLat(extra.sectionLat)} tone="red" />
        {rt.state.step === 1 ? <Readout label="俯冲剖面" value={`${Math.round(extra.subductProgress * 100)}%`} tone="blue" /> : null}
        {rt.state.step === 2 ? <Readout label="年份" value={`${extra.year}`} tone="green" /> : null}
      </div>
    }>
      <rect width={STAGE_W} height={STAGE_H} fill={SEA} />
      <path d={proj.path(land) ?? ''} fill={LAND} stroke="#6b5a44" strokeWidth={0.6} />
      {JAPAN_ISLANDS.map((is) => {
        const [x, y] = proj.project(is.lon, is.lat);
        return (
          <g key={is.id}>
            <circle cx={x} cy={y} r={6} fill={GOLD} opacity={0.35} />
            <text x={x + 8} y={y + 4} fontSize={11} fill={INK} className="r7b-label">
              {is.name}
            </text>
          </g>
        );
      })}
      {rt.state.step === 0 || rt.state.step === 1 ? (
        <line
          x1={proj.project(128, extra.sectionLat)[0]}
          y1={proj.project(128, extra.sectionLat)[1]}
          x2={proj.project(145, extra.sectionLat)[0]}
          y2={proj.project(145, extra.sectionLat)[1]}
          stroke={RED}
          strokeWidth={2}
          strokeDasharray="6 4"
        />
      ) : null}
      {rt.state.step === 1 && extra.showQuakes
        ? JAPAN_QUAKES.map(([lon, lat, depth, yr], i) => {
            const [x, y] = proj.project(lon, lat);
            const r = 3 + depth * 0.06;
            return (
              <g key={i}>
                <circle cx={x} cy={y} r={r} fill="#ff8844" opacity={0.75} />
                <title>{`${yr} 年 · 深度 ${depth} km`}</title>
              </g>
            );
          })
        : null}
      {rt.state.step === 3 ? (() => {
        const a = proj.project(55, 24);
        const b = proj.project(138, 34);
        return (
          <path
            d={`M${a[0]},${a[1]} L${b[0]},${b[1]}`}
            fill="none"
            stroke={extra.resourceType === 'oil' ? '#58a8e8' : '#e8a848'}
            strokeWidth={2.5}
            strokeDasharray="8 5"
            opacity={0.85}
          />
        );
      })() : null}
    </StageShell>
  );

  const notes = (
  <>
    <NotesHead steps={STEPS} step={rt.state.step} lead={LEADS[rt.state.step] ?? ''} />
    <NotesBody
      page={page}
      steps={STEPS}
      step={rt.state.step}
      onStep={rt.setStep}
      thinkOpen={rt.thinkOpen}
      onToggleThink={() => rt.setThinkOpen(!rt.thinkOpen)}
    >
      {rt.state.step === 0 || rt.state.step === 1 ? (
        <ControlSection title="本州剖面纬度" note="拖动或点地图；与 3D 剖面纬度同步">
          <TickSlider
            label="剖面纬度"
            min={33}
            max={43}
            step={0.5}
            value={extra.sectionLat}
            unit={` · ${formatLat(extra.sectionLat)}`}
            onChange={(v) => rt.patch({ sectionLat: v })}
          />
          <div className="r7b-panel">
            <div className="r7b-chart ar640x140">
              <TerrainProfile samples={profile} cut={cut} sea={0} />
            </div>
          </div>
        </ControlSection>
      ) : null}

      {rt.state.step === 1 ? (
        <>
          <ControlSection title="俯冲带剖面显现" note="俯冲进度 · 3D 板块动画">
            <TickSlider
              label="俯冲显现"
              min={0}
              max={1}
              step={0.05}
              value={extra.subductProgress}
              formatValue={(v) => String(Math.round(v * 100))}
              unit="%"
              onChange={(v) => rt.patch({ subductProgress: v })}
            />
          </ControlSection>
          <ToggleSwitch
            checked={extra.showQuakes}
            onChange={(c) => rt.patch({ showQuakes: c })}
            label="显示震源散点"
            hint="在地图与 3D 剖面显示震源分布"
          />
          <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={rt.setView} />
        </>
      ) : null}

      {rt.state.step === 2 ? (
        <ControlSection title="人口金字塔年份" note="1950–2070">
          <TickSlider label="年份" min={1950} max={2070} step={5} value={extra.year} onChange={(v) => rt.patch({ year: v })} />
          <div className="r7b-panel">
            <svg viewBox="0 0 320 160" className="r7b-chart ar320x160">
            {(['young', 'work', 'old'] as const).map((key, i) => {
              const w = pyramid[key];
              const colors = { young: GREEN, work: BLUE, old: GOLD };
              const x0 = 160 - w * 2.5;
              const x1 = 160 + w * 2.5;
              const y = 20 + i * 44;
              return (
                <g key={key}>
                  <rect x={x0} y={y} width={160 - x0} height={36} fill={colors[key]} opacity={0.75} />
                  <rect x={160} y={y} width={x1 - 160} height={36} fill={colors[key]} opacity={0.75} />
                  <text x={8} y={y + 22} fontSize={10} fill={INK}>
                    {key === 'young' ? '0–14 岁' : key === 'work' ? '15–64 岁' : '65 岁+'}{' '}
                    {w}%
                  </text>
                </g>
              );
            })}
            </svg>
          </div>
        </ControlSection>
      ) : null}

      {rt.state.step === 3 ? (
        <>
          <ControlSection title="进口资源类型" note="原油 / 煤炭等">
            <PresetPills
              items={pillItems(JAPAN_RESOURCES.map((r) => [r.key, r.label] as const))}
              active={extra.resourceType}
              onSelect={(k) => rt.patch({ resourceType: k })}
            />
          </ControlSection>
          <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={rt.setView} />
        </>
      ) : null}
    </NotesBody>
  </>
  );

  return <RegionalLabShell rt={rt} stage={stage} notes={notes} />;
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}