/**
 * The break: dinner is ready or somebody has to leave the room for a while.
 * A calm picture covers the calendar until the party continues, so nobody
 * opens a door by accident and the TV still looks nice.
 */
import gsap from 'gsap';
import { h } from '../dom';
import { tx } from '../i18n';

export class Pause {
  readonly el: HTMLElement;
  private readonly scrim = h('div', { class: 'pause__scrim' });
  private readonly content: HTMLElement;
  private readonly progress = h('p', { class: 'pause__progress' });
  private readonly resume: HTMLButtonElement;

  constructor(onResume: () => void) {
    this.resume = h(
      'button',
      { class: 'button button--primary button--large', type: 'button' },
      tx((m) => m.common.resume),
    );
    this.resume.addEventListener('click', onResume);
    this.content = h(
      'div',
      { class: 'pause__content', role: 'dialog', 'aria-modal': 'true' },
      h(
        'h2',
        { class: 'pause__title' },
        tx((m) => m.common.pause),
      ),
      h(
        'p',
        { class: 'pause__text' },
        tx((m) => m.game.pausedText),
      ),
      this.progress,
      this.resume,
    );
    this.el = h('div', { class: 'pause', hidden: true }, this.scrim, this.content);
  }

  private get isOpen(): boolean {
    return !this.el.hidden;
  }

  /** The wrapper has no box of its own (display: contents), these two have. */
  private get layers(): HTMLElement[] {
    return [this.scrim, this.content];
  }

  /** How far the party got, e.g. "7 von 24 Geschenken ausgepackt"; empty hides the line. */
  setProgress(text: string): void {
    this.progress.textContent = text;
    this.progress.hidden = text === '';
  }

  show(animate: boolean): void {
    if (this.isOpen) return;
    gsap.killTweensOf(this.layers);
    gsap.set(this.layers, { clearProps: 'all' });
    this.el.hidden = false;
    if (animate) {
      gsap.fromTo(this.layers, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'power1.out' });
    }
    this.resume.focus({ preventScroll: true });
  }

  hide(animate: boolean): void {
    if (!this.isOpen) return;
    gsap.killTweensOf(this.layers);
    const done = (): void => {
      gsap.set(this.layers, { clearProps: 'all' });
      this.el.hidden = true;
    };
    if (!animate) {
      done();
      return;
    }
    gsap.to(this.layers, { opacity: 0, duration: 0.4, ease: 'power1.in', onComplete: done });
  }
}
