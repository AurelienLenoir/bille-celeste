import { buildPiece } from '../../game/pieces';
import type { FootCell } from '../../game/pieces/kit';
import { CELL, forwardOf, rightOf, STEP, type Rot } from '../grid';
import { loadLevel } from '../loader';
import { LEVEL_VERSION, type LevelInput } from '../schema';

export type PieceInput = LevelInput['pieces'][number];
export type ModifierInput = NonNullable<LevelInput['modifiers']>[number];
export type Cell = [number, number, number];
/** Where the next piece starts: its entry cell, facing `rot` (never 180: the course never comes back towards the camera). */
export type Turtle = { cell: Cell; rot: Rot };
export type Segment = {
  pieces: PieceInput[];
  next: Turtle;
  crystals?: Cell[];
  checkpoint?: Cell;
  /** Course length added, in cells. */
  cells: number;
  /** Extra cells to keep free (the empty lane of a moving platform, a pusher's housing). */
  lane?: FootCell[];
  modifiers?: ModifierInput[];
  /** Half the width of the checkpoint's platform, in cells, past the centre cell (1 for a 3 × 3 one). */
  halfWidth?: number;
  /** Cells to go straight on after it before any turn: the ball comes out fast. */
  settle?: number;
};

/** `n` cells forward of `cell` along `rot`, and `side` cells to its right. */
export const step = (cell: Cell, rot: number, n: number, side = 0): Cell => {
  const [fx, fz] = forwardOf(rot);
  const [rx, rz] = rightOf(rot);
  return [cell[0] + fx * n + rx * side, cell[1], cell[2] + fz * n + rz * side];
};

/** Fills a piece's defaults through the schema, using a throwaway level around it. */
const loadPiece = (piece: PieceInput) =>
  loadLevel({
    id: 'piece',
    version: LEVEL_VERSION,
    name: { fr: 'x', en: 'x' },
    world: 1,
    parTimeSec: 1,
    spawn: { cell: [0, 0, 0] },
    pieces: [piece],
    entities: [
      { type: 'crystal', cell: [0, 0, 0] },
      { type: 'goal', cell: [0, 0, 0] },
    ],
    decor: {},
  }).pieces[0] as ReturnType<typeof loadLevel>['pieces'][number];

/** Turtle state after a linear piece, read from its exit port (always its last port). */
export const exitOf = (piece: PieceInput): Turtle => {
  const ports = buildPiece(loadPiece(piece)).nav.ports;
  const exit = ports[ports.length - 1];
  if (!exit) throw new Error(`${piece.type} has no exit`);
  const [x, z] = exit.key.split(',').map(Number) as [number, number];
  const [dx, dz] = exit.dir;
  const rot = (dx === 1 ? 90 : dx === -1 ? 270 : dz === 1 ? 180 : 0) as Rot;
  return { cell: [Math.round((x + dx) / CELL), Math.round(exit.y / STEP), Math.round((z + dz) / CELL)], rot };
};

export const footprintOf = (piece: PieceInput): FootCell[] => buildPiece(loadPiece(piece)).footprint;

/** Smallest zone (centre cell and size) covering some cells. */
export const zoneOver = (cells: Cell[]): { cell: Cell; size: [number, number] } => {
  const is = cells.map((c) => c[0]);
  const ks = cells.map((c) => c[2]);
  const [i0, i1, k0, k1] = [Math.min(...is), Math.max(...is), Math.min(...ks), Math.max(...ks)];
  const size: [number, number] = [i1 - i0 + 1, k1 - k0 + 1];
  return { cell: [i0 + Math.floor((size[0] - 1) / 2), cells[0]?.[1] ?? 0, k0 + Math.floor((size[1] - 1) / 2)], size };
};

export type Rest = { piece: PieceInput; centre: Cell; next: Turtle };

/** A square rest platform entered from `t`, and where the course leaves it (straight ahead). */
export const platformAt = (t: Turtle, surface: 'mint' | 'rose' | 'lav', size = 3): Rest => {
  const reach = (size - 1) / 2;
  const centre = step(t.cell, t.rot, reach);
  return {
    piece: { type: 'platform', cell: centre, size: [size, size], surface },
    centre,
    next: { cell: step(centre, t.rot, reach + 1), rot: t.rot },
  };
};

export const pick = <T>(rnd: () => number, items: readonly T[]): T => items[Math.floor(rnd() * items.length)] as T;
export const between = (rnd: () => number, min: number, max: number): number =>
  min + Math.floor(rnd() * (max - min + 1));
