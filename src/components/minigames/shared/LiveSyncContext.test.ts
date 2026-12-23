import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSeededRng,
  hashRoundKeyToSeed,
  isRemoteHumanSeat,
  hasRealOnlinePlayer,
  type LiveSyncContextValue,
} from './LiveSyncContext';

function makeMockLiveSync(overrides: Partial<LiveSyncContextValue> = {}): LiveSyncContextValue {
  return {
    isOnlineLive: true,
    roundKey: 'room-1-r2',
    roundSeed: hashRoundKeyToSeed('room-1-r2'),
    myUid: 'uid-alice',
    mySeatIndex: 0,
    isOnlineHost: true,
    seatByUid: {},
    uidBySeat: {
      0: 'uid-alice',
      1: 'uid-bob',
      // seat 2 and 3 are genuine CPUs (no uid)
    },
    remoteStates: {},
    remoteStatesRef: { current: {} },
    publishState: () => {},
    ...overrides,
  };
}

test('createSeededRng produces identical sequences for the same roundSeed', () => {
  const seed = hashRoundKeyToSeed('match-42-turn-3');
  const rngA = createSeededRng(seed + 401);
  const rngB = createSeededRng(seed + 401);
  const seqA = Array.from({ length: 12 }, () => rngA());
  const seqB = Array.from({ length: 12 }, () => rngB());
  assert.deepEqual(seqA, seqB);
  for (const v of seqA) {
    assert.ok(v >= 0 && v < 1, `Expected [0,1), got ${v}`);
  }
});

test('createSeededRng produces different sequences for different game salts', () => {
  const seed = hashRoundKeyToSeed('match-42-turn-3');
  const rngA = createSeededRng(seed + 401);
  const rngB = createSeededRng(seed + 502);
  assert.notEqual(rngA(), rngB());
});

test('isRemoteHumanSeat and hasRealOnlinePlayer distinguish local, friend, and CPU seats', () => {
  const live = makeMockLiveSync();
  assert.equal(isRemoteHumanSeat(live, 0), false); // self
  assert.equal(isRemoteHumanSeat(live, 1), true);  // remote friend
  assert.equal(isRemoteHumanSeat(live, 2), false); // CPU

  assert.equal(hasRealOnlinePlayer(live, 0), true);
  assert.equal(hasRealOnlinePlayer(live, 1), true);
  assert.equal(hasRealOnlinePlayer(live, 2), false);

  const offline = makeMockLiveSync({ isOnlineLive: false });
  assert.equal(isRemoteHumanSeat(offline, 1), false);
  assert.equal(hasRealOnlinePlayer(offline, 1), false);
});
