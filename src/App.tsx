import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Gamepad2, Globe, Pause, Volume2, VolumeX } from 'lucide-react';
import {
  BOARD_COURSES,
  CHARACTERS,
  CHARACTER_ORDER,
  ITEMS,
  MINIGAME_CATALOG,
  WIN_RULE_META,
} from './game/boardData';
import {
  ControlMode,
  ControlModeProvider,
  detectInitialControlMode,
  saveControlMode,
} from './game/controlMode';
import { ControlModeToggle } from './components/ControlModeToggle';
import {
  applyCourseMinusLoss,
  applyCoursePlusGain,
  calculateFinalRankings,
  canBuyShopStar,
  chooseCpuBranchTarget,
  chooseCpuDuelSetup,
  chooseCpuPreRollItem,
  chooseCpuShopAction,
  createInitialPlayers,
  generateCourseEvent,
  generateLandmarkEvent,
  applySpecialEventEffect,
  getCourseDiceEffect,
  getCourseOnsenCoinBonus,
  getCourseShieldCounterBonus,
  getTileById,
  pickRandomDuelMiniGame,
  pickRandomItem,
  pickRandomMiniGame,
  planBoardSteps,
  resolveDuelOutcome,
  resolveMiniGameRewards,
  rollDiceForPlayer,
  simulateCpuMiniGameScore,
  STAR_SHOP_PRICE,
  STAR_TARGET_COUNT,
} from './game/rules';
import { sound } from './game/sound';
import {
  BoardCourseId,
  CpuDifficulty,
  DuelConfig,
  DuelStake,
  EventOutcome,
  FinalRankingEntry,
  GameScreenState,
  ItemId,
  MiniGameId,
  MiniGameParticipantResult,
  PersistedStats,
  PlayerConfig,
  PlayerState,
  TurnPhase,
  WinRuleMode,
} from './game/types';
import { auth, testConnection } from './firebase/config';
import {
  leaveOnlineRoom,
  markMemberRoundReady,
  submitMiniGameScore,
  subscribeMembers,
  subscribeRoom,
  subscribeRoundScores,
  syncRoomTurnState,
  type MiniGameScoreData,
  type OnlineRoomData,
  type OnlineSeatPlayer,
  type RoomMemberData,
  type SyncedMiniGameResultEntry,
} from './firebase/onlineRoom';
import { TitleScreen } from './components/TitleScreen';
import { SugorokuBoard } from './components/SugorokuBoard';
import { CameraViewMode, Sugoroku3DViewport } from './components/Sugoroku3DViewport';
import { BoardBannerEvent, BoardBannerFX, BoardFxKind } from './components/BoardBannerFX';
import {
  BranchChoiceModal,
  DuelSetupModal,
  MiniGameCatalogModal,
  PauseModal,
  ShopModal,
  TileEventModal,
  VictoryModal,
} from './components/GameModals';
import { MiniGameModal } from './components/MiniGameModal';
import { OnlineLobbyModal } from './components/OnlineLobbyModal';
import { OnlineMiniGameRunner } from './components/OnlineMiniGameRunner';
import { OnlineMiniGameResultModal } from './components/OnlineMiniGameResultModal';
import { TurnOrderModal } from './components/TurnOrderModal';
import { GrandHappeningOverlay } from './components/GrandHappeningOverlay';
import {
  ActiveGrandHappening,
  GrandHappeningId,
  GRAND_HAPPENINGS,
  applyGrandHappeningEffects,
  buildGrandHappeningFromToken,
  encodeGrandHappeningToken,
  pickTurnStartGrandHappening,
} from './game/grandHappenings';

const STATS_STORAGE_KEY = 'wakuwaku_sugoroku_stats_v1';
const PREFS_STORAGE_KEY = 'wakuwaku_sugoroku_prefs_v1';

function loadPrefs(): { winRule: WinRuleMode; cpuDifficulty: CpuDifficulty } {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { winRule?: string; cpuDifficulty?: string };
      const winRule: WinRuleMode =
        parsed.winRule === 'goal_race' || parsed.winRule === 'star_target' || parsed.winRule === 'star_goal'
          ? parsed.winRule
          : 'star_goal';
      const cpuDifficulty: CpuDifficulty =
        parsed.cpuDifficulty === 'easy' || parsed.cpuDifficulty === 'normal' || parsed.cpuDifficulty === 'hard'
          ? parsed.cpuDifficulty
          : 'normal';
      return { winRule, cpuDifficulty };
    }
  } catch {
    // Ignore storage issues
  }
  return { winRule: 'star_goal', cpuDifficulty: 'normal' };
}

function savePrefs(winRule: WinRuleMode, cpuDifficulty: CpuDifficulty) {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ winRule, cpuDifficulty }));
  } catch {
    // Ignore storage issues
  }
}

const DEFAULT_CONFIGS: PlayerConfig[] = [
  { name: 'あなた', characterId: CHARACTER_ORDER[0], isCpu: false },
  { name: 'ポン吉', characterId: CHARACTER_ORDER[1], isCpu: true },
  { name: 'カッパ丸', characterId: CHARACTER_ORDER[2], isCpu: true },
  { name: 'ミケ姫', characterId: CHARACTER_ORDER[3], isCpu: true },
];

function loadStats(): PersistedStats {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedStats> | null;
      if (parsed && typeof parsed === 'object') {
        return {
          gamesPlayed: typeof parsed.gamesPlayed === 'number' ? parsed.gamesPlayed : 0,
          minigamesPlayed: typeof parsed.minigamesPlayed === 'number' ? parsed.minigamesPlayed : 0,
          bestCoins: typeof parsed.bestCoins === 'number' ? parsed.bestCoins : 0,
          lastWinnerName: typeof parsed.lastWinnerName === 'string' ? parsed.lastWinnerName : null,
        };
      }
    }
  } catch {
    // Ignore storage issues
  }
  return {
    gamesPlayed: 0,
    minigamesPlayed: 0,
    bestCoins: 0,
    lastWinnerName: null,
  };
}

function saveStats(stats: PersistedStats) {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage issues
  }
}

export default function App() {
  const [screenState, setScreenState] = useState<GameScreenState>('title');
  const [courseId, setCourseId] = useState<BoardCourseId>(() => {
    try {
      const c = new URLSearchParams(window.location.search).get('course') as BoardCourseId | null;
      if (c && c in BOARD_COURSES) return c;
    } catch {
      // Ignore URL parsing errors
    }
    return 'standard';
  });
  const [winRule, setWinRule] = useState<WinRuleMode>(() => loadPrefs().winRule);
  const [cpuDifficulty, setCpuDifficulty] = useState<CpuDifficulty>(() => loadPrefs().cpuDifficulty);
  const [cpuSpeed, setCpuSpeed] = useState<1 | 2 | 4>(1);
  const [playerCount, setPlayerCount] = useState<number>(4);
  const [playerConfigs, setPlayerConfigs] = useState<PlayerConfig[]>(DEFAULT_CONFIGS);
  const [muted, setMuted] = useState<boolean>(false);
  const [controlMode, setControlModeState] = useState<ControlMode>(detectInitialControlMode);
  const [cameraMode, setCameraMode] = useState<CameraViewMode>('follow');
  const [stats, setStats] = useState<PersistedStats>(loadStats);

  const setControlMode = useCallback((mode: ControlMode) => {
    setControlModeState(mode);
    saveControlMode(mode);
  }, []);
  const toggleControlMode = useCallback(() => {
    setControlModeState((prev) => {
      const next = prev === 'pc' ? 'mobile' : 'pc';
      saveControlMode(next);
      return next;
    });
  }, []);

  useEffect(() => {
    savePrefs(winRule, cpuDifficulty);
  }, [winRule, cpuDifficulty]);

  // Active Match State
  const [players, setPlayers] = useState<PlayerState[]>(() =>
    createInitialPlayers(DEFAULT_CONFIGS),
  );
  const [currentPlayerIndex, setCurrentPlayerIndex] = useState<number>(0);
  const [turnNumber, setTurnNumber] = useState<number>(1);
  const [phase, setPhase] = useState<TurnPhase>('ready');
  const [diceValues, setDiceValues] = useState<number[]>([1]);
  const [diceBonus, setDiceBonus] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string>('サイコロを振って冒険を始めよう！');

  // Pending Interactive Modals inside Match
  const [branchInfo, setBranchInfo] = useState<{ forkTileId: number; remainingSteps: number } | null>(
    null,
  );
  const [pendingEvent, setPendingEvent] = useState<EventOutcome | null>(null);
  const [shopStarBought, setShopStarBought] = useState<boolean>(false);
  const [shopIsMandatory, setShopIsMandatory] = useState<boolean>(false);
  const [shopRemainingSteps, setShopRemainingSteps] = useState<number>(0);
  const [activeMiniGame, setActiveMiniGame] = useState<{
    id: MiniGameId;
    isPractice: boolean;
    sharedPractice?: boolean;
    duelConfig?: DuelConfig | null;
  } | null>(null);
  const [showCatalog, setShowCatalog] = useState<boolean>(false);
  const [finalRankings, setFinalRankings] = useState<FinalRankingEntry[]>([]);
  const [fxEvent, setFxEvent] = useState<BoardBannerEvent | null>(null);
  const [activeBanner, setActiveBanner] = useState<BoardBannerEvent | null>(null);
  const [activeGrandHappening, setActiveGrandHappening] = useState<ActiveGrandHappening | null>(null);

  // Firebase Auth & Online Room Multiplayer State
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [showOnlineLobby, setShowOnlineLobby] = useState<boolean>(false);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomData | null>(null);
  const [onlineMembers, setOnlineMembers] = useState<RoomMemberData[]>([]);
  const [onlineRoundScores, setOnlineRoundScores] = useState<MiniGameScoreData[]>([]);
  const [onlineSubmittedRoundKey, setOnlineSubmittedRoundKey] = useState<string>('');
  const [onlineCpuReadyVersion, setOnlineCpuReadyVersion] = useState<number>(0);

  const fxSeqRef = useRef<number>(0);
  const bannerTimerRef = useRef<number | null>(null);
  const lastMiniGameRef = useRef<MiniGameId | null>(null);
  const minigamePlayedThisRoundRef = useRef<boolean>(false);
  const cpuItemUsedTurnRef = useRef<string | null>(null);
  const grandSeqRef = useRef<number>(0);
  const lastGrandHappeningIdRef = useRef<GrandHappeningId | null>(null);
  const lastGrandCheckTurnRef = useRef<number>(0);
  const lastRemoteGrandTokenRef = useRef<string>('');
  const pendingAfterGrandRef = useRef<{
    basePlayers: PlayerState[];
    nextIndex: number;
    nextTurnNum: number;
    happeningId: GrandHappeningId;
  } | null>(null);
  const cpuSpeedRef = useRef<1 | 2 | 4>(1);
  cpuSpeedRef.current = cpuSpeed;
  const timersRef = useRef<number[]>([]);
  const activeRoomIdRef = useRef<string | null>(null);
  activeRoomIdRef.current = activeRoomId;
  const onlineRoomRef = useRef<OnlineRoomData | null>(null);
  onlineRoomRef.current = onlineRoom;
  const firebaseUserRef = useRef<User | null>(null);
  firebaseUserRef.current = firebaseUser;
  const resolvingOnlineRoundRef = useRef<string>('');
  const onlineAllScoresByRoundRef = useRef<Record<string, Record<number, number>>>({});
  const localTurnKeyRef = useRef<string>('');
  const prevOnlineRoomRef = useRef<OnlineRoomData | null>(null);

  const isOnlineMatch = Boolean(activeRoomId && onlineRoom && onlineRoom.status === 'playing');
  const isOnlineHost = Boolean(isOnlineMatch && firebaseUser && onlineRoom?.hostId === firebaseUser.uid);
  const myOnlineSeat =
    isOnlineMatch && firebaseUser && onlineRoom
      ? onlineRoom.players.find((p) => p.ownerUid === firebaseUser.uid) ?? null
      : null;
  const isMyOnlineTurn =
    !isOnlineMatch ||
    Boolean(
      onlineRoom &&
        firebaseUser &&
        (onlineRoom.activeUid === firebaseUser.uid ||
          (!onlineRoom.activeUid && onlineRoom.hostId === firebaseUser.uid)),
    );

  const course = BOARD_COURSES[courseId];

  const emitFx = useCallback(
    (
      kind: BoardFxKind,
      playerIndex: number,
      title: string,
      opts?: { subtitle?: string; accent?: string; valueText?: string; durationMs?: number },
    ) => {
      fxSeqRef.current += 1;
      const evt: BoardBannerEvent = {
        seq: fxSeqRef.current,
        kind,
        playerIndex,
        title,
        subtitle: opts?.subtitle,
        accent: opts?.accent,
        valueText: opts?.valueText,
      };
      setFxEvent(evt);
      setActiveBanner(evt);
      if (bannerTimerRef.current !== null) {
        clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setActiveBanner((cur) => (cur?.seq === evt.seq ? null : cur));
      }, opts?.durationMs ?? 1800);
    },
    [],
  );

  const clearScheduledTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
    if (bannerTimerRef.current !== null) {
      clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setActiveBanner(null);
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const cpuDelay = useCallback(
    (baseMs: number, isCpuActor: boolean) =>
      isCpuActor ? Math.max(45, Math.round(baseMs / cpuSpeedRef.current)) : baseMs,
    [],
  );

  const scheduleCpuFinish = useCallback(
    (fn: () => void, baseMs: number, isCpuActor: boolean) => {
      scheduleTimer(fn, cpuDelay(baseMs, isCpuActor));
    },
    [cpuDelay, scheduleTimer],
  );

  // Sync document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = screenState;
  }, [screenState]);

  // Boot Firebase Auth listener & startup connection check
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const pushOnlineSnapshot = useCallback(
    (opts: {
      players: PlayerState[];
      currentPlayerIndex: number;
      turnNumber: number;
      phase: TurnPhase;
      diceValues: number[];
      diceBonus: number;
      statusMessage: string;
      pendingMiniGame?: string;
      pendingRoundKey?: string;
      pendingGrandHappening?: string;
      lastMiniGameResults?: SyncedMiniGameResultEntry[];
      status?: 'playing' | 'finished';
    }) => {
      const roomId = activeRoomIdRef.current;
      const room = onlineRoomRef.current;
      const user = firebaseUserRef.current;
      if (!roomId || !room || !user || room.status !== 'playing') return;
      const canWrite =
        room.hostId === user.uid || room.activeUid === user.uid;
      if (!canWrite) return;

      const mergedPlayers: OnlineSeatPlayer[] = opts.players.map((p, idx) => ({
        ...p,
        ownerUid: room.players[idx]?.ownerUid ?? '',
      }));
      const nextActiveSeat = mergedPlayers[opts.currentPlayerIndex];
      void syncRoomTurnState(roomId, {
        status: opts.status,
        players: mergedPlayers,
        currentPlayerIndex: opts.currentPlayerIndex,
        activeUid: nextActiveSeat && !nextActiveSeat.isCpu ? nextActiveSeat.ownerUid : '',
        turnNumber: opts.turnNumber,
        phase: opts.phase,
        diceValues: opts.diceValues,
        diceBonus: opts.diceBonus,
        statusMessage: opts.statusMessage,
        pendingMiniGame: opts.pendingMiniGame ?? '',
        pendingRoundKey: opts.pendingRoundKey ?? '',
        ...(opts.pendingGrandHappening !== undefined
          ? { pendingGrandHappening: opts.pendingGrandHappening }
          : { pendingGrandHappening: '' }),
        ...(opts.lastMiniGameResults !== undefined
          ? { lastMiniGameResults: opts.lastMiniGameResults }
          : {}),
      }).catch((err) => {
        console.error('Online sync failed:', err);
      });
    },
    [],
  );

  // Live Firestore room + members subscription when in a room
  useEffect(() => {
    if (!authReady || !firebaseUser || !activeRoomId) {
      setOnlineRoom(null);
      setOnlineMembers([]);
      return;
    }

    const unsubRoom = subscribeRoom(activeRoomId, (room) => {
      const prevRoom = prevOnlineRoomRef.current;
      prevOnlineRoomRef.current = room;
      setOnlineRoom(room);
      if (!room) {
        localTurnKeyRef.current = '';
        return;
      }
      setCourseId(room.courseId);
      setWinRule(room.winRule);
      setCpuDifficulty(room.cpuDifficulty);

      if (room.status === 'playing' && room.players.length > 0) {
        setShowOnlineLobby(false);
        const incomingTurnKey = `${room.turnNumber}-${room.currentPlayerIndex}`;
        const isMyActiveSeat =
          room.activeUid === firebaseUser.uid ||
          (!room.activeUid && room.hostId === firebaseUser.uid);
        const isExitingOverlayPhase =
          prevRoom?.phase === 'turn_order' ||
          prevRoom?.phase === 'grand_happening' ||
          prevRoom?.phase === 'minigame_play' ||
          prevRoom?.phase === 'minigame_result' ||
          (room.phase === 'ready' && prevRoom?.phase !== 'ready');
        const shouldIgnoreEcho =
          isMyActiveSeat &&
          localTurnKeyRef.current === incomingTurnKey &&
          !room.pendingMiniGame &&
          room.phase !== 'turn_order' &&
          room.phase !== 'grand_happening' &&
          room.phase !== 'minigame_play' &&
          room.phase !== 'minigame_result' &&
          !isExitingOverlayPhase;

        if (!shouldIgnoreEcho) {
          const isObserver = !isMyActiveSeat;
          const sameTurnAsPrev =
            prevRoom &&
            prevRoom.status === 'playing' &&
            prevRoom.turnNumber === room.turnNumber &&
            prevRoom.currentPlayerIndex === room.currentPlayerIndex;

          // Play remote friend's dice result feedback when their roll finishes
          if (
            isObserver &&
            sameTurnAsPrev &&
            prevRoom.phase === 'rolling' &&
            room.phase === 'moving'
          ) {
            const total =
              room.diceValues.reduce((sum, v) => sum + v, 0) + room.diceBonus;
            const actor = room.players[room.currentPlayerIndex];
            const isHighRoll =
              room.diceValues.length > 1 ? total >= 10 : total >= 5;
            sound.playDiceResult(isHighRoll);
            if (actor) {
              emitFx('roll_result', room.currentPlayerIndex, isHighRoll ? '大当たり！' : `${actor.name} の出目`, {
                subtitle: room.diceBonus > 0 ? `ボーナス+${room.diceBonus}` : undefined,
                accent: CHARACTERS[actor.characterId].color,
                valueText: `${total}`,
                durationMs: 1150,
              });
            }
          }

          if (
            room.phase === 'grand_happening' &&
            room.pendingGrandHappening &&
            room.pendingGrandHappening !== lastRemoteGrandTokenRef.current
          ) {
            lastRemoteGrandTokenRef.current = room.pendingGrandHappening;
            const rebuilt = buildGrandHappeningFromToken(
              room.pendingGrandHappening,
              BOARD_COURSES[room.courseId],
              room.players,
            );
            if (rebuilt) {
              grandSeqRef.current += 1;
              const syncedGh = { ...rebuilt, seq: grandSeqRef.current };
              pendingAfterGrandRef.current = {
                basePlayers: room.players,
                nextIndex: room.currentPlayerIndex,
                nextTurnNum: room.turnNumber,
                happeningId: syncedGh.id,
              };
              setActiveGrandHappening(syncedGh);
              const sfxKind =
                syncedGh.id === 'volcano_eruption' || syncedGh.id === 'volcano_magma_wave'
                  ? 'rumble'
                  : syncedGh.id === 'snow_blizzard' || syncedGh.id === 'snow_giant_snowball'
                    ? 'blizzard'
                    : syncedGh.id === 'ocean_fish_stampede' || syncedGh.id === 'ocean_maelstrom'
                      ? 'splash'
                      : syncedGh.id === 'cloud_thunderstorm'
                        ? 'thunder'
                        : 'festival';
              sound.playGrandHappening(sfxKind);
            }
          } else if (room.phase !== 'grand_happening') {
            lastRemoteGrandTokenRef.current = '';
            setActiveGrandHappening(null);
          }

          if (
            room.phase === 'turn_order' ||
            room.phase === 'grand_happening' ||
            room.phase === 'minigame_play' ||
            room.phase === 'minigame_result'
          ) {
            localTurnKeyRef.current = '';
          } else {
            localTurnKeyRef.current = incomingTurnKey;
          }
          setPlayers(room.players);
          setCurrentPlayerIndex(room.currentPlayerIndex);
          setTurnNumber(room.turnNumber);
          setPhase(room.phase);
          setDiceValues(room.diceValues.length > 0 ? room.diceValues : [1]);
          setDiceBonus(room.diceBonus);
          setStatusMessage(room.statusMessage);
        }
        setScreenState((prev) => (prev === 'title' ? 'playing' : prev));
      } else if (room.status === 'finished' && room.players.length > 0) {
        setShowOnlineLobby(false);
        localTurnKeyRef.current = '';
        setPlayers(room.players);
        setFinalRankings(calculateFinalRankings(room.players, room.winRule));
        setScreenState('gameover');
      }
    });

    const unsubMembers = subscribeMembers(activeRoomId, (m) => {
      setOnlineMembers(m);
    });

    return () => {
      unsubRoom();
      unsubMembers();
    };
  }, [activeRoomId, authReady, firebaseUser]);

  // Live round scores subscription for synchronized online mini-games
  const pendingRoundKey = onlineRoom?.pendingRoundKey ?? '';
  const pendingMiniGame = onlineRoom?.pendingMiniGame ?? '';
  useEffect(() => {
    if (!authReady || !firebaseUser || !activeRoomId || !pendingRoundKey || !pendingMiniGame) {
      setOnlineRoundScores([]);
      return;
    }
    const unsub = subscribeRoundScores(activeRoomId, pendingRoundKey, (scores) => {
      setOnlineRoundScores(scores);
    });
    return unsub;
  }, [activeRoomId, authReady, firebaseUser, pendingMiniGame, pendingRoundKey]);

  // Host resolves online mini-game once all online humans submit AND visible CPU scores are ready
  useEffect(() => {
    if (
      !isOnlineHost ||
      !activeRoomId ||
      !onlineRoom ||
      onlineRoom.phase !== 'minigame_play' ||
      !pendingMiniGame ||
      !pendingRoundKey
    ) {
      return;
    }
    if (resolvingOnlineRoundRef.current === pendingRoundKey) return;

    const humanSeats = onlineRoom.players.filter((p) => !p.isCpu && p.ownerUid);
    const hasCpuSeats = onlineRoom.players.some((p) => p.isCpu || !p.ownerUid);
    const allSubmitted = humanSeats.every((h) =>
      onlineRoundScores.some((s) => s.uid === h.ownerUid),
    );
    if (!allSubmitted || humanSeats.length === 0) return;

    const liveAllScores = onlineAllScoresByRoundRef.current[pendingRoundKey];
    if (hasCpuSeats && !liveAllScores) return;

    resolvingOnlineRoundRef.current = pendingRoundKey;
    const scoreMap: Record<number, number> = {};
    for (const p of onlineRoom.players) {
      if (!p.isCpu && p.ownerUid) {
        const sub = onlineRoundScores.find((s) => s.uid === p.ownerUid);
        scoreMap[p.id] = sub?.score ?? 0;
      } else {
        scoreMap[p.id] =
          liveAllScores?.[p.id] ??
          simulateCpuMiniGameScore(
            pendingMiniGame as MiniGameId,
            onlineRoom.cpuDifficulty,
          );
      }
    }

    const results = resolveMiniGameRewards(onlineRoom.players, scoreMap);
    const syncedResults: SyncedMiniGameResultEntry[] = results.map((r) => ({
      playerId: r.playerId,
      score: r.score,
      rank: r.rank,
      coinsEarned: r.coinsEarned,
      starEarned: r.starEarned,
      miniGameId: pendingMiniGame,
    }));

    const updated = onlineRoom.players.map((p) => {
      const r = results.find((res) => res.playerId === p.id);
      if (!r) return p;
      return {
        ...p,
        coins: p.coins + r.coinsEarned,
        stars: p.stars + r.starEarned,
        minigameWins: p.minigameWins + (r.rank === 1 ? 1 : 0),
      };
    });

    const winner = results.find((r) => r.rank === 1);
    const winnerName = updated.find((p) => p.id === winner?.playerId)?.name ?? '';

    void syncRoomTurnState(activeRoomId, {
      players: updated,
      currentPlayerIndex: onlineRoom.currentPlayerIndex,
      activeUid: '',
      turnNumber: onlineRoom.turnNumber,
      phase: 'minigame_result',
      diceValues: onlineRoom.diceValues,
      diceBonus: 0,
      statusMessage: `ミニゲーム決着！1位は ${winnerName}！結果を確認中…`,
      pendingMiniGame: '',
      pendingRoundKey: '',
      lastMiniGameResults: syncedResults,
    });
  }, [
    activeRoomId,
    isOnlineHost,
    onlineCpuReadyVersion,
    onlineRoom,
    onlineRoundScores,
    pendingMiniGame,
    pendingRoundKey,
  ]);

  // Unlock Web Audio cleanly on first interaction (so BGM starts smoothly!)
  useEffect(() => {
    const onFirstGesture = () => {
      sound.unlock();
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true });
    window.addEventListener('keydown', onFirstGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  // Dynamically switch procedural BGM track based on screen, course & mini-game
  useEffect(() => {
    if (screenState === 'paused') {
      sound.setBgmMode('none');
    } else if (activeMiniGame) {
      sound.setBgmMode('minigame');
    } else if (screenState === 'gameover') {
      sound.setBgmMode('victory');
    } else if (screenState === 'title') {
      sound.setBgmMode('title');
    } else {
      sound.setBgmMode(courseId === 'standard' ? 'board_edo' : 'board');
    }
  }, [activeMiniGame, courseId, screenState]);

  const toggleMute = useCallback(() => {
    sound.unlock();
    setMuted((prev) => {
      const next = !prev;
      sound.muted = next;
      return next;
    });
  }, []);

  const toggleCameraMode = useCallback(() => {
    setCameraMode((prev) => (prev === 'follow' ? 'overview' : 'follow'));
  }, []);

  const startNewGame = useCallback((opts?: { skipTurnOrder?: boolean }) => {
    clearScheduledTimers();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const activeConfigs = playerConfigs.slice(0, playerCount);
    const freshPlayers = createInitialPlayers(activeConfigs);
    setPlayers(freshPlayers);
    setCurrentPlayerIndex(0);
    setTurnNumber(1);
    setDiceValues([1]);
    setDiceBonus(0);
    setCameraMode('follow');
    setBranchInfo(null);
    setPendingEvent(null);
    setShopStarBought(false);
    setShopIsMandatory(false);
    setShopRemainingSteps(0);
    setActiveMiniGame(null);
    setShowCatalog(false);
    setFinalRankings([]);
    setActiveGrandHappening(null);
    minigamePlayedThisRoundRef.current = false;
    cpuItemUsedTurnRef.current = null;
    lastGrandHappeningIdRef.current = null;
    lastGrandCheckTurnRef.current = 0;
    lastRemoteGrandTokenRef.current = '';
    pendingAfterGrandRef.current = null;
    if (opts?.skipTurnOrder) {
      setPhase('ready');
      setStatusMessage(`${freshPlayers[0].name} のターン！サイコロを振ってください`);
      setScreenState('playing');
      sound.playSuccess();
      emitFx('turn_start', 0, 'ゲームスタート！', {
        subtitle: `${freshPlayers[0].name} のターン`,
        accent: CHARACTERS[freshPlayers[0].characterId].color,
        durationMs: 1350,
      });
    } else {
      setPhase('turn_order');
      setStatusMessage('順番決めサイコロ！みんなで振って手番を決めよう！');
      setScreenState('playing');
      sound.playTurnStart();
    }
  }, [clearScheduledTimers, emitFx, playerConfigs, playerCount]);

  const handleCompleteTurnOrder = useCallback(
    (orderedPlayers: PlayerState[]) => {
      if (isOnlineMatch && activeRoomId && onlineRoom) {
        if (!isOnlineHost) return;
        const firstSeat = orderedPlayers[0] as OnlineSeatPlayer | undefined;
        const startMsg = `順番決定！${firstSeat?.name ?? ''} からスタート！`;
        localTurnKeyRef.current = '';
        setPlayers(orderedPlayers);
        setCurrentPlayerIndex(0);
        setTurnNumber(1);
        setPhase('ready');
        setDiceValues([1]);
        setDiceBonus(0);
        setStatusMessage(startMsg);
        sound.playSuccess();
        if (firstSeat) {
          emitFx('turn_start', 0, 'ゲームスタート！', {
            subtitle: `1番手: ${firstSeat.name}`,
            accent: CHARACTERS[firstSeat.characterId].color,
            durationMs: 1350,
          });
        }
        void syncRoomTurnState(activeRoomId, {
          players: orderedPlayers as OnlineSeatPlayer[],
          currentPlayerIndex: 0,
          activeUid: firstSeat && !firstSeat.isCpu ? firstSeat.ownerUid : '',
          turnNumber: 1,
          phase: 'ready',
          diceValues: [1],
          diceBonus: 0,
          statusMessage: startMsg,
          pendingMiniGame: '',
          pendingRoundKey: '',
          lastMiniGameResults: [],
        }).catch((err) => {
          console.error('Turn order sync failed:', err);
        });
        return;
      }

      setPlayers(orderedPlayers);
      setCurrentPlayerIndex(0);
      setTurnNumber(1);
      setPhase('ready');
      setStatusMessage(`順番決定！${orderedPlayers[0].name} のターン！サイコロを振ってください`);
      sound.playSuccess();
      emitFx('turn_start', 0, 'ゲームスタート！', {
        subtitle: `1番手: ${orderedPlayers[0].name}`,
        accent: CHARACTERS[orderedPlayers[0].characterId].color,
        durationMs: 1350,
      });
    },
    [activeRoomId, emitFx, isOnlineHost, isOnlineMatch, onlineRoom],
  );

  const handleContinueFromOnlineMiniGameResult = useCallback(() => {
    if (!isOnlineHost || !activeRoomId || !onlineRoom) return;
    const updated = onlineRoom.players;
    const starWinner =
      onlineRoom.winRule === 'star_target'
        ? [...updated]
            .filter((p) => p.stars >= STAR_TARGET_COUNT)
            .sort((a, b) => b.stars - a.stars || b.coins - a.coins)[0]
        : null;

    if (starWinner) {
      void syncRoomTurnState(activeRoomId, {
        status: 'finished',
        players: updated,
        currentPlayerIndex: onlineRoom.currentPlayerIndex,
        activeUid: '',
        turnNumber: onlineRoom.turnNumber,
        phase: 'ready',
        diceValues: onlineRoom.diceValues,
        diceBonus: 0,
        statusMessage: `${starWinner.name} が★3コ先取で優勝！`,
        pendingMiniGame: '',
        pendingRoundKey: '',
        lastMiniGameResults: [],
      });
      return;
    }

    const nextIdx = (onlineRoom.currentPlayerIndex + 1) % updated.length;
    const nextTurn = nextIdx === 0 ? onlineRoom.turnNumber + 1 : onlineRoom.turnNumber;
    const nextSeat = updated[nextIdx];
    const shouldCheckGrand =
      nextIdx === 0 && nextTurn >= 2 && lastGrandCheckTurnRef.current !== nextTurn;
    if (shouldCheckGrand) {
      lastGrandCheckTurnRef.current = nextTurn;
      grandSeqRef.current += 1;
      const gh = pickTurnStartGrandHappening(
        { course: BOARD_COURSES[onlineRoom.courseId], players: updated, turnNumber: nextTurn },
        { lastId: lastGrandHappeningIdRef.current, seq: grandSeqRef.current },
      );
      if (gh) {
        lastGrandHappeningIdRef.current = gh.id;
        void syncRoomTurnState(activeRoomId, {
          players: updated,
          currentPlayerIndex: nextIdx,
          activeUid: '',
          turnNumber: nextTurn,
          phase: 'grand_happening',
          diceValues: onlineRoom.diceValues,
          diceBonus: 0,
          statusMessage: `【大ハプニング発生】${gh.title}`,
          pendingMiniGame: '',
          pendingRoundKey: '',
          pendingGrandHappening: encodeGrandHappeningToken(gh),
          lastMiniGameResults: [],
        });
        return;
      }
    }
    void syncRoomTurnState(activeRoomId, {
      players: updated,
      currentPlayerIndex: nextIdx,
      activeUid: nextSeat && !nextSeat.isCpu ? nextSeat.ownerUid : '',
      turnNumber: nextTurn,
      phase: 'ready',
      diceValues: onlineRoom.diceValues,
      diceBonus: 0,
      statusMessage: `次は ${nextSeat?.name ?? ''} のターン！`,
      pendingMiniGame: '',
      pendingRoundKey: '',
      pendingGrandHappening: '',
      lastMiniGameResults: [],
    });
  }, [activeRoomId, isOnlineHost, onlineRoom]);

  const playGrandHappeningSfx = useCallback((id: GrandHappeningId) => {
    const sfxKind =
      id === 'volcano_eruption' || id === 'volcano_magma_wave'
        ? 'rumble'
        : id === 'snow_blizzard' || id === 'snow_giant_snowball'
          ? 'blizzard'
          : id === 'ocean_fish_stampede' || id === 'ocean_maelstrom'
            ? 'splash'
            : id === 'cloud_thunderstorm'
              ? 'thunder'
              : 'festival';
    sound.playGrandHappening(sfxKind);
  }, []);

  const triggerGrandHappening = useCallback(
    (
      gh: ActiveGrandHappening,
      basePlayers: PlayerState[],
      nextIndex: number,
      nextTurnNum: number,
    ) => {
      lastGrandHappeningIdRef.current = gh.id;
      pendingAfterGrandRef.current = {
        basePlayers,
        nextIndex,
        nextTurnNum,
        happeningId: gh.id,
      };
      setPlayers(basePlayers);
      setCurrentPlayerIndex(nextIndex);
      setTurnNumber(nextTurnNum);
      setDiceBonus(0);
      setPhase('grand_happening');
      setStatusMessage(`【大ハプニング発生】${gh.title}`);
      setActiveGrandHappening(gh);
      playGrandHappeningSfx(gh.id);
      if (activeRoomIdRef.current && onlineRoomRef.current?.status === 'playing') {
        localTurnKeyRef.current = '';
        pushOnlineSnapshot({
          players: basePlayers,
          currentPlayerIndex: nextIndex,
          turnNumber: nextTurnNum,
          phase: 'grand_happening',
          diceValues,
          diceBonus: 0,
          statusMessage: `【大ハプニング発生】${gh.title}`,
          pendingGrandHappening: encodeGrandHappeningToken(gh),
        });
      }
    },
    [diceValues, playGrandHappeningSfx, pushOnlineSnapshot],
  );

  const handleCompleteGrandHappening = useCallback(() => {
    const pending = pendingAfterGrandRef.current;
    pendingAfterGrandRef.current = null;
    setActiveGrandHappening(null);
    if (!pending) return;

    // In online mode, only the host commits the post-cutscene state to Firestore
    if (isOnlineMatch && !isOnlineHost) {
      return;
    }

    const { nextPlayers, summaryText } = applyGrandHappeningEffects(
      pending.happeningId,
      course,
      pending.basePlayers,
    );
    const nextPlayer = nextPlayers[pending.nextIndex] ?? nextPlayers[0];
    const nextMsg = `${nextPlayer.name} のターン！（${summaryText}）`;
    setPlayers(nextPlayers);
    setCurrentPlayerIndex(pending.nextIndex);
    setTurnNumber(pending.nextTurnNum);
    setDiceBonus(0);
    setPhase('ready');
    setStatusMessage(nextMsg);
    sound.playTurnStart();
    emitFx('event', pending.nextIndex, '大ハプニング終了！', {
      subtitle: `${nextPlayer.name} のターンへ`,
      accent: GRAND_HAPPENINGS[pending.happeningId].accentHex,
      durationMs: 1300,
    });
    localTurnKeyRef.current = `${pending.nextTurnNum}-${pending.nextIndex}`;
    if (activeRoomIdRef.current && onlineRoomRef.current?.status === 'playing') {
      pushOnlineSnapshot({
        players: nextPlayers,
        currentPlayerIndex: pending.nextIndex,
        turnNumber: pending.nextTurnNum,
        phase: 'ready',
        diceValues,
        diceBonus: 0,
        statusMessage: nextMsg,
        pendingGrandHappening: '',
      });
    }
  }, [course, diceValues, emitFx, isOnlineHost, isOnlineMatch, pushOnlineSnapshot]);

  // Support ?autostart=1 for deterministic verification & quick play
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const requestedCourse = params.get('course') as BoardCourseId | null;
      const validCourse =
        requestedCourse && requestedCourse in BOARD_COURSES ? requestedCourse : courseId;
      if (requestedCourse && requestedCourse in BOARD_COURSES) {
        setCourseId(requestedCourse);
      }
      startNewGame({ skipTurnOrder: true });
      const requestedHappening = params.get('happening') as GrandHappeningId | null;
      if (requestedHappening && requestedHappening in GRAND_HAPPENINGS) {
        window.setTimeout(() => {
          const initPlayers = createInitialPlayers(playerConfigs.slice(0, playerCount)).map(
            (p, idx) => ({ ...p, tileId: Math.max(2, 12 - idx * 3), coins: 35 - idx * 5 }),
          );
          grandSeqRef.current += 1;
          const gh = pickTurnStartGrandHappening(
            { course: BOARD_COURSES[validCourse], players: initPlayers, turnNumber: 2 },
            { forcedId: requestedHappening, seq: grandSeqRef.current },
          );
          if (gh) {
            triggerGrandHappening(gh, initPlayers, 0, 2);
          }
        }, 450);
      }
    }
    return () => clearScheduledTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finishMatchWithGoal = useCallback(
    (winnerId: number, currentPlayers: PlayerState[], customBannerTitle?: string) => {
      const updated = currentPlayers.map((p) =>
        p.id === winnerId && winRule !== 'star_target' ? { ...p, finishedOrder: 1 } : p,
      );
      const rankings = calculateFinalRankings(updated, winRule);
      setPlayers(updated);
      setFinalRankings(rankings);
      const winnerIdx = Math.max(0, currentPlayers.findIndex((p) => p.id === winnerId));
      const winner = updated[winnerIdx];
      setScreenState('gameover');
      sound.playFanfare();
      sound.playFirework();
      emitFx('goal', winnerIdx, customBannerTitle ?? (winRule === 'star_target' ? '★3コ達成!!' : 'ゴール!!'), {
        subtitle: `${WIN_RULE_META[winRule].label} · ${rankings[0]?.player.name ?? winner?.name ?? ''} 優勝！`,
        accent: '#EAB308',
        valueText: winRule === 'star_target' ? '★3!' : 'GOAL!',
        durationMs: 2200,
      });

      setStats((prev) => {
        const next: PersistedStats = {
          gamesPlayed: prev.gamesPlayed + 1,
          minigamesPlayed: prev.minigamesPlayed,
          bestCoins: Math.max(prev.bestCoins, rankings[0]?.player.coins ?? 0),
          lastWinnerName: rankings[0]?.player.name ?? null,
        };
        saveStats(next);
        return next;
      });
      pushOnlineSnapshot({
        status: 'finished',
        players: updated,
        currentPlayerIndex: winnerIdx,
        turnNumber,
        phase: 'ready',
        diceValues,
        diceBonus: 0,
        statusMessage: `${rankings[0]?.player.name ?? winner?.name ?? ''} の優勝！`,
      });
    },
    [diceValues, emitFx, pushOnlineSnapshot, turnNumber, winRule],
  );

  const checkStarTargetWin = useCallback(
    (latestPlayers: PlayerState[]): boolean => {
      if (winRule !== 'star_target') return false;
      const starWinner = [...latestPlayers]
        .filter((p) => p.stars >= STAR_TARGET_COUNT)
        .sort((a, b) => b.stars - a.stars || b.coins - a.coins)[0];
      if (starWinner) {
        finishMatchWithGoal(starWinner.id, latestPlayers, '★3コ先取!!');
        return true;
      }
      return false;
    },
    [finishMatchWithGoal, winRule],
  );

  const advanceTurn = useCallback(
    (latestPlayers: PlayerState[], fromIndex: number) => {
      const nextIndex = (fromIndex + 1) % latestPlayers.length;
      const wrappedRound = nextIndex === 0;

      if (wrappedRound && !minigamePlayedThisRoundRef.current) {
        // Trigger an exciting end-of-round all-player mini-game!
        const nextMg = pickRandomMiniGame(lastMiniGameRef.current);
        lastMiniGameRef.current = nextMg;
        minigamePlayedThisRoundRef.current = false;
        const mgTitle = MINIGAME_CATALOG.find((m) => m.id === nextMg)?.title ?? 'ミニゲーム';
        const roundMsg = `ラウンド終了！全員参加ミニゲーム「${mgTitle}」`;
        setStatusMessage(roundMsg);
        setCurrentPlayerIndex(0);
        setTurnNumber((t) => t + 1);
        setPhase('minigame_play');
        if (activeRoomIdRef.current && onlineRoomRef.current?.status === 'playing') {
          const rk = `r${turnNumber + 1}_${Date.now()}`;
          pushOnlineSnapshot({
            players: latestPlayers,
            currentPlayerIndex: 0,
            turnNumber: turnNumber + 1,
            phase: 'minigame_play',
            diceValues,
            diceBonus: 0,
            statusMessage: roundMsg,
            pendingMiniGame: nextMg,
            pendingRoundKey: rk,
          });
        } else {
          setActiveMiniGame({ id: nextMg, isPractice: false });
        }
        return;
      }

      if (wrappedRound) {
        minigamePlayedThisRoundRef.current = false;
        setTurnNumber((t) => t + 1);
      }

      const nextTurnNum = wrappedRound ? turnNumber + 1 : turnNumber;
      if (wrappedRound && nextTurnNum >= 2 && lastGrandCheckTurnRef.current !== nextTurnNum) {
        lastGrandCheckTurnRef.current = nextTurnNum;
        grandSeqRef.current += 1;
        const gh = pickTurnStartGrandHappening(
          { course, players: latestPlayers, turnNumber: nextTurnNum },
          { lastId: lastGrandHappeningIdRef.current, seq: grandSeqRef.current },
        );
        if (gh) {
          triggerGrandHappening(gh, latestPlayers, nextIndex, nextTurnNum);
          return;
        }
      }

      setCurrentPlayerIndex(nextIndex);
      setPhase('ready');
      setDiceBonus(0);
      const nextPlayer = latestPlayers[nextIndex];
      const nextMsg = `${nextPlayer.name} のターン！`;
      setStatusMessage(nextMsg);
      sound.playTurnStart();
      emitFx('turn_start', nextIndex, nextMsg, {
        subtitle: wrappedRound ? `ラウンド ${turnNumber + 1}` : undefined,
        accent: CHARACTERS[nextPlayer.characterId].color,
        durationMs: 1100,
      });
      localTurnKeyRef.current = `${nextTurnNum}-${nextIndex}`;
      pushOnlineSnapshot({
        players: latestPlayers,
        currentPlayerIndex: nextIndex,
        turnNumber: nextTurnNum,
        phase: 'ready',
        diceValues,
        diceBonus: 0,
        statusMessage: nextMsg,
      });
    },
    [course, diceValues, emitFx, pushOnlineSnapshot, triggerGrandHappening, turnNumber],
  );

  const launchBoardMiniGame = useCallback(
    (latestPlayers?: PlayerState[], actorIdx?: number) => {
      const nextMg = pickRandomMiniGame(lastMiniGameRef.current);
      lastMiniGameRef.current = nextMg;
      minigamePlayedThisRoundRef.current = true;
      setPhase('minigame_play');
      if (activeRoomIdRef.current && onlineRoomRef.current?.status === 'playing') {
        const rk = `m${turnNumber}_${Date.now()}`;
        const mgTitle = MINIGAME_CATALOG.find((m) => m.id === nextMg)?.title ?? 'ミニゲーム';
        pushOnlineSnapshot({
          players: latestPlayers ?? players,
          currentPlayerIndex: actorIdx ?? currentPlayerIndex,
          turnNumber,
          phase: 'minigame_play',
          diceValues,
          diceBonus: 0,
          statusMessage: `全員参加ミニゲーム「${mgTitle}」開始！`,
          pendingMiniGame: nextMg,
          pendingRoundKey: rk,
        });
      } else {
        setActiveMiniGame({ id: nextMg, isPractice: false });
      }
    },
    [currentPlayerIndex, diceValues, players, pushOnlineSnapshot, turnNumber],
  );

  const resolveLandedTile = useCallback(
    (tileId: number, currentPlayers: PlayerState[], actorIdx: number) => {
      const actor = currentPlayers[actorIdx];
      const tile = getTileById(course, tileId);

      if (tile.type === 'goal') {
        if (winRule === 'star_target') {
          const updated = currentPlayers.map((p, idx) =>
            idx === actorIdx
              ? { ...p, stars: p.stars + 1, coins: p.coins + 30, tileId: 0 }
              : p,
          );
          setPlayers(updated);
          if (checkStarTargetWin(updated)) return;
          sound.playSuccess();
          sound.playFirework();
          emitFx('goal', actorIdx, 'ゴール周回ボーナス！', {
            subtitle: `${actor.name} ★+1 ＆ +30枚！もう1周`,
            accent: '#EAB308',
            valueText: '★+1',
            durationMs: 1600,
          });
          const goalMsg = `${actor.name} がゴール到達！★+1 & +30枚を獲得してスタートへ！`;
          setStatusMessage(goalMsg);
          pushOnlineSnapshot({
            players: updated,
            currentPlayerIndex: actorIdx,
            turnNumber,
            phase: 'moving',
            diceValues,
            diceBonus,
            statusMessage: goalMsg,
          });
          scheduleCpuFinish(() => advanceTurn(updated, actorIdx), 1350, actor.isCpu);
          return;
        }
        finishMatchWithGoal(actor.id, currentPlayers);
        return;
      }

      if (tile.type === 'plus') {
        const rawGain = tile.value ?? 10;
        const gain = applyCoursePlusGain(course.id, rawGain);
        const isBonus = gain > rawGain;
        sound.playCoin();
        emitFx('plus', actorIdx, isBonus ? '大漁ボーナス！' : 'ごほうびマス！', {
          subtitle: isBonus ? `${actor.name} · 海ステージ1.5倍！` : actor.name,
          accent: '#10B981',
          valueText: `+${gain}`,
          durationMs: 1200,
        });
        const updated = currentPlayers.map((p, idx) =>
          idx === actorIdx ? { ...p, coins: p.coins + gain } : p,
        );
        setPlayers(updated);
        setStatusMessage(
          isBonus
            ? `${actor.name} は大漁ボーナスで +${gain} コイン獲得！(通常+${rawGain})`
            : `${actor.name} はごほうびマスで +${gain} コイン獲得！`,
        );
        scheduleCpuFinish(() => advanceTurn(updated, actorIdx), 1050, actor.isCpu);
        return;
      }

      if (tile.type === 'minus') {
        const rawLoss = tile.value ?? 10;
        const loss = applyCourseMinusLoss(course.id, rawLoss);
        if (actor.shielded) {
          const counterBonus = getCourseShieldCounterBonus(course.id);
          sound.playSuccess();
          emitFx('shield', actorIdx, counterBonus > 0 ? '逆転カウンター！' : '厄除け成功！', {
            subtitle:
              counterBonus > 0
                ? `${actor.name} は火山でお守り逆転 +${counterBonus}枚！`
                : `${actor.name} はお守りで防いだ！`,
            accent: '#14B8A6',
            valueText: counterBonus > 0 ? `+${counterBonus}` : 'GUARD',
            durationMs: 1250,
          });
          const updated = currentPlayers.map((p, idx) =>
            idx === actorIdx ? { ...p, shielded: false, coins: p.coins + counterBonus } : p,
          );
          setPlayers(updated);
          setStatusMessage(
            counterBonus > 0
              ? `${actor.name} はお守りで地獄ダメージを弾き返し +${counterBonus} コイン！`
              : `${actor.name} は厄除けお守りでマイナスを防いだ！`,
          );
          scheduleCpuFinish(() => advanceTurn(updated, actorIdx), 1050, actor.isCpu);
          return;
        }
        sound.playMinus();
        emitFx('minus', actorIdx, course.id === 'volcano' ? '灼熱ダメージ！' : 'ハプニング！', {
          subtitle: course.id === 'volcano' ? `${actor.name} · 火山1.25倍被害` : actor.name,
          accent: '#EF4444',
          valueText: `-${loss}`,
          durationMs: 1200,
        });
        const updated = currentPlayers.map((p, idx) =>
          idx === actorIdx ? { ...p, coins: Math.max(0, p.coins - loss) } : p,
        );
        setPlayers(updated);
        setStatusMessage(
          course.id === 'volcano'
            ? `${actor.name} は火山ハプニングで -${loss} コイン失った…(通常-${rawLoss})`
            : `${actor.name} はハプニングで -${loss} コイン失った…`,
        );
        scheduleCpuFinish(() => advanceTurn(updated, actorIdx), 1050, actor.isCpu);
        return;
      }

      if (tile.type === 'item') {
        sound.playCoin();
        if (actor.items.length < 3) {
          const itemId = pickRandomItem();
          emitFx('item', actorIdx, 'アイテムGET！', {
            subtitle: `${actor.name} · ${ITEMS[itemId].name}`,
            accent: '#F59E0B',
            durationMs: 1300,
          });
          const updated = currentPlayers.map((p, idx) =>
            idx === actorIdx ? { ...p, items: [...p.items, itemId] } : p,
          );
          setPlayers(updated);
          setStatusMessage(`${actor.name} は宝箱から「${ITEMS[itemId].name}」を手に入れた！`);
          scheduleCpuFinish(() => advanceTurn(updated, actorIdx), 1050, actor.isCpu);
        } else {
          emitFx('plus', actorIdx, '宝箱ボーナス！', {
            subtitle: `${actor.name}（持ち物満杯）`,
            accent: '#F59E0B',
            valueText: '+15',
            durationMs: 1200,
          });
          const updated = currentPlayers.map((p, idx) =>
            idx === actorIdx ? { ...p, coins: p.coins + 15 } : p,
          );
          setPlayers(updated);
          setStatusMessage(`${actor.name} の持ち物がいっぱいなので +15 コイン獲得！`);
          scheduleCpuFinish(() => advanceTurn(updated, actorIdx), 1050, actor.isCpu);
        }
        return;
      }

      if (tile.type === 'warp' && tile.warpToId !== undefined) {
        sound.playWarp();
        emitFx('warp', actorIdx, '鳥居ワープ！', {
          subtitle: `${actor.name} が一気に移動！`,
          accent: '#8B5CF6',
          valueText: 'WARP',
          durationMs: 1350,
        });
        const destId = tile.warpToId;
        const updated = currentPlayers.map((p, idx) =>
          idx === actorIdx ? { ...p, tileId: destId } : p,
        );
        setPlayers(updated);
        const warpMsg = `${actor.name} は不思議な鳥居で一気にワープ！`;
        setStatusMessage(warpMsg);
        pushOnlineSnapshot({
          players: updated,
          currentPlayerIndex: actorIdx,
          turnNumber,
          phase: 'moving',
          diceValues,
          diceBonus,
          statusMessage: warpMsg,
        });
        scheduleCpuFinish(() => advanceTurn(updated, actorIdx), 1150, actor.isCpu);
        return;
      }

      if (tile.type === 'shop') {
        sound.playShopBell();
        emitFx('shop', actorIdx, 'お祭り道具屋', {
          subtitle: actor.name,
          accent: '#F97316',
          durationMs: 1100,
        });
        if (actor.isCpu) {
          const decision = chooseCpuShopAction(actor, cpuDifficulty, winRule);
          if (decision.type === 'buy_star') {
            sound.playStarGet();
            const updated = currentPlayers.map((p, idx) =>
              idx === actorIdx
                ? { ...p, coins: p.coins - STAR_SHOP_PRICE, stars: p.stars + 1 }
                : p,
            );
            setPlayers(updated);
            if (checkStarTargetWin(updated)) return;
            setStatusMessage(`${actor.name} は道具屋で「お祭りスター (★+1)」に交換した！`);
            scheduleCpuFinish(() => advanceTurn(updated, actorIdx), 1000, actor.isCpu);
          } else if (decision.type === 'buy_item' && actor.items.length < 3) {
            const boughtItem = ITEMS[decision.itemId];
            sound.playCoin();
            const updated = currentPlayers.map((p, idx) =>
              idx === actorIdx
                ? {
                    ...p,
                    coins: p.coins - boughtItem.price,
                    items: [...p.items, decision.itemId],
                  }
                : p,
            );
            setPlayers(updated);
            setStatusMessage(`${actor.name} は道具屋で「${boughtItem.name}」を購入した！`);
            scheduleCpuFinish(() => advanceTurn(updated, actorIdx), 950, actor.isCpu);
          } else {
            setStatusMessage(`${actor.name} は道具屋をのぞいて通り過ぎた。`);
            scheduleCpuFinish(() => advanceTurn(currentPlayers, actorIdx), 900, actor.isCpu);
          }
        } else {
          setShopStarBought(false);
          setShopIsMandatory(Boolean(tile.mandatoryStop));
          setShopRemainingSteps(0);
          setPhase('shop');
          const shopMsg = `${actor.name} はお祭り道具屋に立ち寄った！`;
          setStatusMessage(shopMsg);
          pushOnlineSnapshot({
            players: currentPlayers,
            currentPlayerIndex: actorIdx,
            turnNumber,
            phase: 'shop',
            diceValues,
            diceBonus,
            statusMessage: shopMsg,
          });
        }
        return;
      }

      if (tile.type === 'event') {
        sound.playEventFlourish();
        const outcome = generateCourseEvent(course.id);
        emitFx('event', actorIdx, outcome.title, {
          subtitle: actor.name,
          accent: '#EC4899',
          durationMs: 1300,
        });
        if (actor.isCpu) {
          let updated = currentPlayers.map((p, idx) => {
            if (idx !== actorIdx) return p;
            const nextItems =
              outcome.grantItem && p.items.length < 3
                ? [...p.items, outcome.grantItem]
                : p.items;
            return {
              ...p,
              coins: Math.max(0, p.coins + outcome.coinDelta),
              stars: p.stars + outcome.starDelta,
              items: nextItems,
            };
          });
          let evMsg = `${actor.name}: ${outcome.title}`;
          if (outcome.specialEffect) {
            const sp = applySpecialEventEffect(updated, actorIdx, outcome.specialEffect);
            updated = sp.players;
            evMsg = sp.summaryText;
            if (outcome.specialEffect === 'oarfish_rescue' || outcome.specialEffect === 'whirlpool_swap') {
              sound.playWarp();
              pushOnlineSnapshot({
                players: updated,
                currentPlayerIndex: actorIdx,
                turnNumber,
                phase: 'moving',
                diceValues,
                diceBonus,
                statusMessage: evMsg,
              });
            }
          }
          setPlayers(updated);
          if (checkStarTargetWin(updated)) return;
          setStatusMessage(evMsg);
          if (outcome.moveDelta > 0) {
            scheduleCpuFinish(
              () => animateStepSequence(updated[actorIdx].tileId, outcome.moveDelta, updated, actorIdx),
              900,
              true,
            );
          } else {
            scheduleCpuFinish(() => advanceTurn(updated, actorIdx), 1150, actor.isCpu);
          }
        } else {
          setPendingEvent(outcome);
          setPhase('tile_event');
          setStatusMessage(`${actor.name}: ${outcome.title}`);
        }
        return;
      }

      if (tile.type === 'onsen' || tile.type === 'shrine' || tile.type === 'castle') {
        sound.playEventFlourish();
        const baseOutcome = generateLandmarkEvent(tile.type);
        const onsenBonus = tile.type === 'onsen' ? getCourseOnsenCoinBonus(course.id) : 0;
        const outcome =
          onsenBonus > 0
            ? {
                ...baseOutcome,
                coinDelta: baseOutcome.coinDelta + onsenBonus,
                description: `${baseOutcome.description}（雪見露天ボーナス +${onsenBonus}枚！）`,
              }
            : baseOutcome;
        const accentMap = {
          onsen: '#0891B2',
          shrine: '#B91C1C',
          castle: '#6D28D9',
        } as const;
        emitFx(tile.type, actorIdx, outcome.title, {
          subtitle: actor.name,
          accent: accentMap[tile.type],
          valueText: outcome.starDelta > 0 ? '★+1' : outcome.moveDelta > 0 ? `+${outcome.moveDelta}マス` : undefined,
          durationMs: 1450,
        });
        if (actor.isCpu) {
          const updated = currentPlayers.map((p, idx) => {
            if (idx !== actorIdx) return p;
            const nextItems =
              outcome.grantItem && p.items.length < 3
                ? [...p.items, outcome.grantItem]
                : p.items;
            return {
              ...p,
              coins: Math.max(0, p.coins + outcome.coinDelta),
              stars: p.stars + outcome.starDelta,
              items: nextItems,
            };
          });
          setPlayers(updated);
          if (checkStarTargetWin(updated)) return;
          setStatusMessage(`${actor.name}: ${outcome.title}`);
          if (outcome.moveDelta > 0) {
            scheduleCpuFinish(
              () => animateStepSequence(updated[actorIdx].tileId, outcome.moveDelta, updated, actorIdx),
              900,
              true,
            );
          } else {
            scheduleCpuFinish(() => advanceTurn(updated, actorIdx), 1200, actor.isCpu);
          }
        } else {
          setPendingEvent(outcome);
          setPhase('tile_event');
          setStatusMessage(`${actor.name}: ${outcome.title}`);
        }
        return;
      }

      if (tile.type === 'duel') {
        if (activeRoomIdRef.current && onlineRoomRef.current?.status === 'playing') {
          sound.playDuelStart();
          setStatusMessage(`${actor.name} が決闘マスに停止！全員参加ミニゲームで勝負！`);
          scheduleCpuFinish(() => launchBoardMiniGame(currentPlayers, actorIdx), 800, actor.isCpu);
          return;
        }
        sound.playDuelStart();
        emitFx('duel', actorIdx, 'タイマン決闘！', {
          subtitle: `${actor.name} が一騎打ちを宣言！`,
          accent: '#7C3AED',
          valueText: 'DUEL!',
          durationMs: 1200,
        });
        if (actor.isCpu) {
          const { opponentId, stake } = chooseCpuDuelSetup(actor, currentPlayers, cpuDifficulty);
          const opponent = currentPlayers.find((p) => p.id === opponentId);
          const duelMiniGame = pickRandomDuelMiniGame(lastMiniGameRef.current);
          lastMiniGameRef.current = duelMiniGame;
          const stakeText =
            stake === 'star_1' ? '★1' : stake === 'coins_30' ? '30コイン' : '20コイン';
          setStatusMessage(
            `${actor.name} が ${opponent?.name ?? 'ライバル'} に ${stakeText} 賭けのタイマン決闘を挑んだ！`,
          );
          const duelConfig: DuelConfig = {
            challengerId: actor.id,
            opponentId,
            stake,
            miniGameId: duelMiniGame,
          };
          scheduleCpuFinish(
            () => {
              setPhase('minigame_play');
              setActiveMiniGame({ id: duelMiniGame, isPractice: false, duelConfig });
            },
            950,
            true,
          );
        } else {
          setPhase('duel_select');
          setStatusMessage(`${actor.name} が決闘マスに停止！相手と賭け物を選ぼう！`);
        }
        return;
      }

      if (tile.type === 'minigame') {
        sound.playDuelStart();
        emitFx('minigame', actorIdx, 'ミニゲーム開戦！', {
          subtitle: `${actor.name} がトリガー！`,
          accent: '#2563EB',
          valueText: 'GO!',
          durationMs: 1000,
        });
        setStatusMessage(`${actor.name} がミニゲームマスに停止！全員で勝負！`);
        scheduleCpuFinish(() => launchBoardMiniGame(currentPlayers, actorIdx), 800, actor.isCpu);
        return;
      }

      scheduleCpuFinish(() => advanceTurn(currentPlayers, actorIdx), 700, actor.isCpu);
    },
    [
      advanceTurn,
      checkStarTargetWin,
      course,
      cpuDifficulty,
      diceBonus,
      diceValues,
      emitFx,
      finishMatchWithGoal,
      launchBoardMiniGame,
      pushOnlineSnapshot,
      scheduleCpuFinish,
      turnNumber,
      winRule,
    ],
  );

  const animateStepSequence = useCallback(
    (
      startTileId: number,
      steps: number,
      workingPlayers: PlayerState[],
      actorIdx: number,
      syncMeta?: { diceValues: number[]; diceBonus: number; statusMessage: string },
    ) => {
      const plan = planBoardSteps(course, startTileId, steps);
      const path = plan.visitedTileIds;

      const actorRef = workingPlayers[actorIdx];
      const stepMs = cpuDelay(260, actorRef.isCpu);

      // Push segment destination immediately so remote friends smoothly hop tile-by-tile
      if (path.length > 0 && activeRoomIdRef.current && onlineRoomRef.current?.status === 'playing') {
        const destPlayers = workingPlayers.map((p, idx) =>
          idx === actorIdx ? { ...p, tileId: plan.landedTileId } : p,
        );
        pushOnlineSnapshot({
          players: destPlayers,
          currentPlayerIndex: actorIdx,
          turnNumber,
          phase: 'moving',
          diceValues: syncMeta?.diceValues ?? diceValues,
          diceBonus: syncMeta?.diceBonus ?? diceBonus,
          statusMessage: syncMeta?.statusMessage ?? statusMessage,
        });
      }

      if (path.length === 0) {
        if (plan.awaitingBranch) {
          const actor = workingPlayers[actorIdx];
          if (actor.isCpu || actor.inkBlinded) {
            const forkTile = getTileById(course, plan.landedTileId);
            const chosen = actor.inkBlinded
              ? forkTile.nextIds[Math.floor(Math.random() * forkTile.nextIds.length)]
              : chooseCpuBranchTarget(course, forkTile.nextIds, cpuDifficulty);
            if (actor.inkBlinded) {
              emitFx('minus', actorIdx, 'タコ墨で自動選択！', {
                subtitle: `${actor.name} の進路がランダム決定！`,
                accent: '#0F172A',
                durationMs: 1200,
              });
            }
            const afterBranch = workingPlayers.map((p, idx) =>
              idx === actorIdx ? { ...p, tileId: chosen, inkBlinded: false } : p,
            );
            setPlayers(afterBranch);
            sound.playStep();
            scheduleTimer(
              () => animateStepSequence(chosen, plan.remainingSteps - 1, afterBranch, actorIdx),
              stepMs,
            );
          } else {
            setBranchInfo({
              forkTileId: plan.landedTileId,
              remainingSteps: plan.remainingSteps,
            });
            setPhase('branch_choice');
            pushOnlineSnapshot({
              players: workingPlayers,
              currentPlayerIndex: actorIdx,
              turnNumber,
              phase: 'branch_choice',
              diceValues: syncMeta?.diceValues ?? diceValues,
              diceBonus: syncMeta?.diceBonus ?? diceBonus,
              statusMessage: `${actor.name} が分岐ルートを選択中…`,
            });
          }
          return;
        }
        resolveLandedTile(plan.landedTileId, workingPlayers, actorIdx);
        return;
      }

      setPhase('moving');
      let latest = workingPlayers;
      path.forEach((tileId, stepIdx) => {
        scheduleTimer(() => {
          sound.playStep();
          latest = latest.map((p, idx) => (idx === actorIdx ? { ...p, tileId } : p));
          setPlayers(latest);

          if (stepIdx === path.length - 1) {
            if (plan.awaitingMandatoryShop) {
              const actor = latest[actorIdx];
              const remAfterShop = plan.remainingSteps;
              sound.playShopBell();
              emitFx('shop', actorIdx, '必ず停車！大売店', {
                subtitle:
                  remAfterShop > 0
                    ? `${actor.name} · 買い物後に残り${remAfterShop}マス`
                    : `${actor.name} がお買い物！`,
                accent: '#EA580C',
                valueText: 'SHOP!',
                durationMs: 1250,
              });
              if (actor.isCpu) {
                const decision = chooseCpuShopAction(actor, cpuDifficulty, winRule);
                let afterShop = latest;
                if (decision.type === 'buy_star') {
                  sound.playStarGet();
                  afterShop = latest.map((p, idx) =>
                    idx === actorIdx
                      ? { ...p, coins: p.coins - STAR_SHOP_PRICE, stars: p.stars + 1 }
                      : p,
                  );
                  setPlayers(afterShop);
                  if (checkStarTargetWin(afterShop)) return;
                  setStatusMessage(`${actor.name} は必ず停車の売店で「お祭りスター (★+1)」に交換した！`);
                } else if (decision.type === 'buy_item' && actor.items.length < 3) {
                  const boughtItem = ITEMS[decision.itemId];
                  sound.playCoin();
                  afterShop = latest.map((p, idx) =>
                    idx === actorIdx
                      ? {
                          ...p,
                          coins: p.coins - boughtItem.price,
                          items: [...p.items, decision.itemId],
                        }
                      : p,
                  );
                  setPlayers(afterShop);
                  setStatusMessage(`${actor.name} は必ず停車の売店で「${boughtItem.name}」を購入した！`);
                } else {
                  setStatusMessage(`${actor.name} は必ず停車の売店を通過した。`);
                }
                if (remAfterShop > 0) {
                  scheduleCpuFinish(
                    () => animateStepSequence(plan.landedTileId, remAfterShop, afterShop, actorIdx),
                    900,
                    true,
                  );
                } else {
                  scheduleCpuFinish(() => advanceTurn(afterShop, actorIdx), 900, true);
                }
              } else {
                const shopMsg =
                  remAfterShop > 0
                    ? `${actor.name} は必ず停車の売店に停止！（買い物後に残り ${remAfterShop} マス）`
                    : `${actor.name} は必ず停車の売店に立ち寄った！`;
                setShopStarBought(false);
                setShopIsMandatory(true);
                setShopRemainingSteps(remAfterShop);
                setPhase('shop');
                setStatusMessage(shopMsg);
                pushOnlineSnapshot({
                  players: latest,
                  currentPlayerIndex: actorIdx,
                  turnNumber,
                  phase: 'shop',
                  diceValues: syncMeta?.diceValues ?? diceValues,
                  diceBonus: syncMeta?.diceBonus ?? diceBonus,
                  statusMessage: shopMsg,
                });
              }
            } else if (plan.awaitingBranch) {
              const actor = latest[actorIdx];
              if (actor.isCpu || actor.inkBlinded) {
                const forkTile = getTileById(course, plan.landedTileId);
                const chosen = actor.inkBlinded
                  ? forkTile.nextIds[Math.floor(Math.random() * forkTile.nextIds.length)]
                  : chooseCpuBranchTarget(course, forkTile.nextIds, cpuDifficulty);
                if (actor.inkBlinded) {
                  emitFx('minus', actorIdx, 'タコ墨で自動選択！', {
                    subtitle: `${actor.name} の進路がランダム決定！`,
                    accent: '#0F172A',
                    durationMs: 1200,
                  });
                }
                scheduleTimer(() => {
                  sound.playStep();
                  const branched = latest.map((p, idx) =>
                    idx === actorIdx ? { ...p, tileId: chosen, inkBlinded: false } : p,
                  );
                  setPlayers(branched);
                  scheduleTimer(
                    () =>
                      animateStepSequence(chosen, plan.remainingSteps - 1, branched, actorIdx),
                    stepMs,
                  );
                }, cpuDelay(320, true));
              } else {
                setBranchInfo({
                  forkTileId: plan.landedTileId,
                  remainingSteps: plan.remainingSteps,
                });
                setPhase('branch_choice');
                pushOnlineSnapshot({
                  players: latest,
                  currentPlayerIndex: actorIdx,
                  turnNumber,
                  phase: 'branch_choice',
                  diceValues: syncMeta?.diceValues ?? diceValues,
                  diceBonus: syncMeta?.diceBonus ?? diceBonus,
                  statusMessage: `${actor.name} が分岐ルートを選択中…`,
                });
              }
            } else {
              scheduleTimer(() => resolveLandedTile(plan.landedTileId, latest, actorIdx), stepMs);
            }
          }
        }, (stepIdx + 1) * stepMs);
      });
    },
    [advanceTurn, checkStarTargetWin, course, cpuDelay, cpuDifficulty, diceBonus, diceValues, emitFx, pushOnlineSnapshot, resolveLandedTile, scheduleCpuFinish, scheduleTimer, statusMessage, turnNumber, winRule],
  );

  const handleRollDice = useCallback(() => {
    if (phase !== 'ready' || screenState !== 'playing') return;
    if (isOnlineMatch && !isMyOnlineTurn) return;
    const actor = players[currentPlayerIndex];
    const rollMs = cpuDelay(520, actor.isCpu);
    const tickMs = cpuDelay(85, actor.isCpu);
    localTurnKeyRef.current = `${turnNumber}-${currentPlayerIndex}`;
    const rollingMsg = `${actor.name} がサイコロを振っています…`;
    setPhase('rolling');
    setStatusMessage(rollingMsg);
    pushOnlineSnapshot({
      players,
      currentPlayerIndex,
      turnNumber,
      phase: 'rolling',
      diceValues,
      diceBonus,
      statusMessage: rollingMsg,
    });

    for (let i = 0; i < 5; i++) {
      scheduleTimer(() => {
        sound.playDiceTick();
        setDiceValues(
          actor.activeDoubleDice
            ? [Math.floor(Math.random() * 6) + 1, Math.floor(Math.random() * 6) + 1]
            : [Math.floor(Math.random() * 6) + 1],
        );
      }, i * tickMs);
    }

    scheduleTimer(() => {
      const rolled = rollDiceForPlayer(actor);
      const stageEffect = getCourseDiceEffect(course.id, rolled.dice, turnNumber);
      const finalBonusRaw = rolled.bonus + stageEffect.extraSteps;
      const finalBonus = Math.max(0, finalBonusRaw);
      const finalTotal = Math.max(1, rolled.total + stageEffect.extraSteps);
      setDiceValues(rolled.dice);
      setDiceBonus(finalBonus);
      const clearedPlayers = players.map((p, idx) =>
        idx === currentPlayerIndex
          ? {
              ...p,
              coins: p.coins + stageEffect.coinBonus,
              activeDoubleDice: false,
              activePowerBonus: 0,
            }
          : p,
      );
      setPlayers(clearedPlayers);
      const isHighRoll = rolled.dice.length > 1 ? finalTotal >= 10 : finalTotal >= 5;
      sound.playDiceResult(isHighRoll || Boolean(stageEffect.label));
      const subParts: string[] = [];
      if (rolled.bonus > 0) subParts.push(`アイテム+${rolled.bonus}`);
      if (stageEffect.label) subParts.push(stageEffect.label);
      emitFx(
        'roll_result',
        currentPlayerIndex,
        stageEffect.label ? stageEffect.label : isHighRoll ? '大当たり！' : `${actor.name} の出目`,
        {
          subtitle: subParts.length > 0 ? subParts.join(' · ') : undefined,
          accent: CHARACTERS[actor.characterId].color,
          valueText: `${finalTotal}`,
          durationMs: 1150,
        },
      );
      const rollMsg = stageEffect.label
        ? `${actor.name} の出目は ${finalTotal}！（${stageEffect.label}）`
        : `${actor.name} の出目は ${finalTotal}！`;
      setStatusMessage(rollMsg);
      animateStepSequence(actor.tileId, finalTotal, clearedPlayers, currentPlayerIndex, {
        diceValues: rolled.dice,
        diceBonus: finalBonus,
        statusMessage: rollMsg,
      });
    }, rollMs);
  }, [animateStepSequence, course.id, cpuDelay, currentPlayerIndex, diceBonus, diceValues, emitFx, isMyOnlineTurn, isOnlineMatch, phase, players, pushOnlineSnapshot, scheduleTimer, screenState, turnNumber]);

  // CPU Turn Auto-Trigger (uses pre-roll items according to cpuDifficulty; host drives online CPUs)
  useEffect(() => {
    if (screenState !== 'playing' || phase !== 'ready') return;
    if (isOnlineMatch && !isOnlineHost) return;
    const actor = players[currentPlayerIndex];
    if (!actor || !actor.isCpu) return;

    const turnKey = `${turnNumber}-${currentPlayerIndex}`;
    const id = scheduleTimer(() => {
      if (cpuItemUsedTurnRef.current !== turnKey) {
        cpuItemUsedTurnRef.current = turnKey;
        const chosenItem = chooseCpuPreRollItem(actor, players, cpuDifficulty);
        if (chosenItem) {
          handleUseItem(chosenItem);
          return;
        }
      }
      handleRollDice();
    }, cpuDelay(620, true));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cpuDelay, cpuDifficulty, cpuSpeed, currentPlayerIndex, handleRollDice, isOnlineHost, isOnlineMatch, phase, players, scheduleTimer, screenState, turnNumber]);

  const handleUseItem = (itemId: ItemId) => {
    if (phase !== 'ready') return;
    if (isOnlineMatch && !isMyOnlineTurn) return;
    const actor = players[currentPlayerIndex];
    const itemIdx = actor.items.indexOf(itemId);
    if (itemIdx === -1) return;

    sound.playSuccess();
    const remainingItems = actor.items.filter((_, idx) => idx !== itemIdx);

    if (itemId === 'warp_swap') {
      const others = players.filter((p) => p.id !== actor.id);
      const target = others.sort((a, b) => b.tileId - a.tileId)[0];
      if (target) {
        const myTile = actor.tileId;
        const theirTile = target.tileId;
        const updated = players.map((p) => {
          if (p.id === actor.id) return { ...p, tileId: theirTile, items: remainingItems };
          if (p.id === target.id) return { ...p, tileId: myTile };
          return p;
        });
        setPlayers(updated);
        sound.playWarp();
        emitFx('warp', currentPlayerIndex, '入れ替えの術！', {
          subtitle: `${actor.name} ⇄ ${target.name}`,
          accent: '#8B5CF6',
          valueText: 'SWAP!',
          durationMs: 1350,
        });
        const swapMsg = `${actor.name} は入れ替えの術で ${target.name} と場所を交代！`;
        setStatusMessage(swapMsg);
        pushOnlineSnapshot({
          players: updated,
          currentPlayerIndex,
          turnNumber,
          phase: 'ready',
          diceValues,
          diceBonus,
          statusMessage: swapMsg,
        });
        return;
      }
    }

    const updated = players.map((p, idx) => {
      if (idx !== currentPlayerIndex) return p;
      switch (itemId) {
        case 'double_dice':
          return { ...p, items: remainingItems, activeDoubleDice: true };
        case 'power_plus3':
          return { ...p, items: remainingItems, activePowerBonus: p.activePowerBonus + 3 };
        case 'golden_coin':
          return { ...p, items: remainingItems, coins: p.coins + 20 };
        case 'omamori':
          return { ...p, items: remainingItems, shielded: true };
        default:
          return { ...p, items: remainingItems };
      }
    });
    setPlayers(updated);
    sound.playItemUse();
    emitFx(itemId === 'golden_coin' ? 'plus' : 'item', currentPlayerIndex, `${ITEMS[itemId].name} 発動！`, {
      subtitle: actor.name,
      accent: '#F59E0B',
      valueText: itemId === 'golden_coin' ? '+20' : itemId === 'power_plus3' ? '+3' : undefined,
      durationMs: 1200,
    });
    const useMsg = `${actor.name} は「${ITEMS[itemId].name}」を使った！`;
    setStatusMessage(useMsg);
    pushOnlineSnapshot({
      players: updated,
      currentPlayerIndex,
      turnNumber,
      phase: 'ready',
      diceValues,
      diceBonus,
      statusMessage: useMsg,
    });
  };

  const handleBranchChoose = (nextTileId: number) => {
    if (!branchInfo) return;
    const rem = branchInfo.remainingSteps - 1;
    setBranchInfo(null);
    sound.playStep();
    const updated = players.map((p, idx) =>
      idx === currentPlayerIndex ? { ...p, tileId: nextTileId } : p,
    );
    setPlayers(updated);
    if (rem <= 0) {
      pushOnlineSnapshot({
        players: updated,
        currentPlayerIndex,
        turnNumber,
        phase: 'moving',
        diceValues,
        diceBonus,
        statusMessage: `${players[currentPlayerIndex].name} がルートを決定！`,
      });
    }
    scheduleTimer(() => {
      animateStepSequence(nextTileId, rem, updated, currentPlayerIndex);
    }, 260);
  };

  const handleEventConfirm = () => {
    if (!pendingEvent) return;
    const ev = pendingEvent;
    setPendingEvent(null);
    let updated = players.map((p, idx) => {
      if (idx !== currentPlayerIndex) return p;
      const nextItems =
        ev.grantItem && p.items.length < 3 ? [...p.items, ev.grantItem] : p.items;
      return {
        ...p,
        coins: Math.max(0, p.coins + ev.coinDelta),
        stars: p.stars + ev.starDelta,
        items: nextItems,
      };
    });

    if (ev.specialEffect) {
      const sp = applySpecialEventEffect(updated, currentPlayerIndex, ev.specialEffect);
      updated = sp.players;
      setStatusMessage(sp.summaryText);
      if (ev.specialEffect === 'oarfish_rescue' || ev.specialEffect === 'whirlpool_swap') {
        sound.playWarp();
        emitFx('warp', sp.affectedIndex, ev.title, {
          subtitle: sp.summaryText,
          accent: '#0891B2',
          valueText: 'MOVE!',
          durationMs: 1650,
        });
        pushOnlineSnapshot({
          players: updated,
          currentPlayerIndex,
          turnNumber,
          phase: 'moving',
          diceValues,
          diceBonus,
          statusMessage: sp.summaryText,
        });
      }
    }

    setPlayers(updated);

    if (checkStarTargetWin(updated)) return;

    if (ev.moveDelta > 0) {
      animateStepSequence(updated[currentPlayerIndex].tileId, ev.moveDelta, updated, currentPlayerIndex);
    } else {
      advanceTurn(updated, currentPlayerIndex);
    }
  };

  const handleShopBuy = (itemId: ItemId) => {
    const item = ITEMS[itemId];
    const actor = players[currentPlayerIndex];
    if (actor.coins < item.price || actor.items.length >= 3) return;
    sound.playCoin();
    const updated = players.map((p, idx) =>
      idx === currentPlayerIndex
        ? { ...p, coins: p.coins - item.price, items: [...p.items, itemId] }
        : p,
    );
    setPlayers(updated);
    setStatusMessage(`${actor.name} は「${item.name}」を購入した！`);
  };

  const handleShopBuyStar = () => {
    const actor = players[currentPlayerIndex];
    if (!canBuyShopStar(actor.coins, shopStarBought)) return;
    setShopStarBought(true);
    sound.playStarGet();
    const updated = players.map((p, idx) =>
      idx === currentPlayerIndex
        ? { ...p, coins: p.coins - STAR_SHOP_PRICE, stars: p.stars + 1 }
        : p,
    );
    setPlayers(updated);
    emitFx('goal', currentPlayerIndex, 'スター交換！', {
      subtitle: `${actor.name} が★+1 を獲得`,
      accent: '#EAB308',
      valueText: '★+1',
      durationMs: 1300,
    });
    if (checkStarTargetWin(updated)) return;
    setStatusMessage(`${actor.name} はお祭りスター (★+1) を手に入れた！（この店のスターは完売）`);
  };

  const handleShopClose = () => {
    const rem = shopRemainingSteps;
    setShopStarBought(false);
    setShopIsMandatory(false);
    setShopRemainingSteps(0);
    if (rem > 0) {
      const actor = players[currentPlayerIndex];
      const resumeMsg = `${actor.name} が残り ${rem} マスを進みます！`;
      setStatusMessage(resumeMsg);
      animateStepSequence(actor.tileId, rem, players, currentPlayerIndex, {
        diceValues,
        diceBonus,
        statusMessage: resumeMsg,
      });
    } else {
      advanceTurn(players, currentPlayerIndex);
    }
  };

  const handleCompleteBoardMiniGame = (results: MiniGameParticipantResult[]) => {
    setActiveMiniGame(null);
    const updated = players.map((p) => {
      const res = results.find((r) => r.playerId === p.id);
      if (!res) return p;
      return {
        ...p,
        coins: p.coins + res.coinsEarned,
        stars: p.stars + res.starEarned,
        minigameWins: p.minigameWins + (res.rank === 1 ? 1 : 0),
      };
    });

    setPlayers(updated);
    setStats((prev) => {
      const next = { ...prev, minigamesPlayed: prev.minigamesPlayed + 1 };
      saveStats(next);
      return next;
    });

    if (checkStarTargetWin(updated)) return;

    const winner = results.find((r) => r.rank === 1);
    const winnerName = updated.find((p) => p.id === winner?.playerId)?.name ?? '';
    setStatusMessage(`ミニゲーム決着！1位は ${winnerName} (+30コイン・★1)！`);
    advanceTurn(updated, currentPlayerIndex);
  };

  const handleStartDuel = (opponentId: number, stake: DuelStake) => {
    const challenger = players[currentPlayerIndex];
    const duelMiniGame = pickRandomDuelMiniGame(lastMiniGameRef.current);
    lastMiniGameRef.current = duelMiniGame;
    const duelConfig: DuelConfig = {
      challengerId: challenger.id,
      opponentId,
      stake,
      miniGameId: duelMiniGame,
    };
    sound.playDuelStart();
    setPhase('minigame_play');
    setActiveMiniGame({ id: duelMiniGame, isPractice: false, duelConfig });
  };

  const handleCompleteDuel = (winnerId: number | null) => {
    const duel = activeMiniGame?.duelConfig;
    setActiveMiniGame(null);
    if (!duel) {
      advanceTurn(players, currentPlayerIndex);
      return;
    }
    const { players: updated, summaryText } = resolveDuelOutcome(
      players,
      duel.challengerId,
      duel.opponentId,
      duel.stake,
      winnerId,
    );
    setPlayers(updated);
    setStats((prev) => {
      const next = { ...prev, minigamesPlayed: prev.minigamesPlayed + 1 };
      saveStats(next);
      return next;
    });

    const winnerIdx = winnerId !== null ? updated.findIndex((p) => p.id === winnerId) : currentPlayerIndex;
    emitFx(winnerId === null ? 'event' : 'duel', Math.max(0, winnerIdx), winnerId === null ? '決闘引き分け' : '決闘決着！', {
      subtitle: summaryText,
      accent: '#7C3AED',
      valueText: duel.stake === 'star_1' ? '★1' : duel.stake === 'coins_30' ? '30枚' : '20枚',
      durationMs: 1800,
    });
    setStatusMessage(summaryText);

    if (checkStarTargetWin(updated)) return;
    advanceTurn(updated, currentPlayerIndex);
  };

  // Keyboard shortcuts across screens
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (isInput) return;

      if (e.code === 'KeyM') {
        toggleMute();
        return;
      }

      if (e.code === 'KeyC' && screenState === 'playing' && !activeMiniGame && !showCatalog) {
        toggleCameraMode();
        return;
      }

      if (screenState === 'title' && !showCatalog && !activeMiniGame) {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          startNewGame();
        }
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (activeMiniGame || showCatalog) return;
        if (screenState === 'playing') {
          setScreenState('paused');
        } else if (screenState === 'paused') {
          setScreenState('playing');
        }
        return;
      }

      if (
        screenState === 'playing' &&
        phase === 'ready' &&
        !activeMiniGame &&
        !branchInfo &&
        !pendingEvent &&
        !showCatalog &&
        !players[currentPlayerIndex]?.isCpu &&
        (!isOnlineMatch || isMyOnlineTurn) &&
        e.code === 'Space'
      ) {
        e.preventDefault();
        handleRollDice();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeMiniGame,
    branchInfo,
    currentPlayerIndex,
    handleRollDice,
    isMyOnlineTurn,
    isOnlineMatch,
    pendingEvent,
    phase,
    players,
    screenState,
    showCatalog,
    startNewGame,
    toggleCameraMode,
    toggleMute,
  ]);

  const previewPlayers =
    screenState === 'title'
      ? createInitialPlayers(playerConfigs.slice(0, playerCount))
      : players;

  const isModalBlocking = Boolean(
    activeMiniGame ||
      showCatalog ||
      branchInfo ||
      pendingEvent ||
      phase === 'turn_order' ||
      phase === 'minigame_result' ||
      phase === 'shop' ||
      phase === 'duel_select' ||
      screenState === 'paused',
  );

  return (
    <ControlModeProvider
      value={{
        controlMode,
        isMobileMode: controlMode === 'mobile',
        setControlMode,
        toggleControlMode,
      }}
    >
      <div className="relative h-[100dvh] w-full overflow-hidden bg-[#87CEEB] text-[#0F172A] flex flex-col">
      {/* Persistent 3D Tabletop Resort World (never unmounted between Title -> Playing) */}
      <Sugoroku3DViewport
        course={course}
        players={previewPlayers}
        currentPlayerIndex={screenState === 'title' ? 0 : currentPlayerIndex}
        phase={phase}
        screenState={screenState}
        diceValues={diceValues}
        cameraMode={cameraMode}
        isModalBlocking={isModalBlocking}
        fxEvent={fxEvent}
        grandHappening={activeGrandHappening}
        onDiceClick={handleRollDice}
      />

      {/* Celebratory Banners & Victory Confetti */}
      <BoardBannerFX
        banner={screenState === 'playing' || screenState === 'gameover' ? activeBanner : null}
        showConfetti={screenState === 'gameover'}
      />

      {screenState === 'title' ? (
        <TitleScreen
          courseId={courseId}
          onSelectCourse={setCourseId}
          winRule={winRule}
          onSelectWinRule={setWinRule}
          cpuDifficulty={cpuDifficulty}
          onSelectCpuDifficulty={setCpuDifficulty}
          playerCount={playerCount}
          onChangePlayerCount={setPlayerCount}
          playerConfigs={playerConfigs}
          onUpdatePlayerConfig={(idx, patch) =>
            setPlayerConfigs((prev) =>
              prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
            )
          }
          onStartGame={() => startNewGame()}
          onOpenArcade={() => setShowCatalog(true)}
          onOpenOnline={() => setShowOnlineLobby(true)}
          muted={muted}
          onToggleMute={toggleMute}
          stats={stats}
        />
      ) : (
        <div className="relative z-10 flex-1 flex flex-col w-full h-full pointer-events-none">
          {/* Compact Top Utility Controls Strip */}
          <div className="flex items-center justify-between px-4 pt-3 md:px-6 shrink-0 pointer-events-auto">
            <div className="flex items-center gap-2 rounded-xl border border-[#0EA5E9]/25 bg-white/90 px-3 py-1.5 shadow-sm">
              <span className="font-display text-sm md:text-base font-black text-[#0F172A]">
                わくわくすごろくパーティー
              </span>
              {isOnlineMatch && activeRoomId ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#E0F2FE] px-1.5 py-0.5 text-[11px] font-black text-[#0284C7] font-num">
                  <Globe className="h-3 w-3" />
                  <span>{activeRoomId}</span>
                </span>
              ) : (
                <span className="hidden sm:inline text-xs font-bold text-[#0284C7]">
                  · 3Dテーブルトップ
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <ControlModeToggle compact />
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setShowCatalog(true);
                }}
                aria-label="ミニゲーム図鑑"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0EA5E9]/25 bg-white/95 px-3 py-2 text-xs font-black text-[#0F172A] shadow-sm hover:bg-white"
              >
                <Gamepad2 className="h-4 w-4 text-[#0284C7]" />
                <span className="hidden sm:inline whitespace-nowrap">図鑑</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  toggleMute();
                }}
                aria-label={muted ? 'ミュート解除 (M)' : 'ミュート (M)'}
                className="rounded-xl border border-[#0EA5E9]/25 bg-white/95 p-2 text-[#0F172A] shadow-sm hover:bg-white"
              >
                {muted ? <VolumeX className="h-4 w-4 text-[#EF4444]" /> : <Volume2 className="h-4 w-4 text-[#10B981]" />}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setScreenState('paused');
                }}
                aria-label="一時停止 (Esc)"
                className="rounded-xl border border-[#0EA5E9]/25 bg-white/95 p-2 text-[#0F172A] shadow-sm hover:bg-white"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>
          </div>

          <SugorokuBoard
            course={course}
            winRule={winRule}
            cpuDifficulty={cpuDifficulty}
            cpuSpeed={cpuSpeed}
            hideCpuSpeed={isOnlineMatch}
            isMyOnlineTurn={isMyOnlineTurn}
            players={players}
            currentPlayerIndex={currentPlayerIndex}
            turnNumber={turnNumber}
            phase={phase}
            diceValues={diceValues}
            diceBonus={diceBonus}
            statusMessage={statusMessage}
            cameraMode={cameraMode}
            onToggleCameraMode={toggleCameraMode}
            onChangeCpuSpeed={(spd) => {
              sound.playClick();
              setCpuSpeed(spd);
            }}
            onRollDice={handleRollDice}
            onUseItem={handleUseItem}
          />
        </div>
      )}

      {/* Branch Fork Modal */}
      {screenState === 'playing' && (!isOnlineMatch || isMyOnlineTurn) && phase === 'branch_choice' && branchInfo && (
        <BranchChoiceModal
          player={players[currentPlayerIndex]}
          remainingSteps={branchInfo.remainingSteps}
          forkTile={getTileById(course, branchInfo.forkTileId)}
          onChoose={handleBranchChoose}
        />
      )}

      {/* Shop Modal */}
      {screenState === 'playing' && (!isOnlineMatch || isMyOnlineTurn) && phase === 'shop' && (
        <ShopModal
          player={players[currentPlayerIndex]}
          starSoldOut={shopStarBought}
          isMandatoryStop={shopIsMandatory}
          remainingSteps={shopRemainingSteps}
          onBuy={handleShopBuy}
          onBuyStar={handleShopBuyStar}
          onClose={handleShopClose}
        />
      )}

      {/* Festival Event Modal */}
      {screenState === 'playing' && (!isOnlineMatch || isMyOnlineTurn) && phase === 'tile_event' && pendingEvent && (
        <TileEventModal
          player={players[currentPlayerIndex]}
          outcome={pendingEvent}
          onConfirm={handleEventConfirm}
        />
      )}

      {/* Head-to-Head Duel Setup Modal */}
      {screenState === 'playing' && (!isOnlineMatch || isMyOnlineTurn) && phase === 'duel_select' && (
        <DuelSetupModal
          challenger={players[currentPlayerIndex]}
          players={players}
          onStartDuel={handleStartDuel}
        />
      )}

      {/* Active Mini-Game Modal */}
      {activeMiniGame && (
        <MiniGameModal
          miniGameId={activeMiniGame.id}
          players={players}
          isPracticeMode={activeMiniGame.isPractice}
          forceSharedPractice={Boolean(activeMiniGame.sharedPractice)}
          cpuDifficulty={cpuDifficulty}
          duelConfig={activeMiniGame.duelConfig ?? null}
          onCompleteBoardMiniGame={handleCompleteBoardMiniGame}
          onCompleteDuel={(winnerId) => handleCompleteDuel(winnerId)}
          onClosePractice={() => setActiveMiniGame(null)}
        />
      )}

      {/* Opening Dice Turn Order Ceremony */}
      {screenState === 'playing' &&
        phase === 'turn_order' &&
        (!isOnlineMatch || (onlineRoom && myOnlineSeat && activeRoomId && firebaseUser)) && (
          <TurnOrderModal
            key={isOnlineMatch && onlineRoom ? onlineRoom.pendingRoundKey || 'online_order' : 'local_order'}
            players={isOnlineMatch && onlineRoom ? onlineRoom.players : players}
            isOnline={isOnlineMatch}
            roomId={activeRoomId}
            roundKey={isOnlineMatch && onlineRoom ? onlineRoom.pendingRoundKey || 'online_order' : 'local_order'}
            myPlayerId={myOnlineSeat?.id ?? null}
            myUid={firebaseUser?.uid ?? null}
            isHost={!isOnlineMatch || isOnlineHost}
            onComplete={(ordered) => handleCompleteTurnOrder(ordered)}
          />
        )}

      {/* Grand Happening Movie Cutscene Overlay */}
      {screenState === 'playing' && activeGrandHappening && (
        <GrandHappeningOverlay
          event={activeGrandHappening}
          players={players}
          canSkip={!isOnlineMatch || isOnlineHost}
          onComplete={handleCompleteGrandHappening}
        />
      )}

      {/* Synchronized Online Mini-Game */}
      {isOnlineMatch &&
        onlineRoom &&
        onlineRoom.phase === 'minigame_play' &&
        pendingMiniGame &&
        pendingRoundKey &&
        myOnlineSeat &&
        activeRoomId &&
        firebaseUser && (
          <OnlineMiniGameRunner
            roomId={activeRoomId}
            isOnlineHost={isOnlineHost}
            miniGameId={pendingMiniGame as MiniGameId}
            roundKey={pendingRoundKey}
            cpuDifficulty={onlineRoom.cpuDifficulty}
            myPlayer={myOnlineSeat}
            allPlayers={onlineRoom.players}
            members={onlineMembers}
            roundScores={onlineRoundScores}
            submitted={
              onlineSubmittedRoundKey === pendingRoundKey ||
              onlineRoundScores.some((s) => s.uid === firebaseUser.uid)
            }
            onMarkReady={() => {
              void markMemberRoundReady(activeRoomId, firebaseUser.uid, pendingRoundKey).catch(
                (err) => {
                  console.error('Mark ready error:', err);
                },
              );
            }}
            onAllScoresReady={(allScoresBySeatId) => {
              onlineAllScoresByRoundRef.current[pendingRoundKey] = allScoresBySeatId;
              setOnlineCpuReadyVersion((v) => v + 1);
            }}
            onSubmitScore={(score, allScoresBySeatId) => {
              if (allScoresBySeatId) {
                onlineAllScoresByRoundRef.current[pendingRoundKey] = allScoresBySeatId;
                setOnlineCpuReadyVersion((v) => v + 1);
              }
              setOnlineSubmittedRoundKey(pendingRoundKey);
              void submitMiniGameScore({
                roomId: activeRoomId,
                roundKey: pendingRoundKey,
                miniGameId: pendingMiniGame as MiniGameId,
                uid: firebaseUser.uid,
                seatIndex: myOnlineSeat.id,
                score,
              }).catch((err) => {
                console.error('Score submit error:', err);
              });
            }}
          />
        )}

      {/* Synchronized Online Mini-Game Final Ranking Modal */}
      {isOnlineMatch &&
        onlineRoom &&
        onlineRoom.phase === 'minigame_result' &&
        (onlineRoom.lastMiniGameResults?.length ?? 0) > 0 && (
          <OnlineMiniGameResultModal
            players={onlineRoom.players}
            results={onlineRoom.lastMiniGameResults ?? []}
            isHost={isOnlineHost}
            onContinue={handleContinueFromOnlineMiniGameResult}
          />
        )}

      {/* Online Lobby Modal */}
      {showOnlineLobby && (
        <OnlineLobbyModal
          user={firebaseUser}
          authReady={authReady}
          defaultCourseId={courseId}
          defaultWinRule={winRule}
          defaultCpuDifficulty={cpuDifficulty}
          activeRoom={onlineRoom}
          members={onlineMembers}
          onRoomJoined={(rid) => {
            setActiveRoomId(rid);
            resolvingOnlineRoundRef.current = '';
            setOnlineSubmittedRoundKey('');
          }}
          onLeaveRoom={() => {
            if (activeRoomId && firebaseUser) {
              void leaveOnlineRoom(activeRoomId, firebaseUser.uid).catch(() => {});
            }
            setActiveRoomId(null);
            setOnlineRoom(null);
            setOnlineMembers([]);
            setOnlineRoundScores([]);
          }}
          onClose={() => setShowOnlineLobby(false)}
        />
      )}

      {/* Mini-Game Catalog / Practice Modal */}
      {showCatalog && !activeMiniGame && (
        <MiniGameCatalogModal
          onSelectMiniGame={(id, shared) => {
            setShowCatalog(false);
            setActiveMiniGame({ id, isPractice: true, sharedPractice: Boolean(shared) });
          }}
          onClose={() => setShowCatalog(false)}
        />
      )}

      {/* Pause Modal */}
      {screenState === 'paused' && (
        <PauseModal
          cpuDifficulty={cpuDifficulty}
          onChangeCpuDifficulty={setCpuDifficulty}
          onResume={() => setScreenState('playing')}
          onRestart={() => startNewGame()}
          onOpenArcade={() => {
            setScreenState('playing');
            setShowCatalog(true);
          }}
          onBackToTitle={() => {
            clearScheduledTimers();
            setActiveRoomId(null);
            setOnlineRoom(null);
            setOnlineMembers([]);
            setOnlineRoundScores([]);
            setScreenState('title');
          }}
        />
      )}

      {/* Victory Modal */}
      {screenState === 'gameover' && finalRankings.length > 0 && (
        <VictoryModal
          rankings={finalRankings}
          winRule={winRule}
          onPlayAgain={() => {
            setActiveRoomId(null);
            setOnlineRoom(null);
            setOnlineMembers([]);
            setOnlineRoundScores([]);
            startNewGame();
          }}
          onBackToTitle={() => {
            clearScheduledTimers();
            setActiveRoomId(null);
            setOnlineRoom(null);
            setOnlineMembers([]);
            setOnlineRoundScores([]);
            setScreenState('title');
          }}
        />
      )}
      </div>
    </ControlModeProvider>
  );
}
