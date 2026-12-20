import React from 'react';

export type BoardFxKind =
  | 'turn_start'
  | 'roll_result'
  | 'plus'
  | 'minus'
  | 'item'
  | 'warp'
  | 'event'
  | 'shop'
  | 'duel'
  | 'onsen'
  | 'shrine'
  | 'castle'
  | 'minigame'
  | 'goal'
  | 'shield';

export interface BoardBannerEvent {
  seq: number;
  kind: BoardFxKind;
  title: string;
  subtitle?: string;
  accent?: string;
  playerIndex: number;
  valueText?: string;
}

const KIND_THEME: Record<
  BoardFxKind,
  { border: string; bg: string; badgeBg: string; badgeText: string; valueColor: string }
> = {
  turn_start: {
    border: 'border-[#0EA5E9]',
    bg: 'bg-white/95',
    badgeBg: 'bg-[#0EA5E9]',
    badgeText: 'text-white',
    valueColor: 'text-[#0284C7]',
  },
  roll_result: {
    border: 'border-[#F59E0B]',
    bg: 'bg-[#FFFBEB]/95',
    badgeBg: 'bg-[#F59E0B]',
    badgeText: 'text-white',
    valueColor: 'text-[#D97706]',
  },
  plus: {
    border: 'border-[#10B981]',
    bg: 'bg-[#ECFDF5]/95',
    badgeBg: 'bg-[#10B981]',
    badgeText: 'text-white',
    valueColor: 'text-[#059669]',
  },
  minus: {
    border: 'border-[#EF4444]',
    bg: 'bg-[#FEF2F2]/95',
    badgeBg: 'bg-[#EF4444]',
    badgeText: 'text-white',
    valueColor: 'text-[#DC2626]',
  },
  shield: {
    border: 'border-[#14B8A6]',
    bg: 'bg-[#F0FDFA]/95',
    badgeBg: 'bg-[#14B8A6]',
    badgeText: 'text-white',
    valueColor: 'text-[#0D9488]',
  },
  item: {
    border: 'border-[#F59E0B]',
    bg: 'bg-[#FFFBEB]/95',
    badgeBg: 'bg-[#F97316]',
    badgeText: 'text-white',
    valueColor: 'text-[#EA580C]',
  },
  warp: {
    border: 'border-[#8B5CF6]',
    bg: 'bg-[#F5F3FF]/95',
    badgeBg: 'bg-[#8B5CF6]',
    badgeText: 'text-white',
    valueColor: 'text-[#7C3AED]',
  },
  event: {
    border: 'border-[#EC4899]',
    bg: 'bg-[#FDF2F8]/95',
    badgeBg: 'bg-[#EC4899]',
    badgeText: 'text-white',
    valueColor: 'text-[#DB2777]',
  },
  shop: {
    border: 'border-[#F97316]',
    bg: 'bg-[#FFF7ED]/95',
    badgeBg: 'bg-[#EA580C]',
    badgeText: 'text-white',
    valueColor: 'text-[#C2410C]',
  },
  duel: {
    border: 'border-[#7C3AED]',
    bg: 'bg-[#F5F3FF]/95',
    badgeBg: 'bg-[#7C3AED]',
    badgeText: 'text-white',
    valueColor: 'text-[#6D28D9]',
  },
  onsen: {
    border: 'border-[#0891B2]',
    bg: 'bg-[#ECFEFF]/95',
    badgeBg: 'bg-[#0891B2]',
    badgeText: 'text-white',
    valueColor: 'text-[#0E7490]',
  },
  shrine: {
    border: 'border-[#B91C1C]',
    bg: 'bg-[#FEF2F2]/95',
    badgeBg: 'bg-[#B91C1C]',
    badgeText: 'text-white',
    valueColor: 'text-[#991B1B]',
  },
  castle: {
    border: 'border-[#6D28D9]',
    bg: 'bg-[#F5F3FF]/95',
    badgeBg: 'bg-[#6D28D9]',
    badgeText: 'text-white',
    valueColor: 'text-[#5B21B6]',
  },
  minigame: {
    border: 'border-[#2563EB]',
    bg: 'bg-[#EFF6FF]/95',
    badgeBg: 'bg-[#2563EB]',
    badgeText: 'text-white',
    valueColor: 'text-[#1D4ED8]',
  },
  goal: {
    border: 'border-[#FACC15]',
    bg: 'bg-[#FEFCE8]/98',
    badgeBg: 'bg-[#EAB308]',
    badgeText: 'text-white',
    valueColor: 'text-[#CA8A04]',
  },
};

const CONFETTI_COLORS = ['#FF4757', '#FACC15', '#38BDF8', '#10B981', '#F472B6', '#A78BFA'];

const CONFETTI_ITEMS = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 3.6 + 1.5) % 98}%`,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  drift: `${((i % 2 === 0 ? 1 : -1) * (18 + (i * 11) % 44))}px`,
  dur: `${2.6 + (i % 5) * 0.45}s`,
  delay: `${(i % 7) * 0.25}s`,
  size: i % 3 === 0 ? 'h-3.5 w-2' : 'h-2.5 w-2.5',
}));

export const BoardBannerFX: React.FC<{
  banner: BoardBannerEvent | null;
  showConfetti: boolean;
}> = ({ banner, showConfetti }) => {
  const theme = banner ? KIND_THEME[banner.kind] : null;

  return (
    <>
      {/* Celebratory confetti overlay on Victory (pure CSS transform, no backdrop-blur) */}
      {showConfetti && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30 overflow-hidden"
        >
          {CONFETTI_ITEMS.map((c) => (
            <span
              key={c.id}
              className={`absolute top-0 rounded-sm shadow-sm animate-fx-confetti ${c.size}`}
              style={{
                left: c.left,
                backgroundColor: c.color,
                ['--drift' as string]: c.drift,
                ['--fall-dur' as string]: c.dur,
                ['--fall-delay' as string]: c.delay,
              }}
            />
          ))}
        </div>
      )}

      {/* Snappy upper-sky game show banner (leaves center 3D board unobstructed) */}
      {banner && theme && (
        <div
          key={banner.seq}
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-[168px] sm:top-[142px] md:top-[126px] z-20 flex flex-col items-center gap-1 px-4"
        >
          <div
            className={`animate-fx-banner flex items-center gap-3 rounded-2xl border-2 px-5 py-2 shadow-xl ${theme.border} ${theme.bg}`}
          >
            <span
              className="h-7 w-1.5 rounded-full shrink-0"
              style={{ backgroundColor: banner.accent ?? '#0EA5E9' }}
            />
            <div className="flex flex-col items-start">
              <span className="font-display text-lg md:text-2xl font-black tracking-tight text-[#0F172A] leading-tight whitespace-nowrap">
                {banner.title}
              </span>
              {banner.subtitle && (
                <span className="text-[11px] md:text-xs font-bold text-[#475569] whitespace-nowrap">
                  {banner.subtitle}
                </span>
              )}
            </div>
            {banner.valueText && (
              <span
                className={`animate-fx-float font-num text-xl md:text-3xl font-black drop-shadow-sm ml-1 whitespace-nowrap ${theme.valueColor}`}
              >
                {banner.valueText}
              </span>
            )}
          </div>
        </div>
      )}
    </>
  );
};
