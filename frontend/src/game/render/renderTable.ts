import { Vector4 } from 'three';
import { int, renderGroup, uniformArray } from 'three/tsl';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * One uniform buffer for all the small tables that every object's shader reads alike: lamps, boxes that throw shade, towns,
 * kinds of wall. three.js binds each `uniformArray` as a buffer of its own, and a fragment shader may have twelve of them on any
 * machine (`maxUniformBuffersPerShaderStage`; no card offers more): with a thirteenth the thing is not drawn at all, and only a line
 * on the console says so. The town's walls had eleven before the light, the claddings and the mirrors of 12-25 came.
 *
 * `renderTable(rows)` is what `uniformArray(rows, 'vec4').setGroup(renderGroup)` was: the caller keeps his `Vector4`s and writes into
 * them, they are sent before each picture, `element(i)` reads one. For tables made once for the page (at the top of a module):
 * a place in the buffer is never given back. One that is made anew with a world takes a `name`: it gets the place it had before.
 * When the buffer is full another one is begun (the walls' claddings of 12-26 filled the first): two in a shader, not one per table.
 * What holds hundreds of rows, or a new number of them with each world, goes into a texture.
 */
export const ROWS = 1024; // (16 kB, what WebGL 2 promises a block)
const nothing = new Vector4(0, 0, 0, 0);
interface Book {
  rows: Vector4[];
  all: N;
  used: number;
}
const books: Book[] = [];
const tables = new WeakSet<object>();
/** is this node one of those arrays? (`tableBuffer.ts`: each has one buffer on the card) */
export const isRenderTable = (node: object) => tables.has(node);
/** where the tables with a name lie, and how many rows each has room for */
const named = new Map<string, { book: Book; first: number; room: number }>();

function room(n: number): Book {
  const open = books.find((b) => b.used + n <= ROWS);
  if (open) return open;
  const rows: Vector4[] = Array.from({ length: ROWS }, () => nothing);
  const book = { rows, all: (uniformArray(rows, 'vec4') as N).setName(books.length ? `renderTable${books.length + 1}` : 'renderTable').setGroup(renderGroup), used: 0 };
  books.push(book);
  tables.add(book.all);
  return book;
}

export function renderTable(mine: readonly Vector4[], name?: string): { element(i: N): N; array: readonly Vector4[] } {
  if (mine.length > ROWS) {
    console.warn(`renderTable: ${mine.length} rows belong into a texture; they get a buffer of their own`);
    return (uniformArray(mine as Vector4[], 'vec4') as N).setGroup(renderGroup); // (it has its rows as `array` too)
  }
  let place = name === undefined ? undefined : named.get(name);
  if (!place || place.room < mine.length) {
    const book = room(mine.length);
    place = { book, first: book.used, room: mine.length };
    book.used += mine.length;
    if (name !== undefined) named.set(name, place);
  }
  const { book, first } = place;
  mine.forEach((row, i) => (book.rows[first + i] = row));
  return { array: mine, element: (i: N): N => book.all.element(typeof i === 'number' ? int(first + i) : int(i).add(first)) };
}
