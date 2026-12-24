import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { CHARACTERS, CHARACTER_ORDER } from '../game/boardData';
import {
  BoardCourseId,
  CharacterId,
  CpuDifficulty,
  MiniGameId,
  PlayerState,
  TurnPhase,
  WinRuleMode,
} from '../game/types';
import { db, handleFirestoreError, OperationType } from './config';

export type OnlineRoomStatus = 'waiting' | 'playing' | 'finished';

export interface OnlineSeatPlayer extends PlayerState {
  ownerUid: string; // Firebase UID for human online player, '' for CPU
}

export interface SyncedMiniGameResultEntry {
  playerId: number;
  score: number;
  rank: number;
  coinsEarned: number;
  starEarned: number;
  miniGameId: string;
}

export interface OnlineRoomData {
  roomId: string;
  hostId: string;
  hostName: string;
  courseId: BoardCourseId;
  winRule: WinRuleMode;
  cpuDifficulty: CpuDifficulty;
  status: OnlineRoomStatus;
  memberCount: number;
  turnNumber: number;
  currentPlayerIndex: number;
  activeUid: string;
  phase: TurnPhase;
  diceValues: number[];
  diceBonus: number;
  statusMessage: string;
  players: OnlineSeatPlayer[];
  pendingMiniGame: string;
  pendingRoundKey: string;
  pendingGrandHappening?: string;
  lastMiniGameResults?: SyncedMiniGameResultEntry[];
}

export interface RoomMemberData {
  uid: string;
  displayName: string;
  characterId: CharacterId;
  seatIndex: number;
  ready: boolean;
  readyRoundKey?: string;
}

export interface MiniGameScoreData {
  uid: string;
  seatIndex: number;
  roundKey: string;
  miniGameId: MiniGameId;
  score: number;
}

export interface LiveMiniGameStateData {
  uid: string;
  seatIndex: number;
  roundKey: string;
  seq: number;
  score: number;
  x: number;
  z: number;
  flag: number;
  action: string;
}

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z0-9]{6}$/.test(code);
}

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return code;
}

function clampStr(value: string, max: number, fallback = ''): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, max);
}

export function sanitizePlayersForFirestore(players: OnlineSeatPlayer[]): OnlineSeatPlayer[] {
  return players.slice(0, 4).map((p, idx) => ({
    id: idx,
    name: clampStr(p.name, 16, `プレイヤー${idx + 1}`),
    characterId: CHARACTER_ORDER.includes(p.characterId) ? p.characterId : CHARACTER_ORDER[idx],
    isCpu: Boolean(p.isCpu),
    ownerUid: typeof p.ownerUid === 'string' ? p.ownerUid.slice(0, 128) : '',
    tileId: Math.max(0, Math.round(p.tileId)),
    coins: Math.max(0, Math.round(p.coins)),
    stars: Math.max(0, Math.round(p.stars)),
    items: Array.isArray(p.items) ? p.items.slice(0, 3) : [],
    minigameWins: Math.max(0, Math.round(p.minigameWins)),
    finishedOrder: p.finishedOrder === null ? null : Math.max(1, Math.round(p.finishedOrder)),
    activeDoubleDice: Boolean(p.activeDoubleDice),
    activePowerBonus: Math.max(0, Math.round(p.activePowerBonus)),
    shielded: Boolean(p.shielded),
    inkBlinded: Boolean(p.inkBlinded),
  }));
}

export async function createOnlineRoom(params: {
  uid: string;
  displayName: string;
  characterId: CharacterId;
  courseId: BoardCourseId;
  winRule: WinRuleMode;
  cpuDifficulty: CpuDifficulty;
}): Promise<string> {
  const roomId = generateRoomCode();
  const safeName = clampStr(params.displayName, 20, 'ホスト');
  const roomPath = `rooms/${roomId}`;
  const memberPath = `rooms/${roomId}/members/${params.uid}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'rooms', roomId), {
      roomId,
      hostId: params.uid,
      hostName: safeName,
      courseId: params.courseId,
      winRule: params.winRule,
      cpuDifficulty: params.cpuDifficulty,
      status: 'waiting',
      memberCount: 1,
      turnNumber: 1,
      currentPlayerIndex: 0,
      activeUid: params.uid,
      phase: 'ready',
      diceValues: [1],
      diceBonus: 0,
      statusMessage: '参加メンバーを待っています…',
      players: [],
      pendingMiniGame: '',
      pendingRoundKey: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'rooms', roomId, 'members', params.uid), {
      uid: params.uid,
      displayName: safeName,
      characterId: params.characterId,
      seatIndex: 0,
      ready: true,
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
    return roomId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${roomPath} + ${memberPath}`);
  }
}

export async function joinOnlineRoom(params: {
  roomId: string;
  uid: string;
  displayName: string;
  characterId: CharacterId;
}): Promise<{ ok: true; roomId: string } | { ok: false; reason: string }> {
  const roomId = normalizeRoomCode(params.roomId);
  if (!isValidRoomCode(roomId)) {
    return { ok: false, reason: '6桁の英数字コードを入力してください。' };
  }

  const roomRef = doc(db, 'rooms', roomId);
  const memberRef = doc(db, 'rooms', roomId, 'members', params.uid);
  const roomPath = `rooms/${roomId}`;

  try {
    const roomSnap = await getDoc(roomRef);
    if (!roomSnap.exists()) {
      return { ok: false, reason: 'その部屋コードは見つかりませんでした。' };
    }
    const room = roomSnap.data() as OnlineRoomData;

    const existingMember = await getDoc(memberRef);
    if (existingMember.exists()) {
      return { ok: true, roomId };
    }

    if (room.status !== 'waiting') {
      return { ok: false, reason: 'この部屋はすでに対戦を開始しています。' };
    }
    if (room.memberCount >= 4) {
      return { ok: false, reason: 'この部屋は満員（最大4人）です。' };
    }

    const safeName = clampStr(params.displayName, 20, `ゲスト${room.memberCount + 1}`);
    const batch = writeBatch(db);
    batch.set(memberRef, {
      uid: params.uid,
      displayName: safeName,
      characterId: params.characterId,
      seatIndex: room.memberCount,
      ready: false,
      joinedAt: serverTimestamp(),
    });
    batch.update(roomRef, {
      memberCount: room.memberCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ok: true, roomId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, roomPath);
  }
}

export async function updateLobbySettings(
  roomId: string,
  patch: Partial<Pick<OnlineRoomData, 'courseId' | 'winRule' | 'cpuDifficulty'>>,
): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMemberProfile(
  roomId: string,
  uid: string,
  patch: Partial<Pick<RoomMemberData, 'displayName' | 'characterId' | 'ready'>>,
): Promise<void> {
  const path = `rooms/${roomId}/members/${uid}`;
  const cleanPatch: Record<string, unknown> = {};
  if (patch.displayName !== undefined) {
    cleanPatch.displayName = clampStr(patch.displayName, 20, 'プレイヤー');
  }
  if (patch.characterId !== undefined) {
    cleanPatch.characterId = patch.characterId;
  }
  if (patch.ready !== undefined) {
    cleanPatch.ready = patch.ready;
  }
  try {
    await updateDoc(doc(db, 'rooms', roomId, 'members', uid), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markMemberRoundReady(
  roomId: string,
  uid: string,
  roundKey: string,
): Promise<void> {
  const path = `rooms/${roomId}/members/${uid}`;
  const safeRoundKey = roundKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  try {
    await updateDoc(doc(db, 'rooms', roomId, 'members', uid), {
      readyRoundKey: safeRoundKey,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function buildOnlineRoster(members: RoomMemberData[]): OnlineSeatPlayer[] {
  const sorted = [...members].sort((a, b) => a.seatIndex - b.seatIndex).slice(0, 4);
  const usedChars = new Set<CharacterId>();
  const roster: OnlineSeatPlayer[] = [];

  for (const m of sorted) {
    let charId = m.characterId;
    if (usedChars.has(charId)) {
      charId = CHARACTER_ORDER.find((c) => !usedChars.has(c)) ?? charId;
    }
    usedChars.add(charId);
    roster.push({
      id: roster.length,
      name: clampStr(m.displayName, 16, `プレイヤー${roster.length + 1}`),
      characterId: charId,
      isCpu: false,
      ownerUid: m.uid,
      tileId: 0,
      coins: 20,
      stars: 0,
      items: [],
      minigameWins: 0,
      finishedOrder: null,
      activeDoubleDice: false,
      activePowerBonus: 0,
      shielded: false,
    });
  }

  // Fill remaining seats up to 4 with CPUs
  while (roster.length < 4) {
    const charId = CHARACTER_ORDER.find((c) => !usedChars.has(c)) ?? CHARACTER_ORDER[roster.length];
    usedChars.add(charId);
    roster.push({
      id: roster.length,
      name: CHARACTERS[charId].name,
      characterId: charId,
      isCpu: true,
      ownerUid: '',
      tileId: 0,
      coins: 20,
      stars: 0,
      items: [],
      minigameWins: 0,
      finishedOrder: null,
      activeDoubleDice: false,
      activePowerBonus: 0,
      shielded: false,
    });
  }

  return roster;
}

export async function startOnlineMatch(roomId: string, members: RoomMemberData[]): Promise<void> {
  const path = `rooms/${roomId}`;
  const players = sanitizePlayersForFirestore(buildOnlineRoster(members));
  const orderRoundKey = `order_${Date.now()}`;

  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      status: 'playing',
      players,
      currentPlayerIndex: 0,
      activeUid: '',
      turnNumber: 1,
      phase: 'turn_order',
      diceValues: [1],
      diceBonus: 0,
      statusMessage: '順番決めサイコロ！みんなで振って手番を決めよう！',
      pendingMiniGame: '',
      pendingRoundKey: orderRoundKey,
      lastMiniGameResults: [],
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncRoomTurnState(
  roomId: string,
  patch: {
    status?: OnlineRoomStatus;
    players: OnlineSeatPlayer[];
    currentPlayerIndex: number;
    activeUid: string;
    turnNumber: number;
    phase: TurnPhase;
    diceValues: number[];
    diceBonus: number;
    statusMessage: string;
    pendingMiniGame: string;
    pendingRoundKey: string;
    pendingGrandHappening?: string;
    lastMiniGameResults?: SyncedMiniGameResultEntry[];
  },
): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    const cleanResults = patch.lastMiniGameResults
      ? patch.lastMiniGameResults.slice(0, 4).map((r) => ({
          playerId: Math.min(3, Math.max(0, Math.round(r.playerId))),
          score: Math.max(0, Math.min(2000, Math.round(r.score))),
          rank: Math.min(4, Math.max(1, Math.round(r.rank))),
          coinsEarned: Math.max(0, Math.min(200, Math.round(r.coinsEarned))),
          starEarned: Math.max(0, Math.min(5, Math.round(r.starEarned))),
          miniGameId: String(r.miniGameId ?? '').slice(0, 40),
        }))
      : undefined;

    await updateDoc(doc(db, 'rooms', roomId), {
      ...(patch.status ? { status: patch.status } : {}),
      players: sanitizePlayersForFirestore(patch.players),
      currentPlayerIndex: Math.min(3, Math.max(0, Math.round(patch.currentPlayerIndex))),
      activeUid: patch.activeUid.slice(0, 128),
      turnNumber: Math.max(1, Math.min(999, Math.round(patch.turnNumber))),
      phase: patch.phase,
      diceValues: patch.diceValues.slice(0, 4).map((v) => Math.round(v)),
      diceBonus: Math.max(0, Math.min(50, Math.round(patch.diceBonus))),
      statusMessage: clampStr(patch.statusMessage, 160, ''),
      pendingMiniGame: patch.pendingMiniGame.slice(0, 40),
      pendingRoundKey: patch.pendingRoundKey.slice(0, 64),
      ...(patch.pendingGrandHappening !== undefined
        ? { pendingGrandHappening: patch.pendingGrandHappening.slice(0, 64) }
        : {}),
      ...(cleanResults !== undefined ? { lastMiniGameResults: cleanResults } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitMiniGameScore(params: {
  roomId: string;
  roundKey: string;
  miniGameId: MiniGameId;
  uid: string;
  seatIndex: number;
  score: number;
}): Promise<void> {
  const safeRoundKey = params.roundKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const scoreId = `${safeRoundKey}_${params.uid}`;
  const path = `rooms/${params.roomId}/scores/${scoreId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'rooms', params.roomId, 'scores', scoreId), {
      uid: params.uid,
      seatIndex: Math.min(3, Math.max(0, Math.round(params.seatIndex))),
      roundKey: safeRoundKey,
      miniGameId: params.miniGameId.slice(0, 40),
      score: Math.max(0, Math.min(2000, Math.round(params.score))),
      submittedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function leaveOnlineRoom(roomId: string, uid: string): Promise<void> {
  const path = `rooms/${roomId}/members/${uid}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'members', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchMyRecentRooms(uid: string): Promise<OnlineRoomData[]> {
  const path = 'rooms';
  try {
    const q = query(collection(db, path), where('hostId', '==', uid), limit(10));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as OnlineRoomData);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeRoom(
  roomId: string,
  onData: (room: OnlineRoomData | null) => void,
): Unsubscribe {
  const path = `rooms/${roomId}`;
  return onSnapshot(
    doc(db, 'rooms', roomId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as OnlineRoomData) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export function subscribeMembers(
  roomId: string,
  onData: (members: RoomMemberData[]) => void,
): Unsubscribe {
  const path = `rooms/${roomId}/members`;
  const q = query(collection(db, 'rooms', roomId, 'members'), limit(10));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as RoomMemberData)
        .sort((a, b) => a.seatIndex - b.seatIndex);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeRoundScores(
  roomId: string,
  roundKey: string,
  onData: (scores: MiniGameScoreData[]) => void,
): Unsubscribe {
  const path = `rooms/${roomId}/scores`;
  const q = query(
    collection(db, 'rooms', roomId, 'scores'),
    where('roundKey', '==', roundKey),
    limit(10),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as MiniGameScoreData));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

function clampNum(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export async function publishLiveMiniGameState(params: {
  roomId: string;
  uid: string;
  seatIndex: number;
  roundKey: string;
  seq: number;
  score: number;
  x: number;
  z: number;
  flag: number;
  action: string;
}): Promise<void> {
  const path = `rooms/${params.roomId}/live/${params.uid}`;
  try {
    await setDoc(doc(db, 'rooms', params.roomId, 'live', params.uid), {
      uid: params.uid,
      seatIndex: Math.round(clampNum(params.seatIndex, 0, 3)),
      roundKey: params.roundKey.slice(0, 64),
      seq: Math.round(clampNum(params.seq, 0, 1000000)),
      score: Math.round(clampNum(params.score, 0, 2000)),
      x: Number(clampNum(params.x, -20, 20).toFixed(2)),
      z: Number(clampNum(params.z, -200, 200).toFixed(2)),
      flag: Math.round(clampNum(params.flag, 0, 20)),
      action: clampStr(params.action, 32, 'idle'),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeLiveMiniGameStates(
  roomId: string,
  roundKey: string,
  onData: (states: LiveMiniGameStateData[]) => void,
): Unsubscribe {
  const path = `rooms/${roomId}/live`;
  const q = query(
    collection(db, 'rooms', roomId, 'live'),
    where('roundKey', '==', roundKey),
    limit(8),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as LiveMiniGameStateData));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}
