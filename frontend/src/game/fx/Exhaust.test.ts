import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GhostPlayer, GhostRecorder, decodeGhost, encodeGhost } from '../race/Ghost';
import { tailpipes } from '../render/tailpipes';
import { rearLightSources } from '../render/rearGround';
import { ExhaustFX, newExhaustState, throttleLift, vapour } from './Exhaust';

vi.mock('../render/textures', () => ({ makeSmokeTexture: () => new THREE.Texture() }));

const velocity = new THREE.Vector3(3, -1, 30);
const pipes = tailpipes('shiden');
const frame = new THREE.Matrix4().makeRotationX(0.42).setPosition(-27, 8, 13);
const event = { time: 2, duration: 0.13, seed: 7, power: 0.9 };

describe('the gas itself', () => {
  it('is clear at the pipe, shows a little way off and thins out to nothing', () => {
    expect(vapour(0, 1.5)).toBe(0);
    const at = Array.from({ length: 61 }, (_, i) => vapour((i / 60) * 1.5, 1.5)), top = at.indexOf(Math.max(...at));
    expect(at[1]).toBeLessThan(0.05);
    expect(top / 60 * 1.5).toBeGreaterThan(0.15);
    expect(top / 60 * 1.5).toBeLessThan(0.45);
    for (let i = top; i < 60; i++) expect(at[i + 1]).toBeLessThan(at[i]);
    // (a frame that ends after the puff's life: no root of a negative number, which would black out the picture)
    for (const age of [1.5, 1.6, 9]) expect(vapour(age, 1.5)).toBe(0);
  });

  it('of a car that stands with its engine idling hides nothing behind it', () => {
    const fx = new ExhaustFX(), s = newExhaustState(), one = tailpipes('r34');
    for (let i = 0; i < 600; i++) {
      fx.update(1 / 60);
      fx.emit(s, one, frame, new THREE.Vector3(), 0, 0.12, true, 1 / 60);
    }
    const { alpha, size } = (fx as unknown as { puffs: { alpha: Float32Array; size: Float32Array } }).puffs, seen = [...alpha].filter((a) => a > 0);
    expect(seen.length).toBeGreaterThan(5);
    expect(Math.max(...seen)).toBeLessThan(0.07);
    expect(Math.max(...size)).toBeGreaterThan(1.2);
  });
});

describe('exhaust at the current pose', () => {
  it.each([10, 15, 24, 30, 60, 120, 144, 240])('detects a single key release and ignores gradual lifts at %i Hz', hz => {
    const run = (speed: number) => {
      const s = newExhaustState();
      let n = 0;
      for (let i = 0; i <= hz; i++) if (throttleLift(s, Math.max(0, 1 - speed * i / hz), 1 / hz)) n++;
      return n;
    };
    expect(run(12)).toBe(1);
    expect(run(2)).toBe(0);
  });

  it.each([10, 30, 60, 144])('gives both outlets one pulse and one sound at %i Hz', (hz) => {
    const dt = 1 / hz;
    const fx = new ExhaustFX(), s = newExhaustState();
    const moving = frame.clone();
    const emit = (th: number) => {
      moving.elements[12] += velocity.x * dt;
      moving.elements[14] += velocity.z * dt;
      fx.update(dt);
      return fx.emit(s, pipes, moving, velocity, th, 0.85, true, dt);
    };
    expect(emit(1)).toBe(false);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.42);
    try {
      expect(emit(0)).toBe(true);
    } finally {
      random.mockRestore();
    }
    let frames = 0;
    do {
      if (fx.flames.mesh.geometry.instanceCount) {
        const [at, direction] = fx.flames.attributes;
        expect(fx.flames.mesh.geometry.instanceCount).toBe(2);
        for (const [i, pipe] of pipes.entries()) {
          expect(new THREE.Vector3().fromBufferAttribute(at, i).distanceTo(pipe.position.clone().applyMatrix4(moving))).toBeLessThan(1e-5);
          expect(at.getW(i)).toBeCloseTo(pipe.radius, 5);
          expect(new THREE.Vector3().fromBufferAttribute(direction, i).length()).toBeCloseTo(1, 5);
        }
        expect(rearLightSources([], new THREE.Vector3(-27, 8, 13), fx.flames)).toBe(2);
        frames++;
      }
      expect(emit(0)).toBe(false);
    } while (frames <= hz && fx.flames.mesh.geometry.instanceCount);
    expect(frames).toBe(Math.ceil(0.142 * hz));
    expect(rearLightSources([], velocity, fx.flames)).toBe(0);
  });

  it('follows recorded pulses independently of throttle inference, then clears the spill', () => {
    const fx = new ExhaustFX(), s = newExhaustState();
    s.lastThrottle = 1;
    s.time = 2.01;
    const emit = (pulse: typeof event | null) => fx.emit(s, pipes, frame, velocity, 0, 1, true, 0.01, pulse);
    expect(emit(null)).toBe(false);
    expect(fx.flames.mesh.geometry.instanceCount).toBe(0);
    expect(emit(event)).toBe(true);
    expect(fx.flames.mesh.geometry.instanceCount).toBe(2);
    const shape = fx.flames.attributes[2].array.slice();
    fx.update(0.01);
    expect(emit(event)).toBe(false);
    expect(fx.flames.attributes[2].array).toEqual(shape);
    expect(rearLightSources([], new THREE.Vector3(), fx.flames)).toBe(2);
    expect(rearLightSources([], new THREE.Vector3(20, 20, 90), fx.flames)).toBe(0);
    fx.clear();
    expect(rearLightSources([], new THREE.Vector3(), fx.flames)).toBe(0);
  });

  it('seeks, loops and restarts with independent pulses without changing the uploaded ghost', async () => {
    const recorder = new GhostRecorder();
    recorder.sample(4, velocity, new THREE.Quaternion(), 0);
    const clean = recorder.data();
    recorder.backfire(0, event);
    recorder.backfire(2, event);
    recorder.backfire(2.09, { ...event, seed: 15 });
    const data = recorder.data();
    recorder.reset();
    const player = new GhostPlayer(data);
    expect(player.backfireAt(2.17)?.seed).toBe(15);
    expect(player.backfireAt(2.25)).toBeNull();
    expect(player.backfireAt(2.02)?.seed).toBe(7);
    expect(player.backfireAt(0.13)).toBeNull();
    expect(player.backfireAt(0)?.time).toBe(0);
    expect(recorder.data().backfires).toEqual([]);
    expect(clean.backfires).toEqual([]);
    const saved = await encodeGhost(data);
    expect(saved).toEqual(await encodeGhost(clean));
    const loaded = new GhostPlayer(await decodeGhost(saved));
    expect(loaded.backfireAt(2.03)).toBeNull();
  });
});
