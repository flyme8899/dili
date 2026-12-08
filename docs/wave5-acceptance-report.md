# 全站 1:1 复刻 Wave 5 闭环验收报告（geo.liziwuli.com）

> **验收日期**：2026-12-08  
> **工程目录**：`D:\wk\geo-liziwuli-clone`  
> **目标站点**：`https://geo.liziwuli.com/`（粒子先生的地理小册）  
> **验收结论**：**全站 67/67 页 + 65/65 条旧路由重定向 + 60/60 个非占位 3D 场景 100% 通过**，零未捕获异常、零控制台错误、零本地 404 静态资源、零占位 Stub / GenericLab 残留、单一 SPA 会话连续切换 60 个 3D 场景零 WebGL Context Lost。

---

## 1. 本地启动与验证命令

```powershell
# 进入仓库根目录

# 1. 安装依赖（如首次运行）
npm install

# 2. 开发模式启动（支持 /lab-{slug}.html 自动 301 重定向）
npm run dev

# 3. 覆盖率 + 类型检查 + 单元测试 + 生产构建（Wave 5 全部零报错通过）
npm run check:coverage
npm run typecheck
npm run test
npm run build

# 4. 启动本地生产预览服务器（默认 http://localhost:4173）
npm run preview
```

---

## 2. 自动化静态检查、单测与构建汇总

| 检查项 | 命令 | 实测结果 | 关键指标 |
| --- | --- | :-: | --- |
| **全站覆盖率与零残留校验** | `npm run check:coverage` | **PASS** | 65/65 实验页、60/60 3D 入口、`getImplementedSceneSlugs()` 60/60 收口、0 GenericLab/GenericStage、0 Stub、65/65 手绘 SVG 书页插图、四册 22/14/15/14 |
| **TypeScript 严格类型检查** | `npm run typecheck` | **PASS** | `tsc --noEmit` 退出码 0，0 错误 |
| **Vitest 单元测试** | `npm run test` | **PASS** | `src/scenes3d/registry.test.ts` (2/2) + `src/sheets/sheets.test.ts` (2/2)，共 4/4 通过（1.58s） |
| **Vite 生产构建** | `npm run build` | **PASS** | 295 modules transformed，构建耗时 5.38s，零错误、零超限告警 |
| **无头 Chromium 全站实测** | `vite preview` + CDP 实测 | **PASS** | 67/67 页 PASS、65/65 `/lab-{slug}.html` 301 PASS、60/60 3D 连续压测 PASS、0 PageError、0 ConsoleError、0 本地 404、0 WebGL Context Lost |

### WebGL 连续压测与性能指标（AMD Radeon D3D11 硬件 GPU）
- **单会话连续 3D 切换数**：**60 / 60**（远超 20+ 场景连续压测要求），覆盖全部 `7a(17) + 7b(14) + 8a(15) + 8b(14)`。
- **WebGL 上下文计数**：`worldHost` 全程共享 **1** 个主 WebGL 上下文（叠加 `globe`、`contour` 各自单例），全程 **`webglcontextlost = 0`**、`isContextLost() = false`。
- **60 个 3D 场景首开渲染耗时**：平均 **505 ms**（最快 `8a/landuse` **106 ms**，最重 `7a/contour` **3135 ms**）。
- **重点关注项 `7a/zones`**：3D 气候底图经 `1024×512` 海岸线保留 + `256×128` 气候分区 LUT + 模块级离屏画布缓存优化后，实测开场仅 **821 ms**；`src/labs/7a/zones.tsx` 2D 网格在模块初始化阶段一次性预计算，主线程零卡顿。

---

## 3. Wave 5 联调、实测与 1:1 对比修复清单

### 3.1 注册表收口与旧路由兼容
1. **`src/scenes3d/registry.ts`**：将 `getImplementedSceneSlugs()` 从 17 课统一收口为全部 **60/60** 个 `Scene3DLabSlug`，`scene3dStubSlugs` 收口为空数组；新增 `src/scenes3d/registry.test.ts` 与增强 `scripts/verify-coverage.mjs`（强制校验 60/60 收口、0 GenericLab、0 Stub 与 65/65 插图）。
2. **`vite.config.ts`**：新增 `legacyLabRedirectPlugin`，在 `vite dev` 与 `vite preview` 中对全部 `/lab-{slug}.html` 返回 `301` 重定向至 `/{slug}`（保留查询参数），对齐原站 Nginx 行为并避免 Vite 点号路径 404。

### 3.2 跨组 2D↔3D 状态/视角对齐与运行时崩溃根治
1. **`7b` 引擎代理白屏崩溃修复（3 处）**：巡检暴露 `src/labs/7b/_sharedA.tsx`、`src/labs/7b/asiarivers.tsx` 与 `src/labs/7b/malacca.tsx` 对 `Object.create(engine)` 调用 `Object.assign`，触发只读 `state` getter 的 `TypeError` 白屏；已全部改用显式保留动态 `get state()` 的安全代理对象。
2. **`worldHost.ts` 首帧负时间与 `compileAsync` 竞态修复**：
   - 修复首帧 `rAF` 时间戳早于 `performance.now()` 导致 `elapsed < 0` 的根因（同时加固 `7b/russia.ts` 与 `8a/resources.ts` 的取模边界），彻底根治首帧数组/样条越界异常；
   - 将 `worldHost.ts` 预热的 `renderer.compileAsync` 改为同步 `renderer.compile`，消除 Three.js r176 在快速退场 `dispose()` 时触发异步 `isReady` 空指针竞态。
3. **跨组 18 课 3D 视角↔子场景模式联动收口**：统一修复 `7b/{antarctica,australia,rainforest,savanna,usfarm}`、`8a/{territory,ricewheat,transport,typhoon,ethnic,industry}` 与 `8b/{beijing,chinaworld,loess,north,plateau,sanjiang,tarim}` 在 3D 剧场底部切换视角时子场景显隐未跟随 `state.view` 的失配（含 `8b/loess` 默认 `basinSite='suide'` 遮蔽 `plateau` 视角的问题）。
4. **`ThemeProvider.tsx` 主题快速切换防竞态**：使用同步 `themeRef` 跟踪目标主题，避免 `document.startViewTransition` 异步截屏期间连续点击读取到过期 `localStorage` 状态。

### 3.3 与 `https://geo.liziwuli.com/` 公开页 1:1 视觉对比修复
1. **3D 剧场 Portal CSS 变量修复（全站 60 场景受益）**：`Theater3D.tsx` 通过 `createPortal(..., document.body)` 脱离了 `.lab-shell` 导致 `--bc` 册别色未定义、激活胶囊/开关背景透明白字隐身；已在 `.theater` 根节点注入册别 `--bc` 并在 `labs-extra.css` 增加默认值兜底。
2. **旗舰页 `/globe` 与 `/contour` 3D 剧场控制台对齐**：为 `Theater3D.tsx` 扩展向后兼容的 `consoleExtra` / `playActive` / `playLabels` 槽位，使 `/globe`（经纬度滑块、特殊线、半球剖切、立体角、6 城定位与 7 题挑战，以及「转一转/停一停」）与 `/contour`（水位、等高距、山体部位、分层设色）在 3D 剧场内可直接实时调控，与原站体验 1:1 一致。
3. **65 张手绘书页卡片 1:1 视觉补齐**：在 `src/sheets/SheetArt.tsx` 与 `src/styles/tokens.css` 中基于 `container-type: inline-size`（`cqi`）为全部 65 张书页补齐网格纸底纹、左上角实验标题/副标题、右上角角标 `cnt` 与左下角底注 `foot`（仅在插图就绪后挂载避免冷启动首帧重影）。
4. **首页暗色主题与目录/协议页细节对齐**：
   - 将 `.q-card`（「想一想」卡片）纳入深色模式纸面保真规则（保持米白纸面 + `brightness(0.95)`），`.q-go`（「找答案 →」）改为深墨色圆角胶囊按钮；
   - 首页目录当前选中行 `.tp.on` 补齐册别浅色胶囊底衬与圆形页码徽章，预览底部说明条对齐水平单行排版；
   - `/agreement` 顶部经营者印记 `.ga-seal` 改为展示完整名称的淡红胶囊徽章；移动端 `<= 420px` 用户按钮居中对齐。

---

## 4. 全站 67 页与 60 个 3D 场景逐页实测明细表

| # | 路由 / 册别 | 页面名称 | 类型 / 复刻口径 | 旧路由 301 | 2D 舞台 | 3D 剧场实测（开场 / 视角 / 退场） | 异常 / 404 | 结论 |
| :-: | --- | --- | --- | :-: | :-: | --- | :-: | :-: |
| 01 | `/`（站壳） | 粒子先生的地理小册（首页） | 公开观测 1:1（明/暗主题、65 目录、搜索、65 SVG 书页） | — | PASS（65 TOC / 明暗切换） | — | 0 / 0 | **PASS** |
| 02 | `/agreement`（站壳） | 会员服务协议 | 公开观测 1:1（5 章条款 + 本地离线说明） | — | PASS（5 章节 + 返回） | — | 0 / 0 | **PASS** |
| 03 | `/solar`（七年级上册） | 宇宙中的地球 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（1654ms · 4 视角 · 退场=OK · 连续#1） | 0 / 0 | **PASS** |
| 04 | `/shape`（七年级上册） | 地球的形状和大小 | 纯 2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | —（纯 2D 实验） | 0 / 0 | **PASS** |
| 05 | `/globe`（七年级上册） | 经纬网 | 3D+2D · 公开源码观测 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（2845ms · 4 视角 · 退场=OK · 连续#2） | 0 / 0 | **PASS** |
| 06 | `/rotation`（七年级上册） | 地球自转 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 6 图形） | PASS（2603ms · 4 视角 · 退场=OK · 连续#3） | 0 / 0 | **PASS** |
| 07 | `/revolution`（七年级上册） | 地球公转 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（829ms · 4 视角 · 退场=OK · 连续#4） | 0 / 0 | **PASS** |
| 08 | `/scale`（七年级上册） | 比例尺 | 纯 2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | —（纯 2D 实验） | 0 / 0 | **PASS** |
| 09 | `/legend`（七年级上册） | 方向和图例 | 纯 2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | —（纯 2D 实验） | 0 / 0 | **PASS** |
| 10 | `/contour`（七年级上册） | 等高线地形图 | 3D+2D · 公开源码观测 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（3135ms · 3 视角 · 退场=OK · 连续#5） | 0 / 0 | **PASS** |
| 11 | `/profile`（七年级上册） | 地形剖面图 | 纯 2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | —（纯 2D 实验） | 0 / 0 | **PASS** |
| 12 | `/mapchoice`（七年级上册） | 地图的选择 | 纯 2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | —（纯 2D 实验） | 0 / 0 | **PASS** |
| 13 | `/world`（七年级上册） | 大洲和大洋 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（895ms · 4 视角 · 退场=OK · 连续#6） | 0 / 0 | **PASS** |
| 14 | `/drift`（七年级上册） | 海陆的变迁 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 3 图形） | PASS（376ms · 4 视角 · 退场=OK · 连续#7） | 0 / 0 | **PASS** |
| 15 | `/plates`（七年级上册） | 板块运动 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（779ms · 4 视角 · 退场=OK · 连续#8） | 0 / 0 | **PASS** |
| 16 | `/weather`（七年级上册） | 天气和天气符号 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（406ms · 3 视角 · 退场=OK · 连续#9） | 0 / 0 | **PASS** |
| 17 | `/altitude`（七年级上册） | 气温的变化与分布 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（593ms · 4 视角 · 退场=OK · 连续#10） | 0 / 0 | **PASS** |
| 18 | `/rain`（七年级上册） | 降水的变化与分布 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（347ms · 4 视角 · 退场=OK · 连续#11） | 0 / 0 | **PASS** |
| 19 | `/climate`（七年级上册） | 气温和降水图 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（111ms · 4 视角 · 退场=OK · 连续#12） | 0 / 0 | **PASS** |
| 20 | `/zones`（七年级上册） | 世界的气候 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（821ms · 4 视角 · 退场=OK · 连续#13） | 0 / 0 | **PASS** |
| 21 | `/people`（七年级上册） | 人口的分布 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（713ms · 4 视角 · 退场=OK · 连续#14） | 0 / 0 | **PASS** |
| 22 | `/language`（七年级上册） | 语言和宗教 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（195ms · 4 视角 · 退场=OK · 连续#15） | 0 / 0 | **PASS** |
| 23 | `/settlement`（七年级上册） | 城镇与乡村 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（652ms · 4 视角 · 退场=OK · 连续#16） | 0 / 0 | **PASS** |
| 24 | `/tshirt`（七年级上册） | 发展与合作 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（613ms · 4 视角 · 退场=OK · 连续#17） | 0 / 0 | **PASS** |
| 25 | `/asia`（七年级下册） | 亚洲的位置和范围 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（859ms · 4 视角 · 退场=OK · 连续#18） | 0 / 0 | **PASS** |
| 26 | `/asiarivers`（七年级下册） | 亚洲的自然环境 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（172ms · 4 视角 · 退场=OK · 连续#19） | 0 / 0 | **PASS** |
| 27 | `/asiapop`（七年级下册） | 亚洲的人文环境 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（138ms · 4 视角 · 退场=OK · 连续#20） | 0 / 0 | **PASS** |
| 28 | `/japan`（七年级下册） | 日本 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（310ms · 3 视角 · 退场=OK · 连续#21） | 0 / 0 | **PASS** |
| 29 | `/malacca`（七年级下册） | 东南亚 | 3D+2D · 部分公开 3D + Clean-Room | 301 OK | PASS（4 步 / 1 图形） | PASS（627ms · 4 视角 · 退场=OK · 连续#22） | 0 / 0 | **PASS** |
| 30 | `/india`（七年级下册） | 印度 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（152ms · 4 视角 · 退场=OK · 连续#23） | 0 / 0 | **PASS** |
| 31 | `/russia`（七年级下册） | 俄罗斯 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（124ms · 4 视角 · 退场=OK · 连续#24） | 0 / 0 | **PASS** |
| 32 | `/mideast`（七年级下册） | 西亚 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（3 步 / 1 图形） | PASS（276ms · 4 视角 · 退场=OK · 连续#25） | 0 / 0 | **PASS** |
| 33 | `/westeurope`（七年级下册） | 欧洲西部 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（361ms · 4 视角 · 退场=OK · 连续#26） | 0 / 0 | **PASS** |
| 34 | `/savanna`（七年级下册） | 撒哈拉以南非洲 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（294ms · 3 视角 · 退场=OK · 连续#27） | 0 / 0 | **PASS** |
| 35 | `/australia`（七年级下册） | 澳大利亚 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（123ms · 3 视角 · 退场=OK · 连续#28） | 0 / 0 | **PASS** |
| 36 | `/usfarm`（七年级下册） | 美国 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（439ms · 3 视角 · 退场=OK · 连续#29） | 0 / 0 | **PASS** |
| 37 | `/rainforest`（七年级下册） | 巴西 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（244ms · 3 视角 · 退场=OK · 连续#30） | 0 / 0 | **PASS** |
| 38 | `/antarctica`（七年级下册） | 极地地区 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（249ms · 3 视角 · 退场=OK · 连续#31） | 0 / 0 | **PASS** |
| 39 | `/territory`（八年级上册） | 疆域 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（421ms · 3 视角 · 退场=OK · 连续#32） | 0 / 0 | **PASS** |
| 40 | `/provinces`（八年级上册） | 行政区划 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（484ms · 3 视角 · 退场=OK · 连续#33） | 0 / 0 | **PASS** |
| 41 | `/huline`（八年级上册） | 人口 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（1565ms · 3 视角 · 退场=OK · 连续#34） | 0 / 0 | **PASS** |
| 42 | `/ethnic`（八年级上册） | 民族 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（142ms · 3 视角 · 退场=OK · 连续#35） | 0 / 0 | **PASS** |
| 43 | `/steps`（八年级上册） | 地形和地势 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 3 图形） | PASS（813ms · 4 视角 · 退场=OK · 连续#36） | 0 / 0 | **PASS** |
| 44 | `/isotherm`（八年级上册） | 气温 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（350ms · 4 视角 · 退场=OK · 连续#37） | 0 / 0 | **PASS** |
| 45 | `/monsoon`（八年级上册） | 季风 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（114ms · 4 视角 · 退场=OK · 连续#38） | 0 / 0 | **PASS** |
| 46 | `/rivers`（八年级上册） | 河流与湖泊 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（110ms · 3 视角 · 退场=OK · 连续#39） | 0 / 0 | **PASS** |
| 47 | `/resources`（八年级上册） | 自然资源 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（109ms · 3 视角 · 退场=OK · 连续#40） | 0 / 0 | **PASS** |
| 48 | `/landuse`（八年级上册） | 土地资源 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 3 图形） | PASS（106ms · 3 视角 · 退场=OK · 连续#41） | 0 / 0 | **PASS** |
| 49 | `/water`（八年级上册） | 水资源 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（258ms · 4 视角 · 退场=OK · 连续#42） | 0 / 0 | **PASS** |
| 50 | `/transport`（八年级上册） | 交通运输 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（155ms · 4 视角 · 退场=OK · 连续#43） | 0 / 0 | **PASS** |
| 51 | `/ricewheat`（八年级上册） | 农业 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（137ms · 3 视角 · 退场=OK · 连续#44） | 0 / 0 | **PASS** |
| 52 | `/industry`（八年级上册） | 工业 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（141ms · 4 视角 · 退场=OK · 连续#45） | 0 / 0 | **PASS** |
| 53 | `/typhoon`（八年级上册） | 自然灾害 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（162ms · 4 视角 · 退场=OK · 连续#46） | 0 / 0 | **PASS** |
| 54 | `/regions`（八年级下册） | 四大地理区域 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（150ms · 4 视角 · 退场=OK · 连续#47） | 0 / 0 | **PASS** |
| 55 | `/north`（八年级下册） | 自然特征与农业 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（370ms · 2 视角 · 退场=OK · 连续#48） | 0 / 0 | **PASS** |
| 56 | `/northeast`（八年级下册） | 东北三省 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（341ms · 3 视角 · 退场=OK · 连续#49） | 0 / 0 | **PASS** |
| 57 | `/loess`（八年级下册） | 黄土高原 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（276ms · 2 视角 · 退场=OK · 连续#50） | 0 / 0 | **PASS** |
| 58 | `/beijing`（八年级下册） | 北京 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（339ms · 3 视角 · 退场=OK · 连续#51） | 0 / 0 | **PASS** |
| 59 | `/south`（八年级下册） | 自然特征与农业 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（305ms · 3 视角 · 退场=OK · 连续#52） | 0 / 0 | **PASS** |
| 60 | `/delta`（八年级下册） | 长江三角洲 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（120ms · 3 视角 · 退场=OK · 连续#53） | 0 / 0 | **PASS** |
| 61 | `/hkmacao`（八年级下册） | 香港和澳门 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 3 图形） | PASS（121ms · 3 视角 · 退场=OK · 连续#54） | 0 / 0 | **PASS** |
| 62 | `/taiwan`（八年级下册） | 台湾 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（109ms · 3 视角 · 退场=OK · 连续#55） | 0 / 0 | **PASS** |
| 63 | `/northwest`（八年级下册） | 自然特征与农业 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 1 图形） | PASS（123ms · 3 视角 · 退场=OK · 连续#56） | 0 / 0 | **PASS** |
| 64 | `/tarim`（八年级下册） | 塔里木盆地 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 3 图形） | PASS（132ms · 3 视角 · 退场=OK · 连续#57） | 0 / 0 | **PASS** |
| 65 | `/plateau`（八年级下册） | 自然特征与农业 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（146ms · 3 视角 · 退场=OK · 连续#58） | 0 / 0 | **PASS** |
| 66 | `/sanjiang`（八年级下册） | 三江源地区 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（112ms · 3 视角 · 退场=OK · 连续#59） | 0 / 0 | **PASS** |
| 67 | `/chinaworld`（八年级下册） | 奋进中的中国 | 3D+2D · Clean-Room 1:1 | 301 OK | PASS（4 步 / 2 图形） | PASS（669ms · 3 视角 · 退场=OK · 连续#60） | 0 / 0 | **PASS** |

---

## 5. 复刻口径说明（2 课观测 1:1 vs 63 课 Clean-Room）

依据 REA 逆向安全边界规范（严禁任何鉴权绕过或会员资源抓取）：
1. **公开观测 1:1 复刻（站壳 2 页 + 旗舰实验 2 课 + 65 张公开手绘插图）**：
   - 首页 `/`、协议页 `/agreement`、PWA 壳、明暗双主题视觉令牌、全部 **65 张**手绘 SVG 书页与图标均基于原站公开静态资源 1:1 复刻并完成同视口截屏核验；
   - `/globe`（经纬网 · 桌上的地球仪）与 `/contour`（等高线地形图 · 一座小岛）基于原站公开免费实验完整前端与 Three.js 场景代码实现 2D/3D 1:1 复刻；
   - `/malacca`（东南亚）的 3D 沙盘参考了原站公开共享的 `sea` 构建器并补齐 Clean-Room 2D 交互。
2. **Clean-Room 独立工程复刻（其余 63 课：58 个 3D+2D + 5 个纯 2D）**：
   - 其余 63 课在原站均受服务端会员门禁保护，本次严格遵守安全边界未触碰任何受保护代码；全部基于原站公开元数据（`<meta name="description">`、`points[]`、`play`、手绘书页插图）与人教版七/八年级初中地理课程标准，在统一契约（`src/contracts/scene3d.ts` + `LabBookLayout` + `Theater3D` + `worldHost`）下完成独立、可交互、教学完整的 2D + 3D 实现，且本地版默认 65 课全解锁离线畅用。

---

## 6. 后续微调建议

1. **其余 58 课 3D 剧场控制台深化**：`Theater3D.tsx` 现已具备通用 `consoleExtra` 槽位，后续可按课堂使用频次，逐步把 `7a/solar`、`7a/revolution`、`7b/malacca`、`8a/territory` 等高频课的 2D 专属滑块也通过 `consoleExtra` 透传进 3D 剧场右侧控制台。
2. **离线字体本地化（可选）**：当前 `index.html` 通过 `registry.npmmirror.com` 加载思源宋体 / LXGW 文楷并配备完善的系统字兜底；若部署于完全断网的校内机房，可将字体 woff2 子集打入 `public/fonts/` 实现 100% 离线零外部网络请求。
3. **授权素材增量校对**：若后续获得合法会员授权录屏/截图，可直接基于现有 `src/contracts/scene3d.ts` 对任意单课做逐帧精调，无需调整全局架构。
