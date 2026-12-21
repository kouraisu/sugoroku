import React from 'react';
import { Volume2, VolumeX, Play, Gamepad2, Globe, Users, Bot, User, Trophy } from 'lucide-react';
import {
  BOARD_COURSES,
  BOARD_COURSE_ORDER,
  CHARACTERS,
  CHARACTER_ORDER,
  CPU_DIFFICULTY_META,
  CPU_DIFFICULTY_ORDER,
  WIN_RULE_META,
  WIN_RULE_ORDER,
} from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import { useControlMode } from '../game/controlMode';
import { ControlModeToggle } from './ControlModeToggle';
import { BoardCourseId, CpuDifficulty, PersistedStats, PlayerConfig, WinRuleMode } from '../game/types';

interface TitleScreenProps {
  courseId: BoardCourseId;
  onSelectCourse: (id: BoardCourseId) => void;
  winRule: WinRuleMode;
  onSelectWinRule: (rule: WinRuleMode) => void;
  cpuDifficulty: CpuDifficulty;
  onSelectCpuDifficulty: (diff: CpuDifficulty) => void;
  playerCount: number;
  onChangePlayerCount: (count: number) => void;
  playerConfigs: PlayerConfig[];
  onUpdatePlayerConfig: (index: number, patch: Partial<PlayerConfig>) => void;
  onStartGame: () => void;
  onOpenArcade: () => void;
  onOpenOnline: () => void;
  muted: boolean;
  onToggleMute: () => void;
  stats: PersistedStats;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  courseId,
  onSelectCourse,
  winRule,
  onSelectWinRule,
  cpuDifficulty,
  onSelectCpuDifficulty,
  playerCount,
  onChangePlayerCount,
  playerConfigs,
  onUpdatePlayerConfig,
  onStartGame,
  onOpenArcade,
  onOpenOnline,
  muted,
  onToggleMute,
  stats,
}) => {
  const { isMobileMode } = useControlMode();
  return (
    <div className="relative z-10 h-[100dvh] w-full mobile-scroll overflow-x-hidden flex flex-col pointer-events-auto md:pointer-events-none pt-[env(safe-area-inset-top)] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Left soft sky-white scrim so setup stays crisp while right/center 3D island shines */}
      <div
        className="fixed inset-0 pointer-events-none -z-10"
        style={{
          background:
            'linear-gradient(95deg, rgba(240,249,255,0.92) 0%, rgba(240,249,255,0.78) 38%, rgba(240,249,255,0.12) 66%, rgba(240,249,255,0) 100%)',
        }}
      />

      {/* Top utility bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2 sm:px-4 sm:pt-2.5 md:px-8 shrink-0 pointer-events-auto">
        <div className="hidden sm:block rounded-xl bg-white/90 px-3 py-1 text-[11px] font-bold text-[#334155] shadow-sm border border-[#0EA5E9]/20">
          {stats.gamesPlayed > 0 ? (
            <span className="font-num">
              対戦記録 {stats.gamesPlayed}回 · ミニゲーム {stats.minigamesPlayed}回
              {stats.lastWinnerName ? ` · 前回優勝 ${stats.lastWinnerName}` : ''}
            </span>
          ) : (
            <span>3Dパーティーすごろく · ミニゲーム22種収録</span>
          )}
        </div>

        <div className="flex w-full sm:w-auto items-center justify-between sm:justify-end gap-1.5 sm:gap-2">
          <ControlModeToggle compact />
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onOpenOnline}
              data-testid="open-online-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#0EA5E9]/45 bg-[#F0F9FF] px-2.5 sm:px-3 py-1.5 text-xs font-black text-[#0284C7] shadow-sm transition-colors hover:bg-[#E0F2FE] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7] cursor-pointer"
            >
              <Globe className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap sm:hidden">オンライン</span>
              <span className="whitespace-nowrap hidden sm:inline">オンライン対戦</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'サウンドをオンにする' : 'サウンドをミュートする'}
              className="inline-flex items-center gap-1 rounded-xl border border-[#0EA5E9]/25 bg-white/95 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-[#0F172A] shadow-sm transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7]"
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-[#EF4444]" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#10B981]" />
              )}
              <span className="whitespace-nowrap hidden sm:inline">{muted ? '音オフ' : '音オン'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Left-Third Wii Party U Setup Lockup */}
      <main className="mx-auto w-full max-w-[1440px] px-3 py-2 sm:px-4 md:px-8 flex-1 flex items-start md:items-center">
        <div className="w-full max-w-[520px] pointer-events-auto">
          {/* Custom Wii Party U Style Inline SVG Title Emblem */}
          <div className="mb-2">
            <svg
              viewBox="0 0 540 112"
              className="w-full max-w-[430px] h-auto max-h-[82px] drop-shadow-md"
              role="img"
              aria-label="3Dパーティースゴロク！わくわくアイランド"
            >
              <rect
                x="4"
                y="4"
                width="532"
                height="104"
                rx="22"
                fill="#FFFFFF"
                stroke="#0284C7"
                strokeWidth="4"
              />
              <rect
                x="11"
                y="11"
                width="518"
                height="90"
                rx="16"
                fill="#F0F9FF"
                stroke="#38BDF8"
                strokeWidth="2"
              />
              {/* Glossy 3D-style party die icon */}
              <g transform="translate(24, 26)">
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
                y="42"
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
                y="82"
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
            className="rounded-3xl border-2 border-[#0EA5E9]/35 bg-[#FFFFFF]/95 p-3.5 sm:p-4 shadow-xl space-y-2.5 sm:space-y-3"
          >
            {/* Course Selection */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[11px] font-black tracking-wider text-[#0284C7]">
                  <span className="sm:hidden">ステージ選択（全6種）</span>
                  <span className="hidden sm:inline">ステージ選択（全6種・背景3Dプレビュー）</span>
                </span>
                <span className="text-[10px] font-bold text-[#64748B] truncate">
                  {BOARD_COURSES[courseId].gimmickTag ?? '分岐・ワープあり'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {BOARD_COURSE_ORDER.map((id) => {
                  const course = BOARD_COURSES[id];
                  const active = courseId === id;
                  const accent = course.accentHex ?? '#0EA5E9';
                  return (
                    <button
                      key={id}
                      type="button"
                      data-course-id={id}
                      title={course.gimmickSummary ?? course.subtitle}
                      onClick={() => onSelectCourse(id)}
                      className={`text-left rounded-xl border-2 px-2 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7] cursor-pointer ${
                        active
                          ? 'bg-[#F0F9FF] shadow-sm'
                          : 'border-[#E2E8F0] bg-white hover:border-[#94A3B8]'
                      }`}
                      style={active ? { borderColor: accent } : undefined}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-display text-[10px] leading-tight font-black text-[#0F172A] truncate">
                          {course.name}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-1">
                        <span
                          className="text-[9px] font-black leading-tight truncate"
                          style={{ color: accent }}
                        >
                          {course.gimmickTag ?? '標準バランス'}
                        </span>
                        <span className="shrink-0 text-[9px] font-bold text-[#64748B]">
                          {course.tiles.length}マス
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[10px] leading-snug text-[#334155] truncate" title={BOARD_COURSES[courseId].gimmickSummary ?? BOARD_COURSES[courseId].subtitle}>
                {BOARD_COURSES[courseId].gimmickSummary ?? BOARD_COURSES[courseId].subtitle}
              </p>
            </div>

            {/* Win Rule & CPU Difficulty */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <div className="mb-1 flex items-center gap-1 text-[11px] font-black text-[#0284C7]">
                  <Trophy className="h-3.5 w-3.5" />
                  <span>勝ち条件</span>
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#F1F5F9] p-0.5">
                  {WIN_RULE_ORDER.map((rule) => {
                    const active = winRule === rule;
                    return (
                      <button
                        key={rule}
                        type="button"
                        data-win-rule={rule}
                        onClick={() => onSelectWinRule(rule)}
                        title={WIN_RULE_META[rule].summary}
                        className={`rounded-lg py-1 px-1 text-[11px] font-black whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-[#0EA5E9] text-white shadow-sm'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {WIN_RULE_META[rule].shortLabel}
                      </button>
                    );
                  })}
                </div>
                <p
                  className="mt-0.5 text-[10px] leading-snug text-[#475569] truncate"
                  title={WIN_RULE_META[winRule].summary}
                >
                  {WIN_RULE_META[winRule].summary}
                </p>
              </div>

              <div>
                <div className="mb-1 flex items-center gap-1 text-[11px] font-black text-[#0284C7]">
                  <Bot className="h-3.5 w-3.5" />
                  <span>CPUの強さ</span>
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#F1F5F9] p-0.5">
                  {CPU_DIFFICULTY_ORDER.map((diff) => {
                    const active = cpuDifficulty === diff;
                    return (
                      <button
                        key={diff}
                        type="button"
                        data-cpu-diff={diff}
                        onClick={() => onSelectCpuDifficulty(diff)}
                        title={CPU_DIFFICULTY_META[diff].summary}
                        className={`rounded-lg py-1 px-1 text-[11px] font-black whitespace-nowrap transition-colors ${
                          active
                            ? diff === 'hard'
                              ? 'bg-[#FF4757] text-white shadow-sm'
                              : diff === 'easy'
                                ? 'bg-[#10B981] text-white shadow-sm'
                                : 'bg-[#0EA5E9] text-white shadow-sm'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {CPU_DIFFICULTY_META[diff].label}
                      </button>
                    );
                  })}
                </div>
                <p
                  className="mt-0.5 text-[10px] leading-snug text-[#475569] truncate"
                  title={CPU_DIFFICULTY_META[cpuDifficulty].summary}
                >
                  {CPU_DIFFICULTY_META[cpuDifficulty].summary}
                </p>
              </div>
            </div>

            {/* Player Count & Roster */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider text-[#0284C7]">
                  <Users className="h-3.5 w-3.5" />
                  参加プレイヤー
                </span>
                <div className="inline-flex rounded-xl bg-[#F1F5F9] p-0.5">
                  {[2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => onChangePlayerCount(count)}
                      className={`rounded-lg px-2.5 py-0.5 text-xs font-black transition-colors whitespace-nowrap ${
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {Array.from({ length: playerCount }).map((_, idx) => {
                  const cfg = playerConfigs[idx];
                  const charId = CHARACTER_ORDER[idx];
                  const meta = CHARACTERS[charId];
                  return (
                    <div
                      key={charId}
                      className="flex items-center gap-2 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5"
                    >
                      <img
                        src={CHARACTER_AVATARS[charId]}
                        alt={meta.name}
                        referrerPolicy="no-referrer"
                        className="h-8 w-8 rounded-full object-cover border-2 shrink-0"
                        style={{ borderColor: meta.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <input
                          type="text"
                          value={cfg.name}
                          maxLength={10}
                          aria-label={`プレイヤー${idx + 1}の名前`}
                          onChange={(e) => onUpdatePlayerConfig(idx, { name: e.target.value })}
                          className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0 text-xs font-black text-[#0F172A] focus:border-[#38BDF8] focus:bg-white focus:outline-none"
                        />
                        <div className="text-[10px] font-medium text-[#64748B] px-1 truncate">
                          {meta.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onUpdatePlayerConfig(idx, { isCpu: !cfg.isCpu })}
                        aria-label={`${cfg.name}の操作タイプ切替`}
                        className={`inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[11px] font-black whitespace-nowrap transition-colors ${
                          idx === 0
                            ? 'bg-[#0F172A] text-white cursor-default'
                            : cfg.isCpu
                              ? 'bg-[#E2E8F0] text-[#475569] hover:bg-[#CBD5E1]'
                              : 'bg-[#0EA5E9] text-white hover:bg-[#0284C7]'
                        }`}
                      >
                        {cfg.isCpu ? <Bot className="h-3 w-3" /> : <User className="h-3 w-3" />}
                        <span>{cfg.isCpu ? 'CPU' : '人間'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Primary CTA (sticky bottom on mobile so start is always 1 tap away) */}
            <div className="sticky bottom-0 z-10 -mx-3.5 -mb-3.5 mt-1 flex flex-row items-center gap-2 rounded-b-3xl border-t border-[#0EA5E9]/20 bg-white px-3.5 py-2.5 shadow-[0_-6px_14px_rgba(15,23,42,0.08)] sm:static sm:mx-0 sm:mb-0 sm:mt-0 sm:rounded-none sm:border-t-0 sm:bg-transparent sm:px-0 sm:py-0 sm:pt-0.5 sm:shadow-none">
              <button
                type="button"
                data-start="true"
                onClick={onStartGame}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#FF4757] px-4 sm:px-5 py-3 font-display text-base font-black text-white shadow-md transition-colors hover:bg-[#E11D48] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A] whitespace-nowrap cursor-pointer"
              >
                <Play className="h-5 w-5 fill-current shrink-0" />
                <span>すごろくを始める</span>
              </button>
              <button
                type="button"
                onClick={onOpenArcade}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-2xl border-2 border-[#0EA5E9]/30 bg-white px-3.5 sm:px-4 py-3 text-sm font-black text-[#0284C7] transition-colors hover:bg-[#F0F9FF] active:bg-[#E0F2FE] whitespace-nowrap cursor-pointer"
              >
                <Gamepad2 className="h-4 w-4 shrink-0" />
                <span className="sm:hidden">図鑑22種</span>
                <span className="hidden sm:inline">ミニゲーム22種</span>
              </button>
            </div>
          </section>
        </div>
      </main>

      {/* Bottom single-line control hint */}
      <footer className="px-3 sm:px-4 pt-1 pb-2 md:px-8 shrink-0">
        <p className="inline-block rounded-lg bg-white/85 px-3 py-1 text-[11px] font-bold text-[#334155]">
          <span className="sm:hidden">
            {isMobileMode ? 'スマホ操作モード · ' : ''}上下スワイプで設定 · タップして開始
          </span>
          <span className="hidden sm:inline">
            {isMobileMode
              ? 'スマホ操作モード · ボタンをタップして開始 · 指でドラッグして3D視点操作'
              : 'Space / Enter 開始 · ドラッグで3D視点操作 · C カメラ切替 · Esc / P ポーズ · M ミュート'}
          </span>
        </p>
      </footer>
    </div>
  );
};
