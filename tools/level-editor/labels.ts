import type { LayoutStyle, NumericParam } from '../../src/levels/generate';
import type { Entity, ModifierType, PieceType } from '../../src/levels/schema';

/** French labels of the editor (a development tool, so French only). */
export const PIECE_LABELS: Record<PieceType, string> = {
  platform: 'Plateforme',
  straight: 'Ligne droite',
  curve: 'Virage',
  ramp: 'Rampe',
  halfPipe: 'Demi-tube',
  funnel: 'Entonnoir',
  bridge: 'Pont étroit',
  gap: 'Trou + tremplin',
  wall: 'Mur',
  stairs: 'Escalier',
  movingPlatform: 'Plateforme mobile',
  rotatingPlatform: 'Plateau tournant',
  fallingTile: 'Dalle qui tombe',
  seesaw: 'Bascule',
};

export const ENTITY_LABELS: Record<Entity['type'], string> = {
  crystal: 'Cristal',
  checkpoint: 'Checkpoint',
  hiddenGem: 'Gemme cachée',
  goal: 'Arrivée',
};

export const MODIFIER_LABELS: Record<ModifierType, string> = {
  speedPad: 'Pad de vitesse',
  spring: 'Ressort',
  magnet: 'Aimant',
  shield: 'Bulle-bouclier',
  slowMo: 'Ralenti',
  hourglass: 'Sablier',
  feather: 'Bille plume',
  ice: 'Glace',
  sand: 'Sable / boue',
  wind: 'Vent',
  conveyor: 'Tapis roulant',
  pusher: 'Pousseur',
  sweeper: 'Barre tournante',
  bumper: 'Bumper',
  heavy: 'Bille lourde',
  invert: 'Zone inversée',
  fog: 'Brouillard',
};

export const FIELD_LABELS: Record<string, string> = {
  size: 'Taille (cases)',
  length: 'Longueur (cases)',
  width: 'Largeur',
  rails: 'Rambardes',
  surface: 'Couleur',
  radius: 'Rayon (cases)',
  angle: 'Angle',
  dir: 'Sens',
  drop: 'Dénivelé (pas de 0,5)',
  diameter: 'Diamètre (cases)',
  height: 'Hauteur',
  steps: 'Marches',
  speed: 'Vitesse',
  pause: 'Pause (s)',
  delay: 'Délai (s)',
  rot: 'Rotation (°)',
  forward: 'Élan vers l’avant',
  strength: 'Force',
  gusts: 'Rafales (s, 0 = constant)',
  period: 'Période (s)',
  phase: 'Décalage (0–1)',
  density: 'Densité',
  world: 'Monde',
  theme: 'Thème',
};

export const OPTION_LABELS: Record<string, string> = {
  wide: 'large',
  normal: 'normale',
  narrow: 'étroite',
  rail: 'rail',
  none: 'aucune',
  left: 'gauche',
  right: 'droite',
  both: 'les deux',
  cream: 'crème',
  mint: 'menthe',
  rose: 'rose',
  lav: 'lavande',
  wood: 'bois',
  garden: 'jardin',
  sunset: 'couchant',
  glacier: 'glacier',
  factory: 'usine',
};

/** Course styles of the generator, with what each one does. */
export const STYLE_LABELS: Record<LayoutStyle, { name: string; hint: string }> = {
  mixed: { name: 'Varié', hint: 'Un peu de tout, dosé par la difficulté' },
  serpentine: { name: 'Lacets', hint: 'Grands balayages gauche-droite reliés par des demi-tours' },
  zigzag: { name: 'Zigzag', hint: 'Virages serrés et chicanes toutes les deux ou trois cases' },
  descent: { name: 'Toboggan', hint: 'Une longue descente : pentes, escaliers, demi-tubes' },
  climb: { name: 'Ascension', hint: 'Le parcours monte : rampes à gravir et creux à franchir' },
  islands: { name: 'Archipel', hint: 'Îlots reliés par des ponts, sauts, bacs et embranchements' },
  tightrope: { name: 'Funambule', hint: 'Pistes étroites, ponts et peu de rebords' },
};

/** The generator's knobs. */
export const PARAM_LABELS: Record<NumericParam, { name: string; hint: string }> = {
  length: { name: 'Longueur', hint: 'Longueur du parcours, en cases' },
  twist: { name: 'Virages', hint: 'À 0 de longues lignes, à 1 un virage toutes les deux ou trois cases' },
  tightTurns: { name: 'Virages serrés', hint: 'Part des virages de petit rayon' },
  verticality: { name: 'Dénivelé', hint: 'Pentes, escaliers, creux et montées, et leur hauteur' },
  narrowness: { name: 'Étroitesse', hint: 'Pistes étroites, rails et ponts plutôt que larges couloirs' },
  rails: { name: 'Rebords', hint: 'Part de la piste protégée par des rebords' },
  jumps: { name: 'Sauts et îlots', hint: 'Trous à franchir et îlots reliés par des ponts' },
  movers: { name: 'Pièces mobiles', hint: 'Bacs, dalles qui tombent, bascules, plateaux tournants (selon le monde)' },
  forks: { name: 'Embranchements', hint: 'Raccourci risqué à côté d’un chemin sûr mais plus lent' },
  crystals: { name: 'Cristaux', hint: 'Nombre de cristaux à ramasser' },
  bonuses: { name: 'Bonus', hint: 'Nombre de bonus' },
  maluses: { name: 'Malus', hint: 'Nombre de malus (à partir du monde 2)' },
  checkpoints: { name: 'Checkpoints', hint: 'Plateformes de repos avec checkpoint' },
};
