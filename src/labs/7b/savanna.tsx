/**
 * `/savanna` 撒哈拉以南非洲 · 草原上的大迁徙
 * 3D 联动：sceneMode, sectionLat, month, play, showMigration, tradeLayer
 */
import { useCallback, useEffect, useMemo } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  AFRICA_BOUNDS,
  AFRICA_LAND,
  MIGRATION_T_BY_MONTH,
  MONTH_NAMES,
  RAIL_CAF,
  RIFT_VALLEY,
  SAVANNA_EXPORTS,
  africaElev,
  itczLatAfrica,
  round1,
  savannaGrassColor,
  savannaGrassPhenology,
} from './_dataC';
import {
  MapLegend,
  MapReadout,
  MapWrap,
  NotesTail,
  RegionMap,
  StageShell,
  ThinkBlock,
  World7bShell,
  linePath,
  ringPath,
  createProj,
  useWorld7bLab,
} from './_sharedC';

const page = pageBySlug.get('savanna')!;

const STEPS = ['高原大陆与裂谷剖面', '气候南北对称与大迁徙', '人口与环境数据', '初级产品与中非铁路'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['africa', '非洲地形', '非洲'],
  ['rift', '东非大裂谷', '裂谷'],
  ['serengeti', '塞伦盖蒂草原', '草原'],
];

type SceneMode = 'africa' | 'serengeti';

const SCENE_MODE_LABEL: Record<SceneMode, string> = {
  africa: '非洲地形',
  serengeti: '塞伦盖蒂草原',
};

interface SavannaExtra extends Record<string, unknown> {
  sceneMode: SceneMode;
  sectionLat: number;
  month: number;
  showMigration: boolean;
  tradeLayer: string;
}

const INITIAL: SavannaExtra = {
  sceneMode: 'africa',
  sectionLat: -2,
  month: 6,
  showMigration: true,
  tradeLayer: 'rail',
};

const STEP_DEFAULTS: Record<number, Partial<SavannaExtra>> = {
  0: { sceneMode: 'africa', view: 'africa', sectionLat: -2, month: 6 } as Partial<SavannaExtra>,
  1: { sceneMode: 'serengeti', view: 'serengeti', month: 7, showMigration: true } as Partial<SavannaExtra>,
  2: { sceneMode: 'africa', view: 'africa', month: 6 } as Partial<SavannaExtra>,
  3: { sceneMode: 'africa', view: 'rift', tradeLayer: 'rail' } as Partial<SavannaExtra>,
};

const STEP_VIEWS: Record<number, string> = { 0: 'africa', 1: 'serengeti', 2: 'africa', 3: 'rift' };

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['东非大裂谷', '#8a4030', 'line'],
    ['乞力马扎罗', '#e8f0f8', 'dot'],
    ['剖面纬线', '#88b8d8', 'line'],
  ],
  1: [
    ['雨带', '#4a88c8', 'fill'],
    ['角马迁徙', '#3a3028', 'dot'],
    ['草场干湿', '#4a7a38', 'fill'],
  ],
  2: [
    ['人口压力', '#c06f17', 'fill'],
    ['粮食安全', '#b23a38', 'dot'],
    ['荒漠化', '#c4a858', 'line'],
  ],
  3: [
    ['蒙内铁路', '#d85040', 'line'],
    ['出口初级产品', '#c9771a', 'dot'],
  ],
};

function readExtra(state: LabEngineState): SavannaExtra {
  const month = typeof state.month === 'number' ? Math.max(1, Math.min(12, Math.round(state.month))) : 6;
  const sceneMode: SceneMode = state.sceneMode === 'serengeti' ? 'serengeti' : 'africa';
  return {
    sceneMode,
    sectionLat: typeof state.sectionLat === 'number' ? state.sectionLat : -2,
    month,
    showMigration: state.showMigration !== false,
    tradeLayer: typeof state.tradeLayer === 'string' ? state.tradeLayer : 'rail',
  };
}

function viewToScene(view: string): SceneMode {
  return view === 'serengeti' ? 'serengeti' : 'africa';
}

function ProfilePanel({ lat }: { lat: number }) {
  const W = 640;
  const H = 120;
  const pts: string[] = [];
  for (let i = 0; i <= 40; i += 1) {
    const lon = 15 + (i / 40) * 30;
    const h = africaElev(lon, lat);
    const x = 40 + (i / 40) * (W - 60);
    const y = H - 20 - (h / 6000) * (H - 40);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return (
    <div className="w7c-panel">
      <h5>东西向剖面（纬线 {round1(lat)}°）</h5>
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        <rect x={0} y={0} width={W} height={H} fill="rgba(207,227,234,.35)" />
        <path d={pts.join('')} fill="none" stroke="#6a5038" strokeWidth={2.5} />
        <text x={40} y={16} fontSize="11" fill="#2f261e">
          东非高原 · 裂谷 · 乞力马扎罗示意
        </text>
      </svg>
    </div>
  );
}

export default function SavannaLab() {
  const landPath = useMemo(() => ringPath(AFRICA_LAND, createProj(AFRICA_BOUNDS, 960, 640)), []);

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
      syncView(key, { sceneMode: viewToScene(key), view: key });
    },
    [syncView],
  );

  const migrationT = useMemo(() => MIGRATION_T_BY_MONTH[extra.month - 1] ?? 0.5, [extra.month]);

  useEffect(() => {
    if (!state.play) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const m = typeof engine.state.month === 'number' ? Math.round(engine.state.month) : 6;
      patch({ month: m >= 12 ? 1 : m + 1 });
    }, 900);
    return () => window.clearInterval(timer);
  }, [state.play, engine, patch]);

  useEffect(() => {
    if (state.play) engine.patchState?.({ play: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step]);

  const itcz = itczLatAfrica(extra.month);

  const onPick = useCallback(
    (lon: number, lat: number, phase: 'down' | 'move' | 'up') => {
      if (phase !== 'move' && phase !== 'down') return;
      if (state.step === 0) patch({ sectionLat: round1(lat), sceneMode: 'africa' });
    },
    [patch, state.step],
  );

  const stage = (
    <StageShell>
      <MapWrap
        legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
        readout={
          <MapReadout
            title={state.step === 1 ? '塞伦盖蒂草场' : '剖面纬度'}
            value={state.step === 1 ? savannaGrassPhenology(extra.month) : `${round1(extra.sectionLat)}°`}
            sub={state.step === 1 ? `${MONTH_NAMES[extra.month - 1]} ${extra.showMigration ? '迁徙开启' : ''}` : '拖动地图改剖面'}
          />
        }
      >
        <RegionMap bounds={AFRICA_BOUNDS} landPath={landPath} onPick={state.step <= 1 ? onPick : undefined} pickable={state.step <= 1}>
          {({ proj, clipId }) => (
            <>
              <g clipPath={`url(#${clipId})`}>
                <path d={linePath(RIFT_VALLEY, proj)} stroke="#8a4030" strokeWidth={3} fill="none" />
                {extra.tradeLayer !== 'off' ? (
                  <path d={linePath(RAIL_CAF, proj)} stroke="#d85040" strokeWidth={2.5} fill="none" strokeDasharray="6 4" />
                ) : null}
              </g>
              <line
                x1={0}
                y1={proj.y(extra.sectionLat)}
                x2={proj.w}
                y2={proj.y(extra.sectionLat)}
                stroke="#88b8d8"
                strokeWidth={state.step === 0 ? 2 : 0.8}
                strokeDasharray="4 3"
                opacity={0.75}
              />
              {state.step === 0 ? (
                <circle cx={proj.x(37.35)} cy={proj.y(-3.07)} r={6} fill="#e8f0f8" stroke="#2f261e" strokeWidth={1.2} />
              ) : null}
              {state.step >= 1 ? (
                <>
                  <rect
                    x={proj.x(32)}
                    y={proj.y(itcz + 8)}
                    width={proj.x(42) - proj.x(32)}
                    height={proj.y(itcz - 8) - proj.y(itcz + 8)}
                    fill="#4a88c8"
                    opacity={0.25}
                  />
                  <text x={proj.x(36)} y={proj.y(itcz) - 6} fontSize="12" fill="#2b67a3">
                    {MONTH_NAMES[extra.month - 1]} 雨带 ~{round1(itcz)}°
                  </text>
                  {extra.showMigration ? (
                    <g>
                      <ellipse
                        cx={proj.x(35.5)}
                        cy={proj.y(-2.5)}
                        rx={28 + migrationT * 14}
                        ry={18}
                        fill="none"
                        stroke="#3a3028"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                      />
                      <text x={proj.x(35)} y={proj.y(-1)} fontSize="11" fill="#3a3028">
                        角马迁徙示意
                      </text>
                    </g>
                  ) : null}
                  <rect x={proj.x(33)} y={proj.y(-4)} width={24} height={14} fill={savannaGrassColor(extra.month)} opacity={0.65} rx={2} />
                </>
              ) : null}
            </>
          )}
        </RegionMap>
      </MapWrap>
      {state.step === 0 ? <ProfilePanel lat={extra.sectionLat} /> : null}
      {state.step === 2 ? (
        <div className="w7c-panel">
          <h5>人口 · 粮食 · 荒漠化 · 毁林（示意联动）</h5>
          <svg viewBox="0 0 640 100" role="img">
            {[
              ['人口增长', 85, '#c06f17'],
              ['粮食缺口', 52, '#b23a38'],
              ['荒漠化', 38, '#c4a858'],
              ['毁林', 28, '#6a5038'],
            ].map(([label, w, c], i) => (
              <g key={label as string} transform={`translate(0,${i * 22})`}>
                <text x={4} y={14} fontSize="11" fill="#2f261e">
                  {label as string}
                </text>
                <rect x={88} y={4} width={w as number} height={12} fill={c as string} rx={2} />
              </g>
            ))}
          </svg>
        </div>
      ) : null}
      {state.step === 3 ? (
        <div className="w7c-panel">
          <h5>主要出口初级产品</h5>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {SAVANNA_EXPORTS.map((row) => (
              <span key={row.country} className="w7c-chip on">
                {row.country} · {row.product}
              </span>
            ))}
          </div>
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
        <ControlSection title="3D 场景" note="与剧场视角同步">
          <PresetPills
            items={[
              { key: 'africa', label: '非洲地形' },
              { key: 'rift', label: '裂谷' },
              { key: 'serengeti', label: '塞伦盖蒂' },
            ]}
            active={state.view}
            onSelect={setView}
          />
        </ControlSection>

        <ControlSection title="月份与迁徙" note={state.play ? '播放中' : '拖动看干湿季'}>
          <TickSlider label="月份" value={extra.month} min={1} max={12} step={1} unit="月" onChange={(v) => patch({ month: v })} />
          <button type="button" className={`w7c-chip${state.play ? ' on' : ''}`} onClick={() => engine.togglePlay?.()}>
            {state.play ? '暂停' : '播放迁徙'}
          </button>
          <ToggleSwitch
            checked={extra.showMigration}
            onChange={(checked) => patch({ showMigration: checked })}
            label="显示角马大迁徙"
          />
        </ControlSection>

        {state.step === 0 ? (
          <ControlSection title="剖面纬线" note="与 3D 切片一致">
            <TickSlider
              label="剖面纬线"
              value={extra.sectionLat}
              min={-12}
              max={12}
              step={0.5}
              unit="°"
              onChange={(v) => patch({ sectionLat: v, sceneMode: 'africa' })}
            />
          </ControlSection>
        ) : null}

        {state.step === 3 ? (
          <ControlSection title="贸易图层">
            <PresetPills
              items={[
                { key: 'rail', label: '铁路' },
                { key: 'off', label: '隐藏' },
              ]}
              active={extra.tradeLayer}
              onSelect={(key) => patch({ tradeLayer: key })}
            />
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="场景模式" value={SCENE_MODE_LABEL[extra.sceneMode]} tone="blue" />
          <Readout label="月份" value={MONTH_NAMES[extra.month - 1]} tone="green" />
          <Readout label="剖面纬线" value={`${round1(extra.sectionLat)}°`} tone="amber" />
        </div>

        <NotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="热带草原气候全年高温、分干湿两季；东非动物随雨带和草场逐月迁徙。" />}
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
      zoomTitle="撒哈拉以南非洲"
    />
  );
}