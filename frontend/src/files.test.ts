import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fileStamps } from '../build/file-stamps';
import { asset } from './files';

const src = fileURLToPath(new URL('.', import.meta.url));

describe('files with fixed names', () => {
  it('have a stamp of their content each', () => {
    const stamps = fileStamps(fileURLToPath(new URL('../public', import.meta.url)));
    expect(stamps['/models/cars/hayate.glb']).toMatch(/^[0-9a-f]{8}$/);
    expect(stamps['/img/vehicles/hayate.webp']).toMatch(/^[0-9a-f]{8}$/);
    // (what has a stamp of its own is not among them: the city's pack, the course films)
    expect(Object.keys(stamps).filter((f) => !/^\/(audio|img|models|textures)\//.test(f))).toEqual([]);
  });

  it('are asked for as they are where there are no stamps (the dev server, tools, tests)', () => {
    expect(asset('/models/cars/hayate.glb')).toBe('/models/cars/hayate.glb');
  });

  it('are asked for with it everywhere', () => {
    const plain: string[] = [];
    for (const file of readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(tsx?|css)$/.test(f) && !/\.test\.ts$|__tests__/.test(f))) {
      readFileSync(src + file, 'utf8').split('\n').forEach((line, i) => {
        // (a course's data hold plain paths, its users ask with the stamp; what an error says is no request)
        if (/['"`(]\/(audio|img|models|textures)\/[^'"`]*\.\w+['"`)]/.test(line) && !/^\s*(\/\/|\/?\*)/.test(line) && !/\basset\(|new Error\(|picture\(/.test(line) && file !== 'game/track/courses.ts') plain.push(`${file}:${i + 1} ${line.trim()}`);
      });
    }
    expect(plain).toEqual([]);
  });
});
