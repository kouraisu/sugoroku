import React from 'react';
import { Award, Coins, Crown, Gamepad2, RotateCcw, ShoppingBag, Sparkles, Trophy, X } from 'lucide-react';
import { CHARACTERS, ITEMS, MINIGAME_CATALOG } from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import {
  BoardTile,
  EventOutcome,
  FinalRankingEntry,
  ItemId,
  MiniGameId,
  PlayerState,
} from '../game/types';

export const PauseModal: React.FC<{
  onResume: () => void;
  onRestart: () => void;
  onOpenArcade: () => void;
  onBackToTitle: () => void;
}> = ({ onResume, onRestart, onOpenArcade, onBackToTitle }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-label="一時停止メニュー"
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
  >
    <div className="w-full max-w-sm rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-6 shadow-xl space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-black text-[#1F2421]">一時停止</h2>
        <button
          type="button"
          onClick={onResume}
          aria-label="ゲームに戻る"
          className="rounded-lg p-1.5 text-[#57605A] hover:bg-[#F2ECE0]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <p className="text-sm text-[#57605A]">
        現在の盤面は保持されています。操作を選んでください。
      </p>
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onResume}
          className="w-full rounded-xl bg-[#D9381E] py-3 font-display text-sm font-black text-white hover:bg-[#C02E16]"
        >
          ゲームに戻る
        </button>
        <button
          type="button"
          onClick={onOpenArcade}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#1F2421]/15 bg-white py-2.5 text-sm font-bold text-[#1F2421] hover:bg-[#F7F1E3]"
        >
          <Gamepad2 className="h-4 w-4 text-[#1D4E89]" />
          <span>ミニゲーム図鑑で練習する</span>
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#1F2421]/15 bg-white py-2.5 text-sm font-bold text-[#1F2421] hover:bg-[#F7F1E3]"
        >
          <RotateCcw className="h-4 w-4" />
          <span>最初からやり直す</span>
        </button>
        <button
          type="button"
          onClick={onBackToTitle}
          className="w-full rounded-xl py-2.5 text-sm font-medium text-[#57605A] hover:text-[#1F2421]"
        >
          タイトル画面へ戻る
        </button>
      </div>
    </div>
  </div>
);

export const BranchChoiceModal: React.FC<{
  player: PlayerState;
  remainingSteps: number;
  forkTile: BoardTile;
  onChoose: (nextTileId: number) => void;
}> = ({ player, remainingSteps, forkTile, onChoose }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-label="分岐ルート選択"
    className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
  >
    <div className="w-full max-w-md rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-6 shadow-xl space-y-4">
      <div>
        <div className="text-xs font-bold text-[#1D4E89]">
          {player.name} · 残り {remainingSteps} マス
        </div>
        <h2 className="mt-1 font-display text-xl font-black text-[#1F2421]">
          どちらの道へ進みますか？
        </h2>
      </div>
      <div className="space-y-2.5">
        {forkTile.nextIds.map((nextId) => {
          const desc = forkTile.branchLabels?.[nextId] || `マス ${nextId} 方面`;
          return (
            <button
              key={nextId}
              type="button"
              onClick={() => onChoose(nextId)}
              className="w-full text-left rounded-xl border border-[#1F2421]/15 bg-white px-4 py-3.5 font-bold text-[#1F2421] transition-colors hover:border-[#D9381E] hover:bg-[#FEF2EE]"
            >
              {desc}
            </button>
          );
        })}
      </div>
    </div>
  </div>
);

export const ShopModal: React.FC<{
  player: PlayerState;
  onBuy: (itemId: ItemId) => void;
  onClose: () => void;
}> = ({ player, onBuy, onClose }) => {
  const itemList = Object.values(ITEMS);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="お祭り道具屋"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-[#C46218]" />
            <h2 className="font-display text-xl font-black text-[#1F2421]">お祭り道具屋</h2>
          </div>
          <div className="flex items-center gap-1.5 text-sm font-black text-[#B46218] font-num">
            <Coins className="h-4 w-4" />
            <span>所持: {player.coins} 枚</span>
          </div>
        </div>
        <p className="text-xs text-[#57605A]">
          最大3つまで道具を持てます（現在 {player.items.length}/3 個）。
        </p>
        <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
          {itemList.map((item) => {
            const affordable = player.coins >= item.price && player.items.length < 3;
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#1F2421]/12 bg-white px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#1F2421]">{item.name}</div>
                  <div className="text-xs text-[#57605A]">{item.description}</div>
                </div>
                <button
                  type="button"
                  disabled={!affordable}
                  onClick={() => onBuy(item.id)}
                  className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-black font-num whitespace-nowrap ${
                    affordable
                      ? 'bg-[#D9381E] text-white hover:bg-[#C02E16]'
                      : 'bg-[#E5DEC9] text-[#8B8578] cursor-not-allowed'
                  }`}
                >
                  {item.price}枚で買う
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#1F2421]/20 bg-white px-5 py-2.5 text-sm font-bold text-[#1F2421] hover:bg-[#F7F1E3]"
          >
            店を出る
          </button>
        </div>
      </div>
    </div>
  );
};

export const TileEventModal: React.FC<{
  player: PlayerState;
  outcome: EventOutcome;
  onConfirm: () => void;
}> = ({ player, outcome, onConfirm }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-label={outcome.title}
    className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
  >
    <div className="w-full max-w-md rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-6 shadow-xl space-y-4">
      <div className="flex items-center gap-2 text-xs font-bold text-[#6D3FA3]">
        <Sparkles className="h-4 w-4" />
        <span>{player.name} のマスイベント</span>
      </div>
      <h2 className="font-display text-2xl font-black text-[#1F2421]">{outcome.title}</h2>
      <p className="text-sm leading-relaxed text-[#57605A]">{outcome.description}</p>
      <div className="flex flex-wrap gap-3 text-sm font-bold font-num">
        {outcome.coinDelta !== 0 && (
          <span className={outcome.coinDelta > 0 ? 'text-[#2E7D5B]' : 'text-[#C93B2B]'}>
            コイン {outcome.coinDelta > 0 ? `+${outcome.coinDelta}` : outcome.coinDelta}枚
          </span>
        )}
        {outcome.starDelta !== 0 && (
          <span className="text-[#B46218]">スター ★+{outcome.starDelta}</span>
        )}
        {outcome.moveDelta !== 0 && (
          <span className="text-[#1D4E89]">+{outcome.moveDelta}マス前進</span>
        )}
        {outcome.grantItem && (
          <span className="text-[#8A5B06]">道具「{ITEMS[outcome.grantItem].name}」獲得</span>
        )}
      </div>
      <button
        type="button"
        onClick={onConfirm}
        className="w-full rounded-xl bg-[#1F2421] py-3 font-display text-sm font-black text-white hover:bg-[#333A36]"
      >
        OK（次へ進む）
      </button>
    </div>
  </div>
);

export const VictoryModal: React.FC<{
  rankings: FinalRankingEntry[];
  onPlayAgain: () => void;
  onBackToTitle: () => void;
}> = ({ rankings, onPlayAgain, onBackToTitle }) => {
  const winner = rankings[0];
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="最終結果発表"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-xl rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-6 shadow-2xl space-y-5">
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[#B46218]">
            <Crown className="h-5 w-5" />
            <span>大祭典 総合優勝</span>
          </div>
          <h2 className="font-display text-3xl font-black text-[#1F2421]">
            {winner.player.name} の勝利！
          </h2>
          <p className="text-xs text-[#57605A]">
            ゴール報酬 (+1★/+50枚) ・ミニゲーム王 (+1★) ・コイン王 (+1★) 加算後の最終順位
          </p>
        </div>

        <div className="space-y-2.5">
          {rankings.map((entry) => {
            const meta = CHARACTERS[entry.player.characterId];
            return (
              <div
                key={entry.player.id}
                className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                  entry.rank === 1
                    ? 'border-[#D99B26] bg-[#FEF6E4]'
                    : 'border-[#1F2421]/12 bg-white'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-num text-lg font-black w-7 text-center text-[#1F2421]">
                    {entry.rank}位
                  </span>
                  <img
                    src={CHARACTER_AVATARS[entry.player.characterId]}
                    alt={entry.player.name}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded-full object-cover border-2 shrink-0"
                    style={{ borderColor: meta.color }}
                  />
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-[#1F2421] truncate">
                      {entry.player.name}
                    </div>
                    <div className="text-[11px] text-[#57605A] flex items-center gap-2 flex-wrap">
                      {entry.goalBonusCoins > 0 && <span>ゴール賞</span>}
                      {entry.isMinigameKing && <span>ミニゲーム王</span>}
                      {entry.isCoinKing && <span>コイン王</span>}
                      {!entry.goalBonusCoins && !entry.isMinigameKing && !entry.isCoinKing && (
                        <span>ミニゲーム {entry.player.minigameWins}勝</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="text-right font-num shrink-0">
                  <div className="text-sm font-black text-[#B46218]">★{entry.totalStars}</div>
                  <div className="text-xs font-bold text-[#1F2421]">{entry.player.coins}枚</div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D9381E] py-3.5 font-display text-base font-black text-white hover:bg-[#C02E16]"
          >
            <Trophy className="h-5 w-5" />
            <span>もう一度遊ぶ</span>
          </button>
          <button
            type="button"
            onClick={onBackToTitle}
            className="rounded-xl border border-[#1F2421]/20 bg-white px-5 py-3.5 text-sm font-bold text-[#1F2421] hover:bg-[#F7F1E3]"
          >
            タイトルへ戻る
          </button>
        </div>
      </div>
    </div>
  );
};

export const MiniGameCatalogModal: React.FC<{
  onSelectMiniGame: (id: MiniGameId) => void;
  onClose: () => void;
}> = ({ onSelectMiniGame, onClose }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-label="ミニゲーム図鑑・フリープレイ"
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
  >
    <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-6 shadow-2xl">
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#1F2421]/10">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D4E89]">
            <Award className="h-4 w-4" />
            <span>全10種類収録 · いつでも練習プレイ可能</span>
          </div>
          <h2 className="font-display text-2xl font-black text-[#1F2421]">ミニゲーム図鑑</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ミニゲーム図鑑を閉じる"
          className="rounded-lg border border-[#1F2421]/15 bg-white p-2 text-[#1F2421] hover:bg-[#F2ECE0]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 overflow-y-auto pr-1">
        {MINIGAME_CATALOG.map((mg, idx) => (
          <button
            key={mg.id}
            type="button"
            onClick={() => onSelectMiniGame(mg.id)}
            className="text-left rounded-xl border border-[#1F2421]/15 bg-white p-4 transition-all hover:border-[#D9381E] hover:bg-[#FEF2EE] group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#57605A]">
                {String(idx + 1).padStart(2, '0')}. {mg.category} · {mg.durationLabel}
              </span>
              <span className="text-xs font-black text-[#D9381E] group-hover:underline whitespace-nowrap">
                遊ぶ →
              </span>
            </div>
            <h3 className="mt-1 font-display text-base font-black text-[#1F2421]">
              {mg.title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#57605A]">{mg.subtitle}</p>
            <div className="mt-2 text-[11px] font-medium text-[#1D4E89]">
              操作: {mg.controlsHint}
            </div>
          </button>
        ))}
      </div>
    </div>
  </div>
);
