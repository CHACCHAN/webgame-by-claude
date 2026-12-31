// What the houses tell of the ground before them while they are built (`shops.ts`, `homes.ts`, `houses.ts`), so that the
// loose things of the streets (`strew.ts`) stand where they would: where a shop's door is, where a stair goes up, a gate,
// a place for a car, a machine; and what must stay free. A tile that has its things carries one of these through its
// houses; without it they are built as ever. DOM-free (the city's workers).
import type { Building } from '../format';
import type { Look } from '../houses';
import type { Plan } from '../homes';
import type { Plane } from '../shops';

/** a shop's span on the ground floor */
export interface ShopSpot {
  f: Plane;
  u0: number;
  u1: number;
  /** what is sold there (`signs.ts` SHOP); its fascia's cell is 2 × kind or the one after it */
  cell: number;
  shut: boolean;
  /** a hall of an office or a hotel */
  hall: boolean;
  /** where one goes in */
  door: number;
  life: number;
}
/** a lit stand that a shop puts out: which picture is on it (`stands.json`) */
export interface LitSpot {
  f: Plane;
  u: number;
  o: number;
  sign: number;
}
/** a house, its walls as one stands before them */
export interface HouseSpot {
  b: Building;
  l: Look;
  planes: readonly Plane[];
  shops: readonly boolean[];
  plan: Plan | null;
}
export interface Yard {
  f: Plane;
  /** m from the wall to the street */
  deep: number;
  /** the stretch of the wall before which a car would stand */
  car: readonly [number, number] | null;
  /** nothing between it and the street */
  open: boolean;
}
/** a stretch before a wall that nothing may stand in: from `u0` to `u1` along it, `o` m out */
export interface Kept {
  f: Plane;
  u0: number;
  u1: number;
  o0: number;
  o: number;
}

export class Spots {
  readonly shops: ShopSpot[] = [];
  readonly lit: LitSpot[] = [];
  readonly houses: HouseSpot[] = [];
  readonly yards = new Map<Plane, Yard>();
  readonly kept: Kept[] = [];
  /** Shop windows with clear pavement. These are not entrances:
   * unlike kept, they should not influence the yard surface or weeds. */
  displays?: Plane[];
  /** pots that the houses would else have made themselves: their places along the wall */
  readonly pots: { f: Plane; u: number; o: number }[] = [];
  /** drinks machines (their middle along the wall) */
  readonly machines: { f: Plane; u: number }[] = [];

  shop(f: Plane, u0: number, u1: number, cell: number, shut: boolean, hall: boolean, life: number): ShopSpot {
    const s: ShopSpot = { f, u0, u1, cell, shut, hall, door: (u0 + u1) / 2, life };
    this.shops.push(s);
    return s;
  }
  keep(f: Plane, u0: number, u1: number, o: number, o0 = 0) {
    this.kept.push({ f, u0, u1, o0, o });
  }
}
