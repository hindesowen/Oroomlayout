import { off, onValue, ref, remove, set, update } from 'firebase/database';
import { db } from '../firebase';
import {
  FeatureNote,
  FloorplanReference,
  FurnitureItem,
  MeasureMark,
  Opening,
  OverheadLabel,
  RoomGroup,
  RoomState,
  Wall,
} from '../types/room';
import { MAX_FIREBASE_IMAGE_CHARS } from './imageCompress';

export type CollectionKey =
  | 'walls'
  | 'openings'
  | 'furniture'
  | 'measurements'
  | 'labels'
  | 'featureNotes'
  | 'groups';

export interface FirebaseRoomDoc {
  meta?: {
    name?: string;
    floorColor?: string;
    floorImage?: string;
    floorplanRef?: FloorplanReference | null;
    updatedAt?: number;
  };
  walls?: Record<string, Wall>;
  openings?: Record<string, Opening>;
  furniture?: Record<string, FurnitureItem>;
  measurements?: Record<string, MeasureMark>;
  labels?: Record<string, OverheadLabel>;
  featureNotes?: Record<string, FeatureNote>;
  groups?: Record<string, RoomGroup>;
}

export function sanitizeRoomId(raw: string | null | undefined): string {
  const clean = (raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return clean || 'main';
}

export function getRoomIdFromUrl(): string {
  if (typeof window === 'undefined') return 'main';
  try {
    const params = new URLSearchParams(window.location.search);
    return sanitizeRoomId(params.get('room'));
  } catch {
    return 'main';
  }
}

export function buildRoomInviteUrl(roomId: string): string {
  const clean = sanitizeRoomId(roomId);
  const url = new URL(window.location.href);
  url.searchParams.delete('gist');
  url.searchParams.set('room', clean);
  url.hash = '';
  return url.toString();
}

export function setRoomIdInUrl(roomId: string) {
  if (typeof window === 'undefined') return;
  const clean = sanitizeRoomId(roomId);
  const url = new URL(window.location.href);
  url.searchParams.set('room', clean);
  window.history.replaceState(null, '', url.toString());
}

/**
 * Recursively strips `undefined` (which Firebase rejects) and drops oversized (>500KB)
 * base64 data URLs so database updates stay fast.
 */
export function sanitizeForFirebase<T>(
  input: T,
  onOversizedImage?: () => void
): T {
  if (input === null || typeof input !== 'object') {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((v) => sanitizeForFirebase(v, onOversizedImage)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (v === undefined) continue;
    if (
      typeof v === 'string' &&
      v.startsWith('data:') &&
      v.length > MAX_FIREBASE_IMAGE_CHARS
    ) {
      onOversizedImage?.();
      continue;
    }
    out[k] = sanitizeForFirebase(v, onOversizedImage);
  }
  return out as T;
}

function arrayToRecord<T extends { id: string }>(
  arr: T[] | undefined,
  onOversizedImage?: () => void
): Record<string, T> {
  const map: Record<string, T> = {};
  if (!arr) return map;
  for (const item of arr) {
    if (!item?.id) continue;
    map[item.id] = sanitizeForFirebase(item, onOversizedImage);
  }
  return map;
}

function recordEntries<T>(rec: Record<string, T> | undefined): Array<[string, Record<string, unknown>]> {
  if (!rec || typeof rec !== 'object') return [];
  const entries: Array<[string, Record<string, unknown>]> = [];
  for (const [key, val] of Object.entries(rec)) {
    if (val && typeof val === 'object') {
      entries.push([key, val as Record<string, unknown>]);
    }
  }
  return entries;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function roomStateToFirebaseDoc(
  room: RoomState,
  onOversizedImage?: () => void
): FirebaseRoomDoc {
  return {
    meta: sanitizeForFirebase(
      {
        name: room.name,
        floorColor: room.floorColor,
        floorImage: room.floorImage,
        floorplanRef: room.floorplanRef ?? null,
        updatedAt: Date.now(),
      },
      onOversizedImage
    ),
    walls: arrayToRecord(room.walls, onOversizedImage),
    openings: arrayToRecord(room.openings, onOversizedImage),
    furniture: arrayToRecord(room.furniture, onOversizedImage),
    measurements: arrayToRecord(room.measurements, onOversizedImage),
    labels: arrayToRecord(room.labels, onOversizedImage),
    featureNotes: arrayToRecord(room.featureNotes, onOversizedImage),
    groups: arrayToRecord(room.groups, onOversizedImage),
  };
}

export function firebaseDocToRoomState(doc: FirebaseRoomDoc): RoomState {
  const meta = doc.meta || {};

  const walls: Wall[] = [];
  for (const [key, v] of recordEntries(doc.walls)) {
    if (!isNum(v.x1) || !isNum(v.y1) || !isNum(v.x2) || !isNum(v.y2)) continue;
    walls.push({
      ...(v as unknown as Wall),
      id: typeof v.id === 'string' && v.id ? v.id : key,
      height: isNum(v.height) ? v.height : 96,
      thickness: isNum(v.thickness) ? v.thickness : 5,
    });
  }

  const openings: Opening[] = [];
  for (const [key, v] of recordEntries(doc.openings)) {
    if (
      typeof v.wallId !== 'string' ||
      (v.type !== 'door' && v.type !== 'window') ||
      !isNum(v.offset) ||
      !isNum(v.width) ||
      !isNum(v.height)
    ) {
      continue;
    }
    openings.push({
      ...(v as unknown as Opening),
      id: typeof v.id === 'string' && v.id ? v.id : key,
      sillHeight: isNum(v.sillHeight) ? v.sillHeight : 0,
      swingSide: v.swingSide === -1 ? -1 : 1,
      hingeSide: v.hingeSide === 'end' ? 'end' : 'start',
    });
  }

  const furniture: FurnitureItem[] = [];
  for (const [key, v] of recordEntries(doc.furniture)) {
    if (
      typeof v.type !== 'string' ||
      !v.type ||
      !isNum(v.x) ||
      !isNum(v.y) ||
      !isNum(v.width) ||
      !isNum(v.depth)
    ) {
      continue;
    }
    furniture.push({
      ...(v as unknown as FurnitureItem),
      id: typeof v.id === 'string' && v.id ? v.id : key,
      name: typeof v.name === 'string' && v.name ? v.name : v.type,
      height: isNum(v.height) ? v.height : 30,
      rotation: isNum(v.rotation) ? v.rotation : 0,
    });
  }

  const measurements: MeasureMark[] = [];
  for (const [key, v] of recordEntries(doc.measurements)) {
    if (!isNum(v.x1) || !isNum(v.y1) || !isNum(v.x2) || !isNum(v.y2)) continue;
    measurements.push({
      ...(v as unknown as MeasureMark),
      id: typeof v.id === 'string' && v.id ? v.id : key,
    });
  }

  const labels: OverheadLabel[] = [];
  for (const [key, v] of recordEntries(doc.labels)) {
    if (!isNum(v.x) || !isNum(v.y) || typeof v.text !== 'string') continue;
    labels.push({
      ...(v as unknown as OverheadLabel),
      id: typeof v.id === 'string' && v.id ? v.id : key,
      fontSize: isNum(v.fontSize) ? v.fontSize : 12,
      color: typeof v.color === 'string' && v.color ? v.color : '#1e293b',
    });
  }

  const featureNotes: FeatureNote[] = [];
  for (const [key, v] of recordEntries(doc.featureNotes)) {
    if (typeof v.text !== 'string') continue;
    featureNotes.push({
      ...(v as unknown as FeatureNote),
      id: typeof v.id === 'string' && v.id ? v.id : key,
      done: Boolean(v.done),
      createdAt: isNum(v.createdAt) ? v.createdAt : 0,
    });
  }
  featureNotes.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

  const groups: RoomGroup[] = [];
  for (const [key, v] of recordEntries(doc.groups)) {
    if (typeof v.name !== 'string') continue;
    groups.push({
      ...(v as unknown as RoomGroup),
      id: typeof v.id === 'string' && v.id ? v.id : key,
      color: typeof v.color === 'string' && v.color ? v.color : '#0a84ff',
    });
  }

  return {
    name: meta.name || 'Shared Room',
    floorColor: meta.floorColor,
    floorImage: meta.floorImage,
    floorplanRef: meta.floorplanRef ?? null,
    walls,
    openings,
    furniture,
    measurements,
    labels,
    featureNotes,
    groups,
  };
}

export function subscribeToFirebaseRoom(
  roomId: string,
  onDoc: (doc: FirebaseRoomDoc) => void,
  onEmpty: () => void,
  onError: (err: Error) => void
): () => void {
  const roomRef = ref(db, `rooms/${sanitizeRoomId(roomId)}`);
  onValue(
    roomRef,
    (snap) => {
      if (!snap.exists()) {
        onEmpty();
        return;
      }
      onDoc(snap.val() as FirebaseRoomDoc);
    },
    (err) => {
      onError(err);
    }
  );
  return () => off(roomRef);
}

export async function writeFullRoomToFirebase(
  roomId: string,
  room: RoomState,
  onOversizedImage?: () => void
): Promise<void> {
  const cleanId = sanitizeRoomId(roomId);
  const doc = roomStateToFirebaseDoc(room, onOversizedImage);
  await set(ref(db, `rooms/${cleanId}`), doc);
}

export async function patchRoomMetaInFirebase(
  roomId: string,
  patch: Partial<RoomState>,
  onOversizedImage?: () => void
): Promise<void> {
  const cleanId = sanitizeRoomId(roomId);
  const metaPatch = sanitizeForFirebase(
    {
      name: patch.name,
      floorColor: patch.floorColor,
      floorImage: patch.floorImage,
      floorplanRef: patch.floorplanRef,
      updatedAt: Date.now(),
    },
    onOversizedImage
  );
  if (Object.keys(metaPatch).length === 0) return;
  await update(ref(db, `rooms/${cleanId}/meta`), metaPatch);
}

export async function upsertEntityInFirebase(
  roomId: string,
  collection: CollectionKey,
  id: string,
  entity: unknown,
  onOversizedImage?: () => void
): Promise<void> {
  const cleanId = sanitizeRoomId(roomId);
  const cleanEntity = sanitizeForFirebase(entity, onOversizedImage);
  await set(ref(db, `rooms/${cleanId}/${collection}/${id}`), cleanEntity);
}

export async function patchEntityInFirebase(
  roomId: string,
  collection: CollectionKey,
  id: string,
  patch: Record<string, unknown>,
  onOversizedImage?: () => void
): Promise<void> {
  const cleanId = sanitizeRoomId(roomId);
  const cleanPatch = sanitizeForFirebase(patch, onOversizedImage);
  if (Object.keys(cleanPatch).length === 0) return;
  await update(ref(db, `rooms/${cleanId}/${collection}/${id}`), cleanPatch);
}

export async function deleteEntityFromFirebase(
  roomId: string,
  collection: CollectionKey,
  id: string
): Promise<void> {
  const cleanId = sanitizeRoomId(roomId);
  await remove(ref(db, `rooms/${cleanId}/${collection}/${id}`));
}
