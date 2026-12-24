import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Loader2, Radio, Shuffle } from 'lucide-react';
import { CHARACTERS, CPU_DIFFICULTY_META, MINIGAME_CATALOG } from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import { shuffleTurnOrder } from '../game/rules';
import { sound } from '../game/sound';
import { CpuDifficulty, MiniGameId } from '../game/types';
import {
  LiveMiniGameStateData,
  MiniGameScoreData,
  OnlineSeatPlayer,
  publishLiveMiniGameState,
} from '../firebase/onlineRoom';
import { TimeStopGame, DarumaDropGame, MochiMashGame } from './minigames/MochiAndTimingGames';
import {
  KobanCatchGame,
  QuickDrawGame,
  SushiMemoryGame,
  KanjiHuntGame,
} from './minigames/ActionAndPuzzleGames';
import { ChohanDiceGame, TaikoRhythmGame } from './minigames/RhythmAndDiceGames';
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
import { createSeededRng, hashRoundKeyToSeed } from './minigames/shared/LiveSyncContext';

interface OnlineSequentialMiniGameProps {
  roomId: string;
  roundKey: string;
  miniGameId: MiniGameId;
  myPlayer: OnlineSeatPlayer;
  allPlayers: OnlineSeatPlayer[];
  cpuDifficulty: CpuDifficulty;
  isOnlineHost: boolean;
  liveStates: LiveMiniGameStateData[];
  roundScores: MiniGameScoreData[];
  topBanner?: React.ReactNode;
  onSubmitMyScore: (score: number) => void;
  onAllScoresReady: (scoresBySeatId: Record<number, number>) => void;
}

export const OnlineSequentialMiniGame: React.FC<OnlineSequentialMiniGameProps> = ({
  roomId,
  roundKey,
  miniGameId,
  myPlayer,
  allPlayers,
  cpuDifficulty,
  isOnlineHost,
  liveStates,
  roundScores,
  topBanner,
  onSubmitMyScore,
  onAllScoresReady,
}) => {
  const meta = MINIGAME_CATALOG.find((m) => m.id === miniGameId) ?? MINIGAME_CATALOG[0];

  // Deterministic randomized turn order shared identically across every online client
  const orderedPlayers = useMemo(
    () =>
      shuffleTurnOrder(
        allPlayers,
        createSeededRng(hashRoundKeyToSeed(roundKey) + 777),
      ),
    [allPlayers, roundKey],
  );

  const [turnIdx, setTurnIdx] = useState(0);
  const [scoresBySeatId, setScoresBySeatId] = useState<Record<number, number>>({});
  const [flashResult, setFlashResult] = useState<{
    name: string;
    score: number;
    isCpu: boolean;
  } | null>(null);
  const [guestCpuWaitingFallback, setGuestCpuWaitingFallback] = useState<number | null>(null);

  const seqRef = useRef(0);
  const advanceTimerRef = useRef<number | null>(null);
  const guestFallbackTimerRef = useRef<number | null>(null);
  const turnFinalizedRef = useRef<Record<number, boolean>>({});
  const hostCpuScoreByTurnRef = useRef<Record<number, number>>({});
  const mySubmittedRef = useRef(false);
  const allReadySentRef = useRef(false);

  const scoresRef = useRef<Record<number, number>>({});
  scoresRef.current = scoresBySeatId;

  const onSubmitMyScoreRef = useRef(onSubmitMyScore);
  onSubmitMyScoreRef.current = onSubmitMyScore;
  const onAllScoresReadyRef = useRef(onAllScoresReady);
  onAllScoresReadyRef.current = onAllScoresReady;

  // Reset when round changes
  useEffect(() => {
    setTurnIdx(0);
    setScoresBySeatId({});
    setFlashResult(null);
    setGuestCpuWaitingFallback(null);
    seqRef.current = 0;
    turnFinalizedRef.current = {};
    hostCpuScoreByTurnRef.current = {};
    mySubmittedRef.current = false;
    allReadySentRef.current = false;
    if (advanceTimerRef.current !== null) clearTimeout(advanceTimerRef.current);
    if (guestFallbackTimerRef.current !== null) clearTimeout(guestFallbackTimerRef.current);
  }, [roundKey]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) clearTimeout(advanceTimerRef.current);
      if (guestFallbackTimerRef.current !== null) clearTimeout(guestFallbackTimerRef.current);
    };
  }, []);

  const allDone = turnIdx >= orderedPlayers.length;
  const activeSeat = allDone ? null : orderedPlayers[turnIdx];
  const isMyTurn = Boolean(activeSeat && !activeSeat.isCpu && activeSeat.ownerUid === myPlayer.ownerUid);
  const isCpuTurn = Boolean(activeSeat && (activeSeat.isCpu || !activeSeat.ownerUid));
  const isRemoteFriendTurn = Boolean(activeSeat && !isMyTurn && !isCpuTurn);

  const hostPlayer = useMemo(
    () => allPlayers.find((p) => !p.isCpu && p.ownerUid && (isOnlineHost ? p.ownerUid === myPlayer.ownerUid : p.ownerUid !== myPlayer.ownerUid)),
    [allPlayers, isOnlineHost, myPlayer.ownerUid],
  );

  // Record host's authoritative cpu_done broadcasts immediately so guests can adopt them
  useEffect(() => {
    for (const s of liveStates) {
      if (s.roundKey !== roundKey) continue;
      if (s.action === 'cpu_done' && s.flag >= 1 && s.flag <= orderedPlayers.length) {
        const idx = s.flag - 1;
        const expectedSeat = orderedPlayers[idx];
        if (expectedSeat && expectedSeat.isCpu && Math.round(s.x) === expectedSeat.id) {
          hostCpuScoreByTurnRef.current[idx] = Math.max(0, Math.round(s.score));
        }
      }
    }
  }, [liveStates, orderedPlayers, roundKey]);

  const sendLiveEvent = useCallback(
    (action: string, score: number, flag: number, x: number) => {
      if (!roomId || !myPlayer.ownerUid || !roundKey) return;
      seqRef.current += 1;
      void publishLiveMiniGameState({
        roomId,
        uid: myPlayer.ownerUid,
        seatIndex: myPlayer.id,
        roundKey,
        seq: seqRef.current,
        score: Math.max(0, Math.min(2000, Math.round(score))),
        x: Math.round(x),
        z: 0,
        flag: Math.max(0, Math.min(20, Math.round(flag))),
        action,
      }).catch(() => {});
    },
    [roomId, myPlayer.id, myPlayer.ownerUid, roundKey],
  );

  const commitTurnAndAdvance = useCallback(
    (idx: number, seat: OnlineSeatPlayer, score: number) => {
      if (turnFinalizedRef.current[idx]) return;
      turnFinalizedRef.current[idx] = true;
      setGuestCpuWaitingFallback(null);
      if (guestFallbackTimerRef.current !== null) {
        clearTimeout(guestFallbackTimerRef.current);
        guestFallbackTimerRef.current = null;
      }

      const clampedScore = Math.max(0, Math.round(score));
      const nextScores = { ...scoresRef.current, [seat.id]: clampedScore };
      scoresRef.current = nextScores;
      setScoresBySeatId(nextScores);
      setFlashResult({ name: seat.name, score: clampedScore, isCpu: seat.isCpu });
      sound.playSuccess();

      if (advanceTimerRef.current !== null) clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = window.setTimeout(() => {
        setFlashResult(null);
        setTurnIdx((cur) => (cur === idx ? idx + 1 : cur));
      }, 1350);
    },
    [],
  );

  // When all turns finish, report final authoritative map (including visible CPU scores!)
  useEffect(() => {
    if (!allDone || allReadySentRef.current) return;
    allReadySentRef.current = true;
    onAllScoresReadyRef.current(scoresRef.current);
  }, [allDone]);

  // Listen for remote friend finishing their turn via live turn_done OR official roundScores fallback
  useEffect(() => {
    if (!activeSeat || !isRemoteFriendTurn || turnFinalizedRef.current[turnIdx]) return;

    const liveDone = liveStates.find(
      (s) =>
        s.roundKey === roundKey &&
        s.uid === activeSeat.ownerUid &&
        s.action === 'turn_done' &&
        s.flag === turnIdx + 1,
    );
    if (liveDone) {
      commitTurnAndAdvance(turnIdx, activeSeat, liveDone.score);
      return;
    }

    const scoreDoc = roundScores.find(
      (s) => s.roundKey === roundKey && s.uid === activeSeat.ownerUid,
    );
    if (scoreDoc) {
      commitTurnAndAdvance(turnIdx, activeSeat, scoreDoc.score);
    }
  }, [
    activeSeat,
    isRemoteFriendTurn,
    liveStates,
    roundScores,
    roundKey,
    turnIdx,
    commitTurnAndAdvance,
  ]);

  // On guest: if local CPU run already finished and host's cpu_done arrives, adopt immediately!
  useEffect(() => {
    if (!activeSeat || !isCpuTurn || isOnlineHost || turnFinalizedRef.current[turnIdx]) return;
    if (guestCpuWaitingFallback === null) return;
    const hostScore = hostCpuScoreByTurnRef.current[turnIdx];
    if (hostScore !== undefined) {
      commitTurnAndAdvance(turnIdx, activeSeat, hostScore);
    }
  }, [
    activeSeat,
    isCpuTurn,
    isOnlineHost,
    liveStates,
    guestCpuWaitingFallback,
    turnIdx,
    commitTurnAndAdvance,
  ]);

  const handleMyTurnFinish = useCallback(
    (score: number) => {
      if (!activeSeat || !isMyTurn || turnFinalizedRef.current[turnIdx]) return;
      const clamped = Math.max(0, Math.round(score));
      if (!mySubmittedRef.current) {
        mySubmittedRef.current = true;
        onSubmitMyScoreRef.current(clamped);
      }
      sendLiveEvent('turn_done', clamped, turnIdx + 1, activeSeat.id);
      commitTurnAndAdvance(turnIdx, activeSeat, clamped);
    },
    [activeSeat, isMyTurn, turnIdx, sendLiveEvent, commitTurnAndAdvance],
  );

  const handleCpuTurnFinish = useCallback(
    (localScore: number) => {
      if (!activeSeat || !isCpuTurn || turnFinalizedRef.current[turnIdx]) return;
      const clamped = Math.max(0, Math.round(localScore));

      if (isOnlineHost) {
        // Broadcast authoritative CPU score via host's live doc (never touches host's own score doc!)
        sendLiveEvent('cpu_done', clamped, turnIdx + 1, activeSeat.id);
        commitTurnAndAdvance(turnIdx, activeSeat, clamped);
        return;
      }

      // Guest: prefer host's authoritative score if already arrived
      const hostScore = hostCpuScoreByTurnRef.current[turnIdx];
      if (hostScore !== undefined) {
        commitTurnAndAdvance(turnIdx, activeSeat, hostScore);
        return;
      }

      // Wait briefly (4s max) for host broadcast so guests never stall if overwritten/laggy
      setGuestCpuWaitingFallback(clamped);
      if (guestFallbackTimerRef.current !== null) clearTimeout(guestFallbackTimerRef.current);
      guestFallbackTimerRef.current = window.setTimeout(() => {
        if (turnFinalizedRef.current[turnIdx]) return;
        const latestHostScore = hostCpuScoreByTurnRef.current[turnIdx];
        commitTurnAndAdvance(turnIdx, activeSeat, latestHostScore ?? clamped);
      }, 4000);
    },
    [activeSeat, isCpuTurn, isOnlineHost, turnIdx, sendLiveEvent, commitTurnAndAdvance],
  );

  const renderGameComponent = (
    actor: OnlineSeatPlayer,
    isCpu: boolean,
    onDone: (score: number) => void,
  ) => {
    const rivalPlayers = orderedPlayers.filter((p) => p.id !== actor.id);
    const sharedProps = {
      player: actor,
      rivalPlayers,
      onFinish: onDone,
      isCpuControlled: isCpu,
      cpuDifficulty,
      timeScale: 1 as const,
    };
    const key = `${roundKey}-seq-${miniGameId}-${turnIdx}-${actor.id}`;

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
      default:
        return <WhackTanukiGame key={key} {...sharedProps} />;
    }
  };

  const remoteLive =
    activeSeat && isRemoteFriendTurn
      ? liveStates.find((s) => s.roundKey === roundKey && s.uid === activeSeat.ownerUid)
      : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`オンライン順番ミニゲーム: ${meta.title}`}
      data-testid="online-sequential-minigame"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4"
    >
      <div className="w-full max-w-3xl max-h-[96dvh] mobile-scroll rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-3 sm:p-5 shadow-2xl space-y-3">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2421]/10 pb-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#0284C7]">
              <span className="inline-flex items-center gap-1 rounded-md bg-[#E0F2FE] px-1.5 py-0.5 text-[11px] font-black text-[#0369A1]">
                <Shuffle className="h-3 w-3" />
                <span>順番ランダム · オンライン共有</span>
              </span>
              <span className="rounded-md bg-[#F1F5F9] px-1.5 py-0.5 text-[11px] font-black text-[#334155]">
                CPU: {CPU_DIFFICULTY_META[cpuDifficulty].label}
              </span>
            </div>
            <h2 className="mt-0.5 font-display text-lg sm:text-2xl font-black text-[#1F2421] leading-tight">
              {meta.title}
            </h2>
          </div>

          {activeSeat && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 ${
                isMyTurn
                  ? 'border-[#D9381E]/50 bg-[#FEF2EE]'
                  : isCpuTurn
                    ? 'border-[#0EA5E9]/45 bg-[#F0F9FF]'
                    : 'border-[#7C3AED]/40 bg-[#F5F3FF]'
              }`}
            >
              <img
                src={CHARACTER_AVATARS[activeSeat.characterId]}
                alt={activeSeat.name}
                referrerPolicy="no-referrer"
                className="h-7 w-7 rounded-full object-cover border-2"
                style={{ borderColor: CHARACTERS[activeSeat.characterId].color }}
              />
              <div className="text-left leading-tight">
                <div className="text-[10px] font-black text-[#475569]">
                  {isMyTurn ? 'あなたの番' : isCpuTurn ? 'CPU実プレイ観戦' : '友達のプレイ待ち'}
                  {' '}({Math.min(turnIdx + 1, orderedPlayers.length)}/{orderedPlayers.length})
                </div>
                <div className="text-xs font-black text-[#0F172A]">{activeSeat.name}</div>
              </div>
            </div>
          )}
        </div>

        {topBanner && <div>{topBanner}</div>}

        {/* Shared Turn Order & Live Score Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {orderedPlayers.map((p, idx) => {
            const score = scoresBySeatId[p.id];
            const isCurrent = !allDone && idx === turnIdx;
            const char = CHARACTERS[p.characterId];
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-1.5 rounded-xl border-2 px-2.5 py-1.5 ${
                  score !== undefined
                    ? 'border-[#10B981]/50 bg-[#ECFDF5]'
                    : isCurrent
                      ? 'border-[#D99B26] bg-[#FEF6E4] shadow-sm'
                      : 'border-[#E2E8F0] bg-white'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-num text-[11px] font-black text-[#64748B] shrink-0">
                    {idx + 1}.
                  </span>
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: char.color }}
                  />
                  <span className="truncate text-xs font-black text-[#0F172A]">{p.name}</span>
                </div>
                <span
                  className={`font-num text-xs font-black shrink-0 ${
                    score !== undefined
                      ? 'text-[#059669]'
                      : isCurrent
                        ? 'text-[#B46218]'
                        : 'text-[#64748B]'
                  }`}
                >
                  {score !== undefined
                    ? `${score}${meta.scoreUnit}`
                    : isCurrent
                      ? p.isCpu
                        ? '観戦中'
                        : p.ownerUid === myPlayer.ownerUid
                          ? '操作中'
                          : '挑戦中'
                      : '待機'}
                </span>
              </div>
            );
          })}
        </div>

        {/* Main Active Stage */}
        {flashResult ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-[#D99B26] bg-[#FEF6E4] py-14 text-center space-y-1.5">
            <div className="text-xs font-black text-[#8A5B06]">
              {flashResult.isCpu ? 'CPUフィニッシュ！' : 'フィニッシュ！'}
            </div>
            <div className="font-display text-2xl font-black text-[#1F2421]">
              {flashResult.name}
            </div>
            <div className="font-num text-5xl font-black text-[#D9381E]">
              {flashResult.score}
              <span className="ml-1 text-lg text-[#57605A]">{meta.scoreUnit}</span>
            </div>
          </div>
        ) : allDone ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-[#0EA5E9] bg-[#F0F9FF] py-12 text-center space-y-3">
            <Loader2 className="h-7 w-7 animate-spin text-[#0284C7]" />
            <div className="font-display text-lg font-black text-[#0F172A]">
              全員のプレイ完了！順位を集計しています…
            </div>
            <div className="text-xs font-bold text-[#475569]">
              ホストと全員のスコアが揃うと結果発表が表示されます
            </div>
          </div>
        ) : activeSeat && isMyTurn ? (
          <div className="space-y-2">
            <div className="rounded-lg bg-[#FEF2EE] border border-[#D9381E]/30 px-3 py-1.5 text-center text-xs font-black text-[#B82810]">
              あなたの出番です！全力でチャレンジしよう！
            </div>
            {renderGameComponent(activeSeat, false, handleMyTurnFinish)}
          </div>
        ) : activeSeat && isCpuTurn ? (
          <div className="space-y-2">
            <div className="flex items-center justify-center gap-1.5 rounded-lg bg-[#F0F9FF] border border-[#0EA5E9]/35 px-3 py-1.5 text-xs font-black text-[#0369A1]">
              <Eye className="h-4 w-4 shrink-0" />
              <span>
                {activeSeat.name}（CPU）の実プレイを全員で観戦中！
                {guestCpuWaitingFallback !== null ? '（スコア同期中…）' : ''}
              </span>
            </div>
            {guestCpuWaitingFallback !== null ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-[#0EA5E9]/40 bg-[#F0F9FF] py-12 text-center space-y-2">
                <Loader2 className="h-6 w-6 animate-spin text-[#0284C7]" />
                <div className="text-sm font-black text-[#0F172A]">
                  {hostPlayer?.name ?? 'ホスト'} のCPU結果と同期しています…
                </div>
              </div>
            ) : (
              renderGameComponent(activeSeat, true, handleCpuTurnFinish)
            )}
          </div>
        ) : activeSeat && isRemoteFriendTurn ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-[#7C3AED]/40 bg-[#F5F3FF] py-14 px-4 text-center space-y-3">
            <img
              src={CHARACTER_AVATARS[activeSeat.characterId]}
              alt={activeSeat.name}
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-full object-cover border-4 shadow-md"
              style={{ borderColor: CHARACTERS[activeSeat.characterId].color }}
            />
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-[#7C3AED]/30 px-3 py-1 text-xs font-black text-[#6D28D9]">
              <Radio className="h-3.5 w-3.5 animate-pulse text-[#DC2626]" />
              <span>友達がチャレンジ中</span>
            </div>
            <div className="font-display text-2xl font-black text-[#1F2421]">
              {activeSeat.name} の順番です
            </div>
            <div className="text-xs sm:text-sm font-bold text-[#475569]">
              {remoteLive && remoteLive.score > 0
                ? `現在のスコア: ${remoteLive.score}${meta.scoreUnit}`
                : 'プレイ完了後にスコアが画面に表示され、次の順番へ進みます…'}
            </div>
            <Loader2 className="h-5 w-5 animate-spin text-[#7C3AED]" />
          </div>
        ) : null}
      </div>
    </div>
  );
};
