import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoContains, geoEquirectangular, geoPath, type GeoPermissibleObjects } from 'd3-geo';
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
import './altitude.css';

const page = pageBySlug.get('altitude')!;

const STEPS = ['百叶箱里的一天', '陆地和海洋的一年', '世界气温的分布', '山顶为什么冷'] as const;

const VIEWS: TheaterViewOption[] = [
  ['globe', '看气温地球', '地球'],
  ['sandwater', '看沙水实验', '沙水'],
  ['tilt', '斜看沙盘', '斜看'],
  ['top', '从上方看', '俯看'],
];

const INK = '#2f261e';
const SOFT = '#6f6150';
const PAPER = '#fbf7ec';
const RED = '#b23a38';
const GOLD = '#c98a2e';
const BLUE = '#2b67a3';
const GREEN = '#3d7a4f';

const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
const landGeo = feature(topology, topology.objects.land) as unknown as Parameters<typeof geoContains>[0];
const landFeature = landGeo as unknown as GeoPermissibleObjects;
const projection = geoEquirectangular().fitExtent(
  [
    [34, 26],
    [646, 344],
  ],
  { type: 'Sphere' },
);
const geoPathDraw = geoPath(projection);
const project = (lon: number, lat: number): readonly [number, number] => {
  const point = projection([lon, lat]);
  return point ? [point[0], point[1]] : [0, 0];
};

const LAPSE = 0.6;
const PEAK = 5895;

const MONTHS = ['1 月', '2 月', '3 月', '4 月', '5 月', '6 月', '7 月', '8 月', '9 月', '10 月', '11 月', '12 月'];

const N_LAND = [-5, -2, 5, 14, 20, 25, 27, 26, 21, 13, 5, -2];
const N_SEA = [8, 8, 9, 11, 14, 18, 22, 23, 21, 17, 13, 10];
const S_LAND = [22, 21, 18, 14, 10, 7, 6, 7, 10, 14, 18, 21];
const S_SEA = [21, 21, 20, 18, 16, 14, 13, 13, 14, 16, 18, 20];

const SAND_WATER = [
  { title: '开始', sand: 20, water: 20, note: '沙和水都在室温 20°C' },
  { title: '照射 5 分钟', sand: 34, water: 24, note: '沙升温快，水升温慢' },
  { title: '照射 10 分钟', sand: 40, water: 27, note: '沙的温度明显高于水' },
  { title: '移开灯 5 分钟', sand: 29, water: 26, note: '沙降温也快，水降温慢' },
];

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { sceneMode: 'mountain', hour: 14, month: 7, hemi: 'N' },
  1: { sceneMode: 'globe', month: 7, hemi: 'N', sandWaterStep: 0 },
  2: { sceneMode: 'globe', month: 7, hemi: 'N' },
  3: { sceneMode: 'mountain', elevationM: 1200, baseTemp: 27, sandWaterStep: 0 },
};

interface AltitudeExtra {
  hour: number;
  month: number;
  hemi: string;
  elevationM: number;
  baseTemp: number;
  sandWaterStep: number;
  sceneMode: string;
  probeLat: number;
  probeLon: number;
}

const readExtra = (runtime: LessonRuntime): AltitudeExtra => ({
  hour: numOf(runtime.state, 'hour', 14),
  month: numOf(runtime.state, 'month', 7),
  hemi: strOf(runtime.state, 'hemi', 'N'),
  elevationM: numOf(runtime.state, 'elevationM', 1200),
  baseTemp: numOf(runtime.state, 'baseTemp', 27),
  sandWaterStep: numOf(runtime.state, 'sandWaterStep', 0),
  sceneMode: strOf(runtime.state, 'sceneMode', 'mountain'),
  probeLat: numOf(runtime.state, 'probeLat', 30),
  probeLon: numOf(runtime.state, 'probeLon', 105),
});

const LEGENDS: Record<number, readonly [string, string, 'line' | 'dot' | 'fill'][]> = {
  0: [
    ['气温曲线', '#b23a38', 'line'],
    ['最高 / 最低', '#c98a2e', 'dot'],
    ['百叶箱', '#6f6150', 'fill'],
  ],
  1: [
    ['陆地', '#b23a38', 'line'],
    ['海洋', '#2b67a3', 'line'],
    ['北半球', '#c98a2e', 'dot'],
  ],
  2: [
    ['0°C 等温线', '#2b67a3', 'line'],
    ['10°C 等温线', '#3d7a4f', 'line'],
    ['20°C 等温线', '#c9771a', 'line'],
  ],
  3: [
    ['雪线', '#2f261e', 'line'],
    ['登山者', '#b23a38', 'dot'],
    ['每 100 米降 0.6°C', '#2b67a3', 'line'],
  ],
};

const tempColor = (value: number): string => {
  if (value <= -20) return '#4f6fa8';
  if (value <= -10) return '#6f93c0';
  if (value <= 0) return '#9dbcd6';
  if (value <= 10) return '#cfe0c8';
  if (value <= 20) return '#f0e3a8';
  if (value <= 30) return '#e8b06a';
  return '#c95b3f';
};

const worldTemp = (lat: number, month: number, land = false): number => {
  const season = -Math.cos(((month - 1) / 12) * Math.PI * 2);
  const hemiSign = lat >= 0 ? 1 : -1;
  const base = 27 - Math.abs(lat) * 0.45;
  return base + season * hemiSign * (Math.abs(lat) / 90) * 14 + (land ? 1.5 : 0);
};

const dailyTemp = (hour: number): number => {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h <= 14) return 17 + 5 * (1 - Math.cos(((h - 5) / 9) * Math.PI));
  return 17 + 5 * (1 + Math.cos((((h - 14 + 24) % 24) / 15) * Math.PI));
};

function HourStage({ extra, patch }: { extra: AltitudeExtra; patch: (p: Record<string, unknown>) => void }) {
  const hour = ((Math.round(extra.hour) % 24) + 24) % 24;
  const temp = dailyTemp(hour);
  const curve = Array.from({ length: 25 }, (_, index) => dailyTemp(index));
  const x = (index: number) => 286 + index * 15.2;
  const y = (value: number) => 262 - (value - 14) * 5.4;
  return (
    <div className="lv-stage al-stage">
      <svg viewBox="0 0 680 380" className="lv-svg" role="img" aria-label="百叶箱与一天的气温变化">
        <rect x="0" y="0" width="680" height="380" rx="14" fill={PAPER} />
        <rect x="30" y="58" width="152" height="186" rx="10" fill="#f6f2ea" stroke="#cdbfa8" />
        <g transform="translate(62, 82)">
          <rect x="0" y="0" width="88" height="102" rx="4" fill="#fffdf6" stroke={INK} strokeWidth="1.1" />
          {Array.from({ length: 8 }, (_, index) => (
            <line key={index} x1="6" y1={10 + index * 12} x2="82" y2={10 + index * 12} stroke="#c9c0b0" strokeWidth="5" strokeLinecap="round" transform={`rotate(-18 44 50)`} />
          ))}
          <line x1="44" y1="102" x2="44" y2="42" stroke={INK} strokeWidth="1.2" />
          <rect x="27" y="112" width="34" height="58" rx="4" fill="#e8e0d1" stroke={INK} strokeWidth="0.9" />
          <circle cx="44" cy="156" r="6" fill={RED} />
        </g>
        <text x="106" y="250" fontSize="10" textAnchor="middle" fill={SOFT}>
          白色百叶箱
        </text>
        <text x="106" y="264" fontSize="8" textAnchor="middle" fill={SOFT}>
          通风、遮阳，测真实气温
        </text>
        <g transform="translate(206, 50)">
          <rect x="0" y="0" width="46" height="210" rx="22" fill="#fffdf6" stroke="#8a7c68" strokeWidth="1.1" />
          <rect x="6" y={6 + (1 - (temp + 5) / 40) * 198} width="34" height={(temp + 5) / 40 * 198} rx="17" fill={RED} opacity="0.78" />
          {[-5, 0, 10, 20, 30, 35].map((value) => {
            const cy = 6 + (1 - (value + 5) / 40) * 198;
            return (
              <g key={value}>
                <line x1="0" y1={cy} x2="-7" y2={cy} stroke={SOFT} />
                <text x="-10" y={cy + 3} fontSize="7" textAnchor="end" fill={SOFT}>
                  {value}°
                </text>
              </g>
            );
          })}
          <circle cx="23" cy="224" r="14" fill={RED} stroke={INK} strokeWidth="1" />
          <text x="23" y="228" fontSize="9" textAnchor="middle" fill="#fffdf6">
            {temp.toFixed(1)}
          </text>
        </g>
        <text x="262" y="44" fontSize="11" fill={RED}>
          {hour}:00 · {temp.toFixed(1)}°C
        </text>
        <g transform="translate(0, 0)">
          <text x="300" y="66" fontSize="11" fill={INK}>
            一天的气温变化
          </text>
          <text x="300" y="82" fontSize="8" fill={SOFT}>
            最高出现在 14 时前后，最低出现在日出前后
          </text>
          <line x1={x(0)} y1={y(14)} x2={x(24)} y2={y(14)} stroke={SOFT} strokeWidth="0.7" strokeDasharray="4 4" />
          <polyline points={curve.map((value, index) => `${x(index)},${y(value)}`).join(' ')} fill="none" stroke={RED} strokeWidth="2" />
          {curve.filter((_, index) => index % 3 === 0).map((value, index) => (
            <circle key={index} cx={x(index * 3)} cy={y(value)} r="2.1" fill={RED} />
          ))}
          <circle cx={x(14)} cy={y(dailyTemp(14))} r="4.5" fill={GOLD} stroke={INK} strokeWidth="0.8" />
          <text x={x(14) + 6} y={y(dailyTemp(14)) - 6} fontSize="8" fill={GOLD}>
            14 时最高
          </text>
          <circle cx={x(5)} cy={y(dailyTemp(5))} r="4.5" fill={BLUE} stroke={INK} strokeWidth="0.8" />
          <text x={x(5)} y={y(dailyTemp(5)) - 10} fontSize="8" fill={BLUE} textAnchor="middle">
            日出前后最低
          </text>
          <line x1={x(hour)} y1={y(14) - 8} x2={x(hour)} y2={y(14) + 8} stroke={RED} strokeWidth="1.5" />
          <circle cx={x(hour)} cy={y(temp)} r="5" fill={RED} stroke="#fffdf6" strokeWidth="1.4" />
          <text x={x(hour)} y={y(temp) - 10} fontSize="9" textAnchor="middle" fill={RED}>
            {temp.toFixed(1)}°C
          </text>
          {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((value) => (
            <text key={value} x={x(value)} y={292} fontSize="7.5" textAnchor="middle" fill={SOFT}>
              {value} 时
            </text>
          ))}
          <rect x={x(6)} y={y(14) - 32} width={x(18) - x(6)} height="18" rx="9" fill="#fff3d9" opacity="0.75" />
          <text x={x(12)} y={y(14) - 19} fontSize="8" textAnchor="middle" fill={GOLD}>
            白天：太阳辐射加热地面
          </text>
          <rect x={x(20)} y={y(14) + 22} width={x(24) - x(20)} height="18" rx="9" fill="#e6eef4" opacity="0.8" />
          <text x={x(22)} y={y(14) + 35} fontSize="7.5" textAnchor="middle" fill={BLUE}>
            夜间散热
          </text>
        </g>
        <g transform="translate(40, 320)">
          <text x="0" y="0" fontSize="9" fill={SOFT}>
            拖动时间看温度计：一天中气温不是直线变化，午后最高、日出前最低。
          </text>
        </g>
      </svg>
      <div className="al-toolbar">
        <input
          type="range"
          min={0}
          max={23}
          step={1}
          value={hour}
          onChange={(event) => patch({ hour: Number(event.target.value) })}
          aria-label="一天中的时刻"
        />
        <span className="lv-chip">时刻 {hour}:00</span>
        <span className="lv-chip">气温 {temp.toFixed(1)}°C</span>
      </div>
    </div>
  );
}

function AnnualStage({ extra, patch }: { extra: AltitudeExtra; patch: (p: Record<string, unknown>) => void }) {
  const hemi = extra.hemi === 'S' ? 'S' : 'N';
  const land = hemi === 'N' ? N_LAND : S_LAND;
  const sea = hemi === 'N' ? N_SEA : S_SEA;
  const month = Math.max(1, Math.min(12, Math.round(extra.month)));
  const x = (index: number) => 72 + index * 50;
  const y = (value: number) => 268 - (value + 10) * 4.1;
  const landValue = land[month - 1];
  const seaValue = sea[month - 1];
  return (
    <div className="lv-stage al-stage">
      <svg viewBox="0 0 680 360" className="lv-svg" role="img" aria-label="陆地和海洋的年气温变化">
        <rect x="0" y="0" width="680" height="360" rx="14" fill={PAPER} />
        <text x="34" y="34" fontSize="12" fill={INK}>
          {hemi === 'N' ? '北半球' : '南半球'} · 陆地与海洋的年气温变化
        </text>
        <text x="34" y="50" fontSize="8.5" fill={SOFT}>
          陆地升温快、降温也快；海洋升温慢、降温也慢。
        </text>
        <line x1="58" y1="282" x2="646" y2="282" stroke={SOFT} strokeWidth="0.8" />
        {[-10, 0, 10, 20, 30].map((value) => (
          <g key={value}>
            <line x1="58" y1={y(value)} x2="646" y2={y(value)} stroke="#e1d6c6" strokeWidth="0.6" />
            <text x="50" y={y(value) + 3} fontSize="7.5" textAnchor="end" fill={SOFT}>
              {value}°
            </text>
          </g>
        ))}
        <polyline
          points={land.map((value, index) => `${x(index)},${y(value)}`).join(' ')}
          fill="none"
          stroke={RED}
          strokeWidth="2.2"
        />
        <polyline
          points={sea.map((value, index) => `${x(index)},${y(value)}`).join(' ')}
          fill="none"
          stroke={BLUE}
          strokeWidth="2.2"
        />
        {land.map((value, index) => (
          <circle key={`land-${index}`} cx={x(index)} cy={y(value)} r="2.2" fill={RED} />
        ))}
        {sea.map((value, index) => (
          <circle key={`sea-${index}`} cx={x(index)} cy={y(value)} r="2.2" fill={BLUE} />
        ))}
        {MONTHS.map((label, index) => (
          <text key={label} x={x(index)} y="300" fontSize="7.5" textAnchor="middle" fill={SOFT}>
            {label}
          </text>
        ))}
        <line x1={x(month - 1)} y1="66" x2={x(month - 1)} y2="282" stroke={INK} strokeWidth="1" strokeOpacity="0.35" strokeDasharray="4 4" />
        <g transform="translate(360, 80)">
          <rect x="0" y="0" width="270" height="86" rx="9" fill="#fffdf6" stroke="#ded2c0" />
          <text x="12" y="18" fontSize="9" fill={SOFT}>
            {MONTHS[month - 1]} · {hemi === 'N' ? '北半球' : '南半球'}
          </text>
          <text x="12" y="40" fontSize="12" fill={RED}>
            陆地 {landValue}°C
          </text>
          <text x="12" y="60" fontSize="12" fill={BLUE}>
            海洋 {seaValue}°C
          </text>
          <text x="150" y="40" fontSize="9" fill={SOFT}>
            温差 {Math.abs(landValue - seaValue).toFixed(1)}°C
          </text>
          <text x="150" y="60" fontSize="8" fill={SOFT}>
            {Math.abs(landValue - seaValue) >= 6 ? '陆地与海洋差异明显' : '二者比较接近'}
          </text>
        </g>
        <g transform="translate(60, 88)">
          <rect x="0" y="0" width="112" height="18" rx="9" fill="#f7e2dc" />
          <text x="8" y="13" fontSize="8" fill={RED}>
            陆地：升温快、降温快
          </text>
          <rect x="0" y="24" width="112" height="18" rx="9" fill="#e6eef4" />
          <text x="8" y="37" fontSize="8" fill={BLUE}>
            海洋：升温慢、降温慢
          </text>
        </g>
      </svg>
      <div className="al-toolbar">
        <button type="button" className={`lv-btn${hemi === 'N' ? ' on' : ''}`} onClick={() => patch({ hemi: 'N' })}>
          北半球
        </button>
        <button type="button" className={`lv-btn${hemi === 'S' ? ' on' : ''}`} onClick={() => patch({ hemi: 'S' })}>
          南半球
        </button>
        <input
          type="range"
          min={1}
          max={12}
          step={1}
          value={month}
          onChange={(event) => patch({ month: Number(event.target.value) })}
          aria-label="月份"
        />
        <span className="lv-chip">{MONTHS[month - 1]}</span>
      </div>
    </div>
  );
}

function WorldStage({
  extra,
  patch,
  resetSeq,
}: {
  extra: AltitudeExtra;
  patch: (p: Record<string, unknown>) => void;
  resetSeq: number;
}) {
  const month = Math.max(1, Math.min(12, Math.round(extra.month)));
  const [probe, setProbe] = useState<{ lon: number; lat: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    setProbe(null);
  }, [resetSeq]);
  const cells: { x: number; y: number; w: number; h: number; temp: number }[] = [];
  for (let lon = -180; lon < 180; lon += 30) {
    for (let lat = -90; lat < 90; lat += 22.5) {
      const [x, y] = project(lon, lat + 22.5);
      const [x2, y2] = project(lon + 30, lat);
      const temp = worldTemp(lat + 11.25, month, geoContains(landGeo, [lon + 15, lat + 11.25]));
      cells.push({ x, y, w: x2 - x, h: y2 - y, temp });
    }
  }
  const probeTemp = probe
    ? worldTemp(probe.lat, month, geoContains(landGeo, [probe.lon, probe.lat]))
    : worldTemp(extra.probeLat, month, geoContains(landGeo, [extra.probeLon, extra.probeLat]));
  return (
    <div className="lv-stage al-stage">
      <svg
        ref={svgRef}
        viewBox="0 0 680 380"
        className="lv-svg"
        role="img"
        aria-label="世界气温分布图"
        onClick={(event) => {
          const svg = svgRef.current;
          if (!svg) return;
          const rect = svg.getBoundingClientRect();
          const x = ((event.clientX - rect.left) / rect.width) * 680;
          const y = ((event.clientY - rect.top) / rect.height) * 380;
          const lonLat = projection.invert?.([x, y]);
          if (!lonLat) return;
          const [lon, lat] = lonLat;
          setProbe({ lon, lat });
          patch({ probeLon: Math.round(lon * 10) / 10, probeLat: Math.round(lat * 10) / 10 });
        }}
      >
        <defs>
          <clipPath id="al-clip">
            <rect x="30" y="28" width="620" height="330" rx="10" />
          </clipPath>
        </defs>
        <rect x="0" y="0" width="680" height="380" rx="14" fill={PAPER} />
        <text x="34" y="22" fontSize="12" fill={INK}>
          {MONTHS[month - 1]}世界气温分布 · 纬度越高，气温大体越低
        </text>
        <g clipPath="url(#al-clip)">
          <path d={geoPathDraw({ type: 'Sphere' }) ?? ''} fill="#f4f0e7" stroke="#8a7c68" strokeWidth="1" />
          {cells.map((cell, index) => (
            <rect
              key={index}
              x={cell.x}
              y={cell.y}
              width={Math.max(0, cell.w + 0.5)}
              height={Math.max(0, cell.h + 0.5)}
              fill={tempColor(cell.temp)}
              opacity="0.82"
            />
          ))}
          <path d={geoPathDraw(landFeature) ?? ''} fill="#d8c6a2" fillOpacity="0.28" stroke="#5f4f3c" strokeWidth="0.7" />
          {[-60, -30, 0, 30, 60].map((lat) => {
            const [x1, y1] = project(-180, lat);
            const [x2, y2] = project(180, lat);
            return (
              <g key={lat}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#5f4f3c" strokeWidth="0.6" strokeDasharray="4 4" opacity="0.55" />
                <text x={x1 + 6} y={y1 - 4} fontSize="7" fill={SOFT}>
                  {Math.abs(lat)}°{lat >= 0 ? 'N' : 'S'}
                </text>
              </g>
            );
          })}
          {[
            { lat: 58, label: '0°C', color: BLUE },
            { lat: 38, label: '10°C', color: GREEN },
            { lat: 16, label: '20°C', color: '#c9771a' },
          ].map((line) => {
            const [x1, y1] = project(-180, line.lat);
            const [x2, y2] = project(180, line.lat);
            return (
              <g key={line.label}>
                <path
                  d={`M${x1},${y1} Q${(x1 + x2) / 2},${y1 - 12} ${x2},${y2}`}
                  fill="none"
                  stroke={line.color}
                  strokeWidth="1.5"
                  strokeDasharray="7 4"
                />
                <text x={x1 + 8} y={y1 - 6} fontSize="8" fill={line.color}>
                  {line.label} 等温线
                </text>
              </g>
            );
          })}
          {probe ? (
            <g>
              <circle cx={project(probe.lon, probe.lat)[0]} cy={project(probe.lon, probe.lat)[1]} r="6" fill={RED} stroke="#fffdf6" strokeWidth="1.4" />
              <text x={project(probe.lon, probe.lat)[0] + 9} y={project(probe.lon, probe.lat)[1] + 3} fontSize="9" fill={RED}>
                {probeTemp.toFixed(1)}°C
              </text>
            </g>
          ) : null}
        </g>
        <rect x="30" y="28" width="620" height="330" rx="10" fill="none" stroke="#8a7c68" />
        <g transform="translate(462, 300)">
          <rect x="0" y="0" width="172" height="50" rx="8" fill="#fffdf6" stroke="#cdbfa8" />
          <text x="9" y="16" fontSize="9" fill={SOFT}>
            当前探针 · {MONTHS[month - 1]}
          </text>
          <text x="9" y="32" fontSize="13" fill={RED}>
            {probe ? `${probe.lat.toFixed(0)}° · ${probeTemp.toFixed(1)}°C` : '点击地图任意位置'}
          </text>
          <text x="9" y="45" fontSize="7.5" fill={SOFT}>
            低纬高温 · 高纬低温 · 等温线越密变化越快
          </text>
        </g>
        <g transform="translate(40, 358)">
          <text x="0" y="0" fontSize="8" fill={SOFT}>
            颜色：蓝 → 绿 → 黄 → 橙 → 红 表示气温由低到高。
          </text>
        </g>
      </svg>
      <div className="al-toolbar">
        <input
          type="range"
          min={1}
          max={12}
          step={1}
          value={month}
          onChange={(event) => patch({ month: Number(event.target.value) })}
          aria-label="月份"
        />
        <span className="lv-chip">{MONTHS[month - 1]}</span>
        <button
          type="button"
          className="lv-btn"
          onClick={() => {
            setProbe({ lon: -60, lat: 40 });
            patch({ probeLon: -60, probeLat: 40 });
          }}
        >
          探针：北美 40°N
        </button>
      </div>
    </div>
  );
}

function MountainStage({ extra, patch }: { extra: AltitudeExtra; patch: (p: Record<string, unknown>) => void }) {
  const elevation = Math.max(0, Math.min(PEAK - 60, extra.elevationM));
  const temp = extra.baseTemp - (LAPSE * elevation) / 100;
  const snowline = Math.max(0, Math.min(PEAK, (extra.baseTemp / LAPSE) * 100));
  const yOf = (meters: number) => 318 - (meters / PEAK) * 190;
  return (
    <div className="lv-stage al-stage">
      <svg viewBox="0 0 680 380" className="lv-svg" role="img" aria-label="乞力马扎罗山垂直气温变化">
        <rect x="0" y="0" width="680" height="380" rx="14" fill={PAPER} />
        <text x="34" y="30" fontSize="12" fill={INK}>
          赤道高山 · 每升高 100 米，气温约下降 0.6°C
        </text>
        <text x="34" y="46" fontSize="8.5" fill={SOFT}>
          山脚 27°C，山顶可能终年积雪；雪线会随山脚气温变化。
        </text>
        <path d="M30 330 L150 330 L236 246 L304 260 L380 128 L456 260 L520 246 L650 330 Z" fill="#c9771a" stroke={INK} strokeWidth="1.2" />
        <path d={`M380 128 L404 ${yOf(snowline)} L356 ${yOf(snowline)} Z`} fill="#f4efe6" stroke={INK} strokeWidth="0.9" />
        <line x1="316" y1={yOf(snowline)} x2="444" y2={yOf(snowline)} stroke={INK} strokeWidth="1.4" strokeDasharray="6 4" />
        <text x="450" y={yOf(snowline) + 3} fontSize="8.5" fill={INK}>
          雪线约 {Math.round(snowline)} 米
        </text>
        {[
          { y: 318, label: '热带稀树草原' },
          { y: 286, label: '热带雨林' },
          { y: 246, label: '山地草甸' },
          { y: 204, label: '高山荒漠' },
          { y: 164, label: '积雪冰川' },
        ].map((band) => (
          <text key={band.label} x="60" y={band.y} fontSize="8" fill={SOFT}>
            {band.label}
          </text>
        ))}
        <g transform={`translate(380, ${yOf(elevation)})`}>
          <circle r="5" fill={RED} stroke="#fffdf6" strokeWidth="1.4" />
          <path d="M0 -6 L-5 7 L5 7 Z" fill={RED} opacity="0.5" />
          <text x="9" y="3" fontSize="9" fill={RED}>
            登山者 {Math.round(elevation)} m · {temp.toFixed(1)}°C
          </text>
        </g>
        <g transform="translate(510, 82)">
          <rect x="0" y="0" width="136" height="74" rx="8" fill="#fffdf6" stroke="#ded2c0" />
          <text x="10" y="17" fontSize="9" fill={SOFT}>
            山脚气温
          </text>
          <text x="10" y="36" fontSize="16" fill={RED}>
            {extra.baseTemp.toFixed(0)}°C
          </text>
          <text x="76" y="17" fontSize="9" fill={SOFT}>
            当前气温
          </text>
          <text x="76" y="36" fontSize="16" fill={BLUE}>
            {temp.toFixed(1)}°C
          </text>
          <text x="10" y="56" fontSize="8" fill={SOFT}>
            相对山脚降温 {Math.max(0, extra.baseTemp - temp).toFixed(1)}°C
          </text>
          <text x="10" y="68" fontSize="7.5" fill={SOFT}>
            雪线 {Math.round(snowline)} m
          </text>
        </g>
        <g transform="translate(34, 350)">
          {[0, 1, 2, 3, 4].map((index) => (
            <rect key={index} x={index * 56} y="0" width="52" height="8" rx="4" fill={['#a9bf8c', '#86a46f', '#c2a25e', '#b9a17a', '#eef3f6'][index]} />
          ))}
          <text x="0" y="22" fontSize="8" fill={SOFT}>
            植被随海拔变化：草原 → 雨林 → 草甸 → 荒漠 → 冰雪
          </text>
        </g>
      </svg>
      <div className="al-toolbar">
        <input
          type="range"
          min={0}
          max={PEAK - 60}
          step={20}
          value={Math.round(elevation)}
          onChange={(event) => patch({ elevationM: Number(event.target.value) })}
          aria-label="海拔"
        />
        <span className="lv-chip">{Math.round(elevation)} m</span>
        <span className="lv-chip">{temp.toFixed(1)}°C</span>
      </div>
    </div>
  );
}

function SandWaterStage({ extra, patch }: { extra: AltitudeExtra; patch: (p: Record<string, unknown>) => void }) {
  const step = Math.max(0, Math.min(3, Math.round(extra.sandWaterStep)));
  const state = SAND_WATER[step];
  return (
    <div className="lv-stage al-stage">
      <svg viewBox="0 0 680 360" className="lv-svg" role="img" aria-label="沙和水受热升温对比">
        <rect x="0" y="0" width="680" height="360" rx="14" fill={PAPER} />
        <text x="34" y="32" fontSize="12" fill={INK}>
          同样照 10 分钟，沙和水谁升温快？
        </text>
        <text x="34" y="48" fontSize="8.5" fill={SOFT}>
          沙比热容小，升温快、降温也快；水比热容大，升温慢、降温也慢。
        </text>
        <g transform="translate(60, 76)">
          <rect x="0" y="0" width="200" height="132" rx="10" fill="#efe3c4" stroke="#cdbfa8" />
          <path d="M0 96 Q60 78 120 96 Q170 110 200 98 L200 132 L0 132 Z" fill="#d8b06a" />
          {Array.from({ length: 28 }, (_, index) => (
            <circle key={index} cx={10 + (index * 37) % 184} cy={100 + (index * 17) % 26} r="1.6" fill="#a8743e" />
          ))}
          <text x="12" y="22" fontSize="10" fill={INK}>
            沙
          </text>
          <text x="12" y="40" fontSize="18" fill={RED}>
            {state.sand}°C
          </text>
          <g transform="translate(154, 16)">
            <rect x="0" y="0" width="28" height="90" rx="14" fill="#fffdf6" stroke="#8a7c68" />
            <rect x="4" y={4 + (1 - (state.sand + 5) / 50) * 82} width="20" height={(state.sand + 5) / 50 * 82} rx="10" fill={RED} opacity="0.75" />
          </g>
        </g>
        <g transform="translate(348, 76)">
          <rect x="0" y="0" width="200" height="132" rx="10" fill="#e3eef2" stroke="#cdbfa8" />
          <path d="M0 88 Q50 82 100 88 Q150 94 200 86 L200 132 L0 132 Z" fill="#8fb6c9" />
          {Array.from({ length: 14 }, (_, index) => (
            <path key={index} d={`M${10 + index * 13} ${96 + (index % 3) * 8} q8 -5 16 0`} fill="none" stroke="#e8f4f8" strokeWidth="1.4" />
          ))}
          <text x="12" y="22" fontSize="10" fill={INK}>
            水
          </text>
          <text x="12" y="40" fontSize="18" fill={BLUE}>
            {state.water}°C
          </text>
          <g transform="translate(154, 16)">
            <rect x="0" y="0" width="28" height="90" rx="14" fill="#fffdf6" stroke="#8a7c68" />
            <rect x="4" y={4 + (1 - (state.water + 5) / 50) * 82} width="20" height={(state.water + 5) / 50 * 82} rx="10" fill={BLUE} opacity="0.75" />
          </g>
        </g>
        <g transform="translate(60, 232)">
          <line x1="0" y1="0" x2="560" y2="0" stroke={SOFT} strokeWidth="1" />
          {SAND_WATER.map((item, index) => (
            <g key={item.title}>
              <circle cx={index * 186} cy="0" r={index === step ? 6 : 3} fill={index === step ? RED : SOFT} />
              <text x={index * 186} y={18} fontSize="8" textAnchor="middle" fill={index === step ? RED : SOFT}>
                {item.title}
              </text>
              <text x={index * 186} y={31} fontSize="7" textAnchor="middle" fill={SOFT}>
                沙 {item.sand}° · 水 {item.water}°
              </text>
            </g>
          ))}
        </g>
        <g transform="translate(60, 304)">
          <rect x="0" y="0" width="560" height="32" rx="8" fill="#fffdf6" stroke="#ded2c0" />
          <text x="12" y="20" fontSize="9" fill={SOFT}>
            {state.note}（沙比水高 {state.sand - state.water}°C）
          </text>
        </g>
      </svg>
      <div className="al-toolbar">
        {SAND_WATER.map((item, index) => (
          <button
            key={item.title}
            type="button"
            className={`lv-btn${index === step ? ' on' : ''}`}
            onClick={() => patch({ sandWaterStep: index })}
          >
            {item.title}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function AltitudeLab() {
  const patchRef = useRef<(p: Record<string, unknown>) => void>(() => undefined);
  const engineRef = useRef<LessonRuntime['engine'] | null>(null);
  const onPlay = useCallback((step: number) => {
    const current = engineRef.current;
    if (!current) return;
    if (step === 0) {
      const hour = numOf(current.state, 'hour', 14);
      current.patchState?.({ hour: (hour + 1) % 24 });
    } else if (step === 1) {
      const month = numOf(current.state, 'month', 7);
      current.patchState?.({ month: (month % 12) + 1 });
    } else if (step === 3) {
      const value = numOf(current.state, 'sandWaterStep', 0);
      current.patchState?.({ sandWaterStep: (value + 1) % 4, sceneMode: 'sandwater' });
    }
  }, []);

  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: {
      hour: 14,
      month: 7,
      hemi: 'N',
      elevationM: 1200,
      baseTemp: 27,
      sandWaterStep: 0,
      sceneMode: 'mountain',
      probeLat: 30,
      probeLon: 105,
    },
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    onPlay,
  });
  patchRef.current = runtime.patchExtra;
  engineRef.current = runtime.engine;
  const extra = useMemo(() => readExtra(runtime), [runtime]);

  useEffect(() => {
    patchRef.current(STEP_DEFAULTS[runtime.state.step] ?? {});
    if (runtime.state.step === 1 || runtime.state.step === 2) runtime.engine.setView('globe');
    else if (runtime.state.step === 3 && extra.sceneMode === 'sandwater') runtime.engine.setView('sandwater');
    else runtime.engine.setView('tilt');
  }, [runtime.state.step, runtime.state.resetSeq, runtime.engine, extra.sceneMode]);

  const patch = runtime.patchExtra;
  const stage = (() => {
    if (runtime.state.step === 1) return <AnnualStage extra={extra} patch={patch} />;
    if (runtime.state.step === 2) return <WorldStage extra={extra} patch={patch} resetSeq={runtime.state.resetSeq} />;
    if (runtime.state.step === 3) {
      return extra.sceneMode === 'sandwater' ? (
        <SandWaterStage extra={extra} patch={patch} />
      ) : (
        <MountainStage extra={extra} patch={patch} />
      );
    }
    return <HourStage extra={extra} patch={patch} />;
  })();

  const notes = (
    <>
      <LessonNotesHead
        step={runtime.state.step}
        total={STEPS.length}
        title={STEPS[runtime.state.step]}
        lead={
          [
            '百叶箱里的温度计记录的是一天中不同时刻的气温：午后最高，日出前后最低。',
            '陆地升温快、降温也快，海洋升温慢、降温也慢，所以同纬度海陆气温不同。',
            '世界气温从低纬向高纬递减；等温线越密，说明气温变化越快。',
            '海拔每升高 100 米，气温约下降 0.6°C；沙和水受热升温的快慢也不同。',
          ][runtime.state.step]
        }
      />
      <div className="n-body">
        {runtime.state.step === 0 ? (
          <ControlSection title="本步操作" note="拖时间，读温度">
            <TickSlider
              label="一天中的时刻"
              value={Math.round(extra.hour)}
              min={0}
              max={23}
              step={1}
              unit="时"
              onChange={(value) => patch({ hour: value })}
            />
            <ToggleSwitch
              checked={Boolean(runtime.state.play)}
              onChange={() => runtime.engine.togglePlay?.()}
              label="自动走一天"
              hint="观察温度曲线的最高点和最低点"
            />
          </ControlSection>
        ) : null}
        {runtime.state.step === 1 ? (
          <ControlSection title="本步操作" note="比较陆地与海洋">
            <PresetPills
              items={[
                { key: 'N', label: '北半球' },
                { key: 'S', label: '南半球' },
              ]}
              active={extra.hemi === 'S' ? 'S' : 'N'}
              onSelect={(key) => patch({ hemi: key })}
            />
            <TickSlider
              label="月份"
              value={Math.round(extra.month)}
              min={1}
              max={12}
              step={1}
              unit="月"
              onChange={(value) => patch({ month: value })}
            />
          </ControlSection>
        ) : null}
        {runtime.state.step === 2 ? (
          <ControlSection title="本步操作" note="点地图查气温">
            <TickSlider
              label="月份"
              value={Math.round(extra.month)}
              min={1}
              max={12}
              step={1}
              unit="月"
              onChange={(value) => patch({ month: value })}
            />
            <ToggleSwitch
              checked={extra.month === 7}
              onChange={(checked) => patch({ month: checked ? 7 : 1 })}
              label="七月 / 一月"
              hint="切换冬夏，比较等温线位置"
            />
            <p className="al-note">颜色越红气温越高；点击地图任意位置，留下探针并读出气温。</p>
          </ControlSection>
        ) : null}
        {runtime.state.step === 3 ? (
          <ControlSection title="本步操作" note="登山或沙水实验">
            <PresetPills
              items={[
                { key: 'mountain', label: '登山降温' },
                { key: 'sandwater', label: '沙水比热' },
              ]}
              active={extra.sceneMode === 'sandwater' ? 'sandwater' : 'mountain'}
              onSelect={(key) => patch({ sceneMode: key })}
            />
            {extra.sceneMode === 'sandwater' ? (
              <>
                <TickSlider
                  label="实验阶段"
                  value={Math.round(extra.sandWaterStep)}
                  min={0}
                  max={3}
                  step={1}
                  onChange={(value) => patch({ sandWaterStep: value })}
                />
                <p className="al-note">同样受热，沙升温快；移开灯后，沙降温也快。</p>
              </>
            ) : (
              <>
                <TickSlider
                  label="登山海拔"
                  value={Math.round(extra.elevationM)}
                  min={0}
                  max={PEAK - 60}
                  step={20}
                  unit="米"
                  onChange={(value) => patch({ elevationM: value })}
                />
                <TickSlider
                  label="山脚气温"
                  value={extra.baseTemp}
                  min={0}
                  max={35}
                  step={1}
                  unit="°C"
                  onChange={(value) => patch({ baseTemp: value })}
                />
              </>
            )}
          </ControlSection>
        ) : null}
        <div className="n-readouts">
          <Readout label="月份" value={MONTHS[Math.round(extra.month) - 1]} tone="red" />
          <Readout label="气温" value={(extra.baseTemp - (LAPSE * extra.elevationM) / 100).toFixed(1)} unit="°C" tone="blue" />
          <Readout label="海拔" value={Math.round(extra.elevationM)} unit="米" tone="green" />
        </div>
        <LessonPoints page={page} step={runtime.state.step} />
        <LessonThink
          page={page}
          note="比较气温时先控制变量：同纬度比海陆，同海拔比纬度，同地点比时间。"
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
      zoomTitle="气温变化与分布 · 实时矢量放大"
    />
  );
}
