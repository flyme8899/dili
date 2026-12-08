/**
 * `/tarim` 塔里木盆地 · 干旱的宝地（八年级下册 8b-11 · 西北地区）。
 *
 * 2D 书页：
 * - 步骤 0「干旱的盆地」：天山—昆仑山环抱塔克拉玛干沙漠，绿洲与城镇沿山麓分布，塔里木河与南疆铁路；
 * - 步骤 1「切开盆地看融水」：沿经线 `sectionLon` 南北切开，拖动月份 `1–12` 看冰雪融水怎样流进绿洲；
 * - 步骤 2「沙漠公路固沙」：草方格 → 防护林带的固沙原理（书页内原理示意）；
 * - 步骤 3「西气东输」：一线 / 二线全国管网与沿线生态保护。
 *
 * 3D 联动（src/scenes3d/8b/tarim.ts）：
 * `sceneMode`（basin / desertRoad / pipeline）、`sectionLon`（76–92，默认 84）、
 * `month`（1–12，默认 7）、`gasLine`（1 / 2 / both，默认 both）、视角 basin / desertRoad / pipeline。
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  DESERT_ROAD_PATH,
  DESERT_ROAD_STAGES,
  GAS_LINES,
  GAS_LINE_KEYS,
  GRASS_GRID_FACTS,
  PIPELINE_ECO,
  TAKLAMAKAN,
  TARIM_BOUNDS,
  TARIM_DRY_REASONS,
  TARIM_FACTS,
  TARIM_MONTH_NAMES,
  TARIM_OASES,
  TARIM_RAILWAY,
  TARIM_RANGES,
  TARIM_RIVER,
  TARIM_WATER_SOURCE,
  TARIM_ZONE_INFO,
  tarimElevM,
  tarimMeltFactor,
  tarimSectionProfile,
  type GasLineKey,
  type TarimMode,
  type TarimZone,
} from '@/data/geo/chinaRegionsWestChina';
import {
  C8LabShell,
  C8Panel,
  C8Stage,
  ChinaMapFrame,
  ChinaOutline,
  ChinaRaster,
  DiagramSvg,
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
  SouthSeaInset,
  StageHud,
  RegionFrame,
  clamp,
  createChinaProjection,
  createRegionProj,
  elevColor,
  isInChina,
  pickToLonLat,
  pointsToPath,
  useC8Lab,
  type StageProj,
} from './_china8bSharedC';

const page = pageBySlug.get('tarim')!;

const STEPS = ['干旱的盆地', '切开盆地看融水', '沙漠公路固沙', '西气东输'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['basin', '塔里木盆地', '盆地'],
  ['desertRoad', '沙漠公路', '公路'],
  ['pipeline', '西气东输', '管道'],
];

interface TarimExtra extends Record<string, unknown> {
  sceneMode: TarimMode;
  sectionLon: number;
  month: number;
  gasLine: GasLineKey;
}

const INITIAL_EXTRA: TarimExtra = {
  sceneMode: 'basin',
  sectionLon: 84,
  month: 7,
  gasLine: 'both',
};

const STEP_DEFAULTS: Record<number, Partial<TarimExtra> & { view?: string }> = {
  0: { sceneMode: 'basin', view: 'basin', sectionLon: 84, month: 7 },
  1: { sceneMode: 'basin', view: 'basin', sectionLon: 84, month: 7 },
  2: { sceneMode: 'desertRoad', view: 'desertRoad' },
  3: { sceneMode: 'pipeline', view: 'pipeline', gasLine: 'both' },
};

const STEP_LEADS = [
  '塔里木盆地深居内陆，天山、昆仑山、阿尔金山和帕米尔高原四面环抱，海洋水汽进不来，降水极少。',
  '沿一条经线把盆地南北切开：高山冰雪融水顺冲积扇流下来，在山麓形成片片绿洲。',
  '为什么要在沙漠里修公路？流沙会掩埋路基，先用草方格固沙，再种防护林带。',
  '塔里木盆地是我国最大的内陆含油气盆地，天然气通过西气东输管道送到东部地区。',
];

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['山脉', '#8a7a66', 'line'],
    ['塔克拉玛干沙漠', '#e0c183', 'fill'],
    ['绿洲与城镇', '#4a9a58', 'dot'],
    ['塔里木河', '#3a8fd8', 'line'],
  ],
  1: [
    ['剖切经线', '#b23a38', 'dash'],
    ['冰雪融水', '#6ec8ff', 'line'],
    ['绿洲', '#4a9a58', 'dot'],
  ],
  2: [
    ['草方格', '#b89a5a', 'fill'],
    ['防护林带', '#2d6a3a', 'fill'],
    ['公路', '#2a2a2a', 'fill'],
  ],
  3: [
    ['西气东输一线', '#ff8c42', 'line'],
    ['西气东输二线', '#ffb347', 'line'],
    ['城市', '#b23a38', 'dot'],
  ],
};

const MAP_W = 900;
const MAP_H = 520;

function readExtra(state: LabEngineState): TarimExtra {
  const mode = typeof state.sceneMode === 'string' ? state.sceneMode : 'basin';
  const sceneMode: TarimMode = mode === 'desertRoad' || mode === 'pipeline' ? mode : 'basin';
  const rawLon = typeof state.sectionLon === 'number' && Number.isFinite(state.sectionLon) ? state.sectionLon : 84;
  const rawMonth = typeof state.month === 'number' && Number.isFinite(state.month) ? state.month : 7;
  const rawGas = typeof state.gasLine === 'string' ? state.gasLine : 'both';
  return {
    sceneMode,
    sectionLon: clamp(rawLon, 76, 92),
    month: clamp(Math.round(rawMonth), 1, 12),
    gasLine: (GAS_LINE_KEYS as readonly string[]).includes(rawGas) ? (rawGas as GasLineKey) : 'both',
  };
}

const rasterColor = (lon: number, lat: number): readonly [number, number, number, number] =>
  isInChina(lon, lat) ? elevColor(tarimElevM(lon, lat)) : [233, 229, 216, 255];

// ───────────────────────── 区域图（盆地） ─────────────────────────
function BasinLayers({
  proj,
  extra,
  step,
  activeOasis,
  onPickOasis,
}: {
  proj: StageProj;
  extra: TarimExtra;
  step: number;
  activeOasis: string | null;
  onPickOasis: (name: string) => void;
}) {
  const melt = tarimMeltFactor(extra.month);
  const desert = useMemo(() => pointsToPath(proj, TAKLAMAKAN, true), [proj]);
  const river = useMemo(() => pointsToPath(proj, TARIM_RIVER), [proj]);
  const railway = useMemo(() => pointsToPath(proj, TARIM_RAILWAY), [proj]);
  const ranges = useMemo(
    () => TARIM_RANGES.map((range) => ({ range, d: pointsToPath(proj, range.path), at: proj.project(range.labelAt[0], range.labelAt[1]) })),
    [proj],
  );
  const oases = useMemo(
    () => TARIM_OASES.map((oasis) => ({ oasis, at: proj.project(oasis.lon, oasis.lat) })),
    [proj],
  );
  const topAt = proj.project(extra.sectionLon, 43.9);
  const bottomAt = proj.project(extra.sectionLon, 35.6);
  const desertLabel = proj.project(82.6, 39.1);
  const riverLabel = proj.project(83.2, 41.3);
  const activeNote = TARIM_OASES.find((item) => item.name === activeOasis)?.note ?? null;

  return (
    <g>
      <defs>
        <clipPath id="cc-tarim-clip">
          <rect x={0} y={0} width={MAP_W} height={MAP_H} />
        </clipPath>
      </defs>
      <g clipPath="url(#cc-tarim-clip)">
        <path d={desert} fill="#e0c183" fillOpacity={0.82} stroke="#c9a86a" strokeWidth={1} />
        {ranges.map(({ range, d }) => (
          <path
            key={range.id}
            d={d}
            fill="none"
            stroke={range.color}
            strokeWidth={5}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.7}
          />
        ))}
        <path d={river} fill="none" stroke="#3a8fd8" strokeWidth={2.4} strokeLinecap="round" />
        <path d={railway} fill="none" stroke="#4a4035" strokeWidth={1.6} strokeDasharray="6 4" strokeLinecap="round" />
        {melt > 0.12
          ? oases.map(({ oasis, at }) => {
              if (!at) return null;
              const from = proj.project(oasis.lon, oasis.lat > 39 ? 42.4 : 36.6);
              if (!from) return null;
              return (
                <path
                  key={`melt-${oasis.name}`}
                  className="cc-flow"
                  d={`M${from[0].toFixed(1)},${from[1].toFixed(1)} L${at[0].toFixed(1)},${at[1].toFixed(1)}`}
                  fill="none"
                  stroke="#6ec8ff"
                  strokeWidth={1.8}
                  opacity={0.25 + melt * 0.6}
                />
              );
            })
          : null}
        {/* 国界必须放在 clipPath 内：区域投影下整条国界会向右上溢出到 x≈3483 */}
        <ChinaOutline proj={proj} />
      </g>
      {ranges.map(({ range, at }) =>
        at ? (
          <text key={`${range.id}-label`} x={at[0]} y={at[1]} fontSize={13} fill={INK} textAnchor="middle" className="cc-label">
            {range.name}
          </text>
        ) : null,
      )}
      {desertLabel ? (
        <text x={desertLabel[0]} y={desertLabel[1]} fontSize={14} fill="#8a6a30" textAnchor="middle" className="cc-label">
          塔克拉玛干沙漠
        </text>
      ) : null}
      {riverLabel ? (
        <text x={riverLabel[0]} y={riverLabel[1]} fontSize={11} fill="#2b67a3" className="cc-label">
          塔里木河
        </text>
      ) : null}
      {oases.map(({ oasis, at }) =>
        at ? (
          <g
            key={oasis.name}
            style={{ cursor: 'pointer' }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => onPickOasis(oasis.name)}
          >
            {activeOasis === oasis.name ? (
              <circle cx={at[0]} cy={at[1]} r={12} fill="none" stroke={RED} strokeWidth={2} />
            ) : null}
            <circle
              cx={at[0]}
              cy={at[1]}
              r={4.2 + melt * 3.4}
              fill="#4a9a58"
              fillOpacity={0.85}
              stroke="#fffdf6"
              strokeWidth={1}
            />
            <text x={at[0] + 7} y={at[1] + 4} fontSize={11} fill={INK} className="cc-label">
              {oasis.name}
            </text>
          </g>
        ) : null,
      )}
      {step >= 1 && topAt && bottomAt ? (
        <g pointerEvents="none">
          <line
            x1={topAt[0]}
            y1={topAt[1]}
            x2={bottomAt[0]}
            y2={bottomAt[1]}
            stroke={RED}
            strokeWidth={2.4}
            strokeDasharray="8 5"
          />
          <circle cx={topAt[0]} cy={topAt[1]} r={5} fill={RED} stroke="#fffdf6" strokeWidth={1} />
          <text x={topAt[0] + 8} y={topAt[1] + 4} fontSize={12} fill={RED} className="cc-label">
            {extra.sectionLon.toFixed(1)}°E 剖切线
          </text>
        </g>
      ) : null}
      <text x={16} y={26} fontSize={13} fill={INK} className="cc-label cc-plain">
        {step >= 1 ? '拖动图面移动剖切经线' : '点一点绿洲，看它们都在山麓'}
      </text>
      {step === 0 ? (
        <text x={16} y={44} fontSize={11} fill={activeNote ? RED : SOFT} className="cc-label cc-plain">
          {activeNote ? `绿洲 · ${activeOasis}：${activeNote}` : '塔里木盆地的绿洲都分布在山麓冲积扇上'}
        </text>
      ) : null}
    </g>
  );
}

// ───────────────────────── 南北剖面 ─────────────────────────
function SectionProfile({ lon, month }: { lon: number; month: number }) {
  const pts = useMemo(() => tarimSectionProfile(lon), [lon]);
  const melt = tarimMeltFactor(month);
  const x0 = 46;
  const x1 = 854;
  const yTop = 46;
  const yBase = 248;
  const latMax = 44;
  const latMin = 35.4;
  const elevMax = 5400;
  const elevMin = 500;
  const xOf = (lat: number) => x0 + ((latMax - lat) / (latMax - latMin)) * (x1 - x0);
  const yOf = (elev: number) => yBase - ((elev - elevMin) / (elevMax - elevMin)) * (yBase - yTop);

  const area =
    `M${x0},${yBase} ` +
    pts.map((p) => `L${xOf(p.lat).toFixed(1)},${yOf(p.elev).toFixed(1)}`).join(' ') +
    ` L${x1},${yBase} Z`;

  const segments: { zone: TarimZone; d: string }[] = [];
  let current: TarimZone | null = null;
  let buffer: string[] = [];
  for (const p of pts) {
    const point = `${xOf(p.lat).toFixed(1)},${yOf(p.elev).toFixed(1)}`;
    if (p.zone !== current) {
      if (current && buffer.length > 1) segments.push({ zone: current, d: buffer.join(' ') });
      current = p.zone;
      buffer = [`M${point}`];
    } else {
      buffer.push(`L${point}`);
    }
  }
  if (current && buffer.length > 1) segments.push({ zone: current, d: buffer.join(' ') });

  const zoneLabels = (['tianshan', 'fan', 'oasis', 'desert', 'kunlun'] as TarimZone[]).map((zone) => {
    const inZone = pts.filter((p) => p.zone === zone);
    if (!inZone.length) return null;
    const mid = inZone[Math.floor(inZone.length / 2)];
    return { zone, x: xOf(mid.lat), y: yOf(mid.elev) };
  });

  const snowY = yOf(4300);
  const meltSpots = [41.8, 41.1, 38.1, 37.5];

  return (
    <DiagramSvg viewBox="0 0 900 290" label="塔里木盆地南北剖面">
      <rect x={0} y={0} width={900} height={290} fill="#fbf7ec" />
      <path d={area} fill="#ead9b4" />
      {segments.map((seg, index) => (
        <path
          key={index}
          d={seg.d}
          fill="none"
          stroke={TARIM_ZONE_INFO[seg.zone].color}
          strokeWidth={4}
          strokeLinecap="round"
        />
      ))}
      <line x1={x0} x2={x1} y1={snowY} y2={snowY} stroke="#9fb8d8" strokeWidth={1} strokeDasharray="5 4" />
      <text x={x1 - 4} y={snowY - 5} fontSize={10} fill="#5f86a0" textAnchor="end">
        雪线
      </text>
      {zoneLabels.map((item) =>
        item ? (
          <text key={item.zone} x={item.x} y={item.y - 12} fontSize={12} fill={INK} textAnchor="middle" className="cc-label">
            {TARIM_ZONE_INFO[item.zone].name}
          </text>
        ) : null,
      )}
      {melt > 0.12
        ? meltSpots.map((lat) => {
            const fromLat = lat > 39.5 ? lat + 0.9 : lat - 0.9;
            return (
              <path
                key={lat}
                className="cc-flow"
                d={`M${xOf(fromLat).toFixed(1)},${yOf(tarimElevM(lon, fromLat) + 380).toFixed(1)} L${xOf(lat).toFixed(1)},${yOf(tarimElevM(lon, lat)).toFixed(1)}`}
                fill="none"
                stroke="#3a8fd8"
                strokeWidth={2}
                opacity={0.3 + melt * 0.6}
              />
            );
          })
        : null}
      <line x1={x0} x2={x1} y1={yBase} y2={yBase} stroke="#6f6150" strokeWidth={1.2} />
      {[44, 42, 40, 38, 36].map((lat) => (
        <g key={lat}>
          <line x1={xOf(lat)} x2={xOf(lat)} y1={yBase} y2={yBase + 5} stroke="#6f6150" strokeWidth={1} />
          <text x={xOf(lat)} y={yBase + 18} fontSize={10} fill={SOFT} textAnchor="middle">
            {lat}°N
          </text>
        </g>
      ))}
      <text x={x0} y={22} fontSize={13} fill={INK}>
        {lon.toFixed(1)}°E 南北剖面 · {TARIM_MONTH_NAMES[month - 1]} · 融水强度 {Math.round(melt * 100)}%
      </text>
      <text x={x1} y={22} fontSize={11} fill={SOFT} textAnchor="end">
        北 ← → 南
      </text>
      <text x={x0} y={278} fontSize={11} fill={SOFT}>
        {melt > 0.12
          ? '夏季气温高，冰雪融水顺冲积扇流进山麓绿洲。'
          : '冬季气温低，冰雪几乎不融，绿洲靠水库和地下水维持。'}
      </text>
    </DiagramSvg>
  );
}

// ───────────────────────── 沙漠公路固沙 ─────────────────────────
function DesertRoadDiagram({ stage }: { stage: number }) {
  const info = DESERT_ROAD_STAGES[clamp(stage, 0, 2)];
  const dunes = stage === 0;
  return (
    <DiagramSvg viewBox="0 0 900 300" label="沙漠公路固沙原理">
      <rect x={0} y={0} width={900} height={300} fill="#f6ecd4" />
      <path d="M0,232 Q120,198 240,226 T480,222 T720,228 T900,216 L900,300 L0,300 Z" fill="#e0c183" />
      <path d="M0,240 L900,240 L900,300 L0,300 Z" fill="#d4b172" />
      <rect x={330} y={214} width={240} height={28} fill="#4a4035" />
      <rect x={346} y={210} width={208} height={8} fill="#2a2a2a" />
      <text x={450} y={206} fontSize={11} fill="#fffdf6" textAnchor="middle">
        沙漠公路
      </text>
      {stage >= 1
        ? Array.from({ length: 9 }, (_, i) => (
            <g key={`grid-${i}`}>
              <rect x={60 + i * 26} y={226} width={22} height={12} fill="none" stroke="#8a6a30" strokeWidth={1.4} />
              <rect x={624 + i * 26} y={226} width={22} height={12} fill="none" stroke="#8a6a30" strokeWidth={1.4} />
            </g>
          ))
        : null}
      {stage >= 2
        ? Array.from({ length: 8 }, (_, i) => (
            <g key={`tree-${i}`}>
              <path d={`M${40 + i * 30},234 l8,-28 l8,28 Z`} fill="#2d6a3a" />
              <path d={`M${640 + i * 30},234 l8,-28 l8,28 Z`} fill="#2d6a3a" />
            </g>
          ))
        : null}
      {dunes
        ? Array.from({ length: 5 }, (_, i) => (
            <path
              key={`dune-${i}`}
              d={`M${80 + i * 170},240 q40,-34 84,0 Z`}
              fill="#e8cf96"
              stroke="#c9a86a"
              strokeWidth={1}
            />
          ))
        : null}
      {dunes
        ? Array.from({ length: 6 }, (_, i) => (
            <path
              key={`wind-${i}`}
              className="cc-flow"
              d={`M${70 + i * 130},150 q60,-14 120,0`}
              fill="none"
              stroke="#b89a5a"
              strokeWidth={2}
            />
          ))
        : null}
      <text x={20} y={26} fontSize={13} fill={INK}>
        {info.name}
      </text>
      <text x={20} y={46} fontSize={11} fill={SOFT}>
        {info.text}
      </text>
      <text x={880} y={26} fontSize={12} fill={info.sandMove > 50 ? RED : '#3d7a4f'} textAnchor="end">
        流沙移动 {info.sandMove}%
      </text>
    </DiagramSvg>
  );
}

/** 沙漠公路位置小图 */
function RoadLocator({ proj }: { proj: StageProj }) {
  const desert = useMemo(() => pointsToPath(proj, TAKLAMAKAN, true), [proj]);
  const road = useMemo(() => pointsToPath(proj, DESERT_ROAD_PATH), [proj]);
  return (
    <svg className="cc-svg cc-static" viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label="沙漠公路位置">
      <rect x={0} y={0} width={MAP_W} height={MAP_H} fill="#f3ead7" />
      <path d={desert} fill="#e0c183" fillOpacity={0.85} stroke="#c9a86a" strokeWidth={1} />
      <path d={road} fill="none" stroke="#2a2a2a" strokeWidth={4} strokeLinecap="round" />
      {DESERT_ROAD_PATH.map(([lon, lat], index) => {
        const at = proj.project(lon, lat);
        if (!at) return null;
        return <circle key={index} cx={at[0]} cy={at[1]} r={4} fill={index === 0 ? '#b23a38' : '#2a2a2a'} />;
      })}
      <text x={16} y={26} fontSize={13} fill={INK} className="cc-label cc-plain">
        塔里木沙漠公路（轮南—民丰，示意）
      </text>
    </svg>
  );
}

// ───────────────────────── 西气东输全国图 ─────────────────────────
function PipelineLayers({ proj, gasLine }: { proj: StageProj; gasLine: GasLineKey }) {
  const lines = useMemo(() => GAS_LINES.map((line) => ({ line, d: pointsToPath(proj, line.path) })), [proj]);
  const cities = [
    { name: '轮南', lon: 84.2, lat: 41.3 },
    { name: '上海', lon: 121.5, lat: 31.2 },
    { name: '北京', lon: 116.4, lat: 39.9 },
    { name: '西安', lon: 108.9, lat: 34.3 },
    { name: '广州', lon: 113.3, lat: 23.1 },
  ];
  return (
    <g>
      <defs>
        <clipPath id="cc-pipe-clip">
          <rect x={0} y={0} width={STAGE_W} height={STAGE_H} />
        </clipPath>
      </defs>
      <rect x={0} y={0} width={STAGE_W} height={STAGE_H} fill={SEA} />
      <ChinaOutline proj={proj} fill={LAND} stroke="#6b5a44" width={1.1} />
      <g clipPath="url(#cc-pipe-clip)">
        {lines.map(({ line, d }) => {
          const visible = gasLine === 'both' || gasLine === line.key;
          if (!visible) return null;
          return (
            <g key={line.key}>
              <path d={d} fill="none" stroke={line.color} strokeWidth={5} strokeLinecap="round" opacity={0.35} />
              <path className="cc-flow" d={d} fill="none" stroke={line.color} strokeWidth={2.6} strokeLinecap="round" />
            </g>
          );
        })}
      </g>
      {cities.map((city) => {
        const at = proj.project(city.lon, city.lat);
        if (!at) return null;
        return (
          <g key={city.name}>
            <circle cx={at[0]} cy={at[1]} r={4} fill={RED} stroke="#fffdf6" strokeWidth={1} />
            <text x={at[0] + 7} y={at[1] + 4} fontSize={11} fill={INK} className="cc-label">
              {city.name}
            </text>
          </g>
        );
      })}
      <SouthSeaInset x={STAGE_W - 146} y={STAGE_H - 182} w={132} h={168} showNames={false} />
      <text x={18} y={26} fontSize={13} fill={INK} className="cc-label cc-plain">
        西气东输 · 一线 / 二线（线路为示意）
      </text>
    </g>
  );
}

// ───────────────────────── 页面 ─────────────────────────
export default function TarimLab() {
  const [roadStage, setRoadStage] = useState(0);
  const [activeOasis, setActiveOasis] = useState<string | null>(null);
  const patchRef = useRef<(partial: Partial<TarimExtra>) => void>(() => {});

  const bridge = useMemo<Partial<LabEngine3DBridge<LabEngineState>>>(
    () => ({
      pickAt3d(xOrLon, zOrLat) {
        const ll = pickToLonLat(xOrLon, zOrLat);
        if (!ll) return;
        patchRef.current({ sectionLon: clamp(ll.lon, 76, 92) });
      },
    }),
    [],
  );

  const rt = useC8Lab<TarimExtra>({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL_EXTRA,
    read: readExtra,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: STEP_DEFAULTS,
    bridge,
    onPlay: ({ step, extra, patch }) => {
      if (extra.sceneMode === 'pipeline') {
        const order: GasLineKey[] = ['1', '2', 'both'];
        patch({ gasLine: order[(order.indexOf(extra.gasLine) + 1) % order.length] });
        return;
      }
      if (step === 2) {
        setRoadStage((value) => (value + 1) % 3);
        return;
      }
      patch({ month: (extra.month % 12) + 1 });
    },
  });
  const { state, extra, patch } = rt;
  patchRef.current = patch;

  const regionProj = useMemo(() => createRegionProj(TARIM_BOUNDS, MAP_W, MAP_H), []);
  const chinaProj = useMemo(() => createChinaProjection(STAGE_W, STAGE_H), []);
  const melt = tarimMeltFactor(extra.month);

  const setMode = useCallback(
    (mode: TarimMode) => {
      patch({ sceneMode: mode });
      rt.setView(mode);
    },
    [patch, rt],
  );

  const raster = useMemo(
    () => <ChinaRaster proj={regionProj} width={MAP_W} height={MAP_H} cell={3} colorAt={rasterColor} className="cc-raster" />,
    [regionProj],
  );

  const stage = (
    <C8Stage paused={rt.paused2d}>
      {extra.sceneMode === 'pipeline' ? (
        <ChinaMapFrame>
          <PipelineLayers proj={chinaProj} gasLine={extra.gasLine} />
        </ChinaMapFrame>
      ) : extra.sceneMode === 'desertRoad' ? (
        <>
          <DesertRoadDiagram stage={roadStage} />
          <RoadLocator proj={regionProj} />
        </>
      ) : (
        <>
          <RegionFrame
            proj={regionProj}
            width={MAP_W}
            height={MAP_H}
            raster={raster}
            label="塔里木盆地地图"
            onPick={(lon) => patch({ sectionLon: clamp(lon, 76, 92) })}
          >
            <BasinLayers
              proj={regionProj}
              extra={extra}
              step={state.step}
              activeOasis={activeOasis}
              onPickOasis={setActiveOasis}
            />
          </RegionFrame>
          <SectionProfile lon={extra.sectionLon} month={extra.month} />
        </>
      )}
      <StageHud
        items={[
          ['场景', extra.sceneMode === 'basin' ? '盆地' : extra.sceneMode === 'desertRoad' ? '沙漠公路' : '西气东输'],
          ['剖切经线', `${extra.sectionLon.toFixed(1)}°E`],
          ['月份', TARIM_MONTH_NAMES[extra.month - 1]],
          ['融水强度', `${Math.round(melt * 100)}%`],
        ]}
      />
      {extra.sceneMode === 'basin' && state.step === 0 ? (
        <C8Panel title="为什么这么干？">
          <div className="cn8-grid2">
            {TARIM_DRY_REASONS.map((item) => (
              <div key={item.title}>
                <b style={{ fontSize: 12, color: INK }}>{item.title}</b>
                <p className="cn8-note">{item.text}</p>
              </div>
            ))}
          </div>
        </C8Panel>
      ) : null}
      {extra.sceneMode === 'desertRoad' ? (
        <C8Panel title="草方格三件事">
          {GRASS_GRID_FACTS.map((fact) => (
            <p key={fact} className="cn8-note">
              · {fact}
            </p>
          ))}
        </C8Panel>
      ) : null}
      {extra.sceneMode === 'pipeline' ? (
        <C8Panel title="管道沿线的生态保护">
          <div className="cn8-grid2">
            {PIPELINE_ECO.map((item) => (
              <div key={item.title}>
                <b style={{ fontSize: 12, color: INK }}>{item.title}</b>
                <p className="cn8-note">{item.text}</p>
              </div>
            ))}
          </div>
        </C8Panel>
      ) : null}
    </C8Stage>
  );

  const notes = (
    <>
      <NotesHead steps={STEPS} step={state.step} lead={STEP_LEADS[state.step] ?? STEP_LEADS[0]} />
      <NotesBody
        page={page}
        steps={STEPS}
        step={state.step}
        onStep={rt.setStep}
        thinkOpen={rt.thinkOpen}
        onToggleThink={() => rt.setThinkOpen(!rt.thinkOpen)}
        thinkExtra="高山冰雪融水是绿洲的命脉：夏季融水多，绿洲和农田最需要水；冬季融水少，靠水库和地下水。"
      >
        <ControlSection title="场景" note="2D 与 3D 同步切换">
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={extra.sceneMode}
            onSelect={(key) => setMode(key as TarimMode)}
          />
        </ControlSection>

        {extra.sceneMode === 'basin' ? (
          <ControlSection title="剖切与月份" note="拖图或拖滑块">
            <TickSlider
              label="剖切经线"
              value={extra.sectionLon}
              min={76}
              max={92}
              step={0.5}
              unit="°E"
              onChange={(value) => patch({ sectionLon: value })}
            />
            <TickSlider
              label="月份"
              value={extra.month}
              min={1}
              max={12}
              step={1}
              unit="月"
              onChange={(value) => patch({ month: value })}
            />
            <p className="cn8-note">
              3D 场景会在同一条经线上把地形切开；{TARIM_MONTH_NAMES[extra.month - 1]}融水强度约{' '}
              {Math.round(melt * 100)}%。
            </p>
          </ControlSection>
        ) : null}

        {extra.sceneMode === 'desertRoad' ? (
          <ControlSection title="固沙步骤" note="书页内原理示意，3D 同步显示沙漠公路">
            <PresetPills
              items={DESERT_ROAD_STAGES.map((item) => ({ key: String(item.step), label: item.name }))}
              active={String(roadStage)}
              onSelect={(key) => setRoadStage(Number(key))}
            />
            <p className="cn8-note">{DESERT_ROAD_STAGES[roadStage].text}</p>
          </ControlSection>
        ) : null}

        {extra.sceneMode === 'pipeline' ? (
          <ControlSection title="管线" note="点 3D 场景也能切换">
            <PresetPills
              items={[
                { key: '1', label: '一线' },
                { key: '2', label: '二线' },
                { key: 'both', label: '两条都看' },
              ]}
              active={extra.gasLine}
              onSelect={(key) => patch({ gasLine: key as GasLineKey })}
            />
            {GAS_LINES.filter((line) => extra.gasLine === 'both' || extra.gasLine === line.key).map((line) => (
              <p key={line.key} className="cn8-note">
                <b style={{ color: INK }}>{line.name}</b>：{line.from} → {line.to}。{line.note}
              </p>
            ))}
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout
            label="当前场景"
            value={extra.sceneMode === 'basin' ? '盆地' : extra.sceneMode === 'desertRoad' ? '公路' : '管道'}
            tone="blue"
          />
          <Readout label="剖切经线" value={extra.sectionLon.toFixed(1)} unit="°E" tone="red" />
          <Readout label="月份" value={extra.month} unit="月" tone="amber" />
          <Readout label="融水" value={Math.round(melt * 100)} unit="%" tone="green" />
        </div>

        <C8Panel title="塔里木盆地速记">
          <div className="cn8-kv">
            {TARIM_FACTS.map((fact) => (
              <span key={fact.label} style={{ display: 'contents' }}>
                <b>{fact.label}</b>
                <span>
                  {fact.value} · {fact.note}
                </span>
              </span>
            ))}
          </div>
        </C8Panel>

        <C8Panel title="绿洲的水从哪里来" hint="山地降水与冰雪融水是绿洲的两大水源（示意比例）。">
          <MiniBars
            items={TARIM_WATER_SOURCE.map((item) => ({ label: item.name, value: item.share, color: item.color }))}
            max={100}
            unit="%"
          />
        </C8Panel>
      </NotesBody>
    </>
  );

  return (
    <C8LabShell
      rt={rt}
      stage={stage}
      notes={notes}
      legend={LEGENDS[state.step] ?? LEGENDS[0]}
      zoomTitle="塔里木盆地 · 干旱的宝地"
    />
  );
}
