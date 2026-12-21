import { BoxGeometry, Color, Group, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildLampDepth } from './lampDepth';
import { fieldLayout, lampAt, LampField, LAMP_LIGHT_DROP, LAMP_REACH } from './lampField';
import { LAMP_ACROSS, LAMP_ROW, LAMP_TILE as TILE, SHADE_SIZE, LightAtlas } from './lightAtlas';

function room() {
  const walls = new Mesh(new BoxGeometry(12, 100, 8));
  walls.name = 'town-house';
  const group = new Group().add(walls);
  group.position.set(-370, 109, 785);
  group.updateMatrixWorld(true);
  return group;
}

const fixture = (index: number) => ({ position: new Vector3(-369 + index * 90, 115, 785.4), color: new Color(1, 0.75, 0.4) });

describe('fixed lamp visibility', () => {
  it('matches ray lengths over the whole hemisphere across the four folds, including the source plane', () => {
    const group = room(), lamps = [fixture(0)];
    const p = lampAt(fieldLayout(lamps), 0).sub(group.position);
    p.y -= LAMP_LIGHT_DROP;
    const rows = buildLampDepth(lamps, group);
    let worst = 0, filled = 0;
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const u = (2 * i + 1) / TILE - 1, v = (2 * j + 1) / TILE - 1;
      const ray = new Vector3((u - v) / 2, Math.max(Math.abs(u), Math.abs(v)) - 1, (u + v) / 2).normalize();
      const at = (x: number, dir: number, r: number) => dir === 0 ? Infinity : (Math.sign(dir) * r - x) / dir;
      const expected = Math.min(at(p.x, ray.x, 6), at(p.z, ray.z, 4), LAMP_REACH);
      const value = rows[(j * TILE * LAMP_ACROSS + i) * 4];
      if (value < 255) filled++;
      worst = Math.max(worst, Math.abs(value * LAMP_REACH / 255 - expected));
    }
    expect(filled).toBeGreaterThan(TILE ** 2 * 0.95);
    expect(worst).toBeLessThan(LAMP_REACH / 510 + 1e-4);
  });

  it('preserves the table, last lamp channel and all row boundaries on a round trip', () => {
    const lamps = Array.from({ length: 255 }, (_, i) => fixture(254 - i));
    const group = room(), field = new LampField(new LightAtlas(true));
    const levels = buildLampDepth(lamps, group);
    const bytes = field.atlas.data;
    bytes.fill(11, 0, SHADE_SIZE ** 2 * 4);
    expect(field.show(lamps, levels)).toBe(fieldLayout(lamps));
    expect(field.hasDepth).toBe(true);
    expect(field.atlas.texture.image.height).toBeLessThanOrEqual(2048);
    expect(bytes[SHADE_SIZE ** 2 * 4 - 1]).toBe(11);
    const x = TILE * LAMP_ACROSS - 4, y = TILE * LAMP_ACROSS - 5;
    const i = ((LAMP_ROW + y) * SHADE_SIZE + x) * 4;
    const last = bytes.slice(i, i + 4);
    expect(last[2]).toBeLessThan(50);
    expect([last[0], last[1], last[3]]).toEqual([255, 255, 255]);
    field.show([fixture(1)]);
    expect(field.hasDepth).toBe(false);
    field.show(lamps, levels);
    expect(bytes.slice(i, i + 4)).toEqual(last);
    const low = new LampField(new LightAtlas(false));
    low.show(lamps, levels);
    expect(low.hasDepth).toBe(false);
    expect(low.atlas.texture.image.height).toBe(LAMP_ROW);
  });

  it('takes the nearest face independently of traversal order', () => {
    const group = room(), lamps = [fixture(0)];
    const near = buildLampDepth(lamps, group);
    const outer = group.children[0].clone();
    outer.scale.set(2, 1, 3);
    group.add(outer);
    group.updateMatrixWorld(true);
    group.children.reverse();
    const both = buildLampDepth(lamps, group);
    expect(near.every((b, i) => b === both[i])).toBe(true);
  });

  it('keeps a wall behind geometry inside a fixture', () => {
    const group = room(), lamps = [fixture(0)];
    const expected = buildLampDepth(lamps, group);
    const bracket = new Mesh(new BoxGeometry(0.16, 0.28, 0.24));
    bracket.name = 'town-concrete';
    bracket.position.copy(lampAt(fieldLayout(lamps), 0)).sub(group.position);
    bracket.position.y -= LAMP_LIGHT_DROP;
    group.add(bracket);
    group.updateMatrixWorld(true);
    const result = buildLampDepth(lamps, group);
    expect(result.every((b, i) => b === expected[i])).toBe(true);
  });
});
