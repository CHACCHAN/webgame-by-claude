// The people who stand and sit in the shops (`tools/blender/city/room_people.py` puts them there): the town's own people (`src/game/city/people/`), dressed,
// stood still at one moment of what they do, or sat down on a stool; as faces of four corners, with their places in a picture of 512 px a person.
//
//     npx tsx tools/city/room-people.ts <dir>        → <dir>/people.json (who, where each piece of cloth lies in the pictures, its colours), <dir>/people.f32 (the faces)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { SLOTS, STRIDE, readFigures, type Sex, type Slot } from '../../src/game/city/people/figures';
import { KIND } from '../../src/game/city/people/told';
import { CLOTH, LAYER, LOOKS, makeLook, wardrobe, type Look } from '../../src/game/city/people/looks';

const out = process.argv[2];
if (!out) throw new Error('room-people.ts <dir>');
mkdirSync(out, { recursive: true });
let bytes: Uint8Array = readFileSync(new URL('../../public/models/people/people.bin', import.meta.url));
if (bytes[0] === 0x1f) bytes = gunzipSync(bytes);
const F = readFigures(bytes);
const SIDE = 512;
/** the bodies' joints at rest (`people_body.py` `JOINTS`, with the sole): m */
const SOLE = 0.022, JOINT = { m: { hip: [0.088, 0.885 + SOLE, -0.006], knee: [0.097, 0.465 + SOLE, 0.006] }, w: { hip: [0.084, 0.824 + SOLE, -0.004], knee: [0.088, 0.434 + SOLE, 0.006] } } as const;

type M = number[]; // three rows of four
const half = (h: number) => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e ? s * 2 ** (e - 15) * (1 + f / 1024) : (s * f * 2 ** -14) / 1024; };
const bone = (column: number, b: number, phase: number): M => {
  const row = Math.round(phase * (F.frames - 1)), m: M = [];
  for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) m.push(half(F.clips[4 * (row * F.columns + column + 3 * b + r) + k]));
  return m;
};
const by = (m: M, v: readonly number[], w: number) => [0, 1, 2].map((r) => m[4 * r] * v[0] + m[4 * r + 1] * v[1] + m[4 * r + 2] * v[2] + m[4 * r + 3] * w);
const plus = (a: M, b: M, k: number) => a.map((v, i) => v + b[i] * k);
/** turned by `a` rad about x at `from`, which comes to lie at `to` */
const turned = (a: number, from: readonly number[], to: readonly number[]): M => {
  const c = Math.cos(a), s = Math.sin(a), y = c * from[1] - s * from[2], z = s * from[1] + c * from[2];
  return [1, 0, 0, to[0] - from[0], 0, c, -s, to[1] - y, 0, s, c, to[2] - z];
};
const unit = (v: number[]) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

interface Pose {
  clip: string;
  phase?: number;
  /** what the arms (left, right) and the head do instead of the clip's */
  left?: string;
  right?: string;
  head?: string;
  over?: number;
  /** m: the height of what he sits on */
  seat?: number;
  /** rad: how far the trunk leans ahead when sitting */
  lean?: number;
}
export interface Who {
  name: string;
  look: Look;
  pose: Pose;
}

/** the outfit `i` changed a little */
const like = (i: number, change: (l: Look) => void = () => {}): Look => {
  const l = structuredClone(makeLook(i));
  change(l);
  return l;
};
const drop = (...slots: Slot[]) => (l: Look) => void (slots.forEach((s) => delete l.wear[s]), slots.includes('bag') && ((l.left = l.right = ''), l.wear.hand_r && (l.wear.hand_r.shape = `${l.sex}:rest`)));
/** a shop's own shirt: its colour, the collar's and what is under it */
const dress = (l: Look, shape: string, a: string, b = a, c = a, cloth: number = CLOTH.plain) => ((l.wear.top = { shape: `${l.sex}:${shape}`, a, b, c, rough: 0.85, cloth }), l);
/** the first outfit of a kind that is asked for */
const find = (is: (l: Look) => boolean, skip = 0) => { for (let i = 0; i < LOOKS; i++) if (is(makeLook(i)) && skip-- <= 0) return i; throw new Error('nobody like that'); };
const trousers = (l: Look) => !l.wear.skirt, slim = (l: Look) => trousers(l) && !/coat|suit|parka|hoodie/.test(l.wear.top!.shape) && !l.wear.face;

const clerk = (sex: Sex, skip: number, a: string, b: string, c = a) => like(find((l) => l.sex === sex && l.kind === KIND.office && trousers(l), skip), (l) => { drop('bag')(l), dress(l, sex === 'm' ? 'shirt' : 'blouse', a, b, c); });
const WHO: Who[] = [
  // ---- who works there: behind a counter, at a shelf, at a stove
  { name: 'clerk_m', look: clerk('m', 3, '#2f6f58', '#e8e8e4', '#1f4a3a'), pose: { clip: 'wait', phase: 0.2, left: 'clasp', right: 'clasp' } },
  { name: 'clerk_w', look: clerk('w', 2, '#2f6f58', '#e8e8e4'), pose: { clip: 'talk', phase: 0.4, left: 'clasp', right: 'speak', head: 'speak', over: 0.3 } },
  { name: 'cook', look: like(find((l) => l.sex === 'm' && l.kind === KIND.casual), (l) => { drop('bag', 'face')(l), dress(l, 'tee', '#17181b', l.wear.head!.a); }), pose: { clip: 'talk', phase: 0.7, left: 'speak', right: 'phone', head: 'phone', over: 0.55 } },
  { name: 'staff_w', look: like(find((l) => l.sex === 'w' && slim(l) && l.wear.hair!.shape === 'w:tied'), (l) => { drop('bag', 'face')(l), dress(l, 'knit', '#1e1f22'); }), pose: { clip: 'talk', phase: 0.1, left: 'speak', right: 'clasp', head: 'phone', over: 0.8 } },
  // ---- who looks round
  { name: 'reader', look: like(find((l) => l.kind === KIND.office && l.wear.top!.shape === 'm:suit'), drop('face')), pose: { clip: 'stand', phase: 0.3, left: 'phone', head: 'phone', over: 0.4 } },
  { name: 'looker_w', look: like(find((l) => l.sex === 'w' && l.wear.top!.shape === 'w:coat' && l.wear.bag?.shape === 'w:tote')), pose: { clip: 'stand', phase: 0.6, head: 'look', over: 0.25 } },
  { name: 'looker_m', look: like(find((l) => l.sex === 'm' && l.kind === KIND.casual && l.wear.bag?.shape === 'm:pack')), pose: { clip: 'wait', phase: 0.5, left: 'pocket', head: 'phone', over: 0.1 } },
  { name: 'old_w', look: like(find((l) => l.sex === 'w' && l.kind === KIND.older && !!l.wear.bag)), pose: { clip: 'oldstand', phase: 0.3, head: 'look', over: 0.7 } },
  // ---- who sits
  { name: 'guest_m', look: like(find((l) => l.sex === 'm' && slim(l) && l.wear.top!.shape === 'm:knit'), drop('bag')), pose: { clip: 'wait', phase: 0.4, left: 'phone', right: 'phone', head: 'phone', over: 0.3, seat: 0.45, lean: 0.12 } },
  { name: 'guest_w', look: like(find((l) => l.sex === 'w' && slim(l) && l.wear.hair!.shape === 'w:long'), drop('bag')), pose: { clip: 'wait', phase: 0.4, left: 'clasp', right: 'phone', head: 'speak', over: 0.5, seat: 0.45, lean: 0.06 } },
  { name: 'eater_a', look: like(find((l) => l.sex === 'm' && slim(l) && l.wear.top!.shape === 'm:shirt'), drop('bag')), pose: { clip: 'wait', phase: 0.1, left: 'phone', right: 'speak', head: 'phone', over: 0.2, seat: 0.45, lean: 0.3 } },
  { name: 'eater_b', look: like(find((l) => l.sex === 'm' && slim(l) && l.wear.top!.shape === 'm:blouson'), drop('bag')), pose: { clip: 'wait', phase: 0.8, left: 'speak', right: 'phone', head: 'phone', over: 0.7, seat: 0.45, lean: 0.24 } },
];

const faces: number[] = [], people = WHO.map(({ name, look, pose }) => {
  const f = F, { sex } = look, worn = wardrobe([look], f), W = (k: number) => [...worn.subarray(4 * k, 4 * k + 4)], first = faces.length / 32;
  const body = f.clip(sex, pose.clip).at, phase = pose.phase ?? 0, over = pose.over ?? 0;
  const arms = [pose.left ?? look.left, pose.right ?? look.right], head = pose.head;
  const J = JOINT[sex], chestM = bone(body, 2, phase), dyes: unknown[] = [];
  // ---- sitting: the pelvis down to the seat, the thighs ahead, the shins down, the feet flat
  const sits = pose.seat !== undefined, down = sits ? pose.seat! + 0.085 - J.hip[1] : 0, trunk = turned(pose.lean ?? 0, [0, J.hip[1], 0], [0, J.hip[1] + down, 0]);
  const leg = (side: number, part: number): M => {
    const hip = [J.hip[0] * side, J.hip[1], J.hip[2]], knee = [J.knee[0] * side, J.knee[1], J.knee[2]], spread = 0.05 * side, at = [hip[0], hip[1] + down, hip[2] + 0.02], thigh = turned(-1.45, hip, at);
    const k = by(thigh, knee, 1);
    k[0] += spread;
    if (part === 0) return (thigh[2] += 0), (thigh[1] = -spread / 0.42), (thigh[3] = at[0] - (thigh[0] * hip[0] + thigh[1] * hip[1] + thigh[2] * hip[2])), thigh;
    return turned(part === 1 ? 0.06 : 0, knee, k);
  };
  const compose = (a: M, b: M): M => { const o: M = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o.push(a[4 * r] * b[c] + a[4 * r + 1] * b[4 + c] + a[4 * r + 2] * b[8 + c] + (c === 3 ? a[4 * r + 3] : 0)); return o; };
  const own = (b: number): M => (!sits ? bone(body, b, phase) : b <= 2 ? compose(trunk, bone(body, b, phase)) : b <= 6 ? leg(1, b - 3) : b <= 10 ? leg(-1, b - 7) : trunk);
  const chest = sits ? compose(trunk, chestM) : chestM;
  // ---- its pieces of cloth: which shape, where on the sheet
  const tubes = new Map<number, { q: number[]; slot: number; at?: number[] }>(), L = 1;
  const { vertices, index } = f.levels[L], at: number[][] = [], normal: number[][] = [], uv: number[][] = [], used = new Set<number>();
  for (let i = 0; i < vertices.length / STRIDE; i++) {
    const [start, many, slot, side, u, v, square] = vertices.subarray(i * STRIDE, (i + 1) * STRIDE), a = W(3 * slot), shape = a[3];
    if (!shape || SLOTS[slot] === 'thing') { at.push([]), normal.push([]), uv.push([]); continue; }
    const o = 8 * (start + shape * many), p = f.places.subarray(o, o + 8), cls = Math.floor(p[3] / 32768), bits = p[3] - cls * 32768, mirrored = side < 0;
    const four = (k: number) => W(k)[3] % 16, P = [p[0] * (mirrored ? -1 : 1), p[1], p[2]];
    const BOTTOM = SLOTS.indexOf('bottom'), SKIRT = SLOTS.indexOf('skirt');
    if (slot === BOTTOM || slot === SKIRT) {
      // (legs under a hem are drawn in: `PeopleView.ts` `vertex`)
      const hem = four(3 * BOTTOM + 2), narrow = four(3 * SKIRT + 2), skirted = slot === SKIRT || narrow > 0, length = hem * LAYER.step + LAYER.low, top = length - 0.02, k = skirted ? 1 - narrow * LAYER.narrow : length <= 0.62 ? 0.8 : 0.9, from = top - (skirted ? 0.36 : 0.08), t = Math.min(1, Math.max(0, (P[1] - from) / (top - from)));
      if (hem) { const s = 1 + (k - 1) * t * t * (3 - 2 * t); (P[0] *= s), (P[2] *= s); }
    }
    const b = [bits % 32, Math.floor(bits / 32) % 32, Math.floor(bits / 1024)], w = [p[6], p[7], Math.max(0, 1 - p[6] - p[7])];
    let nx = p[4], nz = p[5];
    const ny = 1 - Math.abs(nx) - Math.abs(nz);
    if (ny <= 0) [nx, nz] = [(1 - Math.abs(nz)) * Math.sign(nx), (1 - Math.abs(nx)) * Math.sign(nz)];
    const n0 = unit([nx * (mirrored ? -1 : 1), ny, nz]);
    let m: M = new Array(12).fill(0);
    for (let k = 0; k < 3; k++) {
      if (w[k] < 0.004) continue;
      let q = b[k];
      if (cls === 0) { if (mirrored && q >= 3 && q <= 6) q += 4; m = plus(m, own(q), w[k]); }
      else if (q === 31) m = plus(m, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], w[k]);
      else if (cls === 3) m = plus(m, bone(head ? f.over(sex, 'head', head) : body + f.neck, q, head ? over : phase), w[k]);
      else { const right = cls === 2 || mirrored, arm = arms[right ? 1 : 0]; m = plus(m, bone((arm ? f.over(sex, 'arm', arm) : body + f.arms) + (right ? f.right : 0), q, arm ? over : phase), w[k]); }
    }
    let q = by(m, P, 1), n = by(m, n0, 0);
    if (cls > 0) (q = by(chest, q, 1)), (n = by(chest, n, 0));
    const size = [look.scale * look.girth, look.scale, look.scale * look.girth];
    at.push(q.map((x, k) => x * size[k])), normal.push(unit(n)), uv.push([square + shape, u, v]), used.add(i);
    if (!tubes.has(square + shape)) { const t = 4 * (square + shape); tubes.set(square + shape, { q: [...f.places.subarray(t, t + 4)], slot }); }
  }
  // ---- the squares of what is worn, on the person's own sheet: heads as sharp as there is room
  const list = [...tubes.values()].filter((t) => t.q[2] > 0 && t.q[3] > 0), scale = (slot: number, s: number) => s * (/head|hair|face/.test(SLOTS[slot]) ? 1.9 : 1);
  const lay = (s: number) => {
    let x = 2, y = 2, row = 0;
    for (const t of [...list].sort((a, b) => b.q[3] * scale(b.slot, 1) - a.q[3] * scale(a.slot, 1))) {
      const w = Math.max(4, Math.round(t.q[2] * scale(t.slot, s))), h = Math.max(4, Math.round(t.q[3] * scale(t.slot, s)));
      if (x + w + 2 > SIDE) (x = 2), (y += row + 3), (row = 0);
      if (y + h + 2 > SIDE || x + w + 2 > SIDE) return false;
      (t.at = [x, y, w, h]), (x += w + 3), (row = Math.max(row, h));
    }
    return true;
  };
  let lo = 0.01, hi = 1;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (lay(mid)) lo = mid; else hi = mid; }
  lay(lo);
  for (const t of list) { const s = t.slot; dyes.push({ from: t.q, to: t.at, slot: SLOTS[s], a: W(3 * s).slice(0, 3), b: W(3 * s + 1).slice(0, 3), c: W(3 * s + 2).slice(0, 3), cloth: Math.floor(W(3 * s + 2)[3] / 16) }); }
  // ---- the faces: two triangles that follow each other are one (`figures.ts`: a b e, a e d or a e b, a d e)
  for (let i = 0; i + 5 < index.length; i += 6) {
    const [a, b, c, , d, e] = index.subarray(i, i + 6), q = c === d ? [a, b, c, e] : [a, d, b, c];
    if (!q.every((k) => at[k].length && tubes.get(uv[k][0])!.at)) continue;
    for (const k of q) {
      const t = tubes.get(uv[k][0])!.at!, [u, v] = [uv[k][1], uv[k][2]];
      faces.push(...at[k], ...normal[k], (t[0] + u * t[2]) / SIDE, 1 - (t[1] + v * t[3]) / SIDE);
    }
  }
  const n = faces.length / 32 - first;
  if (n === 0) throw new Error(`${name}: no faces`);
  console.log(name, n, 'faces, texels', (lo * 100).toFixed(1), '%');
  return { name, first, count: n, sits: pose.seat ?? 0, squares: dyes };
});
if (!faces.every(Number.isFinite)) throw new Error('Non-finite positions, normals or UVs in the shop figures');
writeFileSync(`${out}/people.json`, JSON.stringify({ side: SIDE, atlas: F.atlas, people }));
writeFileSync(`${out}/people.f32`, new Float32Array(faces));
