/**
 * What a person's body does: which two clips are played, how far each has gone and how far from the one to the other
 * (`tools/blender/people/people_walk.py` makes them). The feet do not slide: a step is as long as the clip has it, so the
 * cycle goes on as fast as the ground goes by, and somebody who slows down takes shorter steps, not slower ones. No
 * renderer in here.
 */
import { roll } from '../traffic/timetable';
import type { Clip, Figures, Sex } from './figures';
import type { Look } from './looks';
import { KIND, MODE } from './told';

/** one person as the page moves him about (`Walkers.ts`) and draws him (`PeopleView.ts`) */
export interface Person {
  /** the same number on every machine; `KIND`; his outfit (`looks.ts`) */
  id: number;
  kind: number;
  look: number;
  x: number;
  y: number;
  z: number;
  /** the way the body faces (0 = +z, a quarter turn = +x) */
  heading: number;
  /** m/s over the ground, along the heading (a step back is negative) */
  speed: number;
  /** `MODE` */
  mode: number;
  /** how far the head is turned to the left of the body (rad) */
  head: number;
  /** 0 … 1: how much of him is there */
  there: number;
  /** m to the eye */
  far: number;
  /** what the view keeps of him, and the last of its frames he was in the picture */
  drawn: object | null;
  drawnAt?: number;
}

/** a clip and what the arms and the head do in it whatever the clip says (columns; 0 = as the clip) */
interface Pose {
  clip: Clip;
  left: number;
  right: number;
  head: number;
}

/** the longest an even cycle can be hurried (1/s): nobody's feet drum */
const HURRY = 2.3;
/** the share of a gait's own speed under which the steps get shorter */
const SHORT = 0.62;
/** s from one pose to the next while the pace stays; s between two looks at what he ought to be doing */
const FADE = 0.45, THINK = 0.5;
const PACES = ['stroll', 'walk', 'brisk', 'run'] as const;
/** m/s (of a person of the model's size) from which a pace is the next one */
const FASTER = [1.07, 1.5, 2.25, Infinity];
/** s an idle clip lasts */
const IDLE: Record<string, number> = { stand: 6.5, wait: 7.5, talk: 5, oldstand: 7 };

interface Moves {
  gaits: Clip[];
  /** a walk of some: a woman's in high heels, a broad man's */
  own: Clip;
  old: Clip;
  /** columns from a clip's first to its arms' */
  arms: number;
  idle: Record<string, Clip>;
  arm: Record<string, number>;
  head: Record<string, number>;
}
export type Repertoire = Record<Sex, Moves>;

export function repertoire(f: Figures): Repertoire {
  const of = (sex: Sex): Moves => ({
    gaits: PACES.map((n) => f.clip(sex, n)), own: f.clip(sex, 'own'), old: f.clip(sex, 'old'), arms: f.arms, idle: Object.fromEntries(Object.keys(IDLE).map((n) => [n, f.clip(sex, n)])),
    arm: Object.fromEntries(['phone', 'pocket', 'strap', 'straps', 'carry', 'umbrella', 'speak', 'fold', 'clasp'].map((n) => [n, f.over(sex, 'arm', n)])),
    head: Object.fromEntries(['phone', 'look', 'speak'].map((n) => [n, f.over(sex, 'head', n)])),
  });
  return { m: of('m'), w: of('w') };
}

/** the umbrella's hand (1 left, −1 right): the one that carries nothing */
export const umbrellaHand = (l: Look) => (l.right === 'carry' ? 1 : -1);

const alike = (p: Pose, q: Pose) => p.clip === q.clip && p.left === q.left && p.right === q.right && p.head === q.head;

/** one person's body in motion */
export class Gait {
  // the two clips the shader reads (columns), their phases (0 … 1), how far those went in this frame, the share of the
  // second; what the arms and the head do instead (of the first + 4096 × of the second)
  a = 0;
  b = 0;
  pa = 0;
  pb = 0;
  da = 0;
  db = 0;
  mix = 0;
  left = 0;
  right = 0;
  head = 0;
  /** 0 … 1: he looks at a telephone (it is in his hand, and lit) */
  phone = 0;
  /** rad he looks aside by himself: nobody holds his head still for long */
  glance = 0;

  /** what is shown of him walking and standing, and what ought to be */
  private walks: Pose;
  private rests: Pose;
  private walk: Pose;
  private rest: Pose;
  /** a pose that is coming, and how far */
  private next: Pose | null = null;
  private fade = 0;
  /** how far on he is with his steps, and with the idle clip */
  private steps: number;
  private idles: number;
  private readonly moves: Moves;
  private readonly size: number;
  /** idle clips are gone through a little faster or slower */
  private readonly calm: number;
  // what was thought last
  private due = -Infinity;
  private mode = -1;
  private wet = false;
  private pace = 1;
  private least = 1;
  private most = 0;

  constructor(private readonly who: Person, private readonly look: Look, all: Repertoire) {
    this.moves = all[look.sex];
    this.size = look.scale * look.girth;
    // (two of a party are never in step to begin with: their numbers differ in the last two bits, `trips.ts`)
    const nth = who.id % 4;
    this.steps = (roll(who.id - nth, 11, 0x3e) + 0.41 * nth) % 1;
    this.idles = roll(who.id, 12, 0x3e);
    this.calm = 0.8 + 0.4 * roll(who.id, 13, 0x3e);
    this.walks = this.walk = { clip: this.moves.gaits[1], left: 0, right: 0, head: 0 };
    this.rests = this.rest = { clip: this.moves.idle.stand, left: 0, right: 0, head: 0 };
  }

  /** what he ought to look like walking at `v` (m/s of somebody of the model's size) and standing */
  private think(now: number, wet: boolean, v: number) {
    const { who, look, moves } = this, { arm, head } = moves, dice = (k: number) => roll(who.id, k, 0x3e), first = this.mode < 0;
    (this.due = now + THINK * (0.7 + 0.6 * dice(18))), (this.mode = who.mode), (this.wet = wet);
    const up = wet && look.umbrella > 0, hand = up ? umbrellaHand(look) : 0, held = hand > 0 ? arm.umbrella : 0, other = hand < 0 ? arm.umbrella : 0;
    // ---- walking: the pace, and between which speeds it stays that one
    let k = 0;
    while (v > FASTER[k] + (k < this.pace ? -0.05 : 0.05)) k++;
    if (look.short && k === 1 && v < 1.35) k = 0;
    this.pace = k;
    (this.least = k ? FASTER[k - 1] - 0.06 : -1), (this.most = look.short && k === 0 ? 1.36 : FASTER[k] + 0.06);
    const runs = k === 3, calls = who.mode === MODE.phone && !runs && !held;
    const shoes = look.wear.shoes?.shape, own = k < 2 && v > 0.8 && (look.sex === 'w' ? shoes === 'w:pump' || shoes === 'w:boot' : look.girth > 1.02 && dice(19) < 0.6);
    // (some hardly swing their arms, some swing one of them wide: the arms of another pace, in step)
    const swing = k > 2 || own ? 0 : dice(20) < 0.22 ? moves.gaits[0].at + moves.arms : k < 2 && dice(20) > 0.86 ? moves.gaits[2].at + moves.arms : 0;
    const walk: Pose = {
      clip: who.kind === KIND.older && v < 1.15 ? moves.old : own ? moves.own : moves.gaits[k],
      left: held || (calls ? arm.phone : look.left && !(runs && look.left === 'pocket') ? arm[look.left] : swing),
      right: other || (look.right && !(runs && look.right === 'pocket') ? arm[look.right] : swing),
      head: calls ? head.phone : 0,
    };
    // ---- standing: in a talk everybody speaks for some seconds in turn; who waits may look at his telephone
    const speaks = who.mode === MODE.talk && roll(Math.floor(now / 3.7 + dice(16)), who.id, 0x77) < 0.4, reads = !held && (who.mode === MODE.phone || (who.mode === MODE.wait && dice(14) < 0.42));
    const manner = dice(15), thick = look.wear.top?.shape.endsWith(':coat'), both = !reads && !up && !speaks && !look.left && look.right !== 'carry' && who.mode !== MODE.talk ? (manner < 0.13 ? arm.fold : manner < 0.33 ? (thick ? arm.pocket : arm.clasp) : manner < 0.5 ? arm.pocket : 0) : 0;
    const name = who.mode === MODE.talk ? 'talk' : who.mode === MODE.wait || dice(17) < 0.4 ? 'wait' : 'stand';
    const rest: Pose = {
      clip: moves.idle[who.kind === KIND.older && name !== 'talk' ? 'oldstand' : name],
      left: held || (reads ? arm.phone : speaks ? arm.speak : both || (look.left ? arm[look.left] : 0)),
      right: other || (look.right === 'carry' ? arm.carry : speaks ? arm.speak : both || (look.right ? arm[look.right] : 0)),
      head: reads ? head.phone : speaks ? head.speak : who.mode === MODE.look ? head.look : 0,
    };
    // (the same pose stays the same object: `update` compares those)
    this.walk = alike(walk, this.walks) ? this.walks : alike(walk, this.walk) ? this.walk : walk;
    this.rest = alike(rest, this.rests) ? this.rests : alike(rest, this.rest) ? this.rest : rest;
    if (first) (this.walks = this.walk), (this.rests = this.rest);
  }

  /** on by `dt` s at the pace and in the mode of the person; `now`: the shared clock (who speaks when), `rain`: umbrellas are up */
  update(dt: number, now: number, rain: number) {
    const { size } = this, speed = Math.abs(this.who.speed), v = speed / size, wet = rain > 0.5;
    if (now >= this.due || now < this.due - 2 || this.who.mode !== this.mode || wet !== this.wet || v < this.least || v > this.most) this.think(now, wet, v);
    const share = Math.min(1, v / (SHORT * this.walks.clip.speed));
    let from: Pose, to: Pose, mix: number;
    if (share > 0.02 && share < 1) {
      // ---- between standing and walking: of the two, what hardly shows changes at once
      if (this.next) {
        if (this.fade > 0.5) this.settle(this.next);
        this.next = null;
      }
      if (share < 0.35) this.walks = this.walk;
      else if (share > 0.65) this.rests = this.rest;
      (from = this.walks), (to = this.rests), (mix = 1 - share);
    } else {
      // ---- one of them alone; another pose fades in over it
      const goes = share >= 1, shown = goes ? this.walks : this.rests, wanted = goes ? this.walk : this.rest;
      if (goes) this.rests = this.rest;
      else this.walks = this.walk;
      if (this.next && this.next !== wanted && this.fade > 0.5) this.settle(this.next);
      if (this.next !== wanted) (this.next = wanted === shown ? null : wanted), (this.fade = 0);
      if (this.next && (this.fade += dt / FADE) >= 1) this.settle(this.next), (this.next = null);
      from = goes ? this.walks : this.rests;
      (to = this.next ?? from), (mix = this.next ? this.fade * this.fade * (3 - 2 * this.fade) : 0);
    }
    // ---- how far on they are: the ground gone by over the length of the steps
    const long = (from.clip.stride * (1 - mix) + to.clip.stride * mix) * size, on = long > 1e-3 ? Math.min(HURRY, speed / long) * dt * (this.who.speed < 0 ? -1 : 1) : 0, idle = (dt * this.calm) / 6.5;
    (this.steps += on), (this.steps -= Math.floor(this.steps));
    (this.idles += idle), (this.idles -= Math.floor(this.idles));
    const goesA = from.clip.stride > 0, goesB = to.clip.stride > 0;
    (this.a = from.clip.at), (this.b = to.clip.at), (this.mix = mix);
    (this.pa = goesA ? this.steps : this.idles), (this.pb = goesB ? this.steps : this.idles), (this.da = goesA ? on : idle), (this.db = goesB ? on : idle);
    (this.left = from.left + 4096 * to.left), (this.right = from.right + 4096 * to.right), (this.head = from.head + 4096 * to.head);
    const reads = this.moves.head.phone;
    this.phone = (from.head === reads ? 1 - mix : 0) + (to.head === reads ? mix : 0);
    // ---- every few seconds he looks somewhere else, further round while he stands; half of the time ahead again
    const t = now / 2.7 + 9 * this.calm, k = Math.floor(t), f = Math.min(1, (t - k) * 5.5), at = this.glances(k - 1);
    this.glance = (at + (this.glances(k) - at) * f * f * (3 - 2 * f)) * (0.75 + 1.15 * (goesA ? (goesB ? 0 : mix) : 1)) * (1 - this.phone);
  }
  private glances(k: number) {
    const d = roll(k, this.who.id, 0x5a);
    return d < 0.46 ? 0.1 * (d - 0.23) : 1.3 * (d - 0.73);
  }
  /** nobody saw him for a while: he does at once what he ought to be doing by now */
  forget() {
    (this.mode = -1), (this.next = null), (this.fade = 0);
  }
  private settle(p: Pose) {
    if (p.clip.stride > 0) this.walks = p;
    else this.rests = p;
  }
}
