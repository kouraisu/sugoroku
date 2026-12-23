import React from 'react';
import { Award, Bot, Coins, Crown, Gamepad2, RotateCcw, ShoppingBag, Sparkles, Star, Swords, Trophy, X } from 'lucide-react';
import {
  CHARACTERS,
  CPU_DIFFICULTY_META,
  CPU_DIFFICULTY_ORDER,
  ITEMS,
  MINIGAME_CATALOG,
  WIN_RULE_META,
} from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import { getMobileControlsHint, useControlMode } from '../game/controlMode';
import { ControlModeToggle } from './ControlModeToggle';
import { isSequentialIndividualGame, isSharedMultiplayerGame } from './minigames/shared/sharedTypes';
import { STAR_SHOP_PRICE } from '../game/rules';
import {
  BoardTile,
  CpuDifficulty,
  DuelStake,
  EventOutcome,
  FinalRankingEntry,
  ItemId,
  MiniGameId,
  PlayerState,
  WinRuleMode,
} from '../game/types';

export const PauseModal: React.FC<{
  cpuDifficulty: CpuDifficulty;
  onChangeCpuDifficulty: (diff: CpuDifficulty) => void;
  onResume: () => void;
  onRestart: () => void;
  onOpenArcade: () => void;
  onBackToTitle: () => void;
}> = ({ cpuDifficulty, onChangeCpuDifficulty, onResume, onRestart, onOpenArcade, onBackToTitle }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-label="一時停止メニュー"
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-2.5 sm:p-4"
  >
    <div className="w-full max-w-sm max-h-[92dvh] mobile-scroll rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-4 sm:p-6 shadow-xl space-y-4">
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
      <div className="rounded-xl border border-[#1F2421]/12 bg-white p-3 space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs font-black text-[#0284C7]">
          <Bot className="h-3.5 w-3.5" />
          <span>CPUの強さ（途中変更OK）</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {CPU_DIFFICULTY_ORDER.map((diff) => {
            const active = cpuDifficulty === diff;
            return (
              <button
                key={diff}
                type="button"
                onClick={() => onChangeCpuDifficulty(diff)}
                className={`rounded-lg py-1.5 text-xs font-black transition-colors ${
                  active
                    ? diff === 'hard'
                      ? 'bg-[#FF4757] text-white'
                      : diff === 'easy'
                        ? 'bg-[#10B981] text-white'
                        : 'bg-[#0EA5E9] text-white'
                    : 'bg-[#F1F5F9] text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {CPU_DIFFICULTY_META[diff].label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex items-center justify-between rounded-xl border border-[#1F2421]/12 bg-white px-3 py-2.5">
        <span className="text-xs font-black text-[#1F2421]">操作モード</span>
        <ControlModeToggle compact />
      </div>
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
    className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-2.5 sm:p-4"
  >
    <div className="w-full max-w-md max-h-[92dvh] mobile-scroll rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-4 sm:p-6 shadow-xl space-y-4">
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
              className="w-full min-h-[52px] text-left rounded-xl border border-[#1F2421]/15 bg-white px-4 py-3.5 font-bold text-[#1F2421] transition-colors hover:border-[#D9381E] hover:bg-[#FEF2EE]"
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
  starSoldOut?: boolean;
  isMandatoryStop?: boolean;
  remainingSteps?: number;
  onBuy: (itemId: ItemId) => void;
  onBuyStar: () => void;
  onClose: () => void;
}> = ({ player, starSoldOut = false, isMandatoryStop = false, remainingSteps = 0, onBuy, onBuyStar, onClose }) => {
  const itemList = Object.values(ITEMS);
  const canBuyStar = !starSoldOut && player.coins >= STAR_SHOP_PRICE;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isMandatoryStop ? '必ず停車・大売店' : 'お祭り道具屋'}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-2.5 sm:p-4"
    >
      <div className="w-full max-w-lg max-h-[92dvh] mobile-scroll rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-4 sm:p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div>
            {isMandatoryStop && (
              <div className="text-[11px] font-black text-[#C2410C]">
                必ず停車！通過ショップ{remainingSteps > 0 ? ` · 残り ${remainingSteps} マス` : ''}
              </div>
            )}
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-[#C46218]" />
              <h2 className="font-display text-xl font-black text-[#1F2421]">
                {isMandatoryStop ? 'お祭り大売店' : 'お祭り道具屋'}
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-sm font-black text-[#B46218] font-num">
            <Coins className="h-4 w-4" />
            <span>所持: {player.coins} 枚</span>
          </div>
        </div>
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border-2 px-3.5 py-2.5 ${
            starSoldOut
              ? 'border-[#CBD5E1] bg-[#F1F5F9]'
              : 'border-[#D99B26] bg-[#FEF6E4]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Star
              className={`h-5 w-5 shrink-0 ${
                starSoldOut
                  ? 'text-[#94A3B8] fill-[#CBD5E1]'
                  : 'text-[#D99B26] fill-[#FACC15]'
              }`}
            />
            <div className="min-w-0">
              <div
                className={`text-sm font-black ${
                  starSoldOut ? 'text-[#64748B]' : 'text-[#8A5B06]'
                }`}
              >
                お祭りスター (★+1){' '}
                <span className="text-[11px] font-bold">· 1来店1個限定</span>
              </div>
              <div
                className={`text-[11px] font-bold ${
                  starSoldOut ? 'text-[#64748B]' : 'text-[#8A5B06]/85'
                }`}
              >
                {starSoldOut
                  ? '今回の来店分は交換済みです'
                  : '道具枠を使わず1個まで交換OK！勝利の決め手に'}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={!canBuyStar}
            onClick={onBuyStar}
            className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-black font-num whitespace-nowrap ${
              canBuyStar
                ? 'bg-[#D99B26] text-white hover:bg-[#B47D12]'
                : 'bg-[#E5DEC9] text-[#8B8578] cursor-not-allowed'
            }`}
          >
            {starSoldOut ? '交換済み' : `${STAR_SHOP_PRICE}枚で交換`}
          </button>
        </div>
        <p className="text-xs text-[#57605A]">
          道具は最大3つまで持てます（現在 {player.items.length}/3 個）。
        </p>
        <div className="space-y-2 max-h-[280px] mobile-scroll pr-1">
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
            {remainingSteps > 0 ? `残りの ${remainingSteps} マスへ進む` : '店を出る'}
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
    className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-2.5 sm:p-4"
  >
    <div className="w-full max-w-md max-h-[92dvh] mobile-scroll rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-4 sm:p-6 shadow-xl space-y-4">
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
  winRule: WinRuleMode;
  onPlayAgain: () => void;
  onBackToTitle: () => void;
}> = ({ rankings, winRule, onPlayAgain, onBackToTitle }) => {
  const winner = rankings[0];
  const ruleMeta = WIN_RULE_META[winRule];
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="最終結果発表"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 sm:p-4"
    >
      <div className="w-full max-w-xl max-h-[92dvh] mobile-scroll rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-4 sm:p-6 shadow-2xl space-y-5">
        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center gap-2">
            <span className={`rounded-lg border px-2 py-0.5 text-[11px] font-black ${ruleMeta.badgeClass}`}>
              ルール: {ruleMeta.label}
            </span>
          </div>
          <div className="flex items-center justify-center gap-1.5 text-sm font-bold text-[#B46218]">
            <Crown className="h-5 w-5" />
            <span>大祭典 優勝発表</span>
          </div>
          <h2 className="font-display text-3xl font-black text-[#1F2421]">
            {winner.player.name} の勝利！
          </h2>
          <p className="text-xs text-[#57605A]">
            {winRule === 'goal_race'
              ? '一番にゴールへ到達したプレイヤーの完全勝利！'
              : winRule === 'star_target'
                ? 'いち早く★を3コ集めたプレイヤーが優勝！'
                : '基本★ ＋ ゴール★1(+30枚) ＋ ミニゲーム王★1 ＋ コイン王★1 の合計順位'}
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
                    <div className="text-[11px] text-[#57605A] flex items-center gap-1.5 flex-wrap font-num">
                      {winRule === 'star_goal' && (
                        <>
                          <span>基本★{entry.baseStars}</span>
                          {entry.goalBonusStars > 0 && (
                            <span className="text-[#D9381E] font-bold">ゴール★+1</span>
                          )}
                          {entry.isMinigameKing && (
                            <span className="text-[#1D4E89] font-bold">ミニ王★+1</span>
                          )}
                          {entry.isCoinKing && (
                            <span className="text-[#B46218] font-bold">金王★+1</span>
                          )}
                        </>
                      )}
                      {winRule === 'goal_race' && (
                        <span>
                          {entry.player.finishedOrder === 1
                            ? 'ゴール到達！'
                            : `到達マス ${entry.player.tileId}`}
                        </span>
                      )}
                      {winRule === 'star_target' && (
                        <span>ミニゲーム {entry.player.minigameWins}勝 · マス {entry.player.tileId}</span>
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
  onSelectMiniGame: (id: MiniGameId, shared?: boolean) => void;
  onClose: () => void;
}> = ({ onSelectMiniGame, onClose }) => {
  const { isMobileMode } = useControlMode();
  const [practiceShared, setPracticeShared] = React.useState(true);
  const [teamFilter, setTeamFilter] = React.useState<'all' | 'team'>('all');
  const visibleGames = teamFilter === 'team' ? MINIGAME_CATALOG.filter((m) => Boolean(m.teamMode)) : MINIGAME_CATALOG;
  return (
  <div
    role="dialog"
    aria-modal="true"
    aria-label="ミニゲーム図鑑・フリープレイ"
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4"
  >
    <div className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-3.5 sm:p-6 shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 pb-3 sm:pb-4 border-b border-[#1F2421]/10 shrink-0">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D4E89]">
            <Award className="h-4 w-4" />
            <span>全{MINIGAME_CATALOG.length}種類収録（2vs2・1vs3あり）· いつでも練習プレイ可能</span>
          </div>
          <h2 className="font-display text-2xl font-black text-[#1F2421]">ミニゲーム図鑑</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="種別フィルタ"
            className="inline-flex items-center rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-0.5"
          >
            <button
              type="button"
              data-testid="catalog-filter-all"
              onClick={() => setTeamFilter('all')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-black transition-colors cursor-pointer ${
                teamFilter === 'all' ? 'bg-[#DC2626] text-white shadow-sm' : 'text-[#DC2626] hover:bg-white'
              }`}
            >
              すべて ({MINIGAME_CATALOG.length})
            </button>
            <button
              type="button"
              data-testid="catalog-filter-team"
              onClick={() => setTeamFilter('team')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-black transition-colors cursor-pointer ${
                teamFilter === 'team' ? 'bg-[#DC2626] text-white shadow-sm' : 'text-[#DC2626] hover:bg-white'
              }`}
            >
              2vs2・1vs3 (6)
            </button>
          </div>
          <div
            role="group"
            aria-label="練習モード切替"
            className="inline-flex items-center rounded-xl border border-[#0EA5E9]/35 bg-[#F0F9FF] p-0.5"
          >
            <button
              type="button"
              data-testid="catalog-mode-shared"
              onClick={() => setPracticeShared(true)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-black transition-colors cursor-pointer ${
                practiceShared ? 'bg-[#0284C7] text-white shadow-sm' : 'text-[#0284C7] hover:bg-white'
              }`}
            >
              全員参加バトル
            </button>
            <button
              type="button"
              data-testid="catalog-mode-solo"
              onClick={() => setPracticeShared(false)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-black transition-colors cursor-pointer ${
                !practiceShared ? 'bg-[#0284C7] text-white shadow-sm' : 'text-[#0284C7] hover:bg-white'
              }`}
            >
              個人練習
            </button>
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
      </div>

      <div className="mt-3 sm:mt-4 flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 mobile-scroll pr-1 pb-2">
        {visibleGames.map((mg, idx) => (
          <button
            key={mg.id}
            type="button"
            onClick={() => onSelectMiniGame(mg.id, Boolean(mg.teamMode) || (practiceShared && isSharedMultiplayerGame(mg.id)))}
            className="text-left rounded-xl border border-[#1F2421]/15 bg-white p-3.5 sm:p-4 transition-all hover:border-[#D9381E] hover:bg-[#FEF2EE] group"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#57605A] min-w-0">
                <span className="whitespace-nowrap">
                  {String(idx + 1).padStart(2, '0')}. {mg.category} · {mg.durationLabel}
                </span>
                {mg.teamMode ? (
                  <span
                    className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-black ${
                      mg.teamMode === '2v2'
                        ? 'bg-[#FEE2E2] text-[#B91C1C]'
                        : 'bg-[#EDE9FE] text-[#6D28D9]'
                    }`}
                  >
                    {mg.teamMode === '2v2' ? '2 vs 2' : '1 vs 3'}
                  </span>
                ) : isSequentialIndividualGame(mg.id) ? (
                  <span className="shrink-0 whitespace-nowrap rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-black text-[#B45309]">
                    順番に個人戦
                  </span>
                ) : (
                  practiceShared &&
                  isSharedMultiplayerGame(mg.id) && (
                    <span className="shrink-0 whitespace-nowrap rounded bg-[#E0F2FE] px-1.5 py-0.5 text-[10px] font-black text-[#0284C7]">
                      全員参加
                    </span>
                  )
                )}
              </div>
              <span className="shrink-0 text-xs font-black text-[#D9381E] group-hover:underline whitespace-nowrap">
                遊ぶ →
              </span>
            </div>
            <h3 className="mt-1 font-display text-base font-black text-[#1F2421]">
              {mg.title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#57605A]">{mg.subtitle}</p>
            <div className="mt-2 text-[11px] font-medium text-[#1D4E89]">
              操作: {isMobileMode ? getMobileControlsHint(mg.controlsHint) : mg.controlsHint}
            </div>
          </button>
        ))}
      </div>
    </div>
  </div>
  );
};

export const DuelSetupModal: React.FC<{
  challenger: PlayerState;
  players: PlayerState[];
  onStartDuel: (opponentId: number, stake: DuelStake) => void;
}> = ({ challenger, players, onStartDuel }) => {
  const rivals = players.filter((p) => p.id !== challenger.id);
  const [selectedOpponentId, setSelectedOpponentId] = React.useState<number>(
    rivals[0]?.id ?? challenger.id,
  );
  const [stake, setStake] = React.useState<DuelStake>('coins_20');

  const opponent = rivals.find((r) => r.id === selectedOpponentId) ?? rivals[0];
  const canStarDuel = Boolean(opponent && challenger.stars >= 1 && opponent.stars >= 1);

  React.useEffect(() => {
    if (stake === 'star_1' && !canStarDuel) {
      setStake('coins_20');
    }
  }, [canStarDuel, stake]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="タイマン決闘バトル設定"
      data-testid="duel-setup-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 sm:p-4"
    >
      <div className="w-full max-w-md max-h-[92dvh] mobile-scroll rounded-2xl border-2 border-[#7C3AED] bg-[#FFFDF8] p-4 sm:p-6 shadow-2xl space-y-5">
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5F3FF] border border-[#7C3AED]/30 px-2.5 py-0.5 text-xs font-black text-[#6D28D9]">
            <Swords className="h-3.5 w-3.5" />
            <span>タイマン決闘マス！</span>
          </div>
          <h2 className="font-display text-2xl font-black text-[#1F2421]">
            {challenger.name} の決闘相手を選択
          </h2>
          <p className="text-xs text-[#57605A]">
            ランダムに選ばれるミニゲームで1対1対決！勝者が賭け物を総取り！
          </p>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-black text-[#475569]">1. 挑戦する相手</div>
          <div className="grid grid-cols-1 gap-2">
            {rivals.map((r) => {
              const active = r.id === opponent?.id;
              const char = CHARACTERS[r.characterId];
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedOpponentId(r.id)}
                  className={`flex items-center justify-between rounded-xl border-2 px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#7C3AED] bg-[#F5F3FF]'
                      : 'border-[#E2E8F0] bg-white hover:border-[#C4B5FD]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={CHARACTER_AVATARS[r.characterId]}
                      alt={r.name}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 rounded-full object-cover border-2 shrink-0"
                      style={{ borderColor: char.color }}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-black text-[#1F2421] truncate">
                        {r.name}{' '}
                        <span className="text-[11px] font-bold text-[#64748B]">
                          {r.isCpu ? 'CPU' : '人間'}
                        </span>
                      </div>
                      <div className="text-xs font-bold font-num text-[#57605A]">
                        ★{r.stars} · {r.coins}枚
                      </div>
                    </div>
                  </div>
                  {active && (
                    <span className="text-xs font-black text-[#6D28D9] shrink-0">選択中</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-black text-[#475569]">2. 賭け物を選択</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'coins_20', label: '20コイン', sub: '定番勝負', disabled: false },
                { id: 'coins_30', label: '30コイン', sub: '大勝負', disabled: false },
                {
                  id: 'star_1',
                  label: 'スター ★1',
                  sub: canStarDuel ? '一発逆転!' : '双方★1必要',
                  disabled: !canStarDuel,
                },
              ] as const
            ).map((opt) => {
              const active = stake === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => setStake(opt.id)}
                  className={`rounded-xl border-2 px-2 py-2.5 text-center transition-colors ${
                    active
                      ? 'border-[#D99B26] bg-[#FEF6E4] text-[#8A5B06]'
                      : 'border-[#E2E8F0] bg-white text-[#1F2421] hover:border-[#FCD34D]'
                  } disabled:opacity-45 disabled:cursor-not-allowed`}
                >
                  <div className="text-xs font-black">{opt.label}</div>
                  <div className="text-[10px] font-bold text-[#64748B] mt-0.5">{opt.sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          data-testid="duel-start-btn"
          disabled={!opponent}
          onClick={() => opponent && onStartDuel(opponent.id, stake)}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#7C3AED] py-3.5 font-display text-base font-black text-white shadow hover:bg-[#6D28D9] cursor-pointer"
        >
          <Swords className="h-5 w-5" />
          <span>タイマン決闘を開始！</span>
        </button>
      </div>
    </div>
  );
};

