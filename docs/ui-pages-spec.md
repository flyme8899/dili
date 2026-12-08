# UI 页面、设计系统与全量 65 课 2D/交互复刻规格书（UI & Pages Spec）

> **目标受众**：编程助手（Codex CLI）  
> **文件所有权**：负责除 `src/scenes3d/**`、`src/components/three/**` 与锁定契约 `src/contracts/scene3d.ts` 之外的**全部工程文件**。  
> **覆盖标准（全站 100% 零遗漏）**：首页 `/`、协议页 `/agreement`、PWA 离线壳、65 张首页手绘 SVG 书页插图、共用书册壳与 2D/3D 外壳、**全部 4 册 65 个交互实验（含 2 课完整观测源码 1:1 复刻 + 63 课基于公开元数据/插图/教材的 Clean-Room 1:1 复刻）**。

---

## 1. 全局设计系统与视觉令牌（100% `observed` 依据 E1/CSS）

### 1.1 明暗双主题 CSS 变量（`src/styles/tokens.css`）

#### 浅色主题（默认，`:root`）
- **书桌与导航**：`--desk: #ddd2bd`、`--nav: #efe9de`、`--lamp: rgba(255, 251, 240, .72)`、`--vignette: rgba(96, 72, 40, .16)`
- **纸面与书页**：`--paper: #fbf7ec`、`--head: #faf6ee`、`--surface: #fffdf6`、`--alt: #f1eadb`、`--shade: #cdbfa8`、`--paper-edge: rgba(120, 100, 72, .24)`
- **墨色与线条**：`--ink: #2f261e`、`--ink-2: #4a3f34`、`--soft: #6f6150`、`--line: #8a7c68`、`--rule: #3a3029`
- **语义强调色**：`--red: #b23a38`、`--gold: #e5b45a`、`--amber: #c9771a`、`--blue: #2b67a3`、`--mark: rgba(229, 180, 90, .45)`
- **四册书签主题色**：
  - 七年级上 `7a`：`color: #b23a38`, `tint: #f3e2dc`
  - 七年级下 `7b`：`color: #c06f17`, `tint: #f4e7d2`
  - 八年级上 `8a`：`color: #2b67a3`, `tint: #dfe7ef`
  - 八年级下 `8b`：`color: #3d7a4f`, `tint: #e0eadf`
- **步骤标签 7 阶色**：`--t1: #b23a38`, `--t2: #c06f17`, `--t3: #2b67a3`, `--t4: #3d7a4f`, `--t5: #8a4f6e`, `--t6: #2b7471`, `--t7: #7a4a3a`
- **纸页立体阴影**：
  - `--paper-shadow: 0 1px 1px rgba(70,52,30,.12), 2px 3px 6px -2px rgba(70,52,30,.16), 10px 18px 32px -16px rgba(70,52,30,.42)`
  - `--paper-lift: 0 1px 1px rgba(70,52,30,.08), 4px 8px 14px -6px rgba(70,52,30,.18), 18px 32px 50px -20px rgba(70,52,30,.48)`
- **书桌材质**：
  - `--grain`：240×240 内联 SVG `feTurbulence(baseFrequency='.85 .32' numOctaves='3' seed='7')` 暖棕纤维纸纹。
  - `--doodle`：560×560 内联 SVG 线描地理涂鸦平铺（山脉、指南针、地球仪、帆船、松树、太阳、波浪、云、树叶、定位针、等高线岛、小屋、星点，浅色描边 `#5a4630` 透明度 `0.17`）。

#### 深色主题（`html[data-theme="dark"]`）——「夜灯下的书桌」隐喻
- **书桌变深暖黑曜棕**：`--desk: #1b1713`、`--nav: #221d18`、`--surface: #2a241e`、`--alt: #2e2720`、`--ink: #ece3d2`、`--soft: #a99c86`、`--line: #6d5f4f`、`--shade: #3d342b`、`--lamp: rgba(255,196,122,.1)`、`--vignette: rgba(0,0,0,.42)`；涂鸦线改 `#f1e4cc` 透明度 `0.1`。
- **实验页背景**：`radial-gradient(120% 90% at 50% 38%, #2c251e, #1d1915 70%, #15120f)`。
- **核心保真规则**：**书本 `.book` 与首页插图预览卡 `.preview` 在深色模式下始终保持米白纸面（`--paper: #fbf7ec`，`--ink: #2f261e`），仅叠加 `filter: brightness(.95)`**，模拟深夜台灯照亮实体纸册的阅读质感！
- **无闪烁切换**：`index.html` `<head>` 内联脚本在渲染前读取 `localStorage.getItem('geo-theme') === 'dark'` 写入 `document.documentElement.dataset.theme = 'dark'`；点击主题按钮时，若浏览器支持 `document.startViewTransition` 且未开启 `prefers-reduced-motion`，加 `theme-fade` 类平滑淡变并用 `flushSync` 同步 React 状态。

### 1.2 字体系统与手绘光标
- **在线字体（国内直连 npmmirror，离线自动平滑回退系统字）**：
  - `--serif: "Young Serif", "Noto Serif SC", "Songti SC", "STSong", serif`
  - `--song: "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif`
  - `--hand: "LXGW WenKai Screen", "Kaiti SC", "STKaiti", "KaiTi", cursive`
  - `--sans: "DM Sans", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`
  - `--hei: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif`
  - 在 `index.html` 加载 `@fontsource/noto-serif-sc` (400/500/600/900)、`@fontsource/young-serif` (400)、`@fontsource/dm-sans` (400/500/600)、`lxgw-wenkai-screen-webfont` (1.7.0)。
- **8 种手绘光标（`1x` + `@2x` `image-set`）**：`--cur-default` (热点 `4 3`)、`--cur-pointer` (`12 1`)、`--cur-grab` (`15 12`)、`--cur-grabbing` (`15 11`)、`--cur-crosshair` (`14 13`)、`--cur-move`、`--cur-ew-resize`、`--cur-ns-resize`、`--cur-not-allowed`（仅在 `@media (any-pointer: fine)` 启用）。

### 1.3 手绘抖动边框引擎（`src/utils/handWobble.ts`）与页面转场
- **HandWobble（1:1 复刻 `bookOpen-B3RzuY8I.js`）**：
  - 全局挂载隐藏 `<svg class="hand-defs"><filter id="hand-wob">`（`feTurbulence baseFrequency="0.02" numOctaves="1" seed="4"` + `feDisplacementMap scale="1.6"`）。
  - 通过 `MutationObserver` + `ResizeObserver` 监听 `.notes, .cn, .teach` 内部匹配 `hand-wob` 滤镜的容器与分隔线，使用 **FNV-1a DOM 路径哈希 + Mulberry32 PRNG** 生成确定性手绘三次贝塞尔圆角框与波浪墨线 SVG Data URL 写入 `--hla` / `--hlb` / `--hlr` CSS 变量，避免高分屏滤镜发糊。
- **跨页与书册转场**：
  - 声明 `@view-transition { navigation: auto; }`（`prefers-reduced-motion: reduce` 下关闭）。
  - 进入实验页时播放 `book-ready` → `book-emerge`（1100ms 纸册浮出）；返回首页时触发 `book-recede`（`book-sink` 290ms 沉回书桌），URL 携带 `?p={slug}` 让首页自动选中并高亮刚刚看过的那一页。

### 1.4 响应式断点与 PWA 离线配置
- **关键断点**：`<= 1180px`、`<= 1120px`（右侧控制台宽度 `clamp(290px, 31vw, 336px)` vs 宽屏 `clamp(330px, 24vw, 420px)`）、`<= 960px / 900px`（双页书册折叠为上下堆叠）、`<= 760px`（3D 剧场控制台改底部抽屉占 50% 高）、`<= 640px`（首页目录右侧改为横向滚动卡片轮播 `.plates`）。
- **PWA (`public/manifest.webmanifest`, `public/sw.js`)**：`display: "fullscreen"`, `display_override: ["fullscreen", "standalone"]`, `theme_color: "#fbf7ec"`, `background_color: "#fbf7ec"`, `viewport-fit=cover` 适配平板安全区；离线缓存全站构建资源（本地克隆版无登录门禁，全部 65 课均可离线畅用）。

---

## 2. 首页 `/`、协议页 `/agreement` 与 65 张手绘插图页规格

### 2.1 首页 `/` (`src/pages/HomePage.tsx`)
1. **顶栏 `<header class="nav">`（高 `--nav-h: 74px`，滚动 > 6px 加 `.lifted` 投影）**：
   - 左：`<a class="brand" href="#top">` 含 48×48 Logo 与两行字 `"粒子先生的"` / `"地理小册"`。
   - 右：
     - **站内快搜按钮（`SearchTrigger`）**：支持按课名、单元、实验标题、知识点实时检索全部 65 课并直达。
     - **浅色/深色切换钮（`.icon-btn.theme-tg`）**：太阳/月亮图标旋转缩放过渡，触发 `startViewTransition`。
     - **用户与历史菜单（`.user`）**：
       - 显示本地学习进度（已看 `seen.size / 65` 页）与「最近看过」（最多 5 条 `localStorage['geo-recent']`，无记录时提示 `"还没有看过的页。点开任意一页，这里就会记下来。"`）。
       - 显示「本地离线畅享版 · 全站 65 课已解锁」状态标签，并提供纯前端演示态的「账号/会员信息」与「重置学习记录」入口（零外部后端请求）。
2. **背景视差层 (`DeskSky.tsx`)**：
   - 随 `window.scrollY` 以 `translate3d(0, -(scrollY * 0.78) % 560 px, 0)` 平滑视差移动，包含窗格斜阳光束 `.sun-beam`、缓慢飘动云影 `cloud-move` 与摇曳树叶 `leaf-sway`（深色模式隐藏日光格与云影，仅保留柔光台灯晕）。
3. **Hero 区 `<section class="hero">`**：
   - 左侧文案：Kicker `"人教版初中地理 · 七、八年级"`、主标题 `<h1>地理小册</h1>`、导语文案（1:1 复刻原站导语）。
   - **「想一想」交互提问卡（`.notes.hero-think > .q-card`）**：内置精选趣味地理问题队列（每题绑定一个 `sheetId`），点 `"换一个"` 切换问题并触发右侧三张书页发牌动画；点 `"找答案 →"` 平滑滚动到目录 `#atlas` 并自动切到对应册别与页码。
   - CTA 按钮组：主红按钮 `.btn-red` `"随便翻翻"` (`#gallery`) + 文字链 `.btn-link` `"从地球仪开始 →"` (`/globe`)。
   - **右侧 3 张书页扑克发牌栈（`.hero-sheets`）**：
     - 3 个固定槽位 transform：`slot-0: translate(0%, 15%) rotate(-5deg)`、`slot-1: translate(62%, 0%) rotate(4deg)`、`slot-2: translate(34%, 39%) rotate(-1.2deg)`。
     - 切换时用 **Web Animations API (`duration: 900ms`, `id: "deal"`)** 将目标书页从底层抽出（`offset: 0.44` 到 `translate(12%, 70%) rotate(-3deg) scale(1.02)`），在 `offset: 0.47` 瞬间切到 `zIndex: 9` 并抬升投影，再落回顶层 `slot-2`；被挤出的一张以 `420ms` 滑向 `translate(-5%, 22%) rotate(-8deg)` 淡出。点击任意书页跳转到目录对应项。
4. **全站 4 册目录画廊 `<section class="gallery" id="gallery">` (`AtlasCatalog.tsx`)**：
   - 标题 `"目录"` + 副标题 `"依据人教版初中地理教材编排，涵盖七、八年级上下册。"`。
   - **4 册 Tab 栏（`.atlas-tabs`, `role="tablist"`）**：支持左右/上下方向键循环切换；`7a/7b/8a/8b` 各自注入 `--bc: book.color`，底部滑块 `.at-bar` 按选中按钮 `offsetLeft/offsetWidth` 平滑滑动。
   - **桌面端左栏——平衡双栏 TOC（`.toc`）**：
     - 使用原站 `Xn` 均衡分栏算法（每单元权重 `1.5 + pages.length`）将当前册所有单元均匀拆为左右 2 列 `.toc-col`。
     - **磁性悬浮光带（`.tp-glow`）** 跟随当前高亮行坐标与尺寸滑动。
     - **对角悬停意图锥算法**：记录最近 160ms 内最多 6 个鼠标采样点，当检测到鼠标正朝右侧 `.atlas-view` 预览区斜向移动时，延迟 60–90ms 再切换悬停预览，防止斜移去点「打开小册」时误切到相邻课！
     - 每行显示：`课名` + `实验标题` + 徽章（免费旗舰标 `试看`，其余本地全解锁或可选展示 `全站已解锁`）+ 虚线引导线 + 册内页码 `no`。
   - **桌面端右栏——实时纸页发牌预览（`.pv-stack`）**：
     - 切课触发 `pv-under` + `pv-top.dealt` 纸页叠换动画，上方渲染该课 **400×400 实时程序化手绘 SVG 书页（`<SheetCard>`）**，底部 `<figcaption class="pv-cap">` 显示课名、一句话提示 `hint` 及 `"打开小册 →"` 按钮。
   - **移动端（`<= 640px`）**：目录项点击自动平滑横滑对应卡片 `.plates > .card`，显示手绘 SVG 书页 + 图标 + 课名 + 提示。
5. **页脚 `<footer class="foot">`**：`© 2026 · 粒子先生的地理小册（本地复刻版） · 会员服务协议 (/agreement)`。

### 2.2 协议页 `/agreement` (`src/pages/AgreementPage.tsx`)
- 顶栏 `"← 回到地理小册"` 返回 `/`；纸面卡片容器内渲染 `src/data/agreement.ts` 的 5 章条款（一、服务内容与账号互通说明；二、套餐类型与有效期规则；三、设备使用规范与防共享；四、费用与退款政策；五、知识产权与联系方式），并注明本地克隆版离线教学说明。

### 2.3 全部 65 张手绘 SVG 书页插图与图标（`src/utils/draw.ts` + `src/sheets/**`）
- **`src/utils/draw.ts`**（1:1 复刻 `draw-CxnKbJkS.js`）：提供固定色板（`ink:#2f261e, soft:#6f6150, paper:#fbf7ec, surface:#fffdf6, cream:#f3ead7, red:#b23a38, gold:#e5b45a, sea:#b4cfda, sea2:#94b6c8, sand:#e6d7ae, leaf:#a9bf8c, leaf2:#86a46f, wood:#d4ad78, stone:#cfc6b6, roof:#c8695a, shade:#cdbfa8, snow:#f4efe6, blue:#5f86a0`）、多边形/折线/圆/圆角胶囊标签/带圆点引线注记、等轴测投影器 `iso(ox,oy,scale)`、等轴测方块 `isoBox`、坡顶小屋 `isoHouse`、阔叶树/松树/小人/云朵/太阳/雨丝/雪花、手绘抖动包裹 `wrapSvg(body, defs)`。
- **全部 65 张书页按原站 8 组懒加载**（`group1-core` 19 张 + `group2` 6 张 + `group3` 7 张 + `group4` 6 张 + `group5` 7 张 + `group6` 6 张 + `group7` 6 张 + `group8` 8 张 = **65 张，100% 齐全**），每张均包含统一书页框架（左上分册/单元印记、标题 `title`、副标题 `sub`、400×400 核心主题手绘插图、右上角两行角标 `cnt`、底注 `foot`），并与 `src/data/catalog.ts` 中的 `points[]` 和 `play` 一一对应。

---

## 3. 共用实验页书册壳与 2D/3D 外壳规格（`src/components/lab/**`）

### 3.1 `LabBookLayout.tsx`（双页实体书册外壳）
- **顶栏**：左侧 `"← 回到地理小册"`（带 `?p={slug}`），中间当前册别 · 单元 · 课名标题，右侧操作区：`"教师提示 (T)"` 按钮、`"复位 (R)"` 按钮、浅/深色切换钮。
- **书册主体（`.book`）**：左右对开两页纸面（桌面端左页舞台 `.stage` 约占 58–62%，右页知识与交互控制 `.notes` 占 38–42%，中间书脊阴影；窄屏 `<= 900px` 改为上下两段）：
  - **左页 `.stage`**：
    - 顶部轻提示胶囊 `.hint`（首次操作或点开后可淡出）。
    - 中央 2D Canvas / SVG / D3 互动舞台（自动适应 DPR `<= 2` 与 `ResizeObserver`）。
    - 右上/左上浮动图例 `.legend`。
    - 底部控制条 `.views`：视角/播放/动画主按钮，以及 **若 `hasScene3D(slug)` 为 true，固定在左下角或显眼位置提供带立方体图标的 `"拿出来看"`（快捷键 `F`）按钮**！
    - 自动挂载 **`MapZoomLightbox.tsx`（`.mz`）**：在任意 2D 地图/图表 Canvas 区域悬浮显示 `"放大"` 按钮（并支持双指捏开 `1.18x` 与 `Ctrl+滚轮`），点击弹出全屏高精矢量重绘放大镜，支持拖动平移、滚轮缩放、`− / 100% / + / 看整幅(0) / 放回书页(Esc)`，且放大后图上的热区点击依旧透传生效。
  - **右页 `.notes`**：
    - 步骤页码与标题（`.n-step`, `.n-sub`）。
    - 导语与交互控制台（滑块 `TickSlider`、开关 `ToggleSwitch`、预设胶囊 `PresetPills`、读数卡 `Readout`、随堂测验 `InteractiveQuiz`）。
    - 折叠/展开式 `"想一想"` 问题 + `"解析"` 卡片（`.think`）。
    - 教材核心知识点列表（`.points`，与 `catalog.ts` 对应）。
    - 底部翻页器（`.pager`：上一步 / 页码点 / 下一步）。
  - **书册底部全局步骤标签栏（`.tabs`）**：编号 `1..N`，各自着色 `--tc: var(--t1..t7)`，支持键盘 `1`–`9` 直达、`←`/`→` 切换。
- **空闲静默预热**：进入任一 3D 课后，调用 `idlePreload` 在用户空闲 > 1200ms 且 2D 无动画时后台执行 `preloadScene3D(slug, { idle: true })`，保证点 `"拿出来看"` 时几乎零等待！

### 3.2 `Theater3D.tsx`（3D 剧场宿主 Portal——与 Pi 的唯一对接点）
- 1:1 复刻 `lab-B-6R-7gt.js` 中 `Pd` 组件结构并严格绑定 `src/contracts/scene3d.ts`：
  - 使用 `createPortal(..., document.body)` 渲染 `.theater`（动态类：`ph-${phase}`、`panel`、`idle`（非触控鼠标静止 3500ms 自动隐藏 HUD）、`panmode`）。
  - 内部层次：`.th-dim` → `.th-win`（含 `.th-bg`、Pi 插入的 `canvas.th-gl`、`.th-vig`、`<svg class="th-svg">`、`<div class="th-labels">`）→ `.th-chrome`（顶栏步骤卡 `.th-tabs`、左上图例 `.th-legend`、底部提示 `.th-hint`、底部操控坞 `.th-dock`、右侧控制台 `ConsolePanel` `.cn`、收起拉手 `.th-pull`、教师提示抽屉 `TeacherDrawer`）。
  - `.th-dock` 完整功能：播放/形态主切换钮（`play` 配置）、视角单选组（`views` 配置）、**`转 / 移` 单指操作模式切换** + **长按连续 `＋`/`－` 缩放按钮**（派发 `WheelEvent` 至 `canvas.th-gl`）、`复位 (R)`、`放回书里 (Esc)`。
  - **全局快捷键**：`F` 打开/关闭 3D 剧场、`H` 收起/展开右侧控制台、`T` 教师提示、`P` 播放/暂停或形态切换、`R` 复位、`Esc` 关闭面板或放回书里、`1`–`9` 切步骤。
  - **防误触守护（`touchGuard.ts`）**：在 `.th-win` 内捕获触控事件，拦截接触面积 `> 64px` 的手掌误触与第 3 根多余手指。

---

## 4. 两课公开旗舰实验 1:1 精确复刻规格（`observed`）

### 4.1 `/globe`（7a-03 · 经纬网 · `桌上的地球仪`）—— `src/labs/7a/globe.tsx`
- **证据依据**：E3 (`e-B4KhrOI8.js`, `c-B-gbQlD_.js`, `r-IuZyJ--n.css`)。
- **4 个知识点步骤 (`lessons`)**：
  1. `globe`（认识地球仪）：演示地轴（假想轴、与水平面 66.5° / 与竖直 23.5°）、南北极点、自西向东自转（北极俯视逆时针、南极俯视顺时针）；开关「标出倾斜角度 (`angles`)」、播放「转一转 (`spin`)」、视角切换「从侧面看 (`front`) / 从北极上空看 (`north`) / 从南极上空看 (`south`)」；呈现平均半径 6371 km、赤道周长约 4 万 km、表面积约 5.1 亿 km²。
  2. `lat`（纬线和纬度）：拖动纬度标尺（`-90°`～`+90°`）或点击地球仪，实时读出纬线圆长度比（如 `60°` 为赤道一半、`90°` 缩成点）；开关「重要纬线 (`special`: ±23.44° 回归线、±66.56° 极圈)」、「低中高纬度带 (`bands`: 0–30/30–60/60–90)」、「沿赤道切开南北半球 (`splitNS`)」、「切开看纬度角 (`latAngle`)」。
  3. `lon`（经线和经度）：拖动经度标尺（`-180°`～`+180°`）或点击地球仪，标识本初子午线 `0°` 与 `180°` 虚线；开关「东西半球划分 (`hemi`: 20°W 与 160°E 分界)」、「沿 20°W–160°E 切开东西半球 (`splitEW`)」、「切开看经度角 (`lonAngle`)」。
  4. `grid`（用经纬网定位）：鼠标悬停实时显示经纬度；点击落图钉触发从 `(0°, 0°)` 先沿赤道走经度、再沿经线走纬度的动画轨迹；**6 城快捷定位**（北京 `39.9°N,116.4°E`、伦敦 `51.5°N,0.1°W`、纽约 `40.7°N,74°W`、悉尼 `33.9°S,151.2°E`、开普敦 `33.9°S,18.4°E`、里约热内卢 `22.9°S,43.2°W`）+ **7 题定位挑战**（杭州 `30°N,120°E`、几内亚湾 `0°,0°`、纽约 `40°N,74°W`、开普敦 `34°S,18°E`、圣彼得堡 `60°N,30°E`、圣保罗 `23.5°S,46.6°W`、东京 `35.7°N,139.7°E`）含距离反馈与「显示目标」提示。
- **2D 舞台渲染**：使用 `d3-geo` (`geoOrthographic`) + `world-atlas/land-110m` 绘制手绘风格正射地球仪（含木底座、黄铜环、经纬线、极点旋转箭头），点击/拖动直接驱动 `engine.state.cam.lam`；打开 3D 剧场时通过 `engine.setPaused2d(true)` 暂停 2D 重绘并将 `state` 完整桥接给 `src/scenes3d/7a/globe.ts`。
- **教师提示（`TeacherDrawer`）**：完整保留 4 步对应的「这一页要学生知道 / 可以这样上 / 学生常犯的错」及键盘快捷键说明（`←/→/空格/P/R/F/Esc/H/1–4`）。

### 4.2 `/contour`（7a-08 · 等高线地形图 · `一座小岛`）—— `src/labs/7a/contour.tsx`
- **证据依据**：E3 (`e-BRUP-7Ic.js`, `c-CPkeoF6r.js`, `island-BNTSAbTI.js`, `r-B7TxMnGe.css`)。
- **共享数学地形模型（`src/data/island.ts`，1:1 复刻 `island-BNTSAbTI.js`）**：
  - 坐标域 `u, v ∈ [0, 1]`，水平尺度 `S = 8000` 米；确定性解析高度函数 `e(u, v)`：双高斯主峰 (`(0.37,0.40)` 760m + `(0.66,0.35)` 500m) + 两条山脊 + 东侧陡崖 Sigmoid 陡降 (`t=0.78`) + 周期微起伏 + 南向山谷河道下切 + 椭圆海盆降落 (`-720 * smoothstep(0.74,1,r)`)。
  - 181×181 采样网格 + `d3-contour` 等高线缓存 `r(level)`；自动求取极值 `P`（主峰）、`a`（东峰）、`b`（鞍部），及山脊 `R`、山谷 `V`、陡崖 `C` 折线；4 地标：`peak` 主峰、`peak2` 东峰、`light` 灯塔 `(0.765,0.36)`、`village` 渔村 `(0.45,0.8)`。
- **4 个知识点步骤 (`lessons`)**：
  1. `alt`（海拔和相对高度）：2D 水箱切面/等轴测小岛可拖动红蓝两面小旗 `A`、`B`，提供 4 组快捷对比（主峰 vs 东峰、主峰 vs 渔村、灯塔 vs 渔村、东峰 vs 灯塔），动态绘制海平面 0 米基准线、海拔标尺与绿色相对高度差值双箭头 + 4 题「算一算」小测。
  2. `line`（等高线）：拖动海平面滑块 `0`–`1100 m` 或点击「自动涨水」动画，海水每涨一个等高距（`interval ∈ {50, 100, 200}` 米）在岛壁留一圈等高线；开关「显示全部等高线 (`allLines`)」、「对比甲/乙两条爬山路线 (`routes`：100m 爬到 500m，甲缓乙陡，展示水平距离与坡度对比)」+ 4 题小测。
  3. `part`（山体的部位）：5 个部位卡片切换与点击图面联动高亮——山峰 (`#b23a38`)、山脊 (`#c06f17`)、山谷 (`#2b67a3`)、鞍部 (`#7b4fa0`)、陡崖 (`#3d4a52`) + 5 题甲/乙/丙/丁/戊图上判读挑战 (`q3`)。
  4. `tint`（分层设色地形图）：6 档标准设色图例（`<-100m #a9cadb`、`-100~0m #c9e0e8`、`0~200m #9fcb8a`、`200~500m #cfdc95`、`500~1000m #ecd38f`、`>1000m #d39f69`）；开关「分层设色 (`tint`)」、「标出平原/丘陵/山地 (`kinds`)」；点击任意位置插针测海拔与所属色带 (`probe`) + 4 题小测。
- **3D 剧场桥接**：提供 `bookView()`、`paintMap(canvas)`（绘制水箱旁纸面等高线图）、`setFlagAt`、`probeAt`、`pickPart`、`togglePop`（「长成小岛 / 压成地图」平滑压平切换）、3 视角 `side`/`tilt`/`top`，对接 `src/scenes3d/7a/contour.ts`。

---

## 5. 其余 63 课全量逐课 2D/UI 与状态绑定规格（100% 全覆盖，零遗漏）

> **实现规范**：每一课均需具备：① **3–4 个递进知识点步骤**（严格对应其公开 `<meta name="description">` 中的全部教材模块与图号）；② **核心 2D Canvas/D3/SVG 互动舞台**（完整实现 `play` 玩法，支持 `MapZoomLightbox` 放大）；③ **右页控制台 + 随堂测验/任务 + 「想一想」问答 + 教师提示**；④ **若非 5 个纯 2D 课，则完整接入 `<Theater3D>` 并双向绑定下方指定的 `engine.state` 字段**。

### 5.1 七年级上册 `7a` 其余 20 课（`src/labs/7a/`）

| 序号 | Slug | 3D 外壳 | 步骤设计（4 步基准）与 2D/D3/SVG 互动核心 | `engine.state` 关键绑定字段 |
| :-: | --- | :-: | --- | --- |
| 1 | `solar` | **有 3D** | ①四级天体系统缩放滑块（地月→太阳→银河→可观测宇宙）；②八大行星拖拽排座位挑战+真实大小比例切换；③小行星带与同向/共面/近圆公转观察；④日地距离+大气温室效应宜居带物理实验台（算地表温度与液态水）+ 中国航天时间轴（东方红一号/神舟/天宫/嫦娥/天问） | `scaleLevel`, `planetOrder`, `realSize`, `orbitRun`, `auDist`, `atmGreenhouse`, `missionId` |
| 2 | `shape` | **纯 2D** | ①认识历程时间轴（天圆地方→亚里士多德→麦哲伦→卫星照）；②麦哲伦船队拖拽一直向西环球航行（跨经度回西班牙）；③三组球形实证实验（海边看船先见桅杆、登高望远视距、月食弧形地影对比）；④地球大小换算器（6371km 半径/4万km 赤道/5.1亿km² 对比足球场/绕行时间） | 纯 2D，无 3D 剧场 |
| 4 | `rotation` | **有 3D** | ①地球自转方向与周期（24h）；②昼夜更替与晨昏线动态演示（拨动太阳/时间）；③东边先天亮原理（拖动两地看日出先后）；④五座城市实时时钟（北京/东京/伦敦/纽约/悉尼）+ 时区差计算小测 | `hourUtc`, `spin`, `showTerminator`, `cities`, `view` (`front`/`north`/`south`) |
| 5 | `revolution` | **有 3D** | ①地球公转轨道与地轴倾斜不变（拖全年日历 0–365 天）；②太阳直射点在 ±23.5° 间回归运动动画与图表；③二分二至昼夜长短与四季变化（选纬度看昼长柱）；④五带划分与极昼极夜观察 | `dayOfYear`, `seasonPreset` (`spring`/`summer`/`autumn`/`winter`), `play`, `probeLat`, `showZones` |
| 6 | `scale` | **纯 2D** | ①比例尺公式交互；②三种表示法互转（数字式/文字式/线段式）；③书桌校园地图 + 可拖拽旋转的实体直尺量算两地实地距离；④联动缩放滑块对比大/小比例尺（范围与内容详略反比实验） | 纯 2D，无 3D 剧场 |
| 7 | `legend` | **纯 2D** | ①一般定向法（上北下南）网格寻路；②指向标定向法（支持「平移指向标」与「把整张纸转正」两种解题动画）；③经纬网定向法（方格网/弧线网/南北极俯视北逆南顺）；④常用图例与注记配对及「从家走到学校」分步报方向挑战 | 纯 2D，无 3D 剧场 |
| 9 | `profile` | **纯 2D** | ①复用 `island.ts` 高度场，在等高线图上自由拖拽起终点 `A→B` 实时生成下方剖面曲线；②四步作图与亲手描点连线交互；③剖面判读与等高线图配对挑战；④垂直比例尺夸大对比 + 两点通视（视线是否被山脊遮挡）射线实验 | 纯 2D（可选局部小岛预览，不挂 3D 剧场） |
| 10 | `mapchoice` | **纯 2D** | ①按目的对比旅游图/地形图/交通图/天气图（图层切换）；②大/中/小比例尺分级缩放选图；③模拟现代数字地图与卫星影像实时导航路线规划；④六趟真实出行情景配图实战闯关 | 纯 2D，无 3D 剧场 |
| 11 | `world` | **有 3D** | ①海陆分布随机撒点蒙特卡洛实验（实时统计趋近 29%:71% 三分陆地七分海洋）；②大陆/岛屿/半岛/海峡/运河点击识别；③七大洲面积排序与分界线点读；④四大洋范围与航道连接 | `sampleCount`, `selectedContinent`, `selectedOcean`, `curlProgress` (`0..1` 平图卷球) |
| 12 | `drift` | **有 3D** | ①沧海桑田三大实证交互卡（喜马拉雅海洋化石/台湾海峡古河道水井/荷兰围海造陆）；②大西洋两岸轮廓与大陆架自由拖拽拼合（吸附计分）；③古老地层、中龙/舌羊齿化石与南极煤层叠加验证；④2 亿年泛大陆漂移时间轴滑块 (`200 Ma → 0 Ma`) | `mya` (`200..0`), `fitProgress`, `showFossils`, `showStrata`, `play` |
| 13 | `plates` | **有 3D** | ①太平洋居中六大板块分布图（可点选各板块及运动方向）；②真实地震带与火山带叠加（环太平洋/地中海—喜马拉雅）；③可推拉地壳剖面实验台（碰撞挤压造山/海沟 vs 张裂形成裂谷/海洋）；④喜马拉雅隆起与红海/地中海未来推演 | `selectedPlate`, `showQuakes`, `showVolcanoes`, `boundaryMode` (`converge`/`diverge`), `pushAmount`, `curlProgress` |
| 14 | `weather` | **有 3D** | ①天气 vs 气候辨析卡片分类；②18 种常用天气符号图鉴与「晴转多云/小雨转中雨」组合器；③风矢读法与 0–12 级蒲福风力滑块动态实景；④卫星云图（绿/蓝/白）判晴雨 + 全国主要城市天气预报与 AQI 空气质量看板 | `symbolA`, `symbolB`, `windDir`, `windLevel` (`0..12`), `cloudLayer`, `selectedCity`, `sceneMode` (`station`/`satGlobe`) |
| 15 | `altitude` | **有 3D** | ①百叶箱 24h 气温日变化曲线（标 14 时最高、日出前后最低）；②南北半球陆地/海洋年变化曲线对比；③等温线高低温中心与疏密判读；④世界气温水平分布 + 「一陆南七陆北」沙水日照比热实验 + 拖拽登山者沿乞力马扎罗山感受 `0.6°C/100m` 垂直递减与雪线 | `hour`, `month`, `hemi`, `elevationM`, `baseTemp`, `sandWaterStep` |
| 16 | `rain` | **有 3D** | ①降水形式与标准雨量器模拟（GB/T 28592-2012 六级降雨标尺）；②5 座代表城市降水季节分配柱状图；③世界年降水量三大规律 + 亚欧中纬度海陆剖面；④推动湿润气团越过山峰模拟迎风坡绝热凝结地形雨 vs 背风坡雨影区 + 乞拉朋齐/阿塔卡马对比 | `rainRate`, `cityKey`, `parcelX`, `windMoisture`, `mountainH`, `viewMode` (`global`/`orographic`) |
| 17 | `climate` | **有 3D** | ①气温曲线+降水柱状双轴图逐步绘制演示；②「以温定球 / 以温定带」决策树交互（含伦敦温带海洋性特例与寒带）；③「以水定型」4 种降水型（北京 vs 罗马雨热同期/不同期对比）；④北京四季物候与正午太阳高度变化 + 6 城盲测气候侦探 | `month`, `selectedCity`, `compareCity`, `quizIndex`, `showSunAngle` |
| 18 | `zones` | **有 3D** | ①1991–2020 全球 11 种气候分布交互图（点击任意经纬度查气候图）；②沿经线/纬线拖动剖切看地带性分布规律；③纬度/海陆/地形三大影响因素实例对照；④6 种传统民居匹配气候 + 神秘地点读图破案 | `probeLat`, `probeLon`, `sliceAxis`, `sliceVal`, `selectedZone`, `houseKey` |
| 19 | `people` | **有 3D** | ①世界人口 10 亿→80 亿增长曲线（拖时间轴看红点变密）与自然增长率计算；②尼日尔 vs 日本人口年龄金字塔对比；③全球人口分布点图与密度热力图（四稠密区 vs 四稀疏区交互定位）；④三大人种分布与历史迁移路线 | `year` (`1800..2025`), `showDensity`, `selectedRegion`, `raceLayer`, `play` |
| 20 | `language` | **有 3D** | ①联合国 6 种官方语言分布地图 + **卡片发声试听（播放「你好」「谢谢」本地音频或 Web Speech 兜底）**；②使用人数最多（汉语）vs 分布最广（英语）双尺对比；③世界三大宗教发源地与传播时间轴；④教堂/清真寺/佛寺建筑特征图解 | `selectedLang`, `audioPhrase`, `religion`, `timelineYear`, `buildingKey` |
| 21 | `settlement` | **有 3D** | ①同一河谷内乡村与城镇景观滑块对比；②1950–2025 全球城镇化进程演化；③河谷 6 条件（地形/水源/洪水/耕地/气候/交通）互动选址建村与聚落成长模拟；④宏村/福建土楼/平遥/丽江文化遗产保护专题 | `urbanYear`, `siteChoice`, `floodToggle`, `heritageKey` (`hongcun`/`tulou`/`pingyao`/`lijiang`) |
| 22 | `tshirt` | **有 3D** | ①按 HDI 展示发达/发展中国家分布，英/中/印三维指标对比；②「一件 T 恤的 7 环节全球旅行」排序挑战 + 海运/中欧班列/空运成本时效对比；③8 个国际合作案例判别「南北对话 / 南南合作」；④1979–2025 南极臭氧洞演化与联合国/WTO 等总部定位 | `supplyStep` (`0..6`), `transportMode` (`sea`/`rail`/`air`), `ozoneYear` (`1979..2025`), `showHdi` |

### 5.2 七年级下册 `7b` 全部 14 课（`src/labs/7b/`）

| 序号 | Slug | 3D 外壳 | 步骤设计与 2D/D3/SVG 互动核心 | `engine.state` 关键绑定字段 |
| :-: | --- | :-: | --- | --- |
| 23 | `asia` | **有 3D** | ①七大洲同比例剪纸叠加对比面积；②四半球图与经纬网读跨寒温热三带及四至点；③三面临海与亚欧（乌拉尔/土耳其海峡）/亚非（苏伊士）/亚美（白令海峡）分界放大镜；④东/东南亚等 6 分区、中国陆上邻国与找一找测验 | `overlayContinent`, `boundaryFocus`, `subregion`, `showLatBands` |
| 24 | `asiarivers` | **有 3D** | ①亚洲分层设色地形图沿纬线 `30°N` / 经线 `80°E` 拖动剖切看「中部高、四周低」；②「在高原倒一杯水」点击滴水模拟放射状流向北冰洋/太平洋/印度洋/内陆湖；③亚洲 9 种气候图与代表站气候曲线；④1–12 月亚洲冬夏季风与降水动画 | `sliceAxis`, `slicePos`, `pourPoint`, `month`, `showRivers`, `climateOverlay` |
| 25 | `asiapop` | **有 3D** | ①1950–2023 各大洲人口增长滑块与「100 个小人」占比图+人口过亿国家；②亚洲人口分布点图叠地形/气候图层对比 6 分区；③2000–2024 各大洲经济总量/比重/人均；④亚洲人均 GDP 地图与区域合作 | `year` (`1950..2024`), `barMetric` (`pop`/`gdp`/`gdpPerCapita`), `overlay` (`none`/`relief`/`climate`), `subregion` |
| 26 | `japan` | **有 3D** | ①日本四大岛与横穿本州地形剖面；②1976–2025 真实地震/火山数据点 + 拖动剖面切开本州东北部观察太平洋板块俯冲带；③1950–2070 日本人口老龄化金字塔演变；④原油/天然气/煤炭/铁矿进口航线与太平洋/濑户内海工业带 | `sectionLat`, `subductProgress`, `year` (`1950..2070`), `resourceType`, `showQuakes` |
| 27 | `malacca` | **有 3D** | ①政区图寻访东南亚 11 国与首都，拖动货船穿马六甲海峡对比绕道巽他海峡航线；②1/7 月季风流场、仰光/新加坡气候图、热带雨林午后对流雨一天演化、稻米与热带经济作物；③沿纬线 `secLat` 切开中南半岛看山河相间与城市沿河分布表；④乘坐中老铁路（昆明/西双版纳/磨憨磨丁/琅勃拉邦/万象）+ 东盟扩大年份 `year` | `country`, `view`, `view1`, `month` (`1..12`), `secLat`, `city`, `train` (`0..1`), `year` (`1967..2025`) — **与公开 `sea-CqdIyIsp.js` 100% 对齐！** |
| 28 | `india` | **有 3D** | ①喜马拉雅山/恒河平原/德干高原南北地形剖面拖拽；②中印人口曲线、密度与年龄构成对比；③西南季风逐月推进与**拖季风早晚/强弱看孟买降水柱与水旱灾害**，叠加水稻/小麦分布；④昼夜晨昏线与印度服务外包全球时差接单图 | `sectionLon`, `month`, `monsoonTiming`, `monsoonStrength`, `cropLayer`, `hourUtc` |
| 29 | `russia` | **有 3D** | ①等积圆锥投影识跨亚欧、三面临海与 14 邻国；②拖动东西向剖面看西低东高（东欧/西西伯利亚/中西伯利亚/东西伯利亚）与北流三大河；③各月气温、北冰洋海冰范围、莫斯科 vs 雅库茨克气候与小麦区；④油气产区、管道、西伯利亚大铁路（莫斯科→符拉迪沃斯托克漫游）与亚马尔 LNG 航线 | `sectionLat`, `month`, `railProgress` (`0..1`), `energyLayer`, `showIce` |
| 30 | `mideast` | **有 3D** | ①三洲五海与土耳其海峡/苏伊士运河/霍尔木兹海峡标注交互；②波斯湾油田与世界储产占比；③三条石油外运航线（好望角/苏伊士/马六甲）油轮拖拽与霍尔木兹拥挤度；④麦地那气候、幼发拉底/尼罗河国际水冲突、海水淡化接滴灌「绿色唱片」农田 | `straitFocus`, `oilRoute`, `tankerT`, `desalFlow`, `showWaterStress` |
| 31 | `westeurope` | **有 3D** | ①欧洲西部南北地形剖面（斯堪的纳维亚—波德/西欧平原—阿尔卑斯）；②北欧/西欧/中欧/南欧国都、人均 GDP 与中欧班列终点；③**调节西风强弱与北大西洋暖流海温**看温带海洋性气候、牧草与奶牛乳畜业 vs 巴黎盆地/地中海种植业；④峡湾/阿尔卑斯/卢浮宫/罗马斗兽场与申根区打卡 | `sectionLon`, `westerlyStrength`, `subregion`, `agriMode`, `landmarkId` |
| 32 | `savanna` | **有 3D** | ①撒哈拉以南非洲政区/高原大陆/东非大裂谷/乞力马扎罗东西剖面；②气候南北对称、**拖动月份 `1–12` 看赤道雨带移动与塞伦盖蒂角马群大迁徙路线**；③人口/粮食/荒漠化/毁林四组数据联动；④各国主要出口初级产品与蒙内/亚吉中非铁路 | `sectionLat`, `month` (`1..12`), `play`, `showMigration`, `tradeLayer`, `sceneMode` (`africa`/`serengeti`) |
| 33 | `australia` | **有 3D** | ①独占大陆位置与袋鼠/考拉/鸭嘴兽/鸸鹋拖拽归位及演化隔离原因；②沿 `25°S` 剖面（西部高原/中部大自流盆地/大分水岭）与半环状气候及东南沿海人口；③三个牧羊带与年降水量叠加 + 绵羊-小麦混合农场 12 月农事历；④铁煤矿区、运矿铁路港口与对华铁矿航线 | `month`, `showRainfall`, `sheepBelt`, `animalId`, `mineLayer`, `sceneMode` (`continent`/`farm`) |
| 34 | `usfarm` | **有 3D** | ①本土/阿拉斯加/夏威夷三部分位置；②沿 `40°N` 东西剖面与五大湖/密西西比河；③移民来源与人口分布/印第安人历史；④**农业带地图拖拽农产品（奶牛/玉米/小麦/棉花/柑橘）配对** + 玉米带家庭农场一年四季 + 硅谷高技术与资源消耗对比 | `month`, `selectedBelt`, `dragCrop`, `sectionLat`, `sceneMode` (`earth`/`usa`/`farm`) |
| 35 | `rainforest` | **有 3D** | ①巴西半球/纬度位置与亚马孙平原/巴西高原剖面；②多元人种融合与东南沿海人口分布；③咖啡/甘蔗乙醇/大豆 50 年北上/铁矿与工业中心；④**雨林垂直分层（乔木冠层→林下→地表）透光率与动植物探索** + 公路沿线卫星毁林对比 + 保护区讨论 | `canopyHeight`, `deforestYear` (`1975..2025`), `cropMetric`, `sceneMode` (`earth`/`brazil`/`canopy`) |
| 36 | `antarctica` | **有 3D** | ①极点投影对比南极陆地 vs 北极海洋；②穿南极点冰盖剖面（冰雪高原）；③南北极气候站对比与下降风模拟；④企鹅/北极熊/因纽特人 + **在南极地图选址建站读气温风速** + 6 座中国科考站（长城/中山/昆仑/泰山/秦岭/黄河）与最佳考察月份 + 北极 9 月海冰退缩曲线 | `month`, `stationId`, `siteLon`, `siteLat`, `seaIceYear` (`1979..2025`), `sceneMode` (`earth`/`icecap`/`station`) |

### 5.3 八年级上册 `8a` 全部 15 课（`src/labs/8a/`）

| 序号 | Slug | 3D 外壳 | 步骤设计与 2D/D3/SVG 互动核心 | `engine.state` 关键绑定字段 |
| :-: | --- | :-: | --- | --- |
| 37 | `territory` | **有 3D** | ①太平洋居中地图对比中/俄/巴/哈/日纬度与海陆位置；②全国图点选领土四至（漠河/曾母暗沙/帕米尔/黑龙江乌苏里江），演示 50° 纬差冷暖与 60° 经差日出时差；③960 万 km² 对比与 14 陆邻国；④渤/黄/东/南海、内海、台湾/海南/钓鱼岛/南海诸岛与 6 隔海邻国 | `compareCountry`, `extremePoint`, `hourUtc`, `seaLayer`, `sceneMode` (`earth`/`china`) |
| 38 | `provinces` | **有 3D** | ①省—县—乡三级行政区划缩放定位演示；②23 省/5 自治区/4 直辖市/2 特区分类筛选；③**34 省翻牌盖简称印章 + 行政中心默写考一考**；④34 省交互拼图（可筛选沿海/沿边/长江/黄河流经及邻省查询） | `filterGroup`, `selectedProv`, `placedProvs`, `stampMode`, `quizActive` |
| 39 | `huline` | **有 3D** | ①1928–2020 中国人口总量、占世界比重与生育政策演变；②拖动分隔线完成五普/六普/七普人口年龄金字塔对比；③**分县密度图 + 10 万人点子图 + 可自由平移/旋转的胡焕庸线（黑河—腾冲）实时计算两侧面积与人口占比**；④江苏 vs 青海人口密度与城镇化对比 | `censusYear` (`2000`/`2010`/`2020`), `lineOffset`, `lineAngle`, `showDots`, `comparePair` |
| 40 | `ethnic` | **有 3D** | ①七普 56 民族人口气泡/柱图与民族识别；②藏/蒙/维/壮/朝文对照卡与普通话意义；③各民族传统民居（蒙古包/吊脚楼/碉房/毡房/四合院/窑洞）、服饰/节庆交互展板；④中国民族分布图点选五大少数民族理解「大杂居、小聚居、交错居住」 | `selectedEthnic`, `houseKey`, `scriptKey`, `sceneMode` (`map`/`house`) |
| 41 | `steps` | **有 3D** | ①三级阶梯分层设色图与一二/二三级分界山脉高亮；②**拖动 36°N / 30°N / 经线剖面线实时切出三级阶梯纵剖面** + 湿润气流深入与阶梯水电站；③五种地形占比（山区 > 2/3）与课本图 2.3 辨认；④纵横山脉网格、珠峰与四大高原/四大盆地/三大平原及表 2.1 配对 | `sliceAxis`, `slicePos` (`36`/`30`/custom), `showStairs`, `showHydro`, `landformType`, `mountainGroup` |
| 42 | `isotherm` | **有 3D** | ①1 月/7 月等温线切换 + **拖动温度计从哈尔滨走到海口实时读温**，高亮 1 月 0°C 秦岭—淮河线与漠河/三沙温差；②漠河—三沙南北剖面 & 30°N 青藏低温剖面；③齐齐哈尔 vs 巴黎、北京 vs 纽约同纬度对比（表 2.2）与冬季风；④五温度带+青藏高寒区与「橘逾淮为枳」 | `month` (`1`/`7`), `probeLat`, `probeLon`, `showZeroPlane`, `tempZone`, `sliceMode` |
| 43 | `monsoon` | **有 3D** | ①冬/夏季风切换，亚洲东部近地面流线粒子动画与源地温湿对比；②**1–12 月雨带推移（华南→梅雨→华北东北→南撤）** + 广州/武汉/北京月降水联动；③年降水量空间分布（800mm/400mm 线与回归线绿洲）+ 四地对比；④雨热同期与 1956–2022 年际旱涝柱图 | `season` (`winter`/`summer`), `month` (`1..12`), `play`, `showIsohyets`, `rainYear` (`1956..2022`) |
| 44 | `rivers` | **有 3D** | ①内外流区与咸/淡水湖成因互动演示；②**源头放小船沿长江（6300km，宜昌/湖口分界、三峡、黄金水道）顺流而下**同步移动纵剖面光标；③**沿黄河（河口/桃花峪分界、黄土泥沙、下游地上河与「束水攻沙」）模拟**；④梯级水电与防洪调蓄 | `river` (`changjiang`/`huanghe`), `boatT` (`0..1`), `showBasins`, `siltLoad`, `sceneMode` (`basin`/`hangingRiver`) |
| 45 | `resources` | **有 3D** | ①六国人均土地与我国总量/人均对比条图；②**拖拽各类资源进入「可再生 / 非可再生」货架**并给即时解析；③煤/油/气/金属/三稀矿产分布图 + 枯竭型城市与储采比；④铁矿/石油进口海上咽喉 + 近海渔场/盐场/油气/港口走向远洋 | `categoryFilter`, `layer` (`coal`/`oil`/`rare`/`marine`), `routeKey`, `depletionYear` |
| 46 | `landuse` | **有 3D** | ①按真实面积网格对比 6 国人均土地与耕地；②三调 8 种土地利用饼图与家乡构成配置器；③**一步步修筑水平梯田水土保持演示**；④耕林草分布叠 400mm 线 + 西北「宜耕/林/草/湿/沙」因地制宜模型与三条控制线/首批国家公园 | `landType`, `terraceStep` (`0..4`), `show400mm`, `zoneMode` (`china`/`terrace`/`northwest`) |
| 47 | `water` | **有 3D** | ①河道宽度按径流量缩放的全国水系图与南北丰缺对比；②1–12 月各大河丰枯动态 + 1956–2025 年际变化与黄河断流；③京津冀最「干渴」地区活动与家庭节水计算器；④水库调蓄、良渚水利与**南水北调东/中/西三线水流动画** | `month` (`1..12`), `waterYear`, `transferLine` (`east`/`mid`/`west`/`all`), `reservoirLevel` |
| 48 | `transport` | **有 3D** | ①高铁/普铁/航道/机场东密西疏密度对比（叠胡焕庸线）；②「71118」高速网与「八纵八横」高铁网 + 陇海—兰新建设历程；③花江峡谷大桥/港珠澳大桥/青藏铁路/墨脱公路超级工程剖解；④**选任意城市生成高铁等时圈** + 中欧班列 + 十八洞村进京 3 方案比选 | `netLayer`, `originCity`, `isoHours`, `projectId`, `tripMode`, `sceneMode` (`chinaNet`/`engineering`) |
| 49 | `ricewheat` | **有 3D** | ①400mm 东西差异 + 秦岭—淮河南北水田旱地 + 四带熟制 12 月农事日历；②**拖拽作物（水稻/小麦/玉米/棉花/油菜/甘蔗/甜菜）到对应产区**；③各省粮食产量占比与地理标志+高标准农田；④杂交水稻/灌溉机械化/走进智能温室环境调控（温/湿/光/CO₂） | `month`, `cropLayer`, `greenhouseTemp`, `greenhouseLight`, `sceneMode` (`chinaAgri`/`greenhouse`) |
| 50 | `industry` | **有 3D** | ①开采→加工→再加工两条工业生产链与「洋钉洋油洋火」历史；②全球制造业占比、世界领先产品与大国重器图鉴；③**东部沿海+长江沿线 80% 分布图 + 新工厂选址决策器（靠港口/靠城市/靠高校对比）**；④「东数西算」八大枢纽与能耗下降/纯电低碳转型 | `beltFilter`, `factorySite`, `showEastDataWest`, `lowCarbonYear`, `heavyEquipId` |
| 51 | `typhoon` | **有 3D** | ①2025 十大灾害与历年防灾减损曲线；②**拖动台风靠近海岸，实时联动风力/雨量与蓝黄橙红四级预警信号** + 1991–2020 真实台风路径与「山竹」登陆衰减；③地震带与滑坡/泥石流叠三级阶梯；④都江堰（鱼嘴/飞沙堰/宝瓶口）、兴化垛田 + 灾害自救与校园疏散演练 | `typhoonProgress` (`0..1`), `disasterType`, `floodFlow`, `sceneMode` (`disasterMap`/`dujiangyan`/`valleyTown`) |

### 5.4 八年级下册 `8b` 全部 14 课（`src/labs/8b/`）

| 序号 | Slug | 3D 外壳 | 步骤设计与 2D/D3/SVG 互动核心 | `engine.state` 关键绑定字段 |
| :-: | --- | :-: | --- | --- |
| 52 | `regions` | **有 3D** | ①图 6.1 三级阶梯/降水/1 月气温叠加与「穿越中国之旅」漫游；②**左右/上下拖动秦岭—淮河分界线观察南北气温、降水、河流结冰期、耕地与民居变化**；③「山脉何以成界线」冷空气阻挡剖面；④四大地理区域划分与确定三条界线主导因素闯关 | `dividerLat`, `overlayLayer` (`terrain`/`rain`/`temp`), `selectedRegion`, `quizStep` |
| 53 | `north` | **有 3D** | ①北方范围地形（大兴安岭/青藏以东、内蒙古以南、秦淮以北）与黑土地/黄土地分区；②齐齐哈尔/济南/延安三地气候曲线对比；③**拖动年历指针 `1–12` 月看华北小麦与东北玉米生长农事**；④华北春旱成因（升温快蒸发强+雨季未到+返青需水）与喷灌/滴灌/地膜节水对比 | `month` (`1..12`), `soilLayer`, `irrigationMode`, `cityCompare`, `sceneMode` (`northMap`/`wheatField`) |
| 54 | `northeast` | **有 3D** | ①马蹄形山脉（大小兴安岭/长白山）、三平原与四条界河标注；②冬季雪期与积雪厚度等值线+冰雪旅游；③**切开黑土地剖面观察腐殖质黑土层厚度与下伏母质**，体验北大荒→北大仓与扎龙湿地保护；④矿产与输油管线分布及重工业振兴 | `sliceDepth`, `month`, `showSnow`, `showWetland`, `industryLayer` |
| 55 | `loess` | **有 3D** | ①黄土高原四至与窑洞/安塞腰鼓民俗；②风成黄土证据与塬、梁、峁、川四种地貌交互识别；③**水土流失暴雨模拟器（自由调节植被覆盖率、修梯田、打坝淤地与坡度，观测径流含沙量实时下降）**；④MODIS 2000–2024 植被变绿时间轴与绥德/洛川小流域对比 | `landformType`, `rainIntensity`, `vegCover`, `hasTerrace`, `hasCheckDam`, `modisYear` (`2000..2024`), `basinSite` (`suide`/`luochuan`) |
| 56 | `beijing` | **有 3D** | ①北京西北高东南低地形（太行/燕山/华北平原）、五大水系与「京密引水渠绕西北」水流模拟；②缺水表 7.2 与南水北调/再生水数据；③四大首都职能与现代化环+放射路网/大兴机场/首钢园；④**沿 7.8km 北京中轴线由北向南步行点读鼓楼/景山/故宫/天安门/前门/永定门**（凸字形旧城格局） | `axisProgress` (`0..1`), `selectedLandmark`, `waterPolicy`, `ringRoadLayer`, `sceneMode` (`terrain`/`oldCity`) |
| 57 | `south` | **有 3D** | ①南方地形复杂多样与喀斯特/丹霞地貌图解；②红土地茶园、湿润气候与地形对冬季气温阻挡表 8.1；③都江堰灌溉「天府之国」分水原理；④**为水田、鱼塘、茶园排布 12 个月农活日历** + 食材与自然环境配对 | `month` (`1..12`), `cropCalendar`, `landformType`, `sceneMode` (`southMap`/`dujiangyan`/`fishRiceYear`) |
| 58 | `delta` | **有 3D** | ①江海交汇「箭与弓」区位与沿江沿海港口；②水乡地名探索与「鱼米之乡」河网；③**撑乌篷船沿水乡河道穿石拱桥一路划往上海**，途中打卡苏杭园林/周庄/乌镇古镇；④上海龙头辐射、同城效应高铁时刻表与安吉余村生态转型 | `boatProgress` (`0..1`), `selectedTown`, `cityYear` (`1985..2025`), `sceneMode` (`deltaMap`/`waterTown`) |
| 59 | `hkmacao` | **有 3D** | ①1997/1999 回归、一国两制、区旗寓意与岭南文化；②珠江口东西组成（港岛/九龙/新界 vs 澳门半岛/氹仔/路环）与地形气候；③香港「上天」（高层）、「下海」（填海）与郊野公园用地平衡互动；④**驾车体验港珠澳大桥→人工岛→海底隧道（头顶轮船驶过）** + 东江水与粤港澳大湾区联系 | `driveProgress` (`0..1`), `reclaimYear`, `showGbaLinks`, `sceneMode` (`pearlRiver`/`victoriaHarbor`) |
| 60 | `taiwan` | **有 3D** | ①台湾省组成（台湾岛/澎湖/钓鱼岛/赤尾屿）与海陆位置；②**拖动东西向竖线从台湾海峡穿过玉山 (3952m) 到太平洋，同步显示海拔剖面与垂直植被/人口/城市分布**；③**冰期海平面下降滑块（`0 m → -120 m`）模拟台湾海峡成陆相连**；④宝岛美称配对与「进口—加工—出口」外向型经济演变 | `sectionX` (`0..1`), `seaLevelM` (`0..-120`), `showPop`, `econPeriod` |
| 61 | `northwest` | **有 3D** | ①西北二级阶梯高原盆地范围与内流河分布；②**推动一朵雨云从大兴安岭一路向西移动，实时递减降水量并演变植被带：草原→荒漠草原→荒漠** + 酒泉卫星发射中心选址；③温带草原/山地牧场与灌溉农业（河套/宁夏/河西走廊/新疆长绒棉）；④**坎儿井暗渠剖面原理**（竖井/暗渠/明渠/涝坝防蒸发） | `cloudLon`, `karezFlow`, `agriRegion`, `sceneMode` (`nwMap`/`karez`) |
| 62 | `tarim` | **有 3D** | ①天山—昆仑山环抱塔克拉玛干沙漠与极端干旱成因；②**沿经线南北切开盆地并拖动月份 `1–12`，看夏季冰川融水沿冲积扇流入山麓绿洲与环盆地城镇/铁路**；③沙漠公路草方格固沙原理；④西气东输一线/二线全国能源管网与工程生态保护 | `sectionLon`, `month` (`1..12`), `gasLine` (`1`/`2`/`both`), `sceneMode` (`basin`/`desertRoad`/`pipeline`) |
| 63 | `plateau` | **有 3D** | ①世界屋脊 4000m+ 地形与大江发源地；②高寒气候「一年无四季，一日见四季」24h 温度曲线与藏袍穿脱互动 + 青藏铁路沿线风光；③高寒牧区（牦牛/藏绵羊）与「光伏羊」生态光伏站；④**将青稞田在河谷与高海拔草地间拖拽对比积温/冻害/成活率** + 雅鲁藏布江村落与碉房 | `hourOfDay`, `fieldElevation`, `railProgress`, `solarTilt`, `sceneMode` (`plateauMap`/`lhasaDay`/`villageSolar`) |
| 64 | `sanjiang` | **有 3D** | ①雪山冰川（固体水库）+ 湖泊沼泽（蓄水池）+ 三江（输水管道）「中华水塔」水循环动画；②**切开宽谷块状图观察冻土层阻隔下渗与高寒沼泽形成**；③模拟 1952/1978/1985 黄河源头考察（约古宗列曲 vs 卡日曲）；④三江源国家公园三园区与生态移民对比（传统牧场 vs 新村） | `meltRate`, `cutActive`, `expeditionYear` (`1952`/`1978`/`1985`), `parkZone`, `sceneMode` (`sanjiangMap`/`marshBlock`/`village`) |
| 65 | `chinaworld` | **有 3D** | ①发展成就时间轴（1957 一五→1978 深圳特区→第二大经济体/第一制造贸易→北斗/蛟龙→2020 脱贫攻坚）；②**深圳 1980–2025 城市蜕变滑块 & 塞罕坝荒漠变林海对比滑块** + 区域协调与海洋权益；③中国力量（安理会/维和/巴黎协定/一带一路/中欧班列）；④三大课堂交流互动活动 | `timelineYear` (`1957..2025`), `shenzhenYear` (`1980..2025`), `saihanbaYear` (`1962..2025`), `globeLayer` (`beidou`/`shipping`/`peacekeeping`), `sceneMode` (`earth`/`shenzhen`/`saihanba`) |
