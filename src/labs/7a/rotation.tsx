import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoCircle, geoOrthographic, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import { pageBySlug } from '@/data/catalog';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import {
  ControlSection,
  PresetPills,
  Readout,
  TickSlider,
  ToggleSwitch,
} from '@/components/lab/ConsolePanel';
import {
  LessonBook,
  LessonNotesHead,
  LessonPager,
  LessonPoints,
  LessonQuiz,
  LessonThink,
  boolOf,
  numOf,
  useLessonRuntime,
  type LessonRuntime,
} from './_lessonKit';
import './rotation.css';

const page = pageBySlug.get('rotation')!;

const STEPS = ['自转与 24 小时', '昼夜更替与晨昏线', '东边先看到日出', '五座城市的时钟'] as const;
const VIEWS: TheaterViewOption[] = [
  ['front', '正面看地球', '正面'],
  ['north', '北极上空', '北极'],
  ['south', '南极上空', '南极'],
  ['top', '俯看桌面', '俯看'],
];

interface City {
  name: string;
  lon: number;
  lat: number;
  zone: number;
  color: string;
}

const CITIES: readonly City[] = [
  { name: '北京', lon: 116.4, lat: 39.9, zone: 8, color: '#b23a38' },
  { name: '东京', lon: 139.7, lat: 35.7, zone: 9, color: '#c9771a' },
  { name: '伦敦', lon: -0.1, lat: 51.5, zone: 0, color: '#2b67a3' },
  { name: '纽约', lon: -74, lat: 40.7, zone: -5, color: '#8a4f6e' },
  { name: '悉尼', lon: 151.2, lat: -33.9, zone: 10, color: '#3d7a4f' },
];

const ALL_NAMES = CITIES.map((city) => city.name);

const INITIAL_EXTRA = {
  hourUtc: 8,
  spin: false,
  showTerminator: true,
  cities: ALL_NAMES,
} as const;

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { hourUtc: 8, spin: false, showTerminator: true },
  1: { hourUtc: 6, spin: false, showTerminator: true },
  2: { hourUtc: 22, spin: false, showTerminator: true },
  3: { hourUtc: 12, spin: false, showTerminator: false, cities: ALL_NAMES },
};

const LEGENDS: Record<number, readonly LegendItem[]> = {
  0: [
    ['自转方向', '#b23a38', 'line'],
    ['24 小时刻度', '#c98a2e', 'dot'],
    ['太阳光', '#e5b45a', 'line'],
  ],
  1: [
    ['昼半球', '#e5b45a', 'fill'],
    ['夜半球', '#2b3a5c', 'fill'],
    ['晨昏线', '#b23a38', 'line'],
  ],
  2: [
    ['北京', '#b23a38', 'dot'],
    ['伦敦', '#2b67a3', 'dot'],
    ['日出先后', '#3d7a4f', 'line'],
  ],
  3: [
    ['白天', '#e5b45a', 'dot'],
    ['夜晚', '#2b3a5c', 'dot'],
    ['区时', '#b23a38', 'line'],
  ],
};

const land = feature(
  land110m as unknown as Topology,
  (land110m as unknown as { objects: { land: GeometryCollection } }).objects.land,
);

interface RotationExtra {
  hourUtc: number;
  spin: boolean;
  showTerminator: boolean;
  cities: readonly string[];
}

const readExtra = (state: Parameters<typeof numOf>[0]): RotationExtra => {
  const raw = state.cities;
  return {
    hourUtc: ((numOf(state, 'hourUtc', 8) % 24) + 24) % 24,
    spin: boolOf(state, 'spin', false),
    showTerminator: boolOf(state, 'showTerminator', true),
    cities: Array.isArray(raw) ? raw.map(String) : ALL_NAMES,
  };
};

const pad = (value: number): string => String(Math.floor(value)).padStart(2, '0');
const localHour = (hourUtc: number, zone: number): number => ((hourUtc + zone) % 24 + 24) % 24;
const clockText = (hour: number): string => `${pad(hour)}:${pad((hour % 1) * 60)}`;
const isDay = (hourUtc: number, city: City): boolean => {
  const subsolar = ((12 - hourUtc) * 15 + 540) % 360 - 180;
  const hourAngle = (((city.lon - subsolar + 540) % 360) - 180) * (Math.PI / 180);
  const lat = city.lat * (Math.PI / 180);
  return Math.cos(lat) * Math.cos(hourAngle) > 0;
};

function ClockFace({ hour, color, size = 44 }: { hour: number; color: string; size?: number }) {
  const h = hour % 12;
  const m = (hour % 1) * 60;
  const hourAngle = (h / 12) * 360;
  const minuteAngle = (m / 60) * 360;
  return (
    <svg className="rot-clock-face" viewBox="0 0 44 44" width={size} height={size} aria-hidden="true">
      <circle cx="22" cy="22" r="20" fill="#fffdf6" stroke={color} strokeWidth="1.6" />
      {Array.from({ length: 12 }, (_, index) => {
        const angle = (index / 12) * Math.PI * 2;
        return (
          <line
            key={index}
            x1={22 + Math.sin(angle) * 16}
            y1={22 - Math.cos(angle) * 16}
            x2={22 + Math.sin(angle) * 18}
            y2={22 - Math.cos(angle) * 18}
            stroke="#8a7c68"
            strokeWidth="0.8"
          />
        );
      })}
      <line x1="22" y1="22" x2={22 + Math.sin((hourAngle * Math.PI) / 180) * 9} y2={22 - Math.cos((hourAngle * Math.PI) / 180) * 9} stroke="#2f261e" strokeWidth="2" strokeLinecap="round" />
      <line x1="22" y1="22" x2={22 + Math.sin((minuteAngle * Math.PI) / 180) * 14} y2={22 - Math.cos((minuteAngle * Math.PI) / 180) * 14} stroke={color} strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="22" cy="22" r="1.8" fill="#2f261e" />
    </svg>
  );
}

function EarthSvg({
  extra,
  step,
  cityFilter,
}: {
  extra: RotationExtra;
  step: number;
  cityFilter?: readonly string[];
}) {
  const cx = 330;
  const cy = 206;
  const radius = 148;
  const subsolar = ((12 - extra.hourUtc) * 15 + 540) % 360 - 180;
  const antiSolar = ((subsolar + 540) % 360) - 180;
  const projection = useMemo(
    () =>
      geoOrthographic()
        .rotate([20 + (extra.hourUtc - 8) * 15, -16])
        .translate([cx, cy])
        .scale(radius)
        .clipAngle(90),
    [cx, cy, radius, extra.hourUtc],
  );
  const landPath = useMemo(() => geoPath(projection)(land) ?? '', [projection]);
  const nightPath = useMemo(() => {
    const night = geoCircle().center([antiSolar, 0]).radius(90)();
    return geoPath(projection)(night) ?? '';
  }, [antiSolar, projection]);
  const sunPoint = projection([subsolar, 0]);
  const antiPoint = projection([antiSolar, 0]);
  const sunAngleRad = sunPoint
    ? Math.atan2(sunPoint[1] - cy, sunPoint[0] - cx)
    : antiPoint
      ? Math.atan2(antiPoint[1] - cy, antiPoint[0] - cx) + Math.PI
      : Math.PI;
  const sunX = cx + Math.cos(sunAngleRad) * (radius + 64);
  const sunY = cy + Math.sin(sunAngleRad) * (radius + 64);
  const shown = cityFilter ?? extra.cities;

  return (
    <svg className="lv-svg rot-svg" viewBox="0 0 660 420" role="img" aria-label="地球自转、昼夜与城市时钟">
      <defs>
        <clipPath id="rot-globe">
          <circle cx={cx} cy={cy} r={radius} />
        </clipPath>
        <radialGradient id="rot-sea" cx="38%" cy="32%">
          <stop offset="0%" stopColor="#cfe4ef" />
          <stop offset="62%" stopColor="#8fb9cd" />
          <stop offset="100%" stopColor="#5b8ca6" />
        </radialGradient>
        <radialGradient id="rot-night" cx="50%" cy="50%">
          <stop offset="0%" stopColor="#17233c" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#0d172b" stopOpacity="0.96" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="660" height="420" rx="18" fill="#f8f2e4" stroke="#d8c7aa" />
      <g opacity="0.5">
        {Array.from({ length: 40 }, (_, index) => {
          const angle = (index / 40) * Math.PI * 2;
          return (
            <line
              key={index}
              x1={cx + Math.cos(angle) * (radius + 8)}
              y1={cy + Math.sin(angle) * (radius + 8)}
              x2={cx + Math.cos(angle) * (radius + (index % 5 === 0 ? 20 : 13))}
              y2={cy + Math.sin(angle) * (radius + (index % 5 === 0 ? 20 : 13))}
              stroke="#b6a37f"
              strokeWidth={index % 5 === 0 ? 1.4 : 0.6}
            />
          );
        })}
        {Array.from({ length: 24 }, (_, index) => {
          const angle = (index / 24) * Math.PI * 2 - Math.PI / 2;
          const x = cx + Math.cos(angle) * (radius + 32);
          const y = cy + Math.sin(angle) * (radius + 32);
          return (
            <text key={index} x={x} y={y + 3} textAnchor="middle" fontSize="7.5" fill="#8a7c68">
              {index}
            </text>
          );
        })}
      </g>
      <circle cx={cx} cy={cy} r={radius} fill="url(#rot-sea)" stroke="#3f657a" strokeWidth="1.6" />
      <g clipPath="url(#rot-globe)">
        <path d={landPath} fill="#d9cdaa" stroke="#6f6150" strokeWidth="0.7" />
        <ellipse cx={cx - 40} cy={cy - 70} rx="54" ry="28" fill="#fffdf6" opacity="0.12" />
        {extra.showTerminator ? (
          <g>
            <path d={nightPath} fill="url(#rot-night)" />
            <path d={nightPath} fill="none" stroke="#b23a38" strokeWidth="1.4" strokeDasharray="5 4" />
          </g>
        ) : null}
        <g opacity="0.26">
          {[-60, -30, 0, 30, 60].map((lat) => (
            <ellipse key={lat} cx={cx} cy={cy - (lat / 90) * radius} rx={Math.sqrt(Math.max(0, radius * radius - ((lat / 90) * radius) ** 2))} ry={8} fill="none" stroke="#3f657a" strokeWidth="0.6" />
          ))}
          {[-60, -30, 0, 30, 60].map((lon) => (
            <ellipse key={lon} cx={cx} cy={cy} rx={Math.abs(Math.cos((lon * Math.PI) / 180)) * radius} ry={radius} fill="none" stroke="#3f657a" strokeWidth="0.5" transform={`rotate(0 ${cx} ${cy})`} />
          ))}
        </g>
        {CITIES.map((city) => {
          if (!shown.includes(city.name)) return null;
          const point = projection([city.lon, city.lat]);
          if (!point) return null;
          const distance = Math.hypot(point[0] - cx, point[1] - cy);
          if (distance > radius - 2) return null;
          const day = isDay(extra.hourUtc, city);
          const nameY = point[1] - 8;
          return (
            <g key={city.name}>
              <circle cx={point[0]} cy={point[1]} r="4" fill={day ? '#e5b45a' : '#3b5f9c'} stroke="#fff8e8" strokeWidth="1" />
              <text x={point[0]} y={nameY} textAnchor="middle" fontSize={step === 0 ? 8 : 9} fill="#2f261e">
                {city.name}
              </text>
              {step >= 1 ? (
                <text x={point[0]} y={point[1] + 13} textAnchor="middle" fontSize="7" fill={day ? '#8a5a1a' : '#2b4a7c'}>
                  {day ? '白天' : '夜晚'} {clockText(localHour(extra.hourUtc, city.zone))}
                </text>
              ) : null}
            </g>
          );
        })}
      </g>
      <line x1={cx} y1={cy - radius - 38} x2={cx} y2={cy + radius + 28} stroke="#8a6b3f" strokeWidth="2.4" strokeDasharray="6 4" />
      <text x={cx + 8} y={cy - radius - 26} fontSize="9" fill="#8a6b3f">地轴（约 23.5°）</text>
      <g transform={`translate(${sunX} ${sunY})`}>
        <circle cx="0" cy="0" r="20" fill="#f2c15d" stroke="#c9771a" />
        {Array.from({ length: 12 }, (_, index) => {
          const angle = (index / 12) * Math.PI * 2;
          return <line key={index} x1={Math.cos(angle) * 24} y1={Math.sin(angle) * 24} x2={Math.cos(angle) * 31} y2={Math.sin(angle) * 31} stroke="#c9771a" strokeWidth="1.4" />;
        })}
        <text x="0" y="4" textAnchor="middle" fontSize="9" fill="#6b3f0c">太阳</text>
      </g>
      {[-20, 20].map((offset) => (
        <path
          key={offset}
          d={`M ${cx - radius - 30} ${cy + offset} Q ${cx} ${cy + offset - 18} ${cx + radius + 30} ${cy + offset}`}
          fill="none"
          stroke="#e5b45a"
          strokeWidth="1.2"
          strokeDasharray="4 6"
          opacity="0.8"
        />
      ))}
      <g transform="translate(22 20)">
        <rect width="180" height="40" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
        <text x="10" y="16" fontSize="9" fill="#6f6150">世界时 UTC</text>
        <text x="10" y="33" fontSize="16" fill="#b23a38">{clockText(extra.hourUtc)}</text>
      </g>
      <g transform="translate(468 20)">
        <rect width="170" height="40" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
        <text x="10" y="16" fontSize="9" fill="#6f6150">太阳直射经度</text>
        <text x="10" y="33" fontSize="15" fill="#2b67a3">
          {subsolar >= 0 ? `${subsolar.toFixed(1)}°E` : `${Math.abs(subsolar).toFixed(1)}°W`}
        </text>
      </g>
      <text x="330" y="402" textAnchor="middle" fontSize="9" fill="#8a7c68">
        地球自西向东转：东边的城市先迎来清晨，区时也更早。
      </text>
    </svg>
  );
}

function CityClocks({ hourUtc, cities, step }: { hourUtc: number; cities: readonly string[]; step: number }) {
  const base = CITIES.filter((city) => cities.includes(city.name));
  const ref = step === 2 ? ['北京', '伦敦'] : [];
  const list = step === 2 ? CITIES.filter((city) => ref.includes(city.name)) : base;
  return (
    <div className={`rot-clocks${step === 2 ? ' compare' : ''}`}>
      {list.map((city) => {
        const local = localHour(hourUtc, city.zone);
        const day = isDay(hourUtc, city);
        return (
          <div key={city.name} className={`rot-clock${day ? ' day' : ' night'}`}>
            <ClockFace hour={local} color={city.color} />
            <div>
              <b>{city.name}</b>
              <span>{clockText(local)}</span>
              <small>{day ? '白天' : '夜晚'} · UTC{city.zone >= 0 ? '+' : ''}{city.zone}</small>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function RotationLab() {
  const [compareA, setCompareA] = useState('北京');
  const [compareB, setCompareB] = useState('纽约');
  const runtimeRef = useRef<LessonRuntime | null>(null);
  const reset = useCallback(() => {
    setCompareA('北京');
    setCompareB('纽约');
  }, []);
  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    onReset: reset,
    onPlay: () => runtimeRef.current?.engine.toggleSpin?.(),
  });
  runtimeRef.current = runtime;
  const { state } = runtime;
  const extra = useMemo(() => readExtra(state), [state]);
  const patch = runtime.patchExtra;
  const patchRef = useRef(patch);
  patchRef.current = patch;

  useEffect(() => {
    patchRef.current(STEP_DEFAULTS[state.step] ?? {});
    // spin 是引擎字段，写进 extra 会被 state.spin 盖掉，切步和复位都要走 patchState
    runtime.engine.patchState?.({ spin: false });
  }, [state.step, state.resetSeq, runtime.engine]);

  useEffect(() => {
    if (!extra.spin) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const cur = typeof runtime.engine.state.hourUtc === 'number' ? runtime.engine.state.hourUtc : 12;
      const next = (cur + 0.12) % 24;
      patchRef.current({ hourUtc: next });
    }, 100);
    return () => window.clearInterval(timer);
  }, [extra.spin, runtime.engine]);

  const toggleCity = (name: string, checked: boolean) => {
    const next = checked ? [...extra.cities, name] : extra.cities.filter((item) => item !== name);
    patch({ cities: next });
  };

  const zoneDiff = (() => {
    const a = CITIES.find((city) => city.name === compareA)!;
    const b = CITIES.find((city) => city.name === compareB)!;
    return a.zone - b.zone;
  })();

  const notes = (
    <>
      <LessonNotesHead
        step={state.step}
        total={STEPS.length}
        title={STEPS[state.step]}
        lead={
          state.step === 0
            ? '地球绕地轴自西向东转，转一圈约 24 小时。'
            : state.step === 1
              ? '太阳只能照亮地球的一半，昼夜的分界线叫晨昏线。'
              : state.step === 2
                ? '同一瞬间，东边的北京已经清晨，西边的伦敦还在夜里。'
                : '把五座城市放在同一时刻，看区时怎样随经度变化。'
        }
      />
      <div className="n-body">
        <ControlSection title="拨动时间" note="0–24 时（世界时）">
          <TickSlider
            label="世界时"
            value={Number(extra.hourUtc.toFixed(1))}
            min={0}
            max={24}
            step={0.1}
            unit="时"
            onChange={(value) => patch({ hourUtc: value })}
          />
          {state.step === 0 ? (
            <ToggleSwitch checked={Boolean(state.spin)} onChange={() => runtime.engine.toggleSpin?.()} label="自动转动" hint="地球自西向东，一圈 24 小时" />
          ) : null}
          {state.step === 1 ? (
            <ToggleSwitch checked={extra.showTerminator} onChange={(checked) => patch({ showTerminator: checked })} label="显示晨昏线" hint="昼夜半球的分界线" />
          ) : null}
          {state.step === 2 ? (
            <div className="rot-sun-buttons">
              <button type="button" className="lv-btn" onClick={() => patch({ hourUtc: 22 })}>北京日出（6:00）</button>
              <button type="button" className="lv-btn" onClick={() => patch({ hourUtc: 6 })}>伦敦日出（6:00）</button>
            </div>
          ) : null}
          {state.step === 3 ? (
            <div className="rot-city-toggles">
              {CITIES.map((city) => (
                <label key={city.name} className="rot-city-toggle">
                  <input
                    type="checkbox"
                    checked={extra.cities.includes(city.name)}
                    onChange={(event) => toggleCity(city.name, event.target.checked)}
                  />
                  <i style={{ background: city.color }} />
                  {city.name}
                </label>
              ))}
            </div>
          ) : null}
        </ControlSection>
        {state.step === 3 ? (
          <ControlSection title="时差计算" note="东八区比西五区早 13 小时">
            <div className="rot-compare">
              <select value={compareA} onChange={(event) => setCompareA(event.target.value)}>
                {CITIES.map((city) => <option key={city.name}>{city.name}</option>)}
              </select>
              <span>比</span>
              <select value={compareB} onChange={(event) => setCompareB(event.target.value)}>
                {CITIES.map((city) => <option key={city.name}>{city.name}</option>)}
              </select>
            </div>
            <p className="rot-diff">
              {compareA} 比 {compareB} {zoneDiff >= 0 ? '早' : '晚'} <b>{Math.abs(zoneDiff)}</b> 小时
            </p>
          </ControlSection>
        ) : null}
        <div className="lv-readouts">
          <Readout label="世界时" value={clockText(extra.hourUtc)} tone="red" />
          <Readout label="北京" value={clockText(localHour(extra.hourUtc, 8))} tone="blue" />
          <Readout label="纽约" value={clockText(localHour(extra.hourUtc, -5))} tone="green" />
        </div>
        <LessonPoints page={page} step={state.step} />
        <LessonThink page={page} note="先找太阳直射经度，再算某地的地方时：经度每差 15°，时间差 1 小时。" />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={state.step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return (
    <LessonBook
      runtime={runtime}
      stage={
        <div className="lv-stage rot-stage">
          <EarthSvg extra={extra} step={state.step} />
          <CityClocks hourUtc={extra.hourUtc} cities={extra.cities} step={state.step} />
        </div>
      }
      notes={notes}
      stageFooter={<span className="rot-footer">{state.step === 3 ? '五城同刻' : '自西向东 · 24 小时'}</span>}
      onTogglePlay={() => runtime.engine.toggleSpin?.()}
      playActive={Boolean(state.spin)}
      playLabels={['转一转', '停一停']}
      zoomTitle="此刻，世界几点了？ · 矢量放大"
      theaterState={{ ...runtime.displayState, legend: LEGENDS[state.step] ?? LEGENDS[0] }}
    />
  );
}
