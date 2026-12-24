import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cityPictures } from '../../game/city/pictures';
import { FLEET } from '../../game/city/traffic/fleet';
import { loadTrainFiles } from '../../game/city/traffic/Trains';
import { loadTownModels } from '../../game/city/traffic/TrafficView';
import { APP_VERSION, versionLabel } from '../../version';

describe('the game\'s version', () => {
  it('is package.json\'s, and the server\'s default says the same', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string };
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    const server = readFileSync(new URL('../../../../backend/config/game.php', import.meta.url), 'utf8');
    expect(server).toContain(`env('GAME_VERSION', '${pkg.version}')`);
  });
  it('is the chart\'s in the repository too (the release packages it with package.json\'s anyway)', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string };
    const chart = readFileSync(new URL('../../../../charts/touge-nocturne/Chart.yaml', import.meta.url), 'utf8');
    expect(chart).toMatch(new RegExp(`^version: ${pkg.version.replace(/\./g, '\\.')}$`, 'm'));
    expect(chart).toMatch(new RegExp(`^appVersion: "${pkg.version.replace(/\./g, '\\.')}"$`, 'm'));
  });
  it('is shown without a patch number of zero', () => {
    expect(versionLabel('2.0.0')).toBe('v2.0');
    expect(versionLabel('2.0.3')).toBe('v2.0.3');
    expect(versionLabel('2.10.0')).toBe('v2.10');
  });
});

describe('files that have to fit the code they are read with', () => {
  afterEach(() => vi.unstubAllGlobals());
  // (what is under /models/ and /textures/ has fixed names and is kept for a week by browsers and at the edge: with a
  // new kind of vehicle in the code and the list of the version before, the city had no traffic at all until then)
  it('are asked for by the version, so that nobody gets the last one\'s', async () => {
    const asked: string[] = [];
    vi.stubGlobal('Request', class { constructor(readonly url: string) {} });
    vi.stubGlobal('fetch', (what: string | { url: string }) => (asked.push(typeof what === 'string' ? what : what.url), Promise.resolve(new Response(null, { status: 404 }))));
    vi.stubGlobal('document', { createElementNS: () => ({ addEventListener: () => undefined }) });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await Promise.allSettled([cityPictures(false), loadTownModels(FLEET), loadTrainFiles()]);
    const files = asked.map((a) => a.split('?')[0]);
    for (const f of ['/textures/city/signs.webp', '/textures/city/boards.webp', '/models/traffic/wrap.bin', '/models/traffic/wrap.webp', `/models/traffic/${FLEET[0].id}.glb`, '/models/traffic/trains.bin', '/models/traffic/trains.webp']) expect(files).toContain(f);
    expect(asked.filter((a) => !a.endsWith(`?v=${APP_VERSION}`))).toEqual([]);
  });
});
