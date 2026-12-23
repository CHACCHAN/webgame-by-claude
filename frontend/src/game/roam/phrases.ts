/**
 * What players can say to each other in the free mode: one of these, by its number (`client-say` [n] on the world's
 * channel). Never free text: nobody has to moderate this, and nobody can write anything else into another's game.
 * Append only: an older game must not show another sentence for a number.
 */
export const ROAM_PHRASES = [
  'よろしく！',
  '一緒に走ろう',
  '勝負しよう！',
  'ついてきて',
  'お先にどうぞ',
  'ちょっと待って',
  'いい走り！',
  'ナイスバトル！',
  'ごめん！',
  'ありがとう！',
  'またね！',
] as const;

/** at most one in so many ms: what a game sends, and what it shows of one sender */
export const SAY_EVERY_MS = 1500;

/** The phrase's number as it comes over the wire, or null when it is none. */
export function readPhrase(data: unknown): number | null {
  const n = Array.isArray(data) ? data[0] : null;
  return Number.isInteger(n) && n >= 0 && n < ROAM_PHRASES.length ? n : null;
}
