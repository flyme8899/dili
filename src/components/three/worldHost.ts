/**
 * Pattern B 区域/沙盘 3D 世界宿主（对齐原站 sea-CqdIyIsp.js 的 buildSeaWorld + 统一书房过渡）。
 *
 * 把任意实现 `World3DDefinition<TState>` 的场景包装成标准 `Scene3DModule<TState>`，统一提供：
 * - 共享单一 WebGLRenderer（切换实验只释放旧 Scene 的几何/材质/贴图并重新挂载 canvas，杜绝 Context Lost）；
 * - 书页 `#root` 的 3D 后仰透视退场动画（桌面 rotateX + blur，移动端 scale + blur）；
 * - 天空渐变背景 + PMREM 柔光 + 阴影方向光；
 * - poseKey / viewSeq / resetSeq 变化时平滑飞向对应机位；
 * - Raycaster 自动转发 `world.pick` / `world.hover`（命中时给 canvas 加 `.over-globe`）；
 * - 标注层、窗口 resize、DPR 限制（≤2）与 destroy() 资源回收。
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  BaseLab3DState,
  LabEngine3DBridge,
  Scene3DHandle,
  Scene3DModule,
  Scene3DMountContext,
  World3DCameraSpec,
  World3DDefinition,
  World3DLabelHelper,
} from '@/contracts/scene3d';
import { createLabelLayer, type LabelLayer } from './labelLayer';
import { createWorldPanZoom, type WorldPoseState } from './cameraRig';
import { calm, ENTER, EXIT, SLOW, yieldFrame } from './room3d';
import { isPageVisible } from '@/utils/pageVisible';

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ───────────────────────── 共享渲染器（Pattern B 单例） ─────────────────────────
interface SharedRenderer {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  envTexture: THREE.Texture;
  /** 软件光栅器上不做 PMREM / 阴影，否则首帧编译是分钟级 */
  software: boolean;
  /** 当前占用共享渲染器的场景（切换时调用其 teardown 释放旧资源） */
  owner: { teardown: () => void } | null;
  /** WebGL 上下文丢失期间为 true。Three.js 会在 restored 时重建 GL 缓存，这里不能 dispose 场景。 */
  lost: boolean;
}

let shared: SharedRenderer | null = null;

/** 软件渲染没有环境贴图。补一盏半球光和方向光，并把标准材质换成 Lambert，避免又去编 PBR 着色器。 */
function relieveSoftwareScene(scene: THREE.Scene): void {
  const hemi = new THREE.HemisphereLight('#f4f1e8', '#c5d0dc', 1.35);
  hemi.name = 'softwareHemi';
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff6e8', 1.5);
  sun.name = 'softwareKey';
  sun.position.set(6, 14, 8);
  sun.castShadow = false;
  scene.add(sun);
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = list.map((mat) => {
      if (!(mat instanceof THREE.MeshStandardMaterial)) return mat;
      const lambert = new THREE.MeshLambertMaterial();
      lambert.color.copy(mat.color);
      lambert.map = mat.map;
      lambert.emissive.copy(mat.emissive);
      lambert.emissiveMap = mat.emissiveMap;
      lambert.emissiveIntensity = mat.emissiveIntensity;
      lambert.vertexColors = mat.vertexColors;
      lambert.transparent = mat.transparent;
      lambert.opacity = mat.opacity;
      lambert.alphaTest = mat.alphaTest;
      lambert.side = mat.side;
      lambert.depthWrite = mat.depthWrite;
      lambert.alphaMap = mat.alphaMap;
      lambert.wireframe = mat.wireframe;
      lambert.name = mat.name;
      return lambert;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0];
  });
}

function glIsSoftware(gl: WebGLRenderingContext): boolean {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const raw = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return /swiftshader|llvmpipe|softpipe|software/i.test(String(raw ?? ''));
}

function getSharedRenderer(): SharedRenderer {
  if (shared) return shared;
  const canvas = document.createElement('canvas');
  canvas.className = 'th-gl';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(1);
  renderer.setSize(64, 64, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const software = glIsSoftware(renderer.getContext());
  renderer.shadowMap.enabled = !software;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  let envTexture: THREE.Texture;
  if (software) {
    // SwiftShader 上 PMREM 的立方体模糊是分钟级，环境贴图还会让每个标准材质多编一份采样器。
    // 软件渲染不挂环境贴图、也不开阴影。书房和书仍由场景自己摆。
    envTexture = new THREE.Texture();
    envTexture.userData.shared = true;
  } else {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envRT = pmrem.fromScene(room, 0.04);
    room.dispose();
    pmrem.dispose();
    envRT.texture.userData.shared = true;
    envTexture = envRT.texture;
  }
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    if (shared?.canvas === canvas) shared.lost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    const current = shared;
    if (!current || current.canvas !== canvas) return;
    current.lost = false;
    current.renderer.shadowMap.needsUpdate = true;
  });
  shared = { canvas, renderer, envTexture, software, owner: null, lost: false };
  return shared;
}

/** 释放一个世界占用的全部 GPU 资源（几何/材质/贴图/渲染目标），保留共享渲染器 */
export function releaseWorldResources(root: THREE.Object3D): void {
  const seen = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry && !seen.has(mesh.geometry)) seen.add(mesh.geometry);
    for (const material of [mesh.material, mesh.customDepthMaterial].flat() as THREE.Material[]) {
      if (material) materials.add(material);
    }
  });
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value && (value as THREE.Texture).isTexture) textures.add(value as THREE.Texture);
    }
    const uniforms = (material as unknown as { uniforms?: Record<string, { value?: unknown }> }).uniforms;
    if (uniforms) {
      for (const uniform of Object.values(uniforms)) {
        const value = uniform?.value;
        if (value && (value as THREE.Texture).isTexture) textures.add(value as THREE.Texture);
      }
    }
  }
  for (const geometry of seen) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) {
    if ((texture as THREE.Texture).isRenderTargetTexture) continue;
    // 共享渲染器的环境贴图等跨世界复用资源不能释放
    if (texture.userData?.shared === true) continue;
    texture.dispose();
  }
}

export interface WorldHostContext {
  renderer: THREE.WebGLRenderer;
  envTexture: THREE.Texture;
  /** 是否为触控设备（移动端 LOD） */
  coarse: boolean;
}

/**
 * 明暗主题联动（契约外的可选扩展，不影响既有 `World3DDefinition` 兼容性）：
 * 场景可通过 `theme.dark` 覆盖暗色主题下的天空渐变 / 曝光 / 环境光强度。
 */
export interface WorldThemeSpec {
  dark?: {
    bgTop?: string;
    bgBottom?: string;
    exposure?: number;
    envIntensity?: number;
  };
}

export type ThemedWorld3DDefinition<TState extends BaseLab3DState> = World3DDefinition<TState> & {
  theme?: WorldThemeSpec;
};

/** 当前是否为暗色主题（与 ThemeProvider 写入的 `data-theme` 一致） */
export function isDarkTheme(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
}

const DARK_BG = new THREE.Color('#0c0f14');

/** 把一个十六进制颜色朝深色底色压暗（t: 0 不变 → 1 完全变成深色底） */
function shadeHex(hex: string, t: number): string {
  const color = new THREE.Color(hex);
  color.lerp(DARK_BG, clamp(t, 0, 1));
  return `#${color.getHexString()}`;
}

export type WorldFactory<TState extends BaseLab3DState> = (
  host: WorldHostContext,
) => World3DDefinition<TState> | Promise<World3DDefinition<TState>>;

interface PreparedWorld<TState extends BaseLab3DState> {
  world: World3DDefinition<TState>;
  host: WorldHostContext;
}

const isCoarse = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** 书页 #root 的后仰透视（t: 0 平放 → 1 完全退到书里） */
function applyBookRecede(root: HTMLElement | null, t: number): void {
  if (!root) return;
  if (t <= 5e-4) {
    root.style.transform = '';
    root.style.filter = '';
    root.style.transformOrigin = '';
    return;
  }
  const height = window.innerHeight;
  const mobile = window.innerWidth <= 760;
  if (mobile) {
    root.style.transformOrigin = '50% 40%';
    root.style.transform = `scale(${(1 - 0.05 * t).toFixed(4)})`;
    root.style.filter = `blur(${(t * 2.4).toFixed(2)}px) brightness(${(1 - 0.2 * t).toFixed(3)})`;
    return;
  }
  const rect = root.getBoundingClientRect();
  root.style.transformOrigin = `50% ${(height - rect.top).toFixed(0)}px`;
  root.style.transform = `perspective(${Math.round(height * 1.5)}px) translateY(${(t * 4).toFixed(2)}vh) rotateX(${(t * 64).toFixed(2)}deg) scale(${(1 - 0.06 * t).toFixed(4)})`;
  root.style.filter = `blur(${(t * 2.6).toFixed(2)}px) brightness(${(1 - 0.24 * t).toFixed(3)})`;
}

export function createWorldSceneModule<TState extends BaseLab3DState>(factory: WorldFactory<TState>): Scene3DModule<TState> {
  let prepared: Promise<PreparedWorld<TState>> | null = null;

  const prepare = async (): Promise<PreparedWorld<TState>> => {
    const { renderer, envTexture } = getSharedRenderer();
    const host: WorldHostContext = { renderer, envTexture, coarse: isCoarse() };
    await yieldFrame();
    const world = await factory(host);
    await yieldFrame();
    return { world, host };
  };

  return {
    async prepareStage(options) {
      if (options?.idle && document.visibilityState === 'hidden') return { skipped: true };
      prepared = prepared ?? prepare().catch((reason) => {
        prepared = null;
        throw reason;
      });
      const { world } = await prepared;
      const { renderer } = getSharedRenderer();
      // 预热：同步编译着色器（避免 Three.js r176 compileAsync 在快速退场 dispose 时触发 isReady 竞态）
      const camera = new THREE.PerspectiveCamera(world.cam.fov, 1, world.cam.near, world.cam.far);
      try {
        // 软件渲染上同步 compile 会把打开实验卡在主线程上数分钟，挂载后首帧再编即可。
        if (!getSharedRenderer().software) renderer.compile(world.scene, camera);
      } catch {
        /* 预热失败不阻塞正式挂载 */
      }
      return { ready: true };
    },

    async mountScene(ctx: Scene3DMountContext<TState>): Promise<Scene3DHandle> {
      const sharedRenderer = getSharedRenderer();
      // 切换实验：先释放上一个世界占用的资源（含其 prepared 缓存），避免复用已 dispose 的 GPU 资源
      if (sharedRenderer.owner) {
        try {
          sharedRenderer.owner.teardown();
        } catch {
          /* 忽略 */
        }
        sharedRenderer.owner = null;
      }
      const mine = prepared ?? prepare();
      prepared = mine;
      const { world, host } = await mine;
      const { renderer, canvas } = sharedRenderer;
      renderer.localClippingEnabled = false;
      const engine: LabEngine3DBridge<TState> = ctx.engine;
      const state = (): TState => engine.state;

      // ── 视口尺寸与相机 ──
      let vw = ctx.win.clientWidth || window.innerWidth;
      let vh = ctx.win.clientHeight || window.innerHeight;
      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      const portraitDistScale = (): number => (vw > 0 && vw < vh ? clamp(vh / vw, 1, 1.45) : 1);
      let lastPortraitScale = portraitDistScale();

      const spec: World3DCameraSpec = world.cam;
      const effectiveSpec: World3DCameraSpec = {
        ...spec,
        dist: [spec.dist[0], spec.dist[1] * 1.45],
      };
      const adaptPose = (next: { target: THREE.Vector3; az: number; el: number; dist: number }) => {
        const k = portraitDistScale();
        return k > 1 ? { ...next, dist: Math.min(effectiveSpec.dist[1], next.dist * k) } : next;
      };
      const camera = new THREE.PerspectiveCamera(spec.fov, vw / Math.max(1, vh), spec.near, spec.far);
      const pose: WorldPoseState = { az: 0, el: 30, dist: spec.dist[1] * 0.5, target: new THREE.Vector3() };
      const applyPose = (next: { target: THREE.Vector3; az: number; el: number; dist: number }): void => {
        pose.az = next.az;
        pose.el = next.el;
        pose.dist = next.dist;
        pose.target.copy(next.target);
      };
      applyPose(adaptPose(world.pose(state(), state().view)));

      // ── 天空渐变背景（挂在 .th-bg 上，渲染器保持透明）+ 明暗主题联动 ──
      const bg = ctx.win.querySelector<HTMLElement>('.th-bg');
      const style = world.style ?? {};
      const darkSpec = (world as ThemedWorld3DDefinition<TState>).theme?.dark;
      const lightTop = style.bgTop ?? style.sky ?? '#dfe7ea';
      const lightBottom = style.bgBottom ?? '#f6f1e6';
      // ── 灯光：PMREM 柔光（先挂环境贴图，再由 applyTheme 按明暗主题决定强度与曝光） ──
      if (!sharedRenderer.software) world.scene.environment = world.scene.environment ?? host.envTexture;
      else relieveSoftwareScene(world.scene);
      const baseEnv = world.scene.environmentIntensity || 0.3;
      const applyTheme = (): void => {
        const dark = isDarkTheme();
        if (bg) {
          const top = dark ? (darkSpec?.bgTop ?? shadeHex(lightTop, 0.74)) : lightTop;
          const bottom = dark ? (darkSpec?.bgBottom ?? shadeHex(lightBottom, 0.7)) : lightBottom;
          bg.style.background = `linear-gradient(180deg, ${top} 0%, ${bottom} 100%)`;
        }
        renderer.toneMappingExposure = dark ? (darkSpec?.exposure ?? world.exposure * 0.9) : world.exposure;
        world.scene.environmentIntensity = dark ? (darkSpec?.envIntensity ?? baseEnv * 0.9) : baseEnv;
      };
      applyTheme();
      // 主题切换由 ThemeProvider 改写 <html data-theme>，这里用 MutationObserver 实时跟随
      const themeObserver = new MutationObserver(() => applyTheme());
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

      // ── 画布挂载 ──
      let rigRef: ReturnType<typeof createWorldPanZoom> | null = null;
      const resize = (): void => {
        const nextW = ctx.win.clientWidth || window.innerWidth;
        const nextH = ctx.win.clientHeight || window.innerHeight;
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        if (!nextW || !nextH) return;
        vw = nextW;
        vh = nextH;
        dpr = nextDpr;
        renderer.setPixelRatio(dpr);
        renderer.setSize(vw, vh, false);
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        camera.aspect = vw / Math.max(1, vh);
        camera.updateProjectionMatrix();
        const nextPortraitScale = portraitDistScale();
        if (Math.abs(nextPortraitScale - lastPortraitScale) > 0.02) {
          lastPortraitScale = nextPortraitScale;
          if (rigRef && !state().freeCam) {
            rigRef.flyTo(adaptPose(world.pose(state(), state().view)), 320);
          }
        }
      };
      resize();
      const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
      resizeObserver?.observe(ctx.win);
      canvas.style.opacity = '0';
      canvas.classList.remove('over-globe', 'grabbing', 'panning');
      const before = ctx.win.querySelector('.th-vig');
      ctx.win.insertBefore(canvas, before);

      // 每次挂载使用独立的标注容器：StrictMode 双挂载 / 快速切换实验时，旧挂载的 destroy()
      // 只需移除自己的容器，不会误删或覆盖新挂载正在使用的标注节点。
      const labelHost = document.createElement('div');
      labelHost.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
      ctx.layer.appendChild(labelHost);
      const svgHost = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      ctx.svg.appendChild(svgHost);
      const labels: LabelLayer = createLabelLayer({ layer: labelHost, svg: svgHost as unknown as SVGSVGElement });
      const scratch = new THREE.Vector3();
      const view = { VW: vw, VH: vh, fs: 16 };
      const helper: World3DLabelHelper = {
        get VW() {
          return view.VW;
        },
        get VH() {
          return view.VH;
        },
        get fs() {
          return view.fs;
        },
        scr(worldPos: THREE.Vector3) {
          scratch.copy(worldPos).project(camera);
          if (scratch.z > 1 || scratch.z < -1) return null;
          return { x: ((scratch.x + 1) / 2) * vw, y: ((1 - scratch.y) / 2) * vh, z: scratch.z };
        },
        hand: (id, text, x, y, opts) => labels.hand(id, text, x, y, opts as never),
        tag: (id, text, x, y, opts) => labels.tag(id, text, x, y, opts as never),
        dotAt: (id, x, y, opacity) => labels.dotAt(id, x, y, opacity),
        line: (id, pts, opts) => labels.line(id, pts as ReadonlyArray<readonly [number, number]>, opts as never),
        head: (id, x, y, angleRad, size, color, opacity) => labels.head(id, x, y, angleRad, size, color, opacity),
        note: (id, x0, y0, x1, y1, text, opts) => labels.note(id, x0, y0, x1, y1, text, opts as never),
      };

      // ── 手势 ──
      const abort = new AbortController();
      const rig = createWorldPanZoom({
        canvas,
        camera,
        spec: effectiveSpec,
        pose,
        groundY: 0,
        onUserInput: () => {
          if (!state().freeCam) engine.leaveView();
        },
        onDoubleClick: () => {
          rig.flyTo(adaptPose(world.pose(state(), state().view)), 900);
        },
        panMode: () => document.querySelector('.theater.panmode') !== null,
        signal: abort.signal,
      });
      rigRef = rig;
      rig.set(pose);

      // ── 拾取 ──
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      const setRay = (clientX: number, clientY: number): void => {
        const rect = canvas.getBoundingClientRect();
        ndc.set(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2);
        raycaster.setFromCamera(ndc, camera);
      };
      let downAt = { x: 0, y: 0, t: 0 };
      canvas.addEventListener(
        'pointerdown',
        (event) => {
          downAt = { x: event.clientX, y: event.clientY, t: performance.now() };
        },
        { signal: abort.signal },
      );
      canvas.addEventListener(
        'pointerup',
        (event) => {
          if (Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > 6) return;
          if (performance.now() - downAt.t > 450) return;
          if (!world.pick) return;
          setRay(event.clientX, event.clientY);
          world.pick(raycaster, state(), engine);
        },
        { signal: abort.signal },
      );
      canvas.addEventListener(
        'pointermove',
        (event) => {
          if (!world.hover) return;
          setRay(event.clientX, event.clientY);
          canvas.classList.toggle('over-globe', world.hover(raycaster, state()));
        },
        { signal: abort.signal },
      );
      window.addEventListener('resize', resize, { signal: abort.signal });
      ctx.win.addEventListener('transitionend', resize, { signal: abort.signal });

      // ── 帧循环 ──
      const root = ctx.bookStage.closest<HTMLElement>('#root') ?? document.getElementById('root');
      const bookStage = ctx.bookStage;
      let raf = 0;
      let destroyed = false;
      let phase: 'enter' | 'open' | 'exit' = 'enter';
      let phaseT0 = performance.now();
      let exitDone: (() => void) | null = null;
      let recede = 0;
      let lastPoseKey = '';
      let lastViewSeq = state().viewSeq;
      let lastResetSeq = state().resetSeq;
      let lastFrame = performance.now();
      const started = lastFrame;
      let labelsBusy = false;
      let lastFsPx = '';
      const frame = (now: number): void => {
        if (destroyed) return;
        raf = requestAnimationFrame(frame);
        const pausedFrame = !isPageVisible() || sharedRenderer.lost;
        // 稳态下隐藏页 / 上下文丢失不再模拟、不再改标注；入场和退场仍要走完，否则剧场关不掉
        if (pausedFrame && phase === 'open') {
          lastFrame = now;
          return;
        }
        const dtMs = clamp(now - lastFrame, 0, 64);
        lastFrame = now;
        const dt = dtMs / 1000;
        const elapsed = Math.max(0, (now - started) / 1000);
        const current = state();

        // 机位联动
        const poseKey = world.poseKey ? world.poseKey(current) : `${current.view}`;
        if (poseKey !== lastPoseKey || current.viewSeq !== lastViewSeq || current.resetSeq !== lastResetSeq) {
          const snap = world.cutOnPose === true && poseKey !== lastPoseKey;
          lastPoseKey = poseKey;
          lastViewSeq = current.viewSeq;
          lastResetSeq = current.resetSeq;
          const next = adaptPose(world.pose(current, current.view));
          if (snap) rig.set(next);
          else rig.flyTo(next, 900);
        }
        const moved = rig.update(dt);
        world.clampCam?.(camera.position, pose.target);

        // 入场 / 退场
        let alpha = 1;
        if (phase === 'enter') {
          const t = clamp((now - phaseT0) / (calm() ? 300 : ENTER * SLOW), 0, 1);
          recede = smooth(0, 0.72, t);
          alpha = smooth(0.1, 0.75, t);
          if (t > 0.5 && bookStage.classList.contains('lifted') === false) bookStage.classList.add('lifted');
          if (t >= 1) {
            phase = 'open';
            recede = 0;
            applyBookRecede(root, 0);
            ctx.onPhase('open');
            engine.setPaused2d(true);
          } else {
            applyBookRecede(root, recede);
          }
        } else if (phase === 'exit') {
          const t = clamp((now - phaseT0) / (calm() ? 260 : EXIT * SLOW), 0, 1);
          recede = 1 - smooth(0.15, 0.85, t);
          alpha = 1 - smooth(0.1, 0.6, t);
          applyBookRecede(root, recede);
          if (t > 0.6) bookStage.classList.remove('lifted');
          if (t >= 1) {
            applyBookRecede(root, 0);
            const done = exitDone;
            exitDone = null;
            cancelAnimationFrame(raf);
            done?.();
            return;
          }
        }
        const opacity = alpha.toFixed(3);
        if (canvas.style.opacity !== opacity) canvas.style.opacity = opacity;

        world.update(current, dt, elapsed);
        if (!pausedFrame && vw > 0 && vh > 0) {
          renderer.render(world.scene, camera);
        }
        if (pausedFrame) return;

        view.VW = vw;
        view.VH = vh;
        view.fs = clamp(Math.min(vw, vh) * 0.024, 12, 24);
        const fsPx = `${view.fs.toFixed(2)}px`;
        if (fsPx !== lastFsPx) {
          labelHost.style.setProperty('--fs', fsPx);
          lastFsPx = fsPx;
        }
        const center = helper.scr(pose.target);
        labels.begin(view.fs, vw, center ? [center.x, center.y, Math.max(40, vh * 0.3)] : undefined, vh);
        world.labels?.(helper, current, alpha);
        labelsBusy = labels.end();
        void moved;
        void labelsBusy;
      };

      ctx.onPhase('enter');
      raf = requestAnimationFrame(frame);

      // 统一的幂等 teardown：destroy() 与「切换实验」共用；释放世界资源并重置 prepared，
      // 保证关闭后再次 mountScene 会重建世界，而不是复用已 dispose 的 GPU 资源。
      let tornDown = false;
      const teardown = (): void => {
        if (tornDown) return;
        tornDown = true;
        renderer.localClippingEnabled = false;
        try {
          world.dispose?.();
        } catch {
          /* 忽略 */
        }
        releaseWorldResources(world.scene);
        // 只有当前缓存确实属于本次挂载时才重置，避免误伤并发挂载
        if (prepared === mine) prepared = null;
      };
      sharedRenderer.owner = { teardown };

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
          // 共享画布 / 标注层 / 书页退场都是「跨挂载共享」的 DOM：React StrictMode 双挂载或快速切换实验时，
          // 旧挂载的 destroy() 可能晚于新挂载完成，此时绝不能误删新挂载正在使用的画布与标注。
          // 只有当前仍然持有共享渲染器的挂载才允许清理 DOM 与释放世界资源。
          const owns = sharedRenderer.owner?.teardown === teardown;
          destroyed = true;
          cancelAnimationFrame(raf);
          abort.abort();
          resizeObserver?.disconnect();
          themeObserver.disconnect();
          rig.dispose();
          bookStage.classList.remove('lifted');
          engine.setPaused2d(false);
          if (owns) {
            canvas.remove();
            canvas.classList.remove('over-globe', 'grabbing', 'panning');
            applyBookRecede(root, 0);
            if (bg) bg.style.background = '';
            teardown();
            if (sharedRenderer.owner?.teardown === teardown) sharedRenderer.owner = null;
          }
          // 标注容器属于本次挂载，无论是否仍持有共享渲染器都要移除，避免残留 DOM 堆积
          labelHost.remove();
          svgHost.remove();
        },
      };
    },
  };
}
