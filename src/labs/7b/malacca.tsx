/**
 * `/malacca` 东南亚十字路口 · 2D（Wave 2-2D-A）
 * 3D 联动：country · view · view1 · month · secLat · city · train · year · crop · river
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import {
  LessonNotesHead,
  LessonPager,
  LessonPoints,
  LessonQuiz,
  LessonThink,
  numOf,
  strOf,
} from '@/labs/7a/_lessonKit';
import {
  MONTH_ZH,
  PENINSULA_CITIES,
  SEA_COUNTRIES,
  SEA_EXT,
  aseanMembers,
  monsoonWindColor,
  seaElevM,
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
  SEA_PROJ,
  SOFT,
  invertLonLat,
  projectXY,
  seaPath,
  svgLabel,
  useAsiaLab,
  useTerrainBg,
} from './_sharedA';

const page = pageBySlug.get('malacca')!;

const STEPS = ['11 国与马六甲航线', '季风与对流雨', '山河相间剖切', '中老铁路与东盟'] as const;

const VIEWS: TheaterViewOption[] = [
  ['scs', '南海视角', '南海'],
  ['strait', '马六甲海峡', '海峡'],
  ['mainland', '中南半岛', '半岛'],
  ['islands', '马来群岛', '群岛'],
  ['cut', '剖切视角', '剖切'],
  ['train', '跟随列车', '列车'],
];

const MALACCA_ROUTE: ReadonlyArray<readonly [number, number]> = [
  [94, 6],
  [98, 4.3],
  [100.6, 3.4],
  [103.8, 1.3],
];
const SUNDA_ROUTE: ReadonlyArray<readonly [number, number]> = [
  [94, 6],
  [104, -6],
  [115, -7],
];

const RAIL_PTS: ReadonlyArray<readonly [number, number]> = [
  [102.7, 22.0],
  [101.0, 21.9],
  [100.8, 20.3],
  [102.4, 19.5],
  [101.8, 18.2],
  [102.3, 17.5],
  [102.6, 16.8],
];

const ASEAN_MILESTONES = [
  { year: 1967, label: '东盟成立（印尼等 5 国）' },
  { year: 1984, label: '文莱加入' },
  { year: 1995, label: '越南加入' },
  { year: 1997, label: '老挝、缅甸加入' },
  { year: 1999, label: '柬埔寨加入' },
  { year: 2002, label: '东帝汶独立' },
  { year: 2022, label: '东帝汶原则加入东盟' },
] as const;

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { country: '', view: 'scs', view1: 'malacca', month: 7, secLat: 16, city: '', train: 0.35, year: 2025, crop: 'rice', river: '' },
  1: { country: '', view: 'mainland', view1: 'noon', month: 7, secLat: 16, city: '', train: 0.35, year: 2025, crop: 'rice', river: 'mekong' },
  2: { country: '', view: 'cut', view1: '', month: 7, secLat: 16, city: '', train: 0.35, year: 2025, crop: 'rice', river: 'mekong' },
  3: { country: '', view: 'train', view1: '', month: 7, secLat: 16, city: '', train: 0.35, year: 2025, crop: 'rice', river: 'mekong' },
};

const STEP_VIEWS: Record<number, string> = {
  0: 'scs',
  1: 'mainland',
  2: 'cut',
  3: 'train',
};

function lonLatPath(pts: ReadonlyArray<readonly [number, number]>): string {
  return pts
    .map((pt, i) => {
      const p = projectXY(SEA_PROJ, pt[0], pt[1]);
      if (!p) return '';
      return `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    })
    .filter(Boolean)
    .join(' ');
}

function pointOnRoute(pts: ReadonlyArray<readonly [number, number]>, t: number): [number, number] | null {
  if (pts.length < 2) return null;
  const seg = (pts.length - 1) * t;
  const i = Math.min(pts.length - 2, Math.floor(seg));
  const f = seg - i;
  const lon = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f;
  const lat = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
  return projectXY(SEA_PROJ, lon, lat);
}

function nearestCountry(lon: number, lat: number): (typeof SEA_COUNTRIES)[number] | null {
  let best: (typeof SEA_COUNTRIES)[number] | null = null;
  let dMin = Infinity;
  for (const c of SEA_COUNTRIES) {
    const d = Math.hypot(lon - c.label[0], (lat - c.label[1]) * 1.2);
    if (d < dMin) {
      dMin = d;
      best = c;
    }
  }
  return dMin < 12 ? best : null;
}

function nearestCity(lon: number, lat: number): (typeof PENINSULA_CITIES)[number] | null {
  let best: (typeof PENINSULA_CITIES)[number] | null = null;
  let dMin = Infinity;
  for (const c of PENINSULA_CITIES) {
    const d = Math.hypot(lon - c.at[0], lat - c.at[1]);
    if (d < dMin) {
      dMin = d;
      best = c;
    }
  }
  return dMin < 4 ? best : null;
}

function profileAtLat(secLat: number): Array<{ lon: number; h: number; x: number; y: number }> {
  const pts: Array<{ lon: number; h: number; x: number; y: number }> = [];
  const [lon0, , lon1] = SEA_EXT;
  for (let i = 0; i <= 48; i += 1) {
    const lon = lon0 + (i / 48) * (lon1 - lon0);
    const h = seaElevM(lon, secLat);
    const x = 80 + (i / 48) * 560;
    const y = 300 - (Math.max(-20, h) / 2200) * 120;
    pts.push({ lon, h, x, y });
  }
  return pts;
}

function climateSpark(month: number, station: 'yangon' | 'singapore'): number[] {
  const base =
    station === 'yangon'
      ? [8, 10, 18, 38, 220, 480, 520, 560, 380, 280, 120, 40]
      : [180, 120, 150, 170, 190, 165, 185, 175, 190, 210, 260, 310];
  const shift = month;
  return base.map((_, i) => base[(i + shift) % 12]);
}

export default function MalaccaLab() {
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
      if (step === 0) return [['马六甲航线', GREEN, 'line'], ['巽他绕道', RED, 'dash'], ['选中国家', GOLD, 'fill']];
      if (step === 1) return [['季风流线', monsoonWindColor(7), 'line'], ['对流雨云', BLUE, 'dot']];
      if (step === 2) return [['剖切纬线', RED, 'line'], ['沿河首都', GOLD, 'dot']];
      return [['中老铁路', RED, 'line'], ['东盟成员', GREEN, 'fill']];
    },
  });

  const { runtime, bridge, displayState, togglePlay } = lab;
  const { state, patchExtra, paused2d, engine } = runtime;
  const patchRef = useRef(patchExtra);
  patchRef.current = patchExtra;
  playRef.current = () => engine.togglePlay?.();
  onResetRef.current = () => {
    patchRef.current(STEP_DEFAULTS[0]);
    engine.setView(STEP_VIEWS[0] ?? 'scs');
  };

  const setViewKey = useCallback(
    (key: string) => {
      engine.setView(key);
    },
    [engine],
  );

  useEffect(() => {
    if (!state.play) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const s = engine.state;
      const step = s.step;
      if (step === 0 || step === 3) {
        const t = numOf(s, 'train', 0.35);
        patchRef.current({ train: t >= 0.98 ? 0 : t + 0.02 });
        if (step === 3 && s.view !== 'train') engine.setView('train');
        return;
      }
      if (step === 1) {
        const m = numOf(s, 'month', 7);
        patchRef.current({ month: m >= 12 ? 1 : m + 1 });
        return;
      }
      if (step === 2) {
        const lat = numOf(s, 'secLat', 16);
        patchRef.current({ secLat: lat >= 22 ? 8 : lat + 0.5 });
        if (s.view !== 'cut') engine.setView('cut');
      }
    }, state.step === 0 ? 60 : 550);
    return () => window.clearInterval(timer);
  }, [state.play, state.step, engine]);

  const country = strOf(state, 'country', '');
  const view = strOf(state, 'view', 'scs');
  const view1 = strOf(state, 'view1', 'malacca');
  const month = numOf(state, 'month', 7);
  const secLat = numOf(state, 'secLat', 16);
  const city = strOf(state, 'city', '');
  const train = numOf(state, 'train', 0.35);
  const year = numOf(state, 'year', 2025);
  const crop = strOf(state, 'crop', 'rice');

  const bg = useTerrainBg([], SEA_EXT[0], SEA_EXT[2], SEA_EXT[1], SEA_EXT[3], seaElevM);
  const members = useMemo(() => aseanMembers(year), [year]);
  const profile = useMemo(() => profileAtLat(secLat), [secLat]);
  const shipPt = pointOnRoute(view1 === 'sunda' ? SUNDA_ROUTE : MALACCA_ROUTE, train);
  const summer = month >= 4 && month <= 9;
  const yangonRain = climateSpark(month, 'yangon');
  const singRain = climateSpark(month, 'singapore');

  const onMapPointer = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const ll = invertLonLat(SEA_PROJ, e);
      if (!ll) return;
      if (state.step === 0) {
        const c = nearestCountry(ll.lon, ll.lat);
        if (c) patchExtra({ country: c.code });
      } else if (state.step === 2) {
        const c = nearestCity(ll.lon, ll.lat);
        if (c) patchExtra({ city: c.city, river: c.river });
        else patchExtra({ secLat: ll.lat });
      }
    },
    [patchExtra, state.step],
  );

  const selectedCountry = SEA_COUNTRIES.find((c) => c.code === country);

  const stage = (
    <MapStage
      paused={paused2d}
      footer={
        <ReadoutChips
          items={[
            { label: '国家', value: selectedCountry?.name ?? '点击地图寻访', color: GOLD },
            { label: '月份', value: MONTH_ZH[month] ?? `${month}月`, color: monsoonWindColor(month) },
            { label: '东盟', value: `${members.size} 国 · ${year} 年` },
          ]}
        />
      }
    >
      <svg
        viewBox="0 0 720 400"
        role="img"
        aria-label="东南亚交互地图"
        onPointerDown={state.step === 0 || state.step === 2 ? onMapPointer : undefined}
        style={{ cursor: state.step === 0 || state.step === 2 ? 'crosshair' : 'default' }}
      >
        <rect x="0" y="0" width="720" height="400" fill="var(--cream, #f3ead7)" rx="8" />
        <image href={bg} x="0" y="0" width="720" height="400" preserveAspectRatio="xMidYMid slice" opacity="0.92" />
        <path d={seaPath({ type: 'Sphere' }) ?? ''} fill="none" stroke={INK} strokeWidth="0.6" opacity="0.25" />

        {state.step === 0 ? (
          <>
            {SEA_COUNTRIES.map((c) => {
              const p = projectXY(SEA_PROJ, c.label[0], c.label[1]);
              const cap = projectXY(SEA_PROJ, c.capAt[0], c.capAt[1]);
              if (!p) return null;
              const on = country === c.code;
              const r = c.code === 'IDN' ? 28 : c.code === 'SGP' || c.code === 'BRN' || c.code === 'TLS' ? 8 : 14;
              return (
                <g key={c.code}>
                  <circle
                    cx={p[0]}
                    cy={p[1]}
                    r={r}
                    fill={on ? '#e8c3b0' : '#d9d2bd'}
                    opacity={on ? 0.92 : 0.55}
                    stroke={on ? RED : INK}
                    strokeWidth={on ? 2 : 0.6}
                    onClick={() => patchExtra({ country: c.code })}
                    style={{ cursor: 'pointer' }}
                  />
                  <text x={p[0]} y={p[1] - r - 4} textAnchor="middle" fontSize={c.code === 'SGP' ? 8 : 10} fill={INK} style={svgLabel}>
                    {c.name}
                  </text>
                  {cap && selectedCountry?.code === c.code ? (
                    <text x={cap[0]} y={cap[1] + 14} textAnchor="middle" fontSize="9" fill={RED} style={svgLabel}>
                      ★ {c.cap}
                    </text>
                  ) : null}
                </g>
              );
            })}
            <path d={lonLatPath(MALACCA_ROUTE)} fill="none" stroke={GREEN} strokeWidth={2.8} opacity={view1 === 'malacca' ? 1 : 0.35} />
            <path
              d={lonLatPath(SUNDA_ROUTE)}
              fill="none"
              stroke={RED}
              strokeWidth={2.2}
              strokeDasharray="8 5"
              opacity={view1 === 'sunda' ? 1 : 0.35}
            />
            {(() => {
              const mp = projectXY(SEA_PROJ, 100.6, 3.4);
              if (!mp) return null;
              return (
                <text x={mp[0]} y={mp[1] - 10} textAnchor="middle" fontSize="10" fill={RED} style={svgLabel}>
                  马六甲海峡
                </text>
              );
            })()}
            {shipPt ? (
              <g transform={`translate(${shipPt[0]} ${shipPt[1]})`}>
                <polygon points="0,-8 14,4 0,2 -14,4" fill="#2f4a6b" stroke={INK} strokeWidth="0.6" />
                <title>货船 · 拖动滑块沿航线移动</title>
              </g>
            ) : null}
          </>
        ) : null}

        {state.step === 1 ? (
          <>
            <g opacity="0.62">
              {Array.from({ length: 36 }, (_, i) => {
                const lon = SEA_EXT[0] + ((i * 13) % 100) / 100 * (SEA_EXT[2] - SEA_EXT[0]);
                const lat = SEA_EXT[1] + ((i * 19) % 100) / 100 * (SEA_EXT[3] - SEA_EXT[1]);
                const p = projectXY(SEA_PROJ, lon, lat);
                if (!p) return null;
                const dx = summer ? 18 : -16;
                const dy = summer ? -10 : 8;
                return (
                  <line
                    key={i}
                    x1={p[0]}
                    y1={p[1]}
                    x2={p[0] + dx}
                    y2={p[1] + dy}
                    stroke={monsoonWindColor(month)}
                    strokeWidth="1.5"
                  />
                );
              })}
            </g>
            {view1 === 'noon' || view1 === 'storm' ? (
              <g opacity={view1 === 'storm' ? 0.9 : 0.55}>
                {[108, 112, 115].map((lon, i) => {
                  const p = projectXY(SEA_PROJ, lon, -2 + i);
                  if (!p) return null;
                  return <ellipse key={lon} cx={p[0]} cy={p[1]} rx={22} ry={10} fill="#e9edf1" opacity="0.85" />;
                })}
                <text x="360" y="48" textAnchor="middle" fontSize="11" fill={INK} style={svgLabel}>
                  {view1 === 'storm' ? '午后对流雨 · 积雨云发展' : '热带雨林 · 午后对流抬升'}
                </text>
              </g>
            ) : null}
            <g transform="translate(40 24)">
              <text x="0" y="0" fontSize="10" fill={SOFT} style={svgLabel}>
                仰光降水 (mm)
              </text>
              {yangonRain.map((v, i) => (
                <rect key={`y-${i}`} x={i * 10} y={120 - v / 6} width={8} height={v / 6} fill={BLUE} opacity={0.75} />
              ))}
            </g>
            <g transform="translate(560 24)">
              <text x="0" y="0" fontSize="10" fill={SOFT} style={svgLabel}>
                新加坡降水
              </text>
              {singRain.map((v, i) => (
                <rect key={`s-${i}`} x={i * 10} y={120 - v / 6} width={8} height={v / 6} fill={GREEN} opacity={0.75} />
              ))}
            </g>
            <g transform="translate(260 320)">
              <text x="0" y="0" fontSize="10" fill={crop === 'rubber' ? GOLD : SOFT} onClick={() => patchExtra({ crop: 'rubber' })} style={{ cursor: 'pointer', ...svgLabel }}>
                ● 橡胶
              </text>
              <text x="64" y="0" fontSize="10" fill={crop === 'rice' ? GREEN : SOFT} onClick={() => patchExtra({ crop: 'rice' })} style={{ cursor: 'pointer', ...svgLabel }}>
                ● 水稻
              </text>
              <text x="128" y="0" fontSize="10" fill={crop === 'oil' ? RED : SOFT} onClick={() => patchExtra({ crop: 'oil' })} style={{ cursor: 'pointer', ...svgLabel }}>
                ● 油棕
              </text>
            </g>
          </>
        ) : null}

        {state.step === 2 ? (
          <>
            {(() => {
              const a = projectXY(SEA_PROJ, SEA_EXT[0], secLat);
              const b = projectXY(SEA_PROJ, SEA_EXT[2], secLat);
              if (!a || !b) return null;
              return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={RED} strokeWidth="2" strokeDasharray="6 4" />;
            })()}
            <text x="360" y="24" textAnchor="middle" fontSize="11" fill={INK} style={svgLabel}>
              北纬 {secLat.toFixed(1)}° 剖切 · 山河相间
            </text>
            <g>
              <polygon
                points={`80,300 ${profile.map((p) => `${p.x},${p.y}`).join(' ')} 640,300`}
                fill="rgba(61,122,79,.32)"
                stroke={GREEN}
                strokeWidth="1.2"
              />
            </g>
            {PENINSULA_CITIES.map((cm) => {
              if (cm.at[1] < secLat - 2) return null;
              const p = projectXY(SEA_PROJ, cm.at[0], cm.at[1]);
              if (!p) return null;
              const on = city === cm.city;
              return (
                <g key={cm.city} onClick={() => patchExtra({ city: cm.city, river: cm.river })} style={{ cursor: 'pointer' }}>
                  <circle cx={p[0]} cy={p[1]} r={on ? 7 : 5} fill={on ? RED : GOLD} />
                  <text x={p[0] + 8} y={p[1] + 4} fontSize="10" fill={INK} style={svgLabel}>
                    {cm.city}
                  </text>
                </g>
              );
            })}
          </>
        ) : null}

        {state.step === 3 ? (
          <>
            <path d={lonLatPath(RAIL_PTS)} fill="none" stroke={RED} strokeWidth="3" />
            {SEA_COUNTRIES.map((c) => {
              const p = projectXY(SEA_PROJ, c.label[0], c.label[1]);
              if (!p) return null;
              const inAsean = members.has(c.code);
              return (
                <circle
                  key={c.code}
                  cx={p[0]}
                  cy={p[1]}
                  r={c.code === 'IDN' ? 22 : 10}
                  fill={inAsean ? '#d9d2bd' : '#c8c0a8'}
                  opacity={inAsean ? 0.78 : 0.38}
                  stroke={members.has(c.code) ? GREEN : SOFT}
                  strokeWidth="0.8"
                />
              );
            })}
            {(() => {
              const pt = pointOnRoute(RAIL_PTS, train);
              if (!pt) return null;
              return (
                <g transform={`translate(${pt[0]} ${pt[1]})`}>
                  <rect x="-10" y="-4" width="20" height="8" rx="2" fill="#b23a38" />
                  <rect x="-18" y="-3" width="6" height="6" fill="#f6f6f0" />
                  <text x="0" y="-12" textAnchor="middle" fontSize="9" fill={INK} style={svgLabel}>
                    中老铁路
                  </text>
                </g>
              );
            })()}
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
            <Readout label="对比航线" value={view1 === 'sunda' ? '巽他绕道' : '马六甲海峡'} />
            <PresetPills
              items={[
                { key: 'malacca', label: '马六甲海峡' },
                { key: 'sunda', label: '巽他绕道' },
              ]}
              active={view1}
              onSelect={(key) => patchExtra({ view1: key })}
            />
            <Readout label="机位" value={VIEWS.find(([k]) => k === view)?.[1] ?? view} />
            <PresetPills
              items={[
                { key: 'scs', label: '南海' },
                { key: 'strait', label: '海峡' },
              ]}
              active={view}
              onSelect={(key) => setViewKey(key)}
            />
            <Readout label="11 国" value={selectedCountry?.name ?? '—'} />
            <PresetPills
              items={SEA_COUNTRIES.map((c) => ({ key: c.code, label: c.name }))}
              active={country}
              onSelect={(key) => patchExtra({ country: key })}
            />
            <TickSlider label="货船沿航线" min={0} max={1} step={0.01} value={train} formatValue={(v) => String(Math.round(v * 100))} unit="%" onChange={(v) => patchExtra({ train: v })} />
            <Readout label="首都" value={selectedCountry ? selectedCountry.cap : '—'} />
          </>
        ) : null}
        {state.step === 1 ? (
          <>
            <TickSlider label="月份" min={1} max={12} step={1} value={month} onChange={(v) => patchExtra({ month: v })} />
            <Readout label="对流雨演化" value={view1 === 'noon' ? '午后抬升' : view1 === 'storm' ? '倾盆雨' : '上午'} />
            <PresetPills
              items={[
                { key: 'morning', label: '上午' },
                { key: 'noon', label: '午后抬升' },
                { key: 'storm', label: '倾盆雨' },
              ]}
              active={view1}
              onSelect={(key) => patchExtra({ view1: key })}
            />
            <Readout label="经济作物" value={crop === 'rubber' ? '橡胶' : crop === 'oil' ? '油棕' : '水稻'} />
            <PresetPills
              items={[
                { key: 'rice', label: '水稻' },
                { key: 'rubber', label: '橡胶' },
                { key: 'oil', label: '油棕' },
              ]}
              active={crop}
              onSelect={(key) => patchExtra({ crop: key })}
            />
            <Readout label="3D 机位" value={VIEWS.find(([k]) => k === view)?.[1] ?? view} />
            <PresetPills
              items={[
                { key: 'mainland', label: '中南半岛' },
                { key: 'islands', label: '马来群岛' },
              ]}
              active={view}
              onSelect={(key) => setViewKey(key)}
            />
            <Readout
              label="季风"
              value={summer ? `${MONTH_ZH[month]} · 西南季风` : `${MONTH_ZH[month]} · 东北季风`}
              tone={summer ? 'red' : 'blue'}
            />
          </>
        ) : null}
        {state.step === 2 ? (
          <>
            <TickSlider
              label="剖切纬度 (°N)"
              min={8}
              max={22}
              step={0.5}
              value={secLat}
              onChange={(v) => {
                patchExtra({ secLat: v });
                if (view !== 'cut') setViewKey('cut');
              }}
            />
            <Readout label="沿河首都" value={city || '点击地图'} />
            <PresetPills
              items={PENINSULA_CITIES.map((c) => ({ key: c.city, label: c.city }))}
              active={city}
              onSelect={(key) => {
                const cm = PENINSULA_CITIES.find((x) => x.city === key);
                patchExtra({ city: key, river: cm?.river ?? '' });
              }}
            />
            <ToggleSwitch label="剖切视角" checked={view === 'cut'} onChange={(v) => setViewKey(v ? 'cut' : 'mainland')} />
          </>
        ) : null}
        {state.step === 3 ? (
          <>
            <TickSlider
              label="列车位置"
              min={0}
              max={1}
              step={0.01}
              value={train}
              formatValue={(v) => String(Math.round(v * 100))}
              unit="%"
              onChange={(v) => {
                patchExtra({ train: v });
                if (view !== 'train') setViewKey('train');
              }}
            />
            <TickSlider label="东盟年份" min={1967} max={2025} step={1} value={year} onChange={(v) => patchExtra({ year: v })} />
            <Readout label="里程碑" value={ASEAN_MILESTONES.filter((m) => m.year <= year).slice(-1)[0]?.label ?? '—'} />
            <ToggleSwitch label="跟随列车机位" checked={view === 'train'} onChange={(v) => setViewKey(v ? 'train' : 'mainland')} />
          </>
        ) : null}
        <Readout label="3D 视角" value={VIEWS.find(([k]) => k === view)?.[1] ?? view} />
      </ControlSection>
      {state.step === 2 ? (
        <div style={{ fontSize: 11, color: 'var(--soft)', padding: '0 12px 8px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th align="left">城市</th>
                <th align="left">河流</th>
              </tr>
            </thead>
            <tbody>
              {PENINSULA_CITIES.map((c) => (
                <tr key={c.city}>
                  <td>{c.city}</td>
                  <td>{c.river}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <LessonPoints page={page} step={state.step} />
      <LessonThink page={page} />
      <LessonQuiz page={page} />
      </div>
      <LessonPager step={state.step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  const bridgeWithPick = useMemo(
    () => ({
      ...bridge,
      get state() {
        return bridge.state;
      },
      pickAt3d: (lon: number, lat: number, hitId?: string) => {
        if (hitId === 'country') {
          const c = nearestCountry(lon, lat);
          if (c) patchExtra({ country: c.code });
        } else if (hitId === 'city') {
          const c = nearestCity(lon, lat);
          if (c) patchExtra({ city: c.city, river: c.river });
        }
      },
    }),
    [bridge, patchExtra],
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