/**
 * Regenerates the generated campaign levels (w1-03 to w4-05) from their recipes: difficulty,
 * course style and featured mechanics. For each level, drafts of the series are tried until one is
 * valid, finished by the bot without a fall, features every focused mechanic and hides a gem.
 * The level keeps its id and its name; the par time comes from the bot.
 * Usage: npm run level:campaign [-- --only w2-03]
 */
import { readFileSync } from 'node:fs';
import { initPhysics } from '../src/engine/physics';
import { parTimeFrom, runBot } from '../src/game/bot';
import { generateLevel, type LayoutStyle } from '../src/levels/generate';
import type { Level } from '../src/levels/schema';
import { arg, LEVEL_DIR, writeLevelFile } from './levels';

type Recipe = { id: string; difficulty: number; style: LayoutStyle; focus: string[]; seed: number };

/** Each world goes from gentle to hard, and no two levels in a row share a course style. */
const RECIPES: Recipe[] = [
  { id: 'w1-03', difficulty: 0.28, style: 'descent', focus: [], seed: 103 },
  { id: 'w1-04', difficulty: 0.38, style: 'islands', focus: [], seed: 104 },
  { id: 'w1-05', difficulty: 0.5, style: 'serpentine', focus: [], seed: 105 },
  { id: 'w2-01', difficulty: 0.4, style: 'mixed', focus: ['ferry'], seed: 201 },
  { id: 'w2-02', difficulty: 0.5, style: 'islands', focus: ['jump'], seed: 202 },
  { id: 'w2-03', difficulty: 0.58, style: 'descent', focus: ['speedPad', 'spring'], seed: 203 },
  { id: 'w2-04', difficulty: 0.66, style: 'serpentine', focus: ['sand'], seed: 204 },
  { id: 'w2-05', difficulty: 0.75, style: 'climb', focus: ['jump', 'ferry'], seed: 205 },
  { id: 'w3-01', difficulty: 0.55, style: 'mixed', focus: ['ice'], seed: 301 },
  { id: 'w3-02', difficulty: 0.62, style: 'tightrope', focus: ['wind'], seed: 302 },
  { id: 'w3-03', difficulty: 0.7, style: 'zigzag', focus: ['tiles'], seed: 303 },
  { id: 'w3-04', difficulty: 0.78, style: 'islands', focus: ['jump', 'tiles'], seed: 304 },
  { id: 'w3-05', difficulty: 0.86, style: 'descent', focus: ['ice', 'wind', 'tiles'], seed: 305 },
  { id: 'w4-01', difficulty: 0.65, style: 'serpentine', focus: ['conveyor'], seed: 401 },
  { id: 'w4-02', difficulty: 0.74, style: 'zigzag', focus: ['pusher'], seed: 402 },
  { id: 'w4-03', difficulty: 0.82, style: 'islands', focus: ['magnet', 'plank'], seed: 403 },
  { id: 'w4-04', difficulty: 0.9, style: 'climb', focus: ['invert', 'turntable'], seed: 404 },
  { id: 'w4-05', difficulty: 1, style: 'tightrope', focus: ['conveyor', 'pusher'], seed: 405 },
];

/** Piece type that shows a featured segment is in the level. */
const SEGMENT_PIECES: Record<string, string> = {
  jump: 'gap',
  ferry: 'movingPlatform',
  tiles: 'fallingTile',
  plank: 'seesaw',
  turntable: 'rotatingPlatform',
};

const features = (level: Level, focus: string[]) =>
  focus.every((name) => {
    const piece = SEGMENT_PIECES[name];
    return piece ? level.pieces.some((p) => p.type === piece) : level.modifiers.some((m) => m.type === name);
  });

const TRIES = 60;

await initPhysics();
const only = arg('only');
for (const recipe of RECIPES.filter((r) => !only || r.id === only)) {
  const file = `${LEVEL_DIR}/${recipe.id}.json`;
  const { name } = JSON.parse(readFileSync(file, 'utf8')) as Pick<Level, 'name'>;
  let kept: { level: Level; time: number } | undefined;
  for (let n = 0; n < TRIES && !kept; n++) {
    const accepted = new Map<Level, number>();
    const level = generateLevel({
      world: Number(recipe.id[1]),
      difficulty: recipe.difficulty,
      seed: recipe.seed * 1000 + n,
      id: recipe.id,
      style: recipe.style,
      focus: recipe.focus,
      accept: (draft) => {
        if (!features(draft, recipe.focus) || !draft.entities.some((e) => e.type === 'hiddenGem')) return false;
        const run = runBot(draft);
        if (run.won && run.falls === 0) accepted.set(draft, run.time);
        return accepted.has(draft);
      },
    });
    const time = accepted.get(level);
    if (time !== undefined) kept = { level, time };
  }
  if (!kept) {
    console.log(`✗ ${recipe.id} : aucun brouillon retenu`);
    process.exitCode = 1;
    continue;
  }
  const level: Level = { ...kept.level, name, parTimeSec: parTimeFrom(kept.time) };
  await writeLevelFile(file, level);
  console.log(
    `✓ ${recipe.id} ${name.fr} (${recipe.style}) : ${level.pieces.length} pièces, bot ${kept.time.toFixed(1)} s, référence ${level.parTimeSec} s`,
  );
}
