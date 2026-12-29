// Run with Bun in frontend after check.cjs has recorded low points from
// each delivered model. The production train rig takes its input at 30 Hz
// and follows the banked centreline, without a tyre or steering simulation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DS, Track } from '../../../../frontend/src/game/track/Track';
import { COURSES } from '../../../../frontend/src/game/track/courses';
import { CAR_SPECS } from '../../../../frontend/src/game/vehicle/carSpecs';
import { buildTrain } from '../../../../frontend/src/game/render/TrainModel';

type Sample = [string, number, number, number];
type Bucket = { count: number, outside: number, below: number, min: number, where: string };
const lines = ['musashino', 'sobu', 'joban', 'tozai', 'kinkou', 'boso', 'nambu'];
const input = process.argv[2];
const extra = process.argv.includes('--shorter-209');
const courses = ['oboro-downhill', 'kirifuri-lakeside', 'tenrou-skyline', 'autobahn', 'edwards'] as const;
assert.equal(DS, 1);

for (const line of lines) {
  const pair: Sample[][][] = JSON.parse(readFileSync(join(input, 'ground-'+line+'.json'), 'utf8'));
  assert.equal(pair.length,2);
  const id = line === 'boso' || line === 'nambu' ? 'jr209' : 'e231';
  const car = CAR_SPECS[id];
  assert(car.train && !car.train.consist && car.train.carLength === 20);
  const variants: [string, number, Sample[][]][] = [
    ['before',car.train.bogies,pair[0]], ['after',car.train.bogies,pair[1]],
  ];
  if (id === 'jr209' && extra) variants.push(['proposed',13.3,pair[1]]);
  for (const [stage, bogies, samples] of variants) {
    assert.equal(samples.length, 3);
    const stats: Record<string,Bucket> = {};
    for (const name of courses) {
      const track = new Track(COURSES[name].design);
      const rig = buildTrain({...car,train:{...car.train,bogies}});
      const test = rig.root.position.clone();
      const projection = { s:0, lateral:0, index:0, height:0 };
      rig.train.startOnTrack(track);
      let insideBend = 0, readings = 0, min = Infinity;
      for (let s=Math.ceil(track.startS);s<=track.finishS;s++) {
        const fwd = track.getFwd(s, test);
        rig.root.rotation.set(-Math.asin(fwd.y),track.headingAt(s),-track.bank[s],'YXZ');
        track.pointAt(s,0,rig.root.position);
        rig.train.update(rig.root,1/30);
        if (Math.abs(track.curvature[s]) > 1/120) insideBend = 60;
        else insideBend--;
        if (s<60 || s % (insideBend>0 ? 2 : 10)) continue;
        readings++;
        for (const [i, car] of rig.train.cars.entries()) {
          const hint = Math.max(0,Math.floor(s-20*i-bogies/2));
          assert(Math.abs(car.matrix.determinant()-1)<1e-6);
          for (const [tag,x,y,z] of samples[i]) {
            const bucket = stats[tag] ??= {count:0,outside:0,below:0,min:Infinity,where:''};
            test.set(x,y,z).applyMatrix4(car.matrix);
            const { height, lateral, index } = track.project(test.x,test.y,test.z,hint,projection);
            if (Math.abs(lateral)>track.pave[index]/2) {
              bucket.outside++;
              continue;
            }
            bucket.count++;
            if (height<0) bucket.below++;
            if (height<bucket.min) {
              bucket.min=height;
              bucket.where=[name,s,i,x.toFixed(3),y.toFixed(3),z.toFixed(3)].join('/');
            }
            if (tag!=='wheel') min=Math.min(min,height);
          }
        }
      }
      assert(Number.isFinite(min) && readings>100);
      console.log('course',line,stage,name,readings,'fixed min mm',Math.round(min*1000));
    }
    for (const key of ['floor','bogie','wheel','pilot']) assert(stats[key]?.count > 0,line+' '+stage+' '+key);
    if (stage!=='before') {
      assert(stats.jumper?.count > 0);
      for (const [key, bucket] of Object.entries(stats)) {
        assert.equal(bucket.outside, 0, line+' outside paved width at '+key);
        if (key!=='wheel') assert(bucket.min>0, line+' below road '+key+' '+bucket.where);
      }
    }
    for (const b of Object.values(stats)) b.min=Number((b.min*1000).toFixed(3));
    console.log('clearance',line,stage,bogies,JSON.stringify(stats));
  }
}
