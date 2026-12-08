/**
 * `/northeast` 东北三省 · 白山黑水（八年级下册 8b-03）。
 *
 * 2D 书页：
 * - 步骤 0「山环水绕」：马蹄形山脉、三大平原与四条界河；
 * - 步骤 1「雪期与冰雪」：雪期等值线、积雪厚度与冰雪旅游（month / showSnow）；
 * - 步骤 2「黑土剖面」：切开黑土地看腐殖质层厚度与下伏母质（sliceDepth）；
 * - 步骤 3「矿产与重工业」：矿产、输油管线与辽中南重工业基地（industryLayer）。
 *
 * 3D 联动（src/scenes3d/8b/northeast.ts）：sliceDepth / month / showSnow / showWetland / industryLayer，
 * 视角 northeast / snow / soilCut。
 */
import { useCallback, useId, useMemo, useRef } from 'react';
import { geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import { CHINA_ISLANDS, CHINA_MAIN, isInChina } from '@/data/geo/chinaBase';
import { chinaElevM } from '@/data/geo/chinaClimate';
import {
  NE_BOUNDS,
  NE_ICE_TOURISM,
  NE_INDUSTRY,
  NE_MINERALS,
  NE_MOUNTAINS,
  NE_OIL_PIPE,
  NE_PLAINS,
  NE_RECLAIM_TIMELINE,
  NE_RIVERS,
  NE_SNOW_CITIES,
  NE_SNOW_LINES,
  NE_SOIL_LAYERS,
  NE_WETLAND,
} from '@/data/geo/chinaRegionsNorth';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  BLUE,
  ChinaLabShell,
  ChinaRaster,
  ChinaStage,
  DotLabel,
  INK,
  LandLayer,
  MiniBars,
  MonthPills,
  NotesBody,
  NotesHead,
  Panel,
  PathLayer,
  RED,
  RegionMapFrame,
  SOFT,
  STAGE_H,
  STAGE_W,
  clamp,
  createRegionProjection,
  numOf,
  boolOf,
  pointsToPath,
  strOf,
  useChinaLesson,
  usePlayDriver,
  type RasterColor,
  type StageProj,
} from './_china8bSharedA';

const page = pageBySlug.get('northeast')!;

const STEPS = ['山环水绕', '雪期与冰雪', '黑土剖面', '矿产与重工业'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['northeast', '东北三省', '全区'],
  ['snow', '积雪与雪期', '雪期'],
  ['soilCut', '黑土剖面', '剖面'],
];

interface NortheastExtra {
  sliceDepth: number;
  month: number;
  showSnow: boolean;
  showWetland: boolean;
  industryLayer: boolean;
}

const INITIAL_EXTRA: NortheastExtra = {
  sliceDepth: 0.5,
  month: 1,
  showSnow: true,
  showWetland: true,
  industryLayer: true,
};

const STEP_DEFAULTS: Record<number, Partial<NortheastExtra> & { view?: string }> = {
  0: { view: 'northeast', month: 7, showSnow: false, showWetland: true, industryLayer: false },
  1: { view: 'snow', month: 1, showSnow: true },
  2: { view: 'soilCut', sliceDepth: 0.5, showSnow: false },
  3: { view: 'northeast', month: 7, showSnow: false, industryLayer: true },
};

const LEADS = [
  '东北三省被大兴安岭、小兴安岭、长白山环绕，黑龙江、松花江、辽河、乌苏里江穿流其间，山环水绕、沃野千里。',
  '东北冬季漫长寒冷，越往北雪期越长、积雪越厚，冰雪资源成为冬季旅游的招牌。',
  '东北平原的黑土层腐殖质丰富、肥力高，是我国重要的商品粮基地。',
  '东北三省矿产丰富，是我国重要的重工业基地，有钢铁、机械、石油化工等工业。',
];

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['山脉', '#5a7a4a', 'dot'],
    ['河流', '#4a90c8', 'line'],
    ['平原', '#3d7a4f', 'fill'],
    ['扎龙湿地', '#6a9890', 'dot'],
  ],
  1: [
    ['雪期 120 天', '#8fb4c6', 'line'],
    ['雪期 150 天', '#5f9ad8', 'line'],
    ['雪期 180 天', '#2b67a3', 'line'],
    ['雪期 210 天', '#1c4f8a', 'line'],
  ],
  2: [
    ['腐殖质层', '#1a120c', 'fill'],
    ['过渡层', '#2a2018', 'fill'],
    ['母质层', '#6a5848', 'fill'],
    ['下部母质', '#a89888', 'fill'],
  ],
  3: [
    ['矿产城市', '#c87848', 'dot'],
    ['输油管线', '#c87848', 'line'],
    ['重工业基地', '#b23a38', 'fill'],
  ],
};

function readExtra(state: LabEngineState): NortheastExtra {
  return {
    sliceDepth: clamp(numOf(state, 'sliceDepth', 0.5), 0, 1),
    month: clamp(Math.round(numOf(state, 'month', 1)), 1, 12),
    showSnow: boolOf(state, 'showSnow', true),
    showWetland: boolOf(state, 'showWetland', true),
    industryLayer: boolOf(state, 'industryLayer', true),
  };
}

const HYPSO: readonly { max: number; color: readonly [number, number, number] }[] = [
  { max: 200, color: [159, 203, 138] },
  { max: 500, color: [207, 220, 149] },
  { max: 1000, color: [236, 211, 143] },
  { max: Number.POSITIVE_INFINITY, color: [192, 138, 88] },
];

function hypsoRgb(h: number): readonly [number, number, number] {
  for (const band of HYPSO) if (h < band.max) return band.color;
  return HYPSO[HYPSO.length - 1].color;
}

const SNOW_RGB: readonly [number, number, number] = [244, 248, 255];
const SEA_RGB: readonly [number, number, number] = [180, 207, 218];

/**
 * 境外陆地底色：world-atlas land-110m 投影后按「中国以外」裁切（evenodd），
 * 避免境外陆地被栅格层涂成海色。只保留与图框经纬度范围相交的环。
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

/** 黑土剖面（与 3D cutGroup 层次一致）：sliceDepth = 显露深度，腐殖质层厚度固定 */
function SoilCut({ sliceDepth }: { sliceDepth: number }) {
  const W = 860;
  const H = 210;
  const left = 60;
  const right = W - 40;
  const top = 26;
  const bottom = H - 30;
  const total = NE_SOIL_LAYERS.reduce((sum, layer) => sum + layer.thicknessCm, 0);
  /** 腐殖质层厚度由数据固定，不随切深变化 */
  const humusCm = NE_SOIL_LAYERS[0].thicknessCm;
  const revealCm = clamp(sliceDepth, 0, 1) * total;
  /** 土层块宽度固定，右侧预留 210 给标注，标注不会超出 860 */
  const blockW = right - left - 210;
  const labelX = left + blockW + 12;
  const cutY = top + ((bottom - top) * revealCm) / total;

  let depth = 0;
  const rows = NE_SOIL_LAYERS.map((layer) => {
    const y0 = top + ((bottom - top) * depth) / total;
    depth += layer.thicknessCm;
    const y1 = top + ((bottom - top) * depth) / total;
    const shownCm = clamp(revealCm - (depth - layer.thicknessCm), 0, layer.thicknessCm);
    return { layer, y0, y1, shown: (y1 - y0) * (shownCm / layer.thicknessCm) };
  });

  return (
    <svg className="cn8b-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="黑土层剖面">
      <rect x={0} y={0} width={W} height={H} fill="#fffdf6" opacity="0.6" rx="6" />
      <text x={left} y={18} fontSize="11.5" fill={INK}>
        黑土层剖面 · 腐殖质层约 {humusCm} cm（固定）· 已切到地下 {Math.round(revealCm)} cm
      </text>
      {rows.map(({ layer, y0, y1, shown }) => (
        <g key={layer.key}>
          {shown > 0 ? (
            <rect x={left} y={y0} width={blockW} height={shown} fill={layer.color} stroke="#fffdf6" strokeWidth="0.8" />
          ) : null}
          {shown < y1 - y0 ? (
            <rect
              x={left}
              y={y0 + shown}
              width={blockW}
              height={y1 - y0 - shown}
              fill="none"
              stroke="#b8a898"
              strokeWidth="0.8"
              strokeDasharray="4 4"
            />
          ) : null}
          <text x={labelX} y={(y0 + y1) / 2 + 4} fontSize="10.5" fill={INK}>
            {layer.name} · 约 {layer.thicknessCm} cm
          </text>
          {shown > 14 ? (
            <text x={left + 8} y={y0 + shown / 2 + 4} fontSize="9.5" fill="#fffdf6">
              {layer.note}
            </text>
          ) : null}
        </g>
      ))}
      {revealCm <= 0.5 ? (
        <text x={left + 8} y={(top + bottom) / 2} fontSize="11" fill={SOFT}>
          切深为 0——把「切深」滑块往右拖，切开黑土地看土层。
        </text>
      ) : null}
      {revealCm > 0.5 && revealCm < total - 0.5 ? (
        <g>
          <line x1={left} x2={left + blockW} y1={cutY} y2={cutY} stroke="#e07830" strokeWidth="1.6" strokeDasharray="6 4" />
          <text x={left + blockW - 6} y={cutY - 5} fontSize="10" fill="#e07830" textAnchor="end" className="cn8-label">
            切深 {Math.round(revealCm)} cm
          </text>
        </g>
      ) : null}
      <line x1={left} x2={left} y1={top} y2={bottom} stroke={INK} strokeWidth="1.2" />
      <text x={left - 8} y={top + 6} fontSize="9.5" fill={SOFT} textAnchor="end">
        地表
      </text>
      <text x={left - 8} y={bottom} fontSize="9.5" fill={SOFT} textAnchor="end">
        深处
      </text>
    </svg>
  );
}

export default function NortheastLab() {
  const engineRef = useRef<LabEngine3DBridge<LabEngineState> | null>(null);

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
      pickAt3d: (lon, lat, hitId) => {
        const state = engine.state;
        if (hitId === 'wetland' || (Math.abs(lon - NE_WETLAND.lon) < 0.8 && Math.abs(lat - NE_WETLAND.lat) < 0.8)) {
          engine.patchState?.({ showWetland: !boolOf(state, 'showWetland', true) });
        }
      },
    }),
  });
  const { state, patch } = rt;
  engineRef.current = rt.engine;
  const extra = useMemo(() => readExtra(state), [state]);
  const step = state.step;
  const proj = useMemo(() => createRegionProjection(NE_BOUNDS), []);
  const extraRef = useRef(extra);
  extraRef.current = extra;
  const stepRef = useRef(step);
  stepRef.current = step;

  /** 播放：非剖面步骤走月份；剖面步骤来回切土 */
  const monthAcc = useRef(0);
  const cutDir = useRef(1);
  usePlayDriver(state.play === true, (dt) => {
    if (stepRef.current === 2) {
      let next = extraRef.current.sliceDepth + cutDir.current * dt * 0.35;
      if (next >= 1) {
        next = 1;
        cutDir.current = -1;
      } else if (next <= 0) {
        next = 0;
        cutDir.current = 1;
      }
      patch({ sliceDepth: Math.round(next * 100) / 100 });
      return;
    }
    monthAcc.current += dt * 1.2;
    if (monthAcc.current < 1) return;
    monthAcc.current = 0;
    const nextMonth = (extraRef.current.month % 12) + 1;
    patch({ month: nextMonth, showSnow: nextMonth <= 3 || nextMonth >= 11 });
  });

  const colorAt = useCallback(
    (lon: number, lat: number): RasterColor | null => {
      if (!isInChina(lon, lat)) return [SEA_RGB[0], SEA_RGB[1], SEA_RGB[2], 255];
      const base = hypsoRgb(Math.max(0, chinaElevM(lon, lat)));
      if (!extra.showSnow) return [base[0], base[1], base[2], 255];
      const winter = extra.month <= 3 || extra.month >= 11;
      const strength = winter ? 0.62 : 0.24;
      return [
        Math.round(base[0] + (SNOW_RGB[0] - base[0]) * strength),
        Math.round(base[1] + (SNOW_RGB[1] - base[1]) * strength),
        Math.round(base[2] + (SNOW_RGB[2] - base[2]) * strength),
        255,
      ];
    },
    [extra.month, extra.showSnow],
  );

  const snowCity = useMemo(() => {
    if (!extra.showSnow) return null;
    return NE_SNOW_CITIES.reduce((best, city) => (Math.abs(city.lat - 46) < Math.abs(best.lat - 46) ? city : best), NE_SNOW_CITIES[2]);
  }, [extra.showSnow]);

  const stage = (
    <ChinaStage
      paused={rt.paused2d}
      legend={LEGENDS[step] ?? LEGENDS[0]}
      hud={[
        ['月份', `${extra.month} 月`],
        ['积雪', extra.showSnow ? '显示' : '隐藏'],
        ['切深', `${Math.round(extra.sliceDepth * 100)}%`],
        ['已显露', `${Math.round(extra.sliceDepth * NE_SOIL_LAYERS.reduce((sum, layer) => sum + layer.thicknessCm, 0))} cm`],
        ['腐殖质层', `${NE_SOIL_LAYERS[0].thicknessCm} cm`],
        ['湿地', extra.showWetland ? '扎龙' : '隐藏'],
      ]}
    >
      <RegionMapFrame
        label="东北三省地形"
        raster={<ChinaRaster proj={proj} colorAt={colorAt} cell={3} />}
        svgProps={{ style: { cursor: 'pointer' } }}
      >
        <ForeignLand proj={proj} width={STAGE_W} height={STAGE_H} />
        <LandLayer proj={proj} fill="none" stroke="#5a4630" strokeWidth={1} />
        {NE_RIVERS.map((river) => (
          <g key={river.name}>
            <PathLayer proj={proj} path={river.path} color="#4a90c8" width={2.6} />
            {(() => {
              const mid = river.path[Math.floor(river.path.length / 2)];
              const at = proj.project(mid[0], mid[1]);
              return at ? (
                <text x={at[0] + 6} y={at[1] - 5} fontSize="10.5" fill="#2b67a3" className="cn8-label">
                  {river.name}
                </text>
              ) : null;
            })()}
          </g>
        ))}
        {NE_MOUNTAINS.map((mountain) => {
          const at = proj.project(mountain.lon, mountain.lat);
          if (!at) return null;
          return (
            <g key={mountain.name}>
              <path
                d={`M${at[0] - 16},${at[1] + 10} L${at[0] - 5},${at[1] - 8} L${at[0] + 3},${at[1] + 2} L${at[0] + 11},${at[1] - 10} L${at[0] + 19},${at[1] + 10} Z`}
                fill="#5a7a4a"
                stroke="#3d5a34"
                strokeWidth="1"
              />
              <text x={at[0]} y={at[1] + 24} fontSize="11" textAnchor="middle" fill={INK} className="cn8-label">
                {mountain.name}
              </text>
            </g>
          );
        })}
        {NE_PLAINS.map((plain) => {
          const at = proj.project(plain.lon, plain.lat);
          return at ? (
            <text key={plain.name} x={at[0]} y={at[1]} fontSize="11.5" textAnchor="middle" fill="#3d7a4f" className="cn8-label">
              {plain.name}
            </text>
          ) : null;
        })}
        {extra.showWetland ? (
          <DotLabel
            at={proj.project(NE_WETLAND.lon, NE_WETLAND.lat)}
            label={NE_WETLAND.name}
            color="#6a9890"
            r={5}
            onClick={() => patch({ showWetland: !extra.showWetland })}
          />
        ) : null}
        {step === 1
          ? NE_SNOW_LINES.map((line) => (
              <g key={line.days}>
                <PathLayer proj={proj} path={line.path} color="#2b67a3" width={2} dash="8 5" opacity={0.85} />
                {(() => {
                  const at = proj.project(line.path[0][0], line.path[0][1]);
                  return at ? (
                    <text x={at[0] + 6} y={at[1] + 4} fontSize="10" fill="#2b67a3" className="cn8-label">
                      {line.days} 天
                    </text>
                  ) : null;
                })()}
              </g>
            ))
          : null}
        {step === 1
          ? NE_SNOW_CITIES.map((city) => (
              <DotLabel
                key={city.name}
                at={proj.project(city.lon, city.lat)}
                label={`${city.name} ${city.snowDays} 天`}
                color="#1c4f8a"
                fontSize={10}
              />
            ))
          : null}
        {step === 1
          ? NE_ICE_TOURISM.map((spot) => (
              <DotLabel
                key={spot.name}
                at={proj.project(spot.lon, spot.lat)}
                label={spot.name}
                color={RED}
                r={3.5}
                fontSize={9.5}
                anchor="end"
              />
            ))
          : null}
        {extra.industryLayer ? (
          <g>
            <PathLayer proj={proj} path={NE_OIL_PIPE} color="#c87848" width={3} />
            {NE_MINERALS.map((mineral) => (
              <DotLabel
                key={mineral.name}
                at={proj.project(mineral.lon, mineral.lat)}
                label={`${mineral.name}·${mineral.kind}`}
                color="#c87848"
                r={4}
                fontSize={10}
              />
            ))}
          </g>
        ) : null}
      </RegionMapFrame>

      {step === 0 ? (
        <Panel title="山环水绕 · 沃野千里">
          <div className="cn8b-split">
            <div className="cn8-panel">
              <h5>马蹄形山脉</h5>
              <p className="cn8-note">{NE_MOUNTAINS.map((m) => m.name).join('、')}——西、北、东三面环绕。</p>
            </div>
            <div className="cn8-panel">
              <h5>三大平原</h5>
              <p className="cn8-note">{NE_PLAINS.map((p) => p.name).join('、')}，合称东北平原，是我国面积最大的平原。</p>
            </div>
            <div className="cn8-panel">
              <h5>四条界河</h5>
              <p className="cn8-note">{NE_RIVERS.map((r) => r.name).join('、')}。</p>
            </div>
          </div>
        </Panel>
      ) : null}

      {step === 1 ? (
        <Panel title="雪期与积雪厚度（示意）">
          <MiniBars
            items={NE_SNOW_CITIES.map((city) => ({ label: city.name, value: city.snowDays, color: '#5f9ad8' }))}
            max={220}
            unit=" 天"
          />
          <p className="cn8b-hint">
            越往北雪期越长：漠河约 210 天，沈阳约 115 天。{snowCity ? `当前参考：${snowCity.name} 雪期 ${snowCity.snowDays} 天、积雪约 ${snowCity.depthCm} 厘米。` : ''}
          </p>
        </Panel>
      ) : null}

      {step === 2 ? (
        <>
          <SoilCut sliceDepth={extra.sliceDepth} />
          <Panel title="北大荒 → 北大仓">
            <div className="cn8b-split">
              {NE_RECLAIM_TIMELINE.map((row) => (
                <div className="cn8-panel" key={row.year}>
                  <h5>
                    {row.year} · {row.title}
                  </h5>
                  <p className="cn8-note">{row.text}</p>
                </div>
              ))}
            </div>
          </Panel>
        </>
      ) : null}

      {step === 3 ? (
        <Panel title={NE_INDUSTRY.name}>
          <div className="cn8b-rows">
            {NE_MINERALS.map((mineral) => (
              <div className="cn8b-row" key={mineral.name}>
                <span>{mineral.name}</span>
                <span>
                  <b>{mineral.kind}</b>
                </span>
                <span>{mineral.note}</span>
              </div>
            ))}
          </div>
          <p className="cn8b-hint">{NE_INDUSTRY.note}</p>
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
        thinkExtra="黑土之所以肥沃，是因为气候冷湿，枯枝落叶分解慢，腐殖质得以大量积累；开垦后要注意保护黑土、防止水土流失。"
      >
        <ControlSection title="视角" note="与 3D 剧场同步">
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={state.view}
            onSelect={(key) => rt.setView(key)}
          />
        </ControlSection>

        {step !== 2 ? (
          <ControlSection title="月份" note="冬季漫长寒冷">
            <MonthPills value={extra.month} onChange={(month) => patch({ month })} />
            <ToggleSwitch
              checked={extra.showSnow}
              onChange={(checked) => patch({ showSnow: checked })}
              label="显示积雪"
              hint="3D 剧场同步铺上雪层"
            />
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <ControlSection title="切开黑土地" note="拖动切深">
            <TickSlider
              label="切深"
              value={Math.round(extra.sliceDepth * 100)}
              min={0}
              max={100}
              step={5}
              unit="%"
              onChange={(value) => patch({ sliceDepth: value / 100 })}
            />
            <p className="cn8b-hint">
              切深 {Math.round(extra.sliceDepth * 100)}% = 切到地下约{' '}
              {Math.round(extra.sliceDepth * NE_SOIL_LAYERS.reduce((sum, layer) => sum + layer.thicknessCm, 0))} 厘米；腐殖质层厚度约{' '}
              {NE_SOIL_LAYERS[0].thicknessCm} 厘米（固定，不随切深变化）。
            </p>
          </ControlSection>
        ) : null}

        <ControlSection title="图层" note="湿地与工业">
          <ToggleSwitch
            checked={extra.showWetland}
            onChange={(checked) => patch({ showWetland: checked })}
            label="扎龙湿地"
            hint="点地图上的扎龙也能开关"
          />
          <ToggleSwitch
            checked={extra.industryLayer}
            onChange={(checked) => patch({ industryLayer: checked })}
            label="矿产与输油管线"
            hint="大庆油田、鞍山钢铁等"
          />
        </ControlSection>

        <div className="n-readouts">
          <Readout label="切深" value={Math.round(extra.sliceDepth * 100)} unit="%" tone="amber" />
          <Readout label="腐殖质层" value={NE_SOIL_LAYERS[0].thicknessCm} unit="cm" tone="red" />
          <Readout label="月份" value={extra.month} unit="月" tone="blue" />
          <Readout label="积雪" value={extra.showSnow ? '显示' : '隐藏'} tone="green" />
        </div>

        <div className="cn8-tools">
          <button type="button" className="cn8-btn" onClick={() => rt.engine.togglePlay?.()}>
            {state.play ? '暂停' : step === 2 ? '自动切土' : '播放一年'}
          </button>
        </div>
      </NotesBody>
    </>
  );

  return <ChinaLabShell rt={rt} stage={stage} notes={notes} />;
}
