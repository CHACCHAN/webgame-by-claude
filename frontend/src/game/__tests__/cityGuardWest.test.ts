import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeSheet, PER, SHEET, TILE, type Building } from '../city/format';
import { guardWest, westBlock, type West } from '../city/guardWest';
import { lookFor, Walls, type HouseOut } from '../city/houses';
import { STUFF, Solids, type Buffers } from '../city/mesh';

const PACK = 'public/city/shinjuku';
const addresses: Record<West, string> = {
  song: '-2_1/4/26', wedge: '-2_1/4/7', tracks: '-2_1/4/17', yellow: '-2_1/8/23', moving: '-2_1/8/28',
  arc: '-2_1/4/0', sweep: '-2_1/4/19', school: '-2_1/4/13',
  steps: '-3_1/11/16', fins: '-3_1/10/4', grid: '-3_1/9/0', blue: '-3_1/1/10',
};
const blocks = new Map<West, { b: Building; x: number; z: number }>();

class Feet extends Solids {
  bases: number[][] = [];
  override box(...args: Parameters<Solids['box']>) {
    const [x, z, y0, y1, w, depth] = args;
    if (Math.abs(w - 0.42) < 1e-5 && Math.abs(depth - 0.44) < 1e-5) this.bases.push([x, z, y0, y1]);
    super.box(...args);
  }
}

function inside(x: number, z: number, q: readonly number[]) {
  let odd = false;
  for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) {
    if ((q[i + 1] > z) !== (q[j + 1] > z) &&
        x < q[i] + (q[j] - q[i]) * (z - q[i + 1]) / (q[j + 1] - q[i + 1])) odd = !odd;
  }
  return odd;
}

function draw(id: West, near: boolean, plain = false) {
  const { b, x, z } = blocks.get(id)!;
  const l = lookFor(b, 0.95), solids = new Feet(plain), out: HouseOut = {
    solids, low: new Solids(plain), walls: new Walls(), stops: [], glows: [], names: new Map(),
  };
  const reserved = guardWest(out, b, b.ring.map((n) => n / 100), l, near);
  return { out, x, z, reserved, l, bases: solids.bases };
}

// Project just the faces through the in-game eye. guard-e is 2000×1333,
// with the same horizontal field as the 16:9 screen. No photographic roll.
function bounds(id: West) {
  const { out, x, z } = draw(id, true);
  const board = id === 'wedge' || id === 'tracks';
  const mesh = board ? out.walls.buffers() : out.solids.buffers();
  const v = mesh.attributes.position.array, material = mesh.attributes.look?.array;
  const u: number[] = [], t: number[] = [], a = -110.857 * Math.PI / 180, b = 12.458 * Math.PI / 180;
  for (let i = 0; i < v.length / 3; i++) {
    if (board ? i >= 4 : material[4*i + 3] !== STUFF.board) continue;
    const dx = x + v[i*3] + 832.68, dy = v[i*3 + 1] - 34.514, dz = z + v[i*3 + 2] - 700.334;
    const along = dx * Math.sin(a) - dz * Math.cos(a);
    const scale = 1862.107 / (along * Math.cos(b) + dy * Math.sin(b));
    u.push(1000 + scale * (dx * Math.cos(a) + dz * Math.sin(a)));
    t.push(666.5 - scale * (dy * Math.cos(b) - along * Math.sin(b)));
  }
  return [Math.min(...u), Math.min(...t), Math.max(...u), Math.max(...t)];
}

function smallest(mesh: Buffers) {
  const p = mesh.attributes.position.array, ii = mesh.index;
  let area = Infinity;
  for (let i = 0; i < ii.length; i += 3) {
    const a = 3 * ii[i], b = 3 * ii[i + 1], c = 3 * ii[i + 2];
    const ux = p[b] - p[a], uy = p[b+1] - p[a+1], uz = p[b+2] - p[a+2];
    const vx = p[c] - p[a], vy = p[c+1] - p[a+1], vz = p[c+2] - p[a+2];
    area = Math.min(area, Math.hypot(uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx) * 0.5);
  }
  return area;
}

describe.skipIf(!existsSync(PACK + '/index.json'))('the skyline over 新宿大ガード', () => {
  beforeAll(() => {
    for (const file of readdirSync(PACK).filter((s) => /^-?\d+_-?\d+\.bin$/.test(s))) {
      const sheet = decodeSheet(gunzipSync(readFileSync(PACK + '/' + file)));
      sheet.tiles.forEach((t, k) => t?.buildings.forEach((b, n) => {
        const id = westBlock(b);
        if (!id) return;
        expect(addresses[id]).toBe(`${sheet.i}_${sheet.j}/${k}/${n}`);
        expect(blocks.has(id)).toBe(false);
        blocks.set(id, { b, x: sheet.i * SHEET + k % PER * TILE, z: sheet.j * SHEET + Math.floor(k / PER) * TILE });
      }));
    }
  }, 30000);

  it('selects each address exactly once in the complete city pack', () => {
    expect([...blocks.keys()].sort()).toEqual(Object.keys(addresses).sort());
    for (const { b } of blocks.values()) {
      expect(westBlock({ ...b, height: b.height + 1 })).toBeUndefined();
      expect(westBlock({ ...b, ring: [...b.ring.slice(2), ...b.ring.slice(0, 2)] })).toBeUndefined();
    }
  });

  it('holds the five advertising faces in the photographed gaps between the towers', () => {
    for (const [id, target] of [
      ['song', [1156, 574, 1253, 748]], ['wedge', [1277, 630, 1396, 730]],
      ['tracks', [1028, 774, 1182, 882]], ['yellow', [766, 625, 940, 731]],
      ['moving', [658, 578, 760, 713]],
    ] as const) {
      const measured = bounds(id);
      expect(Math.max(...target.map((v, i) => Math.abs(v - measured[i]))), id + ' at ' + measured.map(Math.round)).toBeLessThan(20);
    }
  });

  it('seats every rear plinth on the terrace directly below it', () => {
    for (const [id, count] of [['wedge', 5], ['tracks', 4], ['yellow', 5], ['moving', 4], ['school', 8]] as const) {
      const { b } = blocks.get(id)!, { bases } = draw(id, true);
      expect(bases, id).toHaveLength(count);
      for (const [x, z, y0, y1] of bases) {
        const tile = b.roofs.find((roof) => inside(100 * x, 100 * z, roof.ring));
        expect(tile, id).toBeDefined();
        const roof = (b.base + tile!.y[0]) / 10;
        expect(y0, id).toBeLessThan(roof);
        expect(y1, id).toBeGreaterThan(roof);
      }
    }
  });

  it('joins both 7.7 m faces across the school corner', () => {
    const p = draw('school', true).out.walls.buffers().attributes.position.array;
    // The first quad is the large sign. Then three rows make up its return.
    for (let i = 0; i < 4; i++) {
      const j = i * 12;
      expect(Math.hypot(p[j+3] - p[j], p[j+5] - p[j+2])).toBeCloseTo(7.7, 4);
      if (i) expect(Math.hypot(p[j+3] - p[0], p[j+5] - p[2])).toBeLessThan(0.001);
    }
  });

  it('keeps the high-rise profiles and bay pitches on the far sheet', () => {
    for (const id of ['steps', 'fins', 'grid', 'blue'] as const) {
      const far = draw(id, false), near = draw(id, true);
      expect(near.l).toEqual(far.l);
      expect(near.out.solids.pos.out).toEqual(far.out.solids.pos.out);
      if (id !== 'grid') expect(far.out.solids.count).toBeGreaterThan(0);
    }
    for (const id of ['song', 'wedge', 'tracks', 'yellow', 'moving', 'arc', 'sweep', 'school'] as const) {
      expect(draw(id, true).reserved?.length).toBeGreaterThan(0);
      expect(draw(id, false).out.walls.count).toBe(0);
    }
  });

  it('adds neither stops nor degenerate triangles in either level of detail', () => {
    for (const plain of [false, true]) for (const id of blocks.keys()) {
      const { out } = draw(id, true, plain);
      expect(out.stops).toHaveLength(0);
      for (const mesh of [out.walls.buffers(), out.solids.buffers()]) {
        if (!mesh.index.length) continue;
        expect(smallest(mesh), id).toBeGreaterThan(1e-6);
        expect(mesh.attributes.position.array.every((v, i) => Number.isFinite(v) && (i % 3 !== 1 || v > 35)), id).toBe(true);
      }
    }
  });
});
