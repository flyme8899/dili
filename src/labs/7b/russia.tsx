/**
 * `/russia` 俄罗斯 · 横跨亚欧的国家（7b Wave 2-2D-B）
 * 3D 联动：sectionLat, month, railProgress, energyLayer, showIce · view overview/slice/rail/arctic
 */
import { useCallback, useMemo, useRef } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import { MONTHS, RUSSIA_CLIMATE, RUSSIA_ENERGY, RUSSIA_RIVERS, RUSSIA_ZONES } from './_dataB';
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
  clamp,
  createRegionProj,
  formatLat,
  pointerLonLat,
  pointsPath,
  useLandPaths,
  useRegionalLesson,
  extraRecord,
  pillItems,
  viewPillItems,
  createStepPlayHandlers,
} from './_sharedB';

const page = pageBySlug.get('russia')!;
const STEPS = ['国土与等积圆锥', '西低东高与北流大河', '海冰与气候对比', '铁路油气管线与 LNG'] as const;
const VIEWS: TheaterViewOption[] = [
  ['overview', '俄罗斯全景', '全景'],
  ['slice', '纬线剖面', '剖面'],
  ['rail', '西伯利亚铁路', '铁路'],
  ['arctic', '北冰洋海冰', '海冰'],
];
const BOX = { lon0: 28, lon1: 142, lat0: 50, lat1: 72 };

const RAIL_PATH: ReadonlyArray<readonly [number, number]> = [
  [37.6, 55.7],
  [60, 57],
  [90, 58.5],
  [120, 62],
  [131.9, 43.1],
];

const RIVER_LINES: ReadonlyArray<{ name: string; pts: ReadonlyArray<readonly [number, number]> }> = [
  {
    name: '勒拿河',
    pts: [
      [128, 62],
      [120, 58],
      [115, 52],
    ],
  },
  {
    name: '叶尼塞河',
    pts: [
      [94, 66],
      [88, 58],
      [82, 52],
    ],
  },
  {
    name: '鄂毕河',
    pts: [
      [74, 64],
      [78, 58],
      [76, 52],
    ],
  },
];

interface RussiaExtra {
  sectionLat: number;
  month: number;
  railProgress: number;
  energyLayer: string;
  showIce: boolean;
}

const INITIAL: RussiaExtra = {
  sectionLat: 60,
  month: 7,
  railProgress: 0.2,
  energyLayer: 'rail',
  showIce: true,
};

const STEP_DEFAULTS: Record<number, Partial<RussiaExtra> & { view?: string }> = {
  0: { view: 'overview' },
  1: { sectionLat: 62, view: 'slice' },
  2: { month: 7, showIce: true, view: 'arctic' },
  3: { railProgress: 0.35, energyLayer: 'rail', view: 'rail' },
};

const LEADS = [
  '俄罗斯地跨亚欧，面积世界最大；用等积圆锥投影可把高纬地区面积扭曲减小，便于阅读国土轮廓。',
  '亚洲部分南高北低，鄂毕河、叶尼塞河、勒拿河自南向北注入北冰洋；沿纬线拖动可看地势变化。',
  '北冰洋沿岸海冰随月份消长，莫斯科与雅库茨克冬夏温差极大，体现大陆性气候。',
  '西伯利亚大铁路横贯东西，油气管线北输欧、东输亚太，亚马尔半岛 LNG 经北冰洋外运。',
];

function russiaProfile(lat: number) {
  const boost = (lat - 58) * 0.04;
  return [
    { x: 0, elev: 0.25, label: '东欧平原' },
    { x: 0.3, elev: 0.45, label: '西西伯利亚' },
    { x: 0.55, elev: 0.85 + boost, label: '中西伯利亚高原' },
    { x: 0.78, elev: 1.35 + boost, label: '东西伯利亚山地' },
    { x: 1, elev: 0.35, label: '北流河口' },
  ];
}

function iceOpacity(month: number, showIce: boolean): number {
  if (!showIce) return 0;
  const summerDip = month >= 5 && month <= 9 ? 1 - (1 - Math.abs(month - 7) / 2) * 0.5 : 1;
  return 0.35 + summerDip * 0.45;
}

function readExtra(state: LabEngineState): RussiaExtra {
  return {
    sectionLat: typeof state.sectionLat === 'number' ? state.sectionLat : INITIAL.sectionLat,
    month: typeof state.month === 'number' ? clamp(Math.round(state.month), 1, 12) : 7,
    railProgress: typeof state.railProgress === 'number' ? clamp(state.railProgress, 0, 1) : 0.2,
    energyLayer: typeof state.energyLayer === 'string' ? state.energyLayer : 'rail',
    showIce: typeof state.showIce === 'boolean' ? state.showIce : true,
  };
}

export default function RussiaLab() {
  const land = useLandPaths();
  const proj = useMemo(() => createRegionProj(BOX), []);

  const legend = useCallback((step: number): LegendItem[] => {
    if (step === 0) return [['国土轮廓', GOLD, 'fill'], ['乌拉尔分界', RED, 'line']];
    if (step === 1) return [['北流大河', BLUE, 'line'], ['剖面纬线', RED, 'line']];
    if (step === 2) return [['海冰范围', '#cfe8f8', 'fill'], ['气温对比', GREEN, 'line']];
    return [['铁路', RED, 'line'], ['油气管线', GOLD, 'line']];
  }, []);

  const rtRef = useRef<ReturnType<typeof useRegionalLesson> | null>(null);
  const railDirRef = useRef(1);
  const playHandlers = useMemo(
    () =>
      createStepPlayHandlers({
        getEngine: () => rtRef.current!.engine,
        patch: (p) => rtRef.current!.patch(p),
        timers: {
          2: {
            ms: 450,
            tick: () => {
              const extra = readExtra(rtRef.current!.state);
              const next = extra.month >= 12 ? 1 : extra.month + 1;
              rtRef.current!.patch({ month: next });
            },
          },
          3: {
            ms: 100,
            tick: () => {
              const extra = readExtra(rtRef.current!.state);
              let t = extra.railProgress + railDirRef.current * 0.025;
              if (t >= 1) {
                t = 1;
                railDirRef.current = -1;
              } else if (t <= 0) {
                t = 0;
                railDirRef.current = 1;
              }
              rtRef.current!.patch({ railProgress: t });
            },
          },
        },
        onResetExtra: () => {
          railDirRef.current = 1;
        },
      }),
    [],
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
      pickAt3d(_lon, lat) {
        const step = engine.state.step;
        if (step === 1) engine.patchState?.({ sectionLat: lat });
        if (step === 3) engine.patchState?.({ railProgress: clamp((lat - 50) / 22, 0, 1) });
      },
    }),
  });
  rtRef.current = rt;

  const extra = readExtra(rt.state);
  const cut = clamp((extra.sectionLat - 52) / 18, 0, 1);
  const trainPt = useMemo(() => {
    const t = extra.railProgress;
    const idx = Math.floor(t * (RAIL_PATH.length - 1));
    const f = t * (RAIL_PATH.length - 1) - idx;
    const a = RAIL_PATH[Math.min(idx, RAIL_PATH.length - 1)];
    const b = RAIL_PATH[Math.min(idx + 1, RAIL_PATH.length - 1)];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] as const;
  }, [extra.railProgress]);

  const onMapPointer = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (rt.state.step !== 1) return;
      const ll = pointerLonLat(e, proj);
      if (!ll) return;
      rt.patch({ sectionLat: clamp(ll[1], 52, 70) });
    },
    [proj, rt],
  );

  const stage = (
    <StageShell
      paused={rt.paused2d}
      legend={rt.displayState.legend}
      onMapPointer={onMapPointer}
      hud={
        <div className="n-readouts">
          {rt.state.step === 1 ? <Readout label="剖面纬度" value={formatLat(extra.sectionLat)} tone="red" /> : null}
          <Readout label="月份" value={MONTHS[extra.month - 1]} tone="blue" />
          {rt.state.step === 3 ? (
            <Readout label="火车位置" value={`${Math.round(extra.railProgress * 100)}%`} tone="green" />
          ) : null}
        </div>
      }
    >
      <rect width={STAGE_W} height={STAGE_H} fill={SEA} />
      <path
        d={proj.path(land) ?? ''}
        fill={LAND}
        stroke="#6b5a44"
        strokeWidth={0.6}
      />
      {rt.state.step === 0 ? (
        <line
          x1={proj.project(58, 50)[0]}
          y1={proj.project(58, 50)[1]}
          x2={proj.project(58, 72)[0]}
          y2={proj.project(58, 72)[1]}
          stroke={RED}
          strokeWidth={1.8}
          strokeDasharray="5 4"
          opacity={0.85}
        />
      ) : null}
      {rt.state.step === 0 || rt.state.step === 1
        ? RUSSIA_ZONES.map((z) => {
            const [x, y] = proj.project(100, z.lat);
            return (
              <text key={z.name} x={x} y={y} fontSize={10} fill={INK} className="r7b-label">
                {z.name}
              </text>
            );
          })
        : null}
      {rt.state.step >= 1
        ? RIVER_LINES.map((r) => (
            <path
              key={r.name}
              d={pointsPath(proj, r.pts)}
              fill="none"
              stroke={BLUE}
              strokeWidth={2}
              opacity={0.8}
            />
          ))
        : null}
      {rt.state.step === 1 ? (
        <line
          x1={proj.project(32, extra.sectionLat)[0]}
          y1={proj.project(32, extra.sectionLat)[1]}
          x2={proj.project(138, extra.sectionLat)[0]}
          y2={proj.project(138, extra.sectionLat)[1]}
          stroke={RED}
          strokeWidth={2}
          strokeDasharray="6 4"
        />
      ) : null}
      {rt.state.step === 2 ? (
        <>
          <rect
            x={proj.project(70, 72)[0] - 80}
            y={proj.project(70, 72)[1] - 20}
            width={160}
            height={40}
            fill="#cfe8f8"
            opacity={iceOpacity(extra.month, extra.showIce)}
            rx={8}
          />
          <text x={proj.project(85, 70)[0]} y={proj.project(85, 70)[1]} fontSize={10} fill={INK} className="r7b-label">
            北冰洋海冰
          </text>
        </>
      ) : null}
      {rt.state.step === 3 ? (
        <>
          <path d={pointsPath(proj, RAIL_PATH)} fill="none" stroke={RED} strokeWidth={2.5} opacity={extra.energyLayer === 'rail' || extra.energyLayer === 'all' ? 0.9 : 0.2} />
          {(extra.energyLayer === 'oil' || extra.energyLayer === 'gas' || extra.energyLayer === 'all') && (
            <path
              d={pointsPath(proj, [
                [53, 68],
                [82, 64],
                [100, 62],
              ])}
              fill="none"
              stroke={GOLD}
              strokeWidth={2}
              opacity={0.85}
            />
          )}
          {(extra.energyLayer === 'gas' || extra.energyLayer === 'all') && (
            <path
              d={pointsPath(proj, [
                [50, 60],
                [90, 57],
                [110, 56],
              ])}
              fill="none"
              stroke={GREEN}
              strokeWidth={2}
              opacity={0.75}
            />
          )}
          {(extra.energyLayer === 'lng' || extra.energyLayer === 'all') && (
            <circle cx={proj.project(70, 72)[0]} cy={proj.project(70, 72)[1]} r={7} fill="#88c8f0" opacity={0.9} />
          )}
          <circle cx={proj.project(trainPt[0], trainPt[1])[0]} cy={proj.project(trainPt[0], trainPt[1])[1]} r={6} fill={RED} />
        </>
      ) : null}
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
        {rt.state.step === 0 ? (
          <ControlSection title="投影说明" note="课堂示意 · 等积圆锥减小高纬面积扭曲">
            <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={rt.setView} />
          </ControlSection>
        ) : null}

        {rt.state.step === 1 ? (
          <>
            <ControlSection title="纬线剖面" note="与 3D 剖切联动">
              <TickSlider label="纬度" min={52} max={70} step={0.5} value={extra.sectionLat} unit={` · ${formatLat(extra.sectionLat)}`} onChange={(v) => rt.patch({ sectionLat: v })} />
              <TerrainProfile samples={russiaProfile(extra.sectionLat)} cut={cut} />
              <p className="think-muted">北流河：{RUSSIA_RIVERS.join('、')}</p>
            </ControlSection>
            <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={rt.setView} />
          </>
        ) : null}

        {rt.state.step === 2 ? (
          <>
            <ControlSection title="月份与海冰" note="与 3D 海冰厚度联动">
              <TickSlider label="月份" min={1} max={12} step={1} value={extra.month} unit={MONTHS[extra.month - 1]} onChange={(v) => rt.patch({ month: v })} />
              <ToggleSwitch checked={extra.showIce} onChange={(c) => rt.patch({ showIce: c })} label="显示北冰洋海冰" hint="冬季海冰范围" />
            </ControlSection>
            <div className="r7b-panel">
              <h5>代表城市气温对比（℃ · 年降水 mm）</h5>
              <svg viewBox="0 0 360 100" className="r7b-chart ar360x100">
                {Object.entries(RUSSIA_CLIMATE).map(([key, c], i) => {
                  const x = 40 + i * 150;
                  return (
                    <g key={key}>
                      <text x={x} y={14} fontSize={10} fill={INK}>
                        {c.name}
                      </text>
                      <rect x={x} y={24} width={18} height={Math.abs(c.tJan) * 1.2} fill={BLUE} opacity={0.7} />
                      <rect x={x + 24} y={24} width={18} height={c.tJul * 1.2} fill={RED} opacity={0.7} />
                      <text x={x} y={92} fontSize={9}>
                        降水 {c.rain} mm
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={rt.setView} />
          </>
        ) : null}

        {rt.state.step === 3 ? (
          <>
            <ControlSection title="西伯利亚铁路进度" note="莫斯科 → 符拉迪沃斯托克">
              <TickSlider
                label="铁路进度"
                min={0}
                max={1}
                step={0.02}
                value={extra.railProgress}
                formatValue={(v) => String(Math.round(v * 100))}
                unit="%"
                onChange={(v) => rt.patch({ railProgress: v })}
              />
            </ControlSection>
            <PresetPills
              items={pillItems(RUSSIA_ENERGY.map((e) => [e.key, e.label] as const))}
              active={extra.energyLayer}
              onSelect={(k) => rt.patch({ energyLayer: k })}
            />
            <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={rt.setView} />
          </>
        ) : null}
      </NotesBody>
    </>
  );

  return <RegionalLabShell rt={rt} stage={stage} notes={notes} />;
}