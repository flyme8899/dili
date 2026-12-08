/**
 * `/sanjiang` 中华水塔 · 三江源地区（八年级下册 8b-13 · 青藏地区）。
 *
 * 2D 书页：
 * - 步骤 0「中华水塔」：雪山冰川（固体水库）→ 湖泊沼泽（蓄水池）→ 三条江河（输水管道），`meltRate` 驱动融水；
 * - 步骤 1「切开宽谷看沼泽」：`cutActive` 切开块状剖面，看多年冻土层怎样阻止下渗；
 * - 步骤 2「黄河源头考察」：`expeditionYear` 在 1952 / 1978 / 1985 之间切换（约古宗列曲 vs 卡日曲）；
 * - 步骤 3「国家公园与生态移民」：`parkZone` 选园区，对比传统牧场与生态移民新村。
 *
 * 3D 联动（src/scenes3d/8b/sanjiang.ts）：
 * `sceneMode`（sanjiangMap / marshBlock / village）、`meltRate`（0–1，默认 0.5）、
 * `cutActive`（默认 true）、`expeditionYear`（1952 / 1978 / 1985，默认 1985）、
 * `parkZone`（yangtze / yellow / lancang / all，默认 yangtze）。
 */
import { useCallback, useMemo, useRef } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  ECO_ACTIONS,
  ECO_ISSUES,
  EXPEDITIONS,
  EXPEDITION_YEARS,
  MARSH_FACTS,
  MARSH_LAYERS,
  MIGRATION_COMPARE,
  RIVER_WATER_SHARE,
  SANJIANG_BOUNDS,
  SANJIANG_LAKES,
  SANJIANG_PARKS,
  SANJIANG_PARK_KEYS,
  SANJIANG_RIVERS,
  SANJIANG_SOURCES,
  WATER_TOWER,
  sanjiangElevM,
  type ExpeditionYear,
  type SanjiangMode,
  type SanjiangParkKey,
} from '@/data/geo/chinaRegionsWestChina';
import {
  C8LabShell,
  C8Panel,
  C8Stage,
  ChinaOutline,
  ChinaRaster,
  DiagramSvg,
  INK,
  MiniBars,
  NotesBody,
  NotesHead,
  SOFT,
  StageHud,
  RegionFrame,
  clamp,
  createRegionProj,
  elevColor,
  isInChina,
  pickToLonLat,
  pointsToPath,
  useC8Lab,
  type StageProj,
} from './_china8bSharedC';

const page = pageBySlug.get('sanjiang')!;

const STEPS = ['中华水塔', '切开宽谷看沼泽', '黄河源头考察', '国家公园与生态移民'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['sanjiangMap', '三江源地形', '地形'],
  ['marshBlock', '宽谷沼泽剖面', '剖面'],
  ['village', '牧场与新村', '移民'],
];

interface SanjiangExtra extends Record<string, unknown> {
  sceneMode: SanjiangMode;
  meltRate: number;
  cutActive: boolean;
  expeditionYear: ExpeditionYear;
  parkZone: SanjiangParkKey;
}

const INITIAL_EXTRA: SanjiangExtra = {
  sceneMode: 'sanjiangMap',
  meltRate: 0.5,
  cutActive: true,
  expeditionYear: 1985,
  parkZone: 'yangtze',
};

const STEP_DEFAULTS: Record<number, Partial<SanjiangExtra> & { view?: string }> = {
  0: { sceneMode: 'sanjiangMap', view: 'sanjiangMap', meltRate: 0.5, parkZone: 'yangtze' },
  1: { sceneMode: 'marshBlock', view: 'marshBlock', cutActive: true, meltRate: 0.5 },
  2: { sceneMode: 'sanjiangMap', view: 'sanjiangMap', expeditionYear: 1985 },
  3: { sceneMode: 'village', view: 'village', parkZone: 'all' },
};

const STEP_LEADS = [
  '雪山冰川是“固体水库”，湖泊沼泽是“蓄水池”，长江、黄河、澜沧江是“输水管道”——三江源因此被称为“中华水塔”。',
  '把宽谷切开：地下有多年冻土，像隔水板一样挡住水的下渗，水只能留在地表，于是长出大片沼泽。',
  '黄河源头到底在哪里？1952、1978、1985 三次考察，结论一步步更新。',
  '2021 年设立三江源国家公园；把核心区牧民搬迁到新村，让草场休养生息。',
];

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['长江', '#3a8fd8', 'line'],
    ['黄河', '#d4a84a', 'line'],
    ['澜沧江', '#4ab0a0', 'line'],
    ['国家公园园区', '#3d8a5a', 'dot'],
  ],
  1: [
    ['草甸沼泽', '#5a8a48', 'fill'],
    ['冰川补给带', '#6a9a88', 'fill'],
    ['不透水冻土层', '#3a5a8a', 'fill'],
  ],
  2: [
    ['考察点', '#e8c040', 'dot'],
    ['黄河源区', '#d4a84a', 'fill'],
    ['湖泊', '#6ab0d8', 'dot'],
  ],
  3: [
    ['传统牧场', '#d8c8a0', 'fill'],
    ['生态移民新村', '#e8e0d0', 'fill'],
    ['屋顶光伏', '#2a4060', 'fill'],
  ],
};

const MAP_W = 900;
const MAP_H = 600;

function readExtra(state: LabEngineState): SanjiangExtra {
  const mode = typeof state.sceneMode === 'string' ? state.sceneMode : 'sanjiangMap';
  const sceneMode: SanjiangMode = mode === 'marshBlock' || mode === 'village' ? mode : 'sanjiangMap';
  const melt = typeof state.meltRate === 'number' && Number.isFinite(state.meltRate) ? state.meltRate : 0.5;
  const cut = typeof state.cutActive === 'boolean' ? state.cutActive : true;
  const year = typeof state.expeditionYear === 'number' ? state.expeditionYear : 1985;
  const zone = typeof state.parkZone === 'string' ? state.parkZone : 'yangtze';
  return {
    sceneMode,
    meltRate: clamp(melt, 0, 1),
    cutActive: cut,
    expeditionYear: (EXPEDITION_YEARS as readonly number[]).includes(year) ? (year as ExpeditionYear) : 1985,
    parkZone: (SANJIANG_PARK_KEYS as readonly string[]).includes(zone) ? (zone as SanjiangParkKey) : 'yangtze',
  };
}

const rasterColor = (lon: number, lat: number): readonly [number, number, number, number] =>
  isInChina(lon, lat) ? elevColor(sanjiangElevM(lon, lat)) : [233, 229, 216, 255];

/** 按字符数硬折行（剖面图右侧的图层说明不能溢出 SVG 右边框） */
function wrapText(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    line += ch;
    if (line.length >= maxChars) {
      lines.push(line);
      line = '';
    }
  }
  if (line) lines.push(line);
  return lines;
}

// ───────────────────────── 三江源地形图 ─────────────────────────
function SanjiangLayers({ proj, extra, step }: { proj: StageProj; extra: SanjiangExtra; step: number }) {
  const rivers = useMemo(
    () => SANJIANG_RIVERS.map((river) => ({ river, d: pointsToPath(proj, river.path), at: proj.project(river.labelAt[0], river.labelAt[1]) })),
    [proj],
  );
  const sources = useMemo(
    () => SANJIANG_SOURCES.map((item) => ({ item, at: proj.project(item.lon, item.lat) })),
    [proj],
  );
  const lakes = useMemo(() => SANJIANG_LAKES.map((item) => ({ item, at: proj.project(item.lon, item.lat) })), [proj]);
  const parks = useMemo(() => SANJIANG_PARKS.map((item) => ({ item, at: proj.project(item.lon, item.lat) })), [proj]);
  const expedition = EXPEDITIONS.find((item) => item.year === extra.expeditionYear) ?? EXPEDITIONS[2];
  const expAt = proj.project(expedition.lon, expedition.lat);

  return (
    <g>
      <defs>
        <clipPath id="cc-sanjiang-clip">
          <rect x={0} y={0} width={MAP_W} height={MAP_H} />
        </clipPath>
      </defs>
      <g clipPath="url(#cc-sanjiang-clip)">
        {parks.map(({ item, at }) => {
          if (!at) return null;
          const visible = extra.parkZone === 'all' || extra.parkZone === item.key;
          if (!visible) return null;
          return (
            <circle
              key={item.key}
              cx={at[0]}
              cy={at[1]}
              r={34}
              fill="#3d8a5a"
              fillOpacity={0.14}
              stroke="#3d8a5a"
              strokeWidth={2}
              strokeDasharray="6 4"
            />
          );
        })}
        {rivers.map(({ river, d }) => (
          <g key={river.name}>
            <path d={d} fill="none" stroke={river.color} strokeWidth={4} strokeLinecap="round" opacity={0.35} />
            <path
              className="cc-flow"
              d={d}
              fill="none"
              stroke={river.color}
              strokeWidth={2.4}
              strokeLinecap="round"
              opacity={0.3 + extra.meltRate * 0.7}
            />
          </g>
        ))}
        {/* 国界必须放在 clipPath 内：区域投影下整条国界会向右上溢出到 x≈3483 */}
        <ChinaOutline proj={proj} />
      </g>
      {rivers.map(({ river, at }) =>
        at ? (
          <text key={`${river.name}-label`} x={at[0]} y={at[1]} fontSize={12} fill={river.color} className="cc-label">
            {river.name}
          </text>
        ) : null,
      )}
      {lakes.map(({ item, at }) =>
        at ? (
          <g key={item.name}>
            <ellipse cx={at[0]} cy={at[1]} rx={9} ry={6} fill="#6ab0d8" stroke="#fffdf6" strokeWidth={1} />
            <text x={at[0] + 11} y={at[1] + 4} fontSize={10.5} fill="#2b67a3" className="cc-label">
              {item.name}
            </text>
          </g>
        ) : null,
      )}
      {sources.map(({ item, at }) =>
        at ? (
          <g key={item.name}>
            <circle cx={at[0]} cy={at[1]} r={3.6} fill="#f4f8fc" stroke="#2b67a3" strokeWidth={1.2} />
            <text x={at[0] + 7} y={at[1] - 4} fontSize={10.5} fill={INK} className="cc-label">
              {item.name}
            </text>
          </g>
        ) : null,
      )}
      {parks.map(({ item, at }) =>
        at && (extra.parkZone === 'all' || extra.parkZone === item.key) ? (
          <text key={`${item.key}-label`} x={at[0]} y={at[1] - 40} fontSize={11} fill="#2d6a3a" textAnchor="middle" className="cc-label">
            {item.name}
          </text>
        ) : null,
      )}
      {step === 2 && expAt ? (
        <g>
          <circle cx={expAt[0]} cy={expAt[1]} r={9} fill="none" stroke="#e8c040" strokeWidth={2.4} />
          <circle cx={expAt[0]} cy={expAt[1]} r={3.4} fill="#e8c040" />
          <text x={expAt[0] + 12} y={expAt[1] + 4} fontSize={12} fill="#8a6a10" className="cc-label">
            {expedition.year} 年 · {expedition.label}
          </text>
        </g>
      ) : null}
      <text x={16} y={26} fontSize={13} fill={INK} className="cc-label cc-plain">
        三江源 · 长江、黄河、澜沧江的源头
      </text>
      <text x={16} y={44} fontSize={10.5} fill={SOFT} className="cc-label cc-plain">
        融水强度 {Math.round(extra.meltRate * 100)}% · 绿色虚线圈为国家公园园区
      </text>
    </g>
  );
}

// ───────────────────────── 宽谷沼泽块状剖面 ─────────────────────────
function MarshBlockDiagram({ extra }: { extra: SanjiangExtra }) {
  const scale = 300;
  let y = 70;
  const layers = MARSH_LAYERS.map((layer) => {
    const h = layer.height * scale;
    const box = { ...layer, y, h };
    y += h;
    return box;
  });
  // 融水越多，沼泽水位越高（水面 y 越小）：从草甸层的 15% 涨到 65%
  const waterLevel = 70 + layers[0].h * (0.85 - extra.meltRate * 0.5);

  return (
    <DiagramSvg viewBox="0 0 900 500" label="宽谷沼泽块状剖面">
      <rect x={0} y={0} width={900} height={500} fill="#fbf7ec" />
      {layers.map((layer) => (
        <g key={layer.name}>
          <rect x={120} y={layer.y} width={480} height={layer.h} fill={layer.color} stroke="#6f6150" strokeWidth={1} />
          <path
            d={`M600,${layer.y} l70,-34 v${layer.h} l-70,34 Z`}
            fill={layer.color}
            opacity={0.72}
            stroke="#6f6150"
            strokeWidth={0.8}
          />
          <path d={`M120,${layer.y} l70,-34 h480 l-70,34 Z`} fill={layer.color} opacity={0.88} stroke="#6f6150" strokeWidth={0.8} />
        </g>
      ))}
      {extra.cutActive ? (
        <g>
          <rect x={130} y={waterLevel} width={460} height={Math.max(2, layers[0].y + layers[0].h - waterLevel)} fill="#6ab0d8" opacity={0.55} />
          {[0, 1, 2, 3, 4].map((i) => (
            <ellipse
              key={i}
              cx={180 + i * 90}
              cy={layers[1].y + layers[1].h * 0.55}
              rx={24}
              ry={8 + extra.meltRate * 5}
              fill="#6ab0d8"
              opacity={0.8}
            />
          ))}
          <line x1={120} x2={600} y1={layers[2].y} y2={layers[2].y} stroke="#1a2848" strokeWidth={3} />
          <text x={132} y={layers[2].y - 6} fontSize={10.5} fill="#1a2848">
            多年冻土顶面（不透水）
          </text>
        </g>
      ) : (
        <text x={132} y={layers[1].y + 16} fontSize={11} fill={SOFT}>
          打开“切开”开关，看看地下有什么
        </text>
      )}
      {layers.slice(0, 3).map((layer) => (
        <g key={`${layer.name}-label`}>
          <line x1={600} x2={690} y1={layer.y + layer.h / 2} y2={layer.y + layer.h / 2} stroke="#6f6150" strokeWidth={0.8} />
          <text x={696} y={layer.y + layer.h / 2 + 4} fontSize={12} fill={INK}>
            {layer.name}
          </text>
          {wrapText(layer.text, 20).map((line, index) => (
            <text key={index} x={696} y={layer.y + layer.h / 2 + 18 + index * 12} fontSize={9.5} fill={SOFT}>
              {line}
            </text>
          ))}
        </g>
      ))}
      <text x={120} y={36} fontSize={13} fill={INK}>
        宽谷沼泽 · 块状剖面（{extra.cutActive ? '已切开' : '未切开'}）
      </text>
      <text x={120} y={490} fontSize={11} fill={SOFT}>
        融水强度 {Math.round(extra.meltRate * 100)}%：水渗不到冻土层以下，只能在地表积成沼泽。
      </text>
    </DiagramSvg>
  );
}

// ───────────────────────── 牧场 vs 新村 ─────────────────────────
function VillageDiagram() {
  return (
    <DiagramSvg viewBox="0 0 900 320" label="传统牧场与生态移民新村">
      <rect x={0} y={0} width={900} height={320} fill="#eef4f8" />
      <path d="M0,232 L900,232 L900,320 L0,320 Z" fill="#8a9a68" />
      <path d="M0,232 L200,190 L420,222 L660,184 L900,226 L900,232 Z" fill="#c6d0dc" opacity={0.7} />
      <path d="M120,232 l50,-62 l50,62 Z" fill="#d8c8a0" stroke="#6f6150" strokeWidth={1.2} />
      <path d="M150,232 v-18 h20 v18 Z" fill="#6f6150" />
      <text x={170} y={256} fontSize={12} fill={INK} textAnchor="middle" className="cc-label">
        传统牧场 · 帐篷
      </text>
      {[0, 1, 2, 3].map((i) => (
        <g key={i} transform={`translate(${560 + (i % 2) * 110},${178 + Math.floor(i / 2) * 40})`}>
          <rect x={0} y={0} width={80} height={36} fill="#e8e0d0" stroke="#6f6150" strokeWidth={1} />
          <rect x={8} y={-6} width={64} height={6} fill="#2a4060" />
          <rect x={30} y={16} width={18} height={20} fill="#8a6a50" />
        </g>
      ))}
      <text x={665} y={266} fontSize={12} fill={INK} textAnchor="middle" className="cc-label">
        生态移民新村 · 定居房 + 屋顶光伏
      </text>
      <path d="M300,180 q60,-40 130,-10" fill="none" stroke="#3d8a5a" strokeWidth={2} strokeDasharray="6 4" />
      <text x={360} y={150} fontSize={11} fill="#2d6a3a" textAnchor="middle" className="cc-label">
        搬迁
      </text>
      <text x={20} y={30} fontSize={13} fill={INK}>
        传统牧场 ↔ 生态移民新村
      </text>
      <text x={20} y={50} fontSize={11} fill={SOFT}>
        核心区牧民搬迁后，草场得以休养生息；新村通电通水、就近入学。
      </text>
    </DiagramSvg>
  );
}

// ───────────────────────── 页面 ─────────────────────────
export default function SanjiangLab() {
  const patchRef = useRef<(partial: Partial<SanjiangExtra>) => void>(() => {});

  const bridge = useMemo<Partial<LabEngine3DBridge<LabEngineState>>>(
    () => ({
      pickAt3d(xOrLon, zOrLat) {
        const ll = pickToLonLat(xOrLon, zOrLat);
        if (!ll) return;
        // 3D 场景点击会切换 cutActive；这里把点击位置同步成融水强度读数
        patchRef.current({ meltRate: clamp((ll.lat - 31.3) / (37.6 - 31.3), 0, 1) });
      },
    }),
    [],
  );

  const rt = useC8Lab<SanjiangExtra>({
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
        patch({ cutActive: !extra.cutActive });
        return;
      }
      if (step === 2) {
        const idx = EXPEDITION_YEARS.indexOf(extra.expeditionYear);
        patch({ expeditionYear: EXPEDITION_YEARS[(idx + 1) % EXPEDITION_YEARS.length] });
        return;
      }
      if (step === 3) {
        const order: SanjiangParkKey[] = ['all', 'yangtze', 'yellow', 'lancang'];
        patch({ parkZone: order[(order.indexOf(extra.parkZone) + 1) % order.length] });
        return;
      }
      patch({ meltRate: extra.meltRate >= 0.9 ? 0.2 : clamp(extra.meltRate + 0.2, 0, 1) });
    },
  });
  const { state, extra, patch } = rt;
  patchRef.current = patch;

  const regionProj = useMemo(() => createRegionProj(SANJIANG_BOUNDS, MAP_W, MAP_H), []);
  const raster = useMemo(
    () => <ChinaRaster proj={regionProj} width={MAP_W} height={MAP_H} cell={3} colorAt={rasterColor} className="cc-raster" />,
    [regionProj],
  );

  const setMode = useCallback(
    (mode: SanjiangMode) => {
      patch({ sceneMode: mode });
      rt.setView(mode);
    },
    [patch, rt],
  );

  const expedition = EXPEDITIONS.find((item) => item.year === extra.expeditionYear) ?? EXPEDITIONS[2];

  const stage = (
    <C8Stage paused={rt.paused2d}>
      {extra.sceneMode === 'marshBlock' ? (
        <MarshBlockDiagram extra={extra} />
      ) : extra.sceneMode === 'village' ? (
        <VillageDiagram />
      ) : (
        <RegionFrame proj={regionProj} width={MAP_W} height={MAP_H} raster={raster} label="三江源地图">
          <SanjiangLayers proj={regionProj} extra={extra} step={state.step} />
        </RegionFrame>
      )}
      <StageHud
        items={[
          ['场景', extra.sceneMode === 'sanjiangMap' ? '地形' : extra.sceneMode === 'marshBlock' ? '剖面' : '移民'],
          ['融水强度', `${Math.round(extra.meltRate * 100)}%`],
          ['考察年份', `${extra.expeditionYear} 年`],
          ['园区', extra.parkZone === 'all' ? '三个园区' : SANJIANG_PARKS.find((p) => p.key === extra.parkZone)?.name ?? ''],
        ]}
      />
      {extra.sceneMode === 'sanjiangMap' ? (
        <C8Panel title="中华水塔 · 三层结构">
          <div className="cn8-grid2">
            {WATER_TOWER.map((item) => (
              <div key={item.key}>
                <b style={{ fontSize: 12, color: INK }}>
                  {item.name} · {item.role}
                </b>
                <p className="cn8-note">{item.text}</p>
              </div>
            ))}
          </div>
          <MiniBars
            items={RIVER_WATER_SHARE.map((item) => ({ label: item.river, value: item.share, color: item.color }))}
            max={60}
            unit="%"
          />
          <p className="cn8-note">三江源供给各江河的水量占比（约数）。</p>
        </C8Panel>
      ) : null}
      {extra.sceneMode === 'marshBlock' ? (
        <C8Panel title="为什么这里多沼泽">
          {MARSH_FACTS.map((fact) => (
            <p key={fact.title} className="cn8-note">
              <b style={{ color: INK }}>{fact.title}</b>：{fact.text}
            </p>
          ))}
        </C8Panel>
      ) : null}
      {extra.sceneMode === 'village' ? (
        <C8Panel title="传统牧场与新村对比">
          <table className="cn8-table">
            <thead>
              <tr>
                <th>方面</th>
                <th>传统牧场</th>
                <th>生态移民新村</th>
              </tr>
            </thead>
            <tbody>
              {MIGRATION_COMPARE.map((row) => (
                <tr key={row.aspect}>
                  <td>{row.aspect}</td>
                  <td>{row.pasture}</td>
                  <td>{row.village}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
        thinkExtra="三江源是长江、黄河、澜沧江的源头：保护好这里的冰川、湖泊和沼泽，就是保护下游上亿人的水源。"
      >
        <ControlSection title="场景" note="2D 与 3D 同步切换">
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={extra.sceneMode}
            onSelect={(key) => setMode(key as SanjiangMode)}
          />
        </ControlSection>

        {extra.sceneMode === 'sanjiangMap' ? (
          <ControlSection title="融水与园区" note="3D 场景同步">
            <TickSlider
              label="融水强度"
              value={Math.round(extra.meltRate * 100)}
              min={0}
              max={100}
              step={5}
              unit="%"
              onChange={(value) => patch({ meltRate: value / 100 })}
            />
            <PresetPills
              items={[
                { key: 'all', label: '三个园区' },
                ...SANJIANG_PARKS.map((park) => ({ key: park.key as string, label: park.name })),
              ]}
              active={extra.parkZone}
              onSelect={(key) => patch({ parkZone: key as SanjiangParkKey })}
            />
          </ControlSection>
        ) : null}

        {state.step === 2 ? (
          <ControlSection title="黄河源头考察" note="点 3D 场景也能切换">
            <PresetPills
              items={EXPEDITIONS.map((item) => ({ key: String(item.year), label: `${item.year} 年` }))}
              active={String(extra.expeditionYear)}
              onSelect={(key) => patch({ expeditionYear: Number(key) as ExpeditionYear })}
            />
            <p className="cn8-note">{expedition.text}</p>
          </ControlSection>
        ) : null}

        {extra.sceneMode === 'marshBlock' ? (
          <ControlSection title="切开宽谷" note="点 3D 场景同样有效">
            <ToggleSwitch
              checked={extra.cutActive}
              onChange={(checked) => patch({ cutActive: checked })}
              label="切开块状剖面"
              hint="看多年冻土层怎样挡住下渗"
            />
            <TickSlider
              label="融水强度"
              value={Math.round(extra.meltRate * 100)}
              min={0}
              max={100}
              step={5}
              unit="%"
              onChange={(value) => patch({ meltRate: value / 100 })}
            />
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout
            label="当前场景"
            value={extra.sceneMode === 'sanjiangMap' ? '地形' : extra.sceneMode === 'marshBlock' ? '剖面' : '移民'}
            tone="blue"
          />
          <Readout label="融水" value={Math.round(extra.meltRate * 100)} unit="%" tone="green" />
          <Readout label="考察年份" value={extra.expeditionYear} tone="amber" />
          <Readout label="切开" value={extra.cutActive ? '是' : '否'} tone="red" />
        </div>

        <C8Panel title="三江源的生态问题与保护">
          <div className="cn8-grid2">
            {ECO_ISSUES.map((item) => (
              <div key={item.name}>
                <b style={{ fontSize: 12, color: item.color }}>{item.name}</b>
                <p className="cn8-note">{item.text}</p>
              </div>
            ))}
          </div>
          {ECO_ACTIONS.map((item) => (
            <p key={item.name} className="cn8-note">
              <b style={{ color: INK }}>{item.name}</b>：{item.text}
            </p>
          ))}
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
      zoomTitle="三江源 · 中华水塔"
    />
  );
}
