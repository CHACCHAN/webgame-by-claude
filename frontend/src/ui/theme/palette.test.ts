import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VEHICLE_ORDER } from '../../game/vehicle/carSpecs';
import { JET_ORDER } from '../../game/vehicle/jets';
import { TANK_ORDER } from '../../game/vehicle/tanks';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const files = (dir: string) =>
  readdirSync(new URL(dir, import.meta.url), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.(css|tsx?)$/.test(f) && !/\.test\./.test(f))
    .map((f) => dir + f);
/** #rgb, #rrggbb(aa), rgb(1 …, hsl(…: not `url(#…)`, not `rgb(var(…` */
const LITERAL = /(?<!url\()#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b|\brgba?\(\s*[\d.]|\bhsla?\(/gi;

describe('the two palettes', () => {
  it('no literal colour outside tokens.css (the interface) and instruments.css (the vehicles’ instruments)', () => {
    const looked = [...files('./'), ...files('../hud/')].filter((f) => !/\/(tokens|instruments)\.css$/.test(f));
    expect(looked.length).toBeGreaterThan(40);
    expect(looked.flatMap((f) => [...read(f).matchAll(LITERAL)].map((m) => `${f}: ${m[0]}`))).toEqual([]);
    expect(read('./instruments.css').match(LITERAL)).toBeNull(); // (triplets)
  });

  it('every vehicle’s instruments have colours of their own', () => {
    const css = read('./instruments.css');
    for (const id of new Set([...VEHICLE_ORDER, ...TANK_ORDER, ...JET_ORDER])) expect(css, id).toMatch(new RegExp(`(^|[\\s,}])\\.m-${id}\\s*[,{]`));
  });
});
