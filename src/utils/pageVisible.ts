/** 当前标签页是否可见。隐藏时动画循环应停住，避免后台继续 setState / 画帧。 */
export function isPageVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}
