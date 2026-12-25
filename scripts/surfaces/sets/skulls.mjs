// The four skulls of the ossuary, each unrolled from its heart onto a quarter
// of the sheet (see portraits() in sculpt.mjs). The mesh that wears this keeps
// the normals of a ball round that heart; everything else is in the picture.
import { SIGHT, portraits } from "../sculpt.mjs";
import { clamp, mix, step } from "../sheet.mjs";
import { normals } from "../bake.mjs";
import { patchwork, scan } from "../scan.mjs";

/** At the brow, a millimetre of bone is about a millimetre of sheet. */
export const metres = 0.64;
/** The heights that shape the meshes (scripts/decor/remains). */
export const relief = { file: "../decor/remains/skulls.png", deep: 72 };
const INNER = 38;

export default async function skulls(s) {
  const { w } = s,
    cell = w / 2,
    seen = await portraits(cell);
  const wave = s.fbm(120, { octaves: 5, seed: 21 }),
    mid = s.fbm(30, { octaves: 6, seed: 22, gain: 0.56 }),
    rag = s.fbm(6, { octaves: 5, seed: 23, gain: 0.6 }),
    fine = s.fbm(1.8, { octaves: 2, seed: 24, gain: 0.7 });
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.34,
    patch: 70,
    even: 120,
    seed: 5,
  });
  const soil = patchwork(s, await scan("concrete"), {
    scale: 0.32,
    patch: 64,
    crop: [0, 0, 1024, 730],
    even: 90,
    seed: 6,
  });
  const sponge = s.cells(1.25, { seed: 25, jitter: 1 }),
    pore = s.cells(3.4, { seed: 26, jitter: 1 }),
    split = s.fracture(46, { seed: 27, wobble: 0.24, spread: 1.3 });
  const rank = s.rank(s.field((i) => mid[i] + 0.4 * wave[i] + 0.3 * rag[i]));

  const height = s.field(),
    detail = s.field(),
    rough = s.field(),
    ao = s.field(),
    color = [s.field(), s.field(), s.field()],
    base = [s.field(), s.field(), s.field()];
  // Tea, ash, old ivory, umber.
  const palette = [
    [0.345, 0.262, 0.17],
    [0.3, 0.245, 0.18],
    [0.395, 0.318, 0.215],
    [0.272, 0.196, 0.122],
  ];
  seen.forEach((p, k) => {
    const x0 = (k % 2) * cell,
      y0 = (k >> 1) * cell,
      half = cell / 2;
    for (let y = 0, j = 0; y < cell; y++)
      for (let x = 0; x < cell; x++, j++) {
        const i = (y0 + y) * w + x0 + x,
          dx = x + 0.5 - half,
          dy = y + 0.5 - half;
        height[i] = Math.max(INNER, p.far[j] * 10);
        ao[i] = p.open[j];
        // From the skull's own axes to those the shader finds on that ball.
        const angle = Math.min(2.8, (Math.hypot(dx, dy) / half) * SIGHT),
          t = Math.atan2(dy, dx),
          c = Math.cos(t),
          q = Math.sin(t),
          st = Math.sin(angle),
          ct = Math.cos(angle),
          wide = angle > 1e-3 ? angle / st : 1;
        const { nx, ny, nz } = p,
          out = nx[j] * st * c - ny[j] * ct + nz[j] * st * q,
          along = nx[j] * ct * c + ny[j] * st + nz[j] * ct * q,
          across = nz[j] * c - nx[j] * q;
        const size = Math.max(Math.hypot(c, wide * q), Math.hypot(q, wide * c));
        const a = along * size,
          b = (across * size) / wide;
        base[0][i] = c * a - q * b;
        base[1][i] = -q * a - c * b;
        base[2][i] = Math.max(0.06, out);

        const tooth = 1 - step(0, 0.05, p.tooth[j]),
          up = nz[j],
          shut = 1 - p.open[j];
        // Broken edges show the sponge between the two shells.
        const torn =
          (1 - step(0.05, 0.42, p.wound[j])) * step(0.25, 0.6, 1 - shut);
        const worn = Math.max(torn, step(0.955, 0.99, rank[i]) * (1 - tooth));
        const hole =
          worn * step(0.08, 0.4, sponge.edge[i]) * hashed(sponge.id[i], 3);
        const pin =
          (1 - tooth) *
          step(0.45, 0.95, hashed(pore.id[i], k)) *
          (1 -
            step(
              0.15,
              0.3 + 0.6 * hashed(pore.id[i], k + 9) ** 2,
              pore.near[i],
            ));
        const crack =
          (1 - step(0.05, 0.34, split.major[i])) *
          step(-0.1, 0.45, mid[i] + 0.5 * wave[i]) *
          (1 - tooth);
        const seam = 1 - step(0.02, 0.09, p.seam[j]);
        detail[i] =
          film.height[i] * 0.24 +
          rag[i] * 0.09 +
          fine[i] * 0.045 -
          worn * (0.35 + 0.12 * rag[i]) -
          hole * 0.75 -
          pin * 0.5 -
          crack * 0.75 -
          seam * 0.3 +
          tooth * 0.1 * rag[i];
        // Earth stays wherever nothing can rub it off.
        const stain = clamp(
          step(
            0.1,
            1,
            0.34 +
              0.45 * mid[i] +
              0.9 * (1 - film.l[i]) +
              0.28 * wave[i] +
              0.25 * rag[i] -
              0.16 * up +
              0.7 * shut,
          ),
        );
        const polish =
          step(0.55, 0.95, p.open[j]) * step(-0.2, 0.7, wave[i] + 0.3 * mid[i]);
        const dark = clamp(hole * 0.9 + crack * 0.85 + pin + seam * 0.55);
        for (let n = 0; n < 3; n++) {
          const chroma = mix(film.l[i], [film.r, film.g, film.b][n][i], 0.6);
          let v = palette[k][n] * (0.5 + 0.5 * chroma) * (1 + 0.07 * fine[i]);
          v *= 1 + 0.24 * polish;
          v = mix(
            v,
            [0.42, 0.35, 0.235][n] * (0.72 + 0.28 * film.l[i]),
            tooth * 0.85,
          );
          v = mix(
            v,
            [0.128, 0.083, 0.046][n] * (0.45 + 0.55 * soil.l[i]),
            stain * (0.74 - 0.3 * tooth),
          );
          // Dust lies on what looks up, soot climbs from below.
          v = mix(
            v,
            [0.33, 0.3, 0.25][n] * (0.7 + 0.3 * soil.l[i]),
            0.42 * step(0.25, 0.9, up + 0.25 * mid[i]) * (1 - shut),
          );
          v *= 0.86 + 0.14 * step(-0.8, 0.2, up);
          v = mix(v, [0.31, 0.225, 0.13][n], worn * 0.5);
          v *= mix(1, [0.17, 0.125, 0.09][n], dark);
          v *= mix([0.5, 0.4, 0.32][n], 1, step(0.02, 0.7, p.open[j]));
          // The lamp never reaches the back of an eye.
          v *= 0.03 + 0.97 * step(0.08, 0.56, p.open[j]);
          color[n][i] = v;
        }
        rough[i] = clamp(
          mix(
            0.66 - 0.2 * polish * (1 - stain) + 0.2 * stain,
            0.4,
            tooth * 0.8,
          ) +
            0.16 * worn +
            0.12 * shut +
            0.05 * fine[i],
          0.34,
          0.97,
        );
      }
  });
  const [bx, by, bz] = normals(s, detail, 1);
  const normal = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const x = base[0][i] * bz[i] + bx[i] * base[2][i],
      y = base[1][i] * bz[i] + by[i] * base[2][i],
      z = base[2][i] * bz[i],
      l = Math.hypot(x, y, z) || 1;
    normal[0][i] = x / l;
    normal[1][i] = y / l;
    normal[2][i] = z / l;
  }
  return { color, height, normal, rough, ao, floor: 0.004 };
}
const hashed = (id, k) => {
  const v = Math.sin(id * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
