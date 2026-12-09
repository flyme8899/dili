/**
 * `/asiapop` 亚洲人口与经济 · 2D（Wave 2-2D-A）
 * 3D：year · barMetric · overlay · subregion · view(overview|eastAsia|southAsia|westAsia)
 */
import { useEffect, useMemo, useRef } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import { LessonNotesHead, LessonPager, LessonPoints, LessonQuiz, LessonThink, numOf, strOf } from '@/labs/7a/_lessonKit';
import {
  ASIA_LAT0,
  ASIA_LAT1,
  ASIA_LON0,
  ASIA_LON1,
  ASIA_SUBREGIONS,
  CONTINENT_POP,
  asiaElevM,
  continentPopBillions,
  gdpFactor,
  popFactor,
} from './_dataA';
import {
  AsiaLessonBook,
  ASIA_PROJ,
  GOLD,
  INK,
  MapStage,
  ReadoutChips,
  RED,
  projectXY,
  svgLabel,
  useAsiaLab,
  useTerrainBg,
} from './_sharedA';

const page = pageBySlug.get('asiapop')!;

const STEPS = ['100 个小人', '亚洲人口分布', '经济总量', '人均 GDP'] as const;

const VIEWS: TheaterViewOption[] = [
  ['overview', '亚洲全景', '全景'],
  ['eastAsia', '东亚', '东亚'],
  ['southAsia', '南亚', '南亚'],
  ['westAsia', '西亚', '西亚'],
];

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { year: 2023, barMetric: 'pop', overlay: 'none', subregion: '', view: 'overview' },
  1: { year: 2023, barMetric: 'pop', overlay: 'relief', subregion: 'east', view: 'eastAsia' },
  2: { year: 2024, barMetric: 'gdp', overlay: 'none', subregion: '', view: 'overview' },
  3: { year: 2024, barMetric: 'gdpPerCapita', overlay: 'climate', subregion: 'south', view: 'southAsia' },
};

const STEP_VIEWS: Record<number, string> = { 0: 'overview', 1: 'eastAsia', 2: 'overview', 3: 'southAsia' };

function HundredPeople({ year }: { year: number }) {
  const shares = useMemo(() => {
    const total = CONTINENT_POP.reduce((s, c) => s + continentPopBillions(c.key, year), 0);
    return CONTINENT_POP.map((c) => ({
      ...c,
      share: continentPopBillions(c.key, year) / total,
    }));
  }, [year]);
  let idx = 0;
  const cells: Array<{ color: string; key: string }> = [];
  for (const row of shares) {
    const n = Math.max(1, Math.round(row.share * 100));
    for (let i = 0; i < n && idx < 100; i += 1, idx += 1) {
      cells.push({ color: row.color, key: `${row.key}-${i}` });
    }
  }
  while (cells.length < 100) cells.push({ color: '#ddd', key: `pad-${cells.length}` });
  return (
    <g>
      {cells.map((cell, i) => {
        const col = i % 10;
        const row = Math.floor(i / 10);
        const x = 80 + col * 52;
        const y = 40 + row * 32;
        return (
          <g key={cell.key} transform={`translate(${x} ${y})`}>
            <circle cx="0" cy="0" r="11" fill={cell.color} opacity="0.9" />
            <circle cx="0" cy="-5" r="5" fill={cell.color} />
          </g>
        );
      })}
      <text x="360" y="380" textAnchor="middle" fontSize="12" fill={INK} style={svgLabel}>
        {year} 年 · 每格 1% 世界人口
      </text>
    </g>
  );
}

export default function AsiapopLab() {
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
      if (step === 0) return [['亚洲', GOLD, 'dot'], ['其他洲', '#cfc6b6', 'dot']];
      if (step === 2) return [['经济柱', GOLD, 'fill']];
      return [['人均', RED, 'fill']];
    },
  });

  const { runtime, bridge, displayState, togglePlay } = lab;
  const { state, patchExtra, paused2d, engine } = runtime;
  const patchRef = useRef(patchExtra);
  patchRef.current = patchExtra;
  playRef.current = () => engine.togglePlay?.();
  onResetRef.current = () => {
    patchRef.current(STEP_DEFAULTS[0]);
    engine.setView(STEP_VIEWS[0] ?? 'overview');
  };

  useEffect(() => {
    if (!state.play) return undefined;
    const timer = window.setInterval(() => {
      const y = numOf(engine.state, 'year', 2023);
      patchRef.current({ year: y >= 2024 ? 1950 : y + 1 });
    }, 500);
    return () => window.clearInterval(timer);
  }, [state.play, engine]);
  const year = numOf(state, 'year', 2023);
  const barMetric = strOf(state, 'barMetric', 'pop');
  const overlay = strOf(state, 'overlay', 'none');
  const subregion = strOf(state, 'subregion', '');

  const bg = useTerrainBg([], ASIA_LON0, ASIA_LON1, ASIA_LAT0, ASIA_LAT1, asiaElevM);

  const bars = useMemo(() => {
    const out: Array<{ x: number; y: number; h: number; lon: number; lat: number }> = [];
    const cols = 14;
    const rows = 10;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const lon = ASIA_LON0 + ((c + 0.5) / cols) * (ASIA_LON1 - ASIA_LON0);
        const lat = ASIA_LAT0 + ((r + 0.5) / rows) * (ASIA_LAT1 - ASIA_LAT0);
        const p = projectXY(ASIA_PROJ, lon, lat);
        if (!p) continue;
        let f = popFactor(lon, lat);
        if (barMetric === 'gdp') f = gdpFactor(lon, lat, year) * 0.7;
        if (barMetric === 'gdpPerCapita') f = gdpFactor(lon, lat, year) / (popFactor(lon, lat) + 0.2);
        const h = 8 + f * (barMetric === 'pop' ? 36 : 28);
        out.push({ x: p[0], y: p[1], h, lon, lat });
      }
    }
    return out;
  }, [barMetric, year]);

  const stage = (
    <MapStage
      paused={paused2d}
      footer={
        <ReadoutChips
          items={[
            { label: '年份', value: `${year} 年` },
            { label: '指标', value: barMetric === 'pop' ? '人口' : barMetric === 'gdp' ? '经济总量' : '人均 GDP' },
            { label: '亚洲占比', value: '≈ 59%' },
          ]}
        />
      }
    >
      <svg viewBox="0 0 720 400">
        <rect width="720" height="400" fill="var(--cream)" rx="8" />
        {state.step === 0 ? <HundredPeople year={year} /> : null}
        {state.step >= 1 ? (
          <>
            {overlay !== 'none' ? <image href={bg} x="0" y="0" width="720" height="400" preserveAspectRatio="xMidYMid slice" opacity="0.7" /> : null}
            {bars.map((b, i) => (
              <rect
                key={i}
                x={b.x - 4}
                y={b.y - b.h}
                width="8"
                height={b.h}
                fill={barMetric === 'pop' ? RED : GOLD}
                opacity="0.78"
                rx="2"
              />
            ))}
            {ASIA_SUBREGIONS.map((r) => {
              const p = projectXY(ASIA_PROJ, r.lon, r.lat);
              if (!p) return null;
              const on = !subregion || subregion === r.key;
              return (
                <text
                  key={r.key}
                  x={p[0]}
                  y={p[1]}
                  textAnchor="middle"
                  fontSize={on ? 11 : 9}
                  fill={r.color}
                  opacity={on ? 1 : 0.45}
                  style={{ cursor: 'pointer', ...svgLabel }}
                  onClick={() => {
                    const view = r.key === 'east' ? 'eastAsia' : r.key === 'south' ? 'southAsia' : r.key === 'west' ? 'westAsia' : 'overview';
                    patchExtra({ subregion: r.key });
                    runtime.engine.setView(view);
                  }}
                >
                  {r.name}
                </text>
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
        <TickSlider label="年份" min={1950} max={2024} step={1} value={year} onChange={(v) => patchExtra({ year: v })} />
        <Readout label="柱图指标" value={barMetric === 'pop' ? '人口' : barMetric === 'gdp' ? '经济' : '人均 GDP'} />
        <PresetPills
          items={[
            { key: 'pop', label: '人口' },
            { key: 'gdp', label: '经济' },
            { key: 'gdpPerCapita', label: '人均' },
          ]}
          active={barMetric}
          onSelect={(key) => patchExtra({ barMetric: key })}
        />
        <Readout label="底图叠层" value={overlay === 'relief' ? '地形' : overlay === 'climate' ? '气候' : '无'} />
        <PresetPills
          items={[
            { key: 'none', label: '无' },
            { key: 'relief', label: '地形' },
            { key: 'climate', label: '气候' },
          ]}
          active={overlay}
          onSelect={(key) => patchExtra({ overlay: key })}
        />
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