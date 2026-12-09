/**
 * 8a-12 `/transport` 交通运输 · 选一种交通方式（2D/D3 中国交通网 + 3D 剧场联动）
 *
 * 4 个知识点步骤：
 *  1. 东密西疏：高铁 / 普铁 / 航道 / 机场四层密度对比（叠胡焕庸线）；
 *  2. 八纵八横与「71118」高速网 + 陇海—兰新建设历程；
 *  3. 超级工程剖解（花江峡谷大桥 / 港珠澳大桥 / 青藏铁路 / 墨脱公路）；
 *  4. 选城市生成高铁等时圈 + 十八洞村进京三种方案比选。
 *
 * 3D 联动字段（与 src/scenes3d/8a/transport.ts 完全一致）：
 *  sceneMode / netLayer / originCity / isoHours / projectId；机位 chinaNet / bridge / tibetRail / 城市机位。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import { visitPage } from '@/utils/storage';
import { useLabEngine, type LabEngineState } from '../shared/useLabEngine';
import {
  BarList,
  ChinaLabFrame,
  ChinaStage,
  KeyValue,
  MapLabel,
  MapLine,
  NoteBox,
  PointLabel,
  useChinaProjection,
} from './_chinaSharedC';
import {
  AIRPORTS,
  DENSITY_COMPARE,
  HIGHWAY_LINES,
  HSR_LINES,
  HUHUYONG_LINE,
  HUB_CITIES,
  LONGHAI_TIMELINE,
  RAIL_LINES,
  SHIBADONG,
  SUPER_PROJECTS,
  TRIP_PLANS,
  WATERWAYS,
  cityByKey,
  hsrFare,
  hsrHours,
  type LonLat,
  type SuperProject,
} from '@/data/geo/chinaEconomy';

const page = pageBySlug.get('transport')!;

const STEPS = ['东密西疏', '八纵八横', '超级工程', '等时圈与比选'] as const;
const VIEWS: TheaterViewOption[] = [
  ['chinaNet', '全景', '全景'],
  ['city', '出发城市', '城市'],
  ['bridge', '工程沙盘', '工程'],
  ['tibetRail', '青藏铁路', '青藏'],
];
const VIEW_KEYS = VIEWS.map(([key]) => key);

type NetLayer = 'hsr' | 'highway' | 'all';
type DensityLayer = 'all' | 'hsr' | 'rail' | 'waterway' | 'airport';
type SceneMode = 'chinaNet' | 'engineering';
type ProjectId = 'bridge' | 'hzmb' | 'tibetRail' | 'motuo';

interface TransportExtra {
  sceneMode: SceneMode;
  netLayer: NetLayer;
  originCity: string;
  isoHours: number;
  projectId: ProjectId;
  densityLayer: DensityLayer;
  buildYear: number;
  tripMode: 'hsr' | 'plane' | 'car';
}

const INITIAL_EXTRA: TransportExtra = {
  sceneMode: 'chinaNet',
  netLayer: 'all',
  originCity: 'beijing',
  isoHours: 4,
  projectId: 'bridge',
  densityLayer: 'all',
  buildYear: 2014,
  tripMode: 'hsr',
};

const STEP_DEFAULTS: Record<number, Partial<TransportExtra> & { view?: string }> = {
  0: { sceneMode: 'chinaNet', densityLayer: 'all', netLayer: 'all', view: 'chinaNet' },
  1: { sceneMode: 'chinaNet', netLayer: 'hsr', buildYear: 2014, view: 'chinaNet' },
  2: { sceneMode: 'engineering', projectId: 'bridge', view: 'bridge' },
  3: { sceneMode: 'chinaNet', originCity: 'beijing', isoHours: 4, tripMode: 'hsr', view: 'city' },
};

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['高铁', '#3d8bfd', 'line'],
    ['普速铁路', '#8a7a68', 'line'],
    ['内河航道', '#2f7ab8', 'dash'],
    ['机场', '#b23a38', 'dot'],
  ],
  1: [
    ['八纵八横高铁', '#3d8bfd', 'line'],
    ['71118 高速', '#c9a24a', 'line'],
    ['陇海—兰新', '#7ab8ff', 'line'],
  ],
  2: [
    ['桥', '#8a93a0', 'line'],
    ['岛', '#c8b89a', 'fill'],
    ['隧道', '#7a8a98', 'dash'],
  ],
  3: [
    ['等时圈', '#5aa0ff', 'line'],
    ['可达城市', '#ffb84a', 'dot'],
    ['出发城市', '#b23a38', 'dot'],
  ],
};

const LEAD: readonly string[] = [
  '我国交通线东密西疏：东南部人口、城镇、工厂密集，运输需求大；西北部地广人稀、山高谷深。',
  '“八纵八横”高铁主通道和“71118”国家高速公路网，把全国主要城市连成一张网。',
  '一座座超级工程攻克了高山、峡谷、冻土、台风等难题，让天堑变通途。',
  '从一座城市出发，高铁 1—4 小时能到达的范围就是它的“等时圈”。',
];

/** 陇海—兰新建设进度（年份 → 线路完成比例） */
const BUILD_PROGRESS: ReadonlyArray<readonly [number, number]> = [
  [1909, 0.08],
  [1936, 0.36],
  [1952, 0.5],
  [1962, 0.8],
  [1995, 0.92],
  [2014, 1],
];

function buildFraction(year: number): number {
  let value = 0;
  for (const [y, f] of BUILD_PROGRESS) if (year >= y) value = f;
  return value;
}

function partialPath(path: readonly LonLat[], fraction: number): LonLat[] {
  if (fraction <= 0) return [];
  if (fraction >= 1) return [...path];
  const total = path.length - 1;
  const u = fraction * total;
  const i = Math.floor(u);
  const out: LonLat[] = [...path.slice(0, i + 1)];
  const f = u - i;
  if (i < total) {
    const a = path[i];
    const b = path[i + 1];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

function distanceKm(aLon: number, aLat: number, bLon: number, bLat: number): number {
  const toRad = Math.PI / 180;
  const dLat = (bLat - aLat) * toRad;
  const dLon = (bLon - aLon) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * toRad) * Math.cos(bLat * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function readExtra(state: LabEngineState): TransportExtra {
  const mode = state.sceneMode;
  const layer = state.netLayer;
  const density = state.densityLayer;
  const project = state.projectId;
  const trip = state.tripMode;
  return {
    sceneMode: mode === 'engineering' ? 'engineering' : 'chinaNet',
    netLayer: layer === 'hsr' || layer === 'highway' || layer === 'all' ? layer : 'all',
    originCity: HUB_CITIES.some((c) => c.key === state.originCity) ? String(state.originCity) : 'beijing',
    isoHours: typeof state.isoHours === 'number' ? Math.max(1, Math.min(8, state.isoHours)) : 4,
    projectId: project === 'hzmb' || project === 'tibetRail' || project === 'motuo' ? project : 'bridge',
    densityLayer:
      density === 'hsr' || density === 'rail' || density === 'waterway' || density === 'airport' ? density : 'all',
    buildYear: typeof state.buildYear === 'number' ? Math.max(1909, Math.min(2025, Math.round(state.buildYear))) : 2014,
    tripMode: trip === 'plane' || trip === 'car' ? trip : 'hsr',
  };
}

/** 2D 剖解示意（每项工程一张手绘风剖面） */
function ProjectSketch({ project }: { project: SuperProject }) {
  const w = 300;
  const h = 150;
  return (
    <g className="cn8c-sketch">
      <rect x="0" y="0" width={w} height={h} rx="10" fill="#fffdf6" stroke="#8a7c68" strokeWidth="1" />
      {project.key === 'bridge' ? (
        <g>
          <path d="M0,120 L70,120 L110,132 L150,140 L190,132 L230,120 L300,120 L300,150 L0,150 Z" fill="#6a5a48" opacity="0.85" />
          <path d="M60,120 L150,138 L240,120" fill="none" stroke="#3a8ec8" strokeWidth="6" opacity="0.8" />
          <line x1="20" y1="52" x2="280" y2="52" stroke="#d8dde4" strokeWidth="6" />
          <rect x="78" y="22" width="8" height="98" fill="#8a93a0" />
          <rect x="214" y="22" width="8" height="98" fill="#8a93a0" />
          <path d="M82,24 Q150,70 218,24" fill="none" stroke="#c9d2dc" strokeWidth="2" />
          <text x="150" y="18" textAnchor="middle" fontSize="10" fill="#2f261e">主跨 1420 m · 桥面距江面约 625 m</text>
        </g>
      ) : null}
      {project.key === 'hzmb' ? (
        <g>
          <rect x="0" y="92" width={w} height="58" fill="#3a7a98" opacity="0.75" />
          <line x1="10" y1="72" x2="118" y2="72" stroke="#dfe6ee" strokeWidth="5" />
          <path d="M118,72 L150,112 L196,112" fill="none" stroke="#7a8a98" strokeWidth="5" strokeDasharray="6 4" />
          <line x1="196" y1="72" x2="292" y2="72" stroke="#dfe6ee" strokeWidth="5" />
          <ellipse cx="134" cy="70" rx="14" ry="6" fill="#c8b89a" />
          <ellipse cx="212" cy="70" rx="14" ry="6" fill="#c8b89a" />
          <text x="150" y="24" textAnchor="middle" fontSize="10" fill="#2f261e">桥 29.6 km + 岛 + 6.7 km 沉管隧道</text>
          <text x="150" y="136" textAnchor="middle" fontSize="9.5" fill="#fbf7ec">伶仃洋主航道留给巨轮通航</text>
        </g>
      ) : null}
      {project.key === 'tibetRail' ? (
        <g>
          <path d="M0,112 L60,96 L120,100 L180,84 L240,92 L300,78 L300,150 L0,150 Z" fill="#9a8f78" opacity="0.85" />
          <path d="M10,100 L70,84 L130,88 L190,72 L250,80 L292,66" fill="none" stroke="#d0d6de" strokeWidth="4" />
          {[40, 80, 120, 160, 200, 240].map((x) => (
            <line key={x} x1={x} y1={74} x2={x} y2={96} stroke="#b0b8c0" strokeWidth="2.4" />
          ))}
          <text x="150" y="26" textAnchor="middle" fontSize="10" fill="#2f261e">以桥代路 + 热棒给冻土降温</text>
          <text x="150" y="142" textAnchor="middle" fontSize="9.5" fill="#fbf7ec">唐古拉车站海拔 5072 m</text>
        </g>
      ) : null}
      {project.key === 'motuo' ? (
        <g>
          <path d="M0,150 L0,60 L60,18 L110,58 L160,22 L210,64 L260,30 L300,70 L300,150 Z" fill="#5f7a4e" opacity="0.85" />
          <path
            d="M20,128 Q60,60 90,112 Q120,150 150,86 Q180,30 210,110 Q240,150 280,78"
            fill="none"
            stroke="#c2a878"
            strokeWidth="4"
          />
          <text x="150" y="16" textAnchor="middle" fontSize="10" fill="#2f261e">盘山公路 + 嘎隆拉隧道</text>
          <text x="150" y="144" textAnchor="middle" fontSize="9.5" fill="#fbf7ec">2013 年结束墨脱不通公路的历史</text>
        </g>
      ) : null}
    </g>
  );
}

export default function TransportLab() {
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

  const [zoomOpen, setZoomOpen] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);

  const patchRef = useRef(engineApi.patchExtra);
  patchRef.current = engineApi.patchExtra;
  const patch = useCallback((partial: Partial<TransportExtra>) => {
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

  const reset = useCallback(() => {
    engine.reset();
    setZoomOpen(false);
    setThinkOpen(false);
  }, [engine]);

  const handlePick = useCallback(
    (lon: number, lat: number, hitId?: string) => {
      if (hitId && HUB_CITIES.some((c) => c.key === hitId)) {
        engine.patchState?.({ originCity: hitId });
        engine.setView('city');
        return;
      }
      let best: string | null = null;
      let bestDist = 2.6;
      for (const city of HUB_CITIES) {
        const d = Math.hypot(city.lon - lon, city.lat - lat);
        if (d < bestDist) {
          bestDist = d;
          best = city.key;
        }
      }
      if (best) {
        engine.patchState?.({ originCity: best });
        engine.setView('city');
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
      pickAt3d(lon, lat, hitId) {
        handlePick(lon, lat, hitId);
      },
    }),
    [engineApi.engine, handlePick],
  );

  const displayState = useMemo(() => ({ ...state, legend: LEGENDS[state.step] ?? LEGENDS[0] }), [state]);

  const origin = cityByKey(extra.originCity);
  const [ox, oy] = proj.xy(origin.lon, origin.lat);
  const [ox2] = proj.xy(origin.lon + 1, origin.lat);
  const pxPerKm = Math.abs(ox2 - ox) / (111.32 * Math.cos((origin.lat * Math.PI) / 180));
  const isoRadiusKm = (hours: number): number => {
    const samples = HUB_CITIES.filter((city) => city.key !== origin.key)
      .map((city) => ({
        hours: hsrHours(origin.key, city.key),
        km: distanceKm(origin.lon, origin.lat, city.lon, city.lat),
      }))
      .sort((a, b) => a.hours - b.hours);
    if (samples.length === 0) return Math.max(0, (hours - 0.4) * 260);
    const exact = samples.find((sample) => Math.abs(sample.hours - hours) < 0.05);
    if (exact) return exact.km;
    const lower = [...samples].reverse().find((sample) => sample.hours <= hours);
    const upper = samples.find((sample) => sample.hours >= hours);
    if (!lower) return upper ? upper.km : 0;
    if (!upper) return lower.km;
    const t = (hours - lower.hours) / Math.max(0.01, upper.hours - lower.hours);
    return lower.km + (upper.km - lower.km) * t;
  };
  const reachable = HUB_CITIES.filter((city) => city.key !== origin.key && hsrHours(origin.key, city.key) <= extra.isoHours);
  const longhai = HSR_LINES.find((line) => line.key === 'longhai')!;
  const longhaiPartial = partialPath(longhai.path, buildFraction(extra.buildYear));
  const project = SUPER_PROJECTS.find((p) => p.key === extra.projectId) ?? SUPER_PROJECTS[0];
  const trip = TRIP_PLANS.find((plan) => plan.key === extra.tripMode) ?? TRIP_PLANS[0];

  const showHsr = state.step === 0 ? extra.densityLayer === 'all' || extra.densityLayer === 'hsr' : extra.netLayer === 'hsr' || extra.netLayer === 'all';
  const showHighway = state.step === 0 ? false : extra.netLayer === 'highway' || extra.netLayer === 'all';
  const showRail = state.step === 0 && (extra.densityLayer === 'all' || extra.densityLayer === 'rail');
  const showWaterway = state.step === 0 && (extra.densityLayer === 'all' || extra.densityLayer === 'waterway');
  const showAirport = state.step === 0 && (extra.densityLayer === 'all' || extra.densityLayer === 'airport');

  const stage = (
    <>
      <ChinaStage proj={proj} paused={paused2d} onPick={(lon, lat) => handlePick(lon, lat)}>
        {/* 普速铁路 */}
        {showRail
          ? RAIL_LINES.map((line) => (
              <MapLine key={line.key} proj={proj} path={line.path} color={line.color} width={1.6} dash="5 4" opacity={0.85} />
            ))
          : null}
        {/* 内河航道 */}
        {showWaterway
          ? WATERWAYS.map((way) => (
              <MapLine key={way.key} proj={proj} path={way.path} color={way.color} width={2.4} dash="8 5" opacity={0.8} />
            ))
          : null}
        {/* 高速公路 */}
        {showHighway
          ? HIGHWAY_LINES.map((line) => (
              <MapLine key={line.key} proj={proj} path={line.path} color={line.color} width={2.2} opacity={0.9} />
            ))
          : null}
        {/* 高铁 */}
        {showHsr
          ? HSR_LINES.map((line) => (
              <MapLine
                key={line.key}
                proj={proj}
                path={line.path}
                color={line.color}
                width={line.in3d ? 2.8 : 2}
                opacity={line.in3d ? 1 : 0.8}
                glow={line.in3d}
              />
            ))
          : null}

        {/* 步骤 1：胡焕庸线 */}
        {state.step === 0 ? (
          <g>
            <MapLine proj={proj} path={HUHUYONG_LINE} color="#b23a38" width={2} dash="9 6" />
            <MapLabel
              x={proj.xy(118.5, 40)[0]}
              y={proj.xy(118.5, 40)[1]}
              text="黑河—腾冲线"
              color="#b23a38"
              size={10.5}
              dy={-6}
            />
          </g>
        ) : null}

        {/* 步骤 2：陇海—兰新建设进度 */}
        {state.step === 1 && longhaiPartial.length > 1 ? (
          <g>
            <MapLine proj={proj} path={longhai.path} color="#c9d6e4" width={5} opacity={0.55} />
            <MapLine proj={proj} path={longhaiPartial} color="#2b67a3" width={5} />
            <MapLabel
              x={proj.xy(103.8, 36)[0]}
              y={proj.xy(103.8, 36)[1]}
              text={`陇海—兰新 ${extra.buildYear} 年`}
              color="#2b67a3"
              size={10.5}
              dy={-8}
            />
          </g>
        ) : null}

        {/* 机场 */}
        {showAirport
          ? AIRPORTS.map((airport) => (
              <PointLabel
                key={airport.key}
                proj={proj}
                lon={airport.lon}
                lat={airport.lat}
                text={airport.name}
                color="#b23a38"
                dot="#b23a38"
                size={9.5}
                dy={12}
              />
            ))
          : null}

        {/* 步骤 4：等时圈 */}
        {state.step === 3 ? (
          <g className="cn8c-iso">
            {[1, 2, 3, 4, 5, 6, 7, 8]
              .filter((hours) => hours <= extra.isoHours)
              .map((hours) => {
                const km = isoRadiusKm(hours);
                return (
                  <circle
                    key={hours}
                    cx={ox}
                    cy={oy}
                    r={Math.max(4, km * pxPerKm)}
                    fill="none"
                    stroke="#5aa0ff"
                    strokeWidth={hours === extra.isoHours ? 2 : 1}
                    opacity={hours === extra.isoHours ? 0.95 : 0.45}
                  />
                );
              })}
            <circle cx={ox} cy={oy} r={Math.max(4, isoRadiusKm(extra.isoHours) * pxPerKm)} fill="#5aa0ff" opacity="0.1" />
          </g>
        ) : null}

        {/* 城市枢纽 */}
        {HUB_CITIES.map((city) => {
          const on = state.step === 3 && city.key === origin.key;
          const can = state.step === 3 && reachable.some((c) => c.key === city.key);
          return (
            <PointLabel
              key={city.key}
              proj={proj}
              lon={city.lon}
              lat={city.lat}
              text={city.name}
              color={on ? '#b23a38' : can ? '#c06f17' : '#2f261e'}
              dot={on ? '#b23a38' : can ? '#ffb84a' : '#2f261e'}
              size={on ? 12 : 10.5}
              dy={-7}
              active={on}
              onClick={() => handlePick(city.lon, city.lat, city.key)}
            />
          );
        })}

        {/* 步骤 4：十八洞村 */}
        {state.step === 3 ? (
          <PointLabel
            proj={proj}
            lon={SHIBADONG.lon}
            lat={SHIBADONG.lat}
            text={SHIBADONG.name}
            color="#3d7a4f"
            dot="#3d7a4f"
            size={10.5}
            dy={13}
          />
        ) : null}

        {/* 步骤 3：工程剖解图 */}
        {state.step === 2 ? (
          <g transform={`translate(${proj.frame.x0 + 8}, ${proj.frame.y0 + 8})`}>
            <ProjectSketch project={project} />
          </g>
        ) : null}
      </ChinaStage>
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
          <ControlSection title="四层交通网" note="切换图层看东密西疏">
            <PresetPills
              items={[
                { key: 'all', label: '全部' },
                { key: 'hsr', label: '高铁' },
                { key: 'rail', label: '普铁' },
                { key: 'waterway', label: '航道' },
                { key: 'airport', label: '机场' },
              ]}
              active={extra.densityLayer}
              onSelect={(key) => {
                const layer = key as DensityLayer;
                patch({
                  densityLayer: layer,
                  netLayer: layer === 'hsr' ? 'hsr' : layer === 'all' ? 'all' : extra.netLayer,
                });
              }}
            />
            <BarList
              data={DENSITY_COMPARE.map((item) => ({
                key: item.key,
                label: item.name,
                value: item.rail,
                color: item.key === 'east' ? '#3d8bfd' : '#c9a24a',
                note: `面积占 ${item.area}% · 铁路里程占 ${item.rail}% · 高速占 ${item.highway}%（示意）`,
              }))}
              unit="%"
            />
            <NoteBox title="为什么东密西疏">
              东南部人口稠密、城镇与工厂集中，运输需求大；西北部地广人稀、山高谷深，建设难度大、成本高。
            </NoteBox>
          </ControlSection>
        ) : null}

        {state.step === 1 ? (
          <ControlSection title="八纵八横 · 71118" note="切换线路图层">
            <PresetPills
              items={[
                { key: 'all', label: '高铁 + 高速' },
                { key: 'hsr', label: '八纵八横高铁' },
                { key: 'highway', label: '71118 高速' },
              ]}
              active={extra.netLayer}
              onSelect={(key) => patch({ netLayer: key as NetLayer })}
            />
            <TickSlider
              label="陇海—兰新建设年份"
              value={extra.buildYear}
              min={1909}
              max={2025}
              step={1}
              unit=" 年"
              onChange={(value) => patch({ buildYear: value })}
            />
            <div className="cn8c-card">
              {LONGHAI_TIMELINE.map((item) => (
                <p key={item.year} style={{ opacity: extra.buildYear >= item.year ? 1 : 0.4, margin: '3px 0' }}>
                  <b>{item.year}</b> {item.title}
                  {extra.buildYear >= item.year ? `：${item.detail}` : ''}
                </p>
              ))}
            </div>
            <NoteBox title="通道意义">
              “八纵八横”高铁主通道连接全国主要城市群；陇海—兰新（陆桥通道）横贯东西，是丝绸之路经济带的重要通道。
            </NoteBox>
          </ControlSection>
        ) : null}

        {state.step === 2 ? (
          <ControlSection title="超级工程剖解" note="切换工程">
            <PresetPills
              items={SUPER_PROJECTS.map((item) => ({ key: item.key, label: item.name }))}
              active={extra.projectId}
              onSelect={(key) => patch({ projectId: key as ProjectId, sceneMode: 'engineering' })}
            />
            <KeyValue
              items={[
                ['位置', project.where],
                ['通车', project.year],
                ['规模', project.length],
                ['难点', project.why],
              ]}
            />
            <NoteBox tone="ok" title={project.highlight}>
              {project.facts.map((fact) => (
                <div key={fact}>· {fact}</div>
              ))}
            </NoteBox>
          </ControlSection>
        ) : null}

        {state.step === 3 ? (
          <>
            <ControlSection title="高铁等时圈" note="点地图上的城市">
              <PresetPills
                items={HUB_CITIES.map((city) => ({ key: city.key, label: city.name }))}
                active={extra.originCity}
                onSelect={(key) => patch({ originCity: key })}
              />
              <TickSlider
                label="等时圈"
                value={extra.isoHours}
                min={1}
                max={8}
                step={1}
                unit=" 小时"
                onChange={(value) => patch({ isoHours: value })}
              />
              <NoteBox tone="ok" title={`${origin.name}出发 · ${extra.isoHours} 小时可达 ${reachable.length} 座城市`}>
                {reachable.length
                  ? reachable
                      .map((city) => `${city.name}（${hsrHours(origin.key, city.key)} h，二等座约 ${hsrFare(origin.key, city.key)} 元）`)
                      .join('；')
                  : '这个时间范围内还没有其他枢纽城市，试着把等时圈调大。'}
              </NoteBox>
            </ControlSection>
            <ControlSection title="十八洞村进京三方案" note="示意估算">
              <PresetPills
                items={TRIP_PLANS.map((plan) => ({ key: plan.key, label: plan.name }))}
                active={extra.tripMode}
                onSelect={(key) => patch({ tripMode: key as TransportExtra['tripMode'] })}
              />
              <KeyValue
                items={[
                  ['路线', trip.route],
                  ['耗时', `${trip.hours} 小时`],
                  ['费用', `约 ${trip.cost} 元`],
                  ['优点', trip.pros],
                  ['不足', trip.cons],
                ]}
              />
              <BarList
                data={TRIP_PLANS.map((plan) => ({
                  key: plan.key,
                  label: plan.name,
                  value: plan.hours,
                  color: plan.key === extra.tripMode ? '#b23a38' : '#2b67a3',
                  note: `约 ${plan.cost} 元`,
                }))}
                unit=" h"
                highlight={extra.tripMode}
                onSelect={(key) => patch({ tripMode: key as TransportExtra['tripMode'] })}
              />
              <NoteBox title="选哪种方式">
                出行距离、货物性质、时间要求、费用预算都影响选择：远距离赶时间选飞机，大宗货物选水运或铁路，中短途选高铁或公路。
              </NoteBox>
            </ControlSection>
          </>
        ) : null}

        <div className="n-readouts">
          <Readout label="出发城市" value={origin.name} tone="red" />
          <Readout label="等时圈" value={extra.isoHours} unit=" h" tone="blue" />
          <Readout label="线路图层" value={state.step === 0 ? extra.densityLayer : extra.netLayer} tone="green" />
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
                交通线的分布不是随机的：它跟着人口、城镇、工厂和自然条件走。东部需求大，所以密；西部地形难，所以疏。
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
