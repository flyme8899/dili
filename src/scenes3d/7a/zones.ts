/**
 * `/zones` 世界的气候（Pattern B 宿主 + room3d 书房影棚 + 3D 气候地球仪）。
 *
 * - 11 种世界气候高清球面着色（程序化 1024×512 气候底图，保留地形明暗，离线零外链）；
 *   底图按 1/4 网格 LUT 预计算气候分区，并在模块级缓存离屏 canvas（ImageData 只算一次），
 *   每次挂载只新建一个独立的 CanvasTexture 供 dispose() 安全释放，避免首帧主线程卡顿数十秒；
 * - 可切换经纬剖切光环（纬线环 / 经线环 + 半透明剖切圆盘），悬停任意位置发光探针；
 * - 点击球面拾取气候 → 桌面右侧弹出该气候带微缩植被 / 传统民居小景 + 12 个月气温曲线与降水柱；
 * - `play` 播放：步骤 2 沿「刚果盆地 → 北冰洋」剖面线一路向北行走，其余步骤自动巡览 11 个气候带；
 * - 明暗主题实时调整影棚灯光 / 背景 / 曝光；共享 worldHost 的单一 WebGLRenderer 与完整 dispose 回收。
 *
 * 联动状态：`probeLat` / `probeLon` / `sliceAxis` / `sliceVal` / `selectedZone` / `houseKey`（缺省有合理默认值）。
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  Scene3DModule,
  World3DDefinition,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createWorldSceneModule, type WorldHostContext } from '@/components/three/worldHost';
import { Y0, addLights, buildGlobeRig, buildRoom, canvas2d, clamp } from '@/components/three/room3d';
import { DEG, createEarthTexture, latCode, lonCode, lonLatToVec3, rasterFlatEarthPixels, vec3ToLonLat, wrapLon } from '@/components/three/globeUtils';
import { valueNoise } from '@/components/three/terrainUtils';
import { placeProp, type PropParams } from '@/components/three/props';

const V3 = THREE.Vector3;
const FORWARD = new V3(0, 0, 1);

// ───────────────────────── 状态扩展 ─────────────────────────
export interface ZonesState extends BaseLab3DState {
  probeLat?: number;
  probeLon?: number;
  sliceAxis?: 'lat' | 'lon';
  sliceVal?: number;
  selectedZone?: string;
  houseKey?: string;
}

const isDark = (): boolean => document.documentElement.dataset.theme === 'dark';
const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const str = <T extends string>(value: unknown, fallback: T): T => (typeof value === 'string' ? (value as T) : fallback);
const shortest = (angle: number): number => {
  let x = (angle + Math.PI) % (Math.PI * 2);
  if (x < 0) x += Math.PI * 2;
  return x - Math.PI;
};
const hexRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '');
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
};

// ───────────────────────── 11 种世界气候 ─────────────────────────
interface Zone {
  key: string;
  zh: string;
  color: string;
  rgb: readonly [number, number, number];
  /** 代表地区（点击拾取 / 标注用） */
  rep: { lat: number; lon: number; place: string };
  temp: string;
  rain: string;
  veg: string;
  house: string;
  houseZh: string;
  ground: string;
  /** 12 个月平均气温（℃）与降水量（mm），示意值 */
  t: readonly number[];
  p: readonly number[];
  props: ReadonlyArray<readonly [string, PropParams]>;
}

const zone = (
  key: string,
  zh: string,
  color: string,
  rep: [lat: number, lon: number, place: string],
  temp: string,
  rain: string,
  veg: string,
  house: string,
  houseZh: string,
  ground: string,
  t: readonly number[],
  p: readonly number[],
  props: ReadonlyArray<readonly [string, PropParams]>,
): Zone => ({ key, zh, color, rgb: hexRgb(color), rep: { lat: rep[0], lon: rep[1], place: rep[2] }, temp, rain, veg, house, houseZh, ground, t, p, props });

export const ZONES: readonly Zone[] = [
  zone('rainforest', '热带雨林气候', '#2f7d4f', [0.5, 22, '刚果盆地'], '全年高温，约 26℃', '全年多雨，年降水量 2000mm 左右', '热带雨林：板根树、藤本、棕榈', 'stilt', '竹楼（高脚屋）', '#3f7a41',
    [26, 26, 26, 26, 26, 25, 24, 24, 25, 26, 26, 26],
    [170, 150, 180, 200, 170, 60, 30, 40, 90, 160, 210, 180],
    [
      ['tree', { x: -0.3, z: -0.08, h: 2.6, s: 0.42, c: '#2f7d4f', c2: '#256a43' }],
      ['tree', { x: 0.32, z: -0.14, h: 2.2, s: 0.4, c: '#357f4c', c2: '#2b6f45' }],
      ['banana', { x: -0.14, z: 0.26, s: 0.3 }],
      ['shrub', { x: 0.22, z: 0.24, s: 0.28, c: '#3f8a4a' }],
    ]),
  zone('savanna', '热带草原气候', '#b4cf5e', [-15, -48, '巴西高原'], '全年高温，干湿季分明', '年降水量 1000mm 左右，集中在雨季', '热带草原：稀树、金合欢', 'hut', '茅草圆屋', '#b9a85a',
    [26, 26, 25, 24, 22, 20, 19, 21, 24, 26, 26, 26],
    [240, 200, 150, 60, 20, 5, 5, 10, 40, 120, 200, 240],
    [
      ['tree', { x: -0.28, z: -0.1, h: 1.7, s: 0.42, c: '#9aa24a', c2: '#8b9440' }],
      ['shrub', { x: 0.28, z: 0.2, s: 0.26, c: '#a8a650', c2: '#989844' }],
      ['shrub', { x: -0.12, z: 0.28, s: 0.22, c: '#9c9c4a' }],
    ]),
  zone('monsoon', '热带季风气候', '#48a999', [20, 78, '印度半岛'], '全年高温，分旱雨两季', '年降水量 1500mm 左右，雨季暴雨', '热带季雨林：柚木、竹、蕉', 'stilt', '竹楼（高脚屋）', '#5f9a52',
    [20, 22, 27, 31, 34, 32, 29, 28, 28, 27, 23, 20],
    [15, 15, 15, 10, 20, 190, 340, 300, 190, 60, 15, 10],
    [
      ['bamboo', { x: -0.3, z: -0.06, s: 0.34, n: 5 }],
      ['tree', { x: 0.3, z: -0.12, h: 2.1, s: 0.4, c: '#3f8f5a' }],
      ['banana', { x: 0.18, z: 0.26, s: 0.28 }],
    ]),
  zone('desert', '热带沙漠气候', '#edc66f', [23, 10, '撒哈拉沙漠'], '全年炎热，昼夜温差大', '全年少雨，年降水量不足 50mm', '荒漠：仙人掌、骆驼刺', 'adobe', '平顶土房', '#e6c98a',
    [16, 18, 22, 26, 30, 34, 35, 34, 31, 26, 20, 16],
    [5, 3, 2, 1, 1, 0, 0, 1, 2, 3, 4, 5],
    [
      ['cactus', { x: -0.3, z: -0.06, s: 0.34 }],
      ['cactus', { x: 0.3, z: 0.18, s: 0.26 }],
      ['shrub', { x: -0.1, z: 0.28, s: 0.18, c: '#a89a5e', c2: '#97894f' }],
    ]),
  zone('subtropic', '亚热带季风和湿润气候', '#7ec27a', [28, 113, '中国南方'], '夏季高温多雨，冬季温和少雨', '年降水量 1200mm 左右，雨热同期', '亚热带常绿阔叶林', 'huipai', '白墙黛瓦（徽派民居）', '#6fa85a',
    [4, 5, 9, 15, 20, 24, 28, 28, 24, 18, 12, 6],
    [60, 65, 90, 100, 110, 180, 150, 130, 140, 80, 55, 45],
    [
      ['tree', { x: -0.3, z: -0.08, h: 2.0, s: 0.4, c: '#3f7a3a' }],
      ['bamboo', { x: 0.32, z: -0.1, s: 0.3, n: 4 }],
      ['shrub', { x: 0.2, z: 0.26, s: 0.24, c: '#5f8f45' }],
    ]),
  zone('mediterranean', '地中海气候', '#e8894a', [38, 15, '地中海沿岸'], '夏季炎热干燥，冬季温和多雨', '年降水量 800mm 左右，雨热不同期', '亚热带常绿硬叶林：油橄榄、栓皮栎', 'stone', '石头红瓦房', '#c9b47a',
    [8, 9, 11, 14, 18, 22, 25, 25, 21, 17, 12, 9],
    [80, 75, 65, 70, 50, 35, 20, 30, 70, 110, 115, 95],
    [
      ['tree', { x: -0.3, z: -0.08, h: 1.8, s: 0.4, c: '#7d8f5a', c2: '#6f8150' }],
      ['shrub', { x: 0.3, z: 0.16, s: 0.24, c: '#8a9a5e' }],
      ['bougain', { x: -0.06, z: 0.28, s: 0.2 }],
    ]),
  zone('oceanic', '温带海洋性气候', '#5fa8dc', [52, 2, '西欧平原'], '全年温和，冬无严寒夏无酷暑', '全年降水均匀，年降水量 600mm 左右', '温带落叶阔叶林', 'wood', '斜顶木屋', '#7fae5a',
    [5, 5, 7, 9, 12, 15, 17, 17, 14, 11, 8, 6],
    [55, 40, 40, 45, 50, 45, 45, 50, 50, 70, 65, 55],
    [
      ['tree', { x: -0.3, z: -0.08, h: 2.1, s: 0.42, c: '#4c8b42' }],
      ['tree', { x: 0.32, z: -0.12, h: 1.8, s: 0.38, c: '#5a9648' }],
      ['shrub', { x: 0.2, z: 0.26, s: 0.24, c: '#5f8f45' }],
    ]),
  zone('temperateMonsoon', '温带季风气候', '#b08ad6', [42, 125, '中国东北'], '夏季高温多雨，冬季寒冷干燥', '年降水量 600mm 左右，集中在 7—8 月', '温带落叶阔叶林、针阔混交林', 'brick', '砖瓦房（带火炕）', '#8a9a5e',
    [-12, -8, 0, 9, 16, 21, 24, 23, 16, 8, -2, -9],
    [5, 8, 15, 30, 55, 90, 180, 160, 65, 30, 15, 8],
    [
      ['tree', { x: -0.3, z: -0.08, h: 2.0, s: 0.4, c: '#4a8046' }],
      ['snowpine', { x: 0.32, z: -0.1, s: 0.34 }],
      ['shrub', { x: 0.2, z: 0.26, s: 0.22, c: '#6f8f4c' }],
    ]),
  zone('continental', '温带大陆性气候', '#d8b98a', [48, 80, '亚欧大陆内部'], '冬冷夏热，年温差大', '全年少雨，年降水量 300mm 左右', '温带草原、荒漠草原', 'yurt', '蒙古包', '#c2b06e',
    [-15, -13, -5, 7, 15, 20, 23, 21, 14, 5, -6, -13],
    [10, 10, 18, 28, 35, 40, 45, 35, 25, 20, 15, 12],
    [
      ['shrub', { x: -0.3, z: 0.16, s: 0.22, c: '#a89a5e' }],
      ['shrub', { x: 0.3, z: -0.08, s: 0.2, c: '#9c9c4a' }],
      ['tree', { x: 0.28, z: 0.24, h: 1.4, s: 0.3, c: '#8a9a5a' }],
    ]),
  zone('polar', '寒带气候', '#cfe3ee', [70, 60, '北冰洋沿岸'], '全年严寒，冬季漫长', '全年少雨，年降水量 200mm 左右', '苔原：地衣、苔藓、矮灌木', 'igloo', '冰屋', '#eef4f8',
    [-30, -30, -28, -20, -8, 2, 8, 6, 0, -12, -22, -28],
    [8, 8, 10, 12, 15, 20, 25, 25, 20, 15, 12, 10],
    [
      ['snowpine', { x: -0.32, z: -0.06, s: 0.32 }],
      ['snowpine', { x: 0.32, z: -0.1, s: 0.26 }],
      ['shrub', { x: 0.2, z: 0.26, s: 0.16, c: '#9fb8a8', c2: '#8fa898' }],
    ]),
  zone('plateau', '高原山地气候', '#9a8f86', [33, 88, '青藏高原'], '全年低温，日温差大', '年降水量 400mm 左右，多夜雨', '高山草甸、垫状植被', 'tibetan', '藏式碉房', '#9a8f86',
    [-2, 0, 4, 8, 12, 16, 15, 14, 12, 7, 2, -1],
    [1, 2, 3, 8, 28, 75, 120, 130, 60, 10, 2, 1],
    [
      ['shrub', { x: -0.3, z: -0.06, s: 0.2, c: '#8a9a6a' }],
      ['shrub', { x: 0.32, z: 0.14, s: 0.18, c: '#7d8f5a' }],
      ['tree', { x: 0.26, z: -0.14, h: 1.2, s: 0.26, c: '#6f8f5a' }],
    ]),
];

const ZONE_BY_KEY = new Map(ZONES.map((item) => [item.key, item]));
const ZONE_BY_HOUSE = new Map(ZONES.map((item) => [item.house, item]));

const inBox = (lat: number, lon: number, lat0: number, lat1: number, lon0: number, lon1: number): boolean =>
  lat >= Math.min(lat0, lat1) && lat <= Math.max(lat0, lat1) && lon >= Math.min(lon0, lon1) && lon <= Math.max(lon0, lon1);

/**
 * 世界气候分区（11 类，教材示意）：按纬度带 + 海陆位置 + 地形分区，
 * 用低频噪声轻微扰动边界，避免出现刀切一样的直线。
 */
export function climateIndexAt(lat: number, lon: number): number {
  const jitter = (valueNoise(lon * 0.4 + 31.7, lat * 0.4 + 17.3) - 0.5) * 3.4;
  const la = lat + jitter * 0.6;
  const lo = lon + jitter;
  const a = Math.abs(la);
  // 寒带
  if (a >= 66.5 + jitter || lat <= -60) return 9;
  // 高原山地
  if (inBox(la, lo, 28, 40, 75, 102)) return 10;
  if (inBox(la, lo, -40, 5, -80, -65) && valueNoise(lo * 0.9 + 3, la * 0.9 + 7) > 0.32) return 10;
  if (inBox(la, lo, 6, 14, 36, 42)) return 10;
  // 热带沙漠（可越过回归线）
  if (inBox(la, lo, 15, 32, -17, 35)) return 3;
  if (inBox(la, lo, 12, 32, 35, 60)) return 3;
  if (inBox(la, lo, 20, 30, 60, 72)) return 3;
  if (inBox(la, lo, -32, -18, 115, 145)) return 3;
  if (inBox(la, lo, -30, -17, 12, 25)) return 3;
  if (inBox(la, lo, -30, -15, -72, -68)) return 3;
  if (inBox(la, lo, 22, 35, -118, -102)) return 3;
  // 热带季风（南亚、中南半岛）
  if (inBox(la, lo, 8, 28, 68, 95)) return 2;
  if (inBox(la, lo, 8, 25, 95, 110)) return 2;
  if (a < 23.5) {
    // 热带雨林（亚马孙、刚果、马来群岛）
    if (a < 10 && (inBox(la, lo, -10, 10, -78, -48) || inBox(la, lo, -8, 8, 8, 30) || inBox(la, lo, -10, 10, 95, 150))) return 0;
    return 1;
  }
  // 地中海
  if (inBox(la, lo, 30, 45, -10, 40)) return 5;
  if (inBox(la, lo, 32, 42, -125, -115)) return 5;
  if (inBox(la, lo, -38, -30, -75, -68)) return 5;
  if (inBox(la, lo, -36, -32, 17, 22)) return 5;
  if (inBox(la, lo, -35, -30, 115, 120)) return 5;
  // 温带海洋性
  if (inBox(la, lo, 43, 60, -10, 15)) return 6;
  if (inBox(la, lo, 43, 58, -135, -120)) return 6;
  if (inBox(la, lo, -55, -40, -76, -70)) return 6;
  if (inBox(la, lo, -47, -34, 165, 178)) return 6;
  // 亚热带季风和湿润
  if (inBox(la, lo, 22, 34, 100, 125)) return 4;
  if (inBox(la, lo, 25, 37, -98, -75)) return 4;
  if (inBox(la, lo, -35, -20, -60, -40)) return 4;
  if (inBox(la, lo, -37, -25, 145, 155)) return 4;
  // 温带季风
  if (inBox(la, lo, 34, 53, 110, 145)) return 7;
  // 温带大陆性
  return 8;
}

export const zoneAt = (lat: number, lon: number): Zone => ZONES[climateIndexAt(lat, wrapLon(lon))];

// ───────────────────────── 气候底图（LUT 降采样 + 画布缓存） ─────────────────────────
let cachedClimateBase: {
  canvas: HTMLCanvasElement | null;
  pixels: Uint8Array | null;
  mask: Uint8Array;
  w: number;
  h: number;
  relief: boolean;
} | null = null;

function buildClimateTexture(
  renderer: THREE.WebGLRenderer,
  size = 1024,
  relief = true,
): { texture: THREE.Texture; mask: Uint8Array; w: number; h: number } {
  if (!cachedClimateBase || cachedClimateBase.w !== size || cachedClimateBase.relief !== relief) {
    const w = size;
    const h = size / 2;
    // 软件渲染不建画布。第一次 Canvas2D 在 SwiftShader 上要一分多钟，多边形扫描线没有横条。
    const flat = relief ? null : rasterFlatEarthPixels(w, h);
    const [canvas, ctx] = flat ? [null, null] : canvas2d(w, h);
    if (!flat && canvas && ctx) {
      const earth = createEarthTexture(renderer, { width: w, height: h, relief });
      ctx.drawImage(earth.canvas, 0, 0);
      earth.texture.dispose();
    }
    const pixels = flat ? new Uint8Array(flat) : null;
    const data = pixels ?? ctx!.getImageData(0, 0, w, h).data;
    const mask = new Uint8Array(w * h);

    // 气候分区属于低频区域边界，预计算 1/4 网格 LUT（256×128）即可把初始化耗时降低 16–64 倍，
    // 同时保留来自 earth.canvas 的全分辨率 1024×512 海岸线清晰度。
    const lw = Math.max(64, w >> 2);
    const lh = Math.max(32, h >> 2);
    const lut = new Uint8Array(lw * lh);
    for (let ly = 0; ly < lh; ly += 1) {
      const lat = 90 - ((ly + 0.5) / lh) * 180;
      const row = ly * lw;
      for (let lx = 0; lx < lw; lx += 1) {
        const lon = ((lx + 0.5) / lw) * 360 - 180;
        lut[row + lx] = climateIndexAt(lat, lon);
      }
    }

    for (let y = 0; y < h; y += 1) {
      const lutRow = Math.min(lh - 1, y >> 2) * lw;
      const rowOffset = y * w;
      for (let x = 0; x < w; x += 1) {
        const idx = rowOffset + x;
        const i = idx * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const sea = b > r + 40;
        mask[idx] = sea ? 0 : 1;
        if (sea) {
          // 海洋略压暗去饱和，让陆地气候色更醒目
          const l = (r + g + b) / 3;
          data[i] = r * 0.8 + l * 0.08;
          data[i + 1] = g * 0.84 + l * 0.08;
          data[i + 2] = b * 0.9 + l * 0.06;
          continue;
        }
        const zoneItem = ZONES[lut[lutRow + Math.min(lw - 1, x >> 2)]];
        const lum = (r * 0.3 + g * 0.55 + b * 0.15) / 255;
        const k = 0.6 + lum * 0.66;
        data[i] = Math.min(255, zoneItem.rgb[0] * k);
        data[i + 1] = Math.min(255, zoneItem.rgb[1] * k);
        data[i + 2] = Math.min(255, zoneItem.rgb[2] * k);
      }
    }
    if (canvas && ctx) {
      const image = ctx.getImageData(0, 0, w, h);
      image.data.set(data);
      ctx.putImageData(image, 0, 0);
    }
    cachedClimateBase = { canvas, pixels, mask, w, h, relief };
  }

  const texture = cachedClimateBase.pixels
    ? new THREE.DataTexture(cachedClimateBase.pixels, cachedClimateBase.w, cachedClimateBase.h)
    : new THREE.CanvasTexture(cachedClimateBase.canvas!);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return { texture, mask: cachedClimateBase.mask, w: cachedClimateBase.w, h: cachedClimateBase.h };
}

// ───────────────────────── 微缩民居 / 植被 ─────────────────────────
const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });

const box = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std(color));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

const cyl = (rTop: number, rBottom: number, h: number, color: string, x = 0, y = 0, z = 0, seg = 14): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), std(color));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

const pyramid = (r: number, h: number, color: string, x = 0, y = 0, z = 0, seg = 4): THREE.Mesh => {
  const geometry = new THREE.ConeGeometry(r, h, seg);
  geometry.rotateY(Math.PI / 4);
  const mesh = new THREE.Mesh(geometry, std(color));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  return mesh;
};

/** 双坡屋顶（三棱柱） */
const gable = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0): THREE.Mesh => {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geometry.translate(0, 0, -d / 2);
  const mesh = new THREE.Mesh(geometry, std(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
};

const HOUSES: Record<string, () => THREE.Group> = {
  // 竹楼（高脚屋）：四根细柱架空，茅草四坡顶
  stilt() {
    const g = new THREE.Group();
    for (const [x, z] of [[-0.11, -0.08], [0.11, -0.08], [-0.11, 0.08], [0.11, 0.08]] as const) g.add(cyl(0.012, 0.014, 0.12, '#6b4a2c', x, 0, z, 6));
    g.add(box(0.3, 0.02, 0.24, '#a9814f', 0, 0.12, 0));
    g.add(box(0.24, 0.1, 0.18, '#c9a56a', 0, 0.14, 0));
    g.add(pyramid(0.24, 0.14, '#b79a4e', 0, 0.24, 0));
    g.add(box(0.04, 0.06, 0.02, '#5b3b22', 0, 0.14, 0.095));
    return g;
  },
  // 茅草圆屋
  hut() {
    const g = new THREE.Group();
    g.add(cyl(0.13, 0.14, 0.12, '#c9a56a', 0, 0, 0, 18));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 18), std('#b79a4e'));
    roof.position.y = 0.21;
    roof.castShadow = true;
    g.add(roof);
    g.add(box(0.05, 0.08, 0.02, '#5b3b22', 0, 0, 0.135));
    return g;
  },
  // 平顶土房
  adobe() {
    const g = new THREE.Group();
    g.add(box(0.3, 0.14, 0.22, '#d9b680', 0, 0, 0));
    g.add(box(0.32, 0.03, 0.24, '#c9a56a', 0, 0.14, 0));
    g.add(box(0.06, 0.08, 0.02, '#5b3b22', 0, 0, 0.112));
    g.add(box(0.05, 0.05, 0.02, '#3d4a52', -0.09, 0.05, 0.112));
    g.add(box(0.05, 0.05, 0.02, '#3d4a52', 0.09, 0.05, 0.112));
    return g;
  },
  // 徽派白墙黛瓦 + 马头墙
  huipai() {
    const g = new THREE.Group();
    g.add(box(0.3, 0.14, 0.2, '#f4f1e8', 0, 0, 0));
    g.add(gable(0.34, 0.1, 0.22, '#3f4a52', 0, 0.14, 0));
    for (const side of [-1, 1]) {
      g.add(box(0.03, 0.2, 0.22, '#f4f1e8', side * 0.15, 0, 0));
      g.add(box(0.035, 0.03, 0.24, '#3f4a52', side * 0.15, 0.2, 0));
    }
    g.add(box(0.05, 0.08, 0.02, '#5b3b22', 0, 0, 0.102));
    return g;
  },
  // 地中海石头红瓦房
  stone() {
    const g = new THREE.Group();
    g.add(box(0.3, 0.14, 0.2, '#e8dcc0', 0, 0, 0));
    g.add(gable(0.34, 0.09, 0.22, '#c4623a', 0, 0.14, 0));
    g.add(box(0.05, 0.12, 0.05, '#d8c8a8', 0.09, 0.14, -0.05));
    g.add(box(0.05, 0.08, 0.02, '#5b3b22', -0.03, 0, 0.102));
    g.add(box(0.05, 0.05, 0.02, '#2b67a3', 0.08, 0.05, 0.102));
    return g;
  },
  // 斜顶木屋
  wood() {
    const g = new THREE.Group();
    g.add(box(0.28, 0.13, 0.2, '#a8703e', 0, 0, 0));
    g.add(gable(0.34, 0.13, 0.22, '#7a3f2a', 0, 0.13, 0));
    g.add(box(0.045, 0.1, 0.045, '#8a8f96', 0.08, 0.16, -0.04));
    g.add(box(0.05, 0.08, 0.02, '#4d2c16', -0.04, 0, 0.102));
    return g;
  },
  // 东北砖瓦房（带烟囱）
  brick() {
    const g = new THREE.Group();
    g.add(box(0.32, 0.13, 0.2, '#b5533c', 0, 0, 0));
    g.add(gable(0.36, 0.1, 0.22, '#5c5f63', 0, 0.13, 0));
    g.add(box(0.05, 0.14, 0.05, '#8a8f96', -0.1, 0.13, -0.05));
    g.add(box(0.06, 0.08, 0.02, '#4d2c16', 0, 0, 0.102));
    g.add(box(0.07, 0.06, 0.02, '#f6f1e6', 0.1, 0.04, 0.102));
    return g;
  },
  // 蒙古包
  yurt() {
    const g = new THREE.Group();
    g.add(cyl(0.16, 0.16, 0.11, '#f4f1e8', 0, 0, 0, 20));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.1, 20), std('#e8dcc0'));
    roof.position.y = 0.16;
    roof.castShadow = true;
    g.add(roof);
    g.add(cyl(0.03, 0.03, 0.03, '#c9771a', 0, 0.2, 0, 10));
    g.add(box(0.05, 0.08, 0.02, '#b23a38', 0, 0, 0.158));
    g.add(box(0.33, 0.015, 0.33, '#c9771a', 0, 0.09, 0));
    return g;
  },
  // 冰屋
  igloo() {
    const g = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), std('#e6f1f8', { roughness: 0.4 }));
    dome.castShadow = true;
    g.add(dome);
    g.add(box(0.09, 0.08, 0.1, '#dcebf5', 0, 0, 0.17));
    g.add(box(0.05, 0.05, 0.02, '#2b67a3', 0, 0, 0.222));
    return g;
  },
  // 藏式碉房
  tibetan() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.24, 4), std('#f4f1e8'));
    body.rotation.y = Math.PI / 4;
    body.position.y = 0.12;
    body.castShadow = true;
    g.add(body);
    g.add(box(0.2, 0.03, 0.2, '#3d2c12', 0, 0.24, 0));
    g.add(box(0.22, 0.025, 0.22, '#7a2e27', 0, 0.2, 0));
    g.add(box(0.04, 0.07, 0.02, '#3d2c12', 0, 0, 0.115));
    for (const x of [-0.06, 0.06]) g.add(box(0.035, 0.035, 0.02, '#2f261e', x, 0.1, 0.108));
    return g;
  },
};

const CUSTOM_PROPS: Record<string, (params: PropParams) => THREE.Object3D> = {
  cactus(p) {
    const g = new THREE.Group();
    g.add(cyl(0.16, 0.18, 1.2, '#5f8f4a', 0, 0, 0, 8));
    g.add(cyl(0.1, 0.1, 0.5, '#5f8f4a', 0.3, 0.5, 0, 8));
    g.add(cyl(0.1, 0.1, 0.45, '#5f8f4a', -0.3, 0.7, 0, 8));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), std('#6fa05a'));
    cap.position.y = 1.2;
    g.add(cap);
    void p;
    return g;
  },
  snowpine(p) {
    const g = new THREE.Group();
    g.add(cyl(0.06, 0.08, 0.35, '#5b4630', 0, 0, 0, 6));
    const layers: Array<[number, number, number]> = [
      [0.42, 0.6, 0.3],
      [0.34, 0.55, 0.62],
      [0.24, 0.5, 0.95],
    ];
    for (const [r, h, y] of layers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), std('#3d6a4a'));
      cone.position.y = y + h / 2 - 0.1;
      cone.castShadow = true;
      g.add(cone);
      const snow = new THREE.Mesh(new THREE.ConeGeometry(r * 0.86, h * 0.42, 8), std('#f4f8fb'));
      snow.position.y = y + h * 0.82 - 0.1;
      g.add(snow);
    }
    void p;
    return g;
  },
};

function clearGroup(group: THREE.Object3D): void {
  for (const child of [...group.children]) {
    group.remove(child);
    child.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      for (const material of [mesh.material].flat() as THREE.Material[]) material?.dispose();
    });
  }
}

/** 12 个月降水柱 + 气温曲线（3D 微缩气候图） */
function buildChart(zoneItem: Zone): THREE.Group {
  const g = new THREE.Group();
  const step = 0.05;
  const x0 = -step * 5.5;
  const points: THREE.Vector3[] = [];
  for (let m = 0; m < 12; m += 1) {
    const x = x0 + m * step;
    const h = 0.015 + (zoneItem.p[m] / 340) * 0.3;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.032, h, 0.032), std('#4a90c9', { roughness: 0.5 }));
    bar.position.set(x, h / 2, 0);
    bar.castShadow = true;
    g.add(bar);
    points.push(new V3(x, 0.03 + ((zoneItem.t[m] + 32) / 68) * 0.34, 0.03));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.006, 6), std('#c8452e', { emissive: '#c8452e', emissiveIntensity: 0.35 }));
  g.add(tube);
  const axis = new THREE.Mesh(new THREE.BoxGeometry(step * 12, 0.006, 0.006), std('#2f261e'));
  axis.position.set(0, 0.003, 0.02);
  g.add(axis);
  const board = new THREE.Mesh(new THREE.BoxGeometry(step * 12 + 0.06, 0.42, 0.012), std('#fffdf6', { transparent: true, opacity: 0.72 }));
  board.position.set(0, 0.21, -0.022);
  g.add(board);
  return g;
}

function buildDiorama(zoneItem: Zone): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.62, 0.66, 0.05, '#6a3c1e', 0, -0.05, 0, 48));
  g.add(cyl(0.58, 0.58, 0.02, zoneItem.ground, 0, 0, 0, 48));
  for (const [key, params] of zoneItem.props) {
    const custom = CUSTOM_PROPS[key];
    if (custom) {
      const object = custom(params);
      object.position.set(params.x ?? 0, params.y ?? 0.02, params.z ?? 0);
      object.scale.setScalar(params.s ?? 1);
      g.add(object);
    } else {
      const h = typeof params.h === 'number' && params.h > 0.55 ? 0.4 : params.h;
      placeProp(g, key, { ...params, h, y: 0.02 });
    }
  }
  const house = HOUSES[zoneItem.house]?.();
  if (house) {
    house.position.set(0.02, 0.02, 0.1);
    g.add(house);
  }
  const chart = buildChart(zoneItem);
  chart.position.set(0, 0.02, -0.3);
  g.add(chart);
  return g;
}

// ───────────────────────── 相机机位 ─────────────────────────
interface PoseSpec {
  az: number;
  el: number;
  dist: number;
  target: [number, number, number];
}

const POSES: Record<string, PoseSpec> = {
  overview: { az: -6, el: 14, dist: 14.8, target: [0.15, -0.35, 0] },
  tilt: { az: 34, el: 30, dist: 8.6, target: [0, -0.2, 0] },
  top: { az: 0, el: 72, dist: 9, target: [0, -0.2, 0] },
  globe: { az: 0, el: 14, dist: 6.4, target: [0, 0, 0] },
  tropics: { az: 0, el: 10, dist: 6.2, target: [0, 0, 0] },
  temperate: { az: 0, el: 20, dist: 6.4, target: [0, 0, 0] },
  polar: { az: 0, el: 30, dist: 6.8, target: [0, 0, 0] },
  // 看民居时仍要把气候地球仪整颗放进画面，不能只剩底座
  house: { az: -8, el: 14, dist: 8.2, target: [0.35, 0.05, 0] },
};

const DIORAMA_POS = new V3(2.05, Y0, 0.35);
/** 「刚果盆地 → 北冰洋」剖面线（沿 22°E 一路向北） */
const WALK_LON = 22;
const walkLat = (t: number): number => 0 + clamp(t, 0, 1) * 70;

// ───────────────────────── 场景工厂 ─────────────────────────
// 软件渲染不走 three 的 MeshBasic 大着色器。那段程序在 SwiftShader 上编译加
// getShaderInfoLog 大约三分钟。这里用同一套公式：贴图按 sRGB 纹理采样（硬件已解码，
// 不再乘一次 sRGB），暖光/地球高光在线性空间，再按曝光 1.02 做 ACES。
const ZONE_VERT = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec3 normal;
uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uCam;
uniform mat3 uMapTf;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vUv = (uMapTf * vec3(uv, 1.0)).xy;
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(uCam - world.xyz);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const ZONE_FRAG = `
precision highp float;
uniform vec3 uColor;
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uExposure;
uniform float uMode;
uniform float uOpacity;
uniform float uTone;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
float zL2S(float c) { c = clamp(c, 0.0, 1.0); return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 0.4166667) - 0.055; }
vec3 zFit(vec3 v) { return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081); }
vec3 zACES(vec3 color, float exposure) {
  color *= exposure / 0.6;
  vec3 x = vec3(
    dot(color, vec3(0.59719, 0.35458, 0.04823)),
    dot(color, vec3(0.07600, 0.90834, 0.01566)),
    dot(color, vec3(0.02840, 0.13383, 0.83777))
  );
  x = zFit(x);
  return clamp(vec3(
    dot(x, vec3(1.60475, -0.53108, -0.07367)),
    dot(x, vec3(-0.10208, 1.10813, -0.00605)),
    dot(x, vec3(-0.00327, -0.07276, 1.07602))
  ), 0.0, 1.0);
}
void main() {
  vec4 tex = uHasMap > 0.5 ? texture2D(uMap, vUv) : vec4(1.0);
  vec3 c = uColor * tex.rgb;
  vec3 N = normalize(vN);
  if (uMode > 1.5) {
    vec3 L = normalize(vec3(-0.35, 0.86, 0.4));
    float ndl = clamp(dot(N, L), 0.0, 1.0);
    float spec = pow(clamp(dot(N, normalize(L + normalize(vV))), 0.0, 1.0), 36.0);
    c *= 0.80 + 0.14 * ndl;
    c += spec * vec3(1.0, 0.97, 0.9) * 0.04;
  } else if (uMode > 0.5) {
    vec3 L = normalize(vec3(-0.42, 0.84, 0.35));
    float ndl = clamp(dot(N, L), 0.0, 1.0);
    c *= vec3(0.56, 0.44, 0.31) * (0.56 + 0.58 * ndl);
  }
  if (uTone > 0.5) c = zACES(c, uExposure);
  c = vec3(zL2S(c.r), zL2S(c.g), zL2S(c.b));
  gl_FragColor = vec4(c, tex.a * uOpacity);
}
`;
const zoneMats: THREE.RawShaderMaterial[] = [];
let zoneWhiteTex: THREE.DataTexture | null = null;
function zoneWhite(): THREE.DataTexture {
  if (!zoneWhiteTex) {
    zoneWhiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    zoneWhiteTex.colorSpace = THREE.NoColorSpace;
    zoneWhiteTex.needsUpdate = true;
  }
  return zoneWhiteTex;
}
function zoneShade(source: THREE.Material, mode: number): THREE.RawShaderMaterial {
  const colored = source as THREE.MeshBasicMaterial;
  const map = colored.map ?? null;
  const material = new THREE.RawShaderMaterial({
    uniforms: {
      uColor: { value: (colored.color ?? new THREE.Color('#ffffff')).clone() },
      uMap: { value: map ?? zoneWhite() },
      uHasMap: { value: map ? 1 : 0 },
      uExposure: { value: 1.02 },
      uMode: { value: mode },
      uOpacity: { value: colored.opacity ?? 1 },
      uTone: { value: colored.toneMapped === false ? 0 : 1 },
      uCam: { value: new THREE.Vector3(0, 2, 8) },
      uMapTf: { value: new THREE.Matrix3() },
    },
    vertexShader: ZONE_VERT,
    fragmentShader: ZONE_FRAG,
    transparent: colored.transparent === true,
    depthWrite: colored.depthWrite !== false,
    side: colored.side,
    toneMapped: false,
  });
  const syncMap = (): void => {
    if (!map) return;
    map.updateMatrix();
    material.uniforms.uMapTf.value.copy(map.matrix);
  };
  syncMap();
  material.onBeforeRender = syncMap;
  zoneMats.push(material);
  return material;
}
function flattenToBasic(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const convert = (material: THREE.Material): THREE.Material => {
      if (material instanceof THREE.MeshBasicMaterial) return zoneShade(material, 0);
      if (
        material instanceof THREE.MeshStandardMaterial
        || material instanceof THREE.MeshPhysicalMaterial
        || material instanceof THREE.MeshLambertMaterial
      ) return zoneShade(material, 1);
      return material;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  });
}

const factory = (host: WorldHostContext): World3DDefinition<ZonesState> => {
  const { renderer } = host;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.26;
  // 软件渲染上影棚 6 灯会让每个标准材质的着色器编译到数分钟。只留半球光和一盏方向光。
  const lights = host.software
    ? (() => {
        scene.userData.softwareLit = true;
        const hemi = new THREE.HemisphereLight(0xe8eff6, 0x4a3120, 0.9);
        const key = new THREE.DirectionalLight(0xffe0b2, 1.55);
        key.position.set(-4.2, 8.2, 6);
        key.castShadow = false;
        scene.add(hemi, key);
        return { hemi, key, fill: key, rim: key, room: key, camFill: key };
      })()
    : addLights(scene);
  buildRoom(renderer, scene, host.software);
  const rig = buildGlobeRig(renderer, { texture: host.envTexture } as unknown as THREE.WebGLRenderTarget, scene, host.software);

  const globeDetail = host.software ? 512 : 1024;
  const { texture: climateTexture } = buildClimateTexture(renderer, globeDetail, !host.software);
  const earthMaterial = host.software
    ? zoneShade(new THREE.MeshBasicMaterial({ map: climateTexture, color: '#ffffff' }), 2)
    : new THREE.MeshStandardMaterial({ map: climateTexture, roughness: 0.78, metalness: 0.02 });
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(1, host.software ? 32 : 96, host.software ? 24 : 72),
    earthMaterial,
  );
  earth.castShadow = !host.software;
  earth.receiveShadow = true;
  earth.name = 'zonesEarth';
  rig.spinG.add(earth);

  // 大气辉光。软件渲染另编一套透明着色器，气候贴图不变，先不挂。
  let atmosMaterial: THREE.ShaderMaterial | null = null;
  if (!host.software) {
    atmosMaterial = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color('#9fd0f2') }, uPower: { value: 2.6 }, uOpacity: { value: 0.55 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uColor; uniform float uPower; uniform float uOpacity; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), uPower); gl_FragColor = vec4(uColor, f * uOpacity); }',
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    rig.rig.add(new THREE.Mesh(new THREE.SphereGeometry(1.07, 48, 32), atmosMaterial));
  }

  // 剖切光环（纬线环挂在 tiltG，经线环挂在 spinG）
  const ringMaterial = host.software
    ? new THREE.MeshStandardMaterial({ color: '#ffe08a', roughness: 0.45, emissive: '#a87412', emissiveIntensity: 0.4 })
    : new THREE.MeshBasicMaterial({ color: '#ffd76a', toneMapped: false });
  const latRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.008, 8, host.software ? 64 : 160), ringMaterial);
  latRing.rotation.x = Math.PI / 2;
  const latGroup = new THREE.Group();
  latGroup.add(latRing);
  let latDisc: THREE.Mesh | null = null;
  if (!host.software) {
    latDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 96),
      new THREE.MeshBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
    );
    latDisc.rotation.x = -Math.PI / 2;
    latGroup.add(latDisc);
  }
  rig.tiltG.add(latGroup);

  const lonRing = new THREE.Mesh(new THREE.TorusGeometry(1.012, 0.008, 8, host.software ? 64 : 160), ringMaterial);
  const lonGroup = new THREE.Group();
  lonGroup.add(lonRing);
  if (!host.software) {
    lonGroup.add(new THREE.Mesh(
      new THREE.CircleGeometry(1.012, 96),
      new THREE.MeshBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
    ));
  }
  rig.spinG.add(lonGroup);

  // 纬度带光环（步骤 3：纬度位置）
  const bandGroup = new THREE.Group();
  for (const [lat, color] of [[0, '#c8452e'], [23.5, '#c9771a'], [66.5, '#3a6f9a']] as const) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(Math.cos(lat * DEG) * 1.006, 0.005, 6, 128),
      new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0.85 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = Math.sin(lat * DEG) * 1.006;
    bandGroup.add(ring);
  }
  bandGroup.visible = false;
  rig.tiltG.add(bandGroup);

  // 「刚果 → 北冰洋」剖面线
  const walkPoints: THREE.Vector3[] = [];
  for (let i = 0; i <= 70; i += 1) walkPoints.push(lonLatToVec3(WALK_LON, walkLat(i / 70), new V3(), 1.006));
  const walkMark = host.software
    ? new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(walkPoints), 36, 0.008, 5, false),
      new THREE.MeshStandardMaterial({ color: '#c8452e', emissive: '#8a2a18', emissiveIntensity: 0.35 }),
    )
    : new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(walkPoints),
      new THREE.LineDashedMaterial({ color: '#c8452e', dashSize: 0.03, gapSize: 0.02, toneMapped: false }),
    );
  if (walkMark instanceof THREE.Line) walkMark.computeLineDistances();
  rig.spinG.add(walkMark);

  // 发光探针。软件渲染去掉加法光晕。
  const probe = new THREE.Group();
  const probeCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, host.software ? 10 : 16, host.software ? 8 : 12),
    host.software
      ? new THREE.MeshStandardMaterial({ color: '#fff6d8', emissive: '#ffe7a0', emissiveIntensity: 0.55 })
      : new THREE.MeshBasicMaterial({ color: '#fff6d8', toneMapped: false }),
  );
  const probeRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.05, 0.004, 6, host.software ? 16 : 32),
    host.software
      ? new THREE.MeshStandardMaterial({ color: '#c8452e', emissive: '#8a2a18', emissiveIntensity: 0.3 })
      : new THREE.MeshBasicMaterial({ color: '#c8452e', toneMapped: false }),
  );
  const probeHalo = host.software
    ? null
    : new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 16, 12),
      new THREE.MeshBasicMaterial({ color: '#ffcf5a', transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
  probe.add(probeCore, probeRing);
  if (probeHalo) probe.add(probeHalo);
  rig.spinG.add(probe);

  // 桌面微缩小景
  const dioramaRoot = new THREE.Group();
  dioramaRoot.position.copy(DIORAMA_POS);
  scene.add(dioramaRoot);
  let dioramaZone: Zone | null = null;
  let dioramaFrames = 0;
  const setDiorama = (zoneItem: Zone | null): void => {
    if (dioramaZone === zoneItem) return;
    dioramaZone = zoneItem;
    clearGroup(dioramaRoot);
    if (zoneItem) {
      const diorama = buildDiorama(zoneItem);
      if (host.software) flattenToBasic(diorama);
      dioramaRoot.add(diorama);
    }
  };

  // ── 主题 ──
  let themeDark: boolean | null = null;
  let frameTick = 0;
  const applyTheme = (dark: boolean): void => {
    themeDark = dark;
    if (host.software) {
      lights.hemi.intensity = dark ? 0.5 : 0.95;
      lights.key.intensity = dark ? 1.05 : 1.65;
      // Basic 不吃灯光，曝光拉回 1，避免木纹和气候色被 ACES 冲白
      const exposure = dark ? 0.9 : 1.02;
      renderer.toneMappingExposure = exposure;
      for (const material of zoneMats) material.uniforms.uExposure.value = exposure;
      scene.environmentIntensity = 0;
      return;
    }
    lights.hemi.intensity = dark ? 0.1 : 0.5;
    lights.key.intensity = dark ? 2.7 : 3.5;
    lights.fill.intensity = dark ? 0.1 : 0.34;
    lights.rim.intensity = dark ? 1.5 : 1.15;
    lights.room.intensity = dark ? 2.2 : 9;
    lights.rim.color.set(dark ? '#b9d4ff' : '#ffd2e6');
    scene.environmentIntensity = dark ? 0.05 : 0.26;
    renderer.toneMappingExposure = dark ? 0.8 : 1;
    const bg = document.querySelector<HTMLElement>('.th-bg');
    if (bg) {
      bg.style.background = dark
        ? 'linear-gradient(180deg, #17181d 0%, #2b2620 100%)'
        : 'linear-gradient(180deg, #dfe7ea 0%, #f6f1e6 100%)';
    }
  };

  // ── 运行时状态 ──
  const camPos = new V3(0, 2, 8);
  const camDir = new V3(0, 0.2, 1);
  const tmp = new V3();
  const tmp2 = new V3();
  let theta = 0;
  let spinGoal = 0;
  let walkT = 0;
  let cycleT = 0;
  let hoverProbe: { lon: number; lat: number } | null = null;
  let localProbe = { lon: 20, lat: 8 };
  let playZoneKey: string | null = null;
  let ringLat = Number.NaN;
  let pulse = 0;

  const stepFocus = (step: number): { lon: number; lat: number } => {
    if (step === 1) return { lon: 20, lat: 22 };
    if (step === 2) return { lon: 88, lat: 33 };
    return { lon: 20, lat: 8 };
  };

  const currentZone = (state: ZonesState): Zone => {
    const byKey = ZONE_BY_KEY.get(playZoneKey ?? str(state.selectedZone, ''));
    if (byKey) return byKey;
    const byHouse = ZONE_BY_HOUSE.get(str(state.houseKey, ''));
    if (byHouse) return byHouse;
    return zoneAt(localProbe.lat, localProbe.lon);
  };

  /** 让指定经度朝向相机（考虑 23.5° 地轴倾角） */
  const thetaFor = (lon: number): number => {
    const t = 23.5 * DEG;
    const cx = camDir.x * Math.cos(t) - camDir.y * Math.sin(t);
    const cz = camDir.z;
    return -lon * DEG - Math.atan2(cz, cx);
  };

  const hitGlobe = (raycaster: THREE.Raycaster): { lon: number; lat: number } | null => {
    const hit = raycaster.intersectObject(earth, false)[0];
    if (!hit) return null;
    const local = earth.worldToLocal(hit.point.clone());
    const [lon, lat] = vec3ToLonLat(local);
    return { lon: wrapLon(lon), lat };
  };

  const pickZone = (state: ZonesState, engine: LabEngine3DBridge<ZonesState>, hit: { lon: number; lat: number }): void => {
    const zoneItem = zoneAt(hit.lat, hit.lon);
    localProbe = { lon: hit.lon, lat: hit.lat };
    playZoneKey = null;
    engine.patchState?.({
      probeLat: Math.round(hit.lat * 10) / 10,
      probeLon: Math.round(hit.lon * 10) / 10,
      selectedZone: zoneItem.key,
      houseKey: zoneItem.house,
    });
    void state;
  };

  const definition: World3DDefinition<ZonesState> = {
    scene,
    exposure: host.software ? 0.7 : 1,
    style: { bgTop: '#dfe7ea', bgBottom: '#f6f1e6' },
    cam: { fov: 30, near: 0.5, far: 60, dist: [3.2, 14], el: [-78, 78], az: [-180, 180], pan: 0.9 },

    clampCam(camPosNow, target) {
      camPos.copy(camPosNow);
      camDir.copy(camPosNow).sub(target).normalize();
      for (const material of zoneMats) material.uniforms.uCam.value.copy(camPosNow);
    },

    poseKey(state) {
      return `${state.view}|${state.step}|${str(state.houseKey, '')}`;
    },

    pose(state, viewKey) {
      const withHouse = str(state.houseKey, '') !== '';
      const base = POSES[viewKey] ?? POSES.overview;
      if (viewKey === 'house' || (withHouse && !POSES[viewKey])) {
        return { target: new V3(...POSES.house.target), az: POSES.house.az, el: POSES.house.el, dist: POSES.house.dist };
      }
      const target = withHouse ? new V3(1.05, -0.5, 0.15) : new V3(...base.target);
      return { target, az: base.az, el: base.el, dist: withHouse ? base.dist + 1.1 : base.dist };
    },

    update(state, dt, elapsed) {
      const dark = isDark();
      // 主题变化时切换；平时每 30 帧自愈一次，防止背景被外部样式覆盖
      frameTick += 1;
      if (dark !== themeDark || frameTick % 30 === 0) applyTheme(dark);

      // 演示播放
      if (state.play) {
        if (state.step === 1) {
          walkT = (walkT + dt / 14) % 1;
          localProbe = { lon: WALK_LON, lat: walkLat(walkT) };
          playZoneKey = zoneAt(localProbe.lat, localProbe.lon).key;
        } else {
          cycleT += dt;
          const index = Math.floor(cycleT / 2.6) % ZONES.length;
          const zoneItem = ZONES[index];
          localProbe = { lon: zoneItem.rep.lon, lat: zoneItem.rep.lat };
          playZoneKey = zoneItem.key;
        }
      } else {
        playZoneKey = null;
        if (typeof state.probeLat === 'number' && typeof state.probeLon === 'number') {
          localProbe = { lon: state.probeLon, lat: state.probeLat };
        }
      }

      // 焦点经纬度
      const focus = state.play
        ? localProbe
        : typeof state.probeLat === 'number' && typeof state.probeLon === 'number'
          ? { lon: state.probeLon, lat: state.probeLat }
          : ZONE_BY_KEY.get(str(state.selectedZone, ''))
            ? { lon: currentZone(state).rep.lon, lat: currentZone(state).rep.lat }
            : stepFocus(state.step);

      // 自转：spin 打开时缓慢自转，否则把焦点经度转向相机
      if (state.spin) spinGoal += dt * 0.22;
      else spinGoal = thetaFor(focus.lon);
      theta += shortest(spinGoal - theta) * (1 - Math.exp(-dt * 4.2));
      rig.spinG.rotation.y = theta;

      // 剖切光环
      const axis = str(state.sliceAxis, state.step === 2 ? 'lat' : 'lon');
      const sliceVal = num(state.sliceVal, state.step === 2 ? 35 : 20);
      latGroup.visible = axis === 'lat';
      lonGroup.visible = axis === 'lon';
      if (axis === 'lat') {
        const lat = clamp(sliceVal, -85, 85);
        if (lat !== ringLat) {
          ringLat = lat;
          const r = Math.max(0.05, Math.cos(lat * DEG));
          latRing.scale.set(r, r, 1);
          latDisc?.scale.setScalar(r);
          latGroup.position.y = Math.sin(lat * DEG) * 1.006;
        }
      } else {
        lonGroup.rotation.y = sliceVal * DEG;
      }
      bandGroup.visible = state.step === 2;
      walkMark.visible = state.step === 1 || Boolean(state.play);

      // 探针
      const shown = hoverProbe ?? localProbe;
      lonLatToVec3(shown.lon, shown.lat, tmp, 1.012);
      probe.position.copy(tmp);
      tmp2.copy(tmp).normalize();
      probe.quaternion.setFromUnitVectors(FORWARD, tmp2);
      pulse = (pulse + dt * 2.2) % 1;
      if (probeHalo) {
        probeHalo.scale.setScalar(1 + pulse * 0.9);
        (probeHalo.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - pulse * 0.7);
      }
      probe.visible = state.step !== 2 || hoverProbe !== null || Boolean(state.play);

      // 小景（pop 为 true 时把立体小景压平）。软件渲染等首帧画完书房再摆，避免和首帧着色器编译叠在同一次长任务里。
      dioramaFrames += 1;
      if (!host.software || dioramaFrames > 2) setDiorama(currentZone(state));
      dioramaRoot.visible = str(state.houseKey, '') !== '' || str(state.selectedZone, '') !== '' || Boolean(state.play);
      const flatTarget = state.pop === true ? 0.06 : 1;
      dioramaRoot.scale.y += (flatTarget - dioramaRoot.scale.y) * (1 - Math.exp(-dt * 6));
      if (atmosMaterial) atmosMaterial.uniforms.uOpacity.value = dark ? 0.45 : 0.14;
      void elapsed;
    },

    labels(helper: World3DLabelHelper, state: ZonesState, alpha: number) {
      const selected = currentZone(state);
      const shown = hoverProbe ?? localProbe;
      // 气候带标注
      for (const zoneItem of ZONES) {
        lonLatToVec3(zoneItem.rep.lon, zoneItem.rep.lat, tmp, 1.03);
        const world = rig.spinG.localToWorld(tmp);
        const facing = tmp2.copy(world).normalize().dot(camDir);
        if (facing < 0.12) continue;
        const p = helper.scr(world);
        if (!p) continue;
        const on = zoneItem.key === selected.key;
        helper.tag(`z-${zoneItem.key}`, zoneItem.zh.replace('气候', ''), p.x, p.y, {
          dot: zoneItem.color,
          size: on ? 0.95 : 0.8,
          op: alpha * (on ? 1 : 0.86) * clamp((facing - 0.12) / 0.2, 0, 1),
        });
      }
      // 探针读数
      const probeZone = zoneAt(shown.lat, shown.lon);
      lonLatToVec3(shown.lon, shown.lat, tmp, 1.03);
      const pw = helper.scr(rig.spinG.localToWorld(tmp));
      if (pw && probe.visible) {
        const la = latCode(shown.lat);
        const lo = lonCode(shown.lon);
        helper.note(
          'probe',
          pw.x,
          pw.y,
          pw.x + 26,
          pw.y - 34,
          `${probeZone.zh} · ${la.code} ${lo.code}`,
          { key: probeZone.color, op: alpha },
        );
      }
      // 小景标注
      if (dioramaRoot.visible && dioramaZone) {
        const base = helper.scr(tmp.copy(DIORAMA_POS).add(tmp2.set(0, 0.42, 0)));
        if (base) {
          helper.tag('house', `${dioramaZone.zh} · ${dioramaZone.houseZh}`, base.x, base.y, {
            key: dioramaZone.color,
            size: 0.9,
            op: alpha,
          });
        }
        const chart = helper.scr(tmp.copy(DIORAMA_POS).add(tmp2.set(0, 0.05, -0.3)));
        if (chart) {
          helper.hand('chart', '蓝柱：月降水量　红线：月均温', chart.x, chart.y + 18, {
            color: '#4a3f34',
            size: 0.78,
            op: alpha * 0.9,
          });
        }
      }
      // 剖切环读数
      if (latGroup.visible || lonGroup.visible) {
        const axisLabel = latGroup.visible ? `纬线剖切环 ${latCode(num(state.sliceVal, 35)).code}` : `经线剖切环 ${lonCode(num(state.sliceVal, 20)).code}`;
        const anchor = helper.scr(tmp.set(0, 1.25, 0));
        if (anchor) helper.hand('slice', axisLabel, anchor.x, anchor.y, { color: '#c9771a', size: 0.86, op: alpha });
      }
    },

    hover(raycaster) {
      if (dioramaRoot.visible && raycaster.intersectObject(dioramaRoot, true).length) {
        hoverProbe = null;
        return true;
      }
      const hit = hitGlobe(raycaster);
      hoverProbe = hit;
      return hit !== null;
    },

    pick(raycaster, state, engine) {
      // 点击桌面小景：切换到下一个气候带
      const hitDiorama = raycaster.intersectObject(dioramaRoot, true)[0];
      if (hitDiorama) {
        const index = ZONES.findIndex((item) => item.key === currentZone(state).key);
        const next = ZONES[(index + 1) % ZONES.length];
        playZoneKey = null;
        engine.patchState?.({
          selectedZone: next.key,
          houseKey: next.house,
          probeLat: next.rep.lat,
          probeLon: next.rep.lon,
        });
        return;
      }
      const hit = hitGlobe(raycaster);
      if (hit) pickZone(state, engine, hit);
    },

    dispose() {
      clearGroup(dioramaRoot);
      latRing.geometry.dispose();
    },
  };

  if (host.software) flattenToBasic(scene);
  return definition;
};

const module = createWorldSceneModule<ZonesState>(factory);

export default module as unknown as Scene3DModule<BaseLab3DState>;
