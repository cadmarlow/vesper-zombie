// Offline painter: turns the photographed skin and clothes of a living person
// into those of somebody who died days ago. Colours are absorbances: blood,
// bile, dirt and veins add up like real pigments instead of being pasted on,
// and every pore of the photograph survives.
import path from "node:path";
import { clamp01, createNoise, mix, smoothstep } from "./noise.mjs";
import { distance, dot, normalize, Surface } from "./geometry.mjs";
import {
  blur,
  heightFromNormals,
  loadImage,
  luma,
  padIslands,
  sampleArea,
  samplePlane,
  srgb,
  toSrgb,
} from "./pixels.mjs";
import { afflict } from "./afflictions.mjs";
import { createLayers, Marks, occlusion } from "./marks.mjs";
import { paintEye, paintFlesh, paintMouth } from "./flesh.mjs";
import {
  BODY,
  EYE_L,
  EYE_R,
  FLESH,
  GEAR,
  MOUTH,
  SKIN,
  lobe,
} from "./sculpt.mjs";

const ART = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "../../artwork/creatures",
);
const SIZE = 2048;

const TONES = {
  ashen: [
    [166, 154, 138],
    [112, 84, 92],
    [166, 148, 106],
    [116, 116, 92],
  ],
  jaundiced: [
    [172, 150, 100],
    [118, 80, 70],
    [158, 130, 62],
    [108, 106, 66],
  ],
  livid: [
    [148, 138, 142],
    [92, 66, 86],
    [152, 140, 118],
    [98, 102, 98],
  ],
  necrotic: [
    [142, 128, 106],
    [84, 58, 60],
    [142, 122, 82],
    [80, 82, 60],
  ],
  bruised: [
    [160, 138, 126],
    [108, 64, 78],
    [162, 138, 96],
    [100, 98, 78],
  ],
  drowned: [
    [146, 150, 138],
    [88, 84, 98],
    [140, 140, 112],
    [92, 106, 88],
  ],
  charred: [
    [104, 82, 68],
    [62, 38, 34],
    [124, 94, 64],
    [62, 54, 46],
  ],
};
const od = (c) => c.map((v) => -Math.log(Math.max(v, 0.004)));
const VEIN = [0.62, 0.66, 0.34],
  RED = [0.12, 0.72, 0.6],
  DIRT = [0.62, 0.8, 1.05],
  BLOOD = [1.0, 2.7, 2.85],
  BILE = [0.35, 0.62, 1.7],
  TIDE = [0.3, 0.42, 0.66];

export async function zombify(ctx) {
  const { map, frames, maps, gear, at, cuts, hems, style, raw } = ctx;
  const count = map.tri.length;
  const noise = createNoise(style.seed);
  const layers = createLayers(count);
  const photo = await gather({ map, frames, maps, gear, layers, style });
  zones({ map, layers, photo, at, style, noise });
  const wounds = [];
  if (raw) layers.ao.fill(1);
  else {
    const surface = new Surface(map.mesh);
    layers.ao = occlusion(map, surface);
    const art = await references();
    tone({ map, layers, photo, at, style, noise, art });
    const marks = new Marks({ map, layers, at, noise });
    const openings = cuts.filter((cut) => cut.at);
    for (const cut of openings)
      wounds.push({ p: cut.at, r: Math.max(...cut.size) });
    afflict(marks, at, style, openings, hems);
    style.paint?.(marks, at);
  }
  const special = new Float32Array(count).fill(-1);
  const inside = { map, layers, photo, at, style, noise, cuts, special };
  if (!raw)
    for (let o = 0; o < count; o++) {
      if (map.tri[o] < 0) continue;
      const part = map.part[o];
      if (part === EYE_L || part === EYE_R) paintEye(inside, o);
      else if (part === MOUTH) paintMouth(inside, o);
      else if (part >= FLESH) paintFlesh(inside, o);
    }
  return {
    ...compose({ map, frames, layers, photo, special, style, noise, raw }),
    wounds,
    landmarks: {},
    layers,
  };
}

let artwork = null;
/** The project's own studies of dead skin and of a wasted face. */
async function references() {
  if (artwork) return artwork;
  const read = async (name, reach) => {
    const image = await loadImage(path.join(ART, `${name}-source.png`), 1024);
    const n = 1024 * 1024;
    const planes = [0, 1, 2].map((c) => {
      const plane = new Float32Array(n);
      for (let i = 0; i < n; i++)
        plane[i] = od([srgb(image.data[i * 4 + c], 0, 0)[0]])[0];
      return plane;
    });
    const lum = new Float32Array(n);
    for (let i = 0; i < n; i++)
      lum[i] = (planes[0][i] + planes[1][i] + planes[2][i]) / 3;
    const soft = blur(lum, 1024, 1024, 14);
    const relief = new Float32Array(n);
    for (let i = 0; i < n; i++) relief[i] = soft[i] - lum[i];
    // Keep what the eye reads as detail; the broad tones are the painter's.
    for (const plane of planes) {
      const broad = blur(plane, 1024, 1024, reach);
      for (let i = 0; i < n; i++) plane[i] -= broad[i];
    }
    return { planes, relief };
  };
  artwork = { skin: await read("skin", 90), face: await read("face", 70) };
  return artwork;
}

/** Bring the photographs of the living to the new atlas. */
async function gather({ map, frames, maps, gear, layers, style }) {
  const count = map.tri.length;
  const { mesh, source } = map;
  const color = new Float32Array(count * 3),
    gloss = new Float32Array(count),
    detail = new Float32Array(count * 3);
  for (const sheet of Object.values(maps)) {
    if (!sheet.normal) continue;
    const h = heightFromNormals(sheet.normal);
    const fine = blur(h, SIZE, SIZE, 2, 2),
      mid = blur(h, SIZE, SIZE, 9, 2),
      wide = blur(h, SIZE, SIZE, 40, 2);
    // Height above the surroundings at three scales, in deviations. On a
    // face the broad one only repeats the modelling of the head.
    const bands = [
      [h, fine, 0.26],
      [fine, mid, 0.34],
      [mid, wide, sheet === maps.head ? 0.06 : 0.3],
    ];
    const cavity = new Float32Array(h.length);
    for (const [a, b, weight] of bands) {
      let square = 0;
      for (let i = 0; i < h.length; i += 5) square += (a[i] - b[i]) ** 2;
      const k = weight / Math.sqrt(square / (h.length / 5) + 1e-9);
      for (let i = 0; i < h.length; i++)
        cavity[i] += Math.max(-1.6, Math.min(1.2, (a[i] - b[i]) * k));
    }
    for (let i = 0; i < h.length; i++) cavity[i] = Math.tanh(cavity[i] * 0.8);
    sheet.cavity = cavity;
  }
  const c = [0, 0, 0, 0],
    m = [0, 0, 0, 0],
    s = [0, 0, 0, 0];
  const { indices } = mesh;
  for (let o = 0; o < count; o++) {
    const t = map.tri[o];
    if (t < 0) continue;
    const part = map.part[o];
    const n = [0, 1, 2].map((k) => map.normal[o * 3 + k]);
    detail.set(n, o * 3);
    if (part >= FLESH) continue;
    const sheet =
      part === BODY
        ? maps.body
        : part >= GEAR
          ? maps[gear[part - GEAR]]
          : maps.head;
    const A = indices[t * 3] * 2,
      B = indices[t * 3 + 1] * 2,
      C = indices[t * 3 + 2] * 2;
    const wb = map.b[o],
      wc = map.c[o],
      wa = 1 - wb - wc;
    const u = source[A] * wa + source[B] * wb + source[C] * wc,
      v = source[A + 1] * wa + source[B + 1] * wb + source[C + 1] * wc;
    if (part === EYE_L || part === EYE_R) continue;
    const j = t * 4,
      J = frames.jacobian;
    sampleArea(sheet.color, u, v, J[j], J[j + 1], J[j + 2], J[j + 3], true, c);
    for (let k = 0; k < 3; k++) color[o * 3 + k] = c[k];
    if (sheet.spec) {
      sampleArea(
        sheet.spec,
        u,
        v,
        J[j],
        J[j + 1],
        J[j + 2],
        J[j + 3],
        false,
        s,
      );
      gloss[o] = (s[0] + s[1] + s[2]) / 765;
    }
    if (sheet.normal) {
      sampleArea(
        sheet.normal,
        u,
        v,
        J[j],
        J[j + 1],
        J[j + 2],
        J[j + 3],
        false,
        m,
      );
      const k = part === BODY ? style.folds : style.wrinkles;
      const x = (m[0] / 127.5 - 1) * k,
        y = (m[1] / 127.5 - 1) * k,
        z = Math.max(0.05, m[2] / 127.5 - 1);
      const T = frames.su,
        S = frames.sv;
      // Lean the facet axes onto the smooth surface before using them.
      const tn = T[t * 3] * n[0] + T[t * 3 + 1] * n[1] + T[t * 3 + 2] * n[2],
        sn = S[t * 3] * n[0] + S[t * 3 + 1] * n[1] + S[t * 3 + 2] * n[2];
      for (let i = 0; i < 3; i++)
        detail[o * 3 + i] =
          (T[t * 3 + i] - n[i] * tn) * x +
          (S[t * 3 + i] - n[i] * sn) * y +
          n[i] * z;
      layers.cavity[o] = samplePlane(sheet.cavity, SIZE, u, v);
    }
  }
  return { color, gloss, detail };
}

/** Tell bare skin from cloth and hair. */
function zones({ map, layers, photo, at, style, noise }) {
  const { mesh, source, position: p, part, tri } = map;
  const count = tri.length;
  const meanOf = (test) => {
    const sum = [0, 0, 0];
    let n = 0;
    for (let o = 0; o < count; o += 3) {
      if (!map.covered[o] || !test(o)) continue;
      for (let k = 0; k < 3; k++)
        sum[k] += -Math.log(Math.max(photo.color[o * 3 + k], 0.004));
      n++;
    }
    return n ? sum.map((v) => v / n) : [0.9, 1.3, 1.6];
  };
  const P = (o) => [p[o * 3], p[o * 3 + 1], p[o * 3 + 2]];
  const cheek = (o) =>
    part[o] === SKIN &&
    at.sides.some((f) => distance(P(o), f.cheek) < 0.024 * at.unit);
  // The skin of a masked face shows around the eyes only.
  const ruddy = (o) =>
    Math.log(
      Math.max(photo.color[o * 3], 0.004) /
        Math.max(photo.color[o * 3 + 2], 0.004),
    );
  const masked = style.hat === "balaclava";
  photo.face = meanOf(
    masked
      ? (o) =>
          part[o] === SKIN &&
          ruddy(o) > 0.5 &&
          at.sides.some((f) => distance(P(o), f.eye) < 0.04 * at.unit)
      : cheek,
  );
  photo.bald = new Float32Array(count);
  const rects = style.skin;
  const uvOf = (o) => {
    const t = tri[o] * 3;
    const w = [1 - map.b[o] - map.c[o], map.b[o], map.c[o]];
    let u = 0,
      v = 0;
    for (let c = 0; c < 3; c++) {
      const i = mesh.indices[t + c];
      u += source[i * 2] * w[c];
      v += source[i * 2 + 1] * w[c];
    }
    return [u, v];
  };
  const bare = new Uint8Array(count);
  for (let o = 0; o < count; o++) {
    if (tri[o] < 0 || part[o] !== BODY) continue;
    const [u, v] = uvOf(o);
    if (rects.some((r) => u >= r[0] && u <= r[2] && v >= r[1] && v <= r[3]))
      bare[o] = 1;
  }
  // The colour of the hands decides where a sleeve ends inside a rectangle.
  const hand = (o) =>
    bare[o] &&
    Math.min(distance(P(o), at.left.hand), distance(P(o), at.right.hand)) <
      0.16;
  photo.hand = meanOf(hand);
  const e = at.left.eye;
  for (let o = 0; o < count; o++) {
    if (tri[o] < 0) continue;
    const c = [0, 1, 2].map(
      (k) => -Math.log(Math.max(photo.color[o * 3 + k], 0.004)),
    );
    if (part[o] === BODY && bare[o]) {
      const d = c.map((v, k) => v - photo.hand[k]);
      const dark = (d[0] + d[1] + d[2]) / 3;
      const hue = Math.hypot(d[0] - dark, d[1] - dark, d[2] - dark);
      layers.skin[o] =
        1 -
        smoothstep(
          style.sleeve[0],
          style.sleeve[1],
          hue + Math.abs(dark) * 0.28,
        );
    } else if (part[o] === SKIN) {
      const x = p[o * 3],
        y = p[o * 3 + 1],
        z = p[o * 3 + 2];
      const d = c.map((v, k) => v - photo.face[k]);
      const dark = (d[0] + d[1] + d[2]) / 3;
      // Scalp: above the forehead, behind the temples, down to the nape.
      const u = at.unit;
      const top = smoothstep(
        0.045,
        0.062,
        (y - e[1]) / u + (0.095 - (z - at.head[2])) * 0.12 + style.scalp,
      );
      const back =
        smoothstep(0.052, 0.075, (e[2] - z) / u) *
        smoothstep(
          -0.07,
          -0.045,
          (y - e[1]) / u - Math.min(0, z + 0.02) * 0.35,
        );
      const ear = at.sides.some(
        (f) =>
          lobe(
            [x, y, z],
            add3(f.eye, [0.046 * f.s * u, -0.018 * u, -0.088 * u]),
            [0.022 * u, 0.034 * u, 0.026 * u],
          ) > 0,
      );
      // Long hair hides the sides of the neck: what shows there is hair too.
      const mane = style.mane
        ? smoothstep(0.004, 0.022, (e[2] - z) / u - 0.02) *
          smoothstep(0.046, 0.058, Math.abs(x) / u)
        : 0;
      const scalp = Math.max(top, ear ? 0 : back, mane);
      // Whole tufts came out, with the skin under them.
      const bald =
        scalp *
        smoothstep(
          0.95 - style.bald,
          1.2 - style.bald,
          // Thinned by strands along the border, not cut out.
          0.5 +
            noise.fbm(x * 15 + 4, y * 15, z * 15, 3) * 0.95 +
            noise.noise(x * 420, y * 90, z * 420) * 0.2,
        );
      if (style.hat) {
        layers.skin[o] = masked
          ? smoothstep(0.3, 0.5, ruddy(o))
          : 1 - scalp * smoothstep(0.35, 0.8, dark);
        continue;
      }
      photo.bald[o] = bald;
      // Fair hair is not darker than the skin, but it is yellower.
      const evidence = dark + Math.max(0, d[2] - d[0]) * 0.8;
      layers.hair[o] =
        Math.max(
          mane,
          scalp * smoothstep(style.hairline[0], style.hairline[1], evidence),
        ) *
        (1 - bald);
      layers.skin[o] = 1;
    }
  }
}
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Hair runs from the crown outwards and down, stuck in greasy clumps. */
function strands({ noise: N }, x, y, z) {
  const r = Math.max(0.012, Math.hypot(x, z + 0.012)),
    along = y * 13 + r * 20;
  const sway = N(x * 24, along * 0.6, z * 24) * 0.16;
  const a = x / r + sway,
    b = (z + 0.012) / r - sway;
  const gap = 1 - smoothstep(0, 0.2, Math.abs(N(a * 13, along * 0.8, b * 13)));
  const strand =
    N(a * 52, along * 1.4, b * 52) * 0.5 +
    N(a * 140, along * 2, b * 140) * 0.35;
  return {
    shade: strand + gap * 0.8 - 0.1,
    relief: strand * 0.0005 - gap * 0.0011,
  };
}

/** Distance between the two nearest cells: a net of soft lines. */
function net(noise, x, y, z) {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z);
  let a = 9,
    b = 9;
  for (let k = -1; k <= 1; k++)
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const cx = X + i,
          cy = Y + j,
          cz = Z + k;
        const h = Math.sin(cx * 127.1 + cy * 311.7 + cz * 74.7) * 43758.5453,
          f = h - Math.floor(h);
        const g = f * 57.31 - Math.floor(f * 57.31),
          l = f * 917.7 - Math.floor(f * 917.7);
        const d = (cx + f - x) ** 2 + (cy + g - y) ** 2 + (cz + l - z) ** 2;
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
  return Math.sqrt(b) - Math.sqrt(a);
}

/** Ground colours: pallor, livor, grime. Writes photo.color in place. */
function tone({ map, layers, photo, at, style, noise, art }) {
  const { position: p, normal: n, part, tri } = map;
  const count = tri.length;
  const palette = TONES[style.palette].map((c) => od(srgb(...c)));
  const { fbm } = noise;
  const N = noise.noise;
  const tile = 1024 / (style.pores ?? 0.2);
  const shift = [
    noise.random() * 1024,
    noise.random() * 1024,
    noise.random() * 1024,
  ];
  const lookup = (plane, x, y) => samplePlane(plane, 1024, x / 1024, y / 1024);
  const { color, gloss } = photo;
  const face = faceMap(at, style);
  const mouth = at.mouth;
  const u = at.unit;
  for (let o = 0; o < count; o++) {
    if (tri[o] < 0 || part[o] >= FLESH) continue;
    if (part[o] === EYE_L || part[o] === EYE_R || part[o] === MOUTH) continue;
    const x = p[o * 3],
      y = p[o * 3 + 1],
      z = p[o * 3 + 2];
    const c = [color[o * 3], color[o * 3 + 1], color[o * 3 + 2]];
    const cavity = layers.cavity[o];
    const deep = clamp01(-cavity);
    const ao = layers.ao[o];
    const big = fbm(x * 6.5 + 3, y * 6.5, z * 6.5, 3),
      mid = fbm(x * 19, y * 19 + 7, z * 19, 3),
      small = N(x * 75, y * 75, z * 75 + 9);
    if (part[o] >= GEAR || layers.skin[o] < 0.02) {
      cloth(o, x, y, z, c, cavity, ao, big, mid, small);
      continue;
    }
    const isFace = part[o] === SKIN;
    const own = isFace ? photo.face : photo.hand;
    const a = od(c);
    const bare = photo.bald[o];
    // Brows fall out in tufts.
    const brow = isFace
      ? Math.max(
          ...at.sides.map((f) =>
            lobe([x, y, z], add3(f.eye, [0.003 * f.s, 0.021 * u, 0.01]), [
              0.036 * u,
              0.017 * u,
              0.04,
            ]),
          ),
        )
      : 0;
    const shed =
      smoothstep(0.05, 0.3, brow) *
      smoothstep(-0.12, 0.12, N(x * 118, y * 60, z * 118) + mid * 0.5) *
      0.8;
    const d = a.map((v, k) => (v - own[k]) * (1 - bare) * (1 - shed));
    const dark = (d[0] + d[1] + d[2]) / 3;
    // Dead tone: pale ground, violet where blood settled, yellow, green.
    let livor = style.livor,
      green = style.green,
      sallow = style.sallow;
    let orbit = 0,
      lips = 0,
      gaunt = 0,
      overlay = 0;
    const q = [x, y, z];
    if (isFace) {
      // No make-up: the shadow of the sockets has a torn border.
      const rim = [
        x + N(x * 64, y * 64, z * 64) * 0.006,
        y + N(x * 64 + 9, y * 64, z * 64) * 0.006 + small * 0.0015,
        z,
      ];
      for (const f of at.sides) {
        const under = lobe(rim, add3(f.eye, [0.002 * f.s, -0.007 * u, 0.012]), [
          0.031 * u,
          0.026 * u,
          0.04,
        ]);
        orbit = Math.max(orbit, Math.sqrt(under));
        gaunt = Math.max(
          gaunt,
          lobe(q, f.hollow, [0.036 * u, 0.036 * u, 0.045 * u]),
        );
        livor +=
          lobe(
            q,
            add3(f.eye, [0.046 * f.s * u, -0.02 * u, -0.088 * u]),
            [0.03, 0.045, 0.035],
          ) * 0.5;
      }
      livor += lobe(q, at.nose, [0.016 * u, 0.016 * u, 0.02 * u]) * 0.45;
      const m = lobe(q, mouth, [0.034 * u, 0.019 * u, 0.03 * u]);
      lips =
        smoothstep(0.02, 0.3, m) *
        smoothstep(0.06, 0.3, d[1] - d[0] * 0.6 + 0.1);
      livor += orbit * 0.7 * style.orbits + gaunt * 0.25;
      // Behind and below, blood pooled when the body lay on its back.
      livor += smoothstep(0.02, -0.09, z - at.head[2]) * 0.35;
      overlay = style.scan * face.mask(q, n, o);
    } else
      livor +=
        smoothstep(at.left.hand[1] + 0.12, at.left.hand[1] - 0.1, y) * 0.45;
    const wl = clamp01(
        smoothstep(0.02, 0.62, big * 0.85 + mid * 0.75 + small * 0.12 + livor),
      ),
      ws =
        clamp01(
          smoothstep(
            0,
            0.6,
            fbm(x * 9 + 31, y * 9, z * 9, 3) + mid * 0.3 + sallow,
          ),
        ) *
        (1 - wl * 0.6),
      wg =
        clamp01(
          smoothstep(
            0.1,
            0.6,
            fbm(x * 5 + 77, y * 5, z * 5, 3) + small * 0.1 + green,
          ),
        ) * 0.75;
    const marble =
      style.livedo *
      (1 -
        smoothstep(
          0.03,
          0.2,
          net(noise, x * 52 + mid * 1.6, y * 52 + big, z * 52 + mid),
        )) *
      clamp01(0.35 + fbm(x * 12, y * 12 + 40, z * 12, 2) * 1.7) *
      (1 - layers.hair[o]);
    // Pores, creases and stains of real dead skin, wrapped around the body.
    const [px, py, pz] = [
      x * tile + shift[0],
      y * tile + shift[1],
      z * tile + shift[2],
    ];
    let [ax, ay, az] = [n[o * 3] ** 4, n[o * 3 + 1] ** 4, n[o * 3 + 2] ** 4];
    const total = ax + ay + az;
    ax /= total;
    ay /= total;
    az /= total;
    const wrap = (plane) =>
      (ax > 0.02 ? lookup(plane, pz, py) * ax : 0) +
      (ay > 0.02 ? lookup(plane, px, pz) * ay : 0) +
      (az > 0.02 ? lookup(plane, px, py) * az : 0);
    const bald = 1 - layers.hair[o];
    const hide = style.hide * bald;
    const uv = overlay > 0.01 ? face.uv(q) : null;
    const chroma = isFace ? 0.55 : 0.4;
    const scalpHair = layers.hair[o];
    const tress = scalpHair > 0 ? strands(noise, x, y, z - at.head[2]) : null;
    if (tress) layers.height[o] += tress.relief * scalpHair;
    for (let k = 0; k < 3; k++) {
      let ground = palette[0][k];
      ground = mix(ground, palette[2][k], ws);
      ground = mix(ground, palette[3][k], wg);
      ground = mix(ground, palette[1][k], wl);
      // Keep part of the person's own complexion.
      ground = mix(ground, own[k] + style.fade, style.complexion);
      let v =
        ground +
        style.shade +
        dark * style.photo +
        (d[k] - dark) * chroma * (1 - lips);
      if (hide) v += wrap(art.skin.planes[k]) * hide;
      if (uv)
        v += samplePlane(art.face.planes[k], 1024, uv[0], uv[1]) * overlay;
      v += marble * [0.16, 0.34, 0.2][k];
      v +=
        (orbit * 0.5 + orbit * orbit * 0.85) *
        (0.75 + mid * 1.1 + small * 0.4) *
        style.sockets *
        [0.72, 1.08, 0.98][k];
      v += gaunt * style.sockets * (0.8 + mid) * [0.4, 0.52, 0.5][k];
      v += lips * [0.42, 0.62, 0.5][k];
      // Shadow and dirt in every fold.
      v += deep * [0.34, 0.46, 0.5][k] + (1 - ao) * [0.75, 0.95, 1.0][k];
      if (tress) {
        const greasy =
          Math.max(
            style.mane ? 1.5 : 0,
            mix(a[k], (a[0] + a[1] + a[2]) / 3, 0.55),
          ) *
            0.75 +
          style.hair.dark +
          (k - 1) * 0.1 +
          tress.shade +
          deep * 0.4 +
          (1 - ao);
        v = mix(v, greasy, scalpHair);
      }
      color[o * 3 + k] = Math.exp(-Math.max(0.12, v));
    }
    if (bare > 0) {
      // Where the tufts came out: broken stubs, inflamed skin.
      const stub =
        smoothstep(0.3, 0.55, N(x * 760, y * 760, z * 760)) * bare * 0.55;
      for (let k = 0; k < 3; k++) color[o * 3 + k] *= Math.exp(-stub);
      layers.red[o] += bare * clamp01(0.25 + mid * 1.4) * 0.7;
    }
    if (style.burnt) char(o, x, y, z, big, mid, bald);
    if (hide) layers.height[o] += wrap(art.skin.relief) * 0.00016 * hide;
    if (uv)
      layers.height[o] +=
        samplePlane(art.face.relief, 1024, uv[0], uv[1]) * 0.0009 * overlay;
    const cracks =
      lips * smoothstep(0.1, 0.5, N(x * 620, y * 60, z * 200) + small * 0.3);
    layers.scab[o] = Math.max(layers.scab[o], cracks * 0.55);
    layers.height[o] -= cracks * 0.00025;
    layers.dirt[o] +=
      bald *
      style.dirt *
      (0.1 + deep * 0.55 + clamp01(mid * 1.4 - 0.1) * 0.35 + (1 - ao) * 0.5);
    layers.wet[o] = Math.max(
      layers.wet[o],
      bald *
        style.sweat *
        clamp01(0.35 + gloss[o] * 0.8 + mid * 0.5) *
        (1 - lips * 0.7),
    );
    if (layers.skin[o] < 0.98) {
      const w = layers.skin[o];
      const under = [color[o * 3], color[o * 3 + 1], color[o * 3 + 2]];
      cloth(o, x, y, z, c, cavity, ao, big, mid, small);
      for (let k = 0; k < 3; k++)
        color[o * 3 + k] = mix(color[o * 3 + k], under[k], w);
    }
  }

  /** Black crust, split over raw flesh. */
  function char(o, x, y, z, big, mid, bald) {
    const burn =
      smoothstep(0.12, -0.2, big + mid * 0.6 - style.burnt + 0.5) * bald;
    if (burn <= 0) return;
    const split =
      1 -
      smoothstep(
        0.02,
        0.09,
        net(noise, x * 74 + mid * 2, y * 74, z * 74 + big * 2),
      );
    for (let k = 0; k < 3; k++)
      color[o * 3 + k] = mix(
        color[o * 3 + k],
        [0.034, 0.027, 0.023][k] * (1 + mid),
        burn * 0.9,
      );
    layers.raw[o] = Math.max(
      layers.raw[o],
      split * burn * clamp01(0.5 + mid * 2),
    );
    layers.height[o] += burn * (0.0004 - split * 0.0011);
    layers.red[o] += smoothstep(0, 0.5, burn) * (1 - burn) * 1.6;
  }

  function cloth(o, x, y, z, c, cavity, ao, big, mid, small) {
    const grey = luma(...c);
    const deep = clamp01(-cavity),
      proud = clamp01(cavity);
    // Weeks of filth: washed-out dye, brown film, darker folds.
    const film = smoothstep(-0.38, 0.48, big * 0.95 + mid * 0.6);
    const streaks = smoothstep(
      0.05,
      0.6,
      N(x * 31, y * 3.4, z * 31) + mid * 0.7,
    );
    // Sweat and worse, yellow at the collar and under the arms.
    const sweat =
      lobe(
        [x, y, z],
        [0, at.neck[1] - 0.03, at.neck[2] + 0.02],
        [0.17, 0.13, 0.17],
      ) +
      lobe(
        [Math.abs(x), y, z],
        [at.left.arm[0] - 0.02, at.left.arm[1] - 0.12, at.left.arm[2]],
        [0.09, 0.14, 0.12],
      );
    const specks = smoothstep(
      0.42,
      0.6,
      N(x * 210, y * 210, z * 210) + mid * 0.3,
    );
    // Where the body lay, crawled and was dragged.
    const soil = smoothstep(
      0.02,
      0.17,
      fbm(x * 4.2 + 40, y * 3.1, z * 4.2, 5) + deep * 0.06,
    );
    const mud =
      smoothstep(0.62, 0.02, y + mid * 0.35 + small * 0.05) * style.mud;
    const weave = N(x * 700, y * 700, z * 700) * 0.05;
    // Fire: singed brown, then black with flecks of ash.
    const fire = style.burnt
      ? style.burnt * 0.8 -
        0.36 -
        big -
        mid * 0.3 -
        small * 0.16 -
        N(x * 90, y * 90, z * 90) * 0.08
      : -1;
    let singed = smoothstep(-0.2, 0.02, fire),
      scorch =
        smoothstep(-0.03, 0.07, fire) *
        (1 - 0.4 * smoothstep(0.3, 0.6, N(x * 260, y * 260, z * 260)));
    // A helmet does not drink the filth; soot clouds it, streaked by the rain.
    const hard = part[o] >= GEAR ? 0.35 : 1;
    if (hard < 1 && style.burnt) {
      singed = 0.8;
      scorch = 0.72 + big * 0.35 + mid * 0.12 + N(x * 46, y * 5, z * 46) * 0.16;
    }
    for (let k = 0; k < 3; k++) {
      let v = mix(c[k], grey * [1.06, 1, 0.9][k], style.washed);
      v = -Math.log(Math.max(v, 0.012));
      // Black cloth fades to a dusty grey, white cloth never stays white.
      v =
        v < 1.85
          ? 1.85 - (1.85 - v) * 0.3
          : v > 2.9
            ? 2.9 + (v - 2.9) * 0.35
            : v;
      v +=
        style.grime *
        (film * [0.55, 0.7, 0.95][k] * hard +
          streaks * [0.22, 0.3, 0.42][k] +
          specks * [0.3, 0.36, 0.42][k] +
          clamp01(sweat * (0.8 + mid)) * [0.16, 0.42, 0.95][k] +
          soil * [0.4, 0.52, 0.74][k] * hard +
          deep * [0.6, 0.7, 0.8][k]);
      v += (1 - ao) * [1.0, 1.06, 1.1][k] - proud * 0.15 + weave;
      v +=
        mud * [0.75, 0.98, 1.3][k] * (0.6 + 0.5 * clamp01(0.5 + small + mid));
      v += singed * [0.3, 0.5, 0.85][k] + scorch * [1.5, 1.45, 1.2][k];
      color[o * 3 + k] = Math.exp(-v);
    }
    // Rings where fluids spread and dried, several times over.
    const t = fbm(x * 5.2 + 11, y * 4.4, z * 5.2, 4) + small * 0.015;
    let ring = 0;
    for (const level of [0.05, 0.19, 0.33]) {
      const e = (t - level) / 0.022;
      ring += Math.exp(-e * e) * 0.85 + smoothstep(0, 3, e) * 0.3;
    }
    layers.tide[o] = ring * style.stains;
  }
}

/** Where a point of this head falls on the flat study of a wasted face. */
function faceMap(at, style) {
  const e = at.left.eye;
  const zc = at.head[2] + 0.004;
  const knots = [
    [e[1] + 0.085 * at.unit, 0.04],
    [e[1] + 0.016 * at.unit, 0.262],
    [e[1], 0.336],
    [at.nose[1], 0.492],
    [at.mouth[1], 0.714],
    [at.chin[1], 0.88],
    [at.chin[1] - 0.03, 1],
  ];
  const te = Math.atan2(e[0], e[2] - zc);
  const uv = (p) => {
    let v = 0;
    if (p[1] < knots[0][0])
      for (let i = 1; i < knots.length; i++) {
        const [y1, v1] = knots[i],
          [y0, v0] = knots[i - 1];
        if (p[1] >= y1 || i === knots.length - 1) {
          v = v0 + ((v1 - v0) * (y0 - p[1])) / (y0 - y1);
          break;
        }
      }
    const s = style.mirror ? -1 : 1;
    const a = (Math.atan2(p[0], Math.max(0.001, p[2] - zc)) / te) * s;
    const k = Math.abs(a);
    const off = k < 1 ? k * 0.178 : 0.178 + (k - 1) * 0.12;
    return [
      0.5 + Math.sign(a) * Math.min(off, 0.47),
      Math.min(0.98, Math.max(0.02, v)),
    ];
  };
  return {
    uv,
    mask(p, n, o) {
      if (p[2] < zc + 0.005 || n[o * 3 + 2] < 0.02) return 0;
      const [u, v] = uv(p);
      let w =
        smoothstep(0.05, 0.13, Math.min(u, 1 - u)) *
        smoothstep(0.03, 0.1, v) *
        (1 - smoothstep(0.9, 0.97, v)) *
        smoothstep(0.02, 0.2, n[o * 3 + 2]);
      // The study has empty sockets and an open mouth.
      for (const f of at.sides) {
        const d =
          Math.hypot((p[0] - f.eye[0]) / 0.021, (p[1] - f.eye[1]) / 0.0135) /
          at.unit;
        w *= smoothstep(0.75, 1.3, d);
      }
      const m =
        Math.hypot((p[0] - at.mouth[0]) / 0.034, (p[1] - at.mouth[1]) / 0.017) /
        at.unit;
      return w * smoothstep(0.75, 1.35, m);
    },
  };
}

/** Mix the layers into the three maps of the pack. */
function compose({ map, frames, layers, photo, special, style, noise, raw }) {
  const { width, height, position: p, normal: n, part, tri } = map;
  const count = width * height;
  const planes = Array.from({ length: 10 }, () => new Float32Array(count));
  const [R, G, B, X, Y, Z, F, Q, S, E] = planes;
  const N = noise.noise;
  const L = layers;
  const step = (o, q) =>
    tri[q] >= 0 &&
    part[q] === part[o] &&
    Math.abs(p[o * 3] - p[q * 3]) +
      Math.abs(p[o * 3 + 1] - p[q * 3 + 1]) +
      Math.abs(p[o * 3 + 2] - p[q * 3 + 2]) <
      0.012;
  for (let o = 0; o < count; o++) {
    const t = tri[o];
    if (t < 0) continue;
    const x = p[o * 3],
      y = p[o * 3 + 1],
      z = p[o * 3 + 2];
    let c = [
      photo.color[o * 3],
      photo.color[o * 3 + 1],
      photo.color[o * 3 + 2],
    ];
    const skin = part[o] === BODY || part[o] === SKIN ? L.skin[o] : 0;
    let rough, sss;
    if (raw) {
      rough = 0.7;
      sss = 0;
    } else if (special[o] >= 0) {
      rough = special[o];
      sss = part[o] === MOUTH || part[o] >= FLESH ? 0.7 : 0.35;
    } else {
      const hair = L.hair[o];
      const hole = L.hole[o];
      const vein = L.vein[o] * (1 - hair),
        red = Math.min(1.6, L.red[o]) * (1 - hair * 0.7),
        dirt = Math.min(1.5, L.dirt[o]),
        tide = L.tide[o];
      const blood = L.blood[o],
        bile = L.bile[o];
      const grain = N(x * 520, y * 520, z * 520),
        clot = N(x * 95, y * 95, z * 95 + 5);
      if (hole > 0) {
        // Behind a tear: skin in the dark, or raw flesh.
        const under = [0.075, 0.052, 0.042];
        c = c.map((v, k) => mix(v, under[k] * (0.7 + grain * 0.3), hole));
      }
      const peel = L.peel[o];
      if (peel > 0) {
        const dermis = [
          0.115 + clot * 0.05,
          0.04 + clot * 0.022,
          0.026 + clot * 0.012,
        ];
        c = c.map((v, k) => mix(v, dermis[k] * (1 + grain * 0.2), peel * 0.85));
      }
      const rawness = L.raw[o] * (hole > 0 ? hole : 1);
      c = c.map(
        (v, k) =>
          v *
          Math.exp(
            -(
              vein * VEIN[k] +
              red * RED[k] +
              dirt * DIRT[k] +
              tide * TIDE[k] +
              bile * BILE[k]
            ),
          ),
      );
      if (rawness > 0) {
        const fibre = clamp01(0.5 + clot * 0.8 + grain * 0.3);
        const meat = [
          0.105 + fibre * 0.09,
          0.016 + fibre * 0.016,
          0.013 + fibre * 0.011,
        ];
        c = c.map((v, k) => mix(v, meat[k], clamp01(rawness)));
      }
      if (L.pus[o] > 0) {
        const pus = [0.42, 0.34, 0.14];
        c = c.map((v, k) =>
          mix(v, pus[k] * (0.8 + grain * 0.3), L.pus[o] * 0.8),
        );
      }
      if (L.scab[o] > 0) {
        const crust = [0.052 + clot * 0.02, 0.019, 0.013];
        c = c.map((v, k) => mix(v, crust[k], clamp01(L.scab[o]) * 0.9));
      }
      if (blood > 0) {
        // Cloth drinks it and goes dark; on skin it cracks and flakes.
        const thick = blood * mix(1.75 + clot * 0.4, 1.3 + clot * 0.6, skin);
        const cover = 1 - Math.exp(-thick * thick * 1.7);
        // Thin films stay red-brown, clots are nearly black.
        const pool = clamp01(
          0.35 +
            N(x * 44, y * 26, z * 44 + 7) * 0.95 +
            clot * 0.35 +
            (thick - 1.2) * 0.3,
        );
        const dry = [
          mix(0.066, 0.013, pool),
          mix(0.0102, 0.0032, pool),
          mix(0.007, 0.0028, pool),
        ].map((v) => v * mix(0.4, 1, skin));
        const fold = 1 + L.cavity[o] * 0.45 + grain * 0.25;
        c = c.map((v, k) =>
          mix(v * Math.exp(-thick * BLOOD[k] * 0.62), dry[k] * fold, cover),
        );
      }
      const wet = L.wet[o];
      const bare = skin * (1 - hair);
      // The lamp sits next to the lens: a smooth surface turns grey under its
      // own reflection, so only what is really wet may shine.
      rough = mix(
        0.96 - photo.gloss[o] * 0.1,
        0.8 - photo.gloss[o] * 0.16,
        bare,
      );
      rough = mix(rough, 0.66, hair);
      const sheen = clamp01(wet) * clamp01(0.35 + clot * 0.9 + grain * 0.5);
      rough = mix(rough, 0.42, sheen * (0.2 + 0.8 * bare));
      rough = mix(rough, 0.36, clamp01(rawness));
      rough = mix(rough, 0.92, clamp01(L.scab[o]) * 0.8);
      rough = mix(
        rough,
        mix(0.9, 0.74, skin) + clot * 0.1,
        clamp01(blood * 1.4),
      );
      rough = mix(rough, 0.6, clamp01(L.damp[o]) * 0.7);
      rough = clamp01(rough + grain * 0.06);
      if (L.damp[o] > 0) c = c.map((v) => v * (1 - 0.45 * clamp01(L.damp[o])));
      sss = bare * (1 - clamp01(blood) * 0.7) * (1 - clamp01(L.scab[o]) * 0.8);
    }
    F[o] = clamp01(L.fresh[o]);
    R[o] = c[0];
    G[o] = c[1];
    B[o] = c[2];
    Q[o] = rough;
    S[o] = sss;
    E[o] = part[o] === EYE_L || part[o] === EYE_R ? 1 : 0;

    // Relief: photographed normals, then the slope of the painted height.
    const col = o % width;
    const right = col < width - 1 && step(o, o + 1),
      left = col > 0 && step(o, o - 1),
      down = o + width < count && step(o, o + width),
      up = o >= width && step(o, o - width);
    const H = L.height;
    const hx =
      right && left
        ? (H[o + 1] - H[o - 1]) / 2
        : right
          ? H[o + 1] - H[o]
          : left
            ? H[o] - H[o - 1]
            : 0;
    const hy =
      down && up
        ? (H[o + width] - H[o - width]) / 2
        : down
          ? H[o + width] - H[o]
          : up
            ? H[o] - H[o - width]
            : 0;
    const U = [frames.u[t * 3], frames.u[t * 3 + 1], frames.u[t * 3 + 2]],
      V = [frames.v[t * 3], frames.v[t * 3 + 1], frames.v[t * 3 + 2]];
    const m = [n[o * 3], n[o * 3 + 1], n[o * 3 + 2]];
    const d = normalize([0, 1, 2].map((k) => photo.detail[o * 3 + k]));
    const bent = normalize(
      d.map((v, k) => v - (hx * width * U[k] + hy * height * V[k])),
    );
    // Into the frame three.js derives from the UVs: the longer of the two
    // gradients is normalised, the other keeps their ratio.
    const flat = (g) => {
      const w = dot(g, m);
      return g.map((v, k) => v - m[k] * w);
    };
    const T = flat(U),
      W = flat(V).map((v) => -v);
    const longest = Math.max(Math.hypot(...T), Math.hypot(...W)) || 1;
    for (let k = 0; k < 3; k++) {
      T[k] /= longest;
      W[k] /= longest;
    }
    const out = Math.max(0.08, dot(bent, m));
    const a = dot(T, T),
      b = dot(T, W),
      e = dot(W, W),
      rx = dot(bent, T),
      ry = dot(bent, W);
    const det = a * e - b * b;
    let tx = 0,
      ty = 0;
    if (det > 1e-5) {
      tx = (rx * e - ry * b) / det;
      ty = (ry * a - rx * b) / det;
    }
    const l = Math.hypot(tx, ty, out) || 1;
    X[o] = tx / l;
    Y[o] = ty / l;
    Z[o] = out / l;
  }
  padIslands([R, G, B, X, Y, Z, F, Q, S], map.covered, width, height);
  const color = new Uint8Array(count * 4),
    normal = new Uint8Array(count * 4),
    mask = new Uint8Array(count * 4);
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let o = 0; o < count; o++) {
    color.set(
      [byte(toSrgb(R[o])), byte(toSrgb(G[o])), byte(toSrgb(B[o])), 255],
      o * 4,
    );
    normal.set(
      [byte(X[o] / 2 + 0.5), byte(Y[o] / 2 + 0.5), byte(Z[o] / 2 + 0.5), 255],
      o * 4,
    );
    // glTF: G roughness, B metalness (its factor is 0, so the shader can read
    // how much light passes through the flesh there). R: fresh blood. A: eyes, never
    // quite transparent, or resampling would drop the other channels.
    mask.set(
      [byte(F[o]), byte(Q[o]), byte(S[o]), 255 - Math.round(E[o] * 160)],
      o * 4,
    );
  }
  return { color, normal, mask };
}
