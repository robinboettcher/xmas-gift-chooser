/**
 * The large reveal: door number, round photo, name in very large type.
 * The photo flies in from the niche of the door and back again along the
 * same path. The reveal stays until somebody continues. If the person is
 * not in the room, the door is drawn again and the reveal changes its person.
 */
import gsap from 'gsap';
import { avatar } from '../avatar';
import { h, prefersReducedMotion, replace } from '../dom';
import { attrs, t, tx } from '../i18n';
import { quizCard } from '../quiz/card';
import type { QuizView } from '../quiz/view';
import { LIVELY, SMOOTH } from './fx/spring';

export interface RevealContent {
  /** above the name: the number of the door, or of the gift in a race */
  title: string;
  /** the whole reveal as one sentence, for screen readers */
  label: string;
  name: string;
  /** below the name: that the person unwraps a gift, or under which condition */
  line: string;
  photo: string | undefined;
  colorIndex: number;
  /** how many gifts are left for the person; empty while the party hides that */
  afterwards: string;
  /** who passed for this door before, e.g. "Person 3 setzt aus"; mostly empty */
  note: string;
  /** somebody else could unwrap this gift instead */
  canPass: boolean;
  /** the question that comes with the gift; null without the quiz */
  quiz: QuizView | null;
}

export interface Box {
  /** centre and size on screen, in px */
  x: number;
  y: number;
  size: number;
}

/** Splits a name into words that stay together and single letters to animate. */
function nameNodes(name: string): { nodes: Node[]; letters: HTMLElement[] } {
  const letters: HTMLElement[] = [];
  const nodes: Node[] = [];
  // break after spaces and hyphens only
  const words = name.split(/(?<=[\s-])/u);
  for (const word of words) {
    const trimmed = word.trimEnd();
    if (trimmed !== '') {
      const wordEl = h('span', { class: 'reveal__word' });
      for (const letter of Array.from(trimmed)) {
        const el = h('span', { class: 'reveal__letter' }, letter);
        letters.push(el);
        wordEl.append(el);
      }
      nodes.push(wordEl);
    }
    if (trimmed.length !== word.length) nodes.push(document.createTextNode(' '));
  }
  return { nodes, letters };
}

export class Reveal {
  readonly el: HTMLElement;
  private readonly scrim = h('div', { class: 'reveal__scrim' });
  private readonly content: HTMLElement;
  private readonly door = h('p', { class: 'reveal__door' });
  private readonly note = h('p', { class: 'reveal__note' });
  private readonly hero = h('div', { class: 'reveal__hero' });
  private readonly halo = h('div', { class: 'reveal__halo' });
  private readonly photo = h('div', { class: 'reveal__photo' });
  private readonly ring = h(
    'div',
    { class: 'ring', 'aria-hidden': 'true' },
    h('div', { class: 'ring__clip ring__clip--right' }, h('div', { class: 'ring__arc' })),
    h('div', { class: 'ring__clip ring__clip--left' }, h('div', { class: 'ring__arc' })),
  );
  private readonly name = h('h2', { class: 'reveal__name' });
  private readonly line = h('p', { class: 'reveal__line' });
  private readonly extra = h('p', { class: 'reveal__extra' });
  /** holds the card with the question; empty and hidden without the quiz */
  private readonly quiz = h('div', { class: 'reveal__quiz', hidden: true });
  private readonly next: HTMLButtonElement;
  private readonly pass: HTMLButtonElement;
  private readonly actions: HTMLElement;
  private letters: HTMLElement[] = [];
  private breathing: gsap.core.Tween | null = null;
  private swapping: gsap.core.Timeline | null = null;
  private ready = false;

  constructor(
    private readonly handlers: { onNext(): void; onPass(): void; onAnswer(option: number): void },
  ) {
    // labelled with every content: with an open question it reads differently
    this.next = h('button', { class: 'button button--large reveal__next', type: 'button' });
    this.next.addEventListener('click', handlers.onNext);
    this.pass = attrs(
      h(
        'button',
        { class: 'button button--large reveal__pass', type: 'button' },
        tx((m) => m.common.pass),
      ),
      { title: (m) => `${m.remote.passHint} (${m.display.passKey})` },
    );
    this.pass.addEventListener('click', () => {
      handlers.onPass();
      // Enter and Space belong to "Weiter" again
      this.focusNext();
    });
    this.actions = h('div', { class: 'reveal__actions' }, this.pass, this.next);
    this.hero.append(this.halo, this.photo, this.ring);
    this.content = h(
      'div',
      { class: 'reveal__content', role: 'dialog', 'aria-modal': 'true' },
      this.door,
      this.note,
      this.hero,
      this.name,
      this.line,
      this.extra,
      this.quiz,
      this.actions,
    );
    this.el = h('div', { class: 'reveal', hidden: true }, this.scrim, this.content);
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  /** True once the buttons are on screen, which is a moment before the entrance ends. */
  get isReady(): boolean {
    return this.isOpen && this.ready;
  }

  private get texts(): HTMLElement[] {
    return [this.door, this.note, this.line, this.extra, this.quiz, this.actions];
  }

  /** The wrapper has no box of its own (display: contents), these two have. */
  private get layers(): HTMLElement[] {
    return [this.scrim, this.content];
  }

  private get arcs(): HTMLElement[] {
    return [...this.ring.querySelectorAll<HTMLElement>('.ring__arc')];
  }

  private fill(content: RevealContent): void {
    this.relabel(content);
    replace(this.photo, avatar(content.name, content.colorIndex, content.photo, 'avatar--hero'));
    const { nodes, letters } = nameNodes(content.name);
    this.letters = letters;
    replace(this.name, ...nodes);
    this.name.setAttribute('aria-label', content.name);
    this.el.classList.toggle('reveal--long', content.name.length > 14);
  }

  /** Writes the lines around the name, also again after the language changed. */
  relabel(content: RevealContent): void {
    this.door.textContent = content.title;
    this.line.textContent = content.line;
    this.note.textContent = content.note;
    this.note.hidden = content.note === '';
    this.extra.textContent = content.afterwards;
    this.extra.hidden = content.afterwards === '';
    this.pass.hidden = !content.canPass;
    this.content.setAttribute('aria-label', content.label);

    const quiz = content.quiz;
    this.el.classList.toggle('reveal--quiz', quiz !== null);
    this.quiz.hidden = quiz === null;
    if (quiz) {
      replace(
        this.quiz,
        quizCard(quiz, (option) => {
          this.handlers.onAnswer(option);
          // the buttons are drawn again: Enter and Space belong to "Weiter"
          this.focusNext();
        }),
      );
    } else {
      replace(this.quiz);
    }
    // nobody should skip a question by habit: "Weiter" only stands out once it is answered
    const open = quiz !== null && quiz.chosen === null;
    this.next.textContent = open ? t().quiz.skip : t().common.next;
    this.next.classList.toggle('button--primary', !open);
    if (this.isOpen) this.fitQuiz();
  }

  /**
   * The question was answered: the card shows the result. Returns where the
   * right answer stands on screen, for the sparks.
   */
  resolve(content: RevealContent): Box | null {
    this.relabel(content);
    const right = this.quiz.querySelector<HTMLElement>('.quiz__option.is-right');
    if (!right) return null;
    if (!prefersReducedMotion()) {
      gsap.fromTo(
        right,
        { scale: 0.92 },
        { scale: 1, duration: LIVELY.duration, ease: LIVELY.ease, clearProps: 'transform' },
      );
    }
    const rect = right.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size: rect.width };
  }

  /** The window changed its size: the name is measured again. */
  refit(): void {
    if (this.isOpen) this.fit();
  }

  /**
   * Shrinks the question until everything stands between the screen edges:
   * a long question with three long answers needs more room than there is.
   */
  private fitQuiz(): void {
    this.quiz.style.fontSize = '';
    if (this.quiz.hidden) return;
    const style = getComputedStyle(this.content);
    const available =
      this.content.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const needed = (): number =>
      this.actions.getBoundingClientRect().bottom - this.door.getBoundingClientRect().top;
    let size = parseFloat(getComputedStyle(this.quiz).fontSize);
    const smallest = size * 0.6;
    while (size > smallest && needed() > available) {
      size *= 0.95;
      this.quiz.style.fontSize = `${size}px`;
    }
  }

  /** Shrinks the name until its longest word fits between the screen edges. */
  private fit(): void {
    this.name.style.fontSize = '';
    const words = [...this.name.querySelectorAll<HTMLElement>('.reveal__word')];
    const widest = Math.max(0, ...words.map((word) => word.offsetWidth));
    const available = this.name.clientWidth;
    if (widest > available && available > 0) {
      const size = parseFloat(getComputedStyle(this.name).fontSize);
      this.name.style.fontSize = `${Math.floor((size * available) / widest)}px`;
    }
    this.fitQuiz();
  }

  private stopBreathing(): void {
    this.breathing?.kill();
    this.breathing = null;
  }

  /** Where the photo sits on screen once the reveal stands. */
  private heroBox(): Box {
    const rect = this.photo.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size: rect.width };
  }

  /** Shows the standing reveal at once, e.g. after a reload. */
  showInstant(content: RevealContent): void {
    this.reset();
    this.fill(content);
    this.el.hidden = false;
    this.ready = true;
    this.fit();
    gsap.set(this.arcs, { rotation: 180 });
    this.hold();
  }

  /** Fades in without any flight, for people who prefer reduced motion. */
  fadeIn(content: RevealContent): gsap.core.Timeline {
    this.reset();
    this.fill(content);
    this.el.hidden = false;
    this.ready = true;
    this.fit();
    gsap.set(this.arcs, { rotation: 180 });
    return gsap
      .timeline()
      .fromTo(this.layers, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: 'power1.out' });
  }

  /**
   * Somebody else takes over the door: photo, name and lines of the standing
   * reveal change, everything else stays where it is.
   */
  swap(content: RevealContent): void {
    this.finishSwap();
    if (prefersReducedMotion()) {
      this.fill(content);
      this.fit();
      return;
    }
    const lines = [this.note, this.line, this.extra, this.quiz];
    const stagger = Math.min(0.045, 0.6 / Math.max(1, Array.from(content.name).length));
    const timeline = gsap.timeline({
      onComplete: () => {
        if (this.swapping === timeline) this.swapping = null;
      },
    });
    this.swapping = timeline;
    timeline
      .to([this.photo, this.name, ...lines], { opacity: 0, duration: 0.22, ease: 'power1.in' })
      .to(this.photo, { scale: 0.86, duration: 0.22, ease: 'power1.in' }, 0)
      .add(() => {
        this.fill(content);
        this.fit();
        gsap.set(this.name, { opacity: 1 });
        gsap.set(this.letters, { opacity: 0, yPercent: 55, rotation: 6 });
      })
      // a tween that starts with nothing to do, so the new letters exist when it is built
      .add(() => {
        gsap.to(this.letters, {
          opacity: 1,
          yPercent: 0,
          rotation: 0,
          duration: 0.5,
          ease: 'back.out(1.6)',
          stagger,
        });
      })
      .to(this.photo, { opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(1.5)' })
      .to(lines, { opacity: 1, duration: 0.35, ease: 'power1.out' }, '<0.1');
  }

  /** Jumps to the end of a running change of person. */
  private finishSwap(): void {
    const timeline = this.swapping;
    if (!timeline) return;
    this.swapping = null;
    timeline.progress(1);
    gsap.killTweensOf(this.letters);
    gsap.set(this.letters, { clearProps: 'all' });
  }

  fadeOut(): gsap.core.Timeline {
    this.finishSwap();
    this.stopBreathing();
    return gsap
      .timeline()
      .to(this.layers, { opacity: 0, duration: 0.3, ease: 'power1.in' })
      .add(() => this.reset());
  }

  /**
   * Builds the entrance: the photo leaves the niche (given as a box on
   * screen) and grows to its place, then name, ring and lines follow.
   * `onName` fires on the frame the name starts, for sound and particles.
   */
  enter(content: RevealContent, from: Box, onName: (hero: Box) => void): gsap.core.Timeline {
    this.reset();
    this.fill(content);
    this.el.hidden = false;
    this.fit();

    const to = this.heroBox();
    const stagger = Math.min(0.045, 0.6 / Math.max(1, this.letters.length));
    const timeline = gsap.timeline();

    gsap.set([...this.texts, this.ring, this.halo], { opacity: 0 });
    gsap.set(this.letters, { opacity: 0, yPercent: 55, rotation: 6 });
    gsap.set(this.arcs, { rotation: 0 });
    gsap.set(this.scrim, { opacity: 0 });
    // The photo waits exactly on top of the one in the niche, invisible until
    // the timeline reaches this point. Then one replaces the other unnoticed.
    gsap.set(this.hero, {
      x: from.x - to.x,
      y: from.y - to.y,
      scale: from.size / to.size,
      opacity: 0,
      transformOrigin: '50% 50%',
    });

    timeline
      .set(this.hero, { opacity: 1 }, 0)
      // the photo lifts out of the niche and grows, the calendar steps back
      .to(this.scrim, { opacity: 1, duration: 0.9, ease: 'power2.out' }, 0)
      .to(this.hero, { x: 0, y: 0, scale: 1, duration: LIVELY.duration, ease: LIVELY.ease }, 0)
      .to(this.halo, { opacity: 1, duration: 0.8, ease: 'power1.out' }, 0.35)
      .addLabel('name', 0.95)
      .add(() => onName(this.heroBox()), 'name')
      .to(this.door, { opacity: 1, duration: 0.4, ease: 'power2.out' }, 'name-=0.25')
      .to(
        this.letters,
        { opacity: 1, yPercent: 0, rotation: 0, duration: 0.55, ease: 'back.out(1.6)', stagger },
        'name',
      )
      // the golden ring draws itself around the photo, half by half
      .set(this.ring, { opacity: 1 }, 'name')
      .to(this.arcs[0] ?? [], { rotation: 180, duration: 0.4, ease: 'power2.in' }, 'name')
      .to(this.arcs[1] ?? [], { rotation: 180, duration: 0.45, ease: 'power2.out' }, 'name+=0.4')
      .fromTo(
        [this.line, this.extra],
        { y: 24 },
        { y: 0, opacity: 1, duration: 0.6, ease: SMOOTH.ease, stagger: 0.12 },
        'name+=0.35',
      )
      // the question follows once the name had its moment
      .fromTo(
        this.quiz,
        { y: 24 },
        { y: 0, opacity: 1, duration: 0.6, ease: SMOOTH.ease },
        'name+=0.75',
      )
      .add(() => (this.ready = true), 'name+=0.9')
      .to(this.actions, { opacity: 1, duration: 0.4, ease: 'power1.out' }, 'name+=0.9');
    return timeline;
  }

  /** Quiet motion while the reveal stands: the ring breathes. */
  hold(): void {
    this.stopBreathing();
    if (prefersReducedMotion()) return;
    this.breathing = gsap.to([this.ring, this.halo], {
      scale: 1.035,
      duration: 2.2,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: -1,
    });
  }

  /** The way back: text leaves, the photo returns to its niche. */
  exit(to: Box): gsap.core.Timeline {
    this.finishSwap();
    this.stopBreathing();
    const from = this.heroBox();
    return gsap
      .timeline()
      .to([...this.texts, this.name, this.ring, this.halo], {
        opacity: 0,
        duration: 0.28,
        ease: 'power1.in',
      })
      .to(
        this.hero,
        {
          x: to.x - from.x,
          y: to.y - from.y,
          scale: to.size / from.size,
          duration: SMOOTH.duration,
          ease: SMOOTH.ease,
        },
        0.1,
      )
      .to(this.scrim, { opacity: 0, duration: 0.7, ease: 'power2.inOut' }, 0.2);
  }

  /** Hides the reveal and clears all animation leftovers. */
  reset(): void {
    this.swapping?.kill();
    this.swapping = null;
    this.stopBreathing();
    const parts = [
      this.content,
      this.scrim,
      this.hero,
      this.photo,
      this.halo,
      this.ring,
      this.name,
      ...this.texts,
      ...this.letters,
      ...this.arcs,
    ];
    gsap.killTweensOf(parts);
    gsap.set(parts, { clearProps: 'all' });
    this.el.hidden = true;
    this.ready = false;
  }

  focusNext(): void {
    this.next.focus({ preventScroll: true });
  }
}
