/**
 * `/taiwan` 台湾 · 祖国的宝岛（八年级下册 · 南方地区）
 *
 * 4 个知识点步骤：
 *  1. 台湾省组成：台湾岛、澎湖列岛、钓鱼岛、赤尾屿与海陆位置；
 *  2. 南北剖切：剖切线自西向东移动，沿南北向把台湾岛切开，看海拔、植被带与城市；
 *  3. 冰期陆桥：海平面下降 0 → −120 m，台湾海峡出露成陆，台湾与大陆连成一片；
 *  4. 宝岛与经济：美称配对与“进口—加工—出口”型经济演变、两岸渊源。
 *
 * 3D 联动字段（与 src/scenes3d/8b/taiwan.ts 完全一致）：
 *  sectionX（0..1）、seaLevelM（0..-120）、showPop（boolean）、econPeriod；
 *  视角 island / slice / straitBridge（3D 由 view + seaLevelM 决定机位）。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  B8MapWrap,
  B8Stage,
  ChinaLabShell,
  ChinaNotesTail,
  HintLine,
  KeyValue,
  LocalMap,
  MapLegend,
  MapReadout,
  MatchGame,
  Panel,
  ProfileChart,
  ThinkBlock,
  mergeBridge,
  useB8Styles,
  useChinaLab,
  usePlayLoop,
} from './_china8bSharedB';
import {
  STRAIT_FACTS,
  TAIWAN_BOUNDS,
  TAIWAN_CITIES,
  TAIWAN_ECON,
  TAIWAN_ECON_BY_KEY,
  TAIWAN_ISLETS,
  TAIWAN_NICKNAMES,
  TAIWAN_PEAKS,
  TAIWAN_RANGES,
  TAIWAN_RING,
  TAIWAN_RIVERS,
  TAIWAN_SECTION_LAT,
  TAIWAN_TIES,
  TAIWAN_TROPIC_LAT,
  TAIWAN_VEG_BANDS,
  TAIWAN_WIDE_BOUNDS,
  straitExposedRatio,
  taiwanElevM,
  taiwanSectionLon,
  taiwanVegBand,
  type EconPeriodKey,
  type LonLat,
} from '@/data/geo/chinaRegionsSouthNW';

const page = pageBySlug.get('taiwan')!;

const STEPS = ['台湾省组成', '东西剖切', '冰期陆桥', '宝岛与经济'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['island', '台湾岛', '岛屿'],
  ['slice', '东西剖切', '剖切'],
  ['straitBridge', '海峡成陆', '陆桥'],
];

const ECON_KEYS: readonly EconPeriodKey[] = ['1950s', '1970s', '1990s', '2020s'];

interface TaiwanExtra extends Record<string, unknown> {
  sectionX: number;
  seaLevelM: number;
  showPop: boolean;
  econPeriod: EconPeriodKey;
}

const INITIAL_EXTRA: TaiwanExtra = {
  sectionX: 0.45,
  seaLevelM: 0,
  showPop: true,
  econPeriod: '2020s',
};

const STEP_DEFAULTS: Record<number, Partial<TaiwanExtra>> = {
  0: { sectionX: 0.45, showPop: true },
  1: { sectionX: 0.45 },
  2: { seaLevelM: 0 },
  3: { econPeriod: '2020s' },
};

const STEP_VIEWS: Record<number, string> = { 0: 'island', 1: 'slice', 2: 'straitBridge', 3: 'island' };

const STEP_LEADS = [
  '台湾省包括台湾岛及其附近的澎湖列岛、钓鱼岛和赤尾屿等许多小岛，是祖国不可分割的神圣领土。',
  '剖切线自西向东移动，沿南北向把台湾岛切开：看这条经线上的海拔、植被带与城市；剖切线经过玉山经度时可见 3952 m 主峰。',
  '冰期海平面下降：台湾海峡是浅海大陆架，海平面下降约 120 米时海峡成陆，台湾与大陆相连。',
  '“宝岛”美称来自丰富的物产；台湾经济是“进口—加工—出口”型，与祖国大陆联系密切。',
];

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['台湾岛', '#f7f1e0', 'fill'],
    ['附属岛屿', '#b23a38', 'dot'],
    ['山脉', '#7a5a3a', 'line'],
  ],
  1: [
    ['剖切线', '#b23a38', 'line'],
    ['玉山 3952m', '#eef2f6', 'dot'],
    ['人口柱', '#ff9090', 'fill'],
  ],
  2: [
    ['出露陆桥', '#c8b89a', 'fill'],
    ['浅海陆架', '#8fc4dc', 'fill'],
    ['深海', '#5a9ab8', 'fill'],
    ['陆地', '#9ab07a', 'fill'],
  ],
  3: [
    ['进口', '#6a92c4', 'fill'],
    ['加工', '#c8b89a', 'fill'],
    ['出口', '#3d7a4f', 'fill'],
  ],
};

function readExtra(state: LabEngineState): TaiwanExtra {
  const econ = ECON_KEYS.includes(state.econPeriod as EconPeriodKey) ? (state.econPeriod as EconPeriodKey) : '2020s';
  return {
    sectionX: typeof state.sectionX === 'number' ? Math.max(0, Math.min(1, state.sectionX)) : 0.45,
    seaLevelM: typeof state.seaLevelM === 'number' ? Math.max(-120, Math.min(0, Math.round(state.seaLevelM))) : 0,
    showPop: state.showPop !== false,
    econPeriod: econ,
  };
}

/** 成陆阈值：海平面低于 −70 m 时台湾海峡出露成陆（对应出露比例约 12% 以上） */
const LAND_BRIDGE_SEA_M = -70;

/**
 * 山峰标注避让：玉山 / 秀姑峦山 / 阿里山三点相距不足 0.25°，
 * 统一放在同一侧会互相压字，因此按山体方位分置左右并错开行高。
 */
const PEAK_LABEL: Record<string, { readonly dx: number; readonly dy: number; readonly anchor: 'start' | 'end' }> = {
  yushan: { dx: -10, dy: 16, anchor: 'end' },
  xiuguluan: { dx: 10, dy: -6, anchor: 'start' },
  alishan: { dx: -10, dy: -8, anchor: 'end' },
  xueshan: { dx: 10, dy: 4, anchor: 'start' },
};

/**
 * 海峡剖面海拔（米）：台湾省地形场在 118.92°E 以西只有浅海，
 * 这里按闽东南丘陵示意把福建一侧抬升成陆地，剖面才看得出「福建—海峡—台湾岛—太平洋」。
 */
function straitProfileElev(lon: number): number {
  const sea = taiwanElevM(lon, 24.2);
  if (lon >= 118.92) return sea;
  const t = Math.max(0, Math.min(1, (118.92 - lon) / 0.3));
  return -25 + 445 * t * t * (3 - 2 * t);
}

/** 台湾海峡剖面：福建海岸 + 海床 + 可下降的海平面（仅海床低于海平面处填水） */
function StraitSection({ seaLevelM }: { seaLevelM: number }) {
  useB8Styles();
  const W = 640;
  const H = 190;
  const pad = { l: 46, r: 12, t: 14, b: 24 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const lon0 = 118.6;
  const lon1 = 121.9;
  const yMin = -400;
  const yMax = 3600;
  const sx = (lon: number) => pad.l + ((lon - lon0) / (lon1 - lon0)) * iw;
  const sy = (y: number) => pad.t + ((yMax - y) / (yMax - yMin)) * ih;
  const samples: { lon: number; elev: number }[] = [];
  for (let i = 0; i <= 66; i += 1) {
    const lon = lon0 + ((lon1 - lon0) * i) / 66;
    samples.push({ lon, elev: straitProfileElev(lon) });
  }
  const bed = samples.map((s) => `${sx(s.lon).toFixed(1)},${sy(s.elev).toFixed(1)}`).join(' L');
  const seaY = sy(seaLevelM);
  const bottomY = sy(yMin);
  const water: string[] = [];
  const exposed: string[] = [];
  const land: string[] = [];
  const seaLine: string[] = [];
  for (let i = 0; i < samples.length - 1; i += 1) {
    const a = samples[i];
    const b = samples[i + 1];
    const x0 = sx(a.lon);
    const x1 = sx(b.lon);
    const quad = `M${x0.toFixed(1)},${seaY.toFixed(1)} L${x0.toFixed(1)},${sy(a.elev).toFixed(1)} L${x1.toFixed(1)},${sy(b.elev).toFixed(1)} L${x1.toFixed(1)},${seaY.toFixed(1)} Z`;
    const avg = (a.elev + b.elev) / 2;
    if (avg < seaLevelM) {
      water.push(quad);
      seaLine.push(`M${x0.toFixed(1)},${seaY.toFixed(1)} L${x1.toFixed(1)},${seaY.toFixed(1)}`);
    } else if (avg > 0) {
      land.push(quad);
    } else {
      exposed.push(quad);
    }
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="台湾海峡剖面">
      <rect x={pad.l} y={pad.t} width={iw} height={ih} fill="#f7f1e0" stroke="#2f261e" strokeWidth={0.8} />
      {/* 海床以下的岩体 */}
      <path d={`M${sx(lon0).toFixed(1)},${bottomY.toFixed(1)} L${bed} L${sx(lon1).toFixed(1)},${bottomY.toFixed(1)} Z`} fill="#d9cbb0" />
      {/* 海水：只填海床低于海平面的区段 */}
      {water.length ? <path d={water.join(' ')} fill="#8fc4dc" /> : null}
      {/* 出露陆桥（海床高于海平面、低于 0 m） */}
      {exposed.length ? <path d={exposed.join(' ')} fill="#c8b89a" /> : null}
      {/* 陆地（高于 0 m） */}
      {land.length ? <path d={land.join(' ')} fill="#9ab07a" /> : null}
      <path d={`M${bed}`} fill="none" stroke="#2f261e" strokeWidth={1.2} />
      {seaLine.length ? <path d={seaLine.join(' ')} fill="none" stroke="#2b67a3" strokeWidth={1.8} /> : null}
      <text x={pad.l + iw - 4} y={seaY - 5} fontSize="11" textAnchor="end" fill="#2b67a3">
        海平面 {seaLevelM} m
      </text>
      {[3000, 2000, 1000, 0, -200, -400].map((v) => (
        <g key={v}>
          <line x1={pad.l - 4} x2={pad.l} y1={sy(v)} y2={sy(v)} stroke="#2f261e" strokeWidth={0.8} />
          <text x={pad.l - 6} y={sy(v) + 3} fontSize="9.5" textAnchor="end" fill="#6f6150">
            {v}
          </text>
        </g>
      ))}
      <text x={sx(118.75)} y={H - 8} fontSize="10" textAnchor="middle" fill="#6f6150">福建</text>
      <text x={sx(119.62)} y={H - 8} fontSize="10" textAnchor="middle" fill="#6f6150">台湾海峡</text>
      <text x={sx(120.95)} y={H - 8} fontSize="10" textAnchor="middle" fill="#6f6150">台湾岛</text>
      <text x={pad.l + iw} y={H - 8} fontSize="10" textAnchor="end" fill="#6f6150">太平洋</text>
    </svg>
  );
}

/** 进口—加工—出口 */
function EconFlow({ period }: { period: EconPeriodKey }) {
  useB8Styles();
  const row = TAIWAN_ECON_BY_KEY.get(period) ?? TAIWAN_ECON[3];
  return (
    <svg viewBox="0 0 640 150" role="img" aria-label="进口加工出口">
      <rect x={0} y={0} width={640} height={150} fill="#f3ead7" />
      <g>
        <rect x={14} y={38} width={170} height={60} rx={8} fill="#6a92c4" />
        <text x={99} y={62} fontSize="13" textAnchor="middle" fill="#fffdf6">进口</text>
        <text x={99} y={82} fontSize="10.5" textAnchor="middle" fill="#fffdf6">{row.imports}</text>
      </g>
      <path d="M186,68 L226,68" stroke="#2f261e" strokeWidth={2.4} />
      <path d="M226,68 l-8,-5 l0,10 Z" fill="#2f261e" />
      <g>
        <rect x={234} y={38} width={170} height={60} rx={8} fill="#c8b89a" />
        <text x={319} y={62} fontSize="13" textAnchor="middle" fill="#2f261e">加工</text>
        <text x={319} y={82} fontSize="10.5" textAnchor="middle" fill="#2f261e">{row.process}</text>
      </g>
      <path d="M406,68 L446,68" stroke="#2f261e" strokeWidth={2.4} />
      <path d="M446,68 l-8,-5 l0,10 Z" fill="#2f261e" />
      <g>
        <rect x={454} y={38} width={170} height={60} rx={8} fill="#3d7a4f" />
        <text x={539} y={62} fontSize="13" textAnchor="middle" fill="#fffdf6">出口</text>
        <text x={539} y={82} fontSize="10.5" textAnchor="middle" fill="#fffdf6">{row.exports}</text>
      </g>
      <text x={320} y={24} fontSize="13" textAnchor="middle" fill="#2f261e">{row.period}</text>
      <text x={320} y={130} fontSize="11" textAnchor="middle" fill="#6f6150">{row.note}</text>
    </svg>
  );
}

export default function TaiwanLab() {
  const read = useCallback((state: LabEngineState) => readExtra(state), []);
  const { state, engine, engineApi, extra, patch, reset, paused2d } = useChinaLab<TaiwanExtra>({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL_EXTRA,
    stepDefaults: STEP_DEFAULTS,
    stepViews: STEP_VIEWS,
    read,
  });

  const [playing, setPlaying] = useState(false);
  const [isletId, setIsletId] = useState('penghu');
  const accRef = useRef(0);
  const dirRef = useRef(1);
  const setPlayRef = useRef(engineApi.setPlay);
  setPlayRef.current = engineApi.setPlay;
  useEffect(() => {
    setPlayRef.current(playing);
  }, [playing]);

  const sectionX = extra.sectionX;
  const sea = extra.seaLevelM;
  const sectionLon = taiwanSectionLon(sectionX);
  /** 沿当前剖切线做南北向采样（与地图竖线、3D 剖切平面方向一致） */
  const profileSamples = useMemo(() => {
    const n = 72;
    const out: { x: number; y: number; color: string; land: boolean }[] = [];
    for (let i = 0; i <= n; i += 1) {
      const lat = TAIWAN_BOUNDS.lat0 + ((TAIWAN_BOUNDS.lat1 - TAIWAN_BOUNDS.lat0) * i) / n;
      const elev = taiwanElevM(sectionLon, lat);
      out.push({ x: i, y: elev, color: taiwanVegBand(Math.max(0, elev)).color, land: elev > 0 });
    }
    return out;
  }, [sectionLon]);
  /** 剖面上的参考点：剖切线与玉山纬度（23.47°N）的交点 */
  const markerFraction = Math.max(0, Math.min(1, (TAIWAN_SECTION_LAT - TAIWAN_BOUNDS.lat0) / (TAIWAN_BOUNDS.lat1 - TAIWAN_BOUNDS.lat0)));
  const markerElev = taiwanElevM(sectionLon, TAIWAN_SECTION_LAT);
  const markerBand = taiwanVegBand(Math.max(0, markerElev));
  const nearestCity = useMemo(() => {
    const kx = Math.cos((TAIWAN_SECTION_LAT * Math.PI) / 180);
    let best = TAIWAN_CITIES[0];
    let bestDist = Infinity;
    for (const city of TAIWAN_CITIES) {
      // 二维距离：只看经度会误取纬度差 0.8° 的高雄
      const d = Math.hypot((city.lon - sectionLon) * kx, city.lat - TAIWAN_SECTION_LAT);
      if (d < bestDist) {
        bestDist = d;
        best = city;
      }
    }
    return best;
  }, [sectionLon]);
  const lineDrag = useRef(false);
  const exposed = straitExposedRatio(sea);
  const econ = TAIWAN_ECON_BY_KEY.get(extra.econPeriod) ?? TAIWAN_ECON[3];
  const islet = TAIWAN_ISLETS.find((item) => item.id === isletId) ?? TAIWAN_ISLETS[0];
  /** 面板可见性：步骤或 3D 视角任一命中即显示（切视角时 2D 舞台有反应） */
  const showComposition = state.step === 0 || (state.view === 'island' && state.step > 1);
  const showSlice = state.step === 1 || state.view === 'slice';
  const showStrait = state.step === 2 || state.view === 'straitBridge';

  usePlayLoop(playing, (dt) => {
    accRef.current += dt;
    if (state.step === 2) {
      let next = sea - dirRef.current * dt * 30;
      if (next <= -120) {
        next = -120;
        dirRef.current = -1;
      } else if (next >= 0) {
        next = 0;
        dirRef.current = 1;
      }
      patch({ seaLevelM: Math.round(next) });
      return;
    }
    if (state.step === 3) {
      if (accRef.current >= 1.6) {
        accRef.current = 0;
        const index = ECON_KEYS.indexOf(extra.econPeriod);
        patch({ econPeriod: ECON_KEYS[(index + 1) % ECON_KEYS.length] });
      }
      return;
    }
    let next = sectionX + dirRef.current * dt * 0.18;
    if (next >= 1) {
      next = 1;
      dirRef.current = -1;
    } else if (next <= 0) {
      next = 0;
      dirRef.current = 1;
    }
    patch({ sectionX: next });
  });

  const togglePlay = useCallback(() => setPlaying((value) => !value), []);
  useEffect(() => {
    const onPlay = () => togglePlay();
    window.addEventListener('lab-play', onPlay);
    return () => window.removeEventListener('lab-play', onPlay);
  }, [togglePlay]);

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(
    () =>
      mergeBridge(engine, {
        pickAt3d(xOrLon, zOrLat) {
          if (Math.abs(xOrLon) <= 3.2) {
            patch({ sectionX: Math.max(0, Math.min(1, xOrLon / 4.8 + 0.5)) });
            return;
          }
          const isWorld = Math.abs(xOrLon) <= 14 && Math.abs(zOrLat) <= 11;
          const lon = isWorld ? 73 + ((xOrLon / 28) + 0.5) * 62 : xOrLon;
          patch({ sectionX: Math.max(0, Math.min(1, (lon - 119.7) / 2.79)) });
        },
      }),
    [engine, patch],
  );

  const landRings = useMemo<readonly (readonly LonLat[])[]>(() => [TAIWAN_RING], []);

  /** 冰期陆桥：按海平面筛选出露的格子 */
  const shelfCells = useMemo(() => {
    if (!showStrait) return [];
    const cells: { key: string; x: number; y: number; w: number; h: number; color: string }[] = [];
    const step = 0.1;
    for (let lon = TAIWAN_BOUNDS.lon0; lon < TAIWAN_BOUNDS.lon1; lon += step) {
      for (let lat = TAIWAN_BOUNDS.lat0; lat < TAIWAN_BOUNDS.lat1; lat += step) {
        const elev = taiwanElevM(lon + step / 2, lat + step / 2);
        if (elev > 0) continue;
        const color = elev > sea ? '#c8b89a' : elev > -80 ? '#8fc4dc' : '#5a9ab8';
        cells.push({ key: `${lon.toFixed(1)}-${lat.toFixed(1)}`, x: lon, y: lat, w: step, h: step, color });
      }
    }
    return cells;
  }, [sea, showStrait]);

  const stage = (
    <B8Stage>
      <B8MapWrap
        legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
        readout={
          <MapReadout
            title={state.step === 2 ? '海平面' : state.step === 1 ? '剖切线' : state.step === 3 ? '外向型经济' : islet.name}
            value={state.step === 2 ? `${sea} m` : state.step === 1 ? `${sectionLon.toFixed(2)}°E` : state.step === 3 ? econ.period : islet.name}
            sub={
              state.step === 2
                ? `海峡出露 ${Math.round(exposed * 100)}%${sea < LAND_BRIDGE_SEA_M ? ' · 海峡成陆' : ''}`
                : state.step === 1
                  ? `${markerElev > 0 ? `海拔 ${Math.round(markerElev)} m · ${markerBand.name}` : '海域'} · 近 ${nearestCity.name}`
                  : state.step === 3
                    ? econ.note
                    : islet.note
            }
          />
        }
      >
        <LocalMap bounds={TAIWAN_BOUNDS} width={1000} height={1140} land={landRings} graticuleStep={1} paused={paused2d} ariaLabel="台湾岛地图">
          {({ proj }) => (
            <>
              {shelfCells.map((cell) => (
                <rect
                  key={cell.key}
                  x={proj.x(cell.x)}
                  y={proj.y(cell.y + cell.h)}
                  width={proj.x(cell.x + cell.w) - proj.x(cell.x)}
                  height={proj.y(cell.y) - proj.y(cell.y + cell.h)}
                  fill={cell.color}
                  opacity={0.85}
                />
              ))}
              {TAIWAN_RANGES.map((range) => (
                <path
                  key={range.id}
                  className="cnb-range"
                  d={range.pts.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' ')}
                  stroke={range.color}
                  strokeWidth={5}
                />
              ))}
              {TAIWAN_RIVERS.map((river) => (
                <path
                  key={river.id}
                  d={river.pts.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' ')}
                  fill="none"
                  stroke="#4a9ac8"
                  strokeWidth={2.2}
                />
              ))}
              <line
                x1={proj.x(TAIWAN_BOUNDS.lon0)}
                x2={proj.x(TAIWAN_BOUNDS.lon1)}
                y1={proj.y(TAIWAN_TROPIC_LAT)}
                y2={proj.y(TAIWAN_TROPIC_LAT)}
                stroke="#c06f17"
                strokeWidth={1.2}
                strokeDasharray="8 5"
              />
              <text className="cnb-note" x={proj.x(TAIWAN_BOUNDS.lon0) + 6} y={proj.y(TAIWAN_TROPIC_LAT) - 5}>
                北回归线 23.44°N
              </text>
              {TAIWAN_PEAKS.map((peak) => {
                const place = PEAK_LABEL[peak.id] ?? { dx: 9, dy: 3, anchor: 'start' as const };
                return (
                <g key={peak.id}>
                  <path
                    d={`M${proj.x(peak.lon)},${proj.y(peak.lat) - 9} l7,11 l-14,0 Z`}
                    fill={peak.id === 'yushan' ? '#eef2f6' : '#c8b89a'}
                    stroke="#2f261e"
                    strokeWidth={1}
                  />
                  <text
                    className="cnb-city-label"
                    x={proj.x(peak.lon) + place.dx}
                    y={proj.y(peak.lat) + place.dy}
                    textAnchor={place.anchor}
                  >
                    {peak.name} {peak.h}m
                  </text>
                </g>
                );
              })}
              {TAIWAN_CITIES.map((city) => (
                <g key={city.id}>
                  <circle className="cnb-city" cx={proj.x(city.lon)} cy={proj.y(city.lat)} r={3.2} />
                  <text className="cnb-city-label" x={proj.x(city.lon) + 6} y={proj.y(city.lat) + 4}>
                    {city.name}
                  </text>
                  {extra.showPop ? (
                    <rect
                      x={proj.x(city.lon) - 4}
                      y={proj.y(city.lat) - 6 - Math.min(70, city.popWan * 0.24)}
                      width={8}
                      height={Math.min(70, city.popWan * 0.24)}
                      fill="#ff9090"
                      stroke="#b23a38"
                      strokeWidth={0.7}
                    />
                  ) : null}
                </g>
              ))}
              {TAIWAN_ISLETS.filter((item) => item.lon < TAIWAN_BOUNDS.lon1).map((item) => (
                <g key={item.id} onClick={() => setIsletId(item.id)} style={{ cursor: 'pointer' }}>
                  <circle
                    cx={proj.x(item.lon)}
                    cy={proj.y(item.lat)}
                    r={item.id === isletId ? 9 : 5}
                    fill="#b23a38"
                    stroke="#fffdf6"
                    strokeWidth={1.3}
                  />
                  <text className="cnb-city-label" x={proj.x(item.lon) + 10} y={proj.y(item.lat) + 4}>
                    {item.name}
                  </text>
                </g>
              ))}
              {showSlice ? (
                <g>
                  <line x1={proj.x(sectionLon)} x2={proj.x(sectionLon)} y1={0} y2={proj.h} stroke="#b23a38" strokeWidth={2.4} />
                  <text className="cnb-hand" x={Math.min(proj.w - 150, proj.x(sectionLon) + 8)} y={22}>
                    南北剖切 {Math.round(sectionX * 100)}%
                  </text>
                  {/* 可拖动的剖切线：真实拖拽，不再是死提示 */}
                  <rect
                    x={proj.x(sectionLon) - 14}
                    y={0}
                    width={28}
                    height={proj.h}
                    fill="transparent"
                    pointerEvents="all"
                    style={{ cursor: 'ew-resize', touchAction: 'none' }}
                    onPointerDown={(event: ReactPointerEvent<SVGRectElement>) => {
                      lineDrag.current = true;
                      event.currentTarget.setPointerCapture(event.pointerId);
                      const svg = event.currentTarget.ownerSVGElement;
                      const ctm = svg?.getScreenCTM();
                      if (!svg || !ctm) return;
                      const pt = svg.createSVGPoint();
                      pt.x = event.clientX;
                      pt.y = event.clientY;
                      const lon = proj.lon(pt.matrixTransform(ctm.inverse()).x);
                      patch({ sectionX: Math.max(0, Math.min(1, (lon - 119.7) / 2.79)) });
                    }}
                    onPointerMove={(event: ReactPointerEvent<SVGRectElement>) => {
                      if (!lineDrag.current) return;
                      const svg = event.currentTarget.ownerSVGElement;
                      const ctm = svg?.getScreenCTM();
                      if (!svg || !ctm) return;
                      const pt = svg.createSVGPoint();
                      pt.x = event.clientX;
                      pt.y = event.clientY;
                      const lon = proj.lon(pt.matrixTransform(ctm.inverse()).x);
                      patch({ sectionX: Math.max(0, Math.min(1, (lon - 119.7) / 2.79)) });
                    }}
                    onPointerUp={() => {
                      lineDrag.current = false;
                    }}
                    onPointerCancel={() => {
                      lineDrag.current = false;
                    }}
                  />
                </g>
              ) : null}
            </>
          )}
        </LocalMap>
      </B8MapWrap>

      {showComposition ? (
        <div className="cnb-grid2">
          <Panel title="台湾省组成与海陆位置">
            <KeyValue
              items={[
                ['台湾岛', '我国第一大岛，面积约 3.6 万平方千米'],
                ['澎湖列岛', '台湾岛西侧，64 个岛屿'],
                ['钓鱼岛、赤尾屿', '台湾岛东北部海域的附属岛屿'],
                ['海陆位置', '北临东海，南临南海，西隔台湾海峡与福建相望，东临太平洋'],
                ['地形', '多山，平原主要分布在西部沿海；玉山 3952 m 是我国东部最高峰'],
              ]}
            />
            <div className="cnb-pill-row">
              {TAIWAN_ISLETS.map((item) => (
                <button key={item.id} type="button" className={`cnb-chip${item.id === isletId ? ' on' : ''}`} onClick={() => setIsletId(item.id)}>
                  {item.name}
                </button>
              ))}
            </div>
            <HintLine>{islet.note}</HintLine>
          </Panel>
          <Panel title="台湾省范围示意（含钓鱼岛、赤尾屿）">
            <LocalMap bounds={TAIWAN_WIDE_BOUNDS} width={520} height={420} land={landRings} graticuleStep={2} ariaLabel="台湾省范围">
              {({ proj }) => (
                <>
                  {TAIWAN_ISLETS.map((item) => (
                    <g key={item.id}>
                      <circle cx={proj.x(item.lon)} cy={proj.y(item.lat)} r={item.id === isletId ? 7 : 4} fill="#b23a38" stroke="#fffdf6" strokeWidth={1} />
                      <text className="cnb-city-label" x={proj.x(item.lon) + 8} y={proj.y(item.lat) + 4}>
                        {item.name}
                      </text>
                    </g>
                  ))}
                  <text className="cnb-hand" x={proj.x(119.3)} y={proj.y(24.6)}>台湾海峡</text>
                  <text className="cnb-hand" x={proj.x(122.6)} y={proj.y(23.4)}>太平洋</text>
                </>
              )}
            </LocalMap>
          </Panel>
        </div>
      ) : null}

      {showSlice ? (
        <div className="cnb-grid2">
          <Panel title={`南北向剖面（剖切线 ${sectionLon.toFixed(2)}°E）`}>
            <ProfileChart
              samples={profileSamples}
              marker={markerFraction}
              markerLabel="玉山 23.47°N"
              yMin={-400}
              yMax={4200}
              height={230}
              xLabels={[
                [0.05, '南 · 南海'],
                [0.43, '玉山'],
                [0.95, '北 · 东海'],
              ]}
            />
            <HintLine>
              拖动地图上的红色剖切线（或右侧滑块）：剖切线与玉山纬度交点{markerElev > 0 ? `海拔 ${Math.round(markerElev)} m · ${markerBand.name}（${markerBand.use}）` : '在海域'}；最近的城市是{nearestCity.name}。
            </HintLine>
          </Panel>
          <Panel title="垂直植被带与物产">
            <table className="cnb-table">
              <thead>
                <tr>
                  <th>海拔</th>
                  <th>植被带</th>
                  <th>物产</th>
                </tr>
              </thead>
              <tbody>
                {TAIWAN_VEG_BANDS.map((band) => (
                  <tr key={band.id} className={band.id === markerBand.id && markerElev > 0 ? 'on' : undefined}>
                    <td>{band.max > 9000 ? '> 3700 m' : `≤ ${band.max} m`}</td>
                    <td>
                      <span className="cnb-badge" style={{ background: band.color }}>{band.name}</span>
                    </td>
                    <td>{band.use}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      ) : null}

      {showStrait ? (
        <div className="cnb-grid2">
          <Panel title="台湾海峡剖面（示意）">
            <StraitSection seaLevelM={sea} />
            <HintLine>{STRAIT_FACTS.note}</HintLine>
          </Panel>
          <Panel title="海平面下降与陆桥">
            <KeyValue
              items={[
                ['当前海平面', `${sea} m`],
                ['海峡出露比例', `${Math.round(exposed * 100)}%`],
                ['海峡平均深度', `约 ${STRAIT_FACTS.avgDepth} m（最深处约 ${STRAIT_FACTS.maxDepth} m）`],
                ['结论', sea < LAND_BRIDGE_SEA_M ? '海峡成陆：台湾与大陆连成一片' : '海峡仍是浅海'],
              ]}
            />
            <HintLine>冰期海平面比现在低约 120 米；台湾海峡全部位于大陆架上。</HintLine>
          </Panel>
        </div>
      ) : null}

      {state.step === 3 ? (
        <div className="cnb-grid2">
          <Panel title="宝岛美称配对（先点左边，再点右边）">
            <MatchGame
              left={TAIWAN_NICKNAMES.map((item) => ({ id: item.id, text: item.nickname }))}
              right={[...TAIWAN_NICKNAMES].sort((a, b) => a.product.localeCompare(b.product)).map((item) => ({ id: item.id, text: item.product }))}
              pairs={new Map(TAIWAN_NICKNAMES.map((item) => [item.id, item.id] as const))}
            />
          </Panel>
          <Panel title="“进口—加工—出口”型经济">
            <EconFlow period={extra.econPeriod} />
            <div className="cnb-pill-row">
              {TAIWAN_ECON.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`cnb-chip${item.key === extra.econPeriod ? ' on' : ''}`}
                  onClick={() => patch({ econPeriod: item.key })}
                >
                  {item.period}
                </button>
              ))}
            </div>
          </Panel>
          <Panel title="两岸渊源">
            <KeyValue items={TAIWAN_TIES.map((item) => [item.title, item.text])} />
          </Panel>
        </div>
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
        <ControlSection title="视角" note="与 3D 剧场机位同步">
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={state.view}
            onSelect={(key) => engineApi.setView(key)}
          />
        </ControlSection>

        <ControlSection title="东西剖切" note="剖切线自西向东 0 → 100%">
          <TickSlider
            label="剖切位置"
            value={Math.round(sectionX * 100)}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(value) => patch({ sectionX: value / 100 })}
          />
          <HintLine>
            {markerElev > 0 ? `${sectionLon.toFixed(2)}°E · 海拔 ${Math.round(markerElev)} m · ${markerBand.name}` : `${sectionLon.toFixed(2)}°E · 海域`}
          </HintLine>
        </ControlSection>

        <ControlSection title="冰期海平面" note="海平面 0 → −120 米">
          <TickSlider label="海平面" value={sea} min={-120} max={0} step={5} unit=" m" onChange={(value) => patch({ seaLevelM: value })} />
          <ToggleSwitch
            checked={extra.showPop}
            onChange={(checked) => patch({ showPop: checked })}
            label="显示人口柱"
            hint="西部平原城市人口稠密，东部山区稀少"
          />
        </ControlSection>

        <ControlSection title="经济时期" note="四个时期依次播放">
          <PresetPills
            items={TAIWAN_ECON.map((item) => ({ key: item.key, label: item.period }))}
            active={extra.econPeriod}
            onSelect={(key) => patch({ econPeriod: key as EconPeriodKey })}
          />
          <HintLine>{econ.note}</HintLine>
        </ControlSection>

        <div className="n-readouts">
          <Readout label="剖切" value={Math.round(sectionX * 100)} unit="%" tone="blue" />
          <Readout label="经度" value={sectionLon.toFixed(2)} unit="°E" tone="red" />
          <Readout label="海平面" value={sea} unit=" m" tone="amber" />
          <Readout label="出露" value={Math.round(exposed * 100)} unit="%" tone="green" />
        </div>

        <ChinaNotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="台湾岛西部平原盛产稻米、甘蔗和香蕉、菠萝；一半以上的土地覆盖森林。" />}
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
      zoomTitle="台湾 · 祖国的宝岛"
    />
  );
}
