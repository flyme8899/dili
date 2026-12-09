/**
 * `/huline` 人口 · 一条看不见的分界线（八年级上册 8a-03）。
 *
 * 2D 舞台：
 * - 步骤 0「人口增长与政策」：1928—2020 人口总量曲线、占世界比重与生育政策时间轴；
 * - 步骤 1「年龄金字塔」：五普 / 六普 / 七普人口年龄金字塔，拖动分隔线对比；
 * - 步骤 2「胡焕庸线」：分县密度栅格 + 点子图 + 可平移 / 旋转的黑河—腾冲线，实时计算两侧面积与人口占比；
 * - 步骤 3「江苏 vs 青海」：两省人口密度与城镇化率对比。
 *
 * 3D 联动字段：censusYear（2000 / 2010 / 2020）、lineOffset、lineAngle、showDots、comparePair、view。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import {
  CENSUS,
  CENSUS_BY_YEAR,
  CHINA_ISLANDS,
  CHINA_MAIN,
  COMPARE_PAIRS,
  HU_LINE,
  POLICY_TIMELINE,
  POP_HISTORY,
  PROVINCES,
  PROVINCE_BY_ID,
  URBAN_RATE,
  hash2,
  huShares,
  isInChina,
  parseComparePair,
  popDensity,
  type CensusYear,
  type ComparePairKey,
  type LonLat,
} from '@/data/geo/chinaBase';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  BLUE,
  GREEN,
  INK,
  LAND,
  MiniBars,
  NotesBody,
  NotesHead,
  RED,
  SEA,
  SOFT,
  STAGE_H,
  STAGE_W,
  ChinaLabShell,
  ChinaMapFrame,
  ChinaRaster,
  ChinaStage,
  Graticule,
  clamp,
  createChinaProjection,
  pointsToPath,
  stagePoint,
  useChinaLesson,
  type RasterColor,
  type StageProj,
} from './_chinaShared';

const page = pageBySlug.get('huline')!;

const STEPS = ['人口增长与政策', '年龄金字塔', '胡焕庸线', '江苏 vs 青海'] as const;

const VIEWS: TheaterViewOption[] = [
  ['overview', '全景', '全景'],
  ['southeast', '东南稠密区', '东南'],
  ['northwest', '西北稀疏区', '西北'],
];

interface HulineExtra {
  censusYear: CensusYear;
  lineOffset: number;
  lineAngle: number;
  showDots: boolean;
  comparePair: ComparePairKey;
}

const INITIAL_EXTRA: HulineExtra = {
  censusYear: 2020,
  lineOffset: 0,
  lineAngle: 0,
  showDots: false,
  comparePair: 'JS-QH',
};

const STEP_DEFAULTS: Record<number, Partial<HulineExtra>> = {
  0: {},
  1: {},
  2: { lineOffset: 0, lineAngle: 0 },
  3: {},
};

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['人口总量', '#b23a38', 'line'],
    ['占世界比重', '#2b67a3', 'fill'],
    ['生育政策', '#c06f17', 'dot'],
  ],
  1: [
    ['0—14 岁', '#e5b45a', 'fill'],
    ['15—59 岁', '#3d7a4f', 'fill'],
    ['60 岁以上', '#8a4f6e', 'fill'],
  ],
  2: [
    ['人口稠密', '#c02818', 'fill'],
    ['人口稀疏', '#f2d7a0', 'fill'],
    ['胡焕庸线', '#c0392b', 'line'],
  ],
  3: [
    ['人口密度', '#d94a2a', 'fill'],
    ['城镇化率', '#4a7ab0', 'fill'],
    ['胡焕庸线', '#c0392b', 'line'],
  ],
};

const LEADS = [
  '我国是世界上人口最多的国家。1928 年人口约 4.7 亿，2020 年第七次全国人口普查约 14.1 亿。',
  '人口年龄构成在变化：0—14 岁少年儿童比重下降，60 岁以上老年人口比重上升。',
  '以黑河—腾冲一线为界，东南部人口多、密度大，西北部人口少、密度小。拖动这条线试试。',
  '同样在胡焕庸线两侧，江苏和青海的人口密度相差近百倍。',
];

/** 5 岁一组的年龄构成（%），按七普 / 六普 / 五普口径归一 */
const PYRAMID: Record<CensusYear, readonly number[]> = {
  2000: [7.2, 8.0, 7.7, 6.8, 7.4, 9.0, 9.4, 8.4, 7.0, 6.4, 5.6, 6.8, 4.6, 3.0, 1.6, 0.8, 0.2, 0.1],
  2010: [5.6, 5.4, 5.6, 7.4, 8.8, 8.4, 7.8, 8.4, 8.6, 7.6, 6.4, 6.7, 5.2, 3.8, 2.4, 1.2, 0.5, 0.2],
  2020: [5.2, 6.0, 6.4, 6.0, 6.6, 7.4, 8.2, 7.6, 6.8, 7.4, 7.6, 6.6, 5.6, 4.6, 3.4, 2.4, 1.5, 1.1],
};

const AGE_LABELS = [
  '0—4', '5—9', '10—14', '15—19', '20—24', '25—29', '30—34', '35—39',
  '40—44', '45—49', '50—54', '55—59', '60—64', '65—69', '70—74', '75—79',
  '80—84', '85+',
];

const CENSUS_YEARS: readonly CensusYear[] = [2000, 2010, 2020];

function readExtra(state: LabEngineState): HulineExtra {
  const rawYear = typeof state.censusYear === 'number' ? state.censusYear : 2020;
  const censusYear: CensusYear = rawYear <= 2005 ? 2000 : rawYear <= 2015 ? 2010 : 2020;
  const lineOffset =
    typeof state.lineOffset === 'number' && Number.isFinite(state.lineOffset)
      ? clamp(state.lineOffset, -14, 14)
      : 0;
  const lineAngle =
    typeof state.lineAngle === 'number' && Number.isFinite(state.lineAngle) ? clamp(state.lineAngle, -30, 30) : 0;
  const showDots = typeof state.showDots === 'boolean' ? state.showDots : false;
  const rawPair = typeof state.comparePair === 'string' ? state.comparePair : 'JS-QH';
  const comparePair = (COMPARE_PAIRS.find((p) => p.key === rawPair)?.key ?? 'JS-QH') as ComparePairKey;
  return { censusYear, lineOffset, lineAngle, showDots, comparePair };
}

function interpolatePop(year: number): number {
  const first = POP_HISTORY[0];
  const last = POP_HISTORY[POP_HISTORY.length - 1];
  if (year <= first.year) return first.popYi;
  if (year >= last.year) return last.popYi;
  for (let i = 0; i < POP_HISTORY.length - 1; i += 1) {
    const a = POP_HISTORY[i];
    const b = POP_HISTORY[i + 1];
    if (year >= a.year && year <= b.year) {
      const t = (year - a.year) / (b.year - a.year);
      return a.popYi + (b.popYi - a.popYi) * t;
    }
  }
  return last.popYi;
}

const DENSITY_MAX = 900;
/** 省级平均人口密度（人/km²，七普口径），避免用单点城市密度放大倍数 */
const PROVINCE_DENSITY: Readonly<Record<string, number>> = {
  JS: 790,
  QH: 8,
  GD: 700,
  XZ: 3,
  SD: 643,
  XJ: 16,
  HA: 595,
  NM: 20,
};

const HU_POLY_POINTS = 32;

/** 胡焕庸线按地理直线采样 32 点后再投影，避免屏幕坐标里用弦线产生偏移 */
function huLinePoint(t: number, offset: number, angleDeg: number): LonLat {
  const mx = (HU_LINE.a.lon + HU_LINE.b.lon) / 2;
  const my = (HU_LINE.a.lat + HU_LINE.b.lat) / 2;
  const dx = HU_LINE.b.lon - HU_LINE.a.lon;
  const dy = HU_LINE.b.lat - HU_LINE.a.lat;
  const rad = (angleDeg * Math.PI) / 180;
  const rdx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const rdy = dx * Math.sin(rad) + dy * Math.cos(rad);
  const cx = mx + Math.cos(rad + Math.PI / 2) * offset * 0.4;
  const cy = my + Math.sin(rad + Math.PI / 2) * offset * 0.4;
  return [cx + rdx * (t - 0.5), cy + rdy * (t - 0.5)];
}

function polylineDistance(points: ReadonlyArray<[number, number]>, x: number, y: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points.length - 1; i += 1) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / len2, 0, 1);
    best = Math.min(best, Math.hypot(x - (ax + dx * t), y - (ay + dy * t)));
  }
  return best;
}

function densityColor(density: number): RasterColor {
  const t = clamp(Math.log1p(density) / Math.log1p(DENSITY_MAX), 0, 1);
  const stops: [number, number, number][] = [
    [242, 215, 160],
    [232, 120, 64],
    [192, 40, 24],
  ];
  const [a, b, k] = t < 0.5 ? [stops[0], stops[1], t * 2] : [stops[1], stops[2], (t - 0.5) * 2];
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
    255,
  ];
}

// ───────────────────────── 步骤 0：人口增长曲线 ─────────────────────────
function GrowthChart({ year, onYear }: { year: number; onYear: (year: number) => void }) {
  const left = 108;
  const right = STAGE_W - 40;
  const top = 88;
  const bottom = STAGE_H - 150;
  const maxPop = 15;
  const x = (value: number) => left + ((value - 1928) / (2020 - 1928)) * (right - left);
  const y = (value: number) => bottom - (value / maxPop) * (bottom - top);

  const line = POP_HISTORY.map((item, index) => `${index === 0 ? 'M' : 'L'}${x(item.year).toFixed(1)},${y(item.popYi).toFixed(1)}`).join(' ');
  const area = `${line} L${x(2020).toFixed(1)},${bottom} L${x(1928).toFixed(1)},${bottom} Z`;
  const currentPop = interpolatePop(year);

  return (
    <svg className="cn8-svg" viewBox={`0 0 ${STAGE_W} ${STAGE_H}`} role="img" aria-label="1928—2020 中国人口增长曲线">
      <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill="#fffdf6" opacity="0.5" />
      {[0, 5, 10, 15].map((value) => (
        <g key={value}>
          <line x1={left} y1={y(value)} x2={right} y2={y(value)} stroke={INK} strokeOpacity="0.12" strokeWidth="0.7" />
          <text x={left - 10} y={y(value) + 4} fontSize="10.5" fill={SOFT} textAnchor="end" className="cn8-label cn8-plain">
            {value} 亿
          </text>
        </g>
      ))}
      {[1930, 1949, 1970, 1990, 2010, 2020].map((value) => (
        <text key={value} x={x(value)} y={bottom + 18} fontSize="10.5" fill={SOFT} textAnchor="middle" className="cn8-label cn8-plain">
          {value}
        </text>
      ))}
      <path d={area} fill={RED} fillOpacity="0.08" />
      <path d={line} fill="none" stroke={RED} strokeWidth="2.4" strokeLinejoin="round" />
      {POP_HISTORY.map((item) => (
        <g key={item.year} style={{ cursor: 'pointer' }} onPointerUp={() => onYear(item.year)}>
          <circle
            cx={x(item.year)}
            cy={y(item.popYi)}
            r={item.year === year ? 6 : 4}
            fill={item.year === year ? RED : '#fffdf6'}
            stroke={RED}
            strokeWidth="1.6"
          />
          {item.year === year ? null : (
            <text x={x(item.year)} y={y(item.popYi) - 10} fontSize="10" fill={INK} textAnchor="middle" className="cn8-label cn8-plain">
              {item.popYi}
            </text>
          )}
        </g>
      ))}
      <line x1={x(year)} y1={top} x2={x(year)} y2={bottom} stroke={BLUE} strokeWidth="1.2" strokeDasharray="4 4" />
      <text
        x={x(year) - 12}
        y={y(currentPop) - 12}
        fontSize="11"
        fill={BLUE}
        textAnchor="end"
        className="cn8-label cn8-plain"
      >
        {year} 年 · 约 {currentPop.toFixed(2)} 亿
      </text>

      <g transform={`translate(${left} ${bottom + 44})`}>
        <text x="0" y="0" fontSize="12" fill={INK} className="cn8-label cn8-plain">
          生育政策演变
        </text>
        {POLICY_TIMELINE.map((item, index) => (
          <g key={item.year} transform={`translate(${index * 190} 14)`}>
            <rect x="0" y="0" width="180" height="42" rx="8" fill="#fffdf6" stroke={INK} strokeOpacity="0.3" />
            <text x="10" y="17" fontSize="12" fill={RED} className="cn8-label cn8-plain">
              {item.year} 年
            </text>
            <text x="10" y="33" fontSize="11" fill={INK} className="cn8-label cn8-plain">
              {item.text}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}

// ───────────────────────── 步骤 1：年龄金字塔 ─────────────────────────
function Pyramid({
  yearA,
  yearB,
  split,
  onSplit,
}: {
  yearA: CensusYear;
  yearB: CensusYear;
  split: number;
  onSplit: (value: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef(false);
  const left = 120;
  const right = STAGE_W - 40;
  const top = 60;
  const bottom = STAGE_H - 70;
  const rowH = (bottom - top) / AGE_LABELS.length;
  const maxShare = 10;
  const center = (left + right) / 2;
  const half = (right - left) / 2;
  const dividerX = left + (right - left) * split;

  const bars = (year: CensusYear, side: -1 | 1) => {
    const raw = PYRAMID[year];
    const total = raw.reduce((sum, value) => sum + value, 0) || 1;
    return raw.map((value, index) => {
      const share = (value / total) * 100;
      const width = (share / maxShare) * half;
      const y = bottom - (index + 1) * rowH;
      const group = index < 3 ? '#e5b45a' : index < 12 ? GREEN : '#8a4f6e';
      return (
        <rect
          key={`${year}-${index}`}
          x={side < 0 ? center - width : center}
          y={y + 2}
          width={Math.max(1, width)}
          height={rowH - 4}
          rx="3"
          fill={group}
          opacity="0.88"
        />
      );
    });
  };

  return (
    <svg
      ref={svgRef}
      className="cn8-svg cn8-drag"
      viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
      role="img"
      aria-label="人口年龄金字塔对比"
      onPointerDown={(event) => {
        if (!svgRef.current) return;
        const [x] = stagePoint(event, svgRef.current, STAGE_W, STAGE_H);
        if (Math.abs(x - dividerX) < 26) {
          dragRef.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      }}
      onPointerMove={(event) => {
        if (!dragRef.current || !svgRef.current) return;
        const [x] = stagePoint(event, svgRef.current, STAGE_W, STAGE_H);
        onSplit(clamp((x - left) / (right - left), 0.08, 0.92));
      }}
      onPointerUp={() => {
        dragRef.current = false;
      }}
      onPointerCancel={() => {
        dragRef.current = false;
      }}
    >
      <defs>
        <clipPath id="hu-left">
          <rect x="0" y="0" width={dividerX} height={STAGE_H} />
        </clipPath>
        <clipPath id="hu-right">
          <rect x={dividerX} y="0" width={STAGE_W - dividerX} height={STAGE_H} />
        </clipPath>
      </defs>
      <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill="#fffdf6" opacity="0.5" />
      <line x1={center} y1={top} x2={center} y2={bottom} stroke={INK} strokeOpacity="0.25" />

      <g clipPath="url(#hu-left)">{bars(yearA, -1)}</g>
      <g clipPath="url(#hu-right)">{bars(yearB, 1)}</g>

      {AGE_LABELS.map((label, index) => (
        <text
          key={label}
          x={left - 12}
          y={bottom - (index + 0.5) * rowH + 4}
          fontSize="10"
          fill={SOFT}
          textAnchor="end"
          className="cn8-label cn8-plain"
        >
          {label}
        </text>
      ))}
      {[0, 2, 4, 6, 8, 10].map((value) => (
        <g key={value}>
          <text x={center - (value / maxShare) * half} y={bottom + 18} fontSize="10" fill={SOFT} textAnchor="middle" className="cn8-label cn8-plain">
            {value}%
          </text>
          <text x={center + (value / maxShare) * half} y={bottom + 18} fontSize="10" fill={SOFT} textAnchor="middle" className="cn8-label cn8-plain">
            {value}%
          </text>
        </g>
      ))}

      <line x1={dividerX} y1={top - 10} x2={dividerX} y2={bottom + 6} stroke={INK} strokeWidth="2" />
      <rect x={dividerX - 16} y={top - 26} width="32" height="18" rx="9" fill={INK} />
      <text x={dividerX} y={top - 13} fontSize="10" fill="#fffdf6" textAnchor="middle" className="cn8-label cn8-plain">
        ⇆
      </text>

      <text x={left} y={34} fontSize="13" fill={INK} className="cn8-label cn8-plain">
        {yearA} 年（{CENSUS_BY_YEAR.get(yearA)?.label}）
      </text>
      <text x={right} y={34} fontSize="13" fill={INK} textAnchor="end" className="cn8-label cn8-plain">
        {yearB} 年（{CENSUS_BY_YEAR.get(yearB)?.label}）
      </text>
      <text x={center} y={STAGE_H - 22} fontSize="11" fill={SOFT} textAnchor="middle" className="cn8-label cn8-plain">
        拖动中间的分隔线：左边是 {yearA} 年，右边是 {yearB} 年
      </text>
    </svg>
  );
}

// ───────────────────────── 步骤 2：胡焕庸线 ─────────────────────────
function HuMap({
  proj,
  year,
  offset,
  angle,
  showDots,
  onOffset,
  onAngle,
}: {
  proj: StageProj;
  year: CensusYear;
  offset: number;
  angle: number;
  showDots: boolean;
  onOffset: (value: number) => void;
  onAngle: (value: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ mode: 'move' | 'rotate'; startOffset: number; startAngle: number; baseDir: number } | null>(
    null,
  );
  const mainland = useMemo(() => pointsToPath(proj, CHINA_MAIN, true), [proj]);

  const dots = useMemo(() => {
    if (!showDots) return [] as { x: number; y: number; r: number }[];
    const step = 0.85;
    const cells: { lon: number; lat: number; weight: number }[] = [];
    let total = 0;
    for (let lat = 18.4; lat <= 53.7; lat += step) {
      for (let lon = 73.5; lon <= 134.6; lon += step) {
        if (!isInChina(lon, lat)) continue;
        const d = popDensity(lon, lat, year);
        cells.push({ lon, lat, weight: d });
        total += d;
      }
    }
    const count = Math.round((CENSUS_BY_YEAR.get(year)?.popYi ?? 14.12) * 100);
    const out: { x: number; y: number; r: number }[] = [];
    if (!cells.length || total <= 0) return out;
    let acc = 0;
    let index = 0;
    for (let i = 0; i < count; i += 1) {
      const target = ((i + 0.5) / count) * total;
      while (index < cells.length - 1 && acc + cells[index].weight < target) {
        acc += cells[index].weight;
        index += 1;
      }
      const cell = cells[index];
      const jx = (hash2(i * 3 + 1, 7) - 0.5) * step;
      const jy = (hash2(i * 5 + 2, 13) - 0.5) * step;
      const at = proj.project(cell.lon + jx, cell.lat + jy);
      if (at) out.push({ x: at[0], y: at[1], r: 1.5 });
    }
    return out;
  }, [proj, showDots, year]);

  const polyScreen = useMemo<[number, number][]>(() => {
    const out: [number, number][] = [];
    for (let i = 0; i < HU_POLY_POINTS; i += 1) {
      const [lon, lat] = huLinePoint(i / (HU_POLY_POINTS - 1), offset, angle);
      const at = proj.project(lon, lat);
      if (at) out.push(at);
    }
    return out;
  }, [angle, offset, proj]);
  const linePathD = polyScreen
    .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');
  const rawA = proj.project(huLinePoint(0, offset, angle)[0], huLinePoint(0, offset, angle)[1]);
  const rawB = proj.project(huLinePoint(1, offset, angle)[0], huLinePoint(1, offset, angle)[1]);
  const lineA = rawA ? ([clamp(rawA[0], 16, STAGE_W - 16), clamp(rawA[1], 16, STAGE_H - 16)] as [number, number]) : null;
  const lineB = rawB ? ([clamp(rawB[0], 16, STAGE_W - 16), clamp(rawB[1], 16, STAGE_H - 16)] as [number, number]) : null;
  const huA = proj.project(HU_LINE.a.lon, HU_LINE.a.lat);
  const huB = proj.project(HU_LINE.b.lon, HU_LINE.b.lat);

  const baseDir = Math.atan2(HU_LINE.b.lat - HU_LINE.a.lat, HU_LINE.b.lon - HU_LINE.a.lon);

  const pointerToLonLat = (event: { clientX: number; clientY: number }): LonLat | null => {
    if (!svgRef.current) return null;
    const [x, y] = stagePoint(event, svgRef.current, STAGE_W, STAGE_H);
    return proj.invert(x, y);
  };

  return (
    <svg
      ref={svgRef}
        className="cn8-svg cn8-drag"
        viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
        role="img"
        aria-label="中国人口密度与胡焕庸线"
        overflow="hidden"
        onPointerDown={(event) => {
          if (!svgRef.current) return;
          const [x, y] = stagePoint(event, svgRef.current, STAGE_W, STAGE_H);
          if (lineA && lineB) {
            const nearA = Math.hypot(x - lineA[0], y - lineA[1]) < 18;
            const nearB = Math.hypot(x - lineB[0], y - lineB[1]) < 18;
            if (nearA || nearB) {
              const at = proj.invert(x, y);
              dragRef.current = {
                mode: 'rotate',
                startOffset: offset,
                startAngle: angle,
                baseDir: at ? Math.atan2(at[1] - (HU_LINE.a.lat + HU_LINE.b.lat) / 2, at[0] - (HU_LINE.a.lon + HU_LINE.b.lon) / 2) : 0,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
              return;
            }
          }
          if (lineA && lineB) {
            const dist = polylineDistance(polyScreen, x, y);
            if (dist < 16) {
              dragRef.current = { mode: 'move', startOffset: offset, startAngle: angle, baseDir };
              event.currentTarget.setPointerCapture(event.pointerId);
            }
          }
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag) return;
          const at = pointerToLonLat(event);
          if (!at) return;
          const rad = (drag.startAngle * Math.PI) / 180;
          if (drag.mode === 'move') {
            const mx = (HU_LINE.a.lon + HU_LINE.b.lon) / 2;
            const my = (HU_LINE.a.lat + HU_LINE.b.lat) / 2;
            const ux = Math.cos(rad + Math.PI / 2);
            const uy = Math.sin(rad + Math.PI / 2);
            const cx = mx + Math.cos(rad + Math.PI / 2) * drag.startOffset * 0.4;
            const cy = my + Math.sin(rad + Math.PI / 2) * drag.startOffset * 0.4;
            const d = (at[0] - cx) * ux + (at[1] - cy) * uy;
            onOffset(clamp(Math.round((drag.startOffset + d / 0.4) * 2) / 2, -14, 14));
          } else {
            const mx = (HU_LINE.a.lon + HU_LINE.b.lon) / 2;
            const my = (HU_LINE.a.lat + HU_LINE.b.lat) / 2;
            const dir = Math.atan2(at[1] - my, at[0] - mx);
            const delta = ((dir - drag.baseDir) * 180) / Math.PI;
            const wrapped = ((((delta + 180) % 360) + 360) % 360) - 180;
            onAngle(clamp(Math.round((drag.startAngle + wrapped) * 2) / 2, -30, 30));
          }
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      >
        <Graticule proj={proj} opacity={0.1} />
        <path d={mainland} fill="none" stroke="#6b5a44" strokeWidth="1.2" strokeLinejoin="round" />
        {CHINA_ISLANDS.map((ring, index) => (
          <path key={index} d={pointsToPath(proj, ring, true)} fill="none" stroke="#6b5a44" strokeWidth="0.9" />
        ))}

        {dots.map((dot, index) => (
          <circle key={index} cx={dot.x} cy={dot.y} r={dot.r} fill="#7a1408" opacity="0.85" />
        ))}

        {polyScreen.length > 1 ? (
          <g>
            <path d={linePathD} fill="none" stroke="#c0392b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <path d={linePathD} fill="none" stroke="#ffd7d0" strokeWidth="1" strokeDasharray="6 5" />
            {lineA ? (
              <circle cx={lineA[0]} cy={lineA[1]} r="7" fill="#fffdf6" stroke="#c0392b" strokeWidth="2" style={{ cursor: 'grab' }} />
            ) : null}
            {lineB ? (
              <circle cx={lineB[0]} cy={lineB[1]} r="7" fill="#fffdf6" stroke="#c0392b" strokeWidth="2" style={{ cursor: 'grab' }} />
            ) : null}
          </g>
        ) : null}

        {huA ? (
          <g>
            <circle cx={huA[0]} cy={huA[1]} r="4" fill="#c0392b" stroke="#fffdf6" strokeWidth="1.2" />
            <text x={huA[0] + 7} y={huA[1] + 4} fontSize="11.5" fill={INK} className="cn8-label">
              {HU_LINE.a.name}
            </text>
          </g>
        ) : null}
        {huB ? (
          <g>
            <circle cx={huB[0]} cy={huB[1]} r="4" fill="#c0392b" stroke="#fffdf6" strokeWidth="1.2" />
            <text x={huB[0] - 7} y={huB[1] + 4} fontSize="11.5" fill={INK} textAnchor="end" className="cn8-label">
              {HU_LINE.b.name}
            </text>
          </g>
        ) : null}

        <text x={STAGE_W - 16} y={STAGE_H - 18} fontSize="12.5" fill={INK} textAnchor="end" className="cn8-label cn8-plain">
          拖动红线平移 · 拖两端圆点旋转 · {year} 年人口密度
        </text>
    </svg>
  );
}

// ───────────────────────── 步骤 3：两省对比 ─────────────────────────
function CompareMap({ proj, pair }: { proj: StageProj; pair: { a: string; b: string } }) {
  const mainland = useMemo(() => pointsToPath(proj, CHINA_MAIN, true), [proj]);
  const lineD = useMemo(() => {
    let d = '';
    for (let i = 0; i < HU_POLY_POINTS; i += 1) {
      const [lon, lat] = huLinePoint(i / (HU_POLY_POINTS - 1), 0, 0);
      const at = proj.project(lon, lat);
      if (at) d += `${i === 0 ? 'M' : 'L'}${at[0].toFixed(1)},${at[1].toFixed(1)}`;
    }
    return d;
  }, [proj]);
  const defs = [PROVINCE_BY_ID.get(pair.a), PROVINCE_BY_ID.get(pair.b)].filter(
    (def): def is NonNullable<typeof def> => Boolean(def),
  );

  return (
    <svg className="cn8-svg" viewBox={`0 0 ${STAGE_W} ${STAGE_H}`} role="img" aria-label="两省人口密度对比" overflow="hidden">
      <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill={SEA} opacity="0.4" />
      <Graticule proj={proj} />
      <path d={mainland} fill={LAND} stroke="#6b5a44" strokeWidth="1.2" strokeLinejoin="round" />
      {CHINA_ISLANDS.map((ring, index) => (
        <path key={index} d={pointsToPath(proj, ring, true)} fill={LAND} stroke="#6b5a44" strokeWidth="0.9" />
      ))}
      <path d={lineD} fill="none" stroke="#c0392b" strokeWidth="2.4" strokeDasharray="8 5" strokeLinejoin="round" />
      {defs.map((def, index) => {
        const at = proj.project(def.lon, def.lat);
        if (!at) return null;
        return (
          <g key={def.id}>
            <path d={pointsToPath(proj, def.ring, true)} fill={index === 0 ? '#d94a2a' : '#4a7ab0'} stroke={INK} strokeWidth="1" />
            <circle cx={at[0]} cy={at[1]} r="5" fill={index === 0 ? '#d94a2a' : '#4a7ab0'} stroke="#fffdf6" strokeWidth="1.2" />
            <text x={at[0] + 8} y={at[1] - 6} fontSize="12.5" fill={INK} className="cn8-label">
              {def.name}
            </text>
          </g>
        );
      })}
      <text x={STAGE_W - 16} y={STAGE_H - 18} fontSize="12.5" fill={INK} textAnchor="end" className="cn8-label cn8-plain">
        胡焕庸线两侧的两省对比
      </text>
    </svg>
  );
}

// ───────────────────────── 页面 ─────────────────────────
export default function HulineLab() {
  const rt = useChinaLesson({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: (step) => (STEP_DEFAULTS[step] ?? {}) as Record<string, unknown>,
  });
  const { state, patch } = rt;
  const extra = useMemo(() => readExtra(state), [state]);
  const [chartYear, setChartYear] = useState(2020);
  const [split, setSplit] = useState(0.5);
  const [compareYear, setCompareYear] = useState<CensusYear>(2010);

  const proj = useMemo(() => createChinaProjection(), []);
  const step = state.step;
  const census = CENSUS_BY_YEAR.get(extra.censusYear) ?? CENSUS[2];
  const shares = useMemo(
    () => huShares(extra.censusYear, extra.lineOffset, extra.lineAngle),
    [extra.censusYear, extra.lineAngle, extra.lineOffset],
  );
  const pair = useMemo(() => parseComparePair(extra.comparePair) ?? { a: 'JS', b: 'QH' }, [extra.comparePair]);
  const pairDefs = useMemo(
    () => [PROVINCE_BY_ID.get(pair.a), PROVINCE_BY_ID.get(pair.b)].filter((d): d is NonNullable<typeof d> => Boolean(d)),
    [pair.a, pair.b],
  );
  const pairDensities = useMemo(
    () =>
      pairDefs.map(
        (def) => PROVINCE_DENSITY[def.id] ?? Math.round(popDensity(def.lon, def.lat, extra.censusYear)),
      ),
    [extra.censusYear, pairDefs],
  );
  const densityColorAt = useCallback(
    (lon: number, lat: number): RasterColor | null => {
      if (!isInChina(lon, lat)) return null;
      return densityColor(popDensity(lon, lat, extra.censusYear));
    },
    [extra.censusYear],
  );

  useEffect(() => {
    if (compareYear === extra.censusYear) {
      setCompareYear(extra.censusYear === 2020 ? 2010 : 2020);
    }
  }, [compareYear, extra.censusYear]);

  const stage = (
    <ChinaStage
      paused={rt.paused2d}
      legend={LEGENDS[step] ?? LEGENDS[0]}
      hud={
        step === 2
          ? [
              ['东南面积', `${(shares.seAreaShare * 100).toFixed(0)}%`],
              ['东南人口', `${(shares.sePopShare * 100).toFixed(0)}%`],
              ['西北面积', `${(shares.nwAreaShare * 100).toFixed(0)}%`],
              ['西北人口', `${(shares.nwPopShare * 100).toFixed(0)}%`],
            ]
          : step === 3
            ? [
                [`${pairDefs[0]?.name ?? ''} 密度`, `${pairDensities[0] ?? 0} 人/km²`],
                [`${pairDefs[1]?.name ?? ''} 密度`, `${pairDensities[1] ?? 0} 人/km²`],
                ['普查年份', `${extra.censusYear} 年`],
              ]
            : [
                ['普查年份', `${census.year} 年（${census.label}）`],
                ['人口总量', `${census.popYi} 亿`],
                ['占世界', `${census.worldShare}%`],
                ['城镇化率', `${census.urban}%`],
              ]
      }
    >
      {step === 0 ? (
        <ChinaMapFrame>
          <GrowthChart year={chartYear} onYear={setChartYear} />
        </ChinaMapFrame>
      ) : null}
      {step === 1 ? (
        <ChinaMapFrame>
          <Pyramid yearA={extra.censusYear} yearB={compareYear} split={split} onSplit={setSplit} />
        </ChinaMapFrame>
      ) : null}
      {step === 2 ? (
        <ChinaMapFrame raster={<ChinaRaster proj={proj} colorAt={densityColorAt} cell={3} />}>
          <HuMap
            proj={proj}
            year={extra.censusYear}
            offset={extra.lineOffset}
            angle={extra.lineAngle}
            showDots={extra.showDots}
            onOffset={(value) => patch({ lineOffset: value })}
            onAngle={(value) => patch({ lineAngle: value })}
          />
        </ChinaMapFrame>
      ) : null}
      {step === 3 ? (
        <ChinaMapFrame>
          <CompareMap proj={proj} pair={pair} />
        </ChinaMapFrame>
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
        thinkExtra="胡焕庸线是 1935 年地理学家胡焕庸提出的：这条线东南侧面积约占 43%，人口约占 94%。"
      >
        <ControlSection title="普查年份" note="五普 / 六普 / 七普">
          <PresetPills
            items={CENSUS_YEARS.map((year) => ({ key: String(year), label: `${year} 年` }))}
            active={String(extra.censusYear)}
            onSelect={(key) => patch({ censusYear: Number(key) })}
          />
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={state.view}
            onSelect={rt.setView}
          />
        </ControlSection>

        {step === 0 ? (
          <ControlSection title="1928—2020 人口增长" note="点曲线上的点">
            <TickSlider
              label="年份"
              value={chartYear}
              min={1928}
              max={2020}
              step={1}
              onChange={setChartYear}
            />
            <MiniBars
              items={CENSUS.map((item) => ({
                label: `${item.year} 年`,
                value: item.popYi,
                color: item.year === extra.censusYear ? RED : '#c9a13a',
              }))}
              max={15}
              unit=" 亿"
            />
            <p className="cn8-note">
              {chartYear} 年人口约 {interpolatePop(chartYear).toFixed(2)} 亿；我国人口占世界人口的比重从 2000 年的 21.1% 降到 2020 年的 18.0%。
            </p>
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="年龄金字塔对比" note="拖动图中间的分隔线">
            <PresetPills
              items={CENSUS_YEARS.map((year) => ({ key: String(year), label: `左 ${year}` }))}
              active={String(extra.censusYear)}
              onSelect={(key) => patch({ censusYear: Number(key) })}
            />
            <PresetPills
              items={CENSUS_YEARS.map((year) => ({ key: String(year), label: `右 ${year}` }))}
              active={String(compareYear)}
              onSelect={(key) => setCompareYear(Number(key) as CensusYear)}
            />
            <TickSlider
              label="分隔线位置"
              value={Math.round(split * 100)}
              min={8}
              max={92}
              step={1}
              unit="%"
              onChange={(value) => setSplit(value / 100)}
            />
            <MiniBars
              items={[
                { label: '0—14 岁', value: census.age.young, color: '#e5b45a' },
                { label: '15—59 岁', value: census.age.working, color: GREEN },
                { label: '60 岁以上', value: census.age.old, color: '#8a4f6e' },
              ]}
              max={70}
              unit="%"
            />
            <p className="cn8-note">
              {census.year} 年：0—14 岁 {census.age.young}%，15—59 岁 {census.age.working}%，60 岁以上 {census.age.old}%；
              城镇化率 {census.urban}%。
            </p>
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <ControlSection title="拖动胡焕庸线" note="也可以直接拖图上的红线">
            <TickSlider
              label="平移"
              value={extra.lineOffset}
              min={-14}
              max={14}
              step={0.5}
              onChange={(value) => patch({ lineOffset: value })}
            />
            <TickSlider
              label="旋转"
              value={extra.lineAngle}
              min={-30}
              max={30}
              step={0.5}
              unit="°"
              onChange={(value) => patch({ lineAngle: value })}
            />
            <ToggleSwitch
              checked={extra.showDots}
              onChange={(checked) => patch({ showDots: checked })}
              label="点子图"
              hint="每点代表约 100 万人，按密度撒在中国版图上"
            />
            <div className="cn8-tools">
              <button type="button" className="cn8-btn" onClick={() => patch({ lineOffset: 0, lineAngle: 0 })}>
                回到黑河—腾冲
              </button>
            </div>
            <MiniBars
              items={[
                { label: '东南面积', value: Math.round(shares.seAreaShare * 100), color: '#d94a2a' },
                { label: '西北面积', value: Math.round(shares.nwAreaShare * 100), color: '#4a7ab0' },
                { label: '东南人口', value: Math.round(shares.sePopShare * 100), color: '#c02818' },
                { label: '西北人口', value: Math.round(shares.nwPopShare * 100), color: '#6a8fc4' },
              ]}
              max={100}
              unit="%"
            />
            <p className="cn8-note">
              当前线位置：东南侧面积约 {(shares.seAreaShare * 100).toFixed(0)}%、人口约 {(shares.sePopShare * 100).toFixed(0)}%，
              人口密度约 {shares.seDensity.toFixed(0)} 人/km²；西北侧约 {shares.nwDensity.toFixed(0)} 人/km²。
            </p>
            <div className="cn8-panel">
              <h5>教材口径对照</h5>
              <table className="cn8-table">
                <thead>
                  <tr>
                    <th />
                    <th>东南部</th>
                    <th>西北部</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>面积（教材）</td>
                    <td>约 43%</td>
                    <td>约 57%</td>
                  </tr>
                  <tr>
                    <td>人口（教材）</td>
                    <td>约 94%</td>
                    <td>约 6%</td>
                  </tr>
                  <tr>
                    <td>本图实时计算</td>
                    <td>
                      {(shares.seAreaShare * 100).toFixed(0)}% / {(shares.sePopShare * 100).toFixed(0)}%
                    </td>
                    <td>
                      {(shares.nwAreaShare * 100).toFixed(0)}% / {(shares.nwPopShare * 100).toFixed(0)}%
                    </td>
                  </tr>
                </tbody>
              </table>
              <p className="cn8-note">本图按示意人口密度场逐格统计，与 3D 剧场读数一致；教材口径为近似值。</p>
            </div>
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <ControlSection title="两省对比" note="与 3D 对比柱同步">
            <PresetPills
              items={COMPARE_PAIRS.map((item) => ({ key: item.key as string, label: item.note.split(' · ')[0] }))}
              active={extra.comparePair}
              onSelect={(key) => patch({ comparePair: key })}
            />
            <MiniBars
              items={pairDefs.map((def, index) => ({
                label: `${def.name} 密度`,
                value: pairDensities[index] ?? 0,
                color: index === 0 ? '#d94a2a' : '#4a7ab0',
              }))}
              unit=" 人/km²"
            />
            <MiniBars
              items={pairDefs.map((def, index) => ({
                label: `${def.name} 城镇化`,
                value: URBAN_RATE[def.id] ?? 0,
                color: index === 0 ? '#e08a5a' : '#7aa8d4',
              }))}
              max={100}
              unit="%"
            />
            <p className="cn8-note">
              {pairDefs.map((def, index) => `${def.name}面积约 ${def.area} 万 km²、密度约 ${pairDensities[index] ?? 0} 人/km²`).join('；')}。
            </p>
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="普查年份" value={extra.censusYear} unit="年" tone="blue" />
          <Readout label="东南人口" value={(shares.sePopShare * 100).toFixed(0)} unit="%" tone="red" />
          <Readout label="西北人口" value={(shares.nwPopShare * 100).toFixed(0)} unit="%" tone="green" />
        </div>
      </NotesBody>
    </>
  );

  return <ChinaLabShell rt={rt} stage={stage} notes={notes} />;
}
