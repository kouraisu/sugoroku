import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Loader2, Play, Radio, Users } from 'lucide-react';
import { CHARACTERS, MINIGAME_CATALOG } from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import { sound } from '../game/sound';
import { CpuDifficulty, MiniGameId, MiniGameParticipantResult } from '../game/types';
import {
  LiveMiniGameStateData,
  MiniGameScoreData,
  OnlineSeatPlayer,
  RoomMemberData,
  subscribeLiveMiniGameStates,
} from '../firebase/onlineRoom';
import { MiniGameModal } from './MiniGameModal';
import { OnlineSequentialMiniGame } from './OnlineSequentialMiniGame';
import { isSharedMultiplayerGame } from './minigames/shared/sharedTypes';
import { LiveSyncProvider } from './minigames/shared/LiveSyncContext';

interface OnlineMiniGameRunnerProps {
  roomId: string;
  isOnlineHost: boolean;
  miniGameId: MiniGameId;
  roundKey: string;
  cpuDifficulty: CpuDifficulty;
  myPlayer: OnlineSeatPlayer;
  allPlayers: OnlineSeatPlayer[];
  members: RoomMemberData[];
  roundScores: MiniGameScoreData[];
  submitted: boolean;
  onMarkReady: () => void;
  onSubmitScore: (score: number, allScoresBySeatId?: Record<number, number>) => void;
  onAllScoresReady?: (allScoresBySeatId: Record<number, number>) => void;
}

function getActionBadge(action?: string): string | null {
  switch (action) {
    case 'goal':
      return 'ゴール!';
    case 'caught':
      return 'アウト!';
    case 'look':
      return '赤信号';
    case 'chant':
      return '予告中';
    case 'go':
      return '青信号';
    case 'move':
      return '前進中';
    case 'stop':
      return '停止';
    case 'pull':
      return '全力引き';
    case 'hit':
      return 'ヒット!';
    case 'bomb':
      return '爆発!';
    case 'miss':
      return 'ミス';
    case 'jump':
      return 'ジャンプ';
    case 'out':
      return '脱落';
    case 'safe':
      return '生存中';
    case 'gold':
      return '黄金!';
    case 'flash':
      return 'フラッシュ!';
    case 'don':
      return 'ドン!';
    case 'ka':
      return 'カッ!';
    case 'low':
      return 'ロー選択';
    case 'seven':
      return '7選択';
    case 'high':
      return 'ハイ選択';
    case 'pump':
      return '注入!';
    case 'cash':
      return '確定!';
    case 'bust':
      return '破裂!';
    default:
      return null;
  }
}

export const OnlineMiniGameRunner: React.FC<OnlineMiniGameRunnerProps> = ({
  roomId,
  isOnlineHost,
  miniGameId,
  roundKey,
  cpuDifficulty,
  myPlayer,
  allPlayers,
  members,
  roundScores,
  submitted,
  onMarkReady,
  onSubmitScore,
  onAllScoresReady,
}) => {
  const meta = MINIGAME_CATALOG.find((m) => m.id === miniGameId) ?? MINIGAME_CATALOG[0];
  const isSharedMode = isSharedMultiplayerGame(miniGameId);
  const humanSeats = allPlayers.filter((p) => !p.isCpu && p.ownerUid);
  const [localReadyClicked, setLocalReadyClicked] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  const [liveStates, setLiveStates] = useState<LiveMiniGameStateData[]>([]);

  // Reset gate state when a new round begins
  useEffect(() => {
    setLocalReadyClicked(false);
    setCountdown(null);
    setStarted(false);
    setLiveStates([]);
  }, [roundKey]);

  // Real-time Firestore listener for ALL participants' live mini-game state
  useEffect(() => {
    if (!roomId || !roundKey) return;
    const unsub = subscribeLiveMiniGameStates(roomId, roundKey, (states) => {
      setLiveStates(states);
    });
    return () => unsub();
  }, [roomId, roundKey]);

  const isSeatReady = (seat: OnlineSeatPlayer) => {
    if (seat.isCpu || !seat.ownerUid) return true;
    if (seat.ownerUid === myPlayer.ownerUid && localReadyClicked) return true;
    const member = members.find((m) => m.uid === seat.ownerUid);
    return member?.readyRoundKey === roundKey;
  };

  const readyHumanCount = humanSeats.filter(isSeatReady).length;
  const allHumansReady = humanSeats.length === 0 || readyHumanCount >= humanSeats.length;
  const amIReady = isSeatReady(myPlayer);

  // Synchronized 3-2-1-GO countdown once EVERY online human has joined/readied up
  useEffect(() => {
    if (!allHumansReady || started || submitted) return;
    setCountdown(3);
    sound.playDiceTick();
    const t1 = window.setTimeout(() => {
      setCountdown(2);
      sound.playDiceTick();
    }, 600);
    const t2 = window.setTimeout(() => {
      setCountdown(1);
      sound.playDiceTick();
    }, 1200);
    const t3 = window.setTimeout(() => {
      setCountdown(0);
      sound.playTurnStart();
    }, 1800);
    const t4 = window.setTimeout(() => {
      setStarted(true);
    }, 2250);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [allHumansReady, started, submitted, roundKey]);

  // For sequential individual games, keep the shared turn-by-turn screen visible until ALL players (incl. CPUs) finish!
  if (submitted && isSharedMode) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="オンラインミニゲーム結果待ち"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 sm:p-4"
      >
        <div className="w-full max-w-md max-h-[92dvh] mobile-scroll rounded-2xl border-2 border-[#0EA5E9] bg-[#FFFDF8] p-5 sm:p-6 shadow-2xl space-y-4 text-center">
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#0284C7]">
            <Award className="h-4 w-4" />
            <span>{meta.title} · スコア送信済み</span>
          </div>
          <h2 className="font-display text-xl font-black text-[#1F2421]">
            全員の完了を待っています
          </h2>
          <p className="text-xs font-bold text-[#64748B]">
            全員（CPU含む）の記録が揃い次第、同時に順位を発表します
          </p>
          <div className="flex justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#0284C7]" />
          </div>
          <div className="space-y-1.5 text-left">
            {allPlayers.map((p) => {
              const sub = !p.isCpu ? roundScores.find((s) => s.uid === p.ownerUid) : undefined;
              const live = !p.isCpu ? liveStates.find((s) => s.uid === p.ownerUid) : undefined;
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-bold"
                >
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: CHARACTERS[p.characterId].color }}
                    />
                    <span>
                      {p.name}
                      {p.isCpu && <span className="ml-1 text-[10px] text-[#64748B]">CPU</span>}
                    </span>
                  </span>
                  <span
                    className={`font-num font-black ${
                      sub ? 'text-[#10B981]' : p.isCpu ? 'text-[#64748B]' : 'text-[#0284C7]'
                    }`}
                  >
                    {p.isCpu
                      ? '順位同期時に集計'
                      : sub
                        ? `${sub.score}${meta.scoreUnit}`
                        : live
                          ? `現在 ${live.score}${meta.scoreUnit}`
                          : 'プレイ中…'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Ready Gate: wait until EVERY online human taps 参加する！ before starting movement
  if (!started) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="全員参加チェックイン"
        data-testid="online-ready-gate"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2.5 sm:p-4"
      >
        <div className="w-full max-w-md max-h-[92dvh] mobile-scroll rounded-2xl border-2 border-[#0EA5E9] bg-[#FFFDF8] p-4 sm:p-6 shadow-2xl space-y-4 text-center">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#E0F2FE] px-2.5 py-1 text-xs font-black text-[#0369A1]">
            <Users className="h-4 w-4" />
            <span>全員参加してからスタート！</span>
          </div>
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-black text-[#1F2421]">
              {meta.title}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#475569]">{meta.subtitle}</p>
          </div>

          {/* All Seats Ready Grid */}
          <div className="grid grid-cols-2 gap-2 text-left">
            {allPlayers.map((p) => {
              const ready = isSeatReady(p);
              const isMe = p.ownerUid === myPlayer.ownerUid;
              return (
                <div
                  key={p.id}
                  className={`flex items-center gap-2 rounded-xl border-2 px-2.5 py-2 transition-colors ${
                    ready
                      ? 'border-[#10B981] bg-[#ECFDF5]'
                      : isMe
                        ? 'border-[#0EA5E9] bg-[#F0F9FF]'
                        : 'border-[#E2E8F0] bg-white'
                  }`}
                >
                  <img
                    src={CHARACTER_AVATARS[p.characterId]}
                    alt={p.name}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full object-cover border-2 shrink-0"
                    style={{ borderColor: CHARACTERS[p.characterId].color }}
                  />
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="truncate text-xs font-black text-[#0F172A]">
                      {p.name}
                      {p.isCpu && <span className="text-[10px] font-bold text-[#64748B]"> CPU</span>}
                    </div>
                    <div
                      className={`mt-0.5 inline-flex items-center gap-1 text-[10px] font-black ${
                        ready ? 'text-[#059669]' : 'text-[#64748B]'
                      }`}
                    >
                      {ready ? (
                        <>
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          <span>参加OK！</span>
                        </>
                      ) : (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                          <span>参加待ち…</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {allHumansReady && countdown !== null ? (
            <div className="rounded-2xl border-2 border-[#D9381E] bg-[#FEF2EE] py-3">
              <div className="text-xs font-black text-[#B82810]">全員参加完了！</div>
              <div className="font-display text-4xl font-black text-[#D9381E] mt-0.5">
                {countdown === 0 ? 'スタート！' : countdown}
              </div>
            </div>
          ) : amIReady ? (
            <div className="rounded-2xl border border-[#10B981]/40 bg-[#ECFDF5] px-4 py-3 text-xs sm:text-sm font-black text-[#047857] flex items-center justify-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>
                あと {humanSeats.length - readyHumanCount} 人の参加を待っています…（
                {readyHumanCount}/{humanSeats.length}人 OK）
              </span>
            </div>
          ) : (
            <button
              type="button"
              data-testid="online-ready-btn"
              onClick={() => {
                sound.playClick();
                setLocalReadyClicked(true);
                onMarkReady();
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D9381E] px-6 py-3.5 font-display text-base font-black text-white shadow-md hover:bg-[#C02E16] active:scale-[0.98] cursor-pointer"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>参加する！（準備OK）</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const liveStatusBanner = (
    <div
      data-testid="online-live-status-bar"
      className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#0EA5E9]/35 bg-[#F0F9FF] px-2.5 sm:px-3 py-1.5 sm:py-2"
    >
      <span className="inline-flex items-center gap-1 text-[11px] font-black text-[#0369A1] mr-0.5">
        <Radio className="h-3.5 w-3.5 animate-pulse text-[#DC2626]" />
        <span>リアルタイム同期中</span>
      </span>
      {humanSeats.map((p) => {
        const sub = roundScores.find((s) => s.uid === p.ownerUid);
        const live = liveStates.find((s) => s.uid === p.ownerUid);
        const isMe = p.ownerUid === myPlayer.ownerUid;
        const badge = sub ? '完了' : getActionBadge(live?.action);
        return (
          <span
            key={p.ownerUid}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
              sub
                ? 'border-[#10B981]/40 bg-white text-[#1B5E42]'
                : isMe
                  ? 'border-[#D9381E]/40 bg-[#FEF2EE] text-[#B82810]'
                  : 'border-[#0EA5E9]/40 bg-white text-[#0369A1]'
            }`}
          >
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: CHARACTERS[p.characterId].color }}
            />
            <span className="max-w-[5.5rem] truncate">{p.name}</span>
            <span className="font-num font-black">
              {sub
                ? `${sub.score}${meta.scoreUnit}`
                : live
                  ? `${live.score}${meta.scoreUnit}`
                  : '同期中'}
            </span>
            {badge && !sub && (
              <span className="text-[9px] font-black opacity-80">{badge}</span>
            )}
          </span>
        );
      })}
    </div>
  );

  // Non-shared individual games run in LIVE turn-by-turn shared mode (randomized order + visible CPU turns!)
  if (!isSharedMode) {
    return (
      <OnlineSequentialMiniGame
        roomId={roomId}
        roundKey={roundKey}
        miniGameId={miniGameId}
        myPlayer={myPlayer}
        allPlayers={allPlayers}
        isOnlineHost={isOnlineHost}
        cpuDifficulty={cpuDifficulty}
        liveStates={liveStates}
        roundScores={roundScores}
        onSubmitMyScore={(score) => onSubmitScore(score)}
        onAllScoresReady={(allScores) => {
          onAllScoresReady?.(allScores);
        }}
      />
    );
  }

  return (
    <LiveSyncProvider
      roomId={roomId}
      roundKey={roundKey}
      myUid={myPlayer.ownerUid}
      mySeatIndex={myPlayer.id}
      isOnlineHost={isOnlineHost}
      allPlayers={allPlayers}
      liveStates={liveStates}
    >
      <MiniGameModal
        miniGameId={miniGameId}
        players={allPlayers}
        isPracticeMode={false}
        isOnlineMode={true}
        onlineHumanPlayerId={myPlayer.id}
        cpuDifficulty={cpuDifficulty}
        autoStart={true}
        suppressLocalResults={true}
        topBanner={liveStatusBanner}
        onCompleteBoardMiniGame={(results: MiniGameParticipantResult[]) => {
          const allMap: Record<number, number> = {};
          for (const r of results) {
            allMap[r.playerId] = r.score;
          }
          const mine = results.find((r) => r.playerId === myPlayer.id);
          onSubmitScore(mine?.score ?? results[0]?.score ?? 0, allMap);
        }}
        onClosePractice={() => {}}
      />
    </LiveSyncProvider>
  );
};
