import React, { useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { Check, Copy, Globe, LogIn, LogOut, Play, Users, X } from 'lucide-react';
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
import { BoardCourseId, CharacterId, CpuDifficulty, WinRuleMode } from '../game/types';
import { auth, googleProvider } from '../firebase/config';
import {
  createOnlineRoom,
  joinOnlineRoom,
  normalizeRoomCode,
  startOnlineMatch,
  updateLobbySettings,
  updateMemberProfile,
  type OnlineRoomData,
  type RoomMemberData,
} from '../firebase/onlineRoom';
import { sound } from '../game/sound';

interface OnlineLobbyModalProps {
  user: User | null;
  authReady: boolean;
  defaultCourseId: BoardCourseId;
  defaultWinRule: WinRuleMode;
  defaultCpuDifficulty: CpuDifficulty;
  activeRoom: OnlineRoomData | null;
  members: RoomMemberData[];
  onRoomJoined: (roomId: string) => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

export const OnlineLobbyModal: React.FC<OnlineLobbyModalProps> = ({
  user,
  authReady,
  defaultCourseId,
  defaultWinRule,
  defaultCpuDifficulty,
  activeRoom,
  members,
  onRoomJoined,
  onLeaveRoom,
  onClose,
}) => {
  const [nickname, setNickname] = useState<string>(
    user?.displayName?.slice(0, 12) || 'プレイヤー',
  );
  const [characterId, setCharacterId] = useState<CharacterId>('kitsune');
  const [joinCode, setJoinCode] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const isHost = Boolean(activeRoom && user && activeRoom.hostId === user.uid);
  const myMember = members.find((m) => m.uid === user?.uid) ?? null;

  const formatAuthError = (err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
    switch (code) {
      case 'auth/popup-blocked':
        return 'ブラウザがポップアップをブロックしました。アドレスバーのポップアップ許可をオンにするか、新しいタブで開いて再試行してください。(auth/popup-blocked)';
      case 'auth/popup-closed-by-user':
        return 'ログイン画面が途中で閉じられました。もう一度ボタンを押してGoogleアカウントを選択してください。(auth/popup-closed-by-user)';
      case 'auth/cancelled-popup-request':
        return '前のログイン処理と重なってキャンセルされました。数秒おいてもう一度お試しください。(auth/cancelled-popup-request)';
      case 'auth/unauthorized-domain':
        return `このドメイン（${hostname}）がFirebaseの「承認済みドメイン」に登録されていません。Firebase管理画面 → Authentication → 設定 → 承認済みドメインに追加してください。(auth/unauthorized-domain)`;
      case 'auth/operation-not-allowed':
        return 'FirebaseでGoogleログインがまだ有効になっていません。Firebase管理画面 → Authentication → Sign-in method でGoogleを有効にしてください。(auth/operation-not-allowed)';
      case 'auth/network-request-failed':
        return '通信エラーが発生しました。ネットワーク接続や広告ブロッカーを確認して再試行してください。(auth/network-request-failed)';
      case 'auth/web-storage-unsupported':
        return 'このブラウザ環境ではログイン情報を保存できません。Cookieを有効にするか、通常ブラウザ・新しいタブで開いてください。(auth/web-storage-unsupported)';
      case 'auth/operation-not-supported-in-this-environment':
        return 'この埋め込み画面ではログインポップアップを開けません。下のリンクから新しいタブでアプリを開いてお試しください。(auth/operation-not-supported-in-this-environment)';
      case 'auth/internal-error':
        return '認証処理で内部エラーが発生しました。新しいタブで開き直すか、数秒おいて再試行してください。(auth/internal-error)';
      default: {
        const msg = err instanceof Error ? err.message : String(err);
        return code
          ? `ログインに失敗しました。（${code}）`
          : `ログインに失敗しました。（${msg.slice(0, 80)}）`;
      }
    }
  };

  const handleSignIn = async () => {
    setErrorMsg('');
    setBusy(true);
    let signedInUser: User | null = null;
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      signedInUser = cred.user;
    } catch (err) {
      console.error('Firebase Auth sign-in error:', err);
      setErrorMsg(formatAuthError(err));
      setBusy(false);
      return;
    }

    if (signedInUser?.displayName) {
      setNickname(signedInUser.displayName.slice(0, 12));
    }
    try {
      sound.playSuccess();
    } catch {
      // Audio playback errors must not masquerade as login failures
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async () => {
    if (!user) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const roomId = await createOnlineRoom({
        uid: user.uid,
        displayName: nickname || 'ホスト',
        characterId,
        courseId: defaultCourseId,
        winRule: defaultWinRule,
        cpuDifficulty: defaultCpuDifficulty,
      });
      sound.playCoin();
      onRoomJoined(roomId);
    } catch {
      setErrorMsg('部屋の作成に失敗しました。もう一度お試しください。');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    if (!user) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await joinOnlineRoom({
        roomId: joinCode,
        uid: user.uid,
        displayName: nickname || 'ゲスト',
        characterId,
      });
      if (!res.ok) {
        setErrorMsg(res.reason);
        sound.playFail();
        return;
      }
      sound.playCoin();
      onRoomJoined(res.roomId);
    } catch {
      setErrorMsg('部屋への参加に失敗しました。コードと接続状態を確認してください。');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = async () => {
    if (!activeRoom) return;
    try {
      await navigator.clipboard.writeText(activeRoom.roomId);
      setCopied(true);
      sound.playClick();
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors inside restricted iframes
    }
  };

  const handleStartMatch = async () => {
    if (!activeRoom || !isHost) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await startOnlineMatch(activeRoom.roomId, members);
      sound.playFanfare();
    } catch {
      setErrorMsg('対戦の開始に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="オンライン対戦ルーム"
      data-testid="online-lobby-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 sm:p-4"
    >
      <div className="w-full max-w-lg max-h-[92dvh] mobile-scroll rounded-2xl border-2 border-[#0EA5E9] bg-[#FFFDF8] p-4 sm:p-5 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#1F2421]/10 pb-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#0284C7]">
              <Globe className="h-4 w-4" />
              <span>オンライン対戦 · 友達と部屋コードで同期</span>
            </div>
            <h2 className="mt-0.5 font-display text-2xl font-black text-[#1F2421]">
              {activeRoom ? `ルーム ${activeRoom.roomId}` : 'オンラインロビー'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="rounded-lg border border-[#1F2421]/15 bg-white p-2 text-[#1F2421] hover:bg-[#F2ECE0]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Auth Gate */}
        {!authReady ? (
          <div className="py-8 text-center text-sm font-bold text-[#57605A]">
            接続を確認しています…
          </div>
        ) : !user ? (
          <div className="py-4 text-center space-y-4">
            <p className="text-sm leading-relaxed text-[#475569]">
              オンライン対戦にはGoogleログインが必要です。メールアドレスなどの個人情報は部屋に公開されません。
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleSignIn}
              data-testid="online-google-login-btn"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0284C7] px-6 py-3 font-display text-sm font-black text-white shadow hover:bg-[#0369A1] disabled:opacity-60 cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span>{busy ? 'ログイン画面を開いています…' : 'Googleでログインして始める'}</span>
            </button>
            {typeof window !== 'undefined' && window.self !== window.top && (
              <p className="text-[11px] leading-relaxed text-[#64748B]">
                プレビュー画面でポップアップがブロックされる場合は、
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-[#0284C7] underline hover:text-[#0369A1]"
                >
                  新しいタブでアプリを開く
                </a>
                とログインしやすくなります。
              </p>
            )}
          </div>
        ) : activeRoom ? (
          /* Waiting Room View */
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[#0EA5E9]/40 bg-[#F0F9FF] px-4 py-3">
              <div>
                <div className="text-[11px] font-bold text-[#0369A1]">友達に教える部屋コード</div>
                <div
                  data-testid="online-room-code"
                  className="font-num text-3xl font-black tracking-[0.2em] text-[#0F172A]"
                >
                  {activeRoom.roomId}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0EA5E9]/40 bg-white px-3 py-2 text-xs font-black text-[#0284C7] hover:bg-[#E0F2FE] cursor-pointer"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? 'コピー済' : 'コピー'}</span>
              </button>
            </div>

            {/* Settings (host editable) */}
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-3 space-y-2.5">
              <div className="text-xs font-black text-[#0284C7]">
                対戦ルール {isHost ? '（ホスト設定）' : '（ホストが変更）'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {BOARD_COURSE_ORDER.map((cid) => {
                  const c = BOARD_COURSES[cid];
                  const active = activeRoom.courseId === cid;
                  const accent = c.accentHex ?? '#0EA5E9';
                  return (
                    <button
                      key={cid}
                      type="button"
                      disabled={!isHost}
                      title={c.gimmickSummary ?? c.subtitle}
                      onClick={() => updateLobbySettings(activeRoom.roomId, { courseId: cid })}
                      className={`rounded-lg border px-2 py-1.5 text-left ${
                        active
                          ? 'bg-[#E0F2FE] text-[#0369A1]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                      } disabled:cursor-default`}
                      style={active ? { borderColor: accent } : undefined}
                    >
                      <div className="text-[11px] font-black leading-tight text-[#0F172A] truncate">
                        {c.name}
                      </div>
                      <div className="text-[9px] font-bold leading-tight truncate" style={{ color: accent }}>
                        {c.gimmickTag ?? '標準バランス'}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="grid grid-cols-3 gap-1">
                  {WIN_RULE_ORDER.map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={!isHost}
                      onClick={() => updateLobbySettings(activeRoom.roomId, { winRule: r })}
                      className={`rounded-lg py-1 text-[10px] font-black ${
                        activeRoom.winRule === r
                          ? 'bg-[#0EA5E9] text-white'
                          : 'bg-[#F1F5F9] text-[#475569]'
                      } disabled:cursor-default`}
                    >
                      {WIN_RULE_META[r].shortLabel}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {CPU_DIFFICULTY_ORDER.map((d) => (
                    <button
                      key={d}
                      type="button"
                      disabled={!isHost}
                      onClick={() => updateLobbySettings(activeRoom.roomId, { cpuDifficulty: d })}
                      className={`rounded-lg py-1 text-[10px] font-black ${
                        activeRoom.cpuDifficulty === d
                          ? 'bg-[#FF4757] text-white'
                          : 'bg-[#F1F5F9] text-[#475569]'
                      } disabled:cursor-default`}
                    >
                      {CPU_DIFFICULTY_META[d].label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Members */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-black text-[#475569]">
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" />
                  <span>参加メンバー ({members.length}/4人 · 空席はCPU)</span>
                </span>
              </div>
              <div className="space-y-1.5">
                {members.map((m) => (
                  <div
                    key={m.uid}
                    className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={CHARACTER_AVATARS[m.characterId]}
                        alt={CHARACTERS[m.characterId].name}
                        referrerPolicy="no-referrer"
                        className="h-8 w-8 rounded-full border-2 object-cover shrink-0"
                        style={{ borderColor: CHARACTERS[m.characterId].color }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-black text-[#0F172A] truncate">
                          {m.displayName}{' '}
                          {m.uid === activeRoom.hostId && (
                            <span className="text-[10px] text-[#0284C7]">(ホスト)</span>
                          )}
                        </div>
                        <div className="text-[10px] font-bold text-[#64748B]">
                          {CHARACTERS[m.characterId].name}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-black ${
                        m.ready ? 'text-[#10B981]' : 'text-[#94A3B8]'
                      }`}
                    >
                      {m.ready ? '準備OK' : '準備中'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {myMember && !isHost && (
              <button
                type="button"
                onClick={() =>
                  updateMemberProfile(activeRoom.roomId, myMember.uid, { ready: !myMember.ready })
                }
                className={`w-full rounded-xl py-2.5 text-sm font-black cursor-pointer ${
                  myMember.ready
                    ? 'border border-[#10B981] bg-[#E8F3EE] text-[#1B5E42]'
                    : 'bg-[#0284C7] text-white hover:bg-[#0369A1]'
                }`}
              >
                {myMember.ready ? '準備OK！（クリックで解除）' : '準備OKにする'}
              </button>
            )}

            <div className="flex gap-2 pt-1">
              {isHost ? (
                <button
                  type="button"
                  disabled={busy || members.length < 1}
                  onClick={handleStartMatch}
                  data-testid="online-start-match-btn"
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF4757] py-3 font-display text-sm font-black text-white shadow hover:bg-[#E11D48] disabled:opacity-50 cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>オンライン対戦スタート！</span>
                </button>
              ) : (
                <div className="flex-1 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] py-3 text-center text-xs font-bold text-[#475569]">
                  ホストの開始を待っています…
                </div>
              )}
              <button
                type="button"
                onClick={onLeaveRoom}
                className="rounded-xl border border-[#CBD5E1] bg-white px-4 py-3 text-xs font-bold text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
              >
                退出
              </button>
            </div>
          </div>
        ) : (
          /* Create or Join Form */
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
              <span className="font-bold text-[#334155] truncate">
                ログイン中: {user.displayName || 'Googleユーザー'}
              </span>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#64748B] hover:text-[#0F172A] shrink-0 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>ログアウト</span>
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-black text-[#475569]">
                ニックネーム（部屋に表示）
                <input
                  type="text"
                  value={nickname}
                  maxLength={12}
                  onChange={(e) => setNickname(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-bold text-[#0F172A] focus:border-[#0EA5E9] focus:outline-none"
                />
              </label>

              <div>
                <div className="mb-1 text-xs font-black text-[#475569]">使用キャラ</div>
                <div className="grid grid-cols-4 gap-2">
                  {CHARACTER_ORDER.map((cid) => {
                    const active = characterId === cid;
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => setCharacterId(cid)}
                        className={`flex flex-col items-center gap-1 rounded-xl border-2 p-2 transition-colors cursor-pointer ${
                          active ? 'border-[#0EA5E9] bg-[#E0F2FE]' : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <img
                          src={CHARACTER_AVATARS[cid]}
                          alt={CHARACTERS[cid].name}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 rounded-full object-cover border"
                          style={{ borderColor: CHARACTERS[cid].color }}
                        />
                        <span className="text-[10px] font-black text-[#0F172A]">
                          {CHARACTERS[cid].name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl border border-[#0EA5E9]/30 bg-[#F0F9FF] p-3 space-y-2">
                <div className="text-xs font-black text-[#0369A1]">新しく部屋を作る</div>
                <p className="text-[11px] text-[#475569]">
                  6桁の部屋コードを発行して友達を招待できます。
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreate}
                  data-testid="online-create-room-btn"
                  className="w-full rounded-xl bg-[#FF4757] py-2.5 text-xs font-black text-white shadow hover:bg-[#E11D48] disabled:opacity-50 cursor-pointer"
                >
                  部屋を作成
                </button>
              </div>

              <div className="rounded-xl border border-[#CBD5E1] bg-white p-3 space-y-2">
                <div className="text-xs font-black text-[#0F172A]">コードで参加する</div>
                <input
                  type="text"
                  value={joinCode}
                  placeholder="例: AB3K9P"
                  maxLength={6}
                  onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1.5 text-center font-num text-sm font-black tracking-widest text-[#0F172A] focus:border-[#0EA5E9] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy || joinCode.length !== 6}
                  onClick={handleJoin}
                  data-testid="online-join-room-btn"
                  className="w-full rounded-xl bg-[#0284C7] py-2.5 text-xs font-black text-white shadow hover:bg-[#0369A1] disabled:opacity-50 cursor-pointer"
                >
                  部屋に参加
                </button>
              </div>
            </div>
          </div>
        )}

        {errorMsg && (
          <p className="rounded-xl border border-[#EF4444]/30 bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#B91C1C]">
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
};
