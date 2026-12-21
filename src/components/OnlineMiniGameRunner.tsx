import React from 'react';
import { Award, Loader2 } from 'lucide-react';
import { CHARACTERS, MINIGAME_CATALOG } from '../game/boardData';
import { MiniGameId, MiniGameParticipantResult } from '../game/types';
import { MiniGameScoreData, OnlineSeatPlayer } from '../firebase/onlineRoom';
import { MiniGameModal } from './MiniGameModal';

interface OnlineMiniGameRunnerProps {
  miniGameId: MiniGameId;
  myPlayer: OnlineSeatPlayer;
  allPlayers: OnlineSeatPlayer[];
  roundScores: MiniGameScoreData[];
  submitted: boolean;
  onSubmitScore: (score: number) => void;
}

export const OnlineMiniGameRunner: React.FC<OnlineMiniGameRunnerProps> = ({
  miniGameId,
  myPlayer,
  allPlayers,
  roundScores,
  submitted,
  onSubmitScore,
}) => {
  const meta = MINIGAME_CATALOG.find((m) => m.id === miniGameId) ?? MINIGAME_CATALOG[0];
  const humanSeats = allPlayers.filter((p) => !p.isCpu && p.ownerUid);

  if (!submitted) {
    const liveStatusBanner = (
      <div
        data-testid="online-live-status-bar"
        className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#0EA5E9]/35 bg-[#F0F9FF] px-3 py-2"
      >
        <span className="text-[11px] font-black text-[#0369A1] mr-1">全員同時対戦中</span>
        {humanSeats.map((p) => {
          const sub = roundScores.find((s) => s.uid === p.ownerUid);
          const isMe = p.ownerUid === myPlayer.ownerUid;
          return (
            <span
              key={p.ownerUid}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                sub
                  ? 'border-[#10B981]/40 bg-white text-[#1B5E42]'
                  : isMe
                    ? 'border-[#D9381E]/40 bg-[#FEF2EE] text-[#B82810]'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: CHARACTERS[p.characterId].color }}
              />
              <span>{p.name}</span>
              <span className="font-num font-black">
                {sub ? `${sub.score}${meta.scoreUnit}` : 'プレイ中'}
              </span>
            </span>
          );
        })}
      </div>
    );
    return (
      <MiniGameModal
        miniGameId={miniGameId}
        players={allPlayers}
        isPracticeMode={false}
        isOnlineMode={true}
        onlineHumanPlayerId={myPlayer.id}
        cpuDifficulty="normal"
        topBanner={liveStatusBanner}
        onCompleteBoardMiniGame={(results: MiniGameParticipantResult[]) => {
          const mine = results.find((r) => r.playerId === myPlayer.id);
          onSubmitScore(mine?.score ?? results[0]?.score ?? 0);
        }}
        onClosePractice={() => {}}
      />
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="オンラインミニゲーム結果待ち"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-md rounded-2xl border-2 border-[#0EA5E9] bg-[#FFFDF8] p-6 shadow-2xl space-y-4 text-center">
        <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#0284C7]">
          <Award className="h-4 w-4" />
          <span>{meta.title} · スコア送信済み</span>
        </div>
        <h2 className="font-display text-xl font-black text-[#1F2421]">
          他のプレイヤーの完了を待っています
        </h2>
        <div className="flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#0284C7]" />
        </div>
        <div className="space-y-1.5 text-left">
          {humanSeats.map((p) => {
            const sub = roundScores.find((s) => s.uid === p.ownerUid);
            return (
              <div
                key={p.ownerUid}
                className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-bold"
              >
                <span className="inline-flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: CHARACTERS[p.characterId].color }}
                  />
                  <span>{p.name}</span>
                </span>
                <span className={`font-num font-black ${sub ? 'text-[#10B981]' : 'text-[#94A3B8]'}`}>
                  {sub ? `${sub.score}${meta.scoreUnit}` : 'プレイ中…'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
