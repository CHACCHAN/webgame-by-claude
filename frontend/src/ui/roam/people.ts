import type { CarId } from '../../game/vehicle/carSpecs';
import { roamNet, useRoam } from '../../store/roam';

/** Somebody else in the town, as the maps and the lists show them. */
export interface Person {
  id: number;
  name: string;
  slot: number;
  car: CarId;
  x: number;
  z: number;
  /** the vehicle is heard of right now; else only where its last report had it (to 10 m) */
  live: boolean;
  rival: boolean;
  busy: boolean;
}

/** Everybody but ourselves whose place is known. */
export function people(): Person[] {
  const { members, selfId } = useRoam.getState(), out: Person[] = [], shown = new Map(roamNet.peers().map((p) => [p.id, p]));
  for (const m of members) {
    if (m.id === selfId) continue;
    const p = shown.get(m.id);
    if (p) out.push({ id: m.id, name: m.name, slot: m.slot, car: p.car, x: p.pose.position.x, z: p.pose.position.z, live: true, rival: p.rival, busy: p.inBattle });
    else if (m.x !== null && m.z !== null) out.push({ id: m.id, name: m.name, slot: m.slot, car: m.car_id, x: m.x, z: m.z, live: false, rival: false, busy: false });
  }
  return out;
}
