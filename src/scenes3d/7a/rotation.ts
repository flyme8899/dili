/**
 * `/rotation` 此刻，世界几点了？（Pattern B · 基于 `createWorldSceneModule`）
 *
 * - 复用 `room3d` 的书房书桌 + 23.5° 黄铜木座地球仪支架，桌面一盏黄铜复古台灯当太阳
 *   （点光源 + 暖光晕 + 投影）；
 * - 地球着色器按「太阳方向」精准计算昼夜半球：晨昏线暖色散射带、夜半球城市灯火；
 * - 5 座城市发光针 + 立体表盘（时针/分针随区时转动）与「白天 / 夜晚」实时状态；
 * - `hourUtc` → 地球自转角（太阳直射经度 = (12 - hour) × 15°），支持拖地球 / 拖台灯拨动时间；
 * - 步骤 3 叠加赤道 24 小时刻度环（经度每差 15°，时间差 1 小时）。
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
const isDark = (): boolean => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

interface CityDef {
  name: string;
  lat: number;
  lon: number;
  /** 区时偏移（小时，不计夏令时） */
  zone: number;
}

const CITIES: readonly CityDef[] = [
  { name: '北京', lat: 39.9, lon: 116.4, zone: 8 },
  { name: '东京', lat: 35.7, lon: 139.7, zone: 9 },
  { name: '伦敦', lat: 51.5, lon: -0.1, zone: 0 },
  { name: '纽约', lat: 40.7, lon: -74, zone: -5 },
  { name: '悉尼', lat: -33.9, lon: 151.2, zone: 10 },
];

/** mountScene 时即捕获的 engine 桥（不再依赖先点一下 pick 才能回写 2D） */
let engineRef: LabEngine3DBridge<BaseLab3DState> | null = null;

const EARTH_VS = `
  varying vec2 vUv; varying vec3 vWN; varying vec3 vWP;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWP = wp.xyz;
    vWN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const EARTH_FS = `
  uniform sampler2D uMap; uniform vec3 uSun; uniform float uTerm, uAmb, uLights, uDim;
  varying vec2 vUv; varying vec3 vWN; varying vec3 vWP;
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
    vec3 col = base * (uAmb + 1.08 * day);
    // 晨昏线：一条暖色散射带
    float band = 1.0 - smoothstep(0.0, 0.07, abs(d));
    col = mix(col, vec3(1.0, 0.52, 0.18), band * uTerm * 0.8);
    // 夜半球城市灯火
    float isLand = smoothstep(-0.02, 0.06, tex.r - tex.b);
    vec2 cell = floor(vUv * vec2(900.0, 450.0));
    float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    float lights = step(0.962, h) * isLand * (1.0 - day);
    col += vec3(1.0, 0.8, 0.42) * lights * uLights;
    gl_FragColor = vec4(col * uDim, 1.0);
    #include <colorspace_fragment>
  }
`;

const GLOW_VS = `
  varying vec3 vVN;
  void main() {
    vVN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GLOW_FS = `
  uniform vec3 uColor; uniform float uAlpha;
  varying vec3 vVN;
  void main() {
    float a = pow(1.0 - clamp(vVN.z, 0.0, 1.0), 1.6) * uAlpha;
    gl_FragColor = vec4(uColor * a, a);
    #include <colorspace_fragment>
  }
`;

function glowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,244,214,1)');
  g.addColorStop(0.25, 'rgba(255,206,128,.55)');
  g.addColorStop(0.6, 'rgba(255,160,70,.14)');
  g.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const pad2 = (value: number): string => String(Math.floor(value)).padStart(2, '0');

interface Dial {
  group: THREE.Group;
  hour: THREE.Mesh;
  minute: THREE.Mesh;
  face: THREE.MeshBasicMaterial;
  rim: THREE.MeshBasicMaterial;
  hand: THREE.MeshBasicMaterial;
}

function makeDial(): Dial {
  const group = new THREE.Group();
  const face = new THREE.MeshBasicMaterial({ color: '#fbf6e6', toneMapped: false, transparent: true, opacity: 0.96 });
  const rim = new THREE.MeshBasicMaterial({ color: '#c08a2e', toneMapped: false, transparent: true, opacity: 0.98 });
  const hand = new THREE.MeshBasicMaterial({ color: '#2f261e', toneMapped: false });
  group.add(new THREE.Mesh(new THREE.CircleGeometry(0.1, 32), face));
  const rimMesh = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.118, 32), rim);
  rimMesh.position.z = 0.001;
  group.add(rimMesh);
  const tickGeo = new THREE.BoxGeometry(0.006, 0.018, 0.002);
  for (let i = 0; i < 12; i += 1) {
    const tick = new THREE.Mesh(tickGeo, hand);
    const a = (i / 12) * Math.PI * 2;
    tick.position.set(Math.sin(a) * 0.082, Math.cos(a) * 0.082, 0.002);
    tick.rotation.z = -a;
    group.add(tick);
  }
  const hourGeo = new THREE.BoxGeometry(0.013, 0.05, 0.003);
  hourGeo.translate(0, 0.022, 0.004);
  const hour = new THREE.Mesh(hourGeo, hand);
  const minuteGeo = new THREE.BoxGeometry(0.008, 0.078, 0.003);
  minuteGeo.translate(0, 0.034, 0.006);
  const minute = new THREE.Mesh(minuteGeo, hand);
  group.add(hour, minute);
  group.scale.setScalar(1.15);
  return { group, hour, minute, face, rim, hand };
}

async function buildWorld(host: WorldHostContext): Promise<World3DDefinition<BaseLab3DState>> {
  const { renderer } = host;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.1;
  const envRT = { texture: host.envTexture } as THREE.WebGLRenderTarget;
  buildRoom(renderer, scene);
  const rig = buildGlobeRig(renderer, envRT, scene);
  const { spinG, tiltG } = rig;
  rig.ring.castShadow = true;
  rig.stand.castShadow = true;

  // ── 影棚：暗调 + 台灯当太阳 ──
  const hemi = new THREE.HemisphereLight(0xdfe8f5, 0x2a1c10, 0.26);
  scene.add(hemi);
  const fill = new THREE.DirectionalLight(0xbfd0e8, 0.2);
  fill.position.set(-4, 5, 6);
  scene.add(fill);

  // ── 黄铜复古台灯 ──
  const lampG = new THREE.Group();
  scene.add(lampG);
  const brass = new THREE.MeshStandardMaterial({
    color: '#c89a4a',
    metalness: 1,
    roughness: 0.32,
    envMap: host.envTexture,
    envMapIntensity: 1.25,
  });
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#3a2a1a', metalness: 0.7, roughness: 0.45 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.08, 40), brass);
  base.position.set(3.3, -1.684, 0.5);
  base.castShadow = true;
  lampG.add(base);
  const armBetween = (from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material): void => {
    const delta = new V3().subVectors(to, from);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 16), material);
    mesh.position.copy(from).addScaledVector(delta, 0.5);
    mesh.quaternion.setFromUnitVectors(new V3(0, 1, 0), delta.clone().normalize());
    mesh.castShadow = true;
    lampG.add(mesh);
  };
  const elbow = new V3(3.5, 0.42, 0.52);
  const bulbPos = new V3(2.72, 0.36, 0.2);
  const head = bulbPos.clone().addScaledVector(new V3().subVectors(bulbPos, new V3(3.02, 0.62, 0.32)).normalize(), -0.22);
  armBetween(new V3(3.3, -1.64, 0.5), elbow, 0.035, brass);
  armBetween(elbow, head, 0.03, brass);
  const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 14), darkMetal);
  knuckle.position.copy(elbow);
  lampG.add(knuckle);
  const shadeProfile = [
    [0.05, 0.3],
    [0.1, 0.26],
    [0.24, 0.06],
    [0.3, 0],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const shade = new THREE.Mesh(new THREE.LatheGeometry(shadeProfile, 40), brass);
  shade.material = brass.clone();
  (shade.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  const shadeDir = new V3().subVectors(bulbPos, head).normalize();
  shade.position.copy(bulbPos).addScaledVector(shadeDir, 0.08);
  shade.quaternion.setFromUnitVectors(new V3(0, -1, 0), shadeDir);
  shade.castShadow = true;
  lampG.add(shade);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 24, 16),
    new THREE.MeshBasicMaterial({ color: '#fff3d2', toneMapped: false }),
  );
  bulb.position.copy(bulbPos);
  lampG.add(bulb);
  const lampGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.9,
    }),
  );
  lampGlow.position.copy(bulbPos);
  lampGlow.scale.setScalar(1.7);
  lampG.add(lampGlow);
  const sunLight = new THREE.PointLight(0xffdca8, 34, 0, 1.5);
  sunLight.position.copy(bulbPos);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.bias = -0.004;
  sunLight.shadow.camera.near = 0.3;
  sunLight.shadow.camera.far = 24;
  sunLight.shadow.camera.updateProjectionMatrix();
  lampG.add(sunLight);

  // ── 地球 ──
  const earth = createEarthTexture(renderer, { width: 2048, height: 1024 });
  const earthU = {
    uMap: { value: earth.texture },
    uSun: { value: bulbPos.clone() },
    uTerm: { value: 1 },
    uAmb: { value: 0.07 },
    uLights: { value: 0.9 },
    uDim: { value: 1 },
  };
  const earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 128, 96),
    new THREE.ShaderMaterial({ uniforms: earthU, vertexShader: EARTH_VS, fragmentShader: EARTH_FS }),
  );
  earthMesh.castShadow = true;
  spinG.add(earthMesh);

  // 晨昏线（大圆，垂直于太阳方向）
  const termPts: number[] = [];
  for (let i = 0; i < 180; i += 1) {
    const a = (i / 180) * Math.PI * 2;
    termPts.push(Math.cos(a), Math.sin(a), 0);
  }
  const terminator = new THREE.LineLoop(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(termPts, 3)),
    new THREE.LineBasicMaterial({ color: 0xffb056, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }),
  );
  terminator.scale.setScalar(1.006);
  terminator.quaternion.setFromUnitVectors(new V3(0, 0, 1), bulbPos.clone().normalize());
  scene.add(terminator);

  // 赤道 24 小时刻度环（步骤 3）
  const hourRing = new THREE.Group();
  spinG.add(hourRing);
  {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.03, 0.004, 6, 120),
      new THREE.MeshBasicMaterial({ color: '#b23a38', transparent: true, opacity: 0.75, toneMapped: false }),
    );
    ring.rotation.x = Math.PI / 2;
    hourRing.add(ring);
    const tickGeo = new THREE.BoxGeometry(0.006, 0.006, 0.05);
    for (let i = 0; i < 24; i += 1) {
      const lon = i * 15 - 180;
      const tick = new THREE.Mesh(tickGeo, new THREE.MeshBasicMaterial({ color: i % 6 === 0 ? '#b23a38' : '#2f261e', toneMapped: false }));
      const p = lonLatToVec3(lon, 0, new V3(), 1.03);
      tick.position.copy(p);
      tick.lookAt(p.clone().multiplyScalar(2));
      hourRing.add(tick);
    }
  }

  // ── 城市发光针 + 立体表盘 ──
  const pinMat = new THREE.MeshStandardMaterial({ color: '#e8e2d2', metalness: 0.8, roughness: 0.3 });
  const headMat = new THREE.MeshBasicMaterial({ color: '#ffcf4a', toneMapped: false });
  const dials: Dial[] = [];
  const pins: THREE.Group[] = [];
  CITIES.forEach((city) => {
    const pin = new THREE.Group();
    pin.position.copy(lonLatToVec3(city.lon, city.lat, new V3(), 1));
    pin.quaternion.setFromUnitVectors(new V3(0, 1, 0), pin.position.clone().normalize());
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.18, 8), pinMat);
    needle.position.y = 0.09;
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.03, 18, 12), headMat);
    headMesh.position.y = 0.19;
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 16, 12),
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color('#ffcf4a') }, uAlpha: { value: 0.7 } },
        vertexShader: GLOW_VS,
        fragmentShader: GLOW_FS,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    halo.position.y = 0.19;
    pin.add(needle, headMesh, halo);
    spinG.add(pin);
    pins.push(pin);
    const dial = makeDial();
    scene.add(dial.group);
    dials.push(dial);
  });

  // ── 拖拽：拨动时间 ──
  const proxyCamera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
  const camPos = new V3(0, 2, 7.6);
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let dragHours = 0;
  let dragging = false;
  let dragId = -1;
  let lastX = 0;
  let localHour = 6;
  let dragBound = false;
  let unbind: (() => void) | null = null;

  const hitsGlobe = (event: PointerEvent): boolean => {
    const canvas = renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    ndc.set(((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, 1 - ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2);
    raycaster.setFromCamera(ndc, proxyCamera);
    if (raycaster.intersectObject(earthMesh, false).length > 0) return true;
    return raycaster.intersectObjects([bulb, shade], false).length > 0;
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
      dragHours += (event.clientX - lastX) * 0.22;
      lastX = event.clientX;
    };
    const onUp = (event: PointerEvent): void => {
      if (!dragging || event.pointerId !== dragId) return;
      dragging = false;
      event.stopImmediatePropagation();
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

  let pendingPatch = false;
  /** 平滑后的 UTC 小时（环形跟随 2D 状态，避免与 2D 自动转动的 100ms 步进叠加成双倍速） */
  let smoothHour = Number.NaN;

  const sunLocal = new V3();
  const invTiltMat = new THREE.Matrix4();
  const scratch = new V3();
  const cityWorld = new V3();
  const normalWorld = new V3();
  const sunDir = bulbPos.clone().normalize();

  const world: ThemedWorld3DDefinition<BaseLab3DState> = {
    scene,
    exposure: 1.02,
    style: { bgTop: '#cfc6b6', bgBottom: '#efe6d6' },
    theme: { dark: { bgTop: '#1c1814', bgBottom: '#2a231b', exposure: 0.92, envIntensity: 0.08 } },
    cam: { fov: 30, near: 0.1, far: 80, dist: [3.2, 14], el: [-6, 78], az: [-180, 180] },
    clampCam(position, target) {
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
      return `rotation|${state.view}`;
    },
    pose(_state, viewKey) {
      const target = new V3(0, 0, 0);
      const wide = new V3(0.85, -0.12, 0);
      switch (viewKey) {
        case 'north':
          return { target, az: 90, el: 66.5, dist: 7.4 };
        case 'south':
          return { target, az: -90, el: 12, dist: 7.4 };
        case 'top':
          return { target, az: 0, el: 78, dist: 8.2 };
        case 'overview':
          return { target: wide, az: -18, el: 24, dist: 10.4 };
        case 'tilt':
          return { target: wide, az: -24, el: 34, dist: 9.2 };
        default:
          return { target: wide, az: -24, el: 15, dist: 8.8 };
      }
    },
    update(state, dt) {
      if (!dragBound) {
        dragBound = true;
        bindDrag();
      }
      const showTerminator = bool(state.showTerminator, true);
      const dark = isDark();
      // 2D 页在 spin 时每 100ms 推进 hourUtc；3D 只做环形平滑跟随，不再自行累加（否则双倍速）
      const targetHour = num(state.hourUtc, 6);
      if (!Number.isFinite(smoothHour)) smoothHour = targetHour;
      const hourDelta = (((targetHour - smoothHour) % 24) + 36) % 24 - 12;
      smoothHour += hourDelta * Math.min(1, dt * 14);
      if (Math.abs(hourDelta) < 1e-4) smoothHour = targetHour;
      localHour = smoothHour;
      if (pendingPatch) {
        pendingPatch = false;
        const total = (((localHour + dragHours) % 24) + 24) % 24;
        engineRef?.patchState?.({ hourUtc: total });
        smoothHour = total;
        dragHours = 0;
      }
      const hour = localHour + dragHours;

      // 太阳直射经度 → 自转角（在 23.5° 倾斜坐标系内计算）
      tiltG.updateWorldMatrix(true, false);
      invTiltMat.copy(tiltG.matrixWorld).invert();
      sunLocal.copy(bulbPos).applyMatrix4(invTiltMat);
      const sunLon = Math.atan2(-sunLocal.z, sunLocal.x) / DEG;
      const subsolarLon = (12 - hour) * 15;
      spinG.rotation.y = (sunLon - subsolarLon) * DEG;

      // 着色器
      earthU.uTerm.value = lerp(earthU.uTerm.value, showTerminator ? 1 : 0, 0.15);
      earthU.uDim.value = dark ? 0.94 : 1;
      earthU.uAmb.value = dark ? 0.09 : 0.07;
      terminator.visible = showTerminator;
      hourRing.visible = state.step >= 2;
      hemi.intensity = dark ? 0.2 : 0.26;
      sunLight.intensity = dark ? 30 : 34;

      // 城市表盘
      spinG.updateWorldMatrix(true, true);
      CITIES.forEach((city, index) => {
        const dial = dials[index];
        pins[index].getWorldPosition(cityWorld);
        normalWorld.copy(cityWorld).normalize();
        const facing = normalWorld.dot(scratch.copy(camPos).sub(cityWorld).normalize());
        const isDay = normalWorld.dot(sunDir) > 0;
        dial.group.visible = facing > -0.05;
        dial.group.position.copy(cityWorld).addScaledVector(normalWorld, 0.34);
        dial.group.lookAt(camPos);
        const local = (((hour + city.zone) % 24) + 24) % 24;
        dial.hour.rotation.z = -((local % 12) / 12) * Math.PI * 2;
        dial.minute.rotation.z = -(local % 1) * Math.PI * 2;
        dial.face.color.set(isDay ? '#fbf6e6' : '#1d2a44');
        dial.rim.color.set(isDay ? '#c08a2e' : '#e2b866');
        dial.hand.color.set(isDay ? '#2f261e' : '#f6efe0');
      });
    },
    labels(helper, state, alpha) {
      const hour = localHour + dragHours;
      const lamp = helper.scr(scratch.copy(bulbPos).setY(bulbPos.y + 0.55));
      if (lamp) helper.tag('sun', '太阳（台灯）', lamp.x, lamp.y, { dot: '#f2a93b', op: alpha, size: 0.9 });
      const cities = state.cities;
      const visible = Array.isArray(cities)
        ? CITIES.map((city) => (cities as unknown[]).some((item) => String(item) === city.name))
        : CITIES.map(() => true);
      CITIES.forEach((city, index) => {
        if (!visible[index]) return;
        const dial = dials[index];
        const at = helper.scr(scratch.copy(dial.group.position));
        if (!at) return;
        const local = (((hour + city.zone) % 24) + 24) % 24;
        const text = `${city.name} ${pad2(local)}:${pad2((local % 1) * 60)}`;
        pins[index].getWorldPosition(cityWorld);
        const isDay = cityWorld.normalize().dot(sunDir) > 0;
        helper.tag(`city${index}`, `${text} · ${isDay ? '白天' : '夜晚'}`, at.x, at.y - helper.fs * 1.5, {
          dot: isDay ? '#f2a93b' : '#3b5f9c',
          op: alpha * (dial.group.visible ? 1 : 0),
          size: 0.84,
        });
      });
      if (bool(state.showTerminator, true)) {
        const t = helper.scr(scratch.copy(sunDir).multiplyScalar(-1.0).setY(1.12));
        if (t) helper.hand('term', '晨昏线', t.x, t.y, { color: '#b23a38', size: 0.86, op: alpha });
      }
      helper.hand(
        'rule',
        state.step >= 2 ? '经度每差 15°，时间相差 1 小时' : '东边的时间比西边早',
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

const rotationScene: Scene3DModule<BaseLab3DState> = {
  prepareStage: (options) => baseScene.prepareStage(options),
  async mountScene(ctx) {
    // 挂载即捕获 engine：拖地球结束后的时间回写不再依赖「先点一下 pick」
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

export default rotationScene;
