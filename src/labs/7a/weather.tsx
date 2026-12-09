import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoEquirectangular, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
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
import './weather.css';

const page = pageBySlug.get('weather')!;

const STEPS = ['天气和气候', '18 种天气符号', '卫星云图和城市预报', '风向、风力和空气质量'] as const;

const VIEWS: TheaterViewOption[] = [
  ['wind', '看风向标', '风'],
  ['tilt', '斜看气象站', '斜看'],
  ['top', '俯看观测站', '俯看'],
];

const INK = '#2f261e';
const SOFT = '#6f6150';
const PAPER = '#fbf7ec';
const RED = '#b23a38';
const GOLD = '#c98a2e';
const BLUE = '#2b67a3';
const GREEN = '#3d7a4f';

interface SymbolDef {
  key: string;
  name: string;
}

const SYMBOLS: readonly SymbolDef[] = [
  { key: 'sun', name: '晴' },
  { key: 'cloudy', name: '多云' },
  { key: 'overcast', name: '阴' },
  { key: 'shower', name: '阵雨' },
  { key: 'thunder', name: '雷阵雨' },
  { key: 'hail', name: '雷阵雨伴冰雹' },
  { key: 'sleet', name: '雨夹雪' },
  { key: 'rain1', name: '小雨' },
  { key: 'rain2', name: '中雨' },
  { key: 'rain3', name: '大雨' },
  { key: 'rain4', name: '暴雨' },
  { key: 'snowshower', name: '阵雪' },
  { key: 'snow1', name: '小雪' },
  { key: 'snow2', name: '中雪' },
  { key: 'snow3', name: '大雪' },
  { key: 'fog', name: '雾' },
  { key: 'haze', name: '霾' },
  { key: 'dust', name: '沙尘暴' },
];

const symbolName = (key: string): string => SYMBOLS.find((item) => item.key === key)?.name ?? key;

const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
const landFeature = feature(topology, topology.objects.land) as unknown as GeoPermissibleObjects;

const satProjection = geoEquirectangular().fitExtent(
  [
    [30, 24],
    [650, 336],
  ],
  {
    type: 'Polygon',
    coordinates: [
      [
        [55, 5],
        [155, 5],
        [155, 62],
        [55, 62],
        [55, 5],
      ],
    ],
  } as GeoPermissibleObjects,
);
const satPath = geoPath(satProjection);
const satLand = satPath(landFeature) ?? '';
const projectSat = (lon: number, lat: number): readonly [number, number] => {
  const point = satProjection([lon, lat]);
  return point ? [point[0], point[1]] : [0, 0];
};

interface CityDef {
  name: string;
  lon: number;
  lat: number;
  temp: number;
  rain: number;
  aqi: number;
  symbol: string;
  wind: string;
  todayHigh: number;
  todayLow: number;
  todayRain: number;
}

const CITIES: readonly CityDef[] = [
  { name: '北京', lon: 116.4, lat: 39.9, temp: 12.9, rain: 572, aqi: 58, symbol: 'cloudy', wind: '西北风 3 级', todayHigh: 24, todayLow: 12, todayRain: 20 },
  { name: '上海', lon: 121.5, lat: 31.2, temp: 16.6, rain: 1170, aqi: 42, symbol: 'shower', wind: '东南风 2 级', todayHigh: 26, todayLow: 18, todayRain: 60 },
  { name: '广州', lon: 113.3, lat: 23.1, temp: 22.3, rain: 1736, aqi: 35, symbol: 'thunder', wind: '南风 3 级', todayHigh: 30, todayLow: 23, todayRain: 75 },
  { name: '成都', lon: 104.1, lat: 30.7, temp: 16.4, rain: 918, aqi: 67, symbol: 'overcast', wind: '东北风 1 级', todayHigh: 25, todayLow: 17, todayRain: 30 },
  { name: '西安', lon: 108.9, lat: 34.3, temp: 14.6, rain: 573, aqi: 82, symbol: 'haze', wind: '东风 2 级', todayHigh: 23, todayLow: 11, todayRain: 10 },
  { name: '哈尔滨', lon: 126.6, lat: 45.8, temp: 4.9, rain: 530, aqi: 46, symbol: 'snow1', wind: '西北风 4 级', todayHigh: 8, todayLow: -2, todayRain: 40 },
  { name: '乌鲁木齐', lon: 87.6, lat: 43.8, temp: 7.3, rain: 294, aqi: 73, symbol: 'sun', wind: '西风 3 级', todayHigh: 26, todayLow: 14, todayRain: 5 },
  { name: '东京', lon: 139.7, lat: 35.7, temp: 15.4, rain: 1530, aqi: 28, symbol: 'rain1', wind: '东南风 2 级', todayHigh: 19, todayLow: 13, todayRain: 70 },
];

const CLOUD_SWIRLS = [
  { x: 188, y: 150, rx: 96, ry: 30, rot: -14, opacity: 0.52 },
  { x: 300, y: 116, rx: 74, ry: 26, rot: 8, opacity: 0.42 },
  { x: 420, y: 176, rx: 112, ry: 34, rot: 20, opacity: 0.5 },
  { x: 520, y: 108, rx: 66, ry: 22, rot: -8, opacity: 0.38 },
  { x: 116, y: 214, rx: 68, ry: 22, rot: 12, opacity: 0.34 },
  { x: 374, y: 250, rx: 92, ry: 24, rot: -18, opacity: 0.3 },
];

const WEATHER_STATEMENTS: readonly { text: string; answer: 'weather' | 'climate' }[] = [
  { text: '今天午后有雷阵雨', answer: 'weather' },
  { text: '北京夏季高温多雨', answer: 'climate' },
  { text: '明天大风降温', answer: 'weather' },
  { text: '昆明四季如春', answer: 'climate' },
  { text: '昨夜气温降到 3°C', answer: 'weather' },
  { text: '撒哈拉终年炎热干燥', answer: 'climate' },
];

const BEAUFORT: readonly { name: string; speed: string }[] = [
  { name: '无风', speed: '< 1 km/h' },
  { name: '软风', speed: '1–5 km/h' },
  { name: '轻风', speed: '6–11 km/h' },
  { name: '微风', speed: '12–19 km/h' },
  { name: '和风', speed: '20–28 km/h' },
  { name: '清劲风', speed: '29–38 km/h' },
  { name: '强风', speed: '39–49 km/h' },
  { name: '疾风', speed: '50–61 km/h' },
  { name: '大风', speed: '62–74 km/h' },
  { name: '烈风', speed: '75–88 km/h' },
  { name: '狂风', speed: '89–102 km/h' },
  { name: '暴风', speed: '103–117 km/h' },
  { name: '飓风', speed: '≥ 118 km/h' },
];

const DIRS = ['北', '北东北', '东北', '东东北', '东', '东东南', '东南', '南东南', '南', '南西南', '西南', '西西南', '西', '西西北', '西北', '北西北'];

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { sceneMode: 'station', symbolA: 'sun', symbolB: 'cloudy', selectedDevice: 'board' },
  1: { sceneMode: 'station', symbolA: 'rain2', symbolB: 'fog', selectedDevice: 'board' },
  2: { sceneMode: 'satGlobe', cloudLayer: 4, selectedCity: '北京', selectedDevice: '' },
  3: { sceneMode: 'station', windDir: 315, windLevel: 6, selectedDevice: 'wind' },
};

interface WeatherExtra {
  sceneMode: string;
  symbolA: string;
  symbolB: string;
  windDir: number;
  windLevel: number;
  cloudLayer: number;
  selectedCity: string;
  selectedDevice: string;
}

const readExtra = (runtime: LessonRuntime): WeatherExtra => ({
  sceneMode: strOf(runtime.state, 'sceneMode', 'station'),
  symbolA: strOf(runtime.state, 'symbolA', 'sun'),
  symbolB: strOf(runtime.state, 'symbolB', 'cloudy'),
  windDir: numOf(runtime.state, 'windDir', 315),
  windLevel: numOf(runtime.state, 'windLevel', 4),
  cloudLayer: numOf(runtime.state, 'cloudLayer', 4),
  selectedCity: strOf(runtime.state, 'selectedCity', '北京'),
  selectedDevice: strOf(runtime.state, 'selectedDevice', ''),
});

const LEGENDS: Record<number, readonly [string, string, 'line' | 'dot' | 'fill'][]> = {
  0: [
    ['短时间', '#b23a38', 'line'],
    ['多年平均', '#2b67a3', 'line'],
    ['天气符号', '#c98a2e', 'dot'],
  ],
  1: [
    ['选中符号 A', '#b23a38', 'fill'],
    ['选中符号 B', '#c98a2e', 'fill'],
    ['组合播报', '#2f261e', 'line'],
  ],
  2: [
    ['陆地', '#9dbb8a', 'fill'],
    ['云区', '#fffdf6', 'fill'],
    ['城市', '#b23a38', 'dot'],
  ],
  3: [
    ['风的来向', '#b23a38', 'line'],
    ['风力等级', '#2b67a3', 'line'],
    ['空气质量', '#3d7a4f', 'line'],
  ],
};

function SymbolGlyph({ symbol }: { symbol: string }) {
  const blue = BLUE;
  switch (symbol) {
    case 'sun':
      return (
        <g>
          <circle cx="20" cy="20" r="8.2" fill={GOLD} stroke={INK} strokeWidth="1.2" />
          {Array.from({ length: 10 }, (_, index) => {
            const angle = (index / 10) * Math.PI * 2;
            return (
              <line
                key={index}
                x1={20 + Math.cos(angle) * 11}
                y1={20 + Math.sin(angle) * 11}
                x2={20 + Math.cos(angle) * 15}
                y2={20 + Math.sin(angle) * 15}
                stroke={GOLD}
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            );
          })}
        </g>
      );
    case 'cloudy':
      return (
        <g>
          <path d="M8 25 Q4 25 5 20 Q6 15 11 16 Q13 9 21 10 Q28 10 29 17 Q35 17 35 22 Q35 26 30 26 L10 26 Z" fill="#f6f2ea" stroke={INK} strokeWidth="1.2" />
          <circle cx="28" cy="12" r="4.2" fill={GOLD} stroke={INK} strokeWidth="0.9" />
        </g>
      );
    case 'overcast':
      return (
        <g>
          <path d="M6 24 Q2 24 3 19 Q4 14 9 15 Q11 8 19 9 Q26 9 27 16 Q34 16 34 21 Q34 26 29 26 L8 26 Z" fill="#c9c0b0" stroke={INK} strokeWidth="1.2" />
        </g>
      );
    case 'shower':
      return (
        <g>
          <circle cx="28" cy="10" r="4.6" fill={GOLD} stroke={INK} strokeWidth="0.8" />
          <path d="M6 23 Q2 23 3 18 Q4 13 9 14 Q11 7 19 8 Q26 8 27 15 Q33 15 33 20 Q33 25 28 25 L8 25 Z" fill="#f6f2ea" stroke={INK} strokeWidth="1.1" />
          {[12, 20, 28].map((x) => (
            <line key={x} x1={x} y1="28" x2={x - 2} y2="34" stroke={blue} strokeWidth="1.7" strokeLinecap="round" />
          ))}
        </g>
      );
    case 'thunder':
      return (
        <g>
          <path d="M6 23 Q2 23 3 18 Q4 13 9 14 Q11 7 19 8 Q26 8 27 15 Q33 15 33 20 Q33 25 28 25 L8 25 Z" fill="#b9b0a3" stroke={INK} strokeWidth="1.1" />
          <path d="M20 26 L14 34 L19 34 L16 39 L25 30 L20 30 Z" fill={GOLD} stroke={INK} strokeWidth="0.8" />
        </g>
      );
    case 'hail':
      return (
        <g>
          <path d="M6 22 Q2 22 3 17 Q4 12 9 13 Q11 6 19 7 Q26 7 27 14 Q33 14 33 19 Q33 24 28 24 L8 24 Z" fill="#b9b0a3" stroke={INK} strokeWidth="1.1" />
          {[12, 20, 28].map((x) => (
            <circle key={x} cx={x} cy="31" r="2.3" fill="#fffdf6" stroke={INK} strokeWidth="0.7" />
          ))}
        </g>
      );
    case 'sleet':
      return (
        <g>
          <path d="M6 22 Q2 22 3 17 Q4 12 9 13 Q11 6 19 7 Q26 7 27 14 Q33 14 33 19 Q33 24 28 24 L8 24 Z" fill="#f6f2ea" stroke={INK} strokeWidth="1.1" />
          <line x1="13" y1="28" x2="11" y2="34" stroke={blue} strokeWidth="1.7" strokeLinecap="round" />
          <g stroke={blue} strokeWidth="1.2">
            <line x1="23" y1="31" x2="29" y2="31" />
            <line x1="26" y1="28" x2="26" y2="34" />
            <line x1="24" y1="29" x2="28" y2="33" />
            <line x1="28" y1="29" x2="24" y2="33" />
          </g>
        </g>
      );
    case 'rain1':
    case 'rain2':
    case 'rain3':
    case 'rain4': {
      const count = symbol === 'rain1' ? 1 : symbol === 'rain2' ? 2 : symbol === 'rain3' ? 3 : 4;
      return (
        <g>
          <path d="M6 21 Q2 21 3 16 Q4 11 9 12 Q11 5 19 6 Q26 6 27 13 Q33 13 33 18 Q33 23 28 23 L8 23 Z" fill="#b9b0a3" stroke={INK} strokeWidth="1.1" />
          {Array.from({ length: count * 3 }, (_, index) => {
            const x = 9 + (index % 3) * 8 + Math.floor(index / 3) * 3;
            const y = 27 + Math.floor(index / 3) * 3;
            return <line key={index} x1={x} y1={y} x2={x - 2} y2={y + 5} stroke={blue} strokeWidth="1.6" strokeLinecap="round" />;
          })}
        </g>
      );
    }
    case 'snowshower':
    case 'snow1':
    case 'snow2':
    case 'snow3': {
      const count = symbol === 'snowshower' ? 1 : symbol === 'snow1' ? 1 : symbol === 'snow2' ? 2 : 3;
      return (
        <g>
          {symbol === 'snowshower' ? (
            <path d="M6 20 Q2 20 3 15 Q4 10 9 11 Q11 4 19 5 Q26 5 27 12 Q33 12 33 17 Q33 22 28 22 L8 22 Z" fill="#f6f2ea" stroke={INK} strokeWidth="1.1" />
          ) : null}
          {Array.from({ length: count }, (_, index) => {
            const cx = 14 + index * 12;
            const cy = symbol === 'snowshower' ? 31 : 20;
            return (
              <g key={index} stroke={blue} strokeWidth="1.2" strokeLinecap="round">
                <line x1={cx - 4} y1={cy} x2={cx + 4} y2={cy} />
                <line x1={cx} y1={cy - 4} x2={cx} y2={cy + 4} />
                <line x1={cx - 3} y1={cy - 3} x2={cx + 3} y2={cy + 3} />
                <line x1={cx + 3} y1={cy - 3} x2={cx - 3} y2={cy + 3} />
              </g>
            );
          })}
        </g>
      );
    }
    case 'fog':
      return (
        <g stroke={SOFT} strokeWidth="2.2" strokeLinecap="round">
          <line x1="8" y1="15" x2="32" y2="15" />
          <line x1="6" y1="21" x2="34" y2="21" />
          <line x1="10" y1="27" x2="30" y2="27" />
        </g>
      );
    case 'haze':
      return (
        <g fill="none" stroke="#8a6a3a" strokeWidth="2.4" strokeLinecap="round">
          <path d="M8 20 Q8 13 14 13 Q20 13 20 20 Q20 27 26 27 Q32 27 32 20 Q32 13 26 13 Q20 13 20 20 Q20 27 14 27 Q8 27 8 20 Z" />
        </g>
      );
    case 'dust':
      return (
        <g fill="none" stroke="#9a6a2e" strokeWidth="2.4" strokeLinecap="round">
          <path d="M10 12 Q22 4 30 12 Q24 16 16 16 Q10 16 10 22 Q10 30 20 30 Q28 30 30 24" />
          <path d="M26 7 L31 11 L26 15" />
          <line x1="7" y1="24" x2="14" y2="24" />
        </g>
      );
    default:
      return <circle cx="20" cy="20" r="8" fill="none" stroke={INK} />;
  }
}

function SymbolAtlas({
  extra,
  patch,
  picking,
  setPicking,
}: {
  extra: WeatherExtra;
  patch: (partial: Record<string, unknown>) => void;
  picking: 'A' | 'B';
  setPicking: (value: 'A' | 'B') => void;
}) {
  const cellW = 106;
  const cellH = 92;
  return (
    <div className="lv-stage wx-stage">
      <svg viewBox="0 0 680 330" className="lv-svg" role="img" aria-label="常用天气符号图鉴">
        <rect x="0" y="0" width="680" height="330" rx="14" fill={PAPER} />
        <text x="26" y="24" fontSize="12" fill={INK}>
          常用天气符号 · 点一个符号，把它放进播报
        </text>
        <g transform="translate(20, 34)">
          {SYMBOLS.map((symbol, index) => {
            const col = index % 6;
            const row = Math.floor(index / 6);
            const x = col * cellW;
            const y = row * cellH;
            const activeA = extra.symbolA === symbol.key;
            const activeB = extra.symbolB === symbol.key;
            const choose = () => patch(picking === 'A' ? { symbolA: symbol.key } : { symbolB: symbol.key });
            return (
              <g
                key={symbol.key}
                transform={`translate(${x}, ${y})`}
                style={{ cursor: 'pointer' }}
                onClick={choose}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') choose();
                }}
              >
                <rect
                  x="4"
                  y="4"
                  width={cellW - 8}
                  height={cellH - 8}
                  rx="9"
                  fill={activeA ? '#f7e2dc' : activeB ? '#f7edd8' : '#fffdf6'}
                  stroke={activeA ? RED : activeB ? GOLD : '#d8cbb8'}
                  strokeWidth={activeA || activeB ? 1.8 : 0.8}
                />
                <g transform="translate(30, 14) scale(1.05)">
                  <SymbolGlyph symbol={symbol.key} />
                </g>
                <text x="53" y="72" fontSize="9" textAnchor="middle" fill={INK}>
                  {symbol.name}
                </text>
                {activeA ? (
                  <circle cx="14" cy="14" r="7" fill={RED} />
                ) : activeB ? (
                  <circle cx="14" cy="14" r="7" fill={GOLD} />
                ) : null}
                {activeA || activeB ? (
                  <text x="14" y="17" fontSize="8" textAnchor="middle" fill="#fffdf6">
                    {activeA ? 'A' : 'B'}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>
        <g transform="translate(20, 314)">
          <rect x="0" y="-16" width="640" height="24" rx="6" fill="#fffdf6" stroke="#d8cbb8" />
          <text x="10" y="0" fontSize="9" fill={SOFT}>
            播报：
          </text>
          <text x="48" y="0" fontSize="11" fill={RED}>
            {extra.symbolA === extra.symbolB
              ? symbolName(extra.symbolA)
              : `${symbolName(extra.symbolA)}转${symbolName(extra.symbolB)}`}
          </text>
          <text x="470" y="0" fontSize="8" fill={SOFT}>
            当前选择：{picking === 'A' ? '符号 A' : '符号 B'}
          </text>
        </g>
      </svg>
      <div className="lv-toolbar">
        <button type="button" className={`lv-btn${picking === 'A' ? ' on' : ''}`} onClick={() => setPicking('A')}>
          选符号 A
        </button>
        <button type="button" className={`lv-btn${picking === 'B' ? ' on' : ''}`} onClick={() => setPicking('B')}>
          选符号 B
        </button>
        <button type="button" className="lv-btn" onClick={() => patch({ symbolA: 'sun', symbolB: 'cloudy' })}>
          晴转多云
        </button>
        <button type="button" className="lv-btn" onClick={() => patch({ symbolA: 'rain1', symbolB: 'rain2' })}>
          小雨转中雨
        </button>
      </div>
    </div>
  );
}

function ClimateCompare({
  picked,
  onPick,
}: {
  picked: Record<number, 'weather' | 'climate'>;
  onPick: (index: number, value: 'weather' | 'climate') => void;
}) {
  const daily = [8, 7, 7, 7, 8, 9, 11, 13, 16, 19, 22, 24, 25, 26, 26, 25, 24, 22, 20, 18, 16, 14, 12, 10];
  const monthlyTemp = [-3.1, -0.3, 6.3, 14.5, 20.3, 24.5, 26.2, 24.9, 20.0, 13.1, 4.7, -1.2];
  const monthlyRain = [3, 5, 10, 22, 36, 72, 182, 160, 50, 22, 7, 3];
  return (
    <div className="lv-stage wx-stage">
      <svg viewBox="0 0 680 250" className="lv-svg" role="img" aria-label="天气与气候对比">
        <rect x="0" y="0" width="680" height="250" rx="14" fill={PAPER} />
        <line x1="340" y1="16" x2="340" y2="234" stroke="#d8cbb8" strokeDasharray="5 5" />
        <text x="26" y="28" fontSize="13" fill={RED}>
          天气 · 短时间、会变化
        </text>
        <text x="26" y="46" fontSize="9" fill={SOFT}>
          今天午后到夜间，晴转雷阵雨
        </text>
        <g transform="translate(28, 60)">
          <rect x="0" y="0" width="280" height="150" rx="10" fill="#fffdf6" stroke="#e0d4c2" />
          <circle cx="48" cy="42" r="15" fill={GOLD} stroke={INK} strokeWidth="1.2" />
          <path d="M100 44 Q92 44 94 36 Q96 28 105 30 Q109 20 121 22 Q133 22 135 33 Q145 33 145 40 Q145 46 137 46 Z" fill="#f6f2ea" stroke={INK} strokeWidth="1.1" />
          {[0, 1, 2].map((index) => (
            <line key={index} x1={104 + index * 12} y1="54" x2={100 + index * 12} y2="64" stroke={BLUE} strokeWidth="2" strokeLinecap="round" />
          ))}
          <text x="196" y="34" fontSize="24" fill={INK}>
            26°C
          </text>
          <text x="196" y="50" fontSize="8" fill={SOFT}>
            今天 14:00
          </text>
          <text x="16" y="92" fontSize="9" fill={SOFT}>
            24 小时气温（°C）
          </text>
          {daily.map((value, index) => (
            <circle key={index} cx={10 + index * 10.8} cy={142 - (value - 6) * 3.2} r="1.8" fill={RED} />
          ))}
          <polyline
            points={daily.map((value, index) => `${10 + index * 10.8},${142 - (value - 6) * 3.2}`).join(' ')}
            fill="none"
            stroke={RED}
            strokeWidth="1.8"
          />
          <line x1="16" y1="146" x2="264" y2="146" stroke={SOFT} strokeWidth="0.7" />
        </g>
        <text x="362" y="28" fontSize="13" fill={BLUE}>
          气候 · 多年平均、比较稳定
        </text>
        <text x="362" y="46" fontSize="9" fill={SOFT}>
          北京：冬冷夏热，雨热同期
        </text>
        <g transform="translate(364, 60)">
          <rect x="0" y="0" width="288" height="150" rx="10" fill="#fffdf6" stroke="#e0d4c2" />
          {monthlyRain.map((value, index) => {
            const h = (value / 182) * 66;
            return <rect key={index} x={20 + index * 21} y={112 - h} width="10" height={h} rx="2" fill={BLUE} opacity="0.75" />;
          })}
          <polyline
            points={monthlyTemp.map((value, index) => `${25 + index * 21},${92 - value * 1.3}`).join(' ')}
            fill="none"
            stroke={RED}
            strokeWidth="1.8"
          />
          {monthlyTemp.map((value, index) => (
            <circle key={index} cx={25 + index * 21} cy={92 - value * 1.3} r="2.1" fill={RED} />
          ))}
          <line x1="16" y1="114" x2="272" y2="114" stroke={SOFT} strokeWidth="0.7" />
          <text x="16" y="132" fontSize="8" fill={SOFT}>
            1 月 — 12 月 · 年降水约 572 mm
          </text>
        </g>
      </svg>
      <div className="wx-sort">
        {WEATHER_STATEMENTS.map((statement, index) => {
          const choice = picked[index];
          const ok = choice === statement.answer;
          return (
            <div key={statement.text} className={`wx-sort-row${choice ? (ok ? ' ok' : ' no') : ''}`}>
              <span>{statement.text}</span>
              <button type="button" className={choice === 'weather' ? 'on' : undefined} onClick={() => onPick(index, 'weather')}>
                天气
              </button>
              <button type="button" className={choice === 'climate' ? 'on' : undefined} onClick={() => onPick(index, 'climate')}>
                气候
              </button>
              {choice ? <em>{ok ? '对' : '再想想'}</em> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SatelliteStage({
  extra,
  patch,
}: {
  extra: WeatherExtra;
  patch: (partial: Record<string, unknown>) => void;
}) {
  const city = CITIES.find((item) => item.name === extra.selectedCity) ?? CITIES[0];
  return (
    <div className="lv-stage wx-stage">
      <svg viewBox="0 0 680 380" className="lv-svg" role="img" aria-label="卫星云图与城市天气">
        <defs>
          <linearGradient id="wx-sea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#b7d4e2" />
            <stop offset="1" stopColor="#8fb6c9" />
          </linearGradient>
          <clipPath id="wx-clip">
            <rect x="24" y="22" width="632" height="320" rx="12" />
          </clipPath>
        </defs>
        <rect x="0" y="0" width="680" height="380" rx="14" fill={PAPER} />
        <g clipPath="url(#wx-clip)">
          <rect x="24" y="22" width="632" height="320" fill="url(#wx-sea)" />
          <path d={satLand} fill="#9dbb8a" stroke="#5f7452" strokeWidth="0.8" />
          {CLOUD_SWIRLS.slice(0, Math.max(1, Math.round(extra.cloudLayer))).map((cloud, index) => (
            <g key={index} transform={`translate(${cloud.x}, ${cloud.y}) rotate(${cloud.rot})`}>
              <ellipse rx={cloud.rx} ry={cloud.ry} fill="#fffdf6" opacity={cloud.opacity} />
              <ellipse rx={cloud.rx * 0.55} ry={cloud.ry * 0.7} cx={-cloud.rx * 0.2} fill="#ffffff" opacity={cloud.opacity * 0.55} />
            </g>
          ))}
        </g>
        <rect x="24" y="22" width="632" height="320" rx="12" fill="none" stroke="#8a7c68" />
        <text x="40" y="42" fontSize="11" fill={INK}>
          卫星云图 · 白色越厚，云层越厚
        </text>
        {CITIES.map((item) => {
          const [x, y] = projectSat(item.lon, item.lat);
          const on = item.name === city.name;
          const choose = () => patch({ selectedCity: item.name });
          return (
            <g
              key={item.name}
              style={{ cursor: 'pointer' }}
              onClick={choose}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') choose();
              }}
            >
              <circle cx={x} cy={y} r={on ? 6 : 4} fill={on ? RED : '#fffdf6'} stroke={on ? '#fffdf6' : RED} strokeWidth="1.6" />
              <text x={x + 8} y={y + 3} fontSize="8.5" fill={INK}>
                {item.name}
              </text>
            </g>
          );
        })}
        <g transform="translate(382, 292)">
          <rect x="0" y="0" width="256" height="54" rx="8" fill="#fffdf6" stroke="#cdbfa8" />
          <text x="10" y="16" fontSize="10" fill={RED}>
            {city.name} · 今日预报 · {symbolName(city.symbol)}
          </text>
          <text x="10" y="31" fontSize="8" fill={SOFT}>
            {city.todayHigh}°C / {city.todayLow}°C · 降水概率 {city.todayRain}% · AQI {city.aqi}
          </text>
          <text x="10" y="42" fontSize="7.5" fill={SOFT}>{city.wind} · 年均温 {city.temp}°C（气候）</text>
        </g>
        <text x="40" y="358" fontSize="8" fill={SOFT}>
          云层数：{Math.round(extra.cloudLayer)} / 6 · 点击城市点切换预报
        </text>
      </svg>
      <div className="wx-city-strip">
        {CITIES.map((item) => (
          <button
            key={item.name}
            type="button"
            className={`lv-btn${item.name === city.name ? ' on' : ''}`}
            onClick={() => patch({ selectedCity: item.name })}
          >
            {item.name} {item.todayHigh}°
          </button>
        ))}
      </div>
    </div>
  );
}

function WindStage({
  extra,
  patch,
}: {
  extra: WeatherExtra;
  patch: (partial: Record<string, unknown>) => void;
}) {
  const dirIndex = Math.round((((extra.windDir % 360) + 360) % 360) / 22.5) % 16;
  const level = Math.max(0, Math.min(12, Math.round(extra.windLevel)));
  const beaufort = BEAUFORT[level];
  const angle = (extra.windDir - 90) * (Math.PI / 180);
  const startX = 210 + Math.cos(angle) * 86;
  const startY = 188 + Math.sin(angle) * 86;
  const endX = 210 + Math.cos(angle) * 18;
  const endY = 188 + Math.sin(angle) * 18;
  const aqi = CITIES.find((item) => item.name === extra.selectedCity)?.aqi ?? 58;
  const aqiText = aqi <= 50 ? '优' : aqi <= 100 ? '良' : aqi <= 150 ? '轻度污染' : '中度污染';
  return (
    <div className="lv-stage wx-stage">
      <svg viewBox="0 0 680 400" className="lv-svg" role="img" aria-label="风向风力与空气质量">
        <rect x="0" y="0" width="680" height="400" rx="14" fill={PAPER} />
        <g transform="translate(210, 188)">
          <circle r="96" fill="#fffdf6" stroke="#cdbfa8" strokeWidth="1" />
          {Array.from({ length: 16 }, (_, index) => {
            const a = ((index * 22.5 - 90) * Math.PI) / 180;
            const long = index % 4 === 0;
            return (
              <g key={index}>
                <line
                  x1={Math.cos(a) * (long ? 78 : 84)}
                  y1={Math.sin(a) * (long ? 78 : 84)}
                  x2={Math.cos(a) * 92}
                  y2={Math.sin(a) * 92}
                  stroke={long ? INK : SOFT}
                  strokeWidth={long ? 2 : 0.8}
                />
                {long ? (
                  <text x={Math.cos(a) * 64} y={Math.sin(a) * 64 + 3} fontSize="9" textAnchor="middle" fill={SOFT}>
                    {DIRS[index]}
                  </text>
                ) : null}
              </g>
            );
          })}
          <circle r="5" fill={INK} />
          <line x1={startX - 210} y1={startY - 188} x2={endX - 210} y2={endY - 188} stroke={RED} strokeWidth="3" strokeLinecap="round" />
          <path
            d={`M${endX - 210},${endY - 188} l${Math.cos(angle + 2.6) * 11},${Math.sin(angle + 2.6) * 11} M${endX - 210},${endY - 188} l${Math.cos(angle - 2.6) * 11},${Math.sin(angle - 2.6) * 11}`}
            stroke={RED}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <text x="0" y="-112" fontSize="11" textAnchor="middle" fill={RED}>
            {DIRS[dirIndex]}风 · {level} 级
          </text>
        </g>
        <g transform="translate(354, 30)">
          <text x="0" y="0" fontSize="12" fill={INK}>
            蒲福风力等级
          </text>
          {BEAUFORT.map((item, index) => (
            <g key={item.name}>
              <rect
                x="0"
                y={12 + index * 24}
                width="152"
                height="20"
                rx="4"
                fill={index === level ? '#f7e2dc' : '#fffdf6'}
                stroke={index === level ? RED : '#ded2c0'}
              />
              <text x="8" y={26 + index * 24} fontSize="8" fill={index === level ? RED : SOFT}>
                {index} 级 · {item.name}
              </text>
              <text x="110" y={26 + index * 24} fontSize="7" fill={SOFT}>
                {item.speed}
              </text>
            </g>
          ))}
        </g>
        <g transform="translate(536, 46)">
          <text x="0" y="0" fontSize="11" fill={INK}>
            空气质量
          </text>
          <rect x="0" y="16" width="112" height="20" rx="4" fill="#e8efe4" stroke="#ccd8c2" />
          <rect x="0" y="16" width={Math.min(112, (aqi / 200) * 112)} height="20" rx="4" fill={aqi <= 50 ? GREEN : aqi <= 100 ? GOLD : '#c0602a'} />
          <text x="0" y="54" fontSize="22" fill={aqi <= 100 ? GREEN : RED}>
            AQI {aqi}
          </text>
          <text x="0" y="70" fontSize="9" fill={SOFT}>
            {aqiText} · {extra.selectedCity}
          </text>
          <text x="0" y="92" fontSize="8" fill={SOFT}>
            风力越大，污染物越容易
          </text>
          <text x="0" y="104" fontSize="8" fill={SOFT}>
            被吹散，空气往往越好。
          </text>
        </g>
        <g transform="translate(40, 340)">
          {Array.from({ length: 5 }, (_, index) => (
            <path
              key={index}
              d={`M${index * 58} 0 Q${index * 58 + 16} ${-10 - level * 2} ${index * 58 + 32} 0`}
              fill="none"
              stroke={BLUE}
              strokeWidth="2"
              opacity={0.35 + level * 0.04}
            />
          ))}
          <text x="0" y="26" fontSize="8.5" fill={SOFT}>
            风从 {DIRS[dirIndex]} 方吹来；风矢上的短线表示风力，短线越多风越大。
          </text>
        </g>
      </svg>
      <div className="lv-toolbar">
        <input
          type="range"
          min={0}
          max={337.5}
          step={22.5}
          value={extra.windDir % 360}
          onChange={(event) => patch({ windDir: Number(event.target.value) })}
          aria-label="风向"
        />
        <span className="lv-chip">拖动改变风向</span>
      </div>
    </div>
  );
}

export default function WeatherLab() {
  const [picking, setPicking] = useState<'A' | 'B'>('A');
  const [sorting, setSorting] = useState<Record<number, 'weather' | 'climate'>>({});
  const patchRef = useRef<(partial: Record<string, unknown>) => void>(() => undefined);
  const onReset = useCallback(() => {
    setPicking('A');
    setSorting({});
  }, []);
  const engineRef = useRef<LessonRuntime['engine'] | null>(null);
  const onPlay = useCallback(() => {
    const current = engineRef.current;
    if (!current) return;
    current.togglePlay?.();
  }, []);

  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: {
      sceneMode: 'station',
      symbolA: 'sun',
      symbolB: 'cloudy',
      windDir: 315,
      windLevel: 4,
      cloudLayer: 4,
      selectedCity: '北京',
      selectedDevice: 'board',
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
    if (runtime.state.step === 2) runtime.engine.setView('top');
    else if (runtime.state.step === 3) runtime.engine.setView('wind');
    else runtime.engine.setView('tilt');
  }, [runtime.state.step, runtime.state.resetSeq, runtime.engine]);

  const patch = runtime.patchExtra;
  const city = CITIES.find((item) => item.name === extra.selectedCity) ?? CITIES[0];
  const stage = (() => {
    if (runtime.state.step === 1) {
      return <SymbolAtlas extra={extra} patch={patch} picking={picking} setPicking={setPicking} />;
    }
    if (runtime.state.step === 2) return <SatelliteStage extra={extra} patch={patch} />;
    if (runtime.state.step === 3) return <WindStage extra={extra} patch={patch} />;
    return (
      <ClimateCompare
        picked={sorting}
        onPick={(index, value) => setSorting((current) => ({ ...current, [index]: value }))}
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
            '天气是短时间里多变的大气状况；气候是一个地方多年的天气平均状况。',
            '天气预报用一套常用符号表示晴、云、雨、雪、雾、霾和沙尘，组合起来就能读出天气变化。',
            '卫星云图上白色是云区，绿色是陆地、蓝色是海洋；云越白越厚，通常越容易下雨。',
            '风向指风吹来的方向；风力用蒲福风级表示，空气质量和风也有关系。',
          ][runtime.state.step]
        }
      />
      <div className="n-body">
        {runtime.state.step === 0 ? (
          <ControlSection title="本步操作" note="先分清天气和气候">
            <div className="wx-readout-row">
              <span className="lv-chip">今天：晴转雷阵雨</span>
              <span className="lv-chip">北京：夏热冬冷、雨热同期</span>
            </div>
            <ToggleSwitch
              checked={Boolean(runtime.state.play)}
              onChange={() => runtime.engine.togglePlay?.()}
              label="自动巡览"
              hint="在 3D 气象站里循环演示天气现象"
            />
          </ControlSection>
        ) : null}
        {runtime.state.step === 1 ? (
          <ControlSection title="本步操作" note="先选 A，再选 B">
            <PresetPills
              items={[
                { key: 'A', label: '选符号 A' },
                { key: 'B', label: '选符号 B' },
              ]}
              active={picking}
              onSelect={(key) => setPicking(key as 'A' | 'B')}
            />
            <div className="wx-readout-row">
              <span className="lv-chip">A：{symbolName(extra.symbolA)}</span>
              <span className="lv-chip">B：{symbolName(extra.symbolB)}</span>
            </div>
            <p className="wx-note">
              组合播报：
              {extra.symbolA === extra.symbolB
                ? symbolName(extra.symbolA)
                : `${symbolName(extra.symbolA)}转${symbolName(extra.symbolB)}`}
            </p>
          </ControlSection>
        ) : null}
        {runtime.state.step === 2 ? (
          <ControlSection title="本步操作" note="点城市，读云图">
            <TickSlider
              label="云层厚度"
              value={Math.round(extra.cloudLayer)}
              min={1}
              max={6}
              step={1}
              unit="层"
              onChange={(value) => patch({ cloudLayer: value })}
            />
            <PresetPills
              items={CITIES.map((item) => ({ key: item.name, label: item.name }))}
              active={extra.selectedCity}
              onSelect={(key) => patch({ selectedCity: key })}
            />
          </ControlSection>
        ) : null}
        {runtime.state.step === 3 ? (
          <ControlSection title="本步操作" note="拨动风向与风力">
            <TickSlider
              label="风向"
              value={Math.round(extra.windDir)}
              min={0}
              max={337.5}
              step={22.5}
              unit="°"
              onChange={(value) => patch({ windDir: value })}
            />
            <TickSlider
              label="风力"
              value={Math.round(extra.windLevel)}
              min={0}
              max={12}
              step={1}
              unit="级"
              onChange={(value) => patch({ windLevel: value })}
            />
            <PresetPills
              items={[
                { key: '315', label: '西北风' },
                { key: '135', label: '东南风' },
                { key: '90', label: '东风' },
                { key: '0', label: '北风' },
              ]}
              active={String(Math.round(extra.windDir))}
              onSelect={(key) => patch({ windDir: Number(key) })}
            />
          </ControlSection>
        ) : null}
        <div className="n-readouts">
          <Readout label="当前城市" value={city.name} tone="red" />
          <Readout label="天气符号" value={symbolName(extra.symbolA)} tone="amber" />
          <Readout label="风力" value={`${Math.round(extra.windLevel)} 级`} tone="blue" />
        </div>
        <LessonPoints page={page} step={runtime.state.step} />
        <LessonThink
          page={page}
          note="判断天气还是气候，关键看时间尺度：几小时到几天是天气，多年平均才是气候。"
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
      zoomTitle="天气符号、卫星云图与风 · 实时矢量放大"
    />
  );
}
