/**
 * The reindeer race: one lane per person, one race per gift.
 *
 * Who wins is decided by the draw before the start signal. The race only
 * tells it: a countdown, a few seconds of gallop with changing leaders, the
 * winner crosses the line, and their photo grows into the large reveal.
 * Only transform and opacity are animated.
 */
import gsap from 'gsap';
import { findDoor, isFinished, remainingFor } from '../../../../core/game';
import type { GameState, Player } from '../../../../core/types';
import { avatar, colorIndexOf, photoOf } from '../../../avatar';
import { h, replace } from '../../../dom';
import { attrs, t, tx, type StatusLine } from '../../../i18n';
import { initials, nameOf } from '../../../text';
import { SMOOTH } from '../../fx/spring';
import { finished, type GameMode, type ModeContext, type Show } from '../../mode';
import type { Box } from '../../reveal';
import { reindeer, setPose, type Pose } from './reindeer';
import { leadersAt, positionAt, raceScript } from './script';

interface Lane {
  id: string;
  el: HTMLElement;
  name: HTMLElement;
  /** holds the photo of the person */
  photo: HTMLElement;
  /** moves along the lane and carries the reindeer */
  runner: HTMLElement;
  deer: SVGSVGElement;
  /** shifts the gallop, so that not all hooves land at the same moment */
  phase: number;
}

/** "Auf die Plätze, fertig, los": seconds until the gates open */
const START = 1.1;
/** seconds the field runs on after the winner has crossed the line */
const RUN_OUT = 0.7;
/** seconds per pose of the gallop */
const STRIDE = 0.15;
/** where the nose sits in the picture of the reindeer, as a share of its width */
const NOSE = 0.9;
const SNOW = ['#ffffff', '#dcebff'];

const plain = (text: string): StatusLine => ({ before: text, strong: '', after: '' });

function boxOf(el: Element): Box {
  const rect = el.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    size: Math.min(rect.width, rect.height),
  };
}

function gallop(time: number, lane: Lane): Pose {
  return Math.floor((time + lane.phase) / STRIDE) % 2 === 0 ? 'stretch' : 'gather';
}

export class RaceMode implements GameMode {
  /** there is no grid: the arrow keys have nothing to walk through */
  readonly columns = 1;
  private readonly lanesEl = h('div', { class: 'race__lanes' });
  private readonly finish = h(
    'div',
    { class: 'race__finish', 'aria-hidden': 'true' },
    h(
      'span',
      { class: 'race__flag' },
      tx((m) => m.race.finish),
    ),
  );
  private readonly track = attrs(
    h('div', { class: 'race', role: 'group' }, this.lanesEl, this.finish),
    { 'aria-label': (m) => m.race.track },
  );
  private readonly startButton = h(
    'button',
    { class: 'button button--primary button--large race__start', type: 'button' },
    tx((m) => m.common.startRace),
  );
  private readonly lanes = new Map<string, Lane>();
  private timeline: gsap.core.Timeline | null = null;
  private wave: gsap.core.Timeline | null = null;
  private idleTimer = 0;

  /** Builds the track inside `area`. It lives as long as the page. */
  constructor(
    private readonly area: HTMLElement,
    private readonly ctx: ModeContext,
  ) {
    this.startButton.addEventListener('click', () => {
      this.startButton.blur(); // keep Space and Enter free for the game
      ctx.onStart();
    });
    area.append(this.track, h('div', { class: 'race__footer' }, this.startButton));
    new ResizeObserver(() => this.layout()).observe(area);
    this.scheduleIdleHop();
  }

  /* ---------- rendering ---------- */

  /**
   * Brings the lanes in line with the people and the game. A lane that did
   * not change keeps its elements, so photos do not flicker.
   */
  render(): void {
    const game = this.ctx.game();
    if (!game) return;
    const all = this.ctx.players();
    const players = all.filter((p) => game.roster.some((r) => r.id === p.id));
    if (players.map((p) => p.id).join() !== [...this.lanes.keys()].join()) {
      this.lanes.clear();
      for (const player of players) this.lanes.set(player.id, this.buildLane(player.id));
      this.lanesEl.replaceChildren(...[...this.lanes.values()].map((lane) => lane.el));
    }
    for (const player of players) {
      const lane = this.lanes.get(player.id);
      if (!lane) continue;
      const color = colorIndexOf(all, player.id);
      const photo = this.photoFor(game, player);
      const signature = [player.name, color, photo ?? ''].join('|');
      if (lane.el.dataset.signature !== signature) {
        lane.el.dataset.signature = signature;
        lane.name.textContent = player.name;
        replace(lane.photo, avatar(player.name, color, photo, 'avatar--lane'));
        const pose = lane.deer.dataset.pose as Pose | undefined;
        const deer = reindeer(initials(player.name), color);
        if (pose) setPose(deer, pose);
        lane.deer.replaceWith(deer);
        lane.deer = deer;
      }
      lane.el.classList.toggle('is-done', remainingFor(game, player.id) === 0);
    }
    this.startButton.hidden = isFinished(game);
    this.layout();
  }

  /** The photo a lane shows: the one of the person's latest gift, else their main photo. */
  private photoFor(game: GameState, player: Player): string | undefined {
    for (let i = game.history.length - 1; i >= 0; i--) {
      const door = findDoor(game, game.history[i] as number);
      if (door?.openedBy === player.id) return photoOf(door, player);
    }
    return player.photos[0];
  }

  private buildLane(id: string): Lane {
    const name = h('span', { class: 'race__name' });
    const photo = h('span', { class: 'race__photo' });
    const deer = reindeer('', 0);
    const runner = h('div', { class: 'race__runner' }, deer);
    const el = h(
      'div',
      { class: 'race__lane' },
      h('div', { class: 'race__who' }, photo, name),
      h('div', { class: 'race__run' }, runner),
    );
    return { id, el, name, photo, runner, deer, phase: Math.random() * STRIDE * 2 };
  }

  /** As many lanes as people share the height; a lane never gets huge or tiny. */
  private layout(): void {
    const count = this.lanes.size;
    const height = this.track.clientHeight;
    if (count === 0 || height === 0) return;
    const lane = Math.max(40, Math.min(160, Math.floor(height / count)));
    this.track.style.setProperty('--lane', `${lane}px`);
  }

  /** The race knows no doors: nothing to mark. */
  setSelected(): void {}

  neighbour(): null {
    return null;
  }

  setAway(): void {}

  /** Somebody else takes over the gift behind the reveal: their lane gets the photo. */
  refresh(): void {
    this.render();
  }

  /* ---------- the show ---------- */

  play(show: Show): Promise<void> {
    this.cancel();
    const { particles, sound, reveal } = this.ctx;
    const winner = this.lanes.get(show.winner);
    if (this.ctx.reducedMotion() || !winner) return this.playReduced(show);

    const field = show.runners.flatMap((id) => this.lanes.get(id) ?? []);
    if (!field.includes(winner)) field.push(winner);
    const script = raceScript(
      field.map((lane) => lane.id),
      winner.id,
      Math.random,
    );
    const players = this.ctx.players();
    const colors = show.variant.colors;

    // the way from the start to the line, and how far the winner runs on behind it
    const home = winner.runner.getBoundingClientRect();
    const line = this.finish.getBoundingClientRect();
    const distance = Math.max(0, line.left - home.left - home.width * NOSE);
    const beyond = home.width * 0.75;
    const end: Box = {
      x: home.left + home.width / 2 + distance + beyond,
      y: home.top + home.height * 0.55,
      size: home.height * 0.6,
    };

    this.area.classList.add('is-racing');

    const clock = { time: 0 };
    let leader: string | undefined;
    let spokenAt = 0;
    let finalCall = false;

    const comment = (share: number): void => {
      if (field.length === 1) return;
      const [first, second] = leadersAt(script, share);
      if (!first || share >= 1) return;
      if (share > 0.86) {
        if (finalCall) return;
        finalCall = true;
        if (second && first.way - second.way < 0.04) this.ctx.comment(plain(t().race.neckAndNeck));
      } else if (share > 0.1 && first.id !== leader && clock.time - spokenAt > 1.2) {
        leader = first.id;
        spokenAt = clock.time;
        this.ctx.comment(t().race.leads(nameOf(players, first.id)));
      }
    };

    const frame = (): void => {
      const share = clock.time / script.duration;
      const after = Math.max(0, Math.min(1, (clock.time - script.duration) / RUN_OUT));
      const slowing = 1 - (1 - after) ** 2;
      for (const lane of field) {
        const way = script.tracks.get(lane.id);
        if (!way) continue;
        const won = lane === winner;
        const extra = won ? beyond : distance * 0.012;
        gsap.set(lane.runner, { x: positionAt(way, share) * distance + slowing * extra });
        setPose(lane.deer, after < 1 ? gallop(clock.time, lane) : won ? 'cheer' : 'stand');
      }
      comment(share);
    };

    const timeline = gsap.timeline();
    this.timeline = timeline;

    /* 1. on your marks */
    timeline
      .add(() => {
        this.ctx.comment(plain(t().race.ready));
        sound.tick();
      }, 0)
      .add(() => {
        this.ctx.comment(plain(t().race.set));
        sound.tick();
        for (const lane of field) setPose(lane.deer, 'gather');
      }, START / 2)
      /* 2. the race: one clock moves everybody, see frame() */
      .add(() => {
        this.ctx.comment(
          field.length === 1 ? t().race.solo(nameOf(players, winner.id)) : plain(t().race.go),
        );
        sound.thud(0.3);
        if (show.last) sound.drumroll(script.duration);
        else sound.suspense(show.sounds.suspense, script.duration);
        for (const lane of field) this.kickUpSnow(lane, 9);
      }, START)
      .to(
        clock,
        {
          time: script.duration + RUN_OUT,
          duration: script.duration + RUN_OUT,
          ease: 'none',
          onUpdate: frame,
        },
        START,
      );

    const fallen = script.stumble ? this.lanes.get(script.stumble.id) : undefined;
    if (script.stumble && fallen) {
      const at = START + script.stumble.at * script.duration;
      timeline
        .add(() => {
          sound.thud(0.25);
          this.kickUpSnow(fallen, 22);
          spokenAt = clock.time + 0.5;
          this.ctx.comment(t().race.stumbles(nameOf(players, fallen.id)));
        }, at)
        .to(
          fallen.deer,
          { rotation: 24, duration: 0.16, ease: 'power2.out', transformOrigin: '62% 92%' },
          at,
        )
        .to(fallen.deer, { rotation: 0, duration: 0.42, ease: 'back.out(2)' }, at + 0.2);
    }

    /* 3. over the line, then the photo grows into the reveal: same handover as the doors */
    timeline
      .addLabel('finish', START + script.duration)
      .add(() => {
        winner.el.classList.add('is-winner');
        this.ctx.comment(t().race.wins(nameOf(players, winner.id)));
        sound.opening(show.sounds.opening);
        const at = boxOf(winner.runner);
        particles.burst(show.variant.particle, at.x, at.y, {
          colors,
          count: 120,
          speed: 0.55,
          spread: at.size * 0.4,
          life: 2,
        });
      }, 'finish')
      .addLabel('lift', `finish+=${RUN_OUT + 0.3}`)
      .add(
        reveal.enter(show.reveal, end, (hero) => {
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
      );

    return finished(timeline, () => (this.timeline = null));
  }

  /** Snow flies up behind the hooves. */
  private kickUpSnow(lane: Lane, count: number): void {
    const at = boxOf(lane.runner);
    this.ctx.particles.burst('snow', at.x - at.size * 0.3, at.y + at.size * 0.35, {
      colors: SNOW,
      count,
      speed: 0.22,
      spread: at.size * 0.2,
      // up and to the back
      angle: Math.PI * 1.2,
      cone: 1.1,
      life: 0.9,
    });
  }

  private playReduced(show: Show): Promise<void> {
    const { reveal, sound } = this.ctx;
    this.render();
    sound.jingle(show.sounds.jingle, show.sounds.instrument);
    const timeline = reveal.fadeIn(show.reveal);
    this.timeline = timeline;
    return finished(timeline, () => (this.timeline = null));
  }

  /**
   * The way back after "Weiter": the photo flies home into its lane, and
   * everybody is back at the start. `onLanding` fires when the photo arrives.
   */
  settle(door: number, onLanding: () => void): Promise<void> {
    const { reveal, particles } = this.ctx;
    this.timeline?.kill();
    particles.setAmbient(null);
    // the lane now shows the photo of this gift, so the one flying home fits it
    this.render();
    const game = this.ctx.game();
    const holder = game ? findDoor(game, door)?.openedBy : undefined;
    const lane = holder === undefined ? undefined : this.lanes.get(holder);

    const finish = (): void => {
      reveal.reset();
      this.rest();
      this.timeline = null;
    };

    if (this.ctx.reducedMotion() || !lane) {
      const timeline = reveal.fadeOut();
      this.timeline = timeline;
      return finished(timeline, () => {
        finish();
        onLanding();
      });
    }

    const runners = [...this.lanes.values()].map((entry) => entry.runner);
    const timeline = gsap.timeline();
    this.timeline = timeline;
    timeline
      .add(reveal.exit(boxOf(lane.photo)), 0)
      // behind the reveal the field leaves the track and reappears at the start
      .to(runners, { opacity: 0, duration: 0.2, ease: 'power1.in' }, 0)
      .add(() => this.rest(), 0.25)
      .fromTo(
        runners,
        { opacity: 0 },
        { opacity: 1, duration: 0.35, ease: 'power1.out', immediateRender: false },
        0.3,
      )
      .add(() => {
        reveal.reset();
        onLanding();
      }, SMOOTH.duration + 0.1);
    return finished(timeline, finish);
  }

  /** Everybody stands at the start again, as if nothing had happened. */
  private rest(): void {
    this.area.classList.remove('is-racing');
    for (const lane of this.lanes.values()) {
      gsap.set(lane.runner, { x: 0, y: 0 });
      gsap.set(lane.deer, { rotation: 0 });
      setPose(lane.deer, 'stand');
      lane.el.classList.remove('is-winner');
    }
  }

  /** Stops a running show and puts the track back to rest. */
  cancel(): void {
    if (this.timeline) {
      const timeline = this.timeline;
      this.timeline = null;
      timeline.kill();
    }
    this.ctx.particles.setAmbient(null);
    for (const lane of this.lanes.values()) {
      gsap.killTweensOf([lane.runner, lane.deer]);
      gsap.set([lane.runner, lane.deer], { clearProps: 'transform,opacity' });
    }
    this.rest();
  }

  /* ---------- game start, idle and finale ---------- */

  /** The field trots in from the left and lines up. */
  intro(): Promise<void> {
    this.cancel();
    const lanes = [...this.lanes.values()].filter((lane) => !lane.el.classList.contains('is-done'));
    if (this.ctx.reducedMotion() || lanes.length === 0) return Promise.resolve();
    const from = -this.track.clientWidth * 0.3;
    const length = 0.9 + lanes.length * 0.07;
    const clock = { time: 0 };
    const timeline = gsap.timeline();
    this.timeline = timeline;
    lanes.forEach((lane, index) => {
      timeline.fromTo(
        lane.runner,
        { x: from, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.9, ease: 'power2.out' },
        index * 0.07,
      );
    });
    timeline
      .to(
        clock,
        {
          time: length,
          duration: length,
          ease: 'none',
          onUpdate: () => {
            for (const lane of lanes) setPose(lane.deer, gallop(clock.time, lane));
          },
        },
        0,
      )
      .add(() => this.ctx.sound.thud(0.16), 0.3)
      .add(() => {
        for (const lane of lanes) setPose(lane.deer, 'stand');
      });
    return finished(timeline, () => (this.timeline = null));
  }

  /** While nothing happens, a reindeer hops on the spot now and then. */
  private scheduleIdleHop(): void {
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(
      () => {
        const idle =
          this.timeline === null &&
          this.wave === null &&
          !this.area.hidden &&
          !this.ctx.reveal.isOpen &&
          !this.ctx.reducedMotion();
        if (idle && document.visibilityState === 'visible') {
          const waiting = [...this.lanes.values()].filter(
            (lane) => !lane.el.classList.contains('is-done'),
          );
          const lane = waiting[Math.floor(Math.random() * waiting.length)];
          if (lane) {
            gsap.to(lane.runner, {
              y: -lane.runner.offsetHeight * 0.12,
              duration: 0.18,
              ease: 'power2.out',
              yoyo: true,
              repeat: 1,
            });
          }
        }
        this.scheduleIdleHop();
      },
      4000 + Math.random() * 5000,
    );
  }

  /** Finale: everybody is up on the hind legs and hops, one after the other, again and again. */
  startWave(): void {
    this.stopWave();
    if (this.ctx.reducedMotion()) return;
    const lanes = [...this.lanes.values()];
    this.track.classList.add('is-finale');
    for (const lane of lanes) setPose(lane.deer, 'cheer');
    this.wave = gsap.timeline({ repeat: -1, repeatDelay: 1.6 }).to(
      lanes.map((lane) => lane.runner),
      {
        y: (_index: number, runner: HTMLElement) => -runner.offsetHeight * 0.18,
        duration: 0.3,
        ease: 'power2.out',
        yoyo: true,
        repeat: 1,
        stagger: 0.09,
      },
    );
  }

  stopWave(): void {
    this.track.classList.remove('is-finale');
    if (!this.wave) return;
    this.wave.kill();
    this.wave = null;
    for (const lane of this.lanes.values()) {
      gsap.set(lane.runner, { y: 0 });
      setPose(lane.deer, 'stand');
    }
  }
}
