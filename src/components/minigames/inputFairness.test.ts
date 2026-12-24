import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInputRateGate,
  DEFAULT_MASH_COOLDOWN_MS,
  moveToward1D,
  moveToward2D,
  POINTER_CLICK_DEDUP_MS,
  shouldSuppressDuplicateClick,
} from './inputFairness';

test('createInputRateGate enforces fair cooldown across simultaneous inputs', () => {
  const gate = createInputRateGate(110);
  assert.equal(gate.allow(0), true);
  // Simultaneous second key / click at same timestamp or within 110ms must be rejected
  assert.equal(gate.allow(0), false);
  assert.equal(gate.allow(50), false);
  assert.equal(gate.allow(109), false);
  assert.equal(gate.allow(110), true);
  assert.equal(gate.allow(219), false);
  assert.equal(gate.allow(220), true);
});

test('createInputRateGate caps rapid spam over 1 second to fair human ceiling', () => {
  const gate = createInputRateGate(DEFAULT_MASH_COOLDOWN_MS);
  let accepted = 0;
  for (let ms = 0; ms < 1000; ms += 10) {
    if (gate.allow(ms)) accepted += 1;
  }
  // 1000 / 110 = 9.09 -> at most 10 accepted starting at t=0
  assert.ok(accepted >= 9 && accepted <= 10, `expected 9..10 accepted hits, got ${accepted}`);
});

test('createInputRateGate reset allows immediate input again', () => {
  const gate = createInputRateGate(150);
  assert.equal(gate.allow(100), true);
  assert.equal(gate.allow(120), false);
  gate.reset();
  assert.equal(gate.allow(125), true);
});

test('moveToward1D clamps movement to maxSpeed * dt without overshoot', () => {
  // Large jump across stage is clamped to 7.2 * 0.1 = 0.72
  assert.ok(Math.abs(moveToward1D(-4, 4, 7.2, 0.1) - (-3.28)) < 1e-9);
  // Moving left
  assert.equal(moveToward1D(3, -3, 5.0, 0.2), 2.0);
  // Snaps cleanly without overshooting when within one step
  assert.equal(moveToward1D(1.0, 1.3, 5.0, 0.1), 1.3);
});

test('moveToward2D moves at exact Euclidean maxSpeed for diagonal targets', () => {
  const res = moveToward2D(0, 0, 3, 4, 5.0, 0.2);
  // Step distance should be 1.0 along (3/5, 4/5)
  assert.ok(Math.abs(res.x - 0.6) < 1e-9);
  assert.ok(Math.abs(res.y - 0.8) < 1e-9);
  assert.ok(Math.abs(res.distRemaining - 4.0) < 1e-9);

  // Within one step snaps cleanly
  const done = moveToward2D(0, 0, 0.3, 0.4, 10, 0.1);
  assert.equal(done.x, 0.3);
  assert.equal(done.y, 0.4);
  assert.equal(done.distRemaining, 0);
});

test('shouldSuppressDuplicateClick ignores synthetic pointer clicks but keeps keyboard clicks', () => {
  assert.equal(shouldSuppressDuplicateClick(1000, 1050, 1), true);
  assert.equal(shouldSuppressDuplicateClick(1000, 1000 + POINTER_CLICK_DEDUP_MS - 1, 1), true);
  assert.equal(shouldSuppressDuplicateClick(1000, 1000 + POINTER_CLICK_DEDUP_MS, 1), false);
  // Keyboard activation via Enter/Space on focused button has detail === 0
  assert.equal(shouldSuppressDuplicateClick(1000, 1010, 0), false);
});
