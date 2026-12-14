import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AtmosphereSettings,
  DiagnosticNote,
  FeatureNote,
  FloorplanReference,
  FurnitureCatalogItem,
  FurnitureItem,
  MeasureMark,
  Opening,
  OverheadLabel,
  RoomState,
  ScanReference,
  SnapIncrement,
  ToolMode,
  ViewMode,
  Wall,
} from './types/room';
import { ROOM_PRESETS } from './data/catalog';
import { analyzeRoom } from './engine/analyzer';
import {
  decodeRoomShareHash,
  encodeRoomShareHash,
  fetchGistRoom,
  fetchRepoSharedRoom,
  getActiveGistIdFromUrl,
  getLastGistId,
  getSavedGitHubToken,
} from './engine/sync';
import { Canvas2D } from './components/Canvas2D';
import { Viewport3D } from './components/Viewport3D';
import { DraggableWindow } from './components/DraggableWindow';
import { SceneBuildPanel } from './components/SceneBuildPanel';
import { AssetBrowser } from './components/AssetBrowser';
import { CustomizationBar } from './components/CustomizationBar';
import { NotesPanel } from './components/NotesPanel';
import { AtmospherePanel } from './components/AtmospherePanel';
import { SyncModal } from './components/SyncModal';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Cloud,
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
  Type,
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
  const [selectedKind, setSelectedKind] = useState<
    'furniture' | 'wall' | 'opening' | 'label' | null
  >(() => (room.furniture[0] ? 'furniture' : null));
  const [activeNotesTab, setActiveNotesTab] = useState<
    'all' | 'problem' | 'feng_shui' | 'requests'
  >('all');

  const [scanRef, setScanRef] = useState<ScanReference | null>(null);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [activeGistId, setActiveGistId] = useState<string | null>(
    () => getActiveGistIdFromUrl() || getLastGistId() || null
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const lastSyncedRef = useRef<string | null>(null);

  const [winWidth, setWinWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );
  const isMobile = winWidth <= 768;
  const [mobileSheet, setMobileSheet] = useState<
    null | 'scene' | 'assets' | 'inspector' | 'notes'
  >(null);

  useEffect(() => {
    const onResize = () => setWinWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (isMobile && viewMode === 'split') {
      setViewMode('2d');
    }
  }, [isMobile, viewMode]);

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

  // Universal startup load from #layout= share hash, ?gist= cloud room, or repo shared-room.json
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const hashRoom = await decodeRoomShareHash(window.location.hash);
      if (!cancelled && hashRoom) {
        setRoom(hashRoom);
        return;
      }

      const urlGist = getActiveGistIdFromUrl();
      if (urlGist) {
        try {
          const res = await fetchGistRoom(urlGist, getSavedGitHubToken());
          if (!cancelled && res?.room) {
            setRoom(res.room);
            setActiveGistId(urlGist);
            setLastSyncedAt(res.updatedAt);
            lastSyncedRef.current = res.updatedAt;
            return;
          }
        } catch {
          // fall back
        }
      }

      // If arriving fresh without local storage or share link, try ./shared-room.json
      const hasLocal = Boolean(localStorage.getItem(STORAGE_KEY));
      if (!hasLocal) {
        const repoRoom = await fetchRepoSharedRoom();
        if (!cancelled && repoRoom) {
          setRoom(repoRoom);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll live GitHub Gist room every 5 seconds for cross-device collaboration
  useEffect(() => {
    if (!activeGistId) return;
    const poll = async () => {
      try {
        const res = await fetchGistRoom(activeGistId, getSavedGitHubToken());
        if (res?.room && res.updatedAt && res.updatedAt !== lastSyncedRef.current) {
          lastSyncedRef.current = res.updatedAt;
          setLastSyncedAt(res.updatedAt);
          setRoom(res.room);
        }
      } catch {
        // silent retry on transient network error
      }
    };
    const timer = setInterval(poll, 5000);
    return () => clearInterval(timer);
  }, [activeGistId]);

  // Keep URL hash updated gently when sharing via link (so copying the URL works across devices)
  useEffect(() => {
    if (activeGistId) return;
    const t = setTimeout(async () => {
      if (!window.location.hash.includes('layout=')) return;
      const { hash } = await encodeRoomShareHash(room);
      window.history.replaceState(null, '', hash);
    }, 1000);
    return () => clearTimeout(t);
  }, [room, activeGistId]);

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
    (id: string | null, kind: 'furniture' | 'wall' | 'opening' | 'label' | null) => {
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

  const handleAddLabel = useCallback(
    (x: number, y: number) => {
      const lbl: OverheadLabel = {
        id: makeId('lbl'),
        x,
        y,
        text: 'Room Zone',
        fontSize: 7,
        color: '#0f172a',
      };
      commitRoom((prev) => ({ ...prev, labels: [...(prev.labels ?? []), lbl] }));
      setSelectedId(lbl.id);
      setSelectedKind('label');
      if (isMobile) setMobileSheet('inspector');
      else setShowInspectorWin(true);
    },
    [commitRoom, isMobile]
  );

  const handleUpdateLabel = useCallback((id: string, patch: Partial<OverheadLabel>) => {
    setRoom((prev) => ({
      ...prev,
      labels: (prev.labels ?? []).map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  }, []);

  const handleDeleteLabel = useCallback(
    (id: string) => {
      commitRoom((prev) => ({
        ...prev,
        labels: (prev.labels ?? []).filter((l) => l.id !== id),
      }));
      if (selectedId === id) {
        setSelectedId(null);
        setSelectedKind(null);
      }
    },
    [commitRoom, selectedId]
  );

  const handleAddFeatureNote = useCallback(
    (text: string) => {
      const note: FeatureNote = {
        id: makeId('req'),
        text,
        done: false,
        createdAt: Date.now(),
      };
      commitRoom((prev) => ({
        ...prev,
        featureNotes: [note, ...(prev.featureNotes ?? [])],
      }));
    },
    [commitRoom]
  );

  const handleToggleFeatureNote = useCallback(
    (id: string) => {
      commitRoom((prev) => ({
        ...prev,
        featureNotes: (prev.featureNotes ?? []).map((n) =>
          n.id === id ? { ...n, done: !n.done } : n
        ),
      }));
    },
    [commitRoom]
  );

  const handleDeleteFeatureNote = useCallback(
    (id: string) => {
      commitRoom((prev) => ({
        ...prev,
        featureNotes: (prev.featureNotes ?? []).filter((n) => n.id !== id),
      }));
    },
    [commitRoom]
  );

  const handleUpdateFloorplanRef = useCallback((floorplanRef: FloorplanReference | null) => {
    setRoom((prev) => ({ ...prev, floorplanRef }));
  }, []);

  const handleAddFloorSlab = useCallback(() => {
    let cx = 60;
    let cy = 84;
    let w = 144;
    let d = 144;
    if (room.walls.length > 0) {
      const xs = room.walls.flatMap((wl) => [wl.x1, wl.x2]);
      const ys = room.walls.flatMap((wl) => [wl.y1, wl.y2]);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      cx = Math.round((minX + maxX) / 2);
      cy = Math.round((minY + maxY) / 2);
      w = Math.max(48, Math.round(maxX - minX));
      d = Math.max(48, Math.round(maxY - minY));
    }
    const existingCount = room.furniture.filter((f) => f.type === 'floor_pad').length;
    const item: FurnitureItem = {
      id: makeId('flr'),
      type: 'floor_pad',
      name: existingCount === 0 ? 'Apartment Floor' : `Floor Slab ${existingCount + 1}`,
      x: cx,
      y: cy,
      width: w,
      depth: d,
      height: 0.4,
      elevation: 0,
      rotation: 0,
      color: '#ffffff',
      secondaryColor: '#c8a882',
      woodTexture: true,
      variant: 'planks',
    };
    commitRoom((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
    setSelectedId(item.id);
    setSelectedKind('furniture');
    setTool('select');
    if (isMobile) setMobileSheet(null);
    else setShowInspectorWin(true);
  }, [room.walls, room.furniture, commitRoom, isMobile]);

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
        tvSize?: number;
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
        frameColor: spec.defaultFrameColor,
        pillowColor: spec.defaultPillowColor,
        tvSize: preset?.tvSize ?? spec.defaultTvSize,
        woodTexture: spec.defaultWoodTexture,
        variant,
        showAccents: spec.type === 'dining_table' ? false : true,
        lightEnabled: spec.defaultLightEnabled,
        lightIntensity: spec.defaultLightIntensity,
        lightColor: spec.defaultLightColor,
      };
      commitRoom((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelectedId(item.id);
      setSelectedKind('furniture');
      if (isMobile) setMobileSheet(null);
      else setShowInspectorWin(true);
      setTool('select');
    },
    [room.walls, room.furniture.length, commitRoom, isMobile]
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
        else if (selectedKind === 'label' && selectedId) handleDeleteLabel(selectedId);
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
    handleDeleteLabel,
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

  const effectiveViewMode: ViewMode = isMobile && viewMode === 'split' ? '2d' : viewMode;

  return (
    <div className={`app-shell ${isMobile ? 'is-mobile' : ''}`}>
      {/* Kavelight-Style Floating Top Bar */}
      <header className="topbar">
        <div className="toolbar-group">
          <div className="brand">
            <span className="brand-dot" />
            <span>RoomCraft</span>
          </div>
          {!isMobile && (
            <input
              className="room-title-input"
              type="text"
              value={room.name}
              onChange={(e) => setRoom((prev) => ({ ...prev, name: e.target.value }))}
              aria-label="Room name"
            />
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={handleUndo}
            disabled={history.length === 0}
            title="Undo (Cmd/Ctrl+Z)"
          >
            <Undo2 size={14} />
          </button>
          {!isMobile && (
            <>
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
            </>
          )}
        </div>

        {/* Snap + Measure + Atmosphere (hidden on compact mobile phones) */}
        {!isMobile && (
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
              className={`toggle-chip ${tool === 'add_text' ? 'active' : ''}`}
              onClick={() => setTool(tool === 'add_text' ? 'select' : 'add_text')}
              title="Add Text Label to overhead plan"
            >
              <Type size={13} />
              <span>Text</span>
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
        )}

        {/* View Mode + Kavelight Panel Launchers */}
        <div className="toolbar-group">
          <div className="view-tabs">
            <button
              type="button"
              className={effectiveViewMode === '2d' ? 'active' : ''}
              onClick={() => setViewMode('2d')}
            >
              <Layers size={13} /> {isMobile ? '2D' : 'Overhead'}
            </button>
            {!isMobile && (
              <button
                type="button"
                className={effectiveViewMode === 'split' ? 'active' : ''}
                onClick={() => setViewMode('split')}
              >
                <Columns2 size={13} /> Split
              </button>
            )}
            <button
              type="button"
              className={effectiveViewMode === '3d' ? 'active' : ''}
              onClick={() => setViewMode('3d')}
            >
              <Box size={13} /> 3D
            </button>
          </div>

          <button
            type="button"
            className={`toggle-chip ${activeGistId ? 'active' : ''}`}
            onClick={() => setShowSyncModal(true)}
            title="Live Cross-Device Sync & Shareable Link"
          >
            <Cloud size={13} />
            <span>{isMobile ? 'Sync' : activeGistId ? 'Live Sync' : 'Share'}</span>
          </button>

          {!isMobile && (
            <>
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
            </>
          )}
        </div>
      </header>

      {/* Full-bleed 2D / 3D Stage */}
      <div className="workspace-body">
        <main className="center-stage">
          {(effectiveViewMode === '2d' || effectiveViewMode === 'split') && (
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
                safeInsets={
                  isMobile
                    ? { left: 10, right: 10, top: 56, bottom: 72 }
                    : {
                        left: showSceneWin ? 268 : 16,
                        right:
                          effectiveViewMode === '2d' && (showInspectorWin || showNotesWin)
                            ? 310
                            : 16,
                        top: 66,
                        bottom: 18,
                      }
                }
                onSelect={handleSelect}
                onUpdateFurniture={handleUpdateFurniture}
                onUpdateWall={handleUpdateWall}
                onUpdateOpening={handleUpdateOpening}
                onAddWall={handleAddWall}
                onAddOpening={handleAddOpening}
                onAddLabel={handleAddLabel}
                onUpdateLabel={handleUpdateLabel}
                onAddMeasurement={handleAddMeasurement}
                onDeleteMeasurement={handleDeleteMeasurement}
                onClearMeasurements={handleClearMeasurements}
                onFinishTool={() => setTool('select')}
              />
            </div>
          )}

          {effectiveViewMode === 'split' && <div className="pane-divider" />}

          {(effectiveViewMode === '3d' || effectiveViewMode === 'split') && (
            <div className="pane-3d">
              <Viewport3D
                room={room}
                analysis={analysis}
                atmosphere={atmosphere}
                onChangeAtmosphere={(patch) => setAtmosphere((prev) => ({ ...prev, ...patch }))}
                selectedId={selectedId}
                selectedKind={selectedKind === 'label' ? null : selectedKind}
                scanRef={scanRef}
                safeInsets={
                  isMobile
                    ? { left: 10, right: 10, top: 56, bottom: 72 }
                    : {
                        left: effectiveViewMode === '3d' && showSceneWin ? 268 : 16,
                        right: showInspectorWin || showNotesWin ? 310 : 16,
                        top: 66,
                        bottom: 18,
                      }
                }
                onSelect={handleSelect}
              />
            </div>
          )}

          {/* Floating Problem / Feng Shui Alert Pop-ups (desktop only when Notes panel is visible) */}
          {!isMobile && showNotesWin && popups.length > 0 && (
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

        {/* Desktop Freely Movable Floating Panels */}
        {!isMobile && showSceneWin && (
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
              scanRef={scanRef}
              onChangeScanRef={setScanRef}
              onUpdateFloorplanRef={handleUpdateFloorplanRef}
              onAddFloorSlab={handleAddFloorSlab}
            />
          </DraggableWindow>
        )}

        {!isMobile && showAssetsWin && (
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

        {!isMobile && showAtmosphereWin && (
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

        {!isMobile && showInspectorWin && (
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
              onUpdateLabel={handleUpdateLabel}
              onDeleteLabel={handleDeleteLabel}
            />
          </DraggableWindow>
        )}

        {!isMobile && showNotesWin && (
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
              featureNotes={room.featureNotes ?? []}
              onAddFeatureNote={handleAddFeatureNote}
              onToggleFeatureNote={handleToggleFeatureNote}
              onDeleteFeatureNote={handleDeleteFeatureNote}
            />
          </DraggableWindow>
        )}

        {/* Simplified Mobile Dock & Single Compact Bottom Drawer */}
        {isMobile && (
          <>
            {mobileSheet && (
              <div className="mobile-drawer glass-card">
                <div className="mobile-drawer-head">
                  <strong>
                    {mobileSheet === 'assets'
                      ? 'Add Item'
                      : mobileSheet === 'scene'
                      ? 'Walls, Labels & 3D Scan'
                      : mobileSheet === 'inspector'
                      ? 'Customize Selected'
                      : 'Notes & Feature Requests'}
                  </strong>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setMobileSheet(null)}
                    aria-label="Close drawer"
                  >
                    <X size={15} />
                  </button>
                </div>
                <div className="mobile-drawer-body">
                  {mobileSheet === 'assets' && (
                    <AssetBrowser onAddFurniture={handleAddFurniture} />
                  )}
                  {mobileSheet === 'scene' && (
                    <SceneBuildPanel
                      room={room}
                      tool={tool}
                      onSetTool={(t) => {
                        setTool(t);
                        if (t !== 'select') setMobileSheet(null);
                      }}
                      defaultWallHeight={defaultWallHeight}
                      onChangeDefaultWallHeight={setDefaultWallHeight}
                      pendingOpeningConfig={pendingOpeningConfig}
                      onChangePendingOpening={setPendingOpeningConfig}
                      selectedId={selectedId}
                      onSelect={handleSelect}
                      onLoadPreset={handleLoadPreset}
                      onQuickRectRoom={handleQuickRectRoom}
                      scanRef={scanRef}
                      onChangeScanRef={setScanRef}
                      onUpdateFloorplanRef={handleUpdateFloorplanRef}
                      onAddFloorSlab={handleAddFloorSlab}
                    />
                  )}
                  {mobileSheet === 'inspector' && (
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
                      onUpdateLabel={handleUpdateLabel}
                      onDeleteLabel={handleDeleteLabel}
                    />
                  )}
                  {mobileSheet === 'notes' && (
                    <NotesPanel
                      analysis={analysis}
                      activeNotesTab={activeNotesTab}
                      onChangeNotesTab={setActiveNotesTab}
                      onSelect={(id, kind) => {
                        handleSelect(id, kind);
                        setMobileSheet(null);
                      }}
                      featureNotes={room.featureNotes ?? []}
                      onAddFeatureNote={handleAddFeatureNote}
                      onToggleFeatureNote={handleToggleFeatureNote}
                      onDeleteFeatureNote={handleDeleteFeatureNote}
                    />
                  )}
                </div>
              </div>
            )}

            <nav className="mobile-dock" aria-label="Mobile controls">
              <button
                type="button"
                className={mobileSheet === 'assets' ? 'active' : ''}
                onClick={() => setMobileSheet((s) => (s === 'assets' ? null : 'assets'))}
              >
                <Plus size={16} />
                <span>Add</span>
              </button>
              <button
                type="button"
                className={mobileSheet === 'scene' ? 'active' : ''}
                onClick={() => setMobileSheet((s) => (s === 'scene' ? null : 'scene'))}
              >
                <PanelLeft size={16} />
                <span>Build</span>
              </button>
              <button
                type="button"
                className={mobileSheet === 'inspector' ? 'active' : ''}
                onClick={() => setMobileSheet((s) => (s === 'inspector' ? null : 'inspector'))}
              >
                <SlidersHorizontal size={16} />
                <span>Edit</span>
              </button>
              <button
                type="button"
                className={mobileSheet === 'notes' ? 'active' : ''}
                onClick={() => setMobileSheet((s) => (s === 'notes' ? null : 'notes'))}
              >
                <Compass size={16} />
                <span>Notes</span>
              </button>
            </nav>
          </>
        )}

        {showSyncModal && (
          <SyncModal
            room={room}
            activeGistId={activeGistId}
            lastSyncedAt={lastSyncedAt}
            onClose={() => setShowSyncModal(false)}
            onApplySyncedRoom={(next, gistId, updatedAt) => {
              setRoom(next);
              if (gistId) setActiveGistId(gistId);
              if (updatedAt) {
                setLastSyncedAt(updatedAt);
                lastSyncedRef.current = updatedAt;
              }
            }}
            onSetActiveGist={(gistId, updatedAt) => {
              setActiveGistId(gistId);
              if (updatedAt !== undefined) {
                setLastSyncedAt(updatedAt);
                lastSyncedRef.current = updatedAt;
              }
            }}
          />
        )}
      </div>
    </div>
  );
}

export default App;
