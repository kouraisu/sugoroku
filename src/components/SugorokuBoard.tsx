import React from 'react';
import {
  Coins,
  Flag,
  Gamepad2,
  Gift,
  HelpCircle,
  Play,
  Shield,
  Sparkles,
  Store,
  Swords,
  Zap,
} from 'lucide-react';
import { CHARACTERS, ITEMS, TILE_STYLE_META } from '../game/boardData';
import { BOARD_TABLE_BG, CHARACTER_AVATARS } from '../game/assets';
import { BoardCourse, BoardTile, ItemId, PlayerState, TurnPhase } from '../game/types';

interface SugorokuBoardProps {
  course: BoardCourse;
  players: PlayerState[];
  currentPlayerIndex: number;
  turnNumber: number;
  phase: TurnPhase;
  diceValues: number[];
  diceBonus: number;
  statusMessage: string;
  onRollDice: () => void;
  onUseItem: (itemId: ItemId) => void;
}

function renderTileIcon(tile: BoardTile) {
  const cls = 'h-3.5 w-3.5 md:h-4 md:w-4';
  switch (tile.type) {
    case 'start':
      return <Play className={cls} />;
    case 'plus':
      return <Coins className={cls} />;
    case 'minus':
      return <Zap className={cls} />;
    case 'minigame':
      return <Gamepad2 className={cls} />;
    case 'item':
      return <Gift className={cls} />;
    case 'event':
      return <Sparkles className={cls} />;
    case 'shop':
      return <Store className={cls} />;
    case 'warp':
      return <HelpCircle className={cls} />;
    case 'duel':
      return <Swords className={cls} />;
    case 'goal':
      return <Flag className={cls} />;
  }
}

function DiceFace({ value, rolling }: { value: number; rolling: boolean }) {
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
      className={`h-14 w-14 md:h-16 md:w-16 drop-shadow-sm ${rolling ? 'animate-dice-tumble' : ''}`}
      aria-label={`サイコロの目 ${value}`}
    >
      <rect x="4" y="4" width="92" height="92" rx="18" fill="#FFFDF8" stroke="#1F2421" strokeWidth="5" />
      <rect x="10" y="10" width="80" height="80" rx="13" fill="#FFF7E6" />
      {pips.map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={value === 1 ? 13 : 8.5}
          fill={value === 1 ? '#D9381E' : '#1F2421'}
        />
      ))}
    </svg>
  );
}

export const SugorokuBoard: React.FC<SugorokuBoardProps> = ({
  course,
  players,
  currentPlayerIndex,
  turnNumber,
  phase,
  diceValues,
  diceBonus,
  statusMessage,
  onRollDice,
  onUseItem,
}) => {
  const activePlayer = players[currentPlayerIndex];
  const canHumanRoll = !activePlayer.isCpu && phase === 'ready';

  // Compute edges for SVG connecting lines
  const edges: { from: BoardTile; to: BoardTile; isBranch: boolean }[] = [];
  for (const tile of course.tiles) {
    tile.nextIds.forEach((nextId, idx) => {
      const target = course.tiles.find((t) => t.id === nextId);
      if (target) {
        edges.push({ from: tile, to: target, isBranch: idx > 0 || tile.id >= 25 });
      }
    });
  }

  return (
    <div className="relative flex-1 flex flex-col gap-3 p-3 md:p-5 overflow-hidden">
      {/* Top Player Standings Strip */}
      <section
        aria-label="プレイヤー状況"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0"
      >
        {players.map((player, idx) => {
          const meta = CHARACTERS[player.characterId];
          const isTurn = idx === currentPlayerIndex;
          const tile = course.tiles.find((t) => t.id === player.tileId);
          return (
            <div
              key={player.id}
              data-testid={`player-card-${player.id}`}
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 transition-all ${
                isTurn
                  ? 'border-[#D9381E] bg-[#FFFDF8] shadow-sm ring-2 ring-[#D9381E]/25'
                  : 'border-[#1F2421]/12 bg-white/90'
              }`}
            >
              <div className="relative shrink-0">
                <img
                  src={CHARACTER_AVATARS[player.characterId]}
                  alt={player.name}
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-full object-cover border-2"
                  style={{ borderColor: meta.color }}
                />
                {player.shielded && (
                  <span
                    title="厄除けお守り発動中"
                    className="absolute -bottom-1 -right-1 rounded-full bg-[#2E7D5B] p-0.5 text-white"
                  >
                    <Shield className="h-3 w-3" />
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-sm font-bold text-[#1F2421]">
                    {player.name}
                    {player.isCpu ? ' (CPU)' : ''}
                  </span>
                  {isTurn && (
                    <span className="text-[11px] font-black text-[#D9381E] whitespace-nowrap">
                      手番
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-2.5 text-xs text-[#57605A] font-num">
                  <span className="font-bold text-[#B46218]">★{player.stars}</span>
                  <span className="font-bold text-[#1F2421]">{player.coins}枚</span>
                  <span className="truncate text-[11px]">
                    {tile ? `${tile.label}` : ''}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Center Sugoroku Tabletop Mat */}
      <section
        aria-label="すごろく盤面"
        className="relative flex-1 min-h-[420px] flex rounded-2xl border-2 border-[#C7A97E] bg-[#EADBC8] shadow-inner overflow-x-auto overflow-y-hidden"
      >
        <div className="relative flex-1 min-h-[420px] min-w-[700px] md:min-w-0">
          <img
            src={BOARD_TABLE_BG}
            alt="木目と和紙のすごろく盤面"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover pointer-events-none select-none"
          />

          {/* Course Label & Turn Readout */}
          <div className="absolute left-4 top-3 z-10 flex items-center gap-2 text-xs font-bold text-[#4A3B28]/85">
            <span>{course.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-num">{turnNumber}ターン目</span>
          </div>

          {/* SVG Track Connections */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full pointer-events-none"
          >
            {edges.map(({ from, to, isBranch }, idx) => (
              <line
                key={idx}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={isBranch ? '#1D4E89' : '#8C6D46'}
                strokeWidth={isBranch ? '0.65' : '0.85'}
                strokeDasharray={isBranch ? '1.6 1.2' : undefined}
                strokeLinecap="round"
                opacity={0.75}
              />
            ))}
            {/* Warp shortcut visual curve */}
            {course.tiles
              .filter((t) => t.type === 'warp' && t.warpToId !== undefined)
              .map((warpTile) => {
                const dest = course.tiles.find((t) => t.id === warpTile.warpToId);
                if (!dest) return null;
                const mx = (warpTile.x + dest.x) / 2;
                const my = Math.min(warpTile.y, dest.y) - 10;
                return (
                  <path
                    key={`warp-${warpTile.id}`}
                    d={`M ${warpTile.x} ${warpTile.y} Q ${mx} ${my} ${dest.x} ${dest.y}`}
                    fill="none"
                    stroke="#0E7490"
                    strokeWidth="0.6"
                    strokeDasharray="1 1.2"
                    opacity={0.7}
                  />
                );
              })}
          </svg>

          {/* Board Tiles */}
          {course.tiles.map((tile) => {
            const style = TILE_STYLE_META[tile.type];
            const isOccupiedByCurrent = activePlayer.tileId === tile.id;
            const isGoal = tile.type === 'goal';
            return (
              <div
                key={tile.id}
                data-tile-id={tile.id}
                style={{
                  left: `${tile.x}%`,
                  top: `${tile.y}%`,
                  backgroundColor: style.bg,
                  borderColor: style.border,
                  color: style.text,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center rounded-xl border-2 shadow-sm transition-transform select-none ${
                  isGoal
                    ? 'h-14 w-16 md:h-16 md:w-20 z-10 font-black'
                    : 'h-11 w-12 md:h-13 md:w-14'
                } ${isOccupiedByCurrent ? 'ring-2 ring-[#D9381E] ring-offset-1 scale-105 z-10' : ''}`}
                title={`${style.name}: ${tile.label}`}
              >
                <div className="flex items-center justify-center">{renderTileIcon(tile)}</div>
                <span className="mt-0.5 text-[10px] md:text-[11px] font-bold leading-none whitespace-nowrap">
                  {tile.label}
                </span>
              </div>
            );
          })}

          {/* Player Pawns */}
          {players.map((player, idx) => {
            const tile = course.tiles.find((t) => t.id === player.tileId) ?? course.tiles[0];
            const meta = CHARACTERS[player.characterId];
            const sameTilePlayers = players.filter((p) => p.tileId === player.tileId);
            const posInGroup = sameTilePlayers.findIndex((p) => p.id === player.id);
            const offsets = [
              { dx: -2.0, dy: -3.2 },
              { dx: 2.0, dy: -3.2 },
              { dx: -2.0, dy: 2.2 },
              { dx: 2.0, dy: 2.2 },
            ];
            const offset =
              sameTilePlayers.length > 1
                ? offsets[posInGroup] || { dx: 0, dy: 0 }
                : { dx: 0, dy: -1.6 };
            const isTurn = idx === currentPlayerIndex;

            return (
              <div
                key={`pawn-${player.id}`}
                data-testid={`pawn-${player.id}`}
                style={{
                  left: `${tile.x + offset.dx}%`,
                  top: `${tile.y + offset.dy}%`,
                  borderColor: meta.color,
                  zIndex: isTurn ? 30 : 20 + idx,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] bg-white shadow-md transition-all duration-300 ${
                  isTurn ? 'h-10 w-10 md:h-11 md:w-11 scale-110' : 'h-8 w-8 md:h-9 md:w-9'
                } ${isTurn && phase === 'moving' ? 'animate-pawn-hop' : ''}`}
              >
                <img
                  src={CHARACTER_AVATARS[player.characterId]}
                  alt={`${player.name}のコマ`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full rounded-full object-cover"
                />
                {isTurn && (
                  <span
                    className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded bg-[#D9381E] px-1 text-[9px] font-black text-white shadow whitespace-nowrap"
                  >
                    ▼
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Unified Bottom Action Dock */}
      <section
        aria-label="アクションバー"
        className="shrink-0 rounded-2xl border border-[#1F2421]/15 bg-[#FFFDF8] px-4 py-3 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3"
      >
        {/* Status Message & Active Buffs */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-[#57605A]">
            <span className="font-bold text-[#1F2421]">{activePlayer.name} のターン</span>
            {activePlayer.activeDoubleDice && (
              <span className="font-bold text-[#1D4E89]">· ダブルサイコロ発動中</span>
            )}
            {activePlayer.activePowerBonus > 0 && (
              <span className="font-bold text-[#2E7D5B]">· 出目+{activePlayer.activePowerBonus}発動中</span>
            )}
          </div>
          <p className="mt-0.5 text-sm md:text-base font-bold text-[#1F2421] truncate" data-testid="board-status">
            {statusMessage}
          </p>
        </div>

        {/* Usable Items Strip (for Human ready turn) */}
        {canHumanRoll && activePlayer.items.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold text-[#57605A] mr-1">道具:</span>
            {activePlayer.items.map((itemId, idx) => {
              const item = ITEMS[itemId];
              return (
                <button
                  key={`${itemId}-${idx}`}
                  type="button"
                  onClick={() => onUseItem(itemId)}
                  title={item.description}
                  className="rounded-lg border border-[#C98A18]/40 bg-[#FEF6E4] px-2.5 py-1.5 text-xs font-bold text-[#8A5B06] transition-colors hover:bg-[#FDEBC2] whitespace-nowrap"
                >
                  {item.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Dice Readout & Roll CTA */}
        <div className="flex items-center justify-end gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {diceValues.map((val, idx) => (
              <DiceFace key={idx} value={val} rolling={phase === 'rolling'} />
            ))}
            {diceBonus > 0 && (
              <span className="font-num text-sm font-black text-[#2E7D5B]">+{diceBonus}</span>
            )}
          </div>

          <button
            type="button"
            data-testid="roll-dice-btn"
            disabled={!canHumanRoll}
            onClick={onRollDice}
            className={`rounded-xl px-6 py-3.5 font-display text-base font-black transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F2421] ${
              canHumanRoll
                ? 'bg-[#D9381E] text-white shadow-sm hover:bg-[#C02E16] active:scale-[0.98]'
                : 'bg-[#E5DEC9] text-[#8B8578] cursor-not-allowed'
            }`}
          >
            {activePlayer.isCpu
              ? 'CPU操作中...'
              : phase === 'rolling'
                ? '回転中...'
                : phase === 'moving'
                  ? '移動中...'
                  : 'サイコロを振る'}
          </button>
        </div>
      </section>
    </div>
  );
};
