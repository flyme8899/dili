/**
 * `/north` 北方地区 · 自然特征与农业（八年级下册 8b-02）。
 *
 * 2D 书页：
 * - 步骤 0「范围与土壤」：北方地区范围、黑土地 / 黄土地分区（soilLayer）；
 * - 步骤 1「三地气候」：齐齐哈尔 / 济南 / 延安气温曲线与降水柱状对比（cityCompare）；
 * - 步骤 2「一年农事」：拖动 1—12 月指针，看华北冬小麦—夏玉米与东北玉米（month）；
 * - 步骤 3「春旱与节水」：华北春旱成因 + 喷灌 / 滴灌 / 地膜节水对比（irrigationMode）。
 *
 * 3D 联动（src/scenes3d/8b/north.ts）：sceneMode / month / soilLayer / irrigationMode / cityCompare，
 * 视角 northMap / wheatField。
 */
import { useCallback, useId, useMemo, useRef } from 'react';
import { geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import { CHINA_ISLANDS, CHINA_MAIN, isInChina, pointInRing } from '@/data/geo/chinaBase';
import { ISO_RAIN_400, QINLING_HUAIHE, chinaElevM } from '@/data/geo/chinaClimate';
import {
  IRRIGATION_MODES,
  MONTH_NAMES,
  NORTH_CITIES,
  NORTH_CITY_BY_KEY,
  NORTH_FARM_CALENDAR,
  NORTH_VIEW,
  SOIL_ZONES,
  SPRING_DROUGHT_CAUSES,
  inNorth,
  type NorthCityKey,
  type SoilKey,
} from '@/data/geo/chinaRegionsNorth';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  BLUE,
  ChinaLabShell,
  ChinaRaster,
  ChinaStage,
  DotLabel,
  INK,
  LandLayer,
  MonthPills,
  MonthStrip,
  NotesBody,
  NotesHead,
  Panel,
  PathLayer,
  RED,
  RegionMapFrame,
  SOFT,
  STAGE_H,
  STAGE_W,
  clamp,
  createRegionProjection,
  numOf,
  pointsToPath,
  strOf,
  useChinaLesson,
  usePlayDriver,
  type RasterColor,
  type StageProj,
} from './_china8bSharedA';

const page = pageBySlug.get('north')!;

const STEPS = ['范围与土壤', '三地气候', '一年农事', '春旱与节水'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['northMap', '北方地区地形', '地形'],
  ['wheatField', '华北平原麦田', '麦田'],
];

interface NorthExtra {
  sceneMode: string;
  month: number;
  soilLayer: SoilKey;
  irrigationMode: string;
  cityCompare: string;
}

const INITIAL_EXTRA: NorthExtra = {
  sceneMode: 'northMap',
  month: 6,
  soilLayer: 'all',
  irrigationMode: 'none',
  cityCompare: '',
};

const STEP_DEFAULTS: Record<number, Partial<NorthExtra> & { view?: string }> = {
  0: { view: 'northMap', sceneMode: 'northMap', soilLayer: 'all' },
  1: { view: 'northMap', sceneMode: 'northMap', cityCompare: 'jinan' },
  2: { view: 'wheatField', sceneMode: 'wheatField', month: 6 },
  3: { view: 'wheatField', sceneMode: 'wheatField', month: 4, irrigationMode: 'none' },
};

const LEADS = [
  '北方地区在大兴安岭、青藏高原以东，内蒙古高原以南，秦岭—淮河以北，东临渤海和黄海。',
  '同在北方，齐齐哈尔、济南、延安三地气候差别明显：越往北越冷，降水都集中在夏季。',
  '华北平原多为冬小麦和夏玉米轮作，一年两熟或两年三熟；东北平原冬季漫长，一年一熟。',
  '华北春季气温回升快、蒸发强，雨季又没到，冬小麦返青需水量大——这就是春旱。',
];

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['黑土地', '#2a2218', 'fill'],
    ['黄土地', '#c4a060', 'fill'],
    ['秦岭—淮河', '#e07830', 'line'],
    ['400 毫米年等降水量线', '#2b67a3', 'dash'],
  ],
  1: [
    ['齐齐哈尔', '#2b67a3', 'dot'],
    ['济南', '#b23a38', 'dot'],
    ['延安', '#c9771a', 'dot'],
  ],
  2: [
    ['冬小麦', '#7faa55', 'fill'],
    ['夏玉米', '#b89838', 'fill'],
    ['休耕 / 越冬', '#8a9a72', 'fill'],
  ],
  3: [
    ['喷灌（指针式）', '#9aa8b8', 'line'],
    ['滴灌', '#4a88c8', 'line'],
    ['春旱龟裂', '#9a7a58', 'dot'],
  ],
};

const SOIL_ITEMS: readonly { key: SoilKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'black', label: '黑土地' },
  { key: 'yellow', label: '黄土地' },
  { key: 'loess', label: '黄土高原' },
];

const CITY_COLORS: Record<NorthCityKey, string> = { qiqihar: '#2b67a3', jinan: '#b23a38', yanan: '#c9771a' };

function readExtra(state: LabEngineState): NorthExtra {
  const soil = strOf(state, 'soilLayer', 'all');
  return {
    sceneMode: strOf(state, 'sceneMode', 'northMap') === 'wheatField' ? 'wheatField' : 'northMap',
    month: clamp(Math.round(numOf(state, 'month', 6)), 1, 12),
    soilLayer: soil === 'black' || soil === 'yellow' || soil === 'loess' ? soil : 'all',
    irrigationMode: strOf(state, 'irrigationMode', 'none'),
    cityCompare: strOf(state, 'cityCompare', ''),
  };
}

const HYPSO: readonly { max: number; color: readonly [number, number, number] }[] = [
  { max: 200, color: [159, 203, 138] },
  { max: 500, color: [207, 220, 149] },
  { max: 1000, color: [236, 211, 143] },
  { max: 2000, color: [217, 176, 106] },
  { max: Number.POSITIVE_INFINITY, color: [192, 138, 88] },
];

function hypsoRgb(h: number): readonly [number, number, number] {
  for (const band of HYPSO) if (h < band.max) return band.color;
  return HYPSO[HYPSO.length - 1].color;
}

function mix(a: readonly [number, number, number], b: readonly [number, number, number], t: number): RasterColor {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
    255,
  ];
}

const BLACK_RGB: readonly [number, number, number] = [58, 46, 34];
const YELLOW_RGB: readonly [number, number, number] = [206, 170, 104];
const SEA_RGB: readonly [number, number, number] = [180, 207, 218];

/**
 * 境外陆地底色：world-atlas land-110m 投影后按「中国以外」裁切（evenodd），
 * 避免境外陆地被栅格层涂成海色。只保留与图框经纬度范围相交的环。
 */
function ForeignLand({ proj, width, height }: { proj: StageProj; width: number; height: number }) {
  const clipId = `cn8b-foreign-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { land, outside } = useMemo(() => {
    const corners = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
      [width / 2, 0],
      [width / 2, height],
      [0, height / 2],
      [width, height / 2],
    ]
      .map(([x, y]) => proj.invert(x, y))
      .filter((at): at is [number, number] => at !== null);
    const topology = land110m as unknown as Topology;
    const rings: number[][][] = [];
    if (corners.length) {
      const box = {
        lon0: Math.min(...corners.map((c) => c[0])) - 3,
        lon1: Math.max(...corners.map((c) => c[0])) + 3,
        lat0: Math.min(...corners.map((c) => c[1])) - 3,
        lat1: Math.max(...corners.map((c) => c[1])) + 3,
      };
      const addRings = (poly: number[][][]) => {
        const ring = poly[0];
        if (!ring?.length) return;
        let lon0 = Infinity;
        let lon1 = -Infinity;
        let lat0 = Infinity;
        let lat1 = -Infinity;
        for (const [lon, lat] of ring) {
          lon0 = Math.min(lon0, lon);
          lon1 = Math.max(lon1, lon);
          lat0 = Math.min(lat0, lat);
          lat1 = Math.max(lat1, lat);
        }
        if (lon1 < box.lon0 || lon0 > box.lon1 || lat1 < box.lat0 || lat0 > box.lat1) return;
        rings.push(ring);
      };
      const visit = (geometry: unknown) => {
        const geo = geometry as { type?: string; coordinates?: unknown; features?: unknown[]; geometry?: unknown };
        if (!geo) return;
        if (geo.type === 'FeatureCollection') {
          (geo.features ?? []).forEach(visit);
        } else if (geo.type === 'Feature') {
          visit(geo.geometry);
        } else if (geo.type === 'Polygon') {
          addRings(geo.coordinates as number[][][]);
        } else if (geo.type === 'MultiPolygon') {
          (geo.coordinates as number[][][][]).forEach(addRings);
        }
      };
      visit(feature(topology, topology.objects.land as GeometryCollection));
    }
    const land =
      rings.length > 0
        ? (geoPath(proj.projection)({ type: 'MultiPolygon', coordinates: rings.map((ring) => [ring]) } as never) ?? '')
        : '';
    const china = [CHINA_MAIN, ...CHINA_ISLANDS]
      .map((ring) => pointsToPath(proj, ring, true))
      .filter(Boolean)
      .join(' ');
    return { land, outside: `M0,0 H${width} V${height} H0 Z ${china}` };
  }, [proj, width, height]);
  if (!land) return null;
  return (
    <g pointerEvents="none">
      <defs>
        <clipPath id={clipId}>
          <path d={outside} clipRule="evenodd" />
        </clipPath>
      </defs>
      <path d={land} clipPath={`url(#${clipId})`} fill="#d9d3c6" stroke="#8a7a68" strokeWidth="0.6" />
    </g>
  );
}

function soilAt(lon: number, lat: number): 'black' | 'yellow' | null {
  for (const zone of SOIL_ZONES) {
    if (pointInRing(lon, lat, zone.ring)) return zone.key;
  }
  return null;
}

/** 气温曲线 + 降水柱状图 */
function ClimateChart({ cityKey }: { cityKey: NorthCityKey }) {
  const W = 860;
  const H = 200;
  const left = 46;
  const right = W - 46;
  const top = 18;
  const bottom = H - 26;
  const tMin = -24;
  const tMax = 30;
  const rMax = 220;
  const x = (index: number) => left + ((index + 0.5) / 12) * (right - left);
  const yT = (t: number) => bottom - ((t - tMin) / (tMax - tMin)) * (bottom - top);
  const yR = (r: number) => bottom - (clamp(r, 0, rMax) / rMax) * (bottom - top);

  const active = NORTH_CITY_BY_KEY.get(cityKey) ?? NORTH_CITIES[1];

  return (
    <svg className="cn8b-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="气温曲线与降水柱状图">
      <rect x={0} y={0} width={W} height={H} fill="#fffdf6" opacity="0.6" rx="6" />
      {[-20, -10, 0, 10, 20, 30].map((t) => (
        <g key={t}>
          <line x1={left} x2={right} y1={yT(t)} y2={yT(t)} stroke={t === 0 ? '#b23a38' : INK} strokeOpacity={t === 0 ? 0.5 : 0.1} strokeWidth={t === 0 ? 1.2 : 0.6} />
          <text x={left - 6} y={yT(t) + 4} fontSize="9.5" fill={SOFT} textAnchor="end">
            {t}℃
          </text>
        </g>
      ))}
      {[0, 100, 200].map((r) => (
        <text key={r} x={right + 6} y={yR(r) + 4} fontSize="9.5" fill="#2b67a3">
          {r} mm
        </text>
      ))}
      {MONTH_NAMES.map((name, index) => (
        <text key={name} x={x(index)} y={H - 8} fontSize="9.5" fill={SOFT} textAnchor="middle">
          {name}
        </text>
      ))}
      {active.rain.map((r, index) => (
        <rect
          key={index}
          x={x(index) - 12}
          y={yR(r)}
          width={24}
          height={Math.max(1, bottom - yR(r))}
          fill="#7fb0d8"
          opacity={0.85}
        />
      ))}
      {NORTH_CITIES.filter((city) => city.key !== cityKey).map((city) => (
        <path
          key={city.key}
          d={city.temp.map((t, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${yT(t).toFixed(1)}`).join(' ')}
          fill="none"
          stroke={CITY_COLORS[city.key]}
          strokeWidth={1.2}
          strokeDasharray="4 3"
          opacity={0.55}
        />
      ))}
      <path
        d={active.temp.map((t, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${yT(t).toFixed(1)}`).join(' ')}
        fill="none"
        stroke={CITY_COLORS[cityKey]}
        strokeWidth={2.6}
      />
      {active.temp.map((t, i) => (
        <circle key={i} cx={x(i)} cy={yT(t)} r={2.6} fill={CITY_COLORS[cityKey]} />
      ))}
      <text x={left + 4} y={top + 4} fontSize="11" fill={CITY_COLORS[cityKey]}>
        {active.name} · 气温曲线（实线）与降水量（柱）
      </text>
    </svg>
  );
}

/** 华北平原麦田微缩沙盘（与 3D fieldRoot 对应） */
function WheatField({ month, irrigation }: { month: number; irrigation: string }) {
  const W = 860;
  const H = 230;
  const farm = NORTH_FARM_CALENDAR[month - 1] ?? NORTH_FARM_CALENDAR[5];
  const drought = month >= 3 && month <= 5 && irrigation === 'none';
  const showPivot = irrigation === 'pivot' || irrigation === 'all';
  const showDrip = irrigation === 'drip' || irrigation === 'all';
  const ground = drought ? '#c4a070' : '#c8b888';

  return (
    <svg className="cn8b-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="华北平原麦田沙盘">
      <rect x={0} y={0} width={W} height={H} fill="#fffdf6" opacity="0.6" rx="6" />
      <path d={`M40,${H - 40} L${W - 40},${H - 40} L${W - 90},60 L110,60 Z`} fill={ground} stroke="#6b5a44" strokeWidth="1" />
      {Array.from({ length: 9 }, (_, row) =>
        Array.from({ length: 18 }, (_, col) => {
          const cx = 130 + col * 34 + row * 3;
          const cy = 78 + row * 11;
          const h = 8 + ((row * 7 + col * 3) % 5) * 2;
          return (
            <rect
              key={`${row}-${col}`}
              x={cx}
              y={cy - h}
              width={22}
              height={h}
              rx={2}
              fill={farm.fieldColor}
              stroke="#4a4032"
              strokeWidth="0.4"
            />
          );
        }),
      )}
      {drought
        ? Array.from({ length: 8 }, (_, i) => (
            <path
              key={i}
              d={`M${180 + (i % 4) * 150},${120 + Math.floor(i / 4) * 44} l40,-6 l18,8`}
              fill="none"
              stroke="#9a7a58"
              strokeWidth="2"
            />
          ))
        : null}
      {/* 喷灌臂 / 塔架 / 水滴全部落在麦田面（梯形 40,190-820,190-770,60-110,60）以内 */}
      {showPivot ? (
        <g>
          <rect x={428} y={84} width={6} height={96} fill="#8a98a8" />
          <rect x={250} y={80} width={360} height={5} fill="#9aa8b8" />
          {Array.from({ length: 15 }, (_, i) => (
            <circle key={i} cx={262 + i * 24} cy={92 + (i % 3) * 8} r="2.4" fill="#a8d8ff" />
          ))}
          <text x={430} y={74} fontSize="10.5" fill="#2b67a3" textAnchor="middle" className="cn8-label">
            喷灌（指针式）
          </text>
        </g>
      ) : null}
      {/* 滴灌带贴在田面下沿（y≈170—174），不再掉到田外 */}
      {showDrip ? (
        <g>
          <rect x={200} y={170} width={440} height={4} fill="#4a88c8" />
          <text x={420} y={186} fontSize="10.5" fill="#2b67a3" textAnchor="middle" className="cn8-label">
            滴灌带
          </text>
        </g>
      ) : null}
      <text x={40} y={26} fontSize="12" fill={INK}>
        华北平原 · {month} 月 · {farm.north}
      </text>
      <text x={W - 40} y={26} fontSize="10.5" fill={drought ? RED : SOFT} textAnchor="end">
        {drought ? '春旱：土壤龟裂' : irrigation === 'none' ? '传统漫灌' : '节水灌溉'}
      </text>
    </svg>
  );
}

export default function NorthLab() {
  const engineRef = useRef<LabEngine3DBridge<LabEngineState> | null>(null);

  const rt = useChinaLesson({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: (step) => (STEP_DEFAULTS[step] ?? {}) as Record<string, unknown>,
    onPlay: () => {
      engineRef.current?.togglePlay?.();
    },
    bridge: (engine) => ({
      pickAt3d: (lon, lat) => {
        if (typeof lon !== 'number' || typeof lat !== 'number') return;
        let best: NorthCityKey = 'jinan';
        let bestDist = Number.POSITIVE_INFINITY;
        for (const city of NORTH_CITIES) {
          const d = Math.hypot(city.lon - lon, city.lat - lat);
          if (d < bestDist) {
            bestDist = d;
            best = city.key;
          }
        }
        engine.patchState?.({ cityCompare: best });
      },
    }),
  });
  const { state, patch } = rt;
  engineRef.current = rt.engine;
  const extra = useMemo(() => readExtra(state), [state]);
  const step = state.step;
  const proj = useMemo(() => createRegionProjection(NORTH_VIEW), []);
  const extraRef = useRef(extra);
  extraRef.current = extra;

  /** 播放：月份指针一年一年地走 */
  const monthAcc = useRef(0);
  usePlayDriver(state.play === true, (dt) => {
    monthAcc.current += dt * 1.4;
    if (monthAcc.current < 1) return;
    monthAcc.current = 0;
    patch({ month: (extraRef.current.month % 12) + 1 });
  });

  const colorAt = useCallback(
    (lon: number, lat: number): RasterColor | null => {
      if (!isInChina(lon, lat)) return [SEA_RGB[0], SEA_RGB[1], SEA_RGB[2], 255];
      const base = hypsoRgb(Math.max(0, chinaElevM(lon, lat)));
      const soil = soilAt(lon, lat);
      const inside = inNorth(lon, lat);
      let rgb: RasterColor = [base[0], base[1], base[2], 255];
      const wantBlack = extra.soilLayer === 'all' || extra.soilLayer === 'black';
      const wantYellow = extra.soilLayer === 'all' || extra.soilLayer === 'yellow' || extra.soilLayer === 'loess';
      if (soil === 'black' && wantBlack) rgb = mix(base, BLACK_RGB, 0.62);
      if (soil === 'yellow' && wantYellow) {
        const loessOnly = extra.soilLayer === 'loess' && lon > 112.5;
        if (!loessOnly) rgb = mix(base, YELLOW_RGB, 0.55);
      }
      if (!inside) rgb = [rgb[0], rgb[1], rgb[2], 120];
      return rgb;
    },
    [extra.soilLayer],
  );

  const farm = NORTH_FARM_CALENDAR[extra.month - 1] ?? NORTH_FARM_CALENDAR[5];
  const cityKey: NorthCityKey = (NORTH_CITY_BY_KEY.has(extra.cityCompare as NorthCityKey)
    ? extra.cityCompare
    : 'jinan') as NorthCityKey;
  const city = NORTH_CITY_BY_KEY.get(cityKey) ?? NORTH_CITIES[1];
  const irrigation = IRRIGATION_MODES.find((mode) => mode.key === extra.irrigationMode) ?? IRRIGATION_MODES[0];
  const springDrought = extra.month >= 3 && extra.month <= 5;

  const stage = (
    <ChinaStage
      paused={rt.paused2d}
      legend={LEGENDS[step] ?? LEGENDS[0]}
      hud={
        extra.sceneMode === 'wheatField'
          ? [
              ['月份', MONTH_NAMES[extra.month - 1]],
              ['华北', farm.north],
              ['东北', farm.northeast],
              ['灌溉', irrigation.name],
            ]
          : [
              ['土壤', SOIL_ITEMS.find((item) => item.key === extra.soilLayer)?.label ?? '全部'],
              ['对比城市', city.name],
              ['1 月气温', `${city.temp[0]}℃`],
              ['年降水', `${city.rain.reduce((a, b) => a + b, 0)} mm`],
            ]
      }
    >
      {extra.sceneMode === 'northMap' ? (
        <RegionMapFrame
          label="北方地区地形与土壤"
          raster={<ChinaRaster proj={proj} colorAt={colorAt} cell={3} />}
          svgProps={{ style: { cursor: 'pointer' } }}
        >
          <ForeignLand proj={proj} width={STAGE_W} height={STAGE_H} />
          <LandLayer proj={proj} fill="none" stroke="#5a4630" strokeWidth={1} />
          <PathLayer proj={proj} path={QINLING_HUAIHE} color="#e07830" width={2.4} />
          <PathLayer proj={proj} path={ISO_RAIN_400} color="#2b67a3" width={2} dash="7 5" />
          {SOIL_ZONES.map((zone) => {
            const show = extra.soilLayer === 'all' || extra.soilLayer === zone.key || (extra.soilLayer === 'loess' && zone.key === 'yellow');
            if (!show) return null;
            return (
              <g key={zone.key}>
                <path d={pointsToPath(proj, zone.ring, true)} fill="none" stroke={zone.color} strokeWidth={1.4} strokeDasharray="3 3" opacity={0.8} />
                {zone.marks.map((mark) => {
                  const at = proj.project(mark.lon, mark.lat);
                  return at ? (
                    <text key={mark.name} x={at[0]} y={at[1]} fontSize="11" textAnchor="middle" fill={INK} className="cn8-label">
                      {mark.name}
                    </text>
                  ) : null;
                })}
              </g>
            );
          })}
          <text x={proj.project(119.6, 38.7)?.[0] ?? 0} y={proj.project(119.6, 38.7)?.[1] ?? 0} fontSize="10.5" fill="#2b67a3" textAnchor="middle" className="cn8-label">
            渤海
          </text>
          <text x={proj.project(122.6, 35.6)?.[0] ?? 0} y={proj.project(122.6, 35.6)?.[1] ?? 0} fontSize="10.5" fill="#2b67a3" textAnchor="middle" className="cn8-label">
            黄海
          </text>
          {NORTH_CITIES.map((item) => (
            <DotLabel
              key={item.key}
              at={proj.project(item.lon, item.lat)}
              label={item.name}
              color={CITY_COLORS[item.key]}
              active={item.key === cityKey}
              onClick={() => patch({ cityCompare: item.key })}
            />
          ))}
        </RegionMapFrame>
      ) : (
        <WheatField month={extra.month} irrigation={extra.irrigationMode} />
      )}

      {step === 0 ? (
        <Panel title="黑土地与黄土地">
          <div className="cn8b-split">
            {SOIL_ZONES.map((zone) => (
              <div className="cn8-panel" key={zone.key}>
                <h5 style={{ color: zone.key === 'black' ? '#2a2218' : '#a07838' }}>{zone.name}</h5>
                <p className="cn8-note">
                  {zone.where}。{zone.key === 'black' ? '腐殖质多，肥力高，是我国重要的商品粮基地。' : '土质疏松、肥力较好，但春季易旱。'}
                </p>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}

      {step === 1 ? (
        <>
          <ClimateChart cityKey={cityKey} />
          <p className="cn8b-hint">{city.note}。</p>
        </>
      ) : null}

      {step === 2 ? (
        <Panel title={`${extra.month} 月农事`}>
          <MonthStrip value={extra.month} colors={NORTH_FARM_CALENDAR.map((row) => row.fieldColor)} onSelect={(month) => patch({ month })} />
          <div className="cn8b-split">
            <div className="cn8-panel">
              <h5>华北平原（冬小麦—夏玉米）</h5>
              <p className="cn8-note">{farm.north}</p>
            </div>
            <div className="cn8-panel">
              <h5>东北平原（玉米、大豆）</h5>
              <p className="cn8-note">{farm.northeast}</p>
            </div>
          </div>
          <p className="cn8b-hint">华北一年两熟或两年三熟；东北冬季漫长，一年一熟。</p>
        </Panel>
      ) : null}

      {step === 3 ? (
        <Panel title="华北春旱与节水农业">
          <div className="cn8b-split">
            {SPRING_DROUGHT_CAUSES.map((cause) => (
              <div className="cn8-panel" key={cause.title}>
                <h5>{cause.title}</h5>
                <p className="cn8-note">{cause.text}</p>
              </div>
            ))}
          </div>
          <p className="cn8b-hint">
            当前：{irrigation.name}（{irrigation.save}，成本{irrigation.cost}）——{irrigation.fit}。
          </p>
        </Panel>
      ) : null}
    </ChinaStage>
  );

  const notes = (
    <>
      <NotesHead steps={STEPS} step={step} lead={LEADS[step] ?? LEADS[0]} />
      <NotesBody
        page={page}
        steps={STEPS}
        step={step}
        onStep={rt.setStep}
        thinkOpen={rt.thinkOpen}
        onToggleThink={() => rt.setThinkOpen(!rt.thinkOpen)}
        thinkExtra="北方地区耕地以旱地为主，主要粮食作物是小麦和玉米；华北春旱要靠节水灌溉（喷灌、滴灌、地膜覆盖）来解决。"
      >
        <ControlSection title="视角" note="与 3D 剧场同步">
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={state.view}
            onSelect={(key) => {
              rt.setView(key);
              patch({ sceneMode: key === 'wheatField' ? 'wheatField' : 'northMap' });
            }}
          />
        </ControlSection>

        {step === 0 ? (
          <ControlSection title="土壤图层" note="黑土地 / 黄土地">
            <PresetPills
              items={SOIL_ITEMS.map((item) => ({ key: item.key, label: item.label }))}
              active={extra.soilLayer}
              onSelect={(key) => patch({ soilLayer: key })}
            />
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="对比城市" note="点地图上的城市也能选">
            <PresetPills
              items={NORTH_CITIES.map((item) => ({ key: item.key, label: item.name }))}
              active={cityKey}
              onSelect={(key) => patch({ cityCompare: key })}
            />
          </ControlSection>
        ) : null}

        {step >= 1 ? (
          <ControlSection title="月份" note="拖动年历指针">
            <MonthPills value={extra.month} onChange={(month) => patch({ month })} />
            <div className="cn8-tools">
              <button type="button" className="cn8-btn" onClick={() => rt.engine.togglePlay?.()}>
                {state.play ? '暂停' : '播放一年'}
              </button>
            </div>
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <ControlSection title="灌溉方式" note="春旱 3—5 月最明显">
            <PresetPills
              items={IRRIGATION_MODES.map((mode) => ({ key: mode.key, label: mode.name }))}
              active={extra.irrigationMode}
              onSelect={(key) => patch({ irrigationMode: key })}
            />
            <ToggleSwitch
              checked={extra.sceneMode === 'wheatField'}
              onChange={(checked) => {
                patch({ sceneMode: checked ? 'wheatField' : 'northMap' });
                rt.setView(checked ? 'wheatField' : 'northMap');
              }}
              label="切到麦田沙盘"
              hint="3D 剧场同步切换华北平原麦田"
            />
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="月份" value={extra.month} unit="月" tone="amber" />
          <Readout label="华北" value={farm.north} tone="green" />
          <Readout label="东北" value={farm.northeast} tone="blue" />
          <Readout label="春旱" value={springDrought ? '3—5 月' : '缓和'} tone="red" />
        </div>
      </NotesBody>
    </>
  );

  return <ChinaLabShell rt={rt} stage={stage} notes={notes} />;
}
