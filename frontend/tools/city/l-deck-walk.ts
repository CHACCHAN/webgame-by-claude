// Compare the pavements around L Tower with and without the crossing.
// bun --smol tools/city/l-deck-walk.ts
import { LINK } from '../../src/game/city/people/ways';
import { surveyPeople } from './people-survey';

const round = (x: number) => +x.toFixed(3);
function survey(before: boolean, east: boolean) {
  const { sheet, cast } = surveyPeople();
  // A 1 cm shift on an upper parapet and a different yaw of the
  // tree by the covered stair, without moving either footprint.
  if (before) {
    sheet(-3, 1)!.tiles[11]!.buildings[16].roofs[14].ring[0]++;
    sheet(-2, 1)!.tiles[8]!.props.find(p => p.x === 738 && p.z === 9347)!.a++;
  }
  const { ways: w, ground: g, many, doors } = cast.region(east ? -2 : -3, 1)!;
  const here = (x: number, z: number) =>
    x + g.x0 >= (east ? -1050 : -1105) && x + g.x0 < (east ? -975 : -1050) &&
    z + g.z0 > (east ? 838 : 824) && z + g.z0 < 878;
  const zebra = w.links.filter(l => l.kind === LINK.zebra && here((l.ax + l.bx) / 2, (l.az + l.bz) / 2))
    .map(l => [l.ax + g.x0, l.az + g.z0, l.bx + g.x0, l.bz + g.z0, l.signal]);
  const open = Array.from({ length: w.n }, (_, q) => q).filter(q => here(w.x[q], w.z[q]) && !w.gap(q));
  const entrances = doors.filter(d => here(d.x, d.z));
  const at = entrances.map(d => d.g);
  console.log({ east, before, open: open.length, doors: entrances.length, total: doors.length, zebra });
  return { w, g, many, open, entrances, at, zebra };
}

for (const east of [false, true]) {
  const a = survey(true, east), b = survey(false, east);
  const lost = a.open.filter(q => !b.open.includes(q));
  const added = b.open.filter(q => !a.open.includes(q));
  console.log({ lost, added });
  if (lost.length || added.length || JSON.stringify(a.zebra) !== JSON.stringify(b.zebra))
    process.exitCode = 1;
  // The generator changes the interval between origins above 0.12 people/m.
  // Distinguish resampling from a door with no way out to a free strip.
  for (const d of a.entrances) {
    const q = d.g;
    const reach = ({ w, g }: ReturnType<typeof survey>) =>
      g.front(w.x[q], w.z[q], w.nx[q], w.nz[q], w.hi[q] - .2, w.hi[q] + 20);
    const old = reach(a), current = reach(b);
    if (Math.abs(old - current) > .001) process.exitCode = 1;
    console.log('door', q, round(d.x + a.g.x0), round(d.z + a.g.z0),
      [round(a.many[q]), round(b.many[q])], 'wall', round(old), round(current),
      'depth', round(d.deep), 'used', b.at.includes(q));
  }
}
