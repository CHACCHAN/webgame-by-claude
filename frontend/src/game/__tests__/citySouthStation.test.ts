import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Mesh, MeshBasicMaterial, Raycaster, Triangle, Vector3 } from 'three';
import { geometryOf } from '../city/CityStream';
import { buildNear } from '../city/build';
import { decodeSheet, EDGE, FLOOR, KIND, LEVEL, PART, type Sheet } from '../city/format';
import { storeys } from '../city/floors';
import { Walls, type HouseOut } from '../city/houses';
import { Solids, STUFF, Wires, type Buffers } from '../city/mesh';
import { LANE_RED, MARK } from '../city/paving';
import { GLOW, Plane } from '../city/shops';
import { southFacade } from '../city/southStation';
import { southDeck } from '../city/southPaving';
import { withStations } from '../city/stations';

const walls = [
  { name: 'south entrance', corner: [-896, 1024] as const, ax: -783.21, az: 1168.8, bx: -902.22, bz: 1192.32, base: 36.9, roof: 55.7 },
  { name: 'terminal', corner: [-896, 1152] as const, ax: -889.3, az: 1242.68, bx: -734.47, bz: 1211.54, base: 35.5, roof: 62 },
];
function make({ corner, ax, az, bx, bz, base }: typeof walls[number]) {
  const faces = new Walls(), low = new Solids(), tall = new Solids(), wires = new Wires();
  const out: HouseOut = {
    solids: new Solids(), low, walls: faces, stops: [], glows: [], names: new Map(), corner,
    street: { tall, low, wires, faces, boards: { guides: [], plates: [] }, lamps: [], posts: [] },
  };
  return { out, tall, low, wires, f: new Plane(ax - corner[0], az - corner[1], bx - corner[0], bz - corner[1], base, Math.hypot(ax - bx, az - bz)) };
}
const valid = ({ attributes, index }: Buffers) => {
  const pos = attributes.position.array;
  if (!pos.every(Number.isFinite) || !index.every((i) => i * 3 < pos.length)) return false;
  const t = new Triangle();
  for (let j = 0; j < index.length; j += 3) {
    t.a.fromArray(pos, index[j] * 3);
    t.b.fromArray(pos, index[j + 1] * 3);
    t.c.fromArray(pos, index[j + 2] * 3);
    if (t.getArea() < 1e-7) return false;
  }
  return true;
};
function marks(mesh: Buffers, f: Plane, a: number, b: number, y: number, high: number, at: number) {
  const p = mesh.attributes.position.array;
  let count = 0;
  for (let i = 0; i < p.length; i += 3) {
    const dx = p[i] - f.bx, dz = p[i + 2] - f.bz, u = f.rx * dx + f.rz * dz;
    if (u < a || u > b || p[i + 1] < y || p[i + 1] > high) continue;
    if (Math.abs(dx * f.nx + dz * f.nz - at) < 0.002) count++;
  }
  return count;
}

describe('the two sides of 甲州街道', () => {
  for (const [i, wall] of walls.entries()) {
    it('rejects a changed survey before emitting any vertices at the ' + wall.name, () => {
      const { out, f, tall } = make(wall);
      expect(southFacade(out, f, wall.roof - 0.36)).toBe(false);
      for (const moved of [{ base: wall.base + 0.5 }, { ax: wall.ax + 1 }, { bz: wall.bz - 2 }]) {
        expect(southFacade(out, make({ ...wall, ...moved }).f, wall.roof)).toBe(false);
      }
      expect(southFacade({ ...out, corner: undefined }, f, wall.roof)).toBe(false);
      expect(tall.count + out.walls.count + out.solids.count + out.low.count).toBe(0);
      expect(out.glows).toEqual([]);
    });
    it('keeps the ' + wall.name + ' in existing batches, above the lower floor, clear of the road', () => {
      const { out, f, tall, low } = make(wall);
      expect(southFacade(out, f, wall.roof)).toBe(true);
      const meshes = [out.solids, low, tall, out.walls].map((m) => m.buffers());
      for (const m of meshes) {
        expect(valid(m)).toBe(true);
        const arr = m.attributes.position.array;
        let deepest = 0, low = Infinity;
        for (let j = 0; j < arr.length; j += 3) {
          const d = (arr[j] - f.bx) * f.nx + (arr[j + 2] - f.bz) * f.nz;
          low = Math.min(low, arr[j + 1]);
          if (arr[j + 1] < 47.12) deepest = Math.max(d, deepest);
        }
        expect(low).toBeGreaterThan(43.3);
        expect(deepest).toBeLessThan(i ? 0.49 : 1.56);
      }
      expect(meshes.reduce((n, m) => n + m.index.length / 3, 0)).toBeLessThan(7600);
      expect(out.stops).toEqual([]);
      expect(out.street?.posts).toEqual([]);
      expect(out.street?.lamps).toEqual([]);
      expect(out.glows.length % GLOW).toBe(0);
      expect(out.glows.every(Number.isFinite)).toBe(true);
      for (let j = 0; j < out.glows.length; j += GLOW) {
        expect(out.glows.slice(j + 6, j + 9)).toEqual([0, 0, 0]);
        expect(out.glows[j + 9]).toBeGreaterThan(45);
      }
    });
  }
  it('has a pitched atrium at each end and lettering on its own frame above the lower roof', () => {
    const { out, f, tall } = make(walls[0]);
    southFacade(out, f, walls[0].roof);
    expect(marks(tall.buffers(), f, 18.8, 31.8, 56.01, 59.49, 0.85)).toBeGreaterThan(120);
    for (const centre of [5.36, 84.08]) {
      expect(marks(tall.buffers(), f, centre - 0.02, centre + 0.02, 57.76, 57.83, 0.37)).toBe(1);
    }
  });
  it('has two opposed flights, a transfer level, a glazed corner and light behind the frit', () => {
    const { out, f, tall } = make(walls[1]);
    southFacade(out, f, walls[1].roof);
    expect(marks(tall.buffers(), f, 139, 147, 51.55, 53.13, 0.93)).toBeGreaterThan(120);
    // Eight pools of ceiling light on the wall under the stair, in
    // the same batch as the lights. Each has a gradient across it.
    const m = tall.buffers(), p = m.attributes.position.array, red = m.attributes.look.array;
    const samples = [];
    for (let i = 0; i < p.length; i += 3) {
      const d = (p[i] - f.bx) * f.nx + (p[i + 2] - f.bz) * f.nz;
      if (Math.abs(d - 0.176) < 0.002 && Math.abs(p[i + 1] - 48.04) < 0.002) samples.push(red[i / 3 * 4]);
    }
    expect(samples.filter((v) => v > 125)).toHaveLength(8);
    expect(Math.min(...samples)).toBeLessThan(85);
    expect(marks(tall.buffers(), f, 37, 129, 48.88, 58.1, 0.43)).toBe(2 * 56 * 4);
    expect(marks(out.low.buffers(), f, 141, 149, 44.39, 49.01, 0.316)).toBe(4 * 23);
    expect(marks(out.low.buffers(), f, 135, 147, 51.19, 57.81, 0.416)).toBe(4 * 33);
    expect(marks(out.solids.buffers(), f, 153, 158, 48, 63, 0.88)).toBeGreaterThan(40);
  });
});

const file = new URL('../../../public/city/shinjuku/-2_2.bin', import.meta.url);
const sheet = (): Sheet => withStations(decodeSheet(gunzipSync(readFileSync(file))));
describe.skipIf(!existsSync(file))('the delivered south bridge', () => {
  it('sees past all four banks of gates to the common concourse while keeping the storey beneath', () => {
    const { walls: skin, tall, solids, little } = buildNear(sheet(), 1, () => 0.68)!;
    const material = new MeshBasicMaterial(), f = make(walls[0]).f;
    const [wall, lit, metal, near] = [skin, tall, solids, little].map((m) => new Mesh(geometryOf(m, new Vector3()), material));
    const hit = (u: number, y: number) => {
      const origin = new Vector3(f.x(u, 2), y, f.z(u, 2));
      return new Raycaster(origin, new Vector3(-f.nx, 0, -f.nz), 0, 15)
        .intersectObjects([wall, lit, metal, near], false)[0];
    };
    for (let i = 0; i < 4; i++) {
      const x = 11.10 + (i + 0.5) * (55.82 - 11.10) / 7;
      const deep = hit(x, 46.17), below = hit(x, 43.02);
      expect(deep.distance).toBeCloseTo(14.6, 2);
      expect(deep.object).toBe(wall);
      // The surveyed roof line from (-902.23,1192.28) to
      // (-826.53,1177.32) sits 41 mm behind the main outline.
      expect(below.object).toBe(wall);
      expect(below.distance).toBeCloseTo(2.041, 2);
      const reader = hit(x + 0.51, 45.17);
      expect(reader.distance).toBeCloseTo(4.585, 2);
      expect(reader.object).toBe(lit);
      expect(tall.attributes.look.array[reader.face!.a * 4 + 3]).toBe(STUFF.board);
    }
  });
  it('limits the red resin to the two outside lanes, following the bend, with no invented crossing', () => {
    const t = sheet().tiles[5]!, list = storeys(t, [-896, 1152], 123), layer = list.find((q) => q.floor.id === 38)!.layer!;
    const area = [0, 0], bounds = [Infinity, -Infinity];
    for (let i = 0; i < layer.index.length; i += 3) {
      const p = layer.index[i];
      if (layer.area[4 * p + 1] !== MARK.colour) continue;
      const tri = new Triangle(...layer.index.slice(i, i + 3).map((j) => new Vector3().fromArray(layer.pos, j * 3)));
      const c = tri.getMidpoint(new Vector3());
      expect(layer.area[4 * p]).toBe(KIND.road);
      expect(layer.area[4 * p + 2]).toBe(LANE_RED);
      const offset = c.z - (55.3 - c.x * 0.228);
      expect(offset >= 0 && offset < 4.4 || offset > 17 && offset < 24).toBe(true);
      area[offset > 10 ? 1 : 0] += tri.getArea();
      for (const j of layer.index.slice(i, i + 3)) {
        bounds[0] = Math.min(bounds[0], layer.at[2 * j]);
        bounds[1] = Math.max(bounds[1], layer.at[2 * j]);
      }
    }
    for (const a of area) expect(a).toBeGreaterThan(350);
    expect(bounds[0]).toBeCloseTo(-3.03, 1);
    expect(bounds[1]).toBeCloseTo(-0.16, 1);
    expect(t.bars.filter((b) => b.level === LEVEL.deck && b.zebra)).toHaveLength(0);
    expect(southDeck([-896, 1152], FLOOR.rail, 38)).toBe(false);
    expect(southDeck([-768, 1152], FLOOR.street, 38)).toBe(false);
    expect(southDeck([-896, 1152], FLOOR.street, 39)).toBe(false);
  });
  it('leaves plain ground, adjacent decks and the opposite pavement uncoloured', () => {
    const s = sheet();
    const red = (k: number) => {
      // The medium worker passes no roads to buildNear. Its plain floor
      // sees only this deck's lane markings in the colour channel.
      const tile = buildNear(s, k, () => 0.68)!;
      const attrs = tile.ground.attributes, area = attrs.area.array;
      let n = 0;
      for (let i = 0; i < area.length; i += 4) {
        if (area[i + 1] !== MARK.colour) continue;
        n++;
        const y = attrs.position.array[i * 3 / 4 + 1];
        if (area[i] !== KIND.road || y < 44.1 || y > 45.36) throw Error('escaped the carriageway at ' + y);
      }
      return n;
    };
    expect(red(1)).toBe(0);
    expect(red(4)).toBe(0);
    expect(red(6)).toBe(0);
    expect(red(5)).toBeGreaterThan(100);
  });
  it('attaches both fronts and replaces high mesh by open rails without changing the wheel stops', () => {
    const s = sheet(), t = s.tiles[5]!, gate = buildNear(s, 1, () => 0.68)!;
    const terminal = buildNear(s, 5, () => 0.68)!;
    const part = t.parts.find((q) => q.t === PART.edge && q.p[0] === 38)!;
    expect(part.p[1]).toBe(EDGE.net);
    part.p[1] = EDGE.railings;
    const control = buildNear(s, 5, () => 0.68)!;
    expect(terminal.stops).toEqual(control.stops);
    expect(marks(gate.tall, make(walls[0]).f, 18.8, 31.8, 56.01, 59.49, 0.85)).toBeGreaterThan(120);
    expect(marks(terminal.tall, make(walls[1]).f, 139, 147, 51.55, 53.13, 0.93)).toBeGreaterThan(120);
    // Other tracks may have nets in the same tile. Inspect only the
    // long edges in front of the station and the bus terminal.
    const attr = terminal.little.attributes, look = attr.look.array, pos = attr.position.array;
    const nets = [];
    for (let i = 0; i < pos.length; i += 3) {
      if (look[i / 3 * 4 + 3] !== STUFF.net) continue;
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      if (x > 12 && x < 110 && y > 45.3 && y < 48.1) nets.push([x, y, z]);
    }
    expect(nets).toEqual([]);
  });
});
