# 粒子先生的地理小册 · 全站 1:1 复刻（本地离线版）

面向初中地理人教版四册（七年级上/下册、八年级上/下册）的交互式地理实验与 3D 沙盘教学站本地离线复刻工程，基于公开静态资源观测与 Clean-Room 独立工程实现完成全站闭环收口。

## 项目覆盖范围

- **站壳与辅助页（2 页）**：首页 `/`（明/暗双主题、书桌天空视差、三张手绘卡片发牌动效、四册目录、关键词检索、全部 65 张实时手绘 SVG 书页预览）、会员服务协议 `/agreement`、PWA 离线壳（`public/manifest.webmanifest` + `public/sw.js`）
- **交互式地理实验（4 册 23 单元 65 课）**：
  - **七年级上册（`7a`）**：22 课（17 个 3D+2D + 5 个纯 2D）
  - **七年级下册（`7b`）**：14 课（14 个 3D+2D）
  - **八年级上册（`8a`）**：15 课（15 个 3D+2D）
  - **八年级下册（`8b`）**：14 课（14 个 3D+2D）
- **3D 剧场（60 / 60 非占位场景）**：基于 Three.js 统一 `Scene3DModule` 契约与共享 `worldHost` 单例（叠加 `/globe`、`/contour`、`plateGL` 单例），支持连续切换 60 个 3D 场景零 WebGL Context Lost
- **旧路由兼容**：开发与预览服务器内置 `/lab-{slug}.html` → `/{slug}` 301 重定向中间件

## 技术栈

- **前端框架**：React 19 + TypeScript 5 + React Router 7 + Vite 6
- **3D 渲染**：Three.js (`three` 0.176)
- **2D 地理与可视化**：`d3-geo`、`d3-contour`、`d3-array`、`topojson-client`、`world-atlas`、SVG / Canvas 2D
- **测试与校验**：Vitest + 全站覆盖率校验脚本（`scripts/verify-coverage.mjs`）

## 快速开始

需要 Node.js 20+（验收环境为 Node.js v24）。

```bash
# 安装依赖
npm install

# 启动本地开发服务器
npm run dev

# 生产构建（含 TypeScript 严格检查）
npm run build

# 启动本地生产预览服务器（默认 http://localhost:4173）
npm run preview
```

## 质量校验命令

```bash
# 全站 65 课 / 60 个 3D 场景 / 65 张手绘插图零残留覆盖率校验
npm run check:coverage

# TypeScript 严格类型检查
npm run typecheck

# Vitest 单元测试
npm run test
```

## 目录结构

```text
.
├── docs/                  # 架构、UI、3D 规格、REA 证据台账与 Wave 5 验收报告
├── public/                # PWA manifest、Service Worker 与站壳 SVG 图标
├── scripts/
│   └── verify-coverage.mjs # 全站 65 实验 + 60 3D 场景 + 65 插图自动化校验脚本
├── src/
│   ├── components/        # 站壳（shell）与书册实验框架（lab / Theater3D）
│   ├── contracts/         # 2D↔3D 统一状态与 Scene3DModule 契约
│   ├── data/              # 四册 65 课目录元数据与地理/气候/经济数据集
│   ├── labs/              # 65 个交互实验页面（7a / 7b / 8a / 8b）
│   ├── pages/             # 首页、协议页、实验路由页与 404 兜底页
│   ├── scenes3d/          # 60 个 Three.js 3D 场景模块与共享渲染宿主
│   ├── sheets/            # 65 张手绘 SVG 书页插图与单测
│   └── styles/            # 设计令牌、首页、实验页与明暗主题样式
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## 项目文档

- [架构设计规格书](docs/architecture-spec.md)
- [UI 与页面规格书](docs/ui-pages-spec.md)
- [3D 场景规格书](docs/3d-scenes-spec.md)
- [公开观测证据台账](docs/rea-evidence-report.md)
- [Wave 5 全站验收报告](docs/wave5-acceptance-report.md)
