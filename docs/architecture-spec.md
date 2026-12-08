# 1:1 全站复刻架构规格书（Architecture Spec）

> **工程目录**：`D:\wk\geo-liziwuli-clone`  
> **目标**：100% 全站复刻 `https://geo.liziwuli.com/`（粒子先生的地理小册），涵盖首页、协议页、PWA 离线壳、暗/亮双主题、65 张手绘书页插图、**全部 4 册 65 个交互实验（60 个 3D+2D + 5 个纯 2D）**。  
> **协作角色**：
> - **主控（77）**：契约治理、阶段联调、全量 65 课验收。
> - **编程助手（Codex CLI）**：工程脚手架、设计系统、首页/目录/协议页、共用书册壳与 2D/D3/SVG 交互实验、全部 65 课状态引擎与右侧控制台。
> - **3D 视觉助手（Pi）**：共用 Three.js 书房/地形/赛璐璐插画引擎，以及全部 60 个 3D 交互实验场景与三维手势/着色器。

---

## 1. 技术栈与完整依赖清单

### 1.1 运行时与构建栈（与原站 REA 指纹 1:1 对齐）

- **前端框架**：React 19 + TypeScript 5.8（严格模式 `strict: true`）
- **构建工具**：Vite 6（单页 SPA + 路由按需代码分割，完美支持 `/`, `/agreement`, `/{slug}` 干净路由及 `/lab-{slug}.html` 兼容重定向，避免 65 份重复 HTML 模板维护负担，同时产出与原站一致的 URL 体验与 PWA `sw.js` 离线能力）
- **3D 渲染**：Three.js (`three` + `@types/three`，直接复用 Three.js addons：`RoundedBoxGeometry`, `RoomEnvironment`, `Sky`, `BufferGeometryUtils`, `Reflector`)
- **2D 地理与等值线**：`d3-geo`, `d3-contour`, `d3-array`, `topojson-client`, `world-atlas`
- **路由**：`react-router-dom` v7（`BrowserRouter` + `lazy()` 按实验分块加载）
- **图标/手绘**：零外部图标库依赖，全部采用原生内联 SVG 与自研手绘原语引擎 `src/utils/draw.ts`（1:1 复刻原站 `draw-CxnKbJkS.js`）
- **离线与 PWA**：原生 `public/manifest.webmanifest` + `public/sw.js`（缓存所有静态构建产物与本地地理数据，支持无后端 100% 离线运行）
- **测试与校验**：`vitest` + `@testing-library/react` + `typescript` (`tsc --noEmit`) + Playwright 端到端冒烟

### 1.2 `package.json` 精确依赖清单

```json
{
  "name": "geo-liziwuli-clone",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "d3-array": "^3.2.4",
    "d3-contour": "^4.0.2",
    "d3-geo": "^3.1.1",
    "react": "^19.1.0",
    "react-dom": "^19.1.0",
    "react-router-dom": "^7.5.0",
    "three": "^0.176.0",
    "topojson-client": "^3.1.0",
    "world-atlas": "^2.0.2"
  },
  "devDependencies": {
    "@types/d3-array": "^3.2.1",
    "@types/d3-contour": "^4.0.2",
    "@types/d3-geo": "^3.1.0",
    "@types/node": "^22.14.0",
    "@types/react": "^19.1.0",
    "@types/react-dom": "^19.1.0",
    "@types/three": "^0.176.0",
    "@types/topojson-client": "^3.1.2",
    "@vitejs/plugin-react": "^4.4.1",
    "typescript": "^5.8.2",
    "vite": "^6.3.2",
    "vitest": "^3.1.1"
  }
}
```

> **版本说明**：原站观测到 React `19.x` 与 Three.js `r187`；本地 npm 使用最新稳定版 `three@^0.176.0`（若 npm 已有 `0.187.x` 可升至匹配，关键 API `WebGLRenderer`, `PMREMGenerator`, `RoomEnvironment`, `Sky`, `BufferGeometryUtils`, `MeshPhysicalMaterial`, `MeshToonMaterial`, `ACESFilmicToneMapping`, `PCFSoftShadowMap`, `DataUtils.toHalfFloat` 在 `0.176+` 均完全一致）。

---

## 2. 严格文件所有权边界（零冲突并行规则）

为确保「编程助手（Codex CLI）」与「3D 视觉助手（Pi）」在同一个 git 仓库中完全并行工作、绝不互相覆盖文件，实施**硬路径隔离**：

| 路径范围 | 唯一所有者 | 权限说明 |
| --- | --- | --- |
| **`src/scenes3d/**`** | **3D 视觉助手（Pi）** | 全部 60 个实验的 3D 场景实现及 `src/scenes3d/registry.ts`。编程助手**严禁修改**。 |
| **`src/components/three/**`** | **3D 视觉助手（Pi）** | 共享 Three.js 书房环境 `room3d.ts`、区域沙盘宿主 `worldHost.ts`、赛璐璐插画渲染器 `plateGL.ts`、3D 标签防遮挡层 `labelLayer.ts`、相机手势控制器 `cameraRig.ts`、公共着色器/纹理/道具库。编程助手**严禁修改**。 |
| **`src/contracts/scene3d.ts`** | **共享只读契约（主控 77 锁定）** | 由 Step 2 脚手架按本文第 4 节**一字不差**写入。双方仅可 `import type`，**严禁擅自修改**；如需新增字段必须向主控 77 提变更单。 |
| **其余所有文件**（`index.html`, `package.json`, `vite.config.ts`, `tsconfig.json`, `public/**`, `src/main.tsx`, `src/App.tsx`, `src/styles/**`, `src/data/**`, `src/utils/**`, `src/sheets/**`, `src/components/shell/**`, `src/components/lab/**`, `src/pages/**`, `src/labs/**`） | **编程助手（Codex CLI）** | 负责工程初始化、全局 CSS、首页/协议页/门禁展示、65 张 SVG 插图、共用书册与 3D 剧场 UI 外壳、全部 65 个实验的状态引擎 + 2D Canvas/D3/SVG 交互 + 控制台 + 教师提示。3D 助手**严禁修改**。 |

> **关键解耦机制**：
> 1. 编程助手在 `src/components/lab/Theater3D.tsx` 中通过 `import { loadScene3D, hasScene3D, preloadScene3D } from '@/scenes3d/registry'` 调用 3D 场景；在 Step 2 初始化时，先放置一个极简占位 `src/scenes3d/registry.ts`（导出符合 `Scene3DRegistry` 签名的空实现，确保 Codex CLI 在 Pi 启动前即可通过 `tsc --noEmit` 与 `vite build`），随后该文件移交 Pi 独占维护并逐批注册全部 60 个 3D 场景！
> 2. 同样，若某些 2D 页需要调用 `PlateGLService`（赛璐璐离屏 3D 插画板），编程助手仅通过 `import { plateGLService } from '@/components/three/plateGL'`（初始化时提供同签名降级占位，由 Pi 替换为完整 WebGL 实现）调用。

---

## 3. 完整目录结构规划

```text
D:\wk\geo-liziwuli-clone\
├── .gitignore
├── index.html                          # 字体(npmmirror)、防闪烁主题脚本、@view-transition
├── package.json
├── tsconfig.json                       # path alias: "@/*": ["src/*"]
├── vite.config.ts                      # manualChunks: vendor-react / vendor-three / vendor-d3 / sheets-*
├── public/
│   ├── manifest.webmanifest            # PWA 完整配置 (fullscreen, #fbf7ec)
│   ├── sw.js                           # 本地离线缓存 Service Worker
│   ├── assets/
│   │   ├── img/                        # 站点 Logo、favicon-64、logo-180/192/512（可程序化生成或矢量转PNG）
│   │   ├── cursors/                    # 16 张手绘光标（8种 × 1x/2x PNG/SVG）
│   │   └── audio/                      # 联合国六语你好/谢谢合成或录制音频（供 language 实验）
├── docs/                               # 本次产出的 4 份架构与逆向规格书
│   ├── rea-evidence-report.md
│   ├── architecture-spec.md
│   ├── ui-pages-spec.md
│   └── 3d-scenes-spec.md
└── src/
    ├── main.tsx
    ├── App.tsx                         # BrowserRouter: /, /agreement, /:slug, /lab-:slug.html 重定向
    ├── contracts/
    │   └── scene3d.ts                  # ★ 不可变 TypeScript 跨助手契约（见第 4 节）
    ├── styles/
    │   ├── tokens.css                  # 明/暗主题变量、字体栈、纸纹/涂鸦背景、光标变量
    │   ├── home.css                    # 首页书桌、天空云影、Hero 发牌栈、目录双栏与卡片
    │   ├── lab.css                     # 双页书册、翻页/退场动效、2D放大灯箱(.mz)、3D剧场(.theater)、控制台(.cn)
    │   └── labs-extra.css              # 各课微调样式（如 /globe, /contour 等特化网格）
    ├── data/
    │   ├── catalog.ts                  # 4 册 23 单元 65 课完整元数据（含 bookColor/tint/unit/slug/sheet/points/play）
    │   ├── agreement.ts                # 会员服务协议 5 章全文（用于 /agreement 与本地展示）
    │   ├── island.ts                   # 一座小岛数学高度场 e(u,v) + 181×181 d3-contour 缓存 + 地标/剖面
    │   ├── geo/                        # world-atlas 110m 封装、中国34省简化边界、气候/人口/板块/铁路/河流静态数据
    │   │   ├── worldLand.ts
    │   │   ├── chinaProvinces.ts
    │   │   ├── climateData.ts
    │   │   ├── tectonicData.ts
    │   │   └── regionalDatasets.ts
    ├── utils/
    │   ├── storage.ts                  # geo-theme / geo-seen / geo-recent / session 滚动恢复
    │   ├── draw.ts                     # 1:1 复刻 draw-CxnKbJkS.js 手绘 SVG 原语库（等轴测建筑/树/人/云/太阳/标注）
    │   ├── handWobble.ts               # 1:1 复刻 bookOpen-B3RzuY8I.js 手绘抖动边框（FNV-1a + Mulberry32 SVG path）
    │   ├── bookTransition.ts           # View Transition + 回退动画(book-ready/emerge/recede)
    │   ├── idlePreload.ts              # 空闲 1200ms 后静默预热 3D 场景 (prepareStage({ idle: true }))
    │   └── touchGuard.ts               # 防手掌误触 (>64px) 与三指抑制
    ├── sheets/                         # 全部 65 张首页手绘书页插图(SHEETS) + 图标(ICONS)
    │   ├── index.ts                    # 统一注册表与按组懒加载
    │   ├── icons.ts                    # 全部手绘 24×24 SVG 图标字典
    │   ├── group1-core.ts              # home 主包 19 张核心插图
    │   ├── group2-7a-late.ts           # 7a 后半段（rain, zones, people, language, settlement, tshirt）
    │   ├── group3-7b-asia.ts           # 7b 亚洲与邻国（asia..russia）
    │   ├── group4-7b-world.ts          # 7b 东/西半球（mideast..rainforest）
    │   ├── group5-8a-geo.ts            # 8a 疆域/地形/气温/河流
    │   ├── group6-8a-econ.ts           # 8a 资源/农业/工业/灾害
    │   ├── group7-8b-north-south.ts    # 8b 地理差异/北方/南方基础
    │   └── group8-8b-regions.ts        # 8b 长三角/港澳/台湾/西北/青藏/奋进中国
    ├── components/
    │   ├── shell/                      # 首页与通用导航组件（Codex CLI）
    │   │   ├── Navbar.tsx              # Brand、搜索弹层、明暗主题 ViewTransition 切换、用户历史菜单
    │   │   ├── DeskSky.tsx             # 书桌视差云影与摇曳树叶
    │   │   ├── HeroSection.tsx         # 想一想卡片 + 3 张书页 Web Animations API 发牌栈
    │   │   ├── AtlasCatalog.tsx        # 4 册 Tabs、平衡双栏 TOC、对角悬停意图锥、发牌预览、移动端横滑卡片
    │   │   ├── SheetCard.tsx           # 渲染单张 400×400 SVG 书页画片
    │   │   ├── DemoAccountModal.tsx    # 本地离线解锁模式下的登录/会员展示弹层（纯前端本地状态）
    │   │   └── HandWobbleDefs.tsx      # 全局 <svg class="hand-defs"><filter id="hand-wob">
    │   ├── lab/                        # 实验通用框架（Codex CLI）
    │   │   ├── LabBookLayout.tsx       # 顶栏返回、双页书册布局、步骤标签、快捷键、左下角"拿出来看"按钮
    │   │   ├── MapZoomLightbox.tsx     # 1:1 复刻 2D 地图放大灯箱 (.mz) + 区域自动探测 + 捏合/滚轮缩放
    │   │   ├── Theater3D.tsx           # ★ 3D 剧场宿主 Portal (.theater)，通过 scene3d.ts 挂载 Pi 的 3D 场景
    │   │   ├── ConsolePanel.tsx        # 右侧控制台 (.cn) 与可复用控件 (ControlSection/Readout/ToggleSwitch/TickSlider/PresetPills/Swatches)
    │   │   ├── TeacherDrawer.tsx       # 教师提示抽屉 (.teach)：教学目标、上课建议、口径说明、学生常见错误
    │   │   └── InteractiveQuiz.tsx     # 通用随堂小测组件（单选/配对/拖拽判定+解析）
    │   └── three/                      # ★ 3D 视觉助手（Pi）独占公共 3D 引擎
    │       ├── room3d.ts               # 书房环境、5 灯影棚、水彩晕开着色器(growable)、黄铜木座地球仪架、旋转箭头
    │       ├── labelLayer.ts           # DOM + SVG 引线标注层（自动避开 .th-card/.cn/.teach 并防重叠）
    │       ├── cameraRig.ts            # 双模式相机手势控制器（screen-space Bd + world-space Rd + 惯性阻尼）
    │       ├── worldHost.ts            # 通用 Pattern B 区域/沙盘 3D 剧场宿主（将 World3DDefinition 适配为 Scene3DModule）
    │       ├── plateGL.ts              # Pattern C 赛璐璐离屏 3D 建筑/景观插画渲染器 (Toon + AnimeWater + Weathering)
    │       ├── terrainUtils.ts         # 通用 DEM 高度场网格生成、地平线 AO、曲率、等高线/分级设色着色器、水体双通道着色器
    │       ├── globeUtils.ts           # 通用 3D 地球仪纹理生成器、程序化经纬网着色器、卫星/航线/热力柱工具
    │       └── props/                  # 通用程序化 3D 模型库（树林 InstancedMesh、民居、船只、灯塔、火车、风场粒子、风力机、光伏板、科考站等）
    ├── pages/
    │   ├── HomePage.tsx                # 首页 (/)
    │   ├── AgreementPage.tsx           # 会员服务协议页 (/agreement)
    │   └── LabRouterPage.tsx           # 统一实验路由分发器 (/:slug)，按 slug 懒加载对应 Lab 模块
    ├── labs/                           # 编程助手（Codex CLI）独占：全部 65 个实验的 2D/UI/状态引擎
    │   ├── registry.ts                 # 65 课懒加载映射表 (Record<LabSlug, () => Promise<LabPageModule>>)
    │   ├── shared/                     # 可复用 2D 模板（D3 区域地图底座、气候双轴图、地形剖面图、人口金字塔、拖拽配对）
    │   ├── 7a/                         # 22 个独立模块：solar.tsx .. tshirt.tsx（其中 globe.tsx, contour.tsx 精确 1:1 复刻公开源码）
    │   ├── 7b/                         # 14 个独立模块：asia.tsx .. antarctica.tsx
    │   ├── 8a/                         # 15 个独立模块：territory.tsx .. typhoon.tsx
    │   └── 8b/                         # 14 个独立模块：regions.tsx .. chinaworld.tsx
    └── scenes3d/                       # ★ 3D 视觉助手（Pi）独占：全部 60 个 3D 实验场景
        ├── registry.ts                 # 60 课 3D 场景懒加载注册表 (Scene3DRegistry)
        ├── 7a/                         # 17 个 3D 场景（globe.ts, contour.ts, solar.ts, rotation.ts, revolution.ts, world.ts, drift.ts, plates.ts, weather.ts, altitude.ts, rain.ts, climate.ts, zones.ts, people.ts, language.ts, settlement.ts, tshirt.ts）
        ├── 7b/                         # 14 个 3D 场景（asia.ts .. antarctica.ts，其中 malacca.ts 对齐公开 sea-CqdIyIsp.js）
        ├── 8a/                         # 15 个 3D 场景（territory.ts .. typhoon.ts）
        └── 8b/                         # 14 个 3D 场景（regions.ts .. chinaworld.tsx -> .ts）
```

---

## 4. `src/contracts/scene3d.ts` 精确 TypeScript 契约定义

> **强制要求**：Step 2 初始化工程时将以下完整代码原样写入 `src/contracts/scene3d.ts`。Codex CLI 与 Pi 双方必须严格针对此契约编译通过（`tsc --noEmit` 零错误）。

```ts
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
```

---

## 5. 全站 100%（65 课）分批并行推进规划

鉴于全站体量达 **65 个交互实验（含 60 个 3D 场景 + 65 张手绘插图）**，严禁“只做几课敷衍了事”或“大锅饭一次性写烂”。采用 **Wave 0 底座 + Wave 1～5 分册波次并行推进**，每个 Wave 内 **Codex CLI 与 Pi 严格按路径隔离并行开发**，主控（77）在每个 Wave 结束执行 `tsc --noEmit` + `vite build` + 浏览器冒烟验收：

| 波次 | 范围覆盖 | 编程助手（Codex CLI）交付 | 3D 视觉助手（Pi）交付 | 验收门禁 |
| --- | --- | --- | --- | --- |
| **Wave 0（底座与双旗舰验证）** | 站壳 + 全量65插图 + 2个公开1:1旗舰实验（`globe`, `contour`） | 工程初始化、`scene3d.ts` 原样落盘、完整设计系统/明暗主题/手绘光标/抖动边框、首页 `/`、协议页 `/agreement`、PWA `sw.js`、**全部 65 张 `SHEETS` & `ICONS`**、`LabBookLayout`/`MapZoomLightbox`/`Theater3D`/`ConsolePanel`/`TeacherDrawer`、完整 1:1 `/globe` 与 `/contour` | `room3d.ts`、`labelLayer.ts`、`cameraRig.ts`、`worldHost.ts`、`terrainUtils.ts`、`globeUtils.ts`、`plateGL.ts`、完整 1:1 `src/scenes3d/7a/globe.ts` 与 `contour.ts`、`registry.ts` | 首页与 65 张插图 1:1 渲染；`/globe` & `/contour` 2D/3D 无缝起飞、剖切、涨水、压平与退场零报错 |
| **Wave 1（7a 其余 20 课）** | `7a` 全部 22 课 100% 合拢（含全部 5 课纯 2D + 15 课 3D+2D） | `solar`, `shape`, `rotation`, `revolution`, `scale`, `legend`, `profile`, `mapchoice`, `world`, `drift`, `plates`, `weather`, `altitude`, `rain`, `climate`, `zones`, `people`, `language`, `settlement`, `tshirt` 全部 2D/UI/音频 | `7a` 其余 15 个 3D 场景（天文星空/桌面台灯自转公转/平图卷球/板块地球/气象站卫星球/雪线地形/地形雨/气候球/人口柱/语言沉浸场景/河谷沙盘/供应链地球） | 7a 22/22 课全部可交互；5 纯2D + 17 3D+2D 路由与状态绑定 100% 通过 |
| **Wave 2（7b 全部 14 课）** | `7b` 世界区域地理 14/14 课 100% 合拢 | `asia`, `asiarivers`, `asiapop`, `japan`, `malacca`, `india`, `russia`, `mideast`, `westeurope`, `savanna`, `australia`, `usfarm`, `rainforest`, `antarctica` 全部 2D/D3 区域图、剖面、图表与交互 | `7b` 全部 14 个 3D 场景（`malacca` 1:1 对齐公开 `sea-CqdIyIsp.js`；含星空地球+区域沙盘+塞伦盖蒂/澳美农场/雨林/南极站专题微缩） | 7b 14/14 课 2D+3D 全部合拢；所有区域沙盘 `pick`/`hover`/剖切/季风动画流畅 |
| **Wave 3（8a 全部 15 课）** | `8a` 中国自然与经济 15/15 课 100% 合拢 | `territory`, `provinces`, `huline`, `ethnic`, `steps`, `isotherm`, `monsoon`, `rivers`, `resources`, `landuse`, `water`, `transport`, `ricewheat`, `industry`, `typhoon` 全部 2D/D3 地图、拼图、图表与工程模拟 | `8a` 全部 15 个 3D 场景（含 34 省立体拼图、0°C 玻璃板气温地形、可切开三级阶梯、地上河、南水北调、智能温室、都江堰与台风山谷小镇） | 8a 15/15 课 2D+3D 全部合拢；中国边界与 34 省数据一致无错漏 |
| **Wave 4（8b 全部 14 课）** | `8b` 中国分区与奋进中国 14/14 课 100% 合拢 | `regions`, `north`, `northeast`, `loess`, `beijing`, `south`, `delta`, `hkmacao`, `taiwan`, `northwest`, `tarim`, `plateau`, `sanjiang`, `chinaworld` 全部 2D/D3 地图、农事历与专题互动 | `8b` 全部 14 个 3D 场景（含绥德/洛川小流域沙盘、北京旧城中轴线、江南水乡古镇、维港/港珠澳大桥、台湾海平面下降、坎儿井、西气东输、拉萨河谷光伏羊、三江源块状图、北斗地球/深圳/塞罕坝） | 8b 14/14 课 2D+3D 全部合拢；**全站 65/65 课 100% 达成** |
| **Wave 5（全站联调、性能优化与验收）** | 全站 67 页 + 60 3D 场景 + 离线 PWA | 暗/亮双主题全检、移动/平板触控与横滑全检、Lighthouse/包体积 chunk 优化、全部路由无 404/无控制台报错 | 统一内存释放 (`dispose`) 压测（连续打开关闭 20 个 3D 场景无 WebGL Context Lost）、低端/移动端 LOD 自适应验收 | `tsc --noEmit` 0 错、`vite build` 0 错、65/65 课逐页自动化验收清单全绿 |

---

## 6. 关键工程规范与质量红线

1. **零域名外跳 / 零外部鉴权依赖**：原站 `bookOpen` 中的 `liziwuli.com` 域名锁与服务端登录墙**不得**阻断本地克隆站点；本地默认 `offlineUnlocked: true`（全部 65 课直接可进入体验），同时在首页右上角保留登录/会员弹窗的纯前端离线展示态与 `/agreement` 页面以保证 UI 1:1 完整。
2. **严格离线容错**：字体 CSS 通过 `npmmirror` 加载，断网时无缝回退 `"Songti SC","STSong","Kaiti SC","PingFang SC"`；任何地理数据、地球纹理、图标、音频全部随项目本地打包或程序化生成，**零运行期外链硬依赖**。
3. **WebGL 资源回收红线**：每个 3D 场景 `destroy()` 必须取消 `requestAnimationFrame`、`AbortController.abort()` 解绑全部监听器、恢复 `#root` 3D 倾斜变换与 `bookStage.classList.remove('lifted')`、恢复底层 2D 渲染 `engine.setPaused2d(false)`；共享 `WebGLRenderer` 或场景销毁时不得残留 GPU 纹理/几何泄漏。
4. **类型安全与构建门禁**：每次提交前必须执行 `npm run typecheck && npm run build`，保证 0 TypeScript 错误、0 悬空导入、0 路径越界。
