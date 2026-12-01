import { createRandom } from '../../engine/math';

/**
 * Overall shape of a generated course. Each style gives the level its own personality on top of
 * the difficulty: where it goes, how it turns, what it is built from.
 */
export const LAYOUT_STYLES = ['mixed', 'serpentine', 'zigzag', 'descent', 'climb', 'islands', 'tightrope'] as const;
export type LayoutStyle = (typeof LAYOUT_STYLES)[number];

/** Every knob of the generator. Ratios go from 0 (none) to 1 (as much as possible). */
export type CourseParams = {
  style: LayoutStyle;
  /** Course length, in cells. */
  length: number;
  /** How often the course turns: 0 gives long lines, 1 a turn every few cells. */
  twist: number;
  /** Share of tight turns (small radius) over wide ones. */
  tightTurns: number;
  /** Slopes, stairs, dips and climbs, and how big the drops are. */
  verticality: number;
  /** Narrow tracks, rails and bridges over wide lanes. */
  narrowness: number;
  /** Share of the track with guard rails. */
  rails: number;
  /** Jumps over gaps and island hops. */
  jumps: number;
  /** Moving pieces of the worlds reached so far (ferries, falling tiles, see-saws, turntables). */
  movers: number;
  /** Forks where a risky shortcut and a safe lane run side by side. */
  forks: number;
  crystals: number;
  bonuses: number;
  maluses: number;
  /** Rest platforms with a checkpoint, spread along the course. */
  checkpoints: number;
};

export type NumericParam = Exclude<keyof CourseParams, 'style'>;

/** Bounds and step of each numeric knob (the editor's sliders and the CLI use them). */
export const PARAM_RANGES: Record<NumericParam, { min: number; max: number; step: number }> = {
  length: { min: 20, max: 140, step: 5 },
  twist: { min: 0, max: 1, step: 0.05 },
  tightTurns: { min: 0, max: 1, step: 0.05 },
  verticality: { min: 0, max: 1, step: 0.05 },
  narrowness: { min: 0, max: 1, step: 0.05 },
  rails: { min: 0, max: 1, step: 0.05 },
  jumps: { min: 0, max: 1, step: 0.05 },
  movers: { min: 0, max: 1, step: 0.05 },
  forks: { min: 0, max: 3, step: 1 },
  crystals: { min: 1, max: 12, step: 1 },
  bonuses: { min: 0, max: 6, step: 1 },
  maluses: { min: 0, max: 10, step: 1 },
  checkpoints: { min: 0, max: 4, step: 1 },
};

export const NUMERIC_PARAMS = Object.keys(PARAM_RANGES) as NumericParam[];

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const clampParam = (key: NumericParam, value: number): number => {
  const { min, max, step } = PARAM_RANGES[key];
  const v = clamp(value, min, max);
  return step >= 1 ? Math.round(v) : Math.round(v * 100) / 100;
};

/** The course a difficulty asks for, before any style: everything grows with it. */
const baseParams = (world: number, d: number): Omit<CourseParams, 'style'> => ({
  length: 30 + d * 35 + world * 4,
  twist: 0.45 + d * 0.35,
  tightTurns: d,
  verticality: 0.3 + d * 0.35,
  narrowness: d,
  rails: 0.75 - d * 0.65,
  jumps: world >= 2 ? 0.3 + d * 0.35 : d > 0.5 ? 0.2 : 0,
  movers: world >= 2 ? 0.35 + d * 0.35 : 0,
  forks: d < 0.25 ? 0 : d < 0.7 ? 1 : 2,
  crystals: 4 + d * 4,
  bonuses: 2,
  maluses: world >= 2 ? 2 + d * 4 + (world - 2) : 0,
  checkpoints: 3,
});

type Tweak = (p: Omit<CourseParams, 'style'>) => Partial<Omit<CourseParams, 'style'>>;

/** What each style changes to the difficulty's course. */
const STYLE_TWEAKS: Record<LayoutStyle, Tweak> = {
  mixed: () => ({}),
  serpentine: (p) => ({ twist: Math.max(p.twist, 0.6), length: p.length * 1.1 }),
  zigzag: (p) => ({ twist: 1, tightTurns: Math.min(1, p.tightTurns + 0.3), jumps: p.jumps * 0.5 }),
  descent: (p) => ({ verticality: 1, twist: p.twist * 0.8, rails: Math.min(1, p.rails + 0.15) }),
  climb: (p) => ({ verticality: Math.max(p.verticality, 0.8), length: p.length * 0.9 }),
  islands: (p) => ({
    jumps: Math.min(1, p.jumps + 0.45),
    movers: Math.min(1, p.movers + 0.3),
    forks: p.forks + 1,
    twist: Math.max(p.twist, 0.65),
  }),
  tightrope: (p) => ({
    narrowness: Math.min(1, p.narrowness + 0.35),
    rails: p.rails * 0.4,
    verticality: p.verticality * 0.7,
  }),
};

/** Styles a level picks from when none is asked for, by world (the first world stays gentle). */
const AUTO_STYLES: Record<number, LayoutStyle[]> = {
  1: ['mixed', 'serpentine', 'zigzag', 'descent', 'climb', 'islands'],
  2: ['mixed', 'serpentine', 'zigzag', 'descent', 'climb', 'islands', 'tightrope'],
};

/** The style a seed gives when the level does not ask for one. */
export const autoStyle = (world: number, seed: number): LayoutStyle => {
  const rnd = createRandom((seed % 2_147_483_000) + 7);
  rnd();
  const styles = AUTO_STYLES[world] ?? AUTO_STYLES[2] ?? ['mixed'];
  return styles[Math.floor(rnd() * styles.length)] ?? 'mixed';
};

/**
 * Every knob for a world, a difficulty and a style, with the caller's own values on top (each
 * clamped to its range).
 */
export const courseParams = (
  world: number,
  difficulty: number,
  style: LayoutStyle,
  overrides: Partial<CourseParams> = {},
): CourseParams => {
  const d = clamp(difficulty, 0, 1);
  const base = baseParams(world, d);
  const styled = { ...base, ...STYLE_TWEAKS[style](base) };
  const merged: CourseParams = { ...styled, ...overrides, style: overrides.style ?? style };
  for (const key of NUMERIC_PARAMS) merged[key] = clampParam(key, merged[key]);
  return merged;
};
