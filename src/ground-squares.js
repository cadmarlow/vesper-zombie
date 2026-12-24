// Which obstacles stand near a point or along a line. A map holds five hundred
// of them and a body only ever meets a handful: a list that stays the same for
// the whole run is sorted once, by squares of ground. Any other list is read
// from end to end. Both ways give the same answers.

const SQUARE = 4;
/** Obstacles are found from this far around them; no body is that wide. */
const REACH = 1.25,
  WIDEST = 1;
const NOBODY = [];
/** Squares a search may cross: two kilometres, for a line without an end. */
const FARTHEST = 512;

class Squares {
  constructor(obstacles) {
    this.count = obstacles.length;
    let x1 = Infinity,
      z1 = Infinity,
      x2 = -Infinity,
      z2 = -Infinity;
    for (const { x, z, w, d } of obstacles) {
      x1 = Math.min(x1, x - w / 2 - REACH);
      z1 = Math.min(z1, z - d / 2 - REACH);
      x2 = Math.max(x2, x + w / 2 + REACH);
      z2 = Math.max(z2, z + d / 2 + REACH);
    }
    Object.assign(this, { x: x1, z: z1 });
    this.columns = Math.floor((x2 - x1) / SQUARE) + 1;
    this.rows = Math.floor((z2 - z1) / SQUARE) + 1;
    /** Places in the list, square by square, always in its order. */
    this.squares = Array.from({ length: this.columns * this.rows }, () => []);
    obstacles.forEach(({ x, z, w, d }, i) => {
      const c1 = this.column(x + w / 2 + REACH),
        r1 = this.row(z + d / 2 + REACH);
      for (let r = this.row(z - d / 2 - REACH); r <= r1; r++)
        for (let c = this.column(x - w / 2 - REACH); c <= c1; c++)
          this.squares[r * this.columns + c].push(i);
    });
    this.lists = this.squares.map((square) => square.map((i) => obstacles[i]));
    /** The last search that met each obstacle: none is handed out twice. */
    this.met = new Uint32Array(obstacles.length);
    this.search = 0;
    this.found = [];
  }
  column(x) {
    return Math.floor((x - this.x) / SQUARE);
  }
  row(z) {
    return Math.floor((z - this.z) / SQUARE);
  }
  at(c, r) {
    return c < 0 || r < 0 || c >= this.columns || r >= this.rows
      ? -1
      : r * this.columns + c;
  }
  /** Square after square from (x, z) to (x + dx, z + dz). */
  along(x, z, dx, dz, obstacles) {
    const { found, met, squares } = this,
      search = ++this.search;
    found.length = 0;
    let c = this.column(x),
      r = this.row(z);
    // Share of the way at which the line leaves its column, then its row.
    const share = (from, way, at, origin) =>
      way
        ? (origin + (at + (way > 0 ? 1 : 0)) * SQUARE - from) / way
        : Infinity;
    let side = share(x, dx, c, this.x),
      front = share(z, dz, r, this.z);
    const wide = Math.abs(SQUARE / dx),
      deep = Math.abs(SQUARE / dz);
    let left =
      Math.abs(this.column(x + dx) - c) + Math.abs(this.row(z + dz) - r);
    for (left = Math.min(left, FARTHEST); left >= 0; left--) {
      const square = this.at(c, r);
      if (square >= 0)
        for (const i of squares[square])
          if (met[i] !== search) {
            met[i] = search;
            found.push(obstacles[i]);
          }
      if (side < front) {
        c += Math.sign(dx);
        side += wide;
      } else {
        r += Math.sign(dz);
        front += deep;
      }
    }
    return found;
  }
}

const sorted = new WeakMap();
/** Sorts a list that stays the same from now on. Opening a door is no change. */
export function sortGround(obstacles) {
  if (obstacles.length) sorted.set(obstacles, new Squares(obstacles));
  return obstacles;
}
function squaresOf(obstacles, radius) {
  const squares = radius <= WIDEST ? sorted.get(obstacles) : null;
  return squares?.count === obstacles.length ? squares : null;
}
/** The obstacles that a body of that radius may touch at a point. */
export function near(obstacles, x, z, radius) {
  const squares = squaresOf(obstacles, radius);
  if (!squares) return obstacles;
  const square = squares.at(squares.column(x), squares.row(z));
  return squares.lists[square] ?? NOBODY;
}
/** The obstacles it may touch on a straight line. The next call reuses the list. */
export function along(obstacles, x, z, dx, dz, radius) {
  const squares = squaresOf(obstacles, radius);
  return squares ? squares.along(x, z, dx, dz, obstacles) : obstacles;
}
