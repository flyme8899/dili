/**
 * `/rainforest` 巴西 · 热带雨林的王国
 * 3D 联动：sceneMode, canopyHeight, deforestYear, cropMetric
 */
import { useCallback, useMemo } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import { countryOuterRings, ringsInBox } from '@/data/geo/countryOutlines';
import { BRAZIL_BOUNDS, BRAZIL_CROPS, RAINFOREST_LAYERS, round1 } from './_dataC';
import {
  MapLegend,
  MapReadout,
  MapWrap,
  NotesTail,
  RegionMap,
  StageShell,
  ThinkBlock,
  World7bShell,
  createProj,
  ringPath,
  useWorld7bLab,
} from './_sharedC';

const page = pageBySlug.get('rainforest')!;

const STEPS = ['位置与双大地形', '人口与经济作物', '咖啡大豆铁矿', '雨林分层与毁林'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['earth', '星空地球', '地球'],
  ['brazil', '巴西地形', '巴西'],
  ['canopy', '垂直分层', '雨林'],
];

type SceneMode = 'earth' | 'brazil' | 'canopy';

const SCENE_MODE_LABEL: Record<SceneMode, string> = {
  earth: '星空地球',
  brazil: '巴西地形',
  canopy: '雨林垂直分层',
};

interface BrExtra extends Record<string, unknown> {
  sceneMode: SceneMode;
  canopyHeight: number;
  deforestYear: number;
  cropMetric: string;
}

const INITIAL: BrExtra = {
  sceneMode: 'earth',
  canopyHeight: 2.5,
  deforestYear: 2000,
  cropMetric: 'soy',
};

const STEP_DEFAULTS: Record<number, Partial<BrExtra>> = {
  0: { sceneMode: 'canopy', view: 'canopy' },
  1: { sceneMode: 'brazil', view: 'brazil', cropMetric: 'coffee' },
  2: { sceneMode: 'brazil', view: 'brazil', cropMetric: 'soy' },
  3: { sceneMode: 'canopy', view: 'canopy', deforestYear: 2005, canopyHeight: 3.2 },
};

const STEP_VIEWS: Record<number, string> = { 0: 'canopy', 1: 'brazil', 2: 'brazil', 3: 'canopy' };

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['亚马孙平原', '#3080a8', 'fill'],
    ['巴西高原', '#8a7058', 'fill'],
  ],
  1: [
    ['混血人口沿海', '#c06f17', 'dot'],
    ['东南沿海', '#b23a38', 'fill'],
  ],
  2: [
    ['经济作物', '#2a6838', 'fill'],
    ['铁矿', '#c87840', 'dot'],
  ],
  3: [
    ['垂直分层', '#2a6838', 'fill'],
    ['毁林斑块', '#8a7058', 'dot'],
  ],
};

function readExtra(state: LabEngineState): BrExtra {
  const sceneMode: SceneMode =
    state.sceneMode === 'canopy' ? 'canopy' : state.sceneMode === 'brazil' ? 'brazil' : 'earth';
  return {
    sceneMode,
    canopyHeight: typeof state.canopyHeight === 'number' ? state.canopyHeight : 2.5,
    deforestYear: typeof state.deforestYear === 'number' ? state.deforestYear : 2000,
    cropMetric: typeof state.cropMetric === 'string' ? state.cropMetric : 'soy',
  };
}

function viewToScene(view: string): SceneMode {
  if (view === 'canopy') return 'canopy';
  if (view === 'brazil') return 'brazil';
  return 'earth';
}

const AMAZON: readonly [number, number][] = [
  [-70, -3],
  [-60, -2],
  [-55, -5],
  [-52, -2],
];

export default function RainforestLab() {
  const landPath = useMemo(() => {
    const proj = createProj(BRAZIL_BOUNDS, 960, 640);
    return ringsInBox(countryOuterRings('076'), BRAZIL_BOUNDS)
      .map((ring) => ringPath(ring, proj))
      .join(' ');
  }, []);

  const labRt = useWorld7bLab({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL,
    stepDefaults: STEP_DEFAULTS,
    read: readExtra,
    stepViews: STEP_VIEWS,
  });
  const { state, engine, engineApi, extra, patch, reset, syncView } = labRt;

  const setView = useCallback(
    (key: string) => syncView(key, { sceneMode: viewToScene(key), view: key }),
    [syncView],
  );

  const deforestPatches = useMemo(() => {
    const rows: { lon: number; lat: number; year: number }[] = [];
    for (let i = 0; i < 24; i += 1) {
      rows.push({
        lon: -62 + (i % 6) * 2.2,
        lat: -12 - Math.floor(i / 6) * 2.5,
        year: 1980 + i * 1.8,
      });
    }
    return rows;
  }, []);

  const stage = (
    <StageShell>
      {state.step === 0 ? (
        <MapWrap legend={<MapLegend items={LEGENDS[0]} />}>
          <RegionMap bounds={BRAZIL_BOUNDS} landPath={landPath}>
            {({ proj }) => (
              <>
                <text x={proj.x(-55)} y={proj.y(2)} fontSize="14" fill="#2f261e" fontWeight="600">
                  西半球 · 南半球
                </text>
                <clipPath id="br-land-clip">
                  <path d={landPath} />
                </clipPath>
                <ellipse
                  clipPath="url(#br-land-clip)"
                  cx={proj.x(-58)}
                  cy={proj.y(-8)}
                  rx={Math.abs(proj.x(-50) - proj.x(-66))}
                  ry={Math.abs(proj.y(-2) - proj.y(-15))}
                  fill="none"
                  stroke="#38a050"
                  strokeWidth={2.5}
                  opacity={0.85}
                />
                <text x={proj.x(-62)} y={proj.y(-28)} fontSize="12" fill="#387838">
                  亚马孙平原与巴西高原
                </text>
              </>
            )}
          </RegionMap>
        </MapWrap>
      ) : (
        <MapWrap
          legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
          readout={
            <MapReadout
              title={state.step === 3 ? '毁林年份' : '作物指标'}
              value={state.step === 3 ? `${Math.round(extra.deforestYear)} 年` : BRAZIL_CROPS.find((c) => c.key === extra.cropMetric)?.name ?? '大豆'}
              sub={state.step === 3 ? `透光高度 ${round1(extra.canopyHeight)} m` : BRAZIL_CROPS.find((c) => c.key === extra.cropMetric)?.name}
            />
          }
        >
          <RegionMap bounds={BRAZIL_BOUNDS} landPath={landPath}>
            {({ proj }) => (
              <>
                <polyline
                  points={AMAZON.map(([lon, lat]) => `${proj.x(lon)},${proj.y(lat)}`).join(' ')}
                  fill="none"
                  stroke="#3080a8"
                  strokeWidth={3}
                />
                {state.step >= 3
                  ? deforestPatches
                      .filter((p) => extra.deforestYear >= p.year)
                      .map((p) => (
                        <rect
                          key={`${p.lon}-${p.lat}`}
                          x={proj.x(p.lon) - 5}
                          y={proj.y(p.lat) - 5}
                          width={10}
                          height={10}
                          fill="#8a7058"
                          opacity={0.75}
                          onClick={() => patch({ deforestYear: p.year + 2 })}
                          style={{ cursor: 'pointer' }}
                        />
                      ))
                  : null}
              </>
            )}
          </RegionMap>
        </MapWrap>
      )}
      {state.step === 3 ? (
        <div className="w7c-panel">
          <h5>雨林垂直分层 · 透光探头高度 {round1(extra.canopyHeight)} m</h5>
          <svg viewBox="0 0 640 140" role="img">
            {RAINFOREST_LAYERS.map((L) => {
              const lit = Math.abs(L.y - extra.canopyHeight) < 1.1;
              return (
                <g key={L.name}>
                  <rect x={80} y={130 - L.y * 22} width={420} height={18} fill={L.color} opacity={lit ? 0.95 : 0.55} rx={2} />
                  <text x={12} y={142 - L.y * 22} fontSize="11" fill="#2f261e">
                    {L.name}
                  </text>
                </g>
              );
            })}
            <line x1={60} y1={130 - extra.canopyHeight * 22} x2={520} y2={130 - extra.canopyHeight * 22} stroke="#ffe080" strokeWidth={2} />
          </svg>
        </div>
      ) : null}
      {state.step === 2 ? (
        <div className="w7c-panel">
          <h5>出口结构示意</h5>
          <svg viewBox="0 0 640 80" role="img">
            {BRAZIL_CROPS.map((c, i) => (
              <g key={c.key} transform={`translate(0,${i * 18})`}>
                <text x={4} y={13} fontSize="11">
                  {c.name}
                </text>
                <rect
                  x={100}
                  y={3}
                  width={c.share * 6}
                  height={12}
                  fill={extra.cropMetric === c.key ? '#c06f17' : '#8aabb8'}
                  rx={2}
                />
              </g>
            ))}
          </svg>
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
      </div>
      <div className="n-body">
        <ControlSection title="3D 场景">
          <PresetPills
            items={[
              { key: 'earth', label: '地球' },
              { key: 'brazil', label: '巴西' },
              { key: 'canopy', label: '分层' },
            ]}
            active={state.view}
            onSelect={setView}
          />
        </ControlSection>
        {state.step >= 3 ? (
          <>
            <TickSlider
              label="树冠透光高度"
              value={extra.canopyHeight}
              min={0.5}
              max={4.5}
              step={0.1}
              unit="m"
              onChange={(v) => {
                patch({ canopyHeight: v, sceneMode: 'canopy' });
                if (state.view !== 'canopy') setView('canopy');
              }}
            />
            <TickSlider
              label="毁林年份"
              value={extra.deforestYear}
              min={1975}
              max={2025}
              step={1}
              unit="年"
              onChange={(v) => {
                patch({ deforestYear: v, sceneMode: 'brazil' });
                if (state.view !== 'brazil') setView('brazil');
              }}
            />
          </>
        ) : null}
        {state.step === 2 ? (
          <PresetPills
            items={BRAZIL_CROPS.map((c) => ({ key: c.key, label: c.name }))}
            active={extra.cropMetric}
            onSelect={(key) => patch({ cropMetric: key })}
          />
        ) : null}
        <div className="n-readouts">
          <Readout label="场景模式" value={SCENE_MODE_LABEL[extra.sceneMode]} tone="blue" />
          <Readout label="树冠透光高度" value={`${round1(extra.canopyHeight)}`} unit="m" tone="green" />
          <Readout label="毁林年份" value={`${Math.round(extra.deforestYear)}`} unit="年" tone="amber" />
        </div>
        <NotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} />}
          quiz={<InteractiveQuiz page={page} />}
        />
      </div>
    </>
  );

  return (
    <World7bShell
      page={page}
      steps={STEPS}
      views={VIEWS}
      state={state}
      engine={engine}
      engineApi={labRt}
      onStep={engineApi.setStep}
      onSetView={setView}
      onReset={reset}
      onTogglePlay={() => engine.togglePlay?.()}
      onToggleTeacher={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
      stage={stage}
      notes={notes}
      legend={LEGENDS[state.step]}
      zoomTitle="巴西与雨林"
    />
  );
}