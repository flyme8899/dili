/**
 * `/regions` 四大地理区域 · 秦岭—淮河一线（八年级下册 8b-01）。
 *
 * 2D 书页：
 * - 步骤 0「三条界线」：四大地理区域 / 年降水量 / 1 月气温三种叠加图层 +「穿越中国之旅」漫游；
 * - 步骤 1「秦岭—淮河」：上下拖动分界线，实时比较两侧气温、降水、河流结冰期、耕地与民居；
 * - 步骤 2「山脉阻挡」：沿 108°E 的南北剖面，看秦岭怎样挡住南下的冷空气；
 * - 步骤 3「四大区域」：点选区域 + 「确定三条界线的主导因素」闯关。
 *
 * 3D 联动（src/scenes3d/8b/regions.ts）：dividerLat / overlayLayer / selectedRegion / quizStep，
 * 视角 china / qinling / northwest / qinghai。
 */
import { useCallback, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import { CHINA_ISLANDS, CHINA_MAIN, isInChina } from '@/data/geo/chinaBase';
import { annualRainMm, chinaElevM, janTempC } from '@/data/geo/chinaClimate';
import {
  CROSS_CHINA_ROUTE,
  DIVIDER_LINES,
  GEO_REGIONS,
  QH_COMPARE,
  QINLING_SECTION,
  REGION_BY_KEY,
  REGION_QUIZ,
  geoRegionAtTeaching,
  qhSideStats,
  regionOverlayRgb,
  type GeoRegionKey,
  type RegionOverlay,
} from '@/data/geo/chinaRegionsNorth';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  BLUE,
  ChinaLabShell,
  ChinaRaster,
  ChinaStage,
  DotLabel,
  Graticule,
  INK,
  LandLayer,
  NotesBody,
  NotesHead,
  Panel,
  PathLayer,
  QuizBlock,
  RED,
  RegionMapFrame,
  SOFT,
  STAGE_H,
  STAGE_W,
  boolOf,
  clamp,  createChinaProjection,
  numOf,
  pointerLonLat,
  pointsToPath,
  strOf,
  useChinaLesson,
  usePlayDriver,
  type LonLat,
  type RasterColor,
  type StageProj,
} from './_china8bSharedA';

const page = pageBySlug.get('regions')!;

const STEPS = ['三条界线', '秦岭—淮河', '山脉阻挡', '四大区域'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['china', '全国全景', '全国'],
  ['qinling', '秦岭—淮河', '秦岭'],
  ['northwest', '西北地区', '西北'],
  ['qinghai', '青藏地区', '青藏'],
];

const DIVIDER_MIN = 31.5;
const DIVIDER_MAX = 35.5;

interface RegionsExtra {
  dividerLat: number;
  overlayLayer: RegionOverlay;
  selectedRegion: string;
  quizStep: number;
}

const INITIAL_EXTRA: RegionsExtra = {
  dividerLat: 34,
  overlayLayer: 'terrain',
  selectedRegion: '',
  quizStep: 0,
};

const STEP_DEFAULTS: Record<number, Partial<RegionsExtra> & { view?: string }> = {
  0: { view: 'china', overlayLayer: 'terrain', selectedRegion: '' },
  1: { view: 'qinling', overlayLayer: 'terrain', dividerLat: 34, selectedRegion: '' },
  2: { view: 'qinling', overlayLayer: 'temp', selectedRegion: '' },
  3: { view: 'china', overlayLayer: 'terrain', selectedRegion: '' },
};

const LEADS = [
  '我国地域辽阔，地理差异显著：依据气候、地形等把全国划分为四大地理区域。',
  '秦岭—淮河一线大致与 1 月 0°C 等温线、800 毫米年等降水量线一致，是我国南北方分界线。',
  '秦岭横亘东西，海拔高，冬季南下的冷空气被它挡住，岭北岭南气温差别明显。',
  '三条界线的确定各有主导因素：秦岭—淮河看气候，大兴安岭—长城看降水，昆仑山—横断山看地形。',
];

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['北方地区', '#8eb86a', 'fill'],
    ['南方地区', '#6aaa78', 'fill'],
    ['西北地区', '#c4a86a', 'fill'],
    ['青藏地区', '#9ab8d8', 'fill'],
    ['秦岭—淮河', '#e07830', 'line'],
    ['大兴安岭—长城', '#2b67a3', 'dash'],
    ['昆仑山—横断山', '#7a4f9a', 'dash'],
  ],
  1: [
    ['秦岭—淮河（可拖动）', '#e07830', 'line'],
    ['1 月 0°C 等温线', '#b23a38', 'dash'],
  ],
  2: [
    ['冷空气', '#5f9ad8', 'line'],
    ['秦岭山体', '#c8b090', 'fill'],
    ['分界线', '#e07830', 'line'],
  ],
  3: [
    ['北方地区', '#8eb86a', 'fill'],
    ['南方地区', '#6aaa78', 'fill'],
    ['西北地区', '#c4a86a', 'fill'],
    ['青藏地区', '#9ab8d8', 'fill'],
    ['秦岭—淮河', '#e07830', 'line'],
    ['大兴安岭—长城', '#2b67a3', 'dash'],
    ['昆仑山—横断山', '#7a4f9a', 'dash'],
  ],
};

const OVERLAY_ITEMS: readonly { key: RegionOverlay; label: string }[] = [
  { key: 'terrain', label: '四大区域' },
  { key: 'rain', label: '年降水量' },
  { key: 'temp', label: '1 月气温' },
];

function readExtra(state: LabEngineState): RegionsExtra {
  const overlay = strOf(state, 'overlayLayer', 'terrain');
  return {
    dividerLat: clamp(numOf(state, 'dividerLat', 34), DIVIDER_MIN, DIVIDER_MAX),
    overlayLayer: overlay === 'rain' || overlay === 'temp' ? overlay : 'terrain',
    selectedRegion: strOf(state, 'selectedRegion', ''),
    quizStep: clamp(Math.round(numOf(state, 'quizStep', 0)), 0, REGION_QUIZ.length - 1),
  };
}

const REGION_LABEL_AT: Record<GeoRegionKey, readonly [number, number]> = {
  north: [115, 40],
  south: [112, 26],
  northwest: [90, 42],
  southwest: [88, 31],
};

/**
 * 境外陆地底色：world-atlas land-110m 投影后按「中国以外」裁切（evenodd），
 * 避免境外陆地被栅格层涂成海色。只保留与图框经纬度范围相交的环，路径不冗余。
 */
function ForeignLand({ proj, width, height }: { proj: StageProj; width: number; height: number }) {
  const clipId = `cn8b-foreign-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { land, outside } = useMemo(() => {
    const corners = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
      [width / 2, 0],
      [width / 2, height],
      [0, height / 2],
      [width, height / 2],
    ]
      .map(([x, y]) => proj.invert(x, y))
      .filter((at): at is [number, number] => at !== null);
    const topology = land110m as unknown as Topology;
    const rings: number[][][] = [];
    if (corners.length) {
      const box = {
        lon0: Math.min(...corners.map((c) => c[0])) - 3,
        lon1: Math.max(...corners.map((c) => c[0])) + 3,
        lat0: Math.min(...corners.map((c) => c[1])) - 3,
        lat1: Math.max(...corners.map((c) => c[1])) + 3,
      };
      const addRings = (poly: number[][][]) => {
        const ring = poly[0];
        if (!ring?.length) return;
        let lon0 = Infinity;
        let lon1 = -Infinity;
        let lat0 = Infinity;
        let lat1 = -Infinity;
        for (const [lon, lat] of ring) {
          lon0 = Math.min(lon0, lon);
          lon1 = Math.max(lon1, lon);
          lat0 = Math.min(lat0, lat);
          lat1 = Math.max(lat1, lat);
        }
        if (lon1 < box.lon0 || lon0 > box.lon1 || lat1 < box.lat0 || lat0 > box.lat1) return;
        rings.push(ring);
      };
      const visit = (geometry: unknown) => {
        const geo = geometry as { type?: string; coordinates?: unknown; features?: unknown[]; geometry?: unknown };
        if (!geo) return;
        if (geo.type === 'FeatureCollection') {
          (geo.features ?? []).forEach(visit);
        } else if (geo.type === 'Feature') {
          visit(geo.geometry);
        } else if (geo.type === 'Polygon') {
          addRings(geo.coordinates as number[][][]);
        } else if (geo.type === 'MultiPolygon') {
          (geo.coordinates as number[][][][]).forEach(addRings);
        }
      };
      visit(feature(topology, topology.objects.land as GeometryCollection));
    }
    const land =
      rings.length > 0
        ? (geoPath(proj.projection)({ type: 'MultiPolygon', coordinates: rings.map((ring) => [ring]) } as never) ?? '')
        : '';
    const china = [CHINA_MAIN, ...CHINA_ISLANDS]
      .map((ring) => pointsToPath(proj, ring, true))
      .filter(Boolean)
      .join(' ');
    return { land, outside: `M0,0 H${width} V${height} H0 Z ${china}` };
  }, [proj, width, height]);
  if (!land) return null;
  return (
    <g pointerEvents="none">
      <defs>
        <clipPath id={clipId}>
          <path d={outside} clipRule="evenodd" />
        </clipPath>
      </defs>
      <path d={land} clipPath={`url(#${clipId})`} fill="#d9d3c6" stroke="#8a7a68" strokeWidth="0.6" />
    </g>
  );
}

/** 等值线：沿经线扫描符号变化并二分求根，取最接近参考纬度的交点 */
function isoLineAt(
  fn: (lon: number, lat: number) => number,
  level: number,
  lon0: number,
  lon1: number,
  refLat: number,
): LonLat[] {
  const out: LonLat[] = [];
  for (let lon = lon0; lon <= lon1 + 1e-6; lon += 0.5) {
    const cands: number[] = [];
    let prevLat = 42;
    let prev = fn(lon, prevLat) - level;
    for (let lat = 41.75; lat >= 24; lat -= 0.25) {
      const cur = fn(lon, lat) - level;
      if (prev !== 0 && cur !== 0 && prev > 0 !== cur > 0) {
        let a = prevLat;
        let b = lat;
        for (let i = 0; i < 16; i += 1) {
          const mid = (a + b) / 2;
          if (fn(lon, mid) - level > 0 === prev > 0) a = mid;
          else b = mid;
        }
        cands.push((a + b) / 2);
      }
      prev = cur;
      prevLat = lat;
    }
    if (!cands.length) continue;
    const best = cands.reduce((pick, c) => (Math.abs(c - refLat) < Math.abs(pick - refLat) ? c : pick), cands[0]);
    out.push([lon, best]);
  }
  return out;
}

/** 秦岭南北剖面（沿 108°E）：山体挡住冷空气 */
function QinlingSection({ dividerLat }: { dividerLat: number }) {
  const W = 860;
  const H = 210;
  const left = 48;
  const right = W - 20;
  const top = 24;
  const bottom = H - 30;
  const samples = 90;

  const points = useMemo(() => {
    const out: { t: number; lat: number; h: number; temp: number }[] = [];
    for (let i = 0; i <= samples; i += 1) {
      const t = i / samples;
      const lat = QINLING_SECTION.latNorth + (QINLING_SECTION.latSouth - QINLING_SECTION.latNorth) * t;
      const rawH = chinaElevM(QINLING_SECTION.lon, lat);
      const rawT = janTempC(QINLING_SECTION.lon, lat);
      // 逐点护栏：非有限值一律回落到安全值，杜绝 <circle cx/cy="NaN">
      out.push({
        t,
        lat,
        h: Number.isFinite(rawH) ? Math.max(0, rawH) : 0,
        temp: Number.isFinite(rawT) ? rawT : 0,
      });
    }
    return out;
  }, []);

  const peak = points.reduce((max, p) => Math.max(max, p.h), 0);
  /** 纵轴上限自适应：按最高峰向上取整到 500 m，并留 18% 顶部余量放脊线标注 */
  const maxH = Math.max(1500, Math.ceil((peak * 1.18) / 500) * 500);
  const ticks = useMemo(() => {
    const step = maxH <= 2000 ? 500 : 1000;
    const out: number[] = [];
    for (let value = 0; value <= maxH; value += step) out.push(value);
    return out;
  }, [maxH]);

  const ridge = points.reduce((best, p) => (p.h > best.h ? p : best), points[0]);
  const x = (t: number) => left + t * (right - left);
  const y = (h: number) => bottom - (clamp(h, 0, maxH) / maxH) * (bottom - top);
  const ridgeLabelY = Math.max(13, y(ridge.h) - 16);
  const area = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.h).toFixed(1)}`).join(' ');
  const north = points[0];
  const south = points[points.length - 1];

  return (
    <svg className="cn8b-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="沿 108°E 的秦岭南北剖面">
      <rect x={0} y={0} width={W} height={H} fill="#fffdf6" opacity="0.6" rx="6" />
      {ticks.map((value) => (
        <g key={value}>
          <line x1={left} x2={right} y1={y(value)} y2={y(value)} stroke={INK} strokeOpacity="0.1" strokeWidth="0.6" />
          <text x={left - 6} y={y(value) + 4} fontSize="9.5" fill={SOFT} textAnchor="end">
            {value} m
          </text>
        </g>
      ))}
      <path d={`${area} L${right},${bottom} L${left},${bottom} Z`} fill="#c8b090" opacity="0.75" />
      <path d={area} fill="none" stroke={INK} strokeWidth="1.3" />
      {/* 冷空气自北向南，被秦岭挡住 */}
      {[0.08, 0.2, 0.32].map((t, index) => (
        <g key={t}>
          <line x1={x(t)} y1={top + 14 + index * 8} x2={x(t) + 70} y2={top + 14 + index * 8} stroke="#5f9ad8" strokeWidth="2.4" strokeLinecap="round" />
          <path d={`M${x(t) + 70},${top + 14 + index * 8} l-9,-5 l0,10 z`} fill="#5f9ad8" />
        </g>
      ))}
      <text x={x(0.05)} y={top + 6} fontSize="10.5" fill="#5f9ad8">
        冬季风带来的冷空气
      </text>
      <path
        d={`M${x(ridge.t)},${y(ridge.h) - 5} L${x(ridge.t) - 8},${ridgeLabelY + 4}`}
        fill="none"
        stroke="#5f9ad8"
        strokeWidth="1.6"
        strokeDasharray="4 3"
      />
      {/* 脊线标注靠左 + textAnchor=end：峰顶靠右时也不会被 860 宽的画布裁掉 */}
      <text x={x(ridge.t) - 12} y={ridgeLabelY} fontSize="11" fill={INK} textAnchor="end" className="cn8-label">
        秦岭 · 约 {Math.round(ridge.h)} m
      </text>
      {QINLING_SECTION.marks.map((mark) => {
        const t = (QINLING_SECTION.latNorth - mark.lat) / (QINLING_SECTION.latNorth - QINLING_SECTION.latSouth);
        return (
          <text key={mark.name} x={x(t)} y={bottom + 14} fontSize="10" fill={SOFT} textAnchor="middle">
            {mark.name}
          </text>
        );
      })}
      <circle cx={x(0.02)} cy={y(north.h)} r="4" fill="#5f9ad8" />
      <text x={x(0.02) + 8} y={y(north.h) - 6} fontSize="10.5" fill={INK}>
        岭北 1 月 {north.temp.toFixed(1)}℃
      </text>
      <circle cx={x(0.98)} cy={y(south.h)} r="4" fill={RED} />
      <text x={x(0.98) - 8} y={y(south.h) - 6} fontSize="10.5" fill={INK} textAnchor="end">
        岭南 1 月 {south.temp.toFixed(1)}℃
      </text>
      <text x={left} y={H - 8} fontSize="10" fill={SOFT}>
        北（{QINLING_SECTION.latNorth}°N）
      </text>
      <text x={right} y={H - 8} fontSize="10" fill={SOFT} textAnchor="end">
        南（{QINLING_SECTION.latSouth}°N）
      </text>
      <text x={(left + right) / 2} y={H - 8} fontSize="10.5" fill={INK} textAnchor="middle">
        沿 {QINLING_SECTION.lon}°E 剖面 · 分界线现在在 {dividerLat.toFixed(1)}°N
      </text>
    </svg>
  );
}

export default function RegionsLab() {
  const [dragging, setDragging] = useState(false);
  const [routeIndex, setRouteIndex] = useState(0);
  const engineRef = useRef<LabEngine3DBridge<LabEngineState> | null>(null);
  const dirRef = useRef(1);

  const rt = useChinaLesson({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: (step) => (STEP_DEFAULTS[step] ?? {}) as Record<string, unknown>,
    onPlay: () => {
      engineRef.current?.togglePlay?.();
    },
    bridge: (engine) => ({
      pickAt3d: (lon, lat) => {
        const state = engine.state;
        if (typeof lon === 'number' && typeof lat === 'number' && isInChina(lon, lat)) {
          const extra = readExtra(state);
          engine.patchState?.({ selectedRegion: geoRegionAtTeaching(lon, lat, extra.dividerLat) });
        }
      },
    }),
  });
  const { state, patch } = rt;
  engineRef.current = rt.engine;
  const extra = useMemo(() => readExtra(state), [state]);
  const step = state.step;
  const proj = useMemo(() => createChinaProjection(), []);

  const extraRef = useRef(extra);
  extraRef.current = extra;

  /** 播放：分界线在 31.5°N—35.5°N 之间来回扫动 */
  usePlayDriver(state.play === true, (dt) => {
    const current = extraRef.current.dividerLat;
    let next = current + dirRef.current * dt * 1.1;
    if (next >= DIVIDER_MAX) {
      next = DIVIDER_MAX;
      dirRef.current = -1;
    } else if (next <= DIVIDER_MIN) {
      next = DIVIDER_MIN;
      dirRef.current = 1;
    }
    patch({ dividerLat: Math.round(next * 10) / 10 });
  });

  const colorAt = useCallback(
    (lon: number, lat: number): RasterColor | null => {
      if (!isInChina(lon, lat)) return [180, 207, 218, 255];
      const rgb = regionOverlayRgb(lon, lat, extra.dividerLat, extra.overlayLayer);
      let alpha = 235;
      if (extra.selectedRegion && extra.overlayLayer === 'terrain') {
        alpha = geoRegionAtTeaching(lon, lat, extra.dividerLat) === extra.selectedRegion ? 240 : 70;
      }
      return [rgb[0], rgb[1], rgb[2], alpha];
    },
    [extra.dividerLat, extra.overlayLayer, extra.selectedRegion],
  );

  const setDivider = useCallback(
    (value: number) => patch({ dividerLat: Math.round(clamp(value, DIVIDER_MIN, DIVIDER_MAX) * 10) / 10 }),
    [patch],
  );

  const onPointer = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>, apply: boolean) => {
      if (!apply || (step !== 1 && step !== 2)) return;
      const lonLat = pointerLonLat(event, event.currentTarget, proj);
      if (!lonLat) return;
      setDivider(lonLat[1]);
    },
    [proj, setDivider, step],
  );

  const dividerLine = useMemo(() => {
    const pts = [];
    for (let lon = 100; lon <= 123; lon += 1) pts.push([lon, extra.dividerLat] as const);
    return pointsToPath(proj, pts);
  }, [extra.dividerLat, proj]);

  /** 步骤 1 的 1 月 0°C 等温线（与图例一一对应） */
  const janZero = useMemo(() => isoLineAt(janTempC, 0, 100, 123, 34), []);
  const janZeroLine = useMemo(() => pointsToPath(proj, janZero), [proj, janZero]);
  const janZeroLabel = useMemo(() => {
    const tail = janZero[janZero.length - 1];
    return tail ? proj.project(tail[0], tail[1]) : null;
  }, [proj, janZero]);

  const routeStop = CROSS_CHINA_ROUTE[routeIndex % CROSS_CHINA_ROUTE.length];
  const sideStats = useMemo(() => qhSideStats(extra.dividerLat), [extra.dividerLat]);
  const activeRegion = extra.selectedRegion ? REGION_BY_KEY.get(extra.selectedRegion as GeoRegionKey) ?? null : null;
  const quiz = REGION_QUIZ[extra.quizStep] ?? REGION_QUIZ[0];

  const stage = (
    <ChinaStage
      paused={rt.paused2d}
      legend={LEGENDS[step] ?? LEGENDS[0]}
      hud={
        step === 1 || step === 2
          ? [
              ['分界线', `${extra.dividerLat.toFixed(1)}°N`],
              ['岭北 1 月', `${sideStats.northTemp.toFixed(1)}℃`],
              ['岭南 1 月', `${sideStats.southTemp.toFixed(1)}℃`],
              ['岭北年降水', `${Math.round(sideStats.northRain)} mm`],
              ['岭南年降水', `${Math.round(sideStats.southRain)} mm`],
            ]
          : [
              ['叠加图层', OVERLAY_ITEMS.find((item) => item.key === extra.overlayLayer)?.label ?? '四大区域'],
              ['选中区域', activeRegion?.name ?? '未选'],
              ['漫游站', `${routeStop.name}（${REGION_BY_KEY.get(routeStop.region)?.name ?? ''}）`],
            ]
      }
    >
      <RegionMapFrame
        label="四大地理区域图"
        raster={<ChinaRaster proj={proj} colorAt={colorAt} cell={3} />}
        svgProps={{
          onPointerDown: (event) => {
            if (step !== 1 && step !== 2) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
            onPointer(event, true);
          },
          onPointerMove: (event) => {
            if (dragging) onPointer(event, true);
          },
          onPointerUp: () => setDragging(false),
          onPointerCancel: () => setDragging(false),
          onClick: (event) => {
            if (step !== 3) return;
            const lonLat = pointerLonLat(event, event.currentTarget, proj);
            if (!lonLat || !isInChina(lonLat[0], lonLat[1])) return;
            patch({ selectedRegion: geoRegionAtTeaching(lonLat[0], lonLat[1], extra.dividerLat) });
          },
          style: { cursor: step === 1 || step === 2 ? 'ns-resize' : step === 3 ? 'pointer' : 'default' },
        }}
      >
        <Graticule proj={proj} opacity={0.1} />
        <ForeignLand proj={proj} width={STAGE_W} height={STAGE_H} />
        <LandLayer proj={proj} fill="none" stroke="#5a4630" strokeWidth={1.1} />
        {step === 0 || step === 3
          ? DIVIDER_LINES.map((line) => (
              <PathLayer
                key={line.key}
                proj={proj}
                path={line.path}
                color={line.color}
                width={line.key === 'qinling' ? 2.6 : 2}
                dash={line.key === 'qinling' ? undefined : '7 5'}
              />
            ))
          : null}
        {step === 1 ? (
          <g>
            <path d={janZeroLine} fill="none" stroke="#b23a38" strokeWidth={2} strokeDasharray="7 5" strokeLinecap="round" />
            {janZeroLabel ? (
              <text x={janZeroLabel[0] - 4} y={janZeroLabel[1] - 6} fontSize="10.5" fill="#b23a38" textAnchor="end" className="cn8-label">
                1 月 0°C 等温线
              </text>
            ) : null}
          </g>
        ) : null}
        {step === 1 || step === 2 ? (
          <g>
            <path d={dividerLine} fill="none" stroke="#fffdf6" strokeWidth={5} strokeLinecap="round" opacity={0.85} />
            <path d={dividerLine} fill="none" stroke="#e07830" strokeWidth={3} strokeLinecap="round" />
            <text x={proj.project(104, extra.dividerLat)?.[0] ?? 40} y={(proj.project(104, extra.dividerLat)?.[1] ?? 0) - 8} fontSize="11.5" fill="#e07830" className="cn8-label">
              秦岭—淮河 {extra.dividerLat.toFixed(1)}°N（上下拖动）
            </text>
          </g>
        ) : null}
        {step === 0 || step === 3
          ? GEO_REGIONS.map((region) => {
              const [lon, lat] = REGION_LABEL_AT[region.key];
              const at = proj.project(lon, lat);
              if (!at) return null;
              const dim = extra.selectedRegion && extra.selectedRegion !== region.key;
              return (
                <text
                  key={region.key}
                  x={at[0]}
                  y={at[1]}
                  fontSize="13"
                  textAnchor="middle"
                  fill={INK}
                  opacity={dim ? 0.35 : 1}
                  className="cn8-label"
                >
                  {region.name}
                </text>
              );
            })
          : null}
        {step === 0
          ? CROSS_CHINA_ROUTE.map((stop, index) => (
              <DotLabel
                key={stop.id}
                at={proj.project(stop.lon, stop.lat)}
                label={stop.name}
                color={index === routeIndex % CROSS_CHINA_ROUTE.length ? RED : '#8a6a48'}
                active={index === routeIndex % CROSS_CHINA_ROUTE.length}
                onClick={() => {
                  setRouteIndex(index);
                  patch({ selectedRegion: stop.region });
                }}
              />
            ))
          : null}
        {step === 0 ? (
          <path
            d={pointsToPath(proj, CROSS_CHINA_ROUTE.map((stop) => [stop.lon, stop.lat] as const))}
            fill="none"
            stroke="#b23a38"
            strokeWidth="1.6"
            strokeDasharray="5 4"
            opacity={0.75}
          />
        ) : null}
      </RegionMapFrame>

      {step === 0 ? (
        <Panel title={`穿越中国之旅 · ${routeStop.name}（${REGION_BY_KEY.get(routeStop.region)?.name ?? ''}）`}>
          <p className="cn8b-hint">
            {routeStop.scene} · 1 月 {janTempC(routeStop.lon, routeStop.lat).toFixed(1)}℃ · 年降水约{' '}
            {Math.round(annualRainMm(routeStop.lon, routeStop.lat))} 毫米。
          </p>
        </Panel>
      ) : null}
      {step === 1 ? (
        <Panel title="秦岭—淮河两侧对比">
          <div className="cn8b-rows">
            {QH_COMPARE.map((row) => (
              <div className="cn8b-row" key={row.item}>
                <span>{row.item}</span>
                <span>
                  <b>北</b> {row.north}
                </span>
                <span>
                  <b>南</b> {row.south}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}
      {step === 2 ? <QinlingSection dividerLat={extra.dividerLat} /> : null}
      {step === 3 && activeRegion ? (
        <Panel title={activeRegion.name}>
          <div className="cn8-kv">
            <b>范围</b>
            <span>{activeRegion.range}</span>
            <b>气候</b>
            <span>{activeRegion.climate}</span>
            <b>农业</b>
            <span>{activeRegion.farming}</span>
            <b>民居</b>
            <span>{activeRegion.house}</span>
            <b>界线</b>
            <span>{activeRegion.boundary}</span>
          </div>
        </Panel>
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
        thinkExtra="确定四大地理区域界线的主导因素：秦岭—淮河看气候（1 月 0°C、800 毫米），大兴安岭—长城看降水（400 毫米），昆仑山—阿尔金山—祁连山—横断山看地形（3000 米）。"
      >
        <ControlSection title="视角" note="与 3D 剧场同步">
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={state.view}
            onSelect={(key) => rt.setView(key)}
          />
        </ControlSection>

        <ControlSection title="叠加图层" note="图 6.1 三图叠加">
          <PresetPills
            items={OVERLAY_ITEMS.map((item) => ({ key: item.key, label: item.label }))}
            active={extra.overlayLayer}
            onSelect={(key) => patch({ overlayLayer: key })}
          />
        </ControlSection>

        {step === 1 || step === 2 ? (
          <ControlSection title="拖动秦岭—淮河" note="也可以直接在图上上下拖">
            <TickSlider
              label="分界线纬度"
              value={extra.dividerLat}
              min={DIVIDER_MIN}
              max={DIVIDER_MAX}
              step={0.1}
              unit="°N"
              onChange={(value) => setDivider(value)}
            />
            <div className="cn8-tools">
              <button type="button" className="cn8-btn" onClick={() => setDivider(34)}>
                回到 34°N
              </button>
              <button type="button" className="cn8-btn" onClick={() => rt.engine.togglePlay?.()}>
                {state.play ? '暂停扫动' : '自动扫动'}
              </button>
            </div>
          </ControlSection>
        ) : null}

        {step === 0 ? (
          <ControlSection title="穿越中国之旅" note="点站点切换">
            <div className="cn8-tools">
              {CROSS_CHINA_ROUTE.map((stop, index) => (
                <button
                  key={stop.id}
                  type="button"
                  className={`cn8-btn${index === routeIndex % CROSS_CHINA_ROUTE.length ? ' on' : ''}`}
                  onClick={() => {
                    setRouteIndex(index);
                    patch({ selectedRegion: stop.region });
                  }}
                >
                  {stop.name}
                </button>
              ))}
            </div>
            <div className="cn8-tools">
              <button type="button" className="cn8-btn" onClick={() => setRouteIndex((value) => (value + 1) % CROSS_CHINA_ROUTE.length)}>
                下一站 →
              </button>
              <button type="button" className="cn8-btn" onClick={() => patch({ selectedRegion: '' })}>
                取消高亮
              </button>
            </div>
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <>
            <ControlSection title="四大地理区域" note="点地图上的位置也能选">
              <PresetPills
                items={GEO_REGIONS.map((region) => ({ key: region.key, label: region.name }))}
                active={extra.selectedRegion}
                onSelect={(key) => patch({ selectedRegion: key })}
              />
              <PresetPills
                items={[{ key: '', label: '全部显示' }]}
                active={extra.selectedRegion === '' ? '' : '__none__'}
                onSelect={() => patch({ selectedRegion: '' })}
              />
            </ControlSection>
            <ControlSection title="界线主导因素闯关" note="三条界线各看什么">
              <QuizBlock
                index={extra.quizStep}
                total={REGION_QUIZ.length}
                question={quiz.q}
                options={quiz.options}
                answer={quiz.answer}
                why={quiz.why}
                onNext={() => patch({ quizStep: (extra.quizStep + 1) % REGION_QUIZ.length })}
              />
            </ControlSection>
          </>
        ) : null}

        <div className="n-readouts">
          <Readout label="分界线" value={extra.dividerLat.toFixed(1)} unit="°N" tone="amber" />
          <Readout label="岭北 1 月" value={sideStats.northTemp.toFixed(1)} unit="℃" tone="blue" />
          <Readout label="岭南 1 月" value={sideStats.southTemp.toFixed(1)} unit="℃" tone="red" />
          <Readout
            label="两侧降水差"
            value={Math.round(Math.abs(sideStats.northRain - sideStats.southRain))}
            unit="mm"
            tone="green"
          />
        </div>
      </NotesBody>
    </>
  );

  return <ChinaLabShell rt={rt} stage={stage} notes={notes} />;
}
