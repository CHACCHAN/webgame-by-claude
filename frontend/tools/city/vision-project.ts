// Compare the actual camera matrices captured by city-look.cjs against
// the sighted corners also used for the fit. Supply one full capture log.
//   bun tools/city/vision-project.ts <.../after*.log>
import { readFileSync } from 'node:fs';
import { EAST_SCREENS, skin } from '../../src/game/city/visionScreens';

const refs = JSON.parse(readFileSync(new URL('./vision-corners.json', import.meta.url), 'utf8')) as Record<
  string, { wh: [number, number]; corners: [number, number][][] }
>;
const rows = readFileSync(process.argv[2], 'utf8').split('\n');
for (const [kind, { wh: [w, h], corners }] of Object.entries(refs)) {
  const shots = rows.filter((s) => s.split(' ')[1] === kind + 'fit');
  if (!shots.length) throw Error('No ' + kind + 'fit in the log');
  for (const shot of shots) {
    const { size: [width, height], fov, view: V, hour } = JSON.parse(shot.slice(shot.indexOf('{')));
    const f = height / (2 * Math.tan(fov * Math.PI / 360));
    const offset = (height - width * h / w) / 2;
    const missed: number[] = [];
    const screens = EAST_SCREENS.filter((s) => s.mount?.kind === kind);
    for (const [row, y] of [1, -1].entries()) for (const [i, [x, z]] of corners[row].entries()) {
      const s = screens[Math.floor(i / 2)], e = skin(s, (i % 2) * s.w);
      const dx = e.x - V[12], dy = s.y + y * s.h / 2 - V[13], dz = e.z - V[14];
      const dot = (c: number) => dx * V[c] + dy * V[c + 1] + dz * V[c + 2];
      const d = -dot(8);
      if (!(d > 0)) throw Error('Point behind camera');
      missed.push(width / 2 + f * dot(0) / d - x * width / w, height / 2 - f * dot(4) / d - z * width / w - offset);
    }
    const rms = Math.sqrt(missed.reduce((a, v) => a + v * v, 0) / missed.length);
    if (!Number.isFinite(rms)) throw Error('Invalid camera');
    console.log(kind, hour, width + 'x' + height, 'RMS per axis', rms.toFixed(2),
      'peak', Math.max(...missed.map(Math.abs)).toFixed(2), 'dx dy', missed.map(a => a.toFixed(2)).join(' '));
  }
}
