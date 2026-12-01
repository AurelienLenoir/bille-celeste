/**
 * Procedural level draft (PLAN.md § 4.2), checked by the validator and the bot.
 * Usage: npm run level:gen -- --world 3 --difficulty 0.6 --seed 42 [--style serpentine]
 *   [--twist 0.8 --length 60 --forks 2 …] [--id w3-draft] [--focus ice,tiles] [--out file.json]
 * Every knob of the generator can be set (see `npm run level:gen -- --help`). The generator moves
 * on to the next draft of the series until the bot finishes one; the bot's time sets the par time.
 * Without --out the file goes to src/levels/data/<id>.json.
 */
import { initPhysics } from '../src/engine/physics';
import { parTimeFrom, runBot, type BotResult } from '../src/game/bot';
import {
  generateLevel,
  LAYOUT_STYLES,
  NUMERIC_PARAMS,
  PARAM_RANGES,
  resolveParams,
  type GenerateOptions,
  type LayoutStyle,
} from '../src/levels/generate';
import type { Level } from '../src/levels/schema';
import { validateLevel } from '../src/levels/validate';
import { arg, LEVEL_DIR, writeLevelFile } from './levels';

const usage = () => {
  console.error(
    'Usage : npm run level:gen -- --world 1..4 --difficulty 0..1 --seed N [--style style] [--id id] [--out fichier]',
  );
  console.error(`  styles : auto, ${LAYOUT_STYLES.join(', ')}`);
  console.error(
    `  réglages : ${NUMERIC_PARAMS.map((k) => `--${k} ${PARAM_RANGES[k].min}..${PARAM_RANGES[k].max}`).join(', ')}`,
  );
  process.exit(1);
};

const world = Number(arg('world') ?? 1);
const difficulty = Number(arg('difficulty') ?? 0.3);
const seed = Number(arg('seed') ?? Date.now() % 100000);
const style = (arg('style') ?? 'auto') as LayoutStyle | 'auto';
if (
  process.argv.includes('--help') ||
  !(world >= 1 && world <= 4) ||
  !(difficulty >= 0 && difficulty <= 1) ||
  !Number.isInteger(seed) ||
  !(style === 'auto' || LAYOUT_STYLES.includes(style))
)
  usage();
const params = Object.fromEntries(
  NUMERIC_PARAMS.flatMap((key) => {
    const value = arg(key);
    return value === undefined ? [] : [[key, Number(value)]];
  }),
);
if (Object.values(params).some((v) => !Number.isFinite(v))) usage();

await initPhysics();
const id = arg('id');
const focus = arg('focus')?.split(',').filter(Boolean) ?? [];
const runs = new Map<Level, BotResult>();
const options: GenerateOptions = { world, difficulty, seed, focus, style, params, ...(id ? { id } : {}) };
const level = generateLevel({
  ...options,
  accept: (draft) => {
    const run = runBot(draft);
    runs.set(draft, run);
    return run.won;
  },
});
const warnings = validateLevel(level);
const bot = runs.get(level) ?? runBot(level);
const counts = level.entities.reduce<Record<string, number>>((c, e) => ({ ...c, [e.type]: (c[e.type] ?? 0) + 1 }), {});
console.log(
  `${level.id} (${resolveParams(options).style}) : ${level.pieces.length} pièces, ${counts.crystal ?? 0} cristaux, ${counts.checkpoint ?? 0} checkpoints, parcours de ${Math.round(bot.routeLength)} unités`,
);
warnings.forEach((w) => console.log(`  attention : ${w.message}`));
if (!bot.won) {
  console.log(`✗ Le bot ne termine pas ce brouillon (${bot.falls} chutes). Essaie une autre graine.`);
  process.exit(1);
}
level.parTimeSec = parTimeFrom(bot.time);
const out = arg('out') ?? `${LEVEL_DIR}/${level.id}.json`;
await writeLevelFile(out, level);
console.log(
  `✓ Bot : ${bot.time.toFixed(1)} s, ${bot.falls} chute(s). Temps de référence ${level.parTimeSec} s. Écrit dans ${out}`,
);
