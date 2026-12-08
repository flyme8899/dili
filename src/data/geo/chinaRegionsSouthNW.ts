/**
 * 八年级下册 B 组（south / delta / hkmacao / taiwan / northwest）专用中国地理数据。
 *
 * - 不依赖 Three.js，纯数据 + 纯函数，可被 2D 书页与测验直接引用；
 * - 与 `src/scenes3d/8b/{south,delta,hkmacao,taiwan,northwest}.ts` 的状态字段口径完全一致
 *   （地名 key、坐标、取值范围、默认值的同源定义都写在本文件里）；
 * - 海岸线 / 岛礁 / 河网为教学示意（不按比例），坐标为近似经纬度。
 *
 * 只读复用 `chinaBase.ts`（点面判断、省区）与 `chinaClimate.ts`（秦岭—淮河线）。
 */
import { PROVINCES, pointInRing, type LonLat } from './chinaBase';
import { QINLING_HUAIHE } from './chinaClimate';

export type { LonLat };

export interface Bounds {
  readonly lon0: number;
  readonly lon1: number;
  readonly lat0: number;
  readonly lat1: number;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, v: number): number => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const round1 = (v: number): number => Math.round(v * 10) / 10;

export function inBounds(b: Bounds, lon: number, lat: number): boolean {
  return lon >= b.lon0 && lon <= b.lon1 && lat >= b.lat0 && lat <= b.lat1;
}

// ═══════════════════════════════════════════════════════════════
// 一、南方地区（/south）
// ═══════════════════════════════════════════════════════════════

export const SOUTH_BOUNDS: Bounds = { lon0: 101.2, lon1: 123.6, lat0: 19.2, lat1: 34.8 };

/** 南方地区包含的省级行政区（示意，淮河以北部分未细分） */
export const SOUTH_PROV_IDS: readonly string[] = [
  'SC', 'CQ', 'GZ', 'YN', 'HB', 'HN', 'JX', 'AH', 'JS', 'ZJ', 'SH', 'FJ', 'GD', 'GX', 'HI', 'TW', 'HK', 'MO',
];

export const SOUTH_PROVINCES = PROVINCES.filter((p) => SOUTH_PROV_IDS.includes(p.id));

/** 秦岭—淮河线（南方地区北界） */
export const SOUTH_NORTH_LINE: readonly LonLat[] = QINLING_HUAIHE;

/** 800mm 年等降水量线（示意） */
export const ISO_RAIN_800: readonly LonLat[] = [
  [119.5, 33.0],
  [117.5, 32.5],
  [115.0, 31.8],
  [112.5, 30.8],
  [110.0, 29.5],
  [107.5, 28.0],
  [105.5, 26.5],
  [104.0, 25.0],
  [102.5, 24.0],
  [101.0, 23.0],
  [99.5, 22.0],
];

export type SouthLandformKey = 'karst' | 'danxia' | 'hills' | 'basin';

export interface SouthLandform {
  readonly key: SouthLandformKey;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly where: string;
  readonly feature: string;
  readonly note: string;
}

/** 南方四类典型地貌（key / 坐标与 src/scenes3d/8b/south.ts 的 LANDFORMS 完全一致） */
export const SOUTH_LANDFORMS: readonly SouthLandform[] = [
  {
    key: 'karst',
    name: '喀斯特峰林',
    lon: 106.5,
    lat: 25.5,
    where: '云贵高原（贵州、广西）',
    feature: '石灰岩被流水溶蚀，形成峰林、峰丛、溶洞和地下河',
    note: '地形崎岖、多地下暗河；山间小盆地（坝子）是主要耕作区。',
  },
  {
    key: 'danxia',
    name: '丹霞赤壁',
    lon: 114.5,
    lat: 28.2,
    where: '江西、湖南、广东交界',
    feature: '红色砂砾岩经流水切割，形成赤壁丹崖',
    note: '以广东丹霞山命名：顶平、身陡、麓缓。',
  },
  {
    key: 'hills',
    name: '东南丘陵茶园',
    lon: 117.5,
    lat: 27.8,
    where: '长江以南、雪峰山以东',
    feature: '低山丘陵连绵，红壤广布，适宜茶树生长',
    note: '丘陵坡地修梯田种茶；红壤偏酸、肥力低，要增施有机肥。',
  },
  {
    key: 'basin',
    name: '四川盆地',
    lon: 104.5,
    lat: 30.5,
    where: '四川省、重庆市',
    feature: '群山环抱的盆地，紫色土广布，素称“天府之国”',
    note: '盆地北侧山地阻挡冬季风，冬季气温比同纬度长江中下游高。',
  },
];

export const SOUTH_LANDFORM_BY_KEY: ReadonlyMap<SouthLandformKey, SouthLandform> = new Map(
  SOUTH_LANDFORMS.map((item) => [item.key, item] as const),
);

export interface RiverLine {
  readonly id: string;
  readonly name: string;
  readonly pts: readonly LonLat[];
  /** 河道半宽（度） */
  readonly halfWidth: number;
}

export const SOUTH_RIVERS: readonly RiverLine[] = [
  {
    id: 'yangtze',
    name: '长江',
    halfWidth: 0.16,
    pts: [
      [104.6, 28.8],
      [106.5, 29.6],
      [108.4, 30.8],
      [111.3, 30.7],
      [112.2, 30.3],
      [114.3, 30.6],
      [116.0, 29.7],
      [117.0, 30.5],
      [118.4, 31.3],
      [118.8, 32.1],
      [119.45, 32.2],
      [120.3, 31.9],
      [120.9, 32.0],
      [121.6, 31.6],
      [122.6, 31.3],
    ],
  },
  {
    id: 'zhujiang',
    name: '珠江',
    halfWidth: 0.11,
    pts: [
      [106.5, 23.9],
      [108.3, 23.5],
      [110.0, 23.4],
      [112.5, 23.1],
      [113.3, 23.1],
      [113.6, 22.7],
      [113.75, 22.3],
      [113.9, 22.0],
    ],
  },
  {
    id: 'minjiang',
    name: '岷江',
    halfWidth: 0.06,
    pts: [
      [103.6, 32.0],
      [103.8, 30.9],
      [103.9, 30.0],
      [104.6, 28.8],
    ],
  },
  {
    id: 'hanjiang',
    name: '汉江',
    halfWidth: 0.06,
    pts: [
      [107.0, 33.1],
      [110.8, 32.6],
      [112.2, 30.9],
      [114.3, 30.6],
    ],
  },
  {
    id: 'xiangjiang',
    name: '湘江',
    halfWidth: 0.06,
    pts: [
      [111.6, 25.6],
      [112.6, 26.9],
      [112.9, 28.2],
      [112.9, 29.1],
    ],
  },
  {
    id: 'ganjiang',
    name: '赣江',
    halfWidth: 0.06,
    pts: [
      [114.9, 25.8],
      [115.0, 27.0],
      [115.9, 28.6],
      [116.2, 29.1],
    ],
  },
  {
    id: 'minjiang2',
    name: '闽江',
    halfWidth: 0.05,
    pts: [
      [117.5, 26.5],
      [118.2, 26.2],
      [119.0, 26.2],
      [119.7, 26.1],
    ],
  },
];

export const SOUTH_LAKES: readonly { id: string; name: string; lon: number; lat: number; r: number }[] = [
  { id: 'dongting', name: '洞庭湖', lon: 112.9, lat: 29.15, r: 0.42 },
  { id: 'poyang', name: '鄱阳湖', lon: 116.3, lat: 29.1, r: 0.4 },
  { id: 'taihu', name: '太湖', lon: 120.2, lat: 31.2, r: 0.34 },
  { id: 'hongze', name: '洪泽湖', lon: 118.6, lat: 33.3, r: 0.3 },
  { id: 'dianchi', name: '滇池', lon: 102.7, lat: 24.9, r: 0.2 },
];

/** 主要平原（示意标注） */
export const SOUTH_PLAINS: readonly { id: string; name: string; lon: number; lat: number }[] = [
  { id: 'jianghan', name: '江汉平原', lon: 112.6, lat: 30.3 },
  { id: 'dongting', name: '洞庭湖平原', lon: 112.5, lat: 28.8 },
  { id: 'poyang', name: '鄱阳湖平原', lon: 116.3, lat: 28.7 },
  { id: 'sanjiang', name: '长江三角洲', lon: 120.3, lat: 31.6 },
  { id: 'chengdu', name: '成都平原', lon: 104.1, lat: 30.7 },
  { id: 'zhujiang', name: '珠江三角洲', lon: 113.4, lat: 22.9 },
];

/** 红壤（红土地）分布带（示意多边形） */
export const RED_SOIL_BELT: readonly LonLat[] = [
  [106.5, 24.5],
  [110.0, 25.6],
  [113.0, 26.2],
  [116.0, 26.6],
  [118.6, 27.6],
  [119.6, 29.0],
  [118.2, 30.4],
  [115.0, 30.0],
  [112.0, 28.6],
  [108.0, 27.0],
  [106.0, 25.6],
];

export interface SouthClimateCity {
  readonly id: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  /** 多年平均（示意）：1 月气温、7 月气温、年降水量 */
  readonly jan: number;
  readonly jul: number;
  readonly rain: number;
  readonly barrier: string;
}

/** 表 8.1 · 南方代表城市气候与地形对冬季气温的影响（多年平均，示意） */
export const SOUTH_CLIMATE_CITIES: readonly SouthClimateCity[] = [
  { id: 'chengdu', name: '成都', lon: 104.07, lat: 30.67, jan: 5.6, jul: 25.6, rain: 1000, barrier: '四川盆地：北侧秦巴山地阻挡冬季风' },
  { id: 'wuhan', name: '武汉', lon: 114.31, lat: 30.59, jan: 3.7, jul: 29.0, rain: 1260, barrier: '江汉平原：冬季风可长驱南下' },
  { id: 'shanghai', name: '上海', lon: 121.47, lat: 31.23, jan: 4.6, jul: 28.6, rain: 1200, barrier: '长江三角洲：濒临东海，受海洋调节' },
  { id: 'guangzhou', name: '广州', lon: 113.26, lat: 23.13, jan: 13.9, jul: 28.7, rain: 1700, barrier: '纬度低，南岭阻挡冷空气' },
  { id: 'kunming', name: '昆明', lon: 102.71, lat: 25.04, jan: 8.9, jul: 20.5, rain: 1000, barrier: '云贵高原：海拔高，夏季凉爽' },
  { id: 'haikou', name: '海口', lon: 110.32, lat: 20.03, jan: 18.4, jul: 28.7, rain: 1650, barrier: '热带：全年高温，长夏无冬' },
];

export const SOUTH_CLIMATE_NOTE =
  '南方地区以亚热带季风气候为主：夏季高温多雨、冬季温和少雨；北侧山地与盆地地形能阻挡冬季风，使冬季气温高于同纬度的长江中下游。';

export interface DujiangyanPart {
  readonly key: 'yuzui' | 'feisha' | 'baoping';
  readonly name: string;
  readonly role: string;
  readonly detail: string;
}

export const DUJIANGYAN_PARTS: readonly DujiangyanPart[] = [
  {
    key: 'yuzui',
    name: '鱼嘴',
    role: '分水堤 · 四六分水',
    detail: '把岷江分成内江（灌溉）和外江（泄洪）：枯水期约六成水入内江，洪水期约六成水走外江。',
  },
  {
    key: 'feisha',
    name: '飞沙堰',
    role: '溢洪排沙 · 二八排沙',
    detail: '洪水时多余的水和约八成泥沙从飞沙堰溢入外江，减少进入成都平原的泥沙。',
  },
  {
    key: 'baoping',
    name: '宝瓶口',
    role: '引水口 · 控制进水量',
    detail: '人工开凿的狭窄山口，像瓶口一样控制进入成都平原的水量，旱涝都能调节。',
  },
];

/** 都江堰水流强度（与 src/scenes3d/8b/south.ts 的 `month >= 6 && month <= 9 ? 1.1 : 0.85` 一致） */
export function djyFlowStrength(month: number): number {
  return month >= 6 && month <= 9 ? 1.1 : 0.85;
}

/** 都江堰分水 / 排沙比例（示意）：flow 0.85（枯水期）→ 1.1（洪水期），与 3D 沙盘水流强度同口径 */
export function djySplit(flow: number): {
  inner: number;
  outer: number;
  sedimentInner: number;
  sedimentOuter: number;
} {
  const t = clamp((flow - 0.85) / (1.1 - 0.85), 0, 1);
  const inner = Math.round((0.6 - t * 0.2) * 100) / 100;
  const sedimentInner = Math.round((0.2 - t * 0.05) * 100) / 100;
  return {
    inner,
    outer: Math.round((1 - inner) * 100) / 100,
    sedimentInner,
    sedimentOuter: Math.round((1 - sedimentInner) * 100) / 100,
  };
}

export const DUJIANGYAN_FACTS: readonly { readonly label: string; readonly value: string }[] = [
  { label: '修建年代', value: '战国 · 秦昭王时期（约公元前 256 年），李冰父子主持' },
  { label: '灌溉范围', value: '成都平原 1000 多万亩农田，使成都成为“天府之国”' },
  { label: '核心原理', value: '无坝引水：借地势与水势自动分水、排沙、泄洪' },
  { label: '世界遗产', value: '2000 年列入《世界遗产名录》，至今仍在使用' },
];

export type CropKey = 'paddy' | 'fish' | 'tea';

export interface CropTask {
  readonly month: number;
  readonly name: string;
  /** 忙碌程度 1（闲）– 3（最忙） */
  readonly busy: 1 | 2 | 3;
}

/** 鱼米之乡的 12 个月农活日历（示意） */
export const CROP_CALENDAR: readonly {
  readonly key: CropKey;
  readonly name: string;
  readonly color: string;
  readonly tasks: readonly CropTask[];
}[] = [
  {
    key: 'paddy',
    name: '水田',
    color: '#3f7a48',
    tasks: [
      { month: 1, name: '冬闲 · 翻耕备耕', busy: 1 },
      { month: 2, name: '积肥 · 修整田埂', busy: 1 },
      { month: 3, name: '播种育秧', busy: 2 },
      { month: 4, name: '插秧（早稻）', busy: 3 },
      { month: 5, name: '分蘖 · 田间管理', busy: 2 },
      { month: 6, name: '早稻抽穗', busy: 2 },
      { month: 7, name: '早稻收割 · 晚稻插秧', busy: 3 },
      { month: 8, name: '晚稻分蘖', busy: 2 },
      { month: 9, name: '晚稻抽穗扬花', busy: 2 },
      { month: 10, name: '晚稻收割', busy: 3 },
      { month: 11, name: '冬种油菜 · 晒田', busy: 2 },
      { month: 12, name: '冬闲 · 兴修水利', busy: 1 },
    ],
  },
  {
    key: 'fish',
    name: '鱼塘',
    color: '#3a7a88',
    tasks: [
      { month: 1, name: '干塘清淤', busy: 2 },
      { month: 2, name: '准备鱼苗', busy: 1 },
      { month: 3, name: '放养鱼苗', busy: 2 },
      { month: 4, name: '投饵 · 增氧', busy: 2 },
      { month: 5, name: '生长旺季', busy: 2 },
      { month: 6, name: '梅雨防逃 · 增氧', busy: 3 },
      { month: 7, name: '高温增氧 · 换水', busy: 3 },
      { month: 8, name: '轮捕上市', busy: 3 },
      { month: 9, name: '育肥', busy: 2 },
      { month: 10, name: '捕捞上市', busy: 3 },
      { month: 11, name: '越冬管理', busy: 2 },
      { month: 12, name: '干塘 · 上市', busy: 2 },
    ],
  },
  {
    key: 'tea',
    name: '茶园',
    color: '#4f8a3a',
    tasks: [
      { month: 1, name: '茶树越冬', busy: 1 },
      { month: 2, name: '修剪 · 施肥', busy: 2 },
      { month: 3, name: '春茶开采（明前）', busy: 3 },
      { month: 4, name: '春茶盛采', busy: 3 },
      { month: 5, name: '夏茶采摘', busy: 2 },
      { month: 6, name: '梅雨 · 除草', busy: 2 },
      { month: 7, name: '高温 · 遮阴', busy: 1 },
      { month: 8, name: '秋茶采摘', busy: 2 },
      { month: 9, name: '秋茶 · 修剪', busy: 2 },
      { month: 10, name: '施基肥', busy: 2 },
      { month: 11, name: '封园', busy: 1 },
      { month: 12, name: '防冻', busy: 1 },
    ],
  },
];

/** 水田随月份的颜色（与 src/scenes3d/8b/south.ts 的 paddyColor 完全一致） */
export function paddyColor(month: number): string {
  if (month >= 4 && month <= 6) return '#5a9a58';
  if (month >= 7 && month <= 9) return '#3f7a48';
  if (month === 10) return '#8aaa4a';
  return '#6a8a78';
}

export const MONTH_NAMES = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'] as const;

/** 食材与自然环境配对（想一想 / 配对练习） */
export const SOUTH_FOOD_MATCH: readonly {
  readonly id: string;
  readonly food: string;
  readonly env: string;
  readonly why: string;
}[] = [
  { id: 'rice', food: '稻米', env: '水田 · 湿热多雨', why: '南方水热充足，耕地以水田为主，一年两熟到三熟。' },
  { id: 'fish', food: '淡水鱼', env: '河湖众多 · 鱼塘', why: '河湖密布、水域广阔，盛产淡水鱼，是“鱼米之乡”。' },
  { id: 'tea', food: '茶叶', env: '丘陵红壤 · 云雾多', why: '丘陵坡地排水好、红壤偏酸，云雾多，适合茶树生长。' },
  { id: 'rape', food: '油菜', env: '冬闲田 · 温和冬季', why: '冬季温和，油菜可越冬，与水稻轮作。' },
  { id: 'cane', food: '甘蔗', env: '热带 · 高温多雨', why: '海南、两广热量充足，适合甘蔗生长。' },
  { id: 'citrus', food: '柑橘', env: '亚热带丘陵', why: '亚热带季风气候，丘陵山地适合果树种植。' },
];

// ═══════════════════════════════════════════════════════════════
// 二、长江三角洲（/delta）
// ═══════════════════════════════════════════════════════════════

export const DELTA_BOUNDS: Bounds = { lon0: 118.3, lon1: 122.9, lat0: 29.3, lat1: 33.0 };

/** 长三角陆地（示意轮廓，含杭州湾缺口；长江口以河道色带表现） */
export const DELTA_LAND: readonly LonLat[] = [
  [118.3, 33.0],
  [120.62, 33.0],
  [120.85, 32.55],
  [121.02, 32.2],
  [121.35, 31.9],
  [121.72, 31.68],
  [121.95, 31.45],
  [122.0, 30.98],
  [121.72, 30.86],
  [121.25, 30.72],
  [120.75, 30.42],
  [120.42, 30.32],
  [120.28, 30.22],
  [120.5, 30.18],
  [120.95, 30.1],
  [121.35, 30.02],
  [121.7, 29.95],
  [121.95, 29.88],
  [122.05, 29.75],
  [121.9, 29.55],
  [122.02, 29.4],
  [122.0, 29.3],
  [118.3, 29.3],
];

/** 长江下游河道中心线与河宽（度，示意） */
export const YANGTZE_DELTA: readonly { readonly pt: LonLat; readonly halfWidth: number }[] = [
  { pt: [118.3, 31.72], halfWidth: 0.08 },
  { pt: [118.78, 32.06], halfWidth: 0.09 },
  { pt: [119.45, 32.2], halfWidth: 0.1 },
  { pt: [119.95, 32.15], halfWidth: 0.11 },
  { pt: [120.27, 31.93], halfWidth: 0.14 },
  { pt: [120.85, 32.0], halfWidth: 0.2 },
  { pt: [121.3, 31.85], halfWidth: 0.28 },
  { pt: [121.75, 31.55], halfWidth: 0.34 },
  { pt: [122.6, 31.3], halfWidth: 0.42 },
];

export const DELTA_ISLANDS: readonly { readonly id: string; readonly name: string; readonly ring: readonly LonLat[] }[] = [
  {
    id: 'chongming',
    name: '崇明岛',
    ring: [
      [121.17, 31.83],
      [121.45, 31.78],
      [121.75, 31.68],
      [121.93, 31.6],
      [121.85, 31.5],
      [121.55, 31.52],
      [121.25, 31.62],
      [121.15, 31.75],
    ],
  },
  {
    id: 'changxing',
    name: '长兴岛',
    ring: [
      [121.58, 31.44],
      [121.78, 31.42],
      [121.76, 31.35],
      [121.56, 31.37],
    ],
  },
  {
    id: 'hengsha',
    name: '横沙岛',
    ring: [
      [121.82, 31.37],
      [121.9, 31.35],
      [121.88, 31.29],
      [121.81, 31.31],
    ],
  },
  {
    id: 'zhoushan',
    name: '舟山岛',
    ring: [
      [121.95, 30.12],
      [122.2, 30.1],
      [122.25, 29.98],
      [122.05, 29.95],
      [121.92, 30.02],
    ],
  },
  {
    id: 'daishan',
    name: '岱山岛',
    ring: [
      [122.1, 30.35],
      [122.25, 30.33],
      [122.22, 30.25],
      [122.08, 30.27],
    ],
  },
];

export const DELTA_LAKES: readonly { readonly id: string; readonly name: string; readonly ring: readonly LonLat[] }[] = [
  {
    id: 'taihu',
    name: '太湖',
    ring: [
      [119.92, 31.5],
      [120.15, 31.45],
      [120.4, 31.42],
      [120.58, 31.3],
      [120.6, 31.12],
      [120.45, 31.0],
      [120.2, 30.98],
      [120.02, 31.1],
      [119.92, 31.3],
    ],
  },
  {
    id: 'yangcheng',
    name: '阳澄湖',
    ring: [
      [120.7, 31.46],
      [120.85, 31.45],
      [120.86, 31.38],
      [120.72, 31.38],
    ],
  },
  {
    id: 'dianshan',
    name: '淀山湖',
    ring: [
      [120.9, 31.16],
      [121.02, 31.15],
      [121.02, 31.08],
      [120.9, 31.09],
    ],
  },
  {
    id: 'qiandao',
    name: '千岛湖',
    ring: [
      [118.95, 29.72],
      [119.1, 29.7],
      [119.1, 29.55],
      [118.95, 29.57],
    ],
  },
];

export type DeltaTownKey = 'zhouzhuang' | 'wuzhen' | 'suzhou' | 'shanghai';

export interface DeltaTown {
  readonly key: DeltaTownKey;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly blurb: string;
}

/** 水乡古镇（key / 坐标与 src/scenes3d/8b/delta.ts 的 TOWNS 完全一致） */
export const DELTA_TOWNS: readonly DeltaTown[] = [
  { key: 'zhouzhuang', name: '周庄', lon: 120.85, lat: 31.12, blurb: '“中国第一水乡”：四面环水，井字形河道上 14 座古桥相连。' },
  { key: 'wuzhen', name: '乌镇', lon: 120.49, lat: 30.74, blurb: '江南六大古镇之一，十字形水系把镇区分成四片，临水民居成排。' },
  { key: 'suzhou', name: '苏州园林', lon: 120.62, lat: 31.32, blurb: '以拙政园、留园为代表的古典园林，1997 年列入《世界遗产名录》。' },
  { key: 'shanghai', name: '上海', lon: 121.47, lat: 31.23, blurb: '长三角地区的核心城市、我国最大的城市，长江入海口与海岸线在此交汇。' },
];

export const DELTA_TOWN_BY_KEY: ReadonlyMap<DeltaTownKey, DeltaTown> = new Map(
  DELTA_TOWNS.map((t) => [t.key, t] as const),
);

/** 长三角其他城市（2D 标注） */
export const DELTA_CITIES: readonly { readonly id: string; readonly name: string; readonly lon: number; readonly lat: number }[] = [
  { id: 'nanjing', name: '南京', lon: 118.78, lat: 32.06 },
  { id: 'hangzhou', name: '杭州', lon: 120.16, lat: 30.27 },
  { id: 'wuxi', name: '无锡', lon: 120.3, lat: 31.57 },
  { id: 'changzhou', name: '常州', lon: 119.95, lat: 31.78 },
  { id: 'ningbo', name: '宁波', lon: 121.55, lat: 29.87 },
  { id: 'nantong', name: '南通', lon: 120.89, lat: 31.98 },
  { id: 'jiaxing', name: '嘉兴', lon: 120.76, lat: 30.75 },
  { id: 'huzhou', name: '湖州', lon: 120.09, lat: 30.89 },
  { id: 'shaoxing', name: '绍兴', lon: 120.58, lat: 30.0 },
  { id: 'zhoushan', name: '舟山', lon: 122.1, lat: 30.02 },
  { id: 'kunshan', name: '昆山', lon: 120.95, lat: 31.38 },
];

/**
 * 乌篷船航线（与 src/scenes3d/8b/delta.ts 的 BOAT_PATH 逐点一致，
 * 3D 沙盘里 boatProgress 0→1 沿该折线插值）。
 */
export const BOAT_PATH: readonly LonLat[] = [
  [120.85, 31.12],
  [120.753, 31.086],
  [120.657, 31.052],
  [120.611, 30.974],
  [120.569, 30.892],
  [120.526, 30.81],
  [120.498, 30.751],
  [120.552, 30.827],
  [120.607, 30.903],
  [120.662, 30.979],
  [120.717, 31.055],
  [120.771, 31.132],
  [120.826, 31.208],
  [120.881, 31.284],
  [120.936, 31.36],
  [121.009, 31.338],
  [121.089, 31.28],
  [121.169, 31.223],
  [121.263, 31.207],
  [121.367, 31.219],
  [121.47, 31.23],
];

/** 航线上的石拱桥（进度 0–1，示意） */
export const BOAT_BRIDGES: readonly { readonly at: number; readonly name: string; readonly note: string }[] = [
  { at: 0.08, name: '双桥', note: '周庄：世德桥与永安桥一圆一方，钥匙桥' },
  { at: 0.38, name: '通济桥', note: '乌镇：单孔石拱桥，桥下可通乌篷船' },
  { at: 0.62, name: '太平桥', note: '昆山一带：桥廊相连，桥下停船' },
  { at: 0.95, name: '外白渡桥', note: '上海苏州河上：钢桁架桥，近代建筑' },
];

/** 沿江沿海港口（示意） */
export const DELTA_PORTS: readonly {
  readonly id: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly kind: '江' | '海';
  readonly note: string;
}[] = [
  { id: 'shanghai', name: '上海港', lon: 121.9, lat: 31.1, kind: '海', note: '海河联运：长江与海岸（“箭与弓”）的交点，货物吞吐量世界前列' },
  { id: 'nantong', name: '南通港', lon: 120.85, lat: 31.98, kind: '江', note: '长江下游北岸，江海联运' },
  { id: 'zhangjiagang', name: '张家港', lon: 120.55, lat: 31.95, kind: '江', note: '长江下游南岸，冶金与港口工业' },
  { id: 'nanjing', name: '南京港', lon: 118.78, lat: 32.06, kind: '江', note: '长江万吨级轮船可直达的深水港' },
  { id: 'ningbo', name: '宁波舟山港', lon: 121.95, lat: 29.88, kind: '海', note: '杭州湾南岸，货物吞吐量居世界前列' },
];

export const DELTA_ARROW_BOW = {
  arrow: '长江是“箭”，从内陆射向海洋',
  bow: '海岸线是“弓”，从苏北一直弯到宁波',
  summary: '江海交汇的区位，让长三角既得长江之利（黄金水道），又得海洋之便（远洋运输）。',
} as const;

/** 上海城市发展（cityYear 1985–2025，示意） */
export const DELTA_CITY_YEARS: readonly {
  readonly year: number;
  readonly gdpYi: number;
  readonly popWan: number;
  readonly skyline: number;
  readonly note: string;
}[] = [
  { year: 1985, gdpYi: 489, popWan: 1233, skyline: 0.15, note: '改革开放初期：浦西老城区，浦东还是农田与码头' },
  { year: 1990, gdpYi: 756, popWan: 1334, skyline: 0.26, note: '1990 年浦东开发开放' },
  { year: 1995, gdpYi: 2462, popWan: 1414, skyline: 0.36, note: '东方明珠建成（1994），陆家嘴起步' },
  { year: 2000, gdpYi: 4551, popWan: 1609, skyline: 0.47, note: '浦东新区成为金融贸易核心' },
  { year: 2005, gdpYi: 9248, popWan: 1890, skyline: 0.58, note: '洋山深水港开港（2005）' },
  { year: 2010, gdpYi: 17166, popWan: 2302, skyline: 0.68, note: '上海世博会，沪宁、沪杭高铁通车' },
  { year: 2015, gdpYi: 25123, popWan: 2415, skyline: 0.79, note: '上海自贸区扩区，科创中心建设' },
  { year: 2020, gdpYi: 38701, popWan: 2487, skyline: 0.89, note: '临港新片区，集成电路与生物医药集群' },
  { year: 2025, gdpYi: 54000, popWan: 2485, skyline: 1.0, note: '长三角一体化：龙头辐射带动周边城市' },
];

export function cityYearRow(year: number): (typeof DELTA_CITY_YEARS)[number] {
  let best = DELTA_CITY_YEARS[0];
  for (const row of DELTA_CITY_YEARS) {
    if (Math.abs(row.year - year) < Math.abs(best.year - year)) best = row;
  }
  return best;
}

/** 3D 沙盘上海天际线高度（与 delta.ts 的 skylineHeight 一致） */
export function skylineHeight(year: number): number {
  return 0.15 + ((year - 1985) / 40) * 0.85;
}

/** 同城效应：高铁时刻表（示意） */
export const DELTA_HSR: readonly {
  readonly id: string;
  readonly line: string;
  readonly from: string;
  readonly to: string;
  readonly minutes: number;
  readonly opened: number;
}[] = [
  { id: 'sh-sz', line: '沪宁城际', from: '上海', to: '苏州', minutes: 25, opened: 2010 },
  { id: 'sh-hz', line: '沪杭高铁', from: '上海', to: '杭州', minutes: 46, opened: 2010 },
  { id: 'sh-nj', line: '京沪高铁', from: '上海', to: '南京', minutes: 60, opened: 2011 },
  { id: 'sh-nb', line: '杭深线', from: '上海', to: '宁波', minutes: 110, opened: 2013 },
  { id: 'sh-hu', line: '沪苏湖', from: '上海', to: '湖州', minutes: 40, opened: 2024 },
];

export const DELTA_HSR_NOTE =
  '高铁让“一小时通勤圈”成为现实：住在水乡小镇、在上海上班的“同城效应”越来越普遍。';

/** 安吉余村（生态转型案例） */
export const YUCUN: readonly { readonly year: number; readonly incomeWan: number; readonly note: string }[] = [
  { year: 2005, incomeWan: 88, note: '关停矿山和水泥厂，提出“绿水青山就是金山银山”' },
  { year: 2010, incomeWan: 168, note: '发展乡村旅游、农家乐与生态农业' },
  { year: 2015, incomeWan: 260, note: '美丽乡村建设，游客接待量大幅增长' },
  { year: 2020, incomeWan: 420, note: '村集体经济收入翻番，生态产品价值实现' },
  { year: 2025, incomeWan: 620, note: '绿色发展：生态美、产业兴、百姓富' },
];

// ═══════════════════════════════════════════════════════════════
// 三、珠江口 · 香港与澳门（/hkmacao）
// ═══════════════════════════════════════════════════════════════

export const PEARL_BOUNDS: Bounds = { lon0: 112.9, lon1: 114.75, lat0: 21.75, lat1: 23.45 };

/** 珠江口两岸陆地（示意轮廓，含伶仃洋与深圳湾缺口） */
export const PEARL_LAND: readonly LonLat[] = [
  [112.9, 23.45],
  [114.55, 23.45],
  [114.45, 23.1],
  [114.40, 22.85],
  [114.35, 22.62],
  [114.28, 22.50],
  [114.31, 22.42],
  [114.30, 22.36],
  [114.22, 22.33],
  [114.14, 22.35],
  [114.06, 22.40],
  [113.98, 22.42],
  [113.90, 22.46],
  [113.9, 22.56],
  [113.95, 22.62],
  [113.88, 22.68],
  [113.82, 22.8],
  [113.72, 22.95],
  [113.62, 23.1],
  [113.5, 23.2],
  [113.4, 23.1],
  [113.32, 22.95],
  [113.3, 22.8],
  [113.38, 22.65],
  [113.48, 22.5],
  [113.55, 22.38],
  [113.58, 22.28],
  [113.56, 22.2],
  [113.48, 22.14],
  [113.35, 22.08],
  [113.2, 22.02],
  [113.02, 21.95],
  [112.9, 21.9],
];

export interface PearlIsland {
  readonly id: string;
  readonly name: string;
  readonly ring: readonly LonLat[];
  readonly side: 'hk' | 'mo';
  readonly note: string;
}

/** 香港、澳门的岛屿与半岛（示意） */
export const PEARL_ISLANDS: readonly PearlIsland[] = [
  {
    id: 'hkisland',
    name: '香港岛',
    ring: [
      [114.12, 22.3],
      [114.2, 22.3],
      [114.26, 22.26],
      [114.24, 22.2],
      [114.15, 22.2],
      [114.1, 22.24],
    ],
    side: 'hk',
    note: '金融中心所在，摩天大楼密集；面积约 80 平方千米。',
  },
  {
    id: 'lantau',
    name: '大屿山',
    ring: [
      [113.88, 22.3],
      [113.98, 22.32],
      [114.05, 22.28],
      [114.0, 22.22],
      [113.9, 22.22],
    ],
    side: 'hk',
    note: '香港最大岛屿：香港国际机场、迪士尼乐园所在地，多山。',
  },
  {
    id: 'lamma',
    name: '南丫岛',
    ring: [
      [114.1, 22.22],
      [114.16, 22.2],
      [114.14, 22.16],
      [114.08, 22.18],
    ],
    side: 'hk',
    note: '离岛，渔村与郊野公园并存。',
  },
  {
    id: 'taipa',
    name: '氹仔',
    ring: [
      [113.52, 22.17],
      [113.6, 22.17],
      [113.6, 22.13],
      [113.52, 22.13],
    ],
    side: 'mo',
    note: '澳门新城：路氹金光大道、威尼斯人度假村。',
  },
  {
    id: 'coloane',
    name: '路环',
    ring: [
      [113.52, 22.12],
      [113.6, 22.12],
      [113.6, 22.07],
      [113.52, 22.07],
    ],
    side: 'mo',
    note: '澳门最南端：路环郊野公园、妈祖文化村。',
  },
];

/** 香港 / 澳门的组成（示意分区） */
export const HK_PARTS: readonly {
  readonly id: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly areaKm2: number;
  readonly note: string;
}[] = [
  { id: 'hkisland', name: '香港岛', lon: 114.17, lat: 22.27, areaKm2: 80, note: '金融、贸易中心，摩天大楼密集' },
  { id: 'kowloon', name: '九龙', lon: 114.17, lat: 22.33, areaKm2: 47, note: '商业与人口稠密区，维多利亚港北岸' },
  { id: 'newterritories', name: '新界', lon: 114.05, lat: 22.46, areaKm2: 976, note: '面积最大：郊野公园、湿地与新市镇' },
  { id: 'lantau', name: '大屿山等离岛', lon: 113.96, lat: 22.27, areaKm2: 210, note: '国际机场与迪士尼乐园所在地' },
];

export const MACAO_PARTS: readonly {
  readonly id: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly areaKm2: number;
  readonly note: string;
}[] = [
  { id: 'peninsula', name: '澳门半岛', lon: 113.55, lat: 22.2, areaKm2: 9.3, note: '历史城区（世界遗产）、大三巴牌坊' },
  { id: 'taipa', name: '氹仔', lon: 113.56, lat: 22.15, areaKm2: 7.9, note: '新城区：度假村、会展与演艺' },
  { id: 'coloane', name: '路环', lon: 113.56, lat: 22.1, areaKm2: 7.6, note: '郊野公园与海岸步道' },
];

/** 粤港澳大湾区城市（示意） */
export const GBA_CITIES: readonly { readonly id: string; readonly name: string; readonly lon: number; readonly lat: number; readonly role: string }[] = [
  { id: 'guangzhou', name: '广州', lon: 113.26, lat: 23.13, role: '大湾区核心城市之一，千年商都' },
  { id: 'shenzhen', name: '深圳', lon: 114.06, lat: 22.54, role: '经济特区：科技创新中心' },
  { id: 'zhuhai', name: '珠海', lon: 113.57, lat: 22.27, role: '经济特区：生态宜居、海滨城市' },
  { id: 'hongkong', name: '香港', lon: 114.17, lat: 22.32, role: '国际金融、航运、贸易中心' },
  { id: 'macao', name: '澳门', lon: 113.54, lat: 22.19, role: '世界旅游休闲中心' },
  { id: 'foshan', name: '佛山', lon: 113.12, lat: 23.02, role: '制造业重镇' },
  { id: 'dongguan', name: '东莞', lon: 113.75, lat: 23.02, role: '先进制造基地' },
  { id: 'zhongshan', name: '中山', lon: 113.39, lat: 22.52, role: '灯饰与家电产业' },
  { id: 'huizhou', name: '惠州', lon: 114.41, lat: 23.11, role: '石化与电子产业' },
  { id: 'jiangmen', name: '江门', lon: 113.08, lat: 22.58, role: '侨乡、装备制造' },
  { id: 'zhaoqing', name: '肇庆', lon: 112.46, lat: 23.05, role: '大湾区西岸生态屏障' },
];

/** 东江（香港约七成淡水来自东江） */
export const DONGJIANG: readonly LonLat[] = [
  [114.55, 23.4],
  [114.2, 23.2],
  [113.9, 23.1],
  [113.75, 23.0],
  [113.65, 22.85],
];

export const HK_RETURN = {
  hk: { date: '1997 年 7 月 1 日', name: '香港', flag: '红底白色紫荆花', note: '“一国两制”：港人治港、高度自治，五十年不变。' },
  mo: { date: '1999 年 12 月 20 日', name: '澳门', flag: '绿底白色莲花', note: '“一国两制”：澳人治澳、高度自治，五十年不变。' },
} as const;

export const HK_CULTURE: readonly { readonly id: string; readonly title: string; readonly text: string }[] = [
  { id: 'cantonese', title: '岭南文化', text: '粤方言、饮茶、粤剧、龙舟与凉茶，是港澳与广东共同的岭南文化。' },
  { id: 'food', title: '饮食', text: '早茶、点心、烧腊、粥粉面饭，源自岭南，融汇中外。' },
  { id: 'port', title: '港口城市', text: '香港是自由贸易港，航运、金融、贸易与航空枢纽；澳门以旅游休闲为主。' },
];

export interface HzmbNode {
  /** 行车进度 0–1（与 src/scenes3d/8b/hkmacao.ts 的 driveProgress 对齐） */
  readonly p: number;
  readonly lon: number;
  readonly lat: number;
  readonly name: string;
  readonly kind: 'port' | 'bridge' | 'island' | 'tunnel';
  readonly note: string;
}

/**
 * 港珠澳大桥行车路线（示意）。
 * 进度锚点与 3D 沙盘一致：0→0.71 桥梁段，0.71 西人工岛，0.79–0.92 海底隧道，1.0 香港口岸。
 */
export const HZMB_PATH: readonly HzmbNode[] = [
  { p: 0, lon: 113.76, lat: 22.22, name: '珠澳口岸人工岛', kind: 'port', note: '西端起点：珠海、澳门一侧的口岸与换乘枢纽' },
  { p: 0.25, lon: 113.81, lat: 22.235, name: '九州航道桥', kind: 'bridge', note: '风帆形桥塔，跨越九州航道' },
  { p: 0.48, lon: 113.84, lat: 22.25, name: '江海直达船航道桥', kind: 'bridge', note: '海豚形桥塔，跨越江海直达船航道' },
  { p: 0.71, lon: 113.865, lat: 22.30, name: '西人工岛', kind: 'island', note: '桥隧转换：车辆驶入海底沉管隧道' },
  { p: 0.79, lon: 113.885, lat: 22.31, name: '海底隧道西端', kind: 'tunnel', note: '沉管隧道长约 6.7 千米，深埋海底，头顶有轮船驶过' },
  { p: 0.92, lon: 113.94, lat: 22.34, name: '东人工岛', kind: 'island', note: '隧道出口，车辆驶回桥面' },
  { p: 1, lon: 113.98, lat: 22.35, name: '香港口岸人工岛', kind: 'port', note: '东端终点：香港一侧口岸与机场连接线' },
];

export const HZMB_FACTS: readonly { readonly label: string; readonly value: string }[] = [
  { label: '通车时间', value: '2018 年 10 月 24 日' },
  { label: '全长', value: '约 55 千米（主体工程约 29.6 千米）' },
  { label: '组成', value: '桥、岛、隧一体：桥梁约 22.9 千米 + 海底沉管隧道约 6.7 千米 + 两座人工岛' },
  { label: '意义', value: '香港到珠海、澳门的车程由约 3 小时缩短到约 45 分钟' },
];

/** 按行车进度取位置与路段 */
export function hzmbAt(progress: number): { lon: number; lat: number; node: HzmbNode; next: HzmbNode; t: number } {
  const p = clamp(progress, 0, 1);
  let i = 0;
  while (i < HZMB_PATH.length - 2 && p > HZMB_PATH[i + 1].p) i += 1;
  const a = HZMB_PATH[i];
  const b = HZMB_PATH[i + 1];
  const span = Math.max(1e-6, b.p - a.p);
  const t = clamp((p - a.p) / span, 0, 1);
  return { lon: lerp(a.lon, b.lon, t), lat: lerp(a.lat, b.lat, t), node: a, next: b, t };
}

export function hzmbSegment(progress: number): 'bridge' | 'tunnel' {
  return progress >= 0.79 && progress <= 0.92 ? 'tunnel' : 'bridge';
}

/** 香港“上天入海”：填海与楼宇高度随年份变化（reclaimYear 1985–2025，示意） */
export const HK_RECLAIM: readonly {
  readonly year: number;
  readonly reclaimedKm2: number;
  readonly popWan: number;
  readonly towerIndex: number;
  readonly note: string;
}[] = [
  { year: 1985, reclaimedKm2: 18, popWan: 540, towerIndex: 0.3, note: '制造业为主，启德机场仍在使用' },
  { year: 1990, reclaimedKm2: 24, popWan: 570, towerIndex: 0.4, note: '中银大厦落成，中环开始长高' },
  { year: 1995, reclaimedKm2: 32, popWan: 610, towerIndex: 0.5, note: '赤鱲角新机场启用（1998）前的大规模填海' },
  { year: 2000, reclaimedKm2: 40, popWan: 670, towerIndex: 0.6, note: '数码港、迪士尼乐园建设' },
  { year: 2005, reclaimedKm2: 48, popWan: 690, towerIndex: 0.7, note: '维港两岸填海区陆续开发' },
  { year: 2010, reclaimedKm2: 55, popWan: 700, towerIndex: 0.8, note: '环球贸易广场落成，天际线刷新' },
  { year: 2015, reclaimedKm2: 62, popWan: 730, towerIndex: 0.9, note: '西九文化区、启德发展区' },
  { year: 2020, reclaimedKm2: 68, popWan: 750, towerIndex: 0.95, note: '香港国际机场第三跑道填海工程' },
  { year: 2025, reclaimedKm2: 72, popWan: 753, towerIndex: 1.0, note: '“上天”：向高空要空间；“下海”：向海洋要土地' },
];

export function reclaimRow(year: number): (typeof HK_RECLAIM)[number] {
  let best = HK_RECLAIM[0];
  for (const row of HK_RECLAIM) {
    if (Math.abs(row.year - year) < Math.abs(best.year - year)) best = row;
  }
  return best;
}

/** 香港用地平衡（示意占比 %）：填海与建筑用地随 reclaimYear 变化 */
export const HK_LAND_USE: readonly { readonly id: string; readonly name: string; readonly base: number; readonly color: string }[] = [
  { id: 'park', name: '郊野公园与绿地', base: 40, color: '#4a7a42' },
  { id: 'built', name: '建筑用地', base: 24, color: '#c8b89a' },
  { id: 'reclaim', name: '填海土地', base: 3, color: '#6a92c4' },
  { id: 'farm', name: '农地与鱼塘', base: 8, color: '#8aaa52' },
  { id: 'water', name: '水体与湿地', base: 10, color: '#5a9ab8' },
  { id: 'other', name: '其他（道路、基建等）', base: 15, color: '#b0a898' },
];

export function hkLandUse(year: number): { id: string; name: string; share: number; color: string }[] {
  const reclaim = clamp((year - 1985) / 40, 0, 1);
  const reclaimShare = lerp(2.4, 4.6, reclaim);
  const builtShare = lerp(20, 26, reclaim);
  const farmShare = lerp(10, 7, reclaim);
  const rows = HK_LAND_USE.map((item) => {
    if (item.id === 'reclaim') return { ...item, share: round1(reclaimShare) };
    if (item.id === 'built') return { ...item, share: round1(builtShare) };
    if (item.id === 'farm') return { ...item, share: round1(farmShare) };
    if (item.id === 'other') return { ...item, share: 0 };
    return { ...item, share: item.base };
  });
  const used = rows.reduce((sum, row) => sum + row.share, 0);
  return rows.map((row) => (row.id === 'other' ? { ...row, share: round1(Math.max(0, 100 - used)) } : row));
}

export const HK_LAND_NOTE =
  '香港人多地狭：既“上天”建高层建筑，又“下海”填海造地，同时保留约四成土地作为郊野公园。';

// ═══════════════════════════════════════════════════════════════
// 四、台湾（/taiwan）
// ═══════════════════════════════════════════════════════════════

export const TAIWAN_BOUNDS: Bounds = { lon0: 119.2, lon1: 122.6, lat0: 21.8, lat1: 25.7 };
/** 台湾省组成示意范围（含钓鱼岛、赤尾屿） */
export const TAIWAN_WIDE_BOUNDS: Bounds = { lon0: 118.6, lon1: 125.2, lat0: 21.4, lat1: 26.6 };

/** 台湾岛轮廓（示意，约 40 个点） */
export const TAIWAN_RING: readonly LonLat[] = [
  [121.55, 25.3],
  [121.62, 25.25],
  [121.85, 25.15],
  [121.98, 25.02],
  [122.0, 24.9],
  [121.95, 24.75],
  [121.85, 24.6],
  [121.72, 24.45],
  [121.62, 24.25],
  [121.55, 24.05],
  [121.48, 23.85],
  [121.4, 23.6],
  [121.3, 23.35],
  [121.2, 23.1],
  [121.12, 22.85],
  [121.0, 22.6],
  [120.9, 22.35],
  [120.85, 22.15],
  [120.8, 21.95],
  [120.72, 21.9],
  [120.6, 22.05],
  [120.45, 22.25],
  [120.32, 22.45],
  [120.22, 22.65],
  [120.12, 22.85],
  [120.05, 23.05],
  [120.02, 23.25],
  [120.08, 23.45],
  [120.12, 23.65],
  [120.15, 23.85],
  [120.22, 24.05],
  [120.3, 24.25],
  [120.38, 24.45],
  [120.48, 24.65],
  [120.6, 24.8],
  [120.72, 24.95],
  [120.85, 25.08],
  [121.0, 25.18],
  [121.2, 25.25],
  [121.38, 25.28],
  [121.55, 25.3],
];

export const TAIWAN_ISLETS: readonly {
  readonly id: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly r: number;
  readonly note: string;
}[] = [
  { id: 'penghu', name: '澎湖列岛', lon: 119.58, lat: 23.57, r: 0.14, note: '台湾省第二大岛群，64 个岛屿；澎湖本岛与西屿、白沙、望安、七美。' },
  { id: 'qiyu', name: '钓鱼岛', lon: 123.47, lat: 25.74, r: 0.05, note: '台湾岛的附属岛屿，位于台湾东北部海域。' },
  { id: 'chiwei', name: '赤尾屿', lon: 124.55, lat: 25.92, r: 0.04, note: '钓鱼岛东侧的附属岛屿。' },
  { id: 'ludao', name: '绿岛', lon: 121.48, lat: 22.66, r: 0.04, note: '台湾东南部海上小岛。' },
  { id: 'lanyu', name: '兰屿', lon: 121.55, lat: 22.05, r: 0.05, note: '台湾东南部海上小岛。' },
  { id: 'guishan', name: '龟山岛', lon: 121.95, lat: 24.84, r: 0.03, note: '宜兰外海火山岛。' },
  { id: 'pengjia', name: '彭佳屿', lon: 122.07, lat: 25.63, r: 0.03, note: '台湾最北端岛屿。' },
];

export interface RangeLine {
  readonly id: string;
  readonly name: string;
  readonly pts: readonly LonLat[];
  /** 山脊最高海拔（米）与影响宽度（度），供 2D 地形场使用 */
  readonly peak: number;
  readonly width: number;
  readonly color: string;
}

export const TAIWAN_RANGES: readonly RangeLine[] = [
  {
    id: 'central',
    name: '中央山脉',
    pts: [
      [121.35, 24.75],
      [121.25, 24.45],
      [121.15, 24.1],
      [121.05, 23.75],
      [120.98, 23.4],
      [120.95, 23.1],
      [120.9, 22.8],
    ],
    peak: 3400,
    width: 0.3,
    color: '#7a5a3a',
  },
  {
    id: 'xueshan',
    name: '雪山山脉',
    pts: [
      [121.0, 24.85],
      [121.15, 24.6],
      [121.3, 24.4],
    ],
    peak: 3600,
    width: 0.24,
    color: '#8a6a4a',
  },
  {
    id: 'alishan',
    name: '阿里山',
    pts: [
      [120.65, 23.75],
      [120.75, 23.5],
      [120.8, 23.25],
    ],
    peak: 2400,
    width: 0.2,
    color: '#9a7a5a',
  },
  {
    id: 'coastal',
    name: '海岸山脉',
    pts: [
      [121.55, 24.0],
      [121.45, 23.7],
      [121.35, 23.4],
      [121.25, 23.1],
    ],
    peak: 1300,
    width: 0.12,
    color: '#a88a6a',
  },
];

export const TAIWAN_PEAKS: readonly { readonly id: string; readonly name: string; readonly lon: number; readonly lat: number; readonly h: number }[] = [
  { id: 'yushan', name: '玉山', lon: 120.95, lat: 23.47, h: 3952 },
  { id: 'xueshan', name: '雪山', lon: 121.23, lat: 24.38, h: 3886 },
  { id: 'xiuguluan', name: '秀姑峦山', lon: 121.03, lat: 23.5, h: 3825 },
  { id: 'alishan', name: '阿里山', lon: 120.8, lat: 23.52, h: 2663 },
];

export const TAIWAN_CITIES: readonly {
  readonly id: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly popWan: number;
  readonly side: 'west' | 'east' | 'north';
}[] = [
  { id: 'taipei', name: '台北', lon: 121.52, lat: 25.05, popWan: 260, side: 'west' },
  { id: 'keelung', name: '基隆', lon: 121.74, lat: 25.13, popWan: 37, side: 'north' },
  { id: 'taoyuan', name: '桃园', lon: 121.3, lat: 24.99, popWan: 226, side: 'west' },
  { id: 'hsinchu', name: '新竹', lon: 120.97, lat: 24.8, popWan: 45, side: 'west' },
  { id: 'taichung', name: '台中', lon: 120.68, lat: 24.15, popWan: 280, side: 'west' },
  { id: 'chiayi', name: '嘉义', lon: 120.45, lat: 23.48, popWan: 27, side: 'west' },
  { id: 'tainan', name: '台南', lon: 120.23, lat: 23.0, popWan: 187, side: 'west' },
  { id: 'kaohsiung', name: '高雄', lon: 120.3, lat: 22.63, popWan: 274, side: 'west' },
  { id: 'hualien', name: '花莲', lon: 121.6, lat: 23.98, popWan: 32, side: 'east' },
  { id: 'taitung', name: '台东', lon: 121.14, lat: 22.76, popWan: 22, side: 'east' },
  { id: 'yilan', name: '宜兰', lon: 121.75, lat: 24.75, popWan: 45, side: 'east' },
];

export const TAIWAN_RIVERS: readonly { readonly id: string; readonly name: string; readonly pts: readonly LonLat[] }[] = [
  {
    id: 'zhuoshui',
    name: '浊水溪',
    pts: [
      [121.1, 23.85],
      [120.8, 23.8],
      [120.45, 23.85],
      [120.13, 23.85],
    ],
  },
  {
    id: 'danshui',
    name: '淡水河',
    pts: [
      [121.35, 24.9],
      [121.2, 25.0],
      [121.05, 25.1],
      [120.9, 25.15],
    ],
  },
  {
    id: 'gaoping',
    name: '高屏溪',
    pts: [
      [120.85, 23.1],
      [120.6, 22.85],
      [120.4, 22.6],
    ],
  },
  {
    id: 'zengwen',
    name: '曾文溪',
    pts: [
      [120.6, 23.25],
      [120.35, 23.1],
      [120.1, 23.05],
    ],
  },
];

/** 北回归线（示意） */
export const TAIWAN_TROPIC_LAT = 23.44;

/** 垂直植被带（自西向东剖面上按海拔着色） */
export const TAIWAN_VEG_BANDS: readonly { readonly id: string; readonly name: string; readonly max: number; readonly color: string; readonly use: string }[] = [
  { id: 'plain', name: '平原 · 水田果园', max: 200, color: '#8aaa4a', use: '稻米、甘蔗、香蕉、菠萝' },
  { id: 'hill', name: '丘陵 · 常绿阔叶林', max: 800, color: '#4f8a42', use: '茶园、果园、竹林' },
  { id: 'montane', name: '山地 · 针阔混交林', max: 2000, color: '#3d7a4f', use: '樟树、楠木、桧木' },
  { id: 'conifer', name: '高山 · 针叶林', max: 3200, color: '#2f6a4a', use: '台湾云杉、冷杉' },
  { id: 'alpine', name: '高山草甸 · 杜鹃', max: 3700, color: '#7a8a5a', use: '玉山杜鹃、高山箭竹' },
  { id: 'rock', name: '裸岩 · 冰雪', max: 9999, color: '#dfe6ea', use: '岩石与冬季积雪' },
];

function distToPolyline(lon: number, lat: number, pts: readonly LonLat[]): number {
  const kx = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const dx = (bx - ax) * kx;
    const dy = by - ay;
    const px = (lon - ax) * kx;
    const py = lat - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : clamp((px * dx + py * dy) / len2, 0, 1);
    const ex = px - dx * t;
    const ey = py - dy * t;
    const d = Math.sqrt(ex * ex + ey * ey);
    if (d < best) best = d;
  }
  return best;
}

/** 台湾岛陆地海拔（米，示意）：山脊高斯叠加 + 玉山主峰，西侧平原与东侧海岸带压低 */
export function taiwanLandElevM(lon: number, lat: number): number {
  let h = 0;
  for (const range of TAIWAN_RANGES) {
    const d = distToPolyline(lon, lat, range.pts);
    h = Math.max(h, range.peak * Math.exp(-((d / range.width) ** 2)));
  }
  const kx = Math.cos((lat * Math.PI) / 180);
  const dy = lat - 23.47;
  const dx = (lon - 120.95) * kx;
  const dYushan = Math.sqrt(dx * dx + dy * dy);
  h = Math.max(h, 3952 * Math.exp(-((dYushan / 0.1) ** 2)));
  // 西部平原（嘉南平原、台北盆地）压平；东部海岸带略低
  h *= smoothstep(120.35, 120.62, lon);
  h *= 1 - 0.45 * smoothstep(121.15, 121.5, lon);
  return clamp(h, 12, 3952);
}

/** 台湾周边海底地形（米，示意）：西侧台湾海峡浅海陆架，东侧太平洋陡坡 */
export function taiwanSeabedM(lon: number, lat: number): number {
  if (lon < 121.0) {
    const t = clamp((lon - 119.0) / (120.15 - 119.0), 0, 1);
    return -(25 + 45 * Math.sin(Math.PI * t));
  }
  return -(30 + 300 * smoothstep(121.2, 122.6, lon));
}

/** 台湾省地形场：陆地为正、海域为负 */
export function taiwanElevM(lon: number, lat: number): number {
  if (pointInRing(lon, lat, TAIWAN_RING)) return taiwanLandElevM(lon, lat);
  for (const islet of TAIWAN_ISLETS) {
    const d = Math.sqrt((lon - islet.lon) ** 2 + (lat - islet.lat) ** 2);
    if (d <= islet.r) return 60;
  }
  return taiwanSeabedM(lon, lat);
}

/**
 * 剖切线经度（与 src/scenes3d/8b/taiwan.ts 的剖切平面世界坐标换算一致：
 * 岛屿沙盘 lon = 119.5 + (x / 5.5 + 0.5) × 3.2，剖切面 x = (sectionX − 0.5) × 4.8）。
 */
export function taiwanSectionLon(sectionX: number): number {
  return 119.7 + 2.79 * clamp(sectionX, 0, 1);
}

/** 剖切线纬度：过玉山（示意） */
export const TAIWAN_SECTION_LAT = 23.47;

export interface TaiwanSectionSample {
  readonly lon: number;
  readonly elev: number;
  readonly land: boolean;
  readonly band: (typeof TAIWAN_VEG_BANDS)[number];
}

export function taiwanVegBand(elev: number): (typeof TAIWAN_VEG_BANDS)[number] {
  for (const band of TAIWAN_VEG_BANDS) {
    if (elev <= band.max) return band;
  }
  return TAIWAN_VEG_BANDS[TAIWAN_VEG_BANDS.length - 1];
}

/** 沿剖切线采样（示意剖面） */
export function taiwanSection(sectionX: number, samples = 72): TaiwanSectionSample[] {
  const out: TaiwanSectionSample[] = [];
  const lon0 = 119.4;
  const lon1 = 122.5;
  for (let i = 0; i <= samples; i += 1) {
    const lon = lerp(lon0, lon1, i / samples);
    const elev = taiwanElevM(lon, TAIWAN_SECTION_LAT);
    out.push({ lon, elev, land: elev > 0, band: taiwanVegBand(Math.max(0, elev)) });
  }
  return out;
}

/** 冰期海平面下降时台湾海峡出露比例（0–1） */
export function straitExposedRatio(seaLevelM: number): number {
  const n = 60;
  let exposed = 0;
  for (let i = 0; i < n; i += 1) {
    const lon = lerp(119.0, 120.2, (i + 0.5) / n);
    if (taiwanSeabedM(lon, 24.2) > seaLevelM) exposed += 1;
  }
  return exposed / n;
}

export const STRAIT_FACTS = {
  avgDepth: 60,
  maxDepth: 100,
  note: '台湾海峡是浅海大陆架：冰期海平面下降约 120 米时，海峡出露成陆，台湾岛与大陆连成一片。',
} as const;

/** 宝岛美称配对（示意） */
export const TAIWAN_NICKNAMES: readonly {
  readonly id: string;
  readonly nickname: string;
  readonly product: string;
  readonly why: string;
}[] = [
  { id: 'rice', nickname: '海上米仓', product: '稻米', why: '西部平原水热充足，盛产稻米。' },
  { id: 'sugar', nickname: '东方甜岛', product: '甘蔗', why: '中南部平原甘蔗种植面积大，制糖业发达。' },
  { id: 'fruit', nickname: '水果之乡', product: '香蕉、菠萝', why: '热带、亚热带水果种类多、产量大。' },
  { id: 'forest', nickname: '森林之海', product: '森林', why: '一半以上土地覆盖森林，树种丰富。' },
  { id: 'garden', nickname: '亚洲天然植物园', product: '植物', why: '纬度低、山地高，垂直变化明显，植物种类繁多。' },
  { id: 'salt', nickname: '东南盐库', product: '海盐', why: '西南沿海日照强、降水相对少，利于晒盐。' },
];

export type EconPeriodKey = '1950s' | '1970s' | '1990s' | '2020s';

/** “进口—加工—出口”型经济演变（econPeriod，示意） */
export const TAIWAN_ECON: readonly {
  readonly key: EconPeriodKey;
  readonly period: string;
  readonly imports: string;
  readonly process: string;
  readonly exports: string;
  readonly note: string;
}[] = [
  {
    key: '1950s',
    period: '20 世纪 50 年代',
    imports: '化肥、农药、机器',
    process: '农产品加工（糖、凤梨罐头）',
    exports: '米、糖、罐头',
    note: '以农业和农产品加工为主，出口初级产品换取外汇。',
  },
  {
    key: '1970s',
    period: '20 世纪 70 年代',
    imports: '原油、棉花、钢材',
    process: '劳动密集型加工（纺织、玩具、电子装配）',
    exports: '纺织品、成衣、电子产品',
    note: '设立高雄加工出口区（1966 年），发展出口导向型经济。',
  },
  {
    key: '1990s',
    period: '20 世纪 90 年代',
    imports: '半导体设备、精密仪器',
    process: '高科技代工（芯片、主板、显示器）',
    exports: '电脑配件、半导体',
    note: '新竹科学园区（1980 年设立）成为高科技产业核心。',
  },
  {
    key: '2020s',
    period: '21 世纪 20 年代',
    imports: '原材料、精密设备',
    process: '先进制程芯片、封测、面板',
    exports: '集成电路、电子零组件',
    note: '半导体产业世界领先；祖国大陆是台湾最大的贸易伙伴和出口市场。',
  },
];

export const TAIWAN_ECON_BY_KEY: ReadonlyMap<EconPeriodKey, (typeof TAIWAN_ECON)[number]> = new Map(
  TAIWAN_ECON.map((item) => [item.key, item] as const),
);

export const TAIWAN_TIES: readonly { readonly id: string; readonly title: string; readonly text: string }[] = [
  { id: 'root', title: '同根同源', text: '台湾居民多为闽南、粤东移民后裔，通用闽南话；高山族是台湾的少数民族。' },
  { id: 'history', title: '历史渊源', text: '1662 年郑成功收复台湾；1684 年清朝设台湾府；1945 年台湾光复。' },
  { id: 'trade', title: '经济联系', text: '两岸贸易、投资与人员往来密切，祖国大陆是台湾最大的贸易伙伴。' },
  { id: 'culture', title: '文化交流', text: '两岸同根同源：妈祖、闽南戏、歌仔戏与两岸民俗一脉相承。' },
];

// ═══════════════════════════════════════════════════════════════
// 五、西北地区（/northwest）
// ═══════════════════════════════════════════════════════════════

export const NW_BOUNDS: Bounds = { lon0: 72.5, lon1: 123.0, lat0: 34.5, lat1: 50.0 };

export const NW_RANGES: readonly RangeLine[] = [
  {
    id: 'altai',
    name: '阿尔泰山',
    pts: [
      [85.5, 49.2],
      [87.5, 48.3],
      [89.5, 47.6],
      [91.0, 46.8],
    ],
    peak: 3000,
    width: 0.9,
    color: '#8a6a4a',
  },
  {
    id: 'tianshan',
    name: '天山',
    pts: [
      [78.5, 42.2],
      [81.5, 42.5],
      [84.5, 43.2],
      [87.5, 43.4],
      [90.5, 43.2],
      [93.5, 43.0],
      [95.0, 42.8],
    ],
    peak: 4500,
    width: 0.8,
    color: '#7a5a3a',
  },
  {
    id: 'kunlun',
    name: '昆仑山',
    pts: [
      [76.5, 36.8],
      [79.5, 36.2],
      [82.5, 36.0],
      [85.5, 36.3],
      [88.5, 36.6],
      [91.0, 36.4],
      [93.0, 36.2],
    ],
    peak: 5500,
    width: 0.8,
    color: '#6a4a3a',
  },
  {
    id: 'qilian',
    name: '祁连山',
    pts: [
      [95.0, 39.5],
      [97.5, 38.8],
      [99.5, 38.2],
      [101.5, 37.5],
      [102.8, 37.0],
    ],
    peak: 4800,
    width: 0.6,
    color: '#8a7a5a',
  },
  {
    id: 'dxal',
    name: '大兴安岭',
    pts: [
      [119.5, 50.0],
      [118.5, 48.0],
      [117.8, 46.0],
      [117.5, 44.0],
      [118.0, 42.5],
    ],
    peak: 1500,
    width: 0.9,
    color: '#4a7a42',
  },
  {
    id: 'helan',
    name: '贺兰山',
    pts: [
      [105.8, 39.2],
      [106.0, 38.3],
      [106.2, 37.5],
    ],
    peak: 3000,
    width: 0.35,
    color: '#8a6a5a',
  },
  {
    id: 'yinshan',
    name: '阴山',
    pts: [
      [106.5, 41.2],
      [108.5, 41.1],
      [110.5, 41.0],
      [112.5, 40.9],
    ],
    peak: 2000,
    width: 0.4,
    color: '#9a7a5a',
  },
];

export const NW_BASINS: readonly {
  readonly id: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly note: string;
}[] = [
  { id: 'junggar', name: '准噶尔盆地', lon: 86.5, lat: 45.3, note: '阿尔泰山与天山之间，我国第二大盆地。' },
  { id: 'tarim', name: '塔里木盆地', lon: 83.5, lat: 39.4, note: '天山与昆仑山之间，我国面积最大的盆地；塔克拉玛干沙漠位于其中。' },
  { id: 'neimeng', name: '内蒙古高原', lon: 112.5, lat: 43.5, note: '东部为温带草原，西部逐渐过渡到荒漠。' },
  { id: 'hexi', name: '河西走廊', lon: 100.3, lat: 39.2, note: '祁连山北麓的狭长绿洲带，丝绸之路必经之地。' },
  { id: 'ningxia', name: '宁夏平原', lon: 106.3, lat: 38.4, note: '引黄河水灌溉，号称“塞上江南”。' },
  { id: 'hetao', name: '河套平原', lon: 107.9, lat: 40.8, note: '黄河“几”字弯顶部，引黄灌溉的“塞上粮仓”。' },
];

/** 塔克拉玛干沙漠（示意范围） */
export const TAKLAMAKAN: readonly LonLat[] = [
  [77.5, 39.0],
  [79.5, 40.2],
  [82.5, 40.6],
  [85.5, 40.4],
  [87.5, 39.6],
  [86.5, 38.4],
  [83.5, 37.8],
  [80.5, 37.9],
  [78.0, 38.4],
];

export const NW_RIVERS: readonly {
  readonly id: string;
  readonly name: string;
  readonly pts: readonly LonLat[];
  readonly inner: boolean;
  readonly note: string;
}[] = [
  {
    id: 'tarim',
    name: '塔里木河',
    pts: [
      [78.5, 40.6],
      [81.5, 40.9],
      [84.5, 41.1],
      [87.0, 41.0],
      [89.0, 40.6],
    ],
    inner: true,
    note: '我国最大的内流河，靠高山冰雪融水补给，消失在沙漠中。',
  },
  {
    id: 'ruoshui',
    name: '弱水（黑河）',
    pts: [
      [99.5, 38.5],
      [100.5, 39.5],
      [101.2, 40.8],
      [101.5, 42.0],
    ],
    inner: true,
    note: '内流河：祁连山冰雪融水滋养河西走廊与额济纳绿洲。',
  },
  {
    id: 'ili',
    name: '伊犁河',
    pts: [
      [81.5, 43.6],
      [83.0, 43.9],
      [84.5, 44.0],
    ],
    inner: true,
    note: '内流河，向西流入巴尔喀什湖。',
  },
  {
    id: 'yellow',
    name: '黄河（河套段）',
    pts: [
      [105.5, 37.6],
      [106.0, 38.2],
      [106.5, 39.2],
      [107.0, 40.5],
      [108.5, 40.9],
      [110.0, 40.4],
      [111.0, 39.8],
    ],
    inner: false,
    note: '外流河：河套与宁夏平原引黄河水灌溉。',
  },
  {
    id: 'ertix',
    name: '额尔齐斯河',
    pts: [
      [88.0, 47.5],
      [89.5, 47.2],
      [90.8, 46.6],
    ],
    inner: false,
    note: '外流河：注入北冰洋。',
  },
];

export const NW_CITIES: readonly { readonly id: string; readonly name: string; readonly lon: number; readonly lat: number }[] = [
  { id: 'urumqi', name: '乌鲁木齐', lon: 87.6, lat: 43.8 },
  { id: 'kashgar', name: '喀什', lon: 75.99, lat: 39.47 },
  { id: 'hotan', name: '和田', lon: 79.92, lat: 37.11 },
  { id: 'korla', name: '库尔勒', lon: 86.15, lat: 41.76 },
  { id: 'aksu', name: '阿克苏', lon: 80.26, lat: 41.17 },
  { id: 'hami', name: '哈密', lon: 93.5, lat: 42.8 },
  { id: 'turpan', name: '吐鲁番', lon: 89.19, lat: 42.95 },
  { id: 'yining', name: '伊宁', lon: 81.33, lat: 43.92 },
  { id: 'karamay', name: '克拉玛依', lon: 84.89, lat: 45.59 },
  { id: 'jiuquan', name: '酒泉', lon: 98.5, lat: 39.75 },
  { id: 'dunhuang', name: '敦煌', lon: 94.66, lat: 40.14 },
  { id: 'zhangye', name: '张掖', lon: 100.45, lat: 38.93 },
  { id: 'wuwei', name: '武威', lon: 102.64, lat: 37.93 },
  { id: 'lanzhou', name: '兰州', lon: 103.8, lat: 36.06 },
  { id: 'yinchuan', name: '银川', lon: 106.27, lat: 38.47 },
  { id: 'baotou', name: '包头', lon: 109.84, lat: 40.66 },
  { id: 'hohhot', name: '呼和浩特', lon: 111.75, lat: 40.84 },
  { id: 'ordos', name: '鄂尔多斯', lon: 109.78, lat: 39.61 },
  { id: 'bayannur', name: '巴彦淖尔', lon: 107.4, lat: 40.75 },
];

export const NW_JIUQUAN = { name: '酒泉卫星发射中心', lon: 100.3, lat: 40.9, note: '建在戈壁荒漠上：气候干燥、晴天多、地势开阔、人烟稀少，适合航天发射。' } as const;

export type NwAgriKey = 'hetao' | 'ningxia' | 'hexi' | 'xinjiang';

/** 灌溉农业区（key / 坐标与 src/scenes3d/8b/northwest.ts 的 AGRI_MARKS 完全一致） */
export const NW_AGRI: readonly {
  readonly key: NwAgriKey;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly water: string;
  readonly crops: string;
  readonly note: string;
}[] = [
  { key: 'hetao', name: '河套平原', lon: 107.5, lat: 40.8, water: '引黄河水灌溉', crops: '小麦、玉米、向日葵', note: '黄河“几”字弯顶部的“塞上粮仓”。' },
  { key: 'ningxia', name: '宁夏平原', lon: 106.2, lat: 38.5, water: '引黄河水自流灌溉', crops: '水稻、小麦、枸杞', note: '“塞上江南”：贺兰山挡住腾格里沙漠。' },
  { key: 'hexi', name: '河西走廊', lon: 99.5, lat: 39.2, water: '祁连山冰雪融水', crops: '玉米、种子繁育、啤酒花', note: '祁连山北麓的绿洲长廊，丝绸之路通道。' },
  { key: 'xinjiang', name: '新疆绿洲', lon: 87.5, lat: 41.5, water: '高山冰雪融水与地下水（坎儿井）', crops: '长绒棉、葡萄、瓜果', note: '山麓绿洲农业：昼夜温差大，瓜果糖分高。' },
];

export const NW_AGRI_BY_KEY: ReadonlyMap<NwAgriKey, (typeof NW_AGRI)[number]> = new Map(
  NW_AGRI.map((item) => [item.key, item] as const),
);

export const NW_PASTURES: readonly { readonly id: string; readonly name: string; readonly kind: string; readonly animals: string; readonly note: string }[] = [
  { id: 'hulun', name: '呼伦贝尔草原', kind: '温带草原牧场', animals: '三河牛、三河马', note: '东部降水较多，草场茂盛，畜牧业发达。' },
  { id: 'xilingol', name: '锡林郭勒草原', kind: '温带草原牧场', animals: '蒙古牛、细毛羊', note: '自东向西降水减少，草场逐渐变稀。' },
  { id: 'tianshan', name: '天山牧场', kind: '山地牧场', animals: '细毛羊、牦牛', note: '山地垂直变化：夏季上高山牧场，冬季下山麓暖温牧场（转场）。' },
  { id: 'altai', name: '阿尔泰山牧场', kind: '山地牧场', animals: '细毛羊', note: '森林、草原与高山草甸垂直分布。' },
];

/** 西北自东向西示意年降水量（mm）——与 src/scenes3d/8b/_helpersB.ts 的 nwRainMm 完全同式 */
export function nwRainMm(lon: number): number {
  const t = smoothstep(88, 118, lon);
  return lerp(25, 480, t);
}

export const NW_VEG_BANDS: readonly {
  readonly id: string;
  readonly name: string;
  readonly minRain: number;
  readonly color: string;
  readonly note: string;
}[] = [
  { id: 'forestSteppe', name: '森林草原', minRain: 380, color: '#4f8a42', note: '大兴安岭西侧：降水较多，森林与草原交错。' },
  { id: 'steppe', name: '温带草原', minRain: 220, color: '#8aaa52', note: '呼伦贝尔、锡林郭勒：草场茂盛，主要牧场。' },
  { id: 'desertSteppe', name: '荒漠草原', minRain: 110, color: '#c4b068', note: '过渡带：草低而稀，载畜量下降。' },
  { id: 'desert', name: '荒漠 · 戈壁', minRain: 0, color: '#d8bc8a', note: '塔里木、准噶尔与河西走廊西部：戈壁、沙漠广布。' },
];

export function nwVegBand(lon: number): (typeof NW_VEG_BANDS)[number] {
  const rain = nwRainMm(lon);
  for (const band of NW_VEG_BANDS) {
    if (rain >= band.minRain) return band;
  }
  return NW_VEG_BANDS[NW_VEG_BANDS.length - 1];
}

/** 西北植被带颜色（与 3D 的 nwVegetationColor 一致） */
export function nwVegetationColor(lon: number): string {
  return nwVegBand(lon).color;
}

/** 坎儿井剖面（示意） */
export const KAREZ = {
  layers: [
    { id: 'snow', name: '天山冰雪', color: '#eef2f8', note: '高山冰雪融水下渗，补给地下水' },
    { id: 'gravel', name: '砾石透水层', color: '#b8a890', note: '冰雪水渗入戈壁砾石层，形成地下潜流' },
    { id: 'clay', name: '粘土隔水层', color: '#8a7868', note: '隔水层托住潜流，防止继续下渗' },
    { id: 'channel', name: '地下暗渠', color: '#2a5068', note: '地下渠道输水，减少高温蒸发' },
  ],
  shafts: 7,
  parts: [
    { id: 'shaft', name: '竖井', note: '每隔几十米挖一口竖井，用于通风、掏挖和检修；井口土堆可防风沙。' },
    { id: 'dark', name: '暗渠', note: '埋在地下数十米，水在暗渠中流动，基本不受高温蒸发影响。' },
    { id: 'open', name: '明渠', note: '暗渠出露地表后变成明渠，直接引水灌溉。' },
    { id: 'laoba', name: '涝坝', note: '蓄水的小水池，调节水量、方便灌溉。' },
  ],
  evaporation: {
    open: 100,
    dark: 8,
    note: '吐鲁番夏季地表温度可达 60℃ 以上：明渠水面蒸发损失大，暗渠输水损失不到明渠的十分之一（示意）。',
  },
  flowRange: { min: 0.1, max: 1.5, def: 0.7 },
  note: '坎儿井与万里长城、京杭大运河并称中国古代三项伟大工程。',
} as const;

export const NW_KNOWLEDGE: readonly { readonly id: string; readonly title: string; readonly text: string }[] = [
  { id: 'dry', title: '干旱是主要特征', text: '深居内陆、距海遥远，湿润气流难以到达，降水稀少。' },
  { id: 'gradient', title: '降水由东向西递减', text: '自东向西依次出现草原、荒漠草原和荒漠。' },
  { id: 'agri', title: '畜牧业与灌溉农业', text: '东部为温带草原牧场，西部山麓绿洲依靠河水、冰雪融水和地下水灌溉。' },
  { id: 'karez', title: '坎儿井', text: '新疆吐鲁番地区的地下引水工程，用暗渠减少蒸发。' },
];

// ═══════════════════════════════════════════════════════════════
// 六、区域范围多边形（示意）
// ═══════════════════════════════════════════════════════════════

/** 南方地区范围（示意）：秦岭—淮河以南、青藏高原以东，含台湾与海南 */
export const SOUTH_REGION_RING: readonly LonLat[] = [
  [104.5, 34.2],
  [108.0, 34.0],
  [110.5, 33.6],
  [113.0, 33.0],
  [115.5, 32.8],
  [118.0, 32.5],
  [120.5, 32.2],
  [121.2, 31.9],
  [121.9, 31.5],
  [122.0, 30.9],
  [121.7, 30.4],
  [121.2, 30.3],
  [120.6, 30.2],
  [121.0, 30.0],
  [121.8, 29.9],
  [122.2, 29.7],
  [121.8, 29.2],
  [121.6, 28.5],
  [121.3, 28.0],
  [121.5, 27.5],
  [121.1, 27.0],
  [120.7, 26.5],
  [120.3, 26.0],
  [119.9, 25.6],
  [119.7, 25.2],
  [119.5, 24.8],
  [119.2, 24.4],
  [118.7, 24.4],
  [118.2, 24.3],
  [117.7, 23.9],
  [117.2, 23.6],
  [116.7, 23.3],
  [116.1, 22.9],
  [115.3, 22.7],
  [114.6, 22.6],
  [114.2, 22.5],
  [114.0, 22.3],
  [113.6, 22.2],
  [113.5, 22.0],
  [112.8, 21.8],
  [112.0, 21.6],
  [111.2, 21.4],
  [110.5, 21.2],
  [110.3, 20.3],
  [109.9, 20.3],
  [109.7, 20.6],
  [109.6, 21.3],
  [109.2, 21.6],
  [108.3, 21.6],
  [107.6, 21.6],
  [106.7, 21.9],
  [105.4, 22.9],
  [104.8, 23.0],
  [103.9, 22.6],
  [102.8, 22.5],
  [102.2, 22.3],
  [101.7, 21.3],
  [101.2, 21.5],
  [100.2, 21.6],
  [99.2, 22.1],
  [99.4, 23.2],
  [98.8, 24.0],
  [98.6, 25.5],
  [98.7, 26.8],
  [99.5, 27.8],
  [100.3, 28.6],
  [101.3, 29.6],
  [102.3, 30.5],
  [103.0, 31.5],
  [103.6, 32.6],
  [104.5, 34.2],
];

/** 西北地区范围（示意）：大兴安岭以西、长城以北、昆仑山—阿尔金山以北 */
export const NW_REGION_RING: readonly LonLat[] = [
  [73.6, 39.4],
  [75.5, 40.6],
  [78.0, 41.3],
  [80.0, 42.3],
  [82.5, 45.2],
  [83.0, 47.2],
  [85.5, 49.2],
  [87.8, 49.2],
  [89.5, 48.0],
  [91.0, 46.8],
  [93.5, 45.2],
  [96.5, 43.5],
  [100.0, 42.8],
  [103.5, 42.5],
  [106.5, 42.6],
  [109.5, 43.0],
  [112.5, 43.8],
  [115.0, 44.5],
  [117.0, 45.0],
  [118.5, 45.8],
  [119.2, 47.5],
  [119.5, 49.5],
  [120.2, 50.2],
  [119.8, 49.0],
  [119.0, 47.5],
  [118.0, 45.5],
  [117.3, 43.8],
  [117.8, 42.5],
  [117.0, 41.5],
  [115.0, 41.8],
  [113.0, 41.3],
  [110.5, 40.3],
  [108.0, 39.0],
  [106.5, 38.0],
  [105.0, 37.0],
  [103.0, 36.8],
  [101.0, 37.5],
  [98.5, 38.5],
  [96.0, 39.5],
  [93.5, 39.5],
  [91.0, 38.5],
  [88.0, 37.5],
  [84.0, 36.8],
  [80.0, 36.5],
  [77.0, 36.2],
  [75.0, 37.2],
  [73.6, 39.4],
];
