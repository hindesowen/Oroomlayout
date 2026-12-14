import {
  ClearanceMeasurement,
  DiagnosticNote,
  FurnitureItem,
  Opening,
  RoomState,
  Wall,
} from '../types/room';
import {
  computeItemClearances,
  distance,
  extractRoomPolygons,
  formatShortInches,
  getDoorSwingPolygon,
  getFurnitureCorners,
  getFurnitureFrontVector,
  getItemCollisionPolygons,
  getOpeningWorld,
  getWallVectors,
  pointInPolygon,
  pointToSegmentDistance,
  polygonsOverlap,
  rayPolygonIntersect,
  segmentIntersectsPolygon,
  segmentsIntersect,
  Vec2,
} from './geometry';

export interface AnalysisResult {
  notes: DiagnosticNote[];
  problemCount: number;
  warningCount: number;
  fengShuiIssues: number;
  fengShuiScore: number;
  clearancesByItem: Record<string, ClearanceMeasurement[]>;
  errorItemIds: Set<string>;
  warningItemIds: Set<string>;
  roomAreaSqFt: number;
}

function isChairTuckedAtDesk(chair: FurnitureItem, other: FurnitureItem): boolean {
  if (chair.type !== 'chair' && other.type !== 'chair') return false;
  const c = chair.type === 'chair' ? chair : other;
  const target = chair.type === 'chair' ? other : chair;
  if (target.type !== 'desk' && target.type !== 'vanity') return false;

  const targetFront = getFurnitureFrontVector(target);
  const toChair = { x: c.x - target.x, y: c.y - target.y };
  const forwardDist = toChair.x * targetFront.x + toChair.y * targetFront.y;
  // Chair center is in front of desk/vanity and not deeply buried inside the solid back
  return forwardDist > target.depth * 0.15;
}

function rayHitsSegmentClear(
  origin: Vec2,
  target: Vec2,
  walls: Wall[],
  blockingPolys: Vec2[][]
): boolean {
  for (const w of walls) {
    // Only check walls if endpoints aren't right on the wall
    const d1 = pointToSegmentDistance(origin, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }).dist;
    const d2 = pointToSegmentDistance(target, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }).dist;
    if (d1 < 6 || d2 < 6) continue;
    if (segmentsIntersect(origin, target, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 })) {
      return false;
    }
  }
  for (const poly of blockingPolys) {
    if (pointInPolygon(origin, poly) || pointInPolygon(target, poly)) continue;
    if (segmentIntersectsPolygon(origin, target, poly)) return false;
  }
  return true;
}

export function analyzeRoom(room: RoomState): AnalysisResult {
  const notes: DiagnosticNote[] = [];
  const clearancesByItem: Record<string, ClearanceMeasurement[]> = {};
  const errorItemIds = new Set<string>();
  const warningItemIds = new Set<string>();

  const roomPolys = extractRoomPolygons(room.walls);
  const roomAreaSqFt = roomPolys.reduce((acc, p) => {
    let a = 0;
    for (let i = 0; i < p.length; i++) {
      const j = (i + 1) % p.length;
      a += p[i].x * p[j].y - p[j].x * p[i].y;
    }
    return acc + Math.abs(a) / 2 / 144;
  }, 0);

  const itemPolys = new Map<string, Vec2[][]>();
  for (const item of room.furniture) {
    itemPolys.set(item.id, getItemCollisionPolygons(item, 0.4));
    clearancesByItem[item.id] =
      item.type === 'rug' || item.type === 'floor_pad' ? [] : computeItemClearances(item, room);
  }

  // 1. Overlapping furniture (checks both 2D footprint AND vertical Z range; rugs sit flat underneath!)
  for (let i = 0; i < room.furniture.length; i++) {
    for (let j = i + 1; j < room.furniture.length; j++) {
      const a = room.furniture[i];
      const b = room.furniture[j];
      if (
        a.type === 'rug' ||
        b.type === 'rug' ||
        a.type === 'floor_pad' ||
        b.type === 'floor_pad' ||
        a.type === 'floor_trim' ||
        b.type === 'floor_trim' ||
        a.type === 'curtains' ||
        b.type === 'curtains'
      ) {
        continue;
      }
      const aMinZ = a.elevation ?? 0;
      const aMaxZ = aMinZ + a.height;
      const bMinZ = b.elevation ?? 0;
      const bMaxZ = bMinZ + b.height;
      if (aMaxZ <= bMinZ + 0.5 || bMaxZ <= aMinZ + 0.5) {
        continue;
      }
      const polysA = itemPolys.get(a.id)!;
      const polysB = itemPolys.get(b.id)!;
      const overlaps = polysA.some((pa) => polysB.some((pb) => polygonsOverlap(pa, pb)));
      if (overlaps) {
        if (isChairTuckedAtDesk(a, b)) {
          continue;
        }
        errorItemIds.add(a.id);
        errorItemIds.add(b.id);
        notes.push({
          id: `overlap-${a.id}-${b.id}`,
          category: 'problem',
          severity: 'error',
          title: 'Overlapping Furniture',
          message: `"${a.name}" and "${b.name}" are overlapping each other.`,
          suggestion: 'Move or rotate one of the items so they have clean separation.',
          relatedItemIds: [a.id, b.id],
          anchor: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        });
      }
    }
  }

  // 2. Wall intersections & outside room bounds
  for (const item of room.furniture) {
    if (
      item.type === 'floor_trim' ||
      item.type === 'floor_pad' ||
      item.type === 'curtains' ||
      item.type === 'picture_frame' ||
      item.type === 'string_lights' ||
      (item.type === 'tv' && (item.elevation ?? 0) >= 24)
    ) {
      continue;
    }
    const poly = getFurnitureCorners(item, 0.25);
    let hitsWall = false;
    for (const wall of room.walls) {
      // Shrink wall centerline check slightly for thickness tolerance
      const { len, ux, uy } = getWallVectors(wall);
      if (len < 2) continue;
      const wa = { x: wall.x1 + ux * 0.5, y: wall.y1 + uy * 0.5 };
      const wb = { x: wall.x2 - ux * 0.5, y: wall.y2 - uy * 0.5 };
      if (segmentIntersectsPolygon(wa, wb, poly)) {
        hitsWall = true;
        errorItemIds.add(item.id);
        notes.push({
          id: `wall-hit-${item.id}-${wall.id}`,
          category: 'problem',
          severity: 'error',
          title: 'Item Crossing Wall',
          message: `"${item.name}" is intersecting a wall.`,
          suggestion: 'Pull the item inside the room boundary.',
          relatedItemIds: [item.id],
          relatedWallIds: [wall.id],
          anchor: { x: item.x, y: item.y },
        });
        break;
      }
    }

    if (!hitsWall && roomPolys.length > 0) {
      const insideAny = roomPolys.some((p) => pointInPolygon({ x: item.x, y: item.y }, p));
      if (!insideAny) {
        errorItemIds.add(item.id);
        notes.push({
          id: `outside-${item.id}`,
          category: 'problem',
          severity: 'error',
          title: 'Outside Room Boundary',
          message: `"${item.name}" is outside the enclosed room walls.`,
          suggestion: 'Drag this item back inside the room.',
          relatedItemIds: [item.id],
          anchor: { x: item.x, y: item.y },
        });
      }
    }
  }

  // 3. Door swing & access obstructions
  const doorInfos: Array<{ opening: Opening; wall: Wall; world: ReturnType<typeof getOpeningWorld> }> = [];
  const windowInfos: Array<{ opening: Opening; wall: Wall; world: ReturnType<typeof getOpeningWorld> }> = [];

  for (const op of room.openings) {
    const wall = room.walls.find((w) => w.id === op.wallId);
    if (!wall) continue;
    const world = getOpeningWorld(wall, op);
    if (op.type === 'door') {
      doorInfos.push({ opening: op, wall, world });
      const swingPoly = getDoorSwingPolygon(wall, op, 8);
      for (const item of room.furniture) {
        if (item.type === 'rug' || item.type === 'floor_pad' || item.type === 'floor_trim') continue;
        const zMin = item.elevation ?? 0;
        if (zMin >= op.height) continue; // mounted entirely above door top
        const polys = itemPolys.get(item.id)!;
        if (polys.some((p) => polygonsOverlap(swingPoly, p))) {
          errorItemIds.add(item.id);
          notes.push({
            id: `door-swing-${op.id}-${item.id}`,
            category: 'problem',
            severity: 'error',
            title: 'Door Swing Blocked',
            message: `"${item.name}" sits inside the door swing arc (${formatShortInches(op.width)} door).`,
            suggestion: 'Move the item out of the dashed door swing zone or flip the door hinge/swing.',
            relatedItemIds: [item.id],
            relatedOpeningIds: [op.id],
            anchor: world.center,
          });
        }
      }
    } else {
      windowInfos.push({ opening: op, wall, world });
      // Window blockage by furniture intersecting vertical window span
      for (const item of room.furniture) {
        const zMin = item.elevation ?? 0;
        const zMax = zMin + item.height;
        if (zMax <= op.sillHeight + 4 || zMin >= op.sillHeight + op.height) continue;
        const distToWindow = pointToSegmentDistance(
          { x: item.x, y: item.y },
          world.pStart,
          world.pEnd
        ).dist;
        const maxExtent = Math.max(item.width, item.depth) / 2 + 10;
        if (distToWindow < maxExtent) {
          // Check closer via corners
          const corners = getFurnitureCorners(item);
          const minCornerDist = Math.min(
            ...corners.map((c) => pointToSegmentDistance(c, world.pStart, world.pEnd).dist)
          );
          if (minCornerDist < 8) {
            warningItemIds.add(item.id);
            notes.push({
              id: `window-block-${op.id}-${item.id}`,
              category: 'problem',
              severity: 'warning',
              title: 'Window Partially Blocked',
              message: `"${item.name}" overlaps the window height (${op.sillHeight}"–${op.sillHeight + op.height}").`,
              suggestion: 'Relocate tall shelving, mirrors, or wardrobes away from windows for natural light.',
              relatedItemIds: [item.id],
              relatedOpeningIds: [op.id],
              anchor: world.center,
            });
          }
        }
      }
    }
  }

  // 4. Walkway & functional front clearance checks
  for (const item of room.furniture) {
    const clrs = clearancesByItem[item.id] || [];
    const frontClr = clrs.find((c) => c.direction === 'front');

    // Functional front access requirements
    if (item.type === 'dresser' && frontClr && frontClr.distance < 24) {
      warningItemIds.add(item.id);
      notes.push({
        id: `front-dresser-${item.id}`,
        category: 'problem',
        severity: frontClr.distance < 16 ? 'error' : 'warning',
        title: 'Tight Dresser Drawer Clearance',
        message: `"${item.name}" only has ${formatShortInches(frontClr.distance)} in front for pulling out drawers.`,
        suggestion: 'Leave at least 24"–30" in front of a dresser to open drawers comfortably.',
        relatedItemIds: [item.id],
        anchor: { x: frontClr.x1, y: frontClr.y1 },
      });
    } else if (item.type === 'clothes_shelf' && frontClr && frontClr.distance < 24) {
      warningItemIds.add(item.id);
      notes.push({
        id: `front-shelf-${item.id}`,
        category: 'problem',
        severity: frontClr.distance < 16 ? 'error' : 'warning',
        title: 'Tight Clothes Rack Access',
        message: `"${item.name}" only has ${formatShortInches(frontClr.distance)} in front to reach hanging clothes.`,
        suggestion: 'Allow at least 24" in front of open hanging shelves.',
        relatedItemIds: [item.id],
        anchor: { x: frontClr.x1, y: frontClr.y1 },
      });
    } else if ((item.type === 'desk' || item.type === 'vanity') && frontClr && frontClr.distance < 26) {
      // Check if it's just a chair parked in front
      const frontVec = getFurnitureFrontVector(item);
      const hasChairInFront = room.furniture.some(
        (f) =>
          f.type === 'chair' &&
          distance({ x: f.x, y: f.y }, { x: item.x + frontVec.x * (item.depth / 2 + 12), y: item.y + frontVec.y * (item.depth / 2 + 12) }) < 18
      );
      if (!hasChairInFront) {
        warningItemIds.add(item.id);
        notes.push({
          id: `front-desk-${item.id}`,
          category: 'problem',
          severity: 'warning',
          title: `Tight ${item.type === 'vanity' ? 'Vanity' : 'Desk'} Seating Space`,
          message: `"${item.name}" only has ${formatShortInches(frontClr.distance)} in front.`,
          suggestion: 'Leave at least 28"–36" in front for a chair and legroom.',
          relatedItemIds: [item.id],
          anchor: { x: frontClr.x1, y: frontClr.y1 },
        });
      }
    } else if (
      (item.type === 'fridge' || item.type === 'stove') &&
      frontClr &&
      frontClr.distance < 26
    ) {
      warningItemIds.add(item.id);
      notes.push({
        id: `front-appliance-${item.id}`,
        category: 'problem',
        severity: frontClr.distance < 18 ? 'error' : 'warning',
        title: `Tight ${item.type === 'fridge' ? 'Fridge Door' : 'Oven'} Clearance`,
        message: `"${item.name}" only has ${formatShortInches(frontClr.distance)} in front to open safely.`,
        suggestion: 'Leave at least 28"–36" of working clearance in front of kitchen appliances.',
        relatedItemIds: [item.id],
        anchor: { x: frontClr.x1, y: frontClr.y1 },
      });
    } else if (item.type === 'standing_mirror' && frontClr && frontClr.distance < 30) {
      warningItemIds.add(item.id);
      notes.push({
        id: `front-mirror-${item.id}`,
        category: 'problem',
        severity: 'warning',
        title: 'Cramped Mirror Viewing Distance',
        message: `"${item.name}" only has ${formatShortInches(frontClr.distance)} of standing space in front.`,
        suggestion: 'Give yourself 30"+ in front of a full-length mirror.',
        relatedItemIds: [item.id],
        anchor: { x: frontClr.x1, y: frontClr.y1 },
      });
    }

    // Wall-mounted shelf needs a wall behind its back (-Y) edge
    if (
      (item.type === 'clothes_shelf' || item.type === 'empty_wall_shelf') &&
      (item.elevation ?? 0) > 0 &&
      room.walls.length > 0
    ) {
      const front = getFurnitureFrontVector(item);
      const backCenter = {
        x: item.x - front.x * (item.depth / 2),
        y: item.y - front.y * (item.depth / 2),
      };
      const minWallDist = Math.min(
        ...room.walls.map(
          (w) =>
            pointToSegmentDistance(backCenter, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }).dist -
            w.thickness / 2
        )
      );
      if (minWallDist > 6) {
        warningItemIds.add(item.id);
        notes.push({
          id: `wall-mount-${item.id}`,
          category: 'problem',
          severity: 'warning',
          title: 'Wall Shelf Not Against Wall',
          message: `"${item.name}" is a wall-mounted shelf (${formatShortInches(minWallDist)} from nearest wall).`,
          suggestion: 'Slide the back of the shelf flush against a wall and rotate so it faces into the room.',
          relatedItemIds: [item.id],
          anchor: backCenter,
        });
      }
    }

    // Bed walkway check (< 24" cramped when it's not touching wall by design)
    if (item.type === 'bed') {
      for (const c of clrs) {
        if (c.direction === 'back') continue; // headboard is supposed to be against a wall
        if (c.distance < 24 && c.distance >= 1.5) {
          if (c.distance < 18) errorItemIds.add(item.id);
          else warningItemIds.add(item.id);
          notes.push({
            id: `bed-clr-${item.id}-${c.direction}`,
            category: 'problem',
            severity: c.distance < 18 ? 'error' : 'warning',
            title: `Cramped Bed ${c.direction === 'front' ? 'Foot' : c.direction === 'left' ? 'Left' : 'Right'} Clearance`,
            message: `${formatShortInches(c.distance)} walkway on the ${c.direction} side of "${item.name}" (<24" cramped).`,
            suggestion: 'Aim for 24" minimum (30"+ ideal) for comfortable walking and bed-making.',
            relatedItemIds: [item.id],
            anchor: { x: (c.x1 + c.x2) / 2, y: (c.y1 + c.y2) / 2 },
          });
        }
      }
    }
  }

  // ==================== FENG SHUI ANALYSIS ====================
  let fengShuiScore = 100;
  let fengShuiIssues = 0;

  const beds = room.furniture.filter((f) => f.type === 'bed');
  const mirrors = room.furniture.filter((f) => f.type === 'standing_mirror' || f.type === 'vanity');
  const desks = room.furniture.filter((f) => f.type === 'desk' || f.type === 'vanity');

  // F1. Bed Feng Shui
  for (const bed of beds) {
    const front = getFurnitureFrontVector(bed);
    const back = { x: -front.x, y: -front.y };
    const headCenter: Vec2 = {
      x: bed.x + back.x * (bed.depth / 2),
      y: bed.y + back.y * (bed.depth / 2),
    };
    const footCenter: Vec2 = {
      x: bed.x + front.x * (bed.depth / 2),
      y: bed.y + front.y * (bed.depth / 2),
    };

    // Check solid wall behind headboard
    let headboardOnWall = false;
    let headboardUnderWindow = false;
    for (const wall of room.walls) {
      const dist = pointToSegmentDistance(
        headCenter,
        { x: wall.x1, y: wall.y1 },
        { x: wall.x2, y: wall.y2 }
      ).dist;
      if (dist <= wall.thickness / 2 + 6) {
        // Also ensure bed back roughly aligns with wall normal
        const { nx, ny } = getWallVectors(wall);
        const align = Math.abs(front.x * nx + front.y * ny);
        if (align > 0.7) {
          headboardOnWall = true;
          // Check if a window overlaps headboard along this wall
          for (const win of windowInfos) {
            if (win.wall.id === wall.id) {
              const dWin = pointToSegmentDistance(headCenter, win.world.pStart, win.world.pEnd).dist;
              if (dWin < bed.width * 0.45) {
                headboardUnderWindow = true;
              }
            }
          }
        }
      }
    }

    if (!headboardOnWall && room.walls.length > 0) {
      fengShuiScore -= 12;
      fengShuiIssues++;
      notes.push({
        id: `fs-bed-float-${bed.id}`,
        category: 'feng_shui',
        severity: 'warning',
        title: 'Feng Shui: Bed Lacks Solid Wall Support',
        message: `"${bed.name}" headboard is not anchored against a solid wall.`,
        suggestion: 'Place the headboard flush against a solid wall for grounding and restful support.',
        relatedItemIds: [bed.id],
        anchor: headCenter,
      });
    } else if (headboardUnderWindow) {
      fengShuiScore -= 10;
      fengShuiIssues++;
      notes.push({
        id: `fs-bed-window-${bed.id}`,
        category: 'feng_shui',
        severity: 'warning',
        title: 'Feng Shui: Headboard Under Window',
        message: `"${bed.name}" headboard sits directly beneath a window.`,
        suggestion: 'Move the bed to a solid wall if possible, or use heavy blackout curtains for stability.',
        relatedItemIds: [bed.id],
        anchor: headCenter,
      });
    } else if (headboardOnWall) {
      notes.push({
        id: `fs-bed-support-good-${bed.id}`,
        category: 'feng_shui',
        severity: 'good',
        title: 'Feng Shui: Strong Headboard Backing',
        message: `"${bed.name}" is anchored against a solid wall without a window behind your head.`,
        relatedItemIds: [bed.id],
      });
    }

    // Check Bed vs Door (Command position & Coffin position)
    for (const door of doorInfos) {
      const doorCenter = door.world.center;
      const toDoor = { x: doorCenter.x - bed.x, y: doorCenter.y - bed.y };
      const distDoor = Math.hypot(toDoor.x, toDoor.y) || 1;
      const dotFront = (toDoor.x * front.x + toDoor.y * front.y) / distDoor;
      const perpDist = Math.abs(
        (doorCenter.x - bed.x) * -front.y + (doorCenter.y - bed.y) * front.x
      );

      // Coffin position: bed feet point straight out the door axis (dotFront > 0.88 and door overlaps bed width)
      if (dotFront > 0.85 && perpDist < bed.width * 0.55) {
        fengShuiScore -= 18;
        fengShuiIssues++;
        notes.push({
          id: `fs-coffin-${bed.id}-${door.opening.id}`,
          category: 'feng_shui',
          severity: 'warning',
          title: 'Feng Shui: Bed in "Coffin Position"',
          message: `Feet of "${bed.name}" point directly in line with the door.`,
          suggestion: 'Shift the bed diagonally out of the door path, or place a bench/dresser between foot and door.',
          relatedItemIds: [bed.id],
          relatedOpeningIds: [door.opening.id],
          anchor: footCenter,
        });
      } else if (dotFront < -0.25) {
        // Door is behind the headboard line!
        fengShuiScore -= 15;
        fengShuiIssues++;
        notes.push({
          id: `fs-bed-behind-door-${bed.id}-${door.opening.id}`,
          category: 'feng_shui',
          severity: 'warning',
          title: 'Feng Shui: Door Behind Bed View',
          message: `You cannot see the door from "${bed.name}" because it sits behind the headboard line.`,
          suggestion: 'Reposition the bed to a wall where you have a diagonal view of the door.',
          relatedItemIds: [bed.id],
          relatedOpeningIds: [door.opening.id],
          anchor: headCenter,
        });
      } else {
        notes.push({
          id: `fs-bed-command-good-${bed.id}-${door.opening.id}`,
          category: 'feng_shui',
          severity: 'good',
          title: 'Feng Shui: Bed in Command Position',
          message: `"${bed.name}" has a clear diagonal view of the door without sitting directly in its path.`,
          relatedItemIds: [bed.id],
          relatedOpeningIds: [door.opening.id],
        });
      }
    }

    // Bedside balance for Full/Queen/King beds
    if (bed.width >= 50) {
      const clrs = clearancesByItem[bed.id] || [];
      const leftClr = clrs.find((c) => c.direction === 'left');
      const rightClr = clrs.find((c) => c.direction === 'right');
      const leftTight = leftClr && leftClr.distance < 12;
      const rightTight = rightClr && rightClr.distance < 12;
      if (leftTight !== rightTight) {
        fengShuiScore -= 8;
        fengShuiIssues++;
        notes.push({
          id: `fs-bed-balance-${bed.id}`,
          category: 'feng_shui',
          severity: 'info',
          title: 'Feng Shui: One-Sided Bed Access',
          message: `"${bed.name}" is pushed tightly against a wall on one side.`,
          suggestion: 'If space permits, pull the bed out slightly so both sides have balanced walkway & nightstand energy.',
          relatedItemIds: [bed.id],
          anchor: { x: bed.x, y: bed.y },
        });
      }
    }
  }

  // F2. Mirrors facing Bed or Door
  for (const mirror of mirrors) {
    const front = getFurnitureFrontVector(mirror);
    const origin = {
      x: mirror.x + front.x * (mirror.depth / 2 + 1),
      y: mirror.y + front.y * (mirror.depth / 2 + 1),
    };

    for (const bed of beds) {
      const bedPoly = getFurnitureCorners(bed);
      const hit = rayPolygonIntersect(origin, front, bedPoly);
      if (hit !== null && hit < 220) {
        // Ensure no wall blocks the mirror ray
        const targetPt = { x: origin.x + front.x * hit, y: origin.y + front.y * hit };
        const clear = rayHitsSegmentClear(origin, targetPt, room.walls, []);
        if (clear) {
          fengShuiScore -= 14;
          fengShuiIssues++;
          notes.push({
            id: `fs-mirror-bed-${mirror.id}-${bed.id}`,
            category: 'feng_shui',
            severity: 'warning',
            title: 'Feng Shui: Mirror Facing Bed',
            message: `"${mirror.name}" reflects directly toward "${bed.name}".`,
            suggestion: 'Angle or move the mirror so it does not reflect the bed while sleeping (said to disturb rest).',
            relatedItemIds: [mirror.id, bed.id],
            anchor: { x: mirror.x, y: mirror.y },
          });
        }
      }
    }

    for (const door of doorInfos) {
      const toDoor = {
        x: door.world.center.x - origin.x,
        y: door.world.center.y - origin.y,
      };
      const d = Math.hypot(toDoor.x, toDoor.y) || 1;
      const dot = (toDoor.x * front.x + toDoor.y * front.y) / d;
      if (dot > 0.9 && d < 220) {
        const clear = rayHitsSegmentClear(origin, door.world.center, room.walls, []);
        if (clear) {
          fengShuiScore -= 10;
          fengShuiIssues++;
          notes.push({
            id: `fs-mirror-door-${mirror.id}-${door.opening.id}`,
            category: 'feng_shui',
            severity: 'warning',
            title: 'Feng Shui: Mirror Facing Door',
            message: `"${mirror.name}" faces the entrance door directly.`,
            suggestion: 'Angle the mirror toward a side wall or window instead of bouncing incoming energy straight out.',
            relatedItemIds: [mirror.id],
            relatedOpeningIds: [door.opening.id],
            anchor: { x: mirror.x, y: mirror.y },
          });
        }
      }
    }
  }

  // F3. Desk / Vanity Command Position
  for (const desk of desks) {
    const front = getFurnitureFrontVector(desk); // user sits on front side looking toward -front (into desk)
    for (const door of doorInfos) {
      const userPos = {
        x: desk.x + front.x * (desk.depth / 2 + 12),
        y: desk.y + front.y * (desk.depth / 2 + 12),
      };
      const toDoor = {
        x: door.world.center.x - userPos.x,
        y: door.world.center.y - userPos.y,
      };
      const dist = Math.hypot(toDoor.x, toDoor.y) || 1;
      // User faces -front; so if door is in +front direction, door is behind user's back!
      const dotBack = (toDoor.x * front.x + toDoor.y * front.y) / dist;
      if (dotBack > 0.75) {
        fengShuiScore -= 8;
        fengShuiIssues++;
        notes.push({
          id: `fs-desk-back-${desk.id}-${door.opening.id}`,
          category: 'feng_shui',
          severity: 'info',
          title: `Feng Shui: Back to Door at ${desk.name}`,
          message: `Sitting at "${desk.name}" puts your back toward the room door.`,
          suggestion: 'If possible, angle the desk to see the door in your peripheral view, or place a small mirror on the desk.',
          relatedItemIds: [desk.id],
          relatedOpeningIds: [door.opening.id],
          anchor: { x: desk.x, y: desk.y },
        });
      }
    }
  }

  // F4. Door-to-Window Direct Energy Flow
  for (const door of doorInfos) {
    for (const win of windowInfos) {
      const d = distance(door.world.center, win.world.center);
      if (d < 24) continue;
      // Check if door normal roughly aims toward window center
      const dir = {
        x: (win.world.center.x - door.world.center.x) / d,
        y: (win.world.center.y - door.world.center.y) / d,
      };
      const alignDoor = dir.x * door.world.normal.x + dir.y * door.world.normal.y;
      const alignWin = -dir.x * win.world.normal.x + -dir.y * win.world.normal.y;
      if (alignDoor > 0.85 && alignWin > 0.85) {
        const blockingPolys = room.furniture
          .filter((f) => f.height > 26)
          .map((f) => getFurnitureCorners(f));
        if (rayHitsSegmentClear(door.world.center, win.world.center, room.walls, blockingPolys)) {
          fengShuiScore -= 6;
          fengShuiIssues++;
          notes.push({
            id: `fs-door-win-${door.opening.id}-${win.opening.id}`,
            category: 'feng_shui',
            severity: 'info',
            title: 'Feng Shui: Direct Door-to-Window Path',
            message: 'Energy flows straight from the door to the window across an open lane.',
            suggestion: 'Use an area rug, sheer curtains, or a plant/dresser to gently slow down and circulate chi.',
            relatedItemIds: [],
            relatedOpeningIds: [door.opening.id, win.opening.id],
          });
        }
      }
    }
  }

  // F5. Poison Arrows (sharp corners of tall items aimed closely at bed pillow zone)
  for (const bed of beds) {
    const front = getFurnitureFrontVector(bed);
    const pillowZone = {
      x: bed.x - front.x * (bed.depth * 0.32),
      y: bed.y - front.y * (bed.depth * 0.32),
    };
    for (const item of room.furniture) {
      if (item.id === bed.id || item.height < 30 || item.type === 'bedside_table') continue;
      const corners = getFurnitureCorners(item);
      for (const c of corners) {
        const dist = distance(c, pillowZone);
        if (dist < 42 && dist > 10) {
          // Check if corner points roughly toward pillow zone (diagonal from item center -> corner -> pillow)
          const itemToCorner = { x: c.x - item.x, y: c.y - item.y };
          const cornerToPillow = { x: pillowZone.x - c.x, y: pillowZone.y - c.y };
          const l1 = Math.hypot(itemToCorner.x, itemToCorner.y) || 1;
          const l2 = Math.hypot(cornerToPillow.x, cornerToPillow.y) || 1;
          const dot = (itemToCorner.x * cornerToPillow.x + itemToCorner.y * cornerToPillow.y) / (l1 * l2);
          if (dot > 0.88) {
            fengShuiScore -= 7;
            fengShuiIssues++;
            notes.push({
              id: `fs-poison-arrow-${item.id}-${bed.id}`,
              category: 'feng_shui',
              severity: 'info',
              title: 'Feng Shui: Sharp Corner Aimed at Bed',
              message: `A corner of "${item.name}" points toward the head of "${bed.name}".`,
              suggestion: 'Shift or rotate the piece slightly, or soften the corner with a plant/rounded lamp.',
              relatedItemIds: [item.id, bed.id],
              anchor: c,
            });
            break;
          }
        }
      }
    }
  }

  // F6. Laundry Bin placement (keep stagnant laundry away from pillow zone)
  const bins = room.furniture.filter((f) => f.type === 'laundry_bin');
  for (const bin of bins) {
    for (const bed of beds) {
      const front = getFurnitureFrontVector(bed);
      const pillowZone = {
        x: bed.x - front.x * (bed.depth * 0.32),
        y: bed.y - front.y * (bed.depth * 0.32),
      };
      if (distance({ x: bin.x, y: bin.y }, pillowZone) < 34) {
        fengShuiScore -= 5;
        fengShuiIssues++;
        notes.push({
          id: `fs-laundry-bed-${bin.id}-${bed.id}`,
          category: 'feng_shui',
          severity: 'info',
          title: 'Feng Shui: Laundry Bin Near Bed Head',
          message: `"${bin.name}" sits close to the pillow area of "${bed.name}".`,
          suggestion: 'Tuck the laundry bin beneath a wall clothes shelf or near the dresser for calmer sleep energy.',
          relatedItemIds: [bin.id, bed.id],
          anchor: { x: bin.x, y: bin.y },
        });
      }
    }
  }

  fengShuiScore = Math.max(0, Math.min(100, fengShuiScore));

  const problemCount = notes.filter((n) => n.category === 'problem' && n.severity === 'error').length;
  const warningCount = notes.filter((n) => n.category === 'problem' && n.severity === 'warning').length;

  return {
    notes,
    problemCount,
    warningCount,
    fengShuiIssues,
    fengShuiScore,
    clearancesByItem,
    errorItemIds,
    warningItemIds,
    roomAreaSqFt,
  };
}
