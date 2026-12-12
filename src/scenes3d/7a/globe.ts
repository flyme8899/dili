/**
 * `/globe` 桌上的地球仪（Pattern A · 1:1 复刻原站 c-BoRgAlK_.js）。
 *
 * 直接挂载于 room3d：实木书桌 + 灰泥墙 + 3 本布面书 + 黄铜刻度子午环 + 车削红木底座 + 23.5° 倾斜自转组。
 * - 4096×2048 程序化物理地球纹理 + 动态 4096×2048 球面中文标注画布纹理；
 * - GLSL 屏幕像素自适应经纬网着色器（fwidth）、虚线回归线/极圈、纬度带、东西半球、图钉来路动画、定位靶圈；
 * - splitNS / splitEW 二阶弹簧剖切 + 木纹切面圆盘；latAngle / lonAngle 四分之一楔块 + 立体角辅助；
 * - 拖球自转（带惯性）、短按落钉、球外拖拽轨道、捏合/滚轮缩放、双击复位。
 */
import * as THREE from 'three';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  Scene3DHandle,
  Scene3DModule,
  Scene3DMountContext,
} from '@/contracts/scene3d';
import {
  AZ,
  D0,
  DIST,
  EL,
  ENTER,
  EXIT,
  FOV,
  POSES,
  RING,
  RW,
  SLOW,
  TILT,
  Y0,
  addLights,
  asTexture,
  buildGlobeRig,
  buildRoom,
  buildSpinArrow,
  calm,
  canvas2d,
  clamp,
  createLabelLayer,
  createStage,
  cutEase,
  easeIO,
  fall,
  flatMat,
  growAt,
  growU,
  lerp,
  lerpPose,
  morphIn,
  morphOut,
  planeMat,
  rng,
  sine,
  smooth,
  tube,
  tubeGeo,
  warmUp,
  type Pose,
  type Stage,
} from '@/components/three/room3d';
import { createScreenPanZoom, wheelScale } from '@/components/three/cameraRig';
import {
  DEG,
  GLOBE_CHALLENGES,
  GLOBE_STEPS,
  PALETTE,
  createEarthTexture,
  latCode,
  lonCode,
  lonLatToVec3,
  vec3ToLonLat,
  wrapLon,
} from '@/components/three/globeUtils';

const V3 = THREE.Vector3;

// ───────────────────────── GLSL：经纬网叠加（原站 pn / vn） ─────────────────────────
const OVERLAY_FS = `
  varying vec3 vOvP;
  uniform float uStep, uLat, uLon, uSpecial, uBands, uHemi, uR, uDpr, uFs, uTargetOn, uGrow;
  uniform float uHoverOn, uHoverLat, uHoverLon, uPinOn, uPinLat, uPinLon, uPinT;
  uniform vec3 uTarget, uSeed;
  uniform vec3 cInk, cRed, cAmber, cAmberHi, cBlue, cBlueHi, cPm, cTrop, cPolar, cHemi, cOk, cCream;
  uniform sampler2D uLabels;
  float ovLAT, ovLON, ovFLAT, ovFLON;
  vec4 ovAcc;
  void ovOver(vec3 c, float a) { ovAcc = vec4(c * a, a) + ovAcc * (1.0 - a); }
  float ovWrap(float d) { return d - 360.0 * floor((d + 180.0) / 360.0); }
  float ovPx(float k) { return max(1.0, uR * k) * uDpr; }
  float ovAa(float d, float w) { return 1.0 - smoothstep(w * 0.5 - 0.6, w * 0.5 + 0.6, d); }
  float ovPar(float L, float w) { return ovAa(abs(ovLAT - L) / ovFLAT, w); }
  float ovMer(float M, float w) { return ovAa(abs(ovWrap(ovLON - M)) / ovFLON, w); }
  float ovDashP(float on, float off) { float s = radians(ovLON + 180.0) * cos(radians(ovLAT)) * uR; return step(mod(s, on + off), on); }
  float ovDashM(float on, float off) { float s = radians(ovLAT + 90.0) * uR; return step(mod(s, on + off), on); }
  vec4 ovLines(vec3 p) {
    ovAcc = vec4(0.0);
    ovLAT = degrees(asin(clamp(p.y, -1.0, 1.0)));
    ovLON = degrees(atan(-p.z, p.x));
    float lon2 = degrees(atan(p.z, -p.x));
    ovFLAT = max(fwidth(ovLAT), 1e-5);
    ovFLON = max(min(fwidth(ovLON), fwidth(lon2)), 1e-5);
    float hair = 0.8 * uDpr;
    int st = int(uStep + 0.5);
    float L10 = floor(ovLAT / 10.0 + 0.5) * 10.0;
    if (st == 0) {
      float L = floor(ovLAT / 15.0 + 0.5) * 15.0, M = floor(ovLON / 15.0 + 0.5) * 15.0;
      if (abs(L) <= 75.0) ovOver(cInk, 0.25 * ovPar(L, hair));
      if (abs(ovLAT) <= 80.0) ovOver(cInk, 0.25 * ovMer(M, hair));
      ovOver(cRed, ovPar(0.0, ovPx(0.008)));
    } else if (st == 1) {
      if (uBands > 0.5) {
        ovOver(cCream, 0.5);
        float a = abs(ovLAT);
        if (a < 30.0) ovOver(vec3(0.93, 0.42, 0.22), 0.52);
        else if (a < 60.0) ovOver(vec3(0.3, 0.66, 0.28), 0.5);
        else ovOver(vec3(0.3, 0.44, 0.9), 0.52);
      }
      ovOver(cInk, 0.14 * ovMer(floor(ovLON / 15.0 + 0.5) * 15.0, hair));
      if (abs(L10) <= 80.0 && L10 != 0.0) ovOver(cAmber, 0.9 * ovPar(L10, ovPx(0.0045)));
      if (uSpecial > 0.5) {
        float dp = ovDashP(7.0, 6.0);
        ovOver(cTrop, dp * max(ovPar(23.44, ovPx(0.006)), ovPar(-23.44, ovPx(0.006))));
        ovOver(cPolar, dp * max(ovPar(66.56, ovPx(0.006)), ovPar(-66.56, ovPx(0.006))));
      }
      ovOver(cRed, ovPar(0.0, ovPx(0.009)));
      if (uBands > 0.5) ovOver(cInk, 0.8 * max(max(ovPar(30.0, ovPx(0.007)), ovPar(-30.0, ovPx(0.007))), max(ovPar(60.0, ovPx(0.007)), ovPar(-60.0, ovPx(0.007)))));
      if (abs(uLat) < 89.9) { ovOver(cCream, 0.9 * ovPar(uLat, ovPx(0.016) + 4.0 * uDpr)); ovOver(cAmberHi, ovPar(uLat, ovPx(0.016))); }
    } else if (st == 2) {
      if (uHemi > 0.5) {
        ovOver(cCream, 0.22);
        bool east = abs(ovWrap(ovLON - 70.0)) < 90.0;
        if (east) ovOver(vec3(0.902, 0.58, 0.267), 0.32); else ovOver(vec3(0.345, 0.502, 0.776), 0.26);
      }
      if (abs(L10) <= 80.0) ovOver(cInk, 0.14 * ovPar(L10, hair));
      float M = floor(ovLON / 15.0 + 0.5) * 15.0;
      if (M != 0.0 && abs(M) != 180.0) ovOver(cBlue, 0.85 * ovMer(M, ovPx(0.0045)));
      ovOver(cRed, 0.8 * ovPar(0.0, ovPx(0.005)));
      if (uHemi > 0.5) ovOver(cHemi, ovDashM(11.0, 7.0) * max(ovMer(-20.0, ovPx(0.011)), ovMer(160.0, ovPx(0.011))));
      ovOver(cPm, ovDashM(8.0, 6.0) * ovMer(180.0, ovPx(0.007)));
      ovOver(cPm, ovMer(0.0, ovPx(0.01)));
      ovOver(cCream, 0.9 * ovMer(uLon, ovPx(0.016) + 4.0 * uDpr)); ovOver(cBlueHi, ovMer(uLon, ovPx(0.016)));
    } else {
      float M = floor(ovLON / 10.0 + 0.5) * 10.0;
      if (abs(L10) <= 80.0 && L10 != 0.0) ovOver(cAmber, 0.8 * ovPar(L10, ovPx(0.004)));
      if (M != 0.0) ovOver(cBlue, 0.75 * ovMer(M, ovPx(0.004)));
      ovOver(cRed, ovPar(0.0, ovPx(0.008)));
      ovOver(cPm, ovMer(0.0, ovPx(0.008)));
      if (uTargetOn > 0.5) {
        float d = acos(clamp(dot(p, uTarget), -1.0, 1.0)) * uR;
        ovOver(cOk, ovAa(abs(d - uFs * 0.8) * uDpr, 2.2 * uDpr));
        ovOver(cOk, 0.75 * ovAa(abs(d - uFs * 1.5) * uDpr, 1.6 * uDpr));
      }
      if (uHoverOn > 0.5) {
        ovOver(cInk, 0.55 * ovPar(uHoverLat, 1.3 * uDpr));
        ovOver(cInk, 0.55 * ovMer(uHoverLon, 1.3 * uDpr));
      }
      if (uPinOn > 0.5) {
        float tl = clamp(uPinT * 2.0, 0.0, 1.0), ta = clamp(uPinT * 2.0 - 1.0, 0.0, 1.0);
        float l1 = uPinLon * tl, lo = min(0.0, l1), hi = max(0.0, l1), w = ovPx(0.018);
        float inLon = smoothstep(lo - ovFLON, lo, ovLON) * (1.0 - smoothstep(hi, hi + ovFLON, ovLON));
        ovOver(cCream, 0.9 * inLon * ovPar(0.0, w + 4.0 * uDpr)); ovOver(cBlueHi, inLon * ovPar(0.0, w));
        if (ta > 0.0) {
          float a1 = uPinLat * ta, alo = min(0.0, a1), ahi = max(0.0, a1);
          float inLat = smoothstep(alo - ovFLAT, alo, ovLAT) * (1.0 - smoothstep(ahi, ahi + ovFLAT, ovLAT));
          ovOver(cCream, 0.9 * inLat * ovMer(uPinLon, w + 4.0 * uDpr)); ovOver(cAmberHi, inLat * ovMer(uPinLon, w));
        }
        float d0 = acos(clamp(dot(p, vec3(1.0, 0.0, 0.0)), -1.0, 1.0)) * uR;
        ovOver(cInk, ovAa(abs(d0 - 5.0) * uDpr, 1.8 * uDpr));
      }
    }
    return ovAcc;
  }`;

const OVERLAY_APPLY = `
  {
    vec3 ovp = normalize(vOvP);
    float grown = 1.0 - smoothstep(uGrow - 0.3, uGrow, acos(clamp(dot(ovp, uSeed), -1.0, 1.0)));
    vec4 ov = ovLines(ovp);
    if (ov.a > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, ov.rgb / ov.a, ov.a * grown);
    vec4 lb = texture2D(uLabels, vMapUv);
    diffuseColor.rgb = mix(diffuseColor.rgb, lb.rgb, lb.a * grown);
  }`;

const CUT_HEAD = 'uniform float uCutOn, uCutSide, uCutD; uniform vec3 uCutN;';
const CUT_DISCARD = 'if (uCutOn > 0.5 && dot(vOvP, uCutN) * uCutSide < uCutD) discard;';

// ───────────────────────── 场景状态类型 ─────────────────────────
interface GlobeCam {
  lam: number;
  k: number;
  cy: number;
  desk: number;
}

interface GlobePin {
  lat: number;
  lon: number;
  name?: string;
}

interface GlobeViewState {
  step: number;
  key: 'globe' | 'lat' | 'lon' | 'grid';
  lat: number;
  lon: number;
  special: boolean;
  bands: boolean;
  hemi: boolean;
  angles: boolean;
  spin: boolean;
  splitNS: boolean;
  splitEW: boolean;
  latAngle: boolean;
  lonAngle: boolean;
  pin: GlobePin | null;
  chal: number;
  chalShow: boolean;
  cam: GlobeCam;
}

const num = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);

/** 从引擎状态派生场景状态；引擎未提供的字段按步骤给出默认值 */
function readState(state: BaseLab3DState, lam: number): GlobeViewState {
  const step = clamp(Math.round(num(state.step, 0)), 0, GLOBE_STEPS.length - 1);
  const key = GLOBE_STEPS[step].key;
  const defaults: Record<string, { lat: number; lon: number; special: boolean; bands: boolean; hemi: boolean; angles: boolean }> = {
    globe: { lat: 0, lon: 0, special: false, bands: false, hemi: false, angles: true },
    lat: { lat: 40, lon: 0, special: true, bands: false, hemi: false, angles: false },
    lon: { lat: 0, lon: 116.4, special: false, bands: false, hemi: true, angles: false },
    grid: { lat: 39.9, lon: 116.4, special: false, bands: false, hemi: false, angles: false },
  };
  const base = defaults[key];
  const pin = state.pin as GlobePin | null | undefined;
  return {
    step,
    key,
    lat: num(state.lat, base.lat),
    lon: num(state.lon, base.lon),
    special: bool(state.special, base.special),
    bands: bool(state.bands, base.bands),
    hemi: bool(state.hemi, base.hemi),
    angles: bool(state.angles, base.angles),
    spin: bool(state.spin, false),
    splitNS: bool(state.splitNS, false),
    splitEW: bool(state.splitEW, false),
    latAngle: bool(state.latAngle, false),
    lonAngle: bool(state.lonAngle, false),
    pin: pin && typeof pin === 'object' ? pin : key === 'grid' ? { lat: 39.9, lon: 116.4, name: '北京' } : null,
    chal: num(state.chal, 0),
    chalShow: bool(state.chalShow, key === 'grid'),
    cam: {
      lam,
      k: num((state.cam as GlobeCam | undefined)?.k, 1),
      cy: num((state.cam as GlobeCam | undefined)?.cy, 0.5),
      desk: num((state.cam as GlobeCam | undefined)?.desk, 1),
    },
  };
}

// ───────────────────────── 预热舞台（原站 mn()） ─────────────────────────
interface GlobeStage {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  key: THREE.SpotLight;
  camFill: THREE.DirectionalLight;
  cutU: { uCutOn: { value: number }; uCutN: { value: THREE.Vector3 }; uCutD: { value: number } };
  setCutaway: (mode: 'lat' | 'lon', t: number, normal: THREE.Vector3) => void;
  books: THREE.Group;
  fades: THREE.Material[];
  contactMats: THREE.Material[];
  props: THREE.Group;
  spinG: THREE.Group;
  tiltG: THREE.Group;
  shellU: Record<string, { value: unknown }>;
  paintLabels: (state: GlobeViewState) => void;
  pin: THREE.Group;
  ring: THREE.Mesh;
  stand: THREE.Mesh;
  joint: THREE.Mesh;
  rigMats: THREE.Material[];
  ringMats: THREE.Material[];
  innerAxis: THREE.Mesh;
  overlay: THREE.Group;
  angles: THREE.Group;
  horizon: THREE.Group;
  spinArrow: THREE.Group;
  flowMat: THREE.ShaderMaterial;
  spinTip: THREE.Vector3;
  flatMats: THREE.ShaderMaterial[];
  axisDir: THREE.Vector3;
  latAid: THREE.Group;
  latArm: THREE.Group;
  lonAid: THREE.Group;
  aidMats: THREE.MeshBasicMaterial[];
  setAidAngles: (lat: number, lon: number) => void;
  setSplit: (mode: 'ew' | 'ns', t: number) => void;
  halfA: THREE.Group;
  halfB: THREE.Group;
  earthTexture: THREE.Texture;
}

let stagePromise: Promise<GlobeStage> | null = null;
let globeGlLost = false;

async function buildStage(): Promise<GlobeStage> {
  const stage: Stage = createStage();
  const { canvas, renderer, scene, envRT, camera } = stage;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    globeGlLost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    globeGlLost = false;
    renderer.shadowMap.needsUpdate = true;
  });
  const { key, camFill } = addLights(scene);
  const earth = createEarthTexture(renderer, { width: 4096, height: 2048 });
  const earthTexture = earth.texture;
  earthTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const room = buildRoom(renderer, scene);
  const rig = buildGlobeRig(renderer, envRT, scene);
  const { tiltG, spinG, ring, stand, joint, rigMats, ringMats } = rig;

  // 球面中文标注画布纹理（4096×2048）
  const TEX_W = 4096;
  const TEX_H = 2048;
  const [labelCanvas, labelCtx] = canvas2d(TEX_W, TEX_H);
  const labelTexture = new THREE.CanvasTexture(labelCanvas);
  labelTexture.colorSpace = THREE.SRGBColorSpace;
  labelTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif';

  const paintLabels = (state: GlobeViewState): void => {
    const ctx = labelCtx;
    const key2 = state.key;
    ctx.clearRect(0, 0, TEX_W, TEX_H);
    const px = (lon: number): number => ((wrapLon(lon) + 180) / 360) * TEX_W;
    const py = (lat: number): number => ((90 - lat) / 180) * TEX_H;
    const draw = (
      lon: number,
      lat: number,
      text: string,
      { size = 0.8, color = PALETTE.ink, weight = 600, vertical = false }: { size?: number; color?: string; weight?: number; vertical?: boolean } = {},
    ): void => {
      const fontPx = Math.round(size * 50);
      const stretch = 1 / Math.max(0.3, Math.cos(lat * DEG));
      ctx.font = `${weight} ${fontPx}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      const lines = vertical ? [...text] : [text];
      for (const shift of [-TEX_W, 0, TEX_W]) {
        const x = px(lon) + shift;
        if (x < -TEX_W * 0.06 || x > TEX_W * 1.06) continue;
        lines.forEach((line, index) => {
          const y = py(lat) + (vertical ? (index - (lines.length - 1) / 2) * fontPx * 1.08 : 0);
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(stretch, 1);
          ctx.strokeStyle = 'rgba(255,252,245,.55)';
          ctx.lineWidth = fontPx * 0.46;
          ctx.strokeText(line, 0, 0);
          ctx.strokeStyle = 'rgba(255,252,245,.97)';
          ctx.lineWidth = fontPx * 0.2;
          ctx.strokeText(line, 0, 0);
          ctx.fillStyle = color;
          ctx.fillText(line, 0, 0);
          ctx.restore();
        });
      }
    };
    const every = (start: number, count: number): number[] => Array.from({ length: count }, (_, i) => start + (360 / count) * i);
    if (key2 === 'globe') {
      for (const lon of every(-135, 4)) draw(lon, -2.8, '赤道', { size: 1, color: PALETTE.red, weight: 700 });
    } else if (key2 === 'lat') {
      for (const lon of every(-135, 4)) {
        for (const lat of [-60, -30, 30, 60]) draw(lon, lat, latCode(lat).code, { color: PALETTE.amber });
        draw(lon, 2.8, '赤道 0°', { size: 0.9, color: PALETTE.red, weight: 700 });
      }
      if (state.special) {
        for (const lon of every(-90, 4)) {
          for (const [lat, text, color] of [
            [23.44, '北回归线', PALETTE.trop],
            [-23.44, '南回归线', PALETTE.trop],
            [66.56, '北极圈', PALETTE.polar],
            [-66.56, '南极圈', PALETTE.polar],
          ] as const) {
            draw(lon, lat + 2.8, text, { size: 0.85, color, weight: 700 });
          }
        }
      }
      if (state.splitNS) {
        for (const lon of every(-112, 4)) {
          draw(lon, 35, '北半球', { size: 1.3, weight: 700 });
          draw(lon, -35, '南半球', { size: 1.3, weight: 700 });
        }
      }
      if (state.bands) {
        for (const lon of every(-112, 4)) {
          for (const [lat, text, color] of [
            [15, '低纬度', '#9a3f17'],
            [45, '中纬度', '#25602a'],
            [75, '高纬度', '#26458f'],
            [-15, '低纬度', '#9a3f17'],
            [-45, '中纬度', '#25602a'],
            [-75, '高纬度', '#26458f'],
          ] as const) {
            draw(lon, lat, text, { size: 1.25, weight: 800, color });
          }
        }
      }
    } else if (key2 === 'lon') {
      for (let lon = -150; lon <= 180; lon += 30) {
        draw(lon, -4, lonCode(lon).code, { size: 0.78, color: lon === 0 || lon === 180 ? PALETTE.pm : PALETTE.blue });
      }
      draw(3.4, 30, '本初子午线', { size: 0.9, color: PALETTE.pm, weight: 700, vertical: true });
      if (state.hemi) {
        draw(-20, 14, '20°W', { size: 0.9, color: PALETTE.hemi, weight: 700 });
        draw(160, 14, '160°E', { size: 0.9, color: PALETTE.hemi, weight: 700 });
        draw(70, 42, '东半球', { size: 1.35, weight: 700 });
        draw(-110, 42, '西半球', { size: 1.35, weight: 700 });
      }
    } else {
      for (const lon of every(-130, 4)) {
        for (const lat of [-60, -30, 30, 60]) draw(lon, lat, latCode(lat).code, { size: 0.76, color: PALETTE.amber });
      }
      for (let lon = -180; lon < 180; lon += 30) draw(lon, -3, lonCode(lon).code, { size: 0.76, color: PALETTE.blue });
    }
    labelTexture.needsUpdate = true;
  };

  // 壳层材质（叠加经纬网 + 标注 + 剖切）
  const colorU = (hex: string): { value: THREE.Color } => ({ value: new THREE.Color(hex) });
  const shellU: Record<string, { value: unknown }> = {
    uStep: { value: 0 },
    uLat: { value: 0 },
    uLon: { value: 0 },
    uSpecial: { value: 1 },
    uBands: { value: 0 },
    uHemi: { value: 0 },
    uR: { value: 200 },
    uDpr: { value: 1 },
    uFs: { value: 16 },
    uTargetOn: { value: 0 },
    uTarget: { value: new V3(1, 0, 0) },
    uGrow: { value: 10 },
    uSeed: { value: new V3(0, 0, 1) },
    uLabels: { value: labelTexture },
    uHoverOn: { value: 0 },
    uHoverLat: { value: 0 },
    uHoverLon: { value: 0 },
    uPinOn: { value: 0 },
    uPinLat: { value: 0 },
    uPinLon: { value: 0 },
    uPinT: { value: 1 },
    cInk: colorU(PALETTE.ink),
    cRed: colorU(PALETTE.red),
    cAmber: colorU(PALETTE.amber),
    cAmberHi: colorU(PALETTE.amberHi),
    cBlue: colorU(PALETTE.blue),
    cBlueHi: colorU(PALETTE.blueHi),
    cPm: colorU(PALETTE.pm),
    cTrop: colorU(PALETTE.trop),
    cPolar: colorU(PALETTE.polar),
    cHemi: colorU(PALETTE.hemi),
    cOk: colorU(PALETTE.ok),
    cCream: colorU('#faf6ec'),
  };
  const cutU = {
    uCutOn: { value: 0 },
    uCutN: { value: new V3(1, 0, 0) },
    uCutD: { value: 0 },
  };

  const shellMaterial = (side: number): THREE.MeshPhysicalMaterial => {
    const material = new THREE.MeshPhysicalMaterial({
      map: earthTexture,
      roughness: 0.66,
      specularIntensity: 0.3,
      clearcoat: 0.25,
      clearcoatRoughness: 0.38,
      envMap: envRT.texture,
      envMapIntensity: 0.1,
    });
    const uCutSide = { value: side };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shellU, cutU, { uCutSide });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOvP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vOvP = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${OVERLAY_FS}\n${CUT_HEAD}`)
        .replace('void main() {', `void main() {\n  ${CUT_DISCARD}`)
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
        { vec3 c = pow(max(diffuseColor.rgb, 0.0), vec3(1.0 / 2.2));
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, 1.38); c = (c - 0.5) * 1.08 + 0.5;
          diffuseColor.rgb = pow(clamp(c, 0.0, 1.0), vec3(2.2)); }
        ${OVERLAY_APPLY}`,
        );
    };
    material.customProgramCacheKey = () => 'globe';
    return material;
  };

  const depthMaterial = (side: number): THREE.MeshDepthMaterial => {
    const material = new THREE.MeshDepthMaterial();
    const uCutSide = { value: side };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, cutU, { uCutSide });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOvP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vOvP = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vOvP;\n${CUT_HEAD}`)
        .replace('void main() {', `void main() {\n  ${CUT_DISCARD}`);
    };
    material.customProgramCacheKey = () => 'globe-depth';
    return material;
  };

  const sphere = new THREE.SphereGeometry(1, 160, 112);
  const halfA = new THREE.Group();
  const halfB = new THREE.Group();
  spinG.add(halfA, halfB);
  const meshA = new THREE.Mesh(sphere, shellMaterial(1));
  meshA.customDepthMaterial = depthMaterial(1);
  meshA.castShadow = true;
  meshA.receiveShadow = true;
  halfA.add(meshA);
  const meshB = new THREE.Mesh(sphere, shellMaterial(-1));
  meshB.customDepthMaterial = depthMaterial(-1);
  meshB.material.transparent = true;
  meshB.castShadow = true;
  meshB.receiveShadow = true;
  meshB.visible = false;
  halfB.add(meshB);

  // 木纹切面圆盘
  const cutTexture = (mode: 'ew' | 'ns' | 'plain'): THREE.CanvasTexture => {
    const [cv, ctx] = canvas2d(1024, 1024);
    const c = 512;
    const pad = 1024 * 0.02;
    const R = c - pad;
    const gradient = ctx.createRadialGradient(c * 0.88, c * 0.82, c * 0.05, c, c, c);
    gradient.addColorStop(0, '#e6d6b6');
    gradient.addColorStop(0.72, '#d8c39c');
    gradient.addColorStop(0.96, '#c4aa7e');
    gradient.addColorStop(1, '#7d6240');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(c, c, c, 0, Math.PI * 2);
    ctx.fill();
    const rand = rng(31);
    for (let i = 0; i < 2600; i += 1) {
      const angle = rand() * Math.PI * 2;
      const radius = Math.sqrt(rand()) * R;
      ctx.fillStyle = `rgba(${rand() < 0.5 ? '90,64,30' : '255,250,235'},${0.04 + rand() * 0.05})`;
      ctx.fillRect(c + Math.cos(angle) * radius, c + Math.sin(angle) * radius, 2 + rand() * 3, 1);
    }
    ctx.lineWidth = pad;
    ctx.strokeStyle = '#9b7d4f';
    ctx.beginPath();
    ctx.arc(c, c, c - pad / 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(60,40,15,.5)';
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.stroke();
    const font = (scale: number, weight = 600): string =>
      `${weight} ${Math.round(1024 * scale)}px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif`;
    const label = (text: string, x: number, y: number, color: string, scale = 0.05): void => {
      ctx.font = font(scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(240,228,204,.95)';
      ctx.lineWidth = 1024 * 0.012;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    };
    if (mode === 'ew') {
      ctx.strokeStyle = 'rgba(201,119,26,.55)';
      ctx.lineWidth = 3;
      for (const lat of [-60, -30, 30, 60]) {
        const y = c - Math.sin(lat * DEG) * R;
        const half = Math.cos(lat * DEG) * R;
        ctx.beginPath();
        ctx.moveTo(c - half, y);
        ctx.lineTo(c + half, y);
        ctx.stroke();
      }
      ctx.strokeStyle = PALETTE.red;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(c - R, c);
      ctx.lineTo(c + R, c);
      ctx.stroke();
      ctx.setLineDash([22, 14]);
      ctx.strokeStyle = '#3d2c12';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(c, c - R);
      ctx.lineTo(c, c + R);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#3d2c12';
      for (const y of [c - R, c + R]) {
        ctx.beginPath();
        ctx.arc(c, y, 1024 * 0.016, 0, Math.PI * 2);
        ctx.fill();
      }
      label('北极', c + 1024 * 0.09, c - R + 1024 * 0.07, '#3d2c12');
      label('南极', c + 1024 * 0.09, c + R - 1024 * 0.07, '#3d2c12');
      label('地轴', c - 1024 * 0.08, c - 1024 * 0.22, '#3d2c12');
      label('赤道', c - R * 0.62, c - 1024 * 0.05, PALETTE.red);
    } else if (mode === 'ns') {
      ctx.strokeStyle = 'rgba(43,103,163,.45)';
      ctx.lineWidth = 3;
      for (let lon = 0; lon < 180; lon += 30) {
        const angle = lon * DEG;
        ctx.beginPath();
        ctx.moveTo(c - Math.cos(angle) * R, c - Math.sin(angle) * R);
        ctx.lineTo(c + Math.cos(angle) * R, c + Math.sin(angle) * R);
        ctx.stroke();
      }
      ctx.strokeStyle = PALETTE.red;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(c, c, R - 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#3d2c12';
      ctx.beginPath();
      ctx.arc(c, c, 1024 * 0.022, 0, Math.PI * 2);
      ctx.fill();
      label('赤道面', c, c + R * 0.42, PALETTE.red, 0.06);
      label('地轴', c, c - 1024 * 0.07, '#3d2c12');
      label('赤道', c, c - R + 1024 * 0.07, PALETTE.red);
    }
    return asTexture(cv, renderer);
  };
  const cutTextures = { ew: cutTexture('ew'), ns: cutTexture('ns'), plain: cutTexture('plain') };
  const cutMaterial = new THREE.MeshStandardMaterial({ map: cutTextures.ew, roughness: 0.95, color: '#e9e2d6' });
  const discGeometry = new THREE.CircleGeometry(0.998, 96);
  const discA = new THREE.Mesh(discGeometry, cutMaterial);
  const discB = new THREE.Mesh(discGeometry, cutMaterial);
  discA.castShadow = discB.castShadow = true;
  discA.receiveShadow = discB.receiveShadow = true;
  discA.visible = discB.visible = false;
  halfA.add(discA);
  halfB.add(discB);

  const tmpA = new V3();
  const tmpB = new V3();
  const tmpC = new V3();
  const tmpD = new V3();
  const basis = new THREE.Matrix4();

  const setSplit = (mode: 'ew' | 'ns', t: number): void => {
    const on = t > 0.002;
    cutU.uCutOn.value = on ? 1 : 0;
    cutU.uCutD.value = 0;
    discA.position.set(0, 0, 0);
    discA.scale.setScalar(1);
    meshB.material.opacity = 1;
    meshB.castShadow = true;
    meshB.visible = discA.visible = discB.visible = on;
    if (!on) {
      halfA.position.set(0, 0, 0);
      halfB.position.set(0, 0, 0);
      return;
    }
    const normal = mode === 'ew' ? tmpD.set(Math.cos(70 * DEG), 0, -Math.sin(70 * DEG)) : tmpD.set(0, 1, 0);
    cutU.uCutN.value.copy(normal);
    const [da, db] = mode === 'ew' ? [0.3, 0.3] : [0.42, 0.16];
    halfA.position.copy(normal).multiplyScalar(da * t);
    halfB.position.copy(normal).multiplyScalar(-db * t);
    if (cutMaterial.map !== cutTextures[mode]) {
      cutMaterial.map = cutTextures[mode];
      cutMaterial.needsUpdate = true;
    }
    for (const [disc, sign] of [
      [discA, -1],
      [discB, 1],
    ] as const) {
      const n = tmpC.copy(normal).multiplyScalar(sign);
      const up = mode === 'ew' ? tmpB.set(0, 1, 0) : tmpB.set(1, 0, 0);
      const right = tmpA.crossVectors(up, n).normalize();
      up.crossVectors(n, right);
      disc.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, n));
    }
  };

  const setCutaway = (mode: 'lat' | 'lon', t: number, normal: THREE.Vector3): void => {
    cutU.uCutOn.value = 1;
    cutU.uCutN.value.copy(normal);
    cutU.uCutD.value = 0;
    const eased = 1 - Math.pow(1 - t, 2);
    const fade = 1 - smooth(0.2, 0.8, t);
    meshB.visible = fade > 0.01;
    meshB.material.opacity = fade;
    meshB.castShadow = fade > 0.5;
    halfA.position.set(0, 0, 0);
    halfB.position.copy(normal).multiplyScalar(-(mode === 'lon' ? 0.42 : 0.3) * eased);
    discA.visible = true;
    discB.visible = false;
    if (cutMaterial.map !== cutTextures.plain) {
      cutMaterial.map = cutTextures.plain;
      cutMaterial.needsUpdate = true;
    }
    discA.scale.setScalar(1);
    discA.position.set(0, 0, 0);
    const n = tmpC.copy(normal).negate();
    const up = mode === 'lat' ? tmpB.set(0, 1, 0) : tmpB.set(1, 0, 0);
    const right = tmpA.crossVectors(up, n).normalize();
    up.crossVectors(n, right);
    discA.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, n));
  };

  // 图钉
  const pin = new THREE.Group();
  pin.renderOrder = 10;
  scene.add(pin);
  const pinHeadMaterial = new THREE.MeshPhysicalMaterial({ color: PALETTE.red, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 });
  const needle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0055, 0.002, 0.15, 12),
    new THREE.MeshStandardMaterial({ color: '#cfd3d6', metalness: 1, roughness: 0.25 }),
  );
  needle.position.y = 0.075;
  needle.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.036, 32, 24), pinHeadMaterial);
  head.position.y = 0.16;
  head.castShadow = true;
  pin.add(needle, head);
  pin.visible = false;

  // 叠加层：地轴贯穿管、66.5°/23.5° 立体角、水平面
  const overlay = new THREE.Group();
  overlay.renderOrder = 10;
  scene.add(overlay);
  const axisDir = new V3(Math.sin(TILT * DEG), Math.cos(TILT * DEG), 0);
  const innerAxis = tube(
    axisDir.clone().negate(),
    axisDir.clone(),
    0.0055,
    flatMat(PALETTE.ink, { a1: 0.6, a2: 0.6, dash: 0.026, gap: 0.026, alongY: true }),
    11,
  );
  scene.add(innerAxis);

  const angles = new THREE.Group();
  overlay.add(angles);
  const CREAM = '#fdfaf2';
  const tiltComplement = 90 - TILT;
  const xz = (x: number, y: number): THREE.Vector3 => new V3(x, y, 0);
  const arc = (radius: number, from: number, to: number, tubeRadius: number, material: THREE.ShaderMaterial, order: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tubeRadius, 8, 64, (to - from) * DEG), material);
    mesh.rotation.z = from * DEG;
    mesh.renderOrder = order;
    return mesh;
  };
  angles.add(
    tube(xz(-1.3, 0), xz(-0.35, 0), 0.011, flatMat(CREAM, { a1: 0.41, a2: 0.6, alongY: true }), 10),
    tube(xz(-0.35, 0), xz(0.85, 0), 0.011, flatMat(CREAM, { a1: 0.6, a2: 0, alongY: true }), 10),
    tube(xz(-1.3, 0), xz(-0.35, 0), 0.0045, flatMat(PALETTE.ink, { a1: 0.55, a2: 0.8, dash: 0.02, gap: 0.016, alongY: true }), 11),
    tube(xz(-0.35, 0), xz(0.85, 0), 0.0045, flatMat(PALETTE.ink, { a1: 0.8, a2: 0, dash: 0.02, gap: 0.016, alongY: true }), 11),
    tube(xz(0, 0), xz(0, 0.96), 0.011, flatMat(CREAM, { a1: 0.6, a2: 0.08, alongY: true }), 10),
    tube(xz(0, 0), xz(0, 0.96), 0.0045, flatMat(PALETTE.ink, { a1: 0.8, a2: 0.1, dash: 0.02, gap: 0.016, alongY: true }), 11),
    arc(0.33, 0, tiltComplement, 0.013, flatMat(CREAM, { a1: 0.85, a2: 0.85 }), 10),
    arc(0.33, 0, tiltComplement, 0.006, flatMat(PALETTE.red), 11),
    arc(0.58, tiltComplement, 90, 0.013, flatMat(CREAM, { a1: 0.85, a2: 0.85 }), 10),
    arc(0.58, tiltComplement, 90, 0.006, flatMat('#b8740f'), 11),
  );

  const horizon = new THREE.Group();
  overlay.add(horizon);
  const horizonDisc = new THREE.Mesh(new THREE.CircleGeometry(1.5, 128), planeMat('#6f6150', 0, 0.24, 1.5, true));
  const horizonCore = new THREE.Mesh(new THREE.CircleGeometry(1, 96), planeMat('#6f6150', 0.06, 0, 1, false));
  horizonDisc.rotation.x = horizonCore.rotation.x = -Math.PI / 2;
  horizonCore.renderOrder = 9;
  horizon.add(horizonDisc, horizonCore);

  const { spinArrow, flowMat, spinTip } = buildSpinArrow(tiltG);
  const flatMats: THREE.ShaderMaterial[] = [innerAxis.material as THREE.ShaderMaterial, ...angles.children.map((child) => (child as THREE.Mesh).material as THREE.ShaderMaterial)];

  // 立体角辅助（纬度 / 经度）
  const aidMats: THREE.MeshBasicMaterial[] = [];
  const aidMaterial = (color: string, opacity: number): THREE.MeshBasicMaterial => {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, toneMapped: false });
    material.userData.base = opacity;
    aidMats.push(material);
    return material;
  };
  const armGeometry = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
  armGeometry.translate(0, 0.5, 0);
  const dotGeometry = new THREE.SphereGeometry(1, 16, 12);
  const arm = (color: string, radius: number, opacity: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(armGeometry, aidMaterial(color, opacity));
    mesh.scale.set(radius, 1, radius);
    mesh.renderOrder = 11;
    return mesh;
  };
  const dot = (color: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(dotGeometry, aidMaterial(color, 1));
    mesh.scale.setScalar(0.024);
    mesh.renderOrder = 12;
    return mesh;
  };
  const angleArc = (color: string, radius: number): THREE.Group => {
    const group = new THREE.Group();
    const wide = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.02, 8, 48, 1), aidMaterial('#fdfaf2', 0.75));
    wide.renderOrder = 10;
    const narrow = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.009, 8, 48, 1), aidMaterial(color, 1));
    narrow.renderOrder = 11;
    group.add(wide, narrow);
    group.userData.set = (deg: number): boolean => {
      const arcRad = Math.max(0.2, Math.abs(deg)) * DEG;
      for (const [mesh, tubeRadius] of [
        [wide, 0.02],
        [narrow, 0.009],
      ] as const) {
        mesh.geometry.dispose();
        mesh.geometry = new THREE.TorusGeometry(radius, tubeRadius, 8, Math.max(12, Math.round(arcRad * 30)), arcRad);
      }
      return deg < 0;
    };
    return group;
  };

  const latAid = new THREE.Group();
  tiltG.add(latAid);
  latAid.visible = false;
  const latArm = new THREE.Group();
  const equatorArm = arm(PALETTE.red, 0.008, 0.95);
  equatorArm.rotation.z = -Math.PI / 2;
  equatorArm.position.x = -1;
  equatorArm.scale.y = 2;
  const axisArm = arm('#3d2c12', 0.006, 0.7);
  axisArm.position.y = -1;
  axisArm.scale.y = 2;
  const originDot = dot('#3d2c12');
  originDot.scale.setScalar(0.03);
  const latArmMesh = arm(PALETTE.amberHi, 0.008, 0.95);
  const latArc = angleArc(PALETTE.amberHi, 0.4);
  const latTip = dot(PALETTE.red);
  latTip.position.set(1, 0, 0);
  const latArcTip = dot(PALETTE.amberHi);
  latArm.add(axisArm, equatorArm, latArmMesh, latArc, latTip, latArcTip, originDot);
  latAid.add(latArm);

  const lonAid = new THREE.Group();
  spinG.add(lonAid);
  lonAid.visible = false;
  const pmArm = arm(PALETTE.pm, 0.007, 0.9);
  pmArm.rotation.z = -Math.PI / 2;
  const lonArmMesh = arm(PALETTE.blueHi, 0.008, 0.95);
  const lonArc = angleArc(PALETTE.blueHi, 0.4);
  const pmTip = dot(PALETTE.pm);
  pmTip.position.set(1, 0, 0);
  const lonTip = dot(PALETTE.blueHi);
  const lonOrigin = dot('#3d2c12');
  lonOrigin.scale.setScalar(0.03);
  lonAid.add(pmArm, lonArmMesh, lonArc, pmTip, lonTip, lonOrigin);

  let lastLat: number | null = null;
  let lastLon: number | null = null;
  const up = new V3(0, 1, 0);
  const lonDir = new V3();
  const setAidAngles = (lat: number, lon: number): void => {
    if (lat !== lastLat) {
      lastLat = lat;
      latArmMesh.rotation.z = (lat - 90) * DEG;
      latArcTip.position.set(Math.cos(lat * DEG), Math.sin(lat * DEG), 0);
      latArc.rotation.x = (latArc.userData.set as (deg: number) => boolean)(lat) ? Math.PI : 0;
    }
    if (lon !== lastLon) {
      lastLon = lon;
      lonDir.set(Math.cos(lon * DEG), 0, -Math.sin(lon * DEG));
      lonArmMesh.quaternion.setFromUnitVectors(up, lonDir);
      lonTip.position.copy(lonDir);
      lonArc.rotation.x = (lonArc.userData.set as (deg: number) => boolean)(lon) ? Math.PI / 2 : -Math.PI / 2;
    }
  };

  camera.position.set(0, 1.6, D0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  meshB.visible = true;
  await warmUp(renderer, scene, camera, [shellU]);
  meshB.visible = false;

  return {
    canvas,
    renderer,
    scene,
    camera,
    key,
    camFill,
    cutU,
    setCutaway,
    books: room.books,
    fades: room.fades,
    contactMats: room.contactMats,
    props: room.props,
    spinG,
    tiltG,
    shellU,
    paintLabels,
    pin,
    ring,
    stand,
    joint,
    rigMats,
    ringMats,
    innerAxis,
    overlay,
    angles,
    horizon,
    spinArrow,
    flowMat,
    spinTip,
    flatMats,
    axisDir,
    latAid,
    latArm,
    lonAid,
    aidMats,
    setAidAngles,
    setSplit,
    halfA,
    halfB,
    earthTexture,
  };
}

// ───────────────────────── 挂载（原站 Ln()） ─────────────────────────
const TILT_POSE: Pose = { az: -38, el: 28, roll: 0 };

async function mountScene(ctx: Scene3DMountContext<BaseLab3DState>): Promise<Scene3DHandle> {
  const stage = await (stagePromise ?? (stagePromise = buildStage()));
  const {
    canvas,
    renderer,
    scene,
    camera,
    key,
    camFill,
    cutU,
    setCutaway,
    books,
    contactMats,
    props,
    spinG,
    tiltG,
    shellU,
    paintLabels,
    pin,
    ring,
    stand,
    joint,
    rigMats,
    ringMats,
    innerAxis,
    overlay,
    angles,
    horizon,
    spinArrow,
    flowMat,
    spinTip,
    flatMats,
    latAid,
    latArm,
    lonAid,
    aidMats,
    setAidAngles,
    setSplit,
    halfA,
    halfB,
  } = stage;
  const engine: LabEngine3DBridge<BaseLab3DState> = ctx.engine;
  const rawState = (): BaseLab3DState => engine.state;

  // 以 engine.state.cam.lam 为单一真相源：
  // - 2D 书页 / 城市按钮 / 挑战按钮改写 engine.state.cam.lam 时，3D 立即跟随；
  // - 3D 拖拽、自转、惯性、平滑转向或复位改写 lam 时，通过 writeLam 回写 engine.state.cam.lam，
  //   连续运动中按 180ms / 3° 节流避免 2D 书页高频重渲染，结束/退场时立即落盘零偏差。
  const engineCam = (): GlobeCam | null => {
    const cam = rawState().cam as GlobeCam | undefined;
    return cam && typeof cam === 'object' && typeof cam.lam === 'number' && Number.isFinite(cam.lam) ? cam : null;
  };
  const bootCam = engineCam();
  let lam = bootCam ? bootCam.lam : -140;
  let lastEngineLam = lam;
  let lamOut = lam;
  let lamVelocity = 0;
  let lamFly: { from: number; to: number; t0: number; dur: number } | null = null;
  let lastLamPushAt = 0;
  let wasSpinning = false;
  const writeLam = (nextLam: number, immediate = false): void => {
    lam = nextLam;
    const nowMs = performance.now();
    if (!immediate && nowMs - lastLamPushAt < 180 && Math.abs(lam - lamOut) < 3) return;
    if (Math.abs(lam - lamOut) < 1e-4 && lastEngineLam === lam) return;
    lastLamPushAt = nowMs;
    const cam = engineCam();
    lastEngineLam = lam;
    lamOut = lam;
    engine.patchState?.({
      cam: { lam, k: cam ? num(cam.k, 1) : 1, cy: cam ? num(cam.cy, 0.5) : 0.5, desk: cam ? num(cam.desk, 1) : 1 },
    } as Partial<BaseLab3DState>);
  };
  const stateOf = (): GlobeViewState => readState(rawState(), lam);

  // 画布严格以 ctx.win.clientWidth / clientHeight 为基准（免疫入场 scale 动画放大干扰），
  // 并以 100%×100% 贴合 .th-win，确保面板展开/收起全程 bufAR === cssAR（distortion = 1.000）。
  let vw = 0;
  let vh = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  const measureWin = (): boolean => {
    const nextW = ctx.win.clientWidth || Math.round(ctx.win.getBoundingClientRect().width) || window.innerWidth;
    const nextH = ctx.win.clientHeight || Math.round(ctx.win.getBoundingClientRect().height) || window.innerHeight;
    if (!nextW || !nextH) return false;
    vw = nextW;
    vh = nextH;
    return true;
  };
  measureWin();
  renderer.setPixelRatio(dpr);
  renderer.setSize(vw, vh, false);
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.opacity = '0';
  canvas.classList.remove('over-globe', 'grabbing', 'panning');
  const vig = ctx.win.querySelector('.th-vig');
  ctx.win.insertBefore(canvas, vig);

  const abort = new AbortController();
  const signal = abort.signal;

  // 相机位姿
  const poseFor = (view: string, full: boolean): Required<Pose> => {
    const base = view === 'front' ? (full ? POSES.front : POSES.flat) : view === 'tilt' ? TILT_POSE : POSES[view] ?? POSES.front;
    return { ...base, dist: D0 };
  };
  const current: Required<Pose> = { ...POSES.flat, dist: D0 };
  const goal: Required<Pose> = { ...current };
  let fly: { from: Required<Pose>; to: Required<Pose>; t0: number; dur: number } | null = null;
  const flyTo = (to: Required<Pose>, duration = 1100): void => {
    fly = { from: { ...current }, to: { ...to }, t0: performance.now(), dur: duration };
    Object.assign(goal, to);
    panGoal.px = panGoal.py = 0;
  };
  const needsLonView = (): boolean => stateOf().key === 'lon' && stateOf().lonAngle;
  const viewPose = (): Required<Pose> => {
    const pose = poseFor(rawState().view, true);
    return needsLonView() && pose.el < 36 && pose.el > -20 ? { ...pose, el: 46, roll: 0 } : pose;
  };

  // 屏幕平移（投影矩阵偏移）
  const panGoal = { zoom: 1, px: 0, py: 0 };
  const panNow = { px: 0, py: 0 };
  const stageRect = { x: 0, y: 0, w: vw, h: vh };
  const panZoom = createScreenPanZoom({
    goal: panGoal,
    pivot: () => [stageRect.x, stageRect.y],
    area: () => {
      const k = Math.max(1, goal.dist / D0);
      return [stageRect.w * k, stageRect.h * k];
    },
    zoomRange: [1, 1],
  });

  // 相机姿态 → 矩阵
  const upAxis = new V3(0, 1, 0);
  const dir = new V3();
  const forward = new V3();
  const right = new V3();
  const camUp = new V3();
  const rollRight = new V3();
  const rollUp = new V3();
  const basisMatrix = new THREE.Matrix4();
  const applyPose = (pose: Required<Pose>): void => {
    const az = pose.az * DEG;
    const el = pose.el * DEG;
    const roll = pose.roll * DEG;
    dir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
    camera.position.copy(dir).multiplyScalar(pose.dist);
    forward.copy(dir).negate();
    right.crossVectors(forward, upAxis);
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
    right.normalize();
    camUp.crossVectors(right, forward).normalize();
    rollRight.copy(right).multiplyScalar(Math.cos(roll)).addScaledVector(camUp, -Math.sin(roll));
    rollUp.copy(camUp).multiplyScalar(Math.cos(roll)).addScaledVector(right, Math.sin(roll));
    basisMatrix.makeBasis(rollRight, rollUp, dir);
    camera.quaternion.setFromRotationMatrix(basisMatrix);
    camera.updateMatrixWorld();
  };

  // 地球在屏幕上的位置与半径
  // 注意：画布现在严格等于 .th-win，面板展开造成的收窄已由 CSS 的 right/bottom 完成，
  // 因此这里不再重复扣除面板宽度（否则会二次留白）。
  const isNarrow = (): boolean => vw <= 760;
  const placeScratch = { gx: 0, gy: 0, R: 0 };
  const shiftedPlace = { gx: 0, gy: 0, R: 0 };
  const placement = (rect: { x: number; y: number; w: number; h: number }, panel: number): { gx: number; gy: number; R: number } => {
    placeScratch.gx = rect.x + rect.w / 2;
    placeScratch.gy = rect.y + rect.h * 0.5;
    placeScratch.R = isNarrow()
      ? Math.min(rect.w * 0.3, rect.h * lerp(0.3, 0.34, panel))
      : Math.min(rect.w * 0.3, rect.h * 0.3);
    return placeScratch;
  };
  const projK = Math.tan(Math.asin(1 / D0)) / Math.tan((FOV / 2) * DEG);
  const offsetMatrix = new THREE.Matrix4();
  const applyProjection = (place: { gx: number; gy: number; R: number }, k: number): void => {
    camera.aspect = vw / Math.max(1, vh);
    camera.updateProjectionMatrix();
    const scale = (place.R * k) / (vh / 2) / projK;
    // place.gx / gy 统一为 .th-win 局部坐标，直接归一化为 NDC
    offsetMatrix.set(scale, 0, 0, (place.gx / vw) * 2 - 1, 0, scale, 0, 1 - (place.gy / vh) * 2, 0, 0, 1, 0, 0, 0, 0, 1);
    camera.projectionMatrix.premultiply(offsetMatrix);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  };

  // 元素矩形（统一换算为 .th-win 局部坐标）
  const rectOf = (element: HTMLElement): { x: number; y: number; w: number; h: number } => {
    let x = 0;
    let y = 0;
    for (let node: HTMLElement | null = element; node; node = node.offsetParent as HTMLElement | null) {
      x += node.offsetLeft;
      y += node.offsetTop;
    }
    return { x: x - window.scrollX, y: y - window.scrollY, w: element.offsetWidth, h: element.offsetHeight };
  };
  const fullRect = (): { x: number; y: number; w: number; h: number } => ({ x: 0, y: 0, w: vw, h: vh });
  const bookStage = ctx.bookStage;
  const bookRect = (): { x: number; y: number; w: number; h: number } => {
    const b = bookStage.getBoundingClientRect();
    const w = ctx.win.getBoundingClientRect();
    return { x: b.left - w.left, y: b.top - w.top, w: b.width, h: b.height };
  };
  const root = bookStage.closest<HTMLElement>('#root') ?? document.getElementById('root');
  const winParent = ctx.win.parentElement;

  const applyRecede = (t: number): void => {
    if (!root) return;
    if (t <= 5e-4) {
      root.style.transform = root.style.filter = root.style.transformOrigin = '';
      return;
    }
    const pageH = window.innerHeight || vh;
    if (window.innerWidth <= 760) {
      root.style.transformOrigin = '50% 40%';
      root.style.transform = `scale(${(1 - 0.05 * t).toFixed(4)})`;
      root.style.filter = `blur(${(t * 2.4).toFixed(2)}px) brightness(${(1 - 0.2 * t).toFixed(3)})`;
      return;
    }
    const rect = rectOf(root);
    root.style.transformOrigin = `50% ${(pageH - rect.y).toFixed(0)}px`;
    root.style.transform = `perspective(${Math.round(pageH * 1.5)}px) translateY(${(t * 4).toFixed(2)}vh) rotateX(${(t * 64).toFixed(2)}deg) scale(${(1 - 0.06 * t).toFixed(4)})`;
    root.style.filter = `blur(${(t * 2.6).toFixed(2)}px) brightness(${(1 - 0.24 * t).toFixed(3)})`;
  };
  const mixRect = (
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number },
    t: number,
  ): { x: number; y: number; w: number; h: number } => ({
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    w: lerp(a.w, b.w, t),
    h: lerp(a.h, b.h, t),
  });
  const panelTarget = (): number => (rawState().panel ? 1 : 0);

  // 过渡
  let transition: { kind: 'enter' | 'exit'; t0: number; dur: number; opened: boolean; userCam: boolean; from: Required<Pose>; to: Required<Pose>; p0: number; done?: () => void } | null = null;
  let phase: 'enter' | 'open' | 'closing' = 'enter';
  let recede = 0;
  let lift = 1;
  let panelNow = 0;
  const bloom = { room: 0, lines: 0, b: 0, bv: 0 };
  let enterFrom: Required<Pose> = { ...current };
  let enterTo: Required<Pose> = { ...current };

  // 拾取（按 canvas 实际矩形换算 NDC，免疫入场缩放动画偏移）
  const tiltQuat = new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), TILT * DEG);
  const clientToLocal = (clientX: number, clientY: number): [number, number] => {
    const rect = canvas.getBoundingClientRect();
    const rx = rect.width > 0 ? ((clientX - rect.left) / rect.width) * vw : clientX;
    const ry = rect.height > 0 ? ((clientY - rect.top) / rect.height) * vh : clientY;
    return [rx, ry];
  };
  const rayAt = (x: number, y: number): { o: THREE.Vector3; d: THREE.Vector3 } => {
    const o = camera.position.clone();
    const rect = canvas.getBoundingClientRect();
    const nx = ((x - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = 1 - ((y - rect.top) / Math.max(1, rect.height)) * 2;
    const d = new V3(nx, ny, 0.5).unproject(camera).sub(o).normalize();
    return { o, d };
  };
  const scratch = new V3();
  const pickGlobe = (x: number, y: number, allowPlane: boolean): THREE.Vector3 | null => {
    const { o, d } = rayAt(x, y);
    const split = splitSpring.s;
    if (split > 0.002) {
      const axis = scratch.copy(splitAxis).transformDirection(spinG.matrixWorld);
      let best: THREE.Vector3 | null = null;
      let bestT = Infinity;
      for (const [group, sign] of [
        [halfA, 1],
        [halfB, -1],
      ] as const) {
        const center = new V3();
        group.getWorldPosition(center);
        const rel = o.clone().sub(center);
        const b = rel.dot(d);
        const c = rel.lengthSq() - 1;
        const disc = b * b - c;
        if (disc < 0) continue;
        const t = -b - Math.sqrt(disc);
        if (t <= 0 || t >= bestT) continue;
        const hit = rel.addScaledVector(d, t);
        if (hit.dot(axis) * sign < 0) continue;
        bestT = t;
        best = hit.normalize();
      }
      return best ?? (allowPlane ? o.addScaledVector(d, -o.dot(d)).normalize() : null);
    }
    const b = o.dot(d);
    const c = o.lengthSq() - 1;
    const disc = b * b - c;
    if (disc >= 0) {
      const t = -b - Math.sqrt(disc);
      if (t > 0) {
        const hit = o.clone().addScaledVector(d, t);
        if (!(cutU.uCutOn.value > 0.5 && cutSpring.s > 0.002 && hit.clone().applyMatrix4(spinG.matrixWorld.clone().invert()).dot(cutU.uCutN.value) < cutU.uCutD.value)) {
          return hit;
        }
      }
    }
    return allowPlane ? o.addScaledVector(d, -b).normalize() : null;
  };
  const toLonLat = (point: THREE.Vector3): [number, number] => {
    const local = point.clone().normalize().applyQuaternion(tiltQuat);
    const lon = Math.atan2(-local.z, local.x) / DEG;
    return [wrapLon(lon - (lam - 90)), Math.asin(clamp(local.y, -1, 1)) / DEG];
  };

  // 交互
  const pointers = new Map<number, { x: number; y: number }>();
  let drag: { kind: 'spin' | 'orbit' | 'pan' | 'pinch' | 'none'; grab?: number; x: number; y: number; x0: number; y0: number; t0: number; moved: number; last: number; tap?: boolean; slop?: number; d?: number; mx?: number; my?: number } | null = null;
  const hover = { on: false, lon: 0, lat: 0, x: 0, y: 0, dirty: false };
  const isOpen = (): boolean => phase === 'open' && transition?.kind !== 'exit';
  const userCam = (): void => {
    if (transition) transition.userCam = true;
    fly = null;
  };

  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (!isOpen()) return;
      if (hover.on) {
        hover.on = false;
        hover.dirty = true;
      }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
      if (pointers.size === 2) {
        if (drag?.kind === 'spin') engine.spinEnd?.(false);
        const [a, b] = [...pointers.values()];
        userCam();
        drag = { kind: 'pinch', x: 0, y: 0, x0: 0, y0: 0, t0: 0, moved: 0, last: 0, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        return;
      }
      if (panZoom.isPan(event) || panZoom.panMode()) {
        if (event.button === 1) event.preventDefault();
        userCam();
        Object.assign(goal, current);
        drag = { kind: 'pan', x: event.clientX, y: event.clientY, x0: event.clientX, y0: event.clientY, t0: performance.now(), moved: 0, last: 0, tap: !panZoom.isPan(event), slop: panZoom.slop(event) };
        canvas.classList.add('grabbing', 'panning');
        return;
      }
      const hit = pickGlobe(event.clientX, event.clientY, false);
      if (!hit) {
        userCam();
        Object.assign(goal, current);
      } else {
        fly = null;
      }
      if (hit) {
        const [grab] = toLonLat(hit);
        drag = { kind: 'spin', grab, x: event.clientX, y: event.clientY, x0: event.clientX, y0: event.clientY, t0: performance.now(), moved: 0, last: performance.now() };
        engine.spinStart?.();
        canvas.classList.add('grabbing');
      } else {
        drag = { kind: 'orbit', x: event.clientX, y: event.clientY, x0: event.clientX, y0: event.clientY, t0: performance.now(), moved: 0, last: 0 };
        canvas.classList.add('grabbing');
      }
    },
    { signal },
  );

  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!pointers.has(event.pointerId)) {
        if (!isOpen()) return;
        const hit = pickGlobe(event.clientX, event.clientY, false);
        canvas.classList.toggle('over-globe', !!hit);
        if (hit && stateOf().key === 'grid') {
          const [lon, lat] = toLonLat(hit);
          const [lx, ly] = clientToLocal(event.clientX, event.clientY);
          Object.assign(hover, { on: true, lon, lat, x: lx, y: ly, dirty: true });
        } else if (hover.on) {
          hover.on = false;
          hover.dirty = true;
        }
        return;
      }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (!drag) return;
      if (drag.kind === 'pinch' && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const distance = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        panZoom.pan(mx - (drag.mx ?? mx), my - (drag.my ?? my));
        zoomBy(drag.d! / distance, mx, my);
        drag.d = distance;
        drag.mx = mx;
        drag.my = my;
      } else if (drag.kind === 'pan') {
        panZoom.pan(event.clientX - drag.x, event.clientY - drag.y);
        drag.x = event.clientX;
        drag.y = event.clientY;
      } else if (drag.kind === 'spin') {
        const hit = pickGlobe(event.clientX, event.clientY, true);
        if (hit) {
          const [lon] = toLonLat(hit);
          const delta = wrapLon(lon - (drag.grab ?? 0));
          if (Math.abs(delta) > 1e-4) {
            lamVelocity = delta;
            writeLam(lam + delta, false);
          }
        }
        drag.moved = Math.max(drag.moved, Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0));
        drag.last = performance.now();
      } else if (drag.kind === 'orbit') {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        drag.x = event.clientX;
        drag.y = event.clientY;
        drag.moved = Math.max(drag.moved, Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0));
        goal.az = clamp(goal.az - dx * 0.26, AZ[0], AZ[1]);
        goal.el = clamp(goal.el + dy * 0.2, EL[0], EL[1]);
        goal.roll = 0;
        if (!rawState().freeCam) {
          const pose = viewPose();
          if (Math.abs(goal.az - pose.az) + Math.abs(goal.el - pose.el) > 6) engine.leaveView();
        }
      }
    },
    { signal },
  );

  const endPointer = (event: PointerEvent): void => {
    if (!pointers.delete(event.pointerId)) return;
    canvas.classList.remove('grabbing', 'panning');
    if (!drag) return;
    if (drag.kind === 'pan' && drag.tap && Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0) <= (drag.slop ?? 6) && performance.now() - drag.t0 < 450) {
      const hit = pickGlobe(event.clientX, event.clientY, false);
      if (hit) {
        const [lon, lat] = toLonLat(hit);
        dropPin(lon, lat);
      }
    }
    if (drag.kind === 'spin') {
      const now = performance.now();
      if (now - drag.last > 80) lamVelocity = 0;
      writeLam(lam, true);
      engine.spinEnd?.(now - drag.last < 80);
      if (drag.moved < 6 && now - drag.t0 < 450) {
        const hit = pickGlobe(event.clientX, event.clientY, false);
        if (hit) {
          const [lon, lat] = toLonLat(hit);
          dropPin(lon, lat);
        }
      }
    }
    drag = pointers.size ? { kind: 'none', x: 0, y: 0, x0: 0, y0: 0, t0: 0, moved: 0, last: 0 } : null;
  };
  canvas.addEventListener('pointerup', endPointer, { signal });
  canvas.addEventListener('pointercancel', endPointer, { signal });
  canvas.addEventListener(
    'pointerleave',
    () => {
      if (hover.on) {
        hover.on = false;
        hover.dirty = true;
      }
    },
    { signal },
  );

  const zoomBy = (scale: number, cx: number, cy: number): void => {
    const [lx, ly] = clientToLocal(cx, cy);
    goal.dist = clamp(goal.dist * scale, DIST[0], DIST[1]);
    panZoom.about(goal.dist / current.dist, lx, ly);
  };
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (!isOpen()) return;
      event.preventDefault();
      userCam();
      zoomBy(wheelScale(event), event.clientX, event.clientY);
    },
    { passive: false, signal },
  );
  canvas.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
  canvas.addEventListener(
    'dblclick',
    (event) => {
      if (isOpen() && !pickGlobe(event.clientX, event.clientY, false)) flyTo(viewPose(), 900);
    },
    { signal },
  );

  // 图钉（内部状态 + 回调）
  let internalPin: GlobePin | null = null;
  let pinT = 1;
  let pinT0 = performance.now();
  const dropPin = (lon: number, lat: number): void => {
    internalPin = { lon, lat };
    pinT0 = performance.now();
    engine.tapAt?.(lon, lat);
    engine.patchState?.({ pin: internalPin } as Partial<BaseLab3DState>);
  };

  // 标注层
  const labels = createLabelLayer({ layer: ctx.layer, svg: ctx.svg });
  const { el, shape, put, hand, tag, dotAt, line, head, note } = labels;
  let labelCenter: [number, number, number] = [0, 0, 1];
  const proj = new V3();
  const toScreen = (point: THREE.Vector3): [number, number] => {
    proj.copy(point).project(camera);
    return [((proj.x + 1) / 2) * vw, ((1 - proj.y) / 2) * vh];
  };
  const local = new V3();
  const dirTmp = new V3();
  const pointTmp = new V3();
  const normTmp = new V3();
  const poleTmp = new V3();
  const southPoleTmp = new V3();
  const camTiltTmp = new V3();
  const invSpinMat = new THREE.Matrix4();
  const pinDirTmp = new V3();
  const globePoint = (lon: number, lat: number, radius = 1): THREE.Vector3 =>
    lonLatToVec3(lon, lat, pointTmp, radius).applyMatrix4(spinG.matrixWorld);
  const info = (lon: number, lat: number, radius = 1): { x: number; y: number; f: number; occ: boolean } => {
    const point = globePoint(lon, lat, radius);
    dirTmp.copy(camera.position).sub(point).normalize();
    const facing = normTmp.copy(point).normalize().dot(dirTmp);
    const [x, y] = toScreen(point);
    return { x, y, f: facing, occ: ringOccluded(point) };
  };
  const ringInner = RING - RW / 2 - 0.006;
  const ringOuter = RING + RW / 2 + 0.006;
  const camLocal = new V3();
  const pointLocal = new V3();
  const ringOccluded = (point: THREE.Vector3): boolean => {
    const view = stateOf();
    if (view.cam.desk < 0.3) return false;
    camLocal.copy(camera.position).applyQuaternion(tiltQuat);
    pointLocal.copy(point).applyQuaternion(tiltQuat);
    const dz = camLocal.z - pointLocal.z;
    if (Math.abs(dz) < 1e-6) return false;
    const t = camLocal.z / dz;
    if (t <= 0 || t >= 1) return false;
    const x = camLocal.x + (pointLocal.x - camLocal.x) * t;
    const y = camLocal.y + (pointLocal.y - camLocal.y) * t;
    const r = Math.hypot(x, y);
    return r > ringInner && r < ringOuter && x > -0.01;
  };

  const face = (f: number, edge = 0.12): number => smooth(Math.sin(edge), Math.sin(edge) + 0.09, f);
  const visible = (item: { occ: boolean; f: number }, edge = 0.12): number => (item.occ ? 0 : face(item.f, edge));

  // 候选标签切换：只在明显更好时换位，并做 320ms 交叉淡入
  const switches = new Map<string, { cur: number; prev: number | null; t: number }>();
  const choose = (id: string, candidates: readonly number[], score: (value: number) => number, now: number): Array<[number, number]> => {
    let best = candidates[0];
    let bestScore = -Infinity;
    for (const candidate of candidates) {
      const value = score(candidate);
      if (value > bestScore) {
        bestScore = value;
        best = candidate;
      }
    }
    let entry = switches.get(id);
    if (!entry) {
      entry = { cur: best, prev: null, t: -1e9 };
      switches.set(id, entry);
    } else if (entry.cur !== best) {
      const currentScore = score(entry.cur);
      if (currentScore < 0.42 && bestScore > currentScore + 0.15) {
        entry.prev = entry.cur;
        entry.cur = best;
        entry.t = now;
      }
    }
    const k = clamp((now - entry.t) / 320, 0, 1);
    if (k < 1) labels.busy();
    const result: Array<[number, number]> = [[entry.cur, k]];
    if (entry.prev !== null && k < 1) result.push([entry.prev, 1 - k]);
    return result;
  };

  const leader = (id: string, at: { x: number; y: number }, placed: number | null, opacity: number, color: string, fs: number): void => {
    line(`${id}l`, [
      [at.x, at.y],
      [at.x, (placed ?? at.y) + fs * 0.62],
    ], { color, width: 1.2, op: opacity * 0.85 });
    const dot = shape(`${id}c`, 'circle');
    dot.setAttribute('cx', at.x.toFixed(1));
    dot.setAttribute('cy', at.y.toFixed(1));
    dot.setAttribute('r', '2.8');
    dot.setAttribute('fill', color);
    dot.setAttribute('stroke', 'rgba(255,252,244,.95)');
    dot.setAttribute('stroke-width', '1.3');
    dot.setAttribute('opacity', String(opacity));
  };

  const arrows = (id: string, a: { x: number; y: number }, b: { x: number; y: number }, from: string, to: string, color: string, opacity: number, fs: number): void => {
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const reach = fs * 1.35;
    head(`${id}a`, b.x, b.y, angle, fs * 0.75, color, opacity);
    head(`${id}b`, a.x, a.y, angle + Math.PI, fs * 0.75, color, opacity);
    hand(`${id}c`, to, b.x + Math.cos(angle) * reach, b.y + Math.sin(angle) * reach, { size: 1.05, color, weight: 800, op: opacity });
    hand(`${id}d`, from, a.x - Math.cos(angle) * reach, a.y - Math.sin(angle) * reach, { size: 1.05, color, weight: 800, op: opacity });
  };

  const LON_CANDIDATES = Array.from({ length: 12 }, (_, i) => -180 + i * 30);
  const ARROW_CANDIDATES = Array.from({ length: 8 }, (_, i) => -180 + i * 45);
  let aidOpacity = 0;
  let lastLabelsKey = '';
  let lastPinKey = '';
  let pinStart = 0;

  const drawLabels = (frame: { Rs: number; cx: number; cy: number; fs: number }, now: number): boolean => {
    labels.begin(frame.fs, vw, labelCenter, vh);
    const view = stateOf();
    const key = view.key;
    const desk = view.cam.desk;
    const fs = frame.fs;
    const cx = frame.cx;
    const cy = frame.cy;
    const splitActive = splitSpring.s > 0.01 || cutSpring.s > 0.01;

    if (key === 'lat' && !splitActive) {
      if (Math.abs(view.lat) < 90) {
        for (const [lon, alpha] of choose('lat-tag', LON_CANDIDATES, (value) => {
          const item = info(value, view.lat);
          return item.occ ? -1 : item.f + 0.3 * clamp((item.x - cx) / Math.max(1, frame.Rs), -1, 1);
        }, now)) {
          const item = info(lon, view.lat);
          const opacity = visible(item, 0.05) * alpha;
          const placed = tag(`lt@${lon}`, latCode(view.lat).zh, item.x, item.y - fs * 1.75, { dot: PALETTE.amberHi, op: opacity });
          leader(`ls@${lon}`, item, placed, opacity, PALETTE.amberHi, fs);
        }
        for (const [lon, alpha] of choose('lat-arrows', ARROW_CANDIDATES, (value) => {
          const a = info(value - 14, view.lat);
          const b = info(value + 14, view.lat);
          return a.occ || b.occ ? -1 : Math.min(a.f, b.f);
        }, now)) {
          const a = info(lon - 14, view.lat);
          const b = info(lon + 14, view.lat);
          arrows(`dl@${lon}`, a, b, '西', '东', PALETTE.amberHi, Math.min(visible(a, 0.05), visible(b, 0.05)) * alpha, fs);
        }
      } else {
        const item = info(0, view.lat);
        dotAt('lp', item.x, item.y, visible(item, 0));
        tag('lt', `${latCode(view.lat).zh}：纬线缩成一个点`, item.x, item.y - fs * 1.7, { dot: PALETTE.amberHi, op: visible(item, 0) });
      }
    }
    if (key === 'lon' && !splitActive) {
      for (const [lat, alpha] of choose('lon-tag', [54, 32, -32, -54], (value) => {
        const item = info(view.lon, value);
        return item.occ ? -1 : item.f + (value > 0 ? 0.08 : 0);
      }, now)) {
        const item = info(view.lon, lat);
        const opacity = visible(item, 0.04) * alpha;
        const placed = tag(`lt2@${lat}`, lonCode(view.lon).zh, item.x, item.y - fs * 1.75, { dot: PALETTE.blueHi, op: opacity });
        leader(`ls2@${lat}`, item, placed, opacity, PALETTE.blueHi, fs);
      }
      for (const [lon, alpha] of choose('lon-arrows', [-20, 0, 20], (value) => {
        const a = info(view.lon, value - 12);
        const b = info(view.lon, value + 12);
        return a.occ || b.occ ? -1 : Math.min(a.f, b.f);
      }, now)) {
        const a = info(view.lon, lon - 12);
        const b = info(view.lon, lon + 12);
        arrows(`dm@${lon}`, a, b, '南', '北', PALETTE.blueHi, Math.min(visible(a, 0.05), visible(b, 0.05)) * alpha, fs);
      }
    }
    if (key === 'lat' && latAid.visible) {
      const half = (view.lat / 2) * DEG;
      const at = (x: number, y: number): [number, number] => toScreen(latArm.localToWorld(local.set(x, y, 0)));
      const arcPoint = at(Math.cos(half) * 0.6, Math.sin(half) * 0.6);
      tag('lat-ang', `纬度 ${Math.abs(view.lat)}°`, arcPoint[0], arcPoint[1], { size: 0.95, fill: PALETTE.amberHi, border: 'rgba(110,50,8,.5)', color: '#fff', op: aidOpacity });
      const center = at(0, 0);
      hand('lat-o', '地心', center[0], center[1] + fs * 1.1, { size: 0.85, color: '#3d2c12', weight: 700, op: aidOpacity });
      const equator = at(-0.55, 0);
      hand('lat-eq', '赤道面', equator[0], equator[1] + fs * 0.95, { size: 0.85, color: PALETTE.red, weight: 700, op: aidOpacity });
      const axis = at(0, 0.72);
      hand('lat-ax', '地轴', axis[0] + fs * 1.4, axis[1], { size: 0.85, color: '#3d2c12', weight: 700, op: aidOpacity });
    }
    if (key === 'lon' && lonAid.visible) {
      const lon = wrapLon(view.lon);
      const at = (deg: number, radius: number): [number, number] =>
        toScreen(spinG.localToWorld(local.set(Math.cos(deg * DEG) * radius, 0.01, -Math.sin(deg * DEG) * radius)));
      const arcPoint = at(lon / 2, 0.62);
      tag('lon-ang', `经度 ${Math.abs(lon)}°`, arcPoint[0], arcPoint[1], { size: 0.95, fill: PALETTE.blueHi, border: 'rgba(10,40,90,.5)', color: '#fff', op: aidOpacity });
      const center = toScreen(spinG.localToWorld(local.set(0, 0.01, 0)));
      hand('lon-o', '地心（地轴穿过这里）', center[0], center[1] + fs * 1.1, { size: 0.82, color: '#3d2c12', weight: 700, op: aidOpacity });
      const pm = at(0, 1.13);
      hand('lon-pm', '0° 经线', pm[0], pm[1], { size: 0.85, color: PALETTE.pm, weight: 700, op: aidOpacity });
      if (Math.abs(lon) > 12) {
        const selected = at(lon, 1.13);
        const text = lonCode(lon).zh;
        hand('lon-sel', text.endsWith('经线') ? text : `${text}经线`, selected[0], selected[1], { size: 0.85, color: PALETTE.blueHi, weight: 700, op: aidOpacity });
      }
    }
    if (key === 'grid') {
      if (hover.on && !drag) {
        tag('hv', `${latCode(hover.lat).code}，${lonCode(hover.lon).code}`, hover.x + 16, hover.y - 18, { align: 'left', size: 0.86, fill: 'rgba(47,38,30,.88)', color: '#fff', border: 'transparent' });
      }
      const pinState = currentPin();
      if (pinState && !splitActive) {
        const lon = wrapLon(pinState.lon);
        const lat = pinState.lat;
        if (pinT > 0.45 && Math.abs(lon) >= 1) {
          let found: { x: number; y: number } | null = null;
          for (const k of [0.5, 0.7, 0.3, 0.85]) {
            const item = info(lon * k, 0);
            if (visible(item, 0.12) > 0.5) {
              found = item;
              break;
            }
          }
          if (found) tag('pl', lonCode(lon).zh, found.x, found.y + fs * 1.5, { size: 0.86, fill: PALETTE.blueHi, border: 'rgba(10,40,90,.5)', color: '#fff', op: smooth(0.45, 0.55, pinT) });
        }
        if (pinT > 0.95 && Math.abs(lat) >= 1) {
          let found: { x: number; y: number } | null = null;
          for (const k of [0.5, 0.7, 0.3]) {
            const item = info(lon, lat * k);
            if (visible(item, 0.12) > 0.5) {
              found = item;
              break;
            }
          }
          if (found) tag('pa', latCode(lat).zh, found.x + fs * 0.9, found.y, { align: 'left', size: 0.86, fill: PALETTE.amberHi, border: 'rgba(110,50,8,.5)', color: '#fff' });
        }
        const origin = info(0, 0);
        hand('p0', '0°，0°', origin.x, origin.y + fs * 1.3, { size: 0.82, color: PALETTE.ink, weight: 700, op: visible(origin, 0.1) * smooth(0.02, 0.1, pinT) });
      }
      if (pinState) {
        const base = info(pinState.lon, pinState.lat);
        const tip = info(pinState.lon, pinState.lat, 1.16);
        tag('pt', `${pinState.name ? `${pinState.name} ` : ''}${latCode(pinState.lat).code}，${lonCode(pinState.lon).code}`, tip.x + fs * 1.1, tip.y - fs * 0.6, { align: 'left', op: tip.occ ? 0 : face(base.f, 0) });
      }
      const challenge = GLOBE_CHALLENGES[view.chal];
      if (challenge && view.chalShow) {
        const item = info(challenge.lon, challenge.lat);
        tag('tg', `目标 ${latCode(challenge.lat).code}，${lonCode(challenge.lon).code}`, item.x, item.y + fs * 2.7, { dot: PALETTE.ok, op: visible(item, 0) });
      }
    }

    // 南北极与地轴
    const pole = halfA.getWorldPosition(poleTmp);
    const north = toScreen(pole);
    const south = toScreen(southPoleTmp.copy(pole).negate());
    let nx = north[0] - cx;
    let ny = north[1] - cy;
    const nl = Math.hypot(nx, ny);
    if (nl < frame.Rs * 0.02) {
      nx = 0;
      ny = -1;
    } else {
      nx /= nl;
      ny /= nl;
    }
    if (key === 'globe' || desk < 0.5) {
      dotAt('pn', north[0], north[1], face(info(0, 90).f, 0.02));
      dotAt('ps', south[0], south[1], face(info(0, -90).f, 0.02));
      if (key === 'globe' && desk > 0.5) {
        const reach = frame.Rs * 1.1;
        const alpha = smooth(0.5, 0.8, desk);
        if (view.angles) {
          const mid66 = (90 - TILT) / 2;
          const mid23 = (90 - TILT + 90) / 2;
          const p66 = toScreen(local.set(Math.cos(mid66 * DEG) * 0.5, Math.sin(mid66 * DEG) * 0.5, 0));
          const p23 = toScreen(local.set(Math.cos(mid23 * DEG) * 0.75, Math.sin(mid23 * DEG) * 0.75, 0));
          tag('g66', '66.5°', p66[0], p66[1], { size: 1.05, fill: PALETTE.red, border: 'rgba(80,16,14,.55)', color: '#fff', op: alpha });
          tag('g23', '23.5°', p23[0], p23[1], { size: 0.9, fill: '#b8740f', border: 'rgba(110,70,10,.55)', color: '#fff', op: alpha });
          const hz = toScreen(local.set(-1.3, 0, 0));
          hand('hz', '水平面', hz[0], hz[1] - fs * 0.95, { size: 0.85, color: PALETTE.soft, align: 'left', op: alpha });
        }
        note('n1', north[0], north[1], cx + nx * reach + fs * 2.4, cy + ny * reach - fs * 1.2, '北极（N）', { key: PALETTE.red, op: alpha });
        if (spinArrow.visible) {
          const tip = toScreen(spinArrow.localToWorld(local.copy(spinTip)));
          hand('spin-dir', view.spin ? '自西向东转' : '自西向东', tip[0] - fs * 0.4, tip[1] - fs * 1.05, { size: 0.9, color: PALETTE.red, weight: 700, align: 'right', op: alpha });
        }
        tag('s1', '南极（S）', cx - nx * reach - fs * 4, cy - ny * reach + fs * 0.4, { key: PALETTE.red, size: 0.95, op: alpha });
        note('ax', cx - nx * frame.Rs * 0.36, cy - ny * frame.Rs * 0.36, cx - frame.Rs * 1.32, cy + frame.Rs * 0.5, '地轴：人们假想的轴', { key: '#5a4426', op: alpha });
      }
    }
    if (desk < 0.5) {
      // 从极点上空看自转方向
      invSpinMat.copy(spinG.matrixWorld).invert();
      const camInGlobe = camTiltTmp.copy(camera.position).applyMatrix4(invSpinMat).normalize();
      const lon = Math.atan2(-camInGlobe.z, camInGlobe.x) / DEG;
      const northUp = camInGlobe.y >= 0;
      const lat = northUp ? 60 : -60;
      const a = info(lon, lat);
      const b = info(lon + 10, lat);
      let delta = Math.atan2(b.y - cy, b.x - cx) - Math.atan2(a.y - cy, a.x - cx);
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;
      const counter = delta < 0;
      const alpha = Math.max(0, 1 - desk * 2);
      const radius = frame.Rs * 1.09;
      const start = -Math.PI * 0.95;
      const sweep = Math.PI * 0.5;
      const arc = shape('rot');
      arc.setAttribute('d', `M${cx + Math.cos(start) * radius} ${cy + Math.sin(start) * radius} A${radius} ${radius} 0 0 1 ${cx + Math.cos(start + sweep) * radius} ${cy + Math.sin(start + sweep) * radius}`);
      arc.setAttribute('fill', 'none');
      arc.setAttribute('stroke', PALETTE.red);
      arc.setAttribute('stroke-width', '2.2');
      arc.setAttribute('stroke-linecap', 'round');
      arc.setAttribute('opacity', String(alpha));
      const at = counter ? start : start + sweep;
      head('roth', cx + Math.cos(at) * radius, cy + Math.sin(at) * radius, at + (counter ? -Math.PI / 2 : Math.PI / 2), fs * 0.9, PALETTE.red, alpha);
      tag('rott', `从${northUp ? '北' : '南'}极上空看：${counter ? '逆时针' : '顺时针'}转`, cx, cy - radius - fs * 1.7, { dot: PALETTE.red, size: 1.05, op: alpha });
      hand('rotp', northUp ? '北极' : '南极', cx, cy + fs * 1.3, { size: 1, weight: 700, op: alpha });
    }
    return labels.end();
  };

  const currentPin = (): GlobePin | null => {
    const external = rawState().pin as GlobePin | null | undefined;
    if (external && typeof external === 'object') return external;
    return internalPin ?? stateOf().pin;
  };

  // 弹簧：剖切（split）与立体角（cut）
  const splitSpring = { s: 0, v: 0, mode: 'ew' as 'ew' | 'ns', want: null as 'ew' | 'ns' | null };
  const cutSpring = { s: 0, mode: 'lat' as 'lat' | 'lon', want: null as 'lat' | 'lon' | null, from: 0, to: 0, t0: 0, dur: 1, fresh: true, ang: 0, psi: 0, arm: 0, armSet: false, lonSide: 1 };
  const splitAxis = new V3();
  const aidNormal = new V3();

  // 帧循环
  let raf = 0;
  let lastFrame = performance.now();
  let lastViewSeq = rawState().viewSeq;
  let lastResetSeq = rawState().resetSeq;
  let lastSignature = '';
  let lastCanvasOpacity = '';
  let lastBg = '';
  let lastRecede = '';
  let lastFs = '';
  let lastGx = '';
  let lastGy = '';
  let forceRender = true;

  const frame = (now: number): void => {
    raf = requestAnimationFrame(frame);
    const pageHidden = document.visibilityState === 'hidden' || globeGlLost;
    // 入场/退场仍要推进，否则隐藏标签页时剧场关不掉；稳态才整帧停住
    const transitioning = transition?.kind === 'enter' || transition?.kind === 'exit';
    if (pageHidden && !transitioning) {
      lastFrame = now;
      return;
    }
    const dtMs = Math.min(64, now - lastFrame);
    lastFrame = now;
    // 面板展开/收起过渡期间每帧校验 .th-win 实时尺寸，确保零滞后帧（bufAR/cssAR 恒等于 1.000）
    const curW = ctx.win.clientWidth;
    const curH = ctx.win.clientHeight;
    if (curW > 0 && curH > 0 && (curW !== vw || curH !== vh)) resize();
    const view = stateOf();
    let dirty = false;
    if (hover.dirty) {
      hover.dirty = false;
      dirty = true;
    }
    if (rawState().viewSeq !== lastViewSeq) {
      lastViewSeq = rawState().viewSeq;
      if (transition?.kind !== 'exit') {
        if (transition) transition.userCam = true;
        flyTo(viewPose(), 1100);
      }
    }
    if (rawState().resetSeq !== lastResetSeq) {
      lastResetSeq = rawState().resetSeq;
      if (transition?.kind !== 'exit') {
        if (transition) transition.userCam = true;
        // 复位后的经度以 2D 引擎为准（引擎 reset 会重写 cam.lam），不再硬编码 -140
        lam = engineCam()?.lam ?? -140;
        lamVelocity = 0;
        lamFly = null;
        lastEngineLam = lam;
        lamOut = lam;
        internalPin = null;
        flyTo(poseFor(rawState().view, true), 1000);
      }
    }

    // 2D 书页（城市按钮 / 挑战按钮 / 书页拖拽）改写了 cam.lam：跟随它
    {
      const cam = engineCam();
      if (cam && cam.lam !== lastEngineLam && !drag && !lamFly) {
        lam = cam.lam;
        lastEngineLam = cam.lam;
        lamOut = cam.lam;
        lamVelocity = 0;
        dirty = true;
      }
    }

    // 图钉来路动画
    const framePin = currentPin();
    const pinKey = framePin && view.key === 'grid' ? `${framePin.lat},${framePin.lon}` : '';
    if (pinKey !== lastPinKey) {
      lastPinKey = pinKey;
      pinStart = now;
    }
    pinT = pinKey ? easeIO(clamp((now - pinStart) / (calm() ? 1 : 1100), 0, 1)) : 1;
    if (pinKey && pinT < 1) dirty = true;

    // 自转（自动旋转 / 惯性 / 平滑转向）
    let flushLam = false;
    if (view.spin && !drag) {
      lam += (dtMs / 1000) * 14;
      dirty = true;
      wasSpinning = true;
    } else if (wasSpinning) {
      wasSpinning = false;
      flushLam = true;
    }
    if (lamFly) {
      const t = clamp((now - lamFly.t0) / lamFly.dur, 0, 1);
      lam = lerp(lamFly.from, lamFly.to, easeIO(t));
      if (t >= 1) {
        lamFly = null;
        flushLam = true;
      }
      dirty = true;
    } else if (!drag && Math.abs(lamVelocity) > 1e-3) {
      lam += lamVelocity;
      lamVelocity *= Math.exp(-dtMs / 220);
      if (Math.abs(lamVelocity) < 0.02) {
        lamVelocity = 0;
        flushLam = true;
      }
      dirty = true;
    }
    // 单一真相源回写：持续自转/惯性期间节流，停止瞬间立即落盘
    if (!drag && (flushLam || Math.abs(lam - lamOut) > 0.02)) writeLam(lam, flushLam);

    // 剖切 / 立体角状态机
    {
      const wantSplit = view.key === 'lon' && view.splitEW ? 'ew' : view.key === 'lat' && view.splitNS ? 'ns' : null;
      if (wantSplit === 'ns' && wantSplit !== splitSpring.want && current.el < 24 && !transition) {
        flyTo({ ...current, el: 26, roll: 0 }, 900);
      }
      splitSpring.want = wantSplit;
      if (wantSplit) splitSpring.mode = wantSplit;
      const target = wantSplit ? 1 : 0;
      const step = Math.min(0.05, dtMs / 1000);
      splitSpring.v += (110 * (target - splitSpring.s) - 15 * splitSpring.v) * step;
      splitSpring.s = Math.max(0, splitSpring.s + splitSpring.v * step);
      if (Math.abs(splitSpring.v) > 0.001 || Math.abs(target - splitSpring.s) > 0.001) dirty = true;
      else {
        splitSpring.s = target;
        splitSpring.v = 0;
      }

      const wantCut = view.key === 'lat' && view.latAngle && view.cam.desk > 0.5 ? 'lat' : view.key === 'lon' && view.lonAngle ? 'lon' : null;
      const side = rawState().view === 'south' ? -1 : 1;
      if (wantCut === 'lon' && cutSpring.mode === 'lon' && !cutSpring.fresh && side !== cutSpring.lonSide) {
        // 视角翻到另一侧时先收起再展开
      }
      if (wantCut === 'lon' && wantCut !== cutSpring.want && current.el < 36 && current.el > -20 && view.cam.desk > 0.5 && !transition) {
        flyTo({ ...current, el: 46, roll: 0 }, 900);
      }
      cutSpring.want = wantCut;
      if (wantCut) cutSpring.mode = wantCut;
      const to = wantCut ? 1 : 0;
      if (to !== cutSpring.to) {
        cutSpring.from = cutSpring.s;
        cutSpring.to = to;
        cutSpring.t0 = now;
        cutSpring.dur = calm() ? 1 : (to ? 820 : 760) * Math.max(0.4, Math.abs(to - cutSpring.s)) * SLOW;
      }
      const k = clamp((now - cutSpring.t0) / cutSpring.dur, 0, 1);
      cutSpring.s = cutSpring.from + (cutSpring.to - cutSpring.from) * cutEase(k);
      if (k < 1) dirty = true;
      if (splitSpring.s > 0.002) {
        setSplit(splitSpring.mode, splitSpring.s);
        splitAxis.set(splitSpring.mode === 'ew' ? Math.cos(70 * DEG) : 0, splitSpring.mode === 'ew' ? 0 : 1, splitSpring.mode === 'ew' ? -Math.sin(70 * DEG) : 0);
      } else if (cutSpring.s > 0.002) {
        if (cutSpring.mode === 'lat') {
          const cameraInTilt = camTiltTmp.copy(camera.position).applyQuaternion(tiltQuat);
          const psi = -(view.cam.lam - 90) * DEG;
          const cosPsi = Math.cos(psi);
          const sinPsi = Math.sin(psi);
          const va = Math.atan2(-cameraInTilt.z, cameraInTilt.x) + 42 * DEG;
          const hx = -Math.cos(va);
          const hz = Math.sin(va);
          const ang = Math.atan2(-hx * sinPsi + hz * cosPsi, hx * cosPsi + hz * sinPsi);
          if (cutSpring.fresh) {
            cutSpring.ang = ang;
            cutSpring.fresh = false;
            cutSpring.armSet = false;
          } else if (fly) {
            const delta = ang - cutSpring.ang;
            cutSpring.ang += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dtMs / 180));
            cutSpring.armSet = false;
          }
          const ca = Math.cos(cutSpring.ang);
          const sa = Math.sin(cutSpring.ang);
          cutSpring.psi = Math.atan2(ca * sinPsi + sa * cosPsi, -(ca * cosPsi - sa * sinPsi));
          setCutaway('lat', cutSpring.s, aidNormal.set(ca, 0, sa));
        } else {
          if (cutSpring.fresh) {
            cutSpring.lonSide = side;
            cutSpring.fresh = false;
          }
          setCutaway('lon', cutSpring.s, aidNormal.set(0, -cutSpring.lonSide, 0));
        }
      } else {
        setSplit(splitSpring.mode, 0);
        cutSpring.fresh = true;
      }
    }

    // 相机：阻尼逼近 / 飞行动画
    let rect = fullRect();
    if (transition) {
      dirty = true;
      const t = clamp((now - transition.t0) / transition.dur, 0, 1);
      if (transition.kind === 'enter') {
        recede = smooth(0, 0.09, t);
        if (t > 0.04) bookStage.classList.add('lifted');
        applyRecede(fall(clamp((t - 0.02) / 0.76, 0, 1)));
        lift = morphIn(clamp((t - 0.08) / 0.6, 0, 1));
        bloom.room = sine(clamp((t - 0.075) / 0.63, 0, 1));
        bloom.lines = 1 - Math.pow(1 - clamp((t - 0.12) / 0.5, 0, 1), 3);
        const poseT = easeIO(clamp((t - 0.2) / 0.8, 0, 1));
        if (transition.userCam) {
          // 用户已手动操作：保持当前相机
        } else {
          Object.assign(current, lerpPose(enterFrom, enterTo, poseT));
          Object.assign(goal, current);
        }
        panelNow = lift * panelTarget();
        if (!transition.opened && t > 0.5) {
          transition.opened = true;
          phase = 'open';
          ctx.onPhase('open');
        }
        if (t >= 1) {
          transition = null;
          phase = 'open';
          bloom.room = 1;
          bloom.lines = 1;
          engine.setPaused2d(true);
        }
      } else {
        const poseT = easeIO(clamp(t / 0.85, 0, 1));
        Object.assign(current, lerpPose(transition.from, transition.to, poseT));
        Object.assign(goal, current);
        bloom.room = 1 - sine(clamp(t / 0.72, 0, 1));
        lift = 1 - morphOut(clamp((t - 0.14) / 0.82, 0, 1));
        panelNow = transition.p0 * (1 - poseT);
        applyRecede(1 - sine(clamp((t - 0.22) / 0.72, 0, 1)));
        if (t > 0.66) bookStage.classList.remove('lifted');
        recede = 1 - smooth(0.88, 1, t);
        if (t >= 1) {
          const done = transition.done;
          transition = null;
          cancelAnimationFrame(raf);
          done?.();
          return;
        }
      }
      rect = mixRect(bookRect(), fullRect(), lift);
    } else {
      lift = 1;
      // 阻尼
      const k = 1 - Math.exp(-dtMs / 85);
      let moved = false;
      for (const field of ['az', 'el', 'roll', 'dist'] as const) {
        const delta = goal[field] - current[field];
        if (Math.abs(delta) > 1e-4) {
          current[field] += delta * k;
          moved = true;
        } else current[field] = goal[field];
      }
      for (const field of ['px', 'py'] as const) {
        const delta = panGoal[field] - panNow[field];
        if (Math.abs(delta) > 0.05) {
          panNow[field] += delta * k;
          moved = true;
        } else panNow[field] = panGoal[field];
      }
      if (fly) {
        const t = clamp((now - fly.t0) / fly.dur, 0, 1);
        Object.assign(current, lerpPose(fly.from, fly.to, easeIO(t)));
        if (t >= 1) fly = null;
        moved = true;
      }
      if (moved) dirty = true;
      const target = panelTarget();
      const delta = target - panelNow;
      if (Math.abs(delta) > 1e-4) {
        panelNow += delta * (1 - Math.exp(-dtMs / 150));
        dirty = true;
      } else panelNow = target;
      rect = fullRect();
    }

    const opacity = recede.toFixed(3);
    if (opacity !== lastCanvasOpacity) {
      canvas.style.opacity = opacity;
      lastCanvasOpacity = opacity;
    }
    const bg = smooth(0.62, 0.95, bloom.room).toFixed(3);
    if (bg !== lastBg) {
      ctx.win.style.setProperty('--bg', bg);
      lastBg = bg;
    }
    growU.uGrowR.value = bloom.room >= 1 ? 100 : growAt(bloom.room);
    shellU.uGrow.value = bloom.lines >= 1 ? 10 : bloom.lines * 3.6;

    // 地球缩放入场
    const targetScale = growU.uGrowR.value > 3.1 ? 1 : 0;
    const step = dtMs / 1000;
    bloom.bv += (190 * (targetScale - bloom.b) - 15 * bloom.bv) * step;
    bloom.b = Math.max(0, bloom.b + bloom.bv * step);
    if (Math.abs(bloom.bv) > 0.001 || Math.abs(targetScale - bloom.b) > 0.001) dirty = true;
    else bloom.b = targetScale;
    spinG.scale.setScalar(Math.max(1e-4, bloom.b));
    spinG.visible = bloom.b > 0.002;

    const recedeVar = panelNow.toFixed(4);
    if (recedeVar !== lastRecede) {
      winParent?.style.setProperty('--recede', recedeVar);
      lastRecede = recedeVar;
    }

    // 静态帧跳过重复渲染
    const signature = [
      view.cam.lam.toFixed(3),
      view.cam.k.toFixed(4),
      view.cam.cy.toFixed(4),
      view.cam.desk.toFixed(3),
      view.step,
      view.lat,
      view.lon,
      view.bands,
      view.special,
      view.hemi,
      view.angles,
      view.spin,
      view.splitEW,
      view.splitNS,
      framePin && `${framePin.lat},${framePin.lon}`,
      view.chal,
      view.chalShow,
      view.latAngle,
      view.lonAngle,
      vw,
      vh,
    ].join('|');
    if (!dirty && !forceRender && signature === lastSignature) return;
    lastSignature = signature;
    forceRender = false;

    spinG.rotation.y = (lam - 90) * DEG;
    const desk = view.cam.desk;
    for (const material of ringMats) {
      material.opacity = desk;
      material.depthWrite = desk > 0.5;
    }
    overlay.visible = desk > 0.004;
    for (const material of rigMats) {
      material.opacity = lerp(0.15, 0.85, desk);
      material.transparent = material.opacity < 0.999;
      material.depthWrite = material.opacity > 0.5;
    }
    const cutAmount = Math.max(splitSpring.s, cutSpring.s);
    for (const material of [stand.material, joint.material].flat() as THREE.Material[]) {
      material.opacity = lerp(0.15, 0.85, desk) * (1 - smooth(0, 0.5, cutAmount));
      material.transparent = material.opacity < 0.999;
      material.depthWrite = material.opacity > 0.5;
    }
    stand.visible = desk > 0.02;
    joint.visible = ring.visible = desk > 0.02 && cutAmount < 0.5;

    const key = view.key;
    shellU.uStep.value = view.step;
    shellU.uLat.value = view.lat;
    shellU.uLon.value = view.lon;
    shellU.uSpecial.value = view.special ? 1 : 0;
    shellU.uBands.value = view.bands ? 1 : 0;
    shellU.uHemi.value = view.hemi ? 1 : 0;
    const challenge = GLOBE_CHALLENGES[view.chal];
    shellU.uTargetOn.value = key === 'grid' && challenge && view.chalShow ? 1 : 0;
    shellU.uHoverOn.value = key === 'grid' && hover.on ? 1 : 0;
    shellU.uHoverLat.value = hover.lat;
    shellU.uHoverLon.value = hover.lon;
    const pinState = currentPin();
    shellU.uPinOn.value = key === 'grid' && pinState ? 1 : 0;
    if (pinState) {
      shellU.uPinLat.value = pinState.lat;
      shellU.uPinLon.value = wrapLon(pinState.lon);
    }
    shellU.uPinT.value = pinT;
    if (challenge) lonLatToVec3(challenge.lon, challenge.lat, shellU.uTarget.value as THREE.Vector3);
    pin.visible = key === 'grid' && !!pinState;
    if (pinState) {
      const direction = lonLatToVec3(pinState.lon, pinState.lat, pinDirTmp);
      pin.position.copy(direction);
      pin.quaternion.setFromUnitVectors(upAxis, direction);
    }

    innerAxis.visible = key === 'globe' && desk > 0.3;
    (innerAxis.material as THREE.ShaderMaterial).uniforms.uFade.value = smooth(0.3, 0.7, desk);
    angles.visible = key === 'globe' && view.angles && desk > 0.5;
    horizon.visible = angles.visible && splitSpring.s < 0.01;
    spinArrow.visible = key === 'globe' && desk > 0.5 && splitSpring.s < 0.01;
    if (spinArrow.visible) {
      const cameraInTilt = camTiltTmp.copy(camera.position).applyQuaternion(tiltQuat);
      spinArrow.rotation.y = Math.atan2(-cameraInTilt.z, cameraInTilt.x);
      flowMat.uniforms.uFlow.value = view.spin ? 1 : 0;
      if (view.spin) flowMat.uniforms.uShift.value += (dtMs / 1000) * 1.1;
    }
    for (const material of flatMats) {
      material.uniforms.uFade.value = material === innerAxis.material ? smooth(0.3, 0.7, desk) : smooth(0.5, 0.8, desk);
    }

    applyPose(current);
    const place = placement(rect, panelNow);
    stageRect.x = place.gx;
    stageRect.y = place.gy;
    stageRect.w = rect.w;
    stageRect.h = rect.h;
    shiftedPlace.gx = place.gx + panNow.px;
    shiftedPlace.gy = place.gy + panNow.py;
    shiftedPlace.R = place.R;
    applyProjection(shiftedPlace, view.cam.k);
    const radius = (place.R * view.cam.k * (Math.tan(Math.asin(1 / Math.max(1.05, current.dist))) / Math.tan(Math.asin(1 / D0))));
    const fs = clamp(place.R * 0.064, 13, 26);
    shellU.uR.value = radius;
    shellU.uDpr.value = dpr;
    shellU.uFs.value = fs;

    const center = toScreen(local.set(0, 0, 0));
    const fsVar = `${fs.toFixed(2)}px`;
    if (fsVar !== lastFs) {
      ctx.layer.style.setProperty('--fs', fsVar);
      lastFs = fsVar;
    }
    const gx = `${center[0].toFixed(0)}px`;
    const gy = `${center[1].toFixed(0)}px`;
    if (gx !== lastGx) {
      ctx.win.style.setProperty('--gx', gx);
      lastGx = gx;
    }
    if (gy !== lastGy) {
      ctx.win.style.setProperty('--gy', gy);
      lastGy = gy;
    }

    // 立体角辅助的透明度与朝向
    const cameraTilt = camTiltTmp.copy(camera.position).applyQuaternion(tiltQuat).normalize();
    const facing = smooth(0.06, 0.32, cutSpring.mode === 'lat' ? cameraTilt.x * Math.cos(cutSpring.psi) - cameraTilt.z * Math.sin(cutSpring.psi) : cameraTilt.y * cutSpring.lonSide);
    const target = (splitSpring.s < 0.01 ? smooth(0.84, 0.985, cutSpring.s) : 0) * facing;
    if (Math.abs(target - aidOpacity) > 0.001 || (target === 0) !== (aidOpacity === 0)) {
      aidOpacity = target;
      for (const material of aidMats) material.opacity = (material.userData.base as number) * aidOpacity;
    }
    latAid.visible = key === 'lat' && cutSpring.mode === 'lat' && desk > 0.5 && aidOpacity > 0.01;
    lonAid.visible = key === 'lon' && cutSpring.mode === 'lon' && aidOpacity > 0.01;
    if (latAid.visible || lonAid.visible) setAidAngles(view.lat, wrapLon(view.lon));
    if (latAid.visible) {
      const candidates = [cutSpring.psi + Math.PI / 2, cutSpring.psi - Math.PI / 2];
      if (!cutSpring.armSet) {
        const xs = candidates.map((angle) => toScreen(halfA.localToWorld(local.set(Math.cos(angle), 0, -Math.sin(angle))))[0]);
        cutSpring.arm = xs[0] <= xs[1] ? 0 : 1;
        cutSpring.armSet = true;
      }
      latArm.rotation.y = candidates[cutSpring.arm];
    }

    // 仰拍时补亮底部
    const under = clamp(-Math.sin(current.el * DEG), 0, 1);
    camFill.intensity = 2.3 * smooth(0.05, 0.75, under);
    camFill.position.copy(camera.position);

    const labelsKey = `${view.step}|${view.special}|${view.bands}|${view.hemi}|${view.splitNS}`;
    if (labelsKey !== lastLabelsKey) {
      lastLabelsKey = labelsKey;
      paintLabels(view);
    }
    if (!pageHidden && vw > 0 && vh > 0) {
      renderer.render(scene, camera);
    }
    if (pageHidden) return;
    labelCenter = [center[0], center[1], Math.max(40, radius)];
    drawLabels({ Rs: radius, cx: center[0], cy: center[1], fs }, now);
    void el;
    void put;
    void contactMats;
    void props;
    void tiltG;
  };

  const resize = (): void => {
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!measureWin()) return;
    dpr = nextDpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(vw, vh, false);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    camera.aspect = vw / Math.max(1, vh);
    camera.updateProjectionMatrix();
    lastSignature = '';
  };
  window.addEventListener('resize', resize, { signal });
  // 面板展开/收起与 .th-win 入退场动画都会改尺寸（window.resize 不会触发），必须用 ResizeObserver 跟随
  const winObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
  winObserver?.observe(ctx.win);
  ctx.win.addEventListener('transitionend', resize, { signal });

  const open = (): void => {
    enterFrom = poseFor(rawState().view, false);
    enterTo = poseFor(rawState().view, true);
    Object.assign(current, enterFrom);
    Object.assign(goal, enterTo);
    fly = null;
    transition = { kind: 'enter', t0: performance.now(), dur: calm() ? 300 : ENTER * SLOW, opened: false, userCam: false, from: enterFrom, to: enterTo, p0: 0 };
    (shellU.uSeed.value as THREE.Vector3).copy(lonLatToVec3(-lam, 10));
    bloom.lines = 0;
    bloom.room = 0;
    phase = 'enter';
    ctx.onPhase('enter');
  };

  const close = (done: () => void): void => {
    if (transition?.kind === 'exit') return;
    writeLam(lam, true);
    engine.setPaused2d(false);
    fly = null;
    panGoal.px = panGoal.py = 0;
    transition = {
      kind: 'exit',
      t0: performance.now(),
      dur: calm() ? 260 : EXIT * SLOW,
      opened: false,
      userCam: false,
      from: { ...current },
      to: poseFor(rawState().view, false),
      p0: panelNow,
      done,
    };
    phase = 'closing';
    ctx.onPhase('closing');
  };

  applyPose(current);
  applyProjection(placement(bookRect(), 0), 1);
  raf = requestAnimationFrame(frame);

  return {
    open,
    close,
    destroy() {
      writeLam(lam, true);
      cancelAnimationFrame(raf);
      abort.abort();
      winObserver?.disconnect();
      canvas.remove();
      canvas.classList.remove('over-globe', 'grabbing', 'panning');
      bookStage.classList.remove('lifted');
      // 清理残留的标注 DOM / SVG 节点，避免下次挂载重复堆积
      ctx.layer.replaceChildren();
      ctx.svg.replaceChildren();
      growU.uGrowR.value = 100;
      spinG.scale.setScalar(1);
      spinG.visible = true;
      applyRecede(0);
      engine.setPaused2d(false);
    },
  };
}

const globeScene: Scene3DModule<BaseLab3DState> = {
  async prepareStage(options) {
    if (options?.idle && document.visibilityState === 'hidden') return { skipped: true };
    stagePromise = stagePromise ?? buildStage().catch((reason) => {
      stagePromise = null;
      throw reason;
    });
    return stagePromise;
  },
  mountScene,
};

export default globeScene;
