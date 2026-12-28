import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { CLAD, TOWER, TOWERS, cladOf, towerKey } from './cladding';
import { USE, decodeSheet, type Building } from './format';
import { FRONT } from './fronts';
import { COCOON, isCocoon } from './cocoonShape';
import { lookOf } from './houses';
import { area2 } from './mesh';
import { MOST } from './RedLampsView';
import { RED, redLamps } from './redlamps';

const PACK = 'public/city/shinjuku/';
const high = () => {
  const out: { b: Building; H: number; A: number }[] = [];
  for (const f of readdirSync(PACK)) {
    if (!/^-?\d+_-?\d+\.bin$/.test(f)) continue;
    for (const t of decodeSheet(new Uint8Array(gunzipSync(readFileSync(PACK + f)))).tiles) for (const b of t?.buildings ?? []) {
      const H = Math.max(b.height, ...b.roofs.map((r) => Math.max(...r.y))) / 10;
      if (H > TOWER) out.push({ b, H, A: Math.abs(area2(b.ring.map((v) => v / 100))) / 2 });
    }
  }
  return out;
};

describe.skipIf(!existsSync(PACK))('the towers of the town', () => {
  const all = high();
  it('finds each of the known ones in the pack, once', () => {
    const keys = all.map((t) => towerKey(t.H, t.A));
    for (const k of Object.keys(TOWERS)) expect(keys.filter((q) => q === k), k).toHaveLength(1);
  });
  it('hangs neither mortar nor brick nor boards on them, and gives none the front of a small house, a school or a car park', () => {
    expect(all.length).toBeGreaterThan(100);
    for (const { b, A } of all) {
      const l = lookOf(b, Math.imul(b.ring[0] + 7919 * b.ring[1], 31) + b.height, 0.3, A);
      expect([FRONT.curtain, FRONT.ribbon, FRONT.office, FRONT.hotel, FRONT.flats]).toContain(l.front);
      expect([CLAD.curtain, CLAD.panel, CLAD.granite, CLAD.slab, CLAD.coat, CLAD.mosaic, CLAD.border]).toContain(l.clad.clad);
      expect(l.storey, `${l.storeys} storeys`).toBeGreaterThan(2.4), expect(l.storey).toBeLessThan(6);
      if (b.use === USE.flats && l.front === FRONT.flats) expect(l.balcony).toBe(true);
    }
  });
  it('has a colour for every dice', () => {
    for (const front of Object.values(FRONT)) for (let k = 0; k < 300; k++) expect(cladOf(front, USE.office, 30, k, true).colour).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('puts red lamps on every house over 60 m, at its corners, up to its top, and they all fit', () => {
    let n = 0;
    for (const { b, H: survey } of all) {
      const H = isCocoon(b) ? COCOON.top : survey;
      const out: number[] = [];
      redLamps(b, out);
      if (b.build === 3) continue;
      expect(out.length % RED).toBe(0), expect(out.length / RED).toBeGreaterThanOrEqual(4), (n += out.length / RED);
      const x = b.ring.filter((_, i) => i % 2 === 0), z = b.ring.filter((_, i) => i % 2 === 1);
      for (let k = 0; k < out.length; k += RED) {
        expect(out[k]).toBeGreaterThan(Math.min(...x) / 100 - 6), expect(out[k]).toBeLessThan(Math.max(...x) / 100 + 6), expect(out[k + 2]).toBeGreaterThan(Math.min(...z) / 100 - 6), expect(out[k + 2]).toBeLessThan(Math.max(...z) / 100 + 6);
        expect(out[k + 1] - b.base / 10).toBeLessThan(H + 21), expect(out[k + 1] - b.base / 10).toBeGreaterThan(20), expect(out[k + 3]).toBeLessThan(1);
      }
      if (H < 150) for (let k = 3; k < out.length; k += RED) expect(out[k]).toBe(-1);
    }
    expect(n).toBeLessThan(MOST * 0.8);
  });
});
