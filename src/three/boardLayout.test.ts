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
      const pt = tileToWorld(tile, course.id);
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

test('course-specific elevations raise Edo skybridge arch, shrine cliff, and goals above start', () => {
  const short = BOARD_COURSES.short;
  const shortStart = tileToWorld(short.tiles[0], 'short');
  const shortGoal = tileToWorld(short.tiles[short.goalTileId], 'short');
  assert.ok(shortGoal.y > shortStart.y + 1.0);

  const edo = BOARD_COURSES.standard;
  const edoStart = tileToWorld(edo.tiles[0], 'standard');
  const edoGoal = tileToWorld(edo.tiles[edo.goalTileId], 'standard');
  const bridgeEdge = tileToWorld(edo.tiles[47], 'standard');
  const bridgePeak = tileToWorld(edo.tiles[49], 'standard');
  const shrineCliff = tileToWorld(edo.tiles[55], 'standard');

  assert.ok(edoGoal.y > edoStart.y + 1.5);
  assert.ok(bridgePeak.y > bridgeEdge.y, 'Skybridge center should arch higher than its ends');
  assert.ok(shrineCliff.y > edoStart.y + 1.2, 'Shrine cliff shortcut should sit elevated above base');

  for (const id of ['ocean', 'volcano', 'cloud', 'snow'] as const) {
    const c = BOARD_COURSES[id];
    const s = tileToWorld(c.tiles[0], id);
    const g = tileToWorld(c.tiles[c.goalTileId], id);
    assert.ok(g.y > s.y + 1.0, `Expected ${id} goal to sit elevated above start`);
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
