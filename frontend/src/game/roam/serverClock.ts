/**
 * The server's clock as this game knows it. Every answer says what time it was there as it left, and how long the
 * server had worked on it: the rest of the wait is the way there and back, and the clock is known to within half of
 * that. The best exchange so far counts, growing a little worse with time because no two clocks run alike. An exchange
 * that contradicts it (the machine slept, its clock was set) replaces it at once.
 *
 * A battle's green light, a request's end and the city's traffic lights are read off it.
 */
export class ServerClock {
  /** server's clock − ours (ms) */
  private offset: number | null = null;
  private bound = Infinity;
  private taken = 0;

  /** `fallback`: what our own machine takes for the time of day, as long as no server has said (solo) */
  constructor(private now: () => number, private fallback: () => number = () => Date.now()) {}

  get known() {
    return this.offset !== null;
  }

  /** how far off `serverNow` can be (ms) */
  get error() {
    return this.bound + (this.now() - this.taken) * DRIFT;
  }

  /** An answer asked for at `sent` (ours), here at `arrived` (ours); it left at `server` (theirs) after `took` ms of work. */
  sample(sent: number, server: number, arrived: number, took = 0) {
    // (more work than there was waiting: that figure is worth nothing)
    const worked = took > 0 && took <= arrived - sent ? took : 0;
    const bound = Math.max(0, arrived - sent - worked) / 2, offset = server - worked / 2 - (sent + arrived) / 2;
    const before = this.bound + (arrived - this.taken) * DRIFT;
    if (this.offset !== null && bound > before && Math.abs(offset - this.offset) <= bound + before + SLACK) return;
    this.offset = offset;
    this.bound = bound;
    this.taken = arrived;
  }

  serverNow() {
    return this.offset === null ? this.fallback() : this.now() + this.offset;
  }

  /** A moment of the server's clock on ours (`performance.now()` in the game). */
  toLocal(serverMs: number) {
    return this.now() + (serverMs - this.serverNow());
  }
}

/** two clocks part by up to so much (ms per ms) */
const DRIFT = 1e-4;
/** … and are read to about this (ms) */
const SLACK = 20;
