import React from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';

interface MobileDPadProps {
  keysRef: React.MutableRefObject<Set<string>>;
  fourWay?: boolean;
  label?: string;
}

export const MobileDPad: React.FC<MobileDPadProps> = ({
  keysRef,
  fourWay = false,
  label = '移動パッド',
}) => {
  const press = (code: string) => (e: React.PointerEvent) => {
    e.preventDefault();
    keysRef.current.add(code);
  };
  const release = (code: string) => () => {
    keysRef.current.delete(code);
  };

  if (!fourWay) {
    return (
      <div
        role="group"
        aria-label={label}
        data-testid="mobile-lr-pad"
        className="flex items-center justify-center gap-4 w-full max-w-sm mx-auto pt-1 touch-none select-none"
      >
        <button
          type="button"
          aria-label="左へ移動"
          onPointerDown={press('ArrowLeft')}
          onPointerUp={release('ArrowLeft')}
          onPointerLeave={release('ArrowLeft')}
          onPointerCancel={release('ArrowLeft')}
          className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-[#0284C7] bg-[#E0F2FE] py-4 font-display text-base font-black text-[#0369A1] shadow-sm active:bg-[#0284C7] active:text-white touch-none select-none"
        >
          <ArrowLeft className="h-6 w-6" />
          <span>左</span>
        </button>
        <button
          type="button"
          aria-label="右へ移動"
          onPointerDown={press('ArrowRight')}
          onPointerUp={release('ArrowRight')}
          onPointerLeave={release('ArrowRight')}
          onPointerCancel={release('ArrowRight')}
          className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-[#0284C7] bg-[#E0F2FE] py-4 font-display text-base font-black text-[#0369A1] shadow-sm active:bg-[#0284C7] active:text-white touch-none select-none"
        >
          <span>右</span>
          <ArrowRight className="h-6 w-6" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={label}
      data-testid="mobile-dpad"
      className="grid grid-cols-3 gap-1.5 w-[156px] shrink-0 touch-none select-none"
    >
      <div />
      <button
        type="button"
        aria-label="上"
        onPointerDown={press('ArrowUp')}
        onPointerUp={release('ArrowUp')}
        onPointerLeave={release('ArrowUp')}
        onPointerCancel={release('ArrowUp')}
        className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#0284C7] bg-[#E0F2FE] text-[#0369A1] shadow-sm active:bg-[#0284C7] active:text-white touch-none select-none"
      >
        <ArrowUp className="h-5 w-5" />
      </button>
      <div />
      <button
        type="button"
        aria-label="左"
        onPointerDown={press('ArrowLeft')}
        onPointerUp={release('ArrowLeft')}
        onPointerLeave={release('ArrowLeft')}
        onPointerCancel={release('ArrowLeft')}
        className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#0284C7] bg-[#E0F2FE] text-[#0369A1] shadow-sm active:bg-[#0284C7] active:text-white touch-none select-none"
      >
        <ArrowLeft className="h-5 w-5" />
      </button>
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#CBD5E1]/70 bg-[#F8FAFC] text-[10px] font-black text-[#64748B]">
        移動
      </div>
      <button
        type="button"
        aria-label="右"
        onPointerDown={press('ArrowRight')}
        onPointerUp={release('ArrowRight')}
        onPointerLeave={release('ArrowRight')}
        onPointerCancel={release('ArrowRight')}
        className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#0284C7] bg-[#E0F2FE] text-[#0369A1] shadow-sm active:bg-[#0284C7] active:text-white touch-none select-none"
      >
        <ArrowRight className="h-5 w-5" />
      </button>
      <div />
      <button
        type="button"
        aria-label="下"
        onPointerDown={press('ArrowDown')}
        onPointerUp={release('ArrowDown')}
        onPointerLeave={release('ArrowDown')}
        onPointerCancel={release('ArrowDown')}
        className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#0284C7] bg-[#E0F2FE] text-[#0369A1] shadow-sm active:bg-[#0284C7] active:text-white touch-none select-none"
      >
        <ArrowDown className="h-5 w-5" />
      </button>
      <div />
    </div>
  );
};
