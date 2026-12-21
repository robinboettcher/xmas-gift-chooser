/**
 * The sound of the TV page. All sounds are synthesised with the Web Audio
 * API (see `voices.ts`), there are no audio files. Browsers only allow sound
 * after a click or key press on the page, so the context is unlocked on the
 * first interaction.
 */
import type { Instrument, Jingle } from './jingles';
import type { KnockKind, OpeningKind, SuspenseKind } from './soundscape';
import { Voices } from './voices';

type AudioContextClass = typeof AudioContext;

export class Sound {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices: Voices | null = null;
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

    this.context = context;
    this.master = master;
    this.voices = new Voices(context, master);
    return context;
  }

  /** Plays something now, unless sound is off or still locked. */
  private play(sound: (voices: Voices, now: number) => void): void {
    if (!this.enabled) return;
    const context = this.ensure();
    if (!context || !this.voices || context.state !== 'running') return;
    sound(this.voices, context.currentTime);
  }

  /** What is heard while the camera moves in on a door. */
  suspense(kind: SuspenseKind, seconds: number): void {
    this.play((voices, now) => voices.suspense(kind, now, seconds));
  }

  /** A roll that speeds up, for the last door. */
  drumroll(seconds: number): void {
    this.play((voices, now) => voices.drumroll(now, seconds));
  }

  /** Somebody knocks from the inside. */
  knock(kind: KnockKind): void {
    this.play((voices, now) => voices.knock(kind, now));
  }

  /** The door swings open. */
  opening(kind: OpeningKind): void {
    this.play((voices, now) => voices.opening(kind, now));
  }

  /** The tune for the name. */
  jingle(jingle: Jingle, instrument: Instrument): void {
    this.play((voices, now) => voices.jingle(jingle, instrument, now));
  }

  /** A few bright ticks, for small moments. */
  sparkle(count = 5): void {
    this.play((voices, now) => voices.sparkle(now, count));
  }

  /** A short, soft click for selecting a door. */
  tick(): void {
    this.play((voices, now) => voices.tick(now));
  }

  /** A gift box of the sidebar dissolves, or somebody else takes over a door. */
  pop(): void {
    this.play((voices, now) => voices.pop(now));
  }

  /** Doors land in the grid. */
  thud(level = 0.3): void {
    this.play((voices, now) => voices.thud(now, level));
  }

  /** Bells in a rising chord, for the finale. */
  fanfare(): void {
    this.play((voices, now) => voices.fanfare(now));
  }
}
