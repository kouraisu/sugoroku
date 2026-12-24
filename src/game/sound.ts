export type BgmMode = 'none' | 'title' | 'board' | 'board_edo' | 'minigame' | 'victory';

type OscType = OscillatorType;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Rich procedural Web Audio festival sound engine inspired by upbeat tabletop party games.
 * Features:
 * - Master dynamics compressor + procedural courtyard reverb send
 * - Dynamic multi-track BGM sequencer (Title / Ennichi Board / Edo Board / Mini-Game / Victory)
 * - Layered foley SFX: real-feeling wooden dice clack, taiko don/ka, shamisen/koto pluck,
 *   marimba chords, star fanfare, firework boom & crackle, crowd cheer, hyoshigi clappers.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private unlocked = false;

  private _muted = false;
  public get muted(): boolean {
    return this._muted;
  }
  public set muted(val: boolean) {
    this._muted = val;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(val ? 0 : 0.9, this.ctx.currentTime, 0.04);
    }
    if (val) {
      this.stopBgmTimer();
    } else if (this.bgmMode !== 'none' && this.unlocked) {
      this.startBgmTimer();
    }
  }

  private bgmMode: BgmMode = 'none';
  private bgmTimer: number | null = null;
  private bgmStep = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      // Master chain: masterGain -> compressor -> destination
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      compressor.knee.setValueAtTime(14, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.006, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.18, this.ctx.currentTime);
      compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this._muted ? 0 : 0.9, this.ctx.currentTime);
      this.masterGain.connect(compressor);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.setValueAtTime(0.95, this.ctx.currentTime);
      this.sfxGain.connect(this.masterGain);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.setValueAtTime(0.24, this.ctx.currentTime);
      this.bgmGain.connect(this.masterGain);

      // Lightweight algorithmic courtyard reverb impulse (~0.85s airy tail)
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.setValueAtTime(0.22, this.ctx.currentTime);
      const convolver = this.ctx.createConvolver();
      convolver.buffer = this.createReverbImpulse(this.ctx, 0.85, 2.6);
      const reverbFilter = this.ctx.createBiquadFilter();
      reverbFilter.type = 'lowpass';
      reverbFilter.frequency.setValueAtTime(4800, this.ctx.currentTime);
      this.reverbSend.connect(convolver);
      convolver.connect(reverbFilter);
      reverbFilter.connect(this.masterGain);

      // Cached noise buffer (1.2s white noise for percussion, crackles, wind, applause)
      const bufLen = Math.floor(this.ctx.sampleRate * 1.2);
      this.noiseBuffer = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    return this.ctx;
  }

  private createReverbImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channel = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        channel[i] = (Math.random() * 2 - 1) * env * 0.45;
      }
    }
    return impulse;
  }

  /**
   * Unlocks audio context on first user gesture and starts any queued BGM.
   */
  unlock() {
    const ctx = this.ensureContext();
    if (ctx && !this._muted && this.bgmMode !== 'none' && this.bgmTimer === null) {
      this.startBgmTimer();
    }
  }

  setBgmMode(mode: BgmMode) {
    if (this.bgmMode === mode) return;
    this.bgmMode = mode;
    this.bgmStep = 0;
    this.stopBgmTimer();
    if (mode !== 'none' && !this._muted && this.unlocked) {
      this.startBgmTimer();
    }
  }

  private stopBgmTimer() {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private startBgmTimer() {
    this.stopBgmTimer();
    if (this.bgmMode === 'none' || this._muted) return;
    const stepMs =
      this.bgmMode === 'minigame'
        ? 108 // ~138 BPM 16th feel (actually 8th)
        : this.bgmMode === 'victory'
          ? 118
          : this.bgmMode === 'board_edo'
            ? 122
            : 128;

    this.bgmTimer = window.setInterval(() => {
      if (this._muted || !this.ctx || this.ctx.state !== 'running') return;
      this.playBgmStep(this.bgmMode, this.bgmStep);
      this.bgmStep = (this.bgmStep + 1) % 32;
    }, stepMs);
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscType = 'sine',
    volume = 0.12,
    delay = 0,
    opts?: {
      endFreq?: number;
      attack?: number;
      filterFreq?: number;
      reverb?: number;
      dest?: 'sfx' | 'bgm';
    },
  ) {
    if (this._muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = opts?.dest === 'bgm' ? this.bgmGain : this.sfxGain;
    if (!bus) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (opts?.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + duration);
    }

    const attack = opts?.attack ?? 0.01;
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    let lastNode: AudioNode = osc;
    if (opts?.filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(opts.filterFreq, now);
      osc.connect(filter);
      lastNode = filter;
    }

    lastNode.connect(gain);
    gain.connect(bus);

    if (opts?.reverb && this.reverbSend) {
      const send = ctx.createGain();
      send.gain.setValueAtTime(opts.reverb, now);
      gain.connect(send);
      send.connect(this.reverbSend);
    }

    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private playNoise(
    duration: number,
    volume = 0.08,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass',
    freq = 1200,
    q = 1.2,
    opts?: { dest?: 'sfx' | 'bgm'; reverb?: number; attack?: number },
  ) {
    if (this._muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const bus = opts?.dest === 'bgm' ? this.bgmGain : this.sfxGain;
    if (!bus) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    const attack = opts?.attack ?? 0.004;
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(bus);

    if (opts?.reverb && this.reverbSend) {
      const send = ctx.createGain();
      send.gain.setValueAtTime(opts.reverb, now);
      gain.connect(send);
      send.connect(this.reverbSend);
    }

    src.start(now);
    src.stop(now + duration + 0.03);
  }

  // ----- Musical Instrument Voices for BGM -----
  private playMarimba(midi: number, vol = 0.16, dur = 0.18, dest: 'bgm' | 'sfx' = 'bgm') {
    const f = midiToFreq(midi);
    this.playTone(f, dur, 'sine', vol, 0, { attack: 0.004, dest, reverb: 0.2 });
    this.playTone(f * 3, dur * 0.28, 'sine', vol * 0.22, 0, { attack: 0.002, dest });
  }

  private playKotoPluck(midi: number, vol = 0.14, dur = 0.24, dest: 'bgm' | 'sfx' = 'bgm') {
    const f = midiToFreq(midi);
    this.playTone(f, dur, 'triangle', vol, 0, {
      attack: 0.003,
      filterFreq: 2600,
      dest,
      reverb: 0.28,
    });
    this.playTone(f * 2, dur * 0.45, 'sawtooth', vol * 0.18, 0, {
      attack: 0.002,
      filterFreq: 3200,
      dest,
    });
  }

  private playBass(midi: number, vol = 0.2, dur = 0.22) {
    const f = midiToFreq(midi);
    this.playTone(f, dur, 'triangle', vol, 0, { attack: 0.008, filterFreq: 420, dest: 'bgm' });
  }

  private playBgmStep(mode: BgmMode, step: number) {
    const beat = step % 8;
    const bar = Math.floor(step / 8);

    if (mode === 'title') {
      // Sunny upbeat Wii Party U resort theme (C - G - Am - F)
      const roots = [48, 43, 45, 41];
      const chords = [
        [60, 64, 67],
        [59, 62, 67],
        [60, 64, 69],
        [60, 65, 69],
      ];
      const melody: (number | null)[] = [
        72, null, 76, 79, 76, null, 74, null,
        74, null, 79, 81, 79, null, 76, null,
        76, null, 72, 76, 81, null, 79, 76,
        77, null, 76, 74, 72, null, null, null,
      ];
      if (beat === 0 || beat === 4) {
        this.playBass(roots[bar], 0.22, 0.22);
      }
      if (beat === 2 || beat === 6) {
        chords[bar].forEach((n) => this.playMarimba(n, 0.075, 0.13));
      }
      if (step % 2 === 0) {
        this.playNoise(0.035, beat % 4 === 0 ? 0.07 : 0.035, 0, 'highpass', 5200, 1.0, {
          dest: 'bgm',
        });
      }
      const m = melody[step];
      if (m !== null) this.playMarimba(m, 0.15, 0.2);
      return;
    }

    if (mode === 'board') {
      // Cheerful tropical festival board groove (F - C - Dm - Bb)
      const roots = [41, 48, 45, 46];
      const arp: (number | null)[] = [
        65, 69, 72, null, 69, 72, 77, null,
        64, 67, 72, null, 72, 76, 79, null,
        62, 65, 69, null, 74, 72, 69, null,
        62, 65, 70, null, 74, 72, 70, 67,
      ];
      if (beat === 0 || beat === 3 || beat === 6) {
        this.playBass(roots[bar], 0.18, 0.18);
      }
      if (beat === 0 || beat === 4) {
        this.playTone(100, 0.14, 'sine', 0.22, 0, { endFreq: 52, dest: 'bgm' });
      }
      if (beat === 2 || beat === 6) {
        this.playNoise(0.045, 0.06, 0, 'highpass', 4200, 1.0, { dest: 'bgm' });
      }
      const note = arp[step];
      if (note !== null) this.playMarimba(note, 0.13, 0.16);
      return;
    }

    if (mode === 'board_edo') {
      // Joyful Yo-scale Japanese festival fusion (D - G - A - D pentatonic: D E G A B)
      const roots = [38, 43, 45, 38];
      const kotoMelody: (number | null)[] = [
        62, null, 67, 69, 71, null, 69, 67,
        67, null, 74, 71, 69, null, 67, null,
        69, null, 71, 74, 76, null, 74, 71,
        74, null, 71, 69, 67, null, 62, null,
      ];
      // Taiko rhythm foundation
      if (beat === 0 || beat === 4) {
        this.playTone(116, 0.2, 'triangle', 0.24, 0, { endFreq: 54, dest: 'bgm', reverb: 0.22 });
      }
      if (beat === 3 || beat === 6) {
        this.playTone(135, 0.12, 'triangle', 0.14, 0, { endFreq: 68, dest: 'bgm' });
      }
      if (beat === 2 || beat === 5 || beat === 7) {
        this.playNoise(0.035, 0.06, 0, 'bandpass', 1800, 3.5, { dest: 'bgm' });
      }
      if (beat === 0 || beat === 4) {
        this.playBass(roots[bar], 0.18, 0.22);
      }
      const km = kotoMelody[step];
      if (km !== null) this.playKotoPluck(km, 0.14, 0.22);
      return;
    }

    if (mode === 'minigame') {
      // High-energy 138 BPM arcade showdown!
      const roots = [48, 48, 45, 43];
      const lead: (number | null)[] = [
        72, 76, 79, 76, 84, 79, 76, 74,
        72, 76, 79, 81, 79, null, 76, null,
        69, 72, 76, 79, 81, 79, 76, 72,
        74, 79, 83, 79, 76, 74, 71, null,
      ];
      if (step % 2 === 0) {
        this.playBass(roots[bar] + (step % 4 === 2 ? 12 : 0), 0.19, 0.13);
      }
      if (beat === 0 || beat === 4) {
        this.playTone(115, 0.11, 'sine', 0.26, 0, { endFreq: 48, dest: 'bgm' });
      }
      if (beat === 2 || beat === 6) {
        this.playNoise(0.055, 0.11, 0, 'bandpass', 2400, 1.4, { dest: 'bgm' });
      }
      const lm = lead[step];
      if (lm !== null) {
        this.playTone(midiToFreq(lm), 0.12, 'triangle', 0.13, 0, {
          attack: 0.004,
          dest: 'bgm',
          reverb: 0.12,
        });
      }
      return;
    }

    if (mode === 'victory') {
      // Celebratory major parade groove
      const chords = [
        [60, 64, 67, 72],
        [65, 69, 72, 77],
        [67, 71, 74, 79],
        [60, 64, 67, 76],
      ];
      if (beat === 0) {
        chords[bar].forEach((n, idx) =>
          this.playMarimba(n, 0.1, 0.24, 'bgm'),
        );
        this.playBass(chords[bar][0] - 12, 0.22, 0.28);
      }
      if (beat === 2 || beat === 6) {
        this.playNoise(0.06, 0.08, 0, 'highpass', 3600, 0.9, { dest: 'bgm', reverb: 0.25 });
      }
      if (beat === 4) {
        this.playMarimba(chords[bar][2] + 12, 0.12, 0.16, 'bgm');
      }
      if (beat === 6) {
        this.playMarimba(chords[bar][1] + 12, 0.11, 0.14, 'bgm');
      }
    }
  }

  // ----- Rich Multi-Layered Festival SFX -----

  playClick() {
    this.unlock();
    this.playTone(620, 0.055, 'triangle', 0.11, 0, { endFreq: 840, attack: 0.003 });
    this.playTone(1240, 0.035, 'sine', 0.045, 0, { attack: 0.002 });
  }

  playDiceTick() {
    this.unlock();
    const base = 360 + Math.random() * 190;
    // Hollow wooden dice clack
    this.playNoise(0.032, 0.11, 0, 'bandpass', base * 2.8, 3.6);
    this.playTone(base, 0.04, 'triangle', 0.075, 0, { endFreq: base * 0.65, attack: 0.002 });
  }

  playStep() {
    this.unlock();
    // Bouncy Nintendo pawn hop
    this.playTone(300, 0.085, 'sine', 0.13, 0, { endFreq: 590, attack: 0.004, reverb: 0.12 });
    this.playNoise(0.025, 0.05, 0.015, 'bandpass', 1400, 2.2);
  }

  playCoin() {
    this.unlock();
    // Bright shimmering double-bell coin chime
    this.playTone(988, 0.11, 'sine', 0.15, 0, { attack: 0.003, reverb: 0.28 });
    this.playTone(1319, 0.28, 'sine', 0.16, 0.068, { attack: 0.003, reverb: 0.35 });
    this.playTone(2637, 0.16, 'sine', 0.05, 0.075, { attack: 0.002, reverb: 0.4 });
  }

  playMinus() {
    this.unlock();
    // Playful downward wah-wah + dull thump
    this.playTone(98, 0.18, 'triangle', 0.18, 0, { endFreq: 52 });
    this.playTone(330, 0.16, 'sawtooth', 0.085, 0, { endFreq: 270, filterFreq: 900 });
    this.playTone(262, 0.28, 'sawtooth', 0.09, 0.13, { endFreq: 165, filterFreq: 760, reverb: 0.2 });
  }

  playDrum(kind: 'don' | 'ka' = 'don') {
    this.unlock();
    if (kind === 'don') {
      // Authentic layered taiko boom
      this.playTone(145, 0.28, 'triangle', 0.28, 0, { endFreq: 52, attack: 0.004, reverb: 0.32 });
      this.playTone(88, 0.24, 'sine', 0.24, 0, { endFreq: 42, attack: 0.003 });
      this.playNoise(0.055, 0.12, 0, 'lowpass', 720, 1.5);
    } else {
      // Crisp wooden rim crack (縁打ち)
      this.playNoise(0.05, 0.16, 0, 'bandpass', 2100, 3.8, { reverb: 0.2 });
      this.playTone(760, 0.075, 'triangle', 0.13, 0, { endFreq: 420, attack: 0.002 });
    }
  }

  playSuccess() {
    this.unlock();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, idx === 3 ? 0.34 : 0.12, 'triangle', 0.14, idx * 0.068, {
        attack: 0.005,
        reverb: 0.28,
      });
      this.playTone(n * 2, 0.14, 'sine', 0.045, idx * 0.068, { attack: 0.004, reverb: 0.32 });
    });
  }

  playFail() {
    this.unlock();
    this.playTone(293.66, 0.16, 'sawtooth', 0.095, 0, { endFreq: 265, filterFreq: 1000 });
    this.playTone(246.94, 0.18, 'sawtooth', 0.095, 0.14, { endFreq: 218, filterFreq: 860 });
    this.playTone(196.0, 0.36, 'sawtooth', 0.1, 0.28, { endFreq: 155, filterFreq: 680, reverb: 0.26 });
  }

  playFanfare() {
    this.unlock();
    // Grand brassy Wii Party U Victory Fanfare + cheering crowd!
    const mel = [
      { f: 523.25, t: 0, d: 0.11 },
      { f: 523.25, t: 0.12, d: 0.11 },
      { f: 523.25, t: 0.24, d: 0.11 },
      { f: 659.25, t: 0.36, d: 0.24 },
      { f: 783.99, t: 0.62, d: 0.22 },
      { f: 1046.5, t: 0.86, d: 0.65 },
    ];
    mel.forEach((n) => {
      this.playTone(n.f, n.d, 'sawtooth', 0.11, n.t, {
        filterFreq: 2400,
        reverb: 0.34,
        attack: 0.012,
      });
      this.playTone(n.f, n.d, 'triangle', 0.13, n.t, { reverb: 0.3, attack: 0.008 });
    });
    // Final triumphant C-major chord shimmer
    [523.25, 659.25, 783.99, 1046.5].forEach((f) => {
      this.playTone(f, 0.82, 'sine', 0.09, 0.86, { reverb: 0.45, attack: 0.01 });
    });
    this.playNoise(0.55, 0.1, 0.84, 'highpass', 3800, 0.8, { reverb: 0.4 });
    this.playApplause(1.2, 0.86);
  }

  playTurnStart() {
    this.unlock();
    this.playMarimba(74, 0.16, 0.12, 'sfx');
    setTimeout(() => this.playMarimba(81, 0.17, 0.2, 'sfx'), 65);
    this.playTone(1318.5, 0.18, 'sine', 0.05, 0.11, { reverb: 0.35 });
  }

  playDiceResult(isHigh: boolean) {
    this.unlock();
    if (isHigh) {
      // Big roll celebration: drum punch + golden glissando!
      this.playDrum('don');
      [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5].forEach((f, idx) => {
        this.playTone(f, idx === 5 ? 0.36 : 0.11, 'triangle', 0.12, idx * 0.042, {
          reverb: 0.35,
        });
      });
    } else {
      this.playTone(440, 0.09, 'triangle', 0.13, 0, { reverb: 0.18 });
      this.playTone(587.33, 0.16, 'sine', 0.12, 0.055, { reverb: 0.24 });
    }
  }

  playWarp() {
    this.unlock();
    // Ethereal swirling harp portal sweep
    const notes = [392, 493.88, 587.33, 783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.24, 'sine', 0.1, idx * 0.045, { reverb: 0.45 });
    });
    this.playNoise(0.32, 0.08, 0, 'bandpass', 1800, 1.8, { reverb: 0.35 });
  }

  playEventFlourish() {
    this.unlock();
    // Dramatic taiko triple roll + sparkling chime!
    this.playDrum('don');
    setTimeout(() => this.playDrum('ka'), 95);
    setTimeout(() => this.playDrum('don'), 190);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.playTone(f, 0.22, 'triangle', 0.11, 0.22 + idx * 0.055, { reverb: 0.34 });
    });
  }

  playStarGet() {
    this.unlock();
    // Dazzling star exchange fanfare!
    this.playDrum('don');
    [587.33, 739.99, 880, 1174.66, 1479.98, 1760].forEach((f, idx) => {
      this.playTone(f, idx === 5 ? 0.55 : 0.14, 'sine', 0.13, idx * 0.055, {
        reverb: 0.48,
      });
      this.playTone(f * 0.5, idx === 5 ? 0.45 : 0.1, 'triangle', 0.09, idx * 0.055, {
        reverb: 0.32,
      });
    });
    this.playApplause(0.75, 0.3);
  }

  playShopBell() {
    this.unlock();
    // Friendly shop entrance chime + koto strum
    this.playKotoPluck(62, 0.14, 0.28, 'sfx');
    setTimeout(() => this.playKotoPluck(67, 0.14, 0.28, 'sfx'), 60);
    setTimeout(() => this.playKotoPluck(74, 0.15, 0.36, 'sfx'), 120);
  }

  playItemUse() {
    this.unlock();
    this.playTone(340, 0.22, 'triangle', 0.14, 0, { endFreq: 980, reverb: 0.3 });
    this.playTone(880, 0.18, 'sine', 0.1, 0.1, { reverb: 0.35 });
    this.playTone(1318.5, 0.24, 'sine', 0.1, 0.16, { reverb: 0.4 });
  }

  playDuelStart() {
    this.unlock();
    // Authentic Hyoshigi wooden clappers + deep taiko slam!
    this.playNoise(0.045, 0.18, 0, 'bandpass', 2600, 4.5, { reverb: 0.28 });
    this.playTone(1650, 0.055, 'triangle', 0.1, 0);
    this.playNoise(0.045, 0.18, 0.14, 'bandpass', 2800, 4.5, { reverb: 0.28 });
    this.playTone(1780, 0.06, 'triangle', 0.1, 0.14);
    setTimeout(() => this.playDrum('don'), 260);
  }

  playApplause(duration = 0.8, delay = 0) {
    if (this._muted) return;
    // Layered filtered clap bursts evoking a happy festival crowd
    for (let i = 0; i < 6; i++) {
      const t = delay + (i / 6) * (duration * 0.55) + Math.random() * 0.06;
      this.playNoise(
        0.16 + Math.random() * 0.16,
        0.042 + Math.random() * 0.02,
        t,
        'bandpass',
        1100 + Math.random() * 900,
        0.85,
        { reverb: 0.4, attack: 0.03 },
      );
    }
  }

  playFirework() {
    this.unlock();
    // Distant mortar launch -> heavy boom -> sparkling crackling tail
    this.playTone(320, 0.18, 'sine', 0.035, 0, { endFreq: 980 });
    this.playTone(95, 0.34, 'triangle', 0.19, 0.16, { endFreq: 34, reverb: 0.42 });
    this.playNoise(0.28, 0.11, 0.16, 'lowpass', 620, 1.1, { reverb: 0.38 });
    for (let i = 0; i < 4; i++) {
      this.playNoise(
        0.07,
        0.045,
        0.24 + i * 0.065 + Math.random() * 0.03,
        'highpass',
        3400 + Math.random() * 1400,
        1.2,
        { reverb: 0.35 },
      );
    }
  }

  playGrandHappening(kind: 'rumble' | 'blizzard' | 'splash' | 'thunder' | 'festival') {
    this.unlock();
    // Dramatic opening taiko + hyoshigi attention sting
    this.playDrum('don');
    setTimeout(() => this.playDrum('don'), 140);
    if (kind === 'rumble') {
      // Deep volcanic eruption rumble + crackling lava pops
      this.playTone(68, 1.4, 'sawtooth', 0.22, 0, { endFreq: 34, filterFreq: 220, reverb: 0.5 });
      this.playNoise(1.5, 0.2, 0.05, 'lowpass', 380, 0.9, { reverb: 0.5 });
      for (let i = 0; i < 4; i++) {
        this.playTone(130 + i * 25, 0.24, 'triangle', 0.14, 0.35 + i * 0.22, { endFreq: 52, reverb: 0.35 });
      }
    } else if (kind === 'blizzard') {
      // Howling alpine wind sweep + icy crystal chimes
      this.playNoise(1.7, 0.16, 0, 'bandpass', 620, 2.2, { reverb: 0.45, attack: 0.15 });
      this.playNoise(1.4, 0.1, 0.2, 'bandpass', 1400, 3.0, { reverb: 0.45, attack: 0.2 });
      [1318, 1568, 1760, 2093].forEach((f, idx) => {
        this.playTone(f, 0.25, 'sine', 0.06, 0.28 + idx * 0.12, { reverb: 0.4 });
      });
    } else if (kind === 'splash') {
      // Shimmering underwater harp rush + surging wave noise
      this.playNoise(1.2, 0.13, 0, 'bandpass', 900, 1.1, { reverb: 0.45, attack: 0.1 });
      [392, 494, 587, 784, 988, 1175, 1568].forEach((f, idx) => {
        this.playTone(f, 0.3, 'sine', 0.1, 0.1 + idx * 0.08, { reverb: 0.48 });
      });
    } else if (kind === 'thunder') {
      // Sharp lightning crack + rolling thunder boom
      this.playNoise(0.14, 0.22, 0.08, 'highpass', 1800, 0.8, { reverb: 0.4 });
      this.playTone(92, 1.2, 'sawtooth', 0.18, 0.12, { endFreq: 32, filterFreq: 300, reverb: 0.55 });
      this.playNoise(1.3, 0.18, 0.15, 'lowpass', 420, 0.9, { reverb: 0.5 });
    } else {
      // Grand festival brass & fireworks fanfare
      this.playFirework();
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
        this.playTone(f, 0.34, 'triangle', 0.12, 0.12 + idx * 0.075, { reverb: 0.4 });
      });
      setTimeout(() => this.playFirework(), 520);
      this.playApplause(1.1, 0.4);
    }
  }
}

export const sound = new SoundEngine();

export const silentSound: SoundEngine = new Proxy(sound, {
  get(_target, prop) {
    if (prop === 'isMuted') return () => true;
    return () => {};
  },
});
