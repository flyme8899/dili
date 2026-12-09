import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoEquirectangular, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { TheaterViewOption } from '@/contracts/scene3d';
import { pageBySlug } from '@/data/catalog';
import {
  ControlSection,
  PresetPills,
  Readout,
  TickSlider,
  ToggleSwitch,
} from '@/components/lab/ConsolePanel';
import { rng } from '@/utils/draw';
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
} from './_lessonKit';
import './people.css';

const page = pageBySlug.get('people')!;

const STEPS = ['从 10 亿到 80 亿', '尼日尔与日本', '人都住在哪儿', '三大人种与迁移'] as const;

const VIEWS: TheaterViewOption[] = [
  ['overview', '人口地球全景', '全景'],
  ['tilt', '斜看光柱', '斜看'],
  ['top', '从北极上空看', '俯看'],
  ['eurasia', '欧亚大陆', '欧亚'],
];

const POP_TABLE: ReadonlyArray<readonly [number, number]> = [
  [1800, 10],
  [1850, 12.6],
  [1900, 16.5],
  [1930, 20],
  [1950, 25],
  [1960, 30.3],
  [1970, 37],
  [1980, 44.5],
  [1990, 53.2],
  [2000, 61.5],
  [2010, 70],
  [2022, 80],
  [2025, 82],
];

const populationOf = (year: number): number => {
  const y = Math.max(1800, Math.min(2025, year));
  for (let index = 1; index < POP_TABLE.length; index += 1) {
    const [y0, p0] = POP_TABLE[index - 1];
    const [y1, p1] = POP_TABLE[index];
    if (y <= y1) return p0 + ((p1 - p0) * (y - y0)) / (y1 - y0);
  }
  return POP_TABLE[POP_TABLE.length - 1][1];
};

const GROWTH_TABLE: ReadonlyArray<readonly [number, number]> = [
  [1800, 0.05],
  [1900, 0.55],
  [1950, 1.8],
  [1970, 2.1],
  [1990, 1.7],
  [2010, 1.2],
  [2022, 0.9],
];

const growthOf = (year: number): number => {
  const y = Math.max(1800, Math.min(2022, year));
  for (let index = 1; index < GROWTH_TABLE.length; index += 1) {
    const [y0, g0] = GROWTH_TABLE[index - 1];
    const [y1, g1] = GROWTH_TABLE[index];
    if (y <= y1) return g0 + ((g1 - g0) * (y - y0)) / (y1 - y0);
  }
  return GROWTH_TABLE[GROWTH_TABLE.length - 1][1];
};

interface RegionDef {
  key: string;
  zh: string;
  lon: number;
  lat: number;
  rx: number;
  ry: number;
  kind: 'dense' | 'sparse';
  weight: number;
  note: string;
}

const REGIONS: readonly RegionDef[] = [
  { key: 'eastAsia', zh: '亚洲东部', lon: 112, lat: 32, rx: 16, ry: 11, kind: 'dense', weight: 15, note: '季风气候、平原广阔、农业历史悠久。' },
  { key: 'southAsia', zh: '亚洲南部', lon: 78, lat: 18, rx: 13, ry: 11, kind: 'dense', weight: 14, note: '恒河平原与沿海平原，人口稠密。' },
  { key: 'europe', zh: '欧洲西部', lon: 12, lat: 50, rx: 15, ry: 8, kind: 'dense', weight: 9, note: '工业革命发源地，城市密集。' },
  { key: 'northAmerica', zh: '北美洲东部', lon: -82, lat: 40, rx: 16, ry: 9, kind: 'dense', weight: 8, note: '沿海平原与五大湖地区，经济发达。' },
  { key: 'sahara', zh: '撒哈拉沙漠', lon: 10, lat: 22, rx: 20, ry: 8, kind: 'sparse', weight: 2, note: '极端干旱，水源稀缺。' },
  { key: 'amazon', zh: '亚马孙雨林', lon: -62, lat: -5, rx: 14, ry: 9, kind: 'sparse', weight: 1.5, note: '湿热、交通不便，开发程度低。' },
  { key: 'tibet', zh: '青藏高原', lon: 88, lat: 33, rx: 9, ry: 6, kind: 'sparse', weight: 1, note: '海拔高、气温低、空气稀薄。' },
  { key: 'antarctica', zh: '南极大陆', lon: 0, lat: -80, rx: 55, ry: 6, kind: 'sparse', weight: 0.5, note: '终年严寒，不适合大规模居住。' },
];

const DOTS = (() => {
  const random = rng(2022);
  const points: Array<{ x: number; y: number; region: string; dense: boolean }> = [];
  for (let index = 0; index < 760; index += 1) {
    const region = REGIONS[Math.floor(random() * REGIONS.length)];
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random());
    const lon = region.lon + Math.cos(angle) * region.rx * radius;
    const lat = region.lat + Math.sin(angle) * region.ry * radius;
    points.push({ x: lon, y: lat, region: region.key, dense: region.kind === 'dense' });
  }
  return points;
})();

interface AgeRow {
  label: string;
  nigerMale: number;
  nigerFemale: number;
  japanMale: number;
  japanFemale: number;
}

const AGE_ROWS: readonly AgeRow[] = [
  { label: '0–14', nigerMale: 24.5, nigerFemale: 24.0, japanMale: 6.1, japanFemale: 5.8 },
  { label: '15–29', nigerMale: 13.0, nigerFemale: 13.2, japanMale: 7.6, japanFemale: 7.4 },
  { label: '30–44', nigerMale: 7.0, nigerFemale: 7.2, japanMale: 8.6, japanFemale: 8.5 },
  { label: '45–59', nigerMale: 3.5, nigerFemale: 3.4, japanMale: 9.4, japanFemale: 9.6 },
  { label: '60–74', nigerMale: 1.5, nigerFemale: 1.6, japanMale: 8.8, japanFemale: 9.4 },
  { label: '75+', nigerMale: 0.4, nigerFemale: 0.5, japanMale: 6.2, japanFemale: 8.3 },
];

const INITIAL_EXTRA = {
  year: 1800,
  showDensity: true,
  selectedRegion: 'eastAsia',
  raceLayer: false,
};

const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
const landFeature = feature(topology, topology.objects.land) as unknown as GeoPermissibleObjects;
const MAP_W = 660;
const MAP_H = 380;

const fmt = (value: number, digits = 1): string => value.toFixed(digits);
const clamp = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, value));

export default function PeopleLab() {
  const [showLabels, setShowLabels] = useState(true);
  const [hint, setHint] = useState('');
  const playRef = useRef<() => void>(() => {});
  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA,
    legend: (stepIndex) =>
      stepIndex === 3
        ? [
            ['黄色人种', '#d8a84a', 'fill'],
            ['白色人种', '#c9d4e0', 'fill'],
            ['黑色人种', '#8a5a3a', 'fill'],
          ]
        : [
            ['人口稠密', '#b23a38', 'dot'],
            ['人口稀疏', '#2b67a3', 'dot'],
            ['大城市', '#c98a2e', 'dot'],
          ],
    onPlay: (stepIndex) => {
      if (stepIndex === 0 || stepIndex === 2) playRef.current();
    },
    onReset: () => {
      setShowLabels(true);
      setHint('');
    },
  });
  const { state, engine, patchExtra } = runtime;
  playRef.current = () => engine.togglePlay?.();
  const patchRef = useRef(patchExtra);
  patchRef.current = patchExtra;

  const year = numOf(state, 'year', 1800);
  const showDensity = boolOf(state, 'showDensity', true);
  const selectedRegion = strOf(state, 'selectedRegion', 'eastAsia');
  const raceLayer = boolOf(state, 'raceLayer', false);
  const step = state.step;
  const population = populationOf(year);
  const growth = growthOf(year);
  const region = REGIONS.find((item) => item.key === selectedRegion) ?? REGIONS[0];
  const filledDots = Math.round((population / 82) * 100);

  useEffect(() => {
    if (state.step === 0) {
      patchRef.current({ year: 1800, showDensity: true, raceLayer: false });
      engine.setView('overview');
    } else if (state.step === 1) {
      engine.setView('overview');
    } else if (state.step === 2) {
      patchRef.current({ year: 2022, showDensity: true, raceLayer: false });
      engine.setView('overview');
    } else {
      patchRef.current({ raceLayer: true });
      engine.setView('overview');
    }
    setHint('');
    // 仅在切步时对齐 3D 默认机位与字段
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, state.resetSeq]);

  const patch = useCallback((partial: Record<string, unknown>) => patchRef.current(partial), []);

  const projection = useMemo(
    () =>
      geoEquirectangular().fitExtent(
        [
          [22, 34],
          [MAP_W - 22, MAP_H - 34],
        ],
        landFeature,
      ),
    [],
  );
  const path = useMemo(() => geoPath(projection), [projection]);
  const landPath = useMemo(() => path(landFeature) ?? '', [path]);

  const pickRegion = (item: RegionDef) => {
    patch({ selectedRegion: item.key });
    setHint(`${item.zh}：${item.note}`);
  };

  const stage = (
    <div className={`lv-stage pp-stage${runtime.paused2d ? ' paused' : ''}`}>
      {step === 0 ? (
        <svg className="lv-svg pp-svg" viewBox="0 0 660 380" role="img" aria-label="世界人口增长">
          <rect x="10" y="10" width="640" height="360" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
          <text x="32" y="42" fontSize="13" fill="#2f261e">
            世界人口增长（1800—2025）
          </text>
          <text x="32" y="60" fontSize="8.5" fill="#6f6150">
            每一格代表 0.82 亿人；红色格数随年份增加。
          </text>
          <g transform="translate(32 78)">
            {Array.from({ length: 100 }, (_, index) => {
              const x = (index % 20) * 12;
              const y = Math.floor(index / 20) * 12;
              return (
                <circle
                  key={index}
                  cx={x}
                  cy={y}
                  r="4"
                  fill={index < filledDots ? '#b23a38' : '#e3d9c6'}
                  opacity={index < filledDots ? 0.86 : 0.7}
                />
              );
            })}
          </g>
          <text x="32" y="158" fontSize="30" fill="#b23a38">
            {fmt(population, 2)} 亿
          </text>
          <text x="32" y="176" fontSize="10" fill="#6f6150">
            {Math.round(year)} 年 · 自然增长率约 {fmt(growth)}%
          </text>
          <g transform="translate(302 88)">
            <rect width="324" height="238" rx="10" fill="#f8f1e3" stroke="#cdbfa8" />
            <text x="16" y="24" fontSize="10" fill="#2f261e">
              人口曲线
            </text>
            <path d="M34 204 H304 M34 204 V34" stroke="#cdbfa8" />
            <polyline
              points={POP_TABLE.map(([y, value]) => `${34 + ((y - 1800) / 225) * 270},${204 - (value / 82) * 160}`).join(' ')}
              fill="none"
              stroke="#b23a38"
              strokeWidth="2.6"
            />
            <line
              x1={34 + ((year - 1800) / 225) * 270}
              y1="34"
              x2={34 + ((year - 1800) / 225) * 270}
              y2="204"
              stroke="#2b67a3"
              strokeDasharray="3 3"
            />
            <circle cx={34 + ((year - 1800) / 225) * 270} cy={204 - (population / 82) * 160} r="5" fill="#b23a38" stroke="#fffdf6" strokeWidth="2" />
            <text x="34" y="224" fontSize="7.5" fill="#6f6150">
              1800
            </text>
            <text x="284" y="224" fontSize="7.5" fill="#6f6150">
              2025
            </text>
            <text x="16" y="234" fontSize="7.5" fill="#6f6150">
              80 亿人口大约出现在 2022 年 11 月。
            </text>
          </g>
        </svg>
      ) : null}

      {step === 1 ? (
        <svg className="lv-svg pp-svg" viewBox="0 0 660 380" role="img" aria-label="尼日尔与日本人口金字塔">
          <rect x="10" y="10" width="640" height="360" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
          <text x="32" y="40" fontSize="13" fill="#2f261e">
            人口年龄结构：尼日尔 vs 日本
          </text>
          <text x="32" y="58" fontSize="8.5" fill="#6f6150">
            横条越长，该年龄段人口占比越大；每侧合计约 50%。
          </text>
          <g transform="translate(34 82)">
            <text x="126" y="0" textAnchor="middle" fontSize="11" fill="#b23a38">
              尼日尔
            </text>
            <text x="330" y="0" textAnchor="middle" fontSize="11" fill="#2b67a3">
              日本
            </text>
            {AGE_ROWS.map((row, index) => {
              const y = 22 + index * 40;
              const nigerScale = 2.35;
              const japanScale = 4.6;
              return (
                <g key={row.label}>
                  <text x="126" y={y + 12} textAnchor="middle" fontSize="8" fill="#6f6150">
                    {row.label}
                  </text>
                  <rect x={120 - row.nigerMale * nigerScale} y={y} width={row.nigerMale * nigerScale} height="11" fill="#b23a38" opacity="0.72" />
                  <rect x="120" y={y} width={row.nigerFemale * nigerScale} height="11" fill="#c9771a" opacity="0.62" />
                  <rect x={330 - row.japanMale * japanScale} y={y} width={row.japanMale * japanScale} height="11" fill="#2b67a3" opacity="0.72" />
                  <rect x="330" y={y} width={row.japanFemale * japanScale} height="11" fill="#3d7a4f" opacity="0.58" />
                </g>
              );
            })}
            <text x="60" y="284" textAnchor="middle" fontSize="8" fill="#6f6150">
              男
            </text>
            <text x="190" y="284" textAnchor="middle" fontSize="8" fill="#6f6150">
              女
            </text>
            <text x="276" y="284" textAnchor="middle" fontSize="8" fill="#6f6150">
              男
            </text>
            <text x="390" y="284" textAnchor="middle" fontSize="8" fill="#6f6150">
              女
            </text>
          </g>
          <g transform="translate(436 96)">
            <rect width="188" height="96" rx="8" fill="#f8f1e3" stroke="#cdbfa8" />
            <text x="14" y="20" fontSize="9" fill="#6f6150">
              尼日尔
            </text>
            <text x="14" y="38" fontSize="12" fill="#b23a38">
              年轻型
            </text>
            <text x="14" y="56" fontSize="8" fill="#6f6150">
              0–14 岁约占 49%
            </text>
            <text x="14" y="70" fontSize="8" fill="#6f6150">
              自然增长率约 3.7%
            </text>
            <text x="14" y="84" fontSize="8" fill="#6f6150">
              中位年龄约 15 岁
            </text>
          </g>
          <g transform="translate(436 208)">
            <rect width="188" height="96" rx="8" fill="#f8f1e3" stroke="#cdbfa8" />
            <text x="14" y="20" fontSize="9" fill="#6f6150">
              日本
            </text>
            <text x="14" y="38" fontSize="12" fill="#2b67a3">
              老龄型
            </text>
            <text x="14" y="56" fontSize="8" fill="#6f6150">
              65 岁以上约占 29%
            </text>
            <text x="14" y="70" fontSize="8" fill="#6f6150">
              自然增长率约 -0.5%
            </text>
            <text x="14" y="84" fontSize="8" fill="#6f6150">
              中位年龄约 49 岁
            </text>
          </g>
        </svg>
      ) : null}

      {step === 2 ? (
        <svg className="lv-svg pp-svg" viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label="世界人口分布">
          <defs>
            <radialGradient id="pp-dense">
              <stop offset="0%" stopColor="#b23a38" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#b23a38" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="pp-sparse">
              <stop offset="0%" stopColor="#2b67a3" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#2b67a3" stopOpacity="0" />
            </radialGradient>
            <clipPath id="pp-land">
              <path d={landPath} />
            </clipPath>
          </defs>
          <rect x="10" y="10" width={MAP_W - 20} height={MAP_H - 20} rx="12" fill="#e3edf0" stroke="#b7a98f" />
          <path d={landPath} fill="#efe4c8" stroke="#6f6150" strokeWidth="0.9" strokeLinejoin="round" />
          {showDensity ? (
            <g clipPath="url(#pp-land)">
              {REGIONS.map((item) => {
                const center = projection([item.lon, item.lat]);
                if (!center) return null;
                return (
                  <ellipse
                    key={item.key}
                    cx={center[0]}
                    cy={center[1]}
                    rx={(item.rx / 360) * MAP_W * 1.25}
                    ry={(item.ry / 180) * MAP_H * 1.5}
                    fill={item.kind === 'dense' ? 'url(#pp-dense)' : 'url(#pp-sparse)'}
                  />
                );
              })}
            </g>
          ) : null}
          {DOTS.map((dot, index) => {
            const point = projection([dot.x, dot.y]);
            if (!point) return null;
            const active = dot.region === selectedRegion;
            return (
              <circle
                key={index}
                cx={point[0]}
                cy={point[1]}
                r={active ? 1.7 : 1.15}
                fill={dot.dense ? '#b23a38' : '#2b67a3'}
                fillOpacity={active ? 0.85 : 0.42}
              />
            );
          })}
          {REGIONS.map((item) => {
            const center = projection([item.lon, item.lat]);
            if (!center) return null;
            const active = item.key === selectedRegion;
            return (
              <g key={item.key} onClick={() => pickRegion(item)} style={{ cursor: 'pointer' }}>
                <circle cx={center[0]} cy={center[1]} r={active ? 7 : 4.5} fill={active ? '#b23a38' : '#fffdf6'} stroke={item.kind === 'dense' ? '#b23a38' : '#2b67a3'} strokeWidth="1.4" />
                {showLabels ? (
                  <text x={center[0] + 9} y={center[1] - 5} fontSize={active ? 10 : 8} fill={active ? '#b23a38' : '#4a3f34'}>
                    {item.zh}
                  </text>
                ) : null}
              </g>
            );
          })}
          <text x="24" y="34" fontSize="9" fill="#6f6150">
            红点：四大稠密区 · 蓝点：稀疏区 · 点大小仅示意
          </text>
        </svg>
      ) : null}

      {step === 3 ? (
        <svg className="lv-svg pp-svg" viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label="三大人种分布与迁移">
          <defs>
            <clipPath id="pp-race-land">
              <path d={landPath} />
            </clipPath>
            <marker id="pp-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="#6f6150" />
            </marker>
          </defs>
          <rect x="10" y="10" width={MAP_W - 20} height={MAP_H - 20} rx="12" fill="#e3edf0" stroke="#b7a98f" />
          <path d={landPath} fill="#efe4c8" stroke="#6f6150" strokeWidth="0.9" strokeLinejoin="round" />
          {raceLayer ? (
            <g clipPath="url(#pp-race-land)" opacity="0.68">
              <rect x="330" y="90" width="220" height="110" fill="#d8a84a" />
              <rect x="34" y="78" width="130" height="86" fill="#c9d4e0" />
              <rect x="288" y="100" width="90" height="60" fill="#c9d4e0" />
              <rect x="170" y="200" width="120" height="96" fill="#8a5a3a" />
              <rect x="80" y="160" width="70" height="46" fill="#d8a84a" />
              <rect x="60" y="70" width="130" height="50" fill="#d8a84a" />
            </g>
          ) : null}
          {raceLayer ? (
            <g stroke="#6f6150" strokeWidth="1.4" fill="none" markerEnd="url(#pp-arrow)" opacity="0.7">
              <path d="M420,250 Q360,214 300,190" />
              <path d="M330,120 Q250,90 150,96" />
              <path d="M300,160 Q260,210 230,260" />
              <path d="M110,110 Q80,108 46,116" />
              <path d="M500,140 Q560,160 590,210" />
            </g>
          ) : null}
          <text x="24" y="34" fontSize="10" fill="#6f6150">
            {raceLayer ? '三大人种分布（教材传统分类，仅作示意）与早期迁移方向' : '打开“人种分布”图层，看看三大类群的分布。'}
          </text>
          <g transform="translate(430 268)">
            <rect width="194" height="86" rx="8" fill="#fffdf6" stroke="#cdbfa8" />
            <circle cx="16" cy="18" r="5" fill="#d8a84a" />
            <text x="28" y="21" fontSize="8.5" fill="#2f261e">
              黄色人种：东亚、东南亚、美洲原住民
            </text>
            <circle cx="16" cy="40" r="5" fill="#c9d4e0" />
            <text x="28" y="43" fontSize="8.5" fill="#2f261e">
              白色人种：欧洲、西亚、南亚、北非
            </text>
            <circle cx="16" cy="62" r="5" fill="#8a5a3a" />
            <text x="28" y="65" fontSize="8.5" fill="#2f261e">
              黑色人种：撒哈拉以南非洲
            </text>
          </g>
        </svg>
      ) : null}
      <div className="lv-hud">
        <div className="lv-hud-card">
          <span>
            {step === 0 ? '世界人口' : step === 1 ? '年龄结构' : step === 2 ? '稠密区' : '人种图层'}
          </span>
          <b>
            {step === 0
              ? `${fmt(population, 2)} 亿`
              : step === 1
                ? '尼日尔 / 日本'
                : step === 2
                  ? region.zh
                  : raceLayer
                    ? '已叠加'
                    : '未叠加'}
          </b>
          <span className="lv-mono">
            {step === 0 ? `${Math.round(year)} 年` : step === 2 ? (region.kind === 'dense' ? '稠密' : '稀疏') : '示意数据'}
          </span>
        </div>
      </div>
      {hint ? <p className="pp-toast">{hint}</p> : null}
    </div>
  );

  const notes = (
    <>
      <LessonNotesHead
        step={step}
        total={STEPS.length}
        title={STEPS[step]}
        lead={
          [
            '1800 年世界人口约 10 亿，2022 年 11 月达到 80 亿；增长越来越快，但近年开始放缓。',
            '尼日尔是年轻型人口，日本是老龄型人口；年龄金字塔的形状，能读出出生率与寿命。',
            '亚洲东部和南部、欧洲西部、北美洲东部人口稠密；沙漠、雨林、高原和极地人口稀少。',
            '三大人种的划分是历史形成的传统说法；人群迁移与交流从未停止，分布也在变化。',
          ][step]
        }
      />
      <div className="n-body">
        {step === 0 ? (
          <>
            <ControlSection title="拨动时间轴" note="看红点一格一格亮起">
              <TickSlider label="年份" value={Math.round(year)} min={1800} max={2025} step={1} unit="年" onChange={(value) => patch({ year: value })} />
              <div className="pp-progress">
                <i style={{ width: `${(population / 82) * 100}%` }} />
              </div>
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="世界人口" value={fmt(population, 2)} unit="亿" tone="red" />
              <Readout label="自然增长率" value={fmt(growth)} unit="%" tone="blue" />
              <Readout label="比 1800 年" value={`×${fmt(population / 10, 1)}`} tone="amber" />
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <ControlSection title="两座国家，两种形状" note="年轻型 / 老龄型">
              <div className="pp-pyramid-legend">
                <span>
                  <i className="niger" /> 尼日尔：年轻型
                </span>
                <span>
                  <i className="japan" /> 日本：老龄型
                </span>
              </div>
              <p className="pp-mini">
                尼日尔 0–14 岁约占 49%，日本 65 岁以上约占 29%。这决定了学校、医院和养老的需求。
              </p>
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="尼日尔中位年龄" value={15} unit="岁" tone="red" />
              <Readout label="日本中位年龄" value={49} unit="岁" tone="blue" />
              <Readout label="寿命差" value="约 20" unit="年" tone="amber" />
            </div>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <ControlSection title="找一找稠密与稀疏" note="点地图标记或下面按钮">
              <PresetPills
                items={REGIONS.map((item) => ({ key: item.key, label: item.zh }))}
                active={selectedRegion}
                onSelect={(key) => {
                  const item = REGIONS.find((entry) => entry.key === key);
                  if (item) pickRegion(item);
                }}
              />
              <ToggleSwitch checked={showDensity} onChange={(value) => patch({ showDensity: value })} label="显示密度晕渲" hint="红=稠密，蓝=稀疏" />
              <ToggleSwitch checked={showLabels} onChange={setShowLabels} label="显示区域名称" />
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="当前区域" value={region.zh} tone={region.kind === 'dense' ? 'red' : 'blue'} />
              <Readout label="类型" value={region.kind === 'dense' ? '稠密区' : '稀疏区'} tone="amber" />
              <Readout label="世界人口" value="80" unit="亿" tone="green" />
            </div>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <ControlSection title="叠加人种分布" note="教材传统分类，仅作示意">
              <ToggleSwitch checked={raceLayer} onChange={(value) => patch({ raceLayer: value })} label="显示三大人种分布" />
              <p className="pp-mini">
                人群的分布是长期迁移、通婚和交流的结果；用“三大类群”概括世界人口，只是一种简化的教学说法。
              </p>
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="黄色人种" value="东亚 / 美洲" tone="amber" />
              <Readout label="白色人种" value="欧洲 / 西亚" tone="blue" />
              <Readout label="黑色人种" value="撒哈拉以南" tone="red" />
            </div>
          </>
        ) : null}

        <LessonPoints page={page} step={step} />
        <LessonThink page={page} note={hint || '看人口分布，不要只背“哪里多”；把气候、地形、水源和历史放到一起解释。'} />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return <LessonBook runtime={runtime} stage={stage} notes={notes} onTogglePlay={() => engine.togglePlay?.()} />;
}
