/**
 * `/hkmacao` 香港和澳门 · 特别行政区（八年级下册 · 南方地区）
 *
 * 4 个知识点步骤：
 *  1. 回归祖国：1997 / 1999 回归、“一国两制”、区旗寓意与岭南文化；
 *  2. 珠江口东西：香港（港岛 / 九龙 / 新界 / 大屿山）与澳门（半岛 / 氹仔 / 路环）；
 *  3. 上天入海：香港“上天”建高层、“下海”填海与郊野公园用地平衡（reclaimYear）；
 *  4. 港珠澳大桥：驾车过桥 → 人工岛 → 海底隧道（头顶轮船），粤港澳大湾区联系。
 *
 * 3D 联动字段（与 src/scenes3d/8b/hkmacao.ts 完全一致）：
 *  sceneMode（pearlRiver / victoriaHarbor / bridgeTunnel）、driveProgress（0..1）、
 *  reclaimYear（1985..2025）、showGbaLinks（boolean）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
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
  mergeBridge,
  useB8Styles,
  useChinaLab,
  usePlayLoop,
} from './_china8bSharedB';
import {
  DONGJIANG,
  GBA_CITIES,
  HK_CULTURE,
  HK_LAND_NOTE,
  HK_PARTS,
  HK_RETURN,
  HZMB_FACTS,
  HZMB_PATH,
  MACAO_PARTS,
  PEARL_BOUNDS,
  PEARL_ISLANDS,
  PEARL_LAND,
  hkLandUse,
  hzmbAt,
  hzmbSegment,
  reclaimRow,
  type LonLat,
} from '@/data/geo/chinaRegionsSouthNW';

const page = pageBySlug.get('hkmacao')!;

const STEPS = ['回归祖国', '珠江口东西', '上天入海', '港珠澳大桥'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['pearlRiver', '珠江口沙盘', '珠江口'],
  ['victoriaHarbor', '维多利亚港', '维港'],
  ['bridgeTunnel', '桥隧剖切', '桥隧'],
];

const MODES = ['pearlRiver', 'victoriaHarbor', 'bridgeTunnel'] as const;
type HkMode = (typeof MODES)[number];

/** 港澳组成标注避让：与深圳 / 珠海城市名、大屿山岛名同位，分置左右并错行 */
const PART_LABEL: Record<string, { readonly dx: number; readonly dy: number; readonly anchor: 'start' | 'end' }> = {
  hkisland: { dx: 12, dy: 12, anchor: 'start' },
  kowloon: { dx: 12, dy: -4, anchor: 'start' },
  newterritories: { dx: 12, dy: 4, anchor: 'start' },
  lantau: { dx: -12, dy: 4, anchor: 'end' },
  peninsula: { dx: 12, dy: -4, anchor: 'start' },
  taipa: { dx: 12, dy: 4, anchor: 'start' },
  coloane: { dx: 12, dy: 12, anchor: 'start' },
};

interface HkExtra extends Record<string, unknown> {
  sceneMode: HkMode;
  driveProgress: number;
  reclaimYear: number;
  showGbaLinks: boolean;
}

const INITIAL_EXTRA: HkExtra = {
  sceneMode: 'pearlRiver',
  driveProgress: 0,
  reclaimYear: 2020,
  showGbaLinks: true,
};

const STEP_DEFAULTS: Record<number, Partial<HkExtra>> = {
  0: { sceneMode: 'pearlRiver', showGbaLinks: true },
  1: { sceneMode: 'pearlRiver' },
  2: { sceneMode: 'victoriaHarbor', reclaimYear: 2020 },
  3: { sceneMode: 'bridgeTunnel', driveProgress: 0 },
};

const STEP_VIEWS: Record<number, string> = { 0: 'pearlRiver', 1: 'pearlRiver', 2: 'victoriaHarbor', 3: 'bridgeTunnel' };

const STEP_LEADS = [
  '1997 年 7 月 1 日香港回归、1999 年 12 月 20 日澳门回归，实行“一国两制”，与祖国内地联系密切。',
  '香港在珠江口东侧：香港岛、九龙、新界和离岛；澳门在西侧：澳门半岛、氹仔和路环。',
  '香港人多地狭：既“上天”建高层，又“下海”填海造地，同时保留约四成土地作郊野公园。',
  '港珠澳大桥全长约 55 千米，桥、岛、隧一体：开车过桥，在人工岛钻进海底隧道，头顶有轮船驶过。',
];

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['香港', '#b23a38', 'dot'],
    ['澳门', '#3d7a4f', 'dot'],
    ['大湾区联系', '#ffb84a', 'dash'],
  ],
  1: [
    ['香港组成', '#b23a38', 'fill'],
    ['澳门组成', '#3d7a4f', 'fill'],
    ['东江', '#4a9ac8', 'line'],
  ],
  2: [
    ['郊野公园', '#4a7a42', 'fill'],
    ['填海土地', '#6a92c4', 'fill'],
    ['建筑用地', '#c8b89a', 'fill'],
  ],
  3: [
    ['桥梁', '#e0e6ee', 'line'],
    ['海底隧道', '#7a8a98', 'dash'],
    ['人工岛', '#c8b89a', 'dot'],
  ],
};

function readExtra(state: LabEngineState): HkExtra {
  const mode = MODES.includes(state.sceneMode as HkMode) ? (state.sceneMode as HkMode) : 'pearlRiver';
  return {
    sceneMode: mode,
    driveProgress: typeof state.driveProgress === 'number' ? Math.max(0, Math.min(1, state.driveProgress)) : 0,
    reclaimYear: typeof state.reclaimYear === 'number' ? Math.max(1985, Math.min(2025, Math.round(state.reclaimYear))) : 2020,
    showGbaLinks: state.showGbaLinks !== false,
  };
}

/** 区旗示意（简化图形） */
function Flags() {
  useB8Styles();
  return (
    <div className="cnb-grid2">
      <svg viewBox="0 0 200 130" role="img" aria-label="香港区旗示意">
        <rect x={0} y={0} width={200} height={130} fill="#c8102e" />
        {[0, 1, 2, 3, 4].map((i) => {
          const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
          const cx = 100 + Math.cos(a) * 22;
          const cy = 65 + Math.sin(a) * 22;
          return <ellipse key={i} cx={cx} cy={cy} rx={17} ry={10} fill="#fff" transform={`rotate(${(i * 72) - 90} ${cx} ${cy})`} />;
        })}
        <circle cx={100} cy={65} r={8} fill="#c8102e" />
        <text x={8} y={124} fontSize="10" fill="#fff">香港区旗（示意）</text>
      </svg>
      <svg viewBox="0 0 200 130" role="img" aria-label="澳门区旗示意">
        <rect x={0} y={0} width={200} height={130} fill="#0f7a4a" />
        {[0, 1, 2].map((i) => (
          <ellipse key={i} cx={100 + (i - 1) * 22} cy={58} rx={13} ry={24} fill="#fff" transform={`rotate(${(i - 1) * 24} ${100 + (i - 1) * 22} ${78})`} />
        ))}
        <path d="M40,96 Q100,78 160,96" fill="none" stroke="#fff" strokeWidth={4} />
        <path d="M40,108 Q100,90 160,108" fill="none" stroke="#fff" strokeWidth={3} />
        <text x={8} y={124} fontSize="10" fill="#fff">澳门区旗（示意）</text>
      </svg>
    </div>
  );
}

/** 维多利亚港：太平山 + 填海 + 楼群 */
function HarborDiagram({ year }: { year: number }) {
  useB8Styles();
  const reclaim = Math.max(0, Math.min(1, (year - 1985) / 40));
  const row = reclaimRow(year);
  return (
    <svg viewBox="0 0 640 190" role="img" aria-label="维多利亚港示意">
      <rect x={0} y={0} width={640} height={190} fill="#f3ead7" />
      <path d="M0,150 L0,80 Q60,20 120,80 Q150,110 170,150 Z" fill="#4a7a42" />
      <text x={60} y={40} fontSize="11" fill="#fffdf6" textAnchor="middle">太平山 · 郊野公园</text>
      <rect x={0} y={150} width={640} height={40} fill="#4a8aaa" />
      <rect x={170} y={150} width={60 + reclaim * 150} height={10} fill="#c8b89a" />
      <text x={180} y={146} fontSize="10" fill="#2f261e">填海土地 {row.reclaimedKm2} km²</text>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const h = (26 + (i % 4) * 26) * (0.5 + reclaim * (0.7 + (i % 3) * 0.25));
        return <rect key={i} x={250 + i * 44} y={150 - h} width={26} height={h} fill="#dce4f0" stroke="#2b67a3" strokeWidth={0.7} />;
      })}
      <text x={560} y={26} fontSize="11" textAnchor="end" fill="#2f261e">
        楼宇高度指数 {row.towerIndex.toFixed(2)}
      </text>
      <text x={10} y={182} fontSize="11" fill="#fffdf6">维多利亚港</text>
    </svg>
  );
}

export default function HkmacaoLab() {
  const read = useCallback((state: LabEngineState) => readExtra(state), []);
  const { state, engine, engineApi, extra, patch, reset, paused2d } = useChinaLab<HkExtra>({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL_EXTRA,
    stepDefaults: STEP_DEFAULTS,
    stepViews: STEP_VIEWS,
    read,
  });

  const [playing, setPlaying] = useState(false);
  const [partId, setPartId] = useState<string>('hkisland');
  const accRef = useRef(0);
  const driveDir = useRef(1);
  const setPlayRef = useRef(engineApi.setPlay);
  setPlayRef.current = engineApi.setPlay;
  useEffect(() => {
    setPlayRef.current(playing);
  }, [playing]);

  // 3D 剧场切视角时同步 2D 场景模式
  useEffect(() => {
    if (MODES.includes(state.view as HkMode) && state.view !== extra.sceneMode) {
      patch({ sceneMode: state.view as HkMode });
    }
  }, [state.view, extra.sceneMode, patch]);

  const progress = extra.driveProgress;
  const year = extra.reclaimYear;
  const reclaim = reclaimRow(year);
  const landUse = useMemo(() => hkLandUse(year), [year]);
  const drive = hzmbAt(progress);
  const segment = hzmbSegment(progress);
  const allParts = useMemo(
    () => [
      ...HK_PARTS.map((p) => ({ ...p, side: 'hk' as const })),
      ...MACAO_PARTS.map((p) => ({ ...p, side: 'mo' as const })),
    ],
    [],
  );
  const activePart = allParts.find((p) => p.id === partId) ?? allParts[0];
  /** 面板可见性：步骤或场景模式任一命中即显示（模式切换时 2D 舞台有反应） */
  const showReturn = state.step === 0 || (extra.sceneMode === 'pearlRiver' && state.step > 1);
  const showParts = state.step === 1 || (extra.sceneMode === 'pearlRiver' && state.step > 1);
  const showHarbor = state.step === 2 || (extra.sceneMode === 'victoriaHarbor' && state.step !== 2);
  const showBridge = state.step === 3 || (extra.sceneMode === 'bridgeTunnel' && state.step !== 3);
  const showPartMarks = showParts;

  usePlayLoop(playing, (dt) => {
    accRef.current += dt;
    if (state.step === 3) {
      // 到香港口岸后原路返回，不再瞬移回珠澳口岸
      let next = progress + driveDir.current * dt * 0.14;
      if (next >= 1) {
        next = 1;
        driveDir.current = -1;
      } else if (next <= 0) {
        next = 0;
        driveDir.current = 1;
      }
      patch({ driveProgress: next });
      return;
    }
    if (state.step === 2) {
      if (accRef.current >= 0.4) {
        accRef.current = 0;
        patch({ reclaimYear: year >= 2025 ? 1985 : year + 5 });
      }
      return;
    }
    if (accRef.current >= 1.4) {
      accRef.current = 0;
      const index = allParts.findIndex((p) => p.id === partId);
      setPartId(allParts[(index + 1) % allParts.length].id);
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
      patch({ sceneMode: mode as HkMode });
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
          let best = allParts[0];
          let bestDist = Infinity;
          for (const item of allParts) {
            const d = Math.hypot(item.lon - lon, item.lat - lat);
            if (d < bestDist) {
              bestDist = d;
              best = item;
            }
          }
          setPartId(best.id);
        },
      }),
    [allParts, engine],
  );

  const landRings = useMemo<readonly (readonly LonLat[])[]>(() => [PEARL_LAND], []);

  const stage = (
    <B8Stage>
      <B8MapWrap
        legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
        readout={
          <MapReadout
            title={state.step === 3 ? '港珠澳大桥' : state.step === 2 ? '香港用地' : state.step === 1 ? activePart.name : '港澳'}
            value={
              state.step === 3
                ? `${Math.round(progress * 100)}%`
                : state.step === 2
                  ? `${year} 年`
                  : state.step === 1
                    ? `${activePart.areaKm2} km²`
                    : '一国两制'
            }
            sub={
              state.step === 3
                ? `${drive.node.name} → ${drive.next.name}（${segment === 'tunnel' ? '海底隧道，头顶有轮船' : '桥面'}）`
                : state.step === 2
                  ? `填海 ${reclaim.reclaimedKm2} km² · 人口 ${reclaim.popWan} 万`
                  : state.step === 1
                    ? activePart.note
                    : `${HK_RETURN.hk.date} · ${HK_RETURN.mo.date}`
            }
          />
        }
      >
        <LocalMap bounds={PEARL_BOUNDS} width={1000} height={900} land={landRings} graticuleStep={0.5} paused={paused2d} ariaLabel="珠江口与港澳地图">
          {({ proj }) => (
            <>
              {/* 岛屿 */}
              {PEARL_ISLANDS.map((island) => (
                <g key={island.id}>
                  <path
                    className="cnb-land"
                    d={`M${island.ring.map(([lon, lat]) => `${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' L')} Z`}
                    style={{ fill: island.side === 'hk' ? '#f6d9d0' : '#d8ecd8' }}
                  />
                  {/* 步骤 1 改用「港澳组成」标注；非组成模式下香港岛 / 氹仔岛名与香港 / 澳门城市名同位，留城市名 */}
                  {showPartMarks || island.id === 'hkisland' || island.id === 'taipa' ? null : (
                    <text className="cnb-note" x={proj.x(island.ring[0][0])} y={proj.y(island.ring[0][1]) - 4}>
                      {island.name}
                    </text>
                  )}
                </g>
              ))}
              {/* 东江 */}
              <path
                d={DONGJIANG.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`).join(' ')}
                fill="none"
                stroke="#4a9ac8"
                strokeWidth={5}
                strokeLinecap="round"
              />
              <text className="cnb-note" x={proj.x(114.1)} y={proj.y(23.25)}>东江</text>
              {/* 大湾区联系 */}
              {extra.showGbaLinks ? (
                <>
                  <path
                    d={`M${proj.x(114.05)},${proj.y(22.55)} Q${proj.x(113.8)},${proj.y(22.75)} ${proj.x(113.54)},${proj.y(22.19)}`}
                    fill="none"
                    stroke="#ffb84a"
                    strokeWidth={2.2}
                    strokeDasharray="8 5"
                  />
                  <path
                    d={`M${proj.x(114.17)},${proj.y(22.32)} Q${proj.x(113.9)},${proj.y(22.6)} ${proj.x(113.58)},${proj.y(22.27)}`}
                    fill="none"
                    stroke="#5ab0ff"
                    strokeWidth={2.2}
                    strokeDasharray="8 5"
                  />
                </>
              ) : null}
              {/* 港澳组成 */}
              {showPartMarks
                ? allParts.map((part) => {
                    const on = part.id === partId;
                    const place = PART_LABEL[part.id] ?? { dx: 12, dy: 4, anchor: 'start' as const };
                    return (
                      <g key={part.id} onClick={() => setPartId(part.id)} style={{ cursor: 'pointer' }}>
                        <circle
                          cx={proj.x(part.lon)}
                          cy={proj.y(part.lat)}
                          r={on ? 10 : 6}
                          fill={part.side === 'hk' ? '#b23a38' : '#3d7a4f'}
                          stroke="#fffdf6"
                          strokeWidth={1.4}
                        />
                        <text
                          className="cnb-city-label"
                          x={proj.x(part.lon) + place.dx}
                          y={proj.y(part.lat) + place.dy}
                          textAnchor={place.anchor}
                          fontWeight={on ? 600 : 400}
                        >
                          {part.name}
                        </text>
                      </g>
                    );
                  })
                : null}
              {/* 城市（超出画框的西岸城市贴左框标注，不出框） */}
              {GBA_CITIES.map((city) => {
                const x = proj.x(city.lon);
                const y = proj.y(city.lat);
                if (x < 0) {
                  return (
                    <g key={city.id}>
                      <path d={`M10,${y.toFixed(1)} l-8,-5 l0,10 Z`} fill="#2f261e" />
                      <text className="cnb-note" x={14} y={y + 4}>◀ {city.name}</text>
                    </g>
                  );
                }
                // 港澳组成模式下由「组成」标注，避免「香港」「九龙」「澳门」「澳门半岛」互相压字
                const hidden = showPartMarks && (city.id === 'hongkong' || city.id === 'macao');
                return (
                  <g key={city.id}>
                    <circle className="cnb-city" cx={x} cy={y} r={3} />
                    {hidden ? null : (
                      <text className="cnb-note" x={x + 6} y={y + 3}>
                        {city.name}
                      </text>
                    )}
                  </g>
                );
              })}
              {/* 港珠澳大桥 */}
              <path
                d={HZMB_PATH.map((node, i) => `${i === 0 ? 'M' : 'L'}${proj.x(node.lon).toFixed(1)},${proj.y(node.lat).toFixed(1)}`).join(' ')}
                fill="none"
                stroke="#e0e6ee"
                strokeWidth={5}
                strokeLinecap="round"
              />
              <path
                d={HZMB_PATH.filter((n) => n.p >= 0.71 && n.p <= 0.92)
                  .map((node, i) => `${i === 0 ? 'M' : 'L'}${proj.x(node.lon).toFixed(1)},${proj.y(node.lat).toFixed(1)}`)
                  .join(' ')}
                fill="none"
                stroke="#7a8a98"
                strokeWidth={5}
                strokeDasharray="8 6"
              />
              {HZMB_PATH.map((node) => {
                // 只标当前行车区间两端节点，避免 7 个桥岛隧节点名互相压字
                const near = Math.abs(node.p - progress) <= 0.14 || node.name === drive.node.name || node.name === drive.next.name;
                return (
                <g key={node.name}>
                  <circle
                    cx={proj.x(node.lon)}
                    cy={proj.y(node.lat)}
                    r={node.kind === 'island' || node.kind === 'port' ? 6 : 4}
                    fill={node.kind === 'tunnel' ? '#7a8a98' : node.kind === 'bridge' ? '#e0e6ee' : '#c8b89a'}
                    stroke="#2f261e"
                    strokeWidth={1}
                  />
                  {showBridge && near ? (
                    <text className="cnb-note" x={proj.x(node.lon)} y={proj.y(node.lat) - 9} textAnchor="middle">
                      {node.name}
                    </text>
                  ) : null}
                </g>
                );
              })}
              {/* 汽车与轮船 */}
              <g transform={`translate(${proj.x(drive.lon)},${proj.y(drive.lat)})`}>
                <circle r={7} fill="#ff6a4a" stroke="#fffdf6" strokeWidth={1.4} />
                <text x={0} y={3.5} fontSize="9" textAnchor="middle" fill="#fffdf6">车</text>
              </g>
              {segment === 'tunnel' ? (
                <g transform={`translate(${proj.x(drive.lon)},${proj.y(drive.lat) - 26})`}>
                  <path d="M-14,0 L14,0 L9,7 L-9,7 Z" fill="#d8dce4" stroke="#2f261e" strokeWidth={0.8} />
                  <rect x={-3} y={-8} width={6} height={8} fill="#d8dce4" stroke="#2f261e" strokeWidth={0.8} />
                  <text x={0} y={-12} fontSize="9" textAnchor="middle" fill="#2f261e">轮船</text>
                </g>
              ) : null}
            </>
          )}
        </LocalMap>
      </B8MapWrap>

      {showReturn ? (
        <div className="cnb-grid2">
          <Panel title="回归祖国 · 一国两制">
            <KeyValue
              items={[
                [HK_RETURN.hk.name, `${HK_RETURN.hk.date}回归；${HK_RETURN.hk.note}`],
                [HK_RETURN.mo.name, `${HK_RETURN.mo.date}回归；${HK_RETURN.mo.note}`],
                ['区旗', `${HK_RETURN.hk.flag}；${HK_RETURN.mo.flag}`],
              ]}
            />
            <Flags />
          </Panel>
          <Panel title="岭南文化与城市职能">
            <KeyValue items={HK_CULTURE.map((item) => [item.title, item.text])} />
          </Panel>
        </div>
      ) : null}

      {showParts ? (
        <div className="cnb-grid2">
          <Panel title="香港的组成（示意）">
            <table className="cnb-table">
              <thead>
                <tr>
                  <th>部分</th>
                  <th>面积</th>
                  <th>特点</th>
                </tr>
              </thead>
              <tbody>
                {HK_PARTS.map((part) => (
                  <tr key={part.id} className={part.id === partId ? 'on' : undefined} onClick={() => setPartId(part.id)} style={{ cursor: 'pointer' }}>
                    <td>{part.name}</td>
                    <td className="num">{part.areaKm2} km²</td>
                    <td>{part.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <Panel title="澳门的组成（示意）">
            <table className="cnb-table">
              <thead>
                <tr>
                  <th>部分</th>
                  <th>面积</th>
                  <th>特点</th>
                </tr>
              </thead>
              <tbody>
                {MACAO_PARTS.map((part) => (
                  <tr key={part.id} className={part.id === partId ? 'on' : undefined} onClick={() => setPartId(part.id)} style={{ cursor: 'pointer' }}>
                    <td>{part.name}</td>
                    <td className="num">{part.areaKm2} km²</td>
                    <td>{part.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      ) : null}

      {showHarbor ? (
        <div className="cnb-grid2">
          <Panel title={`香港“上天入海” · ${year} 年`}>
            <HarborDiagram year={year} />
            <HintLine>{reclaim.note}</HintLine>
          </Panel>
          <Panel title="用地平衡（示意占比）">
            <div className="cnb-stack">
              {landUse.map((row) => (
                <i key={row.id} style={{ width: `${row.share}%`, background: row.color }} title={`${row.name} ${row.share}%`} />
              ))}
            </div>
            <BarList items={landUse.map((row) => ({ label: row.name, value: row.share, color: row.color }))} max={45} unit="%" />
            <HintLine>{HK_LAND_NOTE}</HintLine>
          </Panel>
        </div>
      ) : null}

      {showBridge ? (
        <div className="cnb-grid2">
          <Panel title="港珠澳大桥 · 桥岛隧一体">
            <KeyValue items={HZMB_FACTS.map((fact) => [fact.label, fact.value])} />
            <BarList
              items={[
                { label: '桥梁', value: 22.9, color: '#e0e6ee' },
                { label: '海底隧道', value: 6.7, color: '#7a8a98' },
                { label: '人工岛', value: 0.6, color: '#c8b89a' },
              ]}
              max={24}
              unit=" km"
            />
          </Panel>
          <Panel title="行车进度">
            <table className="cnb-table">
              <thead>
                <tr>
                  <th>节点</th>
                  <th>进度</th>
                  <th>说明</th>
                </tr>
              </thead>
              <tbody>
                {HZMB_PATH.map((node) => (
                  <tr key={node.name} className={progress >= node.p && progress < node.p + 0.2 ? 'on' : undefined}>
                    <td>{node.name}</td>
                    <td className="num">{Math.round(node.p * 100)}%</td>
                    <td>{node.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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
              { key: 'pearlRiver', label: '珠江口' },
              { key: 'victoriaHarbor', label: '维多利亚港' },
              { key: 'bridgeTunnel', label: '桥隧剖切' },
            ]}
            active={extra.sceneMode}
            onSelect={setMode}
          />
        </ControlSection>

        <ControlSection title="港澳组成" note="点地图或按钮">
          <PresetPills
            items={allParts.map((part) => ({ key: part.id, label: part.name }))}
            active={partId}
            onSelect={(key) => setPartId(key)}
          />
          <HintLine>{activePart.note}</HintLine>
        </ControlSection>

        <ControlSection title="填海与天际线" note="reclaimYear 1985–2025">
          <TickSlider label="年份" value={year} min={1985} max={2025} step={5} unit=" 年" onChange={(value) => patch({ reclaimYear: value })} />
          <HintLine>{reclaim.note}</HintLine>
        </ControlSection>

        <ControlSection title="港珠澳大桥行车" note="0 → 1 过桥钻隧道">
          <TickSlider
            label="行车进度"
            value={Math.round(progress * 100)}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(value) => patch({ driveProgress: value / 100 })}
          />
          <ToggleSwitch
            checked={extra.showGbaLinks}
            onChange={(checked) => patch({ showGbaLinks: checked })}
            label="粤港澳大湾区联系"
            hint="显示深圳—澳门、香港—珠海的联系弧线"
          />
        </ControlSection>

        <div className="n-readouts">
          <Readout label="场景" value={extra.sceneMode === 'pearlRiver' ? '珠江口' : extra.sceneMode === 'victoriaHarbor' ? '维港' : '桥隧'} tone="blue" />
          <Readout label="部分" value={activePart.name} tone="red" />
          <Readout label="填海" value={reclaim.reclaimedKm2} unit=" km²" tone="amber" />
          <Readout label="行车" value={Math.round(progress * 100)} unit="%" tone="green" />
        </div>

        <ChinaNotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="香港约七成淡水来自东江；港珠澳大桥把香港、珠海、澳门连成“一小时生活圈”。" />}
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
      zoomTitle="香港和澳门 · 特别行政区"
    />
  );
}
