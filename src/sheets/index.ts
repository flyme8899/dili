import type { CatalogPage } from '@/data/catalog';
import { ensureSheets, renderSheetById, sheetCount, sheetsReady, subscribeSheets } from './registry';

export { ensureSheets, sheetCount, sheetsReady, subscribeSheets };

const escapeXml = (value: string): string =>
  value.replace(/[&<>"]/g, (character) => {
    if (character === '&') return '&amp;';
    if (character === '<') return '&lt;';
    if (character === '>') return '&gt;';
    return '&quot;';
  });

/** 尚未加载对应分组时的轻量占位书页（保持同样的 400×400 纸面比例）。 */
function fallbackSheet(page: CatalogPage): string {
  const title = escapeXml(page.name);
  const sub = escapeXml(page.lab);
  const foot = escapeXml(page.foot);
  return `<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg" role="img"><rect x="10" y="10" width="380" height="380" rx="10" fill="#fbf7ec" stroke="#2f261e" stroke-width="1"/><path d="M36 84H364" stroke="#8a7c68" stroke-width="1" stroke-dasharray="4 4"/><text x="36" y="54" font-size="22" fill="#2f261e" font-family="'LXGW WenKai Screen','Kaiti SC',serif">${title}</text><text x="36" y="112" font-size="13" fill="#6f6150" font-family="'Noto Serif SC',serif">${sub}</text><circle cx="200" cy="214" r="86" fill="#e7dab5" stroke="#2f261e" stroke-width="1"/><path d="M130 226c22-28 43-40 64-34 22 6 37 27 56 19 9-4 17-11 24-19" fill="none" stroke="#86a46f" stroke-width="8" stroke-linecap="round"/><path d="M122 258c30-14 56-12 78 4 22 16 48 17 78 2" fill="none" stroke="#b4cfda" stroke-width="5" stroke-linecap="round"/><text x="36" y="366" font-size="11" fill="#6f6150" font-family="'Noto Serif SC',serif">${foot}</text></svg>`;
}

/** 按目录页的 sheet id 渲染原站 1:1 手绘 SVG 书页。 */
export function renderSheet(page: CatalogPage): string {
  const key = page.sheet || page.slug;
  try {
    const svg = renderSheetById(key);
    if (svg) return svg;
  } catch (reason) {
    console.error('Failed to render sheet', key, reason);
  }
  return fallbackSheet(page);
}

export function sheetLabel(page: CatalogPage): string {
  return `${page.name} · ${page.lab}`;
}

export const sheetText = (value: string, size = 10): string =>
  `<text font-size="${size}" fill="#4a3f34" font-family="'LXGW WenKai Screen','Kaiti SC',serif">${escapeXml(value)}</text>`;

export const watermark = (page: CatalogPage): string => escapeXml(`${page.bookLabel} / ${page.unit}`);
