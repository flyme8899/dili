# 全站 3D/WebGL 场景复刻规格书（3D Scenes Spec）

> **目标受众**：3D 视觉助手（Pi）  
> **文件所有权（独占）**：`src/scenes3d/**` 与 `src/components/three/**`。  
> **接口契约（严格匹配）**：所有 3D 场景及注册表必须 **100% 符合 `src/contracts/scene3d.ts`**（`Scene3DModule`, `Scene3DMountContext`, `Scene3DHandle`, `World3DDefinition`, `PlateGLService`, `Scene3DRegistry`），严禁擅自改动契约签名或越权编辑 `src/labs/**` / `src/components/lab/**`。  
> **全量范围**：**60 个 3D 交互实验场景（100% 覆盖无遗漏）** + 公共三维书房/沙盘宿主/赛璐璐插画引擎 + 明确排除 5 个纯 2D 实验（`shape`, `scale`, `legend`, `profile`, `mapchoice`）。

---

## 1. 公共 3D 基础架构规格（`src/components/three/**`，100% `observed` 依据 E2/E3）

### 1.1 `src/components/three/room3d.ts`（书房剧场核心引擎，1:1 复刻 `room3d-HVC8fXL_.js`）
- **核心常量**：
  - `TILT = 23.5`（地轴倾角°）、`RING = 1.1`（黄铜经纬环半径）、`RW = 0.068`（环宽）、`RT = 0.034`（环厚）
  - `Y0 = -1.724`（桌面高度）、`ZW = -1.45`（后墙 Z 坐标）、`D0 = 7.6`（默认机位距离）、`FOV = 30`
  - 默认姿态 `POSES`：`flat: {az:0, el:12, roll:0}`、`front: {az:-24, el:15, roll:0}`、`north: {az:90, el:66.5, roll:90}`、`south: {az:-90, el:-66.5, roll:90}`
  - 轨道范围：`AZ: [-80, 80]`、`EL: [-6, 72]`、`DIST: [3.4, 14]`
  - 过渡时长与缓动：`ENTER = 2000ms`、`EXIT = 1100ms`、`GROW0 = 0.3`、`GROW1 = 40`、`morphIn = cubic-bezier(0.22, 0.8, 0.2, 1)`、`morphOut = cubic-bezier(0.5, 0, 0.2, 1)`、`cutEase = cubic-bezier(0.45, 0, 0.2, 1)`、`fall(t)` 轻微回弹曲线。
- **渲染器与环境贴图（`createStage`）**：
  - `<canvas class="th-gl">`，`WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })`，`setClearColor(0, 0)`，`outputColorSpace = SRGBColorSpace`，`toneMapping = ACESFilmicToneMapping`，`toneMappingExposure = 1.0`，`shadowMap.enabled = true`，`shadowMap.type = PCFSoftShadowMap`。
  - 使用 `PMREMGenerator` 从 `RoomEnvironment` 烘焙环境反射贴图，`scene.environmentIntensity = 0.26`。
- **影棚 5 灯方案（`addLights`）**：
  1. `HemisphereLight(0xe8eff6, 0x4a3120, 0.5)`（柔和天光 + 暖木反射）
  2. `SpotLight(0xffe0b2, 3.5, 0, 0.6, 1, 0)` 主光位于 `(-5.2, 7.6, 6.4)` 指向 `(0.2, -0.7, -0.9)`，`castShadow = true`，`shadow.mapSize = 2048×2048`，`radius = 7`, `blurSamples = 16`, `bias = -6e-4`, `normalBias = 0.02`, `near = 5`, `far = 22`
  3. `DirectionalLight(0xd4e1f2, 0.34)` 冷补光 `(7, 2.5, 6)`
  4. `DirectionalLight(0xffd2e6 / 0xffd086, 1.15)` 暖轮廓光 `(4, 5, -5)`
  5. `PointLight(0xffea84, 9, 26, 1.6)` 室内顶灯 `(1.5, 4.8, 3.5)` + 动态 `camFill` `DirectionalLight(0xfff7e4, 0..2.3)`（仰拍南半球时按 `-sin(el)` 补亮底部）。
- **水彩晕开入场着色器（`growable(mat)`）**：
  - 注入全局 Uniform `growU = { uGrowR: { value: 100 }, uGrowO: { value: new Vector3(0, Y0, 0) } }`。
  - 在 `opaque_fragment` 前用 3D 值噪声扰动球形半径 `d = distance(vGrowW, uGrowO) + (noise - 0.5)*(0.3 + 0.12*min(uGrowR, 4))`，超出 `uGrowR` 丢弃片元，并在扩散边缘叠暖棕色水渍晕边 `mix(outgoingLight, outgoingLight * vec3(0.74, 0.62, 0.48), rim * 0.75)`！
- **实木书房与布面精装书（`buildRoom`）**：
  - 米白拉毛灰泥墙（程序化 512×512 纸泥贴图 `plasterTexture`、`roughness: 0.96`）、木地板、踢脚线、带圆角倒角的胡桃木书桌（`RoundedBoxGeometry(12, 0.16, 4.7, 3, 0.035)`、`MeshPhysicalMaterial`、`clearcoat: 0.7`、`clearcoatRoughness: 0.22`、`woodTexture` 2048×1024 程序化木纹）、4 条桌腿、多张柔边接触阴影贴图（`blobTexture`, `rectShadowTexture`, `fadeTexture`）、左侧斜叠 3 本布纹烫金精装书（深红 `#7a2e27`、藏青 `#2e475b`、橄榄绿 `#5b6638`，书页条纹 `pagesTexture` + 烫金书脊 `spineTexture`），全部注入 `growable`。
- **经典木座黄铜地球仪支架（`buildGlobeRig`）**：
  - 23.5° 倾角 `tiltG` + 自转组 `spinG`；倒角拉伸黄铜半圆子午环（`ExtrudeGeometry` + 1024×2048 刻度与 `0°` 红色数字贴图 `ringTexture`，`metalness: 1, roughness: 0.3`）；128 段车削红木底座（`LatheGeometry` + `clearcoat: 0.75`）与 48 段黄铜转轴接头。
- **自转流动箭头（`buildSpinArrow`）**：
  - 环绕地球仪下方的白色柔光底弧 + 红色虚线流动着色器（`fract(vUv.x * 9.0 - uShift) > 0.62 discard`）+ 圆锥箭头。
- **预热函数（`warmUp`）**：逐纹理 `await yield()` + `renderer.initTexture(tex)` + `renderer.compileAsync(scene, camera)` + 首帧空渲染，避免打开瞬间卡顿掉帧。

### 1.2 `src/components/three/labelLayer.ts`（防重叠/防 UI 遮挡 3D 标注层）
- 1:1 复刻 `room3d.ts` 中 `createLabelLayer({ layer, svg })`：
  - 对象池复用 DOM `<div class="l3 l3-h / l3-t / l3-dot">` 与 SVG `<path>/<polyline>/<circle>`，零 GC 抖动。
  - 每 240ms 缓存 `.th-card, .th-pull, .cn, .teach` 矩形碰撞箱，自动将遮挡在 UI 下方的标签顺移至上方/下方空白处或优雅渐隐；相邻标签自动垂直避让防重叠。
  - 提供 API：`begin(fs, vw, center)`、`hand(...)`、`tag(...)`、`dotAt(...)`、`line(...)`、`head(...)`、`note(...)`、`end()`。

### 1.3 `src/components/three/cameraRig.ts` & `worldHost.ts`（手势与 Pattern B 统一宿主）
- **`cameraRig.ts`** 提供两套与原站 `lab-B-6R-7gt.js` 一致的控制器：
  1. `createScreenPanZoom`（原 `Bd`）：用于 `/globe`、`/contour` 等通过投影矩阵偏移实现 2D→3D 无缝对位起飞的场景。
  2. `createWorldPanZoom`（原 `Rd`）：用于全部区域/地形/微缩沙盘（Pattern B），支持左键单指旋转轨道、右键 / `Shift`+拖 / 工具栏「移」单指平移（`ground` 地平面平移或 `screen` 屏幕平面平移）、滚轮/双指捏合朝鼠标落点精确缩放（射线与地面求交后按缩放比拉近 `target`）、Safari 触控板 `gesturestart`/`gesturechange`、双击平滑复位、阻尼惯性平滑 (`1 - exp(-dt / tau)`)。
- **`worldHost.ts`（`createWorldSceneModule(factory)`）**：
  - 将任意实现 `World3DDefinition<TState>` 的场景包装为标准 `Scene3DModule<TState>`，统一提供：
    - 书页 `#root` 3D 后仰透视退场动画（桌面端 `perspective(1.5*H) translateY(4vh) rotateX(64deg) scale(0.94)` + blur；移动端 `scale(0.95)` + blur）；
    - 天空渐变背景 + `PMREM` 柔光 + 阴影方向光；
    - `poseKey` 变化自动平滑飞向对应机位（`az/el/dist/target` 插值）；
    - `Raycaster` 自动转发 `world.pick(raycaster, state, engine)` 与 `world.hover(raycaster, state)`（命中时给 canvas 加 `.over-globe` 指针提示）；
    - 自动管理 `createLabelLayer`、窗口 `resize`、DPR 限制 (`Math.min(dpr, 2)`) 以及 `destroy()` 资源回收。

### 1.4 `src/components/three/plateGL.ts`（Pattern C 赛璐璐离屏 3D 插画板，1:1 复刻 `plateGL-BHycAYOT.js`）
- 导出 `plateGLService: PlateGLService`（`glOK`, `sceneReady`, `warmScene`, `renderPlate`, `renderPlateInk`）。
- 8 阶阶梯 `MeshToonMaterial` + 墙体风化着色器（`uGrime` 雨痕、斑驳、墙脚返潮）+ `Reflector` 定制 `AnimeWater` 平面反射水波纹与天光高光 + 程序化卡通道具（`tree`, `willow`, `bamboo`, `banana`, `shrub`, `person`, `lantern`, `pots`, `bougain`, `bucket`, `duck`, `tray`, `chicken`, `dog`, `sign` 烫金匾额 + `InstancedMesh` 丘陵树林与草地野花）。用于江南水乡、北京旧城、民族民居、聚落建筑等场景的高质感 3D 赛璐璐渲染。

### 1.5 性能与质量硬性指标
- **帧率与分辨率**：`dpr = Math.min(window.devicePixelRatio || 1, 2)`；静态无交互帧（如 `/globe` 无动画/无输入）跳过重复 `renderer.render` 省电。
- **移动端分级 LOD**：检测 `matchMedia('(pointer: coarse)').matches` 时，阴影贴图由 `4096` 降为 `2048`，树木实例化上限由 `14,000` 降为 `6,000`，地形细分适当下调 25% 保证 iPad/安卓平板 60fps。
- **零显存泄漏**：每个场景模块需在 `destroy()` 中停止 `requestAnimationFrame`、`AbortController.abort()`、恢复 `bookStage` 与 `#root` 样式、释放临时几何与贴图（常驻复用舞台如 `prepareStage` 单例除外，跨实验切换时如超过 3 个常驻 WebGL 上下文应使用统一共享或 LRU 释放策略，严格避免浏览器 8–16 WebGL Context 上限导致 `WebGL Context Lost`！**推荐 `worldHost.ts` 复用同一个共享 `WebGLRenderer` 实例，切换实验时仅释放旧 `Scene` 的几何/材质/纹理并重新挂载 canvas，彻底杜绝 Context Lost！**）。

---

## 2. 三大观测/半观测旗舰 3D 场景精确规格

### 2.1 `/globe`（`src/scenes3d/7a/globe.ts` · Pattern A · 100% `observed` 依据 `c-BoRgAlK_.js`）
- **核心架构**：直接挂载于 `room3d`（实木书桌 + 灰泥墙 + 3 本布面书 + 黄铜刻度子午环 + 车削红木底座 + 23.5° 倾斜自转组）。
- **几何与贴图**：
  - 地球主球 `SphereGeometry(1, 160, 112)`（`halfA` 与 `halfB` 双半球配合 `uCutOn/uCutN/uCutD/uCutSide` 实现切面与分离），配套自定义 `customDepthMaterial` 保证切开后的阴影边缘完全精准！
  - 程序化高质量 4096×2048 物理地球纹理（基于 `world-atlas/land-110m` + 自然海洋深浅渐变 + 柔和山脉地形着色，离线零外链，再经着色器饱和度 `1.38x` 与对比度 `1.08x` 微调）+ 动态 4096×2048 球面中文标注画布纹理 `uLabels`（按 `step/special/bands/hemi/splitNS` 重绘赤道/回归线/极圈/低中高纬/东西南北半球/本初子午线）。
  - **GLSL 屏幕像素自适应经纬网着色器（`ovLines`）**：使用 `fwidth(ovLAT)` / `fwidth(ovLON)` 渲染任意缩放都极致锐利的经纬线、虚线回归线/极圈、半透明纬度带/东西半球着色、奶油描边的高亮滑块线、鼠标悬停十字经纬线、从 `(0°, 0°)` 先沿赤道后沿经线生长的图钉动画路径 `uPinT`、定位挑战绿色双同心靶圈 `uTargetOn`。
- **物理剖切与立体角辅助**：
  - `splitNS`（沿赤道剖开南北半球）与 `splitEW`（沿 `20°W–160°E` 剖开东西半球）：二阶弹簧物理动画（`k=110, c=15`）拉开两半球，露出 1024×1024 程序化木纹切面圆盘（绘有地心、地轴、赤道面/经纬线）。
  - `latAngle` / `lonAngle`：切开四分之一球体楔块，内部渲染发光地心圆球、赤道面/本初子午线参考臂与动态扇形 `TorusGeometry` 夹角弧，叠加 DOM 胶囊「纬度 xx° / 经度 xx°」。
  - `angles`（步骤 0）：渲染地轴虚线贯穿管、水平面渐变圆盘、`66.5°` 红弧与 `23.5°` 琥珀弧；`spinArrow` 随相机方位自动转向正对视线。
- **交互与手势**：按在地球球面上拖动 → 绕 23.5° 地轴自转（带惯性）或短按 `tapAt(lon, lat)` 插红头金属图钉；按在球外空白拖动 → 轨道旋转视角；双指捏合/滚轮 → 缩放+平移；双击空白 → 回默认视角；`createLabelLayer` 实时检测黄铜子午环遮挡 `$a()` 并自动平滑淡出切换标签方位。

### 2.2 `/contour`（`src/scenes3d/7a/contour.ts` · Pattern A · 100% `observed` 依据 `c-Bh2rozOp.js`）
- **光照与环境**：`PMREMGenerator` 烘焙 `Sky` 大气散射环境贴图（`turbidity=5, rayleigh=1.1, sunPosition=(-0.66,0.58,0.48)`，`environmentIntensity=0.32`）+ 主阳光 `DirectionalLight(#fff0da, 3.4)`（4096/2048 阴影）+ `HemisphereLight(#d6e4f0, #6b5a40, 0.22)`；`toneMappingExposure = 0.74`。
- **核心高度场网格与 PBR 地形着色器**：
  - 复用 `src/data/island.ts` 精确解析函数 `e(u, v)` 构建 `330 × g` 细分地形网格，预计算顶点属性 `aH`（海拔）、`aG`（二维梯度）、`aAO`（8 方向地平线环境光遮蔽）、`aCv`（曲率）、`aM`（湿度），并生成 2048 宽河道/河岸湿度贴图 `uRiver`。
  - 片段着色器实现多生物群落混合（浅滩湿/干沙、海底海草礁石淤泥、草原→灌丛→湿润树林→高山草甸、陡坡裸土与岩壁、4 方向拉长噪声冲沟 `gullies` + 屏幕空间法线凹凸扰动 `bumpN`、3 块渔村农田、河面动态波纹反射、水下动态 Voronoi 焦散 `caustic`）。
  - **实时形变与等高线渲染**：`uHs`/`uHk` 控制小岛在 3D 实景（`pop=true`）与扁平 2D 纸面等高线图（`pop=false`，`uMap=1`）之间 1500ms 丝滑变形；`uTint` 切换 6 档分层设色；`fwidth(h)` 实时绘制随海水涨落留下的等高线（500m 倍数计曲线加粗）与海岸墨线。
- **双通道物理水箱海水与地质基座**：
  - 水面双 Pass 着色器（`PASS 0` 乘法混合实现 Beer-Lambert 光吸收透射、`PASS 1` 加法混合实现 10 组方向波+4 层细波纹+Fresnel 天光反射+太阳闪烁波光 `glitter`+岸边白浪泡沫 `foam`），深度由 HalfFloat `DataTexture` 提供。
  - 四面地质剖面箱壁（1024×256 程序化砂层/砾石/基岩裂隙贴图）+ 四面半透明水墙（含水下丁达尔光束）+ 细墨线边框。
- **微缩实景要素**：`InstancedMesh` 阔叶树与针叶松（桌面端 14,000 棵 / 移动端 6,000 棵，水涨淹没自动隐去）、30 栋红/灰顶渔村小屋、发光灯塔、木栈桥、4 艘随波轻晃的渔船/帆船、2 面带布料波动动画的可拖拽红蓝测量小旗（射线沿高度场二分求交 `ka()`）、红色海拔探针、动态定位的高度标尺杆，以及平铺在网格绘图桌旁的伴生 2D 纸面小地图 `mapSheet`（由 `engine.paintMap(cv)` 实时绘制）。

### 2.3 `/malacca`（`src/scenes3d/7b/malacca.ts` · Pattern B · `observed-partial` 依据 `sea-CqdIyIsp.js`）
- **托管方式**：基于 `worldHost.ts`（`World3DDefinition`），完全保留公开 `sea-CqdIyIsp.js` 的 4 步状态与机位逻辑：
  - `cam`: `{ fov: 30, near: 0.5, far: 2400, dist: [10, 460], el: [-6, 88], az: [-180, 180] }`，天空底色 `#dfe7ea`。
  - **Step 0（政区与马六甲海峡）**：东南亚 11 国可拾取 (`pick`) 高亮边界、海运货船沿马六甲与对比航线连续巡航、机位预设 `strait` (聚焦 `100.6°E, 3.4°N`)、`scs`（南海）、单国自动聚焦缩放（印尼 `dist=210`、新加坡/文莱/东帝汶 `dist=55`、其余 `110`）。
  - **Step 1（气候与季风）**：切换气候底图、1–12 月近地面风场动态流线（标注西南季风/东北季风）、热带雨林午后积雨云与对流雨粒子；机位 `mainland`（中南半岛）/ `islands`（马来群岛）。
  - **Step 2（中南半岛山河相间）**：高度夸大平滑过渡至 32 倍、沿纬线 `secLat` 实时启动三维剖切平面 `Plane` 切开半岛露出山河相间纵剖面、大河与沿河首都高亮及点击聚焦 (`city`)。
  - **Step 3（中老铁路与东盟）**：随 `year` 演变东盟成员国政区着色、红色中老铁路轨道与隧道/桥梁标注（西双版纳、磨憨|磨丁国境、琅勃拉邦）及沿线奔驰的复兴号/澜沧号列车 (`train`) + 跟随列车机位 `train`。

---

## 3. 其余 57 个 3D 场景全量逐课复刻规格（与上述 3 课合计 60/60，零遗漏）

> **复用架构策略**：为保证 60 个 3D 场景高质量、风格统一且可高速并行交付，Pi 在 `src/components/three/` 中先构建 **4 套高复用模板引擎**：
> - **原型 G（Globe / Astro）**：复用 `room3d.ts` + `globeUtils.ts`（星空地球/桌面地球仪/数据球/卷球变形）。
> - **原型 T（Terrain / Region Sandbox）**：复用 `worldHost.ts` + `terrainUtils.ts`（区域 DEM 沙盘 + 剖切面 + 分层设色/气候/水系/航线/风场/柱状图）。
> - **原型 D（Micro Diorama / Slice）**：复用 `worldHost.ts` + `terrainUtils.ts` + `props/**`（河谷/农场/雨林/科考站/工程/古镇/水塔微缩沙盘）。
> - **原型 P（PlateGL / Architectural）**：结合 `worldHost.ts` 或 `plateGL.ts`（赛璐璐建筑、民居、旧城中轴线、水乡古镇、城市沙盘）。

### 3.1 七年级上册 `7a` 其余 15 个 3D 场景（`src/scenes3d/7a/`，连同 `globe`/`contour` 共 17 课；另有 5 课纯 2D 见第 4 节）

| 序号 | Slug | 原型 | 3D 几何/模型、材质与着色器规格 | 光照/相机与手势 | 参数联动 (`engine.state`) |
| :-: | --- | :-: | --- | --- | --- |
| 1 | `solar` | **G** | 深空星野穹顶（星点粒子+银河带 Shader）、发光太阳日冕球、8 颗带真实纹理/土星光环的行星、小行星带 `InstancedMesh` 碎石环、绿色半透明宜居带环形带、中国航天器微缩（天宫/嫦娥/天问轨迹）；支持 4 级天体尺度对数缩放 | 点光源居中照亮各行星昼夜面；机位 `overview`/`ecliptic`/`earth`/`habitable`；点击行星聚焦读参数 | `scaleLevel`, `planetOrder`, `realSize`, `orbitRun`, `auDist`(地球轨道半径与冰雪/干旱着色实时响应), `atmGreenhouse`, `missionId` |
| 4 | `rotation` | **G** | 复用 `room3d` 书桌 + 23.5° 地球仪支架 + 桌面黄铜复古台灯（点光源+暖光晕模拟太阳），精准投影晨昏线昼夜半球与 5 城发光针+立体表盘标注 | `room3d` 暗调台灯影棚；机位 `front`/`north`/`south`；拖地球自转或拖太阳角 | `hourUtc`→地球自转角, `spin`, `showTerminator`, `cities` 实时昼夜状态 |
| 5 | `revolution` | **G** | 书桌中央发光太阳灯泡 + 黄道椭圆轨道环 + 保持 23.5° 指向北极星不变的公转地球仪 + 四季节气节点标记 + 太阳直射光线与五带着色 | `room3d` 暖暗影棚；机位 `desk`/`ecliptic`/`sunview`/`polar`；可绕轨道拖拽地球 | `dayOfYear`→公转轨道角与直射点纬度, `seasonPreset`, `play`, `probeLat`(高亮纬线圈昼弧/夜弧), `showZones` |
| 11 | `world` | **G+T** | 顶点着色器实现「展开的世界海陆立体浮雕地图 ↔ 卷曲成 3D 地球仪」连续变形（`curlProgress: 0→1`），立体凸出七大洲地形与深浅海盆，支持蒙特卡洛落点红蓝珠雨 | 明亮书房光；机位 `flat`/`globe`/`pacific`/`atlantic`；点击大洲/大洋高亮浮起 | `curlProgress`, `sampleCount`(粒子撒点), `selectedContinent`, `selectedOcean` |
| 12 | `drift` | **G** | 3D 球面/平面可分离的古大陆板块刚体（南美/非洲/北美/欧亚/南极/澳/印），海岸外延透明浅蓝大陆架边缘，两岸发光化石带（中龙/舌羊齿）与古老地层连线 | 柔和影棚光；机位 `atlantic`/`southpole`/`global`；支持拖动大陆在球面拼合 | `mya`(`200→0` 球面四元数插值漂移), `fitProgress`, `showFossils`, `showStrata`, `play` |
| 13 | `plates` | **G+D** | 太平洋居中六大板块可从平面卷成 3D 拼图地球（板块沿缝隙轻微悬浮立体分离），叠加 3D 震源光点与火山锥，以及可实时挤压隆起山脉/俯冲海沟或拉张裂谷的 3D 地壳块状剖面 | 影棚+熔岩自发光；机位 `pacific`/`globe`/`crust`；点击板块高亮边界 | `curlProgress`, `selectedPlate`, `showQuakes`, `showVolcanoes`, `boundaryMode`, `pushAmount` |
| 14 | `weather` | **D+G** | 双模式切换：①`station` 3D 微缩气象观测站（白色木制百叶箱、翻斗雨量筒、随 `windLevel` 旋转的风杯风向标、随风弯曲树枝与雨雪雾粒子）；②`satGlobe` 卫星云图 3D 地球（多层半透明旋转云层 + 城市天气柱标） | 晴/阴/雨动态天光；机位 `station`/`wind`/`satGlobe`；点击设备高亮读数 | `sceneMode`, `symbolA/B`(切换雨/雪/雷/雾特效), `windDir`, `windLevel`, `cloudLayer`, `selectedCity` |
| 15 | `altitude` | **D+G** | ①乞力马扎罗等赤道高山 3D 垂直带谱沙盘（热带稀树→森林→草甸→动态雪线），可拖拽 3D 登山小人实时联动温度计与雪线；②全球气温 3D 等温面地球仪 + 沙盘/水盆日照对比装置 | 阳光+雪峰反光；机位 `mountain`/`globe`/`sandwater`；拖登山者或转球 | `elevationM`, `baseTemp`(雪线实时上下移), `month`, `hemi`, `sandWaterStep` |
| 16 | `rain` | **D+G** | ①3D 山地地形雨动态剖面沙盘（海洋蒸发水汽粒子→沿迎风坡抬升降温凝结成积云与倾盆雨幕→过山顶下沉焚风变干形成背风坡荒漠）；②全球年降水量 3D 柱状/色阶地球仪 | 迎风坡阴云 vs 背风坡晴空对比光；机位 `orographic`/`global` | `viewMode`, `parcelX`, `windMoisture`, `mountainH`, `rainRate` |
| 17 | `climate` | **D** | 北京四合院/胡同微缩院落的一年物候 3D 沙盘：随 `month` 变换正午太阳高度角、投影长度、植物抽芽/盛夏绿荫/金秋红叶/冬雪覆盖与雨雪粒子，右侧联动 3D 双轴气候柱 | 真实太阳高度物理阴影；机位 `courtyard`/`sunAngle`/`compare` | `month`, `selectedCity`, `showSunAngle`, `compareCity` |
| 18 | `zones` | **G** | 3D 气候地球仪（11 种气候色阶高清球面着色 + 可切换经纬剖切光环 + 悬停任意位置发光探针），点击代表区可弹出该气候带微缩植被/传统民居小景 | `room3d` 影棚；机位 `globe`/`tropics`/`temperate`/`polar`；点击球面拾取气候 | `probeLat`, `probeLon`, `sliceAxis`, `sliceVal`, `selectedZone`, `houseKey` |
| 19 | `people` | **G** | 3D 世界人口密度地球仪：在真实海陆球面上通过 `InstancedMesh` 竖立数千根按人口密度/时间动态拔高的暖红光柱，高亮东亚/南亚/欧洲/北美四大稠密区与荒漠/极地/雨林稀疏区 | 深暖对比影棚光；机位 `eurasia`/`americas`/`global` | `year`(柱高随 10 亿→80 亿动态生长), `showDensity`, `selectedRegion`, `raceLayer`, `play` |
| 20 | `language` | **P+G** | 3D 沉浸文化建筑与语言分布双视图：3D 地球语言/宗教传播发光弧线 + 三大宗教经典微缩 3D 建筑群（哥特式尖顶教堂、穹顶宣礼塔清真寺、飞檐宝塔佛寺），切换音频时建筑发出声波光环 | 暖金建筑打光；机位 `globe`/`church`/`mosque`/`temple` | `selectedLang`, `religion`, `timelineYear`, `buildingKey`, `audioPhrase` |
| 21 | `settlement` | **D+P** | 3D 河谷微缩沙盘（弯曲河流、冲积平地、山坡、公路与桥梁）：选址建村后建筑群由几栋农舍逐步演变为高楼林立的城镇，开启洪水测试低洼处淹水；支持切换宏村/福建土楼/平遥/丽江 4 座 `plateGL` 特色古村落微缩 | 日光+水面反射；机位 `valley`/`river`/`heritage`；点击沙盘选建村地块 | `urbanYear`, `siteChoice`, `floodToggle`, `heritageKey` |
| 22 | `tshirt` | **G** | 3D 全球贸易与合作地球仪：HDI 分色陆地 + T 恤 7 个供应链节点（棉田→纺纱→织布→印染→缝制→港口→衣柜）发光 3D 弧线与动态货轮/中欧班列/货机图标；叠加 1979–2025 南极上空半透明紫色臭氧洞动态呼吸层 | 星空地球光；机位 `supply`/`southPole`/`europeAsia` | `supplyStep`, `transportMode`, `ozoneYear`, `showHdi` |

### 3.2 七年级下册 `7b` 其余 13 个 3D 场景（`src/scenes3d/7b/`，连同 `malacca` 共 14/14 课）

| 序号 | Slug | 原型 | 3D 几何/模型、材质与着色器规格 | 光照/相机与手势 | 参数联动 (`engine.state`) |
| :-: | --- | :-: | --- | --- | --- |
| 23 | `asia` | **G** | 3D 亚洲主题地球仪：高亮亚洲大陆轮廓与寒温热三带光带、突出红线勾勒亚欧/亚非/亚美分界线，三处关键海峡/运河（土耳其海峡、苏伊士运河、白令海峡）支持近距特写视角与 6 分区分色 | `room3d` 影棚；机位 `asia`/`ural`/`suez`/`bering` | `boundaryFocus`, `subregion`, `showLatBands`, `overlayContinent` |
| 24 | `asiarivers` | **T** | 3D 亚洲真实地形沙盘（青藏高原+帕米尔高耸居中、四周平原低平）：支持沿纬线/经线实时切开剖面；「高原倒水」触发 3D 蓝色水流粒子顺坡奔流汇入三大洋与内陆湖；叠冬夏季风流线 | 清晨斜阳光突出地势起伏；机位 `overview`/`slice`/`monsoon`；点击地形倒水 | `sliceAxis`, `slicePos`, `pourPoint`, `month`, `showRivers`, `climateOverlay` |
| 25 | `asiapop` | **T** | 3D 亚洲立体地形底座上叠加 `InstancedMesh` 人口与人均 GDP 3D 棱柱群（高度与色阶随 `year` 与 `barMetric` 平滑插值），可叠地形/气候底图直观看出人口为何聚集在东亚/南亚季风平原 | 柔和顶光+柱体侧高光；机位 `overview`/`eastAsia`/`southAsia`/`westAsia` | `year`, `barMetric`, `overlay`, `subregion` |
| 26 | `japan` | **T+D** | 3D 日本列岛（北海道/本州/四国/九州 + 富士山火山锥 + 深蓝日本海沟）：切开本州东北截面露出向下俯冲的太平洋板块与岩浆上升通道；叠加 1976–2025 3D 震源深度散点、进口资源海运弧线与沿海工业区灯带 | 海洋镜面光+地幔橘红自发光；机位 `islands`/`subduction`/`industry` | `sectionLat`, `subductProgress`, `showQuakes`, `resourceType` |
| 28 | `india` | **T** | 3D 南亚次大陆沙盘（北部巍峨喜马拉雅山脉、中部恒河平原、南部德干高原，支持南北切面）：动态西南季风风带粒子从印度洋涌入受喜马拉雅阻挡形成强降水云幕，随季风早晚/强弱切换丰收/干旱/洪涝地表色调 | 季风云影光；机位 `overview`/`slice`/`monsoon`/`globe` | `sectionLon`, `month`, `monsoonTiming`, `monsoonStrength`, `cropLayer`, `hourUtc` |
| 29 | `russia` | **T** | 3D 俄罗斯大尺度地形沙盘（东欧平原→西西伯利亚→中西伯利亚高原→东西伯利亚山地，自西向东升高 + 鄂毕/叶尼塞/勒拿三大北流河）：动态北冰洋白色海冰层、油气管道网、沿西伯利亚大铁路行驶的 3D 火车与亚马尔 LNG 破冰船 | 极地冷日光；机位 `overview`/`slice`/`rail`/`arctic` | `sectionLat`, `month`, `railProgress`, `energyLayer`, `showIce` |
| 30 | `mideast` | **T+D** | 3D 西亚「三洲五海」沙盘：红海/波斯湾/地中海/黑海/里海与三咽喉立体海峡、波斯湾油井与三条外运航线游弋油轮、沙漠滴灌圆形「绿色唱片」农田阵与海水淡化厂管线动画 | 暖沙荒漠阳光；机位 `overview`/`hormuz`/`suez`/`oasis` | `straitFocus`, `oilRoute`, `tankerT`, `desalFlow`, `showWaterStress` |
| 31 | `westeurope` | **T+P** | 3D 欧洲西部沙盘（南北山地+中部广阔平原、挪威峡湾切谷、阿尔卑斯雪峰）：北大西洋暖流红色流带与随 `westerlyStrength` 变化的西风湿润气流粒子吹入内陆，草地由枯黄转翠绿并出现牧场奶牛；点选地标弹出微缩地标模型 | 温带柔和天光；机位 `overview`/`slice`/`alps`/`fjord` | `sectionLon`, `westerlyStrength`, `subregion`, `agriMode`, `landmarkId` |
| 32 | `savanna` | **T+D** | 双场景无缝切：①`africa` 3D 撒哈拉以南非洲高原地形（东非大裂谷深谷+乞力马扎罗雪山+南北对称气候带+中非铁路）；②`serengeti` 塞伦盖蒂热带草原微缩沙盘（金合欢树、水塘、随 `month` 干湿季变绿/枯黄的草场与 `InstancedMesh` 角马迁徙群动画） | 东非暖金日光；机位 `africa`/`rift`/`serengeti` | `sceneMode`, `sectionLat`, `month`, `play`, `showMigration`, `tradeLayer` |
| 33 | `australia` | **T+D** | 双场景：①`continent` 3D 澳大利亚大陆（西部高原/中部大自流盆地/大分水岭 + 25°S 剖切 + 半环状降水与三牧羊带 + 铁矿铁路与运矿船）；②`farm` 绵羊-小麦混合经营农场 3D 微缩（收割机/羊群/剪毛棚/犁地随 12 月农事切换） | 南半球明朗日光；机位 `continent`/`slice`/`farm` | `sceneMode`, `month`, `showRainfall`, `sheepBelt`, `mineLayer` |
| 34 | `usfarm` | **G+T+D** | 三场景模式：①`earth` 星空地球定位本土+阿拉斯加+夏威夷；②`usa` 3D 美国本土地形（落基山/中央大平原/阿巴拉契亚+五大湖密西西比河+高亮农业带与硅谷）；③`farm` 玉米带现代化大型家庭农场 3D 微缩（大田块、圆形喷灌机、粮仓、农机四季作业） | 星空/明朗日光；机位 `earth`/`usa`/`slice`/`farm` | `sceneMode`, `month`, `selectedBelt`, `sectionLat` |
| 35 | `rainforest` | **G+T+D** | 三场景模式：①`earth` 星空地球定位巴西；②`brazil` 3D 巴西（亚马孙平原/巴西高原/亚马孙河/东南人口城市与公路沿线随 `deforestYear` 扩张的鱼骨状毁林斑块）；③`canopy` 3D 热带雨林垂直剖面森林（望天树冠层→树冠中层→灌木层→地表落叶层，体积光束展示逐层透光率衰减与各层动物） | 林冠体积光束；机位 `earth`/`brazil`/`canopy` | `sceneMode`, `canopyHeight`, `deforestYear`, `cropMetric` |
| 36 | `antarctica` | **G+T+D** | 三场景模式：①`earth` 星空地球对比南北极（叠加北极 9 月海冰随 `seaIceYear` 消融）；②`icecap` 3D 南极大陆冰盖（厚达 2000–4000m 冰雪高原剖面 + 辐射状下降风粒子 + 6 座中国科考站标）；③`station` 一座南极科考站的一年 3D 微缩（站房、气象塔、极昼低空绕行太阳与极夜绿紫极光 Shader、暴雪与企鹅群） | 冰面高光+极夜极光 Shader；机位 `earth`/`icecap`/`station` | `sceneMode`, `month`, `stationId`, `siteLon`, `siteLat`, `seaIceYear` |

### 3.3 八年级上册 `8a` 全部 15 个 3D 场景（`src/scenes3d/8a/`，15/15 课）

| 序号 | Slug | 原型 | 3D 几何/模型、材质与着色器规格 | 光照/相机与手势 | 参数联动 (`engine.state`) |
| :-: | --- | :-: | --- | --- | --- |
| 37 | `territory` | **G+T** | 双场景：①`earth` 星空里的地球高亮中国半球与海陆位置，并可同屏叠亮俄/巴/哈/日轮廓；②`china` 3D 立体中国疆域沙盘（四至发光立柱、14 陆上邻国边界灯带、渤黄东南四海深浅水体与台湾/海南/钓鱼岛/南海诸岛） | 星空/明朗日光；机位 `earth`/`china`/`southSea` | `sceneMode`, `compareCountry`, `extremePoint`, `hourUtc`, `seaLayer` |
| 38 | `provinces` | **T** | 3D 立体中国 34 省级行政区木质/纸板拼图块（`ExtrudeGeometry` 厚度块带暖纸斜边，选中浮起并翻转展示简称红印章与省会星标，支持在 3D 拼图底盘上逐块拼合归位与沿海/沿河高亮） | `room3d` 书桌光；机位 `top`/`tilt`/`detail`；点击拾取翻转/归位省块 | `filterGroup`, `selectedProv`, `placedProvs`, `stampMode` |
| 39 | `huline` | **T** | 3D 中国立体人口柱状地图：基于真实县级/省区人口密度生成数千根 `InstancedMesh` 人口柱，正中央插入一道可实时平移旋转的发光红玻璃板（黑河—腾冲胡焕庸线），清晰展现东南柱林如山、西北稀疏平缓的震撼对比 | 侧逆影棚光突出柱林层次；机位 `overview`/`southeast`/`northwest` | `censusYear`, `lineOffset`, `lineAngle`, `showDots`, `comparePair` |
| 40 | `ethnic` | **T+P** | 双场景：①`map` 3D 中国地形上各民族聚居色块与发光标注点（突出壮/回/维/蒙/藏等分布）；②`house` 6 种典型传统民居高精 3D 旋转模型（蒙古包、傣族竹楼、藏族碉房、湘西吊脚楼、陕北窑洞、北京四合院，使用 `plateGL` / PBR 混合材质） | 暖日光；机位 `map`/`house`；360° 旋转细看民居结构 | `sceneMode`, `selectedEthnic`, `houseKey` |
| 41 | `steps` | **T** | **可实时切开的 3D 中国三级阶梯地形模型**：青藏高原（>4000m 第一阶梯）→ 高原盆地（1000–2000m 第二阶梯）→ 东部平原丘陵（<500m 第三阶梯），高亮昆仑—祁连—横断与大兴安岭—太行—巫山—雪峰两道分界山脉；拖 `slicePos` 用 `ClippingPlane` 沿 36°N/30°N/经线劈开展示阶梯状地质纵断面与阶梯水电站落差 | 斜射阳光强调山脉纹理；机位 `overview`/`slice36`/`slice30`/`hydro` | `sliceAxis`, `slicePos`, `showStairs`, `showHydro`, `landformType`, `mountainGroup` |
| 42 | `isotherm` | **T** | **极具创意的 3D 气温地形图**：把中国 1 月或 7 月平均气温直接映射为网格高度（温暖南方高耸如山，严寒北方低陷如谷），并在海拔 `0°C` 处横穿一块半透明冰蓝折射「**0°C 玻璃板**」——1 月时玻璃板切线恰好吻合秦岭—淮河线，青藏高原如孤岛下沉穿破冰面！支持 3D 温度计探针沿哈尔滨→海口移动 | 冰蓝/暖红双色阶 Shader；机位 `jan`/`jul`/`qinghai`/`northSouth` | `month`, `probeLat`, `probeLon`, `showZeroPlane`, `tempZone`, `sliceMode` |
| 43 | `monsoon` | **T** | 3D 亚洲东部地形沙盘（含青藏高原屏障与太平洋/印度洋海域）：数千条 3D 丝带流线粒子渲染冬（西北/东北冷蓝风）与夏（东南/西南暖湿青绿风）季风，配合随 `month` 北推南撤的动态降雨云带与 800mm/400mm 发光等值线 | 季风云影光；机位 `eastAsia`/`rainbelt`/`winter` | `season`, `month`, `play`, `showIsohyets`, `rainYear` |
| 44 | `rivers` | **T+D** | 双场景：①`basin` 3D 中国地形水系模型（发光外流河/内流河网、咸淡水湖泊、3D 红色小船沿长江或黄河从青藏源头顺阶梯瀑布/三峡水电站直奔入海）；②`hangingRiver` **黄河下游「地上河」3D 剖面沙盘**（含沙水流抬高河床高于两岸开封城房屋、堤坝加高与「束水攻沙」冲刷动态演示） | 水面高光；机位 `basin`/`boat`/`hangingRiver` | `sceneMode`, `river`, `boatT`, `showBasins`, `siltLoad` |
| 45 | `resources` | **T** | 3D 中国自然资源立体分布图：煤（黑色矿晶柱）、油气盆地（钻井架微缩）、三稀金属（晶体标）、近海四大渔场/长芦盐场/海上油气平台与远洋科考航线；切换图层时各类资源模型弹跳升起 | 影棚暖光；机位 `overview`/`northCoal`/`marine` | `layer`, `categoryFilter`, `routeKey`, `depletionYear` |
| 46 | `landuse` | **T+D** | 三场景：①`china` 3D 中国耕地/林地/草地/荒漠植被覆盖与 400mm 发光线；②`terrace` **一步步修筑水平梯田 3D 动态演示**（陡坡切平→砌石埂→引水蓄墒→减少水土流失）；③`northwest` 西北干旱区从雪山到盆地「宜林/草/耕/湿/沙」垂直立体沙盘 | 自然日光；机位 `china`/`terrace`/`northwest` | `zoneMode`, `landType`, `terraceStep`, `show400mm` |
| 47 | `water` | **T** | 3D 中国动态径流与南水北调水系地图：长江/黄河/珠江/松花江等河道宽度与水位随 `month` 丰枯期实时脉冲呼吸；**南水北调东线（京杭运河梯级泵站）、中线（丹江口自流北上穿黄工程）、西线 3 条立体发光水脉动态输水动画** | 清透水光；机位 `china`/`middleRoute`/`eastRoute`/`jingjinji` | `month`, `waterYear`, `transferLine`, `reservoirLevel` |
| 48 | `transport` | **T+D** | 双场景：①`chinaNet` 3D 中国地形上「八纵八横」发光高铁网与高速网（动态发光列车穿梭 + 选城市向外扩散 3D 等时涟漪圈）；②`engineering` 超级交通工程 3D 微缩切换（花江峡谷悬索桥、港珠澳桥岛隧、青藏铁路以桥代路冻土热棒、墨脱盘山路） | 夜景/日景切换；机位 `chinaNet`/`bridge`/`tibetRail` | `sceneMode`, `netLayer`, `originCity`, `isoHours`, `projectId` |
| 49 | `ricewheat` | **T+D** | 双场景：①`chinaAgri` 3D 中国农业分布（秦岭—淮河线以北金黄麦浪、以南水田镜面、西部牧区绿洲 + 四带熟制随 `month` 变色）；②`greenhouse` **走进现代化智能温室 3D 室内漫游**（玻璃穹顶、无土栽培架、自动补光灯、滴灌雾化与传感器，响应温度/光照控制） | 日光/温室补光；机位 `chinaAgri`/`greenhouseInside` | `sceneMode`, `month`, `cropLayer`, `greenhouseTemp`, `greenhouseLight` |
| 50 | `industry` | **T** | 3D 中国工业分布立体地图：东部沿海（辽中南/京津唐/沪宁杭/珠三角）与长江沿线点亮高密度 3D 工厂/港口龙门吊/科技园集群（占 80%），叠加「东数西算」8 大算力枢纽发光数据弧线与风光新能源基地 | 科技蓝+暖工光；机位 `china`/`coastal`/`eastDataWest` | `beltFilter`, `factorySite`, `showEastDataWest`, `lowCarbonYear`, `heavyEquipId` |
| 51 | `typhoon` | **T+D** | 三场景：①`disasterMap` 3D 中国自然灾害地形图（旋转 3D 螺旋云墙台风眼随 `typhoonProgress` 登陆东南沿海掀起风暴潮，叠地震/滑坡带）；②`dujiangyan` **都江堰水利工程 3D 沙盘**（鱼嘴分水堤、飞沙堰溢洪道、宝瓶口与岷江水流粒子演示四六分水、二八排沙）；③`valleyTown` 山谷小镇防灾避险 3D 沙盘（暴雨触发滑坡/泥石流沿沟冲下与高地避险路线） | 暴风云影/清朗日光；机位 `disasterMap`/`dujiangyan`/`valleyTown` | `sceneMode`, `typhoonProgress`, `disasterType`, `floodFlow` |

### 3.4 八年级下册 `8b` 全部 14 个 3D 场景（`src/scenes3d/8b/`，14/14 课）

| 序号 | Slug | 原型 | 3D 几何/模型、材质与着色器规格 | 光照/相机与手势 | 参数联动 (`engine.state`) |
| :-: | --- | :-: | --- | --- | --- |
| 52 | `regions` | **T** | 3D 中国四大地理区域地形图：四区以清晰柔和色调区分，可拖动的秦岭—淮河立体山脉光幕横贯东西，并演示冬季冷空气北来被秦岭山体阻挡滞留的 3D 气流粒子 | 明亮自然光；机位 `china`/`qinling`/`northwest`/`qinghai` | `dividerLat`, `overlayLayer`, `selectedRegion` |
| 53 | `north` | **T+D** | 双场景：①`northMap` 3D 北方地区地形（东北黑土、华北黄土平原、黄土高原、渤海黄海）；②`wheatField` **华北平原麦田的一年 3D 微缩**（冬小麦返青→拔节抽穗→金黄麦浪→收割耕播，叠加春旱龟裂土地与旋转喷灌/滴灌水幕动画） | 四季变换日光；机位 `northMap`/`wheatField` | `sceneMode`, `month`, `soilLayer`, `irrigationMode` |
| 54 | `northeast` | **T+D** | 3D 东北三省「山环水绕」地形模型（大小兴安岭+长白山马蹄形林海雪原 + 三江/松嫩/辽河平原 + 四界河 + 扎龙湿地）：冬季覆动态厚雪层，且可垂直切开肥沃黑土层展示腐殖质深色剖面；叠加矿区与大庆油田管线 | 冰雪清冷斜光；机位 `northeast`/`soilCut`/`snow` | `sliceDepth`, `month`, `showSnow`, `showWetland`, `industryLayer` |
| 55 | `loess` | **T+D** | 双场景：①`plateau` 3D 黄土高原全域模型（千沟万壑微雕法线、塬/梁/峁/川四大典型地貌特写、2000–2024 MODIS 逐年由黄变绿着色）；②`basin` **绥德 / 洛川真实地形小流域 3D 暴雨泥沙实验沙盘**（实时暴雨粒子冲刷坡面，沟谷径流颜色随 `vegCover`/`hasTerrace`/`hasCheckDam` 由浑浊黄泥变清澈！） | 暴雨阴天 ↔ 晴日绿坡；机位 `plateau`/`suide`/`luochuan` | `basinSite`, `landformType`, `rainIntensity`, `vegCover`, `hasTerrace`, `hasCheckDam`, `modisYear` |
| 56 | `beijing` | **T+P** | 双场景：①`terrain` 3D 北京西北山地（太行/燕山）+ 东南华北平原地形（京密引水渠沿山麓高线绕西北自流入城水流动画）；②`oldCity` **北京「凸」字形旧城与 7.8km 中轴线 3D 沙盘**（永定门→前门→天安门→故宫紫禁城红墙黄瓦→景山→钟鼓楼 + 环放射路网，沿 `axisProgress` 漫游点亮每座古建） | 京城秋日暖金光；机位 `terrain`/`oldCity`/`axisWalk` | `sceneMode`, `axisProgress`, `selectedLandmark`, `ringRoadLayer` |
| 57 | `south` | **T+D** | 三场景：①`southMap` 3D 南方地区地形（云贵喀斯特峰林、丹霞赤壁、东南丘陵红土茶园、四川盆地）；②`dujiangyan` 复用/特化都江堰滋润成都平原沙盘；③`fishRiceYear` **鱼米之乡的一年 3D 微缩**（水田插秧稻浪、鱼塘波光、山坡梯田茶园随 `month` 同步演化） | 温润湿光；机位 `southMap`/`dujiangyan`/`fishRiceYear` | `sceneMode`, `month`, `landformType` |
| 58 | `delta` | **T+P** | 双场景：①`deltaMap` 3D 长江三角洲「箭与弓」水网平原与上海—苏杭宁城市灯群；②`waterTown` **江南水乡古镇 3D 模型**（采用 `plateGL` 风格白墙黛瓦、石拱桥、河埠头、垂柳与 `AnimeWater` 倒影河道，乌篷船随 `boatProgress` 摇橹穿桥驶向现代上海天际线） | 江南水墨晴光+倒影；机位 `deltaMap`/`waterTown`/`boatView` | `sceneMode`, `boatProgress`, `selectedTown`, `cityYear` |
| 59 | `hkmacao` | **T+D** | 双场景：①`pearlRiver` 3D 珠江口沙盘（香港/澳门/深圳/珠海，完整 **55km 港珠澳大桥：斜拉桥→东西人工岛→海底沉管隧道**，镜头可随车钻入透明剖切海底隧道并见头顶万吨货轮驶过！）；②`victoriaHarbor` **维多利亚港城市沙盘**（展现太平山翠绿郊野公园与沿海填海摩天楼群的「上天入海」空间对比） | 海港日光/维港微暮光；机位 `pearlRiver`/`bridgeTunnel`/`victoriaHarbor` | `sceneMode`, `driveProgress`, `reclaimYear`, `showGbaLinks` |
| 60 | `taiwan` | **T** | 3D 台湾岛及台湾海峡地形沙盘（东部中央山脉与 3952m 玉山、西部平原、澎湖/钓鱼岛等、可拖动的发光东西剖切平面）：**海平面 `seaLevelM`（`0 m → -120 m`）连续下降时，台湾海峡浅水退去露出古大陆架陆桥，直观证明台湾与大陆地质一体！** | 清澈海蓝折射水Shader；机位 `island`/`slice`/`straitBridge` | `sectionX`, `seaLevelM`, `showPop`, `econPeriod` |
| 61 | `northwest` | **T+D** | 双场景：①`nwMap` 3D 西北地区高原盆地地形，推动 3D 积雨云自东向西飘行，云体逐渐缩小雨量减弱，地表着色同步从绿草原→浅黄荒漠草原→戈壁大漠过渡，并标注酒泉发射塔与绿洲；②`karez` **新疆坎儿井 3D 地质剖切沙盘**（天山雪峰→透水砾石层→一排竖井→地下暗渠发光蓝水流→出露明渠→涝坝→葡萄园绿洲，直观展示如何防高温蒸发） | 干燥高原强日光；机位 `nwMap`/`karezCut` | `sceneMode`, `cloudLon`, `karezFlow`, `agriRegion` |
| 62 | `tarim` | **T+D** | 三场景：①`basin` 3D 塔里木盆地（天山与昆仑山夹峙塔克拉玛干沙丘，沿经线切开；拖 `month` 见夏季高山冰川融水沿冲积扇流向盆缘珍珠链状绿洲城镇）；②`desertRoad` 塔里木沙漠公路 3D 微缩（公路两侧网格草方格固沙带与滴灌防护林带）；③`pipeline` 全国 3D 地形上西气东输一线/二线发光天然气管道动画 | 大漠落日暖金光；机位 `basin`/`desertRoad`/`pipeline` | `sceneMode`, `sectionLon`, `month`, `gasLine` |
| 63 | `plateau` | **T+D** | 三场景：①`plateauMap` 3D 青藏高原 4000m+ 地形、雪山冰川、青藏铁路穿梭列车与大江源头；②`lhasaDay` **拉萨河谷的一天 3D 光影演示**（24h 太阳轨迹、清澈稀薄大气强辐射与巨大昼夜温差）；③`villageSolar` **雅鲁藏布江谷地青稞村落、碉房与「光伏羊」生态光伏电站 3D 沙盘**（拖青稞田海拔高度即时呈现高寒冻害对比） | 澄澈高原高对比阳光；机位 `plateauMap`/`lhasaDay`/`villageSolar` | `sceneMode`, `hourOfDay`, `fieldElevation`, `railProgress`, `solarTilt` |
| 64 | `sanjiang` | **T+D** | 三场景：①`sanjiangMap` 3D 三江源国家公园三园区地形（长江/黄河/澜沧江源头雪山冰川与河谷汇流，标注 1952/1978/1985 黄河源考察约古宗列曲与卡日曲）；②`marshBlock` **宽谷沼泽地质块状图 3D 剖切**（表层草甸沼泽水洼 + 冰川地下水补给 + 底层深蓝不透水多年冻土层阻隔下渗）；③`village` 高原传统牧场 vs 生态移民新村对比沙盘 | 高原清透雪光；机位 `sanjiangMap`/`marshBlock`/`village` | `sceneMode`, `meltRate`, `cutActive`, `expeditionYear`, `parkZone` |
| 65 | `chinaworld` | **G+D** | 三场景模式：①`earth` **星空里的中国力量 3D 地球**（在轨运行的北斗卫星星座发光轨道、远洋集装箱航线与中欧班列、维和任务区光点）；②`shenzhen` **深圳 1980—2025 城市沙盘**（拖 `shenzhenYear` 看渔村稻田拔地而起长出平安金融中心/前海现代摩天楼群与跨海大桥！）；③`saihanba` **塞罕坝荒漠变林海 3D 沙盘**（拖 `saihanbaYear` 看漫天黄沙枯地生长出 `InstancedMesh` 万亩苍翠松林！） | 星空地球光 + 城市/林海晴光；机位 `earth`/`shenzhen`/`saihanba` | `sceneMode`, `globeLayer`, `shenzhenYear`, `saihanbaYear`, `timelineYear` |

---

## 4. 明确排除的 5 个纯 2D 实验（Pi 无需为其创建 3D 文件）

| Slug | 册别/课名 | 排除依据 |
| --- | --- | --- |
| `shape` | 7a-02 地球的形状和大小 | 公开 `meta` 与 `play` 为纯 2D 航海/实证对比；`hasScene3D('shape') === false` |
| `scale` | 7a-06 比例尺 | 公开 `meta` 与 `play` 为书桌 2D 校园地图+直尺量算；`hasScene3D('scale') === false` |
| `legend` | 7a-07 方向和图例 | 公开 `meta` 与 `play` 为 2D 平面/指向标/经纬网寻路；`hasScene3D('legend') === false` |
| `profile` | 7a-09 地形剖面图 | 公开 `meta` 与 `play` 为 2D 切线描点/剖面配对/通视射线；`hasScene3D('profile') === false` |
| `mapchoice` | 7a-10 地图的选择 | 公开 `meta` 与 `play` 为 2D 多类地图切换与 6 趟情景配图；`hasScene3D('mapchoice') === false` |

---

## 5. `src/scenes3d/registry.ts` 验收与注册清单

Pi 交付 `src/scenes3d/registry.ts` 时，必须严格导出 `Scene3DRegistry`（`hasScene3D`, `loadScene3D`, `preloadScene3D`, `getImplementedSceneSlugs`）：
- `hasScene3D(slug)` 仅对上述 **60 个 `Scene3DLabSlug`** 返回 `true`，对 5 个 `Pure2DLabSlug` 返回 `false`。
- 每个 3D 场景均通过动态 `import('./7a/globe')` 等代码分割按需加载，严禁在首屏同步打入全部 60 个场景导致首页包体膨胀！
- 随 Wave 0→Wave 4 推进，`getImplementedSceneSlugs().length` 逐步达到 `2 → 17 → 31 → 46 → 60`（100% 完成时所有 60 项均非占位且通过 `tsc --noEmit` 与无报错渲染验收）。
