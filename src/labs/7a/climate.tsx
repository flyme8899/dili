import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  boolOf,
  numOf,
  strOf,
  useLessonRuntime,
  type LessonRuntime,
} from './_lessonKit';
import './climate.css';

const page = pageBySlug.get('climate')!;

const STEPS = [
  '北京的一年 · 双轴气候图',
  '以温定球 · 温度带',
  '以水定型 · 雨季类型',
  '四合院物候 · 正午太阳高度',
] as const;

const VIEWS: TheaterViewOption[] = [
  ['compare', '看双轴气候柱', '气候图'],
  ['sunAngle', '看正午太阳', '太阳'],
  ['tilt', '斜看四合院', '斜看'],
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

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { selectedCity: 'beijing', compareCity: '', month: 7, showSunAngle: true },
  1: { selectedCity: 'beijing', compareCity: 'shanghai', month: 1, showSunAngle: true },
  2: { selectedCity: 'beijing', compareCity: 'guangzhou', month: 7, showSunAngle: false },
  3: { selectedCity: 'beijing', compareCity: '', month: 12, showSunAngle: true },
};

interface ClimateExtra {
  selectedCity: string;
  compareCity: string;
  month: number;
  showSunAngle: boolean;
}

const readExtra = (runtime: LessonRuntime): ClimateExtra => ({
  selectedCity: strOf(runtime.state, 'selectedCity', 'beijing'),
  compareCity: strOf(runtime.state, 'compareCity', ''),
  month: numOf(runtime.state, 'month', 7),
  showSunAngle: boolOf(runtime.state, 'showSunAngle', true),
});

const LEGENDS: Record<number, readonly [string, string, 'line' | 'dot' | 'fill'][]> = {
  0: [
    ['气温折线', '#b23a38', 'line'],
    ['降水柱', '#2b67a3', 'fill'],
    ['当前月份', '#c98a2e', 'dot'],
  ],
  1: [
    ['热带', '#d98a4f', 'fill'],
    ['亚热带', '#c9a35a', 'fill'],
    ['温带', '#6f9a78', 'fill'],
  ],
  2: [
    ['夏雨型', '#2b67a3', 'fill'],
    ['冬雨型', '#8a4f6e', 'fill'],
    ['全年多雨', '#3d7a4f', 'fill'],
  ],
  3: [
    ['正午太阳光', '#c98a2e', 'line'],
    ['影长', '#b23a38', 'line'],
    ['表（立杆）', '#2f261e', 'line'],
  ],
};

interface CityClimate {
  key: string;
  name: string;
  lat: number;
  temp: readonly number[];
  rain: readonly number[];
  note: string;
}

const CITIES: Record<string, CityClimate> = {
  beijing: {
    key: 'beijing',
    name: '北京',
    lat: 39.9,
    temp: [-3.1, -0.7, 5.0, 13.1, 19.9, 24.4, 26.2, 25.0, 19.9, 13.1, 5.0, -1.5],
    rain: [3, 6, 10, 22, 36, 74, 192, 146, 48, 22, 10, 3],
    note: '冬冷夏热，降水集中在 7–8 月，高温期和多雨期一致。',
  },
  shanghai: {
    key: 'shanghai',
    name: '上海',
    lat: 31.2,
    temp: [4.8, 6.6, 10.9, 16.4, 21.5, 25.2, 28.6, 28.2, 23.9, 18.2, 12.4, 6.9],
    rain: [62, 70, 95, 105, 120, 180, 145, 130, 140, 65, 55, 45],
    note: '6 月梅雨、7–8 月台风雨，降水比较均匀，暖季略多。',
  },
  guangzhou: {
    key: 'guangzhou',
    name: '广州',
    lat: 23.1,
    temp: [13.6, 15.2, 18.1, 22.6, 26.0, 27.8, 28.9, 28.6, 27.2, 24.0, 19.4, 15.1],
    rain: [45, 65, 95, 180, 280, 300, 230, 250, 190, 80, 45, 30],
    note: '长夏无冬，5–9 月雨量集中，夏秋还常受台风影响。',
  },
  chengdu: {
    key: 'chengdu',
    name: '成都',
    lat: 30.7,
    temp: [5.6, 7.5, 11.8, 17.2, 21.6, 24.4, 26.1, 25.8, 21.9, 17.0, 11.9, 7.0],
    rain: [10, 20, 35, 60, 95, 120, 200, 180, 110, 45, 20, 10],
    note: '冬无严寒、夏无酷暑，降水集中在夏季，多夜雨和云雾。',
  },
  harbin: {
    key: 'harbin',
    name: '哈尔滨',
    lat: 45.8,
    temp: [-18.3, -14.0, -4.0, 6.6, 14.6, 20.4, 23.0, 21.4, 14.4, 5.9, -5.0, -15.0],
    rain: [4, 5, 10, 22, 40, 70, 140, 110, 45, 20, 8, 5],
    note: '冬季漫长严寒，夏季短促多雨，雨季比北京更短。',
  },
  urumqi: {
    key: 'urumqi',
    name: '乌鲁木齐',
    lat: 43.8,
    temp: [-12.6, -9.0, -0.4, 10.0, 17.5, 22.6, 24.5, 22.8, 16.5, 7.5, -2.0, -10.0],
    rain: [10, 12, 20, 32, 40, 45, 60, 45, 25, 20, 15, 12],
    note: '深居内陆，全年降水少，气温年较差大，属于干旱地区。',
  },
  taipei: {
    key: 'taipei',
    name: '台北',
    lat: 25.0,
    temp: [16.5, 17.2, 19.0, 22.5, 25.4, 27.6, 29.3, 29.0, 27.2, 24.2, 20.6, 17.6],
    rain: [85, 130, 160, 180, 230, 320, 250, 280, 220, 120, 70, 60],
    note: '终年温暖，降水丰沛，夏秋多台风雨，冬季也较湿润。',
  },
};

const CITY_KEYS = ['beijing', 'shanghai', 'guangzhou', 'chengdu', 'harbin', 'urumqi', 'taipei'];
const BLIND_KEYS = ['beijing', 'shanghai', 'guangzhou', 'harbin', 'urumqi', 'taipei'];
const MONTHS = ['1 月', '2 月', '3 月', '4 月', '5 月', '6 月', '7 月', '8 月', '9 月', '10 月', '11 月', '12 月'];
const MONTH_DAY = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349];
const LEAFINESS = [0, 0, 0.3, 0.65, 0.92, 1, 1, 1, 0.86, 0.56, 0.2, 0];
const LEAF_COLORS = ['#7a6a58', '#7a6a58', '#a8d08a', '#7cc46a', '#4f9a48', '#3d7a3a', '#3d7a3a', '#3d7a3a', '#d9802f', '#c0392b', '#d9a441', '#7a6a58'];
const BLOSSOM = [0, 0, 0.85, 0.6, 0, 0, 0, 0, 0, 0, 0, 0];
const PHENOLOGY = [
  '隆冬：落叶休眠，偶有降雪',
  '冬末：气温仍低，积雪未消',
  '早春：抽芽开花',
  '仲春：新叶舒展',
  '暮春：绿叶成荫',
  '初夏：绿荫浓郁，雨水增多',
  '盛夏：最热最多雨',
  '夏末：高温多雨',
  '初秋：天高气爽，叶色转黄',
  '深秋：红叶满枝',
  '初冬：叶落草枯',
  '隆冬：落叶休眠，偶有降雪',
];
const SEASON_COLORS = ['#d8ecf4', '#e7f2dd', '#ffe9c2', '#f3dfbd'];

const clamp = (value: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, value));

const declination = (month: number): number =>
  23.44 * Math.sin((2 * Math.PI * (MONTH_DAY[clamp(Math.round(month) - 1, 0, 11)] - 81)) / 365);

const totalRain = (city: CityClimate): number => city.rain.reduce((sum, value) => sum + value, 0);
const hottestIndex = (city: CityClimate): number => city.temp.indexOf(Math.max(...city.temp));
const coldestIndex = (city: CityClimate): number => city.temp.indexOf(Math.min(...city.temp));
const wettestIndex = (city: CityClimate): number => city.rain.indexOf(Math.max(...city.rain));
const driestIndex = (city: CityClimate): number => city.rain.indexOf(Math.min(...city.rain));
const annualRange = (city: CityClimate): number =>
  Math.max(...city.temp) - Math.min(...city.temp);

const worldZone = (city: CityClimate): string => {
  const cold = Math.min(...city.temp);
  const hot = Math.max(...city.temp);
  if (cold >= 18) return '热带';
  if (cold >= 0) return '亚热带';
  if (hot < 10) return '寒带';
  return '温带';
};

const chinaZone = (city: CityClimate): string => {
  const cold = Math.min(...city.temp);
  if (cold >= 18) return '热带';
  if (cold >= 0) return '亚热带';
  if (cold >= -8) return '暖温带';
  if (cold >= -24) return '中温带';
  return '寒温带';
};

const hemisphereOf = (city: CityClimate): string => {
  const hot = hottestIndex(city);
  if (hot >= 5 && hot <= 8) return '北半球';
  if (hot === 0 || hot === 1 || hot === 11) return '南半球';
  return '低纬地区';
};

interface PrecipType {
  key: string;
  name: string;
  color: string;
  note: string;
}

const precipType = (city: CityClimate): PrecipType => {
  const total = totalRain(city);
  const summer = city.rain[5] + city.rain[6] + city.rain[7];
  const winter = city.rain[11] + city.rain[0] + city.rain[1];
  const warm = city.rain[4] + city.rain[5] + city.rain[6] + city.rain[7] + city.rain[8];
  const minMonth = Math.min(...city.rain);
  if (total < 450) {
    return {
      key: 'dry',
      name: '全年少雨型',
      color: '#c9a35a',
      note: '全年降水量少，多分布在干旱、半干旱地区。',
    };
  }
  if (total >= 1500 && minMonth >= 50) {
    return {
      key: 'allwet',
      name: '全年多雨型',
      color: '#3d7a4f',
      note: '各月降水都不少，常见于赤道附近和全年湿润的沿海。',
    };
  }
  if (summer / total >= 0.5 || warm / total >= 0.55) {
    return {
      key: 'summer',
      name: '夏雨型',
      color: '#2b67a3',
      note: '降水集中在夏季，季风气候最典型，常与高温期一致。',
    };
  }
  if (winter / total >= 0.28) {
    return {
      key: 'winter',
      name: '冬雨型',
      color: '#8a4f6e',
      note: '冬季降水较多，夏季反而干燥，地中海气候最典型。',
    };
  }
  return {
    key: 'even',
    name: '全年湿润型',
    color: '#5f86a0',
    note: '各月降水较均匀，常见于温带海洋性气候。',
  };
};

const PRECIP_TYPES: readonly PrecipType[] = [
  { key: 'summer', name: '夏雨型', color: '#2b67a3', note: '夏季多雨，雨热同期。' },
  { key: 'winter', name: '冬雨型', color: '#8a4f6e', note: '冬季多雨，夏季干燥。' },
  { key: 'allwet', name: '全年多雨型', color: '#3d7a4f', note: '各月都有较多降水。' },
  { key: 'dry', name: '全年少雨型', color: '#c9a35a', note: '全年降水稀少。' },
];

interface WorldRef {
  key: string;
  name: string;
  lat: number;
  temp: readonly number[];
  rain: readonly number[];
  type: string;
  note: string;
}

const WORLD_REFS: readonly WorldRef[] = [
  {
    key: 'rome',
    name: '罗马',
    lat: 41.9,
    temp: [8, 9, 12, 15, 19, 23, 26, 26, 22, 18, 13, 9],
    rain: [80, 75, 65, 50, 30, 15, 8, 10, 35, 85, 110, 105],
    type: '冬雨型',
    note: '地中海气候：夏季副高控制干燥，冬季西风带带来降水。',
  },
  {
    key: 'singapore',
    name: '新加坡',
    lat: 1.3,
    temp: [26.4, 27.0, 27.6, 28.1, 28.4, 28.4, 27.9, 27.7, 27.6, 27.6, 27.1, 26.5],
    rain: [240, 160, 180, 190, 170, 160, 160, 170, 180, 200, 250, 260],
    type: '全年多雨型',
    note: '赤道附近终年高温多雨，午后对流雨很常见。',
  },
  {
    key: 'cairo',
    name: '开罗',
    lat: 30.0,
    temp: [14, 15, 18, 23, 27, 29, 30, 30, 28, 24, 19, 15],
    rain: [5, 4, 3, 1, 0, 0, 0, 0, 0, 1, 3, 6],
    type: '全年少雨型',
    note: '副热带高压和内陆位置共同造成全年干旱。',
  },
  {
    key: 'london',
    name: '伦敦',
    lat: 51.5,
    temp: [5, 5, 7, 9, 12, 15, 17, 17, 15, 11, 8, 5],
    rain: [55, 40, 42, 44, 49, 45, 45, 50, 49, 69, 59, 55],
    type: '全年湿润型',
    note: '温带海洋性气候：全年温和，降水季节分配比较均匀。',
  },
];

const cityOf = (key: string): CityClimate => CITIES[key] ?? CITIES.beijing;

function FullClimateChart({
  city,
  compare,
  month,
  drawTo,
  onMonth,
}: {
  city: CityClimate;
  compare: CityClimate | null;
  month: number;
  drawTo: number;
  onMonth: (month: number) => void;
}) {
  const L = 58;
  const R = 656;
  const T = 62;
  const B = 330;
  const plotW = R - L;
  const step = plotW / 12;
  const tempMin = -20;
  const tempMax = 30;
  const rainMax = 320;
  const tempY = (value: number): number => B - ((value - tempMin) / (tempMax - tempMin)) * (B - T);
  const rainY = (value: number): number => B - (Math.min(value, rainMax) / rainMax) * (B - T);
  const active = clamp(Math.round(month) - 1, 0, 11);
  const selectedTotal = totalRain(city);
  const compareTotal = compare ? totalRain(compare) : 0;
  const hot = hottestIndex(city);
  const cold = coldestIndex(city);
  const wet = wettestIndex(city);
  const dry = driestIndex(city);
  const summerRain = city.rain[5] + city.rain[6] + city.rain[7];
  const rainHeatSame = summerRain / selectedTotal >= 0.5 && hot >= 5 && hot <= 7;
  const reveal = clamp(Math.round(drawTo), 0, 12);
  const linePoints = city.temp.slice(0, reveal).map((value, index) => ({
    x: L + step * (index + 0.5),
    y: tempY(value),
  }));
  const linePath = linePoints.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ');
  const compareLinePoints = compare
    ? compare.temp.slice(0, reveal).map((value, index) => ({
        x: L + step * (index + 0.5),
        y: tempY(value),
      }))
    : [];
  const compareLinePath = compareLinePoints
    .map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(' ');
  return (
    <svg viewBox="0 0 700 420" className="lv-svg" role="img" aria-label={`${city.name}双轴气候图`}>
      <defs>
        <linearGradient id="cl-rain-bar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#69b0c9" />
          <stop offset="1" stopColor="#1f5a9a" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="700" height="420" rx="16" fill={PAPER} />
      <text x="28" y="30" fontSize="16" fill={INK}>
        {city.name} · 一年中的气温和降水
      </text>
      <text x="28" y="48" fontSize="9" fill={SOFT}>
        红色折线读气温（左轴），蓝色柱子读降水（右轴）；点击任意月份查看当月数据。
      </text>
      <g transform="translate(492, 16)">
        <rect x="0" y="0" width="180" height="42" rx="8" fill="#fffdf6" stroke="#d8cbb5" />
        <text x="10" y="16" fontSize="8" fill={SOFT}>
          年降水量 {selectedTotal} 毫米
        </text>
        <text x="10" y="29" fontSize="8" fill={SOFT}>
          最热月 {hot + 1} 月 · 最冷月 {cold + 1} 月
        </text>
        <text x="10" y="40" fontSize="7.5" fill={rainHeatSame ? RED : SOFT}>
          {rainHeatSame ? '雨热同期：高温期也是多雨期' : '高温期与多雨期并不同步'}
        </text>
      </g>
      {Array.from({ length: 6 }, (_, index) => {
        const value = tempMin + index * 10;
        const y = tempY(value);
        return (
          <g key={value}>
            <line x1={L} y1={y} x2={R} y2={y} stroke="#e5dbca" strokeWidth="0.6" />
            <text x={L - 10} y={y + 3} fontSize="7.5" textAnchor="end" fill={RED}>
              {value}°
            </text>
          </g>
        );
      })}
      {Array.from({ length: 5 }, (_, index) => {
        const value = index * 80;
        const y = rainY(value);
        return (
          <text key={value} x={R + 10} y={y + 3} fontSize="7.5" fill={DEEP}>
            {value}
          </text>
        );
      })}
      <line x1={L} y1={B} x2={R} y2={B} stroke={INK} strokeWidth="1.2" />
      <line x1={L} y1={T} x2={L} y2={B} stroke={RED} strokeWidth="0.9" />
      <line x1={R} y1={T} x2={R} y2={B} stroke={DEEP} strokeWidth="0.9" />
      <text x={L - 34} y={T - 8} fontSize="8" fill={RED}>
        气温 °C
      </text>
      <text x={R + 4} y={T - 8} fontSize="8" fill={DEEP}>
        降水 mm
      </text>
      <rect x={L + active * step} y={T} width={step} height={B - T} fill={GOLD} opacity="0.12" />
      {compare
        ? compare.rain.map((value, index) => {
            const x = L + index * step + step * 0.54;
            const y = rainY(value);
            return (
              <rect
                key={`compare-rain-${index}`}
                x={x}
                y={y}
                width={step * 0.36}
                height={B - y}
                rx="2"
                fill="#c9771a"
                opacity={index < reveal ? 0.35 : 0.08}
              />
            );
          })
        : null}
      {city.rain.map((value, index) => {
        const x = L + index * step + step * 0.1;
        const y = rainY(value);
        return (
          <g key={`rain-${index}`}>
            <rect
              x={x}
              y={y}
              width={step * 0.38}
              height={B - y}
              rx="3"
              fill="url(#cl-rain-bar)"
              opacity={index < reveal ? (index === wet ? 0.98 : 0.82) : 0.12}
            />
            {index === wet ? (
              <text x={x + step * 0.19} y={y - 5} fontSize="7.5" textAnchor="middle" fill={RED}>
                {value}
              </text>
            ) : null}
          </g>
        );
      })}
      {compareLinePath ? (
        <path d={compareLinePath} fill="none" stroke="#c9771a" strokeWidth="1.4" strokeDasharray="5 4" opacity="0.8" />
      ) : null}
      {compareLinePoints.map((point, index) => (
        <circle key={`compare-dot-${index}`} cx={point.x} cy={point.y} r="2.4" fill="#fffdf6" stroke="#c9771a" strokeWidth="1.2" />
      ))}
      {linePath ? <path d={linePath} fill="none" stroke={RED} strokeWidth="2" strokeLinejoin="round" /> : null}
      {linePoints.map((point, index) => (
        <circle
          key={`dot-${index}`}
          cx={point.x}
          cy={point.y}
          r={index === active ? 4.5 : 3}
          fill={index === active ? RED : '#fffdf6'}
          stroke={RED}
          strokeWidth="1.2"
        />
      ))}
      {city.rain.map((value, index) => {
        const x = L + index * step;
        return (
          <g key={`hit-${index}`}>
            <rect
              x={x}
              y={T}
              width={step}
              height={B - T + 24}
              fill="transparent"
              style={{ cursor: 'pointer' }}
              onClick={() => onMonth(index + 1)}
            />
            <text x={x + step / 2} y={B + 15} fontSize="7.5" textAnchor="middle" fill={index === active ? RED : SOFT}>
              {index + 1}
            </text>
          </g>
        );
      })}
      <text x={L + plotW / 2} y={B + 31} fontSize="8" textAnchor="middle" fill={SOFT}>
        月份
      </text>
      <g transform="translate(28, 356)">
        <rect x="0" y="0" width="392" height="48" rx="8" fill="#fffdf6" stroke="#d8cbb5" />
        <text x="12" y="17" fontSize="9" fill={INK}>
          {month} 月：气温 {city.temp[active].toFixed(1)}°C · 降水 {city.rain[active]} 毫米
        </text>
        <text x="12" y="31" fontSize="7.5" fill={SOFT}>
          {city.temp[active] >= 20 ? '气温较高' : city.temp[active] >= 0 ? '气温温和' : '气温偏低'}
          {' · '}
          {city.rain[active] >= 100 ? '降水丰沛' : city.rain[active] >= 50 ? '降水较多' : city.rain[active] >= 10 ? '降水偏少' : '降水很少'}
        </text>
        <text x="12" y="42" fontSize="7.5" fill={SOFT}>
          最湿月 {wet + 1} 月（{city.rain[wet]} mm） · 最干月 {dry + 1} 月（{city.rain[dry]} mm）
        </text>
      </g>
      {compare ? (
        <g transform="translate(432, 356)">
          <rect x="0" y="0" width="240" height="48" rx="8" fill="#fffdf6" stroke="#d8cbb5" />
          <text x="12" y="16" fontSize="8.5" fill="#c9771a">
            对比城市：{compare.name}
          </text>
          <text x="12" y="29" fontSize="7.5" fill={SOFT}>
            年降水量 {compareTotal} 毫米 · 年较差 {annualRange(compare).toFixed(1)}°C
          </text>
          <text x="12" y="41" fontSize="7.5" fill={SOFT}>
            虚线为对比城市气温，浅色柱为对比城市降水。
          </text>
        </g>
      ) : null}
    </svg>
  );
}

function TempScatterStage({
  selected,
  onSelect,
}: {
  selected: CityClimate;
  onSelect: (key: string) => void;
}) {
  const x = (value: number): number => 66 + ((value + 25) / 45) * 560;
  const y = (value: number): number => 350 - (value / 35) * 270;
  const zoneColor: Record<string, string> = {
    热带: '#d98a4f',
    亚热带: '#c9a35a',
    温带: '#6f9a78',
    寒带: '#8fa9b8',
  };
  const cold = Math.min(...selected.temp);
  const hot = Math.max(...selected.temp);
  return (
    <svg viewBox="0 0 700 420" className="lv-svg" role="img" aria-label="以最冷月和最热月判断温度带">
      <rect x="0" y="0" width="700" height="420" rx="16" fill={PAPER} />
      <text x="28" y="30" fontSize="16" fill={INK}>
        以温定球 · 以温定带
      </text>
      <text x="28" y="48" fontSize="9" fill={SOFT}>
        先看最热月出现在几月判断南北半球，再看最冷月、最热月判断温度带。
      </text>
      <rect x={x(18)} y={y(35)} width={x(20) - x(18)} height={y(0) - y(35)} fill="#d98a4f" opacity="0.16" />
      <rect x={x(0)} y={y(35)} width={x(18) - x(0)} height={y(0) - y(35)} fill="#c9a35a" opacity="0.16" />
      <rect x={x(-25)} y={y(35)} width={x(0) - x(-25)} height={y(10) - y(35)} fill="#6f9a78" opacity="0.15" />
      <rect x={x(-25)} y={y(10)} width={x(20) - x(-25)} height={y(0) - y(10)} fill="#8fa9b8" opacity="0.2" />
      <text x={x(19)} y={y(34)} fontSize="8" textAnchor="middle" fill="#a95f28">
        热带
      </text>
      <text x={x(7.5)} y={y(34)} fontSize="10" textAnchor="middle" fill="#8a6a2f">
        亚热带
      </text>
      <text x={x(-12)} y={y(34)} fontSize="10" textAnchor="middle" fill={GREEN}>
        温带
      </text>
      <text x={x(-12)} y={y(6)} fontSize="9" textAnchor="middle" fill="#5f7f92">
        寒带（最热月 &lt; 10°C）
      </text>
      {[-25, -15, -5, 5, 15].map((value) => (
        <g key={value}>
          <line x1={x(value)} y1={y(35)} x2={x(value)} y2={y(0)} stroke="#e5dbca" strokeWidth="0.6" />
          <text x={x(value)} y={y(0) + 17} fontSize="7.5" textAnchor="middle" fill={SOFT}>
            {value}°
          </text>
        </g>
      ))}
      {[0, 5, 10, 15, 20, 25, 30, 35].map((value) => (
        <g key={value}>
          <line x1={x(-25)} y1={y(value)} x2={x(20)} y2={y(value)} stroke="#e5dbca" strokeWidth="0.6" />
          <text x={x(-25) - 8} y={y(value) + 3} fontSize="7.5" textAnchor="end" fill={SOFT}>
            {value}°
          </text>
        </g>
      ))}
      <line x1={x(-25)} y1={y(0)} x2={x(20)} y2={y(0)} stroke={INK} strokeWidth="1.2" />
      <line x1={x(-25)} y1={y(35)} x2={x(-25)} y2={y(0)} stroke={INK} strokeWidth="1.2" />
      <text x={x(-13)} y={y(0) + 33} fontSize="8" textAnchor="middle" fill={SOFT}>
        最冷月均温
      </text>
      <text x={x(-25) - 44} y={y(20)} fontSize="8" fill={SOFT}>
        最热月均温
      </text>
      {CITY_KEYS.map((key) => {
        const city = CITIES[key];
        const valueX = x(Math.min(...city.temp));
        const valueY = y(Math.max(...city.temp));
        const active = key === selected.key;
        const zone = worldZone(city);
        return (
          <g
            key={key}
            style={{ cursor: 'pointer' }}
            onClick={() => onSelect(key)}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') onSelect(key);
            }}
          >
            <circle cx={valueX} cy={valueY} r={active ? 8 : 5.5} fill={zoneColor[zone]} stroke={active ? RED : '#fffdf6'} strokeWidth={active ? 2.4 : 1.4} />
            <text x={valueX + 9} y={valueY + 3} fontSize={active ? 9 : 7.8} fill={active ? RED : INK}>
              {city.name}
            </text>
          </g>
        );
      })}
      <g transform="translate(28, 356)">
        <rect x="0" y="0" width="644" height="48" rx="8" fill="#fffdf6" stroke="#d8cbb5" />
        <text x="12" y="17" fontSize="9" fill={RED}>
          {selected.name}：最冷月 {cold.toFixed(1)}°C · 最热月 {hot.toFixed(1)}°C · 年较差 {annualRange(selected).toFixed(1)}°C
        </text>
        <text x="12" y="31" fontSize="8" fill={INK}>
          世界温度带：{worldZone(selected)} · 中国温度带：{chinaZone(selected)} · {hemisphereOf(selected)}
        </text>
        <text x="12" y="42" fontSize="7.5" fill={SOFT}>
          判读顺序：最热月 → 半球；最冷月 → 热带/亚热带；最冷月与最热月 → 温带/寒带。
        </text>
      </g>
    </svg>
  );
}

function BlindTempStage({
  city,
  answer,
  score,
  total,
}: {
  city: CityClimate;
  answer: string;
  score: number;
  total: number;
}) {
  const L = 70;
  const R = 640;
  const T = 70;
  const B = 320;
  const tempMin = -25;
  const tempMax = 32;
  const x = (index: number): number => L + ((R - L) / 12) * (index + 0.5);
  const y = (value: number): number => B - ((value - tempMin) / (tempMax - tempMin)) * (B - T);
  const points = city.temp.map((value, index) => ({ x: x(index), y: y(value) }));
  const path = points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ');
  const correct = worldZone(city);
  const answered = Boolean(answer);
  const isRight = answer === correct;
  return (
    <svg viewBox="0 0 700 420" className="lv-svg" role="img" aria-label="六城温度带盲测">
      <rect x="0" y="0" width="700" height="420" rx="16" fill={PAPER} />
      <text x="28" y="30" fontSize="16" fill={INK}>
        六城盲测 · 看气温曲线，判温度带
      </text>
      <text x="28" y="48" fontSize="9" fill={SOFT}>
        城市名先遮住。先判断最热月，再看最冷月与最热月，最后选择温度带。
      </text>
      <text x={L} y={T - 18} fontSize="9" fill={SOFT}>
        {answered ? `答案：${city.name}` : '某地 · 12 个月气温曲线'}
      </text>
      <text x={R} y={T - 18} fontSize="9" textAnchor="end" fill={SOFT}>
        得分 {score} / {total}
      </text>
      {[-25, -15, -5, 5, 15, 25].map((value) => (
        <g key={value}>
          <line x1={L} y1={y(value)} x2={R} y2={y(value)} stroke="#e5dbca" strokeWidth="0.6" />
          <text x={L - 10} y={y(value) + 3} fontSize="7.5" textAnchor="end" fill={SOFT}>
            {value}°
          </text>
        </g>
      ))}
      <line x1={L} y1={B} x2={R} y2={B} stroke={INK} strokeWidth="1.2" />
      <line x1={L} y1={T} x2={L} y2={B} stroke={INK} strokeWidth="1.1" />
      {points.map((point, index) => (
        <text key={`month-${index}`} x={point.x} y={B + 16} fontSize="7.5" textAnchor="middle" fill={SOFT}>
          {index + 1}
        </text>
      ))}
      <path d={path} fill="none" stroke={RED} strokeWidth="2.4" strokeLinejoin="round" />
      {points.map((point, index) => (
        <g key={`blind-dot-${index}`}>
          <circle
            cx={point.x}
            cy={point.y}
            r={index === hottestIndex(city) || index === coldestIndex(city) ? 5 : 3.2}
            fill={index === hottestIndex(city) ? RED : index === coldestIndex(city) ? BLUE : '#fffdf6'}
            stroke={index === hottestIndex(city) ? RED : index === coldestIndex(city) ? BLUE : RED}
            strokeWidth="1.2"
          />
          <text x={point.x} y={point.y - 7} fontSize="7.2" textAnchor="middle" fill={SOFT}>
            {city.temp[index].toFixed(0)}°
          </text>
        </g>
      ))}
      <g transform="translate(70, 348)">
        <rect x="0" y="0" width="560" height="48" rx="8" fill="#fffdf6" stroke="#d8cbb5" />
        <text x="12" y="16" fontSize="8.5" fill={INK}>
          线索：最冷月 {Math.min(...city.temp).toFixed(1)}°C · 最热月 {Math.max(...city.temp).toFixed(1)}°C · 年较差 {annualRange(city).toFixed(1)}°C
        </text>
        <text x="12" y="30" fontSize="8" fill={SOFT}>
          最热月出现在 {hottestIndex(city) + 1} 月 → {hemisphereOf(city)}；降水年总量 {totalRain(city)} 毫米。
        </text>
        <text x="12" y="42" fontSize="8" fill={answered ? (isRight ? GREEN : RED) : SOFT}>
          {answered
            ? isRight
              ? `答对了！这是${city.name}，属于${correct}。`
              : `再想想：这是${city.name}，应属于${correct}。`
            : '选择下方按钮作答；3D 剧场会显示城市名，可用来核对。'}
        </text>
      </g>
    </svg>
  );
}

function MiniRainChart({
  city,
  x,
  y,
  width,
  height,
  accent,
  type,
}: {
  city: CityClimate;
  x: number;
  y: number;
  width: number;
  height: number;
  accent: string;
  type?: PrecipType;
}) {
  const total = totalRain(city);
  const max = 320;
  const base = height - 18;
  const step = width / 12;
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="0" y="0" width={width} height={height} rx="10" fill="#fffdf6" stroke="#d8cbb5" />
      <text x="12" y="17" fontSize="10" fill={INK}>
        {city.name}
      </text>
      <text x="12" y="30" fontSize="7.5" fill={SOFT}>
        年降水 {total} mm · 最湿月 {wettestIndex(city) + 1} 月
      </text>
      {type ? (
        <g transform={`translate(${width - 66}, 10)`}>
          <rect x="0" y="0" width="56" height="18" rx="9" fill={type.color} opacity="0.14" />
          <text x="28" y="12" fontSize="7" textAnchor="middle" fill={type.color}>
            {type.name}
          </text>
        </g>
      ) : null}
      <line x1="14" y1={base} x2={width - 14} y2={base} stroke={INK} strokeWidth="0.9" />
      {city.rain.map((value, index) => {
        const barX = 16 + index * step + step * 0.16;
        const barW = step * 0.56;
        const barH = (value / max) * (height - 62);
        return (
          <g key={`${city.key}-mini-${index}`}>
            <rect
              x={barX}
              y={base - barH}
              width={barW}
              height={barH}
              rx="2"
              fill={index === wettestIndex(city) ? accent : BLUE}
              opacity="0.82"
            />
            <text x={barX + barW / 2} y={base + 10} fontSize="6.2" textAnchor="middle" fill={SOFT}>
              {index + 1}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function PrecipStage({
  city,
  compare,
  answer,
  refKey,
  onAnswer,
  onRef,
}: {
  city: CityClimate;
  compare: CityClimate | null;
  answer: string;
  refKey: string;
  onAnswer: (key: string) => void;
  onRef: (key: string) => void;
}) {
  const type = precipType(city);
  const compareType = compare ? precipType(compare) : null;
  const answered = Boolean(answer);
  const seasonSums = [
    city.rain[2] + city.rain[3] + city.rain[4],
    city.rain[5] + city.rain[6] + city.rain[7],
    city.rain[8] + city.rain[9] + city.rain[10],
    city.rain[11] + city.rain[0] + city.rain[1],
  ];
  const total = totalRain(city);
  const seasonNames = ['春', '夏', '秋', '冬'];
  const seasonColors = ['#9cc7a5', '#2b67a3', '#d6a15a', '#8fa9b8'];
  let offset = 0;
  const ref = WORLD_REFS.find((item) => item.key === refKey) ?? WORLD_REFS[0];
  return (
    <>
      <svg viewBox="0 0 700 470" className="lv-svg" role="img" aria-label="以降水季节分配判断雨季类型">
        <rect x="0" y="0" width="700" height="470" rx="16" fill={PAPER} />
        <text x="28" y="30" fontSize="16" fill={INK}>
          以水定型 · 看降水怎样分配到四季
        </text>
        <text x="28" y="48" fontSize="9" fill={SOFT}>
          先看年降水总量，再看夏季、冬季的占比，最后判断雨季类型。
        </text>
        <MiniRainChart city={city} x={24} y={64} width={310} height={150} accent={RED} type={type} />
        {compare ? (
          <MiniRainChart city={compare} x={366} y={64} width={310} height={150} accent="#c9771a" type={compareType ?? undefined} />
        ) : (
          <g transform="translate(366, 64)">
            <rect x="0" y="0" width="310" height="150" rx="10" fill="#fffdf6" stroke="#d8cbb5" strokeDasharray="5 4" />
            <text x="155" y="70" fontSize="9" textAnchor="middle" fill={SOFT}>
              在右侧控制台选择对比城市
            </text>
          </g>
        )}
        <text x="24" y="242" fontSize="9" fill={INK}>
          {city.name}的四季降水占比
        </text>
        <g transform="translate(24, 252)">
          <rect x="0" y="0" width="650" height="22" rx="6" fill="#eee6d7" />
          {seasonSums.map((value, index) => {
            const width = total ? (value / total) * 650 : 0;
            const x = offset;
            offset += width;
            return (
              <g key={seasonNames[index]}>
                <rect x={x} y="0" width={width} height="22" fill={seasonColors[index]} opacity="0.85" />
                <text x={x + width / 2} y="14" fontSize="7.5" textAnchor="middle" fill="#fffdf6">
                  {seasonNames[index]} {Math.round((value / total) * 100)}%
                </text>
              </g>
            );
          })}
        </g>
        <g transform="translate(24, 290)">
          <rect x="0" y="0" width="650" height="88" rx="10" fill="#fffdf6" stroke="#d8cbb5" />
          <text x="12" y="18" fontSize="9" fill={RED}>
            判读结论
          </text>
          <text x="12" y="34" fontSize="8.5" fill={INK}>
            年降水 {total} 毫米；夏季 {Math.round(((city.rain[5] + city.rain[6] + city.rain[7]) / total) * 100)}%，冬季 {Math.round(((city.rain[11] + city.rain[0] + city.rain[1]) / total) * 100)}%。
          </text>
          <text x="12" y="49" fontSize="8" fill={SOFT}>
            {type.name}：{type.note}
          </text>
          <text x="12" y="64" fontSize="8" fill={SOFT}>
            规则：年降水 &lt; 450 mm → 少雨型；夏季占比 ≥ 50% 或暖季 ≥ 55% → 夏雨型；
          </text>
          <text x="12" y="76" fontSize="8" fill={SOFT}>
            冬季占比 ≥ 28% → 冬雨型；年降水 ≥ 1500 mm 且各月都不少 → 全年多雨型。
          </text>
        </g>
        <g transform="translate(24, 390)">
          <rect x="0" y="0" width="650" height="30" rx="8" fill={answered ? (answer === type.key ? '#eef5eb' : '#f9ece9') : '#fffdf6'} stroke={answered ? (answer === type.key ? '#7aa083' : '#d3a09a') : '#d8cbb5'} />
          <text x="12" y="13" fontSize="8.5" fill={answered ? (answer === type.key ? GREEN : RED) : INK}>
            {answered
              ? answer === type.key
                ? `判断正确：${city.name}属于${type.name}。`
                : `再想一想：${city.name}应为${type.name}。`
              : '选一个雨季类型，检验你的判读。'}
          </text>
          <text x="12" y="24" fontSize="7.5" fill={SOFT}>
            世界参考：罗马冬雨、新加坡全年多雨、开罗全年少雨、伦敦全年湿润。
          </text>
        </g>
      </svg>
      <div className="lv-toolbar">
        {PRECIP_TYPES.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`lv-btn${answer === item.key ? ' on' : ''}`}
            onClick={() => onAnswer(item.key)}
          >
            {item.name}
          </button>
        ))}
      </div>
      <div className="cl-ref-row">
        {WORLD_REFS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`cl-ref${refKey === item.key ? ' on' : ''}`}
            onClick={() => onRef(item.key)}
          >
            <span>
              {item.name}
              <em>{item.type}</em>
            </span>
            <svg viewBox="0 0 140 42" aria-hidden="true">
              {item.rain.map((value, index) => {
                const height = (value / 320) * 30;
                return (
                  <rect
                    key={index}
                    x={4 + index * 11}
                    y={38 - height}
                    width="7"
                    height={height}
                    rx="1"
                    fill={item.key === ref.key ? '#b23a38' : '#2b67a3'}
                    opacity="0.8"
                  />
                );
              })}
            </svg>
            <small>{item.note}</small>
          </button>
        ))}
      </div>
    </>
  );
}

interface Phenology {
  label: string;
  leaf: number;
  blossom: number;
  snow: boolean;
  leafColor: string;
  season: number;
}

const phenologyOf = (city: CityClimate, monthIndex: number): Phenology => {
  const temp = city.temp[monthIndex];
  const rain = city.rain[monthIndex];
  const next = city.temp[(monthIndex + 1) % 12];
  const warming = next > temp;
  const cold = Math.min(...city.temp);
  const evergreen = cold >= 10;
  const leafWarm = clamp((temp - 3) / 13, 0, 1);
  const leaf = evergreen ? Math.max(leafWarm, 0.62) : leafWarm;
  const blossom =
    temp >= 10 && temp <= 20 && warming
      ? clamp((temp - 8) / 10, 0, 0.95)
      : 0;
  const snow = temp < 1;
  const leafColor =
    leaf < 0.16
      ? '#7a6a58'
      : !warming && temp < 18
        ? temp < 11
          ? '#c0392b'
          : '#d9802f'
        : warming && temp < 16
          ? '#a8d08a'
          : leaf > 0.75
            ? '#3d7a3a'
            : '#6faa4f';
  const season = temp < 6 ? 0 : temp < 16 ? (warming ? 1 : 3) : 2;
  const label =
    temp < 0
      ? snow && rain > 8
        ? '隆冬：落叶休眠，地面积雪'
        : '隆冬：落叶休眠，天气干冷'
      : temp < 8
        ? warming
          ? '冬末：气温回升，枝条开始返青'
          : '深秋：叶落草枯，准备越冬'
        : evergreen && temp < 20
          ? warming
            ? '冬末春初：常绿枝叶，偶有新芽'
            : '秋冬：常绿不凋，凉意渐深'
          : temp < 14
            ? warming
              ? '早春：抽芽展叶，偶有花开'
              : '晚秋：叶色转黄，凉意渐浓'
            : temp < 20
              ? warming
                ? '仲春：新叶舒展，花开正盛'
                : '初秋：天高气爽，叶色渐黄'
              : temp < 25
                ? warming
                  ? '暮春：绿叶成荫，雨水渐多'
                  : '秋初：枝叶繁茂，暑气未消'
                : rain >= 120
                  ? '盛夏：绿荫浓郁，高温多雨'
                  : '盛夏：绿树浓荫，炎热少雨';
  return { label, leaf, blossom, snow, leafColor, season };
};

function CourtyardStage({
  city,
  month,
  showSunAngle,
  onMonth,
}: {
  city: CityClimate;
  month: number;
  showSunAngle: boolean;
  onMonth: (month: number) => void;
}) {
  const monthIndex = clamp(Math.round(month) - 1, 0, 11);
  const delta = declination(month);
  const altitude = clamp(90 - Math.abs(city.lat - delta), 0, 90);
  const shadowMeters = altitude > 1 ? 1.7 / Math.tan((altitude * Math.PI) / 180) : 30;
  const shadowPx = clamp(shadowMeters * 26, 10, 230);
  const temp = city.temp[monthIndex];
  const rain = city.rain[monthIndex];
  const phenology = phenologyOf(city, monthIndex);
  const { snow, season, leaf, leafColor, blossom } = phenology;
  const sunX = 350 + Math.sin(((month - 6) / 12) * Math.PI * 2) * 32;
  const sunY = 322 - (altitude / 90) * 244;
  const shadowDir = city.lat >= 0 ? -1 : 1;
  return (
    <svg viewBox="0 0 700 420" className="lv-svg" role="img" aria-label="四合院物候与正午太阳高度">
      <defs>
        <linearGradient id="cl-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={SEASON_COLORS[season]} />
          <stop offset="1" stopColor="#f7f2e7" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="700" height="420" rx="16" fill="url(#cl-sky)" />
      <text x="28" y="30" fontSize="16" fill={INK}>
        {city.name}的院子 · {MONTHS[monthIndex]}的物候
      </text>
      <text x="28" y="48" fontSize="9" fill={SOFT}>
        月份改变，正午太阳高度、影子长短、树叶颜色和雨雪都会跟着改变。
      </text>
      <rect x="0" y="330" width="700" height="90" fill="#c9bfae" />
      <rect x="0" y="330" width="700" height="8" fill="#a89e8d" />
      <g>
        <rect x="54" y="236" width="214" height="94" rx="3" fill="#d9d2c3" stroke="#8f8576" strokeWidth="1.1" />
        <path d="M38 238 L161 190 L284 238 Z" fill={snow ? '#eef3f6' : '#5f6b73'} stroke="#4e585f" strokeWidth="1.2" />
        <path d="M38 238 L161 190 L284 238" fill="none" stroke="#3f474d" strokeWidth="2" />
        <rect x="142" y="276" width="38" height="54" fill="#a52a22" stroke="#7d1d17" strokeWidth="1" />
        <rect x="88" y="260" width="28" height="28" fill="#e9dfcf" stroke="#8f8576" />
        <rect x="205" y="260" width="28" height="28" fill="#e9dfcf" stroke="#8f8576" />
        <text x="161" y="204" fontSize="8" textAnchor="middle" fill="#fff8ec">
          正房
        </text>
      </g>
      <g>
        <rect x="288" y="286" width="76" height="44" fill="#d9d2c3" stroke="#8f8576" strokeWidth="0.9" />
        <path d="M280 288 L326 264 L372 288 Z" fill={snow ? '#eef3f6' : '#6a747b'} stroke="#4e585f" strokeWidth="1" />
        <text x="326" y="309" fontSize="7.5" textAnchor="middle" fill={SOFT}>
          厢房
        </text>
      </g>
      <g>
        <rect x="392" y="286" width="76" height="44" fill="#d9d2c3" stroke="#8f8576" strokeWidth="0.9" />
        <path d="M384 288 L430 264 L476 288 Z" fill={snow ? '#eef3f6' : '#6a747b'} stroke="#4e585f" strokeWidth="1" />
        <text x="430" y="309" fontSize="7.5" textAnchor="middle" fill={SOFT}>
          厢房
        </text>
      </g>
      <g>
        <rect x="520" y="292" width="110" height="38" fill="#a8a297" stroke="#81796c" strokeWidth="0.8" />
        <path d="M512 294 L575 270 L638 294 Z" fill={snow ? '#eef3f6' : '#6a747b'} stroke="#4e585f" strokeWidth="1" />
        <text x="575" y="316" fontSize="7.5" textAnchor="middle" fill={SOFT}>
          倒座房
        </text>
      </g>
      <g transform="translate(485, 300)">
        <rect x="-5" y="8" width="10" height="30" rx="2" fill="#5d4631" />
        <path d="M-36 14 Q0 -34 36 14 Q20 30 0 24 Q-20 30 -36 14 Z" fill={leafColor} opacity={0.35 + leaf * 0.65} />
        <circle cx="-20" cy="6" r="16" fill={leafColor} opacity={0.3 + leaf * 0.7} />
        <circle cx="16" cy="2" r="19" fill={leafColor} opacity={0.3 + leaf * 0.7} />
        <circle cx="0" cy="-12" r="17" fill={leafColor} opacity={0.3 + leaf * 0.7} />
        {blossom > 0.1
          ? [[-24, -4], [12, -16], [24, 4], [-6, 12]].map(([x, y], index) => (
              <circle key={index} cx={x} cy={y} r="3" fill="#f6c6d0" opacity={blossom} />
            ))
          : null}
        <text x="0" y="48" fontSize="7.5" textAnchor="middle" fill={SOFT}>
          柿子树
        </text>
      </g>
      <g>
        <rect x="340" y="248" width="7" height="82" fill="#2f261e" />
        <ellipse cx="343" cy="330" rx="10" ry="3" fill="#8f8576" />
        <text x="352" y="246" fontSize="7.5" fill={SOFT}>
          表（1.7 米）
        </text>
      </g>
      <line
        x1="343"
        y1="330"
        x2={343 + shadowDir * shadowPx}
        y2="330"
        stroke={RED}
        strokeWidth="3"
        strokeLinecap="round"
        opacity={showSunAngle ? 0.9 : 0.25}
      />
      <text x={343 + shadowDir * shadowPx * 0.55} y="345" fontSize="7.5" textAnchor="middle" fill={RED}>
        影长 {shadowMeters.toFixed(1)} 米
      </text>
      {showSunAngle ? (
        <>
          <line x1={sunX} y1={sunY} x2="343" y2="250" stroke={GOLD} strokeWidth="1.6" strokeDasharray="6 4" />
          <path d="M70 330 Q350 30 630 330" fill="none" stroke={GOLD} strokeWidth="1" strokeDasharray="4 4" opacity="0.55" />
          <circle cx={sunX} cy={sunY} r="16" fill="#ffe28a" stroke="#e5a13a" strokeWidth="1.5" />
          <circle cx={sunX} cy={sunY} r="24" fill="#fff2c4" opacity="0.34" />
          {Array.from({ length: 8 }, (_, index) => {
            const angle = (index / 8) * Math.PI * 2;
            return (
              <line
                key={index}
                x1={sunX + Math.cos(angle) * 19}
                y1={sunY + Math.sin(angle) * 19}
                x2={sunX + Math.cos(angle) * 25}
                y2={sunY + Math.sin(angle) * 25}
                stroke="#e5a13a"
                strokeWidth="1.4"
              />
            );
          })}
          <path d="M343 330 L403 330" stroke={INK} strokeWidth="0.9" strokeDasharray="3 3" />
          <path d="M343 330 L343 270" stroke={INK} strokeWidth="0.9" strokeDasharray="3 3" />
          <text x={sunX + 28} y={sunY + 4} fontSize="9" fill="#a35f1f">
            正午太阳 {altitude.toFixed(1)}°
          </text>
        </>
      ) : null}
      <g transform="translate(28, 54)">
        <rect x="0" y="0" width="218" height="64" rx="8" fill="#fffdf6" stroke="#d8cbb5" opacity="0.92" />
        <text x="10" y="16" fontSize="8.5" fill={RED}>
          {MONTHS[monthIndex]} · {city.name}
        </text>
        <text x="10" y="29" fontSize="8" fill={INK}>
          气温 {temp.toFixed(1)}°C · 降水 {rain} mm
        </text>
        <text x="10" y="42" fontSize="7.6" fill={SOFT}>
          太阳赤纬 δ = {delta.toFixed(1)}°
        </text>
        <text x="10" y="55" fontSize="7.6" fill={SOFT}>
          正午太阳高度 h = 90° − |{city.lat.toFixed(1)}° − δ|
        </text>
      </g>
      <g transform="translate(28, 128)">
        <rect x="0" y="0" width="218" height="48" rx="8" fill="#fffdf6" stroke="#d8cbb5" opacity="0.92" />
        <text x="10" y="15" fontSize="8" fill={GREEN}>
          物候
        </text>
        <text x="10" y="28" fontSize="7.5" fill={SOFT}>
          {phenology.label}
        </text>
        <text x="10" y="40" fontSize="7.5" fill={SOFT}>
          树叶量 {Math.round(leaf * 100)}% · {snow ? '可能有雪' : rain >= 80 ? '雨水较多' : '降水偏少'}
        </text>
      </g>
      <g transform="translate(470, 54)">
        <rect x="0" y="0" width="202" height="64" rx="8" fill="#fffdf6" stroke="#d8cbb5" opacity="0.92" />
        <text x="10" y="16" fontSize="8.5" fill="#a35f1f">
          正午太阳高度公式
        </text>
        <text x="10" y="30" fontSize="8" fill={INK}>
          h = 90° − |φ − δ|
        </text>
        <text x="10" y="43" fontSize="7.5" fill={SOFT}>
          φ 是当地纬度，δ 是太阳赤纬。
        </text>
        <text x="10" y="55" fontSize="7.5" fill={SOFT}>
          太阳越高，影子越短。
        </text>
      </g>
      {Array.from({ length: 12 }, (_, index) => (
        <g
          key={`month-tick-${index}`}
          transform={`translate(${26 + index * 54}, 372)`}
          style={{ cursor: 'pointer' }}
          onClick={() => onMonth(index + 1)}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') onMonth(index + 1);
          }}
        >
          <rect
            x="0"
            y="0"
            width="46"
            height="27"
            rx="6"
            fill={index === monthIndex ? RED : '#fffdf6'}
            stroke={index === monthIndex ? RED : '#d8cbb5'}
          />
          <text x="23" y="12" fontSize="7.5" textAnchor="middle" fill={index === monthIndex ? '#fff8ec' : INK}>
            {index + 1} 月
          </text>
          <text x="23" y="22" fontSize="6.5" textAnchor="middle" fill={index === monthIndex ? '#fff8ec' : SOFT}>
            {city.temp[index].toFixed(0)}°
          </text>
        </g>
      ))}
    </svg>
  );
}

export default function ClimateLab() {
  const [drawTo, setDrawTo] = useState(12);
  const [zoneMode, setZoneMode] = useState<'scatter' | 'blind'>('scatter');
  const [blindIndex, setBlindIndex] = useState(0);
  const [blindAnswer, setBlindAnswer] = useState('');
  const [blindScore, setBlindScore] = useState(0);
  const [blindTotal, setBlindTotal] = useState(0);
  const [typeAnswer, setTypeAnswer] = useState('');
  const [refKey, setRefKey] = useState('rome');
  const patchRef = useRef<(partial: Record<string, unknown>) => void>(() => undefined);
  const engineRef = useRef<LessonRuntime['engine'] | null>(null);

  const onReset = useCallback(() => {
    setDrawTo(12);
    setZoneMode('scatter');
    setBlindIndex(0);
    setBlindAnswer('');
    setBlindScore(0);
    setBlindTotal(0);
    setTypeAnswer('');
    setRefKey('rome');
  }, []);

  const onPlay = useCallback(() => {
    engineRef.current?.togglePlay?.();
  }, []);

  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: {
      selectedCity: 'beijing',
      compareCity: '',
      month: 7,
      showSunAngle: true,
    },
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    onReset,
    onPlay,
  });
  patchRef.current = runtime.patchExtra;
  engineRef.current = runtime.engine;
  const extra = useMemo(() => readExtra(runtime), [runtime]);
  const city = cityOf(extra.selectedCity);
  const compare = extra.compareCity ? cityOf(extra.compareCity) : null;
  const blindCity = cityOf(BLIND_KEYS[blindIndex % BLIND_KEYS.length]);
  const tempCorrect = worldZone(blindCity);

  useEffect(() => {
    patchRef.current(STEP_DEFAULTS[runtime.state.step] ?? {});
    engineRef.current?.patchState?.({ play: false });
    setTypeAnswer('');
    setZoneMode('scatter');
    setBlindAnswer('');
    setDrawTo(12);
    setRefKey('rome');
    if (runtime.state.step === 3) runtime.engine.setView('sunAngle');
    else runtime.engine.setView('compare');
  }, [runtime.state.step, runtime.state.resetSeq, runtime.engine]);

  useEffect(() => {
    if (runtime.state.step !== 1 || zoneMode !== 'blind') return;
    patchRef.current({ selectedCity: blindCity.key });
  }, [runtime.state.step, zoneMode, blindCity.key]);

  useEffect(() => {
    setTypeAnswer('');
  }, [extra.selectedCity]);

  useEffect(() => {
    if (!runtime.state.play) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const current = engineRef.current;
      const month = current ? numOf(current.state, 'month', 7) : 7;
      const next = month >= 12 ? 1 : month + 1;
      engineRef.current?.patchState?.({ month: next });
    }, 2200);
    return () => window.clearInterval(timer);
  }, [runtime.state.play]);

  const patch = runtime.patchExtra;
  const typeAnswered = Boolean(typeAnswer);

  const stage = (() => {
    if (runtime.state.step === 0) {
      return (
        <div className="lv-stage cl-stage">
          <FullClimateChart
            city={city}
            compare={compare}
            month={extra.month}
            drawTo={drawTo}
            onMonth={(month) => patch({ month })}
          />
          <div className="lv-toolbar">
            <button
              type="button"
              className="lv-btn"
              onClick={() => setDrawTo((value) => (value >= 12 ? 0 : Math.min(12, value + 1)))}
            >
              {drawTo >= 12 ? '重新描图' : '描下一个月'}
            </button>
            <span className="lv-chip">已描 {drawTo} / 12 个月</span>
          </div>
        </div>
      );
    }
    if (runtime.state.step === 1) {
      if (zoneMode === 'blind') {
        return (
          <div className="lv-stage cl-stage">
            <BlindTempStage
              city={blindCity}
              answer={blindAnswer}
              score={blindScore}
              total={blindTotal}
            />
            <div className="lv-toolbar">
              {['热带', '亚热带', '温带', '寒带'].map((zone) => (
                <button
                  key={zone}
                  type="button"
                  className={`lv-btn${blindAnswer === zone ? ' on' : ''}`}
                  onClick={() => {
                    if (blindAnswer) return;
                    setBlindAnswer(zone);
                    setBlindTotal((value) => value + 1);
                    if (zone === tempCorrect) setBlindScore((value) => value + 1);
                  }}
                >
                  {zone}
                </button>
              ))}
              <button
                type="button"
                className="lv-btn"
                onClick={() => {
                  setBlindIndex((value) => (value + 1) % BLIND_KEYS.length);
                  setBlindAnswer('');
                }}
              >
                下一题
              </button>
            </div>
          </div>
        );
      }
      return (
        <div className="lv-stage cl-stage">
          <TempScatterStage
            selected={city}
            onSelect={(key) => patch({ selectedCity: key })}
          />
        </div>
      );
    }
    if (runtime.state.step === 2) {
      return (
        <div className="lv-stage cl-stage">
          <PrecipStage
            city={city}
            compare={compare}
            answer={typeAnswer}
            refKey={refKey}
            onAnswer={(key) => {
              if (typeAnswered) return;
              setTypeAnswer(key);
            }}
            onRef={setRefKey}
          />
        </div>
      );
    }
    return (
      <div className="lv-stage cl-stage">
        <CourtyardStage
          city={city}
          month={extra.month}
          showSunAngle={extra.showSunAngle}
          onMonth={(month) => patch({ month })}
        />
      </div>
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
            '气候图用左轴读气温、右轴读降水：红色折线是各月平均气温，蓝色柱子是各月降水量。',
            '最热月出现在 7–8 月多为北半球；最冷月高于 18°C 为热带，0–18°C 为亚热带，低于 0°C 且最热月高于 10°C 为温带。',
            '年降水量、夏季占比和冬季占比共同决定雨季类型；北京是夏雨型，罗马是冬雨型，新加坡全年多雨。',
            '正午太阳高度 h = 90° − |φ − δ|。太阳越高，表的影子越短；月份变化也带来抽芽、绿荫、红叶和冬雪。',
          ][runtime.state.step]
        }
      />
      <div className="n-body">
        {runtime.state.step === 0 ? (
          <ControlSection title="本步操作" note="读双轴图，找冷热与干湿">
            <PresetPills
              items={CITY_KEYS.map((key) => ({ key, label: CITIES[key].name }))}
              active={city.key}
              onSelect={(key) => patch({ selectedCity: key })}
            />
            <PresetPills
              items={[{ key: '', label: '不对比' }, ...CITY_KEYS.filter((key) => key !== city.key).map((key) => ({ key, label: CITIES[key].name }))]}
              active={extra.compareCity}
              onSelect={(key) => patch({ compareCity: key })}
            />
            <TickSlider
              label="查看月份"
              value={Math.round(extra.month)}
              min={1}
              max={12}
              step={1}
              unit=" 月"
              onChange={(value) => patch({ month: value })}
            />
            <ToggleSwitch
              checked={Boolean(runtime.state.play)}
              onChange={() => runtime.engine.togglePlay?.()}
              label="自动逐月巡览"
              hint="2D 图和 3D 气候柱同步换月"
            />
          </ControlSection>
        ) : null}
        {runtime.state.step === 1 ? (
          <ControlSection title="本步操作" note="以温定球、定带">
            <PresetPills
              items={[
                { key: 'scatter', label: '读图散点' },
                { key: 'blind', label: '六城盲测' },
              ]}
              active={zoneMode}
              onSelect={(key) => {
                const mode = key === 'blind' ? 'blind' : 'scatter';
                setZoneMode(mode);
                setBlindAnswer('');
                if (mode === 'blind') patch({ selectedCity: blindCity.key });
              }}
            />
            <PresetPills
              items={CITY_KEYS.map((key) => ({ key, label: CITIES[key].name }))}
              active={city.key}
              onSelect={(key) => {
                setZoneMode('scatter');
                patch({ selectedCity: key });
              }}
            />
            <p className="cl-note">
              盲测共 6 城；每答一题点“下一题”，分数会累加。温度带判据写在教材知识点里。
            </p>
          </ControlSection>
        ) : null}
        {runtime.state.step === 2 ? (
          <ControlSection title="本步操作" note="以水定型，比较雨热">
            <PresetPills
              items={CITY_KEYS.map((key) => ({ key, label: CITIES[key].name }))}
              active={city.key}
              onSelect={(key) => {
                setTypeAnswer('');
                patch({ selectedCity: key });
              }}
            />
            <PresetPills
              items={[{ key: '', label: '不对比' }, ...CITY_KEYS.filter((key) => key !== city.key).map((key) => ({ key, label: CITIES[key].name }))]}
              active={extra.compareCity}
              onSelect={(key) => patch({ compareCity: key })}
            />
            <TickSlider
              label="查看月份"
              value={Math.round(extra.month)}
              min={1}
              max={12}
              step={1}
              unit=" 月"
              onChange={(value) => patch({ month: value })}
            />
            <p className="cl-note">
              判定规则：年降水 &lt; 450 mm 为少雨型；夏季占比 ≥ 50% 或暖季 ≥ 55% 为夏雨型；冬季占比 ≥ 28% 为冬雨型；全年丰沛且各月都不少为全年多雨型。
            </p>
          </ControlSection>
        ) : null}
        {runtime.state.step === 3 ? (
          <ControlSection title="本步操作" note="换城市与月份，看太阳和物候">
            <PresetPills
              items={CITY_KEYS.map((key) => ({ key, label: CITIES[key].name }))}
              active={city.key}
              onSelect={(key) => patch({ selectedCity: key })}
            />
            <TickSlider
              label="月份"
              value={Math.round(extra.month)}
              min={1}
              max={12}
              step={1}
              unit=" 月"
              onChange={(value) => patch({ month: value })}
            />
            <ToggleSwitch
              checked={extra.showSunAngle}
              onChange={(checked) => patch({ showSunAngle: checked })}
              label="显示太阳光路和角度"
              hint="关闭后只看院子和影子"
            />
            <ToggleSwitch
              checked={Boolean(runtime.state.play)}
              onChange={() => runtime.engine.togglePlay?.()}
              label="自动走完一年"
              hint="2D 与 3D 同步换月"
            />
          </ControlSection>
        ) : null}
        <div className="n-readouts">
          {runtime.state.step === 0 ? (
            <>
              <Readout label="当前城市" value={city.name} tone="red" />
              <Readout label="年降水量" value={totalRain(city)} unit="mm" tone="blue" />
              <Readout label="年较差" value={annualRange(city).toFixed(1)} unit="°C" tone="amber" />
            </>
          ) : null}
          {runtime.state.step === 1 ? (
            <>
              <Readout label="世界温度带" value={worldZone(city)} tone="red" />
              <Readout label="中国温度带" value={chinaZone(city)} tone="amber" />
              <Readout label="盲测得分" value={`${blindScore} / ${blindTotal}`} tone="blue" />
            </>
          ) : null}
          {runtime.state.step === 2 ? (
            <>
              <Readout label="雨季类型" value={precipType(city).name} tone="red" />
              <Readout label="夏季占比" value={Math.round(((city.rain[5] + city.rain[6] + city.rain[7]) / totalRain(city)) * 100)} unit="%" tone="blue" />
              <Readout label="年降水" value={totalRain(city)} unit="mm" tone="amber" />
            </>
          ) : null}
          {runtime.state.step === 3 ? (
            <>
              <Readout label="正午太阳高度" value={(90 - Math.abs(city.lat - declination(extra.month))).toFixed(1)} unit="°" tone="amber" />
              <Readout
                label="影长"
                value={(
                  1.7 / Math.max(0.017, Math.tan(clamp(90 - Math.abs(city.lat - declination(extra.month)), 1, 90) * Math.PI / 180))
                ).toFixed(1)}
                unit="m"
                tone="red"
              />
              <Readout label="物候" value={phenologyOf(city, clamp(Math.round(extra.month) - 1, 0, 11)).label.split('：')[0]} tone="green" />
            </>
          ) : null}
        </div>
        <LessonPoints page={page} step={runtime.state.step} />
        <LessonThink
          page={page}
          note="读气候图先看坐标和单位，再看极值与季节分配；判断气候类型时，温度带和雨季类型要分别判断，不能只看年降水量。"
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
      zoomTitle="双轴气候图、温度带、雨季类型与四合院 · 实时矢量放大"
    />
  );
}
