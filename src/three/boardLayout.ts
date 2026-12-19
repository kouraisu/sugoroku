import { BoardCourse, BoardCourseId, BoardTile } from '../game/types';

export const WORLD_BOARD_WIDTH = 76;
export const WORLD_BOARD_DEPTH = 50;

export interface WorldPoint {
  x: number;
  y: number;
  z: number;
}

export function isSkybridgeTile(tile: BoardTile, courseId?: BoardCourseId): boolean {
  if (courseId === 'short') return false;
  return tile.id >= 47 && tile.id <= 52;
}

export function isShrineCliffTile(tile: BoardTile, courseId?: BoardCourseId): boolean {
  if (courseId === 'short') return false;
  return tile.id >= 53 && tile.id <= 58;
}

export function isElevatedBridgeTile(tile: BoardTile, courseId?: BoardCourseId): boolean {
  return isSkybridgeTile(tile, courseId) || isShrineCliffTile(tile, courseId);
}

export function isNorthernTerraceTile(tile: BoardTile, courseId?: BoardCourseId): boolean {
  if (courseId === 'short') {
    return tile.id >= 26 && tile.id <= 34;
  }
  return (tile.id >= 27 && tile.id <= 46) || tile.id === 59;
}

/**
 * Converts a board tile's 0..100 percentage coordinates into 3D island world coordinates.
 * Gives both courses genuine multi-tier 3D height:
 * - Skybridge shortcut (47..52) arcs cleanly above the southern lagoon/valley.
 * - Shrine cliff shortcut (53..58) climbs along an elevated stone cliff terrace.
 * - Northern ridges sit on raised castle/resort plateaus with the Goal on the grand summit.
 */
export function getTileElevation(tile: BoardTile, courseId?: BoardCourseId): number {
  if (tile.type === 'goal') return courseId === 'short' ? 1.55 : 2.15;

  if (courseId === 'short') {
    if (tile.id >= 26 && tile.id <= 33) return 0.78;
    if (tile.id >= 14 && tile.id <= 23) return 0.34;
    if (tile.type === 'warp') return 0.38;
    if (tile.type === 'duel') return 0.32;
    return 0.14;
  }

  // Standard: 2大分岐！大江戸リゾート島
  if (isSkybridgeTile(tile, courseId)) {
    // Graceful arched taiko bridge curve peaking at middle tiles 49-50
    const archT = (tile.id - 47) / 5;
    return 1.35 + Math.sin(archT * Math.PI) * 1.15;
  }
  if (isShrineCliffTile(tile, courseId)) {
    return 1.85;
  }
  if (tile.id >= 27 && tile.id <= 46) {
    // Northern sakura hot-spring & castle approach ridge
    if (tile.id >= 44) return 1.65;
    return 1.15;
  }
  if (tile.id >= 14 && tile.id <= 25) return 0.42;
  if (tile.type === 'warp') return 0.38;
  if (tile.type === 'duel') return 0.34;
  return 0.14;
}

export function tileToWorld(tile: BoardTile, courseId?: BoardCourseId): WorldPoint {
  const nx = (tile.x - 50) / 100;
  const nz = (tile.y - 50) / 100;
  return {
    x: nx * WORLD_BOARD_WIDTH,
    y: getTileElevation(tile, courseId),
    z: nz * WORLD_BOARD_DEPTH,
  };
}

export function buildWorldTileMap(course: BoardCourse): Map<number, WorldPoint> {
  const map = new Map<number, WorldPoint>();
  for (const tile of course.tiles) {
    map.set(tile.id, tileToWorld(tile, course.id));
  }
  return map;
}

/**
 * Returns local (dx, dz) formation offset when multiple pawns share a tile.
 */
export function getPawnSlotOffset(indexInGroup: number, groupSize: number): { dx: number; dz: number } {
  if (groupSize <= 1) return { dx: 0, dz: 0 };
  if (groupSize === 2) {
    return indexInGroup === 0 ? { dx: -0.58, dz: 0 } : { dx: 0.58, dz: 0 };
  }
  const slots = [
    { dx: -0.56, dz: -0.48 },
    { dx: 0.56, dz: -0.48 },
    { dx: -0.56, dz: 0.48 },
    { dx: 0.56, dz: 0.48 },
  ];
  return slots[indexInGroup % slots.length];
}

/**
 * Maps die face value (1..6) to exact XYZ Euler radians so that face points straight up (+Y)
 * inside the tilted camera-facing dice holder.
 * BoxGeometry face material indices:
 *   0 (+X) = 3, 1 (-X) = 4, 2 (+Y) = 1, 3 (-Y) = 6, 4 (+Z) = 2, 5 (-Z) = 5
 */
export function getDiceEulerForValue(value: number): [number, number, number] {
  switch (value) {
    case 1:
      return [0, 0, 0];
    case 2:
      return [-Math.PI / 2, 0, 0];
    case 3:
      return [0, 0, Math.PI / 2];
    case 4:
      return [0, 0, -Math.PI / 2];
    case 5:
      return [Math.PI / 2, 0, 0];
    case 6:
      return [Math.PI, 0, 0];
    default:
      return [0, 0, 0];
  }
}
