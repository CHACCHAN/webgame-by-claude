import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { northProfile } from '../../../tools/city/halc-north-shell';
import { buildNear } from '../city/build';
import { decodeSheet, KIND, SHEET, TILE, type Building, type CityIndex } from '../city/format';
import { onDoorstep } from '../city/doorSteps';
import { FRONT } from '../city/fronts';
import { PANE } from '../city/glazing';
import { tileOf } from '../city/ground';
import { partsOf } from '../city/rooms/fronts';
import { boardsOf, SHOP } from '../city/signs';
import { lifeOf } from '../city/towns';
import { landmarksOf } from '../city/landmarks';
import { HALC_DOORS, HALC_RECESS, apronHeight, halcHalf, halcPavement, isHalc } from '../city/halcPlan';
import { NORTH_BACK, NORTH_ENTRIES } from '../city/halcService';
import { Round } from '../city/people/round';
import * as stands from '../city/halcStands';
import { halcStands } from '../city/halcStands';
import { AT, KINDS, PUT, type ThingName } from '../city/things/kinds';
import { edge } from '../city/halcParts';
import { addBuilding, Walls, type HouseOut } from '../city/houses';
import { hasLDeck, LANDING } from '../city/lDeckPlan';
import { FINE, rasterOf } from '../city/light';
import { Solids, type Buffers } from '../city/mesh';
import { withStations } from '../city/stations';

const root = 'public/city/shinjuku/';
const unpack = (file: string) => decodeSheet(gunzipSync(readFileSync(root + file)));
const west = () => withStations(unpack('-3_1.bin')), east = () => withStations(unpack('-2_1.bin'));
const before = () => {
  const s = west();
  s.tiles[11]!.buildings[14].roofs[3].ring[0]++;
  return s;
};
const sheet = west(), { tile, h } = tileOf(sheet, 11), store = tile!.buildings[14];
const plan = store.ring.map(v => v / 100);
const ordinary = before().tiles[11]!.buildings[14];
function build(b: Building, near: boolean) {
  const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(),
    stops: [], names: new Map(), glows: [], corner: [-1152, 768] };
  addBuilding(out, b, h, .3, near ? { kind: () => KIND.lot, y: (x, z) => h.at(x * 100, z * 100) / 100 } : null);
  return out;
}

// Count upward intersections at actual emitted roof and sill locations.
function roofs(mesh: Buffers, x: number, z: number) {
  const p = mesh.attributes.position.array, ix = mesh.index;
  const levels: number[] = [];
  for (let j = 0; j < ix.length; j += 3) {
    const a = 3 * ix[j], b = 3 * ix[j + 1], c = 3 * ix[j + 2];
    const u = x - p[a], v = z - p[a + 2], dx = p[b] - p[a], dz = p[b + 2] - p[a + 2];
    const ex = p[c] - p[a], ez = p[c + 2] - p[a + 2], ny = dz * ex - dx * ez;
    if (ny < .000001) continue;
    const s = (v * ex - u * ez) / ny, t = (u * dz - v * dx) / ny;
    if (s >= 0 && t >= 0 && s + t <= 1)
      levels.push(p[a + 1] + s * (p[b + 1] - p[a + 1]) + t * (p[c + 1] - p[a + 1]));
  }
  return levels;
}

function inside(x: number, z: number) {
  let odd = false;
  for (let i = 0; i < plan.length; i += 2) {
    const j = (i + 2) % plan.length;
    if ((plan[i + 1] <= z) === (plan[j + 1] <= z)) continue;
    if (plan[i] + (z - plan[i + 1]) * (plan[j] - plan[i]) / (plan[j + 1] - plan[i + 1]) > x) odd = !odd;
  }
  return odd;
}

describe('station store across the west sheet boundary', () => {
  it('requires the correct shop and all three raised towers', () => {
    const hits: string[] = [];
    for (const file of readdirSync(root)) if (/^-?\d+_-?\d+\.bin$/.test(file))
      unpack(file).tiles.forEach((t, k) => t?.buildings.forEach((b, i) => {
        if (isHalc(b)) hits.push(file + '/' + k + '/' + i);
      }));
    expect(hits).toEqual(['-3_1.bin/11/14']);
    expect(isHalc(ordinary)).toBe(false);
    expect(hasLDeck(-1152, 768, before().tiles[11]!)).toBe(true);
    for (const k of [3, 9, 33]) {
      const changed = structuredClone(store);
      changed.roofs[k].ring[2]++;
      expect(isHalc(changed)).toBe(false);
    }
  });

  it('preserves the draws, original flights and street stops', () => {
    const old = build(ordinary, true), next = build(store, true);
    expect(next.stops).toEqual(old.stops);
    // The twelve walls and the outer edge of the fire stair.
    expect(next.stops).toHaveLength(13 * 6);
    expect(next.names).toEqual(old.names);
    // Keep the stair treads and steel legs outside the wall, aligned
    // to the stop belonging to this particular level of the pavement.
    const [x, z, u, v] = next.stops.slice(-6);
    const stair = (mesh: Solids) => {
      const p = mesh.pos.out, hits: number[] = [];
      for (let i = 0; i < p.length; i += 3) {
        const dx = p[i] - x, dz = p[i + 2] - z;
        const along = (dx * (u - x) + dz * (v - z)) / Math.hypot(u - x, v - z);
        if (along < -.06 || along > 3.86 || p[i + 1] > 50) continue;
        if (Math.hypot(dx, dz) ** 2 - along ** 2 < 1.65) hits.push(p[i], p[i + 1], p[i + 2]);
      }
      return hits;
    };
    for (const key of ['solids', 'low'] as const) {
      const expected = stair(old[key]), actual = stair(next[key]);
      // Three sides and a foot per outer leg below the cut.
      if (key === 'solids') expect(expected).toHaveLength(2 * (3 * 2 + 4) * 3);
      else expect(expected.length).toBeGreaterThan(900);
      // The added landing shares the end of the bottom and upper
      // flights. Every original vertex must still occur in order.
      let n = 0;
      for (let i = 0; i < actual.length; i += 3) {
        if (actual[i] === expected[n] && actual[i + 1] === expected[n + 1] && actual[i + 2] === expected[n + 2]) n += 3;
        else {
          const along = ((actual[i] - x) * (u - x) + (actual[i + 2] - z) * (v - z)) / Math.hypot(u - x, v - z);
          expect(along).toBeGreaterThan(3.79);
        }
      }
      expect(n).toBe(expected.length);
    }
    const a = buildNear(sheet, 11, () => .4)!, b = buildNear(before(), 11, () => .4)!;
    const bytes = (p: ArrayBufferView) => Buffer.from(p.buffer, p.byteOffset, p.byteLength);
    for (const key of ['posts', 'feet', 'kinds', 'raise', 'stops', 'things', 'lamps', 'gates'] as const)
      expect(bytes(a[key]!).equals(bytes(b[key]!)), key).toBe(true);
    // At uniform activity .4 another fitting occupies a destination.
    // The attempted group must be rolled back in its entirety.
    expect(bytes(a.loose!).equals(bytes(b.loose!))).toBe(true);
    expect(bytes(a.ground.attributes.position.array).equals(bytes(b.ground.attributes.position.array))).toBe(true);
    expect(bytes(a.ground.index).equals(bytes(b.ground.index))).toBe(true);
  });

  it('keeps all the original loose records except the checked shop positions', () => {
    const move = halcStands([-1152, 768], tile!)!;
    expect(halcStands([-1024, 768], tile!)).toBeUndefined();
    expect(halcStands([-1152, 768], before().tiles[11]!)).toBeUndefined();
    const index = JSON.parse(readFileSync(root + 'index.json', 'utf8')) as CityIndex;
    const towns = index.towns.map(t => lifeOf(t.name));
    const boards = { ...boardsOf(index), marks: landmarksOf(root) };
    const draw = (s: typeof sheet) => buildNear(s, 11, t => towns[t] ?? .3, undefined, boards, true, true, true)!.loose!;
    const a = draw(sheet), b = draw(before());
    expect(a.length).toBe(b.length);
    let changed = 0;
    for (let i = 0; i < a.length; i += PUT) {
      const name = KINDS[b[i + AT.kind]].id as ThingName, to = move.move(name, b[i + AT.x], b[i + AT.z]);
      if (!to) {
        if (!b.subarray(i, i + PUT).every((p, k) => p === a[i + k])) throw Error('Unrelated prop ' + name);
        continue;
      }
      expect(a[i + AT.x]).toBeCloseTo(to.x, 4);
      expect(a[i + AT.z]).toBeCloseTo(to.z, 4);
      expect(a[i + AT.turn]).toBeCloseTo(to.turn ?? b[i + AT.turn], 5);
      if (to.support) {
        const turn = a[i + AT.turn], c = Math.cos(turn), s = Math.sin(turn);
        const { y, dx, dz } = to.support;
        expect(a[i + AT.y]).toBeCloseTo(y + a[i + AT.lift], 4);
        expect(a[i + AT.pitch]).toBeCloseTo(dx * s + dz * c, 5);
        expect(a[i + AT.roll]).toBeCloseTo(dx * c - dz * s, 5);
      }
      for (const k of [AT.kind, AT.look, AT.when, AT.share, AT.scale, AT.lift]) expect(a[i + k]).toBe(b[i + k]);
      changed++;
    }
    // The 25 shop stands, four bicycles, and two bags at the west kerb.
    expect(changed).toBe(31);
  });

  it('opens the three east ranks without changing draws, hours or unrelated placements', () => {
    const s = east(), tile = s.tiles[8]!;
    const plan = halcStands([-1024, 768], tile)!;
    expect(halcStands([-1024, 896], tile)).toBeUndefined();
    expect(halcStands([-1024, 768], { ...tile, borders: [] })).toBeUndefined();
    const index = JSON.parse(readFileSync(root + 'index.json', 'utf8')) as CityIndex;
    const towns = index.towns.map(t => lifeOf(t.name));
    const boards = { ...boardsOf(index), marks: landmarksOf(root) };
    const draw = () => buildNear(s, 8, t => towns[t] ?? .3, undefined, boards, true, true, true)!.loose!;
    const current = draw();
    const skip = vi.spyOn(stands, 'halcStands').mockReturnValue(undefined);
    let old: Float32Array;
    try { old = draw(); } finally { skip.mockRestore(); }
    expect(current.length).toBe(old.length);
    let moved = 0;
    for (let i = 0; i < old.length; i += PUT) {
      const name = KINDS[old[i + AT.kind]].id as ThingName;
      const dest = plan.move(name, old[i + AT.x], old[i + AT.z]);
      if (!dest) {
        if (!old.subarray(i, i + PUT).every((v, k) => v === current[i + k])) throw Error('Moved ' + name);
        continue;
      }
      expect(['bicycle', 'mama']).toContain(name);
      expect(current[i + AT.x]).toBeCloseTo(dest.x, 4);
      expect(current[i + AT.z]).toBeCloseTo(dest.z, 4);
      expect(current[i + AT.turn]).toBeCloseTo(dest.turn!, 5);
      for (const field of [AT.kind, AT.look, AT.when, AT.share, AT.scale, AT.lift])
        expect(current[i + field]).toBe(old[i + field]);
      moved++;
    }
    expect(moved).toBe(31);
  });

  it('uses the building side of a visible cycle and leaves the ordinary route alone elsewhere', () => {
    let groundKind: number = KIND.pavement, blocked = false;
    const f = edge(plan, 10), ground = { surface: () => 36.5, kindAt: () => groundKind, closed: () => blocked };
    const tx = f.x(18, 2.46) - 1152, tz = f.z(18, 2.46) + 768;
    function shift(side: number, d: number, visible = true, off = false, elsewhere = 0) {
      const round = new Round(ground);
      const heading = Math.atan2(f.rx * side, f.rz * side);
      const turn = Math.atan2(39.09, 7.57) + .475;
      round.standing = (_, __, out) => {
        if (visible) out.push(tx + elsewhere, tz, Math.sin(turn), Math.cos(turn), off ? .5 : .28, off ? .5 : .90);
      };
      return round.aside((step, to) => {
        to.x = f.x(18 + side * step * .65, d) - 1152 + elsewhere;
        to.z = f.z(18 + side * step * .65, d) + 768;
        to.heading = heading;
        return true;
      });
    }
    for (const side of [-1, 1]) {
      const distance = shift(side, 2.62) * side;
      expect(distance).toBeGreaterThan(.95);
      expect(distance).toBeLessThanOrEqual(1.25);
      expect(shift(side, 2.62, false)).toBe(0);
      const inner = 1.25 - side * shift(side, 1.25);
      expect(inner).toBeGreaterThan(.5);
      expect(2.62 - distance - inner).toBeGreaterThan(.4);
      groundKind = KIND.tiled;
      const next = 2.105 - side * shift(side, 2.105);
      const near = 1.372 - side * shift(side, 1.372);
      expect(next - near).toBeGreaterThan(.5);
      blocked = true;
      expect(shift(side, 1.25)).toBe(0);
      blocked = false;
      for (groundKind of [KIND.road, KIND.lot, KIND.wall]) expect(shift(side, 1.25)).toBe(0);
      groundKind = KIND.pavement;
      // A bike in the next block, or one knocked down here.
      expect(shift(side, 1.25, true, false, 128)).toBe(0);
      expect(shift(side, 1.25, true, true)).toBe(0);
    }
  });

  it('keeps a second line of walkers by the western signs and uses only standing objects', () => {
    const f = edge(plan, 10);
    function depth(side: number, u: number, d: number, centre: number, wide: number, long: number, present = true) {
      const round = new Round({ surface: () => 36.5, kindAt: () => KIND.pavement });
      const turn = Math.atan2(-f.rx, -f.rz) + (u > 51 ? .415 : 0);
      round.standing = (_, __, out) => {
        if (present) out.push(f.x(u, centre) - 1152, f.z(u, centre) + 768, Math.sin(turn), Math.cos(turn), wide, long);
      };
      const by = round.aside((step, to) => {
        to.x = f.x(u + side * step * .65, d) - 1152;
        to.z = f.z(u + side * step * .65, d) + 768;
        to.heading = Math.atan2(f.rx * side, f.rz * side);
        return true;
      });
      return d - side * by;
    }
    for (const side of [1, -1]) {
      const inner = depth(side, 54.73, 1.42, 2.265, .28, .90);
      const outer = depth(side, 54.73, 2.54, 2.265, .28, .90);
      expect(inner).toBeGreaterThan(1.05);
      expect(outer).toBeLessThan(1.46);
      expect(outer - inner).toBeGreaterThan(.29);
      expect(depth(side, 54.73, 1.42, 2.265, .28, .90, false)).toBe(1.42);
      expect(depth(side, 39.41, 2.67, 2.54, .25, .22)).toBeLessThan(2.04);
      expect(depth(side, 39.41, 2.67, 2.54, .25, .22, false)).toBe(2.67);
    }
  });

  it('leaves the northeast turn open below the first service hood', () => {
    const shell = northProfile(build(store, true), plan);
    // 2551504192 at 1798101033.3 to 1798101034.35 (both sides of the turn).
    for (const [u, d] of [[-.92621, -.86283], [-.35223, -.10231], [-.04229, .07442], [.2335, .18707]])
      expect(shell(u, d)).toBeGreaterThan(.10);
    // The post and the closed part of the return are still solid.
    expect(shell(.36, -.28)).toBeLessThan(-.18);
    expect(shell(2.86, .01)).toBeLessThan(-.17);
  });

  it('keeps eleven service doorways open to the rear panels', () => {
    const f = edge(plan, 10), o = build(store, true), s = o.solids.buffers();
    let clear = 0;
    for (const [u, half, datum = u] of NORTH_ENTRIES) {
      const base = halcPavement(10, datum), extent = half - .038;
      let rear = false;
      for (const m of [o.solids, o.low, o.walls]) {
        const p = m.pos.out, ix = m.index.out;
        for (let n = 0; n < ix.length; n += 3) {
          let mask = 63;
          for (let k = 0; k < 3; k++) {
            const i = 3 * ix[n + k], x = p[i] - f.bx, z = p[i + 2] - f.bz;
            const t = x * f.rx + z * f.rz - u, v = x * f.nx + z * f.nz, y = p[i + 1] - base;
            if (Math.abs(t) < half + .01 && Math.abs(v + NORTH_BACK) < .001) rear = true;
            mask &= (t < -extent ? 1 : t > extent ? 2 : 0) |
              (v < -.944 ? 4 : v > .259 ? 8 : 0) | (y < .14 ? 16 : y > 2.26 ? 32 : 0);
          }
          if (!mask) throw Error('Obstacle in service entry ' + [u, n].join('/'));
        }
      }
      expect(rear).toBe(true);
      expect(roofs(s, f.x(u, -.42), f.z(u, -.42)).some(y => Math.abs(y - base + .024) < .001)).toBe(true);
      clear++;
    }
    expect(clear).toBe(11);
  });

  it('returns the displayed foot to the upper pavement at the curved west sill', () => {
    const f = edge(plan, 5);
    const y = 38.1635, u = 3.82714, d = .58491;
    const foot = (u: number, d: number, h = y) => onDoorstep(f.x(u, d) - 1152, h, f.z(u, d) + 768);
    expect(foot(u, d)).toBeCloseTo(38.26905, 4);
    // The release has already started at the lip. It remains within
    // two centimetres of the surface until this stone ends.
    expect(Math.abs(foot(u, .626) - apronHeight(5, u, .626))).toBeLessThan(.02);
    for (const t of [3.21, 3.62, u, 4.11, 4.38]) {
      let prev = foot(t, .45);
      for (let i = 46; i <= 73; i++) {
        const cur = foot(t, i / 100);
        expect(Math.abs(cur - prev)).toBeLessThan(.022);
        prev = cur;
      }
      for (const e of [.72, .74, 1, 3]) expect(foot(t, e)).toBeCloseTo(y, 7);
      for (const h of [37.64, 38.59, 44.49]) expect(foot(t, .65, h)).toBe(h);
    }
  });

  it.each([false, true])('measures the roof levels and slits, near = %s', near => {
    const b = build(store, near), s = b.solids.buffers();
    for (const [x, z, h] of [[114, 75, 87.7], [108, 47, 69.4], [139, 44, 80.9], [131, 40, 87],
      [115, 36, 56.5], [115, 38, 59.2]]) {
      expect(roofs(s, x, z).some(y => Math.abs(y - h) < .0001), [x,z,h].join('/')).toBe(true);
    }
    const f = edge(plan, 2), p = b.walls.pos.out;
    const centres: number[] = [];
    for (let i = 0; i < p.length; i += 12) {
      const v = (p[i] - f.bx) * f.nx + (p[i + 2] - f.bz) * f.nz;
      if (Math.abs(v - .029) > .0001 || Math.abs(p[i + 1] - 59.19) > .0001) continue;
      const u = ((p[i] + p[i + 3]) / 2 - f.bx) * f.rx + ((p[i + 2] + p[i + 5]) / 2 - f.bz) * f.rz;
      centres.push(u);
    }
    expect(centres).toHaveLength(27);
    centres.forEach((x, k) => expect(x).toBeCloseTo(1.149 + 2.254 * k, 4));
    if (near) expect(b.low.count).toBeGreaterThan(0);
    else expect(b.low.count + b.glows.length).toBe(0);
  });

  it('keeps the sloped wire net permeable above the roof', () => {
    const f = edge(plan, 2), mesh = build(store, true).solids.buffers();
    let blocked = 0;
    for (let i = 0; i < 29; i++) for (let j = 0; j < 31; j++) {
      const p = f.p(26.58 + .987 * i, 0, -7.47 - .773 * j);
      const h = roofs(mesh, p[0], p[2]);
      expect(h.some(y => Math.abs(y - 69.4) < .0001)).toBe(true);
      if (h.some(y => y > 73)) blocked++;
    }
    expect(blocked).toBeGreaterThan(180);
    expect(blocked).toBeLessThan(590);
  });

  it('keeps entrances at the measured pavement and one storey above it', () => {
    const o = build(store, true), rooms = o.walls.fronts, mesh = o.solids.buffers();
    expect(rooms).toHaveLength(30 * 12);
    expect(o.glows).toHaveLength(30 * 15);
    let upper = 0, doors = 0;
    for (let i = 0; i < rooms.length; i += 12) if (rooms[i + 11] > 0 && rooms[i + 1] > 44) {
      expect(rooms[i + 1]).toBeCloseTo(LANDING + .04, 5);
      upper++;
    }
    for (const [side, list] of Object.entries(HALC_DOORS)) {
      const f = edge(plan, +side);
      for (const u of list!) {
        const y = halcPavement(+side, u);
        if (+side === 10) {
          expect(roofs(mesh, f.x(u, .22), f.z(u, .22)).some(h => Math.abs(h - y - .021) < .001)).toBe(true);
        } else {
          let found = false;
          for (let i = 0; i < rooms.length; i += 12) {
            if (rooms[i + 11] < 1.72 || Math.abs(rooms[i + 1] - y - .041) > .001) continue;
            const a = rooms[i] + rooms[i + 3] * rooms[i + 10], b = rooms[i + 2] + rooms[i + 4] * rooms[i + 10];
            if (Math.hypot(a - f.x(u, .04), b - f.z(u, .04)) < .001) found = true;
          }
          expect(found, side + '/' + u).toBe(true);
        }
        doors++;
      }
    }
    expect([doors, upper]).toEqual([16, 2]);
  });

  it('keeps each public passage open to the lobby with all hardware beside or above it', () => {
    const o = build(store, true), mesh = o.walls.buffers();
    const { position, face, grid, wall } = mesh.attributes;
    const p = position.array, f = face.array, g = grid.array, w = wall.array;
    const opened = new Set<string>();
    // The door is recessed behind the fixed glass. Its image uses
    // the same room, UVs and brightness as the sides and transom.
    for (let i = 0; i < f.length; i += 4) {
      if (f[i] !== FRONT.pane || f[i + 3] !== PANE.open) continue;
      const j = i / 4 * 3;
      expect(f[i + 2]).toBe(SHOP.lobby);
      expect(g[i + 3]).toBe(1);
      expect(g[i + 2]).toBeGreaterThan(1.74);
      expect(w[i + 4] - w[i]).toBeCloseTo(g[i + 2], 5);
      expect(w[i + 9]).toBeCloseTo(2.26, 5);
      expect(w[i - 28]).toBe(w[i]);
      expect(w[i - 16]).toBe(w[i + 4]);
      expect(w[i + 17]).toBe(w[i + 9]);
      for (const k of [-32, -16, 16]) {
        expect(f[i + k + 3]).toBe(PANE.hall);
        expect(g[i + k + 3]).toBe(0);
        for (let t = 0; t < 3; t++) {
          expect(f[i + k + t]).toBe(f[i + t]);
          expect(g[i + k + t]).toBe(g[i + t]);
        }
        expect(w[i + k + 2]).toBe(w[i + 2]);
        expect(w[i + k + 3]).toBe(w[i + 3]);
      }
      const length = g[i + 2], radius = length / 2 - .035;
      const dx = (p[j + 3] - p[j]) / length, dz = (p[j + 5] - p[j + 2]) / length;
      const x = (p[j] + p[j + 3]) / 2, z = (p[j + 2] + p[j + 5]) / 2;
      opened.add([x, z].map(v => v.toFixed(3)).join('/'));
      for (const t of [j - 21, j - 12, j + 12]) {
        const depth = (p[t + 2] - z) * dx - (p[t] - x) * dz;
        expect(depth).toBeCloseTo(HALC_RECESS + .04, 4);
      }
      // Reject even a triangle whose bounds enter this clear prism.
      for (const s of [o.solids, o.low, o.walls]) {
        const points = s.pos.out, ix = s.index.out;
        for (let q = 0; q < ix.length; q += 3) {
          let a = 63;
          for (let k = 0; k < 3; k++) {
            const v = 3 * ix[q + k], y = points[v + 1] - p[j + 1] + w[i + 1];
            const u = (points[v] - x) * dx + (points[v + 2] - z) * dz;
            const d = (points[v + 2] - z) * dx - (points[v] - x) * dz;
            a &= (u < -radius ? 1 : u > radius ? 2 : 0) |
              (d < .0001 ? 4 : d > HALC_RECESS + .26 ? 8 : 0) | (y < .16 ? 16 : y > 2.1 ? 32 : 0);
          }
          if (!a) throw Error('Hardware in doorway ' + [x, z, q].join('/'));
        }
      }
      i += 12;
    }
    const entries = new Set<string>();
    for (const side of [2, 5, 6, 11]) {
      const e = edge(plan, side);
      for (const u of HALC_DOORS[side]!) entries.add([e.x(u, -HALC_RECESS), e.z(u, -HALC_RECESS)].map(v => v.toFixed(3)).join('/'));
    }
    expect(entries.size).toBe(10);
    expect(opened).toEqual(entries);
  });

  it('puts each open threshold in one room and covers the east join with a mullion', () => {
    const storeFront = build(store, true), { fronts } = storeFront.walls;
    const xyz = storeFront.solids.pos.out;
    let split = 0, checked = 0;
    for (let i = 0; i < fronts.length; i += 12) {
      const [x, y, z, rx, rz, w, h, , , , u, width] = fronts.slice(i, i + 12);
      if (!width || y > 43) continue;
      const rooms = partsOf(w);
      expect(Math.floor((u - width / 2) / w * rooms)).toBe(Math.floor((u + width / 2) / w * rooms));
      for (let j = 1; j < rooms; j++) {
        const a = j / rooms * w;
        expect(Math.abs(u - a)).toBeGreaterThan(width / 2 + .037);
        for (const along of [a - .037, a + .037]) for (const high of [y, y + h]) {
          let near = Infinity;
          for (let j = 0; j < xyz.length; j += 3) {
            const dx = xyz[j] - x - along * rx + .037 * rz;
            const dz = xyz[j + 2] - z - along * rz - .037 * rx;
            near = Math.min(near, Math.hypot(dx, xyz[j + 1] - high, dz));
          }
          expect(near).toBeLessThan(.0001);
        }
        split++;
      }
      checked++;
    }
    // One additional static doorway on the south side.
    expect([checked, split]).toEqual([11, 1]);
  });

  it('closes the folds of the five street posts all the way to the stone', () => {
    const mesh = build(store, true).solids.buffers();
    for (const i of [0, 3, 4, 5, 6]) {
      const a = edge(plan, i), b = edge(plan, i ? i - 1 : 11);
      const x = b.bx + .04 * (a.nx + b.nx), z = b.bz + .04 * (a.nz + b.nz);
      const levels = roofs(mesh, x, z);
      for (const top of [43.89, 48.18]) expect(levels.some(h => Math.abs(h - top) < .0001)).toBe(true);
      expect(levels.some(h => Math.abs(h - halcPavement(i ? i - 1 : 11, 0)) < .024)).toBe(true);
    }
  });

  it('keeps the displayed foot on each apron and releases it at the two edges', () => {
    const mesh = build(store, true).solids.buffers();
    let checked = 0;
    for (const side of [2, 5, 6, 11]) {
      const f = edge(plan, side);
      for (const u of HALC_DOORS[side]!) {
        const low = halcPavement(side, u) - .27;
        const foot = (t: number, d: number, y = low) =>
          onDoorstep(f.x(t, d) - 1152, y, 768 + f.z(t, d));
        for (const offset of [-.6, 0, .6]) {
          const t = u + offset;
          for (const d of [-.45, -.35, -.09, .051, .207, .458]) {
            const heights = roofs(mesh, f.x(t, d), f.z(t, d));
            const above = foot(t, d);
            expect(above).toBeGreaterThan(low + .14);
            expect(above).toBeCloseTo(apronHeight(side, t, d), 6);
            expect(Math.max(...heights.filter(y => y < low + 1)), [side, u, d].join('/')).toBeCloseTo(above, 4);
            expect(foot(t, d, above + .07)).toBe(above + .07);
          }
          expect(foot(t, .542)).toBeCloseTo((apronHeight(side, t, .542) + low) / 2, 6);
          for (const d of [-HALC_RECESS, .626, .79, 2.2, 6, 12]) expect(foot(t, d)).toBeCloseTo(low, 8);
          for (const y of [low - 2, LANDING, 45.2]) expect(foot(t, .095, y)).toBe(y);
        }
        const beyond = halcHalf(side, u) + .01;
        for (const dx of [-beyond, beyond]) expect(foot(u + dx, .17)).toBe(low);
        let last = low, peak = 0;
        for (let j = -100; j <= 66; j++) {
          const v = foot(u, j / 100);
          peak = Math.max(peak, Math.abs(v - last));
          last = v;
        }
        expect(peak).toBeLessThan(.04);
        checked++;
      }
    }
    expect(checked).toBe(10);
    const back = edge(plan, 10);
    for (const u of HALC_DOORS[10]!) {
      const y = halcPavement(10, u) - .09;
      expect(onDoorstep(back.x(u, .15) - 1152, y, 768 + back.z(u, .15))).toBe(y);
    }
  });

  it('holds the south arrival level across the recessed threshold', () => {
    // halc-doors.ts 720, walker 1351128184 at 1798100325.45
    // and one frame later. The whole drop once took two frames.
    const a = onDoorstep(-1049.268895, 38.232489, 845.248054);
    const b = onDoorstep(-1049.258733, 38.221399, 845.223798);
    expect(a).toBeGreaterThan(38.232489);
    expect(b).toBeGreaterThan(38.221399);
    expect(a).toBeGreaterThan(38.58);
    expect(Math.abs(a - b)).toBeLessThan(.0001);
    // At 1798100406.65 a fading visitor's centre is 53.24 cm inside.
    const c = onDoorstep(-1049.31587, 38.16511, 845.05591);
    expect(c).toBeCloseTo(apronHeight(2, 1.06332, 0), 4);
  });

  it.each([false, true])('keeps all new sky occlusion inside the actual building, bare = %s', bare => {
    for (const e of [true, false]) {
      const original = e ? east() : before();
      if (e) original.tiles[8]!.props.find(p => p.x === 738 && p.z === 9347)!.a++;
      const old = rasterOf(original, bare), now = rasterOf(e ? east() : sheet, bare);
      let changed = 0;
      for (let i = 0; i < old.length; i++) {
        if (now[i] === old[i]) continue;
        const x = (i % (SHEET / FINE) + .5) * FINE + (e ? 1 : -3) * TILE;
        const z = (Math.floor(i / (SHEET / FINE)) + .5) * FINE - 2 * TILE;
        expect(inside(x, z)).toBe(true);
        expect(now[i]).toBeGreaterThan(old[i]);
        expect(roofsAt(x, z)).toBeCloseTo(now[i], 4);
        changed++;
      }
      expect(changed).toBe(e ? 425 : 1);
    }
  });
});

const solid = build(store, false).solids.buffers();
function roofsAt(x: number, z: number) {
  const tops = roofs(solid, x, z);
  return Math.max(...tops.filter(y => [56.5, 59.2, 69.4, 80.9, 87].some(h => Math.abs(h - y) < .0001)));
}
