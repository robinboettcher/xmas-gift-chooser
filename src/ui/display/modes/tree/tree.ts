/**
 * Parcels under the Christmas tree: one parcel per gift, stacked into a pile.
 *
 * Opening a parcel is one continuous choreography on a single GSAP timeline:
 * the parcel lifts out of the pile to the middle of the screen and rattles,
 * the bow comes off, the lid flies away, and the photo rises out of the box
 * into the large reveal. Only transform and opacity are animated.
 */
import gsap from 'gsap';
import type { Door, Player } from '../../../../core/types';
import { avatar, colorIndexOf, photoOf } from '../../../avatar';
import { h } from '../../../dom';
import { attrs, onLanguage, t } from '../../../i18n';
import { doorTone, neighbourAt, pile, type Point } from '../../../layout';
import { BOUNCY, LIVELY, SMOOTH } from '../../fx/spring';
import { finished, type GameMode, type ModeContext, type Show } from '../../mode';
import type { Box } from '../../reveal';
import { fir } from './fir';

/** how dark the tree and the other parcels get while one opens */
const DIMMED = 0.8;

/** three outlines take turns, so the pile does not look like a shelf */
const SHAPES = 3;

/** every parcel lies a little askew, in degrees */
const TILTS = [-3, 2, -1.5, 3, 0.5, -2.5] as const;

/** The parts of a closed parcel that move during its show. */
interface Parts {
  lift: HTMLElement;
  glow: HTMLElement;
  photo: HTMLElement;
  lid: HTMLElement;
  bow: HTMLElement;
  ribbons: HTMLElement[];
}

function centreOf(el: Element): Point {
  const rect = el.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export class TreeMode implements GameMode {
  private readonly fir = fir();
  private readonly pile = attrs(h('div', { class: 'pile', role: 'group' }), {
    'aria-label': (m) => m.tree.scene,
  });
  /** one sheet that darkens the tree and every parcel but the one that opens */
  private readonly dim = h('div', { class: 'tree-dim', 'aria-hidden': 'true' });
  private readonly rays = h('div', { class: 'rays', 'aria-hidden': 'true' });
  private readonly flash = h('div', { class: 'flash', 'aria-hidden': 'true' });
  private readonly parcels = new Map<number, HTMLElement>();
  /** parcels per row as currently laid out, from the back to the front */
  private rows = '';
  private timeline: gsap.core.Timeline | null = null;
  private wave: gsap.core.Timeline | null = null;
  private selected: number | null = null;
  /** parcel whose photo is currently shown in the reveal instead of the box */
  private away: number | null = null;
  private idleTimer = 0;
  columns = 1;

  /** Builds the scene inside `area`. It lives as long as the page. */
  constructor(
    private readonly area: HTMLElement,
    private readonly ctx: ModeContext,
  ) {
    area.append(
      h(
        'div',
        { class: 'tree', 'aria-hidden': 'true' },
        h('div', { class: 'tree__floor' }),
        h('div', { class: 'tree__fir' }, this.fir),
      ),
      this.pile,
      this.dim,
      this.rays,
      this.flash,
    );
    this.pile.addEventListener('click', (event) => {
      const parcel =
        event.target instanceof Element ? event.target.closest<HTMLElement>('.parcel') : null;
      if (parcel && !parcel.classList.contains('is-open')) {
        ctx.onPick(Number(parcel.dataset.number));
      }
    });
    new ResizeObserver(() => this.layout()).observe(area);
    onLanguage(this.pile, () => this.relabel());
    this.scheduleIdleHop();
  }

  /* ---------- rendering ---------- */

  /**
   * Brings the parcels in line with the game state. Open parcels are boxes
   * without a lid that show who unwrapped the gift. Parcels that did not
   * change keep their element, so photos do not flicker.
   */
  render(): void {
    const game = this.ctx.game();
    if (!game) return;
    const players = this.ctx.players();
    const before = [...this.parcels.keys()].join();
    const sameOrder = before === game.doors.map((door) => door.number).join();
    const next = new Map<number, HTMLElement>();
    for (const door of game.doors) {
      const signature = this.signature(door, players);
      const existing = sameOrder ? this.parcels.get(door.number) : undefined;
      if (existing && existing.dataset.signature === signature) {
        next.set(door.number, existing);
        continue;
      }
      const el = this.build(door, players);
      el.dataset.signature = signature;
      if (existing) existing.replaceWith(el);
      next.set(door.number, el);
    }
    this.parcels.clear();
    next.forEach((el, number) => this.parcels.set(number, el));
    if (!sameOrder) this.rows = '';
    for (const [number, el] of this.parcels) {
      el.classList.toggle(
        'is-selected',
        number === this.selected && !el.classList.contains('is-open'),
      );
      el.classList.toggle('is-away', number === this.away);
    }
    this.layout();
  }

  private label(door: Door, players: readonly Player[]): string {
    if (door.openedBy === undefined) return t().tree.label(door.number);
    const name = players.find((p) => p.id === door.openedBy)?.name ?? '';
    return t().tree.opened(door.number, name);
  }

  /** The language changed: only the labels are rewritten, running animations stay untouched. */
  private relabel(): void {
    const players = this.ctx.players();
    for (const door of this.ctx.game()?.doors ?? []) {
      this.parcels.get(door.number)?.setAttribute('aria-label', this.label(door, players));
    }
  }

  /** Everything a parcel element depends on. */
  private signature(door: Door, players: readonly Player[]): string {
    if (door.openedBy === undefined) return 'closed';
    const player = players.find((p) => p.id === door.openedBy);
    return [
      'open',
      door.openedBy,
      colorIndexOf(players, door.openedBy),
      photoOf(door, player) ?? '',
      player?.name ?? '',
    ].join('|');
  }

  private build(door: Door, players: readonly Player[]): HTMLElement {
    const open = door.openedBy !== undefined;
    const el = h('div', {
      class: `parcel parcel--${doorTone(door.number)} parcel--shape${door.number % SHAPES}`,
      dataset: { number: door.number },
      role: 'button',
      'aria-label': this.label(door, players),
      'aria-disabled': open ? 'true' : undefined,
    });
    el.style.setProperty('--tilt', `${TILTS[door.number % TILTS.length]}deg`);

    if (open) {
      const player = players.find((p) => p.id === door.openedBy);
      const name = player?.name ?? '';
      el.classList.add('is-open');
      el.append(
        // the photo looks out of the open box, the name stands on its front
        h(
          'div',
          { class: 'parcel__slot' },
          avatar(
            name,
            colorIndexOf(players, door.openedBy),
            photoOf(door, player),
            'avatar--parcel',
          ),
        ),
        h(
          'div',
          { class: 'parcel__box parcel__box--open' },
          h('span', { class: 'parcel__name' }, name),
        ),
      );
      return el;
    }

    el.append(
      h(
        'div',
        { class: 'parcel__lift' },
        h('div', { class: 'parcel__glow' }),
        h('div', { class: 'parcel__photo' }),
        h(
          'div',
          { class: 'parcel__box' },
          h('i', { class: 'parcel__ribbon' }),
          h('span', { class: 'parcel__number' }, String(door.number)),
        ),
        h(
          'div',
          { class: 'parcel__lid' },
          h('i', { class: 'parcel__ribbon' }),
          h('div', { class: 'parcel__bow' }, h('i'), h('i'), h('b')),
        ),
      ),
    );
    return el;
  }

  /**
   * Stacks the parcels into rows that get shorter towards the back, as large
   * as the room below the tree allows. More gifts get more of the height.
   */
  private layout(): void {
    const count = this.parcels.size;
    const width = this.area.clientWidth;
    const height = this.area.clientHeight;
    // a hidden area has no size; the observer calls again once it shows
    if (count === 0 || width === 0 || height === 0) return;
    const share = Math.min(0.66, Math.max(0.36, 0.3 + count * 0.012));
    const fit = pile(count, width, height * share);
    this.columns = Math.max(...fit.rows);
    this.area.style.setProperty('--parcel', `${Math.min(fit.size, Math.floor(height * 0.34))}px`);

    const rows = fit.rows.join();
    if (rows === this.rows) return;
    this.rows = rows;
    const parcels = [...this.parcels.values()];
    let start = 0;
    this.pile.replaceChildren(
      ...fit.rows.map((length) => {
        const row = h('div', { class: 'pile__row' }, ...parcels.slice(start, start + length));
        start += length;
        return row;
      }),
    );
  }

  setSelected(number: number | null): void {
    if (this.selected !== null) this.parcels.get(this.selected)?.classList.remove('is-selected');
    this.selected = number;
    if (number !== null) this.parcels.get(number)?.classList.add('is-selected');
  }

  /** Marks the parcel whose photo is on its way or in the reveal. */
  setAway(number: number | null): void {
    if (this.away !== null) this.parcels.get(this.away)?.classList.remove('is-away');
    this.away = number;
    if (number !== null) this.parcels.get(number)?.classList.add('is-away');
  }

  /** Somebody else takes over the gift behind the reveal: the open box gets their photo and name. */
  refresh(): void {
    this.render();
  }

  /** The nearest closed parcel in the direction of an arrow key, by its place on screen. */
  neighbour(from: number | null, key: string): number | null {
    const points = new Map<number, Point>();
    for (const [number, el] of this.parcels) {
      if (!el.classList.contains('is-open')) points.set(number, centreOf(el));
    }
    return neighbourAt(points, from, key);
  }

  /** Screen position of the photo in an open box. */
  private homeBox(number: number): Box | null {
    const slot = this.parcels.get(number)?.querySelector('.parcel__slot');
    if (!slot) return null;
    return { ...centreOf(slot), size: slot.getBoundingClientRect().width };
  }

  private parts(parcel: HTMLElement | undefined): Parts | null {
    const lift = parcel?.querySelector<HTMLElement>('.parcel__lift');
    const glow = lift?.querySelector<HTMLElement>('.parcel__glow');
    const photo = lift?.querySelector<HTMLElement>('.parcel__photo');
    const lid = lift?.querySelector<HTMLElement>('.parcel__lid');
    const bow = lift?.querySelector<HTMLElement>('.parcel__bow');
    if (!lift || !glow || !photo || !lid || !bow) return null;
    return {
      lift,
      glow,
      photo,
      lid,
      bow,
      ribbons: [...lift.querySelectorAll<HTMLElement>('.parcel__ribbon')],
    };
  }

  /* ---------- the show ---------- */

  /**
   * The winner is known before the animation starts. This only puts on the
   * show and resolves once the large reveal stands still.
   */
  play(show: Show): Promise<void> {
    this.cancel();
    this.setSelected(null);

    const { particles, sound, reveal, chrome } = this.ctx;
    const parcel = this.parcels.get(show.door);
    const parts = this.parts(parcel);
    // without a closed parcel to open, the reveal still has to appear
    if (this.ctx.reducedMotion() || !parcel || !parts) return this.playReduced(show);
    const { lift, glow, photo, lid, bow, ribbons } = parts;

    // The box already holds the photo, hidden behind its front: sharp, and
    // above it a dark, blurred copy as silhouette.
    const { name, colorIndex, photo: file } = show.reveal;
    const sharp = avatar(name, colorIndex, file, 'avatar--parcel');
    const shade = avatar(name, colorIndex, file, 'avatar--parcel avatar--shade');
    photo.replaceChildren(sharp, shade);
    // Half open, the element fits neither a closed nor an open parcel: if the
    // show is cut short, render() builds it again whatever the state is then.
    parcel.dataset.signature = 'showing';

    // Where the parcel flies to: large, a little below the middle of the
    // screen, because the photo rises above it.
    const width = lift.offsetWidth;
    const height = lift.offsetHeight;
    const from = centreOf(lift);
    const stage = Math.min(window.innerWidth, window.innerHeight);
    const scale = Math.max(1.5, Math.min(6, (stage * 0.38) / Math.max(width, height)));
    const to = { x: window.innerWidth / 2, y: window.innerHeight / 2 + stage * 0.14 };
    const tilt = parseFloat(parcel.style.getPropertyValue('--tilt')) || 0;
    // the photo ends above the box and still stands in it with its lower edge
    const photoSize = photo.offsetWidth;
    const rise = -(height * 0.5 + photoSize * 0.24);
    const photoOnScreen: Box = { x: to.x, y: to.y + rise * scale, size: photoSize * scale };
    // the opening of the box, where light and particles come from
    const opening = { x: to.x, y: to.y - height * 0.3 * scale };

    const colors = show.variant.colors;
    const travel = 0.68;
    const suspense = show.last ? 3.2 : 1.35;
    const rattles = show.last ? [0.9, 1.3, 1.7, 2.1, 2.45, 2.75, 3] : [0.72, 0.95, 1.16];

    document.documentElement.style.setProperty('--fx-light', show.variant.light);
    this.area.classList.add('is-showing');
    parcel.classList.add('is-active');
    lift.classList.add('is-moving');
    gsap.set(this.rays, {
      opacity: 0,
      scale: 0.3,
      rotation: 0,
      x: opening.x - window.innerWidth / 2,
      y: opening.y - window.innerHeight / 2,
    });
    this.flash.style.setProperty('--flash-x', `${opening.x}px`);
    this.flash.style.setProperty('--flash-y', `${opening.y}px`);

    const timeline = gsap.timeline();
    this.timeline = timeline;

    /* 1. suspense: the parcel comes forward, something rattles inside */
    timeline
      .add(() => {
        if (show.last) sound.drumroll(suspense);
        else sound.suspense(show.sounds.suspense, suspense);
      }, 0)
      .to(chrome, { opacity: 0, duration: 0.5, ease: 'power1.out' }, 0)
      .to(this.dim, { opacity: DIMMED, duration: 0.6, ease: 'power1.out' }, 0)
      .to(
        lift,
        {
          x: to.x - from.x,
          y: to.y - from.y,
          scale,
          rotation: -tilt,
          duration: travel,
          ease: 'power3.inOut',
        },
        0,
      )
      .to(glow, { opacity: 0.55, duration: suspense, ease: 'power2.in' }, 0);

    rattles.forEach((at, i) => {
      const side = i % 2 === 0 ? 1 : -1;
      timeline
        .add(() => sound.knock(show.sounds.knock), at)
        .to(
          lift,
          { rotation: -tilt + side * (3 + i * 0.5), duration: 0.06, ease: 'power2.out' },
          at,
        )
        .to(lift, { rotation: -tilt, duration: 0.3, ease: 'elastic.out(1.1, 0.4)' }, at + 0.06)
        // the lid jumps: whatever is inside wants out
        .to(lid, { yPercent: -(22 + i * 6), duration: 0.08, ease: 'power2.out' }, at)
        .to(lid, { yPercent: 0, duration: 0.22, ease: 'bounce.out' }, at + 0.08);
    });

    /* 2. the bow comes off, the ribbon falls, the lid flies away */
    timeline
      .addLabel('open', suspense)
      .to(
        bow,
        { yPercent: -220, rotation: 35, scale: 1.25, duration: 0.5, ease: 'power2.out' },
        'open-=0.22',
      )
      .to(bow, { opacity: 0, duration: 0.25, ease: 'power1.in' }, 'open+=0.03')
      .to(ribbons, { opacity: 0, duration: 0.25, ease: 'power1.in' }, 'open-=0.2')
      .add(() => {
        sound.opening(show.sounds.opening);
        particles.burst(show.variant.particle, opening.x, opening.y, {
          colors,
          count: 150,
          speed: 0.75,
          spread: width * scale * 0.3,
          angle: -Math.PI / 2,
          cone: Math.PI * 1.3,
          life: 2.2,
        });
      }, 'open')
      .to(
        lid,
        { yPercent: -430, xPercent: 55, rotation: 50, duration: 0.9, ease: 'power2.out' },
        'open',
      )
      .to(lid, { opacity: 0, duration: 0.4, ease: 'power1.in' }, 'open+=0.4')
      .to(glow, { opacity: 1, duration: 0.3, ease: 'power2.out' }, 'open')
      // one soft flash of light, then rays that turn slowly
      .fromTo(
        this.flash,
        { opacity: 0 },
        { opacity: 0.5, duration: 0.22, ease: 'power2.out' },
        'open+=0.08',
      )
      .to(this.flash, { opacity: 0, duration: 0.7, ease: 'power2.inOut' }, 'open+=0.3')
      .to(this.rays, { opacity: 0.85, scale: 1, duration: 0.7, ease: 'power2.out' }, 'open+=0.05')
      // The rays turn on their own, not as a part of this timeline: with their
      // five seconds the show would end long after the reveal stands, and
      // "Weiter" would be on screen for seconds before it does anything.
      .add(() => {
        gsap.to(this.rays, { rotation: 40, duration: 5, ease: 'none' });
      }, 'open+=0.05')
      .to(this.rays, { opacity: 0.35, duration: 1.2, ease: 'power1.inOut' }, 'open+=0.9');

    /* 3. the photo rises out of the box as a silhouette and turns sharp */
    timeline
      .fromTo(
        photo,
        { y: height * 0.12, scale: 0.3 },
        { y: rise, scale: 1, duration: 0.85, ease: LIVELY.ease },
        'open+=0.12',
      )
      .addLabel('sharpen', 'open+=0.8')
      .to(shade, { opacity: 0, duration: 0.7, ease: 'power2.inOut' }, 'sharpen')
      .to(glow, { opacity: 0.35, duration: 0.7, ease: 'power1.inOut' }, 'sharpen')
      /* 4. the photo leaves the box and grows into the reveal: same picture, no cut */
      .addLabel('lift', 'sharpen+=0.75')
      .set(photo, { opacity: 0 }, 'lift')
      .add(
        reveal.enter(show.reveal, photoOnScreen, (hero) => {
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

    return finished(timeline, () => {
      this.timeline = null;
      this.land(show.door);
    });
  }

  /**
   * The reveal stands and covers the scene: behind it the parcel goes back
   * to its place as an open box. Its photo is still away, in the reveal.
   */
  private land(number: number): void {
    this.setAway(number);
    this.render();
    this.parcels.get(number)?.classList.remove('is-active');
  }

  private playReduced(show: Show): Promise<void> {
    const { reveal, sound } = this.ctx;
    this.setAway(show.door);
    this.render();
    sound.jingle(show.sounds.jingle, show.sounds.instrument);
    const timeline = reveal.fadeIn(show.reveal);
    this.timeline = timeline;
    return finished(timeline, () => (this.timeline = null));
  }

  /**
   * The way back after "Weiter": the photo flies home into its open box.
   * `onLanding` fires when the photo arrives, for the sidebar.
   */
  settle(number: number, onLanding: () => void): Promise<void> {
    const { reveal, chrome, particles } = this.ctx;
    this.timeline?.kill();
    particles.setAmbient(null);
    const parcel = this.parcels.get(number);

    const finish = (): void => {
      this.setAway(null);
      reveal.reset();
      this.restoreStage();
      this.timeline = null;
    };

    if (this.ctx.reducedMotion() || !parcel) {
      const timeline = reveal.fadeOut();
      this.timeline = timeline;
      return finished(timeline, () => {
        finish();
        onLanding();
      });
    }

    const home = this.homeBox(number);
    const name = parcel.querySelector<HTMLElement>('.parcel__name');
    const timeline = gsap.timeline();
    this.timeline = timeline;
    if (name) gsap.set(name, { opacity: 0 });

    timeline
      .add(home ? reveal.exit(home) : reveal.fadeOut(), 0)
      .to(this.rays, { opacity: 0, duration: 0.3 }, 0)
      .to(this.dim, { opacity: 0, duration: 0.7, ease: 'power1.inOut' }, 0.25)
      .to(chrome, { opacity: 1, duration: 0.6, ease: 'power1.inOut' }, 0.35)
      .add(() => {
        // the photo has landed: from here on the open box shows it again
        this.setAway(null);
        reveal.reset();
        onLanding();
      }, SMOOTH.duration + 0.1)
      .to(name ?? [], { opacity: 1, duration: 0.35, ease: 'power1.out' }, '>');

    return finished(timeline, finish);
  }

  /** Stops a running show and puts the stage back to the plain pile. */
  cancel(): void {
    if (this.timeline) {
      const timeline = this.timeline;
      this.timeline = null;
      timeline.kill();
    }
    this.ctx.particles.setAmbient(null);
    this.restoreStage();
    // a parcel that was caught half open is built again
    if ([...this.parcels.values()].some((el) => el.dataset.signature === 'showing')) this.render();
  }

  private restoreStage(): void {
    gsap.killTweensOf([this.fir, this.dim, this.rays, this.flash, ...this.ctx.chrome]);
    gsap.set(this.fir, { clearProps: 'opacity,transform' });
    gsap.set([this.dim, this.rays, this.flash], { opacity: 0 });
    gsap.set(this.ctx.chrome, { clearProps: 'opacity' });
    this.area.classList.remove('is-showing');
    for (const parcel of this.parcels.values()) {
      const moving = [parcel, ...parcel.querySelectorAll('.parcel__lift, .parcel__name')];
      gsap.killTweensOf(moving);
      gsap.set(moving, { clearProps: 'opacity,transform' });
      parcel.classList.remove('is-active');
      parcel.querySelector('.parcel__lift')?.classList.remove('is-moving');
    }
  }

  /* ---------- game start, idle and finale ---------- */

  /** The tree appears, then the parcels drop onto the pile from above. */
  intro(): Promise<void> {
    this.cancel();
    const parcels = [...this.parcels.values()];
    if (this.ctx.reducedMotion() || parcels.length === 0) return Promise.resolve();
    const height = window.innerHeight;
    const timeline = gsap.timeline();
    this.timeline = timeline;
    timeline.fromTo(
      this.fir,
      { opacity: 0, scale: 0.92, transformOrigin: '50% 100%' },
      { opacity: 1, scale: 1, duration: 0.7, ease: 'power2.out' },
      0,
    );
    // a large pile drops faster, so the first gift never waits long for it
    const step = Math.min(0.04, 1.5 / parcels.length);
    parcels.forEach((parcel, index) => {
      const at = 0.3 + index * step + Math.random() * 0.05;
      timeline.fromTo(
        parcel,
        { y: -height, opacity: 0 },
        { y: 0, opacity: 1, duration: BOUNCY.duration, ease: BOUNCY.ease },
        at,
      );
      if (index % Math.max(1, Math.floor(parcels.length / 6)) === 0) {
        timeline.add(() => this.ctx.sound.thud(0.16), at + 0.22);
      }
    });
    return finished(timeline, () => (this.timeline = null));
  }

  /** While nothing happens, a random closed parcel hops now and then. */
  private scheduleIdleHop(): void {
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(
      () => {
        const idle = this.timeline === null && !this.ctx.reveal.isOpen && !this.ctx.reducedMotion();
        if (idle && document.visibilityState === 'visible' && this.area.clientWidth > 0) {
          const lifts = [...this.pile.querySelectorAll<HTMLElement>('.parcel__lift')];
          const lift = lifts[Math.floor(Math.random() * lifts.length)];
          if (lift) {
            gsap
              .timeline()
              .to(lift, { y: -lift.offsetHeight * 0.1, duration: 0.14, ease: 'power2.out' })
              .to(lift, { y: 0, duration: 0.3, ease: 'bounce.out' });
          }
        }
        this.scheduleIdleHop();
      },
      5000 + Math.random() * 5000,
    );
  }

  /** Finale: all photos bob in a wave that runs across the pile, again and again. */
  startWave(): void {
    this.stopWave();
    this.area.classList.add('is-finale');
    if (this.ctx.reducedMotion()) return;
    const photos = [...this.pile.querySelectorAll<HTMLElement>('.parcel__slot')];
    this.wave = gsap.timeline({ repeat: -1, repeatDelay: 2.4 }).to(photos, {
      yPercent: -16,
      duration: 0.34,
      ease: 'power2.out',
      yoyo: true,
      repeat: 1,
      stagger: 0.05,
    });
  }

  stopWave(): void {
    this.area.classList.remove('is-finale');
    if (!this.wave) return;
    this.wave.kill();
    this.wave = null;
    gsap.set(this.pile.querySelectorAll('.parcel__slot'), { clearProps: 'transform' });
  }
}
