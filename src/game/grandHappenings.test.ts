import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_COURSES } from './boardData';
import { BoardCourseId, PlayerState } from './types';
import {
  GRAND_HAPPENINGS,
  GRAND_HAPPENINGS_BY_COURSE,
  applyGrandHappeningEffects,
  buildGrandHappeningFromToken,
  encodeGrandHappeningToken,
  pickTurnStartGrandHappening,
  stepBackwardSafely,
  stepForwardSafely,
} from './grandHappenings';

function makePlayers(overrides: Partial<PlayerState>[] = []): PlayerState[] {
  const defaults: PlayerState[] = [
    { id: 0, name: 'P1', characterId: 'kitsune', isCpu: false, tileId: 10, coins: 40, stars: 0, items: [], minigameWins: 0, finishedOrder: null, shielded: false, activeDoubleDice: false, activePowerBonus: 0 },
    { id: 1, name: 'P2', characterId: 'tanuki', isCpu: true, tileId: 6, coins: 20, stars: 0, items: [], minigameWins: 0, finishedOrder: null, shielded: false, activeDoubleDice: false, activePowerBonus: 0 },
    { id: 2, name: 'P3', characterId: 'kappa', isCpu: true, tileId: 4, coins: 15, stars: 0, items: [], minigameWins: 0, finishedOrder: null, shielded: false, activeDoubleDice: false, activePowerBonus: 0 },
    { id: 3, name: 'P4', characterId: 'maneki', isCpu: true, tileId: 1, coins: 10, stars: 0, items: [], minigameWins: 0, finishedOrder: null, shielded: false, activeDoubleDice: false, activePowerBonus: 0 },
  ];
  return defaults.map((p, i) => ({ ...p, ...(overrides[i] ?? {}) }));
}

test('every one of the 6 stages has 2 distinct grand happenings (12 total)', () => {
  const courseIds: BoardCourseId[] = ['short', 'standard', 'ocean', 'volcano', 'cloud', 'snow'];
  const allIds = new Set<string>();
  for (const cid of courseIds) {
    const pair = GRAND_HAPPENINGS_BY_COURSE[cid];
    assert.equal(pair.length, 2, `${cid} must have exactly 2 happenings`);
    assert.notEqual(pair[0], pair[1], `${cid} happenings must be distinct`);
    for (const id of pair) {
      assert.equal(GRAND_HAPPENINGS[id].courseId, cid);
      allIds.add(id);
    }
  }
  assert.equal(allIds.size, 12);
});

test('requested flagship happenings exist on their exact stages', () => {
  assert.equal(GRAND_HAPPENINGS.volcano_eruption.title, '火山の噴火！');
  assert.equal(GRAND_HAPPENINGS.ocean_fish_stampede.title, '魚群大発生！');
  assert.equal(GRAND_HAPPENINGS.snow_blizzard.title, '猛吹雪！');
  assert.equal(GRAND_HAPPENINGS.snow_giant_snowball.title, '巨大雪玉転がし！');
});

test('never triggers on turn 1 unless forced', () => {
  const players = makePlayers();
  const res = pickTurnStartGrandHappening(
    { course: BOARD_COURSES.volcano, players, turnNumber: 1 },
    { rng: () => 0.01 },
  );
  assert.equal(res, null);

  const forced = pickTurnStartGrandHappening(
    { course: BOARD_COURSES.volcano, players, turnNumber: 1 },
    { forcedId: 'volcano_eruption' },
  );
  assert.equal(forced?.id, 'volcano_eruption');
});

test('avoids consecutive repeat when picking turn-start happening', () => {
  const players = makePlayers([{ coins: 60, tileId: 18 }]);
  const res = pickTurnStartGrandHappening(
    { course: BOARD_COURSES.volcano, players, turnNumber: 4 },
    { lastId: 'volcano_eruption', rng: () => 0.05 },
  );
  assert.ok(res);
  assert.equal(res.id, 'volcano_magma_wave');
});

test('omamori shield blocks negative grand happening penalty and grants +10 coins', () => {
  const players = makePlayers([{ tileId: 14, coins: 30, shielded: true }]);
  const { nextPlayers, outcomes } = applyGrandHappeningEffects(
    'snow_giant_snowball',
    BOARD_COURSES.snow,
    players,
  );
  assert.equal(nextPlayers[0].tileId, 14);
  assert.equal(nextPlayers[0].coins, 40);
  assert.equal(nextPlayers[0].shielded, false);
  assert.equal(outcomes[0].shieldBlocked, true);
});

test('coins never go below zero and movement stays strictly valid before goal', () => {
  const course = BOARD_COURSES.volcano;
  const players = makePlayers([{ tileId: course.goalTileId - 1, coins: 5 }]);
  const { nextPlayers } = applyGrandHappeningEffects('volcano_eruption', course, players);
  assert.equal(nextPlayers[0].coins, 0);

  const forwardStop = stepForwardSafely(course, course.goalTileId - 1, 5);
  assert.notEqual(forwardStop, course.goalTileId);

  const backStop = stepBackwardSafely(course, 1, 5);
  assert.equal(backStop, 0);
});

test('token encode/decode roundtrips cleanly for online sync', () => {
  const players = makePlayers();
  const active = pickTurnStartGrandHappening(
    { course: BOARD_COURSES.ocean, players, turnNumber: 3 },
    { forcedId: 'ocean_fish_stampede', seq: 7 },
  );
  assert.ok(active);
  const token = encodeGrandHappeningToken(active);
  const rebuilt = buildGrandHappeningFromToken(token, BOARD_COURSES.ocean, players);
  assert.ok(rebuilt);
  assert.equal(rebuilt.id, 'ocean_fish_stampede');
  assert.equal(rebuilt.turnNumber, 3);
  assert.equal(rebuilt.seq, 7);
});

test('snow_blizzard pushes leader back safely while ocean_fish_stampede boosts everyone', () => {
  const snowPlayers = makePlayers([{ tileId: 12, coins: 20 }, { tileId: 6, coins: 20 }]);
  const snowRes = applyGrandHappeningEffects('snow_blizzard', BOARD_COURSES.snow, snowPlayers);
  assert.equal(snowRes.nextPlayers[0].tileId, 11);
  assert.equal(snowRes.nextPlayers[0].coins, 14);
  assert.equal(snowRes.nextPlayers[1].coins, 25);

  const fishRes = applyGrandHappeningEffects(
    'ocean_fish_stampede',
    BOARD_COURSES.ocean,
    makePlayers(),
  );
  assert.equal(fishRes.nextPlayers[0].coins, 54);
  assert.equal(fishRes.nextPlayers[3].coins, 34); // last place jackpot +24
});
