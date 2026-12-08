import type * as THREE from 'three';

/** 全站 65 个实验的规范路由 slug（与 site.js 目录严格一致） */
export type LabSlug =
  // 7a (22)
  | 'solar' | 'shape' | 'globe' | 'rotation' | 'revolution'
  | 'scale' | 'legend' | 'contour' | 'profile' | 'mapchoice'
  | 'world' | 'drift' | 'plates'
  | 'weather' | 'altitude' | 'rain' | 'climate' | 'zones'
  | 'people' | 'language' | 'settlement' | 'tshirt'
  // 7b (14)
  | 'asia' | 'asiarivers' | 'asiapop'
  | 'japan' | 'malacca' | 'india' | 'russia'
  | 'mideast' | 'westeurope' | 'savanna' | 'australia'
  | 'usfarm' | 'rainforest' | 'antarctica'
  // 8a (15)
  | 'territory' | 'provinces' | 'huline' | 'ethnic'
  | 'steps' | 'isotherm' | 'monsoon' | 'rivers'
  | 'resources' | 'landuse' | 'water'
  | 'transport' | 'ricewheat' | 'industry' | 'typhoon'
  // 8b (14)
  | 'regions'
  | 'north' | 'northeast' | 'loess' | 'beijing'
  | 'south' | 'delta' | 'hkmacao' | 'taiwan'
  | 'northwest' | 'tarim'
  | 'plateau' | 'sanjiang' | 'chinaworld';

/** 5 个纯 2D 实验（无 3D 剧场） */
export type Pure2DLabSlug = 'shape' | 'scale' | 'legend' | 'profile' | 'mapchoice';

/** 60 个具备 3D 场景的实验 */
export type Scene3DLabSlug = Exclude<LabSlug, Pure2DLabSlug>;

/** 3D 剧场生命周期阶段（对应 .theater.ph-* CSS 类名） */
export type TheaterPhase = 'load' | 'enter' | 'open' | 'closing';

/** 底部图例条目：[文案, 颜色值, 样式类型] */
export type LegendItem = readonly [label: string, color: string, kind?: 'line' | 'dash' | 'dot' | 'fill' | string];

/** 3D 底部视角按钮：[视角 key, 桌面长标签, 窄屏短标签?] */
export type TheaterViewOption = readonly [key: string, label: string, shortLabel?: string];

/** 3D 底部主播放/形变切换按钮配置 */
export interface TheaterPlayConfig<TState extends BaseLab3DState = BaseLab3DState> {
  isActive: (state: TState) => boolean;
  labels: readonly [offLabel: string, onLabel: string];
  title: string;
  toggle: (engine: LabEngine3DBridge<TState>) => void;
}

/** 所有实验状态引擎向 3D 剧场暴露的基础共享状态字段 */
export interface BaseLab3DState {
  /** 当前知识点步骤索引（0-based） */
  step: number;
  /** 3D 剧场是否打开 */
  full: boolean;
  /** 是否正在执行退场关闭动画 */
  closing: boolean;
  /** 右侧控制台是否展开 */
  panel: boolean;
  /** 教师提示抽屉是否打开 */
  teachVisible: boolean;
  /** 当前激活的预设视角 key（如 'front' | 'north' | 'south' | 'side' | 'tilt' | 'top' 等） */
  view: string;
  /** 用户是否已手动拖离预设视角 */
  freeCam: boolean;
  /** 每次点击视角按钮递增，触发 3D 相机平滑飞向对应预设 */
  viewSeq: number;
  /** 每次点击复位按钮递增，触发 3D 相机回位 */
  resetSeq: number;
  /** 当前步骤的图例条目 */
  legend: ReadonlyArray<LegendItem>;
  /** 播放/旋转/形态切换等可选通用标志 */
  spin?: boolean;
  play?: boolean;
  pop?: boolean;
  /** 扩展任意实验特定参数（如 lat/lon/water/month/year/secLat/country/mode 等） */
  [key: string]: unknown;
}

/** 2D 书页投影视图快照（用于 2D -> 3D 无缝对齐起飞动画） */
export interface BookViewSnapshot {
  az: number;
  el: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
  s: number;
}

/** 2D 伴生纸面小地图绘制返回的归一化裁切框（用于 /contour 等沙盘桌边纸图） */
export interface PaintedMapRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * 编程助手的实验状态引擎传递给 3D 场景与 Theater3D 的标准桥接接口。
 * 3D 场景通过 `engine.state` 读取最新状态，通过回调方法通知 UI/状态更新。
 */
export interface LabEngine3DBridge<TState extends BaseLab3DState = BaseLab3DState> {
  readonly state: TState;
  /** 订阅状态变更（可选，3D 场景也可按 rAF 轮询 state） */
  subscribe?: (listener: (state: TState) => void) => () => void;
  /** 进入/退出 3D 全屏时暂停或恢复底层 2D Canvas rAF 以省电 */
  setPaused2d: (paused: boolean) => void;
  /** 3D 退场动画完成后由 3D 场景回调，通知外壳卸载 Portal */
  finishClose: () => void;
  /** 触发关闭 3D 剧场（进入 closing 阶段） */
  closeFull: () => void;
  /** 展开/收起右侧控制台 */
  togglePanel: (open?: boolean) => void;
  /** 切换知识点步骤 */
  goStep: (stepIndex: number) => void;
  /** 切换相机预设视角 */
  setView: (viewKey: string) => void;
  /** 复位当前实验及视角 */
  reset: () => void;
  /** 用户手动拖拽相机离开预设视角时调用 */
  leaveView: () => void;
  /** 关闭教师提示抽屉 */
  closeTeacher: () => void;
  /** 播放/转动/形态主开关（可选） */
  toggleSpin?: () => void;
  togglePlay?: () => void;
  togglePop?: () => void;

  // --- 特定交互回调（由支持对应交互的实验引擎实现） ---
  /** /globe 等球体类实验：手指按住地球仪自转与点击落钉 */
  spinStart?: () => void;
  spinBy?: (deltaLonDeg: number) => void;
  spinEnd?: (withInertia: boolean) => void;
  tapAt?: (lonDeg: number, latDeg: number) => void;
  turnTo?: (lonDeg: number, durationMs?: number) => void;

  /** /contour 等地形类实验：拖拽小旗、点击量海拔、点击山体部位、伴生地图 */
  bookView?: () => BookViewSnapshot;
  paintMap?: (canvas: HTMLCanvasElement) => PaintedMapRect;
  setFlagAt?: (flagKey: 'A' | 'B', uv: readonly [number, number] | null, release?: boolean) => void;
  probeAt?: (uv: readonly [number, number]) => void;
  pickPart?: (partKey: string) => void;

  /** 通用区域/沙盘 3D 拾取（如 /malacca 等点击国家/城市/地标/剖面位置） */
  pickAt3d?: (lonOrX: number, latOrZ: number, hitId?: string) => void;
  /** 通用键值状态更新（用于 3D 内交互反向同步 UI 滑块/选中项） */
  patchState?: (partial: Partial<TState>) => void;
}

/** Theater3D 传给 Scene3DModule.mountScene 的挂载上下文 */
export interface Scene3DMountContext<TState extends BaseLab3DState = BaseLab3DState> {
  /** 3D 视口容器 .th-win（canvas.th-gl 插入在 .th-vig 之前） */
  win: HTMLElement;
  /** 3D 悬浮 DOM 标签容器 .th-labels */
  layer: HTMLElement;
  /** 3D 引线与矢量叠加层 .th-svg */
  svg: SVGSVGElement;
  /** 书页内 2D 舞台元素 .stage（用于无缝对位起飞与退场） */
  bookStage: HTMLElement;
  /** 实验状态与控制桥接 */
  engine: LabEngine3DBridge<TState>;
  /** 通知 Theater3D 当前阶段变化 */
  onPhase: (phase: TheaterPhase) => void;
}

/** 已挂载的 3D 场景实例句柄 */
export interface Scene3DHandle {
  /** 启动入场（book-lift + watercolor bloom）动画 */
  open: () => void;
  /** 启动退场动画，结束后务必调用 done() */
  close: (done: () => void) => void;
  /** 立即停止 rAF、解绑事件、释放局部监听并恢复 DOM 样式 */
  destroy: () => void;
}

/** Pattern A：顶层 3D 场景模块标准接口（每个 3D 场景文件默认/命名导出） */
export interface Scene3DModule<TState extends BaseLab3DState = BaseLab3DState> {
  /** 可选阶段预热（编译着色器、构建高模/贴图，支持空闲静默预热） */
  prepareStage: (options?: { idle?: boolean }) => Promise<unknown>;
  /** 挂载 3D 场景到 Theater3D 容器 */
  mountScene: (ctx: Scene3DMountContext<TState>) => Promise<Scene3DHandle>;
}

/** Pattern B：区域/沙盘 3D 世界相机约束 */
export interface World3DCameraSpec {
  fov: number;
  near: number;
  far: number;
  dist: readonly [min: number, max: number];
  el: readonly [minDeg: number, maxDeg: number];
  az: readonly [minDeg: number, maxDeg: number];
  pan?: number;
  panMode?: 'ground' | 'screen';
}

/** Pattern B：区域/沙盘 3D 相机目标位姿 */
export interface World3DPose {
  target: THREE.Vector3;
  az: number;
  el: number;
  dist: number;
}

/** Pattern B：3D 标签层投影辅助器（由 worldHost 注入给 World3D.labels） */
export interface World3DLabelHelper {
  readonly VW: number;
  readonly VH: number;
  readonly fs: number;
  /** 将三维世界坐标投影为屏幕像素 [x, y, ndcZ]；在相机后方返回 null */
  scr: (worldPos: THREE.Vector3) => { x: number; y: number; z: number } | null;
  hand: (id: string, text: string, x: number, y: number, opts?: Record<string, unknown>) => void;
  tag: (id: string, text: string, x: number, y: number, opts?: Record<string, unknown>) => number | null;
  dotAt: (id: string, x: number, y: number, opacity?: number) => void;
  line: (id: string, pts: ReadonlyArray<readonly [number, number]>, opts?: Record<string, unknown>) => void;
  head: (id: string, x: number, y: number, angleRad: number, size: number, color: string, opacity?: number) => void;
  note: (id: string, x0: number, y0: number, x1: number, y1: number, text: string, opts?: Record<string, unknown>) => void;
}

/**
 * Pattern B：区域/主题沙盘 3D 世界定义（对齐原站 sea-CqdIyIsp.js 的 buildSeaWorld 返回结构）。
 * 配合 `src/components/three/worldHost.ts` 复用统一的书房过渡、轨道/平移/捏合手势与标注系统。
 */
export interface World3DDefinition<TState extends BaseLab3DState = BaseLab3DState> {
  scene: THREE.Scene;
  exposure: number;
  style?: { sky?: string; bgTop?: string; bgBottom?: string };
  cam: World3DCameraSpec;
  clampCam?: (camPos: THREE.Vector3, target: THREE.Vector3) => void;
  poseKey?: (state: TState) => string;
  cutOnPose?: boolean;
  pose: (state: TState, viewKey: string) => World3DPose;
  update: (state: TState, dtSec: number, elapsedSec: number) => void;
  labels?: (helper: World3DLabelHelper, state: TState, alpha: number) => void;
  pick?: (raycaster: THREE.Raycaster, state: TState, engine: LabEngine3DBridge<TState>) => void;
  hover?: (raycaster: THREE.Raycaster, state: TState) => boolean;
  dispose?: () => void;
}

/** Pattern C：赛璐璐离屏 3D 建筑/民俗/景观插画板服务接口（对齐原站 plateGL-BHycAYOT.js） */
export interface PlateGLModelSpec {
  key: string;
  cam: { pos: readonly [number, number, number]; at: readonly [number, number, number]; fov?: number };
  sun: readonly [number, number, number];
  ground?: string;
  holes?: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
  look?: {
    ground?: string;
    sunColor?: string;
    sun?: number;
    shadowSpan?: number;
    sky?: string;
    bounce?: string;
    hemi?: number;
    fog?: string;
    fogNear?: number;
    fogFar?: number;
  };
  parts: ReadonlyArray<unknown>;
  more?: ReadonlyArray<unknown>;
  props: ReadonlyArray<Record<string, unknown>>;
  hills?: ReadonlyArray<Record<string, unknown>>;
  grass?: ReadonlyArray<Record<string, unknown>>;
  water?: { y: number; poly: ReadonlyArray<readonly [number, number]> };
}

export interface PlateGLRenderResult {
  canvas: HTMLCanvasElement;
  project: (worldPt: readonly [number, number, number]) => readonly [number, number, number];
  sunXY?: readonly [number, number, number];
  side?: 1 | -1;
  hz?: number;
}

export interface PlateGLService {
  glOK: () => boolean;
  sceneReady: (model: PlateGLModelSpec) => boolean;
  warmScene: (model: PlateGLModelSpec) => void;
  renderPlate: (
    model: PlateGLModelSpec,
    width: number,
    height: number,
    dpr: number,
    drawSky: (ctx: CanvasRenderingContext2D, rect: readonly [number, number, number, number], horizonY: number, sunSide: 1 | -1) => void
  ) => PlateGLRenderResult;
  renderPlateInk?: (
    model: PlateGLModelSpec,
    width: number,
    height: number,
    dpr: number,
    style?: Record<string, unknown>
  ) => PlateGLRenderResult;
}

/** 3D 场景全局注册表契约（src/scenes3d/registry.ts 必须完整导出） */
export interface Scene3DRegistry {
  /** 判断指定实验是否拥有 3D 场景 */
  hasScene3D: (slug: LabSlug) => slug is Scene3DLabSlug;
  /** 按需懒加载指定实验的 3D 场景模块 */
  loadScene3D: <TState extends BaseLab3DState = BaseLab3DState>(
    slug: Scene3DLabSlug
  ) => Promise<Scene3DModule<TState>>;
  /** 空闲预热指定实验的 3D 舞台 */
  preloadScene3D: (slug: Scene3DLabSlug, options?: { idle?: boolean }) => Promise<void>;
  /** 获取已实现（非占位）的 3D 场景 slug 列表，用于联调验收覆盖率统计 */
  getImplementedSceneSlugs: () => ReadonlyArray<Scene3DLabSlug>;
}
