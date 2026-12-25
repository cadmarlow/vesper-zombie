// Paints every decal, packs them into a square atlas and writes the table the
// game reads: the marks of the place (src/content/decals.js) and the holes of
// a fight (src/content/holes.js).
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { normals, occlusion, shrink, toSRGB } from "../bake.mjs";
import { Sheet, clamp, random, step } from "../sheet.mjs";
import { CELLS } from "./cells.mjs";
import { HOLES } from "./holes.mjs";

const GUTTER = 4,
  /** Millimetres under the wall that the deepest shade of a relief stands for. */
  DEEP = 48;

// One decal at `factor` times its size in the atlas, then shrunk: channels
// r, g, b (linear), alpha, normal x y z, then `arm`: occlusion, roughness, and
// for a hole its depth, where the bare matter shows, and where metal does.
export async function paint(cell, scale = 1, factor = 2) {
  const { size, density, paint: recipe, options, open } = cell;
  const [w, h] = size.map((v) => Math.round((v * density * scale) / 4) * 4);
  const s = new Sheet(w * factor, size[0], h / w, true);
  const layers = await recipe(s, random(options.seed), options);
  const { alpha, color, rough, height, raw, metal } = layers;
  // Nothing may touch the border, or the neighbour would show in the mips.
  const margin = 0.035 * Math.min(s.w, s.h),
    far = 1e6;
  s.field((i, x, y) => {
    const left = open.includes("l") ? far : x,
      right = open.includes("r") ? far : s.w - 1 - x,
      top = open.includes("t") ? far : y,
      bottom = open.includes("b") ? far : s.h - 1 - y;
    alpha[i] = clamp(
      alpha[i] * step(1.5, margin, Math.min(left, right, top, bottom)),
    );
    return 0;
  });
  const [nx, ny, nz] = normals(s, height, layers.gain ?? 1);
  const { reach = 6, strength = 0.6 } = layers,
    ao = layers.ao ?? occlusion(s, height, reach, strength);
  if (raw) {
    // The lamp hangs beside the lens: it leaves a hollow no shadow to be read
    // by. What the room cannot reach is therefore darker than it should be.
    const wide = occlusion(s, height, reach * 3.2, strength);
    s.field((i) => {
      ao[i] = clamp((ao[i] * wide[i]) ** 1.25 * (0.52 + 0.48 * nz[i]));
      return 0;
    });
  }
  const weigh = (f) => f.map((v, i) => v * alpha[i]);
  const small = (f) => shrink(f, s.w, s.h, factor);
  const a = small(alpha),
    depth = raw && height.map((v) => clamp(-v / DEEP));
  const out = {
    w,
    h,
    alpha: a,
    color: color.map((f) => small(weigh(f))),
    // Relief fades with the mark: outside, the wall keeps its own.
    normal: [small(weigh(nx)), small(weigh(ny)), small(weigh(nz))],
    arm: [ao, rough, ...(raw ? [depth, raw, metal] : [])].map((f) =>
      small(weigh(f)),
    ),
  };
  // Back to plain values, carried outward under the transparent part so that
  // filtering never picks a foreign colour at the edge.
  const all = [...out.color, ...out.normal, ...out.arm];
  bleed(all, a, w, h);
  for (let i = 0; i < w * h; i++) {
    const flat = 1 - Math.min(1, a[i] * 1.6);
    out.normal[0][i] *= 1 - flat;
    out.normal[1][i] *= 1 - flat;
  }
  // The level around a hole is not sunk: only what was painted is.
  if (raw) out.arm[2] = small(depth.map((v, i) => v * step(0, 0.5, alpha[i])));
  return out;
}

// Push-pull: averages of what is painted fill what is not, from fine to coarse.
function bleed(fields, alpha, w, h) {
  const levels = [{ w, h, a: alpha, f: fields }];
  while (levels.at(-1).w > 1 || levels.at(-1).h > 1) {
    const l = levels.at(-1),
      W = Math.max(1, Math.ceil(l.w / 2)),
      H = Math.max(1, Math.ceil(l.h / 2));
    const a = new Float32Array(W * H),
      f = l.f.map(() => new Float32Array(W * H));
    for (let y = 0; y < l.h; y++)
      for (let x = 0; x < l.w; x++) {
        const i = y * l.w + x,
          o = (y >> 1) * W + (x >> 1);
        a[o] += l.a[i];
        for (let k = 0; k < f.length; k++) f[k][o] += l.f[k][i];
      }
    levels.push({ w: W, h: H, a, f });
  }
  for (let q = levels.length - 1; q >= 0; q--) {
    const l = levels[q],
      up = levels[q + 1];
    for (let y = 0; y < l.h; y++)
      for (let x = 0; x < l.w; x++) {
        const i = y * l.w + x,
          o = up ? (y >> 1) * up.w + (x >> 1) : 0;
        const keep = Math.min(1, l.a[i] * 24),
          k = l.a[i] > 1e-5 ? keep / l.a[i] : 0;
        for (let c = 0; c < l.f.length; c++)
          l.f[c][i] = l.f[c][i] * k + (up ? up.f[c][o] * (1 - keep) : 0);
      }
  }
}

// Bottom-left packing of the tallest first, over a skyline.
function pack(sizes, side) {
  let line = [{ x: 0, y: 0, w: side }];
  const placed = {};
  for (const [name, w, h] of sizes) {
    let best = null;
    for (let i = 0; i < line.length; i++) {
      const x = line[i].x;
      if (x + w > side) break;
      let y = 0,
        waste = 0;
      for (let j = i, left = w; left > 0; j++) {
        y = Math.max(y, line[j].y);
        left -= line[j].w;
      }
      for (let j = i, left = w; left > 0; j++) {
        waste += (y - line[j].y) * Math.min(left, line[j].w);
        left -= line[j].w;
      }
      if (y + h > side) continue;
      const cost = (y + h) * 4 + waste * 0.02;
      if (!best || cost < best.cost) best = { x, y, cost };
    }
    if (!best) return null;
    placed[name] = [best.x, best.y];
    const next = [];
    for (const seg of line) {
      const a = Math.max(seg.x, best.x),
        b = Math.min(seg.x + seg.w, best.x + w);
      if (a >= b) next.push(seg);
      else {
        if (seg.x < best.x)
          next.push({ x: seg.x, y: seg.y, w: best.x - seg.x });
        if (seg.x <= best.x) next.push({ x: best.x, y: best.y + h, w });
        if (seg.x + seg.w > best.x + w)
          next.push({ x: best.x + w, y: seg.y, w: seg.x + seg.w - best.x - w });
      }
    }
    // The new segment starts inside an old one: keep the skyline sorted.
    if (!next.some((q) => q.x === best.x && q.y === best.y + h))
      next.push({ x: best.x, y: best.y + h, w });
    line = next.sort((p, q) => p.x - q.x);
  }
  return placed;
}

// The largest common scale at which everything fits, over many orders.
function arrange(side, cells, most) {
  const names = Object.keys(cells);
  for (let scale = most; scale > 0.5; scale -= 0.01) {
    const sizes = names.map((name) => {
      const { size, density } = cells[name];
      const [w, h] = size.map(
        (v) => Math.round((v * density * scale) / 4) * 4 + GUTTER * 2,
      );
      return [name, w, h];
    });
    const r = random(7);
    for (let tries = 0; tries < 160; tries++) {
      const order = sizes
        .map((q) => [q, (q[2] + 0.35 * q[1]) * (tries ? 0.75 + 0.5 * r() : 1)])
        .sort((a, b) => b[1] - a[1])
        .map((q) => q[0]);
      const placed = pack(order, side);
      if (placed) return { scale, placed };
    }
  }
  throw new Error("The decals do not fit the atlas");
}

/** Every cell painted at its place on one sheet of `side` pixels. */
async function compose(cells, side, most = 1.12) {
  const { scale, placed } = arrange(side, cells, most);
  const n = side * side,
    color = [0, 1, 2].map(() => new Float32Array(n).fill(0.04)),
    alpha = new Float32Array(n),
    normal = [
      new Float32Array(n),
      new Float32Array(n),
      new Float32Array(n).fill(1),
    ],
    arm = [1, 0.8, 0, 1, 0].map((v) => new Float32Array(n).fill(v));
  const entries = [];
  for (const [name, [x, y]] of Object.entries(placed)) {
    const p = await paint(cells[name], scale);
    for (let j = -GUTTER; j < p.h + GUTTER; j++)
      for (let i = -GUTTER; i < p.w + GUTTER; i++) {
        const from = clamp(j, 0, p.h - 1) * p.w + clamp(i, 0, p.w - 1),
          to = (y + GUTTER + j) * side + x + GUTTER + i;
        alpha[to] = p.alpha[from];
        for (let c = 0; c < 3; c++) {
          color[c][to] = p.color[c][from];
          normal[c][to] = p.normal[c][from];
        }
        p.arm.forEach((f, k) => (arm[k][to] = f[from]));
      }
    const round = (v) => Math.round(v * 1e5) / 1e5;
    const u0 = x + GUTTER,
      v1 = y + GUTTER;
    entries.push([
      name,
      [u0 / side, 1 - (v1 + p.h) / side, (u0 + p.w) / side, 1 - v1 / side].map(
        round,
      ),
      cells[name].size,
    ]);
  }
  return { scale, color, alpha, normal, arm, entries };
}

/** Three pictures, at two sizes. `pack(k)`: what each texel of them holds. */
async function write({ color, alpha, normal, arm }, side, file, pack) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const report = [];
  for (const size of [side, side / 2]) {
    const factor = side / size,
      m = size * size,
      small = (f) => shrink(f, side, side, factor);
    const a = small(alpha);
    // Colour is averaged by weight: transparent pixels must not wash it out.
    const tint = color.map((f) => {
      const sum = small(f.map((v, i) => v * (alpha[i] + 1e-3)));
      return sum.map((v, i) => v / (a[i] + 1e-3));
    });
    const [nx, ny, nz] = normal.map(small),
      rest = arm.map(small);
    const rgba = Buffer.alloc(m * 4),
      bump = Buffer.alloc(m * 3),
      gloss = Buffer.alloc(m * 3);
    for (let i = 0; i < m; i++) {
      for (let c = 0; c < 3; c++)
        rgba[i * 4 + c] = clamp(toSRGB(Math.max(0, tint[c][i]))) * 255 + 0.5;
      rgba[i * 4 + 3] = clamp(a[i]) * 255 + 0.5;
      const l = Math.hypot(nx[i], ny[i], nz[i]) || 1,
        [tall, ...matter] = pack(
          nz[i] / l,
          rest.map((f) => f[i]),
        );
      bump[i * 3] = (nx[i] / l) * 127.5 + 128;
      bump[i * 3 + 1] = (ny[i] / l) * 127.5 + 128;
      bump[i * 3 + 2] = tall * 127.5 + 128;
      matter.forEach((v, c) => (gloss[i * 3 + c] = clamp(v) * 255 + 0.5));
    }
    for (const [channel, data, channels, quality] of [
      ["color", rgba, 4, 86],
      ["normal", bump, 3, 88],
      ["rough", gloss, 3, 82],
    ]) {
      const info = await sharp(data, {
        raw: { width: size, height: size, channels },
      })
        // `exact` keeps the colour that lies under transparent pixels.
        .webp({
          quality,
          alphaQuality: 92,
          effort: 5,
          smartSubsample: true,
          exact: true,
        })
        .toFile(`${file}-${channel}-${size}.webp`);
      report.push(`${channel}-${size} ${Math.round(info.size / 1024)}K`);
    }
  }
  return report.join("  ");
}

/** The table of the cells, `file`-*.webp being the pictures they lie on. */
function tabulate(table, cells, entries, name, file) {
  const order = Object.keys(cells);
  entries.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  // Broken where Prettier would: a rebuild must not leave a difference.
  const lines = entries.map(([cell, uv, size]) => {
    const parts = [`uv: [${uv.join(", ")}]`, `size: [${size.join(", ")}]`],
      line = `  "${cell}": { ${parts.join(", ")} },`;
    return line.length > 80
      ? `  "${cell}": {\n    ${parts.join(",\n    ")},\n  },`
      : line;
  });
  fs.writeFileSync(
    table,
    `// Generated by scripts/surfaces/build.mjs ${name}. Do not edit.
// Cells of textures/decals/${file}-*.webp: uv [u0, v0, u1, v1] with v upwards,
// size [width, height] in metres.
export default {
${lines.join("\n")}
};
`,
  );
}

export async function buildDecals({ out, table, side = 2048 }) {
  const sheet = await compose(CELLS, side);
  const report = await write(
    sheet,
    side,
    path.join(out, "site"),
    (nz, [ao, rough]) => [nz, ao, Math.max(0.04, rough), 0],
  );
  tabulate(table, CELLS, sheet.entries, "decals", "site");
  return `decals: ${sheet.entries.length} cells at ${sheet.scale.toFixed(2)}  ${report}`;
}

/** What is left of a colour at the bottom of a hole. */
export const shade = (open) => 0.1 + 0.9 * open;

/**
 * The holes have a depth, which the game reads to look into them: it takes the
 * place of the third part of the normals. In the last picture: where the bare
 * matter shows, how rough it is, where it is metal. Their shade is painted in.
 */
export async function buildHoles({ out, table, side = 1536 }) {
  const sheet = await compose(HOLES, side, 1.6),
    { color, arm } = sheet;
  for (const f of color)
    for (let i = 0; i < f.length; i++) f[i] *= shade(arm[0][i]);
  const report = await write(
    sheet,
    side,
    path.join(out, "holes"),
    (_, [, rough, depth, raw, metal]) => [depth * 2 - 1, raw, rough, metal],
  );
  tabulate(table, HOLES, sheet.entries, "holes", "holes");
  return `holes: ${sheet.entries.length} cells at ${sheet.scale.toFixed(2)}  ${report}`;
}
