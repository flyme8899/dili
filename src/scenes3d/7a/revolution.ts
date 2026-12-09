/**
 * `/revolution` 绕着太阳走一年（Pattern B · 基于 `createWorldSceneModule`）。
 *
 * - 复用 `room3d` 书房书桌；书桌中央一只发光灯泡当太阳（点光源 + 光晕 + 投影）；
 * - 黄道椭圆轨道环 + 保持 23.5° 指向北极星不变的公转地球仪（只平移不旋转，地轴方向恒定）；
 * - 四季节气节点标记（春分 / 夏至 / 秋分 / 冬至）+ 太阳直射光线与直射点纬度读数；
 * - 五带着色（热带 / 温带 / 寒带）与 `probeLat` 纬线圈的昼弧 / 夜弧高亮；
 * - `dayOfYear` → 公转轨道角与直射点纬度，`seasonPreset` 预设，`play` 自动公转，可拖地球沿轨道走。
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DDefinition } from '@/contracts/scene3d';
import { createWorldSceneModule, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { buildGlobeRig, buildRoom, clamp, lerp } from '@/components/three/room3d';
import { canvasAspect, createEarthTexture, DEG, lonLatToVec3 } from '@/components/three/globeUtils';

const V3 = THREE.Vector3;

const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
const str = (value: unknown, fallback: string): string => (typeof value === 'string' && value ? value : fallback);
const isDark = (): boolean => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

const TILT = 23.5;
const Y0 = -1.724;
const RIG_SCALE = 0.42;
const SUN = new V3(0.3, Y0 * (1 - RIG_SCALE), 1.0);
const ORBIT_RX = 2.5;
const ORBIT_RZ = 1.8;
const EARTH_R = RIG_SCALE;

interface TermDef {
  key: string;
  name: string;
  day: number;
  date: string;
}
const TERMS: readonly TermDef[] = [
  { key: 'summer', name: '夏至', day: 172, date: '6 月 22 日前后' },
  { key: 'autumn', name: '秋分', day: 266, date: '9 月 23 日前后' },
  { key: 'winter', name: '冬至', day: 355, date: '12 月 22 日前后' },
  { key: 'spring', name: '春分', day: 80, date: '3 月 21 日前后' },
];
const PRESET_DAY: Record<string, number> = { spring: 80, summer: 172, autumn: 266, winter: 355 };

/** mountScene 时即捕获的 engine 桥（不再依赖先点一下 pick 才能回写 2D） */
let engineRef: LabEngine3DBridge<BaseLab3DState> | null = null;

const EARTH_VS = `
  varying vec2 vUv; varying vec3 vWN; varying vec3 vWP; varying vec3 vLN;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWP = wp.xyz;
    vWN = normalize(mat3(modelMatrix) * normal);
    vLN = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const EARTH_FS = `
  uniform sampler2D uMap; uniform vec3 uSun; uniform float uTerm, uAmb, uLights, uDim, uZones, uProbe, uProbeOn;
  varying vec2 vUv; varying vec3 vWN; varying vec3 vWP; varying vec3 vLN;
  void main() {
    vec3 n = normalize(vWN);
    vec3 l = normalize(uSun - vWP);
    float d = dot(n, l);
    float day = smoothstep(-0.08, 0.12, d);
    vec4 tex = texture2D(uMap, vUv);
    vec3 c = pow(max(tex.rgb, 0.0), vec3(1.0 / 2.2));
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(lum), c, 1.32);
    c = (c - 0.5) * 1.06 + 0.5;
    vec3 base = pow(clamp(c, 0.0, 1.0), vec3(2.2));
    // 五带
    float lat = asin(clamp(vLN.y, -1.0, 1.0)) * 57.29578;
    float a = abs(lat);
    vec3 zone = a < 23.5 ? vec3(0.82, 0.4, 0.08) : (a < 66.5 ? vec3(0.2, 0.5, 0.28) : vec3(0.2, 0.4, 0.62));
    base = mix(base, zone, uZones * 0.52);
    vec3 col = base * (uAmb + 1.08 * day);
    float band = 1.0 - smoothstep(0.0, 0.07, abs(d));
    col = mix(col, vec3(1.0, 0.52, 0.18), band * uTerm * 0.75);
    float isLand = smoothstep(-0.02, 0.06, tex.r - tex.b);
    vec2 cell = floor(vUv * vec2(900.0, 450.0));
    float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    col += vec3(1.0, 0.8, 0.42) * step(0.962, h) * isLand * (1.0 - day) * uLights;
    // 探针纬线高亮
    col += vec3(1.0, 0.88, 0.3) * (1.0 - smoothstep(0.0, 1.4, abs(lat - uProbe))) * 0.6 * uProbeOn;
    gl_FragColor = vec4(col * uDim, 1.0);
    #include <colorspace_fragment>
  }
`;

function glowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,248,220,1)');
  g.addColorStop(0.22, 'rgba(255,214,130,.6)');
  g.addColorStop(0.6, 'rgba(255,170,70,.16)');
  g.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

type ViewKey = 'desk' | 'ecliptic' | 'sunview' | 'polar';
const normalizeView = (key: string): ViewKey => {
  switch (key) {
    case 'ecliptic':
    case 'top':
    case 'north':
    case 'south':
      return 'ecliptic';
    case 'sunview':
    case 'section':
      return 'sunview';
    case 'polar':
      return 'polar';
    default:
      return 'desk';
  }
};

async function buildWorld(host: WorldHostContext): Promise<World3DDefinition<BaseLab3DState>> {
  const { renderer } = host;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.12;
  const envRT = { texture: host.envTexture } as THREE.WebGLRenderTarget;
  buildRoom(renderer, scene);

  const hemi = new THREE.HemisphereLight(0xe4ecf6, 0x2a1c10, 0.3);
  scene.add(hemi);
  const fill = new THREE.DirectionalLight(0xc8d6ea, 0.24);
  fill.position.set(-5, 6, 7);
  scene.add(fill);

  // ── 太阳灯泡 ──
  const sunG = new THREE.Group();
  scene.add(sunG);
  const brass = new THREE.MeshStandardMaterial({
    color: '#c89a4a',
    metalness: 1,
    roughness: 0.34,
    envMap: host.envTexture,
    envMapIntensity: 1.2,
  });
  const sunBase = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.07, 36), brass);
  sunBase.position.set(SUN.x, Y0 + 0.035, SUN.z);
  sunBase.castShadow = true;
  sunG.add(sunBase);
  const stemTop = SUN.y - 0.38;
  const stemBottom = Y0 + 0.07;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, stemTop - stemBottom, 16), brass);
  stem.position.set(SUN.x, (stemTop + stemBottom) / 2, SUN.z);
  sunG.add(stem);
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.16, 24), brass);
  socket.position.set(SUN.x, SUN.y - 0.3, SUN.z);
  sunG.add(socket);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 40, 28),
    new THREE.MeshBasicMaterial({ color: '#fff4d6', toneMapped: false }),
  );
  bulb.position.copy(SUN);
  sunG.add(bulb);
  const sunGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.95,
    }),
  );
  sunGlow.position.copy(SUN);
  sunGlow.scale.setScalar(1.9);
  sunG.add(sunGlow);
  const sunLight = new THREE.PointLight(0xffe2b0, 30, 0, 1.4);
  sunLight.position.copy(SUN);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.bias = -0.004;
  sunLight.shadow.camera.near = 0.2;
  sunLight.shadow.camera.far = 20;
  sunLight.shadow.camera.updateProjectionMatrix();
  sunG.add(sunLight);

  // ── 黄道椭圆轨道环 + 节气节点 ──
  const orbitPts: number[] = [];
  for (let i = 0; i < 240; i += 1) {
    const a = (i / 240) * Math.PI * 2;
    orbitPts.push(SUN.x - Math.cos(a) * ORBIT_RX, SUN.y, SUN.z + Math.sin(a) * ORBIT_RZ);
  }
  const orbitRing = new THREE.LineLoop(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(orbitPts, 3)),
    new THREE.LineBasicMaterial({ color: 0xc9771a, transparent: true, opacity: 0.75, toneMapped: false }),
  );
  scene.add(orbitRing);

  const termMarkers = TERMS.map((term) => {
    const phi = (2 * Math.PI * (term.day - 172)) / 365;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 18, 12),
      new THREE.MeshBasicMaterial({ color: '#b23a38', toneMapped: false }),
    );
    mesh.position.set(SUN.x - Math.cos(phi) * ORBIT_RX, SUN.y, SUN.z + Math.sin(phi) * ORBIT_RZ);
    scene.add(mesh);
    return { term, mesh, phi };
  });

  // ── 公转地球仪（只平移，地轴方向恒定） ──
  const holder = new THREE.Group();
  holder.scale.setScalar(RIG_SCALE);
  holder.position.set(SUN.x - ORBIT_RX, Y0, SUN.z);
  scene.add(holder);
  const rig = buildGlobeRig(renderer, envRT, scene);
  holder.add(rig.rig);
  rig.rig.position.set(0, -Y0, 0);
  const { spinG, tiltG } = rig;
  rig.ring.castShadow = true;
  rig.stand.castShadow = true;

  const earth = createEarthTexture(renderer, { width: 2048, height: 1024 });
  const earthU = {
    uMap: { value: earth.texture },
    uSun: { value: SUN.clone() },
    uTerm: { value: 1 },
    uAmb: { value: 0.08 },
    uLights: { value: 0.8 },
    uDim: { value: 1 },
    uZones: { value: 0 },
    uProbe: { value: 40 },
    uProbeOn: { value: 0 },
  };
  const earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 96, 72),
    new THREE.ShaderMaterial({ uniforms: earthU, vertexShader: EARTH_VS, fragmentShader: EARTH_FS }),
  );
  earthMesh.castShadow = true;
  spinG.add(earthMesh);

  // 地轴指向北极星
  const axisArrow = new THREE.Group();
  {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.7, 10),
      new THREE.MeshBasicMaterial({ color: '#b23a38', toneMapped: false }),
    );
    shaft.position.y = 1.45;
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.04, 0.12, 14),
      new THREE.MeshBasicMaterial({ color: '#b23a38', toneMapped: false }),
    );
    tip.position.y = 1.85;
    axisArrow.add(shaft, tip);
  }
  tiltG.add(axisArrow);

  // 晨昏线
  const termPts: number[] = [];
  for (let i = 0; i < 120; i += 1) {
    const a = (i / 120) * Math.PI * 2;
    termPts.push(Math.cos(a), Math.sin(a), 0);
  }
  const terminator = new THREE.LineLoop(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(termPts, 3)),
    new THREE.LineBasicMaterial({ color: 0xffb056, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
  );
  terminator.scale.setScalar(1.008);
  scene.add(terminator);

  // 太阳直射光线 + 直射点
  const rayGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
  const directRay = new THREE.Line(
    rayGeo,
    new THREE.LineBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.95, toneMapped: false, depthWrite: false }),
  );
  directRay.frustumCulled = false;
  scene.add(directRay);
  const subsolarDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 16, 12),
    new THREE.MeshBasicMaterial({ color: '#ffd34d', toneMapped: false }),
  );
  scene.add(subsolarDot);

  // 探针纬线圈（昼弧 / 夜弧）
  const PROBE_SEG = 96;
  const probeGeo = new THREE.BufferGeometry();
  probeGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((PROBE_SEG + 1) * 3), 3));
  probeGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array((PROBE_SEG + 1) * 3), 3));
  const probeLine = new THREE.Line(
    probeGeo,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.98, toneMapped: false, depthWrite: false }),
  );
  probeLine.frustumCulled = false;
  tiltG.add(probeLine);

  // ── 拖拽：沿轨道拨动地球 ──
  const proxyCamera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
  const camPos = new V3(0, 2, 9);
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let dragging = false;
  let dragId = -1;
  let lastX = 0;
  let dayOffset = 0;
  let dragBound = false;
  let unbind: (() => void) | null = null;
  let pendingPatch = false;
  let patchDay = 0;

  const hitsGlobe = (event: PointerEvent): boolean => {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, 1 - ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2);
    raycaster.setFromCamera(ndc, proxyCamera);
    return raycaster.intersectObject(earthMesh, false).length > 0;
  };

  const bindDrag = (): void => {
    const canvas = renderer.domElement;
    const onDown = (event: PointerEvent): void => {
      if (dragging || !hitsGlobe(event)) return;
      dragging = true;
      dragId = event.pointerId;
      lastX = event.clientX;
      event.stopImmediatePropagation();
    };
    const onMove = (event: PointerEvent): void => {
      if (!dragging || event.pointerId !== dragId) return;
      event.stopImmediatePropagation();
      dayOffset += (event.clientX - lastX) * 0.35;
      lastX = event.clientX;
    };
    const onUp = (event: PointerEvent): void => {
      if (!dragging || event.pointerId !== dragId) return;
      dragging = false;
      event.stopImmediatePropagation();
      patchDay = currentDay(stateRef);
      pendingPatch = true;
    };
    canvas.addEventListener('pointerdown', onDown, { capture: true });
    canvas.addEventListener('pointermove', onMove, { capture: true });
    canvas.addEventListener('pointerup', onUp, { capture: true });
    canvas.addEventListener('pointercancel', onUp, { capture: true });
    unbind = () => {
      canvas.removeEventListener('pointerdown', onDown, { capture: true });
      canvas.removeEventListener('pointermove', onMove, { capture: true });
      canvas.removeEventListener('pointerup', onUp, { capture: true });
      canvas.removeEventListener('pointercancel', onUp, { capture: true });
    };
  };

  let stateRef: BaseLab3DState = { step: 0, full: true, closing: false, panel: true, teachVisible: false, view: 'desk', freeCam: false, viewSeq: 0, resetSeq: 0, legend: [] };

  const earthPos = new V3();
  const sunDir = new V3();
  const scratch = new V3();
  const worldNormalTmp = new V3();
  /** 平滑后的基准日（环形跟随 2D 状态，避免与 2D 自动公转的 55ms 步进叠加成双倍速） */
  let smoothBase = Number.NaN;
  /** 跟随视角（sunview / polar）的相机锚点：整体平移相机与目标，不改 az/el/dist */
  const followAnchor = new V3();
  const followRel = new V3();
  let followOn = false;
  let followAt = 0;
  let followReady = false;
  const dayColor = new THREE.Color('#ffd34d');
  const nightColor = new THREE.Color('#3b5f9c');
  let dayLength = 12;

  const dayToPhi = (day: number): number => (2 * Math.PI * (day - 172)) / 365;
  const baseDay = (state: BaseLab3DState): number => {
    const preset = str(state.seasonPreset, '');
    return num(state.dayOfYear, PRESET_DAY[preset] ?? 172);
  };
  const currentDay = (state: BaseLab3DState): number => {
    const base = Number.isFinite(smoothBase) ? smoothBase : baseDay(state);
    return (((base + dayOffset) % 365) + 365) % 365;
  };

  const world: ThemedWorld3DDefinition<BaseLab3DState> = {
    scene,
    exposure: 1.02,
    style: { bgTop: '#d6ccba', bgBottom: '#f1e8d8' },
    theme: { dark: { bgTop: '#1b1713', bgBottom: '#2a231b', exposure: 0.92, envIntensity: 0.1 } },
    cam: { fov: 30, near: 0.1, far: 80, dist: [1.1, 16], el: [-6, 86], az: [-180, 180] },
    clampCam(position, target) {
      // 跟随视角（sunview / polar）：把相机与目标整体锚到地球，保留用户当前的 az/el/dist。
      // 这样 poseKey 不必混入连续的天数（否则拖日期滑块 / 自动公转会把相机拽回预设机位）。
      const view = normalizeView(str(stateRef.view, 'desk'));
      if (followReady && (view === 'sunview' || view === 'polar')) {
        const now = performance.now();
        const dtF = Math.min(0.1, Math.max(0, (now - followAt) / 1000));
        followAt = now;
        if (!followOn) {
          followOn = true;
          followAnchor.copy(target);
        }
        followRel.copy(position).sub(target);
        followAnchor.lerp(earthPos, 1 - Math.exp(-dtF / 0.22));
        target.copy(followAnchor);
        position.copy(followAnchor).add(followRel);
      } else {
        followOn = false;
      }
      camPos.copy(position);
      const canvas = renderer.domElement;
      proxyCamera.fov = 30;
      proxyCamera.aspect = canvasAspect(canvas);
      proxyCamera.position.copy(position);
      proxyCamera.lookAt(target);
      proxyCamera.updateProjectionMatrix();
      proxyCamera.updateMatrixWorld();
    },
    poseKey(state) {
      const view = normalizeView(str(state.view, 'desk'));
      return `revolution|${view}`;
    },
    pose(state, viewKey) {
      const view = normalizeView(viewKey);
      const phi = dayToPhi(currentDay(state));
      const target = new V3();
      if (view === 'sunview') {
        target.set(SUN.x - Math.cos(phi) * ORBIT_RX, SUN.y, SUN.z + Math.sin(phi) * ORBIT_RZ);
        const dx = SUN.x - target.x;
        const dz = SUN.z - target.z;
        return { target, az: (Math.atan2(dx, dz) / DEG) + 14, el: 12, dist: 1.7 };
      }
      if (view === 'polar') {
        target.set(SUN.x - Math.cos(phi) * ORBIT_RX, SUN.y, SUN.z + Math.sin(phi) * ORBIT_RZ);
        return { target, az: 90, el: 66.5, dist: 2.2 };
      }
      if (view === 'ecliptic') return { target: target.copy(SUN), az: 0, el: 84, dist: 11.4 };
      return { target: target.set(SUN.x - 0.15, SUN.y - 0.2, SUN.z), az: -24, el: 22, dist: 11.6 };
    },
    update(state, dt, elapsed) {
      stateRef = state;
      if (!dragBound) {
        dragBound = true;
        bindDrag();
      }
      const dark = isDark();
      const step = state.step;
      // 2D 页在 play 时每 55ms 推进 dayOfYear；3D 只做环形平滑跟随，不再自行累加（否则双倍速）
      const targetBase = baseDay(state);
      if (!Number.isFinite(smoothBase)) smoothBase = targetBase;
      const baseDelta = (((targetBase - smoothBase) % 365) + 547.5) % 365 - 182.5;
      smoothBase += baseDelta * Math.min(1, dt * 14);
      if (Math.abs(baseDelta) < 1e-3) smoothBase = targetBase;
      if (pendingPatch) {
        pendingPatch = false;
        engineRef?.patchState?.({ dayOfYear: patchDay, seasonPreset: '' });
        smoothBase = patchDay;
        dayOffset = 0;
      }
      const day = currentDay(state);
      const phi = dayToPhi(day);

      // 公转位置（只平移 → 地轴指向不变）
      earthPos.set(SUN.x - Math.cos(phi) * ORBIT_RX, SUN.y, SUN.z + Math.sin(phi) * ORBIT_RZ);
      holder.position.set(earthPos.x, Y0, earthPos.z);
      followReady = true;
      spinG.rotation.y += dt * 0.6;
      sunDir.copy(SUN).sub(earthPos).normalize();
      holder.updateWorldMatrix(true, true);

      // 直射点纬度
      const decl = Math.asin(Math.sin(TILT * DEG) * Math.cos(phi)) / DEG;
      const showRay = bool(state.showRay, step >= 1);
      const showZones = bool(state.showZones, step >= 2);
      const probeLat = clamp(num(state.probeLat, 40), -90, 90);
      const probeOn = typeof state.probeLat === 'number' || step >= 2;

      // 着色器
      earthU.uSun.value.copy(SUN);
      earthU.uDim.value = dark ? 0.94 : 1;
      earthU.uZones.value = lerp(earthU.uZones.value, showZones ? 1 : 0, 0.12);
      earthU.uProbe.value = probeLat;
      earthU.uProbeOn.value = lerp(earthU.uProbeOn.value, probeOn ? 1 : 0, 0.15);
      hemi.intensity = dark ? 0.22 : 0.3;
      sunLight.intensity = dark ? 26 : 30;
      sunGlow.material.opacity = dark ? 0.85 : 0.95;

      // 晨昏线 + 直射光线
      terminator.visible = showRay || probeOn;
      terminator.position.copy(earthPos);
      terminator.scale.setScalar(EARTH_R * 1.008);
      terminator.quaternion.setFromUnitVectors(new V3(0, 0, 1), sunDir);
      directRay.visible = showRay;
      subsolarDot.visible = showRay;
      if (showRay) {
        const attr = rayGeo.attributes.position as THREE.BufferAttribute;
        const hit = scratch.copy(earthPos).addScaledVector(sunDir, EARTH_R * 1.02);
        attr.setXYZ(0, SUN.x, SUN.y, SUN.z);
        attr.setXYZ(1, hit.x, hit.y, hit.z);
        attr.needsUpdate = true;
        subsolarDot.position.copy(hit);
      }

      // 探针纬线圈：昼弧 / 夜弧
      probeLine.visible = probeOn;
      if (probeOn) {
        const pos = probeGeo.attributes.position as THREE.BufferAttribute;
        const col = probeGeo.attributes.color as THREE.BufferAttribute;
        let dayCount = 0;
        for (let i = 0; i <= PROBE_SEG; i += 1) {
          const lon = -180 + (i / PROBE_SEG) * 360;
          const p = lonLatToVec3(lon, probeLat, scratch, 1.03);
          pos.setXYZ(i, p.x, p.y, p.z);
          const worldNormal = worldNormalTmp.copy(scratch).applyMatrix4(tiltG.matrixWorld).sub(earthPos).normalize();
          const isDay = worldNormal.dot(sunDir) > 0;
          if (isDay) dayCount += 1;
          const c = isDay ? dayColor : nightColor;
          col.setXYZ(i, c.r, c.g, c.b);
        }
        pos.needsUpdate = true;
        col.needsUpdate = true;
        dayLength = (dayCount / PROBE_SEG) * 24;
      }

      // 节气节点高亮
      termMarkers.forEach((item) => {
        const near = Math.abs((((day - item.term.day + 182.5) % 365) + 365) % 365 - 182.5) < 6;
        item.mesh.scale.setScalar(near ? 1.7 : 1);
        (item.mesh.material as THREE.MeshBasicMaterial).color.set(near ? '#ffcf4a' : '#b23a38');
      });
      void elapsed;
      void decl;
    },
    labels(helper, state, alpha) {
      const day = currentDay(state);
      const phi = dayToPhi(day);
      const decl = Math.asin(Math.sin(TILT * DEG) * Math.cos(phi)) / DEG;
      const probeLat = clamp(num(state.probeLat, 40), -90, 90);
      const probeOn = typeof state.probeLat === 'number' || state.step >= 2;

      const sunAt = helper.scr(scratch.copy(SUN).setY(SUN.y + 0.52));
      if (sunAt) helper.tag('sun', '太阳（灯泡）', sunAt.x, sunAt.y, { dot: '#f2a93b', op: alpha, size: 0.9 });

      termMarkers.forEach((item, index) => {
        const at = helper.scr(scratch.copy(item.mesh.position).setY(item.mesh.position.y - 0.02));
        if (!at) return;
        helper.tag(`term${index}`, `${item.term.name} · ${item.term.date}`, at.x, at.y + helper.fs * 1.4, {
          dot: '#b23a38',
          op: alpha * 0.92,
          size: 0.8,
        });
      });

      const axisAt = helper.scr(
        scratch.set(0, 1.95, 0).applyMatrix4(tiltG.matrixWorld),
      );
      if (axisAt) helper.hand('axis', '地轴 → 北极星', axisAt.x, axisAt.y - helper.fs * 0.6, { color: '#b23a38', size: 0.84, op: alpha });

      if (bool(state.showRay, state.step >= 1)) {
        const hit = helper.scr(scratch.copy(earthPos).addScaledVector(sunDir, EARTH_R * 1.05));
        if (hit) {
          helper.note(
            'decl',
            hit.x,
            hit.y,
            clamp(hit.x + helper.VW * 0.14, 40, helper.VW - 40),
            clamp(hit.y - helper.VH * 0.1, 40, helper.VH - 40),
            `太阳直射 ${Math.abs(decl) < 0.5 ? '赤道' : `${Math.abs(decl).toFixed(1)}°${decl > 0 ? 'N' : 'S'}`}`,
            { key: '#c9771a', op: alpha },
          );
        }
      }

      if (probeOn) {
        const p = helper.scr(scratch.copy(earthPos).setY(earthPos.y - EARTH_R * 1.5));
        if (p) {
          helper.tag(
            'probe',
            `${probeLat.toFixed(0)}°${probeLat >= 0 ? 'N' : 'S'} 昼长约 ${dayLength.toFixed(1)} 小时`,
            p.x,
            p.y,
            { dot: '#ffd34d', op: alpha, size: 0.82 },
          );
        }
      }

      helper.hand(
        'day',
        `第 ${Math.round(day) + 1} 天 · ${Math.abs(decl) < 0.5 ? '直射赤道' : `直射 ${Math.abs(decl).toFixed(1)}°${decl > 0 ? 'N' : 'S'}`}`,
        helper.VW * 0.5,
        helper.VH - helper.fs * 9.5,
        { color: '#2f261e', size: 0.84, op: alpha * 0.9 },
      );
    },
    pick(raycasterIn, _state, engine) {
      // 兼容旧路径：点击时同样刷新 engine 桥引用
      engineRef = engine;
      void raycasterIn;
    },
    hover(raycasterIn) {
      return raycasterIn.intersectObject(earthMesh, false).length > 0;
    },
    dispose() {
      unbind?.();
      unbind = null;
      earth.texture.dispose();
    },
  };
  return world;
}

const baseScene = createWorldSceneModule<BaseLab3DState>(buildWorld);

const revolutionScene: Scene3DModule<BaseLab3DState> = {
  prepareStage: (options) => baseScene.prepareStage(options),
  async mountScene(ctx) {
    // 挂载即捕获 engine：拖地球结束后的日期回写不再依赖「先点一下 pick」
    engineRef = ctx.engine;
    const handle = await baseScene.mountScene(ctx);
    return {
      open: () => handle.open(),
      close: (done) => handle.close(done),
      destroy: () => {
        if (engineRef === ctx.engine) engineRef = null;
        handle.destroy();
      },
    };
  },
};

export default revolutionScene;
