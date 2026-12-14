import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignmentGuide,
  ClearanceMeasurement,
  ClearanceTier,
  FurnitureItem,
  MeasureMark,
  Opening,
  OverheadLabel,
  RoomState,
  SnapIncrement,
  ToolMode,
  Wall,
} from '../types/room';
import {
  distance,
  extractRoomPolygons,
  formatFeetInches,
  formatShortInches,
  getFurnitureCorners,
  getOpeningWorld,
  getWallVectors,
  pointInPolygon,
  pointToSegmentDistance,
  roundClean,
  snapItemPosition,
  snapValue,
  Vec2,
} from '../engine/geometry';
import { AnalysisResult } from '../engine/analyzer';
import { computeSurround51Plan } from '../engine/surround51';
import { Maximize2, Ruler, Trash2, ZoomIn, ZoomOut } from 'lucide-react';

interface Canvas2DProps {
  room: RoomState;
  analysis: AnalysisResult;
  tool: ToolMode;
  snap: SnapIncrement;
  smartAlign: boolean;
  selectedId: string | null;
  selectedKind: 'furniture' | 'wall' | 'opening' | 'label' | null;
  pendingOpeningConfig: {
    type: 'door' | 'window';
    width: number;
    height: number;
    sillHeight: number;
  };
  defaultWallHeight: number;
  safeInsets?: { left: number; right: number; top: number; bottom: number };
  onSelect: (id: string | null, kind: 'furniture' | 'wall' | 'opening' | 'label' | null) => void;
  onUpdateFurniture: (id: string, patch: Partial<FurnitureItem>) => void;
  onUpdateWall: (id: string, patch: Partial<Wall>) => void;
  onUpdateOpening: (id: string, patch: Partial<Opening>) => void;
  onAddWall: (x1: number, y1: number, x2: number, y2: number, height: number) => void;
  onAddOpening: (wallId: string, offset: number, type: 'door' | 'window') => void;
  onAddLabel: (x: number, y: number) => void;
  onUpdateLabel: (id: string, patch: Partial<OverheadLabel>) => void;
  onAddMeasurement: (m: MeasureMark) => void;
  onDeleteMeasurement: (id: string) => void;
  onClearMeasurements: () => void;
  onFinishTool: () => void;
  onDragStateChange?: (active: { id: string; kind: 'furniture' | 'wall' | 'opening' | 'label' } | null) => void;
  focusGroupKey?: string | null;
}

const TIER_COLORS: Record<ClearanceTier, { stroke: string; fill: string; text: string }> = {
  cramped: { stroke: '#dc2626', fill: '#fef2f2', text: '#991b1b' },
  minimal: { stroke: '#d97706', fill: '#fffbeb', text: '#92400e' },
  standard: { stroke: '#2563eb', fill: '#eff6ff', text: '#1e40af' },
  generous: { stroke: '#16a34a', fill: '#f0fdf4', text: '#166534' },
};

type DragState =
  | { type: 'none' }
  | { type: 'pan'; startClient: Vec2; startOffset: Vec2 }
  | { type: 'furniture'; id: string; grabOffset: Vec2 }
  | {
      type: 'resize_item';
      id: string;
      handle: 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';
      startWorld: Vec2;
      startX: number;
      startY: number;
      startW: number;
      startD: number;
      rotation: number;
    }
  | { type: 'label'; id: string; grabOffset: Vec2 }
  | { type: 'rotate'; id: string }
  | { type: 'wall_endpoint'; wallId: string; end: 'start' | 'end' }
  | { type: 'opening'; id: string; wallId: string };

export const Canvas2D: React.FC<Canvas2DProps> = ({
  room,
  analysis,
  tool,
  snap,
  smartAlign,
  selectedId,
  selectedKind,
  pendingOpeningConfig,
  defaultWallHeight,
  safeInsets = { left: 16, right: 16, top: 64, bottom: 24 },
  onSelect,
  onUpdateFurniture,
  onUpdateWall,
  onUpdateOpening,
  onAddWall,
  onAddOpening,
  onAddLabel,
  onUpdateLabel,
  onAddMeasurement,
  onDeleteMeasurement,
  onClearMeasurements,
  onFinishTool,
  onDragStateChange,
  focusGroupKey = null,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 700, height: 600 });
  const [scale, setScale] = useState(3.2);
  const [pan, setPan] = useState({ x: 180, y: 80 });
  const [drag, setDrag] = useState<DragState>({ type: 'none' });
  const [guides, setGuides] = useState<AlignmentGuide[]>([]);
  const [cursorWorld, setCursorWorld] = useState<Vec2 | null>(null);
  const [wallDraftStart, setWallDraftStart] = useState<Vec2 | null>(null);
  const [measureDraftStart, setMeasureDraftStart] = useState<Vec2 | null>(null);
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [altPressed, setAltPressed] = useState(false);
  const [shiftPressed, setShiftPressed] = useState(false);

  const fitToRoom = useCallback(() => {
    const pts: Vec2[] = [];
    for (const w of room.walls) {
      pts.push({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
    }
    for (const f of room.furniture) {
      pts.push(...getFurnitureCorners(f));
    }
    const centerX = safeInsets.left + (size.width - safeInsets.left - safeInsets.right) / 2;
    const centerY = safeInsets.top + (size.height - safeInsets.top - safeInsets.bottom) / 2;
    if (pts.length === 0) {
      setScale(3.2);
      setPan({ x: centerX - 190, y: centerY - 220 });
      return;
    }
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    const roomW = Math.max(48, maxX - minX);
    const roomH = Math.max(48, maxY - minY);
    const padX = 56;
    const padY = 56;
    const availW = Math.max(180, size.width - safeInsets.left - safeInsets.right - padX * 2);
    const availH = Math.max(180, size.height - safeInsets.top - safeInsets.bottom - padY * 2);
    const nextScale = Math.max(1.0, Math.min(6.2, Math.min(availW / roomW, availH / roomH)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setScale(nextScale);
    setPan({
      x: centerX - cx * nextScale,
      y: centerY - cy * nextScale,
    });
  }, [
    room.walls,
    room.furniture,
    size.width,
    size.height,
    safeInsets.left,
    safeInsets.right,
    safeInsets.top,
    safeInsets.bottom,
  ]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const lastFocusRef = useRef<string>('');
  useEffect(() => {
    const key = `${room.name}::${focusGroupKey || 'all'}`;
    if (size.width > 100 && lastFocusRef.current !== key) {
      lastFocusRef.current = key;
      fitToRoom();
    }
  }, [room.name, focusGroupKey, size.width, fitToRoom]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltPressed(true);
      if (e.key === 'Shift') setShiftPressed(true);
      if (e.key === 'Escape') {
        if (wallDraftStart) setWallDraftStart(null);
        else if (measureDraftStart) setMeasureDraftStart(null);
        else if (tool !== 'select') onFinishTool();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltPressed(false);
      if (e.key === 'Shift') setShiftPressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [wallDraftStart, measureDraftStart, tool, onFinishTool]);

  useEffect(() => {
    if (tool !== 'draw_wall') setWallDraftStart(null);
    if (tool !== 'measure') setMeasureDraftStart(null);
  }, [tool]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): Vec2 => {
      const rect = containerRef.current?.getBoundingClientRect();
      const sx = clientX - (rect?.left ?? 0);
      const sy = clientY - (rect?.top ?? 0);
      return {
        x: (sx - pan.x) / scale,
        y: (sy - pan.y) / scale,
      };
    },
    [pan, scale]
  );

  const snapArchitecturalPoint = useCallback(
    (raw: Vec2, anchorStart?: Vec2 | null): Vec2 => {
      // Snap to wall endpoints
      for (const w of room.walls) {
        if (distance(raw, { x: w.x1, y: w.y1 }) < 5) return { x: w.x1, y: w.y1 };
        if (distance(raw, { x: w.x2, y: w.y2 }) < 5) return { x: w.x2, y: w.y2 };
      }
      // In measure tool, also snap to furniture corners within 4"
      if (tool === 'measure') {
        for (const f of room.furniture) {
          for (const c of getFurnitureCorners(f)) {
            if (distance(raw, c) < 4) return { x: roundClean(c.x, 2), y: roundClean(c.y, 2) };
          }
        }
      }

      const effSnap: SnapIncrement = altPressed ? 0 : snap;
      let pt = { x: snapValue(raw.x, effSnap), y: snapValue(raw.y, effSnap) };

      if (anchorStart && !altPressed) {
        const dx = pt.x - anchorStart.x;
        const dy = pt.y - anchorStart.y;
        const len = Math.hypot(dx, dy);
        if (len > 4) {
          const angle = Math.atan2(dy, dx);
          const deg = (angle * 180) / Math.PI;
          const nearest15 = Math.round(deg / 15) * 15;
          if (Math.abs(deg - nearest15) < 5) {
            const rad = (nearest15 * Math.PI) / 180;
            const snappedLen = snapValue(len, effSnap);
            pt = {
              x: roundClean(anchorStart.x + Math.cos(rad) * snappedLen, 1),
              y: roundClean(anchorStart.y + Math.sin(rad) * snappedLen, 1),
            };
          }
        }
      }
      return pt;
    },
    [room.walls, room.furniture, tool, snap, altPressed]
  );

  const openingPreview = useMemo(() => {
    if ((tool !== 'add_door' && tool !== 'add_window') || !cursorWorld) return null;
    let bestWall: Wall | null = null;
    let bestDist = 14;
    let bestOffset = 0;

    for (const w of room.walls) {
      const { dist, closest } = pointToSegmentDistance(
        cursorWorld,
        { x: w.x1, y: w.y1 },
        { x: w.x2, y: w.y2 }
      );
      if (dist < bestDist) {
        bestDist = dist;
        bestWall = w;
        const { len, ux, uy } = getWallVectors(w);
        const rawOff = (closest.x - w.x1) * ux + (closest.y - w.y1) * uy;
        const half = pendingOpeningConfig.width / 2 + 2;
        if (len >= pendingOpeningConfig.width + 4) {
          bestOffset = Math.max(
            half,
            Math.min(len - half, snapValue(rawOff, altPressed ? 0 : (Math.max(1, snap) as SnapIncrement)))
          );
        }
      }
    }
    if (!bestWall) return null;
    const { len, ux, uy, nx, ny } = getWallVectors(bestWall);
    if (len < pendingOpeningConfig.width + 4) return null;
    return {
      wall: bestWall,
      offset: bestOffset,
      cx: bestWall.x1 + ux * bestOffset,
      cy: bestWall.y1 + uy * bestOffset,
      ux,
      uy,
      nx,
      ny,
    };
  }, [tool, cursorWorld, room.walls, pendingOpeningConfig.width, altPressed, snap]);

  const activePointersRef = useRef<Map<number, Vec2>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    midScreen: Vec2;
    startScale: number;
    startPan: Vec2;
  } | null>(null);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    const sx = e.clientX - (rect?.left ?? 0);
    const sy = e.clientY - (rect?.top ?? 0);
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextScale = Math.max(1.0, Math.min(10, scale * factor));
    const wx = (sx - pan.x) / scale;
    const wy = (sy - pan.y) / scale;
    setScale(nextScale);
    setPan({
      x: sx - wx * nextScale,
      y: sy - wy * nextScale,
    });
  };

  const handleBackgroundPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch-to-zoom & pan gesture on touch devices
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const rect = containerRef.current?.getBoundingClientRect();
      const midScreen = {
        x: (pts[0].x + pts[1].x) / 2 - (rect?.left ?? 0),
        y: (pts[0].y + pts[1].y) / 2 - (rect?.top ?? 0),
      };
      pinchStartRef.current = {
        dist: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
        midScreen,
        startScale: scale,
        startPan: pan,
      };
      setDrag({ type: 'none' });
      return;
    }

    const world = screenToWorld(e.clientX, e.clientY);

    if (e.button === 1 || e.button === 2) {
      setDrag({ type: 'pan', startClient: { x: e.clientX, y: e.clientY }, startOffset: pan });
      return;
    }

    if (tool === 'add_text') {
      const snapped = snapArchitecturalPoint(world, null);
      onAddLabel(snapped.x, snapped.y);
      onFinishTool();
      return;
    }

    if (tool === 'measure') {
      const snapped = snapArchitecturalPoint(world, measureDraftStart);
      if (!measureDraftStart) {
        setMeasureDraftStart(snapped);
      } else {
        if (distance(measureDraftStart, snapped) >= 1) {
          onAddMeasurement({
            id: `meas-${Math.random().toString(36).slice(2, 8)}`,
            x1: measureDraftStart.x,
            y1: measureDraftStart.y,
            x2: snapped.x,
            y2: snapped.y,
          });
        }
        setMeasureDraftStart(null);
      }
      return;
    }

    if (tool === 'draw_wall') {
      const snapped = snapArchitecturalPoint(world, wallDraftStart);
      if (!wallDraftStart) {
        setWallDraftStart(snapped);
      } else {
        if (distance(wallDraftStart, snapped) >= 6) {
          onAddWall(wallDraftStart.x, wallDraftStart.y, snapped.x, snapped.y, defaultWallHeight);
          const closedOnExisting = room.walls.some(
            (w) =>
              distance(snapped, { x: w.x1, y: w.y1 }) < 1 ||
              distance(snapped, { x: w.x2, y: w.y2 }) < 1
          );
          if (closedOnExisting) setWallDraftStart(null);
          else setWallDraftStart(snapped);
        }
      }
      return;
    }

    if ((tool === 'add_door' || tool !== 'select') && (tool === 'add_door' || tool === 'add_window')) {
      if (openingPreview) {
        onAddOpening(openingPreview.wall.id, openingPreview.offset, tool === 'add_door' ? 'door' : 'window');
      }
      return;
    }

    if (tool === 'select') {
      onSelect(null, null);
      setDrag({ type: 'pan', startClient: { x: e.clientX, y: e.clientY }, startOffset: pan });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const rect = containerRef.current?.getBoundingClientRect();
      const midScreen = {
        x: (pts[0].x + pts[1].x) / 2 - (rect?.left ?? 0),
        y: (pts[0].y + pts[1].y) / 2 - (rect?.top ?? 0),
      };
      const p0 = pinchStartRef.current;
      const nextScale = Math.max(1.0, Math.min(10, p0.startScale * (dist / p0.dist)));
      const worldMid = {
        x: (p0.midScreen.x - p0.startPan.x) / p0.startScale,
        y: (p0.midScreen.y - p0.startPan.y) / p0.startScale,
      };
      setScale(nextScale);
      setPan({
        x: midScreen.x - worldMid.x * nextScale,
        y: midScreen.y - worldMid.y * nextScale,
      });
      return;
    }

    const world = screenToWorld(e.clientX, e.clientY);
    setCursorWorld(world);

    if (drag.type === 'pan') {
      setPan({
        x: drag.startOffset.x + (e.clientX - drag.startClient.x),
        y: drag.startOffset.y + (e.clientY - drag.startClient.y),
      });
      return;
    }

    if (drag.type === 'label') {
      const effSnap: SnapIncrement = altPressed ? 0 : snap;
      onUpdateLabel(drag.id, {
        x: snapValue(world.x - drag.grabOffset.x, effSnap),
        y: snapValue(world.y - drag.grabOffset.y, effSnap),
      });
      return;
    }

    if (drag.type === 'resize_item') {
      const dx = world.x - drag.startWorld.x;
      const dy = world.y - drag.startWorld.y;
      const rad = (drag.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      // Transform world delta into item-local axes
      const localDx = dx * cos + dy * sin;
      const localDy = -dx * sin + dy * cos;
      const effSnap: SnapIncrement = altPressed ? 0 : snap;

      let nextW = drag.startW;
      let nextD = drag.startD;
      let shiftLocalX = 0;
      let shiftLocalY = 0;

      if (drag.handle.includes('e')) {
        nextW = Math.max(12, snapValue(drag.startW + localDx, effSnap));
        shiftLocalX = (nextW - drag.startW) / 2;
      } else if (drag.handle.includes('w')) {
        nextW = Math.max(12, snapValue(drag.startW - localDx, effSnap));
        shiftLocalX = -(nextW - drag.startW) / 2;
      }

      if (drag.handle.includes('s')) {
        nextD = Math.max(12, snapValue(drag.startD + localDy, effSnap));
        shiftLocalY = (nextD - drag.startD) / 2;
      } else if (drag.handle.includes('n')) {
        nextD = Math.max(12, snapValue(drag.startD - localDy, effSnap));
        shiftLocalY = -(nextD - drag.startD) / 2;
      }

      const nextX = roundClean(drag.startX + shiftLocalX * cos - shiftLocalY * sin, 2);
      const nextY = roundClean(drag.startY + shiftLocalX * sin + shiftLocalY * cos, 2);
      onUpdateFurniture(drag.id, {
        width: roundClean(nextW, 2),
        depth: roundClean(nextD, 2),
        x: nextX,
        y: nextY,
      });
      return;
    }

    if (drag.type === 'furniture') {
      const item = room.furniture.find((f) => f.id === drag.id);
      if (!item) return;
      const rawX = world.x - drag.grabOffset.x;
      const rawY = world.y - drag.grabOffset.y;
      const effSnap: SnapIncrement = altPressed ? 0 : snap;
      const snapped = snapItemPosition(
        rawX,
        rawY,
        item,
        room,
        effSnap,
        smartAlign && !altPressed
      );
      setGuides(snapped.guides);
      onUpdateFurniture(item.id, { x: snapped.x, y: snapped.y });
      return;
    }

    if (drag.type === 'rotate') {
      const item = room.furniture.find((f) => f.id === drag.id);
      if (!item) return;
      const angleRad = Math.atan2(world.y - item.y, world.x - item.x);
      let deg = (angleRad * 180) / Math.PI - 90;
      deg = ((deg % 360) + 360) % 360;
      const step = shiftPressed ? 1 : 15;
      const snappedDeg = (Math.round(deg / step) * step) % 360;
      onUpdateFurniture(item.id, { rotation: snappedDeg });
      return;
    }

    if (drag.type === 'wall_endpoint') {
      const snapped = snapArchitecturalPoint(world, null);
      if (drag.end === 'start') onUpdateWall(drag.wallId, { x1: snapped.x, y1: snapped.y });
      else onUpdateWall(drag.wallId, { x2: snapped.x, y2: snapped.y });
      return;
    }

    if (drag.type === 'opening') {
      const wall = room.walls.find((w) => w.id === drag.wallId);
      const op = room.openings.find((o) => o.id === drag.id);
      if (!wall || !op) return;
      const { len, ux, uy } = getWallVectors(wall);
      const rawOff = (world.x - wall.x1) * ux + (world.y - wall.y1) * uy;
      const effSnap: SnapIncrement = altPressed ? 0 : snap;
      const half = op.width / 2 + 1;
      const clamped = Math.max(half, Math.min(Math.max(half, len - half), snapValue(rawOff, effSnap)));
      onUpdateOpening(op.id, { offset: clamped });
    }
  };

  const handlePointerUp = (e?: React.PointerEvent<SVGSVGElement>) => {
    if (e) {
      activePointersRef.current.delete(e.pointerId);
    } else {
      activePointersRef.current.clear();
    }
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    setDrag({ type: 'none' });
    setGuides([]);
  };

  const prevDragEntityRef = useRef<string | null>(null);
  useEffect(() => {
    if (!onDragStateChange) return;
    let active: { id: string; kind: 'furniture' | 'wall' | 'opening' | 'label' } | null = null;
    if (drag.type === 'furniture' || drag.type === 'resize_item' || drag.type === 'rotate') {
      active = { id: drag.id, kind: 'furniture' };
    } else if (drag.type === 'wall_endpoint') {
      active = { id: drag.wallId, kind: 'wall' };
    } else if (drag.type === 'opening') {
      active = { id: drag.id, kind: 'opening' };
    } else if (drag.type === 'label') {
      active = { id: drag.id, kind: 'label' };
    }
    const nextKey = active ? `${active.kind}:${active.id}` : null;
    if (nextKey !== prevDragEntityRef.current) {
      prevDragEntityRef.current = nextKey;
      onDragStateChange(active);
    }
  }, [drag, onDragStateChange]);

  const floorPolygons = useMemo(() => extractRoomPolygons(room.walls), [room.walls]);

  // Show live 5.1 surround placement overlay whenever a speaker is selected, hovered, or dragged
  const speakerOverlayActive = useMemo(() => {
    const checkId = drag.type === 'furniture' ? drag.id : selectedKind === 'furniture' ? selectedId : hoveredItemId;
    if (!checkId) return false;
    return room.furniture.some((f) => f.id === checkId && f.type === 'speaker');
  }, [drag, selectedId, selectedKind, hoveredItemId, room.furniture]);

  const surroundPlan = useMemo(
    () => (speakerOverlayActive ? computeSurround51Plan(room) : null),
    [speakerOverlayActive, room]
  );

  // ONLY show clearance lines & red error highlights when hovering over an object (or actively dragging it)!
  const activeHoverTargetId =
    drag.type === 'furniture' ? drag.id : hoveredItemId;

  const visibleClearances: ClearanceMeasurement[] = useMemo(() => {
    if (!activeHoverTargetId) return [];
    return analysis.clearancesByItem[activeHoverTargetId] ?? [];
  }, [activeHoverTargetId, analysis.clearancesByItem]);

  const majorGrid = 12;
  const subGridStep = snap === 6 ? 6 : snap === 3 ? 3 : snap === 1 ? 1 : 0;
  const showFineGrid =
    (subGridStep === 6 && scale >= 1.2) ||
    (subGridStep === 3 && scale >= 1.8) ||
    (subGridStep === 1 && scale >= 3.0) ||
    (snap > 0 && snap < 1 && scale >= 3.2);
  const finePatternId =
    subGridStep === 6
      ? 'arch-grid-6'
      : subGridStep === 3
      ? 'arch-grid-3'
      : 'arch-fine-grid';

  const gridBounds = useMemo(() => {
    const x0 = Math.floor((-pan.x / scale) / majorGrid) * majorGrid - majorGrid;
    const x1 = Math.ceil(((size.width - pan.x) / scale) / majorGrid) * majorGrid + majorGrid;
    const y0 = Math.floor((-pan.y / scale) / majorGrid) * majorGrid - majorGrid;
    const y1 = Math.ceil(((size.height - pan.y) / scale) / majorGrid) * majorGrid + majorGrid;
    return { x0, x1, y0, y1 };
  }, [pan, scale, size]);

  const draftEndPoint = useMemo(() => {
    if (tool !== 'draw_wall' || !wallDraftStart || !cursorWorld) return null;
    return snapArchitecturalPoint(cursorWorld, wallDraftStart);
  }, [tool, wallDraftStart, cursorWorld, snapArchitecturalPoint]);

  const measureDraftEnd = useMemo(() => {
    if (tool !== 'measure' || !measureDraftStart || !cursorWorld) return null;
    return snapArchitecturalPoint(cursorWorld, measureDraftStart);
  }, [tool, measureDraftStart, cursorWorld, snapArchitecturalPoint]);

  const measurements = room.measurements ?? [];

  return (
    <div
      ref={containerRef}
      className="canvas-2d-shell"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: '#eceee9',
      }}
    >
      {/* Light Architectural Legend (shown subtly when hovering) */}
      <div
        className="canvas-legend light"
        style={{
          top: safeInsets.top,
          left: safeInsets.left,
          maxWidth: `calc(100% - ${safeInsets.left + safeInsets.right + 125}px)`,
        }}
      >
        <span className="legend-item">
          <i style={{ background: '#dc2626' }} /> &lt;24&quot;
        </span>
        <span className="legend-item">
          <i style={{ background: '#d97706' }} /> 24–29&quot;
        </span>
        <span className="legend-item">
          <i style={{ background: '#2563eb' }} /> 30–35&quot;
        </span>
        <span className="legend-item">
          <i style={{ background: '#16a34a' }} /> 36&quot;+
        </span>
        <span className="legend-note">· Hover item for clearances</span>
      </div>

      {/* Top-right Zoom / Fit / Clear Measures */}
      <div
        className="canvas-zoom-controls light"
        style={{ top: safeInsets.top, right: safeInsets.right }}
      >
        {measurements.length > 0 && (
          <button
            type="button"
            title="Clear all measure markings"
            onClick={onClearMeasurements}
            style={{ width: 'auto', padding: '0 8px', gap: 4, fontSize: 11 }}
          >
            <Ruler size={13} /> Clear ({measurements.length})
          </button>
        )}
        <button type="button" title="Zoom In" onClick={() => setScale((s) => Math.min(10, s * 1.18))}>
          <ZoomIn size={15} />
        </button>
        <button type="button" title="Zoom Out" onClick={() => setScale((s) => Math.max(1, s * 0.85))}>
          <ZoomOut size={15} />
        </button>
        <button type="button" title="Fit Room to View" onClick={fitToRoom}>
          <Maximize2 size={15} />
        </button>
      </div>

      {/* Active Tool Banner */}
      {tool !== 'select' && (
        <div className="canvas-tool-banner">
          {tool === 'draw_wall' && (
            <>
              <span>
                {wallDraftStart
                  ? 'Click next corner to place wall (Esc or click endpoint to finish)'
                  : 'Click anywhere on the plan to start drawing a wall'}
              </span>
              {wallDraftStart && (
                <button
                  type="button"
                  onClick={() => {
                    setWallDraftStart(null);
                    onFinishTool();
                  }}
                >
                  Done
                </button>
              )}
            </>
          )}
          {tool === 'measure' && (
            <>
              <span>
                {measureDraftStart
                  ? 'Click second point to leave a measurement on the plan'
                  : 'Measure Tool: Click start point (snaps to corners & walls)'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setMeasureDraftStart(null);
                  onFinishTool();
                }}
              >
                Done
              </button>
            </>
          )}
          {(tool === 'add_door' || tool === 'add_window') && (
            <>
              <span>
                Hover any wall and click to place a {tool === 'add_door' ? 'door' : 'window'} (
                {pendingOpeningConfig.width}&quot; wide)
              </span>
              <button type="button" onClick={onFinishTool}>
                Cancel
              </button>
            </>
          )}
          {tool === 'add_text' && (
            <>
              <span>Click anywhere on the plan to place a text label</span>
              <button type="button" onClick={onFinishTool}>
                Cancel
              </button>
            </>
          )}
        </div>
      )}

      {/* Bottom status chip */}
      <div className="canvas-status-chip light" style={{ left: safeInsets.left, bottom: 12 }}>
        <span>
          Snap: <strong>{altPressed ? 'Free (Alt)' : snap === 0 ? 'Free' : `${snap}"`}</strong>
        </span>
        {cursorWorld && (
          <span>
            X {roundClean(cursorWorld.x, 1)}&quot; · Y {roundClean(cursorWorld.y, 1)}&quot;
          </span>
        )}
        {analysis.roomAreaSqFt > 0 && (
          <span>Area: {roundClean(analysis.roomAreaSqFt, 1)} sq ft</span>
        )}
      </div>

      <svg
        width={size.width}
        height={size.height}
        style={{
          display: 'block',
          cursor:
            tool === 'draw_wall' || tool === 'measure'
              ? 'crosshair'
              : tool === 'add_text'
              ? 'text'
              : drag.type === 'pan'
              ? 'grabbing'
              : 'default',
          userSelect: 'none',
          touchAction: 'none',
        }}
        onWheel={handleWheel}
        onPointerDown={handleBackgroundPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={(e) => {
          handlePointerUp(e);
          setHoveredItemId(null);
        }}
        onDoubleClick={() => {
          if (tool === 'draw_wall' && wallDraftStart) setWallDraftStart(null);
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern id="arch-fine-grid" width={1} height={1} patternUnits="userSpaceOnUse">
            <path d="M 1 0 L 0 0 0 1" fill="none" stroke="rgba(15,23,42,0.045)" strokeWidth={0.18} />
          </pattern>
          <pattern id="arch-grid-3" width={3} height={3} patternUnits="userSpaceOnUse">
            <path d="M 3 0 L 0 0 0 3" fill="none" stroke="rgba(15,23,42,0.06)" strokeWidth={0.22} />
          </pattern>
          <pattern id="arch-grid-6" width={6} height={6} patternUnits="userSpaceOnUse">
            <path d="M 6 0 L 0 0 0 6" fill="none" stroke="rgba(15,23,42,0.075)" strokeWidth={0.26} />
          </pattern>
          <pattern id="rug-diamond" width={14} height={14} patternUnits="userSpaceOnUse">
            <rect width={14} height={14} fill="#f1efe9" />
            <path
              d="M 7 1 L 13 7 L 7 13 L 1 7 Z"
              fill="rgba(100,116,139,0.18)"
              stroke="#64748b"
              strokeWidth={0.55}
            />
          </pattern>
          <pattern id="bed-stripes" width={5} height={10} patternUnits="userSpaceOnUse">
            <rect width={5} height={10} fill="#ffffff" />
            <rect width={2.3} height={10} fill="rgba(100,116,139,0.32)" />
          </pattern>
        </defs>

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${scale})`}>
          {/* Architectural Drafting Grid */}
          <g className="grid-layer">
            {showFineGrid && (
              <rect
                x={gridBounds.x0}
                y={gridBounds.y0}
                width={gridBounds.x1 - gridBounds.x0}
                height={gridBounds.y1 - gridBounds.y0}
                fill={`url(#${finePatternId})`}
              />
            )}
            {Array.from(
              { length: Math.ceil((gridBounds.x1 - gridBounds.x0) / majorGrid) + 1 },
              (_, i) => {
                const gx = gridBounds.x0 + i * majorGrid;
                return (
                  <line
                    key={`gx-${gx}`}
                    x1={gx}
                    y1={gridBounds.y0}
                    x2={gx}
                    y2={gridBounds.y1}
                    stroke="rgba(15,23,42,0.065)"
                    strokeWidth={0.35}
                  />
                );
              }
            )}
            {Array.from(
              { length: Math.ceil((gridBounds.y1 - gridBounds.y0) / majorGrid) + 1 },
              (_, i) => {
                const gy = gridBounds.y0 + i * majorGrid;
                return (
                  <line
                    key={`gy-${gy}`}
                    x1={gridBounds.x0}
                    y1={gy}
                    x2={gridBounds.x1}
                    y2={gy}
                    stroke="rgba(15,23,42,0.065)"
                    strokeWidth={0.35}
                  />
                );
              }
            )}
          </g>

          {/* Bright Architectural Room Floor */}
          {floorPolygons.map((poly, idx) => (
            <polygon
              key={`floor-${idx}`}
              points={poly.map((p) => `${p.x},${p.y}`).join(' ')}
              fill={room.floorColor || '#fcfcfa'}
              stroke="none"
            />
          ))}

          {/* Scaled 2D Floorplan Reference Image Overlay (underneath walls so user can trace) */}
          {room.floorplanRef && room.floorplanRef.visible && room.floorplanRef.url && (
            <g
              transform={`translate(${room.floorplanRef.x}, ${room.floorplanRef.y}) rotate(${room.floorplanRef.rotation})`}
              style={{ pointerEvents: 'none' }}
            >
              <image
                href={room.floorplanRef.url}
                x={-room.floorplanRef.width / 2}
                y={-room.floorplanRef.depth / 2}
                width={room.floorplanRef.width}
                height={room.floorplanRef.depth}
                preserveAspectRatio="none"
                opacity={room.floorplanRef.opacity}
              />
            </g>
          )}

          {/* Custom Draggable & Resizable Floor Slabs (underneath walls & furniture) */}
          {room.furniture
            .filter((f) => f.type === 'floor_pad')
            .map((fp) => {
              const isSel = selectedKind === 'furniture' && selectedId === fp.id;
              const hw = fp.width / 2;
              const hd = fp.depth / 2;
              const fillColor =
                fp.color && fp.color !== '#ffffff'
                  ? fp.color
                  : fp.variant === 'tile'
                  ? '#eef2f6'
                  : '#f3e8d7';
              return (
                <g
                  key={fp.id}
                  transform={`translate(${fp.x}, ${fp.y}) rotate(${fp.rotation})`}
                  onPointerDown={(e) => {
                    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
                    if (activePointersRef.current.size >= 2) return;
                    if (tool !== 'select') return;
                    e.stopPropagation();
                    onSelect(fp.id, 'furniture');
                    const w = screenToWorld(e.clientX, e.clientY);
                    setDrag({
                      type: 'furniture',
                      id: fp.id,
                      grabOffset: { x: w.x - fp.x, y: w.y - fp.y },
                    });
                  }}
                  style={{ cursor: tool === 'select' ? 'grab' : 'inherit' }}
                >
                  <rect
                    x={-hw}
                    y={-hd}
                    width={fp.width}
                    height={fp.depth}
                    fill={fillColor}
                    fillOpacity={0.72}
                    stroke={isSel ? '#0a84ff' : '#94a3b8'}
                    strokeWidth={isSel ? 1.4 : 0.7}
                    strokeDasharray={isSel ? undefined : '3 2'}
                  />
                  <text
                    x={0}
                    y={0}
                    fill="#64748b"
                    fontSize={4}
                    fontWeight={600}
                    textAnchor="middle"
                    dominantBaseline="central"
                    style={{ pointerEvents: 'none' }}
                  >
                    Floor ({formatFeetInches(fp.width)} × {formatFeetInches(fp.depth)})
                  </text>
                </g>
              );
            })}

          {/* Smart alignment guides */}
          {guides.map((g, i) => (
            <line
              key={`guide-${i}`}
              x1={g.x1}
              y1={g.y1}
              x2={g.x2}
              y2={g.y2}
              stroke="#0a84ff"
              strokeWidth={0.5}
              strokeDasharray="2 1.5"
            />
          ))}

          {/* Architectural Walls (Sage-gray infill + crisp dark ink edge like Image 1!) */}
          {room.walls.map((wall) => {
            const { len, ux, uy, nx, ny } = getWallVectors(wall);
            const isSel = selectedKind === 'wall' && selectedId === wall.id;
            const midX = (wall.x1 + wall.x2) / 2;
            const midY = (wall.y1 + wall.y2) / 2;
            const testPt = { x: midX - nx * 10, y: midY - ny * 10 };
            const insideMinus = floorPolygons.some((p) => pointInPolygon(testPt, p));
            const outDir = insideMinus ? 1 : -1;
            const labelX = midX + nx * outDir * 9.5;
            const labelY = midY + ny * outDir * 9.5;
            let textAngle = (Math.atan2(uy, ux) * 180) / Math.PI;
            if (textAngle > 90 || textAngle < -90) textAngle += 180;

            return (
              <g
                key={wall.id}
                onPointerDown={(e) => {
                  if (tool !== 'select') return;
                  e.stopPropagation();
                  onSelect(wall.id, 'wall');
                }}
                style={{ cursor: tool === 'select' ? 'pointer' : 'inherit' }}
              >
                <line
                  x1={wall.x1}
                  y1={wall.y1}
                  x2={wall.x2}
                  y2={wall.y2}
                  stroke="transparent"
                  strokeWidth={10}
                  strokeLinecap="round"
                />
                {/* Crisp ink outline */}
                <line
                  x1={wall.x1}
                  y1={wall.y1}
                  x2={wall.x2}
                  y2={wall.y2}
                  stroke={isSel ? '#0a84ff' : '#334155'}
                  strokeWidth={wall.thickness + 0.9}
                  strokeLinecap="square"
                />
                {/* Architectural wall poché fill */}
                <line
                  x1={wall.x1}
                  y1={wall.y1}
                  x2={wall.x2}
                  y2={wall.y2}
                  stroke={isSel ? '#bfdbfe' : wall.color || '#bcc6bd'}
                  strokeWidth={Math.max(1.5, wall.thickness - 0.6)}
                  strokeLinecap="square"
                />
                {len >= 12 && (
                  <text
                    x={labelX}
                    y={labelY}
                    fill={isSel ? '#0a84ff' : '#475569'}
                    fontSize={3.6}
                    fontWeight={600}
                    fontFamily="-apple-system, Inter, sans-serif"
                    textAnchor="middle"
                    dominantBaseline="central"
                    transform={`rotate(${textAngle}, ${labelX}, ${labelY})`}
                    style={{ pointerEvents: 'none' }}
                  >
                    {formatFeetInches(len)}
                  </text>
                )}
              </g>
            );
          })}

          {/* Wall endpoint handles */}
          {selectedKind === 'wall' &&
            selectedId &&
            (() => {
              const w = room.walls.find((x) => x.id === selectedId);
              if (!w) return null;
              return (
                <g>
                  {(['start', 'end'] as const).map((end) => {
                    const px = end === 'start' ? w.x1 : w.x2;
                    const py = end === 'start' ? w.y1 : w.y2;
                    return (
                      <circle
                        key={end}
                        cx={px}
                        cy={py}
                        r={2.8}
                        fill="#0a84ff"
                        stroke="#ffffff"
                        strokeWidth={0.8}
                        style={{ cursor: 'move' }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDrag({ type: 'wall_endpoint', wallId: w.id, end });
                        }}
                      />
                    );
                  })}
                </g>
              );
            })()}

          {/* Openings (Doors & Windows) */}
          {room.openings.map((op) => {
            const wall = room.walls.find((w) => w.id === op.wallId);
            if (!wall) return null;
            const world = getOpeningWorld(wall, op);
            const isSel = selectedKind === 'opening' && selectedId === op.id;

            if (op.type === 'window') {
              return (
                <g
                  key={op.id}
                  onPointerDown={(e) => {
                    if (tool !== 'select') return;
                    e.stopPropagation();
                    onSelect(op.id, 'opening');
                    setDrag({ type: 'opening', id: op.id, wallId: wall.id });
                  }}
                  style={{ cursor: tool === 'select' ? 'grab' : 'inherit' }}
                >
                  <line
                    x1={world.pStart.x}
                    y1={world.pStart.y}
                    x2={world.pEnd.x}
                    y2={world.pEnd.y}
                    stroke="#fcfcfa"
                    strokeWidth={wall.thickness + 0.6}
                  />
                  <line
                    x1={world.pStart.x}
                    y1={world.pStart.y}
                    x2={world.pEnd.x}
                    y2={world.pEnd.y}
                    stroke={isSel ? '#0a84ff' : '#334155'}
                    strokeWidth={wall.thickness}
                  />
                  <line
                    x1={world.pStart.x}
                    y1={world.pStart.y}
                    x2={world.pEnd.x}
                    y2={world.pEnd.y}
                    stroke="#e0f2fe"
                    strokeWidth={wall.thickness - 1.4}
                  />
                  <line
                    x1={world.pStart.x}
                    y1={world.pStart.y}
                    x2={world.pEnd.x}
                    y2={world.pEnd.y}
                    stroke="#334155"
                    strokeWidth={0.55}
                  />
                </g>
              );
            }

            const r = op.width;
            const openEnd = {
              x: world.hinge.x + Math.cos(world.openAngle) * r,
              y: world.hinge.y + Math.sin(world.openAngle) * r,
            };
            let delta = world.openAngle - world.closedAngle;
            while (delta > Math.PI) delta -= Math.PI * 2;
            while (delta < -Math.PI) delta += Math.PI * 2;
            const sweepFlag = delta >= 0 ? 1 : 0;

            return (
              <g
                key={op.id}
                onPointerDown={(e) => {
                  if (tool !== 'select') return;
                  e.stopPropagation();
                  onSelect(op.id, 'opening');
                  setDrag({ type: 'opening', id: op.id, wallId: wall.id });
                }}
                style={{ cursor: tool === 'select' ? 'grab' : 'inherit' }}
              >
                <line
                  x1={world.pStart.x}
                  y1={world.pStart.y}
                  x2={world.pEnd.x}
                  y2={world.pEnd.y}
                  stroke="#fcfcfa"
                  strokeWidth={wall.thickness + 1.2}
                />
                <path
                  d={`M ${world.latch.x} ${world.latch.y} A ${r} ${r} 0 0 ${sweepFlag} ${openEnd.x} ${openEnd.y}`}
                  fill="none"
                  stroke={isSel ? '#0a84ff' : 'rgba(51,65,85,0.45)'}
                  strokeWidth={0.65}
                  strokeDasharray="2 1.6"
                />
                <line
                  x1={world.hinge.x}
                  y1={world.hinge.y}
                  x2={openEnd.x}
                  y2={openEnd.y}
                  stroke={isSel ? '#0a84ff' : '#1e293b'}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                />
              </g>
            );
          })}

          {openingPreview && (
            <g style={{ pointerEvents: 'none' }}>
              <line
                x1={openingPreview.cx - openingPreview.ux * (pendingOpeningConfig.width / 2)}
                y1={openingPreview.cy - openingPreview.uy * (pendingOpeningConfig.width / 2)}
                x2={openingPreview.cx + openingPreview.ux * (pendingOpeningConfig.width / 2)}
                y2={openingPreview.cy + openingPreview.uy * (pendingOpeningConfig.width / 2)}
                stroke={tool === 'add_window' ? '#0a84ff' : '#16a34a'}
                strokeWidth={5.5}
                strokeOpacity={0.85}
              />
            </g>
          )}

          {/* Furniture Items: Rugs bottom -> Floor items middle -> Elevated wall shelves top (floor_pad drawn below walls) */}
          {[...room.furniture]
            .filter((f) => f.type !== 'floor_pad')
            .sort((a, b) => {
              const rank = (x: FurnitureItem) =>
                x.type === 'rug' ? -1 : (x.elevation ?? 0);
              return rank(a) - rank(b);
            })
            .map((item) => {
              const isSel = selectedKind === 'furniture' && selectedId === item.id;
              const isHovered = activeHoverTargetId === item.id;
              const hasErr = analysis.errorItemIds.has(item.id);
              const hasWarn = !hasErr && analysis.warningItemIds.has(item.id);

              // ONLY show red/amber error borders on hover (or while dragging that object)!
              const showAlertStyle = isHovered && (hasErr || hasWarn);
              const borderColor = showAlertStyle
                ? hasErr
                  ? '#dc2626'
                  : '#d97706'
                : isSel
                ? '#0a84ff'
                : isHovered
                ? '#0284c7'
                : '#334155';

              return (
                <g
                  key={item.id}
                  transform={`translate(${item.x}, ${item.y}) rotate(${item.rotation})`}
                  onPointerEnter={() => setHoveredItemId(item.id)}
                  onPointerLeave={() =>
                    setHoveredItemId((cur) => (cur === item.id ? null : cur))
                  }
                  onPointerDown={(e) => {
                    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
                    if (activePointersRef.current.size >= 2) return;
                    if (tool !== 'select') return;
                    e.stopPropagation();
                    onSelect(item.id, 'furniture');
                    const w = screenToWorld(e.clientX, e.clientY);
                    setDrag({
                      type: 'furniture',
                      id: item.id,
                      grabOffset: { x: w.x - item.x, y: w.y - item.y },
                    });
                  }}
                  style={{ cursor: tool === 'select' ? 'grab' : 'inherit' }}
                >
                  <Furniture2DShape
                    item={item}
                    borderColor={borderColor}
                    isSelected={isSel}
                    isHovered={isHovered}
                    showError={showAlertStyle && hasErr}
                    showWarning={showAlertStyle && hasWarn}
                  />

                  {/* Rotation handle when selected */}
                  {isSel && (
                    <g>
                      <line
                        x1={0}
                        y1={item.depth / 2}
                        x2={0}
                        y2={item.depth / 2 + 10}
                        stroke="#0a84ff"
                        strokeWidth={0.75}
                      />
                      <circle
                        cx={0}
                        cy={item.depth / 2 + 10}
                        r={2.5}
                        fill="#0a84ff"
                        stroke="#ffffff"
                        strokeWidth={0.75}
                        style={{ cursor: 'crosshair' }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDrag({ type: 'rotate', id: item.id });
                        }}
                      />
                    </g>
                  )}
                </g>
              );
            })}

          {/* Corner & Edge Drag-Resize Handles on Top for Selected Floor Slab / Rug / Custom Block */}
          {selectedKind === 'furniture' &&
            selectedId &&
            (() => {
              const selItem = room.furniture.find((f) => f.id === selectedId);
              if (
                !selItem ||
                (selItem.type !== 'floor_pad' &&
                  selItem.type !== 'rug' &&
                  selItem.type !== 'custom_block')
              ) {
                return null;
              }
              const hw = selItem.width / 2;
              const hd = selItem.depth / 2;
              const handles: Array<{
                key: 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';
                hx: number;
                hy: number;
                cursor: string;
              }> = [
                { key: 'nw', hx: -hw, hy: -hd, cursor: 'nwse-resize' },
                { key: 'n', hx: 0, hy: -hd, cursor: 'ns-resize' },
                { key: 'ne', hx: hw, hy: -hd, cursor: 'nesw-resize' },
                { key: 'e', hx: hw, hy: 0, cursor: 'ew-resize' },
                { key: 'se', hx: hw, hy: hd, cursor: 'nwse-resize' },
                { key: 's', hx: 0, hy: hd, cursor: 'ns-resize' },
                { key: 'sw', hx: -hw, hy: hd, cursor: 'nesw-resize' },
                { key: 'w', hx: -hw, hy: 0, cursor: 'ew-resize' },
              ];
              return (
                <g transform={`translate(${selItem.x}, ${selItem.y}) rotate(${selItem.rotation})`}>
                  <rect
                    x={-hw}
                    y={-hd}
                    width={selItem.width}
                    height={selItem.depth}
                    fill="none"
                    stroke="#0a84ff"
                    strokeWidth={1.1}
                    strokeDasharray="3 2"
                    style={{ pointerEvents: 'none' }}
                  />
                  {handles.map((h) => (
                    <rect
                      key={h.key}
                      x={h.hx - 3.2}
                      y={h.hy - 3.2}
                      width={6.4}
                      height={6.4}
                      rx={1.5}
                      fill="#ffffff"
                      stroke="#0a84ff"
                      strokeWidth={1.2}
                      style={{ cursor: h.cursor }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const w = screenToWorld(e.clientX, e.clientY);
                        setDrag({
                          type: 'resize_item',
                          id: selItem.id,
                          handle: h.key,
                          startWorld: w,
                          startX: selItem.x,
                          startY: selItem.y,
                          startW: selItem.width,
                          startD: selItem.depth,
                          rotation: selItem.rotation,
                        });
                      }}
                    />
                  ))}
                </g>
              );
            })()}

          {/* Active Drag Snap Coordinate Pill */}
          {drag.type === 'furniture' &&
            (() => {
              const dragged = room.furniture.find((f) => f.id === drag.id);
              if (!dragged) return null;
              return (
                <g
                  transform={`translate(${dragged.x}, ${dragged.y - dragged.depth / 2 - 8})`}
                  style={{ pointerEvents: 'none' }}
                >
                  <rect x={-23} y={-4.6} width={46} height={9.2} rx={4.6} fill="#0f172a" />
                  <text
                    x={0}
                    y={0.2}
                    fill="#ffffff"
                    fontSize={3.6}
                    fontWeight={600}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    X {dragged.x}&quot; · Y {dragged.y}&quot;
                  </text>
                </g>
              );
            })()}

          {/* Hover-Only Live Clearance Lines & Pills */}
          {visibleClearances.map((c) => {
            const col = TIER_COLORS[c.tier];
            const mx = (c.x1 + c.x2) / 2;
            const my = (c.y1 + c.y2) / 2;
            const dx = c.x2 - c.x1;
            const dy = c.y2 - c.y1;
            const len = Math.hypot(dx, dy) || 1;
            const nx = (-dy / len) * 2.5;
            const ny = (dx / len) * 2.5;

            return (
              <g key={c.id} style={{ pointerEvents: 'none' }}>
                <line
                  x1={c.x1}
                  y1={c.y1}
                  x2={c.x2}
                  y2={c.y2}
                  stroke={col.stroke}
                  strokeWidth={0.85}
                  strokeDasharray="2.2 1.6"
                />
                <line x1={c.x1 - nx} y1={c.y1 - ny} x2={c.x1 + nx} y2={c.y1 + ny} stroke={col.stroke} strokeWidth={0.95} />
                <line x1={c.x2 - nx} y1={c.y2 - ny} x2={c.x2 + nx} y2={c.y2 + ny} stroke={col.stroke} strokeWidth={0.95} />
                <rect
                  x={mx - 8.5}
                  y={my - 4.2}
                  width={17}
                  height={8.4}
                  rx={4.2}
                  fill={col.fill}
                  stroke={col.stroke}
                  strokeWidth={0.75}
                />
                <text
                  x={mx}
                  y={my + 0.2}
                  fill={col.text}
                  fontSize={3.9}
                  fontWeight={700}
                  fontFamily="-apple-system, Inter, sans-serif"
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {c.label}
                </text>
              </g>
            );
          })}

          {/* Persistent User Measurement Markings */}
          {measurements.map((m) => {
            const dist = distance({ x: m.x1, y: m.y1 }, { x: m.x2, y: m.y2 });
            const mx = (m.x1 + m.x2) / 2;
            const my = (m.y1 + m.y2) / 2;
            const dx = m.x2 - m.x1;
            const dy = m.y2 - m.y1;
            const len = Math.hypot(dx, dy) || 1;
            const nx = (-dy / len) * 3;
            const ny = (dx / len) * 3;
            return (
              <g key={m.id}>
                <line
                  x1={m.x1}
                  y1={m.y1}
                  x2={m.x2}
                  y2={m.y2}
                  stroke="#0a84ff"
                  strokeWidth={0.95}
                />
                <line x1={m.x1 - nx} y1={m.y1 - ny} x2={m.x1 + nx} y2={m.y1 + ny} stroke="#0a84ff" strokeWidth={1.1} />
                <line x1={m.x2 - nx} y1={m.y2 - ny} x2={m.x2 + nx} y2={m.y2 + ny} stroke="#0a84ff" strokeWidth={1.1} />
                <circle cx={m.x1} cy={m.y1} r={1.6} fill="#0a84ff" />
                <circle cx={m.x2} cy={m.y2} r={1.6} fill="#0a84ff" />
                <g
                  transform={`translate(${mx}, ${my})`}
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onDeleteMeasurement(m.id);
                  }}
                >
                  <title>Click to remove measurement</title>
                  <rect
                    x={-18}
                    y={-4.6}
                    width={36}
                    height={9.2}
                    rx={4.6}
                    fill="#ffffff"
                    stroke="#0a84ff"
                    strokeWidth={0.75}
                  />
                  <text
                    x={0}
                    y={0.2}
                    fill="#0f172a"
                    fontSize={3.6}
                    fontWeight={700}
                    fontFamily="-apple-system, Inter, sans-serif"
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {formatFeetInches(dist)}
                  </text>
                </g>
              </g>
            );
          })}

          {/* Measure Tool Live Draft Line */}
          {tool === 'measure' && measureDraftStart && measureDraftEnd && (
            <g style={{ pointerEvents: 'none' }}>
              <line
                x1={measureDraftStart.x}
                y1={measureDraftStart.y}
                x2={measureDraftEnd.x}
                y2={measureDraftEnd.y}
                stroke="#0a84ff"
                strokeWidth={1.1}
                strokeDasharray="2.5 1.5"
              />
              <circle cx={measureDraftStart.x} cy={measureDraftStart.y} r={2} fill="#0a84ff" />
              <circle cx={measureDraftEnd.x} cy={measureDraftEnd.y} r={2} fill="#0a84ff" />
              <g
                transform={`translate(${(measureDraftStart.x + measureDraftEnd.x) / 2}, ${
                  (measureDraftStart.y + measureDraftEnd.y) / 2 - 7
                })`}
              >
                <rect x={-19} y={-4.8} width={38} height={9.6} rx={4.8} fill="#0a84ff" />
                <text
                  x={0}
                  y={0.2}
                  fill="#ffffff"
                  fontSize={3.8}
                  fontWeight={700}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {formatFeetInches(distance(measureDraftStart, measureDraftEnd))}
                </text>
              </g>
            </g>
          )}

          {/* Overhead Plan Text Labels */}
          {(room.labels ?? []).map((lbl) => {
            const isSel = selectedKind === 'label' && selectedId === lbl.id;
            const fs = Math.max(4, Math.min(18, lbl.fontSize || 7));
            const approxW = Math.max(20, lbl.text.length * fs * 0.62 + 8);
            const boxH = fs + 6;
            return (
              <g
                key={lbl.id}
                transform={`translate(${lbl.x}, ${lbl.y})`}
                onPointerDown={(e) => {
                  if (tool !== 'select') return;
                  e.stopPropagation();
                  onSelect(lbl.id, 'label');
                  const w = screenToWorld(e.clientX, e.clientY);
                  setDrag({
                    type: 'label',
                    id: lbl.id,
                    grabOffset: { x: w.x - lbl.x, y: w.y - lbl.y },
                  });
                }}
                style={{ cursor: tool === 'select' ? 'grab' : 'inherit' }}
              >
                <rect
                  x={-approxW / 2}
                  y={-boxH / 2}
                  width={approxW}
                  height={boxH}
                  rx={3}
                  fill={isSel ? 'rgba(10,132,255,0.12)' : 'rgba(255,255,255,0.82)'}
                  stroke={isSel ? '#0a84ff' : 'rgba(148,163,184,0.65)'}
                  strokeWidth={isSel ? 1.1 : 0.6}
                />
                <text
                  x={0}
                  y={0.4}
                  fill={lbl.color || '#0f172a'}
                  fontSize={fs}
                  fontWeight={700}
                  fontFamily="-apple-system, Inter, sans-serif"
                  textAnchor="middle"
                  dominantBaseline="central"
                  style={{ pointerEvents: 'none' }}
                >
                  {lbl.text}
                </text>
              </g>
            );
          })}

          {/* Interactive 5.1 Surround Sound Acoustic Guide Overlay */}
          {surroundPlan && (
            <g style={{ pointerEvents: 'none' }}>
              <circle
                cx={surroundPlan.listener.x}
                cy={surroundPlan.listener.y}
                r={surroundPlan.ringRadius}
                fill="none"
                stroke="#10b981"
                strokeWidth={0.6}
                strokeDasharray="3 2"
                strokeOpacity={0.55}
              />
              {/* Sweet spot listener marker */}
              <circle
                cx={surroundPlan.listener.x}
                cy={surroundPlan.listener.y}
                r={4.2}
                fill="#065f46"
                stroke="#34d399"
                strokeWidth={0.9}
              />
              <text
                x={surroundPlan.listener.x}
                y={surroundPlan.listener.y + 0.3}
                fill="#ffffff"
                fontSize={3.6}
                fontWeight={700}
                textAnchor="middle"
                dominantBaseline="central"
              >
                EAR
              </text>

              {surroundPlan.targets.map((tgt) => {
                const radFace = ((tgt.facingDeg + 90) * Math.PI) / 180;
                const matchedSpk = tgt.assignedSpeakerId
                  ? room.furniture.find((f) => f.id === tgt.assignedSpeakerId)
                  : null;
                const isThisSelected =
                  selectedKind === 'furniture' && selectedId && tgt.assignedSpeakerId === selectedId;
                const isClose = tgt.distanceError !== undefined && tgt.distanceError <= 6;

                return (
                  <g key={`s51-${tgt.role}`}>
                    {/* Acoustic sightline from sweet spot */}
                    <line
                      x1={surroundPlan.listener.x}
                      y1={surroundPlan.listener.y}
                      x2={tgt.x}
                      y2={tgt.y}
                      stroke="#10b981"
                      strokeWidth={0.55}
                      strokeDasharray="2 1.8"
                      strokeOpacity={0.65}
                    />
                    {/* Connecting placement guide from existing speaker to optimal coordinate */}
                    {matchedSpk && (
                      <>
                        <line
                          x1={matchedSpk.x}
                          y1={matchedSpk.y}
                          x2={tgt.x}
                          y2={tgt.y}
                          stroke={isClose ? '#16a34a' : isThisSelected ? '#0a84ff' : '#f59e0b'}
                          strokeWidth={isThisSelected ? 1.15 : 0.8}
                          strokeDasharray="2.2 1.4"
                        />
                        {tgt.distanceError !== undefined && tgt.distanceError > 2 && (
                          <text
                            x={(matchedSpk.x + tgt.x) / 2}
                            y={(matchedSpk.y + tgt.y) / 2 - 2.5}
                            fill={isThisSelected ? '#0a84ff' : '#b45309'}
                            fontSize={3.2}
                            fontWeight={700}
                            textAnchor="middle"
                          >
                            {Math.round(tgt.distanceError)}&quot; to {tgt.role}
                          </text>
                        )}
                      </>
                    )}
                    {/* Optimal target node */}
                    <circle
                      cx={tgt.x}
                      cy={tgt.y}
                      r={4.4}
                      fill={matchedSpk && isClose ? '#16a34a' : 'rgba(16, 185, 129, 0.2)'}
                      stroke="#10b981"
                      strokeWidth={0.9}
                    />
                    <line
                      x1={tgt.x}
                      y1={tgt.y}
                      x2={tgt.x + Math.cos(radFace) * 6.5}
                      y2={tgt.y + Math.sin(radFace) * 6.5}
                      stroke="#10b981"
                      strokeWidth={0.8}
                    />
                    <text
                      x={tgt.x}
                      y={tgt.y + 0.3}
                      fill={matchedSpk && isClose ? '#ffffff' : '#065f46'}
                      fontSize={3.2}
                      fontWeight={700}
                      textAnchor="middle"
                      dominantBaseline="central"
                    >
                      {tgt.role}
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          {/* Wall Drawing Draft Line */}
          {tool === 'draw_wall' && wallDraftStart && draftEndPoint && (
            <g style={{ pointerEvents: 'none' }}>
              <line
                x1={wallDraftStart.x}
                y1={wallDraftStart.y}
                x2={draftEndPoint.x}
                y2={draftEndPoint.y}
                stroke="#0a84ff"
                strokeWidth={5}
                strokeOpacity={0.65}
                strokeDasharray="3 2"
              />
              <circle cx={wallDraftStart.x} cy={wallDraftStart.y} r={2.8} fill="#0a84ff" />
              <circle cx={draftEndPoint.x} cy={draftEndPoint.y} r={2.8} fill="#38bdf8" />
              {distance(wallDraftStart, draftEndPoint) > 2 && (
                <g
                  transform={`translate(${(wallDraftStart.x + draftEndPoint.x) / 2}, ${
                    (wallDraftStart.y + draftEndPoint.y) / 2 - 8
                  })`}
                >
                  <rect x={-18} y={-4.5} width={36} height={9} rx={3} fill="#0f172a" />
                  <text
                    x={0}
                    y={0}
                    fill="#ffffff"
                    fontSize={3.8}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {formatFeetInches(distance(wallDraftStart, draftEndPoint))}
                  </text>
                </g>
              )}
            </g>
          )}
        </g>
      </svg>

      {measurements.length > 0 && (
        <div
          style={{
            position: 'absolute',
            bottom: 12,
            right: safeInsets.right,
            zIndex: 5,
          }}
        >
          <button
            type="button"
            className="canvas-clear-meas-btn"
            onClick={onClearMeasurements}
          >
            <Trash2 size={12} /> Clear {measurements.length} Measure{measurements.length > 1 ? 's' : ''}
          </button>
        </div>
      )}
    </div>
  );
};

const Furniture2DShape: React.FC<{
  item: FurnitureItem;
  borderColor: string;
  isSelected: boolean;
  isHovered: boolean;
  showError: boolean;
  showWarning: boolean;
}> = ({ item, borderColor, isSelected, isHovered, showError, showWarning }) => {
  const hw = item.width / 2;
  const hd = item.depth / 2;
  const isWallMounted =
    (item.elevation ?? 0) > 0 ||
    item.type === 'clothes_shelf' ||
    item.type === 'empty_wall_shelf' ||
    item.type === 'picture_frame' ||
    item.type === 'string_lights' ||
    item.type === 'curtains' ||
    item.type === 'floor_trim' ||
    item.type === 'tv';

  const fillBg = showError
    ? 'rgba(220, 38, 38, 0.12)'
    : isSelected
    ? 'rgba(10, 132, 255, 0.08)'
    : isWallMounted
    ? 'rgba(255, 255, 255, 0.72)'
    : '#ffffff';

  const strokeW = isSelected || isHovered || showError || showWarning ? 1.25 : 0.75;
  const patternId = `custom-img-${item.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  // Custom uploaded image pattern for sheets/rugs/surfaces in 2D too!
  const customImageDef = item.customImage ? (
    <defs>
      <pattern id={patternId} width={1} height={1} patternContentUnits="objectBoundingBox">
        <image
          href={item.customImage}
          width={1}
          height={1}
          preserveAspectRatio="xMidYMid slice"
        />
      </pattern>
    </defs>
  ) : null;

  // L-Shape Sectional Couch uses a custom architectural L polygon instead of a full bounding box
  if (
    item.type === 'couch' &&
    (item.variant === 'l_left' || item.variant === 'l_right')
  ) {
    const sofaD = Math.min(item.depth * 0.62, 36);
    const chaiseW = Math.min(item.width * 0.44, 34);
    const lPath =
      item.variant === 'l_left'
        ? `M ${-hw} ${-hd} L ${hw} ${-hd} L ${hw} ${-hd + sofaD} L ${-hw + chaiseW} ${
            -hd + sofaD
          } L ${-hw + chaiseW} ${hd} L ${-hw} ${hd} Z`
        : `M ${-hw} ${-hd} L ${hw} ${-hd} L ${hw} ${hd} L ${hw - chaiseW} ${hd} L ${
            hw - chaiseW
          } ${-hd + sofaD} L ${-hw} ${-hd + sofaD} Z`;

    return (
      <g>
        {customImageDef}
        <path
          d={lPath}
          fill={item.customImage ? `url(#${patternId})` : fillBg}
          stroke={borderColor}
          strokeWidth={strokeW}
          strokeLinejoin="round"
        />
        {/* Back cushion line */}
        <line
          x1={-hw + 2}
          y1={-hd + 5.5}
          x2={hw - 2}
          y2={-hd + 5.5}
          stroke="#64748b"
          strokeWidth={0.65}
        />
        {/* Throw pillows like Image 1 */}
        <rect
          x={-hw + 8}
          y={-hd + 7}
          width={9}
          height={9}
          rx={1.5}
          fill="#93c5fd"
          stroke="#334155"
          strokeWidth={0.5}
          transform={`rotate(14, ${-hw + 12.5}, ${-hd + 11.5})`}
        />
        <rect
          x={hw - 17}
          y={-hd + 7}
          width={9}
          height={9}
          rx={1.5}
          fill="#cbd5e1"
          stroke="#334155"
          strokeWidth={0.5}
          transform={`rotate(-12, ${hw - 12.5}, ${-hd + 11.5})`}
        />
      </g>
    );
  }

  return (
    <g>
      {customImageDef}

      {/* Main footprint */}
      {item.type === 'rug' ? (
        <rect
          x={-hw}
          y={-hd}
          width={item.width}
          height={item.depth}
          fill={item.customImage ? `url(#${patternId})` : 'url(#rug-diamond)'}
          stroke={borderColor}
          strokeWidth={strokeW}
        />
      ) : ((item.type === 'dining_table' ||
          item.type === 'coffee_table' ||
          item.type === 'side_table' ||
          item.type === 'laundry_bin') &&
          item.variant === 'round') ||
        item.type === 'ceiling_light' ||
        item.type === 'pendant_light' ||
        item.type === 'hanging_lantern' ||
        item.type === 'floor_lamp' ||
        item.type === 'lone_light' ||
        (item.type === 'custom_block' &&
          (item.variant === 'cylinder' || item.variant === 'sphere')) ? (
        <circle
          cx={0}
          cy={0}
          r={Math.min(hw, hd)}
          fill={
            item.type === 'ceiling_light' ||
            item.type === 'pendant_light' ||
            item.type === 'hanging_lantern' ||
            item.type === 'lone_light'
              ? 'rgba(254, 243, 199, 0.72)'
              : item.customImage
              ? `url(#${patternId})`
              : fillBg
          }
          stroke={
            item.type === 'ceiling_light' ||
            item.type === 'pendant_light' ||
            item.type === 'hanging_lantern' ||
            item.type === 'lone_light'
              ? '#d97706'
              : borderColor
          }
          strokeWidth={strokeW}
          strokeDasharray={isWallMounted ? '2 1.2' : undefined}
        />
      ) : item.type === 'coffee_table' && item.variant === 'kidney' ? (
        <path
          d={`M ${-hw * 0.96} 0 C ${-hw * 0.96} ${-hd * 1.1}, ${-hw * 0.2} ${-hd * 1.04}, ${hw * 0.24} ${-hd * 0.64} C ${hw * 0.68} ${-hd * 0.32}, ${hw} ${-hd * 0.9}, ${hw * 0.96} ${hd * 0.12} C ${hw * 0.9} ${hd * 1.04}, ${hw * 0.1} ${hd * 0.92}, ${-hw * 0.36} ${hd * 0.68} C ${-hw * 0.76} ${hd * 0.48}, ${-hw * 0.96} ${hd * 0.72}, ${-hw * 0.96} 0 Z`}
          fill={item.customImage ? `url(#${patternId})` : fillBg}
          stroke={borderColor}
          strokeWidth={strokeW}
        />
      ) : (item.type === 'coffee_table' || item.type === 'dining_table') &&
        item.variant === 'oval' ? (
        <ellipse
          cx={0}
          cy={0}
          rx={hw}
          ry={hd}
          fill={item.customImage ? `url(#${patternId})` : fillBg}
          stroke={borderColor}
          strokeWidth={strokeW}
        />
      ) : item.type === 'coffee_table' && item.variant === 'hex' ? (
        <polygon
          points={`${-hw * 0.5},${-hd} ${hw * 0.5},${-hd} ${hw},0 ${hw * 0.5},${hd} ${-hw * 0.5},${hd} ${-hw},0`}
          fill={item.customImage ? `url(#${patternId})` : fillBg}
          stroke={borderColor}
          strokeWidth={strokeW}
        />
      ) : item.type === 'side_table' && item.variant === 'half_moon' ? (
        <path
          d={`M ${-hw} ${-hd} L ${hw} ${-hd} A ${hw} ${item.depth} 0 0 1 ${-hw} ${-hd} Z`}
          fill={item.customImage ? `url(#${patternId})` : fillBg}
          stroke={borderColor}
          strokeWidth={strokeW}
        />
      ) : item.type === 'custom_block' && item.variant === 'l_block' ? (
        <path
          d={`M ${-hw} ${-hd} L ${hw} ${-hd} L ${hw} 0 L 0 0 L 0 ${hd} L ${-hw} ${hd} Z`}
          fill={item.customImage ? `url(#${patternId})` : fillBg}
          stroke={borderColor}
          strokeWidth={strokeW}
        />
      ) : item.type === 'plant' ? (
        <circle
          cx={0}
          cy={0}
          r={Math.min(hw, hd) * 0.65}
          fill="#d6ccc2"
          stroke={borderColor}
          strokeWidth={0.7}
        />
      ) : (
        <rect
          x={-hw}
          y={-hd}
          width={item.width}
          height={item.depth}
          rx={
            item.type === 'chair'
              ? 4
              : item.type === 'laundry_bin'
              ? 4.5
              : item.type === 'vanity' && item.variant === 'trifold_walnut'
              ? hd
              : item.type === 'custom_block' && item.variant === 'arch'
              ? Math.min(hw, hd) * 0.45
              : 1.5
          }
          fill={item.customImage && item.type !== 'bed' ? `url(#${patternId})` : fillBg}
          stroke={borderColor}
          strokeWidth={strokeW}
          strokeDasharray={isWallMounted ? '2.4 1.4' : undefined}
        />
      )}

      {/* Specific Architectural Linework Details (Image 1 Style!) */}
      {item.type === 'bed' && (
        <g>
          {/* Headboard (Bed Frame Color) */}
          <rect
            x={-hw}
            y={-hd}
            width={item.width}
            height={4}
            fill={item.frameColor || '#475569'}
            stroke="#334155"
            strokeWidth={0.6}
          />
          {item.variant === 'integrated_wing' && (
            <>
              {/* Left & Right Curved Attached Side Tables */}
              <rect
                x={-hw + 0.6}
                y={-hd + 4.5}
                width={hw - 29}
                height={18}
                rx={6}
                fill={item.frameColor || '#6f3e24'}
                fillOpacity={0.28}
                stroke="#334155"
                strokeWidth={0.55}
              />
              <rect
                x={28.4}
                y={-hd + 4.5}
                width={hw - 29}
                height={18}
                rx={6}
                fill={item.frameColor || '#6f3e24'}
                fillOpacity={0.28}
                stroke="#334155"
                strokeWidth={0.55}
              />
            </>
          )}
          {/* Pillows (Pillow Color) */}
          <rect
            x={item.variant === 'integrated_wing' ? -24 : -hw + 3}
            y={-hd + 5.2}
            width={item.variant === 'integrated_wing' ? 22.5 : item.width / 2 - 4.5}
            height={11.5}
            rx={2}
            fill={item.pillowColor || '#ffffff'}
            stroke="#334155"
            strokeWidth={0.6}
          />
          <rect
            x={1.5}
            y={-hd + 5.2}
            width={item.variant === 'integrated_wing' ? 22.5 : item.width / 2 - 4.5}
            height={11.5}
            rx={2}
            fill={item.pillowColor || '#ffffff'}
            stroke="#334155"
            strokeWidth={0.6}
          />
          {/* Duvet Blanket */}
          <rect
            x={item.variant === 'integrated_wing' ? -27 : -hw + 0.8}
            y={-hd + 20}
            width={item.variant === 'integrated_wing' ? 54 : item.width - 1.6}
            height={item.depth - 21.5}
            rx={1.2}
            fill={item.customImage ? `url(#${patternId})` : item.color}
            fillOpacity={item.customImage ? 1 : 0.88}
            stroke="#475569"
            strokeWidth={0.5}
          />
          {/* Throw Blanket Band */}
          {item.showAccents !== false && (
            <rect
              x={item.variant === 'integrated_wing' ? -27 : -hw + 0.8}
              y={hd - 17}
              width={item.variant === 'integrated_wing' ? 54 : item.width - 1.6}
              height={13}
              rx={0.8}
              fill={item.secondaryColor || '#e2e8f0'}
              fillOpacity={0.92}
              stroke="#475569"
              strokeWidth={0.45}
            />
          )}
        </g>
      )}

      {item.type === 'tv' && (
        <g>
          <rect x={-hw + 1} y={-1.1} width={item.width - 2} height={2.2} rx={0.6} fill="#0f172a" />
          <line x1={-hw + 3} y1={1.2} x2={hw - 3} y2={1.2} stroke="#38bdf8" strokeWidth={0.65} />
        </g>
      )}

      {item.type === 'speaker' && (
        <g>
          <circle cx={0} cy={0} r={Math.min(hw, hd) * 0.48} fill="#1e293b" stroke="#64748b" strokeWidth={0.5} />
          <circle cx={0} cy={0} r={Math.min(hw, hd) * 0.2} fill="#d4a373" />
          <line x1={0} y1={0} x2={0} y2={hd + 2} stroke="#10b981" strokeWidth={0.7} />
        </g>
      )}

      {item.type === 'couch' && (
        <g>
          <rect x={-hw + 1} y={-hd + 1} width={item.width - 2} height={6} rx={1} fill="#e2e8f0" stroke="#475569" strokeWidth={0.5} />
          <rect x={-hw + 1} y={-hd + 1} width={5.5} height={item.depth - 2} rx={1} fill="#f1f5f9" stroke="#475569" strokeWidth={0.5} />
          <rect x={hw - 6.5} y={-hd + 1} width={5.5} height={item.depth - 2} rx={1} fill="#f1f5f9" stroke="#475569" strokeWidth={0.5} />
          <rect x={-hw + 10} y={-hd + 8} width={8.5} height={8.5} rx={1.4} fill="#93c5fd" stroke="#334155" strokeWidth={0.5} transform={`rotate(12, ${-hw + 14}, ${-hd + 12})`} />
        </g>
      )}

      {item.type === 'bedside_table' && (
        <g>
          <circle cx={0} cy={0} r={Math.min(hw, hd) * 0.44} fill="#fafaf9" stroke="#334155" strokeWidth={0.65} />
          <circle cx={0} cy={0} r={1.3} fill="#eab308" stroke="#334155" strokeWidth={0.4} />
        </g>
      )}

      {item.type === 'dresser' && (
        <g>
          <line x1={-hw + 2} y1={hd - 1.5} x2={hw - 2} y2={hd - 1.5} stroke="#475569" strokeWidth={0.6} />
          <line x1={-hw + 8} y1={hd + 0.8} x2={-4} y2={hd + 0.8} stroke="#1e293b" strokeWidth={0.9} />
          <line x1={4} y1={hd + 0.8} x2={hw - 8} y2={hd + 0.8} stroke="#1e293b" strokeWidth={0.9} />
        </g>
      )}

      {item.type === 'tv_console' && (
        <g>
          <rect x={-hw + 4} y={-2} width={item.width - 8} height={3.5} rx={0.8} fill="#1e293b" />
        </g>
      )}

      {item.type === 'vanity' && (
        <g>
          <rect x={-hw + 4} y={-hd + 1.2} width={item.width - 8} height={2} rx={0.8} fill="#38bdf8" />
          <circle cx={hw - 6} cy={0} r={2.2} fill="none" stroke="#475569" strokeWidth={0.5} />
        </g>
      )}

      {item.type === 'desk' && (
        <g>
          <rect x={-8} y={-5} width={16} height={10} rx={1} fill="#e2e8f0" stroke="#475569" strokeWidth={0.55} />
          <line x1={-hw + 2} y1={hd - 1.2} x2={hw - 2} y2={hd - 1.2} stroke="#475569" strokeWidth={0.5} />
        </g>
      )}

      {item.type === 'chair' && (
        <g>
          <rect x={-hw + 2} y={-hd + 1} width={item.width - 4} height={4} rx={2} fill="#cbd5e1" stroke="#334155" strokeWidth={0.55} />
          <circle cx={0} cy={1.5} r={Math.min(hw, hd) * 0.42} fill="none" stroke="rgba(51,65,85,0.4)" strokeWidth={0.55} />
        </g>
      )}

      {item.type === 'standing_mirror' && (
        <g>
          <rect x={-hw + 1.5} y={hd - 3} width={item.width - 3} height={2.2} rx={0.8} fill="#7dd3fc" stroke="#334155" strokeWidth={0.45} />
          <line x1={-hw + 3} y1={-hd + 2} x2={-hw + 3} y2={hd - 3} stroke="#64748b" strokeWidth={0.8} />
          <line x1={hw - 3} y1={-hd + 2} x2={hw - 3} y2={hd - 3} stroke="#64748b" strokeWidth={0.8} />
        </g>
      )}

      {item.type === 'clothes_shelf' && (
        <g>
          <rect x={-hw + 4} y={-hd} width={2.2} height={3} fill="#475569" />
          <rect x={hw - 6.2} y={-hd} width={2.2} height={3} fill="#475569" />
          <line x1={-hw + 2} y1={0.5} x2={hw - 2} y2={0.5} stroke="#334155" strokeWidth={0.8} />
          {Array.from({ length: Math.max(4, Math.floor((item.width - 6) / 4.5)) }, (_, idx) => {
            const hx = -hw + 5 + idx * ((item.width - 10) / Math.max(1, Math.floor((item.width - 6) / 4.5) - 1));
            const colors = ['#f472b6', '#60a5fa', '#fbbf24', '#34d399', '#94a3b8', '#a78bfa'];
            return (
              <rect
                key={idx}
                x={hx - 1.05}
                y={-hd + 2.8}
                width={2.1}
                height={item.depth - 5.2}
                rx={0.8}
                fill={colors[idx % colors.length]}
                stroke="#334155"
                strokeWidth={0.25}
              />
            );
          })}
        </g>
      )}

      {item.type === 'empty_wall_shelf' && (
        <g>
          <rect x={-hw + 4} y={-hd} width={2} height={2.6} fill="#475569" />
          <rect x={hw - 6} y={-hd} width={2} height={2.6} fill="#475569" />
        </g>
      )}

      {item.type === 'bookshelf' && (
        <g>
          <line x1={-hw + 2} y1={0} x2={hw - 2} y2={0} stroke="#64748b" strokeWidth={0.6} />
          {item.variant === 'styled' && (
            <>
              <rect x={-hw + 4} y={-hd + 2} width={4} height={item.depth - 4} fill="#93c5fd" stroke="#334155" strokeWidth={0.35} />
              <rect x={-hw + 9} y={-hd + 2} width={3.5} height={item.depth - 4} fill="#cbd5e1" stroke="#334155" strokeWidth={0.35} />
              <rect x={-hw + 13.5} y={-hd + 2} width={4} height={item.depth - 4} fill="#fcd34d" stroke="#334155" strokeWidth={0.35} />
            </>
          )}
        </g>
      )}

      {item.type === 'laundry_bin' && (
        <g>
          <rect
            x={-hw + 2}
            y={-hd + 2}
            width={item.width - 4}
            height={item.depth - 4}
            rx={3}
            fill="rgba(201, 179, 147, 0.25)"
            stroke="#856a46"
            strokeWidth={0.65}
          />
          <line x1={-3.5} y1={0} x2={3.5} y2={0} stroke="#475569" strokeWidth={0.8} strokeLinecap="round" />
        </g>
      )}

      {item.type === 'plant' && (
        <g>
          {Array.from({ length: 7 }, (_, i) => {
            const ang = (i * 360) / 7;
            return (
              <path
                key={i}
                d={`M 0 0 Q ${hw * 0.45} ${-hd * 0.25} ${hw * 0.92} 0 Q ${hw * 0.45} ${hd * 0.25} 0 0`}
                fill={i % 2 === 0 ? '#65a36e' : '#4d7c5b'}
                stroke="#1e293b"
                strokeWidth={0.4}
                transform={`rotate(${ang})`}
              />
            );
          })}
        </g>
      )}

      {item.type === 'dining_table' && (
        <g>
          {item.variant === 'round' && item.showAccents !== false && (
            <>
              {[0, 90, 180, 270].map((deg) => (
                <path
                  key={deg}
                  d={`M -6 ${-hd - 3} Q 0 ${-hd - 6} 6 ${-hd - 3} L 5 ${-hd + 1} L -5 ${-hd + 1} Z`}
                  fill="#cbd5e1"
                  stroke="#334155"
                  strokeWidth={0.6}
                  transform={`rotate(${deg})`}
                />
              ))}
            </>
          )}
          <circle cx={0} cy={0} r={4} fill="#dcfce7" stroke="#334155" strokeWidth={0.5} />
        </g>
      )}

      {item.type === 'kitchen_counter' && item.variant === 'sink' && (
        <g>
          <rect x={-10} y={-7} width={20} height={14} rx={1.5} fill="#f1f5f9" stroke="#334155" strokeWidth={0.65} />
          <circle cx={0} cy={-2} r={1.2} fill="#475569" />
          <line x1={0} y1={-6} x2={0} y2={-1} stroke="#334155" strokeWidth={1.1} strokeLinecap="round" />
        </g>
      )}

      {item.type === 'stove' && (
        <g>
          {[-7, 7].map((bx) =>
            [-5.5, 5.5].map((bz) => (
              <g key={`${bx}-${bz}`} transform={`translate(${bx}, ${bz})`}>
                <circle r={4} fill="none" stroke="#1e293b" strokeWidth={0.65} />
                <circle r={2} fill="none" stroke="#475569" strokeWidth={0.5} />
                <line x1={-4.5} y1={0} x2={4.5} y2={0} stroke="#334155" strokeWidth={0.45} />
                <line x1={0} y1={-4.5} x2={0} y2={4.5} stroke="#334155" strokeWidth={0.45} />
              </g>
            ))
          )}
        </g>
      )}

      {item.type === 'fridge' && (
        <g>
          <line x1={0} y1={-4} x2={0} y2={4} stroke="#334155" strokeWidth={0.6} />
          <line x1={-4} y1={0} x2={4} y2={0} stroke="#334155" strokeWidth={0.6} />
          <line x1={-3} y1={-3} x2={3} y2={3} stroke="#334155" strokeWidth={0.5} />
          <line x1={-3} y1={3} x2={3} y2={-3} stroke="#334155" strokeWidth={0.5} />
        </g>
      )}

      {item.type === 'bathtub' && (
        <g>
          <rect x={-hw + 3} y={-hd + 3} width={item.width - 6} height={item.depth - 6} rx={10} fill="#f0f9ff" stroke="#334155" strokeWidth={0.7} />
          <circle cx={hw - 8} cy={0} r={1.6} fill="#64748b" />
        </g>
      )}

      {item.type === 'toilet' && (
        <g>
          <rect x={-hw + 1} y={-hd + 1} width={item.width - 2} height={8} rx={1.5} fill="#e2e8f0" stroke="#334155" strokeWidth={0.6} />
          <ellipse cx={0} cy={4} rx={hw * 0.72} ry={hd * 0.55} fill="#ffffff" stroke="#334155" strokeWidth={0.65} />
        </g>
      )}

      {item.type === 'sink_vanity' && (
        <g>
          <circle cx={0} cy={1} r={Math.min(hw, hd) * 0.55} fill="#f8fafc" stroke="#334155" strokeWidth={0.65} />
          <circle cx={0} cy={1} r={1} fill="#475569" />
        </g>
      )}

      {(item.type === 'ceiling_light' ||
        item.type === 'pendant_light' ||
        item.type === 'hanging_lantern' ||
        item.type === 'floor_lamp' ||
        item.type === 'lone_light') && (
        <g>
          <circle cx={0} cy={0} r={Math.min(hw, hd) * 0.36} fill="#fbbf24" opacity={0.85} />
          <line x1={-hw * 0.55} y1={0} x2={hw * 0.55} y2={0} stroke="#b45309" strokeWidth={0.5} />
          <line x1={0} y1={-hd * 0.55} x2={0} y2={hd * 0.55} stroke="#b45309" strokeWidth={0.5} />
          {item.type === 'hanging_lantern' && (
            <circle cx={0} cy={0} r={Math.min(hw, hd) * 0.65} fill="none" stroke="#d97706" strokeWidth={0.55} strokeDasharray="1.5 1" />
          )}
        </g>
      )}

      {item.type === 'string_lights' && (
        <g>
          <line x1={-hw + 1} y1={0} x2={hw - 1} y2={0} stroke="#475569" strokeWidth={0.55} strokeDasharray="2 1" />
          {[-0.7, -0.35, 0, 0.35, 0.7].map((t, i) => (
            <circle key={i} cx={t * hw} cy={0} r={1.2} fill="#fbbf24" stroke="#b45309" strokeWidth={0.35} />
          ))}
        </g>
      )}

      {item.type === 'picture_frame' && (
        <g>
          <rect x={-hw + 1.5} y={-hd + 0.8} width={item.width - 3} height={item.depth - 1.6} fill="#cbd5e1" stroke="#334155" strokeWidth={0.5} />
          {item.variant === 'pip' && (
            <rect x={hw - 8} y={-hd + 1} width={6} height={Math.max(1.5, item.depth - 2)} fill="#0ea5e9" />
          )}
        </g>
      )}

      {item.type === 'curtains' && (() => {
        const count = Math.max(4, Math.floor(item.width / 8));
        return (
          <g>
            <line x1={-hw} y1={-hd + 1.2} x2={hw} y2={-hd + 1.2} stroke="#334155" strokeWidth={0.75} />
            {Array.from({ length: count }, (_, i) => {
              const px = -hw + 3 + (i / Math.max(1, count - 1)) * (item.width - 6);
              return <circle key={i} cx={px} cy={0.8} r={1.4} fill={item.color} stroke="#475569" strokeWidth={0.35} />;
            })}
          </g>
        );
      })()}

      {item.type === 'books' && (
        <g>
          {[-0.3, -0.1, 0.1, 0.3].map((t, idx) => (
            <rect
              key={idx}
              x={t * item.width - 1.5}
              y={-hd + 1.2}
              width={2.6}
              height={item.depth - 2.4}
              fill={['#93c5fd', '#fca5a5', '#fcd34d', '#86efac'][idx]}
              stroke="#334155"
              strokeWidth={0.35}
            />
          ))}
        </g>
      )}

      {item.type === 'monitor' && (
        <g>
          {item.variant === 'dual' ? (
            <>
              <rect x={-hw + 1} y={-2.2} width={hw - 2} height={2.4} rx={0.6} fill="#0f172a" />
              <rect x={1} y={-2.2} width={hw - 2} height={2.4} rx={0.6} fill="#0f172a" />
            </>
          ) : (
            <rect x={-hw + 1.5} y={-2.2} width={item.width - 3} height={2.4} rx={0.6} fill="#0f172a" />
          )}
          <rect x={-3} y={0.5} width={6} height={3} rx={0.5} fill="#64748b" />
        </g>
      )}

      {item.type === 'radiator' && (() => {
        const count = Math.max(5, Math.floor(item.width / 3.5));
        return (
          <g>
            {Array.from({ length: count }, (_, i) => {
              const x = -hw + 2 + (i / Math.max(1, count - 1)) * (item.width - 4);
              return <line key={i} x1={x} y1={-hd + 1} x2={x} y2={hd - 1} stroke="#475569" strokeWidth={0.75} />;
            })}
          </g>
        );
      })()}

      {item.type === 'floor_trim' && (
        <line x1={-hw} y1={0} x2={hw} y2={0} stroke={item.color || '#cbd5e1'} strokeWidth={Math.max(1.2, item.depth)} />
      )}

      {item.type === 'custom_block' && item.variant === 'wedge' && (
        <line x1={-hw} y1={hd} x2={hw} y2={-hd} stroke="#475569" strokeWidth={0.6} strokeDasharray="1.5 1.2" />
      )}

      {/* Upright crisp architectural label (hidden for plants/rugs unless hovered so plan stays clean) */}
      {(item.type !== 'plant' && item.type !== 'rug' || isHovered || isSelected) &&
        (() => {
          const normRot = ((item.rotation % 360) + 360) % 360;
          const flipText = normRot > 90 && normRot < 270;
          const labelY = item.type === 'bed' ? 4 : item.type === 'clothes_shelf' ? 0 : 0.5;
          return (
            <text
              x={0}
              y={labelY}
              fill="#0f172a"
              fontSize={Math.max(3.0, Math.min(4.2, item.width / 12))}
              fontWeight={600}
              fontFamily="-apple-system, Inter, sans-serif"
              textAnchor="middle"
              dominantBaseline="central"
              transform={flipText ? `rotate(180, 0, ${labelY})` : undefined}
              style={{ pointerEvents: 'none' }}
            >
              {item.width >= 28 ? item.name : formatShortInches(item.width)}
            </text>
          );
        })()}

      {/* Selected front indicator arrow */}
      {isSelected && (
        <polygon points={`-2,${hd + 0.5} 2,${hd + 0.5} 0,${hd + 3.2}`} fill="#0a84ff" />
      )}

      {/* Problem dot ONLY on hover */}
      {(showError || showWarning) && (
        <g transform={`translate(${hw - 1}, ${-hd + 1})`}>
          <circle r={3.2} fill={showError ? '#dc2626' : '#d97706'} stroke="#ffffff" strokeWidth={0.7} />
          <text x={0} y={0.2} fill="#ffffff" fontSize={4} fontWeight={700} textAnchor="middle" dominantBaseline="central">
            !
          </text>
        </g>
      )}
    </g>
  );
};
