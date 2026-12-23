import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dices, Loader2, Play, Sparkles } from 'lucide-react';
import { CHARACTERS } from '../game/boardData';
import { CHARACTER_AVATARS } from '../game/assets';
import { computeTurnOrderFromRolls, rollDie } from '../game/rules';
import { sound } from '../game/sound';
import { PlayerState } from '../game/types';
import {
  LiveMiniGameStateData,
  publishLiveMiniGameState,
  subscribeLiveMiniGameStates,
} from '../firebase/onlineRoom';
import { createSeededRng, hashRoundKeyToSeed } from './minigames/shared/LiveSyncContext';

interface TurnOrderModalProps {
  players: PlayerState[];
  isOnline: boolean;
  roomId?: string;
  roundKey?: string;
  myUid?: string;
  isHost?: boolean;
  onComplete: (orderedPlayers: PlayerState[], rollsByOriginalId: Record<number, number>) => void;
}

const DIE_PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]],
};

const DieFaceSvg: React.FC<{ value: number; spinning?: boolean }> = ({ value, spinning }) => {
  const safe = Math.max(1, Math.min(6, Math.round(value)));
  const pips = DIE_PIPS[safe] ?? DIE_PIPS[1];
  return (
    <svg
      viewBox="0 0 100 100"
      aria-label={`サイコロの目 ${safe}`}
      className={`h-9 w-9 sm:h-10 sm:w-10 rounded-lg border border-[#1F2421]/20 bg-[#FFFDF8] shadow-sm ${
        spinning ? 'animate-spin' : ''
      }`}
    >
      {pips.map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={safe === 1 ? 14 : 10}
          fill={safe === 1 ? '#D9381E' : '#1F2421'}
        />
      ))}
    </svg>
  );
};

export const TurnOrderModal: React.FC<TurnOrderModalProps> = ({
  players,
  isOnline,
  roomId = '',
  roundKey = '',
  myUid = '',
  isHost = true,
  onComplete,
}) => {
  const [rollsBySeat, setRollsBySeat] = useState<Record<number, number>>({});
  const [rollingSeatId, setRollingSeatId] = useState<number | null>(null);
  const [tumbleFace, setTumbleFace] = useState<number>(1);
  const [liveStates, setLiveStates] = useState<LiveMiniGameStateData[]>([]);
  const [finalShown, setFinalShown] = useState(false);
  const [completedSent, setCompletedSent] = useState(false);

  const onlinePlayers = useMemo(
    () => players as (PlayerState & { ownerUid?: string })[],
    [players],
  );
  const tieSeed = useMemo(
    () => (isOnline && roundKey ? hashRoundKeyToSeed(roundKey) : 4219),
    [isOnline, roundKey],
  );

  // Subscribe to online dice rolls via rooms/{roomId}/live
  useEffect(() => {
    if (!isOnline || !roomId || !roundKey) return;
    const unsub = subscribeLiveMiniGameStates(roomId, roundKey, (states) => {
      setLiveStates(states);
    });
    return unsub;
  }, [isOnline, roomId, roundKey]);

  // Apply remote friend rolls from Firestore live state
  useEffect(() => {
    if (!isOnline || liveStates.length === 0) return;
    setRollsBySeat((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const st of liveStates) {
        if (st.roundKey !== roundKey || st.action !== 'order_roll') continue;
        const val = Math.max(1, Math.min(6, Math.round(st.score)));
        if (next[st.seatIndex] === undefined) {
          next[st.seatIndex] = val;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [isOnline, liveStates, roundKey]);

  const humanPlayers = useMemo(
    () =>
      isOnline
        ? onlinePlayers.filter((p) => !p.isCpu && p.ownerUid === myUid)
        : onlinePlayers.filter((p) => !p.isCpu),
    [isOnline, onlinePlayers, myUid],
  );

  const nextUnrolledLocalHuman = useMemo(
    () => humanPlayers.find((p) => rollsBySeat[p.id] === undefined && rollingSeatId !== p.id) ?? null,
    [humanPlayers, rollsBySeat, rollingSeatId],
  );

  const allHumansRolled = useMemo(() => {
    if (isOnline) {
      const onlineHumans = onlinePlayers.filter((p) => !p.isCpu && p.ownerUid);
      return onlineHumans.every((p) => rollsBySeat[p.id] !== undefined);
    }
    return onlinePlayers.filter((p) => !p.isCpu).every((p) => rollsBySeat[p.id] !== undefined);
  }, [isOnline, onlinePlayers, rollsBySeat]);

  const allRolled = useMemo(
    () => onlinePlayers.length > 0 && onlinePlayers.every((p) => rollsBySeat[p.id] !== undefined),
    [onlinePlayers, rollsBySeat],
  );

  const triggerRollForSeat = useCallback(
    (seat: PlayerState & { ownerUid?: string }, forcedValue?: number) => {
      if (rollsBySeat[seat.id] !== undefined || rollingSeatId !== null) return;
      const finalValue = forcedValue ?? rollDie();
      setRollingSeatId(seat.id);
      sound.playDiceTick();

      let tick = 0;
      const interval = window.setInterval(() => {
        tick += 1;
        setTumbleFace(((tick * 3 + seat.id) % 6) + 1);
        if (tick < 6) {
          sound.playDiceTick();
        }
      }, 80);

      window.setTimeout(() => {
        clearInterval(interval);
        sound.playDiceResult(finalValue >= 5);
        setRollingSeatId(null);
        setRollsBySeat((prev) => (prev[seat.id] !== undefined ? prev : { ...prev, [seat.id]: finalValue }));

        if (isOnline && roomId && roundKey && myUid && seat.ownerUid === myUid) {
          void publishLiveMiniGameState({
            roomId,
            uid: myUid,
            seatIndex: seat.id,
            roundKey,
            seq: 1,
            score: finalValue,
            x: 0,
            z: 0,
            flag: 1,
            action: 'order_roll',
          }).catch(() => {});
        }
      }, 520);
    },
    [isOnline, myUid, rollingSeatId, rollsBySeat, roomId, roundKey],
  );

  // Auto-roll CPU seats with deterministic seed (online) so every friend gets the exact same CPU rolls
  useEffect(() => {
    if (!allHumansRolled || allRolled || rollingSeatId !== null) return;
    const nextCpu = onlinePlayers.find((p) => p.isCpu && rollsBySeat[p.id] === undefined);
    if (!nextCpu) return;

    const timer = window.setTimeout(() => {
      const cpuValue = isOnline
        ? rollDie(createSeededRng(tieSeed + nextCpu.id * 97 + 13))
        : rollDie();
      triggerRollForSeat(nextCpu, cpuValue);
    }, 360);
    return () => clearTimeout(timer);
  }, [allHumansRolled, allRolled, isOnline, onlinePlayers, rollingSeatId, rollsBySeat, tieSeed, triggerRollForSeat]);

  const computed = useMemo(
    () => (allRolled ? computeTurnOrderFromRolls(players, rollsBySeat, tieSeed) : null),
    [allRolled, players, rollsBySeat, tieSeed],
  );

  // Reveal final order once everyone rolled, then auto-advance cleanly
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!allRolled || finalShown) return;
    setFinalShown(true);
    sound.playFanfare();
  }, [allRolled, finalShown]);

  useEffect(() => {
    if (!finalShown || !computed || completedSent) return;
    if (isOnline && !isHost) return;
    const timer = window.setTimeout(() => {
      setCompletedSent(true);
      onCompleteRef.current(computed.orderedPlayers, rollsBySeat);
    }, 2400);
    return () => clearTimeout(timer);
  }, [completedSent, computed, finalShown, isHost, isOnline, rollsBySeat]);

  const displayList = useMemo(() => {
    if (computed) {
      return [...onlinePlayers].sort(
        (a, b) => (computed.rankByOriginalId[a.id] ?? 9) - (computed.rankByOriginalId[b.id] ?? 9),
      );
    }
    return onlinePlayers;
  }, [computed, onlinePlayers]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="順番決めサイコロ"
      data-testid="turn-order-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border-2 border-[#D99B26] bg-[#FFFDF8] p-4 sm:p-6 shadow-2xl space-y-4 text-center">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FEF6E4] border border-[#D99B26]/40 px-3 py-1 text-xs font-black text-[#8A5B06]">
            <Dices className="h-4 w-4" />
            <span>{isOnline ? 'オンライン同期 · 順番決めサイコロ' : 'ゲーム開始 · 順番決めサイコロ'}</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-[#1F2421]">
            {finalShown ? '手番が決定しました！' : 'サイコロを振って順番を決めよう！'}
          </h2>
          <p className="text-xs sm:text-sm text-[#475569]">
            {finalShown
              ? '大きい目が出た人からスタートします（同点は自動抽選）'
              : '全員が振り終わると、大きい目の人から1番手に決まります'}
          </p>
        </div>

        {/* Player Dice Grid */}
        <div className="grid grid-cols-2 gap-2.5 text-left">
          {displayList.map((p) => {
            const rolled = rollsBySeat[p.id];
            const isRolling = rollingSeatId === p.id;
            const rank = computed?.rankByOriginalId[p.id];
            const char = CHARACTERS[p.characterId];
            const isMine = isOnline ? p.ownerUid === myUid : !p.isCpu;
            const dieFaceVal = isRolling ? tumbleFace : rolled ?? 1;

            return (
              <div
                key={p.id}
                data-testid={`turn-order-card-${p.id}`}
                className={`flex items-center gap-2.5 rounded-2xl border-2 p-2.5 sm:p-3 transition-all ${
                  rank === 1
                    ? 'border-[#D99B26] bg-[#FEF6E4] shadow-sm'
                    : rolled !== undefined
                      ? 'border-[#10B981]/50 bg-[#ECFDF5]'
                      : isRolling
                        ? 'border-[#0EA5E9] bg-[#F0F9FF]'
                        : isMine
                          ? 'border-[#D9381E]/60 bg-[#FEF2EE]'
                          : 'border-[#E2E8F0] bg-white'
                }`}
              >
                <div className="relative shrink-0">
                  <img
                    src={CHARACTER_AVATARS[p.characterId]}
                    alt={p.name}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 sm:h-11 sm:w-11 rounded-full object-cover border-2"
                    style={{ borderColor: char.color }}
                  />
                  {rank && (
                    <span
                      className={`absolute -top-1.5 -left-1.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1 text-[10px] font-black text-white shadow ${
                        rank === 1 ? 'bg-[#D99B26]' : rank === 2 ? 'bg-[#0284C7]' : 'bg-[#64748B]'
                      }`}
                    >
                      {rank}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1 leading-tight">
                  <div className="truncate text-xs sm:text-sm font-black text-[#1F2421]">
                    {p.name}
                    {p.isCpu && <span className="ml-1 text-[10px] font-bold text-[#64748B]">CPU</span>}
                  </div>
                  <div className="mt-0.5 text-[11px] font-bold text-[#475569]">
                    {rank
                      ? `${rank}番手スタート！`
                      : rolled !== undefined
                        ? `出目 ${rolled}`
                        : isRolling
                          ? '回転中…'
                          : isMine
                            ? '振ってください'
                            : '待機中…'}
                  </div>
                </div>

                <div className="shrink-0">
                  {rolled !== undefined || isRolling ? (
                    <DieFaceSvg value={dieFaceVal} spinning={isRolling} />
                  ) : (
                    <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-dashed border-[#94A3B8] bg-[#F8FAFC] text-xs font-black text-[#94A3B8]">
                      ?
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Action Button / Status */}
        {finalShown && computed ? (
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-sm font-black text-[#B46218]">
              <Sparkles className="h-4 w-4" />
              <span>
                1番手は {computed.orderedPlayers[0]?.name}！まもなくスタート…
              </span>
            </div>
            {(!isOnline || isHost) && (
              <button
                type="button"
                data-testid="turn-order-start-btn"
                onClick={() => {
                  if (completedSent) return;
                  setCompletedSent(true);
                  sound.playClick();
                  onComplete(computed.orderedPlayers, rollsBySeat);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D9381E] px-6 py-3 font-display text-base font-black text-white shadow hover:bg-[#C02E16] cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>この順番でスタート！</span>
              </button>
            )}
          </div>
        ) : nextUnrolledLocalHuman ? (
          <button
            type="button"
            data-testid="turn-order-roll-btn"
            disabled={rollingSeatId !== null}
            onClick={() => triggerRollForSeat(nextUnrolledLocalHuman)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D9381E] px-6 py-3.5 font-display text-base font-black text-white shadow-md hover:bg-[#C02E16] disabled:opacity-50 active:scale-[0.98] cursor-pointer"
          >
            <Dices className="h-5 w-5" />
            <span>
              {isOnline
                ? 'サイコロを振る！'
                : `${nextUnrolledLocalHuman.name} のサイコロを振る！`}
            </span>
          </button>
        ) : (
          <div className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#0EA5E9]/35 bg-[#F0F9FF] px-4 py-2.5 text-xs sm:text-sm font-black text-[#0369A1]">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>
              {allHumansRolled ? 'CPUのサイコロを振っています…' : '他のプレイヤーのサイコロを待っています…'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
