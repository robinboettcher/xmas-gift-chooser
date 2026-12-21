/**
 * Particles on one canvas above the calendar: gold dust, snow, star sparks
 * and confetti. The loop only runs while something is on screen.
 */
import type { ParticleKind } from './variants';

interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  rotation: number;
  spin: number;
  /** phase for twinkling and swaying */
  phase: number;
  life: number;
  maxLife: number;
  color: string;
  sprite: HTMLCanvasElement | null;
}

export interface BurstOptions {
  colors: readonly string[];
  count: number;
  /** start speed in screen heights per second */
  speed?: number;
  /** radius around the origin in which particles start, in px */
  spread?: number;
  /** direction in radians and width of the cone; a full circle by default */
  angle?: number;
  cone?: number;
  life?: number;
}

const MAX_PARTICLES = 1400;
/**
 * The canvas never gets more pixels than a 2560 x 1440 screen has. On a 4K
 * TV it is stretched a little instead; the particles are soft and nobody
 * sees that, but the laptop has less than half as many pixels to fill.
 */
const MAX_PIXELS = 2560 * 1440;
const TAU = Math.PI * 2;

export class ParticleField {
  private readonly context: CanvasRenderingContext2D;
  private readonly particles: Particle[] = [];
  private readonly sprites = new Map<string, HTMLCanvasElement>();
  private width = 0;
  private height = 0;
  private scale = 1;
  private frame = 0;
  private last = 0;
  private ambient: { kind: ParticleKind; colors: readonly string[]; perSecond: number } | null =
    null;
  private ambientDebt = 0;
  private readonly rain = new Set<{
    kind: ParticleKind;
    colors: readonly string[];
    perSecond: number;
    debt: number;
  }>();
  private readonly observer: ResizeObserver;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas is not available');
    this.context = context;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.particles.length = 0;
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width;
    this.height = rect.height;
    const fits = Math.sqrt(MAX_PIXELS / Math.max(1, rect.width * rect.height));
    this.scale = Math.min(window.devicePixelRatio || 1, 2, fits);
    this.canvas.width = Math.round(rect.width * this.scale);
    this.canvas.height = Math.round(rect.height * this.scale);
    this.draw();
  }

  /** A soft glowing dot, drawn once per colour and then stamped. */
  private glow(color: string): HTMLCanvasElement {
    let sprite = this.sprites.get(color);
    if (sprite) return sprite;
    sprite = document.createElement('canvas');
    sprite.width = sprite.height = 64;
    const context = sprite.getContext('2d');
    if (context) {
      const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(0.18, color);
      gradient.addColorStop(0.45, `${color}66`);
      gradient.addColorStop(1, `${color}00`);
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
    }
    this.sprites.set(color, sprite);
    return sprite;
  }

  private spawn(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    life: number,
  ): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    const unit = this.height / 1080;
    const random = Math.random();
    const base: Particle = {
      kind,
      x,
      y,
      vx,
      vy,
      gravity: 0,
      drag: 0.6,
      size: 6 * unit,
      rotation: Math.random() * TAU,
      spin: (Math.random() - 0.5) * 6,
      phase: Math.random() * TAU,
      life,
      maxLife: life,
      color,
      sprite: null,
    };
    if (kind === 'dust') {
      base.size = (5 + random * 12) * unit;
      base.gravity = 60 * unit;
      base.drag = 1.4;
      base.sprite = this.glow(color);
    } else if (kind === 'snow') {
      base.size = (6 + random * 14) * unit;
      base.gravity = 45 * unit;
      base.drag = 1.1;
      base.sprite = this.glow(color);
    } else if (kind === 'star') {
      base.size = (7 + random * 13) * unit;
      base.gravity = 120 * unit;
      base.drag = 1.0;
    } else {
      base.size = (9 + random * 9) * unit;
      base.gravity = 520 * unit;
      base.drag = 0.9;
      base.spin = (Math.random() - 0.5) * 14;
    }
    this.particles.push(base);
    this.wake();
  }

  /** A burst of particles from one point. */
  burst(kind: ParticleKind, x: number, y: number, options: BurstOptions): void {
    const speed = (options.speed ?? 0.5) * this.height;
    const spread = options.spread ?? 0;
    const cone = options.cone ?? TAU;
    const angle = options.angle ?? 0;
    for (let i = 0; i < options.count; i++) {
      const direction = angle + (Math.random() - 0.5) * cone;
      const velocity = speed * (0.25 + Math.random() * 0.75);
      const radius = Math.sqrt(Math.random()) * spread;
      const offset = Math.random() * TAU;
      const color = options.colors[i % options.colors.length] ?? '#ffffff';
      const life = (options.life ?? 1.8) * (0.6 + Math.random() * 0.7);
      this.spawn(
        kind,
        x + Math.cos(offset) * radius,
        y + Math.sin(offset) * radius,
        Math.cos(direction) * velocity,
        Math.sin(direction) * velocity,
        color,
        life,
      );
    }
  }

  /** Quiet, endless fall from the top edge, e.g. snow while nothing happens. */
  setAmbient(
    kind: ParticleKind | null,
    colors: readonly string[] = ['#ffffff'],
    perSecond = 5,
  ): void {
    this.ambient = kind === null ? null : { kind, colors, perSecond };
    if (this.ambient) this.wake();
  }

  /** Adds a fall from the top edge. Returns a function that stops it. */
  startRain(kind: ParticleKind, colors: readonly string[], perSecond: number): () => void {
    const entry = { kind, colors, perSecond, debt: 0 };
    this.rain.add(entry);
    this.wake();
    return () => this.rain.delete(entry);
  }

  clear(): void {
    this.particles.length = 0;
    this.rain.clear();
    this.draw();
  }

  private wake(): void {
    if (this.frame !== 0) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame((time) => this.tick(time));
  }

  private fall(kind: ParticleKind, colors: readonly string[], count: number): void {
    for (let i = 0; i < count; i++) {
      const color = colors[Math.floor(Math.random() * colors.length)] ?? '#ffffff';
      const unit = this.height / 1080;
      const vy = (kind === 'confetti' ? 120 : 30 + Math.random() * 40) * unit;
      this.spawn(
        kind,
        Math.random() * this.width,
        -20 * unit,
        (Math.random() - 0.5) * 40 * unit,
        vy,
        color,
        9 + Math.random() * 6,
      );
    }
  }

  private tick(time: number): void {
    const dt = Math.min(0.05, (time - this.last) / 1000);
    this.last = time;

    if (this.ambient) {
      this.ambientDebt += this.ambient.perSecond * dt;
      const count = Math.floor(this.ambientDebt);
      this.ambientDebt -= count;
      this.fall(this.ambient.kind, this.ambient.colors, count);
    }
    for (const entry of this.rain) {
      entry.debt += entry.perSecond * dt;
      const count = Math.floor(entry.debt);
      entry.debt -= count;
      this.fall(entry.kind, entry.colors, count);
    }

    const limit = this.height + 40;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i] as Particle;
      p.life -= dt;
      if (p.life <= 0 || p.y > limit) {
        this.particles.splice(i, 1);
        continue;
      }
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy = p.vy * drag + p.gravity * dt;
      p.phase += dt * 2.2;
      // snow and dust sway a little, like in still air
      const sway =
        p.kind === 'snow' || p.kind === 'dust' ? Math.sin(p.phase) * 18 * (this.height / 1080) : 0;
      p.x += (p.vx + sway) * dt;
      p.y += p.vy * dt;
      p.rotation += p.spin * dt;
    }

    this.draw();

    if (this.particles.length > 0 || this.ambient || this.rain.size > 0) {
      this.frame = requestAnimationFrame((next) => this.tick(next));
    } else {
      this.frame = 0;
    }
  }

  private draw(): void {
    const context = this.context;
    context.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    context.clearRect(0, 0, this.width, this.height);
    for (const p of this.particles) {
      const age = 1 - p.life / p.maxLife;
      // fade in quickly, fade out over the last third
      const fade = Math.min(1, age * 8) * Math.min(1, (p.life / p.maxLife) * 3);
      if (p.sprite) {
        const twinkle = p.kind === 'dust' ? 0.65 + 0.35 * Math.sin(p.phase * 3) : 1;
        context.globalAlpha = fade * twinkle;
        const size = p.size * 2.2;
        context.drawImage(p.sprite, p.x - size / 2, p.y - size / 2, size, size);
      } else if (p.kind === 'star') {
        context.globalAlpha = fade * (0.6 + 0.4 * Math.sin(p.phase * 4));
        context.fillStyle = p.color;
        const cos = Math.cos(p.rotation);
        const sin = Math.sin(p.rotation);
        context.setTransform(
          this.scale * cos,
          this.scale * sin,
          -this.scale * sin,
          this.scale * cos,
          this.scale * p.x,
          this.scale * p.y,
        );
        const long = p.size;
        const short = p.size * 0.22;
        context.beginPath();
        for (let i = 0; i < 8; i++) {
          const radius = i % 2 === 0 ? long : short;
          const angle = (i / 8) * TAU;
          context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
        }
        context.closePath();
        context.fill();
        context.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      } else {
        // confetti: a small sheet of paper that tumbles
        context.globalAlpha = fade;
        context.fillStyle = p.color;
        const cos = Math.cos(p.rotation);
        const sin = Math.sin(p.rotation);
        const flip = Math.cos(p.phase * 2.4);
        context.setTransform(
          this.scale * cos,
          this.scale * sin,
          -this.scale * sin * flip,
          this.scale * cos * flip,
          this.scale * p.x,
          this.scale * p.y,
        );
        context.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
        context.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      }
    }
    context.globalAlpha = 1;
  }
}
