/**
 * `/chinaworld` 中国在世界中 · 奋进中的中国（八年级下册 8b-14）。
 *
 * 2D 书页：
 * - 步骤 0「举世瞩目的成就」：发展成就时间轴（`timelineYear` 1957—2025）；
 * - 步骤 1「深圳与塞罕坝」：`shenzhenYear`（1980—2025）城市蜕变、`saihanbaYear`（1962—2025）荒漠变林海；
 * - 步骤 2「中国力量」：转动地球看北斗卫星、远洋航线、维和任务区与中欧班列（`globeLayer`）；
 * - 步骤 3「课堂交流」：三大交流活动与挑战、中国方案。
 *
 * 3D 联动（src/scenes3d/8b/chinaworld.ts）：
 * `sceneMode`（earth / shenzhen / saihanba）、`globeLayer`（beidou / shipping / peacekeeping，默认 beidou）、
 * `shenzhenYear`（默认 1980）、`saihanbaYear`（默认 1962）、`timelineYear`（1957—2025）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoArea, geoDistance, geoGraticule10, geoOrthographic, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  ACHIEVEMENTS,
  BEIDOU_ORBITS,
  CHALLENGES,
  CHINAWORLD_MODE_KEYS,
  CLASS_ACTIVITIES,
  CONTRIBUTIONS,
  GLOBE_LAYERS,
  GLOBE_LAYER_KEYS,
  PEACE_ZONES,
  REGION_COORD,
  SAIHANBA_RANGE,
  SAIHANBA_SERIES,
  SHENZHEN_RANGE,
  SHENZHEN_SERIES,
  SHIPPING_ROUTES,
  TIMELINE,
  TIMELINE_RANGE,
  TRAIN_EURASIA,
  lerp,
  seriesAt,
  type ChinaworldMode,
  type GlobeLayerKey,
} from '@/data/geo/chinaRegionsWestChina';
import { CHINA_ISLANDS, CHINA_MAIN, type LonLat } from '@/data/geo/chinaBase';
import {
  C8LabShell,
  C8Panel,
  C8Stage,
  DiagramSvg,
  INK,
  MiniBars,
  NotesBody,
  NotesHead,
  RED,
  SOFT,
  StageHud,
  clamp,
  useC8Lab,
} from './_china8bSharedC';

const page = pageBySlug.get('chinaworld')!;

const STEPS = ['举世瞩目的成就', '深圳与塞罕坝', '中国力量', '课堂交流'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['earth', '转动地球', '地球'],
  ['shenzhen', '深圳 1980—2025', '深圳'],
  ['saihanba', '塞罕坝', '塞罕坝'],
];

interface ChinaworldExtra extends Record<string, unknown> {
  sceneMode: ChinaworldMode;
  globeLayer: GlobeLayerKey;
  shenzhenYear: number;
  saihanbaYear: number;
  timelineYear: number;
}

const INITIAL_EXTRA: ChinaworldExtra = {
  sceneMode: 'earth',
  globeLayer: 'beidou',
  shenzhenYear: SHENZHEN_RANGE.min,
  saihanbaYear: SAIHANBA_RANGE.min,
  timelineYear: TIMELINE_RANGE.def,
};

const STEP_DEFAULTS: Record<number, Partial<ChinaworldExtra> & { view?: string }> = {
  0: { sceneMode: 'shenzhen', view: 'shenzhen', shenzhenYear: 2025, timelineYear: TIMELINE_RANGE.def, globeLayer: 'beidou' },
  1: { sceneMode: 'shenzhen', view: 'shenzhen', shenzhenYear: SHENZHEN_RANGE.min, saihanbaYear: SAIHANBA_RANGE.min },
  2: { sceneMode: 'earth', view: 'earth', globeLayer: 'beidou' },
  3: { sceneMode: 'earth', view: 'earth', globeLayer: 'beidou' },
};

const STEP_LEADS = [
  '从“一五”计划到今天，我国已经成为世界第二大经济体、第一工业制造大国、第一货物贸易大国。',
  '深圳 1980 年还是小渔村，今天是高楼林立的现代化都市；塞罕坝从荒漠沙地变成百万亩林海。',
  '转动地球：北斗卫星、远洋航线、中欧班列和维和任务区，都是中国贡献给世界的力量。',
  '我国发展还面临区域差距、人口老龄化、生态环境等挑战，需要区域协调发展和绿色转型。',
];

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['时间轴', '#b23a38', 'dot'],
    ['中国', '#e04040', 'fill'],
    ['陆地', '#e6d7ae', 'fill'],
  ],
  1: [
    ['建成区', '#a8c0e0', 'fill'],
    ['稻田 / 渔村', '#6a9a48', 'fill'],
    ['林海', '#2d6a3a', 'fill'],
  ],
  2: [
    ['北斗卫星', '#6ab0ff', 'dot'],
    ['远洋航线', '#ff9060', 'line'],
    ['中欧班列', '#ff4040', 'line'],
    ['维和任务区', '#3d8a5a', 'dot'],
  ],
  3: [
    ['中国', '#e04040', 'fill'],
    ['航线与班列', '#ff9060', 'line'],
    ['维和任务区', '#3d8a5a', 'dot'],
  ],
};

const MAP_W = 900;
const MAP_H = 620;
const GLOBE_CX = 450;
const GLOBE_CY = 310;
const GLOBE_R = 250;
/** 自转一圈（来回摆动）的节拍数与摆幅：保证中国始终在正面 */
const SPIN_STEPS = 160;
const SPIN_AMPLITUDE = 22;
const SPIN_INTERVAL_MS = 110;

function readExtra(state: LabEngineState): ChinaworldExtra {
  const mode = typeof state.sceneMode === 'string' ? state.sceneMode : 'earth';
  const sceneMode: ChinaworldMode = (CHINAWORLD_MODE_KEYS as readonly string[]).includes(mode)
    ? (mode as ChinaworldMode)
    : 'earth';
  const layer = typeof state.globeLayer === 'string' ? state.globeLayer : 'beidou';
  const sz = typeof state.shenzhenYear === 'number' && Number.isFinite(state.shenzhenYear) ? state.shenzhenYear : SHENZHEN_RANGE.min;
  const sb = typeof state.saihanbaYear === 'number' && Number.isFinite(state.saihanbaYear) ? state.saihanbaYear : SAIHANBA_RANGE.min;
  const tl = typeof state.timelineYear === 'number' && Number.isFinite(state.timelineYear) ? state.timelineYear : TIMELINE_RANGE.def;
  return {
    sceneMode,
    globeLayer: (GLOBE_LAYER_KEYS as readonly string[]).includes(layer) ? (layer as GlobeLayerKey) : 'beidou',
    shenzhenYear: clamp(sz, SHENZHEN_RANGE.min, SHENZHEN_RANGE.max),
    saihanbaYear: clamp(sb, SAIHANBA_RANGE.min, SAIHANBA_RANGE.max),
    timelineYear: clamp(tl, TIMELINE_RANGE.min, TIMELINE_RANGE.max),
  };
}

// ───────────────────────── 地球（正射投影） ─────────────────────────
const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
const landFeature = feature(topology, topology.objects.land) as unknown as GeoPermissibleObjects;

type GeoArg = GeoPermissibleObjects;

function ringPolygon(ring: ReadonlyArray<LonLat>): GeoJSON.Polygon {
  const coords = ring.map(([lon, lat]) => [lon, lat] as [number, number]);
  const poly: GeoJSON.Polygon = { type: 'Polygon', coordinates: [coords] };
  // d3 以球面面积判断环绕方向：面积过大说明环绕方向相反，需要反转才能正确填充
  if (geoArea(poly) > 2 * Math.PI) {
    return { type: 'Polygon', coordinates: [coords.slice().reverse()] };
  }
  return poly;
}

const CHINA_POLY = ringPolygon(CHINA_MAIN) as unknown as GeoArg;
const ISLAND_POLYS = CHINA_ISLANDS.map((ring) => ringPolygon(ring) as unknown as GeoArg);

function lineString(points: ReadonlyArray<LonLat>): GeoArg {
  return {
    type: 'LineString',
    coordinates: points.map(([lon, lat]) => [lon, lat] as [number, number]),
  } as unknown as GeoArg;
}

const SHIPPING_GEO = SHIPPING_ROUTES.map((route) => lineString(route));
const TRAIN_GEO = lineString(TRAIN_EURASIA);

function GlobeView({
  layer,
  onCycleLayer,
  spinning,
}: {
  layer: GlobeLayerKey;
  onCycleLayer: () => void;
  spinning: boolean;
}) {
  const [lam, setLam] = useState(0);
  const [spin, setSpin] = useState(0);
  const drag = useRef<{ x: number; y: number; lam: number; moved: boolean } | null>(null);

  // 空闲自转只在本组件内部重绘（rAF 节流到 ~110ms），不再每 80ms 重渲染整页
  useEffect(() => {
    if (!spinning) return undefined;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      if (document.visibilityState === 'hidden') {
        last = now;
        raf = requestAnimationFrame(loop);
        return;
      }
      if (now - last >= SPIN_INTERVAL_MS) {
        last = now;
        setSpin((value) => (value + 1) % SPIN_STEPS);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [spinning]);

  // 地球自西向东转：地表向屏幕右侧移动 ⇔ 视野中心经度减小。
  // 这里围绕 105°E 来回摆动（先向西转），中国始终在正面，不会被转走。
  const autoLon = -Math.sin((spin / SPIN_STEPS) * Math.PI * 2) * SPIN_AMPLITUDE;
  // 量化到 0.25°，拖动/自转时相同的投影可以命中 useMemo，避免每帧重算世界陆地轮廓
  const centerLon = Math.round((105 + lam + autoLon) * 4) / 4;
  const centerLat = 30;
  const projection = useMemo(
    () =>
      geoOrthographic()
        .translate([GLOBE_CX, GLOBE_CY])
        .scale(GLOBE_R)
        .rotate([-centerLon, -centerLat])
        .clipAngle(90),
    [centerLat, centerLon],
  );
  const path = useMemo(() => {
    const raw = geoPath(projection);
    return (object: GeoArg): string => raw(object as never) ?? '';
  }, [projection]);
  const graticule = useMemo(() => geoGraticule10() as unknown as GeoArg, []);

  const visible = (lon: number, lat: number): boolean =>
    geoDistance([lon, lat], [centerLon, centerLat]) <= Math.PI / 2;

  const land = useMemo(() => path(landFeature), [path]);
  const china = useMemo(() => path(CHINA_POLY), [path]);
  const islands = useMemo(() => ISLAND_POLYS.map((poly) => path(poly)), [path]);
  const grat = useMemo(() => path(graticule), [graticule, path]);
  const shipping = useMemo(() => SHIPPING_GEO.map((geo) => path(geo)), [path]);
  const train = useMemo(() => path(TRAIN_GEO), [path]);

  const showBeidou = layer === 'beidou';
  const showShipping = layer === 'shipping';
  const showPeace = layer === 'peacekeeping';

  // 北斗轨道与自转无关，整体记忆化，避免每帧重算
  const beidouOverlay = useMemo(() => {
    if (!showBeidou) return null;
    return BEIDOU_ORBITS.map((orbit, index) => {
      const rx = GLOBE_R * 1.35;
      const ry = Math.max(18, Math.abs(Math.sin(orbit.inc)) * rx);
      const angle = (orbit.raan * 180) / Math.PI;
      return (
        <g key={index} transform={`translate(${GLOBE_CX},${GLOBE_CY}) rotate(${angle})`}>
          <ellipse cx={0} cy={0} rx={rx} ry={ry} fill="none" stroke="#6ab0ff" strokeWidth={1.2} opacity={0.6} />
          {Array.from({ length: orbit.count }, (_, i) => {
            const a = (i / orbit.count) * Math.PI * 2;
            return (
              <rect
                key={i}
                x={Math.cos(a) * rx - 4}
                y={Math.sin(a) * ry - 4}
                width={8}
                height={8}
                fill="#c0d8ff"
                stroke="#6090ff"
                strokeWidth={1}
              />
            );
          })}
        </g>
      );
    });
  }, [showBeidou]);

  return (
    <svg
      className="cc-svg cc-pick"
      viewBox={`0 0 ${MAP_W} ${MAP_H}`}
      role="img"
      aria-label="中国在世界中"
      onPointerDown={(event) => {
        drag.current = { x: event.clientX, y: event.clientY, lam, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const d = drag.current;
        if (!d) return;
        const dx = event.clientX - d.x;
        if (Math.abs(dx) > 3) d.moved = true;
        setLam(d.lam - dx * 0.35);
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        if (d && !d.moved) onCycleLayer();
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <defs>
        <radialGradient id="cc-ocean" cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#dcebf2" />
          <stop offset="100%" stopColor="#9fc0d0" />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={MAP_W} height={MAP_H} fill="#050814" />
      <circle cx={GLOBE_CX} cy={GLOBE_CY} r={GLOBE_R} fill="url(#cc-ocean)" stroke="#6f8aa0" strokeWidth={1.2} />
      <path d={grat} fill="none" stroke="rgba(40,80,110,.28)" strokeWidth={0.7} />
      <path d={land} fill="#e6d7ae" stroke="#6b5a44" strokeWidth={0.7} />
      <path d={china} fill="#e04040" fillOpacity={0.75} stroke="#8a2a2a" strokeWidth={0.8} />
      {islands.map((d, index) => (
        <path key={index} d={d} fill="#e04040" fillOpacity={0.75} />
      ))}
      {showShipping || layer === 'peacekeeping'
        ? shipping.map((d, index) => (
            <path key={`ship-${index}`} className="cc-flow" d={d} fill="none" stroke="#ff9060" strokeWidth={2.2} opacity={0.9} />
          ))
        : null}
      {showShipping || showPeace ? (
        <path className="cc-flow" d={train} fill="none" stroke="#ff4040" strokeWidth={2.2} />
      ) : null}
      {showPeace
        ? PEACE_ZONES.map((zone) => {
            if (!visible(zone.lon, zone.lat)) return null;
            const at = projection([zone.lon, zone.lat]);
            if (!at) return null;
            return (
              <g key={zone.name}>
                <circle cx={at[0]} cy={at[1]} r={5} fill="#3d8a5a" stroke="#fffdf6" strokeWidth={1} />
                <text x={at[0] + 8} y={at[1] + 4} fontSize={10.5} fill="#e8f4e8" className="cc-label">
                  {zone.name}
                </text>
              </g>
            );
          })
        : null}
      {beidouOverlay}
      <text x={18} y={28} fontSize={13} fill="#e8f0f8" className="cc-label cc-plain">
        转动地球 · 点一点切换图层（{GLOBE_LAYERS.find((item) => item.key === layer)?.name}）
      </text>
      <text x={18} y={MAP_H - 18} fontSize={10.5} fill="#a8b8c8" className="cc-label cc-plain">
        只画海陆轮廓，不涉及国界；线路为示意。
      </text>
    </svg>
  );
}

// ───────────────────────── 时间轴 ─────────────────────────
function TimelinePanel({ year }: { year: number }) {
  const x0 = 60;
  const x1 = 840;
  const xOf = (y: number) => x0 + ((y - TIMELINE_RANGE.min) / (TIMELINE_RANGE.max - TIMELINE_RANGE.min)) * (x1 - x0);
  const active = [...TIMELINE].reverse().find((item) => item.year <= year) ?? TIMELINE[0];
  return (
    <DiagramSvg viewBox="0 0 900 190" label="发展成就时间轴">
      <rect x={0} y={0} width={900} height={190} fill="#fbf7ec" />
      <line x1={x0} x2={x1} y1={70} y2={70} stroke="#cdbfa8" strokeWidth={3} />
      <line x1={x0} x2={xOf(year)} y1={70} y2={70} stroke={RED} strokeWidth={3} />
      {TIMELINE.map((item) => (
        <g key={item.year}>
          <circle
            cx={xOf(item.year)}
            cy={70}
            r={item.year === active.year ? 8 : 5}
            fill={item.year <= year ? item.color : '#cdbfa8'}
            stroke="#fffdf6"
            strokeWidth={1.4}
          />
          <text x={xOf(item.year)} y={item.year % 2 === 0 ? 100 : 116} fontSize={10.5} fill={INK} textAnchor="middle">
            {item.year}
          </text>
        </g>
      ))}
      <circle cx={xOf(year)} cy={70} r={11} fill="none" stroke={RED} strokeWidth={2} />
      <text x={x0} y={34} fontSize={13} fill={INK}>
        {year} 年 · {active.title}
      </text>
      <text x={x0} y={150} fontSize={11} fill={SOFT}>
        {active.text}
      </text>
    </DiagramSvg>
  );
}

// ───────────────────────── 深圳 ─────────────────────────
function ShenzhenDiagram({ year }: { year: number }) {
  const grow = clamp((year - 1980) / 45, 0, 1);
  const gdp = seriesAt(SHENZHEN_SERIES, year, (row) => row.gdp);
  const pop = seriesAt(SHENZHEN_SERIES, year, (row) => row.pop);
  const built = seriesAt(SHENZHEN_SERIES, year, (row) => row.built);
  const towerScale = lerp(0.15, 1, grow);
  // 塔楼高度上限：未封顶时 300px 会把塔顶顶到 y=-60（画框外被裁掉）
  const towerA = Math.min(180, 220 * towerScale);
  const towerB = Math.min(196, 300 * towerScale);
  const x0 = 40;
  const x1 = 520;
  const yTop = 40;
  const yBase = 240;
  const maxGdp = SHENZHEN_SERIES[SHENZHEN_SERIES.length - 1].gdp;
  const xOf = (y: number) => x0 + ((y - 1980) / 45) * (x1 - x0);
  const yOf = (v: number) => yBase - (v / maxGdp) * (yBase - yTop);
  const line =
    `M${xOf(1980).toFixed(1)},${yOf(SHENZHEN_SERIES[0].gdp).toFixed(1)} ` +
    SHENZHEN_SERIES.slice(1)
      .map((row) => `L${xOf(row.year).toFixed(1)},${yOf(row.gdp).toFixed(1)}`)
      .join(' ');
  return (
    <DiagramSvg viewBox="0 0 900 300" label="深圳 1980—2025">
      <rect x={0} y={0} width={900} height={300} fill="#eef4f8" />
      <path d="M0,240 L900,240 L900,300 L0,300 Z" fill="#8a9a78" />
      {grow < 0.5 ? <rect x={580} y={214} width={200} height={26} fill="#6a9a48" /> : null}
      {grow < 0.35
        ? Array.from({ length: 6 }, (_, i) => (
            <rect key={i} x={560 + i * 46} y={196} width={34} height={22} fill="#c8b090" stroke="#6f6150" strokeWidth={1} />
          ))
        : null}
      {grow > 0.35 ? (
        <rect
          x={600}
          y={240 - towerA}
          width={40 * towerScale + 12}
          height={towerA}
          fill="#a8c0e0"
          stroke="#6080b0"
          strokeWidth={1}
        />
      ) : null}
      {grow > 0.55 ? (
        <rect
          x={680}
          y={240 - towerB}
          width={46 * towerScale + 12}
          height={towerB}
          fill="#d0e0f8"
          stroke="#90b0e8"
          strokeWidth={1}
        />
      ) : null}
      {grow > 0.2
        ? Array.from({ length: 8 }, (_, i) => (
            <rect
              key={`b-${i}`}
              x={530 + i * 44}
              y={240 - 60 * towerScale * (0.6 + ((i * 7) % 5) / 8)}
              width={30}
              height={60 * towerScale * (0.6 + ((i * 7) % 5) / 8)}
              fill="#b8c8e0"
              stroke="#7090b0"
              strokeWidth={0.8}
            />
          ))
        : null}
      <rect x={x0 - 20} y={yTop - 20} width={x1 - x0 + 40} height={yBase - yTop + 34} fill="#fbf7ec" opacity={0.92} rx={8} />
      <line x1={x0} x2={x1} y1={yBase} y2={yBase} stroke="#6f6150" strokeWidth={1} />
      <path d={line} fill="none" stroke="#2b67a3" strokeWidth={2.6} strokeLinecap="round" />
      {SHENZHEN_SERIES.map((row) => (
        <circle key={row.year} cx={xOf(row.year)} cy={yOf(row.gdp)} r={3.4} fill="#2b67a3" />
      ))}
      <line x1={xOf(year)} x2={xOf(year)} y1={yTop} y2={yBase} stroke={RED} strokeWidth={1.6} strokeDasharray="5 4" />
      <circle cx={xOf(year)} cy={yOf(gdp)} r={5.5} fill={RED} stroke="#fffdf6" strokeWidth={1.4} />
      <text x={x0} y={26} fontSize={13} fill={INK}>
        深圳 · {year.toFixed(0)} 年
      </text>
      <text x={x0} y={yBase + 22} fontSize={10.5} fill={SOFT}>
        GDP 约 {Math.round(gdp)} 亿元 · 常住人口 {Math.round(pop)} 万人 · 建成区 {Math.round(built)} km²
      </text>
      <text x={560} y={286} fontSize={11} fill={SOFT}>
        {grow < 0.35 ? '1980 年代：稻田与渔村' : grow < 0.7 ? '1990—2010：特区崛起' : '2010 以后：现代化都市'}
      </text>
    </DiagramSvg>
  );
}

// ───────────────────────── 塞罕坝 ─────────────────────────
function SaihanbaDiagram({ year }: { year: number }) {
  const forest = clamp((year - 1962) / (2020 - 1962), 0, 1);
  const cover = seriesAt(SAIHANBA_SERIES, year, (row) => row.cover);
  const trees = Math.floor(lerp(0, 130, forest));
  const ground = `rgb(${Math.round(lerp(196, 140, forest))},${Math.round(lerp(172, 168, forest))},${Math.round(lerp(120, 110, forest))})`;
  const x0 = 40;
  const x1 = 520;
  const yTop = 50;
  const yBase = 240;
  const xOf = (y: number) => x0 + ((y - 1962) / (2025 - 1962)) * (x1 - x0);
  const yOf = (v: number) => yBase - (v / 100) * (yBase - yTop);
  const line =
    `M${xOf(1962).toFixed(1)},${yOf(SAIHANBA_SERIES[0].cover).toFixed(1)} ` +
    SAIHANBA_SERIES.slice(1)
      .map((row) => `L${xOf(row.year).toFixed(1)},${yOf(row.cover).toFixed(1)}`)
      .join(' ');
  return (
    <DiagramSvg viewBox="0 0 900 300" label="塞罕坝 1962—2025">
      <rect x={0} y={0} width={900} height={300} fill="#eef4f8" />
      <path d={`M0,240 L900,240 L900,300 L0,300 Z`} fill={ground} />
      {Array.from({ length: trees }, (_, i) => {
        const x = 560 + ((i * 53) % 320);
        const y = 236 - ((i * 29) % 46);
        return <path key={i} d={`M${x},${y} l7,-22 l7,22 Z`} fill="#2d6a3a" opacity={0.92} />;
      })}
      <rect x={x0 - 20} y={yTop - 24} width={x1 - x0 + 40} height={yBase - yTop + 38} fill="#fbf7ec" opacity={0.92} rx={8} />
      <line x1={x0} x2={x1} y1={yBase} y2={yBase} stroke="#6f6150" strokeWidth={1} />
      <path d={line} fill="none" stroke="#2d6a3a" strokeWidth={2.6} strokeLinecap="round" />
      {SAIHANBA_SERIES.map((row) => (
        <circle key={row.year} cx={xOf(row.year)} cy={yOf(row.cover)} r={3.4} fill="#2d6a3a" />
      ))}
      <line x1={xOf(year)} x2={xOf(year)} y1={yTop} y2={yBase} stroke={RED} strokeWidth={1.6} strokeDasharray="5 4" />
      <circle cx={xOf(year)} cy={yOf(cover)} r={5.5} fill={RED} stroke="#fffdf6" strokeWidth={1.4} />
      <text x={x0} y={26} fontSize={13} fill={INK}>
        塞罕坝 · {year.toFixed(0)} 年 · 森林覆盖率约 {cover.toFixed(1)}%
      </text>
      <text x={x0} y={yBase + 22} fontSize={10.5} fill={SOFT}>
        {SAIHANBA_SERIES.find((row) => row.year >= year)?.note ?? SAIHANBA_SERIES[SAIHANBA_SERIES.length - 1].note}
      </text>
    </DiagramSvg>
  );
}

// ───────────────────────── 页面 ─────────────────────────
export default function ChinaworldLab() {
  const patchRef = useRef<(partial: Partial<ChinaworldExtra>) => void>(() => {});
  const layerRef = useRef<GlobeLayerKey>('beidou');
  const modeRef = useRef<ChinaworldMode>('earth');

  const bridge = useMemo<Partial<LabEngine3DBridge<LabEngineState>>>(
    () => ({
      pickAt3d() {
        // 3D 场景点击会循环切换 globeLayer / 回到地球；2D 侧同步切图层
        if (modeRef.current !== 'earth') {
          patchRef.current({ sceneMode: 'earth' });
          return;
        }
        const order = GLOBE_LAYER_KEYS as readonly GlobeLayerKey[];
        patchRef.current({ globeLayer: order[(order.indexOf(layerRef.current) + 1) % order.length] });
      },
    }),
    [],
  );

  const rt = useC8Lab<ChinaworldExtra>({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL_EXTRA,
    read: readExtra,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: STEP_DEFAULTS,
    bridge,
    onPlay: ({ step, extra, patch }) => {
      if (step === 1) {
        if (extra.sceneMode === 'shenzhen') {
          patch({ shenzhenYear: extra.shenzhenYear >= 2025 ? 1980 : extra.shenzhenYear + 5 });
        } else {
          patch({ saihanbaYear: extra.saihanbaYear >= 2025 ? 1962 : extra.saihanbaYear + 7 });
        }
        return;
      }
      if (step === 0) {
        patch({ timelineYear: extra.timelineYear >= 2025 ? 1957 : extra.timelineYear + 4 });
        return;
      }
      const order = GLOBE_LAYER_KEYS as readonly GlobeLayerKey[];
      patch({ globeLayer: order[(order.indexOf(extra.globeLayer) + 1) % order.length] });
    },
  });
  const { state, extra, patch } = rt;
  patchRef.current = patch;
  layerRef.current = extra.globeLayer;
  modeRef.current = extra.sceneMode;

  const setMode = useCallback(
    (mode: ChinaworldMode) => {
      patch({ sceneMode: mode });
      rt.setView(mode);
    },
    [patch, rt],
  );

  const cycleLayer = useCallback(() => {
    const order = GLOBE_LAYER_KEYS as readonly GlobeLayerKey[];
    patch({ globeLayer: order[(order.indexOf(extra.globeLayer) + 1) % order.length] });
  }, [extra.globeLayer, patch]);

  const activeLayer = GLOBE_LAYERS.find((item) => item.key === extra.globeLayer) ?? GLOBE_LAYERS[0];
  const gdp = seriesAt(SHENZHEN_SERIES, extra.shenzhenYear, (row) => row.gdp);
  const cover = seriesAt(SAIHANBA_SERIES, extra.saihanbaYear, (row) => row.cover);

  // 空闲时让地球缓慢自转（进入 3D 剧场后自动暂停）；自转状态放在 GlobeView 内部，不拖整页重渲染
  const spinning = !rt.paused2d && extra.sceneMode === 'earth';

  const stage = (
    <C8Stage paused={rt.paused2d}>
      {extra.sceneMode === 'shenzhen' ? (
        <ShenzhenDiagram year={extra.shenzhenYear} />
      ) : extra.sceneMode === 'saihanba' ? (
        <SaihanbaDiagram year={extra.saihanbaYear} />
      ) : (
        <div className="cc-map" style={{ aspectRatio: `${MAP_W} / ${MAP_H}` }}>
          <GlobeView layer={extra.globeLayer} onCycleLayer={cycleLayer} spinning={spinning} />
        </div>
      )}
      {state.step === 0 ? <TimelinePanel year={extra.timelineYear} /> : null}
      <StageHud
        items={[
          ['场景', extra.sceneMode === 'earth' ? '地球' : extra.sceneMode === 'shenzhen' ? '深圳' : '塞罕坝'],
          ['时间轴', `${extra.timelineYear.toFixed(0)} 年`],
          ['深圳', `${extra.shenzhenYear.toFixed(0)} 年 · ${Math.round(gdp)} 亿元`],
          ['塞罕坝', `${extra.saihanbaYear.toFixed(0)} 年 · ${cover.toFixed(1)}%`],
        ]}
      />
      {state.step === 0 ? (
        <C8Panel title="举世瞩目的发展成就">
          <div className="cn8-grid2">
            {ACHIEVEMENTS.map((item) => (
              <div key={item.title}>
                <b style={{ fontSize: 12, color: INK }}>{item.title}</b>
                <p className="cn8-note">{item.text}</p>
              </div>
            ))}
          </div>
        </C8Panel>
      ) : null}
      {state.step === 1 ? (
        <C8Panel title="区域协调与绿色发展">
          <div className="cn8-grid2">
            {REGION_COORD.map((item) => (
              <div key={item.name}>
                <b style={{ fontSize: 12, color: item.color }}>{item.name}</b>
                <p className="cn8-note">{item.text}</p>
              </div>
            ))}
          </div>
        </C8Panel>
      ) : null}
      {state.step === 2 ? (
        <C8Panel title={`中国力量 · ${activeLayer.name}`}>
          <p className="cn8-note">{activeLayer.text}</p>
          <div className="cn8-grid2">
            {CONTRIBUTIONS.map((item) => (
              <div key={item.name}>
                <b style={{ fontSize: 12, color: INK }}>{item.name}</b>
                <p className="cn8-note">{item.text}</p>
              </div>
            ))}
          </div>
        </C8Panel>
      ) : null}
      {state.step === 3 ? (
        <C8Panel title="课堂交流 · 三大活动">
          {CLASS_ACTIVITIES.map((item) => (
            <div key={item.title} style={{ marginBottom: 6 }}>
              <b style={{ fontSize: 12, color: INK }}>{item.title}</b>
              <p className="cn8-note">{item.ask}</p>
              <p className="cn8-note">{item.how}</p>
            </div>
          ))}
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
        thinkExtra="中国的发展既改变了自身，也为世界提供了市场和机遇；作为负责任的大国，我国积极参与全球治理。"
      >
        <ControlSection title="场景" note="2D 与 3D 同步切换">
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={extra.sceneMode}
            onSelect={(key) => setMode(key as ChinaworldMode)}
          />
        </ControlSection>

        {state.step === 0 ? (
          <ControlSection title="发展成就时间轴" note="拖动年份">
            <TickSlider
              label="年份"
              value={extra.timelineYear}
              min={TIMELINE_RANGE.min}
              max={TIMELINE_RANGE.max}
              step={1}
              unit="年"
              onChange={(value) => patch({ timelineYear: value })}
            />
            <PresetPills
              items={TIMELINE.map((item) => ({ key: String(item.year), label: `${item.year}` }))}
              active={String(extra.timelineYear)}
              onSelect={(key) => patch({ timelineYear: Number(key) })}
            />
          </ControlSection>
        ) : null}

        {state.step === 1 ? (
          <ControlSection title="深圳 / 塞罕坝" note="与 3D 沙盘同步">
            <PresetPills
              items={[
                { key: 'shenzhen', label: '深圳 1980—2025' },
                { key: 'saihanba', label: '塞罕坝 1962—2025' },
              ]}
              active={extra.sceneMode === 'saihanba' ? 'saihanba' : 'shenzhen'}
              onSelect={(key) => setMode(key as ChinaworldMode)}
            />
            {extra.sceneMode === 'saihanba' ? (
              <TickSlider
                label="塞罕坝年份"
                value={extra.saihanbaYear}
                min={SAIHANBA_RANGE.min}
                max={SAIHANBA_RANGE.max}
                step={1}
                unit="年"
                onChange={(value) => patch({ saihanbaYear: value })}
              />
            ) : (
              <TickSlider
                label="深圳年份"
                value={extra.shenzhenYear}
                min={SHENZHEN_RANGE.min}
                max={SHENZHEN_RANGE.max}
                step={1}
                unit="年"
                onChange={(value) => patch({ shenzhenYear: value })}
              />
            )}
          </ControlSection>
        ) : null}

        {state.step >= 2 ? (
          <ControlSection title="地球图层" note="点地球也能切换">
            <PresetPills
              items={GLOBE_LAYERS.map((item) => ({ key: item.key as string, label: item.name }))}
              active={extra.globeLayer}
              onSelect={(key) => patch({ globeLayer: key as GlobeLayerKey })}
            />
            <p className="cn8-note">{activeLayer.text}</p>
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout
            label="当前场景"
            value={extra.sceneMode === 'earth' ? '地球' : extra.sceneMode === 'shenzhen' ? '深圳' : '塞罕坝'}
            tone="blue"
          />
          <Readout label="时间轴" value={extra.timelineYear} unit="年" tone="red" />
          <Readout label="深圳" value={extra.shenzhenYear} unit="年" tone="amber" />
          <Readout label="塞罕坝" value={extra.saihanbaYear} unit="年" tone="green" />
        </div>

        {state.step === 1 ? (
          <C8Panel title="两个地方的对比">
            <MiniBars
              items={[
                { label: '深圳 GDP', value: Math.round(gdp / 100), color: '#2b67a3' },
                { label: '塞罕坝森林', value: Math.round(cover), color: '#2d6a3a' },
              ]}
              max={400}
              unit=""
            />
            <p className="cn8-note">深圳 GDP 单位为百亿元；塞罕坝为森林覆盖率（%）。</p>
          </C8Panel>
        ) : null}

        <C8Panel title="我国发展面临的挑战">
          <div className="cn8-grid2">
            {CHALLENGES.map((item) => (
              <div key={item.name}>
                <b style={{ fontSize: 12, color: INK }}>{item.name}</b>
                <p className="cn8-note">{item.text}</p>
              </div>
            ))}
          </div>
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
      zoomTitle="中国在世界中"
    />
  );
}
