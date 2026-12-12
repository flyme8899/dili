/**
 * `/contour` 一座小岛（Pattern A · 1:1 复刻原站 c-Bh2rozOp.js）。
 *
 * - PMREM 烘焙 Sky 大气散射环境 + 主阳光（4096/2048 实时阴影 + customDepthMaterial）+ 半球光，曝光 0.74；
 * - 330 × g 细分高度场 + 顶点属性 aH/aG/aAO/aCv/aM + 2048 宽河道湿度贴图；
 * - PBR 多生物群落着色器（UV 域噪声/冲沟/农田/河面波纹/水下焦散、实时 view-space uSunV）；
 * - uHs/uHk 控制 3D 实景 ↔ 2D 纸面/分层设色等高线图 1500ms 平滑变形；fwidth(h) 实时等高线；
 * - 双通道 Beer-Lambert 海水箱（随水位动态透明）+ 地质剖面箱壁 + 动态水位半透明水墙 + 动态边框；
 * - 微缩 InstancedMesh 阔叶林/针叶松/30 栋渔村小屋、灯塔、木栈桥、4 艘船、第 1 步可拖拽双旗、
 *   第 4 步海拔探针、左角高度标尺杆 + SVG 投影线/相对高度标注/甲乙路线/山体五部位/防剧透测验标点。
 */
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  Scene3DHandle,
  Scene3DModule,
  Scene3DMountContext,
} from '@/contracts/scene3d';
import { canvas2d, clamp, createLabelLayer, lerp, smooth, yieldFrame } from '@/components/three/room3d';
import { createWorldPanZoom, type WorldPoseState } from '@/components/three/cameraRig';
import {
  ISLAND_BOX,
  ISLAND_EXPOSURE,
  ISLAND_FIELDS,
  ISLAND_KZL,
  ISLAND_LIGHT,
  ISLAND_PIER,
  ISLAND_VILLAGE,
  ISLAND_Y0,
  ISLAND_ZB,
  ISLAND_ZF,
  ISLAND_WORLD,
  buildHeightfieldMesh,
  heightExaggeration,
  heightToY,
  islandHeight,
  islandRivers,
  raycastHeightfield,
  scatterTrees,
  scatterVillage,
  uvToX,
  uvToZ,
  type HouseInstance,
  type TreeInstance,
} from '@/components/three/terrainUtils';
import {
  ISLAND_CLIFF,
  ISLAND_PARTS,
  ISLAND_PEAK,
  ISLAND_PEAK2,
  ISLAND_RIDGE,
  ISLAND_SADDLE,
  ISLAND_VALLEY,
  bandForHeight,
} from '@/data/island';
import { CONTOUR_ROUTES, LANDFORM_SPOTS, LANDMARK_MAP, PART_MARKS, type SnapLandmarkKey } from '@/labs/7a/contourStage';
import { createRuler } from '@/components/three/props';

const V3 = THREE.Vector3;
const DEG = Math.PI / 180;
const BOX_W = (ISLAND_BOX.u1 - ISLAND_BOX.u0) * ISLAND_WORLD;
const BOX_D = (ISLAND_BOX.v1 - ISLAND_BOX.v0) * ISLAND_WORLD;
const BCU = (ISLAND_BOX.u0 + ISLAND_BOX.u1) / 2;
const BCV = (ISLAND_BOX.v0 + ISLAND_BOX.v1) / 2;
const CORNERS_UV: ReadonlyArray<readonly [number, number]> = [
  [ISLAND_BOX.u0, ISLAND_BOX.v0],
  [ISLAND_BOX.u1, ISLAND_BOX.v0],
  [ISLAND_BOX.u1, ISLAND_BOX.v1],
  [ISLAND_BOX.u0, ISLAND_BOX.v1],
];
const CORNERS_XZ: ReadonlyArray<readonly [number, number]> = [
  [-BOX_W / 2, -BOX_D / 2],
  [BOX_W / 2, -BOX_D / 2],
  [BOX_W / 2, BOX_D / 2],
  [-BOX_W / 2, BOX_D / 2],
];

const RED = '#b23a38';
const BLUE = '#2b67a3';
const GREEN = '#3d7a4f';
const INK = '#2f261e';

// ───────────────────────── GLSL（原站 va / 地形 / 水面 / 水墙） ─────────────────────────
const NOISE_GLSL = `
  float hash21(vec2 p) {
    uvec2 q = uvec2(ivec2(floor(p)) + 40000) * uvec2(1597334673u, 3812015801u);
    uint n = (q.x ^ q.y) * 1597334673u;
    return float(n >> 8) * (1.0 / 16777216.0);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
  float aaw(float freq, float fq) { return 1.0 - smoothstep(0.45, 0.9, freq * fq); }
`;

const TERRAIN_VS_HEAD = `attribute float aH; attribute vec2 aG; attribute float aAO; attribute float aCv; attribute float aM;
  uniform float uHs, uHk, uKZL, uZF, uZB, uY0; uniform vec4 uBox;
  varying float vH; varying vec2 vQ; varying float vSlope; varying vec2 vGd; varying float vAO; varying float vCv; varying float vM;`;

const TERRAIN_VS_NORMAL = `float keep = aH > uZF ? 1.0 : 0.0;
vec3 objectNormal = normalize(vec3(-uHs * aG.x * keep, 1.0, -uHs * aG.y * keep));`;

const TERRAIN_VS_BEGIN = `vec3 transformed = vec3(position.x, uY0 + (max(aH, uZF) - uZB) * uKZL * uHs + 0.03 * (1.0 - uHk), position.z);
  vH = aH; vQ = vec2(mix(uBox.x, uBox.y, uv.x), mix(uBox.z, uBox.w, uv.y)); vSlope = length(aG) / 3.0 * keep;
  vGd = aG; vAO = aAO; vCv = aCv; vM = aM;`;

const TERRAIN_FS_HEAD = `uniform float uMap, uTint, uW, uI, uMark, uShore, uTime, uDetail, uHs; uniform vec3 uSunV, uGlintV, uSunCol;
  uniform vec3 uSand, uSandWet, uSilt, uWeed, uReef, uGrass1, uGrass2, uScrub1, uScrub2, uForest1, uForest2, uLush, uEarth, uGravel, uRock1, uRock2, uAlpine;
  uniform vec3 uRiverC, uSkyZ, uSkyH, uPaper, uMapSea, uLineR, uLineM, uBlue, uInk;
  uniform vec3 uTc[6];
  uniform vec4 uFld[3]; uniform vec2 uFldA[3]; uniform vec3 uFldC[3];
  uniform sampler2D uRiver; uniform vec4 uBox;
  varying float vH; varying vec2 vQ; varying float vSlope; varying vec2 vGd; varying float vAO; varying float vCv; varying float vM;
  float gRiver = 0.0, gWet = 0.0, gForest = 0.0, gGul = 0.0;
  ${NOISE_GLSL}
  vec3 tintC(float h) { if (h < -100.0) return uTc[0]; if (h < 0.0) return uTc[1]; if (h < 200.0) return uTc[2]; if (h < 500.0) return uTc[3]; if (h < 1000.0) return uTc[4]; return uTc[5]; }
  vec3 bumpN(vec3 p, vec3 n, vec2 dH, float fd) {
    vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1) * fd;
    return normalize(abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2));
  }
  float gullies(vec2 q, vec2 dn) {
    float acc = 0.0, ws = 0.0;
    for (int i = 0; i < 4; i++) {
      float a = float(i) * 0.7853982; vec2 d = vec2(cos(a), sin(a)), p = vec2(-d.y, d.x);
      float w = pow(abs(dot(dn, d)), 6.0);
      vec2 g = vec2(dot(q, p) * 105.0, dot(q, d) * 24.0) + float(i) * 17.0;
      acc += (pow(abs(vnoise(g) * 2.0 - 1.0), 0.8) * 0.6 + pow(abs(vnoise(g * 0.5 + 5.0) * 2.0 - 1.0), 0.8) * 0.4) * w; ws += w;
    }
    return acc / max(ws, 1e-4) - 0.6;
  }
  float caustic(vec2 uv, float t) {
    vec2 p = mod(uv, 6.2831853) - 250.0, i = p; float c = 1.0;
    for (int n = 0; n < 4; n++) {
      float tt = t * (1.0 - 3.5 / float(n + 1));
      i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005)));
    }
    c = 1.17 - pow(c / 4.0, 1.4);
    return pow(abs(c), 8.0);
  }`;

const TERRAIN_FS_COLOR = `#include <color_fragment>
  {
    float h = vH, sl = vSlope, cv = vCv; vec2 q = vQ;
    float fq = max(length(dFdx(q)), length(dFdy(q)));
    float n1 = fbm(q * 40.0), n2 = fbm(q * 150.0 + 7.0);
    float n3 = mix(0.5, vnoise(q * 520.0), aaw(520.0, fq)), n4 = mix(0.5, vnoise(q * 1500.0 + 3.0), aaw(1500.0, fq));
    vec4 rs = texture2D(uRiver, vec2((q.x - uBox.x) / (uBox.y - uBox.x), 1.0 - (q.y - uBox.z) / (uBox.w - uBox.z)));
    float dry = smoothstep(uW + 0.5, uW + 2.5, h);
    float bank = rs.g * dry;
    gRiver = smoothstep(0.08, 0.7, rs.r) * dry;
    gGul = gullies(q, vGd / max(length(vGd), 1e-5)) * smoothstep(0.06, 0.3, sl) * aaw(300.0, fq) * step(0.0, h);
    float m = vM + bank * 0.3 - gGul * 0.22, hz = h + (n1 - 0.5) * 110.0;
    float nr = mix(0.5, fbm(q * 300.0 + 5.0), aaw(600.0, fq));
    vec3 rk = mix(uRock1, uRock2, n2) * (0.72 + 0.5 * nr) * (0.95 + 0.06 * sin(h * 0.12 + n2 * 9.0));
    vec3 c = mix(mix(uGrass1, uGrass2, n2), mix(uScrub1, uScrub2, n2), smoothstep(120.0, 420.0, hz) * (1.0 - smoothstep(0.55, 0.75, m)));
    float fo = smoothstep(0.47, 0.56, m + (n2 - 0.5) * 0.22 + (n3 - 0.5) * 0.08) * smoothstep(25.0, 70.0, hz) * (1.0 - smoothstep(880.0, 1010.0, hz));
    vec3 canopy = mix(uForest1, uForest2, n2) * (0.72 + 0.56 * n4);
    canopy = mix(canopy, uLush * (0.75 + 0.5 * n4), smoothstep(0.62, 0.8, m));
    c = mix(c, canopy, fo); gForest = fo;
    c = mix(c, mix(uAlpine, uScrub2, n2 * 0.7), smoothstep(800.0, 950.0, hz) * (1.0 - fo));
    float earth = smoothstep(0.62, 0.88, sl + (n2 - 0.5) * 0.45 - cv * 0.25) * (1.0 - fo * 0.8) * smoothstep(0.58, 0.72, fbm(q * 90.0 + 21.0));
    c = mix(c, uEarth * (0.85 + 0.3 * n3), earth * 0.5);
    float rock = smoothstep(0.9, 1.2, sl + (n2 - 0.5) * 0.6 - max(cv, 0.0) * 0.3);
    rock = max(rock, smoothstep(1030.0, 1075.0, h + (n2 - 0.5) * 60.0) * 0.7);
    c = mix(c, rk, rock);
    c *= 1.0 + gGul * 0.35;
    c *= 0.78 + 0.44 * mix(0.5, fbm(q * 260.0 + 31.0), aaw(520.0, fq)) * (1.0 - fo * 0.6);
    float shrub = smoothstep(0.6, 0.78, vnoise(q * 620.0 + 9.0)) * aaw(620.0, fq) * (1.0 - fo) * smoothstep(60.0, 120.0, h);
    c = mix(c, uForest1 * (0.8 + 0.4 * n4), shrub * 0.75);
    float stone = smoothstep(0.7, 0.85, vnoise(q * 380.0 + 3.0)) * aaw(380.0, fq) * (1.0 - fo) * smoothstep(0.35, 0.7, sl);
    c = mix(c, rk * 1.1, stone * 0.6);
    for (int i = 0; i < 3; i++) {
      vec2 d = q - uFld[i].xy, r = vec2(d.x * uFldA[i].x + d.y * uFldA[i].y, -d.x * uFldA[i].y + d.y * uFldA[i].x);
      vec2 e = abs(r) - uFld[i].zw * 0.5;
      if (max(e.x, e.y) < 0.0) c = mix(uFldC[i], uFldC[i] * 0.86, step(0.5, fract(r.y / uFld[i].w * 5.0)) * 0.6) * (0.92 + 0.16 * n3);
    }
    c = mix(c, mix(c, uLush, 0.6), smoothstep(0.1, 0.6, bank) * (1.0 - rock) * 0.7);
    c = mix(c, uGravel * (0.85 + 0.3 * n3), smoothstep(0.86, 0.98, rs.g) * dry * 0.6);
    c = mix(c, uRiverC, gRiver);
    float beach = (1.0 - smoothstep(4.0, 14.0, h + (n1 - 0.5) * 10.0)) * (1.0 - rock * 0.8) * step(0.0, h);
    c = mix(c, mix(uSandWet, uSand, smoothstep(0.2, 2.0, h)) * (0.93 + 0.14 * n3), beach);
    gWet = (1.0 - smoothstep(0.0, 1.5, h)) * step(0.0, h);
    if (h < 0.0) {
      float d = -h;
      vec3 sb = mix(uSand * 0.97, uSilt, smoothstep(15.0, 100.0, d + (n1 - 0.5) * 40.0));
      float pt = smoothstep(0.52, 0.66, fbm(q * 110.0 + 3.0)) * smoothstep(2.0, 8.0, d) * (1.0 - smoothstep(45.0, 85.0, d));
      sb = mix(sb, mix(uWeed, uReef, n3) * (0.8 + 0.4 * n4), pt);
      c = mix(sb, rk, rock * 0.6) * (0.92 + 0.16 * n4);
    }
    vec3 tc = tintC(h);
    c = mix(c, tc, uTint * 0.92);
    vec3 flatCol = mix(h < 0.0 ? uMapSea : uPaper, tc, uTint * 0.9);
    c = mix(c, flatCol, uMap);
    c = mix(c, uBlue * 0.8, gRiver * max(uMap, uTint));
    diffuseColor.rgb = c;
  }`;

const TERRAIN_FS_NORMAL = `#include <normal_fragment_maps>
  {
    vec2 q = vQ; float fq = max(length(dFdx(q)), length(dFdy(q)));
    float k = uDetail * (1.0 - uMap) * (1.0 - 0.8 * uTint) * uHs * (1.0 - gRiver);
    float gul = gGul;
    float knob = (fbm(q * 260.0 + 11.0) - 0.5) * aaw(520.0, fq);
    float crown = (vnoise(q * 1400.0) - 0.5) * gForest * aaw(1400.0, fq);
    float hd = (gul + knob * 0.8 + crown * 0.3) * k;
    normal = bumpN(-vViewPosition, normal, vec2(dFdx(hd), dFdy(hd)), faceDirection);
  }`;

const TERRAIN_FS_AO = `{
    float ao = mix(vAO, 1.0, max(uMap, uTint));
    reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao;
    reflectedLight.directDiffuse *= mix(1.0, ao, 0.35);
  }`;

const TERRAIN_FS_OPAQUE = `{
    float h = vH, fw = max(fwidth(h), 1e-4), live = (1.0 - uMap) * (1.0 - uTint);
    vec3 V = normalize(vViewPosition), upV = normalize(viewMatrix[1].xyz);
    if (gRiver > 0.002) {
      vec2 rp = vQ * 700.0;
      vec3 rn = normalize(upV + mat3(viewMatrix) * vec3(vnoise(rp + uTime * 0.8) - 0.5, 0.0, vnoise(rp.yx + 7.0 - uTime * 0.7) - 0.5) * 0.06);
      float F = 0.04 + 0.96 * pow(1.0 - max(dot(rn, V), 0.0), 5.0);
      vec3 sky = mix(uSkyZ, uSkyH, 0.35 * (1.0 - clamp(dot(reflect(-V, rn), upV), 0.0, 1.0)));
      vec3 rc = uRiverC * (0.4 + 0.8 * max(dot(rn, uSunV), 0.0)) + sky * (F * 0.4 + 0.05);
      outgoingLight = mix(outgoingLight, rc, gRiver * live);
    }
    if (h < uW) {
      float d = uW - h, ca = caustic(vQ * 620.0, uTime * 0.45);
      outgoingLight += uSunCol * ca * 0.3 * exp(-d * 0.05) * max(dot(normal, uSunV), 0.0) * live;
    }
    float lam = 0.62 + 0.55 * max(dot(normal, uSunV), 0.0);
    outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.75 * lam, uTint * (1.0 - uMap));
    vec3 flatLit = mix(diffuseColor.rgb * (h < 0.0 ? 1.45 : 2.3), diffuseColor.rgb * 1.9, uTint);
    outgoingLight = mix(outgoingLight, flatLit, uMap);
    if (uI > 0.0 && uMark > 0.0) {
      float k = h / uI, lev = floor(k + 0.5) * uI, px = abs(k - floor(k + 0.5)) * uI / fw;
      float show = step(0.5, lev) * step(lev, uMark + 0.5), idx = step(abs(mod(lev, 500.0)), 0.5);
      float w = 1.35 + 0.7 * idx;
      vec3 lc = mix(uLineR, uLineM * mix(1.0, 1.5, uMap), max(uMap, uTint));
      outgoingLight = mix(outgoingLight, lc, (1.0 - smoothstep(w, w + 0.9, px)) * show * (h < uW ? 0.4 : 0.9));
    }
    outgoingLight = mix(outgoingLight, uInk, (1.0 - smoothstep(0.7, 1.6, abs(h) / fw)) * max(uMap, uTint * 0.45) * 0.9);
    outgoingLight = mix(outgoingLight, uBlue, (1.0 - smoothstep(0.6, 1.6, abs(h - uW) / fw)) * uShore);
  }
  #include <opaque_fragment>`;

const WATER_VS = `
  varying vec3 vW;
  void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;

const WATER_FS = `
  uniform float uTime, uW, uOpacity, uMap, uL, uBCU, uBCV, uGlintK;
  uniform vec3 uSun, uGlint, uSunCol, uSigma, uScatter, uScatter2, uSkyZ, uSkyH, uMapSeaS;
  uniform sampler2D uDepth; uniform vec4 uDepthBox; uniform vec2 uDepthN;
  varying vec3 vW;
  ${NOISE_GLSL}
  float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
  vec2 waves(vec2 p, float t, float fp) {
    vec2 g = vec2(0.0);
    for (int i = 0; i < 10; i++) {
      float fi = float(i), ang = 0.6 + (h11(fi) - 0.5) * 2.4, k = 3.0 * pow(1.32, fi);
      vec2 d = vec2(cos(ang), sin(ang));
      g += d * 0.006 * pow(0.92, fi) * cos(dot(d, p) * k - t * sqrt(k) * 0.55 + h11(fi + 7.0) * 6.283) * (1.0 - smoothstep(0.2, 0.45, fp * k / 6.2832));
    }
    return g;
  }
  vec2 rip(vec2 p, float f, float s, vec2 drift, float fp) {
    vec2 x = p * f + drift; float e = 0.12, n0 = vnoise(x);
    return vec2(vnoise(x + vec2(e, 0.0)) - n0, vnoise(x + vec2(0.0, e)) - n0) / e * s * (1.0 - smoothstep(0.4, 0.9, fp * f));
  }
  float glitter(vec2 p, float fp, float t, vec3 nm, vec3 H) {
    vec2 c = floor(p / (fp * 1.2));
    float ph = floor(t * 3.0 + hash21(c + 41.0) * 7.0);
    vec3 nf = normalize(nm + vec3(hash21(c + ph * 13.0) - 0.5, 0.0, hash21(c + ph * 29.0 + 5.0) - 0.5) * 0.36);
    return pow(max(dot(nf, H), 0.0), 6000.0);
  }
  void main() {
    vec2 q = vec2(vW.x / uL + uBCU, vW.z / uL + uBCV);
    vec2 tuv = (((q - uDepthBox.xz) / (uDepthBox.yw - uDepthBox.xz)) * (uDepthN - 1.0) + 0.5) / uDepthN;
    vec4 E = texture2D(uDepth, tuv);
    float depth = max(uW - E.r, 0.0);
    float sd = depth / max(length(E.gb) * 1000.0, 200.0);
    vec3 V = normalize(cameraPosition - vW);
    vec2 p = vW.xz; float fp = length(fwidth(p)), t = uTime;
    vec2 g = waves(p, t, fp) + rip(p, 4.0, 0.012, vec2(t * 0.2, t * 0.12), fp) + rip(p, 9.0, 0.018, vec2(t * 0.35, -t * 0.2), fp) + rip(p, 21.0, 0.03, vec2(t * 0.55, t * 0.3), fp) + rip(p, 47.0, 0.03, vec2(-t * 0.6, t * 0.9), fp);
    g *= 0.35 + 0.65 * smoothstep(0.0, 0.004, sd);
    vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
    float F = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
    float vy = max(V.y, 0.08), cv = sqrt(1.0 - (1.0 - vy * vy) / 1.77), cs = sqrt(1.0 - (1.0 - uSun.y * uSun.y) / 1.77);
    vec3 T = exp(-uSigma * depth * (1.0 / cv + 1.0 / cs));
    float fn = vnoise(q * 900.0 + vec2(t * 0.25, -t * 0.2)), fn2 = vnoise(q * 2200.0 - t * 0.4);
    float x = sd / 0.005;
    float wash = 1.0 - smoothstep(0.0, 0.22 + fn * 0.3, x);
    float bands = smoothstep(0.62, 0.95, 0.5 + 0.5 * sin(x * 9.0 - t * 1.7 + fn * 5.0)) * (1.0 - smoothstep(0.3, 1.0, x)) * smoothstep(0.35, 0.7, fn2);
    float foam = clamp(wash * 0.85 + bands * 0.55, 0.0, 1.0) * smoothstep(0.0, 0.3, depth) * (1.0 - uMap);
  #if PASS == 0
    vec3 m = pow(T * (1.0 - F), vec3(0.4545)) * (1.0 - foam * 0.9);
    m = mix(vec3(1.0), m, uOpacity) * (1.0 - uMap * uOpacity);
    gl_FragColor = vec4(m, 1.0);
  #else
    vec3 R = reflect(-V, n);
    vec3 sky = mix(uSkyH, uSkyZ, pow(clamp(R.y, 0.0, 1.0), 0.5));
    vec3 scat = mix(uScatter2, uScatter, smoothstep(5.0, 80.0, depth));
    vec3 c = scat * (1.0 - T) * (1.0 - F) + sky * F;
    vec3 H = normalize(uGlint + V); float nh = max(dot(n, H), 0.0);
    c += uSunCol * (pow(nh, 50.0) * 0.05 + pow(nh, 400.0) * 0.2 + glitter(p, fp, t, n, H) * smoothstep(0.99, 0.999, nh) * 0.7) * (1.0 - foam) * uGlintK;
    c += vec3(0.95) * foam;
    vec3 o = c;
    #ifdef TONE_MAPPING
      o = toneMapping(o);
    #endif
    o = linearToOutputTexel(vec4(o, 1.0)).rgb;
    o = mix(o, uMapSeaS, uMap);
    gl_FragColor = vec4(o * uOpacity, 1.0);
  #endif
  }`;

const WALL_FS = `
  uniform float uTop, uFloor, uTime, uOpacity, uDim, uMpu;
  uniform vec3 uSigma, uScatter, uScatter2;
  varying vec3 vW;
  ${NOISE_GLSL}
  void main() {
    vec3 d = normalize(vW - cameraPosition);
    float fr = clamp((uTop - vW.y) / max(uTop - uFloor, 1e-3), 0.0, 1.0);
    float s = max(vW.y - uFloor, 0.0) / max(-d.y, 0.05);
    vec3 T = exp(-uSigma * s * uMpu * 0.2);
  #if PASS == 0
    gl_FragColor = vec4(mix(vec3(1.0), pow(T, vec3(0.4545)), uOpacity), 1.0);
  #else
    vec3 sc = mix(uScatter2 * 0.9, uScatter * 0.5, pow(fr, 0.6));
    float ray = vnoise(vec2((vW.x + vW.z) * 2.2 + vW.y * 1.4, uTime * 0.12));
    sc *= 1.0 + 0.45 * smoothstep(0.55, 0.85, ray) * (1.0 - fr);
    vec3 c = sc * (1.0 - T) * uDim + vec3(0.85, 0.95, 1.0) * (1.0 - smoothstep(0.0, 0.014, fr)) * 0.6;
    vec3 o = c;
    #ifdef TONE_MAPPING
      o = toneMapping(o);
    #endif
    gl_FragColor = vec4(linearToOutputTexel(vec4(o, 1.0)).rgb * uOpacity, 1.0);
  #endif
  }`;

// ───────────────────────── 视图与状态解析 ─────────────────────────
const FOV = 30;
const VIEW_SPEC: Record<string, { az: number; el: number; dist: number }> = {
  side: { az: 0, el: 10, dist: 56 },
  tilt: { az: 36, el: 34, dist: 62 },
  top: { az: 0, el: 89.5, dist: 66 },
  section: { az: 0, el: 6, dist: 54 },
};
const VIEW_ALIASES: Record<string, string> = {
  overview: 'side',
  front: 'side',
  tilt: 'tilt',
  top: 'top',
  section: 'section',
  side: 'side',
};
const SUN_DIR = new V3(-0.66, 0.58, 0.48).normalize();
const SIGMA_BASE = new V3(0.06, 0.016, 0.009);
const STEP_KEYS = ['alt', 'line', 'part', 'tint'] as const;

interface ContourState {
  step: number;
  key: 'alt' | 'line' | 'part' | 'tint';
  pop: boolean;
  water: number;
  interval: number;
  mark: number;
  allLines: boolean;
  routes: boolean;
  tint: boolean;
  kinds: boolean;
  part: string | null;
  flagA: [number, number];
  flagB: [number, number];
  snapA: string | null;
  snapB: string | null;
  probe: [number, number] | null;
  quizMark: string | null;
  quizAnswerPart: string | null;
  quizAnswered: boolean;
}

const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const bool = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;
const uvPair = (value: unknown): [number, number] | null => {
  if (Array.isArray(value) && value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
    return [value[0], value[1]];
  }
  return null;
};

function readState(state: BaseLab3DState): ContourState {
  const step = clamp(Math.round(num(state.step, 0)), 0, STEP_KEYS.length - 1);
  const key = STEP_KEYS[step];
  return {
    step,
    key,
    pop: bool(state.pop, true),
    water: num(state.water, 0),
    interval: num(state.interval, 100),
    mark: num(state.mark, step >= 2 ? 9999 : 0),
    allLines: bool(state.allLines, false),
    routes: bool(state.routes, false),
    tint: num(state.tint, key === 'tint' ? 1 : 0) > 0.5,
    kinds: bool(state.kinds, false),
    part: strOrNull(state.part),
    flagA: uvPair(state.flagA) ?? [ISLAND_PEAK.u, ISLAND_PEAK.v],
    flagB: uvPair(state.flagB) ?? [ISLAND_PEAK2.u, ISLAND_PEAK2.v],
    snapA: strOrNull(state.snapA),
    snapB: strOrNull(state.snapB),
    probe: uvPair(state.probe),
    quizMark: strOrNull(state.quizMark),
    quizAnswerPart: strOrNull(state.quizAnswerPart),
    quizAnswered: bool(state.quizAnswered, false),
  };
}

function leftmostCorner(azRad: number): readonly [number, number] {
  const rx = Math.cos(azRad);
  const rz = -Math.sin(azRad);
  let best = CORNERS_UV[0];
  let bestScore = Infinity;
  for (const corner of CORNERS_UV) {
    const score = (corner[0] - BCU) * rx + (corner[1] - BCV) * rz;
    if (score < bestScore) {
      bestScore = score;
      best = corner;
    }
  }
  return best;
}

const RIDGE_UV: ReadonlyArray<readonly [number, number]> = ISLAND_RIDGE.map((p) => [p.u, p.v]);
const VALLEY_UV: ReadonlyArray<readonly [number, number]> = ISLAND_VALLEY.map((p) => [p.u, p.v]);
const CLIFF_UV: ReadonlyArray<readonly [number, number]> = ISLAND_CLIFF.map((p) => [p.u, p.v]);

function partPoints(key: string): ReadonlyArray<readonly [number, number]> {
  if (key === 'peak') return [[ISLAND_PEAK.u, ISLAND_PEAK.v], [ISLAND_PEAK2.u, ISLAND_PEAK2.v]];
  if (key === 'ridge') return RIDGE_UV;
  if (key === 'valley') return VALLEY_UV.slice(1);
  if (key === 'saddle') return [[ISLAND_SADDLE.u, ISLAND_SADDLE.v]];
  return CLIFF_UV;
}

// ───────────────────────── 贴图 ─────────────────────────
function riverTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const width = 2048;
  const height = Math.round((2048 * (ISLAND_BOX.v1 - ISLAND_BOX.v0)) / (ISLAND_BOX.u1 - ISLAND_BOX.u0));
  const scale = 2048 / (ISLAND_BOX.u1 - ISLAND_BOX.u0);
  const [canvas, ctx] = canvas2d(width, height);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.lineCap = ctx.lineJoin = 'round';
  const toPx = (point: readonly [number, number]): [number, number] => [
    (point[0] - ISLAND_BOX.u0) * scale,
    (point[1] - ISLAND_BOX.v0) * scale,
  ];
  const stroke = (widthFactor: number, color: (alpha: number) => string, extra = 0): void => {
    for (const river of islandRivers()) {
      for (let i = 1; i < river.pts.length; i += 1) {
        ctx.strokeStyle = color(river.a[i]);
        ctx.lineWidth = river.w[i] * scale * widthFactor + extra;
        ctx.beginPath();
        ctx.moveTo(...toPx(river.pts[i - 1]));
        ctx.lineTo(...toPx(river.pts[i]));
        ctx.stroke();
      }
    }
  };
  for (let i = 0; i < 7; i += 1) {
    stroke(6.5 - i * 0.8, (alpha) => `rgb(0,${Math.round((40 + i * 35) * (0.45 + 0.55 * alpha))},0)`, 2);
  }
  stroke(1, (alpha) => `rgb(${Math.round(255 * alpha)},255,0)`);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function strataTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const [canvas, ctx] = canvas2d(1024, 256);
  let seed = 5;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const layers: Array<[number, string]> = [
    [0, '#cdb88c'],
    [0.24, '#a98f68'],
    [0.52, '#8a7254'],
    [0.76, '#6d6254'],
  ];
  const boundary = (base: number, x: number): number =>
    base * 256 + Math.sin(x * 0.012 + base * 9) * 5 + Math.sin(x * 0.041 + base * 3) * 2.5;
  layers.forEach(([base, color], index) => {
    ctx.beginPath();
    ctx.moveTo(0, 256);
    for (let x = 0; x <= 1024; x += 8) ctx.lineTo(x, index ? boundary(base, x) : 0);
    ctx.lineTo(1024, 256);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (index) {
      ctx.beginPath();
      for (let x = 0; x <= 1024; x += 8) {
        if (x) ctx.lineTo(x, boundary(base, x));
        else ctx.moveTo(x, boundary(base, x));
      }
      ctx.strokeStyle = 'rgba(60,45,30,.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  });
  for (let i = 0; i < 2600; i += 1) {
    ctx.fillStyle = `rgba(${rand() < 0.5 ? '255,250,235' : '110,90,60'},${0.25 + rand() * 0.3})`;
    ctx.fillRect(rand() * 1024, rand() * 256 * 0.24, 1.5, 1.5);
  }
  for (let i = 0; i < 420; i += 1) {
    const x = rand() * 1024;
    const y = 256 * (0.26 + rand() * 0.24);
    const r = 1.5 + rand() * 4;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.3, r, rand() * 3, 0, Math.PI * 2);
    ctx.fillStyle = ['#c4b291', '#8f7a5c', '#b5a07e', '#776650'][Math.floor(rand() * 4)];
    ctx.fill();
    ctx.strokeStyle = 'rgba(50,40,28,.35)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(40,34,28,.35)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 40; i += 1) {
    const x = rand() * 1024;
    const y = 256 * (0.8 + rand() * 0.18);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 30, y + rand() * 18);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function paperTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const [canvas, ctx] = canvas2d(64, 64);
  ctx.fillStyle = '#f2ead8';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = 'rgba(138,124,104,.16)';
  ctx.fillRect(0, 0, 64, 1.4);
  ctx.fillRect(0, 0, 1.4, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(60, 60);
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

/** 水深贴图：r = 海拔（米），gb = 梯度（dh/du ÷ 1000） */
function depthTexture(size = 256): THREE.DataTexture {
  const data = new Uint16Array(size * size * 4);
  const toHalf = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const u = ISLAND_BOX.u0 + (i / (size - 1)) * (ISLAND_BOX.u1 - ISLAND_BOX.u0);
      const v = ISLAND_BOX.v0 + (j / (size - 1)) * (ISLAND_BOX.v1 - ISLAND_BOX.v0);
      const h = islandHeight(u, v);
      const gu = (islandHeight(u + 0.002, v) - islandHeight(u - 0.002, v)) / 0.004;
      const gv = (islandHeight(u, v + 0.002) - islandHeight(u, v - 0.002)) / 0.004;
      const index = (j * size + i) * 4;
      data[index] = toHalf(Math.max(h, ISLAND_ZF));
      data[index + 1] = toHalf(gu / 1000);
      data[index + 2] = toHalf(gv / 1000);
      data[index + 3] = toHalf(1);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

// ───────────────────────── 舞台 ─────────────────────────
interface WallFace {
  readonly w: number;
  readonly bed: THREE.Mesh;
  readonly water: THREE.Group;
  readonly su: Record<string, { value: unknown }>;
}

interface ContourStage3D {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  terrainU: Record<string, { value: unknown }>;
  waterU: Record<string, { value: unknown }>;
  waterGroup: THREE.Group;
  faces: WallFace[];
  edges: THREE.LineSegments;
  crowns: THREE.InstancedMesh;
  cones: THREE.InstancedMesh;
  leafy: TreeInstance[];
  pines: TreeInstance[];
  houseWalls: THREE.InstancedMesh;
  houseRoofs: THREE.InstancedMesh;
  houseData: HouseInstance[];
  lighthouse: THREE.Group;
  pier: THREE.Mesh;
  boats: THREE.Group[];
  flags: [THREE.Group, THREE.Group];
  pin: THREE.Group;
  staff: THREE.Mesh;
  mapCv: HTMLCanvasElement;
  mapTex: THREE.CanvasTexture;
  mapSheet: THREE.Mesh;
  mapPainted: boolean;
}

let stagePromise: Promise<ContourStage3D> | null = null;
let contourGlLost = false;

const blendFor = (pass: 0 | 1): THREE.ShaderMaterialParameters => ({
  transparent: true,
  depthWrite: false,
  defines: { PASS: pass },
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: pass ? THREE.OneFactor : THREE.DstColorFactor,
  blendDst: pass ? THREE.OneFactor : THREE.ZeroFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
  toneMapped: pass === 1,
});

function stdMat(color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...extra });
}

async function buildStage(): Promise<ContourStage3D> {
  const canvas = document.createElement('canvas');
  canvas.className = 'th-gl';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    contourGlLost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contourGlLost = false;
    renderer.shadowMap.needsUpdate = true;
  });
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(1);
  renderer.setSize(64, 64, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = ISLAND_EXPOSURE;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const shadowSize = coarse ? 1024 : 2048;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 600);

  // Sky 大气散射环境贴图
  const sky = new Sky();
  sky.scale.setScalar(450);
  const skyUniforms = sky.material.uniforms;
  skyUniforms['turbidity'].value = 5;
  skyUniforms['rayleigh'].value = 1.1;
  skyUniforms['mieCoefficient'].value = 0.005;
  skyUniforms['mieDirectionalG'].value = 0.8;
  skyUniforms['sunPosition'].value = SUN_DIR.clone();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(sky);
  const envRT = pmrem.fromScene(envScene, 0.02);
  sky.geometry.dispose();
  (sky.material as THREE.Material).dispose();
  pmrem.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.32;

  const sun = new THREE.DirectionalLight('#fff0da', 3.4);
  sun.position.copy(SUN_DIR).multiplyScalar(60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -22;
  sun.shadow.camera.right = 22;
  sun.shadow.camera.top = 22;
  sun.shadow.camera.bottom = -22;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -5e-4;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight('#d6e4f0', '#6b5a40', 0.22));

  // 高度场
  const segU = coarse ? 248 : 330;
  const segV = Math.round((segU * (ISLAND_BOX.v1 - ISLAND_BOX.v0)) / (ISLAND_BOX.u1 - ISLAND_BOX.u0));
  const field = buildHeightfieldMesh(segU, segV);
  const x0 = uvToX(ISLAND_BOX.u0);
  const x1 = uvToX(ISLAND_BOX.u1);
  const z0 = uvToZ(ISLAND_BOX.v0);
  const z1 = uvToZ(ISLAND_BOX.v1);

  const colorU = (hex: string): { value: THREE.Color } => ({ value: new THREE.Color(hex) });
  const terrainU: Record<string, { value: unknown }> = {
    uHs: { value: ISLAND_EXPOSURE },
    uHk: { value: 1 },
    uKZL: { value: ISLAND_KZL },
    uZF: { value: ISLAND_ZF },
    uZB: { value: ISLAND_ZB },
    uY0: { value: ISLAND_Y0 },
    uBox: { value: new THREE.Vector4(ISLAND_BOX.u0, ISLAND_BOX.u1, ISLAND_BOX.v0, ISLAND_BOX.v1) },
    uMap: { value: 0 },
    uTint: { value: 0 },
    uW: { value: 0 },
    uI: { value: 100 },
    uMark: { value: -1 },
    uShore: { value: 0 },
    uTime: { value: 0 },
    uDetail: { value: 0.15 },
    uSunV: { value: SUN_DIR.clone() },
    uGlintV: { value: new V3(0, 1, 0) },
    uSunCol: { value: new THREE.Color('#fff0da') },
    uSand: colorU('#e8dcb8'),
    uSandWet: colorU('#c9b88f'),
    uSilt: colorU('#7d7466'),
    uWeed: colorU('#3f6b4a'),
    uReef: colorU('#6a6f66'),
    uGrass1: colorU('#7fa65a'),
    uGrass2: colorU('#6f9a4e'),
    uScrub1: colorU('#5f8548'),
    uScrub2: colorU('#4f7340'),
    uForest1: colorU('#356b3a'),
    uForest2: colorU('#2f5f35'),
    uLush: colorU('#3d7d42'),
    uEarth: colorU('#9a7a55'),
    uGravel: colorU('#b3a58c'),
    uRock1: colorU('#8a8478'),
    uRock2: colorU('#6f6a60'),
    uAlpine: colorU('#9aa86a'),
    uRiverC: colorU('#3a6f8f'),
    uSkyZ: colorU('#cfe2ee'),
    uSkyH: colorU('#7fb0d6'),
    uPaper: colorU('#fbf7ec'),
    uMapSea: colorU('#cfe3ec'),
    uLineR: colorU('#fff6dc'),
    uLineM: colorU('#8a5a32'),
    uBlue: colorU(BLUE),
    uInk: colorU(INK),
    uTc: {
      value: ['#a9cadb', '#c9e0e8', '#9fcb8a', '#cfdc95', '#ecd38f', '#d39f69'].map((hex) =>
        new THREE.Color(hex).multiplyScalar(0.78),
      ),
    },
    uFld: {
      value: ISLAND_FIELDS.map((item) => new THREE.Vector4(item.c[0], item.c[1], item.w, item.h)),
    },
    uFldA: { value: ISLAND_FIELDS.map((item) => new THREE.Vector2(Math.cos(item.a), Math.sin(item.a))) },
    uFldC: { value: ISLAND_FIELDS.map((item) => new THREE.Color(item.col)) },
    uRiver: { value: riverTexture(renderer) },
  };

  const terrainMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.93,
    metalness: 0,
    envMapIntensity: 0.75,
  });
  terrainMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, terrainU);
    shader.vertexShader = `${TERRAIN_VS_HEAD}\n${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', TERRAIN_VS_NORMAL)
      .replace('#include <begin_vertex>', TERRAIN_VS_BEGIN);
    shader.fragmentShader = `${TERRAIN_FS_HEAD}\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', TERRAIN_FS_COLOR)
      .replace('#include <normal_fragment_maps>', TERRAIN_FS_NORMAL)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.45, gWet);')
      .replace('#include <aomap_fragment>', TERRAIN_FS_AO)
      .replace('#include <opaque_fragment>', TERRAIN_FS_OPAQUE);
  };
  terrainMaterial.customProgramCacheKey = () => 'contour-terrain-v2';

  const terrainDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  terrainDepthMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, terrainU);
    shader.vertexShader =
      `attribute float aH; uniform float uHs, uHk, uKZL, uZF, uZB, uY0;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        'vec3 transformed = vec3(position.x, uY0 + (max(aH, uZF) - uZB) * uKZL * uHs + 0.03 * (1.0 - uHk), position.z);',
      );
  };
  terrainDepthMaterial.customProgramCacheKey = () => 'contour-terrain-depth-v2';

  const terrain = new THREE.Mesh(field.geometry, terrainMaterial);
  terrain.customDepthMaterial = terrainDepthMaterial;
  terrain.castShadow = true;
  terrain.receiveShadow = true;
  terrain.frustumCulled = false;
  scene.add(terrain);

  // 海水（双通道 Beer-Lambert）
  const depth = depthTexture(256);
  const waterU: Record<string, { value: unknown }> = {
    uTime: { value: 0 },
    uW: { value: 0 },
    uOpacity: { value: 1 },
    uMap: { value: 0 },
    uL: { value: ISLAND_WORLD },
    uBCU: { value: BCU },
    uBCV: { value: BCV },
    uGlintK: { value: 1 },
    uSun: { value: SUN_DIR.clone() },
    uGlint: { value: new V3(0, 1, 0) },
    uSunCol: { value: new THREE.Color('#fff2d6') },
    uSigma: { value: SIGMA_BASE.clone() },
    uScatter: { value: new V3(0.05, 0.22, 0.28) },
    uScatter2: { value: new V3(0.12, 0.42, 0.46) },
    uSkyZ: { value: new THREE.Color('#cfe2ee') },
    uSkyH: { value: new THREE.Color('#7fb0d6') },
    uMapSeaS: { value: new THREE.Color('#cfe3ec') },
    uDepth: { value: depth },
    uDepthBox: { value: new THREE.Vector4(ISLAND_BOX.u0, ISLAND_BOX.u1, ISLAND_BOX.v0, ISLAND_BOX.v1) },
    uDepthN: { value: new THREE.Vector2(256, 256) },
  };
  const waterGeometry = new THREE.PlaneGeometry(BOX_W, BOX_D, 1, 1);
  waterGeometry.rotateX(-Math.PI / 2);
  waterGeometry.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const waterGroup = new THREE.Group();
  for (const pass of [0, 1] as const) {
    const material = new THREE.ShaderMaterial({
      uniforms: waterU,
      vertexShader: WATER_VS,
      fragmentShader: WATER_FS,
      ...blendFor(pass),
    });
    const mesh = new THREE.Mesh(waterGeometry, material);
    mesh.renderOrder = 2 + pass * 0.5;
    mesh.frustumCulled = false;
    waterGroup.add(mesh);
  }
  scene.add(waterGroup);

  // 地质箱壁（地层）+ 动态水位透明水墙
  const strataBase = strataTexture(renderer);
  const sideDefs: ReadonlyArray<{ w: number; x: number; z: number; ry: number; dim: number }> = [
    { w: BOX_W, x: (x0 + x1) / 2, z: z1, ry: 0, dim: 1 },
    { w: BOX_W, x: (x0 + x1) / 2, z: z0, ry: Math.PI, dim: 1 },
    { w: BOX_D, x: x1, z: (z0 + z1) / 2, ry: Math.PI / 2, dim: 0.86 },
    { w: BOX_D, x: x0, z: (z0 + z1) / 2, ry: -Math.PI / 2, dim: 0.86 },
  ];
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const faces: WallFace[] = sideDefs.map((side) => {
    const tex = strataBase.clone();
    tex.needsUpdate = true;
    tex.repeat.set(side.w / 14, 1);
    const bed = new THREE.Mesh(
      unitPlane,
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.95,
        color: new THREE.Color(side.dim, side.dim, side.dim),
      }),
    );
    bed.castShadow = true;
    bed.receiveShadow = true;
    bed.rotation.y = side.ry;
    bed.position.set(side.x, ISLAND_Y0, side.z);
    scene.add(bed);

    const su: Record<string, { value: unknown }> = {
      uTop: { value: 0 },
      uFloor: { value: ISLAND_Y0 },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uDim: { value: side.dim },
      uMpu: { value: 8000 / ISLAND_WORLD },
      uSigma: waterU.uSigma,
      uScatter: waterU.uScatter,
      uScatter2: waterU.uScatter2,
    };
    const water = new THREE.Group();
    for (const pass of [0, 1] as const) {
      const wMesh = new THREE.Mesh(
        unitPlane,
        new THREE.ShaderMaterial({
          uniforms: su,
          vertexShader: WATER_VS,
          fragmentShader: WALL_FS,
          ...blendFor(pass),
        }),
      );
      wMesh.renderOrder = 3 + pass * 0.5;
      water.add(wMesh);
    }
    water.rotation.y = side.ry;
    water.position.set(side.x, 0, side.z);
    scene.add(water);
    return { w: side.w, bed, water, su };
  });

  // 动态水箱墨线边框（底面 + 海床线 + 实时水面 + 4 条棱边）
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(120), 3));
  const edges = new THREE.LineSegments(
    edgeGeo,
    new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.45, toneMapped: false }),
  );
  edges.frustumCulled = false;
  edges.renderOrder = 4;
  scene.add(edges);

  // 绘图桌
  const desk = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160),
    new THREE.MeshStandardMaterial({ map: paperTexture(renderer), roughness: 0.95 }),
  );
  desk.rotation.x = -Math.PI / 2;
  desk.position.y = ISLAND_Y0 - 0.02;
  desk.receiveShadow = true;
  scene.add(desk);

  await yieldFrame();

  // 微缩树林（对齐原站 Icosahedron + Cone + 每实例自然绿）
  const limit = coarse ? 6000 : 14000;
  const allTrees = scatterTrees(limit, field.fields.mAt);
  const leafy = allTrees.filter((tree) => !tree.pine);
  const pines = allTrees.filter((tree) => tree.pine);
  const makeInstanced = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    count: number,
  ): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
    mesh.count = count;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const crowns = makeInstanced(
    new THREE.IcosahedronGeometry(1, 0),
    stdMat('#ffffff', { roughness: 0.95, flatShading: true }),
    leafy.length,
  );
  const cones = makeInstanced(
    new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0),
    stdMat('#ffffff', { roughness: 0.95, flatShading: true }),
    pines.length,
  );
  const broadleafColors = ['#2f4d24', '#3a5a2b', '#456632', '#334f26', '#4d6b35'].map((c) => new THREE.Color(c));
  const pineColors = ['#2a4425', '#30502b', '#263d22'].map((c) => new THREE.Color(c));
  leafy.forEach((t, i) => crowns.setColorAt(i, broadleafColors[Math.floor(t.shade * broadleafColors.length) % broadleafColors.length]));
  pines.forEach((t, i) => cones.setColorAt(i, pineColors[Math.floor(t.shade * pineColors.length) % pineColors.length]));
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  if (cones.instanceColor) cones.instanceColor.needsUpdate = true;

  // 微缩渔村（InstancedMesh 墙 + 屋顶，与原站 1:1 比例）
  const houseData = scatterVillage();
  const houseWalls = makeInstanced(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), stdMat('#efe8d8'), houseData.length);
  const roofGeo = new THREE.CylinderGeometry(1, 1, 1, 3, 1);
  roofGeo.rotateZ(Math.PI / 2);
  roofGeo.rotateX(-Math.PI / 2);
  roofGeo.translate(0, 0.5, 0);
  const houseRoofs = makeInstanced(roofGeo, stdMat('#ffffff', { flatShading: true }), houseData.length);
  houseData.forEach((h, i) => {
    houseWalls.setColorAt(i, new THREE.Color('#efe8d8'));
    houseRoofs.setColorAt(i, new THREE.Color(h.roof));
  });
  if (houseWalls.instanceColor) houseWalls.instanceColor.needsUpdate = true;
  if (houseRoofs.instanceColor) houseRoofs.instanceColor.needsUpdate = true;

  // 微缩灯塔（约 0.22 单位高）
  const lighthouse = new THREE.Group();
  lighthouse.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.16, 12).translate(0, 0.08, 0), stdMat('#f4f1ea')));
  lighthouse.add(new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.029, 0.035, 12).translate(0, 0.07, 0), stdMat(RED)));
  lighthouse.add(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.03, 10).translate(0, 0.175, 0),
      stdMat('#fff3c4', { emissive: '#ffe6a0', emissiveIntensity: 0.6 }),
    ),
  );
  lighthouse.add(new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.035, 10).translate(0, 0.207, 0), stdMat(RED)));
  lighthouse.traverse((obj) => {
    obj.castShadow = true;
  });
  scene.add(lighthouse);

  // 微缩木栈桥
  const pier = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), stdMat('#9a7a55'));
  pier.castShadow = true;
  pier.receiveShadow = true;
  scene.add(pier);

  // 微缩 4 艘船
  const makeBoat = (hullColor: string, sail: boolean): THREE.Group => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.035).translate(0, 0.011, 0), stdMat(hullColor)));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, 0.025).translate(-0.015, 0.03, 0), stdMat('#f4f1ea')));
    if (sail) {
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.12, 5).translate(0, 0.07, 0), stdMat('#4a3f34')));
      const sailMesh = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 3).translate(0.016, 0.075, 0), stdMat('#fbfaf6'));
      sailMesh.scale.z = 0.12;
      g.add(sailMesh);
    }
    g.traverse((obj) => {
      obj.castShadow = true;
    });
    scene.add(g);
    return g;
  };
  const boats = [makeBoat('#2f6f9a', false), makeBoat('#b5523b', false), makeBoat('#f4f1ea', true), makeBoat('#2f6f9a', true)];

  // 测量双旗（第 1 步专用）
  const makeFlag = (color: string): THREE.Group => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 1, 8).translate(0, 0.5, 0), stdMat('#5a4a3a')));
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.26, 8, 1).translate(0.21, 0, 0),
      new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.8 }),
    );
    cloth.position.y = 0.86;
    g.add(cloth);
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), stdMat(color)));
    g.traverse((obj) => {
      obj.castShadow = true;
    });
    g.visible = false;
    scene.add(g);
    return g;
  };
  const flags: [THREE.Group, THREE.Group] = [makeFlag(RED), makeFlag(BLUE)];

  // 海拔探针（第 4 步专用）
  const pin = new THREE.Group();
  pin.add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.008, 0.7, 8).translate(0, 0.35, 0), stdMat('#b9b2a6', { metalness: 0.4, roughness: 0.4 })));
  pin.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14).translate(0, 0.76, 0), stdMat(RED, { roughness: 0.4 })));
  pin.traverse((obj) => {
    obj.castShadow = true;
  });
  pin.visible = false;
  scene.add(pin);

  // 左角标尺杆
  const staff = createRuler(renderer, 1100);
  staff.visible = false;
  scene.add(staff);

  // 桌边伴生 2D 等高线纸图
  const [mapCv] = canvas2d(1100, 1200);
  const mapTex = new THREE.CanvasTexture(mapCv);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mapSheet = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: mapTex, transparent: true, toneMapped: false, depthWrite: false }),
  );
  mapSheet.rotation.x = -Math.PI / 2;
  mapSheet.renderOrder = -1;
  mapSheet.visible = false;
  scene.add(mapSheet);

  camera.position.set(0, 42, 46);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  await yieldFrame();
  if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
  else renderer.compile(scene, camera);

  return {
    canvas,
    renderer,
    scene,
    camera,
    terrainU,
    waterU,
    waterGroup,
    faces,
    edges,
    crowns,
    cones,
    leafy,
    pines,
    houseWalls,
    houseRoofs,
    houseData,
    lighthouse,
    pier,
    boats,
    flags,
    pin,
    staff,
    mapCv,
    mapTex,
    mapSheet,
    mapPainted: false,
  };
}

// ───────────────────────── 挂载 ─────────────────────────
async function mountScene(ctx: Scene3DMountContext<BaseLab3DState>): Promise<Scene3DHandle> {
  const stage = await (stagePromise ?? (stagePromise = buildStage()));
  const {
    canvas,
    renderer,
    scene,
    camera,
    terrainU,
    waterU,
    waterGroup,
    faces,
    edges,
    crowns,
    cones,
    leafy,
    pines,
    houseWalls,
    houseRoofs,
    houseData,
    lighthouse,
    pier,
    boats,
    flags,
    pin,
    staff,
    mapCv,
    mapTex,
    mapSheet,
  } = stage;
  const engine: LabEngine3DBridge<BaseLab3DState> = ctx.engine;
  const rawState = (): BaseLab3DState => engine.state;

  let vw = ctx.win.clientWidth || window.innerWidth;
  let vh = ctx.win.clientHeight || window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const resize = (): void => {
    const nextW = Math.max(1, ctx.win.clientWidth || window.innerWidth);
    const nextH = Math.max(1, ctx.win.clientHeight || window.innerHeight);
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    vw = nextW;
    vh = nextH;
    dpr = nextDpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
  };
  resize();
  canvas.style.opacity = '0';
  canvas.classList.remove('over-globe', 'grabbing', 'panning');
  ctx.win.insertBefore(canvas, ctx.win.querySelector('.th-vig'));

  const abort = new AbortController();
  const signal = abort.signal;

  // ResizeObserver 实时跟随右侧控制台展开/收起过渡，彻底杜绝画面压扁
  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(ctx.win);
  }
  ctx.win.addEventListener('transitionend', resize, { signal });
  window.addEventListener('resize', resize, { signal });

  // 伴生纸面等高线图（绘制一次）
  if (!stage.mapPainted && engine.paintMap) {
    try {
      const rect = engine.paintMap(mapCv);
      const rw = Math.max(0.05, rect.x1 - rect.x0);
      const rh = Math.max(0.05, rect.y1 - rect.y0);
      mapTex.offset.set(rect.x0, 1 - rect.y1);
      mapTex.repeat.set(rw, rh);
      mapTex.needsUpdate = true;
      const sheetW = BOX_W * 0.56;
      const sheetH = (sheetW * (rh * mapCv.height)) / Math.max(1, rw * mapCv.width);
      mapSheet.scale.set(sheetW, sheetH, 1);
      mapSheet.position.set(BOX_W / 2 + 1.8 + sheetW / 2, ISLAND_Y0 + 0.005, BOX_D / 2 - sheetH / 2 + 0.8);
      mapSheet.rotation.z = -0.08;
      mapSheet.visible = true;
      stage.mapPainted = true;
    } catch {
      mapSheet.visible = false;
    }
  }

  // 相机：窄屏或斜视收窄时自动拉开观察距离，保证完整水箱与左角标尺不裁切
  const viewOf = (view: string): { az: number; el: number; dist: number } => {
    const base = VIEW_SPEC[VIEW_ALIASES[view] ?? 'side'] ?? VIEW_SPEC.side;
    const aspect = vw / Math.max(1, vh);
    const halfTan = Math.tan((FOV * DEG) / 2);
    const span = base.az !== 0 ? 44 : 32;
    const minDistForWidth = span / Math.max(0.15, 2 * halfTan * aspect);
    return { az: base.az, el: base.el, dist: Math.max(base.dist, clamp(minDistForWidth, base.dist, 145)) };
  };

  const initialView = viewOf(rawState().view);
  const pose: WorldPoseState = {
    az: initialView.az,
    el: initialView.el,
    dist: initialView.dist,
    target: new V3(0, 0, 0),
  };

  const applyView = (view: string, snap: boolean): void => {
    const spec = viewOf(view);
    if (snap) rig.set({ az: spec.az, el: spec.el, dist: spec.dist, target: new V3(0, 0, 0) });
    else rig.flyTo({ az: spec.az, el: spec.el, dist: spec.dist, target: new V3(0, 0, 0) }, 850);
  };

  const rig = createWorldPanZoom({
    canvas,
    camera,
    spec: { fov: FOV, near: 0.5, far: 600, dist: [24, 240], el: [-6, 89.5], az: [-180, 180], pan: 16, panMode: 'ground' },
    pose,
    groundY: 0,
    onUserInput: () => {
      if (!rawState().freeCam) engine.leaveView();
    },
    onDoubleClick: () => applyView(rawState().view, false),
    panMode: () => document.querySelector('.theater.panmode') !== null,
    signal,
  });
  applyView(rawState().view, true);

  // 形变与水位状态
  let se = rawState().pop === false ? 0 : 1;
  let Y = smooth(0, 1, se);
  let Ke = Y * ISLAND_EXPOSURE;
  let water = readState(rawState()).water;
  const ye = (z: number): number => heightToY(z, Ke, Y);
  const worldTmp = new V3();
  const worldTmp2 = new V3();
  const originZero = new V3(0, 0, 0);
  const worldAt = (u: number, v: number, z: number, dy = 0, out: THREE.Vector3 = worldTmp): THREE.Vector3 =>
    out.set(uvToX(u), ye(z) + dy, uvToZ(v));

  // 实例矩阵更新辅助
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const posV = new V3();
  const sclV = new V3();
  const euler = new THREE.Euler();
  const setInst = (
    mesh: THREE.InstancedMesh,
    idx: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    ry = 0,
  ): void => {
    posV.set(x, y, z);
    quat.setFromEuler(euler.set(0, ry, 0));
    sclV.set(sx, sy, sz);
    mat4.compose(posV, quat, sclV);
    mesh.setMatrixAt(idx, mat4);
  };

  const boatSpecs: Array<[number, number, number]> = [
    [0.462, 0.866, 1.3],
    [0.447, 0.874, 1.7],
    [0.74, 0.87, 0.4],
    [0.2, 0.2, 2.6],
  ];

  let propKey = '';
  let edgeKey = '';
  let shadowKey = '';

  const updateProps = (elapsed: number, view: ContourState): void => {
    const tintHide = view.step === 3 && view.tint;
    const hScale = heightExaggeration(clamp((Y - 0.55) / 0.45, 0, 1));
    const treeScale = tintHide ? 0 : hScale;
    const key = `${Ke.toFixed(4)}|${Y.toFixed(3)}|${water.toFixed(1)}|${tintHide ? 1 : 0}`;
    const dryFactor = (z: number): number => (z < water + 3 ? 0 : 1);

    if (key !== propKey) {
      propKey = key;
      for (let i = 0; i < leafy.length; i += 1) {
        const t = leafy[i];
        const k = treeScale * dryFactor(t.z) * t.k + 1e-5;
        setInst(crowns, i, uvToX(t.u), ye(t.z) + 0.034 * k, uvToZ(t.v), 0.044 * k, 0.036 * k, 0.044 * k, t.ry);
      }
      for (let i = 0; i < pines.length; i += 1) {
        const t = pines[i];
        const k = treeScale * dryFactor(t.z) * t.k + 1e-5;
        setInst(cones, i, uvToX(t.u), ye(t.z) - 0.005, uvToZ(t.v), 0.026 * k, 0.1 * k, 0.026 * k, t.ry);
      }
      for (let i = 0; i < houseData.length; i += 1) {
        const h = houseData[i];
        const k = hScale * dryFactor(h.z) * h.s + 1e-5;
        const baseY = ye(h.z) - 0.005;
        setInst(houseWalls, i, uvToX(h.u), baseY, uvToZ(h.v), 0.05 * k, 0.03 * k, 0.034 * k, h.ry);
        setInst(houseRoofs, i, uvToX(h.u), baseY + 0.03 * k, uvToZ(h.v), 0.056 * k, 0.018 * k, 0.022 * k, h.ry);
      }
      crowns.instanceMatrix.needsUpdate = true;
      cones.instanceMatrix.needsUpdate = true;
      houseWalls.instanceMatrix.needsUpdate = true;
      houseRoofs.instanceMatrix.needsUpdate = true;

      const lightZ = islandHeight(ISLAND_LIGHT.u, ISLAND_LIGHT.v);
      const ls = hScale * dryFactor(lightZ);
      lighthouse.visible = ls > 0.01;
      if (lighthouse.visible) {
        lighthouse.position.copy(worldAt(ISLAND_LIGHT.u, ISLAND_LIGHT.v, lightZ, -0.01));
        lighthouse.scale.setScalar(ls + 1e-5);
      }

      const ps = hScale * (water < 3 ? 1 : 0);
      pier.visible = ps > 0.01;
      if (pier.visible) {
        const p0 = worldAt(ISLAND_PIER[0][0], ISLAND_PIER[0][1], 3, 0, worldTmp);
        const p1 = worldAt(ISLAND_PIER[1][0], ISLAND_PIER[1][1], 3, 0, worldTmp2);
        pier.position.copy(p0).lerp(p1, 0.5);
        pier.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z);
        pier.scale.set(0.035 * ps, 0.012, p0.distanceTo(p1) * ps + 1e-5);
      }
    }

    // 4 艘船随水面轻晃，两艘远洋帆船缓缓巡游
    boatSpecs[2][0] = 0.74 + Math.sin(elapsed * 0.05) * 0.04;
    boatSpecs[3][0] = 0.2 + Math.cos(elapsed * 0.04) * 0.03;
    for (let i = 0; i < boats.length; i += 1) {
      const boat = boats[i];
      const [bu, bv, rot] = boatSpecs[i];
      const allowed = i < 2 ? (water < 3 ? 1 : 0) : 1;
      boat.visible = hScale * allowed > 0.01;
      if (boat.visible) {
        boat.position.set(uvToX(bu), ye(water) + 0.002, uvToZ(bv));
        boat.rotation.set(Math.sin(elapsed * 1.3 + i) * 0.05, rot, Math.sin(elapsed * 1.1 + i * 2) * 0.06);
        boat.scale.setScalar(hScale * 1.6);
      }
    }
  };

  const updateBoxWalls = (elapsed: number): number => {
    const floorY = ye(ISLAND_ZF);
    const waterY = Math.max(floorY + 0.001, ye(water) - 0.004 * Y);
    const waterOpacity = smooth(0.12, 0.6, Y);

    waterGroup.position.y = waterY;
    waterGroup.visible = waterOpacity > 0.005;
    waterU.uOpacity.value = waterOpacity;

    const showWalls = Y > 0.04;
    for (const face of faces) {
      face.bed.visible = showWalls;
      face.water.visible = showWalls && waterOpacity > 0.005;
      face.bed.scale.set(face.w, Math.max(0.001, floorY - ISLAND_Y0), 1);
      face.bed.position.y = (floorY + ISLAND_Y0) / 2;
      face.water.scale.set(face.w, Math.max(0.001, waterY - floorY), 1);
      face.water.position.y = (waterY + floorY) / 2;
      face.su.uTop.value = waterY;
      face.su.uFloor.value = floorY;
      face.su.uTime.value = elapsed;
      face.su.uOpacity.value = waterOpacity;
    }

    edges.visible = showWalls;
    const ek = `${ISLAND_Y0.toFixed(4)}|${floorY.toFixed(4)}|${waterY.toFixed(4)}`;
    if (ek !== edgeKey) {
      edgeKey = ek;
      const attr = edges.geometry.attributes.position as THREE.BufferAttribute;
      let cursor = 0;
      const ys = [ISLAND_Y0, floorY, waterY];
      for (let level = 0; level < 3; level += 1) {
        const y = ys[level];
        for (let i = 0; i < 4; i += 1) {
          const a = CORNERS_XZ[i];
          const b = CORNERS_XZ[(i + 1) % 4];
          attr.setXYZ(cursor++, a[0], y, a[1]);
          attr.setXYZ(cursor++, b[0], y, b[1]);
        }
      }
      for (let i = 0; i < 4; i += 1) {
        const c = CORNERS_XZ[i];
        attr.setXYZ(cursor++, c[0], ISLAND_Y0, c[1]);
        attr.setXYZ(cursor++, c[0], waterY, c[1]);
      }
      attr.needsUpdate = true;
      edges.geometry.setDrawRange(0, cursor);
    }
    return waterY;
  };

  // 拾取与拖拽交互
  const scratch = new V3();
  const project = (world: THREE.Vector3): [number, number] | null => {
    scratch.copy(world).project(camera);
    if (scratch.z > 1) return null;
    return [((scratch.x + 1) / 2) * vw, ((1 - scratch.y) / 2) * vh];
  };

  const pickNdc = new THREE.Vector2();
  const pickRaycaster = new THREE.Raycaster();
  const pickTerrain = (clientX: number, clientY: number): { u: number; v: number; height: number } | null => {
    const rect = canvas.getBoundingClientRect();
    pickNdc.set(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2,
    );
    pickRaycaster.setFromCamera(pickNdc, camera);
    return raycastHeightfield(pickRaycaster.ray.origin, pickRaycaster.ray.direction, Ke, Y);
  };

  let dragging: 'A' | 'B' | null = null;
  let lastFlagPos: [number, number] | null = null;
  let downPos: [number, number] | null = null;

  const hitFlag = (clientX: number, clientY: number): 'A' | 'B' | null => {
    const view = readState(rawState());
    if (view.step !== 0 || Y < 0.5) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    for (const key of ['B', 'A'] as const) {
      const pt = key === 'A' ? view.flagA : view.flagB;
      const base = project(worldAt(pt[0], pt[1], islandHeight(pt[0], pt[1])));
      const top = project(worldAt(pt[0], pt[1], islandHeight(pt[0], pt[1]), 0.95));
      if (!base || !top) continue;
      if (Math.hypot(sx - top[0], sy - top[1]) < 26 || Math.hypot(sx - base[0], sy - base[1]) < 18) return key;
    }
    return null;
  };

  const hitPart = (clientX: number, clientY: number): string | null => {
    const view = readState(rawState());
    if (view.step !== 2 || view.quizMark) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    let best: string | null = null;
    let bestD = 30;
    for (const info of ISLAND_PARTS) {
      for (const [u, v] of partPoints(info.key)) {
        const pt = project(worldAt(u, v, islandHeight(u, v)));
        if (!pt) continue;
        const d = Math.hypot(pt[0] - sx, pt[1] - sy);
        if (d < bestD) {
          bestD = d;
          best = info.key;
        }
      }
    }
    return best;
  };

  canvas.addEventListener(
    'pointerdown',
    (event) => {
      downPos = [event.clientX, event.clientY];
      const fl = hitFlag(event.clientX, event.clientY);
      if (fl) {
        dragging = fl;
        const view = readState(rawState());
        lastFlagPos = fl === 'A' ? view.flagA : view.flagB;
        try {
          canvas.setPointerCapture(event.pointerId);
        } catch {
          // ignore
        }
        canvas.classList.add('grabbing');
        event.stopPropagation();
      }
    },
    { signal, capture: true },
  );

  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!dragging) {
        const over = Boolean(hitFlag(event.clientX, event.clientY) || hitPart(event.clientX, event.clientY));
        canvas.classList.toggle('over-globe', over);
        return;
      }
      const hit = pickTerrain(event.clientX, event.clientY);
      if (!hit) return;
      lastFlagPos = [hit.u, hit.v];
      engine.setFlagAt?.(dragging, lastFlagPos, false);
    },
    { signal },
  );

  const endDrag = (): void => {
    if (!dragging) return;
    if (lastFlagPos) engine.setFlagAt?.(dragging, lastFlagPos, true);
    dragging = null;
    lastFlagPos = null;
    canvas.classList.remove('grabbing');
  };
  canvas.addEventListener('pointerup', endDrag, { signal });
  canvas.addEventListener('pointercancel', endDrag, { signal });

  canvas.addEventListener(
    'click',
    (event) => {
      if (dragging) return;
      if (downPos && Math.hypot(event.clientX - downPos[0], event.clientY - downPos[1]) > 8) return;
      const view = readState(rawState());
      if (view.step === 2) {
        const picked = hitPart(event.clientX, event.clientY);
        if (picked) engine.pickPart?.(picked);
        return;
      }
      if (view.step === 3) {
        const hit = pickTerrain(event.clientX, event.clientY);
        if (hit) engine.probeAt?.([hit.u, hit.v]);
      }
    },
    { signal },
  );

  // 标注层与 SVG 辅助
  const labels = createLabelLayer({ layer: ctx.layer, svg: ctx.svg });
  const { tag, hand, dotAt } = labels;

  const drawLine = (
    id: string,
    pts: ReadonlyArray<readonly [number, number]>,
    color: string,
    width = 1.4,
    op = 0.9,
    dash: string | null = null,
  ): void => {
    if (pts.length < 2) return;
    labels.line(id, pts, { color, width, op });
    const node = labels.shape(id, 'polyline');
    if (dash) node.setAttribute('stroke-dasharray', dash);
    else node.removeAttribute('stroke-dasharray');
    node.setAttribute('stroke-linecap', 'round');
    node.setAttribute('stroke-linejoin', 'round');
  };

  const drawDim = (
    id: string,
    a: readonly [number, number],
    b: readonly [number, number],
    color: string,
    op: number,
  ): void => {
    drawLine(`${id}-l`, [a, b], color, 1.5, op);
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    labels.head(`${id}-a`, b[0], b[1], angle, 7, color, op);
    labels.head(`${id}-b`, a[0], a[1], angle + Math.PI, 7, color, op);
  };

  const surfacePt = (u: number, v: number, dy = 0.06): [number, number] | null =>
    project(worldAt(u, v, Math.max(islandHeight(u, v), water), dy));

  // 帧循环
  let raf = 0;
  let destroyed = false;
  let phase: 'enter' | 'open' | 'exit' = 'enter';
  let phaseT0 = performance.now();
  let exitDone: (() => void) | null = null;
  let lastFrame = performance.now();
  const started = lastFrame;
  let lastViewSeq = rawState().viewSeq;
  let lastResetSeq = rawState().resetSeq;
  const camRight = new V3();
  const camUp = new V3();
  const glintAnchor = new V3();
  const glintVec = new V3();

  let lastFsPx = '';
  const flagSlots: [THREE.Group, readonly [number, number], number][] = [
    [flags[0], [0, 0], 0],
    [flags[1], [0, 0], 1],
  ];
  const frame = (now: number): void => {
    if (destroyed) return;
    raf = requestAnimationFrame(frame);
    const pageHidden = document.visibilityState === 'hidden' || contourGlLost;
    if (pageHidden && phase === 'open') {
      lastFrame = now;
      return;
    }

    const rawDtMs = Math.max(0, now - lastFrame);
    const dtMs = Math.min(64, rawDtMs);
    const animDtMs = Math.min(280, rawDtMs);
    lastFrame = now;
    const elapsed = (now - started) / 1000;
    const raw = rawState();
    const view = readState(raw);

    if (raw.viewSeq !== lastViewSeq || raw.resetSeq !== lastResetSeq) {
      lastViewSeq = raw.viewSeq;
      lastResetSeq = raw.resetSeq;
      applyView(raw.view, false);
    }

    // 平滑 3D ↔ 2D 纸面压平变形（1500ms）
    const targetSe = view.pop ? 1 : 0;
    if (targetSe > se) se = Math.min(targetSe, se + animDtMs / 1500);
    else if (targetSe < se) se = Math.max(targetSe, se - animDtMs / 1500);
    Y = smooth(0, 1, se);
    Ke = Y * ISLAND_EXPOSURE;

    // 水位完全跟随用户状态（第 2 步无硬编码循环）
    const waterTarget = view.step === 1 ? view.water : 0;
    water += (waterTarget - water) * (1 - Math.exp(-animDtMs / 160));
    if (Math.abs(waterTarget - water) < 0.08) water = waterTarget;

    rig.update(dtMs / 1000);

    // 入场 / 退场
    let alpha = 1;
    if (phase === 'enter') {
      const t = clamp((now - phaseT0) / 800, 0, 1);
      alpha = smooth(0, 0.75, t);
      if (t > 0.35) ctx.bookStage.classList.add('lifted');
      if (t >= 1) {
        phase = 'open';
        ctx.onPhase('open');
        engine.setPaused2d(true);
      }
    } else if (phase === 'exit') {
      const t = clamp((now - phaseT0) / 600, 0, 1);
      alpha = 1 - smooth(0, 0.8, t);
      if (t > 0.45) ctx.bookStage.classList.remove('lifted');
      if (t >= 1) {
        const done = exitDone;
        exitDone = null;
        cancelAnimationFrame(raf);
        done?.();
        return;
      }
    }
    const opacity = alpha.toFixed(3);
    if (canvas.style.opacity !== opacity) canvas.style.opacity = opacity;

    // 着色器 Uniforms（完整对齐原站）
    const mapBlend = 1 - smooth(0.05, 0.85, Y);
    const activeW = water * smooth(0.05, 0.4, Y);
    const activeMark =
      view.step === 0
        ? Y < 0.98
          ? 1e9
          : -1
        : view.step === 1
          ? view.allLines || Y < 0.98
            ? 1e9
            : view.mark
          : 1e9;

    terrainU.uHs.value = Ke;
    terrainU.uHk.value = Y;
    terrainU.uW.value = activeW;
    terrainU.uMap.value = mapBlend;
    terrainU.uTint.value = view.step === 3 && view.tint ? 1 : 0;
    terrainU.uI.value = view.step === 1 || view.step === 2 ? view.interval : 100;
    terrainU.uMark.value = view.step === 1 || view.step === 2 ? 1e9 : activeMark;
    terrainU.uShore.value = view.step === 1 && water > 1 ? 1 : 0;
    terrainU.uTime.value = elapsed;
    terrainU.uDetail.value = 0.15;

    waterU.uTime.value = elapsed;
    waterU.uW.value = activeW;
    waterU.uMap.value = mapBlend;
    (waterU.uSigma.value as THREE.Vector3).copy(SIGMA_BASE).multiplyScalar(lerp(1, 0.3, smooth(0, 120, water)));

    const waterY = updateBoxWalls(elapsed);
    updateProps(elapsed, view);

    // 视图空间阳光方向与波光方向（修复背面发黑与缺失高光）
    camera.updateMatrixWorld();
    (terrainU.uSunV.value as THREE.Vector3).copy(SUN_DIR).transformDirection(camera.matrixWorldInverse);
    camRight.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    camUp.setFromMatrixColumn(camera.matrixWorld, 1).setY(0).normalize();
    glintAnchor.set(0, waterY, 0).addScaledVector(camRight, -BOX_W * 0.62).addScaledVector(camUp, BOX_D * 0.7);
    glintVec.copy(camera.position).sub(glintAnchor).normalize();
    (waterU.uGlint.value as THREE.Vector3).set(-glintVec.x, glintVec.y, -glintVec.z);
    (terrainU.uGlintV.value as THREE.Vector3)
      .copy(waterU.uGlint.value as THREE.Vector3)
      .transformDirection(camera.matrixWorldInverse);

    // 旗帜（仅第 1 步）、探针（仅第 4 步）、左角标尺杆（第 1–2 步）
    const popF = smooth(0.6, 1, Y);
    flagSlots[0][1] = view.flagA;
    flagSlots[1][1] = view.flagB;
    for (const [fg, fuv, idx] of flagSlots) {
      fg.visible = view.step === 0 && popF > 0.02;
      if (!fg.visible) continue;
      fg.position.copy(worldAt(fuv[0], fuv[1], islandHeight(fuv[0], fuv[1])));
      fg.scale.setScalar(heightExaggeration(popF) + 1e-4);
      const cloth = fg.children[1] as THREE.Mesh;
      const posAttr = cloth.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i += 1) {
        const px = posAttr.getX(i);
        posAttr.setZ(i, Math.sin(px * 11 - elapsed * 4 + idx) * 0.03 * px * 2);
      }
      posAttr.needsUpdate = true;
    }

    pin.visible = view.step === 3 && Boolean(view.probe) && popF > 0.02;
    if (pin.visible && view.probe) {
      pin.position.copy(worldAt(view.probe[0], view.probe[1], islandHeight(view.probe[0], view.probe[1])));
      pin.scale.setScalar(popF + 1e-4);
    }

    const cornerUV = leftmostCorner(pose.az * DEG);
    staff.visible = view.step <= 1 && popF > 0.02 && pose.el < 80;
    if (staff.visible) {
      const y0 = ye(0);
      const yTop = ye(1100);
      staff.position.set(
        uvToX(cornerUV[0]) + (cornerUV[0] < BCU ? -0.14 : 0.14),
        y0,
        uvToZ(cornerUV[1]) + (cornerUV[1] > BCV ? 0.14 : -0.14),
      );
      staff.scale.set(popF, Math.max(0.001, yTop - y0), popF);
    }

    if (stage.mapPainted) {
      mapSheet.visible = Y > 0.25;
      (mapSheet.material as THREE.MeshBasicMaterial).opacity = smooth(0.25, 0.7, Y);
    }

    // 按需更新阴影贴图（避免每帧重算 4096 阴影）
    const nextShadow = `${propKey}|${view.step}|${popF.toFixed(2)}|${view.flagA.join(',')}|${view.flagB.join(',')}|${view.probe?.join(',') ?? ''}`;
    if (nextShadow !== shadowKey) {
      shadowKey = nextShadow;
      renderer.shadowMap.needsUpdate = true;
    }

    if (!pageHidden && vw > 0 && vh > 0) {
      renderer.render(scene, camera);
    }
    if (pageHidden) return;

    // ───────────────────────── 3D 屏幕标注与 SVG 叠加层 ─────────────────────────
    const fs = clamp(Math.min(vw, vh) * 0.02, 12, 20);
    const fsPx = `${fs.toFixed(2)}px`;
    if (fsPx !== lastFsPx) {
      ctx.layer.style.setProperty('--fs', fsPx);
      lastFsPx = fsPx;
    }
    const center = project(originZero);
    labels.begin(fs, vw, center ? [center[0], center[1], Math.max(40, vh * 0.32)] : undefined, vh);

    const labelOp = alpha;
    const elFade = smooth(80, 66, pose.el);
    const showRuler = view.step <= 1 && popF * elFade > 0.05;
    const rulerPt = (z: number): [number, number] | null => project(worldAt(cornerUV[0], cornerUV[1], z));

    // 左角标尺刻度
    if (showRuler) {
      for (let z = 0; z <= 1000; z += 200) {
        const pt = rulerPt(z);
        if (pt) {
          hand(`sn${z}`, String(z), pt[0] - fs * 0.6, pt[1], {
            size: 0.72,
            weight: 500,
            align: 'right',
            op: labelOp * popF * elFade,
            color: '#4a3f34',
          });
        }
      }
      const p1000 = rulerPt(1000);
      const topPt = rulerPt(1100);
      if (topPt) {
        const unitY = p1000 ? Math.min(topPt[1], p1000[1] - fs * 0.95) : topPt[1];
        hand('snm', '米', topPt[0] - fs * 0.6, unitY, {
          size: 0.72,
          weight: 500,
          align: 'right',
          op: labelOp * popF * elFade,
          color: '#4a3f34',
        });
      }
    }

    // 第 1 步：海拔与相对高度（投影虚线 + 双色标尺箭头 + 绿色相对高度 + 旗帜胶囊）
    if (view.step === 0 && popF > 0.05) {
      const zA =
        view.snapA && view.snapA in LANDMARK_MAP
          ? LANDMARK_MAP[view.snapA as SnapLandmarkKey].z
          : Math.round(islandHeight(view.flagA[0], view.flagA[1]));
      const zB =
        view.snapB && view.snapB in LANDMARK_MAP
          ? LANDMARK_MAP[view.snapB as SnapLandmarkKey].z
          : Math.round(islandHeight(view.flagB[0], view.flagB[1]));
      const nameA = view.snapA && view.snapA in LANDMARK_MAP ? LANDMARK_MAP[view.snapA as SnapLandmarkKey].name : null;
      const nameB = view.snapB && view.snapB in LANDMARK_MAP ? LANDMARK_MAP[view.snapB as SnapLandmarkKey].name : null;
      const gap = fs * 0.72;
      const sea0 = rulerPt(0);

      const items: ReadonlyArray<['A' | 'B', string, number, string | null, readonly [number, number], number]> = [
        ['A', RED, zA, nameA, view.flagA, 0],
        ['B', BLUE, zB, nameB, view.flagB, 1],
      ];
      for (const [k, col, zVal, nm, pt, idx] of items) {
        const realZ = islandHeight(pt[0], pt[1]);
        const foot = project(worldAt(pt[0], pt[1], realZ));
        const tip = project(worldAt(pt[0], pt[1], realZ, 1.0));
        const rAt = rulerPt(realZ);
        if (showRuler && foot && sea0 && rAt) {
          drawLine(`ld${k}`, [foot, [rAt[0] + gap * 3.1, rAt[1]]], col, 1.2, labelOp * popF * 0.85, '5 5');
          drawDim(`dm${k}`, [sea0[0] + gap * (idx + 1), sea0[1]], [rAt[0] + gap * (idx + 1), rAt[1]], col, labelOp * popF);
        }
        if (tip) {
          tag(`ft${k}`, nm ? `${nm} 海拔 ${zVal} 米` : `海拔约 ${zVal} 米`, tip[0], tip[1] - fs * 1.1, {
            size: 0.85,
            color: col,
            border: col,
            op: labelOp * popF,
          });
        }
      }

      if (showRuler && sea0 && Math.abs(zA - zB) > 4) {
        const hiUV = zA >= zB ? view.flagA : view.flagB;
        const loUV = zA >= zB ? view.flagB : view.flagA;
        const hiZ = islandHeight(hiUV[0], hiUV[1]);
        const loZ = islandHeight(loUV[0], loUV[1]);
        const rLo = rulerPt(loZ);
        const rHi = rulerPt(hiZ);
        if (rLo && rHi) {
          const xBase = sea0[0] + gap * 3.1;
          const xHi = xBase + (rHi[0] - rLo[0]);
          drawDim('rel', [xBase, rLo[1]], [xHi, rHi[1]], GREEN, labelOp * popF);
          tag('relt', `相对高度 ${Math.abs(zA - zB)} 米`, xHi + fs * 0.65, (rLo[1] + rHi[1]) / 2, {
            size: 0.82,
            color: GREEN,
            border: GREEN,
            align: 'left',
            op: labelOp * popF,
          });
        }
      }

      if (showRuler && sea0) {
        const leftX = sea0[0] - fs * 0.6;
        const flip = leftX < fs * 6.5;
        tag('sea0', '海平面 0 米', flip ? Math.max(12, sea0[0] - fs * 0.4) : leftX, sea0[1] + fs * 1.4, {
          size: 0.78,
          color: BLUE,
          border: BLUE,
          align: flip ? 'left' : 'right',
          op: labelOp * popF,
        });
      }
    }

    // 第 2 步：等高线水位胶囊 + 甲乙两条爬山路线
    if (view.step === 1 && popF > 0.05) {
      const wlPt = showRuler ? rulerPt(water) : project(worldAt(ISLAND_BOX.u0, ISLAND_BOX.v0, water));
      if (wlPt) {
        tag('wl', water <= 0.5 ? '海面 0 米' : `海面涨到 ${Math.round(water)} 米`, wlPt[0] + fs * 0.9, wlPt[1], {
          size: 0.86,
          color: BLUE,
          border: BLUE,
          align: 'left',
          op: labelOp * popF,
        });
      }
      if (view.routes) {
        for (const route of CONTOUR_ROUTES) {
          const pts: Array<[number, number]> = [];
          for (let i = 0; i <= 24; i += 1) {
            const t = i / 24;
            const p = surfacePt(lerp(route.from[0], route.to[0], t), lerp(route.from[1], route.to[1], t), 0.06);
            if (p) pts.push(p);
          }
          if (pts.length >= 2) {
            drawLine(`rt${route.key}`, pts, route.tone, 2.6, labelOp, '7 5');
            const mid = pts[Math.floor(pts.length / 2)];
            tag(
              `rtt${route.key}`,
              `${route.name}：走约 ${route.runRounded} 米，升高 400 米`,
              mid[0] + (route.key === 'a' ? fs * 1.1 : -fs * 1.1),
              mid[1],
              {
                size: 0.82,
                color: route.tone,
                border: route.tone,
                align: route.key === 'a' ? 'left' : 'right',
                op: labelOp,
              },
            );
          }
        }
      }
    }

    // 第 2 步就要在小岛上读出部位；第 3 步继续高亮
    if (view.step === 1 || view.step === 2) {
      const drawPart = (partKey: string, withText: boolean): void => {
        const info = ISLAND_PARTS.find((item) => item.key === partKey);
        if (!info) return;
        const col = info.color;
        if (partKey === 'peak' || partKey === 'saddle') {
          const targets =
            partKey === 'peak'
              ? ([
                  ['peak', ISLAND_PEAK],
                  ['peak2', ISLAND_PEAK2],
                ] as const)
              : ([['saddle', ISLAND_SADDLE]] as const);
          for (const [id, spot] of targets) {
            const pt = surfacePt(spot.u, spot.v, 0.1);
            if (!pt) continue;
            dotAt(`pd${id}`, pt[0], pt[1], labelOp);
            if (withText) {
              tag(`pt${id}`, partKey === 'peak' ? `山顶 ${spot.z} 米` : `鞍部 约 ${spot.z} 米`, pt[0], pt[1] - fs * 1.7, {
                size: 0.86,
                color: col,
                border: col,
                op: labelOp,
              });
            }
          }
        } else {
          const pts: Array<[number, number]> = [];
          for (const [u, v] of partPoints(partKey)) {
            const pt = surfacePt(u, v, 0.08);
            if (pt) pts.push(pt);
          }
          if (pts.length >= 2) {
            drawLine(`pl${partKey}`, pts, col, partKey === 'cliff' ? 3.4 : 2.8, labelOp, partKey === 'cliff' ? null : '8 5');
            if (partKey !== 'cliff') {
              const directed = partKey === 'ridge' ? pts : pts.slice().reverse();
              for (const frac of [0.4, 0.75]) {
                const idx = Math.max(1, Math.round(frac * (directed.length - 1)));
                const prev = directed[idx - 1];
                const cur = directed[idx];
                labels.head(`ph${partKey}${frac}`, cur[0], cur[1], Math.atan2(cur[1] - prev[1], cur[0] - prev[0]), 8, col, labelOp);
              }
            }
            const mid = pts[Math.floor(pts.length / 2)];
            if (withText) {
              tag(`pt${partKey}`, info.name, mid[0] + (partKey === 'ridge' ? -fs * 2.4 : fs * 1.8), mid[1] - fs * 0.2, {
                size: 0.9,
                color: col,
                border: col,
                op: labelOp,
              });
            }
          }
        }
      };

      if (view.quizMark) {
        const markObj = PART_MARKS.find((item) => item.mark === view.quizMark);
        if (view.quizAnswered && view.quizAnswerPart) {
          drawPart(view.quizAnswerPart, false);
        }
        if (markObj) {
          const pt = surfacePt(markObj.at[0], markObj.at[1], 0.14);
          if (pt) {
            tag('qm', markObj.mark, pt[0], pt[1], {
              size: 1.0,
              fill: RED,
              color: '#ffffff',
              border: RED,
              op: labelOp,
            });
          }
        }
      } else if (view.part) {
        drawPart(view.part, true);
      } else if (view.step === 1) {
        for (const key of ['peak', 'ridge', 'valley', 'saddle', 'cliff'] as const) drawPart(key, true);
      }
    }

    // 第 4 步：分层设色地形类型标签 + 探针读数
    if (view.step === 3) {
      if (view.kinds) {
        for (const spot of LANDFORM_SPOTS) {
          const pt = surfacePt(spot.at[0], spot.at[1], 0.24);
          if (pt) tag(`lf${spot.key}`, spot.name, pt[0], pt[1], { size: 0.94, op: labelOp });
        }
      }
      if (view.probe) {
        const h = Math.round(islandHeight(view.probe[0], view.probe[1]));
        const pt = project(worldAt(view.probe[0], view.probe[1], islandHeight(view.probe[0], view.probe[1]), 0.9));
        if (pt) {
          const band = bandForHeight(h);
          tag('probe', h < 0 ? `海里，水深约 ${-h} 米` : `海拔约 ${h} 米（${band.label}）`, pt[0], pt[1] - fs * 0.9, {
            size: 0.86,
            color: RED,
            fill: '#fff4ef',
            border: RED,
            op: labelOp,
          });
        }
      }
    }

    // 压平 / 正上方提示胶囊
    const topHint = Y < 0.2 ? '压平以后，就是一张等高线地形图' : pose.el > 80 ? '从正上方往下看，就像一张地图' : '';
    if (topHint) {
      tag('topnote', topHint, vw / 2, Math.max(fs * 5.2, vh * 0.14), { size: 0.88, op: labelOp });
    }

    labels.end();
  };

  ctx.onPhase('enter');
  raf = requestAnimationFrame(frame);

  return {
    open() {
      phase = 'enter';
      phaseT0 = performance.now();
      ctx.onPhase('enter');
    },
    close(done) {
      phase = 'exit';
      phaseT0 = performance.now();
      exitDone = () => {
        done();
        engine.finishClose();
      };
      ctx.onPhase('closing');
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      abort.abort();
      rig.dispose();
      canvas.remove();
      canvas.classList.remove('over-globe', 'grabbing', 'panning');
      ctx.bookStage.classList.remove('lifted');
      ctx.layer.replaceChildren();
      ctx.svg.replaceChildren();
      engine.setPaused2d(false);
    },
  };
}

const contourScene: Scene3DModule<BaseLab3DState> = {
  async prepareStage(options) {
    if (options?.idle && document.visibilityState === 'hidden') return { skipped: true };
    stagePromise =
      stagePromise ??
      buildStage().catch((reason) => {
        stagePromise = null;
        throw reason;
      });
    return stagePromise;
  },
  mountScene,
};

export default contourScene;
