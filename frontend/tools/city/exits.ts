// The expressway's own signs, white on green as the order on road signs has them for motorways: a ramp's name and how far
// it is, at the ramp its name and the way, before a junction where each way leads. The names are the ramps' own, the
// places those the way leads to (OpenStreetMap: `name`, `destination`). `bearings.ts` puts them at the edge of the deck.
import type { CityIndex } from '../../src/game/city/format';
import { lengthTo, on, type Band } from './express';

type Sign = CityIndex['guides'][number];
/**
 * What stands on the boards: a whole cell of the picture, or two low boards in one (the upper, the lower): name | what
 * (出口, or nothing: the way straight on) | how far, or the arrow
 */
export const FAST_SIGNS: Sign[] = [
  { left: '中央環状線', ahead: '都心環状線', fast: [] },
  { left: '神田橋', right: '霞が関', fast: [] },
  { fast: ['新宿|出口|300m', '新宿|出口|↖'] },
  { fast: ['外苑|出口|500m', '外苑|出口|↖'] },
  { fast: ['代々木|出口|500m', '代々木|出口|↖'] },
  { fast: ['新宿|出口|↗', '高井戸・中央道||↑'] },
  { fast: ['早稲田|出口|500m', '早稲田|出口|↖'] },
  { fast: ['飯田橋|出口|500m', '飯田橋|出口|↖'] },
  { fast: ['池袋||↑', '竹橋・都心環状線||↑'] },
];
/** where each stands: the place on the main line where the ramp leaves (x, z), the way driven there, so many metres before it, which sign, 0 the whole board, 1 the upper, 2 the lower */
const STANDS: { at: [number, number]; way: [number, number]; back: number; sign: number; half: 0 | 1 | 2 }[] = [
  { at: [-2217, 2131], way: [0.8, -0.6], back: 230, sign: 0, half: 0 },
  { at: [-1929, 1908], way: [0.8, -0.6], back: 300, sign: 2, half: 1 },
  { at: [-1929, 1908], way: [0.8, -0.6], back: 60, sign: 2, half: 2 },
  { at: [352, 2137], way: [1, 0.2], back: 500, sign: 3, half: 1 },
  { at: [352, 2137], way: [1, 0.2], back: 60, sign: 3, half: 2 },
  { at: [2517, 2358], way: [0.9, 0.4], back: 110, sign: 1, half: 0 },
  { at: [1088, 2261], way: [-1, 0], back: 500, sign: 3, half: 1 },
  { at: [1088, 2261], way: [-1, 0], back: 60, sign: 3, half: 2 },
  { at: [-1196, 2166], way: [-0.8, 0.6], back: 500, sign: 4, half: 1 },
  { at: [-1196, 2166], way: [-0.8, 0.6], back: 60, sign: 4, half: 2 },
  { at: [-1558, 2099], way: [-0.5, -0.9], back: 300, sign: 2, half: 1 },
  { at: [-1558, 2099], way: [-0.5, -0.9], back: 60, sign: 5, half: 1 },
  { at: [-2233, 2155], way: [-0.8, 0.6], back: 160, sign: 5, half: 2 },
  { at: [2020, -1130], way: [-0.9, -0.5], back: 500, sign: 6, half: 1 },
  { at: [2020, -1130], way: [-0.9, -0.5], back: 60, sign: 6, half: 2 },
  { at: [2020, -1130], way: [-0.9, -0.5], back: -140, sign: 8, half: 1 },
  { at: [3044, -746], way: [0.2, 1], back: 500, sign: 7, half: 1 },
  { at: [3044, -746], way: [0.2, 1], back: 60, sign: 7, half: 2 },
  { at: [3044, -746], way: [0.2, 1], back: 260, sign: 8, half: 2 },
];

/** Finds a place for each at the left edge: `edge` = the edge of a way `S` m along it on that side, if a post can stand there */
export function signposts(bands: readonly Band[], edge: (b: Band, S: number, side: 1 | -1) => { x: number; z: number; y: number } | null, put: (sign: number, half: number, at: { x: number; z: number; y: number }, dx: number, dz: number) => void): string[] {
  const missing: string[] = [];
  for (const { at, way, back, sign, half } of STANDS) {
    let best = 12, from: { b: Band; S: number } | null = null;
    for (const b of bands) if (!b.e.link) for (let S = 0; S <= lengthTo(b); S += 2) {
      const p = on(b, S), d = Math.hypot(p.x - at[0], p.z - at[1]);
      if (d < best && p.dx * way[0] + p.dz * way[1] > 0.7) (best = d), (from = { b, S });
    }
    const row = from && bands.filter((b) => b.row === from!.b.row), S0 = from ? from.b.s0 + from.S - back : 0;
    let done = false;
    // (a tunnel, a deck over it, another ramp's mouth: a little earlier, or a little later)
    for (const d of row ? [0, -8, 8, -16, 16, -26, 26, -38, 38, -52, 52, -70] : []) {
      const b = row!.find((q) => q.s0 <= S0 + d && q.s0 + lengthTo(q) >= S0 + d), e = b && b.e.level >= 0 ? edge(b, S0 + d - b.s0, -1) : null;
      if (!b || !e || (back > 0 && back + d < 20)) continue;
      const p = on(b, S0 + d - b.s0);
      put(sign, half, e, p.dx, p.dz), (done = true);
      break;
    }
    if (!done) missing.push(`${FAST_SIGNS[sign].fast?.[half - 1] ?? FAST_SIGNS[sign].left} (${at})`);
  }
  return missing;
}
