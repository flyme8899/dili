import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoCircle, geoEquirectangular, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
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
import './plates.css';

const page = pageBySlug.get('plates')!;

const STEPS = [
  '七大板块的拼图',
  '碰撞与张裂的剖面',
  '地震带和火山带',
  '海陆的未来推演',
] as const;

const VIEWS: TheaterViewOption[] = [
  ['flat', '摊平的板块图', '平面'],
  ['tilt', '斜看板块地球', '斜看'],
  ['top', '从北极上空看', '俯看'],
  ['crust', '剖开地壳', '剖面'],
];

const INK = '#2f261e';
const SOFT = '#6f6150';
const PAPER = '#fbf7ec';
const LAND = '#e4d4ad';
const RED = '#b23a38';
const GOLD = '#c98a2e';

const CRUST_PART_NAMES: Record<string, string> = {
  mantle: '地幔',
  slab: '俯冲板片',
  wedge: '地幔楔',
  crust: '大陆地壳',
  water: '海水',
  newLeft: '新生的洋壳',
  newRight: '新生的洋壳',
  magma: '岩浆',
  volcano: '火山',
  quake: '震源',
};

interface PlateDef {
  key: string;
  name: string;
  short: string;
  area: string;
  color: string;
  center: readonly [number, number];
  radius: number;
  motion: string;
  note: string;
}

const PLATES: readonly PlateDef[] = [
  {
    key: 'pacific',
    name: '太平洋板块',
    short: '太平洋',
    area: '约 1.03 亿 km²',
    color: '#5f86a0',
    center: [178, 2],
    radius: 54,
    motion: '向西北俯冲',
    note: '几乎全部是海洋，四周被海沟和岛弧包围，是环太平洋火山地震带的主角。',
  },
  {
    key: 'eurasia',
    name: '欧亚板块',
    short: '欧亚',
    area: '约 6800 万 km²',
    color: '#c9771a',
    center: [72, 48],
    radius: 42,
    motion: '整体向东偏南',
    note: '与印度板块碰撞，挤出青藏高原和喜马拉雅山脉。',
  },
  {
    key: 'indo',
    name: '印度洋板块',
    short: '印度洋',
    area: '约 5900 万 km²',
    color: '#8a4f6e',
    center: [105, -18],
    radius: 38,
    motion: '向北挤压',
    note: '包括印度半岛、澳大利亚大陆和印度洋东部，北缘与欧亚板块强烈碰撞。',
  },
  {
    key: 'africa',
    name: '非洲板块',
    short: '非洲',
    area: '约 6100 万 km²',
    color: '#b8862f',
    center: [20, 4],
    radius: 36,
    motion: '缓慢向北',
    note: '东非大裂谷是非洲板块内部张裂的地方，未来可能长出新的大洋。',
  },
  {
    key: 'northamerica',
    name: '北美洲板块',
    short: '北美',
    area: '约 5800 万 km²',
    color: '#7f9a78',
    center: [-102, 46],
    radius: 36,
    motion: '向西偏南',
    note: '西缘与太平洋板块相遇，形成落基山、海岸山脉和圣安德烈斯断层。',
  },
  {
    key: 'southamerica',
    name: '南美洲板块',
    short: '南美',
    area: '约 3200 万 km²',
    color: '#c2a25e',
    center: [-61, -20],
    radius: 28,
    motion: '向西偏北',
    note: '纳斯卡板块俯冲到南美洲板块下面，挤出安第斯山脉和深海沟。',
  },
  {
    key: 'antarctica',
    name: '南极洲板块',
    short: '南极',
    area: '约 1700 万 km²',
    color: '#9fb4bd',
    center: [0, -82],
    radius: 28,
    motion: '几乎原地缓慢转动',
    note: '四周被洋中脊环绕，冰盖下面同样有火山和断裂带。',
  },
];

const EXTRA_PLATES: readonly PlateDef[] = [
  {
    key: 'nazca',
    name: '纳斯卡板块',
    short: '纳斯卡',
    area: '约 1500 万 km²',
    color: '#8f6d8f',
    center: [-96, -16],
    radius: 12,
    motion: '向东俯冲',
    note: '一小块海洋板块，正钻到南美洲板块下面。',
  },
  {
    key: 'philippine',
    name: '菲律宾板块',
    short: '菲律宾',
    area: '约 1200 万 km²',
    color: '#6f8f6f',
    center: [132, 12],
    radius: 10,
    motion: '向西俯冲',
    note: '菲律宾海沟、日本海沟和马里亚纳海沟都与它有关。',
  },
];

const ALL_PLATES = [...PLATES, ...EXTRA_PLATES];

const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
const landFeature = feature(topology, topology.objects.land) as unknown as GeoPermissibleObjects;

const projection = geoEquirectangular()
  .rotate([-180, 0])
  .fitExtent(
    [
      [30, 26],
      [650, 354],
    ],
    { type: 'Sphere' },
  );
const geoPathDraw = geoPath(projection);

const plateShape = (plate: PlateDef): string =>
  geoPathDraw(
    geoCircle()
      .center([plate.center[0], plate.center[1]])
      .radius(plate.radius)() as unknown as GeoPermissibleObjects,
  ) ?? '';

const project = (lon: number, lat: number): readonly [number, number] => {
  const point = projection([lon, lat]);
  return point ? [point[0], point[1]] : [0, 0];
};

interface QuakePoint {
  lon: number;
  lat: number;
  mag: number;
  name: string;
  belt: 'pacific' | 'med';
}

const QUAKES: readonly QuakePoint[] = [
  { lon: 142, lat: 38, mag: 9.1, name: '日本海沟 · 2011', belt: 'pacific' },
  { lon: 122, lat: 24, mag: 7.3, name: '台湾花莲 · 2024', belt: 'pacific' },
  { lon: 121, lat: 14, mag: 7.1, name: '菲律宾吕宋 · 2022', belt: 'pacific' },
  { lon: 95, lat: 3, mag: 9.1, name: '苏门答腊 · 2004', belt: 'pacific' },
  { lon: 148, lat: -6, mag: 7.6, name: '巴布亚新几内亚 · 2022', belt: 'pacific' },
  { lon: 178, lat: -18, mag: 8.2, name: '汤加海沟 · 2022', belt: 'pacific' },
  { lon: -73, lat: -30, mag: 8.8, name: '智利马乌莱 · 2010', belt: 'pacific' },
  { lon: -122, lat: 38, mag: 7.9, name: '旧金山 · 1906', belt: 'pacific' },
  { lon: -150, lat: 60, mag: 9.2, name: '阿拉斯加 · 1964', belt: 'pacific' },
  { lon: 145, lat: 44, mag: 8.3, name: '千岛海沟 · 2006', belt: 'pacific' },
  { lon: 26, lat: 38, mag: 7.8, name: '土耳其东部 · 2023', belt: 'med' },
  { lon: 45, lat: 35, mag: 7.3, name: '伊朗克尔曼沙赫 · 2017', belt: 'med' },
  { lon: 70, lat: 34, mag: 7.6, name: '阿富汗兴都库什 · 2015', belt: 'med' },
  { lon: 86, lat: 28, mag: 8.1, name: '尼泊尔 · 2015', belt: 'med' },
  { lon: 96, lat: 24, mag: 7.8, name: '缅甸 · 2016', belt: 'med' },
  { lon: 103, lat: -2, mag: 7.6, name: '苏门答腊西部 · 2009', belt: 'med' },
];

const VOLCANOES: readonly [number, number, string][] = [
  [140, 35, '富士山'],
  [121, 14, '塔阿尔'],
  [110, -7, '默拉皮'],
  [175, -39, '鲁阿佩胡'],
  [-155, 19, '基拉韦厄'],
  [-122, 46, '圣海伦斯'],
  [-70, -22, '亚拉'],
  [15, 38, '埃特纳'],
  [35, 39, '埃尔吉耶斯'],
  [105, -6, '喀拉喀托'],
];

const BELT_PACIFIC: readonly (readonly [number, number])[] = [
  [-150, 60],
  [-130, 50],
  [-122, 38],
  [-105, 22],
  [-85, 8],
  [-73, -30],
  [-72, -45],
  [178, -18],
  [150, -6],
  [140, 35],
  [145, 44],
  [160, 52],
  [178, 58],
];

const BELT_MED: readonly (readonly [number, number])[] = [
  [10, 38],
  [26, 38],
  [45, 35],
  [70, 34],
  [86, 28],
  [96, 24],
  [103, -2],
  [110, -7],
];

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { sceneMode: 'globe', selectedPlate: 'pacific', curlProgress: 1, splitAmount: 0.55 },
  1: { sceneMode: 'crust', boundaryMode: 'convergent', pushAmount: 0.65, showQuakes: true },
  2: { sceneMode: 'globe', showQuakes: true, showVolcanoes: true, curlProgress: 1, splitAmount: 0.55 },
  3: { sceneMode: 'globe', scenario: 'himalaya', futureMya: 0, boundaryMode: 'convergent', pushAmount: 0.9 },
};

interface PlatesExtra {
  selectedPlate: string;
  showQuakes: boolean;
  showVolcanoes: boolean;
  boundaryMode: string;
  pushAmount: number;
  curlProgress: number;
  splitAmount: number;
  sceneMode: string;
  crustPart: string;
  futureMya: number;
  scenario: string;
  quakeMag: number;
}

const readExtra = (runtime: LessonRuntime): PlatesExtra => ({
  selectedPlate: strOf(runtime.state, 'selectedPlate', 'pacific'),
  showQuakes: boolOf(runtime.state, 'showQuakes', true),
  showVolcanoes: boolOf(runtime.state, 'showVolcanoes', true),
  boundaryMode: strOf(runtime.state, 'boundaryMode', 'convergent'),
  pushAmount: numOf(runtime.state, 'pushAmount', 0.65),
  curlProgress: numOf(runtime.state, 'curlProgress', 1),
  splitAmount: numOf(runtime.state, 'splitAmount', 0.55),
  sceneMode: strOf(runtime.state, 'sceneMode', 'globe'),
  crustPart: strOf(runtime.state, 'crustPart', ''),
  futureMya: numOf(runtime.state, 'futureMya', 0),
  scenario: strOf(runtime.state, 'scenario', 'himalaya'),
  quakeMag: numOf(runtime.state, 'quakeMag', 6),
});

const LEGENDS: Record<number, readonly [string, string, 'line' | 'dot' | 'fill'][]> = {
  0: [
    ['板块边界', '#2f261e', 'line'],
    ['当前选中板块', '#b23a38', 'fill'],
    ['运动方向', '#c98a2e', 'line'],
  ],
  1: [
    ['大陆地壳', '#c9771a', 'fill'],
    ['大洋地壳', '#5f86a0', 'fill'],
    ['震源', '#b23a38', 'dot'],
  ],
  2: [
    ['地震', '#b23a38', 'dot'],
    ['火山', '#c9771a', 'dot'],
    ['板块边界', '#2f261e', 'line'],
  ],
  3: [
    ['现在', '#2f261e', 'line'],
    ['未来推测', '#b23a38', 'line'],
    ['新洋壳', '#5f86a0', 'fill'],
  ],
};

function Arrow({ from, to, color = GOLD }: { from: [number, number]; to: [number, number]; color?: string }) {
  return (
    <g>
      <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke={color} strokeWidth="2.2" />
      <circle cx={to[0]} cy={to[1]} r="3.2" fill={color} />
    </g>
  );
}

const pacificBeltPath =
  geoPathDraw({
    type: 'LineString',
    coordinates: BELT_PACIFIC.map(([lon, lat]) => [lon, lat]),
  } as GeoPermissibleObjects) ?? '';
const medBeltPath =
  geoPathDraw({
    type: 'LineString',
    coordinates: BELT_MED.map(([lon, lat]) => [lon, lat]),
  } as GeoPermissibleObjects) ?? '';

const MOTION_ARROWS: Record<string, readonly [number, number]> = {
  pacific: [-18, -12],
  eurasia: [18, 8],
  indo: [0, -18],
  africa: [0, -15],
  northamerica: [-18, 8],
  southamerica: [-18, -8],
  antarctica: [0, 0],
  nazca: [16, 0],
  philippine: [-16, 0],
};

function PlateMap({
  extra,
  mode,
  focus,
  onPickPlate,
  onPickQuake,
}: {
  extra: PlatesExtra;
  mode: 'plates' | 'quakes';
  focus: QuakePoint | null;
  onPickPlate: (key: string) => void;
  onPickQuake: (point: QuakePoint | null) => void;
}) {
  const selected = ALL_PLATES.find((plate) => plate.key === extra.selectedPlate) ?? PLATES[0];
  return (
    <div className="lv-stage pl-stage">
      <svg viewBox="0 0 680 380" className="lv-svg" role="img" aria-label="七大板块分布图">
        <defs>
          <linearGradient id="pl-sea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#dcebef" />
            <stop offset="1" stopColor="#b9d2dc" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="680" height="380" rx="14" fill={PAPER} />
        <path d={geoPathDraw({ type: 'Sphere' }) ?? ''} fill="url(#pl-sea)" stroke="#8a7c68" strokeWidth="1.1" />
        {ALL_PLATES.map((plate) => {
          const on = plate.key === selected.key;
          return (
            <path
              key={plate.key}
              d={plateShape(plate)}
              fill={plate.color}
              fillOpacity={on ? 0.38 : 0.18}
              stroke={on ? RED : plate.color}
              strokeWidth={on ? 2.2 : 0.9}
              strokeDasharray={on ? undefined : '4 3'}
              style={{ cursor: 'pointer' }}
              onClick={() => onPickPlate(plate.key)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') onPickPlate(plate.key);
              }}
            />
          );
        })}
        <path d={geoPathDraw(landFeature) ?? ''} fill={LAND} stroke="#6b5a44" strokeWidth="0.75" />
        {PLATES.map((plate) => {
          const [cx, cy] = project(plate.center[0], plate.center[1]);
          return (
            <g key={`label-${plate.key}`} pointerEvents="none">
              <circle cx={cx} cy={cy} r="2.4" fill={INK} />
              <text x={cx + 7} y={cy + 4} fontSize="10" fill={INK}>
                {plate.short}
              </text>
            </g>
          );
        })}
        {mode === 'plates' ? (
          <>
            {PLATES.map((plate) => {
              const [cx, cy] = project(plate.center[0], plate.center[1]);
              const [dx, dy] = MOTION_ARROWS[plate.key] ?? [0, 0];
              if (dx === 0 && dy === 0) return null;
              return <Arrow key={`arrow-${plate.key}`} from={[cx, cy]} to={[cx + dx, cy + dy]} />;
            })}
            <g transform="translate(452, 296)">
              <rect x="0" y="0" width="190" height="56" rx="8" fill="#fffdf6" stroke="#cdbfa8" />
              <text x="10" y="17" fontSize="10" fill={RED}>
                当前选中：{selected.name}
              </text>
              <text x="10" y="31" fontSize="8" fill={SOFT}>
                {selected.area} · {selected.motion}
              </text>
              <text x="10" y="44" fontSize="8" fill={SOFT}>
                卷曲程度 {Math.round(extra.curlProgress * 100)}%
              </text>
            </g>
          </>
        ) : null}
        {mode === 'quakes' ? (
          <>
            <path
              d={pacificBeltPath}
              fill="none"
              stroke={RED}
              strokeWidth="1.4"
              strokeDasharray="5 4"
              strokeOpacity="0.7"
            />
            <path
              d={medBeltPath}
              fill="none"
              stroke={GOLD}
              strokeWidth="1.4"
              strokeDasharray="5 4"
              strokeOpacity="0.8"
            />
            {extra.showVolcanoes
              ? VOLCANOES.map(([lon, lat, name]) => {
                  const [x, y] = project(lon, lat);
                  return (
                    <g key={`vol-${name}`} pointerEvents="none">
                      <path
                        d={`M${x},${y - 7} L${x + 5},${y + 4} L${x - 5},${y + 4} Z`}
                        fill={GOLD}
                        stroke={INK}
                        strokeWidth="0.6"
                      />
                      <text x={x + 6} y={y + 3} fontSize="7.5" fill={SOFT}>
                        {name}
                      </text>
                    </g>
                  );
                })
              : null}
            {extra.showQuakes
              ? QUAKES.filter((point) => point.mag >= extra.quakeMag).map((point) => {
                  const [x, y] = project(point.lon, point.lat);
                  const r = 1.8 + (point.mag - 5) * 1.5;
                  return (
                    <circle
                      key={`${point.name}-${point.lon}`}
                      cx={x}
                      cy={y}
                      r={r}
                      fill={point.belt === 'pacific' ? RED : '#c0602a'}
                      fillOpacity="0.78"
                      stroke="#fff8ec"
                      strokeWidth="0.7"
                      style={{ cursor: 'pointer' }}
                      onClick={() => onPickQuake(point)}
                    />
                  );
                })
              : null}
            {focus ? (
              <g transform="translate(34, 282)">
                <rect x="0" y="0" width="244" height="62" rx="8" fill="#fffdf6" stroke="#cdbfa8" />
                <text x="10" y="18" fontSize="11" fill={RED}>
                  {focus.name}
                </text>
                <text x="10" y="33" fontSize="8.5" fill={SOFT}>
                  震级 M{focus.mag.toFixed(1)} ·{' '}
                  {focus.belt === 'pacific' ? '环太平洋带' : '地中海—喜马拉雅带'}
                </text>
                <text x="10" y="48" fontSize="8.5" fill={SOFT}>
                  板块交界处地壳活跃，多火山和地震。
                </text>
              </g>
            ) : null}
          </>
        ) : null}
        <path d={geoPathDraw({ type: 'Sphere' }) ?? ''} fill="none" stroke="#8a7c68" strokeWidth="1.1" />
      </svg>
      <div className="lv-legend">
        {(mode === 'plates' ? LEGENDS[0] : LEGENDS[2]).map(([label, color, kind]) => (
          <span key={label}>
            <i
              className={kind === 'dot' ? 'dot' : kind === 'fill' ? 'fill' : undefined}
              style={{ borderColor: color, background: kind === 'dot' ? color : undefined }}
            />
            {label}
          </span>
        ))}
      </div>
      <div className="lv-hud">
        <div className="lv-hud-card">
          <span>
            板块 <b>{PLATES.length + EXTRA_PLATES.length}</b>
          </span>
          <span>
            地震点 <b>{QUAKES.length}</b>
          </span>
          <span>
            火山 <b>{VOLCANOES.length}</b>
          </span>
        </div>
      </div>
    </div>
  );
}

function CrustStage({
  extra,
  patch,
}: {
  extra: PlatesExtra;
  patch: (partial: Record<string, unknown>) => void;
}) {
  const push = extra.pushAmount;
  const converge = extra.boundaryMode !== 'divergent';
  const mountain = 70 + push * 50;
  const trench = 30 + push * 34;
  const gap = 18 + push * 58;
  return (
    <div className="lv-stage pl-stage">
      <svg viewBox="0 0 680 400" className="lv-svg" role="img" aria-label="板块碰撞与张裂剖面">
        <defs>
          <linearGradient id="pl-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f6efe2" />
            <stop offset="1" stopColor="#e7dcc9" />
          </linearGradient>
          <linearGradient id="pl-mantle" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#d8b07d" />
            <stop offset="1" stopColor="#a96843" />
          </linearGradient>
          <pattern id="pl-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#7b4b2d" strokeWidth="1.2" opacity="0.35" />
          </pattern>
        </defs>
        <rect x="0" y="0" width="680" height="400" rx="14" fill="url(#pl-sky)" />
        <path d="M0 160 L680 160 L680 400 L0 400 Z" fill="url(#pl-mantle)" />
        <path d="M0 160 L680 160 L680 220 L0 220 Z" fill="url(#pl-hatch)" opacity="0.55" />
        <text x="34" y="36" fontSize="13" fill={INK}>
          {converge ? '碰撞挤压：山脉、海沟和火山弧' : '张裂分离：裂谷、新洋壳和洋中脊'}
        </text>
        <text x="34" y="54" fontSize="9" fill={SOFT}>
          拖动「推挤量」看地壳怎样变形；剖面不按比例。
        </text>
        {converge ? (
          <>
            <path
              d={`M0 178 L250 178 Q300 180 330 196 L390 ${196 + trench} L390 ${236 + trench} L330 236 L0 236 Z`}
              fill="#5f86a0"
              stroke={INK}
              strokeWidth="1.2"
            />
            <path
              d="M300 178 L680 178 L680 252 L430 252 Q380 248 350 226 L330 206 L300 190 Z"
              fill="#c9771a"
              stroke={INK}
              strokeWidth="1.2"
            />
            <path
              d={`M330 ${196 + trench} Q360 250 430 310`}
              fill="none"
              stroke="#5f86a0"
              strokeWidth="18"
              strokeOpacity="0.65"
              strokeLinecap="round"
            />
            <path
              d={`M340 178 L360 ${178 - mountain * 0.45} L405 ${178 - mountain} L470 ${178 - mountain * 0.62} L505 178 Z`}
              fill="#c9771a"
              stroke={INK}
              strokeWidth="1.2"
            />
            <path
              d={`M405 ${178 - mountain} L420 ${178 - mountain * 0.72} L390 ${178 - mountain * 0.7} Z`}
              fill="#f4efe6"
              stroke={INK}
              strokeWidth="0.8"
            />
            <path d="M452 178 L470 140 L488 178 Z" fill="#8a4f3a" stroke={INK} strokeWidth="1" />
            <path d="M470 140 Q465 120 470 108 Q476 122 470 140" fill={GOLD} opacity="0.9" />
            {[0, 1, 2, 3, 4].map((index) => {
              const t = index / 4;
              const x = 352 + t * 86;
              const y = 204 + trench + t * 82;
              return <circle key={index} cx={x} cy={y} r="2.6" fill={RED} />;
            })}
            <Arrow from={[120, 300]} to={[250, 300]} color={RED} />
            <Arrow from={[560, 300]} to={[430, 300]} color={RED} />
            <text x="150" y="292" fontSize="9" fill={RED}>
              大洋板块俯冲
            </text>
            <text x="430" y="292" fontSize="9" fill={RED}>
              大陆板块抬升
            </text>
            <g fontSize="8.5" fill={SOFT}>
              <text x="286" y={150 + trench}>海沟</text>
              <text x="406" y={150 - mountain * 0.78}>褶皱山脉</text>
              <text x="492" y="128">火山弧</text>
              <text x="60" y="214">大洋地壳</text>
              <text x="548" y="214">大陆地壳</text>
              <text x="250" y="356">软流层物质上涌</text>
            </g>
          </>
        ) : (
          <>
            <path
              d={`M0 178 L${330 - gap / 2} 178 L${330 - gap / 2} 246 L0 246 Z`}
              fill="#c9771a"
              stroke={INK}
              strokeWidth="1.2"
            />
            <path
              d={`M${330 + gap / 2} 178 L680 178 L680 246 L${330 + gap / 2} 246 Z`}
              fill="#c9771a"
              stroke={INK}
              strokeWidth="1.2"
            />
            <path
              d={`M${330 - gap / 2} 178 L${330 + gap / 2} 178 L${330 + gap / 2 + 18} 246 L${330 - gap / 2 - 18} 246 Z`}
              fill="#b23a38"
              fillOpacity="0.45"
              stroke={INK}
              strokeWidth="0.8"
            />
            <path
              d={`M${330 - gap / 2} 178 Q${300 - gap} ${150 - push * 30} ${250 - gap} 178`}
              fill="none"
              stroke={INK}
              strokeWidth="1.2"
            />
            <path
              d={`M${330 + gap / 2} 178 Q${360 + gap} ${150 - push * 30} ${410 + gap} 178`}
              fill="none"
              stroke={INK}
              strokeWidth="1.2"
            />
            <path d="M322 178 L330 150 L338 178" fill={GOLD} stroke={INK} strokeWidth="0.8" />
            <path d="M322 178 Q330 230 338 178" fill="none" stroke={RED} strokeWidth="1.4" />
            <Arrow from={[210, 300]} to={[90, 300]} color={RED} />
            <Arrow from={[470, 300]} to={[590, 300]} color={RED} />
            <text x="94" y="292" fontSize="9" fill={RED}>
              板块向两侧分离
            </text>
            <text x="450" y="292" fontSize="9" fill={RED}>
              板块向两侧分离
            </text>
            <g fontSize="8.5" fill={SOFT}>
              <text x="314" y="142">洋中脊</text>
              <text x="348" y="206">裂谷</text>
              <text x="286" y="336">岩浆上涌，冷凝成新洋壳</text>
            </g>
            {[0, 1, 2, 3, 4].map((index) => (
              <circle
                key={index}
                cx={330 + Math.sin(index * 1.7) * 10}
                cy={260 + index * 20}
                r={3 + index * 0.8}
                fill={GOLD}
                opacity={0.9 - index * 0.12}
              />
            ))}
          </>
        )}
        <g transform="translate(520, 24)">
          <rect x="0" y="0" width="126" height="52" rx="8" fill="#fffdf6" stroke="#cdbfa8" />
          <text x="9" y="17" fontSize="9" fill={SOFT}>
            推挤量
          </text>
          <text x="9" y="33" fontSize="14" fill={RED}>
            {Math.round(push * 100)}%
          </text>
          <text x="9" y="46" fontSize="7.5" fill={SOFT}>
            {converge ? '山脉升高 · 海沟加深' : '裂谷变宽 · 新洋壳生长'}
          </text>
        </g>
      </svg>
      <div className="lv-toolbar">
        <button
          type="button"
          className={`lv-btn${converge ? ' on' : ''}`}
          onClick={() => patch({ boundaryMode: 'convergent', pushAmount: 0.65 })}
        >
          碰撞挤压
        </button>
        <button
          type="button"
          className={`lv-btn${!converge ? ' on' : ''}`}
          onClick={() => patch({ boundaryMode: 'divergent', pushAmount: 0.55 })}
        >
          张裂分离
        </button>
      </div>
    </div>
  );
}

const SCENARIOS: readonly {
  key: string;
  name: string;
  mode: 'convergent' | 'divergent';
  note: string;
}[] = [
  {
    key: 'himalaya',
    name: '喜马拉雅',
    mode: 'convergent',
    note: '印度板块仍在向北挤入欧亚板块，青藏高原继续抬升。',
  },
  {
    key: 'redsea',
    name: '红海',
    mode: 'divergent',
    note: '阿拉伯半岛与非洲分离，红海像一条正在张开的新大洋。',
  },
  {
    key: 'mediterranean',
    name: '地中海',
    mode: 'convergent',
    note: '非洲板块向北挤压欧亚板块，地中海正在慢慢缩小。',
  },
];

function FutureStage({
  extra,
  patch,
}: {
  extra: PlatesExtra;
  patch: (partial: Record<string, unknown>) => void;
}) {
  const scenario = SCENARIOS.find((item) => item.key === extra.scenario) ?? SCENARIOS[0];
  const t = extra.futureMya;
  const width =
    scenario.key === 'redsea'
      ? 120 + t * 4.2
      : scenario.key === 'mediterranean'
        ? Math.max(10, 300 - t * 6)
        : 0;
  const height = scenario.key === 'himalaya' ? 110 + t * 2.6 : 0;
  return (
    <div className="lv-stage pl-stage">
      <svg viewBox="0 0 680 400" className="lv-svg" role="img" aria-label="海陆未来推演">
        <defs>
          <linearGradient id="pl-future" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f6efe2" />
            <stop offset="1" stopColor="#e1d3bc" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="680" height="400" rx="14" fill="url(#pl-future)" />
        <text x="32" y="34" fontSize="13" fill={INK}>
          {scenario.name} · 从今天推演到 {t} 百万年后
        </text>
        <text x="32" y="52" fontSize="9" fill={SOFT}>
          {scenario.note}
        </text>
        {scenario.key === 'himalaya' ? (
          <>
            <path
              d="M0 300 L140 300 L250 262 L330 270 L430 210 L520 300 L680 300 L680 400 L0 400 Z"
              fill="#c9771a"
              stroke={INK}
              strokeWidth="1.2"
            />
            <path
              d={`M250 262 L330 ${270 - height} L410 ${250 - height * 0.9} L470 300`}
              fill="#e4d4ad"
              stroke={INK}
              strokeWidth="1.2"
            />
            <path
              d={`M330 ${270 - height} L350 ${270 - height * 0.82} L312 ${270 - height * 0.82} Z`}
              fill="#f4efe6"
              stroke={INK}
              strokeWidth="0.8"
            />
            <Arrow from={[90, 336]} to={[250, 320]} color={RED} />
            <text x="74" y="326" fontSize="9" fill={RED}>
              印度板块
            </text>
            <text x="500" y="326" fontSize="9" fill={SOFT}>
              欧亚板块
            </text>
            <text x="360" y={250 - height} fontSize="9" fill={RED}>
              喜马拉雅山脉
            </text>
          </>
        ) : scenario.key === 'redsea' ? (
          <>
            <rect x="0" y="230" width="680" height="170" fill="#d8c6a6" />
            <rect x="0" y="230" width="680" height="12" fill="#5f86a0" />
            <path
              d={`M0 242 L${330 - width / 2} 242 L${330 - width / 2 + 12} 400 L0 400 Z`}
              fill="#c9771a"
              stroke={INK}
              strokeWidth="1"
            />
            <path
              d={`M${330 + width / 2} 242 L680 242 L680 400 L${330 + width / 2 - 12} 400 Z`}
              fill="#c9771a"
              stroke={INK}
              strokeWidth="1"
            />
            <rect x={330 - width / 2} y="242" width={width} height="158" fill="#5f86a0" opacity="0.75" />
            <Arrow from={[250, 320]} to={[120, 320]} color={RED} />
            <Arrow from={[430, 320]} to={[560, 320]} color={RED} />
            <text x="286" y="222" fontSize="9" fill={RED}>
              红海 · 宽约 {Math.round(width * 6)} 千米
            </text>
            <text x="48" y="368" fontSize="9" fill={SOFT}>
              非洲板块
            </text>
            <text x="548" y="368" fontSize="9" fill={SOFT}>
              阿拉伯半岛
            </text>
          </>
        ) : (
          <>
            <path d="M0 242 L250 242 L300 260 L0 300 Z" fill="#c9771a" stroke={INK} strokeWidth="1" />
            <path d="M680 242 L430 242 L380 260 L680 300 Z" fill="#7f9a78" stroke={INK} strokeWidth="1" />
            <rect x="290" y="242" width={width} height="80" fill="#5f86a0" opacity="0.78" />
            <Arrow from={[110, 350]} to={[260, 330]} color={RED} />
            <Arrow from={[570, 350]} to={[420, 330]} color={RED} />
            <text x="300" y="222" fontSize="9" fill={RED}>
              地中海 · 宽约 {Math.round(width * 8)} 千米
            </text>
            <text x="70" y="386" fontSize="9" fill={SOFT}>
              非洲板块
            </text>
            <text x="548" y="386" fontSize="9" fill={SOFT}>
              欧亚板块
            </text>
          </>
        )}
        <g transform="translate(38, 352)">
          <line x1="0" y1="0" x2="604" y2="0" stroke={SOFT} strokeWidth="1" />
          {[0, 10, 25, 50].map((value) => {
            const x = (value / 50) * 604;
            return (
              <g key={value}>
                <line x1={x} y1="-4" x2={x} y2="4" stroke={SOFT} />
                <text x={x - 8} y="16" fontSize="8" fill={SOFT}>
                  {value} Ma
                </text>
              </g>
            );
          })}
          <line x1={(t / 50) * 604} y1="-8" x2={(t / 50) * 604} y2="8" stroke={RED} strokeWidth="2" />
        </g>
      </svg>
      <div className="lv-toolbar">
        {SCENARIOS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`lv-btn${extra.scenario === item.key ? ' on' : ''}`}
            onClick={() =>
              patch({
                scenario: item.key,
                futureMya: 0,
                boundaryMode: item.mode,
                pushAmount: item.mode === 'divergent' ? 0.55 : 0.85,
              })
            }
          >
            {item.name}
          </button>
        ))}
        <button
          type="button"
          className={`lv-btn${extra.futureMya >= 50 ? ' on' : ''}`}
          onClick={() => patch({ futureMya: extra.futureMya >= 50 ? 0 : 50 })}
        >
          {extra.futureMya >= 50 ? '回到今天' : '快进 50 Ma'}
        </button>
      </div>
    </div>
  );
}

export default function PlatesLab() {
  const [focus, setFocus] = useState<QuakePoint | null>(null);
  const patchRef = useRef<(partial: Record<string, unknown>) => void>(() => undefined);
  const onReset = useCallback(() => setFocus(null), []);
  const engineRef = useRef<LessonRuntime['engine'] | null>(null);

  const onPlay = useCallback((step: number) => {
    const current = engineRef.current;
    if (!current) return;
    if (step === 1) {
      current.togglePlay?.();
      return;
    }
    if (step === 3) {
      const value = numOf(current.state, 'futureMya', 0);
      current.patchState?.({ futureMya: value >= 50 ? 0 : value + 5 });
    }
  }, []);

  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: {
      selectedPlate: 'pacific',
      showQuakes: true,
      showVolcanoes: true,
      boundaryMode: 'convergent',
      pushAmount: 0.65,
      curlProgress: 1,
      splitAmount: 0.55,
      sceneMode: 'globe',
      crustPart: '',
      futureMya: 0,
      scenario: 'himalaya',
      quakeMag: 6,
    },
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    onReset,
    onPlay,
  });
  patchRef.current = runtime.patchExtra;
  engineRef.current = runtime.engine;

  const extra = useMemo(() => readExtra(runtime), [runtime]);

  useEffect(() => {
    patchRef.current(STEP_DEFAULTS[runtime.state.step] ?? {});
    if (runtime.state.step === 1) runtime.engine.setView('crust');
    else if (runtime.state.step === 2) runtime.engine.setView('tilt');
    else if (runtime.state.step === 3) runtime.engine.setView('tilt');
    else runtime.engine.setView('flat');
  }, [runtime.state.step, runtime.state.resetSeq, runtime.engine]);

  const patch = runtime.patchExtra;
  const selected = ALL_PLATES.find((plate) => plate.key === extra.selectedPlate) ?? PLATES[0];
  const stage = (() => {
    if (runtime.state.step === 1) return <CrustStage extra={extra} patch={patch} />;
    if (runtime.state.step === 2) {
      return (
        <PlateMap
          extra={extra}
          mode="quakes"
          focus={focus}
          onPickPlate={(key) => patch({ selectedPlate: key })}
          onPickQuake={(point) => setFocus(point)}
        />
      );
    }
    if (runtime.state.step === 3) return <FutureStage extra={extra} patch={patch} />;
    return (
      <PlateMap
        extra={extra}
        mode="plates"
        focus={focus}
        onPickPlate={(key) => patch({ selectedPlate: key })}
        onPickQuake={(point) => setFocus(point)}
      />
    );
  })();

  const notes = (
    <>
      <LessonNotesHead
        step={runtime.state.step}
        total={STEPS.length}
        title={STEPS[runtime.state.step]}
        lead={
          [
            '地球表层不是一整块，而是由七大板块和许多小板块拼合而成，它们一直在运动。',
            '板块碰撞挤压，常形成高大的山脉和深深的海沟；张裂分离则形成裂谷和新洋壳。',
            '板块交界地带地壳活跃，集中了世界上大多数的火山和地震。',
            '用现在的运动和速度推演未来：喜马拉雅还在长高，红海在变宽，地中海在缩小。',
          ][runtime.state.step]
        }
      />
      <div className="n-body">
        {runtime.state.step === 0 ? (
          <ControlSection title="本步操作" note="点地图上的板块">
            <div className="pl-pills">
              {PLATES.map((plate) => (
                <button
                  key={plate.key}
                  type="button"
                  className={`lv-btn${extra.selectedPlate === plate.key ? ' on' : ''}`}
                  onClick={() => patch({ selectedPlate: plate.key })}
                >
                  {plate.short}
                </button>
              ))}
            </div>
            <TickSlider
              label="把平面图卷成地球"
              value={Math.round(extra.curlProgress * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(value) => patch({ curlProgress: value / 100 })}
            />
            <ToggleSwitch
              checked={extra.curlProgress > 0.5}
              onChange={(checked) => patch({ curlProgress: checked ? 1 : 0 })}
              label="卷成球体"
              hint="3D 剧场里会按这个进度把板块图卷成地球"
            />
            <TickSlider
              label="板块立体分开"
              value={Math.round(extra.splitAmount * 100)}
              min={0}
              max={140}
              step={1}
              unit="%"
              onChange={(value) => patch({ splitAmount: value / 100 })}
            />
          </ControlSection>
        ) : null}
        {runtime.state.step === 1 ? (
          <ControlSection title="本步操作" note="推一推两个板块">
            <PresetPills
              items={[
                { key: 'convergent', label: '碰撞挤压' },
                { key: 'divergent', label: '张裂分离' },
              ]}
              active={extra.boundaryMode === 'divergent' ? 'divergent' : 'convergent'}
              onSelect={(key) =>
                patch({ boundaryMode: key, pushAmount: key === 'divergent' ? 0.55 : 0.65 })
              }
            />
            <TickSlider
              label="推挤量"
              value={Math.round(extra.pushAmount * 100)}
              min={0}
              max={100}
              unit="%"
              onChange={(value) => patch({ pushAmount: value / 100 })}
            />
            <ToggleSwitch
              checked={Boolean(runtime.state.play)}
              onChange={() => runtime.engine.togglePlay?.()}
              label="自动推演"
              hint="让推挤量来回变化，观察山脉和海沟"
            />
          </ControlSection>
        ) : null}
        {runtime.state.step === 2 ? (
          <ControlSection title="本步操作" note="叠加地震与火山">
            <ToggleSwitch
              checked={extra.showQuakes}
              onChange={(checked) => patch({ showQuakes: checked })}
              label="地震带"
              hint="红点大小表示震级"
            />
            <ToggleSwitch
              checked={extra.showVolcanoes}
              onChange={(checked) => patch({ showVolcanoes: checked })}
              label="火山带"
              hint="三角形是主要火山"
            />
            <TickSlider
              label="最低震级"
              value={extra.quakeMag}
              min={5}
              max={9}
              step={0.1}
              unit="级"
              onChange={(value) => patch({ quakeMag: value })}
            />
          </ControlSection>
        ) : null}
        {runtime.state.step === 3 ? (
          <ControlSection title="本步操作" note="选一个未来情景">
            <PresetPills
              items={SCENARIOS.map((item) => ({ key: item.key, label: item.name }))}
              active={extra.scenario}
              onSelect={(key) => {
                const item = SCENARIOS.find((scenario) => scenario.key === key) ?? SCENARIOS[0];
                patch({
                  scenario: key,
                  futureMya: 0,
                  boundaryMode: item.mode,
                  pushAmount: item.mode === 'divergent' ? 0.55 : 0.85,
                });
              }}
            />
            <TickSlider
              label="推演时间"
              value={extra.futureMya}
              min={0}
              max={50}
              step={1}
              unit=" Ma"
              onChange={(value) => patch({ futureMya: value })}
            />
          </ControlSection>
        ) : null}
        <div className="n-readouts">
          <Readout label="选中板块" value={selected.short} tone="red" />
          <Readout label="推挤量" value={Math.round(extra.pushAmount * 100)} unit="%" tone="blue" />
          {runtime.state.step === 1 ? (
            <Readout
              label="3D 剖面图层"
              value={CRUST_PART_NAMES[extra.crustPart] ?? '点击 3D 地层'}
              tone="green"
            />
          ) : (
            <Readout
              label="边界类型"
              value={extra.boundaryMode === 'divergent' ? '张裂' : '碰撞'}
              tone="green"
            />
          )}
        </div>
        <LessonPoints page={page} step={runtime.state.step} />
        <LessonThink
          page={page}
          note="先看板块边界，再看边界两侧的运动方向；山脉、海沟、裂谷和火山都是边界运动的“结果”。"
        />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={runtime.state.step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return (
    <LessonBook
      runtime={runtime}
      stage={stage}
      notes={notes}
      zoomTitle="板块分布与地壳剖面 · 实时矢量放大"
    />
  );
}
