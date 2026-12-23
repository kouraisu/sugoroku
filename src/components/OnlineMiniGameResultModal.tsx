import React, { useEffect, useState } from 'react';
import { Trophy, Users } from 'lucide-react';
import { CHARACTERS, MINIGAME_CATALOG } from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import { sound } from '../game/sound';
import { MiniGameId } from '../game/types';
import { OnlineSeatPlayer, SyncedMiniGameResultEntry } from '../firebase/onlineRoom';

interface OnlineMiniGameResultModalProps {
  players: OnlineSeatPlayer[];
  results: SyncedMiniGameResultEntry[];
  isHost: boolean;
  onContinue: () => void;
}

export const OnlineMiniGameResultModal: React.FC<OnlineMiniGameResultModalProps> = ({
  players,
  results,
  isHost,
  onContinue,
}) => {
  const [countdown, setCountdown] = useState(12);
  const mgId = (results[0]?.miniGameId ?? '') as MiniGameId;
  const meta = MINIGAME_CATALOG.find((m) => m.id === mgId);

  useEffect(() => {
    sound.playFanfare();
  }, []);

  // Gentle auto-return timer so friends never get stuck waiting on the host
  useEffect(() => {
    if (!isHost) return;
    const interval = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onContinue();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isHost, onContinue]);

  const sorted = [...results].sort((a, b) => a.rank - b.rank || b.score - a.score);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="オンラインミニゲーム順位発表"
      data-testid="online-minigame-result-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4"
    >
      <div className="w-full max-w-md rounded-2xl border-2 border-[#D99B26] bg-[#FFFDF8] p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FEF6E4] border border-[#D99B26]/40 px-3 py-1 text-xs font-black text-[#8A5B06]">
            <Users className="h-3.5 w-3.5" />
            <span>全員同期 · 最終結果発表</span>
          </div>
          <div className="flex items-center justify-center gap-2 pt-0.5 text-[#B46218]">
            <Trophy className="h-5 w-5" />
            <h2 className="font-display text-xl sm:text-2xl font-black text-[#1F2421]">
              {meta?.title ?? 'ミニゲーム'} 結果
            </h2>
          </div>
        </div>

        <div className="space-y-2">
          {sorted.map((res) => {
            const p = players.find((pl) => pl.id === res.playerId);
            if (!p) return null;
            const char = CHARACTERS[p.characterId];
            return (
              <div
                key={p.id}
                data-testid={`synced-result-row-${p.id}`}
                className={`flex items-center justify-between rounded-xl border-2 px-3.5 py-2.5 ${
                  res.rank === 1
                    ? 'border-[#D99B26] bg-[#FEF6E4] shadow-sm'
                    : 'border-[#1F2421]/12 bg-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`font-num text-base font-black w-9 shrink-0 ${
                      res.rank === 1 ? 'text-[#B46218]' : 'text-[#475569]'
                    }`}
                  >
                    {res.rank}位
                  </span>
                  <img
                    src={CHARACTER_AVATARS[p.characterId]}
                    alt={p.name}
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-full object-cover border-2 shrink-0"
                    style={{ borderColor: char.color }}
                  />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-sm font-black text-[#1F2421]">
                      {p.name}
                      {p.isCpu && (
                        <span className="ml-1 text-[10px] font-bold text-[#64748B]">CPU</span>
                      )}
                    </div>
                    <div className="text-xs font-num font-bold text-[#475569]">
                      記録: {res.score} {meta?.scoreUnit ?? '点'}
                    </div>
                  </div>
                </div>
                <div className="text-right font-num text-sm font-black shrink-0 ml-2">
                  <span className="text-[#2E7D5B]">+{res.coinsEarned}枚</span>
                  {res.starEarned > 0 && (
                    <span className="ml-1.5 text-[#B46218]">★+{res.starEarned}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {isHost ? (
          <button
            type="button"
            data-testid="synced-result-continue-btn"
            onClick={() => {
              sound.playClick();
              onContinue();
            }}
            className="w-full rounded-xl bg-[#1F2421] py-3.5 font-display text-base font-black text-white hover:bg-[#343B37] cursor-pointer"
          >
            すごろく盤面へ戻る（あと{countdown}秒）
          </button>
        ) : (
          <div className="rounded-xl border border-[#0EA5E9]/35 bg-[#F0F9FF] px-4 py-3 text-center text-xs sm:text-sm font-black text-[#0369A1]">
            ホストの合図ですごろく盤面に戻ります…
          </div>
        )}
      </div>
    </div>
  );
};
