import { CHARACTERS } from '../../../game/boardData';
import { CpuDifficulty, MiniGameId, PlayerState } from '../../../game/types';

export type TeamMode = '2v2' | '1v3';

export interface SharedMiniGameProps {
  participants: PlayerState[];
  humanPlayerId: number | null; // null = all-CPU watch
  cpuDifficulty: CpuDifficulty;
  isOnlineMode?: boolean;
  onFinishAll: (scoresByPlayerId: Record<number, number>) => void;
}

export const SHARED_TEAM_2V2_IDS: ReadonlySet<MiniGameId> = new Set<MiniGameId>([
  'team_tug_war',
  'team_relay_mochi',
  'team_coin_scramble',
]);

export const SHARED_TEAM_1V3_IDS: ReadonlySet<MiniGameId> = new Set<MiniGameId>([
  'boss_cannon_dodge',
  'boss_spotlight_hunt',
  'boss_drum_freeze',
]);

export const SHARED_TEAM_GAME_IDS: ReadonlySet<MiniGameId> = new Set<MiniGameId>([
  ...SHARED_TEAM_2V2_IDS,
  ...SHARED_TEAM_1V3_IDS,
]);

export const SEQUENTIAL_INDIVIDUAL_GAME_IDS: ReadonlySet<MiniGameId> = new Set<MiniGameId>([
  'time_stop',
  'quick_draw',
  'sushi_memory',
  'koban_catch',
  'daruma_drop',
  'kanji_hunt',
]);

export function isSequentialIndividualGame(id: MiniGameId): boolean {
  return SEQUENTIAL_INDIVIDUAL_GAME_IDS.has(id);
}

export const SHARED_MULTIPLAYER_GAME_IDS: ReadonlySet<MiniGameId> = new Set<MiniGameId>([
  'torokko_luck',
  'whack_tanuki',
  'rope_jump',
  'ball_dodge',
  'mochi_mash',
  'taiko_rhythm',
  'chohan_dice',
  'balloon_pump',
  ...SHARED_TEAM_GAME_IDS,
]);

export function isSharedMultiplayerGame(id: MiniGameId): boolean {
  return SHARED_MULTIPLAYER_GAME_IDS.has(id);
}

export function isTeamMiniGame(id: MiniGameId): boolean {
  return SHARED_TEAM_GAME_IDS.has(id);
}

export function getTeamMode(id: MiniGameId): TeamMode | null {
  if (SHARED_TEAM_2V2_IDS.has(id)) return '2v2';
  if (SHARED_TEAM_1V3_IDS.has(id)) return '1v3';
  return null;
}

export interface TeamAssignment {
  teamA: PlayerState[]; // 2v2: 紅組 (Red) / 1v3: 鬼・殿様側 (Boss)
  teamB: PlayerState[]; // 2v2: 白組 (Blue) / 1v3: 挑戦者側 (Runners)
  teamAIds: Set<number>;
  teamBIds: Set<number>;
  humanTeam: 'A' | 'B' | null;
}

/**
 * Splits participants cleanly into 2v2 or 1v3 teams.
 * Handles 2-4 players safely so no team is ever empty.
 */
export function assignTeams(
  participants: PlayerState[],
  mode: TeamMode,
  humanPlayerId: number | null,
): TeamAssignment {
  const ordered = [...participants];
  let teamA: PlayerState[] = [];
  let teamB: PlayerState[] = [];

  if (mode === '2v2') {
    ordered.forEach((p, idx) => {
      if (idx % 2 === 0) teamA.push(p);
      else teamB.push(p);
    });
  } else {
    // 1v3: pick 1 boss (slightly favor first participant or random CPU? Keep deterministic per mount if desired)
    const boss = ordered[0];
    if (boss) teamA = [boss];
    teamB = ordered.slice(1);
    if (teamB.length === 0 && boss) {
      teamB = [boss];
    }
  }

  const teamAIds = new Set(teamA.map((p) => p.id));
  const teamBIds = new Set(teamB.map((p) => p.id));
  const humanTeam =
    humanPlayerId === null
      ? null
      : teamAIds.has(humanPlayerId)
        ? 'A'
        : teamBIds.has(humanPlayerId)
          ? 'B'
          : null;

  return { teamA, teamB, teamAIds, teamBIds, humanTeam };
}

/**
 * Helper to create a soft player color pill badge strip used across shared arenas.
 */
export function getParticipantAccent(characterId: PlayerState['characterId']): string {
  return CHARACTERS[characterId]?.color ?? '#0284C7';
}

export function getCpuSkillFactor(diff: CpuDifficulty): number {
  if (diff === 'easy') return 0.72;
  if (diff === 'hard') return 1.18;
  return 0.96;
}
