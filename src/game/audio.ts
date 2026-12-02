// Deterministic procedural Web Audio engine:
// Every swing, hit, parry, block, and footstep uses pre-baked deterministic AudioBuffers
// (seeded PRNG, zero pitch jitter) so every strike and impact sounds 100% identical and crisp.

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface BakedBuffers {
  lightSwing: AudioBuffer;
  heavySwing: AudioBuffer;
  lightHit: AudioBuffer;
  heavyHit: AudioBuffer;
  killHit: AudioBuffer;
  blockClang: AudioBuffer;
  parryPerfect: AudioBuffer;
  playerHurt: AudioBuffer;
  dodgeWhoosh: AudioBuffer;
  footstep: AudioBuffer;
  snareBurst: AudioBuffer;
  shakerBurst: AudioBuffer;
  rainLoop: AudioBuffer;
}

class SoundEffects {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private buffers: BakedBuffers | null = null;

  private muted = false;

  // Rain ambience loop state
  private rainSource: AudioBufferSourceNode | null = null;

  // Procedural combat music sequencer state
  private musicDesired = false;
  private musicPaused = false;
  private musicBossIntensity = false;
  private musicFinalMode = false;
  private musicTimerId: number | null = null;
  private nextNoteTime = 0;
  private currentStep = 0;
  private currentBar = 0;

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(16, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4.5, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.setValueAtTime(0.95, this.ctx.currentTime);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.setValueAtTime(0.32, this.ctx.currentTime);

      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.setValueAtTime(0.055, this.ctx.currentTime);

      this.sfxGain.connect(this.compressor);
      this.musicGain.connect(this.compressor);
      this.rainGain.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.buffers = this.bakeDeterministicBuffers(this.ctx);
    }

    if (this.ctx.state === 'suspended' && !this.muted) {
      void this.ctx.resume().then(() => {
        if (this.musicDesired && !this.musicPaused) {
          this.ensureMusicAndRainRunning();
        }
      });
    }
    return this.ctx;
  }

  private bakeDeterministicBuffers(ctx: AudioContext): BakedBuffers {
    const sr = ctx.sampleRate;

    // 1. Light Swing: crisp sword blade cutting air + subtle steel whistle (0.17s)
    const lightSwing = this.renderBuffer(ctx, 0.17, (i, len) => {
      const rand = mulberry32(101 + (i % 7));
      const t = i / sr;
      const p = i / len;
      const env = Math.sin(Math.pow(p, 0.72) * Math.PI) * Math.pow(1 - p, 0.55);
      // Filtered noise approximation via dual deterministic noise + sweep
      const n = (rand() * 2 - 1) * 0.55 + Math.sin(t * 2 * Math.PI * (960 - p * 640)) * 0.25;
      const steelAir = Math.sin(2 * Math.PI * (2350 - p * 920) * t) * 0.16;
      return (n * 0.72 + steelAir) * env * 0.55;
    }, 101, { type: 'bandpass', freqStart: 1250, freqEnd: 420, q: 1.5 });

    // 2. Heavy Swing: deep heavy cleave wind roar + steel rush (0.30s)
    const heavySwing = this.renderBuffer(ctx, 0.30, (i, len) => {
      const t = i / sr;
      const p = i / len;
      const env = Math.sin(Math.pow(p, 0.65) * Math.PI) * Math.pow(1 - p, 0.45);
      const lowWhoosh = Math.sin(2 * Math.PI * (260 - p * 145) * t) * 0.34;
      const edgeAir = Math.sin(2 * Math.PI * (1520 - p * 780) * t) * 0.18;
      return (lowWhoosh + edgeAir) * env;
    }, 202, { type: 'bandpass', freqStart: 780, freqEnd: 210, q: 1.35, addNoise: 0.78 });

    // 3. Light Hit: visceral melee impact (punchy sub thump + armor/flesh snap + short steel bite) (0.21s)
    const lightHit = this.renderBuffer(ctx, 0.21, (i, len) => {
      const t = i / sr;
      const p = i / len;
      // Sub-bass impact drop (145 Hz -> 42 Hz)
      const subPhase = 2 * Math.PI * (42 * t + (103 / 18) * (1 - Math.exp(-18 * t)));
      const sub = Math.sin(subPhase) * Math.exp(-t * 24) * 0.85;
      // Crisp flesh/leather transient snap
      const snapEnv = Math.exp(-t * 48);
      // Steel edge bite resonance
      const bite =
        (Math.sin(2 * Math.PI * 1160 * t) * 0.5 + Math.sin(2 * Math.PI * 1740 * t) * 0.3) *
        Math.exp(-t * 22) *
        0.26;
      // Deterministic impact grit
      const grit = Math.sin(t * 9400 + Math.sin(t * 3100) * 3.0) * snapEnv * 0.42;
      const tailFade = p > 0.85 ? (1 - p) / 0.15 : 1;
      return Math.tanh((sub + bite + grit) * 1.35) * 0.72 * tailFade;
    }, 303);

    // 4. Heavy Hit: devastating cleave impact (sub slam + armor crunch + steel ring) (0.32s)
    const heavyHit = this.renderBuffer(ctx, 0.32, (i, len) => {
      const t = i / sr;
      const p = i / len;
      const subPhase = 2 * Math.PI * (34 * t + (95 / 13) * (1 - Math.exp(-13 * t)));
      const sub = Math.sin(subPhase) * Math.exp(-t * 14) * 0.95;
      const crunch = Math.sin(t * 7200 + Math.cos(t * 2400) * 4.5) * Math.exp(-t * 32) * 0.55;
      const ring =
        (Math.sin(2 * Math.PI * 980 * t) * 0.48 +
          Math.sin(2 * Math.PI * 1490 * t) * 0.32 +
          Math.sin(2 * Math.PI * 2120 * t) * 0.16) *
        Math.exp(-t * 14) *
        0.28;
      const tailFade = p > 0.88 ? (1 - p) / 0.12 : 1;
      return Math.tanh((sub + crunch + ring) * 1.45) * 0.78 * tailFade;
    }, 404);

    // 5. Kill / Finisher Hit: massive cleave + resonant heroic steel chime (0.42s)
    const killHit = this.renderBuffer(ctx, 0.42, (i, len) => {
      const t = i / sr;
      const p = i / len;
      const subPhase = 2 * Math.PI * (32 * t + (110 / 11) * (1 - Math.exp(-11 * t)));
      const sub = Math.sin(subPhase) * Math.exp(-t * 11) * 0.95;
      const crunch = Math.sin(t * 8100 + Math.sin(t * 2900) * 5.0) * Math.exp(-t * 28) * 0.52;
      const steelBell =
        (Math.sin(2 * Math.PI * 880 * t) * 0.45 +
          Math.sin(2 * Math.PI * 1318.5 * t) * 0.35 +
          Math.sin(2 * Math.PI * 1975 * t) * 0.22) *
        Math.exp(-t * 9.5) *
        0.34;
      const tailFade = p > 0.9 ? (1 - p) / 0.1 : 1;
      return Math.tanh((sub + crunch + steelBell) * 1.4) * 0.8 * tailFade;
    }, 505);

    // 6. Block Clang: twin steel blades clashing (0.22s)
    const blockClang = this.renderBuffer(ctx, 0.22, (i, len) => {
      const t = i / sr;
      const p = i / len;
      const partials =
        Math.sin(2 * Math.PI * 740 * t) * 0.4 +
        Math.sin(2 * Math.PI * 1190 * t) * 0.35 +
        Math.sin(2 * Math.PI * 1890 * t) * 0.25 +
        Math.sin(2 * Math.PI * 2680 * t) * 0.15;
      const strikeEnv = Math.exp(-t * 19);
      const transient = Math.sin(t * 14000) * Math.exp(-t * 85) * 0.45;
      const tailFade = p > 0.88 ? (1 - p) / 0.12 : 1;
      return Math.tanh((partials * strikeEnv + transient) * 1.2) * 0.55 * tailFade;
    }, 606);

    // 7. Perfect Parry: dramatic sharp high-steel deflection ring (0.38s)
    const parryPerfect = this.renderBuffer(ctx, 0.38, (i, len) => {
      const t = i / sr;
      const p = i / len;
      const partials =
        Math.sin(2 * Math.PI * 1046.5 * t) * 0.38 +
        Math.sin(2 * Math.PI * 1567.98 * t) * 0.34 +
        Math.sin(2 * Math.PI * 2349.3 * t) * 0.26 +
        Math.sin(2 * Math.PI * 3135.96 * t) * 0.18;
      const strikeEnv = Math.exp(-t * 10.5);
      const sparkTransient = Math.sin(t * 18500) * Math.exp(-t * 75) * 0.5;
      const tailFade = p > 0.88 ? (1 - p) / 0.12 : 1;
      return Math.tanh((partials * strikeEnv + sparkTransient) * 1.25) * 0.62 * tailFade;
    }, 707);

    // 8. Player Hurt: solid armor impact thud (0.24s)
    const playerHurt = this.renderBuffer(ctx, 0.24, (i, len) => {
      const t = i / sr;
      const p = i / len;
      const bodyThud = Math.sin(2 * Math.PI * (52 * t + (95 / 14) * (1 - Math.exp(-14 * t)))) * Math.exp(-t * 16);
      const armorRattle = Math.sin(t * 5200 + Math.sin(t * 950) * 3) * Math.exp(-t * 36) * 0.45;
      const tailFade = p > 0.86 ? (1 - p) / 0.14 : 1;
      return Math.tanh((bodyThud * 0.88 + armorRattle) * 1.35) * 0.72 * tailFade;
    }, 808);

    // 9. Dodge Whoosh: agile cloak + foot push (0.18s)
    const dodgeWhoosh = this.renderBuffer(
      ctx,
      0.18,
      (i, len) => {
        const t = i / sr;
        const p = i / len;
        return Math.sin(2 * Math.PI * (220 - p * 110) * t) * Math.sin(p * Math.PI) * 0.26;
      },
      909,
      { type: 'bandpass', freqStart: 620, freqEnd: 240, q: 1.1, addNoise: 0.52 }
    );

    // 10. Wet-Stone Footstep: heel impact + shallow puddle splash (0.095s)
    const footstep = this.renderBuffer(
      ctx,
      0.095,
      (i, len) => {
        const t = i / sr;
        const p = i / len;
        const heel = Math.sin(2 * Math.PI * (58 * t + (65 / 24) * (1 - Math.exp(-24 * t)))) * Math.exp(-t * 44) * 0.55;
        return heel * (1 - p * 0.5);
      },
      1010,
      { type: 'highpass', freqStart: 950, freqEnd: 1650, q: 0.9, addNoise: 0.36 }
    );

    // 11. Deterministic War Snare & Shaker noise bursts for combat music
    const snareBurst = this.renderBuffer(
      ctx,
      0.14,
      (i, len) => {
        const t = i / sr;
        const p = i / len;
        return Math.sin(2 * Math.PI * (185 - p * 75) * t) * Math.exp(-t * 26) * 0.45;
      },
      1111,
      { type: 'bandpass', freqStart: 1650, freqEnd: 950, q: 1.0, addNoise: 0.65 }
    );

    const shakerBurst = this.renderBuffer(
      ctx,
      0.06,
      (_i, len, idx) => Math.exp(-(idx / len) * 5.0) * 0.05,
      1212,
      { type: 'highpass', freqStart: 4200, freqEnd: 4200, q: 0.8, addNoise: 0.32 }
    );

    // 12. Rain Loop: seamless 2.5-second pink/bandpass storm rainfall
    const rainLen = Math.floor(sr * 2.5);
    const rainLoop = ctx.createBuffer(1, rainLen, sr);
    const rainData = rainLoop.getChannelData(0);
    const rand = mulberry32(1313);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < rainLen; i++) {
      const white = rand() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      const pink = (b0 + b1 + b2 + white * 0.1848) * 0.11;
      // Add subtle crisp raindrop patters
      const dropTrigger = rand() < 0.0028 ? (rand() * 2 - 1) * 0.28 : 0;
      rainData[i] = pink + dropTrigger;
    }
    // Crossfade loop ends cleanly (first & last 2048 samples)
    const xfade = Math.min(2048, Math.floor(rainLen / 8));
    for (let i = 0; i < xfade; i++) {
      const w = i / xfade;
      const tailIdx = rainLen - xfade + i;
      const mixed = rainData[i] * w + rainData[tailIdx] * (1 - w);
      rainData[i] = mixed;
      rainData[tailIdx] = mixed;
    }

    return {
      lightSwing,
      heavySwing,
      lightHit,
      heavyHit,
      killHit,
      blockClang,
      parryPerfect,
      playerHurt,
      dodgeWhoosh,
      footstep,
      snareBurst,
      shakerBurst,
      rainLoop,
    };
  }

  private renderBuffer(
    ctx: AudioContext,
    durationSec: number,
    sampleFn: (i: number, len: number, idx: number) => number,
    seed: number,
    noiseFilter?: {
      type: 'bandpass' | 'highpass';
      freqStart: number;
      freqEnd: number;
      q: number;
      addNoise?: number;
    }
  ): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.max(64, Math.floor(sr * durationSec));
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    const rand = mulberry32(seed);

    // Simple deterministic biquad state if noiseFilter requested
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;

    for (let i = 0; i < len; i++) {
      const p = i / len;
      let s = sampleFn(i, len, i);

      if (noiseFilter) {
        const env = Math.sin(Math.pow(p, 0.68) * Math.PI) * Math.pow(1 - p, 0.55);
        const white = (rand() * 2 - 1) * (noiseFilter.addNoise ?? 1.0) * env;
        const fc = noiseFilter.freqStart + (noiseFilter.freqEnd - noiseFilter.freqStart) * p;
        const w0 = (2 * Math.PI * Math.min(sr * 0.45, Math.max(60, fc))) / sr;
        const cosW0 = Math.cos(w0);
        const alpha = Math.sin(w0) / (2 * noiseFilter.q);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        if (noiseFilter.type === 'bandpass') {
          b0 = alpha;
          b1 = 0;
          b2 = -alpha;
        } else {
          b0 = (1 + cosW0) / 2;
          b1 = -(1 + cosW0);
          b2 = (1 + cosW0) / 2;
        }
        const a0 = 1 + alpha;
        const a1 = -2 * cosW0;
        const a2 = 1 - alpha;

        const out = (b0 * white + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
        x2 = x1;
        x1 = white;
        y2 = y1;
        y1 = out;
        s += out;
      }

      data[i] = Math.max(-0.98, Math.min(0.98, s));
    }

    return buf;
  }

  private playBuffer(buf: AudioBuffer | undefined, gainVal: number) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxGain || !buf || this.muted) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1.0; // Strictly identical pitch every playback
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    src.connect(gain);
    gain.connect(this.sfxGain);
    src.start(ctx.currentTime);
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.02);
    }
    if (muted) {
      this.stopSchedulerAndRainOnly();
    } else if (this.musicDesired && !this.musicPaused) {
      this.ensureCtx();
      this.ensureMusicAndRainRunning();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock() {
    const ctx = this.ensureCtx();
    if (ctx && this.musicDesired && !this.musicPaused) {
      this.ensureMusicAndRainRunning();
    }
  }

  // --- Combat Music & Storm Rain Lifecycle ---
  public startCombatMusic(isFinalChapter = false) {
    this.musicDesired = true;
    this.musicPaused = false;
    this.musicFinalMode = isFinalChapter;
    this.musicBossIntensity = isFinalChapter;
    const ctx = this.ensureCtx();
    if (ctx && ctx.state === 'running' && !this.muted) {
      this.ensureMusicAndRainRunning();
    }
  }

  public setMusicBossIntensity(active: boolean) {
    this.musicBossIntensity = active || this.musicFinalMode;
  }

  public setMusicPaused(paused: boolean) {
    this.musicPaused = paused;
    if (paused) {
      this.stopSchedulerAndRainOnly();
    } else if (this.musicDesired && !this.muted) {
      this.ensureCtx();
      this.ensureMusicAndRainRunning();
    }
  }

  public stopCombatMusic() {
    this.musicDesired = false;
    this.musicPaused = false;
    this.musicBossIntensity = false;
    this.musicFinalMode = false;
    this.stopSchedulerAndRainOnly();
  }

  private ensureMusicAndRainRunning() {
    const ctx = this.ctx;
    if (!ctx || !this.buffers || !this.musicGain || !this.rainGain || this.muted) return;
    if (ctx.state !== 'running') return;

    // Start continuous rain ambience loop if not already playing
    if (!this.rainSource) {
      const rain = ctx.createBufferSource();
      rain.buffer = this.buffers.rainLoop;
      rain.loop = true;
      rain.connect(this.rainGain);
      rain.start(ctx.currentTime);
      this.rainSource = rain;
    }

    // Start lookahead combat music sequencer if not already ticking
    if (this.musicTimerId === null) {
      this.nextNoteTime = ctx.currentTime + 0.04;
      this.currentStep = 0;
      this.currentBar = 0;
      this.musicTimerId = window.setInterval(() => this.scheduleMusicWindow(), 45);
    }
  }

  private stopSchedulerAndRainOnly() {
    if (this.musicTimerId !== null) {
      clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
    if (this.rainSource) {
      try {
        this.rainSource.stop();
      } catch {
        // already stopped
      }
      this.rainSource.disconnect();
      this.rainSource = null;
    }
  }

  private scheduleMusicWindow() {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || !this.buffers || !this.musicDesired || this.musicPaused || this.muted) {
      return;
    }
    if (ctx.state !== 'running') return;

    const bpm = this.musicBossIntensity ? 134 : 124;
    const eighthSec = 60 / bpm / 2;
    const lookahead = 0.14;

    while (this.nextNoteTime < ctx.currentTime + lookahead) {
      this.triggerMusicStep(this.nextNoteTime, this.currentStep, this.currentBar, eighthSec);
      this.nextNoteTime += eighthSec;
      this.currentStep = (this.currentStep + 1) % 16;
      if (this.currentStep === 0) {
        this.currentBar = (this.currentBar + 1) % 4;
      }
    }
  }

  private triggerMusicStep(time: number, step: number, bar: number, stepDur: number) {
    const ctx = this.ctx!;
    const out = this.musicGain!;
    const bufs = this.buffers!;

    // 1. Deep Taiko / War-Drum Kick on heroic martial cadence
    const isKick =
      step === 0 ||
      step === 3 ||
      step === 6 ||
      step === 8 ||
      step === 10 ||
      step === 14 ||
      (this.musicBossIntensity && step === 12);

    if (isKick) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(118, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.16);

      const g = ctx.createGain();
      const accent = step === 0 || step === 8 ? 0.44 : 0.3;
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(accent, time + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.22);

      osc.connect(g);
      g.connect(out);
      osc.start(time);
      osc.stop(time + 0.24);
    }

    // 2. War Snare / Shield Strike on backbeats & intense fills
    const isSnare =
      step === 4 ||
      step === 12 ||
      (this.musicBossIntensity && (step === 7 || step === 15));
    if (isSnare) {
      const src = ctx.createBufferSource();
      src.buffer = bufs.snareBurst;
      const g = ctx.createGain();
      g.gain.setValueAtTime(step === 4 || step === 12 ? 0.34 : 0.2, time);
      src.connect(g);
      g.connect(out);
      src.start(time);
    }

    // 3. Driving Steel Shaker / Armor Pulse on off-beats
    if (step % 2 === 1 || this.musicBossIntensity) {
      const src = ctx.createBufferSource();
      src.buffer = bufs.shakerBurst;
      const g = ctx.createGain();
      g.gain.setValueAtTime(step % 2 === 0 ? 0.18 : 0.12, time);
      src.connect(g);
      g.connect(out);
      src.start(time);
    }

    // 4. Low String / Brass Ostinato (D Dorian/Phrygian epic tension)
    const bassPattern =
      bar % 2 === 0
        ? [73.42, 73.42, 87.31, 73.42, 98.0, 87.31, 82.41, 73.42]
        : [73.42, 73.42, 87.31, 73.42, 110.0, 98.0, 87.31, 65.41];
    if (step % 2 === 0) {
      const noteFreq = bassPattern[Math.floor(step / 2) % bassPattern.length];
      this.playBrassNote(time, noteFreq, stepDur * 1.75, 0.18, 640);
    }

    // 5. Heroic War-Horn Lead on Boss / Final Chapter bars
    if (this.musicBossIntensity && (bar === 1 || bar === 3)) {
      const hornMap: Record<number, number> = {
        0: 293.66, // D4
        4: 349.23, // F4
        6: 329.63, // E4
        8: 293.66, // D4
        12: 261.63, // C4
        14: 277.18, // C#4 tension lead-in
      };
      const hornFreq = hornMap[step];
      if (hornFreq) {
        this.playBrassNote(time, hornFreq, stepDur * 1.9, 0.14, 1380);
      }
    }
  }

  private playBrassNote(
    time: number,
    freq: number,
    duration: number,
    volume: number,
    cutoff: number
  ) {
    const ctx = this.ctx!;
    const out = this.musicGain!;

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq, time);

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(freq * 1.003, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 0.55, time);
    filter.frequency.linearRampToValueAtTime(cutoff, time + 0.04);
    filter.frequency.exponentialRampToValueAtTime(cutoff * 0.45, time + duration);
    filter.Q.value = 1.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(volume, time + 0.022);
    g.gain.exponentialRampToValueAtTime(0.001, time + duration);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(g);
    g.connect(out);

    oscA.start(time);
    oscB.start(time);
    oscA.stop(time + duration + 0.02);
    oscB.stop(time + duration + 0.02);
  }

  // --- Deterministic Identical Combat Sound Effects ---
  public playSwing(heavy = false) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.buffers) return;
    this.playBuffer(heavy ? this.buffers.heavySwing : this.buffers.lightSwing, heavy ? 0.92 : 0.78);
  }

  public playHit(heavy = false, kill = false) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.buffers) return;
    if (kill) {
      this.playBuffer(this.buffers.killHit, 0.96);
    } else {
      this.playBuffer(heavy ? this.buffers.heavyHit : this.buffers.lightHit, heavy ? 0.92 : 0.84);
    }
  }

  public playParry(perfect = false) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.buffers) return;
    this.playBuffer(
      perfect ? this.buffers.parryPerfect : this.buffers.blockClang,
      perfect ? 0.92 : 0.75
    );
  }

  public playPlayerHurt() {
    const ctx = this.ensureCtx();
    if (!ctx || !this.buffers) return;
    this.playBuffer(this.buffers.playerHurt, 0.88);
  }

  public playFootstep() {
    const ctx = this.ensureCtx();
    if (!ctx || !this.buffers) return;
    this.playBuffer(this.buffers.footstep, 0.34);
  }

  public playTelegraph(isBoss = false) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isBoss ? 220 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(isBoss ? 440 : 620, now + 0.18);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isBoss ? 0.14 : 0.08, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playDodge() {
    const ctx = this.ensureCtx();
    if (!ctx || !this.buffers) return;
    this.playBuffer(this.buffers.dodgeWhoosh, 0.72);
  }

  public playVictory(isFinal = false) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const notes = isFinal
      ? [293.66, 369.99, 440, 587.33, 739.99]
      : [293.66, 369.99, 440, 587.33];
    notes.forEach((freq, i) => {
      const start = now + i * 0.11;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.52);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(start);
      osc.stop(start + 0.55);
    });
  }

  public playDefeat() {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const notes = [220, 196, 164.81, 130.81];
    notes.forEach((freq, i) => {
      const start = now + i * 0.16;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 500;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }
}

export const soundFx = new SoundEffects();
