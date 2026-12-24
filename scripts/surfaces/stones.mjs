// Stonework: cell maps for walls and paving, then rounded separate stones.
import { hash, random } from "./sheet.mjs";

// Roughly coursed rubble. Beds undulate, uprights lean, and some places take
// two thin stones or a wedge instead of one block. A low course is never split:
// between two joints its halves would be slivers, not stones.
export function courses(
  s,
  {
    seed = 1,
    height = [110, 250],
    width = [150, 480],
    thin = 0.3,
    split = 185,
    warp,
  },
) {
  const { w, h, mm } = s,
    r = random(seed);
  const cut = (total, [a, b]) => {
    const parts = [];
    let sum = 0;
    while (sum < total - a * 0.5) {
      const p = a + (b - a) * r() ** 1.3;
      parts.push(p);
      sum += p;
    }
    let at = 0;
    return parts.map((p) => (at += (p * total) / sum));
  };
  const rows = cut(h / mm, height),
    wide = w / mm;
  const cols = rows.map(() => {
    const line = cut(wide, width),
      start = r() * wide;
    return { line, start, lean: line.map(() => (r() - 0.5) * 0.5) };
  });
  const id = new Int32Array(s.n);
  const most = 40;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const total = h / mm;
      let py = (y + warp[1][i]) / mm;
      py = ((py % total) + total) % total;
      let row = 0;
      while (row < rows.length - 1 && py > rows[row]) row++;
      const top = row ? rows[row - 1] : 0,
        tall = rows[row] - top,
        v = (py - top) / tall;
      const { line, start, lean } = cols[row];
      let px = (x + warp[0][i]) / mm - start;
      px = ((px % wide) + wide) % wide;
      let c = 0;
      const n = line.length;
      const edge = (q) => line[q] + lean[q] * (v - 0.5) * tall;
      while (c < n - 1 && px > edge(c)) c++;
      if (c === n - 1 && px > edge(c)) c = 0;
      else if (c === 0 && px < edge(n - 1) - wide) c = n - 1;
      const k = row * most + c;
      const left = c ? line[c - 1] : line[n - 1] - wide,
        u =
          ((px - left + wide) % wide) /
          ((line[c] - left + wide) % wide || wide);
      const luck = hash(k, seed + 3);
      let part = 0;
      if (luck < thin && tall > split)
        part = v > 0.35 + 0.3 * hash(k, seed + 4) + (u - 0.5) * 0.22 ? 1 : 0;
      else if (luck > thin && luck < thin + 0.16)
        part = u + v * 0.55 < 0.36 ? 1 : 0;
      id[i] = k * 2 + part;
    }
  return { id, count: rows.length * most * 2 };
}

// Rounded stones cut from a cell map. `gap` is half the joint (mm, a field);
// small stones are wedged in tighter, and pieces with an inner radius under
// `least` are left out: nobody lays splinters, the joint widens there.
//   into    depth inside the stone (mm), negative in the joints
//   id      stone, also defined in the joints around it
//   u, v    position from the stone's centre (mm)
//   radius  inner radius of each stone (mm)
export function stones(s, map, { round = 0.55, least = 20, gap }) {
  const { w, h, mm } = s,
    { id, count } = map;
  const border = s.scale(s.distance(s.borders(id)), 1 / mm);
  const radius = new Float32Array(count);
  for (let i = 0; i < s.n; i++)
    if (border[i] > radius[id[i]]) radius[id[i]] = border[i];
  const core = new Uint8Array(s.n);
  for (let i = 0; i < s.n; i++)
    core[i] =
      radius[id[i]] > least && border[i] > radius[id[i]] * round ? 1 : 0;
  const near = new Int32Array(s.n),
    away = s.distance(core, near);
  const sx = new Float64Array(count),
    sy = new Float64Array(count),
    m = new Float64Array(count),
    ax = new Int32Array(count).fill(-1),
    ay = new Int32Array(count);
  const wrap = (d, n) => (d > n / 2 ? d - n : d < -n / 2 ? d + n : d);
  const owner = new Int32Array(s.n),
    into = new Float32Array(s.n);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const k = id[near[i]];
      owner[i] = k;
      const tight = Math.min(1, 0.3 + radius[k] / 85);
      into[i] = radius[k] * round - gap[i] * tight - away[i] / mm;
      if (ax[k] < 0) {
        ax[k] = x;
        ay[k] = y;
      }
      sx[k] += wrap(x - ax[k], w);
      sy[k] += wrap(y - ay[k], h);
      m[k]++;
    }
  const u = new Float32Array(s.n),
    v = new Float32Array(s.n);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const k = owner[i];
      u[i] = (wrap(x - ax[k], w) - sx[k] / m[k]) / mm;
      v[i] = (wrap(y - ay[k], h) - sy[k] / m[k]) / mm;
    }
  return { into, id: owner, u, v, radius, count, edge: into };
}

// Cleft face: the lowest of a few tilted planes, different for each stone.
export function facets(k, u, v, size, tilt, seed = 0) {
  let low = 1e9;
  for (let j = 0; j < 4; j++) {
    const a = hash(k, seed + j * 3) * 6.283,
      t = tilt * hash(k, seed + j * 3 + 1);
    const z =
      t * (u * Math.cos(a) + v * Math.sin(a)) +
      tilt * size * 0.45 * hash(k, seed + j * 3 + 2);
    if (z < low) low = z;
  }
  return low;
}
