/**
 * Springs for GSAP, described the way Apple describes them: a damping ratio
 * (1 = no overshoot, lower = bouncier) and a response in seconds (lower =
 * snappier). A spring has no fixed duration, so the settle time is derived
 * and returned together with the ease.
 */

export interface Spring {
  ease: (progress: number) => number;
  duration: number;
}

const cache = new Map<string, Spring>();

export function spring(damping = 1, response = 0.4): Spring {
  const key = `${damping}/${response}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const omega = (2 * Math.PI) / response;
  const zeta = Math.max(0.05, Math.min(1, damping));

  const position = (t: number): number => {
    if (zeta >= 1) return 1 - Math.exp(-omega * t) * (1 + omega * t);
    const damped = omega * Math.sqrt(1 - zeta * zeta);
    return (
      1 -
      Math.exp(-zeta * omega * t) *
        (Math.cos(damped * t) + ((zeta * omega) / damped) * Math.sin(damped * t))
    );
  };

  // settled when the envelope of the motion is below 0.1 percent
  let duration = response;
  while (Math.exp(-zeta * omega * duration) * (1 + omega * duration) > 0.001 && duration < 5) {
    duration += 0.01;
  }
  const end = position(duration);
  const result: Spring = {
    duration: Math.round(duration * 100) / 100,
    ease: (progress) => (progress >= 1 ? 1 : position(progress * duration) / end),
  };
  cache.set(key, result);
  return result;
}

/** No overshoot: for things that simply move to their place. */
export const SMOOTH = spring(1, 0.5);
/** A little overshoot: only for things that carry momentum. */
export const LIVELY = spring(0.78, 0.5);
/** Clearly bouncy: doors that drop into the grid. */
export const BOUNCY = spring(0.55, 0.45);
