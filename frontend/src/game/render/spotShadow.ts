import type * as THREE from 'three';
import { Fn, Loop, cos, float, int, reference, renderGroup, select, sin, texture, vec2 } from 'three/tsl';
import { grain } from './grain';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** the golden angle: each point of the disc is this far round from the one before it */
const TURN = Math.PI * (3 - Math.sqrt(5)), C = Math.cos(TURN), S = Math.sin(TURN);

/**
 * The shadow of a pooled spot (`LightRig`): a disc of points `shadow.radius` texels wide, turned from pixel to pixel by a grain that goes
 * on from frame to frame where they are gathered over time. three.js' own filter turns five points by a pattern that stands
 * still: under the garage's wide, soft lamp it lay on every car as the dots of a printed picture. (Under that lamp more points, too: on the
 * qualities that do not gather their frames the pattern stands still here as well.)
 */
export const spotFilter = (size: number) =>
  ({ depthTexture, shadowCoord, shadow }: { depthTexture: THREE.DepthTexture; shadowCoord: N; shadow: THREE.LightShadow }): N =>
    Fn(() => {
      const at: N = shadowCoord.toVar(), wide: N = (reference('radius', 'float', shadow as never) as N).setGroup(renderGroup).toVar();
      const n: N = select(wide.greaterThan(3), int(18), int(5)).toVar(), angle: N = grain().mul(Math.PI * 2).toVar();
      const way: N = vec2(cos(angle), sin(angle)).toVar(), lit: N = float(0).toVar();
      const range: N = { start: int(0), end: n, name: 'spotPoint', type: 'int', condition: '<' };
      Loop(range, ({ spotPoint }: Record<string, N>) => {
        const from: N = way.mul(float(spotPoint).add(0.5).div(float(n)).sqrt().mul(wide).div(size));
        lit.addAssign((texture(depthTexture, at.xy.add(from)) as N).compare(at.z));
        way.assign(vec2(way.x.mul(C).sub(way.y.mul(S)), way.x.mul(S).add(way.y.mul(C))));
      });
      return lit.div(float(n));
    })();
