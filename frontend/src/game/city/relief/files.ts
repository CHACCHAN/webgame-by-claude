// The parts' shapes and pictures as the graphics card reads them. All parts lie in one table of corners in pieces of
// `PIECE` triangles; a part at a level of detail is a run of pieces. Out of `public/models/city/`: `relief.bin`,
// `relief.webp`, `relief-n.webp`, `stains.webp` (`tools/blender/city/relief.py`, `tools/city/relief-pictures.cjs`).
import { asset } from '../../../files';
import { PARTS } from './parts';

/** triangles in a piece; whole numbers of 32 bits a corner; levels of detail */
export const PIECE = 16, CORNER = 4, LEVELS = 3;
/** flags of a corner (`relief_kit.py`) */
export const FLAG = { cut: 0, tint: 1, lit: 2, both: 3, sway: 4, glass: 5 } as const;
/** steps a metre of a corner's place */
export const UNIT = 4000;

export interface ReliefShapes {
  /** CORNER numbers for every corner of every piece */
  table: Uint32Array;
  pieces: number;
  /** by part: the first piece and how many, level after level */
  runs: number[][];
  /** by part: the middle of its box, half its diagonal (m) */
  hull: number[][];
  /** by part: m to where it is not drawn any more */
  far: number[];
  /** triangles by part and level (for tests and a look at the costs) */
  size: number[][];
}

interface Head {
  stamp: string;
  parts: { name: string; far: number; levels: [number, number][]; low: number[]; high: number[] }[];
}

/** the model file → the table, in whole pieces (a piece that is not full ends in triangles without a size) */
export function unpackShapes(file: ArrayBuffer): ReliefShapes {
  const head = new DataView(file).getUint32(0, true), { parts } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, head))) as Head;
  if (parts.length !== PARTS.length || parts.some((p, i) => p.name !== PARTS[i])) throw new Error('relief.bin has other parts than the game');
  const from = new Uint32Array(file.slice(4 + head)), runs: number[][] = [], count = (n: number) => Math.ceil(n / PIECE);
  const pieces = parts.reduce((s, p) => s + p.levels.reduce((q, [, n]) => q + count(n), 0), 0), table = new Uint32Array(pieces * PIECE * 3 * CORNER);
  let at = 0;
  for (const p of parts) {
    const run: number[] = [];
    for (const [first, n] of p.levels) {
      const k = count(n), to = at * PIECE * 3 * CORNER, start = first * 3 * CORNER, length = n * 3 * CORNER;
      table.set(from.subarray(start, start + length), to);
      for (let i = length; i < k * PIECE * 3 * CORNER; i += CORNER) table.copyWithin(to + i, to + length - CORNER, to + length);
      run.push(at, k), (at += k);
    }
    runs.push(run);
  }
  return {
    table, pieces, runs, far: parts.map((p) => p.far), size: parts.map((p) => p.levels.map(([, n]) => n)),
    hull: parts.map(({ low, high }) => [0, 1, 2].map((i) => (low[i] + high[i]) / 2).concat(Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) / 2)),
  };
}

export interface ReliefFiles {
  shapes: ReliefShapes;
  /** colour; how much of the thing's own colour goes over it, or where something is at all */
  colour: ImageBitmap;
  /** normal, roughness, metal (upper half) and how open to the sky */
  surface: ImageBitmap;
  /** stains: what is left of the wall's colour, how much of the stain there is */
  stains: ImageBitmap;
}
const HOME = '/models/city/';
let files: Promise<ReliefFiles | null> | null = null;
/** Once for the page's life; null when something did not arrive: the houses keep the plain parts of old then. */
export function loadRelief(): Promise<ReliefFiles | null> {
  const get = async (name: string) => {
    const res = await fetch(asset(HOME + name));
    if (!res.ok || res.headers.get('content-type')?.includes('text/html')) throw new Error(`${HOME}${name}: ${res.status}`);
    return res;
  };
  const picture = async (name: string) => createImageBitmap(await (await get(name)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  return (files ??= Promise.all([get('relief.bin').then((r) => r.arrayBuffer()).then(unpackShapes), picture('relief.webp'), picture('relief-n.webp'), picture('stains.webp')])
    .then(([shapes, colour, surface, stains]) => ({ shapes, colour, surface, stains }))
    .catch((err) => {
      console.warn("the houses' parts are not there", err);
      files = null;
      return null;
    }));
}
