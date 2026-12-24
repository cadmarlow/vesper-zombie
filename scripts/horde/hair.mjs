// Hair of the dead: whatever is left of it hangs in greasy, matted locks.
// The avatar's own cards are flattened and soiled; new cards grow from the
// painted scalp, so bald patches stay bald.
import { clamp01, createNoise, mix, smoothstep } from "./noise.mjs";
import {
  add,
  cross,
  distance,
  dot,
  normalize,
  pickTriangles,
  sub,
  Surface,
} from "./geometry.mjs";
import { LINEAR, luma, srgb, toSrgb } from "./pixels.mjs";
import { BODY, GEAR, SKIN } from "./sculpt.mjs";

const SIZE = 512, // each half of the sheet: old cards left, new locks right
  TILES = 8;

/** The texture of the hair material: 1024 x 512, colour and coverage. */
export function zombifyHair(source, style) {
  const width = SIZE * 2,
    height = SIZE;
  const data = new Uint8Array(width * height * 4);
  const noise = createNoise(style.seed + 77);
  const base = srgb(...style.hair.color);
  const put = (x, y, shade, alpha) => {
    const o = (y * width + x) * 4;
    for (let k = 0; k < 3; k++)
      data[o + k] = Math.round(toSrgb(base[k] * shade) * 255);
    data[o + 3] = Math.round(clamp01(alpha) * 255);
  };
  let mean = 0,
    covered = 0;
  if (source)
    for (let i = 0; i < SIZE * SIZE; i++)
      if (source.data[i * 4 + 3] > 128) {
        mean += luma(...[0, 1, 2].map((k) => LINEAR[source.data[i * 4 + k]]));
        covered++;
      }
  mean = covered ? mean / covered : 1;
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      if (!source) {
        put(x, y, 1, 0);
        continue;
      }
      const i = (y * SIZE + x) * 4;
      const l =
        luma(...[0, 1, 2].map((k) => LINEAR[source.data[i + k]])) / mean;
      const dirt = noise.fbm(x * 0.03, y * 0.03, 1, 3);
      const gap = smoothstep(0.1, 0.45, noise.fbm(x * 0.09, y * 0.09, 5, 2));
      put(
        x,
        y,
        mix(1, Math.min(2.2, l), 0.75) * (0.8 + dirt * 0.7),
        (source.data[i + 3] / 255) * (1 - gap * style.hair.thin),
      );
    }
  locks(noise, (x, y, shade, cover) => {
    const crust = noise.fbm(x * 0.05, y * 0.02, 9, 3);
    put(x + SIZE, y, shade ** 1.3 * (0.8 + crust * 0.7), cover);
  });
  // Colour under the transparent texels, or filtering would draw halos.
  return { data: bleed(data, width, height), width, height };
}

/**
 * The new locks, root at the top. Tiles 0 to 3 are short tufts clotted into
 * points, 4 and 5 wet locks, 6 and 7 a few strands stuck together.
 */
function locks({ random }, put) {
  const shade = new Float32Array(SIZE * SIZE),
    cover = new Float32Array(SIZE * SIZE);
  const w = SIZE / TILES;
  for (let tile = 0; tile < TILES; tile++) {
    const tuft = tile < 4,
      loose = tile > 5;
    const count = tuft ? 4 + (tile % 3) : loose ? 2 + (tile % 2) : 3;
    // Loose strands stick to each other half way down.
    const meet = w * (0.4 + 0.2 * random());
    const tips = Array.from({ length: count }, (_, i) => ({
      x:
        w * (0.1 + (0.8 * (i + 0.5)) / count) +
        (random() - 0.5) * (loose ? 22 : 7),
      end: tuft
        ? 0.45 + random() * 0.53
        : (loose && i ? 0.45 : 0.72) + random() * 0.27,
      wave: 2 + random() * 5,
      phase: random() * 6,
      f: 5 + random() * 9,
    }));
    const strands = tuft ? 150 : loose ? 46 : 110;
    for (let s = 0; s < strands; s++) {
      // Loose strands leave the skin together: spread out they would be too thin
      // to be drawn, and the hair would seem to start further down.
      const root = loose
        ? tips[s % count].x + (random() - 0.5) * w * 0.22
        : w / 2 + (random() - 0.5) * (w - 8);
      // No straight upper edge: the hair starts where it grows.
      const start = SIZE * (tuft ? 0.14 * random() ** 1.6 : 0);
      const tip = tips.reduce((a, b) =>
        Math.abs(a.x - root) < Math.abs(b.x - root) ? a : b,
      );
      const stray = random() < (loose ? 0.05 : 0.14) ? 14 : 2.6;
      const off = (random() - 0.5) * stray,
        end = tip.end * (0.55 + 0.45 * random() ** 0.6),
        light = 0.35 + random() ** 2 * 1.6,
        thick = (loose ? 1.5 : 0.6) + random() * 0.6;
      for (let y = Math.floor(start); y < SIZE * end; y++) {
        const v = y / SIZE;
        const goal = loose ? mix(tip.x, meet, smoothstep(0.15, 0.6, v)) : tip.x;
        const x =
          mix(
            root,
            goal + off,
            smoothstep(-0.25, tuft ? 0.8 : loose ? 0.3 : 0.55, v / tip.end),
          ) +
          Math.sin(v * tip.f + tip.phase + s * 0.02) * tip.wave * v +
          Math.sin(v * 41 + s) * 0.5;
        const r = thick * (1 - 0.5 * (v / end));
        for (let i = Math.floor(x - 2); i <= x + 2; i++) {
          if (i < 1 || i >= w - 1) continue;
          const a = clamp01(r + 0.5 - Math.abs(i + 0.5 - x));
          if (a <= 0) continue;
          const o = y * SIZE + tile * w + i;
          // It is dark between the roots.
          const deep = mix(0.4, 1, smoothstep(0, 0.4, v));
          shade[o] = mix(shade[o], light * deep * (0.55 + 0.45 * a), a);
          cover[o] = Math.max(cover[o], a);
        }
      }
    }
  }
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const o = y * SIZE + x;
      put(x, y, shade[o] || 0.5, cover[o] * 1.35);
    }
}

/** Spread the colour of covered texels into the transparent ones. */
function bleed(data, width, height) {
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (data[o + 3] > 8) continue;
      for (const d of [1, 2, 4, 7, 11]) {
        const near = [
          o - d * 4,
          o + d * 4,
          o - d * width * 4,
          o + d * width * 4,
        ];
        const q = near.find(
          (i) => i >= 0 && i < data.length && data[i + 3] > 40,
        );
        if (q === undefined) continue;
        data.copyWithin(o, q, q + 3);
        break;
      }
    }
  return data;
}

/** Cards of every level of detail; null where the body goes without. */
export function growHair({ mesh, hair, at, style, map, layers }) {
  // Locks lie on the outside of the body, never on the lining of the mouth.
  const surface = new Surface(
    pickTriangles(
      mesh,
      (t, a) => [BODY, SKIN].includes(mesh.part[a]) || mesh.part[a] >= GEAR,
    ),
  );
  const noise = createNoise(style.seed + 5);
  const own = hair && style.hair.keep ? matt(hair, surface, style.hair) : null;
  const locks = style.hair.locks
    ? cards({ surface, mesh, at, style, map, layers, noise })
    : [];
  const share = (part, widen) =>
    assemble(
      locks.filter((_, i) => i % 20 < part * 20),
      widen,
    );
  const join = (a, b) => (a && b ? merge(a, b) : a || b);
  return {
    full: join(own, share(1, 1)),
    lite: join(own, share(0.45, 1.6)),
    far: null,
  };
}

/** Press the old cards towards the skull and let them droop. */
function matt(hair, surface, { flat }) {
  const p = hair.positions,
    m = hair.normals;
  for (let i = 0; i < p.length; i += 3) {
    const q = [p[i], p[i + 1], p[i + 2]];
    const hit = surface.closest(q, 0.12);
    if (!hit) continue;
    const n = surface.normalAt(hit);
    // They are lit like the head under them, whichever way they faced.
    const own = [m[i], m[i + 1], m[i + 2]];
    const lit = normalize(add(n, own, dot(own, n) < 0 ? -0.6 : 0.6));
    for (let k = 0; k < 3; k++) m[i + k] = lit[k];
    const d = sub(q, hit.point);
    const height = dot(d, n);
    if (height < 0.003) continue;
    const keep = mix(height, 0.004, flat);
    for (let k = 0; k < 3; k++) p[i + k] += n[k] * (keep - height);
    p[i + 1] -= (height - keep) * 0.35;
  }
  for (let i = 0; i < hair.uvs.length; i += 2) hair.uvs[i] *= 0.5;
  hair.indices = singled(hair);
  return hair;
}

/**
 * Avatars carry every card twice, back to back. The hair material shows both
 * sides by itself: two copies would fight for the same pixels, one of them lit
 * from behind the head. Keep one, wound the way its normals point.
 */
function singled({ positions, normals, indices }) {
  const at = (list, i) => list.slice(i * 3, i * 3 + 3);
  const seen = new Set();
  const out = [];
  for (let k = 0; k < indices.length; k += 3) {
    const [a, b, c] = [indices[k], indices[k + 1], indices[k + 2]];
    const [p, q, r] = [a, b, c].map((i) => at(positions, i));
    const key = [p, q, r]
      .map((v) => Array.from(v, (x) => Math.round(x * 2000)).join())
      .sort()
      .join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    const face = cross(sub(q, p), sub(r, p));
    const lit = add(add(at(normals, a), at(normals, b)), at(normals, c));
    out.push(a, ...(dot(face, lit) < 0 ? [c, b] : [b, c]));
  }
  return out;
}

function cards({ surface, mesh, at, style, map, layers, noise }) {
  const {
    locks: count,
    length,
    width,
    comb,
    fringe,
    lift,
    curl,
    clump,
  } = style.hair;
  const { random } = noise;
  const roots = [],
    candidates = [];
  const p = map.position;
  for (let o = 0; o < map.tri.length; o += 11)
    if (map.covered[o] && map.part[o] === SKIN && layers.hair[o] > 0.7)
      candidates.push(o);
  if (!candidates.length) return [];
  // Even spacing: the best of a few candidates every time.
  while (roots.length < count) {
    let best = null,
      gap = -1;
    for (let i = 0; i < 9; i++) {
      const o = candidates[Math.floor(random() * candidates.length)];
      const q = [p[o * 3], p[o * 3 + 1], p[o * 3 + 2]];
      const d = roots.reduce((m, r) => Math.min(m, distance(r, q)), 1);
      if (d > gap) [best, gap] = [q, d];
    }
    roots.push(best);
  }
  const crown = [0, at.left.eye[1] + 0.085 * at.unit, at.head[2] - 0.035];
  const hairline = (root) =>
    root[2] - at.head[2] > 0.042 && root[1] - at.left.eye[1] < 0.1 * at.unit;
  const grow = (root) => {
    const hit = surface.closest(root, 0.02) || {
      point: root,
      t: 0,
      bary: [1, 0, 0],
    };
    const n = surface.normalAt(hit);
    const fall = random();
    const size = mix(length[0], length[1], fall ** 1.4);
    // A short tuft there would lie on the forehead like a dash.
    if (size < 0.085 && hairline(root)) return null;
    const segments = size > 0.09 ? 6 : size > 0.05 ? 3 : 2;
    // Grease keeps the front pushed back, unless it hangs over the face.
    const front =
      smoothstep(0.02, 0.06, root[2] - at.head[2]) *
      (random() < fringe ? 0 : 1);
    const spread = (random() - 0.5) * 0.8;
    const sweep = [
      mix(comb[0], comb[0] * 0.5, front) + spread,
      mix(comb[1], 0.35, front),
      mix(comb[2], -1.1, front) + (random() - 0.5) * 0.8,
    ];
    let dir = normalize(
      add(
        add(sweep, normalize(sub(root, crown)), mix(0.9, 0.1, front)),
        n,
        lift * (0.5 + random()),
      ),
    );
    // Long hair hangs, stubble stands.
    const weight = mix(0.2, 1, smoothstep(0.02, 0.09, size));
    const step = size / segments;
    const spine = [hit.point];
    for (let k = 0; k < segments; k++) {
      const last = spine[spine.length - 1];
      dir = normalize(
        add(
          dir,
          [
            (random() - 0.5) * curl,
            weight * (-0.55 - 0.5 * (k / segments)),
            (random() - 0.5) * curl,
          ],
          Math.min(1, step / 0.03),
        ),
      );
      let q = add(last, dir, step);
      const near = surface.closest(q, 0.05);
      if (near) {
        const m = surface.normalAt(near);
        const depth = dot(sub(q, near.point), m);
        const clear = 0.0022 + 0.002 * random();
        if (depth < clear) q = add(q, m, clear - depth);
      }
      dir = normalize(sub(q, last));
      spine.push(q);
    }
    // Leaning on the skin made kinks.
    for (let pass = 0; pass < 3; pass++)
      for (let k = 1; k < segments; k++)
        spine[k] = spine[k].map(
          (v, c) => (v * 2 + spine[k - 1][c] + spine[k + 1][c]) / 4,
        );
    rise(surface, spine);
    // Follow the bones of the skin under the root.
    const corner = hit.bary.indexOf(Math.max(...hit.bary));
    const v = mesh.indices[hit.t * 3 + corner];
    return {
      spine,
      normal: n,
      width: width * (0.6 + 0.8 * random()),
      tile: pickTile(random(), size),
      from: 0,
      flip: random() < 0.5,
      joints: mesh.joints.slice(v * 4, v * 4 + 4),
      weights: mesh.weights.slice(v * 4, v * 4 + 4),
    };
  };
  const locks = roots.map(grow).filter(Boolean);
  // Filth clots them: every lock leans towards the leader next to it.
  const leaders = locks.filter(
    (lock, i) => i % 5 === 0 && lock.spine.length > 4,
  );
  for (const lock of locks) {
    if (leaders.includes(lock) || !leaders.length) continue;
    const root = lock.spine[0];
    const leader = leaders.reduce((a, b) =>
      distance(a.spine[0], root) < distance(b.spine[0], root) ? a : b,
    );
    if (distance(leader.spine[0], root) > 0.05) continue;
    lock.spine = lock.spine.map((q, k) => {
      const t = k / (lock.spine.length - 1);
      const goal = leader.spine[Math.min(leader.spine.length - 1, k)];
      return q.map((v, c) => mix(v, goal[c], clump * smoothstep(0.1, 1, t)));
    });
    rise(surface, lock.spine);
  }
  return locks;
}

/**
 * Keep a lock above the skin, between its joints as well: a straight segment
 * cuts through a curved forehead, and the hair would start in the middle of it.
 */
function rise(surface, spine) {
  for (let k = 1; k < spine.length; k++)
    for (const t of [0.35, 0.7, 1]) {
      const q = spine[k].map((v, c) => mix(spine[k - 1][c], v, t));
      const near = surface.closest(q, 0.03);
      if (!near) continue;
      const n = surface.normalAt(near);
      const missing = 0.0018 - dot(sub(q, near.point), n);
      if (missing <= 0) continue;
      if (k > 1) spine[k - 1] = add(spine[k - 1], n, missing);
      spine[k] = add(spine[k], n, missing);
    }
}

/** Mats for the short ones, locks and loose strands for the long ones. */
const pickTile = (r, size) =>
  size < 0.07
    ? Math.floor(r * 4.6)
    : r < 0.35
      ? Math.floor(r * 11.4)
      : 4 + Math.floor(((r - 0.35) / 0.65) * 4);

function assemble(locks, widen) {
  if (!locks.length) return null;
  const out = {
    positions: [],
    normals: [],
    uvs: [],
    joints: [],
    weights: [],
    indices: [],
  };
  for (const lock of locks) {
    const { spine, normal } = lock;
    const last = spine.length - 1;
    const base = out.positions.length / 3;
    spine.forEach((q, k) => {
      const along = normalize(
        sub(spine[Math.min(last, k + 1)], spine[Math.max(0, k - 1)]),
      );
      const side = normalize(cross(along, normal));
      const half = (lock.width * widen * (1 - 0.25 * (k / last))) / 2;
      // Shade it like the mass of hair, not like a sheet of paper.
      const n = normalize(add(cross(side, along), normal, 0.9));
      for (const s of [-1, 1]) {
        out.positions.push(...add(q, side, half * s));
        out.normals.push(...normalize(add(n, side, 0.45 * s)));
        const t = s > 0 === lock.flip ? 0.02 : 0.98;
        out.uvs.push(
          0.5 + (lock.tile + t) / TILES / 2,
          mix(lock.from, 0.99, k / last),
        );
        out.joints.push(...lock.joints);
        out.weights.push(...lock.weights);
      }
      if (k < last) {
        const a = base + k * 2;
        out.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
  }
  return out;
}

function merge(a, b) {
  const count = a.positions.length / 3;
  const join = (key) => [...a[key], ...b[key]];
  return {
    positions: join("positions"),
    normals: join("normals"),
    uvs: join("uvs"),
    joints: join("joints"),
    weights: join("weights"),
    indices: [...a.indices, ...Array.from(b.indices, (i) => i + count)],
  };
}
