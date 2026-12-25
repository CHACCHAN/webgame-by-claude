import { Object3D, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { newPose } from '../../net/PeerTrack';
import type { CarVisual } from '../../render/CarVisual';
import { RoamPeers, type PeerStage } from '../RoamPeers';

vi.mock('../../render/vehicleModels', () => ({ vehicleModelReady: () => true, vehicleModelKey: (id: string) => id, ensureVehicleModels: async () => undefined }));

describe('another player’s vehicle', () => {
  it('that his R puts elsewhere has the traffic make room there on this screen too: once, and at the new place', () => {
    const at: number[] = [], pose = newPose(), root = new Object3D(), peers = new RoamPeers({ putDown: (v: CarVisual) => at.push(v.root.position.x) } as unknown as PeerStage);
    const visual = { root, rig: {}, setBrakeLights: () => {}, syncFromPose: (p: { position: Vector3 }) => root.position.copy(p.position) }, drawn = { peer: { car: 'hayate', pose }, visual, spin: 0, epoch: undefined, fx: {} };
    for (const [epoch, x] of [[1, 0], [1, 1], [2, 7], [2, 8]]) (pose.epoch = epoch), (pose.position.x = x), peers['pose'](drawn as never, 1 / 60, 16, 1);
    expect(at).toEqual([0, 7]);
  });

  it('whose building failed is built again after a while, not in every frame and not never', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const said = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const peers = new RoamPeers({ most: 4, reach: 100 } as unknown as PeerStage), tries: number[] = [];
    (peers as unknown as { build: unknown }).build = async (_: number, d: { state: string }) => {
      d.state = 'build';
      tries.push(performance.now());
      if (tries.length === 1) throw new Error('out of memory');
      d.state = 'shown';
    };
    const him = { id: 3, car: 'hayate', color: null, distance: 5, pose: newPose() };
    for (let i = 0; i < 600; i++) {
      peers.update([him] as never, 1 / 60, 1000 / 60);
      await Promise.resolve(), await Promise.resolve();
      vi.advanceTimersByTime(1000 / 60);
    }
    expect(tries).toHaveLength(2);
    expect(tries[1] - tries[0]).toBeGreaterThan(4900);
    expect(tries[1] - tries[0]).toBeLessThan(5200);
    said.mockRestore();
    vi.useRealTimers();
  });
});
