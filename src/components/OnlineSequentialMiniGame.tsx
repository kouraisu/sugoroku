import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Loader2, Radio, Shuffle, Sparkles } from 'lucide-react';
import { CHARACTERS, MINIGAME_CATALOG } from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import { shuffleTurnOrder, simulateCpuMiniGameScore } from '../game/rules';
import { sound } from '../game/sound';
import { CpuDifficulty, MiniGameId } from '../game/types';
import {
  LiveMiniGameStateData,
  MiniGameScoreData,
  OnlineSeatPlayer,
  publishLiveMiniGameState,
} from '../firebase/onlineRoom';
import { createSeededRng, hashRoundKeyToSeed } from './minigames/shared/LiveSyncContext';
import { MochiMashGame, TimeStopGame, DarumaDropGame } from './minigames/MochiAndTimingGames';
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

interface OnlineSequentialMiniGameProps {
  roomId: string;
  roundKey: string;
  miniGameId: MiniGameId;
  myPlayer: OnlineSeatPlayer;
  allPlayers: OnlineSeatPlayer[];
  isOnlineHost: boolean;
  cpuDifficulty: CpuDifficulty;
  liveStates: LiveMiniGameStateData[];
  roundScores: MiniGameScoreData[];
  onSubmitMyScore: (score: number) => void;
  onAllScoresReady: (scoresBySeatId: Record<number, number>) => void;
}

export const OnlineSequentialMiniGame: React.FC<OnlineSequentialMiniGameProps> = ({
  roomId,
  roundKey,
  miniGameId,
  myPlayer,
  allPlayers,
  isOnlineHost,
  cpuDifficulty,
  liveStates,
  roundScores,
  onSubmitMyScore,
  onAllScoresReady,
}) => {
  const meta = MINIGAME_CATALOG.find((m) => m.id === miniGameId) ?? MINIGAME_CATALOG[0];
  const roundSeed = useMemo(() => hashRoundKeyToSeed(roundKey), [roundKey]);

  // Same randomized turn order on EVERY client for this round
  const turnOrder = useMemo<OnlineSeatPlayer[]>(
    () => shuffleTurnOrder(allPlayers, createSeededRng(roundSeed + 331)),
    [allPlayers, roundSeed],
  );

  const [turnIdx, setTurnIdx] = useState(0);
  const [scoresBySeat, setScoresBySeat] = useState<Record<number, number>>({});
  const [finishFlash, setFinishFlash] = useState<{
    name: string;
    score: number;
    isCpu: boolean;
  } | null>(null);
  const [allDoneSent, setAllDoneSent] = useState(false);

  const seqRef = useRef(10);
  const scoresRef = useRef<Record<number, number>>({});
  const advancingRef = useRef(false);
  const advanceTimerRef = useRef<number | null>(null);
  const myScoreSentRef = useRef(false);
  const hostPublishedTurnRef = useRef<Record<number, boolean>>({});
  const onAllScoresReadyRef = useRef(onAllScoresReady);
  onAllScoresReadyRef.current = onAllScoresReady;
  const onSubmitMyScoreRef = useRef(onSubmitMyScore);
  onSubmitMyScoreRef.current = onSubmitMyScore;

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) clearTimeout(advanceTimerRef.current);
    };
  }, []);

  // Reset when round changes
  useEffect(() => {
    setTurnIdx(0);
    setScoresBySeat({});
    setFinishFlash(null);
    setAllDoneSent(false);
    scoresRef.current = {};
    advancingRef.current = false;
    myScoreSentRef.current = false;
    hostPublishedTurnRef.current = {};
    seqRef.current = 10;
  }, [roundKey]);

  const activeSeat = turnOrder[turnIdx] ?? null;
  const isMyTurn = Boolean(activeSeat && !activeSeat.isCpu && activeSeat.ownerUid === myPlayer.ownerUid);
  const isCpuTurn = Boolean(activeSeat && activeSeat.isCpu);
  const isFriendTurn = Boolean(activeSeat && !activeSeat.isCpu && activeSeat.ownerUid !== myPlayer.ownerUid);

  const publishSeqEvent = useCallback(
    (action: string, score: number, flag: number, x = 0) => {
      seqRef.current += 1;
      void publishLiveMiniGameState({
        roomId,
        uid: myPlayer.ownerUid,
        seatIndex: myPlayer.id,
        roundKey,
        seq: seqRef.current,
        score: Math.max(0, Math.min(2000, Math.round(score))),
        x,
        z: turnIdx + 1,
        flag,
        action,
      }).catch(() => {});
    },
    [roomId, myPlayer.ownerUid, myPlayer.id, roundKey, turnIdx],
  );

  const recordAndAdvance = useCallback(
    (seat: OnlineSeatPlayer, rawScore: number, idxAtFinish: number) => {
      if (advancingRef.current || idxAtFinish !== turnIdx) return;
      advancingRef.current = true;
      const cleanScore = Math.max(0, Math.min(2000, Math.round(rawScore)));
      const nextScores = { ...scoresRef.current, [seat.id]: cleanScore };
      scoresRef.current = nextScores;
      setScoresBySeat(nextScores);
      setFinishFlash({ name: seat.name, score: cleanScore, isCpu: seat.isCpu });
      sound.playCoin();

      if (advanceTimerRef.current !== null) clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = window.setTimeout(() => {
        setFinishFlash(null);
        advancingRef.current = false;
        if (idxAtFinish + 1 < turnOrder.length) {
          setTurnIdx(idxAtFinish + 1);
        } else if (!allDoneSent) {
          setAllDoneSent(true);
          onAllScoresReadyRef.current(nextScores);
        }
      }, 1150);
    },
    [allDoneSent, turnIdx, turnOrder.length],
  );

  // When it becomes my turn, emit a turn_start heartbeat so friends see live status
  useEffect(() => {
    if (!isMyTurn || !activeSeat || finishFlash) return;
    publishSeqEvent('turn_start', 0, turnIdx + 1, activeSeat.id);
  }, [activeSeat, finishFlash, isMyTurn, publishSeqEvent, turnIdx]);

  // Listen for remote friend's turn completion (via live turn_done OR submitted score doc)
  useEffect(() => {
    if (!isFriendTurn || !activeSeat || advancingRef.current) return;
    const friendUid = activeSeat.ownerUid;
    const sub = roundScores.find((s) => s.uid === friendUid);
    if (sub) {
      recordAndAdvance(activeSeat, sub.score, turnIdx);
      return;
    }
    const live = liveStates.find((s) => s.uid === friendUid && s.roundKey === roundKey);
    if (live && live.action === 'turn_done' && live.flag === turnIdx + 1) {
      recordAndAdvance(activeSeat, live.score, turnIdx);
    }
  }, [activeSeat, isFriendTurn, liveStates, recordAndAdvance, roundKey, roundScores, turnIdx]);

  // Non-host clients watch for host's authoritative cpu_done broadcast on CPU turns
  useEffect(() => {
    if (!isCpuTurn || !activeSeat || isOnlineHost || advancingRef.current) return;
    const hostLive = liveStates.find(
      (s) =>
        s.roundKey === roundKey &&
        s.action === 'cpu_done' &&
        s.flag === turnIdx + 1 &&
        Math.round(s.x) === activeSeat.id,
    );
    if (hostLive) {
      recordAndAdvance(activeSeat, hostLive.score, turnIdx);
    }
  }, [activeSeat, isCpuTurn, isOnlineHost, liveStates, recordAndAdvance, roundKey, turnIdx]);

  // Non-host safety fallback if a CPU animation finishes much slower on host (never deadlocks!)
  const cpuFallbackRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isCpuTurn || !activeSeat || isOnlineHost || advancingRef.current) return;
    cpuFallbackRef.current = window.setTimeout(() => {
      if (advancingRef.current) return;
      const deterministicScore = simulateCpuMiniGameScore(
        miniGameId,
        cpuDifficulty,
        createSeededRng(roundSeed + 900 + activeSeat.id * 41),
      );
      recordAndAdvance(activeSeat, deterministicScore, turnIdx);
    }, 28000);
    return () => {
      if (cpuFallbackRef.current !== null) clearTimeout(cpuFallbackRef.current);
    };
  }, [activeSeat, cpuDifficulty, isCpuTurn, isOnlineHost, miniGameId, recordAndAdvance, roundSeed, turnIdx]);

  const handleLocalHumanFinish = useCallback(
    (score: number) => {
      if (!activeSeat || !isMyTurn || advancingRef.current) return;
      const cleanScore = Math.max(0, Math.min(2000, Math.round(score)));
      publishSeqEvent('turn_done', cleanScore, turnIdx + 1, activeSeat.id);
      if (!myScoreSentRef.current) {
        myScoreSentRef.current = true;
        onSubmitMyScoreRef.current(cleanScore);
      }
      recordAndAdvance(activeSeat, cleanScore, turnIdx);
    },
    [activeSeat, isMyTurn, publishSeqEvent, recordAndAdvance, turnIdx],
  );

  const handleCpuVisualFinish = useCallback(
    (score: number) => {
      if (!activeSeat || !isCpuTurn || advancingRef.current) return;
      // Only the host publishes authoritative CPU result; guests also adopt it via live listener
      if (isOnlineHost) {
        const cleanScore = Math.max(0, Math.min(2000, Math.round(score)));
        if (!hostPublishedTurnRef.current[turnIdx]) {
          hostPublishedTurnRef.current[turnIdx] = true;
          publishSeqEvent('cpu_done', cleanScore, turnIdx + 1, activeSeat.id);
        }
        recordAndAdvance(activeSeat, cleanScore, turnIdx);
      }
    },
    [activeSeat, isCpuTurn, isOnlineHost, publishSeqEvent, recordAndAdvance, turnIdx],
  );

  const renderPlayableGame = (
    actor: OnlineSeatPlayer,
    key: string,
    isCpu: boolean,
    onDone: (score: number) => void,
  ) => {
    const rivalPlayers = allPlayers.filter((p) => p.id !== actor.id);
    const props = {
      player: actor,
      rivalPlayers,
      onFinish: onDone,
      isCpuControlled: isCpu,
      cpuDifficulty,
      timeScale: 1 as const,
    };

    switch (miniGameId) {
      case 'mochi_mash':
        return <MochiMashGame key={key} {...props} />;
      case 'time_stop':
        return <TimeStopGame key={key} {...props} />;
      case 'koban_catch':
        return <KobanCatchGame key={key} {...props} />;
      case 'quick_draw':
        return <QuickDrawGame key={key} {...props} />;
      case 'sushi_memory':
        return <SushiMemoryGame key={key} {...props} />;
      case 'daruma_drop':
        return <DarumaDropGame key={key} {...props} />;
      case 'chohan_dice':
        return <ChohanDiceGame key={key} {...props} />;
      case 'kanji_hunt':
        return <KanjiHuntGame key={key} {...props} />;
      case 'taiko_rhythm':
        return <TaikoRhythmGame key={key} {...props} />;
      case 'torokko_luck':
        return <TorokkoLuckGame key={key} {...props} />;
      case 'ball_dodge':
        return <BallDodgeGame key={key} {...props} />;
      case 'festival_shoot':
        return <FestivalShootGame key={key} {...props} />;
      case 'rope_jump':
        return <RopeJumpGame key={key} {...props} />;
      case 'goldfish_scoop':
        return <GoldfishScoopGame key={key} {...props} />;
      case 'whack_tanuki':
      default:
        return <WhackTanukiGame key={key} {...props} />;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`順番バトル: ${meta.title}`}
      data-testid="online-sequential-minigame"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4"
    >
      <div className="w-full max-w-3xl max-h-[96dvh] mobile-scroll rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-3 sm:p-5 shadow-2xl space-y-3">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2421]/10 pb-2.5">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black text-[#0369A1]">
              <Radio className="h-3.5 w-3.5 animate-pulse text-[#DC2626]" />
              <span>オンライン共有 · 順番バトル</span>
              <span className="inline-flex items-center gap-0.5 rounded bg-[#E0F2FE] px-1.5 py-0.5 text-[10px]">
                <Shuffle className="h-3 w-3" />
                ランダム順
              </span>
            </div>
            <h2 className="mt-0.5 font-display text-lg sm:text-2xl font-black text-[#1F2421] leading-tight">
              {meta.title}
            </h2>
          </div>

          {activeSeat && (
            <div
              className={`flex items-center gap-2 rounded-xl border-2 px-2.5 py-1 ${
                isMyTurn
                  ? 'border-[#D9381E] bg-[#FEF2EE]'
                  : isCpuTurn
                    ? 'border-[#0EA5E9] bg-[#F0F9FF]'
                    : 'border-[#8B5CF6] bg-[#F5F3FF]'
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
                  {isMyTurn ? 'あなたの番！' : isCpuTurn ? 'AI実プレイ観戦中' : '友達のプレイ中'}
                </div>
                <div className="text-xs font-black text-[#1F2421]">
                  {activeSeat.name} ({turnIdx + 1}/{turnOrder.length})
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Randomized Turn Order & Live Scoreboard Strip */}
        <div
          data-testid="online-sequential-order-strip"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
        >
          {turnOrder.map((p, idx) => {
            const sc = scoresBySeat[p.id];
            const isCurrent = idx === turnIdx && !allDoneSent;
            const char = CHARACTERS[p.characterId];
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-1.5 rounded-xl border-2 px-2 py-1.5 text-xs font-bold transition-all ${
                  isCurrent
                    ? 'border-[#D99B26] bg-[#FEF6E4] shadow-sm'
                    : sc !== undefined
                      ? 'border-[#10B981]/50 bg-[#ECFDF5] text-[#065F46]'
                      : 'border-[#E2E8F0] bg-white text-[#64748B]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-black text-white ${
                      isCurrent ? 'bg-[#D99B26]' : sc !== undefined ? 'bg-[#10B981]' : 'bg-[#94A3B8]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: char.color }}
                  />
                  <span className="truncate font-black text-[#1F2421]">
                    {p.name}
                    {p.isCpu && <span className="ml-0.5 text-[9px] font-bold text-[#64748B]">AI</span>}
                  </span>
                </div>
                <span className="font-num text-[11px] font-black shrink-0">
                  {sc !== undefined
                    ? `${sc}${meta.scoreUnit}`
                    : isCurrent
                      ? '挑戦中'
                      : '待機'}
                </span>
              </div>
            );
          })}
        </div>

        {/* Main Shared Turn Stage */}
        {allDoneSent ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-[#0EA5E9]/40 bg-[#F0F9FF] py-12 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#0284C7]" />
            <div className="font-display text-lg font-black text-[#0F172A]">
              全員のプレイ完了！順位を同期中…
            </div>
            <p className="text-xs font-bold text-[#475569]">
              全プレイヤー（CPU含む）の記録を集計してから結果を発表します
            </p>
          </div>
        ) : finishFlash ? (
          <div className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-[#D99B26] bg-[#FEF6E4] py-12 text-center">
            <div className="inline-flex items-center gap-1 text-xs font-black text-[#8A5B06]">
              <Sparkles className="h-4 w-4" />
              <span>{finishFlash.isCpu ? 'AIフィニッシュ！' : 'フィニッシュ！'}</span>
            </div>
            <div className="font-display text-2xl font-black text-[#1F2421]">
              {finishFlash.name}
            </div>
            <div className="font-num text-5xl font-black text-[#D9381E]">
              {finishFlash.score}
              <span className="ml-1 text-lg text-[#57605A]">{meta.scoreUnit}</span>
            </div>
          </div>
        ) : isMyTurn && activeSeat ? (
          <div className="pt-1">
            {renderPlayableGame(
              activeSeat,
              `${roundKey}-me-${activeSeat.id}-${turnIdx}`,
              false,
              handleLocalHumanFinish,
            )}
          </div>
        ) : isCpuTurn && activeSeat ? (
          <div className="space-y-2">
            <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[#0EA5E9]/35 bg-[#F0F9FF] px-3 py-1.5 text-xs font-black text-[#0369A1]">
              <Eye className="h-4 w-4" />
              <span>
                {activeSeat.name}（CPU）のリアルプレイを観戦中！記録はホストと全員同期されます
              </span>
            </div>
            {renderPlayableGame(
              activeSeat,
              `${roundKey}-cpu-${activeSeat.id}-${turnIdx}`,
              true,
              handleCpuVisualFinish,
            )}
          </div>
        ) : activeSeat ? (
          <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border-2 border-[#8B5CF6]/40 bg-[#F5F3FF] py-10 px-4 text-center">
            <img
              src={CHARACTER_AVATARS[activeSeat.characterId]}
              alt={activeSeat.name}
              referrerPolicy="no-referrer"
              className="h-20 w-20 rounded-full object-cover border-4 shadow-md animate-bounce"
              style={{ borderColor: CHARACTERS[activeSeat.characterId].color }}
            />
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-black text-[#6D28D9] border border-[#8B5CF6]/30">
                <Radio className="h-3.5 w-3.5 animate-pulse text-[#DC2626]" />
                <span>オンライン観戦中</span>
              </div>
              <h3 className="font-display text-2xl font-black text-[#1F2421]">
                {activeSeat.name} が挑戦中！
              </h3>
              <p className="text-xs sm:text-sm font-bold text-[#475569]">
                終了すると記録が全員に同時公開され、次のプレイヤーへ交代します
              </p>
            </div>
            <div className="inline-flex items-center gap-2 text-xs font-bold text-[#6D28D9]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>プレイ結果を受信待機中…</span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
