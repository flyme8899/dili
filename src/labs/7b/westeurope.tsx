/**
 * `/westeurope` 欧洲西部 · 牧场和旅游（7b Wave 2-2D-B）
 * 3D：sectionLon, westerlyStrength, subregion, agriMode, landmarkId · view overview/slice/alps/fjord
 */
import { useCallback, useMemo, useRef } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  WESTEUROPE_CAPS,
  WESTEUROPE_LANDMARKS,
  westEuropeProfile,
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

const page = pageBySlug.get('westeurope')!;
const STEPS = ['欧洲西部南北剖面', '四分区国都与中欧班列', '西风暖流与乳畜业', '旅游胜地地标'] as const;
const VIEWS: TheaterViewOption[] = [
  ['overview', '西欧全景', '全景'],
  ['slice', '经线剖面', '剖面'],
  ['fjord', '挪威峡湾', '峡湾'],
  ['alps', '阿尔卑斯', '阿尔卑斯'],
];
const BOX = { lon0: -12, lon1: 28, lat0: 36, lat1: 72 };

const GULF_STREAM: ReadonlyArray<readonly [number, number]> = [
  [-35, 45],
  [-15, 50],
  [0, 54],
  [8, 56],
];

interface WestEuropeExtra {
  sectionLon: number;
  westerlyStrength: number;
  subregion: string;
  agriMode: string;
  landmarkId: string;
}

const INITIAL: WestEuropeExtra = {
  sectionLon: 5,
  westerlyStrength: 0.85,
  subregion: 'all',
  agriMode: 'dairy',
  landmarkId: '',
};

const STEP_DEFAULTS: Record<number, Partial<WestEuropeExtra> & { view?: string }> = {
  0: { sectionLon: 5, view: 'slice' },
  1: { subregion: 'all', view: 'overview' },
  2: { westerlyStrength: 0.85, agriMode: 'dairy', view: 'overview' },
  3: { landmarkId: 'louvre', view: 'overview' },
};

const SUBREGIONS = [
  ['all', '全区'],
  ['north', '北部'],
  ['central', '中部'],
  ['south', '南部'],
] as const;

const AGRI_MODES = [
  ['dairy', '乳畜业'],
  ['mixed', '混合农业'],
  ['tourism', '旅游景观'],
] as const;

const LEADS = [
  '斯堪的纳维亚半岛、波德平原、阿尔卑斯、西欧平原自北往南地势变化明显，西风带来湿润空气。',
  '按北、西、中、南四分区看主要国都与经济联系，中欧班列把亚洲货物运到柏林一带。',
  '北大西洋暖流增温增湿，西风越强牧草越绿，乳畜业在荷兰、丹麦等地特别发达。',
  '峡湾、阿尔卑斯、卢浮宫、罗马斗兽场等景观吸引世界各地游客。',
];

function readExtra(state: LabEngineState): WestEuropeExtra {
  return {
    sectionLon: typeof state.sectionLon === 'number' ? state.sectionLon : 5,
    westerlyStrength: typeof state.westerlyStrength === 'number' ? clamp(state.westerlyStrength, 0, 1.5) : 0.85,
    subregion: typeof state.subregion === 'string' ? state.subregion : 'all',
    agriMode: typeof state.agriMode === 'string' ? state.agriMode : 'dairy',
    landmarkId: typeof state.landmarkId === 'string' ? state.landmarkId : '',
  };
}

function capVisible(sub: string, capSub: string): boolean {
  if (sub === 'all') return true;
  return sub === capSub;
}

export default function WesteuropeLab() {
  const land = useLandPaths();
  const proj = useMemo(() => createRegionProj(BOX), []);

  const legend = useCallback((step: number): LegendItem[] => {
    if (step === 0) return [['地形剖面', GOLD, 'line'], ['海岸山脉', GREEN, 'fill']];
    if (step === 1) return [['国都与分区', RED, 'dot'], ['中欧班列', BLUE, 'line']];
    if (step === 2) return [['北大西洋暖流', RED, 'line'], ['牧场', GREEN, 'fill']];
    return [['旅游地标', GOLD, 'dot']];
  }, []);

  const rtRef = useRef<ReturnType<typeof useRegionalLesson> | null>(null);
  const windDirRef = useRef(1);
  const lmIdxRef = useRef(0);
  const lmKeys = WESTEUROPE_LANDMARKS.map((l) => l.key);
  const playHandlers = useMemo(
    () =>
      createStepPlayHandlers({
        getEngine: () => rtRef.current!.engine,
        patch: (p) => rtRef.current!.patch(p),
        timers: {
          2: {
            ms: 100,
            tick: () => {
              const extra = readExtra(rtRef.current!.state);
              let w = extra.westerlyStrength + windDirRef.current * 0.05;
              if (w >= 1.5) {
                w = 1.5;
                windDirRef.current = -1;
              } else if (w <= 0) {
                w = 0;
                windDirRef.current = 1;
              }
              rtRef.current!.patch({ westerlyStrength: w });
            },
          },
          3: {
            ms: 1600,
            tick: () => {
              lmIdxRef.current = (lmIdxRef.current + 1) % lmKeys.length;
              const key = lmKeys[lmIdxRef.current];
              rtRef.current!.patch({ landmarkId: key });
              const viewMap: Record<string, string> = { fjord: 'fjord', alps: 'alps' };
              if (viewMap[key]) rtRef.current!.setView(viewMap[key]);
            },
          },
        },
        onResetExtra: () => {
          windDirRef.current = 1;
          lmIdxRef.current = 0;
        },
      }),
    [lmKeys],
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
        if (tag && WESTEUROPE_LANDMARKS.some((l) => l.key === tag)) {
          engine.patchState?.({ landmarkId: tag });
          return;
        }
        const step = engine.state.step;
        if (step === 0) engine.patchState?.({ sectionLon: lon });
      },
    }),
  });
  rtRef.current = rt;

  const extra = readExtra(rt.state);
  const pastureGreen = extra.agriMode === 'dairy' ? 0.35 + extra.westerlyStrength * 0.45 : 0.25;

  const onMapPointer = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (rt.state.step !== 0) return;
      const ll = pointerLonLat(e, proj);
      if (ll) rt.patch({ sectionLon: clamp(ll[0], -5, 20) });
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
          {rt.state.step === 0 ? <Readout label="剖面经度" value={formatLon(extra.sectionLon)} tone="red" /> : null}
          {rt.state.step === 2 ? <Readout label="西风强度" value={`${Math.round(extra.westerlyStrength * 100)}%`} tone="blue" /> : null}
          {rt.state.step === 3 && extra.landmarkId ? (
            <Readout label="地标" value={WESTEUROPE_LANDMARKS.find((l) => l.key === extra.landmarkId)?.label ?? ''} tone="green" />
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
          x1={proj.project(extra.sectionLon, 38)[0]}
          y1={proj.project(extra.sectionLon, 38)[1]}
          x2={proj.project(extra.sectionLon, 71)[0]}
          y2={proj.project(extra.sectionLon, 71)[1]}
          stroke={RED}
          strokeWidth={2}
          strokeDasharray="6 4"
        />
      ) : null}
      {rt.state.step === 1
        ? WESTEUROPE_CAPS.map((c) => {
            if (!capVisible(extra.subregion, c.sub)) return null;
            const mapLon: Record<string, number> = {
              奥斯陆: 10.7,
              斯德哥尔摩: 18,
              伦敦: 0,
              巴黎: 2.3,
              柏林: 13.4,
              华沙: 21,
              罗马: 12.5,
              马德里: -3.7,
            };
            const lon = mapLon[c.name] ?? 5;
            const lat = c.sub === 'north' ? 60 : c.sub === 'south' ? 42 : 52;
            const [x, y] = proj.project(lon, lat);
            return (
              <g key={c.name}>
                <circle cx={x} cy={y} r={5} fill={RED} opacity={0.75} />
                <text x={x + 8} y={y + 3} fontSize={9} className="r7b-label" fill={INK}>
                  {c.name}
                </text>
              </g>
            );
          })
        : null}
      {rt.state.step === 1 ? (
        <path
          d={`M${proj.project(105, 50).join(',')} L${proj.project(13.4, 52.5).join(',')}`}
          fill="none"
          stroke={BLUE}
          strokeWidth={2}
          strokeDasharray="8 5"
          opacity={0.8}
        />
      ) : null}
      {rt.state.step === 2 ? (
        <>
          <path
            d={GULF_STREAM.map((p, i) => `${i ? 'L' : 'M'}${proj.project(p[0], p[1]).join(',')}`).join('')}
            fill="none"
            stroke={RED}
            strokeWidth={2 + extra.westerlyStrength}
            opacity={0.55 + extra.westerlyStrength * 0.35}
          />
          <rect
            x={proj.project(0, 52)[0] - 40}
            y={proj.project(0, 52)[1] - 15}
            width={80}
            height={35}
            fill={GREEN}
            opacity={pastureGreen}
            rx={6}
          />
          {extra.agriMode !== 'tourism' ? (
            <text x={proj.project(2, 52)[0]} y={proj.project(2, 52)[1]} fontSize={10} fill={INK} className="r7b-label">
              多汁牧草 · 乳畜业
            </text>
          ) : null}
        </>
      ) : null}
      {rt.state.step === 3
        ? WESTEUROPE_LANDMARKS.map((lm) => {
            const coords: Record<string, [number, number]> = {
              fjord: [6.5, 62],
              alps: [9, 46.5],
              louvre: [2.3, 48.86],
              colosseum: [12.5, 41.9],
              train: [13.4, 52.5],
            };
            const [lon, lat] = coords[lm.key] ?? [5, 50];
            const [x, y] = proj.project(lon, lat);
            const on = !extra.landmarkId || extra.landmarkId === lm.key;
            return (
              <g key={lm.key} opacity={on ? 1 : 0.35}>
                <circle cx={x} cy={y} r={extra.landmarkId === lm.key ? 9 : 6} fill={GOLD} opacity={0.75} />
                <text x={x + 10} y={y + 4} fontSize={10} className="r7b-label" fill={INK}>
                  {lm.label}
                </text>
              </g>
            );
          })
        : null}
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
          <ControlSection title="经线剖面" note="与 3D 剖切联动">
            <TickSlider label="经度" min={-5} max={20} step={0.5} value={extra.sectionLon} unit={` · ${formatLon(extra.sectionLon)}`} onChange={(v) => rt.patch({ sectionLon: v })} />
            <TerrainProfile samples={westEuropeProfile(extra.sectionLon)} cut={0.55} />
            <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={rt.setView} />
          </ControlSection>
        ) : null}

        {rt.state.step === 1 ? (
          <>
            <PresetPills items={pillItems(SUBREGIONS)} active={extra.subregion} onSelect={(k) => rt.patch({ subregion: k })} />
            <div className="r7b-panel">
              <h5>主要国都 GDP 示意（万亿美元）</h5>
              <svg viewBox="0 0 360 100" className="r7b-chart ar360x100">
                {WESTEUROPE_CAPS.filter((c) => capVisible(extra.subregion, c.sub)).map((c, i) => {
                  const x = 30 + (i % 4) * 80;
                  const y = 20 + Math.floor(i / 4) * 40;
                  return (
                    <g key={c.name}>
                      <rect x={x} y={y + 20} width={c.gdp * 12} height={14} fill={BLUE} opacity={0.75} />
                      <text x={x} y={y + 14} fontSize={9} fill={INK}>
                        {c.name} {c.gdp}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </>
        ) : null}

        {rt.state.step === 2 ? (
          <>
            <ControlSection title="西风强度" note="0–150% · 与暖流/牧草联动">
              <TickSlider label="西风" min={0} max={1.5} step={0.05} value={extra.westerlyStrength} formatValue={(v) => String(Math.round(v * 100))} unit="%" onChange={(v) => rt.patch({ westerlyStrength: v })} />
            </ControlSection>
            <PresetPills items={pillItems(AGRI_MODES)} active={extra.agriMode} onSelect={(k) => rt.patch({ agriMode: k })} />
          </>
        ) : null}

        {rt.state.step === 3 ? (
          <>
            <PresetPills
              items={pillItems(WESTEUROPE_LANDMARKS.map((l) => [l.key, l.label] as const))}
              active={extra.landmarkId || 'louvre'}
              onSelect={(k) => {
                rt.patch({ landmarkId: k });
                const viewMap: Record<string, string> = { fjord: 'fjord', alps: 'alps' };
                if (viewMap[k]) rt.setView(viewMap[k]);
              }}
            />
            <PresetPills items={viewPillItems(VIEWS)} active={rt.state.view} onSelect={rt.setView} />
          </>
        ) : null}
      </NotesBody>
    </>
  );

  return <RegionalLabShell rt={rt} stage={stage} notes={notes} />;
}