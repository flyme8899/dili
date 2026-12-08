/**
 * 手绘抖动边框引擎（1:1 行为对齐 bookOpen-B3RzuY8I.js）：
 * - FNV-1a 哈希 DOM 路径，Mulberry32 生成确定性抖动；
 * - 为 .notes / .cn / .teach 写入 --hla / --hlb / --hlr 三个 SVG data URL；
 * - MutationObserver + ResizeObserver 在内容变化或尺寸变化时重算。
 */

export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function mulberry32(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FRAME_SELECTOR = '.notes, .cn, .teach, .hand-frame';
const ELEMENT_MARK = 'wobbled';

function domPath(element: Element): string {
  const parts: string[] = [];
  let current: Element | null = element;
  while (current && current !== document.documentElement) {
    const parent: Element | null = current.parentElement;
    if (!parent) break;
    const tag = current.tagName.toLowerCase();
    let index = 0;
    for (const sibling of Array.from(parent.children)) {
      if (sibling === current) break;
      if (sibling.tagName === current.tagName) index += 1;
    }
    parts.unshift(`${tag}:${index}`);
    current = parent;
  }
  return parts.join('/');
}

function jitterPoint(random: () => number, value: number, amount = 1.35): number {
  return Math.round((value + (random() - 0.5) * amount * 2) * 10) / 10;
}

/** 三段贝塞尔圆角手绘框，保留四角圆润但每边带轻微波折。 */
function framePath(width: number, height: number, seed: number): string {
  const random = mulberry32(seed);
  const inset = 5.5;
  const radius = Math.max(5, Math.min(11, Math.min(width, height) * 0.055));
  const left = inset;
  const top = inset;
  const right = Math.max(left + 1, width - inset);
  const bottom = Math.max(top + 1, height - inset);
  const command: string[] = [];

  command.push(`M${jitterPoint(random, left + radius)},${jitterPoint(random, top)}`);

  const horizontal = (from: number, to: number, y: number) => {
    const third = (to - from) / 3;
    command.push(
      `C${jitterPoint(random, from + third)},${jitterPoint(random, y - 1.1)} ${jitterPoint(random, from + third * 2)},${jitterPoint(random, y + 1.1)} ${jitterPoint(random, to)},${jitterPoint(random, y)}`,
    );
  };
  const vertical = (x: number, from: number, to: number) => {
    const third = (to - from) / 3;
    command.push(
      `C${jitterPoint(random, x + 1.1)},${jitterPoint(random, from + third)} ${jitterPoint(random, x - 1.1)},${jitterPoint(random, from + third * 2)} ${jitterPoint(random, x)},${jitterPoint(random, to)}`,
    );
  };

  horizontal(left + radius, right - radius, top);
  command.push(`Q${jitterPoint(random, right)},${jitterPoint(random, top)} ${jitterPoint(random, right)},${jitterPoint(random, top + radius)}`);
  vertical(right, top + radius, bottom - radius);
  command.push(`Q${jitterPoint(random, right)},${jitterPoint(random, bottom)} ${jitterPoint(random, right - radius)},${jitterPoint(random, bottom)}`);
  horizontal(right - radius, left + radius, bottom);
  command.push(`Q${jitterPoint(random, left)},${jitterPoint(random, bottom)} ${jitterPoint(random, left)},${jitterPoint(random, bottom - radius)}`);
  vertical(left, bottom - radius, top + radius);
  command.push(`Q${jitterPoint(random, left)},${jitterPoint(random, top)} ${jitterPoint(random, left + radius)},${jitterPoint(random, top)}`);
  command.push('Z');
  return command.join(' ');
}

/** 一条横贯容器的手绘墨线，用于标题/小节分隔。 */
function rulePath(width: number, seed: number): string {
  const random = mulberry32(seed ^ 0x9e3779b9);
  const y = 5;
  const step = Math.max(20, width / 8);
  let path = `M4,${jitterPoint(random, y, 0.7)}`;
  for (let x = 4 + step; x <= width - 4; x += step) {
    const previous = x - step;
    path += ` C${jitterPoint(random, previous + step * 0.34)},${jitterPoint(random, y - 1.5)} ${jitterPoint(random, previous + step * 0.68)},${jitterPoint(random, y + 1.5)} ${jitterPoint(random, x)},${jitterPoint(random, y, 0.7)}`;
  }
  return path;
}

function toDataUrl(width: number, height: number, path: string, color: string, opacity: number, strokeWidth: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path d="${path}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function paint(element: HTMLElement): void {
  const rect = element.getBoundingClientRect();
  const width = Math.max(40, Math.round(rect.width));
  const height = Math.max(40, Math.round(rect.height));
  const seed = hashString(`${domPath(element)}|${width}x${height}|geo-hand`);
  const ink = getComputedStyle(element).getPropertyValue('--line').trim() || '#8a7c68';

  element.style.setProperty('--hla', toDataUrl(width, height, framePath(width, height, seed), ink, 0.46, 0.9));
  element.style.setProperty('--hlb', toDataUrl(width, height, framePath(width, height, seed + 0x51ed), ink, 0.24, 0.65));
  element.style.setProperty('--hlr', toDataUrl(width, 10, rulePath(width, seed), ink, 0.5, 0.8));
  element.dataset[ELEMENT_MARK] = '1';
}

let installed = false;

/**
 * 幂等安装：首次调用挂载 MutationObserver / ResizeObserver 并处理现有节点，
 * 后续调用只做一次增量扫描。
 */
export function applyHandWobble(root: ParentNode = document): () => void {
  const scan = () => {
    for (const element of Array.from(root.querySelectorAll<HTMLElement>(FRAME_SELECTOR))) {
      if (!element.isConnected || element.clientWidth === 0) continue;
      paint(element);
    }
  };

  scan();
  if (installed) return () => undefined;
  installed = true;

  let timer = 0;
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(scan, 60);
  };

  const resizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const target = entry.target as HTMLElement;
      if (target.isConnected && target.dataset[ELEMENT_MARK] === '1') paint(target);
    }
  });

  const observeAll = () => {
    for (const element of Array.from(root.querySelectorAll<HTMLElement>(FRAME_SELECTOR))) {
      resizeObserver.observe(element);
    }
  };
  observeAll();

  const mutationObserver = new MutationObserver((records) => {
    let relevant = false;
    for (const record of records) {
      if (record.type === 'childList' && (record.addedNodes.length > 0 || record.removedNodes.length > 0)) {
        relevant = true;
        break;
      }
    }
    if (!relevant) return;
    schedule();
    window.setTimeout(observeAll, 80);
  });
  mutationObserver.observe(root instanceof Document ? root.body : (root as Node), {
    childList: true,
    subtree: true,
  });

  const cleanup = () => {
    window.clearTimeout(timer);
    resizeObserver.disconnect();
    mutationObserver.disconnect();
    installed = false;
  };
  window.addEventListener('pagehide', cleanup, { once: true });
  return cleanup;
}

