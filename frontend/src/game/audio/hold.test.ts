import { describe, expect, it } from 'vitest';
import { AudioEngine } from './AudioEngine';

/** The buses alone: a gain that is where it was last sent. */
function engine() {
  const gain = () => ({ gain: { value: 1, setTargetAtTime(v: number) { this.value = v; } } });
  const e = Object.create(AudioEngine.prototype) as AudioEngine;
  Object.assign(e, { master: gain(), sfx: gain(), music: gain(), voice: gain(), rain: gain(), squeal: { gain: gain() }, wind: { gain: gain() }, rainWanted: true, loudness: 1, held: false, ctx: { currentTime: 0 } });
  return e;
}

describe('the sounds of a world that stands still', () => {
  it('are not brought back by the volumes, which the page sets twice a second', () => {
    const e = engine();
    e.setVolumes(0.8, 0.6, 0.5);
    expect(e.sfx.gain.value).toBe(0.6);
    e.hold(true);
    e.setVolumes(0.8, 0.6, 0.5);
    e.setVolumes(0.8, 0.7, 0.5);
    expect(e.sfx.gain.value).toBe(0);
    expect(e.music.gain.value).toBe(0.5);
  });

  it('come back as loud as the settings say by then', () => {
    const e = engine();
    e.setVolumes(0.8, 0.6, 0.5);
    e.hold(true);
    e.setVolumes(0.8, 0.3, 0.5);
    e.hold(false);
    expect(e.sfx.gain.value).toBe(0.3);
  });
});
