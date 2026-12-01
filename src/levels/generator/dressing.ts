import type { FootCell } from '../../game/pieces/kit';
import { STEP, type Rot } from '../grid';
import type { ModifierType } from '../schema';
import {
  exitOf,
  pick,
  step,
  zoneOver,
  type Cell,
  type ModifierInput,
  type PieceInput,
  type Segment,
  type Turtle,
} from './geometry';
import type { CourseParams } from './params';

/** Bonuses and maluses the generator uses, by the world that introduces them (PLAN.md § 3.3). */
export const GENERATED_MODIFIERS: Record<number, { bonus: ModifierType[]; malus: ModifierType[] }> = {
  1: { bonus: ['hourglass', 'shield'], malus: [] },
  2: { bonus: ['speedPad', 'spring'], malus: ['sand'] },
  3: { bonus: ['slowMo', 'feather'], malus: ['ice', 'wind'] },
  4: { bonus: ['magnet'], malus: ['conveyor', 'pusher', 'invert', 'heavy', 'fog'] },
};

/** Everything introduced up to `world`. */
const modifiersUpTo = (world: number, kind: 'bonus' | 'malus'): ModifierType[] =>
  [1, 2, 3, 4].filter((w) => w <= world).flatMap((w) => GENERATED_MODIFIERS[w]?.[kind] ?? []);

type Straight = PieceInput & { type: 'straight' };

export type Dresser = {
  /** Maybe drops one bonus or malus on a straight (and adapts the straight to it). */
  dress: (t: Turtle, piece: Straight, segment: Segment) => Segment;
  /** Takes a bonus for a fork's risky lane, if any is left. */
  reward: (cell: Cell) => ModifierInput | undefined;
};

/**
 * Bonuses and maluses: dropped on straights until the level's counts are used up. Featured types
 * (`focus`) win three times out of four.
 */
export const createDresser = (
  rnd: () => number,
  world: number,
  difficulty: number,
  params: CourseParams,
  focus: ReadonlySet<string>,
): Dresser => {
  const bonuses = modifiersUpTo(world, 'bonus');
  const maluses = modifiersUpTo(world, 'malus');
  const featured = (list: ModifierType[]) => list.filter((type) => focus.has(type));
  const pickType = (list: ModifierType[]): ModifierType => {
    const star = featured(list);
    return pick(rnd, star.length && rnd() < 0.75 ? star : list);
  };
  let malusLeft = maluses.length ? params.maluses + featured(maluses).length : 0;
  let bonusLeft = bonuses.length ? params.bonuses + featured(bonuses).length : 0;

  const malus = (t: Turtle, piece: Straight, segment: Segment, cells: Cell[]): Segment | undefined => {
    const type = pickType(maluses);
    const middle = cells[Math.floor(cells.length / 2)] ?? t.cell;
    const side = ((t.rot + (rnd() < 0.5 ? 90 : 270)) % 360) as Rot;
    const zone = zoneOver(cells);
    const add = (m: ModifierInput, change: Partial<Straight> = {}, lane?: FootCell[]): Segment => {
      Object.assign(piece, change);
      malusLeft--;
      return { ...segment, next: exitOf(piece), modifiers: [m], ...(lane ? { lane } : {}) };
    };
    if (type === 'ice' || type === 'sand' || type === 'invert' || type === 'fog')
      return add({ type, ...zone }, { width: piece.width === 'rail' ? 'narrow' : piece.width });
    if (type === 'wind')
      return add(
        { type, ...zone, rot: side, strength: 2 + difficulty * 3, gusts: difficulty > 0.5 ? 3 : 0 },
        { rails: 'both', width: 'wide' },
      );
    if (type === 'conveyor')
      return add(
        { type, ...zone, rot: rnd() < 0.5 ? t.rot : side, speed: 2.5 + difficulty * 2 },
        { rails: 'both', width: 'wide' },
      );
    if (type === 'pusher' && cells.length >= 3) {
      const [hx, hy, hz] = step(middle, side, -1);
      return add(
        { type, cell: middle, rot: side, period: 3.5 - difficulty * 0.7 },
        { rails: 'none', width: 'normal' },
        [{ i: hx, k: hz, yMin: hy * STEP, yMax: hy * STEP + 1 }],
      );
    }
    if (type === 'heavy') return add({ type, cell: cells.at(-1) ?? middle });
    return undefined;
  };

  const bonus = (t: Turtle, segment: Segment, cells: Cell[]): Segment | undefined => {
    const type = pickType(bonuses);
    const first = cells[0] ?? t.cell;
    if (type === 'spring' && cells.length < 4) return undefined;
    bonusLeft--;
    if (type === 'speedPad') return { ...segment, modifiers: [{ type, cell: first, rot: t.rot, speed: 8 }], settle: 4 };
    // The ball flies over its own cell and the next one: the crystal goes at the far end.
    if (type === 'spring')
      return {
        ...segment,
        crystals: [cells.at(-1) ?? first],
        modifiers: [{ type, cell: first, height: 1.5 }],
        settle: 2,
      };
    return { ...segment, modifiers: [{ type, cell: first } as ModifierInput] };
  };

  const dress = (t: Turtle, piece: Straight, segment: Segment): Segment => {
    const length = piece.length ?? 1;
    const cells: Cell[] = Array.from({ length }, (_, n) => step(t.cell, t.rot, n));
    const malusChance = Math.min(0.9, 0.35 + malusLeft * 0.08 + featured(maluses).length * 0.3);
    if (malusLeft > 0 && length >= 2 && rnd() < malusChance) {
      const dressed = malus(t, piece, segment, cells);
      if (dressed) return dressed;
    }
    const bonusChance = Math.min(0.7, 0.2 + bonusLeft * 0.1 + featured(bonuses).length * 0.1);
    if (bonusLeft > 0 && rnd() < bonusChance) return bonus(t, segment, cells) ?? segment;
    return segment;
  };

  const reward = (cell: Cell): ModifierInput | undefined => {
    const choices = bonuses.filter((type) => type === 'hourglass' || type === 'slowMo' || type === 'magnet');
    if (bonusLeft <= 0 || !choices.length) return undefined;
    bonusLeft--;
    return { type: pick(rnd, choices), cell } as ModifierInput;
  };

  return { dress, reward };
};
