/**
 * `/south` 南方地区 · 鱼米之乡（八年级下册 · 南方地区）
 *
 * 4 个知识点步骤：
 *  1. 地形复杂多样：喀斯特峰林 / 丹霞赤壁 / 东南丘陵茶园 / 四川盆地；
 *  2. 红土地与湿热气候：红壤茶园、800mm 等降水量线与表 8.1（冬季气温与地形阻挡）；
 *  3. 都江堰：鱼嘴四六分水、飞沙堰二八排沙、宝瓶口引水（枯水期 / 洪水期随月份切换）；
 *  4. 鱼米之乡的一年：水田、鱼塘、茶园 12 个月农活日历 + 食材与自然环境配对。
 *
 * 3D 联动字段（与 src/scenes3d/8b/south.ts 完全一致）：
 *  sceneMode（southMap / dujiangyan / fishRiceYear）、month（1..12）、
 *  landformType（karst / danxia / hills / basin）、cropCalendar（all / paddy / fish / tea）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import { CHINA_ISLANDS } from '@/data/geo/chinaBase';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  B8MapWrap,
  B8Stage,
  BarList,
  ChinaLabShell,
  ChinaNotesTail,
  HintLine,
  KeyValue,
  LocalMap,
  MapLegend,
  MapReadout,
  MatchGame,
  MonthCalendar,
  Panel,
  ProfileChart,
  ThinkBlock,
  bandPath,
  mergeBridge,
  useB8Styles,
  useChinaLab,
  usePlayLoop,
} from './_china8bSharedB';
import {
  CROP_CALENDAR,
  DUJIANGYAN_FACTS,
  DUJIANGYAN_PARTS,
  ISO_RAIN_800,
  MONTH_NAMES,
  SOUTH_BOUNDS,
  SOUTH_CLIMATE_CITIES,
  SOUTH_CLIMATE_NOTE,
  SOUTH_FOOD_MATCH,
  SOUTH_LAKES,
  SOUTH_LANDFORMS,
  SOUTH_LANDFORM_BY_KEY,
  SOUTH_NORTH_LINE,
  SOUTH_PLAINS,
  SOUTH_REGION_RING,
  SOUTH_RIVERS,
  TAIWAN_RING,
  djyFlowStrength,
  djySplit,
  paddyColor,
  type CropKey,
  type LonLat,
  type SouthLandformKey,
} from '@/data/geo/chinaRegionsSouthNW';

const page = pageBySlug.get('south')!;

const STEPS = ['地形复杂多样', '红土地与湿热气候', '都江堰', '鱼米之乡的一年'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['southMap', '南方地形', '地形'],
  ['dujiangyan', '都江堰沙盘', '都江堰'],
  ['fishRiceYear', '鱼米之乡的一年', '鱼米'],
];

const MODES = ['southMap', 'dujiangyan', 'fishRiceYear'] as const;
type SouthMode = (typeof MODES)[number];

interface SouthExtra extends Record<string, unknown> {
  sceneMode: SouthMode;
  month: number;
  landformType: SouthLandformKey;
  cropCalendar: 'all' | CropKey;
}

const INITIAL_EXTRA: SouthExtra = {
  sceneMode: 'southMap',
  month: 7,
  landformType: 'karst',
  cropCalendar: 'all',
};

const STEP_DEFAULTS: Record<number, Partial<SouthExtra>> = {
  0: { sceneMode: 'southMap', landformType: 'karst' },
  1: { sceneMode: 'southMap', landformType: 'hills' },
  2: { sceneMode: 'dujiangyan', month: 7 },
  3: { sceneMode: 'fishRiceYear', month: 4, cropCalendar: 'all' },
};

const STEP_VIEWS: Record<number, string> = { 0: 'southMap', 1: 'southMap', 2: 'dujiangyan', 3: 'fishRiceYear' };

const STEP_LEADS = [
  '南方地区地形复杂多样：西有高原盆地，东有丘陵平原，喀斯特、丹霞等特殊地貌广布。',
  '红壤丘陵适合种茶；秦岭、大巴山等山地阻挡冬季风，让四川盆地冬季比同纬度更暖。',
  '都江堰无坝引水：鱼嘴分水、飞沙堰排沙、宝瓶口引水，旱涝都能调节。',
  '水田、鱼塘、茶园一年到头都有农活：看哪几个月最忙，再把食材和自然环境配起来。',
];

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['南方地区', '#f3e3b8', 'fill'],
    ['典型地貌', '#c85a40', 'dot'],
    ['河流湖泊', '#4a9ac8', 'line'],
  ],
  1: [
    ['红壤丘陵', '#b5553c', 'fill'],
    ['秦岭—淮河线', '#b23a38', 'dash'],
    ['800mm 等降水量线', '#2b67a3', 'line'],
  ],
  2: [
    ['内江（灌溉）', '#3a8ec0', 'line'],
    ['外江（泄洪）', '#5aa8c8', 'line'],
    ['成都平原', '#6f9a4a', 'fill'],
  ],
  3: [
    ['水田', '#3f7a48', 'fill'],
    ['鱼塘', '#3a7a88', 'fill'],
    ['茶园', '#4f8a3a', 'fill'],
  ],
};

const LANDFORM_KEYS: readonly SouthLandformKey[] = ['karst', 'danxia', 'hills', 'basin'];
const CROP_KEYS: readonly CropKey[] = ['paddy', 'fish', 'tea'];

/**
 * 标注避让（实测重叠 6 处）：
 * 成都平原↔成都、珠江三角洲↔广州、四川盆地↔成都、滇池↔昆明、
 * 洞庭湖平原↔洞庭湖、鄱阳湖平原↔鄱阳湖。
 */
const PLAIN_LABEL: Record<string, { readonly dx: number; readonly dy: number; readonly anchor: 'start' | 'middle' | 'end' }> = {
  chengdu: { dx: 0, dy: 26, anchor: 'middle' },
  zhujiang: { dx: 0, dy: 28, anchor: 'middle' },
  dongting: { dx: 0, dy: 22, anchor: 'middle' },
  poyang: { dx: 30, dy: 16, anchor: 'middle' },
};
const LANDFORM_LABEL: Record<string, { readonly dx: number; readonly dy: number; readonly anchor: 'start' | 'end' }> = {
  basin: { dx: -16, dy: -8, anchor: 'end' },
};
const CITY_LABEL: Record<string, { readonly dx: number; readonly dy: number; readonly anchor: 'start' | 'end' }> = {
  kunming: { dx: 7, dy: -9, anchor: 'start' },
};

function readExtra(state: LabEngineState): SouthExtra {
  const mode = MODES.includes(state.sceneMode as SouthMode) ? (state.sceneMode as SouthMode) : 'southMap';
  const landKey = LANDFORM_KEYS.includes(state.landformType as SouthLandformKey)
    ? (state.landformType as SouthLandformKey)
    : 'basin';
  const crop = state.cropCalendar;
  const cropKey: 'all' | CropKey =
    crop === 'all' || CROP_KEYS.includes(crop as CropKey) ? (crop as 'all' | CropKey) : 'all';
  return {
    sceneMode: mode,
    month: typeof state.month === 'number' ? Math.max(1, Math.min(12, Math.round(state.month))) : 7,
    landformType: landKey,
    cropCalendar: cropKey,
  };
}

/** 四类地貌的示意剖面 */
function LandformSketch({ kind }: { kind: SouthLandformKey }) {
  useB8Styles();
  if (kind === 'karst') {
    return (
      <svg viewBox="0 0 320 120" role="img" aria-label="喀斯特峰林剖面">
        <path d="M0,110 L0,70 L30,70 L40,30 L52,70 L70,70 L82,22 L96,70 L120,70 L132,36 L146,70 L180,70 L192,26 L206,70 L240,70 L252,40 L266,70 L320,70 L320,110 Z" fill="#8a9a7a" stroke="#2f261e" strokeWidth={1.1} />
        <path d="M60,96 q14,-18 28,0 q10,14 24,0" fill="none" stroke="#2f261e" strokeWidth={1} />
        <ellipse cx={100} cy={98} rx={16} ry={6} fill="#4a9ac8" opacity={0.8} />
        <path d="M150,60 q10,26 30,30" fill="none" stroke="#4a9ac8" strokeWidth={1.4} strokeDasharray="4 3" />
        <text x={6} y={16} fontSize="11" fill="#2f261e">峰林 · 溶洞 · 地下河</text>
      </svg>
    );
  }
  if (kind === 'danxia') {
    return (
      <svg viewBox="0 0 320 120" role="img" aria-label="丹霞赤壁剖面">
        <path d="M0,110 L0,80 L40,78 L60,40 L110,38 L128,74 L170,72 L186,30 L240,28 L256,76 L320,78 L320,110 Z" fill="#c86848" stroke="#2f261e" strokeWidth={1.1} />
        <path d="M62,52 L108,50 M190,42 L238,40 M64,66 L112,64" stroke="#8a3a28" strokeWidth={1} />
        <path d="M0,80 L40,78 L60,40" fill="none" stroke="#2f261e" strokeWidth={1} />
        <text x={6} y={16} fontSize="11" fill="#2f261e">顶平 · 身陡 · 麓缓</text>
      </svg>
    );
  }
  if (kind === 'hills') {
    return (
      <svg viewBox="0 0 320 120" role="img" aria-label="丘陵茶园剖面">
        <path d="M0,110 L0,88 Q40,60 80,84 T160,80 T240,78 T320,70 L320,110 Z" fill="#b5553c" stroke="#2f261e" strokeWidth={1.1} />
        {[0, 1, 2, 3].map((i) => (
          <path key={i} d={`M${20 + i * 70},${96 - i * 4} q34,-22 68,-2`} fill="none" stroke="#4f8a3a" strokeWidth={3} />
        ))}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <circle key={i} cx={30 + i * 34} cy={78 - (i % 3) * 5} r={4} fill="#3f7a48" />
        ))}
        <text x={6} y={16} fontSize="11" fill="#2f261e">红壤丘陵 · 梯田茶园</text>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 320 120" role="img" aria-label="四川盆地剖面">
      <path d="M0,110 L0,50 L30,20 L58,50 L80,30 L110,66 L210,66 L240,30 L262,50 L290,20 L320,50 L320,110 Z" fill="#8a9a7a" stroke="#2f261e" strokeWidth={1.1} />
      <rect x={110} y={66} width={100} height={8} fill="#7a9a4a" />
      <path d="M120,74 q20,10 40,0" fill="none" stroke="#4a9ac8" strokeWidth={1.6} />
      <path d="M40,34 L96,52" stroke="#2b67a3" strokeWidth={1.4} strokeDasharray="4 3" />
      <text x={6} y={16} fontSize="11" fill="#2f261e">群山环抱 · 紫色土 · 天府之国</text>
    </svg>
  );
}

/** 表 8.1：南方代表城市气候与地形阻挡 */
function ClimateTable({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  useB8Styles();
  return (
    <table className="cnb-table">
      <thead>
        <tr>
          <th>城市</th>
          <th>1 月气温</th>
          <th>7 月气温</th>
          <th>年降水量</th>
          <th>地形对冬季气温的影响</th>
        </tr>
      </thead>
      <tbody>
        {SOUTH_CLIMATE_CITIES.map((city) => (
          <tr key={city.id} className={city.id === selected ? 'on' : undefined} onClick={() => onSelect(city.id)} style={{ cursor: 'pointer' }}>
            <td>{city.name}</td>
            <td className="num">{city.jan}℃</td>
            <td className="num">{city.jul}℃</td>
            <td className="num">{city.rain} mm</td>
            <td>{city.barrier}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 都江堰平面示意：鱼嘴 / 飞沙堰 / 宝瓶口 + 水流 */
function DujiangyanDiagram({ month }: { month: number }) {
  useB8Styles();
  const flow = djyFlowStrength(month);
  const split = djySplit(flow);
  const flood = month >= 6 && month <= 9;
  return (
    <svg viewBox="0 0 640 300" role="img" aria-label="都江堰分水示意">
      <rect x={0} y={0} width={640} height={300} fill="#f3ead7" />
      {/* 成都平原 */}
      <path d="M0,150 L200,120 L260,150 L260,300 L0,300 Z" fill="#8aa86a" opacity={0.55} />
      <text x={20} y={286} fontSize="13" fill="#2f261e">成都平原 · 天府之国</text>
      {/* 岷江干流 */}
      <path d="M320,0 L320,70" stroke="#3a8ec0" strokeWidth={26} fill="none" />
      <path d="M320,0 L320,70" className="cnb-flow" stroke="#bfe4ff" strokeWidth={6} fill="none" />
      {/* 外江 */}
      <path d="M320,70 L420,120 L520,190 L620,240" stroke="#5aa8c8" strokeWidth={20} fill="none" />
      <path d="M320,70 L420,120 L520,190 L620,240" className="cnb-flow" stroke="#d8f0ff" strokeWidth={5} fill="none" />
      {/* 内江 */}
      <path d="M320,70 L240,120 L200,160 L200,230" stroke="#3a8ec0" strokeWidth={16} fill="none" />
      <path d="M320,70 L240,120 L200,160 L200,230" className="cnb-flow" stroke="#bfe4ff" strokeWidth={5} fill="none" />
      {/* 鱼嘴 */}
      <path d="M300,62 L320,100 L340,62 Z" fill="#c8b898" stroke="#2f261e" strokeWidth={1.1} />
      <text x={352} y={78} fontSize="13" fill="#2f261e">鱼嘴（分水堤）</text>
      {/* 飞沙堰 */}
      <path d="M262,138 L300,150" stroke="#a09078" strokeWidth={7} strokeLinecap="round" />
      <path d="M270,142 L300,152" className="cnb-flow" stroke="#d8c8a8" strokeWidth={2.5} fill="none" />
      <text x={306} y={158} fontSize="12" fill="#2f261e">飞沙堰（溢洪排沙）</text>
      {/* 宝瓶口 */}
      <path d="M186,196 L214,196 M186,214 L214,214" stroke="#8a7a68" strokeWidth={5} strokeLinecap="round" />
      <text x={96} y={210} fontSize="12" fill="#2f261e">宝瓶口</text>
      <text x={420} y={130} fontSize="12" fill="#2b67a3">外江 · 泄洪</text>
      <text x={150} y={140} fontSize="12" fill="#2b67a3">内江 · 灌溉</text>
      <text x={320} y={18} fontSize="13" fill="#2f261e" textAnchor="middle">岷江（自北向南）</text>
      {/* 分水比例 */}
      <g transform="translate(360,206)">
        <text x={0} y={0} fontSize="12" fill="#2f261e">{flood ? '洪水期' : '枯水期'} · 水流强度 {flow.toFixed(2)}</text>
        <rect x={0} y={8} width={240 * split.inner} height={12} fill="#3a8ec0" />
        <rect x={240 * split.inner} y={8} width={240 * split.outer} height={12} fill="#5aa8c8" />
        <text x={0} y={34} fontSize="11" fill="#2f261e">内江 {Math.round(split.inner * 100)}% · 外江 {Math.round(split.outer * 100)}%</text>
        <rect x={0} y={42} width={240 * split.sedimentInner} height={10} fill="#c8a060" />
        <rect x={240 * split.sedimentInner} y={42} width={240 * split.sedimentOuter} height={10} fill="#a88858" />
        <text x={0} y={66} fontSize="11" fill="#2f261e">泥沙：内江 {Math.round(split.sedimentInner * 100)}% · 外江 {Math.round(split.sedimentOuter * 100)}%</text>
      </g>
    </svg>
  );
}

export default function SouthLab() {
  const read = useCallback((state: LabEngineState) => readExtra(state), []);
  const { state, engine, engineApi, extra, patch, reset, paused2d } = useChinaLab<SouthExtra>({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL_EXTRA,
    stepDefaults: STEP_DEFAULTS,
    stepViews: STEP_VIEWS,
    read,
  });

  const [playing, setPlaying] = useState(false);
  const [cityId, setCityId] = useState('chengdu');
  const accRef = useRef(0);
  const setPlayRef = useRef(engineApi.setPlay);
  setPlayRef.current = engineApi.setPlay;
  useEffect(() => {
    setPlayRef.current(playing);
  }, [playing]);

  const landform = SOUTH_LANDFORM_BY_KEY.get(extra.landformType) ?? SOUTH_LANDFORMS[3];
  const month = extra.month;
  const busyRow = CROP_CALENDAR.map((crop) => ({
    label: crop.name,
    value: crop.tasks.find((t) => t.month === month)?.busy ?? 1,
    color: crop.color,
  }));

  usePlayLoop(playing, (dt) => {
    accRef.current += dt;
    // 按当前场景模式播放：地图模式播地貌，其余模式播月份（否则会出现看不见的空转）
    if (extra.sceneMode === 'southMap') {
      if (accRef.current >= 1.2) {
        accRef.current = 0;
        const index = LANDFORM_KEYS.indexOf(extra.landformType);
        patch({ landformType: LANDFORM_KEYS[(index + 1) % LANDFORM_KEYS.length] });
      }
      return;
    }
    if (accRef.current >= 0.55) {
      accRef.current = 0;
      patch({ month: month >= 12 ? 1 : month + 1 });
    }
  });

  const togglePlay = useCallback(() => setPlaying((value) => !value), []);
  useEffect(() => {
    const onPlay = () => togglePlay();
    window.addEventListener('lab-play', onPlay);
    return () => window.removeEventListener('lab-play', onPlay);
  }, [togglePlay]);

  const setMode = useCallback(
    (mode: string) => {
      patch({ sceneMode: mode as SouthMode });
      engineApi.setView(mode);
    },
    [engineApi, patch],
  );

  // 3D 剧场切视角时同步 2D 场景模式（否则 2D 舞台与剧场机位脱节）
  useEffect(() => {
    if (MODES.includes(state.view as SouthMode) && state.view !== extra.sceneMode) {
      patch({ sceneMode: state.view as SouthMode });
    }
  }, [state.view, extra.sceneMode, patch]);

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(
    () =>
      mergeBridge(engine, {
        pickAt3d(xOrLon, zOrLat) {
          const isWorld = Math.abs(xOrLon) <= 14 && Math.abs(zOrLat) <= 11;
          const lon = isWorld ? 73 + ((xOrLon / 28) + 0.5) * 62 : xOrLon;
          const lat = isWorld ? 17.5 + (0.5 - zOrLat / 22) * 37 : zOrLat;
          let best: SouthLandformKey = extra.landformType;
          let bestDist = Infinity;
          for (const item of SOUTH_LANDFORMS) {
            const d = Math.hypot(item.lon - lon, item.lat - lat);
            if (d < bestDist) {
              bestDist = d;
              best = item.key;
            }
          }
          patch({ landformType: best });
        },
      }),
    [engine, extra.landformType, patch],
  );

  const southLand = useMemo<readonly (readonly LonLat[])[]>(
    () => [SOUTH_REGION_RING, ...CHINA_ISLANDS.slice(0, -1), TAIWAN_RING],
    [],
  );
  const selectedCity = SOUTH_CLIMATE_CITIES.find((c) => c.id === cityId) ?? SOUTH_CLIMATE_CITIES[0];

  const mapStage = (
    <B8MapWrap
      legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
      readout={
        <MapReadout
          title={state.step === 0 ? '典型地貌' : '红壤与气候'}
          value={state.step === 0 ? landform.name : selectedCity.name}
          sub={state.step === 0 ? landform.where : `1 月 ${selectedCity.jan}℃ · 年降水 ${selectedCity.rain}mm`}
        />
      }
    >
      <LocalMap bounds={SOUTH_BOUNDS} width={1000} height={700} land={southLand} graticuleStep={5} paused={paused2d} ariaLabel="南方地区地图">
        {({ proj }) => (
          <>
            {state.step === 1 ? (
              <path
                d={`M${SOUTH_REGION_RING.map(([lon, lat]) => `${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' L')} Z`}
                fill="#b5553c"
                fillOpacity={0.12}
                stroke="none"
              />
            ) : null}
            {SOUTH_RIVERS.map((river) => (
              <path
                key={river.id}
                className="cnb-river"
                d={bandPath(
                  river.pts.map(([lon, lat]) => ({ lon, lat, halfWidth: river.halfWidth })),
                  proj,
                )}
                opacity={0.85}
              />
            ))}
            {SOUTH_LAKES.map((lake) => {
              // 湖泊半径按投影实际比例（投影已按 cos(lat) 校正），不再用画框宽度硬除
              const rx = lake.r * (proj.x(lake.lon + 1) - proj.x(lake.lon));
              const ry = lake.r * (proj.y(lake.lat) - proj.y(lake.lat + 1)) * 0.7;
              return <ellipse key={lake.id} className="cnb-lake" cx={proj.x(lake.lon)} cy={proj.y(lake.lat)} rx={rx} ry={ry} />;
            })}
            <path className="cnb-dash" d={SOUTH_NORTH_LINE.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' ')} />
            <text className="cnb-hand" x={proj.x(109)} y={proj.y(34.4)}>秦岭—淮河线</text>
            {state.step === 1 ? (
              <>
                <path
                  d={ISO_RAIN_800.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' ')}
                  fill="none"
                  stroke="#2b67a3"
                  strokeWidth={2}
                  strokeDasharray="7 4"
                />
                <text className="cnb-note" x={proj.x(104.6)} y={proj.y(24.2)}>800mm 等降水量线</text>
                {SOUTH_CLIMATE_CITIES.map((city) => {
                  const place = CITY_LABEL[city.id] ?? { dx: 7, dy: 4, anchor: 'start' as const };
                  return (
                  <g key={city.id} onClick={() => setCityId(city.id)} style={{ cursor: 'pointer' }}>
                    <circle
                      cx={proj.x(city.lon)}
                      cy={proj.y(city.lat)}
                      r={city.id === cityId ? 6 : 4}
                      fill={city.id === cityId ? '#b23a38' : '#fffdf6'}
                      stroke="#2f261e"
                      strokeWidth={1.1}
                    />
                    <text className="cnb-city-label" x={proj.x(city.lon) + place.dx} y={proj.y(city.lat) + place.dy} textAnchor={place.anchor}>
                      {city.name}
                    </text>
                  </g>
                  );
                })}
              </>
            ) : null}
            {SOUTH_PLAINS.map((plain) => {
              const place = PLAIN_LABEL[plain.id] ?? { dx: 0, dy: 0, anchor: 'middle' as const };
              return (
                <text key={plain.id} className="cnb-note" x={proj.x(plain.lon) + place.dx} y={proj.y(plain.lat) + place.dy} textAnchor={place.anchor}>
                  {plain.name}
                </text>
              );
            })}
            {SOUTH_LANDFORMS.map((item) => {
              const on = item.key === extra.landformType;
              const place = LANDFORM_LABEL[item.key] ?? { dx: 11, dy: 4, anchor: 'start' as const };
              return (
                <g key={item.key} onClick={() => patch({ landformType: item.key })} style={{ cursor: 'pointer' }}>
                  <circle cx={proj.x(item.lon)} cy={proj.y(item.lat)} r={on ? 9 : 6} fill={on ? '#c85a40' : '#e8c8a0'} stroke="#2f261e" strokeWidth={1.2} />
                  <text
                    className="cnb-city-label"
                    x={proj.x(item.lon) + place.dx}
                    y={proj.y(item.lat) + place.dy}
                    textAnchor={place.anchor}
                    fontWeight={on ? 600 : 400}
                  >
                    {item.name}
                  </text>
                </g>
              );
            })}
          </>
        )}
      </LocalMap>
    </B8MapWrap>
  );

  const stage = (
    <B8Stage>
      {extra.sceneMode === 'dujiangyan' ? (
        <B8MapWrap
          legend={<MapLegend items={LEGENDS[2]} />}
          readout={<MapReadout title="都江堰" value={month >= 6 && month <= 9 ? '洪水期' : '枯水期'} sub={`${month} 月 · 分水 ${Math.round(djySplit(djyFlowStrength(month)).inner * 100)} : ${Math.round(djySplit(djyFlowStrength(month)).outer * 100)}`} />}
        >
          <div style={{ width: '100%' }}>
            <DujiangyanDiagram month={month} />
          </div>
        </B8MapWrap>
      ) : extra.sceneMode === 'fishRiceYear' ? (
        <B8MapWrap
          legend={<MapLegend items={LEGENDS[3]} />}
          readout={<MapReadout title="鱼米之乡" value={`${month} 月`} sub={CROP_CALENDAR.map((c) => `${c.name}：${c.tasks[month - 1].name}`).join('；')} />}
        >
          <div style={{ width: '100%', display: 'grid', gap: 8 }}>
            <Panel title="12 个月农活日历（点月份或作物）">
              <MonthCalendar
                crops={CROP_CALENDAR}
                month={month}
                activeCrop={extra.cropCalendar}
                onMonth={(m) => patch({ month: m })}
                onCrop={(key) => patch({ cropCalendar: key as 'all' | CropKey })}
                monthNames={MONTH_NAMES}
              />
            </Panel>
            <div className="cnb-grid2">
              <Panel title={`${month} 月忙碌程度（1 闲 – 3 最忙）`}>
                <BarList items={busyRow} max={3} unit=" 级" />
              </Panel>
              <Panel title="水田颜色随月份（与 3D 沙盘同步）">
                <div className="cnb-pill-row">
                  {MONTH_NAMES.map((label, i) => (
                    <span
                      key={label}
                      className="cnb-chip"
                      style={{
                        background: paddyColor(i + 1),
                        color: '#fffdf6',
                        borderColor: i + 1 === month ? '#b23a38' : undefined,
                        boxShadow: i + 1 === month ? '0 0 0 2px rgba(178,58,56,.25)' : undefined,
                      }}
                      onClick={() => patch({ month: i + 1 })}
                    >
                      {label}
                    </span>
                  ))}
                </div>
                <HintLine>4–6 月插秧返青，7–9 月抽穗灌浆，10 月收割，其余月份翻耕备耕。</HintLine>
              </Panel>
            </div>
          </div>
        </B8MapWrap>
      ) : (
        mapStage
      )}

      {extra.sceneMode === 'southMap' && state.step === 0 ? (
        <div className="cnb-grid2">
          <Panel title={`${landform.name} · ${landform.where}`}>
            <LandformSketch kind={landform.key} />
            <HintLine>{landform.feature}。{landform.note}</HintLine>
          </Panel>
          <Panel title="南方地区地形构成">
            <KeyValue
              items={[
                ['范围', '秦岭—淮河以南、青藏高原以东'],
                ['地形', '高原、盆地、平原、丘陵交错'],
                ['河流', '长江、珠江等河湖众多'],
                ['耕地', '以水田为主，一年两熟到三熟'],
              ]}
            />
          </Panel>
        </div>
      ) : null}

      {extra.sceneMode === 'southMap' && state.step === 1 ? (
        <div className="cnb-grid2">
          <Panel title="表 8.1 · 南方代表城市气候与地形阻挡（示意）">
            <ClimateTable selected={cityId} onSelect={setCityId} />
          </Panel>
          <Panel title="红土地 · 茶园 · 湿热气候">
            <ProfileChart
              samples={[
                { x: 0, y: 20, color: '#b5553c' },
                { x: 1, y: 320, color: '#4f8a3a' },
                { x: 2, y: 180, color: '#b5553c' },
                { x: 3, y: 420, color: '#4f8a3a' },
                { x: 4, y: 60, color: '#8aaa4a' },
              ]}
              yMin={0}
              yMax={500}
              height={150}
              markerLabel="红壤丘陵"
              xLabels={[
                [0, '丘陵'],
                [1, '茶园'],
                [2, '红土'],
                [4, '水田'],
              ]}
            />
            <HintLine>{SOUTH_CLIMATE_NOTE}</HintLine>
          </Panel>
        </div>
      ) : null}

      {extra.sceneMode === 'dujiangyan' ? (
        <div className="cnb-grid2">
          <Panel title="都江堰三大工程">
            <KeyValue items={DUJIANGYAN_PARTS.map((part) => [part.name, `${part.role}——${part.detail}`])} />
          </Panel>
          <Panel title="工程档案">
            <KeyValue items={DUJIANGYAN_FACTS.map((fact) => [fact.label, fact.value])} />
          </Panel>
        </div>
      ) : null}

      {extra.sceneMode === 'fishRiceYear' && state.step === 3 ? (
        <Panel title="食材与自然环境配对（先点左边，再点右边）">
          <MatchGame
            left={SOUTH_FOOD_MATCH.map((item) => ({ id: item.id, text: item.food }))}
            right={[...SOUTH_FOOD_MATCH]
              .sort((a, b) => a.env.localeCompare(b.env))
              .map((item) => ({ id: item.id, text: item.env }))}
            pairs={new Map(SOUTH_FOOD_MATCH.map((item) => [item.id, item.id] as const))}
          />
          <HintLine>{SOUTH_FOOD_MATCH.map((item) => `${item.food}：${item.why}`).join(' ')}</HintLine>
        </Panel>
      ) : null}
    </B8Stage>
  );

  const notes = (
    <>
      <div className="n-head">
        <span className="n-step">
          知识点 <b>{state.step + 1}</b> / {STEPS.length}
        </span>
        <h2 className="n-sub">{STEPS[state.step]}</h2>
        <p className="n-lead">{STEP_LEADS[state.step]}</p>
      </div>
      <div className="n-body">
        <ControlSection title="场景" note="与 3D 剧场同步切换">
          <PresetPills
            items={[
              { key: 'southMap', label: '南方地形' },
              { key: 'dujiangyan', label: '都江堰' },
              { key: 'fishRiceYear', label: '鱼米之乡' },
            ]}
            active={extra.sceneMode}
            onSelect={setMode}
          />
        </ControlSection>

        {extra.sceneMode === 'southMap' ? (
          <ControlSection title="典型地貌" note="点地图或按钮">
            <PresetPills
              items={SOUTH_LANDFORMS.map((item) => ({ key: item.key, label: item.name }))}
              active={extra.landformType}
              onSelect={(key) => patch({ landformType: key as SouthLandformKey })}
            />
            <HintLine>{landform.feature}。{landform.note}</HintLine>
          </ControlSection>
        ) : null}

        {extra.sceneMode === 'dujiangyan' ? (
          <ControlSection title="月份" note="决定枯水期 / 洪水期">
            <TickSlider label="月份" value={month} min={1} max={12} step={1} unit=" 月" onChange={(value) => patch({ month: value })} />
            <PresetPills
              items={[
                { key: '1', label: '枯水期（1 月）' },
                { key: '7', label: '洪水期（7 月）' },
              ]}
              active={String(month === 7 ? 7 : month === 1 ? 1 : month)}
              onSelect={(key) => patch({ month: Number(key) })}
            />
          </ControlSection>
        ) : null}

        {extra.sceneMode === 'fishRiceYear' ? (
          <>
            <ControlSection title="月份" note="水田 / 鱼塘 / 茶园">
              <TickSlider label="月份" value={month} min={1} max={12} step={1} unit=" 月" onChange={(value) => patch({ month: value })} />
            </ControlSection>
            <ControlSection title="农活日历" note="只高亮一种">
              <PresetPills
                items={[
                  { key: 'all', label: '全部' },
                  ...CROP_CALENDAR.map((crop) => ({ key: crop.key, label: crop.name })),
                ]}
                active={extra.cropCalendar}
                onSelect={(key) => patch({ cropCalendar: key as 'all' | CropKey })}
              />
            </ControlSection>
          </>
        ) : null}

        <div className="n-readouts">
          <Readout label="场景" value={extra.sceneMode === 'southMap' ? '南方地形' : extra.sceneMode === 'dujiangyan' ? '都江堰' : '鱼米之乡'} tone="blue" />
          <Readout label="地貌" value={landform.name} tone="red" />
          <Readout label="月份" value={month} unit=" 月" tone="amber" />
          <Readout label="分水" value={`${Math.round(djySplit(djyFlowStrength(month)).inner * 100)}:${Math.round(djySplit(djyFlowStrength(month)).outer * 100)}`} tone="green" />
        </div>

        <ChinaNotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="水田插秧、鱼塘增氧、茶园采摘都有忙闲：一年两熟到三熟的水田最忙的是 4 月插秧、7 月抢收抢种、10 月收割。" />}
          quiz={<InteractiveQuiz page={page} />}
        />
      </div>
    </>
  );

  return (
    <ChinaLabShell
      page={page}
      steps={STEPS}
      views={VIEWS}
      state={state}
      engine={bridge}
      engineApi={engineApi}
      onStep={engineApi.setStep}
      onSetView={engineApi.setView}
      onReset={() => {
        setPlaying(false);
        reset();
      }}
      onTogglePlay={togglePlay}
      onToggleTeacher={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
      stage={stage}
      notes={notes}
      legend={LEGENDS[state.step] ?? LEGENDS[0]}
      zoomTitle="南方地区 · 鱼米之乡"
    />
  );
}
