/**
 * All sounds are synthesised with the Web Audio API, there are no audio
 * files. Browsers only allow sound after a click or key press on the page,
 * so the context is unlocked on the first interaction.
 */

type AudioContextClass = typeof AudioContext;

export class Sound {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private enabled = true;
  private onUnlock: (() => void) | undefined;

  constructor() {
    const unlock = (): void => {
      this.ensure();
      void this.context?.resume().then(() => {
        if (this.context?.state === 'running') {
          this.onUnlock?.();
          window.removeEventListener('pointerdown', unlock);
          window.removeEventListener('keydown', unlock);
        }
      });
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  /** True once the browser lets the page play sound. */
  get unlocked(): boolean {
    return this.context?.state === 'running';
  }

  /** Calls back once the first click or key press has unlocked the sound. */
  whenUnlocked(callback: () => void): void {
    this.onUnlock = callback;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(enabled ? 0.55 : 0, this.context.currentTime, 0.02);
    }
  }

  private ensure(): AudioContext | null {
    if (this.context) return this.context;
    const Context: AudioContextClass | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext;
    if (!Context) return null;
    const context = new Context();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 6;
    const master = context.createGain();
    master.gain.value = this.enabled ? 0.55 : 0;
    master.connect(limiter).connect(context.destination);

    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.context = context;
    this.master = master;
    this.noise = buffer;
    return context;
  }

  /** Returns the pieces needed to play, or null if sound is off or locked. */
  private stage(): { context: AudioContext; out: GainNode; now: number } | null {
    if (!this.enabled) return null;
    const context = this.ensure();
    if (!context || !this.master || context.state !== 'running') return null;
    return { context, out: this.master, now: context.currentTime };
  }

  private tone(
    context: AudioContext,
    out: AudioNode,
    type: OscillatorType,
    from: number,
    to: number,
    start: number,
    length: number,
    peak: number,
    attack = 0.01,
  ): void {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    if (to !== from)
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(out);
    oscillator.start(start);
    oscillator.stop(start + length + 0.05);
  }

  private hiss(
    context: AudioContext,
    out: AudioNode,
    filterType: BiquadFilterType,
    from: number,
    to: number,
    start: number,
    length: number,
    peak: number,
    attack: number,
    q = 1,
  ): void {
    if (!this.noise) return;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + length);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(gain).connect(out);
    source.start(start, Math.random());
    source.stop(start + length + 0.05);
  }

  /** A deep tone that swells while the camera moves in. */
  swell(seconds: number): void {
    const stage = this.stage();
    if (!stage) return;
    const { context, out, now } = stage;
    this.tone(context, out, 'sine', 55, 82, now, seconds + 0.25, 0.5, seconds * 0.9);
    this.tone(context, out, 'triangle', 110, 165, now, seconds + 0.2, 0.16, seconds * 0.95);
    this.hiss(context, out, 'lowpass', 180, 1400, now, seconds + 0.2, 0.12, seconds * 0.95);
  }

  /** Somebody knocks from the inside. */
  knock(): void {
    const stage = this.stage();
    if (!stage) return;
    const { context, out, now } = stage;
    this.tone(context, out, 'sine', 150, 58, now, 0.16, 0.7, 0.004);
    this.hiss(context, out, 'bandpass', 900, 500, now, 0.05, 0.18, 0.003, 2);
  }

  /** The hinge of the door. */
  creak(): void {
    const stage = this.stage();
    if (!stage) return;
    const { context, out, now } = stage;
    const oscillator = context.createOscillator();
    oscillator.type = 'sawtooth';
    oscillator.frequency.setValueAtTime(92, now);
    oscillator.frequency.linearRampToValueAtTime(168, now + 0.32);
    oscillator.frequency.linearRampToValueAtTime(120, now + 0.62);
    const wobble = context.createOscillator();
    wobble.frequency.value = 23;
    const depth = context.createGain();
    depth.gain.value = 16;
    wobble.connect(depth).connect(oscillator.frequency);
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 7;
    filter.frequency.setValueAtTime(700, now);
    filter.frequency.linearRampToValueAtTime(1500, now + 0.55);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.66);
    oscillator.connect(filter).connect(gain).connect(out);
    oscillator.start(now);
    wobble.start(now);
    oscillator.stop(now + 0.7);
    wobble.stop(now + 0.7);
    this.hiss(context, out, 'bandpass', 500, 2600, now + 0.05, 0.7, 0.14, 0.3, 0.8);
  }

  /** A bell with a soft echo a fifth above, for the name. */
  bell(base = 784): void {
    const stage = this.stage();
    if (!stage) return;
    const { context, out, now } = stage;
    const strike = (frequency: number, start: number, level: number): void => {
      const partials: [number, number, number][] = [
        [1, 1, 2.6],
        [2.0, 0.5, 1.9],
        [2.76, 0.32, 1.4],
        [5.4, 0.16, 0.8],
        [8.93, 0.07, 0.4],
      ];
      for (const [ratio, amount, length] of partials) {
        this.tone(
          context,
          out,
          'sine',
          frequency * ratio,
          frequency * ratio,
          start,
          length,
          level * amount,
          0.004,
        );
      }
    };
    strike(base, now, 0.4);
    strike(base * 1.5, now + 0.16, 0.2);
  }

  /** A few bright ticks, for small moments. */
  sparkle(count = 5): void {
    const stage = this.stage();
    if (!stage) return;
    const { context, out, now } = stage;
    for (let i = 0; i < count; i++) {
      const frequency = 1800 + Math.random() * 2600;
      this.tone(
        context,
        out,
        'sine',
        frequency,
        frequency * 1.02,
        now + i * 0.055,
        0.22,
        0.07,
        0.003,
      );
    }
  }

  /** A short, soft click for selecting a door. */
  tick(): void {
    const stage = this.stage();
    if (!stage) return;
    this.tone(stage.context, stage.out, 'sine', 880, 660, stage.now, 0.07, 0.12, 0.003);
  }

  /** A gift box of the sidebar dissolves. */
  pop(): void {
    const stage = this.stage();
    if (!stage) return;
    this.tone(stage.context, stage.out, 'sine', 520, 1040, stage.now, 0.12, 0.18, 0.004);
  }

  /** Doors land in the grid. */
  thud(level = 0.3): void {
    const stage = this.stage();
    if (!stage) return;
    this.tone(stage.context, stage.out, 'sine', 120, 52, stage.now, 0.14, level, 0.004);
  }

  /** A roll that speeds up, for the last door. */
  drumroll(seconds: number): void {
    const stage = this.stage();
    if (!stage) return;
    const { context, out, now } = stage;
    let time = 0;
    while (time < seconds) {
      const progress = time / seconds;
      const level = 0.06 + progress * 0.22;
      this.hiss(context, out, 'bandpass', 1700, 900, now + time, 0.07, level, 0.004, 0.9);
      this.tone(context, out, 'triangle', 190, 120, now + time, 0.06, level * 0.6, 0.003);
      time += 0.085 - progress * 0.045;
    }
    // a soft cymbal at the end
    this.hiss(context, out, 'highpass', 5200, 3800, now + seconds, 1.4, 0.16, 0.01);
  }

  /** Bells in a rising chord, for the finale. */
  fanfare(): void {
    const stage = this.stage();
    if (!stage) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((note, i) => window.setTimeout(() => this.bell(note), i * 190));
  }
}
