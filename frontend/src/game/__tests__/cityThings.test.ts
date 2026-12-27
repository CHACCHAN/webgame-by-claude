import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildNear } from '../city/build';
import { KIND, LEVEL, PER, PROP, RUN, STAIRS, TILE, decodeSheet, type Sheet } from '../city/format';
import { straightened } from '../city/kerbLines';
import { MARK } from '../city/paving';
import { AT, KINDS, PUT, THING, WHEN, whenOf } from '../city/things/kinds';
import { Spots, type ShopSpot } from '../city/things/spots';
import { BEHIND, FRONT, HEAP, KERB, LANE, MOST, STEEP } from '../city/things/strew';
import { lifeOf } from '../city/towns';

const PACK = new URL('../../../public/city/shinjuku/', import.meta.url);
const read = (name: string) => new Uint8Array(gunzipSync(readFileSync(new URL(name, PACK))));

interface Put { kind: number; look: number; x: number; y: number; z: number; turn: number; pitch: number; roll: number; when: number; share: number; scale: number; lift: number }
const puts = (a: Float32Array): Put[] => Array.from({ length: a.length / PUT }, (_, i) => {
  const v = (k: number) => a[i * PUT + k];
  return { kind: v(AT.kind), look: v(AT.look), x: v(AT.x), y: v(AT.y), z: v(AT.z), turn: v(AT.turn), pitch: v(AT.pitch), roll: v(AT.roll), when: v(AT.when), share: v(AT.share), scale: v(AT.scale), lift: v(AT.lift) };
});
/** places all over what a thing takes of the ground (`less` m inside its edge): x, z, m to its right, m ahead */
const under = (p: Put, less = 0.02) => {
  const [w, , l] = KINDS[p.kind].size.map((v) => v * p.scale), s = Math.sin(p.turn), c = Math.cos(p.turn), out: [number, number, number, number][] = [];
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
    const r = (w - 2 * less) * (i / 6 - 0.5), f = (l - 2 * less) * (j / 6 - 0.5);
    out.push([p.x + c * r + s * f, p.z - s * r + c * f, r, f]);
  }
  return out;
};
const within = (x: number, z: number, t: readonly number[]) => {
  const [ax, , az, bx, , bz, cx, , cz] = t, D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  if (!D) return null;
  const u = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / D, v = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / D;
  return u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 ? t[1] + (t[4] - t[1]) * u + (t[7] - t[1]) * v : null;
};
/** m from a place to a stretch */
const away = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const L = (bx - ax) ** 2 + (bz - az) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L));
  return Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
};

/** streets of every sort: Kabukicho, the lanes by the Golden Gai, Okubo, Kagurazaka, Takadanobaba, houses in the west, a building site, the office towers, ten stairs to the underground */
const PLACES = [[-650, 625], [-565, 604], [-480, 10], [2435, -342], [-1750, -880], [-2300, -2000], [870, 0], [-1600, 1150], [1172, 1086], [-704, 832]] as const;

describe.skipIf(!existsSync(PACK))('what stands loosely in Shinjuku\'s streets (city/things/strew.ts)', () => {
  const life = (JSON.parse(readFileSync(new URL('index.json', PACK), 'utf8')) as { towns: { name: string }[] }).towns.map((t) => lifeOf(t.name));
  const sheets = new Map<string, Sheet>(), sheetAt = (x: number, z: number): [Sheet, number] => {
    const I = Math.floor(x / TILE), J = Math.floor(z / TILE), si = Math.floor(I / PER), sj = Math.floor(J / PER), name = `${si}_${sj}.bin`;
    if (!sheets.has(name)) sheets.set(name, decodeSheet(read(name)));
    return [sheets.get(name)!, (J - sj * PER) * PER + (I - si * PER)];
  };
  const build = (x: number, z: number, strewn = true) => {
    const [s, k] = sheetAt(x, z);
    return { t: buildNear(s, k, (t) => life[t] ?? 0.3, undefined, undefined, undefined, strewn)!, tile: s.tiles[k]! };
  };
  afterEach(() => void vi.restoreAllMocks());

  it('is not in a tile while it is not open, and leaves the ground and the walls\' colliders alone', () => {
    const { t: off } = build(-650, 625, false), { t: on } = build(-650, 625);
    expect('loose' in off).toBe(false);
    expect(on.loose!.length / PUT).toBeGreaterThan(100);
    expect(on.ground).toEqual(off.ground);
    expect(on.kinds).toEqual(off.kinds);
    expect(on.stops).toEqual(off.stops);
    expect(on.posts).toEqual(off.posts);
    expect(on.light).toEqual(off.light);
    // (the lit stands are no part of the walls any more)
    expect(on.solids.index.length).toBeLessThan(off.solids.index.length);
  });

  it('is the same every time, and goes by the quarter', () => {
    const n = (x: number, z: number) => build(x, z).t.loose!.length / PUT, one = build(-565, 604).t.loose!;
    expect(build(-565, 604).t.loose).toEqual(one);
    expect(n(-565, 604)).toBeGreaterThan(n(870, 0) * 2);
    expect(n(-1600, 1150)).toBeLessThan(20);
    // a lower quality leaves some out: `share` is spread evenly
    const s = puts(one).map((p) => p.share), half = s.filter((v) => v <= 0.5).length / s.length;
    expect(half).toBeGreaterThan(0.4);
    expect(half).toBeLessThan(0.75);
  });

  for (const [x, z] of PLACES) it(`stands where it may at ${x}, ${z}`, () => {
    const shops = vi.spyOn(Spots.prototype, 'shop'), kept = vi.spyOn(Spots.prototype, 'keep');
    const { t, tile } = build(x, z), all = puts(t.loose!), wrong: string[] = [];
    expect(all.length).toBeLessThanOrEqual(MOST);
    // ---- what lies on the ground, and the ground as a wheel meets it: corners and kind of each triangle, by cells of 4 m
    const { position, area } = t.ground.attributes, cells = () => Array.from({ length: 32 * 32 }, (): number[][] => []), marks = cells(), ground = cells(), at4 = (v: number) => Math.min(31, Math.max(0, Math.floor(v / 4)));
    for (let i = 0; i < t.ground.index.length; i += 3) {
      const a = t.ground.index[i], m = area.array[4 * a + 1], laid = i < t.ground.index.length - t.solid;
      if (laid && m !== MARK.guide && m !== MARK.warn && m !== MARK.zebra && m !== MARK.stripe) continue;
      const q = [0, 1, 2].flatMap((k) => Array.from(position.array.subarray(3 * t.ground.index[i + k], 3 * t.ground.index[i + k] + 3)));
      q.push(area.array[4 * a]);
      for (let j = at4(Math.min(q[2], q[5], q[8])); j <= at4(Math.max(q[2], q[5], q[8])); j++) for (let k = at4(Math.min(q[0], q[3], q[6])); k <= at4(Math.max(q[0], q[3], q[6])); k++) (laid ? marks : ground)[j * 32 + k].push(q);
    }
    const kerbs: number[][] = [], walls = Array.from({ length: t.stops.length / 6 }, (_, i) => Array.from(t.stops.subarray(6 * i, 6 * i + 4)));
    for (const b of straightened(tile.borders)) if ((b.left === KIND.road) !== (b.right === KIND.road)) for (let i = 0; i < b.pts.length - (b.closed ? 0 : 2); i += 2) kerbs.push([b.pts[i], b.pts[i + 1], b.pts[(i + 2) % b.pts.length], b.pts[(i + 3) % b.pts.length]].map((v) => v / 100));
    const doors = shops.mock.results.map((r) => r.value as ShopSpot).filter((s) => !s.shut), to = (of: number[][], px: number, pz: number) => of.reduce((d, w) => Math.min(d, away(px, pz, w[0], w[1], w[2], w[3])), Infinity);

    for (const p of all) {
      const K = KINDS[p.kind], at = under(p), s = Math.sin(p.turn), c = Math.cos(p.turn), must = (ok: boolean, what: string) => ok || wrong.push(`${K.id} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}: ${what}`);
      must(Number.isInteger(p.kind) && p.look >= 0 && p.look < 32 && p.share >= 0 && p.share <= 1 && p.scale > 0.6 && p.scale < 1.3, 'its numbers');
      must(Math.max(Math.abs(p.pitch), Math.abs(p.roll)) <= STEEP + 1e-6, 'too steep');
      if (p.lift) continue;
      let paved = 0, road = 0, marked = false, off = 0;
      for (const [px, pz, r, f] of at) {
        const q = at4(pz) * 32 + at4(px);
        marked ||= marks[q].some((m) => within(px, pz, m) !== null);
        // how far its foot is over the ground, or in it
        let gap = Infinity, kind = -1;
        for (const g of ground[q]) {
          const y = within(px, pz, g), d = y === null ? Infinity : Math.abs(y - (p.y + p.pitch * f + p.roll * r));
          if (d < gap) (gap = d), (kind = g[9]);
        }
        (off = Math.max(off, gap)), (paved += Number(kind === KIND.pavement)), (road += Number(kind === KIND.road));
      }
      must(!marked, 'on tactile paving or a crossing');
      must(off < 0.045, `${off.toFixed(3)} m off the ground`);
      const near = walls.filter((w) => away(p.x, p.z, w[0], w[1], w[2], w[3]) < 2.4), wall = to(near, p.x, p.z);
      // (a wall sampled along itself: does it run through?)
      for (const [ax, az, bx, bz] of near) for (let k = 0, n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.06); k <= n; k++) {
        const dx = ax + ((bx - ax) * k) / n - p.x, dz = az + ((bz - az) * k) / n - p.z;
        if (Math.abs(dx * c - dz * s) < (K.size[0] * p.scale) / 2 - 0.03 && Math.abs(dx * s + dz * c) < (K.size[2] * p.scale) / 2 - 0.03) {
          must(false, 'in a wall');
          break;
        }
      }
      for (let i = 0; i < t.posts.length; i += 4) if (Math.hypot(t.posts[i] - p.x, t.posts[i + 1] - p.z) < 2) must(!at.some(([px, pz]) => Math.hypot(px - t.posts[i], pz - t.posts[i + 1]) < t.posts[i + 2] - 0.02), 'in a post');
      // on a pavement: near a house or in the strip along the kerb, the way between is free (`WALK`, asked for every quarter of a metre)
      if (paved > 40) {
        const kerb = kerbs.filter((k) => away(p.x, p.z, k[0], k[1], k[2], k[3]) < 4), away_ = at.map(([px, pz]) => to(kerb, px, pz)), out = Math.max(...at.map(([px, pz]) => to(near, px, pz))), least = Math.min(...away_), most = Math.max(...away_);
        // (or right behind the planting strip or the rail that stands along the kerb)
        const behind = tile.runs.some((r) => r.level === LEVEL.ground && r.t !== RUN.wires && r.pts.some((_, i) => {
          if (i < 2 || i % 2) return false;
          const half = r.t === RUN.hedge ? Math.max(0.3, r.p / 20) : 0.05, [ax, az, bx, bz] = [r.pts[i - 2] / 100, r.pts[i - 1] / 100, r.pts[i] / 100, r.pts[i + 1] / 100], off = at.map(([px, pz]) => away(px, pz, ax, az, bx, bz) - half);
          return Math.min(...off) > 0 && Math.max(...off) <= BEHIND + 0.12 && to(kerb, (ax + bx) / 2, (az + bz) / 2) < 1.75;
        }));
        must((out <= FRONT + 0.05 && least > 1) || most <= KERB + 0.12 || behind, `${out.toFixed(2)} m out of the wall, ${least.toFixed(2)} … ${most.toFixed(2)} m from the kerb`);
      }
      // on a carriageway only at the edge of a lane, close to a wall
      if (road) must(wall < FRONT + LANE, `on the road, ${wall.toFixed(2)} m from the next wall`);
      const inside = (f: ShopSpot['f'], u0: number, u1: number, o0: number, o1: number) => at.some(([px, pz]) => {
        const u = (px - f.bx) * f.rx + (pz - f.bz) * f.rz, o = (px - f.bx) * f.nx + (pz - f.bz) * f.nz;
        return u > u0 + 0.02 && u < u1 - 0.02 && o > o0 + 0.02 && o < o1 - 0.02;
      });
      for (const { f, door, hall } of doors) must(!inside(f, door - 0.8, door + 0.8, 0, hall ? 3 : 1.6), 'before a shop\'s door');
      for (const [f, u0, u1, o1, o0 = 0] of kept.mock.calls) must(!inside(f, u0, u1, o0, o1), 'where something must stay free');
      for (const b of tile.bars) if (b.zebra && b.level === LEVEL.ground) {
        const a = (b.a / 128) * Math.PI, dx = p.x - b.x / 100, dz = p.z - b.z / 100;
        must(!(Math.abs(dx * -Math.cos(a) + dz * Math.sin(a)) < b.w / 200 + 2 && Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) < b.l / 200), 'before a crossing');
      }
      for (const q of tile.props) if (q.t === PROP.subway && q.level === LEVEL.ground) {
        const a = (q.a / 128) * Math.PI;
        must(!at.some(([x_, z_]) => {
          const dx = x_ - q.x / 100, dz = z_ - q.z / 100, f = dx * Math.sin(a) + dz * Math.cos(a);
          return Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) < STAIRS.wide / 2 && f > -1.5 && f < STAIRS.long;
        }), 'on the stairs to the underground, or before them');
      }
    }
    expect(wrong).toEqual([]);
  });

  it('has the morning\'s refuse in the morning only, umbrellas in the rain, and a net over every heap of bags', () => {
    let nets = 0;
    for (const [x, z] of PLACES) {
      const all = puts(build(x, z).t.loose!);
      for (const p of all) {
        if (p.kind === THING.umbrellas) expect(p.when).toBe(WHEN.rain);
        if (p.kind !== THING.net) continue;
        nets++;
        expect(p.when).toBe(WHEN.dawn);
        const s = Math.sin(p.turn), c = Math.cos(p.turn), bags = all.filter((q) => q.kind === THING.sack && Math.hypot(q.x - p.x, q.z - p.z) < 1.05 && Math.abs((q.x - p.x) * c - (q.z - p.z) * s) < 0.95 && Math.abs((q.x - p.x) * s + (q.z - p.z) * c) < 0.4);
        expect(bags.length).toBeGreaterThanOrEqual(HEAP.length);
      }
    }
    expect(nets).toBeGreaterThan(5);
    expect([whenOf('dawn'), whenOf('night'), whenOf('rain')]).toEqual([1, 2, 4]);
  });
});
