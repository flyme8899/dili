/**
 * `/asiarivers` 亚洲河流与季风 · 2D（Wave 2-2D-A）
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import { LessonNotesHead, LessonPager, LessonPoints, LessonQuiz, LessonThink, boolOf, numOf, strOf } from '@/labs/7a/_lessonKit';
import { ASIA_LAT0, ASIA_LAT1, ASIA_LON0, ASIA_LON1, ASIA_RIVERS, asiaElevM } from './_dataA';
import {
  AsiaLessonBook,
  ASIA_PROJ,
  BLUE,
  GOLD,
  GREEN,
  INK,
  MapStage,
  ReadoutChips,
  RED,
  asiaPath,
  invertLonLat,
  projectXY,
  svgLabel,
  useAsiaLab,
  useTerrainBg,
} from './_sharedA';

const page = pageBySlug.get('asiarivers')!;

const STEPS = ['地形剖切', '高原倒水', '气候类型', '冬夏季风'] as const;

const VIEWS: TheaterViewOption[] = [
  ['overview', '亚洲全景', '全景'],
  ['slice', '剖切面', '剖切'],
  ['monsoon', '季风场', '季风'],
  ['eastAsia', '东亚', '东亚'],
];

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { sliceAxis: 'lat', slicePos: 30, pourPoint: null, month: 7, showRivers: true, climateOverlay: false, view: 'slice' },
  1: { sliceAxis: 'lat', slicePos: 30, pourPoint: { lon: 88, lat: 32 }, month: 7, showRivers: true, climateOverlay: false, view: 'overview' },
  2: { sliceAxis: 'lat', slicePos: 30, pourPoint: null, month: 7, showRivers: true, climateOverlay: true, view: 'overview' },
  3: { sliceAxis: 'lat', slicePos: 30, pourPoint: null, month: 7, showRivers: true, climateOverlay: false, view: 'monsoon' },
};

const STEP_VIEWS: Record<number, string> = { 0: 'slice', 1: 'overview', 2: 'overview', 3: 'monsoon' };

const CLIMATE_ZONES = [
  { key: 'monsoon', name: '季风气候', color: '#3aa88a' },
  { key: 'continental', name: '大陆性', color: '#8a9bb0' },
  { key: 'desert', name: '热带沙漠', color: '#d8b36a' },
  { key: 'med', name: '地中海', color: '#6f9acd' },
  { key: 'arctic', name: '寒带', color: '#b8d4e8' },
] as const;

function profileAt(axis: string, pos: number): Array<{ lon: number; lat: number; h: number }> {
  const pts: Array<{ lon: number; lat: number; h: number }> = [];
  if (axis === 'lon') {
    for (let i = 0; i <= 40; i += 1) {
      const lat = ASIA_LAT0 + (i / 40) * (ASIA_LAT1 - ASIA_LAT0);
      pts.push({ lon: pos, lat, h: asiaElevM(pos, lat) });
    }
  } else {
    for (let i = 0; i <= 40; i += 1) {
      const lon = ASIA_LON0 + (i / 40) * (ASIA_LON1 - ASIA_LON0);
      pts.push({ lon, lat: pos, h: asiaElevM(lon, pos) });
    }
  }
  return pts;
}

export default function AsiariversLab() {
  const playRef = useRef<() => void>(() => undefined);
  const onResetRef = useRef<() => void>(() => undefined);
  const lab = useAsiaLab({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: STEP_DEFAULTS[0],
    stepDefaults: STEP_DEFAULTS,
    stepViews: STEP_VIEWS,
    onPlay: () => playRef.current(),
    onReset: () => onResetRef.current(),
    legend: (step): ReadonlyArray<LegendItem> => {
      if (step === 0) return [['剖面线', RED, 'line'], ['海拔', GREEN, 'fill']];
      if (step === 1) return [['河流', BLUE, 'line'], ['倒水点', GOLD, 'dot']];
      if (step === 2) return [['气候图例', GREEN, 'fill']];
      return [['夏季风', GREEN, 'line'], ['冬季风', BLUE, 'line']];
    },
  });

  const { runtime, bridge, displayState, togglePlay } = lab;
  const { state, patchExtra, paused2d, engine } = runtime;
  const patchRef = useRef(patchExtra);
  patchRef.current = patchExtra;
  playRef.current = () => engine.togglePlay?.();
  onResetRef.current = () => {
    patchRef.current(STEP_DEFAULTS[state.step] ?? STEP_DEFAULTS[0]);
    engine.setView(STEP_VIEWS[state.step] ?? 'overview');
  };

  useEffect(() => {
    if (!state.play) return undefined;
    const timer = window.setInterval(() => {
      const s = engine.state;
      if (s.step === 3) {
        const m = numOf(s, 'month', 7);
        patchRef.current({ month: m >= 12 ? 1 : m + 1 });
        return;
      }
      if (s.step === 0) {
        const axis = strOf(s, 'sliceAxis', 'lat');
        const pos = numOf(s, 'slicePos', axis === 'lon' ? 80 : 30);
        const min = axis === 'lon' ? 50 : -5;
        const max = axis === 'lon' ? 140 : 52;
        patchRef.current({ slicePos: pos >= max ? min : pos + 1 });
        return;
      }
      if (s.step === 1) {
        const lon = 88 + Math.sin(Date.now() / 900) * 6;
        const lat = 32 + Math.cos(Date.now() / 700) * 4;
        patchRef.current({ pourPoint: { lon, lat } });
      }
    }, state.step === 1 ? 80 : 700);
    return () => window.clearInterval(timer);
  }, [state.play, state.step, engine]);

  const onPick = useCallback(
    (lon: number, lat: number, hitId?: string) => {
      if (hitId === 'pour' || (hitId === 'terrain' && asiaElevM(lon, lat) > 1200)) {
        patchExtra({ pourPoint: { lon, lat } });
      }
    },
    [patchExtra],
  );

  const bridgeWithPick = useMemo(
    () => ({
      ...bridge,
      get state() {
        return bridge.state;
      },
      pickAt3d: onPick,
    }),
    [bridge, onPick],
  );

  const sliceAxis = strOf(state, 'sliceAxis', 'lat');
  const slicePos = numOf(state, 'slicePos', sliceAxis === 'lon' ? 80 : 30);
  const month = numOf(state, 'month', 7);
  const showRivers = boolOf(state, 'showRivers', true);
  const climateOverlay = boolOf(state, 'climateOverlay', false);
  const pourPoint = state.pourPoint as { lon?: number; lat?: number } | null | undefined;

  const bg = useTerrainBg([climateOverlay], ASIA_LON0, ASIA_LON1, ASIA_LAT0, ASIA_LAT1, asiaElevM);
  const profile = useMemo(() => profileAt(sliceAxis, slicePos), [sliceAxis, slicePos]);

  const onMapClick = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      const ll = invertLonLat(ASIA_PROJ, e as unknown as React.PointerEvent<SVGSVGElement>);
      if (!ll) return;
      if (state.step === 1 && asiaElevM(ll.lon, ll.lat) > 1200) {
        patchExtra({ pourPoint: { lon: ll.lon, lat: ll.lat } });
      }
    },
    [patchExtra, state.step],
  );

  const profilePoly = useMemo(() => {
    const top = profile.map((pt, i) => {
      const x = 520 + (i / 40) * 180;
      const y = 140 - (pt.h / 6000) * 90;
      return `${x},${y}`;
    });
  const base = `520,140 ${top.join(' ')} 700,140`;
    return base;
  }, [profile]);

  const stage = (
    <MapStage
      paused={paused2d}
      footer={
        <ReadoutChips
          items={[
            { label: '剖切', value: sliceAxis === 'lon' ? `经线 ${slicePos.toFixed(0)}°E` : `纬线 ${slicePos.toFixed(0)}°N` },
            { label: '月份', value: `${month} 月` },
          ]}
        />
      }
    >
      <svg viewBox="0 0 720 400" onClick={onMapClick} style={{ cursor: state.step === 1 ? 'crosshair' : 'default' }}>
        <image href={bg} x="0" y="0" width="720" height="400" preserveAspectRatio="xMidYMid slice" opacity={climateOverlay ? 0.75 : 1} />
        <path d={asiaPath({ type: 'Sphere' }) ?? ''} fill="none" stroke={INK} strokeWidth="0.8" opacity="0.35" />
        {showRivers
          ? ASIA_RIVERS.map((r) => {
              const pts = r.pts.map(([lon, lat]) => projectXY(ASIA_PROJ, lon, lat)).filter(Boolean) as [number, number][];
              if (pts.length < 2) return null;
              const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
              return <path key={r.key} d={d} fill="none" stroke={BLUE} strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />;
            })
          : null}
        {pourPoint && typeof pourPoint.lon === 'number'
          ? (() => {
              const p = projectXY(ASIA_PROJ, pourPoint.lon!, pourPoint.lat ?? 32);
              if (!p) return null;
              return (
                <g>
                  <circle cx={p[0]} cy={p[1]} r="8" fill={RED} opacity="0.85" />
                  <text x={p[0]} y={p[1] - 12} textAnchor="middle" fontSize="10" fill={INK} style={svgLabel}>
                    倒水点
                  </text>
                </g>
              );
            })()
          : null}
        {(state.step === 0 || state.step === 3) && sliceAxis === 'lat'
          ? (() => {
              const y = projectXY(ASIA_PROJ, 95, slicePos)?.[1];
              if (y == null) return null;
              return <line x1="20" x2="700" y1={y} y2={y} stroke={RED} strokeWidth="1.6" strokeDasharray="6 4" />;
            })()
          : null}
        {state.step === 3 ? (
          <g opacity="0.55">
            <defs>
              <marker id="arr7b" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill={GREEN} />
              </marker>
            </defs>
            {Array.from({ length: 18 }, (_, i) => {
              const lon = 70 + i * 4;
              const lat = month >= 4 && month <= 9 ? 12 + (i % 6) : 38 - (i % 8);
              const p = projectXY(ASIA_PROJ, lon, lat);
              if (!p) return null;
              const dx = month >= 4 && month <= 9 ? 22 : -18;
              const dy = month >= 4 && month <= 9 ? -12 : 10;
              return (
                <line
                  key={i}
                  x1={p[0]}
                  y1={p[1]}
                  x2={p[0] + dx}
                  y2={p[1] + dy}
                  stroke={month >= 4 && month <= 9 ? GREEN : BLUE}
                  strokeWidth="1.4"
                  markerEnd="url(#arr7b)"
                />
              );
            })}
          </g>
        ) : null}
        {state.step === 0 ? (
          <g>
            <text x="520" y="52" fontSize="11" fill={INK} style={svgLabel}>
              海拔剖面
            </text>
            <polygon points={profilePoly} fill="rgba(61,122,79,.28)" stroke={GREEN} strokeWidth="1.2" />
          </g>
        ) : null}
        {state.step === 2 ? (
          <g transform="translate(24 320)">
            {CLIMATE_ZONES.map((z, i) => (
              <text key={z.key} x={i * 108} y="0" fontSize="10" fill={z.color} style={svgLabel}>
                ■ {z.name}
              </text>
            ))}
          </g>
        ) : null}
      </svg>
    </MapStage>
  );

  const notes = (
    <>
      <LessonNotesHead step={state.step} total={STEPS.length} title={STEPS[state.step]} lead={page.sub} />
      <div className="n-body">
      <ControlSection title="控制台">
        <Readout label="剖切方向" value={sliceAxis === 'lon' ? '沿经线' : '沿纬线'} />
        <PresetPills
          items={[
            { key: 'lat', label: '沿纬线' },
            { key: 'lon', label: '沿经线' },
          ]}
          active={sliceAxis}
          onSelect={(key) => {
            const vk = key === 'lat' ? 'slice' : 'overview';
            patchExtra({ sliceAxis: key, slicePos: key === 'lon' ? 80 : 30 });
            engine.setView(vk);
          }}
        />
        <TickSlider
          label={sliceAxis === 'lon' ? '经度 (°E)' : '纬度 (°N)'}
          min={sliceAxis === 'lon' ? 50 : -5}
          max={sliceAxis === 'lon' ? 140 : 52}
          step={1}
          value={slicePos}
          onChange={(v) => patchExtra({ slicePos: v })}
        />
        <ToggleSwitch label="显示河流" checked={showRivers} onChange={(v) => patchExtra({ showRivers: v })} />
        <ToggleSwitch label="气候叠图" checked={climateOverlay} onChange={(v) => patchExtra({ climateOverlay: v })} />
        <TickSlider label="月份" min={1} max={12} step={1} value={month} onChange={(v) => patchExtra({ month: v })} />
        <Readout label="倒水点" value={pourPoint?.lon ? `${pourPoint.lat?.toFixed(1)}°N, ${pourPoint.lon?.toFixed(1)}°E` : '点击高原'} />
        <Readout label="3D 视角" value={state.view} />
        <PresetPills
          items={VIEWS.map(([key, label]) => ({ key, label }))}
          active={state.view}
          onSelect={(key) => engine.setView(key)}
        />
      </ControlSection>
      <LessonPoints page={page} step={state.step} />
      <LessonThink page={page} />
      <LessonQuiz page={page} />
      </div>
      <LessonPager step={state.step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return (
    <AsiaLessonBook
      runtime={runtime}
      views={VIEWS}
      bridge={bridgeWithPick}
      displayState={displayState}
      stage={stage}
      notes={notes}
      onTogglePlay={togglePlay}
    />
  );
}