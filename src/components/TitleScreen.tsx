import React from 'react';
import { Volume2, VolumeX, Play, Gamepad2, Users, Bot, User } from 'lucide-react';
import { BOARD_COURSES, CHARACTERS, CHARACTER_ORDER } from '../game/boardData';
import { CHARACTER_AVATARS, TITLE_BG } from '../game/assets';
import { BoardCourseId, PersistedStats, PlayerConfig } from '../game/types';

interface TitleScreenProps {
  courseId: BoardCourseId;
  onSelectCourse: (id: BoardCourseId) => void;
  playerCount: number;
  onChangePlayerCount: (count: number) => void;
  playerConfigs: PlayerConfig[];
  onUpdatePlayerConfig: (index: number, patch: Partial<PlayerConfig>) => void;
  onStartGame: () => void;
  onOpenArcade: () => void;
  muted: boolean;
  onToggleMute: () => void;
  stats: PersistedStats;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  courseId,
  onSelectCourse,
  playerCount,
  onChangePlayerCount,
  playerConfigs,
  onUpdatePlayerConfig,
  onStartGame,
  onOpenArcade,
  muted,
  onToggleMute,
  stats,
}) => {
  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#FBF7EE] text-[#1F2421] flex flex-col justify-between">
      {/* Illustrated Key-Art Backdrop */}
      <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
        <img
          src={TITLE_BG}
          alt="お祭りすごろくの盤面と提灯"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-right opacity-95"
        />
        {/* Soft left scrim so typography sits cleanly over calm negative space */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(251,247,238,0.97) 0%, rgba(251,247,238,0.92) 44%, rgba(251,247,238,0.35) 75%, rgba(251,247,238,0.08) 100%)',
          }}
        />
      </div>

      {/* Top utility mute button */}
      <div className="relative z-10 flex items-center justify-between px-6 pt-5 md:px-10">
        <div className="text-xs font-medium tracking-wide text-[#57605A]">
          {stats.gamesPlayed > 0 ? (
            <span className="font-num">
              対戦記録 {stats.gamesPlayed}回 · ミニゲーム挑戦 {stats.minigamesPlayed}回
              {stats.lastWinnerName ? ` · 前回優勝 ${stats.lastWinnerName}` : ''}
            </span>
          ) : (
            <span>和モダン・お祭りパーティーボードゲーム · ミニゲーム10種収録</span>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'サウンドをオンにする' : 'サウンドをミュートする'}
          className="inline-flex items-center gap-2 rounded-lg border border-[#1F2421]/15 bg-white/90 px-3 py-2 text-xs font-medium text-[#1F2421] shadow-sm transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9381E]"
        >
          {muted ? <VolumeX className="h-4 w-4 text-[#D9381E]" /> : <Volume2 className="h-4 w-4 text-[#2E7D5B]" />}
          <span className="whitespace-nowrap">{muted ? '音オフ' : '音オン'}</span>
        </button>
      </div>

      {/* Main Left-Aligned Setup & Emblem */}
      <main className="relative z-10 mx-auto w-full max-w-7xl px-6 py-4 md:px-10 flex-1 flex items-center">
        <div className="w-full max-w-xl">
          {/* Bespoke Inline SVG Title Emblem */}
          <div className="mb-5">
            <svg
              viewBox="0 0 520 118"
              className="w-full max-w-[490px] h-auto"
              role="img"
              aria-label="大祭典！わくわくすごろくパーティー"
            >
              <rect x="4" y="8" width="512" height="102" rx="14" fill="#FFFDF8" stroke="#1F2421" strokeWidth="3" />
              <rect x="10" y="14" width="500" height="90" rx="10" fill="none" stroke="#D99B26" strokeWidth="1.5" strokeDasharray="6 4" />
              {/* Decorative wooden die badge */}
              <g transform="translate(24, 29)">
                <rect x="0" y="0" width="56" height="56" rx="12" fill="#D9381E" stroke="#1F2421" strokeWidth="2.5" />
                <circle cx="17" cy="17" r="4.5" fill="#FFFDF8" />
                <circle cx="39" cy="17" r="4.5" fill="#FFFDF8" />
                <circle cx="28" cy="28" r="5" fill="#FFD166" />
                <circle cx="17" cy="39" r="4.5" fill="#FFFDF8" />
                <circle cx="39" cy="39" r="4.5" fill="#FFFDF8" />
              </g>
              <text
                x="96"
                y="45"
                fill="#D9381E"
                fontSize="16"
                fontWeight="800"
                fontFamily="'Zen Maru Gothic', 'Noto Sans JP', sans-serif"
                letterSpacing="2"
              >
                サイコロ × 10種のミニゲーム大祭典
              </text>
              <text
                x="95"
                y="84"
                fill="#1F2421"
                fontSize="31"
                fontWeight="900"
                fontFamily="'Zen Maru Gothic', 'Noto Sans JP', sans-serif"
              >
                わくわくすごろくパーティー
              </text>
            </svg>
          </div>

          {/* Setup Card */}
          <section
            aria-label="ゲーム設定"
            className="rounded-2xl border border-[#1F2421]/15 bg-[#FFFDF8]/95 p-5 shadow-md space-y-4"
          >
            {/* Course Selection */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold tracking-wider text-[#57605A]">コース選択</span>
                <span className="text-xs text-[#57605A]">分岐・ショップ・ワープあり</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(['short', 'standard'] as BoardCourseId[]).map((id) => {
                  const course = BOARD_COURSES[id];
                  const active = courseId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectCourse(id)}
                      className={`text-left rounded-xl border px-3.5 py-2.5 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9381E] ${
                        active
                          ? 'border-[#D9381E] bg-[#FEF2EE] shadow-sm'
                          : 'border-[#1F2421]/12 bg-white hover:border-[#1F2421]/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-[#1F2421] truncate">
                          {course.name}
                        </span>
                        <span className="text-xs font-bold text-[#D9381E] whitespace-nowrap">
                          {active ? '選択中' : ''}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#57605A] truncate">{course.subtitle}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Player Count */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#57605A]">
                  <Users className="h-3.5 w-3.5" />
                  参加人数
                </span>
                <div className="inline-flex rounded-lg bg-[#F2ECE0] p-1">
                  {[2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => onChangePlayerCount(count)}
                      className={`rounded-md px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                        playerCount === count
                          ? 'bg-white text-[#1F2421] shadow-sm'
                          : 'text-[#57605A] hover:text-[#1F2421]'
                      }`}
                    >
                      {count}人
                    </button>
                  ))}
                </div>
              </div>

              {/* Player Roster */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Array.from({ length: playerCount }).map((_, idx) => {
                  const cfg = playerConfigs[idx];
                  const charId = CHARACTER_ORDER[idx];
                  const meta = CHARACTERS[charId];
                  return (
                    <div
                      key={charId}
                      className="flex items-center gap-2.5 rounded-xl border border-[#1F2421]/12 bg-white px-2.5 py-2"
                    >
                      <img
                        src={CHARACTER_AVATARS[charId]}
                        alt={meta.name}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 rounded-full object-cover border-2 shrink-0"
                        style={{ borderColor: meta.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <input
                          type="text"
                          value={cfg.name}
                          maxLength={10}
                          aria-label={`プレイヤー${idx + 1}の名前`}
                          onChange={(e) => onUpdatePlayerConfig(idx, { name: e.target.value })}
                          className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-[#1F2421] focus:border-[#1F2421]/25 focus:bg-[#FBF7EE] focus:outline-none"
                        />
                        <div className="text-[11px] text-[#57605A] px-1 truncate">{meta.title}</div>
                      </div>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onUpdatePlayerConfig(idx, { isCpu: !cfg.isCpu })}
                        aria-label={`${cfg.name}の操作タイプ切替`}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                          idx === 0
                            ? 'bg-[#1F2421] text-white cursor-default'
                            : cfg.isCpu
                              ? 'bg-[#F2ECE0] text-[#57605A] hover:bg-[#E7DEC9]'
                              : 'bg-[#1D4E89] text-white hover:bg-[#163B68]'
                        }`}
                      >
                        {cfg.isCpu ? <Bot className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
                        <span>{cfg.isCpu ? 'CPU' : '人間'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Primary Actions */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
              <button
                type="button"
                data-start="true"
                onClick={onStartGame}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D9381E] px-6 py-3.5 font-display text-base font-black text-white shadow-sm transition-transform active:scale-[0.99] hover:bg-[#C02E16] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F2421] whitespace-nowrap"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>すごろくを始める</span>
              </button>
              <button
                type="button"
                onClick={onOpenArcade}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#1F2421]/20 bg-white px-4 py-3.5 text-sm font-bold text-[#1F2421] transition-colors hover:bg-[#F7F1E3] whitespace-nowrap"
              >
                <Gamepad2 className="h-4 w-4 text-[#1D4E89]" />
                <span>ミニゲーム10種を見る</span>
              </button>
            </div>
          </section>
        </div>
      </main>

      {/* Bottom clean single-line control hint */}
      <footer className="relative z-10 px-6 pb-4 md:px-10">
        <p className="text-xs text-[#57605A]">
          Space / Enter 開始 · ボード上 Space でサイコロ · Esc / P ポーズ · M ミュート
        </p>
      </footer>
    </div>
  );
};
