import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Track } from '../track/Track';
import { AUTOBAHN } from '../track/courseDesign';
import { SHOULDER } from '../track/roadGeometry';
import { autobahnVerges } from './autobahnScenery';
import { buildGuardrails } from './autobahnStructures';
import { gpuBytes } from './gpuBytes';

const track = new Track(AUTOBAHN);
const edge = track.width[0] / 2 + SHOULDER, median = 2.6;
const exit = track.zoneRanges('interchange')[0][0] + 60;
const gap: [number, number] = [exit - 30, exit + 240 + 150];
const rails = (detail = true) => buildGuardrails(track, edge, median, gap, detail, detail);

function spans(mesh: THREE.InstancedMesh) {
  const list = new Map<number, THREE.Matrix4>();
  const m = new THREE.Matrix4();
  for (let k = 0; k < mesh.count; k++) {
    mesh.getMatrixAt(k, m);
    if (m.determinant()) list.set(k, m.clone());
  }
  return list;
}

describe('motorway barriers', () => {
  it('faces each carriageway and stops exactly at both ends of the exit opening', () => {
    const { near, update } = rails();
    const right = new THREE.Vector3(), p = new THREE.Vector3(), axis = new THREE.Vector3();
    for (const s of gap) {
      update(track.pointAt(s));
      let nearestEnd = Infinity, lines = 0;
      for (const m of spans(near).values()) {
        p.setFromMatrixPosition(m);
        const { lateral, index } = track.project(p.x, p.y, p.z);
        track.getRight(index, right);
        axis.setFromMatrixColumn(m, 0);
        if (lateral > 0) {
          lines |= 1;
          expect(axis.dot(right)).toBeLessThan(-0.99);
          const end = new THREE.Vector3(0, 0, 4).applyMatrix4(m);
          const cut = track.pointAt(s, edge);
          nearestEnd = Math.min(nearestEnd, p.distanceTo(cut), end.distanceTo(cut));
          const mid = p.lerp(end, 0.5);
          const at = track.project(mid.x, mid.y, mid.z).s;
          expect(at <= gap[0] || at >= gap[1]).toBe(true);
        } else if (lateral < -edge - median / 2) {
          lines |= 2;
          expect(axis.dot(right)).toBeLessThan(-0.99);
        } else {
          lines |= 4;
          expect(axis.dot(right)).toBeGreaterThan(0.99);
        }
      }
      expect(lines).toBe(7);
      expect(nearestEnd).toBeLessThan(0.001);
    }
  });

  it('preserves instance slots across refreshes, never draws the same bay twice and handles camera cuts', () => {
    const { near, far, update } = rails();
    update(track.pointAt(1856));
    const previous = spans(near), version = near.instanceMatrix.version;
    update(track.pointAt(1859));
    expect(near.instanceMatrix.version).toBe(version);
    update(track.pointAt(1888));
    const next = spans(near);
    let same = 0;
    for (const [slot, m] of previous) if (next.get(slot)?.equals(m)) same++;
    expect(same).toBeGreaterThan(previous.size * 0.8);
    for (const s of [0, 3200, 6120, track.length, 650]) {
      const eye = track.pointAt(s);
      update(eye);
      const close = spans(near);
      const keys = new Set<string>();
      const p = new THREE.Vector3();
      let nearest = Infinity;
      for (const m of [...close.values(), ...spans(far).values()]) {
        p.setFromMatrixPosition(m);
        keys.add(p.toArray().join(','));
        const distance = p.distanceTo(eye);
        nearest = Math.min(nearest, distance);
        expect(distance).toBeLessThan(1450);
      }
      expect(keys.size).toBe(close.size + spans(far).size);
      expect(nearest).toBeLessThan(9);
    }
  });

  it('keeps steel UVs, a seated channel and two stamped crests on a bounded instance budget', () => {
    const { near, far } = rails();
    expect(near.castShadow && !far.castShadow).toBe(true);
    expect(gpuBytes(near, far)).toBeLessThan(180_000);
    const triangles = (mesh: THREE.InstancedMesh) => mesh.geometry.index!.count / 3 * mesh.count;
    expect(triangles(near) + triangles(far)).toBeLessThan(50_000);
    const { position, uv, tint, pbr } = near.geometry.attributes;
    expect(tint.normalized && pbr.normalized).toBe(true);
    const crests = new Set<number>();
    let foot = Infinity;
    for (let i = 0; i < position.count; i++) {
      foot = Math.min(foot, position.getY(i));
      if (position.getX(i) > 0.174 && position.getZ(i) === 4) crests.add(position.getY(i));
    }
    expect(foot).toBeLessThan(-0.12);
    expect(crests.size).toBe(2);
    const ix = near.geometry.index!.array;
    const st = (i: number) => new THREE.Vector2(uv.getX(i), uv.getY(i));
    for (let i = 0; i < ix.length; i += 3) {
      const a = st(ix[i]), b = st(ix[i + 1]), c = st(ix[i + 2]);
      expect(Math.abs(b.sub(a).cross(c.sub(a)))).toBeGreaterThan(0);
    }
    const plain = rails(false);
    expect(triangles(plain.near)).toBeLessThan(triangles(near));
    expect(plain.near.castShadow).toBe(false);
  });

  it('meets the asphalt below the lip and leaves the valley between the two bridge decks open', () => {
    const bridges = track.zoneRanges('bridge');
    const { geo, beyond } = autobahnVerges(track, edge, -(3 * edge + median), bridges, exit + 240);
    const { position, normal } = geo.attributes;
    const [a, b] = bridges[0];
    const p = new THREE.Vector3();
    let left = Infinity, right = Infinity, minY = 1, overValley = 0, atGore = -Infinity;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      minY = Math.min(minY, normal.getY(i));
      left = Math.min(left, p.distanceTo(track.pointAt(a - 2, -edge)));
      right = Math.min(right, p.distanceTo(track.pointAt(b + 2, -edge)));
      const at = track.project(p.x, p.y, p.z);
      if (at.s > a && at.s < b) overValley++;
      if (at.lateral > 0 && Math.abs(at.s - exit - 240) < 4) atGore = Math.max(atGore, at.height);
    }
    expect(left).toBeCloseTo(0.024, 3);
    expect(right).toBeCloseTo(0.024, 3);
    expect(atGore).toBeCloseTo(-0.56, 2);
    expect(minY).toBeGreaterThan(0.9);
    expect(overValley).toBe(0);
    expect(Math.min(...beyond)).toBe(0);
    expect(Math.max(...beyond)).toBeGreaterThan(3);
  });
});
