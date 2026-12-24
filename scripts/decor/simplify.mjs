// Lighter models of one part of a prop, for scripts/decor/lighten.mjs.
import { Triangle, Vector2, Vector3 } from "three";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

/**
 * How far a surface may move, in metres and as a share of its part. A phone
 * sees 8 mm as one pixel from 4 metres, 35 mm from 16: where the second takes
 * over is said in src/site/batch.js.
 * `thin`: the same as a share of the thickness of each piece. The bars of a
 * bed would shrink to nothing long before they moved by 35 mm.
 */
export const LEVELS = [
  { error: 0.008, share: 0.006, thin: 0.3, normal: 0.02, color: 0.06 },
  { error: 0.035, share: 0.035, thin: 0.45, normal: 0.015, color: 0.02 },
];
/** Pieces are simplified together when their limits are this close. */
const STEP = 1.6;
/** Share of the surface that may end up further than 1.5 limits from it. */
const LOST = 0.06;
/** Cosines: turned like the face it was modelled for; roughly the same way. */
const SAME = 0.9,
  ALIKE = 0.75;
/** From a corner to the middle of its face: where its colour is looked up. */
const INSIDE = 0.2;
/** Wear from 0 to 1: further from the full surface than this, it is a stain. */
const STAIN = 0.12;

const triangle = new Triangle(),
  place = new Vector3(),
  weights = new Vector3();

/** What lies where on a surface, and how it is turned. */
class Surface {
  constructor(position, index) {
    this.position = position;
    this.index = index;
    this.count = index.length / 3;
    /** Direction of every triangle, as long as its area is large. */
    this.directions = new Float32Array(index.length);
    const low = new Vector3(Infinity, Infinity, Infinity),
      high = low.clone().negate();
    for (let f = 0; f < this.count; f++) {
      const { a, b, c } = this.face(f);
      for (const corner of [a, b, c]) {
        low.min(corner);
        high.max(corner);
      }
      b.sub(a)
        .cross(c.sub(a))
        .toArray(this.directions, f * 3);
    }
    this.low = low;
    this.size = Math.max(0.01, low.distanceTo(high) / 48);
    this.squares = new Map();
    for (let f = 0; f < this.count; f++) {
      const { a, b, c } = this.face(f),
        from = a.clone().min(b).min(c),
        to = a.max(b).max(c);
      this.within(from, to, (key) => {
        if (!this.squares.has(key)) this.squares.set(key, []);
        this.squares.get(key).push(f);
      });
    }
    this.seen = new Uint32Array(this.count);
    this.turn = 0;
    this.nearest = new Vector3();
  }
  face(f, to = triangle) {
    [to.a, to.b, to.c].forEach((corner, k) =>
      corner.fromArray(this.position, this.index[f * 3 + k] * 3),
    );
    return to;
  }
  within(from, to, visit) {
    const square = (v, axis) =>
      Math.floor((v[axis] - this.low[axis]) / this.size);
    for (let x = square(from, "x"); x <= square(to, "x"); x++)
      for (let y = square(from, "y"); y <= square(to, "y"); y++)
        for (let z = square(from, "z"); z <= square(to, "z"); z++)
          visit((x + 512) * 1048576 + (y + 512) * 1024 + z + 512);
  }
  /**
   * The triangle closest to a point, among those that `suit`; -1 when there is
   * none within `reach`. The place on it is left in `this.nearest`.
   */
  closest(point, reach, suit) {
    let best = -1,
      limit = reach;
    // Far squares are searched only when the close ones hold nothing.
    for (
      let span = Math.min(reach, this.size);
      ;
      span = Math.min(reach, span * 3)
    ) {
      this.turn++;
      this.within(
        place.copy(point).addScalar(-span),
        new Vector3().copy(point).addScalar(span),
        (key) => {
          for (const f of this.squares.get(key) ?? []) {
            if (this.seen[f] === this.turn) continue;
            this.seen[f] = this.turn;
            if (suit && !suit(f)) continue;
            const at = this.face(f).closestPointToPoint(point, weights),
              away = at.distanceTo(point);
            if (away > limit) continue;
            limit = away;
            best = f;
            this.nearest.copy(at);
          }
        },
      );
      if ((best >= 0 && limit <= span) || span >= reach) return best;
    }
  }
  /** Points spread evenly over it. The same ones at every build. */
  scatter(count) {
    const reach = [];
    let sum = 0,
      seed = 7;
    for (let f = 0; f < this.count; f++)
      reach.push(
        (sum += Math.hypot(...this.directions.subarray(f * 3, f * 3 + 3))),
      );
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: count }, (_, i) => {
      const goal = ((i + random()) / count) * sum;
      let low = 0,
        high = reach.length - 1;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (reach[middle] < goal) low = middle + 1;
        else high = middle;
      }
      let u = random(),
        v = random();
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      const { a, b, c } = this.face(low);
      return new Vector3()
        .addScaledVector(a, 1 - u - v)
        .addScaledVector(b, u)
        .addScaledVector(c, v);
    });
  }
}

/** Cosine between two directions of any length; 0 when one is nil. */
function cosine(a, i, b, k) {
  const dot = a[i] * b[k] + a[i + 1] * b[k + 1] + a[i + 2] * b[k + 2];
  return (
    dot /
    (Math.hypot(a[i], a[i + 1], a[i + 2]) *
      Math.hypot(b[k], b[k + 1], b[k + 2]) || Infinity)
  );
}

/**
 * The pieces a part is made of: stones, planks, bars. `of` says which one a
 * vertex belongs to. Thickness is that of a bar; sheets of cloth or paper have
 * an open edge all around, and none.
 */
function piecesOf(position, index, places) {
  const root = Uint32Array.from(places);
  const find = (v) => {
    while (root[v] !== v) v = root[v] = root[root[v]];
    return v;
  };
  for (let i = 0; i < index.length; i += 3)
    for (let k = 1; k < 3; k++) root[find(index[i + k])] = find(index[i]);
  const pieces = new Map(),
    edges = new Map();
  const at = (v) => new Vector3().fromArray(position, v * 3);
  for (let i = 0; i < index.length; i += 3) {
    const id = find(index[i]);
    if (!pieces.has(id))
      pieces.set(id, {
        low: at(index[i]),
        high: at(index[i]),
        origin: at(index[i]),
        area: 0,
        volume: 0,
        open: 0,
      });
    const piece = pieces.get(id),
      corners = [0, 1, 2].map((k) => at(index[i + k]));
    for (const corner of corners) {
      piece.low.min(corner);
      piece.high.max(corner);
    }
    for (let k = 0; k < 3; k++) {
      const a = places[index[i + k]],
        b = places[index[i + ((k + 1) % 3)]],
        key = a < b ? a * 2 ** 26 + b : b * 2 ** 26 + a,
        edge = edges.get(key);
      if (edge) edge.sides++;
      else
        edges.set(key, {
          id,
          sides: 1,
          long: corners[k].distanceTo(corners[(k + 1) % 3]),
        });
    }
    const [a, b, c] = corners.map((corner) => corner.sub(piece.origin)),
      turned = new Vector3().crossVectors(b, c);
    piece.volume += a.dot(turned) / 6;
    piece.area += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  for (const { id, sides, long } of edges.values())
    if (sides === 1) pieces.get(id).open += long;
  const of = new Uint32Array(root.length);
  root.forEach((_, v) => (of[v] = find(v)));
  for (const piece of pieces.values()) {
    const { low, high, area, volume, open } = piece;
    piece.extent = low.distanceTo(high);
    piece.thickness =
      open ** 2 > area * 2 ? Infinity : (Math.abs(volume) * 4) / area;
  }
  return { of, pieces };
}

/** Metres of picture for one metre of surface, on average. */
function pictureScale({ position, uv }, index) {
  let long = 0,
    drawn = 0;
  for (let t = 0; t < index.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = index[t + k],
        b = index[t + ((k + 1) % 3)];
      long += Math.hypot(
        ...[0, 1, 2].map((n) => position[a * 3 + n] - position[b * 3 + n]),
      );
      drawn += Math.hypot(uv[a * 2] - uv[b * 2], uv[a * 2 + 1] - uv[b * 2 + 1]);
    }
  return drawn / long || 1;
}

/** The list of triangles of each level, made from the one before. */
export function simplify({ position, normal, color, uv }, index, fine = 1) {
  const count = position.length / 3,
    picture = uv ? pictureScale({ position, uv }, index) : 1,
    places = MeshoptSimplifier.generatePositionRemap(position, 3),
    { of, pieces } = piecesOf(position, index, places);
  // Normal, wear and place in the picture: what must stay where it is.
  const WIDTH = 9,
    looks = new Float32Array(count * WIDTH);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) looks[i * WIDTH + k] = normal[i * 3 + k];
    if (color)
      for (let k = 0; k < 4; k++) looks[i * WIDTH + 3 + k] = color[i * 4 + k];
    if (uv)
      for (let k = 0; k < 2; k++)
        looks[i * WIDTH + 7 + k] = uv[i * 2 + k] / picture;
  }
  const size = MeshoptSimplifier.getScale(position, 3),
    levels = [];
  for (const [
    rank,
    { error, share, thin, normal, color },
  ] of LEVELS.entries()) {
    const whole =
        Math.min(error, Math.max(error / 4, size * share)) / (rank ? fine : 1),
      weights = [normal, normal, normal, color, color, color, color, 1, 1];
    // Pieces go by groups that share a limit. Specks may vanish.
    const groups = new Map();
    const from = levels.at(-1) ?? index;
    for (let t = 0; t < from.length; t += 3) {
      const { extent, thickness } = pieces.get(of[from[t]]),
        limit =
          extent < whole * 2
            ? whole
            : Math.min(whole, Math.max(whole / 12, thickness * thin)),
        step = Math.round(Math.log(whole / limit) / Math.log(STEP));
      if (!groups.has(step)) groups.set(step, []);
      groups.get(step).push(from[t], from[t + 1], from[t + 2]);
    }
    const level = [];
    for (const [step, list] of groups) {
      const all = Uint32Array.from(list),
        limit = whole / STEP ** step,
        points = new Surface(position, all).scatter(
          Math.min(400, 40 + all.length / 3),
        );
      let next = all;
      for (let tries = 0, most = limit; tries < 6; tries++, most *= 0.7) {
        const [lighter] = MeshoptSimplifier.simplifyWithAttributes(
          all,
          position,
          3,
          looks,
          WIDTH,
          weights.map((w) => w / size),
          null,
          0,
          most,
          ["ErrorAbsolute", "Prune", "Permissive"],
        );
        if (!lighter.length) continue;
        const surface = new Surface(position, lighter),
          lost = points.filter((p) => surface.closest(p, limit * 1.5) < 0);
        if (lost.length > points.length * LOST) continue;
        next = lighter;
        break;
      }
      for (const v of next) level.push(v);
    }
    levels.push(Uint32Array.from(level));
  }
  return levels;
}

/**
 * The vertices of each level, dressed again from the full surface. A stone
 * that lost its bevels has its corners on what used to be another side: left
 * alone, they would light it as if it looked away, darken it like a joint and
 * stretch its picture.
 */
export function dress(part, index, levels) {
  const { position, normal, color, uv } = part,
    full = new Surface(position, index),
    picture = uv ? pictureScale(part, index) : 1,
    own = Array.from({ length: position.length / 3 }, () => []);
  index.forEach((v, i) => own[v].push(Math.floor(i / 3)));
  const trio = (list, i) =>
      list
        .slice(i, i + 3)
        .sort()
        .join(),
    whole = new Set();
  for (let i = 0; i < index.length; i += 3) whole.add(trio(index, i));
  const read = (list, width, v) =>
    Array.from({ length: width }, (_, k) => list[v * width + k]);
  /** Value of `list` on a full triangle; outside of it, as it would go on. */
  const mix = (list, width, f) => {
    full.face(f).getBarycoord(place, weights);
    return Array.from({ length: width }, (_, k) =>
      [0, 1, 2].reduce(
        (sum, n) =>
          sum +
          weights.getComponent(n) * list[full.index[f * 3 + n] * width + k],
        0,
      ),
    );
  };
  return levels.map((level, rank) => {
    const reach = LEVELS[rank].error * 4,
      surface = new Surface(position, level),
      known = new Map(),
      next = new Uint32Array(level.length),
      out = { position: [], normal: [], color: [], uv: [] },
      corner = new Triangle();
    for (let f = 0; f < surface.count; f++) {
      const turned = (least) => (o) =>
        cosine(full.directions, o * 3, surface.directions, f * 3) > least;
      surface.face(f, corner);
      const middle = corner.getMidpoint(new Vector3()),
        long = Math.max(
          corner.a.distanceTo(corner.b),
          corner.b.distanceTo(corner.c),
          corner.c.distanceTo(corner.a),
        ),
        // A triangle nobody touched keeps everything it has.
        fresh = !whole.has(trio(level, f * 3)),
        base = fresh ? full.closest(middle, reach, turned(ALIKE)) : -1;
      [corner.a, corner.b, corner.c].forEach((point, k) => {
        const v = level[f * 3 + k];
        let light = read(normal, 3, v),
          wear = color && read(color, 4, v),
          at = uv && read(uv, 2, v);
        // What the full surface looks like there, a little inside the face.
        const inner = point.clone().lerp(middle, INSIDE);
        let face = fresh ? full.closest(inner, reach, turned(SAME)) : -1;
        if (face < 0 && base >= 0) {
          face = base;
          full.face(base).closestPointToPoint(inner, full.nearest);
        }
        if (face >= 0) {
          place.copy(full.nearest);
          const right = mix(normal, 3, face),
            stain = color && mix(color, 4, face);
          if (cosine(light, 0, right, 0) < SAME) light = right;
          if (stain?.some((n, i) => Math.abs(n - wear[i]) > STAIN))
            wear = stain;
        } else if (fresh && !own[v].some(turned(SAME)))
          light = Array.from(surface.directions.subarray(f * 3, f * 3 + 3));
        const length = Math.hypot(...light) || 1;
        light = light.map((n) => n / length);
        if (uv && base >= 0) {
          place.copy(point);
          const right = mix(uv, 2, base);
          if (
            Math.hypot(right[0] - at[0], right[1] - at[1]) >
            (0.004 + long * 0.15) * picture
          )
            at = right;
        }
        const key = [
          v,
          ...light.map((n) => Math.round(n * 32)),
          ...(wear ?? []).map((n) => Math.round(n * 64)),
          ...(at ?? []).map((n) => Math.round(n * 256)),
        ].join();
        if (!known.has(key)) {
          known.set(key, known.size);
          out.position.push(...read(position, 3, v));
          out.normal.push(...light);
          if (color) out.color.push(...wear);
          if (uv) out.uv.push(...at);
        }
        next[f * 3 + k] = known.get(key);
      });
    }
    // The order the graphics chip likes best, for triangles then vertices.
    const [order, vertices] = MeshoptEncoder.reorderMesh(next, true, false);
    for (const [name, list] of Object.entries(out)) {
      const width = list.length / known.size,
        sorted = new Float32Array(vertices * width);
      list.forEach((n, i) => {
        sorted[order[Math.floor(i / width)] * width + (i % width)] = n;
      });
      out[name] = sorted;
    }
    return { ...out, index: next, vertices };
  });
}
