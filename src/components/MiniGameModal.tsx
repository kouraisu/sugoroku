import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, CheckCircle2, Eye, FastForward, Loader2, Play, Swords, Trophy, Users, X } from 'lucide-react';
import {
  CHARACTERS,
  CHARACTER_ORDER,
  CPU_DIFFICULTY_META,
  MINIGAME_CATALOG,
} from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import { getMobileControlsHint, useControlMode } from '../game/controlMode';
import { ControlModeToggle } from './ControlModeToggle';
import { createInitialPlayers, resolveMiniGameRewards, shuffleTurnOrder } from '../game/rules';
import { sound } from '../game/sound';
import {
  CpuDifficulty,
  DuelConfig,
  MiniGameId,
  MiniGameParticipantResult,
  PlayerState,
} from '../game/types';
import { MochiMashGame, TimeStopGame, DarumaDropGame } from './minigames/MochiAndTimingGames';
import {
  KobanCatchGame,
  QuickDrawGame,
  SushiMemoryGame,
  KanjiHuntGame,
} from './minigames/ActionAndPuzzleGames';
import {
  ChohanDiceGame,
  TaikoRhythmGame,
  BalloonPumpGame,
} from './minigames/RhythmAndDiceGames';
import {
  TorokkoLuckGame,
  BallDodgeGame,
  FestivalShootGame,
} from './minigames/NewVarietyGames';
import {
  RopeJumpGame,
  GoldfishScoopGame,
  WhackTanukiGame,
} from './minigames/ExtraFestivalGames';
import { MiniGameDisplayContext } from './minigames/MiniGame3DStage';
import {
  isSequentialIndividualGame,
  isSharedMultiplayerGame,
  isTeamMiniGame,
  SharedMiniGameProps,
} from './minigames/shared/sharedTypes';
import {
  SharedBallDodgeGame,
  SharedKobanCatchGame,
  SharedRopeJumpGame,
  SharedTorokkoLuckGame,
  SharedWhackTanukiGame,
} from './minigames/shared/SharedActionGames';
import {
  SharedChohanDiceGame,
  SharedDarumaDropGame,
  SharedKanjiHuntGame,
  SharedMochiMashGame,
  SharedQuickDrawGame,
  SharedSushiMemoryGame,
  SharedTaikoRhythmGame,
  SharedTimeStopGame,
} from './minigames/shared/SharedPartyGames';
import {
  BossCannonDodgeGame,
  BossDrumFreezeGame,
  BossSpotlightHuntGame,
  TeamCoinScrambleGame,
  TeamRelayMochiGame,
  TeamTugWarGame,
} from './minigames/shared/SharedTeamGames';

interface MiniGameModalProps {
  miniGameId: MiniGameId;
  players: PlayerState[];
  isPracticeMode: boolean;
  cpuDifficulty: CpuDifficulty;
  duelConfig?: DuelConfig | null;
  topBanner?: React.ReactNode;
  isOnlineMode?: boolean;
  onlineHumanPlayerId?: number | null;
  forceSharedPractice?: boolean;
  autoStart?: boolean;
  suppressLocalResults?: boolean;
  onCompleteBoardMiniGame: (results: MiniGameParticipantResult[]) => void;
  onCompleteDuel?: (winnerId: number | null, scores: Record<number, number>) => void;
  onClosePractice: () => void;
}

type WatchSpeed = 1 | 2 | 4;

export const MiniGameModal: React.FC<MiniGameModalProps> = ({
  miniGameId,
  players,
  isPracticeMode,
  cpuDifficulty,
  duelConfig = null,
  topBanner = null,
  isOnlineMode = false,
  onlineHumanPlayerId = null,
  forceSharedPractice = false,
  autoStart = false,
  suppressLocalResults = false,
  onCompleteBoardMiniGame,
  onCompleteDuel,
  onClosePractice,
}) => {
  const { isMobileMode } = useControlMode();
  const isDuelMode = Boolean(duelConfig && !isPracticeMode);
  const effectivePlayers = useMemo<PlayerState[]>(() => {
    if (!duelConfig) return players;
    const pair = [duelConfig.challengerId, duelConfig.opponentId]
      .map((id) => players.find((p) => p.id === id))
      .filter((p): p is PlayerState => Boolean(p));
    return pair.length === 2 ? pair : players.slice(0, 2);
  }, [duelConfig, players]);

  const meta = MINIGAME_CATALOG.find((m) => m.id === miniGameId) ?? MINIGAME_CATALOG[0];
  const isSharedAllPlayerGame =
    !isDuelMode && (miniGameId === 'balloon_pump' || isTeamMiniGame(miniGameId));

  const balloonParticipants = useMemo<PlayerState[]>(() => {
    if (!isPracticeMode) return effectivePlayers;
    return createInitialPlayers(
      CHARACTER_ORDER.map((cid, idx) => ({
        name: idx === 0 ? effectivePlayers[0]?.name || 'あなた' : CHARACTERS[cid].name,
        characterId: cid,
        isCpu: idx !== 0,
      })),
    );
  }, [isPracticeMode, effectivePlayers]);

  const cpuPlayers = useMemo(() => {
    if (isPracticeMode || isOnlineMode) return [];
    const list = effectivePlayers.filter((p) => p.isCpu);
    return !isDuelMode ? shuffleTurnOrder(list) : list;
  }, [isPracticeMode, isOnlineMode, isDuelMode, effectivePlayers]);
  const humanPlayers = useMemo(() => {
    if (isPracticeMode) return [effectivePlayers[0]];
    if (isOnlineMode && onlineHumanPlayerId !== null) {
      const me = effectivePlayers.find((p) => p.id === onlineHumanPlayerId);
      return me ? [me] : effectivePlayers.slice(0, 1);
    }
    const list = effectivePlayers.filter((p) => !p.isCpu);
    return !isDuelMode ? shuffleTurnOrder(list) : list;
  }, [isPracticeMode, isOnlineMode, isDuelMode, onlineHumanPlayerId, effectivePlayers]);

  const useSharedArenaMode =
    !isDuelMode &&
    isSharedMultiplayerGame(miniGameId) &&
    (miniGameId === 'balloon_pump' ||
      isTeamMiniGame(miniGameId) ||
      forceSharedPractice ||
      (!isPracticeMode &&
        (isOnlineMode ||
          (humanPlayers.length === 1 && cpuPlayers.length > 0) ||
          (humanPlayers.length === 0 && cpuPlayers.length > 1))));

  const isSequentialOnly = !isDuelMode && isSequentialIndividualGame(miniGameId);

  const isSimultaneousSoloMode =
    !isPracticeMode &&
    !isSequentialOnly &&
    !useSharedArenaMode &&
    !isSharedAllPlayerGame &&
    humanPlayers.length === 1 &&
    cpuPlayers.length > 0;
  const isSimultaneousAllCpuMode =
    !isPracticeMode &&
    !isSequentialOnly &&
    !useSharedArenaMode &&
    !isSharedAllPlayerGame &&
    humanPlayers.length === 0 &&
    cpuPlayers.length > 1;
  const isSimultaneousMode = isSimultaneousSoloMode || isSimultaneousAllCpuMode;

  const getInitialStep = (): 'intro' | 'ready_gate' | 'playing' | 'shared' | 'simultaneous' | 'cpu_watch' | 'results' => {
    if (!autoStart) return 'intro';
    if (useSharedArenaMode) return 'shared';
    if (isSimultaneousMode) return 'simultaneous';
    if (!isSharedAllPlayerGame && humanPlayers.length === 0 && cpuPlayers.length > 0) return 'cpu_watch';
    return 'playing';
  };

  const [step, setStep] = useState<
    'intro' | 'ready_gate' | 'playing' | 'shared' | 'simultaneous' | 'cpu_watch' | 'results'
  >(getInitialStep);
  const [checkedInIds, setCheckedInIds] = useState<number[]>([]);
  const [readyCountdown, setReadyCountdown] = useState<number | null>(null);
  const [humanIdx, setHumanIdx] = useState(0);
  const [cpuWatchIdx, setCpuWatchIdx] = useState(0);
  const [watchSpeed, setWatchSpeed] = useState<WatchSpeed>(1);
  const [cpuFinishedFlash, setCpuFinishedFlash] = useState<{ name: string; score: number } | null>(
    null,
  );
  const [practiceRunKey, setPracticeRunKey] = useState(0);
  const [scoresByPlayerId, setScoresByPlayerId] = useState<Record<number, number>>({});
  const [finalResults, setFinalResults] = useState<MiniGameParticipantResult[]>([]);

  const nextCpuTimerRef = useRef<number | null>(null);
  const watchSpeedRef = useRef<WatchSpeed>(1);
  watchSpeedRef.current = watchSpeed;
  const liveScoresRef = useRef<Record<number, number>>({});
  const finishAllScheduledRef = useRef(false);

  const gateRoster = useMemo(
    () => (useSharedArenaMode && isPracticeMode ? balloonParticipants : effectivePlayers),
    [useSharedArenaMode, isPracticeMode, balloonParticipants, effectivePlayers],
  );
  const gateHumanIds = useMemo(
    () => gateRoster.filter((p) => !p.isCpu).map((p) => p.id),
    [gateRoster],
  );
  const allGateHumansReady =
    gateHumanIds.length === 0 || gateHumanIds.every((id) => checkedInIds.includes(id));
  const allGateParticipantsReady =
    gateRoster.length > 0 && gateRoster.every((p) => checkedInIds.includes(p.id));

  // Auto check-in CPU participants briskly once all humans in the ready gate have checked in
  useEffect(() => {
    if (step !== 'ready_gate' || !allGateHumansReady || allGateParticipantsReady) return;
    const missingCpu = gateRoster.find((p) => p.isCpu && !checkedInIds.includes(p.id));
    if (!missingCpu) return;
    const t = window.setTimeout(() => {
      sound.playClick();
      setCheckedInIds((prev) => (prev.includes(missingCpu.id) ? prev : [...prev, missingCpu.id]));
    }, 200);
    return () => clearTimeout(t);
  }, [step, allGateHumansReady, allGateParticipantsReady, gateRoster, checkedInIds]);

  // Countdown 3-2-1-GO only AFTER every single participant has joined/checked in!
  useEffect(() => {
    if (step !== 'ready_gate' || !allGateParticipantsReady) return;
    setReadyCountdown(3);
    sound.playDiceTick();
    const t1 = window.setTimeout(() => {
      setReadyCountdown(2);
      sound.playDiceTick();
    }, 520);
    const t2 = window.setTimeout(() => {
      setReadyCountdown(1);
      sound.playDiceTick();
    }, 1040);
    const t3 = window.setTimeout(() => {
      setReadyCountdown(0);
      sound.playTurnStart();
    }, 1560);
    const t4 = window.setTimeout(() => {
      setReadyCountdown(null);
      if (useSharedArenaMode) {
        setStep('shared');
      } else {
        liveScoresRef.current = {};
        finishAllScheduledRef.current = false;
        setScoresByPlayerId({});
        setWatchSpeed(1);
        setStep('simultaneous');
      }
    }, 1980);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [step, allGateParticipantsReady, useSharedArenaMode]);

  useEffect(() => {
    return () => {
      if (nextCpuTimerRef.current !== null) clearTimeout(nextCpuTimerRef.current);
    };
  }, []);

  const currentHuman = humanPlayers[humanIdx] ?? effectivePlayers[0];
  const currentCpu = cpuPlayers[cpuWatchIdx] ?? null;

  const duelStakeLabel = duelConfig
    ? duelConfig.stake === 'star_1'
      ? 'スター ★1'
      : duelConfig.stake === 'coins_30'
        ? '30コイン'
        : '20コイン'
    : '';

  const finishAndShowResults = (allScores: Record<number, number>) => {
    const resolved = resolveMiniGameRewards(effectivePlayers, allScores);
    if (suppressLocalResults && !isPracticeMode && !isDuelMode) {
      onCompleteBoardMiniGame(resolved);
      return;
    }
    setScoresByPlayerId(allScores);
    setFinalResults(resolved);
    sound.playFanfare();
    setStep('results');
  };

  const handleHumanFinish = (score: number) => {
    const updatedScores = {
      ...scoresByPlayerId,
      [currentHuman.id]: score,
    };

    if (humanIdx + 1 < humanPlayers.length) {
      setScoresByPlayerId(updatedScores);
      setHumanIdx(humanIdx + 1);
      setStep('intro');
      return;
    }

    if (!isPracticeMode && cpuPlayers.length > 0) {
      setScoresByPlayerId(updatedScores);
      setCpuWatchIdx(0);
      setCpuFinishedFlash(null);
      setStep('cpu_watch');
      return;
    }

    if (!isPracticeMode) {
      finishAndShowResults(updatedScores);
      return;
    }

    setScoresByPlayerId(updatedScores);
    sound.playFanfare();
    setStep('results');
  };

  const handleCpuRealFinish = (score: number) => {
    if (!currentCpu || cpuFinishedFlash) return;
    const updatedScores = {
      ...scoresByPlayerId,
      [currentCpu.id]: score,
    };
    setScoresByPlayerId(updatedScores);
    setCpuFinishedFlash({ name: currentCpu.name, score });

    const delay = Math.max(220, Math.round(700 / watchSpeedRef.current));
    if (nextCpuTimerRef.current !== null) clearTimeout(nextCpuTimerRef.current);
    nextCpuTimerRef.current = window.setTimeout(() => {
      setCpuFinishedFlash(null);
      if (cpuWatchIdx + 1 < cpuPlayers.length) {
        setCpuWatchIdx((i) => i + 1);
      } else {
        finishAndShowResults(updatedScores);
      }
    }, delay);
  };

  const handleSimultaneousFinish = (actorId: number, score: number) => {
    if (liveScoresRef.current[actorId] !== undefined) return;
    const updatedScores = {
      ...liveScoresRef.current,
      [actorId]: score,
    };
    liveScoresRef.current = updatedScores;
    setScoresByPlayerId(updatedScores);

    const allDone = effectivePlayers.every((p) => updatedScores[p.id] !== undefined);
    if (allDone && !finishAllScheduledRef.current) {
      finishAllScheduledRef.current = true;
      if (nextCpuTimerRef.current !== null) clearTimeout(nextCpuTimerRef.current);
      nextCpuTimerRef.current = window.setTimeout(() => {
        finishAndShowResults(updatedScores);
      }, 650);
    }
  };

  const handleAllParticipantsFinish = (allScores: Record<number, number>) => {
    const activeRoster = isPracticeMode ? balloonParticipants : effectivePlayers;
    const resolved = resolveMiniGameRewards(activeRoster, allScores);
    if (suppressLocalResults && !isPracticeMode && !isDuelMode) {
      onCompleteBoardMiniGame(resolved);
      return;
    }
    setScoresByPlayerId(allScores);
    setFinalResults(resolved);
    sound.playFanfare();
    setStep('results');
  };

  const renderMiniGameForActor = (
    actor: PlayerState,
    key: string,
    isCpu: boolean,
    onDone: (score: number) => void,
  ) => {
    const rivalPlayers = effectivePlayers.filter((p) => p.id !== actor.id);
    const sharedProps = {
      player: actor,
      rivalPlayers,
      onFinish: onDone,
      isCpuControlled: isCpu,
      cpuDifficulty,
      timeScale: isCpu ? watchSpeed : (1 as WatchSpeed),
    };

    switch (miniGameId) {
      case 'mochi_mash':
        return <MochiMashGame key={key} {...sharedProps} />;
      case 'time_stop':
        return <TimeStopGame key={key} {...sharedProps} />;
      case 'koban_catch':
        return <KobanCatchGame key={key} {...sharedProps} />;
      case 'quick_draw':
        return <QuickDrawGame key={key} {...sharedProps} />;
      case 'sushi_memory':
        return <SushiMemoryGame key={key} {...sharedProps} />;
      case 'daruma_drop':
        return <DarumaDropGame key={key} {...sharedProps} />;
      case 'chohan_dice':
        return <ChohanDiceGame key={key} {...sharedProps} />;
      case 'kanji_hunt':
        return <KanjiHuntGame key={key} {...sharedProps} />;
      case 'taiko_rhythm':
        return <TaikoRhythmGame key={key} {...sharedProps} />;
      case 'torokko_luck':
        return <TorokkoLuckGame key={key} {...sharedProps} />;
      case 'ball_dodge':
        return <BallDodgeGame key={key} {...sharedProps} />;
      case 'festival_shoot':
        return <FestivalShootGame key={key} {...sharedProps} />;
      case 'rope_jump':
        return <RopeJumpGame key={key} {...sharedProps} />;
      case 'goldfish_scoop':
        return <GoldfishScoopGame key={key} {...sharedProps} />;
      case 'whack_tanuki':
        return <WhackTanukiGame key={key} {...sharedProps} />;
      case 'balloon_pump':
      default:
        return (
          <BalloonPumpGame
            key={`${miniGameId}-shared-${practiceRunKey}`}
            participants={balloonParticipants}
            cpuDifficulty={cpuDifficulty}
            onFinishAll={handleAllParticipantsFinish}
          />
        );
    }
  };

  const renderSharedArenaGame = () => {
    const sharedParticipants = isPracticeMode ? balloonParticipants : effectivePlayers;
    const sharedHumanId = isOnlineMode
      ? onlineHumanPlayerId
      : isPracticeMode
        ? balloonParticipants[0]?.id ?? null
        : humanPlayers.length === 1
          ? humanPlayers[0].id
          : null;
    const props: SharedMiniGameProps = {
      participants: sharedParticipants,
      humanPlayerId: sharedHumanId,
      cpuDifficulty,
      isOnlineMode,
      onFinishAll: handleAllParticipantsFinish,
    };
    switch (miniGameId) {
      case 'torokko_luck':
        return <SharedTorokkoLuckGame {...props} />;
      case 'whack_tanuki':
        return <SharedWhackTanukiGame {...props} />;
      case 'rope_jump':
        return <SharedRopeJumpGame {...props} />;
      case 'koban_catch':
        return <SharedKobanCatchGame {...props} />;
      case 'ball_dodge':
        return <SharedBallDodgeGame {...props} />;
      case 'mochi_mash':
        return <SharedMochiMashGame {...props} />;
      case 'taiko_rhythm':
        return <SharedTaikoRhythmGame {...props} />;
      case 'daruma_drop':
        return <SharedDarumaDropGame {...props} />;
      case 'quick_draw':
        return <SharedQuickDrawGame {...props} />;
      case 'time_stop':
        return <SharedTimeStopGame {...props} />;
      case 'chohan_dice':
        return <SharedChohanDiceGame {...props} />;
      case 'sushi_memory':
        return <SharedSushiMemoryGame {...props} />;
      case 'kanji_hunt':
        return <SharedKanjiHuntGame {...props} />;
      case 'team_tug_war':
        return <TeamTugWarGame {...props} />;
      case 'team_relay_mochi':
        return <TeamRelayMochiGame {...props} />;
      case 'team_coin_scramble':
        return <TeamCoinScrambleGame {...props} />;
      case 'boss_cannon_dodge':
        return <BossCannonDodgeGame {...props} />;
      case 'boss_spotlight_hunt':
        return <BossSpotlightHuntGame {...props} />;
      case 'boss_drum_freeze':
        return <BossDrumFreezeGame {...props} />;
      case 'balloon_pump':
      default:
        return (
          <BalloonPumpGame
            key={`${miniGameId}-shared-${practiceRunKey}`}
            participants={balloonParticipants}
            cpuDifficulty={cpuDifficulty}
            onFinishAll={handleAllParticipantsFinish}
          />
        );
    }
  };

  const resultRoster =
    (isSharedAllPlayerGame || useSharedArenaMode) && isPracticeMode
      ? balloonParticipants
      : effectivePlayers;
  const headerActor = step === 'cpu_watch' && currentCpu ? currentCpu : currentHuman;
  const humanDoneInSim =
    isSimultaneousSoloMode && scoresByPlayerId[currentHuman.id] !== undefined;
  const remainingCpuCount = cpuPlayers.filter((p) => scoresByPlayerId[p.id] === undefined).length;
  const isWideModal = step === 'simultaneous';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`ミニゲーム: ${meta.title}`}
      data-testid="minigame-modal"
      data-minigame-id={miniGameId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4"
    >
      <div
        className={`w-full ${
          isWideModal ? 'max-w-6xl p-2.5 sm:p-4' : 'max-w-3xl p-2.5 sm:p-4 md:p-5'
        } max-h-[96dvh] mobile-scroll rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] shadow-2xl transition-all`}
      >
        {/* Header */}
        <div className={`flex flex-wrap items-start justify-between gap-2 sm:gap-4 border-b border-[#1F2421]/10 ${isWideModal ? 'pb-2' : 'pb-3'}`}>
          <div className="min-w-0 flex-1 basis-48">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-bold text-[#1D4E89]">
              {isDuelMode && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#F5F3FF] border border-[#7C3AED]/30 px-1.5 py-0.5 text-[11px] font-black text-[#6D28D9]">
                  <Swords className="h-3 w-3" />
                  <span>タイマン決闘 · 賭け: {duelStakeLabel}</span>
                </span>
              )}
              <span>
                {isPracticeMode
                  ? 'フリープレイ'
                  : isDuelMode
                    ? '1対1真剣勝負'
                    : 'お祭りミニゲーム勝負'}{' '}
                · {meta.category} · {meta.durationLabel}
              </span>
              {!isPracticeMode && (
                <span className="rounded-md bg-[#E0F2FE] px-1.5 py-0.5 text-[11px] font-black text-[#0284C7]">
                  CPU: {CPU_DIFFICULTY_META[cpuDifficulty].label}
                </span>
              )}
            </div>
            <h2 className="mt-0.5 font-display text-lg sm:text-2xl font-black text-[#1F2421] leading-tight">
              {meta.title}
            </h2>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 shrink-0">
            <div className={step === 'playing' || step === 'shared' || step === 'simultaneous' || step === 'ready_gate' ? 'hidden sm:block' : 'block'}>
              <ControlModeToggle compact />
            </div>
            {!isSharedAllPlayerGame && step !== 'simultaneous' && headerActor && (
              <div
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1 ${
                  step === 'cpu_watch'
                    ? 'border-[#0EA5E9]/45 bg-[#F0F9FF]'
                    : 'border-[#1F2421]/15 bg-[#FBF7EE]'
                }`}
              >
                <img
                  src={CHARACTER_AVATARS[headerActor.characterId]}
                  alt={headerActor.name}
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 rounded-full object-cover border-2"
                  style={{ borderColor: CHARACTERS[headerActor.characterId].color }}
                />
                <div className="text-left leading-tight">
                  <div className="text-[10px] font-bold text-[#57605A]">
                    {step === 'cpu_watch' ? 'AI実プレイ観戦' : '操作キャラ'}
                  </div>
                  <div className="text-xs font-black text-[#1F2421]">{headerActor.name}</div>
                </div>
              </div>
            )}
            {isPracticeMode && (
              <button
                type="button"
                onClick={onClosePractice}
                aria-label="練習を終える"
                className="rounded-lg border border-[#1F2421]/15 bg-white p-2 text-[#1F2421] hover:bg-[#F2ECE0]"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>

        {topBanner && <div className="mt-3">{topBanner}</div>}

        {/* Intro Screen */}
        {step === 'intro' && (
          <div className="py-5 space-y-4 text-center">
            {isSharedAllPlayerGame || isSimultaneousMode ? (
              <div className="inline-flex items-center gap-2 rounded-xl border border-[#2E7D5B]/30 bg-[#E8F3EE] px-4 py-2 text-sm font-black text-[#1B5E42]">
                <Users className="h-4 w-4" />
                <span>
                  {isSharedAllPlayerGame
                    ? `全員同時参加バトル！（${balloonParticipants.length}人）`
                    : `全員同時バトル！時間短縮モード（${effectivePlayers.length}人）`}
                </span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-3 rounded-2xl border-2 border-[#D9381E]/30 bg-[#FEF2EE] px-4 py-2">
                <img
                  src={CHARACTER_AVATARS[currentHuman.characterId]}
                  alt={currentHuman.name}
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-full object-cover border-2"
                  style={{ borderColor: CHARACTERS[currentHuman.characterId].color }}
                />
                <div className="text-left">
                  <div className="text-[11px] font-bold text-[#B82810]">3Dキャラで挑戦！</div>
                  <div className="text-sm font-black text-[#1F2421]">
                    {currentHuman.name}（{CHARACTERS[currentHuman.characterId].name}）の出番！
                  </div>
                </div>
              </div>
            )}
            <p className="mx-auto max-w-md text-sm md:text-base leading-relaxed text-[#1F2421]">
              {meta.subtitle}
            </p>
            <div className="text-xs font-bold text-[#57605A]">
              操作方法: {isMobileMode ? getMobileControlsHint(meta.controlsHint) : meta.controlsHint}
            </div>

            {!isPracticeMode && (
              <div className={`text-xs font-bold ${isDuelMode ? 'text-[#6D28D9]' : 'text-[#8A5B06]'}`}>
                {isDuelMode
                  ? `勝者が相手から「${duelStakeLabel}」を直接奪取！（引き分けは返還）`
                  : '1位: +30コイン＆★1 · 2位: +15コイン · 3位: +5コイン'}
              </div>
            )}

            <button
              type="button"
              data-testid="minigame-start-btn"
              onClick={() => {
                sound.playClick();
                if (useSharedArenaMode || isSimultaneousMode) {
                  // Enter 全員参加 check-in gate so the game only moves AFTER everyone has joined!
                  setReadyCountdown(null);
                  const initialChecked =
                    gateHumanIds.length === 1 ? [gateHumanIds[0]] : [];
                  setCheckedInIds(initialChecked);
                  setStep('ready_gate');
                } else if (
                  !isSharedAllPlayerGame &&
                  humanPlayers.length === 0 &&
                  cpuPlayers.length > 0
                ) {
                  setCpuWatchIdx(0);
                  setCpuFinishedFlash(null);
                  setStep('cpu_watch');
                } else {
                  setStep('playing');
                }
              }}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D9381E] px-8 py-3.5 font-display text-base font-black text-white shadow-sm hover:bg-[#C02E16]"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>
                {isSimultaneousAllCpuMode ||
                (!isSharedAllPlayerGame && humanPlayers.length === 0)
                  ? '全員のAI実プレイを観戦！'
                  : useSharedArenaMode
                    ? '全員参加でバトル開始！'
                    : isSimultaneousSoloMode
                      ? '全員同時にチャレンジ開始！'
                      : 'チャレンジ開始！'}
              </span>
            </button>
          </div>
        )}

        {/* Local 全員参加 Check-In Gate & 3-2-1-GO Countdown */}
        {step === 'ready_gate' && (
          <div className="py-4 sm:py-5 space-y-4 text-center" data-testid="minigame-ready-gate">
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#0EA5E9]/35 bg-[#F0F9FF] px-3.5 py-1.5 text-xs sm:text-sm font-black text-[#0369A1]">
              <Users className="h-4 w-4" />
              <span>
                {allGateParticipantsReady
                  ? '全員参加完了！まもなくスタート！'
                  : `全員参加を確認中…（${checkedInIds.length}/${gateRoster.length}人 OK）`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 max-w-xl mx-auto">
              {gateRoster.map((p) => {
                const isReady = checkedInIds.includes(p.id);
                const char = CHARACTERS[p.characterId];
                const canClickReady = !p.isCpu && !isReady;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canClickReady}
                    onClick={() => {
                      if (!canClickReady) return;
                      sound.playClick();
                      setCheckedInIds((prev) => (prev.includes(p.id) ? prev : [...prev, p.id]));
                    }}
                    className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 p-2.5 sm:p-3 transition-all ${
                      isReady
                        ? 'border-[#10B981] bg-[#ECFDF5] shadow-sm'
                        : canClickReady
                          ? 'border-[#D9381E] bg-[#FEF2EE] hover:bg-[#FEE2E2] animate-pulse cursor-pointer'
                          : 'border-[#E2E8F0] bg-white opacity-80'
                    }`}
                  >
                    <img
                      src={CHARACTER_AVATARS[p.characterId]}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 sm:h-12 sm:w-12 rounded-full object-cover border-2"
                      style={{ borderColor: char.color }}
                    />
                    <div className="text-xs font-black text-[#0F172A] truncate max-w-full">
                      {p.name}
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 text-[11px] font-black ${
                        isReady
                          ? 'text-[#059669]'
                          : canClickReady
                            ? 'text-[#D9381E]'
                            : 'text-[#64748B]'
                      }`}
                    >
                      {isReady ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>参加OK！</span>
                        </>
                      ) : canClickReady ? (
                        <span>タップで参加！</span>
                      ) : (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                          <span>参加中…</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {readyCountdown !== null && (
              <div
                data-testid="minigame-ready-countdown"
                className="mx-auto max-w-xs rounded-2xl border-2 border-[#D9381E] bg-[#FEF2EE] py-2.5"
              >
                <div className="font-display text-4xl font-black text-[#D9381E]">
                  {readyCountdown === 0 ? 'スタート！' : readyCountdown}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Shared-Arena All-Participant Gameplay */}
        {step === 'shared' && (
          <div className="pt-3 pb-1" data-testid="shared-arena-minigame">
            {renderSharedArenaGame()}
          </div>
        )}

        {/* Active Human Gameplay */}
        {step === 'playing' && (
          <div className="pt-4 pb-2">
            {renderMiniGameForActor(
              currentHuman,
              `${miniGameId}-human-${currentHuman.id}-${humanIdx}-${practiceRunKey}`,
              false,
              handleHumanFinish,
            )}
          </div>
        )}

        {/* Simultaneous Split-View Mode (Solo 1 Human + CPUs, OR All-CPU watch!) */}
        {step === 'simultaneous' && (
          <div className="pt-2.5 pb-0.5 space-y-2" data-testid="simultaneous-minigame-grid">
            {/* Compact Live Scoreboard + Speed Control */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2E7D5B]/30 bg-[#E8F3EE]/70 px-3 py-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {effectivePlayers.map((p) => {
                  const rec = scoresByPlayerId[p.id];
                  const char = CHARACTERS[p.characterId];
                  return (
                    <div
                      key={p.id}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                        rec !== undefined
                          ? 'border-[#2E7D5B]/40 bg-white text-[#1B5E42]'
                          : !p.isCpu
                            ? 'border-[#D9381E]/45 bg-[#FEF2EE] text-[#B82810]'
                            : 'border-[#0EA5E9]/35 bg-[#F0F9FF] text-[#0369A1]'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: char.color }}
                      />
                      <span>{p.name}</span>
                      <span className="font-num font-black">
                        {rec !== undefined ? `${rec}${meta.scoreUnit}` : 'プレイ中'}
                      </span>
                    </div>
                  );
                })}
              </div>

              {!isOnlineMode && (isSimultaneousAllCpuMode || (humanDoneInSim && remainingCpuCount > 0)) && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0369A1]">
                    <FastForward className="h-3.5 w-3.5" />
                    <span>CPU速度</span>
                  </span>
                  <div className="flex items-center gap-0.5 rounded-lg border border-[#0EA5E9]/35 bg-white p-0.5">
                    {([1, 2, 4] as const).map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        data-testid={`cpu-speed-${spd}`}
                        onClick={() => {
                          sound.playClick();
                          setWatchSpeed(spd);
                        }}
                        className={`rounded-md px-2 py-0.5 text-xs font-black transition-colors cursor-pointer ${
                          watchSpeed === spd
                            ? 'bg-[#0284C7] text-white shadow-sm'
                            : 'text-[#0284C7] hover:bg-[#E0F2FE]'
                        }`}
                      >
                        {spd}×
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {isSimultaneousSoloMode ? (
              <div
                className={`grid gap-2.5 items-start ${
                  cpuPlayers.length === 1
                    ? 'grid-cols-1 lg:grid-cols-2'
                    : 'grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px]'
                }`}
              >
                {/* Human's full playable stage */}
                <div className="rounded-2xl border-2 border-[#D9381E]/40 bg-white p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#1F2421]/10">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={CHARACTER_AVATARS[currentHuman.characterId]}
                        alt={currentHuman.name}
                        referrerPolicy="no-referrer"
                        className="h-7 w-7 rounded-full border-2 object-cover shrink-0"
                        style={{ borderColor: CHARACTERS[currentHuman.characterId].color }}
                      />
                      <span className="text-xs sm:text-sm font-black text-[#1F2421] truncate">
                        {currentHuman.name === 'あなた' ? 'あなた' : `あなた · ${currentHuman.name}`}
                      </span>
                    </div>
                    <span className="text-[11px] font-black text-[#D9381E] shrink-0">
                      {scoresByPlayerId[currentHuman.id] !== undefined
                        ? `完了 ${scoresByPlayerId[currentHuman.id]}${meta.scoreUnit}`
                        : '操作中'}
                    </span>
                  </div>

                  {scoresByPlayerId[currentHuman.id] !== undefined ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border-2 border-[#D99B26] bg-[#FEF6E4] py-14 text-center space-y-1.5">
                      <div className="text-xs font-black text-[#8A5B06]">フィニッシュ！</div>
                      <div className="font-num text-5xl font-black text-[#D9381E]">
                        {scoresByPlayerId[currentHuman.id]}
                        <span className="ml-1 text-lg text-[#57605A]">{meta.scoreUnit}</span>
                      </div>
                      {remainingCpuCount > 0 && (
                        <div className="pt-2 text-xs font-bold text-[#0369A1]">
                          残りCPU {remainingCpuCount}人の決着を待機中…（右上で加速できます）
                        </div>
                      )}
                    </div>
                  ) : (
                    <MiniGameDisplayContext.Provider value={{ compact: false, muteSfx: false }}>
                      {renderMiniGameForActor(
                        currentHuman,
                        `${miniGameId}-sim-human-${currentHuman.id}`,
                        false,
                        (sc) => handleSimultaneousFinish(currentHuman.id, sc),
                      )}
                    </MiniGameDisplayContext.Provider>
                  )}
                </div>

                {/* Live compact CPU opponents column */}
                <div
                  className={
                    cpuPlayers.length === 1
                      ? 'space-y-2'
                      : 'grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2'
                  }
                >
                  {cpuPlayers.map((cpu) => {
                    const rec = scoresByPlayerId[cpu.id];
                    const isCompactCpu = cpuPlayers.length > 1;
                    return (
                      <div
                        key={cpu.id}
                        data-testid={`sim-cpu-card-${cpu.id}`}
                        className={`rounded-xl border-2 px-2 py-1.5 space-y-1 ${
                          rec !== undefined
                            ? 'border-[#2E7D5B]/45 bg-[#E8F3EE]/60'
                            : 'border-[#0EA5E9]/40 bg-[#F0F9FF]/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <img
                              src={CHARACTER_AVATARS[cpu.characterId]}
                              alt={cpu.name}
                              referrerPolicy="no-referrer"
                              className="h-5 w-5 rounded-full border object-cover shrink-0"
                              style={{ borderColor: CHARACTERS[cpu.characterId].color }}
                            />
                            <span className="text-xs font-black text-[#0F172A] truncate">
                              {cpu.name}
                            </span>
                          </div>
                          <span
                            className={`text-[10px] font-black shrink-0 ${
                              rec !== undefined ? 'text-[#1B5E42]' : 'text-[#0284C7]'
                            }`}
                          >
                            {rec !== undefined ? `${rec}${meta.scoreUnit}` : 'AI同時中'}
                          </span>
                        </div>

                        {rec !== undefined ? (
                          <div className="flex flex-col items-center justify-center rounded-lg border border-[#D99B26]/50 bg-[#FEF6E4] py-4 text-center">
                            <div className="text-[10px] font-black text-[#8A5B06]">フィニッシュ</div>
                            <div className="font-num text-xl font-black text-[#D9381E]">
                              {rec}
                              <span className="ml-0.5 text-xs text-[#57605A]">
                                {meta.scoreUnit}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <MiniGameDisplayContext.Provider
                            value={{ compact: isCompactCpu, muteSfx: true }}
                          >
                            <div
                              className={
                                isCompactCpu
                                  ? 'text-[10px] leading-tight [&>div]:space-y-1 [&_p]:hidden [&_button]:hidden [&_span]:text-[10px] [&_.truncate]:max-w-[140px]'
                                  : ''
                              }
                            >
                              {renderMiniGameForActor(
                                cpu,
                                `${miniGameId}-sim-cpu-${cpu.id}`,
                                true,
                                (sc) => handleSimultaneousFinish(cpu.id, sc),
                              )}
                            </div>
                          </MiniGameDisplayContext.Provider>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* All-CPU Watch: clean 2x2 simultaneous grid */
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {cpuPlayers.map((cpu, idx) => {
                  const rec = scoresByPlayerId[cpu.id];
                  return (
                    <div
                      key={cpu.id}
                      data-testid={`sim-cpu-card-${cpu.id}`}
                      className={`rounded-xl border-2 p-2.5 space-y-1.5 ${
                        rec !== undefined
                          ? 'border-[#2E7D5B]/45 bg-[#E8F3EE]/60'
                          : 'border-[#0EA5E9]/40 bg-[#F0F9FF]/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={CHARACTER_AVATARS[cpu.characterId]}
                            alt={cpu.name}
                            referrerPolicy="no-referrer"
                            className="h-6 w-6 rounded-full border object-cover shrink-0"
                            style={{ borderColor: CHARACTERS[cpu.characterId].color }}
                          />
                          <span className="text-xs font-black text-[#0F172A] truncate">
                            {cpu.name}
                          </span>
                        </div>
                        <span className="text-[11px] font-black text-[#0284C7] shrink-0">
                          {rec !== undefined ? `完了 ${rec}${meta.scoreUnit}` : 'AI実プレイ中'}
                        </span>
                      </div>

                      {rec !== undefined ? (
                        <div className="flex flex-col items-center justify-center rounded-lg border border-[#D99B26]/50 bg-[#FEF6E4] py-8 text-center">
                          <div className="text-xs font-black text-[#8A5B06]">フィニッシュ</div>
                          <div className="font-num text-3xl font-black text-[#D9381E]">
                            {rec}
                            <span className="ml-1 text-sm text-[#57605A]">{meta.scoreUnit}</span>
                          </div>
                        </div>
                      ) : (
                        <MiniGameDisplayContext.Provider
                          value={{ compact: true, muteSfx: idx !== 0 }}
                        >
                          <div className="text-[10px] [&_button]:hidden">
                            {renderMiniGameForActor(
                              cpu,
                              `${miniGameId}-sim-allcpu-${cpu.id}`,
                              true,
                              (sc) => handleSimultaneousFinish(cpu.id, sc),
                            )}
                          </div>
                        </MiniGameDisplayContext.Provider>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Live Real AI Gameplay (same exact 3D mini-game, NO skip, 1x/2x/4x fast-forward!) */}
        {step === 'cpu_watch' && currentCpu && (
          <div className="pt-3 pb-2 space-y-2.5" data-testid="cpu-real-watch">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0EA5E9]/35 bg-[#F0F9FF] px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <Eye className="h-4 w-4 text-[#0284C7] shrink-0" />
                <span className="text-xs sm:text-sm font-black text-[#0F172A] truncate">
                  {currentCpu.name} の実プレイ観戦中 ({cpuWatchIdx + 1}/{cpuPlayers.length})
                </span>
              </div>

              {!isOnlineMode && (
              <div className="flex items-center gap-2 shrink-0">
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-bold text-[#0369A1]">
                  <FastForward className="h-3.5 w-3.5" />
                  <span>速度</span>
                </span>
                <div className="flex items-center gap-1 rounded-lg border border-[#0EA5E9]/30 bg-white p-0.5">
                  {([1, 2, 4] as const).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      data-testid={`cpu-speed-${spd}`}
                      onClick={() => {
                        sound.playClick();
                        setWatchSpeed(spd);
                      }}
                      className={`rounded-md px-2 py-1 text-xs font-black transition-colors cursor-pointer ${
                        watchSpeed === spd
                          ? 'bg-[#0284C7] text-white shadow-sm'
                          : 'text-[#0284C7] hover:bg-[#E0F2FE]'
                      }`}
                    >
                      {spd}×
                    </button>
                  ))}
                </div>
              </div>
              )}
            </div>

            {/* Recorded Scores Strip (compare live against human & finished CPUs) */}
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold">
              {effectivePlayers.map((p) => {
                const recorded = scoresByPlayerId[p.id];
                const isCurrent = p.id === currentCpu.id;
                const metaChar = CHARACTERS[p.characterId];
                return (
                  <div
                    key={p.id}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 ${
                      isCurrent
                        ? 'border-[#D99B26] bg-[#FEF6E4] text-[#0F172A]'
                        : recorded !== undefined
                          ? 'border-[#2E7D5B]/35 bg-[#E8F3EE] text-[#1B5E42]'
                          : 'border-[#1F2421]/12 bg-white text-[#64748B]'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: metaChar.color }}
                    />
                    <span>{p.name}</span>
                    <span className="font-num font-black">
                      {recorded !== undefined
                        ? `${recorded}${meta.scoreUnit}`
                        : isCurrent
                          ? '挑戦中'
                          : '待機'}
                    </span>
                  </div>
                );
              })}
            </div>

            {cpuFinishedFlash ? (
              <div className="flex flex-col items-center justify-center py-12 rounded-2xl border-2 border-[#D99B26] bg-[#FEF6E4] text-center space-y-1">
                <div className="text-xs font-black text-[#8A5B06]">フィニッシュ！</div>
                <div className="font-display text-2xl font-black text-[#1F2421]">
                  {cpuFinishedFlash.name}
                </div>
                <div className="font-num text-4xl font-black text-[#D9381E]">
                  {cpuFinishedFlash.score}
                  <span className="ml-1 text-base text-[#57605A]">{meta.scoreUnit}</span>
                </div>
              </div>
            ) : (
              renderMiniGameForActor(
                currentCpu,
                `${miniGameId}-cpu-${currentCpu.id}-${cpuWatchIdx}`,
                true,
                handleCpuRealFinish,
              )
            )}
          </div>
        )}

        {/* Results Screen */}
        {step === 'results' && (
          <div className="py-4 space-y-4">
            {isPracticeMode ? (
              <div className="text-center space-y-4 py-2">
                <div className="inline-flex items-center gap-2 text-sm font-bold text-[#B46218]">
                  <Award className="h-5 w-5" />
                  <span>フリープレイ結果</span>
                </div>
                <div className="font-num text-5xl font-black text-[#1F2421]">
                  {scoresByPlayerId[currentHuman.id] ?? 0}
                  <span className="ml-1 text-lg text-[#57605A]">{meta.scoreUnit}</span>
                </div>

                {isSharedAllPlayerGame && finalResults.length > 0 && (
                  <div className="mx-auto max-w-md space-y-1.5 text-left">
                    {finalResults.map((res) => {
                      const p = resultRoster.find((pl) => pl.id === res.playerId);
                      if (!p) return null;
                      const char = CHARACTERS[p.characterId];
                      return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                            res.rank === 1
                              ? 'border-[#D99B26] bg-[#FEF6E4]'
                              : 'border-[#1F2421]/12 bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="font-num text-sm font-black w-7">{res.rank}位</span>
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: char.color }}
                            />
                            <span className="text-sm font-bold text-[#1F2421]">{p.name}</span>
                          </div>
                          <span className="font-num text-sm font-black text-[#1F2421]">
                            {res.score} {meta.scoreUnit}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setScoresByPlayerId({});
                      setFinalResults([]);
                      setPracticeRunKey((k) => k + 1);
                      setStep('playing');
                    }}
                    className="rounded-xl bg-[#D9381E] px-6 py-3 font-display text-sm font-black text-white hover:bg-[#C02E16]"
                  >
                    もう一度挑戦
                  </button>
                  <button
                    type="button"
                    onClick={onClosePractice}
                    className="rounded-xl border border-[#1F2421]/20 bg-white px-6 py-3 text-sm font-bold text-[#1F2421] hover:bg-[#F7F1E3]"
                  >
                    図鑑に戻る
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-center gap-2 text-sm font-black text-[#B46218]">
                  {isDuelMode ? <Swords className="h-5 w-5 text-[#6D28D9]" /> : <Trophy className="h-5 w-5" />}
                  <span>{isDuelMode ? 'タイマン決闘 結果発表！' : '結果発表！'}</span>
                </div>
                <div className="space-y-2">
                  {finalResults.map((res) => {
                    const p = resultRoster.find((pl) => pl.id === res.playerId)!;
                    const char = CHARACTERS[p.characterId];
                    const isDuelTie =
                      isDuelMode &&
                      finalResults.length === 2 &&
                      finalResults[0].score === finalResults[1].score;
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between rounded-xl border px-4 py-2.5 ${
                          isDuelTie
                            ? 'border-[#CBD5E1] bg-[#F8FAFC]'
                            : res.rank === 1
                              ? 'border-[#D99B26] bg-[#FEF6E4]'
                              : 'border-[#1F2421]/12 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-num text-base font-black w-10">
                            {isDuelTie ? '引分' : `${res.rank}位`}
                          </span>
                          <img
                            src={CHARACTER_AVATARS[p.characterId]}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 rounded-full object-cover border-2"
                            style={{ borderColor: char.color }}
                          />
                          <div>
                            <div className="text-sm font-bold text-[#1F2421]">{p.name}</div>
                            <div className="text-xs text-[#57605A] font-num">
                              記録: {res.score} {meta.scoreUnit}
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-num text-sm font-black">
                          {isDuelMode ? (
                            isDuelTie ? (
                              <span className="text-[#64748B]">返還</span>
                            ) : res.rank === 1 ? (
                              <span className="text-[#6D28D9]">{duelStakeLabel} 奪取!</span>
                            ) : (
                              <span className="text-[#C93B2B]">-{duelStakeLabel}</span>
                            )
                          ) : (
                            <>
                              <span className="text-[#2E7D5B]">+{res.coinsEarned}枚</span>
                              {res.starEarned > 0 && (
                                <span className="ml-2 text-[#B46218]">★+{res.starEarned}</span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  data-testid="minigame-return-btn"
                  onClick={() => {
                    if (isDuelMode && onCompleteDuel) {
                      const isTie =
                        finalResults.length === 2 &&
                        finalResults[0].score === finalResults[1].score;
                      onCompleteDuel(isTie ? null : (finalResults[0]?.playerId ?? null), scoresByPlayerId);
                    } else {
                      onCompleteBoardMiniGame(finalResults);
                    }
                  }}
                  className="w-full rounded-xl bg-[#1F2421] py-3.5 font-display text-base font-black text-white hover:bg-[#343B37]"
                >
                  すごろく盤面へ戻る
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
