import React, { useState } from 'react';
import { DOOR_PRESETS, ROOM_PRESETS, WINDOW_PRESETS } from '../data/catalog';
import { FloorplanReference, RoomState, ScanReference, ToolMode } from '../types/room';
import { formatFeetInches, getWallLength } from '../engine/geometry';
import { ScrubNumberInput } from './ScrubNumberInput';
import {
  DoorOpen,
  Eye,
  EyeOff,
  Grid2X2,
  Maximize2,
  MousePointer,
  PenTool,
  Ruler,
  Search,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';

interface SceneBuildPanelProps {
  room: RoomState;
  tool: ToolMode;
  onSetTool: (tool: ToolMode) => void;
  defaultWallHeight: number;
  onChangeDefaultWallHeight: (h: number) => void;
  pendingOpeningConfig: {
    type: 'door' | 'window';
    width: number;
    height: number;
    sillHeight: number;
  };
  onChangePendingOpening: (cfg: {
    type: 'door' | 'window';
    width: number;
    height: number;
    sillHeight: number;
  }) => void;
  selectedId: string | null;
  onSelect: (id: string | null, kind: 'furniture' | 'wall' | 'opening' | 'label' | null) => void;
  onLoadPreset: (presetId: string) => void;
  onQuickRectRoom: (widthIn: number, depthIn: number, heightIn: number) => void;
  scanRef: ScanReference | null;
  onChangeScanRef: (scan: ScanReference | null) => void;
  onUpdateFloorplanRef: (fp: FloorplanReference | null) => void;
  onAddFloorSlab: () => void;
}

export const SceneBuildPanel: React.FC<SceneBuildPanelProps> = ({
  room,
  tool,
  onSetTool,
  defaultWallHeight,
  onChangeDefaultWallHeight,
  pendingOpeningConfig,
  onChangePendingOpening,
  selectedId,
  onSelect,
  onLoadPreset,
  onQuickRectRoom,
  scanRef,
  onChangeScanRef,
  onUpdateFloorplanRef,
  onAddFloorSlab,
}) => {
  const [sceneQuery, setSceneQuery] = useState('');
  const [rectW, setRectW] = useState(120);
  const [rectD, setRectD] = useState(168);

  const q = sceneQuery.trim().toLowerCase();

  return (
    <div className="scene-build-panel">
      {/* Tools */}
      <div className="tool-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <button
          type="button"
          className={`tool-btn ${tool === 'select' ? 'active' : ''}`}
          onClick={() => onSetTool('select')}
        >
          <MousePointer size={14} /> <span>Select</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${tool === 'draw_wall' ? 'active' : ''}`}
          onClick={() => onSetTool(tool === 'draw_wall' ? 'select' : 'draw_wall')}
        >
          <PenTool size={14} /> <span>Draw Wall</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${tool === 'add_door' ? 'active' : ''}`}
          onClick={() => {
            onChangePendingOpening({
              type: 'door',
              width: pendingOpeningConfig.type === 'door' ? pendingOpeningConfig.width : 32,
              height: 80,
              sillHeight: 0,
            });
            onSetTool(tool === 'add_door' ? 'select' : 'add_door');
          }}
        >
          <DoorOpen size={14} /> <span>Add Door</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${tool === 'add_window' ? 'active' : ''}`}
          onClick={() => {
            onChangePendingOpening({
              type: 'window',
              width: pendingOpeningConfig.type === 'window' ? pendingOpeningConfig.width : 48,
              height: pendingOpeningConfig.type === 'window' ? pendingOpeningConfig.height : 48,
              sillHeight: pendingOpeningConfig.type === 'window' ? pendingOpeningConfig.sillHeight : 34,
            });
            onSetTool(tool === 'add_window' ? 'select' : 'add_window');
          }}
        >
          <Grid2X2 size={14} /> <span>Window</span>
        </button>
      </div>

      <div className="tool-grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 6 }}>
        <button
          type="button"
          className={`tool-btn ${tool === 'measure' ? 'active' : ''}`}
          onClick={() => onSetTool(tool === 'measure' ? 'select' : 'measure')}
        >
          <Ruler size={14} /> <span>Measure</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${tool === 'add_text' ? 'active' : ''}`}
          onClick={() => onSetTool(tool === 'add_text' ? 'select' : 'add_text')}
        >
          <Type size={14} /> <span>Text Label</span>
        </button>
      </div>

      <button
        type="button"
        className="tool-btn"
        style={{ width: '100%', marginTop: 6, justifyContent: 'center' }}
        onClick={onAddFloorSlab}
        title="Add a resizable Floor Slab (drag corners or edges in 2D to any size)"
      >
        <Maximize2 size={14} /> <span>+ Add Floor Slab (Drag Resize)</span>
      </button>

      {/* Contextual tool config */}
      {tool === 'draw_wall' && (
        <div className="sub-config-box">
          <label>
            Wall Height (in)
            <ScrubNumberInput
              min={36}
              max={168}
              step={6}
              value={defaultWallHeight}
              onChange={(val) => onChangeDefaultWallHeight(val)}
            />
          </label>
        </div>
      )}

      {tool === 'add_door' && (
        <div className="sub-config-box">
          <div className="sub-title">Door Size</div>
          <div className="chip-row">
            {DOOR_PRESETS.map((dp) => (
              <button
                key={dp.label}
                type="button"
                className={`mini-chip ${pendingOpeningConfig.width === dp.width ? 'active' : ''}`}
                onClick={() =>
                  onChangePendingOpening({
                    type: 'door',
                    width: dp.width,
                    height: dp.height,
                    sillHeight: 0,
                  })
                }
              >
                {dp.width}&quot;
              </button>
            ))}
          </div>
          <div className="inline-2">
            <label>
              W (in)
              <ScrubNumberInput
                min={20}
                max={72}
                step={1}
                value={pendingOpeningConfig.width}
                onChange={(width) =>
                  onChangePendingOpening({ ...pendingOpeningConfig, width })
                }
              />
            </label>
            <label>
              H (in)
              <ScrubNumberInput
                min={60}
                max={108}
                step={1}
                value={pendingOpeningConfig.height}
                onChange={(height) =>
                  onChangePendingOpening({ ...pendingOpeningConfig, height })
                }
              />
            </label>
          </div>
        </div>
      )}

      {tool === 'add_window' && (
        <div className="sub-config-box">
          <div className="sub-title">Window Size</div>
          <div className="chip-row">
            {WINDOW_PRESETS.map((wp) => (
              <button
                key={wp.label}
                type="button"
                className={`mini-chip ${
                  pendingOpeningConfig.width === wp.width &&
                  pendingOpeningConfig.height === wp.height
                    ? 'active'
                    : ''
                }`}
                onClick={() =>
                  onChangePendingOpening({
                    type: 'window',
                    width: wp.width,
                    height: wp.height,
                    sillHeight: wp.sillHeight,
                  })
                }
              >
                {wp.width}×{wp.height}&quot;
              </button>
            ))}
          </div>
          <div className="inline-3">
            <label>
              W
              <ScrubNumberInput
                min={14}
                max={120}
                step={1}
                value={pendingOpeningConfig.width}
                onChange={(width) =>
                  onChangePendingOpening({ ...pendingOpeningConfig, width })
                }
              />
            </label>
            <label>
              H
              <ScrubNumberInput
                min={14}
                max={96}
                step={1}
                value={pendingOpeningConfig.height}
                onChange={(height) =>
                  onChangePendingOpening({ ...pendingOpeningConfig, height })
                }
              />
            </label>
            <label>
              Sill
              <ScrubNumberInput
                min={0}
                max={72}
                step={1}
                value={pendingOpeningConfig.sillHeight}
                onChange={(sillHeight) =>
                  onChangePendingOpening({ ...pendingOpeningConfig, sillHeight })
                }
              />
            </label>
          </div>
        </div>
      )}

      {/* Room Presets & Box Room */}
      <details className="quick-room-details" style={{ marginTop: 10 }}>
        <summary>Room Presets &amp; Box Builder</summary>
        <div className="sub-config-box" style={{ marginTop: 6 }}>
          <div className="inline-2">
            <label>
              Width (in)
              <ScrubNumberInput
                min={48}
                max={480}
                step={6}
                value={rectW}
                onChange={(val) => setRectW(val)}
              />
            </label>
            <label>
              Depth (in)
              <ScrubNumberInput
                min={48}
                max={480}
                step={6}
                value={rectD}
                onChange={(val) => setRectD(val)}
              />
            </label>
          </div>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => onQuickRectRoom(rectW, rectD, defaultWallHeight)}
          >
            Build {Math.round(rectW / 12)}&apos; × {Math.round(rectD / 12)}&apos; Room
          </button>

          <div className="preset-list">
            {ROOM_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="preset-btn"
                onClick={() => onLoadPreset(p.id)}
              >
                <strong>{p.label}</strong>
                <span>{p.subtitle}</span>
              </button>
            ))}
          </div>
        </div>
      </details>

      {/* 2D Overhead Floorplan Reference Image */}
      <details className="quick-room-details" style={{ marginTop: 6 }}>
        <summary>2D Floorplan Reference Image</summary>
        <div className="sub-config-box" style={{ marginTop: 6 }}>
          <label className="upload-btn">
            <Upload size={13} />
            <span>
              {room.floorplanRef ? 'Replace Reference Image' : 'Upload Floorplan Image'}
            </span>
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = () => {
                  const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                  if (!dataUrl) return;
                  const img = new Image();
                  img.onload = () => {
                    const ar = img.naturalWidth && img.naturalHeight
                      ? img.naturalWidth / img.naturalHeight
                      : 1;
                    const initW = 240;
                    const initD = Number((initW / ar).toFixed(1));
                    onUpdateFloorplanRef({
                      name: f.name,
                      url: dataUrl,
                      x: 60,
                      y: 84,
                      width: initW,
                      depth: initD,
                      aspectRatio: ar,
                      lockAspect: true,
                      rotation: 0,
                      opacity: 0.45,
                      visible: true,
                    });
                  };
                  img.src = dataUrl;
                };
                reader.readAsDataURL(f);
              }}
            />
          </label>

          {room.floorplanRef && (() => {
            const fp = room.floorplanRef;
            return (
              <>
                <div className="scan-file-row">
                  <span className="scan-file-name" title={fp.name}>
                    {fp.name}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    title={fp.visible ? 'Hide Reference' : 'Show Reference'}
                    onClick={() => onUpdateFloorplanRef({ ...fp, visible: !fp.visible })}
                  >
                    {fp.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Remove Floorplan Image"
                    onClick={() => onUpdateFloorplanRef(null)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={fp.lockAspect !== false}
                    onChange={(e) =>
                      onUpdateFloorplanRef({ ...fp, lockAspect: e.target.checked })
                    }
                  />
                  <span>Lock Aspect Ratio</span>
                </label>

                <div className="inline-2">
                  <label>
                    Width (in)
                    <ScrubNumberInput
                      min={12}
                      max={2400}
                      step={2}
                      value={fp.width}
                      onChange={(width) =>
                        onUpdateFloorplanRef({
                          ...fp,
                          width,
                          depth:
                            fp.lockAspect !== false && fp.aspectRatio > 0
                              ? Number((width / fp.aspectRatio).toFixed(1))
                              : fp.depth,
                        })
                      }
                    />
                  </label>
                  <label>
                    Depth (in)
                    <ScrubNumberInput
                      min={12}
                      max={2400}
                      step={2}
                      value={fp.depth}
                      onChange={(depth) =>
                        onUpdateFloorplanRef({
                          ...fp,
                          depth,
                          width:
                            fp.lockAspect !== false && fp.aspectRatio > 0
                              ? Number((depth * fp.aspectRatio).toFixed(1))
                              : fp.width,
                        })
                      }
                    />
                  </label>
                </div>

                <div className="inline-3">
                  <label>
                    Center X
                    <ScrubNumberInput
                      min={-1200}
                      max={1200}
                      step={1}
                      value={fp.x}
                      onChange={(x) => onUpdateFloorplanRef({ ...fp, x })}
                    />
                  </label>
                  <label>
                    Center Y
                    <ScrubNumberInput
                      min={-1200}
                      max={1200}
                      step={1}
                      value={fp.y}
                      onChange={(y) => onUpdateFloorplanRef({ ...fp, y })}
                    />
                  </label>
                  <label>
                    Rotate (°)
                    <ScrubNumberInput
                      min={-180}
                      max={180}
                      step={1}
                      value={fp.rotation}
                      onChange={(rotation) => onUpdateFloorplanRef({ ...fp, rotation })}
                    />
                  </label>
                </div>

                <label>
                  Opacity ({Math.round(fp.opacity * 100)}%)
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={fp.opacity}
                    onChange={(e) =>
                      onUpdateFloorplanRef({ ...fp, opacity: Number(e.target.value) })
                    }
                  />
                </label>
              </>
            );
          })()}
        </div>
      </details>

      {/* 3D Apartment Scan Reference Import */}
      <details className="quick-room-details" style={{ marginTop: 6 }}>
        <summary>3D Apartment Scan Reference</summary>
        <div className="sub-config-box" style={{ marginTop: 6 }}>
          <label className="upload-btn">
            <Upload size={13} />
            <span>{scanRef ? 'Replace .glb / .obj Scan' : 'Import .glb / .gltf / .obj Scan'}</span>
            <input
              type="file"
              accept=".obj,.glb,.gltf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (scanRef?.url?.startsWith('blob:')) {
                  URL.revokeObjectURL(scanRef.url);
                }
                const ext = f.name.toLowerCase().endsWith('.obj') ? 'obj' : 'glb';
                const url = URL.createObjectURL(f);
                onChangeScanRef({
                  name: f.name,
                  format: ext,
                  url,
                  visible: true,
                  unit: 'm',
                  scaleMultiplier: 1,
                  offsetX: 0,
                  offsetY: 0,
                  offsetZ: 0,
                  rotationY: 0,
                  opacity: 0.45,
                });
              }}
            />
          </label>

          {scanRef && (
            <>
              <div className="scan-file-row">
                <span className="scan-file-name" title={scanRef.name}>
                  {scanRef.name}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  title={scanRef.visible ? 'Hide Scan' : 'Show Scan'}
                  onClick={() => onChangeScanRef({ ...scanRef, visible: !scanRef.visible })}
                >
                  {scanRef.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
                <button
                  type="button"
                  className="icon-btn danger"
                  title="Remove Scan"
                  onClick={() => {
                    if (scanRef.url.startsWith('blob:')) URL.revokeObjectURL(scanRef.url);
                    onChangeScanRef(null);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>

              <div className="sub-title">Import Unit &amp; Scale</div>
              <div className="chip-row">
                {(['m', 'ft', 'cm', 'in'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    className={`mini-chip ${scanRef.unit === u ? 'active' : ''}`}
                    onClick={() => onChangeScanRef({ ...scanRef, unit: u })}
                  >
                    {u}
                  </button>
                ))}
              </div>

              <div className="inline-2">
                <label>
                  Size Multiplier
                  <ScrubNumberInput
                    min={0.05}
                    max={50}
                    step={0.05}
                    value={scanRef.scaleMultiplier}
                    onChange={(scaleMultiplier) =>
                      onChangeScanRef({ ...scanRef, scaleMultiplier })
                    }
                  />
                </label>
                <label>
                  Rotate (°)
                  <ScrubNumberInput
                    min={-180}
                    max={180}
                    step={1}
                    value={scanRef.rotationY}
                    onChange={(rotationY) => onChangeScanRef({ ...scanRef, rotationY })}
                  />
                </label>
              </div>

              <div className="inline-3">
                <label>
                  Offset X
                  <ScrubNumberInput
                    min={-600}
                    max={600}
                    step={1}
                    value={scanRef.offsetX}
                    onChange={(offsetX) => onChangeScanRef({ ...scanRef, offsetX })}
                  />
                </label>
                <label>
                  Offset Y
                  <ScrubNumberInput
                    min={-200}
                    max={200}
                    step={1}
                    value={scanRef.offsetY}
                    onChange={(offsetY) => onChangeScanRef({ ...scanRef, offsetY })}
                  />
                </label>
                <label>
                  Offset Z
                  <ScrubNumberInput
                    min={-600}
                    max={600}
                    step={1}
                    value={scanRef.offsetZ}
                    onChange={(offsetZ) => onChangeScanRef({ ...scanRef, offsetZ })}
                  />
                </label>
              </div>

              <label>
                Opacity ({Math.round(scanRef.opacity * 100)}%)
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={scanRef.opacity}
                  onChange={(e) =>
                    onChangeScanRef({ ...scanRef, opacity: Number(e.target.value) })
                  }
                />
              </label>
            </>
          )}
        </div>
      </details>

      {/* Kavelight-Style Scene Outliner */}
      <div className="scene-tree-wrap">
        <div className="asset-search-row" style={{ marginBottom: 6 }}>
          <Search size={12} className="search-ico" />
          <input
            type="text"
            placeholder="Search Scene..."
            value={sceneQuery}
            onChange={(e) => setSceneQuery(e.target.value)}
          />
        </div>

        <div className="scene-group-title">FURNITURE ({room.furniture.length})</div>
        <div className="scene-tree-list">
          {room.furniture
            .filter((f) => !q || f.name.toLowerCase().includes(q) || f.type.includes(q))
            .map((f) => (
              <button
                key={f.id}
                type="button"
                className={`scene-row ${selectedId === f.id ? 'active' : ''}`}
                onClick={() => onSelect(f.id, 'furniture')}
              >
                <span className="scene-dot" style={{ background: f.color || '#94a3b8' }} />
                <span className="scene-name">{f.name}</span>
                <small>
                  {f.width}×{f.depth}&quot;
                </small>
              </button>
            ))}
        </div>

        <div className="scene-group-title" style={{ marginTop: 8 }}>
          WALLS &amp; OPENINGS ({room.walls.length + room.openings.length})
        </div>
        <div className="scene-tree-list">
          {room.walls
            .filter((_w, i) => !q || `wall ${i + 1}`.includes(q))
            .map((w, idx) => (
              <button
                key={w.id}
                type="button"
                className={`scene-row ${selectedId === w.id ? 'active' : ''}`}
                onClick={() => onSelect(w.id, 'wall')}
              >
                <span className="scene-dot" style={{ background: '#cbd5e1' }} />
                <span className="scene-name">Wall {idx + 1}</span>
                <small>{formatFeetInches(getWallLength(w))}</small>
              </button>
            ))}
          {room.openings
            .filter((o) => !q || o.type.includes(q))
            .map((op) => (
              <button
                key={op.id}
                type="button"
                className={`scene-row ${selectedId === op.id ? 'active' : ''}`}
                onClick={() => onSelect(op.id, 'opening')}
              >
                <span
                  className="scene-dot"
                  style={{ background: op.type === 'window' ? '#38bdf8' : '#f59e0b' }}
                />
                <span className="scene-name">
                  {op.type === 'door' ? 'Door' : 'Window'} ({op.width}×{op.height}&quot;)
                </span>
              </button>
            ))}
          {(room.labels ?? []).length > 0 && (
            <>
              <div className="scene-group-title" style={{ marginTop: 8 }}>
                LABELS ({(room.labels ?? []).length})
              </div>
              {(room.labels ?? []).map((lbl) => (
                <button
                  key={lbl.id}
                  type="button"
                  className={`scene-row ${selectedId === lbl.id ? 'active' : ''}`}
                  onClick={() => onSelect(lbl.id, 'label')}
                >
                  <span className="scene-dot" style={{ background: lbl.color || '#0a84ff' }} />
                  <span className="scene-name">{lbl.text}</span>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
