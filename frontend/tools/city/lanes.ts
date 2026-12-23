// Which way a lane goes: as signed where the map knows it (`turn:lanes`), else as the arms of the junction ahead allow.
import { GLYPH } from '../../src/game/city/format';
import { cut } from './arcs';
import type { Core } from './junctions';
import { nearest, type Strand } from './strands';

const has = (v: string, k: string) => v.split(';').some((w) => w === k || w === `slight_${k}` || w === `sharp_${k}`);
/** An arrow (GLYPH) by where it points; −1 = no arrow. */
const arrow = (left: boolean, ahead: boolean, right: boolean) =>
  left && ahead && right ? GLYPH.all : left && ahead ? GLYPH.aheadLeft : ahead && right ? GLYPH.aheadRight : left && right ? GLYPH.leftRight : left ? GLYPH.left : right ? GLYPH.right : ahead ? GLYPH.ahead : -1;

/** One GLYPH per lane of the traffic that runs `dir` along the strand at `S`, from its left; [] = none are painted. */
export function arrows(st: Strand, S: number, dir: 1 | -1, core: Core | null): number[] {
  const i = nearest(st, S), p = st.parts[st.part[i]], n = dir > 0 ? p.nf : p.nb, t = p.tags, e = p.q.e, along = dir > 0 === !p.back;
  if (!n) return [];
  const tag = e.oneway || along ? (t['turn:lanes'] ?? t['turn:lanes:forward']) : t['turn:lanes:backward'];
  if (tag) {
    const l = tag.split('|');
    if (l.length === n) return l.map((v) => arrow(has(v, 'left'), has(v, 'through'), has(v, 'right')));
  }
  if (n < 2 || !core) return [];
  // the ways out of the junction, seen from this lane
  const dx = st.dx[i] * dir, dz = st.dz[i] * dir;
  let left = false, right = false, ahead = false;
  for (const a of core.arms) {
    if (!a.away || a.rank < 2) continue;
    const f = a.dx * dx + a.dz * dz, r = a.dx * -dz + a.dz * dx;
    if (f > 0.75) ahead = true;
    else if (f > -0.8) r > 0 ? (right = true) : (left = true);
  }
  if (!left && !ahead && !right) return [];
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const first = k === 0, last = k === n - 1;
    if (!ahead) out.push(left && right ? (k < n / 2 ? GLYPH.left : GLYPH.right) : left ? GLYPH.left : GLYPH.right);
    else if (last && right) out.push(n >= 3 ? GLYPH.right : GLYPH.aheadRight);
    else out.push(first && left ? GLYPH.aheadLeft : GLYPH.ahead);
  }
  return out;
}

/** Cuts a painted line at the tiles' borders: every piece begins where in the pattern (m) the one before it ended. */
export function dashed(pts: ArrayLike<number>, side: number, x0: number, z0: number, phase: number, period: number) {
  let s = phase;
  return cut(pts, side, x0, z0).map((c) => {
    let length = 0;
    for (let k = 2; k < c.pts.length; k += 2) length += Math.hypot(c.pts[k] - c.pts[k - 2], c.pts[k + 1] - c.pts[k - 1]);
    const at = period ? s % period : 0;
    s += length;
    return { ...c, length, phase: at };
  });
}
