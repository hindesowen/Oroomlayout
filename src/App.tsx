import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AtmosphereSettings,
  DiagnosticNote,
  FurnitureCatalogItem,
  FurnitureItem,
  MeasureMark,
  Opening,
  RoomState,
  SnapIncrement,
  ToolMode,
  ViewMode,
  Wall,
} from './types/room';
import { ROOM_PRESETS } from './data/catalog';
import { analyzeRoom } from './engine/analyzer';
import { Canvas2D } from './components/Canvas2D';
import { Viewport3D } from './components/Viewport3D';
import { DraggableWindow } from './components/DraggableWindow';
import { SceneBuildPanel } from './components/SceneBuildPanel';
import { AssetBrowser } from './components/AssetBrowser';
import { CustomizationBar } from './components/CustomizationBar';
import { NotesPanel } from './components/NotesPanel';
import { AtmospherePanel } from './components/AtmospherePanel';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Columns2,
  Compass,
  Layers,
  Magnet,
  PanelLeft,
  Plus,
  Redo2,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Sun,
  Undo2,
  X,
  XCircle,
} from 'lucide-react';

const STORAGE_KEY = 'roomcraft_saved_room_v2';

const DEFAULT_ATMOSPHERE: AtmosphereSettings = {
  lightingMode: 'even',
  timeOfDay: 'day',
  sunAzimuth: 38,
  sunElevation: 56,
  exposure: 1.06,
  ambient: 0.92,
  warmth: 0.25,
};

function loadInitialRoom(): RoomState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RoomState;
      if (parsed && Array.isArray(parsed.walls) && Array.isArray(parsed.furniture)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return ROOM_PRESETS[0].build();
}

function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function App() {
  const [room, setRoom] = useState<RoomState>(loadInitialRoom);
  const [history, setHistory] = useState<RoomState[]>([]);
  const [future, setFuture] = useState<RoomState[]>([]);

  const [tool, setTool] = useState<ToolMode>('select');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [snap, setSnap] = useState<SnapIncrement>(0.5);
  const [smartAlign, setSmartAlign] = useState(true);
  const [defaultWallHeight, setDefaultWallHeight] = useState(96);
  const [atmosphere, setAtmosphere] = useState<AtmosphereSettings>(DEFAULT_ATMOSPHERE);

  const [pendingOpeningConfig, setPendingOpeningConfig] = useState<{
    type: 'door' | 'window';
    width: number;
    height: number;
    sillHeight: number;
  }>({
    type: 'window',
    width: 48,
    height: 48,
    sillHeight: 34,
  });

  const [selectedId, setSelectedId] = useState<string | null>(
    () => room.furniture[0]?.id ?? null
  );
  const [selectedKind, setSelectedKind] = useState<'furniture' | 'wall' | 'opening' | null>(
    () => (room.furniture[0] ? 'furniture' : null)
  );
  const [activeNotesTab, setActiveNotesTab] = useState<'all' | 'problem' | 'feng_shui'>('all');

  // Freely movable / hideable window toggles & z-order
  const [showSceneWin, setShowSceneWin] = useState(true);
  const [showAssetsWin, setShowAssetsWin] = useState(false);
  const [showInspectorWin, setShowInspectorWin] = useState(true);
  const [showNotesWin, setShowNotesWin] = useState(true);
  const [showAtmosphereWin, setShowAtmosphereWin] = useState(false);
  const [zOrder, setZOrder] = useState<Record<string, number>>({
    scene: 22,
    assets: 26,
    inspector: 23,
    notes: 24,
    atmosphere: 28,
  });
  const topZRef = useRef(30);
  const bringToFront = (key: string) => {
    topZRef.current += 1;
    const nextZ = topZRef.current;
    setZOrder((prev) => ({ ...prev, [key]: nextZ }));
  };

  const [popups, setPopups] = useState<DiagnosticNote[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(room));
    } catch {
      // ignore quota errors
    }
  }, [room]);

  const analysis = useMemo(() => analyzeRoom(room), [room]);

  const prevNoteIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    const currentAlertNotes = analysis.notes.filter(
      (n) => n.severity === 'error' || n.severity === 'warning'
    );
    const currentIds = new Set(currentAlertNotes.map((n) => n.id));
    if (prevNoteIdsRef.current === null) {
      prevNoteIdsRef.current = currentIds;
      return;
    }

    const newlyTriggered = currentAlertNotes.filter((n) => !prevNoteIdsRef.current!.has(n.id));
    prevNoteIdsRef.current = currentIds;

    if (newlyTriggered.length > 0) {
      setPopups((prev) => {
        const merged = [...newlyTriggered, ...prev.filter((p) => currentIds.has(p.id))];
        const seen = new Set<string>();
        const unique: DiagnosticNote[] = [];
        for (const item of merged) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            unique.push(item);
          }
          if (unique.length >= 2) break;
        }
        return unique;
      });
    } else {
      setPopups((prev) => prev.filter((p) => currentIds.has(p.id)));
    }
  }, [analysis.notes]);

  useEffect(() => {
    if (popups.length === 0) return;
    const t = setTimeout(() => setPopups([]), 5000);
    return () => clearTimeout(t);
  }, [popups]);

  const commitRoom = useCallback((updater: (prev: RoomState) => RoomState, pushUndo = true) => {
    setRoom((prev) => {
      const next = updater(prev);
      if (pushUndo) {
        setHistory((h) => [...h.slice(-39), prev]);
        setFuture([]);
      }
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setRoom((cur) => {
        setFuture((f) => [cur, ...f.slice(0, 39)]);
        return previous;
      });
      return h.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setRoom((cur) => {
        setHistory((h) => [...h, cur]);
        return next;
      });
      return f.slice(1);
    });
  }, []);

  const handleSelect = useCallback(
    (id: string | null, kind: 'furniture' | 'wall' | 'opening' | null) => {
      setSelectedId(id);
      setSelectedKind(kind);
    },
    []
  );

  const handleUpdateRoom = useCallback((patch: Partial<RoomState>) => {
    setRoom((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateFurniture = useCallback((id: string, patch: Partial<FurnitureItem>) => {
    setRoom((prev) => ({
      ...prev,
      furniture: prev.furniture.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }));
  }, []);

  const handleUpdateWall = useCallback((id: string, patch: Partial<Wall>) => {
    setRoom((prev) => ({
      ...prev,
      walls: prev.walls.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    }));
  }, []);

  const handleUpdateOpening = useCallback((id: string, patch: Partial<Opening>) => {
    setRoom((prev) => ({
      ...prev,
      openings: prev.openings.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    }));
  }, []);

  const handleAddWall = useCallback(
    (x1: number, y1: number, x2: number, y2: number, height: number) => {
      const newWall: Wall = { id: makeId('w'), x1, y1, x2, y2, height, thickness: 5 };
      commitRoom((prev) => ({ ...prev, walls: [...prev.walls, newWall] }));
      setSelectedId(newWall.id);
      setSelectedKind('wall');
    },
    [commitRoom]
  );

  const handleAddOpening = useCallback(
    (wallId: string, offset: number, type: 'door' | 'window') => {
      const newOp: Opening = {
        id: makeId('op'),
        wallId,
        type,
        offset,
        width: pendingOpeningConfig.width,
        height: pendingOpeningConfig.height,
        sillHeight: type === 'door' ? 0 : pendingOpeningConfig.sillHeight,
        swingSide: 1,
        hingeSide: 'start',
      };
      commitRoom((prev) => ({ ...prev, openings: [...prev.openings, newOp] }));
      setSelectedId(newOp.id);
      setSelectedKind('opening');
      setTool('select');
    },
    [commitRoom, pendingOpeningConfig]
  );

  const handleAddMeasurement = useCallback(
    (m: MeasureMark) => {
      commitRoom((prev) => ({
        ...prev,
        measurements: [...(prev.measurements ?? []), m],
      }));
    },
    [commitRoom]
  );

  const handleDeleteMeasurement = useCallback(
    (id: string) => {
      commitRoom((prev) => ({
        ...prev,
        measurements: (prev.measurements ?? []).filter((m) => m.id !== id),
      }));
    },
    [commitRoom]
  );

  const handleClearMeasurements = useCallback(() => {
    commitRoom((prev) => ({ ...prev, measurements: [] }));
  }, [commitRoom]);

  const handleAddFurniture = useCallback(
    (
      spec: FurnitureCatalogItem,
      preset?: {
        label: string;
        width: number;
        depth: number;
        height: number;
        elevation?: number;
        variant?: string;
      }
    ) => {
      let cx = 60;
      let cy = 84;
      if (room.walls.length > 0) {
        const xs = room.walls.flatMap((w) => [w.x1, w.x2]);
        const ys = room.walls.flatMap((w) => [w.y1, w.y2]);
        cx = Math.round((Math.min(...xs) + Math.max(...xs)) / 2);
        cy = Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
      }
      const offsetCount = room.furniture.length % 5;
      const w = preset ? preset.width : spec.width;
      const d = preset ? preset.depth : spec.depth;
      const h = preset ? preset.height : spec.height;
      const elev = preset?.elevation ?? spec.defaultElevation ?? 0;
      const variant = preset?.variant ?? spec.defaultVariant;
      const label = preset
        ? spec.type === 'bed'
          ? `${preset.label.split(' ')[0]} ${w}×${d}"`
          : `${spec.label}`
        : spec.defaultName;

      const item: FurnitureItem = {
        id: makeId('f'),
        type: spec.type,
        name: label,
        x: cx + offsetCount * 4 - 8,
        y: cy + offsetCount * 4 - 8,
        width: w,
        depth: d,
        height: h,
        elevation: elev,
        rotation: 0,
        color: spec.defaultColor,
        secondaryColor: spec.defaultSecondaryColor,
        variant,
        showAccents: true,
        lightEnabled: spec.defaultLightEnabled,
        lightIntensity: spec.defaultLightIntensity,
        lightColor: spec.defaultLightColor,
      };
      commitRoom((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelectedId(item.id);
      setSelectedKind('furniture');
      setShowInspectorWin(true);
      setTool('select');
    },
    [room.walls, room.furniture.length, commitRoom]
  );

  const handleDeleteFurniture = useCallback(
    (id: string) => {
      commitRoom((prev) => ({
        ...prev,
        furniture: prev.furniture.filter((f) => f.id !== id),
      }));
      if (selectedId === id) {
        setSelectedId(null);
        setSelectedKind(null);
      }
    },
    [commitRoom, selectedId]
  );

  const handleDuplicateFurniture = useCallback(
    (id: string) => {
      const src = room.furniture.find((f) => f.id === id);
      if (!src) return;
      const copy: FurnitureItem = {
        ...src,
        id: makeId('f'),
        name: `${src.name} Copy`,
        x: src.x + 12,
        y: src.y + 12,
      };
      commitRoom((prev) => ({ ...prev, furniture: [...prev.furniture, copy] }));
      setSelectedId(copy.id);
      setSelectedKind('furniture');
    },
    [room.furniture, commitRoom]
  );

  const handleDeleteWall = useCallback(
    (id: string) => {
      commitRoom((prev) => ({
        ...prev,
        walls: prev.walls.filter((w) => w.id !== id),
        openings: prev.openings.filter((o) => o.wallId !== id),
      }));
      if (selectedId === id) {
        setSelectedId(null);
        setSelectedKind(null);
      }
    },
    [commitRoom, selectedId]
  );

  const handleDeleteOpening = useCallback(
    (id: string) => {
      commitRoom((prev) => ({
        ...prev,
        openings: prev.openings.filter((o) => o.id !== id),
      }));
      if (selectedId === id) {
        setSelectedId(null);
        setSelectedKind(null);
      }
    },
    [commitRoom, selectedId]
  );

  const handleLoadPreset = useCallback(
    (presetId: string) => {
      const preset = ROOM_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      const next = preset.build();
      prevNoteIdsRef.current = null;
      commitRoom(() => next);
      setSelectedId(next.furniture[0]?.id ?? null);
      setSelectedKind(next.furniture[0] ? 'furniture' : null);
      setTool(presetId === 'blank' ? 'draw_wall' : 'select');
    },
    [commitRoom]
  );

  const handleQuickRectRoom = useCallback(
    (widthIn: number, depthIn: number, heightIn: number) => {
      prevNoteIdsRef.current = null;
      commitRoom((prev) => ({
        ...prev,
        name: `${Math.round(widthIn / 12)}' × ${Math.round(depthIn / 12)}' Room`,
        walls: [
          { id: makeId('w'), x1: 0, y1: 0, x2: widthIn, y2: 0, height: heightIn, thickness: 5 },
          { id: makeId('w'), x1: widthIn, y1: 0, x2: widthIn, y2: depthIn, height: heightIn, thickness: 5 },
          { id: makeId('w'), x1: widthIn, y1: depthIn, x2: 0, y2: depthIn, height: heightIn, thickness: 5 },
          { id: makeId('w'), x1: 0, y1: depthIn, x2: 0, y2: 0, height: heightIn, thickness: 5 },
        ],
        openings: [],
      }));
      setSelectedId(null);
      setSelectedKind(null);
      setTool('select');
    },
    [commitRoom]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedKind === 'furniture' && selectedId) handleDeleteFurniture(selectedId);
        else if (selectedKind === 'opening' && selectedId) handleDeleteOpening(selectedId);
        else if (selectedKind === 'wall' && selectedId) handleDeleteWall(selectedId);
        return;
      }

      if (selectedKind === 'furniture' && selectedId) {
        const item = room.furniture.find((f) => f.id === selectedId);
        if (!item) return;

        if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          const step = e.shiftKey ? 90 : 15;
          handleUpdateFurniture(item.id, { rotation: (item.rotation + step) % 360 });
          return;
        }

        const nudgeStep = e.shiftKey ? 0.25 : snap === 0 ? 1 : snap;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleUpdateFurniture(item.id, { x: Number((item.x - nudgeStep).toFixed(2)) });
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleUpdateFurniture(item.id, { x: Number((item.x + nudgeStep).toFixed(2)) });
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleUpdateFurniture(item.id, { y: Number((item.y - nudgeStep).toFixed(2)) });
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleUpdateFurniture(item.id, { y: Number((item.y + nudgeStep).toFixed(2)) });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedId,
    selectedKind,
    room.furniture,
    snap,
    handleUndo,
    handleRedo,
    handleDeleteFurniture,
    handleDeleteOpening,
    handleDeleteWall,
    handleUpdateFurniture,
  ]);

  const snapOptions: Array<{ label: string; value: SnapIncrement }> = [
    { label: '0.25"', value: 0.25 },
    { label: '0.5"', value: 0.5 },
    { label: '1"', value: 1 },
    { label: '3"', value: 3 },
    { label: '6"', value: 6 },
    { label: 'Off', value: 0 },
  ];

  const winWidth = typeof window !== 'undefined' ? window.innerWidth : 1440;

  return (
    <div className="app-shell">
      {/* Kavelight-Style Floating Top Bar */}
      <header className="topbar">
        <div className="toolbar-group">
          <div className="brand">
            <span className="brand-dot" />
            <span>RoomCraft</span>
          </div>
          <input
            className="room-title-input"
            type="text"
            value={room.name}
            onChange={(e) => setRoom((prev) => ({ ...prev, name: e.target.value }))}
            aria-label="Room name"
          />
          <button
            type="button"
            className="icon-btn"
            onClick={handleUndo}
            disabled={history.length === 0}
            title="Undo (Cmd/Ctrl+Z)"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={handleRedo}
            disabled={future.length === 0}
            title="Redo (Cmd/Ctrl+Shift+Z)"
          >
            <Redo2 size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => handleLoadPreset('ref-bedroom')}
            title="Reset to 10'×14' Default Room"
          >
            <RotateCcw size={14} />
          </button>
        </div>

        {/* Snap + Measure + Atmosphere */}
        <div className="toolbar-group">
          <div className="snap-bar" title="Snap precision (Alt for free drag, Arrows to nudge)">
            <span className="snap-label">Snap</span>
            {snapOptions.map((opt) => (
              <button
                key={opt.label}
                type="button"
                className={`snap-pill ${snap === opt.value ? 'active' : ''}`}
                onClick={() => setSnap(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`toggle-chip ${smartAlign ? 'active' : ''}`}
            onClick={() => setSmartAlign((v) => !v)}
            title="Smart Edge & Wall Alignment"
          >
            <Magnet size={13} />
            <span>Align</span>
          </button>

          <button
            type="button"
            className={`toggle-chip ${tool === 'measure' ? 'active' : ''}`}
            onClick={() => setTool(tool === 'measure' ? 'select' : 'measure')}
            title="Measure distance and leave markings on overhead plan"
          >
            <Ruler size={13} />
            <span>Measure</span>
          </button>

          <button
            type="button"
            className={`toggle-chip ${showAtmosphereWin ? 'active' : ''}`}
            onClick={() => {
              setShowAtmosphereWin((v) => !v);
              bringToFront('atmosphere');
            }}
            title="3D Atmosphere & Studio Lighting"
          >
            <Sun size={13} />
            <span>Atmosphere</span>
          </button>
        </div>

        {/* View Mode + Kavelight Panel Launchers */}
        <div className="toolbar-group">
          <div className="view-tabs">
            <button
              type="button"
              className={viewMode === '2d' ? 'active' : ''}
              onClick={() => setViewMode('2d')}
            >
              <Layers size={13} /> Overhead
            </button>
            <button
              type="button"
              className={viewMode === 'split' ? 'active' : ''}
              onClick={() => setViewMode('split')}
            >
              <Columns2 size={13} /> Split
            </button>
            <button
              type="button"
              className={viewMode === '3d' ? 'active' : ''}
              onClick={() => setViewMode('3d')}
            >
              <Box size={13} /> 3D
            </button>
          </div>

          <button
            type="button"
            className={`kave-action-pill ${showAssetsWin ? 'active' : ''}`}
            onClick={() => {
              setShowAssetsWin((v) => !v);
              bringToFront('assets');
            }}
          >
            <Plus size={13} /> Assets
          </button>

          <button
            type="button"
            className={`icon-btn ${showSceneWin ? 'active-ring' : ''}`}
            onClick={() => {
              setShowSceneWin((v) => !v);
              bringToFront('scene');
            }}
            title="Toggle Scene & Build Panel"
          >
            <PanelLeft size={14} />
          </button>

          <button
            type="button"
            className={`icon-btn ${showInspectorWin ? 'active-ring' : ''}`}
            onClick={() => {
              setShowInspectorWin((v) => !v);
              bringToFront('inspector');
            }}
            title="Toggle Customize Panel"
          >
            <SlidersHorizontal size={14} />
          </button>

          <button
            type="button"
            className={`top-alert-btn ${
              !showNotesWin
                ? 'muted'
                : analysis.problemCount > 0
                ? ''
                : analysis.warningCount > 0
                ? 'warn'
                : 'ok'
            }`}
            onClick={() => {
              setShowNotesWin((v) => !v);
              bringToFront('notes');
            }}
            title={showNotesWin ? 'Hide Notes & Errors Panel' : 'Show Notes & Errors Panel'}
          >
            {!showNotesWin ? (
              <>
                <AlertTriangle size={13} /> Notes Off
              </>
            ) : analysis.problemCount > 0 ? (
              <>
                <XCircle size={13} /> {analysis.problemCount + analysis.warningCount}
              </>
            ) : analysis.warningCount > 0 ? (
              <>
                <AlertTriangle size={13} /> {analysis.warningCount}
              </>
            ) : (
              <>
                <CheckCircle2 size={13} /> Clear
              </>
            )}
          </button>
        </div>
      </header>

      {/* Full-bleed 2D / 3D Stage */}
      <div className="workspace-body">
        <main className="center-stage">
          {(viewMode === '2d' || viewMode === 'split') && (
            <div className="pane-2d">
              <Canvas2D
                room={room}
                analysis={analysis}
                tool={tool}
                snap={snap}
                smartAlign={smartAlign}
                selectedId={selectedId}
                selectedKind={selectedKind}
                pendingOpeningConfig={pendingOpeningConfig}
                defaultWallHeight={defaultWallHeight}
                safeInsets={{
                  left: showSceneWin ? 268 : 16,
                  right: viewMode === '2d' && (showInspectorWin || showNotesWin) ? 310 : 16,
                  top: 66,
                  bottom: 18,
                }}
                onSelect={handleSelect}
                onUpdateFurniture={handleUpdateFurniture}
                onUpdateWall={handleUpdateWall}
                onUpdateOpening={handleUpdateOpening}
                onAddWall={handleAddWall}
                onAddOpening={handleAddOpening}
                onAddMeasurement={handleAddMeasurement}
                onDeleteMeasurement={handleDeleteMeasurement}
                onClearMeasurements={handleClearMeasurements}
                onFinishTool={() => setTool('select')}
              />
            </div>
          )}

          {viewMode === 'split' && <div className="pane-divider" />}

          {(viewMode === '3d' || viewMode === 'split') && (
            <div className="pane-3d">
              <Viewport3D
                room={room}
                analysis={analysis}
                atmosphere={atmosphere}
                onChangeAtmosphere={(patch) => setAtmosphere((prev) => ({ ...prev, ...patch }))}
                selectedId={selectedId}
                selectedKind={selectedKind}
                safeInsets={{
                  left: viewMode === '3d' && showSceneWin ? 268 : 16,
                  right: showInspectorWin || showNotesWin ? 310 : 16,
                  top: 66,
                  bottom: 18,
                }}
                onSelect={handleSelect}
              />
            </div>
          )}

          {/* Floating Problem / Feng Shui Alert Pop-ups (only when Notes panel is visible) */}
          {showNotesWin && popups.length > 0 && (
            <div className="popup-stack">
              {popups.map((note) => (
                <div
                  key={note.id}
                  className={`popup-toast sev-${note.severity}`}
                  onClick={() => {
                    if (note.relatedItemIds.length > 0) {
                      handleSelect(note.relatedItemIds[0], 'furniture');
                    }
                    setActiveNotesTab(note.category);
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  {note.severity === 'error' ? (
                    <XCircle size={16} color="#ff453a" style={{ flexShrink: 0, marginTop: 1 }} />
                  ) : (
                    <AlertTriangle size={16} color="#ff9f0a" style={{ flexShrink: 0, marginTop: 1 }} />
                  )}
                  <div className="popup-toast-body">
                    <strong>{note.title}</strong>
                    <p>{note.message}</p>
                  </div>
                  <button
                    type="button"
                    className="popup-dismiss"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPopups((p) => p.filter((x) => x.id !== note.id));
                    }}
                    aria-label="Dismiss alert"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </main>

        {/* Freely Movable Floating Panels */}
        {showSceneWin && (
          <DraggableWindow
            title="Scene & Build"
            icon={<PanelLeft size={13} />}
            initialX={12}
            initialY={66}
            width={248}
            maxHeight="calc(100vh - 80px)"
            zIndex={zOrder.scene}
            onFocus={() => bringToFront('scene')}
            onClose={() => setShowSceneWin(false)}
          >
            <SceneBuildPanel
              room={room}
              tool={tool}
              onSetTool={setTool}
              defaultWallHeight={defaultWallHeight}
              onChangeDefaultWallHeight={setDefaultWallHeight}
              pendingOpeningConfig={pendingOpeningConfig}
              onChangePendingOpening={setPendingOpeningConfig}
              selectedId={selectedId}
              onSelect={handleSelect}
              onLoadPreset={handleLoadPreset}
              onQuickRectRoom={handleQuickRectRoom}
            />
          </DraggableWindow>
        )}

        {showAssetsWin && (
          <DraggableWindow
            title="3D Asset Library"
            icon={<Box size={13} />}
            initialX={272}
            initialY={66}
            width={430}
            maxHeight="calc(100vh - 96px)"
            zIndex={zOrder.assets}
            onFocus={() => bringToFront('assets')}
            onClose={() => setShowAssetsWin(false)}
          >
            <AssetBrowser onAddFurniture={handleAddFurniture} />
          </DraggableWindow>
        )}

        {showAtmosphereWin && (
          <DraggableWindow
            title="Atmosphere & Lighting"
            icon={<Sun size={13} />}
            initialX={Math.max(280, Math.round(winWidth / 2 - 140))}
            initialY={66}
            width={276}
            maxHeight="360px"
            zIndex={zOrder.atmosphere}
            onFocus={() => bringToFront('atmosphere')}
            onClose={() => setShowAtmosphereWin(false)}
          >
            <AtmospherePanel
              atmosphere={atmosphere}
              onChange={(patch) => setAtmosphere((prev) => ({ ...prev, ...patch }))}
              onReset={() => setAtmosphere(DEFAULT_ATMOSPHERE)}
            />
          </DraggableWindow>
        )}

        {showInspectorWin && (
          <DraggableWindow
            title="Customize"
            icon={<SlidersHorizontal size={13} />}
            initialX={Math.max(12, winWidth - 306)}
            anchorRight={12}
            initialY={66}
            width={294}
            maxHeight={showNotesWin ? '46vh' : 'calc(100vh - 80px)'}
            zIndex={zOrder.inspector}
            onFocus={() => bringToFront('inspector')}
            onClose={() => setShowInspectorWin(false)}
          >
            <CustomizationBar
              room={room}
              analysis={analysis}
              selectedId={selectedId}
              selectedKind={selectedKind}
              onUpdateRoom={handleUpdateRoom}
              onUpdateFurniture={handleUpdateFurniture}
              onDeleteFurniture={handleDeleteFurniture}
              onDuplicateFurniture={handleDuplicateFurniture}
              onUpdateWall={handleUpdateWall}
              onDeleteWall={handleDeleteWall}
              onUpdateOpening={handleUpdateOpening}
              onDeleteOpening={handleDeleteOpening}
            />
          </DraggableWindow>
        )}

        {showNotesWin && (
          <DraggableWindow
            title="Notes & Errors"
            icon={<Compass size={13} />}
            initialX={Math.max(12, winWidth - 306)}
            anchorRight={12}
            initialY={454}
            width={294}
            maxHeight="calc(100vh - 468px)"
            zIndex={zOrder.notes}
            onFocus={() => bringToFront('notes')}
            onClose={() => setShowNotesWin(false)}
          >
            <NotesPanel
              analysis={analysis}
              activeNotesTab={activeNotesTab}
              onChangeNotesTab={setActiveNotesTab}
              onSelect={handleSelect}
            />
          </DraggableWindow>
        )}
      </div>
    </div>
  );
}

export default App;
