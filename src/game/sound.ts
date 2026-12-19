class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.12,
    delay = 0,
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.playTone(540, 0.06, 'triangle', 0.08);
  }

  playDiceTick() {
    const pitch = 280 + Math.random() * 140;
    this.playTone(pitch, 0.04, 'square', 0.05);
  }

  playStep() {
    this.playTone(420, 0.07, 'sine', 0.1);
  }

  playCoin() {
    this.playTone(880, 0.09, 'sine', 0.1);
    this.playTone(1318, 0.18, 'sine', 0.1, 0.07);
  }

  playMinus() {
    this.playTone(310, 0.14, 'sawtooth', 0.08);
    this.playTone(220, 0.22, 'sawtooth', 0.08, 0.12);
  }

  playDrum(kind: 'don' | 'ka' = 'don') {
    if (kind === 'don') {
      this.playTone(125, 0.16, 'triangle', 0.18);
    } else {
      this.playTone(620, 0.08, 'square', 0.09);
    }
  }

  playSuccess() {
    this.playTone(523, 0.1, 'triangle', 0.12, 0);
    this.playTone(659, 0.1, 'triangle', 0.12, 0.09);
    this.playTone(784, 0.18, 'triangle', 0.12, 0.18);
  }

  playFail() {
    this.playTone(260, 0.14, 'sawtooth', 0.09, 0);
    this.playTone(180, 0.26, 'sawtooth', 0.09, 0.14);
  }

  playFanfare() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => {
      this.playTone(n, idx === notes.length - 1 ? 0.36 : 0.12, 'triangle', 0.14, idx * 0.1);
    });
  }

  playTurnStart() {
    this.playTone(587, 0.08, 'triangle', 0.09, 0);
    this.playTone(880, 0.12, 'sine', 0.08, 0.06);
  }

  playDiceResult(isHigh: boolean) {
    if (isHigh) {
      this.playTone(523, 0.09, 'triangle', 0.12, 0);
      this.playTone(659, 0.09, 'triangle', 0.12, 0.06);
      this.playTone(1046, 0.22, 'sine', 0.14, 0.12);
    } else {
      this.playTone(392, 0.08, 'triangle', 0.11, 0);
      this.playTone(523, 0.12, 'sine', 0.09, 0.05);
    }
  }

  playWarp() {
    const notes = [330, 440, 587, 784, 1046, 1318];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.12, 'sine', 0.09, idx * 0.045);
    });
  }

  playEventFlourish() {
    this.playTone(135, 0.18, 'triangle', 0.16, 0);
    this.playTone(523, 0.1, 'triangle', 0.11, 0.08);
    this.playTone(659, 0.1, 'triangle', 0.11, 0.15);
    this.playTone(784, 0.2, 'triangle', 0.12, 0.22);
  }

  playFirework() {
    this.playTone(95, 0.22, 'triangle', 0.12, 0);
    this.playTone(1180 + Math.random() * 420, 0.09, 'sine', 0.05, 0.08);
    this.playTone(1520 + Math.random() * 420, 0.11, 'sine', 0.04, 0.13);
  }
}

export const sound = new SoundEngine();
