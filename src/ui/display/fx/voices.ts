/**
 * The synthesis of all sounds. There are no audio files: every voice builds
 * a few oscillators and filtered noise and schedules them on an audio
 * context, starting at the time `at`. The class works on any context, so the
 * sounds can also be rendered offline and measured.
 */
import { frequencyOf, type Instrument, type Jingle } from './jingles';
import type { KnockKind, OpeningKind, SuspenseKind } from './soundscape';

/** One sine of a struck instrument: frequency ratio, share of the level, seconds it rings. */
type Overtone = readonly [ratio: number, amount: number, seconds: number];

interface Timbre {
  type: OscillatorType;
  attack: number;
  overtones: readonly Overtone[];
}

const TIMBRES: Record<Exclude<Instrument, 'brass'>, Timbre> = {
  bell: {
    type: 'sine',
    attack: 0.004,
    overtones: [
      [1, 1, 2.6],
      [2, 0.5, 1.9],
      [2.76, 0.32, 1.4],
      [5.4, 0.16, 0.8],
      [8.93, 0.07, 0.4],
    ],
  },
  glockenspiel: {
    type: 'sine',
    attack: 0.003,
    overtones: [
      [1, 1, 1.3],
      [2.76, 0.3, 0.55],
      [5.4, 0.14, 0.28],
      [8.93, 0.05, 0.14],
    ],
  },
  musicbox: {
    type: 'sine',
    attack: 0.002,
    overtones: [
      [1, 1, 1],
      [2, 0.2, 0.55],
      [3, 0.16, 0.38],
      [6.3, 0.07, 0.16],
    ],
  },
  celesta: {
    type: 'triangle',
    attack: 0.004,
    overtones: [
      [1, 1, 0.9],
      [2, 0.28, 0.45],
      [4, 0.08, 0.22],
    ],
  },
  harp: {
    type: 'triangle',
    attack: 0.003,
    overtones: [
      [1, 1, 1.1],
      [2, 0.3, 0.6],
      [3, 0.12, 0.35],
    ],
  },
};

/** Nothing above this frequency is played, it would only be harsh. */
const CEILING = 14000;

/** Semitones of a major scale and of a five-note scale, for runs. */
const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;
const PENTATONIC = [0, 2, 4, 7, 9] as const;

export class Voices {
  private readonly noise: AudioBuffer;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly out: AudioNode,
    private readonly random: () => number = Math.random,
  ) {
    this.noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
  }

  /* ---------- building blocks ---------- */

  /** A tone that fades in and out and can glide from one pitch to another. */
  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    start: number,
    length: number,
    peak: number,
    attack = 0.01,
  ): void {
    const { context } = this;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    if (to !== from)
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + Math.min(attack, length * 0.98));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(this.out);
    oscillator.start(start);
    oscillator.stop(start + length + 0.05);
  }

  /** Filtered noise whose filter can sweep. */
  private hiss(
    filterType: BiquadFilterType,
    from: number,
    to: number,
    start: number,
    length: number,
    peak: number,
    attack: number,
    q = 1,
  ): void {
    const { context } = this;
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
    gain.gain.exponentialRampToValueAtTime(peak, start + Math.min(attack, length * 0.98));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(gain).connect(this.out);
    source.start(start, this.random());
    source.stop(start + length + 0.05);
  }

  /** One note of an instrument. Struck instruments ring out, brass holds for `hold` seconds. */
  private ring(
    instrument: Instrument,
    frequency: number,
    start: number,
    level: number,
    hold = 0.4,
  ): void {
    if (instrument === 'brass') {
      this.brass(frequency, start, hold, level);
      return;
    }
    const timbre = TIMBRES[instrument];
    for (const [ratio, amount, seconds] of timbre.overtones) {
      const pitch = frequency * ratio;
      if (pitch > CEILING) continue;
      this.tone(timbre.type, pitch, pitch, start, seconds, level * amount, timbre.attack);
    }
  }

  /** A brass-like note: a sawtooth whose filter opens with the attack. */
  private brass(frequency: number, start: number, hold: number, level: number): void {
    const { context } = this;
    const end = start + hold;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(500, start);
    filter.frequency.exponentialRampToValueAtTime(3200, start + 0.06);
    filter.frequency.exponentialRampToValueAtTime(1500, end + 0.2);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(level * 0.85, Math.max(end, start + 0.04));
    gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.25);
    filter.connect(gain).connect(this.out);
    // two slightly detuned oscillators make the note wider
    for (const detune of [-5, 6]) {
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.frequency.value = frequency;
      oscillator.detune.value = detune;
      oscillator.connect(filter);
      oscillator.start(start);
      oscillator.stop(end + 0.3);
    }
  }

  /* ---------- suspense: while the camera moves in ---------- */

  suspense(kind: SuspenseKind, at: number, seconds: number): void {
    switch (kind) {
      case 'swell':
        this.swell(at, seconds);
        break;
      case 'shimmer':
        this.shimmer(at, seconds);
        break;
      case 'sleigh':
        this.sleigh(at, seconds);
        break;
      case 'riser':
        this.riser(at, seconds);
        break;
      case 'ratchet':
        this.ratchet(at, seconds);
        break;
      case 'strings':
        this.strings(at, seconds);
        break;
      case 'steps':
        this.steps(at, seconds);
        break;
    }
  }

  /** A deep tone that swells. */
  private swell(at: number, seconds: number): void {
    this.tone('sine', 55, 82, at, seconds + 0.25, 0.5, seconds * 0.9);
    this.tone('triangle', 110, 165, at, seconds + 0.2, 0.16, seconds * 0.95);
    this.hiss('lowpass', 180, 1400, at, seconds + 0.2, 0.12, seconds * 0.95);
  }

  /** Bright glitter that gets denser. */
  private shimmer(at: number, seconds: number): void {
    const count = Math.max(6, Math.round(seconds * 16));
    for (let i = 0; i < count; i++) {
      const progress = i / count;
      const frequency = 1900 + this.random() * 3200;
      // the gaps shrink towards the end
      const time = at + seconds * progress ** 0.7;
      this.tone('sine', frequency, frequency * 1.01, time, 0.24, 0.03 + progress * 0.07, 0.003);
    }
    this.hiss('highpass', 2500, 7000, at, seconds + 0.2, 0.05, seconds * 0.95);
    this.tone('sine', 880, 1320, at, seconds + 0.15, 0.06, seconds * 0.95);
  }

  /** Sleigh bells, shaken faster and louder. */
  private sleigh(at: number, seconds: number): void {
    let time = 0;
    let beat = 0;
    while (time < seconds) {
      const progress = time / seconds;
      const accent = beat % 2 === 0 ? 1 : 0.6;
      const level = (0.05 + progress * 0.12) * accent;
      for (const frequency of [2637, 3136, 3951, 5274]) {
        const pitch = frequency * (0.985 + this.random() * 0.03);
        this.tone('sine', pitch, pitch, at + time, 0.1, level * 0.45, 0.002);
      }
      this.hiss('highpass', 6500, 5500, at + time, 0.06, level * 0.9, 0.002);
      time += 0.13 - progress * 0.04;
      beat++;
    }
  }

  /** A rush of air that rises. */
  private riser(at: number, seconds: number): void {
    this.hiss('bandpass', 300, 3600, at, seconds + 0.15, 0.3, seconds * 0.95, 1.5);
    this.tone('sine', 196, 784, at, seconds + 0.1, 0.14, seconds * 0.95);
    this.tone('triangle', 98, 392, at, seconds + 0.1, 0.1, seconds * 0.95);
  }

  /** A toy that is wound up, click by click. */
  private ratchet(at: number, seconds: number): void {
    let time = 0;
    while (time < seconds) {
      const progress = time / seconds;
      const level = 0.08 + progress * 0.14;
      const pitch = 700 + progress * 700;
      this.tone('triangle', pitch, pitch * 0.6, at + time, 0.035, level, 0.002);
      this.hiss('bandpass', 2600, 1800, at + time, 0.02, level * 0.6, 0.002, 2);
      time += 0.11 - progress * 0.065;
    }
    this.tone('sine', 65, 98, at, seconds + 0.15, 0.3, seconds * 0.9);
  }

  /** Strings that tremble on an open chord and get louder. */
  private strings(at: number, seconds: number): void {
    const { context } = this;
    const end = at + seconds + 0.2;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, at);
    filter.frequency.exponentialRampToValueAtTime(2200, at + seconds);
    const tremble = context.createGain();
    tremble.gain.value = 0.65;
    const wobble = context.createOscillator();
    wobble.frequency.value = 11;
    const depth = context.createGain();
    depth.gain.value = 0.35;
    wobble.connect(depth).connect(tremble.gain);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.12, at + seconds * 0.95);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    filter.connect(tremble).connect(gain).connect(this.out);
    for (const frequency of [146.83, 220, 293.66, 440]) {
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.frequency.value = frequency;
      oscillator.detune.value = this.random() * 14 - 7;
      oscillator.connect(filter);
      oscillator.start(at);
      oscillator.stop(end + 0.05);
    }
    wobble.start(at);
    wobble.stop(end + 0.05);
  }

  /** A scale that climbs, each step a little sooner and louder. */
  private steps(at: number, seconds: number): void {
    const count = Math.max(5, Math.min(14, Math.round(seconds * 5.5)));
    for (let i = 0; i < count; i++) {
      const progress = i / count;
      const degree = MAJOR[i % MAJOR.length] as number;
      const midi = 72 + degree + 12 * Math.floor(i / MAJOR.length);
      const time = at + seconds * progress ** 0.8;
      this.ring('glockenspiel', frequencyOf(midi), time, 0.1 + progress * 0.16);
    }
    this.tone('sine', 65, 87, at, seconds + 0.15, 0.25, seconds * 0.9);
  }

  /** A roll that speeds up, for the last door. */
  drumroll(at: number, seconds: number): void {
    let time = 0;
    while (time < seconds) {
      const progress = time / seconds;
      const level = 0.06 + progress * 0.22;
      this.hiss('bandpass', 1700, 900, at + time, 0.07, level, 0.004, 0.9);
      this.tone('triangle', 190, 120, at + time, 0.06, level * 0.6, 0.003);
      time += 0.085 - progress * 0.045;
    }
    // a soft cymbal at the end
    this.hiss('highpass', 5200, 3800, at + seconds, 1.4, 0.16, 0.01);
  }

  /* ---------- knocking from the inside ---------- */

  knock(kind: KnockKind, at: number): void {
    // no two knocks are exactly alike
    const tune = 0.94 + this.random() * 0.12;
    switch (kind) {
      case 'wood':
        this.tone('sine', 150 * tune, 58 * tune, at, 0.16, 0.7, 0.004);
        this.hiss('bandpass', 900, 500, at, 0.05, 0.18, 0.003, 2);
        break;
      case 'hollow':
        this.tone('sine', 250 * tune, 125 * tune, at, 0.13, 0.55, 0.003);
        this.tone('sine', 520 * tune, 310 * tune, at, 0.05, 0.16, 0.002);
        this.hiss('bandpass', 1600, 900, at, 0.04, 0.16, 0.002, 3);
        break;
      case 'muffled':
        this.tone('sine', 100 * tune, 46 * tune, at, 0.22, 0.85, 0.006);
        this.hiss('lowpass', 420, 160, at, 0.09, 0.3, 0.004);
        break;
      case 'glass':
        this.tone('sine', 1568 * tune, 1568 * tune, at, 0.11, 0.22, 0.002);
        this.tone('sine', 2349 * tune, 2349 * tune, at, 0.07, 0.1, 0.002);
        this.tone('sine', 180 * tune, 90 * tune, at, 0.08, 0.3, 0.003);
        this.hiss('highpass', 5000, 4000, at, 0.02, 0.1, 0.002);
        break;
    }
  }

  /* ---------- the door swings open ---------- */

  opening(kind: OpeningKind, at: number): void {
    switch (kind) {
      case 'creak':
        this.creak(at);
        break;
      case 'whoosh':
        this.hiss('bandpass', 350, 3400, at, 0.5, 0.34, 0.3, 0.9);
        this.hiss('bandpass', 3000, 700, at + 0.28, 0.45, 0.16, 0.05, 0.9);
        this.tone('sine', 82, 52, at, 0.45, 0.3, 0.05);
        break;
      case 'harp':
        for (let i = 0; i < 11; i++) {
          const degree = PENTATONIC[i % PENTATONIC.length] as number;
          const midi = 60 + degree + 12 * Math.floor(i / PENTATONIC.length);
          this.ring('harp', frequencyOf(midi), at + i * 0.042, 0.09 + i * 0.006);
        }
        break;
      case 'chimes':
        for (let i = 0; i < 9; i++) {
          const degree = PENTATONIC[Math.floor(this.random() * PENTATONIC.length)] as number;
          const midi = 84 + degree + 12 * Math.floor(this.random() * 2);
          const time = at + i * 0.075 + this.random() * 0.04;
          this.ring('glockenspiel', frequencyOf(midi), time, 0.1);
        }
        break;
      case 'pop':
        this.tone('sine', 280, 1100, at, 0.09, 0.5, 0.004);
        this.hiss('bandpass', 1800, 4200, at, 0.07, 0.22, 0.003, 1.5);
        this.sparkle(at + 0.12, 4);
        break;
      case 'zing':
        this.tone('sine', 500, 2600, at, 0.55, 0.13, 0.3);
        this.tone('triangle', 1000, 5200, at, 0.55, 0.045, 0.3);
        this.hiss('highpass', 3000, 8000, at, 0.55, 0.05, 0.35);
        this.sparkle(at + 0.4, 5);
        break;
    }
  }

  /** The hinge of the door. */
  private creak(at: number): void {
    const { context } = this;
    const oscillator = context.createOscillator();
    oscillator.type = 'sawtooth';
    oscillator.frequency.setValueAtTime(92, at);
    oscillator.frequency.linearRampToValueAtTime(168, at + 0.32);
    oscillator.frequency.linearRampToValueAtTime(120, at + 0.62);
    const wobble = context.createOscillator();
    wobble.frequency.value = 23;
    const depth = context.createGain();
    depth.gain.value = 16;
    wobble.connect(depth).connect(oscillator.frequency);
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 7;
    filter.frequency.setValueAtTime(700, at);
    filter.frequency.linearRampToValueAtTime(1500, at + 0.55);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.14, at + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.66);
    oscillator.connect(filter).connect(gain).connect(this.out);
    oscillator.start(at);
    wobble.start(at);
    oscillator.stop(at + 0.7);
    wobble.stop(at + 0.7);
    this.hiss('bandpass', 500, 2600, at + 0.05, 0.7, 0.14, 0.3, 0.8);
  }

  /* ---------- the name ---------- */

  /** Plays a tune on one instrument. Chords share the level, so they are not louder. */
  jingle(jingle: Jingle, instrument: Instrument, at: number): void {
    let time = at;
    jingle.steps.forEach(([pitch, beats, level = 1], index) => {
      const pitches = typeof pitch === 'number' ? [pitch] : pitch;
      const each = (0.36 * level) / Math.sqrt(pitches.length);
      const length = beats * jingle.beat;
      // the last chord of a brass tune is held, the ones before make room for the next
      const hold = index === jingle.steps.length - 1 ? length : length * 0.8;
      for (const semitones of pitches) {
        this.ring(instrument, frequencyOf(jingle.root + semitones), time, each, hold);
      }
      time += length;
    });
  }

  /** A bell with a soft echo a fifth above. */
  private chime(frequency: number, at: number): void {
    this.ring('bell', frequency, at, 0.4);
    this.ring('bell', frequency * 1.5, at + 0.16, 0.2);
  }

  /** Bells in a rising chord, for the finale. */
  fanfare(at: number): void {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((note, i) => {
      this.chime(note, at + i * 0.19);
    });
  }

  /* ---------- small moments ---------- */

  /** A few bright ticks. */
  sparkle(at: number, count = 5): void {
    for (let i = 0; i < count; i++) {
      const frequency = 1800 + this.random() * 2600;
      this.tone('sine', frequency, frequency * 1.02, at + i * 0.055, 0.22, 0.07, 0.003);
    }
  }

  /** A short, soft click for selecting a door. */
  tick(at: number): void {
    this.tone('sine', 880, 660, at, 0.07, 0.12, 0.003);
  }

  /** A gift box of the sidebar dissolves. */
  pop(at: number): void {
    this.tone('sine', 520, 1040, at, 0.12, 0.18, 0.004);
  }

  /** Doors land in the grid. */
  thud(at: number, level = 0.3): void {
    this.tone('sine', 120, 52, at, 0.14, level, 0.004);
  }
}
