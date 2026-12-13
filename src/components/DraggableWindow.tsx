import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, GripHorizontal, X } from 'lucide-react';

interface DraggableWindowProps {
  title: string;
  icon?: React.ReactNode;
  headerRight?: React.ReactNode;
  initialX: number;
  initialY: number;
  anchorRight?: number;
  width: number;
  maxHeight?: string;
  collapsible?: boolean;
  onClose?: () => void;
  zIndex?: number;
  onFocus?: () => void;
  className?: string;
  children: React.ReactNode;
}

export const DraggableWindow: React.FC<DraggableWindowProps> = ({
  title,
  icon,
  headerRight,
  initialX,
  initialY,
  anchorRight,
  width,
  maxHeight = 'calc(100vh - 82px)',
  collapsible = true,
  onClose,
  zIndex = 25,
  onFocus,
  className = '',
  children,
}) => {
  const [pos, setPos] = useState({
    x:
      anchorRight !== undefined && typeof window !== 'undefined'
        ? Math.max(8, window.innerWidth - width - anchorRight)
        : initialX,
    y: initialY,
  });
  const [collapsed, setCollapsed] = useState(false);
  const hasDraggedRef = useRef(false);
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  // Keep inside viewport & maintain right-docking until user drags manually
  useEffect(() => {
    const clamp = () => {
      setPos((p) => ({
        x:
          anchorRight !== undefined && !hasDraggedRef.current
            ? Math.max(8, window.innerWidth - width - anchorRight)
            : Math.max(8, Math.min(window.innerWidth - Math.min(width, 220), p.x)),
        y: Math.max(62, Math.min(window.innerHeight - 48, p.y)),
      }));
    };
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, [width, anchorRight]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const dx = e.clientX - draggingRef.current.startX;
      const dy = e.clientY - draggingRef.current.startY;
      setPos({
        x: Math.max(8, Math.min(window.innerWidth - 180, draggingRef.current.origX + dx)),
        y: Math.max(62, Math.min(window.innerHeight - 46, draggingRef.current.origY + dy)),
      });
    };
    const onUp = () => {
      draggingRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  return (
    <div
      className={`kave-window ${className} ${collapsed ? 'is-collapsed' : ''}`}
      style={{
        left: pos.x,
        top: pos.y,
        width,
        maxHeight: collapsed ? 'auto' : maxHeight,
        zIndex,
      }}
      onMouseDown={() => onFocus?.()}
    >
      <div
        className="kave-window-header"
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          onFocus?.();
          hasDraggedRef.current = true;
          draggingRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: pos.x,
            origY: pos.y,
          };
        }}
        title="Drag to move panel anywhere"
      >
        <div className="kave-window-title">
          <GripHorizontal size={13} className="grip-ico" />
          {icon}
          <span>{title}</span>
        </div>
        <div className="kave-window-actions">
          {headerRight}
          {collapsible && (
            <button
              type="button"
              className="win-ctl-btn"
              onClick={() => setCollapsed((c) => !c)}
              title={collapsed ? 'Expand' : 'Collapse'}
            >
              {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
            </button>
          )}
          {onClose && (
            <button type="button" className="win-ctl-btn" onClick={onClose} title="Close">
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {!collapsed && <div className="kave-window-body">{children}</div>}
    </div>
  );
};
