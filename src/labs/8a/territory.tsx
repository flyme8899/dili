/**
 * `/territory` 疆域 · 中国在哪里（八年级上册 8a-01）。
 *
 * 2D 舞台：
 * - 步骤 0「中国在哪里」：太平洋居中的正射地球仪，中国高亮，可叠亮俄 / 巴 / 哈 / 日对比国，
 *   `hourUtc` 驱动晨昏线，标出北温带 / 热带 / 北寒带；
 * - 步骤 1「领土四至」：中国底图点选漠河 / 曾母暗沙 / 帕米尔 / 黑龙江乌苏里江汇合，读出 50° 纬差与 60° 经差；
 * - 步骤 2「960 万 km² 与 14 个陆上邻国」：面积排名条形图 + 邻国标注；
 * - 步骤 3「四海与岛屿」：渤黄东南四海、台湾 / 海南 / 钓鱼岛 / 南海诸岛与 6 个隔海邻国。
 *
 * 3D 联动字段：sceneMode / view / compareCountry / extremePoint / hourUtc / seaLayer / spin / play。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoArea, geoCircle, geoGraticule10, geoOrthographic, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import {
  AREA_RANK,
  CHINA_AREA_KM2,
  CHINA_ISLANDS,
  CHINA_MAIN,
  CHINA_SPAN,
  COMPARE_COUNTRIES,
  EXTREMES,
  ISLAND_MARKS,
  NEIGHBORS,
  SEA_NEIGHBORS,
  SEAS,
  TAIWAN_STRAIT,
  isInChina,
  pointInRing,
  type CompareKey,
  type ExtremeKey,
  type LonLat,
  type SeaKey,
} from '@/data/geo/chinaBase';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  BLUE,
  CREAM,
  GOLD,
  GREEN,
  INK,
  LAND,
  MiniBars,
  NotesBody,
  NotesHead,
  PAPER,
  RED,
  SEA,
  SEA_DEEP,
  SOFT,
  STAGE_H,
  STAGE_W,
  SouthSeaInset,
  ChinaLabShell,
  ChinaMapFrame,
  ChinaStage,
  Graticule,
  clamp,
  createChinaProjection,
  formatLat,
  formatLon,
  pointerLonLat,
  pointsToPath,
  stagePoint,
  useChinaLesson,
  type StageProj,
} from './_chinaShared';

const page = pageBySlug.get('territory')!;

const STEPS = ['中国在哪里', '领土四至', '960 万 km² 与邻国', '四海与岛屿'] as const;

const VIEWS: TheaterViewOption[] = [
  ['earth', '星空里的地球', '地球'],
  ['china', '中国疆域沙盘', '沙盘'],
  ['southSea', '南海诸岛', '南海'],
];

type SceneMode = 'earth' | 'china';
type ExtremeSel = ExtremeKey | 'all' | 'none';
type SeaSel = SeaKey | 'all' | 'none';

interface TerritoryExtra {
  sceneMode: SceneMode;
  compareCountry: CompareKey | 'none';
  extremePoint: ExtremeSel;
  hourUtc: number;
  seaLayer: SeaSel;
}

const INITIAL_EXTRA: TerritoryExtra = {
  sceneMode: 'earth',
  compareCountry: 'none',
  extremePoint: 'all',
  hourUtc: 6,
  seaLayer: 'all',
};

const STEP_DEFAULTS: Record<number, Partial<TerritoryExtra> & { view?: string }> = {
  0: { sceneMode: 'earth', view: 'earth', compareCountry: 'none', hourUtc: 6 },
  1: { sceneMode: 'china', view: 'china', extremePoint: 'all' },
  2: { sceneMode: 'china', view: 'china', extremePoint: 'all' },
  3: { sceneMode: 'china', view: 'china', seaLayer: 'all' },
};

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['中国', '#ff8a3a', 'fill'],
    ['对比国', '#6a8ec4', 'fill'],
    ['晨昏线', '#2f261e', 'dash'],
  ],
  1: [
    ['四至', '#ff9a40', 'dot'],
    ['国界', '#6b5a44', 'line'],
    ['南海诸岛', '#b23a38', 'line'],
  ],
  2: [
    ['陆上邻国 14 个', '#b8d0e8', 'dot'],
    ['中国', '#c9b48a', 'fill'],
    ['面积对比', '#b23a38', 'fill'],
  ],
  3: [
    ['渤海 / 黄海', '#3f7fa8', 'fill'],
    ['东海 / 南海', '#2f6f9c', 'fill'],
    ['岛屿与隔海邻国', '#e8c06a', 'dot'],
  ],
};

const LEADS = [
  '我国位于亚洲东部、太平洋西岸，是一个海陆兼备的国家。转动地球，看看中国在地球上的位置。',
  '我国领土最北端在漠河以北黑龙江主航道中心线上，最南端在曾母暗沙，南北跨纬度约 50°。',
  '我国陆地面积约 960 万平方千米，仅次于俄罗斯和加拿大，居世界第三位；陆上邻国有 14 个。',
  '我国濒临渤海、黄海、东海、南海，台湾岛是我国第一大岛，海南岛是第二大岛。',
];

const SEA_KEYS: readonly SeaKey[] = ['bohai', 'yellow', 'east', 'south'];
const SOUTH_ISLAND_KEYS = new Set(['dongsha', 'xisha', 'zhongsha', 'huangyan', 'nansha', 'zengmu']);

function readExtra(state: LabEngineState): TerritoryExtra {
  const sceneMode = state.sceneMode === 'china' ? 'china' : 'earth';
  const rawCompare = typeof state.compareCountry === 'string' ? state.compareCountry : 'none';
  const compareCountry = (COMPARE_COUNTRIES.find((c) => c.key === rawCompare)?.key ?? 'none') as
    | CompareKey
    | 'none';
  const rawExtreme = typeof state.extremePoint === 'string' ? state.extremePoint : 'all';
  const extremePoint: ExtremeSel =
    rawExtreme === 'north' || rawExtreme === 'south' || rawExtreme === 'west' || rawExtreme === 'east'
      ? rawExtreme
      : rawExtreme === 'none'
        ? 'none'
        : 'all';
  const hourUtc = typeof state.hourUtc === 'number' && Number.isFinite(state.hourUtc) ? state.hourUtc : 6;
  const rawSea = typeof state.seaLayer === 'string' ? state.seaLayer : 'all';
  const seaLayer: SeaSel = (SEA_KEYS as readonly string[]).includes(rawSea)
    ? (rawSea as SeaKey)
    : rawSea === 'none'
      ? 'none'
      : 'all';
  return { sceneMode, compareCountry, extremePoint, hourUtc, seaLayer };
}

// ───────────────────────── 地球仪（步骤 0） ─────────────────────────
const EARTH_CX = 450;
const EARTH_CY = 318;
const EARTH_R = 236;
const DEG = Math.PI / 180;

const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
const landFeature = feature(topology, topology.objects.land) as unknown as GeoPermissibleObjects;

/** d3-geo 的 geoPath 重载较复杂，这里统一包一层只接受 GeoPermissibleObjects 的函数 */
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
const COMPARE_POLYS = new Map(
  COMPARE_COUNTRIES.map((c) => [c.key as string, ringPolygon(c.ring) as unknown as GeoArg] as const),
);

function ringCentroid(ring: ReadonlyArray<LonLat>): [number, number] {
  let lon = 0;
  let lat = 0;
  for (const [a, b] of ring) {
    lon += a;
    lat += b;
  }
  const n = Math.max(1, ring.length);
  return [lon / n, lat / n];
}

function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

function latLine(lat: number): GeoArg {
  return {
    type: 'LineString',
    coordinates: Array.from({ length: 181 }, (_, i) => [-180 + i * 2, lat] as [number, number]),
  } as unknown as GeoArg;
}

function EarthView({
  compare,
  hourUtc,
  spin,
  paused,
  onCompare,
  onEnterChina,
}: {
  compare: CompareKey | 'none';
  hourUtc: number;
  spin: boolean;
  paused: boolean;
  onCompare: (key: CompareKey | 'none') => void;
  onEnterChina: () => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ x: number; y: number; lam: number; moved: boolean } | null>(null);
  const [lam, setLam] = useState(0);
  const [spinOffset, setSpinOffset] = useState(0);

  useEffect(() => {
    if (!spin || paused) return undefined;
    let frame = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      if (document.visibilityState === 'hidden') {
        last = now;
        acc = 0;
        frame = requestAnimationFrame(tick);
        return;
      }
      const delta = Math.min(64, now - last);
      last = now;
      acc += delta;
      if (acc >= 33) {
        acc = 0;
        setSpinOffset((value) => value + delta * 0.02);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paused, spin]);

  const compareDef = COMPARE_COUNTRIES.find((c) => c.key === compare);
  const baseCenter = useMemo<[number, number]>(() => {
    if (!compareDef) return [146, 22];
    const [clon, clat] = ringCentroid(compareDef.ring);
    return [wrapLon((105 + clon) / 2), clamp((35 + clat) / 2, -30, 45)];
  }, [compareDef]);

  const centerLon = wrapLon(baseCenter[0] + lam + spinOffset);
  const centerLat = baseCenter[1];

  const projection = useMemo(
    () =>
      geoOrthographic()
        .translate([EARTH_CX, EARTH_CY])
        .scale(EARTH_R)
        .rotate([-centerLon, -centerLat])
        .clipAngle(90),
    [centerLat, centerLon],
  );
  const path = useMemo(() => {
    const raw = geoPath(projection);
    return (object: GeoArg): string => raw(object as never) ?? '';
  }, [projection]);
  const graticule = useMemo(() => geoGraticule10() as unknown as GeoArg, []);

  const sunLon = wrapLon((12 - hourUtc) * 15);
  const sunLat = 10;
  const sunVisible =
    Math.sin(sunLat * DEG) * Math.sin(centerLat * DEG) +
      Math.cos(sunLat * DEG) * Math.cos(centerLat * DEG) * Math.cos((sunLon - centerLon) * DEG) >
    0.02;
  const night = useMemo(() => {
    const circle = geoCircle().center([wrapLon(sunLon + 180), -sunLat]).radius(89.6)();
    return path(circle as unknown as GeoArg);
  }, [path, sunLat, sunLon]);

  const chinaPath = useMemo(() => path(CHINA_POLY), [path]);
  const islandPaths = useMemo(() => ISLAND_POLYS.map((poly) => path(poly)), [path]);
  const comparePath = useMemo(() => {
    const poly = COMPARE_POLYS.get(compare);
    if (!poly) return '';
    return path(poly);
  }, [compare, path]);

  const chinaAt = projection([105, 35]);
  const beijingAt = projection([116.4, 39.9]);
  const compareAt = compareDef ? projection(ringCentroid(compareDef.ring)) : null;
  const sunAt = projection([sunLon, sunLat]);

  const handleTap = (lon: number, lat: number) => {
    if (isInChina(lon, lat)) {
      onEnterChina();
      return;
    }
    for (const def of COMPARE_COUNTRIES) {
      if (pointInRing(lon, lat, def.ring)) {
        onCompare(def.key === compare ? 'none' : def.key);
        return;
      }
    }
  };

  return (
    <svg
      ref={svgRef}
      className="cn8-svg cn8-flow cn8-drag"
      viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
      role="img"
      aria-label="太平洋居中的地球仪"
      onPointerDown={(event) => {
        dragRef.current = { x: event.clientX, y: event.clientY, lam, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        if (!drag) return;
        const dx = event.clientX - drag.x;
        if (Math.abs(dx) > 3) drag.moved = true;
        setLam(drag.lam - dx * 0.35);
      }}
      onPointerUp={(event) => {
        const drag = dragRef.current;
        dragRef.current = null;
        if (!drag || drag.moved || !svgRef.current) return;
        const [x, y] = stagePoint(event, svgRef.current, STAGE_W, STAGE_H);
        if (Math.hypot(x - EARTH_CX, y - EARTH_CY) > EARTH_R) return;
        const inverse = projection.invert?.([x, y]);
        if (!inverse) return;
        handleTap(inverse[0], inverse[1]);
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
    >
      <defs>
        <radialGradient id="te-sea" cx="38%" cy="30%" r="76%">
          <stop offset="0%" stopColor="#e6f0f3" />
          <stop offset="58%" stopColor="#bcd6df" />
          <stop offset="100%" stopColor="#7fa5b9" />
        </radialGradient>
        <clipPath id="te-disk">
          <circle cx={EARTH_CX} cy={EARTH_CY} r={EARTH_R} />
        </clipPath>
      </defs>

      <ellipse cx={EARTH_CX + 10} cy={EARTH_CY + EARTH_R + 22} rx={EARTH_R * 0.6} ry="16" fill="rgba(60,42,22,.14)" />
      <circle cx={EARTH_CX} cy={EARTH_CY} r={EARTH_R + 8} fill="none" stroke="#c9a35a" strokeWidth="4" opacity="0.55" />
      <circle cx={EARTH_CX} cy={EARTH_CY} r={EARTH_R} fill="url(#te-sea)" stroke={INK} strokeWidth="1.2" />

      <g clipPath="url(#te-disk)">
        <path d={path(graticule)} fill="none" stroke={INK} strokeOpacity="0.16" strokeWidth="0.6" />
        <path d={path(landFeature)} fill="#d9c9a2" stroke="#6b5a44" strokeWidth="0.7" strokeLinejoin="round" />
        {comparePath ? (
          <path d={comparePath} fill={compareDef?.color ?? BLUE} fillOpacity="0.45" stroke={compareDef?.color ?? BLUE} strokeWidth="1.6" />
        ) : null}
        <path d={chinaPath} fill="#ff8a3a" fillOpacity="0.5" stroke="#c0451c" strokeWidth="1.6" strokeLinejoin="round" />
        {islandPaths.map((d, index) => (
          <path key={index} d={d} fill="#ff8a3a" fillOpacity="0.6" stroke="#c0451c" strokeWidth="1" />
        ))}
        {night ? <path d={night} fill="#101a2c" fillOpacity="0.42" /> : null}
        <path d={path(latLine(23.44))} fill="none" stroke={GOLD} strokeWidth="1.1" strokeDasharray="5 4" />
        <path d={path(latLine(66.56))} fill="none" stroke={BLUE} strokeWidth="1" strokeDasharray="3 3" />
        <path d={path(latLine(0))} fill="none" stroke={RED} strokeWidth="1.1" />
      </g>
      <circle cx={EARTH_CX} cy={EARTH_CY} r={EARTH_R} fill="none" stroke={INK} strokeWidth="1.2" />

      {sunAt && sunVisible ? (
        <g>
          <circle cx={sunAt[0]} cy={sunAt[1]} r="9" fill="#ffd76a" stroke={INK} strokeWidth="0.8" />
          <text x={sunAt[0] + 13} y={sunAt[1] + 4} fontSize="11" fill={INK} className="cn8-label">
            太阳直射经线
          </text>
        </g>
      ) : null}

      {chinaAt ? (
        <g>
          <circle cx={chinaAt[0]} cy={chinaAt[1]} r="4" fill={RED} stroke="#fffdf6" strokeWidth="1.2" />
          <text x={chinaAt[0] + 8} y={chinaAt[1] - 8} fontSize="14" fill={INK} className="cn8-label">
            中国
          </text>
        </g>
      ) : null}
      {beijingAt ? (
        <g>
          <circle cx={beijingAt[0]} cy={beijingAt[1]} r="2.6" fill="#fffdf6" stroke={INK} strokeWidth="0.8" />
          <text x={beijingAt[0] + 6} y={beijingAt[1] + 12} fontSize="10.5" fill={INK} className="cn8-label">
            北京
          </text>
        </g>
      ) : null}
      {compareAt && compareDef ? (
        <g>
          <text x={compareAt[0]} y={compareAt[1]} fontSize="13" fill={INK} textAnchor="middle" className="cn8-label">
            {compareDef.name}
          </text>
          <text x={compareAt[0]} y={compareAt[1] + 15} fontSize="10" fill={SOFT} textAnchor="middle" className="cn8-label">
            {compareDef.note}
          </text>
        </g>
      ) : null}

      <g transform={`translate(${EARTH_CX - EARTH_R - 6} ${EARTH_CY - EARTH_R + 8})`}>
        <text x="0" y="0" fontSize="11" fill={SOFT} className="cn8-label cn8-plain">
          北回归线 23.5°N
        </text>
        <text x="0" y="15" fontSize="11" fill={SOFT} className="cn8-label cn8-plain">
          北极圈 66.5°N
        </text>
        <text x="0" y="30" fontSize="11" fill={RED} className="cn8-label cn8-plain">
          赤道 0°
        </text>
      </g>

      <text x={EARTH_CX} y={STAGE_H - 26} fontSize="12" fill={INK} textAnchor="middle" className="cn8-label cn8-plain">
        世界时 {String(Math.round(hourUtc)).padStart(2, '0')}:00 · 拖动地球转动 · 点中国进入疆域沙盘
      </text>
    </svg>
  );
}

// ───────────────────────── 中国底图（步骤 1–3） ─────────────────────────
const SEA_RADIUS: Record<SeaKey, [number, number]> = {
  bohai: [20, 17],
  yellow: [30, 36],
  east: [40, 48],
  south: [66, 76],
};

function ChinaView({
  proj,
  step,
  extreme,
  seaLayer,
  southFocus,
  neighbor,
  selectedIsland,
  onExtreme,
  onSea,
  onIsland,
  onNeighbor,
}: {
  proj: StageProj;
  step: number;
  extreme: ExtremeSel;
  seaLayer: SeaSel;
  southFocus: boolean;
  neighbor: string | null;
  selectedIsland: string;
  onExtreme: (key: ExtremeSel) => void;
  onSea: (key: SeaSel) => void;
  onIsland: (key: string) => void;
  onNeighbor: (name: string | null) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const mainland = useMemo(() => pointsToPath(proj, CHINA_MAIN, true), [proj]);
  const islands = useMemo(() => CHINA_ISLANDS.map((ring) => pointsToPath(proj, ring, true)), [proj]);
  const seaAt = useMemo(
    () => SEAS.map((sea) => ({ sea, at: proj.project(sea.lon, sea.lat) })),
    [proj],
  );
  const straitAt = proj.project(TAIWAN_STRAIT.lon, TAIWAN_STRAIT.lat);
  const extremes = useMemo(
    () =>
      EXTREMES.map((item) => {
        const at = proj.project(item.lon, item.lat);
        if (!at) return { item, at: null as [number, number] | null, clamped: false };
        const clamped = at[1] > STAGE_H - 24 || at[0] < 24 || at[0] > STAGE_W - 24;
        return {
          item,
          at: [clamp(at[0], 24, STAGE_W - 24), clamp(at[1], 34, STAGE_H - 24)] as [number, number],
          clamped,
        };
      }),
    [proj],
  );
  const neighbors = useMemo(
    () =>
      NEIGHBORS.map((item) => {
        const at = proj.project(item.lon, item.lat);
        return {
          item,
          at: at ? [clamp(at[0], 22, STAGE_W - 22), clamp(at[1], 16, STAGE_H - 16)] as [number, number] : null,
        };
      }),
    [proj],
  );
  const marks = useMemo(
    () => ISLAND_MARKS.map((item) => ({ item, at: proj.project(item.lon, item.lat) })),
    [proj],
  );

  const showSeas = step === 3;
  const showNeighbors = step === 2;
  const showExtremes = step === 1 || step === 2;

  return (
    <svg
      ref={svgRef}
      className="cn8-svg"
      viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
      role="img"
      aria-label="中国疆域底图"
      onPointerUp={(event) => {
        if (!svgRef.current) return;
        const hit = pointerLonLat(event, svgRef.current, proj);
        if (!hit) return;
        const [lon, lat] = hit;
        if (showExtremes) {
          for (const item of EXTREMES) {
            if (Math.hypot(lon - item.lon, lat - item.lat) < 2.6) {
              onExtreme(extreme === item.key ? 'all' : item.key);
              return;
            }
          }
        }
        if (showSeas) {
          for (const sea of SEAS) {
            if (Math.hypot(lon - sea.lon, lat - sea.lat) < 3.2) {
              onSea(seaLayer === sea.key ? 'all' : sea.key);
              return;
            }
          }
        }
      }}
    >
      <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill={SEA} opacity="0.5" />
      <Graticule proj={proj} />

      {showSeas
        ? seaAt.map(({ sea, at }) => {
            if (!at) return null;
            const [rx, ry] = SEA_RADIUS[sea.key];
            const on = seaLayer === 'all' || seaLayer === sea.key;
            const focus = seaLayer === sea.key;
            return (
              <g key={sea.key} opacity={on ? 1 : 0.25} style={{ cursor: 'pointer' }}>
                <ellipse
                  cx={at[0]}
                  cy={at[1]}
                  rx={rx}
                  ry={ry}
                  fill={sea.color}
                  fillOpacity={focus ? 0.6 : 0.36}
                  stroke={focus ? INK : 'none'}
                  strokeWidth="1"
                />
                <text x={at[0]} y={at[1] + 4} fontSize={focus ? 14 : 12} fill="#fffdf6" textAnchor="middle" className="cn8-label cn8-plain">
                  {sea.name}
                </text>
              </g>
            );
          })
        : null}
      {showSeas && straitAt ? (
        <text x={straitAt[0]} y={straitAt[1]} fontSize="10.5" fill={INK} textAnchor="middle" className="cn8-label">
          台湾海峡
        </text>
      ) : null}

      <path d={mainland} fill={LAND} stroke="#6b5a44" strokeWidth="1.3" strokeLinejoin="round" />
      {islands.map((d, index) => (
        <path key={index} d={d} fill={LAND} stroke="#6b5a44" strokeWidth="0.9" />
      ))}

      {marks.map(({ item, at }) => {
        if (!at) return null;
        const south = item.key.includes('sha') || item.key === 'nansha' || item.key === 'zengmu' || item.key === 'huangyan';
        if (!southFocus && south) return null;
        const active = selectedIsland === item.key;
        return (
          <g
            key={item.key}
            style={{ cursor: 'pointer' }}
            onPointerUp={(event) => {
              event.stopPropagation();
              onIsland(item.key);
            }}
          >
            <circle cx={at[0]} cy={at[1]} r={active ? 4.6 : 3.2} fill={item.color} stroke={active ? RED : INK} strokeWidth={active ? 1.6 : 0.6} />
            <text x={at[0] + 5} y={at[1] + 3} fontSize={active ? 11 : 9.5} fill={active ? RED : INK} className="cn8-label">
              {item.name}
            </text>
          </g>
        );
      })}

      {showNeighbors
        ? neighbors.map(({ item, at }) =>
            at ? (
              <g
                key={item.name}
                style={{ cursor: 'pointer' }}
                onPointerUp={(event) => {
                  event.stopPropagation();
                  onNeighbor(neighbor === item.name ? null : item.name);
                }}
              >
                <circle
                  cx={at[0]}
                  cy={at[1]}
                  r={neighbor === item.name ? 4.4 : 3}
                  fill={neighbor === item.name ? RED : '#7a94b4'}
                  stroke="#fffdf6"
                  strokeWidth="0.9"
                />
                <text
                  x={at[0]}
                  y={at[1] - 6}
                  fontSize={neighbor === item.name ? 12 : 10.5}
                  fill={neighbor === item.name ? RED : INK}
                  textAnchor="middle"
                  className="cn8-label"
                >
                  {item.name}
                </text>
              </g>
            ) : null,
          )
        : null}

      {step === 3 ? (
        <g>
          <rect x={STAGE_W - 164} y={330} width={152} height={300} rx="7" fill={CREAM} stroke={INK} strokeWidth="0.9" opacity="0.96" />
          <text x={STAGE_W - 156} y={347} fontSize="10" fill={INK} className="cn8-label cn8-plain">
            隔海相望的 6 个国家
          </text>
          {SEA_NEIGHBORS.map((item, index) => {
            const col = index % 2;
            const row = Math.floor(index / 2);
            const x = STAGE_W - 156 + col * 74;
            const y = 368 + row * 26;
            return (
              <g key={item.name}>
                <circle cx={x} cy={y - 3} r="2.4" fill="#e8c06a" stroke={INK} strokeWidth="0.5" />
                <text x={x + 6} y={y} fontSize="9.5" fill={INK} className="cn8-label cn8-plain">
                  {item.name}
                </text>
              </g>
            );
          })}
          <text x={STAGE_W - 156} y={448} fontSize="8.5" fill={SOFT} className="cn8-label cn8-plain">
            南海诸岛见下方附图
          </text>
        </g>
      ) : null}

      {showExtremes
        ? extremes.map(({ item, at, clamped }) => {
            if (!at) return null;
            const selected = extreme === 'all' || extreme === item.key;
            const focus = extreme === item.key;
            if (extreme === 'none') return null;
            return (
              <g
                key={item.key}
                style={{ cursor: 'pointer' }}
                onPointerUp={(event) => {
                  event.stopPropagation();
                  onExtreme(focus ? 'all' : item.key);
                }}
              >
                <line
                  x1={at[0]}
                  y1={at[1]}
                  x2={at[0]}
                  y2={at[1] - (focus ? 34 : 24)}
                  stroke={focus ? RED : '#ff9a40'}
                  strokeWidth={focus ? 2.4 : 1.6}
                  strokeLinecap="round"
                />
                <circle cx={at[0]} cy={at[1] - (focus ? 34 : 24)} r={focus ? 5 : 3.6} fill={focus ? RED : '#ff9a40'} stroke="#fffdf6" strokeWidth="1" />
                <text x={at[0] + 8} y={at[1] - (focus ? 30 : 20)} fontSize={focus ? 12.5 : 11} fill={INK} className="cn8-label">
                  {item.name}
                </text>
                {focus || clamped ? (
                  <text x={at[0] + 8} y={at[1] - (focus ? 16 : 6)} fontSize="10" fill={SOFT} className="cn8-label">
                    {clamped ? `${item.note}（见右下角南海诸岛附图）` : item.note}
                  </text>
                ) : null}
              </g>
            );
          })
        : null}

      <SouthSeaInset x={STAGE_W - 154} y={STAGE_H - 184} w={132} h={168} showNames={southFocus || step === 3} />

      <text x="18" y="26" fontSize="13" fill={INK} className="cn8-label cn8-plain">
        {step === 1 ? '点一点四至标记' : step === 2 ? '14 个陆上邻国' : '四海 · 岛屿 · 隔海邻国'}
      </text>
      {showNeighbors && neighbor ? (
        <text x="18" y="44" fontSize="11" fill={RED} className="cn8-label cn8-plain">
          已选中：{neighbor}
        </text>
      ) : null}
    </svg>
  );
}

// ───────────────────────── 页面 ─────────────────────────
export default function TerritoryLab() {
  const rt = useChinaLesson({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: (step) => (STEP_DEFAULTS[step] ?? {}) as Record<string, unknown>,
    onPlay: () => {
      rt.engine.toggleSpin?.();
    },
  });
  const { state, patch } = rt;
  const extra = useMemo(() => readExtra(state), [state]);
  const [neighbor, setNeighbor] = useState<string | null>(null);
  const [islandKey, setIslandKey] = useState('');

  const proj = useMemo(() => createChinaProjection(), []);
  const step = state.step;
  const southFocus = state.view === 'southSea';
  const spin = Boolean(state.spin);
  const islandMark = ISLAND_MARKS.find((item) => item.key === islandKey) ?? null;

  const setScene = useCallback(
    (mode: SceneMode) => {
      patch({ sceneMode: mode });
      rt.setView(mode === 'earth' ? 'earth' : 'china');
    },
    [patch, rt],
  );

  const stage = (
    <ChinaStage
      paused={rt.paused2d}
      legend={LEGENDS[step] ?? LEGENDS[0]}
      hud={[
        ['陆地面积', `${(CHINA_AREA_KM2 / 10000).toFixed(0)} 万 km²`],
        ['南北纬差', `约 ${(CHINA_SPAN.latNorth - CHINA_SPAN.latSouth).toFixed(0)}°`],
        ['东西经差', `约 ${(CHINA_SPAN.lonEast - CHINA_SPAN.lonWest).toFixed(0)}°`],
        ['陆上邻国', '14 个'],
      ]}
    >
      {extra.sceneMode === 'earth' ? (
        <div className="cn8-map" style={{ aspectRatio: `${STAGE_W} / ${STAGE_H}` }}>
          <EarthView
            compare={extra.compareCountry}
            hourUtc={extra.hourUtc}
            spin={spin}
            paused={rt.paused2d}
            onCompare={(key) => patch({ compareCountry: key })}
            onEnterChina={() => setScene('china')}
          />
        </div>
      ) : (
        <ChinaMapFrame>
          <ChinaView
            proj={proj}
            step={step}
            extreme={extra.extremePoint}
            seaLayer={extra.seaLayer}
            southFocus={southFocus}
            neighbor={neighbor}
            selectedIsland={islandKey}
            onExtreme={(key) => patch({ extremePoint: key })}
            onSea={(key) => patch({ seaLayer: key })}
            onIsland={(key) => {
              setIslandKey(key);
              patch({ sceneMode: 'china' });
              rt.setView(SOUTH_ISLAND_KEYS.has(key) ? 'southSea' : 'china');
            }}
            onNeighbor={setNeighbor}
          />
        </ChinaMapFrame>
      )}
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
        thinkExtra="比较纬度位置时先看回归线与极圈：我国大部分在北温带，小部分在热带，没有寒带。"
      >
        <ControlSection title="场景" note="2D 与 3D 同步">
          <PresetPills
            items={[
              { key: 'earth', label: '星空里的地球' },
              { key: 'china', label: '中国疆域沙盘' },
            ]}
            active={extra.sceneMode}
            onSelect={(key) => setScene(key as SceneMode)}
          />
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={state.view}
            onSelect={(key) => {
              rt.setView(key);
              patch({ sceneMode: key === 'earth' ? 'earth' : 'china' });
            }}
          />
        </ControlSection>

        {step === 0 ? (
          <ControlSection title="对比中 / 俄 / 巴 / 哈 / 日" note="点地球上的色块也可以">
            <PresetPills
              items={[
                { key: 'none', label: '不对比' },
                ...COMPARE_COUNTRIES.map((c) => ({ key: c.key as string, label: c.name })),
              ]}
              active={extra.compareCountry}
              onSelect={(key) => patch({ compareCountry: key })}
            />
            <TickSlider
              label="世界时"
              value={Math.round(extra.hourUtc)}
              min={0}
              max={24}
              step={1}
              unit=":00"
              onChange={(value) => patch({ hourUtc: value })}
            />
            <ToggleSwitch
              checked={spin}
              onChange={() => rt.engine.toggleSpin?.()}
              label="转一转"
              hint="地球自西向东自转，看中国怎样转到白昼"
            />
            <p className="cn8-note">
              我国南北跨纬度约 50°，东西跨经度约 62°：南北气候差异大，东西日出时间相差约 4 小时。
            </p>
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="领土四至" note="点图上的立柱或下面的按钮">
            <PresetPills
              items={[
                { key: 'all', label: '全部' },
                { key: 'north', label: '最北 · 漠河' },
                { key: 'south', label: '最南 · 曾母暗沙' },
                { key: 'west', label: '最西 · 帕米尔' },
                { key: 'east', label: '最东 · 乌苏里江' },
                { key: 'none', label: '隐藏' },
              ]}
              active={extra.extremePoint}
              onSelect={(key) => patch({ extremePoint: key })}
            />
            <p className="cn8-note">
              最北端在漠河以北黑龙江主航道中心线上（53°N 多），最南端在曾母暗沙（4°N 附近），南北跨纬度约 50°；
              最西端在帕米尔高原（73°E 附近），最东端在黑龙江与乌苏里江主航道中心线汇合处（135°E 附近），东西跨经度约 62°。
            </p>
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <ControlSection title="960 万 km² 与 14 个陆上邻国" note="点图上的邻国名">
            <MiniBars
              items={AREA_RANK.map((item) => ({ label: item.name, value: item.area, color: item.color }))}
              max={18}
              unit=" 百万 km²"
            />
            <div className="cn8-tools">
              {NEIGHBORS.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  className={`cn8-btn${neighbor === item.name ? ' on' : ''}`}
                  onClick={() => setNeighbor(neighbor === item.name ? null : item.name)}
                >
                  {item.name}
                </button>
              ))}
            </div>
            <p className="cn8-note">按面积，我国仅次于俄罗斯和加拿大，居世界第三位；与 14 个国家陆上相邻。</p>
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <ControlSection title="四海与岛屿" note="点图上的海或岛屿">
            <PresetPills
              items={[
                { key: 'all', label: '全部海域' },
                { key: 'bohai', label: '渤海' },
                { key: 'yellow', label: '黄海' },
                { key: 'east', label: '东海' },
                { key: 'south', label: '南海' },
                { key: 'none', label: '隐藏' },
              ]}
              active={extra.seaLayer}
              onSelect={(key) => patch({ seaLayer: key })}
            />
            <ToggleSwitch
              checked={southFocus}
              onChange={(checked) => {
                patch({ sceneMode: 'china' });
                rt.setView(checked ? 'southSea' : 'china');
              }}
              label="聚焦南海诸岛"
              hint="台湾岛是我国第一大岛，海南岛是第二大岛，钓鱼岛及其附属岛屿位于东海"
            />
            <p className="cn8-note">
              渤海是我国的内海；与我国隔海相望的国家有韩国、日本、菲律宾、马来西亚、文莱和印度尼西亚 6 个。
            </p>
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="当前场景" value={extra.sceneMode === 'earth' ? '地球' : '沙盘'} tone="blue" />
          <Readout
            label="对比国"
            value={COMPARE_COUNTRIES.find((c) => c.key === extra.compareCountry)?.name ?? '无'}
            tone="amber"
          />
          <Readout label="世界时" value={`${String(Math.round(extra.hourUtc)).padStart(2, '0')}:00`} tone="green" />
        </div>

        {islandMark ? (
          <div className="cn8-panel">
            <h5>{islandMark.name}</h5>
            <div className="cn8-kv">
              <b>位置</b>
              <span>
                {formatLat(islandMark.lat)}，{formatLon(islandMark.lon)}
              </span>
              <b>说明</b>
              <span>{islandMark.note}</span>
              <b>归属</b>
              <span>
                {SOUTH_ISLAND_KEYS.has(islandMark.key) ? '南海诸岛 · 海南省管辖' : '中国固有领土'}
              </span>
            </div>
          </div>
        ) : (
          <p className="cn8-note">在沙盘上点岛屿标记，这里会显示该岛的位置与说明。</p>
        )}

        {step === 1 && extra.extremePoint !== 'all' && extra.extremePoint !== 'none' ? (
          <div className="cn8-panel">
            <h5>四至读数</h5>
            <div className="cn8-kv">
              <b>最北</b>
              <span>{formatLat(CHINA_SPAN.latNorth)} · 漠河以北黑龙江主航道中心线</span>
              <b>最南</b>
              <span>{formatLat(CHINA_SPAN.latSouth)} · 曾母暗沙</span>
              <b>最西</b>
              <span>{formatLon(CHINA_SPAN.lonWest)} · 帕米尔高原</span>
              <b>最东</b>
              <span>{formatLon(CHINA_SPAN.lonEast)} · 黑龙江与乌苏里江汇合处</span>
            </div>
          </div>
        ) : null}

        <div className="cn8-panel">
          <h5>我国的海陆位置</h5>
          <p className="cn8-note">
            亚洲东部、太平洋西岸 · 陆上邻国 14 个 · 隔海邻国 6 个 · 濒临渤海、黄海、东海、南海（台湾海峡属于东海）。
          </p>
        </div>
      </NotesBody>
    </>
  );

  return <ChinaLabShell rt={rt} stage={stage} notes={notes} />;
}
