/**
 * `/india` 印度 · 季风吹来的雨（7b Wave 2-2D-B）
 * 3D：sectionLon, month, monsoonTiming, monsoonStrength, cropLayer, hourUtc
 */
import { useCallback, useMemo, useRef } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import { INDIA_CROPS, INDIA_POP_COMPARE, MONTHS, MUMBAI_RAIN } from './_dataB';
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
  formatLon,
  pointerLonLat,
  useLandPaths,
  useRegionalLesson,
  extraRecord,
  pillItems,
  viewPillItems,
  createStepPlayHandlers,
} from './_sharedB';

const page = pageBySlug.get('india')!;
const STEPS = ['南北地形剖面', '中印人口对比', '西南季风与旱涝', '昼夜服务外包'] as const;
const VIEWS: TheaterViewOption[] = [
  ['overview', '南亚全景', '全景'],
  ['slice', '经线剖面', '剖面'],
  ['monsoon', '季风云带', '季风'],
  ['globe', '全球视角', '全球'],
];
const BOX = { lon0: 68, lon1: 92, lat0: 6, lat1: 36 };

interface IndiaExtra {
  sectionLon: number;
  month: number;
  monsoonTiming: string;
  monsoonStrength: number;
  cropLayer: string;
  hourUtc: number;
}

const INITIAL: IndiaExtra = {
  sectionLon: 80,
  month: 7,
  monsoonTiming: 'normal',
  monsoonStrength: 1,
  cropLayer: 'both',
  hourUtc: 6,
};

const STEP_DEFAULTS: Record<number, Partial<IndiaExtra> & { view?: string }> = {
  0: { sectionLon: 80, view: 'slice' },
  1: { view: 'overview' },
  2: { month: 7, monsoonTiming: 'normal', monsoonStrength: 1, cropLayer: 'both', view: 'monsoon' },
  3: { hourUtc: 6, view: 'globe' },
};

const LEADS = [
  '北部喜马拉雅、中部恒河平原、南部德干高原 —— 沿经线拖动可看“北高南缓”剖面。',
  '印度人口已超中国，密度大、年龄结构年轻，但增速趋缓。',
  '西南季风 6–9 月带来丰沛降水；早到或偏弱会造成洪涝或干旱。',
  '软件外包利用与欧美 12 小时时差，印度白天接单、欧美夜间反馈。',
];

function profileForLon(lon: number) {
  const h = lon < 78 ? 5.5 : lon < 82 ? 0.3 : 1.1;
  return [
    { x: 0, elev: h, label: lon < 78 ? '喜马拉雅' : '平原' },
    { x: 0.45, elev: lon < 82 ? 0.2 : 0.8, label: '恒河平原' },
    { x: 0.75, elev: 0.9, label: '德干高原' },
    { x: 1, elev: 0.5, label: '沿海' },
  ];
}

function readExtra(state: LabEngineState): IndiaExtra {
  return {
    sectionLon: typeof state.sectionLon === 'number' ? state.sectionLon : 80,
    month: typeof state.month === 'number' ? clamp(Math.round(state.month), 1, 12) : 7,
    monsoonTiming: typeof state.monsoonTiming === 'string' ? state.monsoonTiming : 'normal',
    monsoonStrength: typeof state.monsoonStrength === 'number' ? state.monsoonStrength : 1,
    cropLayer: typeof state.cropLayer === 'string' ? state.cropLayer : 'both',
    hourUtc: typeof state.hourUtc === 'number' ? state.hourUtc : 6,
  };
}

export default function IndiaLab() {
  const land = useLandPaths();
  const proj = useMemo(() => createRegionProj(BOX), []);

  const legend = useCallback((step: number): LegendItem[] => {
    if (step === 0) return [['地形剖面', GOLD, 'line'], ['平原', GREEN, 'fill']];
    if (step === 1) return [['中国', RED, 'line'], ['印度', BLUE, 'line']];
    if (step === 2) return [['孟买降水', BLUE, 'fill'], ['季风水汽', '#48a8c8', 'dot']];
    return [['晨昏线', '#88b8e8', 'line'], ['外包接单', GOLD, 'dot']];
  }, []);

  const rtRef = useRef<ReturnType<typeof useRegionalLesson> | null>(null);
  const playHandlers = useMemo(
    () =>
      createStepPlayHandlers({
        getEngine: () => rtRef.current!.engine,
        patch: (p) => rtRef.current!.patch(p),
        timers: {
          2: {
            ms: 500,
            tick: () => {
              const extra = readExtra(rtRef.current!.state);
              const next = extra.month >= 12 ? 1 : extra.month + 1;
              rtRef.current!.patch({ month: next });
            },
          },
          3: {
            ms: 280,
            tick: () => {
              const extra = readExtra(rtRef.current!.state);
              rtRef.current!.patch({ hourUtc: (extra.hourUtc + 1) % 24 });
            },
          },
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
      pickAt3d(lon) {
        const step = engine.state.step;
        if (step === 0) engine.patchState?.({ sectionLon: lon });
      },
    }),
  });
  rtRef.current = rt;

  const extra = readExtra(rt.state);
  const rain = MUMBAI_RAIN[extra.month - 1];
  const stress =
    extra.month >= 6 && extra.month <= 9
      ? extra.monsoonStrength * (extra.monsoonTiming === 'early' ? 1.2 : extra.monsoonTiming === 'late' ? 0.7 : 1)
      : 0.15;

  const onMapPointer = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (rt.state.step !== 0) return;
      const ll = pointerLonLat(e, proj);
      if (ll) rt.patch({ sectionLon: clamp(ll[0], 72, 88) });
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
          <Readout label="剖面经度" value={formatLon(extra.sectionLon)} tone="red" />
          <Readout label="月份" value={MONTHS[extra.month - 1]} tone="blue" />
          {rt.state.step === 3 ? <Readout label="UTC" value={`${extra.hourUtc}:00`} tone="green" /> : null}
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
          x1={proj.project(extra.sectionLon, 8)[0]}
          y1={proj.project(extra.sectionLon, 8)[1]}
          x2={proj.project(extra.sectionLon, 35)[0]}
          y2={proj.project(extra.sectionLon, 35)[1]}
          stroke={RED}
          strokeWidth={2}
          strokeDasharray="5 4"
        />
      ) : null}
      {rt.state.step === 2 ? (
        <rect
          x={proj.project(72, 10 + extra.month * 0.8)[0]}
          y={80}
          width={Math.max(8, stress * 120)}
          height={STAGE_H - 140}
          fill="#48a8c8"
          opacity={0.22}
        />
      ) : null}
      {rt.state.step === 3 ? (
        <>
          <line
            x1={proj.project(68 + extra.hourUtc * 1.1, 23)[0]}
            y1={40}
            x2={proj.project(68 + extra.hourUtc * 1.1, 23)[0]}
            y2={STAGE_H - 60}
            stroke="#88b8e8"
            strokeWidth={2}
            opacity={0.7}
          />
          <circle cx={proj.project(77.6, 13)[0]} cy={proj.project(77.6, 13)[1]} r={8} fill={GOLD} opacity={0.8} />
          <text x={proj.project(77.6, 13)[0] + 10} y={proj.project(77.6, 13)[1]} fontSize="10" className="r7b-label" fill={INK}>
            班加罗尔
          </text>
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
          <ControlSection title="经线剖面" note="与 3D 剖切同步">
            <TickSlider label="经度" min={72} max={88} step={0.5} value={extra.sectionLon} unit={` · ${formatLon(extra.sectionLon)}`} onChange={(v) => rt.patch({ sectionLon: v })} />
            <TerrainProfile samples={profileForLon(extra.sectionLon)} cut={0.5} />
            <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={rt.setView} />
          </ControlSection>
        ) : null}

        {rt.state.step === 1 ? (
          <div className="r7b-panel">
            <h5>人口总量（百万）</h5>
            <svg viewBox="0 0 400 120" className="r7b-chart ar400x120">
              {INDIA_POP_COMPARE.map((row, i) => {
                const x = 50 + i * 80;
                return (
                  <g key={row.year}>
                    <rect x={x} y={90 - row.china / 18} width={14} height={row.china / 18} fill={RED} />
                    <rect x={x + 18} y={90 - row.india / 18} width={14} height={row.india / 18} fill={BLUE} />
                    <text x={x + 8} y={105} fontSize={9} textAnchor="middle">
                      {row.year}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        ) : null}

        {rt.state.step === 2 ? (
          <>
            <ControlSection title="季风月份" note="逐月降水与风向">
              <TickSlider label="月份" min={1} max={12} step={1} value={extra.month} unit={MONTHS[extra.month - 1]} onChange={(v) => rt.patch({ month: v })} />
            </ControlSection>
            <PresetPills
              items={pillItems([
                ['early', '偏早'],
                ['normal', '正常'],
                ['late', '偏晚'],
              ])}
              active={extra.monsoonTiming}
              onSelect={(v) => rt.patch({ monsoonTiming: v })}
            />
            <TickSlider
              min={0.4}
              max={1.6}
              step={0.05}
              value={extra.monsoonStrength}
              label="季风强度"
              onChange={(v) => rt.patch({ monsoonStrength: v })}
            />
            <PresetPills
              items={pillItems(INDIA_CROPS.map((c) => [c.key, c.label] as const))}
              active={extra.cropLayer}
              onSelect={(k) => rt.patch({ cropLayer: k })}
            />
            <div className="r7b-panel">
              <h5>孟买月降水 mm · 当前 {rain}（旱涝强度 {stress.toFixed(2)}）</h5>
              <svg viewBox="0 0 360 80" className="r7b-chart ar360x80">
                {MUMBAI_RAIN.map((v, m) => (
                  <rect
                    key={m}
                    x={20 + m * 28}
                    y={70 - v * 0.7}
                    width={20}
                    height={v * 0.7}
                    fill={m + 1 === extra.month ? RED : BLUE}
                    opacity={0.85}
                  />
                ))}
              </svg>
            </div>
            <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={rt.setView} />
          </>
        ) : null}

        {rt.state.step === 3 ? (
          <ControlSection title="世界时（UTC）" note="班加罗尔接单窗口 0–14 UTC">
            <TickSlider label="UTC 小时" min={0} max={23} step={1} value={extra.hourUtc} unit=":00" onChange={(v) => rt.patch({ hourUtc: v })} />
            <ToggleSwitch checked={extra.hourUtc <= 14} onChange={(c) => rt.patch({ hourUtc: c ? 6 : 18 })} label="外包高峰时段" hint="与 3D 弧线显示联动" />
          </ControlSection>
        ) : null}
      </NotesBody>
    </>
  );

  return <RegionalLabShell rt={rt} stage={stage} notes={notes} />;
}