/**
 * A reindeer, drawn as vector shapes in code: no image file, nothing from the
 * internet. Blanket and collar carry the colour of the person, the blanket
 * their initial. The legs exist once per pose; changing the pose shows
 * another set and tilts the body, which is all a gallop needs.
 */
import { SVG_NS } from '../../../dom';

export type Pose = 'stand' | 'stretch' | 'gather' | 'cheer';

type Point = readonly [number, number];
/** hip, knee, hoof */
type Leg = readonly [Point, Point, Point];

interface PoseShape {
  /** tilt of the whole animal in degrees, and how far it lifts off the ground */
  tilt: number;
  lift: number;
  /** near front, far front, near back, far back */
  legs: readonly [Leg, Leg, Leg, Leg];
}

const POSES: Record<Pose, PoseShape> = {
  stand: {
    tilt: 0,
    lift: 0,
    legs: [
      [
        [126, 96],
        [128, 124],
        [126, 148],
      ],
      [
        [116, 98],
        [113, 124],
        [114, 148],
      ],
      [
        [56, 96],
        [49, 122],
        [54, 148],
      ],
      [
        [66, 98],
        [62, 122],
        [68, 148],
      ],
    ],
  },
  /** in the air, all four legs stretched */
  stretch: {
    tilt: -5,
    lift: -10,
    legs: [
      [
        [128, 96],
        [153, 110],
        [176, 112],
      ],
      [
        [118, 98],
        [145, 119],
        [164, 126],
      ],
      [
        [54, 96],
        [31, 111],
        [8, 118],
      ],
      [
        [64, 98],
        [43, 120],
        [24, 131],
      ],
    ],
  },
  /** landing, the legs gathered under the body */
  gather: {
    tilt: 4,
    lift: -3,
    legs: [
      [
        [126, 96],
        [121, 123],
        [102, 138],
      ],
      [
        [116, 98],
        [127, 120],
        [114, 141],
      ],
      [
        [56, 96],
        [74, 119],
        [94, 133],
      ],
      [
        [66, 98],
        [59, 124],
        [78, 143],
      ],
    ],
  },
  /** up on the hind legs, for the winner */
  cheer: {
    tilt: -13,
    lift: -2,
    legs: [
      [
        [126, 96],
        [149, 101],
        [160, 118],
      ],
      [
        [116, 98],
        [141, 113],
        [153, 127],
      ],
      [
        [56, 96],
        [49, 122],
        [58, 147],
      ],
      [
        [66, 98],
        [63, 122],
        [72, 147],
      ],
    ],
  },
};

const FUR = '#b47c48';
const FUR_DARK = '#8a5c34';
const CREAM = '#f0dcb8';
const ANTLER = '#e6cc9c';
const HOOF = '#2b1b12';
const GOLD = '#e0a93b';
const ANTLER_PATH =
  'M152 24C147 9 149-5 159-15M150 9C144 5 140-1 140-9M152-3C147-9 147-15 149-21M152 17C160 13 166 9 168 1';

type Attributes = Record<string, string | number>;

function shape<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Attributes,
  ...children: SVGElement[]
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
  el.append(...children);
  return el;
}

function line(from: Point, to: Point, colour: string, width: number): SVGPathElement {
  return shape('path', {
    d: `M${from[0]} ${from[1]}L${to[0]} ${to[1]}`,
    stroke: colour,
    'stroke-width': width,
    'stroke-linecap': 'round',
  });
}

/** Thigh, shin and a dark hoof at the end. */
function leg([hip, knee, hoof]: Leg, colour: string): SVGElement[] {
  const length = Math.hypot(hoof[0] - knee[0], hoof[1] - knee[1]) || 1;
  const ankle: Point = [
    hoof[0] - ((hoof[0] - knee[0]) / length) * 8,
    hoof[1] - ((hoof[1] - knee[1]) / length) * 8,
  ];
  return [line(hip, knee, colour, 12), line(knee, hoof, colour, 7.5), line(ankle, hoof, HOOF, 8.5)];
}

/** The legs of one side for every pose; CSS shows the set of the current pose. */
function legs(side: 'near' | 'far'): SVGElement[] {
  return (Object.keys(POSES) as Pose[]).map((pose) => {
    const [nearFront, farFront, nearBack, farBack] = POSES[pose].legs;
    const pair =
      side === 'near'
        ? [...leg(nearBack, FUR), ...leg(nearFront, FUR)]
        : [...leg(farFront, FUR_DARK), ...leg(farBack, FUR_DARK)];
    return shape('g', { class: `reindeer__legs reindeer__legs--${pose}` }, ...pair);
  });
}

function fill(d: string, colour: string, extra: Attributes = {}): SVGPathElement {
  return shape('path', { d, fill: colour, ...extra });
}

function stroke(d: string, colour: string, width: number, extra: Attributes = {}): SVGPathElement {
  return shape('path', {
    d,
    fill: 'none',
    stroke: colour,
    'stroke-width': width,
    'stroke-linecap': 'round',
    ...extra,
  });
}

function dot(
  cx: number,
  cy: number,
  r: number,
  colour: string,
  extra: Attributes = {},
): SVGElement {
  return shape('circle', { cx, cy, r, fill: colour, ...extra });
}

/**
 * Builds a reindeer that stands still. `letters` go on the blanket,
 * `colorIndex` picks the colour of the person, see components.css.
 */
export function reindeer(letters: string, colorIndex: number): SVGSVGElement {
  const text = shape('text', {
    class: 'reindeer__letter',
    x: 91.5,
    y: letters.length > 1 ? 81 : 82,
    'text-anchor': 'middle',
    // two initials need a little less height than one
    'font-size': letters.length > 1 ? 19 : 23,
  });
  text.textContent = letters;

  const body = shape(
    'g',
    { class: 'reindeer__body' },
    ...legs('far'),
    stroke(ANTLER_PATH, '#b89a68', 4.5, { transform: 'translate(13 4)' }),
    fill('M41 75C30 69 24 76 29 85C34 88 41 86 44 81Z', CREAM),
    fill(
      'M38 84C36 62 60 55 90 57C112 58 128 55 138 66C146 76 142 100 128 106C108 112 70 112 52 106C42 102 38 94 38 84Z',
      FUR,
    ),
    fill('M50 104C70 112 110 112 130 104C122 99 60 99 50 104Z', CREAM, { opacity: 0.85 }),
    ...legs('near'),
    fill('M142 38C133 50 124 62 117 73L140 98C149 82 157 64 162 50Z', FUR),
    fill('M152 52C152 68 147 86 139 99C131 94 126 85 128 76C136 70 146 61 152 52Z', CREAM),
    // the blanket with its golden hem
    shape('path', {
      class: 'reindeer__cloth',
      d: 'M70 56.5L113 57.5L115 85C115 90 111 93 106 93L77 93C72 93 68 90 68 85Z',
    }),
    stroke('M68.5 86.5C69 90.5 72.5 93 77 93L106 93C110.5 93 114.500 90.5 115 86.5', GOLD, 3.5),
    text,
    fill('M146 26C136 17 129 19 126 24C130 33 139 36 148 33Z', FUR_DARK),
    fill('M143 26.5C137 22 133 23 131 25.5C134 30 139 31.5 144 30.5Z', '#e9b7a0'),
    fill(
      'M140 34C140 22 150 15 162 17C172 19 180 27 188 33C195 38 195 48 187 50.5C176 54 162 55 152 51C144 48 140 42 140 34Z',
      FUR,
    ),
    fill('M167 41C175 36 190 35.5 193 42C194 48 188 51 180 52C174 52.5 168 51 166 47Z', CREAM),
    stroke(ANTLER_PATH, ANTLER, 5.5),
    // collar and bell
    shape('path', {
      class: 'reindeer__collar',
      d: 'M133 49L157 60',
      'stroke-width': 8,
      'stroke-linecap': 'round',
    }),
    dot(147, 63, 6, GOLD),
    stroke('M143.5 64.5h7', '#8a5c12', 1.6),
    dot(147, 66.5, 1.3, '#8a5c12'),
    // face
    dot(163, 32, 3.7, '#1a1210'),
    dot(164.3, 30.7, 1.2, '#fff'),
    stroke('M157 25.5q6-3.500 11-.5', FUR_DARK, 2),
    stroke('M175 47.5q5 3 10 .3', '#7a4a2a', 1.7),
    dot(191, 37.5, 7, '#e0424f'),
    dot(188.8, 35.2, 2.2, '#fff', { opacity: 0.75 }),
  );

  const svg = shape(
    'svg',
    { class: 'reindeer', viewBox: '-8 -34 224 194', 'aria-hidden': 'true' },
    shape('ellipse', { class: 'reindeer__shadow', cx: 94, cy: 153, rx: 56, ry: 5 }),
    body,
  );
  svg.dataset.color = String(((colorIndex % 10) + 10) % 10);
  setPose(svg, 'stand');
  return svg;
}

/** Changes the pose. Costs next to nothing when the pose stays the same. */
export function setPose(deer: SVGSVGElement, pose: Pose): void {
  if (deer.dataset.pose === pose) return;
  deer.dataset.pose = pose;
  const { tilt, lift } = POSES[pose];
  deer
    .querySelector('.reindeer__body')
    ?.setAttribute('transform', `translate(0 ${lift}) rotate(${tilt} 92 84)`);
}
