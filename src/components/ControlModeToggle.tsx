import React from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { useControlMode } from '../game/controlMode';
import { sound } from '../game/sound';

interface ControlModeToggleProps {
  compact?: boolean;
  className?: string;
}

export const ControlModeToggle: React.FC<ControlModeToggleProps> = ({
  compact = false,
  className = '',
}) => {
  const { controlMode, setControlMode } = useControlMode();

  const handleSelect = (next: 'pc' | 'mobile') => {
    if (next === controlMode) return;
    sound.playClick();
    setControlMode(next);
  };

  return (
    <div
      role="group"
      aria-label="操作モード切り替え"
      data-testid="control-mode-toggle"
      className={`inline-flex items-center rounded-xl border border-[#CBD5E1] bg-white/95 p-0.5 shadow-sm select-none ${className}`}
    >
      <button
        type="button"
        data-testid="control-mode-pc"
        aria-pressed={controlMode === 'pc'}
        onClick={() => handleSelect('pc')}
        className={`inline-flex items-center gap-1 rounded-lg font-black transition-colors cursor-pointer ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        } ${
          controlMode === 'pc'
            ? 'bg-[#0284C7] text-white shadow-sm'
            : 'text-[#475569] hover:bg-[#F1F5F9]'
        }`}
      >
        <Monitor className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        <span>PC</span>
      </button>
      <button
        type="button"
        data-testid="control-mode-mobile"
        aria-pressed={controlMode === 'mobile'}
        onClick={() => handleSelect('mobile')}
        className={`inline-flex items-center gap-1 rounded-lg font-black transition-colors cursor-pointer ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        } ${
          controlMode === 'mobile'
            ? 'bg-[#FF4757] text-white shadow-sm'
            : 'text-[#475569] hover:bg-[#F1F5F9]'
        }`}
      >
        <Smartphone className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        <span>スマホ</span>
      </button>
    </div>
  );
};
