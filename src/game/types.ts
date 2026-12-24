export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type TurnPhase =
  | 'turn_order'
  | 'ready'
  | 'rolling'
  | 'moving'
  | 'branch_choice'
  | 'tile_event'
  | 'shop'
  | 'minigame_intro'
  | 'minigame_play'
  | 'minigame_result'
  | 'duel_select'
  | 'grand_happening';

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
  | 'onsen'
  | 'shrine'
  | 'castle'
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
  | 'balloon_pump'
  | 'torokko_luck'
  | 'ball_dodge'
  | 'festival_shoot'
  | 'rope_jump'
  | 'goldfish_scoop'
  | 'whack_tanuki'
  | 'team_tug_war'
  | 'team_relay_mochi'
  | 'team_coin_scramble'
  | 'boss_cannon_dodge'
  | 'boss_spotlight_hunt'
  | 'boss_drum_freeze';

export type DuelStake = 'coins_20' | 'coins_30' | 'star_1';

export interface DuelConfig {
  challengerId: number;
  opponentId: number;
  stake: DuelStake;
  miniGameId: MiniGameId;
}

export type BoardCourseId = 'short' | 'standard' | 'ocean' | 'volcano' | 'cloud' | 'snow';

export type WinRuleMode = 'star_goal' | 'goal_race' | 'star_target';

export type CpuDifficulty = 'easy' | 'normal' | 'hard';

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
  mandatoryStop?: boolean;
  branchLabels?: Record<number, string>;
}

export interface BoardCourse {
  id: BoardCourseId;
  name: string;
  subtitle: string;
  gimmickTag?: string;
  gimmickSummary?: string;
  accentHex?: string;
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
  teamMode?: '2v2' | '1v3';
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
  inkBlinded?: boolean;
}

export interface EventOutcome {
  title: string;
  description: string;
  coinDelta: number;
  starDelta: number;
  moveDelta: number;
  grantItem?: ItemId;
  specialEffect?: 'ink_blind' | 'oarfish_rescue' | 'whirlpool_swap' | 'crab_coin_rain';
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
  baseStars: number;
  goalBonusStars: number;
  bonusStars: number;
  goalBonusCoins: number;
  isMinigameKing: boolean;
  isCoinKing: boolean;
  totalStars: number;
  totalScore: number;
  winRule?: WinRuleMode;
}

export interface PersistedStats {
  gamesPlayed: number;
  minigamesPlayed: number;
  bestCoins: number;
  lastWinnerName: string | null;
}
