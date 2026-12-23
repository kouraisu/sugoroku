import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { LiveMiniGameStateData, OnlineSeatPlayer, publishLiveMiniGameState } from '../../../firebase/onlineRoom';

export interface LiveStatePayload {
  score: number;
  x?: number;
  z?: number;
  flag?: number;
  action?: string;
  immediate?: boolean;
}

export interface LiveSyncContextValue {
  isOnlineLive: boolean;
  roundKey: string;
  roundSeed: number;
  myUid: string;
  mySeatIndex: number;
  isOnlineHost: boolean;
  seatByUid: Record<string, OnlineSeatPlayer>;
  uidBySeat: Record<number, string>;
  remoteStates: Record<string, LiveMiniGameStateData>;
  remoteStatesRef: React.MutableRefObject<Record<string, LiveMiniGameStateData>>;
  publishState: (payload: LiveStatePayload) => void;
}

export function hashRoundKeyToSeed(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Deterministic PRNG (Mulberry32) so every online client shares the exact same spawns/hazards/dice. */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getSeatUid(liveSync: LiveSyncContextValue, seatId: number): string {
  if (!liveSync.isOnlineLive) return '';
  return liveSync.uidBySeat[seatId] ?? '';
}

export function isRemoteHumanSeat(liveSync: LiveSyncContextValue, seatId: number): boolean {
  if (!liveSync.isOnlineLive) return false;
  const uid = liveSync.uidBySeat[seatId];
  return Boolean(uid && uid !== liveSync.myUid);
}

export function hasRealOnlinePlayer(liveSync: LiveSyncContextValue, seatId: number): boolean {
  if (!liveSync.isOnlineLive) return false;
  return Boolean(liveSync.uidBySeat[seatId]);
}

const NOOP_REF: React.MutableRefObject<Record<string, LiveMiniGameStateData>> = { current: {} };

const DEFAULT_CONTEXT: LiveSyncContextValue = {
  isOnlineLive: false,
  roundKey: '',
  roundSeed: 0,
  myUid: '',
  mySeatIndex: 0,
  isOnlineHost: true,
  seatByUid: {},
  uidBySeat: {},
  remoteStates: {},
  remoteStatesRef: NOOP_REF,
  publishState: () => {},
};

const LiveSyncContext = createContext<LiveSyncContextValue>(DEFAULT_CONTEXT);

export const useLiveSync = (): LiveSyncContextValue => useContext(LiveSyncContext);

interface LiveSyncProviderProps {
  roomId: string;
  roundKey: string;
  myUid: string;
  mySeatIndex: number;
  isOnlineHost: boolean;
  allPlayers: OnlineSeatPlayer[];
  liveStates: LiveMiniGameStateData[];
  children: React.ReactNode;
}

export const LiveSyncProvider: React.FC<LiveSyncProviderProps> = ({
  roomId,
  roundKey,
  myUid,
  mySeatIndex,
  isOnlineHost,
  allPlayers,
  liveStates,
  children,
}) => {
  const seqRef = useRef(0);
  const lastSentAtRef = useRef(0);
  const pendingTimerRef = useRef<number | null>(null);
  const pendingPayloadRef = useRef<LiveStatePayload | null>(null);
  const remoteStatesRef = useRef<Record<string, LiveMiniGameStateData>>({});

  useEffect(() => {
    seqRef.current = 0;
    lastSentAtRef.current = 0;
    pendingPayloadRef.current = null;
    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
  }, [roundKey]);

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    };
  }, []);

  const remoteStates = useMemo(() => {
    const map: Record<string, LiveMiniGameStateData> = {};
    for (const s of liveStates) {
      if (s.roundKey === roundKey) {
        map[s.uid] = s;
      }
    }
    return map;
  }, [liveStates, roundKey]);

  remoteStatesRef.current = remoteStates;

  const { seatByUid, uidBySeat } = useMemo(() => {
    const byUid: Record<string, OnlineSeatPlayer> = {};
    const bySeat: Record<number, string> = {};
    for (const p of allPlayers) {
      if (!p.isCpu && p.ownerUid) {
        byUid[p.ownerUid] = p;
        bySeat[p.id] = p.ownerUid;
      }
    }
    return { seatByUid: byUid, uidBySeat: bySeat };
  }, [allPlayers]);

  const flushSend = useCallback(
    (payload: LiveStatePayload) => {
      if (!roomId || !myUid || !roundKey) return;
      seqRef.current += 1;
      lastSentAtRef.current = Date.now();
      void publishLiveMiniGameState({
        roomId,
        uid: myUid,
        seatIndex: mySeatIndex,
        roundKey,
        seq: seqRef.current,
        score: payload.score,
        x: payload.x ?? 0,
        z: payload.z ?? 0,
        flag: payload.flag ?? 0,
        action: payload.action ?? 'sync',
      }).catch(() => {
        // Keep gameplay smooth if a transient write drops
      });
    },
    [roomId, myUid, mySeatIndex, roundKey],
  );

  // Quota-safe publisher: immediate for discrete events, throttled ~260ms for continuous state
  const publishState = useCallback(
    (payload: LiveStatePayload) => {
      if (!roomId || !myUid || !roundKey) return;
      const MIN_INTERVAL_MS = 260;
      const now = Date.now();
      const elapsed = now - lastSentAtRef.current;

      if (payload.immediate || elapsed >= MIN_INTERVAL_MS) {
        if (pendingTimerRef.current !== null) {
          window.clearTimeout(pendingTimerRef.current);
          pendingTimerRef.current = null;
        }
        pendingPayloadRef.current = null;
        flushSend(payload);
        return;
      }

      pendingPayloadRef.current = payload;
      if (pendingTimerRef.current === null) {
        pendingTimerRef.current = window.setTimeout(() => {
          pendingTimerRef.current = null;
          const latest = pendingPayloadRef.current;
          pendingPayloadRef.current = null;
          if (latest) flushSend(latest);
        }, Math.max(40, MIN_INTERVAL_MS - elapsed));
      }
    },
    [roomId, myUid, roundKey, flushSend],
  );

  const roundSeed = useMemo(() => hashRoundKeyToSeed(roundKey), [roundKey]);

  const value = useMemo<LiveSyncContextValue>(
    () => ({
      isOnlineLive: Boolean(roomId && roundKey && myUid),
      roundKey,
      roundSeed,
      myUid,
      mySeatIndex,
      isOnlineHost,
      seatByUid,
      uidBySeat,
      remoteStates,
      remoteStatesRef,
      publishState,
    }),
    [roomId, roundKey, roundSeed, myUid, mySeatIndex, isOnlineHost, seatByUid, uidBySeat, remoteStates, publishState],
  );

  return <LiveSyncContext.Provider value={value}>{children}</LiveSyncContext.Provider>;
};
