import React, { useMemo, useState } from 'react';
import { Award, Play, Trophy, Users, X } from 'lucide-react';
import { CHARACTERS, CHARACTER_ORDER, MINIGAME_CATALOG } from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import { createInitialPlayers, resolveMiniGameRewards, simulateCpuMiniGameScore } from '../game/rules';
import { sound } from '../game/sound';
import { MiniGameId, MiniGameParticipantResult, PlayerState } from '../game/types';
import { MochiMashGame, TimeStopGame, DarumaDropGame } from './minigames/MochiAndTimingGames';
import {
  KobanCatchGame,
  QuickDrawGame,
  SushiMemoryGame,
  KanjiHuntGame,
} from './minigames/ActionAndPuzzleGames';
import {
  ChohanDiceGame,
  TaikoRhythmGame,
  BalloonPumpGame,
} from './minigames/RhythmAndDiceGames';

interface MiniGameModalProps {
  miniGameId: MiniGameId;
  players: PlayerState[];
  isPracticeMode: boolean;
  onCompleteBoardMiniGame: (results: MiniGameParticipantResult[]) => void;
  onClosePractice: () => void;
}

export const MiniGameModal: React.FC<MiniGameModalProps> = ({
  miniGameId,
  players,
  isPracticeMode,
  onCompleteBoardMiniGame,
  onClosePractice,
}) => {
  const meta = MINIGAME_CATALOG.find((m) => m.id === miniGameId) ?? MINIGAME_CATALOG[0];
  const isSharedAllPlayerGame = miniGameId === 'balloon_pump';

  const balloonParticipants = useMemo<PlayerState[]>(() => {
    if (!isPracticeMode) return players;
    const base = createInitialPlayers(
      CHARACTER_ORDER.map((cid, idx) => ({
        name: idx === 0 ? players[0]?.name || 'あなた' : CHARACTERS[cid].name,
        characterId: cid,
        isCpu: idx !== 0,
      })),
    );
    return base;
  }, [isPracticeMode, players]);

  const humanPlayers = isPracticeMode
    ? [players[0]]
    : players.filter((p) => !p.isCpu);

  const [step, setStep] = useState<'intro' | 'playing' | 'results'>('intro');
  const [humanIdx, setHumanIdx] = useState(0);
  const [practiceRunKey, setPracticeRunKey] = useState(0);
  const [scoresByPlayerId, setScoresByPlayerId] = useState<Record<number, number>>({});
  const [finalResults, setFinalResults] = useState<MiniGameParticipantResult[]>([]);

  const currentHuman = humanPlayers[humanIdx] ?? players[0];

  const handleHumanFinish = (score: number) => {
    const updatedScores = {
      ...scoresByPlayerId,
      [currentHuman.id]: score,
    };

    if (humanIdx + 1 < humanPlayers.length) {
      setScoresByPlayerId(updatedScores);
      setHumanIdx(humanIdx + 1);
      setStep('intro');
      return;
    }

    // Fill CPU scores
    if (!isPracticeMode) {
      for (const p of players) {
        if (p.isCpu) {
          updatedScores[p.id] = simulateCpuMiniGameScore(miniGameId);
        }
      }
      const resolved = resolveMiniGameRewards(players, updatedScores);
      setFinalResults(resolved);
    } else {
      setScoresByPlayerId(updatedScores);
    }

    sound.playFanfare();
    setStep('results');
  };

  const handleAllParticipantsFinish = (allScores: Record<number, number>) => {
    const activeRoster = isPracticeMode ? balloonParticipants : players;
    const resolved = resolveMiniGameRewards(activeRoster, allScores);
    setScoresByPlayerId(allScores);
    setFinalResults(resolved);
    sound.playFanfare();
    setStep('results');
  };

  const renderActiveMiniGame = () => {
    const key = `${miniGameId}-${currentHuman.id}-${humanIdx}-${practiceRunKey}`;
    switch (miniGameId) {
      case 'mochi_mash':
        return <MochiMashGame key={key} onFinish={handleHumanFinish} />;
      case 'time_stop':
        return <TimeStopGame key={key} onFinish={handleHumanFinish} />;
      case 'koban_catch':
        return <KobanCatchGame key={key} onFinish={handleHumanFinish} />;
      case 'quick_draw':
        return <QuickDrawGame key={key} onFinish={handleHumanFinish} />;
      case 'sushi_memory':
        return <SushiMemoryGame key={key} onFinish={handleHumanFinish} />;
      case 'daruma_drop':
        return <DarumaDropGame key={key} onFinish={handleHumanFinish} />;
      case 'chohan_dice':
        return <ChohanDiceGame key={key} onFinish={handleHumanFinish} />;
      case 'kanji_hunt':
        return <KanjiHuntGame key={key} onFinish={handleHumanFinish} />;
      case 'taiko_rhythm':
        return <TaikoRhythmGame key={key} onFinish={handleHumanFinish} />;
      case 'balloon_pump':
        return (
          <BalloonPumpGame
            key={`${miniGameId}-shared-${practiceRunKey}`}
            participants={balloonParticipants}
            onFinishAll={handleAllParticipantsFinish}
          />
        );
    }
  };

  const resultRoster = isSharedAllPlayerGame && isPracticeMode ? balloonParticipants : players;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`ミニゲーム: ${meta.title}`}
      data-testid="minigame-modal"
      data-minigame-id={miniGameId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border-2 border-[#1F2421] bg-[#FFFDF8] p-4 md:p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#1F2421]/10">
          <div>
            <div className="text-xs font-bold text-[#1D4E89]">
              {isPracticeMode ? 'フリープレイ' : 'お祭りミニゲーム勝負'} · {meta.category} · {meta.durationLabel}
            </div>
            <h2 className="mt-0.5 font-display text-2xl font-black text-[#1F2421]">
              {meta.title}
            </h2>
          </div>
          {isPracticeMode && (
            <button
              type="button"
              onClick={onClosePractice}
              aria-label="練習を終える"
              className="rounded-lg border border-[#1F2421]/15 bg-white p-2 text-[#1F2421] hover:bg-[#F2ECE0]"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Intro Screen */}
        {step === 'intro' && (
          <div className="py-5 space-y-5 text-center">
            {isSharedAllPlayerGame ? (
              <div className="inline-flex items-center gap-2 rounded-xl border border-[#2E7D5B]/30 bg-[#E8F3EE] px-4 py-2 text-sm font-black text-[#1B5E42]">
                <Users className="h-4 w-4" />
                <span>全員同時参加バトル！（{balloonParticipants.length}人）</span>
              </div>
            ) : (
              !isPracticeMode &&
              humanPlayers.length > 1 && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-[#D9381E]/30 bg-[#FEF2EE] px-4 py-2 text-sm font-black text-[#D9381E]">
                  <span>次は {currentHuman.name} の挑戦！</span>
                </div>
              )
            )}
            <p className="mx-auto max-w-md text-sm md:text-base leading-relaxed text-[#1F2421]">
              {meta.subtitle}
            </p>
            <div className="text-xs font-bold text-[#57605A]">
              操作方法: {meta.controlsHint}
            </div>

            {!isPracticeMode && (
              <div className="text-xs text-[#8A5B06] font-bold">
                1位: +30コイン＆★1 · 2位: +15コイン · 3位: +5コイン
              </div>
            )}

            <button
              type="button"
              data-testid="minigame-start-btn"
              onClick={() => {
                sound.playClick();
                setStep('playing');
              }}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D9381E] px-8 py-3.5 font-display text-base font-black text-white shadow-sm hover:bg-[#C02E16]"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>チャレンジ開始！</span>
            </button>
          </div>
        )}

        {/* Active Gameplay */}
        {step === 'playing' && <div className="pt-4 pb-2">{renderActiveMiniGame()}</div>}

        {/* Results Screen */}
        {step === 'results' && (
          <div className="py-4 space-y-4">
            {isPracticeMode ? (
              <div className="text-center space-y-4 py-2">
                <div className="inline-flex items-center gap-2 text-sm font-bold text-[#B46218]">
                  <Award className="h-5 w-5" />
                  <span>フリープレイ結果</span>
                </div>
                <div className="font-num text-5xl font-black text-[#1F2421]">
                  {scoresByPlayerId[currentHuman.id] ?? 0}
                  <span className="ml-1 text-lg text-[#57605A]">{meta.scoreUnit}</span>
                </div>

                {isSharedAllPlayerGame && finalResults.length > 0 && (
                  <div className="mx-auto max-w-md space-y-1.5 text-left">
                    {finalResults.map((res) => {
                      const p = resultRoster.find((pl) => pl.id === res.playerId);
                      if (!p) return null;
                      const char = CHARACTERS[p.characterId];
                      return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                            res.rank === 1
                              ? 'border-[#D99B26] bg-[#FEF6E4]'
                              : 'border-[#1F2421]/12 bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="font-num text-sm font-black w-7">{res.rank}位</span>
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: char.color }}
                            />
                            <span className="text-sm font-bold text-[#1F2421]">{p.name}</span>
                          </div>
                          <span className="font-num text-sm font-black text-[#1F2421]">
                            {res.score} {meta.scoreUnit}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setScoresByPlayerId({});
                      setFinalResults([]);
                      setPracticeRunKey((k) => k + 1);
                      setStep('playing');
                    }}
                    className="rounded-xl bg-[#D9381E] px-6 py-3 font-display text-sm font-black text-white hover:bg-[#C02E16]"
                  >
                    もう一度挑戦
                  </button>
                  <button
                    type="button"
                    onClick={onClosePractice}
                    className="rounded-xl border border-[#1F2421]/20 bg-white px-6 py-3 text-sm font-bold text-[#1F2421] hover:bg-[#F7F1E3]"
                  >
                    図鑑に戻る
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-center gap-2 text-sm font-black text-[#B46218]">
                  <Trophy className="h-5 w-5" />
                  <span>結果発表！</span>
                </div>
                <div className="space-y-2">
                  {finalResults.map((res) => {
                    const p = resultRoster.find((pl) => pl.id === res.playerId)!;
                    const char = CHARACTERS[p.characterId];
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between rounded-xl border px-4 py-2.5 ${
                          res.rank === 1
                            ? 'border-[#D99B26] bg-[#FEF6E4]'
                            : 'border-[#1F2421]/12 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-num text-base font-black w-8">
                            {res.rank}位
                          </span>
                          <img
                            src={CHARACTER_AVATARS[p.characterId]}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 rounded-full object-cover border-2"
                            style={{ borderColor: char.color }}
                          />
                          <div>
                            <div className="text-sm font-bold text-[#1F2421]">{p.name}</div>
                            <div className="text-xs text-[#57605A] font-num">
                              記録: {res.score} {meta.scoreUnit}
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-num text-sm font-black">
                          <span className="text-[#2E7D5B]">+{res.coinsEarned}枚</span>
                          {res.starEarned > 0 && (
                            <span className="ml-2 text-[#B46218]">★+{res.starEarned}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  data-testid="minigame-return-btn"
                  onClick={() => onCompleteBoardMiniGame(finalResults)}
                  className="w-full rounded-xl bg-[#1F2421] py-3.5 font-display text-base font-black text-white hover:bg-[#343B37]"
                >
                  すごろく盤面へ戻る
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
