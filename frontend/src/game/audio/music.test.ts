import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from './AudioEngine';

/** The music's requests alone: a page's audio stands in, and each track comes when the test lets it. */
function engine() {
  const started: string[] = [], stopped: string[] = [], waiting = new Map<string, (there: boolean) => void>();
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
  const node = <T extends object>(more: T) => ({ connect: (to: unknown) => to, ...more });
  const e = Object.create(AudioEngine.prototype) as AudioEngine;
  Object.assign(e, {
    tracks: new Map(), current: null, musicTurn: 0, music: node({}),
    ctx: {
      currentTime: 0,
      createGain: () => node({ gain: param() }),
      createBufferSource: () => {
        const src = node({ buffer: { name: '' } });
        return Object.assign(src, { start: () => started.push(src.buffer.name), stop: () => stopped.push(src.buffer.name) });
      },
    },
    stopAmbient() {},
    startAmbient() {},
    loadTrack: (name: string) => new Promise((done) => waiting.set(name, (there) => done(there ? { name, duration: 180 } : null))),
  });
  const come = async (name: string, there = true) => {
    waiting.get(name)!(there);
    await new Promise((r) => setTimeout(r, 0));
  };
  return { e, started, stopped, come };
}

describe('what is asked of the music', () => {
  beforeEach(() => void vi.stubGlobal('window', { setTimeout: () => 0 }));
  afterEach(() => void vi.unstubAllGlobals());

  it('plays the piece asked for last, in whatever order the files come', async () => {
    const { e, started, come } = engine();
    void e.playMusic('a');
    void e.playMusic('b');
    void e.playMusic('c');
    await come('a');
    await come('c');
    await come('b');
    expect(started).toEqual(['c']);
  });

  it('stays silent when silence was asked for while a piece was loading', async () => {
    const { e, started, come } = engine();
    void e.playMusic('a');
    e.stopMusic();
    await come('a');
    expect(started).toEqual([]);
  });

  it('goes from one piece to the next, and leaves one that plays alone', async () => {
    const { e, started, stopped, come } = engine();
    void e.playMusic('a');
    await come('a');
    void e.playMusic('a');
    expect(stopped).toEqual([]);
    void e.playMusic('gone', { fallback: 'b' });
    await come('gone', false);
    await come('b');
    expect(started).toEqual(['a', 'b']);
    expect(stopped).toEqual(['a']);
  });
});
