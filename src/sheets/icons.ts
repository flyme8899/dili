import { ensureSheets, sheetIconMarkup, sheetIconNames } from './registry';

export { ensureSheets, sheetIconNames };

/** 原站 g1–g8 分组的 24×24 线性图标；未加载时返回空串。 */
export function sheetIcon(name: string): string {
  return sheetIconMarkup(name) ?? '';
}

/** 包成可直接插入的 24×24 SVG。 */
export function renderSheetIcon(name: string, size = 24): string {
  const body = sheetIcon(name);
  if (!body) return '';
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
