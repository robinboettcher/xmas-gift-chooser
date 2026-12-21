/**
 * The advent calendar: one square door per gift.
 *
 * Opening a door is one continuous choreography on a single GSAP timeline:
 * camera in, knocking, the leaf swings open and dissolves, the photo shows
 * as a silhouette, turns sharp and flies into the large reveal.
 * Only transform and opacity are animated.
 */
import gsap from 'gsap';
import type { Door, Player } from '../../../../core/types';
import { avatar } from '../../../avatar';
import { h } from '../../../dom';
import { attrs, onLanguage, t } from '../../../i18n';
import { bestGrid, doorTone } from '../../../layout';
import type { Soundscape } from '../../fx/soundscape';
import { BOUNCY, LIVELY, SMOOTH } from '../../fx/spring';
import type { Variant } from '../../fx/variants';
import { colorIndexOf, type GameMode, type ModeContext } from '../../mode';
import type { Box, RevealContent } from '../../reveal';

export interface DoorShow {
  door: number;
  /** the last door of the calendar gets a longer build-up */
  last: boolean;
  variant: Variant;
  /** the sounds of this opening, they change from door to door */
  sounds: Soundscape;
  reveal: RevealContent;
}

interface Camera {
  x: number;
  y: number;
  scale: number;
}

const IDENTITY: Camera = { x: 0, y: 0, scale: 1 };

/** how dark the other doors get while one opens */
const DIMMED = 0.78;

export class DoorsMode implements GameMode {
  private ctx!: ModeContext;
  private area!: HTMLElement;
  private readonly camera = h('div', { class: 'camera' });
  private readonly grid = attrs(h('div', { class: 'calendar', role: 'group' }), {
    'aria-label': (m) => m.common.calendar,
  });
  /** one sheet that darkens every door but the one that opens */
  private readonly dim = h('div', { class: 'calendar-dim', 'aria-hidden': 'true' });
  private readonly rays = h('div', { class: 'rays', 'aria-hidden': 'true' });
  private readonly flash = h('div', { class: 'flash', 'aria-hidden': 'true' });
  private readonly doors = new Map<number, HTMLElement>();
  private cam: Camera = { ...IDENTITY };
  private timeline: gsap.core.Timeline | null = null;
  private wave: gsap.core.Timeline | null = null;
  private observer: ResizeObserver | null = null;
  private selected: number | null = null;
  /** door whose photo is currently shown in the reveal instead of the niche */
  private away: number | null = null;
  private idleTimer = 0;
  columns = 1;

  /* ---------- lifecycle ---------- */

  mount(el: HTMLElement, ctx: ModeContext): void {
    this.ctx = ctx;
    this.area = el;
    this.camera.append(this.grid, this.dim);
    el.append(this.camera, this.rays, this.flash);
    this.grid.addEventListener('click', (event) => {
      const door = (event.target as HTMLElement).closest<HTMLElement>('.door');
      if (door && !door.classList.contains('is-open')) ctx.onPick(Number(door.dataset.number));
    });
    this.observer = new ResizeObserver(() => this.layout());
    this.observer.observe(el);
    onLanguage(this.grid, () => this.relabel());
    this.render();
    this.scheduleIdleGlint();
  }

  unmount(): void {
    this.cancel();
    this.stopWave();
    window.clearTimeout(this.idleTimer);
    this.observer?.disconnect();
    this.camera.remove();
    this.rays.remove();
    this.flash.remove();
  }

  /* ---------- rendering ---------- */

  /**
   * Brings the doors in line with the game state. Open doors are drawn
   * without a leaf. Doors that did not change keep their element, so photos
   * do not flicker when something else changes.
   */
  render(): void {
    const game = this.ctx.game();
    const players = this.ctx.players();
    const before = [...this.doors.keys()].join();
    const sameOrder = before === game.doors.map((door) => door.number).join();
    const next = new Map<number, HTMLElement>();
    for (const door of game.doors) {
      const signature = this.signature(door, players);
      const existing = sameOrder ? this.doors.get(door.number) : undefined;
      if (existing && existing.dataset.signature === signature) {
        next.set(door.number, existing);
        continue;
      }
      const el = this.buildDoor(door, players);
      el.dataset.signature = signature;
      if (existing) existing.replaceWith(el);
      next.set(door.number, el);
    }
    this.doors.clear();
    next.forEach((el, number) => this.doors.set(number, el));
    if (!sameOrder) this.grid.replaceChildren(...next.values());
    for (const [number, el] of this.doors) {
      el.classList.toggle(
        'is-selected',
        number === this.selected && !el.classList.contains('is-open'),
      );
      el.classList.toggle('is-away', number === this.away);
    }
    this.grid.classList.toggle('has-selection', this.selected !== null);
    this.layout();
  }

  private label(door: Door, players: readonly Player[]): string {
    if (door.openedBy === undefined) return t().game.doorLabel(door.number);
    const name = players.find((p) => p.id === door.openedBy)?.name ?? '';
    return t().game.doorOpened(door.number, name);
  }

  /** The language changed: only the labels are rewritten, running animations stay untouched. */
  private relabel(): void {
    const players = this.ctx.players();
    for (const door of this.ctx.game().doors) {
      this.doors.get(door.number)?.setAttribute('aria-label', this.label(door, players));
    }
  }

  /** The photo a door shows: the one drawn for it, or the main photo if that was deleted. */
  private photoOf(door: Door, player: Player | undefined): string | undefined {
    return door.photo !== undefined && player?.photos.includes(door.photo)
      ? door.photo
      : player?.photos[0];
  }

  /** Everything a door element depends on. */
  private signature(door: Door, players: readonly Player[]): string {
    if (door.openedBy === undefined) return 'closed';
    const player = players.find((p) => p.id === door.openedBy);
    return [
      'open',
      door.openedBy,
      colorIndexOf(players, door.openedBy),
      this.photoOf(door, player) ?? '',
      player?.name ?? '',
    ].join('|');
  }

  private buildDoor(door: Door, players: readonly Player[]): HTMLElement {
    const open = door.openedBy !== undefined;
    const player = players.find((p) => p.id === door.openedBy);
    const slot = h('div', { class: 'door__slot' });
    const niche = h('div', { class: 'door__niche' }, h('div', { class: 'door__light' }), slot);
    const el = h(
      'div',
      {
        class: `door door--${doorTone(door.number)}`,
        dataset: { number: door.number },
        role: 'button',
        'aria-label': this.label(door, players),
        'aria-disabled': open ? 'true' : undefined,
      },
      niche,
    );
    if (open) {
      el.classList.add('is-open');
      const name = player?.name ?? '';
      slot.append(
        avatar(
          name,
          colorIndexOf(players, door.openedBy),
          this.photoOf(door, player),
          'avatar--door',
        ),
      );
      niche.append(h('div', { class: 'door__name' }, name));
    } else {
      el.append(
        h(
          'div',
          { class: 'door__leaf' },
          h('span', { class: 'door__number' }, String(door.number)),
          h('i', { class: 'door__sheen' }),
        ),
        h('div', { class: 'door__gap' }),
      );
    }
    return el;
  }

  /** Picks the number of columns that makes the doors as large as possible. */
  layout(): void {
    const count = this.doors.size;
    if (count === 0) return;
    const style = getComputedStyle(this.grid);
    const gap = parseFloat(style.columnGap) || 0;
    const fit = bestGrid(count, this.area.clientWidth, this.area.clientHeight, gap);
    this.columns = fit.columns;
    this.grid.style.setProperty('--columns', String(fit.columns));
    this.grid.style.setProperty('--door', `${fit.size}px`);
  }

  setSelected(number: number | null): void {
    if (this.selected !== null) this.doors.get(this.selected)?.classList.remove('is-selected');
    this.selected = number;
    if (number !== null) this.doors.get(number)?.classList.add('is-selected');
    this.grid.classList.toggle('has-selection', number !== null);
  }

  /** Marks the door whose photo is on its way or in the reveal. */
  setAway(number: number | null): void {
    if (this.away !== null) this.doors.get(this.away)?.classList.remove('is-away');
    this.away = number;
    if (number !== null) this.doors.get(number)?.classList.add('is-away');
  }

  /**
   * Somebody else takes over the open door behind the reveal: its niche gets
   * the new photo and name, the stage around it stays as it is.
   */
  refresh(number: number): void {
    const active = this.doors.get(number)?.classList.contains('is-active') ?? false;
    this.render();
    if (active) this.doors.get(number)?.classList.add('is-active');
  }

  /* ---------- geometry ---------- */

  private applyCamera(camera: Camera): void {
    this.cam = { ...camera };
    gsap.set(this.camera, {
      x: camera.x,
      y: camera.y,
      scale: camera.scale,
      transformOrigin: '0 0',
    });
  }

  /** Centre and size of an element in the untransformed calendar, in px from the camera origin. */
  private local(el: Element): Box {
    const rect = el.getBoundingClientRect();
    const origin = this.area.getBoundingClientRect();
    const { x, y, scale } = this.cam;
    return {
      x: (rect.left + rect.width / 2 - origin.left - x) / scale,
      y: (rect.top + rect.height / 2 - origin.top - y) / scale,
      size: rect.width / scale,
    };
  }

  /** Where a box of the calendar ends up on screen for a given camera. */
  private onScreen(box: Box, camera: Camera): Box {
    const origin = this.area.getBoundingClientRect();
    return {
      x: origin.left + camera.x + box.x * camera.scale,
      y: origin.top + camera.y + box.y * camera.scale,
      size: box.size * camera.scale,
    };
  }

  /** The camera that puts a door large into the middle of the screen. */
  private closeUp(door: HTMLElement): Camera {
    const box = this.local(door);
    const origin = this.area.getBoundingClientRect();
    const target = Math.min(window.innerWidth, window.innerHeight) * 0.46;
    const scale = Math.max(1.4, Math.min(5.5, target / box.size));
    return {
      scale,
      x: window.innerWidth / 2 - origin.left - box.x * scale,
      y: window.innerHeight / 2 - origin.top - box.y * scale,
    };
  }

  /** Screen position of the photo in the niche of a door, with the camera at rest. */
  homeBox(number: number): Box | null {
    const slot = this.doors.get(number)?.querySelector('.door__slot');
    return slot ? this.onScreen(this.local(slot), IDENTITY) : null;
  }

  /* ---------- the show ---------- */

  play(_winner: Player, _photo: string | undefined, input: unknown): Promise<void> {
    const show = input as DoorShow;
    const door = this.doors.get(show.door);
    if (!door) return Promise.resolve();
    this.cancel();
    this.setSelected(null);

    if (this.ctx.reducedMotion()) return this.playReduced(show);

    const { particles, sound, reveal, chrome } = this.ctx;
    const leaf = door.querySelector<HTMLElement>('.door__leaf');
    const gap = door.querySelector<HTMLElement>('.door__gap');
    const light = door.querySelector<HTMLElement>('.door__light');
    const slot = door.querySelector<HTMLElement>('.door__slot');
    const niche = door.querySelector<HTMLElement>('.door__niche');
    if (!leaf || !gap || !light || !slot || !niche) return Promise.resolve();

    // The niche already holds everything, hidden behind the closed leaf: the
    // name, the sharp photo and above it a dark, blurred copy as silhouette.
    const { name, colorIndex, photo } = show.reveal;
    const sharp = avatar(name, colorIndex, photo, 'avatar--door');
    const shade = avatar(name, colorIndex, photo, 'avatar--door avatar--shade');
    const nameEl = h('div', { class: 'door__name' }, name);
    slot.replaceChildren(sharp, shade);
    niche.append(nameEl);
    gsap.set(nameEl, { opacity: 0 });
    // from now on the element is what render() would build for the open door
    const opened = this.ctx.game().doors.find((d) => d.number === show.door);
    if (opened) door.dataset.signature = this.signature(opened, this.ctx.players());

    const closeUp = this.closeUp(door);
    const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    // The camera centres the door, but the photo sits above the name, so the
    // light has to aim at the photo, not at the middle of the screen.
    const slotOnScreen = this.onScreen(this.local(slot), closeUp);
    const lightX = slotOnScreen.x - center.x;
    const lightY = slotOnScreen.y - center.y;
    const colors = show.variant.colors;
    const suspense = show.last ? 3.2 : 1.25;
    const knocks = show.last ? [0.5, 0.95, 1.4, 1.85, 2.25, 2.6, 2.9] : [0.42, 0.72, 0.98];

    document.documentElement.style.setProperty('--fx-light', show.variant.light);
    this.area.classList.add('is-showing');
    door.classList.add('is-active');
    // While the camera moves, the browser scales the picture it already has
    // instead of drawing the calendar again for every frame.
    this.camera.classList.add('is-moving');
    gsap.set(this.rays, { opacity: 0, scale: 0.3, rotation: 0, x: lightX, y: lightY });
    this.flash.style.setProperty('--flash-x', `${slotOnScreen.x}px`);
    this.flash.style.setProperty('--flash-y', `${slotOnScreen.y}px`);

    const timeline = gsap.timeline();
    this.timeline = timeline;

    /* 1. suspense: the camera moves in, something knocks from the inside */
    timeline
      .add(() => {
        if (show.last) sound.drumroll(suspense);
        else sound.suspense(show.sounds.suspense, suspense);
      }, 0)
      .to(chrome, { opacity: 0, duration: 0.5, ease: 'power1.out' }, 0)
      .to(this.dim, { opacity: DIMMED, duration: 0.6, ease: 'power1.out' }, 0)
      .to(
        this.camera,
        {
          x: closeUp.x,
          y: closeUp.y,
          scale: closeUp.scale,
          duration: Math.min(suspense, 1.15),
          ease: 'power3.inOut',
          onUpdate: () => {
            this.cam = {
              x: Number(gsap.getProperty(this.camera, 'x')),
              y: Number(gsap.getProperty(this.camera, 'y')),
              scale: Number(gsap.getProperty(this.camera, 'scaleX')),
            };
          },
          // arrived: now the door is drawn once more, sharp at its new size
          onComplete: () => this.camera.classList.remove('is-moving'),
        },
        0,
      )
      .to(light, { opacity: 1, duration: suspense, ease: 'power2.in' }, 0)
      .to(gap, { opacity: 1, duration: suspense, ease: 'power2.in' }, 0);

    knocks.forEach((at, i) => {
      const strength = 5 + i * 1.2;
      timeline
        .add(() => sound.knock(show.sounds.knock), at)
        .to(leaf, { rotationY: -strength, duration: 0.07, ease: 'power2.out' }, at)
        .to(leaf, { rotationY: 0, duration: 0.3, ease: 'elastic.out(1.1, 0.4)' }, at + 0.07)
        .fromTo(
          door,
          { x: 0 },
          {
            x: (i % 2 === 0 ? 1 : -1) * 0.018 * door.offsetWidth,
            duration: 0.05,
            yoyo: true,
            repeat: 1,
            ease: 'power1.inOut',
          },
          at,
        );
    });

    /* 2. the leaf swings open around its left edge and dissolves on the way */
    timeline
      .addLabel('open', suspense)
      .add(() => {
        sound.opening(show.sounds.opening);
        particles.burst(show.variant.particle, slotOnScreen.x, slotOnScreen.y, {
          colors,
          count: 150,
          speed: 0.75,
          spread: slotOnScreen.size * 0.4,
          life: 2.2,
        });
      }, 'open')
      .to(leaf, { rotationY: -118, duration: 0.95, ease: LIVELY.ease }, 'open')
      .to(leaf, { opacity: 0, duration: 0.5, ease: 'power1.in' }, 'open+=0.4')
      .to(gap, { opacity: 0, duration: 0.25 }, 'open')
      .add(() => {
        // the leaf dissolves into a few flecks of its own colour
        particles.burst('confetti', center.x - slotOnScreen.size * 0.9, center.y, {
          colors: [getComputedStyle(leaf).backgroundColor, ...colors],
          count: 36,
          speed: 0.35,
          spread: slotOnScreen.size * 0.5,
          angle: Math.PI,
          cone: Math.PI * 0.9,
          life: 1.3,
        });
      }, 'open+=0.5')
      // one soft flash of light, then rays that turn slowly
      .fromTo(
        this.flash,
        { opacity: 0 },
        { opacity: 0.5, duration: 0.22, ease: 'power2.out' },
        'open+=0.08',
      )
      .to(this.flash, { opacity: 0, duration: 0.7, ease: 'power2.inOut' }, 'open+=0.3')
      .to(this.rays, { opacity: 0.85, scale: 1, duration: 0.7, ease: 'power2.out' }, 'open+=0.05')
      .to(this.rays, { rotation: 40, duration: 5, ease: 'none' }, 'open+=0.05')
      .to(this.rays, { opacity: 0.35, duration: 1.2, ease: 'power1.inOut' }, 'open+=0.9');

    /* 3. the silhouette in the backlight turns sharp and colourful */
    timeline
      .addLabel('sharpen', 'open+=0.75')
      .to(shade, { opacity: 0, duration: 0.7, ease: 'power2.inOut' }, 'sharpen')
      .to(light, { opacity: 0.35, duration: 0.7, ease: 'power1.inOut' }, 'sharpen')
      /* 4. the photo leaves the niche and grows into the reveal: same picture, no cut */
      .addLabel('lift', 'sharpen+=0.75')
      .add(() => {
        leaf.remove();
        gap.remove();
        shade.remove();
        this.setAway(show.door);
        door.classList.add('is-open');
        door.setAttribute('aria-disabled', 'true');
        if (opened) door.setAttribute('aria-label', this.label(opened, this.ctx.players()));
      }, 'lift')
      .add(
        reveal.enter(show.reveal, slotOnScreen, (hero) => {
          sound.jingle(show.sounds.jingle, show.sounds.instrument);
          particles.burst(show.variant.particle, hero.x, hero.y, {
            colors,
            count: 110,
            speed: 0.5,
            spread: hero.size * 0.55,
            life: 2.6,
          });
          // slow particles keep sinking while the reveal stands
          particles.setAmbient(show.variant.particle, colors, 7);
        }),
        'lift',
      )
      .to(this.rays, { opacity: 0, duration: 0.8, ease: 'power1.in' }, 'lift+=0.2');

    return new Promise<void>((resolve) => {
      timeline.eventCallback('onComplete', () => {
        this.timeline = null;
        resolve();
      });
      // a cancelled show resolves too, the caller checks whether it still applies
      timeline.eventCallback('onInterrupt', () => resolve());
    });
  }

  private playReduced(show: DoorShow): Promise<void> {
    const { reveal, sound } = this.ctx;
    this.setAway(show.door);
    this.render();
    sound.jingle(show.sounds.jingle, show.sounds.instrument);
    const timeline = reveal.fadeIn(show.reveal);
    this.timeline = timeline;
    return new Promise<void>((resolve) => {
      timeline.eventCallback('onComplete', () => {
        this.timeline = null;
        resolve();
      });
      timeline.eventCallback('onInterrupt', () => resolve());
    });
  }

  /**
   * The way back after "Weiter": the photo flies home into its niche and the
   * camera returns to the whole calendar. `onLanding` fires when the photo
   * arrives, for the sidebar.
   */
  settle(number: number, onLanding: () => void): Promise<void> {
    const { reveal, chrome, particles } = this.ctx;
    this.timeline?.kill();
    particles.setAmbient(null);
    const door = this.doors.get(number);

    const finish = (): void => {
      this.setAway(null);
      reveal.reset();
      this.restoreStage();
      this.timeline = null;
    };

    if (this.ctx.reducedMotion() || !door) {
      const timeline = reveal.fadeOut();
      this.timeline = timeline;
      return new Promise<void>((resolve) => {
        const done = (): void => {
          finish();
          onLanding();
          resolve();
        };
        timeline.eventCallback('onComplete', done);
        timeline.eventCallback('onInterrupt', () => resolve());
      });
    }

    const home = this.homeBox(number);
    const name = door.querySelector<HTMLElement>('.door__name');
    const timeline = gsap.timeline();
    this.timeline = timeline;
    if (name) gsap.set(name, { opacity: 0 });
    this.camera.classList.add('is-moving');

    timeline
      .add(home ? reveal.exit(home) : reveal.fadeOut(), 0)
      .to(this.camera, { x: 0, y: 0, scale: 1, duration: SMOOTH.duration, ease: SMOOTH.ease }, 0.1)
      .to(this.rays, { opacity: 0, duration: 0.3 }, 0)
      .to(this.dim, { opacity: 0, duration: 0.7, ease: 'power1.inOut' }, 0.25)
      .to(chrome, { opacity: 1, duration: 0.6, ease: 'power1.inOut' }, 0.35)
      .add(() => {
        // the photo has landed: from here on the niche shows it again
        this.setAway(null);
        reveal.reset();
        onLanding();
      }, SMOOTH.duration + 0.1)
      .to(name ?? [], { opacity: 1, duration: 0.35, ease: 'power1.out' }, '>');

    return new Promise<void>((resolve) => {
      timeline.eventCallback('onComplete', () => {
        finish();
        resolve();
      });
      timeline.eventCallback('onInterrupt', () => resolve());
    });
  }

  /** Stops a running show and puts the stage back to the plain calendar. */
  cancel(): void {
    if (this.timeline) {
      const timeline = this.timeline;
      this.timeline = null;
      timeline.kill();
    }
    this.ctx.particles.setAmbient(null);
    this.restoreStage();
  }

  private restoreStage(): void {
    gsap.killTweensOf([this.camera, this.dim, this.rays, this.flash, ...this.ctx.chrome]);
    this.applyCamera(IDENTITY);
    this.camera.classList.remove('is-moving');
    gsap.set([this.dim, this.rays, this.flash], { opacity: 0 });
    gsap.set(this.ctx.chrome, { clearProps: 'opacity' });
    this.area.classList.remove('is-showing');
    for (const door of this.doors.values()) {
      gsap.killTweensOf(door);
      gsap.set(door, { clearProps: 'opacity,transform' });
      door.classList.remove('is-active');
    }
  }

  /* ---------- game start, idle and finale ---------- */

  /** The doors drop into the grid from above, then light sweeps over them. */
  intro(): Promise<void> {
    this.cancel();
    const doors = [...this.doors.values()];
    if (this.ctx.reducedMotion() || doors.length === 0) return Promise.resolve();
    const height = window.innerHeight;
    const timeline = gsap.timeline();
    this.timeline = timeline;
    const columns = this.columns;
    doors.forEach((door, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const at = column * 0.045 + row * 0.11 + Math.random() * 0.05;
      timeline.fromTo(
        door,
        { y: -height, opacity: 0 },
        { y: 0, opacity: 1, duration: BOUNCY.duration, ease: BOUNCY.ease },
        at,
      );
      if (index % Math.max(1, Math.floor(doors.length / 6)) === 0) {
        timeline.add(() => this.ctx.sound.thud(0.16), at + 0.22);
      }
    });
    timeline.add(() => this.glint(doors), '>-0.2');
    return new Promise<void>((resolve) => {
      timeline.eventCallback('onComplete', () => {
        this.timeline = null;
        resolve();
      });
      timeline.eventCallback('onInterrupt', () => resolve());
    });
  }

  /** A band of light runs across the given doors, diagonally staggered. */
  private glint(doors: readonly HTMLElement[]): void {
    const all = [...this.doors.values()];
    for (const door of doors) {
      const sheen = door.querySelector<HTMLElement>('.door__sheen');
      if (!sheen) continue;
      const index = all.indexOf(door);
      const diagonal = (index % this.columns) + Math.floor(index / this.columns);
      gsap.fromTo(
        sheen,
        { xPercent: -160, opacity: 1 },
        {
          xPercent: 260,
          duration: 0.9,
          ease: 'power2.inOut',
          delay: doors.length > 1 ? diagonal * 0.055 : 0,
          onComplete: () => gsap.set(sheen, { opacity: 0 }),
        },
      );
    }
  }

  /** While nothing happens, a random closed door glints now and then. */
  private scheduleIdleGlint(): void {
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(
      () => {
        const idle = this.timeline === null && !this.ctx.reveal.isOpen && !this.ctx.reducedMotion();
        if (idle && document.visibilityState === 'visible') {
          const closed = [...this.doors.values()].filter((el) => !el.classList.contains('is-open'));
          const door = closed[Math.floor(Math.random() * closed.length)];
          if (door) this.glint([door]);
        }
        this.scheduleIdleGlint();
      },
      5000 + Math.random() * 5000,
    );
  }

  /** Finale: all photos bob in a wave that runs across the calendar, again and again. */
  startWave(): void {
    this.stopWave();
    if (this.ctx.reducedMotion()) return;
    const photos = [...this.doors.values()].flatMap((door) => {
      const el = door.querySelector<HTMLElement>('.door__slot');
      return el ? [el] : [];
    });
    this.wave = gsap.timeline({ repeat: -1, repeatDelay: 2.4 }).to(photos, {
      yPercent: -16,
      duration: 0.34,
      ease: 'power2.out',
      yoyo: true,
      repeat: 1,
      stagger: { each: 0.05, grid: 'auto', from: 'start', axis: 'x' },
    });
  }

  stopWave(): void {
    if (!this.wave) return;
    this.wave.kill();
    this.wave = null;
    const photos = this.grid.querySelectorAll('.door__slot');
    gsap.set(photos, { clearProps: 'transform' });
  }

  /** True while a show or the intro is running. */
  get busy(): boolean {
    return this.timeline !== null;
  }
}
