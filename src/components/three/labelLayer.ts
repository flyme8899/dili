/**
 * 3D 标注层（1:1 复刻原站 room3d-HVC8fXL_.js 的 createLabelLayer）。
 *
 * - DOM `<div class="l3 l3-h / l3-t / l3-dot">` 与 SVG `<path>/<polyline>/<circle>` 对象池复用，零 GC 抖动；
 * - 每 240ms 缓存 `.th-card, .th-pull, .cn, .teach` 的碰撞箱，自动把被 UI 遮住的标签顺移或渐隐；
 * - 相邻标签自动垂直避让防重叠。
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const UI_SELECTOR = '.th-card, .th-pull, .th-dock, .th-tabs, .th-title, .cn, .teach';

export interface LabelHandOptions {
  color?: string;
  size?: number;
  weight?: number;
  align?: 'left' | 'center' | 'right';
  op?: number;
}

export interface LabelTagOptions {
  dot?: string;
  key?: string;
  fill?: string;
  color?: string;
  border?: string;
  size?: number;
  align?: 'left' | 'center' | 'right';
  op?: number;
}

export interface LabelLineOptions {
  color?: string;
  width?: number;
  op?: number;
}

export interface LabelNoteOptions {
  key?: string;
  op?: number;
  size?: number;
}

export interface LabelLayer {
  /** 取得/复用 DOM 标签节点 */
  el: (id: string, cls: string, html: string) => HTMLDivElement;
  /** 取得/复用 SVG 图形节点 */
  shape: (id: string, tag?: string) => SVGElement;
  /** 直接摆放一个节点（带透明度平滑） */
  put: (node: HTMLElement, x: number, y: number, op: number, align?: 'left' | 'center' | 'right') => void;
  /** 手写体标注（无底色） */
  hand: (id: string, text: string, x: number, y: number, opts?: LabelHandOptions) => void;
  /** 胶囊标签（带底色/圆点/色条），返回最终 y；被遮挡时返回 null */
  tag: (id: string, text: string, x: number, y: number, opts?: LabelTagOptions) => number | null;
  /** 圆点 */
  dotAt: (id: string, x: number, y: number, op?: number) => void;
  /** 折线 */
  line: (id: string, pts: ReadonlyArray<readonly [number, number]>, opts?: LabelLineOptions) => void;
  /** 箭头 */
  head: (id: string, x: number, y: number, angleRad: number, size: number, color: string, op?: number) => void;
  /** 引线标注 */
  note: (
    id: string,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    text: string,
    opts?: LabelNoteOptions,
  ) => void;
  esc: (value: string) => string;
  /** 判断矩形是否被 UI 遮挡 */
  underUi: (x0: number, y0: number, x1: number, y1: number) => boolean;
  /** 每帧开始：fs 字号基准、vw 视口宽、center 场景中心 [x, y, 半径]、可选 vh 避免读 layout */
  begin: (fs: number, vw: number, center?: readonly [number, number, number], vh?: number) => void;
  /** 标记本帧仍在动画中（用于跳过重复渲染） */
  busy: () => void;
  /** 每帧结束：隐藏本帧未使用的节点，返回本帧是否仍在动画 */
  end: () => boolean;
}

type Box = [number, number, number, number];

interface PooledDiv {
  d: HTMLDivElement;
  cls: string | null;
  html: string | null;
  hidden: boolean;
}

interface PooledShape {
  node: SVGElement;
  hidden: boolean;
}

interface ElementCache {
  __st?: Record<string, string>;
  __a?: Record<string, string>;
  __o?: PooledDiv;
  __op?: number;
  __w?: number;
  __h?: number;
  __mk?: string;
  __ld?: boolean;
}

const DEG = Math.PI / 180;

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export function createLabelLayer({ layer, svg }: { layer: HTMLElement; svg: SVGSVGElement }): LabelLayer {
  const winEl = layer.closest<HTMLElement>('.th-win');
  let vw = winEl?.clientWidth || layer.clientWidth || (typeof innerWidth === 'number' ? innerWidth : 1280);
  const divs = new Map<string, PooledDiv>();
  const shapes = new Map<string, PooledShape>();
  const used = new Set<string>();

  const style = (node: Element, key: string, value: string): void => {
    const cache = (node as ElementCache).__st || ((node as ElementCache).__st = Object.create(null));
    if (cache[key] !== value) {
      (node as HTMLElement).style.setProperty(key, value);
      cache[key] = value;
    }
  };

  const attr = (node: Element, key: string, value: string): void => {
    const cache = (node as ElementCache).__a || ((node as ElementCache).__a = Object.create(null));
    if (cache[key] !== value) {
      node.setAttribute(key, value);
      cache[key] = value;
    }
  };

  function el(id: string, cls: string, html: string): HTMLDivElement {
    let pooled = divs.get(id);
    if (!pooled) {
      const node = document.createElement('div');
      (node as ElementCache).__st = Object.create(null);
      layer.appendChild(node);
      pooled = { d: node, cls: null, html: null, hidden: false };
      (node as ElementCache).__o = pooled;
      divs.set(id, pooled);
    }
    if (pooled.cls !== cls) {
      pooled.d.className = cls;
      pooled.cls = cls;
    }
    if (pooled.html !== html) {
      pooled.d.innerHTML = html;
      pooled.html = html;
    }
    pooled.hidden = false;
    used.add(id);
    return pooled.d;
  }

  function shape(id: string, tag = 'path'): SVGElement {
    let pooled = shapes.get(id);
    if (!pooled) {
      const node = document.createElementNS(SVG_NS, tag);
      (node as ElementCache).__a = Object.create(null);
      pooled = { node, hidden: false };
      svg.appendChild(node);
      shapes.set(id, pooled);
    }
    pooled.hidden = false;
    used.add(id);
    return pooled.node;
  }

  const alignShift: Record<string, string> = { left: '0', center: '-50%', right: '-100%' };
  let center: readonly [number, number, number] = [0, 0, 1];
  let busyFlag = false;
  let fs = 16;
  let vh = winEl?.clientHeight || layer.clientHeight || (typeof innerHeight === 'number' ? innerHeight : 720);
  const placed: Box[] = [];
  let uiBoxes: Box[] = [];
  let lastUiRefresh = -1e9;
  let lastUiW = vw;
  let lastUiH = vh;

  function refreshUi(): void {
    const now = performance.now();
    if (vw === lastUiW && vh === lastUiH && now - lastUiRefresh < 240) return;
    lastUiRefresh = now;
    lastUiW = vw;
    lastUiH = vh;
    const theater = layer.closest('.theater');
    if (!theater) {
      uiBoxes = [];
      return;
    }
    if (theater.classList.contains('idle')) return;
    if (winEl) {
      vw = winEl.clientWidth || vw;
      vh = winEl.clientHeight || vh;
    }
    const host = winEl ?? layer;
    const base = host.getBoundingClientRect();
    const boxes: Box[] = [];
    for (const node of theater.querySelectorAll(UI_SELECTOR)) {
      const computed = getComputedStyle(node);
      if (computed.display === 'none' || computed.visibility === 'hidden' || Number(computed.opacity) < 0.1) continue;
      const rect = node.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      const box: Box = [
        rect.left - base.left - 6,
        rect.top - base.top - 6,
        rect.right - base.left + 6,
        rect.bottom - base.top + 6,
      ];
      if (box[2] <= 0 || box[3] <= 0 || box[0] >= base.width || box[1] >= base.height) continue;
      boxes.push(box);
    }
    uiBoxes = boxes;
  }

  const hits = (box: Box, list: ReadonlyArray<Box>): boolean =>
    list.some((other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1]);

  function measure(node: Element, key: string): void {
    const cache = node as ElementCache;
    if (cache.__mk !== key) {
      style(node, 'display', '');
      cache.__mk = key;
      cache.__w = (node as HTMLElement).offsetWidth;
      cache.__h = (node as HTMLElement).offsetHeight;
    }
  }

  const boxOf = (
    node: Element,
    x: number,
    y: number,
    align: 'left' | 'center' | 'right',
    pad = 0,
  ): Box => {
    const cache = node as ElementCache;
    const width = cache.__w ?? 0;
    const height = cache.__h ?? 0;
    const left = align === 'left' ? x : align === 'right' ? x - width : x - width / 2;
    return [left - pad, y - height / 2 - pad, left + width + pad, y + height / 2 + pad];
  };

  function put(
    node: HTMLElement,
    x: number,
    y: number,
    op: number,
    align: 'left' | 'center' | 'right' = 'center',
  ): void {
    style(node, 'transform', `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(${alignShift[align]},-50%)`);
    const cache = node as ElementCache;
    const current = cache.__op ?? 0;
    const next = Math.abs(op - current) < 0.02 ? op : current + (op - current) * 0.32;
    if (next !== op) busyFlag = true;
    cache.__op = next;
    style(node, 'opacity', next.toFixed(3));
    style(node, 'display', '');
    style(node, 'visibility', next > 0.005 ? '' : 'hidden');
    if (cache.__o) cache.__o.hidden = false;
    if (!cache.__ld) {
      cache.__ld = true;
      node.dataset.ld = node.style.animationDelay = `${Math.round(60 + clamp(Math.hypot(x - center[0], y - center[1]) / center[2], 0, 2) * 160)}ms`;
    }
  }

  const esc = (value: string): string =>
    String(value).replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char] as string);

  function hand(id: string, text: string, x: number, y: number, opts: LabelHandOptions = {}): void {
    const { color = '#2f261e', size = 0.95, weight = 600, align = 'center', op = 1 } = opts;
    const node = el(id, 'l3 l3-h', esc(text));
    style(node, 'color', color);
    style(node, 'fontSize', `calc(var(--fs) * ${size})`);
    style(node, 'fontWeight', String(weight));
    let px = x;
    let opacity = op;
    if (opacity > 0.15) {
      measure(node, `${text}|${size}|${weight}|${fs}`);
      const width = (node as ElementCache).__w || 0;
      if (width > vw - 12) {
        px = align === 'left' ? 6 : align === 'right' ? vw - 6 : vw / 2;
      } else if (align === 'left') {
        px = clamp(x, 6, vw - 6 - width);
      } else if (align === 'right') {
        px = clamp(x, 6 + width, vw - 6);
      } else {
        px = clamp(x, 6 + width / 2, vw - 6 - width / 2);
      }
      if (uiBoxes.length && hits(boxOf(node, px, y, align), uiBoxes)) opacity = 0;
    }
    put(node, px, y, opacity, align);
  }

  function tag(id: string, text: string, x: number, y: number, opts: LabelTagOptions = {}): number | null {
    const { dot, key, fill, color, border, size = 0.92, align = 'center', op = 1 } = opts;
    const html = `${dot ? `<i style="background:${dot}"></i>` : ''}${esc(text)}`;
    const node = el(id, 'l3 l3-t', html);
    style(node, 'fontSize', `calc(var(--fs) * ${size})`);
    style(node, 'background', fill || '');
    style(node, 'color', color || '');
    style(node, 'borderColor', border || '');
    style(node, 'boxShadow', key ? `inset calc(var(--fs) * .32) 0 0 ${key}, 0 2px 8px rgba(60,38,12,.2)` : '');
    style(node, 'paddingLeft', key ? 'calc(var(--fs) * .9)' : '');
    measure(node, `${html}|${size}|${fs}`);
    const width = (node as ElementCache).__w || 0;
    let px = x;
    if (width > vw - 12) {
      px = align === 'left' ? 6 : align === 'right' ? vw - 6 : vw / 2;
    } else if (align === 'left') {
      px = clamp(x, 6, vw - 6 - width);
    } else if (align === 'right') {
      px = clamp(x, 6 + width, vw - 6);
    } else {
      px = clamp(x, 6 + width / 2, vw - 6 - width / 2);
    }
    let py = y;
    let opacity = op;
    if (opacity > 0.15) {
      const height = (node as ElementCache).__h ?? 0;
      const fits = (candidate: number): Box | null => {
        const box = boxOf(node, px, candidate, align, 3);
        return hits(box, placed) || hits(box, uiBoxes) ? null : box;
      };
      py = null as unknown as number;
      for (const offset of [0, -(height + 6), height + 6]) {
        const box = fits(y + offset);
        if (box) {
          placed.push(box);
          py = y + offset;
          break;
        }
      }
      if (py === (null as unknown as number) && uiBoxes.length) {
        const origin = boxOf(node, px, y, align, 3);
        const candidates: number[] = [];
        for (const box of uiBoxes) {
          if (origin[0] >= box[2] || origin[2] <= box[0]) continue;
          candidates.push(box[1] - height / 2 - 4, box[3] + height / 2 + 4);
        }
        candidates.sort((a, b) => Math.abs(a - y) - Math.abs(b - y));
        for (const candidate of candidates) {
          if (Math.abs(candidate - y) > Math.max(height * 4, 130) || candidate - height / 2 < 2 || candidate + height / 2 > vh - 2) {
            continue;
          }
          const box = fits(candidate);
          if (box) {
            placed.push(box);
            py = candidate;
            break;
          }
        }
      }
      if (py === (null as unknown as number)) {
        py = y;
        opacity = 0;
      }
    }
    put(node, px, py, opacity, align);
    return opacity > 0 ? py : null;
  }

  function dotAt(id: string, x: number, y: number, op = 1): void {
    let opacity = op;
    if (opacity > 0.15 && uiBoxes.length) {
      const r = fs * 0.4;
      if (hits([x - r, y - r, x + r, y + r], uiBoxes)) opacity = 0;
    }
    put(el(id, 'l3 l3-dot', ''), x, y, opacity);
  }

  function line(id: string, pts: ReadonlyArray<readonly [number, number]>, opts: LabelLineOptions = {}): void {
    const { color = '#2f261e', width = 1.1, op = 0.8 } = opts;
    const node = shape(id, 'polyline');
    let points = '';
    for (let index = 0; index < pts.length; index += 1) {
      points += `${index ? ' ' : ''}${pts[index][0].toFixed(1)},${pts[index][1].toFixed(1)}`;
    }
    attr(node, 'points', points);
    attr(node, 'fill', 'none');
    attr(node, 'stroke', color);
    attr(node, 'stroke-width', String(width));
    attr(node, 'opacity', String(op));
  }

  function head(id: string, x: number, y: number, angleRad: number, size: number, color: string, op = 1): void {
    const node = shape(id);
    attr(node, 'd', `M${size * 0.95} 0 L${-size * 0.6} ${-size * 0.58} L${-size * 0.3} 0 L${-size * 0.6} ${size * 0.58}Z`);
    attr(node, 'transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(angleRad / DEG).toFixed(2)})`);
    attr(node, 'fill', color);
    attr(node, 'opacity', String(op));
  }

  function note(
    id: string,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    text: string,
    opts: LabelNoteOptions = {},
  ): void {
    const { key = '#2f261e', op = 1, size = 0.92 } = opts;
    const right = x1 >= x0;
    const placedY = tag(`${id}-t`, text, x1 + (right ? 9 : -9), y1, {
      key,
      op,
      size,
      align: right ? 'left' : 'right',
    });
    const lineOp = placedY === null ? 0 : op;
    const lineY = placedY ?? y1;
    line(`${id}-l`, [
      [x0, y0],
      [x1, lineY],
      [x1 + (right ? 9 : -9), lineY],
    ], { color: key, op: 0.8 * lineOp });
    const dot = shape(`${id}-c`, 'circle');
    attr(dot, 'cx', x0.toFixed(1));
    attr(dot, 'cy', y0.toFixed(1));
    attr(dot, 'r', '3');
    attr(dot, 'fill', key);
    attr(dot, 'stroke', 'rgba(255,252,244,.95)');
    attr(dot, 'stroke-width', '1.4');
    attr(dot, 'opacity', String(lineOp));
  }

  return {
    el,
    shape,
    put,
    hand,
    tag,
    dotAt,
    line,
    head,
    note,
    esc,
    underUi(x0, y0, x1, y1) {
      return hits([x0, y0, x1, y1], uiBoxes);
    },
    begin(nextFs, nextVw, nextCenter, nextVh) {
      used.clear();
      placed.length = 0;
      busyFlag = false;
      fs = nextFs;
      vw = nextVw > 0 ? nextVw : layer.clientWidth || innerWidth;
      vh = nextVh && nextVh > 0 ? nextVh : vh;
      if (nextCenter) center = nextCenter;
      refreshUi();
    },
    busy() {
      busyFlag = true;
    },
    end() {
      for (const [id, pooled] of divs) {
        if (used.has(id) || pooled.hidden) continue;
        style(pooled.d, 'display', 'none');
        (pooled.d as ElementCache).__op = 0;
        pooled.hidden = true;
      }
      for (const [id, pooled] of shapes) {
        if (used.has(id) || pooled.hidden) continue;
        attr(pooled.node, 'opacity', '0');
        pooled.hidden = true;
      }
      return busyFlag;
    },
  };
}
