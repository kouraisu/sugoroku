import { getTileById } from './rules';
import {
  BoardCourse,
  BoardCourseId,
  PlayerState,
} from './types';

export type GrandHappeningId =
  | 'volcano_eruption'
  | 'volcano_magma_wave'
  | 'ocean_fish_stampede'
  | 'ocean_maelstrom'
  | 'snow_blizzard'
  | 'snow_giant_snowball'
  | 'cloud_thunderstorm'
  | 'cloud_rainbow_updraft'
  | 'edo_grand_fireworks'
  | 'edo_koban_storm'
  | 'short_mikoshi_parade'
  | 'short_festival_typhoon';

export type GrandCameraStyle =
  | 'caldera_zoom'
  | 'island_sweep'
  | 'vortex_orbit'
  | 'snowball_chase'
  | 'sky_pan'
  | 'castle_tilt';

export interface GrandHappeningMeta {
  id: GrandHappeningId;
  courseId: BoardCourseId;
  title: string;
  headline: string;
  subtitle: string;
  conditionLabel: string;
  accentHex: string;
  fogHex: string;
  bgTintClass: string;
  durationMs: number;
  baseChance: number;
  boostedChance: number;
  cameraStyle: GrandCameraStyle;
  isDanger: boolean;
  /** Checks whether the special condition that boosts trigger odds is met. */
  conditionCheck: (ctx: GrandHappeningContext) => boolean;
}

export interface GrandHappeningContext {
  course: BoardCourse;
  players: PlayerState[];
  turnNumber: number;
}

export interface GrandHappeningPlayerOutcome {
  playerId: number;
  coinDelta: number;
  moveDelta: number;
  shieldBlocked: boolean;
  note: string;
}

export interface ActiveGrandHappening {
  id: GrandHappeningId;
  seq: number;
  courseId: BoardCourseId;
  turnNumber: number;
  triggeredBy: 'condition' | 'chance';
  title: string;
  headline: string;
  subtitle: string;
  conditionLabel: string;
  accentHex: string;
  fogHex: string;
  durationMs: number;
  cameraStyle: GrandCameraStyle;
  isDanger: boolean;
  summaryText: string;
  outcomes: GrandHappeningPlayerOutcome[];
}

function getMaxTileId(course: BoardCourse): number {
  return Math.max(1, course.goalTileId);
}

function getProgressRatio(course: BoardCourse, players: PlayerState[]): number {
  const maxTile = getMaxTileId(course);
  const highest = players.reduce((m, p) => Math.max(m, p.tileId), 0);
  return highest / maxTile;
}

function getCoinGap(players: PlayerState[]): number {
  if (players.length < 2) return 0;
  const coins = players.map((p) => p.coins);
  return Math.max(...coins) - Math.min(...coins);
}

function getTileGap(players: PlayerState[]): number {
  if (players.length < 2) return 0;
  const tiles = players.map((p) => p.tileId);
  return Math.max(...tiles) - Math.min(...tiles);
}

function getTotalCoins(players: PlayerState[]): number {
  return players.reduce((sum, p) => sum + p.coins, 0);
}

function getMaxCoins(players: PlayerState[]): number {
  return players.reduce((m, p) => Math.max(m, p.coins), 0);
}

export const GRAND_HAPPENINGS: Record<GrandHappeningId, GrandHappeningMeta> = {
  // === 1. 灼熱地獄！マグマ大火山 (volcano) ===
  volcano_eruption: {
    id: 'volcano_eruption',
    courseId: 'volcano',
    title: '火山の噴火！',
    headline: '大ハプニング発生！！',
    subtitle: 'マグマ大火山が大噴火！溶岩弾が島中に降り注ぐ！',
    conditionLabel: '誰かが中盤到達 / 45枚以上所持',
    accentHex: '#F97316',
    fogHex: '#7F1D1D',
    bgTintClass: 'from-red-950/75 via-orange-900/25 to-red-950/80',
    durationMs: 4800,
    baseChance: 0.22,
    boostedChance: 0.48,
    cameraStyle: 'caldera_zoom',
    isDanger: true,
    conditionCheck: ({ course, players }) =>
      getProgressRatio(course, players) >= 0.42 || getMaxCoins(players) >= 45,
  },
  volcano_magma_wave: {
    id: 'volcano_magma_wave',
    courseId: 'volcano',
    title: '溶岩ウェーブ！',
    headline: '地殻変動発生！！',
    subtitle: '灼熱の溶岩波が島を一周！下位の大逆転チャンス！',
    conditionLabel: 'コイン差25枚以上 / 4ターン目以降',
    accentHex: '#EF4444',
    fogHex: '#450A0A',
    bgTintClass: 'from-orange-950/75 via-amber-800/20 to-red-950/80',
    durationMs: 4800,
    baseChance: 0.2,
    boostedChance: 0.45,
    cameraStyle: 'island_sweep',
    isDanger: true,
    conditionCheck: ({ players, turnNumber }) =>
      getCoinGap(players) >= 25 || turnNumber >= 4,
  },

  // === 2. 深海王国！海底パラダイス (ocean) ===
  ocean_fish_stampede: {
    id: 'ocean_fish_stampede',
    courseId: 'ocean',
    title: '魚群大発生！',
    headline: '大ハプニング発生！！',
    subtitle: 'キラキラ光る巨大魚群が海底マップを駆け巡る！全員コイン大量獲得！',
    conditionLabel: '誰かのコイン30枚未満 / 中盤到達',
    accentHex: '#22D3EE',
    fogHex: '#0E7490',
    bgTintClass: 'from-cyan-950/70 via-sky-700/15 to-teal-950/75',
    durationMs: 4800,
    baseChance: 0.26,
    boostedChance: 0.5,
    cameraStyle: 'vortex_orbit',
    isDanger: false,
    conditionCheck: ({ course, players }) =>
      players.some((p) => p.coins < 30) || getProgressRatio(course, players) >= 0.42,
  },
  ocean_maelstrom: {
    id: 'ocean_maelstrom',
    courseId: 'ocean',
    title: '海底大渦潮！',
    headline: '大ハプニング発生！！',
    subtitle: '巨大な渦潮が海をかき混ぜる！最後尾が潮流で急上昇！',
    conditionLabel: 'マス差5以上 / 3ターン目以降',
    accentHex: '#38BDF8',
    fogHex: '#0C4A6E',
    bgTintClass: 'from-blue-950/75 via-cyan-800/20 to-slate-950/80',
    durationMs: 4800,
    baseChance: 0.2,
    boostedChance: 0.45,
    cameraStyle: 'vortex_orbit',
    isDanger: true,
    conditionCheck: ({ players, turnNumber }) =>
      getTileGap(players) >= 5 || turnNumber >= 3,
  },

  // === 3. 極寒！白銀の雪山アルプス (snow) ===
  snow_blizzard: {
    id: 'snow_blizzard',
    courseId: 'snow',
    title: '猛吹雪！',
    headline: '大ハプニング発生！！',
    subtitle: '白銀のアルプスを猛烈な吹雪が襲う！先頭集団が押し戻される！',
    conditionLabel: '誰かが中盤到達 / 3ターン目以降',
    accentHex: '#7DD3FC',
    fogHex: '#CBD5E1',
    bgTintClass: 'from-slate-800/70 via-sky-200/20 to-slate-900/75',
    durationMs: 4800,
    baseChance: 0.24,
    boostedChance: 0.48,
    cameraStyle: 'island_sweep',
    isDanger: true,
    conditionCheck: ({ course, players, turnNumber }) =>
      turnNumber >= 3 || getProgressRatio(course, players) >= 0.4,
  },
  snow_giant_snowball: {
    id: 'snow_giant_snowball',
    courseId: 'snow',
    title: '巨大雪玉転がし！',
    headline: '大ハプニング発生！！',
    subtitle: '山頂から超巨大な雪玉が転がり落ちてきた！先頭プレイヤー直撃！',
    conditionLabel: '誰かが4マス以上進行 / 3ターン目以降',
    accentHex: '#38BDF8',
    fogHex: '#94A3B8',
    bgTintClass: 'from-sky-950/70 via-white/15 to-slate-900/75',
    durationMs: 4900,
    baseChance: 0.22,
    boostedChance: 0.48,
    cameraStyle: 'snowball_chase',
    isDanger: true,
    conditionCheck: ({ players, turnNumber }) =>
      players.some((p) => p.tileId >= 4) || turnNumber >= 3,
  },

  // === 4. 天空の雲海パーク (cloud) ===
  cloud_thunderstorm: {
    id: 'cloud_thunderstorm',
    courseId: 'cloud',
    title: '雷雲サンダーストーム！',
    headline: '大ハプニング発生！！',
    subtitle: '漆黒の雷雲から稲妻が連発！1番お金持ちからコインが飛び散る！',
    conditionLabel: '40枚以上所持者がいる / 3ターン目以降',
    accentHex: '#FACC15',
    fogHex: '#312E81',
    bgTintClass: 'from-indigo-950/80 via-yellow-500/15 to-slate-950/85',
    durationMs: 4800,
    baseChance: 0.22,
    boostedChance: 0.46,
    cameraStyle: 'sky_pan',
    isDanger: true,
    conditionCheck: ({ players, turnNumber }) =>
      getMaxCoins(players) >= 40 || turnNumber >= 3,
  },
  cloud_rainbow_updraft: {
    id: 'cloud_rainbow_updraft',
    courseId: 'cloud',
    title: '虹色スーパー上昇気流！',
    headline: '大ハプニング発生！！',
    subtitle: '巨大な虹のアーチが出現！全員が追い風に乗って大前進！',
    conditionLabel: 'マス差5以上 / 中盤到達',
    accentHex: '#F472B6',
    fogHex: '#DBEAFE',
    bgTintClass: 'from-fuchsia-900/60 via-amber-300/15 to-sky-900/65',
    durationMs: 4800,
    baseChance: 0.22,
    boostedChance: 0.46,
    cameraStyle: 'sky_pan',
    isDanger: false,
    conditionCheck: ({ course, players }) =>
      getTileGap(players) >= 5 || getProgressRatio(course, players) >= 0.45,
  },

  // === 5. 2大分岐！大江戸リゾート島 (standard) ===
  edo_grand_fireworks: {
    id: 'edo_grand_fireworks',
    courseId: 'standard',
    title: '大江戸・超巨大花火大会！',
    headline: '大ハプニング発生！！',
    subtitle: '天守閣の夜空に超大輪の連発花火！島中が大フィーバー！',
    conditionLabel: '誰かが★獲得 / 中盤到達',
    accentHex: '#F59E0B',
    fogHex: '#1E1B4B',
    bgTintClass: 'from-indigo-950/80 via-rose-500/15 to-slate-950/80',
    durationMs: 4900,
    baseChance: 0.24,
    boostedChance: 0.48,
    cameraStyle: 'castle_tilt',
    isDanger: false,
    conditionCheck: ({ course, players }) =>
      players.some((p) => p.stars >= 1) || getProgressRatio(course, players) >= 0.42,
  },
  edo_koban_storm: {
    id: 'edo_koban_storm',
    courseId: 'standard',
    title: '天守閣・千両箱小判ラッシュ！',
    headline: '大ハプニング発生！！',
    subtitle: '大江戸城から黄金の小判が雨あられ！大判小判が島中に降る！',
    conditionLabel: '全員の合計コイン100枚以上 / 3ターン目以降',
    accentHex: '#EAB308',
    fogHex: '#451A03',
    bgTintClass: 'from-amber-950/75 via-yellow-400/20 to-stone-950/75',
    durationMs: 4800,
    baseChance: 0.22,
    boostedChance: 0.46,
    cameraStyle: 'castle_tilt',
    isDanger: false,
    conditionCheck: ({ players, turnNumber }) =>
      getTotalCoins(players) >= 100 || turnNumber >= 3,
  },

  // === 6. おてがる縁日リゾート島 (short) ===
  short_mikoshi_parade: {
    id: 'short_mikoshi_parade',
    courseId: 'short',
    title: '超巨大・提灯神輿パレード！',
    headline: '大ハプニング発生！！',
    subtitle: '黄金に輝く巨大提灯と神輿の輪が島を包む！全員ラッキー！',
    conditionLabel: '誰かが中盤到達 / 2ターン目以降',
    accentHex: '#FB7185',
    fogHex: '#7C2D12',
    bgTintClass: 'from-rose-950/70 via-amber-400/20 to-orange-950/75',
    durationMs: 4700,
    baseChance: 0.24,
    boostedChance: 0.48,
    cameraStyle: 'island_sweep',
    isDanger: false,
    conditionCheck: ({ course, players }) =>
      getProgressRatio(course, players) >= 0.4 || getTotalCoins(players) >= 85,
  },
  short_festival_typhoon: {
    id: 'short_festival_typhoon',
    courseId: 'short',
    title: '縁日突風・大竜巻！',
    headline: '大ハプニング発生！！',
    subtitle: '巨大な竜巻が縁日島を横断！順位がシャッフルされる大チャンス！',
    conditionLabel: 'マス差4以上 / コイン差20枚以上',
    accentHex: '#2DD4BF',
    fogHex: '#134E4A',
    bgTintClass: 'from-teal-950/75 via-emerald-500/15 to-slate-950/80',
    durationMs: 4800,
    baseChance: 0.22,
    boostedChance: 0.46,
    cameraStyle: 'island_sweep',
    isDanger: true,
    conditionCheck: ({ players }) =>
      getTileGap(players) >= 4 || getCoinGap(players) >= 20,
  },
};

export const GRAND_HAPPENINGS_BY_COURSE: Record<BoardCourseId, [GrandHappeningId, GrandHappeningId]> = {
  volcano: ['volcano_eruption', 'volcano_magma_wave'],
  ocean: ['ocean_fish_stampede', 'ocean_maelstrom'],
  snow: ['snow_blizzard', 'snow_giant_snowball'],
  cloud: ['cloud_thunderstorm', 'cloud_rainbow_updraft'],
  standard: ['edo_grand_fireworks', 'edo_koban_storm'],
  short: ['short_mikoshi_parade', 'short_festival_typhoon'],
};

/** Safe forward step along `nextIds[0]` stopping BEFORE the goal tile so happenings never auto-win. */
export function stepForwardSafely(course: BoardCourse, startTileId: number, steps: number): number {
  let curr = startTileId;
  for (let i = 0; i < steps; i++) {
    const tile = getTileById(course, curr);
    if (!tile.nextIds || tile.nextIds.length === 0) break;
    const next = tile.nextIds[0];
    if (next === course.goalTileId) break;
    curr = next;
  }
  return curr;
}

/** Safe backward step by finding a predecessor tile pointing to `curr`. */
export function stepBackwardSafely(course: BoardCourse, startTileId: number, steps: number): number {
  let curr = startTileId;
  for (let i = 0; i < steps; i++) {
    if (curr === 0) break;
    const prevTile = course.tiles.find((t) => t.nextIds.includes(curr));
    if (!prevTile) break;
    curr = prevTile.id;
  }
  return curr;
}

function getLeaderAndTrailerIds(players: PlayerState[]): {
  leaderIds: Set<number>;
  lastIds: Set<number>;
  richestIds: Set<number>;
  poorestIds: Set<number>;
} {
  const maxTile = players.reduce((m, p) => Math.max(m, p.tileId), -Infinity);
  const minTile = players.reduce((m, p) => Math.min(m, p.tileId), Infinity);
  const maxCoins = players.reduce((m, p) => Math.max(m, p.coins), -Infinity);
  const minCoins = players.reduce((m, p) => Math.min(m, p.coins), Infinity);

  return {
    leaderIds: new Set(players.filter((p) => p.tileId === maxTile).map((p) => p.id)),
    lastIds: new Set(players.filter((p) => p.tileId === minTile).map((p) => p.id)),
    richestIds: new Set(players.filter((p) => p.coins === maxCoins).map((p) => p.id)),
    poorestIds: new Set(players.filter((p) => p.coins === minCoins).map((p) => p.id)),
  };
}

/**
 * Computes player state changes and per-player outcome summaries for a Grand Happening.
 * Pure & deterministic — honors `shielded` (omamori) against negative coin/position penalties.
 */
export function applyGrandHappeningEffects(
  id: GrandHappeningId,
  course: BoardCourse,
  players: PlayerState[],
): {
  nextPlayers: PlayerState[];
  outcomes: GrandHappeningPlayerOutcome[];
  summaryText: string;
} {
  const { leaderIds, lastIds, richestIds, poorestIds } = getLeaderAndTrailerIds(players);
  const outcomes: GrandHappeningPlayerOutcome[] = [];
  let summaryText = '';

  const nextPlayers = players.map((p) => {
    let coinDelta = 0;
    let moveDelta = 0;
    let shieldBlocked = false;
    let nextShielded = p.shielded;
    let note = '';

    const applyPenalty = (cPen: number, mPen: number, label: string) => {
      if (nextShielded) {
        shieldBlocked = true;
        nextShielded = false;
        coinDelta = 10;
        moveDelta = 0;
        note = 'お守り防御 +10';
      } else {
        coinDelta = -cPen;
        moveDelta = -mPen;
        note = label;
      }
    };

    switch (id) {
      case 'volcano_eruption': {
        const loss = leaderIds.has(p.id) ? 16 : 12;
        applyPenalty(loss, 0, `-${loss}枚`);
        summaryText = `全員に溶岩弾が直撃！（先頭-${16}枚 / 他-${12}枚・お守りで回避+10枚）`;
        break;
      }
      case 'volcano_magma_wave': {
        if (richestIds.has(p.id) && !lastIds.has(p.id)) {
          applyPenalty(15, 0, '-15枚');
        } else if (lastIds.has(p.id)) {
          coinDelta = 15;
          moveDelta = 2;
          note = '+15枚 / +2マス';
        } else {
          coinDelta = 5;
          note = '+5枚';
        }
        summaryText = '1番お金持ちは溶岩被弾(-15枚)！最後尾は大波で+15枚＆2マス前進！';
        break;
      }
      case 'ocean_fish_stampede': {
        const gain = lastIds.has(p.id) ? 24 : 14;
        coinDelta = gain;
        note = lastIds.has(p.id) ? `大漁 +${gain}枚` : `+${gain}枚`;
        summaryText = '巨大魚群からコイン大漁！全員+14枚（最後尾は+24枚）！';
        break;
      }
      case 'ocean_maelstrom': {
        if (leaderIds.has(p.id) && !lastIds.has(p.id)) {
          applyPenalty(10, 1, '-10枚 / -1マス');
        } else if (lastIds.has(p.id)) {
          coinDelta = 16;
          moveDelta = 2;
          note = '+16枚 / +2マス';
        } else {
          coinDelta = 6;
          note = '+6枚';
        }
        summaryText = '大渦潮で先頭が足止め(-1マス/-10枚)！最後尾は潮流で+2マス＆+16枚！';
        break;
      }
      case 'snow_blizzard': {
        if (leaderIds.has(p.id) && !lastIds.has(p.id)) {
          applyPenalty(6, 1, '-6枚 / -1マス');
        } else {
          coinDelta = 5;
          note = '暖取り +5枚';
        }
        summaryText = '猛吹雪が直撃！先頭は1マス後退＆-6枚（お守りで防御+10枚）！';
        break;
      }
      case 'snow_giant_snowball': {
        if (leaderIds.has(p.id) && !lastIds.has(p.id)) {
          applyPenalty(10, 2, '-10枚 / -2マス');
        } else if (lastIds.has(p.id)) {
          coinDelta = 8;
          note = '回避 +8枚';
        } else {
          coinDelta = 3;
          note = '+3枚';
        }
        summaryText = '巨大雪玉が先頭に直撃！2マス後退＆-10枚！';
        break;
      }
      case 'cloud_thunderstorm': {
        if (richestIds.has(p.id) && players.length > 1) {
          applyPenalty(12, 0, '落雷 -12枚');
        } else {
          coinDelta = 8;
          note = '+8枚';
        }
        summaryText = '雷雲が1番お金持ちに落雷(-12枚)！他プレイヤーは+8枚！';
        break;
      }
      case 'cloud_rainbow_updraft': {
        coinDelta = 10;
        moveDelta = 2;
        note = '+10枚 / +2マス';
        summaryText = '虹の上昇気流！全員が+10枚＆2マス大前進！';
        break;
      }
      case 'edo_grand_fireworks': {
        const gain = lastIds.has(p.id) ? 22 : 15;
        coinDelta = gain;
        note = lastIds.has(p.id) ? `大当たり +${gain}枚` : `+${gain}枚`;
        summaryText = '超大輪花火のご祝儀！全員+15枚（最後尾は+22枚）！';
        break;
      }
      case 'edo_koban_storm': {
        const isLucky = poorestIds.has(p.id);
        coinDelta = isLucky ? 24 : 12;
        note = isLucky ? '千両箱 +24枚' : '+12枚';
        summaryText = '天守閣から小判の雨！全員+12枚（コイン最少は千両箱+24枚）！';
        break;
      }
      case 'short_mikoshi_parade': {
        coinDelta = 10;
        moveDelta = 1;
        note = '+10枚 / +1マス';
        summaryText = 'ワッショイ！巨大神輿パレードで全員+10枚＆1マス前進！';
        break;
      }
      case 'short_festival_typhoon': {
        if (leaderIds.has(p.id) && !lastIds.has(p.id)) {
          applyPenalty(10, 0, '-10枚');
        } else if (lastIds.has(p.id)) {
          coinDelta = 16;
          moveDelta = 1;
          note = '+16枚 / +1マス';
        } else {
          coinDelta = 4;
          note = '+4枚';
        }
        summaryText = '大竜巻が縁日を横断！先頭-10枚、最後尾+16枚＆1マス前進！';
        break;
      }
    }

    const nextTileId =
      moveDelta > 0
        ? stepForwardSafely(course, p.tileId, moveDelta)
        : moveDelta < 0
          ? stepBackwardSafely(course, p.tileId, -moveDelta)
          : p.tileId;
    const actualMoveDelta = nextTileId - p.tileId;
    const nextCoins = Math.max(0, p.coins + coinDelta);
    const actualCoinDelta = nextCoins - p.coins;

    outcomes.push({
      playerId: p.id,
      coinDelta: actualCoinDelta,
      moveDelta: moveDelta !== 0 ? (nextTileId === p.tileId ? 0 : moveDelta) : actualMoveDelta,
      shieldBlocked,
      note: note || (actualCoinDelta >= 0 ? `+${actualCoinDelta}枚` : `${actualCoinDelta}枚`),
    });

    return {
      ...p,
      coins: nextCoins,
      tileId: nextTileId,
      shielded: nextShielded,
    };
  });

  return { nextPlayers, outcomes, summaryText };
}

/**
 * Evaluates whether a Grand Happening should trigger at the start of a new round (turnNumber >= 2).
 * Uses each stage's 2 distinct happenings with low base probability or boosted condition probability,
 * and avoids repeating the same happening twice in a row.
 */
export function pickTurnStartGrandHappening(
  ctx: GrandHappeningContext,
  opts?: {
    lastId?: GrandHappeningId | null;
    seq?: number;
    rng?: () => number;
    forcedId?: GrandHappeningId | null;
  },
): ActiveGrandHappening | null {
  const rng = opts?.rng ?? Math.random;
  const seq = opts?.seq ?? 1;

  if (opts?.forcedId && GRAND_HAPPENINGS[opts.forcedId]) {
    const meta = GRAND_HAPPENINGS[opts.forcedId];
    const { outcomes, summaryText } = applyGrandHappeningEffects(meta.id, ctx.course, ctx.players);
    return {
      id: meta.id,
      seq,
      courseId: meta.courseId,
      turnNumber: ctx.turnNumber,
      triggeredBy: meta.conditionCheck(ctx) ? 'condition' : 'chance',
      title: meta.title,
      headline: meta.headline,
      subtitle: meta.subtitle,
      conditionLabel: meta.conditionLabel,
      accentHex: meta.accentHex,
      fogHex: meta.fogHex,
      durationMs: meta.durationMs,
      cameraStyle: meta.cameraStyle,
      isDanger: meta.isDanger,
      summaryText,
      outcomes,
    };
  }

  // Never trigger on turn 1 opening roll
  if (ctx.turnNumber < 2) return null;

  const pair = GRAND_HAPPENINGS_BY_COURSE[ctx.course.id] ?? GRAND_HAPPENINGS_BY_COURSE.short;
  const candidates = pair
    .map((id) => GRAND_HAPPENINGS[id])
    .filter((m) => m.id !== opts?.lastId);
  const pool = candidates.length > 0 ? candidates : pair.map((id) => GRAND_HAPPENINGS[id]);

  // Prefer condition-met happenings with boosted chance
  const metPool = pool.filter((m) => m.conditionCheck(ctx));
  const chosenPool = metPool.length > 0 ? metPool : pool;
  const chosen = chosenPool[Math.floor(rng() * chosenPool.length)];
  const triggeredByCondition = chosen.conditionCheck(ctx);
  const triggerProb = triggeredByCondition ? chosen.boostedChance : chosen.baseChance;

  if (rng() >= triggerProb) {
    return null;
  }

  const { outcomes, summaryText } = applyGrandHappeningEffects(chosen.id, ctx.course, ctx.players);
  return {
    id: chosen.id,
    seq,
    courseId: chosen.courseId,
    turnNumber: ctx.turnNumber,
    triggeredBy: triggeredByCondition ? 'condition' : 'chance',
    title: chosen.title,
    headline: chosen.headline,
    subtitle: chosen.subtitle,
    conditionLabel: chosen.conditionLabel,
    accentHex: chosen.accentHex,
    fogHex: chosen.fogHex,
    durationMs: chosen.durationMs,
    cameraStyle: chosen.cameraStyle,
    isDanger: chosen.isDanger,
    summaryText,
    outcomes,
  };
}

/** Compact serialization for Firestore sync so rooms stay lightweight and schema-safe. */
export function encodeGrandHappeningToken(gh: ActiveGrandHappening): string {
  return `${gh.id}:${gh.turnNumber}:${gh.triggeredBy === 'condition' ? 'c' : 'r'}:${gh.seq}`;
}

export function decodeGrandHappeningToken(
  token: string,
): { id: GrandHappeningId; turnNumber: number; triggeredBy: 'condition' | 'chance'; seq: number } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split(':');
  if (parts.length < 4) return null;
  const id = parts[0] as GrandHappeningId;
  if (!GRAND_HAPPENINGS[id]) return null;
  const turnNumber = Math.max(1, Number.parseInt(parts[1], 10) || 1);
  const triggeredBy = parts[2] === 'c' ? 'condition' : 'r' === parts[2] ? 'chance' : 'chance';
  const seq = Math.max(1, Number.parseInt(parts[3], 10) || 1);
  return { id, turnNumber, triggeredBy, seq };
}

export function buildGrandHappeningFromToken(
  token: string,
  course: BoardCourse,
  players: PlayerState[],
): ActiveGrandHappening | null {
  const parsed = decodeGrandHappeningToken(token);
  if (!parsed) return null;
  const meta = GRAND_HAPPENINGS[parsed.id];
  const { outcomes, summaryText } = applyGrandHappeningEffects(meta.id, course, players);
  return {
    id: meta.id,
    seq: parsed.seq,
    courseId: meta.courseId,
    turnNumber: parsed.turnNumber,
    triggeredBy: parsed.triggeredBy,
    title: meta.title,
    headline: meta.headline,
    subtitle: meta.subtitle,
    conditionLabel: meta.conditionLabel,
    accentHex: meta.accentHex,
    fogHex: meta.fogHex,
    durationMs: meta.durationMs,
    cameraStyle: meta.cameraStyle,
    isDanger: meta.isDanger,
    summaryText,
    outcomes,
  };
}
