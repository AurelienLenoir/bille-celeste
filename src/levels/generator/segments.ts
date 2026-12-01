import type { FootCell } from '../../game/pieces/kit';
import { centreRadius } from '../../game/pieces/curve';
import { forwardOf, STEP } from '../grid';
import type { Rails, Width } from '../schema';
import type { Dresser } from './dressing';
import {
  between,
  exitOf,
  platformAt,
  step,
  zoneOver,
  type Cell,
  type ModifierInput,
  type PieceInput,
  type Segment,
  type Turtle,
} from './geometry';
import type { CourseParams } from './params';

/** Course segments the generator can lay going forward, by name (`focus` can feature them). */
export const SEGMENTS = [
  'straight',
  'slope',
  'climb',
  'dip',
  'steps',
  'pipe',
  'funnel',
  'bridge',
  'isles',
  'jump',
  'ferry',
  'tiles',
  'plank',
  'turntable',
] as const;
export type SegmentName = (typeof SEGMENTS)[number];

/** Ways to change direction (`turn` in `focus` features all of them). */
export type TurnName = 'turn' | 'uturn' | 'chicane';

/** Free cells around a moving platform's path, so nothing gets in its way. */
const HEADROOM = 2;
/** Steepest climb the generator lays, in steps per cell (about 12°: the bot and players get up it). */
const CLIMB_PER_CELL = 0.85;

export type SegmentKit = {
  rnd: () => number;
  params: CourseParams;
  difficulty: number;
  dresser: Dresser;
};

/** `room` is how many cells the current leg has left: a builder may use it to stop at the next turn. */
export type Builder = (t: Turtle, room: number) => Segment | undefined;

export const createSegments = ({ rnd, params, difficulty, dresser }: SegmentKit) => {
  const widthFor = (): Width => {
    const r = rnd() * 0.6 + params.narrowness * 0.8;
    return r < 0.35 ? 'wide' : r < 0.85 ? 'normal' : r < 1.15 ? 'narrow' : 'rail';
  };
  const railsFor = (): Rails => (rnd() < params.rails ? 'both' : 'none');
  const notRail = (w: Width): Width => (w === 'rail' ? 'narrow' : w);

  const straight: Builder = (t, room) => {
    const length = between(rnd, 2, Math.max(2, Math.min(5, room)));
    const piece: PieceInput & { type: 'straight' } = {
      type: 'straight',
      cell: t.cell,
      rot: t.rot,
      length,
      width: widthFor(),
      rails: railsFor(),
    };
    const segment: Segment = {
      pieces: [piece],
      next: exitOf(piece),
      crystals: [step(t.cell, t.rot, Math.floor(length / 2))],
      cells: length,
    };
    return dresser.dress(t, piece, segment);
  };

  const ramp = (t: Turtle, length: number, drop: number): PieceInput => ({
    type: 'ramp',
    cell: t.cell,
    rot: t.rot,
    length,
    drop,
    width: notRail(widthFor()),
    rails: railsFor(),
  });

  const slope: Builder = (t) => {
    const length = between(rnd, 2, 4);
    const piece = ramp(t, length, between(rnd, 2, Math.round(length * (1 + params.verticality))));
    return { pieces: [piece], next: exitOf(piece), cells: length, settle: 2 };
  };

  const climb: Builder = (t) => {
    const length = between(rnd, 2, 4);
    const piece = ramp(t, length, -between(rnd, 1, Math.floor(length * CLIMB_PER_CELL)));
    return { pieces: [piece], next: exitOf(piece), cells: length };
  };

  /** Down then up again: the ball's speed carries it out of the hollow. */
  const dip: Builder = (t) => {
    const length = between(rnd, 2, 3);
    const depth = between(rnd, 2, Math.max(2, Math.round(length * CLIMB_PER_CELL)));
    const down = ramp(t, length, depth);
    const bottom = exitOf(down);
    const up = ramp(bottom, length, -depth);
    return { pieces: [down, up], next: exitOf(up), cells: length * 2 };
  };

  const steps: Builder = (t) => {
    const piece: PieceInput = { type: 'stairs', cell: t.cell, rot: t.rot, steps: between(rnd, 2, 3) };
    return { pieces: [piece], next: exitOf(piece), cells: 3 };
  };

  const bridgeWidth = () => (params.narrowness > 0.85 && rnd() < 0.6 ? 'rail' : 'narrow');

  const bridge: Builder = (t) => {
    const length = between(rnd, 2, 4);
    const piece: PieceInput = { type: 'bridge', cell: t.cell, rot: t.rot, length, width: bridgeWidth() };
    return {
      pieces: [piece],
      next: exitOf(piece),
      crystals: [step(t.cell, t.rot, Math.floor(length / 2))],
      cells: length,
    };
  };

  /** One or two small islands linked by narrow bridges, a crystal on each. */
  const isles: Builder = (t) => {
    const pieces: PieceInput[] = [];
    const crystals: Cell[] = [];
    let at = t;
    let cells = 0;
    for (let n = between(rnd, 1, 2); n > 0; n--) {
      const length = between(rnd, 1, 3);
      const link: PieceInput = { type: 'bridge', cell: at.cell, rot: at.rot, length, width: bridgeWidth() };
      const isle = platformAt(exitOf(link), n % 2 ? 'rose' : 'mint');
      pieces.push(link, isle.piece);
      crystals.push(isle.centre);
      at = isle.next;
      cells += length + 3;
    }
    return { pieces, next: at, crystals, cells };
  };

  const pipe: Builder = (t) => {
    const length = between(rnd, 3, 5);
    const piece: PieceInput = { type: 'halfPipe', cell: t.cell, rot: t.rot, length };
    return { pieces: [piece], next: exitOf(piece), crystals: [step(t.cell, t.rot, 1)], cells: length, settle: 2 };
  };

  const jump: Builder = (t) => {
    const runUp: PieceInput = { type: 'straight', cell: t.cell, rot: t.rot, length: 4, width: 'normal', rails: 'both' };
    const after = exitOf(runUp);
    const kicker: PieceInput = {
      type: 'gap',
      cell: after.cell,
      rot: t.rot,
      length: params.jumps > 0.6 && rnd() < difficulty + 0.2 ? 2 : 1,
    };
    const land = platformAt(exitOf(kicker), 'rose');
    return {
      pieces: [runUp, kicker, land.piece],
      next: land.next,
      crystals: [step(t.cell, t.rot, 2)],
      checkpoint: land.centre,
      cells: 10,
      settle: 3,
    };
  };

  const funnel: Builder = (t) => {
    const rest = platformAt(t, 'mint');
    const mouth: PieceInput = { type: 'funnel', cell: rest.next.cell, rot: t.rot, diameter: 3 };
    return { pieces: [rest.piece, mouth], next: exitOf(mouth), crystals: [rest.centre], cells: 5 };
  };

  const ferry: Builder = (t) => {
    const dock = platformAt(t, 'rose');
    const span = between(rnd, 3, 4);
    const [fx] = forwardOf(t.rot);
    // Platform 3 wide × 4 long, docked against the dock's front edge, crossing `span` empty cells.
    const start = step(dock.centre, t.rot, 1.5 + 1);
    const end = step(start, t.rot, span);
    const far = platformAt({ cell: step(end, t.rot, 1.5), rot: t.rot }, 'mint');
    const travel: PieceInput = {
      type: 'movingPlatform',
      path: [start, end],
      size: fx !== 0 ? [2, 1.5] : [1.5, 2],
      speed: 1.6 + difficulty * 1.6,
      pause: 1.2 - difficulty * 0.5,
    };
    const lane: FootCell[] = [];
    for (let n = 0; n <= span + 1; n++) {
      const [i, j, k] = step(dock.centre, t.rot, 2 + n);
      lane.push({ i, k, yMin: j * STEP, yMax: j * STEP + HEADROOM });
    }
    return {
      pieces: [dock.piece, travel, far.piece],
      next: far.next,
      crystals: [dock.centre],
      checkpoint: far.centre,
      cells: 8 + span,
      lane,
    };
  };

  const tiles: Builder = (t) => {
    const count = between(rnd, 2, 3);
    const list: PieceInput[] = Array.from({ length: count }, (_, n) => ({
      type: 'fallingTile',
      cell: step(t.cell, t.rot, n),
      delay: 0.9 - difficulty * 0.4,
    }));
    return { pieces: list, next: { cell: step(t.cell, t.rot, count), rot: t.rot }, cells: count, settle: 2 };
  };

  const plank: Builder = (t) => {
    const piece: PieceInput = { type: 'seesaw', cell: t.cell, rot: t.rot, length: 3 };
    return { pieces: [piece], next: exitOf(piece), crystals: [step(t.cell, t.rot, 1)], cells: 3 };
  };

  const turntable: Builder = (t) => {
    const centre = step(t.cell, t.rot, 1);
    const piece: PieceInput = {
      type: 'rotatingPlatform',
      cell: centre,
      diameter: 3,
      speed: (rnd() > 0.5 ? 1 : -1) * (15 + difficulty * 25),
    };
    return { pieces: [piece], next: { cell: step(centre, t.rot, 2), rot: t.rot }, crystals: [centre], cells: 3 };
  };

  const builders: Record<SegmentName, Builder> = {
    straight,
    slope,
    climb,
    dip,
    steps,
    pipe,
    funnel,
    bridge,
    isles,
    jump,
    ferry,
    tiles,
    plank,
    turntable,
  };

  // ——— Turns ———

  /** Radius of a quarter turn: tight turns (radius 1) get more common with `tightTurns`. */
  const radiusFor = () => 1 + Math.floor(rnd() * 3 * (1 - params.tightTurns * 0.7));
  const curve = (t: Turtle, dir: 'left' | 'right', radius: number, angle: 90 | 180): PieceInput => ({
    type: 'curve',
    cell: t.cell,
    rot: t.rot,
    radius,
    angle,
    dir,
    width: params.narrowness < 0.4 ? 'wide' : 'normal',
    rails: radius > 1 ? railsFor() : 'none',
  });

  const turn = (t: Turtle, dir: 'left' | 'right'): Segment => {
    const radius = radiusFor();
    const piece = curve(t, dir, radius, 90);
    return { pieces: [piece], next: exitOf(piece), cells: Math.ceil(centreRadius(radius)) };
  };

  /** Half turn, only from a sideways heading, so it never faces the camera. */
  const uturn = (t: Turtle, dir: 'left' | 'right'): Segment => {
    const radius = Math.max(2, radiusFor());
    const piece = curve(t, dir, radius, 180);
    return { pieces: [piece], next: exitOf(piece), cells: Math.ceil(centreRadius(radius) * 2) };
  };

  /** S-bend: a quarter turn one way, a short straight, then a quarter turn back. */
  const chicane = (t: Turtle, dir: 'left' | 'right'): Segment => {
    const first = curve(t, dir, 1, 90);
    const middle = exitOf(first);
    const length = between(rnd, 1, 2);
    const link: PieceInput = { type: 'straight', cell: middle.cell, rot: middle.rot, length, width: 'normal' };
    const back = curve(exitOf(link), dir === 'left' ? 'right' : 'left', 1, 90);
    return { pieces: [first, link, back], next: exitOf(back), crystals: [middle.cell], cells: 2 + length };
  };

  /**
   * A fork: a wide platform splits into two parallel lanes that meet again on another. One is a
   * bare bridge with a bonus on it (the shortcut), the other a guarded lane, slowed down by sand
   * when the world has it (the safe road).
   */
  const fork = (t: Turtle, slowed: boolean): Segment => {
    const length = between(rnd, 3, 5);
    const splitCentre = step(t.cell, t.rot, 1);
    const joinCentre = step(splitCentre, t.rot, 3 + length);
    const wide = (cell: Cell): PieceInput => ({ type: 'platform', cell, size: [5, 3], rot: t.rot, surface: 'mint' });
    const riskySide = rnd() < 0.5 ? -2 : 2;
    const riskyStart = step(splitCentre, t.rot, 2, riskySide);
    const safeStart = step(splitCentre, t.rot, 2, -riskySide);
    const risky: PieceInput = { type: 'bridge', cell: riskyStart, rot: t.rot, length, width: 'narrow' };
    const safe: PieceInput = { type: 'straight', cell: safeStart, rot: t.rot, length, width: 'normal', rails: 'both' };
    const prize = dresser.reward(step(riskyStart, t.rot, 1));
    const sandCells = Array.from({ length: length - 1 }, (_, n) => step(safeStart, t.rot, n + 1));
    const modifiers: ModifierInput[] = [
      ...(prize ? [prize] : []),
      ...(slowed ? [{ type: 'sand', ...zoneOver(sandCells) } as ModifierInput] : []),
    ];
    return {
      pieces: [wide(splitCentre), risky, safe, wide(joinCentre)],
      next: { cell: step(joinCentre, t.rot, 2), rot: t.rot },
      crystals: [joinCentre],
      checkpoint: joinCentre,
      halfWidth: 2,
      cells: 6 + length,
      modifiers,
    };
  };

  return { builders, turn, uturn, chicane, fork };
};

export type Segments = ReturnType<typeof createSegments>;
