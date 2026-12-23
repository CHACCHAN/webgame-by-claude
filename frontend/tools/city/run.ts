// Makes the city's data from the downloads: every step in its order, those that do not need each other side by side.
//   CITY_SRC=<downloads> CITY_WORK=<empty dir with ~3 GB free> npx tsx tools/city/run.ts [first step] [last step]
// What CITY_SRC holds and where it comes from: docs/SHINJUKU.md. A step's own messages go to CITY_WORK/log/<step>.txt.
import { spawn } from 'node:child_process';
import { mkdirSync, openSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), work = process.env.CITY_WORK, src = process.env.CITY_SRC;
if (!work || !src) throw new Error('CITY_SRC and CITY_WORK name the directories of the downloads and of the intermediates');
const STEPS = [['extract', 'dem', 'bridges'], ['ground'], ['levels'], ['surface'], ['land'], ['tiles'], ['houses', 'roads', 'marks'], ['floors'], ['props'], ['pack']];
const out = path.join(here, '../../public/city/shinjuku'), all = STEPS.flat();
const [first, last] = [process.argv[2] ?? all[0], process.argv[3] ?? 'pack'];
for (const s of [first, last]) if (!all.includes(s)) throw new Error(`no step ${s}; there are ${all.join(', ')}`);
mkdirSync(path.join(work, 'log'), { recursive: true });

const run = (step: string) => new Promise<void>((ok, bad) => {
  const t = performance.now(), log = path.join(work, 'log', `${step}.txt`), f = openSync(log, 'w');
  spawn(process.execPath, [...process.execArgv, path.join(here, `${step}.ts`), ...(step === 'pack' ? [out] : [])], { stdio: ['ignore', f, f] }).on('exit', (code) => {
    const said = readFileSync(log, 'utf8').trim().split('\n');
    console.log(`${step.padEnd(8)} ${((performance.now() - t) / 1000).toFixed(0).padStart(4)} s  ${code ? `FAILED (${log})` : said.filter((l) => /^\s*[\d.]+ /.test(l)).at(-1)?.trim() ?? ''}`);
    if (code) bad(new Error(`${step} failed\n${said.slice(-12).join('\n')}`));
    else ok();
  });
});
for (const row of STEPS) {
  const todo = row.filter((s) => all.indexOf(s) >= all.indexOf(first) && all.indexOf(s) <= all.indexOf(last));
  await Promise.all(todo.map(run));
}
