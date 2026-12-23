import * as T from "three";
import { SHADE } from "./infected.js";

// What a torn limb, a lost head or a missing jaw leaves behind: rags of skin, a
// rim of fat, bundles of muscle, splintered bone. One small sheet of painted
// meat and a few shapes, made once and shared by every body.

const TILE = 144, // the cross-sections of a limb and of a neck
  STRIP = 36, // a shred of flesh and a splinter of bone, root at the bottom
  WIDTH = TILE * 2 + STRIP * 2;
const REACH = 1.4; // radii from the centre of a section to its border

const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (x, y) => {
  let h = Math.imul(x + 61, 374761393) + Math.imul(y + 17, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  const u = smoothstep(0, 1, x - i),
    v = smoothstep(0, 1, y - j);
  return mix(
    mix(hash(i, j), hash(i + 1, j), u),
    mix(hash(i, j + 1), hash(i + 1, j + 1), u),
    v,
  );
}
/** Distance to the nearest scattered point, to the second one, and its id. */
function cells(x, y) {
  let first = 9,
    second = 9,
    id = 0;
  for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++)
    for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++) {
      const u = i + hash(i, j) * 0.8 + 0.1 - x,
        v = j + hash(j + 71, i) * 0.8 + 0.1 - y,
        d = Math.sqrt(u * u + v * v);
      if (d < first) {
        second = first;
        first = d;
        id = hash(i + 5, j + 9);
      } else if (d < second) second = d;
    }
  return [first, second, id];
}

const BLOOD = [0.05, 0.0028, 0.002],
  DEEP = [0.08, 0.0065, 0.005],
  RED = [0.26, 0.026, 0.019],
  FASCIA = [0.4, 0.2, 0.16],
  FAT = [0.42, 0.25, 0.1],
  SKIN = [0.075, 0.017, 0.013],
  BONE = [0.5, 0.38, 0.23],
  VOID = [0.004, 0.0005, 0.0004];

/** One texel of flesh: colour, height and roughness, painted in layers. */
class Paint {
  constructor() {
    this.color = [0, 0, 0];
    this.height = 0;
    this.rough = 0.5;
  }
  lay(color, amount, height = this.height, rough = this.rough) {
    for (let k = 0; k < 3; k++)
      this.color[k] = mix(this.color[k], color[k], amount);
    this.height = mix(this.height, height, amount);
    this.rough = mix(this.rough, rough, amount);
  }
}

/** Bundles of muscle wrapped in pale sheaths, then fat, then the torn skin. */
function section(paint, x, y, r) {
  const fibre = noise(x * 30, y * 30),
    lump = noise(x * 9 + 3, y * 9);
  const skin = smoothstep(0.96, 1.06, r);
  if (skin < 1) {
    const [near, next, id] = cells(x * 3.6 + 9, y * 3.6 + 4);
    const sheath = 1 - smoothstep(0.02, 0.2, next - near);
    // The bundles were torn, not cut: each ends at its own height.
    paint.lay(DEEP, 1, 0.9 * id + 0.5 - near * 0.9 + fibre * 0.3, 0.75);
    paint.lay(RED, (0.1 + id * 0.4 + fibre * 0.5) * (1 - sheath * 0.8));
    paint.lay(FASCIA, sheath * smoothstep(0.5, 0.8, lump) * 0.6, 0.4, 0.7);
    const fat =
      smoothstep(0.74, 0.86, r) *
      smoothstep(0.3, 0.55, noise(x * 5 + 2, y * 5 + 7)) *
      0.9;
    if (fat > 0) {
      const [globule] = cells(x * 10, y * 10);
      paint.lay(FAT, fat * (1 - globule * 0.8), 1.1 - globule, 0.7);
    }
  }
  paint.lay(SKIN, skin * (0.7 + lump * 0.3), 0.6 + fibre * 0.12, 0.95);
}

/** Blood fills the low places and films everything else. */
function bleed(paint, x, y, amount) {
  const where = noise(x * 2.7 + 8, y * 2.7) * 0.6 + noise(x * 9, y * 9) * 0.4;
  const pool = smoothstep(
    0.42,
    0.62,
    where + (0.5 - paint.height) * 0.3 + amount,
  );
  const film = 0.35 + 0.65 * where;
  paint.color[0] *= mix(1, 0.7, film);
  paint.color[1] *= mix(1, 0.3, film);
  paint.color[2] *= mix(1, 0.28, film);
  paint.lay(BLOOD, pool * 0.9, mix(paint.height, 0.5, 0.6), 0.26);
}

function bone(paint, x, y, r, radius) {
  const spongy = noise(x * 46, y * 46);
  const ring = 1 - smoothstep(radius * 0.94, radius * 1.06, r);
  paint.lay(BONE, ring * (0.75 + spongy * 0.25), 0.8 + spongy * 0.2, 0.6);
}

function limb(x, y) {
  const paint = new Paint();
  const r = Math.hypot(x, y) + (noise(x * 3.4, y * 3.4) - 0.5) * 0.18;
  section(paint, x, y, r);
  bleed(paint, x, y, 0.02);
  // Hidden by the bone of a limb: the black of a throat.
  paint.lay(VOID, 1 - smoothstep(0.09, 0.17, r), 0, 0.9);
  return paint;
}

function neck(x, y) {
  const paint = new Paint();
  const r = Math.hypot(x, y) + (noise(x * 3.4, y * 3.4) - 0.5) * 0.14;
  section(paint, x, y, r * 0.98);
  bone(paint, x, y, Math.hypot(x, y + 0.34), 0.3);
  bleed(paint, x, y, 0);
  // The gullet, the great vessels and the windpipe stand open.
  const gullet = Math.hypot(x / 0.24, (y - 0.12) / 0.07);
  paint.lay(FASCIA, (1 - smoothstep(0.9, 1.5, gullet)) * 0.5, 0.7, 0.4);
  paint.lay(VOID, 1 - smoothstep(0.45, 0.8, gullet), 0, 0.9);
  for (const side of [-1, 1]) {
    const vessel = Math.hypot(x - side * 0.52, y - 0.2);
    paint.lay(FASCIA, (1 - smoothstep(0.09, 0.13, vessel)) * 0.7, 0.8, 0.4);
    paint.lay(VOID, 1 - smoothstep(0.05, 0.075, vessel), 0, 0.9);
  }
  paint.lay(VOID, 1 - smoothstep(0.19, 0.23, Math.hypot(x, y - 0.5)), 0, 0.9);
  return paint;
}

/** Fibres run along a shred; it is drier and darker at the tip. */
function shred(u, v) {
  const paint = new Paint();
  const fibre = noise(u * 16, v * 5),
    lump = noise(u * 3 + 7, v * 9);
  paint.lay(DEEP, 1, fibre * 0.4 + lump * 0.3, 0.75);
  paint.lay(RED, 0.1 + fibre * 0.6);
  paint.lay(FASCIA, smoothstep(0.62, 0.85, fibre) * 0.4, 0.6, 0.7);
  paint.lay(FAT, smoothstep(0.6, 0.8, lump) * 0.4 * (1 - v));
  bleed(paint, u * 2, v * 3, 0.02);
  paint.lay(BLOOD, smoothstep(0.35, 0.9, v) * 0.85, paint.height, 0.8);
  return paint;
}

/** The splinter is cleanest where it broke. */
function splinter(u, v) {
  const paint = new Paint();
  const grain = noise(u * 20, v * 3),
    crack = smoothstep(0.72, 0.86, noise(u * 9 + 3, v * 1.6));
  paint.lay(BONE, 1, 0.5 + grain * 0.3, 0.8);
  paint.lay(DEEP, crack * 0.8, 0.1, 0.6);
  paint.lay([0.24, 0.05, 0.03], 0.35 + (1 - v) * 0.45);
  bleed(paint, u * 2, v * 4 + 3, 0.1 - v * 0.2);
  return paint;
}

let material = null;
function meat() {
  if (material) return material;
  const texels = [];
  for (let j = 0; j < TILE; j++)
    for (let i = 0; i < WIDTH; i++) {
      const v = (j + 0.5) / TILE;
      if (i < TILE * 2) {
        const at = (n) => (((n % TILE) + 0.5) / TILE - 0.5) * 2 * REACH;
        texels.push((i < TILE ? limb : neck)(at(i), at(j)));
      } else {
        const u = (((i - TILE * 2) % STRIP) + 0.5) / STRIP;
        texels.push((i < TILE * 2 + STRIP ? shred : splinter)(u, v));
      }
    }
  const color = new Uint8Array(texels.length * 4),
    normal = new Uint8Array(texels.length * 4),
    rough = new Uint8Array(texels.length * 4);
  const height = (i, j) =>
    texels[
      Math.min(TILE - 1, Math.max(0, j)) * WIDTH +
        Math.min(WIDTH - 1, Math.max(0, i))
    ].height;
  texels.forEach((texel, n) => {
    const i = n % WIDTH,
      j = Math.floor(n / WIDTH);
    const slope = [
      height(i - 1, j) - height(i + 1, j),
      height(i, j - 1) - height(i, j + 1),
      0.3,
    ];
    const length = Math.hypot(...slope);
    for (let k = 0; k < 3; k++) {
      color[n * 4 + k] = 255 * Math.min(1, texel.color[k]) ** (1 / 2.2);
      normal[n * 4 + k] = 127.5 + (127.5 * slope[k]) / length;
      rough[n * 4 + k] = 255 * texel.rough;
    }
    color[n * 4 + 3] = normal[n * 4 + 3] = rough[n * 4 + 3] = 255;
  });
  const sheet = (data, space) => {
    const texture = new T.DataTexture(data, WIDTH, TILE);
    texture.colorSpace = space;
    texture.magFilter = T.LinearFilter;
    texture.minFilter = T.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  };
  material = new T.MeshPhysicalMaterial({
    name: "torn-flesh",
    color: new T.Color(SHADE, SHADE, SHADE),
    // The lamp sits beside the lens: everything thin would flash.
    specularIntensity: 0.3,
    map: sheet(color, T.SRGBColorSpace),
    normalMap: sheet(normal, T.NoColorSpace),
    roughnessMap: sheet(rough, T.NoColorSpace),
    roughness: 1,
    metalness: 0,
  });
  return material;
}

/** The painted sheets, so that they reach the GPU behind the loading screen. */
export const stumpTextures = () => {
  const { map, normalMap, roughnessMap } = meat();
  return [map, normalMap, roughnessMap];
};

const SIDES = 24;
const UNIT = Array.from({ length: SIDES }, () => ({ r: 1, y: 0 }));

/** Where the triangles of a body at rest cross a horizontal plane. */
export function sectionAt(geometry, height) {
  const { index, attributes } = geometry;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    points = [];
  for (let i = 0; i < index.count; i++) {
    const next = i % 3 === 2 ? i - 2 : i + 1;
    a.fromBufferAttribute(attributes.position, index.getX(i));
    b.fromBufferAttribute(attributes.position, index.getX(next));
    if (a.y > height !== b.y > height)
      points.push(a.clone().lerp(b, (height - a.y) / (b.y - a.y)));
  }
  return points;
}

/**
 * The edge of a cut seen along its axis (+Y of `turn`), so that the wound fits
 * the torn mesh around it: in every direction the outermost point, or the
 * `inner` one where a collar surrounds the neck.
 */
function trace(points, turn, inner) {
  const back = turn.clone().invert();
  const local = points.map((p) => p.clone().applyQuaternion(back));
  const box = new T.Box3().setFromPoints(local);
  const centre = box.getCenter(new T.Vector3());
  const found = new Array(SIDES).fill(null);
  for (const p of local) {
    p.sub(centre);
    const r = Math.hypot(p.x, p.z),
      side = (Math.atan2(p.z, p.x) / Math.PI / 2 + 1) * SIDES;
    const i = Math.round(side) % SIDES;
    if (!found[i] || r > found[i].r !== inner) found[i] = { r, y: p.y };
  }
  const known = found.flatMap((q, i) => (q ? [i] : []));
  if (known.length < 5) return null;
  const edge = found.map((q, i) => {
    if (q) return q;
    const next = known.find((k) => k > i) ?? known[0] + SIDES,
      last = known.findLast((k) => k < i) ?? known.at(-1) - SIDES;
    const a = found[(last + SIDES) % SIDES],
      b = found[next % SIDES],
      t = (i - last) / (next - last);
    return { r: mix(a.r, b.r, t), y: mix(a.y, b.y, t) };
  });
  const radius = edge.reduce((sum, q) => sum + q.r, 0) / SIDES;
  for (const q of edge) {
    q.r /= radius;
    q.y /= radius;
  }
  return { edge, radius, centre: centre.applyQuaternion(turn) };
}

/** A shape in units of the wound's radius, +Y pointing at what was lost. */
class Shape {
  /** `fall` is where gravity pulls while the body stands at rest. */
  constructor(edge, fall, seed) {
    this.edge = edge;
    this.fall = fall;
    this.seed = seed;
    this.positions = [];
    this.uvs = [];
    this.indices = [];
  }
  /** Skin between successive rings of [x, y, z, u, v]. */
  loft(rings) {
    const n = rings[0].length;
    let a = this.positions.length / 3;
    for (const [x, y, z, u, v] of rings.flat()) {
      this.positions.push(x, y, z);
      this.uvs.push(u, v);
    }
    for (let k = 1; k < rings.length; k++, a += n)
      for (let i = 0; i < n; i++) {
        const b = a + ((i + 1) % n);
        this.indices.push(a + i, a + i + n, b, b, a + i + n, b + n);
      }
  }

  /**
   * The raw face of the cut, from inside the skin over the torn rim to the
   * middle. `tile` 0 is a limb, 1 a neck; `deep` hollows it out; `torn` says
   * how much the rim is frayed at an angle.
   */
  face({ tile = 0, deep = 0, torn }) {
    // Radius, height, how far the rags lift it, radius on the painted section.
    const profile = [
      [0.86, -0.4, 0, 1.4],
      [1.02, -0.16, 0, 1.35],
      [1.08, 0.0, 0.5, 1.25],
      [1.05, 0.05, 1, 1.12],
      [0.92, 0.0, 0.45, 0.95],
      [0.76, -0.08, 0, 0.76],
      [0.55, -0.12, 0, 0.55],
      [0.34, -0.13, 0, 0.34],
      [0.15, -0.14, 0, 0.15],
      [0.01, -0.14, 0, 0.01],
    ];
    const { edge, fall, seed } = this;
    const fray = edge.map((_, i) => {
      const tongue = noise(i * 0.6, seed * 7);
      return smoothstep(0.35, 0.8, tongue) * (0.2 + hash(i, seed)) * 0.6;
    });
    this.loft(
      profile.map(([r, y, lift, paint]) =>
        around(SIDES, (a, i) => {
          const loose = torn(a),
            rag = fray[i] * loose * lift;
          const inside = 1 - smoothstep(0.6, 0.95, r);
          const reach =
              (r > 1 ? mix(0.96, r, loose) : r) * edge[i].r + rag * 0.3,
            sag = rag * 0.5;
          const lump =
            (noise(Math.cos(a) * r * 3 + seed, Math.sin(a) * r * 3) - 0.5) *
            0.4;
          // The deeper into a hollow, the closer to its black middle.
          const at = (paint * mix(1, deep ? 0.7 : 1, inside)) / REACH / 2;
          return [
            Math.cos(a) * reach + fall.x * sag,
            y +
              rag * 0.7 +
              fall.y * sag +
              edge[i].y * smoothstep(0, 1, r) +
              (lump - deep * (1 - r * r)) * inside,
            Math.sin(a) * reach + fall.z * sag,
            (TILE * (tile + 0.5 + Math.cos(a) * at)) / WIDTH,
            0.5 + Math.sin(a) * at,
          ];
        }),
      ),
    );
  }

  /** A broken tube standing in the wound: a bone, or the windpipe. */
  tube({ x = 0, y = 0, z = 0, r, wall, height, jag, kind = 1 }) {
    const n = 9;
    const tip = Array.from(
      { length: n },
      (_, i) => hash(i, this.seed + 40 + x * 9) * jag,
    );
    const ring = (radius, up, broken, v) =>
      around(n, (a, i) => [
        x + Math.cos(a) * radius,
        y + up + tip[i] * broken,
        z + Math.sin(a) * radius,
        ...strip(kind, i, n, v),
      ]);
    this.loft([
      ring(r * 1.3, -0.3, 0, 0),
      ring(r, height * 0.5, 0.1, 0.5),
      ring(r * 0.92, height, 1, 0.98),
      ring(r - wall, height * 0.9, 0.85, 0.7),
      ring((r - wall) * 0.9, height * 0.2, 0, 0.02),
      ring(0.01, height * 0.1, 0, 0),
    ]);
  }

  /** A shred of skin and tendon hanging out of the rim. */
  rag(id, a = hash(id, 3) * Math.PI * 2) {
    const length = 0.25 + hash(id, 4) ** 2 * 0.9,
      width = 0.05 + hash(id, 5) * 0.12;
    const side = Math.round((a / Math.PI / 2 + 1) * SIDES) % SIDES,
      { r, y } = this.edge[side],
      { fall } = this;
    this.loft(
      [0, 0.3, 0.6, 0.9, 1].map((t) => {
        const out = r * 0.95 + 0.3 * t + (hash(id, 6) - 0.4) * 0.5 * t * t,
          turn = a + (hash(id, 7) - 0.5) * 0.9 * t * t;
        const w =
            width *
            (t < 1 ? 1 - 0.55 * t : 0) *
            (0.7 + 0.6 * hash(id, Math.round(t * 20))),
          sag = length * t * t * 0.9;
        return [
          [-1, 0],
          [0, 0.4],
          [1, 0],
          [0, -0.4],
        ].map(([s, d], i) => [
          Math.cos(turn) * out -
            Math.sin(a) * w * s +
            Math.cos(a) * w * d +
            fall.x * sag,
          y + length * t * (1 - 0.5 * t) - 0.08 + fall.y * sag,
          Math.sin(turn) * out +
            Math.cos(a) * w * s +
            Math.sin(a) * w * d +
            fall.z * sag,
          ...strip(0, i, 4, t),
        ]);
      }),
    );
  }

  /** Held by its root alone, the tongue falls over the edge of the hole. */
  tongue(side) {
    // Sideways, out of the hole, down; half width and half thickness.
    const path = [
      [0, -0.95, 0.0, 0.3, 0.2],
      [0, -0.55, 0.2, 0.36, 0.18],
      [0.03, -0.1, 0.42, 0.37, 0.16],
      [0.1, 0.2, 0.8, 0.34, 0.14],
      [0.17, 0.26, 1.25, 0.27, 0.11],
      [0.22, 0.2, 1.6, 0.16, 0.08],
      [0.23, 0.17, 1.72, 0.02, 0.02],
    ];
    const n = 8;
    this.loft(
      path.map(([x, y, z, wide, thick], k) => {
        const [, ay, az] = path[Math.max(0, k - 1)],
          [, by, bz] = path[Math.min(path.length - 1, k + 1)];
        const length = Math.hypot(by - ay, bz - az);
        return around(n, (a, i) => [
          side * x + Math.cos(a) * wide,
          y - (Math.sin(a) * thick * (bz - az)) / length,
          z + (Math.sin(a) * thick * (by - ay)) / length,
          ...strip(0, i, n, (k / path.length) * 0.8 + 0.1),
        ]);
      }),
    );
  }

  build() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(this.positions, 3),
    );
    geometry.setAttribute("uv", new T.Float32BufferAttribute(this.uvs, 2));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}

const around = (n, point) =>
  Array.from({ length: n }, (_, i) => point((i / n) * Math.PI * 2, i));
/** A strip of the sheet is laid twice around, mirrored, to hide its seam. */
const strip = (kind, i, n, v) => [
  (TILE * 2 + STRIP * (kind + 0.06 + 0.88 * Math.abs(1 - (2 * i) / n))) / WIDTH,
  0.02 + 0.96 * v,
];

const MODELS = {
  limb(shape) {
    shape.face({ torn: () => 0.75 });
    shape.tube({ x: 0.06, r: 0.2, wall: 0.07, height: 0.3, jag: 0.6 });
    for (let i = 0; i < 5; i++) shape.rag(shape.seed * 10 + i);
  },
  neck(shape) {
    shape.face({ tile: 1, torn: () => 0.7 });
    shape.tube({
      z: 0.5,
      r: 0.25,
      wall: 0.06,
      height: 0.14,
      jag: 0.25,
      kind: 0,
    });
    shape.tube({
      x: 0.03,
      z: -0.34,
      r: 0.25,
      wall: 0.15,
      height: 0.16,
      jag: 0.5,
    });
    for (let i = 0; i < 5; i++) shape.rag(shape.seed * 10 + i);
  },
  // Seen from the front, +Z being the chin: nothing is torn under the palate.
  maw(shape) {
    shape.face({
      deep: 0.8,
      torn: (a) => smoothstep(-0.35, 0.3, Math.sin(a)),
    });
    for (const x of [-0.62, 0.6])
      shape.tube({
        x,
        y: -0.35,
        z: 0.1,
        r: 0.13,
        wall: 0.05,
        height: 0.2,
        jag: 0.6,
      });
    shape.tongue(shape.seed % 2 ? 1 : -1);
    for (let i = 0; i < 4; i++) shape.rag(shape.seed * 10 + i, 0.3 + i * 0.85);
  },
};

const fitted = new WeakMap(),
  round = new Map();
function modelOf(kind, { points, radius, down }, turn) {
  const known = points ? fitted.get(points) : round.get(kind);
  if (known) return known;
  const cut = (points && trace(points, turn, kind === "neck")) || {
    edge: UNIT,
    radius,
  };
  const fall = new T.Vector3();
  if (down) fall.copy(down).applyQuaternion(turn.clone().invert());
  const shape = new Shape(cut.edge, fall, Math.floor(cut.radius * 9973) % 97);
  MODELS[kind](shape);
  const model = { ...cut, geometry: shape.build() };
  if (points) fitted.set(points, model);
  else round.set(kind, model);
  return model;
}

/**
 * A torn end: a "limb", a "neck" or the "maw" under a missing jaw. `rim` holds
 * the points of the cut, or only a `local` centre and a `radius`, and the way
 * `down` on a body at rest. `turn` points +Y at what was lost and +Z at the
 * front, or at the chin for the maw.
 */
export function stumpMesh(kind, rim, turn = new T.Quaternion()) {
  const { geometry, centre, radius } = modelOf(kind, rim, turn);
  const mesh = new T.Mesh(geometry, meat());
  mesh.quaternion.copy(turn);
  mesh.scale.setScalar(centre ? radius : rim.radius);
  mesh.position.copy(centre || rim.local || mesh.position);
  mesh.castShadow = true;
  return mesh;
}
