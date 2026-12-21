import * as THREE from 'three';
import type { Track } from '../track/Track';

/** Ground point and signed cross-slope at the time the cab passed it. */
export class TrainPoint extends THREE.Vector3 {
  bank = 0;
}

const _d = new THREE.Vector3(), _e = new THREE.Vector3();

/** Path driven by the leading bogie: points every half metre, newest last, about 70 m kept. */
export class TrainPath {
  private pts: TrainPoint[] = [];
  private head = new TrainPoint();

  /** At a grid or a respawn there is no driven path yet. Seed just the missing
   * history in this lane. Never project a moving train back onto the road. */
  startOnTrack(track: Track, head: THREE.Vector3) {
    this.pts.length = 0;
    const { s, lateral, height } = track.project(head.x, head.y, head.z);
    // Without two samples behind the cab, use the same straight start as a teleport.
    if (s < 4 || Math.abs(height) > 0.3 || Math.abs(lateral) > track.widthAt(s) / 2) return;
    const steps = Math.min(40, Math.floor(s / 2));
    for (let back = steps * 2; back >= 2; back -= 2) {
      const p = new TrainPoint();
      track.pointAt(s - back, lateral, p);
      p.bank = -track.bank[Math.round(s - back)]; // local +X is left
      this.pts.push(p);
    }
  }

  reset(head: THREE.Vector3, fwd: THREE.Vector3, bank = 0) {
    this.head.copy(head).bank = bank;
    const a = new TrainPoint().copy(head).addScaledVector(fwd, -80), b = new TrainPoint().copy(head);
    a.bank = b.bank = bank;
    this.pts = [a, b];
  }

  advance(head: THREE.Vector3, fwd: THREE.Vector3, bank = 0) {
    const last = this.pts[this.pts.length - 1];
    // Without a known lane or previous pose, start straight behind the cab.
    if (!last || last.distanceTo(head) > 30) return this.reset(head, fwd, bank);
    this.head.copy(head).bank = bank;
    // reversing: give back the path the bogie has backed over
    while (true) {
      const a = this.pts[this.pts.length - 2], b = this.pts[this.pts.length - 1];
      if (_d.subVectors(head, b).dot(_e.subVectors(b, a)) >= 0) break;
      // Past the oldest sample, move the straight extension back with the head.
      // Appending here would fold the path and flip the cab half a bogie spacing later.
      if (this.pts.length === 2) {
        a.copy(head).addScaledVector(_e.normalize(), -80);
        b.copy(head).bank = bank;
        return;
      }
      this.pts.pop();
    }
    if (this.pts[this.pts.length - 1].distanceTo(head) >= 0.5) {
      const p = new TrainPoint().copy(head);
      p.bank = bank;
      this.pts.push(p);
    }
    // keep ~70 m: drop the oldest points beyond it
    let len = 0;
    for (let i = this.pts.length - 1; i > 0; i--) {
      len += this.pts[i].distanceTo(this.pts[i - 1]);
      if (len > 70 && i > 1) {
        this.pts.splice(0, i - 1);
        break;
      }
    }
  }

  /** point `d` metres back along the path from the head (extrapolated past the oldest point) */
  at<T extends THREE.Vector3>(d: number, out: T) {
    let prev = this.head;
    for (let i = this.pts.length - 1; i >= 0; i--) {
      const p = this.pts[i];
      const seg = prev.distanceTo(p);
      if (seg >= d && seg > 1e-6) {
        if (out instanceof TrainPoint) out.bank = THREE.MathUtils.lerp(prev.bank, p.bank, d / seg);
        return out.lerpVectors(prev, p, d / seg);
      }
      d -= seg;
      prev = p;
    }
    const a = this.pts[0], b = this.pts[1] ?? this.head;
    _d.subVectors(a, b).normalize();
    if (out instanceof TrainPoint) out.bank = a.bank;
    return out.copy(a).addScaledVector(_d, d);
  }
}
