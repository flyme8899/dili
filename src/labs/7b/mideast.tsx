/**
 * `/mideast` 西亚 · 石油和水（7b Wave 2-2D-B）
 * 3D：straitFocus, oilRoute, tankerT, desalFlow, showWaterStress · view 与 straitFocus 对齐
 */
import { useCallback, useMemo, useRef } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  MIDEAST_OIL_ROUTES,
  MIDEAST_OIL_SHARE,
  MIDEAST_STRAITS,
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
  clamp,
  createRegionProj,
  useLandPaths,
  useRegionalLesson,
  pointsPath,
  extraRecord,
  pillItems,
  viewPillItems,
  createStepPlayHandlers,
} from './_sharedB';

const page = pageBySlug.get('mideast')!;
const STEPS = ['三洲五海与咽喉海峡', '波斯湾石油与三条航线', '干旱气候与滴灌绿洲'] as const;
const VIEWS: TheaterViewOption[] = [
  ['overview', '西亚全景', '全景'],
  ['hormuz', '霍尔木兹海峡', '霍尔木兹'],
  ['suez', '苏伊士运河', '苏伊士'],
  ['oasis', '滴灌绿洲', '绿洲'],
];
const BOX = { lon0: 24, lon1: 58, lat0: 12, lat1: 42 };

const OIL_PATHS: Record<string, ReadonlyArray<readonly [number, number]>> = {
  cape: [
    [51, 26],
    [38, 12],
    [20, -5],
    [0, 5],
  ],
  suez: [
    [51, 26],
    [38, 31],
    [32, 32],
  ],
  malacca: [
    [51, 26],
    [65, 18],
    [100, 5],
  ],
};

const MEDINA_RAIN = [8, 6, 5, 4, 2, 0, 0, 0, 0, 2, 5, 7] as const;

interface MideastExtra {
  straitFocus: string;
  oilRoute: string;
  tankerT: number;
  desalFlow: number;
  showWaterStress: boolean;
}

const INITIAL: MideastExtra = {
  straitFocus: 'overview',
  oilRoute: 'suez',
  tankerT: 0.35,
  desalFlow: 0.6,
  showWaterStress: false,
};

const STEP_DEFAULTS: Record<number, Partial<MideastExtra> & { view?: string }> = {
  0: { straitFocus: 'overview', view: 'overview' },
  1: { oilRoute: 'suez', tankerT: 0.35, view: 'overview' },
  2: { desalFlow: 0.6, showWaterStress: true, view: 'oasis' },
};

const LEADS = [
  '西亚连接亚、欧、非三洲，里海、黑海、地中海、红海、阿拉伯海环绕；霍尔木兹、土耳其海峡、苏伊士运河是石油与贸易咽喉。',
  '波斯湾及沿岸集中了世界最大石油储量，原油经好望角、苏伊士运河或马六甲航线运往世界各地。',
  '热带沙漠气候降水极少，海水淡化与滴灌让绿洲农作物在干旱土地上生长；缺水时地表褐色加重。',
];

function readExtra(state: LabEngineState): MideastExtra {
  return {
    straitFocus: typeof state.straitFocus === 'string' ? state.straitFocus : 'overview',
    oilRoute: typeof state.oilRoute === 'string' ? state.oilRoute : 'suez',
    tankerT: typeof state.tankerT === 'number' ? clamp(state.tankerT, 0, 1) : 0.35,
    desalFlow: typeof state.desalFlow === 'number' ? clamp(state.desalFlow, 0, 1) : 0.6,
    showWaterStress: typeof state.showWaterStress === 'boolean' ? state.showWaterStress : false,
  };
}

function syncView(rt: { setView: (v: string) => void; patch: (p: Record<string, unknown>) => void }, key: string) {
  rt.setView(key);
  rt.patch({ straitFocus: key });
}

export default function MideastLab() {
  const land = useLandPaths();
  const proj = useMemo(() => createRegionProj(BOX), []);

  const legend = useCallback((step: number): LegendItem[] => {
    if (step === 0) return [['海域', BLUE, 'fill'], ['海峡运河', RED, 'dot']];
    if (step === 1) return [['石油航线', GOLD, 'line'], ['油轮', '#2a3848', 'dot']];
    return [['滴灌田', GREEN, 'fill'], ['缺水示意', '#b89878', 'fill']];
  }, []);

  const rtRef = useRef<ReturnType<typeof useRegionalLesson> | null>(null);
  const tankerDirRef = useRef(1);
  const desalDirRef = useRef(1);
  const playHandlers = useMemo(
    () =>
      createStepPlayHandlers({
        getEngine: () => rtRef.current!.engine,
        patch: (p) => rtRef.current!.patch(p),
        timers: {
          1: {
            ms: 90,
            tick: () => {
              const extra = readExtra(rtRef.current!.state);
              let t = extra.tankerT + tankerDirRef.current * 0.03;
              if (t >= 1) {
                t = 1;
                tankerDirRef.current = -1;
              } else if (t <= 0) {
                t = 0;
                tankerDirRef.current = 1;
              }
              rtRef.current!.patch({ tankerT: t });
            },
          },
          2: {
            ms: 110,
            tick: () => {
              const extra = readExtra(rtRef.current!.state);
              let f = extra.desalFlow + desalDirRef.current * 0.04;
              if (f >= 1) {
                f = 1;
                desalDirRef.current = -1;
              } else if (f <= 0) {
                f = 0;
                desalDirRef.current = 1;
              }
              rtRef.current!.patch({ desalFlow: f });
            },
          },
        },
        onResetExtra: () => {
          tankerDirRef.current = 1;
          desalDirRef.current = 1;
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
      pickAt3d(lon, lat, tag) {
        if (tag === 'hormuz' || tag === 'suez' || tag === 'bos') {
          engine.patchState?.({ straitFocus: tag, view: tag === 'bos' ? 'overview' : tag });
          return;
        }
        const step = engine.state.step;
        if (step === 1) engine.patchState?.({ tankerT: clamp((lon - 30) / 40, 0, 1) });
      },
    }),
  });
  rtRef.current = rt;

  const extra = readExtra(rt.state);
  const stressLand = extra.showWaterStress ? '#c4a888' : LAND;

  const routeDef = MIDEAST_OIL_ROUTES.find((r) => r.key === extra.oilRoute) ?? MIDEAST_OIL_ROUTES[1];
  const path = OIL_PATHS[extra.oilRoute] ?? OIL_PATHS.suez;
  const tankerPos = useMemo(() => {
    const t = extra.tankerT;
    const usable = path.filter(([lon]) => lon >= 24);
    if (usable.length < 2) return usable[0] ?? ([51, 26] as const);
    const u = t * (usable.length - 1);
    const i = Math.floor(u);
    const f = u - i;
    const a = usable[Math.min(i, usable.length - 1)];
    const b = usable[Math.min(i + 1, usable.length - 1)];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] as const;
  }, [extra.tankerT, extra.oilRoute, path]);

  const stage = (
    <StageShell
      paused={rt.paused2d}
      legend={rt.displayState.legend}
      hud={
        <div className="n-readouts">
          {rt.state.step === 0 ? (
            <Readout label="聚焦" value={MIDEAST_STRAITS.find((s) => s.key === extra.straitFocus)?.label ?? '全图'} tone="red" />
          ) : null}
          {rt.state.step === 1 ? <Readout label="航线" value={routeDef.label} tone="blue" /> : null}
          {rt.state.step === 2 ? <Readout label="滴灌流量" value={`${Math.round(extra.desalFlow * 100)}%`} tone="green" /> : null}
        </div>
      }
    >
      <rect width={STAGE_W} height={STAGE_H} fill={SEA} />
      <path d={proj.path(land) ?? ''} fill={stressLand} stroke="#6b5a44" strokeWidth={0.6} />
      {rt.state.step === 0
        ? MIDEAST_STRAITS.filter((s) => s.key !== 'overview').map((s) => {
            const [x, y] = proj.project(s.lon, s.lat);
            const on = extra.straitFocus === s.key || rt.state.view === s.key;
            return (
              <g key={s.key}>
                <circle cx={x} cy={y} r={on ? 10 : 6} fill={RED} opacity={on ? 0.85 : 0.45} />
                <text x={x + 10} y={y + 4} fontSize={10} className="r7b-label" fill={INK}>
                  {s.label}
                </text>
              </g>
            );
          })
        : null}
      {rt.state.step === 1 ? (
        <>
          <circle cx={proj.project(51, 27)[0]} cy={proj.project(51, 27)[1]} r={14} fill={GOLD} opacity={0.35} />
          <text x={proj.project(51, 27)[0] + 16} y={proj.project(51, 27)[1]} fontSize={10} fill={INK} className="r7b-label">
            波斯湾油田
          </text>
          <path d={pointsPath(proj, path)} fill="none" stroke={routeDef.color} strokeWidth={2.8} opacity={0.9} />
          <circle cx={proj.project(tankerPos[0], tankerPos[1])[0]} cy={proj.project(tankerPos[0], tankerPos[1])[1]} r={5} fill="#2a3848" />
        </>
      ) : null}
      {rt.state.step === 2 ? (
        <>
          {Array.from({ length: 12 }, (_, i) => {
            const lon = 42 + (i % 4) * 1.4;
            const lat = 24 + Math.floor(i / 4) * 1.1;
            const [x, y] = proj.project(lon, lat);
            const r = 6 + extra.desalFlow * 4;
            return <circle key={i} cx={x} cy={y} r={r} fill={GREEN} opacity={0.35 + extra.desalFlow * 0.4} />;
          })}
          <line
            x1={proj.project(50, 27)[0]}
            y1={proj.project(50, 27)[1]}
            x2={proj.project(44, 24)[0]}
            y2={proj.project(44, 24)[1]}
            stroke={BLUE}
            strokeWidth={2}
            opacity={0.5 + extra.desalFlow * 0.45}
          />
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
          <>
            <ControlSection title="海峡焦点" note="与 3D 机位联动">
              <PresetPills
                items={pillItems(MIDEAST_STRAITS.map((s) => [s.key, s.label] as const))}
                active={extra.straitFocus}
                onSelect={(k) => syncView(rt, k)}
              />
            </ControlSection>
            <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={(k) => syncView(rt, k)} />
          </>
        ) : null}

        {rt.state.step === 1 ? (
          <>
            <PresetPills
              items={pillItems(MIDEAST_OIL_ROUTES.map((r) => [r.key, r.label] as const))}
              active={extra.oilRoute}
              onSelect={(k) => rt.patch({ oilRoute: k })}
            />
            <ControlSection title="油轮航行进度" note="沿当前航线移动">
              <TickSlider label="油轮" min={0} max={1} step={0.02} value={extra.tankerT} formatValue={(v) => String(Math.round(v * 100))} unit="%" onChange={(v) => rt.patch({ tankerT: v })} />
            </ControlSection>
            <div className="r7b-panel">
              <h5>西亚石油地位（示意 %）</h5>
              <svg viewBox="0 0 320 70" className="r7b-chart ar320x70">
                {MIDEAST_OIL_SHARE.map((row, i) => (
                  <g key={row.label}>
                    <rect x={20} y={12 + i * 18} width={row.value * 4} height={12} fill={GOLD} opacity={0.8} />
                    <text x={24 + row.value * 4} y={22 + i * 18} fontSize={9} fill={INK}>
                      {row.label} {row.value}%
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </>
        ) : null}

        {rt.state.step === 2 ? (
          <>
            <ControlSection title="淡化输水流量" note="与 3D 滴灌绿洲联动">
              <TickSlider label="滴灌流量" min={0} max={1} step={0.05} value={extra.desalFlow} formatValue={(v) => String(Math.round(v * 100))} unit="%" onChange={(v) => rt.patch({ desalFlow: v })} />
              <ToggleSwitch
                checked={extra.showWaterStress}
                onChange={(c) => rt.patch({ showWaterStress: c })}
                label="凸显干旱缺水"
                hint="叠加热带沙漠干旱地表色带"
              />
            </ControlSection>
            <div className="r7b-panel">
              <h5>麦地那月降水 mm（热带沙漠气候 · 示意）</h5>
              <svg viewBox="0 0 360 70" className="r7b-chart ar320x70">
                {MEDINA_RAIN.map((v, m) => (
                  <rect key={m} x={20 + m * 28} y={60 - v * 4} width={20} height={v * 4} fill={BLUE} opacity={0.85} />
                ))}
              </svg>
            </div>
            <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={(k) => syncView(rt, k)} />
          </>
        ) : null}
      </NotesBody>
    </>
  );

  return <RegionalLabShell rt={rt} stage={stage} notes={notes} />;
}