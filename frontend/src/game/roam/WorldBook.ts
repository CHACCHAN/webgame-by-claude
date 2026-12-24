import type { RoamBattle, RoamChallenge, RoamMember, RoamWorld } from '../../api/roam';
import { withKnownVehicles } from '../vehicle/carSpecs';

/** What a piece of news on the channel is about (App\Services\RoamStreet lists them), one key per thing. */
type News = { rev: number; key: string; value: RoamMember | RoamChallenge | RoamBattle | null };

/**
 * What a game knows of the street scene it is in: the last whole one a request was answered with, and the news on the
 * channel since. The two travel on different ways and overtake each other, so the server numbers what happens
 * (`rev`): an answer older than what is known is dropped, news an answer already has is not laid over it again, and a
 * number left out means that something was missed (`missing`: ask for the whole).
 *
 * Each piece of news is the whole of one thing, so only the newest of each counts. Free of any I/O (`roam.test.ts`).
 */
export class WorldBook {
  private base: RoamWorld | null = null;
  private news: News[] = [];

  members: RoamMember[] = [];
  challenges: RoamChallenge[] = [];
  battles: RoamBattle[] = [];

  get code() {
    return this.base?.code ?? null;
  }

  /** the newest thing known */
  get rev() {
    return this.news.reduce((m, n) => Math.max(m, n.rev), this.base?.rev ?? 0);
  }

  /** something happened that this game has not heard of */
  get missing() {
    return !!this.base && this.rev - this.base.rev > this.news.length;
  }

  clear() {
    this.base = null;
    this.news = [];
    this.build();
  }

  /** An answer of the server. False when it is older than what is known already (of the same world). */
  take(world: RoamWorld) {
    if (this.base && this.base.code === world.code && world.rev < this.base.rev) return false;
    // (another world's numbers are its own; its news cannot have been heard before its answer)
    this.news = this.base?.code === world.code ? this.news.filter((n) => n.rev > world.rev) : [];
    this.base = { ...world, members: withKnownVehicles(world.members), battles: world.battles.map(known) };
    this.build();
    return true;
  }

  /** A piece of news from the channel. False when it says nothing new, or nothing this build knows. */
  hear(name: string, data: unknown) {
    const n = this.base && read(name, data);
    if (!n || n.rev <= this.base!.rev || this.news.some((o) => o.rev === n.rev)) return false;
    this.news.push(n);
    this.build();
    return true;
  }

  private build() {
    const all = new Map<string, RoamMember | RoamChallenge | RoamBattle>();
    for (const m of this.base?.members ?? []) all.set(`m${m.id}`, m);
    for (const c of this.base?.challenges ?? []) all.set(`c${c.id}`, c);
    for (const b of this.base?.battles ?? []) all.set(`b${b.id}`, b);
    for (const n of [...this.news].sort((a, b) => a.rev - b.rev)) {
      if (!n.value) all.delete(n.key);
      else all.set(n.key, n.value);
    }
    const of = <T>(kind: string) => [...all].filter(([key]) => key[0] === kind).map(([, v]) => v as T);
    this.members = of<RoamMember>('m').sort((a, b) => a.slot - b.slot);
    this.challenges = of<RoamChallenge>('c').sort((a, b) => a.id - b.id);
    this.battles = of<RoamBattle>('b').sort((a, b) => a.id - b.id);
  }
}

const known = (b: RoamBattle): RoamBattle => ({ ...b, racers: withKnownVehicles(b.racers) });

/** The news as the server sends it, or null. (Only the server speaks on these names: a client's are `client-…`.) */
function read(name: string, data: unknown): News | null {
  const d = data as { rev?: number; member?: RoamMember; id?: number; challenge?: RoamChallenge; battle?: RoamBattle } | null;
  if (typeof d?.rev !== 'number') return null;
  if (name === 'roam.member' && d.member) return { rev: d.rev, key: `m${d.member.id}`, value: withKnownVehicles([d.member])[0] };
  if (name === 'roam.left' && d.id) return { rev: d.rev, key: `m${d.id}`, value: null };
  if (name === 'roam.challenge' && d.challenge) return { rev: d.rev, key: `c${d.challenge.id}`, value: d.challenge };
  if (name === 'roam.battle' && d.battle) return { rev: d.rev, key: `b${d.battle.id}`, value: known(d.battle) };
  return null;
}
