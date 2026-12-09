import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoEquirectangular, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { TheaterViewOption } from '@/contracts/scene3d';
import { pageBySlug } from '@/data/catalog';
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
  numOf,
  strOf,
  useLessonRuntime,
} from './_lessonKit';
import './zones.css';

const page = pageBySlug.get('zones')!;

const STEPS = ['11 种世界气候', '沿一条线剖切', '纬度 · 海陆 · 地形', '民居与气候匹配'] as const;

const VIEWS: TheaterViewOption[] = [
  ['overview', '气候地球全景', '全景'],
  ['tilt', '斜看气候带', '斜看'],
  ['top', '从北极上空看', '俯看'],
  ['house', '看气候民居', '民居'],
];

interface ZoneDef {
  key: string;
  zh: string;
  color: string;
  lat: number;
  lon: number;
  place: string;
  temp: string;
  rain: string;
  veg: string;
  house: string;
  houseZh: string;
  note: string;
  t: readonly number[];
  p: readonly number[];
  labelDx?: number;
  labelDy?: number;
}

const ZONES: readonly ZoneDef[] = [
  {
    key: 'rainforest',
    zh: '热带雨林气候',
    color: '#2f7d4f',
    lat: 0.5,
    lon: 22,
    place: '刚果盆地',
    temp: '全年高温，约 26℃',
    rain: '全年多雨，年降水量 2000mm 左右',
    veg: '热带雨林',
    house: 'stilt',
    houseZh: '竹楼（高脚屋）',
    note: '赤道附近终年受热，空气上升，对流雨频繁。',
    t: [26, 26, 26, 26, 26, 25, 24, 24, 25, 26, 26, 26],
    p: [170, 150, 180, 200, 170, 60, 30, 40, 90, 160, 210, 180],
  },
  {
    key: 'savanna',
    zh: '热带草原气候',
    color: '#b4cf5e',
    lat: -15,
    lon: -48,
    place: '巴西高原',
    temp: '全年高温，干湿季分明',
    rain: '年降水量 1000mm 左右，集中在雨季',
    veg: '热带草原',
    house: 'hut',
    houseZh: '茅草圆屋',
    note: '赤道低压与信风交替控制，形成明显的干湿季。',
    t: [26, 26, 25, 24, 22, 20, 19, 21, 24, 26, 26, 26],
    p: [240, 200, 150, 60, 20, 5, 5, 10, 40, 120, 200, 240],
  },
  {
    key: 'monsoon',
    zh: '热带季风气候',
    color: '#48a999',
    lat: 20,
    lon: 78,
    place: '印度半岛',
    temp: '全年高温，分旱雨两季',
    rain: '年降水量 1500mm 左右，雨季暴雨',
    veg: '热带季雨林',
    house: 'stilt',
    houseZh: '竹楼（高脚屋）',
    note: '海陆热力差异与气压带风带移动，带来集中雨季。',
    t: [20, 22, 27, 31, 34, 32, 29, 28, 28, 27, 23, 20],
    p: [15, 15, 15, 10, 20, 190, 340, 300, 190, 60, 15, 10],
    labelDx: 8,
    labelDy: 14,
  },
  {
    key: 'desert',
    zh: '热带沙漠气候',
    color: '#edc66f',
    lat: 23,
    lon: 10,
    place: '撒哈拉沙漠',
    temp: '全年炎热，昼夜温差大',
    rain: '全年少雨，年降水量不足 50mm',
    veg: '荒漠',
    house: 'adobe',
    houseZh: '平顶土房',
    note: '副热带高压常年控制，气流下沉，难以成云致雨。',
    t: [16, 18, 22, 26, 30, 34, 35, 34, 31, 26, 20, 16],
    p: [5, 3, 2, 1, 1, 0, 0, 1, 2, 3, 4, 5],
  },
  {
    key: 'subtropic',
    zh: '亚热带季风气候',
    color: '#7ec27a',
    lat: 28,
    lon: 113,
    place: '中国南方',
    temp: '夏季高温多雨，冬季温和少雨',
    rain: '年降水量 1200mm 左右，雨热同期',
    veg: '亚热带常绿阔叶林',
    house: 'huipai',
    houseZh: '白墙黛瓦（徽派民居）',
    note: '海陆热力差异显著，夏季东南季风带来丰沛降水。',
    t: [4, 5, 9, 15, 20, 24, 28, 28, 24, 18, 12, 6],
    p: [60, 65, 90, 100, 110, 180, 150, 130, 140, 80, 55, 45],
  },
  {
    key: 'mediterranean',
    zh: '地中海气候',
    color: '#e8894a',
    lat: 38,
    lon: 15,
    place: '地中海沿岸',
    temp: '夏季炎热干燥，冬季温和多雨',
    rain: '年降水量 800mm 左右，雨热不同期',
    veg: '亚热带常绿硬叶林',
    house: 'stone',
    houseZh: '石头红瓦房',
    note: '副高与西风带交替控制，夏季干燥、冬季湿润。',
    t: [8, 9, 11, 14, 18, 22, 25, 25, 21, 17, 12, 9],
    p: [80, 75, 65, 70, 50, 35, 20, 30, 70, 110, 115, 95],
    labelDx: 10,
    labelDy: 10,
  },
  {
    key: 'oceanic',
    zh: '温带海洋性气候',
    color: '#5fa8dc',
    lat: 52,
    lon: 2,
    place: '西欧平原',
    temp: '全年温和，冬无严寒夏无酷暑',
    rain: '全年降水均匀，年降水量 600mm 左右',
    veg: '温带落叶阔叶林',
    house: 'wood',
    houseZh: '斜顶木屋',
    note: '终年受西风带与暖流影响，海洋调节作用强。',
    t: [5, 5, 7, 9, 12, 15, 17, 17, 14, 11, 8, 6],
    p: [55, 40, 40, 45, 50, 45, 45, 50, 50, 70, 65, 55],
    labelDx: 7,
    labelDy: -14,
  },
  {
    key: 'temperateMonsoon',
    zh: '温带季风气候',
    color: '#b08ad6',
    lat: 42,
    lon: 125,
    place: '中国东北',
    temp: '夏季高温多雨，冬季寒冷干燥',
    rain: '年降水量 600mm 左右，集中在 7—8 月',
    veg: '温带落叶阔叶林',
    house: 'brick',
    houseZh: '砖瓦房（带火炕）',
    note: '冬季受大陆冷高压控制，夏季受东南季风影响。',
    t: [-12, -8, 0, 9, 16, 21, 24, 23, 16, 8, -2, -9],
    p: [5, 8, 15, 30, 55, 90, 180, 160, 65, 30, 15, 8],
  },
  {
    key: 'continental',
    zh: '温带大陆性气候',
    color: '#d8b98a',
    lat: 48,
    lon: 80,
    place: '亚欧大陆内部',
    temp: '冬冷夏热，年温差大',
    rain: '全年少雨，年降水量 300mm 左右',
    veg: '温带草原、荒漠草原',
    house: 'yurt',
    houseZh: '蒙古包',
    note: '深居内陆，海洋水汽难以到达，降水稀少。',
    t: [-15, -13, -5, 7, 15, 20, 23, 21, 14, 5, -6, -13],
    p: [10, 10, 18, 28, 35, 40, 45, 35, 25, 20, 15, 12],
  },
  {
    key: 'polar',
    zh: '寒带气候',
    color: '#cfe3ee',
    lat: 70,
    lon: 60,
    place: '北冰洋沿岸',
    temp: '全年严寒，冬季漫长',
    rain: '全年少雨，年降水量 200mm 左右',
    veg: '苔原',
    house: 'igloo',
    houseZh: '冰屋',
    note: '纬度高，太阳高度角小，获得热量少。',
    t: [-30, -30, -28, -20, -8, 2, 8, 6, 0, -12, -22, -28],
    p: [8, 8, 10, 12, 15, 20, 25, 25, 20, 15, 12, 10],
  },
  {
    key: 'plateau',
    zh: '高原山地气候',
    color: '#9a8f86',
    lat: 33,
    lon: 88,
    place: '青藏高原',
    temp: '全年低温，日温差大',
    rain: '年降水量 400mm 左右，多夜雨',
    veg: '高山草甸',
    house: 'tibetan',
    houseZh: '藏式碉房',
    note: '海拔高、空气稀薄，气温随高度降低。',
    t: [-2, 0, 4, 8, 12, 16, 15, 14, 12, 7, 2, -1],
    p: [1, 2, 3, 8, 28, 75, 120, 130, 60, 10, 2, 1],
    labelDx: 9,
    labelDy: -16,
  },
];

const HOUSES = [
  { key: 'stilt', zh: '竹楼（高脚屋）', zone: 'rainforest', note: '架空防潮、通风散热，适应湿热多雨。' },
  { key: 'adobe', zh: '平顶土房', zone: 'desert', note: '厚墙小窗、平顶少雨，白天隔热、夜晚保温。' },
  { key: 'stone', zh: '石头红瓦房', zone: 'mediterranean', note: '石墙蓄热、红瓦排水，适应夏干冬雨。' },
  { key: 'wood', zh: '斜顶木屋', zone: 'oceanic', note: '斜屋顶利于排雨，木结构适应温和湿润。' },
  { key: 'yurt', zh: '蒙古包', zone: 'continental', note: '可拆装、易搬迁，适应草原游牧生活。' },
  { key: 'igloo', zh: '冰屋', zone: 'polar', note: '就地取雪砖，低矮圆顶减少散热。' },
] as const;

const MYSTERIES = [
  { clue: '全年高温，干湿季分明；稀树草原上角马和斑马迁徙。', zone: 'savanna' },
  { clue: '夏季炎热干燥，冬季温和多雨；油橄榄和葡萄是代表作物。', zone: 'mediterranean' },
  { clue: '全年严寒，苔原广布；北极狐和驯鹿在这里生活。', zone: 'polar' },
  { clue: '海拔高、空气稀薄；牦牛、青稞和碉房是这里的名片。', zone: 'plateau' },
] as const;

const INITIAL_EXTRA = {
  probeLat: 0,
  probeLon: 22,
  sliceAxis: 'lat',
  sliceVal: 35,
  selectedZone: 'rainforest',
  houseKey: 'stilt',
};

const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
const landFeature = feature(topology, topology.objects.land) as unknown as GeoPermissibleObjects;
const MAP_W = 660;
const MAP_H = 380;

const wrapLon = (lon: number): number => ((((lon + 180) % 360) + 360) % 360) - 180;
const inBox = (lat: number, lon: number, lat0: number, lat1: number, lon0: number, lon1: number): boolean =>
  lat >= Math.min(lat0, lat1) && lat <= Math.max(lat0, lat1) && lon >= Math.min(lon0, lon1) && lon <= Math.max(lon0, lon1);

const climateIndexAt = (lat: number, lon: number): number => {
  const jitter = Math.sin(lon * 0.13 + 1.7) * Math.cos(lat * 0.11 - 0.6) * 2.2;
  const la = lat + jitter * 0.5;
  const lo = lon + jitter;
  const a = Math.abs(la);
  if (a >= 66.5 + jitter || lat <= -60) return 9;
  if (inBox(la, lo, 28, 40, 75, 102)) return 10;
  if (inBox(la, lo, -40, 5, -80, -65) && Math.sin(lo * 0.9 + 3) > -0.2) return 10;
  if (inBox(la, lo, 6, 14, 36, 42)) return 10;
  if (inBox(la, lo, 15, 32, -17, 35)) return 3;
  if (inBox(la, lo, 12, 32, 35, 60)) return 3;
  if (inBox(la, lo, 20, 30, 60, 72)) return 3;
  if (inBox(la, lo, -32, -18, 115, 145)) return 3;
  if (inBox(la, lo, -30, -17, 12, 25)) return 3;
  if (inBox(la, lo, -30, -15, -72, -68)) return 3;
  if (inBox(la, lo, 22, 35, -118, -102)) return 3;
  if (inBox(la, lo, 8, 28, 68, 95)) return 2;
  if (inBox(la, lo, 8, 25, 95, 110)) return 2;
  if (a < 23.5) {
    if (a < 10 && (inBox(la, lo, -10, 10, -78, -48) || inBox(la, lo, -8, 8, 8, 30) || inBox(la, lo, -10, 10, 95, 150))) return 0;
    return 1;
  }
  if (inBox(la, lo, 30, 45, -10, 40)) return 5;
  if (inBox(la, lo, 32, 42, -125, -115)) return 5;
  if (inBox(la, lo, -38, -30, -75, -68)) return 5;
  if (inBox(la, lo, -36, -32, 17, 22)) return 5;
  if (inBox(la, lo, -35, -30, 115, 120)) return 5;
  if (inBox(la, lo, 43, 60, -10, 15)) return 6;
  if (inBox(la, lo, 43, 58, -135, -120)) return 6;
  if (inBox(la, lo, -55, -40, -76, -70)) return 6;
  if (inBox(la, lo, -47, -34, 165, 178)) return 6;
  if (inBox(la, lo, 22, 34, 100, 125)) return 4;
  if (inBox(la, lo, 25, 37, -98, -75)) return 4;
  if (inBox(la, lo, -35, -20, -60, -40)) return 4;
  if (inBox(la, lo, -37, -25, 145, 155)) return 4;
  if (inBox(la, lo, 34, 53, 110, 145)) return 7;
  return 8;
};

const zoneAt = (lat: number, lon: number): ZoneDef => ZONES[climateIndexAt(lat, wrapLon(lon))];

const projection = geoEquirectangular().fitExtent(
  [
    [20, 30],
    [MAP_W - 20, MAP_H - 30],
  ],
  landFeature,
);
const path = geoPath(projection);
const landPath = path(landFeature) ?? '';

const CLIMATE_CELLS = (() => {
  const cells: Array<{ x: number; y: number; w: number; h: number; color: string; opacity: number }> = [];
  for (let lat = -88; lat <= 88; lat += 8) {
    for (let lon = -176; lon <= 176; lon += 8) {
      const topLeft = projection([lon - 4, lat + 4]);
      const bottomRight = projection([lon + 4, lat - 4]);
      if (!topLeft || !bottomRight) continue;
      const zone = zoneAt(lat, lon);
      const w = bottomRight[0] - topLeft[0];
      const h = bottomRight[1] - topLeft[1];
      if (w <= 0 || h <= 0) continue;
      cells.push({
        x: topLeft[0],
        y: topLeft[1],
        w: w + 0.4,
        h: h + 0.4,
        color: zone.color,
        opacity: 0.66 + ((Math.abs(lat) + Math.abs(lon)) % 3) * 0.045,
      });
    }
  }
  return cells;
})();

const clamp = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, value));

type Factor = 'latitude' | 'sea' | 'terrain';

export default function ZonesLab() {
  const [showLabels, setShowLabels] = useState(true);
  const [factor, setFactor] = useState<Factor>('latitude');
  const [seaDistance, setSeaDistance] = useState(30);
  const [windMoisture, setWindMoisture] = useState(0.8);
  const [mystery, setMystery] = useState(0);
  const [mysteryOpen, setMysteryOpen] = useState(false);
  const [hint, setHint] = useState('');
  const playRef = useRef<() => void>(() => {});
  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA,
    legend: (stepIndex) =>
      stepIndex === 1
        ? [
            ['剖切线', '#b23a38', 'line'],
            ['探针', '#2b67a3', 'dot'],
            ['气候带', '#3d7a4f', 'fill'],
          ]
        : [
            ['热带', '#2f7d4f', 'fill'],
            ['温带', '#d8b98a', 'fill'],
            ['寒带 / 高原', '#9a8f86', 'fill'],
          ],
    onPlay: (stepIndex) => {
      if (stepIndex === 1 || stepIndex === 2) playRef.current();
    },
    onReset: () => {
      setShowLabels(true);
      setFactor('latitude');
      setSeaDistance(30);
      setWindMoisture(0.8);
      setMystery(0);
      setMysteryOpen(false);
      setHint('');
    },
  });
  const { state, engine, patchExtra } = runtime;
  playRef.current = () => engine.togglePlay?.();
  const patchRef = useRef(patchExtra);
  patchRef.current = patchExtra;

  const probeLat = numOf(state, 'probeLat', 0);
  const probeLon = numOf(state, 'probeLon', 22);
  const sliceAxis = strOf(state, 'sliceAxis', 'lat') === 'lon' ? 'lon' : 'lat';
  const sliceVal = numOf(state, 'sliceVal', 35);
  const selectedZone = ZONES.find((item) => item.key === strOf(state, 'selectedZone', 'rainforest')) ?? ZONES[0];
  const houseKey = strOf(state, 'houseKey', selectedZone.house);
  const step = state.step;
  const mysteryItem = MYSTERIES[mystery % MYSTERIES.length];
  const mysteryZone = ZONES.find((item) => item.key === mysteryItem.zone) ?? ZONES[0];
  const windwardRain = Math.round(1800 * windMoisture);
  const leewardRain = Math.round(240 * windMoisture);
  const coastalRain = Math.round(Math.max(40, 900 - seaDistance * 2.2));
  const probeTemp = 28 * Math.cos((probeLat * Math.PI) / 180) - 4;

  useEffect(() => {
    if (state.step === 0) {
      patchRef.current({ probeLat: 0, probeLon: 22, selectedZone: 'rainforest', houseKey: 'stilt' });
      engine.setView('overview');
    } else if (state.step === 1) {
      patchRef.current({ sliceAxis: 'lat', sliceVal: 35 });
      engine.setView('tilt');
    } else if (state.step === 2) {
      patchRef.current({ probeLat: 30, probeLon: 90, selectedZone: 'plateau', houseKey: 'tibetan' });
      engine.setView('overview');
    } else {
      patchRef.current({ houseKey: 'stilt', selectedZone: 'rainforest' });
      engine.setView('house');
    }
    setHint('');
    // 仅在切步时对齐 3D 默认机位与字段
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, state.resetSeq]);

  const patch = useCallback((partial: Record<string, unknown>) => patchRef.current(partial), []);

  const choosePoint = (lat: number, lon: number) => {
    const zone = zoneAt(lat, lon);
    patch({
      probeLat: Math.round(lat * 10) / 10,
      probeLon: Math.round(wrapLon(lon) * 10) / 10,
      selectedZone: zone.key,
      houseKey: zone.house,
    });
    setHint(`${zone.zh} · ${zone.place} · ${zone.temp}`);
  };

  const onMapPointer = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * MAP_W;
    const y = ((event.clientY - rect.top) / rect.height) * MAP_H;
    const lonLat = projection.invert?.([x, y]);
    if (!lonLat) return;
    choosePoint(lonLat[1], lonLat[0]);
  };

  const chooseHouse = (key: string) => {
    const house = HOUSES.find((item) => item.key === key);
    if (!house) return;
    const zone = ZONES.find((item) => item.key === house.zone) ?? ZONES[0];
    patch({ houseKey: house.key, selectedZone: zone.key, probeLat: zone.lat, probeLon: zone.lon });
    setHint(`${house.zh}：${house.note}`);
    engine.setView('house');
  };

  const sliceCells = useMemo(() => {
    const list: Array<{ color: string; label: string; key: string }> = [];
    if (sliceAxis === 'lat') {
      for (let lon = -180; lon < 180; lon += 6) {
        const zone = zoneAt(sliceVal, lon);
        list.push({ color: zone.color, label: zone.zh, key: zone.key });
      }
    } else {
      for (let lat = 90; lat > -90; lat -= 4) {
        const zone = zoneAt(lat, sliceVal);
        list.push({ color: zone.color, label: zone.zh, key: zone.key });
      }
    }
    return list;
  }, [sliceAxis, sliceVal]);

  const stage = (
    <div className={`lv-stage zn-stage${runtime.paused2d ? ' paused' : ''}`}>
      {step === 0 || step === 1 || step === 3 ? (
        <svg
          className="lv-svg zn-svg"
          viewBox={`0 0 ${MAP_W} ${MAP_H}`}
          role="img"
          aria-label="世界气候分布图"
          onPointerDown={step === 3 ? undefined : onMapPointer}
          style={{ cursor: step === 3 ? 'default' : 'crosshair' }}
        >
          <defs>
            <clipPath id="zn-land">
              <path d={landPath} />
            </clipPath>
            <pattern id="zn-hatch" width="6" height="6" patternUnits="userSpaceOnUse">
              <path d="M0,6 L6,0" stroke="#fffdf6" strokeWidth="0.8" opacity="0.35" />
            </pattern>
          </defs>
          <rect x="10" y="10" width={MAP_W - 20} height={MAP_H - 20} rx="12" fill="#dce9ec" stroke="#b7a98f" />
          <path d={landPath} fill="#e8ddc2" stroke="#6f6150" strokeWidth="0.9" strokeLinejoin="round" />
          <g clipPath="url(#zn-land)">
            {CLIMATE_CELLS.map((cell, index) => (
              <rect key={index} x={cell.x} y={cell.y} width={cell.w} height={cell.h} fill={cell.color} opacity={cell.opacity} />
            ))}
            <rect x="10" y="10" width={MAP_W - 20} height={MAP_H - 20} fill="url(#zn-hatch)" opacity="0.25" />
          </g>
          <path d={landPath} fill="none" stroke="#6f6150" strokeWidth="0.7" strokeLinejoin="round" opacity="0.55" />

          {step === 0 || step === 3
            ? ZONES.map((zone) => {
                const point = projection([zone.lon, zone.lat]);
                if (!point) return null;
                const active = zone.key === selectedZone.key;
                return (
                  <g key={zone.key} onClick={() => choosePoint(zone.lat, zone.lon)} style={{ cursor: 'pointer' }}>
                    <circle cx={point[0]} cy={point[1]} r={active ? 6 : 3.6} fill={active ? '#b23a38' : '#2f261e'} stroke="#fffdf6" strokeWidth="1.2" />
                    {showLabels ? (
                      <text
                        x={point[0] + (zone.labelDx ?? 7)}
                        y={point[1] + (zone.labelDy ?? -5)}
                        fontSize={active ? 9.5 : 7.5}
                        fill={active ? '#b23a38' : '#4a3f34'}
                      >
                        {zone.zh.replace('气候', '')}
                      </text>
                    ) : null}
                  </g>
                );
              })
            : null}

          {step === 0 ? (
            <g>
              <circle cx={projection([probeLon, probeLat])?.[0] ?? 0} cy={projection([probeLon, probeLat])?.[1] ?? 0} r="9" fill="none" stroke="#b23a38" strokeWidth="1.6" />
              <circle cx={projection([probeLon, probeLat])?.[0] ?? 0} cy={projection([probeLon, probeLat])?.[1] ?? 0} r="2.5" fill="#b23a38" />
            </g>
          ) : null}

          {step === 1 ? (
            <g>
              {sliceAxis === 'lat' ? (
                <line
                  x1="20"
                  y1={projection([0, sliceVal])?.[1] ?? 0}
                  x2={MAP_W - 20}
                  y2={projection([0, sliceVal])?.[1] ?? 0}
                  stroke="#b23a38"
                  strokeWidth="1.8"
                  strokeDasharray="6 4"
                />
              ) : (
                <line
                  x1={projection([sliceVal, 0])?.[0] ?? 0}
                  y1="20"
                  x2={projection([sliceVal, 0])?.[0] ?? 0}
                  y2={MAP_H - 20}
                  stroke="#b23a38"
                  strokeWidth="1.8"
                  strokeDasharray="6 4"
                />
              )}
              <circle cx={projection([probeLon, probeLat])?.[0] ?? 0} cy={projection([probeLon, probeLat])?.[1] ?? 0} r="5" fill="#2b67a3" stroke="#fffdf6" strokeWidth="1.4" />
              <rect x="20" y="316" width={MAP_W - 40} height="34" rx="6" fill="#fffdf6" fillOpacity="0.92" stroke="#cdbfa8" />
              {sliceCells.map((cell, index) => {
                const width = (MAP_W - 48) / sliceCells.length;
                return <rect key={index} x={24 + index * width} y="320" width={width + 0.5} height="26" fill={cell.color} opacity="0.82" />;
              })}
              <text x="30" y="364" fontSize="8" fill="#6f6150">
                {sliceAxis === 'lat' ? `沿 ${Math.round(sliceVal)}° 纬线` : `沿 ${Math.round(sliceVal)}° 经线`} 的气候剖面
              </text>
            </g>
          ) : null}

          {step === 3 && showLabels ? (
            <g>
              {HOUSES.map((house, index) => {
                const zone = ZONES.find((item) => item.key === house.zone) ?? ZONES[0];
                const point = projection([zone.lon, zone.lat]);
                if (!point) return null;
                const active = house.key === houseKey;
                return (
                  <g key={house.key} onClick={() => chooseHouse(house.key)} style={{ cursor: 'pointer' }}>
                    <rect x={point[0] - 22} y={point[1] - 30 - (index % 2) * 16} width="44" height="18" rx="5" fill={active ? '#b23a38' : '#fffdf6'} stroke={active ? '#b23a38' : '#cdbfa8'} />
                    <text x={point[0]} y={point[1] - 18 - (index % 2) * 16} textAnchor="middle" fontSize="7" fill={active ? '#fff8ec' : '#4a3f34'}>
                      {house.zh.replace('（高脚屋）', '')}
                    </text>
                  </g>
                );
              })}
            </g>
          ) : null}
          <text x="26" y="34" fontSize="9" fill="#4a3f34">
            {step === 1 ? '拖动下方滑块，换一条剖切线' : '点地图任意位置，查询该地气候'}
          </text>
        </svg>
      ) : null}

      {step === 2 ? (
        <div className="zn-factors">
          <div className="zn-factor-tabs">
            <button type="button" className={factor === 'latitude' ? 'on' : undefined} onClick={() => setFactor('latitude')}>
              纬度位置
            </button>
            <button type="button" className={factor === 'sea' ? 'on' : undefined} onClick={() => setFactor('sea')}>
              海陆位置
            </button>
            <button type="button" className={factor === 'terrain' ? 'on' : undefined} onClick={() => setFactor('terrain')}>
              地形
            </button>
          </div>
          {factor === 'latitude' ? (
            <svg viewBox="0 0 620 300" className="zn-factor-svg" role="img" aria-label="纬度与气温">
              <rect width="620" height="300" rx="10" fill="#fffdf6" stroke="#cdbfa8" />
              <text x="24" y="30" fontSize="13" fill="#2f261e">
                纬度越高，太阳高度角越小，气温大体越低
              </text>
              <path d="M54 240 H570 M54 240 V58" stroke="#cdbfa8" />
              {[-90, -60, -30, 0, 30, 60, 90].map((lat) => {
                const x = 54 + ((lat + 90) / 180) * 516;
                return (
                  <g key={lat}>
                    <line x1={x} y1="240" x2={x} y2="58" stroke="#f0e8d8" />
                    <text x={x} y="258" textAnchor="middle" fontSize="8" fill="#6f6150">
                      {lat}°
                    </text>
                  </g>
                );
              })}
              <path
                d={Array.from({ length: 61 }, (_, index) => {
                  const lat = -90 + index * 3;
                  const temp = 28 * Math.cos((lat * Math.PI) / 180) - 4;
                  return `${index === 0 ? 'M' : 'L'}${54 + ((lat + 90) / 180) * 516},${180 - temp * 3.3}`;
                }).join(' ')}
                fill="none"
                stroke="#b23a38"
                strokeWidth="2.4"
              />
              <circle cx={54 + ((probeLat + 90) / 180) * 516} cy={180 - probeTemp * 3.3} r="6" fill="#2b67a3" stroke="#fffdf6" strokeWidth="2" />
              <text x="60" y="72" fontSize="9" fill="#6f6150">
                年平均气温随纬度变化（示意）
              </text>
              <text x="24" y="282" fontSize="8.5" fill="#6f6150">
                当前探针：{probeLat.toFixed(0)}° · 约 {probeTemp.toFixed(1)}℃
              </text>
            </svg>
          ) : null}
          {factor === 'sea' ? (
            <svg viewBox="0 0 620 300" className="zn-factor-svg" role="img" aria-label="海陆位置与降水">
              <rect width="620" height="300" rx="10" fill="#fffdf6" stroke="#cdbfa8" />
              <text x="24" y="30" fontSize="13" fill="#2f261e">
                离海越远，水汽越难到达，降水通常越少
              </text>
              <path d="M0 180 Q120 168 240 180 T480 176 T620 182 L620 300 L0 300 Z" fill="#efe4c8" stroke="#cdbfa8" />
              <path d="M0 190 Q120 178 240 190 T480 186 T620 192" fill="none" stroke="#94b6c8" strokeWidth="12" opacity="0.7" />
              <text x="30" y="214" fontSize="9" fill="#2b67a3">
                海洋
              </text>
              <g transform="translate(230 74)">
                <text x="0" y="0" fontSize="9" fill="#6f6150">
                  年降水量
                </text>
                {[0, 1, 2, 3].map((index) => {
                  const value = Math.max(40, 900 - index * 210 - seaDistance * 2.2);
                  return (
                    <g key={index} transform={`translate(${index * 82} 18)`}>
                      <rect x="0" y={140 - value * 0.13} width="46" height={value * 0.13} fill="#2b67a3" opacity={0.45 + index * 0.1} rx="3" />
                      <text x="23" y="156" textAnchor="middle" fontSize="8" fill="#6f6150">
                        {index === 0 ? '沿海' : index === 3 ? '内陆' : `距海${index * 400}km`}
                      </text>
                      <text x="23" y={130 - value * 0.13} textAnchor="middle" fontSize="8" fill="#2b67a3">
                        {Math.round(value)}
                      </text>
                    </g>
                  );
                })}
              </g>
              <text x="24" y="282" fontSize="8.5" fill="#6f6150">
                中纬度地区：沿海降水多，向内陆逐渐减少；当前离海 {seaDistance * 10} km。
              </text>
            </svg>
          ) : null}
          {factor === 'terrain' ? (
            <svg viewBox="0 0 620 300" className="zn-factor-svg" role="img" aria-label="地形与降水">
              <rect width="620" height="300" rx="10" fill="#fffdf6" stroke="#cdbfa8" />
              <text x="24" y="30" fontSize="13" fill="#2f261e">
                迎风坡抬升凝结多雨，背风坡下沉增温少雨
              </text>
              <path d="M40 240 Q160 210 250 120 Q330 40 410 120 Q500 200 590 238 L590 260 L40 260 Z" fill="#cfd9b8" stroke="#6f6150" />
              <path d="M40 260 Q180 240 280 170" fill="none" stroke="#2b67a3" strokeWidth="2" strokeDasharray="5 4" />
              <path d="M280 118 Q380 150 470 155" fill="none" stroke="#c9771a" strokeWidth="2" strokeDasharray="5 4" />
              <path d="M60 112 Q140 100 210 118" fill="none" stroke="#6f6150" strokeWidth="3" markerEnd="url(#zn-arrow)" />
              <defs>
                <marker id="zn-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
                  <path d="M0,0 L6,3 L0,6 Z" fill="#6f6150" />
                </marker>
              </defs>
              <g opacity={0.45 + windMoisture * 0.5}>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
                  <path key={index} d={`M${160 + index * 9},${120 + index * 8} l-12,16`} stroke="#2b67a3" strokeWidth="1.6" />
                ))}
              </g>
              <text x="150" y="96" fontSize="9" fill="#2b67a3">
                湿润气流
              </text>
              <text x="180" y="196" fontSize="9" fill="#2b67a3">
                迎风坡：约 {windwardRain} mm
              </text>
              <text x="420" y="196" fontSize="9" fill="#c9771a">
                背风坡：约 {leewardRain} mm
              </text>
              <g transform="translate(468 60)">
                <text x="0" y="0" fontSize="8.5" fill="#6f6150">
                  雨量对比 mm
                </text>
                <rect x="0" y={92 - windwardRain / 30} width="30" height={windwardRain / 30} rx="2" fill="#2b67a3" opacity="0.75" />
                <text x="15" y={86 - windwardRain / 30} textAnchor="middle" fontSize="7.5" fill="#2b67a3">
                  {windwardRain}
                </text>
                <text x="15" y="104" textAnchor="middle" fontSize="7.5" fill="#6f6150">
                  迎风
                </text>
                <rect x="62" y={92 - leewardRain / 30} width="30" height={leewardRain / 30} rx="2" fill="#c9771a" opacity="0.75" />
                <text x="77" y={86 - leewardRain / 30} textAnchor="middle" fontSize="7.5" fill="#c9771a">
                  {leewardRain}
                </text>
                <text x="77" y="104" textAnchor="middle" fontSize="7.5" fill="#6f6150">
                  背风
                </text>
              </g>
              <text x="24" y="282" fontSize="8.5" fill="#6f6150">
                水汽含量 {Math.round(windMoisture * 100)}% · 山高 2000 m · 山顶气温比山麓低约 12℃ · 雨影区降水明显偏少
              </text>
            </svg>
          ) : null}
        </div>
      ) : null}

      {step === 0 ? (
        <div className="zn-zone-card">
          <div>
            <span>{selectedZone.place}</span>
            <b>{selectedZone.zh}</b>
          </div>
          <p>{selectedZone.temp} · {selectedZone.rain}</p>
          <svg viewBox="0 0 230 80" aria-hidden="true">
            {selectedZone.p.map((value, index) => (
              <rect key={index} x={8 + index * 18} y={68 - value * 0.14} width="12" height={value * 0.14} rx="2" fill="#2b67a3" opacity="0.55" />
            ))}
            <polyline
              points={selectedZone.t.map((value, index) => `${14 + index * 18},${44 - value * 0.9}`).join(' ')}
              fill="none"
              stroke="#b23a38"
              strokeWidth="2"
            />
          </svg>
          <small>{selectedZone.veg} · {selectedZone.houseZh}</small>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="zn-house-grid">
          {HOUSES.map((house) => {
            const zone = ZONES.find((item) => item.key === house.zone) ?? ZONES[0];
            return (
              <button key={house.key} type="button" className={houseKey === house.key ? 'zn-house on' : 'zn-house'} onClick={() => chooseHouse(house.key)}>
                <i style={{ background: zone.color }} />
                <b>{house.zh}</b>
                <small>{zone.zh}</small>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="lv-hud">
        <div className="lv-hud-card">
          <span>{step === 2 ? '主导因素' : step === 3 ? '当前民居' : '探针位置'}</span>
          <b>
            {step === 2
              ? factor === 'latitude'
                ? '纬度'
                : factor === 'sea'
                  ? '海陆'
                  : '地形'
              : step === 3
                ? HOUSES.find((item) => item.key === houseKey)?.zh ?? selectedZone.houseZh
                : selectedZone.zh}
          </b>
          <span className="lv-mono">
            {step === 1
              ? `${sliceAxis === 'lat' ? '纬线' : '经线'} ${Math.round(sliceVal)}°`
              : `${probeLat.toFixed(0)}°, ${probeLon.toFixed(0)}°`}
          </span>
        </div>
      </div>
      {hint ? <p className="zn-toast">{hint}</p> : null}
    </div>
  );

  const notes = (
    <>
      <LessonNotesHead
        step={step}
        total={STEPS.length}
        title={STEPS[step]}
        lead={
          [
            '气候是一个地方多年的天气平均状况，主要看气温和降水；世界气候的分布有明显的地带性。',
            '沿纬线或经线切开气候带，可以看到从赤道到两极、从沿海到内陆的逐渐变化。',
            '纬度决定太阳高度，海陆位置影响水汽，地形改变气温和降水；三者常常共同作用。',
            '民居是气候的“说明书”：高脚屋防潮、冰屋保温、平顶土房适应少雨，都是人地适应的例子。',
          ][step]
        }
      />
      <div className="n-body">
        {step === 0 ? (
          <>
            <ControlSection title="查询任意地点" note="点地图或拖动探针">
              <TickSlider label="纬度" value={Math.round(probeLat)} min={-90} max={90} step={1} unit="°" onChange={(value) => choosePoint(value, probeLon)} />
              <TickSlider label="经度" value={Math.round(probeLon)} min={-180} max={180} step={1} unit="°" onChange={(value) => choosePoint(probeLat, value)} />
              <ToggleSwitch checked={showLabels} onChange={setShowLabels} label="显示气候名称" />
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="气候" value={selectedZone.zh} tone="green" />
              <Readout label="代表地区" value={selectedZone.place} tone="amber" />
              <Readout label="民居" value={selectedZone.houseZh} tone="red" />
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <ControlSection title="换一条剖切线" note="沿纬线 / 沿经线">
              <PresetPills
                items={[
                  { key: 'lat', label: '沿纬线' },
                  { key: 'lon', label: '沿经线' },
                ]}
                active={sliceAxis}
                onSelect={(key) => {
                  const axis = key as 'lat' | 'lon';
                  patch({ sliceAxis: axis, sliceVal: axis === 'lat' ? clamp(sliceVal, -60, 60) : clamp(sliceVal, -180, 180) });
                }}
              />
              <TickSlider
                label={sliceAxis === 'lat' ? '纬度' : '经度'}
                value={Math.round(sliceVal)}
                min={sliceAxis === 'lat' ? -60 : -180}
                max={sliceAxis === 'lat' ? 60 : 180}
                step={1}
                unit="°"
                onChange={(value) => patch({ sliceVal: value })}
              />
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="剖切线" value={`${sliceAxis === 'lat' ? '纬线' : '经线'} ${Math.round(sliceVal)}°`} tone="red" />
              <Readout label="穿过气候" value={new Set(sliceCells.map((cell) => cell.key)).size} unit="种" tone="blue" />
              <Readout label="探针" value={`${probeLat.toFixed(0)}°, ${probeLon.toFixed(0)}°`} tone="green" />
            </div>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <ControlSection title="单独改变一个因素" note="控制变量法">
              <PresetPills
                items={[
                  { key: 'latitude', label: '纬度' },
                  { key: 'sea', label: '海陆' },
                  { key: 'terrain', label: '地形' },
                ]}
                active={factor}
                onSelect={(key) => setFactor(key as Factor)}
              />
              {factor === 'latitude' ? (
                <TickSlider
                  label="探针纬度"
                  value={Math.round(probeLat)}
                  min={-90}
                  max={90}
                  step={1}
                  unit="°"
                  onChange={(value) => choosePoint(value, probeLon)}
                />
              ) : null}
              {factor === 'sea' ? (
                <TickSlider label="离海距离" value={seaDistance} min={0} max={100} step={1} unit="×10km" onChange={setSeaDistance} />
              ) : null}
              {factor === 'terrain' ? (
                <TickSlider label="水汽含量" value={Math.round(windMoisture * 100)} min={0} max={100} step={1} unit="%" onChange={(value) => setWindMoisture(value / 100)} />
              ) : null}
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="主导因素" value={factor === 'latitude' ? '纬度' : factor === 'sea' ? '海陆' : '地形'} tone="red" />
              {factor === 'terrain' ? (
                <Readout label="迎风坡雨量" value={windwardRain} unit="mm" tone="blue" />
              ) : factor === 'sea' ? (
                <Readout label="沿海降水" value={coastalRain} unit="mm" tone="blue" />
              ) : (
                <Readout label="探针年均温" value={probeTemp.toFixed(1)} unit="℃" tone="blue" />
              )}
              <Readout label="当前气候" value={selectedZone.zh} tone="green" />
            </div>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <ControlSection title="给民居找气候" note="点卡片或地图上的标签">
              <PresetPills
                items={HOUSES.map((house) => ({ key: house.key, label: house.zh }))}
                active={houseKey}
                onSelect={chooseHouse}
              />
              <ToggleSwitch checked={showLabels} onChange={setShowLabels} label="显示地图气候标签" />
              <div className="zn-mystery">
                <b>神秘地点</b>
                <p>{mysteryItem.clue}</p>
                {mysteryOpen ? <small>答案：{mysteryZone.zh}（{mysteryZone.place}）</small> : null}
                <div>
                  <button type="button" onClick={() => setMysteryOpen((value) => !value)}>
                    {mysteryOpen ? '收起答案' : '看答案'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMystery((value) => value + 1);
                      setMysteryOpen(false);
                    }}
                  >
                    换一题
                  </button>
                </div>
              </div>
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="民居" value={HOUSES.find((item) => item.key === houseKey)?.zh ?? selectedZone.houseZh} tone="red" />
              <Readout label="对应气候" value={selectedZone.zh} tone="green" />
              <Readout label="年降水" value={selectedZone.p.reduce((sum, value) => sum + value, 0)} unit="mm" tone="blue" />
            </div>
          </>
        ) : null}

        <LessonPoints page={page} step={step} />
        <LessonThink page={page} note={hint || '判断气候时，先看气温定“带”，再看降水定“型”，最后用一个代表地点验证。'} />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return <LessonBook runtime={runtime} stage={stage} notes={notes} onTogglePlay={() => engine.togglePlay?.()} />;
}
