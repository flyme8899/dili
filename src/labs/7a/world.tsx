import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { geoEquirectangular, geoInterpolate, geoPath } from 'd3-geo';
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
  strOf,
  useLessonRuntime,
  type LessonRuntime,
} from './_lessonKit';
import './world.css';

const page = pageBySlug.get('world')!;

const STEPS = ['三分陆地，七分海洋', '大洲、岛屿与海峡', '七大洲面积与分界', '四大洋与海上航道'] as const;
const VIEWS: TheaterViewOption[] = [
  ['overview', '平铺世界地图', '平铺'],
  ['tilt', '斜看地图', '斜看'],
  ['globe', '卷成地球', '地球'],
  ['pacific', '太平洋为中心', '太平洋'],
];

interface Region {
  key: string;
  name: string;
  area: number;
  center: [number, number];
  color: string;
  ell: readonly [number, number, number, number][];
  note: string;
}

const CONTINENTS: readonly Region[] = [
  { key: 'asia', name: '亚洲', area: 4400, center: [95, 42], color: '#b23a38', ell: [[95, 42, 62, 30], [60, 25, 30, 14]], note: '面积最大、跨纬度最广的大洲' },
  { key: 'africa', name: '非洲', area: 3020, center: [20, 4], color: '#c9771a', ell: [[20, 4, 28, 34]], note: '赤道横穿中部，热带面积广大' },
  { key: 'northamerica', name: '北美洲', area: 2420, center: [-100, 46], color: '#8a4f6e', ell: [[-100, 46, 44, 28], [-85, 18, 14, 10]], note: '与南美洲以巴拿马运河为界' },
  { key: 'southamerica', name: '南美洲', area: 1790, center: [-60, -18], color: '#3d7a4f', ell: [[-60, -18, 24, 32]], note: '与非洲隔大西洋相望，轮廓可拼合' },
  { key: 'antarctica', name: '南极洲', area: 1400, center: [0, -84], color: '#2b67a3', ell: [[0, -84, 180, 10]], note: '纬度最高、平均海拔最高的大洲' },
  { key: 'europe', name: '欧洲', area: 1016, center: [22, 52], color: '#2b7471', ell: [[22, 52, 30, 16]], note: '与亚洲以乌拉尔山脉—里海—黑海为界' },
  { key: 'oceania', name: '大洋洲', area: 897, center: [135, -25], color: '#e5b45a', ell: [[135, -25, 28, 16]], note: '面积最小的大洲，由大陆和众多岛屿组成' },
];

const OCEANS: readonly Region[] = [
  { key: 'pacific', name: '太平洋', area: 18134, center: [-160, 5], color: '#2b67a3', ell: [[-160, 5, 62, 48], [178, 8, 30, 42]], note: '面积最大、深度最大，海沟众多' },
  { key: 'atlantic', name: '大西洋', area: 9431, center: [-32, 12], color: '#3f86a8', ell: [[-32, 12, 24, 48]], note: '南北狭长，呈“S”形，两岸大陆轮廓相合' },
  { key: 'indian', name: '印度洋', area: 7417, center: [75, -20], color: '#5f86a0', ell: [[75, -20, 30, 30]], note: '大部分位于热带，被亚、非、大洋洲环抱' },
  { key: 'arctic', name: '北冰洋', area: 1225, center: [0, 85], color: '#8fb9cd', ell: [[0, 85, 180, 12]], note: '面积最小、纬度最高，大部分被海冰覆盖' },
];

const BOUNDARIES = [
  { key: 'suez', name: '苏伊士运河', lon: 32.5, lat: 30.5, hint: '亚洲与非洲的分界' },
  { key: 'panama', name: '巴拿马运河', lon: -79.5, lat: 9, hint: '北美洲与南美洲的分界' },
  { key: 'bering', name: '白令海峡', lon: -169, lat: 65.5, hint: '亚洲与北美洲的分界' },
  { key: 'drake', name: '德雷克海峡', lon: -63, lat: -58, hint: '南美洲与南极洲的分界' },
  { key: 'ural', name: '乌拉尔山脉', lon: 60, lat: 60, hint: '欧洲与亚洲的分界' },
] as const;

const FEATURES = [
  { key: 'greenland', name: '格陵兰岛', type: '岛屿', lon: -42, lat: 72, note: '世界上最大的岛屿，大部分在北极圈内。' },
  { key: 'arabia', name: '阿拉伯半岛', type: '半岛', lon: 45, lat: 23, note: '三面环海、一面与大陆相连，是典型的半岛。' },
  { key: 'malacca', name: '马六甲海峡', type: '海峡', lon: 102, lat: 2, note: '连接太平洋与印度洋，是重要的海上通道。' },
  { key: 'suezway', name: '苏伊士运河', type: '运河', lon: 32.5, lat: 30.5, note: '沟通地中海与红海，缩短大西洋到印度洋的航程。' },
  { key: 'panamaway', name: '巴拿马运河', type: '运河', lon: -79.5, lat: 9, note: '沟通太平洋与大西洋，是南北美洲的分界。' },
] as const;

const ROUTES = [
  { key: 'pacific', name: '太平洋航线', legs: [[121, 31], [-118, 34]], color: '#2b67a3' },
  { key: 'atlantic', name: '大西洋航线', legs: [[4, 52], [-74, 40]], color: '#3d7a4f' },
  { key: 'arctic', name: '北极航线', legs: [[33, 69], [90, 78], [132, 43]], color: '#8a4f6e' },
  { key: 'suez', name: '苏伊士航线', legs: [[121, 31], [32, 30], [4, 52]], color: '#c9771a' },
] as const;

const INITIAL_EXTRA = {
  sampleCount: 900,
  selectedContinent: '',
  selectedOcean: '',
  curlProgress: 0,
  showContinents: true,
  showOceans: true,
} as const;

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { sampleCount: 900, curlProgress: 0, showContinents: true, showOceans: true },
  1: { sampleCount: 0, curlProgress: 0, showContinents: true, showOceans: false },
  2: { sampleCount: 0, curlProgress: 0, showContinents: true, showOceans: false },
  3: { sampleCount: 0, curlProgress: 0, showContinents: true, showOceans: true },
};

const LEGENDS: Record<number, readonly LegendItem[]> = {
  0: [
    ['陆地采样点', '#b23a38', 'dot'],
    ['海洋采样点', '#2b67a3', 'dot'],
    ['29% : 71%', '#c98a2e', 'line'],
  ],
  1: [
    ['大洲', '#b23a38', 'fill'],
    ['大洋', '#2b67a3', 'fill'],
    ['海峡 / 运河', '#3d7a4f', 'dot'],
  ],
  2: [
    ['面积柱', '#c98a2e', 'fill'],
    ['当前选中', '#b23a38', 'line'],
    ['大洲分界', '#3d7a4f', 'dot'],
  ],
  3: [
    ['航道', '#b23a38', 'line'],
    ['港口', '#2f261e', 'dot'],
    ['卷成地球', '#2b67a3', 'line'],
  ],
};

interface WorldExtra {
  sampleCount: number;
  selectedContinent: string;
  selectedOcean: string;
  curlProgress: number;
  showContinents: boolean;
  showOceans: boolean;
}

const readExtra = (state: Parameters<typeof numOf>[0]): WorldExtra => ({
  sampleCount: Math.max(0, Math.min(3000, Math.round(numOf(state, 'sampleCount', 0)))),
  selectedContinent: strOf(state, 'selectedContinent', ''),
  selectedOcean: strOf(state, 'selectedOcean', ''),
  curlProgress: Math.max(0, Math.min(1, numOf(state, 'curlProgress', 0))),
  showContinents: boolOf(state, 'showContinents', true),
  showOceans: boolOf(state, 'showOceans', true),
});

const land = feature(
  land110m as unknown as Topology,
  (land110m as unknown as { objects: { land: GeometryCollection } }).objects.land,
);
const W = 640;
const H = 320;
const projection = geoEquirectangular().fitExtent([[0, 0], [W, H]], land);
const LAND_PATH = geoPath(projection)(land) ?? '';

interface LandMask {
  data: Uint8ClampedArray;
}

function buildMask(): LandMask | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#fff';
  context.fill(new Path2D(LAND_PATH));
  return { data: context.getImageData(0, 0, W, H).data };
}

const mask = buildMask();

const onLand = (lon: number, lat: number): boolean => {
  if (!mask) return false;
  const x = Math.max(0, Math.min(W - 1, Math.floor(((lon + 180) / 360) * W)));
  const y = Math.max(0, Math.min(H - 1, Math.floor(((90 - lat) / 180) * H)));
  return mask.data[(y * W + x) * 4 + 3] > 120;
};

interface Sample {
  lon: number;
  lat: number;
  land: boolean;
}

function makeSamples(count: number): Sample[] {
  const out: Sample[] = [];
  for (let index = 0; index < count; index += 1) {
    const z = 1 - (2 * (index + 0.5)) / Math.max(1, count);
    const lat = (Math.asin(Math.max(-1, Math.min(1, z))) * 180) / Math.PI;
    const lon = ((index * 137.508 + 13) % 360) - 180;
    out.push({ lon, lat, land: onLand(lon, lat) });
  }
  return out;
}

function regionAt(lon: number, lat: number): { kind: 'continent' | 'ocean'; region: Region } | null {
  const list = onLand(lon, lat) ? CONTINENTS : OCEANS;
  for (const region of list) {
    for (const [clon, clat, rx, ry] of region.ell) {
      const dl = (((lon - clon) % 360) + 540) % 360 - 180;
      if (Math.hypot(dl / rx, (lat - clat) / ry) < 1) {
        return { kind: onLand(lon, lat) ? 'continent' : 'ocean', region };
      }
    }
  }
  return null;
}

function routePoints(legs: readonly (readonly [number, number])[]): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i < legs.length - 1; i += 1) {
    const interpolate = geoInterpolate(
      [legs[i][0], legs[i][1]],
      [legs[i + 1][0], legs[i + 1][1]],
    );
    for (let step = 0; step < 28; step += 1) {
      if (i > 0 && step === 0) continue;
      points.push(interpolate(step / 28));
    }
  }
  points.push(legs[legs.length - 1] as [number, number]);
  return points;
}

function WorldMap({
  extra,
  step,
  samples,
  onPick,
  onBoundary,
  selectedBoundary,
  featureKey,
  onFeature,
  route,
  routeProgress,
}: {
  extra: WorldExtra;
  step: number;
  samples: readonly Sample[];
  onPick: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onBoundary: (key: string) => void;
  selectedBoundary: string;
  featureKey: string;
  onFeature: (key: string) => void;
  route: (typeof ROUTES)[number];
  routeProgress: number;
}) {
  const landCount = samples.filter((sample) => sample.land).length;
  const landRatio = samples.length ? (landCount / samples.length) * 100 : 0;
  const selected = [...CONTINENTS, ...OCEANS].find((region) => region.key === extra.selectedContinent || region.key === extra.selectedOcean);
  const feature = FEATURES.find((item) => item.key === featureKey);
  const path = useMemo(() => routePoints(route.legs), [route]);
  let previousX: number | null = null;
  const routeD = path
    .map((coord, index) => {
      const point = projection(coord);
      if (!point) return '';
      const jump = previousX !== null && Math.abs(point[0] - previousX) > W / 2;
      previousX = point[0];
      return `${jump || index === 0 ? 'M' : 'L'}${point[0].toFixed(1)} ${point[1].toFixed(1)}`;
    })
    .join(' ');
  const routeIndex = Math.min(path.length - 1, Math.floor(routeProgress * (path.length - 1)));
  const ship = projection(path[routeIndex] ?? path[0]);
  const showBeads = step === 0;
  const curl = extra.curlProgress;
  return (
    <div className="lv-stage wd-stage">
      <svg
        className="lv-svg wd-svg"
        viewBox="0 0 660 360"
        role="img"
        aria-label="世界海陆分布、大洲与大洋"
        onPointerDown={onPick}
      >
        <rect width="660" height="360" rx="18" fill="#deedf2" stroke="#b9cfd8" />
        <g transform="translate(10 20)" clipPath={curl > 0.72 ? 'url(#wd-globe-clip)' : undefined}>
          <g transform={`translate(${W / 2} ${H / 2}) scale(${1 - 0.5 * curl} 1) translate(${-W / 2} ${-H / 2})`}>
            <rect width={W} height={H} fill="#9ec8d8" />
            <path d={LAND_PATH} fill="#e3d5b3" stroke="#6f6150" strokeWidth="0.7" />
            <g opacity="0.22">
              {[-60, -30, 0, 30, 60].map((lat) => {
                const y = ((90 - lat) / 180) * H;
                return <line key={lat} x1="0" y1={y} x2={W} y2={y} stroke="#2b67a3" strokeWidth="0.6" strokeDasharray="3 4" />;
              })}
              {[-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150].map((lon) => {
                const x = ((lon + 180) / 360) * W;
                return <line key={lon} x1={x} y1="0" x2={x} y2={H} stroke="#2b67a3" strokeWidth="0.55" strokeDasharray="3 4" />;
              })}
            </g>
            {showBeads
              ? samples.slice(0, 950).map((sample, index) => {
                  const point = projection([sample.lon, sample.lat]);
                  if (!point) return null;
                  return <circle key={index} cx={point[0]} cy={point[1]} r="1.6" fill={sample.land ? '#b23a38' : '#2b67a3'} opacity="0.7" />;
                })
              : null}
            {extra.showContinents && step >= 1
              ? CONTINENTS.map((region) => {
                  const point = projection(region.center);
                  if (!point) return null;
                  const active = extra.selectedContinent === region.key;
                  return (
                    <g key={region.key} opacity={active ? 1 : 0.78}>
                      <circle cx={point[0]} cy={point[1]} r={active ? 7 : 3} fill={region.color} stroke="#fff8e8" strokeWidth="1" />
                      <text x={point[0]} y={point[1] - (active ? 11 : 7)} textAnchor="middle" fontSize={active ? 10 : 8.5} fill="#2f261e">{region.name}</text>
                    </g>
                  );
                })
              : null}
            {step === 1
              ? FEATURES.map((item) => {
                  const point = projection([item.lon, item.lat]);
                  if (!point) return null;
                  const active = featureKey === item.key;
                  return (
                    <g key={item.key} className="wd-feature" onClick={(event) => { event.stopPropagation(); onFeature(item.key); }}>
                      <rect x={point[0] - 3} y={point[1] - 3} width="6" height="6" rx="1" fill={active ? '#b23a38' : '#2b7471'} stroke="#fff8e8" strokeWidth="0.8" />
                      <text x={point[0] + 6} y={point[1] - 4} fontSize={active ? 8.5 : 7} fill={active ? '#b23a38' : '#2b7471'}>{item.name}</text>
                    </g>
                  );
                })
              : null}
            {extra.showOceans && step >= 3
              ? OCEANS.map((region) => {
                  const point = projection(region.center);
                  if (!point) return null;
                  const active = extra.selectedOcean === region.key;
                  return (
                    <g key={region.key}>
                      <circle cx={point[0]} cy={point[1]} r={active ? 7 : 3} fill={region.color} stroke="#fff8e8" strokeWidth="1" />
                      <text x={point[0]} y={point[1] + 14} textAnchor="middle" fontSize={active ? 10 : 8.5} fill="#1f4e6b">{region.name}</text>
                    </g>
                  );
                })
              : null}
            {step >= 2
              ? BOUNDARIES.map((boundary) => {
                  const point = projection([boundary.lon, boundary.lat]);
                  if (!point) return null;
                  const active = selectedBoundary === boundary.key;
                  return (
                    <g key={boundary.key} className="wd-boundary" onClick={(event) => { event.stopPropagation(); onBoundary(boundary.key); }}>
                      <circle cx={point[0]} cy={point[1]} r={active ? 6 : 3.5} fill="#3d7a4f" stroke="#fff8e8" strokeWidth="1" />
                      <text x={point[0] + 6} y={point[1] - 5} fontSize={active ? 8.5 : 7} fill="#2c5a39">{boundary.name}</text>
                    </g>
                  );
                })
              : null}
            {step === 3 ? (
              <g>
                <path d={routeD} fill="none" stroke={route.color} strokeWidth="2" strokeDasharray="5 4" opacity="0.9" />
                {route.legs.map((leg, index) => {
                  const point = projection([leg[0], leg[1]]);
                  return point ? <circle key={index} cx={point[0]} cy={point[1]} r="3.4" fill="#2f261e" stroke="#fff8e8" strokeWidth="1" /> : null;
                })}
                {ship ? (
                  <g transform={`translate(${ship[0]} ${ship[1]})`}>
                    <path d="M -6 2 L 6 2 L 2 8 L -2 8 Z" fill="#b23a38" stroke="#fff8e8" strokeWidth="1" />
                    <text x="0" y="-7" textAnchor="middle" fontSize="7" fill="#b23a38">货轮</text>
                  </g>
                ) : null}
              </g>
            ) : null}
          </g>
        </g>
        {curl > 0.72 ? (
          <g>
            <circle cx="330" cy="180" r="156" fill="none" stroke="#2b67a3" strokeWidth="2" opacity="0.7" />
            <text x="330" y="348" textAnchor="middle" fontSize="8.5" fill="#2b67a3">地图正在卷成地球：左右边缘收拢，经纬网围成球面</text>
          </g>
        ) : null}
        <defs>
          <clipPath id="wd-globe-clip"><circle cx="330" cy="180" r="154" /></clipPath>
        </defs>
        <g transform="translate(18 18)">
          <rect width="146" height="52" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="17" fontSize="8.5" fill="#6f6150">陆地 : 海洋</text>
          <text x="10" y="36" fontSize="14" fill="#b23a38">
            {samples.length ? `${landRatio.toFixed(0)}% : ${(100 - landRatio).toFixed(0)}%` : '点击撒点'}
          </text>
          <text x="10" y="47" fontSize="7" fill="#8a7c68">目标约 29% : 71%</text>
        </g>
        <g transform="translate(492 18)">
          <rect width="150" height="46" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="17" fontSize="8.5" fill="#6f6150">{feature ? `${feature.type} · ${feature.name}` : selected ? selected.name : '点选大洲 / 大洋'}</text>
          <text x="10" y="33" fontSize="8" fill="#2f261e">{feature ? feature.note : selected ? selected.note : '在图上点一下，看看它是什么'}</text>
        </g>
      </svg>
    </div>
  );
}

export default function WorldLab() {
  const runtimeRef = useRef<LessonRuntime | null>(null);
  const [order, setOrder] = useState<string[]>(() => ['africa', 'oceania', 'asia', 'europe', 'antarctica', 'northamerica', 'southamerica']);
  const [orderChecked, setOrderChecked] = useState(false);
  const [boundary, setBoundary] = useState('suez');
  const [featureKey, setFeatureKey] = useState('greenland');
  const [routeKey, setRouteKey] = useState<(typeof ROUTES)[number]['key']>('pacific');
  const [routeProgress, setRouteProgress] = useState(0);

  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    onReset: () => {
      setOrder(['africa', 'oceania', 'asia', 'europe', 'antarctica', 'northamerica', 'southamerica']);
      setOrderChecked(false);
      setBoundary('suez');
      setFeatureKey('greenland');
      setRouteKey('pacific');
      setRouteProgress(0);
    },
    onPlay: () => runtimeRef.current?.engine.togglePlay?.(),
  });
  runtimeRef.current = runtime;
  const { state } = runtime;
  const extra = useMemo(() => readExtra(state), [state]);
  const patch = runtime.patchExtra;
  const patchRef = useRef(patch);
  patchRef.current = patch;
  const samples = useMemo(() => makeSamples(extra.sampleCount), [extra.sampleCount]);
  const route = ROUTES.find((item) => item.key === routeKey) ?? ROUTES[0];

  useEffect(() => {
    patchRef.current(STEP_DEFAULTS[state.step] ?? {});
  }, [state.step, state.resetSeq]);

  useEffect(() => {
    if (state.step !== 3 || !state.play || runtime.paused2d) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setRouteProgress((value) => (value + 0.006) % 1);
    }, 40);
    return () => window.clearInterval(timer);
  }, [runtime.paused2d, state.play, state.step]);

  useEffect(() => {
    if (state.step === 3 && !state.play) setRouteProgress(0);
  }, [state.step, routeKey, state.play]);

  const pick = (event: ReactPointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 660 - 10;
    const y = ((event.clientY - rect.top) / rect.height) * 360 - 20;
    const coord = projection.invert?.([x, y]);
    if (!coord) return;
    const hit = regionAt(coord[0], coord[1]);
    if (!hit) return;
    if (hit.kind === 'continent') patch({ selectedContinent: hit.region.key, selectedOcean: '' });
    else patch({ selectedOcean: hit.region.key, selectedContinent: '' });
  };

  const moveOrder = (index: number, delta: number) => {
    setOrder((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setOrderChecked(false);
  };

  const correctOrder = useMemo(() => [...CONTINENTS].sort((a, b) => b.area - a.area).map((region) => region.key), []);
  const orderOk = order.every((key, index) => key === correctOrder[index]);
  const selected = [...CONTINENTS, ...OCEANS].find((region) => region.key === extra.selectedContinent || region.key === extra.selectedOcean);

  const notes = (
    <>
      <LessonNotesHead
        step={state.step}
        total={STEPS.length}
        title={STEPS[state.step]}
        lead={
          state.step === 0
            ? '在地图上随机撒点，用频率估计海陆面积比。'
            : state.step === 1
              ? '大洲、岛屿、半岛、海峡和运河，各有各的判读方法。'
              : state.step === 2
                ? '七大洲面积从大到小排列，分界线要能在地图上指出来。'
                : '四大洋彼此相连，海上航道把港口和市场串在一起。'
        }
      />
      <div className="n-body">
        {state.step === 0 ? (
          <ControlSection title="蒙特卡洛撒点" note="样本越多越接近真实">
            <TickSlider label="采样点数" value={extra.sampleCount} min={0} max={3000} step={50} onChange={(value) => patch({ sampleCount: value })} />
            <button type="button" className="lv-btn" onClick={() => patch({ sampleCount: Math.min(3000, extra.sampleCount + 200) })}>
              再撒 200 点
            </button>
            <p className="wd-hint">红点落在陆地，蓝点落在海洋；点越多，比例越接近 29% : 71%。</p>
          </ControlSection>
        ) : null}
        {state.step === 1 ? (
          <ControlSection title="图层与识别" note="点地图或列表">
            <ToggleSwitch checked={extra.showContinents} onChange={(checked) => patch({ showContinents: checked })} label="显示大洲名称" />
            <ToggleSwitch checked={extra.showOceans} onChange={(checked) => patch({ showOceans: checked })} label="显示大洋名称" />
            <div className="wd-region-list">
              {CONTINENTS.map((region) => (
                <button key={region.key} type="button" className={extra.selectedContinent === region.key ? 'on' : undefined} onClick={() => patch({ selectedContinent: region.key, selectedOcean: '' })}>
                  <i style={{ background: region.color }} />
                  {region.name}
                </button>
              ))}
            </div>
            <div className="wd-feature-list">
              {FEATURES.map((item) => (
                <button key={item.key} type="button" className={featureKey === item.key ? 'on' : undefined} onClick={() => setFeatureKey(item.key)}>
                  {item.type} · {item.name}
                </button>
              ))}
            </div>
            <p className="wd-hint">{FEATURES.find((item) => item.key === featureKey)?.note}</p>
          </ControlSection>
        ) : null}
        {state.step === 2 ? (
          <>
            <ControlSection title="面积排序挑战" note="从大到小">
              <div className="wd-order">
                {order.map((key, index) => {
                  const region = CONTINENTS.find((item) => item.key === key)!;
                  return (
                    <div key={key} className="wd-order-row">
                      <span>{index + 1}</span>
                      <b>{region.name}</b>
                      <small>{region.area} 万 km²</small>
                      <button type="button" onClick={() => moveOrder(index, -1)} disabled={index === 0}>↑</button>
                      <button type="button" onClick={() => moveOrder(index, 1)} disabled={index === order.length - 1}>↓</button>
                    </div>
                  );
                })}
              </div>
              <button type="button" className="lv-btn" onClick={() => setOrderChecked(true)}>检查顺序</button>
              {orderChecked ? <p className={orderOk ? 'wd-ok' : 'wd-no'}>{orderOk ? '顺序正确：亚非北南美，南极欧大洋。' : '还不对，把面积最大的亚洲放到最前面。'}</p> : null}
            </ControlSection>
            <ControlSection title="分界线点读" note="点绿点或下方名称">
              <div className="wd-boundary-list">
                {BOUNDARIES.map((item) => (
                  <button key={item.key} type="button" className={boundary === item.key ? 'on' : undefined} onClick={() => setBoundary(item.key)}>
                    {item.name}
                  </button>
                ))}
              </div>
              <p className="wd-hint">{BOUNDARIES.find((item) => item.key === boundary)?.hint}</p>
            </ControlSection>
          </>
        ) : null}
        {state.step === 3 ? (
          <>
            <ControlSection title="选择大洋" note="点地图或名称">
              <PresetPills
                items={OCEANS.map((ocean) => ({ key: ocean.key, label: ocean.name }))}
                active={extra.selectedOcean}
                onSelect={(key) => patch({ selectedOcean: key, selectedContinent: '' })}
              />
            </ControlSection>
            <ControlSection title="海上航道" note="选择路线并播放">
              <PresetPills items={ROUTES.map((item) => ({ key: item.key, label: item.name }))} active={routeKey} onSelect={(key) => setRouteKey(key as typeof routeKey)} />
              <ToggleSwitch checked={Boolean(state.play)} onChange={() => runtime.engine.togglePlay?.()} label="让货轮航行" hint="空格 / P 也可以" />
              <TickSlider label="地图卷成地球" value={Math.round(extra.curlProgress * 100)} min={0} max={100} step={1} unit="%" onChange={(value) => patch({ curlProgress: value / 100 })} />
            </ControlSection>
          </>
        ) : null}
        <div className="lv-readouts">
          <Readout label="陆地占比" value={samples.length ? `${((samples.filter((sample) => sample.land).length / samples.length) * 100).toFixed(0)}%` : '—'} tone="red" />
          <Readout label="采样点" value={extra.sampleCount} tone="blue" />
          <Readout label="选中" value={selected?.name ?? '未选择'} tone="green" />
        </div>
        <LessonPoints page={page} step={state.step} />
        <LessonThink page={page} note="面积排序可以用“亚非北南美，南极欧大洋”的口诀；分界线要同时记住两侧的大洲。" />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={state.step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return (
    <LessonBook
      runtime={runtime}
      stage={
        <WorldMap
          extra={extra}
          step={state.step}
          samples={samples}
          onPick={pick}
          onBoundary={setBoundary}
          selectedBoundary={boundary}
          featureKey={featureKey}
          onFeature={setFeatureKey}
          route={route}
          routeProgress={routeProgress}
        />
      }
      notes={notes}
      stageFooter={<span className="wd-footer">{state.step === 0 ? '随机撒点 · 估计海陆比' : state.step === 3 ? route.name : '点击地图互动'}</span>}
      onTogglePlay={() => runtime.engine.togglePlay?.()}
      zoomTitle="七个大洲，四片大洋 · 矢量放大"
      theaterState={{ ...runtime.displayState, legend: LEGENDS[state.step] ?? LEGENDS[0] }}
    />
  );
}
