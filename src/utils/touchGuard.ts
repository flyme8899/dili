const MAX_PALM_CONTACT = 64;

/**
 * 触控一体机防误触：拦截面积过大的手掌接触与第三根及以上手指，
 * 只放行真实手指的旋转/平移/捏合手势。
 */
export function installTouchGuard(element: HTMLElement): () => void {
  let primaryId: number | null = null;

  const onStart = (event: TouchEvent) => {
    for (const touch of Array.from(event.changedTouches)) {
      const radiusX = touch.radiusX ?? 0;
      const radiusY = touch.radiusY ?? 0;
      const contact = Math.max(radiusX, radiusY) * 2;
      if (contact > MAX_PALM_CONTACT) {
        event.preventDefault();
        return;
      }
      if (primaryId === null) primaryId = touch.identifier;
    }
    if (event.touches.length > 2) {
      event.preventDefault();
    }
  };

  const onEnd = (event: TouchEvent) => {
    if (primaryId !== null && Array.from(event.changedTouches).some((touch) => touch.identifier === primaryId)) {
      primaryId = null;
    }
  };

  element.addEventListener('touchstart', onStart, { passive: false });
  element.addEventListener('touchend', onEnd, { passive: true });
  element.addEventListener('touchcancel', onEnd, { passive: true });
  return () => {
    element.removeEventListener('touchstart', onStart);
    element.removeEventListener('touchend', onEnd);
    element.removeEventListener('touchcancel', onEnd);
  };
}
