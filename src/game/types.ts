export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type TurnPhase =
  | 'ready'
  | 'rolling'
  | 'moving'
  | 'branch_choice'
  | 'tile_event'
  | 'shop'
  | 'minigame_intro'
  | 'minigame_play'
  | 'minigame_result';

export type CharacterId = 'kitsune' | 'tanuki' | 'kappa' | 'maneki';

export type TileType =
  | 'start'
  | 'plus'
  | 'minus'
  | 'minigame'
  | 'item'
  | 'event'
  | 'shop'
  | 'warp'
  | 'duel'
  | 'goal';

export type ItemId =
  | 'double_dice'
  | 'power_plus3'
  | 'golden_coin'
  | 'warp_swap'
  | 'omamori';

export type MiniGameId =
  | 'mochi_mash'
  | 'time_stop'
  | 'koban_catch'
  | 'quick_draw'
  | 'sushi_memory'
  | 'daruma_drop'
  | 'chohan_dice'
  | 'kanji_hunt'
  | 'taiko_rhythm'
  | 'balloon_pump';

export type BoardCourseId = 'short' | 'standard';

export interface CharacterMeta {
  id: CharacterId;
  name: string;
  title: string;
  color: string;
  accentBg: string;
  ringColor: string;
  avatarUrl: string;
}

export interface BoardTile {
  id: number;
  label: string;
  type: TileType;
  x: number; // Percentage 0..100
  y: number; // Percentage 0..100
  nextIds: number[];
  value?: number;
  warpToId?: number;
  branchLabels?: Record<number, string>;
}

export interface BoardCourse {
  id: BoardCourseId;
  name: string;
  subtitle: string;
  tiles: BoardTile[];
  goalTileId: number;
}

export interface ItemMeta {
  id: ItemId;
  name: string;
  description: string;
  price: number;
  shortTag: string;
}

export interface MiniGameMeta {
  id: MiniGameId;
  title: string;
  subtitle: string;
  controlsHint: string;
  category: string;
  durationLabel: string;
  scoreUnit: string;
  higherIsBetter: boolean;
}

export interface PlayerConfig {
  name: string;
  characterId: CharacterId;
  isCpu: boolean;
}

export interface PlayerState {
  id: number;
  name: string;
  characterId: CharacterId;
  isCpu: boolean;
  tileId: number;
  coins: number;
  stars: number;
  items: ItemId[];
  minigameWins: number;
  finishedOrder: number | null;
  shielded: boolean;
  activeDoubleDice: boolean;
  activePowerBonus: number;
}

export interface EventOutcome {
  title: string;
  description: string;
  coinDelta: number;
  starDelta: number;
  moveDelta: number;
  grantItem?: ItemId;
}

export interface MiniGameParticipantResult {
  playerId: number;
  score: number;
  rank: number;
  coinsEarned: number;
  starEarned: number;
}

export interface FinalRankingEntry {
  player: PlayerState;
  rank: number;
  goalBonusCoins: number;
  isMinigameKing: boolean;
  isCoinKing: boolean;
  totalStars: number;
  totalScore: number;
}

export interface PersistedStats {
  gamesPlayed: number;
  minigamesPlayed: number;
  bestCoins: number;
  lastWinnerName: string | null;
}
