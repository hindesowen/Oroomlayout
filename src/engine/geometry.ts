import {
  AlignmentGuide,
  ClearanceMeasurement,
  ClearanceTier,
  FurnitureItem,
  Opening,
  RoomState,
  SnapIncrement,
  Wall,
} from '../types/room';

export interface Vec2 {
  x: number;
  y: number;
}

export function roundClean(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function snapValue(val: number, snap: SnapIncrement): number {
  if (!snap || snap <= 0) return roundClean(val, 2);
  return roundClean(Math.round(val / snap) * snap, 2);
}

export function formatFeetInches(inches: number): string {
  const abs = Math.abs(inches);
  const feet = Math.floor(abs / 12);
  const rem = roundClean(abs - feet * 12, 1);
  const sign = inches < 0 ? '-' : '';
  return `${sign}${feet}' ${rem}" (${roundClean(inches, 1)}")`;
}

export function formatShortInches(inches: number): string {
  const r = roundClean(inches, 1);
  return `${r}"`;
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function getWallLength(wall: Wall): number {
  return Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1);
}

export function getWallVectors(wall: Wall): {
  len: number;
  ux: number;
  uy: number;
  nx: number;
  ny: number;
} {
  const len = getWallLength(wall);
  if (len < 1e-5) {
    return { len: 0, ux: 1, uy: 0, nx: 0, ny: 1 };
  }
  const ux = (wall.x2 - wall.x1) / len;
  const uy = (wall.y2 - wall.y1) / len;
  // Inward normal for clockwise polygon in screen coords (x right, y down)
  const nx = -uy;
  const ny = ux;
  return { len, ux, uy, nx, ny };
}

export function getOpeningWorld(wall: Wall, opening: Opening) {
  const { len, ux, uy, nx, ny } = getWallVectors(wall);
  const clampedOffset = Math.max(
    opening.width / 2 + 1,
    Math.min(Math.max(opening.width / 2 + 1, len - opening.width / 2 - 1), opening.offset)
  );
  const cx = wall.x1 + ux * clampedOffset;
  const cy = wall.y1 + uy * clampedOffset;
  const halfW = opening.width / 2;
  const pStart: Vec2 = { x: cx - ux * halfW, y: cy - uy * halfW };
  const pEnd: Vec2 = { x: cx + ux * halfW, y: cy + uy * halfW };

  const hinge = opening.hingeSide === 'start' ? pStart : pEnd;
  const latch = opening.hingeSide === 'start' ? pEnd : pStart;
  const closedAngle = Math.atan2(latch.y - hinge.y, latch.x - hinge.x);

  // Determine swing direction by testing angle +/- PI/2 against wall normal * swingSide
  const targetNx = nx * opening.swingSide;
  const targetNy = ny * opening.swingSide;
  const aPlus = closedAngle + Math.PI / 2;
  const dotPlus = Math.cos(aPlus) * targetNx + Math.sin(aPlus) * targetNy;
  const openAngle = dotPlus > 0 ? closedAngle + Math.PI / 2 : closedAngle - Math.PI / 2;

  return {
    center: { x: cx, y: cy },
    pStart,
    pEnd,
    hinge,
    latch,
    closedAngle,
    openAngle,
    normal: { x: targetNx, y: targetNy },
    ux,
    uy,
    len,
  };
}

export function getDoorSwingPolygon(wall: Wall, opening: Opening, steps = 8): Vec2[] {
  if (opening.type !== 'door') return [];
  const info = getOpeningWorld(wall, opening);
  const pts: Vec2[] = [info.hinge];
  const r = Math.max(4, opening.width - 1);
  // Interpolate shortest quarter-turn from closedAngle to openAngle
  let delta = info.openAngle - info.closedAngle;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = info.closedAngle + delta * t;
    pts.push({
      x: info.hinge.x + Math.cos(a) * r,
      y: info.hinge.y + Math.sin(a) * r,
    });
  }
  return pts;
}

export function getFurnitureCorners(item: FurnitureItem, shrink = 0): Vec2[] {
  const rad = (item.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = Math.max(1, item.width / 2 - shrink);
  const hd = Math.max(1, item.depth / 2 - shrink);

  // Local: (-hw,-hd) back-left, (+hw,-hd) back-right, (+hw,+hd) front-right, (-hw,+hd) front-left
  const local: Vec2[] = [
    { x: -hw, y: -hd },
    { x: hw, y: -hd },
    { x: hw, y: hd },
    { x: -hw, y: hd },
  ];

  return local.map((p) => ({
    x: item.x + p.x * cos - p.y * sin,
    y: item.y + p.x * sin + p.y * cos,
  }));
}

/**
 * Returns one or more convex polygons representing the solid collision footprint of an item.
 * Handles L-shaped sectional couches accurately so coffee tables in the L-nook don't false-collide.
 */
export function getItemCollisionPolygons(item: FurnitureItem, shrink = 0.4): Vec2[][] {
  if (item.type === 'couch' && (item.variant === 'l_left' || item.variant === 'l_right')) {
    const rad = (item.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const hw = item.width / 2 - shrink;
    const hd = item.depth / 2 - shrink;
    const sofaDepth = Math.min(item.depth * 0.65, 36);
    const chaiseW = Math.min(item.width * 0.45, 35);

    const toWorld = (pts: Vec2[]) =>
      pts.map((p) => ({
        x: item.x + p.x * cos - p.y * sin,
        y: item.y + p.x * sin + p.y * cos,
      }));

    // Main back sofa bar along -Y
    const backBar: Vec2[] = [
      { x: -hw, y: -hd },
      { x: hw, y: -hd },
      { x: hw, y: -hd + sofaDepth },
      { x: -hw, y: -hd + sofaDepth },
    ];

    // Chaise extension along -X (l_left) or +X (l_right)
    const cx0 = item.variant === 'l_left' ? -hw : hw - chaiseW;
    const cx1 = item.variant === 'l_left' ? -hw + chaiseW : hw;
    const chaiseBar: Vec2[] = [
      { x: cx0, y: -hd + sofaDepth - 1 },
      { x: cx1, y: -hd + sofaDepth - 1 },
      { x: cx1, y: hd },
      { x: cx0, y: hd },
    ];

    return [toWorld(backBar), toWorld(chaiseBar)];
  }

  return [getFurnitureCorners(item, shrink)];
}

export function getFurnitureFrontVector(item: FurnitureItem): Vec2 {
  const rad = (item.rotation * Math.PI) / 180;
  // Local +Y rotated by rad
  return { x: -Math.sin(rad), y: Math.cos(rad) };
}

export function getFurnitureRightVector(item: FurnitureItem): Vec2 {
  const rad = (item.rotation * Math.PI) / 180;
  // Local +X rotated by rad
  return { x: Math.cos(rad), y: Math.sin(rad) };
}

export function polygonsOverlap(polyA: Vec2[], polyB: Vec2[]): boolean {
  if (polyA.length < 3 || polyB.length < 3) return false;
  const polys = [polyA, polyB];
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      const axis = { x: -(p2.y - p1.y), y: p2.x - p1.x };
      let minA = Infinity;
      let maxA = -Infinity;
      for (const p of polyA) {
        const proj = p.x * axis.x + p.y * axis.y;
        if (proj < minA) minA = proj;
        if (proj > maxA) maxA = proj;
      }
      let minB = Infinity;
      let maxB = -Infinity;
      for (const p of polyB) {
        const proj = p.x * axis.x + p.y * axis.y;
        if (proj < minB) minB = proj;
        if (proj > maxB) maxB = proj;
      }
      if (maxA <= minB + 0.01 || maxB <= minA + 0.01) {
        return false;
      }
    }
  }
  return true;
}

export function segmentsIntersect(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): boolean {
  const ccw = (p1: Vec2, p2: Vec2, p3: Vec2) =>
    (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  return (
    ccw(a1, b1, b2) !== ccw(a2, b1, b2) && ccw(a1, a2, b1) !== ccw(a1, a2, b2)
  );
}

export function segmentIntersectsPolygon(s1: Vec2, s2: Vec2, poly: Vec2[]): boolean {
  if (pointInPolygon(s1, poly) || pointInPolygon(s2, poly)) return true;
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    if (segmentsIntersect(s1, s2, p1, p2)) return true;
  }
  return false;
}

export function pointToSegmentDistance(
  p: Vec2,
  a: Vec2,
  b: Vec2
): { dist: number; closest: Vec2; t: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return { dist: distance(p, a), closest: a, t: 0 };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const closest = { x: a.x + t * dx, y: a.y + t * dy };
  return { dist: distance(p, closest), closest, t };
}

export function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function polygonAreaSqFt(poly: Vec2[]): number {
  if (poly.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    area += poly[i].x * poly[j].y - poly[j].x * poly[i].y;
  }
  return Math.abs(area) / 2 / 144;
}

const POLY_CACHE = new Map<string, Vec2[][]>();

/**
 * Extracts all bounded interior room floor polygons from an arbitrary apartment wall graph
 * (handles shared walls, T-junctions, crossing partitions, angled walls, and minor endpoint gaps).
 * Results are cached by wall geometry key for O(1) lookups during drags and hovers.
 */
export function extractRoomPolygons(walls: Wall[], eps = 4.5): Vec2[][] {
  if (walls.length < 3) return [];

  const cacheKey =
    `${eps}|` +
    walls
      .map((w) => `${w.x1.toFixed(2)},${w.y1.toFixed(2)},${w.x2.toFixed(2)},${w.y2.toFixed(2)}`)
      .join(';');
  const cached = POLY_CACHE.get(cacheKey);
  if (cached) return cached;

  const runExtraction = (snapEps: number): Vec2[][] => {
    // 1. Cluster nearly coincident wall endpoints into canonical vertices
    const vertices: Vec2[] = [];
    const getOrAddVertex = (pt: Vec2): number => {
      for (let i = 0; i < vertices.length; i++) {
        if (Math.hypot(vertices[i].x - pt.x, vertices[i].y - pt.y) <= snapEps) {
          return i;
        }
      }
      vertices.push({ x: pt.x, y: pt.y });
      return vertices.length - 1;
    };

    const rawSegs: Array<[number, number]> = [];
    for (const w of walls) {
      if (Math.hypot(w.x2 - w.x1, w.y2 - w.y1) < 1) continue;
      const a = getOrAddVertex({ x: w.x1, y: w.y1 });
      const b = getOrAddVertex({ x: w.x2, y: w.y2 });
      if (a !== b) rawSegs.push([a, b]);
    }

    // 2. Detect crossing segments and add intersection vertices
    const crossCountLimit = rawSegs.length;
    for (let i = 0; i < crossCountLimit; i++) {
      const a1 = vertices[rawSegs[i][0]];
      const a2 = vertices[rawSegs[i][1]];
      for (let j = i + 1; j < crossCountLimit; j++) {
        const b1 = vertices[rawSegs[j][0]];
        const b2 = vertices[rawSegs[j][1]];
        const dAx = a2.x - a1.x;
        const dAy = a2.y - a1.y;
        const dBx = b2.x - b1.x;
        const dBy = b2.y - b1.y;
        const denom = dAx * dBy - dAy * dBx;
        if (Math.abs(denom) < 1e-6) continue;
        const t = ((b1.x - a1.x) * dBy - (b1.y - a1.y) * dBx) / denom;
        const u = ((b1.x - a1.x) * dAy - (b1.y - a1.y) * dAx) / denom;
        if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) {
          getOrAddVertex({ x: a1.x + t * dAx, y: a1.y + t * dAy });
        }
      }
    }

    // 3. Split segments at all T-junction vertices that lie on segment interiors
    const edgeSet = new Set<string>();
    const addEdge = (u: number, v: number) => {
      if (u === v) return;
      const lo = Math.min(u, v);
      const hi = Math.max(u, v);
      edgeSet.add(`${lo}:${hi}`);
    };

    for (const [u, v] of rawSegs) {
      const a = vertices[u];
      const b = vertices[v];
      const splits: Array<{ idx: number; t: number }> = [
        { idx: u, t: 0 },
        { idx: v, t: 1 },
      ];
      for (let k = 0; k < vertices.length; k++) {
        if (k === u || k === v) continue;
        const { dist, t } = pointToSegmentDistance(vertices[k], a, b);
        if (dist <= snapEps && t > 0.015 && t < 0.985) {
          splits.push({ idx: k, t });
        }
      }
      splits.sort((p, q) => p.t - q.t);
      for (let s = 0; s < splits.length - 1; s++) {
        addEdge(splits[s].idx, splits[s + 1].idx);
      }
    }

    // 4. Build adjacency & iteratively prune degree-1 dangling partition stubs
    const adj = new Map<number, Set<number>>();
    for (const key of edgeSet) {
      const [lo, hi] = key.split(':').map(Number);
      if (!adj.has(lo)) adj.set(lo, new Set());
      if (!adj.has(hi)) adj.set(hi, new Set());
      adj.get(lo)!.add(hi);
      adj.get(hi)!.add(lo);
    }

    let pruned = true;
    while (pruned) {
      pruned = false;
      for (const [v, nbrs] of adj.entries()) {
        if (nbrs.size === 1) {
          const other = Array.from(nbrs)[0];
          adj.get(other)?.delete(v);
          adj.delete(v);
          pruned = true;
        } else if (nbrs.size === 0) {
          adj.delete(v);
        }
      }
    }

    // 5. Sort outgoing neighbors CCW by polar angle at each vertex
    const sortedNbrs = new Map<number, number[]>();
    for (const [u, nbrs] of adj.entries()) {
      const pu = vertices[u];
      const list = Array.from(nbrs).sort((a, b) => {
        const angA = Math.atan2(vertices[a].y - pu.y, vertices[a].x - pu.x);
        const angB = Math.atan2(vertices[b].y - pu.y, vertices[b].x - pu.x);
        return angA - angB;
      });
      sortedNbrs.set(u, list);
    }

    // 6. Walk unvisited directed half-edges to extract minimal bounded interior faces
    const visited = new Set<string>();
    const polygons: Vec2[][] = [];
    const maxSteps = vertices.length * 4 + 10;

    for (const [startU, list] of sortedNbrs.entries()) {
      for (const startV of list) {
        const seedKey = `${startU}->${startV}`;
        if (visited.has(seedKey)) continue;

        const cycleIdx: number[] = [];
        let u = startU;
        let v = startV;
        let closed = false;

        for (let step = 0; step < maxSteps; step++) {
          const heKey = `${u}->${v}`;
          if (visited.has(heKey)) break;
          visited.add(heKey);
          cycleIdx.push(u);

          const vNbrs = sortedNbrs.get(v);
          if (!vNbrs || vNbrs.length === 0) break;
          const backIdx = vNbrs.indexOf(u);
          if (backIdx === -1) break;
          const nextV = vNbrs[(backIdx - 1 + vNbrs.length) % vNbrs.length];
          u = v;
          v = nextV;
          if (u === startU && v === startV) {
            closed = true;
            break;
          }
        }

        if (closed && cycleIdx.length >= 3) {
          // Signed shoelace area in screen coordinates (+Y down): > 0 is interior bounded face
          const rawPoly = cycleIdx.map((idx) => vertices[idx]);
          // Strip near-collinear intermediate vertices cleanly
          const poly: Vec2[] = [];
          for (let i = 0; i < rawPoly.length; i++) {
            const prev = rawPoly[(i - 1 + rawPoly.length) % rawPoly.length];
            const cur = rawPoly[i];
            const next = rawPoly[(i + 1) % rawPoly.length];
            const cross = Math.abs(
              (cur.x - prev.x) * (next.y - cur.y) - (cur.y - prev.y) * (next.x - cur.x)
            );
            const segScale =
              Math.hypot(cur.x - prev.x, cur.y - prev.y) +
              Math.hypot(next.x - cur.x, next.y - cur.y);
            if (cross > 0.05 * Math.max(1, segScale)) {
              poly.push(cur);
            }
          }
          if (poly.length < 3) continue;

          let signedArea2 = 0;
          for (let i = 0; i < poly.length; i++) {
            const j = (i + 1) % poly.length;
            signedArea2 += poly[i].x * poly[j].y - poly[j].x * poly[i].y;
          }
          // Ignore exterior infinite boundary face (signedArea2 < 0) and tiny micro-slivers
          if (signedArea2 > 72) {
            polygons.push(poly);
          }
        }
      }
    }

    return polygons;
  };

  let polys = runExtraction(eps);
  if (polys.length === 0 && eps < 10) {
    polys = runExtraction(10);
  }
  if (POLY_CACHE.size > 40) {
    const firstKey = POLY_CACHE.keys().next().value;
    if (firstKey !== undefined) POLY_CACHE.delete(firstKey);
  }
  POLY_CACHE.set(cacheKey, polys);
  return polys;
}

/**
 * Ray-segment intersection: returns distance t >= 0 along ray (ox, oy) + t*(dx, dy)
 */
export function raySegmentIntersect(
  origin: Vec2,
  dir: Vec2,
  a: Vec2,
  b: Vec2
): number | null {
  const v1 = { x: origin.x - a.x, y: origin.y - a.y };
  const v2 = { x: b.x - a.x, y: b.y - a.y };
  const v3 = { x: -dir.y, y: dir.x };
  const dot = v2.x * v3.x + v2.y * v3.y;
  if (Math.abs(dot) < 1e-6) return null;
  const t1 = (v2.x * v1.y - v2.y * v1.x) / dot;
  const t2 = (v1.x * v3.x + v1.y * v3.y) / dot;
  if (t1 >= 0 && t2 >= -0.001 && t2 <= 1.001) {
    return t1;
  }
  return null;
}

export function rayPolygonIntersect(origin: Vec2, dir: Vec2, poly: Vec2[]): number | null {
  let best: number | null = null;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const t = raySegmentIntersect(origin, dir, a, b);
    if (t !== null && (best === null || t < best)) {
      best = t;
    }
  }
  return best;
}

export function classifyClearance(inches: number): ClearanceTier {
  if (inches < 24) return 'cramped';
  if (inches < 30) return 'minimal';
  if (inches < 36) return 'standard';
  return 'generous';
}

/**
 * Computes clearance rays from the 4 faces of a furniture item to the nearest wall or other item.
 */
export function computeItemClearances(
  item: FurnitureItem,
  room: RoomState
): ClearanceMeasurement[] {
  const front = getFurnitureFrontVector(item);
  const right = getFurnitureRightVector(item);
  const back = { x: -front.x, y: -front.y };
  const left = { x: -right.x, y: -right.y };

  const dirs: Array<{
    direction: 'left' | 'right' | 'front' | 'back';
    dir: Vec2;
    halfExtent: number;
    spanHalf: number;
    spanVec: Vec2;
  }> = [
    {
      direction: 'left',
      dir: left,
      halfExtent: item.width / 2,
      spanHalf: item.depth / 2,
      spanVec: front,
    },
    {
      direction: 'right',
      dir: right,
      halfExtent: item.width / 2,
      spanHalf: item.depth / 2,
      spanVec: front,
    },
    {
      direction: 'front',
      dir: front,
      halfExtent: item.depth / 2,
      spanHalf: item.width / 2,
      spanVec: right,
    },
    {
      direction: 'back',
      dir: back,
      halfExtent: item.depth / 2,
      spanHalf: item.width / 2,
      spanVec: right,
    },
  ];

  const itemMinZ = item.elevation ?? 0;
  const itemMaxZ = itemMinZ + item.height;

  const otherPolys = room.furniture
    .filter((f) => {
      if (f.id === item.id || f.type === 'rug') return false;
      const oMinZ = f.elevation ?? 0;
      const oMaxZ = oMinZ + f.height;
      return itemMinZ < oMaxZ - 0.5 && oMinZ < itemMaxZ - 0.5;
    })
    .flatMap((f) => getItemCollisionPolygons(f, 0).map((poly) => ({ id: f.id, poly })));

  const results: ClearanceMeasurement[] = [];

  for (const d of dirs) {
    // For beds, left/right walkway clearance is measured along the walkable lower 70%,
    // so nightstands parked beside the headboard don't falsely report as cramped side walkways.
    const samples =
      item.type === 'bed' && (d.direction === 'left' || d.direction === 'right')
        ? [0.1, 0.45, 0.78]
        : [-0.65, 0, 0.65];
    let bestDist = Infinity;
    let bestOrigin: Vec2 = {
      x: item.x + d.dir.x * d.halfExtent,
      y: item.y + d.dir.y * d.halfExtent,
    };

    for (const s of samples) {
      const origin: Vec2 = {
        x: item.x + d.dir.x * d.halfExtent + d.spanVec.x * (d.spanHalf * s),
        y: item.y + d.dir.y * d.halfExtent + d.spanVec.y * (d.spanHalf * s),
      };

      for (const wall of room.walls) {
        const hit = raySegmentIntersect(
          origin,
          d.dir,
          { x: wall.x1, y: wall.y1 },
          { x: wall.x2, y: wall.y2 }
        );
        if (hit !== null && hit > 0.25 && hit < bestDist) {
          // Account for half wall thickness for clearer visual touch
          bestDist = Math.max(0, hit - wall.thickness / 2);
          bestOrigin = origin;
        }
      }

      for (const other of otherPolys) {
        const hit = rayPolygonIntersect(origin, d.dir, other.poly);
        if (hit !== null && hit > 0.25 && hit < bestDist) {
          bestDist = hit;
          bestOrigin = origin;
        }
      }
    }

    // Only emit clearance measurements that hit something meaningful inside 180" and are >= 0.5"
    if (bestDist < 220 && bestDist >= 1.5) {
      const distRounded = roundClean(bestDist, 1);
      results.push({
        id: `clr-${item.id}-${d.direction}`,
        itemId: item.id,
        direction: d.direction,
        x1: bestOrigin.x,
        y1: bestOrigin.y,
        x2: bestOrigin.x + d.dir.x * bestDist,
        y2: bestOrigin.y + d.dir.y * bestDist,
        distance: distRounded,
        tier: classifyClearance(distRounded),
        label: formatShortInches(distRounded),
      });
    }
  }

  return results;
}

/**
 * Superfine snap + optional smart alignment to wall inner faces and other furniture edges/centers.
 */
export function snapItemPosition(
  rawX: number,
  rawY: number,
  item: FurnitureItem,
  room: RoomState,
  snap: SnapIncrement,
  enableSmartAlign: boolean
): { x: number; y: number; guides: AlignmentGuide[] } {
  let x = snapValue(rawX, snap);
  let y = snapValue(rawY, snap);
  const guides: AlignmentGuide[] = [];

  if (!enableSmartAlign) {
    return { x, y, guides };
  }

  // Only align cleanly if item is roughly axis-aligned or using bounding box
  const rad = (item.rotation * Math.PI) / 180;
  const hw =
    (Math.abs(Math.cos(rad)) * item.width + Math.abs(Math.sin(rad)) * item.depth) / 2;
  const hd =
    (Math.abs(Math.sin(rad)) * item.width + Math.abs(Math.cos(rad)) * item.depth) / 2;

  // Scale magnetic alignment threshold to snap step so superfine 0.25"/0.5" never gets hijacked 2.5" away
  const threshold = snap === 0 ? 1.2 : Math.min(1.4, Math.max(0.28, snap * 0.45));

  const candidateXs: Array<{ val: number; lineY1: number; lineY2: number }> = [];
  const candidateYs: Array<{ val: number; lineX1: number; lineX2: number }> = [];

  for (const w of room.walls) {
    if (Math.abs(w.x1 - w.x2) < 1) {
      const inset = w.thickness / 2;
      candidateXs.push(
        { val: w.x1 + inset, lineY1: Math.min(w.y1, w.y2), lineY2: Math.max(w.y1, w.y2) },
        { val: w.x1 - inset, lineY1: Math.min(w.y1, w.y2), lineY2: Math.max(w.y1, w.y2) }
      );
    }
    if (Math.abs(w.y1 - w.y2) < 1) {
      const inset = w.thickness / 2;
      candidateYs.push(
        { val: w.y1 + inset, lineX1: Math.min(w.x1, w.x2), lineX2: Math.max(w.x1, w.x2) },
        { val: w.y1 - inset, lineX1: Math.min(w.x1, w.x2), lineX2: Math.max(w.x1, w.x2) }
      );
    }
  }

  for (const other of room.furniture) {
    if (other.id === item.id) continue;
    const orad = (other.rotation * Math.PI) / 180;
    const ohw =
      (Math.abs(Math.cos(orad)) * other.width + Math.abs(Math.sin(orad)) * other.depth) / 2;
    const ohd =
      (Math.abs(Math.sin(orad)) * other.width + Math.abs(Math.cos(orad)) * other.depth) / 2;
    const minY = Math.min(y - hd, other.y - ohd);
    const maxY = Math.max(y + hd, other.y + ohd);
    const minX = Math.min(x - hw, other.x - ohw);
    const maxX = Math.max(x + hw, other.x + ohw);

    candidateXs.push(
      { val: other.x, lineY1: minY, lineY2: maxY },
      { val: other.x - ohw, lineY1: minY, lineY2: maxY },
      { val: other.x + ohw, lineY1: minY, lineY2: maxY }
    );
    candidateYs.push(
      { val: other.y, lineX1: minX, lineX2: maxX },
      { val: other.y - ohd, lineX1: minX, lineX2: maxX },
      { val: other.y + ohd, lineX1: minX, lineX2: maxX }
    );
  }

  // Check X edges & center against candidates
  let bestDx = threshold;
  let snappedX = x;
  let guideX: AlignmentGuide | null = null;
  for (const c of candidateXs) {
    for (const anchorOffset of [-hw, 0, hw]) {
      const delta = c.val - (rawX + anchorOffset);
      if (Math.abs(delta) < Math.abs(bestDx)) {
        bestDx = delta;
        snappedX = roundClean(c.val - anchorOffset, 2);
        guideX = { x1: c.val, y1: c.lineY1, x2: c.val, y2: c.lineY2 };
      }
    }
  }
  if (guideX) {
    x = snappedX;
    guides.push(guideX);
  }

  let bestDy = threshold;
  let snappedY = y;
  let guideY: AlignmentGuide | null = null;
  for (const c of candidateYs) {
    for (const anchorOffset of [-hd, 0, hd]) {
      const delta = c.val - (rawY + anchorOffset);
      if (Math.abs(delta) < Math.abs(bestDy)) {
        bestDy = delta;
        snappedY = roundClean(c.val - anchorOffset, 2);
        guideY = { x1: c.lineX1, y1: c.val, x2: c.lineX2, y2: c.val };
      }
    }
  }
  if (guideY) {
    y = snappedY;
    guides.push(guideY);
  }

  return { x, y, guides };
}
