/**
 * 八年级下册（8b）C 组 4 课专用 2D 数据（不依赖 Three.js）：
 * - `/tarim` 塔里木盆地：环山、沙漠、绿洲、塔里木河、融水月份、沙漠公路、西气东输；
 * - `/plateau` 青藏高原：世界屋脊地形、三江源头、青藏铁路、拉萨河谷一日、光伏羊、青稞上限；
 * - `/sanjiang` 三江源：中华水塔、宽谷沼泽剖面、黄河源头考察、国家公园与生态移民；
 * - `/chinaworld` 中国在世界中：发展成就时间轴、深圳 / 塞罕坝、北斗 / 远洋 / 维和 / 中欧班列。
 *
 * 坐标、字段取值范围与默认值与 `src/scenes3d/8b/{tarim,plateau,sanjiang,chinaworld}.ts`
 * 的 3D 场景保持一致（sectionLon / month / gasLine / hourOfDay / fieldElevation /
 * railProgress / solarTilt / meltRate / cutActive / expeditionYear / parkZone /
 * timelineYear / shenzhenYear / saihanbaYear / globeLayer / sceneMode）。
 *
 * 只读复用 `src/data/geo/chinaBase.ts`（噪声、国界轮廓），不修改任何既有数据文件。
 */
import { CHINA_MAIN, fbm, isInChina, valueNoise, type LonLat } from './chinaBase';

export type { LonLat };

// ───────────────────────── 通用小工具 ─────────────────────────
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, v: number): number => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 线性插值序列取值（year 升序） */
export function seriesAt<T extends { readonly year: number }>(
  series: readonly T[],
  year: number,
  pick: (row: T) => number,
): number {
  if (series.length === 0) return 0;
  const first = series[0];
  const last = series[series.length - 1];
  if (year <= first.year) return pick(first);
  if (year >= last.year) return pick(last);
  for (let i = 0; i < series.length - 1; i += 1) {
    const a = series[i];
    const b = series[i + 1];
    if (year >= a.year && year <= b.year) {
      const t = b.year === a.year ? 0 : (year - a.year) / (b.year - a.year);
      return lerp(pick(a), pick(b), t);
    }
  }
  return pick(last);
}

// ═════════════════════════ 塔里木盆地（/tarim） ═════════════════════════
export interface BoxBounds {
  readonly lon0: number;
  readonly lon1: number;
  readonly lat0: number;
  readonly lat1: number;
}

export const TARIM_BOUNDS: BoxBounds = { lon0: 73.4, lon1: 93.6, lat0: 35.2, lat1: 44.2 };

/** 环盆地的山脉（示意走向） */
export const TARIM_RANGES: readonly {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly path: readonly LonLat[];
  readonly labelAt: LonLat;
}[] = [
  {
    id: 'tianshan',
    name: '天山山脉',
    color: '#8a7a66',
    path: [
      [74.4, 41.4],
      [77, 42.2],
      [80, 42.7],
      [83, 43],
      [86, 43.4],
      [89, 43.6],
      [92.6, 43.2],
    ],
    labelAt: [84.6, 43.75],
  },
  {
    id: 'kunlun',
    name: '昆仑山脉',
    color: '#8a7a66',
    path: [
      [75.6, 36.9],
      [78, 36.3],
      [80.5, 36],
      [83, 36.2],
      [86, 36.6],
      [88.6, 37.2],
    ],
    labelAt: [81.4, 35.75],
  },
  {
    id: 'altun',
    name: '阿尔金山',
    color: '#9a8a72',
    path: [
      [88.6, 37.4],
      [90.4, 38.4],
      [92.6, 39.4],
    ],
    labelAt: [91.4, 38.2],
  },
  {
    id: 'pamir',
    name: '帕米尔高原',
    color: '#a09078',
    path: [
      [74.9, 39.9],
      [74.3, 38.6],
      [74.9, 37.3],
    ],
    labelAt: [75.1, 38.7],
  },
];

/** 塔克拉玛干沙漠（我国最大的沙漠，示意轮廓） */
export const TAKLAMAKAN: readonly LonLat[] = [
  [77.2, 39.4],
  [78.6, 40.1],
  [80.4, 40.4],
  [82.4, 40.5],
  [84.4, 40.4],
  [86.2, 40.1],
  [87.6, 39.5],
  [88.2, 38.8],
  [87.6, 38.1],
  [86, 37.6],
  [84, 37.4],
  [82, 37.4],
  [80, 37.6],
  [78.4, 38.1],
  [77.4, 38.7],
];

/** 山麓绿洲与环盆地城镇（前 5 个与 3D 场景 OASES 完全一致） */
export const TARIM_OASES: readonly {
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly note: string;
}[] = [
  { name: '库尔勒', lon: 86.1, lat: 41.7, note: '南疆铁路枢纽，天山南麓绿洲' },
  { name: '阿克苏', lon: 80.2, lat: 41.2, note: '塔里木河上游，棉花与果业' },
  { name: '喀什', lon: 75.9, lat: 39.5, note: '帕米尔高原脚下的绿洲' },
  { name: '和田', lon: 79.9, lat: 37.1, note: '昆仑山北麓，玉石与地毯' },
  { name: '若羌', lon: 88.2, lat: 39.0, note: '沙漠公路南端，红枣与钾盐' },
  { name: '库车', lon: 82.9, lat: 41.7, note: '天山南麓油气基地' },
  { name: '民丰', lon: 82.7, lat: 37.1, note: '沙漠公路沿线绿洲' },
];

/** 塔里木河（我国最长的内流河，示意走向） */
export const TARIM_RIVER: readonly LonLat[] = [
  [76.2, 40.4],
  [78, 40.8],
  [80, 41],
  [82, 40.9],
  [84, 41],
  [86, 40.9],
  [87.4, 40.6],
  [88.2, 39.8],
];

/** 南疆铁路（库尔勒—喀什） */
export const TARIM_RAILWAY: readonly LonLat[] = [
  [86.1, 41.7],
  [84.5, 41.8],
  [82.9, 41.7],
  [81.5, 41.3],
  [80.2, 41.2],
  [78, 40.5],
  [75.9, 39.5],
];

/** 沙漠公路（与 3D 场景 roadPath 一致） */
export const DESERT_ROAD_PATH: readonly LonLat[] = [
  [86, 41.8],
  [84.5, 40.5],
  [83, 39.8],
  [82, 39.2],
  [81, 38.8],
];

/** 融水系数：与 3D `meltFactor(month)` 同一公式 */
export function tarimMeltFactor(month: number): number {
  const m = clamp(Math.round(month), 1, 12);
  if (m <= 3 || m >= 11) return 0.08;
  if (m >= 5 && m <= 9) return 1;
  return smoothstep(3, 5, m) * (1 - smoothstep(9, 11, m));
}

export const TARIM_MONTH_NAMES = [
  '1月',
  '2月',
  '3月',
  '4月',
  '5月',
  '6月',
  '7月',
  '8月',
  '9月',
  '10月',
  '11月',
  '12月',
] as const;

/** 示意海拔（米）：盆地底部约 1000—1300 m，天山、昆仑山 4000 m 以上 */
export function tarimElevM(lon: number, lat: number): number {
  const tianshan =
    Math.exp(-(((lat - 42.9) / 1.15) ** 2)) * smoothstep(73.4, 76.5, lon) * (1 - smoothstep(92, 94, lon)) * 3300;
  const kunlun =
    Math.exp(-(((lat - 36.1) / 1.2) ** 2)) * smoothstep(73.4, 76, lon) * (1 - smoothstep(89.5, 92.5, lon)) * 3900;
  const altun = Math.exp(-(((lon - 90.3) / 2.2) ** 2 + ((lat - 38.6) / 1.1) ** 2)) * 2400;
  const pamir = Math.exp(-(((lon - 74.3) / 1.8) ** 2 + ((lat - 38.6) / 2.0) ** 2)) * 2800;
  const floor = -260 * Math.exp(-(((lon - 82.5) / 6.5) ** 2 + ((lat - 39.2) / 1.9) ** 2));
  const base = 1250 + (fbm(lon * 0.6 + 3.1, lat * 0.6 + 1.7) - 0.45) * 260;
  return Math.max(600, base + tianshan + kunlun + altun + pamir + floor);
}

export type TarimZone = 'tianshan' | 'fan' | 'oasis' | 'desert' | 'kunlun';

export interface TarimSectionPoint {
  readonly lat: number;
  readonly elev: number;
  readonly zone: TarimZone;
}

/** 沿经线由北向南的剖面（天山 → 冲积扇 → 绿洲 → 沙漠 → 昆仑山） */
export function tarimSectionProfile(lon: number, step = 0.2): TarimSectionPoint[] {
  const pts: TarimSectionPoint[] = [];
  for (let lat = 44; lat >= 35.4; lat -= step) {
    const elev = tarimElevM(lon, lat);
    let zone: TarimZone = 'desert';
    if (lat >= 42.1) zone = 'tianshan';
    else if (lat <= 37.2) zone = 'kunlun';
    else if (elev > 1700) zone = 'fan';
    else if (elev > 1320) zone = 'oasis';
    pts.push({ lat, elev, zone });
  }
  return pts;
}

export const TARIM_ZONE_INFO: Record<TarimZone, { readonly name: string; readonly color: string; readonly note: string }> = {
  tianshan: { name: '天山', color: '#b9a58c', note: '北侧高山，冰雪融水是盆地的水源' },
  fan: { name: '冲积扇', color: '#cdb894', note: '出山口流水堆积，绿洲的“地基”' },
  oasis: { name: '山麓绿洲', color: '#6f9a55', note: '冰雪融水与山地降水灌溉出的片片绿色' },
  desert: { name: '沙漠 / 戈壁', color: '#e0c183', note: '塔克拉玛干沙漠，深居内陆降水极少' },
  kunlun: { name: '昆仑山', color: '#a89880', note: '南侧高山，阻挡印度洋暖湿气流' },
};

export const TARIM_FACTS: readonly { readonly label: string; readonly value: string; readonly note: string }[] = [
  { label: '盆地面积', value: '约 53 万 km²', note: '我国面积最大的盆地' },
  { label: '沙漠面积', value: '约 33 万 km²', note: '塔克拉玛干，我国最大的沙漠' },
  { label: '年降水量', value: '多在 50 mm 以下', note: '深居内陆、高山环抱，水汽进不来' },
  { label: '油气资源', value: '最大的内陆含油气盆地', note: '天然气经西气东输送到东部' },
];

export const TARIM_DRY_REASONS: readonly { readonly title: string; readonly text: string }[] = [
  { title: '深居内陆', text: '距海遥远，海洋湿润气流难以到达。' },
  { title: '高山环抱', text: '天山、昆仑山、阿尔金山、帕米尔高原四面合围，水汽被挡在山外。' },
  { title: '蒸发强烈', text: '晴天多、日照强，蒸发量远大于降水量。' },
];

export const TARIM_WATER_SOURCE = [
  { name: '山地降水', color: '#5f9ad0', share: 35 },
  { name: '冰雪融水', color: '#8fc7e8', share: 65 },
] as const;

/** 沙漠公路固沙三步（书页内原理示意） */
export const DESERT_ROAD_STAGES: readonly {
  readonly step: number;
  readonly name: string;
  readonly text: string;
  readonly sandMove: number;
}[] = [
  { step: 0, name: '流动沙丘', text: '沙丘随风移动，公路会被流沙掩埋。', sandMove: 100 },
  { step: 1, name: '草方格固沙', text: '用麦草、芦苇扎成 1 m 见方的方格，增大地面粗糙度、降低风速，沙子被固定在格内。', sandMove: 35 },
  { step: 2, name: '防护林带', text: '公路两侧种红柳、梭梭等耐旱灌木，形成防风固沙林带，公路才能常年通车。', sandMove: 8 },
];

export const GRASS_GRID_FACTS: readonly string[] = [
  '草方格一般 1 米见方，格内沙子不再随风移动。',
  '方格截留雨雪水，格内可长出沙生植物。',
  '防护林带 + 草方格，是干旱区保护公路、铁路和管线的常用办法。',
];

/** 西气东输（与 3D 场景 GAS_LINE1 / GAS_LINE2 坐标一致） */
export const GAS_LINE_1: readonly LonLat[] = [
  [87.6, 43.8],
  [92, 42],
  [98, 40],
  [104, 38],
  [108.9, 34.3],
  [112, 35],
  [116.4, 39.9],
  [120, 31.5],
  [121.5, 31.2],
];

export const GAS_LINE_2: readonly LonLat[] = [
  [90, 39],
  [95, 37],
  [102, 34],
  [108, 33],
  [113, 30],
  [118, 28],
  [121, 31],
];

export const GAS_LINES: readonly {
  readonly key: '1' | '2';
  readonly name: string;
  readonly color: string;
  readonly path: readonly LonLat[];
  readonly from: string;
  readonly to: string;
  readonly note: string;
}[] = [
  {
    key: '1',
    name: '西气东输一线',
    color: '#ff8c42',
    path: GAS_LINE_1,
    from: '轮南（塔里木）',
    to: '上海',
    note: '西起新疆轮南，东至上海，全长约 4000 千米。',
  },
  {
    key: '2',
    name: '西气东输二线',
    color: '#ffb347',
    path: GAS_LINE_2,
    from: '新疆',
    to: '东南沿海',
    note: '西起新疆霍尔果斯，进口中亚天然气，东到广州（线路为示意）。',
  },
];

export const GAS_LINE_KEYS = ['1', '2', 'both'] as const;
export type GasLineKey = (typeof GAS_LINE_KEYS)[number];

export const PIPELINE_ECO: readonly { readonly title: string; readonly text: string }[] = [
  { title: '草方格固沙', text: '管线两侧和伴行道路用草方格、防护林带固定流沙。' },
  { title: '植被恢复', text: '施工后回填表土、恢复梭梭和红柳等原生植被。' },
  { title: '野生动物通道', text: '在保护区留出通道，减少对野生动物迁徙的阻隔。' },
  { title: '清洁能源', text: '天然气替代煤炭，减少东部地区大气污染和二氧化碳排放。' },
];

export const TARIM_MODE_KEYS = ['basin', 'desertRoad', 'pipeline'] as const;
export type TarimMode = (typeof TARIM_MODE_KEYS)[number];

// ═════════════════════════ 青藏高原（/plateau） ═════════════════════════
export const PLATEAU_BOUNDS: BoxBounds = { lon0: 78, lon1: 103.5, lat0: 26.5, lat1: 39.6 };

export const PLATEAU_RANGES: readonly {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly path: readonly LonLat[];
  readonly labelAt: LonLat;
}[] = [
  {
    id: 'himalaya',
    name: '喜马拉雅山脉',
    color: '#7f6f8f',
    path: [
      [78.6, 31.2],
      [81, 30.2],
      [83.5, 29.2],
      [86.9, 28.1],
      [90, 27.9],
      [93.5, 28.2],
      [96.5, 28.6],
    ],
    labelAt: [84.6, 28.4],
  },
  {
    id: 'kunlun',
    name: '昆仑山脉',
    color: '#8a7a66',
    path: [
      [78.5, 36.2],
      [82, 36],
      [86, 36.1],
      [90, 36.3],
      [94, 36],
      [97, 35.6],
    ],
    labelAt: [88.4, 36.75],
  },
  {
    id: 'qilian',
    name: '祁连山脉',
    color: '#8a7a66',
    path: [
      [94.5, 39.2],
      [97, 38.8],
      [99.5, 38.2],
      [102, 37.4],
    ],
    labelAt: [98.4, 39.1],
  },
  {
    id: 'hengduan',
    name: '横断山脉',
    color: '#6f8a5f',
    path: [
      [97.5, 31.5],
      [98.6, 29.8],
      [99.6, 28.2],
      [100.4, 26.8],
    ],
    labelAt: [100.6, 28.4],
  },
  {
    id: 'nyenchen',
    name: '念青唐古拉山',
    color: '#8a84a0',
    path: [
      [88.5, 30.9],
      [91, 30.4],
      [93.5, 30.2],
    ],
    labelAt: [91.4, 30.9],
  },
];

export const PLATEAU_PEAKS: readonly {
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly height: number;
  readonly note: string;
}[] = [
  { name: '珠穆朗玛峰', lon: 86.92, lat: 27.99, height: 8848.86, note: '世界最高峰，喜马拉雅山脉主峰' },
  { name: '乔戈里峰', lon: 76.51, lat: 35.88, height: 8611, note: '喀喇昆仑山脉主峰，世界第二高峰' },
  { name: '念青唐古拉峰', lon: 90.5, lat: 30.4, height: 7162, note: '拉萨北侧的高山' },
];

/** 大江之源（与 3D 场景 SOURCES 一致） */
export const PLATEAU_SOURCES: readonly {
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly river: string;
  readonly note: string;
}[] = [
  { name: '沱沱河', lon: 92.4, lat: 34.6, river: '长江', note: '长江正源' },
  { name: '澜沧江源', lon: 94.5, lat: 33.5, river: '澜沧江', note: '澜沧江发源地' },
  { name: '雅江', lon: 95.2, lat: 29.8, river: '雅鲁藏布江', note: '世界上海拔最高的大河之一' },
];

/** 3D 场景的铁路线（与 `RAIL_PATH` 一致，用于 railProgress 联动） */
export const PLATEAU_RAIL_PATH: readonly LonLat[] = [
  [94, 36],
  [96, 35],
  [98, 34],
  [100, 33],
  [101.5, 32],
  [103, 31.5],
  [104.5, 31],
  [106, 30.5],
  [108, 30.2],
  [110.5, 30],
  [112, 30],
  [114, 30.5],
  [116, 31],
  [118.8, 32],
  [121.5, 31.2],
];

/** 青藏铁路（西宁—格尔木—拉萨） */
export const QINGHAI_TIBET_RAIL: readonly LonLat[] = [
  [101.8, 36.6],
  [99.5, 36.9],
  [97.4, 37.3],
  [95.8, 37],
  [94.9, 36.4],
  [93.3, 35.3],
  [92.1, 34.2],
  [91.1, 31.6],
  [90.6, 30.3],
  [91.1, 29.7],
];

export const RAIL_STATIONS: readonly { readonly name: string; readonly lon: number; readonly lat: number; readonly elev: number }[] = [
  { name: '西宁', lon: 101.8, lat: 36.6, elev: 2260 },
  { name: '格尔木', lon: 94.9, lat: 36.4, elev: 2829 },
  { name: '拉萨', lon: 91.1, lat: 29.7, elev: 3650 },
];

export const RAIL_FACTS: readonly { readonly title: string; readonly text: string }[] = [
  { title: '以桥代路', text: '在多年冻土和野生动物迁徙通道上用桥梁代替路基，减少对冻土的扰动。' },
  { title: '最高点', text: '唐古拉车站海拔 5072 米，是世界上海拔最高的火车站。' },
  { title: '世界屋脊上的天路', text: '青藏铁路结束了西藏不通火车的历史。' },
];

/** 示意海拔（米）：高原面 4000 m 以上，柴达木盆地与雅鲁藏布江谷地较低 */
export function plateauElevM(lon: number, lat: number): number {
  const core = smoothstep(79, 84, lon) * (1 - smoothstep(99, 103, lon)) * smoothstep(27.5, 30, lat) * (1 - smoothstep(36.5, 39.5, lat));
  const himalaya = Math.exp(-(((lat - 28.1) / 0.9) ** 2)) * smoothstep(78, 82, lon) * (1 - smoothstep(95, 98, lon)) * 2200;
  const kunlun = Math.exp(-(((lat - 36.2) / 1.1) ** 2)) * smoothstep(78, 82, lon) * (1 - smoothstep(96, 99, lon)) * 1500;
  const qilian = Math.exp(-(((lat - 38.6) / 0.9) ** 2)) * smoothstep(93, 95, lon) * (1 - smoothstep(102, 104, lon)) * 1600;
  const qaidam = -1500 * Math.exp(-(((lon - 95.5) / 2.6) ** 2 + ((lat - 37.3) / 1.1) ** 2));
  const yarlung = -900 * Math.exp(-(((lon - 91.5) / 4.2) ** 2 + ((lat - 29.3) / 0.55) ** 2));
  const hengduan = -1800 * Math.exp(-(((lon - 99.5) / 1.6) ** 2 + ((lat - 28.5) / 2.4) ** 2));
  const base = 4250 + (fbm(lon * 0.5 + 1.3, lat * 0.5 + 4.2) - 0.45) * 520;
  return Math.max(900, 1500 + core * (base - 1500) + himalaya + kunlun + qilian + qaidam + yarlung + hengduan);
}

export const LHASA = { name: '拉萨', lon: 91.1, lat: 29.7, elev: 3650 } as const;

/** 拉萨河谷 24 小时气温（℃）· “一日见四季”示意曲线 */
export const LHASA_HOURLY_TEMP: readonly number[] = [
  -2, -3, -3.5, -4, -4, -3.5, -2, 1, 4, 7, 9.5, 11.5, 13, 14, 14.5, 14, 12.5, 10, 7, 5, 3.5, 2, 0.5, -1,
];

export function lhasaTempAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const i = Math.floor(h);
  const j = (i + 1) % 24;
  return lerp(LHASA_HOURLY_TEMP[i], LHASA_HOURLY_TEMP[j], h - i);
}

/** 太阳高度角（度）：拉萨（29.7°N），取太阳直射 10°N 的典型日 */
export function lhasaSunAlt(hour: number): number {
  const lat = 29.7 * (Math.PI / 180);
  const dec = 10 * (Math.PI / 180);
  const ha = ((hour - 12) / 12) * Math.PI;
  const sin = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
  return (Math.asin(clamp(sin, -1, 1)) * 180) / Math.PI;
}

/** 藏袍穿脱规则：气温越高，脱得越多 */
export function robeState(tempC: number): { readonly key: 'shirt' | 'robe' | 'tight'; readonly name: string; readonly text: string } {
  if (tempC >= 12) return { key: 'shirt', name: '只穿衬衣', text: '中午气温升到 12℃ 以上，把藏袍脱到腰间或只穿一只袖子。' };
  if (tempC >= 4) return { key: 'robe', name: '穿藏袍', text: '气温 4—12℃，穿好藏袍、系紧腰带。' };
  return { key: 'tight', name: '裹紧藏袍', text: '清晨和夜间气温很低，裹紧藏袍、戴上帽子保暖。' };
}

export const PLATEAU_CLIMATE_FACTS: readonly { readonly label: string; readonly value: string; readonly note: string }[] = [
  { label: '平均海拔', value: '4000 m 以上', note: '世界屋脊，空气稀薄' },
  { label: '太阳辐射', value: '全国最强', note: '海拔高、空气稀薄、日照时间长' },
  { label: '气温', value: '低 · 日较差大', note: '“一年无四季，一日见四季”' },
  { label: '降水', value: '东南多、西北少', note: '高原东南部受季风影响' },
];

export const BARLEY_RANGE = { min: 3000, max: 4600, def: 3600, safeMax: 3800 } as const;

/** 青稞模型：与 3D 场景 `freeze = clamp((elev - 3800) / 800, 0, 1)` 同一公式 */
export function barleyModel(elev: number): {
  readonly accumTemp: number;
  readonly frostPct: number;
  readonly survivalPct: number;
  readonly yieldKg: number;
} {
  const frost = clamp((elev - BARLEY_RANGE.safeMax) / 800, 0, 1);
  const accumTemp = Math.round(Math.max(0, 2600 - (elev - 3000) * 0.95));
  const survivalPct = Math.round((1 - frost) * 100);
  const yieldKg = Math.round(280 * (1 - frost) * clamp(accumTemp / 2400, 0, 1));
  return { accumTemp, frostPct: Math.round(frost * 100), survivalPct, yieldKg };
}

export const BARLEY_FACTS: readonly { readonly title: string; readonly text: string }[] = [
  { title: '河谷农业', text: '雅鲁藏布江谷地、湟水谷地海拔较低、热量较足，是青稞和小麦的主要产区。' },
  { title: '青稞', text: '耐高寒、生长期短，是青藏地区最主要的粮食作物。' },
  { title: '为什么种不活', text: '海拔升高，气温降低、积温不足、冻害加重，青稞无法成熟。' },
];

export const PASTORAL_ANIMALS: readonly {
  readonly name: string;
  readonly color: string;
  readonly alt: string;
  readonly note: string;
}[] = [
  { name: '牦牛', color: '#6b5a48', alt: '高寒牧区', note: '毛长皮厚、耐高寒，被称为“高原之舟”' },
  { name: '藏绵羊', color: '#efe6d6', alt: '高寒牧区', note: '耐粗饲，羊毛是重要畜产品' },
  { name: '藏山羊', color: '#c9b79a', alt: '高寒牧区', note: '适应高海拔陡坡放牧' },
];

export const SOLAR_FARM = { lat: 30, defTilt: 28, minTilt: 5, maxTilt: 60 } as const;

/** 光伏板相对发电量（%）：倾角越接近当地纬度越好 */
export function solarPowerAt(tilt: number, lat: number = SOLAR_FARM.lat): number {
  const diff = Math.abs(tilt - lat) * (Math.PI / 180);
  return Math.round(100 * Math.cos(diff));
}

export const SOLAR_FACTS: readonly { readonly title: string; readonly text: string }[] = [
  { title: '光伏羊', text: '在光伏板下放羊：板下遮阴保水，羊吃草、羊粪肥田，一举两得。' },
  { title: '清洁能源', text: '青藏高原太阳能丰富，光伏电站把阳光变成电，送到远处的城镇。' },
  { title: '倾角', text: '光伏板倾角接近当地纬度时，全年接收的太阳辐射最多。' },
];

export const PLATEAU_MODE_KEYS = ['plateauMap', 'lhasaDay', 'villageSolar'] as const;
export type PlateauMode = (typeof PLATEAU_MODE_KEYS)[number];

// ═════════════════════════ 三江源（/sanjiang） ═════════════════════════
export const SANJIANG_BOUNDS: BoxBounds = { lon0: 89.6, lon1: 101, lat0: 31.3, lat1: 37.6 };

/** 三江源国家公园三个园区（与 3D 场景 PARKS 一致） */
export const SANJIANG_PARKS: readonly {
  readonly key: 'yangtze' | 'yellow' | 'lancang';
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly note: string;
}[] = [
  { key: 'yangtze', name: '长江源园区', lon: 94.2, lat: 34.8, note: '长江源区，冰雪融水补给长江' },
  { key: 'yellow', name: '黄河源园区', lon: 96.5, lat: 35.2, note: '黄河源区，扎陵湖、鄂陵湖' },
  { key: 'lancang', name: '澜沧江源园区', lon: 95.8, lat: 33.2, note: '澜沧江源区，国际河流源头' },
];

export const SANJIANG_PARK_KEYS = ['all', 'yangtze', 'yellow', 'lancang'] as const;
export type SanjiangParkKey = (typeof SANJIANG_PARK_KEYS)[number];

/** 三条江河（与 3D 场景 rivers 一致） */
export const SANJIANG_RIVERS: readonly {
  readonly name: string;
  readonly color: string;
  readonly path: readonly LonLat[];
  readonly labelAt: LonLat;
}[] = [
  {
    name: '长江',
    color: '#3a8fd8',
    path: [
      [92.4, 34.6],
      [94, 33.5],
      [96, 32],
      [98, 31],
    ],
    labelAt: [95.4, 32.4],
  },
  {
    name: '黄河',
    color: '#d4a84a',
    path: [
      [96.5, 35.2],
      [97, 34],
      [98.5, 33],
    ],
    labelAt: [98.2, 33.4],
  },
  {
    name: '澜沧江',
    color: '#4ab0a0',
    path: [
      [94.5, 33.5],
      [95.5, 32.5],
      [97, 31.5],
    ],
    labelAt: [96.2, 31.9],
  },
];

export const SANJIANG_SOURCES: readonly {
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly river: string;
}[] = [
  { name: '沱沱河', lon: 92.4, lat: 34.6, river: '长江' },
  { name: '约古宗列曲', lon: 94.8, lat: 35.5, river: '黄河' },
  { name: '卡日曲', lon: 96.2, lat: 34.9, river: '黄河' },
  { name: '澜沧江源', lon: 94.5, lat: 33.5, river: '澜沧江' },
];

export const SANJIANG_LAKES: readonly { readonly name: string; readonly lon: number; readonly lat: number; readonly note: string }[] = [
  { name: '扎陵湖', lon: 97.3, lat: 34.9, note: '黄河源区高原湖泊' },
  { name: '鄂陵湖', lon: 97.7, lat: 34.7, note: '黄河源区高原湖泊' },
];

/** 黄河源头考察（与 3D 场景 EXPEDITIONS 一致） */
export const EXPEDITIONS: readonly {
  readonly year: 1952 | 1978 | 1985;
  readonly label: string;
  readonly lon: number;
  readonly lat: number;
  readonly text: string;
}[] = [
  { year: 1952, label: '约古宗列曲', lon: 94.8, lat: 35.5, text: '1952 年考察认为黄河发源于约古宗列曲。' },
  { year: 1978, label: '卡日曲考察', lon: 96.2, lat: 34.9, text: '1978 年考察提出卡日曲是黄河正源。' },
  { year: 1985, label: '黄河正源认定', lon: 96.5, lat: 35.2, text: '1985 年认定卡日曲为黄河正源（约古宗列曲为南源）。' },
];

export const EXPEDITION_YEARS = [1952, 1978, 1985] as const;
export type ExpeditionYear = (typeof EXPEDITION_YEARS)[number];

/** 中华水塔三层（固体水库 / 蓄水池 / 输水管道） */
export const WATER_TOWER: readonly {
  readonly key: string;
  readonly name: string;
  readonly role: string;
  readonly color: string;
  readonly text: string;
}[] = [
  { key: 'glacier', name: '雪山冰川', role: '固体水库', color: '#dfeaf6', text: '冰川把降水存成冰雪，融化时缓慢补给江河。' },
  { key: 'lake', name: '湖泊沼泽', role: '蓄水池', color: '#6ab0d8', text: '湖泊和沼泽调蓄水量，丰水期蓄、枯水期补。' },
  { key: 'river', name: '三条江河', role: '输水管道', color: '#3a8fd8', text: '长江、黄河、澜沧江把水送到下游和境外。' },
];

/** 三江源供给各江河的水量占比（约数） */
export const RIVER_WATER_SHARE: readonly { readonly river: string; readonly share: number; readonly color: string; readonly note: string }[] = [
  { river: '长江', share: 25, color: '#3a8fd8', note: '长江源区供给长江总水量的约 25%' },
  { river: '黄河', share: 49, color: '#d4a84a', note: '黄河源区供给黄河总水量的约 49%' },
  { river: '澜沧江', share: 15, color: '#4ab0a0', note: '澜沧江源区供给澜沧江总水量的约 15%' },
];

/** 宽谷沼泽块状剖面（与 3D 场景 layerColors / layerHeights 一致） */
export const MARSH_LAYERS: readonly {
  readonly name: string;
  readonly color: string;
  readonly height: number;
  readonly text: string;
}[] = [
  { name: '草甸沼泽', color: '#5a8a48', height: 0.35, text: '表层：高山草甸与沼泽，蓄水、涵养水源。' },
  { name: '冰川补给带', color: '#6a9a88', height: 0.28, text: '季节融化层：冰雪融水向下渗，补给地下水。' },
  { name: '不透水冻土层', color: '#3a5a8a', height: 0.32, text: '多年冻土：像隔水板一样阻止下渗，水只能留在地表。' },
  { name: '基岩', color: '#1a2848', height: 0.4, text: '基岩：冻土之下的岩石层。' },
];

export const MARSH_FACTS: readonly { readonly title: string; readonly text: string }[] = [
  { title: '为什么多沼泽', text: '海拔高、气温低，地下有多年冻土，水渗不下去，在宽谷里积成沼泽。' },
  { title: '宽谷', text: '河谷宽浅、坡度小，水流缓慢，排水不畅。' },
  { title: '固体水库', text: '冰川和积雪是三江源的“固体水库”，夏季融化补给河流。' },
];

export const ECO_ISSUES: readonly { readonly name: string; readonly text: string; readonly color: string }[] = [
  { name: '冰川退缩', text: '气候变暖，雪线上升，冰川面积缩小。', color: '#c0564a' },
  { name: '湖泊萎缩', text: '部分湖泊水位下降、面积缩小。', color: '#c9771a' },
  { name: '草场退化', text: '过度放牧、鼠害使草场沙化、退化。', color: '#a07848' },
  { name: '水土流失', text: '植被破坏后，雨水冲刷带走表土。', color: '#8a5a30' },
];

export const ECO_ACTIONS: readonly { readonly name: string; readonly text: string }[] = [
  { name: '三江源国家公园', text: '2021 年设立，保护长江源、黄河源、澜沧江源三个园区。' },
  { name: '生态移民', text: '把核心区牧民搬迁到新村，减轻草场压力。' },
  { name: '退牧还草', text: '划定禁牧区、草畜平衡区，让草场休养生息。' },
  { name: '湿地保护', text: '保护湖泊、沼泽和野生动物栖息地。' },
];

export const MIGRATION_COMPARE: readonly {
  readonly aspect: string;
  readonly pasture: string;
  readonly village: string;
}[] = [
  { aspect: '住房', pasture: '帐篷，逐水草而居', village: '定居房，温暖结实' },
  { aspect: '生产', pasture: '放牧牦牛、藏绵羊', village: '生态管护、畜牧合作社' },
  { aspect: '生活', pasture: '烧牛粪、点酥油灯', village: '通电通水，屋顶光伏' },
  { aspect: '教育', pasture: '上学路远', village: '就近入学' },
  { aspect: '生态', pasture: '草场压力大', village: '核心区得以休养生息' },
];

export function sanjiangElevM(lon: number, lat: number): number {
  const snow = 900 * Math.exp(-(((lon - 93.5) / 2.2) ** 2 + ((lat - 34.2) / 1.2) ** 2));
  const bayan = 700 * Math.exp(-(((lon - 96.5) / 3.2) ** 2 + ((lat - 34.6) / 0.9) ** 2));
  const valley = -500 * Math.exp(-(((lon - 95) / 2.6) ** 2 + ((lat - 33.6) / 0.7) ** 2));
  const east = smoothstep(96, 101, lon) * -500;
  const base = 4400 + (fbm(lon * 0.55 + 7.1, lat * 0.55 + 2.3) - 0.45) * 460;
  return Math.max(3200, base + snow + bayan + valley + east);
}

export const SANJIANG_MODE_KEYS = ['sanjiangMap', 'marshBlock', 'village'] as const;
export type SanjiangMode = (typeof SANJIANG_MODE_KEYS)[number];

// ═════════════════════════ 中国在世界中（/chinaworld） ═════════════════════════
export const TIMELINE: readonly {
  readonly year: number;
  readonly title: string;
  readonly text: string;
  readonly color: string;
}[] = [
  { year: 1957, title: '“一五”计划完成', text: '我国开始改变工业落后面貌，建立起独立的工业体系。', color: '#b23a38' },
  { year: 1978, title: '改革开放', text: '设立经济特区，深圳从小渔村开始腾飞。', color: '#c9771a' },
  { year: 2001, title: '加入世界贸易组织', text: '中国制造走向世界，货物贸易快速增长。', color: '#c98a2e' },
  { year: 2010, title: '世界第二大经济体', text: '经济总量超过日本，跃居世界第二。', color: '#2b67a3' },
  { year: 2020, title: '脱贫攻坚战全面胜利', text: '现行标准下农村贫困人口全部脱贫。', color: '#3d7a4f' },
  { year: 2021, title: '全面建成小康社会', text: '实现第一个百年奋斗目标。', color: '#2b7471' },
  { year: 2025, title: '高质量发展', text: '科技自立自强、绿色低碳转型持续推进。', color: '#8a4f6e' },
];

export const TIMELINE_RANGE = { min: 1957, max: 2025, def: 2025 } as const;

/** 深圳 1980—2025（GDP 亿元 / 常住人口 万人 / 建成区面积 km²，约数） */
export const SHENZHEN_SERIES: readonly {
  readonly year: number;
  readonly gdp: number;
  readonly pop: number;
  readonly built: number;
}[] = [
  { year: 1980, gdp: 2.7, pop: 33, built: 3 },
  { year: 1990, gdp: 172, pop: 108, built: 69 },
  { year: 2000, gdp: 2187, pop: 432, built: 136 },
  { year: 2010, gdp: 9582, pop: 1036, built: 327 },
  { year: 2020, gdp: 27759, pop: 1756, built: 928 },
  { year: 2025, gdp: 39000, pop: 1790, built: 1010 },
];

export const SHENZHEN_RANGE = { min: 1980, max: 2025, def: 2000 } as const;

/** 塞罕坝 1962—2025（森林覆盖率 %，约数） */
export const SAIHANBA_SERIES: readonly {
  readonly year: number;
  readonly cover: number;
  readonly forestWanMu: number;
  readonly note: string;
}[] = [
  { year: 1962, cover: 7.6, forestWanMu: 8, note: '建场初期：荒漠沙地，风沙逼近北京' },
  { year: 1975, cover: 18, forestWanMu: 22, note: '第一代林场工人开始大规模造林' },
  { year: 1990, cover: 41, forestWanMu: 52, note: '森林逐渐连片' },
  { year: 2005, cover: 66, forestWanMu: 84, note: '林木蓄积量明显增加' },
  { year: 2020, cover: 82, forestWanMu: 115, note: '荒漠变林海，成为京津生态屏障' },
  { year: 2025, cover: 83, forestWanMu: 118, note: '持续抚育森林、守护湿地' },
];

export const SAIHANBA_RANGE = { min: 1962, max: 2025, def: 1962 } as const;

export const GLOBE_LAYERS: readonly {
  readonly key: 'beidou' | 'shipping' | 'peacekeeping';
  readonly name: string;
  readonly color: string;
  readonly text: string;
}[] = [
  { key: 'beidou', name: '北斗卫星', color: '#6ab0ff', text: '我国自主建设的卫星导航系统，为全球用户提供定位、导航和授时服务。' },
  { key: 'shipping', name: '远洋航线', color: '#ff9060', text: '远洋货轮经太平洋、印度洋，把中国的港口和各大洲连在一起。' },
  { key: 'peacekeeping', name: '维和任务区', color: '#3d8a5a', text: '我国是联合国安理会常任理事国，积极参与维和行动。' },
];

export const GLOBE_LAYER_KEYS = ['beidou', 'shipping', 'peacekeeping'] as const;
export type GlobeLayerKey = (typeof GLOBE_LAYER_KEYS)[number];

/** 远洋航线（与 3D 场景 SHIPPING 一致） */
export const SHIPPING_ROUTES: readonly (readonly LonLat[])[] = [
  [
    [121.5, 31],
    [130, 20],
    [145, 10],
    [160, 5],
    [-170, 8],
  ],
  [
    [114, 22],
    [118, 8],
    [100, -5],
    [80, -10],
    [45, 12],
  ],
];

/** 中欧班列（与 3D 场景 TRAIN_EURASIA 一致） */
export const TRAIN_EURASIA: readonly LonLat[] = [
  [116.4, 39.9],
  [105, 43],
  [87, 45],
  [60, 50],
  [40, 52],
  [20, 50],
  [10, 48],
];

export const PEACE_ZONES: readonly { readonly name: string; readonly lon: number; readonly lat: number }[] = [
  { name: '维和任务区', lon: 32, lat: 4 },
  { name: '黎以', lon: 35.5, lat: 33.8 },
  { name: '马里', lon: -3, lat: 17 },
];

/** 北斗三组轨道（与 3D 场景 BEIDOU_ORBITS 一致） */
export const BEIDOU_ORBITS: readonly { readonly inc: number; readonly raan: number; readonly count: number }[] = [
  { inc: 0.12, raan: 0.4, count: 8 },
  { inc: 0.55, raan: 1.2, count: 6 },
  { inc: -0.08, raan: 2.1, count: 5 },
];

export const ACHIEVEMENTS: readonly { readonly title: string; readonly text: string }[] = [
  { title: '世界第二大经济体', text: '经济总量稳居世界第二。' },
  { title: '第一工业制造大国', text: '制造业增加值连续多年居世界第一。' },
  { title: '第一货物贸易大国', text: '货物贸易进出口总额居世界首位。' },
  { title: '第一外汇储备大国', text: '外汇储备规模居世界前列。' },
];

export const CHALLENGES: readonly { readonly name: string; readonly text: string }[] = [
  { name: '区域发展不平衡', text: '东中西部发展差距仍然存在，需要区域协调发展战略。' },
  { name: '人口老龄化', text: '人口年龄结构变化，养老与医疗保障压力增大。' },
  { name: '生态环境压力', text: '资源环境约束趋紧，要走绿色低碳发展道路。' },
  { name: '粮食与能源安全', text: '保障粮食、能源和重要产业链供应链安全。' },
];

export const CONTRIBUTIONS: readonly { readonly name: string; readonly text: string }[] = [
  { name: '联合国安理会常任理事国', text: '积极参与全球治理，贡献中国智慧、中国方案、中国力量。' },
  { name: '《巴黎协定》', text: '推动全球应对气候变化，承诺碳达峰、碳中和。' },
  { name: '“一带一路”', text: '与沿线国家共商共建共享，促进互联互通。' },
  { name: '中欧班列', text: '穿过亚欧大陆，往返于中国和欧洲之间。' },
  { name: '维和行动', text: '派出维和人员，参与联合国维和任务。' },
];

export const REGION_COORD: readonly { readonly name: string; readonly text: string; readonly color: string }[] = [
  { name: '区域协调', text: '京津冀协同发展、长江经济带、粤港澳大湾区、西部大开发、东北振兴。', color: '#2b67a3' },
  { name: '海洋权益', text: '维护国家海洋权益，建设海洋强国。', color: '#3a8fd8' },
  { name: '双碳目标', text: '2030 年前碳达峰、2060 年前碳中和。', color: '#3d7a4f' },
];

/** 三大课堂交流活动（步骤 4） */
export const CLASS_ACTIVITIES: readonly {
  readonly title: string;
  readonly ask: string;
  readonly how: string;
}[] = [
  {
    title: '活动一 · 说说发展成就',
    ask: '从“一五”计划到今天，我国取得了哪些举世瞩目的成就？',
    how: '按时间轴说一说，再选一个你身边的变化举例。',
  },
  {
    title: '活动二 · 找出差距与挑战',
    ask: '我国发展还面临哪些挑战？',
    how: '从区域差距、人口、资源环境三方面各举一例。',
  },
  {
    title: '活动三 · 中国力量',
    ask: '我国为世界发展贡献了哪些中国智慧、中国方案？',
    how: '结合北斗、远洋航线、中欧班列和维和任务区说一说。',
  },
];

export const CHINAWORLD_MODE_KEYS = ['earth', 'shenzhen', 'saihanba'] as const;
export type ChinaworldMode = (typeof CHINAWORLD_MODE_KEYS)[number];

// ───────────────────────── 供 2D 舞台复用的底图数据 ─────────────────────────
export { CHINA_MAIN, isInChina, valueNoise };
