/** "Merry Christmas!": the scene after the last door. Loops calmly until somebody ends it. */
import gsap from 'gsap';
import { h } from '../dom';
import { onLanguage, t, tx } from '../i18n';
import type { ParticleField } from './fx/particles';
import type { Sound } from './fx/sound';
import { SMOOTH } from './fx/spring';

const GOLD = ['#e0a93b', '#ffd27a', '#fff1c9'];
const CONFETTI = ['#f3ead8', '#b3323f', '#1f6b52', '#e0a93b'];

export class Finale {
  readonly el: HTMLElement;
  private letters: HTMLElement[] = [];
  private readonly title = h('h2', { class: 'finale__title' });
  private readonly text = h(
    'p',
    { class: 'finale__text' },
    tx((m) => m.game.allUnwrappedSentence),
  );
  /** who answered most quiz questions right; hidden without the quiz */
  private readonly crown = h('p', { class: 'finale__crown', hidden: true });
  private readonly actions: HTMLElement;
  private stops: (() => void)[] = [];
  private timeline: gsap.core.Timeline | null = null;

  constructor(
    private readonly particles: ParticleField,
    private readonly sound: Sound,
    handlers: { onView(): void; onNewGame(): void },
  ) {
    this.writeTitle();
    // letters that are flying in are replaced by the new ones, already in place
    onLanguage(this.title, () => this.writeTitle());
    const view = h(
      'button',
      { class: 'button button--large', type: 'button' },
      tx((m) => m.common.viewCalendar),
    );
    const again = h(
      'button',
      { class: 'button button--primary button--large', type: 'button' },
      tx((m) => m.common.newCalendar),
    );
    view.addEventListener('click', handlers.onView);
    again.addEventListener('click', handlers.onNewGame);
    this.actions = h('div', { class: 'finale__actions' }, view, again);
    this.el = h(
      'div',
      { class: 'finale', hidden: true },
      h('div', { class: 'finale__scrim' }),
      h('div', { class: 'finale__content' }, this.title, this.text, this.crown, this.actions),
    );
  }

  /** The greeting, letter by letter so each one can be animated. */
  private writeTitle(): void {
    const title = t().game.merryChristmas;
    gsap.killTweensOf(this.letters);
    this.letters = [];
    this.title.replaceChildren();
    this.title.setAttribute('aria-label', title);
    for (const word of title.split(' ')) {
      const wordEl = h('span', { class: 'finale__word', 'aria-hidden': 'true' });
      for (const letter of Array.from(word)) {
        const el = h('span', { class: 'finale__letter' }, letter);
        this.letters.push(el);
        wordEl.append(el);
      }
      this.title.append(wordEl, ' ');
    }
  }

  /** Writes the line about the quiz, also again after the language changed. */
  setCrown(crown: string): void {
    this.crown.textContent = crown;
    this.crown.hidden = crown === '';
  }

  show(animate: boolean, crown = ''): void {
    this.hide();
    this.setCrown(crown);
    this.el.hidden = false;
    if (!animate) return;

    this.sound.fanfare();
    const unit = window.innerHeight;
    this.particles.burst('confetti', window.innerWidth * 0.5, unit * 0.45, {
      colors: CONFETTI,
      count: 220,
      speed: 1.1,
      angle: -Math.PI / 2,
      cone: Math.PI * 1.5,
      life: 3.2,
    });
    // confetti and gold keep falling, calm enough to watch for a long time
    this.stops = [
      this.particles.startRain('confetti', CONFETTI, 10),
      this.particles.startRain('dust', GOLD, 9),
    ];

    this.timeline = gsap
      .timeline()
      .fromTo(this.el, { opacity: 0 }, { opacity: 1, duration: 0.8, ease: 'power1.out' }, 0)
      .fromTo(
        this.letters,
        { opacity: 0, yPercent: 70, rotation: 8, scale: 0.8 },
        {
          opacity: 1,
          yPercent: 0,
          rotation: 0,
          scale: 1,
          duration: 0.8,
          ease: 'back.out(1.7)',
          stagger: 0.07,
        },
        0.3,
      )
      .fromTo(
        [this.text, this.crown, this.actions],
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, duration: 0.7, ease: SMOOTH.ease, stagger: 0.15 },
        '-=0.3',
      );
  }

  hide(): void {
    this.timeline?.kill();
    this.timeline = null;
    this.stops.forEach((stop) => stop());
    this.stops = [];
    gsap.set([this.el, this.text, this.crown, this.actions, ...this.letters], {
      clearProps: 'all',
    });
    this.el.hidden = true;
  }
}
