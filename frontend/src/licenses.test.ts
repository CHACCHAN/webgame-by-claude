import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { licenseText, shipped } from '../build/licenses.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

describe('the licence texts that go with the build', () => {
  const text = licenseText(root), names = shipped(root).map((p) => p.name);
  it('has a part for every library and font the game is made with', () => {
    const { dependencies } = JSON.parse(readFileSync(`${root}/package.json`, 'utf8')) as { dependencies: Record<string, string> };
    for (const name of Object.keys(dependencies)) expect(names, name).toContain(name);
    expect(names).not.toContain('vitest');
  });
  it('holds the texts themselves, not only the names', () => {
    for (const p of text.split(/^={78}\n(?=\S+ \d)/m).slice(1)) expect(p.length, p.slice(0, 60)).toBeGreaterThan(180);
    for (const words of ['Permission is hereby granted', 'Apache License', 'SIL OPEN FONT LICENSE', 'Dennis Smolek', 'three.js authors']) expect(text).toContain(words);
  });
});
