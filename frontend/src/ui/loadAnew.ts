/**
 * A deploy replaces the game while pages of the version before are still open. What such a page asks for afterwards is
 * gone (its chunks have the names of their content) or written for the new code (the town's data, `FORMAT` in
 * `game/city/format.ts`): then the page is loaded anew. Once: not again within a minute, for a second failure is
 * something else. Never over a drive: whoever calls this is in a menu or behind a loading screen, and says a word
 * first (`wait`: so long it can be read, ms). False: it has only just been done, or cannot be remembered.
 */
export function loadAnew(wait = 0): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem('touge-reloaded') ?? 0) < 60_000) return false;
    sessionStorage.setItem('touge-reloaded', String(Date.now()));
  } catch {
    return false;
  }
  if (wait) setTimeout(() => location.reload(), wait);
  else location.reload();
  return true;
}
