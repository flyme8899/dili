import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  geoContains,
  geoEquirectangular,
  geoPath,
  type GeoPermissibleObjects,
} from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { TheaterViewOption } from '@/contracts/scene3d';
import {
  ControlSection,
  PresetPills,
  Readout,
  TickSlider,
  ToggleSwitch,
} from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import {
  LessonBook,
  LessonNotesHead,
  LessonPager,
  LessonPoints,
  LessonQuiz,
  LessonThink,
  numOf,
  strOf,
  useLessonRuntime,
  type LessonRuntime,
} from './_lessonKit';
import './rain.css';

const page = pageBySlug.get('rain')!;

const STEPS = [
  '雨量器与六级降水',
  '五座城市的雨季',
  '迎风坡与雨影',
  '世界降水三律',
] as const;

const VIEWS: TheaterViewOption[] = [
  ['global', '看降水的日子', '地球'],
  ['orographic', '看山地地形雨', '地形雨'],
  ['tilt', '斜看降水地球', '斜看'],
  ['top', '从上方看', '俯看'],
];

const INK = '#2f261e';
const SOFT = '#6f6150';
const PAPER = '#fbf7ec';
const RED = '#b23a38';
const GOLD = '#c98a2e';
const BLUE = '#2b67a3';
const DEEP = '#1f5a9a';
const GREEN = '#3d7a4f';
const SAND = '#d6b77c';

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { viewMode: 'global', rainRate: 0.22, probeLon: 116.4, probeLat: 39.9 },
  1: { viewMode: 'global', probeLon: 113.3, probeLat: 23.1 },
  2: {
    viewMode: 'orographic',
    parcelX: 0.3,
    windMoisture: 0.75,
    mountainH: 0.6,
    rainRate: 0.6,
  },
  3: { viewMode: 'global', probeLon: 91.7, probeLat: 25.3 },
};

interface RainExtra {
  viewMode: string;
  parcelX: number;
  windMoisture: number;
  mountainH: number;
  rainRate: number;
  probeLon: number;
  probeLat: number;
}

const readExtra = (runtime: LessonRuntime): RainExtra => ({
  viewMode: strOf(runtime.state, 'viewMode', 'global'),
  parcelX: numOf(runtime.state, 'parcelX', 0.3),
  windMoisture: numOf(runtime.state, 'windMoisture', 0.75),
  mountainH: numOf(runtime.state, 'mountainH', 0.6),
  rainRate: numOf(runtime.state, 'rainRate', 0.6),
  probeLon: numOf(runtime.state, 'probeLon', 116.4),
  probeLat: numOf(runtime.state, 'probeLat', 39.9),
});

const LEGENDS: Record<number, readonly [string, string, 'line' | 'dot' | 'fill'][]> = {
  0: [
    ['24 小时雨量', '#2b67a3', 'fill'],
    ['降水等级', '#b23a38', 'line'],
    ['雨量器', '#6f6150', 'line'],
  ],
  1: [
    ['月降水量', '#2b67a3', 'fill'],
    ['最多雨月', '#b23a38', 'dot'],
    ['雨季', '#c98a2e', 'line'],
  ],
  2: [
    ['海洋水汽', '#2f7fb5', 'line'],
    ['迎风坡多雨', '#3d7a4f', 'fill'],
    ['背风坡干燥', '#d6b77c', 'fill'],
  ],
  3: [
    ['多雨带', '#2b67a3', 'fill'],
    ['少雨带', '#d6b77c', 'fill'],
    ['探针', '#b23a38', 'dot'],
  ],
};

const RAIN_LEVELS = [
  { key: 'light', name: '小雨', min: 0.1, max: 9.9, rain: 5, color: '#8fc3d8' },
  { key: 'moderate', name: '中雨', min: 10, max: 24.9, rain: 16, color: '#5fa8c8' },
  { key: 'heavy', name: '大雨', min: 25, max: 49.9, rain: 36, color: '#2b67a3' },
  { key: 'storm', name: '暴雨', min: 50, max: 99.9, rain: 72, color: '#1f5a9a' },
  { key: 'downpour', name: '大暴雨', min: 100, max: 249.9, rain: 160, color: '#123a78' },
  { key: 'extreme', name: '特大暴雨', min: 250, max: 400, rain: 300, color: '#0b2450' },
] as const;

interface RainCity {
  name: string;
  lon: number;
  lat: number;
  rain: readonly number[];
  note: string;
}

const RAIN_CITIES: readonly RainCity[] = [
  {
    name: '广州',
    lon: 113.3,
    lat: 23.1,
    rain: [45, 65, 95, 180, 280, 300, 230, 250, 190, 80, 45, 30],
    note: '夏季风带来大量水汽，5–9 月为雨季，夏秋还常受台风影响。',
  },
  {
    name: '北京',
    lon: 116.4,
    lat: 39.9,
    rain: [3, 6, 10, 22, 36, 74, 192, 146, 48, 22, 10, 3],
    note: '降水高度集中在 7–8 月，冬季干燥，是典型的温带季风气候。',
  },
  {
    name: '上海',
    lon: 121.5,
    lat: 31.2,
    rain: [62, 70, 95, 105, 120, 180, 145, 130, 140, 65, 55, 45],
    note: '6 月梅雨、7–8 月台风雨，全年降水较均匀但暖季更集中。',
  },
  {
    name: '乌鲁木齐',
    lon: 87.6,
    lat: 43.8,
    rain: [10, 12, 20, 32, 40, 45, 60, 45, 25, 20, 15, 12],
    note: '深居内陆，距海遥远，全年降水少，属于干旱、半干旱地区。',
  },
  {
    name: '哈尔滨',
    lon: 126.6,
    lat: 45.8,
    rain: [4, 5, 10, 22, 40, 70, 140, 110, 45, 20, 8, 5],
    note: '冬季寒冷干燥，夏季短暂多雨，雨季比北京更短、更集中。',
  },
];

const cityRainTotal = (city: RainCity): number => city.rain.reduce((sum, value) => sum + value, 0);
const cityWettest = (city: RainCity): number =>
  city.rain.indexOf(Math.max(...city.rain));
const cityRainSeason = (city: RainCity): number[] =>
  city.rain.map((value, index) => (value >= 50 ? index : -1)).filter((index) => index >= 0);
const summerShare = (city: RainCity): number => {
  const total = cityRainTotal(city);
  return total ? (city.rain[5] + city.rain[6] + city.rain[7]) / total : 0;
};

const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
const landFeature = feature(topology, topology.objects.land) as unknown as GeoPermissibleObjects;
const worldProjection = geoEquirectangular()
  .rotate([-180, 0])
  .fitExtent(
    [
      [28, 26],
      [652, 348],
    ],
    { type: 'Sphere' },
  );
const worldPath = geoPath(worldProjection);
const project = (lon: number, lat: number): readonly [number, number] => {
  const point = worldProjection([lon, lat]);
  return point ? [point[0], point[1]] : [0, 0];
};

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
const clamp = (value: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, value));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const isLand = (lon: number, lat: number): boolean => {
  try {
    return geoContains(landFeature, [lon, lat]);
  } catch {
    return true;
  }
};

interface RainSpot {
  key: string;
  name: string;
  lon: number;
  lat: number;
  value: number;
  note: string;
}

const RAIN_SPOTS: readonly RainSpot[] = [
  { key: 'cherrap', name: '乞拉朋齐', lon: 91.7, lat: 25.3, value: 11430, note: '喜马拉雅山南麓迎风坡，世界雨极。' },
  { key: 'sahara', name: '撒哈拉', lon: 10, lat: 23, value: 40, note: '回归线附近的大陆内部，终年受下沉气流控制。' },
  { key: 'atacama', name: '阿塔卡马', lon: -70, lat: -23, value: 1, note: '大陆西岸、副热带高压与寒流共同作用的干极。' },
  { key: 'turpan', name: '吐鲁番', lon: 89.2, lat: 42.9, value: 16, note: '深居内陆，周围高山阻挡水汽，极端干旱。' },
  { key: 'singapore', name: '新加坡', lon: 103.8, lat: 1.3, value: 2340, note: '赤道附近，全年受赤道低气压带控制，多对流雨。' },
  { key: 'london', name: '伦敦', lon: -0.1, lat: 51.5, value: 600, note: '中纬度西岸，受西风和暖流影响，全年温和湿润。' },
  { key: 'beijing', name: '北京', lon: 116.4, lat: 39.9, value: 572, note: '温带季风气候，降水集中在夏季，雨热同期。' },
];

const spotGaussian = (lon: number, lat: number, spotLon: number, spotLat: number, radius: number): number => {
  const dLonRaw = Math.abs(lon - spotLon);
  const dLon = Math.min(dLonRaw, 360 - dLonRaw);
  const distance = Math.hypot(dLon, lat - spotLat);
  return Math.exp(-((distance / radius) ** 2));
};

const estimateRainMm = (lon: number, lat: number): number => {
  const absLat = Math.abs(lat);
  const itcz = Math.exp(-((lat / 11) ** 2));
  const mid = Math.exp(-(((absLat - 52) / 15) ** 2));
  const dry = Math.exp(-(((absLat - 25) / 8) ** 2));
  const polar = smoothstep(62, 84, absLat);
  let value = 0.2 + 0.9 * itcz + 0.5 * mid - 0.32 * dry - 0.28 * polar;
  const land = isLand(lon, lat);
  if (land) {
    value *= 0.72;
    if (
      (lon > 100 && lon < 145 && lat > 20 && lat < 45) ||
      (lon > -95 && lon < -60 && lat > 22 && lat < 45) ||
      (lon > 110 && lon < 155 && lat < -15 && lat > -38)
    ) {
      value += dry * 0.42;
    }
    if (
      (lon > -10 && lon < 40 && lat > 30 && lat < 45) ||
      (lon > -125 && lon < -105 && lat > 28 && lat < 45) ||
      (lon > -75 && lon < -65 && lat > -35 && lat < -18)
    ) {
      value -= dry * 0.24;
    }
  } else {
    value *= 1.05;
  }
  for (const spot of RAIN_SPOTS) {
    const weight = spotGaussian(lon, lat, spot.lon, spot.lat, 4.2);
    if (weight > 0.01) {
      value = lerp(value, spot.value / 2000, weight * 0.92);
    }
  }
  return Math.round(clamp(value, 0, 6.2) * 2000);
};

const rainClass = (mm: number): string => {
  if (mm < 1) return '无雨';
  if (mm >= 1600) return '全年多雨';
  if (mm >= 800) return '湿润';
  if (mm >= 400) return '半湿润';
  if (mm >= 200) return '半干旱';
  return '干旱';
};

function GaugeStage({
  extra,
  patch,
}: {
  extra: RainExtra;
  patch: (partial: Record<string, unknown>) => void;
}) {
  const rain24 = clamp(extra.rainRate, 0, 1) * 400;
  const noRain = rain24 < 0.1;
  const level =
    RAIN_LEVELS.find((item) => rain24 >= item.min && rain24 <= item.max) ?? RAIN_LEVELS[0];
  const fillHeight = clamp(rain24 / 400, 0, 1) * 226;
  const waterY = 330 - fillHeight;
  const dropCount = noRain ? 0 : Math.max(1, Math.round(extra.rainRate * 20));
  return (
    <div className="lv-stage rn-stage rn-gauge-stage">
      <svg viewBox="0 0 700 420" className="lv-svg" role="img" aria-label="雨量器与二十四小时降水等级">
        <defs>
          <linearGradient id="rn-gauge-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6ab0d2" />
            <stop offset="1" stopColor="#1f5a9a" />
          </linearGradient>
          <linearGradient id="rn-gauge-glass" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="0.5" stopColor="#eef7fb" stopOpacity="0.24" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.7" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="700" height="420" rx="16" fill={PAPER} />
        <text x="30" y="34" fontSize="16" fill={INK}>
          雨量器 · 24 小时降水等级
        </text>
        <text x="30" y="52" fontSize="9" fill={SOFT}>
          把一天内收集到的雨水倒进量杯，读出毫米数，就能判断降水强弱。
        </text>

        <g transform="translate(94, 58)">
          <path d="M8 16 L116 16 L104 44 L20 44 Z" fill="#dcebf1" stroke={INK} strokeWidth="1.2" />
          <path d="M34 16 L46 4 L78 4 L90 16" fill="#eef7fb" stroke={INK} strokeWidth="1.2" />
          <ellipse cx="62" cy="16" rx="52" ry="6" fill="#f7fbfd" stroke={INK} strokeWidth="0.8" />
          <rect x="14" y="44" width="96" height="238" rx="12" fill="url(#rn-gauge-glass)" stroke={INK} strokeWidth="1.4" />
          <rect x="18" y={288 - fillHeight} width="88" height={fillHeight} rx="9" fill="url(#rn-gauge-water)" opacity="0.9" />
          <path
            d={`M18 ${waterY + 2} Q40 ${waterY - 2} 62 ${waterY + 2} T106 ${waterY + 2}`}
            fill="none"
            stroke="#a9d9eb"
            strokeWidth="1.2"
            opacity="0.8"
          />
          {Array.from({ length: 9 }, (_, index) => {
            const mm = index * 50;
            const y = 288 - (mm / 400) * 226;
            return (
              <g key={mm}>
                <line x1="96" y1={y} x2={index % 2 === 0 ? 112 : 106} y2={y} stroke={INK} strokeWidth="0.8" />
                <text x="120" y={y + 3} fontSize="7.5" fill={SOFT}>
                  {mm}
                </text>
              </g>
            );
          })}
          <line x1="14" y1="282" x2="110" y2="282" stroke={SOFT} strokeWidth="0.6" strokeDasharray="3 3" />
          <text x="24" y="272" fontSize="8" fill={DEEP}>
            {Math.round(rain24)} mm
          </text>
          <text x="24" y="302" fontSize="8" fill={SOFT}>
            量杯刻度（毫米）
          </text>
        </g>

        <g transform="translate(250, 58)">
          <ellipse cx="62" cy="30" rx="46" ry="20" fill="#f3f6f7" stroke="#cdbfa8" />
          <ellipse cx="38" cy="26" rx="26" ry="16" fill="#ffffff" stroke="#d8cfc0" />
          <ellipse cx="80" cy="22" rx="30" ry="18" fill="#ffffff" stroke="#d8cfc0" />
          <ellipse cx="62" cy="14" rx="30" ry="16" fill="#ffffff" stroke="#d8cfc0" />
          {Array.from({ length: dropCount }, (_, index) => {
            const x = 26 + ((index * 37) % 76);
            const y = 48 + ((index * 23) % 30);
            return (
              <line
                key={index}
                className="rn-drop"
                x1={x}
                y1={y}
                x2={x + 2}
                y2={y + 12}
                stroke={DEEP}
                strokeWidth="1.4"
                strokeLinecap="round"
                style={{ animationDelay: `${(index % 7) * 0.12}s` }}
              />
            );
          })}
          <text x="62" y="92" fontSize="9" textAnchor="middle" fill={SOFT}>
            云层中的小水滴碰并增大
          </text>
          <path d="M62 100 L62 120" stroke={SOFT} strokeWidth="1" strokeDasharray="3 3" />
          <path d="M56 116 L62 124 L68 116" fill="none" stroke={SOFT} strokeWidth="1" />
        </g>

        <g transform="translate(388, 24)">
          <rect x="0" y="0" width="282" height="344" rx="12" fill="#fffdf6" stroke="#d8cbb5" />
          <text x="16" y="24" fontSize="12" fill={INK}>
            六级降水标准（24 小时）
          </text>
          {RAIN_LEVELS.map((item, index) => {
            const active = item.key === level.key;
            return (
              <g
                key={item.key}
                style={{ cursor: 'pointer' }}
                onClick={() => patch({ rainRate: item.rain / 400 })}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') patch({ rainRate: item.rain / 400 });
                }}
              >
                <rect
                  x="16"
                  y={38 + index * 48}
                  width="250"
                  height="40"
                  rx="8"
                  fill={active ? '#eaf3f8' : '#fbf7ec'}
                  stroke={active ? DEEP : '#ded2c0'}
                  strokeWidth={active ? 1.8 : 0.8}
                />
                <circle cx="34" cy={58 + index * 48} r="7" fill={item.color} />
                <text x="48" y={55 + index * 48} fontSize="10" fill={active ? DEEP : INK}>
                  {item.name}
                </text>
                <text x="48" y={68 + index * 48} fontSize="7.5" fill={SOFT}>
                  {item.min}–{item.max === 400 ? '250 以上' : item.max} 毫米
                </text>
                <text x="194" y={63 + index * 48} fontSize="14" fill={active ? RED : SOFT} textAnchor="end">
                  {item.rain}
                  <tspan fontSize="7"> mm</tspan>
                </text>
              </g>
            );
          })}
          <text x="16" y="330" fontSize="7.5" fill={SOFT}>
            注：24 小时雨量 ≥ 250 毫米为特大暴雨。
          </text>
        </g>

        <g transform="translate(30, 364)">
          <rect x="0" y="0" width="640" height="36" rx="8" fill="#fffdf6" stroke="#d8cbb5" />
          <text x="12" y="15" fontSize="9" fill={DEEP}>
            现在：{noRain ? '无雨' : level.name} · {Math.round(rain24)} 毫米 / 24 小时
          </text>
          <text x="12" y="28" fontSize="7.5" fill={SOFT}>
            小雨润物，暴雨成灾。降水等级越高，短时间内的洪涝、滑坡风险越大。
          </text>
          <text x="500" y="15" fontSize="8" fill={SOFT}>
            探针：{extra.probeLat.toFixed(1)}°N · {extra.probeLon.toFixed(1)}°E
          </text>
          <text x="500" y="28" fontSize="8" fill={SOFT}>
            年降水 ≈ {estimateRainMm(extra.probeLon, extra.probeLat)} mm
          </text>
        </g>
      </svg>
      <div className="lv-toolbar">
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={extra.rainRate}
          onChange={(event) => patch({ rainRate: Number(event.target.value) })}
          aria-label="24 小时降水量"
        />
        <span className="lv-chip">拖动改变 24 小时雨量</span>
      </div>
    </div>
  );
}

function CityRainStage({
  extra,
  patch,
  cityIndex,
  setCityIndex,
  month,
  setMonth,
}: {
  extra: RainExtra;
  patch: (partial: Record<string, unknown>) => void;
  cityIndex: number;
  setCityIndex: (index: number) => void;
  month: number;
  setMonth: (month: number) => void;
}) {
  const city = RAIN_CITIES[cityIndex] ?? RAIN_CITIES[0];
  const total = cityRainTotal(city);
  const wettest = cityWettest(city);
  const season = cityRainSeason(city);
  const share = summerShare(city);
  const maxRain = 320;
  const baseY = 320;
  const chartX = 54;
  const chartW = 596;
  const step = chartW / 12;
  const barW = step * 0.58;
  const barH = (value: number): number => (value / maxRain) * 232;
  const activeMonth = month - 1;
  return (
    <div className="lv-stage rn-stage">
      <svg viewBox="0 0 700 420" className="lv-svg" role="img" aria-label="五座城市月降水量柱状图">
        <rect x="0" y="0" width="700" height="420" rx="16" fill={PAPER} />
        <text x="28" y="32" fontSize="16" fill={INK}>
          {city.name} · 一年的雨
        </text>
        <text x="28" y="50" fontSize="9" fill={SOFT}>
          年降水量 {total} 毫米 · 最多雨月 {wettest + 1} 月 · 夏季占全年 {Math.round(share * 100)}%
        </text>
        <g>
          {[0, 50, 100, 150, 200, 250, 300].map((value) => {
            const y = baseY - (value / maxRain) * 232;
            return (
              <g key={value}>
                <line x1={chartX} y1={y} x2={chartX + chartW} y2={y} stroke="#e5dbca" strokeWidth="0.6" />
                <text x={chartX - 8} y={y + 3} fontSize="7.5" textAnchor="end" fill={SOFT}>
                  {value}
                </text>
              </g>
            );
          })}
          <line x1={chartX} y1={baseY} x2={chartX + chartW} y2={baseY} stroke={INK} strokeWidth="1.2" />
          <line x1={chartX} y1={baseY - 232} x2={chartX} y2={baseY} stroke={INK} strokeWidth="1" />
          <text x={chartX - 42} y={baseY - 244} fontSize="8" fill={SOFT}>
            毫米
          </text>
          {season.length ? (
            <rect
              x={chartX + (season[0] + 0.08) * step}
              y={baseY - 248}
              width={(season[season.length - 1] - season[0] + 0.84) * step}
              height={236}
              fill="#f2d9a0"
              opacity="0.18"
            />
          ) : null}
          {season.length ? (
            <text
              x={chartX + ((season[0] + season[season.length - 1] + 1) / 2) * step}
              y={baseY - 254}
              fontSize="7.5"
              textAnchor="middle"
              fill={GOLD}
            >
              雨季（月降水 ≥ 50 毫米）
            </text>
          ) : null}
          {city.rain.map((value, index) => {
            const x = chartX + index * step + (step - barW) / 2;
            const height = barH(value);
            const active = index === activeMonth;
            return (
              <g key={index} style={{ cursor: 'pointer' }} onClick={() => setMonth(index + 1)}>
                <rect
                  x={chartX + index * step}
                  y={baseY - 248}
                  width={step}
                  height={252}
                  fill={active ? '#2b67a3' : 'transparent'}
                  opacity={active ? 0.07 : 0}
                />
                <rect
                  x={x}
                  y={baseY - height}
                  width={barW}
                  height={height}
                  rx="3"
                  fill={index === wettest ? RED : BLUE}
                  opacity={active ? 0.98 : 0.8}
                />
                <text x={x + barW / 2} y={baseY + 13} fontSize="7.5" textAnchor="middle" fill={SOFT}>
                  {index + 1}
                </text>
                {index === wettest || active ? (
                  <text x={x + barW / 2} y={baseY - height - 5} fontSize="7.5" textAnchor="middle" fill={index === wettest ? RED : DEEP}>
                    {value}
                  </text>
                ) : null}
              </g>
            );
          })}
          <text x={chartX + chartW / 2} y={baseY + 30} fontSize="8" textAnchor="middle" fill={SOFT}>
            月份
          </text>
        </g>
        <g transform="translate(28, 352)">
          <rect x="0" y="0" width="352" height="48" rx="8" fill="#fffdf6" stroke="#d8cbb5" />
          <text x="12" y="17" fontSize="9" fill={INK}>
            {month} 月：{city.rain[activeMonth]} 毫米
          </text>
          <text x="12" y="31" fontSize="7.5" fill={SOFT}>
            {month >= 5 && month <= 9 ? '暖季降水集中，雨热同期' : '冷季降水较少，注意干燥'}
          </text>
          <text x="12" y="43" fontSize="7.5" fill={SOFT}>
            点击柱子切换月份，右侧同步更新读图读数。
          </text>
        </g>
        <g transform="translate(396, 352)">
          <rect x="0" y="0" width="276" height="48" rx="8" fill="#fffdf6" stroke="#d8cbb5" />
          <text x="10" y="16" fontSize="8.5" fill={RED}>
            读图提示
          </text>
          <text x="10" y="29" fontSize="7.4" fill={SOFT}>
            {city.note}
          </text>
          <text x="10" y="41" fontSize="7.4" fill={SOFT}>
            五城对比：广州最多，乌鲁木齐最少。
          </text>
        </g>
      </svg>
      <div className="rn-city-strip">
        {RAIN_CITIES.map((item, index) => (
          <button
            key={item.name}
            type="button"
            className={`lv-btn${index === cityIndex ? ' on' : ''}`}
            onClick={() => {
              setCityIndex(index);
              patch({ probeLon: item.lon, probeLat: item.lat });
            }}
          >
            {item.name} · {cityRainTotal(item)} mm
          </button>
        ))}
      </div>
    </div>
  );
}

const hillShape = (t: number): number => {
  if (t < 0.24) return 0;
  if (t <= 0.56) return smoothstep(0.24, 0.56, t);
  if (t <= 0.82) return 1 - smoothstep(0.56, 0.82, t);
  return 0;
};

const terrainProfile = (t: number, mountainH: number): number =>
  hillShape(t) * (0.34 + mountainH * 0.66);

const parcelTemperature = (parcelT: number, mountainH: number): number => {
  const peakMeters = 600 + 2600 * mountainH;
  const meters = hillShape(parcelT) * peakMeters;
  if (parcelT <= 0.56) return 26 - (0.6 * meters) / 100;
  return 26 - (0.6 * peakMeters) / 100 + (1.0 * (peakMeters - meters)) / 100;
};

function OrographicStage({
  extra,
  patch,
}: {
  extra: RainExtra;
  patch: (partial: Record<string, unknown>) => void;
}) {
  const baseY = 330;
  const left = 24;
  const width = 648;
  const sample = 72;
  const points = Array.from({ length: sample + 1 }, (_, index) => {
    const t = index / sample;
    return {
      t,
      x: left + t * width,
      y: baseY - terrainProfile(t, extra.mountainH) * 178,
    };
  });
  const landPath = `M${left} ${baseY} ${points.map((point) => `L${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ')} L${left + width} ${baseY} Z`;
  const parcelT = clamp(extra.parcelX, 0, 1);
  const parcelX = left + parcelT * width;
  const parcelElev = terrainProfile(parcelT, extra.mountainH);
  const parcelY = baseY - parcelElev * 178 - 18;
  const peakT = 0.56;
  const peakX = left + peakT * width;
  const peakY = baseY - terrainProfile(peakT, extra.mountainH) * 178;
  const peakMeters = 600 + 2600 * extra.mountainH;
  const parcelMeters = hillShape(parcelT) * peakMeters;
  const mountainMeters = peakMeters;
  const ascending = parcelT <= peakT;
  const temperature = parcelTemperature(parcelT, extra.mountainH);
  const wet = ascending
    ? extra.windMoisture
    : extra.windMoisture * (1 - smoothstep(0.56, 0.82, parcelT));
  const cloudX = lerp(left + 0.42 * width, peakX, 0.55);
  const cloudY = Math.max(peakY - 50, 110);
  const rainRate = clamp(extra.rainRate, 0, 1);
  const rainCount = Math.max(8, Math.round(rainRate * 34));
  const pickAt = (event: ReactPointerEvent<SVGSVGElement>): void => {
    const svg = event.currentTarget;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const viewX = ((event.clientX - rect.left) / rect.width) * 700;
    patch({ parcelX: clamp((viewX - left) / width, 0, 1) });
  };
  return (
    <div className="lv-stage rn-stage">
      <svg
        viewBox="0 0 700 420"
        className="lv-svg"
        role="img"
        aria-label="迎风坡地形雨和背风坡雨影"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          pickAt(event);
        }}
        onPointerMove={(event) => {
          if (event.buttons === 1) pickAt(event);
        }}
      >
        <defs>
          <linearGradient id="rn-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#dcebf2" />
            <stop offset="1" stopColor="#f7f2e7" />
          </linearGradient>
          <linearGradient id="rn-mountain" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#5d9448" />
            <stop offset="0.55" stopColor="#4f7f43" />
            <stop offset="1" stopColor="#d6b77c" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="700" height="420" rx="16" fill="url(#rn-sky)" />
        <text x="28" y="32" fontSize="16" fill={INK}>
          湿润气团越过山地
        </text>
        <text x="28" y="50" fontSize="9" fill={SOFT}>
          迎风坡抬升 → 降温凝结 → 降雨；背风坡下沉 → 升温 → 雨影
        </text>
        <rect x="0" y={baseY - 10} width={left + 0.24 * width} height={110} fill="#8bc1d8" opacity="0.75" />
        <rect x="0" y={baseY + 1} width={left + 0.24 * width} height={52} fill="#2f7fb5" opacity="0.55" />
        <path d={landPath} fill="url(#rn-mountain)" stroke="#5e4b36" strokeWidth="1.1" />
        <path
          d={`M${left} ${baseY} ${points.map((point) => `L${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ')}`}
          fill="none"
          stroke="#3f6e3c"
          strokeWidth="2"
        />
        <path
          d={`M${peakX} ${peakY + 2} L${peakX + 20} ${peakY + 20} L${peakX + 45} ${peakY + 30} L${left + width - 6} ${baseY}`}
          fill="none"
          stroke="#c9a35a"
          strokeWidth="1.2"
          strokeDasharray="5 4"
        />
        {Array.from({ length: 16 }, (_, index) => {
          const t = 0.3 + (index * 0.016) % 0.24;
          const x = left + t * width;
          const y = baseY - terrainProfile(t, extra.mountainH) * 178;
          return (
            <g key={`tree-${index}`}>
              <line x1={x} y1={y - 2} x2={x} y2={y - 8} stroke="#5e4b36" strokeWidth="1" />
              <path d={`M${x - 4} ${y - 7} L${x} ${y - 15} L${x + 4} ${y - 7} Z`} fill="#2f6b3a" />
            </g>
          );
        })}
        <g transform={`translate(${cloudX - 46}, ${cloudY})`}>
          <ellipse cx="46" cy="22" rx="44" ry="17" fill="#ffffff" stroke="#cfdde4" />
          <ellipse cx="26" cy="18" rx="24" ry="14" fill="#ffffff" stroke="#d8e2e7" />
          <ellipse cx="63" cy="14" rx="28" ry="16" fill="#ffffff" stroke="#d8e2e7" />
          <ellipse cx="46" cy="9" rx="25" ry="13" fill="#fbfdff" stroke="#d8e2e7" />
          <text x="46" y="50" fontSize="8" textAnchor="middle" fill={DEEP}>
            水汽凝结成云
          </text>
        </g>
        {Array.from({ length: rainCount }, (_, index) => {
          const t = 0.34 + ((index * 0.037) % 0.18);
          const x = left + t * width;
          const y = baseY - terrainProfile(t, extra.mountainH) * 178;
          return (
            <line
              key={`rain-${index}`}
              className="rn-drop"
              x1={x}
              y1={cloudY + 26 + ((index * 13) % 54)}
              x2={x - 2}
              y2={Math.min(y - 4, cloudY + 38 + ((index * 13) % 54))}
              stroke={DEEP}
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity={0.7}
              style={{ animationDelay: `${(index % 8) * 0.1}s` }}
            />
          );
        })}
        {Array.from({ length: 4 }, (_, index) => (
          <g key={`wind-${index}`} transform={`translate(${44 + index * 38}, ${150 + index * 34})`}>
            <path d="M0 0 L54 0" stroke={BLUE} strokeWidth="2" strokeLinecap="round" />
            <path d="M46 -5 L54 0 L46 5" fill="none" stroke={BLUE} strokeWidth="2" strokeLinecap="round" />
          </g>
        ))}
        <g transform={`translate(${parcelX - 30}, ${parcelY})`} pointerEvents="none">
          <ellipse cx="30" cy="18" rx="30" ry="18" fill="#ffffff" opacity="0.92" stroke={RED} strokeWidth="1.5" />
          <circle cx="30" cy="18" r="4" fill={RED} />
          <text x="30" y="8" fontSize="7.5" textAnchor="middle" fill={RED}>
            气团
          </text>
          <text x="30" y="43" fontSize="7.5" textAnchor="middle" fill={INK}>
            {temperature.toFixed(1)}°C · 水汽 {Math.round(wet * 100)}%
          </text>
        </g>
        <g transform={`translate(${left + 0.3 * width}, ${baseY + 30})`}>
          <rect x="-38" y="-16" width="160" height="22" rx="6" fill="#eef5eb" stroke="#a9c1a2" />
          <text x="-28" y="-1" fontSize="8" fill={GREEN}>
            迎风坡：抬升凝结、降水多
          </text>
        </g>
        <g transform={`translate(${left + 0.68 * width}, ${baseY + 30})`}>
          <rect x="-38" y="-16" width="170" height="22" rx="6" fill="#f7eed8" stroke="#d6bf8d" />
          <text x="-28" y="-1" fontSize="8" fill="#8a6a2f">
            背风坡：下沉增温、雨影
          </text>
        </g>
        <g transform="translate(30, 384)" pointerEvents="none">
          <rect x="0" y="0" width="640" height="26" rx="6" fill="#fffdf6" stroke="#d8cbb5" />
          <text x="10" y="10" fontSize="8" fill={SOFT}>
            山高 {Math.round(mountainMeters)} 米 · 气团海拔 {Math.round(parcelMeters)} 米 · 迎风坡雨强 {Math.round(rainRate * 100)}%
          </text>
          <text x="10" y="21" fontSize="7.5" fill={SOFT}>
            点击或拖动山体，把气团放到不同位置观察气温与含水量的变化。
          </text>
        </g>
        <g transform="translate(462, 18)" pointerEvents="none">
          <rect x="0" y="0" width="208" height="46" rx="8" fill="#fffdf6" stroke="#d8cbb5" />
          <text x="10" y="16" fontSize="8.5" fill={RED}>
            雨影效应
          </text>
          <text x="10" y="29" fontSize="7.4" fill={SOFT}>
            迎风坡年降水约 {Math.round(700 + rainRate * 2200)} 毫米；
          </text>
          <text x="10" y="40" fontSize="7.4" fill={SOFT}>
            背风坡只有约 {Math.round(60 + (1 - rainRate) * 260)} 毫米。
          </text>
        </g>
      </svg>
    </div>
  );
}

function WorldRainStage({
  extra,
  patch,
  selectedSpot,
  setSelectedSpot,
}: {
  extra: RainExtra;
  patch: (partial: Record<string, unknown>) => void;
  selectedSpot: string;
  setSelectedSpot: (key: string) => void;
}) {
  const probeMm = estimateRainMm(extra.probeLon, extra.probeLat);
  const pickMap = (event: ReactMouseEvent<SVGSVGElement>): void => {
    const svg = event.currentTarget;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const local = point.matrixTransform(ctm.inverse());
    const lonLat = worldProjection.invert?.([local.x, local.y]);
    if (!lonLat || !Number.isFinite(lonLat[0]) || !Number.isFinite(lonLat[1])) return;
    patch({
      probeLon: Math.round(lonLat[0] * 10) / 10,
      probeLat: Math.round(clamp(lonLat[1], -85, 85) * 10) / 10,
    });
    setSelectedSpot('');
  };
  const bands = [
    { lat0: -10, lat1: 10, color: '#69b0c9', label: '赤道多雨带' },
    { lat0: 15, lat1: 30, color: '#d6b77c', label: '副热带少雨带' },
    { lat0: -30, lat1: -15, color: '#d6b77c', label: '副热带少雨带' },
    { lat0: 40, lat1: 60, color: '#9cc7a5', label: '中纬多雨带' },
    { lat0: -60, lat1: -40, color: '#9cc7a5', label: '中纬多雨带' },
    { lat0: 66, lat1: 90, color: '#c9d3d9', label: '两极少雨' },
    { lat0: -90, lat1: -66, color: '#c9d3d9', label: '两极少雨' },
  ];
  const bandY = (lat: number): number => project(0, lat)[1];
  return (
    <div className="lv-stage rn-stage">
      <svg
        viewBox="0 0 700 420"
        className="lv-svg"
        role="img"
        aria-label="世界年降水量分布与三条规律"
        onClick={pickMap}
      >
        <defs>
          <linearGradient id="rn-sea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#dcebef" />
            <stop offset="1" stopColor="#b9d2dc" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="700" height="420" rx="16" fill={PAPER} />
        <text x="28" y="30" fontSize="16" fill={INK}>
          世界年降水量 · 三条分布规律
        </text>
        <text x="28" y="47" fontSize="9" fill={SOFT}>
          点击海洋或陆地放探针，3D 地球会同步读出年降水量。
        </text>
        <g>
          <path d={worldPath({ type: 'Sphere' }) ?? ''} fill="url(#rn-sea)" stroke="#8a7c68" strokeWidth="1" />
          {bands.map((band) => {
            const y0 = bandY(band.lat1);
            const y1 = bandY(band.lat0);
            return (
              <rect
                key={`${band.label}-${band.lat0}`}
                x={28}
                y={Math.min(y0, y1)}
                width={624}
                height={Math.abs(y1 - y0)}
                fill={band.color}
                opacity="0.24"
                pointerEvents="none"
              />
            );
          })}
          <path d={worldPath(landFeature) ?? ''} fill="#e4d4ad" stroke="#6b5a44" strokeWidth="0.7" pointerEvents="none" />
          {[0, 23.5, -23.5, 66.5, -66.5].map((lat) => {
            const y = bandY(lat);
            return (
              <g key={lat} pointerEvents="none">
                <line x1={28} y1={y} x2={652} y2={y} stroke={lat === 0 ? RED : '#8a7c68'} strokeWidth={lat === 0 ? 1.1 : 0.7} strokeDasharray={lat === 0 ? undefined : '4 4'} />
                <text x={32} y={y - 3} fontSize="7" fill={lat === 0 ? RED : SOFT}>
                  {lat === 0 ? '赤道 0°' : `${Math.abs(lat)}°${lat > 0 ? 'N' : 'S'}`}
                </text>
              </g>
            );
          })}
          <path d={worldPath(landFeature) ?? ''} fill="none" stroke="#6b5a44" strokeWidth="0.7" pointerEvents="none" />
          {RAIN_SPOTS.map((spot) => {
            const [x, y] = project(spot.lon, spot.lat);
            const active = spot.key === selectedSpot;
            return (
              <g
                key={spot.key}
                style={{ cursor: 'pointer' }}
                onClick={(event) => {
                  event.stopPropagation();
                  setSelectedSpot(spot.key);
                  patch({ probeLon: spot.lon, probeLat: spot.lat });
                }}
              >
                <circle cx={x} cy={y} r={active ? 5 : 3.5} fill={spot.key === 'cherrap' || spot.key === 'singapore' ? DEEP : spot.key === 'sahara' || spot.key === 'atacama' || spot.key === 'turpan' ? '#a97c35' : RED} stroke="#fff8ec" strokeWidth="1" />
                <text x={x + 7} y={y + 3} fontSize="7.2" fill={INK}>
                  {spot.name}
                </text>
              </g>
            );
          })}
          {(() => {
            const [x, y] = project(extra.probeLon, extra.probeLat);
            return (
              <g pointerEvents="none">
                <circle cx={x} cy={y} r="9" fill="none" stroke={RED} strokeWidth="1.4" strokeDasharray="3 2" />
                <circle cx={x} cy={y} r="3" fill={RED} />
                <line x1={x - 14} y1={y} x2={x + 14} y2={y} stroke={RED} strokeWidth="0.7" />
                <line x1={x} y1={y - 14} x2={x} y2={y + 14} stroke={RED} strokeWidth="0.7" />
              </g>
            );
          })()}
          {bands
            .filter((_, index) => index === 0 || index === 1 || index === 3 || index === 5)
            .map((band) => (
              <text
                key={`label-${band.lat0}`}
                x={664}
                y={(bandY(band.lat0) + bandY(band.lat1)) / 2 + 3}
                fontSize="7"
                fill={SOFT}
                textAnchor="start"
              >
                {band.label}
              </text>
            ))}
        </g>
        <g transform="translate(28, 360)" pointerEvents="none">
          <rect x="0" y="0" width="300" height="46" rx="8" fill="#fffdf6" stroke="#d8cbb5" />
          <text x="10" y="16" fontSize="9" fill={RED}>
            探针 {Math.abs(extra.probeLat).toFixed(1)}°{extra.probeLat >= 0 ? 'N' : 'S'} · {Math.abs(extra.probeLon).toFixed(1)}°{extra.probeLon >= 0 ? 'E' : 'W'}
          </text>
          <text x="10" y="30" fontSize="11" fill={DEEP}>
            年降水量 ≈ {probeMm} 毫米
          </text>
          <text x="10" y="41" fontSize="7.5" fill={SOFT}>
            干湿等级：{rainClass(probeMm)} · {isLand(extra.probeLon, extra.probeLat) ? '陆地' : '海洋'}
          </text>
        </g>
        <g transform="translate(340, 360)" pointerEvents="none">
          <rect x="0" y="0" width="332" height="46" rx="8" fill="#fffdf6" stroke="#d8cbb5" />
          <text x="10" y="15" fontSize="8" fill={INK}>
            三条规律
          </text>
          <text x="10" y="28" fontSize="7.2" fill={SOFT}>
            ① 赤道多、两极少；② 回归线附近西岸与内部少、东岸多；
          </text>
          <text x="10" y="39" fontSize="7.2" fill={SOFT}>
            ③ 中纬沿海多、内陆少；山地迎风坡多、背风坡少。
          </text>
        </g>
      </svg>
      <div className="rn-law-grid">
        {RAIN_SPOTS.slice(0, 5).map((spot) => (
          <button
            key={spot.key}
            type="button"
            className={`lv-btn${spot.key === selectedSpot ? ' on' : ''}`}
            onClick={() => {
              setSelectedSpot(spot.key);
              patch({ probeLon: spot.lon, probeLat: spot.lat });
            }}
          >
            {spot.name} · {spot.value} mm
          </button>
        ))}
      </div>
    </div>
  );
}

const nearestCityIndex = (lon: number, lat: number): number => {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  RAIN_CITIES.forEach((city, index) => {
    const dLon = Math.abs(lon - city.lon);
    const distance = Math.hypot(Math.min(dLon, 360 - dLon), lat - city.lat);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return bestDistance <= 5 ? best : -1;
};

export default function RainLab() {
  const [cityIndex, setCityIndex] = useState(0);
  const [rainMonth, setRainMonth] = useState(7);
  const [selectedSpot, setSelectedSpot] = useState('cherrap');
  const cityIndexRef = useRef(0);
  cityIndexRef.current = cityIndex;
  const parcelDirRef = useRef(1);
  const patchRef = useRef<(partial: Record<string, unknown>) => void>(() => undefined);
  const engineRef = useRef<LessonRuntime['engine'] | null>(null);

  const onReset = useCallback(() => {
    setCityIndex(0);
    setRainMonth(7);
    setSelectedSpot('cherrap');
    parcelDirRef.current = 1;
  }, []);

  const onPlay = useCallback((step: number) => {
    const current = engineRef.current;
    if (!current) return;
    if (step === 3) {
      current.toggleSpin?.();
      return;
    }
    current.togglePlay?.();
  }, []);

  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: {
      viewMode: 'global',
      parcelX: 0.3,
      windMoisture: 0.75,
      mountainH: 0.6,
      rainRate: 0.6,
      probeLon: 116.4,
      probeLat: 39.9,
    },
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    onReset,
    onPlay,
  });
  patchRef.current = runtime.patchExtra;
  engineRef.current = runtime.engine;

  const extra = useMemo(() => readExtra(runtime), [runtime]);

  useEffect(() => {
    patchRef.current(STEP_DEFAULTS[runtime.state.step] ?? {});
    engineRef.current?.patchState?.({ play: false, spin: false });
    if (runtime.state.step === 2) runtime.engine.setView('orographic');
    else runtime.engine.setView('global');
  }, [runtime.state.step, runtime.state.resetSeq, runtime.engine]);

  useEffect(() => {
    if (runtime.state.step !== 1) return;
    const found = nearestCityIndex(extra.probeLon, extra.probeLat);
    if (found < 0) return;
    setCityIndex((current) => (current === found ? current : found));
  }, [runtime.state.step, extra.probeLon, extra.probeLat]);

  useEffect(() => {
    if (!runtime.state.play || runtime.state.step !== 0) return undefined;
    const timer = window.setInterval(() => {
      const current = engineRef.current;
      const value = current ? numOf(current.state, 'rainRate', 0.2) : 0.2;
      const next = value >= 0.97 ? 0.04 : value + 0.035;
      engineRef.current?.patchState?.({ rainRate: next });
    }, 110);
    return () => window.clearInterval(timer);
  }, [runtime.state.play, runtime.state.step]);

  useEffect(() => {
    if (!runtime.state.play || runtime.state.step !== 1) return undefined;
    const timer = window.setInterval(() => {
      const next = (cityIndexRef.current + 1) % RAIN_CITIES.length;
      const city = RAIN_CITIES[next];
      setCityIndex(next);
      engineRef.current?.patchState?.({ probeLon: city.lon, probeLat: city.lat });
    }, 1900);
    return () => window.clearInterval(timer);
  }, [runtime.state.play, runtime.state.step]);

  useEffect(() => {
    if (!runtime.state.play || runtime.state.step !== 2) return undefined;
    const timer = window.setInterval(() => {
      const current = engineRef.current;
      const x = current ? numOf(current.state, 'parcelX', 0.3) : 0.3;
      let next = x + parcelDirRef.current * 0.018;
      if (next > 0.94) {
        next = 0.94;
        parcelDirRef.current = -1;
      } else if (next < 0.06) {
        next = 0.06;
        parcelDirRef.current = 1;
      }
      engineRef.current?.patchState?.({ parcelX: next });
    }, 90);
    return () => window.clearInterval(timer);
  }, [runtime.state.play, runtime.state.step]);

  const patch = runtime.patchExtra;
  const city = RAIN_CITIES[cityIndex] ?? RAIN_CITIES[0];
  const activeLevel =
    RAIN_LEVELS.find((item) => clamp(extra.rainRate, 0, 1) * 400 >= item.min && clamp(extra.rainRate, 0, 1) * 400 <= item.max) ??
    RAIN_LEVELS[0];
  const noRainNow = clamp(extra.rainRate, 0, 1) * 400 < 0.1;

  const stage = (() => {
    if (runtime.state.step === 0) return <GaugeStage extra={extra} patch={patch} />;
    if (runtime.state.step === 1) {
      return (
        <CityRainStage
          extra={extra}
          patch={patch}
          cityIndex={cityIndex}
          setCityIndex={setCityIndex}
          month={rainMonth}
          setMonth={setRainMonth}
        />
      );
    }
    if (runtime.state.step === 2) return <OrographicStage extra={extra} patch={patch} />;
    return (
      <WorldRainStage
        extra={extra}
        patch={patch}
        selectedSpot={selectedSpot}
        setSelectedSpot={setSelectedSpot}
      />
    );
  })();

  const notes = (
    <>
      <LessonNotesHead
        step={runtime.state.step}
        total={STEPS.length}
        title={STEPS[runtime.state.step]}
        lead={
          [
            '降水是云中的水汽凝结后降落到地面的现象；雨量器用毫米记录一天下了多少雨。',
            '一个地方的降水有季节变化：有的城市夏雨集中，有的全年湿润，有的终年干旱。',
            '湿润气团遇到山地被迫抬升，迎风坡多雨；越过山顶下沉增温，背风坡形成雨影。',
            '世界降水受纬度、海陆位置、地形和洋流共同影响，赤道多、两极少，沿海多、内陆少。',
          ][runtime.state.step]
        }
      />
      <div className="n-body">
        {runtime.state.step === 0 ? (
          <ControlSection title="本步操作" note="读雨量器，判降水等级">
            <TickSlider
              label="24 小时降水量"
              value={Math.round(clamp(extra.rainRate, 0, 1) * 400)}
              min={0}
              max={400}
              step={1}
              unit=" mm"
              onChange={(value) => patch({ rainRate: value / 400 })}
            />
            <PresetPills
              items={RAIN_LEVELS.map((item) => ({ key: item.key, label: item.name }))}
              active={activeLevel.key}
              onSelect={(key) => {
                const item = RAIN_LEVELS.find((level) => level.key === key) ?? RAIN_LEVELS[0];
                patch({ rainRate: item.rain / 400 });
              }}
            />
            <ToggleSwitch
              checked={Boolean(runtime.state.play)}
              onChange={() => runtime.engine.togglePlay?.()}
              label="自动演示雨势"
              hint="让雨量器水位从细雨升到暴雨"
            />
          </ControlSection>
        ) : null}
        {runtime.state.step === 1 ? (
          <ControlSection title="本步操作" note="换城市，找雨季">
            <PresetPills
              items={RAIN_CITIES.map((item, index) => ({ key: String(index), label: item.name }))}
              active={String(cityIndex)}
              onSelect={(key) => {
                const index = Number(key);
                const item = RAIN_CITIES[index] ?? RAIN_CITIES[0];
                setCityIndex(index);
                patch({ probeLon: item.lon, probeLat: item.lat });
              }}
            />
            <TickSlider
              label="查看月份"
              value={rainMonth}
              min={1}
              max={12}
              step={1}
              unit=" 月"
              onChange={(value) => setRainMonth(value)}
            />
            <ToggleSwitch
              checked={Boolean(runtime.state.play)}
              onChange={() => runtime.engine.togglePlay?.()}
              label="自动巡回五城"
              hint="3D 地球上的探针会跟着城市移动"
            />
          </ControlSection>
        ) : null}
        {runtime.state.step === 2 ? (
          <ControlSection title="本步操作" note="推着气团越过山顶">
            <TickSlider
              label="气团位置"
              value={Math.round(clamp(extra.parcelX, 0, 1) * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(value) => patch({ parcelX: value / 100 })}
            />
            <TickSlider
              label="山体高度"
              value={Math.round(clamp(extra.mountainH, 0, 1) * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(value) => {
                const mountainH = value / 100;
                patch({
                  mountainH,
                  rainRate: clamp(extra.windMoisture * (0.35 + 0.65 * mountainH), 0, 1),
                });
              }}
            />
            <TickSlider
              label="气团水汽"
              value={Math.round(clamp(extra.windMoisture, 0, 1) * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(value) => {
                const windMoisture = value / 100;
                patch({
                  windMoisture,
                  rainRate: clamp(windMoisture * (0.35 + 0.65 * extra.mountainH), 0, 1),
                });
              }}
            />
            <PresetPills
              items={[
                { key: 'low', label: '低丘' },
                { key: 'mid', label: '中山' },
                { key: 'high', label: '高山' },
              ]}
              active={extra.mountainH < 0.35 ? 'low' : extra.mountainH > 0.8 ? 'high' : 'mid'}
              onSelect={(key) => {
                const mountainH = key === 'low' ? 0.2 : key === 'high' ? 0.95 : 0.6;
                patch({
                  mountainH,
                  rainRate: clamp(extra.windMoisture * (0.35 + 0.65 * mountainH), 0, 1),
                });
              }}
            />
            <ToggleSwitch
              checked={Boolean(runtime.state.play)}
              onChange={() => runtime.engine.togglePlay?.()}
              label="自动推演气团"
              hint="气团会在海洋和山坡之间往返"
            />
          </ControlSection>
        ) : null}
        {runtime.state.step === 3 ? (
          <ControlSection title="本步操作" note="放探针，验证规律">
            <PresetPills
              items={RAIN_SPOTS.slice(0, 5).map((spot) => ({ key: spot.key, label: spot.name }))}
              active={selectedSpot}
              onSelect={(key) => {
                const spot = RAIN_SPOTS.find((item) => item.key === key) ?? RAIN_SPOTS[0];
                setSelectedSpot(key);
                patch({ probeLon: spot.lon, probeLat: spot.lat });
              }}
            />
            <ToggleSwitch
              checked={Boolean(runtime.state.spin)}
              onChange={() => runtime.engine.toggleSpin?.()}
              label="让地球自转"
              hint="观察降水带随球面转动"
            />
            <p className="rn-note">
              3D 剧场里可直接点击地球任意位置，探针的经纬度会写回本页。
            </p>
          </ControlSection>
        ) : null}
        <div className="n-readouts">
          {runtime.state.step === 0 ? (
            <>
              <Readout label="24 小时雨量" value={Math.round(clamp(extra.rainRate, 0, 1) * 400)} unit="mm" tone="blue" />
              <Readout label="降水等级" value={noRainNow ? '无雨' : activeLevel.name} tone="red" />
              <Readout label="探针年降水" value={estimateRainMm(extra.probeLon, extra.probeLat)} unit="mm" tone="amber" />
            </>
          ) : null}
          {runtime.state.step === 1 ? (
            <>
              <Readout label="当前城市" value={city.name} tone="red" />
              <Readout label="年降水量" value={cityRainTotal(city)} unit="mm" tone="blue" />
              <Readout label="夏季占比" value={Math.round(summerShare(city) * 100)} unit="%" tone="amber" />
            </>
          ) : null}
          {runtime.state.step === 2 ? (
            <>
              <Readout label="气团气温" value={parcelTemperature(extra.parcelX, extra.mountainH).toFixed(1)} unit="°C" tone="red" />
              <Readout label="迎风坡雨强" value={Math.round(clamp(extra.rainRate, 0, 1) * 100)} unit="%" tone="blue" />
              <Readout label="背风坡水汽" value={Math.round((1 - clamp(extra.rainRate, 0, 1)) * 100)} unit="%" tone="amber" />
            </>
          ) : null}
          {runtime.state.step === 3 ? (
            <>
              <Readout label="探针纬度" value={`${Math.abs(extra.probeLat).toFixed(1)}°${extra.probeLat >= 0 ? 'N' : 'S'}`} tone="amber" />
              <Readout label="年降水估值" value={estimateRainMm(extra.probeLon, extra.probeLat)} unit="mm" tone="blue" />
              <Readout label="干湿等级" value={rainClass(estimateRainMm(extra.probeLon, extra.probeLat))} tone="green" />
            </>
          ) : null}
        </div>
        <LessonPoints page={page} step={runtime.state.step} />
        <LessonThink
          page={page}
          note="判断降水分布时，先看纬度，再看海陆位置，最后看地形；迎风坡和背风坡的差别往往决定一座山的湿润与干旱。"
        />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={runtime.state.step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return (
    <LessonBook
      runtime={runtime}
      stage={stage}
      notes={notes}
      zoomTitle="雨量器、城市雨季与世界降水 · 实时矢量放大"
    />
  );
}
