import { RouteLine } from './route';
import { wrap } from './StreetNet';

/** a corner of a route that has to be told before one is there */
export interface Turn {
  /** metres along the route */
  s: number;
  x: number;
  z: number;
  /** how far the way turns (rad, + = left, as headings run) */
  angle: number;
  kind: 'slight' | 'turn' | 'sharp' | 'back';
}

/** the way over so many metres before a place and after it is what turns there */
const REACH = 14;
/** less than this (rad) is a bend: the street leads round it by itself */
const LEAST = 0.5;

/**
 * The corners of a route, from its line alone: everybody in a battle has only that. Two corners closer together than a
 * wide junction (turning right over both carriageways of a street) are one.
 */
export function turnsOf(line: RouteLine): Turn[] {
  // (the heading carried on over the whole line: over a gap in a median one turns twice, half a circle in one go, and
  // that has a side only when it is added up)
  const step = 2, heads: number[] = [line.sample(0).heading];
  for (let s = step; s < line.length + step; s += step) heads.push(heads[heads.length - 1] + wrap(line.sample(s).heading - heads[heads.length - 1]));
  const head = (s: number) => heads[Math.max(0, Math.min(heads.length - 1, Math.round(s / step)))];
  const turn = (s: number) => head(s + REACH) - head(s - REACH);
  const out: (Turn & { to: number })[] = [];
  // (a corner is seen from `REACH` before it to `REACH` after it, all the way as sharp: its place is the middle of that)
  let from = -1, to = 0, most = 0;
  const close = () => {
    if (from < 0) return;
    const s = (from + to) / 2, p = line.sample(s), last = out[out.length - 1];
    if (last && from - last.to < 26) {
      last.angle += most;
      last.to = to;
      const sum = Math.abs(last.angle);
      if (sum < LEAST) out.pop();
      else last.kind = kindOf(sum);
    } else out.push({ s, x: p.x, z: p.z, angle: most, kind: kindOf(Math.abs(most)), to });
    from = -1;
    most = 0;
  };
  for (let s = 6; s < line.length - 6; s += 4) {
    const a = turn(s), size = Math.abs(a);
    if (size < LEAST) close();
    else {
      if (from >= 0 && a > 0 !== most > 0) close();
      if (size > Math.abs(most) + 0.03) (from = to = s), (most = a);
      else if (size > Math.abs(most) - 0.03) to = s;
    }
  }
  close();
  return out.map(({ to: _, ...t }) => t);
}

export const kindOf = (a: number): Turn['kind'] => (a < 0.85 ? 'slight' : a < 2 ? 'turn' : a < 2.7 ? 'sharp' : 'back');

/** The next corner after `s` metres (null: none before the end). */
export const nextTurn = <T extends Turn>(turns: readonly T[], s: number): T | null => turns.find((t) => t.s > s + 4) ?? null;
