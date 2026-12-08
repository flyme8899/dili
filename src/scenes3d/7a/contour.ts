/**
 * `/contour` 一座小岛（Pattern A · 1:1 复刻原站 c-Bh2rozOp.js）。
 *
 * - PMREM 烘焙 Sky 大气散射环境 + 主阳光（4096/2048 阴影）+ 半球光，曝光 0.74；
 * - 330 × g 细分高度场 + 顶点属性 aH/aG/aAO/aCv/aM + 2048 宽河道湿度贴图；
 * - PBR 多生物群落着色器（浅滩、海底海草礁石、草原→灌丛→树林→高山草甸、冲沟、农田、河面波纹、水下焦散）；
 * - uHs/uHk 控制 3D 实景 ↔ 2D 纸面等高线图 1500ms 变形；uTint 六档分层设色；fwidth(h) 实时等高线；
 * - 双通道 Beer-Lambert 海水箱（乘法透射 + 加法反射/波光/泡沫）、地质剖面箱壁与半透明水墙；
 * - InstancedMesh 树林、30 栋渔村小屋、灯塔、木栈桥、4 艘船、2 面可拖拽测量小旗、海拔探针、高度标尺杆。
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
import { canvas2d, clamp, createLabelLayer, lerp, rng, smooth, yieldFrame } from '@/components/three/room3d';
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
  islandSlope,
  nearRiver,
  raycastHeightfield,
  scatterTrees,
  scatterVillage,
  uvToX,
  uvToZ,
  xToU,
  zToV,
} from '@/components/three/terrainUtils';
import { ISLAND_PEAK, ISLAND_PEAK2, ISLAND_SADDLE, ISLAND_RIDGE, ISLAND_VALLEY, ISLAND_CLIFF } from '@/data/island';
import {
  createBoat,
  createFlag,
  createHouse,
  createLighthouse,
  createPier,
  createProbe,
  createRuler,
  createTreeGeometries,
  type FlagModel,
} from '@/components/three/props';

const V3 = THREE.Vector3;
const DEG = Math.PI / 180;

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
    c = mix(c, tintC(h), uTint * 0.92);
    c = mix(c, h < 0.0 ? uMapSea : uPaper, uMap);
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
    outgoingLight = mix(outgoingLight, diffuseColor.rgb * (h < 0.0 ? 1.45 : 2.3), uMap);
    if (uI > 0.0 && uMark > 0.0) {
      float k = h / uI, lev = floor(k + 0.5) * uI, px = abs(k - floor(k + 0.5)) * uI / fw;
      float show = step(0.5, lev) * step(lev, uMark + 0.5), idx = step(abs(mod(lev, 500.0)), 0.5);
      float w = 0.55 + 0.4 * idx;
      vec3 lc = mix(uLineR, uLineM * mix(1.0, 1.6, uMap), max(uMap, uTint));
      outgoingLight = mix(outgoingLight, lc, (1.0 - smoothstep(w, w + 0.9, px)) * show * (h < uW ? 0.35 : 0.9));
    }
    outgoingLight = mix(outgoingLight, uInk, (1.0 - smoothstep(0.7, 1.6, abs(h) / fw)) * uMap * 0.9);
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

// ───────────────────────── 视图与参数 ─────────────────────────
const FOV = 30;
const VIEW_SPEC: Record<string, { az: number; el: number; dist: number }> = {
  side: { az: 0, el: 9, dist: 80 },
  tilt: { az: 36, el: 34, dist: 86 },
  top: { az: 0, el: 89.5, dist: 120 },
  section: { az: 0, el: 4, dist: 70 },
};
const VIEW_ALIASES: Record<string, string> = { overview: 'side', front: 'side', tilt: 'tilt', top: 'top', section: 'section', side: 'side' };
const MORPH_MS = 1500;
const SUN_DIR = new V3(-0.66, 0.58, 0.48).normalize();

interface ContourState {
  step: number;
  key: 'alt' | 'line' | 'part' | 'tint';
  pop: boolean;
  water: number;
  interval: number;
  mark: number;
  tint: number;
  part: string | null;
  flagA: [number, number] | null;
  flagB: [number, number] | null;
  probe: [number, number] | null;
}

const num = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
const uvPair = (value: unknown): [number, number] | null => {
  if (Array.isArray(value) && value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
    return [value[0], value[1]];
  }
  return null;
};

const STEP_KEYS = ['alt', 'line', 'part', 'tint'] as const;

function readState(state: BaseLab3DState): ContourState {
  const step = clamp(Math.round(num(state.step, 0)), 0, STEP_KEYS.length - 1);
  const key = STEP_KEYS[step];
  return {
    step,
    key,
    pop: bool(state.pop, key !== 'tint'),
    water: num(state.water, 0),
    interval: num(state.interval, 100),
    mark: num(state.mark, key === 'line' || key === 'part' ? 9999 : 0),
    tint: num(state.tint, key === 'tint' ? 1 : 0),
    part: typeof state.part === 'string' ? state.part : null,
    flagA: uvPair(state.flagA) ?? [ISLAND_PEAK.u, ISLAND_PEAK.v],
    flagB: uvPair(state.flagB) ?? [ISLAND_VILLAGE.u, ISLAND_VILLAGE.v],
    probe: uvPair(state.probe),
  };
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
  const toPx = (point: readonly [number, number]): [number, number] => [(point[0] - ISLAND_BOX.u0) * scale, (point[1] - ISLAND_BOX.v0) * scale];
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
  const boundary = (base: number, x: number): number => base * 256 + Math.sin(x * 0.012 + base * 9) * 5 + Math.sin(x * 0.041 + base * 3) * 2.5;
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
      data[index] = toHalf(h);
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
interface ContourStage {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  terrain: THREE.Mesh;
  terrainU: Record<string, { value: unknown }>;
  waterU: Record<string, { value: unknown }>;
  wallU: Record<string, { value: unknown }>;
  waterGroup: THREE.Group;
  wallGroup: THREE.Group;
  trees: THREE.InstancedMesh[];
  treeData: Array<{ u: number; v: number; z: number; k: number; ry: number; mesh: number; index: number }>;
  houses: THREE.Group;
  boats: THREE.Group[];
  lighthouse: THREE.Group;
  pier: THREE.Group;
  flags: { A: FlagModel; B: FlagModel };
  probe: THREE.Group;
  ruler: THREE.Mesh;
  mapSheet: THREE.Mesh;
  sun: THREE.DirectionalLight;
  shadowSize: number;
}

let stagePromise: Promise<ContourStage> | null = null;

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

async function buildStage(): Promise<ContourStage> {
  const canvas = document.createElement('canvas');
  canvas.className = 'th-gl';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(1);
  renderer.setSize(64, 64, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = ISLAND_EXPOSURE;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const shadowSize = coarse ? 2048 : 4096;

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
  // 烘焙完成后立即释放临时的 Sky 几何/材质，避免残留显存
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
    uHs: { value: 1 },
    uHk: { value: 1 },
    uKZL: { value: ISLAND_KZL },
    uZF: { value: ISLAND_ZF },
    uZB: { value: ISLAND_ZB },
    uY0: { value: ISLAND_Y0 },
    uBox: { value: new THREE.Vector4(x0, x1, z0, z1) },
    uMap: { value: 0 },
    uTint: { value: 0 },
    uW: { value: 0 },
    uI: { value: 100 },
    uMark: { value: 0 },
    uShore: { value: 0 },
    uTime: { value: 0 },
    uDetail: { value: 1 },
    uSunV: { value: SUN_DIR.clone() },
    uGlintV: { value: new V3(0.06, 0.016, 0.009) },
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
    uLineR: colorU('#8a5a2b'),
    uLineM: colorU('#7a4a20'),
    uBlue: colorU('#2b67a3'),
    uInk: colorU('#2f261e'),
    uTc: { value: ['#a9cadb', '#c9e0e8', '#9fcb8a', '#cfdc95', '#ecd38f', '#d39f69'].map((hex) => new THREE.Color(hex)) },
    uFld: {
      value: ISLAND_FIELDS.map((item) => new THREE.Vector4(uvToX(item.c[0]), uvToZ(item.c[1]), item.w * ISLAND_WORLD, item.h * ISLAND_WORLD)),
    },
    uFldA: { value: ISLAND_FIELDS.map((item) => new THREE.Vector2(Math.cos(item.a), Math.sin(item.a))) },
    uFldC: { value: ISLAND_FIELDS.map((item) => new THREE.Color(item.col)) },
    uRiver: { value: riverTexture(renderer) },
  };

  const terrainMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.93, metalness: 0, envMapIntensity: 0.75 });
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
  terrainMaterial.customProgramCacheKey = () => 'contour-terrain';
  const terrain = new THREE.Mesh(field.geometry, terrainMaterial);
  terrain.castShadow = true;
  terrain.receiveShadow = true;
  terrain.frustumCulled = false;
  scene.add(terrain);

  // 海水（双通道）
  const depth = depthTexture(256);
  const waterU: Record<string, { value: unknown }> = {
    uTime: { value: 0 },
    uW: { value: 0 },
    uOpacity: { value: 1 },
    uMap: { value: 0 },
    uL: { value: ISLAND_WORLD },
    uBCU: { value: 0.5 },
    uBCV: { value: 0.53 },
    uGlintK: { value: 1 },
    uSun: { value: SUN_DIR.clone() },
    uGlint: { value: new V3(0.06, 0.016, 0.009) },
    uSunCol: { value: new THREE.Color('#fff0da') },
    uSigma: { value: new V3(0.03, 0.012, 0.008) },
    uScatter: { value: new V3(0.05, 0.22, 0.28) },
    uScatter2: { value: new V3(0.12, 0.42, 0.46) },
    uSkyZ: { value: new THREE.Color('#cfe2ee') },
    uSkyH: { value: new THREE.Color('#7fb0d6') },
    uMapSeaS: { value: new THREE.Color('#cfe3ec') },
    uDepth: { value: depth },
    uDepthBox: { value: new THREE.Vector4(ISLAND_BOX.u0, ISLAND_BOX.u1, ISLAND_BOX.v0, ISLAND_BOX.v1) },
    uDepthN: { value: new THREE.Vector2(256, 256) },
  };
  const waterGeometry = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, 1);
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
    mesh.renderOrder = 5 + pass;
    mesh.frustumCulled = false;
    waterGroup.add(mesh);
  }
  scene.add(waterGroup);

  // 地质箱壁 + 水墙
  const strata = strataTexture(renderer);
  const wallGroup = new THREE.Group();
  const wallU: Record<string, { value: unknown }> = {
    uTop: { value: 0 },
    uFloor: { value: ISLAND_Y0 },
    uTime: { value: 0 },
    uOpacity: { value: 1 },
    uDim: { value: 1 },
    uMpu: { value: 1 },
    uSigma: waterU.uSigma,
    uScatter: waterU.uScatter,
    uScatter2: waterU.uScatter2,
  };
  const wallHeight = -ISLAND_Y0;
  const sides: Array<{ w: number; x: number; z: number; ry: number }> = [
    { w: x1 - x0, x: (x0 + x1) / 2, z: z1, ry: 0 },
    { w: x1 - x0, x: (x0 + x1) / 2, z: z0, ry: Math.PI },
    { w: z1 - z0, x: x1, z: (z0 + z1) / 2, ry: Math.PI / 2 },
    { w: z1 - z0, x: x0, z: (z0 + z1) / 2, ry: -Math.PI / 2 },
  ];
  const strataMaterial = new THREE.MeshStandardMaterial({ map: strata, roughness: 0.95 });
  for (const side of sides) {
    const geometry = new THREE.PlaneGeometry(side.w, wallHeight);
    const wall = new THREE.Mesh(geometry, strataMaterial);
    wall.position.set(side.x, ISLAND_Y0 + wallHeight / 2, side.z);
    wall.rotation.y = side.ry;
    wall.receiveShadow = true;
    wallGroup.add(wall);
    for (const pass of [0, 1] as const) {
      const material = new THREE.ShaderMaterial({
        uniforms: wallU,
        vertexShader: WATER_VS,
        fragmentShader: WALL_FS,
        ...blendFor(pass),
      });
      const waterWall = new THREE.Mesh(geometry, material);
      waterWall.position.set(side.x, ISLAND_Y0 + wallHeight / 2, side.z);
      waterWall.rotation.y = side.ry;
      waterWall.renderOrder = 7 + pass;
      wallGroup.add(waterWall);
    }
  }
  // 细墨线边框
  const framePoints: THREE.Vector3[] = [];
  const top = 0.02;
  const corners = [
    new V3(x0, top, z0),
    new V3(x1, top, z0),
    new V3(x1, top, z1),
    new V3(x0, top, z1),
  ];
  for (let i = 0; i < 4; i += 1) {
    framePoints.push(corners[i], corners[(i + 1) % 4]);
    framePoints.push(new V3(corners[i].x, ISLAND_Y0, corners[i].z), new V3(corners[(i + 1) % 4].x, ISLAND_Y0, corners[(i + 1) % 4].z));
    framePoints.push(corners[i], new V3(corners[i].x, ISLAND_Y0, corners[i].z));
  }
  const frame = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(framePoints),
    new THREE.LineBasicMaterial({ color: '#2f261e', transparent: true, opacity: 0.55 }),
  );
  frame.renderOrder = 9;
  wallGroup.add(frame);
  scene.add(wallGroup);

  // 绘图桌
  const desk = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160),
    new THREE.MeshStandardMaterial({ map: paperTexture(renderer), roughness: 0.95 }),
  );
  desk.rotation.x = -Math.PI / 2;
  desk.position.y = ISLAND_Y0 - 0.02;
  desk.receiveShadow = true;
  scene.add(desk);

  // 树林（InstancedMesh）
  const treeGeometries = createTreeGeometries();
  const treeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  const limit = coarse ? 6000 : 14000;
  const trees = scatterTrees(limit);
  const broadleaf = trees.filter((tree) => !tree.pine);
  const pines = trees.filter((tree) => tree.pine);
  const meshes: THREE.InstancedMesh[] = [];
  const treeData: ContourStage['treeData'] = [];
  const dummy = new THREE.Object3D();
  for (const [list, geometry, meshIndex] of [
    [broadleaf, treeGeometries.broadleaf, 0],
    [pines, treeGeometries.pine, 1],
  ] as const) {
    const mesh = new THREE.InstancedMesh(geometry, treeMaterial, Math.max(1, list.length));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = list.length;
    list.forEach((tree, index) => {
      treeData.push({ u: tree.u, v: tree.v, z: tree.z, k: tree.k, ry: tree.ry, mesh: meshIndex, index });
      dummy.position.set(uvToX(tree.u), heightToY(tree.z), uvToZ(tree.v));
      dummy.rotation.set(0, tree.ry, 0);
      dummy.scale.setScalar(0.55 * tree.k);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    meshes.push(mesh);
    scene.add(mesh);
  }

  // 渔村、灯塔、栈桥、船只
  const houses = new THREE.Group();
  for (const house of scatterVillage()) {
    const model = createHouse(house.roof, house.s * 0.42);
    model.position.set(uvToX(house.u), heightToY(house.z), uvToZ(house.v));
    model.rotation.y = house.ry;
    houses.add(model);
  }
  scene.add(houses);
  const lighthouse = createLighthouse().group;
  lighthouse.scale.setScalar(0.55);
  scene.add(lighthouse);
  const pier = createPier(1.4);
  const pierMid = ISLAND_PIER[0];
  pier.position.set(uvToX((ISLAND_PIER[0][0] + ISLAND_PIER[1][0]) / 2), heightToY(islandHeight(pierMid[0], pierMid[1])), uvToZ((ISLAND_PIER[0][1] + ISLAND_PIER[1][1]) / 2));
  pier.rotation.y = Math.atan2(uvToX(ISLAND_PIER[1][0]) - uvToX(ISLAND_PIER[0][0]), uvToZ(ISLAND_PIER[1][1]) - uvToZ(ISLAND_PIER[0][1]));
  pier.scale.setScalar(0.9);
  scene.add(pier);
  const boats: THREE.Group[] = [];
  const boatSpots: Array<[number, number, boolean]> = [
    [0.47, 0.9, false],
    [0.52, 0.93, true],
    [0.4, 0.93, false],
    [0.58, 0.9, true],
  ];
  for (const [u, v, sail] of boatSpots) {
    const boat = createBoat(sail);
    boat.position.set(uvToX(u), 0, uvToZ(v));
    boat.scale.setScalar(1.2);
    boats.push(boat);
    scene.add(boat);
  }

  // 小旗、探针、标尺
  const flags = { A: createFlag('#b23a38'), B: createFlag('#2b67a3') };
  flags.A.group.scale.setScalar(0.5);
  flags.B.group.scale.setScalar(0.5);
  scene.add(flags.A.group, flags.B.group);
  const probe = createProbe();
  probe.scale.setScalar(0.45);
  probe.visible = false;
  scene.add(probe);
  const ruler = createRuler(renderer);
  ruler.scale.set(1, 1, 1);
  ruler.visible = false;
  scene.add(ruler);

  // 伴生 2D 纸面小地图
  const mapSheet = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9 * ((ISLAND_BOX.v1 - ISLAND_BOX.v0) / (ISLAND_BOX.u1 - ISLAND_BOX.u0))),
    new THREE.MeshBasicMaterial({ color: '#fffdf6', transparent: true, opacity: 0.96 }),
  );
  mapSheet.rotation.x = -Math.PI / 2;
  mapSheet.position.set(x1 + 7.5, ISLAND_Y0 + 0.01, (z0 + z1) / 2);
  mapSheet.visible = false;
  scene.add(mapSheet);

  await yieldFrame();
  if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
  else renderer.compile(scene, camera);

  return {
    canvas,
    renderer,
    scene,
    camera,
    terrain,
    terrainU,
    waterU,
    wallU,
    waterGroup,
    wallGroup,
    trees: meshes,
    treeData,
    houses,
    boats,
    lighthouse,
    pier,
    flags,
    probe,
    ruler,
    mapSheet,
    sun,
    shadowSize,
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
    terrain,
    terrainU,
    waterU,
    wallU,
    waterGroup,
    wallGroup,
    trees,
    treeData,
    houses,
    boats,
    lighthouse,
    pier,
    flags,
    probe,
    ruler,
    mapSheet,
    sun,
  } = stage;
  const engine: LabEngine3DBridge<BaseLab3DState> = ctx.engine;
  const rawState = (): BaseLab3DState => engine.state;

  let vw = ctx.win.clientWidth || window.innerWidth;
  let vh = ctx.win.clientHeight || window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  const resize = (): void => {
    vw = ctx.win.clientWidth || window.innerWidth;
    vh = ctx.win.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / Math.max(1, vh);
    camera.updateProjectionMatrix();
  };
  resize();
  canvas.style.opacity = '0';
  canvas.classList.remove('over-globe', 'grabbing', 'panning');
  ctx.win.insertBefore(canvas, ctx.win.querySelector('.th-vig'));

  const abort = new AbortController();
  const signal = abort.signal;

  // 相机
  const viewOf = (view: string): { az: number; el: number; dist: number } => VIEW_SPEC[VIEW_ALIASES[view] ?? 'side'];
  const pose: WorldPoseState = { az: 0, el: 9, dist: 80, target: new V3(0, 0, 0) };
  const applyView = (view: string, snap: boolean): void => {
    const spec = viewOf(view);
    if (snap) rig.set({ az: spec.az, el: spec.el, dist: spec.dist, target: new V3(0, 0, 0) });
    else rig.flyTo({ az: spec.az, el: spec.el, dist: spec.dist, target: new V3(0, 0, 0) }, 900);
  };
  const rig = createWorldPanZoom({
    canvas,
    camera,
    spec: { fov: FOV, near: 0.5, far: 600, dist: [26, 220], el: [-6, 89.5], az: [-180, 180], pan: 16, panMode: 'ground' },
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

  // 形变状态
  const morph = { hs: 1, hk: 1, map: 0, tint: 0, from: { hs: 1, hk: 1, map: 0 }, to: { hs: 1, hk: 1, map: 0 }, t0: 0, dur: MORPH_MS };
  let water = 0;
  let waterMark = 0;
  let lineT = 0;
  const setMorphTarget = (target: { hs: number; hk: number; map: number }, duration = MORPH_MS): void => {
    morph.from = { hs: morph.hs, hk: morph.hk, map: morph.map };
    morph.to = target;
    morph.t0 = performance.now();
    morph.dur = duration;
  };

  // 小旗与探针（内部状态）
  const flagUV: Record<'A' | 'B', [number, number]> = {
    A: [ISLAND_PEAK.u, ISLAND_PEAK.v],
    B: [ISLAND_VILLAGE.u, ISLAND_VILLAGE.v],
  };
  let probeUV: [number, number] | null = null;
  let dragging: 'A' | 'B' | null = null;
  const scratch = new V3();
  const pickTerrain = (clientX: number, clientY: number): { u: number; v: number; height: number } | null => {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    return raycastHeightfield(raycaster.ray.origin, raycaster.ray.direction, morph.hs, morph.hk);
  };

  canvas.addEventListener(
    'pointerdown',
    (event) => {
      const rect = canvas.getBoundingClientRect();
      let best: 'A' | 'B' | null = null;
      let bestDistance = 46;
      for (const key of ['A', 'B'] as const) {
        const world = new V3(uvToX(flagUV[key][0]), heightToY(islandHeight(flagUV[key][0], flagUV[key][1]), morph.hs, morph.hk) + 0.4, uvToZ(flagUV[key][1]));
        scratch.copy(world).project(camera);
        const sx = ((scratch.x + 1) / 2) * rect.width + rect.left;
        const sy = ((1 - scratch.y) / 2) * rect.height + rect.top;
        const distance = Math.hypot(sx - event.clientX, sy - event.clientY);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = key;
        }
      }
      if (best) {
        dragging = best;
        canvas.setPointerCapture(event.pointerId);
        canvas.classList.add('grabbing');
        event.stopPropagation();
      }
    },
    { signal, capture: true },
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!dragging) return;
      const hit = pickTerrain(event.clientX, event.clientY);
      if (!hit) return;
      flagUV[dragging] = [hit.u, hit.v];
      engine.setFlagAt?.(dragging, [hit.u, hit.v], false);
    },
    { signal },
  );
  const endDrag = (): void => {
    if (!dragging) return;
    engine.setFlagAt?.(dragging, flagUV[dragging], true);
    dragging = null;
    canvas.classList.remove('grabbing');
  };
  canvas.addEventListener('pointerup', endDrag, { signal });
  canvas.addEventListener('pointercancel', endDrag, { signal });
  canvas.addEventListener(
    'click',
    (event) => {
      if (dragging) return;
      const hit = pickTerrain(event.clientX, event.clientY);
      if (!hit) return;
      probeUV = [hit.u, hit.v];
      engine.probeAt?.([hit.u, hit.v]);
      const view = readState(rawState());
      if (view.key === 'part') {
        const parts: Array<[string, readonly [number, number]]> = [
          ['peak', [ISLAND_PEAK.u, ISLAND_PEAK.v]],
          ['ridge', [ISLAND_RIDGE[2].u, ISLAND_RIDGE[2].v]],
          ['valley', [ISLAND_VALLEY[2].u, ISLAND_VALLEY[2].v]],
          ['saddle', [ISLAND_SADDLE.u, ISLAND_SADDLE.v]],
          ['cliff', [ISLAND_CLIFF[2].u, ISLAND_CLIFF[2].v]],
        ];
        let nearest = parts[0];
        let distance = Infinity;
        for (const part of parts) {
          const d = Math.hypot(part[1][0] - hit.u, part[1][1] - hit.v);
          if (d < distance) {
            distance = d;
            nearest = part;
          }
        }
        if (distance < 0.06) engine.pickPart?.(nearest[0]);
      }
    },
    { signal },
  );
  window.addEventListener('resize', resize, { signal });

  // 伴生地图
  const paintMap = engine.paintMap;
  if (paintMap) {
    const sheetCanvas = document.createElement('canvas');
    sheetCanvas.width = 512;
    sheetCanvas.height = Math.round((512 * (ISLAND_BOX.v1 - ISLAND_BOX.v0)) / (ISLAND_BOX.u1 - ISLAND_BOX.u0));
    try {
      paintMap(sheetCanvas);
      const texture = new THREE.CanvasTexture(sheetCanvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      (mapSheet.material as THREE.MeshBasicMaterial).map = texture;
      (mapSheet.material as THREE.MeshBasicMaterial).needsUpdate = true;
      mapSheet.visible = true;
    } catch {
      mapSheet.visible = false;
    }
  }

  // 标注
  const labels = createLabelLayer({ layer: ctx.layer, svg: ctx.svg });
  const { tag, hand, dotAt, note } = labels;
  const project = (x: number, y: number, z: number): [number, number] | null => {
    scratch.set(x, y, z).project(camera);
    if (scratch.z > 1) return null;
    return [((scratch.x + 1) / 2) * vw, ((1 - scratch.y) / 2) * vh];
  };
  const PARTS: Array<{ key: string; name: string; color: string; uv: readonly [number, number] }> = [
    { key: 'peak', name: '山峰', color: '#b23a38', uv: [ISLAND_PEAK.u, ISLAND_PEAK.v] },
    { key: 'ridge', name: '山脊', color: '#c06f17', uv: [ISLAND_RIDGE[2].u, ISLAND_RIDGE[2].v] },
    { key: 'valley', name: '山谷', color: '#2b67a3', uv: [ISLAND_VALLEY[2].u, ISLAND_VALLEY[2].v] },
    { key: 'saddle', name: '鞍部', color: '#7b4fa0', uv: [ISLAND_SADDLE.u, ISLAND_SADDLE.v] },
    { key: 'cliff', name: '陡崖', color: '#3d4a52', uv: [ISLAND_CLIFF[2].u, ISLAND_CLIFF[2].v] },
  ];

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
  let lastStep = -1;
  let lastPop = true;
  let lastWater = -1e9;
  let treesDirty = true;

  const frame = (now: number): void => {
    if (destroyed) return;
    raf = requestAnimationFrame(frame);
    const dtMs = Math.min(64, now - lastFrame);
    lastFrame = now;
    const elapsed = (now - started) / 1000;
    const view = readState(rawState());

    if (rawState().viewSeq !== lastViewSeq || rawState().resetSeq !== lastResetSeq) {
      lastViewSeq = rawState().viewSeq;
      lastResetSeq = rawState().resetSeq;
      applyView(rawState().view, false);
    }
    if (view.step !== lastStep || view.pop !== lastPop) {
      const entering = view.step !== lastStep;
      lastStep = view.step;
      lastPop = view.pop;
      const flat = !view.pop;
      setMorphTarget({ hs: flat ? 0.02 : 1, hk: flat ? 1 : 1, map: flat ? 1 : 0 }, entering ? MORPH_MS : 900);
      if (entering) {
        waterMark = 0;
        lineT = 0;
      }
    }

    // 形变
    const k = clamp((now - morph.t0) / morph.dur, 0, 1);
    const eased = k * k * (3 - 2 * k);
    morph.hs = lerp(morph.from.hs, morph.to.hs, eased);
    morph.hk = lerp(morph.from.hk, morph.to.hk, eased);
    morph.map = lerp(morph.from.map, morph.to.map, eased);
    const hs = heightExaggeration(morph.hs) * morph.hs;

    // 海水：等高线步骤里循环涨落，留下等高线
    let waterTarget = view.water;
    if (view.key === 'line') {
      lineT += dtMs / 1000;
      const cycle = (lineT % 9) / 9;
      waterTarget = cycle < 0.6 ? (cycle / 0.6) * 500 : (1 - (cycle - 0.6) / 0.4) * 500;
      waterMark = Math.max(waterMark, waterTarget);
    } else {
      waterMark = Math.max(view.mark, 0);
    }
    water += (waterTarget - water) * (1 - Math.exp(-dtMs / 220));

    rig.update(dtMs / 1000);

    // 入场 / 退场
    let alpha = 1;
    if (phase === 'enter') {
      const t = clamp((now - phaseT0) / 900, 0, 1);
      alpha = smooth(0, 0.8, t);
      if (t > 0.4) ctx.bookStage.classList.add('lifted');
      if (t >= 1) {
        phase = 'open';
        ctx.onPhase('open');
        engine.setPaused2d(true);
      }
    } else if (phase === 'exit') {
      const t = clamp((now - phaseT0) / 700, 0, 1);
      alpha = 1 - smooth(0, 0.8, t);
      if (t > 0.5) ctx.bookStage.classList.remove('lifted');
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

    // Uniforms
    terrainU.uHs.value = hs;
    terrainU.uHk.value = morph.hk;
    terrainU.uMap.value = morph.map;
    terrainU.uTint.value = view.tint;
    terrainU.uW.value = water;
    terrainU.uI.value = view.interval;
    terrainU.uMark.value = waterMark;
    terrainU.uShore.value = view.key === 'line' ? 1 : 0;
    terrainU.uTime.value = elapsed;
    terrainU.uDetail.value = 1;
    waterU.uTime.value = elapsed;
    waterU.uW.value = water;
    waterU.uMap.value = morph.map;
    waterU.uOpacity.value = 1 - morph.map * 0.999;
    wallU.uTime.value = elapsed;
    wallU.uTop.value = heightToY(water, hs, morph.hk);
    wallU.uOpacity.value = 1 - morph.map;

    const waterY = heightToY(water, hs, morph.hk);
    waterGroup.position.y = waterY;
    waterGroup.visible = morph.map < 0.98;
    wallGroup.visible = morph.map < 0.98;

    // 树木：被海水淹没的自动隐去；压平成地图时整体隐藏
    const showTrees = morph.map < 0.4;
    for (const mesh of trees) mesh.visible = showTrees;
    if (showTrees && (treesDirty || Math.abs(water - lastWater) > 0.5)) {
      treesDirty = false;
      lastWater = water;
      const dummy = new THREE.Object3D();
      for (const tree of treeData) {
        const y = heightToY(tree.z, hs, morph.hk);
        const scale = tree.z < water - 2 ? 0 : 0.55 * tree.k * (0.35 + 0.65 * morph.hs);
        dummy.position.set(uvToX(tree.u), y, uvToZ(tree.v));
        dummy.rotation.set(0, tree.ry, 0);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        trees[tree.mesh].setMatrixAt(tree.index, dummy.matrix);
      }
      for (const mesh of trees) mesh.instanceMatrix.needsUpdate = true;
    }

    // 渔村 / 灯塔 / 栈桥 / 船只随形变
    const landScale = 0.35 + 0.65 * morph.hs;
    houses.visible = lighthouse.visible = pier.visible = morph.map < 0.5;
    lighthouse.position.set(uvToX(ISLAND_LIGHT.u), heightToY(islandHeight(ISLAND_LIGHT.u, ISLAND_LIGHT.v), hs, morph.hk), uvToZ(ISLAND_LIGHT.v));
    pier.position.y = heightToY(islandHeight(ISLAND_PIER[0][0], ISLAND_PIER[0][1]), hs, morph.hk);
    boats.forEach((boat, index) => {
      boat.visible = morph.map < 0.5;
      boat.position.y = waterY + Math.sin(elapsed * 1.3 + index * 1.7) * 0.02;
      boat.rotation.z = Math.sin(elapsed * 0.9 + index) * 0.06;
      boat.rotation.x = Math.sin(elapsed * 0.7 + index * 2.1) * 0.04;
    });

    // 小旗 / 探针 / 标尺
    for (const key of ['A', 'B'] as const) {
      const [u, v] = flagUV[key];
      const model = flags[key];
      const h = islandHeight(u, v);
      model.group.position.set(uvToX(u), heightToY(h, hs, morph.hk), uvToZ(v));
      model.group.scale.setScalar(0.5 * (0.4 + 0.6 * morph.hs));
      model.group.visible = morph.map < 0.6;
      model.uniforms.uTime.value = elapsed;
    }
    if (probeUV) {
      const h = islandHeight(probeUV[0], probeUV[1]);
      probe.position.set(uvToX(probeUV[0]), heightToY(h, hs, morph.hk), uvToZ(probeUV[1]));
      probe.visible = morph.map < 0.6;
    } else probe.visible = false;
    const [flagAU, flagAV] = flagUV.A;
    ruler.position.set(uvToX(flagAU) + 0.5, heightToY(islandHeight(flagAU, flagAV), hs, morph.hk), uvToZ(flagAV) + 0.5);
    ruler.scale.set(1, Math.max(0.001, (heightToY(1100, hs, morph.hk) - heightToY(0, hs, morph.hk))), 1);
    ruler.visible = view.key === 'alt' && morph.map < 0.6;

    renderer.render(scene, camera);

    // 标注
    const fs = clamp(Math.min(vw, vh) * 0.022, 12, 22);
    ctx.layer.style.setProperty('--fs', `${fs.toFixed(2)}px`);
    const center = project(0, 0, 0);
    labels.begin(fs, vw, center ? [center[0], center[1], Math.max(40, vh * 0.3)] : undefined);
    for (const key of ['A', 'B'] as const) {
      const [u, v] = flagUV[key];
      const h = islandHeight(u, v);
      const at = project(uvToX(u), heightToY(h, hs, morph.hk) + 0.55, uvToZ(v));
      if (at && morph.map < 0.6) {
        tag(`flag-${key}`, `${key} ${Math.round(h)} 米`, at[0], at[1] - fs * 1.4, {
          dot: key === 'A' ? '#b23a38' : '#2b67a3',
          size: 0.9,
        });
      }
    }
    if (probeUV) {
      const h = islandHeight(probeUV[0], probeUV[1]);
      const at = project(uvToX(probeUV[0]), heightToY(h, hs, morph.hk) + 0.7, uvToZ(probeUV[1]));
      if (at && morph.map < 0.6) tag('probe', `海拔 ${Math.round(h)} 米`, at[0], at[1] - fs * 1.4, { dot: '#b23a38', size: 0.9 });
    }
    if (view.key === 'part') {
      for (const part of PARTS) {
        const h = islandHeight(part.uv[0], part.uv[1]);
        const at = project(uvToX(part.uv[0]), heightToY(h, hs, morph.hk) + 0.15, uvToZ(part.uv[1]));
        if (!at) continue;
        const active = view.part === part.key;
        dotAt(`part-${part.key}`, at[0], at[1], 1);
        tag(`part-t-${part.key}`, part.name, at[0], at[1] - fs * 1.5, { key: part.color, size: active ? 1.05 : 0.9, op: active ? 1 : 0.85 });
      }
    } else {
      for (const [key, name, uv] of [
        ['peak', '主峰', [ISLAND_PEAK.u, ISLAND_PEAK.v]],
        ['peak2', '东峰', [ISLAND_PEAK2.u, ISLAND_PEAK2.v]],
      ] as const) {
        const h = islandHeight(uv[0], uv[1]);
        const at = project(uvToX(uv[0]), heightToY(h, hs, morph.hk) + 0.12, uvToZ(uv[1]));
        if (at && view.key === 'alt' && morph.map < 0.6) {
          note(`pk-${key}`, at[0], at[1], at[0] + fs * 3, at[1] - fs * 2.2, `${name} ${Math.round(h)} 米`, { key: '#3d2c12', size: 0.86 });
        }
      }
    }
    if (view.key === 'alt') {
      const at = project(uvToX(ISLAND_VILLAGE.u), heightToY(islandHeight(ISLAND_VILLAGE.u, ISLAND_VILLAGE.v), hs, morph.hk) + 0.2, uvToZ(ISLAND_VILLAGE.v));
      if (at && morph.map < 0.6) hand('village', '渔村', at[0], at[1] - fs * 1.2, { size: 0.85, color: '#3d2c12', weight: 700 });
      const light = project(uvToX(ISLAND_LIGHT.u), heightToY(islandHeight(ISLAND_LIGHT.u, ISLAND_LIGHT.v), hs, morph.hk) + 0.75, uvToZ(ISLAND_LIGHT.v));
      if (light && morph.map < 0.6) hand('light', '灯塔', light[0], light[1] - fs * 0.9, { size: 0.82, color: '#3d2c12', weight: 700 });
    }
    labels.end();
    void sun;
    void terrain;
    void nearRiver;
    void islandSlope;
    void xToU;
    void zToV;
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
      abort.abort();
      rig.dispose();
      canvas.remove();
      canvas.classList.remove('over-globe', 'grabbing', 'panning');
      ctx.bookStage.classList.remove('lifted');
      // 清理残留的标注 DOM / SVG 节点，避免下次挂载重复堆积
      ctx.layer.replaceChildren();
      ctx.svg.replaceChildren();
      engine.setPaused2d(false);
    },
  };
}

const contourScene: Scene3DModule<BaseLab3DState> = {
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

export default contourScene;
