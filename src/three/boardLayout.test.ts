import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_COURSES } from '../game/boardData';
import {
  buildWorldTileMap,
  getDiceEulerForValue,
  getPawnSlotOffset,
  tileToWorld,
} from './boardLayout';

test('tileToWorld maps all course tiles inside the expanded island bounds without overlaps', () => {
  for (const course of Object.values(BOARD_COURSES)) {
    const map = buildWorldTileMap(course);
    assert.equal(map.size, course.tiles.length);
    const points = course.tiles.map((tile) => {
      const pt = tileToWorld(tile);
      assert.ok(Math.abs(pt.x) <= 36, `Tile ${tile.id} X out of bounds: ${pt.x}`);
      assert.ok(Math.abs(pt.z) <= 22, `Tile ${tile.id} Z out of bounds: ${pt.z}`);
      assert.ok(pt.y > 0, `Tile ${tile.id} should sit above tabletop y=0`);
      return { id: tile.id, pt };
    });

    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const dx = points[i].pt.x - points[j].pt.x;
        const dz = points[i].pt.z - points[j].pt.z;
        const dist = Math.hypot(dx, dz);
        assert.ok(
          dist >= 2.7,
          `Course ${course.id} tiles ${points[i].id} & ${points[j].id} too close: ${dist.toFixed(2)}m`,
        );
      }
    }
  }
});

test('getPawnSlotOffset separates multiple pawns cleanly on shared tiles', () => {
  assert.deepEqual(getPawnSlotOffset(0, 1), { dx: 0, dz: 0 });
  const a = getPawnSlotOffset(0, 4);
  const b = getPawnSlotOffset(1, 4);
  const c = getPawnSlotOffset(2, 4);
  const d = getPawnSlotOffset(3, 4);
  const keys = new Set([a, b, c, d].map((p) => `${p.dx},${p.dz}`));
  assert.equal(keys.size, 4);
});

test('getDiceEulerForValue produces distinct rotations for faces 1 through 6', () => {
  const seen = new Set<string>();
  for (let face = 1; face <= 6; face++) {
    const [rx, ry, rz] = getDiceEulerForValue(face);
    seen.add(`${rx.toFixed(3)},${ry.toFixed(3)},${rz.toFixed(3)}`);
  }
  assert.equal(seen.size, 6);
});
