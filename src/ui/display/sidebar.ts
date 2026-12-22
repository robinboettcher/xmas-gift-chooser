/** The people at the side of the calendar, with their remaining gifts. */
import gsap from 'gsap';
import { isFinished, lastDrawn, remainingFor, starsOf } from '../../core/game';
import type { GameState, Player } from '../../core/types';
import { avatar } from '../avatar';
import { h } from '../dom';
import { attrs, t, tx } from '../i18n';
import { icon } from '../icons';
import { progressText, remainingText } from '../text';
import type { ParticleField } from './fx/particles';
import type { Sound } from './fx/sound';
import { SMOOTH, LIVELY } from './fx/spring';

export class Sidebar {
  readonly el: HTMLElement;
  private readonly highlight = h('div', { class: 'sidebar__highlight', 'aria-hidden': 'true' });
  private readonly list = h('ul', { class: 'sidebar__list' });
  private readonly progress = h('p', { class: 'sidebar__progress' });
  readonly extra = h('div', { class: 'sidebar__extra' });
  private readonly rows = new Map<string, HTMLElement>();
  private active: string | undefined;

  /** `onHide` runs when somebody folds the list away with the button in its corner. */
  constructor(
    private readonly particles: ParticleField,
    private readonly sound: Sound,
    onHide: () => void,
  ) {
    const hide = attrs(
      h('button', { class: 'tool tool--small', type: 'button' }, icon('listHide')),
      {
        title: (m) => `${m.display.hideGifts} (L)`,
        'aria-label': (m) => m.display.hideGifts,
      },
    );
    hide.addEventListener('click', () => {
      hide.blur(); // keep Space and Enter free for the game
      onHide();
    });
    this.el = attrs(
      h(
        'aside',
        { class: 'sidebar' },
        h(
          'div',
          { class: 'sidebar__head' },
          h(
            'h2',
            { class: 'sidebar__title' },
            tx((m) => m.display.gifts),
          ),
          hide,
        ),
        h('div', { class: 'sidebar__people' }, this.highlight, this.list),
        this.extra,
        this.progress,
      ),
      { 'aria-label': (m) => m.common.players },
    );
  }

  /** Draws the list for a state. */
  render(players: readonly Player[], state: GameState): void {
    this.rows.clear();
    const fragment = document.createDocumentFragment();
    players.forEach((player, index) => {
      const row = this.row(player, index, state);
      this.rows.set(player.id, row);
      fragment.append(row);
    });
    this.list.replaceChildren(fragment);
    this.list.dataset.count = String(players.length);
    this.progress.textContent = progressText(state);
    this.active = isFinished(state) ? undefined : lastDrawn(state);
    this.placeHighlight(false);
  }

  private row(player: Player, index: number, state: GameState): HTMLElement {
    const entry = state.roster.find((r) => r.id === player.id);
    const gifts = entry?.gifts ?? player.gifts;
    const remaining = remainingFor(state, player.id);
    const pips = h('div', { class: 'pips', 'aria-hidden': 'true' });
    for (let i = 0; i < gifts; i++) {
      pips.append(h('span', { class: `pip ${i < remaining ? '' : 'pip--gone'}`.trim() }));
    }
    return h(
      'li',
      { class: `player ${remaining === 0 ? 'is-done' : ''}`.trim(), dataset: { id: player.id } },
      avatar(player.name, index, player.photos[0], 'avatar--side'),
      h(
        'div',
        { class: 'player__body' },
        h(
          'div',
          { class: 'player__top' },
          h('span', { class: 'player__name' }, player.name),
          this.stars(starsOf(state, player.id)),
        ),
        h(
          'div',
          { class: 'player__meta' },
          pips,
          h('span', { class: 'player__count' }, remainingText(remaining)),
        ),
      ),
      h('span', { class: 'player__check', 'aria-hidden': 'true' }, icon('check')),
    );
  }

  /** Right quiz answers of a person as a small golden badge; hidden without any. */
  private stars(count: number): HTMLElement {
    const el = h(
      'span',
      { class: 'player__stars' },
      h('span', { 'aria-hidden': 'true' }, '★'),
      h('span', { class: 'player__stars-count' }),
    );
    this.writeStars(el, count);
    return el;
  }

  private writeStars(el: HTMLElement, count: number): boolean {
    const counter = el.querySelector('.player__stars-count');
    const changed = counter?.textContent !== String(count);
    if (counter) counter.textContent = String(count);
    el.hidden = count === 0;
    el.setAttribute('aria-label', t().quiz.stars(count));
    return changed;
  }

  /** Moves the golden highlight behind the person who chooses next. */
  placeHighlight(animate: boolean): void {
    const row = this.active === undefined ? undefined : this.rows.get(this.active);
    gsap.killTweensOf(this.highlight);
    if (!row) {
      gsap.to(this.highlight, { opacity: 0, duration: animate ? 0.3 : 0 });
      return;
    }
    const target = { y: row.offsetTop, height: row.offsetHeight };
    this.highlight.style.height = `${target.height}px`;
    const wasVisible = Number(gsap.getProperty(this.highlight, 'opacity')) > 0.01;
    if (animate && wasVisible) {
      gsap.to(this.highlight, {
        y: target.y,
        opacity: 1,
        duration: SMOOTH.duration,
        ease: SMOOTH.ease,
      });
    } else {
      gsap.set(this.highlight, { y: target.y });
      gsap.to(this.highlight, { opacity: 1, duration: animate ? 0.4 : 0 });
    }
  }

  /**
   * A gift was unwrapped: one box of the person dissolves, the counter counts
   * down and the highlight wanders to them, because they choose next.
   * Call with the list still showing the state before the door was opened.
   */
  unwrap(players: readonly Player[], state: GameState, playerId: string, animate: boolean): void {
    const row = this.rows.get(playerId);
    const remaining = remainingFor(state, playerId);
    if (!row || !animate) {
      this.render(players, state);
      return;
    }
    const pip = [...row.querySelectorAll<HTMLElement>('.pip:not(.pip--gone)')].pop();
    const count = row.querySelector<HTMLElement>('.player__count');
    const stars = row.querySelector<HTMLElement>('.player__stars');
    if (stars && this.writeStars(stars, starsOf(state, playerId))) {
      // a right answer: the star lands with a little bounce
      gsap.fromTo(
        stars,
        { scale: 0.4, opacity: 0 },
        { scale: 1, opacity: 1, duration: LIVELY.duration, ease: LIVELY.ease, delay: 0.2 },
      );
    }

    if (pip) {
      const rect = pip.getBoundingClientRect();
      this.sound.pop();
      this.particles.burst('dust', rect.left + rect.width / 2, rect.top + rect.height / 2, {
        colors: ['#e0a93b', '#ffd27a', '#fff1c9'],
        count: 16,
        speed: 0.12,
        life: 1,
      });
      gsap.to(pip, {
        scale: 0,
        rotation: 90,
        opacity: 0,
        duration: 0.45,
        ease: 'back.in(2)',
        onComplete: () => {
          pip.classList.add('pip--gone');
          gsap.set(pip, { clearProps: 'all' });
        },
      });
    }
    if (count) {
      gsap
        .timeline()
        .to(count, { yPercent: -60, opacity: 0, duration: 0.2, ease: 'power1.in' }, 0.15)
        .add(() => (count.textContent = remainingText(remaining)))
        .fromTo(
          count,
          { yPercent: 60, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: 0.35, ease: SMOOTH.ease },
        );
    }

    this.progress.textContent = progressText(state);
    this.active = isFinished(state) ? undefined : lastDrawn(state);
    this.placeHighlight(true);

    if (remaining === 0) this.celebrate(row);
  }

  /** The last gift of a person: a check mark and a few sparks at their entry. */
  private celebrate(row: HTMLElement): void {
    row.classList.add('is-done');
    const check = row.querySelector<HTMLElement>('.player__check');
    if (check) {
      gsap.fromTo(
        check,
        { scale: 0, opacity: 0 },
        { scale: 1, opacity: 1, duration: LIVELY.duration, ease: LIVELY.ease, delay: 0.35 },
      );
    }
    window.setTimeout(() => {
      // taken back in the meantime: the list was drawn again without this row
      if (!row.isConnected) return;
      const rect = row.getBoundingClientRect();
      this.sound.sparkle(6);
      this.particles.burst('star', rect.left + rect.width * 0.5, rect.top + rect.height * 0.3, {
        colors: ['#ffffff', '#ffd98a', '#e0a93b'],
        count: 26,
        speed: 0.22,
        spread: rect.width * 0.3,
        angle: -Math.PI / 2,
        cone: Math.PI * 1.2,
        life: 1.5,
      });
    }, 350);
  }
}
