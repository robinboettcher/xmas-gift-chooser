import { describe, expect, it } from 'vitest';
import { seededRng } from '../../../../core/testing';
import { leadersAt, positionAt, raceScript } from './script';

const field = (size: number): string[] => Array.from({ length: size }, (_, i) => `p${i}`);

describe('raceScript', () => {
  it('lets the winner of the draw cross the line first, whoever that is', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rng = seededRng(seed);
      const runners = field(2 + (seed % 9));
      const winner = runners[seed % runners.length] as string;
      const script = raceScript(runners, winner, rng);
      expect([...script.tracks.keys()].sort()).toEqual([...runners].sort());
      for (const [id, way] of script.tracks) {
        const end = way[way.length - 1] as number;
        if (id === winner) expect(end).toBeCloseTo(1, 10);
        else expect(end).toBeLessThan(0.99);
        // nobody but the winner reaches the line at any moment
        if (id !== winner) expect(Math.max(...way)).toBeLessThan(0.99);
      }
    }
  });

  it('never lets anybody run backwards or stand still at the start', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const runners = field(1 + (seed % 10));
      const script = raceScript(runners, runners[0] as string, seededRng(seed));
      for (const way of script.tracks.values()) {
        expect(way[0]).toBe(0);
        for (let i = 1; i < way.length; i++) {
          expect(way[i] as number).toBeGreaterThan(way[i - 1] as number);
        }
      }
    }
  });

  it('does not give the winner away: others lead on the way', () => {
    let behindAtHalf = 0;
    let leadChanges = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const runners = field(6);
      const script = raceScript(runners, 'p3', seededRng(seed));
      if (leadersAt(script, 0.5)[0]?.id !== 'p3') behindAtHalf++;
      if (leadersAt(script, 0.3)[0]?.id !== leadersAt(script, 0.8)[0]?.id) leadChanges++;
      expect(leadersAt(script, 1)[0]?.id).toBe('p3');
    }
    expect(behindAtHalf).toBeGreaterThan(150);
    expect(leadChanges).toBeGreaterThan(60);
  });

  it('keeps the finish close', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const script = raceScript(field(5), 'p0', seededRng(seed));
      const [first, second] = leadersAt(script, 1);
      expect(first?.way).toBeCloseTo(1, 10);
      expect(second?.way).toBeGreaterThan(0.93);
    }
  });

  it('only lets somebody stumble who does not win', () => {
    let stumbles = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const script = raceScript(field(4), 'p1', seededRng(seed));
      if (!script.stumble) continue;
      stumbles++;
      expect(script.stumble.id).not.toBe('p1');
      expect(script.tracks.has(script.stumble.id)).toBe(true);
      expect(script.stumble.at).toBeGreaterThan(0.5);
      expect(script.stumble.at).toBeLessThan(0.85);
      // the way hardly grows while the runner is down
      const way = script.tracks.get(script.stumble.id) as number[];
      const lost = positionAt(way, script.stumble.at + 0.06) - positionAt(way, script.stumble.at);
      const usual = positionAt(way, script.stumble.at) - positionAt(way, script.stumble.at - 0.06);
      expect(lost).toBeLessThan(usual * 0.5);
    }
    expect(stumbles).toBeGreaterThan(30);
    expect(stumbles).toBeLessThan(150);
  });

  it('gives a single runner a short run on their own', () => {
    const script = raceScript(['p0'], 'p0', seededRng(1));
    expect(script.duration).toBeLessThan(4);
    expect(script.stumble).toBeNull();
    expect(leadersAt(script, 1)).toEqual([{ id: 'p0', way: 1 }]);
  });

  it('takes between six and nine seconds with company', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const { duration } = raceScript(field(3), 'p0', seededRng(seed));
      expect(duration).toBeGreaterThanOrEqual(6.5);
      expect(duration).toBeLessThan(8.5);
    }
  });
});

describe('positionAt', () => {
  it('reads between the steps and stays inside the track', () => {
    const way = Array.from({ length: 121 }, (_, i) => i / 120);
    expect(positionAt(way, 0)).toBe(0);
    expect(positionAt(way, 0.5)).toBeCloseTo(0.5, 10);
    expect(positionAt(way, 0.50416)).toBeCloseTo(0.50416, 4);
    expect(positionAt(way, 1)).toBe(1);
    expect(positionAt(way, 1.4)).toBe(1);
    expect(positionAt(way, -1)).toBe(0);
  });
});
