// The hand of the painter: veins, sores, dried blood, tears... Every mark is
// placed and grown on the 3D surface and only writes to layers (thickness of
// blood, height, wetness); zombify.mjs mixes them into colours once.
import { clamp01, mix, smoothstep } from "./noise.mjs";
import { add, cross, distance, dot, normalize, Surface } from "./geometry.mjs";
import { BODY, EYE_L, MOUTH, SKIN } from "./sculpt.mjs";
import { TexelCloud } from "./uvraster.mjs";

const PLANES = [
  "skin", // 1 on bare skin (0 on cloth, hair, gear)
  "hair",
  "ao",
  "cavity", // -1 deep .. 1 proud, from the photographed relief
  "vein",
  "red", // haemoglobin under the skin
  "raw", // open flesh
  "peel", // dermis without its epidermis
  "scab",
  "pus",
  "blood", // thickness, 1 = opaque
  "bile",
  "fresh", // where the shader may add wet blood
  "dirt",
  "damp", // dark, wet cloth
  "tide", // rings left by dried fluids
  "wet",
  "hole", // torn cloth
  "height", // metres
];

export function createLayers(count) {
  return Object.fromEntries(
    PLANES.map((name) => [name, new Float32Array(count)]),
  );
}

export class Marks {
  constructor({ map, layers, at, noise }) {
    this.map = map;
    this.layers = layers;
    this.at = at;
    this.noise = noise;
    this.random = noise.random;
    this.cloud = new TexelCloud(map);
    this.surface = new Surface(map.mesh);
    const { part } = map;
    this.skinTexels = [];
    this.clothTexels = [];
    for (let o = 0; o < part.length; o += 7) {
      if (!map.covered[o]) continue;
      if (layers.skin[o] > 0.6 && part[o] <= SKIN) this.skinTexels.push(o);
      else if (part[o] === BODY) this.clothTexels.push(o);
    }
  }
  between(a, b) {
    return mix(a, b, this.random());
  }
  /** Surface point next to `p`: { point, normal, texel, part }. */
  locate(p, reach = 0.03) {
    const hit = this.surface.closest(p, reach);
    if (!hit) return null;
    const { mesh, width, height } = this.map;
    let u = 0,
      v = 0;
    for (let c = 0; c < 3; c++) {
      const i = mesh.indices[hit.t * 3 + c];
      u += mesh.uvs[i * 2] * hit.bary[c];
      v += mesh.uvs[i * 2 + 1] * hit.bary[c];
    }
    const texel =
      Math.min(height - 1, Math.floor(v * height)) * width +
      Math.min(width - 1, Math.floor(u * width));
    return {
      point: hit.point,
      normal: this.surface.normalAt(hit),
      texel,
      part: mesh.part[mesh.indices[hit.t * 3]],
    };
  }
  /** Down for a standing body whose arms hang (they are raised in the bind). */
  gravity(p) {
    const { arm, hand } = p[0] > 0 ? this.at.left : this.at.right;
    const w = smoothstep(
      Math.abs(arm[0]) - 0.02,
      Math.abs(arm[0]) + 0.05,
      Math.abs(p[0]),
    );
    const along = normalize(add(hand, arm, -1));
    return normalize([along[0] * w, mix(-1, along[1], w), along[2] * w]);
  }
  /** Follow `steer(point, normal, k)` over the surface. */
  walk(start, steps, step, steer, allowed = null) {
    let here = this.locate(start);
    if (!here) return null;
    const points = [here.point],
      normals = [here.normal];
    for (let k = 0; k < steps; k++) {
      const want = steer(here.point, here.normal, k);
      if (!want) break;
      const n = here.normal;
      const tangent = normalize(add(want, n, -dot(want, n)));
      const next = this.locate(add(here.point, tangent, step), step * 2.5);
      if (!next || distance(next.point, here.point) < step * 0.2) break;
      if (allowed && !allowed(next)) break;
      here = next;
      points.push(here.point);
      normals.push(here.normal);
    }
    return points.length > 2 ? { points, normals } : null;
  }
  onSkin = (spot) => spot.part <= SKIN && this.layers.skin[spot.texel] > 0.5;

  /** A vein and its branches. `width` in millimetres. */
  vein(
    start,
    direction,
    {
      length = 0.08,
      width = 1.4,
      strength = 1,
      level = 0,
      wander = 0.5,
      raised = 0.25,
    },
  ) {
    const { random, noise } = this;
    const step = 0.0022;
    let dir = normalize(direction);
    const side = random() < 0.5 ? -1 : 1;
    const branches = [];
    const path = this.walk(
      start,
      Math.round(length / step),
      step,
      (p, n, k) => {
        const bend =
          noise.noise(p[0] * 60 + level * 9, p[1] * 60, p[2] * 60) *
            2.2 *
            wander +
          (random() - 0.5) * 0.7 * wander;
        dir = normalize(add(dir, cross(n, dir), bend * 0.5 + side * 0.03));
        if (level < 3 && k > 3 && random() < 0.085 - level * 0.012)
          branches.push([
            p,
            normalize(
              add(
                dir,
                cross(n, dir),
                (random() < 0.5 ? -1 : 1) * this.between(0.6, 1.4),
              ),
            ),
          ]);
        return dir;
      },
      this.onSkin,
    );
    if (!path) return;
    const w = width * 0.001;
    const taper = (t) => w * (1 - 0.62 * t) * 1.9;
    const { layers, map } = this;
    this.cloud.stroke(
      path.points,
      taper,
      (o, d, t) => {
        if (layers.skin[o] < 0.4) return;
        const p = map.position;
        const depth = clamp01(
          0.72 +
            0.9 *
              noise.noise(
                p[o * 3] * 24 + 3,
                p[o * 3 + 1] * 24,
                p[o * 3 + 2] * 24,
              ),
        );
        const x = d / (taper(t) / 1.9);
        const k = Math.exp(-x * x * 1.1) * strength * depth * (1 - t * 0.35);
        layers.vein[o] = Math.max(layers.vein[o], k);
        if (level < 2)
          layers.height[o] +=
            k * raised * w * 0.35 * (1 - layers.vein[o] * 0.3);
      },
      path.normals,
    );
    for (const [p, d] of branches)
      this.vein(p, d, {
        length: length * this.between(0.35, 0.7),
        width: width * 0.66,
        strength: strength * 0.86,
        level: level + 1,
        wander: wander * 1.1,
        raised,
      });
  }

  /** Star of burst capillaries. */
  capillaries(centre, count, reach, strength) {
    const spot = this.locate(centre);
    if (!spot) return;
    for (let i = 0; i < count; i++) {
      const a = this.random() * Math.PI * 2;
      const t = normalize(cross(spot.normal, [0.3, 1, 0.2])),
        b = cross(spot.normal, t);
      let dir = add(
        t.map((v) => v * Math.cos(a)),
        b,
        Math.sin(a),
      );
      const path = this.walk(
        add(spot.point, dir, this.random() * reach * 0.5),
        Math.round((reach * this.between(0.4, 1.2)) / 0.0008),
        0.0008,
        (p, n) =>
          (dir = normalize(
            add(dir, cross(n, dir), (this.random() - 0.5) * 1.5),
          )),
        this.onSkin,
      );
      if (!path) continue;
      const { red } = this.layers;
      this.cloud.stroke(
        path.points,
        () => 0.0005,
        (o, d, t) => {
          red[o] = Math.max(
            red[o],
            strength * (1 - d / 0.0005) * (1 - t * 0.6) * 1.3,
          );
        },
        path.normals,
      );
    }
  }

  /** An ulcer: raw crater, crusted rim, inflamed or yellow surroundings. */
  sore(centre, radius, { deep = 1, crust = 0.8, wet = 0.6 } = {}) {
    const { layers, map, noise } = this;
    const p = map.position;
    const seed = this.random() * 50;
    const f = 1.1 / radius;
    this.cloud.ball(centre, radius * 2.8, (o, d) => {
      if (layers.skin[o] < 0.4) return;
      const x = p[o * 3] * f + seed,
        y = p[o * 3 + 1] * f,
        z = p[o * 3 + 2] * f;
      const r =
        d / radius +
        noise.fbm(x, y, z, 3) * 0.75 +
        noise.noise(x * 4, y * 4, z * 4) * 0.12;
      const core = 1 - smoothstep(0.55, 0.85, r),
        rim = smoothstep(0.55, 0.85, r) * (1 - smoothstep(0.95, 1.2, r)),
        halo = 1 - smoothstep(0.9, 2.1, r);
      layers.raw[o] = Math.max(layers.raw[o], core * deep);
      layers.scab[o] = Math.max(
        layers.scab[o],
        rim * crust * clamp01(0.6 + noise.noise(x * 7, y * 7, z * 7) * 1.4),
      );
      layers.red[o] += halo * 0.55 * (1 - core);
      layers.wet[o] = Math.max(layers.wet[o], core * wet);
      layers.height[o] +=
        (rim * 0.35 - core * 0.55 * deep) * Math.min(radius * 0.22, 0.0011);
    });
  }

  /** The outer skin slipped off: wet dermis, curled pale edges. */
  slip(centre, radius, { stretch = 1.5, amount = 1 } = {}) {
    const { layers, map, noise } = this;
    const p = map.position;
    const seed = this.random() * 50,
      f = 1.5 / radius;
    this.cloud.ball(centre, radius * stretch * 1.4, (o) => {
      if (layers.skin[o] < 0.4 || layers.hair[o] > 0.5) return;
      const x = p[o * 3],
        y = p[o * 3 + 1],
        z = p[o * 3 + 2];
      const d =
        Math.hypot(x - centre[0], (y - centre[1]) / stretch, z - centre[2]) /
        radius;
      const r =
        d +
        noise.fbm(x * f + seed, y * f, z * f, 4) * 0.95 +
        noise.noise(x * 420, y * 420, z * 420) * 0.05;
      const bare = 1 - smoothstep(0.66, 0.72, r);
      const curl = Math.exp(-(((r - 0.76) / 0.055) ** 2));
      const weep = clamp01(
        0.45 +
          noise.fbm(x * 130, y * 90, z * 130, 2) * 1.4 +
          noise.noise(x * 60, y * 60, z * 60) * 0.5,
      );
      layers.peel[o] = Math.max(layers.peel[o], bare * amount);
      layers.raw[o] = Math.max(layers.raw[o], bare * weep * 0.5 * amount);
      layers.wet[o] = Math.max(layers.wet[o], bare * 0.85);
      layers.height[o] +=
        curl * 0.00055 - bare * 0.00035 + bare * (weep - 0.5) * 0.0003;
      layers.scab[o] = Math.max(
        layers.scab[o],
        Math.exp(-(((r - 0.67) / 0.06) ** 2)) * weep * 0.8,
      );
      layers.red[o] += (1 - bare) * (1 - smoothstep(0.72, 1.25, r)) * 0.55;
    });
  }

  /** A blister full of pus. */
  pustule(centre, radius) {
    const { layers } = this;
    this.cloud.ball(centre, radius * 2.6, (o, d) => {
      if (layers.skin[o] < 0.4) return;
      const r = d / radius;
      const dome = Math.sqrt(Math.max(0, 1 - r * r));
      layers.height[o] = Math.max(layers.height[o], dome * radius * 0.55);
      layers.pus[o] = Math.max(layers.pus[o], smoothstep(1, 0.55, r));
      layers.red[o] +=
        (1 - smoothstep(0.8, 2.6, r)) * 0.75 * smoothstep(0.5, 1, r);
      layers.wet[o] = Math.max(layers.wet[o], smoothstep(1, 0.8, r) * 0.7);
    });
  }

  /** Blood or bile that ran down and dried. Widths in millimetres. */
  run(
    start,
    {
      length = 0.09,
      width = 2.4,
      amount = 1,
      wander = 0.35,
      kind = "blood",
    } = {},
  ) {
    const { random, noise, layers, map } = this;
    const step = 0.0026;
    let side = 0;
    const path = this.walk(start, Math.round(length / step), step, (p, n) => {
      side = side * 0.82 + (random() - 0.5) * wander;
      const g = this.gravity(p);
      return add(g, cross(n, g), side);
    });
    if (!path) return;
    const seed = random() * 40;
    const w0 = width * 0.001;
    const profile = (t) =>
      w0 *
      (0.55 +
        0.45 * noise.noise(t * 9 + seed, seed, 0) +
        0.5 * smoothstep(0.86, 0.97, t) +
        0.55 * (1 - smoothstep(0, 0.14, t)));
    this.cloud.stroke(
      path.points,
      (t) => profile(t) * 1.7,
      (o, d, t) => {
        // Cloth drinks it: the line spreads and loses its edge.
        const cloth = map.part[o] === BODY ? 1 - layers.skin[o] : 0;
        const p = map.position;
        const wick =
          cloth *
          0.5 *
          (0.5 +
            noise.noise(
              p[o * 3] * 210,
              p[o * 3 + 1] * 210,
              p[o * 3 + 2] * 210,
            ));
        const x = d / profile(t) + wick;
        const body = 1 - smoothstep(0.62, 1, x);
        if (body <= 0) return;
        const edge = smoothstep(0.35, 0.8, x) * 0.35;
        const k =
          body *
          amount *
          (0.55 + edge + 0.5 * smoothstep(0.8, 0.97, t)) *
          (1 - 0.35 * t);
        layers[kind][o] = Math.max(layers[kind][o], k);
        if (kind === "blood")
          layers.fresh[o] = Math.max(layers.fresh[o], k * 0.62);
        layers.height[o] += body * (1 - cloth) * 0.00007 * amount;
      },
      path.normals,
    );
    return path;
  }

  /** Cloth or skin soaked around a point; the border dries darker. */
  soak(
    centre,
    radius,
    {
      amount = 1,
      kind = "blood",
      stretch = [1, 1, 1],
      ragged = 0.55,
      scale = 1,
    } = {},
  ) {
    const { layers, map, noise } = this;
    const p = map.position;
    const seed = this.random() * 60,
      f = scale / Math.max(radius, 0.02);
    const reach = radius * Math.max(...stretch) * 1.7;
    this.cloud.ball(centre, reach, (o) => {
      const x = p[o * 3],
        y = p[o * 3 + 1],
        z = p[o * 3 + 2];
      const d = Math.hypot(
        (x - centre[0]) / stretch[0],
        (y - centre[1]) / stretch[1],
        (z - centre[2]) / stretch[2],
      );
      const r =
        d / radius +
        noise.fbm(x * f * 1.7 + seed, y * f * 1.1, z * f * 1.7, 4) *
          ragged *
          1.5 +
        noise.noise(x * 160, y * 160, z * 160) * 0.05;
      const k = 1 - smoothstep(0.72, 1, r);
      if (k <= 0) return;
      // It dried from the edges, twice.
      const ring =
        smoothstep(0.6, 0.88, r) * (1 - smoothstep(0.93, 1.02, r)) +
        smoothstep(0.42, 0.52, r) * (1 - smoothstep(0.53, 0.57, r)) * 0.7;
      const mottle =
        0.5 +
        0.95 *
          clamp01(0.5 + 1.25 * noise.fbm(x * 24, y * 14, z * 24 + seed, 4));
      const v = (k * mottle + ring * 0.3) * amount;
      layers[kind][o] = Math.max(layers[kind][o], v);
      if (kind === "blood")
        layers.fresh[o] = Math.max(
          layers.fresh[o],
          smoothstep(0.75, 0.35, r) *
            clamp01(0.55 + noise.fbm(x * 26, y * 15, z * 26 + seed, 3) * 1.6) *
            amount,
        );
    });
  }

  /** Thrown drops around a direction of impact. */
  splatter(centre, reach, count, { size = 1.6, amount = 1 } = {}) {
    const { layers, random } = this;
    for (let i = 0; i < count; i++) {
      const away = reach * random() ** 0.6;
      const a = random() * Math.PI * 2,
        b = Math.acos(2 * random() - 1);
      const spot = this.locate(
        add(
          centre,
          [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b)],
          away,
        ),
        reach * 0.5,
      );
      if (!spot || distance(spot.point, centre) > reach) continue;
      const r = size * 0.001 * (0.25 + 1.6 * random() ** 3.2);
      // A few big drops ran: a thin trail, the bead at its end.
      const tail =
        random() < 0.25
          ? this.gravity(spot.point).map((v) => v * r * this.between(2, 9))
          : [0, 0, 0];
      this.cloud.stroke(
        [spot.point, add(spot.point, tail, 0.5), add(spot.point, tail)],
        () => r,
        (o, d, t) => {
          const wide =
            r * (tail[1] ? 0.32 + 0.68 * smoothstep(0.55, 0.9, t) : 1);
          const k = (1 - smoothstep(0.55, 1, d / wide)) * amount;
          layers.blood[o] = Math.max(layers.blood[o], k);
          layers.fresh[o] = Math.max(layers.fresh[o], k * 0.5);
        },
      );
    }
  }

  /**
   * A rip in the cloth: dark slit, pale frayed threads across it, edges that
   * stand up and catch the lamp. An `open` one starts at a hem.
   */
  tear(
    start,
    direction,
    { length = 0.07, width = 9, bloody = 0.4, open: gaping = false } = {},
  ) {
    const { random, noise, layers, map } = this;
    let dir = normalize(direction);
    const step = 0.004;
    const path = this.walk(
      start,
      Math.round(length / step),
      step,
      (p, n) =>
        (dir = normalize(add(dir, cross(n, dir), (random() - 0.5) * 0.55))),
      (spot) => spot.part === BODY && layers.skin[spot.texel] < 0.5,
    );
    if (!path) return;
    const w0 = width * 0.001,
      seed = random() * 30;
    const shape = (t) =>
      gaping
        ? Math.max(0, 1 - t) ** 0.8
        : Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 0.8;
    const open = (t) =>
      w0 *
      Math.max(0.12, shape(t)) *
      (0.75 + 0.5 * noise.noise(t * 7 + seed, seed, 1));
    const p = map.position;
    this.cloud.stroke(
      path.points,
      (t) => open(t) + 0.004,
      (o, d, t) => {
        if (layers.skin[o] > 0.5) return;
        const x = p[o * 3],
          y = p[o * 3 + 1],
          z = p[o * 3 + 2];
        const fray =
          noise.noise(x * 420, y * 420, z * 420) * 0.0011 +
          noise.noise(x * 130, y * 130, z * 130) * 0.0022;
        const e = d - open(t) + fray;
        const inside = 1 - smoothstep(-0.0009, 0.0004, e);
        layers.hole[o] = Math.max(layers.hole[o], inside);
        const edge = Math.exp(-(((e - 0.0012) / 0.0014) ** 2));
        layers.height[o] += edge * 0.0009 - inside * 0.0016;
        layers.dirt[o] += edge * 0.35;
        if (inside > 0)
          layers.raw[o] = Math.max(layers.raw[o], inside * bloody);
        layers.blood[o] = Math.max(
          layers.blood[o],
          bloody * (1 - smoothstep(0, 0.004, e)) * 0.8 * (1 - inside),
        );
      },
    );
  }

  /** Random spots of bare skin, or of cloth, passing `accept(point)`. */
  scatter(count, accept = () => true, texels = this.skinTexels) {
    const out = [];
    const p = this.map.position;
    for (let tries = 0; out.length < count && tries < count * 60; tries++) {
      const o = texels[Math.floor(this.random() * texels.length)];
      if (o === undefined) break;
      const q = [p[o * 3], p[o * 3 + 1], p[o * 3 + 2]];
      if (accept(q, o)) out.push(q);
    }
    return out;
  }
}

/**
 * Ambient occlusion of the bind pose over short distances: a coarse grid of
 * texels shoots rays, the others borrow from neighbours on the same surface.
 */
export function occlusion(map, surface, reach = 0.09, rays = 40, every = 4) {
  const { width, height, position: p, normal: n, tri, part } = map;
  const W = Math.floor(width / every),
    H = Math.floor(height / every);
  const grid = new Float32Array(W * H).fill(-1);
  const dirs = [];
  for (let i = 0; i < rays; i++) {
    // Cosine-weighted spiral.
    const r = Math.sqrt((i + 0.5) / rays),
      a = i * 2.399963;
    dirs.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]);
  }
  const half = every >> 1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * every + half) * width + x * every + half;
      if (tri[o] < 0 || part[o] === EYE_L || part[o] === EYE_L + 1) continue;
      const N = [n[o * 3], n[o * 3 + 1], n[o * 3 + 2]];
      const T = normalize(
          cross(Math.abs(N[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], N),
        ),
        B = cross(N, T);
      const lift = part[o] === MOUTH ? 0.0004 : 0.0009;
      const O = [0, 1, 2].map((k) => p[o * 3 + k] + N[k] * lift);
      let open = 0;
      for (const d of dirs) {
        const v = [0, 1, 2].map((k) => T[k] * d[0] + B[k] * d[1] + N[k] * d[2]);
        const hit = surface.raycast(O[0], O[1], O[2], v[0], v[1], v[2], reach);
        open += hit >= reach ? 1 : (hit / reach) ** 0.7;
      }
      grid[y * W + x] = open / rays;
    }
  const out = new Float32Array(width * height).fill(1);
  const near = (o, q, limit) =>
    (p[o * 3] - p[q * 3]) ** 2 +
      (p[o * 3 + 1] - p[q * 3 + 1]) ** 2 +
      (p[o * 3 + 2] - p[q * 3 + 2]) ** 2 <
      limit * limit &&
    n[o * 3] * n[q * 3] +
      n[o * 3 + 1] * n[q * 3 + 1] +
      n[o * 3 + 2] * n[q * 3 + 2] >
      0.2;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const o = y * width + x;
      if (tri[o] < 0) continue;
      const gx = (x - half) / every,
        gy = (y - half) / every;
      const x0 = Math.floor(gx),
        y0 = Math.floor(gy);
      let sum = 0,
        total = 0;
      for (const limit of [0.018, 0.06]) {
        for (let j = 0; j < 2; j++)
          for (let i = 0; i < 2; i++) {
            const X = x0 + i,
              Y = y0 + j;
            if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
            const g = grid[Y * W + X];
            if (g < 0) continue;
            if (!near(o, (Y * every + half) * width + X * every + half, limit))
              continue;
            const w = (1 - Math.abs(gx - X)) * (1 - Math.abs(gy - Y)) + 0.001;
            sum += g * w;
            total += w;
          }
        if (total > 0) break;
      }
      out[o] = total > 0 ? sum / total : 0.75;
    }
  return out;
}
