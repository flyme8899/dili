/**
 * `/asia` 世界第一大洲 · 2D 交互（Wave 2-2D-A）
 * 3D 联动：boundaryFocus · subregion · showLatBands · view(asia|ural|suez|bering)
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import land110m from 'world-atlas/land-110m.json';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import {
  LessonNotesHead,
  LessonPager,
  LessonPoints,
  LessonQuiz,
  LessonThink,
  boolOf,
  strOf,
} from '@/labs/7a/_lessonKit';
import {
  ASIA_BOUNDARIES,
  ASIA_SUBREGIONS,
  CONTINENT_SHAPES,
} from './_dataA';
import {
  AsiaLessonBook,
  BLUE,
  GOLD,
  GREEN,
  INK,
  MapStage,
  ReadoutChips,
  RED,
  SOFT,
  WORLD_PROJ,
  projectXY,
  svgLabel,
  useAsiaLab,
  worldPath,
} from './_sharedA';

const page = pageBySlug.get('asia')!;

const STEPS = ['七大洲叠图比面积', '四半球与经纬网', '三大分界放大镜', '亚洲六大地带'] as const;

const VIEWS: TheaterViewOption[] = [
  ['asia', '看亚洲全貌', '亚洲'],
  ['ural', '亚欧分界', '乌拉尔'],
  ['suez', '亚非分界', '苏伊士'],
  ['bering', '白令海峡', '白令'],
];

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { overlayContinent: 'asia', boundaryFocus: '', subregion: '', showLatBands: false, view: 'asia' },
  1: { overlayContinent: '', boundaryFocus: '', subregion: '', showLatBands: true, view: 'asia' },
  2: { overlayContinent: '', boundaryFocus: 'eurasia', subregion: '', showLatBands: true, view: 'ural' },
  3: { overlayContinent: '', boundaryFocus: '', subregion: 'east', showLatBands: true, view: 'asia' },
};

const STEP_VIEWS: Record<number, string> = {
  0: 'asia',
  1: 'asia',
  2: 'ural',
  3: 'asia',
};

function ellPath(cx: number, cy: number, rx: number, ry: number): string {
  return `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
}

const LAND_D =
  worldPath(
    feature(
      land110m as unknown as Topology,
      (land110m as unknown as { objects: { land: GeometryCollection } }).objects.land,
    ) as never,
  ) ?? '';

const CONTINENT_KEYS = CONTINENT_SHAPES.map((c) => c.key);
const BOUNDARY_KEYS = ASIA_BOUNDARIES.map((b) => b.key);
const SUBREGION_KEYS = ASIA_SUBREGIONS.map((r) => r.key);

export default function AsiaLab() {
  const playRef = useRef<() => void>(() => undefined);
  const onResetRef = useRef<() => void>(() => undefined);
  const onPick = useCallback(
    (lon: number, lat: number, hitId?: string) => {
      if (hitId === 'asia') return;
    },
    [],
  );

  const lab = useAsiaLab({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: STEP_DEFAULTS[0],
    stepDefaults: STEP_DEFAULTS,
    stepViews: STEP_VIEWS,
    onPick,
    onPlay: () => playRef.current(),
    onReset: () => onResetRef.current(),
    legend: (step): ReadonlyArray<LegendItem> => {
      if (step === 0) return [['叠图面积', GOLD, 'fill'], ['当前洲', RED, 'line']];
      if (step === 1) return [['回归线', '#e5b45a', 'line'], ['极圈', BLUE, 'dash']];
      if (step === 2) return [['分界弧', RED, 'line'], ['放大镜', GOLD, 'dot']];
      return [['六分区', GREEN, 'fill'], ['当前分区', RED, 'dot']];
    },
  });

  const { runtime, bridge, displayState, togglePlay } = lab;
  const { state, patchExtra, paused2d, engine } = runtime;
  const patchRef = useRef(patchExtra);
  patchRef.current = patchExtra;
  playRef.current = () => engine.togglePlay?.();
  onResetRef.current = () => {
    patchRef.current(STEP_DEFAULTS[0]);
    engine.setView(STEP_VIEWS[0] ?? 'asia');
  };

  useEffect(() => {
    if (!state.play) return undefined;
    let idx = 0;
    const timer = window.setInterval(() => {
      if (state.step === 0) {
        const key = CONTINENT_KEYS[idx % CONTINENT_KEYS.length];
        patchRef.current({ overlayContinent: key });
        idx += 1;
      } else if (state.step === 2) {
        const key = BOUNDARY_KEYS[idx % BOUNDARY_KEYS.length];
        const view = key === 'eurasia' ? 'ural' : key === 'africa' ? 'suez' : 'bering';
        patchRef.current({ boundaryFocus: key });
        engine.setView(view);
        idx += 1;
      } else if (state.step === 3) {
        const key = SUBREGION_KEYS[idx % SUBREGION_KEYS.length];
        patchRef.current({ subregion: key });
        idx += 1;
      } else {
        patchRef.current({ showLatBands: idx % 2 === 0 });
        idx += 1;
      }
    }, state.step === 1 ? 1200 : 1600);
    return () => window.clearInterval(timer);
  }, [state.play, state.step, engine]);
  const overlay = strOf(state, 'overlayContinent', '');
  const boundaryFocus = strOf(state, 'boundaryFocus', '');
  const subregion = strOf(state, 'subregion', '');
  const showLatBands = boolOf(state, 'showLatBands', true);

  const overlays = useMemo(() => {
    const deg = (WORLD_PROJ.scale() * Math.PI) / 180;
    return CONTINENT_SHAPES.map((c) => {
      const paths = c.ell.map(([lon, lat, rx, ry]) => {
        const p = projectXY(WORLD_PROJ, lon, lat);
        if (!p) return '';
        const cos = Math.max(0.28, Math.cos((lat * Math.PI) / 180));
        return ellPath(p[0], p[1], rx * deg * cos * 0.32, ry * deg * 0.32);
      });
      return { ...c, d: paths.join(' ') };
    });
  }, []);

  const stage = (
    <MapStage
      paused={paused2d}
      footer={
        <ReadoutChips
          items={[
            { label: '面积', value: overlay ? `${CONTINENT_SHAPES.find((c) => c.key === overlay)?.area ?? '—'} 万 km²` : '点击洲面查看' },
            { label: '纬度带', value: showLatBands ? '寒·温·热三带' : '已隐藏' },
          ]}
        />
      }
    >
      <svg viewBox="0 0 720 400" role="img" aria-label="亚洲位置与范围">
        <rect x="0" y="0" width="720" height="400" fill="var(--cream, #f3ead7)" rx="8" />
        <path d={worldPath({ type: 'Sphere' }) ?? ''} fill={BLUE} opacity="0.35" stroke={INK} strokeWidth="0.6" />
        <path d={LAND_D} fill="#e7dcc4" stroke="#6f6150" strokeWidth="0.45" />
        {state.step === 0 ? (
          <>
            {overlays.map((c) => (
              <path
                key={c.key}
                d={c.d}
                fill={c.color}
                opacity={overlay === c.key ? 0.88 : 0.28}
                stroke={overlay === c.key ? RED : INK}
                strokeWidth={overlay === c.key ? 2 : 0.6}
                style={{ cursor: 'pointer' }}
                onClick={() => patchExtra({ overlayContinent: c.key })}
              />
            ))}
            {overlay ? (
              <text x="360" y="42" textAnchor="middle" fontSize="15" fill={INK} style={svgLabel}>
                {CONTINENT_SHAPES.find((c) => c.key === overlay)?.name} — 约 {CONTINENT_SHAPES.find((c) => c.key === overlay)?.area} 万 km²
              </text>
            ) : null}
          </>
        ) : null}

        {state.step === 1 || state.step >= 2 ? (
          <>
            {showLatBands ? (
              <>
                <line x1="40" x2="680" y1="120" y2="120" stroke="#e5b45a" strokeDasharray="5 4" strokeWidth="1.2" />
                <line x1="40" x2="680" y1="155" y2="155" stroke="#e5b45a" strokeDasharray="5 4" strokeWidth="1.2" />
                <line x1="40" x2="680" y1="200" y2="200" stroke="#c06f17" strokeWidth="1.4" />
                <line x1="40" x2="680" y1="245" y2="245" stroke="#e5b45a" strokeDasharray="5 4" strokeWidth="1.2" />
                <line x1="40" x2="680" y1="88" y2="88" stroke={BLUE} strokeDasharray="3 4" opacity="0.7" />
              </>
            ) : null}
            {state.step === 1 ? (
              <>
                <line x1="360" y1="30" x2="360" y2="370" stroke={INK} strokeWidth="1" opacity="0.5" />
                <line x1="40" y1="200" x2="680" y2="200" stroke={INK} strokeWidth="1" opacity="0.5" />
                <text x="52" y="205" fontSize="10" fill={SOFT} style={svgLabel}>
                  赤道
                </text>
                <text x="600" y="90" fontSize="10" fill={GOLD} style={svgLabel}>
                  81°N 北极圈
                </text>
                <text x="600" y="370" fontSize="10" fill={GOLD} style={svgLabel}>
                  11°S
                </text>
                <text x="560" y="186" fontSize="10" fill={RED} style={svgLabel}>
                  169°W 最东
                </text>
              </>
            ) : null}
          </>
        ) : null}

        {state.step === 2 ? (
          <>
            {ASIA_BOUNDARIES.map((b) => {
              const p = projectXY(WORLD_PROJ, b.lon, b.lat);
              if (!p) return null;
              const on = !boundaryFocus || boundaryFocus === b.key;
              return (
                <g
                  key={b.key}
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    const vk = b.key === 'eurasia' ? 'ural' : b.key === 'africa' ? 'suez' : 'bering';
                    patchExtra({ boundaryFocus: b.key });
                    engine.setView(vk);
                  }}
                >
                  <circle cx={p[0]} cy={p[1]} r={on ? 38 : 24} fill="none" stroke={RED} strokeWidth={on ? 2.4 : 1} opacity={on ? 0.95 : 0.4} />
                  <circle cx={p[0]} cy={p[1]} r="4" fill={RED} />
                  <text x={p[0]} y={p[1] - 44} textAnchor="middle" fontSize="11" fill={INK} style={svgLabel}>
                    {b.name}
                  </text>
                  <text x={p[0]} y={p[1] + 52} textAnchor="middle" fontSize="9" fill={SOFT} style={svgLabel}>
                    {b.label}
                  </text>
                </g>
              );
            })}
          </>
        ) : null}

        {state.step === 3 ? (
          <>
            {ASIA_SUBREGIONS.map((r) => {
              const p = projectXY(WORLD_PROJ, r.lon, r.lat);
              if (!p) return null;
              const on = !subregion || subregion === r.key;
              return (
                <g
                  key={r.key}
                  style={{ cursor: 'pointer' }}
                  onClick={() => patchExtra({ subregion: r.key })}
                >
                  <rect x={p[0] - 36} y={p[1] - 14} width="72" height="28" rx="8" fill={r.color} opacity={on ? 0.82 : 0.35} stroke={on ? RED : INK} strokeWidth={on ? 1.6 : 0.6} />
                  <text x={p[0]} y={p[1] + 4} textAnchor="middle" fontSize="11" fill="#fffdf6" style={{ ...svgLabel, stroke: 'rgba(0,0,0,.25)' }}>
                    {r.name}
                  </text>
                </g>
              );
            })}
          </>
        ) : null}
      </svg>
    </MapStage>
  );

  const notes = (
    <>
      <LessonNotesHead step={state.step} total={STEPS.length} title={STEPS[state.step]} lead={page.sub} />
      <div className="n-body">
      <ControlSection title="控制台">
        {state.step === 0 ? (
          <>
            <Readout label="叠图重点洲" value={CONTINENT_SHAPES.find((c) => c.key === overlay)?.name ?? '点击洲面'} />
            <PresetPills
              items={CONTINENT_SHAPES.map((c) => ({ key: c.key, label: c.name }))}
              active={overlay}
              onSelect={(key) => patchExtra({ overlayContinent: key })}
            />
          </>
        ) : null}
        {state.step === 2 ? (
          <>
            <Readout label="分界放大镜" value={ASIA_BOUNDARIES.find((b) => b.key === boundaryFocus)?.name ?? '未选'} />
            <PresetPills
              items={ASIA_BOUNDARIES.map((b) => ({ key: b.key, label: b.name }))}
              active={boundaryFocus}
              onSelect={(key) => {
                const vk = key === 'eurasia' ? 'ural' : key === 'africa' ? 'suez' : 'bering';
                patchExtra({ boundaryFocus: key });
                engine.setView(vk);
              }}
            />
          </>
        ) : null}
        {state.step === 3 ? (
          <>
            <Readout label="亚洲分区" value={ASIA_SUBREGIONS.find((r) => r.key === subregion)?.name ?? '未选'} />
            <PresetPills
              items={ASIA_SUBREGIONS.map((r) => ({ key: r.key, label: r.name }))}
              active={subregion}
              onSelect={(key) => patchExtra({ subregion: key })}
            />
          </>
        ) : null}
        <ToggleSwitch label="显示纬度带" checked={showLatBands} onChange={(v) => patchExtra({ showLatBands: v })} />
        <Readout label="3D 视角" value={VIEWS.find(([key]) => key === state.view)?.[1] ?? state.view} />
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
      bridge={bridge}
      displayState={displayState}
      stage={stage}
      notes={notes}
      onTogglePlay={togglePlay}
    />
  );
}