/**
 * 八年级下册 A 组 5 课（regions / north / northeast / loess / beijing）独立数据。
 *
 * - 不依赖 Three.js，可被 2D 书页直接引用；
 * - 场函数（chinaElevM / annualRainMm / tempAt）与 src/scenes3d/8b/_helpersA.ts 同口径，
 *   保证 2D 分区着色与 3D 沙盘一致；
 * - 所有数值为教学示意（教材图 6.1、6.2、7.1、7.2 等口径），不代表实测值。
 */
import {
  ISO_RAIN_400,
  QINLING_HUAIHE,
  annualRainMm,
  chinaElevM,
  clamp,
  janTempC,
  smoothstep,
  tempAt,
  type LonLat,
} from './chinaClimate';

// ═════════════════════════ /regions 四大地理区域 ═════════════════════════

export type GeoRegionKey = 'northwest' | 'north' | 'southwest' | 'south';

export interface GeoRegionDef {
  readonly key: GeoRegionKey;
  readonly name: string;
  /** 与 3D GEO_REGIONS 完全一致的着色 */
  readonly color: string;
  readonly range: string;
  readonly climate: string;
  readonly farming: string;
  readonly house: string;
  readonly boundary: string;
}

/** 四大地理区域（key / 颜色与 src/scenes3d/8b/_helpersA.ts 的 GEO_REGIONS 一致） */
export const GEO_REGIONS: readonly GeoRegionDef[] = [
  {
    key: 'north',
    name: '北方地区',
    color: '#8eb86a',
    range: '大兴安岭、青藏高原以东，内蒙古高原以南，秦岭—淮河以北，东临渤海和黄海',
    climate: '温带季风气候，冬冷夏热，降水集中在夏季',
    farming: '旱地为主，主要作物小麦、玉米',
    house: '屋顶坡度小、墙体厚，利于保暖',
    boundary: '南界：秦岭—淮河（气候）；北界：大兴安岭—长城（降水）',
  },
  {
    key: 'south',
    name: '南方地区',
    color: '#6aaa78',
    range: '秦岭—淮河以南，青藏高原以东，东临东海、南临南海',
    climate: '亚热带、热带季风气候，夏季高温多雨，冬季温和',
    farming: '水田为主，主要作物水稻、油菜、甘蔗',
    house: '屋顶坡度大、墙体薄，利于排水通风',
    boundary: '北界：秦岭—淮河（气候）；西界：横断山（地形）',
  },
  {
    key: 'northwest',
    name: '西北地区',
    color: '#c4a86a',
    range: '大兴安岭以西、长城以北，昆仑山—阿尔金山—祁连山以北',
    climate: '温带大陆性气候，干旱少雨，日照强，昼夜温差大',
    farming: '灌溉农业与畜牧业，绿洲农业为主',
    house: '平顶房、蒙古包，就地取材',
    boundary: '东界：大兴安岭—长城（400 毫米年等降水量线）；南界：昆仑山—阿尔金山—祁连山（地形）',
  },
  {
    key: 'southwest',
    name: '青藏地区',
    color: '#9ab8d8',
    range: '横断山以西，喜马拉雅山以北，昆仑山—阿尔金山—祁连山以南',
    climate: '高寒气候，一年无四季，一日见四季',
    farming: '高寒牧业（牦牛、藏绵羊）与河谷农业（青稞）',
    house: '碉房、毡房，墙体厚利于保暖',
    boundary: '北界：昆仑山—阿尔金山—祁连山；东界：横断山（均以地形、海拔 3000 米为界）',
  },
];

export const REGION_BY_KEY: ReadonlyMap<GeoRegionKey, GeoRegionDef> = new Map(
  GEO_REGIONS.map((region) => [region.key, region]),
);

/** 青藏地区北界：昆仑山—阿尔金山—祁连山（插值折线） */
const KUNLUN_BOUNDARY: readonly LonLat[] = [
  [76.0, 37.0],
  [78.0, 36.4],
  [80.0, 36.1],
  [82.0, 36.0],
  [84.0, 36.0],
  [86.0, 36.1],
  [88.0, 36.2],
  [90.0, 36.3],
  [92.0, 36.5],
  [94.0, 36.6],
  [96.0, 36.9],
  [98.0, 37.4],
  [100.0, 38.4],
  [102.0, 38.0],
  [103.2, 37.2],
];

function kunlunLatAt(lon: number): number {
  if (lon <= KUNLUN_BOUNDARY[0][0]) return KUNLUN_BOUNDARY[0][1];
  for (let i = 0; i < KUNLUN_BOUNDARY.length - 1; i += 1) {
    const [lon0, lat0] = KUNLUN_BOUNDARY[i];
    const [lon1, lat1] = KUNLUN_BOUNDARY[i + 1];
    if (lon >= lon0 && lon <= lon1) {
      const t = (lon - lon0) / Math.max(1e-6, lon1 - lon0);
      return lat0 + (lat1 - lat0) * t;
    }
  }
  return KUNLUN_BOUNDARY[KUNLUN_BOUNDARY.length - 1][1];
}

function inQinghaiTibet(lon: number, lat: number, elev: number): boolean {
  if (lon < KUNLUN_BOUNDARY[0][0] || lon > KUNLUN_BOUNDARY[KUNLUN_BOUNDARY.length - 1][0]) return false;
  return lat >= 27.2 && lat <= kunlunLatAt(lon) && elev > 1000;
}

/**
 * 四大地理区域判定（与 3D 场景共用同一组 key；北界按昆仑—阿尔金插值）。
 * 秦岭—淮河按可调纬度 dividerLat 划分南北；青藏按海拔与经度西段。
 *
 * 注意：3D 与本函数共用的示意 DEM 在青藏高原南半部（拉萨、林芝一带）明显低估海拔，
 * 会把青藏地区判成南方地区。2D 书页请使用下面的 `geoRegionAtTeaching`（教材口径修正版）。
 */
export function geoRegionAt(lon: number, lat: number, dividerLat = 34): GeoRegionKey {
  const elev = chinaElevM(lon, lat);
  if (inQinghaiTibet(lon, lat, elev)) return 'southwest';
  if (lat >= dividerLat - 0.15) {
    return westOfRain400(lon, lat) ? 'northwest' : 'north';
  }
  if (lon < 103 && lat < 32 && elev > 2200) return 'southwest';
  return 'south';
}

/**
 * 教材口径的四大地理区域判定（2D 书页使用）。
 *
 * 在 3D `geoRegionAt` 的基础上修正两处示意 DEM 带来的偏差：
 * 1. 青藏地区：补充「昆仑山—阿尔金山—祁连山以南、横断山以西、喜马拉雅山以北」的范围，
 *    避免拉萨、林芝等高原南半部被误判为南方地区；
 * 2. 西北地区：改用 400 毫米年等降水量线（大兴安岭—长城一线）判定，
 *    使兰州、银川、呼和浩特等落在西北地区。
 * 返回值仍是同样的四个 key，与 3D 场景的 `selectedRegion` 完全兼容。
 */
export function geoRegionAtTeaching(lon: number, lat: number, dividerLat = 34): GeoRegionKey {
  const elev = chinaElevM(lon, lat);
  // 青藏高原范围（北界昆仑—祁连，东界横断山，南界喜马拉雅）
  if (inQinghaiTibet(lon, lat, elev)) return 'southwest';
  if (lat >= dividerLat - 0.15) {
    return westOfRain400(lon, lat) ? 'northwest' : 'north';
  }
  if (lon < 103 && lat < 32 && elev > 2200) return 'southwest';
  return 'south';
}

/** 400 毫米年等降水量线在指定纬度上的经度（线自东北向西南，纬度递减） */
export function isoRain400LonAt(lat: number): number {
  const line = ISO_RAIN_400;
  if (lat >= line[0][1]) return line[0][0];
  for (let i = 0; i < line.length - 1; i += 1) {
    const [lon0, lat0] = line[i];
    const [lon1, lat1] = line[i + 1];
    if (lat <= lat0 && lat >= lat1) {
      const t = (lat0 - lat) / Math.max(1e-6, lat0 - lat1);
      return lon0 + (lon1 - lon0) * t;
    }
  }
  return line[line.length - 1][0];
}

/** 是否位于 400 毫米年等降水量线以西（半干旱 / 干旱区） */
export function westOfRain400(lon: number, lat: number): boolean {
  return lon < isoRain400LonAt(lat);
}

export type RegionOverlay = 'terrain' | 'rain' | 'temp';

/** HSL（h∈[0,1]）→ RGB 0–255 */
export function hslToRgb(h: number, s: number, l: number): readonly [number, number, number] {
  const hue = ((h % 1) + 1) % 1;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number): number => {
    let v = t;
    if (v < 0) v += 1;
    if (v > 1) v -= 1;
    if (v < 1 / 6) return p + (q - p) * 6 * v;
    if (v < 1 / 2) return q;
    if (v < 2 / 3) return p + (q - p) * (2 / 3 - v) * 6;
    return p;
  };
  return [Math.round(channel(hue + 1 / 3) * 255), Math.round(channel(hue) * 255), Math.round(channel(hue - 1 / 3) * 255)];
}

/** 叠加图层配色（与 3D regionColorFor 同公式，返回 RGB） */
export function regionOverlayRgb(
  lon: number,
  lat: number,
  dividerLat: number,
  overlay: RegionOverlay,
): readonly [number, number, number] {
  if (overlay === 'rain') {
    const r = annualRainMm(lon, lat);
    const t = smoothstep(80, 1800, r);
    return hslToRgb(0.58 - t * 0.38, 0.55, 0.42 + t * 0.22);
  }
  if (overlay === 'temp') {
    const t = tempAt(1, lon, lat);
    const u = smoothstep(-18, 26, t);
    return hslToRgb(0.62 - u * 0.62, 0.65, 0.38 + u * 0.28);
  }
  const key = geoRegionAtTeaching(lon, lat, dividerLat);
  const hex = REGION_BY_KEY.get(key)?.color ?? '#9a9a88';
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export interface DividerLine {
  readonly key: string;
  readonly name: string;
  /** 确定这条界线的主导因素 */
  readonly factor: string;
  readonly note: string;
  readonly path: readonly LonLat[];
  readonly color: string;
}

/** 三条界线（教材图 6.1） */
export const DIVIDER_LINES: readonly DividerLine[] = [
  {
    key: 'qinling',
    name: '秦岭—淮河',
    factor: '气候（气温和降水）',
    note: '大致与 1 月 0°C 等温线、800 毫米年等降水量线一致',
    path: QINLING_HUAIHE,
    color: '#e07830',
  },
  {
    key: 'daxinganling',
    name: '大兴安岭—长城',
    factor: '降水（400 毫米年等降水量线）',
    note: '以西、以北是西北地区，以东、以南是北方地区',
    path: ISO_RAIN_400,
    color: '#2b67a3',
  },
  {
    key: 'kunlun',
    name: '昆仑山—阿尔金山—祁连山',
    factor: '地形（海拔 3000 米）',
    note: '以北是西北地区，以南是青藏地区',
    path: KUNLUN_BOUNDARY,
    color: '#7a4f9a',
  },
  {
    key: 'hengduan',
    name: '横断山',
    factor: '地形（海拔 3000 米）',
    note: '以东是南方地区，以西是青藏地区',
    path: [
      [98.2, 32.5],
      [99, 30],
      [99.8, 27.5],
      [100.6, 25.5],
      [101.2, 23.8],
    ],
    color: '#7a4f9a',
  },
];

/** 秦岭—淮河两侧对比（教材表 6.1 口径） */
export const QH_COMPARE: readonly {
  readonly item: string;
  readonly north: string;
  readonly south: string;
}[] = [
  { item: '1 月平均气温', north: '0°C 以下', south: '0°C 以上' },
  { item: '年降水量', north: '800 毫米以下', south: '800 毫米以上' },
  { item: '河流', north: '有结冰期', south: '无结冰期' },
  { item: '耕地类型', north: '旱地', south: '水田' },
  { item: '主要作物', north: '小麦、玉米', south: '水稻、油菜' },
  { item: '植被', north: '温带落叶阔叶林', south: '亚热带常绿阔叶林' },
  { item: '民居', north: '屋顶坡度小、墙体厚', south: '屋顶坡度大、墙体薄' },
];

/** 分界线两侧的实时读数（随 dividerLat 变化） */
export function qhSideStats(dividerLat: number, lon = 115): {
  northTemp: number;
  southTemp: number;
  northRain: number;
  southRain: number;
} {
  return {
    northTemp: janTempC(lon, dividerLat + 2.2),
    southTemp: janTempC(lon, dividerLat - 2.2),
    northRain: annualRainMm(lon, dividerLat + 2.2),
    southRain: annualRainMm(lon, dividerLat - 2.2),
  };
}

/** 「穿越中国之旅」漫游站点（图 6.1） */
export const CROSS_CHINA_ROUTE: readonly {
  readonly id: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly region: GeoRegionKey;
  readonly scene: string;
}[] = [
  { id: 'heb', name: '哈尔滨', lon: 126.6, lat: 45.8, region: 'north', scene: '东北黑土地 · 一年一熟' },
  { id: 'bj', name: '北京', lon: 116.4, lat: 39.9, region: 'north', scene: '华北平原 · 冬小麦' },
  { id: 'xa', name: '西安', lon: 108.9, lat: 34.3, region: 'north', scene: '秦岭北麓 · 黄土高原南缘' },
  { id: 'cd', name: '成都', lon: 104.1, lat: 30.7, region: 'south', scene: '四川盆地 · 水田' },
  { id: 'ls', name: '拉萨', lon: 91.1, lat: 29.7, region: 'southwest', scene: '青藏高原 · 高寒牧区' },
  { id: 'lz', name: '兰州', lon: 103.8, lat: 36.1, region: 'northwest', scene: '河西走廊东端 · 半干旱' },
  { id: 'wlmq', name: '乌鲁木齐', lon: 87.6, lat: 43.8, region: 'northwest', scene: '天山北麓 · 绿洲' },
];

/** 「确定三条界线的主导因素」闯关题 */
export const REGION_QUIZ: readonly {
  readonly q: string;
  readonly options: readonly string[];
  readonly answer: string;
  readonly why: string;
}[] = [
  {
    q: '秦岭—淮河一线确定的主导因素是什么？',
    options: ['气候（气温和降水）', '地形', '海陆位置', '河流'],
    answer: '气候（气温和降水）',
    why: '它大致与 1 月 0°C 等温线、800 毫米年等降水量线一致，两侧气温、降水差别明显。',
  },
  {
    q: '大兴安岭—长城一线确定的主导因素是什么？',
    options: ['降水（400 毫米年等降水量线）', '地形', '气温', '土壤'],
    answer: '降水（400 毫米年等降水量线）',
    why: '400 毫米年等降水量线是半湿润区与半干旱区的分界，以西、以北是西北地区。',
  },
  {
    q: '昆仑山—阿尔金山—祁连山—横断山一线确定的主导因素是什么？',
    options: ['地形（海拔 3000 米）', '降水', '气温', '海陆位置'],
    answer: '地形（海拔 3000 米）',
    why: '青藏地区平均海拔 4000 米以上，以 3000 米等高线附近为界。',
  },
  {
    q: '我国四大地理区域中，面积最大的是哪一个？',
    options: ['西北地区', '北方地区', '南方地区', '青藏地区'],
    answer: '西北地区',
    why: '西北地区包括内蒙古高原西部、准噶尔盆地、塔里木盆地等，面积最大。',
  },
];

/** 秦岭阻挡冷空气的剖面（沿 108°E，自北向南） */
export const QINLING_SECTION = {
  lon: 108,
  latNorth: 36.2,
  latSouth: 31.6,
  /** 示意：剖面上需要标注的地物 */
  marks: [
    { name: '渭河平原', lat: 34.7 },
    { name: '秦岭', lat: 33.8 },
    { name: '汉水谷地', lat: 32.9 },
  ],
} as const;

// ═════════════════════════ /north 北方地区 ═════════════════════════

/** 北方地区示意范围（与 3D NORTH_BOUNDS 一致，用于拾取与着色） */
export const NORTH_BOUNDS = { lon0: 108, lon1: 126, lat0: 32.5, lat1: 46 } as const;

/** 2D 书页显示范围（略大，容纳齐齐哈尔等对比城市） */
export const NORTH_VIEW = { lon0: 105, lon1: 128, lat0: 31, lat1: 48.6 } as const;

export function inNorth(lon: number, lat: number): boolean {
  return lon >= NORTH_BOUNDS.lon0 && lon <= NORTH_BOUNDS.lon1 && lat >= NORTH_BOUNDS.lat0 && lat <= NORTH_BOUNDS.lat1;
}

export type SoilKey = 'all' | 'black' | 'yellow' | 'loess';

/** 黑土地 / 黄土地示意范围 */
export const SOIL_ZONES: readonly {
  readonly key: 'black' | 'yellow';
  readonly name: string;
  readonly color: string;
  readonly where: string;
  readonly ring: readonly LonLat[];
  readonly marks: readonly { readonly name: string; readonly lon: number; readonly lat: number }[];
}[] = [
  {
    key: 'black',
    name: '黑土地',
    color: '#2a2218',
    where: '东北平原（松嫩、三江、辽河平原）',
    ring: [
      [121.5, 41.5],
      [123.5, 40.8],
      [126, 41.5],
      [130, 43.5],
      [133, 45.5],
      [133.5, 47.8],
      [130, 48.5],
      [126.5, 49.5],
      [123.5, 49],
      [121.5, 47],
      [120.5, 44],
      [121, 42],
    ],
    marks: [
      { name: '松嫩平原', lon: 124.6, lat: 45.2 },
      { name: '三江平原', lon: 131.5, lat: 47.2 },
      { name: '辽河平原', lon: 122.8, lat: 41.6 },
    ],
  },
  {
    key: 'yellow',
    name: '黄土地',
    color: '#c4a060',
    where: '华北平原与黄土高原',
    ring: [
      [108, 34],
      [110, 34.5],
      [113, 35],
      [116, 35.5],
      [118.5, 37],
      [119, 38.5],
      [117.5, 39.6],
      [116, 40.2],
      [114, 40.5],
      [111, 39.5],
      [108.5, 38.5],
      [107, 36.5],
      [107.5, 35],
    ],
    marks: [
      { name: '华北平原', lon: 115.5, lat: 37.2 },
      { name: '黄土高原', lon: 109.5, lat: 36.8 },
    ],
  },
];

export type NorthCityKey = 'qiqihar' | 'jinan' | 'yanan';

export interface NorthCity {
  readonly key: NorthCityKey;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  /** 各月平均气温（℃，教学示意） */
  readonly temp: readonly number[];
  /** 各月降水量（毫米，教学示意） */
  readonly rain: readonly number[];
  readonly note: string;
}

/** 三地气候曲线（教材图 7.2 口径） */
export const NORTH_CITIES: readonly NorthCity[] = [
  {
    key: 'qiqihar',
    name: '齐齐哈尔',
    lon: 123.9,
    lat: 47.3,
    temp: [-19.5, -15.5, -6.5, 4.5, 13.5, 19.5, 22.5, 20.5, 13.5, 4.0, -7.5, -16.5],
    rain: [2, 3, 6, 15, 30, 65, 130, 95, 40, 15, 5, 2],
    note: '东北：冬季漫长寒冷，降水少且集中在夏季，一年一熟',
  },
  {
    key: 'jinan',
    name: '济南',
    lon: 117.0,
    lat: 36.7,
    temp: [-0.5, 2.5, 8.5, 15.5, 21.5, 26.0, 27.5, 26.5, 21.5, 15.0, 7.5, 1.5],
    rain: [5, 8, 15, 30, 45, 80, 200, 160, 60, 25, 12, 6],
    note: '华北：春旱明显，7—8 月雨季集中，冬小麦接夏玉米',
  },
  {
    key: 'yanan',
    name: '延安',
    lon: 109.5,
    lat: 36.6,
    temp: [-5.5, -2.0, 4.5, 12.0, 17.5, 21.5, 23.5, 22.0, 16.0, 9.5, 2.0, -3.5],
    rain: [3, 5, 12, 28, 45, 60, 110, 105, 60, 28, 10, 3],
    note: '黄土高原：降水少、夏季暴雨多，水土流失严重',
  },
];

export const NORTH_CITY_BY_KEY: ReadonlyMap<NorthCityKey, NorthCity> = new Map(
  NORTH_CITIES.map((city) => [city.key, city]),
);

export const MONTH_NAMES = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'] as const;

export interface MonthFarm {
  readonly month: number;
  readonly north: string;
  readonly northeast: string;
  /** 华北麦田示意色（与 3D wheatFieldColor 一致） */
  readonly fieldColor: string;
}

/** 12 个月农事历（华北冬小麦—夏玉米 / 东北玉米） */
export const NORTH_FARM_CALENDAR: readonly MonthFarm[] = [
  { month: 1, north: '冬小麦越冬', northeast: '积雪覆盖 · 备耕', fieldColor: '#8a9a72' },
  { month: 2, north: '冬小麦越冬', northeast: '检修农机 · 备耕', fieldColor: '#8a9a72' },
  { month: 3, north: '返青起身（春旱开始）', northeast: '积雪融化 · 土壤解冻', fieldColor: '#7faa55' },
  { month: 4, north: '拔节孕穗（需水多）', northeast: '整地 · 播种准备', fieldColor: '#7faa55' },
  { month: 5, north: '抽穗开花', northeast: '玉米播种出苗', fieldColor: '#c4b84a' },
  { month: 6, north: '成熟收割', northeast: '拔节生长', fieldColor: '#c4b84a' },
  { month: 7, north: '夏玉米播种出苗', northeast: '抽雄吐丝', fieldColor: '#b89838' },
  { month: 8, north: '玉米拔节抽雄', northeast: '灌浆', fieldColor: '#b89838' },
  { month: 9, north: '玉米灌浆', northeast: '成熟', fieldColor: '#b89838' },
  { month: 10, north: '玉米收获 · 冬小麦播种', northeast: '收获', fieldColor: '#9a8a50' },
  { month: 11, north: '冬小麦出苗分蘖', northeast: '秸秆还田 · 秋整地', fieldColor: '#9a8a50' },
  { month: 12, north: '冬小麦越冬', northeast: '封冻休耕', fieldColor: '#8a9a72' },
];

/** 华北春旱的三个成因 */
export const SPRING_DROUGHT_CAUSES: readonly { readonly title: string; readonly text: string }[] = [
  { title: '气温回升快，蒸发旺盛', text: '3—5 月华北气温迅速升高，大风多，蒸发量远大于降水量。' },
  { title: '雨季尚未到来', text: '华北降水集中在 7—8 月，春季降水量只占全年的 10% 左右。' },
  { title: '冬小麦返青需水量大', text: '3—5 月正是冬小麦返青、拔节、孕穗的关键期，需水量占全生育期一半以上。' },
];

export type IrrigationKey = 'none' | 'pivot' | 'drip' | 'all';

/** 节水灌溉方式（3D irrigationMode 取值） */
export const IRRIGATION_MODES: readonly {
  readonly key: IrrigationKey;
  readonly name: string;
  readonly save: string;
  readonly cost: string;
  readonly fit: string;
}[] = [
  { key: 'none', name: '传统漫灌', save: '—', cost: '低', fit: '耗水多，春季易出现土壤龟裂' },
  { key: 'pivot', name: '喷灌（指针式）', save: '节水约 30%—40%', cost: '较高', fit: '适合地块连片的平原' },
  { key: 'drip', name: '滴灌', save: '节水约 50%', cost: '高', fit: '适合果树、蔬菜等经济作物' },
  { key: 'all', name: '喷灌 + 滴灌 + 地膜', save: '综合节水 50% 以上', cost: '最高', fit: '旱作农业区综合配套' },
];

// ═════════════════════════ /northeast 东北三省 ═════════════════════════

export const NE_BOUNDS = { lon0: 118, lon1: 135, lat0: 39.2, lat1: 53.6 } as const;

/** 马蹄形山脉（与 3D 山体位置一致） */
export const NE_MOUNTAINS: readonly { readonly name: string; readonly lon: number; readonly lat: number; readonly note: string }[] = [
  { name: '大兴安岭', lon: 122, lat: 48, note: '西侧屏障，森林茂密，400 毫米年等降水量线经过' },
  { name: '小兴安岭', lon: 127, lat: 47, note: '北侧屏障，森林资源丰富' },
  { name: '长白山', lon: 128, lat: 42, note: '东南侧屏障，天池为火山口湖' },
];

/** 三大平原 */
export const NE_PLAINS: readonly { readonly name: string; readonly lon: number; readonly lat: number; readonly note: string }[] = [
  { name: '松嫩平原', lon: 124.6, lat: 45.2, note: '黑土最厚，玉米、大豆主产区' },
  { name: '辽河平原', lon: 122.8, lat: 41.6, note: '纬度较低，城市与工业集中' },
  { name: '三江平原', lon: 131.5, lat: 47.2, note: '地势低平，多沼泽湿地' },
];

/** 四条界河（与 3D 河道折线一致） */
export const NE_RIVERS: readonly { readonly name: string; readonly path: readonly LonLat[] }[] = [
  {
    name: '黑龙江',
    path: [
      [124, 51],
      [126, 49],
      [128, 48],
    ],
  },
  {
    name: '松花江',
    path: [
      [126, 45],
      [126, 43],
      [125, 41],
    ],
  },
  {
    name: '辽河',
    path: [
      [122, 42],
      [123, 41],
      [122.5, 40],
    ],
  },
  {
    name: '乌苏里江',
    path: [
      [130, 48],
      [131, 46],
      [132, 45],
    ],
  },
];

/** 雪期等值线（天，示意） */
export const NE_SNOW_LINES: readonly { readonly days: number; readonly path: readonly LonLat[] }[] = [
  {
    days: 120,
    path: [
      [119.5, 42.5],
      [124, 42.2],
      [129, 43.2],
    ],
  },
  {
    days: 150,
    path: [
      [119.5, 45],
      [124.5, 44.6],
      [130, 45.4],
    ],
  },
  {
    days: 180,
    path: [
      [120, 47.6],
      [125, 47.2],
      [131, 47.8],
    ],
  },
  {
    days: 210,
    path: [
      [121, 50.4],
      [126, 50],
      [132, 50.6],
    ],
  },
];

/** 城市雪期与积雪厚度（示意） */
export const NE_SNOW_CITIES: readonly {
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly snowDays: number;
  readonly depthCm: number;
}[] = [
  { name: '漠河', lon: 122.5, lat: 53.0, snowDays: 210, depthCm: 40 },
  { name: '齐齐哈尔', lon: 123.9, lat: 47.3, snowDays: 165, depthCm: 25 },
  { name: '哈尔滨', lon: 126.6, lat: 45.8, snowDays: 150, depthCm: 22 },
  { name: '长春', lon: 125.3, lat: 43.9, snowDays: 135, depthCm: 18 },
  { name: '沈阳', lon: 123.4, lat: 41.8, snowDays: 115, depthCm: 12 },
];

export interface SoilLayer {
  readonly key: string;
  readonly name: string;
  readonly color: string;
  /** 示意厚度（厘米），与 3D 剖面盒层次对应 */
  readonly thicknessCm: number;
  readonly note: string;
}

/** 黑土剖面（与 3D horizons 配色一致：腐殖质层 → 过渡层 → 母质层） */
export const NE_SOIL_LAYERS: readonly SoilLayer[] = [
  { key: 'humus', name: '腐殖质层（黑土层）', color: '#1a120c', thicknessCm: 60, note: '枯枝落叶分解形成，颜色深、肥力高' },
  { key: 'trans', name: '过渡层', color: '#2a2018', thicknessCm: 35, note: '腐殖质向下逐渐减少，颜色变浅' },
  { key: 'parent', name: '母质层', color: '#6a5848', thicknessCm: 40, note: '风化碎屑，质地较粗' },
  { key: 'bedrock', name: '下部母质 / 基岩', color: '#a89888', thicknessCm: 90, note: '透水性差，春季冻土阻隔下渗' },
];

/** 北大荒 → 北大仓 */
export const NE_RECLAIM_TIMELINE: readonly { readonly year: string; readonly title: string; readonly text: string }[] = [
  { year: '1947', title: '开发北大荒', text: '第一批国营农场在三江平原建立，开始大规模垦荒。' },
  { year: '1960s', title: '机械化垦荒', text: '大型拖拉机、联合收割机进场，耕地面积迅速扩大。' },
  { year: '1990s', title: '北大仓', text: '东北成为我国重要的商品粮基地，粮食商品率高。' },
  { year: '2000s', title: '退耕还湿', text: '三江平原、扎龙湿地退耕还湿，建立自然保护区。' },
];

export const NE_WETLAND = { name: '扎龙湿地', lon: 124.2, lat: 47.2, note: '丹顶鹤等珍稀鸟类栖息地，国际重要湿地' } as const;

/** 矿产与工业城市（示意） */
export const NE_MINERALS: readonly {
  readonly name: string;
  readonly kind: string;
  readonly lon: number;
  readonly lat: number;
  readonly note: string;
}[] = [
  { name: '大庆', kind: '石油', lon: 125.0, lat: 46.6, note: '我国最大的陆上油田' },
  { name: '鞍山', kind: '钢铁', lon: 122.9, lat: 41.1, note: '钢都，辽中南工业基地核心' },
  { name: '阜新', kind: '煤矿', lon: 121.6, lat: 42.0, note: '煤炭资源丰富' },
  { name: '抚顺', kind: '煤油', lon: 123.9, lat: 41.9, note: '煤与油页岩' },
  { name: '长春', kind: '汽车', lon: 125.3, lat: 43.9, note: '汽车工业基地' },
  { name: '哈尔滨', kind: '机械', lon: 126.6, lat: 45.8, note: '机电、重型机械' },
];

/** 输油管线（与 3D oilPipe 折线一致） */
export const NE_OIL_PIPE: readonly LonLat[] = [
  [124.5, 46.2],
  [125.5, 45.6],
  [125, 44.8],
];

export const NE_INDUSTRY = {
  name: '辽中南工业基地',
  note: '我国重要的重工业基地：钢铁、机械、石油化工；近年来发展高新技术产业，振兴东北老工业基地。',
} as const;

/** 冰雪旅游（示意） */
export const NE_ICE_TOURISM: readonly { readonly name: string; readonly lon: number; readonly lat: number; readonly note: string }[] = [
  { name: '哈尔滨冰雪大世界', lon: 126.6, lat: 45.8, note: '冬季冰雪旅游代表' },
  { name: '长白山天池', lon: 128.1, lat: 42.0, note: '火山口湖，冬季滑雪' },
  { name: '漠河极光', lon: 122.5, lat: 53.0, note: '我国纬度最北，冬季白昼短' },
];

// ═════════════════════════ /loess 黄土高原 ═════════════════════════

export const LOESS_BOUNDS = { lon0: 102, lon1: 115, lat0: 33.4, lat1: 40.6 } as const;

/** 黄土高原四至 */
export const LOESS_EXTENT = {
  east: { name: '太行山', lon: 113.8, lat: 36.5 },
  west: { name: '乌鞘岭', lon: 102.8, lat: 37.2 },
  south: { name: '秦岭', lon: 108.5, lat: 33.9 },
  north: { name: '长城', lon: 109.5, lat: 39.6 },
  note: '东起太行山，西至乌鞘岭，南连秦岭，北抵长城',
} as const;

export type LoessLandformKey = 'all' | 'yuan' | 'liang' | 'mao' | 'chuan' | 'basin';

/** 塬、梁、峁、川（与 3D 柱体位置一致） */
export const LOESS_LANDFORMS: readonly {
  readonly key: Exclude<LoessLandformKey, 'all' | 'basin'>;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly desc: string;
  readonly feature: string;
}[] = [
  { key: 'yuan', name: '塬', lon: 108.5, lat: 36.2, desc: '顶面平坦的黄土高原面', feature: '面积较大，边缘被沟谷切割' },
  { key: 'liang', name: '梁', lon: 109.2, lat: 37.1, desc: '长条形的黄土岭', feature: '塬被沟谷进一步切割而成' },
  { key: 'mao', name: '峁', lon: 110.1, lat: 36.5, desc: '孤立的黄土丘', feature: '梁被切割后的残余，顶部浑圆' },
  { key: 'chuan', name: '川', lon: 109.8, lat: 35.8, desc: '沟谷底部平缓的谷地', feature: '流水堆积，土壤较肥沃，多为耕地' },
];

/** 风成黄土的证据 */
export const LOESS_EVIDENCE: readonly { readonly title: string; readonly text: string }[] = [
  { title: '厚度由西北向东南变薄', text: '黄土厚度从西北的 100 多米到东南只有几十米甚至几米。' },
  { title: '颗粒由粗变细', text: '自西北向东南，颗粒由粗变细，说明黄土来自西北方向的风力搬运。' },
  { title: '矿物成分与当地基岩不同', text: '黄土矿物成分与下伏基岩差别大，却与西北沙漠、戈壁的成分一致。' },
  { title: '古土壤层', text: '黄土层中夹有多层古土壤，说明堆积过程中气候有多次干湿变化。' },
];

/** 民俗 */
export const LOESS_FOLK: readonly { readonly key: string; readonly name: string; readonly text: string }[] = [
  { key: 'yaodong', name: '窑洞', text: '利用黄土直立性强的特点开挖，冬暖夏凉，是当地传统民居。' },
  { key: 'yaogu', name: '安塞腰鼓', text: '黄土高原民间舞蹈，气势粗犷豪放。' },
  { key: 'xintianyou', name: '信天游', text: '民歌形式，曲调高亢悠长，反映高原生活。' },
  { key: 'jianzhi', name: '剪纸', text: '民间艺术，题材多为农事与生活。' },
];

/** 水土流失模拟（与 3D silt 公式一致） */
export interface SiltResult {
  /** 0–1 的相对含沙量（与 3D mud 同源） */
  readonly silt: number;
  /** 示意径流深（毫米） */
  readonly runoffMm: number;
  /** 示意含沙量（千克/立方米） */
  readonly sedimentKgM3: number;
}

export function loessSilt(
  rainIntensity: number,
  vegCover: number,
  hasTerrace: boolean,
  hasCheckDam: boolean,
): SiltResult {
  const rain = clamp(rainIntensity, 0, 1);
  const veg = clamp(vegCover, 0, 1);
  const terrace = hasTerrace ? 0.25 : 0;
  const dam = hasCheckDam ? 0.2 : 0;
  const silt = clamp(rain * (1 - veg - terrace - dam), 0, 1);
  const runoffMm = rain * 60 * (1 - veg * 0.45 - terrace * 0.3 - dam * 0.25);
  const sedimentKgM3 = silt * 420;
  return { silt, runoffMm: Math.max(0, runoffMm), sedimentKgM3 };
}

/** MODIS 2000—2024 植被覆盖度（与 3D loessGreen 同公式） */
export function loessGreen(year: number): number {
  return smoothstep(2000, 2024, clamp(year, 2000, 2024));
}

export const MODIS_YEARS: readonly number[] = Array.from({ length: 25 }, (_, i) => 2000 + i);

export type BasinKey = 'suide' | 'luochuan';

/** 绥德 / 洛川小流域对比（示意） */
export const LOESS_BASINS: readonly {
  readonly key: BasinKey;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly rainMm: number;
  /** 侵蚀模数（吨/平方千米·年） */
  readonly erosionBefore: number;
  readonly erosionAfter: number;
  readonly veg: number;
  readonly note: string;
}[] = [
  {
    key: 'suide',
    name: '绥德',
    lon: 110.2,
    lat: 37.5,
    rainMm: 480,
    erosionBefore: 18000,
    erosionAfter: 5200,
    veg: 0.42,
    note: '沟壑密度大，治理前水土流失严重；打坝淤地、修梯田后明显减轻。',
  },
  {
    key: 'luochuan',
    name: '洛川',
    lon: 109.4,
    lat: 35.8,
    rainMm: 620,
    erosionBefore: 5200,
    erosionAfter: 1400,
    veg: 0.58,
    note: '塬面较完整，降水较多；退耕还林还草后植被覆盖明显提高。',
  },
];

export const LOESS_BASIN_BY_KEY: ReadonlyMap<BasinKey, (typeof LOESS_BASINS)[number]> = new Map(
  LOESS_BASINS.map((basin) => [basin.key, basin]),
);

// ═════════════════════════ /beijing 北京 ═════════════════════════

export const BJ_BOUNDS = { lon0: 114.9, lon1: 117.9, lat0: 39.1, lat1: 41.3 } as const;

export const BJ_CENTER = { lon: 116.4, lat: 39.9 } as const;

/** 地形 */
export const BJ_TERRAIN: readonly { readonly name: string; readonly lon: number; readonly lat: number; readonly note: string }[] = [
  { name: '太行山', lon: 115.2, lat: 39.8, note: '西部山地，阻挡冬季风' },
  { name: '燕山', lon: 116.5, lat: 40.6, note: '北部山地，潮白河发源' },
  { name: '北京平原', lon: 116.45, lat: 39.85, note: '东南部平原，属华北平原' },
];

export type BjRiverKey = 'yongding' | 'chaobai' | 'beiyun' | 'juma' | 'juhe';

/** 五大水系（示意折线） */
export const BJ_RIVERS: readonly { readonly key: BjRiverKey; readonly name: string; readonly path: readonly LonLat[] }[] = [
  {
    key: 'yongding',
    name: '永定河',
    path: [
      [115.3, 40.3],
      [115.6, 40.05],
      [115.9, 39.85],
      [116.05, 39.72],
      [116.2, 39.55],
    ],
  },
  {
    key: 'chaobai',
    name: '潮白河',
    path: [
      [116.6, 40.8],
      [116.72, 40.45],
      [116.82, 40.15],
      [116.9, 39.92],
    ],
  },
  {
    key: 'beiyun',
    name: '北运河',
    path: [
      [116.38, 40.2],
      [116.48, 40.0],
      [116.55, 39.85],
      [116.62, 39.7],
    ],
  },
  {
    key: 'juma',
    name: '拒马河',
    path: [
      [115.35, 39.7],
      [115.65, 39.6],
      [115.95, 39.52],
    ],
  },
  {
    key: 'juhe',
    name: '泃河',
    path: [
      [117.0, 40.25],
      [117.12, 40.02],
      [117.2, 39.85],
    ],
  },
];

/** 京密引水渠（与 3D JM_CHANNEL 折线一致） */
export const BJ_CHANNEL: readonly LonLat[] = [
  [116.15, 40.35],
  [116.22, 40.1],
  [116.28, 39.95],
  [116.35, 39.88],
];

/** 缺水数据（教材表 7.2 口径，示意） */
export const BJ_WATER_ROWS: readonly {
  readonly item: string;
  readonly value: string;
  readonly compare: string;
}[] = [
  { item: '人均水资源量', value: '约 100 立方米/年', compare: '全国约 2100 立方米/年' },
  { item: '南水北调中线累计调水', value: '约 90 亿立方米', compare: '2014 年通水以来（示意）' },
  { item: '再生水利用量', value: '约 12 亿立方米/年', compare: '占用水量约 1/4' },
  { item: '密云水库', value: '北京主要水源地', compare: '潮白河上游' },
];

export type WaterPolicyKey = 'transfer' | 'reuse' | 'save' | 'all';

export const BJ_WATER_POLICY: readonly {
  readonly key: WaterPolicyKey;
  readonly name: string;
  readonly text: string;
}[] = [
  { key: 'transfer', name: '南水北调', text: '中线从丹江口水库引水，沿京广铁路西侧北上进京。' },
  { key: 'reuse', name: '再生水', text: '污水处理后回用于绿化、道路清扫与工业冷却。' },
  { key: 'save', name: '节约用水', text: '推广节水器具、一水多用，提高水资源利用效率。' },
  { key: 'all', name: '综合措施', text: '外调水 + 再生水 + 节水 + 涵养水源，共同缓解缺水。' },
];

/** 四大首都职能 */
export const BJ_FUNCTIONS: readonly { readonly key: string; readonly name: string; readonly text: string }[] = [
  { key: 'political', name: '政治中心', text: '全国人民代表大会、国务院等中央机关所在地。' },
  { key: 'culture', name: '文化中心', text: '故宫、国家图书馆、高校与科研院所集中。' },
  { key: 'international', name: '国际交往中心', text: '外国驻华使馆、国际会议与赛事举办地。' },
  { key: 'tech', name: '科技创新中心', text: '中关村、亦庄等科技园区，高新技术产业集聚。' },
];

/** 环路（中心到环线的近似半径，千米） */
export const BJ_RINGS: readonly { readonly name: string; readonly radiusKm: number }[] = [
  { name: '二环', radiusKm: 4.6 },
  { name: '三环', radiusKm: 7.6 },
  { name: '四环', radiusKm: 10.6 },
  { name: '五环', radiusKm: 15.2 },
  { name: '六环', radiusKm: 22.5 },
];

/** 现代化地标 */
export const BJ_MODERN: readonly {
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly note: string;
}[] = [
  { name: '大兴国际机场', lon: 116.4, lat: 39.5, note: '2019 年通航，京津冀重要航空枢纽' },
  { name: '首钢园', lon: 116.15, lat: 39.92, note: '老工业区改造，2022 年冬奥会滑雪大跳台所在地' },
  { name: '中关村', lon: 116.3, lat: 39.98, note: '科技创新中心的重要载体' },
  { name: '城市副中心', lon: 116.65, lat: 39.9, note: '通州，疏解非首都功能' },
];

/** 密云水库（北京主要水源地） */
export const BJ_RESERVOIR = { name: '密云水库', lon: 116.95, lat: 40.5, note: '潮白河上游，北京主要水源地' } as const;

/** 旧城凸字形格局（示意框，用于 2D/3D 旧城沙盘） */
export const BJ_OLD_CITY = {
  bounds: { lon0: 116.345, lon1: 116.452, lat0: 39.858, lat1: 39.946 },
  // 内城约 6.7km 宽，外城约 7.9km 宽；前门位于内城南门以内
  inner: { lon0: 116.360, lon1: 116.438, lat0: 39.8965, lat1: 39.941 },
  outer: { lon0: 116.353, lon1: 116.445, lat0: 39.862, lat1: 39.8965 },
  note: '凸字形旧城：北为内城、南为外城，中轴线贯穿南北',
} as const;

export interface AxisLandmark {
  readonly key: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly color: string;
  /** 距轴线北端（钟鼓楼）的距离（千米） */
  readonly kmFromNorth: number;
  readonly era: string;
  readonly use: string;
}

export const BJ_AXIS_LENGTH_KM = 7.8;

const AXIS_NORTH_LAT = 39.94;

/** 中轴线 6 处地标（key / 位置 / 颜色与 3D AXIS_LANDMARKS 一致） */
export const BJ_AXIS_LANDMARKS: readonly AxisLandmark[] = [
  {
    key: 'bell',
    name: '钟鼓楼',
    lon: 116.39,
    lat: 39.94,
    color: '#8a6a48',
    kmFromNorth: 0,
    era: '元代始建（1272 年钟楼、1420 年鼓楼）',
    use: '古代报时中心，中轴线北端',
  },
  {
    key: 'jingshan',
    name: '景山',
    lon: 116.395,
    lat: 39.925,
    color: '#5a8a4a',
    kmFromNorth: 1.7,
    era: '明永乐十八年（1420 年）',
    use: '故宫北侧屏障，可俯瞰全城',
  },
  {
    key: 'palace',
    name: '故宫',
    lon: 116.397,
    lat: 39.916,
    color: '#c83838',
    kmFromNorth: 2.7,
    era: '明永乐四年（1406 年）始建，1420 年建成',
    use: '世界现存规模最大的宫殿建筑群',
  },
  {
    key: 'tiananmen',
    name: '天安门',
    lon: 116.397,
    lat: 39.908,
    color: '#c83838',
    kmFromNorth: 3.6,
    era: '明永乐十五年（1417 年）始建',
    use: '1949 年开国大典举行地',
  },
  {
    key: 'qianmen',
    name: '前门',
    lon: 116.398,
    lat: 39.898,
    color: '#a85848',
    kmFromNorth: 4.7,
    era: '明正统四年（1439 年）',
    use: '内城正门，老北京商业中心',
  },
  {
    key: 'yongding',
    name: '永定门',
    lon: 116.399,
    lat: 39.871,
    color: '#8a6848',
    kmFromNorth: BJ_AXIS_LENGTH_KM,
    era: '明嘉靖三十二年（1553 年），2004 年重建',
    use: '中轴线南端',
  },
];

/** 中轴线进度（0=北端钟鼓楼，1=南端永定门）→ 当前最接近的地标 */
export function axisLandmarkAt(progress: number): AxisLandmark {
  const t = clamp(progress, 0, 1);
  const km = t * BJ_AXIS_LENGTH_KM;
  let best = BJ_AXIS_LANDMARKS[0];
  for (const landmark of BJ_AXIS_LANDMARKS) {
    if (Math.abs(landmark.kmFromNorth - km) < Math.abs(best.kmFromNorth - km)) best = landmark;
  }
  return best;
}

/** 中轴线进度 → 纬度 */
export function axisLatAt(progress: number): number {
  const south = BJ_AXIS_LANDMARKS[BJ_AXIS_LANDMARKS.length - 1].lat;
  return AXIS_NORTH_LAT + (south - AXIS_NORTH_LAT) * clamp(progress, 0, 1);
}
