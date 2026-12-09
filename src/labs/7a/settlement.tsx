import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TheaterViewOption } from '@/contracts/scene3d';
import { pageBySlug } from '@/data/catalog';
import {
  ControlSection,
  PresetPills,
  Readout,
  TickSlider,
  ToggleSwitch,
} from '@/components/lab/ConsolePanel';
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
import './settlement.css';

const page = pageBySlug.get('settlement')!;

const STEPS = ['乡村与城镇', '世界城镇化', '在河谷里选址', '聚落与文化保护'] as const;

const VIEWS: TheaterViewOption[] = [
  ['overview', '河谷全景', '全景'],
  ['valley', '沿河谷看', '河谷'],
  ['river', '贴近河岸', '河岸'],
  ['heritage', '看传统村落', '古村'],
];

interface SiteDef {
  key: string;
  zh: string;
  x: number;
  z: number;
  factor: number;
  scores: readonly [number, number, number, number, number, number];
  summary: string;
}

const SITES: readonly SiteDef[] = [
  {
    key: 'riverside',
    zh: '河边平地',
    x: 1.6,
    z: 1.8,
    factor: 1,
    scores: [5, 5, 2, 5, 4, 4],
    summary: '地形平坦、取水方便，但洪水风险最高。',
  },
  {
    key: 'terrace',
    zh: '缓坡台地',
    x: -5.2,
    z: 4.1,
    factor: 0.72,
    scores: [4, 3, 4, 3, 4, 3],
    summary: '地势略高、洪水风险低，取水要多走一段路。',
  },
  {
    key: 'hill',
    zh: '山坡',
    x: 5.4,
    z: -2.8,
    factor: 0.36,
    scores: [1, 2, 5, 1, 3, 2],
    summary: '不易受洪水威胁，但坡陡、耕地少、交通不便。',
  },
];

const CONDITIONS = ['地形平坦', '水源充足', '洪水安全', '耕地肥沃', '气候适宜', '交通便利'] as const;

const customSiteAt = (x: number, z: number, name: string): SiteDef => {
  const flat = clamp(Math.round(5 - Math.max(0, z - 1.5) * 0.45 - Math.max(0, -z) * 0.9), 1, 5);
  const water = clamp(Math.round(5 - Math.abs(z - 2.5) * 0.8 - Math.abs(x) * 0.05), 1, 5);
  const flood = clamp(Math.round(5 - Math.max(0, z) * 1.5), 1, 5);
  const farm = clamp(Math.round(5 - Math.max(0, -z) * 0.9 - Math.max(0, z - 1) * 0.35 - Math.abs(x) * 0.04), 1, 5);
  const climate = clamp(Math.round(4 - Math.abs(z - 2) * 0.25 - Math.abs(x) * 0.03), 1, 5);
  const traffic = clamp(Math.round(5 - Math.abs(x) * 0.18 - Math.max(0, -z) * 0.5), 1, 5);
  const scores: [number, number, number, number, number, number] = [flat, water, flood, farm, climate, traffic];
  const summary =
    flood <= 2
      ? '靠河近、取水方便，但地势低，洪水风险高。'
      : flood >= 4 && flat >= 4
        ? '地势较高又较平坦，洪水风险低，但取水要多走一段路。'
        : '位置居中，需在取水、耕地和防洪之间权衡。';
  return {
    key: 'custom',
    zh: name || '自选地块',
    x,
    z,
    factor: 0.5,
    scores,
    summary,
  };
};

interface HeritageDef {
  key: string;
  zh: string;
  place: string;
  feature: string;
  note: string;
  color: string;
}

const HERITAGES: readonly HeritageDef[] = [
  {
    key: 'hongcun',
    zh: '宏村',
    place: '安徽黟县',
    feature: '水圳绕村 · 白墙黛瓦',
    note: '把溪水引进村落，家家门前有活水，是古代水利与聚落规划的结合。',
    color: '#8aa2a6',
  },
  {
    key: 'tulou',
    zh: '福建土楼',
    place: '福建永定',
    feature: '圆形夯土 · 聚族而居',
    note: '厚墙、单门、向心天井，既能防御，也方便宗族共同生活。',
    color: '#c9771a',
  },
  {
    key: 'pingyao',
    zh: '平遥古城',
    place: '山西平遥',
    feature: '城墙围合 · 街巷棋盘',
    note: '完整的明清县城格局，城墙、票号、民居共同记录了晋商历史。',
    color: '#b23a38',
  },
  {
    key: 'lijiang',
    zh: '丽江古城',
    place: '云南丽江',
    feature: '三河穿城 · 依水而建',
    note: '不设城墙，水网与街巷自由生长，是高原水乡式聚落的代表。',
    color: '#3d7a4f',
  },
];

const INITIAL_EXTRA = {
  urbanYear: 1975,
  siteChoice: 'riverside',
  floodToggle: false,
  heritageKey: '',
};

const URBAN_TABLE: ReadonlyArray<readonly [number, number]> = [
  [1950, 29.6],
  [1960, 33.8],
  [1970, 36.6],
  [1980, 39.4],
  [1990, 43.0],
  [2000, 46.7],
  [2010, 51.7],
  [2020, 56.2],
  [2025, 57.5],
];

const urbanRate = (year: number): number => {
  const y = Math.max(1950, Math.min(2025, year));
  for (let index = 1; index < URBAN_TABLE.length; index += 1) {
    const [y0, v0] = URBAN_TABLE[index - 1];
    const [y1, v1] = URBAN_TABLE[index];
    if (y <= y1) return v0 + ((v1 - v0) * (y - y0)) / (y1 - y0);
  }
  return URBAN_TABLE[URBAN_TABLE.length - 1][1];
};

const CN_TABLE: ReadonlyArray<readonly [number, number]> = [
  [1950, 11.8],
  [1970, 17.4],
  [1990, 26.4],
  [2000, 35.9],
  [2010, 49.9],
  [2020, 63.9],
  [2025, 66.5],
];

const cnRate = (year: number): number => {
  const y = Math.max(1950, Math.min(2025, year));
  for (let index = 1; index < CN_TABLE.length; index += 1) {
    const [y0, v0] = CN_TABLE[index - 1];
    const [y1, v1] = CN_TABLE[index];
    if (y <= y1) return v0 + ((v1 - v0) * (y - y0)) / (y1 - y0);
  }
  return CN_TABLE[CN_TABLE.length - 1][1];
};

const clamp = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, value));
const fmt = (value: number, digits = 1): string => value.toFixed(digits);

export default function SettlementLab() {
  const [compareChina, setCompareChina] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [hint, setHint] = useState('');
  const [dragging, setDragging] = useState(false);
  const chartRef = useRef<SVGSVGElement>(null);
  const playRef = useRef<() => void>(() => {});
  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA,
    legend: (stepIndex) =>
      stepIndex === 2
        ? [
            ['河流', '#2b67a3', 'line'],
            ['宜居地块', '#3d7a4f', 'fill'],
            ['洪水范围', '#8a4f6e', 'fill'],
          ]
        : [
            ['乡村', '#a9bf8c', 'fill'],
            ['城镇', '#c8695a', 'fill'],
            ['道路', '#6f6150', 'line'],
          ],
    onPlay: (stepIndex) => {
      if (stepIndex === 0 || stepIndex === 1) playRef.current();
    },
    onReset: () => {
      setCompareChina(true);
      setShowLabels(true);
      setHint('');
    },
  });
  const { state, engine, patchExtra } = runtime;
  playRef.current = () => engine.togglePlay?.();
  const patchRef = useRef(patchExtra);
  patchRef.current = patchExtra;

  const urbanYear = numOf(state, 'urbanYear', 1975);
  const siteChoice = strOf(state, 'siteChoice', 'riverside');
  const floodToggle = boolOf(state, 'floodToggle', false);
  const heritageKey = strOf(state, 'heritageKey', '');
  const step = state.step;
  const customX = numOf(state, 'siteX', 0);
  const customZ = numOf(state, 'siteZ', 0);
  const customName = strOf(state, 'siteName', '自选地块');
  const customSite = useMemo<SiteDef>(
    () => customSiteAt(customX, customZ, customName),
    [customX, customZ, customName],
  );
  const selectedSite = siteChoice === 'custom' ? customSite : SITES.find((site) => site.key === siteChoice) ?? SITES[0];
  const selectedHeritage = HERITAGES.find((item) => item.key === heritageKey) ?? HERITAGES[0];
  const progress = clamp((urbanYear - 1950) / 75, 0, 1);
  const worldRate = urbanRate(urbanYear);
  const chinaRate = cnRate(urbanYear);
  const flooded = floodToggle && (siteChoice === 'custom' ? customSite.scores[2] <= 2 : siteChoice !== 'hill');

  useEffect(() => {
    if (state.step === 0) {
      patchRef.current({ urbanYear: 1975, siteChoice: 'riverside', floodToggle: false, heritageKey: '' });
      engine.setView('valley');
    } else if (state.step === 1) {
      engine.setView('overview');
    } else if (state.step === 2) {
      patchRef.current({ siteChoice: 'riverside', floodToggle: false });
      engine.setView('river');
    } else {
      patchRef.current({ heritageKey: heritageKey || 'hongcun' });
      engine.setView('heritage');
    }
    setHint('');
    // 仅在切步时对齐 3D 默认机位与字段
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, state.resetSeq]);

  const patch = useCallback((partial: Record<string, unknown>) => patchRef.current(partial), []);

  const pickSite = (site: SiteDef) => {
    patch({ siteChoice: site.key, siteX: site.x, siteZ: site.z, siteName: site.zh });
    setHint(`${site.zh}：${site.summary}`);
    engine.setView('river');
  };

  const pickHeritage = (item: HeritageDef) => {
    patch({ heritageKey: item.key });
    setHint(`${item.zh}（${item.place}）：${item.note}`);
    engine.setView('heritage');
  };

  const yearFromPointer = (event: React.PointerEvent<SVGSVGElement>): number => {
    const svg = chartRef.current;
    if (!svg) return urbanYear;
    const rect = svg.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 660;
    return Math.round(1950 + clamp((x - 54) / 552, 0, 1) * 75);
  };

  const stage = (
    <div className={`lv-stage st-stage${runtime.paused2d ? ' paused' : ''}`}>
      {step === 0 ? (
        <svg className="lv-svg st-svg" viewBox="0 0 660 380" role="img" aria-label="乡村到城镇的河谷景观">
          <defs>
            <linearGradient id="st-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#dfeaf0" />
              <stop offset="100%" stopColor="#f4ead6" />
            </linearGradient>
            <linearGradient id="st-water" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#b4cfda" />
              <stop offset="100%" stopColor="#94b6c8" />
            </linearGradient>
          </defs>
          <rect width="660" height="380" rx="10" fill="url(#st-sky)" />
          <circle cx="560" cy="66" r="28" fill="#e5b45a" opacity="0.75" />
          <path d="M0,190 L110,124 L210,176 L330,108 L470,180 L570,140 L660,178 L660,380 L0,380 Z" fill="#cfd9b8" />
          <path d="M0,238 Q120,214 220,242 T440,236 T660,250 L660,380 L0,380 Z" fill="#e6d7ae" />
          <path d="M0,300 Q120,282 240,306 T470,300 T660,310 L660,338 Q470,326 300,336 T0,326 Z" fill="url(#st-water)" stroke="#6f8f9b" />
          <path d="M0,344 Q140,326 260,350 T520,344 T660,352" fill="none" stroke="#b9a37f" strokeWidth="12" opacity={0.35 + progress * 0.4} />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => {
            const x = 44 + index * 78;
            const height = 18 + progress * (34 + (index % 4) * 26);
            const y = 264 - height;
            return (
              <g key={`tower-${index}`} opacity={progress > 0.05 ? 1 : 0}>
                <rect x={x} y={y} width={30 + (index % 3) * 6} height={height + 40} fill={index % 2 ? '#b9a9a0' : '#c7b3a3'} stroke="#6f6150" strokeWidth="0.7" />
                {[0, 1, 2, 3].map((row) => (
                  <rect key={row} x={x + 5} y={y + 8 + row * 15} width={8} height={6} fill="#fff8ec" opacity="0.75" />
                ))}
              </g>
            );
          })}
          {[0, 1, 2, 3, 4].map((index) => {
            const x = 42 + index * 40;
            const opacity = clamp(1 - progress * 1.6, 0, 1);
            return (
              <g key={`house-${index}`} opacity={opacity}>
                <rect x={x} y={252} width="30" height="22" fill="#f6efe0" stroke="#6f6150" strokeWidth="0.8" />
                <path d={`M${x - 5},252 L${x + 15},236 L${x + 35},252 Z`} fill="#c8695a" stroke="#6f6150" strokeWidth="0.7" />
                <rect x={x + 11} y={260} width="8" height="14" fill="#c9771a" opacity="0.35" />
              </g>
            );
          })}
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <g key={`field-${index}`} opacity={clamp(1 - progress * 1.1, 0, 1)}>
              <path d={`M${60 + index * 18},286 l34,-7 M${60 + index * 18},296 l34,-7`} stroke="#86a46f" strokeWidth="2" />
            </g>
          ))}
          {[0, 1, 2, 3].map((index) => (
            <g key={`tree-${index}`} transform={`translate(${94 + index * 140} ${218 - (index % 3) * 14})`} opacity={clamp(1 - progress * 0.6, 0, 1)}>
              <path d="M0,0 v-12" stroke="#7b5a3c" strokeWidth="2" />
              <circle cx="0" cy="-18" r="9" fill="#a9bf8c" stroke="#6f6150" strokeWidth="0.7" />
            </g>
          ))}
          <g opacity={progress}>
            <rect x="330" y="188" width="90" height="18" rx="3" fill="#fffdf6" fillOpacity="0.7" stroke="#6f6150" strokeWidth="0.6" />
            <text x="375" y="201" textAnchor="middle" fontSize="9" fill="#6f6150">
              城镇化 {Math.round(progress * 100)}%
            </text>
          </g>
          {showLabels ? (
            <>
              <text x="86" y="360" fontSize="11" fill="#3d7a4f">
                乡村：农田、农舍、熟人社会
              </text>
              <text x="430" y="360" fontSize="11" fill="#b23a38">
                城镇：高楼、道路、服务业
              </text>
            </>
          ) : null}
          <text x="320" y="30" textAnchor="middle" fontSize="13" fill="#2f261e">
            {Math.round(urbanYear)} 年 · 同一条河谷
          </text>
        </svg>
      ) : null}

      {step === 1 ? (
        <svg
          ref={chartRef}
          className="lv-svg st-svg"
          viewBox="0 0 660 380"
          role="img"
          aria-label="世界城镇化曲线"
          onPointerDown={(event) => {
            setDragging(true);
            event.currentTarget.setPointerCapture(event.pointerId);
            patch({ urbanYear: yearFromPointer(event) });
          }}
          onPointerMove={(event) => {
            if (dragging) patch({ urbanYear: yearFromPointer(event) });
          }}
          onPointerUp={(event) => {
            setDragging(false);
            event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          style={{ cursor: 'ew-resize' }}
        >
          <rect x="10" y="10" width="640" height="360" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
          <text x="42" y="42" fontSize="15" fill="#2f261e">
            世界与中国城镇化率
          </text>
          <text x="42" y="60" fontSize="9" fill="#6f6150">
            城镇人口占总人口的比例 · 1950—2025
          </text>
          {[0, 20, 40, 60, 80].map((value) => {
            const y = 330 - (value / 80) * 244;
            return (
              <g key={value}>
                <line x1="54" y1={y} x2="606" y2={y} stroke="#e3d9c6" strokeWidth="0.8" />
                <text x="44" y={y + 3} textAnchor="end" fontSize="8" fill="#6f6150">
                  {value}%
                </text>
              </g>
            );
          })}
          {[1950, 1975, 2000, 2025].map((year) => {
            const x = 54 + ((year - 1950) / 75) * 552;
            return (
              <g key={year}>
                <line x1={x} y1="86" x2={x} y2="330" stroke="#f0e8d8" strokeWidth="0.8" />
                <text x={x} y="348" textAnchor="middle" fontSize="8" fill="#6f6150">
                  {year}
                </text>
              </g>
            );
          })}
          <polyline
            points={URBAN_TABLE.map(([year, value]) => `${54 + ((year - 1950) / 75) * 552},${330 - (value / 80) * 244}`).join(' ')}
            fill="none"
            stroke="#2b67a3"
            strokeWidth="2.6"
          />
          {compareChina ? (
            <polyline
              points={[
                [1950, 11.8],
                [1970, 17.4],
                [1990, 26.4],
                [2000, 35.9],
                [2010, 49.9],
                [2020, 63.9],
                [2025, 66.5],
              ]
                .map(([year, value]) => `${54 + ((year - 1950) / 75) * 552},${330 - (value / 80) * 244}`)
                .join(' ')}
              fill="none"
              stroke="#b23a38"
              strokeWidth="2.2"
              strokeDasharray="6 4"
            />
          ) : null}
          <line x1={54 + ((urbanYear - 1950) / 75) * 552} y1="86" x2={54 + ((urbanYear - 1950) / 75) * 552} y2="330" stroke="#c9771a" strokeWidth="1.4" strokeDasharray="4 3" />
          <circle cx={54 + ((urbanYear - 1950) / 75) * 552} cy={330 - (worldRate / 80) * 244} r="6" fill="#2b67a3" stroke="#fffdf6" strokeWidth="2" />
          {compareChina ? (
            <circle cx={54 + ((urbanYear - 1950) / 75) * 552} cy={330 - (chinaRate / 80) * 244} r="5" fill="#b23a38" stroke="#fffdf6" strokeWidth="2" />
          ) : null}
          <g transform="translate(430 44)">
            <line x1="0" y1="0" x2="20" y2="0" stroke="#2b67a3" strokeWidth="2.6" />
            <text x="26" y="4" fontSize="9" fill="#2f261e">
              世界
            </text>
            {compareChina ? (
              <>
                <line x1="76" y1="0" x2="96" y2="0" stroke="#b23a38" strokeWidth="2.2" strokeDasharray="6 4" />
                <text x="102" y="4" fontSize="9" fill="#2f261e">
                  中国
                </text>
              </>
            ) : null}
          </g>
          <rect x="404" y="78" width="188" height="54" rx="8" fill="#f8f1e3" stroke="#cdbfa8" />
          <text x="418" y="96" fontSize="9" fill="#6f6150">
            {Math.round(urbanYear)} 年
          </text>
          <text x="418" y="114" fontSize="12" fill="#2b67a3">
            世界 {fmt(worldRate)}%
          </text>
          {compareChina ? (
            <text x="500" y="114" fontSize="12" fill="#b23a38">
              中国 {fmt(chinaRate)}%
            </text>
          ) : null}
        </svg>
      ) : null}

      {step === 2 ? (
        <svg
          className="lv-svg st-svg"
          viewBox="0 0 660 380"
          role="img"
          aria-label="河谷选址"
          onPointerDown={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const x = ((event.clientX - rect.left) / rect.width) * 660;
            const y = ((event.clientY - rect.top) / rect.height) * 380;
            const worldX = clamp(((x - 330) / 330) * 12, -12, 12);
            const worldZ = clamp(((y - 190) / 190) * 8, -8, 8);
            const nearest = SITES.reduce((best, site) =>
              Math.hypot(site.x - worldX, site.z - worldZ) < Math.hypot(best.x - worldX, best.z - worldZ) ? site : best,
            SITES[0]);
            const px = Math.round(worldX * 10) / 10;
            const pz = Math.round(worldZ * 10) / 10;
            const picked = customSiteAt(px, pz, `自选 · ${nearest.zh}附近`);
            patch({ siteChoice: 'custom', siteX: px, siteZ: pz, siteName: picked.zh });
            setHint(`${picked.zh}：${picked.summary} 综合条件约 ${picked.scores.reduce((sum, value) => sum + value, 0)} / 30。`);
          }}
          style={{ cursor: 'crosshair' }}
        >
          <rect x="10" y="10" width="640" height="360" rx="12" fill="#f2ead7" stroke="#cdbfa8" />
          <path d="M10,110 Q140,86 230,124 T440,112 T650,138 L650,220 Q500,192 380,218 T120,214 T10,232 Z" fill="#cfd9b8" />
          <path d="M10,252 Q120,230 230,260 T450,250 T650,268 L650,316 Q480,298 340,314 T10,306 Z" fill="#e6d7ae" />
          <path d="M10,280 Q120,258 230,288 T450,278 T650,296" fill="none" stroke="#2b67a3" strokeWidth="16" strokeOpacity="0.6" />
          <path d="M10,280 Q120,258 230,288 T450,278 T650,296" fill="none" stroke="#94b6c8" strokeWidth="8" />
          <text x="92" y="270" fontSize="10" fill="#2b67a3">
            河流
          </text>
          {SITES.map((site) => {
            const x = 330 + (site.x / 12) * 330;
            const y = 190 + (site.z / 8) * 190;
            const active = siteChoice === site.key;
            return (
              <g key={site.key} onClick={(event) => { event.stopPropagation(); pickSite(site); }} style={{ cursor: 'pointer' }}>
                <circle cx={x} cy={y} r={active ? 13 : 9} fill={active ? '#b23a38' : '#fffdf6'} stroke={active ? '#b23a38' : '#6f6150'} strokeWidth="1.4" />
                <circle cx={x} cy={y} r="3" fill={active ? '#fff8ec' : '#b23a38'} />
                <text x={x + 16} y={y + 4} fontSize="10" fill={active ? '#b23a38' : '#4a3f34'}>
                  {site.zh}
                </text>
                {active && showLabels ? (
                  <g>
                    <rect x={x - 92} y={y - 58} width="184" height="36" rx="8" fill="#fffdf6" stroke="#cdbfa8" />
                    <text x={x - 80} y={y - 42} fontSize="8" fill="#6f6150">
                      地形 {site.scores[0]} · 水源 {site.scores[1]} · 洪水 {site.scores[2]}
                    </text>
                    <text x={x - 80} y={y - 30} fontSize="8" fill="#6f6150">
                      耕地 {site.scores[3]} · 气候 {site.scores[4]} · 交通 {site.scores[5]}
                    </text>
                  </g>
                ) : null}
              </g>
            );
          })}
          {siteChoice === 'custom'
            ? (() => {
                const x = 330 + (customSite.x / 12) * 330;
                const y = 190 + (customSite.z / 8) * 190;
                return (
                  <g>
                    <circle cx={x} cy={y} r="12" fill="#b23a38" stroke="#fffdf6" strokeWidth="2" />
                    <circle cx={x} cy={y} r="3.4" fill="#fff8ec" />
                    <text x={Math.min(x + 16, 520)} y={clamp(y - 14, 44, 368)} fontSize="10" fill="#b23a38">
                      {customSite.zh}
                    </text>
                  </g>
                );
              })()
            : null}
          {floodToggle ? (
            <g>
              <path d="M10,286 Q120,264 230,294 T450,284 T650,302 L650,338 Q480,320 340,336 T10,328 Z" fill="#8a4f6e" fillOpacity="0.32" stroke="#8a4f6e" strokeWidth="1" strokeDasharray="5 3" />
              <text x="470" y="324" fontSize="10" fill="#8a4f6e">
                洪水测试水位
              </text>
            </g>
          ) : null}
          <text x="24" y="36" fontSize="11" fill="#2f261e">
            在河谷里选一块地：点图任意位置
          </text>
          <text x="24" y="52" fontSize="8.5" fill="#6f6150">
            地形、水源、洪水、耕地、气候、交通，六项一起看。
          </text>
        </svg>
      ) : null}

      {step === 3 ? (
        <div className="st-heritage-grid">
          {HERITAGES.map((item) => (
            <button
              key={item.key}
              type="button"
              className={item.key === heritageKey ? 'st-heritage on' : 'st-heritage'}
              onClick={() => pickHeritage(item)}
            >
              <svg viewBox="0 0 160 110" aria-hidden="true">
                {item.key === 'hongcun' ? (
                  <>
                    <rect width="160" height="110" fill="#eef2ef" />
                    <path d="M18,74 Q46,64 72,72 T142,70" fill="none" stroke="#94b6c8" strokeWidth="6" />
                    <path d="M28,78 v-26 h24 v26 M58,78 v-32 h26 v32 M92,78 v-24 h24 v24" fill="#fffdf6" stroke="#6f6150" strokeWidth="1" />
                    <path d="M22,52 L40,42 L50,52 M54,46 L70,34 L84,46 M88,54 L104,44 L116,54" fill="#6f6150" />
                    <path d="M24,86 Q70,74 120,86" fill="none" stroke="#c8695a" strokeWidth="3" />
                  </>
                ) : null}
                {item.key === 'tulou' ? (
                  <>
                    <rect width="160" height="110" fill="#f3ead7" />
                    <ellipse cx="80" cy="72" rx="54" ry="28" fill="#d4ad78" stroke="#6f6150" />
                    <ellipse cx="80" cy="64" rx="40" ry="18" fill="#c9771a" fillOpacity="0.25" stroke="#6f6150" />
                    <path d="M42,64 v18 M60,56 v30 M80,52 v36 M100,56 v30 M118,64 v18" stroke="#6f6150" strokeWidth="0.8" />
                    <circle cx="80" cy="78" r="4" fill="#fffdf6" stroke="#6f6150" />
                  </>
                ) : null}
                {item.key === 'pingyao' ? (
                  <>
                    <rect width="160" height="110" fill="#f4e7d2" />
                    <path d="M22,80 V44 h116 v36" fill="#e6d7ae" stroke="#6f6150" strokeWidth="1" />
                    <path d="M18,44 h124 v-10 H18 Z" fill="#c8695a" stroke="#6f6150" />
                    <path d="M50,80 V58 h16 v22 M94,80 V58 h16 v22" fill="#fffdf6" stroke="#6f6150" />
                    <path d="M72,80 V50 h16 v30" fill="#6f6150" opacity="0.55" />
                    <path d="M22,90 h116" stroke="#6f6150" strokeDasharray="3 3" />
                  </>
                ) : null}
                {item.key === 'lijiang' ? (
                  <>
                    <rect width="160" height="110" fill="#eef2ef" />
                    <path d="M0,84 Q40,72 80,82 T160,80 L160,110 L0,110 Z" fill="#a9bf8c" />
                    <path d="M10,66 Q46,56 82,64 T150,62 M20,76 Q56,68 90,74 T140,72" fill="none" stroke="#94b6c8" strokeWidth="4" />
                    <path d="M46,62 v-22 h18 v22 M84,66 v-26 h20 v26 M118,60 v-18 h16 v18" fill="#fffdf6" stroke="#6f6150" />
                    <path d="M40,40 L55,30 L70,40 M78,40 L94,28 L110,40 M112,42 L126,34 L138,42" fill="#c8695a" stroke="#6f6150" />
                  </>
                ) : null}
              </svg>
              <b>{item.zh}</b>
              <small>{item.place}</small>
              <em>{item.feature}</em>
            </button>
          ))}
        </div>
      ) : null}

      <div className="lv-hud">
        <div className="lv-hud-card">
          <span>
            {step === 0 ? '城镇化率' : step === 1 ? '世界 / 中国' : step === 2 ? '村址评分' : '保护对象'}
          </span>
          <b>
            {step === 0
              ? `${Math.round(progress * 100)}%`
              : step === 1
                ? `${fmt(worldRate)}% / ${fmt(chinaRate)}%`
                : step === 2
                  ? `${selectedSite.scores.reduce((sum, value) => sum + value, 0)} / 30`
                  : selectedHeritage.zh}
          </b>
          <span className="lv-mono">
            {step === 2 ? `${selectedSite.zh} · ${flooded ? '洪水风险高' : '洪水风险可控'}` : `${Math.round(urbanYear)} 年`}
          </span>
        </div>
      </div>
      {hint ? <p className="st-toast">{hint}</p> : null}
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
            '乡村居民多从事农业生产，城镇高楼密集、道路成网，居民多从事工业和服务业。',
            '1950 年以来世界城镇化率持续上升；中国在 2000 年后进入快速城镇化阶段。',
            '聚落多形成在地形平坦、水源充足、土壤肥沃、交通便利的地方，洪水是要特别避开的灾害。',
            '传统村落是“人地关系”的活教材，保护它们不只是保房子，更是保一套生活方式。',
          ][step]
        }
      />
      <div className="n-body">
        {step === 0 ? (
          <>
            <ControlSection title="推着时间走" note="同一河谷，从乡村到城镇">
              <TickSlider label="年份" value={Math.round(urbanYear)} min={1950} max={2025} step={1} unit="年" onChange={(value) => patch({ urbanYear: value })} />
              <ToggleSwitch checked={showLabels} onChange={setShowLabels} label="显示对比标注" />
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="城镇化率" value={`${Math.round(progress * 100)}%`} tone="red" />
              <Readout label="年份" value={Math.round(urbanYear)} tone="blue" />
              <Readout label="景观" value={progress > 0.55 ? '城镇为主' : progress > 0.25 ? '城乡过渡' : '乡村为主'} tone="green" />
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <ControlSection title="拖动曲线上的年份" note="也可以点图">
              <TickSlider label="年份" value={Math.round(urbanYear)} min={1950} max={2025} step={1} unit="年" onChange={(value) => patch({ urbanYear: value })} />
              <ToggleSwitch checked={compareChina} onChange={setCompareChina} label="对比中国" hint="世界平均与中国曲线的差距" />
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="世界" value={fmt(worldRate)} unit="%" tone="blue" />
              <Readout label="中国" value={fmt(chinaRate)} unit="%" tone="red" />
              <Readout label="差值" value={fmt(chinaRate - worldRate)} unit="%" tone="amber" />
            </div>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <ControlSection title="六项条件" note="点地块或直接选村址">
              <PresetPills
                items={SITES.map((site) => ({ key: site.key, label: site.zh }))}
                active={siteChoice}
                onSelect={(key) => {
                  const site = SITES.find((entry) => entry.key === key);
                  if (site) pickSite(site);
                }}
              />
              <ToggleSwitch checked={floodToggle} onChange={(value) => patch({ floodToggle: value })} label="洪水测试" hint="看低洼处是否被淹" />
              <div className="st-conditions">
                {CONDITIONS.map((name, index) => (
                  <span key={name}>
                    <b>{name}</b>
                    <i>
                      <em style={{ width: `${(selectedSite.scores[index] / 5) * 100}%` }} />
                    </i>
                    <small>{selectedSite.scores[index]}/5</small>
                  </span>
                ))}
              </div>
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="村址" value={selectedSite.zh} tone="green" />
              <Readout label="综合" value={selectedSite.scores.reduce((sum, value) => sum + value, 0)} unit="/30" tone="amber" />
              <Readout label="洪水风险" value={flooded ? '高' : '可控'} tone={flooded ? 'red' : 'blue'} />
            </div>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <ControlSection title="选择一处传统村落" note="看建筑与自然环境的关系">
              <PresetPills
                items={HERITAGES.map((item) => ({ key: item.key, label: item.zh }))}
                active={heritageKey || 'hongcun'}
                onSelect={(key) => {
                  const item = HERITAGES.find((entry) => entry.key === key);
                  if (item) pickHeritage(item);
                }}
              />
              <p className="st-mini">{selectedHeritage.note}</p>
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="村落" value={selectedHeritage.zh} tone="red" />
              <Readout label="所在地" value={selectedHeritage.place} tone="amber" />
              <Readout label="特色" value={selectedHeritage.feature.split(' · ')[0]} tone="green" />
            </div>
          </>
        ) : null}

        <LessonPoints page={page} step={step} />
        <LessonThink page={page} note={hint || '选址时不要只盯着“平地”一个条件：水源、洪水、耕地和交通要一起权衡。'} />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return <LessonBook runtime={runtime} stage={stage} notes={notes} onTogglePlay={() => engine.togglePlay?.()} />;
}
