/**
 * What people wear: `LOOKS` outfits put together from the shapes there are (`figures.ts`) and colours, the same list on
 * every machine (dice by `roll`), sorted by what sort of person the worker sends (`KIND`). Ordinary clothes of a mild day
 * in Tokyo: much black, navy, grey, beige and white, little that shines, nothing printed. No renderer in here.
 */
import { roll } from '../traffic/timetable';
import type { Figures, Sex, Slot } from './figures';
import { SLOTS } from './figures';
import { KIND } from './told';

/** a shape of a slot, its three colours (`#rrggbb`), how rough it is and what it is woven of */
export interface Wear {
  shape: string;
  a: string;
  b: string;
  c: string;
  rough: number;
  cloth: number;
}
/** drawn by the shader over the first colour (`tied`, `bun`: hair that runs to a band behind, to a bun) */
export const CLOTH = { plain: 0, stripes: 1, check: 2, pin: 3, denim: 4, tweed: 5, leather: 6, skin: 7, hair: 8, knit: 9, tied: 10, bun: 11 } as const;
/** how rough a finely knitted top is (a coarse one more) */
export const FINE = 0.87;

export interface Look {
  sex: Sex;
  kind: number;
  /** × the model's height (1.71 m / 1.58 m without shoes), × its breadth */
  scale: number;
  girth: number;
  wear: Partial<Record<Slot, Wear>>;
  /** what the arms do whatever the legs do: '' = they swing */
  left: string;
  right: string;
  /** a narrow or long skirt, high heels: no long steps */
  short: boolean;
  /** what is opened when it rains: 0 nothing, 1 clear, 2 dark, 3 of a colour */
  umbrella: number;
  /** its colour */
  shade: string;
  /** what his clothes let his arms do: the hands together before him, the arms folded, a hand in a pocket */
  clasps: boolean;
  folds: boolean;
  pockets: boolean;
}

/**
 * The tops through which hands would stand: those that hang loose under the breast, where the hands are held together; the thick ones, in which
 * the hand under a folded arm would lie; those without pockets that hang over the trousers'.
 */
const THROUGH = {
  clasp: ['w:cardigan', 'w:hoodie', 'w:knit', 'w:tee'],
  fold: ['m:coat', 'm:hoodie', 'w:cardigan', 'w:crop', 'w:hoodie', 'w:knit'],
  pocket: ['m:tee', 'm:knit', 'm:oxford', 'w:tee', 'w:knit', 'w:cardigan'],
};

/** outfits of each kind, in `KIND`'s order */
// (with a thousand of them two of every four crowds had a pair of twins in it)
const MANY = [1280, 1216, 448, 576, 96, 480];
const FROM = MANY.map((_, i) => MANY.slice(0, i).reduce((s, n) => s + n, 0));
export const LOOKS = MANY.reduce((s, n) => s + n, 0);
/** texels a look has: three a slot, and his umbrella */
export const WORN = 3 * SLOTS.length + 1;

/** what one sees of an outfit from ten metres away */
interface Glance {
  sex: Sex;
  worn: readonly (readonly [string, number])[];
}
const glances: Glance[] = [], glance = (i: number) => (glances[i] ??= (({ sex, wear }) => ({ sex, worn: (['top', 'bottom', 'hair', 'bag'] as const).map((s) => [wear[s]?.shape ?? '', parseInt((wear[s]?.a ?? '#ffffff').slice(1), 16)] as const) }))(makeLook(i)));
/** how much two outfits look like one another: 0 … 4 */
function alike(a: number, b: number) {
  const p = glance(a), q = glance(b), near = (u: number, v: number) => [16, 8, 0].reduce((m, k) => m + (((u >> k) & 255) - ((v >> k) & 255)) ** 2, 0) < 45 ** 2;
  if (p.sex !== q.sex) return 0;
  return [[0.8, 1.2], [0.3, 0.7], [0.4, 0], [0.4, 0.2]].reduce((m, [cut, colour], k) => m + (p.worn[k][0] === q.worn[k][0] ? cut : 0) + (near(p.worn[k][1], q.worn[k][1]) ? colour : 0), 0);
}
/**
 * Which of the outfits somebody wears, all his life. Whoever walks beside somebody (their numbers follow each other:
 * `Region.name`) has thought of something else to put on: two in the same grey jumper with the same bag were one woman twice.
 */
export function lookOf(id: number, kind: number) {
  const beside = id & 3, first = id - beside, worn: number[] = [], one = (h: number, n: number) => FROM[kind] + Math.floor(roll(first + h, 0x10c + 97 * n, kind) * MANY[kind]);
  for (let h = 0; h <= beside; h++) {
    let best = one(h, 0), least = Math.max(0, ...worn.map((w) => alike(w, best)));
    for (let n = 1; n < 6 && least > 1.3; n++) {
      const c = one(h, n), much = Math.max(...worn.map((w) => alike(w, c)));
      if (much < least) (least = much), (best = c);
    }
    worn.push(best);
  }
  return worn[beside];
}

type Bag<T> = readonly (readonly [T, number])[];
/** one of a weighted list */
function draw<T>(list: Bag<T>, r: number): T {
  let sum = 0;
  for (const [, w] of list) sum += w;
  let at = r * sum;
  for (const [q, w] of list) if ((at -= w) < 0) return q;
  return list[list.length - 1][0];
}
const even = <T>(list: readonly T[]): Bag<T> => list.map((q) => [q, 1] as const);

// (skin as measured on faces, L* 56 … 69, a man's three to four darker and a little redder than a woman's, not as it looks in a well lit photograph)
const SKIN: Record<Sex, Bag<string>> = {
  m: [['#b58e77', 5], ['#b08872', 4], ['#bc9680', 2], ['#ab836c', 2.6], ['#a67e66', 1.2], ['#956f57', 0.4], ['#6e5141', 0.15]],
  w: [['#be9983', 5], ['#b8947d', 4], ['#c4a28d', 2.6], ['#b58e77', 2], ['#ab836c', 0.7], ['#9f765f', 0.2], ['#6e5141', 0.12]],
};
/** what is redder in it: knuckles, finger tips */
const BLOOD = '#a4564c', RED = 0.32;
/** the faces there are (`tools/blender/people/people_head.py`): the young, those round forty, the old */
const FACES: Record<Sex, Record<'young' | 'grown' | 'old', readonly string[]>> = { m: { young: ['a', 'b', 'c', 'f', 'h'], grown: ['d', 'e', 'g', 'h'], old: ['old', 'old', 'g'] }, w: { young: ['a', 'b', 'c', 'e', 'g'], grown: ['d', 'f', 'h'], old: ['old', 'old', 'h'] } };
/** haircuts that lie over the ears: a head without them goes under these */
const UNDER = ['messy', 'bob', 'medium', 'long', 'perm', 'beanie'];
/** (every second woman has hers tinted brown) */
const HAIR: Record<Sex, Bag<string>> = {
  m: [['#171414', 11], ['#1c1817', 7], ['#251d1a', 4], ['#2f241d', 2.2], ['#3b2e25', 1], ['#4d3c2b', 0.3], ['#6b5a4c', 0.1]],
  w: [['#171414', 5], ['#1c1817', 5], ['#251d1a', 4.5], ['#2f241d', 4], ['#3b2e25', 2.6], ['#4d3c2b', 1.1], ['#6b5a4c', 0.2]],
};
const GREY: Bag<string> = [['#4a4643', 2], ['#6d6965', 2.5], ['#8d8984', 2.5], ['#aaa69f', 1.5], ['#2e2926', 1.5]];
/** by night in Kabukichō a few have it bleached or tinted */
const DYED: Bag<string> = [['#8a7354', 3], ['#a08c70', 2], ['#7d6a63', 2], ['#6b4a50', 1]];
const LIPS: Record<Sex, Bag<string>> = { m: even(['#955f55', '#9b685c', '#8e5b52']), w: even(['#a46760', '#ad5a58', '#9d5f5b', '#a8625c']) };

const SUIT: Bag<string> = [['#23262e', 3], ['#1f2840', 4], ['#2b2d33', 2.4], ['#3a3d44', 2.8], ['#4d4f55', 1.7], ['#2d2825', 1], ['#17181b', 1.5], ['#2b3855', 2]];
const SHIRT: Bag<string> = [['#e3e5e7', 6], ['#d6dfea', 2.5], ['#c3d0e0', 1.2], ['#e0dbd2', 1], ['#d3cddb', 0.4]];
// (white shirt and black tie is what one wears to a funeral)
const TIE = even(['#2a3f6b', '#5f2434', '#2f4a45', '#7e8596', '#75623a', '#7a2f36', '#4f6283', '#2a2e42']);
const DARK: Bag<string> = [['#1b1c20', 5], ['#23262d', 3], ['#1f2a3c', 3], ['#34363b', 2], ['#2f2b28', 1.4]];
const TOPS: Bag<string> = [
  ['#1d1e22', 9], ['#e2e0db', 3.2], ['#d9d2c3', 2], ['#8a8f93', 2.2], ['#1f2a3c', 4.5], ['#5c5f63', 2.6], ['#5c6650', 1.3], ['#b8a58c', 1.6], ['#7d5a47', 1], ['#5f2d33', 0.8], ['#c9c9c7', 1.6], ['#3d4c5c', 1.4], ['#8f9c8a', 0.6],
  ['#3c5a4e', 0.5], ['#3a5073', 0.6], ['#8e3b37', 0.4], ['#a68647', 0.4],
];
const SOFT: Bag<string> = [
  ['#e2dfd8', 3.4], ['#d9cfc0', 2.4], ['#1d1e22', 8.4], ['#b9b3ab', 1.8], ['#a9b4bf', 1.4], ['#bfa4ae', 1.1], ['#8c7b6d', 1.6], ['#1f2a3c', 2.4], ['#a3a897', 1], ['#c7b2b6', 0.9], ['#6e4b45', 0.8], ['#d6c79a', 0.5], ['#7f8f9e', 0.9],
  ['#a2bbae', 0.4], ['#94464d', 0.4], ['#6e6480', 0.3], ['#5a7393', 0.4],
];
const JACKET: Bag<string> = [['#1d1f23', 5], ['#2a3140', 3], ['#4c5140', 2.2], ['#8b7a5f', 1.6], ['#4a4743', 1.6], ['#6d7175', 1.2], ['#5a3a2c', 0.7], ['#2f5a48', 0.3], ['#8c2f2c', 0.25]];
const COAT: Bag<string> = [['#1c1d21', 4], ['#23293a', 3], ['#a08a69', 2.6], ['#5f5d5a', 2], ['#8a7c69', 1.2], ['#3d3a36', 1.2]];
const JEANS: Bag<string> = [['#33415a', 4], ['#232c3e', 3.4], ['#4f627e', 2], ['#1c1d21', 2.4], ['#8397ad', 0.8]];
const CHINOS: Bag<string> = [['#1d1e22', 5], ['#a3947a', 2.4], ['#35383f', 2.6], ['#55543f', 1.3], ['#c9c2b2', 1], ['#5a4d42', 1.2]];
const SKIRT: Bag<string> = [['#1f2024', 6.4], ['#a5937c', 1.5], ['#5a5f4c', 1.2], ['#d8d2c6', 0.9], ['#394257', 2], ['#6e4d42', 1.2], ['#8d8a87', 1.6], ['#978a90', 0.8], ['#6c343c', 0.4], ['#544a63', 0.25]];
const SHOES: Bag<string> = [['#141211', 5], ['#1a1614', 3], ['#3a2417', 2], ['#54382a', 1]];
const TRAINERS: Bag<string> = [['#dcdad4', 5], ['#1f2022', 3.4], ['#8c8f92', 1.6], ['#c9c2b4', 1], ['#2b3448', 0.8], ['#6c5646', 0.4]];
const BAGS: Bag<string> = [['#1a1a1c', 6], ['#2a2320', 2], ['#4b3427', 1.6], ['#232a38', 1.4], ['#6d5a45', 1.2], ['#7a7b7c', 0.6], ['#3d5675', 0.3], ['#7c2f2f', 0.25]];
const TOTES: Bag<string> = [['#d6cebc', 3], ['#1b1b1d', 3.4], ['#6d553f', 1.4], ['#8c8170', 1], ['#303b4c', 1]];
const PAPER = even(['#cbb798', '#e6e3dd', '#b9b6b0', '#e2ddd2']);
const FRAME: Bag<string> = [['#17161a', 4], ['#3a2a20', 2], ['#6a6c70', 2], ['#8d7a55', 1]];
const MASK: Bag<string> = [['#e6e8ea', 7], ['#2a2b2f', 1.4], ['#cfc6bd', 1], ['#c6d2dd', 0.6]];
const UMBRELLA: Bag<string> = [['#141518', 5], ['#1e2739', 3], ['#3a3d42', 1.5], ['#4a2027', 0.8]];
const GAY: Bag<string> = [['#7d8f9f', 1], ['#a7939a', 1], ['#b7a57c', 1], ['#5d7a72', 1], ['#8a3f45', 0.7], ['#c8bfb1', 1]];

/** a colour a little lighter or darker (`by` −1 … 1) */
function shaded(hex: string, by: number) {
  const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.max(0, Math.min(255, Math.round(by < 0 ? v * (1 + by) : v + (255 - v) * by)));
  return `#${((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0')}`;
}

/** `by` of the way from one colour to another */
function mixed(a: string, b: string, by: number) {
  const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16), f = (s: number) => Math.round(((p >> s) & 255) * (1 - by) + ((q >> s) & 255) * by) << s;
  return `#${(f(16) | f(8) | f(0)).toString(16).padStart(6, '0')}`;
}

/** the outfit number `i` */
export function makeLook(i: number): Look {
  let kind = MANY.length - 1;
  while (i < FROM[kind]) kind--;
  let n = 0;
  // (one dice after the other: a change further down leaves what is above it alone)
  const r = () => roll(i, ++n, 0x5b1), of = <T>(list: Bag<T>) => draw(list, r()), odds = (p: number) => r() < p;
  const { office, student, older, rider, out } = KIND;
  const sex: Sex = kind === rider ? 'm' : r() < (kind === office ? 0.6 : kind === older ? 0.5 : kind === out ? 0.54 : 0.5) ? 'm' : 'w', m = sex === 'm', old = kind === older;
  const skin = of(SKIN[sex]), young = kind === student || odds(0.45), dyed = !old && kind === out && odds(0.22) ? of(DYED) : '', hair = old ? of(GREY) : dyed || of(HAIR[sex]);
  const wear: Look['wear'] = {}, put = (slot: Slot, shape: string, a: string, b = a, c = a, rough = 0.85, cloth: number = CLOTH.plain) => void (wear[slot] = { shape: `${sex}:${shape}`, a, b, c, rough, cloth });
  const lips = of(LIPS[sex]);
  const drawn = m
    ? of<string>(old ? [['thin', 4], ['short', 4], ['parted', 2], ['cap', 1.4]] : kind === rider ? [['cap', 1]] : kind === office ? [['short', 4], ['parted', 5], ['messy', 0.6], ['thin', 0.7]] : [['short', 3.4], ['parted', 3], ['messy', 4], ['cap', 1], ['thin', 0.2]])
    : of<string>(old ? [['perm', 4.5], ['bob', 3], ['bun', 1], ['medium', 1]] : kind === office ? [['tied', 3], ['medium', 3.4], ['bob', 2.4], ['long', 2.4], ['bun', 1]] : [['long', 4], ['medium', 3], ['bob', 2.6], ['tied', 1.6], ['bun', 1.2], ['beanie', kind === out ? 0.2 : 0.6], ['perm', 0.4]]);
  // (a bald crown is the old head's alone: every other one is painted as hair up to a full hairline, and shone there like a bathing cap)
  const cut = drawn === 'thin' && young && !old ? 'short' : drawn;
  // (dice of its own, so that what is worn below stays what it was; brows stay darker than grey or bleached hair)
  const faces = cut === 'thin' ? ['old'] : FACES[sex][old ? 'old' : young ? 'young' : 'grown'];
  put('head', faces[Math.floor(roll(i, 0x3f, 0x5b1) * faces.length)] + (UNDER.includes(cut) ? '-under' : ''), skin, old ? shaded(hair, -0.3) : hair === dyed ? shaded(hair, -0.55) : hair, lips, 0.52, CLOTH.skin);
  // some of the pupils come straight from school: blazer, tie, grey trousers or a pleated skirt, dark loafers
  const school = kind === student && roll(i, 0x40, 0x5b1) < 0.3, blazer = school ? (roll(i, 0x41, 0x5b1) < 0.7 ? '#1c2438' : '#2a2c31') : '', grey = roll(i, 0x42, 0x5b1) < 0.5 ? '#5a5d63' : '#343a48';
  const hat = of(DARK), tie = of(DARK);
  // (where its second colour would be a head of hair ends: `PeopleView.ts` leaves that out; the third is a hat or a hair tie)
  put('hair', cut, hair, hair, cut === 'cap' || cut === 'beanie' ? hat : tie, 0.56, cut === 'tied' ? CLOTH.tied : cut === 'bun' ? CLOTH.bun : CLOTH.hair);

  // ---- what is worn above
  const loose = kind !== office && kind !== rider;
  let under = '';
  if (m) {
    const top = of<string>(kind === rider ? [['rider', 1]] : kind === office ? [['suit', 6], ['shirt', 2.6], ['coat', 1.4], ['blouson', 0.6]] : old ? [['blouson', 4], ['knit', 2.4], ['shirt', 1.8], ['coat', 1.6], ['suit', 0.8]] : kind === student ? [['hoodie', 3.4], ['knit', 2], ['tee', 1.8], ['blouson', 2], ['shirt', 1.2]] : kind === out ? [['shirt', 2.4], ['knit', 2], ['blouson', 2.4], ['tee', 1.4], ['suit', 1.6], ['coat', 1.2], ['hoodie', 0.8]] : [['tee', 2.2], ['shirt', 2.2], ['knit', 2.2], ['hoodie', 2], ['blouson', 2.4], ['coat', 0.8]]);
    under = school ? 'suit' : top;
    if (school) put('top', 'suit', blazer, '#e4e6e8', of(TIE), 0.88);
    else if (top === 'suit' || top === 'coat') {
      const cloth = top === 'suit' ? of(SUIT) : of(COAT), shirt = of(SHIRT), tied = kind === office && odds(0.5);
      // (a coat is cut with a tie in its opening)
      put('top', top === 'suit' && !tied ? 'open' : top, cloth, shirt, tied ? of(TIE) : top === 'coat' ? draw(TIE, roll(i, 0x48, 0x5b1)) : shirt, 0.86, top === 'coat' ? CLOTH.tweed : odds(0.22) ? CLOTH.pin : CLOTH.plain);
    } else if (top === 'shirt') {
      const plain = of(SHIRT), gay = loose && odds(0.5) ? of(TOPS) : plain;
      // (worn over the trousers when nobody waits in an office)
      put('top', loose && roll(i, 0x43, 0x5b1) < 0.72 ? 'oxford' : top, gay, gay, kind === office && odds(0.5) ? of(TIE) : gay, 0.84, loose && odds(0.3) ? CLOTH.check : CLOTH.plain);
    } else if (top === 'tee') {
      const c = of(TOPS);
      put('top', top, c, skin, c, 0.88, odds(0.16) ? CLOTH.stripes : CLOTH.plain);
    } else if (top === 'knit') {
      const c = of(TOPS);
      put('top', top, c, odds(0.55) ? of(SHIRT) : shaded(c, -0.12), c, 0.93, odds(0.14) ? CLOTH.stripes : CLOTH.knit);
    } else if (top === 'hoodie') {
      const c = of(TOPS);
      put('top', top, c, odds(0.5) ? '#d8d8d4' : shaded(c, -0.2), c, 0.92, CLOTH.knit);
    } else if (top === 'rider') put('top', top, of(DARK), of(even(['#4d6f6d', '#3f5570', '#7a4a34', '#59626a'])), '#c9ccd0', 0.66);
    else {
      const c = of(JACKET);
      put('top', roll(i, 0x44, 0x5b1) < 0.42 ? 'parka' : top, c, odds(0.4) ? shaded(c, -0.25) : c, c, odds(0.25) ? 0.5 : 0.78);
    }
    // (no baseball cap over a collar and tie)
    if (cut === 'cap' && /:(suit|coat|open)$/.test(wear.top!.shape)) put('hair', 'short', hair, hair, tie, 0.56, CLOTH.hair);
  } else {
    const top = of<string>(kind === office ? [['jacket', 3.6], ['blouse', 3], ['cardigan', 2], ['coat', 1.8], ['knit', 1.4]] : old ? [['cardigan', 4], ['coat', 2.4], ['knit', 2.6], ['blouse', 1]] : kind === student ? [['hoodie', 2], ['knit', 2.8], ['tee', 1.8], ['cardigan', 2.4], ['blouse', 1.2], ['coat', 0.6]] : kind === out ? [['blouse', 2.6], ['knit', 2.8], ['jacket', 2], ['coat', 1.6], ['cardigan', 1], ['tee', 0.8]] : [['knit', 2.8], ['tee', 1.8], ['cardigan', 2.4], ['blouse', 2], ['hoodie', 1], ['coat', 1.4], ['jacket', 0.8]]);
    under = school ? 'jacket' : top;
    if (school) put('top', 'jacket', blazer, '#e4e6e8', '#e4e6e8', 0.88);
    else if (top === 'jacket' || top === 'coat') {
      const c = top === 'jacket' ? (kind === office ? of(SUIT) : of(JACKET)) : of(COAT), shirt = of(SOFT);
      put('top', top, c, shirt, shirt, 0.86, top === 'coat' ? CLOTH.tweed : CLOTH.plain);
    } else if (top === 'cardigan') {
      const c = of(SOFT);
      put('top', top, c, of(SHIRT), c, 0.93, CLOTH.knit);
    } else if (top === 'tee') {
      const c = of(SOFT);
      put('top', top, c, skin, c, 0.88, odds(0.2) ? CLOTH.stripes : CLOTH.plain);
    } else {
      const c = of(SOFT);
      put('top', top, c, c, c, top === 'blouse' ? 0.74 : 0.92, top === 'knit' ? (odds(0.12) ? CLOTH.stripes : CLOTH.knit) : top === 'hoodie' ? CLOTH.knit : CLOTH.plain);
    }
  }

  // (a hooded sweatshirt is smooth outside, and so is every other jumper: its stitches are finer than a millimetre. `PeopleView.ts` knows it by its gloss)
  if (wear.top!.cloth === CLOTH.knit && (wear.top!.shape.endsWith(':hoodie') || roll(i, 0x49, 0x5b1) < 0.55)) wear.top!.rough = FINE;

  // ---- and below
  let short = false;
  if (m) {
    const legs = of<string>(kind === office ? [['slacks', 1]] : kind === rider ? [['jeans', 3], ['slacks', 1]] : old ? [['slacks', 4], ['jeans', 1]] : [['jeans', 4], ['wide', 1.9], ['slacks', 3]]);
    // (a suit is of one cloth)
    const c = under === 'suit' ? (kind === office || (!school && odds(0.6)) ? wear.top!.a : of(CHINOS)) : legs === 'jeans' ? of(JEANS) : kind === office ? of(SUIT) : of(CHINOS);
    // (half of the jeans and chinos taper to the ankle)
    const cut = legs !== 'wide' && loose && !old && roll(i, 0x45, 0x5b1) < 0.45 ? 'tapered' : legs;
    put('bottom', under === 'suit' ? 'slacks' : cut, school ? grey : c, legs === 'jeans' ? '#2a2019' : '#17120f', c, 0.88, legs === 'jeans' && under !== 'suit' ? CLOTH.denim : CLOTH.plain);
    const smart = kind === office || under === 'suit' || (old && odds(0.55)) || (kind === out && odds(0.4)), s = smart ? of(SHOES) : of(TRAINERS);
    put('shoes', smart ? 'leather' : 'sneaker', s, smart ? shaded(s, -0.3) : odds(0.7) ? '#dedbd3' : shaded(s, -0.3), smart ? s : odds(0.6) ? '#dedbd3' : s, smart ? 0.36 : 0.68, smart ? CLOTH.leather : CLOTH.plain);
    // (the coat shows collar and tie: no washed jeans and no sneakers under it)
    if (under === 'coat' && kind !== office) {
      const dark = draw(SUIT, roll(i, 0x4a, 0x5b1)), hide = draw(SHOES, roll(i, 0x4b, 0x5b1));
      put('bottom', 'slacks', dark, '#17120f', dark, 0.88), put('shoes', 'leather', hide, shaded(hide, -0.3), hide, 0.36, CLOTH.leather);
    }
  } else {
    const drawn = of<string>(kind === office ? [['tight', 3], ['slim', 3.8], ['flow', 1.8], ['flare', 1.2]] : old ? [['slim', 5], ['flow', 1.8], ['long', 1.4]] : kind === student ? [['flow', 1.6], ['slim', 3.6], ['pleats', 2], ['long', 1.2], ['flare', 1.2]] : kind === out ? [['flare', 2.6], ['tight', 2], ['slim', 3.2], ['flow', 1.2], ['long', 1.2], ['pleats', 1.2]] : [['slim', 4.6], ['flow', 1.9], ['long', 1.6], ['flare', 1.4], ['pleats', 1]]);
    // (a jacket goes over a narrow skirt; a long wide one swings out through a coat's back at every step)
    const legs = school ? 'pleats' : (under === 'jacket' && ['flare', 'pleats', 'long'].includes(drawn)) || (wear.top!.shape === 'w:coat' && drawn === 'long') ? 'tight' : drawn;
    if (legs === 'slim' || legs === 'flow') {
      const jeans = legs === 'slim' && kind !== office && odds(0.6), c = under === 'jacket' && kind === office ? wear.top!.a : jeans ? of(JEANS) : legs === 'flow' ? of(SKIRT) : of(CHINOS);
      put('bottom', legs === 'slim' && roll(i, 0x46, 0x5b1) < 0.55 ? 'straight' : legs, c, c, c, 0.87, jeans ? CLOTH.denim : CLOTH.plain);
    } else {
      const c = under === 'jacket' && kind === office ? wear.top!.a : school ? grey : of(SKIRT), tights = !school && legs !== 'long' && odds(old ? 0.8 : kind === office ? 0.35 : 0.4), leg = tights ? (kind === office && odds(0.6) ? shaded(skin, -0.12) : '#1b1a1d') : skin;
      // (over a wide skirt no long jumper: one that ends at the waist)
      const over = wear.top!, wide = legs !== 'tight';
      if (['w:knit', 'w:tee', 'w:hoodie'].includes(over.shape) || (over.shape === 'w:cardigan' && wide)) put('top', 'crop', over.a, over.shape === 'w:cardigan' || over.shape === 'w:tee' ? over.a : over.b, over.a, over.rough, over.cloth);
      put('skirt', legs, c, c, c, 0.88, legs === 'flare' && odds(0.2) ? CLOTH.check : CLOTH.plain);
      put('bottom', 'bare', leg, !tights && kind === student && (odds(0.6) || school) ? (odds(school ? 0.35 : 0.6) ? '#e2e0da' : '#1c1c20') : leg, leg, tights ? 0.72 : 0.5, tights ? CLOTH.plain : CLOTH.skin);
      short = legs === 'tight' || legs === 'long';
    }
    const bare = wear.bottom!.a, own = of<string>(kind === office ? [['pump', 6], ['leather', 2]] : old ? [['leather', 3], ['sneaker', 3]] : kind === out ? [['pump', 4], ['boot', 3], ['leather', 1.4], ['sneaker', 1]] : [['sneaker', 4.4], ['pump', 1.6], ['leather', 2], ['boot', 1.8]]), shoes = school || (own === 'boot' && (wear.bottom!.shape === 'w:slim' || wear.bottom!.shape === 'w:straight')) ? 'leather' : own;
    const s = shoes === 'sneaker' ? of(TRAINERS) : odds(0.75) ? of(SHOES) : of(even(['#8a7058', '#c2b6a4', '#5d4a40']));
    put('shoes', shoes, s, shoes === 'sneaker' ? '#dedbd3' : shaded(s, -0.35), shoes === 'pump' ? (wear.skirt ? bare : skin) : shoes === 'sneaker' && odds(0.6) ? '#dedbd3' : s, shoes === 'sneaker' ? 0.68 : 0.38, shoes === 'sneaker' ? CLOTH.plain : CLOTH.leather);
    if (shoes === 'pump' && kind !== student) short ||= odds(0.5);
    // (long hair lay half in a hood and came out below it again: she has it tied up)
    if (wear.top!.shape === 'w:hoodie' && ['bob', 'medium', 'long', 'beanie'].includes(cut)) {
      put('hair', 'tied', hair, hair, tie, 0.56, CLOTH.tied);
      wear.head!.shape = wear.head!.shape.replace('-under', '');
    }
  }

  // ---- what is carried
  let left = '', right = '';
  const bag = of<string>(m
    ? kind === rider ? [['cube', 1]] : kind === office ? [['briefcase', 4.2], ['pack', 2.6], ['shoulder', 1.2], ['tote', 0.8], ['', 1.6]] : kind === student ? [['pack', 5], ['shoulder', 2], ['tote', 1.4], ['', 1.4]] : kind === out ? [['', 6], ['shoulder', 2], ['pack', 0.8], ['shopper', 0.4]] : old ? [['', 4], ['shoulder', 2.4], ['shopper', 2], ['pack', 1]] : [['', 4.4], ['pack', 2.4], ['shoulder', 2.4], ['tote', 1.2], ['shopper', 0.9]]
    : kind === office ? [['tote', 5], ['shoulder', 3.4], ['shopper', 0.6], ['', 0.6]] : kind === student ? [['pack', 2.6], ['tote', 3], ['shoulder', 3], ['', 0.6]] : old ? [['tote', 3], ['shoulder', 2.6], ['shopper', 3], ['', 0.6]] : [['shoulder', 4.6], ['tote', 3], ['pack', 1.2], ['shopper', 1.6], ['', 1]]);
  let held = false;
  if (bag) {
    const c = bag === 'shopper' ? of(PAPER) : bag === 'tote' ? of(TOTES) : bag === 'cube' ? of(even(['#26292c', '#3a4a48', '#4a3a34'])) : of(BAGS);
    put('bag', bag, c, bag === 'shopper' ? shaded(c, -0.35) : c, bag === 'shopper' ? c : '#8f8c86', bag === 'briefcase' ? 0.42 : bag === 'shopper' ? 0.62 : 0.74, bag === 'briefcase' ? CLOTH.leather : CLOTH.plain);
    held = bag === 'briefcase' || bag === 'tote' || bag === 'shopper';
    if (held) right = 'carry';
    else if ((bag === 'pack' || bag === 'shoulder') && odds(0.16)) left = bag === 'pack' ? 'straps' : 'strap';
  }
  // (a skirt has no pockets, but a coat over it)
  const worn = wear.top!.shape, may = (what: keyof typeof THROUGH) => !THROUGH[what].includes(worn), pockets = may('pocket') && (!wear.skirt || worn === 'w:coat' || worn === 'w:jacket');
  if (!left && odds(m ? 0.14 : 0.03) && pockets) left = 'pocket';
  if (!right && left === 'pocket' && odds(0.45)) right = 'pocket';
  const knuckles = mixed(skin, BLOOD, RED);
  put('hand_l', left.startsWith('strap') ? 'grip' : 'rest', skin, skin, knuckles, 0.5, CLOTH.skin);
  put('hand_r', held ? 'grip' : 'rest', skin, skin, knuckles, 0.5, CLOTH.skin);
  if (odds(old ? 0.3 : 0.18)) put('face', 'mask', of(MASK), undefined, undefined, 0.8);
  else if (odds(old ? 0.42 : kind === office ? 0.3 : 0.17)) {
    const f = of(FRAME);
    put('face', 'glasses', f, f, f, 0.35, CLOTH.leather);
  }
  const height = (r() + r() + r()) / 3 - 0.5, broad = (r() + r()) / 2 - 0.5;
  // (bags do not stop anybody from holding an umbrella: that is the other hand's then)
  const umbrella = of([[1, 4.6], [2, 3.6], [3, m ? 0.4 : 2.2], [0, kind === rider ? 20 : 0.9]]);
  return {
    sex, kind, scale: 1 + 0.17 * height - (old ? 0.035 : 0), girth: (m ? 0.965 : 0.955) + (m ? 0.14 : 0.13) * broad + (old ? 0.02 : 0), wear, left, right, short, umbrella, shade: umbrella === 3 ? of(GAY) : of(UMBRELLA), clasps: may('clasp'), folds: may('fold'), pockets,
  };
}

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/**
 * What lies over what, in the four bits beside the cloth's number (0: nothing): under a top's hem trousers and skirts are
 * drawn in (the hem's height, at the trousers' slot; how far a skirt is, at its own), and a thick coat holds a shoulder bag
 * further out, a wide skirt one in the hand.
 */
export const LAYER = { low: 0.34, step: 0.035, narrow: 0.04, out: 0.006, lean: 0.02 } as const;
/** how far the bottom of a bag in the hand is held off by what is worn beside it (in `LAYER.lean`) */
const LEANS: Record<string, number> = { 'w:tight': 3, 'w:flare': 5, 'w:pleats': 5, 'w:long': 5, 'w:flow': 2, 'm:wide': 1, 'w:coat': 5, 'm:coat': 4 };
const four = (v: number) => Math.max(0, Math.min(15, Math.round(v)));
/** what the blackest cloth and leather still send back, and the blackest hair */
const BLACK = 0.026, BLACK_HAIR = 0.005;

/**
 * All looks as the shader reads them: a row a look, three RGBA bytes a slot: colour A and the shape's number, colour B
 * and the roughness, colour C and the cloth (with `LAYER`); last the umbrella's colour and its sort (+ 4 in the left hand, + 8 in a
 * woman's). Colours as the square root of their linear value.
 */
export function wardrobe(looks: readonly Look[], figures: Figures) {
  const out = new Uint8Array(WORN * looks.length * 4), colour = (hex: string, o: number, black = BLACK) => {
    const v = parseInt(hex.slice(1), 16);
    for (let q = 0; q < 3; q++) out[o + q] = Math.round(255 * Math.sqrt(black + (1 - black) * linear(((v >> (16 - 8 * q)) & 255) / 255)));
  };
  looks.forEach((l, i) => {
    SLOTS.forEach((slot, s) => {
      const w = l.wear[slot], o = 4 * (i * WORN + 3 * s);
      if (!w) return;
      colour(w.a, o, slot === 'hair' ? BLACK_HAIR : BLACK), colour(w.b, o + 4), colour(w.c, o + 8);
      (out[o + 3] = figures.shape(slot, w.shape)), (out[o + 7] = Math.round(255 * w.rough)), (out[o + 11] = 16 * w.cloth);
    });
    const top = l.wear.top && figures.layers[l.wear.top.shape], beside = (slot: Slot, v: number) => void (l.wear[slot] && (out[4 * (i * WORN + 3 * SLOTS.indexOf(slot)) + 11] += four(v)));
    if (l.right === 'carry') beside('bag', Math.max(...(['top', 'skirt', 'bottom'] as const).map((q) => LEANS[l.wear[q]?.shape ?? ''] ?? 0)));
    if (top) {
      if (top.hem) beside('bottom', Math.max(1, (top.hem - LAYER.low) / LAYER.step)), l.wear.skirt && beside('skirt', Math.ceil((top.skirts[l.wear.skirt.shape] ?? 0) / LAYER.narrow - 0.25));
      if (l.wear.bag?.shape.endsWith(':shoulder')) beside('bag', top.hip / LAYER.out);
      else if (/:(pack|cube)$/.test(l.wear.bag?.shape ?? '')) beside('bag', Math.ceil(top.pack / LAYER.out - 0.34));
    }
    const o = 4 * ((i + 1) * WORN - 1);
    colour(l.shade, o), (out[o + 3] = l.umbrella + (l.right === 'carry' ? 4 : 0) + (l.sex === 'w' ? 8 : 0));
  });
  return out;
}

/** Every outfit there is and their table, a few at a time: all at once they were a frame's worth of work ten times over, and somebody may be driving. */
export async function outfits(figures: Figures, slice = 128) {
  const looks: Look[] = [], table = new Uint8Array(4 * WORN * LOOKS);
  while (looks.length < LOOKS) {
    const some = Array.from({ length: Math.min(slice, LOOKS - looks.length) }, (_, i) => makeLook(looks.length + i));
    table.set(wardrobe(some, figures), 4 * WORN * looks.length), looks.push(...some);
    await new Promise((r) => setTimeout(r));
  }
  return { looks, table };
}
