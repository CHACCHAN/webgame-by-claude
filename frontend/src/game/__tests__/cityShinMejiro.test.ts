import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { decodeRoads, decodeSheet } from '../city/format';
import { withStations } from '../city/stations';
import { weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const pack = 'public/city/shinjuku/';
it.skipIf(!existsSync(pack + 'roads.bin'))('keeps both eastbound lanes on the last span of 新目白通り', () => {
  const bytes = (name: string) => gunzipSync(readFileSync(pack + name + '.bin'));
  const roads = decodeRoads(bytes('roads')), web = weave(roads), marks = new Marks();
  marks.add('0_-4', withStations(decodeSheet(bytes('0_-4'))));
  const tracks = new Tracks(web, roads, marks);
  const run = (lane: number) => web.runs[web.runOf[lane]];
  const pair = Array.from(web.from.keys()).filter(e => e >= web.lanes &&
    run(web.from[e]).pieces.at(-1)!.street === 4950 && run(web.to[e]).pieces[0].street === 4947)
    .sort((a, b) => web.slotOf[web.from[a]] - web.slotOf[web.from[b]]);
  expect(pair).toHaveLength(2);

  // The street ends at 11.68 m even though its last 11 m are in a
  // junction. Both the worker and the clearance tool use this height.
  for (const e of pair) {
    const lane = web.from[e];
    const first = tracks.deckAt(lane, web.length[lane]).deck;
    expect(first).toBeCloseTo(11.55, 2);
    expect(tracks.deckAt(e, 0).deck).toBeCloseTo(first, 8);
    expect(tracks.deckAt(e, web.length[e] / 2).deck).toBeCloseTo(11.615, 2);
    expect(tracks.deckAt(e, web.length[e]).deck).toBeCloseTo(11.68, 8);
    expect(tracks.deckAt(web.to[e], 0).deck).toBeNaN();
  }
  let apart = Infinity, along = 1;
  for (let i = 0; i <= 128; i++) {
    const [[x, z, dx, dz], [u, v, a, b]] = pair.map(e => tracks.pose(e, web.length[e] * i / 128, 0, [0, 0, 0, 1]));
    apart = Math.min(apart, (v - z) * dx - (u - x) * dz);
    along = Math.min(along, a * dx + b * dz);
  }
  // A bus in the left lane passed through a van on the right when
  // the wheels steered around the kerbs underneath the deck.
  expect(apart).toBeGreaterThan(2.9);
  expect(along).toBeGreaterThan(.99);
});
