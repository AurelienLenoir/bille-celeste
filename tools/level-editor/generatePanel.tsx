import { useMemo, useState } from 'preact/hooks';
import { parTimeFrom, runBot, type BotResult } from '../../src/game/bot';
import {
  generateLevel,
  LAYOUT_STYLES,
  NUMERIC_PARAMS,
  PARAM_RANGES,
  resolveParams,
  type GenerateOptions,
  type LayoutStyle,
  type NumericParam,
} from '../../src/levels/generate';
import type { Level } from '../../src/levels/schema';
import { PARAM_LABELS, STYLE_LABELS } from './labels';

const randomSeed = () => 1 + Math.floor(Math.random() * 999_999);

type Options = {
  world: number;
  difficulty: number;
  seed: number;
  style: LayoutStyle | 'auto';
  /** Knobs moved by hand; the others follow the difficulty and the style. */
  params: Partial<Record<NumericParam, number>>;
};

const percent = (n: number) => `${Math.round(n * 100)} %`;
const shown = (key: NumericParam, value: number) => (PARAM_RANGES[key].max <= 1 ? percent(value) : String(value));

/**
 * Runs the procedural generator (same as `npm run level:gen`) and opens its level. The bot plays
 * each draft: the generator moves on to the next draft of the series until one is finished, and
 * the bot's time sets the par time.
 */
export const GeneratePanel = ({
  notify,
  close,
  open,
}: {
  notify: (message: string) => void;
  close: () => void;
  open: (level: Level) => void;
}) => {
  const [options, setOptions] = useState<Options>({
    world: 1,
    difficulty: 0.3,
    seed: randomSeed(),
    style: 'auto',
    params: {},
  });
  const [busy, setBusy] = useState(false);
  const [fine, setFine] = useState(false);
  const change = (patch: Partial<Options>) => setOptions({ ...options, ...patch });
  const request: GenerateOptions = { ...options, params: options.params };
  const effective = useMemo(() => resolveParams(request), [options]);
  const autoName = STYLE_LABELS[resolveParams({ ...request, style: 'auto' }).style].name;

  const generate = () => {
    setBusy(true);
    // Lets the button show its busy state before the generator and the bot take the main thread.
    setTimeout(() => {
      try {
        const runs = new Map<Level, BotResult>();
        const level = generateLevel({
          ...request,
          accept: (draft) => {
            const run = runBot(draft);
            runs.set(draft, run);
            return run.won;
          },
        });
        const run = runs.get(level) ?? runBot(level);
        if (run.won) level.parTimeSec = parTimeFrom(run.time);
        open(level);
        const style = STYLE_LABELS[effective.style].name;
        notify(
          run.won
            ? `${level.id} (${style}) : ${level.pieces.length} pièces, bot en ${run.time.toFixed(1)} s, temps de référence ${level.parTimeSec} s`
            : `${level.id} (${style}) généré, mais le bot ne le termine pas : essaie une autre graine`,
        );
        close();
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error));
      } finally {
        setBusy(false);
      }
    }, 30);
  };

  return (
    <div class="gen" role="group" aria-label="Générer un niveau">
      <label>
        Monde
        <select value={options.world} onChange={(e) => change({ world: Number(e.currentTarget.value) })}>
          {[1, 2, 3, 4].map((w) => (
            <option value={w}>{w}</option>
          ))}
        </select>
      </label>
      <label>
        Difficulté <b>{percent(options.difficulty)}</b>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={options.difficulty}
          onInput={(e) => change({ difficulty: Number(e.currentTarget.value) })}
        />
      </label>
      <label title={options.style === 'auto' ? 'La graine choisit le style' : STYLE_LABELS[options.style].hint}>
        Style
        <select value={options.style} onChange={(e) => change({ style: e.currentTarget.value as Options['style'] })}>
          <option value="auto">Au hasard ({autoName})</option>
          {LAYOUT_STYLES.map((style) => (
            <option value={style} title={STYLE_LABELS[style].hint}>
              {STYLE_LABELS[style].name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Graine
        <input
          type="number"
          min={1}
          value={options.seed}
          onChange={(e) => change({ seed: Math.max(1, Math.round(Number(e.currentTarget.value)) || 1) })}
        />
      </label>
      <button aria-label="Graine au hasard" title="Graine au hasard" onClick={() => change({ seed: randomSeed() })}>
        🎲
      </button>
      <button class={fine ? 'on' : ''} aria-expanded={fine} onClick={() => setFine(!fine)}>
        Réglages fins
      </button>
      <button class="primary" disabled={busy} onClick={generate}>
        {busy ? 'Génération…' : 'Générer'}
      </button>
      {fine && (
        <div class="gen-params" role="group" aria-label="Réglages fins">
          {NUMERIC_PARAMS.map((key) => {
            const { min, max, step } = PARAM_RANGES[key];
            const manual = options.params[key] !== undefined;
            return (
              <label class={manual ? 'manual' : ''} title={PARAM_LABELS[key].hint}>
                <span>
                  {PARAM_LABELS[key].name} <b>{shown(key, effective[key])}</b>
                </span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={effective[key]}
                  onInput={(e) => change({ params: { ...options.params, [key]: Number(e.currentTarget.value) } })}
                />
              </label>
            );
          })}
          <button disabled={!Object.keys(options.params).length} onClick={() => change({ params: {} })}>
            Revenir aux valeurs de la difficulté
          </button>
        </div>
      )}
    </div>
  );
};
