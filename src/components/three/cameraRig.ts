/**
 * 相机手势控制器（对应原站 lab-B-6R-7gt.js 的两套控制器）。
 *
 * - `createScreenPanZoom`：用于 /globe、/contour 这类靠投影矩阵偏移实现 2D→3D 无缝对位起飞的场景；
 * - `createWorldPanZoom`：用于全部区域/地形/微缩沙盘（Pattern B），支持轨道旋转、地面/屏幕平移、
 *   朝鼠标落点缩放、双指捏合、Safari 触控板手势、双击复位与阻尼惯性。
 */
import * as THREE from 'three';
import type { World3DCameraSpec } from '@/contracts/scene3d';

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/** 滚轮/触控板 → 缩放倍率 */
export function wheelScale(event: WheelEvent): number {
  let delta = event.deltaY;
  if (event.deltaMode === 1) delta *= 16;
  else if (event.deltaMode === 2) delta *= 400;
  if (event.ctrlKey) delta *= 3;
  return Math.exp(-delta * 0.0022);
}

/** 工具栏是否处于「移」模式（Theater3D 会给 .theater 加 .panmode） */
export function theaterPanMode(): boolean {
  return typeof document !== 'undefined' && document.querySelector('.theater.panmode') !== null;
}

// ───────────────────────── Pattern A：屏幕空间平移/缩放 ─────────────────────────
export interface ScreenPanGoal {
  zoom: number;
  px: number;
  py: number;
}

export interface ScreenPanZoomOptions {
  /** 目标值（由场景在帧循环里做阻尼逼近） */
  goal: ScreenPanGoal;
  /** 场景中心在屏幕上的位置（缩放锚点） */
  pivot: () => readonly [number, number];
  /** 可平移的内容尺寸 */
  area: () => readonly [number, number];
  zoomRange?: readonly [number, number];
}

export interface ScreenPanZoom {
  /** 右键 / 中键 / Shift+拖 视为平移 */
  isPan: (event: PointerEvent | MouseEvent) => boolean;
  /** 工具栏「移」模式 */
  panMode: () => boolean;
  pan: (dx: number, dy: number) => void;
  /** 以屏幕点 (cx, cy) 为锚点缩放 */
  about: (scale: number, cx: number, cy: number) => void;
  /** 判定「轻点」的容差（像素） */
  slop: (event: PointerEvent) => number;
  reset: () => void;
}

export function createScreenPanZoom({ goal, pivot, area, zoomRange = [1, 1] }: ScreenPanZoomOptions): ScreenPanZoom {
  const [minZoom, maxZoom] = zoomRange;
  const clampPan = (): void => {
    const [width, height] = area();
    goal.px = clamp(goal.px, -width / 2, width / 2);
    goal.py = clamp(goal.py, -height / 2, height / 2);
  };
  return {
    isPan: (event) => event.button === 2 || event.button === 1 || event.shiftKey,
    panMode: theaterPanMode,
    pan(dx, dy) {
      goal.px += dx;
      goal.py += dy;
      clampPan();
    },
    about(scale, cx, cy) {
      if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(goal.zoom) || goal.zoom <= 0) return;
      const [px, py] = pivot();
      const next = clamp(goal.zoom * scale, minZoom, maxZoom);
      const k = next / goal.zoom;
      if (!Number.isFinite(k) || k === 1) return;
      goal.px = (cx - px) * (1 - k) + goal.px * k;
      goal.py = (cy - py) * (1 - k) + goal.py * k;
      goal.zoom = next;
      clampPan();
    },
    slop: (event) => (event.pointerType === 'mouse' ? 4 : 10),
    reset() {
      goal.zoom = 1;
      goal.px = 0;
      goal.py = 0;
    },
  };
}

// ───────────────────────── Pattern B：世界空间轨道 + 平移 + 缩放 ─────────────────────────
export interface WorldPoseState {
  az: number;
  el: number;
  dist: number;
  target: THREE.Vector3;
}

export interface WorldPanZoomOptions {
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  spec: World3DCameraSpec;
  /** 当前位姿（会被控制器就地更新） */
  pose: WorldPoseState;
  /** 地面高度（ground 平移与落点缩放用） */
  groundY?: number;
  /** 阻尼时间常数（秒） */
  tau?: number;
  /** 用户手动操作时回调（用于 leaveView） */
  onUserInput?: () => void;
  /** 双击空白处回调（平滑复位） */
  onDoubleClick?: () => void;
  /** 是否允许平移（工具栏「移」模式时单指也平移） */
  panMode?: () => boolean;
  signal?: AbortSignal;
}

export interface WorldPanZoom {
  /** 每帧调用：阻尼逼近目标位姿并写回相机 */
  update: (dtSec: number) => boolean;
  /** 平滑飞向目标位姿 */
  flyTo: (pose: Partial<WorldPoseState>, durationMs?: number) => void;
  /** 立即设置（无动画） */
  set: (pose: Partial<WorldPoseState>) => void;
  /** 当前是否仍在动画/惯性中 */
  readonly busy: boolean;
  dispose: () => void;
}

type DragKind = 'orbit' | 'pan' | 'pinch' | null;

export function createWorldPanZoom(options: WorldPanZoomOptions): WorldPanZoom {
  const { canvas, camera, spec, pose } = options;
  const groundY = options.groundY ?? 0;
  const tau = options.tau ?? 0.09;
  const goal: WorldPoseState = { az: pose.az, el: pose.el, dist: pose.dist, target: pose.target.clone() };
  let velocityAz = 0;
  let velocityEl = 0;
  let fly: { from: WorldPoseState; to: WorldPoseState; t0: number; dur: number } | null = null;
  let dirty = false;

  const pointers = new Map<number, { x: number; y: number }>();
  let drag: DragKind = null;
  let dragStart = { x: 0, y: 0, t: 0 };
  let pinchDist = 0;
  let pinchMid = { x: 0, y: 0 };
  let panGrab: {
    point: THREE.Vector3;
    target: THREE.Vector3;
    camPos: THREE.Vector3;
    invProj: THREE.Matrix4;
    matWorld: THREE.Matrix4;
    hasGround: boolean;
  } | null = null;
  const scratchOrigin = new THREE.Vector3();
  const scratchDir = new THREE.Vector3();
  const scratchUnproject = new THREE.Vector3();
  const scratchHit = new THREE.Vector3();
  const scratchDelta = new THREE.Vector3();
  const scratchPanDelta = new THREE.Vector3();
  const scratchRight = new THREE.Vector3();
  const scratchUp = new THREE.Vector3();
  const listeners: Array<() => void> = [];
  const controller = new AbortController();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  const signal = controller.signal;

  const on = <K extends keyof HTMLElementEventMap>(
    target: HTMLElement | Document | Window,
    type: K | string,
    handler: (event: never) => void,
    extra: AddEventListenerOptions = {},
  ): void => {
    target.addEventListener(type, handler as EventListener, { ...extra, signal });
    listeners.push(() => target.removeEventListener(type, handler as EventListener, extra));
  };

  const clampTarget = (v: THREE.Vector3): void => {
    if (!Number.isFinite(v.x)) v.x = 0;
    if (!Number.isFinite(v.y)) v.y = 0;
    if (!Number.isFinite(v.z)) v.z = 0;
    if (spec.pan) {
      const limit = spec.pan;
      v.x = clamp(v.x, -limit, limit);
      v.z = clamp(v.z, -limit, limit);
    }
  };

  const rayFromScreen = (
    clientX: number,
    clientY: number,
    frozen?: { camPos: THREE.Vector3; invProj: THREE.Matrix4; matWorld: THREE.Matrix4 },
  ): { origin: THREE.Vector3; dir: THREE.Vector3 } => {
    const rect = canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2;
    if (frozen) {
      scratchOrigin.copy(frozen.camPos);
      scratchUnproject.set(ndcX, ndcY, 0.5).applyMatrix4(frozen.invProj).applyMatrix4(frozen.matWorld);
    } else {
      scratchOrigin.copy(camera.position);
      scratchUnproject.set(ndcX, ndcY, 0.5).unproject(camera);
    }
    scratchDir.copy(scratchUnproject).sub(scratchOrigin).normalize();
    return { origin: scratchOrigin, dir: scratchDir };
  };

  const groundPoint = (
    clientX: number,
    clientY: number,
    frozen?: { camPos: THREE.Vector3; invProj: THREE.Matrix4; matWorld: THREE.Matrix4 },
  ): THREE.Vector3 | null => {
    rayFromScreen(clientX, clientY, frozen);
    if (Math.abs(scratchDir.y) < 1e-4) return null;
    const t = (groundY - scratchOrigin.y) / scratchDir.y;
    if (!Number.isFinite(t) || t <= 0) return null;
    scratchHit.copy(scratchOrigin).addScaledVector(scratchDir, t);
    return scratchHit;
  };

  const applyCamera = (): void => {
    if (!Number.isFinite(pose.az)) pose.az = 0;
    if (!Number.isFinite(pose.el)) pose.el = clamp(30, spec.el[0], spec.el[1]);
    if (!Number.isFinite(pose.dist) || pose.dist <= 0) pose.dist = spec.dist[0];
    pose.dist = clamp(pose.dist, Math.max(0.01, spec.dist[0]), spec.dist[1]);
    clampTarget(pose.target);
    const az = (pose.az * Math.PI) / 180;
    const el = (pose.el * Math.PI) / 180;
    camera.position.set(
      pose.target.x + Math.cos(el) * Math.sin(az) * pose.dist,
      pose.target.y + Math.sin(el) * pose.dist,
      pose.target.z + Math.cos(el) * Math.cos(az) * pose.dist,
    );
    camera.lookAt(pose.target);
    camera.updateMatrixWorld();
  };

  const zoomAbout = (scale: number, clientX: number, clientY: number): void => {
    if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(goal.dist) || goal.dist <= 0) return;
    const next = clamp(goal.dist * scale, Math.max(0.01, spec.dist[0]), spec.dist[1]);
    const k = next / goal.dist;
    if (!Number.isFinite(k) || k === 1) return;
    const hit = groundPoint(clientX, clientY);
    goal.dist = next;
    if (hit) {
      scratchDelta.copy(goal.target).sub(hit);
      goal.target.copy(hit).addScaledVector(scratchDelta, k);
      clampTarget(goal.target);
    }
    dirty = true;
  };

  const startPan = (clientX: number, clientY: number): void => {
    const point = groundPoint(clientX, clientY);
    if (!point && spec.panMode !== 'screen') {
      panGrab = null;
      return;
    }
    panGrab = {
      point: point ? scratchHit.clone() : new THREE.Vector3(),
      target: goal.target.clone(),
      camPos: camera.position.clone(),
      invProj: camera.projectionMatrixInverse.clone(),
      matWorld: camera.matrixWorld.clone(),
      hasGround: point !== null,
    };
  };

  const movePan = (clientX: number, clientY: number): void => {
    if (!panGrab) return;
    if (spec.panMode === 'screen' || !panGrab.hasGround) {
      const rect = canvas.getBoundingClientRect();
      const k = (2 * goal.dist * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, rect.height);
      scratchRight.setFromMatrixColumn(panGrab.matWorld, 0);
      scratchUp.setFromMatrixColumn(panGrab.matWorld, 1);
      const dx = clientX - dragStart.x;
      const dy = clientY - dragStart.y;
      goal.target.copy(panGrab.target).addScaledVector(scratchRight, -dx * k).addScaledVector(scratchUp, dy * k);
    } else {
      const point = groundPoint(clientX, clientY, panGrab);
      if (!point) return;
      goal.target.copy(panGrab.target).sub(scratchPanDelta.copy(point).sub(panGrab.point));
    }
    clampTarget(goal.target);
    dirty = true;
  };

  const touchUser = (): void => {
    fly = null;
    dirty = true;
    options.onUserInput?.();
  };

  on(canvas, 'pointerdown', (event: PointerEvent) => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture?.(event.pointerId);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      drag = 'pinch';
      pinchDist = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
      pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      touchUser();
      return;
    }
    dragStart = { x: event.clientX, y: event.clientY, t: performance.now() };
    const wantsPan = event.button === 2 || event.button === 1 || event.shiftKey || (options.panMode?.() ?? false);
    drag = wantsPan ? 'pan' : 'orbit';
    if (wantsPan) {
      if (event.button === 1) event.preventDefault();
      startPan(event.clientX, event.clientY);
      canvas.classList.add('grabbing', 'panning');
    } else {
      canvas.classList.add('grabbing');
    }
    velocityAz = 0;
    velocityEl = 0;
    touchUser();
  });

  on(canvas, 'pointermove', (event: PointerEvent) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (drag === 'pinch' && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const distance = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      zoomAbout(pinchDist / distance, mid.x, mid.y);
      if (panGrab) movePan(mid.x, mid.y);
      else startPan(mid.x, mid.y);
      pinchDist = distance;
      pinchMid = mid;
      return;
    }
    if (drag === 'pan') {
      movePan(event.clientX, event.clientY);
      return;
    }
    if (drag === 'orbit') {
      const dx = event.clientX - previous.x;
      const dy = event.clientY - previous.y;
      const nextAz = clamp(goal.az - dx * 0.28, spec.az[0], spec.az[1]);
      const nextEl = clamp(goal.el + dy * 0.22, spec.el[0], spec.el[1]);
      velocityAz = nextAz - goal.az;
      velocityEl = nextEl - goal.el;
      goal.az = nextAz;
      goal.el = nextEl;
      dirty = true;
    }
  });

  const endDrag = (event: PointerEvent): void => {
    if (!pointers.delete(event.pointerId)) return;
    canvas.classList.remove('grabbing', 'panning');
    if (pointers.size === 0) {
      drag = null;
      panGrab = null;
      if (performance.now() - dragStart.t > 120) {
        velocityAz = 0;
        velocityEl = 0;
      }
    } else if (pointers.size === 1) {
      const [rest] = [...pointers.values()];
      dragStart = { x: rest.x, y: rest.y, t: performance.now() };
      drag = 'orbit';
      panGrab = null;
    }
  };
  on(canvas, 'pointerup', endDrag);
  on(canvas, 'pointercancel', endDrag);
  on(canvas, 'contextmenu', (event: Event) => event.preventDefault());
  on(canvas, 'dblclick', (event: MouseEvent) => {
    options.onDoubleClick?.();
    void event;
  });
  on(
    canvas,
    'wheel',
    (event: WheelEvent) => {
      event.preventDefault();
      touchUser();
      zoomAbout(wheelScale(event), event.clientX, event.clientY);
    },
    { passive: false },
  );

  // Safari 触控板捏合
  let gestureStartDist = 0;
  on(document, 'gesturestart', (event: Event) => {
    const gesture = event as unknown as { scale?: number; preventDefault?: () => void };
    gesture.preventDefault?.();
    gestureStartDist = gesture.scale ?? 1;
    touchUser();
  });
  on(document, 'gesturechange', (event: Event) => {
    const gesture = event as unknown as { scale?: number; clientX?: number; clientY?: number; preventDefault?: () => void };
    gesture.preventDefault?.();
    const scale = gesture.scale ?? 1;
    const rect = canvas.getBoundingClientRect();
    const cx = gesture.clientX ?? rect.left + rect.width / 2;
    const cy = gesture.clientY ?? rect.top + rect.height / 2;
    zoomAbout(gestureStartDist / Math.max(0.01, scale), cx, cy);
    gestureStartDist = scale;
  });

  return {
    get busy() {
      return dirty || fly !== null;
    },
    update(dtSec: number): boolean {
      if (fly) {
        const t = clamp((performance.now() - fly.t0) / fly.dur, 0, 1);
        const eased = t * t * (3 - 2 * t);
        pose.az = fly.from.az + (fly.to.az - fly.from.az) * eased;
        pose.el = fly.from.el + (fly.to.el - fly.from.el) * eased;
        pose.dist = fly.from.dist + (fly.to.dist - fly.from.dist) * eased;
        pose.target.lerpVectors(fly.from.target, fly.to.target, eased);
        if (t >= 1) fly = null;
        applyCamera();
        return true;
      }
      // 惯性：松手后继续滑行并指数衰减
      if (drag === null && (Math.abs(velocityAz) > 1e-3 || Math.abs(velocityEl) > 1e-3)) {
        goal.az = clamp(goal.az + velocityAz, spec.az[0], spec.az[1]);
        goal.el = clamp(goal.el + velocityEl, spec.el[0], spec.el[1]);
        const decay = Math.exp(-dtSec / 0.18);
        velocityAz *= decay;
        velocityEl *= decay;
        dirty = true;
      }
      const k = 1 - Math.exp(-dtSec / tau);
      let moved = false;
      const step = (current: number, target: number): number => {
        const delta = target - current;
        if (Math.abs(delta) < 1e-4) return target;
        moved = true;
        return current + delta * k;
      };
      if (spec.pan) {
        clampTarget(goal.target);
      }
      pose.az = step(pose.az, goal.az);
      pose.el = step(pose.el, goal.el);
      pose.dist = step(pose.dist, goal.dist);
      scratchPanDelta.copy(goal.target).sub(pose.target);
      if (scratchPanDelta.lengthSq() > 1e-8) {
        pose.target.addScaledVector(scratchPanDelta, k);
        moved = true;
      }
      if (moved) {
        applyCamera();
        dirty = true;
        return true;
      }
      dirty = false;
      return false;
    },
    flyTo(next, durationMs = 900) {
      const target = next.target ? next.target.clone() : goal.target.clone();
      clampTarget(target);
      const to: WorldPoseState = {
        az: next.az !== undefined && Number.isFinite(next.az) ? next.az : goal.az,
        el: next.el !== undefined && Number.isFinite(next.el) ? clamp(next.el, spec.el[0], spec.el[1]) : goal.el,
        dist:
          next.dist !== undefined && Number.isFinite(next.dist) && next.dist > 0
            ? clamp(next.dist, Math.max(0.01, spec.dist[0]), spec.dist[1])
            : goal.dist,
        target,
      };
      fly = {
        from: { az: pose.az, el: pose.el, dist: pose.dist, target: pose.target.clone() },
        to,
        t0: performance.now(),
        dur: Math.max(1, durationMs),
      };
      goal.az = to.az;
      goal.el = to.el;
      goal.dist = to.dist;
      goal.target.copy(to.target);
      velocityAz = 0;
      velocityEl = 0;
      dirty = true;
    },
    set(next) {
      if (next.az !== undefined && Number.isFinite(next.az)) pose.az = goal.az = next.az;
      if (next.el !== undefined && Number.isFinite(next.el)) pose.el = goal.el = clamp(next.el, spec.el[0], spec.el[1]);
      if (next.dist !== undefined && Number.isFinite(next.dist) && next.dist > 0) {
        pose.dist = goal.dist = clamp(next.dist, Math.max(0.01, spec.dist[0]), spec.dist[1]);
      }
      if (next.target) {
        pose.target.copy(next.target);
        clampTarget(pose.target);
        goal.target.copy(pose.target);
      }
      fly = null;
      velocityAz = 0;
      velocityEl = 0;
      applyCamera();
      dirty = true;
    },
    dispose() {
      controller.abort();
      for (const off of listeners) off();
      listeners.length = 0;
      pointers.clear();
      canvas.classList.remove('grabbing', 'panning');
    },
  };
}
