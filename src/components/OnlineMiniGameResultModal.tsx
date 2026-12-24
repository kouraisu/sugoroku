import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Trophy } from 'lucide-react';
import { CHARACTERS, MINIGAME_CATALOG } from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import { sound } from '../game/sound';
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
  const continuedRef = useRef(false);
  const onContinueRef = useRef(onContinue);
  onContinueRef.current = onContinue;

  const sortedResults = useMemo(
    () =>
      [...results].sort(
        (a, b) => a.rank - b.rank || b.score - a.score || a.playerId - b.playerId,
      ),
    [results],
  );

  const miniGameId = sortedResults[0]?.miniGameId ?? '';
  const meta = MINIGAME_CATALOG.find((m) => m.id === miniGameId);

  useEffect(() => {
    sound.playFanfare();
    const interval = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          if (isHost && !continuedRef.current) {
            continuedRef.current = true;
            onContinueRef.current();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isHost]);

  const handleManualContinue = () => {
    if (!isHost || continuedRef.current) return;
    continuedRef.current = true;
    sound.playClick();
    onContinueRef.current();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="オンラインミニゲーム結果発表"
      data-testid="online-minigame-result-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
    >
      <div className="w-full max-w-md max-h-[94dvh] mobile-scroll rounded-2xl border-2 border-[#D99B26] bg-[#FFFDF8] p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FEF6E4] border border-[#D99B26]/40 px-3 py-1 text-xs font-black text-[#8A5B06]">
            <Trophy className="h-4 w-4 text-[#D99B26]" />
            <span>全員同期 · 最終順位発表！</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-[#1F2421]">
            {meta?.title ?? 'ミニゲーム結果'}
          </h2>
        </div>

        <div className="space-y-2">
          {sortedResults.map((res) => {
            const p = players.find((pl) => pl.id === res.playerId);
            if (!p) return null;
            const char = CHARACTERS[p.characterId];
            return (
              <div
                key={p.id}
                data-testid={`online-result-row-${p.id}`}
                className={`flex items-center justify-between rounded-xl border-2 px-3.5 py-2.5 ${
                  res.rank === 1
                    ? 'border-[#D99B26] bg-[#FEF6E4]'
                    : 'border-[#E2E8F0] bg-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`font-num text-sm font-black w-9 shrink-0 ${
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
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-black text-[#1F2421]">
                        {p.name}
                      </span>
                      {p.isCpu && (
                        <span className="rounded bg-[#E2E8F0] px-1 text-[10px] font-bold text-[#475569] shrink-0">
                          CPU
                        </span>
                      )}
                    </div>
                    <div className="font-num text-xs font-bold text-[#57605A]">
                      記録: {res.score} {meta?.scoreUnit ?? '点'}
                    </div>
                  </div>
                </div>
                <div className="text-right font-num text-sm font-black shrink-0 pl-2">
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
            data-testid="online-result-continue-btn"
            onClick={handleManualContinue}
            className="w-full rounded-xl bg-[#1F2421] py-3.5 font-display text-base font-black text-white hover:bg-[#343B37] cursor-pointer"
          >
            すごろく盤面へ戻る（あと {countdown}秒）
          </button>
        ) : (
          <div className="rounded-xl border border-[#0EA5E9]/35 bg-[#F0F9FF] px-4 py-3 text-xs sm:text-sm font-black text-[#0369A1] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>ホストが盤面へ戻すのを待っています…（目安 {countdown}秒）</span>
          </div>
        )}
      </div>
    </div>
  );
};
