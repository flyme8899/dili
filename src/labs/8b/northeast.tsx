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
import { useCallback, useMemo, useRef } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import { isInChina } from '@/data/geo/chinaBase';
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
  clamp,
  createRegionProjection,
  numOf,
  boolOf,
  strOf,
  useChinaLesson,
  usePlayDriver,
  type RasterColor,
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

/** 黑土剖面（与 3D cutGroup 层次一致） */
function SoilCut({ sliceDepth }: { sliceDepth: number }) {
  const W = 860;
  const H = 210;
  const left = 60;
  const right = W - 40;
  const top = 26;
  const bottom = H - 30;
  const total = NE_SOIL_LAYERS.reduce((sum, layer) => sum + layer.thicknessCm, 0);
  const visible = sliceDepth > 0.08;
  const widthScale = 0.6 + sliceDepth * 0.5;
  const humusCm = sliceDepth * 60 + 20;

  let y = top;
  return (
    <svg className="cn8b-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="黑土层剖面">
      <rect x={0} y={0} width={W} height={H} fill="#fffdf6" opacity="0.6" rx="6" />
      <text x={left} y={18} fontSize="11.5" fill={INK}>
        黑土层剖面 · 腐殖质 {humusCm.toFixed(0)} cm（切深 {Math.round(sliceDepth * 100)}%）
      </text>
      {visible
        ? NE_SOIL_LAYERS.map((layer) => {
            const h = ((bottom - top) * layer.thicknessCm) / total;
            const w = (right - left) * widthScale;
            const row = (
              <g key={layer.key}>
                <rect x={left} y={y} width={w} height={h} fill={layer.color} stroke="#fffdf6" strokeWidth="0.8" />
                <text x={left + w + 10} y={y + h / 2 + 4} fontSize="10.5" fill={INK}>
                  {layer.name} · 约 {layer.thicknessCm} cm
                </text>
                <text x={left + 8} y={y + h / 2 + 4} fontSize="9.5" fill="#fffdf6">
                  {layer.note}
                </text>
              </g>
            );
            y += h;
            return row;
          })
        : (
          <text x={left} y={(top + bottom) / 2} fontSize="11" fill={SOFT}>
            切深太小，看不到土层——把「切深」滑块往右拖。
          </text>
        )}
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
        ['腐殖质', `${(extra.sliceDepth * 60 + 20).toFixed(0)} cm`],
        ['湿地', extra.showWetland ? '扎龙' : '隐藏'],
      ]}
    >
      <RegionMapFrame
        label="东北三省地形"
        raster={<ChinaRaster proj={proj} colorAt={colorAt} cell={3} />}
        svgProps={{ style: { cursor: 'pointer' } }}
      >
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
            <p className="cn8b-hint">腐殖质层厚度 ≈ {(extra.sliceDepth * 60 + 20).toFixed(0)} 厘米（示意）。</p>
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
          <Readout label="腐殖质层" value={(extra.sliceDepth * 60 + 20).toFixed(0)} unit="cm" tone="red" />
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
