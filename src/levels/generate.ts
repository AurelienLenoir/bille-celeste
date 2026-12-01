import { createRandom } from '../engine/math';
import type { FootCell } from '../game/pieces/kit';
import { loadLevel } from './loader';
import { createDresser } from './generator/dressing';
import {
  between,
  footprintOf,
  platformAt,
  step,
  type Cell,
  type ModifierInput,
  type PieceInput,
  type Segment,
} from './generator/geometry';
import { autoStyle, courseParams, type CourseParams, type LayoutStyle } from './generator/params';
import { createSegments, SEGMENTS, type Builder, type SegmentName } from './generator/segments';
import { type Rot } from './grid';
import { LEVEL_VERSION, type Entity, type Level } from './schema';
import { hasErrors, validateLevel } from './validate';

export { GENERATED_MODIFIERS } from './generator/dressing';
export { courseParams, LAYOUT_STYLES, NUMERIC_PARAMS, PARAM_RANGES } from './generator/params';
export type { CourseParams, LayoutStyle, NumericParam } from './generator/params';
export { SEGMENTS } from './generator/segments';
export type { SegmentName } from './generator/segments';

export type GenerateOptions = {
  world: number;
  difficulty: number;
  seed: number;
  id?: string;
  /**
   * Mechanics to feature (segments, `turn`, `fork` or bonus / malus types): they take a good share of
   * the course, which is how a world introduces what is new in it (PLAN.md § 3.3).
   */
  focus?: readonly string[];
  /** Overall shape of the course; `auto` (the default) lets the seed pick one. */
  style?: LayoutStyle | 'auto';
  /** Knobs set by hand, on top of what the difficulty and the style give. */
  params?: Partial<Omit<CourseParams, 'style'>>;
  /**
   * Extra check on a valid draft (the bot, for instance): when it says no, the generator tries
   * again from the next seed of the same series, and gives the first valid draft if none passes.
   */
  accept?: (level: Level) => boolean;
};

const MAX_ATTEMPTS = 40;
const TRIES_PER_SEGMENT = 12;
/** Valid drafts shown to `accept` at most, before settling for the first one. */
const MAX_CHECKS = 8;
/** Moving pieces a course may hold (each one is drawn apart from the merged course, twice). */
const MAX_MOVERS = 8;
const MOVERS = new Set<PieceInput['type']>(['movingPlatform', 'fallingTile', 'seesaw', 'rotatingPlatform']);
const isMover = (piece: PieceInput) => MOVERS.has(piece.type);

/** Every knob the generator will use for these options. */
export const resolveParams = ({
  world,
  difficulty,
  seed,
  style = 'auto',
  params = {},
}: GenerateOptions): CourseParams =>
  courseParams(world, difficulty, style === 'auto' ? autoStyle(world, seed) : style, params);

/**
 * Procedural level draft (PLAN.md § 4.2). The course is a walk on the grid made of legs: each leg
 * goes one way for a few cells (fewer the more `twist`), then the course turns, makes a half turn
 * or an S-bend. Legs are dressed with pieces chosen from the world's mechanics and the knobs
 * (slopes, climbs, bridges, islands, jumps, moving pieces), with forks, crystals along the way
 * (never off the course), checkpoints spaced out, the hidden gem on a short side branch, and the
 * goal at the end. The style (serpentine, zigzag, descent…) shapes all of this.
 * The result always passes the validator; it is a draft to retouch in the editor.
 */
export const generateLevel = (options: GenerateOptions): Level => {
  const params = resolveParams(options);
  const { world, seed, id, focus = [] } = options;
  const difficulty = Math.min(1, Math.max(0, options.difficulty));
  let fallback: Level | undefined;
  let checks = 0;
  for (let attempt = 0; attempt < MAX_ATTEMPTS && checks < MAX_CHECKS; attempt++) {
    const level = tryGenerate({
      world,
      difficulty,
      params,
      seed: seed + attempt * 7919,
      id: id ?? `gen-w${world}-${seed}`,
      focus: new Set(focus),
    });
    if (!level || hasErrors(validateLevel(level))) continue;
    if (!options.accept) return level;
    checks++;
    if (options.accept(level)) return level;
    fallback ??= level;
  }
  if (fallback) return fallback;
  // Some knobs leave no room on the grid: the plainest style always fits.
  if (params.style !== 'mixed') return generateLevel({ ...options, style: 'mixed' });
  throw new Error(`Impossible de générer un niveau valide (monde ${world}, graine ${seed})`);
};

type Attempt = {
  world: number;
  difficulty: number;
  params: CourseParams;
  seed: number;
  id: string;
  focus: ReadonlySet<string>;
};

/** How much each forward segment is laid, for a world and its knobs (0: never). */
const segmentWeights = (world: number, p: CourseParams): Record<SegmentName, number> => {
  const style = (name: LayoutStyle, factor: number) => (p.style === name ? factor : 1);
  const v = p.verticality;
  return {
    straight: 3,
    slope: (0.3 + v * 2) * style('descent', 2) * style('climb', 0.2),
    climb: v * 1.2 * style('climb', 3.5) * style('descent', 0),
    dip: v * 0.8 * style('descent', 1.5) * style('climb', 1.5),
    steps: (0.2 + v * 0.8) * style('climb', 0.2),
    pipe: 0.7 * style('descent', 2),
    funnel: 0.5,
    bridge: (0.2 + p.narrowness * 1.8) * style('tightrope', 2),
    isles: (0.2 + p.jumps * 0.8) * style('islands', 3) * style('tightrope', 1.5),
    jump: p.jumps * 2.5 * style('islands', 1.5),
    ferry: world >= 2 ? p.movers * 2 * style('islands', 1.5) : 0,
    tiles: world >= 3 ? p.movers * 1.8 : 0,
    plank: world >= 4 ? p.movers * 1.2 : 0,
    turntable: world >= 4 ? p.movers * 1.2 * style('islands', 1.5) : 0,
  };
};

/** Cells a leg runs before the next turn: long lines when `twist` is low, a turn every few cells when high. */
const legLength = (rnd: () => number, p: CourseParams, rot: Rot, lateral: number, spread: number): number => {
  if (p.style === 'zigzag') return rot === 0 ? between(rnd, 1, 2) : between(rnd, 3, 6);
  const room = rot === 90 ? spread - lateral : rot === 270 ? spread + lateral : Infinity;
  if (p.style === 'serpentine')
    return rot === 0 ? between(rnd, 0, 1) : Math.max(5, Math.min(between(rnd, 7, 12), room));
  const longest = Math.round(16 - p.twist * 12);
  return Math.max(2, Math.min(between(rnd, Math.max(2, Math.round(longest * 0.45)), longest), room + 2));
};

const tryGenerate = ({ world, difficulty, params, seed, id, focus }: Attempt): Level | undefined => {
  const rnd = createRandom(seed);
  /** Height bands taken in each cell, with the index of the segment that took them. */
  const occupied = new Map<string, [number, number, number][]>();
  let segmentIndex = 0;
  /** The segment the course comes out of: the only one the next segment may touch. */
  let courseIndex = 0;
  const bandsAt = (i: number, k: number) => occupied.get(`${i},${k}`) ?? [];
  const besideOlder = (i: number, k: number) =>
    [
      [i + 1, k],
      [i - 1, k],
      [i, k + 1],
      [i, k - 1],
    ].some(([ni = i, nk = k]) => bandsAt(ni, nk).some(([, , index]) => index !== courseIndex));
  /**
   * A cell is free when nothing else is within 3 units above or below it, and when no other part of
   * the course runs right beside it: the ball could roll or drop from one to the other and skip a
   * stretch (platforms are open on every side).
   */
  const free = (cells: FootCell[]) =>
    cells.every(
      ({ i, k, yMin, yMax }) => bandsAt(i, k).every(([a, b]) => yMin - b >= 3 || a - yMax >= 3) && !besideOlder(i, k),
    );
  const pieces: PieceInput[] = [];
  const modifiers: ModifierInput[] = [];
  const entities: Entity[] = [];
  const crystalSpots: Cell[] = [];

  /** Takes the cells of a new segment; a side branch does not move the course on. */
  const claim = (cells: FootCell[], branch = false) => {
    cells.forEach(({ i, k, yMin, yMax }) => {
      const key = `${i},${k}`;
      occupied.set(key, [...(occupied.get(key) ?? []), [yMin, yMax, segmentIndex]]);
    });
    if (!branch) courseIndex = segmentIndex;
    segmentIndex++;
  };
  const fits = (list: PieceInput[], extra: FootCell[] = []) => {
    const cells = [...list.flatMap(footprintOf), ...extra];
    return free(cells) ? cells : undefined;
  };

  const dresser = createDresser(rnd, world, difficulty, params, focus);
  const { builders, turn, uturn, chicane, fork } = createSegments({ rnd, params, difficulty, dresser });

  const weights = segmentWeights(world, params);
  const menu: [Builder, number][] = SEGMENTS.flatMap((name): [Builder, number][] => {
    const weight = weights[name] || (focus.has(name) ? 1 : 0);
    return weight ? [[builders[name], weight]] : [];
  });
  const total = menu.reduce((s, [, w]) => s + w, 0);
  const featured = SEGMENTS.filter((name) => focus.has(name)).map((name) => builders[name]);
  /** Featured segments get a share of their own, so they stand out however many others there are. */
  const choose = (): Builder => {
    if (featured.length && rnd() < 0.3) return featured[Math.floor(rnd() * featured.length)] ?? builders.straight;
    let r = rnd() * total;
    for (const [builder, weight] of menu) {
      r -= weight;
      if (r <= 0) return builder;
    }
    return builders.straight;
  };

  // Start platform.
  const first = platformAt({ cell: [0, 0, 1], rot: 0 }, 'mint');
  pieces.push(first.piece);
  claim(footprintOf(first.piece));
  let turtle = first.next;
  const target = Math.round(params.length);
  /** How far sideways the course may wander from the start, in cells. */
  const spread = Math.round(5 + target / 9);
  let length = 0;
  // Long courses need a rest: the validator asks for a checkpoint past a certain length.
  const restCount = Math.max(params.checkpoints, target > 30 ? 1 : 0);
  const checkpointsAt = Array.from({ length: restCount }, (_, n) => ((n + 1) / (restCount + 1)) * target);
  /** Course length, in cells, under which two checkpoints are too close to be worth it. */
  const checkpointGap = Math.max(12, (target / (restCount + 1)) * 0.75);
  const forkCount = params.forks + (focus.has('fork') ? 1 : 0);
  const forksAt = Array.from({ length: forkCount }, (_, n) => ((n + 0.6) / (forkCount + 0.4)) * target);
  let lastCheckpointAt = 0;
  let gemPlaced = false;
  let lastSide: 'left' | 'right' = rnd() < 0.5 ? 'left' : 'right';

  const addSegment = (segment: Segment) => {
    const cells = fits(segment.pieces, segment.lane);
    if (!cells) return false;
    claim(cells);
    pieces.push(...segment.pieces);
    modifiers.push(...(segment.modifiers ?? []));
    crystalSpots.push(...(segment.crystals ?? []));
    if (segment.checkpoint && length + segment.cells - lastCheckpointAt >= checkpointGap) {
      entities.push({ type: 'checkpoint', cell: segment.checkpoint });
      lastCheckpointAt = length + segment.cells;
    }
    turtle = segment.next;
    length += segment.cells;
    if (segment.checkpoint) hideGem(segment.checkpoint, segment.halfWidth ?? 1);
    return true;
  };

  /**
   * The first rest platform with room on one side gets a short dead-end branch with the hidden gem
   * at its end. There are no other side branches: every crystal is on the course itself.
   */
  const hideGem = (centre: Cell, halfWidth: number) => {
    if (gemPlaced) return;
    const heading = turtle.rot;
    for (const side of rnd() < 0.5 ? [-1, 1] : [1, -1]) {
      const spur: PieceInput = {
        type: 'straight',
        cell: step(centre, heading, 0, side * (halfWidth + 1)),
        rot: ((heading + (side > 0 ? 90 : 270)) % 360) as Rot,
        length: 2,
        width: 'normal',
      };
      const cells = fits([spur]);
      if (!cells) continue;
      claim(cells, true);
      pieces.push(spur);
      entities.push({ type: 'hiddenGem', cell: step(centre, heading, 0, side * (halfWidth + 2)) });
      gemPlaced = true;
      return;
    }
  };

  const restStop = () => {
    // A jump, a ferry or a fork just gave a checkpoint: a second rest right after it would be useless.
    if (length - lastCheckpointAt < checkpointGap) return;
    const rest = platformAt(turtle, 'lav');
    addSegment({ pieces: [rest.piece], next: rest.next, checkpoint: rest.centre, cells: 3 });
  };

  /** Which way to turn when heading straight on: back towards the middle when far out, else by style. */
  const sideFromForward = (): 'left' | 'right' => {
    const x = turtle.cell[0];
    if (x > spread * 0.5) return 'left';
    if (x < -spread * 0.5) return 'right';
    if (params.style === 'zigzag') return lastSide === 'left' ? 'right' : 'left';
    return rnd() < 0.5 ? 'left' : 'right';
  };

  /** The ways to change direction from here, best first. None of them ever faces the camera. */
  const turnOptions = (): Segment[] => {
    const t = turtle;
    if (t.rot === 0) {
      const dir = sideFromForward();
      const other = dir === 'left' ? 'right' : 'left';
      const sBend = params.style === 'zigzag' ? 0.5 : params.twist * 0.25;
      const sharp = turn(t, dir);
      const bend = chicane(t, dir);
      return rnd() < sBend || focus.has('chicane') ? [bend, sharp, turn(t, other)] : [sharp, bend, turn(t, other)];
    }
    // Sideways: back to straight on, or a half turn to sweep the other way.
    const back: 'left' | 'right' = t.rot === 90 ? 'left' : 'right';
    const half = params.style === 'serpentine' ? 0.85 : params.style === 'zigzag' ? 0.15 : 0.15 + params.twist * 0.3;
    const wantsHalf = rnd() < half || focus.has('uturn');
    const sBend = chicane(t, back === 'left' ? 'right' : 'left');
    return wantsHalf ? [uturn(t, back), turn(t, back), sBend] : [turn(t, back), uturn(t, back), sBend];
  };

  const placeTurn = (): boolean => {
    const heading = turtle.rot;
    for (const option of turnOptions()) {
      if (!addSegment(option)) continue;
      if (heading === 0) lastSide = turtle.rot === 90 ? 'right' : turtle.rot === 270 ? 'left' : lastSide;
      return true;
    }
    return false;
  };

  let moverCount = 0;
  let legLeft = legLength(rnd, params, turtle.rot, turtle.cell[0], spread);
  /** Course length where the last rest or fork ended: two of them never come back to back. */
  let lastStopAt = -Infinity;
  const stopDue = (at: number[]) => at.length && length >= (at[0] ?? Infinity) && length - lastStopAt >= 5;
  while (length < target) {
    if (legLeft <= 0) {
      const turned = placeTurn();
      legLeft = turned ? legLength(rnd, params, turtle.rot, turtle.cell[0], spread) : 3;
      if (turned) continue;
    }
    if (stopDue(checkpointsAt) || stopDue(forksAt)) {
      const before = length;
      if (stopDue(checkpointsAt)) {
        checkpointsAt.shift();
        restStop();
      } else {
        forksAt.shift();
        addSegment(fork(turtle, world >= 2 && rnd() < 0.6));
      }
      if (length > before) lastStopAt = length;
      legLeft -= length - before;
      continue;
    }
    let placed = false;
    for (let i = 0; i < TRIES_PER_SEGMENT && !placed; i++) {
      const segment = choose()(turtle, legLeft);
      // Each moving piece costs several draw calls: past a few, the budget would not hold.
      if (segment && moverCount + segment.pieces.filter(isMover).length > MAX_MOVERS) continue;
      // A long piece would run far past the next turn: twisty courses mostly skip it.
      const strict = params.style === 'serpentine' && turtle.rot === 0;
      if (!segment || (segment.cells > Math.max(legLeft, 3) + 2 && (strict || rnd() < params.twist))) continue;
      if (addSegment(segment)) {
        placed = true;
        moverCount += segment.pieces.filter(isMover).length;
        legLeft = Math.max(legLeft - segment.cells, segment.settle ?? 0);
      }
    }
    if (!placed && !placeTurn()) return undefined;
  }

  const finish = platformAt(turtle, 'lav');
  const endWall: PieceInput = {
    type: 'wall',
    cell: step(finish.centre, turtle.rot, 1, -1),
    rot: turtle.rot,
    length: 3,
  };
  if (!addSegment({ pieces: [finish.piece, endWall], next: finish.next, cells: 3 })) return undefined;
  entities.push({ type: 'goal', cell: finish.centre });

  const wanted = Math.round(params.crystals);
  const spacing = Math.max(1, Math.floor(crystalSpots.length / wanted));
  crystalSpots
    .filter((_, i) => i % spacing === 0)
    .slice(0, wanted)
    .forEach((cell) => entities.push({ type: 'crystal', cell }));
  if (!entities.some((e) => e.type === 'crystal')) entities.push({ type: 'crystal', cell: finish.centre });

  return loadLevel({
    id,
    version: LEVEL_VERSION,
    name: { fr: `Brouillon ${id}`, en: `Draft ${id}` },
    world,
    parTimeSec: Math.round(20 + length * 0.9),
    spawn: { cell: [0, 0, 0] },
    pieces,
    entities: [...entities.filter((e) => e.type !== 'goal'), ...entities.filter((e) => e.type === 'goal')],
    modifiers,
    decor: {
      theme: (['garden', 'sunset', 'glacier', 'factory'] as const)[world - 1] ?? 'garden',
      seed: seed % 2_000_000_000 || 1,
    },
  });
};
