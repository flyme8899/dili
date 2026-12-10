/**
 * `/beijing` 北京 · 祖国的首都（八年级下册 8b-05）。
 *
 * 2D 书页：
 * - 步骤 0「地形与水系」：西北高、东南低的地形格局与五大水系、京密引水渠；
 * - 步骤 1「缺水与调水」：人均水资源量、南水北调与再生水（waterPolicy）；
 * - 步骤 2「首都职能」：四大职能、环射路网与大兴机场 / 首钢园（ringRoadLayer）；
 * - 步骤 3「中轴线」：沿 7.8 千米中轴线由北向南点读钟鼓楼—永定门（axisProgress）。
 *
 * 3D 联动（src/scenes3d/8b/beijing.ts）：sceneMode / axisProgress / selectedLandmark /
 * ringRoadLayer / waterPolicy，视角 terrain / oldCity / axisWalk。
 */
import { useCallback, useEffect, useId, useMemo, useRef } from 'react';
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
  BJ_AXIS_LANDMARKS,
  BJ_AXIS_LENGTH_KM,
  BJ_BOUNDS,
  BJ_CENTER,
  BJ_CHANNEL,
  BJ_FUNCTIONS,
  BJ_MODERN,
  BJ_OLD_CITY,
  BJ_RESERVOIR,
  BJ_RINGS,
  BJ_RIVERS,
  BJ_TERRAIN,
  BJ_WATER_POLICY,
  BJ_WATER_ROWS,
  axisLandmarkAt,
  axisLatAt,
  type WaterPolicyKey,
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

const page = pageBySlug.get('beijing')!;

const STEPS = ['地形与水系', '缺水与调水', '首都职能', '中轴线'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['terrain', '北京地形', '地形'],
  ['oldCity', '旧城沙盘', '旧城'],
  ['axisWalk', '中轴线', '中轴'],
];

interface BeijingExtra {
  sceneMode: string;
  axisProgress: number;
  selectedLandmark: string;
  ringRoadLayer: boolean;
  waterPolicy: string;
}

const INITIAL_EXTRA: BeijingExtra = {
  sceneMode: 'terrain',
  axisProgress: 0,
  selectedLandmark: 'bell',
  ringRoadLayer: true,
  waterPolicy: 'all',
};

const STEP_DEFAULTS: Record<number, Partial<BeijingExtra> & { view?: string }> = {
  0: { view: 'terrain', sceneMode: 'terrain', waterPolicy: 'all', ringRoadLayer: false },
  1: { view: 'terrain', sceneMode: 'terrain', waterPolicy: 'all', ringRoadLayer: false },
  2: { view: 'terrain', sceneMode: 'terrain', ringRoadLayer: true },
  3: { view: 'axisWalk', sceneMode: 'axisWalk', axisProgress: 0, selectedLandmark: 'bell', ringRoadLayer: true },
};

const LEADS = [
  '北京西部是太行山，北部是燕山，东南部是华北平原，地势西北高、东南低；河流属海河水系。',
  '北京人均水资源量只有全国平均的几十分之一，是我国最「干渴」的城市之一。',
  '北京是全国的政治中心、文化中心、国际交往中心和科技创新中心，路网呈「环 + 放射」格局。',
  '北京中轴线北起钟鼓楼、南至永定门，全长约 7.8 千米，2024 年列入《世界遗产名录》。',
];

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['山地', '#c08a58', 'fill'],
    ['平原', '#9fcb8a', 'fill'],
    ['河流', '#2b67a3', 'line'],
    ['京密引水渠', '#48a8d8', 'line'],
  ],
  1: [
    ['河流', '#2b67a3', 'line'],
    ['京密引水渠', '#48a8d8', 'line'],
    ['密云水库', '#3f86b8', 'dot'],
  ],
  2: [
    ['环路', '#88a8c8', 'line'],
    ['现代地标', '#b23a38', 'dot'],
    ['中轴线', '#d8a840', 'line'],
  ],
  3: [
    ['中轴线', '#d8a840', 'line'],
    ['地标', '#c83838', 'dot'],
    ['二环', '#88a8c8', 'line'],
  ],
};

function readExtra(state: LabEngineState): BeijingExtra {
  const mode = strOf(state, 'sceneMode', 'terrain');
  return {
    sceneMode: mode === 'oldCity' || mode === 'axisWalk' ? mode : 'terrain',
    axisProgress: clamp(numOf(state, 'axisProgress', 0), 0, 1),
    selectedLandmark: strOf(state, 'selectedLandmark', ''),
    ringRoadLayer: boolOf(state, 'ringRoadLayer', true),
    waterPolicy: strOf(state, 'waterPolicy', 'all'),
  };
}

const HYPSO: readonly { max: number; color: readonly [number, number, number] }[] = [
  { max: 100, color: [159, 203, 138] },
  { max: 300, color: [207, 220, 149] },
  { max: 700, color: [236, 211, 143] },
  { max: 1200, color: [217, 176, 106] },
  { max: Number.POSITIVE_INFINITY, color: [192, 138, 88] },
];

function hypsoRgb(h: number): readonly [number, number, number] {
  for (const band of HYPSO) if (h < band.max) return band.color;
  return HYPSO[HYPSO.length - 1].color;
}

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

/** 环路在投影坐标系下的椭圆路径 */
function ringPath(
  project: (lon: number, lat: number) => readonly [number, number] | null,
  radiusKm: number,
): string {
  const dLat = radiusKm / 111.2;
  const dLon = radiusKm / (111.2 * Math.cos((BJ_CENTER.lat * Math.PI) / 180));
  const parts: string[] = [];
  for (let i = 0; i <= 72; i += 1) {
    const a = (i / 72) * Math.PI * 2;
    const at = project(BJ_CENTER.lon + Math.cos(a) * dLon, BJ_CENTER.lat + Math.sin(a) * dLat);
    if (!at) continue;
    parts.push(`${parts.length === 0 ? 'M' : 'L'}${at[0].toFixed(1)},${at[1].toFixed(1)}`);
  }
  return parts.join(' ');
}

/** 旧城凸字形沙盘（与 3D cityRoot 对应） */
function OldCityPlan({ extra, onSelect }: { extra: BeijingExtra; onSelect: (key: string) => void }) {
  const proj = useMemo(() => createRegionProjection(BJ_OLD_CITY.bounds, 520, 620, 18), []);
  const rect = (box: { lon0: number; lon1: number; lat0: number; lat1: number }) => {
    const a = proj.project(box.lon0, box.lat1);
    const b = proj.project(box.lon1, box.lat0);
    if (!a || !b) return null;
    return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
  };
  const inner = rect(BJ_OLD_CITY.inner);
  const outer = rect(BJ_OLD_CITY.outer);
  const axisTop = proj.project(116.397, axisLatAt(0));
  const axisBottom = proj.project(116.397, axisLatAt(1));
  const walker = proj.project(116.397, axisLatAt(extra.axisProgress));
  const current = BJ_AXIS_LANDMARKS.find((item) => item.key === extra.selectedLandmark) ?? axisLandmarkAt(extra.axisProgress);

  return (
    <svg className="cn8b-svg" viewBox="0 0 520 620" role="img" aria-label="北京旧城凸字形格局与中轴线">
      <rect x={0} y={0} width={520} height={620} fill="#fffdf6" opacity="0.7" rx="6" />
      {inner ? <rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} fill="#e8dcc8" stroke="#6b5a44" strokeWidth="1.2" /> : null}
      {outer ? <rect x={outer.x} y={outer.y} width={outer.w} height={outer.h} fill="#e0d4c0" stroke="#6b5a44" strokeWidth="1.2" /> : null}
      {inner ? (
        <text x={inner.x + 8} y={inner.y + 16} fontSize="10.5" fill={SOFT}>
          内城
        </text>
      ) : null}
      {outer ? (
        <text x={outer.x + 8} y={outer.y + outer.h - 8} fontSize="10.5" fill={SOFT}>
          外城
        </text>
      ) : null}
      {extra.ringRoadLayer && inner ? (
        <rect
          x={inner.x - 26}
          y={inner.y - 26}
          width={inner.w + 52}
          height={inner.h + 52 + (outer ? outer.h : 0)}
          rx={40}
          fill="none"
          stroke="#88a8c8"
          strokeWidth="2.4"
          strokeDasharray="8 6"
        />
      ) : null}
      {axisTop && axisBottom ? (
        <line x1={axisTop[0]} y1={axisTop[1]} x2={axisBottom[0]} y2={axisBottom[1]} stroke="#d8a840" strokeWidth="3.2" strokeLinecap="round" />
      ) : null}
      {BJ_AXIS_LANDMARKS.map((landmark) => {
        const at = proj.project(landmark.lon, landmark.lat);
        if (!at) return null;
        const active = landmark.key === current.key;
        return (
          <g key={landmark.key} style={{ cursor: 'pointer' }} onClick={() => onSelect(landmark.key)}>
            <rect
              x={at[0] - (landmark.key === 'palace' ? 26 : 14)}
              y={at[1] - 8}
              width={landmark.key === 'palace' ? 52 : 28}
              height={16}
              rx={3}
              fill={landmark.color}
              opacity={active ? 1 : 0.55}
              stroke="#fffdf6"
              strokeWidth={active ? 2 : 0.8}
            />
            <text x={at[0] + (landmark.key === 'palace' ? 30 : 20)} y={at[1] + 4} fontSize="11" fill={INK}>
              {landmark.name}
            </text>
            <text x={at[0] - 20} y={at[1] + 4} fontSize="9.5" fill={SOFT} textAnchor="end">
              {landmark.kmFromNorth.toFixed(1)} km
            </text>
          </g>
        );
      })}
      {walker ? (
        <g>
          <circle cx={walker[0]} cy={walker[1]} r="7" fill="#f0e040" stroke="#8a7420" strokeWidth="1.4" />
          <text x={walker[0] - 14} y={walker[1] - 10} fontSize="10.5" fill="#8a7420" textAnchor="end">
            你在这里
          </text>
        </g>
      ) : null}
      <text x={16} y={24} fontSize="11.5" fill={INK}>
        中轴线 · 全长约 {BJ_AXIS_LENGTH_KM} 千米 · {current.name}
      </text>
      <text x={16} y={604} fontSize="10" fill={SOFT}>
        {BJ_OLD_CITY.note}
      </text>
    </svg>
  );
}

export default function BeijingLab() {
  const engineRef = useRef<LabEngine3DBridge<LabEngineState> | null>(null);

  const rt = useChinaLesson({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: (step) => (STEP_DEFAULTS[step] ?? {}) as Record<string, unknown>,
    onPlay: (playStep) => {
      // 空格 / P 键只在中轴线步骤生效，避免在其他步骤劫持场景、强制跳到旧城
      if (playStep !== 3) return;
      engineRef.current?.togglePlay?.();
    },
    bridge: (engine) => ({
      pickAt3d: (lon, lat, hitId) => {
        if (typeof hitId === 'string' && hitId) {
          engine.patchState?.({ selectedLandmark: hitId });
          return;
        }
        if (typeof lat === 'number') {
          const near = BJ_AXIS_LANDMARKS.reduce((best, item) =>
            Math.abs(item.lat - lat) < Math.abs(best.lat - lat) ? item : best,
          );
          engine.patchState?.({ selectedLandmark: near.key });
        }
      },
    }),
  });
  const { state, patch } = rt;
  engineRef.current = rt.engine;
  const extra = useMemo(() => readExtra(state), [state]);
  const step = state.step;
  const proj = useMemo(() => createRegionProjection(BJ_BOUNDS), []);
  const extraRef = useRef(extra);
  extraRef.current = extra;

  const inCity = extra.sceneMode !== 'terrain';
  const current = BJ_AXIS_LANDMARKS.find((item) => item.key === extra.selectedLandmark) ?? axisLandmarkAt(extra.axisProgress);

  /** 播放：沿中轴线从钟鼓楼走到永定门（走完回到北端）；仅中轴线步骤 */
  usePlayDriver(state.play === true && step === 3, (dt) => {
    const current0 = extraRef.current;
    if (current0.sceneMode === 'terrain') {
      patch({ sceneMode: 'axisWalk', axisProgress: 0, selectedLandmark: 'bell' });
      // 场景切换时同步 3D 视角，避免 2D 走中轴线而 3D 还停在全图
      rt.setView('axisWalk');
      return;
    }
    let next = current0.axisProgress + dt * 0.1;
    if (next >= 1) next = 0;
    patch({ axisProgress: Math.round(next * 1000) / 1000, selectedLandmark: axisLandmarkAt(next).key });
  });

  /** 离开中轴线步骤时停掉播放，避免「空转」 */
  useEffect(() => {
    if (step !== 3 && state.play) engineRef.current?.patchState?.({ play: false });
  }, [step, state.play]);

  const colorAt = useCallback((lon: number, lat: number): RasterColor | null => {
    if (!isInChina(lon, lat)) return [180, 207, 218, 255];
    const rgb = hypsoRgb(Math.max(0, chinaElevM(lon, lat)));
    return [rgb[0], rgb[1], rgb[2], 255];
  }, []);

  const policy = BJ_WATER_POLICY.find((item) => item.key === extra.waterPolicy) ?? BJ_WATER_POLICY[3];

  const stage = (
    <ChinaStage
      paused={rt.paused2d}
      legend={LEGENDS[step] ?? LEGENDS[0]}
      hud={
        inCity
          ? [
              ['中轴线', `${(extra.axisProgress * BJ_AXIS_LENGTH_KM).toFixed(1)} km`],
              ['当前地标', current.name],
              ['建成年代', current.era.split('（')[0]],
            ]
          : [
              ['地形', '西北高 · 东南低'],
              ['水系', '海河水系'],
              ['引水', '京密引水渠'],
              ['环路', extra.ringRoadLayer ? '显示' : '隐藏'],
            ]
      }
    >
      {inCity ? (
        <OldCityPlan
          extra={extra}
          onSelect={(key) => {
            const landmark = BJ_AXIS_LANDMARKS.find((item) => item.key === key);
            patch({
              selectedLandmark: key,
              axisProgress: landmark ? landmark.kmFromNorth / BJ_AXIS_LENGTH_KM : extra.axisProgress,
            });
          }}
        />
      ) : (
        <RegionMapFrame
          label="北京地形与水系"
          raster={<ChinaRaster proj={proj} colorAt={colorAt} cell={3} />}
          svgProps={{ style: { cursor: 'pointer' } }}
        >
          <ForeignLand proj={proj} width={STAGE_W} height={STAGE_H} />
          <LandLayer proj={proj} fill="none" stroke="#5a4630" strokeWidth={1} />
          {BJ_RIVERS.map((river) => (
            <g key={river.key}>
              <PathLayer proj={proj} path={river.path} color="#2b67a3" width={2.6} />
              {(() => {
                const at = proj.project(river.path[river.path.length - 1][0], river.path[river.path.length - 1][1]);
                return at ? (
                  <text x={at[0] + 6} y={at[1] + 4} fontSize="10" fill="#2b67a3" className="cn8-label">
                    {river.name}
                  </text>
                ) : null;
              })()}
            </g>
          ))}
          <PathLayer proj={proj} path={BJ_CHANNEL} color="#48a8d8" width={3} dash="9 5" />
          {(() => {
            const at = proj.project(BJ_CHANNEL[1][0], BJ_CHANNEL[1][1]);
            return at ? (
              <text x={at[0] - 8} y={at[1] - 6} fontSize="10.5" fill="#2888b8" textAnchor="end" className="cn8-label">
                京密引水渠
              </text>
            ) : null;
          })()}
          {BJ_TERRAIN.map((item) => {
            const at = proj.project(item.lon, item.lat);
            return at ? (
              <text key={item.name} x={at[0]} y={at[1]} fontSize="11.5" textAnchor="middle" fill={INK} className="cn8-label">
                {item.name}
              </text>
            ) : null;
          })}
          <DotLabel at={proj.project(BJ_CENTER.lon, BJ_CENTER.lat)} label="北京" color={RED} r={5} />
          <DotLabel at={proj.project(BJ_RESERVOIR.lon, BJ_RESERVOIR.lat)} label={BJ_RESERVOIR.name} color="#3f86b8" r={4} fontSize={10} />
          {extra.ringRoadLayer
            ? BJ_RINGS.map((ring) => (
                <g key={ring.name}>
                  <path d={ringPath(proj.project, ring.radiusKm)} fill="none" stroke="#88a8c8" strokeWidth={2} opacity={0.85} />
                  {(() => {
                    const at = proj.project(BJ_CENTER.lon + ring.radiusKm / (111.2 * Math.cos((BJ_CENTER.lat * Math.PI) / 180)), BJ_CENTER.lat);
                    return at ? (
                      <text x={at[0] + 4} y={at[1] + 3} fontSize="9.5" fill="#4878a8" className="cn8-label">
                        {ring.name}
                      </text>
                    ) : null;
                  })()}
                </g>
              ))
            : null}
          {step === 2
            ? BJ_MODERN.map((item) => (
                <DotLabel
                  key={item.name}
                  at={proj.project(item.lon, item.lat)}
                  label={item.name}
                  color={RED}
                  r={4}
                  fontSize={10}
                />
              ))
            : null}
        </RegionMapFrame>
      )}

      {step === 0 ? (
        <Panel title="地形与水系">
          <div className="cn8b-split">
            {BJ_TERRAIN.map((item) => (
              <div className="cn8-panel" key={item.name}>
                <h5>{item.name}</h5>
                <p className="cn8-note">{item.note}</p>
              </div>
            ))}
          </div>
          <p className="cn8b-hint">
            五大水系：{BJ_RIVERS.map((river) => river.name).join('、')}；京密引水渠把密云水库的水绕过西北山地引入城区。
          </p>
        </Panel>
      ) : null}

      {step === 1 ? (
        <Panel title="北京缺水（教材表 7.2 口径，示意）">
          <div className="cn8b-rows">
            {BJ_WATER_ROWS.map((row) => (
              <div className="cn8b-row" key={row.item}>
                <span>{row.item}</span>
                <span>
                  <b>{row.value}</b>
                </span>
                <span>{row.compare}</span>
              </div>
            ))}
          </div>
          <MiniBars
            items={[
              { label: '北京人均', value: 100, color: '#b23a38' },
              { label: '全国人均', value: 2100, color: '#2b67a3' },
            ]}
            max={2200}
            unit=" m³"
          />
          <p className="cn8b-hint">当前措施：{policy.name}——{policy.text}</p>
        </Panel>
      ) : null}

      {step === 2 ? (
        <Panel title="首都的四大职能">
          <div className="cn8b-split">
            {BJ_FUNCTIONS.map((item) => (
              <div className="cn8-panel" key={item.key}>
                <h5>{item.name}</h5>
                <p className="cn8-note">{item.text}</p>
              </div>
            ))}
          </div>
          <p className="cn8b-hint">{BJ_MODERN.map((item) => `${item.name}：${item.note}`).join('；')}。</p>
        </Panel>
      ) : null}

      {step === 3 ? (
        <Panel title={`${current.name} · ${current.era}`}>
          <div className="cn8-kv">
            <b>位置</b>
            <span>
              距中轴线北端 {current.kmFromNorth.toFixed(1)} 千米（{current.lon.toFixed(3)}°E，{current.lat.toFixed(3)}°N）
            </span>
            <b>用途</b>
            <span>{current.use}</span>
            <b>里程</b>
            <span>
              已走 {(extra.axisProgress * BJ_AXIS_LENGTH_KM).toFixed(1)} / {BJ_AXIS_LENGTH_KM} 千米
            </span>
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
        thinkExtra="北京中轴线 2024 年列入《世界遗产名录》：它体现了我国古代「择中立宫」的城市规划思想，也是北京历史文化名城的核心。"
      >
        <ControlSection title="视角" note="与 3D 剧场同步">
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={state.view}
            onSelect={(key) => {
              rt.setView(key);
              patch({ sceneMode: key === 'terrain' ? 'terrain' : key });
            }}
          />
        </ControlSection>

        {step === 1 ? (
          <ControlSection title="缓解缺水的措施" note="外调水 + 再生水 + 节水">
            <PresetPills
              items={BJ_WATER_POLICY.map((item) => ({ key: item.key, label: item.name }))}
              active={extra.waterPolicy}
              onSelect={(key) => patch({ waterPolicy: key as WaterPolicyKey })}
            />
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <ControlSection title="路网图层" note="环 + 放射">
            <ToggleSwitch
              checked={extra.ringRoadLayer}
              onChange={(checked) => patch({ ringRoadLayer: checked })}
              label="显示环路与放射路网"
              hint="二环到六环一圈套一圈"
            />
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <>
            <ControlSection title="沿中轴线走" note="北 → 南 7.8 千米">
              <TickSlider
                label="行走进度"
                value={Math.round(extra.axisProgress * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                onChange={(value) => {
                  const progress = value / 100;
                  patch({ axisProgress: progress, selectedLandmark: axisLandmarkAt(progress).key });
                }}
              />
              <div className="cn8-tools">
                <button type="button" className="cn8-btn" onClick={() => rt.engine.togglePlay?.()}>
                  {state.play ? '暂停' : '自动走一遍'}
                </button>
              </div>
            </ControlSection>
            <ControlSection title="点读地标" note="点图上的建筑也能选">
              <div className="cn8-tools">
                {BJ_AXIS_LANDMARKS.map((landmark) => (
                  <button
                    key={landmark.key}
                    type="button"
                    className={`cn8-btn${landmark.key === current.key ? ' on' : ''}`}
                    onClick={() =>
                      patch({ selectedLandmark: landmark.key, axisProgress: landmark.kmFromNorth / BJ_AXIS_LENGTH_KM })
                    }
                  >
                    {landmark.name}
                  </button>
                ))}
              </div>
              <ToggleSwitch
                checked={extra.ringRoadLayer}
                onChange={(checked) => patch({ ringRoadLayer: checked })}
                label="显示二环"
                hint="旧城凸字形格局外侧"
              />
            </ControlSection>
          </>
        ) : null}

        <div className="n-readouts">
          <Readout label="中轴线" value={(extra.axisProgress * BJ_AXIS_LENGTH_KM).toFixed(1)} unit="km" tone="amber" />
          <Readout label="地标" value={current.name} tone="red" />
          <Readout label="场景" value={inCity ? '旧城' : '地形'} tone="blue" />
          <Readout label="环路" value={extra.ringRoadLayer ? '显示' : '隐藏'} tone="green" />
        </div>
      </NotesBody>
    </>
  );

  return <ChinaLabShell rt={rt} stage={stage} notes={notes} />;
}
