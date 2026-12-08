/**
 * `/steps` 地形和地势 · 从青藏到东海（八年级上册 8a-05）。
 *
 * 2D 舞台：
 * - 步骤 0「三级阶梯」：分层设色地形图 + 一二 / 二三级分界山脉高亮；
 * - 步骤 1「切开看剖面」：拖动 36°N / 30°N / 经线剖面线，实时切出三级阶梯纵剖面 + 阶梯水电站；
 * - 步骤 2「五种地形」：五种地形占比（山区 > 2/3）与四大高原 / 四大盆地 / 三大平原辨认；
 * - 步骤 3「山脉与地形区」：纵横山脉网格、珠峰与地形区配对。
 *
 * 3D 联动字段：sliceAxis、slicePos、showStairs、showHydro、landformType、mountainGroup、view。
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import {
  CHINA_ISLANDS,
  CHINA_MAIN,
  CN_BOX,
  EVEREST,
  HYDRO_SITES,
  LANDFORM_PLACES,
  LANDFORM_SHARE,
  STAIR_INFO,
  STAIR_RANGES,
  YANGTZE_LINE,
  chinaHeightM,
  isInChina,
  stairLevel,
  type LandformKey,
  type LonLat,
} from '@/data/geo/chinaBase';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  BLUE,
  GOLD,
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

const page = pageBySlug.get('steps')!;

const STEPS = ['三级阶梯', '切开看剖面', '五种地形', '山脉与地形区'] as const;

const VIEWS: TheaterViewOption[] = [
  ['overview', '全景', '全景'],
  ['slice36', '沿 36°N 切开', '36°N'],
  ['slice30', '沿 30°N 切开', '30°N'],
  ['hydro', '看水电站', '水电'],
];

type SliceAxis = 'lat' | 'lon';

interface StepsExtra {
  sliceAxis: SliceAxis;
  slicePos: number;
  showStairs: boolean;
  showHydro: boolean;
  landformType: LandformKey;
  mountainGroup: string;
}

const INITIAL_EXTRA: StepsExtra = {
  sliceAxis: 'lat',
  slicePos: 36,
  showStairs: true,
  showHydro: false,
  landformType: 'all',
  mountainGroup: 'all',
};

type StepDefaults = Partial<StepsExtra> & { view?: string };

const STEP_DEFAULTS: Record<number, StepDefaults> = {
  0: { view: 'overview', showStairs: true, mountainGroup: 'all' },
  1: { view: 'slice36', sliceAxis: 'lat', slicePos: 36, showStairs: true },
  2: { view: 'overview', landformType: 'all' },
  3: { view: 'overview', showStairs: true, mountainGroup: 'all' },
};

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['第一级阶梯', '#7a4f9a', 'fill'],
    ['第二级阶梯', '#a07848', 'fill'],
    ['第三级阶梯', '#5f9a58', 'fill'],
    ['分界山脉', '#b23a38', 'line'],
  ],
  1: [
    ['剖面线', '#2b67a3', 'line'],
    ['第一级阶梯', '#7a4f9a', 'fill'],
    ['第二级阶梯', '#a07848', 'fill'],
    ['第三级阶梯', '#5f9a58', 'fill'],
  ],
  2: [
    ['高原', '#a07848', 'dot'],
    ['盆地', '#c9a13a', 'dot'],
    ['平原', '#5f9a58', 'dot'],
    ['山地 / 丘陵', '#8a6a4a', 'dot'],
  ],
  3: [
    ['山脉', '#b23a38', 'line'],
    ['珠穆朗玛峰', '#2b67a3', 'dot'],
    ['地形区', '#3d7a4f', 'dot'],
  ],
};

const LEADS = [
  '我国地势西高东低，呈三级阶梯状分布：第一级阶梯平均海拔 4000 米以上，以青藏高原为主。',
  '沿 36°N 把地形切开：海拔自西向东一级一级降低，阶梯交界处落差大，水能丰富。',
  '我国地形复杂多样，山区面积广大：山地、高原、丘陵合计约占全国面积的 2/3 以上。',
  '山脉构成地形的「骨架」，把全国分隔成四大高原、四大盆地和三大平原。',
];

const LANDFORM_KEYS: readonly LandformKey[] = ['all', 'plateau', 'basin', 'plain', 'hill', 'mountain'];

function readExtra(state: LabEngineState): StepsExtra {
  const sliceAxis: SliceAxis = state.sliceAxis === 'lon' ? 'lon' : 'lat';
  const rawPos = typeof state.slicePos === 'number' && Number.isFinite(state.slicePos) ? state.slicePos : 36;
  const slicePos = sliceAxis === 'lat' ? clamp(rawPos, CN_BOX.lat0, CN_BOX.lat1) : clamp(rawPos, CN_BOX.lon0, CN_BOX.lon1);
  const showStairs = typeof state.showStairs === 'boolean' ? state.showStairs : true;
  const showHydro = typeof state.showHydro === 'boolean' ? state.showHydro : false;
  const rawLandform = typeof state.landformType === 'string' ? state.landformType : 'all';
  const landformType = (LANDFORM_KEYS as readonly string[]).includes(rawLandform) ? (rawLandform as LandformKey) : 'all';
  const mountainGroup = typeof state.mountainGroup === 'string' && state.mountainGroup ? state.mountainGroup : 'all';
  return { sliceAxis, slicePos, showStairs, showHydro, landformType, mountainGroup };
}

const HYPSO: readonly { max: number; color: RasterColor }[] = [
  { max: 0, color: [180, 207, 218, 255] },
  { max: 200, color: [159, 203, 138, 255] },
  { max: 500, color: [207, 220, 149, 255] },
  { max: 1000, color: [236, 211, 143, 255] },
  { max: 2000, color: [217, 176, 106, 255] },
  { max: 4000, color: [192, 138, 88, 255] },
  { max: Number.POSITIVE_INFINITY, color: [168, 113, 78, 255] },
];

function hypsoColor(h: number): RasterColor {
  for (const band of HYPSO) if (h < band.max) return band.color;
  return HYPSO[HYPSO.length - 1].color;
}

const TIER_COLOR: Record<1 | 2 | 3, string> = { 1: '#7a4f9a', 2: '#a07848', 3: '#5f9a58' };

function placeNote(name: string): string {
  const place = LANDFORM_PLACES.find((item) => item.name === name);
  if (place) return place.note;
  const range = STAIR_RANGES.first.concat(STAIR_RANGES.second).find((item) => item.name === name);
  if (range) return '分界山脉';
  const hydro = HYDRO_SITES.find((item) => item.id === name);
  if (hydro) return hydro.note;
  return '在 3D 剧场里点中的地物';
}

// ───────────────────────── 底图叠加 ─────────────────────────
function TerrainOverlay({
  proj,
  step,
  extra,
  dragging,
  onSlicePos,
  onPickPlace,
}: {
  proj: StageProj;
  step: number;
  extra: StepsExtra;
  dragging: boolean;
  onSlicePos: (value: number) => void;
  onPickPlace: (name: string) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const mainland = useMemo(() => pointsToPath(proj, CHINA_MAIN, true), [proj]);
  const yangtze = useMemo(() => pointsToPath(proj, YANGTZE_LINE), [proj]);

  const ranges = useMemo(
    () => [
      ...STAIR_RANGES.first.map((item) => ({ item, group: 'first' as const })),
      ...STAIR_RANGES.second.map((item) => ({ item, group: 'second' as const })),
    ],
    [],
  );
  const places = useMemo(
    () => LANDFORM_PLACES.map((item) => ({ item, at: proj.project(item.lon, item.lat) })),
    [proj],
  );
  const hydro = useMemo(() => HYDRO_SITES.map((item) => ({ item, at: proj.project(item.lon, item.lat) })), [proj]);
  const everestAt = proj.project(EVEREST.lon, EVEREST.lat);

  const sliceA =
    extra.sliceAxis === 'lat'
      ? proj.project(CN_BOX.lon0, extra.slicePos)
      : proj.project(extra.slicePos, CN_BOX.lat1);
  const sliceB =
    extra.sliceAxis === 'lat'
      ? proj.project(CN_BOX.lon1, extra.slicePos)
      : proj.project(extra.slicePos, CN_BOX.lat0);

  const rangesVisible = extra.showStairs && (step === 0 || step === 1 || step === 3);

  return (
    <svg
      ref={svgRef}
      className="cn8-svg cn8-drag"
      viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
      role="img"
      aria-label="中国分层设色地形图"
      onPointerDown={(event) => {
        if (step !== 1 || !svgRef.current) return;
        const [x, y] = stagePoint(event, svgRef.current, STAGE_W, STAGE_H);
        if (!sliceA || !sliceB) return;
        const dist =
          Math.abs((sliceB[1] - sliceA[1]) * x - (sliceB[0] - sliceA[0]) * y + sliceB[0] * sliceA[1] - sliceB[1] * sliceA[0]) /
          Math.max(1, Math.hypot(sliceB[1] - sliceA[1], sliceB[0] - sliceA[0]));
        if (dist < 18) {
          event.currentTarget.setPointerCapture(event.pointerId);
          onSlicePos(extra.slicePos);
        }
      }}
      onPointerMove={(event) => {
        if (!dragging || !svgRef.current) return;
        const [x, y] = stagePoint(event, svgRef.current, STAGE_W, STAGE_H);
        const inverse = proj.invert(x, y);
        if (!inverse) return;
        const value = extra.sliceAxis === 'lat' ? inverse[1] : inverse[0];
        onSlicePos(Math.round(clamp(value, extra.sliceAxis === 'lat' ? CN_BOX.lat0 : CN_BOX.lon0, extra.sliceAxis === 'lat' ? CN_BOX.lat1 : CN_BOX.lon1) * 10) / 10);
      }}
      onPointerUp={() => {
        if (dragging) onSlicePos(-1);
      }}
      onPointerCancel={() => {
        if (dragging) onSlicePos(-1);
      }}
    >
      <Graticule proj={proj} opacity={0.1} />
      <path d={mainland} fill="none" stroke="#5a4630" strokeWidth="1.2" strokeLinejoin="round" />
      {CHINA_ISLANDS.map((ring, index) => (
        <path key={index} d={pointsToPath(proj, ring, true)} fill="none" stroke="#5a4630" strokeWidth="0.9" />
      ))}

      {extra.showHydro ? <path d={yangtze} fill="none" stroke={BLUE} strokeWidth="2.2" strokeLinecap="round" /> : null}
      {extra.showHydro
        ? hydro.map(({ item, at }) =>
            at ? (
              <g key={item.id}>
                <circle cx={at[0]} cy={at[1]} r="4.4" fill={BLUE} stroke="#fffdf6" strokeWidth="1.2" />
                <text x={at[0] + 7} y={at[1] - 5} fontSize="10.5" fill={INK} className="cn8-label">
                  {item.name}
                </text>
              </g>
            ) : null,
          )
        : null}

      {rangesVisible
        ? ranges.map(({ item, group }) => {
            const on =
              extra.mountainGroup === 'all' || extra.mountainGroup === group || extra.mountainGroup === item.name;
            const at = proj.project(item.lon, item.lat);
            if (!at || !on) return null;
            return (
              <g key={item.name}>
                <path
                  d={`M${at[0] - 16},${at[1] + 10} L${at[0] - 6},${at[1] - 6} L${at[0] + 2},${at[1] + 4} L${at[0] + 10},${at[1] - 8} L${at[0] + 18},${at[1] + 8}`}
                  fill="none"
                  stroke={group === 'first' ? '#9b59b6' : '#d4a24c'}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <text x={at[0]} y={at[1] + 22} fontSize="10.5" fill={INK} textAnchor="middle" className="cn8-label">
                  {item.name}
                </text>
              </g>
            );
          })
        : null}

      {step === 0
        ? STAIR_INFO.map((tier) => {
            const at = proj.project(tier.level === 1 ? 90 : tier.level === 2 ? 105 : 118, tier.level === 1 ? 34 : tier.level === 2 ? 36 : 32);
            if (!at) return null;
            return (
              <text key={tier.level} x={at[0]} y={at[1]} fontSize="13" fill={tier.color} textAnchor="middle" className="cn8-label">
                {tier.name}
              </text>
            );
          })
        : null}

      {(step === 2 || step === 3)
        ? places.map(({ item, at }) => {
            if (!at) return null;
            const on = extra.landformType === 'all' || extra.landformType === item.key;
            return (
              <g
                key={item.name}
                style={{ cursor: 'pointer' }}
                opacity={on ? 1 : 0.25}
                onPointerUp={() => onPickPlace(item.name)}
              >
                <circle cx={at[0]} cy={at[1]} r="4.2" fill={item.color} stroke="#fffdf6" strokeWidth="1.1" />
                <text x={at[0] + 7} y={at[1] + 4} fontSize="10.5" fill={INK} className="cn8-label">
                  {item.name}
                </text>
              </g>
            );
          })
        : null}

      {step === 3 && everestAt ? (
        <g>
          <path d={`M${everestAt[0] - 8},${everestAt[1] + 8} L${everestAt[0]},${everestAt[1] - 8} L${everestAt[0] + 8},${everestAt[1] + 8} Z`} fill="#fffdf6" stroke={BLUE} strokeWidth="1.4" />
          <text x={everestAt[0] + 10} y={everestAt[1] + 4} fontSize="11" fill={BLUE} className="cn8-label">
            珠峰 {EVEREST.height} m
          </text>
        </g>
      ) : null}

      {step === 1 && sliceA && sliceB ? (
        <g style={{ cursor: 'ns-resize' }}>
          <line x1={sliceA[0]} y1={sliceA[1]} x2={sliceB[0]} y2={sliceB[1]} stroke={BLUE} strokeWidth="2.6" />
          <line x1={sliceA[0]} y1={sliceA[1]} x2={sliceB[0]} y2={sliceB[1]} stroke="#fffdf6" strokeWidth="1" strokeDasharray="6 5" />
          <text x={sliceA[0] + 8} y={sliceA[1] - 8} fontSize="11.5" fill={BLUE} className="cn8-label">
            {extra.sliceAxis === 'lat' ? `${extra.slicePos.toFixed(1)}°N 剖面` : `${extra.slicePos.toFixed(1)}°E 剖面`}
          </text>
        </g>
      ) : null}

      <text x="18" y="26" fontSize="12.5" fill={INK} className="cn8-label cn8-plain">
        {step === 0
          ? '三级阶梯 · 西高东低'
          : step === 1
            ? '拖动蓝色剖面线（横向拖）'
            : step === 2
              ? '五种地形与主要地形区'
              : '山脉网格与地形区'}
      </text>
    </svg>
  );
}

// ───────────────────────── 剖面图 ─────────────────────────
function ProfileChart({
  axis,
  pos,
  showHydro,
}: {
  axis: SliceAxis;
  pos: number;
  showHydro: boolean;
}) {
  const width = STAGE_W;
  const height = 190;
  const left = 54;
  const right = width - 24;
  const top = 22;
  const bottom = height - 34;
  const samples = 140;
  const maxH = 5200;

  const points = useMemo(() => {
    const out: { t: number; lon: number; lat: number; h: number; land: boolean }[] = [];
    for (let i = 0; i <= samples; i += 1) {
      const t = i / samples;
      const lon = axis === 'lat' ? CN_BOX.lon0 + t * (CN_BOX.lon1 - CN_BOX.lon0) : pos;
      const lat = axis === 'lat' ? pos : CN_BOX.lat0 + t * (CN_BOX.lat1 - CN_BOX.lat0);
      const h = chinaHeightM(lon, lat);
      out.push({ t, lon, lat, h, land: isInChina(lon, lat) && h > 0 });
    }
    return out;
  }, [axis, pos]);
  const showMonsoon = axis === 'lat' && pos >= 20 && pos <= 45;

  const x = (t: number) => left + t * (right - left);
  const y = (h: number) => bottom - (clamp(h, 0, maxH) / maxH) * (bottom - top);

  const area = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.h).toFixed(1)}`).join(' ');

  return (
    <svg className="cn8-svg cn8-flow" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="地形剖面图">
      <rect x="0" y="0" width={width} height={height} fill="#fffdf6" opacity="0.6" rx="6" />
      {[0, 1000, 2000, 3000, 4000, 5000].map((value) => (
        <g key={value}>
          <line x1={left} y1={y(value)} x2={right} y2={y(value)} stroke={INK} strokeOpacity="0.1" strokeWidth="0.6" />
          <text x={left - 8} y={y(value) + 4} fontSize="9.5" fill={SOFT} textAnchor="end" className="cn8-label cn8-plain">
            {value}
          </text>
        </g>
      ))}
      {points.slice(0, -1).map((p, index) => {
        const next = points[index + 1];
        const level = p.land ? stairLevel(p.h) : 3;
        return (
          <rect
            key={index}
            x={x(p.t)}
            y={y(Math.max(p.h, next.h))}
            width={Math.max(1, x(next.t) - x(p.t))}
            height={Math.max(1, bottom - y(Math.max(p.h, next.h)))}
            fill={p.land ? TIER_COLOR[level] : '#d8d3c8'}
            opacity="0.88"
          />
        );
      })}
      <path d={area} fill="none" stroke={INK} strokeWidth="1.2" />
      <line x1={left} y1={bottom} x2={right} y2={bottom} stroke={INK} strokeWidth="1" />
      <text x={left} y={height - 12} fontSize="10" fill={SOFT} className="cn8-label cn8-plain">
        {axis === 'lat' ? '西（73°E）' : '南（18°N）'}
      </text>
      <text x={right} y={height - 12} fontSize="10" fill={SOFT} textAnchor="end" className="cn8-label cn8-plain">
        {axis === 'lat' ? '东（135°E）' : '北（54°N）'}
      </text>
      <text x={(left + right) / 2} y={height - 12} fontSize="10.5" fill={INK} textAnchor="middle" className="cn8-label cn8-plain">
        {axis === 'lat' ? `${pos.toFixed(1)}°N 剖面 · 海拔（米）` : `${pos.toFixed(1)}°E 剖面 · 海拔（米）`}
      </text>
      {showHydro
        ? HYDRO_SITES.filter((site) =>
            axis === 'lat' ? Math.abs(site.lat - pos) < 4 : Math.abs(site.lon - pos) < 6,
          ).map((site) => {
            const t = axis === 'lat' ? (site.lon - CN_BOX.lon0) / (CN_BOX.lon1 - CN_BOX.lon0) : (site.lat - CN_BOX.lat0) / (CN_BOX.lat1 - CN_BOX.lat0);
            const h = chinaHeightM(site.lon, site.lat);
            return (
              <g key={site.id}>
                <circle cx={x(t)} cy={y(h)} r="4" fill={BLUE} stroke="#fffdf6" strokeWidth="1.1" />
                <text x={x(t) + 6} y={y(h) - 6} fontSize="9.5" fill={BLUE} className="cn8-label cn8-plain">
                  {site.name}
                </text>
              </g>
            );
          })
        : null}
      {showMonsoon ? (
      <g opacity="0.75">
        <path d={`M${right - 20},${top + 6} L${right - 120},${top + 6}`} stroke={GREEN} strokeWidth="1.4" strokeDasharray="5 4" />
        <path d={`M${right - 120},${top + 6} l8,-4 l0,8 z`} fill={GREEN} />
        <text x={right - 22} y={top + 20} fontSize="9.5" fill={GREEN} textAnchor="end" className="cn8-label cn8-plain">
          夏季风湿润气流深入内陆
        </text>
      </g>
      ) : null}
    </svg>
  );
}

// ───────────────────────── 页面 ─────────────────────────
export default function StepsLab() {
  const [dragging, setDragging] = useState(false);
  const [probe, setProbe] = useState<{ lon: number; lat: number } | null>(null);
  const [placePick, setPlacePick] = useState<string>('');
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizPick, setQuizPick] = useState<string | null>(null);
  const probeRef = useRef(setProbe);
  probeRef.current = setProbe;
  const placeRef = useRef(setPlacePick);
  placeRef.current = setPlacePick;

  const rt = useChinaLesson({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: (step) => (STEP_DEFAULTS[step] ?? {}) as Record<string, unknown>,
    bridge: (engine) => ({
      pickAt3d: (lon, lat, hitId) => {
        if (hitId === 'terrain') {
          probeRef.current({ lon, lat });
          return;
        }
        if (typeof hitId === 'string' && hitId) {
          placeRef.current(hitId);
          const state = engine.state;
          if (typeof state.showHydro === 'boolean' && !state.showHydro && HYDRO_SITES.some((s) => s.id === hitId)) {
            engine.patchState?.({ showHydro: true });
          }
        }
      },
    }),
  });
  const { state, patch } = rt;
  const extra = useMemo(() => readExtra(state), [state]);
  const proj = useMemo(() => createChinaProjection(), []);
  const step = state.step;

  const colorAt = useCallback((lon: number, lat: number): RasterColor | null => {
    if (!isInChina(lon, lat)) return null;
    return hypsoColor(chinaHeightM(lon, lat));
  }, []);

  const probeInfo = useMemo(() => {
    if (!probe) return null;
    const h = chinaHeightM(probe.lon, probe.lat);
    return { ...probe, h, level: stairLevel(h) };
  }, [probe]);

  const quiz = useMemo(() => {
    const n = LANDFORM_PLACES.length;
    const target = LANDFORM_PLACES[((quizIndex % n) + n) % n];
    const picks = new Set<number>([((quizIndex % n) + n) % n]);
    let salt = 1;
    while (picks.size < 4) {
      picks.add((((quizIndex * 5 + salt * 7) % n) + n) % n);
      salt += 1;
    }
    return {
      target,
      options: [...picks].map((i) => LANDFORM_PLACES[i]).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }, [quizIndex]);

  const handleSlicePos = useCallback(
    (value: number) => {
      if (value < 0) {
        setDragging(false);
        return;
      }
      setDragging(true);
      patch({ slicePos: value });
    },
    [patch],
  );

  const stage = (
    <ChinaStage
      paused={rt.paused2d}
      legend={LEGENDS[step] ?? LEGENDS[0]}
      hud={
        step === 1
          ? [
              ['剖面', extra.sliceAxis === 'lat' ? `${extra.slicePos.toFixed(1)}°N` : `${extra.slicePos.toFixed(1)}°E`],
              ['第一级阶梯', '4000 米以上'],
              ['第二级阶梯', '1000—2000 米'],
              ['第三级阶梯', '500 米以下'],
            ]
          : [
              ['第一级阶梯', '青藏高原 · 4000 m+'],
              ['第二级阶梯', '高原盆地 · 1000—2000 m'],
              ['第三级阶梯', '平原丘陵 · 500 m 以下'],
              ['山区占比', '约 69%'],
            ]
      }
    >
      <ChinaMapFrame raster={<ChinaRaster proj={proj} colorAt={colorAt} cell={3} />}>
        <TerrainOverlay
          proj={proj}
          step={step}
          extra={extra}
          dragging={dragging}
          onSlicePos={handleSlicePos}
          onPickPlace={(name) => setPlacePick(name)}
        />
      </ChinaMapFrame>
      {step === 1 ? <ProfileChart axis={extra.sliceAxis} pos={extra.slicePos} showHydro={extra.showHydro} /> : null}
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
        thinkExtra="地势西高东低带来两个结果：① 大多数河流自西向东流入海洋；② 阶梯交界处落差大，水能资源丰富。"
      >
        <ControlSection title="视角" note="与 3D 剧场同步">
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={state.view}
            onSelect={(key) => {
              rt.setView(key);
              if (key === 'slice36') patch({ sliceAxis: 'lat', slicePos: 36 });
              if (key === 'slice30') patch({ sliceAxis: 'lat', slicePos: 30 });
              if (key === 'hydro') patch({ showHydro: true });
            }}
          />
        </ControlSection>

        {step === 0 ? (
          <ControlSection title="三级阶梯" note="分界山脉可单独高亮">
            <ToggleSwitch
              checked={extra.showStairs}
              onChange={(checked) => patch({ showStairs: checked })}
              label="显示分界山脉"
              hint="昆仑山—祁连山—横断山；大兴安岭—太行山—巫山—雪峰山"
            />
            <PresetPills
              items={[
                { key: 'all', label: '全部' },
                { key: 'first', label: '一二级分界' },
                { key: 'second', label: '二三级分界' },
              ]}
              active={extra.mountainGroup}
              onSelect={(key) => patch({ mountainGroup: key })}
            />
            <div className="cn8-grid2">
              {STAIR_INFO.map((tier) => (
                <div className="cn8-panel" key={tier.level}>
                  <h5 style={{ color: tier.color }}>{tier.name}</h5>
                  <p className="cn8-note">
                    {tier.height} · {tier.landform}
                  </p>
                </div>
              ))}
            </div>
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="切开看剖面" note="拖动图上的蓝色剖面线">
            <PresetPills
              items={[
                { key: 'lat', label: '沿纬线切' },
                { key: 'lon', label: '沿经线切' },
              ]}
              active={extra.sliceAxis}
              onSelect={(key) =>
                patch({
                  sliceAxis: key,
                  slicePos: key === 'lat' ? 36 : 105,
                })
              }
            />
            <TickSlider
              label={extra.sliceAxis === 'lat' ? '剖面纬度' : '剖面经度'}
              value={extra.slicePos}
              min={extra.sliceAxis === 'lat' ? CN_BOX.lat0 : CN_BOX.lon0}
              max={extra.sliceAxis === 'lat' ? CN_BOX.lat1 : CN_BOX.lon1}
              step={0.5}
              unit="°"
              onChange={(value) => patch({ slicePos: value })}
            />
            <div className="cn8-tools">
              <button type="button" className="cn8-btn" onClick={() => patch({ sliceAxis: 'lat', slicePos: 36 })}>
                36°N
              </button>
              <button type="button" className="cn8-btn" onClick={() => patch({ sliceAxis: 'lat', slicePos: 30 })}>
                30°N
              </button>
              <button type="button" className="cn8-btn" onClick={() => patch({ sliceAxis: 'lon', slicePos: 105 })}>
                105°E
              </button>
            </div>
            <ToggleSwitch
              checked={extra.showHydro}
              onChange={(checked) => patch({ showHydro: checked })}
              label="显示长江与阶梯水电站"
              hint="阶梯交界处落差大，水能丰富"
            />
            <p className="cn8-note">
              沿 {extra.sliceAxis === 'lat' ? `${extra.slicePos.toFixed(1)}°N` : `${extra.slicePos.toFixed(1)}°E`} 切开：
              海拔自西向东逐级降低，湿润气流可以顺着地势深入内陆。
            </p>
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <ControlSection title="五种地形" note="山区面积 > 2/3">
            <PresetPills
              items={LANDFORM_KEYS.map((key) => ({
                key,
                label: key === 'all' ? '全部' : LANDFORM_SHARE.find((item) => item.key === key)?.name ?? key,
              }))}
              active={extra.landformType}
              onSelect={(key) => patch({ landformType: key })}
            />
            <MiniBars
              items={LANDFORM_SHARE.map((item) => ({ label: item.name, value: item.share, color: item.color }))}
              max={35}
              unit="%"
            />
            <p className="cn8-note">
              山地 33% + 高原 26% + 丘陵 10% = 69%，即山区面积约占全国面积的 2/3 以上；平原仅占 12%。
            </p>
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <ControlSection title="山脉与地形区配对" note="表 2.1 配对练习">
            <div className="cn8-quiz">
              <p className="cn8-quiz-q">
                第 {quizIndex + 1} 题：{quiz.target.note} —— 是哪一个地形区？
              </p>
              <div className="cn8-quiz-opts">
                {quiz.options.map((option) => {
                  const picked = quizPick === option.name;
                  const correct = option.name === quiz.target.name;
                  const cls = quizPick === null ? '' : correct ? ' ok' : picked ? ' no' : '';
                  return (
                    <button
                      key={option.name}
                      type="button"
                      className={`cn8-btn${cls}`}
                      onClick={() => {
                        if (quizPick === null) setQuizPick(option.name);
                      }}
                    >
                      {option.name}
                    </button>
                  );
                })}
              </div>
              {quizPick ? (
                <p className="cn8-quiz-fb">
                  {quizPick === quiz.target.name
                    ? `答对了：${quiz.target.name}（${quiz.target.note}）。`
                    : `正确答案：${quiz.target.name}（${quiz.target.note}）。`}
                </p>
              ) : null}
              <div className="cn8-tools">
                <button
                  type="button"
                  className="cn8-btn"
                  onClick={() => {
                    setQuizPick(null);
                    setQuizIndex((value) => value + 1);
                  }}
                >
                  下一题 →
                </button>
                <button type="button" className="cn8-btn" onClick={() => setPlacePick('')}>
                  清除选中
                </button>
              </div>
            </div>
            <p className="cn8-note">
              珠穆朗玛峰海拔 {EVEREST.height} 米，是世界最高峰；山脉构成地形「骨架」，把全国分隔成四大高原、四大盆地和三大平原。
            </p>
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout
            label="剖面"
            value={extra.sliceAxis === 'lat' ? `${extra.slicePos.toFixed(0)}°N` : `${extra.slicePos.toFixed(0)}°E`}
            tone="blue"
          />
          <Readout label="水电站" value={extra.showHydro ? '显示' : '隐藏'} tone="green" />
          <Readout label="分界山脉" value={extra.showStairs ? '显示' : '隐藏'} tone="red" />
        </div>

        {probeInfo ? (
          <div className="cn8-panel">
            <h5>3D 拾取点</h5>
            <div className="cn8-kv">
              <b>位置</b>
              <span>
                {probeInfo.lon.toFixed(1)}°E，{probeInfo.lat.toFixed(1)}°N
              </span>
              <b>示意海拔</b>
              <span>约 {Math.round(probeInfo.h)} 米</span>
              <b>所属阶梯</b>
              <span>{STAIR_INFO[probeInfo.level - 1].name}</span>
            </div>
          </div>
        ) : null}

        {placePick ? (
          <div className="cn8-panel">
            <h5>已选中：{placePick}</h5>
            <p className="cn8-note">{placeNote(placePick)}</p>
          </div>
        ) : null}
      </NotesBody>
    </>
  );

  return <ChinaLabShell rt={rt} stage={stage} notes={notes} />;
}
