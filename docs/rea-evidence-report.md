# REA 逆向证据台账与全站盘点报告（geo.liziwuli.com）

> **目标站点**：`https://geo.liziwuli.com/`（粒子先生的地理小册）  
> **分析日期**：2026-12-08  
> **分析范围**：仅限公开可访问页面、静态资产与未登录公开 API；严格遵守安全边界，**零绕过、零凭据猜测、零破解鉴权**。  
> **证据分级规范**：
> - `observed`：经 REA 静态 AST/图分析、HTTP 实测响应或 REA 无头浏览器运行时观测直接证实的事实。
> - `observed-meta`：由服务器向未登录访客合法返回的公开门禁壳页 `<title>`、`<meta name="description">`、`window.__GEO_GATE__` 及首页公开 `SHEETS`/`ICONS` 插图模块直接读取的事实。
> - `inferred`：基于公开观察结果（如共享 3D 引擎、教材知识点描述与公开组件结构）作出的合理工程推断。
> - `unknown`：位于服务端鉴权保护的 `assets/exp/*` 与 `assets/adm/*` 私有代码内部、未登录不可观测的实现细节。

---

## 1. REA 分析环境与运行溯源

| 字段 | 实测值 (`observed`) |
| --- | --- |
| **宿主环境** | Windows (`node v24.22.0`, `git 2.56.0.windows.4`, Microsoft Edge / Chromium `145.0.3800.82`) |
| **REA CLI 版本** | 本机 npm `_npx` 已缓存的 `rea-agents@6.7.0`（说明：`rea-agents@7.0.0` 声明 `engines.node: >=24.22.1`，当前宿主为 `v24.22.0`，故采用同机已缓存可运行的 `rea-agents@6.7.0`，自目标仓库外可信目录以绝对路径调用） |
| **采集保存路径** | `D:\wk\geo-liziwuli-clone\research\captured-public\`（已由 `.gitignore` 排除，绝不入库） |
| **REA 证据包路径** | `D:\wk\geo-liziwuli-clone\research\rea-evidence\`（已由 `.gitignore` 排除） |
| **目录根摘要 (`root_artifact_sha256`)** | `52e02bdcd8889265daba5fe2dfd999f928bbb18259fb1a60976ce338a60cb236` |
| **清单 ID (`inventory_manifest_id`)** | `agm_0395fb85a5ae1eec98a8176a5e7da503baba5c56da06efeb9d7454b4ad31dc35` |
| **目录文件总数 (`relevant_files`)** | 108 个（含公开静态页、JS/CSS、图片/音频与 63 个公开门禁壳 HTML） |

---

## 2. 核心 REA Evidence IDs 台账

### 2.1 REA 静态与运行时 Evidence 汇总表

| 序号 | Evidence ID | REA 操作 (`operation`) | 分析对象与范围 | 核心观测指标 (`observed`) | 已知局限 (`limitations`) |
| --- | --- | --- | --- | --- | --- |
| **E1** | `ev_eb1790c48ccac2c78cab669f012fb5318293dd5c32a5115b20be7dbd8b0f60e8` | `analyze_javascript_application` | 核心应用壳、路由、目录、鉴权弹窗、SW 与实验室框架（11 个 JS：`sw.js`, `site-uVFJHb2I.js`, `home-BXjHQThG.js`, `bookOpen-B3RzuY8I.js`, `auth-CX9yb7IG.js`, `AuthModalsHost-j1hIy1x3.js`, `gate-NHJBwmlh.js`, `agreement-BzIV4uU1.js`, `lab-B-6R-7gt.js`, `draw-CxnKbJkS.js`, `island-BNTSAbTI.js`） | 506,385 B；159,088 AST 节点；529 findings；应用图 583 节点 / 745 边；语义图 51,953 节点 / 30,221 unknowns；识别 9 endpoint、6 storage、1 service-worker | 静态语法分析不证明运行时执行；未选 97 个文件留白；动态表达式不解析 |
| **E2** | `ev_b41ee2c6883b4bd479aff6aab9a466bff5dd2533881d46c924e83f4613d4c29e` | `analyze_javascript_application` | 公共 3D/WebGL 引擎与 65 课插图页模块（12 个 JS：`room3d-HVC8fXL_.js`, `plateGL-BHycAYOT.js`, `sea-CqdIyIsp.js`, `Sky-BsUXQTEZ.js`, `BufferGeometryUtils-DUt--xll.js`, `g2-B9HyAVC3.js`～`g8-Btacbsrk.js`） | 388,042 B；124,675 AST 节点；542 findings；应用图 315 节点 / 762 边；语义图 80,924 节点 / 19,550 unknowns | `plateGL` 与 `sea` 引用的部分 `../exp/*` 受限子块（403）保持 unresolved |
| **E3** | `ev_0203a7bb336b39066dfaca359e3f7bd04c0e768ef8fa6c3c5588c13861b73980` | `analyze_javascript_application` | 2 个免费公开实验完整前端代码（10 个 `assets/exp/*` JS：`/globe` 入口 `e-B4KhrOI8.js` + 3D 场景 `c-BoRgAlK_.js` + 辅助块；`/contour` 入口 `e-BRUP-7Ic.js` + 3D 场景 `c-Bh2rozOp.js` + 辅助块） | 259,743 B；80,508 AST 节点；426 findings；应用图 286 节点 / 642 边；语义图 54,598 节点 / 17,298 unknowns；18 个端点引用 | 仅覆盖免费试看 2 课的公开实验代码；其余 63 课受门禁保护 |
| **E4** | `ev_aa6ada1c16676d4eda6582ce8728b6df35406b59a728baa7bda65dd6879a178c` | `analyze_javascript_application` | 公共地理与可视化库（6 个 JS：`d3-array`, `d3-geo`, `d3-contour`, `feature`(topojson-client), `land-110m`(world-atlas), `index`） | 94,654 B；18,676 AST 节点；45 findings；0 parse failures | 仅验证打包库本体结构 |
| **E5** | `ev_cd2f72f6861df0a2d0b6df3b8350d52f741e92426b7128bcdbf65959e9e3c532` | `capture_browser_scenario` | 无头 Chromium (`145.0.3800.82`) 实测公开页面导航链：`/` → `/globe` → `/contour` → `/solar`（门禁壳） | 8/8 步全部 `completed`（51.3s）；捕获 1,118 条运行时事件（375 请求 / 361 响应 / 7 控制台警告）；验证 `/`、`/globe`、`/contour` 正常渲染，`/solar` 未登录时呈现会员解锁门禁页（SHA-256 `4a10a247...`）；进程已安全关闭 (`terminated-owned-process`) | `service_workers: block`；Playwright 场景事件不保留请求调用栈；末尾有 2 条未完成异步请求 |

### 2.2 E1 关键图节点 (`jag_node_*`) 锚点摘录

| 类别 | REA 节点 ID (`observed`) | 位置 (`source-range`) | 解析事实 |
| --- | --- | --- | --- |
| **Endpoint** | `jag_node_63a85070c03db2dbe191318f0c3330cd39c0b24fb5ec3c819f4915c437e5d6ca` | `assets/public/site-uVFJHb2I.js:1:8060-8221` | `POST /api/progress/visit`（`observed`, `exact`）——已登录同步访问记录 |
| **Endpoint** | `jag_node_68f43932c05dee8eb80037f7c6352f7c0aa2b55b971cd23eddaf816eb607f99b` | `sw.js:66:53-73` | Service Worker 离线缓存回源 `fetch(event.request)`（严格跳过受保护路径） |
| **Storage** | `jag_node_efd19f25e2108f9005754e3bffe012197d860387225a3cadcf281c7df455753a` | `assets/public/site-uVFJHb2I.js:1:7039-7064` | `localStorage` 读写：`geo-theme`、`geo-seen`、`geo-recent`、`geo-nick`、`geo-cloud-sync` |
| **Storage** | `jag_node_6e7f33071deafe1e4fcd7053acaf856e276189f19ec73b0a368b6f4263ebe2d0` | `assets/public/home-BXjHQThG.js:2:96649-96737` | `sessionStorage` 读写：首页返回滚动与书架位置恢复 |
| **Storage** | `jag_node_1ddfed22c7f8ca16aef0c11c17636145bdc05ec1ac35da40695409b90bc4b6d3` | `sw.js` | Cache Storage：`geo-booklet:${scope}:d885970d930e0f2b` |
| **ServiceWorker** | `jag_node_3dac4097989a6fbde3e2947f33189357cbe12ee188a0f213a7fbe5fa8a3c1d7d` | `assets/public/site-uVFJHb2I.js:1:9191-9258` | `navigator.serviceWorker.register(new URL("sw.js", document.baseURI))` |

---

## 3. 安全边界、鉴权机制与全站页面统计

### 3.1 实测访问边界总览 (`observed`, 依据 E1/E3/E5 及全量 HTTP 探针)

| 页面/资源类别 | 总数 | 公开可访问 (`200`) | 需登录/会员受限 | 说明 |
| --- | --- | --- | --- | --- |
| **顶层站壳页面** | 2 | **2** (`/`, `/agreement`) | 0 | `/gate` 直接访问返回 `404`；`/admin` 为后台路由未探查 |
| **PWA 与公开元数据** | 4 | **4** (`/manifest.webmanifest`, `/sw.js`, `/api/catalog/access`, `/api/membership/plans`) | 0 | `/robots.txt` 与 `/sitemap.xml` 为 `404` |
| **交互实验页 (`/{slug}`)** | **65** | **2** (`/globe`, `/contour`) | **63** (`policy: "member"`, `reason: "membership_required"`) | 旧 URL `/lab-{slug}.html` 由 Nginx `301` 重定向至 `/{slug}` |
| **公开公共资产 (`assets/public/*`, `assets/img/*`)** | 71 | **71**（100% 写入 `sw.js` 公开白名单） | 0 | 含 `home`、`lab`、`room3d`、`plateGL`、`sea`、`Sky`、`g2..g8`、16 张手绘光标、13 段语音 MP3、Logo |
| **免费实验专属资产 (`assets/exp/*`)** | 12 | **12**（`/globe` 与 `/contour` 的 JS/CSS） | — | 其余会员实验引用的 `assets/exp/*` 返回 `403 Forbidden`，**已严格止步未做任何绕过** |

> **关键发现（`observed`）**：
> 1. 原站对 63 个会员实验实施了**服务端强门禁**：未登录访问 `/{slug}` 时，服务器合法返回 HTTP `200` 的公开门禁壳页（加载 `assets/public/gate-NHJBwmlh.js` + `window.__GEO_GATE__`），不输出任何受保护 `assets/exp/*` 脚本；直连会员专属 `assets/exp/*.js` 则返回 Nginx `403 Forbidden`。
> 2. 与此同时，原站在**100% 公开资产中已完整暴露全站 65 课的骨架与设计素材**：
>    - 全部 **65 课** 的完整目录与分册色彩（`site-uVFJHb2I.js`）；
>    - 全部 **65 课** 的手绘 SVG 书页插图生成器 `SHEETS`、图标 `ICONS`、副标题 `sub`、角标 `cnt`、知识点 `points[]` 与核心玩法 `play`（`home-BXjHQThG.js` + `g2..g8`）；
>    - 全部 **65 课** 公开 HTML 的详细 `<meta name="description">`（逐课列举人教版图号、交互活动、`思与学` 及具体 3D 场景名称）；
>    - 完整的共用实验室 2D/3D 框架（`lab-B-6R-7gt.js`, `lab-LzH8p43q.css`, `auth-Ckbvzj0X.css`, `bookOpen-B3RzuY8I.js`, `draw-CxnKbJkS.js`, `island-BNTSAbTI.js`）；
>    - 完整的 3D 书房引擎 `room3d-HVC8fXL_.js`、赛璐璐建筑插画 WebGL 引擎 `plateGL-BHycAYOT.js`、东南亚 3D 沙盘构建器 `sea-CqdIyIsp.js`、大气天空 `Sky-BsUXQTEZ.js`；
>    - 2 个公开旗舰实验 `/globe` 与 `/contour` 的 **100% 完整 2D + 3D 源码蓝图**。

### 3.2 面向主人与主控（77）的受限页面处理建议

由于主人明确要求 **「复刻全站 100% 内容，不是其中一部分」**，且安全边界禁止绕过原站会员鉴权，本次规格书支持无缝兼容两种推进策略：
1. **策略 A（推荐，立即启动零阻塞全量复刻）**：以 2 课完整观测源码（`/globe`, `/contour`）+ 公共 3D/UI 引擎（`room3d`, `plateGL`, `sea`, `lab`, `home`, `g2..g8` 全部 65 张 `SHEETS`）为 1:1 视觉与交互蓝本，结合其余 63 课公开 `<meta name="description">`、`points[]`、`play` 及人教版七八年级教材，采用 **Clean-Room 独立工程实现** 完成全部 65 个交互实验（60 个 3D+2D + 5 个纯 2D），且本地默认全部免登录解锁开放体验（保留首页账号/会员展示 UI 与协议页以便视觉 1:1 对齐）。
2. **策略 B（后续增量校对）**：若主人持有合法会员账号并在后续主动提供授权后的页面录屏/截图/参考素材，可基于同一套 `src/contracts/scene3d.ts` 契约对单课逐一精调，无需重构任何架构或接口。

---

## 4. 全站 100% 页面完整清单（2 站壳页 + 65 实验页 = 67 页，零遗漏）

### 4.1 顶层与辅助页面（2 页）

| 路由 | 传统路径 | 标题 (`observed`) | 访问状态 | 维度 | 核心资产与说明 |
| --- | --- | --- | --- | --- | --- |
| `/` | `/index.html` | 粒子先生的地理小册 | **公开 (200)** | 2D + SVG 动画 | `home-BXjHQThG.js`, `g2..g8`, `auth-Ckbvzj0X.css`, 书桌天空视差、3张扑克发牌交互、4册目录、65张实时SVG预览页 |
| `/agreement` | `/agreement.html` | 会员服务协议 · 粒子先生的地理小册 | **公开 (200)** | 2D 文本页 | `agreement-BzIV4uU1.js`, `auth-CX9yb7IG.js`（5 章服务协议条款） |

### 4.2 全部 4 册 65 个实验页逐页盘点表（100% 全量）

> **3D/2D 分类口径**：
> - `3D+2D (observed)`：公开代码直接实测到完整 Three.js `mountScene`/`prepareStage` 场景（2 课：`globe`, `contour`）。
> - `3D+2D (observed-partial)`：页面受限但核心 Three.js 世界构建器 `assets/public/sea-CqdIyIsp.js` 已公开（1 课：`malacca`）。
> - `3D+2D (observed-meta)`：公开门禁 HTML `<meta name="description">` 明确声明 `"支持三维..."` / `"支持立体的..."` / `"拿出来看时..."`（55 课）。
> - `3D+2D (inferred)`：公开 `<meta>` 描述物理三维桌面装置（`"书桌上的地球仪，一盏台灯当太阳"` / `"书桌正中一只灯泡当太阳，地球仪绕着它走一年"`），推断含 `room3d` 3D 场景（2 课：`rotation`, `revolution`）。
> - `纯2D (observed-meta / 3D unknown)`：公开 `<meta>` 与 `play` 仅描述 2D 地图/直尺/剖面/情景配图，未提及三维/立体场景（5 课：`shape`, `scale`, `legend`, `profile`, `mapchoice`）。

#### 第一册：七年级上册 (`7a` · 主题色 `#b23a38` / `#f3e2dc` · 6 单元 · 22 课)

| # | 册内序号 | 单元 | Slug / 路由 | 课名 · 实验标题 | 访问状态 (`observed`) | 2D/3D 分类 | 公开插图块 | 证据与 3D 场景摘要 |
| :-: | :-: | --- | --- | --- | --- | --- | --- | --- |
| 1 | 7a-01 | 地球 | `solar` (`/solar`) | 宇宙中的地球 · 太阳系的座位表 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 四级天体系统缩放、八大行星排座、宜居带实验台、中国航天；`meta` 声明「支持三维星空拿出来看」 |
| 2 | 7a-02 | 地球 | `shape` (`/shape`) | 地球的形状和大小 · 一直向西走 | **需登录受限** (`member`) | **纯 2D** (`observed-meta`, 3D `unknown`) | `home` | 天圆地方到卫星照片、麦哲伦向西航行、海边看船/登高望远/月食地影对比、尺寸对比 |
| 3 | 7a-03 | 地球 | `globe` (`/globe`) | 经纬网 · 桌上的地球仪 | **公开可访问** (`free`, 200) | **3D+2D** (`observed`) | `home` | 完整公开源码：`e-B4KhrOI8.js` + `c-BoRgAlK_.js` + `room3d`（地球仪、经纬线、半球剖切、立体角、经纬网定位） |
| 4 | 7a-04 | 地球 | `rotation` (`/rotation`) | 地球自转 · 此刻，世界几点了？ | **需登录受限** (`member`) | **3D+2D** (`inferred`) | `home` | 昼夜交替、东边先天亮、五城时钟；`meta` 描述「书桌上的地球仪，一盏台灯当太阳」 |
| 5 | 7a-05 | 地球 | `revolution` (`/revolution`) | 地球公转 · 绕着太阳走一年 | **需登录受限** (`member`) | **3D+2D** (`inferred`) | `home` | 公转、直射点移动、昼夜长短四季、五带；`meta` 描述「书桌正中一只灯泡当太阳，地球仪绕着它走一年」 |
| 6 | 7a-06 | 地图 | `scale` (`/scale`) | 比例尺 · 把校园缩进一张纸 | **需登录受限** (`member`) | **纯 2D** (`observed-meta`, 3D `unknown`) | `home` | 比例尺表示法、校园地图+直尺量算、大小与详略对比 |
| 7 | 7a-07 | 地图 | `legend` (`/legend`) | 方向和图例 · 照着地图找到路 | **需登录受限** (`member`) | **纯 2D** (`observed-meta`, 3D `unknown`) | `home` | 一般定向、指向标平移/转纸、经纬网定向（含极点俯视）、常用图例注记 |
| 8 | 7a-08 | 地图 | `contour` (`/contour`) | 等高线地形图 · 一座小岛 | **公开可访问** (`free`, 200) | **3D+2D** (`observed`) | `home` | 完整公开源码：`e-BRUP-7Ic.js` + `c-Bh2rozOp.js` + `island.js`（3D水箱小岛涨水/压平为等高线图/山体部位/分层设色） |
| 9 | 7a-09 | 地图 | `profile` (`/profile`) | 地形剖面图 · 把小岛切开看 | **需登录受限** (`member`) | **纯 2D** (`observed-meta`, 3D `unknown`) | `home` | 沿小岛画剖面线、四步作图描点、剖面判读配对、垂直比例尺对比、通视判断 |
| 10 | 7a-10 | 地图 | `mapchoice` (`/mapchoice`) | 地图的选择 · 出门带哪张图 | **需登录受限** (`member`) | **纯 2D** (`observed-meta`, 3D `unknown`) | `home` | 按目的选图（旅游/地形/交通/天气）、按详略选比例尺、数字地图实时导航、6趟出行配图 |
| 11 | 7a-11 | 陆地和海洋 | `world` (`/world`) | 大洲和大洋 · 七个大洲，四片大洋 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 手绘世界图撒点算海陆比、七大洲四大洋；`meta` 声明「拿出来看时，地图长出真实的陆地和海洋，再卷成一个地球」 |
| 12 | 7a-12 | 陆地和海洋 | `drift` (`/drift`) | 海陆的变迁 · 拼回一块大陆 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 沧海桑田三证、大西洋两岸与大陆架拼合、中龙/舌羊齿化石与煤层、2亿年泛大陆漂移；`meta` 声明「支持三维拿出来看」 |
| 13 | 7a-13 | 陆地和海洋 | `plates` (`/plates`) | 板块运动 · 大陆在漂移 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 太平洋居中六大板块图（真实地震火山数据）+ 可推动地壳剖面；`meta` 声明「拿出来看时，地图卷成一个由板块拼成的地球」 |
| 14 | 7a-14 | 天气与气候 | `weather` (`/weather`) | 天气和天气符号 · 看懂天气预报 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 18种天气符号、风矢与0–12级风力、卫星云图与AQI；`meta` 声明「支持三维微缩气象观测站与卫星云图地球」 |
| 15 | 7a-15 | 天气与气候 | `altitude` (`/altitude`) | 气温的变化与分布 · 山顶为什么冷 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 百叶箱日变化、海陆年变化、等温线、沙水实验、0.6°C/100m 乞力马扎罗雪线；`meta` 声明「支持三维拿出来看」 |
| 16 | 7a-16 | 天气与气候 | `rain` (`/rain`) | 降水的变化与分布 · 雨都下到哪儿去了 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g2` | 雨量器与六级标准、5城降水柱状图、世界降水三律、迎风坡地形雨与雨极干极；`meta` 声明「支持三维拿出来看」 |
| 17 | 7a-17 | 天气与气候 | `climate` (`/climate`) | 气温和降水图 · 北京的一年 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 双轴气候图绘制、以温定球/定带、以水定型、北京物候太阳高度、6城盲测；`meta` 声明「支持三维拿出来看」 |
| 18 | 7a-18 | 天气与气候 | `zones` (`/zones`) | 世界的气候 · 你住在哪个气候区 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g2` | 1991–2020 世界气候图、经纬剖切、三大影响因素、6种民居与神秘地点；`meta` 声明「支持三维气候地球仪」 |
| 19 | 7a-19 | 居民与文化 | `people` (`/people`) | 人口的分布 · 人都住在哪儿 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g2` | 10亿到80亿增长曲线、尼日尔/日本年龄结构、GHS-POP 2020人口密度、三大人种；`meta` 声明「支持三维拿出来看」 |
| 20 | 7a-20 | 居民与文化 | `language` (`/language`) | 语言和宗教 · 世界上说得最多的话 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g2` | 联合国6语分布与公开13段你好/谢谢MP3音频、三大宗教传播轴与宗教建筑；`meta` 声明「支持三维沉浸场景」 |
| 21 | 7a-21 | 居民与文化 | `settlement` (`/settlement`) | 城镇与乡村 · 从乡村到城镇 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g2` | 河谷城乡对比、1950至今城镇化、6条件建村选址、宏村/土楼/平遥/丽江；`meta` 声明「支持三维河谷沙盘」 |
| 22 | 7a-22 | 发展与合作 | `tshirt` (`/tshirt`) | 发展与合作 · 一件衣服的旅行 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g2` | HDI 发达/发展中国家对比、T恤7环节全球供应链与海/铁/空运、南北对话/南南合作、臭氧洞；`meta` 声明「支持三维地球」 |

#### 第二册：七年级下册 (`7b` · 主题色 `#c06f17` / `#f4e7d2` · 5 单元 · 14 课)

| # | 册内序号 | 单元 | Slug / 路由 | 课名 · 实验标题 | 访问状态 (`observed`) | 2D/3D 分类 | 公开插图块 | 证据与 3D 场景摘要 |
| :-: | :-: | --- | --- | --- | --- | --- | --- | --- |
| 23 | 7b-01 | 我们生活的大洲——亚洲 | `asia` (`/asia`) | 亚洲的位置和范围 · 世界第一大洲 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g3` | 七大洲叠图比面积、四半球经纬网、亚欧/亚非/亚美分界放大镜、六分区；`meta` 声明「支持三维地球仪」 |
| 24 | 7b-02 | 我们生活的大洲——亚洲 | `asiarivers` (`/asiarivers`) | 亚洲的自然环境 · 河流向四方奔流 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g3` | 亚洲地形经纬剖切、高原倒水放射状水系模拟、亚洲气候与季风月度变化；`meta` 声明「支持三维地形」 |
| 25 | 7b-03 | 我们生活的大洲——亚洲 | `asiapop` (`/asiapop`) | 亚洲的人文环境 · 人口最多的大洲 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g3` | 1950–2023各大洲人口与百人图、GHS-POP亚洲分布、2000–2024经济与人均GDP；`meta` 声明「支持三维拿出来看（立体地形上的人口和经济柱子）」 |
| 26 | 7b-04 | 我们邻近的地区和国家 | `japan` (`/japan`) | 日本 · 多火山地震的岛国 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g3` | 四大岛与本州剖面、1976–2025地震火山与太平洋板块俯冲切面、1950–2070人口金字塔、资源进口与沿海工业带；`meta` 声明「支持立体的日本列岛」 |
| 27 | 7b-05 | 我们邻近的地区和国家 | `malacca` (`/malacca`) | 东南亚 · 十字路口上的地区 | **需登录受限** (`member`) | **3D+2D** (`observed-partial`) | `home` | **核心 3D 构建器 `sea-CqdIyIsp.js` 已公开**：11国政区与马六甲海峡航线、1/7月季风与积雨云、中南半岛纬线切口山河相间（32倍高程）、中老铁路列车与东盟历程 |
| 28 | 7b-06 | 我们邻近的地区和国家 | `india` (`/india`) | 印度 · 季风吹来的雨 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g3` | 喜马拉雅/恒河平原/德干高原南北剖面、中印人口、西南季风逐月推进与旱涝、稻麦分布、昼夜服务外包；`meta` 声明「支持立体的南亚次大陆」 |
| 29 | 7b-07 | 我们邻近的地区和国家 | `russia` (`/russia`) | 俄罗斯 · 横跨亚欧的国家 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g3` | 等积圆锥投影、西低东高与北流大河剖面、海冰与莫斯科/雅库茨克气候、油气管道/西伯利亚大铁路/亚马尔LNG；`meta` 声明「支持立体的俄罗斯地形」 |
| 30 | 7b-08 | 东半球其他的地区和国家 | `mideast` (`/mideast`) | 西亚 · 石油和水 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g4` | 三洲五海与三海峡/运河、波斯湾油田与三条石油航线、麦地那气候与滴灌“绿色唱片”；`meta` 声明「支持立体的西亚沙盘」 |
| 31 | 7b-09 | 东半球其他的地区和国家 | `westeurope` (`/westeurope`) | 欧洲西部 · 牧场和旅游 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g4` | 南北地形剖面、四分区国都与人均GDP/中欧班列、西风与北大西洋暖流/乳畜业、峡湾/阿尔卑斯/旅游胜地；`meta` 声明「支持立体的欧洲西部」 |
| 32 | 7b-10 | 东半球其他的地区和国家 | `savanna` (`/savanna`) | 撒哈拉以南非洲 · 草原上的大迁徙 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g4` | 高原大陆/东非大裂谷/乞力马扎罗剖面、气候南北对称与角马逐月大迁徙、人口粮食环境、初级产品与中非铁路；`meta` 声明「支持立体的非洲和塞伦盖蒂草原」 |
| 33 | 7b-11 | 东半球其他的地区和国家 | `australia` (`/australia`) | 澳大利亚 · 古老的大陆 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g4` | 独占大陆与古老动物、25°S 剖面与半环状气候、三牧羊带与绵羊-小麦混合农事历、铁矿铁路港口贸易；`meta` 声明「支持立体的澳大利亚和一座混合经营的农场」 |
| 34 | 7b-12 | 西半球的国家 | `usfarm` (`/usfarm`) | 美国 · 一张农业带地图 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g4` | 三部分领土、东西地形剖面与五大湖密西西比河、移民分布、农业带拖拽与玉米带家庭农场一年、高技术与消耗；`meta` 声明「支持星空里的地球、立体的美国本土和一座三维的农场」 |
| 35 | 7b-13 | 西半球的国家 | `rainforest` (`/rainforest`) | 巴西 · 热带雨林 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g4` | 亚马孙平原/巴西高原、混血种人与人口分布、咖啡大豆甘蔗乙醇与铁矿、雨林垂直分层与毁林公路监测；`meta` 声明「支持星空里的地球、立体的巴西和一片三维的雨林」 |
| 36 | 7b-14 | 极地地区 | `antarctica` (`/antarctica`) | 极地地区 · 去南极建科考站 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 极点地图比较南北极、南极冰盖剖面、极地气候下降风、六座科考站与最佳考察期、北极9月海冰变化；`meta` 声明「支持星空里的地球、立体的南极冰盖和一座南极考察站的一年」 |

#### 第三册：八年级上册 (`8a` · 主题色 `#2b67a3` / `#dfe7ef` · 5 单元 · 15 课)

| # | 册内序号 | 单元 | Slug / 路由 | 课名 · 实验标题 | 访问状态 (`observed`) | 2D/3D 分类 | 公开插图块 | 证据与 3D 场景摘要 |
| :-: | :-: | --- | --- | --- | --- | --- | --- | --- |
| 37 | 8a-01 | 从世界看中国 | `territory` (`/territory`) | 疆域 · 中国在哪里 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g5` | 太平洋居中半球与海陆位置对比4国、领土四至与50°纬/60°经差、14陆邻国与四海岛屿隔海邻国；`meta` 声明「支持星空里的地球和立体的中国」 |
| 38 | 8a-02 | 从世界看中国 | `provinces` (`/provinces`) | 行政区划 · 三十四个省级行政区 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g5` | 省县乡三级缩放、34省区简称印章与行政中心翻牌、省级行政区拼图；`meta` 声明「支持立体的拼图」 |
| 39 | 8a-03 | 从世界看中国 | `huline` (`/huline`) | 人口 · 一条看不见的分界线 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g5` | 1928–2020增长、5–7普人口金字塔、分县密度与黑河—腾冲线拖拽点子图、江苏vs青海；`meta` 声明「支持立体的人口地图」 |
| 40 | 8a-04 | 从世界看中国 | `ethnic` (`/ethnic`) | 民族 · 五十六个民族 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g5` | 七普56民族人口、藏蒙维壮朝文字、民居服饰节庆、大杂居小聚居分布图；`meta` 声明「支持立体的民族分布图和民居模型」 |
| 41 | 8a-05 | 中国的自然环境 | `steps` (`/steps`) | 地形和地势 · 从青藏到东海 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 三级阶梯与36°N/30°N/经线剖切、阶梯水电站、五种地形与山脉网格、四大高原盆地三大平原；`meta` 声明「支持可以切开的立体中国地形」 |
| 42 | 8a-06 | 中国的自然环境 | `isotherm` (`/isotherm`) | 气温 · 一月 0°C 等温线 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g5` | 1/7月等温线温度计拖拽、1月0°C秦岭淮河线、漠河—三沙与30°N剖面、同纬度对比、五温度带；`meta` 声明「支持立体的气温地形图（气温当高度、0°C 玻璃板）」 |
| 43 | 8a-07 | 中国的自然环境 | `monsoon` (`/monsoon`) | 季风 · 夏天的风从海上来 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 东亚冬夏季风流线、雨带逐月推移与梅雨、800/400mm线、1956–2022年际旱涝；`meta` 声明「支持立体的亚洲东部」 |
| 44 | 8a-08 | 中国的自然环境 | `rivers` (`/rivers`) | 河流与湖泊 · 长江和黄河 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g5` | 内外流区与咸淡水湖、放小船顺长江/黄河纵剖面、梯级水电与黄金水道、地上河与束水攻沙；`meta` 声明「支持立体的中国水系模型和地上河模型」 |
| 45 | 8a-09 | 中国的自然资源 | `resources` (`/resources`) | 自然资源 · 用得完和用不完 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g6` | 六国人均土地、可再生/非可再生拖拽分类、煤油气三稀分布、枯竭城市与海运能源、海洋资源；`meta` 声明「支持立体的资源地图」 |
| 46 | 8a-10 | 中国的自然资源 | `landuse` (`/landuse`) | 土地资源 · 一张土地利用图 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g6` | 真实比例人均土地、三调8类饼图、修梯田、耕林草与400mm线、西北因地制宜与三条控制线；`meta` 声明「支持立体场景」 |
| 47 | 8a-11 | 中国的自然资源 | `water` (`/water`) | 水资源 · 南水北调 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g6` | 径流量河流宽度全国图、丰枯季与1956–2025年际变化、京津冀缺水、水库/良渚水利、南水北调东中西三线；`meta` 声明「支持立体的中国水系地图」 |
| 48 | 8a-12 | 中国的经济发展 | `transport` (`/transport`) | 交通运输 · 选一种交通方式 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 东密西疏交通网、71118高速与八纵八横高铁、陇海兰新历程、花江/港珠澳/青藏/墨脱工程、高铁等时圈、十八洞村进京方案；`meta` 声明「支持立体的中国交通地图和工程模型」 |
| 49 | 8a-13 | 中国的经济发展 | `ricewheat` (`/ricewheat`) | 农业 · 南稻北麦 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 400mm东西差异与秦岭淮河南北差异、四带熟制农事历、作物拖拽、粮食产区、高标准农田、杂交水稻与智能温室；`meta` 声明「支持立体的中国农业地图和走进智能温室」 |
| 50 | 8a-14 | 中国的经济发展 | `industry` (`/industry`) | 工业 · 从矿石到大国重器 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g6` | 工业生产链、世界第一制造与大国重器、东部沿海+长江沿线80%分布与工厂选址、东数西算、低碳转型；`meta` 声明「支持立体的中国工业地图」 |
| 51 | 8a-15 | 建设美丽中国 | `typhoon` (`/typhoon`) | 自然灾害 · 台风来了 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g6` | 2025十大灾害、台风路径与“山竹”登陆预警四级拖拽、地震带与滑坡泥石流、都江堰/兴化垛田、防灾自救与校园疏散；`meta` 声明「支持立体的灾害地图、都江堰沙盘和山谷小镇」 |

#### 第四册：八年级下册 (`8b` · 主题色 `#3d7a4f` / `#e0eadf` · 7 单元 · 14 课)

| # | 册内序号 | 单元 | Slug / 路由 | 课名 · 实验标题 | 访问状态 (`observed`) | 2D/3D 分类 | 公开插图块 | 证据与 3D 场景摘要 |
| :-: | :-: | --- | --- | --- | --- | --- | --- | --- |
| 52 | 8b-01 | 中国的地理差异 | `regions` (`/regions`) | 四大地理区域 · 秦岭—淮河一线 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g7` | 穿越中国之旅、秦岭—淮河线拖拽对比气温降水农业、山脉界线原理、四大地理区域主导因素；`meta` 声明「支持立体的中国地形图」 |
| 53 | 8b-02 | 北方地区 | `north` (`/north`) | 自然特征与农业 · 旱作农业区 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g7` | 北方地形与温带季风、黑土地/黄土地、齐齐哈尔/济南/延安气候、农事年历与旱作作物、华北春旱与节水农业；`meta` 声明「支持立体的北方地区地形模型和华北平原的麦田」 |
| 54 | 8b-03 | 北方地区 | `northeast` (`/northeast`) | 东北三省 · 白山黑水 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g7` | 马蹄形山脉与四界河、雪期与积雪厚度、黑土层纵切、北大荒到北大仓与扎龙湿地、矿产管线与振兴东北；`meta` 声明「支持立体的东北地形模型」 |
| 55 | 8b-04 | 北方地区 | `loess` (`/loess`) | 黄土高原 · 千沟万壑 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g7` | 范围与窑洞安塞腰鼓、风成黄土与塬梁峁川、暴雨泥沙模拟实验、梯田/植树/打坝淤地与MODIS 2000–2024绿化；`meta` 声明「支持立体的黄土高原和绥德、洛川两块真实地形的小流域沙盘」 |
| 56 | 8b-05 | 北方地区 | `beijing` (`/beijing`) | 北京 · 祖国的首都 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g7` | 西北高东南低地形与京密引水渠、缺水数据、四大首都职能、凸字形旧城与7.8km中轴线点读、环放射路网与首钢园；`meta` 声明「支持立体的北京地形和北京旧城的三维沙盘」 |
| 57 | 8b-06 | 南方地区 | `south` (`/south`) | 自然特征与农业 · 鱼米之乡 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g7` | 南方地形与喀斯特/丹霞、红土地茶园、都江堰与天府之国、地形对冬季气温影响、水田/鱼塘/茶园一年农活排布；`meta` 声明「支持立体的南方地区地形模型、都江堰沙盘和鱼米之乡的一年」 |
| 58 | 8b-07 | 南方地区 | `delta` (`/delta`) | 长江三角洲 · 江南水乡 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g8` | 江海交汇“箭与弓”、水乡地名、乌篷船穿桥划往上海、苏杭古镇园林、上海核心与同城效应/安吉余村；`meta` 声明「支持立体的长江三角洲和江南水乡古镇的三维模型」 |
| 59 | 8b-08 | 南方地区 | `hkmacao` (`/hkmacao`) | 香港和澳门 · 特别行政区 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g8` | 回归与一国两制、区旗寓意、珠江口东西组成与地形、香港“上天/下海”用地开发、东江水/港珠澳大桥海底隧道行车/大湾区；`meta` 声明「支持立体的珠江口和维多利亚港的城市沙盘」 |
| 60 | 8b-09 | 南方地区 | `taiwan` (`/taiwan`) | 台湾 · 祖国的宝岛 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g8` | 台湾岛及澎湖钓鱼岛等、玉山3952m与东西剖线拖拽、冰期海平面下降连陆模拟、人口分布、宝岛美称与外向型经济；`meta` 声明「支持立体的台湾岛和海平面下降的模拟」 |
| 61 | 8b-10 | 西北地区 | `northwest` (`/northwest`) | 自然特征与农业 · 从东到西越来越干 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g8` | 二级阶梯高原盆地、推雨云西行看草原→荒漠草原→荒漠渐变、酒泉发射中心、牧场与灌溉农业/新疆棉花、坎儿井剖面；`meta` 声明「支持立体的西北地区地形模型和坎儿井沙盘」 |
| 62 | 8b-11 | 西北地区 | `tarim` (`/tarim`) | 塔里木盆地 · 干旱的宝地 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 天山昆仑山间塔克拉玛干、南北经线切开与逐月冰雪融水流向绿洲、环盆地城镇、沙漠公路与西气东输管道/生态保护；`meta` 声明「支持立体的塔里木盆地、沙漠公路和全国的西气东输管道」 |
| 63 | 8b-12 | 青藏地区 | `plateau` (`/plateau`) | 自然特征与农业 · 世界屋脊 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g8` | 4000m+大江发源地、高原山地气候与藏袍一日四季、青藏铁路风光、高寒牧区与光伏羊、青稞河谷农业拖拽对比；`meta` 声明「支持立体的青藏地区地形模型、拉萨河谷的一天、雅鲁藏布江谷地的村子和光伏电站」 |
| 64 | 8b-13 | 青藏地区 | `sanjiang` (`/sanjiang`) | 三江源地区 · 中华水塔 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `home` | 雪山冰川/沼泽/江河水塔机制、宽谷冻土沼泽剖切、1952/1978/1985黄河源头考察、国家公园三园区与生态移民；`meta` 声明「支持立体的三江源地形模型、宽谷沼泽的块状图、牧场和新村」 |
| 65 | 8b-14 | 奋进中的中国 | `chinaworld` (`/chinaworld`) | 奋进中的中国 · 中国在世界中 | **需登录受限** (`member`) | **3D+2D** (`observed-meta`) | `g8` | 一五计划/深圳1980–2025/第二大经济体/北斗蛟龙/脱贫攻坚、塞罕坝/区域协调/海洋权益、安理会/巴黎协定/维和；`meta` 声明「支持立体的地球（北斗卫星、远洋航线、维和任务区）、深圳 1980—2025 年和塞罕坝的过去与今天」 |

---

## 5. 公开核心技术与库指纹结论

| 维度 | 结论 | 状态 | 证据来源 |
| --- | --- | --- | --- |
| **构建工具** | Vite 多页 ESM 打包（带 `__vite__mapDeps` 预加载、`assets/public/*` 公开层 + `assets/exp/*` 鉴权层） | `observed` | E1, E3, `index.html`, `sw.js` |
| **UI 框架** | React `19.3.1` (`react-dom/client` + `flushSync` + `createPortal`) | `observed` | `assets/public/client-BLBqFAGc.js` |
| **3D 引擎** | Three.js `r187` (`three.module`, `RoomEnvironment`, `PMREMGenerator`, `Sky`, `BufferGeometryUtils`, `Reflector` 定制着色器) | `observed` | E2, `three.module-7yCGsksL.js`, `lab-B-6R-7gt.js`, `room3d-HVC8fXL_.js`, `plateGL-BHycAYOT.js` |
| **2D 地理与等值线** | `d3-geo`, `d3-contour`, `d3-array`, `topojson-client`, `world-atlas/land-110m` + HTML5 Canvas 2D + 程序化手绘 SVG (`draw.js`) | `observed` | E1, E4 |
| **字体方案** | `Noto Serif SC` (400/500/600/900), `Young Serif` (400), `DM Sans` (400/500/600), `LXGW WenKai Screen`（通过 `registry.npmmirror.com` 加载，离线回退系统宋/楷/黑体） | `observed` | `index.html`, `lab-globe.html`, E5 |
| **离线与 PWA** | `manifest.webmanifest` (`display: fullscreen`) + `sw.js`（仅缓存公开壳与 `assets/public/*`，显式拒绝缓存受门禁路径） | `observed` | E1 (`jag_node_3dac40...`), `sw.js` |
| **后端 API 清单** | `/api/catalog/access`, `/api/membership/plans`, `/api/auth/*` (12 端点), `/api/membership/*`, `/api/payment/*`, `/api/progress/sync`, `/api/progress/visit` | `observed` | E1 (`AuthModalsHost-j1hIy1x3.js`, `site-uVFJHb2I.js`) |
| **未解析受限内容** | 63 个会员实验的 `assets/exp/*` 私有源码、私有地理精细网格数据、`assets/adm/*` 后台模块 | `unknown` | HTTP 403 / 门禁壳边界（严格不越权） |
