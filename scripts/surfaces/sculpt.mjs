// Looks at the bones of relics.mjs and writes down what it sees: heights,
// normals, shade. The work is shared between threads, a band or a skull each.
import { Worker, parentPort, workerData } from "node:worker_threads";
import { ENDS, SKULLS, skull } from "./relics.mjs";

const { atan2, cos, hypot, max, min, sin } = Math;
/** Radians between the middle of a portrait and its border. */
export const SIGHT = 1.96;
/** Where a skull is looked at from: every ray goes through this point. */
export const HEART = [0, -0.6, -0.4];

const run = (data) =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { sculpt: data },
    });
    worker.once("message", resolve);
    worker.once("error", reject);
  });

/**
 * The four skulls, each unrolled from its heart: the distance to the middle of
 * the cell is the angle from straight ahead. Float32Arrays of size * size:
 * far (cm), nx, ny, nz, open (0 in the dark), tooth, seam, wound (cm).
 */
export const portraits = (size) =>
  Promise.all(SKULLS.map((_, k) => run({ job: "skull", k, size })));
function portrait({ k, size }) {
  const field = skull(SKULLS[k]),
    [hx, hy, hz] = HEART,
    half = size / 2;
  const reach = (dx, dy, dz, from) => {
    let r = from;
    for (let i = 0; i < 90 && r > 1.5; i++) {
      const d = field(hx + dx * r, hy + dy * r, hz + dz * r);
      if (d < 0.004) break;
      r -= d * 0.82;
    }
    return max(r, 1.5);
  };
  const toward = (x, y) => {
    const a = min(2.8, (hypot(x, y) / half) * SIGHT),
      t = atan2(y, x),
      s = sin(a);
    return [s * cos(t), -cos(a), s * sin(t)];
  };
  // A rough look first: the fine one starts just in front of the bone.
  const few = 72,
    rough = new Float32Array((few + 1) ** 2);
  for (let j = 0; j <= few; j++)
    for (let i = 0; i <= few; i++)
      rough[j * (few + 1) + i] = reach(
        ...toward((i / few - 0.5) * size, (j / few - 0.5) * size),
        13,
      );
  const out = Object.fromEntries(
    ["far", "nx", "ny", "nz", "open", "tooth", "seam", "wound"].map((name) => [
      name,
      new Float32Array(size * size),
    ]),
  );
  for (let y = 0, i = 0; y < size; y++)
    for (let x = 0; x < size; x++, i++) {
      const dir = toward(x + 0.5 - half, y + 0.5 - half),
        cx = ((x + 0.5) / size) * few,
        cy = ((y + 0.5) / size) * few;
      let from = 0;
      for (let b = -1; b <= 2; b++)
        for (let a = -1; a <= 2; a++) {
          const u = min(few, max(0, (cx | 0) + a)),
            v = min(few, max(0, (cy | 0) + b));
          from = max(from, rough[v * (few + 1) + u]);
        }
      const r = reach(...dir, min(13, from + 0.35)),
        px = hx + dir[0] * r,
        py = hy + dir[1] * r,
        pz = hz + dir[2] * r;
      field(px, py, pz);
      out.far[i] = r;
      out.tooth[i] = field.tooth;
      out.seam[i] = field.seam;
      out.wound[i] = field.wound;
      const dark = r <= 1.5 ? 1 : min(1, max(0, field.inside) * 1.4);
      const e = 0.035;
      let nx = 0,
        ny = 0,
        nz = 0;
      for (const [a, b, c] of [
        [1, -1, -1],
        [-1, -1, 1],
        [-1, 1, -1],
        [1, 1, 1],
      ]) {
        const d = field(px + a * e, py + b * e, pz + c * e);
        nx += a * d;
        ny += b * d;
        nz += c * d;
      }
      const l = hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      out.nx[i] = nx;
      out.ny[i] = ny;
      out.nz[i] = nz;
      // How much of the way out is free, near and far.
      let shade = 0,
        w = 0.5;
      for (const h of [0.25, 0.6, 1.3, 2.6, 4.6]) {
        const d = field(px + nx * h, py + ny * h, pz + nz * h);
        shade += w * max(0, 1 - d / h);
        w *= 0.82;
      }
      out.open[i] = max(0, 1 - shade * 0.72) * (1 - 0.94 * dark);
    }
  return out;
}

/**
 * A wall of bone ends seen from the front, w * h pixels of `mm` a millimetre,
 * closed on itself. Returns the heights (mm), which bone each pixel belongs
 * to (-1: none) and how far below the top of that bone it lies (mm).
 */
export async function wall(bones, w, h, mm, low, threads = 4) {
  const bands = await Promise.all(
    Array.from({ length: threads }, (_, k) =>
      run({
        job: "wall",
        bones,
        w,
        h,
        mm,
        low,
        from: Math.floor((h * k) / threads),
        to: Math.floor((h * (k + 1)) / threads),
      }),
    ),
  );
  const z = new Float32Array(w * h),
    down = new Float32Array(w * h),
    id = new Int32Array(w * h);
  for (const b of bands) {
    z.set(b.z, b.from * w);
    down.set(b.down, b.from * w);
    id.set(b.id, b.from * w);
  }
  return { z, down, id };
}
function band({ bones, w, h, mm, low, from, to }) {
  const n = (to - from) * w,
    z = new Float32Array(n).fill(low),
    down = new Float32Array(n),
    id = new Int32Array(n).fill(-1);
  bones.forEach((bone, k) => {
    const { at, discs } = ENDS[bone.shape],
      { scale, luck, lean } = bone,
      wide =
        max(...discs.map(([x, y, q]) => hypot(x, y) + q * 1.3)) * scale * 10 +
        6,
      reach = Math.ceil(wide * mm);
    // Its own axes: turned in the wall, then leaning out of it.
    const c = cos(bone.turn),
      s = sin(bone.turn),
      [a, b] = lean,
      ca = cos(a),
      sa = sin(a),
      cb = cos(b),
      sb = sin(b),
      size = 1 / (scale * 10);
    const x0 = Math.round(bone.x * mm),
      y0 = Math.round(bone.y * mm);
    for (let dy = -reach; dy <= reach; dy++) {
      const row = (((y0 + dy) % h) + h) % h;
      if (row < from || row >= to) continue;
      for (let dx = -reach; dx <= reach; dx++) {
        if (dx * dx + dy * dy > reach * reach) continue;
        const col = (((x0 + dx) % w) + w) % w,
          i = (row - from) * w + col,
          u = (dx / mm) * c + (dy / mm) * s,
          v = (dy / mm) * c - (dx / mm) * s;
        // Down along the line of sight, from in front of the bone.
        let t = 12;
        const floor = max(z[i] - bone.deep, -95);
        for (let step = 0; step < 44; step++) {
          // x turned by a around y, then y by b around x.
          const p = u * ca - t * sa,
            q = u * sa + t * ca,
            r = v * cb - q * sb,
            o = v * sb + q * cb;
          const d = at(p * bone.flip * size, r * size, o * size, luck) / size;
          if (d < 0.05) {
            z[i] = t + bone.deep;
            down[i] = -t;
            id[i] = k;
            break;
          }
          t -= max(0.05, d * 0.86);
          if (t < floor) break;
        }
      }
    }
  });
  return { z, down, id, from };
}

const job = workerData?.sculpt;
if (job)
  parentPort.postMessage(job.job === "skull" ? portrait(job) : band(job));
