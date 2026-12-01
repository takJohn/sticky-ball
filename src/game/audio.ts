// Procedural Web Audio API synthesizer — zero external audio assets.

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private rollOsc: OscillatorNode | null = null;
  private chargeGain: GainNode | null = null;
  private chargeOsc: OscillatorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private comboCount = 0;
  private lastPopTime = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      this.createNoiseBuffer();
      this.setupContinuousNodes();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.42, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink/brownish noise for tactile wooden desk rolling & dash air
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 3.2;
    }
    this.noiseBuffer = buffer;
  }

  private setupContinuousNodes(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    // Subtle desk rolling hum (filtered noise + warm low wood tone)
    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;
    noiseSource.loop = true;

    this.rollFilter = this.ctx.createBiquadFilter();
    this.rollFilter.type = 'bandpass';
    this.rollFilter.frequency.value = 180;
    this.rollFilter.Q.value = 1.4;

    this.rollGain = this.ctx.createGain();
    this.rollGain.gain.value = 0;

    noiseSource.connect(this.rollFilter);
    this.rollFilter.connect(this.rollGain);
    this.rollGain.connect(this.masterGain);
    noiseSource.start();

    this.rollOsc = this.ctx.createOscillator();
    this.rollOsc.type = 'sine';
    this.rollOsc.frequency.value = 72;
    const oscSubGain = this.ctx.createGain();
    oscSubGain.gain.value = 0.28;
    this.rollOsc.connect(oscSubGain);
    oscSubGain.connect(this.rollGain);
    this.rollOsc.start();

    // Spin-dash charge hum
    this.chargeOsc = this.ctx.createOscillator();
    this.chargeOsc.type = 'triangle';
    this.chargeOsc.frequency.value = 180;
    this.chargeGain = this.ctx.createGain();
    this.chargeGain.gain.value = 0;
    this.chargeOsc.connect(this.chargeGain);
    this.chargeGain.connect(this.masterGain);
    this.chargeOsc.start();
  }

  public updateRolling(speedNormalized: number, grounded: boolean, diameterCm: number): void {
    if (!this.ctx || !this.rollGain || !this.rollFilter || !this.rollOsc) return;
    const now = this.ctx.currentTime;
    const s = grounded ? Math.min(1, Math.max(0, speedNormalized)) : 0;
    const targetGain = s > 0.04 ? s * 0.17 : 0;
    const sizeFactor = Math.max(0.55, 1.25 - (diameterCm - 5) / 60);
    this.rollGain.gain.setTargetAtTime(targetGain, now, 0.06);
    this.rollFilter.frequency.setTargetAtTime(140 + s * 320 * sizeFactor, now, 0.06);
    this.rollOsc.frequency.setTargetAtTime((58 + s * 42) * sizeFactor, now, 0.06);
  }

  public updateCharge(chargeRatio: number): void {
    if (!this.ctx || !this.chargeGain || !this.chargeOsc) return;
    const now = this.ctx.currentTime;
    if (chargeRatio > 0.01) {
      this.chargeGain.gain.setTargetAtTime(0.09 + chargeRatio * 0.12, now, 0.04);
      this.chargeOsc.frequency.setTargetAtTime(190 + chargeRatio * 420, now, 0.04);
    } else {
      this.chargeGain.gain.setTargetAtTime(0, now, 0.03);
    }
  }

  public playPop(diameterCm: number, itemTier: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPopTime < 0.55) {
      this.comboCount = Math.min(10, this.comboCount + 1);
    } else {
      this.comboCount = 0;
    }
    this.lastPopTime = now;

    // Pitch scales upward smoothly as diameter grows + playful pentatonic combo step
    const pentatonic = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const semitone = pentatonic[this.comboCount % pentatonic.length];
    const sizeLift = Math.min(14, (diameterCm - 5) * 0.28);
    const baseFreq = 320 * Math.pow(2, (sizeLift + semitone * 0.55) / 12);

    // Main bright chime pop
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = itemTier >= 3 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(baseFreq * 0.72, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.48, now + 0.065);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, now + 0.16);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.23);

    // Extra harmonic sparkle for medium & large items
    if (itemTier >= 2) {
      const over = this.ctx.createOscillator();
      const overGain = this.ctx.createGain();
      over.type = 'sine';
      over.frequency.setValueAtTime(baseFreq * 1.5, now + 0.02);
      over.frequency.exponentialRampToValueAtTime(baseFreq * 2.0, now + 0.14);
      overGain.gain.setValueAtTime(0.001, now + 0.02);
      overGain.gain.linearRampToValueAtTime(0.15, now + 0.04);
      overGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      over.connect(overGain);
      overGain.connect(this.masterGain);
      over.start(now + 0.02);
      over.stop(now + 0.28);
    }
  }

  public playDash(chargeRatio: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const power = 0.45 + chargeRatio * 0.55;

    // Airy whoosh via bandpass noise sweep
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1800 * power + 400, now + 0.09);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.34);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.45 * power, now + 0.03);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.38);

    // Punchy launch thump
    const thump = this.ctx.createOscillator();
    const tGain = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(210, now);
    thump.frequency.exponentialRampToValueAtTime(58, now + 0.16);
    tGain.gain.setValueAtTime(0.32 * power, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thump.connect(tGain);
    tGain.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.2);
  }

  public playBounce(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(78, now + 0.12);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playHazardHit(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Scatter clatter burst
    const freqs = [460, 340, 260, 195];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.13);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  public playStageClear(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Joyous C major 9 fanfare cascade
    const notes = [523.25, 659.25, 783.99, 1046.5, 1174.66, 1318.51];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.24, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  public playCountdownTick(urgent: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 880 : 620, now);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playRoundEnd(cleared: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = cleared ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23, 329.63, 261.63];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
