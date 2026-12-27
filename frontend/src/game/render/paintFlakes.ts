import type * as THREE from 'three';
import { Fn, If, abs, cameraProjectionMatrix, cameraViewMatrix, dot, exp2, float, floor, int, log2, materialNormal, materialRoughness, max, min, modelScale, modelWorldMatrix, normalLocal, normalViewGeometry, normalize, positionLocal, positionView, positionViewDirection, renderGroup, screenSize, select, smoothstep, sqrt, uint, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { plainValue } from './ownRefresh';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What a paint is made of, close by (quality ultra).
 *
 * A metallic's colour comes from aluminium flakes (a pearl's from mica) a few tenths of a millimetre wide, each a
 * small mirror lying a few degrees off the panel. `CarModel.FINISH` has them all together as one wide lobe (the
 * recipe's roughness). That is right from some metres away; close by one sees them singly: the panel is grained, and
 * under the sun or a lamp it glitters round the highlight. So as far as a pixel is small enough, the lobe's width is
 * taken apart: each cell of the panel gets a tilt of its own (`normal`) and a narrower lobe (`roughness`),
 * and the two widths together (α² = α²cell + 2 σ²tilt) are always the recipe's. From further away the tilt goes and
 * the lobe is the recipe's again: the panel's brightness is the same at every distance, nothing has to fade in.
 *
 * The cells are a little over a pixel wide whatever the distance (two sizes, an octave apart, mixed), in the mesh's own
 * frame in metres (panels have no UVs, and quantised models carry a scale): they ride with the panel. How far a cell
 * stands for one flake or for the average of many is `share`.
 *
 * (A sprayed coat's ripples, "orange peel", were tried and left out: at a real coat's slopes, 0.1–0.3 degrees over some
 * millimetres, nothing shows from the nearest a camera here gets.)
 *
 * One node each for all paints. How much of a paint is flakes is a number on its material
 * (`userData.flakes`, set with the finish), so every paint stays one shader.
 */
export const flakes = {
  /** the smallest cell (m), and the widest that still shows a flake's whole tilt */
  finest: 0.0006,
  single: 0.0003,
  /** a flake's own lobe (α) */
  alpha: 0.05,
  /** 1 = as described, 0 = none (for a pair of pictures) */
  level: 1,
};

const live = (read: () => number): N => (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(read);
const level: N = live(() => flakes.level), alpha: N = live(() => flakes.alpha), single: N = live(() => flakes.single);
/** how much of the paint drawn is flakes (its finish's; 0 for a solid and a satin; under 0: bare metal with a brushed grain, `carSurface.ts` `brushed`) */
export const flakeShare: N = plainValue(uniform(0) as N).onObjectUpdate(({ material }: { material: THREE.Material | null }) => (material?.userData.flakes as number | undefined) ?? 0);

/** metres of the panel in one pixel, seen square on */
export const panelPixel = (): N => (positionView as N).z.negate().max(0.05).mul(2).div((cameraProjectionMatrix as N).element(1).y.mul(screenSize.y));

/**
 * How far the flakes show singly: whole near by, less and less as more of them share a cell or the panel turns away
 * (at a flat angle the square cells are slanted into streaks, a panel close under the camera looked furred)
 */
const share = (px: N): N => {
  const facing: N = dot(normalViewGeometry, positionViewDirection);
  return min(single.div(px.mul(CELL)), 1).mul(smoothstep(0.25, 0.8, facing)).mul(flakeShare.max(0)).mul(level);
};
/** a cell's width in pixels */
const CELL = 1.4;

/** three numbers 0 … 1 for a place in whole numbers (pcg3d: Jarzynski and Olano, 2020) */
function scatter(a: N, b: N, c: N): N[] {
  const part = (v: N): N => uint(int(v)).mul(uint(1664525)).add(uint(1013904223)).toVar();
  const x = part(a), y = part(b), z = part(c);
  const turn = () => {
    x.addAssign(y.mul(z));
    y.addAssign(z.mul(x));
    z.addAssign(x.mul(y));
  };
  turn();
  for (const v of [x, y, z]) v.assign(v.bitXor(v.shiftRight(uint(16))));
  turn();
  return [x, y, z].map((v) => float(v.shiftRight(uint(8))).div(16777216));
}

let nodes: { normal: N; roughness: N } | null = null;
/** the normal and the roughness of the colour under the coat */
export function paintNodes() {
  if (nodes) return nodes;
  /** the square of the lobe's width that the tilts take over */
  const spread = (s: N): N => {
    const a: N = materialRoughness.mul(materialRoughness);
    return max(a.mul(a).sub(alpha.mul(alpha)), 0).mul(s.mul(s));
  };
  const normal = Fn(() => {
    const n: N = (materialNormal as N).toVar(), out: N = vec3(n).toVar();
    const px: N = panelPixel().toVar(), s: N = share(px).toVar();
    If(s.greaterThan(0.04), () => {
      const p: N = positionLocal.mul(modelScale).toVar(), side: N = abs(normalLocal).toVar();
      const onX = side.x.greaterThan(max(side.y, side.z)), onY = side.y.greaterThan(side.z);
      const at: N = select(onX, p.zy, select(onY, p.xz, p.xy)).toVar(), plane: N = select(onX, float(0), select(onY, float(1), float(2)));
      const octave: N = log2(max(px.mul(CELL).div(flakes.finest), 1)).toVar(), whole: N = floor(octave).toVar(), part: N = octave.sub(whole).toVar();
      const tilt: N = vec2(0).toVar();
      for (const k of [0, 1]) {
        const step: N = whole.add(k), cell: N = floor(at.div(exp2(step).mul(flakes.finest))).toVar();
        const [u, v] = scatter(cell.x, cell.y, step.mul(3).add(plane));
        tilt.addAssign(vec2(u, v).sub(0.5).mul(sqrt(k ? part : part.oneMinus())));
      }
      // (evenly spread over ± h: σ² = h² / 3 each way, and a lobe of width α has σ² = α² / 2)
      tilt.mulAssign(sqrt(spread(s).mul(1.5)).mul(2));
      const slope: N = select(onX, vec3(0, tilt.y, tilt.x), select(onY, vec3(tilt.x, 0, tilt.y), vec3(tilt, 0)));
      // (`cameraViewMatrix` × `modelWorldMatrix`, not `modelViewMatrix`: that is one variable of the whole shader, `rainBeads.ts`)
      const change: N = (cameraViewMatrix as N).mul((modelWorldMatrix as N).mul(vec4(slope.div(modelScale.max(1e-6)), 0))).xyz.toVar();
      out.assign(normalize(n.add(change.sub(n.mul(dot(n, change))))));
    });
    return out;
  })();
  const roughness = Fn(() => {
    const a: N = materialRoughness.mul(materialRoughness);
    return sqrt(sqrt(a.mul(a).sub(spread(share(panelPixel())))));
  })();
  return (nodes = { normal, roughness });
}
