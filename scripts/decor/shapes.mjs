// Measures what every prop really occupies, from the models the game loads:
//   node scripts/decor/shapes.mjs [kit...] [--list]
// Outputs src/content/decor/shapes.js. For each prop of each kit:
//  - `boxes`: [x, z, width, depth, height] of the volumes a body bumps into,
//    when they say much more than the bounds of the whole prop;
//  - `relief`: a small height map of what lies low enough to be walked on, or
//    of the whole prop when it is a heap (HEAPS).
// To run again after build.mjs, whenever a prop changes shape.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dequantize } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";
import prettier from "prettier";
import { KITS } from "./lighten.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const OUT = path.join(ROOT, "src/content/decor/shapes.js");

/** Side of a column of matter, in metres. */
const CELL = 0.05;
/** Lower than this a foot steps on it; between both a body bumps into it. */
const LOW = 0.38,
  HEAD = 1.7;
/** Half the width of a body: it cannot use a gap narrower than itself. */
const BODY = 0.34;
/** Earth, stones, bones, boards: walked over from end to end. */
const HEAPS =
  /^(dirt-mound|grave-(open|bell|lime)|rubble-|debris-ceiling|bones-pile|coffin-[ab]$|trapdoor$|hatch$)/;
/** What stands out of a heap by this much is not part of it. */
const PROUD = 0.42;
/** Bends under a foot. */
const PLANTS = /^(grass|tree|ivy|bramble|reed|nettle|fern)/;
/** Side of a square of relief, and how its heights are written. */
const SQUARE = 0.1;
export const HEIGHT_STEP = 0.01;

await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder });

/** The triangles of every prop of a kit, in its own frame. */
async function readKit(name) {
  const document = await io.read(
    path.join(ROOT, "public/models/decor", `${name}.glb`),
  );
  await document.transform(dequantize());
  const props = new Map();
  for (const prop of document.getRoot().listScenes()[0].listChildren()) {
    const parts = [];
    prop.traverse((node) => {
      const m = node.getWorldMatrix();
      for (const primitive of node.getMesh()?.listPrimitives() || []) {
        // Openings and panes of light are drawn, not built.
        if (/pit$|^glow/.test(primitive.getMaterial().getName())) continue;
        const p = primitive.getAttribute("POSITION").getArray(),
          points = new Float32Array(p.length);
        for (let i = 0; i < p.length; i += 3)
          for (let k = 0; k < 3; k++)
            points[i + k] =
              m[k] * p[i] +
              m[4 + k] * p[i + 1] +
              m[8 + k] * p[i + 2] +
              m[12 + k];
        parts.push({ points, index: primitive.getIndices().getArray() });
      }
    });
    props.set(prop.getName(), parts);
  }
  return props;
}

/** Heights of matter over each square of ground: low, at body height, above. */
function columns(parts) {
  const min = [Infinity, Infinity],
    max = [-Infinity, -Infinity];
  for (const { points } of parts)
    for (let i = 0; i < points.length; i += 3)
      [points[i], points[i + 2]].forEach((v, k) => {
        min[k] = Math.min(min[k], v);
        max[k] = Math.max(max[k], v);
      });
  // Room around for the body that walks past.
  const pad = Math.ceil(BODY / CELL) + 3;
  const nx = Math.max(1, Math.ceil((max[0] - min[0]) / CELL)) + 2 * pad,
    nz = Math.max(1, Math.ceil((max[1] - min[1]) / CELL)) + 2 * pad;
  const grid = {
    x: min[0] - pad * CELL,
    z: min[1] - pad * CELL,
    nx,
    nz,
    low: new Float32Array(nx * nz).fill(-Infinity),
    mid: new Float32Array(nx * nz).fill(-Infinity),
    top: new Float32Array(nx * nz).fill(-Infinity),
  };
  for (const { points: q, index } of parts)
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
      const side = (i, j) =>
        Math.hypot(q[j] - q[i], q[j + 1] - q[i + 1], q[j + 2] - q[i + 2]);
      const n = Math.max(
        1,
        Math.ceil(Math.max(side(a, b), side(b, c), side(a, c)) / (CELL * 0.45)),
      );
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const u = i / n,
            v = j / n,
            w = 1 - u - v;
          const x = q[a] * w + q[b] * u + q[c] * v,
            y = q[a + 1] * w + q[b + 1] * u + q[c + 1] * v,
            z = q[a + 2] * w + q[b + 2] * u + q[c + 2] * v;
          const k =
            Math.floor((z - grid.z) / CELL) * nx +
            Math.floor((x - grid.x) / CELL);
          if (y < LOW) grid.low[k] = Math.max(grid.low[k], y);
          else if (y < HEAD) grid.mid[k] = Math.max(grid.mid[k], y);
          grid.top[k] = Math.max(grid.top[k], y);
        }
    }
  return grid;
}

/** Cells within `radius` metres of a cell of the mask. */
function grown({ nx, nz }, mask, radius) {
  const out = new Uint8Array(nx * nz),
    r = Math.floor(radius / CELL);
  const disc = [];
  for (let dz = -r; dz <= r; dz++)
    for (let dx = -r; dx <= r; dx++)
      if (Math.hypot(dx, dz) * CELL <= radius) disc.push([dx, dz]);
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      if (!mask[z * nx + x]) continue;
      for (const [dx, dz] of disc) {
        const i = x + dx,
          j = z + dz;
        if (i >= 0 && j >= 0 && i < nx && j < nz) out[j * nx + i] = 1;
      }
    }
  return out;
}

/** The mask and everything a body cannot get to: hollows, narrow gaps. */
function filled(grid, mask) {
  const { nx, nz } = grid,
    taken = grown(grid, mask, BODY);
  const reached = new Uint8Array(nx * nz),
    queue = [];
  const visit = (x, z) => {
    if (x < 0 || z < 0 || x >= nx || z >= nz) return;
    const k = z * nx + x;
    if (taken[k] || reached[k]) return;
    reached[k] = 1;
    queue.push([x, z]);
  };
  for (let x = 0; x < nx; x++) {
    visit(x, 0);
    visit(x, nz - 1);
  }
  for (let z = 0; z < nz; z++) {
    visit(0, z);
    visit(nx - 1, z);
  }
  while (queue.length) {
    const [x, z] = queue.pop();
    visit(x + 1, z);
    visit(x - 1, z);
    visit(x, z + 1);
    visit(x, z - 1);
  }
  return grown(grid, reached, BODY).map((v) => (v ? 0 : 1));
}

/** What a box costs: the ground it takes, more so when it is tall. */
const price = ({ w, d, h }) => w * d * (0.6 + Math.min(h, HEAD)) + 0.2;
const MOST_BOXES = 7;

/** Tight box around the mask inside a rectangle of cells, or null. */
function box({ nx }, mask, height, [x1, z1, x2, z2]) {
  let a = Infinity,
    b = -Infinity,
    c = Infinity,
    d = -Infinity;
  const tops = [];
  for (let z = z1; z < z2; z++)
    for (let x = x1; x < x2; x++) {
      const k = z * nx + x;
      if (!mask[k]) continue;
      a = Math.min(a, x);
      b = Math.max(b, x + 1);
      c = Math.min(c, z);
      d = Math.max(d, z + 1);
      if (height[k] > 0) tops.push(height[k]);
    }
  if (a === Infinity) return null;
  tops.sort((p, q) => p - q);
  // One splinter does not make a thing any higher.
  const h = tops.length ? tops[Math.floor((tops.length - 1) * 0.93)] : LOW;
  return { cells: [a, c, b, d], w: (b - a) * CELL, d: (d - c) * CELL, h };
}

/** Cuts a box in two wherever that frees the most ground, again and again. */
function boxes(grid, mask, height) {
  const whole = box(grid, mask, height, [0, 0, grid.nx, grid.nz]);
  if (!whole) return [];
  const list = [whole];
  while (list.length < MOST_BOXES) {
    let best = null;
    list.forEach((one, i) => {
      const [x1, z1, x2, z2] = one.cells;
      const cuts = [];
      for (let x = x1 + 1; x < x2; x++)
        cuts.push([
          [x1, z1, x, z2],
          [x, z1, x2, z2],
        ]);
      for (let z = z1 + 1; z < z2; z++)
        cuts.push([
          [x1, z1, x2, z],
          [x1, z, x2, z2],
        ]);
      for (const cut of cuts) {
        const halves = cut
          .map((cells) => box(grid, mask, height, cells))
          .filter(Boolean);
        const gain =
          price(one) - halves.reduce((sum, half) => sum + price(half), 0);
        if (gain > (best?.gain ?? 0.06)) best = { gain, i, halves };
      }
    });
    if (!best) break;
    list.splice(best.i, 1, ...best.halves);
  }
  return list.map(({ cells: [x1, z1, x2, z2], w, d, h }) => [
    grid.x + ((x1 + x2) / 2) * CELL,
    grid.z + ((z1 + z2) / 2) * CELL,
    Math.max(w, 0.08),
    Math.max(d, 0.08),
    h,
  ]);
}

/** Height map of what a foot rests on, in squares of SQUARE metres. */
function relief(grid, heap) {
  const step = Math.round(SQUARE / CELL),
    nx = Math.ceil(grid.nx / step),
    nz = Math.ceil(grid.nz / step);
  const source = heap ? grid.top : grid.low;
  let map = new Float32Array(nx * nz);
  for (let z = 0; z < grid.nz; z++)
    for (let x = 0; x < grid.nx; x++) {
      const k = Math.floor(z / step) * nx + Math.floor(x / step),
        h = source[z * grid.nx + x];
      if (h > map[k]) map[k] = h;
    }
  const around = (from, choose) =>
    from.map((_, k) => {
      const x = k % nx,
        z = Math.floor(k / nx);
      let value = from[k];
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const i = x + dx,
            j = z + dz,
            out = i < 0 || j < 0 || i >= nx || j >= nz;
          value = choose(value, out ? 0 : from[j * nx + i]);
        }
      return value;
    });
  // A stake or a splinter holds nobody: only what is as wide as a foot stays.
  const least = heap ? 2 : 1;
  let kept = map;
  for (let i = 0; i < least; i++) kept = around(kept, Math.min);
  for (let i = 0; i < least; i++) kept = around(kept, Math.max);
  map = map.map((h, k) => Math.min(h, kept[k]));
  // Clods and stones give way: the slope is what the legs feel.
  for (let pass = 0; pass < (heap ? 2 : 1); pass++) {
    const from = map;
    map = from.map((_, k) => {
      const x = k % nx,
        z = Math.floor(k / nx);
      let sum = 0;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const i = x + dx,
            j = z + dz;
          if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
          sum += from[j * nx + i] * (dx ? 1 : 2) * (dz ? 1 : 2);
        }
      return sum / 16;
    });
  }
  return { map, nx, nz };
}

/** Only the squares that matter, in one string of bytes. */
function write({ map, nx, nz }, { x, z }) {
  let x1 = nx,
    x2 = -1,
    z1 = nz,
    z2 = -1;
  map.forEach((h, k) => {
    if (h < 0.03) return;
    x1 = Math.min(x1, k % nx);
    x2 = Math.max(x2, k % nx);
    z1 = Math.min(z1, Math.floor(k / nx));
    z2 = Math.max(z2, Math.floor(k / nx));
  });
  if (x2 < 0) return null;
  const w = x2 - x1 + 1,
    d = z2 - z1 + 1,
    bytes = new Uint8Array(w * d);
  let area = 0;
  for (let j = 0; j < d; j++)
    for (let i = 0; i < w; i++) {
      const h = map[(z1 + j) * nx + x1 + i];
      bytes[j * w + i] = Math.min(255, Math.round(h / HEIGHT_STEP));
      if (h > 0.08) area += SQUARE * SQUARE;
    }
  return {
    area,
    top: Math.max(...bytes) * HEIGHT_STEP,
    data: {
      x: +(x + (x1 + 0.5) * SQUARE).toFixed(3),
      z: +(z + (z1 + 0.5) * SQUARE).toFixed(3),
      w,
      heights: Buffer.from(bytes).toString("base64"),
    },
  };
}

/** The ground under a foot that the solids of the prop keep away from it. */
function bury(ground, grid, mask) {
  const out = grown(grid, mask, BODY - CELL),
    step = Math.round(SQUARE / CELL);
  out.forEach((covered, k) => {
    if (covered)
      ground.map[
        Math.floor(Math.floor(k / grid.nx) / step) * ground.nx +
          Math.floor((k % grid.nx) / step)
      ] = 0;
  });
}

/** Everything between the farthest points of the prop, as a mask. */
function bounds(grid) {
  const mask = new Uint8Array(grid.nx * grid.nz),
    pad = Math.ceil(BODY / CELL) + 3;
  let cells = 0;
  for (let z = pad; z < grid.nz - pad; z++)
    for (let x = pad; x < grid.nx - pad; x++) {
      mask[z * grid.nx + x] = 1;
      cells++;
    }
  return { mask, area: cells * CELL * CELL };
}

function measure(name, parts) {
  const grid = columns(parts),
    heap = HEAPS.test(name);
  const ground = relief(grid, heap),
    step = Math.round(SQUARE / CELL);
  const bumps = new Uint8Array(grid.nx * grid.nz);
  for (let k = 0; k < bumps.length; k++) {
    const under = heap
      ? ground.map[
          Math.floor(Math.floor(k / grid.nx) / step) * ground.nx +
            Math.floor((k % grid.nx) / step)
        ] + PROUD
      : 0;
    if (grid.mid[k] > under) bumps[k] = 1;
  }
  const height = grid.top.map((top, k) =>
    // An arch overhead does not make a wall of what stands under it.
    grid.mid[k] > HEAD - 0.25 ? top : grid.mid[k],
  );
  const shape = {},
    whole = bounds(grid),
    solid = bumps.some(Boolean),
    mask = filled(grid, bumps);
  const list = solid ? boxes(grid, mask, height) : [];
  const taken = list.reduce((sum, [, , w, d]) => sum + w * d, 0);
  shape.saved = solid ? whole.area - taken : 0;
  const tight = shape.saved > 0.3 && taken < whole.area * 0.8;
  if (heap || tight) shape.boxes = list.map((b) => b.map((v) => +v.toFixed(2)));
  if (!heap && solid) bury(ground, grid, tight ? mask : whole.mask);
  const low = PLANTS.test(name) ? null : write(ground, grid);
  if (low && (heap || low.area > 0.3)) {
    shape.relief = low.data;
    shape.area = low.area;
    shape.top = low.top;
  }
  return shape;
}

const asked = process.argv.slice(2).filter((word) => !word.startsWith("--"));
const kits = asked.length ? asked : KITS;
const result = fs.existsSync(OUT)
  ? { ...(await import(OUT + `?${Date.now()}`)).default }
  : {};
const rows = [];
for (const kit of kits) {
  const props = {};
  for (const [name, parts] of await readKit(kit)) {
    if (!parts.length) continue;
    const {
      boxes: list,
      relief: ground,
      saved,
      area,
      top,
    } = measure(name, parts);
    if (!list && !ground) continue;
    props[name] = {
      ...(list && { boxes: list }),
      ...(ground && { relief: ground }),
    };
    rows.push({
      kit,
      name,
      boxes: list?.length ?? "-",
      saved: +saved.toFixed(2),
      relief: area ? +area.toFixed(2) : "-",
      top: top ? +top.toFixed(2) : "-",
    });
  }
  result[kit] = props;
}
if (process.argv.includes("--list")) console.table(rows);
const text = `// Generated by scripts/decor/shapes.mjs from the models themselves.
// boxes: [x, z, width, depth, height] of what a body bumps into. relief: a
// height map in squares of ${SQUARE} m, one byte per centimetre, from (x, z).
export default ${JSON.stringify(result)};
`;
fs.writeFileSync(OUT, await prettier.format(text, { parser: "babel" }));
console.log(
  `${rows.length} props measured, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`,
);
