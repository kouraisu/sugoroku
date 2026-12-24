import React, { useState } from 'react';
import { Camera, ChevronDown, ChevronUp, Shield } from 'lucide-react';
import { CHARACTERS, CPU_DIFFICULTY_META, ITEMS, WIN_RULE_META } from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import { getDynamicCourseDiceShift, STAR_TARGET_COUNT } from '../game/rules';
import { BoardCourse, CpuDifficulty, ItemId, PlayerState, TurnPhase, WinRuleMode } from '../game/types';
import { CameraViewMode } from './Sugoroku3DViewport';

interface SugorokuBoardProps {
  course: BoardCourse;
  winRule: WinRuleMode;
  cpuDifficulty: CpuDifficulty;
  cpuSpeed?: 1 | 2 | 4;
  hideCpuSpeed?: boolean;
  isMyOnlineTurn?: boolean;
  players: PlayerState[];
  currentPlayerIndex: number;
  turnNumber: number;
  phase: TurnPhase;
  diceValues: number[];
  diceBonus: number;
  statusMessage: string;
  cameraMode: CameraViewMode;
  onToggleCameraMode: () => void;
  onChangeCpuSpeed?: (speed: 1 | 2 | 4) => void;
  onRollDice: () => void;
  onUseItem: (itemId: ItemId) => void;
}

function DiceFaceBadge({ value, rolling }: { value: number; rolling: boolean }) {
  const pipCoords: Record<number, [number, number][]> = {
    1: [[50, 50]],
    2: [
      [28, 28],
      [72, 72],
    ],
    3: [
      [26, 26],
      [50, 50],
      [74, 74],
    ],
    4: [
      [28, 28],
      [72, 28],
      [28, 72],
      [72, 72],
    ],
    5: [
      [26, 26],
      [74, 26],
      [50, 50],
      [26, 74],
      [74, 74],
    ],
    6: [
      [28, 24],
      [72, 24],
      [28, 50],
      [72, 50],
      [28, 76],
      [72, 76],
    ],
  };
  const pips = pipCoords[value] || pipCoords[1];

  return (
    <svg
      viewBox="0 0 100 100"
      className={`h-11 w-11 md:h-12 md:w-12 drop-shadow-sm shrink-0 ${rolling ? 'animate-dice-tumble' : ''}`}
      aria-label={`サイコロの目 ${value}`}
    >
      <rect x="4" y="4" width="92" height="92" rx="20" fill="#FFFFFF" stroke="#0F172A" strokeWidth="5" />
      <rect x="10" y="10" width="80" height="80" rx="14" fill="#F8FAFC" />
      {pips.map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={value === 1 ? 14 : 9}
          fill={value === 1 ? '#EF4444' : value === 6 ? '#0284C7' : '#0F172A'}
        />
      ))}
    </svg>
  );
}

export const SugorokuBoard: React.FC<SugorokuBoardProps> = ({
  course,
  winRule,
  cpuDifficulty,
  cpuSpeed = 1,
  hideCpuSpeed = false,
  isMyOnlineTurn = true,
  players,
  currentPlayerIndex,
  turnNumber,
  phase,
  diceValues,
  diceBonus,
  statusMessage,
  cameraMode,
  onToggleCameraMode,
  onChangeCpuSpeed,
  onRollDice,
  onUseItem,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const activePlayer = players[currentPlayerIndex];
  const canHumanRoll = !activePlayer.isCpu && phase === 'ready' && isMyOnlineTurn;
  const isWaitingRemoteHuman = !activePlayer.isCpu && phase === 'ready' && !isMyOnlineTurn;
  const showCpuControls = activePlayer.isCpu && phase !== 'minigame_play';
  const starGoalLeft = Math.max(0, STAR_TARGET_COUNT - Math.max(...players.map((p) => p.stars)));
  const dynamicShift = getDynamicCourseDiceShift(course.id, turnNumber);

  return (
    <div className="relative z-10 flex-1 flex flex-col justify-between p-2.5 sm:p-3 md:p-4 pb-[max(0.625rem,env(safe-area-inset-bottom))] pointer-events-none">
      {/* Top Perimeter Standings Bar (compact Wii Party U cards) */}
      <section
        aria-label="プレイヤー状況"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2 max-w-[1380px] w-full mx-auto pointer-events-auto"
      >
        {players.map((player, idx) => {
          const meta = CHARACTERS[player.characterId];
          const isTurn = idx === currentPlayerIndex;
          const tile = course.tiles.find((t) => t.id === player.tileId);
          return (
            <div
              key={player.id}
              data-testid={`player-card-${player.id}`}
              className={`flex items-center gap-2 rounded-2xl border-2 px-3 py-1.5 shadow-md transition-transform ${
                isTurn
                  ? 'animate-fx-turn-glow border-[#FF4757] bg-[#FFFFFF]/95 scale-[1.03]'
                  : 'border-[#0EA5E9]/25 bg-[#FFFFFF]/90'
              }`}
            >
              <div className="relative shrink-0">
                <img
                  src={CHARACTER_AVATARS[player.characterId]}
                  alt={player.name}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-full object-cover border-2"
                  style={{ borderColor: meta.color }}
                />
                {player.shielded && (
                  <span
                    title="厄除けお守り発動中"
                    className="absolute -bottom-1 -right-1 rounded-full bg-[#10B981] p-0.5 text-white"
                  >
                    <Shield className="h-2.5 w-2.5" />
                  </span>
                )}
                {player.inkBlinded && (
                  <span
                    title="タコの墨状態（次の分岐が自動選択）"
                    className="absolute -top-1 -left-1 rounded-full bg-[#0F172A] px-1 text-[9px] font-black leading-tight text-white border border-white"
                  >
                    墨
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs md:text-sm font-black text-[#0F172A]">
                    {player.name}
                    {player.isCpu && <span className="hidden sm:inline"> (CPU)</span>}
                  </span>
                  {isTurn && (
                    <span className="text-[11px] font-black text-[#FF4757] whitespace-nowrap">
                      手番
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs text-[#475569] font-num">
                  <span className="font-black text-[#D97706]">★{player.stars}</span>
                  <span className="font-black text-[#0F172A]">{player.coins}枚</span>
                  <span className="truncate text-[11px] text-[#0284C7] font-bold">
                    {tile ? tile.label : ''}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Unobstructed 3D Center Space (at least 85% clear!) */}
      <div className="flex-1" />

      {/* Collapsible Bottom Wii Party U Control Dock */}
      <div className="w-full max-w-[940px] mx-auto flex flex-col items-center pointer-events-auto">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          aria-expanded={!dockCollapsed}
          aria-label={dockCollapsed ? '操作パネルを表示' : '操作パネルを折りたたむ'}
          className="mb-1 inline-flex items-center gap-1 rounded-t-xl border border-b-0 border-[#0EA5E9]/30 bg-white/90 px-3.5 py-1 min-h-[34px] text-[11px] font-bold text-[#0284C7] shadow-sm hover:bg-white"
        >
          {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span>
            {dockCollapsed
              ? '操作バーを開く'
              : `${course.name} · ${turnNumber}ターン目 · ${WIN_RULE_META[winRule].shortLabel}${
                  winRule === 'star_target' ? `(あと★${starGoalLeft})` : ''
                } · CPU:${CPU_DIFFICULTY_META[cpuDifficulty].label}`}
          </span>
        </button>

        {!dockCollapsed && (
          <section
            aria-label="アクションバー"
            className="w-full rounded-2xl border-2 border-[#0EA5E9]/35 bg-[#FFFFFF]/95 px-4 py-2.5 shadow-xl flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5"
          >
            {/* Status Message & Buffs */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap text-xs text-[#64748B]">
                <span className="font-black text-[#0284C7]">{activePlayer.name} のターン</span>
                {dynamicShift && (
                  <span
                    className={`font-black ${
                      dynamicShift.delta < 0
                        ? 'text-[#DC2626]'
                        : dynamicShift.delta === 0
                          ? 'text-[#475569]'
                          : 'text-[#0284C7]'
                    }`}
                  >
                    · {dynamicShift.label}
                  </span>
                )}
                {activePlayer.inkBlinded && (
                  <span className="font-black text-[#0F172A]">· タコ墨(次分岐自動)</span>
                )}
                {activePlayer.activeDoubleDice && (
                  <span className="font-bold text-[#2563EB]">· ダブルサイコロ発動中</span>
                )}
                {activePlayer.activePowerBonus > 0 && (
                  <span className="font-bold text-[#10B981]">· 出目+{activePlayer.activePowerBonus}発動中</span>
                )}
              </div>
              <p
                className="mt-0.5 text-sm md:text-base font-black text-[#0F172A] truncate"
                data-testid="board-status"
              >
                {statusMessage}
              </p>
            </div>

            {/* Usable Items */}
            {canHumanRoll && activePlayer.items.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-[#64748B] mr-0.5">道具:</span>
                {activePlayer.items.map((itemId, idx) => {
                  const item = ITEMS[itemId];
                  return (
                    <button
                      key={`${itemId}-${idx}`}
                      type="button"
                      onClick={() => onUseItem(itemId)}
                      title={item.description}
                      className="rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7] px-3 py-2 min-h-[42px] text-xs font-black text-[#92400E] transition-colors hover:bg-[#FDE68A] whitespace-nowrap"
                    >
                      {item.name}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Camera View Toggle + Dice & Roll CTA */}
            <div className="flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onToggleCameraMode}
                aria-label="カメラ視点切替 (C)"
                title="カメラ切替 (Cキー)"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0EA5E9]/30 bg-[#F0F9FF] px-3 py-2 text-xs font-black text-[#0284C7] hover:bg-[#E0F2FE] whitespace-nowrap"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{cameraMode === 'follow' ? '追従' : '全体'}</span>
              </button>

              <div className="flex items-center gap-1.5">
                {diceValues.map((val, idx) => (
                  <DiceFaceBadge key={idx} value={val} rolling={phase === 'rolling'} />
                ))}
                {diceBonus > 0 && (
                  <span className="font-num text-sm font-black text-[#10B981]">+{diceBonus}</span>
                )}
              </div>

              {showCpuControls ? (
                hideCpuSpeed ? (
                  <span className="text-xs font-black text-[#0284C7] whitespace-nowrap">
                    CPUの番…
                  </span>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="hidden sm:inline text-xs font-black text-[#0284C7] whitespace-nowrap">
                      CPU速度
                    </span>
                    {onChangeCpuSpeed && (
                      <div className="flex items-center gap-0.5 rounded-xl border border-[#0EA5E9]/30 bg-[#F0F9FF] p-0.5">
                        {([1, 2, 4] as const).map((spd) => (
                          <button
                            key={spd}
                            type="button"
                            data-testid={`board-cpu-speed-${spd}`}
                            onClick={() => onChangeCpuSpeed(spd)}
                            className={`rounded-lg px-2.5 py-2 text-xs font-black transition-colors cursor-pointer ${
                              cpuSpeed === spd
                                ? 'bg-[#0284C7] text-white shadow-sm'
                                : 'text-[#0284C7] hover:bg-white'
                            }`}
                          >
                            {spd}×
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              ) : (
                <button
                  type="button"
                  data-testid="roll-dice-btn"
                  disabled={!canHumanRoll}
                  onClick={onRollDice}
                  className={`rounded-2xl px-5 py-3 font-display text-sm md:text-base font-black transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A] ${
                    canHumanRoll
                      ? 'animate-fx-cta bg-[#FF4757] text-white shadow-md hover:bg-[#E11D48] active:scale-[0.98]'
                      : 'bg-[#E2E8F0] text-[#94A3B8] cursor-not-allowed'
                  }`}
                >
                  {phase === 'rolling'
                    ? '回転中...'
                    : phase === 'moving'
                      ? '移動中...'
                      : isWaitingRemoteHuman
                        ? `${activePlayer.name} の番…`
                        : 'サイコロを振る'}
                </button>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
