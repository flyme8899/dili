import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CatalogPage } from '@/data/catalog';
import { SheetArt } from '@/sheets/SheetArt';
import { IconClose } from '@/components/shell/Icons';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;

const clampZoom = (value: number): number => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value));

interface Point {
  x: number;
  y: number;
}

export function MapZoomLightbox({
  open,
  onClose,
  page,
  title,
  content,
}: {
  open: boolean;
  onClose: () => void;
  page: CatalogPage;
  /** 可传入实验页自己的高精 SVG/Canvas；不传时放大书页插图。 */
  content?: ReactNode;
  title?: string;
}) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(1);
  const offsetRef = useRef<Point>({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const commitZoom = (next: number) => {
    const value = clampZoom(next);
    zoomRef.current = value;
    setZoom(value);
  };

  const commitOffset = (next: Point) => {
    offsetRef.current = next;
    setOffset(next);
  };

  const zoomAt = (next: number, clientX?: number, clientY?: number) => {
    const value = clampZoom(next);
    if (clientX !== undefined && clientY !== undefined && stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      const cx = clientX - (rect.left + rect.width / 2);
      const cy = clientY - (rect.top + rect.height / 2);
      const ratio = value / zoomRef.current;
      const current = offsetRef.current;
      commitOffset({
        x: cx - (cx - current.x) * ratio,
        y: cy - (cy - current.y) * ratio,
      });
    }
    commitZoom(value);
  };

  const reset = () => {
    commitZoom(1);
    commitOffset({ x: 0, y: 0 });
    pointersRef.current.clear();
    dragRef.current = null;
    pinchRef.current = null;
  };

  useEffect(() => {
    if (!open) return undefined;
    reset();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        zoomAt(zoomRef.current + 0.2);
      } else if (event.key === '-') {
        event.preventDefault();
        zoomAt(zoomRef.current - 0.2);
      } else if (event.key === '0') {
        event.preventDefault();
        commitZoom(1);
        commitOffset({ x: 0, y: 0 });
      } else if (event.key === '1') {
        event.preventDefault();
        commitZoom(1);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // 只随 open 重置；onClose 通过 ref 读取，避免父级重渲染时把缩放状态重置。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const stage = stageRef.current;
    if (!stage) return undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomAt(zoomRef.current - event.deltaY * 0.0015, event.clientX, event.clientY);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
    // zoomAt 内部只读取 ref，不依赖渲染期状态。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const pointerDistance = (): number => {
    const [first, second] = [...pointersRef.current.values()];
    return first && second ? Math.hypot(second.x - first.x, second.y - first.y) : 0;
  };

  return (
    <div className="mz" role="dialog" aria-modal="true" aria-label="放大看图">
      <div className="mz-dim" onPointerDown={() => onCloseRef.current()} />
      <div className="mz-bar">
        <div>
          <span>放大看图 / ZOOM</span>
          <b>{title ?? page.lab}</b>
        </div>
        <button type="button" onClick={() => onCloseRef.current()} aria-label="放回书页">
          <IconClose />
          <span>放回书页 (Esc)</span>
        </button>
      </div>
      <div
        className="mz-stage"
        ref={stageRef}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (pointersRef.current.size === 1) {
            dragRef.current = {
              x: event.clientX,
              y: event.clientY,
              ox: offsetRef.current.x,
              oy: offsetRef.current.y,
            };
            pinchRef.current = null;
          } else if (pointersRef.current.size === 2) {
            dragRef.current = null;
            pinchRef.current = {
              distance: Math.max(1, pointerDistance()),
              zoom: zoomRef.current,
            };
          }
        }}
        onPointerMove={(event) => {
          if (!pointersRef.current.has(event.pointerId)) return;
          pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (pointersRef.current.size >= 2 && pinchRef.current) {
            const distance = pointerDistance();
            zoomAt(pinchRef.current.zoom * (distance / pinchRef.current.distance));
            return;
          }
          if (!dragRef.current) return;
          commitOffset({
            x: dragRef.current.ox + (event.clientX - dragRef.current.x),
            y: dragRef.current.oy + (event.clientY - dragRef.current.y),
          });
        }}
        onPointerUp={(event) => {
          pointersRef.current.delete(event.pointerId);
          if (pointersRef.current.size < 2) pinchRef.current = null;
          if (pointersRef.current.size === 0) dragRef.current = null;
        }}
        onPointerCancel={(event) => {
          pointersRef.current.delete(event.pointerId);
          if (pointersRef.current.size < 2) pinchRef.current = null;
          dragRef.current = null;
        }}
      >
        <div
          className={content ? 'mz-paper is-custom' : 'mz-paper'}
          style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}
        >
          {content ?? <SheetArt page={page} />}
        </div>
      </div>
      <div className="mz-dock">
        <button type="button" onClick={() => zoomAt(zoomRef.current - 0.2)} aria-label="缩小">
          −
        </button>
        <button type="button" onClick={() => commitZoom(1)} title="缩放到 100%">
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" onClick={() => zoomAt(zoomRef.current + 0.2)} aria-label="放大">
          ＋
        </button>
        <button type="button" onClick={reset} title="看整幅 (0)">
          看整幅 (0)
        </button>
      </div>
    </div>
  );
}
