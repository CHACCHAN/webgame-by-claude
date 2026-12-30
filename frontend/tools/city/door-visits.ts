// The old and new visits to a single bank. The survey, the clocks,
// the other thresholds and all street users remain in the comparison.
//   bun --smol tools/city/door-visits.ts [seconds=2400]
import { strict as assert } from 'node:assert';
import { doorBeds } from '../../src/game/city/doorBeds';
import { Ground } from '../../src/game/city/people/ground';
import { Cast } from '../../src/game/city/people/schedule';
import { FIELD, FIELDS, TICKS, type Tick } from '../../src/game/city/people/told';
import { surveyPeople } from './people-survey';

const seconds = Number(process.argv[2] ?? 2400), start = 1798099792;
assert(Number.isInteger(seconds) && seconds >= 300);
const x = -1677, z = 505, f = doorBeds([-1792,384],undefined,false)!.kept[0].f;
const before = surveyPeople().cast, after = surveyPeople().cast;
const near = Cast.round(x,z);

// Preload the same sheets as the worker. Suppress only the new doorway
// while computing the old sources, including their spacing and rates.
const measured = Ground.prototype.threshold;
try {
  Ground.prototype.threshold = function(k,x,z) {
    // The earlier ground had threshold data only for towns 32 and 49.
    if (this.houses[this.house[k]].town === 84) return;
    return measured.call(this,k,x,z);
  };
  for (const [i,j] of near) before.region(i,j);
} finally {
  Ground.prototype.threshold = measured;
}
let sources = 0, adjusted = 0;
for (const [i,j] of near) {
  const a = before.regions.get(i+'_'+j), b = after.region(i,j);
  if (!a || !b) { assert.equal(a,b); continue; }
  assert.deepEqual(a.stands,b.stands);
  assert.deepEqual(a.come,b.come);
  assert.equal(a.doors.length,b.doors.length);
  sources += b.doors.length;
  for (const [q,d] of b.doors.entries()) {
    const {threshold,...common} = d;
    if (!threshold || a.doors[q].threshold) { assert.deepEqual(a.doors[q],d); continue; }
    assert.deepEqual(a.doors[q],common);
    const px: number = threshold.x + b.ground.x0, pz: number = threshold.z + b.ground.z0;
    assert(i === -4 && (j === 0 || j === 1) && Math.hypot(px+1682,pz-509)<2);
    adjusted++;
  }
}
assert.equal(adjusted,4);
console.log({sources,adjusted});

function visits(cast: Cast, seen: Map<number,number[]>) {
  for (const p of cast.regions.get('-4_0')!.parties) {
    if (p.plan || seen.has(p.id) || p.start < start || p.start >= start+seconds) continue;
    seen.set(p.id,[p.source,p.start,p.heads,p.v,p.x[p.n-1],p.z[p.n-1],p.end]);
  }
}

function point(q: Tick, i: number) {
  const dx = q.data[i+FIELD.x]+1792-f.bx, dz = q.data[i+FIELD.z]-384-f.bz;
  return { u: dx*f.rx + dz*f.rz, d: dx*f.nx + dz*f.nz };
}

// Resolve the half-second intervals to 2 cm near either frontage.
// Keep a shoulder (24 cm) and half the sample spacing clear of each jamb.
class Approach {
  closed = new Set<number>();
  window = new Set<number>();
  visits = new Set<number>();
  gap = Infinity;
  private previous = new Map<number,number[]>();

  at(w: Tick) {
    const next = new Map<number,number[]>();
    for (let i=0; i<w.data.length; i+=FIELDS) {
      const {u,d} = point(w,i);
      if (u < 29 || u > 45 || Math.abs(d) > 2) continue;
      const id=w.ids[i/FIELDS], there=w.data[i+FIELD.there];
      next.set(id,[u,d,there]);
      const [a,b,s] = this.previous.get(id) ?? [u,d,there];
      const n = Math.max(1,Math.ceil(Math.hypot(u-a,d-b)/.02));
      for (let k=0; k<=n; k++) {
        const l = a+(u-a)*k/n, o = b+(d-b)*k/n;
        if (s+(there-s)*k/n <= 0 || l < 31.393 || l > 42.811 || o < -.72 || o > .25) continue;
        if (l >= 37.24) this.closed.add(id);
        else if (l < 32.499 || l > 35.856) this.window.add(id);
        else {
          this.visits.add(id);
          this.gap = Math.min(this.gap,l-32.499-.25,35.856-l-.25);
        }
      }
    }
    this.previous = next;
  }
}
const mm = (n: number) => +n.toFixed(3);
for (const hour of ['dawn','night','rain']) {
  let frames = 0, changed = 0, range = 0;
  const movers = new Set<number>(), left = new Approach(), right = new Approach();
  const old = new Map<number,number[]>(), current = new Map<number,number[]>();
  for (let k = 0; k < seconds*TICKS; k++) {
    const now = start*TICKS+k, a = before.at(now,x,z,hour), b = after.at(now,x,z,hour);
    left.at(a);
    right.at(b);
    visits(before,old);
    visits(after,current);
    const at = new Map<number,number>();
    for (let i=0; i<a.ids.length; i++) at.set(a.ids[i],i*FIELDS);
    frames += b.ids.length;
    const difference = (w: Tick, i: number) => {
      const {u,d} = point(w,i);
      range = Math.max(range,Math.hypot(u-34.18,d));
      movers.add(w.ids[i/FIELDS]);
    };
    for (let i=0; i<b.data.length; i+=FIELDS) {
      const id=b.ids[i/FIELDS], j=at.get(id);
      at.delete(id);
      if (j === undefined) { difference(b,i); changed++; continue; }
      for (let q=0; q<FIELDS; q++) if (a.data[j+q] !== b.data[i+q]) {
        difference(a,j);
        difference(b,i);
        changed++;
        break;
      }
    }
    for (const j of at.values()) { difference(a,j); changed++; }
  }
  assert.equal(old.size,current.size);
  let duration = 0, parties = 0;
  for (const [id,p] of current) {
    const q = old.get(id)!;
    assert.deepEqual(p.slice(0,-1),q.slice(0,-1));
    if (p[6] !== q[6]) parties++;
    duration = Math.max(duration,Math.abs(p[6]-q[6]));
  }
  console.log({hour,seconds,frames,changed,people:movers.size,range:mm(range),
    oldClosed:left.closed.size,oldWindow:left.window.size,closed:right.closed.size,window:right.window.size,
    visits:right.visits.size,clearance:mm(right.gap),departures:old.size,parties,duration:mm(duration)});
  assert(left.closed.size && right.visits.size && !right.closed.size && !right.window.size && right.gap > 0 && range < 60);
}
