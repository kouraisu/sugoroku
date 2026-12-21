import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';

interface MobileDPadProps {
  keysRef: React.MutableRefObject<Set<string>>;
  fourWay?: boolean;
  label?: string;
}

type ActiveDirs = {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
};

const EMPTY_DIRS: ActiveDirs = { up: false, down: false, left: false, right: false };

export const MobileDPad: React.FC<MobileDPadProps> = ({
  keysRef,
  fourWay = false,
  label = '移動パッド',
}) => {
  const [dirs, setDirs] = useState<ActiveDirs>(EMPTY_DIRS);
  const padRef = useRef<HTMLDivElement>(null);

  const syncKeys = (next: ActiveDirs) => {
    setDirs(next);
    if (next.left) keysRef.current.add('ArrowLeft');
    else keysRef.current.delete('ArrowLeft');
    if (next.right) keysRef.current.add('ArrowRight');
    else keysRef.current.delete('ArrowRight');
    if (next.up) keysRef.current.add('ArrowUp');
    else keysRef.current.delete('ArrowUp');
    if (next.down) keysRef.current.add('ArrowDown');
    else keysRef.current.delete('ArrowDown');
  };

  const clearAll = () => {
    syncKeys(EMPTY_DIRS);
  };

  const updateFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const nx = (e.clientX - cx) / (rect.width / 2);
    const ny = (e.clientY - cy) / (rect.height / 2);
    const DEAD_ZONE = 0.14;
    if (!fourWay) {
      syncKeys({
        left: nx < -DEAD_ZONE,
        right: nx > DEAD_ZONE,
        up: false,
        down: false,
      });
      return;
    }
    syncKeys({
      left: nx < -DEAD_ZONE,
      right: nx > DEAD_ZONE,
      up: ny < -DEAD_ZONE,
      down: ny > DEAD_ZONE,
    });
  };

  const handlePadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without pointer capture support
    }
    updateFromPointer(e);
  };

  const handlePadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons === 0 && e.pointerType === 'mouse') return;
    if (!e.currentTarget.hasPointerCapture(e.pointerId) && e.pointerType === 'touch') return;
    e.preventDefault();
    updateFromPointer(e);
  };

  const btnBase =
    'flex items-center justify-center rounded-xl border-2 border-[#0284C7] font-black shadow-sm transition-colors touch-control-surface';
  const activeCls = 'bg-[#0284C7] text-white';
  const idleCls = 'bg-[#E0F2FE] text-[#0369A1]';

  if (!fourWay) {
    return (
      <div
        ref={padRef}
        role="group"
        aria-label={label}
        data-testid="mobile-lr-pad"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={handlePadDown}
        onPointerMove={handlePadMove}
        onPointerUp={clearAll}
        onPointerCancel={clearAll}
        onLostPointerCapture={clearAll}
        className="flex items-center justify-center gap-3 w-full max-w-sm mx-auto pt-1 touch-control-surface"
      >
        <button
          type="button"
          aria-label="左へ移動"
          className={`flex-1 gap-2 rounded-2xl py-3.5 font-display text-base ${btnBase} ${
            dirs.left ? activeCls : idleCls
          }`}
        >
          <ArrowLeft className="h-6 w-6" />
          <span>左</span>
        </button>
        <button
          type="button"
          aria-label="右へ移動"
          className={`flex-1 gap-2 rounded-2xl py-3.5 font-display text-base ${btnBase} ${
            dirs.right ? activeCls : idleCls
          }`}
        >
          <span>右</span>
          <ArrowRight className="h-6 w-6" />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={padRef}
      role="group"
      aria-label={label}
      data-testid="mobile-dpad"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handlePadDown}
      onPointerMove={handlePadMove}
      onPointerUp={clearAll}
      onPointerCancel={clearAll}
      onLostPointerCapture={clearAll}
      className="grid grid-cols-3 gap-1.5 w-[144px] sm:w-[156px] shrink-0 touch-control-surface"
    >
      <div />
      <button
        type="button"
        aria-label="上"
        className={`h-11 w-11 sm:h-12 sm:w-12 ${btnBase} ${dirs.up ? activeCls : idleCls}`}
      >
        <ArrowUp className="h-5 w-5" />
      </button>
      <div />
      <button
        type="button"
        aria-label="左"
        className={`h-11 w-11 sm:h-12 sm:w-12 ${btnBase} ${dirs.left ? activeCls : idleCls}`}
      >
        <ArrowLeft className="h-5 w-5" />
      </button>
      <div className="flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-xl border border-[#CBD5E1]/70 bg-[#F8FAFC] text-[10px] font-black text-[#64748B]">
        移動
      </div>
      <button
        type="button"
        aria-label="右"
        className={`h-11 w-11 sm:h-12 sm:w-12 ${btnBase} ${dirs.right ? activeCls : idleCls}`}
      >
        <ArrowRight className="h-5 w-5" />
      </button>
      <div />
      <button
        type="button"
        aria-label="下"
        className={`h-11 w-11 sm:h-12 sm:w-12 ${btnBase} ${dirs.down ? activeCls : idleCls}`}
      >
        <ArrowDown className="h-5 w-5" />
      </button>
      <div />
    </div>
  );
};
