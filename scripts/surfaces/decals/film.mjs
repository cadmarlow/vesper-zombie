// How dried blood looks, from the thickness of its film alone (1 = as thick as
// a standing drop): translucent red-brown where thin, nearly black and shiny
// where thick.
import { clamp, mix, step } from "../sheet.mjs";

// The veil of the lens adds grey: a brown with much blue in it would turn
// mauve on a pale floor.
const THIN = [0.12, 0.021, 0.0078],
  THICK = [0.021, 0.0018, 0.001],
  OLD = [0.033, 0.0056, 0.0027],
  // Minutes old: no brown yet.
  RUNNY = [0.125, 0.0068, 0.0046],
  DEEP = [0.0105, 0.0007, 0.0006];

// `dry` (0..1) marks what has turned to a dull brown-black crust. `tone`: a
// wide thin film lies in full light on a pale floor and must stay dark.
export function blood(
  s,
  film,
  { seed = 1, dry = null, fresh = false, tone = 1 } = {},
) {
  const mottle = s.fbm(34, { octaves: 5, seed: seed + 400 }),
    grain = s.fbm(4, { octaves: 4, seed: seed + 401, gain: 0.6 });
  const alpha = s.field(),
    rough = s.field(0.6),
    height = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const t = Math.max(0, film[i]),
      old = dry ? clamp(dry[i]) : 0,
      thick = 1 - Math.exp(-t * 4.6);
    for (let c = 0; c < 3; c++)
      color[c][i] =
        mix(
          fresh ? mix(RUNNY[c], DEEP[c], thick) : mix(THIN[c], THICK[c], thick),
          OLD[c],
          old * Math.min(1, thick * 1.5) * 0.92,
        ) *
        tone *
        (1 + 0.2 * mottle[i] + 0.12 * grain[i]);
    alpha[i] = 1 - Math.exp(-t * 13);
    // A lamp next to the lens turns any half-gloss grey: what is dry must be
    // really dull, what is wet really sharp.
    rough[i] = mix(
      fresh ? 0.1 : mix(0.94, 0.17, step(0.3, 0.56, t)) + 0.03 * grain[i],
      0.97 + 0.03 * grain[i],
      old,
    );
    height[i] = 0.8 * (1 - Math.exp(-t * 1.5)) + 0.06 * old * grain[i];
  }
  // Real relief would be lost at 3 mm per pixel: the rim has to catch the lamp.
  return { color, alpha, rough, height, gain: 2.4 };
}

// Liquid rounds its outline off: a mask is blurred and cut again. Returns the
// distance to the shore in millimetres, positive inside.
export function pour(s, mask, round) {
  const soft = s.blur(mask, round);
  const dry = new Uint8Array(s.n),
    wet = new Uint8Array(s.n);
  for (let i = 0; i < s.n; i++) (soft[i] > 0.5 ? wet : dry)[i] = 1;
  const inside = s.distance(dry),
    outside = s.distance(wet);
  const depth = s.field(
    (i) => (wet[i] ? inside[i] - 0.5 : 0.5 - outside[i]) / s.mm,
  );
  return s.blur(depth, 0.7 / s.mm);
}

// Wet skin pressed on a wall. `depth` is the distance to the edge of the skin
// in millimetres, `press` how hard it touched (0..1). Where it barely touched
// the film breaks up; where it pressed, blood is squeezed out in places.
export function contact(s, depth, press, load, seed) {
  const tear = s.fbm(3, { octaves: 3, seed: seed + 410, gain: 0.65 }),
    patch = s.fbm(15, { octaves: 5, seed: seed + 411, gain: 0.55 }),
    broad = s.fbm(46, { octaves: 3, seed: seed + 412 });
  return s.field((i) => {
    const d = depth[i] + 0.7 * tear[i] + 0.5 * patch[i];
    if (d <= -0.5) return 0;
    const wet = load * (0.35 + 0.75 * press[i]) * (1 + 0.45 * broad[i]);
    const cover = step(
      -0.06,
      0.34,
      wet + 0.46 * patch[i] + 0.3 * tear[i] - 0.36,
    );
    const rim =
      Math.exp(-(((d - 0.9) / 1) ** 2)) *
      step(0, 0.7, patch[i] + 0.8 * broad[i]);
    return (
      step(-0.5, 0.5, d) *
      cover *
      Math.max(0.02, wet * (0.19 + 0.13 * patch[i] + 0.1 * tear[i] + 0.2 * rim))
    );
  });
}

// A run down a wall: wide where it leaves the stain, thin once it has drained,
// with a bead where it stopped.
export function run(r, x, y, length, radius) {
  const path = [],
    parts = Math.max(6, Math.round(length / 9));
  let lean = 0;
  for (let q = 0; q <= parts; q++) {
    const t = q / parts;
    path.push([
      x,
      y,
      radius *
        (1.7 - 0.95 * step(0, 0.16, t) + 0.45 * step(0.86, 1, t)) *
        (0.88 + 0.24 * r()),
    ]);
    lean = lean * 0.75 + (r() - 0.5) * 0.9;
    x += lean;
    y += length / parts;
  }
  return path;
}

// Film of a set of runs (Sheet.strokes): two thick edges, a drained middle.
export function runs(s, paths, strength = 1) {
  const line = s.strokes(paths, 1);
  return s.field((i) => {
    if (line.d[i] > 0.4) return 0;
    const side = Math.min(1, Math.abs(line.s[i])),
      edge = 1 - step(-0.5, 0.4, line.d[i]);
    const bead = step(0.88, 0.98, line.t[i]);
    return strength * edge * (0.2 + 0.3 * side ** 4 + 0.6 * bead);
  });
}
