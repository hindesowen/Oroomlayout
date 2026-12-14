import { RoomState } from '../types/room';
import { Vec2, extractRoomPolygons, pointInPolygon } from './geometry';

export interface SurroundTarget {
  role: 'C' | 'FL' | 'FR' | 'SL' | 'SR' | 'SW';
  label: string;
  angleOffsetDeg: number;
  x: number;
  y: number;
  facingDeg: number; // recommended rotation in room coords
  assignedSpeakerId?: string;
  distanceError?: number;
}

export interface SurroundLayoutPlan {
  listener: Vec2 & { label: string };
  screenAnchor: Vec2 | null;
  frontAngleRad: number;
  ringRadius: number;
  targets: SurroundTarget[];
}

function clampRayInsideRoom(
  origin: Vec2,
  dir: Vec2,
  desiredDist: number,
  polys: Vec2[][],
  minBounds: Vec2,
  maxBounds: Vec2
): number {
  let best = desiredDist;
  for (let d = desiredDist; d >= 28; d -= 6) {
    const px = origin.x + dir.x * d;
    const py = origin.y + dir.y * d;
    const margin = 8;
    const insideRect =
      px >= minBounds.x + margin &&
      px <= maxBounds.x - margin &&
      py >= minBounds.y + margin &&
      py <= maxBounds.y - margin;
    const insidePoly =
      polys.length === 0 ? insideRect : polys.some((p) => pointInPolygon({ x: px, y: py }, p));
    if (insideRect && insidePoly) {
      best = d;
      break;
    }
  }
  return best;
}

/**
 * Computes optimal ITU-R BS.775 / Dolby 5.1 speaker placement coordinates around the primary
 * listening seat, oriented toward the TV/media display and bounded inside the room walls.
 */
export function computeSurround51Plan(room: RoomState): SurroundLayoutPlan {
  const polys = extractRoomPolygons(room.walls);
  const xs = room.walls.flatMap((w) => [w.x1, w.x2]);
  const ys = room.walls.flatMap((w) => [w.y1, w.y2]);
  const minB = { x: xs.length ? Math.min(...xs) : 0, y: ys.length ? Math.min(...ys) : 0 };
  const maxB = { x: xs.length ? Math.max(...xs) : 144, y: ys.length ? Math.max(...ys) : 144 };
  const roomCenter = { x: (minB.x + maxB.x) / 2, y: (minB.y + maxB.y) / 2 };

  // 1. Primary listening position (prefer couch -> bed -> lounge chair -> room center)
  const couches = room.furniture.filter((f) => f.type === 'couch');
  const beds = room.furniture.filter((f) => f.type === 'bed');
  const chairs = room.furniture.filter((f) => f.type === 'chair');
  const seat = couches[0] ?? beds[0] ?? chairs[0] ?? null;

  const listener = seat
    ? { x: seat.x, y: seat.y, label: `${seat.name} (Sweet Spot)` }
    : { x: roomCenter.x, y: roomCenter.y, label: 'Room Center (Sweet Spot)' };

  // 2. Display / Front screen anchor (prefer tv -> tv_console)
  const display =
    room.furniture.find((f) => f.type === 'tv') ??
    room.furniture.find((f) => f.type === 'tv_console') ??
    null;

  let frontAngleRad = seat ? ((seat.rotation + 90) * Math.PI) / 180 : -Math.PI / 2;
  let screenAnchor: Vec2 | null = null;
  let screenDist = 84;

  if (display && Math.hypot(display.x - listener.x, display.y - listener.y) > 12) {
    screenAnchor = { x: display.x, y: display.y };
    frontAngleRad = Math.atan2(display.y - listener.y, display.x - listener.x);
    screenDist = Math.hypot(display.x - listener.x, display.y - listener.y);
  }

  const baseRadius = Math.max(46, Math.min(110, display ? screenDist : 76));

  const specs: Array<{
    role: SurroundTarget['role'];
    label: string;
    deg: number;
    distMult: number;
  }> = [
    { role: 'C', label: 'Center (C · 0°)', deg: 0, distMult: 0.96 },
    { role: 'FL', label: 'Front L (FL · -30°)', deg: -30, distMult: 1.0 },
    { role: 'FR', label: 'Front R (FR · +30°)', deg: 30, distMult: 1.0 },
    { role: 'SL', label: 'Surround L (SL · -110°)', deg: -110, distMult: 0.86 },
    { role: 'SR', label: 'Surround R (SR · +110°)', deg: 110, distMult: 0.86 },
    { role: 'SW', label: 'Subwoofer (LFE)', deg: 42, distMult: 1.04 },
  ];

  const targets: SurroundTarget[] = specs.map((sp) => {
    const ang = frontAngleRad + (sp.deg * Math.PI) / 180;
    const dir = { x: Math.cos(ang), y: Math.sin(ang) };
    const dist = clampRayInsideRoom(listener, dir, baseRadius * sp.distMult, polys, minB, maxB);
    const tx = Number((listener.x + dir.x * dist).toFixed(1));
    const ty = Number((listener.y + dir.y * dist).toFixed(1));
    // Speaker front (+Y local) points back toward listener: atan2(ly - ty, lx - tx) - 90deg
    const toListenerDeg = ((Math.atan2(listener.y - ty, listener.x - tx) * 180) / Math.PI) - 90;
    return {
      role: sp.role,
      label: sp.label,
      angleOffsetDeg: sp.deg,
      x: tx,
      y: ty,
      facingDeg: ((Math.round(toListenerDeg) % 360) + 360) % 360,
    };
  });

  // Match placed speakers to their best 5.1 target slot
  const speakers = room.furniture.filter((f) => f.type === 'speaker');
  const usedTargets = new Set<string>();
  const usedSpeakers = new Set<string>();

  // Priority pass for dedicated Center / Subwoofer variants
  for (const spk of speakers) {
    const prefRole =
      spk.variant === 'center_channel'
        ? 'C'
        : spk.variant === 'subwoofer'
        ? 'SW'
        : null;
    if (!prefRole) continue;
    const tgt = targets.find((t) => t.role === prefRole && !usedTargets.has(t.role));
    if (tgt) {
      tgt.assignedSpeakerId = spk.id;
      tgt.distanceError = Number(Math.hypot(spk.x - tgt.x, spk.y - tgt.y).toFixed(1));
      usedTargets.add(tgt.role);
      usedSpeakers.add(spk.id);
    }
  }

  // Remaining speakers match nearest open 5.1 slot greedily
  const remaining = speakers.filter((s) => !usedSpeakers.has(s.id));
  for (const spk of remaining) {
    let bestTarget: SurroundTarget | null = null;
    let bestDist = Infinity;
    for (const tgt of targets) {
      if (usedTargets.has(tgt.role)) continue;
      const d = Math.hypot(spk.x - tgt.x, spk.y - tgt.y);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = tgt;
      }
    }
    if (bestTarget) {
      bestTarget.assignedSpeakerId = spk.id;
      bestTarget.distanceError = Number(bestDist.toFixed(1));
      usedTargets.add(bestTarget.role);
    }
  }

  return {
    listener,
    screenAnchor,
    frontAngleRad,
    ringRadius: baseRadius,
    targets,
  };
}
