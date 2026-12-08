/** Wave 2-2D-C 静态数据（savanna / australia / usfarm / rainforest / antarctica） */

export type LonLat = readonly [number, number];

export interface MapBounds {
  readonly lon0: number;
  readonly lon1: number;
  readonly lat0: number;
  readonly lat1: number;
}

export const AFRICA_BOUNDS: MapBounds = { lon0: -18, lon1: 52, lat0: -35, lat1: 18 };
export const AU_BOUNDS: MapBounds = { lon0: 112, lon1: 154, lat0: -44, lat1: -10 };
export const USA_BOUNDS: MapBounds = { lon0: -125, lon1: -66, lat0: 24, lat1: 50 };
export const BRAZIL_BOUNDS: MapBounds = { lon0: -74, lon1: -34, lat0: -34, lat1: 6 };

export const MONTH_NAMES = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'] as const;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

// ── 撒哈拉以南非洲 ──
export const AFRICA_LAND: readonly LonLat[] = [
  [-17, 12],
  [-10, 18],
  [2, 16],
  [12, 10],
  [22, 8],
  [32, 12],
  [40, 14],
  [50, 10],
  [48, 2],
  [42, -4],
  [40, -10],
  [36, -18],
  [28, -28],
  [18, -34],
  [12, -32],
  [8, -18],
  [4, -6],
  [-2, 4],
  [-8, 8],
  [-14, 8],
  [-17, 12],
];

export const RIFT_VALLEY: readonly LonLat[] = [
  [36, -4],
  [36.2, -2],
  [36, 0],
  [35.8, 2],
  [36, 4],
  [36.5, 6],
];

export const RAIL_CAF: readonly LonLat[] = [
  [39.28, -6.8],
  [37, -3],
  [35, 0],
  [32, 5],
  [30, 8],
];

export const MIGRATION_T_BY_MONTH: readonly number[] = [0, 0.05, 0.15, 0.35, 0.55, 0.7, 0.85, 0.95, 0.88, 0.75, 0.5, 0.2];

export function savannaGrassColor(month: number): string {
  const m = Math.round(month);
  if (m >= 4 && m <= 5) return '#c8b848';
  if (m >= 11 || m <= 2) return '#7a8a42';
  if (m >= 6 && m <= 10) return '#4a7a38';
  return '#9a9848';
}

/** 学生读数卡用：干湿季草场物候（不展示 HEX 色码） */
export function savannaGrassPhenology(month: number): string {
  const m = Math.round(month);
  if (m >= 4 && m <= 5) return '干季末期·草场枯黄';
  if (m >= 11 || m <= 2) return '湿季·牧草繁茂';
  if (m >= 6 && m <= 10) return '干季·迁徙寻水草';
  return '季过渡·半绿半黄';
}

export function africaElev(lon: number, lat: number): number {
  let h = 400;
  h += smoothstep(-12, 4, lat) * smoothstep(18, 8, lat) * 600;
  h += smoothstep(28, 36, lat) * smoothstep(42, 34, lat) * 1800;
  if (Math.abs(lon - 36) < 5 && lat > -8 && lat < 12) h += 2200;
  if (Math.abs(lon - 37.35) < 2 && Math.abs(lat + 3) < 2) h = 5895;
  if (lat < -34 || lon < -16 || lon > 50) h = 0;
  return h;
}

/** 赤道雨带中心纬度（南北对称气候示意） */
export function itczLatAfrica(month: number): number {
  const m = ((month - 1) / 12) * Math.PI * 2;
  return 12 * Math.sin(m - 0.4);
}

export const SAVANNA_EXPORTS = [
  { country: '尼日利亚', product: '石油' },
  { country: '科特迪瓦', product: '可可' },
  { country: '南非', product: '黄金/钻石' },
  { country: '肯尼亚', product: '咖啡/茶叶' },
] as const;

// ── 澳大利亚 ──
export const AU_LAND: readonly LonLat[] = [
  [113, -22],
  [115, -32],
  [122, -35],
  [130, -32],
  [135, -38],
  [142, -38],
  [150, -36],
  [153, -28],
  [152, -18],
  [142, -12],
  [132, -12],
  [122, -14],
  [114, -18],
  [113, -22],
];

export const AU_ANIMALS = [
  { id: 'kangaroo', name: '袋鼠', lon: 135, lat: -28 },
  { id: 'koala', name: '考拉', lon: 148, lat: -32 },
  { id: 'platypus', name: '鸭嘴兽', lon: 145, lat: -38 },
  { id: 'emu', name: '鸸鹋', lon: 128, lat: -26 },
] as const;

export function australiaElev(lon: number, lat: number): number {
  let h = 200;
  if (lon > 145 && lat < -28) h += 1800;
  if (lon < 125 && lat > -28) h += 400;
  if (lon > 138 && lon < 148 && lat > -30 && lat < -22) h += 120;
  return h;
}

export const SHEEP_BELTS = [
  { key: 'sheep', name: '牧羊带', lat: -30 },
  { key: 'wheat', name: '小麦/牧羊混合', lat: -34 },
] as const;

// ── 美国 ──
export const USA_LAND: readonly LonLat[] = [
  [-125, 48],
  [-122, 42],
  [-117, 32],
  [-105, 28],
  [-97, 26],
  [-82, 25],
  [-80, 30],
  [-76, 38],
  [-71, 41],
  [-67, 45],
  [-75, 48],
  [-95, 49],
  [-110, 49],
  [-125, 48],
];

export const USA_BELTS = [
  { key: 'dairy', name: '乳畜带', lon: -88, lat: 44, color: '#8ad878', crop: '奶牛' },
  { key: 'corn', name: '玉米带', lon: -93, lat: 41, color: '#e8c838', crop: '玉米' },
  { key: 'wheat', name: '小麦带', lon: -102, lat: 39, color: '#d8b858', crop: '小麦' },
  { key: 'cotton', name: '棉花带', lon: -100, lat: 33, color: '#f0f0e8', crop: '棉花' },
  { key: 'citrus', name: '亚热带作物', lon: -81, lat: 28, color: '#f0a030', crop: '柑橘' },
] as const;

export const LAKES_PATH: readonly LonLat[] = [
  [-87, 46],
  [-84, 44],
  [-81, 43],
  [-79, 42.5],
];

export const MISS_PATH: readonly LonLat[] = [
  [-91, 48],
  [-91, 42],
  [-91, 36],
  [-90, 32],
  [-89, 29],
];

export function usaElev(lon: number, lat: number): number {
  let h = 200;
  h += smoothstep(-115, -105, lon) * smoothstep(45, 38, lat) * 2500;
  h += smoothstep(-90, -82, lon) * smoothstep(48, 42, lat) * 300;
  return h;
}

// ── 巴西 ──
export const BRAZIL_LAND: readonly LonLat[] = [
  [-74, 4],
  [-60, 2],
  [-50, -2],
  [-48, -8],
  [-44, -22],
  [-48, -28],
  [-56, -32],
  [-64, -30],
  [-70, -18],
  [-74, 4],
];

export const RAINFOREST_LAYERS = [
  { name: '乔木层', y: 4.2, color: '#1a4828' },
  { name: '树冠层', y: 3.2, color: '#2a6838' },
  { name: '灌木层', y: 1.8, color: '#3a7848' },
  { name: '地表', y: 0.5, color: '#4a5838' },
] as const;

export const BRAZIL_CROPS = [
  { key: 'coffee', name: '咖啡', share: 28 },
  { key: 'sugar', name: '蔗糖/乙醇', share: 22 },
  { key: 'soy', name: '大豆', share: 35 },
  { key: 'iron', name: '铁矿', share: 15 },
] as const;

// ── 南极 ──
export const CHINA_STATIONS = [
  { id: 'greatwall', name: '长城站', lon: -58.96, lat: -62.22 },
  { id: 'zhongshan', name: '中山站', lon: 76.37, lat: -69.37 },
  { id: 'kunlun', name: '昆仑站', lon: 77.09, lat: -80.25 },
  { id: 'taishan', name: '泰山站', lon: 76.58, lat: -73.85 },
  { id: 'qinling', name: '秦岭站', lon: 163.71, lat: -74.93 },
  { id: 'yellowriver', name: '黄河站', lon: 11.25, lat: 78.92 },
] as const;

export function arcticIceExtent(year: number): number {
  const frac = clamp(1 - (year - 1979) / 46 * 0.38, 0.42, 1);
  return frac;
}