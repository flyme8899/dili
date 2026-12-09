/**
 * `/usfarm` 美国 · 一张农业带地图
 * 3D 联动：sceneMode, month, selectedBelt, dragCrop, sectionLat
 */
import { useCallback, useMemo, useState } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import { countryOuterRings, ringsInBox } from '@/data/geo/countryOutlines';
import { LAKES_PATH, MISS_PATH, MONTH_NAMES, USA_BELTS, USA_BOUNDS, usaElev, round1 } from './_dataC';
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
  linePath,
  ringPath,
  useWorld7bLab,
} from './_sharedC';

const page = pageBySlug.get('usfarm')!;

const STEPS = ['三部分领土位置', '东西剖面与水系', '农业带拖拽配对', '玉米带农场一年'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['earth', '星空地球', '地球'],
  ['usa', '美国本土', '本土'],
  ['slice', '纬线剖面', '剖面'],
  ['farm', '玉米带农场', '农场'],
];

type SceneMode = 'earth' | 'usa' | 'farm';

const SCENE_MODE_LABEL: Record<SceneMode, string> = {
  earth: '星空地球',
  usa: '美国本土',
  farm: '玉米带农场',
};

interface UsExtra extends Record<string, unknown> {
  sceneMode: SceneMode;
  month: number;
  selectedBelt: string;
  dragCrop: string;
  sectionLat: number;
}

const INITIAL: UsExtra = {
  sceneMode: 'earth',
  month: 7,
  selectedBelt: 'all',
  dragCrop: '',
  sectionLat: 40,
};

const STEP_DEFAULTS: Record<number, Partial<UsExtra>> = {
  0: { sceneMode: 'earth', view: 'earth', month: 7 },
  1: { sceneMode: 'usa', view: 'usa', sectionLat: 40 },
  2: { sceneMode: 'usa', view: 'usa', selectedBelt: 'all', dragCrop: '' },
  3: { sceneMode: 'farm', view: 'farm', month: 7 },
};

const STEP_VIEWS: Record<number, string> = { 0: 'earth', 1: 'usa', 2: 'usa', 3: 'farm' };

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['本土', '#60a878', 'fill'],
    ['阿拉斯加/夏威夷', '#80b0d8', 'dot'],
  ],
  1: [
    ['五大湖', '#4a90c0', 'fill'],
    ['密西西比河', '#5098c8', 'line'],
    ['40°N 剖面', '#88c0e8', 'line'],
  ],
  2: USA_BELTS.map((b) => [b.name, b.color, 'fill'] as LegendItem),
  3: [
    ['玉米生长', '#4a8838', 'fill'],
    ['灌溉枢轴', '#98a8b8', 'line'],
  ],
};

function readExtra(state: LabEngineState): UsExtra {
  const month = typeof state.month === 'number' ? Math.max(1, Math.min(12, Math.round(state.month))) : 7;
  const sm = state.sceneMode;
  const sceneMode: SceneMode = sm === 'farm' || sm === 'usa' ? sm : sm === 'earth' ? 'earth' : 'earth';
  return {
    sceneMode,
    month,
    selectedBelt: typeof state.selectedBelt === 'string' ? state.selectedBelt : 'all',
    dragCrop: typeof state.dragCrop === 'string' ? state.dragCrop : '',
    sectionLat: typeof state.sectionLat === 'number' ? state.sectionLat : 40,
  };
}

function viewToScene(view: string): SceneMode {
  if (view === 'farm') return 'farm';
  if (view === 'usa' || view === 'slice') return 'usa';
  return 'earth';
}

export default function UsfarmLab() {
  const landPath = useMemo(() => {
    const proj = createProj(USA_BOUNDS, 960, 640);
    return ringsInBox(countryOuterRings('840'), USA_BOUNDS)
      .map((ring) => ringPath(ring, proj))
      .join(' ');
  }, []);
  const [dragging, setDragging] = useState<string | null>(null);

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
    (key: string) => {
      syncView(key, {
        sceneMode: viewToScene(key),
        view: key,
        ...(key === 'slice' ? { sectionLat: extra.sectionLat } : {}),
      });
    },
    [syncView, extra.sectionLat],
  );

  const growing = extra.month >= 4 && extra.month <= 9;

  const stage = (
    <StageShell>
      {state.step === 0 ? (
        <div className="w7c-panel">
          <h5>三部分领土（示意）</h5>
          <svg viewBox="0 0 640 120" role="img">
            <circle cx={220} cy={60} r={48} fill="#60a878" opacity={0.35} stroke="#2f261e" />
            <text x={200} y={64} fontSize="12">
              本土 48 州
            </text>
            <circle cx={400} cy={28} r={14} fill="#80b0d8" stroke="#2f261e" />
            <text x={418} y={32} fontSize="11">
              阿拉斯加
            </text>
            <circle cx={520} cy={90} r={10} fill="#80b0d8" stroke="#2f261e" />
            <text x={534} y={94} fontSize="11">
              夏威夷
            </text>
          </svg>
        </div>
      ) : (
        <MapWrap
          legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
          readout={
            <MapReadout
              title="农业带"
              value={extra.selectedBelt === 'all' ? '全部' : USA_BELTS.find((b) => b.key === extra.selectedBelt)?.name ?? extra.selectedBelt}
              sub={state.step === 3 ? (growing ? '玉米生长季' : '收获/休耕') : `剖面 ${round1(extra.sectionLat)}°N`}
            />
          }
        >
          <RegionMap bounds={USA_BOUNDS} landPath={landPath}>
            {({ proj }) => (
              <>
                <path d={linePath(LAKES_PATH, proj)} stroke="#4a90c0" strokeWidth={5} fill="none" opacity={0.7} />
                <path d={linePath(MISS_PATH, proj)} stroke="#5098c8" strokeWidth={2.5} fill="none" />
                <line
                  x1={0}
                  y1={proj.y(extra.sectionLat)}
                  x2={proj.w}
                  y2={proj.y(extra.sectionLat)}
                  stroke="#88c0e8"
                  strokeWidth={state.step === 1 ? 2 : 1}
                  strokeDasharray="5 4"
                />
                {USA_BELTS.map((b) => {
                  const on = extra.selectedBelt === 'all' || extra.selectedBelt === b.key;
                  return (
                    <g
                      key={b.key}
                      onPointerDown={() => state.step === 2 && setDragging(b.crop)}
                      onPointerUp={() => {
                        if (state.step === 2 && dragging) {
                          patch({ selectedBelt: b.key, dragCrop: b.crop });
                          setDragging(null);
                        }
                      }}
                    >
                      <circle
                        cx={proj.x(b.lon)}
                        cy={proj.y(b.lat)}
                        r={on ? 14 : 10}
                        fill={b.color}
                        stroke="#2f261e"
                        strokeWidth={1}
                        opacity={on ? 0.85 : 0.35}
                        style={{ cursor: state.step === 2 ? 'pointer' : 'default' }}
                      />
                      <text x={proj.x(b.lon) + 16} y={proj.y(b.lat) + 4} fontSize="11" fill="#2f261e">
                        {b.name}
                      </text>
                    </g>
                  );
                })}
              </>
            )}
          </RegionMap>
        </MapWrap>
      )}
      {state.step === 1 ? (
        <div className="w7c-panel">
          <h5>东西向剖面（{round1(extra.sectionLat)}°N）</h5>
          <svg viewBox="0 0 640 100" role="img">
            <path
              d={Array.from({ length: 41 }, (_, i) => {
                const lon = -120 + (i / 40) * 54;
                const h = usaElev(lon, extra.sectionLat);
                const x = 30 + (i / 40) * 580;
                const y = 85 - (h / 3000) * 70;
                return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
              }).join('')}
              fill="none"
              stroke="#6a5038"
              strokeWidth={2}
            />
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
              { key: 'usa', label: '美国' },
              { key: 'slice', label: '剖面' },
              { key: 'farm', label: '农场' },
            ]}
            active={state.view}
            onSelect={setView}
          />
        </ControlSection>
        <ControlSection title="月份（农场）">
          <TickSlider label="月份" value={extra.month} min={1} max={12} step={1} unit="月" onChange={(v) => patch({ month: v })} />
        </ControlSection>
        <ControlSection title="农业带">
          <PresetPills
            items={[{ key: 'all', label: '全部' }, ...USA_BELTS.map((b) => ({ key: b.key, label: b.crop }))]}
            active={extra.selectedBelt}
            onSelect={(key) => patch({ selectedBelt: key, dragCrop: USA_BELTS.find((b) => b.key === key)?.crop ?? '' })}
          />
        </ControlSection>
        {state.step === 1 ? (
          <TickSlider
            label="剖面纬线"
            value={extra.sectionLat}
            min={32}
            max={48}
            step={1}
            unit="°N"
            onChange={(v) => {
              patch({ sectionLat: v, sceneMode: 'usa' });
              if (state.view !== 'slice') setView('slice');
            }}
          />
        ) : null}
        <div className="n-readouts">
          <Readout label="场景模式" value={SCENE_MODE_LABEL[extra.sceneMode]} tone="blue" />
          <Readout label="月份" value={MONTH_NAMES[extra.month - 1]} tone="green" />
          <Readout label="配对作物" value={extra.dragCrop || '拖放配对'} tone="amber" />
        </div>
        <NotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra={`${MONTH_NAMES[extra.month - 1]}：${growing ? '玉米带生长旺盛' : '收获与秸秆还田'}`} />}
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
      zoomTitle="美国农业带"
    />
  );
}