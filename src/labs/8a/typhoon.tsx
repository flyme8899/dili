/**
 * 8a-15 `/typhoon` 自然灾害 · 台风来了（2D/D3 灾害地图 + 都江堰/山谷小镇沙盘 + 3D 剧场联动）
 *
 * 4 个知识点步骤：
 *  1. 自然灾害面面观：2025 年主要灾害与历年防灾减灾成效；
 *  2. 台风来了：拖动台风靠近海岸，实时联动风力 / 雨量 / 风暴潮与蓝黄橙红四级预警；
 *  3. 地震带与滑坡泥石流（叠三级阶梯分界线）；
 *  4. 都江堰（鱼嘴 / 飞沙堰 / 宝瓶口）与山谷小镇防灾避险、校园疏散演练。
 *
 * 3D 联动字段（与 src/scenes3d/8a/typhoon.ts 完全一致）：
 *  sceneMode / typhoonProgress / disasterType / floodFlow；机位 disasterMap / dujiangyan / valleyTown / 沿海。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import { visitPage } from '@/utils/storage';
import { useLabEngine, type LabEngineState } from '../shared/useLabEngine';
import {
  ChinaLabFrame,
  ChinaStage,
  KeyValue,
  MapLabel,
  MapLine,
  NoteBox,
  PointLabel,
  SparkChart,
  TyphoonVortex,
  useChinaProjection,
  useClock,
} from './_chinaSharedC';
import {
  DISASTER_LOSS,
  DISASTER_REGIONS,
  DISASTER_TOP10,
  DUJIANGYAN_PARTS,
  ESCAPE_STEPS,
  LANDSLIDE_POINTS,
  QUAKE_BELT,
  QUAKE_BELTS_EXTRA,
  TERRAIN_STEPS,
  TYPHOON_PATH,
  TYPHOON_TRACKS,
  VALLEY_FACT,
  WARN_COLORS,
  WARN_MEANING,
  XINGHUA_FACT,
  dujiangyanSplit,
  pathPoint,
  typhoonIntensity,
  type LonLat,
} from '@/data/geo/chinaEconomy';

const page = pageBySlug.get('typhoon')!;

const STEPS = ['灾害面面观', '台风来了', '地震与滑坡', '都江堰与避险'] as const;
const VIEWS: TheaterViewOption[] = [
  ['disasterMap', '灾害地图', '地图'],
  ['dujiangyan', '都江堰', '都江堰'],
  ['valleyTown', '山谷小镇', '山谷'],
  ['coast', '东南沿海', '沿海'],
];
const VIEW_KEYS = VIEWS.map(([key]) => key);

type SceneMode = 'disasterMap' | 'dujiangyan' | 'valleyTown';
type DisasterType = 'typhoon' | 'quake' | 'all';

interface TyphoonExtra {
  sceneMode: SceneMode;
  typhoonProgress: number;
  disasterType: DisasterType;
  floodFlow: number;
  trackId: string;
  disasterYear: number;
  showStairs: boolean;
  subMode: 'dujiangyan' | 'valleyTown';
}

const INITIAL_EXTRA: TyphoonExtra = {
  sceneMode: 'disasterMap',
  typhoonProgress: 0.45,
  disasterType: 'all',
  floodFlow: 0.8,
  trackId: 'shanzhu',
  disasterYear: 2025,
  showStairs: true,
  subMode: 'dujiangyan',
};

const STEP_DEFAULTS: Record<number, Partial<TyphoonExtra> & { view?: string }> = {
  0: { sceneMode: 'disasterMap', disasterType: 'all', typhoonProgress: 0.45, view: 'disasterMap' },
  1: { sceneMode: 'disasterMap', disasterType: 'typhoon', typhoonProgress: 0.45, view: 'coast' },
  2: { sceneMode: 'disasterMap', disasterType: 'quake', showStairs: true, view: 'disasterMap' },
  3: { sceneMode: 'dujiangyan', subMode: 'dujiangyan', floodFlow: 0.8, view: 'dujiangyan' },
};

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['台风', '#4a90c0', 'dot'],
    ['洪涝 / 干旱', '#3d7a4f', 'dot'],
    ['地震 / 滑坡', '#ff6a3a', 'dot'],
  ],
  1: [
    ['台风眼', '#8fb4cc', 'dot'],
    ['7 级风圈', '#5aa0ff', 'line'],
    ['预警信号', '#c8322a', 'fill'],
  ],
  2: [
    ['地震带', '#ff6a3a', 'line'],
    ['滑坡泥石流', '#8a6a48', 'dot'],
    ['阶梯分界', '#6f6150', 'dash'],
  ],
  3: [
    ['内江', '#3a8ec0', 'line'],
    ['外江', '#5aa8c8', 'line'],
    ['避险路线', '#ffb84a', 'dash'],
  ],
};

const LEAD: readonly string[] = [
  '我国自然灾害种类多、发生频率高、分布广：台风、洪涝、干旱、地震、滑坡泥石流、冰冻都有。',
  '台风带来狂风、暴雨和风暴潮；预警信号分蓝、黄、橙、红四级，红色最严重。',
  '地震带多在板块交界处，山区暴雨容易诱发滑坡和泥石流。',
  '防灾减灾既要靠工程（都江堰、堤防、避险点），也要靠预警和自救。',
];

function readExtra(state: LabEngineState): TyphoonExtra {
  const mode = state.sceneMode;
  const type = state.disasterType;
  const sub = state.subMode;
  return {
    sceneMode: mode === 'dujiangyan' || mode === 'valleyTown' ? mode : 'disasterMap',
    typhoonProgress:
      typeof state.typhoonProgress === 'number' ? Math.max(0, Math.min(1, state.typhoonProgress)) : 0.45,
    disasterType: type === 'typhoon' || type === 'quake' ? type : 'all',
    floodFlow: typeof state.floodFlow === 'number' ? Math.max(0.2, Math.min(1.5, state.floodFlow)) : 0.8,
    trackId: TYPHOON_TRACKS.some((track) => track.key === state.trackId) ? String(state.trackId) : 'shanzhu',
    disasterYear: typeof state.disasterYear === 'number' ? Math.max(2010, Math.min(2025, Math.round(state.disasterYear))) : 2025,
    showStairs: typeof state.showStairs === 'boolean' ? state.showStairs : true,
    subMode: sub === 'valleyTown' ? 'valleyTown' : 'dujiangyan',
  };
}

/** 沿路径求最近进度 t */
function nearestProgress(lon: number, lat: number): number {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i <= 40; i += 1) {
    const t = i / 40;
    const [plon, plat] = pathPoint(TYPHOON_PATH, t);
    const d = Math.hypot(plon - lon, plat - lat);
    if (d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best;
}

/** 都江堰 2D 沙盘（平面示意） */
function DujiangyanSketch({ flow, paused }: { flow: number; paused: boolean }) {
  const clock = useClock(paused, 24);
  const split = dujiangyanSplit(flow);
  const w = 620;
  const h = 400;
  const innerPath: readonly [number, number][] = [
    [300, 30],
    [300, 150],
    [240, 210],
    [200, 300],
    [170, 370],
  ];
  const outerPath: readonly [number, number][] = [
    [300, 30],
    [300, 150],
    [360, 210],
    [400, 300],
    [430, 370],
  ];
  const dots = 24;
  const innerCount = Math.round(dots * split.inner);
  return (
    <div className={`cn8c-stage${paused ? ' is-paused' : ''}`}>
      <svg className="cn8c-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="都江堰平面示意">
        <rect x="0" y="0" width={w} height={h} fill="#e8eef0" />
        {/* 成都平原 */}
        <path d="M20,250 L200,250 L200,390 L20,390 Z" fill="#8ab86a" opacity="0.55" />
        <text x="110" y="300" textAnchor="middle" fontSize="12" fill="#2f5a2a" fontFamily='"Noto Serif SC", serif'>
          成都平原
        </text>
        {/* 岷江干流 */}
        <path d="M300,20 L300,160" stroke="#3a8ec0" strokeWidth="34" strokeLinecap="round" opacity="0.85" />
        {/* 鱼嘴 */}
        <path d="M300,150 L282,190 L300,176 L318,190 Z" fill="#c8b898" stroke="#8a7a68" strokeWidth="1.2" />
        <text x="300" y="140" textAnchor="middle" fontSize="11" fill="#6a4a28" fontFamily='"Noto Serif SC", serif'>
          鱼嘴（分水堤）
        </text>
        {/* 内江 / 外江 */}
        <polyline points={innerPath.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke="#3a8ec0" strokeWidth={14 + flow * 6} strokeLinecap="round" opacity="0.8" />
        <polyline points={outerPath.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke="#5aa8c8" strokeWidth={16 + flow * 8} strokeLinecap="round" opacity="0.75" />
        {/* 飞沙堰 */}
        <rect x="250" y="236" width="110" height="16" rx="6" fill="#a09078" stroke="#6f6150" />
        <text x="305" y="248" textAnchor="middle" fontSize="10" fill="#fbf7ec" fontFamily='"Noto Serif SC", serif'>
          飞沙堰
        </text>
        {/* 宝瓶口 */}
        <circle cx="200" cy="300" r="14" fill="#e8eef0" stroke="#8a7a68" strokeWidth="3" />
        <text x="130" y="236" fontSize="11" fill="#6a4a28" fontFamily='"Noto Serif SC", serif'>
          宝瓶口
        </text>
        {/* 水流粒子 */}
        {Array.from({ length: dots }, (_, index) => {
          const inner = index < innerCount;
          const path = inner ? innerPath : outerPath;
          const u = (clock * (0.25 + flow * 0.3) + index / dots) % 1;
          const pos = Math.min(path.length - 1.001, u * (path.length - 1));
          const i = Math.floor(pos);
          const f = pos - i;
          const x = path[i][0] + (path[i + 1][0] - path[i][0]) * f;
          const y = path[i][1] + (path[i + 1][1] - path[i][1]) * f;
          return <circle key={index} cx={x} cy={y} r="3.2" fill={inner ? '#dff4ff' : '#cfe8f8'} opacity="0.9" />;
        })}
        {/* 读数 */}
        <g>
          <rect x="16" y="16" width="230" height="88" rx="8" fill="#fffdf6" stroke="#8a7c68" opacity="0.95" />
          <text x="28" y="38" fontSize="12" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
            岷江流量 {flow.toFixed(1)}（{flow > 1 ? '洪水期' : flow < 0.6 ? '枯水期' : '平水期'}）
          </text>
          <text x="28" y="58" fontSize="12" fill="#3a8ec0" fontFamily='"Noto Serif SC", serif'>
            内江 {Math.round(split.inner * 100)}% · 外江 {Math.round(split.outer * 100)}%
          </text>
          <text x="28" y="78" fontSize="12" fill="#8a6a48" fontFamily='"Noto Serif SC", serif'>
            泥沙：内江 {Math.round(split.sedimentInner * 100)}% · 外江 {Math.round(split.sedimentOuter * 100)}%
          </text>
        </g>
      </svg>
    </div>
  );
}

/** 山谷小镇避险 2D 剖面 */
function ValleyTownSketch({ flow, paused }: { flow: number; paused: boolean }) {
  const clock = useClock(paused, 24);
  const w = 620;
  const h = 400;
  return (
    <div className={`cn8c-stage${paused ? ' is-paused' : ''}`}>
      <svg className="cn8c-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="山谷小镇避险示意">
        <rect x="0" y="0" width={w} height={h} fill="#dfe8ea" />
        {/* 山体 */}
        <path d="M0,340 L0,120 L110,40 L200,180 L250,300 L250,340 Z" fill="#5a6e48" />
        <path d="M620,340 L620,110 L500,40 L400,190 L360,300 L360,340 Z" fill="#5a6e48" />
        {/* 沟谷 */}
        <path d="M250,300 L360,300 L340,340 L270,340 Z" fill="#7a6a50" />
        {/* 暴雨 */}
        {Array.from({ length: 40 }, (_, index) => {
          const x = (index * 37) % w;
          const y = ((clock * 260 + index * 53) % 300) + 10;
          return <line key={index} x1={x} y1={y} x2={x - 4} y2={y + 14} stroke="#a8c8e0" strokeWidth="1.6" opacity={0.3 + flow * 0.5} />;
        })}
        {/* 泥石流 */}
        {flow > 0.25
          ? Array.from({ length: 14 }, (_, index) => {
              const u = (clock * (0.5 + flow) + index / 14) % 1;
              const x = 255 + u * 100;
              const y = 300 + Math.sin(u * 6 + index) * 6;
              return <circle key={index} cx={x} cy={y} r={3 + flow * 2} fill="#6a4a28" opacity="0.85" />;
            })
          : null}
        {/* 低洼村镇 */}
        {[270, 296, 322].map((x, index) => (
          <g key={x}>
            <rect x={x} y="318" width="22" height="22" fill="#e8dcc8" stroke="#6f6150" />
            <path d={`M${x - 2},318 L${x + 11},308 L${x + 24},318 Z`} fill="#c8695a" />
            {index === 1 ? (
              <text x={x + 11} y="360" textAnchor="middle" fontSize="10" fill="#8a4a28" fontFamily='"Noto Serif SC", serif'>
                低洼聚落
              </text>
            ) : null}
          </g>
        ))}
        {/* 高地避险点 */}
        <path d="M420,340 L420,250 L560,250 L560,340 Z" fill="#8aaa6a" />
        <rect x="478" y="226" width="36" height="24" fill="#f0e8d8" stroke="#6f6150" />
        <text x="496" y="218" textAnchor="middle" fontSize="11" fill="#2f5a2a" fontFamily='"Noto Serif SC", serif'>
          高地避险点
        </text>
        {/* 避险路线 */}
        <path d="M300,300 Q400,240 478,250" fill="none" stroke="#ffb84a" strokeWidth="4" strokeDasharray="8 6" className="cn8c-flow" />
        <text x="392" y="238" fontSize="10.5" fill="#c06f17" fontFamily='"Noto Serif SC", serif'>
          向垂直于流向的高处跑
        </text>
        <g>
          <rect x="16" y="16" width="214" height="60" rx="8" fill="#fffdf6" stroke="#8a7c68" opacity="0.95" />
          <text x="28" y="38" fontSize="12" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
            暴雨强度 {Math.round(flow * 100)}%
          </text>
          <text x="28" y="58" fontSize="11.5" fill={flow > 0.6 ? '#b23a38' : '#3d7a4f'} fontFamily='"Noto Serif SC", serif'>
            {flow > 0.6 ? '泥石流风险高，立即转移' : '风险较低，注意观察'}
          </text>
        </g>
      </svg>
    </div>
  );
}

export default function TyphoonLab() {
  const [paused2d, setPaused2d] = useState(false);
  const onPause2d = useCallback((paused: boolean) => setPaused2d(paused), []);
  const engineApi = useLabEngine({
    page,
    steps: STEPS,
    views: VIEW_KEYS,
    onPause2d,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
  });
  const { state, engine } = engineApi;
  const extra = useMemo(() => readExtra(state), [state]);
  const proj = useChinaProjection();
  const clock = useClock(paused2d);

  const [zoomOpen, setZoomOpen] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);

  const patchRef = useRef(engineApi.patchExtra);
  patchRef.current = engineApi.patchExtra;
  const patch = useCallback((partial: Partial<TyphoonExtra>) => {
    patchRef.current(partial as Record<string, unknown>);
  }, []);

  useEffect(() => {
    document.title = `${page.lab} · 粒子先生的地理小册`;
    visitPage(page);
    if (new URLSearchParams(window.location.search).get('theater') === '1') engineApi.openTheater();
    return () => {
      document.title = '粒子先生的地理小册';
    };
  }, [page]);

  useEffect(() => {
    const defaults = STEP_DEFAULTS[state.step];
    if (!defaults) return;
    const { view, ...rest } = defaults;
    patchRef.current(rest as Record<string, unknown>);
    if (view && engineApi.engine.state.view !== view) engineApi.setView(view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, state.resetSeq]);

  const stepRef = useRef(state.step);
  stepRef.current = state.step;
  const progressRef = useRef(extra.typhoonProgress);
  progressRef.current = extra.typhoonProgress;
  useEffect(() => {
    const onPlay = () => {
      if (stepRef.current === 1) {
        patch({ typhoonProgress: Math.min(1, progressRef.current + 0.08) });
      } else {
        engine.togglePlay?.();
      }
    };
    window.addEventListener('lab-play', onPlay);
    return () => window.removeEventListener('lab-play', onPlay);
  }, [engine, patch]);

  const reset = useCallback(() => {
    engine.reset();
    setZoomOpen(false);
    setThinkOpen(false);
  }, [engine]);

  /** 2D 点击与 3D pickAt3d 共用：靠近东南沿海 → 推进台风；点路径附近 → 直接定位 */
  const handlePick = useCallback(
    (lon: number, lat: number) => {
      if (Math.hypot(lon - 118, lat - 24) < 3) {
        engine.patchState?.({
          typhoonProgress: Math.min(1, progressRef.current + 0.08),
          disasterType: 'typhoon',
        });
        return;
      }
      const t = nearestProgress(lon, lat);
      const [plon, plat] = pathPoint(TYPHOON_PATH, t);
      if (Math.hypot(plon - lon, plat - lat) < 4) {
        engine.patchState?.({ typhoonProgress: t, disasterType: 'typhoon' });
      }
    },
    [engine],
  );

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(
    () => ({
      ...engineApi.engine,
      get state() {
        return engineApi.engine.state;
      },
      pickAt3d(lon, lat) {
        handlePick(lon, lat);
      },
    }),
    [engineApi.engine, handlePick],
  );

  const displayState = useMemo(() => ({ ...state, legend: LEGENDS[state.step] ?? LEGENDS[0] }), [state]);

  const intensity = typhoonIntensity(extra.typhoonProgress);
  const [tyLon, tyLat] = pathPoint(TYPHOON_PATH, extra.typhoonProgress);
  const [tx, ty] = proj.xy(tyLon, tyLat);
  const pxPerDegLat = Math.max(1, Math.abs(proj.xy(tyLon, tyLat + 1)[1] - ty));
  const windRadiusPx = Math.max(12, (intensity.radius7 / 111.32) * pxPerDegLat);
  const track = TYPHOON_TRACKS.find((item) => item.key === extra.trackId) ?? TYPHOON_TRACKS[0];
  const lossPoint = DISASTER_LOSS.find((item) => item.year === extra.disasterYear) ?? DISASTER_LOSS[DISASTER_LOSS.length - 1];
  const showTyphoon = extra.disasterType === 'typhoon' || extra.disasterType === 'all';
  const showQuake = extra.disasterType === 'quake' || extra.disasterType === 'all';
  const warnColor = WARN_COLORS[intensity.warn];

  const stage = (
    <>
      {state.step === 3 ? (
        extra.subMode === 'dujiangyan' ? (
          <DujiangyanSketch flow={extra.floodFlow} paused={paused2d} />
        ) : (
          <ValleyTownSketch flow={extra.floodFlow} paused={paused2d} />
        )
      ) : (
        <ChinaStage proj={proj} paused={paused2d} onPick={handlePick}>
          {/* 步骤 0：主要灾害分布 */}
          {state.step === 0
            ? DISASTER_REGIONS.map((region) => (
                <PointLabel
                  key={region.key}
                  proj={proj}
                  lon={region.lon}
                  lat={region.lat}
                  text={region.name}
                  color={region.kind === '台风' ? '#2b67a3' : region.kind === '地震' || region.kind === '滑坡泥石流' ? '#b23a38' : '#3d7a4f'}
                  dot={region.kind === '台风' ? '#4a90c0' : region.kind === '地震' || region.kind === '滑坡泥石流' ? '#ff6a3a' : '#3d7a4f'}
                  size={10.5}
                  dy={-7}
                />
              ))
            : null}

          {/* 步骤 2：阶梯分界线 */}
          {state.step === 2 && extra.showStairs
            ? TERRAIN_STEPS.map((line) => (
                <g key={line.name}>
                  <MapLine proj={proj} path={line.path} color="#6f6150" width={2.2} dash="9 6" />
                  <MapLabel
                    x={proj.xy(line.path[2][0], line.path[2][1])[0]}
                    y={proj.xy(line.path[2][0], line.path[2][1])[1]}
                    text={line.name.split('：')[1]}
                    color="#6f6150"
                    size={9.5}
                    dy={-6}
                  />
                </g>
              ))
            : null}

          {/* 地震带 */}
          {showQuake ? (
            <g>
              <MapLine proj={proj} path={QUAKE_BELT} color="#ff6a3a" width={3} glow />
              <MapLabel x={proj.xy(103, 33)[0]} y={proj.xy(103, 33)[1]} text="南北地震带" color="#c8322a" size={10.5} dy={-8} />
              {QUAKE_BELTS_EXTRA.map((belt) => (
                <MapLine key={belt.name} proj={proj} path={belt.path} color="#ff8a5a" width={2} dash="6 4" opacity={0.85} />
              ))}
              {LANDSLIDE_POINTS.map(([lon, lat]) => (
                <g key={`${lon}-${lat}`}>
                  <path
                    d={`M${proj.xy(lon, lat)[0] - 6},${proj.xy(lon, lat)[1] + 6} L${proj.xy(lon, lat)[0]},${proj.xy(lon, lat)[1] - 7} L${proj.xy(lon, lat)[0] + 6},${proj.xy(lon, lat)[1] + 6} Z`}
                    fill="#8a6a48"
                    stroke="#5a4a38"
                  />
                </g>
              ))}
            </g>
          ) : null}

          {/* 台风路径与涡旋 */}
          {showTyphoon ? (
            <g>
              <MapLine proj={proj} path={TYPHOON_PATH} color="#8fb4cc" width={2} dash="6 5" opacity={0.8} />
              {TYPHOON_TRACKS.map((item) => (
                <MapLine
                  key={item.key}
                  proj={proj}
                  path={item.path}
                  color={item.key === extra.trackId ? '#2b67a3' : '#b8c8d4'}
                  width={item.key === extra.trackId ? 2.2 : 1.4}
                  opacity={item.key === extra.trackId ? 0.95 : 0.5}
                />
              ))}
              <circle
                cx={tx}
                cy={ty}
                r={windRadiusPx}
                fill="#5aa0ff"
                opacity="0.12"
                stroke="#5aa0ff"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />
              <TyphoonVortex x={tx} y={ty} radius={26 + (1 - extra.typhoonProgress) * 10} strength={intensity.wind / 55} />
              <MapLabel x={tx} y={ty} text={`${intensity.level} 级 · ${intensity.wind} m/s`} color="#1a4a78" size={10.5} anchor="middle" dy={-34} weight={700} />
            </g>
          ) : null}

          {/* 预警角标 */}
          {state.step === 1 ? (
            <g>
              <rect x={proj.frame.x0 + 6} y={proj.frame.y0 + 6} width="182" height="58" rx="8" fill="#fffdf6" stroke="#8a7c68" opacity="0.95" />
              <rect x={proj.frame.x0 + 14} y={proj.frame.y0 + 14} width="52" height="20" rx="10" fill={warnColor} />
              <text x={proj.frame.x0 + 40} y={proj.frame.y0 + 28} textAnchor="middle" fontSize="11" fill="#fff" fontFamily='"Noto Serif SC", serif'>
                {intensity.warn}预警
              </text>
              <text x={proj.frame.x0 + 74} y={proj.frame.y0 + 28} fontSize="11" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
                {intensity.landed ? '已登陆 · 减弱中' : '海上逼近'}
              </text>
              <text x={proj.frame.x0 + 14} y={proj.frame.y0 + 50} fontSize="10.5" fill="#6f6150" fontFamily='"Noto Serif SC", serif'>
                气压 {intensity.pressure} hPa · 雨量 {intensity.rain} mm
              </text>
            </g>
          ) : null}
        </ChinaStage>
      )}
    </>
  );

  const notes = (
    <>
      <div className="n-head">
        <span className="n-step">
          知识点 <b>{state.step + 1}</b> / {STEPS.length}
        </span>
        <h2 className="n-sub">{STEPS[state.step]}</h2>
        <p className="n-lead">{LEAD[state.step]}</p>
      </div>
      <div className="n-body">
        {state.step === 0 ? (
          <>
            <ControlSection title="2025 年主要自然灾害" note="课堂整理示意">
              <div className="cn8c-card">
                {DISASTER_TOP10.map((item) => (
                  <p key={item.rank} style={{ margin: '4px 0' }}>
                    <b>
                      {item.rank}. {item.name}
                    </b>
                    <br />
                    {item.when} · {item.where} · {item.feature}
                  </p>
                ))}
              </div>
            </ControlSection>
            <ControlSection title="历年防灾减灾成效" note="示意数据">
              <TickSlider
                label="年份"
                value={extra.disasterYear}
                min={2010}
                max={2025}
                step={1}
                unit=" 年"
                onChange={(value) => patch({ disasterYear: value })}
              />
              <SparkChart
                data={DISASTER_LOSS.map((item) => ({ label: String(item.year), value: item.deaths }))}
                color="#b23a38"
                highlightIndex={extra.disasterYear - 2010}
                type="bar"
                onSelect={(index) => patch({ disasterYear: 2010 + index })}
              />
              <NoteBox tone="ok" title={`${lossPoint.year} 年`}>
                因灾死亡失踪约 {lossPoint.deaths} 人，直接经济损失约 {lossPoint.loss} 亿元（示意）。随着预警和工程防御加强，灾害损失总体下降。
              </NoteBox>
            </ControlSection>
          </>
        ) : null}

        {state.step === 1 ? (
          <>
            <ControlSection title="拖动台风靠近海岸" note="点地图或拖滑块">
              <TickSlider
                label="台风进程"
                value={Math.round(extra.typhoonProgress * 100)}
                min={0}
                max={100}
                step={2}
                unit="%"
                onChange={(value) => patch({ typhoonProgress: value / 100 })}
              />
              <KeyValue
                items={[
                  ['风力', `${intensity.level} 级（${intensity.wind} m/s）`],
                  ['中心气压', `${intensity.pressure} hPa`],
                  ['过程雨量', `${intensity.rain} mm`],
                  ['风暴潮增水', `${intensity.surge} m`],
                  ['7 级风圈', `约 ${intensity.radius7} km`],
                ]}
              />
              <NoteBox tone={intensity.warn === '红色' || intensity.warn === '橙色' ? 'warn' : 'info'} title={`${intensity.warn}预警`}>
                {WARN_MEANING[intensity.warn]}
              </NoteBox>
            </ControlSection>
            <ControlSection title="1991—2020 典型台风路径" note="点选切换">
              <PresetPills
                items={TYPHOON_TRACKS.map((item) => ({ key: item.key, label: `${item.name} ${item.year}` }))}
                active={extra.trackId}
                onSelect={(key) => patch({ trackId: key })}
              />
              <KeyValue
                items={[
                  ['登陆地', track.landfall],
                  ['强度', `${track.peakWind} m/s · ${track.peakPressure} hPa`],
                  ['特点', track.note],
                ]}
              />
              <NoteBox title="台风登陆后为什么减弱">
                登陆后失去海洋水汽和热量供应，加上地面摩擦和山地阻挡，风力迅速减弱，但暴雨仍可能持续。
              </NoteBox>
            </ControlSection>
          </>
        ) : null}

        {state.step === 2 ? (
          <ControlSection title="地震带与滑坡泥石流" note="切换图层">
            <PresetPills
              items={[
                { key: 'all', label: '全部' },
                { key: 'quake', label: '地震带' },
                { key: 'typhoon', label: '台风' },
              ]}
              active={extra.disasterType}
              onSelect={(key) => patch({ disasterType: key as DisasterType })}
            />
            <ToggleSwitch
              checked={extra.showStairs}
              onChange={(checked) => patch({ showStairs: checked })}
              label="叠加三级阶梯分界线"
              hint="阶梯交界处地壳运动活跃，多地震"
            />
            <NoteBox title="地震">我国位于环太平洋地震带和地中海—喜马拉雅地震带之间，西南地区地震最频繁。</NoteBox>
            <NoteBox tone="warn" title="滑坡与泥石流">
              山区地形陡峭、岩石破碎，加上暴雨冲刷，容易发生滑坡和泥石流；遇到暴雨预警要提前转移到安全地带。
            </NoteBox>
          </ControlSection>
        ) : null}

        {state.step === 3 ? (
          <>
            <ControlSection title="都江堰与山谷小镇" note="切换沙盘">
              <PresetPills
                items={[
                  { key: 'dujiangyan', label: '都江堰' },
                  { key: 'valleyTown', label: '山谷小镇' },
                ]}
                active={extra.subMode}
                onSelect={(key) => {
                  const mode = key as TyphoonExtra['subMode'];
                  patch({ subMode: mode, sceneMode: mode });
                  engine.setView(mode);
                }}
              />
              <TickSlider
                label={extra.subMode === 'dujiangyan' ? '岷江流量' : '暴雨强度'}
                value={Math.round(extra.floodFlow * 100)}
                min={20}
                max={150}
                step={5}
                unit="%"
                onChange={(value) => patch({ floodFlow: value / 100 })}
              />
              {extra.subMode === 'dujiangyan' ? (
                <>
                  {DUJIANGYAN_PARTS.map((part) => (
                    <NoteBox key={part.key} title={`${part.name} · ${part.role}`}>
                      {part.detail}
                    </NoteBox>
                  ))}
                  <NoteBox title="兴化垛田">{XINGHUA_FACT}</NoteBox>
                </>
              ) : (
                <>
                  <NoteBox tone="warn" title="山区暴雨">{VALLEY_FACT}</NoteBox>
                  {ESCAPE_STEPS.map((item) => (
                    <NoteBox key={item.step} title={item.step}>
                      {item.detail}
                    </NoteBox>
                  ))}
                </>
              )}
            </ControlSection>
          </>
        ) : null}

        <div className="n-readouts">
          <Readout label="台风进程" value={Math.round(extra.typhoonProgress * 100)} unit="%" tone="red" />
          <Readout label="预警" value={intensity.warn} tone="amber" />
          <Readout label="风力" value={intensity.level} unit=" 级" tone="blue" />
        </div>

        <section className="points">
          <h4>教材知识点</h4>
          <ol>
            {page.points.map((point, index) => (
              <li key={point} className={index === state.step ? 'on' : undefined}>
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
                防灾减灾三件事：监测预警、工程防御、自救互救。台风预警颜色越深，说明威胁越近、越强。
              </p>
            </div>
          ) : null}
        </section>
        <InteractiveQuiz page={page} />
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
        <button type="button" disabled={state.step === STEPS.length - 1} onClick={() => engineApi.setStep(state.step + 1)}>
          下一步 →
        </button>
      </div>
    </>
  );

  return (
    <ChinaLabFrame
      page={page}
      steps={STEPS}
      views={VIEWS}
      state={state}
      displayState={displayState}
      engine={bridge}
      step={state.step}
      onStep={engineApi.setStep}
      onOpen3d={engineApi.openTheater}
      onReset={reset}
      onTeach={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
      onTogglePlay={() => engine.togglePlay?.()}
      teacherOpen={state.teachVisible}
      stage={stage}
      notes={notes}
      zoomOpen={zoomOpen}
      onZoom={setZoomOpen}
    />
  );
}
