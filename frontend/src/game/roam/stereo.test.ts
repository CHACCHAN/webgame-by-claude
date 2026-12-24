import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pieceAfter, pieceOf, PIECES, STEREO_OFF } from './stereo';

describe("the free mode's car stereo", () => {
  it('has pieces that are there, each once', () => {
    expect(new Set(PIECES.map((p) => p.id)).size).toBe(PIECES.length);
    expect(new Set(PIECES.map((p) => p.track)).size).toBe(PIECES.length);
    for (const p of PIECES) if (p.track) expect(existsSync(`public/audio/${p.track}.mp3`), p.track).toBe(true);
  });

  it('begins switched off and goes round in both directions', () => {
    expect(PIECES[0]).toEqual({ id: STEREO_OFF, jp: 'オフ', track: null });
    let id = STEREO_OFF;
    const heard = PIECES.map(() => (id = pieceAfter(id).id));
    expect(id).toBe(STEREO_OFF);
    expect(new Set(heard).size).toBe(PIECES.length);
    expect(pieceAfter(STEREO_OFF, -1)).toBe(PIECES[PIECES.length - 1]);
    for (const p of PIECES) expect(pieceAfter(pieceAfter(p.id).id, -1)).toBe(p);
  });

  it('is off for a piece it does not know', () => {
    for (const id of ['jukebox', undefined, null, 3, 'constructor']) expect(pieceOf(id).id).toBe(STEREO_OFF);
  });
});
