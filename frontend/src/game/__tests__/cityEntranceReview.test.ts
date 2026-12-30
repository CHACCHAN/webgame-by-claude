// Exercise the offline comparison with a pair of small, synthetic
// capture logs. No browser, rendered image or private photo required.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = mkdtempSync(join(tmpdir(),'city-review-'));
const file = (...names: string[]) => join(root,...names);
const view = [1,0,0,0,0,1,0,0,0,0,1,0,0,40,0,1];
const clock = 1798099783.001;
const person = {id:231,position:[0,38,-3],drawn:true,there:1,ndc:[0,.2,.8]};
const car = {id:91,vehicle:'taxi',position:[0,38,-8],heading:1.332,ndc:[.2,.5,.89]};
const frame = {at:[0,0],size:[1280,720],near:3,far:11,view,fov:55,streetErrors:[],walkers:1,cars:1};
const tag = 'north-door';
const json = (name: string, v: object) => writeFileSync(file(name),JSON.stringify(v));

function review(change: object, sameActors: boolean | 'sheets' = false, legacy = false, rows = ['dawn-'+tag]) {
  const times = legacy || sameActors === 'sheets' ? ['night','dawn'] : ['dawn'];
  const sheets = sameActors === 'sheets' ? {selected:rows} : undefined;
  const set = legacy ? {} : {quality:'ultra',times,sameActors,sheets};
  const opt = legacy ? {} : {clock,watch:[231],watchCars:[91],framed:true};
  json('set.json',{views:'views.json',names:{[tag]:['北口']},...set});
  json('views.json',[[tag,[0,'40',0],[0,'40',-10],{fov:55,...opt}]]);
  for (const side of ['before','after']) {
    const lines = ['the town stands after 5 s webgpu'];
    mkdirSync(file(side),{recursive:true});
    for(const hour of times) {
      const content = side+' '+hour;
      writeFileSync(file(side,hour+'-'+tag+'.jpg'),content);
      const sha256 = createHash('sha256').update(content).digest('hex');
      const source = legacy ? {detail:1,clock:1798099792} :
        {detail:3,clock,watched:[person],watchedCars:[car]};
      lines.push(hour+' '+tag+' '+JSON.stringify({...frame,hour,sha256,...source,...(side==='after'&&hour==='dawn'?change:{})}));
    }
    writeFileSync(file(side+'.log'),lines.join('\n'));
  }
  const env = {...process.env};
  delete env.ONLY;
  delete env.TOD;
  if (!legacy && sameActors !== 'sheets') env.TOD = 'dawn';
  const {status,stdout,stderr} = spawnSync(process.execPath,
    ['tools/city/entrance-review.cjs',root,'--set='+file('set.json')],{encoding:'utf8',env});
  return {status,stdout,stderr};
}
afterAll(()=>rmSync(root,{recursive:true,force:true}));

describe('offline comparison from city-look logs', () => {
  it('preserves the medium night and dawn defaults', () => {
    const result = review({},false,true);
    expect(result.status,result.stderr).toBe(0);
    expect(result.stdout).toContain('2 matched pairs');
    expect(readFileSync(file('review.html'),'utf8')).toContain('中画質');
  });
  it('uses the view clock, requested hour and quality, and can compare two paths', () => {
    const changed = {watchedCars:[{...car,heading:1.123}]};
    const result = review(changed);
    expect(result.status,result.stderr).toBe(0);
    expect(result.stdout).toContain('1 matched pairs');
    expect(readFileSync(file('review.html'),'utf8')).toContain('最高画質');
    expect(review(changed,true).status).not.toBe(0);
    expect(review({},true).status).toBe(0);
  });
  it('can require matching actors and counts in the selected contact sheet rows', () => {
    const changed = {watchedCars:[{...car,heading:1.123}],near:4,cars:2};
    const nightOnly = review(changed,'sheets',false,['night-'+tag]);
    expect(nightOnly.status,nightOnly.stderr).toBe(0);
    expect(nightOnly.stdout).toContain('2 matched pairs');
    expect(review({watched:[]},'sheets',false,['night-'+tag]).status).not.toBe(0);
    expect(review({watchedCars:changed.watchedCars},'sheets').status).not.toBe(0);
    expect(review({walkers:2},'sheets').status).not.toBe(0);
    expect(review({far:12},'sheets').status).not.toBe(0);
    expect(review({},'sheets',false,[]).status).not.toBe(0);
    expect(review({},'sheets',false,['unknown']).status).not.toBe(0);
    expect(review({},'sheets').status).toBe(0);
  });
  it('rejects different settings, missing actors, a change of model and missed frames', () => {
    for(const change of [{clock:clock+.1},{detail:2},{watched:[]},
      {watched:[{...person,drawn:false}]},{watchedCars:[{...car,vehicle:'bus'}]},
      {watchedCars:[{...car,ndc:[1.01,.2,.5]}]}]) {
      expect(review(change).status).not.toBe(0);
    }
  });
});
