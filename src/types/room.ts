export type FurnitureCategory =
  | 'marketplace'
  | 'bedroom'
  | 'living'
  | 'shelves'
  | 'kitchen_dining'
  | 'bathroom'
  | 'lighting'
  | 'custom';

export type FurnitureType =
  | 'bed'
  | 'bedside_table'
  | 'dresser'
  | 'vanity'
  | 'desk'
  | 'chair'
  | 'standing_mirror'
  | 'clothes_shelf'
  | 'laundry_bin'
  | 'couch'
  | 'tv_console'
  | 'tv'
  | 'speaker'
  | 'coffee_table'
  | 'side_table'
  | 'rug'
  | 'plant'
  | 'empty_wall_shelf'
  | 'bookshelf'
  | 'dining_table'
  | 'kitchen_counter'
  | 'fridge'
  | 'stove'
  | 'bathtub'
  | 'toilet'
  | 'sink_vanity'
  | 'ceiling_light'
  | 'floor_lamp'
  | 'pendant_light'
  | 'hanging_lantern'
  | 'string_lights'
  | 'lone_light'
  | 'picture_frame'
  | 'books'
  | 'curtains'
  | 'monitor'
  | 'floor_trim'
  | 'floor_pad'
  | 'radiator'
  | 'custom_block';

export type OpeningType = 'door' | 'window';

export type ToolMode = 'select' | 'draw_wall' | 'add_door' | 'add_window' | 'measure' | 'add_text';

export type ViewMode = 'split' | '2d' | '3d';

export type SnapIncrement = 0 | 0.25 | 0.5 | 1 | 3 | 6;

export interface Wall {
  id: string;
  x1: number; // inches
  y1: number; // inches
  x2: number; // inches
  y2: number; // inches
  height: number; // inches
  thickness: number; // inches
  color?: string;
  wallpaperImage?: string; // data URL
  groupIds?: string[]; // room group memberships
}

export interface Opening {
  id: string;
  wallId: string;
  type: OpeningType;
  offset: number;
  width: number;
  height: number;
  sillHeight: number;
  swingSide: 1 | -1;
  hingeSide: 'start' | 'end';
}

export interface FurnitureItem {
  id: string;
  type: FurnitureType;
  name: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  height: number;
  elevation?: number;
  rotation: number;
  color?: string;
  secondaryColor?: string;
  frameColor?: string;
  pillowColor?: string;
  tvSize?: number; // diagonal inches for TV (32, 43, 55, 65, 75, 85)
  woodTexture?: boolean; // colorable wood grain texture toggle (frames, consoles, tables)
  variant?: string;
  customImage?: string; // data URL (sheets, rug, cushion, screen, picture frame)
  pipImage?: string; // secondary inset image for Picture-in-Picture frame
  showAccents?: boolean; // e.g., pillows/throw/books/chairs toggle
  lightEnabled?: boolean;
  lightIntensity?: number;
  lightColor?: string;
  groupIds?: string[];
}

export interface OverheadLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  fontSize: number;
  color: string;
  groupIds?: string[];
}

export interface RoomGroup {
  id: string;
  name: string;
  color: string;
  hidden?: boolean;
}

export interface FeatureNote {
  id: string;
  text: string;
  done: boolean;
  createdAt: number;
}

export interface FloorplanReference {
  name: string;
  url: string;
  x: number; // center X inches
  y: number; // center Y inches
  width: number; // inches
  depth: number; // inches
  aspectRatio: number; // naturalWidth / naturalHeight
  lockAspect?: boolean;
  rotation: number; // degrees
  opacity: number; // 0.1..1
  visible: boolean;
}

export interface ScanReference {
  name: string;
  format: 'obj' | 'glb';
  url: string;
  visible: boolean;
  unit: 'm' | 'ft' | 'cm' | 'in';
  scaleMultiplier: number;
  offsetX: number; // inches
  offsetY: number; // elevation inches
  offsetZ: number; // inches
  rotationY: number; // degrees
  opacity: number; // 0.1..1
}

export interface MeasureMark {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface AtmosphereSettings {
  lightingMode: 'even' | 'realistic';
  timeOfDay: 'day' | 'night';
  sunAzimuth: number; // degrees 0..360
  sunElevation: number; // degrees 15..85
  exposure: number; // 0.6..1.6
  ambient: number; // 0.2..1.4
  warmth: number; // -1..1
}

export interface RoomState {
  name: string;
  walls: Wall[];
  openings: Opening[];
  furniture: FurnitureItem[];
  measurements?: MeasureMark[];
  labels?: OverheadLabel[];
  featureNotes?: FeatureNote[];
  groups?: RoomGroup[];
  floorplanRef?: FloorplanReference | null;
  floorColor?: string;
  floorImage?: string;
}

export interface FurnitureCatalogItem {
  type: FurnitureType;
  category: FurnitureCategory;
  label: string;
  defaultName: string;
  width: number;
  depth: number;
  height: number;
  defaultElevation?: number;
  defaultColor: string;
  defaultSecondaryColor?: string;
  defaultFrameColor?: string;
  defaultPillowColor?: string;
  defaultTvSize?: number;
  defaultWoodTexture?: boolean;
  defaultVariant?: string;
  defaultLightEnabled?: boolean;
  defaultLightIntensity?: number;
  defaultLightColor?: string;
  description: string;
  presets?: Array<{
    label: string;
    width: number;
    depth: number;
    height: number;
    elevation?: number;
    variant?: string;
    tvSize?: number;
  }>;
}

export type ClearanceTier = 'cramped' | 'minimal' | 'standard' | 'generous';

export interface ClearanceMeasurement {
  id: string;
  itemId: string;
  direction: 'left' | 'right' | 'front' | 'back';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  distance: number;
  tier: ClearanceTier;
  label: string;
}

export type DiagnosticCategory = 'problem' | 'feng_shui';
export type DiagnosticSeverity = 'error' | 'warning' | 'good' | 'info';

export interface DiagnosticNote {
  id: string;
  category: DiagnosticCategory;
  severity: DiagnosticSeverity;
  title: string;
  message: string;
  suggestion?: string;
  relatedItemIds: string[];
  relatedOpeningIds?: string[];
  relatedWallIds?: string[];
  anchor?: { x: number; y: number };
}

export interface AlignmentGuide {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
