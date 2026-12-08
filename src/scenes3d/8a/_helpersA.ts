/**
 * Batch A 私有辅助：中国沙盘投影、疆域轮廓、34 省示意块、海拔/人口/民族示意数据。
 * 仅供 territory/provinces/huline/ethnic/steps 使用，勿被其他并行批次引用。
 */
import * as THREE from 'three';
import { ExtrudeGeometry, Shape } from 'three';
import { fbm, valueNoise } from '@/components/three/terrainUtils';

export type LonLat = readonly [lon: number, lat: number];

export const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
export const bool = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;
export const str = <T extends string>(value: unknown, fallback: T): T =>
  typeof value === 'string' && value ? (value as T) : fallback;

export const isDarkTheme = (): boolean =>
  typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

const COS_LAT_35 = Math.cos((35 * Math.PI) / 180);

/** 中国示意投影框（经纬度 → 沙盘世界坐标） */
export const CN_BOX = {
  lon0: 73,
  lon1: 135,
  lat0: 18,
  lat1: 54,
  world: 28,
} as const;

/** 南北沙盘跨度：按 cos(35°) 校正等距圆柱东西/南北纵横比 */
export const CN_SAND_DEPTH =
  CN_BOX.world * ((CN_BOX.lat1 - CN_BOX.lat0) / ((CN_BOX.lon1 - CN_BOX.lon0) * COS_LAT_35));

export function lonLatToSand(lon: number, lat: number): [number, number] {
  const u = (lon - CN_BOX.lon0) / (CN_BOX.lon1 - CN_BOX.lon0);
  const v = (lat - CN_BOX.lat0) / (CN_BOX.lat1 - CN_BOX.lat0);
  const x = (u - 0.5) * CN_BOX.world;
  const z = (0.5 - v) * CN_SAND_DEPTH;
  return [x, z];
}

export function sandToLonLat(x: number, z: number): [number, number] {
  const u = x / CN_BOX.world + 0.5;
  const v = 0.5 - z / CN_SAND_DEPTH;
  return [CN_BOX.lon0 + u * (CN_BOX.lon1 - CN_BOX.lon0), CN_BOX.lat0 + v * (CN_BOX.lat1 - CN_BOX.lat0)];
}

export const CHINA_MAIN: LonLat[] = [[107.97,21.51],[107.01,21.89],[106.59,22.32],[106.34,22.86],[105.55,23.07],[104.81,23.01],[104.05,22.75],[103.36,22.75],[102.83,22.59],[102.09,22.41],[101.54,22.21],[101.76,21.28],[101.25,21.2],[101.08,21.76],[100.1,21.62],[99.3,22.1],[99.51,22.96],[98.8,23.52],[98.56,24.1],[97.71,24.23],[97.71,25.03],[98.4,25.68],[98.71,26.43],[98.45,27.66],[97.93,28.31],[97.43,28.35],[96.39,28.37],[96.47,29.02],[96.23,29.25],[95.39,29.04],[94.29,29.14],[93.16,28.49],[92.48,27.85],[91.63,27.76],[90.96,28],[90.1,28.3],[89.03,27.52],[88.58,28.09],[87.68,27.82],[86.62,28.1],[86,27.91],[85.16,28.59],[84.23,28.91],[83.16,29.61],[81.42,30.34],[80.41,30.51],[79.79,30.97],[78.95,31.34],[78.69,31.81],[78.41,32.56],[79.17,32.5],[79.12,33.11],[78.73,34.01],[78.33,34.61],[77.85,35.46],[76.73,35.68],[75.94,36.02],[75.57,36.76],[74.6,37.04],[74.89,37.23],[74.9,37.83],[74.13,38.66],[73.81,38.97],[73.91,39.61],[74.61,40.27],[75.52,40.63],[76.32,40.35],[77.18,41.01],[78.74,41.56],[80.21,42.19],[80.55,42.91],[80.73,43.27],[80.35,44.33],[80,44.8],[81.04,45.17],[82.4,45.16],[82.32,45.6],[83.19,47.19],[84.72,46.94],[85.67,47.34],[86.06,48.42],[86.94,49.1],[87.82,49.08],[88.05,48.67],[88.68,48.17],[89.73,47.85],[90.35,47.6],[90.99,46.75],[90.89,45.92],[90.95,45.22],[92.43,45.01],[94.5,44.47],[95.57,43.89],[96.63,42.74],[100.77,42.59],[103.07,42.01],[105.12,41.66],[107.09,42.32],[109.44,42.46],[110.71,43.07],[111.77,43.66],[111.4,44.37],[112.41,45.06],[113.88,44.9],[114.74,45.42],[116.24,45.8],[116.98,46.36],[117.74,46.52],[118.96,46.74],[119.86,46.91],[119.16,47.53],[118.15,48.03],[117.07,47.81],[115.81,47.74],[116.03,48.84],[117.81,49.51],[119.16,50.41],[119.81,51.27],[120.52,52.62],[122.09,53.45],[123.61,53.55],[124.97,53.2],[125.87,52.87],[126.2,52.48],[126.65,51.78],[126.91,51.17],[127.4,50.3],[128.53,49.59],[129.31,49.35],[130.55,48.86],[130.85,47.93],[132.48,47.71],[133.84,48.27],[134.59,47.98],[134.26,47.38],[133.96,46.61],[133.65,45.95],[133.19,45.49],[132.18,45.2],[131.27,44.94],[131.17,43.7],[131.11,43.06],[130.42,42.73],[130.25,42.87],[129.77,42.71],[129.25,42.36],[128.31,42.03],[128.26,41.51],[127.18,41.53],[126.7,41.69],[126.07,40.97],[125.19,40.59],[124.35,40.01],[122.96,39.62],[121.63,38.95],[121.68,39.11],[121.41,39.62],[122.27,40.54],[121,40.75],[119.04,39.22],[117.61,38.85],[119.04,37.78],[119.89,37.25],[121.39,37.58],[122.67,37.4],[122.22,36.88],[120.8,36.61],[120.35,36.08],[120.06,35.86],[119.17,34.85],[120.51,33.64],[121.45,32.15],[120.97,31.87],[120.75,31.92],[121.53,30.84],[120.26,30.26],[122.02,29.89],[121.85,29.13],[121.66,28.85],[121.15,28.33],[120.66,27.64],[119.97,26.59],[119.59,26.73],[119.46,26.05],[119.55,25.7],[119.24,25.31],[118.69,24.78],[117.84,24.47],[117.47,23.84],[117.03,23.62],[116.47,22.95],[115.5,22.72],[114.59,22.7],[114.05,22.54],[113.52,23.1],[113.59,22.35],[113.27,22.09],[112.5,21.82],[112.02,21.84],[111.15,21.48],[110.41,21.34],[110.51,20.52],[109.95,20.48],[109.92,21.38],[109.22,21.44],[108.61,21.77],[108.32,21.69]];
export const CHINA_ISLANDS: LonLat[][] = [[[110.89,19.99],[111,19.77],[110.82,19.56],[110.57,19.17],[110.52,18.97],[110.4,18.7],[110.25,18.66],[110.07,18.48],[109.97,18.42],[109.7,18.26],[109.52,18.22],[109.18,18.33],[108.7,18.54],[108.64,18.91],[108.69,19.34],[109.06,19.61],[109.22,19.76],[109.26,19.88],[109.51,19.9],[109.91,19.96],[110.21,20.06],[110.39,20.02],[110.59,19.98],[110.65,20.14],[110.81,20.02]],[[119.82,25.46],[119.7,25.43],[119.72,25.55],[119.72,25.64],[119.8,25.62],[119.84,25.59],[119.81,25.51],[119.82,25.46]],[[121.86,31.49],[121.52,31.55],[121.23,31.76],[121.34,31.8],[121.49,31.69],[121.58,31.64],[121.85,31.53]],[[110.39,21.09],[110.52,21.08],[110.54,21.02],[110.42,21.01],[110.28,21],[110.31,21.07]],[[112.79,21.6],[112.74,21.62],[112.71,21.7],[112.78,21.77],[112.86,21.75],[112.8,21.7]]];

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

/** 示意海拔（米）：青藏高原西高东低 + 南北阶梯噪声 */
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

export function heightToSandY(h: number, exaggerate = 1): number {
  return (Math.max(h, 0) / 5000) * 4.2 * exaggerate;
}

export type ProvGroup = 'province' | 'autonomous' | 'municipality' | 'sar';

export interface ProvinceDef {
  id: string;
  name: string;
  abbr: string;
  capital: string;
  lon: number;
  lat: number;
  group: ProvGroup;
  coastal: boolean;
  yangtze: boolean;
  yellow: boolean;
  area: number;
  ring: LonLat[];
  color: string;
}

const GROUP_COLOR: Record<ProvGroup, string> = {
  province: '#d9b57a',
  autonomous: '#7fad7a',
  municipality: '#c97a6a',
  sar: '#6a92c4',
};

const PROV_RAW = [{"id":"BJ","name":"北京","abbr":"京","capital":"北京","lon":116.4,"lat":39.9,"group":"municipality","coastal":false,"yangtze":false,"yellow":false,"area":1.6,"ring":[[116.83,39.97],[116.72,40.15],[116.5,40.27],[116.23,40.27],[115.99,40.15],[115.86,39.93],[115.91,39.69],[116.12,39.5],[116.44,39.43],[116.65,39.64],[116.81,39.78],[116.83,39.97]]},{"id":"TJ","name":"天津","abbr":"津","capital":"天津","lon":117.2,"lat":39.1,"group":"municipality","coastal":true,"yangtze":false,"yellow":false,"area":1.2,"ring":[[117.73,39.22],[117.48,39.49],[117.09,39.4],[116.84,39.26],[116.78,39.01],[116.98,38.79],[117.33,38.74],[117.63,38.91],[117.73,39.22]]},{"id":"HE","name":"河北","abbr":"冀","capital":"石家庄","lon":114.5,"lat":38,"group":"province","coastal":true,"yangtze":false,"yellow":true,"area":19,"ring":[[115.46,38.27],[115.03,38.72],[114.31,38.85],[113.63,38.57],[113.32,38],[113.87,37.59],[114.35,37.34],[114.95,37.39],[115.38,37.75],[115.46,38.27]]},{"id":"SX","name":"山西","abbr":"晋","capital":"太原","lon":112.5,"lat":37.9,"group":"province","coastal":false,"yangtze":false,"yellow":true,"area":15.6,"ring":[[113.27,38.17],[112.94,38.5],[112.4,38.61],[111.86,38.46],[111.53,38.06],[111.56,37.57],[111.97,37.17],[112.62,37.04],[113.01,37.45],[113.28,37.77],[113.27,38.17]]},{"id":"NM","name":"内蒙古","abbr":"蒙","capital":"呼和浩特","lon":111.7,"lat":40.8,"group":"autonomous","coastal":true,"yangtze":false,"yellow":true,"area":118,"ring":[[113.82,41.68],[112.51,41.93],[111.59,42.16],[110.62,41.95],[109.92,41.33],[109.75,40.48],[110.22,39.67],[111.22,39.16],[112.46,39.16],[113.54,39.7],[114.09,40.65],[113.82,41.68]]},{"id":"LN","name":"辽宁","abbr":"辽","capital":"沈阳","lon":123.4,"lat":41.8,"group":"province","coastal":true,"yangtze":false,"yellow":false,"area":14.8,"ring":[[124.23,42.21],[123.63,42.57],[122.84,42.5],[122.34,41.99],[122.76,41.49],[123.22,41.2],[123.84,41.25],[124.24,41.65],[124.23,42.21]]},{"id":"JL","name":"吉林","abbr":"吉","capital":"长春","lon":125.3,"lat":43.9,"group":"province","coastal":true,"yangtze":false,"yellow":false,"area":18.7,"ring":[[126.05,44.33],[125.53,44.64],[124.85,44.61],[124.34,44.24],[124.25,43.66],[124.67,43.16],[125.42,42.98],[125.89,43.46],[126.15,43.85],[126.05,44.33]]},{"id":"HL","name":"黑龙江","abbr":"黑","capital":"哈尔滨","lon":126.6,"lat":45.8,"group":"province","coastal":true,"yangtze":false,"yellow":false,"area":47.3,"ring":[[127.47,46.38],[126.89,46.71],[126.13,46.71],[125.48,46.34],[125.23,45.72],[125.51,45.08],[126.24,44.67],[127.18,44.68],[127.96,45.14],[128.25,45.89],[127.47,46.38]]},{"id":"SH","name":"上海","abbr":"沪","capital":"上海","lon":121.5,"lat":31.2,"group":"municipality","coastal":true,"yangtze":true,"yellow":false,"area":0.6,"ring":[[121.84,31.46],[121.61,31.58],[121.33,31.58],[121.22,31.37],[121.13,31.23],[121.16,31.06],[121.3,30.92],[121.52,30.87],[121.76,30.92],[121.93,31.07],[121.97,31.27],[121.84,31.46]]},{"id":"JS","name":"江苏","abbr":"苏","capital":"南京","lon":118.8,"lat":32,"group":"province","coastal":true,"yangtze":true,"yellow":true,"area":10.7,"ring":[[119.34,32.47],[118.75,32.66],[118.15,32.46],[117.89,31.96],[118.17,31.45],[118.85,31.23],[119.3,31.65],[119.51,32.03],[119.34,32.47]]},{"id":"ZJ","name":"浙江","abbr":"浙","capital":"杭州","lon":120.2,"lat":30.3,"group":"province","coastal":true,"yangtze":true,"yellow":false,"area":10.6,"ring":[[120.63,30.74],[120.17,30.88],[119.68,30.75],[119.4,30.39],[119.49,29.95],[119.93,29.65],[120.54,29.64],[121.03,29.95],[121.15,30.46],[120.63,30.74]]},{"id":"AH","name":"安徽","abbr":"皖","capital":"合肥","lon":117.3,"lat":31.9,"group":"province","coastal":false,"yangtze":true,"yellow":true,"area":14,"ring":[[117.87,32.57],[117.26,32.74],[116.84,32.36],[116.56,32.07],[116.54,31.68],[116.83,31.35],[117.33,31.21],[117.87,31.33],[118.22,31.69],[118.23,32.17],[117.87,32.57]]},{"id":"FJ","name":"福建","abbr":"闽","capital":"福州","lon":119.3,"lat":26.1,"group":"province","coastal":true,"yangtze":false,"yellow":false,"area":12.4,"ring":[[119.74,26.7],[119.25,26.82],[118.74,26.71],[118.38,26.39],[118.29,25.95],[118.79,25.71],[119.13,25.53],[119.56,25.52],[119.94,25.71],[120.15,26.04],[120.08,26.42],[119.74,26.7]]},{"id":"JX","name":"江西","abbr":"赣","capital":"南昌","lon":115.9,"lat":28.7,"group":"province","coastal":false,"yangtze":true,"yellow":false,"area":16.7,"ring":[[116.27,29.31],[115.61,29.37],[115.06,29.02],[114.98,28.45],[115.46,27.98],[116.25,27.92],[116.88,28.33],[116.97,28.99],[116.27,29.31]]},{"id":"SD","name":"山东","abbr":"鲁","capital":"济南","lon":117,"lat":36.7,"group":"province","coastal":true,"yangtze":false,"yellow":true,"area":15.8,"ring":[[117.41,37.51],[116.76,37.27],[116.32,37.03],[116.17,36.61],[116.41,36.18],[116.97,35.98],[117.59,36.11],[117.97,36.54],[117.91,37.08],[117.41,37.51]]},{"id":"HA","name":"河南","abbr":"豫","capital":"郑州","lon":113.7,"lat":34.8,"group":"province","coastal":false,"yangtze":false,"yellow":true,"area":16.7,"ring":[[114.01,35.56],[113.37,35.59],[112.81,35.3],[112.57,34.8],[113.07,34.44],[113.45,34.19],[113.97,34.16],[114.43,34.39],[114.64,34.8],[114.49,35.25],[114.01,35.56]]},{"id":"HB","name":"湖北","abbr":"鄂","capital":"武汉","lon":114.3,"lat":30.6,"group":"province","coastal":false,"yangtze":true,"yellow":false,"area":18.6,"ring":[[114.52,31.31],[113.98,31.32],[113.51,31.09],[113.25,30.68],[113.33,30.21],[113.73,29.83],[114.35,29.68],[114.77,30.08],[115.09,30.35],[115.18,30.73],[114.98,31.1],[114.52,31.31]]},{"id":"HN","name":"湖南","abbr":"湘","capital":"长沙","lon":113,"lat":28.2,"group":"province","coastal":false,"yangtze":true,"yellow":false,"area":21.2,"ring":[[113.14,28.86],[112.49,28.77],[112.08,28.32],[112.2,27.76],[112.83,27.41],[113.61,27.52],[114.09,28.05],[113.93,28.72],[113.14,28.86]]},{"id":"GD","name":"广东","abbr":"粤","capital":"广州","lon":113.3,"lat":23.1,"group":"province","coastal":true,"yangtze":false,"yellow":false,"area":18,"ring":[[113.41,23.94],[112.67,23.83],[112.18,23.35],[112.57,22.84],[112.93,22.51],[113.52,22.43],[114.05,22.68],[114.26,23.16],[114.02,23.65],[113.41,23.94]]},{"id":"GX","name":"广西","abbr":"桂","capital":"南宁","lon":108.3,"lat":22.8,"group":"autonomous","coastal":true,"yangtze":false,"yellow":false,"area":23.7,"ring":[[108.33,23.63],[107.68,23.51],[107.22,23.1],[107.16,22.54],[107.54,22.04],[108.26,21.8],[108.8,22.23],[109.17,22.55],[109.23,23.01],[108.92,23.43],[108.33,23.63]]},{"id":"HI","name":"海南","abbr":"琼","capital":"海口","lon":110.3,"lat":20,"group":"province","coastal":true,"yangtze":false,"yellow":false,"area":3.5,"ring":[[110.28,20.41],[109.99,20.35],[109.77,20.17],[109.72,19.92],[109.85,19.67],[110.14,19.51],[110.51,19.5],[110.84,19.66],[111.01,19.94],[110.74,20.18],[110.56,20.35],[110.28,20.41]]},{"id":"CQ","name":"重庆","abbr":"渝","capital":"重庆","lon":106.5,"lat":29.6,"group":"municipality","coastal":false,"yangtze":true,"yellow":false,"area":8.2,"ring":[[106.41,30.28],[105.8,30.04],[105.88,29.55],[106.09,29.2],[106.57,29.06],[107.06,29.25],[107.24,29.66],[106.99,30.08],[106.41,30.28]]},{"id":"SC","name":"四川","abbr":"川","capital":"成都","lon":104.1,"lat":30.7,"group":"province","coastal":false,"yangtze":true,"yellow":false,"area":48.6,"ring":[[103.84,31.81],[102.95,31.45],[102.54,30.69],[102.87,29.88],[103.82,29.41],[104.68,29.92],[105.24,30.38],[105.29,31.04],[104.76,31.6],[103.84,31.81]]},{"id":"GZ","name":"贵州","abbr":"黔","capital":"贵阳","lon":106.7,"lat":26.6,"group":"province","coastal":false,"yangtze":true,"yellow":false,"area":17.6,"ring":[[106.48,27.27],[106,27.06],[105.75,26.65],[105.86,26.18],[106.32,25.85],[106.96,25.78],[107.55,26.04],[107.85,26.54],[107.37,26.93],[107.01,27.21],[106.48,27.27]]},{"id":"YN","name":"云南","abbr":"滇","capital":"昆明","lon":102.7,"lat":25,"group":"province","coastal":false,"yangtze":false,"yellow":false,"area":39.4,"ring":[[102.22,26.15],[101.87,25.52],[101.59,25.1],[101.65,24.59],[102.07,24.18],[102.74,24],[103.46,24.14],[103.98,24.58],[104.11,25.2],[103.79,25.79],[103.08,26.17],[102.22,26.15]]},{"id":"XZ","name":"西藏","abbr":"藏","capital":"拉萨","lon":91.1,"lat":29.7,"group":"autonomous","coastal":false,"yangtze":true,"yellow":false,"area":122.8,"ring":[[90.27,31.28],[89,30.39],[88.92,29],[90.16,27.94],[91.74,28.48],[92.73,29.17],[92.82,30.25],[91.85,31.1],[90.27,31.28]]},{"id":"SN","name":"陕西","abbr":"陕","capital":"西安","lon":108.9,"lat":34.3,"group":"province","coastal":false,"yangtze":false,"yellow":true,"area":20.6,"ring":[[108.47,34.98],[107.98,34.62],[107.89,34.07],[108.3,33.59],[109.02,33.42],[109.75,33.66],[110.11,34.24],[109.58,34.69],[109.11,34.97],[108.47,34.98]]},{"id":"GS","name":"甘肃","abbr":"甘","capital":"兰州","lon":103.8,"lat":36.1,"group":"province","coastal":false,"yangtze":false,"yellow":true,"area":42.6,"ring":[[103.25,36.84],[102.74,36.46],[102.62,35.9],[102.96,35.36],[103.67,35.08],[104.49,35.17],[105.1,35.65],[105.25,36.35],[104.82,37],[103.96,37.34],[103.25,36.84]]},{"id":"QH","name":"青海","abbr":"青","capital":"西宁","lon":101.8,"lat":36.6,"group":"province","coastal":false,"yangtze":true,"yellow":true,"area":72.2,"ring":[[100.77,37.78],[100.06,37.18],[99.87,36.34],[100.8,35.88],[101.44,35.53],[102.26,35.49],[103,35.83],[103.41,36.45],[103.32,37.18],[102.71,37.78],[101.75,38.02],[100.77,37.78]]},{"id":"NX","name":"宁夏","abbr":"宁","capital":"银川","lon":106.3,"lat":38.5,"group":"autonomous","coastal":false,"yangtze":false,"yellow":true,"area":6.6,"ring":[[105.87,38.93],[105.57,38.57],[105.7,38.13],[106.21,37.88],[106.81,38],[107.14,38.42],[106.76,38.79],[106.37,38.98],[105.87,38.93]]},{"id":"XJ","name":"新疆","abbr":"新","capital":"乌鲁木齐","lon":87.6,"lat":43.8,"group":"autonomous","coastal":false,"yangtze":false,"yellow":false,"area":166,"ring":[[86.24,44.96],[85.51,44.02],[85.73,42.88],[86.9,42.09],[88.51,42.07],[89.81,42.9],[90.13,44.23],[89.24,45.46],[87.49,45.97],[86.24,44.96]]},{"id":"TW","name":"台湾","abbr":"台","capital":"台北","lon":121.5,"lat":25,"group":"province","coastal":true,"yangtze":false,"yellow":false,"area":3.6,"ring":[[121,25.38],[120.79,25.08],[121.06,24.81],[121.27,24.63],[121.6,24.58],[121.91,24.69],[122.09,24.94],[122.05,25.23],[121.78,25.46],[121.38,25.52],[121,25.38]]},{"id":"HK","name":"香港","abbr":"港","capital":"香港","lon":114.2,"lat":22.3,"group":"sar","coastal":true,"yangtze":false,"yellow":false,"area":0.1,"ring":[[113.92,22.49],[113.82,22.34],[113.84,22.16],[113.99,22.02],[114.21,21.96],[114.36,22.11],[114.48,22.2],[114.52,22.34],[114.45,22.48],[114.29,22.57],[114.09,22.58],[113.92,22.49]]},{"id":"MO","name":"澳门","abbr":"澳","capital":"澳门","lon":113.5,"lat":22.2,"group":"sar","coastal":true,"yangtze":false,"yellow":false,"area":0.03,"ring":[[113.25,22.34],[113.19,22.16],[113.31,21.99],[113.56,21.93],[113.79,22.03],[113.86,22.25],[113.72,22.45],[113.44,22.51],[113.25,22.34]]}] as const;

export const PROVINCES: readonly ProvinceDef[] = PROV_RAW.map((p) => ({
  ...p,
  group: p.group as ProvGroup,
  ring: [...p.ring] as LonLat[],
  color: GROUP_COLOR[p.group as ProvGroup],
}));

export function extrudeLonLatRing(
  ring: ReadonlyArray<LonLat>,
  depth = 0.28,
  bevel = 0.03,
): ExtrudeGeometry {
  const shape = new Shape();
  ring.forEach(([lon, lat], i) => {
    const [x, z] = lonLatToSand(lon, lat);
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  const geo = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 2,
    curveSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export function buildChinaBaseMesh(depth = 0.22, color = '#cbb892'): THREE.Mesh {
  const geo = extrudeLonLatRing(CHINA_MAIN, depth, 0.02);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.82,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** 四至 */
export const EXTREMES = [
  { key: 'north', name: '漠河', lon: 122.37, lat: 53.48, note: '最北 · 53°N' },
  { key: 'south', name: '曾母暗沙', lon: 112.33, lat: 3.97, note: '最南 · 约 4°N' },
  { key: 'west', name: '帕米尔', lon: 73.5, lat: 39.4, note: '最西 · 73°E' },
  { key: 'east', name: '黑龙江乌苏里江汇合', lon: 135.08, lat: 48.45, note: '最东 · 135°E' },
] as const;

export const NEIGHBORS = [
  { name: '俄罗斯', lon: 110, lat: 55 },
  { name: '蒙古', lon: 105, lat: 46 },
  { name: '朝鲜', lon: 127, lat: 40.2 },
  { name: '越南', lon: 105, lat: 20 },
  { name: '老挝', lon: 102, lat: 20.5 },
  { name: '缅甸', lon: 97, lat: 22 },
  { name: '印度', lon: 88, lat: 27 },
  { name: '不丹', lon: 90, lat: 27.5 },
  { name: '尼泊尔', lon: 85, lat: 28.5 },
  { name: '巴基斯坦', lon: 74, lat: 35 },
  { name: '阿富汗', lon: 71, lat: 37 },
  { name: '塔吉克', lon: 73, lat: 39 },
  { name: '吉尔吉斯', lon: 74, lat: 41 },
  { name: '哈萨克', lon: 80, lat: 46 },
] as const;

export const SEAS = [
  { key: 'bohai', name: '渤海', lon: 119.5, lat: 38.5, color: '#3f7fa8' },
  { key: 'yellow', name: '黄海', lon: 123, lat: 35, color: '#4f90b4' },
  { key: 'east', name: '东海', lon: 124, lat: 28, color: '#3f86b8' },
  { key: 'south', name: '南海', lon: 114, lat: 15, color: '#2f6f9c' },
] as const;

/** 黑河—腾冲胡焕庸线端点 */
export const HU_LINE = {
  a: { name: '黑河', lon: 127.53, lat: 50.25 },
  b: { name: '腾冲', lon: 98.49, lat: 25.02 },
} as const;

/** 示意人口密度（人/km²） */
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

/** >0 东南侧，<0 西北侧 */
export function huSide(lon: number, lat: number, offset = 0, angleDeg = 0): number {
  const ax = HU_LINE.a.lon;
  const ay = HU_LINE.a.lat;
  const bx = HU_LINE.b.lon;
  const by = HU_LINE.b.lat;
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  let dx = bx - ax;
  let dy = by - ay;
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

export interface EthnicRegion {
  key: string;
  name: string;
  lon: number;
  lat: number;
  color: string;
  house: string;
  note: string;
}

export const ETHNICS: readonly EthnicRegion[] = [
  { key: 'zhuang', name: '壮族', lon: 108.3, lat: 23.2, color: '#3f9a6a', house: 'bamboo', note: '广西 · 干栏式竹楼' },
  { key: 'hui', name: '回族', lon: 106.3, lat: 38.5, color: '#c45a4a', house: 'siheyuan', note: '宁夏等地 · 合院/清真寺' },
  { key: 'uyghur', name: '维吾尔族', lon: 87.6, lat: 43.8, color: '#d4a24c', house: 'siheyuan', note: '新疆 · 平顶土屋' },
  { key: 'mongol', name: '蒙古族', lon: 111.7, lat: 43.5, color: '#6a8fc4', house: 'yurt', note: '内蒙古 · 蒙古包' },
  { key: 'tibetan', name: '藏族', lon: 91.1, lat: 29.7, color: '#8b5a2b', house: 'diaofang', note: '青藏 · 碉房' },
  { key: 'miao', name: '苗族', lon: 108.5, lat: 26.5, color: '#7a6ab0', house: 'diaojiao', note: '湘黔 · 吊脚楼' },
  { key: 'korean', name: '朝鲜族', lon: 129.2, lat: 42.9, color: '#4a9bb0', house: 'siheyuan', note: '延边 · 温突民居' },
  { key: 'dai', name: '傣族', lon: 100.8, lat: 21.9, color: '#3fbf8a', house: 'bamboo', note: '西双版纳 · 竹楼' },
];

export const HOUSES = [
  { key: 'yurt', name: '蒙古包', ethnic: '蒙古族' },
  { key: 'bamboo', name: '傣族竹楼', ethnic: '傣族' },
  { key: 'diaofang', name: '藏族碉房', ethnic: '藏族' },
  { key: 'diaojiao', name: '湘西吊脚楼', ethnic: '苗/土家' },
  { key: 'yaodong', name: '陕北窑洞', ethnic: '汉族' },
  { key: 'siheyuan', name: '北京四合院', ethnic: '汉族' },
] as const;

/** 三级阶梯分界示意山脉 */
export const STAIR_RANGES = {
  first: [
    { name: '昆仑山', lon: 88, lat: 36 },
    { name: '祁连山', lon: 100, lat: 38 },
    { name: '横断山', lon: 99, lat: 28 },
  ],
  second: [
    { name: '大兴安岭', lon: 122, lat: 48 },
    { name: '太行山', lon: 113.5, lat: 37 },
    { name: '巫山', lon: 110, lat: 31 },
    { name: '雪峰山', lon: 110.5, lat: 27.5 },
  ],
} as const;

export function stairLevel(h: number): 1 | 2 | 3 {
  if (h >= 4000) return 1;
  if (h >= 1000) return 2;
  return 3;
}

export function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = mesh.material
      ? Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material]
      : [];
    for (const mat of mats) {
      for (const value of Object.values(mat)) {
        if (value && (value as THREE.Texture).isTexture) (value as THREE.Texture).dispose();
      }
      mat.dispose();
    }
  });
}

export const DEFAULT_CAM = {
  fov: 42,
  near: 0.05,
  far: 220,
  dist: [8, 48] as const,
  el: [12, 78] as const,
  az: [-160, 160] as const,
  pan: 10,
  panMode: 'ground' as const,
};
