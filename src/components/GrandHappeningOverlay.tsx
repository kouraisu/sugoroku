import React, { useEffect, useState } from 'react';
import { Sparkles, ShieldCheck, AlertTriangle, ChevronRight } from 'lucide-react';
import { ActiveGrandHappening } from '../game/grandHappenings';
import { PlayerState } from '../game/types';
import { CHARACTERS } from '../game/boardData';

interface GrandHappeningOverlayProps {
  event: ActiveGrandHappening;
  players: PlayerState[];
  canSkip: boolean;
  onComplete: () => void;
}

/**
 * Full-screen movie cutscene overlay for Grand Happenings.
 * Deliberately keeps the central 3D board unobstructed so the giant eruption,
 * fish stampede, blizzard, rolling snowball, fireworks, or tornado shines live!
 */
export const GrandHappeningOverlay: React.FC<GrandHappeningOverlayProps> = ({
  event,
  players,
  canSkip,
  onComplete,
}) => {
  const [stage, setStage] = useState<'announce' | 'effects'>('announce');
  const [skipReady, setSkipReady] = useState(false);

  useEffect(() => {
    setStage('announce');
    setSkipReady(false);

    const t1 = window.setTimeout(() => setStage('effects'), 1450);
    const t2 = window.setTimeout(() => setSkipReady(true), 1200);
    const t3 = window.setTimeout(() => {
      onComplete();
    }, event.durationMs);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [event.seq, event.durationMs, onComplete]);

  return (
    <div
      data-testid="grand-happening-overlay"
      role="dialog"
      aria-live="assertive"
      aria-label={`${event.headline} ${event.title}`}
      className="pointer-events-auto fixed inset-0 z-50 flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Subtle dramatic vignette tint that leaves the middle 3D spectacle crystal clear */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          background: `radial-gradient(ellipse at center, transparent 42%, ${event.fogHex}99 100%)`,
        }}
      />

      {/* Cinematic Top Letterbox Bar + Announcement Banner */}
      <div className="relative z-10 flex flex-col items-center bg-slate-950 px-4 pt-3 pb-4 shadow-2xl border-b-2" style={{ borderColor: event.accentHex }}>
        <div className="flex flex-wrap items-center justify-center gap-2 mb-1">
          <span
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-[11px] font-black tracking-wider text-slate-950 shadow"
            style={{ backgroundColor: event.accentHex }}
          >
            {event.isDanger ? <AlertTriangle className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
            {event.headline}
          </span>
          <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-bold text-white/95">
            {event.triggeredBy === 'condition' ? `条件達成！(${event.conditionLabel})` : '低確率発生！'}
          </span>
        </div>

        <h2
          className="font-display text-3xl sm:text-5xl font-black tracking-tight text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.85)]"
          style={{
            textShadow: `0 0 22px ${event.accentHex}cc, 0 3px 0 rgba(15,23,42,0.95)`,
          }}
        >
          {event.title}
        </h2>

        <p className="mt-1 text-center text-xs sm:text-sm font-bold text-white/90 max-w-2xl">
          {event.subtitle}
        </p>
      </div>

      {/* Unobstructed Middle Window showing the live 3D Movie Cutscene */}
      <div className="pointer-events-none flex-1 flex items-center justify-center px-4">
        {stage === 'announce' && (
          <div
            className="rounded-2xl border-2 bg-slate-950/75 px-6 py-2.5 text-center shadow-2xl animate-pulse"
            style={{ borderColor: event.accentHex }}
          >
            <span className="font-display text-xl sm:text-2xl font-black tracking-widest text-white">
              大ハプニング発生！
            </span>
          </div>
        )}
      </div>

      {/* Cinematic Bottom Letterbox Bar + Per-Player Results */}
      <div className="relative z-10 bg-slate-950 px-4 pt-3 pb-4 shadow-2xl border-t-2" style={{ borderColor: event.accentHex }}>
        <div className="mx-auto max-w-4xl flex flex-col gap-2.5">
          <div
            className={`transition-all duration-300 ${
              stage === 'effects' ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
            }`}
          >
            <p className="text-center text-xs sm:text-sm font-extrabold text-amber-200 mb-2">
              {event.summaryText}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {event.outcomes.map((o) => {
                const p = players.find((pl) => pl.id === o.playerId);
                if (!p) return null;
                const charColor = CHARACTERS[p.characterId].color;
                return (
                  <div
                    key={o.playerId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-white"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="h-3 w-3 rounded-full shrink-0 border border-white/60"
                        style={{ backgroundColor: charColor }}
                      />
                      <span className="text-xs font-black truncate">{p.name}</span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-0.5 text-[11px] font-black shrink-0 ${
                        o.shieldBlocked
                          ? 'text-teal-300'
                          : o.coinDelta < 0 || o.moveDelta < 0
                            ? 'text-rose-300'
                            : 'text-amber-300'
                      }`}
                    >
                      {o.shieldBlocked && <ShieldCheck className="h-3.5 w-3.5" />}
                      {o.note}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex-1 h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full transition-all ease-linear"
                style={{
                  width: stage === 'effects' ? '100%' : '32%',
                  backgroundColor: event.accentHex,
                  transitionDuration: stage === 'effects' ? `${Math.max(1200, event.durationMs - 1450)}ms` : '1450ms',
                }}
              />
            </div>
            {canSkip && skipReady && (
              <button
                type="button"
                onClick={onComplete}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-3.5 py-1.5 text-xs font-black text-slate-900 shadow hover:bg-amber-200 transition cursor-pointer"
              >
                スキップして続行
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
