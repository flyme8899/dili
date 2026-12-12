/**
 * 八年级下册 B 组（south / delta / hkmacao / taiwan / northwest）专用 2D 辅助。
 *
 * - 只读复用 `src/labs/8a/_chinaSharedB.tsx`（书册外壳 / 引擎封装 / 中国底图 / 图例读数），
 *   本文件不修改 8a 任何文件；
 * - 补充本组需要的「区域局部底图」（任意经纬度框 + 陆地轮廓 + 拾取）、
 *   「河道色带」「12 个月农活日历」「东西向地形剖面」「播放循环」等部件；
 * - 自带 `cnb-*` 样式（注入 <head>，不触碰全局 styles）。
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { LabEngine3DBridge, LegendItem } from '@/contracts/scene3d';
import { isPageVisible } from '@/utils/pageVisible';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  ChinaLabShell,
  ChinaNotesTail,
  MapLegend,
  MapReadout,
  MapWrap,
  StageShell,
  ThinkBlock,
  createProj,
  ringPath,
  linePath,
  useChinaLab,
  type Proj,
} from '../8a/_chinaSharedB';
import type { Bounds, LonLat } from '@/data/geo/chinaRegionsSouthNW';

export {
  ChinaLabShell,
  ChinaNotesTail,
  MapLegend,
  MapReadout,
  MapWrap,
  StageShell,
  ThinkBlock,
  createProj,
  ringPath,
  linePath,
  useChinaLab,
};
export type { Proj };

// ───────────────────────── 样式（一次注入） ─────────────────────────
const CSS = `
.cnb-stage{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;gap:8px;min-height:420px;padding:8px 6px 12px}
.cnb-stage-inner{display:flex;flex-direction:column;gap:8px;flex:0 0 auto;min-height:min-content;padding-bottom:12px}
.cnb-mapwrap{position:relative;flex:0 0 auto;height:min(320px,42vh);min-height:200px;display:flex;align-items:center;justify-content:center}
.cnb-map{width:100%;height:100%;max-height:100%;display:block;overflow:hidden;user-select:none}
.cnb-map.pick{cursor:crosshair;touch-action:none}
.cnb-sea{fill:#cfe3ea}
.cnb-grat{fill:none;stroke:rgba(60,90,110,.2);stroke-width:.8;stroke-dasharray:3 4}
.cnb-grat-label{font-family:var(--sans);font-size:11px;fill:rgba(60,90,110,.55)}
.cnb-land{fill:#f7f1e0;stroke:#2f261e;stroke-width:1.5;stroke-linejoin:round}
.cnb-coast{fill:none;stroke:rgba(47,38,30,.35);stroke-width:.8}
.cnb-frame{fill:none;stroke:#2f261e;stroke-width:1.2}
.cnb-city{fill:#fffdf6;stroke:#2f261e;stroke-width:1.1}
.cnb-city-label{font-family:var(--sans);font-size:12px;fill:#2f261e;paint-order:stroke;stroke:#fffdf6;stroke-width:3px;stroke-linejoin:round}
.cnb-hand{font-family:var(--hand);font-size:17px;fill:#2f261e;paint-order:stroke;stroke:#fffdf6;stroke-width:3.5px}
.cnb-note{font-family:var(--sans);font-size:11px;fill:#6f6150;paint-order:stroke;stroke:#fffdf6;stroke-width:3px}
.cnb-river{fill:#4a9ac8;stroke:none}
.cnb-lake{fill:#8fc4dc;stroke:#2b67a3;stroke-width:.6}
.cnb-range{fill:none;stroke-linecap:round;stroke-linejoin:round;opacity:.75}
.cnb-dash{fill:none;stroke:#b23a38;stroke-width:1.6;stroke-dasharray:6 4}
.cnb-panel{position:relative;flex:0 0 auto;border:1px solid var(--paper-edge);border-radius:10px;background:color-mix(in srgb,var(--surface) 92%,transparent);padding:8px 10px}
.cnb-panel h5{margin:0 0 6px;font-family:var(--sans);font-size:12px;font-weight:600;color:var(--soft);letter-spacing:.04em}
.cnb-panel svg{display:block;width:100%;height:auto}
.cnb-hint{font-family:var(--sans);font-size:12px;line-height:1.55;color:var(--soft)}
.cnb-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.cnb-kv{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-family:var(--sans);font-size:12px;line-height:1.5;color:var(--soft)}
.cnb-kv b{color:var(--ink);font-weight:600}
.cnb-table{width:100%;border-collapse:collapse;font-family:var(--sans);font-size:12px;line-height:1.45}
.cnb-table th,.cnb-table td{padding:3px 6px;border-bottom:1px dashed var(--paper-edge);text-align:left;color:var(--soft)}
.cnb-table th{color:var(--ink);font-weight:600}
.cnb-table td.num{text-align:right;font-variant-numeric:tabular-nums}
.cnb-table tr.on td{background:color-mix(in srgb,var(--gold) 16%,transparent);color:var(--ink)}
.cnb-cal{width:100%;border-collapse:collapse;font-family:var(--sans);font-size:11.5px;line-height:1.35}
.cnb-cal th,.cnb-cal td{padding:3px 5px;border-bottom:1px dashed var(--paper-edge);text-align:left;color:var(--soft);vertical-align:top}
.cnb-cal th{color:var(--ink);font-weight:600;white-space:nowrap}
.cnb-cal th button{border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer}
.cnb-cal th button.on{color:var(--red)}
.cnb-cal tr.on td{background:color-mix(in srgb,var(--gold) 18%,transparent)}
.cnb-cal tr.on td:first-child{font-weight:600;color:var(--ink)}
.cnb-cal td.busy3{color:var(--ink)}
.cnb-cal td.busy1{opacity:.72}
.cnb-cal td button{border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer;text-align:left}
.cnb-bars{display:flex;flex-direction:column;gap:4px}
.cnb-bar{display:grid;grid-template-columns:96px 1fr 62px;align-items:center;gap:6px;font-family:var(--sans);font-size:12px;color:var(--ink)}
.cnb-bar i{display:block;height:10px;border-radius:3px;background:var(--blue)}
.cnb-bar b{text-align:right;font-weight:600;color:var(--soft)}
.cnb-stack{display:flex;height:16px;border-radius:4px;overflow:hidden;border:1px solid rgba(47,38,30,.25)}
.cnb-stack i{display:block;height:100%}
.cnb-chips{display:flex;flex-wrap:wrap;gap:5px}
.cnb-chip{padding:3px 9px;border:1px solid var(--paper-edge);border-radius:999px;background:var(--surface);font-family:var(--sans);font-size:11.5px;color:var(--ink);cursor:pointer}
.cnb-chip.on{border-color:var(--red);color:var(--red);box-shadow:0 0 0 2px rgba(178,58,56,.12)}
.cnb-chip.ok{border-color:#3d7a4f;color:#3d7a4f}
.cnb-chip.no{border-color:#b23a38;color:#b23a38;text-decoration:line-through}
.cnb-badge{display:inline-block;padding:1px 7px;border-radius:999px;font-family:var(--sans);font-size:10.5px;color:#fffdf6}
.cnb-profile{width:100%;height:auto;display:block;touch-action:none;user-select:none;cursor:ew-resize}
.cnb-match{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.cnb-match button{padding:6px 8px;border:1px solid var(--paper-edge);border-radius:8px;background:var(--surface);font-family:var(--sans);font-size:12px;color:var(--ink);cursor:pointer;text-align:left}
.cnb-match button.on{border-color:var(--blue);background:color-mix(in srgb,var(--blue) 8%,transparent)}
.cnb-match button.ok{border-color:#3d7a4f;background:#eaf4e6}
.cnb-match button.no{border-color:#b23a38;background:#f8e6e2}
.cnb-flow{stroke-dasharray:10 8;animation:cnb-flow 1.6s linear infinite}
@keyframes cnb-flow{to{stroke-dashoffset:-36}}
.cb-paused .cnb-flow{animation:none}
@media (prefers-reduced-motion: reduce){.cnb-flow{animation:none}}
.cnb-pill-row{display:flex;flex-wrap:wrap;gap:5px;margin:4px 0}
@media (max-width:760px){
  .cnb-grid2{grid-template-columns:1fr}
}
@media (max-width:640px){
  .cnb-stage{min-height:0;padding:4px 4px 8px}
  .cnb-stage-inner{min-height:0}
  .cnb-mapwrap{flex-direction:column;align-items:stretch;justify-content:flex-start;min-height:0}
  .cnb-map{height:auto;max-height:none}
  .cb-legend,.cb-readout{position:static;top:auto;right:auto;left:auto;max-width:100%;margin:0 0 4px;align-self:stretch;text-align:left}
  .cb-legend{flex-wrap:wrap}
}
`;

export function useB8Styles(): void {
  useEffect(() => {
    if (document.getElementById('cnb-shared-style')) return;
    const el = document.createElement('style');
    el.id = 'cnb-shared-style';
    el.textContent = CSS;
    document.head.appendChild(el);
  }, []);
}

// ───────────────────────── 局部底图 ─────────────────────────
export interface LocalMapChildProps {
  readonly proj: Proj;
  readonly clipId: string;
}

export interface LocalMapProps {
  readonly bounds: Bounds;
  readonly width?: number;
  readonly height?: number;
  /** 陆地轮廓（多边形环） */
  readonly land: readonly (readonly LonLat[])[];
  readonly landFill?: string;
  readonly seaFill?: string;
  /** 经纬网间隔（度），0 表示不画 */
  readonly graticuleStep?: number;
  readonly onPick?: (lon: number, lat: number, phase: 'down' | 'move' | 'up') => void;
  readonly children?: (ctx: LocalMapChildProps) => ReactNode;
  readonly className?: string;
  readonly paused?: boolean;
  readonly ariaLabel?: string;
}

/** 区域局部底图：任意经纬度框 + 陆地轮廓 + 经纬网 + 指针拾取 */
export function LocalMap({
  bounds,
  width = 1000,
  height = 700,
  land,
  landFill,
  seaFill,
  graticuleStep = 2,
  onPick,
  children,
  className,
  paused,
  ariaLabel,
}: LocalMapProps) {
  useB8Styles();
  const svgRef = useRef<SVGSVGElement>(null);
  const rawId = useId();
  const clipId = `cnb-clip-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const proj = useMemo(() => createProj(bounds, width, height), [bounds, width, height]);

  const graticule = useMemo(() => {
    if (!graticuleStep) return [];
    const lines: { d: string; label: string; x: number; y: number }[] = [];
    const lonStart = Math.ceil(bounds.lon0 / graticuleStep) * graticuleStep;
    for (let lon = lonStart; lon <= bounds.lon1; lon += graticuleStep) {
      const x = proj.x(lon);
      lines.push({ d: `M${x.toFixed(1)},0L${x.toFixed(1)},${proj.h}`, label: `${lon}°E`, x: x + 3, y: 12 });
    }
    const latStart = Math.ceil(bounds.lat0 / graticuleStep) * graticuleStep;
    for (let lat = latStart; lat <= bounds.lat1; lat += graticuleStep) {
      const y = proj.y(lat);
      lines.push({ d: `M0,${y.toFixed(1)}L${proj.w},${y.toFixed(1)}`, label: `${lat}°N`, x: 4, y: y - 4 });
    }
    return lines;
  }, [bounds, graticuleStep, proj]);

  const landPaths = useMemo(() => land.map((ring) => ringPath(ring, proj, true)), [land, proj]);

  const toLonLat = useCallback(
    (clientX: number, clientY: number): { lon: number; lat: number } | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const ctm = svg.getScreenCTM();
      if (!ctm) return null;
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const local = pt.matrixTransform(ctm.inverse());
      if (local.x < 0 || local.y < 0 || local.x > proj.w || local.y > proj.h) return null;
      return { lon: proj.lon(local.x), lat: proj.lat(local.y) };
    },
    [proj],
  );

  const dragging = useRef(false);
  const handle = (phase: 'down' | 'move' | 'up') => (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!onPick) return;
    if (phase === 'down') {
      dragging.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (phase === 'move' && !dragging.current) return;
    if (phase === 'up') {
      dragging.current = false;
      return;
    }
    const ll = toLonLat(event.clientX, event.clientY);
    if (ll) onPick(ll.lon, ll.lat, phase);
  };

  return (
    <svg
      ref={svgRef}
      className={`cnb-map${onPick ? ' pick' : ''}${paused ? ' cb-paused' : ''}${className ? ` ${className}` : ''}`}
      viewBox={`0 0 ${proj.w} ${proj.h}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={ariaLabel ?? '区域地图'}
      onPointerDown={onPick ? handle('down') : undefined}
      onPointerMove={onPick ? handle('move') : undefined}
      onPointerUp={onPick ? handle('up') : undefined}
      onPointerCancel={onPick ? handle('up') : undefined}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={proj.w} height={proj.h} />
        </clipPath>
      </defs>
      <rect className="cnb-sea" x={0} y={0} width={proj.w} height={proj.h} style={seaFill ? { fill: seaFill } : undefined} />
      {graticule.map((g) => (
        <g key={`${g.label}-${g.d.length}`}>
          <path className="cnb-grat" d={g.d} />
          <text className="cnb-grat-label" x={g.x} y={g.y}>
            {g.label}
          </text>
        </g>
      ))}
      <g clipPath={`url(#${clipId})`}>
        {landPaths.map((d, index) => (
          <path key={index} className="cnb-land" d={d} style={landFill ? { fill: landFill } : undefined} />
        ))}
        {children ? children({ proj, clipId }) : null}
      </g>
      <rect className="cnb-frame" x={0.6} y={0.6} width={proj.w - 1.2} height={proj.h - 1.2} />
    </svg>
  );
}

// ───────────────────────── 河道色带 ─────────────────────────
export interface BandPoint {
  readonly lon: number;
  readonly lat: number;
  /** 河道半宽（度） */
  readonly halfWidth: number;
}

/** 沿中心线按半宽向两侧偏移，生成河道多边形路径（投影坐标） */
export function bandPath(points: readonly BandPoint[], proj: Proj): string {
  if (points.length < 2) return '';
  const pts = points.map((p) => ({ x: proj.x(p.lon), y: proj.y(p.lat), w: Math.max(0.5, p.halfWidth * (proj.w / (proj.lon(proj.w) - proj.lon(0)) || 1)) }));
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i < pts.length; i += 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    left.push(`${(pts[i].x + nx * pts[i].w).toFixed(1)},${(pts[i].y + ny * pts[i].w).toFixed(1)}`);
    right.push(`${(pts[i].x - nx * pts[i].w).toFixed(1)},${(pts[i].y - ny * pts[i].w).toFixed(1)}`);
  }
  return `M${left.join(' L')} L${right.reverse().join(' L')} Z`;
}

/** 折线上按进度 0–1 取点（与 3D 沙盘的线性插值一致） */
export function pointAtProgress(path: readonly LonLat[], progress: number): { lon: number; lat: number; seg: number; t: number } {
  const p = Math.max(0, Math.min(1, progress));
  const seg = p * (path.length - 1);
  const i = Math.min(path.length - 2, Math.floor(seg));
  const t = seg - i;
  const a = path[i];
  const b = path[i + 1];
  return { lon: a[0] + (b[0] - a[0]) * t, lat: a[1] + (b[1] - a[1]) * t, seg: i, t };
}

// ───────────────────────── 播放循环 ─────────────────────────
/** 播放模式下的逐帧回调（约 30fps，页面不可见时自动暂停） */
export function usePlayLoop(active: boolean, tick: (dtSec: number) => void, fps = 30): void {
  const tickRef = useRef(tick);
  tickRef.current = tick;
  useEffect(() => {
    if (!active) return undefined;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const step = (now: number) => {
      if (!isPageVisible()) {
        last = now;
        acc = 0;
        raf = requestAnimationFrame(step);
        return;
      }
      const dt = Math.min(0.2, (now - last) / 1000);
      last = now;
      acc += dt;
      const target = 1 / fps;
      if (acc >= target) {
        tickRef.current(acc);
        acc = 0;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [active, fps]);
}

/** 3D 桥接合并：保留引擎全部能力，追加 pickAt3d / patchState 等扩展 */
export function mergeBridge(
  engine: LabEngine3DBridge<LabEngineState>,
  extra?: Partial<LabEngine3DBridge<LabEngineState>>,
): LabEngine3DBridge<LabEngineState> {
  return {
    ...engine,
    ...(extra ?? {}),
    get state() {
      return engine.state;
    },
  };
}

// ───────────────────────── 通用小块 ─────────────────────────
export function Panel({ title, children, style }: { title?: string; children: ReactNode; style?: CSSProperties }) {
  useB8Styles();
  return (
    <div className="cnb-panel" style={style}>
      {title ? <h5>{title}</h5> : null}
      {children}
    </div>
  );
}

export function HintLine({ children }: { children: ReactNode }) {
  useB8Styles();
  return <p className="cnb-hint">{children}</p>;
}

export function BarList({
  items,
  max,
  unit = '',
}: {
  items: ReadonlyArray<{ readonly label: string; readonly value: number; readonly color: string }>;
  max?: number;
  unit?: string;
}) {
  useB8Styles();
  const top = max ?? Math.max(1, ...items.map((item) => item.value));
  return (
    <div className="cnb-bars">
      {items.map((item) => (
        <div className="cnb-bar" key={item.label} style={{ gridTemplateColumns: '104px 1fr 68px' }}>
          <span>{item.label}</span>
          <i style={{ width: `${Math.max(2, (item.value / top) * 100)}%`, background: item.color }} />
          <b>
            {item.value}
            {unit}
          </b>
        </div>
      ))}
    </div>
  );
}

export function KeyValue({ items }: { items: ReadonlyArray<readonly [string, string]> }) {
  useB8Styles();
  return (
    <div className="cnb-kv">
      {items.map(([k, v]) => (
        <KvRow key={k} k={k} v={v} />
      ))}
    </div>
  );
}

function KvRow({ k, v }: { k: string; v: string }) {
  return (
    <>
      <b>{k}</b>
      <span>{v}</span>
    </>
  );
}

// ───────────────────────── 12 个月农活日历 ─────────────────────────
export interface CalendarCrop {
  readonly key: string;
  readonly name: string;
  readonly color: string;
  readonly tasks: readonly { readonly month: number; readonly name: string; readonly busy: number }[];
}

/** 月份 × 作物 的农活日历（当前月份整行高亮，当前作物整列强调） */
export function MonthCalendar({
  crops,
  month,
  activeCrop,
  onMonth,
  onCrop,
  monthNames,
}: {
  crops: readonly CalendarCrop[];
  month: number;
  activeCrop: string;
  onMonth: (month: number) => void;
  onCrop: (key: string) => void;
  monthNames: readonly string[];
}) {
  useB8Styles();
  return (
    <table className="cnb-cal">
      <thead>
        <tr>
          <th>月份</th>
          {crops.map((crop) => (
            <th key={crop.key}>
              <button type="button" className={activeCrop === crop.key ? 'on' : undefined} onClick={() => onCrop(crop.key)}>
                <span className="cnb-badge" style={{ background: crop.color }}>
                  {crop.name}
                </span>
              </button>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {monthNames.map((label, index) => {
          const m = index + 1;
          return (
            <tr key={label} className={m === month ? 'on' : undefined}>
              <td>
                <button type="button" onClick={() => onMonth(m)}>
                  {label}
                </button>
              </td>
              {crops.map((crop) => {
                const task = crop.tasks.find((t) => t.month === m);
                const dim = activeCrop !== 'all' && activeCrop !== crop.key;
                return (
                  <td key={crop.key} className={`busy${task?.busy ?? 1}`} style={dim ? { opacity: 0.45 } : undefined}>
                    {task?.name ?? '—'}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ───────────────────────── 东西向地形剖面 ─────────────────────────
export interface ProfileSample {
  readonly x: number;
  readonly y: number;
  readonly color: string;
  readonly land?: boolean;
}

/**
 * 剖面图：y>0 为陆地（按 color 着色），y<0 为海域（蓝色），可拖动竖线。
 * `marker` 为 0–1 的横向位置；`onMarker` 接收拖动后的新位置。
 */
export function ProfileChart({
  samples,
  marker,
  onMarker,
  markerLabel,
  yMin = -400,
  yMax = 4200,
  width = 680,
  height = 250,
  xLabelAt,
  xLabels,
}: {
  samples: readonly ProfileSample[];
  marker?: number;
  onMarker?: (fraction: number) => void;
  markerLabel?: string;
  yMin?: number;
  yMax?: number;
  width?: number;
  height?: number;
  /** 底部横轴刻度：[位置 0–1, 文案] */
  xLabels?: ReadonlyArray<readonly [number, string]>;
  xLabelAt?: string;
}) {
  useB8Styles();
  const svgRef = useRef<SVGSVGElement>(null);
  const pad = { l: 46, r: 12, t: 14, b: 26 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const sx = (i: number) => pad.l + (i / Math.max(1, samples.length - 1)) * iw;
  const sy = (y: number) => pad.t + ((yMax - y) / (yMax - yMin)) * ih;
  const zero = sy(0);

  const areas = useMemo(() => {
    const land: string[] = [];
    const sea: string[] = [];
    for (let i = 0; i < samples.length - 1; i += 1) {
      const a = samples[i];
      const b = samples[i + 1];
      const x0 = sx(i);
      const x1 = sx(i + 1);
      if (a.y >= 0 && b.y >= 0) {
        land.push(`M${x0.toFixed(1)},${zero.toFixed(1)} L${x0.toFixed(1)},${sy(a.y).toFixed(1)} L${x1.toFixed(1)},${sy(b.y).toFixed(1)} L${x1.toFixed(1)},${zero.toFixed(1)} Z`);
      } else if (a.y < 0 && b.y < 0) {
        sea.push(`M${x0.toFixed(1)},${zero.toFixed(1)} L${x0.toFixed(1)},${sy(a.y).toFixed(1)} L${x1.toFixed(1)},${sy(b.y).toFixed(1)} L${x1.toFixed(1)},${zero.toFixed(1)} Z`);
      } else {
        const mid = (x0 + x1) / 2;
        const upper = a.y >= 0 ? a : b;
        const lower = a.y >= 0 ? b : a;
        land.push(`M${x0.toFixed(1)},${zero.toFixed(1)} L${x0.toFixed(1)},${sy(upper.y).toFixed(1)} L${mid.toFixed(1)},${zero.toFixed(1)} Z`);
        sea.push(`M${mid.toFixed(1)},${zero.toFixed(1)} L${x1.toFixed(1)},${sy(lower.y).toFixed(1)} L${x1.toFixed(1)},${zero.toFixed(1)} Z`);
      }
    }
    return { land: land.join(' '), sea: sea.join(' ') };
  }, [samples, zero, iw, ih]);

  const pickFraction = (event: ReactPointerEvent<SVGSVGElement>): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const ctm = svg.getScreenCTM();
    if (!ctm) return 0;
    const pt = svg.createSVGPoint();
    pt.x = event.clientX;
    pt.y = event.clientY;
    const local = pt.matrixTransform(ctm.inverse());
    return Math.max(0, Math.min(1, (local.x - pad.l) / iw));
  };

  const dragging = useRef(false);
  const down = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!onMarker) return;
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    onMarker(pickFraction(event));
  };
  const move = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!onMarker || !dragging.current) return;
    onMarker(pickFraction(event));
  };
  const up = () => {
    dragging.current = false;
  };

  const markerX = marker === undefined ? null : pad.l + marker * iw;
  const ticks = [0, 1000, 2000, 3000, 4000].filter((v) => v <= yMax);

  return (
    <svg
      ref={svgRef}
      className="cnb-profile"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="地形剖面"
      onPointerDown={onMarker ? down : undefined}
      onPointerMove={onMarker ? move : undefined}
      onPointerUp={onMarker ? up : undefined}
      onPointerCancel={onMarker ? up : undefined}
    >
      <rect x={pad.l} y={pad.t} width={iw} height={ih} fill="#f7f1e0" stroke="#2f261e" strokeWidth={0.8} />
      {areas.sea ? <path d={areas.sea} fill="#8fc4dc" /> : null}
      {areas.land ? <path d={areas.land} fill="#7a9a5a" /> : null}
      {samples.map((sample, i) =>
        sample.y > 0 ? (
          <rect
            key={i}
            x={sx(i) - iw / samples.length / 2}
            y={sy(sample.y)}
            width={iw / samples.length}
            height={Math.max(0.5, zero - sy(sample.y))}
            fill={sample.color}
            opacity={0.85}
          />
        ) : null,
      )}
      <line x1={pad.l} x2={pad.l + iw} y1={zero} y2={zero} stroke="#2b67a3" strokeWidth={1.2} />
      {ticks.map((v) => (
        <g key={v}>
          <line x1={pad.l - 4} x2={pad.l} y1={sy(v)} y2={sy(v)} stroke="#2f261e" strokeWidth={0.8} />
          <text x={pad.l - 6} y={sy(v) + 3} fontSize="9.5" textAnchor="end" fill="#6f6150">
            {v}
          </text>
        </g>
      ))}
      <text x={pad.l - 6} y={zero + 3} fontSize="9.5" textAnchor="end" fill="#2b67a3">
        0
      </text>
      {xLabels?.map(([at, label]) => (
        <text key={label} x={pad.l + at * iw} y={height - 8} fontSize="10" textAnchor="middle" fill="#6f6150">
          {label}
        </text>
      ))}
      {xLabelAt ? (
        <text x={pad.l + iw} y={pad.t + 10} fontSize="10" textAnchor="end" fill="#6f6150">
          {xLabelAt}
        </text>
      ) : null}
      {markerX !== null ? (
        <g>
          <line x1={markerX} x2={markerX} y1={pad.t} y2={pad.t + ih} stroke="#b23a38" strokeWidth={2} />
          <circle cx={markerX} cy={pad.t + 6} r={4} fill="#b23a38" />
          {markerLabel ? (
            <text x={Math.min(pad.l + iw - 4, markerX + 8)} y={pad.t + 12} fontSize="11" fill="#b23a38">
              {markerLabel}
            </text>
          ) : null}
        </g>
      ) : null}
    </svg>
  );
}

// ───────────────────────── 图例构造 ─────────────────────────
export function legend(...items: ReadonlyArray<readonly [string, string, LegendItem[2]?]>): LegendItem[] {
  return items.map(([label, color, kind]) => (kind ? [label, color, kind] : [label, color]) as LegendItem);
}

/** 简易配对练习（美称 / 食材 / 物产） */
export function MatchGame({
  left,
  right,
  pairs,
}: {
  left: ReadonlyArray<{ readonly id: string; readonly text: string }>;
  right: ReadonlyArray<{ readonly id: string; readonly text: string }>;
  pairs: ReadonlyMap<string, string>;
}) {
  useB8Styles();
  const [pickedLeft, setPickedLeft] = useState<string | null>(null);
  const [solved, setSolved] = useState<readonly string[]>([]);
  const [wrong, setWrong] = useState<string | null>(null);

  const chooseRight = (rightId: string) => {
    if (!pickedLeft) return;
    if (pairs.get(pickedLeft) === rightId) {
      setSolved((current) => (current.includes(pickedLeft) ? current : [...current, pickedLeft]));
      setPickedLeft(null);
      setWrong(null);
    } else {
      setWrong(rightId);
    }
  };

  return (
    <div className="cnb-match">
      <div>
        {left.map((item) => (
          <button
            key={item.id}
            type="button"
            className={solved.includes(item.id) ? 'ok' : pickedLeft === item.id ? 'on' : undefined}
            style={{ display: 'block', width: '100%', marginBottom: 5 }}
            onClick={() => setPickedLeft(item.id)}
            disabled={solved.includes(item.id)}
          >
            {item.text}
          </button>
        ))}
      </div>
      <div>
        {right.map((item) => (
          <button
            key={item.id}
            type="button"
            className={wrong === item.id ? 'no' : undefined}
            style={{ display: 'block', width: '100%', marginBottom: 5 }}
            onClick={() => chooseRight(item.id)}
          >
            {item.text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** 舞台容器：复用 8a 的 StageShell（同时注入 cb-* 图例 / 读数样式），叠加本组样式 */
export function B8Stage({ children }: { children: ReactNode }) {
  useB8Styles();
  return (
    <StageShell>
      <div className="cnb-stage-inner">{children}</div>
    </StageShell>
  );
}

export function B8MapWrap({
  children,
  legend: legendNode,
  readout,
}: {
  children: ReactNode;
  legend?: ReactNode;
  readout?: ReactNode;
}) {
  useB8Styles();
  return (
    <div className="cnb-mapwrap">
      {legendNode}
      {readout}
      {children}
    </div>
  );
}
