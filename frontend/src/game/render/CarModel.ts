import { buildTrain, type TrainRig } from './TrainModel';
import { buildRoach, type CreatureRig } from './RoachModel';
import { buildBike, type BikeRig } from './BikeModel';
import { buildTank, type TankRig } from './TankModel';
import { buildJet, type JetRig } from './JetModel';
import * as THREE from 'three';
import { max, mix as blend, normalWorld } from 'three/tsl';
import { useVehicleTemplate, VehicleTemplates } from './vehicleCache';
import type { CarId, CarSpec, RoadCarId } from '../vehicle/carSpecs';
import { glassMaterial, onCarsGround, paintMaterial, trimMaterial } from './carSurface';
import { citySky } from './cityLight';
import { probing } from './reflectionProbe';
import { wornBlack } from './roadFilm';
import { hangWipers } from './wipers';
import { hasExhaust, type Finish } from '../vehicle/kinds';
import { outlet, type Outlet, tailpipes } from './tailpipes';
import { COLORS, paintFinishOf } from '../vehicle/paints';
import { headLens, ownGlow, tailLens } from './lampGlass';
import { CAR_MOVED, type HullSource } from './shadowHull';

/**
 * Procedural car bodies. Each car is lofted from cross sections along its
 * length: the section outline carries a notch that opens into a wheel arch
 * near the axles, a shoulder crease and a crowned top. The glasshouse is a
 * second loft with tinted glass, a painted roof and pillars.
 */

interface BodyStyle {
  /** z of the front/rear extremes relative to the wheelbase midpoint */
  front: number;
  rear: number;
  halfWidth: number;
  bottom: number;
  shoulder: number;
  /** top surface heights: nose, cowl (windscreen base), deck (trunk), tail */
  noseTop: number;
  cowlTop: number;
  deckTop: number;
  tailTop: number;
  roof: number;
  /** z positions of the glasshouse */
  windshieldBase: number;
  roofFront: number;
  roofRear: number;
  rearGlassBase: number;
  /** roof width relative to body width */
  tumblehome: number;
  /** 0 = sharp boxy edges, 1 = soft rounded */
  softness: number;
  /** plan-view corner rounding at the ends (m) */
  cornerRound: number;
  archGap: number;
  flare: number;
  wing: 'none' | 'ducktail' | 'high';
  headlights: 'rect' | 'popup' | 'slim';
  twoTone: boolean;
}

const BASE_STYLES = {
  hayate: {
    front: 2.0, rear: -2.15, halfWidth: 0.83, bottom: 0.2, shoulder: 0.78,
    noseTop: 0.78, cowlTop: 0.95, deckTop: 1.0, tailTop: 0.98, roof: 1.33,
    windshieldBase: 0.62, roofFront: -0.05, roofRear: -1.1, rearGlassBase: -1.9,
    tumblehome: 0.82, softness: 0.25, cornerRound: 0.32, archGap: 0.05, flare: 0.02,
    wing: 'ducktail', headlights: 'rect', twoTone: true,
  },
  raijin: {
    front: 2.15, rear: -2.28, halfWidth: 0.9, bottom: 0.18, shoulder: 0.84,
    noseTop: 0.8, cowlTop: 0.98, deckTop: 1.06, tailTop: 1.04, roof: 1.42,
    windshieldBase: 0.72, roofFront: -0.02, roofRear: -0.95, rearGlassBase: -1.52,
    tumblehome: 0.8, softness: 0.45, cornerRound: 0.4, archGap: 0.04, flare: 0.07,
    wing: 'high', headlights: 'slim', twoTone: false,
  },
  shiden: {
    front: 2.12, rear: -2.17, halfWidth: 0.88, bottom: 0.17, shoulder: 0.7,
    noseTop: 0.62, cowlTop: 0.88, deckTop: 0.92, tailTop: 0.9, roof: 1.2,
    windshieldBase: 0.58, roofFront: -0.18, roofRear: -0.82, rearGlassBase: -1.6,
    tumblehome: 0.76, softness: 0.9, cornerRound: 0.55, archGap: 0.04, flare: 0.05,
    wing: 'ducktail', headlights: 'popup', twoTone: false,
  },
} satisfies Record<'hayate' | 'raijin' | 'shiden', BodyStyle>;

/** Fallback bodies for the newer cars until their GLB models are in place. */
const STYLES: Record<RoadCarId, BodyStyle> = {
  ...BASE_STYLES,
  supra: { ...BASE_STYLES.shiden, front: 2.15, rear: -2.35, halfWidth: 0.9, headlights: 'slim' },
  r34: { ...BASE_STYLES.raijin },
  s15: { ...BASE_STYLES.shiden, headlights: 'slim' },
  // flat stainless panels: sharp edges, one roof peak, the sail running down to the tail over the bed
  cybertruck: {
    front: 2.84, rear: -2.84, halfWidth: 1.0, bottom: 0.42, shoulder: 1.15,
    noseTop: 1.12, cowlTop: 1.3, deckTop: 1.36, tailTop: 1.32, roof: 1.79,
    windshieldBase: 1.25, roofFront: 0.15, roofRear: -0.2, rearGlassBase: -1.1,
    tumblehome: 0.86, softness: 0, cornerRound: 0.08, archGap: 0.09, flare: 0.03,
    wing: 'none', headlights: 'slim', twoTone: false,
  },
  // a low, wide mid-engined-looking hypercar
  u9: {
    front: 2.42, rear: -2.5, halfWidth: 1.0, bottom: 0.14, shoulder: 0.68,
    noseTop: 0.55, cowlTop: 0.84, deckTop: 0.9, tailTop: 0.88, roof: 1.33,
    windshieldBase: 0.95, roofFront: 0.05, roofRear: -0.75, rearGlassBase: -1.75,
    tumblehome: 0.72, softness: 0.7, cornerRound: 0.45, archGap: 0.04, flare: 0.06,
    wing: 'high', headlights: 'slim', twoTone: false,
  },
  // a low coupé-saloon: a long roof running into a short deck
  su7: {
    front: 2.48, rear: -2.52, halfWidth: 0.98, bottom: 0.16, shoulder: 0.72,
    noseTop: 0.66, cowlTop: 0.97, deckTop: 1.03, tailTop: 0.98, roof: 1.44,
    windshieldBase: 1.2, roofFront: 0.2, roofRear: -0.9, rearGlassBase: -2.0,
    tumblehome: 0.7, softness: 0.85, cornerRound: 0.5, archGap: 0.04, flare: 0.04,
    wing: 'ducktail', headlights: 'slim', twoTone: false,
  },
};

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export interface CarMaterials {
  paint: THREE.MeshPhysicalMaterial;
  accent: THREE.MeshPhysicalMaterial;
  glass: THREE.MeshPhysicalMaterial;
  trim: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  headlight: THREE.MeshStandardMaterial;
  taillight: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  brake: THREE.MeshStandardMaterial;
}

/** how much of the cabin a car's glass hides, head-on, unless its spec says otherwise (`CarSpec.glassOpacity`) */
export const GLASS_OPACITY = 0.34;

/** what a paint's finish sets on the paint material (all values non-zero: a number enters a shader's key as zero or not) */
interface Recipe {
  metalness: number;
  roughness: number;
  /** the clear coat's weight and roughness (three.js floors the roughness at 0.0525) */
  clearcoat: number;
  clearcoatRoughness: number;
  /** the colour coat's own reflection, under the clear (F0 = ((ior − 1) / (ior + 1))² × intensity × `specularColor`) */
  ior: number;
  specularIntensity: number;
}

/** a clear coat that is not there: 0 would build the paint's shaders again (another key) at a change of swatch */
export const NO_COAT = 1e-3;

/**
 * The finishes (`Finish`, kinds.ts; which a swatch has: `paintFinishOf`). They are data, never a shader: every
 * paint, wrap and bare metal is one paint shader with these as the material's numbers (counted: no shader built when
 * a vehicle of another finish comes in). What tells them apart:
 *  - solid: the colour is a pigment that scatters (metalness ~0); the colour coat's own gloss is weak and broad
 *    (pigment in resin, under a clear of nearly the same index); the clear coat is the mirror.
 *  - metallic: most of the colour comes back from the flakes, as a metal's does (metalness 0.75: the colour is the
 *    reflection's), spread by their tilt (roughness 0.4): bright where the light or sky stands in the mirror
 *    direction, dark side on, where the clear coat takes over; light colours spread wider (`LIGHT_FLAKES`).
 *  - pearl: a pigment with mica platelets whose reflection has a colour of its own (`specularColor` = the sheen,
 *    a strong F0 through `ior` 2.2: F0 ≈ 0.14 × sheen) over the pigment's scatter.
 *  - satin and matte: no clear coat (a weight of `NO_COAT`), so neither the coat's lamp streaks nor the sun's or
 *    headlights' coat highlight (`coatGlint.ts`), only the colour coat's own broad sheen.
 * A clear coat's mirror image is the same over all three coated finishes (`carSurface.ts`).
 */
export const FINISH: Record<Finish, Recipe> = {
  // (what lies under a coat has no surface of its own to the air, only the coat has: hardly any white shine from the layer itself)
  solid: { metalness: 0.02, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.5, specularIntensity: 0.12 },
  metallic: { metalness: 0.75, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.5, specularIntensity: 0.12 },
  pearl: { metalness: 0.1, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.03, ior: 2.2, specularIntensity: 1 },
  // (satin, 12-17: roughness 0.45 and specular 1 until then. A satin film's surface is rough and a share of what it
  // reflects is scattered into the film, where a black pigment takes it: satin black sends back 4–5 % in all, not
  // the 5.7 % of F0 0.04 over 1.7 % of black. A flat flank that has the low sun in its mirror direction still shows
  // the sun's warm sheen over the whole panel, as a real one does: 10 % less of it than at 0.45 / 1)
  satin: { metalness: 0.02, roughness: 0.55, clearcoat: NO_COAT, clearcoatRoughness: 0.4, ior: 1.5, specularIntensity: 0.7 },
  matte: { metalness: 0.02, roughness: 0.8, clearcoat: NO_COAT, clearcoatRoughness: 0.6, ior: 1.5, specularIntensity: 0.7 },
};

/** how much of a finish's colour comes from flakes one can see singly, close by (`paintFlakes.ts`; the material's `userData.flakes`) */
const FLAKES: Partial<Record<Finish, number>> = { metallic: 1, pearl: 0.7 };

/** … and what it says of a steel sheet with the mill's grain in it (`carSurface.ts` `brushed`) */
const BRUSHED = -1;

const WHITE = new THREE.Color(1, 1, 1);

/**
 * A metallic's flakes by how light its colour is (12-17). The flakes give the colour back as a metal does, so the
 * flake lobe's peak goes with the colour's lightness: under the garage's key a light silver at the common 0.4 was a
 * flat white patch over roof, C-pillar and rear quarter (luma ≥ 250 on 4 000–6 000 px of a 1600×900 frame, against
 * ~550 before wave 1). A photograph exposed for the car clips the lamp's own small image in the clear coat, never
 * the flakes' broad lobe; light silvers are made with fine flakes, spread wider. So the lobe widens from `from` to
 * `to` (linear luminance of the colour) towards `roughness`: dark and mid colours keep the recipe's.
 */
export const LIGHT_FLAKES = { from: 0.05, to: 0.3, roughness: 0.55 };

function flakeRoughness(base: number, color: THREE.Color) {
  const l = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  return base + (LIGHT_FLAKES.roughness - base) * THREE.MathUtils.smoothstep(l, LIGHT_FLAKES.from, LIGHT_FLAKES.to);
}

/**
 * A swatch is the colour a panel has in a photograph: by daylight, with the sky's white in its clear coat. What the coat shows is
 * drawn here by itself, so the layer under it is purer than that: its strongest channel stays, the others fall behind it (the
 * ratio to the power of 1.4), and a pure colour gives a little less in all (a third less was too much: beside its road a blue car in a photograph by night is brighter). With the swatch itself as the layer a blue car by night was a
 * pale one, as if of plastic. A silver, a grey and a black have nothing to purify and stay. For finishes of flakes only: a solid's
 * pigment is what one sees.
 */
const PURER = 1.4;
/** … the middle channel less, where it stands clear of the lowest: it is the hue (a blue without its green went to violet: Bayside Blue is a sea's colour by day) */
const HUE = 0.28;
export function deep(color: THREE.Color) {
  const { r, g, b } = color, top = Math.max(r, g, b, 1e-4), low = Math.min(r, g, b), mid = r + g + b - top - low;
  const k = top * (1 - 0.12 * (1 - low / top)), hue = HUE * THREE.MathUtils.smoothstep((mid - low) / Math.max(mid, 1e-4), 0, 0.5);
  const purer = (x: number) => (x / top) ** (x === mid ? PURER - hue : PURER) * k;
  return color.setRGB(purer(r), purer(g), purer(b));
}

/**
 * A solid's swatch is what a photograph shows too: the pigment and the sky's sheen on it. The pigment by itself gives back less, a pure colour
 * the least (a red car's layer under its coat sends back a third of the red that falls on it, a white one's four fifths). With the swatch
 * itself as the pigment a red bonnet in the sun was the brightest thing before the driver, went to salmon in the grade and hid what its coat mirrors.
 */
export function pigment(color: THREE.Color) {
  const { r, g, b } = color, top = Math.max(r, g, b, 1e-4), low = Math.min(r, g, b), mid = r + g + b - top - low;
  return color.multiplyScalar(0.92 - (1 - low / top) * (0.36 - 0.2 * (mid / top)));
}
const LAYERED: ReadonlySet<Finish> = new Set<Finish>(['metallic', 'pearl']);

function applyRecipe(mat: THREE.MeshPhysicalMaterial, r: Recipe, sheen: THREE.Color | string = WHITE, flakes = 0) {
  mat.userData.flakes = flakes;
  mat.metalness = r.metalness;
  mat.roughness = r.roughness;
  mat.clearcoat = r.clearcoat;
  mat.clearcoatRoughness = r.clearcoatRoughness;
  mat.ior = r.ior;
  mat.specularIntensity = r.specularIntensity;
  mat.specularColor.set(sheen);
}

/**
 * Colour the body and give it its finish (`paintFinishOf`: the swatch's own, else the vehicle kind's), or for a
 * bare-metal body's own swatch (`CarSpec.bareMetal`) the metal itself: fully metallic, without a coat unless the
 * spec gives one.
 */
export function paintFinish(mat: THREE.MeshPhysicalMaterial, spec: CarSpec, color: string) {
  mat.color.set(color);
  const bare = spec.bareMetal?.colors.includes(color.toLowerCase()) ? spec.bareMetal : null;
  if (bare) {
    applyRecipe(mat, { metalness: 1, roughness: bare.roughness, clearcoat: bare.clearcoat || NO_COAT, clearcoatRoughness: 0.03, ior: 1.5, specularIntensity: 1 }, WHITE, bare.clearcoat ? 0 : BRUSHED);
    return;
  }
  const f = paintFinishOf(spec, color);
  // (a livery's swatch can be the colour of its stripes, not of the body: `PaintFinish.base`)
  if (f.base) mat.color.set(f.base);
  if (LAYERED.has(f.finish)) deep(mat.color);
  else if (f.finish === 'solid') pigment(mat.color);
  applyRecipe(mat, FINISH[f.finish], f.pearl, FLAKES[f.finish]);
  if (f.finish === 'metallic') mat.roughness = flakeRoughness(mat.roughness, mat.color);
}

/** a part a vehicle's paint schemes recolour: its materials in one rig, and how the model had them */
interface SchemePart {
  mats: THREE.MeshStandardMaterial[];
  color: THREE.Color;
  /** a paint material's own numbers and sheen (the two-tone's `accent`), put back when a scheme without a finish for it comes */
  recipe?: Recipe;
  sheen?: THREE.Color;
}
const schemeParts = new WeakMap<THREE.Object3D, Map<string, SchemePart>>();

/** the material names any of the vehicle's swatches recolours besides the body (`PaintFinish.parts`) */
export function schemePartNames(spec: CarSpec): Set<string> {
  const names = new Set<string>();
  for (const c of COLORS[spec.id] ?? []) for (const name of Object.keys(paintFinishOf(spec, c).parts ?? {})) names.add(name);
  return names;
}

/**
 * The model's other parts in the paint scheme of this swatch (`PaintFinish.parts`: a two-tone's lower body, a
 * livery's stripes, the wheels): the named ones in the scheme's colour (and finish), the others back as the model
 * has them. Colours and the finish's numbers only (every recipe value non-zero): no shader is built for it.
 */
export function paintParts(root: THREE.Object3D, spec: CarSpec, color: string) {
  let parts = schemeParts.get(root);
  if (!parts) {
    parts = new Map();
    const names = schemePartNames(spec);
    if (names.size) {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
          if (!names.has(mat.name) || !mat.color) continue;
          let p = parts!.get(mat.name);
          if (!p) {
            const phys = mat as THREE.MeshPhysicalMaterial;
            p = { mats: [], color: mat.color.clone() };
            if (phys.isMeshPhysicalMaterial) {
              p.recipe = { metalness: phys.metalness, roughness: phys.roughness, clearcoat: phys.clearcoat, clearcoatRoughness: phys.clearcoatRoughness, ior: phys.ior, specularIntensity: phys.specularIntensity };
              p.sheen = phys.specularColor.clone();
            }
            parts!.set(mat.name, p);
          }
          if (!p.mats.includes(mat)) p.mats.push(mat);
        }
      });
    }
    schemeParts.set(root, parts);
  }
  if (!parts.size) return;
  const want = paintFinishOf(spec, color).parts ?? {};
  for (const [name, p] of parts) {
    const w = want[name];
    const finish = typeof w === 'object' ? w.finish : undefined;
    for (const mat of p.mats) {
      if (w) mat.color.set(typeof w === 'string' ? w : w.color);
      else mat.color.copy(p.color);
      if (finish && LAYERED.has(finish)) deep(mat.color);
      else if (finish === 'solid') pigment(mat.color);
      const phys = mat as THREE.MeshPhysicalMaterial;
      if (!phys.isMeshPhysicalMaterial || !p.recipe) continue;
      if (finish) applyRecipe(phys, FINISH[finish], WHITE, FLAKES[finish]);
      else applyRecipe(phys, p.recipe, p.sheen);
      if (finish === 'metallic') phys.roughness = flakeRoughness(phys.roughness, phys.color);
    }
  }
}

export function createCarMaterials(spec: CarSpec, bodyColor = spec.colors.body): CarMaterials {
  const mats: CarMaterials = {
    // paint, the two-tone's second colour and the glass mirror the car's surroundings (render/carSurface.ts)
    paint: paintMaterial({ color: bodyColor }),
    // (the two-tone's lower colour: a solid, `paintFinish` below)
    accent: paintMaterial({ color: spec.colors.accent }),
    glass: glassMaterial({
      color: '#0b1016',
      metalness: 0.1,
      roughness: 0.04,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      // (head-on the cabin shows through as in a photograph of the car; towards a flat angle the pane mirrors more
      // and lets less through, `glassMaterial`)
      opacity: spec.glassOpacity ?? GLASS_OPACITY,
    }),
    trim: new THREE.MeshStandardMaterial({ color: '#0d0e10', metalness: 0.2, roughness: 0.6 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#d8dade', metalness: 1, roughness: 0.12 }),
    headlight: headLens(),
    // (three cars' lenses are wired lamp by lamp: `rearOptics.ts` makes their material of this one)
    taillight: WIRED.has(spec.id) ? new THREE.MeshStandardMaterial({ color: '#4a0505', emissive: '#ff1a10', emissiveIntensity: 1.2, roughness: 0.07 }) : tailLens(DIODES.has(spec.id), !!spec.train),
    tire: new THREE.MeshStandardMaterial({ color: '#151515', roughness: 0.92, metalness: 0 }),
    rim: new THREE.MeshStandardMaterial({ color: '#b9bcc2', metalness: 0.95, roughness: 0.22 }),
    brake: new THREE.MeshStandardMaterial({ color: '#c41d14', roughness: 0.4, metalness: 0.3 }),
  };
  paintFinish(mats.paint, spec, bodyColor);
  applyRecipe(mats.accent as THREE.MeshPhysicalMaterial, FINISH.solid);
  // material names are the contract for GLB models (see docs/ASSETS.md)
  for (const [k, m] of Object.entries(mats)) m.name = k;
  return mats;
}

const WIRED = new Set(['raijin', 'su7', 'cybertruck']);
/** … and of the others these have diodes behind their lenses, not bulbs (a train's are drawn in rows) */
const DIODES = new Set(['u9', 'ninjah2']);
const WHEEL_NAMES = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];
const LIVE_MATERIALS = new Set(['paint', 'accent', 'glass', 'headlight', 'taillight']);

/**
 * The clear cover over a vehicle's lamps (material `lamp_cover`): the panes' shader with next to no tint of its
 * own, so that the bowls stand behind it as they are and the surroundings mirror in it. (`GlassMaterial` adds the lit
 * colour whole: it must be near black, or the cover turns milky in the sun.)
 */
const lampCover = () => Object.assign(
  glassMaterial({ color: '#020203', metalness: 0, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, opacity: 0.05 }),
  { name: 'lamp_cover' },
);

/**
 * A single visible refractive (transmission) material makes three.js draw every opaque object a second
 * time each frame into a refraction buffer, which doubled the cost of the whole scene. Small lenses
 * left over from imported models (e.g. turn signals) read the same as plain see-through plastic.
 */
function withoutTransmission(mat: THREE.Material) {
  const p = mat as THREE.MeshPhysicalMaterial;
  if (p.isMeshPhysicalMaterial && p.transmission > 0) {
    p.opacity = Math.min(p.opacity, 1 - 0.45 * p.transmission);
    p.transmission = 0;
    p.transparent = true;
  }
  return mat;
}

/**
 * Our models' tyres are painted as new rubber is, 1.4 % of the light: by night the four wheels were holes. One that has been driven on is
 * a little lighter and greyer. (3 %, as it was until 12-26, is a truck's off a gravel road: in a low sun every car stood on brown suede.
 * Tyres of cars on tarmac in photographs, sun on their flank: a fifth to a third of the road's light.)
 */
const DRIVEN = { car: [1.3, 1.29, 1.27], bike: [1.25, 1.24, 1.22] } as const;
/** … its black parts and the rider's leathers have seen the road (`wornBlack`), */
const WORN_PARTS = new Set(['trim', 'rider_suit']);
/** … and the leathers shine as finished cowhide does: broad lights along the shoulders and folds, where the model's were cloth */
const LEATHER = 0.78;
/**
 * the sky what is not painted has over it: in the town what the houses leave (one node for all, or every car had shaders of its own). An
 * upright face looks at the horizon, the brightest and warmest of a dawn's sky and the first the houses hide: it gets the less of it, the closer they stand
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const betweenHouses = ((open: any) => open.mul(blend(1, open.mul(open), max(normalWorld.y, 0).oneMinus())))(citySky());
/** the parts of a car that carry their shade in the model's colours, cabin and driver among them */
const ownSheen = (mat: THREE.Material) => ((mat.name === 'trim' || mat.name === 'driver') && (mat as THREE.MeshStandardMaterial).vertexColors ? trimMaterial(mat as THREE.MeshStandardMaterial) : mat);
function inUse(mat: THREE.Material, spec: CarSpec) {
  const m = mat as THREE.MeshStandardMaterial & { colorNode?: unknown; aoNode?: unknown }, { color } = m, k = spec.bike ? DRIVEN.bike : DRIVEN.car;
  if (mat.name === 'tire' && color) color.setRGB(color.r * k[0], color.g * k[1], color.b * k[2]);
  if (mat.name === 'rider_suit') m.roughness *= LEATHER;
  if (WORN_PARTS.has(mat.name) && probing()) m.colorNode = wornBlack;
  // (without a picture of the surroundings tyres, rims and trim had the whole sky of the dawn round them, in a street too: brown rubber)
  if (!probing() && !mat.transparent) m.aoNode = betweenHouses;
  return mat;
}

/**
 * Build a rig from a GLB template. Contract: metres, +Z forward, ground at y = 0,
 * a node "body", wheel pivots "wheel_fl|fr|rl|rr" (each with a child "spin_*"),
 * optional empties "anchor_headlight_*", "anchor_taillight_*",
 * and materials named after the CarMaterials keys (paint, glass, headlight, ...).
 */
export function rigFromTemplate(template: THREE.Object3D, spec: CarSpec, opts: { bodyColor?: string } = {}): CarRig {
  const root = template.clone(true) as THREE.Group;
  useVehicleTemplate(template, root);
  root.name = `car-${spec.id}`;
  const fresh = adoptMaterials(root, spec, opts.bodyColor);
  const body = (root.getObjectByName('body') as THREE.Group) ?? root;
  const wheels = WHEEL_NAMES.map((n) => {
    const pivot = root.getObjectByName(n) as THREE.Group;
    const spin = (pivot?.getObjectByName(n.replace('wheel', 'spin')) as THREE.Group) ?? pivot;
    return { pivot, spin };
  });
  const anchors = modelAnchors(root, fresh, spec);
  // (the seat is empty until `CarVisual` puts somebody into it: a car in the garage has nobody at the wheel)
  const driver = root.getObjectByName('driver');
  if (driver) driver.visible = false;
  const target = root.getObjectByName('headlight_target') ?? new THREE.Object3D();
  if (!target.parent) {
    target.position.set(0, 0.3, 30);
    root.add(target);
  }
  return { root, body, wheels, materials: fresh, headlightTargets: [target], anchors, fromModel: true, popUps: modelPopUps(root), driver, hullSources: [{ template, clone: root, moved: CAR_MOVED }] };
}

/** Lamps from the model, exhaust bores from the fitted meshes in tailpipes.ts. */
export function modelAnchors(root: THREE.Object3D, mats: CarMaterials, spec: CarSpec): CarRig['anchors'] {
  const anchors = { outlets: tailpipes(spec.id), headlights: [] as THREE.Vector3[], taillights: [] as THREE.Vector3[] };
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o.name.startsWith('anchor_headlight')) anchors.headlights.push(o.position.clone());
    if (o.name.startsWith('anchor_taillight')) anchors.taillights.push(o.position.clone());
  });
  deriveAnchors(root, mats, anchors);
  return anchors;
}

/**
 * Give a cloned GLB scene the game's materials: those named after the CarMaterials keys become the shared, tweakable
 * ones (paint colour, glass, the lamps' glow; on our own models only these live ones), every other one is cloned
 * (and loses any transmission).
 */
export function adoptMaterials(root: THREE.Object3D, spec: CarSpec, bodyColor?: string): CarMaterials {
  const fresh = createCarMaterials(spec, bodyColor);
  const byName = fresh as unknown as Record<string, THREE.Material>;
  const cloned = new Map<THREE.Material, THREE.Material>();
  // our own models (tools/blender/cars) are painted as the real car: only the materials the game changes at run time
  // (paint colour, the accent, glass, the lamps' glow) are swapped; trim, chrome, tyres, rims and calipers stay theirs
  const live = (name: string) => (spec.model?.own ? LIVE_MATERIALS.has(name) : true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const swap = (mat: THREE.Material) => {
      if (byName[mat.name] && live(mat.name)) {
        // keep the GLB textures but take over the shared, tweakable material
        const target = byName[mat.name] as THREE.MeshStandardMaterial;
        const src = mat as THREE.MeshStandardMaterial;
        if (src.map && !target.map) {
          target.map = src.map;
          // The panel clear coat ends at a joint. Otherwise even the dark recess
          // carries the full sky reflection and disappears on a sunlit boot lid.
          // Mirror the painted coverage, including its subpixel mip levels.
          if ((mat.name === 'paint' || mat.name === 'accent') && src.map.name === 'panel_seams') {
            fresh[mat.name].clearcoatMap = src.map;
          }
          // lamp lenses glow through their own texture (the bright parts of the lens light up)
          if (mat.name === 'taillight' || mat.name === 'headlight') {
            target.emissiveMap = src.emissiveMap ?? (mat.name === 'taillight' ? ownGlow(src.map) : src.map);
            target.color.set('#ffffff');
          }
        }
        return target;
      }
      if (!cloned.has(mat)) cloned.set(mat, mat.name === 'lamp_cover' ? lampCover() : inUse(ownSheen(withoutTransmission(mat.clone())), spec));
      return cloned.get(mat)!;
    };
    m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material);
  });
  return fresh;
}

/** Hinged pop-up lamp nodes of a model (`popup_l` / `popup_r`, modelled raised), if any. */
function modelPopUps(root: THREE.Object3D): CarRig['popUps'] {
  const hinges = ['popup_l', 'popup_r'].map((n) => root.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
  if (!hinges.length) return undefined;
  const lenses: THREE.MeshStandardMaterial[] = [];
  for (const h of hinges)
    h.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.name === 'popup_lens' && !lenses.includes(m)) lenses.push(m);
    });
  // one lens material per rig (both sides share it after the optimiser's de-duplication), which burns as the other headlamps do
  let lens: THREE.MeshStandardMaterial | null = null;
  if (lenses.length) {
    const from = lenses[0];
    lens = headLens();
    lens.name = from.name;
    lens.color.copy(from.color);
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const) lens[k] = from[k];
    lens.roughness = from.roughness;
    lens.metalness = from.metalness;
    lens.emissiveMap = from.map;
    for (const h of hinges) h.traverse((o) => (lenses.includes((o as THREE.Mesh).material as THREE.MeshStandardMaterial) ? ((o as THREE.Mesh).material = lens!) : null));
  }
  return { hinges, lens, closed: (hinges[0].userData.popupClosed as number | undefined) ?? 1.2 };
}

/**
 * The model optimiser prunes empty nodes, so imported GLBs arrive without their anchor empties:
 * rebuild the lamps from the luminous surfaces on each side.
 */
function deriveAnchors(root: THREE.Object3D, mats: CarMaterials, anchors: CarRig['anchors']) {
  const uses = (m: THREE.Mesh, mat: THREE.Material) => (Array.isArray(m.material) ? m.material.includes(mat) : m.material === mat);
  /**
   * Where a lamp material's surface is on each side of the vehicle: the middle of its area, left then right. (Not
   * of its box: the lamps sit at the corners, and the quarter points of a box across the nose lie in the grille:
   * every car's beams started 20–27 cm inside its lamps, owner 11-12.) Lamps less than 0.3 m apart are one lamp
   * in the middle (a motorcycle's).
   */
  const sides = (mat: THREE.Material): THREE.Vector3[] => {
    // (x, y, z weighted by area; w = the area)
    const sum = [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !uses(m, mat) || !m.geometry.attributes.position) return;
      const pos = m.geometry.attributes.position, index = m.geometry.index;
      const all = { start: 0, count: index ? index.count : pos.count };
      const list = m.material;
      const parts = Array.isArray(list) ? m.geometry.groups.filter((g) => list[g.materialIndex ?? 0] === mat) : [all];
      for (const part of parts) {
        const end = Math.min(part.start + part.count, all.count);
        for (let i = part.start; i + 2 < end; i += 3) {
          a.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(m.matrixWorld);
          b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1).applyMatrix4(m.matrixWorld);
          c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2).applyMatrix4(m.matrixWorld);
          const area = n.subVectors(b, a).cross(c.sub(a)).length() / 2;
          // (c is c − a now)
          const x = a.x + (b.x - a.x + c.x) / 3, y = a.y + (b.y - a.y + c.y) / 3, z = a.z + (b.z - a.z + c.z) / 3;
          const side = sum[x >= 0 ? 0 : 1];
          side.x += x * area;
          side.y += y * area;
          side.z += z * area;
          side.w += area;
        }
      }
    });
    const out = sum.filter((v) => v.w > 0).map((v) => new THREE.Vector3(v.x / v.w, v.y / v.w, v.z / v.w));
    if (out.length === 2 && Math.abs(out[0].x - out[1].x) < 0.3) return [out[0].add(out[1]).multiplyScalar(0.5).setX(0)];
    return out;
  };
  if (!anchors.headlights.length) {
    // pop-up lamps (modelled raised) are the headlamps: the beams start at each pod's lens (a 'headlight' material
    // elsewhere is then a parking lamp that only glows)
    for (const name of ['popup_l', 'popup_r']) {
      const hinge = root.getObjectByName(name);
      if (!hinge) continue;
      const b = new THREE.Box3();
      hinge.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && ([] as THREE.Material[]).concat(m.material).some((x) => x.name === 'popup_lens')) b.expandByObject(m);
      });
      if (!b.isEmpty()) anchors.headlights.push(b.getCenter(new THREE.Vector3()).setZ(b.max.z));
    }
  }
  if (!anchors.headlights.length) anchors.headlights.push(...sides(mats.headlight));
  if (!anchors.taillights.length) anchors.taillights.push(...sides(mats.taillight));
}

/** Optional GLB car models (public/models/cars/<id>.glb); procedural cars are the fallback. */
const templates = new VehicleTemplates();
export function registerCarTemplate(id: string, scene: THREE.Object3D) {
  templates.set(id, scene);
}
export function carTemplate(id: string) {
  return templates.get(id) ?? null;
}

interface LoftOptions {
  stations: number[];
  /** returns the half-section outline (from bottom center, outwards and up, to top center) */
  section: (z: number) => [number, number][];
  /** material index for the face between point k and k+1 of the half section at z */
  materialOf: (z: number, k: number) => number;
  capStart?: boolean;
  capEnd?: boolean;
  materials: number;
}

/** Builds a mirrored lofted surface with per-face material groups. */
function loft(opts: LoftOptions): THREE.BufferGeometry {
  const rings: number[][] = [];
  const positions: number[] = [];
  let ringSize = 0;
  for (const z of opts.stations) {
    const half = opts.section(z);
    // full ring: right side (x<0 is right because +x is left) then mirrored
    const ring: [number, number][] = [];
    for (const [x, y] of half) ring.push([-x, y]);
    for (let k = half.length - 2; k >= 1; k--) ring.push([half[k][0], half[k][1]]);
    ringSize = ring.length;
    const idx: number[] = [];
    for (const [x, y] of ring) {
      idx.push(positions.length / 3);
      positions.push(x, y, z);
    }
    rings.push(idx);
  }
  const halfLen = opts.section(opts.stations[0]).length;
  const groups: number[][] = Array.from({ length: opts.materials }, () => []);
  const ringToHalf = (k: number) => (k < halfLen ? k : ringSize - k);
  for (let s = 0; s < rings.length - 1; s++) {
    const zMid = (opts.stations[s] + opts.stations[s + 1]) / 2;
    for (let k = 0; k < ringSize; k++) {
      const k2 = (k + 1) % ringSize;
      const a = rings[s][k], b = rings[s][k2], c = rings[s + 1][k], d = rings[s + 1][k2];
      // half-section edge index for material lookup
      const hk = k < halfLen - 1 ? k : ringToHalf(k2);
      const m = opts.materialOf(zMid, Math.min(hk, halfLen - 2));
      groups[m].push(a, c, b, b, c, d);
    }
  }
  // end caps (nose / tail panel) take the body colour of the upper side
  const capMat = opts.materialOf(opts.stations[0], halfLen - 3);
  const cap = (ring: number[], flip: boolean, z: number) => {
    // fan from the ring centroid
    let cx = 0, cy = 0;
    for (const i of ring) {
      cx += positions[i * 3];
      cy += positions[i * 3 + 1];
    }
    const center = positions.length / 3;
    positions.push(cx / ring.length, cy / ring.length, z);
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length];
      if (flip) groups[capMat].push(center, b, a);
      else groups[capMat].push(center, a, b);
    }
  };
  if (opts.capStart) cap(rings[0], false, opts.stations[0]);
  if (opts.capEnd) cap(rings[rings.length - 1], true, opts.stations[opts.stations.length - 1]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const index: number[] = [];
  groups.forEach((g, m) => {
    geo.addGroup(index.length, g.length, m);
    index.push(...g);
  });
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

function range(a: number, b: number, n: number, extra: number[] = []) {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(mix(a, b, i / n));
  return [...new Set([...out, ...extra])].sort((x, y) => x - y);
}

export interface CarRig {
  root: THREE.Group;
  body: THREE.Group;
  /** steer pivot + spin node for each wheel (FL, FR, RL, RR) */
  wheels: { pivot: THREE.Group; spin: THREE.Group }[];
  materials: CarMaterials;
  headlightTargets: THREE.Object3D[];
  /** world-space-ish anchor points (body local) for effects */
  anchors: { outlets: readonly Outlet[]; headlights: THREE.Vector3[]; taillights: THREE.Vector3[] };
  /** a GLB model (vs the procedural fallback body) */
  fromModel?: boolean;
  /** pop-up lamps of the model itself, modelled raised: hinges, their lens and the folding angle (rad) */
  popUps?: { hinges: THREE.Object3D[]; lens: THREE.MeshStandardMaterial | null; closed: number };
  /** who sits at the wheel (a car's model has him, `tools/blender/cars/driver.py`); hidden unless the visual is driven */
  driver?: THREE.Object3D;
  /** a train: its cars follow the leading bogie (render/TrainModel.ts) */
  train?: TrainRig;
  /** where the headlights hang (a train's leading car; anchors.headlights are then in its frame), else root */
  lampParent?: THREE.Object3D;
  /** a creature: its legs run with the distance covered (render/RoachModel.ts) */
  creature?: CreatureRig;
  /** a motorcycle: it leans with the lateral acceleration (render/BikeModel.ts) */
  bike?: BikeRig;
  /** a tank: turret and gun laid by the player, tracks running with the motion (render/TankModel.ts) */
  tank?: TankRig;
  /** a fighter: nose wheel, engines, gear retraction (render/JetModel.ts) */
  jet?: JetRig;
  /** the loaded models this rig is a clone of, whose shadows `CarVisual` gives to merged hulls (render/shadowHull.ts) */
  hullSources?: HullSource[];
}

const DRIVER_LEFT = new Set(['su7', 'u9', 'cybertruck']);
export function buildCar(spec: CarSpec, opts: { bodyColor?: string; procedural?: boolean } = {}): CarRig {
  const rig = buildVehicle(spec, opts);
  // (what its paint and glass mirror of the road lies under this root)
  onCarsGround(rig.root);
  if (probing() && !spec.bike && !spec.train) hangWipers(rig.root, DRIVER_LEFT.has(spec.id));
  // the scheme's other parts: a two-tone's lower body, a livery's stripes and wheels
  if (!spec.train && !spec.creature) paintParts(rig.root, spec, opts.bodyColor ?? spec.colors.body);
  return rig;
}

function buildVehicle(spec: CarSpec, opts: { bodyColor?: string; procedural?: boolean }): CarRig {
  if (spec.train) return buildTrain(spec, opts);
  if (spec.creature) return buildRoach(spec, opts);
  if (spec.bike) return buildBike(spec, opts);
  if (spec.tank) return buildTank(spec, opts);
  if (spec.jet) return buildJet(spec, opts);
  const tpl = opts.procedural ? null : carTemplate(spec.id);
  if (tpl) return rigFromTemplate(tpl, spec, opts);
  return buildProceduralCar(spec, opts);
}

export function buildProceduralCar(spec: CarSpec, opts: { bodyColor?: string } = {}): CarRig {
  const st = STYLES[spec.id as RoadCarId];
  const mats = createCarMaterials(spec, opts.bodyColor);
  const root = new THREE.Group();
  root.name = `car-${spec.id}`;
  const body = new THREE.Group();
  body.name = 'body';
  root.add(body);

  const W = st.halfWidth;
  const r = spec.wheelRadius;
  const axleF = spec.wheelbase / 2, axleR = -spec.wheelbase / 2;
  const archR = r + st.archGap + 0.02;
  const tireW = 0.21;

  // --- lower body
  const topAt = (z: number) => {
    if (z > st.windshieldBase) {
      const t = (z - st.windshieldBase) / (st.front - st.windshieldBase);
      return mix(st.cowlTop, st.noseTop, Math.pow(t, 1.15));
    }
    if (z < st.rearGlassBase) {
      const t = (st.rearGlassBase - z) / (st.rearGlassBase - st.rear);
      return mix(st.deckTop, st.tailTop, t);
    }
    // under the glasshouse: belt line rising slightly to the rear
    const t = (st.windshieldBase - z) / (st.windshieldBase - st.rearGlassBase);
    return mix(st.cowlTop, st.deckTop, t);
  };
  const planWidth = (z: number) => {
    // round the corners in plan view
    const dF = st.front - z, dR = z - st.rear;
    const d = Math.min(dF, dR);
    const c = st.cornerRound;
    let w = W;
    if (d < c) w -= c - Math.sqrt(Math.max(0, c * c - (c - d) * (c - d)));
    // fender flares over the wheels
    const fl = Math.max(smooth(0.75, 0.2, Math.abs(z - axleF)), smooth(0.75, 0.2, Math.abs(z - axleR)));
    return w + fl * st.flare;
  };
  const archHeight = (z: number) => {
    let h = st.bottom;
    for (const az of [axleF, axleR]) {
      const dz = Math.abs(z - az);
      if (dz < archR) h = Math.max(h, r + Math.sqrt(archR * archR - dz * dz));
    }
    return h;
  };
  const endDrop = (z: number) => {
    // ends of the body taper down/up a little (bumpers)
    const f = smooth(st.front - 0.35, st.front, z), b = smooth(st.rear + 0.3, st.rear, z);
    return { top: f * 0.06 + b * 0.04, bottom: f * 0.08 + b * 0.1 };
  };

  const lowerSection = (z: number): [number, number][] => {
    const w = planWidth(z);
    const top = topAt(z) - endDrop(z).top;
    const bot = st.bottom + endDrop(z).bottom;
    const arch = Math.max(archHeight(z), bot);
    const inner = Math.min(w - tireW - 0.07, w * 0.7);
    const sh = Math.min(st.shoulder, top - 0.06);
    const soft = st.softness;
    const shoulderIn = mix(0.012, 0.04, soft);
    const topIn = mix(0.03, 0.14, soft);
    return [
      [0, bot],
      [inner, bot],
      [inner, arch],
      [w - 0.06, arch],
      [w - 0.01, arch + 0.07],
      [w, mix(arch + 0.07, sh, 0.5)],
      [w, sh - 0.04],
      [w - shoulderIn, sh],
      [w - topIn * 0.6, mix(sh, top, 0.6)],
      [w - topIn, top - 0.005],
      [w * 0.55, top + 0.012],
      [0, top + 0.018],
    ];
  };
  const lowerStations = range(st.rear, st.front, 64, [axleF - archR, axleF + archR, axleR - archR, axleR + archR]);
  // material ids: 0 paint, 1 accent (two-tone / lower trim), 2 trim
  const lowerGeo = loft({
    stations: lowerStations,
    section: lowerSection,
    materials: 3,
    capStart: true,
    capEnd: true,
    materialOf: (_z, k) => {
      if (k <= 3) return 2; // underside, wheel well & rocker
      if (st.twoTone && k === 4) return 1; // lower body accent colour
      return 0;
    },
  });
  const lower = new THREE.Mesh(lowerGeo, [mats.paint, mats.accent, mats.trim]);
  lower.castShadow = true;
  body.add(lower);

  // --- glasshouse
  const roofAt = (z: number) => {
    if (z >= st.roofFront) {
      const t = (z - st.roofFront) / (st.windshieldBase - st.roofFront);
      return mix(st.roof, topAt(st.windshieldBase), Math.pow(Math.min(1, t), 1.15));
    }
    if (z <= st.roofRear) {
      const t = (st.roofRear - z) / (st.roofRear - st.rearGlassBase);
      return mix(st.roof, topAt(st.rearGlassBase), Math.pow(Math.min(1, t), 0.9));
    }
    return st.roof + 0.015 * Math.sin(((z - st.roofRear) / (st.roofFront - st.roofRear)) * Math.PI);
  };
  const cabinSection = (z: number): [number, number][] => {
    const belt = topAt(z);
    const roof = Math.max(roofAt(z), belt + 0.002);
    const wBelt = planWidth(z) - mix(0.04, 0.16, st.softness);
    const wRoof = W * st.tumblehome;
    const h = roof - belt;
    const edgeIn = mix(0.04, 0.1, st.softness);
    return [
      [0, belt - 0.02],
      [wBelt * 0.9, belt - 0.02],
      [wBelt, belt],
      [mix(wBelt, wRoof, 0.55), belt + h * 0.62],
      [wRoof, roof - 0.03],
      [wRoof - edgeIn, roof],
      [0, roof + 0.012],
    ];
  };
  const cabinStations = range(st.rearGlassBase - 0.01, st.windshieldBase + 0.01, 40, [st.roofFront, st.roofRear]);
  const cabinGeo = loft({
    stations: cabinStations,
    section: cabinSection,
    materials: 2,
    materialOf: (z, k) => {
      const onRoof = z < st.roofFront - 0.02 && z > st.roofRear + 0.02;
      if (k >= 4 && onRoof) return 0;
      if (k === 0 || k === 1) return 0;
      return 1;
    },
  });
  const cabin = new THREE.Mesh(cabinGeo, [mats.paint, mats.glass]);
  cabin.castShadow = true;
  body.add(cabin);

  // pillars along the glass edges
  const pillar = (pts: THREE.Vector3[], radius: number) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, radius, 6, false), mats.paint);
    body.add(m);
  };
  for (const side of [1, -1]) {
    const roofEdge = (z: number) => {
      const s = cabinSection(z);
      return new THREE.Vector3(side * s[4][0], s[4][1], z);
    };
    const beltEdge = (z: number) => {
      const s = cabinSection(z);
      return new THREE.Vector3(side * s[2][0], s[2][1], z);
    };
    // A pillar
    pillar([beltEdge(st.windshieldBase - 0.04), roofEdge(mix(st.windshieldBase, st.roofFront, 0.5)), roofEdge(st.roofFront + 0.02)], 0.042);
    // C pillar (wide) for coupes / sedans
    const cMid = mix(st.roofRear, st.rearGlassBase, 0.5);
    pillar([roofEdge(st.roofRear), roofEdge(cMid), beltEdge(st.rearGlassBase + 0.02)], 0.05);
    // B pillar
    const bz = mix(st.roofFront, st.roofRear, 0.48);
    pillar([beltEdge(bz), roofEdge(bz)], 0.03);
    // window trim along the belt
    pillar([beltEdge(st.windshieldBase - 0.05), beltEdge(mix(st.windshieldBase, st.rearGlassBase, 0.5)), beltEdge(st.rearGlassBase + 0.05)], 0.012);
  }

  // --- lights
  const anchors = { outlets: [] as Outlet[], headlights: [] as THREE.Vector3[], taillights: [] as THREE.Vector3[] };
  const lampY = st.noseTop - 0.14;
  for (const side of [1, -1]) {
    const x = side * (W - 0.3);
    if (st.headlights === 'popup') {
      // pop-up pods (raised at night) + a slim bumper lamp
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.26), mats.paint);
      pod.position.set(x, st.noseTop + 0.03, st.front - 0.42);
      pod.rotation.x = -0.25;
      body.add(pod);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.02), mats.headlight);
      lens.position.set(x, st.noseTop + 0.05, st.front - 0.28);
      lens.rotation.x = -0.25;
      body.add(lens);
      anchors.headlights.push(lens.position.clone());
    } else {
      const h = st.headlights === 'slim' ? 0.075 : 0.13;
      const w = st.headlights === 'slim' ? 0.4 : 0.34;
      // sit just proud of the body surface near the front corner
      const lz = st.front - 0.04 - (W - Math.abs(x)) * 0.05;
      const lens = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), mats.headlight);
      lens.position.set(x, lampY, lz);
      lens.rotation.set(-0.12, side * 0.18, 0);
      body.add(lens);
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, h + 0.03, 0.025), mats.trim);
      bezel.position.copy(lens.position).add(new THREE.Vector3(0, 0, -0.012));
      bezel.rotation.copy(lens.rotation);
      body.add(bezel);
      anchors.headlights.push(lens.position.clone());
    }
    // fog lamps in the bumper
    const fog = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.03), mats.headlight);
    fog.position.set(side * (W - 0.25), st.bottom + 0.16, st.front - 0.03);
    body.add(fog);

    // tail lights
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.5, st.wing === 'ducktail' ? 0.1 : 0.13, 0.05), mats.taillight);
    tl.position.set(side * (W - 0.34), st.tailTop - 0.17, st.rear + 0.04);
    body.add(tl);
    anchors.taillights.push(tl.position.clone());

    // mirrors
    const mirrorZ = st.windshieldBase - 0.16;
    const beltW = planWidth(mirrorZ) - mix(0.04, 0.16, st.softness);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.085, 0.1), mats.paint);
    mirror.position.set(side * (beltW + 0.1), topAt(mirrorZ) + 0.09, mirrorZ);
    body.add(mirror);
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.05), mats.trim);
    stalk.position.set(side * (beltW + 0.03), topAt(mirrorZ) + 0.07, mirrorZ);
    body.add(stalk);
    const mglass = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), mats.chrome);
    mglass.position.copy(mirror.position).add(new THREE.Vector3(0, 0, -0.051));
    mglass.rotation.y = Math.PI;
    body.add(mglass);
  }
  // door shut lines and handles: tiny details that read as "real car" at a glance
  const seamMat = new THREE.MeshBasicMaterial({ color: '#050506' });
  const doorFront = axleF - archR - 0.06;
  const doorRear = mix(st.roofFront, st.roofRear, 0.48) - (spec.id === 'raijin' ? 0.9 : 0.05);
  for (const side of [1, -1]) {
    for (const z of spec.id === 'raijin' ? [doorFront, mix(doorFront, doorRear, 0.52), doorRear] : [doorFront, doorRear]) {
      const top = topAt(z) - 0.03;
      const bot = archHeight(z) + 0.1;
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.006, top - bot, 0.008), seamMat);
      seam.position.set(side * (planWidth(z) + 0.002), (top + bot) / 2, z);
      body.add(seam);
    }
    const hz = doorRear + 0.18;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.025, 0.14), mats.trim);
    handle.position.set(side * (planWidth(hz) + 0.004), Math.min(st.shoulder, topAt(hz)) - 0.08, hz);
    body.add(handle);
  }

  // grille + front lip
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.12, 0.04), mats.trim);
  grille.position.set(0, st.bottom + 0.2, st.front - 0.03);
  body.add(grille);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(W * 1.6, 0.025, 0.1), mats.trim);
  lip.position.set(0, st.bottom + 0.06, st.front - 0.12);
  body.add(lip);
  // side skirts
  for (const side of [1, -1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, spec.wheelbase - archR * 2 - 0.1), mats.trim);
    skirt.position.set(side * (W - 0.01), st.bottom + 0.03, 0);
    body.add(skirt);
  }
  // rear panel garnish + plate
  const garnish = new THREE.Mesh(new THREE.BoxGeometry(W * 0.75, 0.1, 0.03), mats.trim);
  garnish.position.set(0, st.tailTop - 0.17, st.rear + 0.025);
  body.add(garnish);
  const plateTex = makePlateTexture(spec.id);
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5 });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.165), plateMat);
  plate.position.set(0, st.bottom + 0.3, st.rear + 0.01);
  plate.rotation.y = Math.PI;
  body.add(plate);
  const fplate = plate.clone();
  fplate.position.set(0, st.bottom + 0.18, st.front + 0.005);
  fplate.rotation.y = 0;
  body.add(fplate);
  if (hasExhaust(spec)) {
    const x = -(W - 0.35), y = st.bottom + 0.05, z = st.rear - 0.02;
    const pipe = new THREE.CylinderGeometry(0.045, 0.05, 0.2, 14, 1, true).rotateX(Math.PI / 2);
    for (const side of spec.drive === 'AWD' ? [x, -x] : [x]) {
      const exhaust = new THREE.Mesh(pipe, mats.chrome);
      exhaust.position.set(side, y, z);
      body.add(exhaust);
      anchors.outlets.push(outlet(side, y, z - 0.1, 0.05));
    }
  }

  // wing
  if (st.wing === 'high') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 1.8, 0.03, 0.26), mats.paint);
    wing.position.set(0, st.deckTop + 0.24, st.rear + 0.25);
    wing.rotation.x = 0.08;
    body.add(wing);
    for (const side of [1, -1]) {
      const stay = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.14), mats.paint);
      stay.position.set(side * W * 0.62, st.deckTop + 0.12, st.rear + 0.27);
      body.add(stay);
      const plateEnd = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.3), mats.paint);
      plateEnd.position.set(side * W * 0.9, st.deckTop + 0.26, st.rear + 0.25);
      body.add(plateEnd);
    }
  } else if (st.wing === 'ducktail') {
    const duck = new THREE.Mesh(new THREE.BoxGeometry(W * 1.6, 0.04, 0.16), mats.paint);
    duck.position.set(0, st.tailTop + 0.02, st.rear + 0.12);
    duck.rotation.x = 0.18;
    body.add(duck);
  }

  // --- wheels
  const wheels: CarRig['wheels'] = [];
  const tireGeo = makeTireGeometry(r, tireW);
  const rimGeo = makeRimGeometry(r * 0.66, tireW * 0.8, spec.id);
  const discGeo = new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.025, 24);
  discGeo.rotateZ(Math.PI / 2);
  const discMat = new THREE.MeshStandardMaterial({ color: '#555', metalness: 0.8, roughness: 0.35 });
  const caliperGeo = new THREE.BoxGeometry(0.06, 0.12, 0.16);
  for (const front of [true, false]) {
    for (const left of [true, false]) {
      const pivot = new THREE.Group();
      const x = (left ? 1 : -1) * (spec.track / 2 + 0.02);
      pivot.position.set(x, r, front ? axleF : axleR);
      const spin = new THREE.Group();
      pivot.add(spin);
      const tire = new THREE.Mesh(tireGeo, mats.tire);
      tire.castShadow = true;
      spin.add(tire);
      const rim = new THREE.Mesh(rimGeo, mats.rim);
      if (!left) rim.rotation.y = Math.PI;
      spin.add(rim);
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.x = (left ? -1 : 1) * 0.05;
      spin.add(disc);
      // calipers don't spin
      const cal = new THREE.Mesh(caliperGeo, mats.brake);
      cal.position.set((left ? -1 : 1) * 0.04, r * 0.32, front ? -0.08 : 0.08);
      pivot.add(cal);
      root.add(pivot);
      const wn = WHEEL_NAMES[wheels.length];
      pivot.name = wn;
      spin.name = wn.replace('wheel', 'spin');
      wheels.push({ pivot, spin });
    }
  }

  // headlight beam targets (for spotlights)
  const headlightTargets: THREE.Object3D[] = [];
  const target = new THREE.Object3D();
  target.name = 'headlight_target';
  // named empties so GLB exports keep the effect anchors
  const anchorNode = (name: string, v: THREE.Vector3) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.copy(v);
    body.add(o);
  };
  anchors.headlights.forEach((v, i) => anchorNode(`anchor_headlight_${i}`, v));
  anchors.taillights.forEach((v, i) => anchorNode(`anchor_taillight_${i}`, v));
  anchors.outlets.forEach((pipe, i) => anchorNode(`anchor_exhaust_${i}`, pipe.position));
  target.position.set(0, 0, st.front + 30);
  root.add(target);
  headlightTargets.push(target);

  return { root, body, wheels, materials: mats, headlightTargets, anchors };
}

function makeTireGeometry(r: number, w: number) {
  // rounded sidewall profile revolved around the axle
  const pts: THREE.Vector2[] = [];
  const inner = r * 0.66;
  const segs = 8;
  pts.push(new THREE.Vector2(inner, -w / 2 + 0.01));
  for (let i = 0; i <= segs; i++) {
    const a = -Math.PI / 2 + (i / segs) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - 0.04 + Math.cos(a) * 0.04, -w / 2 + 0.04 + Math.sin(a) * 0.04));
  }
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - 0.04 + Math.cos(a) * 0.04, w / 2 - 0.04 + Math.sin(a) * 0.04));
  }
  pts.push(new THREE.Vector2(inner, w / 2 - 0.01));
  const g = new THREE.LatheGeometry(pts, 36);
  // lathe revolves around Y; wheels spin around X
  g.rotateZ(Math.PI / 2);
  return g;
}

function makeRimGeometry(radius: number, depth: number, id: CarId) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  const spokes = id === 'raijin' ? 10 : id === 'shiden' ? 5 : 8;
  const holeOuter = radius * 0.86, holeInner = radius * 0.34;
  for (let i = 0; i < spokes; i++) {
    const a0 = (i / spokes) * Math.PI * 2 + (id === 'shiden' ? 0.32 : 0.2);
    const a1 = ((i + 1) / spokes) * Math.PI * 2 - (id === 'shiden' ? 0.32 : 0.2);
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeOuter, a0, a1, false);
    hole.absarc(0, 0, holeInner, a1 - 0.05, a0 + 0.05, true);
    shape.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 24 });
  g.rotateY(Math.PI / 2);
  g.translate(depth * 0.35, 0, 0);
  // barrel
  const barrel = new THREE.CylinderGeometry(radius, radius, depth * 0.9, 28, 1, true);
  barrel.rotateZ(Math.PI / 2);
  const merged = mergeSimple([g, barrel]);
  return merged;
}

function mergeSimple(geos: THREE.BufferGeometry[]) {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  let offset = 0;
  for (const g0 of geos) {
    const g = g0.index ? g0 : g0;
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + offset);
    else for (let i = 0; i < p.count; i++) idx.push(i + offset);
    offset += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

function makePlateTexture(id: CarId) {
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!c) return null;
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f2e8';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#1c5a2c';
  g.lineWidth = 6;
  g.strokeRect(4, 4, 248, 120);
  g.fillStyle = '#1c5a2c';
  g.font = 'bold 30px sans-serif';
  g.textAlign = 'center';
  g.fillText('朧  300', 128, 42);
  g.font = 'bold 62px sans-serif';
  const num = id === 'hayate' ? '86-04' : id === 'raijin' ? '57-10' : '13-07';
  g.fillText(num, 140, 108);
  g.font = 'bold 30px sans-serif';
  g.fillText('と', 30, 100);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

