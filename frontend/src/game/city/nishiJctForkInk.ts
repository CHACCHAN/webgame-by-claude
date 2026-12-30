// Cut the strokes of one sign character into non-overlapping convex
// faces. Coordinates as on the road atlas (x right, y down). Each face
// is given counter-clockwise as seen by a driver approaching the fork.
type Point = [number, number];
type Face = Point[];

function strip(a: Point, b: Point, r: number): Face {
  const x = b[0]-a[0], y = b[1]-a[1], m = r/Math.hypot(x,y);
  const u = x*m, v = y*m;
  return [[a[0]-u-v,a[1]-v+u],[b[0]+u-v,b[1]+v+u],
          [b[0]+u+v,b[1]+v-u],[a[0]-u+v,a[1]-v-u]];
}

// Cut a piece against each of the four sides in turn. The part
// outside that edge stays visible. Only the inside needs another cut.
function subtract(piece: Face, cover: Face, out: Face[]) {
  const sides = cover.map(([x,y],i) => {
    const [u,v] = cover[(i+1)%4];
    return ([a,b]: Point) => (a-x)*(v-y) - (b-y)*(u-x);
  });
  if (sides.some(dist => piece.every(p => dist(p) < 1e-7))) {
    out.push(piece);
    return;
  }
  for (const dist of sides) {
    if (piece.length < 3) return;
    const off: Face = [], on: Face = [];
    let a = piece[piece.length-1], da = dist(a);
    for (const b of piece) {
      const db = dist(b);
      if (da*db < 0) {
        const t = da/(da-db);
        const p: Point = [a[0]+t*(b[0]-a[0]), a[1]+t*(b[1]-a[1])];
        off.push(p);
        on.push(p);
      }
      if (db >= 0) on.push(b);
      if (db <= 0) off.push(b);
      a = b;
      da = db;
    }
    if (off.length >= 3) out.push(off);
    piece = on;
  }
}

const cache = new WeakMap<number[][], Face[]>();
export function forkInk(paths: number[][]): Face[] {
  const saved = cache.get(paths);
  if (saved) return saved;
  const ink: Face[] = [], previous: Face[] = [];
  for (const line of paths) for (let i=2; i<line.length; i+=2) {
    const rect = strip([line[i-2],line[i-1]], [line[i],line[i+1]], 4);
    let pieces = [rect];
    for (const p of previous) {
      const next: Face[] = [];
      for (const piece of pieces) subtract(piece,p,next);
      pieces = next;
    }
    ink.push(...pieces);
    previous.push(rect);
  }
  cache.set(paths,ink);
  return ink;
}
