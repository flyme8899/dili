/**
 * `/antarctica` 极地地区 · 去南极建科考站
 * 3D 联动：sceneMode, month, stationId, siteLon, siteLat, seaIceYear
 */
import { useCallback, useMemo } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  CHINA_STATIONS,
  MONTH_NAMES,
  arcticIceExtent,
  clamp,
  round1,
  smoothstep,
  type LonLat,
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
  createProj,
  ringPath,
  useWorld7bLab,
} from './_sharedC';

const page = pageBySlug.get('antarctica')!;

const STEPS = ['南北极极点对比', '南极冰盖剖面', '下降风与极地气候', '科考站选址与海冰'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['earth', '星空地球', '地球'],
  ['icecap', '南极冰盖', '冰盖'],
  ['station', '科考站一年', '考察站'],
];

type SceneMode = 'earth' | 'icecap' | 'station';

const SCENE_MODE_LABEL: Record<SceneMode, string> = {
  earth: '星空地球',
  icecap: '南极冰盖',
  station: '科考站一年',
};

interface AntExtra extends Record<string, unknown> {
  sceneMode: SceneMode;
  month: number;
  stationId: string;
  siteLon: number;
  siteLat: number;
  seaIceYear: number;
}

const INITIAL: AntExtra = {
  sceneMode: 'earth',
  month: 1,
  stationId: 'zhongshan',
  siteLon: 12,
  siteLat: -74,
  seaIceYear: 2010,
};

const STEP_DEFAULTS: Record<number, Partial<AntExtra>> = {
  0: { sceneMode: 'earth', view: 'earth', seaIceYear: 2010 },
  1: { sceneMode: 'icecap', view: 'icecap', stationId: 'zhongshan' },
  2: { sceneMode: 'icecap', view: 'icecap', month: 7 },
  3: { sceneMode: 'station', view: 'station', month: 1, stationId: 'zhongshan', seaIceYear: 2010 },
};

const STEP_VIEWS: Record<number, string> = { 0: 'earth', 1: 'icecap', 2: 'icecap', 3: 'station' };

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['南极陆地', '#d0e8f8', 'fill'],
    ['北极海洋', '#4a90c0', 'fill'],
    ['9 月海冰', '#e8f4ff', 'fill'],
  ],
  1: [
    ['冰盖厚度', '#e8f4fc', 'fill'],
    ['基岩', '#8a98a8', 'line'],
    ['中国科考站', '#e85040', 'dot'],
  ],
  2: [
    ['辐射状下降风', '#a0d0f0', 'line'],
    ['南极站', '#e85040', 'dot'],
    ['北极示意', '#6a98c8', 'dot'],
  ],
  3: [
    ['六座中国站', '#e85040', 'dot'],
    ['选址点位', '#c06f17', 'dot'],
    ['海冰年际', '#c0d8f0', 'line'],
  ],
};

const ANT_BOUNDS = { lon0: -180, lon1: 180, lat0: -90, lat1: -58 } as const;

/** 南极海岸简化轮廓（南极上空视角用矩形展开示意） */
const ANTARCTICA_LAND: readonly LonLat[] = [
  [-180, -68],
  [-150, -72],
  [-120, -66],
  [-90, -70],
  [-60, -64],
  [-30, -69],
  [0, -67],
  [30, -71],
  [60, -65],
  [90, -69],
  [120, -66],
  [150, -72],
  [180, -68],
  [160, -74],
  [130, -76],
  [100, -78],
  [60, -80],
  [20, -82],
  [-20, -84],
  [-60, -80],
  [-100, -76],
  [-140, -74],
  [-180, -68],
];

function readExtra(state: LabEngineState): AntExtra {
  const month = typeof state.month === 'number' ? Math.max(1, Math.min(12, Math.round(state.month))) : 1;
  const sm = state.sceneMode;
  const sceneMode: SceneMode = sm === 'station' || sm === 'icecap' ? sm : 'earth';
  return {
    sceneMode,
    month,
    stationId: typeof state.stationId === 'string' ? state.stationId : 'zhongshan',
    siteLon: typeof state.siteLon === 'number' ? state.siteLon : 12,
    siteLat: typeof state.siteLat === 'number' ? state.siteLat : -74,
    seaIceYear: typeof state.seaIceYear === 'number' ? clamp(Math.round(state.seaIceYear), 1979, 2025) : 2010,
  };
}

function viewToScene(view: string): SceneMode {
  if (view === 'station') return 'station';
  if (view === 'icecap') return 'icecap';
  return 'earth';
}

function antIceHeight(lon: number, lat: number): number {
  if (lat > -60) return 0;
  const edge = smoothstep(-72, -62, lat);
  const base = 800 + edge * 3000;
  return base + (Math.sin(lon * 0.08) * 0.5 + 0.5) * 400;
}

function siteClimate(lon: number, lat: number, month: number): { temp: number; wind: number; humidity: string } {
  const ant = lat < 0;
  const summer = ant ? month >= 10 || month <= 2 : month >= 6 && month <= 8;
  let temp = ant ? -58 : -28;
  if (summer) temp += ant ? 28 : 12;
  temp += (Math.abs(lat) - 70) * -0.35;
  temp += Math.sin(lon * 0.05) * 2;
  const wind = ant ? (summer ? 18 : 32) : summer ? 10 : 14;
  return { temp: round1(temp), wind: round1(wind), humidity: '极干燥' };
}

function IcecapProfile({ meridian }: { meridian: number }) {
  const W = 640;
  const H = 140;
  const pts: string[] = [];
  for (let i = 0; i <= 48; i += 1) {
    const lat = -90 + (i / 48) * 32;
    const h = antIceHeight(meridian, lat);
    const x = 40 + (i / 48) * (W - 60);
    const y = H - 24 - (h / 4200) * (H - 48);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return (
    <div className="w7c-panel">
      <h5>穿极冰盖剖面（经线 {round1(meridian)}° · 冰厚可达 2000–4000 m）</h5>
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        <rect x={0} y={0} width={W} height={H} fill="rgba(207,227,234,.35)" />
        <path d={`${pts.join('')}L${W - 20},${H - 20}L40,${H - 20}Z`} fill="#d8ecf8" stroke="#6a90a8" strokeWidth={1.5} />
        <path d={pts.join('')} fill="none" stroke="#2f5f78" strokeWidth={2.5} />
        <text x={44} y={16} fontSize="11" fill="#2f261e">
          冰雪高原 · 边缘冰架
        </text>
      </svg>
    </div>
  );
}

function PolarPairPanel({ seaIceYear }: { seaIceYear: number }) {
  const ice = arcticIceExtent(seaIceYear);
  const rIce = 42 + ice * 28;
  return (
    <div className="w7c-panel">
      <h5>南北极极点对比（南极陆地 · 北极海洋）</h5>
      <svg viewBox="0 0 640 200" role="img">
        <text x={120} y={18} fontSize="12" fill="#2f261e" textAnchor="middle">
          南极上空
        </text>
        <circle cx={120} cy={105} r={78} fill="#cfe3ea" stroke="#5a7a90" strokeWidth={1.5} />
        <ellipse cx={120} cy={105} rx={58} ry={52} fill="#e8f4fc" stroke="#8ab0c8" strokeWidth={1.2} />
        <text x={120} y={110} fontSize="11" fill="#3a5060" textAnchor="middle">
          南极大陆
        </text>
        <text x={120} y={125} fontSize="10" fill="#5a7080" textAnchor="middle">
          酷寒 · 干燥 · 烈风
        </text>

        <text x={480} y={18} fontSize="12" fill="#2f261e" textAnchor="middle">
          北极上空（9 月海冰）
        </text>
        <circle cx={480} cy={105} r={78} fill="#4a88c8" stroke="#2a5880" strokeWidth={1.5} />
        <circle cx={480} cy={105} r={rIce} fill="none" stroke="#e8f4ff" strokeWidth={14} opacity={0.75} />
        <text x={480} y={108} fontSize="11" fill="#e8f4fc" textAnchor="middle">
          北冰洋
        </text>
        <text x={480} y={170} fontSize="11" fill="#2f261e" textAnchor="middle">
          {seaIceYear} 年 9 月海冰范围约 {Math.round(ice * 100)}%（1979 基准）
        </text>
      </svg>
    </div>
  );
}

function SeaIceChart({ year }: { year: number }) {
  const W = 640;
  const H = 100;
  const pts: string[] = [];
  for (let y = 1979; y <= 2025; y += 1) {
    const x = 32 + ((y - 1979) / 46) * (W - 48);
    const v = arcticIceExtent(y);
    const py = H - 16 - v * (H - 32);
    pts.push(`${y === 1979 ? 'M' : 'L'}${x.toFixed(1)},${py.toFixed(1)}`);
  }
  const cx = 32 + ((year - 1979) / 46) * (W - 48);
  const cy = H - 16 - arcticIceExtent(year) * (H - 32);
  return (
    <div className="w7c-panel">
      <h5>北极 9 月海冰面积年际变化（1979–2025）</h5>
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        <rect x={28} y={12} width={W - 40} height={H - 28} fill="rgba(207,227,234,.25)" rx={4} />
        <path d={pts.join('')} fill="none" stroke="#6098b8" strokeWidth={2} />
        <circle cx={cx} cy={cy} r={5} fill="#c06f17" />
        <text x={cx} y={cy - 8} fontSize="10" fill="#c06f17" textAnchor="middle">
          {year}
        </text>
        <text x={32} y={H - 2} fontSize="10" fill="#5a7080">
          1979
        </text>
        <text x={W - 36} y={H - 2} fontSize="10" fill="#5a7080" textAnchor="end">
          2025
        </text>
      </svg>
    </div>
  );
}

function KatabaticWindOverlay({ proj }: { proj: ReturnType<typeof createProj> }) {
  const cx = proj.x(0);
  const cy = proj.y(-82);
  const arrows = Array.from({ length: 12 }, (_, a) => {
    const ang = (a / 12) * Math.PI * 2;
    const len = 36 + (a % 3) * 8;
    return (
      <line
        key={a}
        x1={cx}
        y1={cy}
        x2={cx + Math.cos(ang) * len}
        y2={cy + Math.sin(ang) * len * 0.7}
        stroke="#88c8e8"
        strokeWidth={2}
        markerEnd="url(#w7c-arr)"
      />
    );
  });
  return (
    <g>
      <defs>
        <marker id="w7c-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth={5} markerHeight={5} orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#88c8e8" />
        </marker>
      </defs>
      {arrows}
      <text x={cx} y={cy - 8} fontSize="11" fill="#2f5f78" textAnchor="middle">
        高原冰盖 → 海岸下降风
      </text>
    </g>
  );
}

export default function AntarcticaLab() {
  const landPath = useMemo(() => ringPath(ANTARCTICA_LAND, createProj(ANT_BOUNDS, 960, 520)), []);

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

  const climate = useMemo(
    () => siteClimate(extra.siteLon, extra.siteLat, extra.month),
    [extra.siteLon, extra.siteLat, extra.month],
  );

  const selectedStation = useMemo(
    () => CHINA_STATIONS.find((s) => s.id === extra.stationId) ?? CHINA_STATIONS[1],
    [extra.stationId],
  );

  const onPick = useCallback(
    (lon: number, lat: number, phase: 'down' | 'move' | 'up') => {
      if (phase !== 'down' && phase !== 'move') return;
      if (lat > -58) return;
      if (state.step === 3) {
        patch({ siteLon: round1(lon), siteLat: round1(lat), sceneMode: state.step >= 2 ? extra.sceneMode : 'icecap' });
      } else if (state.step === 1 || state.step === 2) {
        patch({ siteLon: round1(lon), siteLat: round1(lat), sceneMode: 'icecap' });
      }
    },
    [patch, state.step, extra.sceneMode],
  );

  const stage = (
    <StageShell>
      {state.step === 0 ? (
        <PolarPairPanel seaIceYear={extra.seaIceYear} />
      ) : (
        <MapWrap
          legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
          readout={
            <MapReadout
              title={state.step === 2 ? '下降风' : state.step === 3 ? '选址气候' : '冰盖高程'}
              value={state.step >= 2 ? `${climate.wind} m/s` : `${Math.round(antIceHeight(extra.siteLon, extra.siteLat))} m`}
              sub={
                state.step >= 2
                  ? `${climate.temp}°C · ${climate.humidity}`
                  : selectedStation.name
              }
            />
          }
        >
          <RegionMap bounds={ANT_BOUNDS} landPath={landPath} height={520} pickable={state.step >= 1} onPick={onPick}>
            {({ proj }) => (
              <>
                {CHINA_STATIONS.map((st) => (
                  <g key={st.id}>
                    <circle
                      cx={proj.x(st.lon)}
                      cy={proj.y(st.lat)}
                      r={extra.stationId === st.id ? 8 : 5}
                      fill={st.lat > 0 ? '#6a98c8' : '#e85040'}
                      stroke="#fff"
                      strokeWidth={1}
                      style={{ cursor: 'pointer' }}
                      onClick={() =>
                        patch({
                          stationId: st.id,
                          siteLon: st.lon,
                          siteLat: st.lat,
                          sceneMode: st.lat > 0 ? 'earth' : state.step === 3 ? 'station' : 'icecap',
                        })
                      }
                    />
                    <text x={proj.x(st.lon) + 6} y={proj.y(st.lat) - 4} fontSize="10" fill="#2f261e">
                      {st.name}
                    </text>
                  </g>
                ))}
                {state.step >= 3 ? (
                  <circle
                    cx={proj.x(extra.siteLon)}
                    cy={proj.y(extra.siteLat)}
                    r={7}
                    fill="none"
                    stroke="#c06f17"
                    strokeWidth={2}
                    strokeDasharray="4 3"
                  />
                ) : null}
                {state.step === 2 ? <KatabaticWindOverlay proj={proj} /> : null}
              </>
            )}
          </RegionMap>
        </MapWrap>
      )}
      {state.step === 1 ? <IcecapProfile meridian={extra.siteLon} /> : null}
      {state.step === 2 ? (
        <div className="w7c-panel">
          <h5>南北极气候站对比（示意）</h5>
          <svg viewBox="0 0 640 96" role="img">
            <text x={8} y={20} fontSize="11" fill="#2f261e">
              南极（中山站附近）
            </text>
            <text x={220} y={20} fontSize="11" fill="#2f261e">
              {climate.temp}°C · 风速 {climate.wind} m/s
            </text>
            <text x={8} y={48} fontSize="11" fill="#2f261e">
              北极（黄河站）
            </text>
            <text x={220} y={48} fontSize="11" fill="#2f261e">
              {siteClimate(11.25, 78.92, extra.month).temp}°C ·{' '}
              {siteClimate(11.25, 78.92, extra.month).wind} m/s
            </text>
          </svg>
        </div>
      ) : null}
      {state.step === 3 ? (
        <>
          <SeaIceChart year={extra.seaIceYear} />
          <div className="w7c-panel">
            <h5>生灵与考察窗口</h5>
            <svg viewBox="0 0 640 88" role="img">
              <text x={12} y={22} fontSize="11" fill="#2f261e">
                🐧 南极企鹅 · 可选当地夏季（约 11–次年 2 月）出海考察
              </text>
              <text x={12} y={44} fontSize="11" fill="#2f261e">
                🐻‍❄️ 北极熊与因纽特人生活在北极；我国冬季常是南极有益于科考的暖季
              </text>
            </svg>
          </div>
        </>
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
              { key: 'icecap', label: '冰盖' },
              { key: 'station', label: '考察站' },
            ]}
            active={state.view}
            onSelect={setView}
          />
        </ControlSection>
        <TickSlider
          label="月份"
          value={extra.month}
          min={1}
          max={12}
          step={1}
          unit="月"
          onChange={(v) => patch({ month: v, sceneMode: state.step === 3 ? 'station' : extra.sceneMode })}
        />
        {state.step === 0 || state.step === 3 ? (
          <TickSlider
            label="海冰年份"
            value={extra.seaIceYear}
            min={1979}
            max={2025}
            step={1}
            unit="年"
            onChange={(v) => {
              patch({ seaIceYear: v, sceneMode: 'earth' });
              if (state.view !== 'earth') setView('earth');
            }}
          />
        ) : null}
        <ControlSection title="中国科考站">
          <PresetPills
            items={CHINA_STATIONS.map((s) => ({ key: s.id, label: s.name }))}
            active={extra.stationId}
            onSelect={(id) => {
              const st = CHINA_STATIONS.find((s) => s.id === id);
              if (st) {
                const nextMode = st.lat > 0 ? 'earth' : id === extra.stationId ? extra.sceneMode : 'icecap';
                patch({
                  stationId: id,
                  siteLon: st.lon,
                  siteLat: st.lat,
                  sceneMode: nextMode,
                });
                if (state.view !== nextMode) setView(nextMode);
              }
            }}
          />
        </ControlSection>
        <div className="n-readouts">
          <Readout label="场景模式" value={SCENE_MODE_LABEL[extra.sceneMode]} tone="blue" />
          <Readout label="科考站" value={selectedStation.name} tone="green" />
          <Readout label="选址经度" value={`${round1(extra.siteLon)}°`} tone="amber" />
          <Readout label="选址纬度" value={`${round1(extra.siteLat)}°`} tone="amber" />
          <Readout label="月份" value={MONTH_NAMES[extra.month - 1]} tone="green" />
          <Readout label="海冰年份" value={`${extra.seaIceYear}`} unit="年" tone="blue" />
        </div>
        <NotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="点击南极地图可模拟选址，读气温与风速。" />}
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
      zoomTitle="极地地区"
    />
  );
}