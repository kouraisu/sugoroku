import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dices, Loader2, Play, Trophy } from 'lucide-react';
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
  roomId?: string | null;
  roundKey?: string;
  myPlayerId?: number | null;
  myUid?: string | null;
  isHost?: boolean;
  onComplete: (orderedPlayers: PlayerState[], rollsByOriginalId: Record<number, number>) => void;
}

const PIP_POSITIONS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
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

const DieFaceSvg: React.FC<{ value: number | null; rolling?: boolean; size?: number }> = ({
  value,
  rolling = false,
  size = 44,
}) => {
  const safeVal = value !== null && value >= 1 && value <= 6 ? value : null;
  const pips = safeVal ? PIP_POSITIONS[safeVal] : [];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-label={safeVal ? `サイコロ ${safeVal}` : 'サイコロ 未投擲'}
      className={rolling ? 'animate-spin' : ''}
    >
      <rect
        x="6"
        y="6"
        width="88"
        height="88"
        rx="20"
        fill={safeVal ? '#FFFDF8' : '#F1F5F9'}
        stroke={safeVal ? '#1F2421' : '#94A3B8'}
        strokeWidth="6"
      />
      {safeVal ? (
        pips.map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={safeVal === 1 ? 14 : 9.5}
            fill={safeVal === 1 ? '#D9381E' : '#1F2421'}
          />
        ))
      ) : (
        <text
          x="50"
          y="63"
          textAnchor="middle"
          fontSize="42"
          fontWeight="900"
          fill="#64748B"
        >
          ?
        </text>
      )}
    </svg>
  );
};

export const TurnOrderModal: React.FC<TurnOrderModalProps> = ({
  players,
  isOnline,
  roomId = null,
  roundKey = 'local_order',
  myPlayerId = null,
  myUid = null,
  isHost = true,
  onComplete,
}) => {
  // Freeze the seat roster for this ceremony so incoming re-indexed players never swap dice numbers
  const [ceremonyPlayers] = useState<PlayerState[]>(() => players);
  const [rollsById, setRollsById] = useState<Record<number, number>>({});
  const [tumblingIds, setTumblingIds] = useState<Record<number, number>>({});
  const [liveStates, setLiveStates] = useState<LiveMiniGameStateData[]>([]);
  const [autoCountdown, setAutoCountdown] = useState<number | null>(null);

  const completedRef = useRef(false);
  const cpuScheduledRef = useRef(false);
  const seqRef = useRef(0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const tieSeed = useMemo(() => hashRoundKeyToSeed(roundKey || 'order'), [roundKey]);

  const humanPlayers = useMemo(
    () => ceremonyPlayers.filter((p) => !p.isCpu),
    [ceremonyPlayers],
  );

  // Offline: pick the next unrolled human so pass-and-play users roll one by one
  const nextLocalHuman = useMemo(
    () =>
      isOnline
        ? ceremonyPlayers.find(
            (p) =>
              (myUid && 'ownerUid' in p && (p as { ownerUid?: string }).ownerUid === myUid) ||
              p.id === myPlayerId,
          ) ?? null
        : humanPlayers.find(
            (p) => rollsById[p.id] === undefined && tumblingIds[p.id] === undefined,
          ) ?? null,
    [isOnline, ceremonyPlayers, myUid, myPlayerId, humanPlayers, rollsById, tumblingIds],
  );

  // Subscribe to remote human dice rolls in online mode
  useEffect(() => {
    if (!isOnline || !roomId || !roundKey) return;
    const unsub = subscribeLiveMiniGameStates(roomId, roundKey, (states) => {
      setLiveStates(states);
    });
    return () => unsub();
  }, [isOnline, roomId, roundKey]);

  // Apply remote human rolls when they arrive (matched strictly by ownerUid against frozen roster)
  useEffect(() => {
    if (!isOnline) return;
    setRollsById((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const s of liveStates) {
        if (s.action !== 'order_roll') continue;
        const matched = ceremonyPlayers.find(
          (p) => !p.isCpu && 'ownerUid' in p && (p as { ownerUid?: string }).ownerUid === s.uid,
        );
        const targetId = matched ? matched.id : s.seatIndex;
        if (targetId < 0 || targetId >= ceremonyPlayers.length) continue;
        if (next[targetId] !== undefined) continue;
        const val = Math.max(1, Math.min(6, Math.round(s.score)));
        next[targetId] = val;
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [isOnline, liveStates, ceremonyPlayers]);

  const allHumansRolled = useMemo(
    () => humanPlayers.every((p) => rollsById[p.id] !== undefined),
    [humanPlayers, rollsById],
  );

  const allRolled = useMemo(
    () => ceremonyPlayers.length > 0 && ceremonyPlayers.every((p) => rollsById[p.id] !== undefined),
    [ceremonyPlayers, rollsById],
  );

  // Roll CPUs automatically after all humans have rolled (deterministic online seed!)
  useEffect(() => {
    if (!allHumansRolled || cpuScheduledRef.current) return;
    const cpus = ceremonyPlayers.filter((p) => p.isCpu);
    if (cpus.length === 0) return;

    cpuScheduledRef.current = true;
    const cpuRng = isOnline
      ? createSeededRng(hashRoundKeyToSeed(`${roundKey}_order_cpu`))
      : Math.random;

    cpus.forEach((cpu, idx) => {
      const value = rollDie(cpuRng);
      window.setTimeout(() => {
        sound.playDiceResult(value >= 5);
        setRollsById((prev) =>
          prev[cpu.id] !== undefined ? prev : { ...prev, [cpu.id]: value },
        );
      }, 320 + idx * 340);
    });
  }, [allHumansRolled, isOnline, ceremonyPlayers, roundKey]);

  const orderResult = useMemo(() => {
    if (!allRolled) return null;
    return computeTurnOrderFromRolls(ceremonyPlayers, rollsById, tieSeed);
  }, [allRolled, ceremonyPlayers, rollsById, tieSeed]);
  const orderResultRef = useRef(orderResult);
  orderResultRef.current = orderResult;
  const rollsByIdRef = useRef(rollsById);
  rollsByIdRef.current = rollsById;

  // Auto-advance after revealing final turn order (only depends on allRolled flipping true)
  useEffect(() => {
    if (!allRolled || completedRef.current) return;
    sound.playFanfare();
    setAutoCountdown(2);

    const t1 = window.setTimeout(() => setAutoCountdown(1), 1100);
    const t2 = window.setTimeout(() => {
      if (completedRef.current || !orderResultRef.current) return;
      completedRef.current = true;
      onCompleteRef.current(orderResultRef.current.orderedPlayers, rollsByIdRef.current);
    }, 2400);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [allRolled]);

  // Tumbling animation preview loop for any currently rolling die
  useEffect(() => {
    const rollingKeys = Object.keys(tumblingIds);
    if (rollingKeys.length === 0) return;
    const interval = window.setInterval(() => {
      setTumblingIds((prev) => {
        const next: Record<number, number> = {};
        for (const k of Object.keys(prev)) {
          next[Number(k)] = ((prev[Number(k)] ?? 1) % 6) + 1;
        }
        return next;
      });
    }, 75);
    return () => clearInterval(interval);
  }, [Object.keys(tumblingIds).length]);

  const handleRollHuman = (seat: PlayerState) => {
    if (rollsById[seat.id] !== undefined || tumblingIds[seat.id] !== undefined) return;
    sound.playDiceTick();
    const rolledValue = rollDie(Math.random);
    setTumblingIds((prev) => ({ ...prev, [seat.id]: 1 }));

    window.setTimeout(() => {
      setTumblingIds((prev) => {
        const copy = { ...prev };
        delete copy[seat.id];
        return copy;
      });
      sound.playDiceResult(rolledValue >= 5);
      setRollsById((prev) => ({ ...prev, [seat.id]: rolledValue }));

      if (isOnline && roomId && myUid && seat.id === nextLocalHuman?.id) {
        seqRef.current += 1;
        void publishLiveMiniGameState({
          roomId,
          uid: myUid,
          seatIndex: seat.id,
          roundKey,
          seq: seqRef.current,
          score: rolledValue,
          x: 0,
          z: 0,
          flag: 1,
          action: 'order_roll',
        }).catch(() => {});
      }
    }, 480);
  };

  const canCurrentUserRoll = Boolean(
    nextLocalHuman &&
      rollsById[nextLocalHuman.id] === undefined &&
      tumblingIds[nextLocalHuman.id] === undefined,
  );

  const canManuallyProceed = Boolean(allRolled && orderResult && (!isOnline || isHost));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="順番決めサイコロ"
      data-testid="turn-order-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
    >
      <div className="w-full max-w-lg max-h-[94dvh] mobile-scroll rounded-2xl border-2 border-[#D99B26] bg-[#FFFDF8] p-5 sm:p-6 shadow-2xl space-y-4 text-center">
        <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FEF6E4] border border-[#D99B26]/40 px-3 py-1 text-xs font-black text-[#8A5B06]">
          <Dices className="h-4 w-4" />
          <span>{isOnline ? 'オンライン同期 · 順番決め' : 'スタート前の順番決め'}</span>
        </div>

        <div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-[#1F2421]">
            サイコロで手番を決めよう！
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#475569]">
            大きい目が出た人からスタート！（同点は自動で抽選）
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {ceremonyPlayers.map((p) => {
            const rolled = rollsById[p.id];
            const tumbling = tumblingIds[p.id];
            const char = CHARACTERS[p.characterId];
            const rank = orderResult?.rankByOriginalId[p.id];
            const isTarget = nextLocalHuman?.id === p.id && canCurrentUserRoll;

            return (
              <div
                key={p.id}
                data-testid={`turn-order-seat-${p.id}`}
                className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-3 transition-all ${
                  rank === 1
                    ? 'border-[#D99B26] bg-[#FEF6E4] shadow-sm'
                    : rolled !== undefined
                      ? 'border-[#10B981]/50 bg-[#ECFDF5]'
                      : isTarget
                        ? 'border-[#D9381E] bg-[#FEF2EE]'
                        : 'border-[#E2E8F0] bg-white'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <img
                      src={CHARACTER_AVATARS[p.characterId]}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="h-7 w-7 rounded-full object-cover border-2 shrink-0"
                      style={{ borderColor: char.color }}
                    />
                    <span className="truncate text-xs font-black text-[#0F172A]">{p.name}</span>
                  </div>
                  {rank ? (
                    <span
                      className={`shrink-0 rounded-md px-1.5 py-0.5 font-num text-[11px] font-black ${
                        rank === 1
                          ? 'bg-[#D99B26] text-white'
                          : 'bg-[#1F2421] text-white'
                      }`}
                    >
                      {rank}番目
                    </span>
                  ) : p.isCpu ? (
                    <span className="shrink-0 text-[10px] font-bold text-[#64748B]">CPU</span>
                  ) : null}
                </div>

                <DieFaceSvg
                  value={rolled !== undefined ? rolled : tumbling ?? null}
                  rolling={tumbling !== undefined}
                  size={48}
                />

                <div className="text-[11px] font-black text-[#475569]">
                  {rolled !== undefined ? (
                    <span className="font-num text-sm text-[#0F172A]">{rolled} の目！</span>
                  ) : tumbling !== undefined ? (
                    <span className="text-[#D9381E]">転がり中…</span>
                  ) : p.isCpu ? (
                    allHumansRolled ? (
                      <span className="text-[#0284C7]">投擲中…</span>
                    ) : (
                      <span>待機中</span>
                    )
                  ) : isTarget ? (
                    <span className="text-[#D9381E]">あなたの番！</span>
                  ) : (
                    <span className="text-[#64748B]">入力待ち…</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {allRolled && orderResult ? (
          <div className="space-y-2.5 pt-1">
            <div className="rounded-xl border border-[#D99B26]/50 bg-[#FEF6E4] px-3 py-2 text-xs sm:text-sm font-black text-[#8A5B06] flex items-center justify-center gap-1.5">
              <Trophy className="h-4 w-4 text-[#D99B26]" />
              <span>
                1番手は「{orderResult.orderedPlayers[0]?.name}」！
                {autoCountdown !== null ? `（まもなく開始… ${autoCountdown}）` : ''}
              </span>
            </div>
            {canManuallyProceed && (
              <button
                type="button"
                data-testid="turn-order-start-btn"
                onClick={() => {
                  if (completedRef.current) return;
                  completedRef.current = true;
                  sound.playTurnStart();
                  onCompleteRef.current(orderResult.orderedPlayers, rollsById);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1F2421] px-6 py-3 font-display text-sm sm:text-base font-black text-white hover:bg-[#343B37] cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>この順番でスタート！</span>
              </button>
            )}
          </div>
        ) : canCurrentUserRoll && nextLocalHuman ? (
          <button
            type="button"
            data-testid="turn-order-roll-btn"
            onClick={() => handleRollHuman(nextLocalHuman)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D9381E] px-6 py-3.5 font-display text-base font-black text-white shadow-md hover:bg-[#C02E16] active:scale-[0.98] cursor-pointer"
          >
            <Dices className="h-5 w-5" />
            <span>
              {isOnline ? 'サイコロを振る！' : `${nextLocalHuman.name} のサイコロを振る！`}
            </span>
          </button>
        ) : (
          <div className="rounded-xl border border-[#0EA5E9]/35 bg-[#F0F9FF] px-4 py-3 text-xs sm:text-sm font-black text-[#0369A1] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>
              {allHumansRolled
                ? 'CPUのサイコロを振っています…'
                : '他のプレイヤーがサイコロを振るのを待っています…'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
