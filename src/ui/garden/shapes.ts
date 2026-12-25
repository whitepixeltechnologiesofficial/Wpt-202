/**
 * The garden and sky as plain shapes (FR-GA-01 to FR-GA-07). No React, no Skia, no browser code.
 * SceneCanvas draws this list with Skia on phones and with SVG on the web, so every platform
 * shows exactly the same picture. Same seed = same flower, always (FR-GA-02).
 */
import { createSeededRandom, generateFlower } from '../../domain/flowers';
import type { FlowerSpec, PetalShape, SizeClass } from '../../domain/flowerTypes';

export interface PathShape {
  kind: 'path';
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  round?: boolean;
  opacity?: number;
}
export interface GradientShape {
  kind: 'gradient';
  x: number;
  y: number;
  width: number;
  height: number;
  colors: string[];
  /** 0 to 1, one per colour, from top to bottom. */
  stops: number[];
}
export type Shape = PathShape | GradientShape;

const n = (value: number): string => (Math.round(value * 100) / 100).toString();
const TAU = Math.PI * 2;

export function circle(cx: number, cy: number, r: number): string {
  return `M${n(cx - r)} ${n(cy)}A${n(r)} ${n(r)} 0 1 0 ${n(cx + r)} ${n(cy)}A${n(r)} ${n(r)} 0 1 0 ${n(cx - r)} ${n(cy)}Z`;
}

function mix(hex: string, other: string, amount: number): string {
  const part = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const out = [0, 1, 2].map((i) =>
    Math.round(part(hex, i) * (1 - amount) + part(other, i) * amount)
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${out.join('')}`;
}

// ---------------------------------------------------------------------------
// Flowers
// ---------------------------------------------------------------------------

/** One petal from (cx, cy) outwards. angle 0 = straight up. */
function petal(shape: PetalShape, cx: number, cy: number, angle: number, length: number, half: number): string {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const p = (u: number, v: number) => `${n(cx + v * sin + u * cos)} ${n(cy - v * cos + u * sin)}`;
  const L = length;
  const w = half;
  const m = `M${p(0, 0)}`;
  switch (shape) {
    case 'round':
      return `${m}C${p(-1.5 * w, 0.25 * L)} ${p(-1.25 * w, 1.02 * L)} ${p(0, L)}C${p(1.25 * w, 1.02 * L)} ${p(1.5 * w, 0.25 * L)} ${p(0, 0)}Z`;
    case 'pointed':
      return `${m}Q${p(-1.9 * w, 0.52 * L)} ${p(0, L)}Q${p(1.9 * w, 0.52 * L)} ${p(0, 0)}Z`;
    case 'heart':
      return `${m}C${p(-1.7 * w, 0.3 * L)} ${p(-1.35 * w, 1.14 * L)} ${p(0, 0.86 * L)}C${p(1.35 * w, 1.14 * L)} ${p(1.7 * w, 0.3 * L)} ${p(0, 0)}Z`;
    default:
      return `${m}C${p(-1.1 * w, 0.35 * L)} ${p(-0.9 * w, 0.95 * L)} ${p(0, L)}C${p(0.9 * w, 0.95 * L)} ${p(1.1 * w, 0.35 * L)} ${p(0, 0)}Z`;
  }
}

const SHAPE_WIDTH: Record<PetalShape, number> = { round: 1, pointed: 0.95, heart: 1.05, long: 0.68 };

function ring(spec: FlowerSpec, cx: number, cy: number, length: number, rotation: number): string {
  const half =
    length * Math.min(0.44, Math.max(0.17, 2.1 / spec.petalCount)) * SHAPE_WIDTH[spec.petalShape];
  let d = '';
  for (let k = 0; k < spec.petalCount; k += 1) {
    d += petal(spec.petalShape, cx, cy, rotation + (k / spec.petalCount) * TAU, length, half);
  }
  return d;
}

export interface Palette {
  stem: string;
  leaf: string;
  bud: string;
  budTip: string;
}
const GREEN: Palette = { stem: '#4C8A50', leaf: '#6DB061', bud: '#7FBF74', budTip: '#E58AB8' };

function stemAndLeaves(
  cx: number,
  headY: number,
  footY: number,
  r: number,
  bend: number,
  leaves: number,
  leafScale: number,
): Shape[] {
  const w = Math.max(1, r * 0.085);
  const midY = (headY + footY) / 2;
  const footX = cx + bend * r * 0.5;
  const stem =
    `M${n(cx - w)} ${n(headY)}Q${n(cx - w - bend * r * 0.35)} ${n(midY)} ${n(footX - w)} ${n(footY)}` +
    `L${n(footX + w)} ${n(footY)}Q${n(cx + w - bend * r * 0.35)} ${n(midY)} ${n(cx + w)} ${n(headY)}Z`;
  let leaf = '';
  const length = r * 0.85 * leafScale;
  const at = headY + (footY - headY) * 0.62;
  if (length > 0) {
    leaf += petal('pointed', cx - bend * r * 0.1, at, 1.15, length, length * 0.26);
    if (leaves > 1) leaf += petal('pointed', cx - bend * r * 0.1, at + r * 0.18, -1.15, length * 0.9, length * 0.25);
  }
  return [
    { kind: 'path', d: stem, fill: GREEN.stem },
    ...(leaf ? [{ kind: 'path' as const, d: leaf, fill: GREEN.leaf }] : []),
  ];
}

/** `open` from 0 to 1 lets a flower unfold; 1 is the finished flower. */
export function flowerShapes(
  spec: FlowerSpec,
  cx: number,
  headY: number,
  r: number,
  stemLength: number,
  open = 1,
): Shape[] {
  const random = createSeededRandom(spec.seed ^ 0x5bd1e995);
  const bend = random() * 2 - 1;
  const rotation = random() * TAU;
  const length = r * (0.45 + 0.55 * open);
  const core = r * 0.24;
  const shapes = stemAndLeaves(cx, headY, headY + stemLength, r, bend, spec.leafCount, 1);
  shapes.push(
    { kind: 'path', d: ring(spec, cx, headY, length, rotation), fill: mix(spec.petalColor, '#3B1F3A', 0.2) },
    { kind: 'path', d: ring(spec, cx, headY, length * 0.92, rotation), fill: spec.petalColor },
    {
      kind: 'path',
      d: ring(spec, cx, headY, length * 0.58, rotation),
      fill: mix(spec.petalColor, '#FFFFFF', 0.28),
      opacity: 0.7,
    },
  );
  if (spec.doubleLayer && spec.petalColorSecondary) {
    const turn = rotation + Math.PI / spec.petalCount;
    shapes.push(
      { kind: 'path', d: ring(spec, cx, headY, length * 0.7, turn), fill: mix(spec.petalColorSecondary, '#3B1F3A', 0.16) },
      { kind: 'path', d: ring(spec, cx, headY, length * 0.63, turn), fill: spec.petalColorSecondary },
    );
  }
  shapes.push(
    { kind: 'path', d: circle(cx, headY, core), fill: mix(spec.centerColor, '#000000', 0.18) },
    { kind: 'path', d: circle(cx, headY - core * 0.08, core * 0.8), fill: spec.centerColor },
  );
  let dots = '';
  for (let k = 0; k < 6; k += 1) {
    const a = rotation + (k / 6) * TAU;
    dots += circle(cx + Math.sin(a) * core * 0.5, headY + Math.cos(a) * core * 0.5, core * 0.1);
  }
  shapes.push({ kind: 'path', d: dots, fill: mix(spec.centerColor, '#FFFFFF', 0.5) });
  return shapes;
}

/** FR-GA-05: a closed teardrop with two small leaves. */
export function budShapes(seed: number, cx: number, headY: number, r: number, stemLength: number): Shape[] {
  const spec = generateFlower(seed, 10);
  const bend = createSeededRandom(seed ^ 0x5bd1e995)() * 2 - 1;
  const tear = petal('pointed', cx, headY + r * 0.55, 0, r * 1.35, r * 0.42);
  const inner = petal('pointed', cx, headY + r * 0.4, 0, r * 1.2, r * 0.2);
  const cup =
    petal('pointed', cx, headY + r * 0.6, -0.42, r * 0.8, r * 0.2) +
    petal('pointed', cx, headY + r * 0.6, 0.42, r * 0.8, r * 0.2);
  return [
    ...stemAndLeaves(cx, headY + r * 0.4, headY + stemLength, r, bend, 2, 0.7),
    { kind: 'path', d: tear, fill: mix(spec.petalColor, '#3B1F3A', 0.12) },
    { kind: 'path', d: inner, fill: mix(spec.petalColor, '#FFFFFF', 0.25), opacity: 0.8 },
    { kind: 'path', d: cup, fill: GREEN.leaf },
  ];
}

/**
 * The growing flower on S-12: seed, sprout, bud, bloom (FR-FO-05).
 * It grows a little all the time, so a glance always shows progress.
 */
export function growingFlower(seed: number, plannedMin: number, progress: number, width: number, height: number): Shape[] {
  const p = Math.min(1, Math.max(0, progress));
  const cx = width / 2;
  const ground = height * 0.86;
  const r = Math.min(width, height) * 0.24;
  const mound = `M${n(cx - r * 1.5)} ${n(ground + r * 0.2)}Q${n(cx)} ${n(ground - r * 0.5)} ${n(cx + r * 1.5)} ${n(ground + r * 0.2)}Q${n(cx)} ${n(ground + r * 0.55)} ${n(cx - r * 1.5)} ${n(ground + r * 0.2)}Z`;
  const soil: Shape[] = [
    { kind: 'path', d: mound, fill: '#6B4A35' },
    {
      kind: 'path',
      d: `M${n(cx - r * 1.1)} ${n(ground + r * 0.05)}Q${n(cx)} ${n(ground - r * 0.42)} ${n(cx + r * 1.1)} ${n(ground + r * 0.05)}Q${n(cx)} ${n(ground - r * 0.12)} ${n(cx - r * 1.1)} ${n(ground + r * 0.05)}Z`,
      fill: '#8A6247',
    },
  ];
  const top = ground - r * 0.12;
  const spec = generateFlower(seed, plannedMin);

  if (p < 0.25) {
    const k = p / 0.25;
    const tip = r * 0.35 * k;
    return [
      ...(tip > 1 ? stemAndLeaves(cx, top - tip, top + r * 0.1, r * 0.55, 0, 0, 0) : []),
      ...soil,
      { kind: 'path', d: petal('round', cx, top + r * 0.12, 0.2, r * 0.36, r * 0.13), fill: '#C99A5B' },
      { kind: 'path', d: petal('round', cx, top + r * 0.06, 0.2, r * 0.22, r * 0.05), fill: '#E9C48C' },
    ];
  }
  if (p < 0.5) {
    const k = (p - 0.25) / 0.25;
    const h = r * (0.45 + 0.95 * k);
    const leaf = r * (0.35 + 0.35 * k);
    return [
      ...stemAndLeaves(cx, top - h, top + r * 0.1, r * 0.8, 0.2, 0, 0),
      {
        kind: 'path',
        d: petal('pointed', cx, top - h, 0.85, leaf, leaf * 0.32) + petal('pointed', cx, top - h, -0.85, leaf, leaf * 0.32),
        fill: GREEN.leaf,
      },
      ...soil,
    ];
  }
  if (p < 1) {
    const k = (p - 0.5) / 0.5;
    const stem = r * (1.6 + 0.9 * k);
    const size = r * (0.5 + 0.35 * k);
    return [...budShapes(seed, cx, top - stem, size, stem), ...soil];
  }
  const stem = r * 2.1;
  return [...flowerShapes(spec, cx, top - stem, r, stem + r * 0.1), ...soil];
}

// ---------------------------------------------------------------------------
// Sky
// ---------------------------------------------------------------------------

export function starPath(cx: number, cy: number, r: number): string {
  const i = r * 0.2;
  return (
    `M${n(cx)} ${n(cy - r)}Q${n(cx + i * 0.6)} ${n(cy - i * 0.6)} ${n(cx + r)} ${n(cy)}` +
    `Q${n(cx + i * 0.6)} ${n(cy + i * 0.6)} ${n(cx)} ${n(cy + r)}` +
    `Q${n(cx - i * 0.6)} ${n(cy + i * 0.6)} ${n(cx - r)} ${n(cy)}` +
    `Q${n(cx - i * 0.6)} ${n(cy - i * 0.6)} ${n(cx)} ${n(cy - r)}Z`
  );
}

export function moonPath(cx: number, cy: number, r: number): string {
  return `M${n(cx + r * 0.35)} ${n(cy - r * 0.94)}A${n(r)} ${n(r)} 0 1 0 ${n(cx + r * 0.94)} ${n(cy + r * 0.35)}A${n(r * 0.8)} ${n(r * 0.8)} 0 0 1 ${n(cx + r * 0.35)} ${n(cy - r * 0.94)}Z`;
}

export type ConstellationId = 'sprout' | 'lantern' | 'great';
/** Original patterns (FR-GA-11). Points are fractions of their box; lines join point numbers. */
const CONSTELLATIONS: Record<ConstellationId, { points: [number, number][]; lines: [number, number][]; box: [number, number, number] }> = {
  sprout: {
    points: [[0.5, 1], [0.48, 0.72], [0.5, 0.45], [0.2, 0.3], [0.05, 0.05], [0.8, 0.25], [0.97, 0]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [5, 6]],
    box: [0.06, 0.16, 0.2],
  },
  lantern: {
    points: [[0.5, 0], [0.5, 0.18], [0.18, 0.34], [0.82, 0.34], [0.12, 0.74], [0.88, 0.74], [0.35, 0.95], [0.65, 0.95], [0.5, 0.58]],
    lines: [[0, 1], [1, 2], [1, 3], [2, 4], [3, 5], [4, 6], [5, 7], [6, 7], [2, 8], [3, 8]],
    box: [0.76, 0.42, 0.2],
  },
  great: {
    points: [[0, 0.9], [0.14, 0.45], [0.26, 0.85], [0.38, 0.2], [0.5, 0.75], [0.62, 0.1], [0.74, 0.8], [0.86, 0.38], [1, 0.88], [0.38, 0.5], [0.62, 0.45]],
    lines: [[0, 1], [1, 2], [2, 9], [9, 3], [9, 4], [4, 10], [10, 5], [10, 6], [6, 7], [7, 8]],
    box: [0.32, 0.12, 0.34],
  },
};

export function constellationShapes(
  id: ConstellationId,
  x: number,
  y: number,
  size: number,
  dotRadius: number,
  opacity = 0.85,
): Shape[] {
  const { points, lines } = CONSTELLATIONS[id];
  const at = (i: number): [number, number] => {
    const [px, py] = points[i] as [number, number];
    return [x + px * size, y + py * size * 0.9];
  };
  const d = lines
    .map(([a, b]) => {
      const [ax, ay] = at(a);
      const [bx, by] = at(b);
      return `M${n(ax)} ${n(ay)}L${n(bx)} ${n(by)}`;
    })
    .join('');
  const dots = points.map((_, i) => starPath(...at(i), dotRadius)).join('');
  return [
    { kind: 'path', d, stroke: '#CFE0FF', strokeWidth: 1, opacity: opacity * 0.55 },
    { kind: 'path', d: dots, fill: '#EAF1FF', opacity },
  ];
}

// ---------------------------------------------------------------------------
// The whole scene
// ---------------------------------------------------------------------------

export interface GardenFlower {
  seed: number;
  plannedMin: number;
  bud: boolean;
}
export interface SkyStar {
  seed: number;
  faint: boolean;
}
export interface SceneInput {
  width: number;
  height: number;
  night: boolean;
  /** Oldest first. */
  flowers: readonly GardenFlower[];
  stars: readonly SkyStar[];
  constellations: readonly ConstellationId[];
  topInset?: number;
  bottomInset?: number;
  moon?: boolean;
}
export interface Scene {
  width: number;
  height: number;
  /** Never moves. */
  still: Shape[];
  /** Three groups that twinkle at different moments (FR-GA-08). */
  twinkle: Shape[][];
}

const SIZE: Record<SizeClass, number> = { small: 0.27, medium: 0.35, large: 0.43 };
const MAX_CELL = 64;

function hill(width: number, height: number, y: number, lift: number, shift: number): string {
  return (
    `M0 ${n(height)}L0 ${n(y + lift * shift)}` +
    `C${n(width * 0.25)} ${n(y - lift)} ${n(width * 0.45)} ${n(y - lift * 0.6)} ${n(width * 0.6)} ${n(y + lift * 0.15)}` +
    `C${n(width * 0.75)} ${n(y + lift * 0.7)} ${n(width * 0.88)} ${n(y - lift * 0.2)} ${n(width)} ${n(y - lift * 0.35 * shift)}` +
    `L${n(width)} ${n(height)}Z`
  );
}

export function buildScene(input: SceneInput): Scene {
  const { width, height, night } = input;
  const horizon = height * 0.55;
  const topInset = input.topInset ?? 0;
  const still: Shape[] = [
    {
      kind: 'gradient',
      x: 0,
      y: 0,
      width,
      height: horizon + height * 0.12,
      colors: night ? ['#070B1A', '#111A38', '#2A3563'] : ['#40608F', '#8BA9C9', '#F6D9B8'],
      stops: [0, 0.55, 1],
    },
  ];
  if (night && input.moon === false) {
    // S-21 shows the clock where the moon would be.
  } else if (night) {
    const r = Math.min(width, height) * 0.055;
    const mx = width * 0.72;
    const my = topInset + height * 0.09;
    still.push(
      { kind: 'path', d: circle(mx, my, r * 2.4), fill: '#F5E9B8', opacity: 0.05 },
      { kind: 'path', d: circle(mx, my, r * 1.7), fill: '#F5E9B8', opacity: 0.06 },
      { kind: 'path', d: moonPath(mx, my, r), fill: '#F7EBC0' },
    );
  } else {
    const r = Math.min(width, height) * 0.075;
    still.push(
      { kind: 'path', d: circle(width * 0.2, horizon + height * 0.005, r * 2.2), fill: '#FFF1D0', opacity: 0.28 },
      { kind: 'path', d: circle(width * 0.2, horizon + height * 0.005, r * 1.5), fill: '#FFF1D0', opacity: 0.35 },
      { kind: 'path', d: circle(width * 0.2, horizon + height * 0.005, r), fill: '#FFF6E0' },
    );
  }

  const skyHeight = horizon - topInset - height * 0.04;
  for (const id of input.constellations) {
    const [bx, by, bw] = CONSTELLATIONS[id].box;
    still.push(...constellationShapes(id, bx * width, topInset + by * skyHeight, bw * width, width * 0.011));
  }

  still.push(
    { kind: 'path', d: hill(width, height, horizon + height * 0.02, height * 0.05, 1), fill: night ? '#1B3A3A' : '#A9CBA0' },
    { kind: 'path', d: hill(width, height, horizon + height * 0.08, height * 0.035, -0.6), fill: night ? '#17342B' : '#86B57A' },
    { kind: 'path', d: hill(width, height, horizon + height * 0.15, height * 0.025, 0.5), fill: night ? '#122B22' : '#6FA565' },
  );

  // Grass, so an empty garden still looks alive.
  const grass = createSeededRandom(77);
  let blades = '';
  for (let k = 0; k < 46; k += 1) {
    const gx = grass() * width;
    const gy = horizon + height * (0.17 + 0.27 * grass());
    const s = height * (0.008 + 0.01 * grass());
    blades += petal('pointed', gx, gy, -0.35, s, s * 0.1) + petal('pointed', gx, gy, 0, s * 1.4, s * 0.1) + petal('pointed', gx, gy, 0.35, s, s * 0.1);
  }
  still.push({ kind: 'path', d: blades, fill: night ? '#2C5A44' : '#5B9354', opacity: 0.8 });

  still.push(...layoutFlowers(input, horizon));

  const twinkle: Shape[][] = [[], [], []];
  const placed: [number, number][] = [];
  input.stars.forEach((star, index) => {
    const random = createSeededRandom(star.seed);
    const unit = Math.min(width, height) * 0.022;
    let best: [number, number] = [0, 0];
    let bestDistance = -1;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const at: [number, number] = [
        width * (0.05 + 0.9 * random()),
        topInset + unit * 2 + random() * (skyHeight - unit * 4),
      ];
      const nearMoon = night && Math.hypot(at[0] - width * 0.72, at[1] - topInset - height * 0.09) < Math.min(width, height) * 0.13;
      const nearest = nearMoon ? -0.5 : placed.reduce((m, p) => Math.min(m, (p[0] - at[0]) ** 2 + (p[1] - at[1]) ** 2), Infinity);
      if (nearest > bestDistance) {
        bestDistance = nearest;
        best = at;
      }
    }
    placed.push(best);
    // FR-GA-07: faint stars are 40% opacity and 70% size.
    const r = unit * (0.85 + 0.4 * random()) * (star.faint ? 0.7 : 1);
    const group = twinkle[index % 3] as Shape[];
    if (!star.faint) group.push({ kind: 'path', d: circle(best[0], best[1], r * 1.15), fill: '#F5D76E', opacity: 0.1 });
    group.push({ kind: 'path', d: starPath(best[0], best[1], r), fill: night ? '#F5D76E' : '#FFF0B3', opacity: star.faint ? 0.4 : 1 });
  });

  return { width, height, still, twinkle };
}

/** FR-GA-06: a loose grid with seeded jitter, newest in front, smaller when the garden is full. */
function layoutFlowers(input: SceneInput, horizon: number): Shape[] {
  const { width, height, flowers } = input;
  const count = flowers.length;
  if (count === 0) return [];
  const top = horizon + height * 0.2;
  const bottom = height * 0.97 - (input.bottomInset ?? 0);
  const usable = width * 0.92;
  const cell = Math.min(MAX_CELL, width * 0.17, Math.sqrt((usable * (bottom - top) * 1.7) / count));
  const columns = Math.max(1, Math.floor(usable / cell));
  const rows = Math.ceil(count / columns);
  const rowGap = rows > 1 ? (bottom - top) / (rows - 1) : 0;
  const shapes: Shape[] = [];

  flowers.forEach((item, index) => {
    const fromNewest = count - 1 - index;
    const rowFromFront = Math.floor(fromNewest / columns);
    const row = rows - 1 - rowFromFront;
    const inRow = rowFromFront === rows - 1 ? count - rowFromFront * columns : columns;
    const slot = inRow - 1 - (fromNewest % columns);
    const random = createSeededRandom((item.seed ^ 0x9e3779b1) >>> 0);
    const slotWidth = usable / Math.max(inRow, Math.min(columns, 3));
    const start = width / 2 - (slotWidth * inRow) / 2;
    const depth = rows > 1 ? row / (rows - 1) : 1;
    const scale = 0.72 + 0.28 * depth;
    const stagger = rowFromFront % 2 === 1 && inRow === columns ? 0.25 : rowFromFront % 2 === 0 && rows > 2 ? -0.2 : 0;
    const x = start + slotWidth * (slot + 0.5 + stagger) + (random() - 0.5) * slotWidth * 0.45;
    const foot = (rows > 1 ? top + rowGap * row : top + (bottom - top) * 0.72) + (random() - 0.5) * Math.min(rowGap, cell) * 0.35;
    const spec = generateFlower(item.seed, item.plannedMin);
    const r = cell * SIZE[item.bud ? 'small' : spec.sizeClass] * scale;
    const stem = r * 1.75;
    const footY = Math.min(foot, bottom + height * 0.015);
    shapes.push({
      kind: 'path',
      d: `M${n(x - r * 0.6)} ${n(footY)}Q${n(x)} ${n(footY - r * 0.16)} ${n(x + r * 0.6)} ${n(footY)}Q${n(x)} ${n(footY + r * 0.16)} ${n(x - r * 0.6)} ${n(footY)}Z`,
      fill: '#0B1A12',
      opacity: 0.18,
    });
    shapes.push(...(item.bud ? budShapes(item.seed, x, footY - stem, r, stem) : flowerShapes(spec, x, footY - stem, r, stem)));
  });
  return shapes;
}

/** A progress ring, from the top, clockwise. */
export function ringShapes(cx: number, cy: number, r: number, width: number, progress: number, track: string, color: string): Shape[] {
  const p = Math.min(0.9999, Math.max(0, progress));
  const angle = p * TAU;
  const x = cx + r * Math.sin(angle);
  const y = cy - r * Math.cos(angle);
  return [
    { kind: 'path', d: circle(cx, cy, r), stroke: track, strokeWidth: width },
    ...(p > 0
      ? [{ kind: 'path' as const, d: `M${n(cx)} ${n(cy - r)}A${n(r)} ${n(r)} 0 ${angle > Math.PI ? 1 : 0} 1 ${n(x)} ${n(y)}`, stroke: color, strokeWidth: width, round: true }]
      : []),
  ];
}
