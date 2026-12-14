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

function recordToArray<T>(rec: Record<string, T> | undefined): T[] {
  if (!rec || typeof rec !== 'object') return [];
  return Object.values(rec).filter(Boolean);
}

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
  return {
    name: meta.name || 'Shared Room',
    floorColor: meta.floorColor,
    floorImage: meta.floorImage,
    floorplanRef: meta.floorplanRef ?? null,
    walls: recordToArray(doc.walls),
    openings: recordToArray(doc.openings),
    furniture: recordToArray(doc.furniture),
    measurements: recordToArray(doc.measurements),
    labels: recordToArray(doc.labels),
    featureNotes: recordToArray(doc.featureNotes).sort(
      (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)
    ),
    groups: recordToArray(doc.groups),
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
