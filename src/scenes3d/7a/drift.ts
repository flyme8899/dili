/**
 * `/drift` 拼回一块大陆（Pattern B · 基于 `createWorldSceneModule`）。
 *
 * - 7 块可分离的古大陆刚体（南美 / 非洲 / 北美 / 欧亚 / 南极 / 澳 / 印度），每块是一张球面壳片，
 *   按「陆地掩膜 + 区域椭圆」从真实海陆轮廓里裁出，陆地抬升、边缘暗边模拟厚度；
 * - 海岸外延半透明浅蓝大陆架；
 * - 两岸发光化石带（中龙 / 舌羊齿）与古老地层连线（随拼合程度淡入）；
 * - `mya`（200 → 0）驱动球面四元数插值漂移，`fitProgress` 控制「松开 ↔ 贴合」，
 *   支持拖动大陆在球面拼合（松手靠近拼合位时自动吸附）。
 */
import * as THREE from 'three';
import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DDefinition } from '@/contracts/scene3d';
import { createWorldSceneModule, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import { canvas2d, clamp, lerp, rng, smooth } from '@/components/three/room3d';
import { canvasAspect, createEarthTexture, DEG, lonLatToVec3 } from '@/components/three/globeUtils';

const V3 = THREE.Vector3;

const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
const isDark = (): boolean => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

/** mountScene 时即捕获的 engine 桥（不再依赖先点一下海面 pick 才能回写 2D） */
let engineRef: LabEngine3DBridge<BaseLab3DState> | null = null;

const MASK_W = 720;
const MASK_H = 360;
const PANGAEA_CENTER: readonly [number, number] = [20, -12];

interface BlockDef {
  key: string;
  name: string;
  /** 现状中心（经度, 纬度） */
  center: [number, number];
  /** 2 亿年前拼合中心 */
  pangaea: [number, number];
  /** 绕自身地轴的自旋（度） */
  spin: number;
  bbox: [number, number, number, number];
  ell: ReadonlyArray<readonly [number, number, number, number]>;
  ex?: readonly [number, number, number, number];
  tint: string;
}

const BLOCKS: readonly BlockDef[] = [
  { key: 'southamerica', name: '南美洲', center: [-60, -18], pangaea: [-14, -26], spin: 30, bbox: [-85, -56, -32, 14], ell: [[-60, -18, 26, 34]], tint: '#c9771a' },
  { key: 'africa', name: '非洲', center: [20, 4], pangaea: [24, -14], spin: 8, bbox: [-20, -38, 54, 38], ell: [[20, 4, 30, 36]], tint: '#b8862f' },
  { key: 'northamerica', name: '北美洲', center: [-100, 46], pangaea: [-42, 34], spin: 24, bbox: [-170, 8, -50, 76], ell: [[-100, 46, 46, 30], [-85, 18, 14, 10]], tint: '#8f9a5e' },
  { key: 'eurasia', name: '欧亚大陆', center: [85, 50], pangaea: [66, 54], spin: -10, bbox: [-12, 12, 180, 78], ell: [[95, 45, 72, 33], [25, 55, 36, 20]], ex: [78, 22, 11, 15], tint: '#7f9a78' },
  { key: 'antarctica', name: '南极洲', center: [0, -84], pangaea: [42, -80], spin: 18, bbox: [-180, -90, 180, -62], ell: [[0, -84, 180, 12]], tint: '#dfe8ee' },
  { key: 'australia', name: '澳大利亚', center: [135, -25], pangaea: [92, -54], spin: -28, bbox: [105, -48, 180, -8], ell: [[135, -25, 28, 18], [172, -41, 9, 9]], tint: '#c2a25e' },
  { key: 'india', name: '印度', center: [78, 22], pangaea: [34, -42], spin: -42, bbox: [64, 4, 94, 38], ell: [[78, 22, 11, 15]], tint: '#b23a38' },
];

interface FossilDef {
  key: string;
  name: string;
  color: string;
  spots: ReadonlyArray<readonly [string, number, number]>;
}
const FOSSILS: readonly FossilDef[] = [
  {
    key: 'mesosaurus',
    name: '中龙化石',
    color: '#ffd34d',
    spots: [
      ['southamerica', -55, -28],
      ['africa', 22, -30],
    ],
  },
  {
    key: 'glossopteris',
    name: '舌羊齿化石',
    color: '#7fe0a8',
    spots: [
      ['southamerica', -63, -37],
      ['africa', 25, -34],
      ['india', 78, 24],
      ['australia', 140, -32],
      ['antarctica', 60, -78],
    ],
  },
];

const STRATA: ReadonlyArray<readonly [string, number, number, string, number, number]> = [
  ['southamerica', -35, -8, 'africa', 8, 2],
  ['southamerica', -48, -28, 'africa', 14, -22],
  ['africa', 20, -30, 'india', 78, 20],
  ['australia', 130, -32, 'antarctica', 60, -78],
  ['northamerica', -75, 35, 'eurasia', 10, 45],
];

// ───────────────────────── GLSL ─────────────────────────
const ELL_GLSL = `
  float ellD(vec2 ll, vec4 e) {
    if (e.z <= 0.0) return 99.0;
    float dl = ll.x - e.x;
    dl = mod(dl + 180.0, 360.0) - 180.0;
    return length(vec2(dl / e.z, (ll.y - e.y) / e.w));
  }
`;

const BLOCK_VS = `
  uniform sampler2D uMask; uniform float uLift;
  varying vec2 vUv; varying vec3 vWN; varying vec3 vLN;
  void main() {
    vUv = uv;
    float land = texture2D(uMask, uv).r;
    vec3 dir = normalize(position);
    vLN = dir;
    vec3 pos = dir * (1.0 + smoothstep(0.38, 0.62, land) * uLift);
    vWN = normalize(mat3(modelMatrix) * dir);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const BLOCK_FS = `
  uniform sampler2D uMask, uEarth; uniform vec4 uEllA, uEllB, uExA; uniform vec3 uTint, uLight;
  uniform float uDim, uHi, uShelfA;
  varying vec2 vUv; varying vec3 vWN; varying vec3 vLN;
  ${ELL_GLSL}
  void main() {
    vec2 ll = vec2((vUv.x - 0.5) * 360.0, (vUv.y - 0.5) * 180.0);
    if (ellD(ll, uEllA) > 1.0 && ellD(ll, uEllB) > 1.0) discard;
    if (ellD(ll, uExA) < 1.0) discard;
    vec4 m = texture2D(uMask, vUv);
    float land = m.r;
    float shelf = m.g;
    if (land < 0.4 && shelf < 0.1) discard;
    vec3 n = normalize(vWN);
    float diff = clamp(dot(n, normalize(uLight)), 0.0, 1.0);
    float isLand = smoothstep(0.42, 0.58, land);
    vec3 landCol = mix(texture2D(uEarth, vUv).rgb, uTint, 0.34);
    // 海岸暗边：模拟板块厚度
    float edge = isLand * (1.0 - smoothstep(0.58, 0.86, land));
    landCol = mix(landCol, landCol * 0.42, edge * 0.75);
    vec3 shelfCol = vec3(0.5, 0.78, 0.95);
    vec3 col = mix(shelfCol, landCol, isLand) * (0.4 + 0.78 * diff);
    col = mix(col, col + uTint * 0.35, uHi * 0.5);
    float alpha = mix(uShelfA * clamp(shelf * 1.6, 0.0, 1.0), 1.0, isLand);
    gl_FragColor = vec4(col * uDim, alpha);
    #include <colorspace_fragment>
  }
`;

// ───────────────────────── 掩膜贴图 ─────────────────────────
function boxBlur(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const tmp = new Float32Array(src.length);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      for (let k = -radius; k <= radius; k += 1) sum += src[y * w + (((x + k) % w) + w) % w];
      tmp[y * w + x] = sum / (radius * 2 + 1);
    }
  }
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      for (let k = -radius; k <= radius; k += 1) sum += tmp[clamp(y + k, 0, h - 1) * w + x];
      out[y * w + x] = sum / (radius * 2 + 1);
    }
  }
  return out;
}

/** R = 陆地（略柔化），G = 大陆架（大半径模糊） */
function buildMaskTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
  const land = feature(topology, topology.objects.land);
  const [canvas, ctx] = canvas2d(MASK_W, MASK_H);
  const projection = geoEquirectangular()
    .scale(MASK_W / (2 * Math.PI))
    .translate([MASK_W / 2, MASK_H / 2])
    .precision(0.2);
  const path = geoPath(projection, ctx);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  path(land as never);
  ctx.fill();
  const data = ctx.getImageData(0, 0, MASK_W, MASK_H).data;
  const mask = new Float32Array(MASK_W * MASK_H);
  for (let i = 0; i < mask.length; i += 1) mask[i] = data[i * 4] / 255;
  const soft = boxBlur(mask, MASK_W, MASK_H, 1);
  const shelf = boxBlur(boxBlur(mask, MASK_W, MASK_H, 6), MASK_W, MASK_H, 3);
  const image = ctx.createImageData(MASK_W, MASK_H);
  for (let i = 0; i < mask.length; i += 1) {
    image.data[i * 4] = Math.round(clamp(soft[i], 0, 1) * 255);
    image.data[i * 4 + 1] = Math.round(clamp(shelf[i], 0, 1) * 255);
    image.data[i * 4 + 2] = 0;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

/** 球面壳片（覆盖 bbox 的经纬网格，uv = 经纬度） */
function patchGeometry(bbox: [number, number, number, number], step = 2): THREE.BufferGeometry {
  const [lon0, lat0, lon1, lat1] = bbox;
  const nx = Math.max(2, Math.ceil((lon1 - lon0) / step));
  const ny = Math.max(2, Math.ceil((lat1 - lat0) / step));
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const p = new V3();
  for (let j = 0; j <= ny; j += 1) {
    const lat = lat0 + ((lat1 - lat0) * j) / ny;
    for (let i = 0; i <= nx; i += 1) {
      const lon = lon0 + ((lon1 - lon0) * i) / nx;
      lonLatToVec3(lon, lat, p, 1);
      position.push(p.x, p.y, p.z);
      uv.push((lon + 180) / 360, (lat + 90) / 180);
      if (i < nx && j < ny) {
        const a = j * (nx + 1) + i;
        const b = a + 1;
        const c = a + nx + 1;
        const d = c + 1;
        index.push(a, b, c, b, d, c);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.boundingSphere = new THREE.Sphere(new V3(), 1.2);
  return geo;
}

async function buildWorld(host: WorldHostContext): Promise<World3DDefinition<BaseLab3DState>> {
  const { renderer } = host;
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.22;

  const hemi = new THREE.HemisphereLight(0xeef3f8, 0x2a1c10, 0.5);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff2dc, 1.5);
  key.position.set(-4, 5, 6);
  scene.add(key);

  const maskTexture = buildMaskTexture(renderer);
  const earth = createEarthTexture(renderer, { width: 2048, height: 1024 });

  // 海洋球
  const ocean = new THREE.Mesh(
    new THREE.SphereGeometry(0.992, 96, 64),
    new THREE.MeshStandardMaterial({ color: '#1d4f86', roughness: 0.55, metalness: 0.1 }),
  );
  scene.add(ocean);

  // ── 大陆刚体 ──
  interface BlockNode {
    def: BlockDef;
    group: THREE.Group;
    material: THREE.ShaderMaterial;
    qPangaea: THREE.Quaternion;
    qLoose: THREE.Quaternion;
    qManual: THREE.Quaternion;
    /** 未叠加 spin 自转的局部姿态（拖拽吸附判定用） */
    localQuat: THREE.Quaternion;
    center: THREE.Vector3;
    fittedCenter: THREE.Vector3;
  }
  const pangaeaCenterDir = lonLatToVec3(PANGAEA_CENTER[0], PANGAEA_CENTER[1], new V3(), 1);
  const blocks: BlockNode[] = BLOCKS.map((def) => {
    const group = new THREE.Group();
    scene.add(group);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uMask: { value: maskTexture },
        uEarth: { value: earth.texture },
        uEllA: { value: new THREE.Vector4(...def.ell[0]) },
        uEllB: { value: def.ell[1] ? new THREE.Vector4(...def.ell[1]) : new THREE.Vector4() },
        uExA: { value: def.ex ? new THREE.Vector4(...def.ex) : new THREE.Vector4() },
        uTint: { value: new THREE.Color(def.tint) },
        uLight: { value: new V3(-0.45, 0.7, 0.75).normalize() },
        uLift: { value: 0.035 },
        uDim: { value: 1 },
        uHi: { value: 0 },
        uShelfA: { value: 0.62 },
      },
      vertexShader: BLOCK_VS,
      fragmentShader: BLOCK_FS,
      transparent: true,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(patchGeometry(def.bbox), material);
    mesh.userData.blockKey = def.key;
    group.add(mesh);

    const center = lonLatToVec3(def.center[0], def.center[1], new V3(), 1);
    const target = lonLatToVec3(def.pangaea[0], def.pangaea[1], new V3(), 1);
    const qArc = new THREE.Quaternion().setFromUnitVectors(center, target);
    const qSpin = new THREE.Quaternion().setFromAxisAngle(target, def.spin * DEG);
    const qPangaea = qSpin.multiply(qArc);
    const looseDir = target.clone().addScaledVector(target.clone().sub(pangaeaCenterDir), 0.38).normalize();
    const qLoose = new THREE.Quaternion().setFromUnitVectors(target, looseDir).multiply(qPangaea);
    return { def, group, material, qPangaea, qLoose, qManual: new THREE.Quaternion(), localQuat: new THREE.Quaternion(), center, fittedCenter: target };
  });
  const blockByKey = new Map(blocks.map((node) => [node.def.key, node]));
  const blockMeshes = blocks.map((node) => node.group.children[0] as THREE.Mesh);

  // ── 化石带 ──
  const fossilGroups: THREE.Group[] = [];
  FOSSILS.forEach((fossil) => {
    fossil.spots.forEach(([blockKey, lon, lat]) => {
      const node = blockByKey.get(blockKey);
      if (!node) return;
      const pts: number[] = [];
      for (let i = -3; i <= 3; i += 1) {
        const p = lonLatToVec3(lon + i * 2.4, lat + Math.sin(i * 0.9) * 1.6, new V3(), 1.05);
        pts.push(p.x, p.y, p.z);
      }
      const band = new THREE.Line(
        new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
        new THREE.LineBasicMaterial({ color: fossil.color, transparent: true, opacity: 0.95, toneMapped: false, depthWrite: false }),
      );
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 14, 10),
        new THREE.MeshBasicMaterial({ color: fossil.color, toneMapped: false }),
      );
      dot.position.copy(lonLatToVec3(lon, lat, new V3(), 1.05));
      const holder = new THREE.Group();
      holder.add(band, dot);
      holder.userData.fossil = fossil;
      holder.userData.local = lonLatToVec3(lon, lat, new V3(), 1.06);
      node.group.add(holder);
      fossilGroups.push(holder);
    });
  });

  // ── 地层连线 ──
  const strataLines = STRATA.map(([ka, la, pa, kb, lb, pb]) => {
    const a = blockByKey.get(ka);
    const b = blockByKey.get(kb);
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(2 * 3), 3));
    const line = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({ color: 0xf2a93b, transparent: true, opacity: 0, toneMapped: false, depthWrite: false }),
    );
    line.frustumCulled = false;
    scene.add(line);
    return {
      line,
      geo,
      a,
      b,
      pa: lonLatToVec3(la, pa, new V3(), 1.05),
      pb: lonLatToVec3(lb, pb, new V3(), 1.05),
    };
  });

  // ── 拖拽：把大陆拖到拼合位 ──
  const proxyCamera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let dragging: BlockNode | null = null;
  let dragId = -1;
  let lastX = 0;
  let lastY = 0;
  let dragBound = false;
  let unbind: (() => void) | null = null;
  let downAt = 0;
  let moved = 0;
  let snapNode: BlockNode | null = null;
  let selectedKey = '';
  /** 平滑后的「距今百万年」（环形跟随 2D 状态，避免与 2D 自动播放叠加成双倍速） */
  let smoothMya = Number.NaN;
  let lastMya = 200;
  let decayTimer = 0;
  /** spin：整球自转角 */
  let spinAngle = 0;
  const spinAxis = new V3(0, 1, 0);
  const spinQuat = new THREE.Quaternion();

  const hitBlock = (event: PointerEvent): BlockNode | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, 1 - ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2);
    raycaster.setFromCamera(ndc, proxyCamera);
    const hits = raycaster.intersectObjects(blockMeshes, false);
    if (!hits.length) return null;
    const key = hits[0].object.userData.blockKey as string;
    return blockByKey.get(key) ?? null;
  };

  const bindDrag = (): void => {
    const canvas = renderer.domElement;
    const onDown = (event: PointerEvent): void => {
      if (dragging) return;
      const node = hitBlock(event);
      if (!node) return;
      dragging = node;
      dragId = event.pointerId;
      lastX = event.clientX;
      lastY = event.clientY;
      downAt = performance.now();
      moved = 0;
      snapNode = null;
      event.stopImmediatePropagation();
    };
    const onMove = (event: PointerEvent): void => {
      if (!dragging || event.pointerId !== dragId) return;
      event.stopImmediatePropagation();
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      const right = new V3().setFromMatrixColumn(proxyCamera.matrixWorld, 0);
      const up = new V3().setFromMatrixColumn(proxyCamera.matrixWorld, 1);
      const qd = new THREE.Quaternion()
        .setFromAxisAngle(up, -dx * 0.007)
        .multiply(new THREE.Quaternion().setFromAxisAngle(right, -dy * 0.007));
      // spin 自转时，把相机的世界旋转轴换算到地球局部坐标系
      if (spinAngle !== 0) qd.premultiply(spinQuat.clone().invert()).multiply(spinQuat);
      dragging.qManual.premultiply(qd);
    };
    const onUp = (event: PointerEvent): void => {
      if (!dragging || event.pointerId !== dragId) return;
      event.stopImmediatePropagation();
      const node = dragging;
      dragging = null;
      if (moved < 6 && performance.now() - downAt < 450) {
        // 轻点：选中该大陆
        selectedKey = selectedKey === node.def.key ? '' : node.def.key;
        engineRef?.patchState?.({ selectedBlock: selectedKey });
        return;
      }
      // 拖到拼合位附近 → 自动吸附（用未叠加自转的局部姿态比较）
      const current = node.center.clone().applyQuaternion(node.localQuat);
      const goal = node.center.clone().applyQuaternion(node.qPangaea);
      if (current.angleTo(goal) < 0.32) snapNode = node;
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

  const scratch = new V3();
  const normTmp = new V3();
  const camNorm = new V3();
  const qTarget = new THREE.Quaternion();
  const qIdentity = new THREE.Quaternion();
  const camPos = new V3(0, 0, 6);

  const currentMya = (state: BaseLab3DState): number =>
    Number.isFinite(smoothMya) ? smoothMya : clamp(num(state.mya, 200), 0, 200);

  const world: ThemedWorld3DDefinition<BaseLab3DState> = {
    scene,
    exposure: 1,
    style: { bgTop: '#e3e9ec', bgBottom: '#f7f2e7' },
    theme: { dark: { bgTop: '#161b22', bgBottom: '#222933', exposure: 0.94, envIntensity: 0.18 } },
    cam: { fov: 32, near: 0.1, far: 60, dist: [2.2, 12], el: [-88, 88], az: [-180, 180] },
    clampCam(position, target) {
      camPos.copy(position);
      const canvas = renderer.domElement;
      proxyCamera.fov = 32;
      proxyCamera.aspect = canvasAspect(canvas);
      proxyCamera.position.copy(position);
      proxyCamera.lookAt(target);
      proxyCamera.updateProjectionMatrix();
      proxyCamera.updateMatrixWorld();
    },
    poseKey(state) {
      return `drift|${state.view}`;
    },
    pose(_state, viewKey) {
      const target = new V3(0, 0, 0);
      switch (viewKey) {
        case 'atlantic':
        case 'tilt':
        case 'section':
          return { target, az: -30, el: 8, dist: 5.2 };
        case 'southpole':
        case 'south':
          return { target, az: 0, el: -72, dist: 5.4 };
        case 'top':
          return { target, az: 0, el: 80, dist: 5.4 };
        default:
          return { target, az: -48, el: 16, dist: 4.6 };
      }
    },
    update(state, dt) {
      if (!dragBound) {
        dragBound = true;
        bindDrag();
      }
      const dark = isDark();
      // 2D 页在 play 时每 50ms 推进 mya；3D 只做平滑跟随，不再自行累加（否则双倍速）
      const targetMya = clamp(num(state.mya, 200), 0, 200);
      if (!Number.isFinite(smoothMya)) smoothMya = targetMya;
      const myaDelta = targetMya - smoothMya;
      if (Math.abs(myaDelta) > 60) {
        // 循环回 2 亿年前：直接跳变，不做慢速倒带
        smoothMya = targetMya;
      } else {
        smoothMya += myaDelta * Math.min(1, dt * 14);
        if (Math.abs(myaDelta) < 0.05) smoothMya = targetMya;
      }
      const mya = currentMya(state);
      if (Math.abs(mya - lastMya) > 0.4) {
        lastMya = mya;
        decayTimer = 0.6;
      }
      const fit = clamp(num(state.fitProgress, 1), 0, 1);
      const t = clamp(mya / 200, 0, 1);
      const showFossils = bool(state.showFossils, true);
      const showStrata = bool(state.showStrata, true);

      // spin：整球缓慢自转；pop：把大陆从海面上抬起来（立体分离）
      if (bool(state.spin, false)) spinAngle += dt * 0.22;
      spinQuat.setFromAxisAngle(spinAxis, spinAngle);
      ocean.quaternion.copy(spinQuat);
      const liftTarget = bool(state.pop, false) ? 0.16 : 0.035;

      blocks.forEach((node) => {
        qTarget.copy(node.qLoose).slerp(node.qPangaea, fit);
        node.group.quaternion.copy(qIdentity).slerp(qTarget, t);
        if (snapNode === node || (decayTimer > 0 && dragging !== node)) {
          node.qManual.slerp(qIdentity, 0.18);
          if (node.qManual.angleTo(qIdentity) < 0.002) {
            node.qManual.identity();
            if (snapNode === node) snapNode = null;
          }
        }
        node.group.quaternion.premultiply(node.qManual);
        node.localQuat.copy(node.group.quaternion);
        node.group.quaternion.premultiply(spinQuat);
        node.material.uniforms.uLift.value = lerp(node.material.uniforms.uLift.value as number, liftTarget, 0.14);
        node.material.uniforms.uDim.value = dark ? 0.92 : 1;
        node.material.uniforms.uHi.value = lerp(
          node.material.uniforms.uHi.value as number,
          dragging === node || selectedKey === node.def.key ? 1 : 0,
          0.2,
        );
      });
      if (decayTimer > 0) decayTimer -= dt;

      fossilGroups.forEach((holder) => {
        holder.visible = showFossils;
      });

      const closeness = smooth(0.55, 1, t) * fit;
      strataLines.forEach((item) => {
        if (!item.a || !item.b) return;
        const pa = scratch.copy(item.pa).applyQuaternion(item.a.group.quaternion);
        const ax = pa.x;
        const ay = pa.y;
        const az = pa.z;
        const pb = scratch.copy(item.pb).applyQuaternion(item.b.group.quaternion);
        const attr = item.geo.attributes.position as THREE.BufferAttribute;
        attr.setXYZ(0, ax, ay, az);
        attr.setXYZ(1, pb.x, pb.y, pb.z);
        attr.needsUpdate = true;
        item.line.visible = showStrata && closeness > 0.02;
        (item.line.material as THREE.LineBasicMaterial).opacity = 0.85 * closeness;
      });
      hemi.intensity = dark ? 0.4 : 0.5;
    },
    labels(helper, state, alpha) {
      const mya = currentMya(state);
      const showFossils = bool(state.showFossils, true);
      camNorm.copy(camPos).normalize();
      blocks.forEach((node, index) => {
        const p = scratch.copy(node.center).applyQuaternion(node.group.quaternion).multiplyScalar(1.08);
        const facing = normTmp.copy(p).normalize().dot(camNorm);
        if (facing < 0.05) return;
        const at = helper.scr(p);
        if (!at) return;
        helper.tag(`b${index}`, node.def.name, at.x, at.y, {
          dot: node.def.tint,
          op: alpha * 0.92,
          size: 0.86,
        });
      });
      if (showFossils) {
        const seen = new Set<string>();
        fossilGroups.forEach((holder) => {
          const fossil = holder.userData.fossil as FossilDef;
          if (seen.has(fossil.key)) return;
          seen.add(fossil.key);
          const local = holder.userData.local as THREE.Vector3;
          const parent = holder.parent as THREE.Group;
          const p = scratch.copy(local).applyQuaternion(parent.quaternion);
          const facing = normTmp.copy(p).normalize().dot(camNorm);
          if (facing < 0.05) return;
          const at = helper.scr(p);
          if (!at) return;
          helper.tag(`f-${fossil.key}`, fossil.name, at.x, at.y - helper.fs * 1.3, {
            dot: fossil.color,
            op: alpha * 0.95,
            size: 0.8,
          });
        });
      }
      helper.hand(
        'mya',
        mya >= 199.5 ? '约 2 亿年前：泛大陆' : mya <= 0.5 ? '今天：七大洲四大洋' : `距今约 ${mya.toFixed(0)} 百万年`,
        helper.VW * 0.5,
        helper.VH - helper.fs * 9.5,
        { color: '#2f261e', size: 0.86, op: alpha * 0.92 },
      );
    },
    pick(_raycaster, _state, engine) {
      // 点击海面：取消选中（同时刷新 engine 桥引用）
      engineRef = engine;
      if (selectedKey) {
        selectedKey = '';
        engine.patchState?.({ selectedBlock: '' });
      }
    },
    hover(raycasterIn) {
      return raycasterIn.intersectObjects(blockMeshes, false).length > 0;
    },
    dispose() {
      unbind?.();
      unbind = null;
      maskTexture.dispose();
      earth.texture.dispose();
    },
  };
  return world;
}

const baseScene = createWorldSceneModule<BaseLab3DState>(buildWorld);

const driftScene: Scene3DModule<BaseLab3DState> = {
  prepareStage: (options) => baseScene.prepareStage(options),
  async mountScene(ctx) {
    // 挂载即捕获 engine：拖拽轻点选中大陆的回写不再依赖「先点一下海面 pick」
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

export default driftScene;
