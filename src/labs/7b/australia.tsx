/**
 * `/australia` 澳大利亚 · 古老的大陆
 * 3D 联动：sceneMode, month, showRainfall, sheepBelt, animalId, mineLayer
 */
import { useCallback, useMemo, useState } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import { countryOuterRings, ringsInBox } from '@/data/geo/countryOutlines';
import { AU_ANIMALS, AU_BOUNDS, MONTH_NAMES, SHEEP_BELTS, australiaElev, round1 } from './_dataC';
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

const page = pageBySlug.get('australia')!;

const STEPS = ['古老动物与大陆位置', '25°S 剖面与半环状气候', '牧羊带与混合农场', '铁矿铁路与出口'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['continent', '澳大利亚', '大陆'],
  ['slice', '25°S 剖面', '剖面'],
  ['farm', '混合农场', '农场'],
];

type SceneMode = 'continent' | 'farm';

const SCENE_MODE_LABEL: Record<SceneMode, string> = {
  continent: '澳大利亚大陆',
  farm: '混合农场',
};

const SHEEP_BELT_LABEL: Record<string, string> = {
  all: '全部',
  sheep: '牧羊带',
  wheat: '小麦/牧羊混合',
};

interface AuExtra extends Record<string, unknown> {
  sceneMode: SceneMode;
  sectionLat: number;
  month: number;
  showRainfall: boolean;
  sheepBelt: string;
  animalId: string;
  mineLayer: string;
}

const INITIAL: AuExtra = {
  sceneMode: 'continent',
  sectionLat: -25,
  month: 6,
  showRainfall: true,
  sheepBelt: 'all',
  animalId: '',
  mineLayer: 'on',
};

const STEP_DEFAULTS: Record<number, Partial<AuExtra>> = {
  0: { sceneMode: 'continent', view: 'continent', animalId: '' },
  1: { sceneMode: 'continent', view: 'slice', sectionLat: -25, showRainfall: true, month: 6 },
  2: { sceneMode: 'farm', view: 'farm', month: 11, sheepBelt: 'all' },
  3: { sceneMode: 'continent', view: 'continent', mineLayer: 'on' },
};

const STEP_VIEWS: Record<number, string> = { 0: 'continent', 1: 'slice', 2: 'farm', 3: 'continent' };

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['古老动物', '#c06f17', 'dot'],
    ['独占大陆', '#2b67a3', 'fill'],
  ],
  1: [
    ['大分水岭', '#6a8a68', 'line'],
    ['降水半环', '#4a88c8', 'fill'],
    ['25°S 剖面', '#88b8d8', 'line'],
  ],
  2: [
    ['牧羊带', '#e8e4d8', 'fill'],
    ['小麦区', '#c8b848', 'fill'],
    ['农事历', '#c06f17', 'line'],
  ],
  3: [
    ['铁矿铁路', '#c87840', 'line'],
    ['港口', '#6a8098', 'dot'],
  ],
};

function readExtra(state: LabEngineState): AuExtra {
  const month = typeof state.month === 'number' ? Math.max(1, Math.min(12, Math.round(state.month))) : 6;
  const rawLat = typeof state.sectionLat === 'number' && Number.isFinite(state.sectionLat) ? state.sectionLat : -25;
  return {
    sceneMode: state.sceneMode === 'farm' ? 'farm' : 'continent',
    sectionLat: Math.max(-38, Math.min(-14, rawLat)),
    month,
    showRainfall: state.showRainfall !== false,
    sheepBelt: typeof state.sheepBelt === 'string' ? state.sheepBelt : 'all',
    animalId: typeof state.animalId === 'string' ? state.animalId : '',
    mineLayer: typeof state.mineLayer === 'string' ? state.mineLayer : 'on',
  };
}

function viewToScene(view: string): SceneMode {
  return view === 'farm' ? 'farm' : 'continent';
}

const MINE_PATH: readonly [number, number][] = [
  [118, -22],
  [128, -26],
  [140, -30],
];

export default function AustraliaLab() {
  const landPath = useMemo(() => {
    const proj = createProj(AU_BOUNDS, 960, 640);
    return ringsInBox(countryOuterRings('036'), AU_BOUNDS)
      .map((ring) => ringPath(ring, proj))
      .join(' ');
  }, []);
  const [dragAnimal, setDragAnimal] = useState<string | null>(null);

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

  const harvest = extra.month >= 11 || extra.month <= 2;

  const stage = (
    <StageShell>
      <MapWrap
        legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
        readout={<MapReadout title="月份" value={MONTH_NAMES[extra.month - 1]} sub={harvest ? '小麦收获季' : '牧场休养'} />}
      >
        <RegionMap bounds={AU_BOUNDS} landPath={landPath} pickable={state.step === 2}>
          {({ proj }) => (
            <>
              <line x1={0} y1={proj.y(extra.sectionLat)} x2={proj.w} y2={proj.y(extra.sectionLat)} stroke="#88b8d8" strokeWidth={state.step === 1 ? 2.5 : 1} strokeDasharray="5 4" opacity={0.8} />
              {extra.showRainfall && state.step >= 1 ? (
                <>
                  {[0, 1, 2, 3].map((i) => (
                    <ellipse
                      key={i}
                      cx={proj.x(135)}
                      cy={proj.y(-30)}
                      rx={proj.w * (0.12 + i * 0.06)}
                      ry={proj.h * 0.08}
                      fill="none"
                      stroke={i < 2 ? '#4a88c8' : '#c4a858'}
                      strokeWidth={1.2}
                      opacity={0.45}
                    />
                  ))}
                </>
              ) : null}
              {extra.mineLayer !== 'off' && state.step === 3 ? (
                <polyline
                  points={MINE_PATH.map(([lon, lat]) => `${proj.x(lon)},${proj.y(lat)}`).join(' ')}
                  fill="none"
                  stroke="#c87840"
                  strokeWidth={2.5}
                />
              ) : null}
              {AU_ANIMALS.map((a) => (
                <g key={a.id}>
                  <circle
                    cx={proj.x(a.lon)}
                    cy={proj.y(a.lat)}
                    r={7}
                    fill={extra.animalId === a.id ? '#c06f17' : '#f7f1e0'}
                    stroke="#2f261e"
                    strokeWidth={1.2}
                    style={{ cursor: state.step === 0 ? 'grab' : 'default' }}
                    onPointerDown={() => state.step === 0 && setDragAnimal(a.id)}
                    onPointerUp={() => {
                      if (state.step === 0 && dragAnimal) {
                        patch({ animalId: dragAnimal });
                        setDragAnimal(null);
                      }
                    }}
                  />
                  <text x={proj.x(a.lon) + 9} y={proj.y(a.lat) + 4} fontSize="11" fill="#2f261e">
                    {a.name}
                  </text>
                </g>
              ))}
            </>
          )}
        </RegionMap>
      </MapWrap>
      {state.step === 1 ? (
        <div className="w7c-panel">
          <h5>沿 {round1(Math.abs(extra.sectionLat))}°S 地形剖面（西高原 — 大自流盆地 — 大分水岭）</h5>
          <svg viewBox="0 0 640 100" role="img">
            <path
              d={Array.from({ length: 41 }, (_, i) => {
                const lon = 115 + (i / 40) * 38;
                const h = australiaElev(lon, extra.sectionLat);
                const x = 30 + (i / 40) * 580;
                const y = 85 - (h / 2000) * 70;
                return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
              }).join('')}
              fill="none"
              stroke="#6a8a68"
              strokeWidth={2.5}
            />
          </svg>
        </div>
      ) : null}
      {state.step === 2 ? (
        <div className="w7c-panel">
          <h5>混合农场农事历 · {MONTH_NAMES[extra.month - 1]}</h5>
          <p className="w7c-hintline">
            {harvest ? '小麦收割、绵羊补饲' : '牧场放牧、剪羊毛（5—8 月）'} · 带筛选：
            {SHEEP_BELTS.map((b) => b.name).join(' / ')}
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
      </div>
      <div className="n-body">
        <ControlSection title="3D 场景">
          <PresetPills
            items={[
              { key: 'continent', label: '大陆' },
              { key: 'slice', label: '剖面' },
              { key: 'farm', label: '农场' },
            ]}
            active={state.view}
            onSelect={setView}
          />
        </ControlSection>
        <ControlSection title="月份">
          <TickSlider label="月份" value={extra.month} min={1} max={12} step={1} unit="月" onChange={(v) => patch({ month: v })} />
          {state.step === 1 ? (
            <TickSlider
              label="剖面纬线"
              value={extra.sectionLat}
              min={-38}
              max={-14}
              step={1}
              formatValue={(v) => `${Math.abs(v)}°S`}
              onChange={(v) => {
                patch({ sectionLat: v, sceneMode: 'continent' });
                if (state.view !== 'slice') setView('slice');
              }}
            />
          ) : null}
        </ControlSection>
        <ControlSection title="牧羊 / 小麦带">
          <PresetPills
            items={[
              { key: 'all', label: '全部' },
              { key: 'sheep', label: '牧羊' },
              { key: 'wheat', label: '小麦' },
            ]}
            active={extra.sheepBelt}
            onSelect={(key) => patch({ sheepBelt: key })}
          />
          <ToggleSwitch checked={extra.showRainfall} onChange={(c) => patch({ showRainfall: c })} label="半环状降水" />
        </ControlSection>
        {state.step === 3 ? (
          <ToggleSwitch checked={extra.mineLayer !== 'off'} onChange={(c) => patch({ mineLayer: c ? 'on' : 'off' })} label="铁矿铁路港口" />
        ) : null}
        <div className="n-readouts">
          <Readout label="场景模式" value={SCENE_MODE_LABEL[extra.sceneMode]} tone="blue" />
          <Readout label="牧羊带" value={SHEEP_BELT_LABEL[extra.sheepBelt] ?? extra.sheepBelt} tone="green" />
          <Readout label="铁矿图层" value={extra.mineLayer === 'off' ? '隐藏' : '显示'} tone="amber" />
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
      zoomTitle="澳大利亚"
    />
  );
}