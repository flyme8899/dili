/**
 * `/northwest` 西北地区 · 从东到西越来越干（八年级下册 · 西北地区）
 *
 * 4 个知识点步骤：
 *  1. 干旱的西北：三山夹两盆、内流河与外流河；
 *  2. 雨云西移：推动一朵雨云自东向西，降水递减、植被由草原变成荒漠，酒泉卫星发射中心；
 *  3. 牧区与灌溉农业：温带草原 / 山地牧场，河套、宁夏、河西走廊与新疆绿洲；
 *  4. 坎儿井：竖井 → 暗渠 → 明渠 → 涝坝，减少高温蒸发。
 *
 * 3D 联动字段（与 src/scenes3d/8b/northwest.ts 完全一致）：
 *  sceneMode（nwMap / karez / karezCut）、cloudLon（78..118）、
 *  karezFlow（0.1..1.5）、agriRegion（hetao / ningxia / hexi / xinjiang）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import { CHINA_MAIN } from '@/data/geo/chinaBase';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  B8MapWrap,
  B8Stage,
  BarList,
  ChinaLabShell,
  ChinaNotesTail,
  HintLine,
  KeyValue,
  LocalMap,
  MapLegend,
  MapReadout,
  Panel,
  ThinkBlock,
  mergeBridge,
  useB8Styles,
  useChinaLab,
  usePlayLoop,
} from './_china8bSharedB';
import {
  KAREZ,
  NW_AGRI,
  NW_AGRI_BY_KEY,
  NW_BASINS,
  NW_BOUNDS,
  NW_CITIES,
  NW_JIUQUAN,
  NW_KNOWLEDGE,
  NW_PASTURES,
  NW_RANGES,
  NW_REGION_RING,
  NW_RIVERS,
  NW_VEG_BANDS,
  TAKLAMAKAN,
  nwRainMm,
  nwVegBand,
  nwVegetationColor,
  type LonLat,
  type NwAgriKey,
} from '@/data/geo/chinaRegionsSouthNW';

const page = pageBySlug.get('northwest')!;

const STEPS = ['干旱的西北', '雨云西移', '牧区与灌溉农业', '坎儿井'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['nwMap', '西北地形', '地图'],
  ['karez', '坎儿井沙盘', '坎儿井'],
  ['karezCut', '坎儿井剖切', '剖切'],
];

const MODES = ['nwMap', 'karez', 'karezCut'] as const;
type NwMode = (typeof MODES)[number];

const AGRI_KEYS: readonly NwAgriKey[] = ['hetao', 'ningxia', 'hexi', 'xinjiang'];

/** 雨云经度范围：西端要能推到塔里木盆地（荒漠），东端到大兴安岭西侧（森林草原） */
const CLOUD_LON_MIN = 78;
const CLOUD_LON_MAX = 118;
const CLOUD_LON_DEF = 115;

/** 降水阈值与植被带同步：森林草原 / 温带草原下雨，荒漠草原零星，荒漠无雨 */
const rainDrops = (rain: number): number => (rain >= 380 ? 5 : rain >= 220 ? 4 : rain >= 110 ? 2 : 0);

// ── 地名标注避让（1000×520 画框内逐一核对，互不压字） ──
const DESERT_LABEL: readonly [number, number] = [83.2, 38.35];
const RANGE_LABEL: Readonly<
  Record<string, { readonly at: readonly [number, number]; readonly anchor: 'start' | 'middle' | 'end' }>
> = {
  qilian: { at: [95.2, 39.5], anchor: 'end' },
  yinshan: { at: [106.4, 41.75], anchor: 'end' },
  dxal: { at: [119.6, 47.0], anchor: 'end' },
};
const RIVER_LABEL_AT: Readonly<Record<string, readonly [number, number]>> = { yellow: [107.0, 40.5] };
const BASIN_LABEL: Readonly<Record<string, readonly [number, number]>> = {
  junggar: [87.9, 44.55],
  tarim: [84.2, 39.45],
  hexi: [102.4, 39.9],
  ningxia: [106.6, 37.55],
  hetao: [108.9, 41.55],
};
/** 步骤 2 里这三个盆地由「灌溉农业区」标注接管，避免同名压字 */
const AGRI_BASIN_IDS: ReadonlySet<string> = new Set(['hetao', 'ningxia', 'hexi']);

const MAP_W = 1000;
const MAP_H = 520;

interface NwExtra extends Record<string, unknown> {
  sceneMode: NwMode;
  cloudLon: number;
  karezFlow: number;
  agriRegion: NwAgriKey;
}

const INITIAL_EXTRA: NwExtra = {
  sceneMode: 'nwMap',
  cloudLon: 115,
  karezFlow: KAREZ.flowRange.def,
  agriRegion: 'hexi',
};

const STEP_DEFAULTS: Record<number, Partial<NwExtra>> = {
  0: { sceneMode: 'nwMap', cloudLon: 115 },
  1: { sceneMode: 'nwMap', cloudLon: 115 },
  2: { sceneMode: 'nwMap', agriRegion: 'hexi' },
  3: { sceneMode: 'karez', karezFlow: KAREZ.flowRange.def },
};

const STEP_VIEWS: Record<number, string> = { 0: 'nwMap', 1: 'nwMap', 2: 'nwMap', 3: 'karez' };

const STEP_LEADS = [
  '西北地区深居内陆、距海遥远：阿尔泰山、天山、昆仑山夹着准噶尔和塔里木两大盆地，干旱是主要自然特征。',
  '把一朵雨云从东往西推：越往西降水越少，草原慢慢变成荒漠草原，再变成荒漠。',
  '东部是温带草原牧场，西部山麓靠河水、冰雪融水和地下水发展灌溉农业。',
  '坎儿井用地下暗渠输水，减少高温蒸发：竖井 → 暗渠 → 明渠 → 涝坝。',
];

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['内流河', '#c06f17', 'line'],
    ['外流河', '#2b67a3', 'line'],
    ['山脉', '#7a5a3a', 'line'],
  ],
  1: [
    ['森林草原', '#4f8a42', 'fill'],
    ['温带草原', '#8aaa52', 'fill'],
    ['荒漠草原', '#c4b068', 'fill'],
    ['荒漠 · 戈壁', '#d8bc8a', 'fill'],
  ],
  2: [
    ['灌溉农业区', '#6f9a4a', 'dot'],
    ['牧场', '#8aaa52', 'fill'],
    ['河流', '#4a9ac8', 'line'],
  ],
  3: [
    ['地下暗渠', '#4ac0ff', 'line'],
    ['竖井', '#6a5a48', 'line'],
    ['绿洲', '#5a8a42', 'fill'],
  ],
};

function readExtra(state: LabEngineState): NwExtra {
  const mode = MODES.includes(state.sceneMode as NwMode) ? (state.sceneMode as NwMode) : 'nwMap';
  const agri = AGRI_KEYS.includes(state.agriRegion as NwAgriKey) ? (state.agriRegion as NwAgriKey) : 'hexi';
  return {
    sceneMode: mode,
    cloudLon:
      typeof state.cloudLon === 'number' && Number.isFinite(state.cloudLon)
        ? Math.max(CLOUD_LON_MIN, Math.min(CLOUD_LON_MAX, state.cloudLon))
        : CLOUD_LON_DEF,
    karezFlow:
      typeof state.karezFlow === 'number'
        ? Math.max(KAREZ.flowRange.min, Math.min(KAREZ.flowRange.max, state.karezFlow))
        : KAREZ.flowRange.def,
    agriRegion: agri,
  };
}

/** 坎儿井剖面（示意） */
function KarezDiagram({ flow }: { flow: number }) {
  useB8Styles();
  const shafts = Array.from({ length: KAREZ.shafts }, (_, i) => 120 + i * 62);
  return (
    <svg viewBox="0 0 660 260" role="img" aria-label="坎儿井剖面">
      <rect x={0} y={0} width={660} height={260} fill="#f3ead7" />
      {/* 地表：自左向右倾斜 */}
      <path d="M0,70 L140,84 L560,150 L660,158 L660,260 L0,260 Z" fill="#b8a890" />
      {/* 冰雪 */}
      <path d="M0,70 L60,30 L110,62 L140,84 L0,84 Z" fill="#eef2f8" stroke="#2f261e" strokeWidth={0.8} />
      <text x={12} y={24} fontSize="11" fill="#2f261e">天山冰雪</text>
      {/* 砾石透水层 */}
      <path d="M0,84 L140,96 L560,162 L560,192 L140,140 L0,128 Z" fill="#c8b8a0" opacity={0.9} />
      <text x={14} y={116} fontSize="10.5" fill="#2f261e">砾石透水层</text>
      {/* 粘土隔水层 */}
      <path d="M0,128 L140,140 L560,192 L560,214 L140,168 L0,156 Z" fill="#8a7868" opacity={0.85} />
      <text x={14} y={152} fontSize="10.5" fill="#fffdf6">粘土隔水层</text>
      {/* 暗渠 */}
      <path d="M110,152 L560,206" stroke="#2a5068" strokeWidth={9} fill="none" />
      <path d="M110,152 L560,206" className="cnb-flow" stroke="#4ac0ff" strokeWidth={4} fill="none" strokeDasharray="12 10" />
      {/* 竖井 */}
      {shafts.map((x) => (
        <g key={x}>
          <line x1={x} x2={x} y1={84 + ((x - 140) / 420) * 66} y2={152 + ((x - 110) / 450) * 54} stroke="#6a5a48" strokeWidth={4} />
          <path d={`M${x - 9},${84 + ((x - 140) / 420) * 66} q9,-8 18,0`} fill="none" stroke="#6a5a48" strokeWidth={2.5} />
        </g>
      ))}
      <text x={250} y={70} fontSize="11" fill="#2f261e">竖井（通风 · 掏挖）</text>
      {/* 明渠 */}
      <path d="M560,206 L620,206" stroke="#5ab0e0" strokeWidth={7} fill="none" />
      <text x={566} y={196} fontSize="10.5" fill="#2b67a3">明渠</text>
      {/* 涝坝 */}
      <ellipse cx={630} cy={206} rx={26} ry={10} fill="#4a8aaa" opacity={0.8} />
      <text x={618} y={232} fontSize="10.5" fill="#2b67a3">涝坝</text>
      {/* 葡萄园 */}
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <line x1={590 + i * 14} x2={590 + i * 14} y1={150} y2={132} stroke="#5a8a42" strokeWidth={2.4} />
          <circle cx={590 + i * 14} cy={130} r={4.5} fill="#5a8a42" />
        </g>
      ))}
      <text x={584} y={122} fontSize="10.5" fill="#3d7a4f">葡萄园绿洲</text>
      <text x={10} y={250} fontSize="11" fill="#2f261e">
        暗渠流量 {flow.toFixed(2)}（{flow >= 1 ? '丰水' : flow >= 0.5 ? '平水' : '枯水'}）
      </text>
    </svg>
  );
}

export default function NorthwestLab() {
  const read = useCallback((state: LabEngineState) => readExtra(state), []);
  const { state, engine, engineApi, extra, patch, reset, paused2d } = useChinaLab<NwExtra>({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL_EXTRA,
    stepDefaults: STEP_DEFAULTS,
    stepViews: STEP_VIEWS,
    read,
  });

  const [playing, setPlaying] = useState(false);
  const accRef = useRef(0);
  const dirRef = useRef(-1);
  const setPlayRef = useRef(engineApi.setPlay);
  setPlayRef.current = engineApi.setPlay;
  useEffect(() => {
    setPlayRef.current(playing);
  }, [playing]);

  const cloudLon = extra.cloudLon;
  const rain = nwRainMm(cloudLon);
  const band = nwVegBand(cloudLon);
  const agri = NW_AGRI_BY_KEY.get(extra.agriRegion) ?? NW_AGRI[2];
  const flow = extra.karezFlow;

  usePlayLoop(playing, (dt) => {
    accRef.current += dt;
    if (state.step === 1) {
      let next = cloudLon + dirRef.current * dt * 4;
      if (next <= CLOUD_LON_MIN) {
        next = CLOUD_LON_MIN;
        dirRef.current = 1;
      } else if (next >= CLOUD_LON_MAX) {
        next = CLOUD_LON_MAX;
        dirRef.current = -1;
      }
      patch({ cloudLon: Math.round(next * 10) / 10 });
      return;
    }
    if (state.step === 3) {
      let next = flow + dirRef.current * dt * 0.35;
      if (next >= KAREZ.flowRange.max) {
        next = KAREZ.flowRange.max;
        dirRef.current = -1;
      } else if (next <= KAREZ.flowRange.min) {
        next = KAREZ.flowRange.min;
        dirRef.current = 1;
      }
      patch({ karezFlow: Math.round(next * 100) / 100 });
      return;
    }
    if (accRef.current >= 1.4) {
      accRef.current = 0;
      const index = AGRI_KEYS.indexOf(extra.agriRegion);
      patch({ agriRegion: AGRI_KEYS[(index + 1) % AGRI_KEYS.length] });
    }
  });

  const togglePlay = useCallback(() => setPlaying((value) => !value), []);
  useEffect(() => {
    const onPlay = () => togglePlay();
    window.addEventListener('lab-play', onPlay);
    return () => window.removeEventListener('lab-play', onPlay);
  }, [togglePlay]);

  const setMode = useCallback(
    (mode: string) => {
      patch({ sceneMode: mode as NwMode });
      engineApi.setView(mode);
    },
    [engineApi, patch],
  );

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(
    () =>
      mergeBridge(engine, {
        pickAt3d(xOrLon, zOrLat) {
          const isWorld = Math.abs(xOrLon) <= 14 && Math.abs(zOrLat) <= 11;
          const lon = isWorld ? 73 + ((xOrLon / 28) + 0.5) * 62 : xOrLon;
          patch({ cloudLon: Math.max(CLOUD_LON_MIN, Math.min(CLOUD_LON_MAX, lon)) });
        },
      }),
    [engine, patch],
  );

  const landRings = useMemo<readonly (readonly LonLat[])[]>(() => [CHINA_MAIN], []);

  /** 植被带竖条（按经度着色，裁切到西北地区范围内） */
  const vegStrips = useMemo(() => {
    const strips: { lon: number; color: string }[] = [];
    for (let lon = NW_BOUNDS.lon0; lon < NW_BOUNDS.lon1; lon += 1) {
      strips.push({ lon, color: nwVegetationColor(lon + 0.5) });
    }
    return strips;
  }, []);

  const stage = (
    <B8Stage>
      {extra.sceneMode === 'nwMap' ? (
        <B8MapWrap
          legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
          readout={
            <MapReadout
              title={state.step === 1 ? '雨云' : state.step === 2 ? '灌溉农业' : '西北地区'}
              value={state.step === 1 ? `${Math.round(rain)} mm` : state.step === 2 ? agri.name : '干旱'}
              sub={
                state.step === 1
                  ? `${cloudLon.toFixed(1)}°E · ${band.name}`
                  : state.step === 2
                    ? `${agri.water} · ${agri.crops}`
                    : '深居内陆，距海遥远'
              }
            />
          }
        >
          <LocalMap bounds={NW_BOUNDS} width={MAP_W} height={MAP_H} land={landRings} graticuleStep={10} paused={paused2d} ariaLabel="西北地区地图">
            {({ proj, clipId }) => (
              <g clipPath={`url(#${clipId})`}>
                <defs>
                  <clipPath id="cnb-nw-region">
                    <path d={`M${NW_REGION_RING.map(([lon, lat]) => `${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' L')} Z`} />
                  </clipPath>
                </defs>
                <path
                  d={`M${NW_REGION_RING.map(([lon, lat]) => `${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' L')} Z`}
                  fill="#f6e9c8"
                  fillOpacity={0.75}
                  stroke="#b23a38"
                  strokeWidth={1.2}
                  strokeDasharray="6 4"
                />
                {state.step === 1 ? (
                  <g clipPath="url(#cnb-nw-region)">
                    {vegStrips.map((strip) => (
                      <rect
                        key={strip.lon}
                        x={proj.x(strip.lon)}
                        y={0}
                        width={proj.x(strip.lon + 1) - proj.x(strip.lon) + 0.5}
                        height={proj.h}
                        fill={strip.color}
                        opacity={0.55}
                      />
                    ))}
                  </g>
                ) : null}
                {/* 沙漠 */}
                <path
                  d={`M${TAKLAMAKAN.map(([lon, lat]) => `${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' L')} Z`}
                  fill="#e6cf9a"
                  fillOpacity={0.7}
                  stroke="#c8a060"
                  strokeWidth={0.8}
                />
                <text className="cnb-note" x={proj.x(DESERT_LABEL[0])} y={proj.y(DESERT_LABEL[1])}>塔克拉玛干沙漠</text>
                {/* 山脉 */}
                {NW_RANGES.map((range) => {
                  const label = RANGE_LABEL[range.id];
                  const at = label ? label.at : range.pts[0];
                  return (
                    <g key={range.id}>
                      <path
                        className="cnb-range"
                        d={range.pts.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' ')}
                        stroke={range.color}
                        strokeWidth={4}
                      />
                      <text
                        className="cnb-note"
                        x={proj.x(at[0])}
                        y={proj.y(at[1]) - (label ? 0 : 6)}
                        textAnchor={label ? label.anchor : 'start'}
                      >
                        {range.name}
                      </text>
                    </g>
                  );
                })}
                {/* 河流 */}
                {NW_RIVERS.map((river) => {
                  const at = RIVER_LABEL_AT[river.id] ?? river.pts[0];
                  return (
                    <g key={river.id}>
                      <path
                        d={river.pts.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' ')}
                        fill="none"
                        stroke={river.inner ? '#c06f17' : '#2b67a3'}
                        strokeWidth={2.2}
                        strokeLinecap="round"
                      />
                      <text className="cnb-note" x={proj.x(at[0])} y={proj.y(at[1]) + 12}>
                        {river.name}
                      </text>
                    </g>
                  );
                })}
                {/* 盆地与高原 */}
                {NW_BASINS.map((basin) => {
                  if (state.step === 2 && AGRI_BASIN_IDS.has(basin.id)) return null;
                  const at = BASIN_LABEL[basin.id] ?? [basin.lon, basin.lat];
                  return (
                    <text key={basin.id} className="cnb-hand" x={proj.x(at[0])} y={proj.y(at[1])} textAnchor="middle">
                      {basin.name}
                    </text>
                  );
                })}
                {/* 城市（步骤 2 改看灌溉农业区，只留点位不写城名，避免压字） */}
                {NW_CITIES.map((city) => (
                  <g key={city.id}>
                    <circle className="cnb-city" cx={proj.x(city.lon)} cy={proj.y(city.lat)} r={2.4} />
                    {state.step === 2 ? null : (
                      <text className="cnb-note" x={proj.x(city.lon) + 5} y={proj.y(city.lat) + 3}>
                        {city.name}
                      </text>
                    )}
                  </g>
                ))}
                {/* 酒泉发射中心 */}
                <g>
                  <rect x={proj.x(NW_JIUQUAN.lon) - 4} y={proj.y(NW_JIUQUAN.lat) - 12} width={8} height={12} fill="#d0d8e0" stroke="#ff6a3a" strokeWidth={1.2} />
                  <text className="cnb-city-label" x={proj.x(NW_JIUQUAN.lon) + 8} y={proj.y(NW_JIUQUAN.lat) - 2}>
                    {NW_JIUQUAN.name}
                  </text>
                </g>
                {/* 灌溉农业区 */}
                {state.step === 2
                  ? NW_AGRI.map((item) => {
                      const on = item.key === extra.agriRegion;
                      return (
                        <g key={item.key} onClick={() => patch({ agriRegion: item.key })} style={{ cursor: 'pointer' }}>
                          <circle cx={proj.x(item.lon)} cy={proj.y(item.lat)} r={on ? 9 : 6} fill={on ? '#6f9a4a' : '#cfe0b8'} stroke="#2f261e" strokeWidth={1.2} />
                          <text className="cnb-city-label" x={proj.x(item.lon)} y={proj.y(item.lat) - 12} textAnchor="middle" fontWeight={on ? 600 : 400}>
                            {item.name}
                          </text>
                        </g>
                      );
                    })
                  : null}
                {/* 雨云 */}
                {state.step === 1 ? (
                  <g transform={`translate(${proj.x(cloudLon)},${proj.y(42)})`}>
                    <ellipse cx={0} cy={0} rx={22} ry={12} fill="#e8eef4" stroke="#6f6150" strokeWidth={0.8} />
                    <ellipse cx={-14} cy={4} rx={14} ry={9} fill="#e8eef4" />
                    <ellipse cx={14} cy={4} rx={14} ry={9} fill="#e8eef4" />
                    {rainDrops(rain) > 0
                      ? Array.from({ length: rainDrops(rain) }, (_, i) => {
                          const x = -((rainDrops(rain) - 1) * 8) / 2 + i * 8;
                          return <line key={i} x1={x} x2={x - 2} y1={14} y2={26} stroke="#88b8e0" strokeWidth={1.6} />;
                        })
                      : null}
                    <text className="cnb-city-label" x={0} y={-18} textAnchor="middle">
                      约 {Math.round(rain)} mm
                    </text>
                  </g>
                ) : null}
              </g>
            )}
          </LocalMap>
        </B8MapWrap>
      ) : (
        <B8MapWrap
          legend={<MapLegend items={LEGENDS[3]} />}
          readout={<MapReadout title="坎儿井" value={`流量 ${flow.toFixed(2)}`} sub="暗渠在地下，减少蒸发" />}
        >
          <div style={{ width: '100%' }}>
            <KarezDiagram flow={flow} />
          </div>
        </B8MapWrap>
      )}

      {extra.sceneMode === 'nwMap' && state.step === 0 ? (
        <div className="cnb-grid2">
          <Panel title="三山夹两盆">
            <KeyValue items={NW_BASINS.map((basin) => [basin.name, basin.note])} />
          </Panel>
          <Panel title="内流河与外流河">
            <KeyValue items={NW_RIVERS.map((river) => [river.name, `${river.inner ? '内流河' : '外流河'}：${river.note}`])} />
            <HintLine>{NW_KNOWLEDGE[0].text}</HintLine>
          </Panel>
        </div>
      ) : null}

      {extra.sceneMode === 'nwMap' && state.step === 1 ? (
        <div className="cnb-grid2">
          <Panel title="自东向西：草原 → 荒漠草原 → 荒漠">
            <BarList
              items={NW_VEG_BANDS.map((item) => ({
                label: item.name,
                value: Math.round(nwRainMm(item.minRain >= 380 ? 112 : item.minRain >= 220 ? 105 : item.minRain >= 110 ? 98 : 88)),
                color: item.color,
              }))}
              max={520}
              unit=" mm"
            />
            <HintLine>
              {cloudLon.toFixed(1)}°E 年降水量约 {Math.round(rain)} mm → {band.name}：{band.note}
            </HintLine>
          </Panel>
          <Panel title="酒泉卫星发射中心">
            <KeyValue
              items={[
                ['位置', `${NW_JIUQUAN.lon}°E，${NW_JIUQUAN.lat}°N`],
                ['选址', NW_JIUQUAN.note],
              ]}
            />
          </Panel>
        </div>
      ) : null}

      {extra.sceneMode === 'nwMap' && state.step === 2 ? (
        <div className="cnb-grid2">
          <Panel title={`${agri.name} · 灌溉农业`}>
            <KeyValue
              items={[
                ['水源', agri.water],
                ['作物', agri.crops],
                ['特点', agri.note],
              ]}
            />
            <BarList
              items={NW_AGRI.map((item) => ({
                label: item.name,
                value: item.key === extra.agriRegion ? 3 : 1,
                color: item.key === extra.agriRegion ? '#6f9a4a' : '#d8c8a8',
              }))}
              max={3}
              unit=" 档"
            />
          </Panel>
          <Panel title="牧场与畜种">
            <KeyValue items={NW_PASTURES.map((item) => [item.name, `${item.kind}：${item.animals}。${item.note}`])} />
          </Panel>
        </div>
      ) : null}

      {extra.sceneMode !== 'nwMap' ? (
        <div className="cnb-grid2">
          <Panel title="坎儿井四部分">
            <KeyValue items={KAREZ.parts.map((part) => [part.name, part.note])} />
          </Panel>
          <Panel title="为什么用暗渠">
            <BarList
              items={[
                { label: '明渠蒸发', value: KAREZ.evaporation.open, color: '#c06f17' },
                { label: '暗渠蒸发', value: KAREZ.evaporation.dark, color: '#4ac0ff' },
              ]}
              max={100}
              unit="%"
            />
            <HintLine>{KAREZ.evaporation.note}</HintLine>
            <HintLine>{KAREZ.note}</HintLine>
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
        <ControlSection title="场景" note="与 3D 剧场同步切换">
          <PresetPills
            items={[
              { key: 'nwMap', label: '西北地形' },
              { key: 'karez', label: '坎儿井' },
              { key: 'karezCut', label: '剖切' },
            ]}
            active={extra.sceneMode}
            onSelect={setMode}
          />
        </ControlSection>

        <ControlSection title="雨云位置" note="cloudLon 78–118°E">
          <TickSlider
            label="雨云经度"
            value={Math.round(cloudLon * 10) / 10}
            min={CLOUD_LON_MIN}
            max={CLOUD_LON_MAX}
            step={0.5}
            unit="°E"
            onChange={(value) => patch({ cloudLon: value })}
          />
          <HintLine>
            约 {Math.round(rain)} mm · {band.name}：{band.note}
          </HintLine>
        </ControlSection>

        <ControlSection title="灌溉农业区" note="点地图或按钮">
          <PresetPills
            items={NW_AGRI.map((item) => ({ key: item.key, label: item.name }))}
            active={extra.agriRegion}
            onSelect={(key) => patch({ agriRegion: key as NwAgriKey })}
          />
          <HintLine>{agri.water}；主要作物：{agri.crops}。</HintLine>
        </ControlSection>

        <ControlSection title="坎儿井流量" note="karezFlow 0.1–1.5">
          <TickSlider
            label="暗渠流量"
            value={Math.round(flow * 100) / 100}
            min={KAREZ.flowRange.min}
            max={KAREZ.flowRange.max}
            step={0.05}
            onChange={(value) => patch({ karezFlow: value })}
          />
        </ControlSection>

        <div className="n-readouts">
          <Readout label="场景" value={extra.sceneMode === 'nwMap' ? '地图' : '坎儿井'} tone="blue" />
          <Readout label="降水" value={Math.round(rain)} unit=" mm" tone="green" />
          <Readout label="植被" value={band.name} tone="amber" />
          <Readout label="流量" value={flow.toFixed(2)} tone="red" />
        </div>

        <ChinaNotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="西北的灌溉农业靠水：河套、宁夏引黄河水，河西走廊与新疆绿洲靠高山冰雪融水和地下水。" />}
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
      zoomTitle="西北地区 · 从东到西越来越干"
    />
  );
}
