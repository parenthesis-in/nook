import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

export interface PopoverProps {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
  /** preferred horizontal alignment relative to the anchor */
  align?: 'start' | 'end' | 'center';
  /** fixed width in px; if omitted the content defines it */
  width?: number;
  /** vertical placement: below (default) or above the anchor */
  side?: 'bottom' | 'top';
  className?: string;
  offset?: number;
}

export function Popover({ open, anchorRef, onClose, children, align = 'end', width, side = 'bottom', className, offset = 10 }: PopoverProps) {
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const update = () => {
      const anchor = anchorRef.current;
      const pop = popRef.current;
      if (!anchor || !pop) return;
      const rect = anchor.getBoundingClientRect();
      const popRect = pop.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = rect.left;
      if (align === 'end') left = rect.right - popRect.width;
      else if (align === 'center') left = rect.left + rect.width / 2 - popRect.width / 2;
      left = Math.max(8, Math.min(vw - popRect.width - 8, left));
      let top = side === 'bottom' ? rect.bottom + offset : rect.top - popRect.height - offset;
      if (side === 'bottom' && top + popRect.height > vh - 8) {
        const above = rect.top - popRect.height - offset;
        if (above >= 8) top = above;
        else top = Math.max(8, vh - popRect.height - 8);
      }
      if (side === 'top' && top < 8) top = Math.min(vh - popRect.height - 8, rect.bottom + offset);
      setPos({ top, left });
    };
    update();
    const raf = requestAnimationFrame(update);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, align, side, offset, width, anchorRef]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (popRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;
  return createPortal(
    <div
      ref={popRef}
      className={`popover glass-strong ${className ?? ''}`}
      style={{
        position: 'fixed',
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        width: width ? `${width}px` : undefined,
        visibility: pos ? 'visible' : 'hidden',
        zIndex: 120,
      }}
      role="dialog"
    >
      {children}
    </div>,
    document.body,
  );
}

/** Positioned context menu anchored to a point (e.g. right-click or a menu button). */
export function AnchoredMenu({
  open,
  x,
  y,
  onClose,
  children,
  className,
  width,
}: {
  open: boolean;
  x: number;
  y: number;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    if (!open) return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = x;
    let top = y;
    if (left + rect.width > vw - 8) left = Math.max(8, vw - rect.width - 8);
    if (top + rect.height > vh - 8) top = Math.max(8, y - rect.height);
    setPos({ left, top });
  }, [open, x, y, children]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (ref.current?.contains(event.target as Node)) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div
      ref={ref}
      className={`popover glass-strong ${className ?? ''}`}
      style={{ position: 'fixed', left: pos.left, top: pos.top, zIndex: 140, width: width ? `${width}px` : undefined }}
      role="menu"
    >
      {children}
    </div>,
    document.body,
  );
}
