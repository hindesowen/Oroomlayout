import React, { useState } from 'react';
import { DOOR_PRESETS, ROOM_PRESETS, WINDOW_PRESETS } from '../data/catalog';
import { RoomState, ToolMode } from '../types/room';
import { formatFeetInches, getWallLength } from '../engine/geometry';
import {
  DoorOpen,
  Grid2X2,
  MousePointer,
  PenTool,
  Ruler,
  Search,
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
  onSelect: (id: string | null, kind: 'furniture' | 'wall' | 'opening' | null) => void;
  onLoadPreset: (presetId: string) => void;
  onQuickRectRoom: (widthIn: number, depthIn: number, heightIn: number) => void;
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

      <button
        type="button"
        className={`tool-btn ${tool === 'measure' ? 'active' : ''}`}
        style={{ width: '100%', marginTop: 6, justifyContent: 'center' }}
        onClick={() => onSetTool(tool === 'measure' ? 'select' : 'measure')}
      >
        <Ruler size={14} /> <span>Measure Tool (Leave Markings)</span>
      </button>

      {/* Contextual tool config */}
      {tool === 'draw_wall' && (
        <div className="sub-config-box">
          <label>
            Wall Height (in)
            <input
              type="number"
              min={36}
              max={168}
              step={6}
              value={defaultWallHeight}
              onChange={(e) => onChangeDefaultWallHeight(Math.max(36, Number(e.target.value) || 96))}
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
              <input
                type="number"
                min={20}
                max={72}
                value={pendingOpeningConfig.width}
                onChange={(e) =>
                  onChangePendingOpening({
                    ...pendingOpeningConfig,
                    width: Math.max(18, Number(e.target.value) || 32),
                  })
                }
              />
            </label>
            <label>
              H (in)
              <input
                type="number"
                min={60}
                max={108}
                value={pendingOpeningConfig.height}
                onChange={(e) =>
                  onChangePendingOpening({
                    ...pendingOpeningConfig,
                    height: Math.max(60, Number(e.target.value) || 80),
                  })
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
              <input
                type="number"
                min={14}
                max={120}
                value={pendingOpeningConfig.width}
                onChange={(e) =>
                  onChangePendingOpening({
                    ...pendingOpeningConfig,
                    width: Math.max(12, Number(e.target.value) || 36),
                  })
                }
              />
            </label>
            <label>
              H
              <input
                type="number"
                min={14}
                max={96}
                value={pendingOpeningConfig.height}
                onChange={(e) =>
                  onChangePendingOpening({
                    ...pendingOpeningConfig,
                    height: Math.max(12, Number(e.target.value) || 48),
                  })
                }
              />
            </label>
            <label>
              Sill
              <input
                type="number"
                min={0}
                max={72}
                value={pendingOpeningConfig.sillHeight}
                onChange={(e) =>
                  onChangePendingOpening({
                    ...pendingOpeningConfig,
                    sillHeight: Math.max(0, Number(e.target.value) || 0),
                  })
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
              <input
                type="number"
                min={60}
                max={480}
                step={6}
                value={rectW}
                onChange={(e) => setRectW(Math.max(48, Number(e.target.value) || 120))}
              />
            </label>
            <label>
              Depth (in)
              <input
                type="number"
                min={60}
                max={480}
                step={6}
                value={rectD}
                onChange={(e) => setRectD(Math.max(48, Number(e.target.value) || 168))}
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
        </div>
      </div>
    </div>
  );
};
