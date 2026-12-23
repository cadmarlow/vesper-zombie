// Texture layout. The avatars spread the same density over a whole map; here
// the face gets the texels, the back of the skull gives them, and the pieces
// that deserve their own room (eyes, teeth, open wounds) are packed into the
// gaps. The atlas is twice as wide as high: body left, head right.

const CELL = 8;

/** Monotonic map of [0, 1] with more room inside [from, to]. */
function stretch(from, to, gain, soft = 0.1) {
  const n = 1024;
  const table = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n;
    const d = Math.max(from - x, x - to, 0) / soft;
    const w = d < 1 ? (1 + Math.cos(Math.PI * d)) / 2 : 0;
    table[i + 1] = table[i] + 1 + (gain - 1) * w;
  }
  const total = table[n];
  return (x) => {
    const at = Math.min(Math.max(x, 0), 1) * n,
      i = Math.min(n - 1, Math.floor(at));
    return (table[i] + (table[i + 1] - table[i]) * (at - i)) / total;
  };
}

/** Connected UV islands of the vertices passing `keep`: lists of vertices. */
export function islands(mesh, keep) {
  const count = mesh.uvs.length / 2;
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  // Exporters split vertices on hard edges: rejoin those with equal UVs.
  const seen = new Map();
  for (let i = 0; i < count; i++) {
    if (!keep(i)) continue;
    const key = `${mesh.part[i]}:${Math.round(mesh.uvs[i * 2] * 8192)}:${Math.round(mesh.uvs[i * 2 + 1] * 8192)}`;
    if (seen.has(key)) parent[find(i)] = find(seen.get(key));
    else seen.set(key, i);
  }
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const [a, b, c] = mesh.indices.subarray(t, t + 3);
    if (!keep(a)) continue;
    parent[find(a)] = find(b);
    parent[find(b)] = find(c);
  }
  const groups = new Map();
  for (let i = 0; i < count; i++) {
    if (!keep(i)) continue;
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(i);
  }
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

const bounds = (uvs, list) => {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const i of list) {
    box[0] = Math.min(box[0], uvs[i * 2]);
    box[1] = Math.min(box[1], uvs[i * 2 + 1]);
    box[2] = Math.max(box[2], uvs[i * 2]);
    box[3] = Math.max(box[3], uvs[i * 2 + 1]);
  }
  return box;
};

/**
 * Give every vertex its place in the atlas. `mesh.uvs` holds the coordinates
 * in the source maps on entry and is returned as `source`; `charts` lists
 * extra pieces as { vertices, size: [w, h] } with their uvs in [0, 1].
 * Sizes are texels of a 2048 x 1024 atlas.
 */
export function layout(mesh, { body, head, zoom, charts = [], face = {} }) {
  const height = 1024,
    width = 2048;
  const source = mesh.uvs.slice();
  const placed = new Float32Array(source.length);
  const cols = width / CELL,
    rows = height / CELL;
  const taken = new Uint8Array(cols * rows);
  const own = new Uint8Array(source.length / 2);
  for (const chart of charts) for (const i of chart.vertices) own[i] = 1;

  const put = (i, x, y) => {
    placed[i * 2] = x / width;
    placed[i * 2 + 1] = y / height;
  };
  const cover = (list, margin = 1) => {
    const inside = new Set(list);
    for (let t = 0; t < mesh.indices.length; t += 3) {
      if (!inside.has(mesh.indices[t])) continue;
      const p = [0, 1, 2].map((k) => mesh.indices[t + k]);
      const xs = p.map((i) => (placed[i * 2] * width) / CELL),
        ys = p.map((i) => (placed[i * 2 + 1] * height) / CELL);
      const area = Math.abs(
        (xs[1] - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (ys[1] - ys[0]),
      );
      const reach = margin * 0.5 + 0.71;
      for (
        let y = Math.max(0, Math.floor(Math.min(...ys) - reach));
        y <= Math.min(rows - 1, Math.max(...ys) + reach);
        y++
      )
        for (
          let x = Math.max(0, Math.floor(Math.min(...xs) - reach));
          x <= Math.min(cols - 1, Math.max(...xs) + reach);
          x++
        ) {
          let near = true;
          if (area > 1e-6)
            for (let e = 0; e < 3 && near; e++) {
              const a = e,
                b = (e + 1) % 3,
                c = (e + 2) % 3;
              const ex = xs[b] - xs[a],
                ey = ys[b] - ys[a],
                l = Math.hypot(ex, ey) || 1;
              const side = (px, py) =>
                (ex * (py - ys[a]) - ey * (px - xs[a])) / l;
              const s = Math.sign(side(xs[c], ys[c])) || 1;
              near = side(x + 0.5, y + 0.5) * s > -reach;
            }
          if (near) taken[y * cols + x] = 1;
        }
    }
  };
  const all = [];
  for (let i = 0; i < source.length / 2; i++) all.push(i);

  const bodyList = all.filter((i) => body(i) && !own[i]);
  for (const i of bodyList)
    put(i, source[i * 2] * height, source[i * 2 + 1] * height);
  cover(bodyList);

  // The largest head island is the face and scalp; the rest gets packed.
  const pieces = islands(mesh, (i) => head(i) && !own[i]);
  const main = pieces.shift();
  const [, , , bottom] = bounds(source, main);
  const across = stretch(
      face.u?.[0] ?? 0.31,
      face.u?.[1] ?? 0.69,
      face.gain ?? 2.5,
    ),
    down = stretch(face.v?.[0] ?? 0.13, face.v?.[1] ?? 0.47, face.gain ?? 2.2);
  const depth = Math.min(1, (face.depth ?? 0.82) / Math.max(down(bottom), 0.5));
  for (const i of main)
    put(
      i,
      height + across(source[i * 2]) * height,
      down(source[i * 2 + 1]) * height * depth,
    );
  cover(main);

  const jobs = [
    ...charts.map((chart) => ({ ...chart, own: true })),
    ...pieces.map((vertices) => {
      const box = bounds(source, vertices);
      const scale = height * zoom(vertices);
      return {
        vertices,
        box,
        size: [
          Math.max(8, (box[2] - box[0]) * scale),
          Math.max(8, (box[3] - box[1]) * scale),
        ],
      };
    }),
  ].sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1]);
  for (const job of jobs) {
    let scale = 1,
      spot = null;
    while (!spot && scale > 0.25) {
      const w = Math.ceil((job.size[0] * scale) / CELL) + 1,
        h = Math.ceil((job.size[1] * scale) / CELL) + 1;
      spot = room(taken, cols, rows, w, h);
      if (spot) spot.push(w, h);
      else scale *= 0.88;
    }
    if (!spot) throw new Error("atlas is full");
    const [x, y, w, h] = spot;
    for (let j = y; j < y + h; j++)
      taken.fill(1, j * cols + x, j * cols + x + w);
    const box = job.box || [0, 0, 1, 1];
    const W = job.size[0] * scale,
      H = job.size[1] * scale;
    for (const i of job.vertices)
      put(
        i,
        x * CELL +
          CELL / 2 +
          ((source[i * 2] - box[0]) / Math.max(1e-6, box[2] - box[0])) * W,
        y * CELL +
          CELL / 2 +
          ((source[i * 2 + 1] - box[1]) / Math.max(1e-6, box[3] - box[1])) * H,
      );
    job.scale = scale;
  }
  mesh.uvs = placed;
  return {
    source,
    fill: taken.reduce((s, v) => s + v, 0) / taken.length,
    shrunk: jobs.filter((j) => j.scale < 1).map((j) => +j.scale.toFixed(2)),
  };
}

/** First free w x h block, searched from the right (head) half. */
function room(taken, cols, rows, w, h) {
  const sum = new Int32Array((cols + 1) * (rows + 1));
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++)
      sum[(y + 1) * (cols + 1) + x + 1] =
        taken[y * cols + x] +
        sum[y * (cols + 1) + x + 1] +
        sum[(y + 1) * (cols + 1) + x] -
        sum[y * (cols + 1) + x];
  const S = (x, y) => sum[y * (cols + 1) + x];
  for (const [from, to] of [
    [cols / 2, cols],
    [0, cols / 2],
  ])
    for (let y = rows - h; y >= 0; y--)
      for (let x = from; x + w <= to; x++)
        if (S(x + w, y + h) - S(x, y + h) - S(x + w, y) + S(x, y) === 0)
          return [x, y];
  return null;
}
