import { BoardCourse, BoardTile } from '../game/types';

export const WORLD_BOARD_WIDTH = 76;
export const WORLD_BOARD_DEPTH = 50;

export interface WorldPoint {
  x: number;
  y: number;
  z: number;
}

export function isElevatedBridgeTile(tile: BoardTile): boolean {
  return tile.id >= 47 && tile.id <= 58;
}

/**
 * Converts a board tile's 0..100 percentage coordinates into 3D island world coordinates.
 * Elevated wooden skybridge branch tiles (id 47..58) rise onto scenic bridges,
 * and the Goal tile rests on a celebratory raised terrace.
 */
export function getTileElevation(tile: BoardTile): number {
  if (tile.type === 'goal') return 1.15;
  if (isElevatedBridgeTile(tile)) return 1.12;
  if (tile.type === 'warp') return 0.34;
  if (tile.type === 'duel') return 0.28;
  return 0.08;
}

export function tileToWorld(tile: BoardTile): WorldPoint {
  const nx = (tile.x - 50) / 100;
  const nz = (tile.y - 50) / 100;
  return {
    x: nx * WORLD_BOARD_WIDTH,
    y: getTileElevation(tile),
    z: nz * WORLD_BOARD_DEPTH,
  };
}

export function buildWorldTileMap(course: BoardCourse): Map<number, WorldPoint> {
  const map = new Map<number, WorldPoint>();
  for (const tile of course.tiles) {
    map.set(tile.id, tileToWorld(tile));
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
