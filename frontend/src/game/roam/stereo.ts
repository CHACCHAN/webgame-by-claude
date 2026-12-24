/**
 * The car stereo of the free mode. Nothing plays until a piece is chosen: what one hears of a town is the town. The
 * pieces are the game's own, named by where else they play; the choice stays with the device (`store/settings.ts`),
 * and a battle has its own music whatever is on (`Game.tune`). DOM-free.
 */

export interface Piece {
  id: string;
  jp: string;
  /** the file in `public/audio` (null: none) */
  track: string | null;
}

export const STEREO_OFF = 'off';

export const PIECES: readonly Piece[] = [
  { id: STEREO_OFF, jp: 'オフ', track: null },
  { id: 'garage', jp: 'ガレージ', track: 'bgm_garage' },
  { id: 'online', jp: '待合室', track: 'bgm_online' },
  { id: 'oboro', jp: '朧峠', track: 'bgm_race' },
  { id: 'kirifuri', jp: '霧降湖', track: 'bgm_race_kirifuri' },
  { id: 'tenrou', jp: '天狼スカイライン', track: 'bgm_race_tenrou' },
  { id: 'autobahn', jp: 'アウトバーン', track: 'bgm_race_autobahn' },
  { id: 'edwards', jp: 'エドワーズ', track: 'bgm_race_edwards' },
  { id: 'rain', jp: '雨の峠', track: 'bgm_race_rain' },
  { id: 'dawn', jp: '夜明けの峠', track: 'bgm_race_dawn' },
  { id: 'ghost', jp: 'ゴーストバトル', track: 'bgm_ghost' },
  { id: 'rival', jp: 'ライバルバトル', track: 'bgm_rival' },
];

/** the piece of an id (one that is not in the list, of an older or a newer version: off) */
export const pieceOf = (id: unknown): Piece => PIECES.find((p) => p.id === id) ?? PIECES[0];

/** the next one on, or back; round at the ends */
export const pieceAfter = (id: string, step: 1 | -1 = 1): Piece => PIECES[(PIECES.indexOf(pieceOf(id)) + step + PIECES.length) % PIECES.length];
