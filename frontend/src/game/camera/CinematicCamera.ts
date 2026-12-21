import * as THREE from 'three';
import type { Track } from '../track/Track';
import { COURSES, type CourseId } from '../track/courses';
import type { TerrainData } from '../track/terrain';
import type { CarSpec } from '../vehicle/carSpecs';
import { clamp, damp, lerp, smoothstep } from '../util/math';
import { panClear, placePan } from './trackside';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), cab = new THREE.Vector3();

const onPass = (track: Track) => COURSES[track.design.id as CourseId]?.style === 'touge';

type Roofs = readonly [number, number][];

/** Bring the crane under the roof before the subject arrives. The whole
 * camera path, including the arm trailing the subject, must clear the exit. */
function underRoof(roofs: Roofs, s: number) {
  let lower = 0;
  for (const [a, b] of roofs) {
    lower = Math.max(lower, smoothstep(a - 95, a - 36, s) * smoothstep(b + 95, b + 32, s));
  }
  return lower;
}

/** Four shots for the title and replay. Stand over the road to stay clear of
 * retaining walls and vegetation. The race and garage use their own cameras. */
export class CinematicCamera {
  shot = 0;
  previousShot = -1;
  t = 0;
  anchor = new THREE.Vector3();
  anchorS = 0;
  private readonly axis = new THREE.Vector3();
  private reach = 0;
  private along = 0;
  private across = 0;
  private height = 0;
  side = 1;
  fore = 1;
  look = new THREE.Vector3();

  reset() {
    this.shot = this.t = 0;
    this.fore = this.side = 1;
    this.previousShot = -1;
  }

  /** Returns true for the first frame after a cut, so the renderer discards its history. */
  follow(
    cam: THREE.PerspectiveCamera, track: Track, land: Pick<TerrainData, 'heightAt'>, roofs: Roofs,
    car: THREE.Vector3, trackS: number, spec: CarSpec, dt: number, time: number, menu = false, head?: THREE.Object3D,
  ): boolean {
    // The train is driven from its leading bogie. A five-metre dolly in
    // front of it is inside a long nose. Stay ahead of the cab on a swing.
    const nose = spec.train ? (spec.train.consist?.[0].front ?? (spec.train.carLength - spec.train.bogies) / 2) : 0;
    const approach = spec.train ? nose + (nose > 4 ? 7 : 4) : spec.jet ? spec.size.length * 0.85 : spec.tank ? 4.5 : 0;
    const target = spec.train ? 1.45 : spec.jet ? 1.1 : spec.tank ? 0.85 : 0.6;
    this.t += dt;
    // (a menu holds a shot of its own: the turn of the four goes on underneath and is there again afterwards)
    const shots = 4;
    if (this.t > 7) {
      this.t = 0;
      this.shot = (this.shot + 1) % shots;
      // (the swing: from ahead of the car this time, from behind it the next)
      if (this.shot === 0) this.fore = -this.fore;
    }
    // Cut between shots. Interpolating from a trackside camera dragged the next view through
    // guardrails and trees, or across the entire course when a replay restarted.
    const shot = menu ? 4 : this.shot;
    // The shot timer also reads zero on the frame *after* changing the shot.
    // Invalidate history exactly once, including a loop back to the very same shot.
    const cut = shot !== this.previousShot;
    this.previousShot = shot;
    if (cut) this.look.set(0, 0, 0);
    // how far from the centre line a camera may stand and still be on the road, inside the rails
    const inside = (s: number) => Math.max(1.2, track.widthAt(s) / 2 - 0.7);
    // Ease in road coordinates. In world space a fast-moving camera fell
    // behind the car and the smoothed path cut across rails on switchbacks.
    const move = (along: number, across: number, height: number, speed: number, floor = 0) => {
      const w = cut ? 1 : 1 - Math.exp(-dt * speed);
      this.along = lerp(this.along, along, w);
      this.across = lerp(this.across, across, w);
      const s = trackS + this.along, limit = inside(s);
      track.pointAt(s, clamp(this.across, -limit, limit), cam.position);
      const ground = cam.position.y;
      this.height = lerp(this.height, height + Math.max(floor, car.y - ground), w);
      // The lamp housings below the beams are lower than the slab itself.
      const down = underRoof(roofs, s);
      cam.position.y += lerp(this.height, Math.min(this.height, 3.95), down);
    };
    // Fighters run only on the open airfield. A dolly on the inside of a
    // taxiway turn can be closer than the nose, even 25 m ahead by chainage.
    // Track in the aircraft's horizontal frame with a little yaw lag.
    const aircraft = (along: number, across: number, height: number) => {
      const direction = head ? _v.set(0, 0, 1).applyQuaternion(head.quaternion) :
        track.pointAt(trackS + 1, 0, _v).sub(track.pointAt(trackS, 0, _w));
      direction.setY(0).normalize();
      const axis = this.axis.lerp(direction, cut ? 1 : 1 - Math.exp(-dt * 5)).normalize();
      cam.position.set(car.x + axis.x * along - axis.z * across, car.y + height, car.z + axis.z * along + axis.x * across);
    };
    // Distance from the centre line, positive towards the local right.
    track.pointAt(trackS, 0, _v);
    track.pointAt(trackS, 1, _w);
    const lateral = (car.x - _v.x) * (_w.x - _v.x) + (car.z - _v.z) * (_w.z - _v.z);
    // The leading bogie and the tip of a long nose can be over 13 m apart.
    // Bisect their angular separation. The head car is on the chord between
    // its bogies, so it points outside the bend on a tight turn.
    const aim = (height: number) => {
      _v.copy(car).y += height;
      if (spec.train && nose > 4) {
        if (head) {
          head.updateWorldMatrix(true, false);
          const bogies = spec.train.consist?.[0].bogies ?? spec.train.bogies;
          cab.set(0, 1.25, bogies * 0.5 + nose).applyMatrix4(head.matrixWorld);
        } else {
          track.pointAt(trackS + nose, lateral, cab).y += 1.25;
        }
        const eye = cam.position;
        _v.sub(eye).normalize().add(cab.sub(eye).normalize()).add(eye);
      }
      cam.lookAt(_v);
    };
    let fov = 45;
    switch (shot) {
      case 0: {
        // a slow swing along the road, from ahead of the car (or behind it) to beside it, on the side of the car
        // where the road has room, and never nearer than five metres: a full orbit as wide as the road stood right
        // over a car that drove along its edge (a picture of a roof, six seconds into the title), and on a narrow
        // road there is no room beside a car at all
        if ((!spec.jet || cut) && lateral * this.side > 0.3) this.side = -this.side;
        const a = time * 0.25;
        const room = inside(trackS);
        const gap = Math.abs(clamp(lateral + this.side * Math.abs(Math.sin(a)) * 6, -room, room) - lateral);
        const sign = spec.train ? 1 : this.fore;
        const along = sign * (approach + Math.max(Math.abs(Math.cos(a)) * 9, Math.sqrt(Math.max(0, 27 - gap * gap))));
        // The leading bogie can still be on the grid when the swing
        // crosses the start banner. Rise only once the cab is through.
        const beforeGate = spec.train && trackS < track.startS && onPass(track);
        const lift = Math.min(beforeGate ? 0.9 : Infinity, (spec.train ? 4.2 : 2.6) * Math.abs(Math.sin(a)));
        if (spec.jet) aircraft(along, this.side * gap, 6 + lift);
        else move(along, lateral + this.side * gap, 1.7 + lift, 6);
        aim(target);
        fov = 52;
        break;
      }
      case 1: {
        // trackside pan
        if (cut) {
          this.anchorS = placePan(track, land, car, trackS, this.anchor);
          this.reach = spec.jet ? 10 : spec.train ? 6.5 : spec.tank ? 5.7 : spec.bike ? 3.6 : 4.25;
          // Keep the low runway pan on the open apron. At a narrow stand,
          // look over the aircraft so even a close wingtip passes below us.
          if (spec.jet) {
            const at = track.project(this.anchor.x, this.anchor.y, this.anchor.z);
            if (Math.abs(at.lateral - lateral) < 20) {
              this.anchor.y += 16;
              this.reach = 14.5;
            }
          }
          // Keep the back of the pass information board above the frame.
          const board = track.startS + 180;
          if (this.reach <= 4.25 && this.anchorS > board + 12 && trackS < board + 32 && onPass(track)) {
            this.anchor.y += 0.8;
            this.reach = 3.5;
          }
        }
        cam.position.copy(this.anchor);
        aim(target);
        // Pull out as the car comes past. A fixed wide angle made a car 70 m away
        // little more than a pair of lights. Keep enough road around it to read the bend.
        const reach = this.reach;
        // Approach a wide angle smoothly at the stand, including at high
        // speed. Keep the telephoto end narrow enough for the car to read.
        const distance = Math.hypot(this.anchor.distanceTo(car), spec.jet ? 0 : reach * 1.55);
        fov = Math.max(7.5, THREE.MathUtils.radToDeg(2 * Math.atan(reach / distance)));
        // Cut away as the subject disappears round the next bend.
        if (trackS > this.anchorS + 80 || (spec.train && trackS > this.anchorS - nose - 4) || (this.t > 0.6 && !panClear(track, land, this.anchor, this.anchorS, car, trackS))) this.t = 7;
        break;
      }
      case 2: {
        // low front three-quarter tracking shot: ahead of the car and beside its lamps' cones (inside them their
        // glow in the haze whitens the picture), on the side where the road has room
        if ((!spec.jet || cut) && lateral * this.side > 0.3) this.side = -this.side;
        const s = trackS + 5.5 + approach;
        const off = clamp(lateral + this.side * 3.2, -inside(s), inside(s));
        // Where the road leaves less room beside the cones, look over them.
        const lift = Math.max(0, 2.4 - Math.abs(off - lateral)) * 1.1;
        if (spec.jet) aircraft(s - trackS, this.side * 4, 2.8);
        else move(s - trackS, off, target + lift, 8, 0.45);
        aim(target - 0.1);
        fov = 50;
        break;
      }
      case 4: {
        // the conditions screen: behind the car and beside it, at a driver's height, looking down the road. What a
        // time of day and its weather look like is the sky, the lamps and the road ahead, not a car from above.
        // On the left, keeping the car clear of the list of conditions.
        move(-7.5, lateral - 2.6, 2.2, 5);
        track.pointAt(trackS + 38, 0, _v);
        this.look.lerp(_w.set(_v.x, Math.max(_v.y, car.y - 1.5) + 2.4, _v.z), this.look.lengthSq() === 0 ? 1 : 1 - Math.exp(-dt * 2.5));
        cam.lookAt(this.look);
        fov = 56;
        break;
      }
      default: {
        // High and wide in the open. Follow a train from ahead of the
        // leading bogie so the lower end of the move stays outside its cars.
        if (spec.jet) {
          aircraft(-29, 0, 16);
          cam.lookAt(car);
        } else {
          const down = underRoof(roofs, trackS);
          const offset = spec.train ? nose + lerp(24, 11, down) : -lerp(24, 9, down);
          move(offset, 0, lerp(16, 3.4, down), 2 + 8 * down);
          track.pointAt(trackS + (spec.train ? -1 : 1) * lerp(25, 3, down), 0, _v);
          _v.y += down * (target + 0.8);
          cam.lookAt(_v.lerp(car, 0.49));
        }
        fov = 49;
      }
    }
    const ground = land.heightAt(cam.position.x, cam.position.z) + 1;
    if (cam.position.y < ground) cam.position.y = ground;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = cut || shot === 1 ? fov : damp(cam.fov, fov, 2, dt);
      cam.updateProjectionMatrix();
    }
    return cut;
  }
}
