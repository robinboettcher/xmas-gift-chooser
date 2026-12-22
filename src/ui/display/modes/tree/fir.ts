/**
 * The Christmas tree behind the parcels, drawn as vector shapes in code: no
 * image file, nothing from the internet. Four tiers of branches, a trunk, a
 * star, baubles and lights. The lights twinkle through CSS.
 */
import { SVG_NS } from '../../../dom';

type Attributes = Record<string, string | number>;

function shape<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Attributes,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
  return el;
}

const CENTRE = 200;

interface Tier {
  /** tip and lower edge, in units of the drawing */
  top: number;
  bottom: number;
  /** half the width at the lower edge */
  reach: number;
  /** tips of the branches along the lower edge */
  tips: number;
  fill: string;
}

/** from the ground up, so the upper tiers lie on the lower ones */
const TIERS: readonly Tier[] = [
  { top: 236, bottom: 452, reach: 184, tips: 7, fill: '#164a39' },
  { top: 158, bottom: 352, reach: 148, tips: 6, fill: '#1a5943' },
  { top: 92, bottom: 258, reach: 112, tips: 5, fill: '#1f6b52' },
  { top: 34, bottom: 168, reach: 78, tips: 4, fill: '#257a5e' },
];

const BAUBLES = ['#b3323f', '#e0a93b', '#f3ead8'] as const;
const LIGHTS = ['#ffd27a', '#fff3d6', '#ff9d8a', '#bfe3ff'] as const;

/** Where the branches of a tier end: evenly spread, hanging a little lower in the middle. */
function tipsOf(tier: Tier): { x: number; y: number }[] {
  const step = (tier.reach * 2) / tier.tips;
  return Array.from({ length: tier.tips + 1 }, (_, i) => {
    const x = CENTRE - tier.reach + i * step;
    const inward = 1 - Math.abs(x - CENTRE) / tier.reach;
    return { x, y: tier.bottom + inward * 10 };
  });
}

/** A tier: two gently curved sides and a lower edge of hanging branches. */
function tierPath(tier: Tier): string {
  const tips = tipsOf(tier);
  const last = tips[tips.length - 1] as { x: number; y: number };
  const middle = (tier.top + tier.bottom) / 2;
  let d = `M${CENTRE} ${tier.top}`;
  d += ` Q${CENTRE + tier.reach * 0.34} ${middle} ${last.x} ${last.y}`;
  for (let i = tips.length - 2; i >= 0; i--) {
    const from = tips[i + 1] as { x: number; y: number };
    const to = tips[i] as { x: number; y: number };
    // each branch dips between two tips
    d += ` Q${(from.x + to.x) / 2} ${Math.min(from.y, to.y) - 26} ${to.x} ${to.y}`;
  }
  d += ` Q${CENTRE - tier.reach * 0.34} ${middle} ${CENTRE} ${tier.top}Z`;
  return d;
}

function star(x: number, y: number, outer: number): string {
  const inner = outer * 0.44;
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    points.push(
      `${(x + Math.cos(angle) * radius).toFixed(1)},${(y + Math.sin(angle) * radius).toFixed(1)}`,
    );
  }
  return points.join(' ');
}

/** Builds the tree. It scales with its box and keeps its proportions. */
export function fir(): SVGSVGElement {
  const svg = shape('svg', {
    class: 'fir',
    viewBox: '0 0 400 500',
    'aria-hidden': 'true',
    focusable: 'false',
  });

  // trunk
  svg.append(shape('rect', { x: 182, y: 430, width: 36, height: 66, rx: 4, fill: '#4a2f1c' }));

  const lights: SVGElement[] = [];
  const baubles: SVGElement[] = [];
  TIERS.forEach((tier, index) => {
    svg.append(
      // the shade a tier throws on the one below
      shape('path', {
        d: tierPath({ ...tier, top: tier.top + 14, bottom: tier.bottom + 12 }),
        fill: '#0a1226',
        opacity: 0.28,
      }),
      shape('path', { d: tierPath(tier), fill: tier.fill }),
      // light from the upper left
      shape('path', {
        d: `M${CENTRE} ${tier.top} Q${CENTRE - tier.reach * 0.34} ${(tier.top + tier.bottom) / 2} ${
          CENTRE - tier.reach
        } ${tier.bottom} Q${CENTRE - tier.reach * 0.2} ${(tier.top + tier.bottom) / 2 + 16} ${CENTRE} ${tier.top}Z`,
        fill: '#fff',
        opacity: 0.05,
      }),
    );

    const tips = tipsOf(tier);
    tips.forEach((tip, i) => {
      // baubles hang from every other tip, never from the outermost ones
      if (i === 0 || i === tips.length - 1 || (i + index) % 2 === 1) return;
      const color = BAUBLES[(i + index * 2) % BAUBLES.length] as string;
      const group = shape('g', { class: 'fir__bauble' });
      group.append(
        shape('line', {
          x1: tip.x,
          y1: tip.y - 14,
          x2: tip.x,
          y2: tip.y - 2,
          stroke: '#e0a93b',
          'stroke-width': 1.5,
        }),
        shape('circle', { cx: tip.x, cy: tip.y + 8, r: 10, fill: color }),
        shape('circle', { cx: tip.x - 3.5, cy: tip.y + 4.5, r: 3, fill: '#fff', opacity: 0.55 }),
      );
      baubles.push(group);
    });

    // a chain of lights swings across the tier
    const count = tier.tips + 1;
    for (let i = 0; i < count; i++) {
      const along = (i + 0.5) / count;
      const height = tier.top + (tier.bottom - tier.top) * (0.46 + 0.3 * along);
      const width = tier.reach * ((height - tier.top) / (tier.bottom - tier.top)) * 0.82;
      const x = CENTRE - width + along * width * 2;
      const light = shape('circle', {
        class: 'fir__light',
        cx: x.toFixed(1),
        cy: (height + Math.sin(along * Math.PI) * 12).toFixed(1),
        r: 4.5,
        fill: LIGHTS[(i + index) % LIGHTS.length] as string,
      });
      lights.push(light);
    }
  });
  svg.append(...baubles, ...lights);

  // the star, with a soft glow behind it
  const glow = shape('radialGradient', { id: 'fir-glow' });
  glow.append(
    shape('stop', { offset: 0, 'stop-color': '#ffd27a', 'stop-opacity': 0.6 }),
    shape('stop', { offset: 1, 'stop-color': '#ffd27a', 'stop-opacity': 0 }),
  );
  const defs = shape('defs', {});
  defs.append(glow);
  svg.append(
    defs,
    shape('circle', { cx: CENTRE, cy: 34, r: 62, fill: 'url(#fir-glow)' }),
    shape('polygon', { class: 'fir__star', points: star(CENTRE, 34, 30), fill: '#e0a93b' }),
  );
  return svg;
}
