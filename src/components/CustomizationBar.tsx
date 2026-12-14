import React, { useState } from 'react';
import { FurnitureItem, Opening, OverheadLabel, RoomState, Wall } from '../types/room';
import { AnalysisResult } from '../engine/analyzer';
import { computeSurround51Plan } from '../engine/surround51';
import { FURNITURE_CATALOG } from '../data/catalog';
import { compressAndReadImage } from '../engine/imageCompress';
import { ScrubNumberInput } from './ScrubNumberInput';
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
  selectedKind: 'furniture' | 'wall' | 'opening' | 'label' | null;
  onUpdateRoom: (patch: Partial<RoomState>) => void;
  onUpdateFurniture: (id: string, patch: Partial<FurnitureItem>) => void;
  onDeleteFurniture: (id: string) => void;
  onDuplicateFurniture: (id: string) => void;
  onUpdateWall: (id: string, patch: Partial<Wall>) => void;
  onDeleteWall: (id: string) => void;
  onUpdateOpening: (id: string, patch: Partial<Opening>) => void;
  onDeleteOpening: (id: string) => void;
  onUpdateLabel: (id: string, patch: Partial<OverheadLabel>) => void;
  onDeleteLabel: (id: string) => void;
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
    { id: 'integrated_wing', label: 'Platform + Sides' },
  ],
  vanity: [
    { id: 'standard', label: 'Standard' },
    { id: 'trifold_walnut', label: 'Tri-Fold Walnut' },
  ],
  desk: [
    { id: 'standard', label: 'Standard' },
    { id: 'clean_walnut', label: 'Walnut Fluted' },
  ],
  dresser: [
    { id: 'standard', label: '3-Drawer' },
    { id: 'walnut_6drawer', label: '6-Drw Walnut' },
  ],
  coffee_table: [
    { id: 'kidney', label: 'Kidney' },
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
    { id: 'console_only', label: 'Console Only' },
    { id: 'standing_tv', label: 'With TV' },
  ],
  tv: [
    { id: 'wall_mount', label: 'Wall Mount' },
    { id: 'stand', label: 'On Stand' },
  ],
  speaker: [
    { id: 'standard_bookshelf', label: 'Standard Horn' },
    { id: 'vintage_large', label: 'Vintage Square' },
    { id: 'center_channel', label: 'Center Channel' },
    { id: 'subwoofer', label: 'Subwoofer' },
  ],
  bookshelf: [
    { id: 'empty', label: 'Blank' },
    { id: 'styled', label: 'Styled' },
  ],
  empty_wall_shelf: [
    { id: 'empty', label: 'Blank' },
    { id: 'styled', label: 'Styled' },
  ],
  picture_frame: [
    { id: 'pip', label: 'PiP Dual' },
    { id: 'single', label: 'Single Frame' },
  ],
  monitor: [
    { id: 'single', label: '27" Display' },
    { id: 'ultrawide', label: '34" Ultrawide' },
    { id: 'dual', label: 'Dual Monitor' },
  ],
  curtains: [
    { id: 'draped', label: 'Draped' },
    { id: 'sheer', label: 'Sheer' },
  ],
  radiator: [
    { id: 'classic', label: 'Classic Ribs' },
    { id: 'modern', label: 'Modern Panel' },
  ],
  kitchen_counter: [
    { id: 'sink', label: 'Sink' },
    { id: 'plain', label: 'Plain' },
    { id: 'island', label: 'Island' },
  ],
  chair: [
    { id: 'dining', label: 'Dining' },
    { id: 'stool', label: 'Stool' },
    { id: 'task', label: 'Task' },
    { id: 'armchair', label: 'Armchair' },
  ],
  laundry_bin: [
    { id: 'rect', label: 'Rect' },
    { id: 'round', label: 'Round' },
  ],
  floor_trim: [
    { id: 'baseboard', label: 'Baseboard' },
  ],
  floor_pad: [
    { id: 'planks', label: 'Oak Planks' },
    { id: 'tile', label: 'Tile Grid' },
    { id: 'solid', label: 'Solid Color' },
  ],
  rug: [
    { id: 'patterned', label: 'Patterned' },
    { id: 'solid', label: 'Solid' },
  ],
};

function readImageUpload(file: File, cb: (dataUrl: string) => void) {
  compressAndReadImage(file, (dataUrl) => cb(dataUrl), 1024);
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
  onUpdateLabel,
  onDeleteLabel,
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
  const selectedLabel =
    selectedKind === 'label'
      ? (room.labels ?? []).find((l) => l.id === selectedId) ?? null
      : null;

  const selectedClearances = selectedFurniture
    ? analysis.clearancesByItem[selectedFurniture.id] ?? []
    : [];

  // Default Room Surface Customization when nothing is selected
  if (!selectedFurniture && !selectedWall && !selectedOpening && !selectedLabel) {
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
        ? 'Duvet Image'
        : selectedFurniture.type === 'rug'
        ? 'Rug Pattern Image'
        : selectedFurniture.type === 'tv_console'
        ? 'TV Screen Image'
        : selectedFurniture.type === 'picture_frame'
        ? 'Main Frame Photo'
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
                    if (selectedFurniture.type === 'monitor') {
                      if (v.id === 'single') patch.width = 24;
                      else if (v.id === 'ultrawide') patch.width = 34;
                      else if (v.id === 'dual') patch.width = 48;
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

        {/* TV Diagonal Screen Size Selector (Standalone TV & Console w/ TV) */}
        {(selectedFurniture.type === 'tv' || selectedFurniture.type === 'tv_console') && (
          <div>
            <div className="sub-title" style={{ marginBottom: 4 }}>
              TV Screen Diagonal (in)
            </div>
            <div className="chip-row">
              {[32, 43, 50, 55, 65, 75, 85].map((sz) => {
                const isActive =
                  (selectedFurniture.type === 'tv' ||
                    selectedFurniture.variant !== 'console_only') &&
                  Math.round(selectedFurniture.tvSize ?? 55) === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    className={`mini-chip ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      if (selectedFurniture.type === 'tv') {
                        onUpdateFurniture(selectedFurniture.id, {
                          tvSize: sz,
                          width: Number((sz * 0.8716).toFixed(1)),
                          height: Number((sz * 0.4903).toFixed(1)),
                          name: `${sz}" TV`,
                        });
                      } else {
                        onUpdateFurniture(selectedFurniture.id, {
                          variant: 'standing_tv',
                          tvSize: sz,
                          width: Math.max(selectedFurniture.width, Math.round(sz * 0.92 + 8)),
                          height: Math.max(selectedFurniture.height, 40),
                        });
                      }
                    }}
                  >
                    {sz}&quot;
                  </button>
                );
              })}
            </div>
            {selectedFurniture.type === 'tv' && (
              <label style={{ marginTop: 6 }}>
                Custom Diagonal (in)
                <ScrubNumberInput
                  min={19}
                  max={120}
                  step={1}
                  value={selectedFurniture.tvSize ?? 55}
                  onChange={(diag) =>
                    onUpdateFurniture(selectedFurniture.id, {
                      tvSize: diag,
                      width: Number((diag * 0.8716).toFixed(1)),
                      height: Number((diag * 0.4903).toFixed(1)),
                    })
                  }
                />
              </label>
            )}
          </div>
        )}

        {/* 5.1 Surround Acoustic Placement Helper */}
        {selectedFurniture.type === 'speaker' && (() => {
          const plan = computeSurround51Plan(room);
          return (
            <div className="custom-style-box">
              <div className="sub-title" style={{ marginBottom: 4 }}>
                5.1 Optimal Position Helper
              </div>
              <div className="chip-row">
                {plan.targets.map((tgt) => {
                  const isAssigned = tgt.assignedSpeakerId === selectedFurniture.id;
                  return (
                    <button
                      key={tgt.role}
                      type="button"
                      className={`mini-chip ${isAssigned ? 'active' : ''}`}
                      title={`Snap & aim speaker toward ${plan.listener.label}`}
                      onClick={() =>
                        onUpdateFurniture(selectedFurniture.id, {
                          x: tgt.x,
                          y: tgt.y,
                          rotation: tgt.facingDeg,
                        })
                      }
                    >
                      Snap {tgt.role} ({tgt.angleOffsetDeg > 0 ? `+${tgt.angleOffsetDeg}` : tgt.angleOffsetDeg}°)
                    </button>
                  );
                })}
              </div>
              <small style={{ color: 'var(--text-muted)', fontSize: 10.5 }}>
                Sweet spot anchored to {plan.listener.label}. Move your couch, TV, or speakers — 2D guide lines update live!
              </small>
            </div>
          );
        })()}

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
            <ScrubNumberInput
              min={2}
              max={selectedFurniture.type === 'floor_pad' ? 2400 : 240}
              step={0.5}
              value={selectedFurniture.width}
              onChange={(width) => onUpdateFurniture(selectedFurniture.id, { width })}
            />
          </label>
          <label>
            Depth (in)
            <ScrubNumberInput
              min={1}
              max={selectedFurniture.type === 'floor_pad' ? 2400 : 240}
              step={0.5}
              value={selectedFurniture.depth}
              onChange={(depth) => onUpdateFurniture(selectedFurniture.id, { depth })}
            />
          </label>
          <label>
            Height (in)
            <ScrubNumberInput
              min={0.2}
              max={140}
              step={1}
              value={selectedFurniture.height}
              onChange={(height) => onUpdateFurniture(selectedFurniture.id, { height })}
            />
          </label>
        </div>

        <div className="inline-2">
          <label>
            X Center (in)
            <ScrubNumberInput
              min={-500}
              max={900}
              step={0.25}
              value={selectedFurniture.x}
              onChange={(x) => onUpdateFurniture(selectedFurniture.id, { x })}
            />
          </label>
          <label>
            Y Center (in)
            <ScrubNumberInput
              min={-500}
              max={900}
              step={0.25}
              value={selectedFurniture.y}
              onChange={(y) => onUpdateFurniture(selectedFurniture.id, { y })}
            />
          </label>
        </div>

        {(selectedFurniture.type === 'clothes_shelf' ||
          selectedFurniture.type === 'empty_wall_shelf' ||
          selectedFurniture.type === 'custom_block' ||
          selectedFurniture.type === 'tv' ||
          selectedFurniture.type === 'speaker' ||
          selectedFurniture.type === 'ceiling_light' ||
          selectedFurniture.type === 'pendant_light' ||
          selectedFurniture.type === 'hanging_lantern' ||
          selectedFurniture.type === 'string_lights' ||
          selectedFurniture.type === 'picture_frame' ||
          selectedFurniture.type === 'curtains' ||
          selectedFurniture.type === 'monitor' ||
          selectedFurniture.type === 'books' ||
          selectedFurniture.type === 'radiator' ||
          selectedFurniture.type === 'floor_trim' ||
          selectedFurniture.type === 'lone_light' ||
          (selectedFurniture.elevation ?? 0) > 0) && (
          <div className="inline-2">
            <label>
              Elevation / Mount (in)
              <ScrubNumberInput
                min={0}
                max={120}
                step={1}
                value={selectedFurniture.elevation ?? 0}
                onChange={(elevation) =>
                  onUpdateFurniture(selectedFurniture.id, { elevation })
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
          selectedFurniture.type === 'hanging_lantern' ||
          selectedFurniture.type === 'string_lights' ||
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

        {/* Colors, Wood Grain Finish & Custom Image Upload */}
        <div className="custom-style-box">
          {selectedFurniture.type === 'bed' ? (
            <>
              <div className="inline-2">
                <div className="color-row">
                  <span>Bed Frame</span>
                  <input
                    type="color"
                    value={selectedFurniture.frameColor || '#475569'}
                    onChange={(e) =>
                      onUpdateFurniture(selectedFurniture.id, { frameColor: e.target.value })
                    }
                  />
                </div>
                <div className="color-row">
                  <span>Duvet</span>
                  <input
                    type="color"
                    value={selectedFurniture.color || '#64748b'}
                    onChange={(e) =>
                      onUpdateFurniture(selectedFurniture.id, { color: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="inline-2">
                <div className="color-row">
                  <span>Pillows</span>
                  <input
                    type="color"
                    value={selectedFurniture.pillowColor || '#f8fafc'}
                    onChange={(e) =>
                      onUpdateFurniture(selectedFurniture.id, { pillowColor: e.target.value })
                    }
                  />
                </div>
                <div className="color-row">
                  <span>Throw Blanket</span>
                  <input
                    type="color"
                    value={selectedFurniture.secondaryColor || '#e2e8f0'}
                    onChange={(e) =>
                      onUpdateFurniture(selectedFurniture.id, { secondaryColor: e.target.value })
                    }
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="inline-2">
              <div className="color-row">
                <span>Primary</span>
                <input
                  type="color"
                  value={selectedFurniture.color || '#94a3b8'}
                  onChange={(e) =>
                    onUpdateFurniture(selectedFurniture.id, { color: e.target.value })
                  }
                />
              </div>
              <div className="color-row">
                <span>Accent</span>
                <input
                  type="color"
                  value={selectedFurniture.secondaryColor || '#f5f5f4'}
                  onChange={(e) =>
                    onUpdateFurniture(selectedFurniture.id, { secondaryColor: e.target.value })
                  }
                />
              </div>
            </div>
          )}

          {(selectedFurniture.type === 'bed' ||
            selectedFurniture.type === 'tv_console' ||
            selectedFurniture.type === 'dresser' ||
            selectedFurniture.type === 'vanity' ||
            selectedFurniture.type === 'desk' ||
            selectedFurniture.type === 'coffee_table' ||
            selectedFurniture.type === 'side_table' ||
            selectedFurniture.type === 'dining_table' ||
            selectedFurniture.type === 'bookshelf' ||
            selectedFurniture.type === 'empty_wall_shelf' ||
            selectedFurniture.type === 'floor_trim' ||
            selectedFurniture.type === 'picture_frame' ||
            selectedFurniture.type === 'speaker') && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Material Finish</span>
              <div className="chip-row">
                <button
                  type="button"
                  className={`mini-chip ${selectedFurniture.woodTexture !== false ? 'active' : ''}`}
                  onClick={() => onUpdateFurniture(selectedFurniture.id, { woodTexture: true })}
                >
                  Wood Grain
                </button>
                <button
                  type="button"
                  className={`mini-chip ${selectedFurniture.woodTexture === false ? 'active' : ''}`}
                  onClick={() => onUpdateFurniture(selectedFurniture.id, { woodTexture: false })}
                >
                  Solid Matte
                </button>
              </div>
            </div>
          )}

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

          {selectedFurniture.type === 'picture_frame' &&
            (selectedFurniture.variant || cat?.defaultVariant) === 'pip' && (
              <div className="upload-row">
                <label className="upload-btn">
                  <ImagePlus size={13} />
                  <span>
                    {selectedFurniture.pipImage ? 'Change PiP Inset Photo' : 'Upload PiP Inset Photo'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        readImageUpload(f, (url) =>
                          onUpdateFurniture(selectedFurniture.id, { pipImage: url })
                        );
                      }
                    }}
                  />
                </label>
                {selectedFurniture.pipImage && (
                  <button
                    type="button"
                    className="icon-btn"
                    title="Remove PiP Image"
                    onClick={() =>
                      onUpdateFurniture(selectedFurniture.id, { pipImage: undefined })
                    }
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            )}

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

        {/* Room Group Assignments */}
        {(room.groups ?? []).length > 0 && (
          <div className="custom-style-box">
            <div className="sub-title">Room Groups</div>
            <div className="chip-row">
              {(room.groups ?? []).map((g) => {
                const isMember = selectedFurniture.groupIds?.includes(g.id) ?? false;
                return (
                  <button
                    key={g.id}
                    type="button"
                    className={`mini-chip ${isMember ? 'active' : ''}`}
                    onClick={() => {
                      const cur = selectedFurniture.groupIds ?? [];
                      const next = isMember ? cur.filter((x) => x !== g.id) : [...cur, g.id];
                      onUpdateFurniture(selectedFurniture.id, { groupIds: next });
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-block',
                        width: 6,
                        height: 6,
                        borderRadius: 99,
                        background: g.color,
                        marginRight: 4,
                      }}
                    />
                    {g.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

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
            <ScrubNumberInput
              min={12}
              max={600}
              step={1}
              value={roundClean(getWallLength(selectedWall), 1)}
              onChange={(nextLen) => {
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
            <ScrubNumberInput
              min={24}
              max={180}
              step={6}
              value={selectedWall.height}
              onChange={(height) => onUpdateWall(selectedWall.id, { height })}
            />
          </label>
          <label>
            Thick (in)
            <ScrubNumberInput
              min={2}
              max={16}
              step={0.5}
              value={selectedWall.thickness}
              onChange={(thickness) => onUpdateWall(selectedWall.id, { thickness })}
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

        {(room.groups ?? []).length > 0 && (
          <div className="custom-style-box">
            <div className="sub-title">Room Groups (Shared Walls Supported)</div>
            <div className="chip-row">
              {(room.groups ?? []).map((g) => {
                const isMember = selectedWall.groupIds?.includes(g.id) ?? false;
                return (
                  <button
                    key={g.id}
                    type="button"
                    className={`mini-chip ${isMember ? 'active' : ''}`}
                    onClick={() => {
                      const cur = selectedWall.groupIds ?? [];
                      const next = isMember ? cur.filter((x) => x !== g.id) : [...cur, g.id];
                      onUpdateWall(selectedWall.id, { groupIds: next });
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-block',
                        width: 6,
                        height: 6,
                        borderRadius: 99,
                        background: g.color,
                        marginRight: 4,
                      }}
                    />
                    {g.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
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
            <ScrubNumberInput
              min={14}
              max={120}
              step={1}
              value={selectedOpening.width}
              onChange={(width) => onUpdateOpening(selectedOpening.id, { width })}
            />
          </label>
          <label>
            Height (in)
            <ScrubNumberInput
              min={18}
              max={108}
              step={1}
              value={selectedOpening.height}
              onChange={(height) => onUpdateOpening(selectedOpening.id, { height })}
            />
          </label>
          <label>
            Offset (in)
            <ScrubNumberInput
              min={10}
              max={600}
              step={1}
              value={roundClean(selectedOpening.offset, 1)}
              onChange={(offset) => onUpdateOpening(selectedOpening.id, { offset })}
            />
          </label>
        </div>

        {selectedOpening.type === 'window' && (
          <label>
            Sill Height (in)
            <ScrubNumberInput
              min={0}
              max={72}
              step={2}
              value={selectedOpening.sillHeight}
              onChange={(sillHeight) => onUpdateOpening(selectedOpening.id, { sillHeight })}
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

  if (selectedLabel) {
    return (
      <div className="inspector-body">
        <div className="inspector-title-row">
          <span className="wall-badge">Overhead Text Label</span>
          <button
            type="button"
            className="icon-btn danger"
            title="Delete Label"
            onClick={() => onDeleteLabel(selectedLabel.id)}
          >
            <Trash2 size={14} />
          </button>
        </div>
        <label>
          Label Text
          <input
            className="name-input"
            type="text"
            value={selectedLabel.text}
            onChange={(e) => onUpdateLabel(selectedLabel.id, { text: e.target.value })}
          />
        </label>
        <div className="inline-2">
          <label>
            Font Size
            <ScrubNumberInput
              min={4}
              max={18}
              step={0.5}
              value={selectedLabel.fontSize}
              onChange={(fontSize) => onUpdateLabel(selectedLabel.id, { fontSize })}
            />
          </label>
          <div className="color-row" style={{ alignSelf: 'end', marginBottom: 4 }}>
            <span>Text Color</span>
            <input
              type="color"
              value={selectedLabel.color || '#0f172a'}
              onChange={(e) => onUpdateLabel(selectedLabel.id, { color: e.target.value })}
            />
          </div>
        </div>
      </div>
    );
  }

  return null;
};
