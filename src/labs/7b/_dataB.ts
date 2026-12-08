/** Wave 2-2D-B 共用静态数据（仅 japan / india / russia / mideast / westeurope） */

export const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'] as const;

export const JAPAN_ISLANDS = [
  { id: 'hokkaido', name: '北海道', lon: 142.5, lat: 43.2 },
  { id: 'honshu', name: '本州', lon: 138.2, lat: 36.5 },
  { id: 'shikoku', name: '四国', lon: 133.5, lat: 33.8 },
  { id: 'kyushu', name: '九州', lon: 131.2, lat: 33.1 },
] as const;

/** 示意剖面海拔（西→东，km） */
export function japanHonshuProfile(lat: number): ReadonlyArray<{ x: number; elev: number; label?: string }> {
  const tilt = (lat - 36) * 0.08;
  return [
    { x: 0, elev: 0.2, label: '日本海' },
    { x: 0.22, elev: 0.8 + tilt, label: '山地' },
    { x: 0.42, elev: 3.7 + tilt * 0.5, label: '富士山' },
    { x: 0.58, elev: 1.2 + tilt, label: '关东平原' },
    { x: 0.78, elev: -2.8, label: '海沟' },
    { x: 1, elev: -4.5, label: '太平洋俯冲带' },
  ];
}

export const JAPAN_QUAKES: ReadonlyArray<readonly [number, number, number, number]> = [
  [142.4, 38.1, 24, 2011],
  [141.2, 38.2, 18, 2011],
  [139.7, 35.7, 45, 2011],
  [138.5, 36.2, 32, 2024],
  [137.8, 34.5, 12, 1995],
  [136.2, 34.7, 38, 2023],
  [135.2, 33.5, 28, 2018],
  [133.8, 34.8, 55, 1946],
  [131.2, 33.2, 15, 2005],
  [129.0, 32.8, 22, 2024],
];

export const JAPAN_PYRAMID: Record<number, { young: number; work: number; old: number }> = {
  1950: { young: 35, work: 58, old: 7 },
  1980: { young: 24, work: 66, old: 10 },
  2000: { young: 15, work: 68, old: 17 },
  2024: { young: 11, work: 59, old: 30 },
  2050: { young: 10, work: 52, old: 38 },
  2070: { young: 9, work: 48, old: 43 },
};

export const JAPAN_RESOURCES = [
  { key: 'oil', label: '原油', from: '中东/东南亚' },
  { key: 'gas', label: '天然气', from: '澳洲/中东' },
  { key: 'coal', label: '煤炭', from: '澳州/北美' },
  { key: 'iron', label: '铁矿石', from: '澳州/巴西' },
  { key: 'all', label: '全部航线', from: '综合' },
] as const;

export function indiaTerrainBands(lon: number): ReadonlyArray<{ name: string; color: string; h: number }> {
  if (lon < 78) return [{ name: '喜马拉雅', color: '#8a9aaa', h: 6 }];
  if (lon < 82) return [{ name: '恒河平原', color: '#7aab68', h: 0.4 }];
  if (lon < 86) return [{ name: '德干高原', color: '#c4a878', h: 0.8 }];
  return [{ name: '东高西低半岛', color: '#b8a878', h: 0.6 }];
}

export const INDIA_POP_COMPARE = [
  { year: 1950, china: 554, india: 376 },
  { year: 1980, china: 982, india: 697 },
  { year: 2000, china: 1267, india: 1053 },
  { year: 2024, china: 1409, india: 1442 },
] as const;

export const MUMBAI_RAIN = [0, 0, 0, 1, 12, 52, 82, 68, 35, 8, 2, 0] as const;

export const INDIA_CROPS = [
  { key: 'rice', label: '水稻', color: '#4a8a48' },
  { key: 'wheat', label: '小麦', color: '#b8a040' },
  { key: 'both', label: '稻麦对比', color: '#6a9a58' },
] as const;

export const RUSSIA_ZONES = [
  { name: '东欧平原', lat: 55, elev: 0.3 },
  { name: '西西伯利亚平原', lat: 60, elev: 0.5 },
  { name: '中西伯利亚高原', lat: 62, elev: 0.9 },
  { name: '东西伯利亚山地', lat: 65, elev: 1.4 },
] as const;

export const RUSSIA_RIVERS = ['鄂毕河', '叶尼塞河', '勒拿河'] as const;

export const RUSSIA_CLIMATE = {
  moscow: { name: '莫斯科', tJan: -10, tJul: 19, rain: 707 },
  yakutsk: { name: '雅库茨克', tJan: -41, tJul: 19, rain: 236 },
} as const;

export const RUSSIA_ENERGY = [
  { key: 'rail', label: '西伯利亚大铁路' },
  { key: 'oil', label: '北线输油管道' },
  { key: 'gas', label: '西气东输/欧洲管线' },
  { key: 'lng', label: '亚马尔 LNG' },
  { key: 'all', label: '综合图层' },
] as const;

export const MIDEAST_STRAITS = [
  { key: 'overview', label: '全图', lon: 45, lat: 28 },
  { key: 'hormuz', label: '霍尔木兹海峡', lon: 56.3, lat: 26.6 },
  { key: 'suez', label: '苏伊士运河', lon: 32.3, lat: 30 },
  { key: 'bos', label: '土耳其海峡', lon: 29, lat: 41 },
] as const;

export const MIDEAST_OIL_ROUTES = [
  { key: 'cape', label: '好望角航线', color: '#e8a838' },
  { key: 'suez', label: '苏伊士运河', color: '#48b8d8' },
  { key: 'malacca', label: '马六甲航线', color: '#58c878' },
] as const;

export const MIDEAST_OIL_SHARE = [
  { label: '波斯湾储油', value: 48 },
  { label: '西亚产油', value: 31 },
  { label: '世界产量', value: 32 },
] as const;

export const WESTEUROPE_LANDMARKS = [
  { key: 'fjord', label: '挪威峡湾' },
  { key: 'alps', label: '阿尔卑斯' },
  { key: 'louvre', label: '卢浮宫' },
  { key: 'colosseum', label: '罗马斗兽场' },
  { key: 'train', label: '中欧班列终点' },
] as const;

export const WESTEUROPE_CAPS = [
  { sub: 'north', name: '奥斯陆', gdp: 8.2 },
  { sub: 'north', name: '斯德哥尔摩', gdp: 6.1 },
  { sub: 'west', name: '伦敦', gdp: 5.2 },
  { sub: 'west', name: '巴黎', gdp: 4.8 },
  { sub: 'central', name: '柏林', gdp: 5.5 },
  { sub: 'central', name: '华沙', gdp: 2.1 },
  { sub: 'south', name: '罗马', gdp: 3.4 },
  { sub: 'south', name: '马德里', gdp: 3.2 },
] as const;

export type WaveBQuizItem = {
  q: string;
  options: readonly string[];
  answer: number;
  hint?: string;
};

export const WAVE_B_QUIZZES: Record<string, readonly WaveBQuizItem[]> = {
  japan: [
    {
      q: '日本多火山、地震的主要原因是？',
      options: ['位于板块内部', '太平洋板块向亚欧板块俯冲', '地处赤道附近', '岛屿面积狭小'],
      answer: 1,
      hint: '环太平洋火山地震带上的俯冲带是震源集中区。',
    },
    {
      q: '日本由哪四大岛组成？',
      options: ['北海道、本州、四国、九州', '本州、冲绳、奄美、对马', '四国、九州、硫黄、北海道', '本州、台湾、千岛、库页'],
      answer: 0,
    },
    {
      q: '日本工业主要分布在？',
      options: ['内陆高原', '太平洋沿岸与濑户内海沿岸', '日本海沿岸山地', '北海道冻原带'],
      answer: 1,
    },
  ],
  india: [
    {
      q: '印度大部分地区属于什么气候？',
      options: ['温带海洋性气候', '热带季风气候', '热带雨林气候', '地中海气候'],
      answer: 1,
    },
    {
      q: '西南季风通常在哪几个月带来丰沛降水？',
      options: ['12—次年2月', '3—5月', '6—9月', '10—11月'],
      answer: 2,
    },
    {
      q: '印度人口总量近年与中国相比？',
      options: ['仍明显少于中国', '已超过中国', '不足中国一半', '两国人口相当且不再变化'],
      answer: 1,
    },
  ],
  russia: [
    {
      q: '俄罗斯亚洲部分地势总体特征？',
      options: ['北高南低', '南高北低', '西高东低', '东高西低'],
      answer: 1,
    },
    {
      q: '下列哪条河流自南向北注入北冰洋？',
      options: ['伏尔加河', '多瑙河', '勒拿河', '湄公河'],
      answer: 2,
    },
    {
      q: '西伯利亚大铁路大致走向？',
      options: ['南北向', '东西向横贯', '环绕北冰洋', '仅连接欧洲部分'],
      answer: 1,
    },
  ],
  mideast: [
    {
      q: '西亚被称为“三洲五海之地”，五海不包括？',
      options: ['里海', '黑海', '波罗的海', '红海'],
      answer: 2,
    },
    {
      q: '世界石油储量最集中的海域是？',
      options: ['波斯湾及其沿岸', '北冰洋', '加勒比海', '孟加拉湾'],
      answer: 0,
    },
    {
      q: '西亚农业常采用什么方式节约用水？',
      options: ['漫灌水田', '滴灌', '围湖造田', '捕捞替代种植'],
      answer: 1,
    },
  ],
  westeurope: [
    {
      q: '欧洲西部大部分地区的气候类型？',
      options: ['温带海洋性气候', '热带沙漠气候', '亚热带季风气候', '寒带苔原气候'],
      answer: 0,
    },
    {
      q: '温带海洋性气候适合发展的农业类型？',
      options: ['热带经济作物', '乳畜业', '水稻种植', '绿洲棉花'],
      answer: 1,
    },
    {
      q: '北大西洋暖流对西欧的影响主要是？',
      options: ['降温减湿', '增温增湿', '形成季风', '带来旱涝交替'],
      answer: 1,
    },
  ],
};

export function westEuropeProfile(lon: number): ReadonlyArray<{ x: number; elev: number; label?: string }> {
  const north = lon < 5 ? 1.2 : lon < 12 ? 0.4 : 0.6;
  const alps = lon > 6 && lon < 12 ? 3.2 : north;
  return [
    { x: 0, elev: north, label: '斯堪的纳维亚' },
    { x: 0.35, elev: 0.2, label: '波德平原' },
    { x: 0.55, elev: alps, label: '阿尔卑斯' },
    { x: 0.78, elev: 0.35, label: '西欧平原' },
    { x: 1, elev: 0.8, label: '伊比利亚' },
  ];
}