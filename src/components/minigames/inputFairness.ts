/**
 * Shared input-fairness helpers so scores reflect player skill and timing
 * rather than device type (PC keyboard/mouse vs. mobile touch).
 */

/** Minimum interval between counted mash inputs (~9.1 inputs/sec cap). */
export const DEFAULT_MASH_COOLDOWN_MS = 110;

/** Max time window after a pointerdown during which a follow-up click event is ignored. */
export const POINTER_CLICK_DEDUP_MS = 450;

export interface InputRateGate {
  /** Returns true and updates the timestamp if enough time elapsed since the last accepted input. */
  allow: (nowMs?: number) => boolean;
  /** Resets the gate so the next input is accepted immediately. */
  reset: () => void;
}

/**
 * Prevents multi-key simultaneous spam (e.g., Space + Enter + mouse click)
 * and multi-finger rapid bursts from inflating mash scores beyond a fair human ceiling.
 */
export function createInputRateGate(minIntervalMs: number = DEFAULT_MASH_COOLDOWN_MS): InputRateGate {
  let lastAcceptedMs = -Infinity;
  const interval = Math.max(0, minIntervalMs);
  return {
    allow(nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()) {
      if (nowMs - lastAcceptedMs < interval) {
        return false;
      }
      lastAcceptedMs = nowMs;
      return true;
    },
    reset() {
      lastAcceptedMs = -Infinity;
    },
  };
}

/**
 * Moves a 1D coordinate toward `target` at most `maxSpeed * dt` units
 * without overshooting, eliminating mouse teleportation over keyboard/touch speed.
 */
export function moveToward1D(current: number, target: number, maxSpeed: number, dt: number): number {
  const maxStep = Math.max(0, maxSpeed) * Math.max(0, dt);
  const diff = target - current;
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

/**
 * Moves a 2D coordinate toward `(targetX, targetY)` at most `maxSpeed * dt` Euclidean units
 * without overshooting, keeping diagonal and pointer-follow movement equally fair.
 */
export function moveToward2D(
  curX: number,
  curY: number,
  targetX: number,
  targetY: number,
  maxSpeed: number,
  dt: number,
): { x: number; y: number; distRemaining: number } {
  const maxStep = Math.max(0, maxSpeed) * Math.max(0, dt);
  const dx = targetX - curX;
  const dy = targetY - curY;
  const dist = Math.hypot(dx, dy);
  if (dist <= maxStep || dist === 0) {
    return { x: targetX, y: targetY, distRemaining: 0 };
  }
  const ratio = maxStep / dist;
  return {
    x: curX + dx * ratio,
    y: curY + dy * ratio,
    distRemaining: dist - maxStep,
  };
}

/**
 * Returns true if a synthetic button `onClick` should be ignored because `onPointerDown`
 * already handled the same tap/click gesture. Keyboard activation (`detail === 0`) is never suppressed.
 */
export function shouldSuppressDuplicateClick(
  lastPointerDownMs: number,
  nowMs: number,
  clickDetail?: number,
): boolean {
  if (clickDetail === 0) return false;
  return nowMs - lastPointerDownMs < POINTER_CLICK_DEDUP_MS;
}

/**
 * Builds instant `onPointerDown` + deduplicated keyboard `onClick` handlers for
 * latency-sensitive buttons so PC and mobile respond on the exact same frame.
 */
export function makeInstantButtonHandlers(
  onTrigger: () => void,
  lastPointerRef: { current: number },
  disabled = false,
) {
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (disabled) return;
      e.preventDefault();
      lastPointerRef.current = performance.now();
      onTrigger();
    },
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      if (disabled) return;
      if (shouldSuppressDuplicateClick(lastPointerRef.current, performance.now(), e.detail)) {
        return;
      }
      onTrigger();
    },
  };
}
