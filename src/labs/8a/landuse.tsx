/**
 * `/landuse` 一张土地利用图 · 土地资源（八年级上册 · 中国的自然资源）。
 *
 * 2D 书页：六国人均土地面积、第三次国土调查八种利用类型、耕 / 林 / 草 / 荒漠分布与
 * 400mm 等降水量线、一步一步修梯田、西北干旱区垂直带、三条控制线与首批国家公园。
 * 3D 联动（src/scenes3d/8a/landuse.ts）：zoneMode / landType / terraceStep / show400mm，
 * 视角 china / terrace / northwest。
 */
import { useCallback, useMemo, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import {
  CONTROL_LINES,
  ISO_RAIN_400,
  LAND_FILTERS,
  LAND_KINDS,
  LAND_PER_CAPITA,
  LAND_TYPES_2021,
  MAP_BOUNDS,
  NATIONAL_PARKS,
  NORTHWEST_BANDS,
  TERRACE_STEPS,
  WORLD_LAND_PER_CAPITA,
  landKindAt,
  pointInChina,
  type LandKind,
} from '@/data/geo/chinaClimate';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  ChinaLabShell,
  ChinaMap,
  ChinaNotesTail,
  MAIN_PROJ,
  MapLegend,
  MapReadout,
  MapWrap,
  StageShell,
  ThinkBlock,
  computeBands,
  linePath,
  useChinaLab,
} from './_chinaSharedB';

const page = pageBySlug.get('landuse')!;

const STEPS = ['人多地少', '耕林草的分布', '一步一步修梯田', '西北干旱区'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['china', '全国土地利用', '全国'],
  ['terrace', '修梯田', '梯田'],
  ['northwest', '西北干旱区', '西北'],
];

interface LanduseExtra extends Record<string, unknown> {
  zoneMode: string;
  landType: string;
  landFilter: string;
  terraceStep: number;
  show400mm: boolean;
}

const INITIAL_EXTRA: LanduseExtra = {
  zoneMode: 'china',
  landType: 'all',
  landFilter: 'all',
  terraceStep: 0,
  show400mm: true,
};

const STEP_DEFAULTS: Record<number, Partial<LanduseExtra>> = {
  0: { zoneMode: 'china', landType: 'all', landFilter: 'all', terraceStep: 0, show400mm: false },
  1: { zoneMode: 'china', landType: 'all', landFilter: 'all', terraceStep: 0, show400mm: true },
  2: { zoneMode: 'terrace', landType: 'all', landFilter: 'all', terraceStep: 0 },
  3: { zoneMode: 'northwest', landType: '宜耕', landFilter: 'all', terraceStep: 0 },
};

const STEP_VIEWS: Record<number, string> = { 0: 'china', 1: 'china', 2: 'terrace', 3: 'northwest' };

const STEP_LEADS = [
  '我国陆地面积居世界第三，但人口众多，人均土地远低于世界平均——总量大、人均少。',
  '耕地和林地集中在东部湿润、半湿润区，草地主要分布在西部干旱、半干旱区；400mm 等降水量线是分界。',
  '在坡地上修水平梯田：切平梯面、砌石埂、引水蓄墒，水土不再流失。',
  '西北干旱区从雪山到盆地：宜林则林、宜草则草、宜耕则耕、宜湿则湿、宜沙则沙。',
];

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['耕地', '#d2c45a', 'fill'],
    ['林地', '#3f7a3a', 'fill'],
    ['草地', '#7a9a4a', 'fill'],
    ['国家公园', '#2b7471', 'dot'],
  ],
  1: [
    ['耕地', '#d2c45a', 'fill'],
    ['林地', '#3f7a3a', 'fill'],
    ['草地', '#7a9a4a', 'fill'],
    ['400mm 等降水量线', '#c07828', 'line'],
  ],
  2: [
    ['梯面', '#6f8f3a', 'fill'],
    ['石埂', '#9a8a70', 'fill'],
    ['水', '#5aa0c8', 'fill'],
  ],
  3: NORTHWEST_BANDS.map((band) => [band.name, band.color, 'fill'] as LegendItem),
};

function readExtra(state: LabEngineState): LanduseExtra {
  return {
    zoneMode: typeof state.zoneMode === 'string' ? state.zoneMode : 'china',
    landType: typeof state.landType === 'string' ? state.landType : 'all',
    landFilter: typeof state.landFilter === 'string' ? state.landFilter : 'all',
    terraceStep: typeof state.terraceStep === 'number' ? Math.max(0, Math.min(4, Math.round(state.terraceStep))) : 0,
    show400mm: typeof state.show400mm === 'boolean' ? state.show400mm : true,
  };
}

function PerCapitaPanel() {
  const max = 30;
  return (
    <div className="cb-panel">
      <h5>图 3.1 六国人均土地面积（公顷 / 人，估算）</h5>
      <svg viewBox="0 0 640 132" role="img" aria-label="六国人均土地面积对比">
        {LAND_PER_CAPITA.map((row, index) => {
          const y = 8 + index * 19;
          const w = (row.hectares / max) * 420;
          return (
            <g key={row.id}>
              <text x={4} y={y + 11} fontSize="11" fill="#2f261e">
                {row.name}
              </text>
              <rect x={80} y={y} width={Math.max(2, w)} height={13} fill={row.id === 'cn' ? '#b23a38' : '#8a9ac0'} rx={2} />
              <text x={86 + Math.max(2, w)} y={y + 11} fontSize="10" fill="#6f6150">
                {row.hectares}
              </text>
            </g>
          );
        })}
        <line x1={80 + (WORLD_LAND_PER_CAPITA / max) * 420} x2={80 + (WORLD_LAND_PER_CAPITA / max) * 420} y1={4} y2={124} stroke="#2b67a3" strokeWidth={1.2} strokeDasharray="4 3" />
        <text x={80 + (WORLD_LAND_PER_CAPITA / max) * 420 + 4} y={128} fontSize="10" fill="#2b67a3">
          世界人均约 {WORLD_LAND_PER_CAPITA} 公顷
        </text>
      </svg>
      <p className="cb-hintline">我国陆地面积居世界第三，人均土地却不到世界人均的一半。</p>
    </div>
  );
}

function LandTypePie() {
  const total = LAND_TYPES_2021.reduce((sum, row) => sum + row.share, 0);
  const R = 56;
  const cx = 62;
  const cy = 62;
  let acc = 0;
  const slices = LAND_TYPES_2021.map((row) => {
    const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2;
    acc += row.share;
    const a1 = (acc / total) * Math.PI * 2 - Math.PI / 2;
    const x0 = cx + R * Math.cos(a0);
    const y0 = cy + R * Math.sin(a0);
    const x1 = cx + R * Math.cos(a1);
    const y1 = cy + R * Math.sin(a1);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return {
      row,
      d: `M${cx},${cy} L${x0.toFixed(1)},${y0.toFixed(1)} A${R},${R} 0 ${large},1 ${x1.toFixed(1)},${y1.toFixed(1)} Z`,
    };
  });
  return (
    <div className="cb-panel">
      <h5>第三次全国国土调查 · 八种利用类型（约数）</h5>
      <svg viewBox="0 0 640 132" role="img" aria-label="八种土地利用类型饼图">
        {slices.map((slice) => (
          <path key={slice.row.id} d={slice.d} fill={slice.row.color} stroke="#fffdf6" strokeWidth={1} />
        ))}
        {LAND_TYPES_2021.map((row, index) => (
          <g key={row.id} transform={`translate(${140 + (index % 2) * 250},${14 + Math.floor(index / 2) * 30})`}>
            <rect x={0} y={0} width={12} height={12} fill={row.color} rx={2} />
            <text x={18} y={10} fontSize="11" fill="#2f261e">
              {row.name}
            </text>
            <text x={18} y={24} fontSize="10" fill="#6f6150">
              {row.yiMu} 亿亩 · {row.share}%
            </text>
          </g>
        ))}
        <text x={4} y={128} fontSize="10" fill="#6f6150">
          其余为未利用地（戈壁、沙漠、冰川等）。
        </text>
      </svg>
      <div className="cb-bars">
        {CONTROL_LINES.map((line) => (
          <div key={line.id} className="cb-bar" style={{ gridTemplateColumns: '96px 1fr 150px' }}>
            <span>{line.name}</span>
            <span style={{ fontSize: 11 }}>{line.note}</span>
            <b>{line.value}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

function TerraceDiagram({ step }: { step: number }) {
  const platforms = [0, 1, 2, 3, 4].map((i) => ({ x0: 80 + i * 104, x1: 80 + (i + 1) * 104, y: 30 + i * 36 }));
  const stepped =
    `M80,30 ` +
    platforms.map((p) => `L${p.x0},${p.y} L${p.x1},${p.y}`).join(' ') +
    ` L600,220 L80,220 Z`;
  const slope = 'M80,30 L600,210 L600,220 L80,220 Z';
  const info = TERRACE_STEPS[Math.min(4, step)];
  return (
    <svg viewBox="0 0 640 240" role="img" aria-label="修梯田示意图">
      <path d={step >= 1 ? stepped : slope} fill={step >= 4 ? '#8a9a5a' : '#a08a62'} stroke="#6f6150" strokeWidth={1.2} />
      {platforms.map((p, i) => (
        <g key={i}>
          {step >= 1 ? (
            <rect x={p.x0} y={p.y} width={p.x1 - p.x0} height={8} fill={step >= 4 ? '#6f8f3a' : '#c9b48a'} />
          ) : null}
          {step >= 2 ? <rect x={p.x1 - 9} y={p.y - 10} width={9} height={14} fill="#9a8a70" stroke="#6f6150" strokeWidth={0.8} /> : null}
          {step >= 3 ? <rect x={p.x0 + 6} y={p.y - 2} width={p.x1 - p.x0 - 20} height={4} fill="#5aa0c8" opacity={0.85} /> : null}
          {step < 4
            ? [0.2, 0.5, 0.8].map((k) => (
                <path
                  key={k}
                  d={`M${p.x0 + (p.x1 - p.x0) * k},${p.y + 14} l8,10`}
                  stroke="#8a5a30"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                  opacity={0.75 - step * 0.15}
                />
              ))
            : null}
        </g>
      ))}
      <text x={8} y={22} fontSize="12" fill="#2f261e">
        {info.name}
      </text>
      <text x={8} y={234} fontSize="11" fill="#6f6150">
        {info.text}
      </text>
      {step >= 4 ? (
        <text x={600} y={22} fontSize="11" textAnchor="end" fill="#3d7a4f">
          水土保持完成
        </text>
      ) : (
        <text x={600} y={22} fontSize="11" textAnchor="end" fill="#b23a38">
          水土仍在流失
        </text>
      )}
    </svg>
  );
}

function NorthwestDiagram({ selected, onPick }: { selected: string; onPick: (name: string) => void }) {
  return (
    <svg viewBox="0 0 640 260" role="img" aria-label="西北干旱区垂直带">
      {NORTHWEST_BANDS.map((band, index) => {
        const y = 220 - index * 34;
        const halfTop = 30 + index * 34;
        const halfBottom = halfTop + 34;
        const active = selected === band.name;
        return (
          <g key={band.name} onClick={() => onPick(band.name)} style={{ cursor: 'pointer' }}>
            <path
              d={`M${320 - halfBottom},${y + 34} L${320 - halfTop},${y} L${320 + halfTop},${y} L${320 + halfBottom},${y + 34} Z`}
              fill={band.color}
              stroke={active ? '#b23a38' : 'rgba(47,38,30,.35)'}
              strokeWidth={active ? 2.2 : 1}
            />
            <text x={320 + halfBottom + 12} y={y + 22} fontSize="12" fill={active ? '#b23a38' : '#2f261e'}>
              {band.name}
            </text>
            <text x={320 + halfBottom + 12} y={y + 36} fontSize="10" fill="#6f6150">
              {band.use}
            </text>
          </g>
        );
      })}
      <text x={8} y={20} fontSize="12" fill="#2f261e">
        西北干旱区：从雪山到盆地的垂直带
      </text>
      <text x={8} y={250} fontSize="11" fill="#6f6150">
        点一条带看它的利用方式；宜林则林、宜草则草、宜耕则耕、宜湿则湿、宜沙则沙。
      </text>
    </svg>
  );
}

export default function LanduseLab() {
  const read = useCallback((state: LabEngineState) => readExtra(state), []);
  const { state, engine, engineApi, extra, patch, reset, paused2d } = useChinaLab<LanduseExtra>({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL_EXTRA,
    stepDefaults: STEP_DEFAULTS,
    stepViews: STEP_VIEWS,
    read,
    onPlay: ({ state: current, engine: playEngine }) => {
      const mode = String(current.zoneMode ?? '');
      const terraceStep = Number(current.terraceStep ?? 0);
      if (mode === 'terrace') patch({ terraceStep: (terraceStep + 1) % 5 });
      else {
        patch({ zoneMode: 'terrace', terraceStep: 0 });
        playEngine.setView('terrace');
      }
    },
  });

  const [picked, setPicked] = useState<{ lon: number; lat: number } | null>(null);
  const proj = MAIN_PROJ;

  const kindLayers = useMemo(
    () =>
      (['desert', 'grass', 'crop', 'forest'] as const).map((kind) => ({
        kind,
        bands: computeBands({
          bounds: MAP_BOUNDS,
          proj,
          nx: 100,
          ny: 58,
          value: (lon, lat) => (landKindAt(lon, lat) === kind ? 1 : 0),
          thresholds: [0.5],
        }),
      })),
    [proj],
  );

  const setZone = useCallback(
    (zone: string) => {
      patch({ zoneMode: zone });
      engineApi.setView(zone);
    },
    [engineApi, patch],
  );

  const pickedKind: LandKind | null = picked ? landKindAt(picked.lon, picked.lat) : null;

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(
    () => ({
      ...engine,
      get state() {
        return engine.state;
      },
      pickAt3d(xOrLon, zOrLat) {
        const isWorld = Math.abs(xOrLon) <= 12 && Math.abs(zOrLat) <= 9;
        const lon = isWorld ? ((xOrLon / 22) + 0.5) * 70 + 70 : xOrLon;
        const lat = isWorld ? ((-zOrLat / 16) + 0.5) * 40 + 15 : zOrLat;
        setPicked({ lon, lat });
      },
    }),
    [engine],
  );

  const filter = extra.landFilter;
  const activeBand = NORTHWEST_BANDS.find((band) => band.name === extra.landType) ?? null;

  const stage = (
    <StageShell>
      {extra.zoneMode === 'terrace' ? (
        <div className="cb-mapwrap">
          <MapLegend items={LEGENDS[2]} />
          <MapReadout title="修梯田" value={`第 ${extra.terraceStep} 步`} sub={TERRACE_STEPS[extra.terraceStep].name} />
          <div style={{ width: '100%' }}>
            <TerraceDiagram step={extra.terraceStep} />
          </div>
        </div>
      ) : extra.zoneMode === 'northwest' ? (
        <div className="cb-mapwrap">
          <MapLegend items={LEGENDS[3]} />
          <MapReadout title="西北干旱区" value={activeBand ? activeBand.name : '点一条带'} sub={activeBand ? activeBand.use : undefined} />
          <div style={{ width: '100%' }}>
            <NorthwestDiagram selected={extra.landType} onPick={(name) => patch({ landType: name })} />
          </div>
        </div>
      ) : (
        <MapWrap
          legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
          readout={
            <MapReadout
              title="点选位置"
              value={pickedKind ? LAND_KINDS.find((item) => item.key === pickedKind)?.name ?? '' : '点地图'}
              sub={pickedKind ? LAND_KINDS.find((item) => item.key === pickedKind)?.note : '看它属于哪种土地利用类型'}
            />
          }
        >
          <ChinaMap
            onPick={(lon, lat) => {
              if (pointInChina(lon, lat)) setPicked({ lon, lat });
            }}
            paused={paused2d}
          >
            {({ proj: p, clipId }) => (
              <>
                <g clipPath={`url(#${clipId})`}>
                  {kindLayers.map((layer) => {
                    const info = LAND_KINDS.find((item) => item.key === layer.kind)!;
                    const dim = filter !== 'all' && filter !== layer.kind;
                    return layer.bands.map((band) => (
                      <path key={layer.kind} d={band.d} fill={info.color} fillOpacity={dim ? 0.22 : 0.95} />
                    ));
                  })}
                </g>
                {extra.show400mm ? (
                  <>
                    <path d={linePath(ISO_RAIN_400, p)} fill="none" stroke="#c07828" strokeWidth={2.4} strokeDasharray="8 4" />
                    <text className="cb-hand" x={p.x(104)} y={p.y(36.5)}>
                      400mm 等降水量线
                    </text>
                  </>
                ) : null}
                {state.step === 0
                  ? NATIONAL_PARKS.map((park) => (
                      <g key={park.id}>
                        <path
                          d={`M${p.x(park.lon)},${p.y(park.lat) - 8} l6,10 l-12,0 Z`}
                          fill="#2b7471"
                          stroke="#fffdf6"
                          strokeWidth={1}
                        />
                        <text className="cb-city-label" x={p.x(park.lon) + 8} y={p.y(park.lat) + 2}>
                          {park.name}
                        </text>
                      </g>
                    ))
                  : null}
                {picked ? (
                  <g transform={`translate(${p.x(picked.lon)},${p.y(picked.lat)})`}>
                    <circle r={7} fill="none" stroke="#b23a38" strokeWidth={2} />
                    <circle r={2.5} fill="#b23a38" />
                  </g>
                ) : null}
              </>
            )}
          </ChinaMap>
        </MapWrap>
      )}
      {state.step === 0 && extra.zoneMode === 'china' ? (
        <>
          <PerCapitaPanel />
          <LandTypePie />
        </>
      ) : null}
      {state.step === 1 && extra.zoneMode === 'china' ? (
        <div className="cb-panel">
          <h5>因地制宜：宜耕则耕、宜林则林、宜草则草</h5>
          <p className="cb-hintline">
            400mm 等降水量线以东降水较多，耕地和林地集中；以西降水少，以草地和荒漠为主。
          </p>
        </div>
      ) : null}
    </StageShell>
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
        <ControlSection title="场景" note="与 3D 同步切换">
          <PresetPills
            items={[
              { key: 'china', label: '全国土地利用' },
              { key: 'terrace', label: '修梯田' },
              { key: 'northwest', label: '西北干旱区' },
            ]}
            active={extra.zoneMode}
            onSelect={setZone}
          />
        </ControlSection>

        {extra.zoneMode === 'china' ? (
          <ControlSection title="土地利用类型" note="只高亮一种">
            <PresetPills
              items={LAND_FILTERS.map((item) => ({ key: item.key, label: item.name }))}
              active={extra.landFilter}
              onSelect={(key) => patch({ landFilter: key })}
            />
            <ToggleSwitch
              checked={extra.show400mm}
              onChange={(checked) => patch({ show400mm: checked })}
              label="400mm 年等降水量线"
              hint="耕地、林地多在 400mm 线以东，草地多在以西"
            />
          </ControlSection>
        ) : null}

        {extra.zoneMode === 'terrace' ? (
          <ControlSection title="修梯田步骤" note="点 3D 场景也能推进">
            <TickSlider
              label="步骤"
              value={extra.terraceStep}
              min={0}
              max={4}
              step={1}
              unit="步"
              onChange={(value) => patch({ terraceStep: value })}
            />
            <PresetPills
              items={TERRACE_STEPS.map((item) => ({ key: String(item.step), label: item.name }))}
              active={String(extra.terraceStep)}
              onSelect={(key) => patch({ terraceStep: Number(key) })}
            />
          </ControlSection>
        ) : null}

        {extra.zoneMode === 'northwest' ? (
          <ControlSection title="垂直带" note="点图或点按钮">
            <PresetPills
              items={NORTHWEST_BANDS.map((band) => ({ key: band.name, label: band.name }))}
              active={extra.landType}
              onSelect={(key) => patch({ landType: key })}
            />
            {activeBand ? <p className="cb-hintline">{activeBand.name}：{activeBand.use}。</p> : null}
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="场景" value={extra.zoneMode === 'china' ? '全国' : extra.zoneMode === 'terrace' ? '梯田' : '西北'} tone="blue" />
          <Readout
            label="类型"
            value={
              extra.zoneMode === 'northwest'
                ? extra.landType
                : extra.landFilter === 'all'
                  ? '全部'
                  : extra.landFilter
            }
            tone="green"
          />
          <Readout label="梯田步骤" value={extra.terraceStep} unit="步" tone="amber" />
        </div>

        <ChinaNotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="守住 18 亿亩耕地红线、划定生态保护红线和城镇开发边界，就是用三条控制线管住土地；首批国家公园保护三江源、大熊猫、东北虎豹、海南热带雨林和武夷山。" />}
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
      onReset={reset}
      onTogglePlay={() => {
        if (extra.zoneMode === 'terrace') patch({ terraceStep: (extra.terraceStep + 1) % 5 });
        else {
          patch({ zoneMode: 'terrace', terraceStep: 0 });
          engineApi.setView('terrace');
        }
      }}
      playActive={extra.zoneMode === 'terrace'}
      playLabels={['看梯田', '下一步']}
      onToggleTeacher={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
      stage={stage}
      notes={notes}
      legend={LEGENDS[state.step] ?? LEGENDS[0]}
      zoomTitle="土地资源 · 土地利用图"
    />
  );
}
