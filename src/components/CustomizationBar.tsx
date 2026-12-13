import React, { useState } from 'react';
import { FurnitureItem, Opening, RoomState, Wall } from '../types/room';
import { AnalysisResult } from '../engine/analyzer';
import { FURNITURE_CATALOG } from '../data/catalog';
import {
  formatFeetInches,
  formatShortInches,
  getWallLength,
  getWallVectors,
  roundClean,
} from '../engine/geometry';
import {
  Copy,
  FlipHorizontal,
  ImagePlus,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';

interface CustomizationBarProps {
  room: RoomState;
  analysis: AnalysisResult;
  selectedId: string | null;
  selectedKind: 'furniture' | 'wall' | 'opening' | null;
  onUpdateRoom: (patch: Partial<RoomState>) => void;
  onUpdateFurniture: (id: string, patch: Partial<FurnitureItem>) => void;
  onDeleteFurniture: (id: string) => void;
  onDuplicateFurniture: (id: string) => void;
  onUpdateWall: (id: string, patch: Partial<Wall>) => void;
  onDeleteWall: (id: string) => void;
  onUpdateOpening: (id: string, patch: Partial<Opening>) => void;
  onDeleteOpening: (id: string) => void;
}

const VARIANT_OPTIONS: Record<string, Array<{ id: string; label: string }>> = {
  couch: [
    { id: 'loveseat', label: 'Loveseat' },
    { id: 'straight', label: '3-Seat' },
    { id: 'l_left', label: 'L-Left' },
    { id: 'l_right', label: 'L-Right' },
  ],
  bed: [
    { id: 'standard', label: 'Standard' },
    { id: 'bunk', label: 'Bunk Bed' },
  ],
  coffee_table: [
    { id: 'rect', label: 'Rect' },
    { id: 'round', label: 'Round' },
    { id: 'oval', label: 'Oval' },
    { id: 'square', label: 'Square' },
    { id: 'hex', label: 'Hexagon' },
  ],
  side_table: [
    { id: 'round', label: 'Round' },
    { id: 'square', label: 'Square' },
    { id: 'half_moon', label: 'Half-Moon' },
  ],
  dining_table: [
    { id: 'round', label: 'Round' },
    { id: 'oval', label: 'Oval' },
    { id: 'square', label: 'Square' },
    { id: 'rect', label: 'Rect' },
  ],
  floor_lamp: [
    { id: 'shade', label: 'Shade' },
    { id: 'arc', label: 'Arc' },
  ],
  lone_light: [
    { id: 'orb', label: 'Orb' },
    { id: 'sconce', label: 'Sconce' },
  ],
  custom_block: [
    { id: 'box', label: 'Box' },
    { id: 'cylinder', label: 'Cylinder' },
    { id: 'sphere', label: 'Sphere' },
    { id: 'arch', label: 'Arch' },
    { id: 'l_block', label: 'L-Block' },
    { id: 'wedge', label: 'Wedge' },
  ],
  tv_console: [
    { id: 'standing_tv', label: 'With TV' },
    { id: 'console_only', label: 'Console Only' },
  ],
  bookshelf: [
    { id: 'empty', label: 'Empty' },
    { id: 'styled', label: 'Styled' },
  ],
  empty_wall_shelf: [
    { id: 'empty', label: 'Empty' },
    { id: 'styled', label: 'Styled' },
  ],
  kitchen_counter: [
    { id: 'sink', label: 'Sink' },
    { id: 'plain', label: 'Plain' },
    { id: 'island', label: 'Island' },
  ],
  chair: [
    { id: 'stool', label: 'Stool' },
    { id: 'task', label: 'Task' },
    { id: 'armchair', label: 'Armchair' },
  ],
  laundry_bin: [
    { id: 'rect', label: 'Rect' },
    { id: 'round', label: 'Round' },
  ],
  rug: [
    { id: 'patterned', label: 'Patterned' },
    { id: 'solid', label: 'Solid' },
  ],
};

function readImageUpload(file: File, cb: (dataUrl: string) => void) {
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      cb(reader.result);
    }
  };
  reader.readAsDataURL(file);
}

export const CustomizationBar: React.FC<CustomizationBarProps> = ({
  room,
  analysis,
  selectedId,
  selectedKind,
  onUpdateRoom,
  onUpdateFurniture,
  onDeleteFurniture,
  onDuplicateFurniture,
  onUpdateWall,
  onDeleteWall,
  onUpdateOpening,
  onDeleteOpening,
}) => {
  const [showAllClearances, setShowAllClearances] = useState(false);

  const selectedFurniture =
    selectedKind === 'furniture'
      ? room.furniture.find((f) => f.id === selectedId) ?? null
      : null;
  const selectedWall =
    selectedKind === 'wall' ? room.walls.find((w) => w.id === selectedId) ?? null : null;
  const selectedOpening =
    selectedKind === 'opening'
      ? room.openings.find((o) => o.id === selectedId) ?? null
      : null;

  const selectedClearances = selectedFurniture
    ? analysis.clearancesByItem[selectedFurniture.id] ?? []
    : [];

  // Default Room Surface Customization when nothing is selected
  if (!selectedFurniture && !selectedWall && !selectedOpening) {
    return (
      <div className="inspector-body">
        <div className="sub-title">Room Surface Customization</div>
        <label>
          Room Name
          <input
            className="name-input"
            type="text"
            value={room.name}
            onChange={(e) => onUpdateRoom({ name: e.target.value })}
          />
        </label>

        <div className="color-row">
          <span>Floor Tint / Overhead Tone</span>
          <input
            type="color"
            value={room.floorColor || '#ffffff'}
            onChange={(e) => onUpdateRoom({ floorColor: e.target.value })}
          />
        </div>

        <div className="upload-row">
          <label className="upload-btn">
            <ImagePlus size={13} />
            <span>{room.floorImage ? 'Change Floor Image' : 'Upload Floor Texture'}</span>
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readImageUpload(f, (url) => onUpdateRoom({ floorImage: url }));
              }}
            />
          </label>
          {room.floorImage && (
            <button
              type="button"
              className="icon-btn"
              title="Clear Floor Texture"
              onClick={() => onUpdateRoom({ floorImage: undefined })}
            >
              <X size={13} />
            </button>
          )}
        </div>

        <p className="muted-tip">
          Select any item, wall, door, or window to customize dimensions, shapes, colors, or upload custom wallpaper / bed sheets / rug patterns.
        </p>
      </div>
    );
  }

  if (selectedFurniture) {
    const cat = FURNITURE_CATALOG.find((c) => c.type === selectedFurniture.type);
    const variants = VARIANT_OPTIONS[selectedFurniture.type];
    const imageLabel =
      selectedFurniture.type === 'bed'
        ? 'Sheet / Duvet Image'
        : selectedFurniture.type === 'rug'
        ? 'Rug Pattern Image'
        : selectedFurniture.type === 'tv_console'
        ? 'TV Screen Image'
        : 'Custom Texture / Fabric';

    return (
      <div className="inspector-body">
        <div className="inspector-title-row">
          <input
            className="name-input"
            type="text"
            value={selectedFurniture.name}
            onChange={(e) =>
              onUpdateFurniture(selectedFurniture.id, { name: e.target.value })
            }
          />
          <button
            type="button"
            className="icon-btn"
            title="Duplicate"
            onClick={() => onDuplicateFurniture(selectedFurniture.id)}
          >
            <Copy size={14} />
          </button>
          <button
            type="button"
            className="icon-btn danger"
            title="Delete"
            onClick={() => onDeleteFurniture(selectedFurniture.id)}
          >
            <Trash2 size={14} />
          </button>
        </div>

        {/* Shape / Layout Variants */}
        {variants && (
          <div>
            <div className="sub-title" style={{ marginBottom: 4 }}>
              Shape / Layout
            </div>
            <div className="chip-row">
              {variants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={`mini-chip ${
                    (selectedFurniture.variant || cat?.defaultVariant) === v.id ? 'active' : ''
                  }`}
                  onClick={() => {
                    const patch: Partial<FurnitureItem> = { variant: v.id };
                    if (selectedFurniture.type === 'couch') {
                      if (v.id === 'l_left' || v.id === 'l_right') {
                        patch.width = Math.max(selectedFurniture.width, 94);
                        patch.depth = Math.max(selectedFurniture.depth, 62);
                      } else if (v.id === 'loveseat') {
                        patch.width = 60;
                        patch.depth = 35;
                      } else {
                        patch.width = 84;
                        patch.depth = 36;
                      }
                    }
                    onUpdateFurniture(selectedFurniture.id, patch);
                  }}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Size Presets (hide when presets duplicate shape morph buttons) */}
        {cat?.presets &&
          selectedFurniture.type !== 'custom_block' &&
          selectedFurniture.type !== 'floor_lamp' &&
          selectedFurniture.type !== 'lone_light' &&
          selectedFurniture.type !== 'coffee_table' &&
          selectedFurniture.type !== 'side_table' &&
          selectedFurniture.type !== 'dining_table' && (
          <div className="chip-row">
            {cat.presets.map((pr) => (
              <button
                key={pr.label}
                type="button"
                className={`mini-chip ${
                  selectedFurniture.width === pr.width &&
                  selectedFurniture.depth === pr.depth &&
                  (!pr.variant || selectedFurniture.variant === pr.variant)
                    ? 'active'
                    : ''
                }`}
                onClick={() =>
                  onUpdateFurniture(selectedFurniture.id, {
                    width: pr.width,
                    depth: pr.depth,
                    height: pr.height,
                    elevation: pr.elevation ?? selectedFurniture.elevation,
                    variant: pr.variant ?? selectedFurniture.variant,
                    name:
                      selectedFurniture.type === 'bed'
                        ? pr.label.split(' ')[0] + ` ${pr.width}×${pr.depth}"`
                        : selectedFurniture.name,
                  })
                }
              >
                {pr.label.split(' ')[0]}
              </button>
            ))}
          </div>
        )}

        <div className="inline-3">
          <label>
            Width (in)
            <input
              type="number"
              min={6}
              max={240}
              step={0.5}
              value={selectedFurniture.width}
              onChange={(e) =>
                onUpdateFurniture(selectedFurniture.id, {
                  width: Math.max(6, Number(e.target.value) || 12),
                })
              }
            />
          </label>
          <label>
            Depth (in)
            <input
              type="number"
              min={6}
              max={240}
              step={0.5}
              value={selectedFurniture.depth}
              onChange={(e) =>
                onUpdateFurniture(selectedFurniture.id, {
                  depth: Math.max(6, Number(e.target.value) || 12),
                })
              }
            />
          </label>
          <label>
            Height (in)
            <input
              type="number"
              min={1}
              max={140}
              step={1}
              value={selectedFurniture.height}
              onChange={(e) =>
                onUpdateFurniture(selectedFurniture.id, {
                  height: Math.max(1, Number(e.target.value) || 24),
                })
              }
            />
          </label>
        </div>

        <div className="inline-2">
          <label>
            X Center (in)
            <input
              type="number"
              step={0.25}
              value={selectedFurniture.x}
              onChange={(e) =>
                onUpdateFurniture(selectedFurniture.id, { x: Number(e.target.value) || 0 })
              }
            />
          </label>
          <label>
            Y Center (in)
            <input
              type="number"
              step={0.25}
              value={selectedFurniture.y}
              onChange={(e) =>
                onUpdateFurniture(selectedFurniture.id, { y: Number(e.target.value) || 0 })
              }
            />
          </label>
        </div>

        {(selectedFurniture.type === 'clothes_shelf' ||
          selectedFurniture.type === 'empty_wall_shelf' ||
          selectedFurniture.type === 'custom_block' ||
          selectedFurniture.type === 'ceiling_light' ||
          selectedFurniture.type === 'pendant_light' ||
          selectedFurniture.type === 'lone_light' ||
          (selectedFurniture.elevation ?? 0) > 0) && (
          <div className="inline-2">
            <label>
              Elevation / Mount (in)
              <input
                type="number"
                min={0}
                max={120}
                step={1}
                value={selectedFurniture.elevation ?? 0}
                onChange={(e) =>
                  onUpdateFurniture(selectedFurniture.id, {
                    elevation: Math.max(0, Number(e.target.value) || 0),
                  })
                }
              />
            </label>
            <div className="mount-hint-box">
              <small>Top at</small>
              <strong>
                {(selectedFurniture.elevation ?? 0) + selectedFurniture.height}&quot;
              </strong>
            </div>
          </div>
        )}

        <div className="rotation-row">
          <label style={{ flex: 1 }}>
            Rotation ({Math.round(selectedFurniture.rotation)}°)
            <input
              type="range"
              min={0}
              max={359}
              step={1}
              value={selectedFurniture.rotation}
              onChange={(e) =>
                onUpdateFurniture(selectedFurniture.id, { rotation: Number(e.target.value) })
              }
            />
          </label>
          <button
            type="button"
            className="secondary-btn compact"
            onClick={() =>
              onUpdateFurniture(selectedFurniture.id, {
                rotation: (selectedFurniture.rotation + 90) % 360,
              })
            }
          >
            <RotateCw size={13} /> 90°
          </button>
        </div>

        {/* Light Emitter Controls */}
        {(selectedFurniture.type === 'ceiling_light' ||
          selectedFurniture.type === 'floor_lamp' ||
          selectedFurniture.type === 'pendant_light' ||
          selectedFurniture.type === 'lone_light' ||
          selectedFurniture.type === 'bedside_table') && (
          <div className="custom-style-box">
            <div className="inline-2" style={{ alignItems: 'center' }}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={selectedFurniture.lightEnabled !== false}
                  onChange={(e) =>
                    onUpdateFurniture(selectedFurniture.id, { lightEnabled: e.target.checked })
                  }
                />
                <span>Light On</span>
              </label>
              <div className="color-row">
                <span>Bulb Color</span>
                <input
                  type="color"
                  value={selectedFurniture.lightColor || '#ffe4b5'}
                  onChange={(e) =>
                    onUpdateFurniture(selectedFurniture.id, { lightColor: e.target.value })
                  }
                />
              </div>
            </div>
            <label>
              Brightness ({(selectedFurniture.lightIntensity ?? 1.5).toFixed(1)})
              <input
                type="range"
                min={0.2}
                max={3.5}
                step={0.1}
                value={selectedFurniture.lightIntensity ?? 1.5}
                onChange={(e) =>
                  onUpdateFurniture(selectedFurniture.id, {
                    lightIntensity: Number(e.target.value),
                  })
                }
              />
            </label>
          </div>
        )}

        {/* Colors & Custom Image Upload */}
        <div className="custom-style-box">
          <div className="inline-2">
            <div className="color-row">
              <span>{selectedFurniture.type === 'bed' ? 'Duvet' : 'Primary'}</span>
              <input
                type="color"
                value={selectedFurniture.color || '#94a3b8'}
                onChange={(e) =>
                  onUpdateFurniture(selectedFurniture.id, { color: e.target.value })
                }
              />
            </div>
            <div className="color-row">
              <span>{selectedFurniture.type === 'bed' ? 'Sheets' : 'Accent'}</span>
              <input
                type="color"
                value={selectedFurniture.secondaryColor || '#f5f5f4'}
                onChange={(e) =>
                  onUpdateFurniture(selectedFurniture.id, { secondaryColor: e.target.value })
                }
              />
            </div>
          </div>

          <div className="upload-row">
            <label className="upload-btn">
              <ImagePlus size={13} />
              <span>
                {selectedFurniture.customImage ? `Change ${imageLabel}` : `Upload ${imageLabel}`}
              </span>
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    readImageUpload(f, (url) =>
                      onUpdateFurniture(selectedFurniture.id, { customImage: url })
                    );
                  }
                }}
              />
            </label>
            {selectedFurniture.customImage && (
              <button
                type="button"
                className="icon-btn"
                title="Remove Custom Image"
                onClick={() =>
                  onUpdateFurniture(selectedFurniture.id, { customImage: undefined })
                }
              >
                <X size={13} />
              </button>
            )}
          </div>

          {(selectedFurniture.type === 'bed' ||
            selectedFurniture.type === 'couch' ||
            selectedFurniture.type === 'dining_table' ||
            selectedFurniture.type === 'clothes_shelf') && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={selectedFurniture.showAccents !== false}
                onChange={(e) =>
                  onUpdateFurniture(selectedFurniture.id, { showAccents: e.target.checked })
                }
              />
              <span>
                {selectedFurniture.type === 'bed'
                  ? 'Show Pillows & Throw Blanket'
                  : selectedFurniture.type === 'couch'
                  ? 'Show Throw Pillows'
                  : selectedFurniture.type === 'dining_table'
                  ? 'Include Dining Chairs'
                  : 'Show Storage Boxes on Shelf'}
              </span>
            </label>
          )}
        </div>

        {/* Live Clearances readout */}
        {selectedClearances.length > 0 && (
          <div className="clearance-summary">
            <div className="clearance-header">
              <span>Clearances</span>
              {selectedClearances.length > 3 && (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setShowAllClearances((v) => !v)}
                >
                  {showAllClearances ? 'Less' : 'All'}
                </button>
              )}
            </div>
            <div className="clearance-pills">
              {(showAllClearances ? selectedClearances : selectedClearances.slice(0, 4)).map(
                (c) => (
                  <div key={c.id} className={`clr-card tier-${c.tier}`}>
                    <small>{c.direction}</small>
                    <strong>{formatShortInches(c.distance)}</strong>
                  </div>
                )
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (selectedWall) {
    return (
      <div className="inspector-body">
        <div className="inspector-title-row">
          <span className="wall-badge">
            Wall · {formatFeetInches(getWallLength(selectedWall))}
          </span>
          <button
            type="button"
            className="icon-btn danger"
            title="Delete Wall"
            onClick={() => onDeleteWall(selectedWall.id)}
          >
            <Trash2 size={14} />
          </button>
        </div>

        <div className="inline-3">
          <label>
            Length (in)
            <input
              type="number"
              min={12}
              max={600}
              step={1}
              value={roundClean(getWallLength(selectedWall), 1)}
              onChange={(e) => {
                const nextLen = Math.max(12, Number(e.target.value) || 12);
                const { ux, uy } = getWallVectors(selectedWall);
                onUpdateWall(selectedWall.id, {
                  x2: roundClean(selectedWall.x1 + ux * nextLen, 1),
                  y2: roundClean(selectedWall.y1 + uy * nextLen, 1),
                });
              }}
            />
          </label>
          <label>
            Height (in)
            <input
              type="number"
              min={24}
              max={180}
              step={6}
              value={selectedWall.height}
              onChange={(e) =>
                onUpdateWall(selectedWall.id, {
                  height: Math.max(24, Number(e.target.value) || 96),
                })
              }
            />
          </label>
          <label>
            Thick (in)
            <input
              type="number"
              min={2}
              max={16}
              step={0.5}
              value={selectedWall.thickness}
              onChange={(e) =>
                onUpdateWall(selectedWall.id, {
                  thickness: Math.max(2, Number(e.target.value) || 5),
                })
              }
            />
          </label>
        </div>

        <div className="custom-style-box">
          <div className="color-row">
            <span>Wall Paint Color</span>
            <input
              type="color"
              value={selectedWall.color || '#ede8e0'}
              onChange={(e) => onUpdateWall(selectedWall.id, { color: e.target.value })}
            />
          </div>

          <div className="upload-row">
            <label className="upload-btn">
              <ImagePlus size={13} />
              <span>
                {selectedWall.wallpaperImage ? 'Change Wallpaper' : 'Upload Wallpaper Image'}
              </span>
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    readImageUpload(f, (url) =>
                      onUpdateWall(selectedWall.id, { wallpaperImage: url })
                    );
                  }
                }}
              />
            </label>
            {selectedWall.wallpaperImage && (
              <button
                type="button"
                className="icon-btn"
                title="Remove Wallpaper"
                onClick={() => onUpdateWall(selectedWall.id, { wallpaperImage: undefined })}
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (selectedOpening) {
    return (
      <div className="inspector-body">
        <div className="inspector-title-row">
          <span className="wall-badge">
            {selectedOpening.type === 'door' ? 'Door' : 'Window'} ·{' '}
            {selectedOpening.width}×{selectedOpening.height}&quot;
          </span>
          <button
            type="button"
            className="icon-btn danger"
            title="Delete Opening"
            onClick={() => onDeleteOpening(selectedOpening.id)}
          >
            <Trash2 size={14} />
          </button>
        </div>

        <div className="inline-3">
          <label>
            Width (in)
            <input
              type="number"
              min={14}
              max={120}
              step={1}
              value={selectedOpening.width}
              onChange={(e) =>
                onUpdateOpening(selectedOpening.id, {
                  width: Math.max(14, Number(e.target.value) || 32),
                })
              }
            />
          </label>
          <label>
            Height (in)
            <input
              type="number"
              min={18}
              max={108}
              step={1}
              value={selectedOpening.height}
              onChange={(e) =>
                onUpdateOpening(selectedOpening.id, {
                  height: Math.max(18, Number(e.target.value) || 48),
                })
              }
            />
          </label>
          <label>
            Offset (in)
            <input
              type="number"
              min={10}
              step={1}
              value={roundClean(selectedOpening.offset, 1)}
              onChange={(e) =>
                onUpdateOpening(selectedOpening.id, {
                  offset: Math.max(10, Number(e.target.value) || 20),
                })
              }
            />
          </label>
        </div>

        {selectedOpening.type === 'window' && (
          <label>
            Sill Height (in)
            <input
              type="number"
              min={0}
              max={72}
              step={2}
              value={selectedOpening.sillHeight}
              onChange={(e) =>
                onUpdateOpening(selectedOpening.id, {
                  sillHeight: Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
          </label>
        )}

        {selectedOpening.type === 'door' && (
          <div className="inline-2" style={{ marginTop: 4 }}>
            <button
              type="button"
              className="secondary-btn"
              onClick={() =>
                onUpdateOpening(selectedOpening.id, {
                  swingSide: selectedOpening.swingSide === 1 ? -1 : 1,
                })
              }
            >
              <FlipHorizontal size={13} /> Flip In/Out
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={() =>
                onUpdateOpening(selectedOpening.id, {
                  hingeSide: selectedOpening.hingeSide === 'start' ? 'end' : 'start',
                })
              }
            >
              <FlipHorizontal size={13} /> Flip Hinge
            </button>
          </div>
        )}
      </div>
    );
  }

  return null;
};
