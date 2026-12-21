import React from 'react';
import { CHARACTERS } from '../../../game/boardData';
import { PlayerState } from '../../../game/types';

interface SharedScoreStripProps {
  participants: PlayerState[];
  humanPlayerId: number | null;
  scores: Record<number, number>;
  statuses?: Record<number, 'playing' | 'out' | 'done'>;
  unit?: string;
}

export const SharedScoreStrip: React.FC<SharedScoreStripProps> = ({
  participants,
  humanPlayerId,
  scores,
  statuses,
  unit = '点',
}) => {
  return (
    <div
      data-testid="shared-score-strip"
      className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-center gap-1.5 w-full"
    >
      {participants.map((p) => {
        const char = CHARACTERS[p.characterId];
        const isHuman = humanPlayerId !== null && p.id === humanPlayerId;
        const st = statuses?.[p.id] ?? 'playing';
        const val = scores[p.id] ?? 0;

        return (
          <div
            key={p.id}
            className={`inline-flex items-center justify-between sm:justify-start gap-1 sm:gap-1.5 rounded-xl border px-2 py-0.5 sm:px-2.5 sm:py-1 text-[11px] sm:text-xs font-bold transition-colors min-w-0 ${
              st === 'out'
                ? 'border-[#CBD5E1] bg-[#F1F5F9] text-[#64748B] opacity-75'
                : st === 'done'
                  ? 'border-[#10B981]/50 bg-[#ECFDF5] text-[#065F46]'
                  : isHuman
                    ? 'border-[#D9381E]/60 bg-[#FEF2EE] text-[#9A2312] ring-2 ring-[#D9381E]/20'
                    : 'border-[#0EA5E9]/35 bg-white text-[#1E293B]'
            }`}
          >
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0 border border-black/15"
              style={{ backgroundColor: char.color }}
            />
            <span className="truncate max-w-[78px] sm:max-w-[100px]">
              {isHuman ? `★${p.name}` : p.name}
            </span>
            <span className="font-num font-black tabular-nums">
              {val}
              {unit}
            </span>
            {st === 'out' && (
              <span className="rounded bg-[#64748B]/20 px-1 py-0 text-[10px] font-black text-[#475569]">
                脱落
              </span>
            )}
            {st === 'done' && (
              <span className="rounded bg-[#10B981]/20 px-1 py-0 text-[10px] font-black text-[#047857]">
                確定
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
};
