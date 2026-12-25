// Streets narrower than their lanes. The map tells how many lanes a street has, the survey where its kerbs stand: beside
// an island, where a pavement stands out, in the old high streets there is less room than the lanes need. Painted and
// driven all the same they lie in each other, and there the traffic's cars drive through each other. Here a street gets
// as many lanes as lie side by side on its road (`strands.ts`), and one too narrow for two cars to pass each other is
// driven one way (`roads.ts`): in the traffic's eyes only, no sign says so and the lines are those of the survey.
import type { Street } from '../../src/game/city/format';

/** m: what a lane needs at least, and the road on which two cars pass each other */
const LANE = 2.3;
export const PASS = 4.7;
/** m a place too narrow is long at least, on a slip road too, and the share of the street it takes up */
const LONG = 7, SHORT = 3, SHARE = 1 / 7;

/** How many lanes lie side by side on a cross-section with road on these stretches of it (m). */
export const abreast = (roads: number[]) => roads.reduce((n, w) => n + Math.floor((w + 0.3) / LANE), 0);

/** Is something (`bad` at places that stand for `step` m each) so for longer than a moment? */
export function lasts(bad: (i: number) => boolean, step: ArrayLike<number>, length: number, link: boolean) {
  let m = 0;
  for (let i = 0; i < step.length; i++) if (bad(i)) m += step[i];
  return m >= (link ? SHORT : LONG) && m >= length * SHARE;
}

/** As many of a street's lanes as there is room for: `fits` lie side by side at the places. */
export function room(n: number, fits: ArrayLike<number>, step: ArrayLike<number>, length: number, link = false) {
  while (n > 1 && lasts((i) => fits[i] < n, step, length, link)) n--;
  return n;
}
/** … and which: the direction with more of them gives up the first; no two are left = no line between them. */
export function fewer(nf: number, nb: number, n: number): [number, number] {
  if (!nf || !nb) return nf ? [Math.min(nf, n), 0] : [0, Math.min(nb, n)];
  if (n < 2) return [0, 0];
  while (nf + nb > n) nf >= nb ? nf-- : nb--;
  return [nf, nb];
}

/** The way the map has for a street that changes its direction by the hour: from noon to midnight (1 = along its line, 0 = it says nothing). */
export function noon(tags: Record<string, string>): 1 | -1 | 0 {
  const says = (k: string, v: string) => (tags[k] ?? '').split(';').some((s) => new RegExp(`^\\s*${v}\\s*@\\s*\\(12:00`).test(s));
  if (says('oneway:conditional', 'yes') || says('oneway:forward:conditional', 'yes')) return 1;
  return says('oneway:conditional', '-1') || says('oneway:backward:conditional', 'yes') ? -1 : 0;
}

/** A street of the pack driven one way only, along its line or (`way` −1) against it: then the line is turned round, for a one-way street runs along its line. `length` in dm. */
export function oneWay(s: Street, way: 1 | -1, length: number): Street {
  const holds = s.holds.filter((h) => h.back === way < 0);
  if (way > 0) return { ...s, oneway: true, fwd: 1, back: 0, turn: [], holds };
  const line: number[] = [];
  for (let i = s.line.length - 2; i >= 0; i -= 2) line.push(s.line[i], s.line[i + 1]);
  return {
    ...s, oneway: true, fwd: 1, back: 0, turn: [], a: s.b, b: s.a, line, l: s.r, r: s.l, pl: s.pr, pr: s.pl, ma: s.mb, mb: s.ma, y: [...s.y].reverse(),
    holds: holds.map((h) => ({ ...h, at: Math.max(0, length - h.at), back: false })).sort((p, q) => p.at - q.at),
  };
}
