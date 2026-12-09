import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import './solar.css';

const page = pageBySlug.get('solar')!;

const STEPS = ['四级天体系统', '八大行星排座位', '公转的规律', '宜居带实验台'] as const;
const VIEWS: TheaterViewOption[] = [
  ['overview', '太阳系全景', '全景'],
  ['ecliptic', '黄道面上方', '黄道'],
  ['earth', '跟着地球看', '地球'],
  ['habitable', '宜居带特写', '宜居'],
];

interface PlanetDef {
  key: string;
  name: string;
  au: number;
  radius: number;
  period: number;
  color: string;
  accent: string;
  temp: string;
  kind: string;
}

const PLANETS: readonly PlanetDef[] = [
  { key: 'mercury', name: '水星', au: 0.39, radius: 5, period: 0.24, color: '#9c948a', accent: '#6f675f', temp: '-180 ~ 430℃', kind: '岩质' },
  { key: 'venus', name: '金星', au: 0.72, radius: 7, period: 0.62, color: '#e2c07a', accent: '#b98c46', temp: '约 465℃', kind: '岩质' },
  { key: 'earth', name: '地球', au: 1, radius: 8, period: 1, color: '#2f6fb0', accent: '#3d7a4f', temp: '约 15℃', kind: '岩质' },
  { key: 'mars', name: '火星', au: 1.52, radius: 6, period: 1.88, color: '#c0583a', accent: '#7d2f1d', temp: '约 -63℃', kind: '岩质' },
  { key: 'jupiter', name: '木星', au: 5.2, radius: 15, period: 11.86, color: '#d9b68a', accent: '#a05a3a', temp: '约 -110℃', kind: '气态' },
  { key: 'saturn', name: '土星', au: 9.58, radius: 13, period: 29.46, color: '#e4cf9c', accent: '#a8905c', temp: '约 -140℃', kind: '气态' },
  { key: 'uranus', name: '天王星', au: 19.2, radius: 10, period: 84.01, color: '#a9dfe6', accent: '#6fb4c2', temp: '约 -195℃', kind: '冰巨星' },
  { key: 'neptune', name: '海王星', au: 30.05, radius: 10, period: 164.8, color: '#4f79d8', accent: '#2b3f96', temp: '约 -200℃', kind: '冰巨星' },
];

const SCALE_LABELS = ['太阳系全景', '内太阳系', '地月系', '太阳近景'] as const;
const SCALE_NOTES = [
  '八颗行星、小行星带与太阳同框，先看整体秩序。',
  '水星到火星，四颗岩质行星挨得最近。',
  '地球和月球组成地月系，月地距离约 38 万千米。',
  '把镜头贴近太阳，看米粒组织与日冕。',
] as const;

const SHUFFLE = ['saturn', 'earth', 'mercury', 'jupiter', 'venus', 'neptune', 'mars', 'uranus'] as const;

const MISSIONS = [
  { key: 'none', name: '不显示', year: '—', note: '回到太阳系本身' },
  { key: 'tiangong', name: '天宫空间站', year: '2021 年至今', note: '近地轨道约 400 千米，中国人自己的太空家园' },
  { key: 'change', name: '嫦娥探月', year: '2007 年起', note: '地月转移、月面着陆与采样返回' },
  { key: 'tianwen', name: '天问探火', year: '2020 年发射', note: '一次实现“绕、着、巡”三步' },
] as const;

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { scaleLevel: 0, orbitRun: false },
  1: { scaleLevel: 0, realSize: false, orbitRun: false },
  2: { scaleLevel: 0, orbitRun: true, realSize: false },
  3: { scaleLevel: 0, auDist: 1, atmGreenhouse: 1, missionId: 'none', orbitRun: false },
};

const LEGENDS: Record<number, readonly LegendItem[]> = {
  0: [
    ['太阳', '#e5b45a', 'dot'],
    ['行星轨道', '#8a7c68', 'line'],
    ['当前尺度', '#b23a38', 'line'],
  ],
  1: [
    ['已就座行星', '#b23a38', 'dot'],
    ['待排行星', '#6f6150', 'dot'],
    ['正确座位', '#3d7a4f', 'fill'],
  ],
  2: [
    ['公转方向', '#b23a38', 'line'],
    ['小行星带', '#c98a2e', 'dot'],
    ['轨道面', '#2b67a3', 'fill'],
  ],
  3: [
    ['宜居带', '#3d7a4f', 'fill'],
    ['地球', '#2b67a3', 'dot'],
    ['中国航天', '#b23a38', 'line'],
  ],
};

const INITIAL_EXTRA = {
  scaleLevel: 0,
  planetOrder: 3,
  realSize: false,
  orbitRun: false,
  auDist: 1,
  atmGreenhouse: 1,
  missionId: 'none',
} as const;

interface SolarExtra {
  scaleLevel: number;
  planetOrder: number;
  realSize: boolean;
  orbitRun: boolean;
  auDist: number;
  atmGreenhouse: number;
  missionId: string;
}

const readExtra = (state: Parameters<typeof numOf>[0]): SolarExtra => ({
  scaleLevel: Math.max(0, Math.min(3, Math.round(numOf(state, 'scaleLevel', 0)))),
  planetOrder: Math.max(1, Math.min(8, Math.round(numOf(state, 'planetOrder', 3)))),
  realSize: boolOf(state, 'realSize', false),
  orbitRun: boolOf(state, 'orbitRun', false),
  auDist: Math.max(0.3, Math.min(2.4, numOf(state, 'auDist', 1))),
  atmGreenhouse: Math.max(0, Math.min(2, numOf(state, 'atmGreenhouse', 1))),
  missionId: strOf(state, 'missionId', 'none'),
});

const equilibriumTemp = (au: number, atm: number): number => 255.2 / Math.sqrt(au) - 273.15 + 33 * atm;

function starField(seed: number): readonly [number, number, number][] {
  let value = seed >>> 0;
  const next = () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
  return Array.from({ length: 90 }, () => [next() * 660, next() * 400, next() * 1.6 + 0.3]);
}

function SpaceStage({
  runtime,
  extra,
  placed,
  selected,
  tick,
  onSelectPlanet,
  onPlace,
}: {
  runtime: LessonRuntime;
  extra: SolarExtra;
  placed: readonly (string | null)[];
  selected: string | null;
  tick: number;
  onSelectPlanet: (key: string) => void;
  onPlace: (slot: number) => void;
}) {
  const step = runtime.state.step;
  const stars = useMemo(() => starField(37), []);
  const sun = { x: 340, y: 212 };
  const correctCount = placed.reduce((total, key, index) => (key && PLANETS[index]?.key === key ? total + 1 : total), 0);
  const temp = equilibriumTemp(extra.auDist, extra.atmGreenhouse);
  const water = temp < 0 ? '冰' : temp > 100 ? '水汽' : '液态水';

  if (step === 0) {
    const rings = [
      { r: 74, name: '地月系', note: '约 38 万 km' },
      { r: 132, name: '太阳系', note: '约 90 亿 km' },
      { r: 196, name: '银河系', note: '约 10 万光年' },
      { r: 268, name: '可观测宇宙', note: '约 930 亿光年' },
    ];
    return (
      <div className="lv-stage so-stage">
        <svg className="lv-svg so-svg" viewBox="0 0 680 420" role="img" aria-label="四级天体系统缩放示意">
          <defs>
            <radialGradient id="so-sun" cx="50%" cy="50%">
              <stop offset="0%" stopColor="#fff4c6" />
              <stop offset="45%" stopColor="#f2c15d" />
              <stop offset="100%" stopColor="#c9771a" />
            </radialGradient>
            <radialGradient id="so-space" cx="50%" cy="45%">
              <stop offset="0%" stopColor="#1c2740" />
              <stop offset="100%" stopColor="#0b1020" />
            </radialGradient>
          </defs>
          <rect width="680" height="420" rx="18" fill="url(#so-space)" />
          {stars.map(([x, y, r], index) => (
            <circle key={index} cx={x} cy={y} r={r} fill="#f7efd8" opacity={0.35 + (index % 5) * 0.12} />
          ))}
          {rings.map((ring, index) => {
            const active = index === extra.scaleLevel;
            return (
              <g key={ring.name}>
                <circle
                  cx={sun.x}
                  cy={sun.y}
                  r={ring.r}
                  fill="none"
                  stroke={active ? '#e5b45a' : '#7c879e'}
                  strokeWidth={active ? 2 : 1}
                  strokeDasharray={active ? undefined : '5 7'}
                  opacity={active ? 0.95 : 0.4}
                />
                <text x={sun.x + ring.r + 8} y={sun.y - 52 + index * 28} textAnchor="start" fontSize={active ? 12 : 10} fill={active ? '#ffe9b0' : '#aeb8c8'}>
                  {ring.name}
                </text>
                <text x={sun.x + ring.r + 8} y={sun.y - 40 + index * 28} textAnchor="start" fontSize={8} fill="#8794a8">
                  {ring.note}
                </text>
              </g>
            );
          })}
          <circle cx={sun.x} cy={sun.y} r={44 + extra.scaleLevel * 3} fill="url(#so-sun)" />
          <circle cx={sun.x} cy={sun.y} r={58 + extra.scaleLevel * 4} fill="none" stroke="#e5b45a" strokeWidth="1" opacity="0.35" />
          <text x={sun.x} y={sun.y + 5} textAnchor="middle" fontSize={15} fill="#4a2b0c">太阳</text>
          {PLANETS.map((planet, index) => {
            const angle = (index / PLANETS.length) * Math.PI * 2 - Math.PI / 2;
            const radius = 94 + index * 17;
            const x = sun.x + Math.cos(angle) * radius;
            const y = sun.y + Math.sin(angle) * radius;
            return <circle key={planet.key} cx={x} cy={y} r={3.4} fill={planet.color} stroke="#fff8e8" strokeWidth="0.7" opacity="0.9" />;
          })}
          <g transform="translate(22 356)">
            <rect width="300" height="44" rx="10" fill="#111a2d" stroke="#46536b" />
            <text x="12" y="18" fontSize="10" fill="#f5ecd7">{SCALE_LABELS[extra.scaleLevel]}</text>
            <text x="12" y="33" fontSize="8.5" fill="#9aa8be">{SCALE_NOTES[extra.scaleLevel]}</text>
          </g>
          <g transform="translate(468 350)">
            <text x="0" y="0" fontSize="9" fill="#9aa8be">再往外：银河系 → 可观测宇宙</text>
            <line x1="0" y1="8" x2="188" y2="8" stroke="#e5b45a" strokeDasharray="3 4" />
            <circle cx="188" cy="8" r="3" fill="#e5b45a" />
          </g>
        </svg>
        <div className="so-mini-legend">
          <span><i style={{ background: '#e5b45a' }} />太阳</span>
          <span><i style={{ background: '#8a7c68' }} />轨道</span>
          <span><i style={{ background: '#b23a38' }} />当前尺度</span>
        </div>
      </div>
    );
  }

  if (step === 1) {
    return (
      <div className="lv-stage so-stage">
        <svg className="lv-svg so-svg" viewBox="0 0 680 420" role="img" aria-label="八大行星排座位">
          <defs>
            <radialGradient id="so-sun2" cx="50%" cy="50%">
              <stop offset="0%" stopColor="#fff4c6" />
              <stop offset="45%" stopColor="#f2c15d" />
              <stop offset="100%" stopColor="#c9771a" />
            </radialGradient>
          </defs>
          <rect width="680" height="420" rx="18" fill="#0d1424" />
          {stars.map(([x, y, r], index) => (
            <circle key={index} cx={x} cy={y} r={r} fill="#f7efd8" opacity={0.25 + (index % 4) * 0.1} />
          ))}
          <circle cx="340" cy="196" r="34" fill="url(#so-sun2)" />
          <text x="340" y="200" textAnchor="middle" fontSize="12" fill="#4a2b0c">太阳</text>
          {PLANETS.map((planet, index) => {
            const angle = -Math.PI / 2 + (index / PLANETS.length) * Math.PI * 2;
            const radius = 96 + index * 22;
            const x = 340 + Math.cos(angle) * radius;
            const y = 196 + Math.sin(angle) * radius * 0.72;
            const occupant = placed[index];
            const def = PLANETS.find((item) => item.key === occupant);
            return (
              <g key={planet.key} onClick={() => onPlace(index)} className="so-slot">
                <circle
                  cx={x}
                  cy={y}
                  r={extra.realSize ? 9 + planet.radius * 0.62 : 18}
                  fill="#172238"
                  stroke={occupant ? (def?.key === planet.key ? '#3d7a4f' : '#b23a38') : '#5e6b82'}
                  strokeWidth="1.2"
                  strokeDasharray={occupant ? undefined : '4 3'}
                />
                <text x={x} y={y + 3} textAnchor="middle" fontSize="9" fill={occupant ? '#fff6e4' : '#8d9ab0'}>{occupant ? def?.name : index + 1}</text>
              </g>
            );
          })}
          <text x="340" y="34" textAnchor="middle" fontSize="12" fill="#f1e6cf">把八颗行星放回离太阳由近及远的八个座位</text>
          <text x="340" y="52" textAnchor="middle" fontSize="9" fill="#8fa0b8">按“水金地火木土天海”的顺序，点行星再点座位也可以</text>
          <g transform="translate(36 346)">
            {SHUFFLE.map((key, index) => {
              const planet = PLANETS.find((item) => item.key === key)!;
              const used = placed.includes(key);
              return (
                <g
                  key={key}
                  transform={`translate(${index * 76} 0)`}
                  className={`so-tray${selected === key ? ' on' : ''}${used ? ' used' : ''}`}
                  onPointerDown={() => !used && onSelectPlanet(key)}
                >
                  <rect x="-32" y="-18" width="64" height="38" rx="8" fill={used ? '#172033' : '#1b2740'} stroke={selected === key ? '#e5b45a' : '#4b5a73'} />
                  <circle cx="0" cy="-3" r={Math.max(3, planet.radius * (extra.realSize ? 1.05 : 0.55))} fill={planet.color} opacity={used ? 0.25 : 1} />
                  <text x="0" y="13" textAnchor="middle" fontSize="8.5" fill={used ? '#5d6a7f' : '#e8ddc6'}>{planet.name}</text>
                </g>
              );
            })}
          </g>
          <text x="340" y="400" textAnchor="middle" fontSize="9.5" fill={correctCount === 8 ? '#8fd0a0' : '#d8b06a'}>
            {correctCount === 8 ? '全部就座正确：从太阳向外，岩质行星在前，气态与冰巨星在后。' : `已就座 ${placed.filter(Boolean).length} / 8 · 位置正确 ${correctCount} / 8`}
          </text>
        </svg>
      </div>
    );
  }

  if (step === 2) {
    const t = tick * 0.004;
    return (
      <div className="lv-stage so-stage">
        <svg className="lv-svg so-svg" viewBox="0 0 680 420" role="img" aria-label="公转轨道与小行星带">
          <defs>
            <radialGradient id="so-sun3" cx="50%" cy="50%">
              <stop offset="0%" stopColor="#fff4c6" />
              <stop offset="45%" stopColor="#f2c15d" />
              <stop offset="100%" stopColor="#c9771a" />
            </radialGradient>
          </defs>
          <rect width="680" height="420" rx="18" fill="#0d1424" />
          {stars.map(([x, y, r], index) => (
            <circle key={index} cx={x} cy={y} r={r} fill="#f7efd8" opacity={0.2 + (index % 4) * 0.08} />
          ))}
          <circle cx="340" cy="210" r="28" fill="url(#so-sun3)" />
          <text x="340" y="214" textAnchor="middle" fontSize="10" fill="#4a2b0c">太阳</text>
          {PLANETS.map((planet, index) => {
            const rx = 76 + index * 32;
            const ry = 48 + index * 19;
            const angle = t / Math.max(0.3, planet.period) + index * 0.7;
            const x = 340 + Math.cos(angle) * rx;
            const y = 210 + Math.sin(angle) * ry;
            return (
              <g key={planet.key}>
                <ellipse cx="340" cy="210" rx={rx} ry={ry} fill="none" stroke="#56647c" strokeWidth="0.7" opacity="0.55" />
                {index === 0 ? (
                  <g>
                    <path d={`M ${340 + rx - 6} 204 L ${340 + rx + 6} 204 L ${340 + rx} 216 Z`} fill="#b23a38" />
                    <text x={340 + rx + 4} y="204" fontSize="8" fill="#b23a38">公转方向</text>
                  </g>
                ) : null}
                <circle cx={x} cy={y} r={Math.max(3, planet.radius * (extra.realSize ? 0.9 : 0.55))} fill={planet.color} stroke="#fff8e8" strokeWidth="0.6" />
                <text x={x} y={y - 7} textAnchor="middle" fontSize="8.5" fill="#e9dfca">{planet.name}</text>
              </g>
            );
          })}
          <g opacity="0.85">
            {Array.from({ length: 46 }, (_, index) => {
              const angle = (index / 46) * Math.PI * 2 + t * 0.15;
              const x = 340 + Math.cos(angle) * 236;
              const y = 210 + Math.sin(angle) * 133;
              return <circle key={index} cx={x} cy={y} r={1.6} fill="#c98a2e" />;
            })}
            <text x="340" y="76" textAnchor="middle" fontSize="8.5" fill="#d9b46e">小行星带（火星与木星之间）</text>
          </g>
          <g transform="translate(22 338)">
            <rect width="238" height="58" rx="9" fill="#111a2d" stroke="#46536b" />
            <text x="12" y="18" fontSize="9" fill="#f5ecd7">三条共同规律</text>
            <text x="12" y="34" fontSize="8" fill="#9aa8be">同向：都自西向东绕太阳</text>
            <text x="12" y="46" fontSize="8" fill="#9aa8be">共面：轨道几乎在同一平面</text>
            <text x="12" y="58" fontSize="8" fill="#9aa8be">近圆：轨道偏心率很小</text>
          </g>
          <g transform="translate(430 340)">
            <rect width="220" height="52" rx="9" fill="#111a2d" stroke="#46536b" />
            <text x="12" y="18" fontSize="9" fill="#f5ecd7">越远的行星，公转越慢</text>
            <text x="12" y="34" fontSize="8" fill="#9aa8be">水星 88 天 · 地球 365 天</text>
            <text x="12" y="46" fontSize="8" fill="#9aa8be">海王星约 165 年</text>
          </g>
        </svg>
      </div>
    );
  }

  const earthX = 196 + (extra.auDist - 0.3) * 150;
  const mission = MISSIONS.find((item) => item.key === extra.missionId) ?? MISSIONS[0];
  return (
    <div className="lv-stage so-stage">
      <svg className="lv-svg so-svg" viewBox="0 0 680 420" role="img" aria-label="日地距离、大气与宜居带实验台">
        <defs>
          <radialGradient id="so-sun4" cx="50%" cy="50%">
            <stop offset="0%" stopColor="#fff4c6" />
            <stop offset="45%" stopColor="#f2c15d" />
            <stop offset="100%" stopColor="#c9771a" />
          </radialGradient>
        </defs>
        <rect width="680" height="420" rx="18" fill="#0d1424" />
        {stars.map(([x, y, r], index) => (
          <circle key={index} cx={x} cy={y} r={r} fill="#f7efd8" opacity={0.18 + (index % 4) * 0.08} />
        ))}
        <circle cx="112" cy="190" r="52" fill="url(#so-sun4)" />
        <circle cx="112" cy="190" r="72" fill="none" stroke="#e5b45a" strokeWidth="1" opacity="0.35" />
        <text x="112" y="250" textAnchor="middle" fontSize="10" fill="#f5e9c8">太阳</text>
        <rect x="214" y="104" width="218" height="172" rx="86" fill="#3d7a4f" opacity="0.16" stroke="#7fb28c" strokeDasharray="5 5" />
        <text x="323" y="96" textAnchor="middle" fontSize="10" fill="#9ed0ac">宜居带（液态水可以稳定存在）</text>
        <line x1="112" y1="300" x2="560" y2="300" stroke="#6b7890" strokeWidth="1" />
        {[0.3, 0.6, 1, 1.5, 2, 2.4].map((au) => {
          const x = 196 + (au - 0.3) * 150;
          return (
            <g key={au}>
              <line x1={x} y1="294" x2={x} y2="306" stroke="#6b7890" />
              <text x={x} y="320" textAnchor="middle" fontSize="7.5" fill="#8d9ab0">{au} AU</text>
            </g>
          );
        })}
        <line x1="112" y1="190" x2={earthX} y2="190" stroke="#e5b45a" strokeDasharray="4 4" />
        <circle cx={earthX} cy="190" r={10 + extra.auDist * 2} fill="#2f6fb0" stroke="#d8ecff" strokeWidth="1" />
        <circle cx={earthX - 4} cy="186" r="3" fill="#3d7a4f" opacity="0.9" />
        <text x={earthX} y="170" textAnchor="middle" fontSize="9" fill="#dbe9fb">地球 · {extra.auDist.toFixed(2)} AU</text>
        <g transform="translate(452 82)">
          <rect width="196" height="122" rx="12" fill="#111a2d" stroke="#46536b" />
          <text x="12" y="20" fontSize="9" fill="#f5ecd7">地表温度实验</text>
          <text x="12" y="42" fontSize="8" fill="#9aa8be">太阳常数 ÷ 距离²</text>
          <text x="12" y="68" fontSize="22" fill={temp > 100 ? '#e08a6a' : temp < 0 ? '#8ec5ef' : '#9ed0ac'}>{temp.toFixed(1)}℃</text>
          <text x="12" y="88" fontSize="8" fill="#9aa8be">大气温室加成 {extra.atmGreenhouse.toFixed(2)}</text>
          <text x="12" y="106" fontSize="9" fill="#f5ecd7">水的状态：{water}{water === '液态水' ? ' ✓' : ''}</text>
        </g>
        <g transform="translate(452 218)">
          <rect width="196" height="98" rx="12" fill="#111a2d" stroke="#46536b" />
          <text x="12" y="19" fontSize="9" fill="#f5ecd7">中国航天时间轴</text>
          <text x="12" y="38" fontSize="10" fill="#e5b45a">{mission.name}</text>
          <text x="12" y="54" fontSize="8" fill="#9aa8be">{mission.year}</text>
          <text x="12" y="72" fontSize="8" fill="#c7d2e2">{mission.note}</text>
        </g>
        <g transform="translate(28 338)">
          <text x="0" y="0" fontSize="9" fill="#9aa8be">把地球拖近太阳：变热；拖远：变冷。再调大气，看温室效应。</text>
          <text x="0" y="20" fontSize="8.5" fill="#d8b06a">公式：T ≈ 255.2 ÷ √(AU) − 273.15 + 33 × 大气系数（℃）</text>
        </g>
        {extra.missionId !== 'none' ? (
          <g>
            <path d={`M ${earthX + 12} 190 Q ${(earthX + 500) / 2} 60 520 110`} fill="none" stroke="#b23a38" strokeWidth="1.6" strokeDasharray="5 4" />
            <text x="520" y="100" textAnchor="middle" fontSize="8" fill="#e8a29f">{mission.name}</text>
          </g>
        ) : null}
      </svg>
    </div>
  );
}

export default function SolarLab() {
  const [placed, setPlaced] = useState<(string | null)[]>(() => Array(8).fill(null));
  const [selected, setSelected] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const playActionRef = useRef<() => void>(() => {});
  const reset = useCallback(() => {
    setPlaced(Array(8).fill(null));
    setSelected(null);
    setTick(0);
  }, []);
  const runtimeRef = useRef<LessonRuntime | null>(null);
  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    onPlay: () => playActionRef.current(),
    onReset: reset,
  });
  runtimeRef.current = runtime;
  const { state } = runtime;
  const extra = useMemo(() => readExtra(state), [state]);
  const patch = runtime.patchExtra;
  const patchRef = useRef(patch);
  patchRef.current = patch;
  playActionRef.current = () => {
    if (state.step === 2) patch({ orbitRun: !extra.orbitRun });
  };

  useEffect(() => {
    patchRef.current(STEP_DEFAULTS[state.step] ?? {});
    setPlaced(Array(8).fill(null));
    setSelected(null);
  }, [state.step, state.resetSeq]);

  useEffect(() => {
    if (!extra.orbitRun || runtime.paused2d) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setTick((value) => value + 1);
    }, 40);
    return () => window.clearInterval(timer);
  }, [extra.orbitRun, runtime.paused2d]);

  const place = (slot: number) => {
    if (!selected) return;
    setPlaced((current) => {
      const next = [...current];
      const previous = next.indexOf(selected);
      if (previous >= 0) next[previous] = null;
      const displaced = next[slot];
      next[slot] = selected;
      if (displaced) {
        const free = next.findIndex((item, index) => item === null && index !== slot);
        if (free >= 0) next[free] = displaced;
      }
      return next;
    });
    const index = PLANETS.findIndex((planet) => planet.key === selected);
    patch({ planetOrder: (index >= 0 ? index : slot) + 1 });
    setSelected(null);
  };

  const notes = (
    <>
      <LessonNotesHead
        step={state.step}
        total={STEPS.length}
        title={STEPS[state.step]}
        lead={
          state.step === 0
            ? '从地月系一路放大到可观测宇宙，先建立“尺度感”。'
            : state.step === 1
              ? '八颗行星离太阳由近及远，各有自己的座位。'
              : state.step === 2
                ? '行星绕日公转不是乱转：同向、共面、近圆，是三条共同规律。'
                : '把地球挪近挪远、调大气，看看液态水能不能稳定存在。'
        }
      />
      <div className="n-body">
        {state.step === 0 ? (
          <ControlSection title="缩放尺度" note="0 最远，3 最近">
            <TickSlider
              label="天体系统尺度"
              value={extra.scaleLevel}
              min={0}
              max={3}
              step={1}
              onChange={(value) => patch({ scaleLevel: value })}
            />
            <PresetPills
              items={SCALE_LABELS.map((label, index) => ({ key: String(index), label }))}
              active={String(extra.scaleLevel)}
              onSelect={(key) => patch({ scaleLevel: Number(key) })}
            />
            <p className="so-hint">当前：{SCALE_NOTES[extra.scaleLevel]}</p>
          </ControlSection>
        ) : null}
        {state.step === 1 ? (
          <ControlSection title="排座位挑战" note="点行星，再点座位">
            <div className="so-tray-panel">
              {SHUFFLE.map((key) => {
                const planet = PLANETS.find((item) => item.key === key)!;
                const used = placed.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    className={`so-chip${selected === key ? ' on' : ''}`}
                    disabled={used}
                    onClick={() => setSelected(key)}
                  >
                    <i style={{ background: planet.color }} />
                    {planet.name}
                  </button>
                );
              })}
            </div>
            <div className="so-slot-row">
              {placed.map((key, index) => (
                <button key={index} type="button" className={selected ? 'so-slot-btn ready' : 'so-slot-btn'} onClick={() => place(index)}>
                  {index + 1}
                  {key ? ` · ${PLANETS.find((planet) => planet.key === key)?.name}` : ''}
                </button>
              ))}
            </div>
            <ToggleSwitch checked={extra.realSize} onChange={(checked) => patch({ realSize: checked })} label="真实大小比例" hint="打开后气态行星会明显变大" />
          </ControlSection>
        ) : null}
        {state.step === 2 ? (
          <ControlSection title="公转观察" note="看方向、轨道面与速度">
            <ToggleSwitch checked={extra.orbitRun} onChange={(checked) => patch({ orbitRun: checked })} label="让行星转起来" hint="水星最快，海王星最慢" />
            <ToggleSwitch checked={extra.realSize} onChange={(checked) => patch({ realSize: checked })} label="真实大小比例" hint="大小按地球半径倍数放大" />
            <div className="so-law-list">
              <span><b>同向</b> 自西向东</span>
              <span><b>共面</b> 黄道面附近</span>
              <span><b>近圆</b> 偏心率很小</span>
            </div>
          </ControlSection>
        ) : null}
        {state.step === 3 ? (
          <>
            <ControlSection title="日地距离" note="0.3–2.4 AU">
              <TickSlider label="地球到太阳" value={Number(extra.auDist.toFixed(2))} min={0.3} max={2.4} step={0.01} unit="AU" onChange={(value) => patch({ auDist: value })} />
              <TickSlider label="大气温室加成" value={Number(extra.atmGreenhouse.toFixed(2))} min={0} max={2} step={0.05} onChange={(value) => patch({ atmGreenhouse: value })} />
            </ControlSection>
            <ControlSection title="中国航天" note="在 3D 中点亮任务轨迹">
              <PresetPills
                items={MISSIONS.map((mission) => ({ key: mission.key, label: mission.name }))}
                active={extra.missionId}
                onSelect={(key) => patch({ missionId: key })}
              />
            </ControlSection>
          </>
        ) : null}
        <div className="lv-readouts">
          <Readout label="当前尺度" value={SCALE_LABELS[extra.scaleLevel]} tone="red" />
          <Readout label="焦点行星" value={PLANETS[extra.planetOrder - 1]?.name ?? '地球'} tone="blue" />
          <Readout label="估算温度" value={state.step === 3 ? `${equilibriumTemp(extra.auDist, extra.atmGreenhouse).toFixed(0)}℃` : '—'} tone="green" />
        </div>
        <LessonPoints page={page} step={state.step} />
        <LessonThink page={page} note="先比较“距离改变”和“大气改变”各自让温度变化多少，再判断水能不能以液态存在。" />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={state.step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return (
    <LessonBook
      runtime={runtime}
      stage={
        <SpaceStage
          runtime={runtime}
          extra={extra}
          placed={placed}
          selected={selected}
          tick={tick}
          onSelectPlanet={setSelected}
          onPlace={place}
        />
      }
      notes={notes}
      stageFooter={<span className="so-footer-chip">{state.step === 1 ? '排座位挑战' : state.step === 3 ? '宜居带实验' : '实时联动 3D'}</span>}
      onTogglePlay={() => {
        if (state.step === 3) {
          patch({
            missionId:
              extra.missionId === 'none'
                ? 'tiangong'
                : extra.missionId === 'tiangong'
                  ? 'change'
                  : extra.missionId === 'change'
                    ? 'tianwen'
                    : 'none',
          });
        } else {
          patch({ orbitRun: !extra.orbitRun });
        }
      }}
      playActive={state.step === 3 ? extra.missionId !== 'none' : extra.orbitRun}
      playLabels={state.step === 3 ? ['演示航天', '切换任务'] : ['播放公转', '暂停公转']}
      zoomTitle="太阳系的座位表 · 矢量放大"
      theaterState={{ ...runtime.displayState, legend: LEGENDS[state.step] ?? LEGENDS[0] }}
    />
  );
}
