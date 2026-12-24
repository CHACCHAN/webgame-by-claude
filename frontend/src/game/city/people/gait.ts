/**
 * What a person's body does: which clips are played and how far from the one to the other (`tools/blender/people/
 * people_walk.py` makes them). The feet do not slide: a step is as long as the clip has it, so the cycle goes on as fast
 * as the ground goes by, and somebody who slows down takes shorter steps, not slower ones. No renderer in here.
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
  /** m/s, along the heading (a step back is negative) */
  speed: number;
  /** `MODE` */
  mode: number;
  /** how far the head is turned to the left of the body (rad) */
  head: number;
  /** 0 … 1: how much of him is there */
  there: number;
  /** m to the eye */
  far: number;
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
/** s from one pose to the next while the pace stays */
const FADE = 0.45;
const PACES = ['stroll', 'walk', 'brisk', 'run'] as const;
/** s an idle clip lasts */
const IDLE: Record<string, number> = { stand: 6.5, wait: 7.5, talk: 5, oldstand: 7 };

interface Set {
  gaits: Clip[];
  old: Clip;
  idle: Record<string, Clip>;
  arm: Record<string, number>;
  head: Record<string, number>;
}
export type Repertoire = Record<Sex, Set>;

export function repertoire(f: Figures): Repertoire {
  const of = (sex: Sex): Set => ({
    gaits: PACES.map((n) => f.clip(sex, n)), old: f.clip(sex, 'old'), idle: Object.fromEntries(Object.keys(IDLE).map((n) => [n, f.clip(sex, n)])),
    arm: Object.fromEntries(['phone', 'pocket', 'strap', 'carry', 'umbrella', 'speak', 'fold', 'clasp'].map((n) => [n, f.over(sex, 'arm', n)])),
    head: Object.fromEntries(['phone', 'look', 'speak'].map((n) => [n, f.over(sex, 'head', n)])),
  });
  return { m: of('m'), w: of('w') };
}

/** the umbrella's hand: the one that carries nothing */
export const umbrellaHand = (l: Look) => (l.right === 'carry' ? 1 : -1);

/** one person's body in motion */
export class Gait {
  // the two clips the shader reads, their phases (0 … 1), the share of the second; the arms' and the head's columns
  a = 0;
  b = 0;
  pa = 0;
  pb = 0;
  mix = 0;
  left = 0;
  right = 0;
  head = 0;
  /** he looks at a telephone (it is lit) */
  phone = 0;

  private walks: Pose;
  private rests: Pose;
  private next: Pose | null = null;
  private fade = 0;
  /** phases of the steps, of standing, and of a pose that is coming */
  private step: number;
  private rest: number;
  private readonly set: Set;
  private readonly size: number;
  private pace = -1;
  private name = '';
  /** 1/s of idle clips, and when he changes hands or begins to speak */
  private readonly calm: number;

  constructor(private readonly who: Person, private readonly look: Look, all: Repertoire) {
    this.set = all[look.sex];
    this.size = look.scale * look.girth;
    this.step = roll(who.id, 11, 0x3e);
    this.rest = roll(who.id, 12, 0x3e);
    this.calm = 0.8 + 0.4 * roll(who.id, 13, 0x3e);
    this.walks = this.walking(0);
    this.rests = this.resting('stand', 0, false);
  }

  /** m a whole cycle takes him on */
  private stride(p: Pose) {
    return p.clip.stride * this.size;
  }

  private walking(rain: number): Pose {
    const { set, look, who } = this, v = Math.abs(who.speed) / this.size, { gaits } = set;
    let k = v < 1.07 ? 0 : v < 1.5 ? 1 : v < 2.25 ? 2 : 3;
    // (who is between two paces keeps the one he has)
    if (this.pace >= 0 && Math.abs(k - this.pace) === 1 && Math.abs(v - [1.07, 1.5, 2.25][Math.min(k, this.pace)]) < 0.06) k = this.pace;
    if (look.short && k === 1 && v < 1.35) k = 0;
    this.pace = k;
    const clip = who.kind === KIND.older && v < 1.15 ? set.old : gaits[k], runs = k === 3, phone = who.mode === MODE.phone && !runs;
    const up = rain > 0.5 && look.umbrella > 0, hand = umbrellaHand(look);
    return {
      clip,
      left: phone ? set.arm.phone : up && hand > 0 ? set.arm.umbrella : runs ? 0 : look.left ? set.arm[look.left] : 0,
      right: up && hand < 0 ? set.arm.umbrella : look.right && !(runs && look.right === 'pocket') ? set.arm[look.right] : 0,
      head: phone ? set.head.phone : 0,
    };
  }

  private resting(name: string, rain: number, speaks: boolean): Pose {
    const { set, look, who } = this, phone = who.mode === MODE.phone || (who.mode === MODE.wait && roll(who.id, 14, 0x3e) < 0.42), up = rain > 0.5 && look.umbrella > 0, hand = umbrellaHand(look), free = look.right !== 'carry' && !up;
    const manner = roll(who.id, 15, 0x3e), arms = !phone && free && !look.left ? (manner < 0.13 ? 'fold' : manner < 0.33 ? 'clasp' : manner < 0.5 ? 'pocket' : '') : '';
    return {
      clip: set.idle[who.kind === KIND.older && name === 'stand' ? 'oldstand' : name],
      left: phone && !(up && hand > 0) ? set.arm.phone : up && hand > 0 ? set.arm.umbrella : speaks ? set.arm.speak : arms ? set.arm[arms] : look.left ? set.arm[look.left] : 0,
      right: up && hand < 0 ? set.arm.umbrella : look.right ? set.arm[look.right] : speaks ? set.arm.speak : arms ? set.arm[arms] : 0,
      head: phone ? set.head.phone : speaks ? set.head.speak : who.mode === MODE.look ? set.head.look : 0,
    };
  }

  /** on by `dt` s at the pace and in the mode of the person; `now`: the shared clock (who speaks when), `rain`: umbrellas are up */
  update(dt: number, now: number, rain: number) {
    const { who, set } = this, v = Math.abs(who.speed), way = who.speed < 0 ? -1 : 1;
    // in a talk everybody speaks for some seconds in turn
    const speaks = who.mode === MODE.talk && roll(Math.floor(now / 3.7 + roll(who.id, 16, 0x3e)), who.id, 0x77) < 0.4;
    const rests = who.mode === MODE.talk ? 'talk' : who.mode === MODE.wait || roll(who.id, 17, 0x3e) < 0.4 ? 'wait' : 'stand';
    const walks = this.walking(rain), full = SHORT * walks.clip.speed * this.size, share = Math.min(1, v / full);
    const name = `${rests}${speaks ? '!' : ''}${who.mode}${rain > 0.5 ? 'r' : ''}`;
    // ---- which two poses there are
    const same = (p: Pose, q: Pose) => p.clip === q.clip && p.left === q.left && p.right === q.right && p.head === q.head;
    const stands = name === this.name && share <= 0 ? this.rests : this.resting(rests, rain, speaks);
    this.name = name;
    let from: Pose, to: Pose, mix: number, steps: number;
    if (share > 0 && share < 1) {
      // between standing and walking; a pose that was coming is there at once
      if (this.next) (this.walks = this.fade > 0.5 ? this.next : this.walks), (this.next = null);
      if (!same(this.walks, walks)) this.walks = share < 0.3 || same(this.walks, walks) ? walks : { ...walks, clip: this.walks.clip };
      if (!same(this.rests, stands) && share > 0.7) this.rests = stands;
      (from = this.walks), (to = this.rests), (mix = 1 - share);
    } else {
      const now_ = share > 0 ? this.walks : this.rests, wants = share > 0 ? walks : stands;
      if (this.next && !same(this.next, wants) && this.fade > 0.5) this.set_(share > 0, this.next), (this.next = null);
      if (this.next && same(now_, wants)) this.next = null;
      if (!this.next && !same(now_, wants)) (this.next = wants), (this.fade = 0);
      if (this.next) {
        this.fade += dt / FADE;
        if (this.fade >= 1) this.set_(share > 0, this.next), (this.next = null);
      }
      from = share > 0 ? this.walks : this.rests;
      (to = this.next ?? from), (mix = this.next ? this.fade * this.fade * (3 - 2 * this.fade) : 0);
    }
    // ---- how far on they are: the ground gone by over the length of the step
    const strideA = this.stride(from), strideB = this.stride(to), long = strideA * (1 - mix) + strideB * mix;
    steps = long > 1e-3 ? Math.min(HURRY, v / long) : 0;
    this.step = (this.step + way * steps * dt + 1) % 1;
    this.rest = (this.rest + (dt * this.calm) / 6.5) % 1;
    (this.a = from.clip.at), (this.b = to.clip.at), (this.mix = mix);
    (this.pa = strideA > 0 ? this.step : this.rest), (this.pb = strideB > 0 ? this.step : this.rest);
    (this.left = from.left + 4096 * to.left), (this.right = from.right + 4096 * to.right), (this.head = from.head + 4096 * to.head);
    const { phone } = set.head;
    this.phone = (from.head === phone ? 1 - mix : 0) + (to.head === phone ? mix : 0);
  }
  private set_(walking: boolean, p: Pose) {
    if (walking) this.walks = p;
    else this.rests = p;
  }

  /** m the feet go over the ground in a second at the present pace of the clips: what `speed` says, unless he hurries more than legs can */
  get pacing() {
    return this.step;
  }
}
