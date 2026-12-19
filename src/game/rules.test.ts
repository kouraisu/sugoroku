import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_COURSES, MINIGAME_CATALOG } from './boardData';
import {
  applyBalloonPumpAction,
  calculateFinalRankings,
  chooseCpuBalloonAction,
  createBalloonPumpState,
  createInitialPlayers,
  getBalloonFinalScores,
  planBoardSteps,
  resolveMiniGameRewards,
  rollDiceForPlayer,
  simulateCpuMiniGameScore,
} from './rules';

test('catalog includes 10 distinct mini-games', () => {
  assert.equal(MINIGAME_CATALOG.length, 10);
  const ids = new Set(MINIGAME_CATALOG.map((m) => m.id));
  assert.equal(ids.size, 10);
});

test('createInitialPlayers initializes names, coins, and items properly', () => {
  const players = createInitialPlayers([
    { name: 'テスト太郎', characterId: 'kitsune', isCpu: false },
    { name: '', characterId: 'tanuki', isCpu: true },
  ]);
  assert.equal(players.length, 2);
  assert.equal(players[0].name, 'テスト太郎');
  assert.equal(players[1].name, 'プレイヤー2');
  assert.equal(players[0].coins, 20);
  assert.equal(players[0].tileId, 0);
});

test('rollDiceForPlayer respects double dice and power +3 bonus', () => {
  const [p] = createInitialPlayers([{ name: 'A', characterId: 'kitsune', isCpu: false }]);
  p.activeDoubleDice = true;
  p.activePowerBonus = 3;
  const result = rollDiceForPlayer(p, () => 0.5); // Math.floor(0.5 * 6) + 1 = 4
  assert.deepEqual(result.dice, [4, 4]);
  assert.equal(result.bonus, 3);
  assert.equal(result.total, 11);
});

test('planBoardSteps stops at branch fork and preserves remaining steps', () => {
  const course = BOARD_COURSES.standard;
  assert.equal(course.tiles.length, 60);
  // Tile 5 is the first fork in standard course
  const plan = planBoardSteps(course, 2, 5);
  assert.equal(plan.landedTileId, 5);
  assert.equal(plan.awaitingBranch, true);
  assert.equal(plan.remainingSteps, 2);
  assert.deepEqual(plan.branchOptions, [6, 47]);
});

test('planBoardSteps stops cleanly at goal even with leftover steps', () => {
  const course = BOARD_COURSES.short;
  assert.equal(course.tiles.length, 35);
  const plan = planBoardSteps(course, course.goalTileId - 2, 6);
  assert.equal(plan.landedTileId, course.goalTileId);
  assert.equal(plan.reachedGoal, true);
  assert.equal(plan.remainingSteps, 0);
});

test('resolveMiniGameRewards ranks players and handles ties fairly', () => {
  const players = createInitialPlayers([
    { name: 'P1', characterId: 'kitsune', isCpu: false },
    { name: 'P2', characterId: 'tanuki', isCpu: true },
    { name: 'P3', characterId: 'kappa', isCpu: true },
  ]);
  const rewards = resolveMiniGameRewards(players, { 0: 120, 1: 120, 2: 50 });
  assert.equal(rewards[0].rank, 1);
  assert.equal(rewards[1].rank, 1);
  assert.equal(rewards[0].coinsEarned, 30);
  assert.equal(rewards[1].coinsEarned, 30);
  assert.equal(rewards[2].rank, 3);
  assert.equal(rewards[2].coinsEarned, 5);
});

test('simulateCpuMiniGameScore produces positive scores for every mini-game', () => {
  for (const mg of MINIGAME_CATALOG) {
    const score = simulateCpuMiniGameScore(mg.id, () => 0.5);
    assert.ok(score > 0, `Expected positive CPU score for ${mg.id}`);
  }
});

test('calculateFinalRankings awards goal bonus, minigame king, and coin king', () => {
  const players = createInitialPlayers([
    { name: 'P1', characterId: 'kitsune', isCpu: false },
    { name: 'P2', characterId: 'tanuki', isCpu: true },
  ]);
  players[0].finishedOrder = 1;
  players[0].coins = 40;
  players[0].minigameWins = 3;
  players[1].coins = 80;
  players[1].minigameWins = 1;

  const rankings = calculateFinalRankings(players);
  assert.equal(rankings[0].player.id, 0);
  assert.equal(rankings[0].goalBonusCoins, 50);
  assert.equal(rankings[0].isMinigameKing, true);
  assert.equal(rankings[1].isCoinKing, true);
});

test('multiplayer BalloonPump lets all players participate, skips cashed-out turns, and awards survival bonus on pop', () => {
  const players = createInitialPlayers([
    { name: 'あなた', characterId: 'kitsune', isCpu: false },
    { name: 'ポン吉', characterId: 'tanuki', isCpu: false },
    { name: 'カッパ丸', characterId: 'kappa', isCpu: true },
  ]);
  let st = createBalloonPumpState(players, 8);
  assert.equal(st.participants.length, 3);
  assert.equal(st.turnIndex, 0);

  st = applyBalloonPumpAction(st, 0, { type: 'pump', amount: 3 }); // air 3, P0 score 36
  assert.equal(st.turnIndex, 1);
  st = applyBalloonPumpAction(st, 1, { type: 'pump', amount: 2 }); // air 5, P1 score 24
  assert.equal(st.turnIndex, 2);
  st = applyBalloonPumpAction(st, 2, { type: 'pump', amount: 1 }); // air 6, P2 score 12
  assert.equal(st.turnIndex, 0);

  // P0 cashes out safely with 36 points
  st = applyBalloonPumpAction(st, 0, { type: 'cash_out' });
  assert.equal(st.participants[0].status, 'cashed_out');
  assert.equal(st.turnIndex, 1);

  // P1 pumps +2 -> hits limit 8 and bursts!
  st = applyBalloonPumpAction(st, 1, { type: 'pump', amount: 2 });
  assert.equal(st.ended, true);
  assert.equal(st.poppedByPlayerId, 1);

  const scores = getBalloonFinalScores(st);
  assert.equal(scores[0], 36); // Cashed out keeps secured score
  assert.equal(scores[1], 0); // Popped player gets 0
  assert.equal(scores[2], 42); // Surviving active player gets 12 + 30 survival bonus
});

test('multiplayer BalloonPump ends cleanly when all players cash out and CPU chooses valid actions', () => {
  const players = createInitialPlayers([
    { name: 'あなた', characterId: 'kitsune', isCpu: false },
    { name: 'ポン吉', characterId: 'tanuki', isCpu: true },
  ]);
  let st = createBalloonPumpState(players, 20);
  st = applyBalloonPumpAction(st, 0, { type: 'pump', amount: 2 });
  const cpuAct = chooseCpuBalloonAction(st, 1, () => 0.1);
  assert.equal(cpuAct.type, 'pump');
  st = applyBalloonPumpAction(st, 1, cpuAct);
  st = applyBalloonPumpAction(st, 0, { type: 'cash_out' });
  st = applyBalloonPumpAction(st, 1, { type: 'cash_out' });
  assert.equal(st.ended, true);
  assert.equal(st.poppedByPlayerId, null);
});
