import React from 'react';
import { Volume2, VolumeX, Play, Gamepad2, Users, Bot, User } from 'lucide-react';
import { BOARD_COURSES, CHARACTERS, CHARACTER_ORDER } from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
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
    <div className="relative z-10 min-h-screen w-full flex flex-col justify-between pointer-events-none">
      {/* Left soft sky-white scrim so setup stays crisp while right/center 3D island shines */}
      <div
        className="fixed inset-0 pointer-events-none -z-10"
        style={{
          background:
            'linear-gradient(95deg, rgba(240,249,255,0.92) 0%, rgba(240,249,255,0.78) 38%, rgba(240,249,255,0.12) 66%, rgba(240,249,255,0) 100%)',
        }}
      />

      {/* Top utility bar */}
      <div className="flex items-center justify-between px-5 pt-4 md:px-10 pointer-events-auto">
        <div className="rounded-xl bg-white/90 px-3.5 py-1.5 text-xs font-bold text-[#334155] shadow-sm border border-[#0EA5E9]/20">
          {stats.gamesPlayed > 0 ? (
            <span className="font-num">
              対戦記録 {stats.gamesPlayed}回 · ミニゲーム {stats.minigamesPlayed}回
              {stats.lastWinnerName ? ` · 前回優勝 ${stats.lastWinnerName}` : ''}
            </span>
          ) : (
            <span>3Dパーティーすごろく · ミニゲーム10種収録</span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'サウンドをオンにする' : 'サウンドをミュートする'}
          className="inline-flex items-center gap-2 rounded-xl border border-[#0EA5E9]/25 bg-white/95 px-3.5 py-2 text-xs font-bold text-[#0F172A] shadow-sm transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7]"
        >
          {muted ? (
            <VolumeX className="h-4 w-4 text-[#EF4444]" />
          ) : (
            <Volume2 className="h-4 w-4 text-[#10B981]" />
          )}
          <span className="whitespace-nowrap">{muted ? '音オフ' : '音オン'}</span>
        </button>
      </div>

      {/* Main Left-Third Wii Party U Setup Lockup */}
      <main className="mx-auto w-full max-w-[1440px] px-5 py-3 md:px-10 flex-1 flex items-center">
        <div className="w-full max-w-[530px] pointer-events-auto">
          {/* Custom Wii Party U Style Inline SVG Title Emblem */}
          <div className="mb-3.5">
            <svg
              viewBox="0 0 540 120"
              className="w-full max-w-[500px] h-auto drop-shadow-md"
              role="img"
              aria-label="3Dパーティースゴロク！わくわくアイランド"
            >
              <rect
                x="4"
                y="6"
                width="532"
                height="106"
                rx="22"
                fill="#FFFFFF"
                stroke="#0284C7"
                strokeWidth="4"
              />
              <rect
                x="11"
                y="13"
                width="518"
                height="92"
                rx="16"
                fill="#F0F9FF"
                stroke="#38BDF8"
                strokeWidth="2"
              />
              {/* Glossy 3D-style party die icon */}
              <g transform="translate(24, 28)">
                <rect
                  x="0"
                  y="0"
                  width="60"
                  height="60"
                  rx="14"
                  fill="#FF4757"
                  stroke="#0F172A"
                  strokeWidth="3"
                />
                <circle cx="18" cy="18" r="5" fill="#FFFFFF" />
                <circle cx="42" cy="18" r="5" fill="#FFFFFF" />
                <circle cx="30" cy="30" r="6" fill="#FACC15" />
                <circle cx="18" cy="42" r="5" fill="#FFFFFF" />
                <circle cx="42" cy="42" r="5" fill="#FFFFFF" />
              </g>
              <text
                x="100"
                y="45"
                fill="#0284C7"
                fontSize="15"
                fontWeight="900"
                fontFamily="'Zen Maru Gothic', 'Noto Sans JP', sans-serif"
                letterSpacing="1.5"
              >
                みんなでワイワイ！3Dテーブルトップ大冒険
              </text>
              <text
                x="98"
                y="86"
                fill="#0F172A"
                fontSize="31"
                fontWeight="900"
                fontFamily="'Zen Maru Gothic', 'Noto Sans JP', sans-serif"
              >
                わくわくすごろくパーティー
              </text>
            </svg>
          </div>

          {/* Setup Card (solid opaque-friendly rgba white, zero backdrop-blur) */}
          <section
            aria-label="ゲーム設定"
            className="rounded-3xl border-2 border-[#0EA5E9]/35 bg-[#FFFFFF]/95 p-5 shadow-xl space-y-4"
          >
            {/* Course Selection */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-black tracking-wider text-[#0284C7]">
                  ステージ選択（背景で3Dプレビュー中）
                </span>
                <span className="text-xs font-bold text-[#64748B]">分岐・ワープ・屋台あり</span>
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
                      className={`text-left rounded-2xl border-2 px-3.5 py-2.5 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7] ${
                        active
                          ? 'border-[#0EA5E9] bg-[#E0F2FE] shadow-sm'
                          : 'border-[#E2E8F0] bg-white hover:border-[#94A3B8]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-display text-[13px] leading-tight font-black text-[#0F172A]">
                          {course.name}
                        </span>
                        {active && (
                          <span className="shrink-0 text-[11px] font-black text-[#0284C7] whitespace-nowrap">
                            選択中
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-[#475569]">{course.subtitle}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Player Count & Roster */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-black tracking-wider text-[#0284C7]">
                  <Users className="h-3.5 w-3.5" />
                  参加プレイヤー
                </span>
                <div className="inline-flex rounded-xl bg-[#F1F5F9] p-1">
                  {[2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => onChangePlayerCount(count)}
                      className={`rounded-lg px-3 py-1 text-xs font-black transition-colors whitespace-nowrap ${
                        playerCount === count
                          ? 'bg-[#0EA5E9] text-white shadow-sm'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {count}人
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Array.from({ length: playerCount }).map((_, idx) => {
                  const cfg = playerConfigs[idx];
                  const charId = CHARACTER_ORDER[idx];
                  const meta = CHARACTERS[charId];
                  return (
                    <div
                      key={charId}
                      className="flex items-center gap-2.5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2"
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
                          className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-sm font-black text-[#0F172A] focus:border-[#38BDF8] focus:bg-white focus:outline-none"
                        />
                        <div className="text-[11px] font-medium text-[#64748B] px-1 truncate">
                          {meta.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onUpdatePlayerConfig(idx, { isCpu: !cfg.isCpu })}
                        aria-label={`${cfg.name}の操作タイプ切替`}
                        className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-black whitespace-nowrap transition-colors ${
                          idx === 0
                            ? 'bg-[#0F172A] text-white cursor-default'
                            : cfg.isCpu
                              ? 'bg-[#E2E8F0] text-[#475569] hover:bg-[#CBD5E1]'
                              : 'bg-[#0EA5E9] text-white hover:bg-[#0284C7]'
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

            {/* Primary CTA */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
              <button
                type="button"
                data-start="true"
                onClick={onStartGame}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#FF4757] px-6 py-3.5 font-display text-base font-black text-white shadow-md transition-transform active:scale-[0.98] hover:bg-[#E11D48] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A] whitespace-nowrap"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>すごろくを始める</span>
              </button>
              <button
                type="button"
                onClick={onOpenArcade}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-[#0EA5E9]/30 bg-white px-4 py-3.5 text-sm font-black text-[#0284C7] transition-colors hover:bg-[#F0F9FF] whitespace-nowrap"
              >
                <Gamepad2 className="h-4 w-4" />
                <span>ミニゲーム10種</span>
              </button>
            </div>
          </section>
        </div>
      </main>

      {/* Bottom single-line control hint */}
      <footer className="px-6 pb-3.5 md:px-10">
        <p className="inline-block rounded-lg bg-white/85 px-3 py-1 text-xs font-bold text-[#334155]">
          Space / Enter 開始 · ドラッグで3D視点操作 · C カメラ切替 · Esc / P ポーズ · M ミュート
        </p>
      </footer>
    </div>
  );
};
