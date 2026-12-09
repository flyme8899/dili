import { useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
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
  strOf,
  useLessonRuntime,
  type LessonRuntime,
} from './_lessonKit';
import './revolution.css';

const page = pageBySlug.get('revolution')!;

const STEPS = ['绕着太阳走一年', '太阳直射点的移动', '昼夜长短与四季', '五带与极昼极夜'] as const;
const VIEWS: TheaterViewOption[] = [
  ['desk', '书桌侧面', '侧面'],
  ['ecliptic', '黄道面上方', '黄道'],
  ['sunview', '从太阳看地球', '太阳'],
  ['polar', '北极上空', '北极'],
];

const SEASONS = [
  { key: 'spring', name: '春分', day: 80, date: '3 月 21 日前后' },
  { key: 'summer', name: '夏至', day: 172, date: '6 月 22 日前后' },
  { key: 'autumn', name: '秋分', day: 266, date: '9 月 23 日前后' },
  { key: 'winter', name: '冬至', day: 355, date: '12 月 22 日前后' },
] as const;

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTH_START = MONTH_DAYS.reduce<number[]>((acc, days, index) => {
  acc.push(index === 0 ? 0 : acc[index - 1] + MONTH_DAYS[index - 1]);
  return acc;
}, []);

const DECL_MAX = 23.44;
const DEG = Math.PI / 180;

const INITIAL_EXTRA = {
  dayOfYear: 172,
  seasonPreset: 'summer',
  play: false,
  probeLat: 40,
  showZones: true,
  showRay: true,
} as const;

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { dayOfYear: 172, seasonPreset: 'summer', play: false, showRay: true },
  1: { dayOfYear: 172, seasonPreset: 'summer', play: false, showRay: true },
  2: { probeLat: 40, showZones: true, showRay: true },
  3: { probeLat: 40, showZones: true, showRay: true },
};

const LEGENDS: Record<number, readonly LegendItem[]> = {
  0: [
    ['公转轨道', '#8a7c68', 'line'],
    ['地轴指向', '#b23a38', 'line'],
    ['二分二至', '#c98a2e', 'dot'],
  ],
  1: [
    ['太阳直射点', '#b23a38', 'dot'],
    ['回归线', '#c98a2e', 'line'],
    ['直射光线', '#e5b45a', 'line'],
  ],
  2: [
    ['昼长', '#e5b45a', 'fill'],
    ['夜长', '#2b3a5c', 'fill'],
    ['探针纬线', '#b23a38', 'line'],
  ],
  3: [
    ['热带', '#c9771a', 'fill'],
    ['温带', '#3d7a4f', 'fill'],
    ['寒带', '#2b67a3', 'fill'],
  ],
};

interface RevolutionExtra {
  dayOfYear: number;
  seasonPreset: string;
  play: boolean;
  probeLat: number;
  showZones: boolean;
  showRay: boolean;
}

const readExtra = (state: Parameters<typeof numOf>[0]): RevolutionExtra => ({
  dayOfYear: ((numOf(state, 'dayOfYear', 172) % 365) + 365) % 365,
  seasonPreset: strOf(state, 'seasonPreset', ''),
  play: boolOf(state, 'play', false),
  probeLat: Math.max(-90, Math.min(90, numOf(state, 'probeLat', 40))),
  showZones: boolOf(state, 'showZones', true),
  showRay: boolOf(state, 'showRay', true),
});

const dateOf = (day: number): string => {
  const index = MONTH_START.findIndex((start, month) => day < start + MONTH_DAYS[month]);
  const safe = index < 0 ? 11 : index;
  return `${safe + 1} 月 ${day - MONTH_START[safe] + 1} 日`;
};

const declination = (day: number): number => DECL_MAX * Math.cos((2 * Math.PI * (day - 172)) / 365);

const dayLength = (lat: number, decl: number): number => {
  const x = -Math.tan(lat * DEG) * Math.tan(decl * DEG);
  if (x <= -1) return 24;
  if (x >= 1) return 0;
  return (2 * Math.acos(x) * 12) / Math.PI;
};

const seasonName = (day: number): string => {
  if (day >= 80 && day < 172) return '北半球春季';
  if (day >= 172 && day < 266) return '北半球夏季';
  if (day >= 266 && day < 355) return '北半球秋季';
  return '北半球冬季';
};

function OrbitStage({ extra, onDay }: { extra: RevolutionExtra; onDay: (day: number) => void }) {
  const cx = 330;
  const cy = 212;
  const rx = 218;
  const ry = 132;
  const phi = (2 * Math.PI * (extra.dayOfYear - 172)) / 365;
  const earthX = cx - Math.cos(phi) * rx;
  const earthY = cy + Math.sin(phi) * ry;
  const tickDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 660;
    const y = ((event.clientY - rect.top) / rect.height) * 420;
    const angle = Math.atan2((y - cy) / ry, -(x - cx) / rx);
    onDay(((angle / (2 * Math.PI)) * 365 + 172 + 365) % 365);
  };
  return (
    <div className="lv-stage rv-stage">
      <svg
        className="lv-svg rv-svg"
        viewBox="0 0 660 420"
        role="img"
        aria-label="地球绕太阳公转，地轴指向保持不变"
        onPointerDown={tickDrag}
        onPointerMove={(event) => {
          if (event.buttons === 1) tickDrag(event);
        }}
      >
        <rect width="660" height="420" rx="18" fill="#f8f2e4" stroke="#d8c7aa" />
        <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="#8a7c68" strokeWidth="1.5" strokeDasharray="7 5" />
        <ellipse cx={cx} cy={cy} rx={rx + 8} ry={ry + 8} fill="none" stroke="#c9b58f" strokeWidth="0.7" />
        <circle cx={cx} cy={cy} r="35" fill="#f2c15d" stroke="#c9771a" strokeWidth="1.2" />
        <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fill="#6b3f0c">太阳</text>
        {SEASONS.map((season) => {
          const p = (2 * Math.PI * (season.day - 172)) / 365;
          const x = cx - Math.cos(p) * rx;
          const y = cy + Math.sin(p) * ry;
          return (
            <g key={season.key}>
              <circle cx={x} cy={y} r="3" fill="#c98a2e" stroke="#fff8e8" />
              <text x={x} y={y - 9} textAnchor="middle" fontSize="8.5" fill="#8a5a1a">{season.name}</text>
              <text x={x} y={y + 15} textAnchor="middle" fontSize="7.5" fill="#a08e70">{season.date}</text>
            </g>
          );
        })}
        <line x1={earthX} y1={earthY - 30} x2={earthX} y2={earthY + 30} stroke="#8a6b3f" strokeWidth="3" />
        <line x1={earthX - 7} y1={earthY - 25} x2={earthX + 7} y2={earthY + 25} stroke="#b23a38" strokeWidth="1.4" strokeDasharray="3 3" />
        <circle cx={earthX} cy={earthY} r="20" fill="#8fb9cd" stroke="#3f657a" strokeWidth="1.3" />
        <path d={`M ${earthX - 10} ${earthY - 6} q 9 -7 18 2 q -11 5 -18 -2 z`} fill="#d9cdaa" stroke="#6f6150" strokeWidth="0.6" />
        <text x={earthX} y={earthY + 36} textAnchor="middle" fontSize="9" fill="#2f261e">地球 · {dateOf(extra.dayOfYear)}</text>
        <path d={`M ${earthX + 4} ${earthY - 14} l 7 -5 l 0 10 z`} fill="#b23a38" transform={`rotate(${Math.atan2(cy - earthY, cx - earthX) / DEG + 180} ${earthX} ${earthY})`} />
        <g transform="translate(22 20)">
          <rect width="236" height="64" rx="9" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="11" y="19" fontSize="10" fill="#2f261e">地轴始终指向北极星附近</text>
          <text x="11" y="37" fontSize="8.5" fill="#6f6150">地球斜着身子绕太阳转，倾角约 23.5°。</text>
          <text x="11" y="53" fontSize="8.5" fill="#6f6150">地轴方向不变，太阳直射点才会南北移动。</text>
        </g>
        <g transform="translate(486 20)">
          <rect width="152" height="50" rx="9" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="18" fontSize="8.5" fill="#6f6150">当前季节</text>
          <text x="10" y="36" fontSize="13" fill="#b23a38">{seasonName(extra.dayOfYear)}</text>
        </g>
        <text x="330" y="398" textAnchor="middle" fontSize="9" fill="#8a7c68">在轨道上拖动地球，或使用右侧日期滑块。</text>
      </svg>
    </div>
  );
}

function DeclinationStage({ extra }: { extra: RevolutionExtra }) {
  const width = 600;
  const height = 300;
  const x0 = 54;
  const y0 = 160;
  const rx = 520;
  const ry = 108;
  const points = Array.from({ length: 366 }, (_, day) => {
    const x = x0 + (day / 365) * rx;
    const y = y0 - (declination(day) / DECL_MAX) * ry;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const currentX = x0 + (extra.dayOfYear / 365) * rx;
  const currentY = y0 - (declination(extra.dayOfYear) / DECL_MAX) * ry;
  return (
    <div className="lv-stage rv-stage">
      <svg className="lv-svg rv-svg" viewBox="0 0 660 390" role="img" aria-label="太阳直射点纬度随日期变化">
        <rect width="660" height="390" rx="18" fill="#f8f2e4" stroke="#d8c7aa" />
        <g transform="translate(0 12)">
          <line x1={x0} y1={y0} x2={x0 + rx} y2={y0} stroke="#8a7c68" strokeWidth="1" />
          <line x1={x0} y1={y0 - ry} x2={x0} y2={y0 + ry} stroke="#8a7c68" strokeWidth="1" />
          {[23.44, 0, -23.44].map((value) => {
            const y = y0 - (value / DECL_MAX) * ry;
            return (
              <g key={value}>
                <line x1={x0 - 5} y1={y} x2={x0 + rx} y2={y} stroke={value === 0 ? '#b6a37f' : '#c98a2e'} strokeWidth="0.8" strokeDasharray={value === 0 ? undefined : '5 4'} />
                <text x={x0 - 9} y={y + 3} textAnchor="end" fontSize="8" fill="#8a7c68">{value > 0 ? '23.5°N' : value < 0 ? '23.5°S' : '0°'}</text>
              </g>
            );
          })}
          <polyline points={points} fill="none" stroke="#b23a38" strokeWidth="2.2" />
          {SEASONS.map((season) => {
            const x = x0 + (season.day / 365) * rx;
            return (
              <g key={season.key}>
                <line x1={x} y1={y0 - ry - 6} x2={x} y2={y0 + ry + 4} stroke="#8a7c68" strokeWidth="0.6" strokeDasharray="3 4" />
                <text x={x} y={y0 + ry + 18} textAnchor="middle" fontSize="8" fill="#6f6150">{season.name}</text>
              </g>
            );
          })}
          <line x1={currentX} y1={y0 - ry - 10} x2={currentX} y2={y0 + ry + 6} stroke="#2b67a3" strokeWidth="1" strokeDasharray="3 3" />
          <circle cx={currentX} cy={currentY} r="5" fill="#b23a38" stroke="#fff8e8" strokeWidth="1.5" />
          <text x={currentX + 9} y={currentY - 8} fontSize="9" fill="#b23a38">
            {dateOf(extra.dayOfYear)} · {declination(extra.dayOfYear) >= 0 ? '北纬' : '南纬'} {Math.abs(declination(extra.dayOfYear)).toFixed(1)}°
          </text>
          <text x={x0 + rx / 2} y={y0 + ry + 38} textAnchor="middle" fontSize="9" fill="#8a7c68">太阳直射点在南北回归线之间往返移动</text>
        </g>
        <g transform="translate(24 22)">
          <rect width="236" height="48" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="17" fontSize="8.5" fill="#6f6150">当前直射点</text>
          <text x="10" y="34" fontSize="13" fill="#2b67a3">
            {Math.abs(declination(extra.dayOfYear)).toFixed(1)}°{declination(extra.dayOfYear) >= 0 ? 'N' : 'S'}
          </text>
        </g>
        <g transform="translate(440 22)">
          <rect width="196" height="48" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="17" fontSize="8.5" fill="#6f6150">太阳直射光线</text>
          <text x="10" y="34" fontSize="11" fill="#2f261e">{extra.showRay ? '已显示' : '已隐藏'}</text>
        </g>
      </svg>
    </div>
  );
}

function DayLengthStage({ extra }: { extra: RevolutionExtra }) {
  const bars = SEASONS.map((season) => ({
    ...season,
    length: dayLength(extra.probeLat, declination(season.day)),
  }));
  const current = dayLength(extra.probeLat, declination(extra.dayOfYear));
  const polar = current >= 23.999 || current <= 0.001;
  return (
    <div className="lv-stage rv-stage">
      <svg className="lv-svg rv-svg" viewBox="0 0 660 400" role="img" aria-label="不同纬度的昼夜长短">
        <rect width="660" height="400" rx="18" fill="#f8f2e4" stroke="#d8c7aa" />
        <text x="30" y="28" fontSize="10" fill="#2f261e">探针纬度 {extra.probeLat.toFixed(0)}°{extra.probeLat >= 0 ? 'N' : 'S'} 的昼长</text>
        <g transform="translate(70 54)">
          {bars.map((bar, index) => {
            const x = index * 132;
            const h = (bar.length / 24) * 210;
            return (
              <g key={bar.key}>
                <text x={x + 33} y="12" textAnchor="middle" fontSize="8.5" fill="#6f6150">{bar.name}</text>
                <rect x={x} y={236} width="66" height="12" rx="6" fill="#e7dcc8" />
                <rect x={x} y={236 - h} width="66" height={h} rx="6" fill={bar.length >= 12 ? '#e5b45a' : '#3b5f9c'} />
                <text x={x + 33} y={252} textAnchor="middle" fontSize="9" fill="#2f261e">{bar.length.toFixed(1)} h</text>
                <text x={x + 33} y={268} textAnchor="middle" fontSize="7.5" fill="#8a7c68">{bar.date}</text>
              </g>
            );
          })}
        </g>
        <g transform="translate(78 340)">
          <rect width="220" height="44" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="17" fontSize="8.5" fill="#6f6150">当前日期</text>
          <text x="10" y="34" fontSize="11" fill="#b23a38">{dateOf(extra.dayOfYear)} · 昼长 {current.toFixed(1)} 小时</text>
        </g>
        <g transform="translate(326 334)">
          <rect width="232" height="50" rx="8" fill={polar ? (current >= 23.999 ? '#eef8ef' : '#eef2fb') : '#fffdf6'} stroke={polar ? '#3d7a4f' : '#d8c7aa'} />
          <text x="10" y="18" fontSize="8.5" fill="#6f6150">昼夜状态</text>
          <text x="10" y="37" fontSize="11" fill={polar ? '#3d7a4f' : '#2f261e'}>
            {polar ? (current >= 23.999 ? '出现极昼' : '出现极夜') : `昼 ${current.toFixed(1)} h · 夜 ${(24 - current).toFixed(1)} h`}
          </text>
        </g>
        <g transform="translate(590 70)">
          <text x="0" y="0" fontSize="8" fill="#8a7c68">24 h</text>
          <line x1="0" y1="8" x2="26" y2="8" stroke="#8a7c68" strokeDasharray="3 3" />
          <text x="0" y="216" fontSize="8" fill="#8a7c68">0 h</text>
        </g>
      </svg>
    </div>
  );
}

function ZonesStage({ extra }: { extra: RevolutionExtra }) {
  const cx = 330;
  const cy = 210;
  const r = 150;
  const yOf = (lat: number) => cy - Math.sin(lat * DEG) * r;
  const zones = [
    { name: '北寒带', from: 66.5, to: 90, color: '#2b67a3' },
    { name: '北温带', from: 23.5, to: 66.5, color: '#3d7a4f' },
    { name: '热带', from: -23.5, to: 23.5, color: '#c9771a' },
    { name: '南温带', from: -66.5, to: -23.5, color: '#3d7a4f' },
    { name: '南寒带', from: -90, to: -66.5, color: '#2b67a3' },
  ];
  const subsolar = declination(extra.dayOfYear);
  return (
    <div className="lv-stage rv-stage">
      <svg className="lv-svg rv-svg" viewBox="0 0 660 420" role="img" aria-label="五带与极昼极夜">
        <rect width="660" height="420" rx="18" fill="#f8f2e4" stroke="#d8c7aa" />
        <defs>
          <clipPath id="rv-globe"><circle cx={cx} cy={cy} r={r} /></clipPath>
        </defs>
        <circle cx={cx} cy={cy} r={r} fill="#eaf1f4" stroke="#3f657a" strokeWidth="1.5" />
        <g clipPath="url(#rv-globe)">
          {zones.map((zone) => {
            const top = Math.min(yOf(zone.to), yOf(zone.from));
            const height = Math.abs(yOf(zone.from) - yOf(zone.to));
            return <rect key={zone.name} x={cx - r} y={top} width={r * 2} height={height} fill={zone.color} opacity={extra.showZones ? 0.34 : 0.12} />;
          })}
          {zones.map((zone) => (
            <line key={zone.name} x1={cx - r} y1={yOf(zone.from)} x2={cx + r} y2={yOf(zone.from)} stroke="#6f6150" strokeWidth="0.8" strokeDasharray="4 3" />
          ))}
          <line x1={cx - r} y1={cy} x2={cx + r} y2={cy} stroke="#b23a38" strokeWidth="1.2" />
          <line x1={cx} y1={cy - r} x2={cx} y2={cy + r} stroke="#8a6b3f" strokeWidth="2" strokeDasharray="5 4" />
        </g>
        <circle cx={cx + 220} cy={cy} r="26" fill="#f2c15d" stroke="#c9771a" />
        {[-44, -22, 0, 22, 44].map((offset) => (
          <line key={offset} x1={cx + 186} y1={cy + offset} x2={cx + 4} y2={cy + offset * 1.4} stroke="#e5b45a" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.8" />
        ))}
        <text x={cx + 220} y={cy + 42} textAnchor="middle" fontSize="9" fill="#8a5a1a">太阳光</text>
        {[
          { lat: 66.5, label: '北极圈 66.5°N' },
          { lat: 23.5, label: '北回归线 23.5°N' },
          { lat: 0, label: '赤道 0°' },
          { lat: -23.5, label: '南回归线 23.5°S' },
          { lat: -66.5, label: '南极圈 66.5°S' },
        ].map((item) => (
          <text key={item.lat} x={cx - r - 8} y={yOf(item.lat) + 3} textAnchor="end" fontSize="7.5" fill="#8a7c68">{item.label}</text>
        ))}
        <g transform="translate(20 20)">
          <rect width="250" height="58" rx="9" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="18" fontSize="9" fill="#6f6150">太阳直射点</text>
          <text x="10" y="36" fontSize="14" fill="#b23a38">
            {Math.abs(subsolar).toFixed(1)}°{subsolar >= 0 ? 'N' : 'S'}
          </text>
          <text x="10" y="50" fontSize="7.5" fill="#8a7c68">直射点所在半球为夏半年</text>
        </g>
        <g transform="translate(430 330)">
          <rect width="204" height="58" rx="9" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="18" fontSize="8.5" fill="#6f6150">极昼极夜</text>
          <text x="10" y="35" fontSize="9" fill="#2f261e">
            {Math.abs(subsolar) < 0.3
              ? '全球昼夜平分'
              : subsolar > 0
                ? `北纬 ${(90 - Math.abs(subsolar)).toFixed(1)}° 以北为极昼`
                : `南纬 ${(90 - Math.abs(subsolar)).toFixed(1)}° 以南为极昼`}
          </text>
          <text x="10" y="50" fontSize="7.5" fill="#8a7c68">
            {Math.abs(subsolar) < 0.3
              ? '太阳直射赤道'
              : subsolar > 0
                ? `南纬 ${(90 - Math.abs(subsolar)).toFixed(1)}° 以南为极夜`
                : `北纬 ${(90 - Math.abs(subsolar)).toFixed(1)}° 以北为极夜`}
          </text>
        </g>
      </svg>
    </div>
  );
}

export default function RevolutionLab() {
  const runtimeRef = useRef<LessonRuntime | null>(null);
  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    onPlay: () => runtimeRef.current?.engine.togglePlay?.(),
  });
  runtimeRef.current = runtime;
  const { state } = runtime;
  const extra = useMemo(() => readExtra(state), [state]);
  const patch = runtime.patchExtra;
  const patchRef = useRef(patch);
  patchRef.current = patch;

  useEffect(() => {
    patchRef.current(STEP_DEFAULTS[state.step] ?? {});
  }, [state.step, state.resetSeq]);

  useEffect(() => {
    if (!extra.play) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const cur = typeof runtime.engine.state.dayOfYear === 'number' ? runtime.engine.state.dayOfYear : 172;
      const next = (cur + 1) % 365;
      patchRef.current({ dayOfYear: next, seasonPreset: '' });
    }, 55);
    return () => window.clearInterval(timer);
  }, [extra.play, runtime.engine]);

  const setDay = (day: number) => patch({ dayOfYear: day, seasonPreset: '' });
  const setSeason = (key: string) => {
    const season = SEASONS.find((item) => item.key === key);
    if (season) {
      if (state.play) runtime.engine.togglePlay?.();
      patch({ dayOfYear: season.day, seasonPreset: season.key });
    }
  };

  const notes = (
    <>
      <LessonNotesHead
        step={state.step}
        total={STEPS.length}
        title={STEPS[state.step]}
        lead={
          state.step === 0
            ? '地球斜着身子绕太阳公转，地轴始终指向北极星附近。'
            : state.step === 1
              ? '正因为地轴倾斜，太阳直射点才会在南北回归线之间往返。'
              : state.step === 2
                ? '直射点在北半球，北半球昼长夜短；直射点在南半球则相反。'
                : '根据太阳热量分布，地球表面划分为热带、温带和寒带。'
        }
      />
      <div className="n-body">
        <ControlSection title="日期" note="0–365 天">
          <TickSlider
            label="一年中的第几天"
            value={Math.round(extra.dayOfYear)}
            min={0}
            max={365}
            step={1}
            onChange={(value) => setDay(value)}
          />
          <PresetPills items={SEASONS.map((season) => ({ key: season.key, label: season.name }))} active={extra.seasonPreset} onSelect={setSeason} />
          <ToggleSwitch checked={Boolean(state.play)} onChange={() => runtime.engine.togglePlay?.()} label="自动走一年" hint="看直射点怎样南北移动" />
        </ControlSection>
        {state.step >= 1 ? (
          <ControlSection title="观察选项" note="直射光线与五带">
            <ToggleSwitch checked={extra.showRay} onChange={(checked) => patch({ showRay: checked })} label="显示直射光线" hint="从太阳指向地球的光线" />
            <ToggleSwitch checked={extra.showZones} onChange={(checked) => patch({ showZones: checked })} label="显示五带" hint="热带、温带与寒带" />
          </ControlSection>
        ) : null}
        {state.step >= 2 ? (
          <ControlSection title="探针纬度" note="-90°–90°">
            <TickSlider label="纬度" value={Math.round(extra.probeLat)} min={-90} max={90} step={1} unit="°" onChange={(value) => patch({ probeLat: value })} />
          </ControlSection>
        ) : null}
        <div className="lv-readouts">
          <Readout label="日期" value={dateOf(extra.dayOfYear)} tone="red" />
          <Readout label="直射点" value={`${Math.abs(declination(extra.dayOfYear)).toFixed(1)}°${declination(extra.dayOfYear) >= 0 ? 'N' : 'S'}`} tone="blue" />
          <Readout label="探针昼长" value={`${dayLength(extra.probeLat, declination(extra.dayOfYear)).toFixed(1)} h`} tone="green" />
        </div>
        <LessonPoints page={page} step={state.step} />
        <LessonThink page={page} note="先看直射点在哪个半球，再判断昼长；极昼极夜只发生在极圈以内。" />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={state.step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return (
    <LessonBook
      runtime={runtime}
      stage={
        state.step === 0 ? (
          <OrbitStage extra={extra} onDay={setDay} />
        ) : state.step === 1 ? (
          <DeclinationStage extra={extra} />
        ) : state.step === 2 ? (
          <DayLengthStage extra={extra} />
        ) : (
          <ZonesStage extra={extra} />
        )
      }
      notes={notes}
      stageFooter={<span className="rv-footer">{extra.seasonPreset ? SEASONS.find((season) => season.key === extra.seasonPreset)?.name : seasonName(extra.dayOfYear)}</span>}
      onTogglePlay={() => runtime.engine.togglePlay?.()}
      zoomTitle="绕着太阳走一年 · 矢量放大"
      theaterState={{ ...runtime.displayState, legend: LEGENDS[state.step] ?? LEGENDS[0] }}
    />
  );
}
