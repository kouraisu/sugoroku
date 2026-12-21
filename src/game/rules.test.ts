import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_COURSES, MINIGAME_CATALOG } from './boardData';
import {
  applyBalloonPumpAction,
  calculateFinalRankings,
  canBuyShopStar,
  chooseCpuBalloonAction,
  chooseCpuBranchTarget,
  chooseCpuDuelSetup,
  chooseCpuPreRollItem,
  chooseCpuShopAction,
  createBalloonPumpState,
  createInitialPlayers,
  generateLandmarkEvent,
  getBalloonFinalScores,
  getCpuMiniGameBand,
  applyCourseMinusLoss,
  applyCoursePlusGain,
  generateCourseEvent,
  getCourseDiceEffect,
  getCourseOnsenCoinBonus,
  getCourseShieldCounterBonus,
  pickRandomDuelMiniGame,
  planBoardSteps,
  resolveDuelOutcome,
  resolveMiniGameRewards,
  rollDiceForPlayer,
  simulateCpuMiniGameScore,
} from './rules';

test('catalog includes 22 distinct mini-games (with 3 2v2 and 3 1v3 team games)', () => {
  assert.equal(MINIGAME_CATALOG.length, 22);
  const ids = new Set(MINIGAME_CATALOG.map((m) => m.id));
  assert.equal(ids.size, 22);
  assert.equal(MINIGAME_CATALOG.filter((m) => m.teamMode === '2v2').length, 3);
  assert.equal(MINIGAME_CATALOG.filter((m) => m.teamMode === '1v3').length, 3);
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

  const rankings = calculateFinalRankings(players, 'star_goal');
  assert.equal(rankings[0].player.id, 0);
  assert.equal(rankings[0].goalBonusCoins, 30);
  assert.equal(rankings[0].goalBonusStars, 1);
  assert.equal(rankings[0].isMinigameKing, true);
  assert.equal(rankings[1].isCoinKing, true);
});

test('calculateFinalRankings supports goal_race and star_target modes cleanly', () => {
  const players = createInitialPlayers([
    { name: 'GoalFirst', characterId: 'kitsune', isCpu: false },
    { name: 'RichSecond', characterId: 'tanuki', isCpu: true },
  ]);
  players[0].finishedOrder = 1;
  players[0].tileId = 34;
  players[0].stars = 0;
  players[0].coins = 10;
  players[1].tileId = 20;
  players[1].stars = 3;
  players[1].coins = 120;
  players[1].minigameWins = 5;

  const raceRank = calculateFinalRankings(players, 'goal_race');
  assert.equal(raceRank[0].player.id, 0);
  assert.equal(raceRank[0].bonusStars, 0);
  assert.equal(raceRank[0].goalBonusCoins, 0);

  const starRank = calculateFinalRankings(players, 'star_target');
  assert.equal(starRank[0].player.id, 1);
  assert.equal(starRank[0].totalStars, 3);
  assert.equal(starRank[0].isMinigameKing, false);
});

test('simulateCpuMiniGameScore scales easy < normal < hard', () => {
  for (const mg of MINIGAME_CATALOG) {
    const easy = simulateCpuMiniGameScore(mg.id, 'easy', () => 0.5);
    const normal = simulateCpuMiniGameScore(mg.id, 'normal', () => 0.5);
    const hard = simulateCpuMiniGameScore(mg.id, 'hard', () => 0.5);
    assert.ok(easy < normal, `Expected easy (${easy}) < normal (${normal}) for ${mg.id}`);
    assert.ok(normal < hard, `Expected normal (${normal}) < hard (${hard}) for ${mg.id}`);
  }
});

test('hard CPU plays smarter on balloon danger, branch shortcuts, pre-roll items, and star shop', () => {
  const players = createInitialPlayers([
    { name: 'あなた', characterId: 'kitsune', isCpu: false },
    { name: 'ポン吉', characterId: 'tanuki', isCpu: true },
  ]);
  players[0].tileId = 20;
  players[1].tileId = 5;
  players[1].coins = 45;
  players[1].items = ['warp_swap'];

  // Branch 5 on standard course: [6, 47] where 47 is the elevated shortcut
  const chosenBranch = chooseCpuBranchTarget(BOARD_COURSES.standard, [6, 47], 'hard', () => 0.9);
  assert.equal(chosenBranch, 47);

  // Hard CPU uses warp swap when trailing far behind
  const preItem = chooseCpuPreRollItem(players[1], players, 'hard', () => 0.9);
  assert.equal(preItem, 'warp_swap');

  // Hard CPU prioritizes buying a star when affordable
  const shopAct = chooseCpuShopAction(players[1], 'hard', 'star_goal', () => 0.9);
  assert.equal(shopAct.type, 'buy_star');

  // Balloon near danger: hard CPU cashes out more conservatively than easy
  let st = createBalloonPumpState(players, 20);
  st = applyBalloonPumpAction(st, 0, { type: 'pump', amount: 3 });
  st = applyBalloonPumpAction(st, 1, { type: 'pump', amount: 3 });
  st.air = 19; // danger = 19 / 24 ~= 0.79
  const hardAct = chooseCpuBalloonAction(st, 1, 'hard', () => 0.55);
  const easyAct = chooseCpuBalloonAction(st, 1, 'easy', () => 0.55);
  assert.equal(hardAct.type, 'cash_out');
  assert.equal(easyAct.type, 'pump');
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

test('shop allows at most 1 star exchange per visit for players and CPU', () => {
  const [player] = createInitialPlayers([{ name: 'リッチ', characterId: 'kitsune', isCpu: true }]);
  player.coins = 120;

  assert.equal(canBuyShopStar(player.coins, false), true);
  assert.equal(canBuyShopStar(player.coins, true), false);
  assert.equal(canBuyShopStar(39, false), false);

  const first = chooseCpuShopAction(player, 'hard', 'star_target', () => 0.9, true);
  assert.equal(first.type, 'buy_star');

  const second = chooseCpuShopAction(player, 'hard', 'star_target', () => 0.9, false);
  assert.notEqual(second.type, 'buy_star');
});

test('getCpuMiniGameBand stays calibrated and chohan_dice / torokko_luck only output valid totals', () => {
  const validChohan = new Set([0, 25, 50, 55, 75, 80, 105]);
  const validTorokko = new Set([0, 20, 40, 60, 80, 100, 120, 140]);
  for (const mg of MINIGAME_CATALOG) {
    const easyBand = getCpuMiniGameBand(mg.id, 'easy');
    const normalBand = getCpuMiniGameBand(mg.id, 'normal');
    const hardBand = getCpuMiniGameBand(mg.id, 'hard');
    assert.ok(easyBand.max <= normalBand.max, `${mg.id}: easy max <= normal max`);
    assert.ok(normalBand.max <= hardBand.max, `${mg.id}: normal max <= hard max`);

    for (const r of [0.05, 0.25, 0.5, 0.75, 0.95]) {
      for (const diff of ['easy', 'normal', 'hard'] as const) {
        const band = getCpuMiniGameBand(mg.id, diff);
        const score = simulateCpuMiniGameScore(mg.id, diff, () => r);
        assert.ok(
          score >= band.min && score <= band.max,
          `${mg.id}/${diff} score ${score} out of [${band.min}, ${band.max}]`,
        );
        if (mg.id === 'chohan_dice') {
          assert.ok(validChohan.has(score), `Invalid chohan_dice score ${score}`);
        }
        if (mg.id === 'torokko_luck') {
          assert.ok(validTorokko.has(score), `Invalid torokko_luck score ${score}`);
        }
      }
    }
  }
});

test('landmark tiles exist on both courses and generate themed events', () => {
  for (const course of Object.values(BOARD_COURSES)) {
    const types = new Set(course.tiles.map((t) => t.type));
    assert.ok(types.has('onsen'), `${course.id} missing onsen tile`);
    assert.ok(types.has('shrine'), `${course.id} missing shrine tile`);
    assert.ok(types.has('castle'), `${course.id} missing castle tile`);
    assert.ok(types.has('duel'), `${course.id} missing duel tile`);
  }

  for (const kind of ['onsen', 'shrine', 'castle'] as const) {
    const ev = generateLandmarkEvent(kind, () => 0.1);
    assert.ok(ev.title.length > 0);
    assert.ok(ev.description.length > 0);
  }
  assert.ok(generateLandmarkEvent('onsen', () => 0.05).title.includes('温泉'));
  assert.ok(generateLandmarkEvent('shrine', () => 0.05).title.includes('神社'));
  assert.ok(generateLandmarkEvent('castle', () => 0.05).title.includes('お城'));
});

test('duel helpers exclude balloon_pump and team games, pick valid rivals, and transfer exact stakes', () => {
  for (let i = 0; i < 30; i++) {
    const pick = pickRandomDuelMiniGame(null, () => i / 30);
    assert.notEqual(pick, 'balloon_pump');
    const meta = MINIGAME_CATALOG.find((m) => m.id === pick);
    assert.equal(meta?.teamMode, undefined, `Duel must not pick team game ${pick}`);
  }

  const players = createInitialPlayers([
    { name: 'あなた', characterId: 'kitsune', isCpu: false },
    { name: 'ポン吉', characterId: 'tanuki', isCpu: true },
    { name: 'カッパ丸', characterId: 'kappa', isCpu: true },
  ]);
  players[0].stars = 2;
  players[0].coins = 35;
  players[1].stars = 1;
  players[1].coins = 25;

  const cpuPick = chooseCpuDuelSetup(players[1], players, 'hard', () => 0.5);
  assert.equal(cpuPick.opponentId, 0);
  assert.equal(cpuPick.stake, 'star_1');

  const coinRes = resolveDuelOutcome(players, 0, 1, 'coins_30', 0);
  assert.equal(coinRes.players[0].coins, 60); // loser only had 25
  assert.equal(coinRes.players[1].coins, 0);

  const starRes = resolveDuelOutcome(players, 0, 1, 'star_1', 1);
  assert.equal(starRes.players[1].stars, 2);
  assert.equal(starRes.players[0].stars, 1);

  const tieRes = resolveDuelOutcome(players, 0, 1, 'star_1', null);
  assert.equal(tieRes.players[0].stars, 2);
  assert.equal(tieRes.players[1].stars, 1);
});

test('all 6 courses have valid connected paths to goal and distinct gimmick mechanics', () => {
  const courseIds = Object.keys(BOARD_COURSES);
  assert.equal(courseIds.length, 6);

  for (const course of Object.values(BOARD_COURSES)) {
    const byId = new Map(course.tiles.map((t) => [t.id, t]));
    assert.ok(byId.has(course.goalTileId), `${course.id} missing goal tile`);
    // Verify BFS reachability from start tile 0 to goalTileId
    const visited = new Set<number>([0]);
    const queue: number[] = [0];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const tile = byId.get(cur);
      assert.ok(tile, `${course.id} broken tile ref ${cur}`);
      for (const nextId of tile.nextIds) {
        assert.ok(byId.has(nextId), `${course.id} tile ${cur} points to missing ${nextId}`);
        if (!visited.has(nextId)) {
          visited.add(nextId);
          queue.push(nextId);
        }
      }
    }
    assert.ok(visited.has(course.goalTileId), `${course.id} goal not reachable from start`);
  }

  // Ocean: +1.5x plus gain, rolling 1 triggers +2 steps
  assert.equal(applyCoursePlusGain('ocean', 10), 15);
  assert.equal(getCourseDiceEffect('ocean', [1]).extraSteps, 2);
  assert.equal(getCourseDiceEffect('ocean', [4]).extraSteps, 0);

  // Volcano: 1.25x minus loss, shield counter +15, rolling 6 triggers +12 coins
  assert.equal(applyCourseMinusLoss('volcano', 20), 25);
  assert.equal(getCourseShieldCounterBonus('volcano'), 15);
  assert.equal(getCourseDiceEffect('volcano', [6]).coinBonus, 12);
  assert.equal(getCourseDiceEffect('volcano', [3]).coinBonus, 0);

  // Cloud: permanent +1 tailwind on every roll
  assert.equal(getCourseDiceEffect('cloud', [3]).extraSteps, 1);

  // Snow: even sum +1 ice slide, onsen +10 bonus
  assert.equal(getCourseDiceEffect('snow', [4]).extraSteps, 1);
  assert.equal(getCourseDiceEffect('snow', [3]).extraSteps, 0);
  assert.equal(getCourseOnsenCoinBonus('snow'), 10);

  for (const id of ['ocean', 'volcano', 'cloud', 'snow'] as const) {
    const ev = generateCourseEvent(id, () => 0.2);
    assert.ok(ev.title.length > 0 && ev.description.length > 0);
  }
});
