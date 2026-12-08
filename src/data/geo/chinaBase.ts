/**
 * 八年级（8a / 8b）中国地理独立数据：轮廓、34 省、四至、邻国、海域、胡焕庸线与人口模型、
 * 民族与民居、三级阶梯与山脉高原盆地平原。
 *
 * 与 `src/scenes3d/8a/_helpersA.ts` 保持同一套数值口径（轮廓 / 省块 / 噪声 / 高度场 / 人口密度），
 * 但**不依赖 three**，可被 2D 实验页安全引用。
 *
 * 仅供 `src/labs/8a/**`（与后续 8b）使用。
 */

// ───────────────────────── 基础类型 ─────────────────────────
export type LonLat = readonly [number, number];

/** 中国沙盘 / 2D 底图共用的经纬度框（与 3D 场景 CN_BOX 完全一致） */
export const CN_BOX = { lon0: 73, lon1: 135, lat0: 18, lat1: 54, world: 28 } as const;

/** 陆地面积约 960 万 km²（教材口径） */
export const CHINA_AREA_KM2 = 9_600_000;

/** 东西经差约 62°（73°E–135°E），南北纬差约 50°（4°N–53°N） */
export const CHINA_SPAN = { lonWest: 73.5, lonEast: 135.08, latSouth: 3.97, latNorth: 53.48 } as const;

// ───────────────────────── 轮廓与岛屿 ─────────────────────────
/** 中国大陆轮廓（示意，207 点） */
export const CHINA_MAIN: readonly LonLat[] = [
  [107.97, 21.51],
  [107.01, 21.89],
  [106.59, 22.32],
  [106.34, 22.86],
  [105.55, 23.07],
  [104.81, 23.01],
  [104.05, 22.75],
  [103.36, 22.75],
  [102.83, 22.59],
  [102.09, 22.41],
  [101.54, 22.21],
  [101.76, 21.28],
  [101.25, 21.2],
  [101.08, 21.76],
  [100.1, 21.62],
  [99.3, 22.1],
  [99.51, 22.96],
  [98.8, 23.52],
  [98.56, 24.1],
  [97.71, 24.23],
  [97.71, 25.03],
  [98.4, 25.68],
  [98.71, 26.43],
  [98.45, 27.66],
  [97.93, 28.31],
  [97.43, 28.35],
  [96.39, 28.37],
  [96.47, 29.02],
  [96.23, 29.25],
  [95.39, 29.04],
  [94.29, 29.14],
  [93.16, 28.49],
  [92.48, 27.85],
  [91.63, 27.76],
  [90.96, 28],
  [90.1, 28.3],
  [89.03, 27.52],
  [88.58, 28.09],
  [87.68, 27.82],
  [86.62, 28.1],
  [86, 27.91],
  [85.16, 28.59],
  [84.23, 28.91],
  [83.16, 29.61],
  [81.42, 30.34],
  [80.41, 30.51],
  [79.79, 30.97],
  [78.95, 31.34],
  [78.69, 31.81],
  [78.41, 32.56],
  [79.17, 32.5],
  [79.12, 33.11],
  [78.73, 34.01],
  [78.33, 34.61],
  [77.85, 35.46],
  [76.73, 35.68],
  [75.94, 36.02],
  [75.57, 36.76],
  [74.6, 37.04],
  [74.89, 37.23],
  [74.9, 37.83],
  [74.13, 38.66],
  [73.81, 38.97],
  [73.91, 39.61],
  [74.61, 40.27],
  [75.52, 40.63],
  [76.32, 40.35],
  [77.18, 41.01],
  [78.74, 41.56],
  [80.21, 42.19],
  [80.55, 42.91],
  [80.73, 43.27],
  [80.35, 44.33],
  [80, 44.8],
  [81.04, 45.17],
  [82.4, 45.16],
  [82.32, 45.6],
  [83.19, 47.19],
  [84.72, 46.94],
  [85.67, 47.34],
  [86.06, 48.42],
  [86.94, 49.1],
  [87.82, 49.08],
  [88.05, 48.67],
  [88.68, 48.17],
  [89.73, 47.85],
  [90.35, 47.6],
  [90.99, 46.75],
  [90.89, 45.92],
  [90.95, 45.22],
  [92.43, 45.01],
  [94.5, 44.47],
  [95.57, 43.89],
  [96.63, 42.74],
  [100.77, 42.59],
  [103.07, 42.01],
  [105.12, 41.66],
  [107.09, 42.32],
  [109.44, 42.46],
  [110.71, 43.07],
  [111.77, 43.66],
  [111.4, 44.37],
  [112.41, 45.06],
  [113.88, 44.9],
  [114.74, 45.42],
  [116.24, 45.8],
  [116.98, 46.36],
  [117.74, 46.52],
  [118.96, 46.74],
  [119.86, 46.91],
  [119.16, 47.53],
  [118.15, 48.03],
  [117.07, 47.81],
  [115.81, 47.74],
  [116.03, 48.84],
  [117.81, 49.51],
  [119.16, 50.41],
  [119.81, 51.27],
  [120.52, 52.62],
  [122.09, 53.45],
  [123.61, 53.55],
  [124.97, 53.2],
  [125.87, 52.87],
  [126.2, 52.48],
  [126.65, 51.78],
  [126.91, 51.17],
  [127.4, 50.3],
  [128.53, 49.59],
  [129.31, 49.35],
  [130.55, 48.86],
  [130.85, 47.93],
  [132.48, 47.71],
  [133.84, 48.27],
  [134.59, 47.98],
  [134.26, 47.38],
  [133.96, 46.61],
  [133.65, 45.95],
  [133.19, 45.49],
  [132.18, 45.2],
  [131.27, 44.94],
  [131.17, 43.7],
  [131.11, 43.06],
  [130.42, 42.73],
  [130.25, 42.87],
  [129.77, 42.71],
  [129.25, 42.36],
  [128.31, 42.03],
  [128.26, 41.51],
  [127.18, 41.53],
  [126.7, 41.69],
  [126.07, 40.97],
  [125.19, 40.59],
  [124.35, 40.01],
  [122.96, 39.62],
  [121.63, 38.95],
  [121.68, 39.11],
  [121.41, 39.62],
  [122.27, 40.54],
  [121, 40.75],
  [119.04, 39.22],
  [117.61, 38.85],
  [119.04, 37.78],
  [119.89, 37.25],
  [121.39, 37.58],
  [122.67, 37.4],
  [122.22, 36.88],
  [120.8, 36.61],
  [120.35, 36.08],
  [120.06, 35.86],
  [119.17, 34.85],
  [120.51, 33.64],
  [121.45, 32.15],
  [120.97, 31.87],
  [120.75, 31.92],
  [121.53, 30.84],
  [120.26, 30.26],
  [122.02, 29.89],
  [121.85, 29.13],
  [121.66, 28.85],
  [121.15, 28.33],
  [120.66, 27.64],
  [119.97, 26.59],
  [119.59, 26.73],
  [119.46, 26.05],
  [119.55, 25.7],
  [119.24, 25.31],
  [118.69, 24.78],
  [117.84, 24.47],
  [117.47, 23.84],
  [117.03, 23.62],
  [116.47, 22.95],
  [115.5, 22.72],
  [114.59, 22.7],
  [114.05, 22.54],
  [113.52, 23.1],
  [113.59, 22.35],
  [113.27, 22.09],
  [112.5, 21.82],
  [112.02, 21.84],
  [111.15, 21.48],
  [110.41, 21.34],
  [110.51, 20.52],
  [109.95, 20.48],
  [109.92, 21.38],
  [109.22, 21.44],
  [108.61, 21.77],
  [108.32, 21.69],
];

/** 台湾岛 / 海南岛 / 崇明岛 / 舟山 / 东海岛（自 3D 场景 _helpersA 同步） */
const CHINA_ISLANDS_RAW: readonly (readonly LonLat[])[] = [
  [[110.89, 19.99], [111, 19.77], [110.82, 19.56], [110.57, 19.17], [110.52, 18.97], [110.4, 18.7], [110.25, 18.66], [110.07, 18.48], [109.97, 18.42], [109.7, 18.26], [109.52, 18.22], [109.18, 18.33], [108.7, 18.54], [108.64, 18.91], [108.69, 19.34], [109.06, 19.61], [109.22, 19.76], [109.26, 19.88], [109.51, 19.9], [109.91, 19.96], [110.21, 20.06], [110.39, 20.02], [110.59, 19.98], [110.65, 20.14], [110.81, 20.02]],
  [[119.82, 25.46], [119.7, 25.43], [119.72, 25.55], [119.72, 25.64], [119.8, 25.62], [119.84, 25.59], [119.81, 25.51], [119.82, 25.46]],
  [[121.86, 31.49], [121.52, 31.55], [121.23, 31.76], [121.34, 31.8], [121.49, 31.69], [121.58, 31.64], [121.85, 31.53]],
  [[110.39, 21.09], [110.52, 21.08], [110.54, 21.02], [110.42, 21.01], [110.28, 21], [110.31, 21.07]],
  [[112.79, 21.6], [112.74, 21.62], [112.71, 21.7], [112.78, 21.77], [112.86, 21.75], [112.8, 21.7]],
];

/** 台湾岛（示意）：3D 场景的岛屿表未含台湾，2D 底图与栅格掩膜在此补齐 */
export const CHINA_TAIWAN: readonly LonLat[] = [
  [121.0, 25.3],
  [121.6, 25.3],
  [122.0, 25.0],
  [121.9, 24.6],
  [121.6, 24.0],
  [121.3, 23.0],
  [120.9, 22.1],
  [120.7, 21.9],
  [120.2, 22.6],
  [120.1, 23.1],
  [120.4, 24.0],
  [120.8, 24.7],
  [121.0, 25.3],
];

/** 台湾岛 / 海南岛 / 崇明岛 / 舟山 / 东海岛 */
export const CHINA_ISLANDS: readonly (readonly LonLat[])[] = [...CHINA_ISLANDS_RAW, CHINA_TAIWAN];

/** 南海诸岛九段线（示意，9 段） */
export const NINE_DASH: readonly (readonly LonLat[])[] = [
  [[108.6, 17.6], [109.3, 15.6]],
  [[109.6, 12.2], [110.4, 10.4]],
  [[110.9, 7.4], [111.9, 5.6]],
  [[113.4, 4.3], [115.1, 4.0]],
  [[117.0, 6.6], [118.1, 8.0]],
  [[118.8, 11.0], [119.3, 13.2]],
  [[119.5, 15.8], [119.6, 17.8]],
  [[120.0, 19.6], [120.8, 21.0]],
  [[121.4, 21.4], [122.2, 22.4]],
];

/** 重要岛屿与南海诸岛标注 */
export const ISLAND_MARKS = [
  { key: 'taiwan', name: '台湾岛', lon: 121.0, lat: 23.7, note: '我国最大岛屿', color: '#e8c06a' },
  { key: 'hainan', name: '海南岛', lon: 109.8, lat: 19.2, note: '我国第二大岛', color: '#7fbf7a' },
  { key: 'diaoyu', name: '钓鱼岛', lon: 123.47, lat: 25.74, note: '东海 · 固有领土', color: '#f0a060' },
  { key: 'chiwei', name: '赤尾屿', lon: 124.5, lat: 25.9, note: '钓鱼岛附属岛屿', color: '#f0a060' },
  { key: 'penghu', name: '澎湖列岛', lon: 119.6, lat: 23.6, note: '台湾省', color: '#e8c06a' },
  { key: 'zhoushan', name: '舟山群岛', lon: 122.2, lat: 30.0, note: '东海 · 渔场', color: '#6ab0d4' },
  { key: 'dongsha', name: '东沙群岛', lon: 116.7, lat: 20.7, note: '南海诸岛', color: '#6ab0d4' },
  { key: 'xisha', name: '西沙群岛', lon: 112.3, lat: 16.8, note: '南海诸岛', color: '#6ab0d4' },
  { key: 'zhongsha', name: '中沙群岛', lon: 114.8, lat: 15.5, note: '南海诸岛', color: '#6ab0d4' },
  { key: 'huangyan', name: '黄岩岛', lon: 117.8, lat: 15.1, note: '中沙群岛', color: '#6ab0d4' },
  { key: 'nansha', name: '南沙群岛', lon: 114.2, lat: 10.2, note: '南海诸岛', color: '#6ab0d4' },
  { key: 'zengmu', name: '曾母暗沙', lon: 112.33, lat: 3.97, note: '我国领土最南端', color: '#ff9a40' },
] as const;

// ───────────────────────── 34 个省级行政区 ─────────────────────────
export type ProvGroup = 'province' | 'autonomous' | 'municipality' | 'sar';

export interface ProvinceDef {
  readonly id: string;
  readonly name: string;
  readonly abbr: string;
  readonly capital: string;
  readonly lon: number;
  readonly lat: number;
  readonly group: ProvGroup;
  readonly coastal: boolean;
  readonly yangtze: boolean;
  readonly yellow: boolean;
  readonly area: number;
  readonly ring: readonly LonLat[];
  readonly color: string;
}

export const GROUP_LABEL: Record<ProvGroup, string> = {
  province: '省',
  autonomous: '自治区',
  municipality: '直辖市',
  sar: '特别行政区',
};

export const GROUP_COLOR: Record<ProvGroup, string> = {
  province: '#d9b57a',
  autonomous: '#7fad7a',
  municipality: '#c97a6a',
  sar: '#6a92c4',
};

const PROV_RAW: readonly Omit<ProvinceDef, 'color'>[] = [
  { id: "BJ", name: "北京", abbr: "京", capital: "北京", lon: 116.4, lat: 39.9, group: "municipality", coastal: false, yangtze: false, yellow: false, area: 1.6, ring: [[116.83, 39.97], [116.72, 40.15], [116.5, 40.27], [116.23, 40.27], [115.99, 40.15], [115.86, 39.93], [115.91, 39.69], [116.12, 39.5], [116.44, 39.43], [116.65, 39.64], [116.81, 39.78], [116.83, 39.97]] },
  { id: "TJ", name: "天津", abbr: "津", capital: "天津", lon: 117.2, lat: 39.1, group: "municipality", coastal: true, yangtze: false, yellow: false, area: 1.2, ring: [[117.73, 39.22], [117.48, 39.49], [117.09, 39.4], [116.84, 39.26], [116.78, 39.01], [116.98, 38.79], [117.33, 38.74], [117.63, 38.91], [117.73, 39.22]] },
  { id: "HE", name: "河北", abbr: "冀", capital: "石家庄", lon: 114.5, lat: 38, group: "province", coastal: true, yangtze: false, yellow: true, area: 19, ring: [[115.46, 38.27], [115.03, 38.72], [114.31, 38.85], [113.63, 38.57], [113.32, 38], [113.87, 37.59], [114.35, 37.34], [114.95, 37.39], [115.38, 37.75], [115.46, 38.27]] },
  { id: "SX", name: "山西", abbr: "晋", capital: "太原", lon: 112.5, lat: 37.9, group: "province", coastal: false, yangtze: false, yellow: true, area: 15.6, ring: [[113.27, 38.17], [112.94, 38.5], [112.4, 38.61], [111.86, 38.46], [111.53, 38.06], [111.56, 37.57], [111.97, 37.17], [112.62, 37.04], [113.01, 37.45], [113.28, 37.77], [113.27, 38.17]] },
  { id: "NM", name: "内蒙古", abbr: "蒙", capital: "呼和浩特", lon: 111.7, lat: 40.8, group: "autonomous", coastal: false, yangtze: false, yellow: true, area: 118, ring: [[113.82, 41.68], [112.51, 41.93], [111.59, 42.16], [110.62, 41.95], [109.92, 41.33], [109.75, 40.48], [110.22, 39.67], [111.22, 39.16], [112.46, 39.16], [113.54, 39.7], [114.09, 40.65], [113.82, 41.68]] },
  { id: "LN", name: "辽宁", abbr: "辽", capital: "沈阳", lon: 123.4, lat: 41.8, group: "province", coastal: true, yangtze: false, yellow: false, area: 14.8, ring: [[124.23, 42.21], [123.63, 42.57], [122.84, 42.5], [122.34, 41.99], [122.76, 41.49], [123.22, 41.2], [123.84, 41.25], [124.24, 41.65], [124.23, 42.21]] },
  { id: "JL", name: "吉林", abbr: "吉", capital: "长春", lon: 125.3, lat: 43.9, group: "province", coastal: false, yangtze: false, yellow: false, area: 18.7, ring: [[126.05, 44.33], [125.53, 44.64], [124.85, 44.61], [124.34, 44.24], [124.25, 43.66], [124.67, 43.16], [125.42, 42.98], [125.89, 43.46], [126.15, 43.85], [126.05, 44.33]] },
  { id: "HL", name: "黑龙江", abbr: "黑", capital: "哈尔滨", lon: 126.6, lat: 45.8, group: "province", coastal: false, yangtze: false, yellow: false, area: 47.3, ring: [[127.47, 46.38], [126.89, 46.71], [126.13, 46.71], [125.48, 46.34], [125.23, 45.72], [125.51, 45.08], [126.24, 44.67], [127.18, 44.68], [127.96, 45.14], [128.25, 45.89], [127.47, 46.38]] },
  { id: "SH", name: "上海", abbr: "沪", capital: "上海", lon: 121.5, lat: 31.2, group: "municipality", coastal: true, yangtze: true, yellow: false, area: 0.6, ring: [[121.84, 31.46], [121.61, 31.58], [121.33, 31.58], [121.22, 31.37], [121.13, 31.23], [121.16, 31.06], [121.3, 30.92], [121.52, 30.87], [121.76, 30.92], [121.93, 31.07], [121.97, 31.27], [121.84, 31.46]] },
  { id: "JS", name: "江苏", abbr: "苏", capital: "南京", lon: 118.8, lat: 32, group: "province", coastal: true, yangtze: true, yellow: true, area: 10.7, ring: [[119.34, 32.47], [118.75, 32.66], [118.15, 32.46], [117.89, 31.96], [118.17, 31.45], [118.85, 31.23], [119.3, 31.65], [119.51, 32.03], [119.34, 32.47]] },
  { id: "ZJ", name: "浙江", abbr: "浙", capital: "杭州", lon: 120.2, lat: 30.3, group: "province", coastal: true, yangtze: true, yellow: false, area: 10.6, ring: [[120.63, 30.74], [120.17, 30.88], [119.68, 30.75], [119.4, 30.39], [119.49, 29.95], [119.93, 29.65], [120.54, 29.64], [121.03, 29.95], [121.15, 30.46], [120.63, 30.74]] },
  { id: "AH", name: "安徽", abbr: "皖", capital: "合肥", lon: 117.3, lat: 31.9, group: "province", coastal: false, yangtze: true, yellow: true, area: 14, ring: [[117.87, 32.57], [117.26, 32.74], [116.84, 32.36], [116.56, 32.07], [116.54, 31.68], [116.83, 31.35], [117.33, 31.21], [117.87, 31.33], [118.22, 31.69], [118.23, 32.17], [117.87, 32.57]] },
  { id: "FJ", name: "福建", abbr: "闽", capital: "福州", lon: 119.3, lat: 26.1, group: "province", coastal: true, yangtze: false, yellow: false, area: 12.4, ring: [[119.74, 26.7], [119.25, 26.82], [118.74, 26.71], [118.38, 26.39], [118.29, 25.95], [118.79, 25.71], [119.13, 25.53], [119.56, 25.52], [119.94, 25.71], [120.15, 26.04], [120.08, 26.42], [119.74, 26.7]] },
  { id: "JX", name: "江西", abbr: "赣", capital: "南昌", lon: 115.9, lat: 28.7, group: "province", coastal: false, yangtze: true, yellow: false, area: 16.7, ring: [[116.27, 29.31], [115.61, 29.37], [115.06, 29.02], [114.98, 28.45], [115.46, 27.98], [116.25, 27.92], [116.88, 28.33], [116.97, 28.99], [116.27, 29.31]] },
  { id: "SD", name: "山东", abbr: "鲁", capital: "济南", lon: 117, lat: 36.7, group: "province", coastal: true, yangtze: false, yellow: true, area: 15.8, ring: [[117.41, 37.51], [116.76, 37.27], [116.32, 37.03], [116.17, 36.61], [116.41, 36.18], [116.97, 35.98], [117.59, 36.11], [117.97, 36.54], [117.91, 37.08], [117.41, 37.51]] },
  { id: "HA", name: "河南", abbr: "豫", capital: "郑州", lon: 113.7, lat: 34.8, group: "province", coastal: false, yangtze: false, yellow: true, area: 16.7, ring: [[114.01, 35.56], [113.37, 35.59], [112.81, 35.3], [112.57, 34.8], [113.07, 34.44], [113.45, 34.19], [113.97, 34.16], [114.43, 34.39], [114.64, 34.8], [114.49, 35.25], [114.01, 35.56]] },
  { id: "HB", name: "湖北", abbr: "鄂", capital: "武汉", lon: 114.3, lat: 30.6, group: "province", coastal: false, yangtze: true, yellow: false, area: 18.6, ring: [[114.52, 31.31], [113.98, 31.32], [113.51, 31.09], [113.25, 30.68], [113.33, 30.21], [113.73, 29.83], [114.35, 29.68], [114.77, 30.08], [115.09, 30.35], [115.18, 30.73], [114.98, 31.1], [114.52, 31.31]] },
  { id: "HN", name: "湖南", abbr: "湘", capital: "长沙", lon: 113, lat: 28.2, group: "province", coastal: false, yangtze: true, yellow: false, area: 21.2, ring: [[113.14, 28.86], [112.49, 28.77], [112.08, 28.32], [112.2, 27.76], [112.83, 27.41], [113.61, 27.52], [114.09, 28.05], [113.93, 28.72], [113.14, 28.86]] },
  { id: "GD", name: "广东", abbr: "粤", capital: "广州", lon: 113.3, lat: 23.1, group: "province", coastal: true, yangtze: false, yellow: false, area: 18, ring: [[113.41, 23.94], [112.67, 23.83], [112.18, 23.35], [112.57, 22.84], [112.93, 22.51], [113.52, 22.43], [114.05, 22.68], [114.26, 23.16], [114.02, 23.65], [113.41, 23.94]] },
  { id: "GX", name: "广西", abbr: "桂", capital: "南宁", lon: 108.3, lat: 22.8, group: "autonomous", coastal: true, yangtze: false, yellow: false, area: 23.7, ring: [[108.33, 23.63], [107.68, 23.51], [107.22, 23.1], [107.16, 22.54], [107.54, 22.04], [108.26, 21.8], [108.8, 22.23], [109.17, 22.55], [109.23, 23.01], [108.92, 23.43], [108.33, 23.63]] },
  { id: "HI", name: "海南", abbr: "琼", capital: "海口", lon: 110.3, lat: 20, group: "province", coastal: true, yangtze: false, yellow: false, area: 3.5, ring: [[110.28, 20.41], [109.99, 20.35], [109.77, 20.17], [109.72, 19.92], [109.85, 19.67], [110.14, 19.51], [110.51, 19.5], [110.84, 19.66], [111.01, 19.94], [110.74, 20.18], [110.56, 20.35], [110.28, 20.41]] },
  { id: "CQ", name: "重庆", abbr: "渝", capital: "重庆", lon: 106.5, lat: 29.6, group: "municipality", coastal: false, yangtze: true, yellow: false, area: 8.2, ring: [[106.41, 30.28], [105.8, 30.04], [105.88, 29.55], [106.09, 29.2], [106.57, 29.06], [107.06, 29.25], [107.24, 29.66], [106.99, 30.08], [106.41, 30.28]] },
  { id: "SC", name: "四川", abbr: "川", capital: "成都", lon: 104.1, lat: 30.7, group: "province", coastal: false, yangtze: true, yellow: false, area: 48.6, ring: [[103.84, 31.81], [102.95, 31.45], [102.54, 30.69], [102.87, 29.88], [103.82, 29.41], [104.68, 29.92], [105.24, 30.38], [105.29, 31.04], [104.76, 31.6], [103.84, 31.81]] },
  { id: "GZ", name: "贵州", abbr: "黔", capital: "贵阳", lon: 106.7, lat: 26.6, group: "province", coastal: false, yangtze: true, yellow: false, area: 17.6, ring: [[106.48, 27.27], [106, 27.06], [105.75, 26.65], [105.86, 26.18], [106.32, 25.85], [106.96, 25.78], [107.55, 26.04], [107.85, 26.54], [107.37, 26.93], [107.01, 27.21], [106.48, 27.27]] },
  { id: "YN", name: "云南", abbr: "滇", capital: "昆明", lon: 102.7, lat: 25, group: "province", coastal: false, yangtze: false, yellow: false, area: 39.4, ring: [[102.22, 26.15], [101.87, 25.52], [101.59, 25.1], [101.65, 24.59], [102.07, 24.18], [102.74, 24], [103.46, 24.14], [103.98, 24.58], [104.11, 25.2], [103.79, 25.79], [103.08, 26.17], [102.22, 26.15]] },
  { id: "XZ", name: "西藏", abbr: "藏", capital: "拉萨", lon: 91.1, lat: 29.7, group: "autonomous", coastal: false, yangtze: true, yellow: false, area: 122.8, ring: [[90.27, 31.28], [89, 30.39], [88.92, 29], [90.16, 27.94], [91.74, 28.48], [92.73, 29.17], [92.82, 30.25], [91.85, 31.1], [90.27, 31.28]] },
  { id: "SN", name: "陕西", abbr: "陕", capital: "西安", lon: 108.9, lat: 34.3, group: "province", coastal: false, yangtze: false, yellow: true, area: 20.6, ring: [[108.47, 34.98], [107.98, 34.62], [107.89, 34.07], [108.3, 33.59], [109.02, 33.42], [109.75, 33.66], [110.11, 34.24], [109.58, 34.69], [109.11, 34.97], [108.47, 34.98]] },
  { id: "GS", name: "甘肃", abbr: "甘", capital: "兰州", lon: 103.8, lat: 36.1, group: "province", coastal: false, yangtze: false, yellow: true, area: 42.6, ring: [[103.25, 36.84], [102.74, 36.46], [102.62, 35.9], [102.96, 35.36], [103.67, 35.08], [104.49, 35.17], [105.1, 35.65], [105.25, 36.35], [104.82, 37], [103.96, 37.34], [103.25, 36.84]] },
  { id: "QH", name: "青海", abbr: "青", capital: "西宁", lon: 101.8, lat: 36.6, group: "province", coastal: false, yangtze: true, yellow: true, area: 72.2, ring: [[100.77, 37.78], [100.06, 37.18], [99.87, 36.34], [100.8, 35.88], [101.44, 35.53], [102.26, 35.49], [103, 35.83], [103.41, 36.45], [103.32, 37.18], [102.71, 37.78], [101.75, 38.02], [100.77, 37.78]] },
  { id: "NX", name: "宁夏", abbr: "宁", capital: "银川", lon: 106.3, lat: 38.5, group: "autonomous", coastal: false, yangtze: false, yellow: true, area: 6.6, ring: [[105.87, 38.93], [105.57, 38.57], [105.7, 38.13], [106.21, 37.88], [106.81, 38], [107.14, 38.42], [106.76, 38.79], [106.37, 38.98], [105.87, 38.93]] },
  { id: "XJ", name: "新疆", abbr: "新", capital: "乌鲁木齐", lon: 87.6, lat: 43.8, group: "autonomous", coastal: false, yangtze: false, yellow: false, area: 166, ring: [[86.24, 44.96], [85.51, 44.02], [85.73, 42.88], [86.9, 42.09], [88.51, 42.07], [89.81, 42.9], [90.13, 44.23], [89.24, 45.46], [87.49, 45.97], [86.24, 44.96]] },
  { id: "TW", name: "台湾", abbr: "台", capital: "台北", lon: 121.5, lat: 25, group: "province", coastal: true, yangtze: false, yellow: false, area: 3.6, ring: [[121, 25.38], [120.79, 25.08], [121.06, 24.81], [121.27, 24.63], [121.6, 24.58], [121.91, 24.69], [122.09, 24.94], [122.05, 25.23], [121.78, 25.46], [121.38, 25.52], [121, 25.38]] },
  { id: "HK", name: "香港", abbr: "港", capital: "香港", lon: 114.2, lat: 22.3, group: "sar", coastal: true, yangtze: false, yellow: false, area: 0.1, ring: [[113.92, 22.49], [113.82, 22.34], [113.84, 22.16], [113.99, 22.02], [114.21, 21.96], [114.36, 22.11], [114.48, 22.2], [114.52, 22.34], [114.45, 22.48], [114.29, 22.57], [114.09, 22.58], [113.92, 22.49]] },
  { id: "MO", name: "澳门", abbr: "澳", capital: "澳门", lon: 113.5, lat: 22.2, group: "sar", coastal: true, yangtze: false, yellow: false, area: 0.03, ring: [[113.25, 22.34], [113.19, 22.16], [113.31, 21.99], [113.56, 21.93], [113.79, 22.03], [113.86, 22.25], [113.72, 22.45], [113.44, 22.51], [113.25, 22.34]] },
];

export const PROVINCES: readonly ProvinceDef[] = PROV_RAW.map((p) => ({
  ...p,
  color: GROUP_COLOR[p.group],
}));

export const PROVINCE_BY_ID: ReadonlyMap<string, ProvinceDef> = new Map(
  PROVINCES.map((p) => [p.id, p] as const),
);

export const PROVINCE_GROUPS = {
  province: PROVINCES.filter((p) => p.group === 'province'),
  autonomous: PROVINCES.filter((p) => p.group === 'autonomous'),
  municipality: PROVINCES.filter((p) => p.group === 'municipality'),
  sar: PROVINCES.filter((p) => p.group === 'sar'),
} as const;

/** 23 省 / 5 自治区 / 4 直辖市 / 2 特别行政区 */
export const GROUP_COUNTS = {
  province: 23,
  autonomous: 5,
  municipality: 4,
  sar: 2,
  total: 34,
} as const;

/** 省级行政区筛选（与 3D 场景 filterGroup 完全一致） */
export type FilterGroup =
  | 'all'
  | ProvGroup
  | 'coastal'
  | 'yangtze'
  | 'yellow';

export const FILTER_LABEL: Record<FilterGroup, string> = {
  all: '全部 34 个省级行政区',
  province: '省（23）',
  autonomous: '自治区（5）',
  municipality: '直辖市（4）',
  sar: '特别行政区（2）',
  coastal: '沿海省级行政区',
  yangtze: '长江干流相关',
  yellow: '黄河干流相关',
};

export function matchesFilter(def: ProvinceDef, filter: FilterGroup): boolean {
  if (filter === 'all') return true;
  if (filter === 'coastal') return def.coastal;
  if (filter === 'yangtze') return def.yangtze;
  if (filter === 'yellow') return def.yellow;
  return def.group === filter;
}

/** 行政区域三级：省级 → 县级 → 乡级 */
export const ADMIN_LEVELS = [
  { key: 'province', name: '省级', count: '34 个', note: '省、自治区、直辖市、特别行政区' },
  { key: 'county', name: '县级', count: '约 2800 个', note: '县、自治县、县级市、市辖区、旗' },
  { key: 'town', name: '乡级', count: '约 3.9 万个', note: '乡、民族乡、镇、街道' },
] as const;

// ───────────────────────── 四至 / 邻国 / 海域 ─────────────────────────
export type ExtremeKey = 'north' | 'south' | 'west' | 'east';

export interface ExtremeDef {
  readonly key: ExtremeKey;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly note: string;
}

export interface NeighborDef {
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
}

export type SeaKey = 'bohai' | 'yellow' | 'east' | 'south';

export interface SeaDef {
  readonly key: SeaKey;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly color: string;
}

export const EXTREMES: readonly ExtremeDef[] = [
  { key: "north", name: "漠河", lon: 122.37, lat: 53.48, note: "最北 · 53°N" },
  { key: "south", name: "曾母暗沙", lon: 112.33, lat: 3.97, note: "最南 · 约 4°N" },
  { key: "west", name: "帕米尔", lon: 73.5, lat: 39.4, note: "最西 · 73°E" },
  { key: "east", name: "黑龙江乌苏里江汇合", lon: 135.08, lat: 48.45, note: "最东 · 135°E" },
];

/** 14 个陆上邻国 */
export const NEIGHBORS: readonly NeighborDef[] = [
  { name: "俄罗斯", lon: 110, lat: 55 },
  { name: "蒙古", lon: 105, lat: 46 },
  { name: "朝鲜", lon: 127, lat: 40.2 },
  { name: "越南", lon: 105, lat: 20 },
  { name: "老挝", lon: 102, lat: 20.5 },
  { name: "缅甸", lon: 97, lat: 22 },
  { name: "印度", lon: 88, lat: 27 },
  { name: "不丹", lon: 90, lat: 27.5 },
  { name: "尼泊尔", lon: 85, lat: 28.5 },
  { name: "巴基斯坦", lon: 74, lat: 35 },
  { name: "阿富汗", lon: 71, lat: 37 },
  { name: "塔吉克", lon: 73, lat: 39 },
  { name: "吉尔吉斯", lon: 74, lat: 41 },
  { name: "哈萨克", lon: 80, lat: 46 },
];

/** 6 个隔海相望的邻国 */
export const SEA_NEIGHBORS = [
  { name: '韩国', lon: 127.8, lat: 36.2 },
  { name: '日本', lon: 138.5, lat: 36.5 },
  { name: '菲律宾', lon: 122.5, lat: 12.5 },
  { name: '马来西亚', lon: 113.5, lat: 4.5 },
  { name: '文莱', lon: 114.6, lat: 4.9 },
  { name: '印度尼西亚', lon: 118.5, lat: -2.5 },
] as const;

export const SEAS: readonly SeaDef[] = [
  { key: "bohai", name: "渤海", lon: 119.5, lat: 38.5, color: "#3f7fa8" },
  { key: "yellow", name: "黄海", lon: 123, lat: 35, color: "#4f90b4" },
  { key: "east", name: "东海", lon: 124, lat: 28, color: "#3f86b8" },
  { key: "south", name: "南海", lon: 114, lat: 15, color: "#2f6f9c" },
];

export const TAIWAN_STRAIT = { name: '台湾海峡', lon: 119.6, lat: 24.3, color: '#3f86b8' } as const;

/** 与 3D 场景一致的对比国轮廓（示意） */
export const COMPARE_COUNTRIES = [
  {
    key: 'ru',
    name: '俄罗斯',
    color: '#6a8ec4',
    note: '世界面积最大 · 跨寒温带',
    ring: [
      [30, 60], [60, 70], [100, 72], [140, 68], [160, 62], [170, 55],
      [140, 50], [120, 52], [90, 50], [60, 55], [40, 52], [28, 56],
    ] as readonly LonLat[],
  },
  {
    key: 'br',
    name: '巴西',
    color: '#3f9a6a',
    note: '南半球大国 · 跨赤道热带',
    ring: [
      [-74, 5], [-60, 5], [-50, 0], [-40, -5], [-35, -15], [-40, -25],
      [-48, -30], [-55, -28], [-65, -20], [-72, -10], [-74, 0],
    ] as readonly LonLat[],
  },
  {
    key: 'kz',
    name: '哈萨克斯坦',
    color: '#c9a13a',
    note: '内陆国 · 与中国西北接壤',
    ring: [
      [48, 48], [55, 52], [70, 54], [82, 50], [85, 45], [80, 42],
      [70, 42], [58, 43], [50, 45],
    ] as readonly LonLat[],
  },
  {
    key: 'jp',
    name: '日本',
    color: '#c45a4a',
    note: '岛国 · 隔海相望 · 纬度相近',
    ring: [
      [129.5, 33], [131, 31.5], [135, 34], [139, 35], [141, 38], [145, 43],
      [142, 45], [140, 41], [136, 37], [132, 35], [130, 34],
    ] as readonly LonLat[],
  },
] as const;

export type CompareKey = (typeof COMPARE_COUNTRIES)[number]['key'];

/** 世界面积前四位（教材口径，百万 km²） */
export const AREA_RANK = [
  { name: '俄罗斯', area: 17.1, color: '#6a8ec4' },
  { name: '加拿大', area: 9.98, color: '#8a9ab0' },
  { name: '中国', area: 9.6, color: '#b23a38' },
  { name: '美国', area: 9.37, color: '#5f86a0' },
] as const;

// ───────────────────────── 噪声与示意地形 ─────────────────────────
export function hash2(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number): number {
  let sum = 0;
  let amp = 0.5;
  for (let i = 0; i < 4; i += 1) {
    sum += amp * valueNoise(x, y);
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 17.1;
    amp *= 0.5;
  }
  return sum;
}

export function pointInRing(lon: number, lat: number, ring: ReadonlyArray<LonLat>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi) inside = !inside;
  }
  return inside;
}

export function isInChina(lon: number, lat: number): boolean {
  if (pointInRing(lon, lat, CHINA_MAIN)) return true;
  for (const island of CHINA_ISLANDS) if (pointInRing(lon, lat, island)) return true;
  return false;
}

/** 示意海拔（米）：青藏高原西高东低 + 南北阶梯噪声（与 3D 场景同一公式） */
export function chinaHeightM(lon: number, lat: number): number {
  const u = (lon - 73) / 62;
  const v = (lat - 18) / 36;
  const plateau = Math.exp(-Math.pow((lon - 90) / 18, 2) - Math.pow((lat - 33) / 10, 2)) * 4800;
  const second = Math.exp(-Math.pow((lon - 105) / 16, 2) - Math.pow((lat - 35) / 14, 2)) * 1800;
  const hills = Math.exp(-Math.pow((lon - 115) / 12, 2) - Math.pow((lat - 28) / 10, 2)) * 700;
  const ne = Math.exp(-Math.pow((lon - 126) / 8, 2) - Math.pow((lat - 46) / 7, 2)) * 900;
  const n = fbm(u * 6.2, v * 5.4) * 420;
  const ridge =
    Math.exp(-Math.pow(lon - (80 + (lat - 30) * 0.9), 2) / 18) * 900 +
    Math.exp(-Math.pow(lon - (104 + (lat - 28) * 0.35), 2) / 10) * 700;
  let h = 80 + plateau + second * 0.7 + hills * 0.55 + ne * 0.45 + n + ridge * 0.35;
  h *= 0.35 + 0.65 * (1 - Math.max(0, (lon - 112) / 22));
  h += (1 - u) * 900;
  if (!isInChina(lon, lat)) return Math.min(h, -20) - 80;
  return Math.max(5, h);
}

export function stairLevel(h: number): 1 | 2 | 3 {
  if (h >= 4000) return 1;
  if (h >= 1000) return 2;
  return 3;
}

export const STAIR_INFO = [
  { level: 1 as const, name: '第一级阶梯', height: '4000 米以上', landform: '以青藏高原为主', color: '#7a4f9a' },
  { level: 2 as const, name: '第二级阶梯', height: '1000—2000 米', landform: '多高原和盆地', color: '#a07848' },
  { level: 3 as const, name: '第三级阶梯', height: '500 米以下', landform: '多平原和丘陵', color: '#5f9a58' },
] as const;

/** 三级阶梯分界示意山脉 */
export interface StairRange {
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
}

/** 三级阶梯分界示意山脉 */
export const STAIR_RANGES: {
  readonly first: readonly StairRange[];
  readonly second: readonly StairRange[];
} = {"first":[{"name":"昆仑山","lon":88,"lat":36},{"name":"祁连山","lon":100,"lat":38},{"name":"横断山","lon":99,"lat":28}],"second":[{"name":"大兴安岭","lon":122,"lat":48},{"name":"太行山","lon":113.5,"lat":37},{"name":"巫山","lon":110,"lat":31},{"name":"雪峰山","lon":110.5,"lat":27.5}]};

/** 五种地形占比（教材口径，山区 = 山地 + 高原 + 丘陵 ≈ 69% > 2/3） */
export const LANDFORM_SHARE = [
  { key: 'mountain', name: '山地', share: 33, color: '#8a6a4a' },
  { key: 'plateau', name: '高原', share: 26, color: '#a07848' },
  { key: 'basin', name: '盆地', share: 19, color: '#c9a13a' },
  { key: 'plain', name: '平原', share: 12, color: '#5f9a58' },
  { key: 'hill', name: '丘陵', share: 10, color: '#86a46f' },
] as const;

export type LandformKey = 'all' | 'plateau' | 'basin' | 'plain' | 'hill' | 'mountain';

/** 四大高原 / 四大盆地 / 三大平原 */
export const LANDFORM_PLACES = [
  { key: 'plateau', name: '青藏高原', lon: 88, lat: 33, note: '世界屋脊 · 平均海拔 4000 米以上', color: '#7a4f9a' },
  { key: 'plateau', name: '内蒙古高原', lon: 112, lat: 43, note: '第二级阶梯 · 坦荡开阔', color: '#a07848' },
  { key: 'plateau', name: '黄土高原', lon: 108, lat: 36, note: '第二级阶梯 · 沟壑纵横', color: '#c9a13a' },
  { key: 'plateau', name: '云贵高原', lon: 104, lat: 26, note: '第二级阶梯 · 崎岖不平', color: '#8a6a4a' },
  { key: 'basin', name: '塔里木盆地', lon: 83, lat: 39, note: '我国最大盆地', color: '#c9a13a' },
  { key: 'basin', name: '准噶尔盆地', lon: 86, lat: 45, note: '天山以北', color: '#c9a13a' },
  { key: 'basin', name: '柴达木盆地', lon: 94, lat: 37, note: '海拔最高的盆地', color: '#c9a13a' },
  { key: 'basin', name: '四川盆地', lon: 105, lat: 30.5, note: '紫色盆地 · 天府之国', color: '#c9a13a' },
  { key: 'plain', name: '东北平原', lon: 125, lat: 46, note: '我国最大平原 · 黑土地', color: '#5f9a58' },
  { key: 'plain', name: '华北平原', lon: 116, lat: 37, note: '黄淮海平原', color: '#5f9a58' },
  { key: 'plain', name: '长江中下游平原', lon: 116, lat: 31, note: '鱼米之乡', color: '#5f9a58' },
] as const;

export const EVEREST = { name: '珠穆朗玛峰', lon: 86.92, lat: 27.99, height: 8848.86 } as const;

/** 长江阶梯落差示意水电站（与 3D 场景 HYDRO_SITES 一致） */
export const HYDRO_SITES = [
  { id: 'source', name: '江源落差', lon: 94.5, lat: 33.2, note: '一→二阶梯' },
  { id: 'hengduan', name: '金沙江梯级', lon: 100.2, lat: 28.5, note: '横断深切' },
  { id: 'sanxia', name: '三峡电站', lon: 110.9, lat: 30.9, note: '二→三阶梯' },
  { id: 'gezhou', name: '葛洲坝', lon: 111.3, lat: 30.7, note: '下游梯级' },
] as const;

/** 长江干流示意折线（自西向东） */
export const YANGTZE_LINE: readonly LonLat[] = [
  [91.0, 33.4], [94.5, 33.2], [97.2, 31.6], [99.6, 28.6], [101.8, 26.6],
  [104.6, 28.7], [106.5, 29.6], [108.9, 30.8], [111.3, 30.7], [113.1, 29.5],
  [114.3, 30.6], [116.0, 29.8], [117.8, 31.2], [119.4, 32.2], [121.6, 31.4],
];

/** 黄河干流示意折线 */
export const YELLOW_LINE: readonly LonLat[] = [
  [96.0, 35.0], [98.8, 34.6], [100.8, 36.0], [103.8, 36.1], [105.9, 37.6],
  [106.9, 39.6], [108.6, 40.8], [110.4, 40.4], [111.2, 38.2], [110.4, 34.8],
  [112.4, 34.9], [114.6, 35.2], [117.0, 36.6], [118.9, 37.7],
];

// ───────────────────────── 人口与胡焕庸线 ─────────────────────────
/** 黑河—腾冲胡焕庸线端点 */
/** 黑河—腾冲胡焕庸线端点 */
export const HU_LINE: {
  readonly a: { readonly name: string; readonly lon: number; readonly lat: number };
  readonly b: { readonly name: string; readonly lon: number; readonly lat: number };
} = {"a":{"name":"黑河","lon":127.53,"lat":50.25},"b":{"name":"腾冲","lon":98.49,"lat":25.02}};

export function popDensity(lon: number, lat: number, year = 2020): number {
  if (!isInChina(lon, lat)) return 0;
  const se = Math.exp(-Math.pow((lon - 118) / 10, 2) - Math.pow((lat - 30) / 9, 2));
  const coast = Math.exp(-Math.pow((lon - 120) / 8, 2) - Math.pow((lat - 32) / 12, 2));
  const sichuan = Math.exp(-Math.pow((lon - 104) / 4, 2) - Math.pow((lat - 30.5) / 3, 2));
  const west = Math.exp(-Math.pow((lon - 90) / 14, 2) - Math.pow((lat - 35) / 10, 2));
  const noise = 0.55 + valueNoise(lon * 0.35, lat * 0.35) * 0.9;
  let d = (se * 420 + coast * 380 + sichuan * 260 + 18) * noise;
  d *= 1 - west * 0.85;
  const t = huSide(lon, lat);
  if (t < 0) d *= 0.12 + 0.2 * Math.max(0, 1 + t);
  const yearK = year >= 2020 ? 1 : year >= 2010 ? 0.92 : 0.85;
  return Math.max(1, d * yearK);
}

/** >0 东南侧，<0 西北侧（与 3D 场景 huSide 完全一致） */
export function huSide(lon: number, lat: number, offset = 0, angleDeg = 0): number {
  const ax = HU_LINE.a.lon;
  const ay = HU_LINE.a.lat;
  const bx = HU_LINE.b.lon;
  const by = HU_LINE.b.lat;
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const rdx = dx * c - dy * s;
  const rdy = dx * s + dy * c;
  const nx = -rdy;
  const ny = rdx;
  const px = lon - (mx + Math.cos(rad + Math.PI / 2) * offset * 0.4);
  const py = lat - (my + Math.sin(rad + Math.PI / 2) * offset * 0.4);
  return (px * nx + py * ny) / (Math.hypot(nx, ny) + 1e-9);
}

/** 胡焕庸线在当前 offset / angle 下的两个端点（延长到覆盖全图） */
export function huLineEnds(offset = 0, angleDeg = 0, halfLen = 42): { a: LonLat; b: LonLat } {
  const rad = (angleDeg * Math.PI) / 180;
  const mx = (HU_LINE.a.lon + HU_LINE.b.lon) / 2;
  const my = (HU_LINE.a.lat + HU_LINE.b.lat) / 2;
  const dx = HU_LINE.b.lon - HU_LINE.a.lon;
  const dy = HU_LINE.b.lat - HU_LINE.a.lat;
  const rdx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const rdy = dx * Math.sin(rad) + dy * Math.cos(rad);
  const cx = mx + Math.cos(rad + Math.PI / 2) * offset * 0.4;
  const cy = my + Math.sin(rad + Math.PI / 2) * offset * 0.4;
  const len = Math.hypot(rdx, rdy) || 1;
  const ux = rdx / len;
  const uy = rdy / len;
  return {
    a: [cx - ux * halfLen, cy - uy * halfLen],
    b: [cx + ux * halfLen, cy + uy * halfLen],
  };
}

export interface HuShares {
  /** 东南侧面积占比 0–1 */
  seAreaShare: number;
  /** 东南侧人口占比 0–1 */
  sePopShare: number;
  nwAreaShare: number;
  nwPopShare: number;
  /** 东南侧人口密度（人/km²） */
  seDensity: number;
  nwDensity: number;
}

/** 实时计算胡焕庸线两侧的面积与人口占比（与 3D 场景同一采样口径） */
export function huShares(year = 2020, offset = 0, angleDeg = 0, step = 0.85): HuShares {
  let seArea = 0;
  let nwArea = 0;
  let sePop = 0;
  let nwPop = 0;
  for (let lat = CN_BOX.lat0 + 0.4; lat <= CN_BOX.lat1 - 0.3; lat += step) {
    for (let lon = CN_BOX.lon0 + 0.5; lon <= CN_BOX.lon1 - 0.4; lon += step) {
      if (!isInChina(lon, lat)) continue;
      const d = popDensity(lon, lat, year);
      if (huSide(lon, lat, offset, angleDeg) >= 0) {
        seArea += 1;
        sePop += d;
      } else {
        nwArea += 1;
        nwPop += d;
      }
    }
  }
  const totalArea = seArea + nwArea || 1;
  const totalPop = sePop + nwPop || 1;
  return {
    seAreaShare: seArea / totalArea,
    sePopShare: sePop / totalPop,
    nwAreaShare: nwArea / totalArea,
    nwPopShare: nwPop / totalPop,
    seDensity: sePop / (seArea || 1),
    nwDensity: nwPop / (nwArea || 1),
  };
}

export type CensusYear = 2000 | 2010 | 2020;

export interface CensusInfo {
  readonly year: CensusYear;
  readonly label: string;
  /** 人口总量（亿） */
  readonly popYi: number;
  /** 占世界人口比重（%） */
  readonly worldShare: number;
  /** 人口密度（人/km²） */
  readonly density: number;
  /** 城镇化率（%） */
  readonly urban: number;
  /** 0–14 / 15–59 / 60 岁以上（%） */
  readonly age: { readonly young: number; readonly working: number; readonly old: number };
}

export const CENSUS: readonly CensusInfo[] = [
  { year: 2000, label: '五普', popYi: 12.95, worldShare: 21.1, density: 135, urban: 36.2, age: { young: 22.9, working: 66.8, old: 10.3 } },
  { year: 2010, label: '六普', popYi: 13.4, worldShare: 19.3, density: 140, urban: 49.9, age: { young: 16.6, working: 70.1, old: 13.3 } },
  { year: 2020, label: '七普', popYi: 14.12, worldShare: 18.0, density: 147, urban: 63.9, age: { young: 17.95, working: 63.35, old: 18.7 } },
];

export const CENSUS_BY_YEAR: ReadonlyMap<CensusYear, CensusInfo> = new Map(
  CENSUS.map((c) => [c.year, c] as const),
);

/** 1928—2020 人口总量（亿） */
export const POP_HISTORY = [
  { year: 1928, popYi: 4.7 },
  { year: 1949, popYi: 5.4 },
  { year: 1953, popYi: 5.9 },
  { year: 1964, popYi: 6.9 },
  { year: 1982, popYi: 10.0 },
  { year: 1990, popYi: 11.3 },
  { year: 2000, popYi: 12.95 },
  { year: 2010, popYi: 13.4 },
  { year: 2020, popYi: 14.12 },
] as const;

export const POLICY_TIMELINE = [
  { year: 1971, text: '开始推行计划生育' },
  { year: 1982, text: '计划生育定为基本国策' },
  { year: 2016, text: '全面二孩政策' },
  { year: 2021, text: '三孩生育政策' },
] as const;

/** 人口密度对比省对（与 3D comparePair 的 'XX-YY' 格式一致） */
export const COMPARE_PAIRS = [
  { key: 'JS-QH', a: 'JS', b: 'QH', note: '江苏 vs 青海 · 沿海与青藏高原' },
  { key: 'GD-XZ', a: 'GD', b: 'XZ', note: '广东 vs 西藏 · 珠三角与雪域高原' },
  { key: 'SD-XJ', a: 'SD', b: 'XJ', note: '山东 vs 新疆 · 东部与西北' },
  { key: 'HA-NM', a: 'HA', b: 'NM', note: '河南 vs 内蒙古 · 中原与草原' },
] as const;

export type ComparePairKey = (typeof COMPARE_PAIRS)[number]['key'];

/** 七普城镇化率（%），仅用于对比省读数 */
export const URBAN_RATE: Readonly<Record<string, number>> = {
  JS: 73.4,
  QH: 60.1,
  GD: 74.2,
  XZ: 35.7,
  SD: 63.1,
  XJ: 57.5,
  HA: 56.5,
  NM: 68.6,
};

export function parseComparePair(raw: unknown): { a: string; b: string } | null {
  if (typeof raw !== 'string') return null;
  const m = raw.toLowerCase().match(/^([a-z]{2})-([a-z]{2})$/);
  if (!m) return null;
  return { a: m[1].toUpperCase(), b: m[2].toUpperCase() };
}

// ───────────────────────── 民族 ─────────────────────────
export interface EthnicRegion {
  readonly key: string;
  readonly name: string;
  readonly lon: number;
  readonly lat: number;
  readonly color: string;
  readonly house: string;
  readonly note: string;
}

export const ETHNICS: readonly EthnicRegion[] = [
  { key: "zhuang", name: "壮族", lon: 108.3, lat: 23.2, color: "#3f9a6a", house: "bamboo", note: "广西 · 干栏式竹楼" },
  { key: "hui", name: "回族", lon: 106.3, lat: 38.5, color: "#c45a4a", house: "siheyuan", note: "宁夏等地 · 合院/清真寺" },
  { key: "uyghur", name: "维吾尔族", lon: 87.6, lat: 43.8, color: "#d4a24c", house: "siheyuan", note: "新疆 · 平顶土屋" },
  { key: "mongol", name: "蒙古族", lon: 111.7, lat: 43.5, color: "#6a8fc4", house: "yurt", note: "内蒙古 · 蒙古包" },
  { key: "tibetan", name: "藏族", lon: 91.1, lat: 29.7, color: "#8b5a2b", house: "diaofang", note: "青藏 · 碉房" },
  { key: "miao", name: "苗族", lon: 108.5, lat: 26.5, color: "#7a6ab0", house: "diaojiao", note: "湘黔 · 吊脚楼" },
  { key: "korean", name: "朝鲜族", lon: 129.2, lat: 42.9, color: "#4a9bb0", house: "siheyuan", note: "延边 · 温突民居" },
  { key: "dai", name: "傣族", lon: 100.8, lat: 21.9, color: "#3fbf8a", house: "bamboo", note: "西双版纳 · 竹楼" },
];

export type HouseKey = 'yurt' | 'bamboo' | 'diaofang' | 'diaojiao' | 'yaodong' | 'siheyuan';

export interface HouseDef {
  readonly key: HouseKey;
  readonly name: string;
  readonly ethnic: string;
  readonly climate: string;
  readonly feature: string;
  readonly material: string;
}

export const HOUSES: readonly HouseDef[] = [
  { key: 'yurt', name: '蒙古包', ethnic: '蒙古族', climate: '温带草原 · 冬寒多风', feature: '圆形拱顶 · 拆装方便 · 抗风保暖', material: '木架 + 毡子 + 皮绳' },
  { key: 'bamboo', name: '傣族竹楼', ethnic: '傣族', climate: '热带季风 · 湿热多雨', feature: '干栏式两层 · 架空防潮防虫', material: '竹子 + 木板 + 草排' },
  { key: 'diaofang', name: '藏族碉房', ethnic: '藏族', climate: '高原高寒 · 昼夜温差大', feature: '石砌平顶 · 墙体厚保温', material: '片石 + 泥土' },
  { key: 'diaojiao', name: '湘西吊脚楼', ethnic: '苗族 / 土家族', climate: '亚热带山区 · 潮湿多雨', feature: '依山临水 · 半干栏架空', material: '木构 + 青瓦' },
  { key: 'yaodong', name: '陕北窑洞', ethnic: '汉族', climate: '温带季风 · 黄土高原', feature: '冬暖夏凉 · 靠山挖筑', material: '黄土 + 石砌窑脸' },
  { key: 'siheyuan', name: '北京四合院', ethnic: '汉族', climate: '温带季风 · 四季分明', feature: '四面围合 · 坐北朝南 · 采光防风', material: '砖木 + 青瓦' },
];

export const HOUSE_BY_KEY: ReadonlyMap<string, HouseDef> = new Map(
  HOUSES.map((h) => [h.key, h] as const),
);

/** 七普 56 个民族人口（万人） */
export const ETHNIC_POP: readonly { readonly name: string; readonly popWan: number }[] = [
  { name: '汉族', popWan: 128631 },
  { name: '壮族', popWan: 1957 },
  { name: '回族', popWan: 1138 },
  { name: '维吾尔族', popWan: 1178 },
  { name: '苗族', popWan: 1107 },
  { name: '满族', popWan: 1042 },
  { name: '彝族', popWan: 871 },
  { name: '土家族', popWan: 835 },
  { name: '藏族', popWan: 706 },
  { name: '蒙古族', popWan: 629 },
  { name: '布依族', popWan: 358 },
  { name: '侗族', popWan: 349 },
  { name: '瑶族', popWan: 330 },
  { name: '白族', popWan: 209 },
  { name: '哈尼族', popWan: 173 },
  { name: '朝鲜族', popWan: 170 },
  { name: '黎族', popWan: 160 },
  { name: '哈萨克族', popWan: 156 },
  { name: '傣族', popWan: 132 },
  { name: '东乡族', popWan: 77.5 },
  { name: '傈僳族', popWan: 76.3 },
  { name: '畲族', popWan: 74.6 },
  { name: '仡佬族', popWan: 67.9 },
  { name: '拉祜族', popWan: 49.8 },
  { name: '佤族', popWan: 43.2 },
  { name: '水族', popWan: 41.2 },
  { name: '怒族', popWan: 3.75 },
  { name: '纳西族', popWan: 32.4 },
  { name: '羌族', popWan: 30.6 },
  { name: '土族', popWan: 29.0 },
  { name: '仫佬族', popWan: 27.7 },
  { name: '锡伯族', popWan: 19.2 },
  { name: '柯尔克孜族', popWan: 18.7 },
  { name: '撒拉族', popWan: 16.5 },
  { name: '景颇族', popWan: 14.8 },
  { name: '达斡尔族', popWan: 13.3 },
  { name: '布朗族', popWan: 10.7 },
  { name: '毛南族', popWan: 10.1 },
  { name: '塔吉克族', popWan: 5.1 },
  { name: '阿昌族', popWan: 4.4 },
  { name: '普米族', popWan: 4.3 },
  { name: '珞巴族', popWan: 0.42 },
  { name: '鄂温克族', popWan: 3.46 },
  { name: '京族', popWan: 3.31 },
  { name: '基诺族', popWan: 2.6 },
  { name: '保安族', popWan: 2.44 },
  { name: '德昂族', popWan: 2.24 },
  { name: '俄罗斯族', popWan: 1.59 },
  { name: '裕固族', popWan: 1.44 },
  { name: '乌孜别克族', popWan: 1.27 },
  { name: '门巴族', popWan: 1.13 },
  { name: '鄂伦春族', popWan: 0.87 },
  { name: '独龙族', popWan: 0.74 },
  { name: '赫哲族', popWan: 0.54 },
  { name: '塔塔尔族', popWan: 0.36 },
  { name: '高山族', popWan: 0.35 },
];

export const HAN_SHARE = 91.1;
export const MINORITY_SHARE = 8.9;

/** 七普 56 个民族人口（万人），按人口从多到少 */
export const ETHNIC_POP_SORTED: readonly { readonly name: string; readonly popWan: number }[] = [
  ...ETHNIC_POP,
].sort((a, b) => b.popWan - a.popWan);

/** 民族文字对照卡（藏 / 蒙 / 维 / 壮 / 朝） */
export const ETHNIC_SCRIPTS = [
  { key: 'tibetan', ethnic: '藏族', script: '藏文', sample: 'བཀྲ་ཤིས་བདེ་ལེགས', pinyin: '扎西德勒', meaning: '吉祥如意' },
  { key: 'mongol', ethnic: '蒙古族', script: '蒙古文', sample: 'ᠰᠠᠶᠢᠨ ᠪᠠᠢᠨ᠎ᠠ', pinyin: '赛音拜纳', meaning: '你好' },
  { key: 'uyghur', ethnic: '维吾尔族', script: '维吾尔文', sample: 'ياخشىمۇسىز', pinyin: '亚克西姆色孜', meaning: '你好' },
  { key: 'zhuang', ethnic: '壮族', script: '壮文', sample: 'Mwngz ndei', pinyin: '蒙内', meaning: '你好' },
  { key: 'korean', ethnic: '朝鲜族', script: '朝鲜文', sample: '안녕하세요', pinyin: '安宁哈塞哟', meaning: '你好' },
] as const;

export type ScriptKey = (typeof ETHNIC_SCRIPTS)[number]['key'];

/** 民族分布特点 */
export const ETHNIC_FEATURES = [
  { key: 'mix', name: '大杂居', note: '各民族交错分布在祖国的每一个角落' },
  { key: 'cluster', name: '小聚居', note: '少数民族在西南、西北、东北等地区相对集中' },
  { key: 'cross', name: '交错居住', note: '你中有我、我中有你，像石榴籽一样紧紧抱在一起' },
] as const;
