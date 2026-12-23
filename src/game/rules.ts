import { ITEMS, MINIGAME_CATALOG } from './boardData';
import {
  BoardCourse,
  BoardCourseId,
  BoardTile,
  CpuDifficulty,
  DuelStake,
  EventOutcome,
  FinalRankingEntry,
  ItemId,
  MiniGameId,
  MiniGameParticipantResult,
  PlayerConfig,
  PlayerState,
  WinRuleMode,
} from './types';

export const STAR_SHOP_PRICE = 40;
export const STAR_TARGET_COUNT = 3;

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

/** Fisher-Yates shuffle returning a new array (deterministic when seeded RNG is supplied). */
export function shuffleTurnOrder<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Sorts players descending by opening dice roll (6 -> 1) and breaks ties deterministically
 * using each seat's index hash with tieSeed so every online client agrees on the exact turn order.
 * Re-indexes `.id` to match the new 0..N-1 turn order slot while preserving all other fields.
 */
export function computeTurnOrderFromRolls<T extends PlayerState>(
  players: readonly T[],
  rollsBySeatId: Record<number, number>,
  tieSeed = 0,
): { orderedPlayers: T[]; rankByOriginalId: Record<number, number> } {
  const scored = players.map((p, idx) => {
    const rawRoll = rollsBySeatId[p.id] ?? 1;
    const clampedRoll = Math.max(1, Math.min(6, Math.round(rawRoll)));
    // Deterministic pseudo-random tiebreaker in [0, 997)
    const tieKey = ((idx + 1) * 2654435761 ^ (tieSeed * 1597334677)) >>> 0;
    return { player: p, originalId: p.id, roll: clampedRoll, tieKey };
  });

  scored.sort((a, b) => b.roll - a.roll || a.tieKey - b.tieKey);

  const rankByOriginalId: Record<number, number> = {};
  const orderedPlayers = scored.map((entry, newIdx) => {
    rankByOriginalId[entry.originalId] = newIdx + 1;
    return { ...entry.player, id: newIdx };
  });

  return { orderedPlayers, rankByOriginalId };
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
  awaitingMandatoryShop: boolean;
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
        awaitingMandatoryShop: false,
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
        awaitingMandatoryShop: false,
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
        awaitingMandatoryShop: false,
        branchOptions: [],
        reachedGoal: true,
      };
    }

    if (landed.type === 'shop' && landed.mandatoryStop) {
      return {
        visitedTileIds,
        landedTileId: currentId,
        remainingSteps: remaining,
        awaitingBranch: false,
        awaitingMandatoryShop: true,
        branchOptions: [],
        reachedGoal: false,
      };
    }
  }

  return {
    visitedTileIds,
    landedTileId: currentId,
    remainingSteps: 0,
    awaitingBranch: false,
    awaitingMandatoryShop: false,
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

const CLOUD_WIND_CYCLE = [-1, 1, -2, 0, 1, -1, 0, -2] as const;
const SNOW_SLIDE_CYCLE = [1, 3, 2, 1, 2, 3] as const;

/**
 * Turn-synchronized stage dice shift so online friends always see the exact
 * same wind/slope modifier without extra network writes.
 * - `cloud`: cycles across [-2, -1, 0, 1]
 * - `snow`: cycles across [1, 2, 3]
 */
export function getDynamicCourseDiceShift(
  courseId: BoardCourseId,
  turnNumber: number,
): { delta: number; label: string } | null {
  const safeTurn = Math.max(1, Math.round(turnNumber));
  if (courseId === 'cloud') {
    const delta = CLOUD_WIND_CYCLE[(safeTurn - 1) % CLOUD_WIND_CYCLE.length];
    const dir =
      delta === -2
        ? '大向かい風 -2'
        : delta === -1
          ? '向かい風 -1'
          : delta === 0
            ? '無風 ±0'
            : '追い風 +1';
    return { delta, label: dir };
  }
  if (courseId === 'snow') {
    const delta = SNOW_SLIDE_CYCLE[(safeTurn - 1) % SNOW_SLIDE_CYCLE.length];
    return { delta, label: `雪山滑走 +${delta}` };
  }
  return null;
}

/**
 * Unique stage gimmick: extra step bonus (or headwind penalty) & instant coin bonus from dice roll.
 */
export function getCourseDiceEffect(
  courseId: BoardCourseId,
  diceValues: number[],
  turnNumber = 1,
): { extraSteps: number; coinBonus: number; label: string | null } {
  const dynamicShift = getDynamicCourseDiceShift(courseId, turnNumber);
  if (courseId === 'cloud' && dynamicShift) {
    return {
      extraSteps: dynamicShift.delta,
      coinBonus: 0,
      label: dynamicShift.delta === 0 ? null : `${dynamicShift.label}マス`,
    };
  }
  if (courseId === 'snow' && dynamicShift) {
    return {
      extraSteps: dynamicShift.delta,
      coinBonus: 0,
      label: `${dynamicShift.label}マス！`,
    };
  }
  if (courseId === 'ocean' && diceValues.includes(1)) {
    return { extraSteps: 2, coinBonus: 0, label: '深海潮流 +2マス！' };
  }
  if (courseId === 'volcano' && diceValues.includes(6)) {
    return { extraSteps: 0, coinBonus: 12, label: '噴火フィーバー +12枚！' };
  }
  return { extraSteps: 0, coinBonus: 0, label: null };
}

export function applyCoursePlusGain(courseId: BoardCourseId, rawGain: number): number {
  if (courseId === 'ocean') return Math.round(rawGain * 1.5);
  return rawGain;
}

export function applyCourseMinusLoss(courseId: BoardCourseId, rawLoss: number): number {
  if (courseId === 'volcano') return Math.round(rawLoss * 1.25);
  return rawLoss;
}

export function getCourseShieldCounterBonus(courseId: BoardCourseId): number {
  return courseId === 'volcano' ? 15 : 0;
}

export function getCourseOnsenCoinBonus(courseId: BoardCourseId): number {
  return courseId === 'snow' ? 10 : 0;
}

export function applySpecialEventEffect(
  players: PlayerState[],
  actorIdx: number,
  effect: NonNullable<EventOutcome['specialEffect']>,
  rng: () => number = Math.random,
): { players: PlayerState[]; summaryText: string; affectedIndex: number } {
  if (effect === 'ink_blind') {
    const updated = players.map((p, idx) =>
      idx === actorIdx ? { ...p, inkBlinded: true } : p,
    );
    return {
      players: updated,
      summaryText: `${players[actorIdx].name} はタコの墨で次の分岐が自動選択になる！`,
      affectedIndex: actorIdx,
    };
  }

  if (effect === 'oarfish_rescue') {
    const rankedByPos = players
      .map((p, idx) => ({ idx, tileId: p.tileId, stars: p.stars, coins: p.coins }))
      .sort((a, b) => b.tileId - a.tileId || b.stars - a.stars || b.coins - a.coins);
    const lastEntry = rankedByPos[rankedByPos.length - 1];
    const targetEntry =
      rankedByPos.length >= 3
        ? rankedByPos[1]
        : rankedByPos[0];
    const destTileId =
      lastEntry && targetEntry && lastEntry.idx !== targetEntry.idx
        ? Math.max(lastEntry.tileId, targetEntry.tileId)
        : lastEntry?.tileId ?? 0;

    const updated = players.map((p, idx) =>
      idx === lastEntry.idx ? { ...p, tileId: destTileId } : p,
    );
    const moved = lastEntry.idx !== targetEntry.idx && destTileId > lastEntry.tileId;
    return {
      players: updated,
      summaryText: moved
        ? `リュウグウノツカイが最下位の ${players[lastEntry.idx].name} を2位の位置まで運んだ！`
        : `${players[lastEntry.idx].name} にリュウグウノツカイがエールを送った！`,
      affectedIndex: lastEntry.idx,
    };
  }

  if (effect === 'whirlpool_swap') {
    const others = players
      .map((p, idx) => ({ idx, tileId: p.tileId, name: p.name }))
      .filter((o) => o.idx !== actorIdx);
    if (others.length === 0) {
      return {
        players,
        summaryText: '渦潮が空振りした…',
        affectedIndex: actorIdx,
      };
    }
    const target = others[Math.floor(rng() * others.length)];
    const actorTile = players[actorIdx].tileId;
    const updated = players.map((p, idx) => {
      if (idx === actorIdx) return { ...p, tileId: target.tileId };
      if (idx === target.idx) return { ...p, tileId: actorTile };
      return p;
    });
    return {
      players: updated,
      summaryText: `大渦潮で ${players[actorIdx].name} と ${target.name} の位置が入れ替わった！`,
      affectedIndex: actorIdx,
    };
  }

  // crab_coin_rain: every player gets +10 bonus coins
  const updated = players.map((p) => ({ ...p, coins: p.coins + 10 }));
  return {
    players: updated,
    summaryText: '黄金カニの大還元！全員に +10 コインが降ってきた！',
    affectedIndex: actorIdx,
  };
}

export function generateCourseEvent(
  courseId: BoardCourseId,
  rng: () => number = Math.random,
): EventOutcome {
  if (courseId === 'ocean') {
    const pool: EventOutcome[] = [
      {
        title: '巨大タコの墨アタック！',
        description: '真っ黒な墨で視界ゼロ…次の選択肢（分岐）が自動で選ばれるぞ！',
        coinDelta: -8,
        starDelta: 0,
        moveDelta: 0,
        specialEffect: 'ink_blind',
      },
      {
        title: 'リュウグウノツカイの奇跡！',
        description: '深海の使者が最下位の人を2位の位置まで一気に運んでくれる！',
        coinDelta: 0,
        starDelta: 0,
        moveDelta: 0,
        specialEffect: 'oarfish_rescue',
      },
      {
        title: '大渦潮シャッフル！',
        description: '激しい渦潮に巻き込まれ、ライバル1人と立ち位置が入れ替わる！',
        coinDelta: 0,
        starDelta: 0,
        moveDelta: 0,
        specialEffect: 'whirlpool_swap',
      },
      {
        title: '黄金カニの大還元！',
        description: '深海の黄金カニがコインをばら撒いた！全員+10枚、さらに自分+20枚！',
        coinDelta: 20,
        starDelta: 0,
        moveDelta: 0,
        specialEffect: 'crab_coin_rain',
      },
      {
        title: 'クジラの潮吹き大ジャンプ！',
        description: '巨大な潮吹きで海の中を勢いよく+5マス前進＆+15枚！',
        coinDelta: 15,
        starDelta: 0,
        moveDelta: 5,
      },
      {
        title: '深海の真珠＆竜宮玉手箱！',
        description: '光り輝く大真珠(+22枚)とお宝アイテムを手に入れた！',
        coinDelta: 22,
        starDelta: 0,
        moveDelta: 0,
        grantItem: pickRandomItem(rng),
      },
    ];
    return pool[Math.floor(rng() * pool.length)];
  }
  if (courseId === 'volcano') {
    const pool: EventOutcome[] = [
      {
        title: 'マグマの黄金脈を発見！',
        description: '命がけの採掘が大成功！莫大なコインを獲得！',
        coinDelta: 40,
        starDelta: 0,
        moveDelta: 0,
      },
      {
        title: '突発・地獄の熱風バースト！',
        description: '熱い灰が吹き付けて大ダメージ…コイン減少！',
        coinDelta: -22,
        starDelta: 0,
        moveDelta: 0,
      },
      {
        title: '赤鬼の取引チャンス！',
        description: '命の厄除けお守りとコインを手に入れた！',
        coinDelta: 10,
        starDelta: 0,
        moveDelta: 0,
        grantItem: 'omamori',
      },
      {
        title: '噴気ジェットで急上昇！',
        description: '蒸気に吹き上げられて一気に3マス前進！',
        coinDelta: 0,
        starDelta: 0,
        moveDelta: 3,
      },
      {
        title: '溶岩洞窟の落とし物！',
        description: '奇跡的にスター(★)の欠片が揃った！',
        coinDelta: 0,
        starDelta: 1,
        moveDelta: 0,
      },
    ];
    return pool[Math.floor(rng() * pool.length)];
  }
  if (courseId === 'cloud') {
    const pool: EventOutcome[] = [
      {
        title: '虹の妖精の祝福！',
        description: '七色の光を浴びてスター(★)を1つ授かった！',
        coinDelta: 0,
        starDelta: 1,
        moveDelta: 0,
      },
      {
        title: '巨大ジェット気流に乗った！',
        description: '雲のハイウェイを一気に3マス大ジャンプ！',
        coinDelta: 10,
        starDelta: 0,
        moveDelta: 3,
      },
      {
        title: '星屑の宝箱が降ってきた！',
        description: 'ふわふわの雲の上でアイテムを拾った！',
        coinDelta: 12,
        starDelta: 0,
        moveDelta: 0,
        grantItem: pickRandomItem(rng),
      },
      {
        title: '気球カフェの雲マシュマロ',
        description: 'お小遣いを使って一休み…少しコイン減少。',
        coinDelta: -10,
        starDelta: 0,
        moveDelta: 0,
      },
      {
        title: '黄金の雲からコイン雨！',
        description: '空から降るコインをキャッチ！',
        coinDelta: 28,
        starDelta: 0,
        moveDelta: 0,
      },
    ];
    return pool[Math.floor(rng() * pool.length)];
  }
  if (courseId === 'snow') {
    const pool: EventOutcome[] = [
      {
        title: 'オーロラの奇跡！',
        description: '夜空の光のカーテンからスター(★)が舞い降りた！',
        coinDelta: 0,
        starDelta: 1,
        moveDelta: 0,
      },
      {
        title: '氷のすべり台で一気に滑走！',
        description: 'ゲレンデを爽快に滑り降りて3マス前進！',
        coinDelta: 8,
        starDelta: 0,
        moveDelta: 3,
      },
      {
        title: '雪だるまのサンタギフト！',
        description: '雪の中に埋もれた便利アイテムを発見！',
        coinDelta: 10,
        starDelta: 0,
        moveDelta: 0,
        grantItem: pickRandomItem(rng),
      },
      {
        title: '猛吹雪で山小屋に避難…',
        description: '薪代とスープ代で少しコインを払った。',
        coinDelta: -15,
        starDelta: 0,
        moveDelta: 0,
      },
      {
        title: '白銀のクリスタル発掘！',
        description: '輝く氷の宝石を高値で買い取ってもらえた！',
        coinDelta: 28,
        starDelta: 0,
        moveDelta: 0,
      },
    ];
    return pool[Math.floor(rng() * pool.length)];
  }
  return generateFestivalEvent(rng);
}

export function generateLandmarkEvent(
  kind: 'onsen' | 'shrine' | 'castle',
  rng: () => number = Math.random,
): EventOutcome {
  if (kind === 'onsen') {
    const pool: EventOutcome[] = [
      {
        title: '温泉・極上の露天風呂！',
        description: '湯けむりで全回復！お土産コインと厄除けパワーを授かった！',
        coinDelta: 20,
        starDelta: 0,
        moveDelta: 0,
        grantItem: 'omamori',
      },
      {
        title: '温泉・たまご大当たり！',
        description: '黄金の温泉たまごを引き当てた！大量コイン獲得！',
        coinDelta: 30,
        starDelta: 0,
        moveDelta: 0,
      },
      {
        title: '温泉・湯あたりでボーッと…',
        description: '少し長く浸かりすぎて湯あたり！治療代で少しコイン減。',
        coinDelta: -10,
        starDelta: 0,
        moveDelta: 0,
      },
      {
        title: '温泉・足湯ダッシュ！',
        description: '足がポカポカ軽くなって勢いよく2マス前進！',
        coinDelta: 5,
        starDelta: 0,
        moveDelta: 2,
      },
    ];
    return pool[Math.floor(rng() * pool.length)];
  }

  if (kind === 'shrine') {
    const pool: EventOutcome[] = [
      {
        title: '神社・おみくじ大吉！',
        description: '輝く御朱印とともに幸運のスター(★)を1つ授かった！',
        coinDelta: 0,
        starDelta: 1,
        moveDelta: 0,
      },
      {
        title: '神社・ご神風の加護！',
        description: '爽やかな風が背中を押して一気に2マス前進＆お供えコイン！',
        coinDelta: 15,
        starDelta: 0,
        moveDelta: 2,
      },
      {
        title: '神社・縁結びのお守り！',
        description: '参拝のお礼に便利なアイテムを授かった！',
        coinDelta: 5,
        starDelta: 0,
        moveDelta: 0,
        grantItem: pickRandomItem(rng),
      },
      {
        title: '神社・お賽銭の大盤振る舞い',
        description: 'お願いしすぎてお賽銭を弾みすぎてしまった…',
        coinDelta: -12,
        starDelta: 0,
        moveDelta: 0,
      },
    ];
    return pool[Math.floor(rng() * pool.length)];
  }

  // kind === 'castle'
  const pool: EventOutcome[] = [
    {
      title: 'お城・お殿様のご褒美！',
      description: '大宴会の主賓に選ばれ、黄金のスター(★)を賜った！',
      coinDelta: 10,
      starDelta: 1,
      moveDelta: 0,
    },
    {
      title: 'お城・天守閣の隠し財宝！',
      description: '城の蔵からピカピカの小判を発見！一気に+35コイン！',
      coinDelta: 35,
      starDelta: 0,
      moveDelta: 0,
    },
    {
      title: 'お城・年貢のお納め！',
      description: '門番に城下町税を徴収されてしまった…(-15コイン)',
      coinDelta: -15,
      starDelta: 0,
      moveDelta: 0,
    },
    {
      title: 'お城・忍者の抜け道！',
      description: '秘密の抜け道から城下を飛び越えて+2マス前進＆道具発見！',
      coinDelta: 0,
      starDelta: 0,
      moveDelta: 2,
      grantItem: pickRandomItem(rng),
    },
  ];
  return pool[Math.floor(rng() * pool.length)];
}

export function pickRandomDuelMiniGame(
  excludeId?: MiniGameId | null,
  rng: () => number = Math.random,
): MiniGameId {
  const candidates = MINIGAME_CATALOG.filter(
    (m) => m.id !== 'balloon_pump' && !m.teamMode && m.id !== excludeId,
  );
  const chosen = candidates[Math.floor(rng() * candidates.length)];
  return chosen ? chosen.id : 'quick_draw';
}

export function chooseCpuDuelSetup(
  challenger: PlayerState,
  players: PlayerState[],
  difficulty: CpuDifficulty,
  rng: () => number = Math.random,
): { opponentId: number; stake: DuelStake } {
  const rivals = players.filter((p) => p.id !== challenger.id);
  const ranked = [...rivals].sort(
    (a, b) => b.stars - a.stars || b.coins - a.coins || b.tileId - a.tileId,
  );
  const opponent =
    difficulty === 'hard'
      ? ranked[0]
      : difficulty === 'easy'
        ? rivals[Math.floor(rng() * rivals.length)]
        : rng() < 0.65
          ? ranked[0]
          : rivals[Math.floor(rng() * rivals.length)];

  const canStarDuel = challenger.stars >= 1 && opponent.stars >= 1;
  let stake: DuelStake = 'coins_20';
  if (canStarDuel && (difficulty === 'hard' || rng() < 0.35)) {
    stake = 'star_1';
  } else if (challenger.coins >= 30 && opponent.coins >= 30 && rng() < 0.6) {
    stake = 'coins_30';
  }

  return { opponentId: opponent.id, stake };
}

export function resolveDuelOutcome(
  players: PlayerState[],
  challengerId: number,
  opponentId: number,
  stake: DuelStake,
  winnerId: number | null,
): { players: PlayerState[]; summaryText: string } {
  if (winnerId === null) {
    return {
      players,
      summaryText: '引き分け！お互い賭け物はそのまま返還！',
    };
  }
  const loserId = winnerId === challengerId ? opponentId : challengerId;
  const winner = players.find((p) => p.id === winnerId);
  const loser = players.find((p) => p.id === loserId);
  if (!winner || !loser) {
    return { players, summaryText: '決闘終了！' };
  }

  if (stake === 'star_1' && loser.stars >= 1) {
    return {
      players: players.map((p) => {
        if (p.id === winnerId) return { ...p, stars: p.stars + 1, minigameWins: p.minigameWins + 1 };
        if (p.id === loserId) return { ...p, stars: Math.max(0, p.stars - 1) };
        return p;
      }),
      summaryText: `${winner.name} が ${loser.name} から ★1 を奪取した！`,
    };
  }

  const amount = stake === 'coins_30' ? 30 : 20;
  const stolen = Math.min(amount, loser.coins);
  return {
    players: players.map((p) => {
      if (p.id === winnerId) return { ...p, coins: p.coins + stolen, minigameWins: p.minigameWins + 1 };
      if (p.id === loserId) return { ...p, coins: Math.max(0, p.coins - stolen) };
      return p;
    }),
    summaryText: `${winner.name} が ${loser.name} から ${stolen}コイン を奪取した！`,
  };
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

export function getCpuMiniGameBand(
  miniGameId: MiniGameId,
  difficulty: CpuDifficulty,
): { min: number; max: number } {
  const bands: Record<MiniGameId, Record<CpuDifficulty, { min: number; max: number }>> = {
    mochi_mash: {
      easy: { min: 11, max: 18 },
      normal: { min: 19, max: 27 },
      hard: { min: 28, max: 36 },
    },
    time_stop: {
      easy: { min: 42, max: 62 },
      normal: { min: 63, max: 78 },
      hard: { min: 79, max: 91 },
    },
    koban_catch: {
      easy: { min: 30, max: 55 },
      normal: { min: 60, max: 90 },
      hard: { min: 95, max: 125 },
    },
    quick_draw: {
      easy: { min: 85, max: 130 },
      normal: { min: 135, max: 185 },
      hard: { min: 186, max: 230 },
    },
    sushi_memory: {
      easy: { min: 32, max: 52 },
      normal: { min: 53, max: 75 },
      hard: { min: 76, max: 98 },
    },
    daruma_drop: {
      easy: { min: 25, max: 50 },
      normal: { min: 52, max: 78 },
      hard: { min: 80, max: 105 },
    },
    chohan_dice: {
      easy: { min: 0, max: 50 },
      normal: { min: 25, max: 75 },
      hard: { min: 50, max: 105 },
    },
    kanji_hunt: {
      easy: { min: 30, max: 52 },
      normal: { min: 55, max: 78 },
      hard: { min: 80, max: 105 },
    },
    taiko_rhythm: {
      easy: { min: 40, max: 68 },
      normal: { min: 70, max: 102 },
      hard: { min: 105, max: 138 },
    },
    balloon_pump: {
      easy: { min: 18, max: 36 },
      normal: { min: 28, max: 50 },
      hard: { min: 42, max: 62 },
    },
    torokko_luck: {
      easy: { min: 0, max: 60 },
      normal: { min: 20, max: 100 },
      hard: { min: 40, max: 140 },
    },
    ball_dodge: {
      easy: { min: 35, max: 78 },
      normal: { min: 80, max: 135 },
      hard: { min: 140, max: 210 },
    },
    festival_shoot: {
      easy: { min: 30, max: 75 },
      normal: { min: 80, max: 135 },
      hard: { min: 140, max: 205 },
    },
    rope_jump: {
      easy: { min: 24, max: 60 },
      normal: { min: 64, max: 120 },
      hard: { min: 128, max: 200 },
    },
    goldfish_scoop: {
      easy: { min: 30, max: 75 },
      normal: { min: 80, max: 135 },
      hard: { min: 140, max: 210 },
    },
    whack_tanuki: {
      easy: { min: 35, max: 80 },
      normal: { min: 85, max: 145 },
      hard: { min: 150, max: 225 },
    },
    team_tug_war: {
      easy: { min: 25, max: 60 },
      normal: { min: 55, max: 100 },
      hard: { min: 85, max: 130 },
    },
    team_relay_mochi: {
      easy: { min: 30, max: 70 },
      normal: { min: 65, max: 120 },
      hard: { min: 110, max: 185 },
    },
    team_coin_scramble: {
      easy: { min: 35, max: 75 },
      normal: { min: 70, max: 125 },
      hard: { min: 115, max: 180 },
    },
    boss_cannon_dodge: {
      easy: { min: 25, max: 65 },
      normal: { min: 55, max: 110 },
      hard: { min: 95, max: 165 },
    },
    boss_spotlight_hunt: {
      easy: { min: 25, max: 70 },
      normal: { min: 60, max: 115 },
      hard: { min: 100, max: 175 },
    },
    boss_drum_freeze: {
      easy: { min: 20, max: 60 },
      normal: { min: 55, max: 105 },
      hard: { min: 85, max: 145 },
    },
  };
  return bands[miniGameId][difficulty];
}

export function simulateCpuMiniGameScore(
  miniGameId: MiniGameId,
  difficultyOrRng: CpuDifficulty | (() => number) = 'normal',
  maybeRng: () => number = Math.random,
): number {
  const difficulty: CpuDifficulty =
    typeof difficultyOrRng === 'function' ? 'normal' : difficultyOrRng;
  const rng: () => number =
    typeof difficultyOrRng === 'function' ? difficultyOrRng : maybeRng;

  if (miniGameId === 'chohan_dice') {
    // Only valid 3-round dice totals (+25 low/high, +55 exact 7)
    const pools: Record<CpuDifficulty, number[]> = {
      easy: [0, 0, 25, 25, 50],
      normal: [25, 25, 50, 55, 75],
      hard: [50, 55, 75, 80, 105],
    };
    const pool = pools[difficulty];
    const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
    return pool[idx];
  }

  if (miniGameId === 'torokko_luck') {
    const pools: Record<CpuDifficulty, number[]> = {
      easy: [0, 20, 40, 40, 60],
      normal: [20, 40, 60, 80, 100],
      hard: [40, 60, 100, 120, 140],
    };
    const pool = pools[difficulty];
    const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
    return pool[idx];
  }

  const band = getCpuMiniGameBand(miniGameId, difficulty);
  return Math.round(band.min + rng() * (band.max - band.min));
}

export function calculateFinalRankings(
  players: PlayerState[],
  winRule: WinRuleMode = 'star_goal',
): FinalRankingEntry[] {
  const maxWins = Math.max(0, ...players.map((p) => p.minigameWins));
  const maxCoins = Math.max(0, ...players.map((p) => p.coins));

  const entries: FinalRankingEntry[] = players.map((player) => {
    const baseStars = player.stars;

    if (winRule === 'goal_race') {
      const totalScore =
        (player.finishedOrder === 1 ? 100000 : 0) + player.tileId * 1000 + player.coins;
      return {
        player: { ...player },
        rank: 1,
        baseStars,
        goalBonusStars: 0,
        bonusStars: 0,
        goalBonusCoins: 0,
        isMinigameKing: false,
        isCoinKing: false,
        totalStars: baseStars,
        totalScore,
        winRule,
      };
    }

    if (winRule === 'star_target') {
      const totalScore =
        baseStars * 10000 + player.coins * 10 + player.minigameWins * 5 + player.tileId;
      return {
        player: { ...player },
        rank: 1,
        baseStars,
        goalBonusStars: 0,
        bonusStars: 0,
        goalBonusCoins: 0,
        isMinigameKing: false,
        isCoinKing: false,
        totalStars: baseStars,
        totalScore,
        winRule,
      };
    }

    // Default: 'star_goal' (バランス総合戦)
    const goalBonusCoins = player.finishedOrder === 1 ? 30 : 0;
    const goalBonusStars = player.finishedOrder === 1 ? 1 : 0;
    const isMinigameKing = maxWins > 0 && player.minigameWins === maxWins;
    const isCoinKing = maxCoins > 0 && player.coins === maxCoins;
    const awardStars = (isMinigameKing ? 1 : 0) + (isCoinKing ? 1 : 0);
    const bonusStars = goalBonusStars + awardStars;
    const totalStars = baseStars + bonusStars;
    const finalCoins = Math.max(0, player.coins + goalBonusCoins);
    const totalScore =
      totalStars * 10000 + finalCoins * 10 + player.minigameWins * 5 + player.tileId;

    return {
      player: { ...player, coins: finalCoins, stars: totalStars },
      rank: 1,
      baseStars,
      goalBonusStars,
      bonusStars: awardStars,
      goalBonusCoins,
      isMinigameKing,
      isCoinKing,
      totalStars,
      totalScore,
      winRule,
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
  difficultyOrRng: CpuDifficulty | (() => number) = 'normal',
  maybeRng: () => number = Math.random,
): { type: 'pump'; amount: 1 | 2 | 3 } | { type: 'cash_out' } {
  const difficulty: CpuDifficulty =
    typeof difficultyOrRng === 'function' ? 'normal' : difficultyOrRng;
  const rng: () => number =
    typeof difficultyOrRng === 'function' ? difficultyOrRng : maybeRng;

  const actor = state.participants.find((p) => p.playerId === playerId);
  if (!actor || actor.score === 0) {
    const roll = rng();
    if (difficulty === 'hard') {
      return { type: 'pump', amount: roll < 0.5 ? 2 : roll < 0.85 ? 1 : 3 };
    }
    if (difficulty === 'easy') {
      return { type: 'pump', amount: roll < 0.5 ? 3 : 2 };
    }
    return { type: 'pump', amount: roll < 0.35 ? 1 : roll < 0.8 ? 2 : 3 };
  }

  const expectedCap = 14 + state.participants.length * 3 + 4;
  const danger = state.air / expectedCap;
  const maxOtherScore = Math.max(
    0,
    ...state.participants.filter((p) => p.playerId !== playerId).map((p) => p.score),
  );
  const leading = actor.score >= maxOtherScore + 12;

  let cashOutChance =
    danger >= 0.92 ? 0.85 : danger >= 0.78 ? 0.6 : danger >= 0.62 ? 0.32 : 0.08;

  if (difficulty === 'easy') {
    cashOutChance =
      danger >= 0.95 ? 0.42 : danger >= 0.8 ? 0.22 : danger >= 0.62 ? 0.08 : 0.02;
  } else if (difficulty === 'hard') {
    cashOutChance =
      danger >= 0.86 ? 0.92 : danger >= 0.74 ? 0.72 : danger >= 0.6 ? 0.42 : 0.1;
    if (leading && danger >= 0.62) {
      cashOutChance = Math.min(0.95, cashOutChance + 0.18);
    }
  }

  if (rng() < cashOutChance) {
    return { type: 'cash_out' };
  }

  if (difficulty === 'easy') {
    const roll = rng();
    return { type: 'pump', amount: roll < 0.2 ? 1 : roll < 0.5 ? 2 : 3 };
  }

  const maxSafe =
    difficulty === 'hard'
      ? danger >= 0.62
        ? 1
        : danger >= 0.44
          ? 2
          : 3
      : danger >= 0.7
        ? 1
        : danger >= 0.5
          ? 2
          : 3;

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

export function getShortestDistanceToGoal(course: BoardCourse, startTileId: number): number {
  if (startTileId === course.goalTileId) return 0;
  const visited = new Set<number>([startTileId]);
  const queue: Array<{ id: number; dist: number }> = [{ id: startTileId, dist: 0 }];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const tile = getTileById(course, cur.id);
    for (const nextId of tile.nextIds) {
      if (nextId === course.goalTileId) return cur.dist + 1;
      if (!visited.has(nextId)) {
        visited.add(nextId);
        queue.push({ id: nextId, dist: cur.dist + 1 });
      }
    }
  }
  return 999;
}

export function chooseCpuBranchTarget(
  course: BoardCourse,
  options: number[],
  difficulty: CpuDifficulty = 'normal',
  rng: () => number = Math.random,
): number {
  if (options.length <= 1) return options[0] ?? 0;

  const ranked = options
    .map((id) => ({ id, dist: getShortestDistanceToGoal(course, id) }))
    .sort((a, b) => a.dist - b.dist);

  if (difficulty === 'hard') {
    return ranked[0].id;
  }
  if (difficulty === 'normal') {
    return rng() < 0.72 ? ranked[0].id : options[Math.floor(rng() * options.length)];
  }
  return options[Math.floor(rng() * options.length)];
}

export function chooseCpuPreRollItem(
  player: PlayerState,
  players: PlayerState[],
  difficulty: CpuDifficulty = 'normal',
  rng: () => number = Math.random,
): ItemId | null {
  if (player.items.length === 0) return null;

  if (difficulty === 'easy') {
    if (rng() < 0.14 && player.items.includes('golden_coin')) return 'golden_coin';
    return null;
  }

  const maxOtherTile = Math.max(
    0,
    ...players.filter((p) => p.id !== player.id).map((p) => p.tileId),
  );
  const behindBy = maxOtherTile - player.tileId;

  if (difficulty === 'hard') {
    if (player.items.includes('golden_coin')) return 'golden_coin';
    if (player.items.includes('warp_swap') && behindBy >= 8) return 'warp_swap';
    if (player.items.includes('double_dice') && !player.activeDoubleDice) return 'double_dice';
    if (player.items.includes('power_plus3') && player.activePowerBonus === 0) return 'power_plus3';
    if (player.items.includes('omamori') && !player.shielded) return 'omamori';
    return null;
  }

  // Normal difficulty: uses items occasionally
  if (rng() < 0.45) {
    if (player.items.includes('golden_coin')) return 'golden_coin';
    if (player.items.includes('double_dice') && !player.activeDoubleDice) return 'double_dice';
    if (player.items.includes('power_plus3') && player.activePowerBonus === 0) return 'power_plus3';
    if (player.items.includes('warp_swap') && behindBy >= 12) return 'warp_swap';
    if (player.items.includes('omamori') && !player.shielded) return 'omamori';
  }
  return null;
}

export function canBuyShopStar(coins: number, starBoughtThisVisit: boolean): boolean {
  return !starBoughtThisVisit && coins >= STAR_SHOP_PRICE;
}

export function chooseCpuShopAction(
  player: PlayerState,
  difficulty: CpuDifficulty = 'normal',
  winRule: WinRuleMode = 'star_goal',
  rng: () => number = Math.random,
  starAvailable = true,
): { type: 'buy_star' } | { type: 'buy_item'; itemId: ItemId } | { type: 'skip' } {
  if (canBuyShopStar(player.coins, !starAvailable)) {
    if (difficulty === 'hard' || winRule === 'star_target') {
      return { type: 'buy_star' };
    }
    if (difficulty === 'normal' && rng() < 0.65) {
      return { type: 'buy_star' };
    }
  }

  if (difficulty === 'easy' && rng() < 0.55) {
    return { type: 'skip' };
  }

  const order: ItemId[] =
    difficulty === 'hard'
      ? ['double_dice', 'power_plus3', 'golden_coin', 'omamori']
      : ['golden_coin', 'power_plus3', 'double_dice', 'omamori'];

  for (const id of order) {
    if (player.coins >= ITEMS[id].price) {
      if (difficulty === 'hard' || rng() < 0.6) {
        return { type: 'buy_item', itemId: id };
      }
    }
  }

  return { type: 'skip' };
}

/**
 * Finds the shortest forward path along `tile.nextIds` (excluding warps) from
 * `fromTileId` to `toTileId`. Returns the ordered list of tile IDs to visit
 * (excluding `fromTileId`, ending at `toTileId`). If no forward path exists
 * within `maxSteps` (for example a warp, swap item, or goal loop back to start),
 * falls back to `[toTileId]` so intentional warps jump directly.
 */
export function findBoardPath(
  course: BoardCourse,
  fromTileId: number,
  toTileId: number,
  maxSteps = 18,
): number[] {
  if (fromTileId === toTileId) return [];
  const queue: number[][] = [[fromTileId]];
  const visited = new Set<number>([fromTileId]);

  while (queue.length > 0) {
    const path = queue.shift()!;
    const currentId = path[path.length - 1];
    if (path.length - 1 >= maxSteps) continue;

    const tile = course.tiles.find((t) => t.id === currentId);
    if (!tile) continue;

    for (const nextId of tile.nextIds) {
      if (nextId === toTileId) {
        return [...path.slice(1), nextId];
      }
      if (!visited.has(nextId)) {
        visited.add(nextId);
        queue.push([...path, nextId]);
      }
    }
  }

  return [toTileId];
}
