/**
 * `/delta` 长江三角洲 · 江南水乡（八年级下册 · 南方地区）
 *
 * 4 个知识点步骤：
 *  1. 江海交汇：长江是“箭”、海岸是“弓”，沿江沿海港口；
 *  2. 水乡河网：太湖、淀山湖、阳澄湖与周庄 / 乌镇 / 苏州园林 / 上海；
 *  3. 撑乌篷船：沿水乡河道穿石拱桥一路划到上海，途中打卡古镇；
 *  4. 上海龙头：1985–2025 城市天际线、同城效应高铁时刻表与安吉余村生态转型。
 *
 * 3D 联动字段（与 src/scenes3d/8b/delta.ts 完全一致）：
 *  sceneMode（deltaMap / waterTown / boatView）、boatProgress（0..1）、
 *  selectedTown（zhouzhuang / wuzhen / suzhou / shanghai）、cityYear（1985..2025）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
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
  bandPath,
  mergeBridge,
  pointAtProgress,
  useB8Styles,
  useChinaLab,
  usePlayLoop,
} from './_china8bSharedB';
import {
  BOAT_BRIDGES,
  BOAT_PATH,
  DELTA_ARROW_BOW,
  DELTA_BOUNDS,
  DELTA_CITIES,
  DELTA_CITY_YEARS,
  DELTA_HSR,
  DELTA_HSR_NOTE,
  DELTA_ISLANDS,
  DELTA_LAKES,
  DELTA_LAND,
  DELTA_PORTS,
  DELTA_TOWNS,
  DELTA_TOWN_BY_KEY,
  YANGTZE_DELTA,
  YUCUN,
  cityYearRow,
  skylineHeight,
  type DeltaTownKey,
  type LonLat,
} from '@/data/geo/chinaRegionsSouthNW';

const page = pageBySlug.get('delta')!;

const STEPS = ['江海交汇', '水乡河网', '乌篷船', '上海龙头'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['deltaMap', '长三角地图', '地图'],
  ['waterTown', '江南水乡', '水乡'],
  ['boatView', '船行视角', '船行'],
];

const MODES = ['deltaMap', 'waterTown', 'boatView'] as const;
type DeltaMode = (typeof MODES)[number];

const TOWN_KEYS: readonly DeltaTownKey[] = ['zhouzhuang', 'wuzhen', 'suzhou', 'shanghai'];

/** 港口标注避让：南京港 / 南通港与城市同名同位，统一下移左置，宁波舟山港贴右框 */
const PORT_LABEL: Record<string, { readonly dx: number; readonly dy: number; readonly anchor: 'start' | 'end' }> = {
  shanghai: { dx: -8, dy: 15, anchor: 'end' },
  nantong: { dx: -8, dy: 15, anchor: 'end' },
  zhangjiagang: { dx: -8, dy: 15, anchor: 'end' },
  nanjing: { dx: -8, dy: 15, anchor: 'end' },
  ningbo: { dx: 8, dy: -8, anchor: 'start' },
};

interface DeltaExtra extends Record<string, unknown> {
  sceneMode: DeltaMode;
  boatProgress: number;
  selectedTown: DeltaTownKey;
  cityYear: number;
}

const INITIAL_EXTRA: DeltaExtra = {
  sceneMode: 'deltaMap',
  boatProgress: 0,
  selectedTown: 'zhouzhuang',
  cityYear: 2025,
};

const STEP_DEFAULTS: Record<number, Partial<DeltaExtra>> = {
  0: { sceneMode: 'deltaMap', selectedTown: 'shanghai' },
  1: { sceneMode: 'deltaMap', selectedTown: 'zhouzhuang' },
  2: { sceneMode: 'waterTown', boatProgress: 0 },
  3: { sceneMode: 'waterTown', cityYear: 2025 },
};

const STEP_VIEWS: Record<number, string> = { 0: 'deltaMap', 1: 'deltaMap', 2: 'waterTown', 3: 'waterTown' };

const STEP_LEADS = [
  '长江像一支箭射向海洋，海岸线像一张弓——江海交汇的区位让长三角兼得“黄金水道”与远洋运输之利。',
  '地势低平、河湖众多：水网密布，城镇依水而建，周庄、乌镇、苏州园林都是典型水乡。',
  '撑一条乌篷船，从周庄出发，穿过一座座石拱桥，一路划到上海。',
  '上海是长三角的龙头：城市越长越高，高铁让“同城效应”成为现实，生态转型让绿水青山变成金山银山。',
];

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['长江（箭）', '#4a9ac8', 'line'],
    ['海岸（弓）', '#6ab0d0', 'line'],
    ['港口', '#b23a38', 'dot'],
  ],
  1: [
    ['水乡古镇', '#c85a40', 'dot'],
    ['湖泊', '#8fc4dc', 'fill'],
    ['河网', '#4a9ac8', 'line'],
  ],
  2: [
    ['航线', '#ffb84a', 'dash'],
    ['乌篷船', '#5a4030', 'dot'],
    ['石拱桥', '#a8a098', 'dot'],
  ],
  3: [
    ['上海天际线', '#8ab0d0', 'fill'],
    ['高铁', '#2b67a3', 'line'],
    ['生态转型', '#3d7a4f', 'fill'],
  ],
};

function readExtra(state: LabEngineState): DeltaExtra {
  const mode = MODES.includes(state.sceneMode as DeltaMode) ? (state.sceneMode as DeltaMode) : 'deltaMap';
  const town = TOWN_KEYS.includes(state.selectedTown as DeltaTownKey) ? (state.selectedTown as DeltaTownKey) : 'zhouzhuang';
  return {
    sceneMode: mode,
    boatProgress: typeof state.boatProgress === 'number' ? Math.max(0, Math.min(1, state.boatProgress)) : 0,
    selectedTown: town,
    cityYear: typeof state.cityYear === 'number' ? Math.max(1985, Math.min(2025, Math.round(state.cityYear))) : 2025,
  };
}

/** 水乡河道剖面：乌篷船沿河道穿桥，右侧是上海天际线 */
function WaterTownDiagram({ progress, year }: { progress: number; year: number }) {
  useB8Styles();
  const W = 640;
  const boatX = 40 + progress * (W - 120);
  const scale = skylineHeight(year);
  // 楼高封顶 + 标注夹逼：2025 年最高楼与「上海 · 年份」标注均不得顶出 viewBox 上缘
  const towerH = (i: number) => Math.min(92, (24 + i * 15) * scale);
  const tallest = Math.max(...[0, 1, 2, 3, 4].map(towerH));
  const labelY = Math.max(-104, -tallest - 8);
  return (
    <svg viewBox="0 0 640 170" role="img" aria-label="江南水乡河道示意">
      <rect x={0} y={0} width={640} height={170} fill="#f3ead7" />
      {/* 河道 */}
      <rect x={0} y={112} width={640} height={34} fill="#4a8a98" />
      <path d="M0,120 L640,120" className="cnb-flow" stroke="#cfeaf4" strokeWidth={2} fill="none" />
      {/* 白墙黛瓦 */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const x = 30 + i * 86;
        return (
          <g key={i}>
            <rect x={x} y={72} width={44} height={40} fill="#f2f0e8" stroke="#2f261e" strokeWidth={0.8} />
            <path d={`M${x - 4},72 L${x + 22},52 L${x + 48},72 Z`} fill="#3a4248" />
            <rect x={x + 16} y={88} width={12} height={14} fill="#8a7a68" />
          </g>
        );
      })}
      {/* 石拱桥 */}
      {BOAT_BRIDGES.map((bridge) => {
        const x = 40 + bridge.at * (W - 120);
        return (
          <g key={bridge.name}>
            <path d={`M${x - 24},112 Q${x},66 ${x + 24},112`} fill="none" stroke="#a8a098" strokeWidth={7} />
            <path d={`M${x - 24},112 Q${x},66 ${x + 24},112`} fill="none" stroke="#2f261e" strokeWidth={0.8} />
            <text x={x} y={58} fontSize="9.5" textAnchor="middle" fill="#2f261e">
              {bridge.name}
            </text>
          </g>
        );
      })}
      {/* 乌篷船 */}
      <g transform={`translate(${boatX},116)`}>
        <path d="M-22,0 L22,0 L16,12 L-16,12 Z" fill="#5a4030" />
        <path d="M-10,0 Q0,-16 10,0 Z" fill="#2a3840" />
        <text x={0} y={30} fontSize="9.5" textAnchor="middle" fill="#fffdf6">
          {Math.round(progress * 100)}%
        </text>
      </g>
      {/* 上海天际线 */}
      <g transform="translate(520,112)">
        {[0, 1, 2, 3, 4].map((i) => {
          const h = towerH(i);
          return <rect key={i} x={i * 20} y={-h} width={14} height={h} fill="#d0dce8" stroke="#2b67a3" strokeWidth={0.7} />;
        })}
        <text x={44} y={labelY} fontSize="10" textAnchor="middle" fill="#2b67a3">
          上海 · {year}
        </text>
      </g>
      <text x={10} y={20} fontSize="12" fill="#2f261e">
        水乡河道：白墙黛瓦 · 石拱桥 · 乌篷船
      </text>
    </svg>
  );
}

export default function DeltaLab() {
  const read = useCallback((state: LabEngineState) => readExtra(state), []);
  const { state, engine, engineApi, extra, patch, reset, paused2d } = useChinaLab<DeltaExtra>({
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
  const boatDir = useRef(1);
  const setPlayRef = useRef(engineApi.setPlay);
  setPlayRef.current = engineApi.setPlay;
  useEffect(() => {
    setPlayRef.current(playing);
  }, [playing]);

  // 3D 剧场切视角时同步 2D 场景模式（否则 2D 舞台与剧场机位脱节）
  useEffect(() => {
    if (MODES.includes(state.view as DeltaMode) && state.view !== extra.sceneMode) {
      patch({ sceneMode: state.view as DeltaMode });
    }
  }, [state.view, extra.sceneMode, patch]);

  const town = DELTA_TOWN_BY_KEY.get(extra.selectedTown) ?? DELTA_TOWNS[0];
  const progress = extra.boatProgress;
  const year = extra.cityYear;
  const yearRow = cityYearRow(year);
  const boat = pointAtProgress(BOAT_PATH, progress);
  const bridgesPassed = BOAT_BRIDGES.filter((b) => progress >= b.at).length;
  /** 面板可见性：步骤或场景模式任一命中即显示（模式切换时 2D 舞台有反应） */
  const showArrowBow = state.step === 0 || (extra.sceneMode === 'deltaMap' && state.step > 1);
  const showTowns = state.step === 1 || (extra.sceneMode === 'waterTown' && state.step !== 1);
  const showBoat = state.step === 2 || (extra.sceneMode === 'boatView' && state.step !== 2);

  usePlayLoop(playing, (dt) => {
    accRef.current += dt;
    if (state.step === 2) {
      // 到上海后原路返回，不再瞬移回周庄
      let next = progress + boatDir.current * dt * 0.12;
      if (next >= 1) {
        next = 1;
        boatDir.current = -1;
      } else if (next <= 0) {
        next = 0;
        boatDir.current = 1;
      }
      patch({ boatProgress: next });
      return;
    }
    if (state.step === 3) {
      if (accRef.current >= 0.35) {
        accRef.current = 0;
        patch({ cityYear: year >= 2025 ? 1985 : year + 5 });
      }
      return;
    }
    if (accRef.current >= 1.2) {
      accRef.current = 0;
      const index = TOWN_KEYS.indexOf(extra.selectedTown);
      patch({ selectedTown: TOWN_KEYS[(index + 1) % TOWN_KEYS.length] });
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
      patch({ sceneMode: mode as DeltaMode });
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
          const lat = isWorld ? 17.5 + (0.5 - zOrLat / 22) * 37 : zOrLat;
          let best: DeltaTownKey = extra.selectedTown;
          let bestDist = Infinity;
          for (const item of DELTA_TOWNS) {
            const d = Math.hypot(item.lon - lon, item.lat - lat);
            if (d < bestDist) {
              bestDist = d;
              best = item.key;
            }
          }
          patch({ selectedTown: best });
        },
      }),
    [engine, extra.selectedTown, patch],
  );

  const landRings = useMemo<readonly (readonly LonLat[])[]>(() => [DELTA_LAND], []);

  const stage = (
    <B8Stage>
      <B8MapWrap
        legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
        readout={
          <MapReadout
            title={state.step === 2 ? '乌篷船' : state.step === 3 ? '上海' : town.name}
            value={state.step === 2 ? `${Math.round(progress * 100)}%` : state.step === 3 ? `${year} 年` : town.name}
            sub={
              state.step === 2
                ? `已穿过 ${bridgesPassed} / ${BOAT_BRIDGES.length} 座桥`
                : state.step === 3
                  ? `GDP 约 ${yearRow.gdpYi} 亿元 · 人口 ${yearRow.popWan} 万`
                  : town.blurb
            }
          />
        }
      >
        <LocalMap bounds={DELTA_BOUNDS} width={1000} height={780} land={landRings} graticuleStep={1} paused={paused2d} ariaLabel="长江三角洲地图">
          {({ proj }) => (
            <>
              {/* 长江 */}
              <path
                className="cnb-river"
                d={bandPath(
                  YANGTZE_DELTA.map((item) => ({ lon: item.pt[0], lat: item.pt[1], halfWidth: item.halfWidth })),
                  proj,
                )}
              />
              {/* 岛屿 */}
              {DELTA_ISLANDS.map((island) => (
                <g key={island.id}>
                  <path className="cnb-land" d={`M${island.ring.map(([lon, lat]) => `${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' L')} Z`} />
                  <text className="cnb-note" x={proj.x(island.ring[0][0])} y={proj.y(island.ring[0][1]) - 4}>
                    {island.name}
                  </text>
                </g>
              ))}
              {/* 湖泊 */}
              {DELTA_LAKES.map((lake) => (
                <g key={lake.id}>
                  <path className="cnb-lake" d={`M${lake.ring.map(([lon, lat]) => `${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' L')} Z`} />
                  <text className="cnb-note" x={proj.x(lake.ring[0][0])} y={proj.y(lake.ring[0][1]) - 4}>
                    {lake.name}
                  </text>
                </g>
              ))}
              {/* 箭与弓 */}
              {showArrowBow ? (
                <>
                  <path
                    d={YANGTZE_DELTA.map((item, i) => `${i === 0 ? 'M' : 'L'}${proj.x(item.pt[0]).toFixed(1)},${proj.y(item.pt[1]).toFixed(1)}`).join(' ')}
                    fill="none"
                    stroke="#b23a38"
                    strokeWidth={2.2}
                    strokeDasharray="9 5"
                  />
                  <path
                    d={[
                      [120.9, 32.7],
                      [121.5, 32.1],
                      [122.2, 31.2],
                      [121.9, 30.2],
                      [121.6, 29.6],
                    ]
                      .map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`)
                      .join(' ')}
                    fill="none"
                    stroke="#2b67a3"
                    strokeWidth={2.4}
                  />
                  <text className="cnb-hand" x={proj.x(119.3)} y={proj.y(32.7)}>长江 = 箭</text>
                  <text className="cnb-hand" x={proj.x(122.0)} y={proj.y(31.9)}>海岸 = 弓</text>
                  {DELTA_PORTS.map((port) => {
                    const place = PORT_LABEL[port.id] ?? { dx: -8, dy: 15, anchor: 'end' as const };
                    return (
                    <g key={port.id}>
                      <rect x={proj.x(port.lon) - 4} y={proj.y(port.lat) - 4} width={8} height={8} fill={port.kind === '海' ? '#2b67a3' : '#b23a38'} stroke="#fffdf6" strokeWidth={1} />
                      <text
                        className="cnb-city-label"
                        x={proj.x(port.lon) + place.dx}
                        y={proj.y(port.lat) + place.dy}
                        textAnchor={place.anchor}
                      >
                        {port.name}
                      </text>
                    </g>
                    );
                  })}
                </>
              ) : null}
              {/* 城市 */}
              {DELTA_CITIES.map((city) => (
                <g key={city.id}>
                  <circle className="cnb-city" cx={proj.x(city.lon)} cy={proj.y(city.lat)} r={2.6} />
                  <text className="cnb-note" x={proj.x(city.lon) + 5} y={proj.y(city.lat) + 3}>
                    {city.name}
                  </text>
                </g>
              ))}
              {/* 水乡古镇 */}
              {DELTA_TOWNS.map((item) => {
                const on = item.key === extra.selectedTown;
                return (
                  <g key={item.key} onClick={() => patch({ selectedTown: item.key })} style={{ cursor: 'pointer' }}>
                    <circle cx={proj.x(item.lon)} cy={proj.y(item.lat)} r={on ? 9 : 6} fill={on ? '#c85a40' : '#ffe8a0'} stroke="#2f261e" strokeWidth={1.2} />
                    <text className="cnb-city-label" x={proj.x(item.lon) + 11} y={proj.y(item.lat) + 4} fontWeight={on ? 600 : 400}>
                      {item.name}
                    </text>
                  </g>
                );
              })}
              {/* 航线与乌篷船 */}
              {state.step >= 1 || extra.sceneMode !== 'deltaMap' ? (
                <>
                  <path
                    d={BOAT_PATH.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' ')}
                    fill="none"
                    stroke="#ffb84a"
                    strokeWidth={2}
                    strokeDasharray="7 5"
                  />
                  {BOAT_BRIDGES.map((b) => {
                    const at = pointAtProgress(BOAT_PATH, b.at);
                    return (
                      <circle key={b.name} cx={proj.x(at.lon)} cy={proj.y(at.lat)} r={3} fill="#a8a098" stroke="#2f261e" strokeWidth={0.8} />
                    );
                  })}
                  <g transform={`translate(${proj.x(boat.lon)},${proj.y(boat.lat)})`}>
                    <circle r={7} fill="#5a4030" stroke="#fffdf6" strokeWidth={1.4} />
                    <text x={0} y={3.5} fontSize="9" textAnchor="middle" fill="#fffdf6">
                      船
                    </text>
                  </g>
                </>
              ) : null}
            </>
          )}
        </LocalMap>
      </B8MapWrap>

      {showArrowBow ? (
        <div className="cnb-grid2">
          <Panel title="箭与弓：江海交汇的区位">
            <KeyValue
              items={[
                ['箭', DELTA_ARROW_BOW.arrow],
                ['弓', DELTA_ARROW_BOW.bow],
                ['区位', DELTA_ARROW_BOW.summary],
              ]}
            />
          </Panel>
          <Panel title="沿江沿海港口（示意）">
            <table className="cnb-table">
              <thead>
                <tr>
                  <th>港口</th>
                  <th>位置</th>
                  <th>特点</th>
                </tr>
              </thead>
              <tbody>
                {DELTA_PORTS.map((port) => (
                  <tr key={port.id}>
                    <td>{port.name}</td>
                    <td>{port.kind === '海' ? '沿海' : '沿江'}</td>
                    <td>{port.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      ) : null}

      {showTowns ? (
        <div className="cnb-grid2">
          <Panel title={`${town.name} · 水乡古镇`}>
            <HintLine>{town.blurb}</HintLine>
            <BarList
              items={DELTA_TOWNS.map((item) => ({
                label: item.name,
                value: item.key === extra.selectedTown ? 3 : 1,
                color: item.key === extra.selectedTown ? '#c85a40' : '#d8c8a8',
              }))}
              max={3}
              unit=" 档"
            />
          </Panel>
          <Panel title="地势低平 · 河网密布">
            <KeyValue
              items={[
                ['地形', '长江三角洲地势低平，河湖众多，水网密布'],
                ['湖泊', DELTA_LAKES.map((lake) => lake.name).join('、')],
                ['城镇', '多依水而建，前街后河，桥相连'],
                ['农业', '“鱼米之乡”：稻米、淡水鱼、桑蚕'],
              ]}
            />
          </Panel>
        </div>
      ) : null}

      {showBoat ? (
        <div className="cnb-grid2">
          <Panel title="乌篷船 · 从周庄到上海">
            <WaterTownDiagram progress={progress} year={year} />
            <HintLine>
              航线：周庄 → 吴江 → 乌镇 → 昆山 → 上海市区（示意）。已穿过 {bridgesPassed} / {BOAT_BRIDGES.length} 座桥。
            </HintLine>
          </Panel>
          <Panel title="沿途打卡">
            <table className="cnb-table">
              <thead>
                <tr>
                  <th>桥</th>
                  <th>进度</th>
                  <th>说明</th>
                </tr>
              </thead>
              <tbody>
                {BOAT_BRIDGES.map((b) => (
                  <tr key={b.name} className={progress >= b.at ? 'on' : undefined}>
                    <td>{b.name}</td>
                    <td className="num">{Math.round(b.at * 100)}%</td>
                    <td>{b.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      ) : null}

      {state.step === 3 ? (
        <div className="cnb-grid2">
          <Panel title={`上海 ${year} 年 · 城市越长越高`}>
            <BarList
              items={DELTA_CITY_YEARS.map((row) => ({
                label: `${row.year} 年`,
                value: row.gdpYi,
                color: row.year === yearRow.year ? '#b23a38' : '#8ab0d0',
              }))}
              max={55000}
              unit=" 亿元"
            />
            <HintLine>{yearRow.note}</HintLine>
          </Panel>
          <Panel title="同城效应 · 高铁时刻表（示意）">
            <table className="cnb-table">
              <thead>
                <tr>
                  <th>线路</th>
                  <th>区间</th>
                  <th>时间</th>
                  <th>通车</th>
                </tr>
              </thead>
              <tbody>
                {DELTA_HSR.map((row) => (
                  <tr key={row.id}>
                    <td>{row.line}</td>
                    <td>
                      {row.from}→{row.to}
                    </td>
                    <td className="num">{row.minutes} 分钟</td>
                    <td className="num">{row.opened}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <HintLine>{DELTA_HSR_NOTE}</HintLine>
          </Panel>
          <Panel title="安吉余村 · 生态转型">
            <BarList
              items={YUCUN.map((row) => ({
                label: `${row.year} 年`,
                value: row.incomeWan,
                color: row.year <= 2005 ? '#b5553c' : '#3d7a4f',
              }))}
              max={650}
              unit=" 万元"
            />
            <HintLine>{YUCUN.find((row) => row.year === 2020)?.note}</HintLine>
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
              { key: 'deltaMap', label: '长三角地图' },
              { key: 'waterTown', label: '江南水乡' },
              { key: 'boatView', label: '船行视角' },
            ]}
            active={extra.sceneMode}
            onSelect={setMode}
          />
        </ControlSection>

        <ControlSection title="水乡古镇" note="点地图或按钮">
          <PresetPills
            items={DELTA_TOWNS.map((item) => ({ key: item.key, label: item.name }))}
            active={extra.selectedTown}
            onSelect={(key) => patch({ selectedTown: key as DeltaTownKey })}
          />
          <HintLine>{town.blurb}</HintLine>
        </ControlSection>

        <ControlSection title="乌篷船进度" note="0 → 1 沿航线到上海">
          <TickSlider
            label="船行进度"
            value={Math.round(progress * 100)}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(value) => patch({ boatProgress: value / 100 })}
          />
        </ControlSection>

        <ControlSection title="上海年份" note="1985–2025 天际线">
          <TickSlider label="年份" value={year} min={1985} max={2025} step={5} unit=" 年" onChange={(value) => patch({ cityYear: value })} />
          <HintLine>{yearRow.note}</HintLine>
        </ControlSection>

        <div className="n-readouts">
          <Readout label="场景" value={extra.sceneMode === 'deltaMap' ? '地图' : extra.sceneMode === 'waterTown' ? '水乡' : '船行'} tone="blue" />
          <Readout label="古镇" value={town.name} tone="red" />
          <Readout label="船行" value={Math.round(progress * 100)} unit="%" tone="amber" />
          <Readout label="上海" value={year} unit=" 年" tone="green" />
        </div>

        <ChinaNotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="河网密布的水乡，桥是交通的节点：桥越多、河道越密，城镇之间的联系越方便。" />}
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
      zoomTitle="长江三角洲 · 江南水乡"
    />
  );
}
