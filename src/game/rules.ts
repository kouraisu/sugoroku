import { ITEMS, MINIGAME_CATALOG } from './boardData';
import {
  BoardCourse,
  BoardTile,
  EventOutcome,
  FinalRankingEntry,
  ItemId,
  MiniGameId,
  MiniGameParticipantResult,
  PlayerConfig,
  PlayerState,
} from './types';

export function createInitialPlayers(configs: PlayerConfig[]): PlayerState[] {
  return configs.map((cfg, idx) => ({
    id: idx,
    name: cfg.name.trim() || `プレイヤー${idx + 1}`,
    characterId: cfg.characterId,
    isCpu: cfg.isCpu,
    tileId: 0,
    coins: 20,
    stars: 0,
    items: idx === 0 ? ['power_plus3'] : [],
    minigameWins: 0,
    finishedOrder: null,
    shielded: false,
    activeDoubleDice: false,
    activePowerBonus: 0,
  }));
}

export function rollDie(rng: () => number = Math.random): number {
  return Math.floor(rng() * 6) + 1;
}

export function rollDiceForPlayer(
  player: PlayerState,
  rng: () => number = Math.random,
): { dice: number[]; bonus: number; total: number } {
  const count = player.activeDoubleDice ? 2 : 1;
  const dice: number[] = [];
  for (let i = 0; i < count; i++) {
    dice.push(rollDie(rng));
  }
  const bonus = player.activePowerBonus;
  const total = dice.reduce((a, b) => a + b, 0) + bonus;
  return { dice, bonus, total };
}

export interface StepPlanResult {
  visitedTileIds: number[];
  landedTileId: number;
  remainingSteps: number;
  awaitingBranch: boolean;
  branchOptions: number[];
  reachedGoal: boolean;
}

export function getTileById(course: BoardCourse, tileId: number): BoardTile {
  const found = course.tiles.find((t) => t.id === tileId);
  if (!found) {
    return course.tiles[0];
  }
  return found;
}

export function planBoardSteps(
  course: BoardCourse,
  startTileId: number,
  steps: number,
): StepPlanResult {
  let currentId = startTileId;
  const visitedTileIds: number[] = [];
  let remaining = Math.max(0, steps);

  while (remaining > 0) {
    const tile = getTileById(course, currentId);
    if (tile.type === 'goal' || tile.nextIds.length === 0) {
      return {
        visitedTileIds,
        landedTileId: currentId,
        remainingSteps: 0,
        awaitingBranch: false,
        branchOptions: [],
        reachedGoal: tile.type === 'goal',
      };
    }

    if (tile.nextIds.length > 1) {
      return {
        visitedTileIds,
        landedTileId: currentId,
        remainingSteps: remaining,
        awaitingBranch: true,
        branchOptions: [...tile.nextIds],
        reachedGoal: false,
      };
    }

    currentId = tile.nextIds[0];
    visitedTileIds.push(currentId);
    remaining -= 1;

    const landed = getTileById(course, currentId);
    if (landed.type === 'goal') {
      return {
        visitedTileIds,
        landedTileId: currentId,
        remainingSteps: 0,
        awaitingBranch: false,
        branchOptions: [],
        reachedGoal: true,
      };
    }
  }

  return {
    visitedTileIds,
    landedTileId: currentId,
    remainingSteps: 0,
    awaitingBranch: false,
    branchOptions: [],
    reachedGoal: getTileById(course, currentId).type === 'goal',
  };
}

export function pickRandomItem(rng: () => number = Math.random): ItemId {
  const keys = Object.keys(ITEMS) as ItemId[];
  return keys[Math.floor(rng() * keys.length)];
}

export function pickRandomMiniGame(
  excludeId?: MiniGameId | null,
  rng: () => number = Math.random,
): MiniGameId {
  const candidates = MINIGAME_CATALOG.filter((m) => m.id !== excludeId);
  const chosen = candidates[Math.floor(rng() * candidates.length)];
  return chosen ? chosen.id : 'mochi_mash';
}

export function generateFestivalEvent(rng: () => number = Math.random): EventOutcome {
  const pool: EventOutcome[] = [
    {
      title: '福引きで大当たり！',
      description: '特賞の黄金玉が出た！お祝いコインを獲得！',
      coinDelta: 25,
      starDelta: 0,
      moveDelta: 0,
    },
    {
      title: 'お神輿ワッショイ！',
      description: 'お神輿の勢いに乗って2マス前進！',
      coinDelta: 5,
      starDelta: 0,
      moveDelta: 2,
    },
    {
      title: '屋台のたい焼き奢り',
      description: 'ついついみんなに奢ってしまった…少しコイン減少。',
      coinDelta: -10,
      starDelta: 0,
      moveDelta: 0,
    },
    {
      title: '神社の特別ご祈祷',
      description: '幸運の星(★)を1つ授かった！',
      coinDelta: 0,
      starDelta: 1,
      moveDelta: 0,
    },
    {
      title: 'お祭り道具の拾得',
      description: '道端で便利な道具を拾った！',
      coinDelta: 5,
      starDelta: 0,
      moveDelta: 0,
      grantItem: pickRandomItem(rng),
    },
    {
      title: '迷子の子猫のお手伝い',
      description: 'お礼に15コインもらった！心がほっこり。',
      coinDelta: 15,
      starDelta: 0,
      moveDelta: 0,
    },
  ];
  return pool[Math.floor(rng() * pool.length)];
}

export function resolveMiniGameRewards(
  players: PlayerState[],
  scoresByPlayerId: Record<number, number>,
): MiniGameParticipantResult[] {
  const sorted = [...players].sort((a, b) => {
    const sa = scoresByPlayerId[a.id] ?? 0;
    const sb = scoresByPlayerId[b.id] ?? 0;
    return sb - sa;
  });

  const coinPrizes = [30, 15, 5, 0];
  const results: MiniGameParticipantResult[] = [];

  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    const score = scoresByPlayerId[p.id] ?? 0;
    if (i > 0 && score < (scoresByPlayerId[sorted[i - 1].id] ?? 0)) {
      currentRank = i + 1;
    }
    const coinsEarned = coinPrizes[Math.min(currentRank - 1, coinPrizes.length - 1)];
    const starEarned = currentRank === 1 ? 1 : 0;
    results.push({
      playerId: p.id,
      score,
      rank: currentRank,
      coinsEarned,
      starEarned,
    });
  }

  return results;
}

export function simulateCpuMiniGameScore(
  miniGameId: MiniGameId,
  rng: () => number = Math.random,
): number {
  switch (miniGameId) {
    case 'mochi_mash':
      return Math.round(18 + rng() * 18); // 18-36 mochi
    case 'time_stop':
      return Math.round(62 + rng() * 34); // 62-96 accuracy points
    case 'koban_catch':
      return Math.round(60 + rng() * 80); // 60-140 pts
    case 'quick_draw':
      return Math.round(140 + rng() * 130); // 140-270 pts
    case 'sushi_memory':
      return Math.round(50 + rng() * 50); // 50-100 pts
    case 'daruma_drop':
      return Math.round(40 + rng() * 60); // 40-100 pts
    case 'chohan_dice':
      return Math.round(20 + rng() * 70); // 20-90 pts
    case 'kanji_hunt':
      return Math.round(60 + rng() * 60); // 60-120 pts
    case 'taiko_rhythm':
      return Math.round(70 + rng() * 90); // 70-160 pts
    case 'balloon_pump':
      return Math.round(20 + rng() * 60); // 20-80 pts
  }
}

export function calculateFinalRankings(players: PlayerState[]): FinalRankingEntry[] {
  const maxWins = Math.max(0, ...players.map((p) => p.minigameWins));
  const maxCoins = Math.max(0, ...players.map((p) => p.coins));

  const entries: FinalRankingEntry[] = players.map((player) => {
    const goalBonusCoins = player.finishedOrder === 1 ? 50 : 0;
    const goalBonusStars = player.finishedOrder === 1 ? 1 : 0;
    const isMinigameKing = maxWins > 0 && player.minigameWins === maxWins;
    const isCoinKing = maxCoins > 0 && player.coins === maxCoins;
    const bonusStars = goalBonusStars + (isMinigameKing ? 1 : 0) + (isCoinKing ? 1 : 0);
    const totalStars = player.stars + bonusStars;
    const finalCoins = Math.max(0, player.coins + goalBonusCoins);
    const totalScore = totalStars * 100 + finalCoins;

    return {
      player: { ...player, coins: finalCoins, stars: totalStars },
      rank: 1,
      goalBonusCoins,
      isMinigameKing,
      isCoinKing,
      totalStars,
      totalScore,
    };
  });

  entries.sort((a, b) => b.totalScore - a.totalScore);
  entries.forEach((entry, idx) => {
    if (idx > 0 && entry.totalScore === entries[idx - 1].totalScore) {
      entry.rank = entries[idx - 1].rank;
    } else {
      entry.rank = idx + 1;
    }
  });

  return entries;
}

export type BalloonParticipantStatus = 'active' | 'cashed_out' | 'busted';

export interface BalloonPumpParticipantState {
  playerId: number;
  name: string;
  characterId: PlayerState['characterId'];
  isCpu: boolean;
  score: number;
  pumps: number;
  status: BalloonParticipantStatus;
}

export interface BalloonPumpGameState {
  limit: number;
  air: number;
  turnIndex: number;
  participants: BalloonPumpParticipantState[];
  ended: boolean;
  poppedByPlayerId: number | null;
  statusText: string;
  lastActorPlayerId: number | null;
  lastActionLabel: string;
}

export function createBalloonPumpState(
  players: PlayerState[],
  limit?: number,
  rng: () => number = Math.random,
): BalloonPumpGameState {
  const safePlayers = players.length > 0 ? players : createInitialPlayers([
    { name: 'あなた', characterId: 'kitsune', isCpu: false },
    { name: 'ポン吉', characterId: 'tanuki', isCpu: true },
  ]);
  const computedLimit =
    limit ?? 14 + safePlayers.length * 3 + Math.floor(rng() * 10);

  const participants: BalloonPumpParticipantState[] = safePlayers.map((p) => ({
    playerId: p.id,
    name: p.name,
    characterId: p.characterId,
    isCpu: p.isCpu,
    score: 0,
    pumps: 0,
    status: 'active',
  }));

  return {
    limit: Math.max(8, computedLimit),
    air: 0,
    turnIndex: 0,
    participants,
    ended: false,
    poppedByPlayerId: null,
    statusText: `${participants[0].name} の番！空気を入れるか降りるか選ぼう！`,
    lastActorPlayerId: null,
    lastActionLabel: '',
  };
}

function findNextActiveIndex(
  participants: BalloonPumpParticipantState[],
  fromIndex: number,
): number {
  const len = participants.length;
  for (let offset = 1; offset <= len; offset++) {
    const idx = (fromIndex + offset) % len;
    if (participants[idx].status === 'active') {
      return idx;
    }
  }
  return -1;
}

export function applyBalloonPumpAction(
  state: BalloonPumpGameState,
  playerId: number,
  action: { type: 'pump'; amount: 1 | 2 | 3 } | { type: 'cash_out' },
): BalloonPumpGameState {
  if (state.ended) return state;
  const actor = state.participants[state.turnIndex];
  if (!actor || actor.playerId !== playerId || actor.status !== 'active') {
    return state;
  }

  if (action.type === 'cash_out') {
    const updated = state.participants.map((p, idx) =>
      idx === state.turnIndex ? { ...p, status: 'cashed_out' as const } : p,
    );
    const nextIdx = findNextActiveIndex(updated, state.turnIndex);
    if (nextIdx === -1) {
      return {
        ...state,
        participants: updated,
        ended: true,
        lastActorPlayerId: actor.playerId,
        lastActionLabel: '降りた',
        statusText: `全員降りて確定！大爆発なしで決着！`,
      };
    }
    return {
      ...state,
      participants: updated,
      turnIndex: nextIdx,
      lastActorPlayerId: actor.playerId,
      lastActionLabel: '降りた',
      statusText: `${actor.name} は ${actor.score}点 で安全に降りた！次は ${updated[nextIdx].name} の番！`,
    };
  }

  const nextAir = state.air + action.amount;
  if (nextAir >= state.limit) {
    const updated = state.participants.map((p, idx) => {
      if (idx === state.turnIndex) {
        return {
          ...p,
          pumps: p.pumps + action.amount,
          score: 0,
          status: 'busted' as const,
        };
      }
      if (p.status === 'active') {
        return {
          ...p,
          score: p.score + 30,
        };
      }
      return p;
    });
    return {
      ...state,
      air: nextAir,
      participants: updated,
      ended: true,
      poppedByPlayerId: actor.playerId,
      lastActorPlayerId: actor.playerId,
      lastActionLabel: `+${action.amount}で破裂！`,
      statusText: `バンッ！！${actor.name} が風船を割った！(0点 / 生存者は+30点ボーナス)`,
    };
  }

  const gained = action.amount * 12;
  const updated = state.participants.map((p, idx) =>
    idx === state.turnIndex
      ? { ...p, pumps: p.pumps + action.amount, score: p.score + gained }
      : p,
  );
  const nextIdx = findNextActiveIndex(updated, state.turnIndex);
  const activeCount = updated.filter((p) => p.status === 'active').length;
  const safeNextIdx = nextIdx === -1 ? state.turnIndex : nextIdx;

  return {
    ...state,
    air: nextAir,
    participants: updated,
    turnIndex: safeNextIdx,
    lastActorPlayerId: actor.playerId,
    lastActionLabel: `+${action.amount}`,
    statusText:
      activeCount === 1
        ? `${actor.name} が+${action.amount}回入れた！ラスト1人、どこまで攻める？`
        : `${actor.name} が+${action.amount}回入れた！次は ${updated[safeNextIdx].name} の番！`,
  };
}

export function chooseCpuBalloonAction(
  state: BalloonPumpGameState,
  playerId: number,
  rng: () => number = Math.random,
): { type: 'pump'; amount: 1 | 2 | 3 } | { type: 'cash_out' } {
  const actor = state.participants.find((p) => p.playerId === playerId);
  if (!actor || actor.score === 0) {
    const roll = rng();
    return { type: 'pump', amount: roll < 0.35 ? 1 : roll < 0.8 ? 2 : 3 };
  }

  // CPU estimates danger from current air relative to typical balloon capacity (~24-30)
  const expectedCap = 14 + state.participants.length * 3 + 4;
  const danger = state.air / expectedCap;
  const cashOutChance =
    danger >= 0.92 ? 0.85 : danger >= 0.78 ? 0.6 : danger >= 0.62 ? 0.32 : 0.08;

  if (rng() < cashOutChance) {
    return { type: 'cash_out' };
  }

  const maxSafe = danger >= 0.7 ? 1 : danger >= 0.5 ? 2 : 3;
  const roll = rng();
  const amount =
    maxSafe === 1 ? 1 : maxSafe === 2 ? (roll < 0.65 ? 1 : 2) : roll < 0.35 ? 1 : roll < 0.75 ? 2 : 3;
  return { type: 'pump', amount: amount as 1 | 2 | 3 };
}

export function getBalloonFinalScores(
  state: BalloonPumpGameState,
): Record<number, number> {
  const scores: Record<number, number> = {};
  for (const p of state.participants) {
    scores[p.playerId] = p.score;
  }
  return scores;
}

