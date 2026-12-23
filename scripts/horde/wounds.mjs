// Openings in a body: the skin or the cloth is really cut, and what lies
// under it is new geometry with its own room in the texture atlas.
import { createNoise, smoothstep, clamp01, mix } from "./noise.mjs";
import {
  add,
  clip,
  concat,
  dot,
  smoothNormals,
  sub,
  subdivide,
  vertexCount,
} from "./geometry.mjs";
import { FLESH, frame } from "./sculpt.mjs";

const at3 = (data, i) => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];

/**
 * Local coordinates of a wound: a across, b up (c: from its bent axis), h out,
 * and r, which is 1 on its ragged border. r depends on a and b only: whatever
 * happens at the bottom stays under the same piece of the border.
 */
function local(wound, noise) {
  const [x, y, z] = frame(wound.normal);
  const roll = wound.roll || 0,
    c = Math.cos(roll),
    s = Math.sin(roll);
  const X = add(
      x.map((v) => v * c),
      y,
      s,
    ),
    Y = add(
      y.map((v) => v * c),
      x,
      -s,
    );
  const ragged = wound.ragged ?? 0.3,
    f = (wound.grain ?? 2.2) / Math.min(...wound.size);
  return (p) => {
    const d = sub(p, wound.at);
    const a = dot(d, X),
      b = dot(d, Y),
      h = dot(d, z);
    // Bend the axis: no wound is an ellipse.
    const bent = b - (wound.bend ?? 0) * a * a;
    const r = Math.hypot(a / wound.size[0], bent / wound.size[1]);
    const edge =
      noise.fbm(a * f, b * f, 3.7, 3) * ragged * 1.6 +
      noise.noise(a * f * 3.3, b * f * 3.3, 9.1) * ragged * 0.4;
    return {
      a,
      b,
      c: bent,
      h,
      r: r + edge * smoothstep(0.3, 0.9, r),
      axes: [X, Y, z],
    };
  };
}

/**
 * Cut a wound open and return the new mesh. A wound is { at, normal, size:
 * [w, h] (half axes, metres), depth, kind, part, texels: [w, h] } and may be
 *   through it opens into the mouth, which shows its back;
 *   flat    what stood out (a nose, an ear) is gone, down to the plane of `at`;
 *   teeth   { line, gap, size, jaw } two rows of them, on both sides of
 *           line = 0; `jaw` is how far the lower one follows the jaw.
 * It gains `where`, its local coordinates, for the painters. `joints` are the
 * indices of the bones { head, jaw }.
 */
export function openWound(mesh, wound, index, seed, joints) {
  const noise = createNoise(seed + 71 * (index + 1));
  const where = (wound.where = local(wound, noise));
  const { part } = wound;
  const reach = wound.reach ?? Math.max(...wound.size) * 0.9;
  const inside = (p, n) => {
    const q = where(p);
    if (q.h > reach || q.h < -(wound.under ?? reach)) return null;
    return wound.flat || dot(n, q.axes[2]) > -0.1 ? q : null;
  };
  const small = Math.min(...wound.size) / (wound.detail ?? 4);
  for (let pass = 0; pass < 3; pass++) {
    const p = mesh.positions;
    const before = vertexCount(mesh);
    mesh = subdivide(
      mesh,
      (centre, a, b, c) => {
        if (mesh.part[a] !== part) return false;
        const q = inside(centre, at3(mesh.normals, a));
        if (!q || q.r > 1.3) return false;
        const edge = Math.max(
          Math.hypot(...sub(at3(p, a), at3(p, b))),
          Math.hypot(...sub(at3(p, b), at3(p, c))),
          Math.hypot(...sub(at3(p, c), at3(p, a))),
        );
        // The torn border needs the vertices, not the bottom.
        return edge > small * (Math.abs(q.r - 1) < 0.2 ? 2.6 : 6);
      },
      0.6,
    );
    if (vertexCount(mesh) === before) break;
  }
  const field = (p, i) => {
    if (mesh.part[i] !== part) return 1;
    const q = inside(p, at3(mesh.normals, i));
    return q ? q.r - 1 : 1;
  };
  const outer = clip(mesh, field);
  const inner = clip(mesh, (p, i) => -field(p, i));
  if (!inner.indices.length) return mesh;

  // The border swells and curls outwards.
  const lift = wound.lift ?? 0.0014;
  const swell = (p, n, share) => {
    const curl = clamp01(0.5 + noise.noise(...p.map((v) => v * 90)));
    return add(p, n, lift * share * (0.45 + 0.9 * curl));
  };
  // Where each point of the skin went: the bottom has to hold on to its edge,
  // or one looks through the body between the two.
  const edge = new Map();
  for (let i = 0; i < vertexCount(outer); i++) {
    if (outer.part[i] !== part) continue;
    const p = at3(outer.positions, i),
      n = at3(outer.normals, i);
    const q = inside(p, n);
    const moved = q ? swell(p, n, 1 - smoothstep(1, 1.5, q.r)) : p;
    outer.positions.set(moved, i * 3);
    edge.set(p.join(), moved);
  }
  const floor = bottom(
    wound.teeth ? hinge(inner, wound, joints) : inner,
    wound,
    { noise, swell, edge },
  );
  floor.part.fill(FLESH + index);
  return concat([outer, floor]);
}

/**
 * The rows of teeth belong to two bones: the bottom is cut along the gap
 * between them, then held to the skull above it and to the jaw below, so that
 * an opening mouth widens the gap instead of stretching the teeth.
 */
function hinge(piece, { where, teeth }, { head, jaw }) {
  const { line, gap, jaw: follow = 1 } = teeth;
  const up = (p) => line(where(p));
  const rows = concat([
    clip(piece, (p) => up(p) - gap),
    clip(
      clip(piece, (p) => gap - up(p)),
      (p) => up(p) + gap,
    ),
    clip(piece, (p) => -gap - up(p)),
  ]);
  for (let i = 0; i < vertexCount(rows); i++) {
    const p = at3(rows.positions, i);
    // The border keeps moving with the skin around it.
    const hold = smoothstep(0, 0.2, 1 - where(p).r),
      upper = 1 - follow * (1 - clamp01((up(p) + gap) / (2 * gap)));
    const share = new Map([
      [head, hold * upper],
      [jaw, hold * (1 - upper)],
    ]);
    for (let k = 0; k < 4; k++) {
      const j = rows.joints[i * 4 + k];
      share.set(j, (share.get(j) || 0) + rows.weights[i * 4 + k] * (1 - hold));
    }
    const top = [...share].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = top.reduce((sum, [, w]) => sum + w, 0);
    for (let k = 0; k < 4; k++) {
      rows.joints[i * 4 + k] = top[k]?.[0] ?? 0;
      rows.weights[i * 4 + k] = (top[k]?.[1] ?? 0) / total;
    }
  }
  return rows;
}

/** The piece that was cut out becomes the bottom of the wound. */
function bottom(piece, wound, { noise, swell, edge }) {
  const { where, size } = wound;
  for (let i = 0; i < vertexCount(piece); i++) {
    const p = at3(piece.positions, i),
      q = where(p),
      z = q.axes[2],
      n = at3(piece.normals, i);
    const w = smoothstep(0, wound.wall ?? 0.3, 1 - q.r);
    const lumps = noise.fbm(p[0] * 45, p[1] * 45, p[2] * 45, 2) * 0.32;
    const profile = wound.profile
      ? wound.profile(q.a / size[0], q.b / size[1])
      : 1;
    const down = wound.depth * w * (1 + lumps) * profile;
    const sunk = p.map((v, c) =>
      wound.flat
        ? v - z[c] * (q.h * smoothstep(0, 0.35, 1 - q.r) + down)
        : v - mix(n[c], z[c], wound.teeth ? 1 : 0.7) * down,
    );
    piece.positions.set(
      edge.get(p.join()) || swell(sunk, n, smoothstep(0.7, 1, q.r)),
      i * 3,
    );
    piece.uvs[i * 2] = 0.5 + q.a / (size[0] * 2.8);
    piece.uvs[i * 2 + 1] = 0.5 - q.b / (size[1] * 2.8);
  }
  piece.normals = smoothNormals(piece);
  return piece;
}
