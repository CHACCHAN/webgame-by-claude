import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { newPose } from '../../net/PeerTrack';
import type { CarVisual } from '../../render/CarVisual';
import { RoamPeers, type PeerStage } from '../RoamPeers';

describe('another player’s vehicle', () => {
  it('that his R puts elsewhere has the traffic make room there on this screen too: once, and at the new place', () => {
    const at: number[] = [], pose = newPose(), root = new Object3D(), peers = new RoamPeers({ putDown: (v: CarVisual) => at.push(v.root.position.x) } as unknown as PeerStage);
    const visual = { root, rig: {}, setBrakeLights: () => {}, syncFromPose: (p: { position: Vector3 }) => root.position.copy(p.position) }, drawn = { peer: { car: 'hayate', pose }, visual, spin: 0, epoch: undefined, fx: {} };
    for (const [epoch, x] of [[1, 0], [1, 1], [2, 7], [2, 8]]) (pose.epoch = epoch), (pose.position.x = x), peers['pose'](drawn as never, 1 / 60, 16, 1);
    expect(at).toEqual([0, 7]);
  });
});
