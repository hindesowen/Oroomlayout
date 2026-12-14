import { RoomState } from '../types/room';

const GIST_FILENAME = 'roomcraft-layout.json';
const TOKEN_STORAGE_KEY = 'roomcraft_gh_token_v1';
const GIST_ID_STORAGE_KEY = 'roomcraft_last_gist_v1';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/** Strips large base64 data-URLs when generating a URL share hash so the link stays compact. */
export function stripHugeImagesForUrl(room: RoomState): { compact: RoomState; strippedCount: number } {
  let strippedCount = 0;
  const isDataImg = (s?: string) => Boolean(s && s.startsWith('data:') && s.length > 2048);

  const floorImage = isDataImg(room.floorImage) ? (strippedCount++, undefined) : room.floorImage;
  const walls = room.walls.map((w) =>
    isDataImg(w.wallpaperImage) ? (strippedCount++, { ...w, wallpaperImage: undefined }) : w
  );
  const furniture = room.furniture.map((f) => {
    const next = { ...f };
    if (isDataImg(f.customImage)) {
      strippedCount++;
      next.customImage = undefined;
    }
    if (isDataImg(f.pipImage)) {
      strippedCount++;
      next.pipImage = undefined;
    }
    return next;
  });

  const floorplanRef =
    room.floorplanRef && isDataImg(room.floorplanRef.url)
      ? (strippedCount++, null)
      : room.floorplanRef;

  return {
    compact: { ...room, floorImage, floorplanRef, walls, furniture },
    strippedCount,
  };
}

export async function encodeRoomShareHash(room: RoomState): Promise<{ hash: string; strippedCount: number }> {
  const { compact, strippedCount } = stripHugeImagesForUrl(room);
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
      return { hash: `#layout=gz.${toBase64Url(compressed)}`, strippedCount };
    } catch {
      // Fallback below
    }
  }
  return { hash: `#layout=raw.${toBase64Url(bytes)}`, strippedCount };
}

export async function decodeRoomShareHash(hash: string): Promise<RoomState | null> {
  if (!hash || !hash.includes('layout=')) return null;
  const rawParam = hash.replace(/^#/, '').split('&').find((p) => p.startsWith('layout='));
  if (!rawParam) return null;
  const payload = rawParam.slice('layout='.length);
  try {
    if (payload.startsWith('gz.') && typeof DecompressionStream !== 'undefined') {
      const bytes = fromBase64Url(payload.slice(3));
      const ds = new DecompressionStream('gzip');
      const writer = ds.writable.getWriter();
      writer.write(bytes as unknown as BufferSource);
      writer.close();
      const text = await new Response(ds.readable).text();
      return JSON.parse(text) as RoomState;
    }
    const clean = payload.startsWith('raw.') ? payload.slice(4) : payload;
    const text = new TextDecoder().decode(fromBase64Url(clean));
    return JSON.parse(text) as RoomState;
  } catch (err) {
    console.warn('Failed to parse layout hash', err);
    return null;
  }
}

export function getActiveGistIdFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('gist') || null;
  } catch {
    return null;
  }
}

export function getSavedGitHubToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveGitHubToken(token: string) {
  try {
    if (token.trim()) localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getLastGistId(): string {
  try {
    return localStorage.getItem(GIST_ID_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveLastGistId(id: string) {
  try {
    if (id.trim()) localStorage.setItem(GIST_ID_STORAGE_KEY, id.trim());
    else localStorage.removeItem(GIST_ID_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function fetchGistRoom(
  gistId: string,
  token?: string
): Promise<{ room: RoomState; updatedAt: string; owner?: string } | null> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
  if (token?.trim()) headers.Authorization = `Bearer ${token.trim()}`;

  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
    headers,
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Gist fetch failed (${res.status})`);
  }
  const data = await res.json();
  const files = data.files || {};
  const fileObj =
    files[GIST_FILENAME] ||
    (Object.values(files).find((f: unknown) => {
      const ff = f as { filename?: string };
      return ff.filename?.endsWith('.json');
    }) as { content?: string; raw_url?: string } | undefined);

  if (!fileObj?.content) {
    if (fileObj?.raw_url) {
      const rawRes = await fetch(fileObj.raw_url, { cache: 'no-store' });
      const parsed = (await rawRes.json()) as RoomState;
      return { room: parsed, updatedAt: data.updated_at || '', owner: data.owner?.login };
    }
    return null;
  }

  return {
    room: JSON.parse(fileObj.content) as RoomState,
    updatedAt: data.updated_at || '',
    owner: data.owner?.login,
  };
}

export async function saveGistRoom(
  room: RoomState,
  token: string,
  existingGistId?: string
): Promise<{ gistId: string; updatedAt: string; shareUrl: string }> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new Error('Add a GitHub Personal Access Token (gist scope) to publish updates.');
  }

  const method = existingGistId ? 'PATCH' : 'POST';
  const endpoint = existingGistId
    ? `https://api.github.com/gists/${encodeURIComponent(existingGistId)}`
    : 'https://api.github.com/gists';

  const res = await fetch(endpoint, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cleanToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      description: `RoomCraft Shared Layout — ${room.name}`,
      public: true,
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(room, null, 2),
        },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub Gist save error (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = await res.json();
  const gistId = data.id as string;
  const u = new URL(window.location.href);
  u.searchParams.set('gist', gistId);
  u.hash = '';

  return {
    gistId,
    updatedAt: data.updated_at || new Date().toISOString(),
    shareUrl: u.toString(),
  };
}

export async function fetchRepoSharedRoom(): Promise<RoomState | null> {
  try {
    const res = await fetch('./shared-room.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as RoomState;
    if (data && Array.isArray(data.walls) && Array.isArray(data.furniture)) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}
