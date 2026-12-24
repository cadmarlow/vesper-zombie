// What the skin hides: eyeballs, teeth, and the inside of open wounds. These
// painters own their texels: colour, relief and wetness at once.
import { clamp01, mix, smoothstep } from "./noise.mjs";
import { luma, srgb } from "./pixels.mjs";
import { EYE_L, FLESH } from "./sculpt.mjs";

const blend = (a, b, t) => a.map((v, k) => mix(v, b[k], t));

/** A dead eye: cornea gone milky, sclera dried where the lids stayed open. */
export function paintEye({ map, layers, photo, at, style, noise, special }, o) {
  const p = map.position;
  const right = map.part[o] !== EYE_L;
  const eye = { ...style.eye, ...(right ? style.eyeR : style.eyeL) };
  const c = (right ? at.right : at.left).eye;
  const [gx, gy] = eye.gaze;
  const x = (p[o * 3] - c[0]) * 1000 - gx,
    y = (p[o * 3 + 1] - c[1]) * 1000 - gy;
  const N = noise.noise,
    s = right ? 40 : 0;
  const r = Math.hypot(x, y);
  const ex = x + gx,
    ey = y + gy;
  const mottle = noise.fbm(ex * 0.35 + s, ey * 0.35, 3, 3);
  let color = blend(
    srgb(158, 146, 122),
    srgb(132, 104, 88),
    clamp01(0.4 + mottle * 1.4),
  );
  // Vessels crawl from the corners towards the iris.
  const reach = smoothstep(4.5, 11, Math.hypot(ex, ey * 1.4));
  const a = Math.atan2(y, x);
  let vessel = 0;
  for (const [f, w] of [
    [5, 1],
    [11, 0.7],
    [23, 0.45],
  ]) {
    const q = N(a * f + s + N(r * 0.7, a * 3, s) * 1.6, r * 0.24, f);
    vessel = Math.max(vessel, (1 - smoothstep(0.03, 0.14, Math.abs(q))) * w);
  }
  const blood = clamp01(eye.blood + mottle * 0.6);
  color = color.map(
    (v, k) =>
      v *
      Math.exp(
        -(vessel * (0.25 + reach) + blood * 1.3 * smoothstep(3, 9, r)) *
          [0.3, 1.35, 1.25][k],
      ),
  );
  // Tache noire: a brown band across the part the lids left bare.
  const band =
    Math.exp(-(((ey + N(ex * 0.5, 2, s) * 0.8) / 2.1) ** 2)) *
    smoothstep(5.2, 7, r) *
    eye.dry;
  color = color.map((v, k) => v * Math.exp(-band * [0.75, 1.15, 1.35][k]));
  const iris = eye.iris.map(
    (v) =>
      v * (0.7 + 0.5 * N(a * 14, r * 0.5, s) + 0.35 * N(a * 41, r * 0.9, s)),
  );
  const milk = srgb(...eye.milk);
  const film = clamp01(
    eye.cloud + N(ex * 0.42 + s, ey * 0.42, 9) * 0.5 - r * 0.03,
  );
  let disc = blend(
    iris,
    [0.006, 0.006, 0.006],
    1 -
      smoothstep(eye.pupil - 0.35, eye.pupil + 0.25, r + N(a * 2, 1, s) * 0.3),
  );
  disc = blend(disc, milk, film);
  disc = blend(
    disc,
    disc.map((v) => v * 0.35),
    smoothstep(4.6, 5.9, r) * 0.7,
  );
  const isIris = 1 - smoothstep(5.6, 6.5, r + N(a * 3, 5, s) * 0.25);
  color = blend(color, disc, isIris);
  if (eye.burst) {
    // The globe ruptured: only jelly and clots are left.
    const pulp = clamp01(0.5 + noise.fbm(ex * 0.5, ey * 0.5, s, 3) * 1.6);
    color = blend(
      color,
      blend([0.02, 0.003, 0.003], [0.17, 0.03, 0.022], pulp),
      eye.burst,
    );
    layers.height[o] += (pulp - 0.5) * 0.0012 * eye.burst;
  }
  // The lids throw their shadow on it, and tears of dirt collect below.
  const lid =
    1 -
    0.72 * smoothstep(1.2, 6.2, ey) -
    0.4 * smoothstep(-3, -7, ey) -
    0.35 * smoothstep(8.5, 12, Math.abs(ex));
  photo.color.set(
    color.map((v) => v * Math.max(0.08, lid) * 0.84 * style.eyeLight),
    o * 3,
  );
  layers.height[o] +=
    isIris * Math.sqrt(Math.max(0, 1 - (r / 6.6) ** 2)) * 0.0009;
  special[o] = mix(0.2, 0.45, clamp01(eye.cloud * 0.25 + band));
}

/** Teeth, gums and tongue, from the photograph of clean ones. */
export function paintMouth(
  { map, layers, photo, at, style, noise, special },
  o,
) {
  const p = map.position;
  const c = [
    photo.color[o * 3],
    photo.color[o * 3 + 1],
    photo.color[o * 3 + 2],
  ];
  const [x, y, z] = [p[o * 3], p[o * 3 + 1], p[o * 3 + 2]];
  // The photograph fades to black towards the throat: judge by the hue.
  const light = (luma(...c) + 0.002) ** 0.38;
  const tooth =
    (1 - smoothstep(0.42, 0.66, (c[0] - c[2]) / (c[0] + 0.004))) *
    smoothstep(0.012, 0.03, c[1]);
  const spot = noise.fbm(x * 260, y * 200, z * 260, 3),
    wide = noise.fbm(x * 70 + 4, y * 70, z * 70, 2);
  const cavity = layers.cavity[o];
  const each = noise.noise(x * 128 + 3.3, y > at.mouth[1] ? 3.4 : 9.4, 1.6);
  const stain = clamp01(
    0.5 + spot * 0.7 + wide * 0.7 + each * 1.5 - cavity * 0.6,
  );
  const enamel = blend(srgb(190, 168, 116), srgb(78, 48, 26), stain).map(
    (v) => v * (0.25 + light) * Math.exp(Math.min(0, cavity) * 1.6),
  );
  const film = clamp01(style.gore * (0.3 + wide * 1.3));
  const teeth = enamel.map((v, k) => v * Math.exp(-film * [0.45, 1.7, 1.9][k]));
  const gum = blend(
    [0.12, 0.026, 0.026],
    [0.03, 0.01, 0.013],
    clamp01(0.5 + wide * 1.2),
  ).map((v) => v * (0.3 + light * 1.6));
  const ao = layers.ao[o];
  photo.color.set(
    blend(gum, teeth, tooth).map((v) => v * mix(tooth * 0.45, 1, ao)),
    o * 3,
  );
  special[o] = mix(0.24, 0.36, tooth * stain);
}

/**
 * Two rows of teeth along b = 0, each tooth with its own length and rot.
 * Sizes in metres: width, length, half the gap between the rows.
 */
function row(N, a, b, [width, length, gap], wobble) {
  const upper = b > 0 ? 1 : 0;
  const up = Math.abs(b) - gap;
  const s = a / width + upper * 0.5 + wobble;
  const id = Math.floor(s);
  const each = N(id * 7.7 + 0.4, upper * 6.3 + 2.6, 1.7) * 1.8;
  const cell = Math.abs(s - id - 0.5) * 2;
  const t = up / (length * (1 + each * 0.22));
  const lost = each < -0.62 ? 0 : 1;
  return {
    tooth:
      lost *
      (1 - smoothstep(0.76, 0.95, cell + smoothstep(0.55, 1, t) * 0.35)) *
      (1 - smoothstep(0.86, 1, t)) *
      smoothstep(0, 0.0009, up),
    dome: Math.sqrt(Math.max(0, 1 - cell * cell)),
    stain:
      0.32 +
      each * 0.55 +
      smoothstep(0.35, 1, t) * 0.55 +
      smoothstep(0.6, 0.95, cell) * 0.35,
    out: smoothstep(0, 0.0014, up - (1 - lost) * 0.004),
  };
}

/** The bottom of an open wound; `cut.kind` says what was under the skin. */
export function paintFlesh({ map, layers, photo, noise, cuts, special }, o) {
  const cut = cuts[map.part[o] - FLESH];
  const p = map.position;
  const q = [p[o * 3], p[o * 3 + 1], p[o * 3 + 2]];
  const { a, b, c, h, r } = cut.where(q);
  const x = a / cut.size[0],
    y = b / cut.size[1];
  const N = noise.noise,
    fbm = noise.fbm;
  const fine = N(q[0] * 700, q[1] * 700, q[2] * 700),
    lump = fbm(q[0] * 80, q[1] * 80, q[2] * 80, 3);
  const edge = cut.kind === "bowel" ? 0 : smoothstep(0.62, 0.98, r);
  // Torn muscle: bundles side by side, each with its own tone, frayed and
  // broken off here and there. A texel is about 1 mm: nothing finer.
  const lane = b * 185 + lump * 1.3 + N(a * 36, b * 48, 5) * 1.1;
  const id = Math.floor(lane);
  const round = Math.sqrt(Math.max(0, 1 - (2 * (lane - id) - 1) ** 2));
  const strand =
    N(id * 5.3 + 1.7, a * 18, 2.4) * 0.7 +
    fbm(a * 48 + id * 3.1, b * 240, h * 90, 2) * 0.5;
  const broken = smoothstep(0.12, 0.42, N(a * 58 + id * 9.1, id * 3.7, 7.3));
  let color = blend(
    [0.034, 0.005, 0.0045],
    [0.18, 0.034, 0.026],
    clamp01(0.46 + strand * 1.3),
  ).map((v) => v * (0.3 + 0.7 * round) * (1 - broken * 0.65));
  let height =
    round * 0.0018 - broken * 0.0022 + strand * 0.0006 + lump * 0.0012;
  let rough = 0.24 + fine * 0.05;
  let clotted = 1,
    bony = 0,
    dry = 0; // holes stay black: no gloss on them
  if (cut.kind === "ribs") {
    const tilt = b + a * (cut.tilt ?? 0.25) + lump * 0.004;
    const s = tilt / 0.027 - Math.floor(tilt / 0.027);
    const bar =
      smoothstep(0.22, 0.34, s) *
      (1 - smoothstep(0.66, 0.78, s)) *
      (1 - smoothstep(0.72, 0.96, r));
    const film = clamp01(0.4 + lump * 1.4 + fine * 0.3);
    const bone = blend(
      srgb(172, 156, 128),
      srgb(96, 50, 38),
      clamp01(0.45 + lump * 1.5),
    ).map((v, k) => v * Math.exp(-film * [0.5, 1.5, 1.7][k]));
    color = blend(
      color.map((v) => v * mix(0.3, 1, bar)),
      bone,
      bar * clamp01(0.95 - Math.max(0, lump) * 0.9),
    );
    height += bar * Math.sqrt(Math.max(0, 1 - ((s - 0.5) / 0.3) ** 2)) * 0.0075;
    rough = mix(rough, 0.42, bar);
    clotted = 1 - bar * 0.6;
    bony = bar;
  } else if (cut.kind === "guts") {
    // Loops of intestine: contour lines of a slow noise, rounded into tubes.
    const f = fbm(a * 21 + 7, b * 24, 3.3, 2) * 3.1 + a * 9;
    const s = f - Math.floor(f);
    const tube = Math.sqrt(Math.max(0, 1 - (2 * s - 1) ** 2));
    const inner = 1 - smoothstep(0.66, 0.9, r);
    const vessel = 1 - smoothstep(0.02, 0.1, Math.abs(N(a * 210, b * 210, 4)));
    const loop = blend(
      srgb(112, 58, 52),
      srgb(62, 36, 36),
      clamp01(0.5 + lump * 1.5),
    ).map(
      (v, k) =>
        v *
        (0.06 + 0.94 * tube ** 1.4) *
        Math.exp(-vessel * [0.3, 0.9, 0.7][k]),
    );
    color = blend(color, loop, inner);
    height += tube * 0.0075 * inner;
    rough = mix(rough, 0.17, inner);
    clotted = 1 - inner * 0.5;
  } else if (cut.kind === "bowel") {
    // Slack loops under a net of dark veins, smeared with blood.
    const dusk = clamp01(0.5 + fbm(q[0] * 17, q[1] * 17, q[2] * 17, 2) * 1.9);
    const vein =
      1 -
      smoothstep(
        0.015,
        0.085,
        Math.abs(N(q[0] * 95, q[1] * 95, q[2] * 95) + fine * 0.05),
      );
    const capillary =
      1 -
      smoothstep(0.02, 0.14, Math.abs(N(q[0] * 260, q[1] * 260, q[2] * 260)));
    const smear = smoothstep(
      -0.12,
      0.4,
      fbm(q[0] * 26, q[1] * 34, q[2] * 26 + 8, 3) + lump * 0.3,
    );
    color = blend(srgb(168, 116, 98), srgb(98, 62, 66), dusk).map(
      (v, k) =>
        v *
        Math.exp(
          -vein * [0.7, 1.5, 1.1][k] -
            capillary * [0.12, 0.4, 0.3][k] -
            smear * [0.8, 2.2, 2.2][k],
        ),
    );
    height = vein * 0.0004 + N(q[0] * 150, q[1] * 150, q[2] * 150) * 0.0005;
    rough = 0.2 + smear * 0.16 + fine * 0.05;
    clotted = 0.45;
  } else if (cut.kind === "skull") {
    const crack =
      1 -
      smoothstep(
        0.012,
        0.05,
        Math.abs(N(a * 36 + 3, b * 36, 8) + N(a * 130, b * 130, 2) * 0.18),
      );
    const inner = 1 - smoothstep(0.62, 0.86, r + lump * 0.2);
    // Scraped bone, still filmed with blood in the hollows.
    const film = clamp01(0.3 + lump * 1.6 + smoothstep(0.3, 0.8, r) * 0.55);
    const bone = blend(
      srgb(182, 170, 142),
      srgb(140, 116, 92),
      clamp01(0.5 + fine * 0.6),
    ).map(
      (v, k) => v * (1 - crack * 0.9) * Math.exp(-film * [0.6, 1.9, 2.1][k]),
    );
    color = blend(color, bone, inner * 0.95);
    height += inner * 0.001 - crack * inner * 0.0013;
    rough = mix(rough, 0.46, inner);
    clotted = 1 - inner * 0.75;
    bony = inner;
  } else if (cut.kind === "nose") {
    // The pear-shaped opening of the skull, split by what is left of the septum.
    const pear =
      Math.hypot(x / (0.62 - 0.3 * clamp01(y + 0.35)), (y + 0.1) / 0.74) +
      lump * 0.14;
    const cave = 1 - smoothstep(0.78, 1, pear);
    const septum =
      Math.exp(-(((x + lump * 0.1) / 0.07) ** 2)) * smoothstep(0.75, 0.2, y);
    color = blend(color, [0.007, 0.002, 0.0018], cave * 0.96);
    color = blend(color, [0.16, 0.07, 0.045], cave * septum * 0.8);
    height -= cave * (1 - septum) * 0.004;
    clotted = 1 - cave;
  } else if (cut.kind === "ear") {
    const canal = 1 - smoothstep(0.1, 0.24, Math.hypot(x + 0.15, y + 0.1));
    const stub = Math.exp(-(((r - 0.55 + lump * 0.2) / 0.09) ** 2));
    color = blend(color, [0.19, 0.075, 0.05], stub * 0.75);
    color = blend(color, [0.005, 0.0015, 0.0014], canal);
    height += stub * 0.0016 - canal * 0.003;
  } else if (cut.kind === "skin") {
    // Under torn cloth: bruised skin, slashed or not.
    const patch = fbm(q[0] * 34, q[1] * 34, q[2] * 34, 3);
    const hide = blend(
      srgb(128, 112, 92),
      srgb(78, 48, 58),
      clamp01(0.5 + patch * 1.6),
    ).map((v) => v * (1 + fine * 0.12));
    const slash = cut.gash
      ? 1 -
        smoothstep(
          0.1,
          0.2,
          Math.abs(y + x * 0.25 + lump * 0.12) +
            smoothstep(0.35, 0.7, Math.abs(x)) * 0.3,
        )
      : 0;
    const stained = smoothstep(
      -0.1,
      0.35,
      fbm(q[0] * 26, q[1] * 14, q[2] * 26 + 5, 3) + slash * 0.4 - y * 0.25,
    );
    const skin = hide.map(
      (v, k) => v * Math.exp(-stained * [0.9, 2.3, 2.4][k]),
    );
    color = blend(skin, color, slash);
    height = height * slash - slash * 0.0016 + patch * 0.0004;
    rough = mix(0.55, rough, Math.max(slash, stained * 0.5));
    clotted = slash * 0.7;
  } else if (cut.kind === "grin" || cut.kind === "cheek") {
    // Teeth without lips: the front ones, or the molars.
    const { line, gap, size } = cut.teeth;
    const jaw = row(N, a, line({ a, b, c }), [...size, gap], lump * 0.12);
    const shown = jaw.tooth * (1 - smoothstep(0.66, 0.86, r));
    const enamel = blend(
      srgb(186, 160, 108),
      srgb(74, 44, 24),
      clamp01(jaw.stain + lump * 0.8 + fine * 0.2),
    );
    // Gums above them, the dark of the mouth between the rows.
    const gum = blend(
      [0.085, 0.017, 0.015],
      [0.03, 0.006, 0.006],
      clamp01(0.5 + strand * 1.4),
    );
    color = blend(
      blend(gum, color, smoothstep(0.5, 0.8, r)),
      enamel,
      shown,
    ).map((v) => v * mix(0.04, 1, jaw.out));
    height = height * 0.5 + shown * jaw.dome * 0.0024 - (1 - jaw.out) * 0.002;
    rough = mix(rough, 0.5, shown);
    clotted = (1 - shown * 0.8) * jaw.out;
    bony = shown;
    dry = 1 - jaw.out;
  } else if (cut.kind === "throat") {
    // The windpipe between the torn muscles, bitten open: rings of gristle
    // filmed with blood around a black hole.
    const pipe = Math.exp(-((x / 0.36) ** 4)) * (1 - smoothstep(0.6, 0.85, r));
    const ring = smoothstep(
      0.3,
      0.75,
      0.5 + 0.5 * Math.cos((b / 0.0045) * Math.PI) + lump * 0.3,
    );
    const hole =
      pipe *
      (1 - smoothstep(0.17, 0.27, Math.hypot(x, y * 0.8 + 0.08) + lump * 0.16));
    const film = clamp01(0.55 + lump * 1.5 + fine * 0.2);
    const gristle = blend([0.05, 0.01, 0.008], srgb(158, 128, 110), ring).map(
      (v, k) => v * Math.exp(-film * [0.5, 1.5, 1.6][k]),
    );
    color = blend(
      blend(color, gristle, pipe * 0.9),
      [0.004, 0.0012, 0.0011],
      hole,
    );
    height += pipe * (0.003 + ring * 0.001) - hole * 0.007;
    clotted = (1 - pipe * 0.6) * (1 - hole);
    dry = hole;
  }
  if (cut.fat) {
    // Fat shows in the wall, under the skin: greasy lobules filmed with blood.
    const lobe = smoothstep(
      0.01,
      0.3,
      Math.abs(N(q[0] * 190, q[1] * 190, q[2] * 190)),
    );
    const film = clamp01(0.62 + lump * 1.8);
    const fat = srgb(186, 150, 112).map(
      (v, k) => v * (0.3 + 0.7 * lobe) * Math.exp(-film * [0.55, 1.7, 1.9][k]),
    );
    const layer =
      smoothstep(0.7, 0.8, r + lump * 0.1) * (1 - smoothstep(0.9, 0.98, r));
    color = blend(color, fat, layer * cut.fat * clamp01(0.75 + lump));
    height += layer * lobe * 0.0012;
  }
  const clots =
    smoothstep(
      0.12,
      0.42,
      fbm(q[0] * 48 + 9, q[1] * 48, q[2] * 48, 3) + edge * 0.16,
    ) * clotted;
  color = blend(color, [0.018, 0.0032, 0.0028], clots * 0.85);
  const shade = mix(0.22, 1, layers.ao[o]) * (1 - 0.45 * edge);
  photo.color.set(
    color.map((v) => v * shade),
    o * 3,
  );
  layers.height[o] += height;
  // Wet blood runs off bone and teeth.
  layers.fresh[o] = (0.4 - bony * 0.3) * (1 - dry);
  special[o] = clamp01(mix(mix(rough, 0.36, clots), 0.9, dry));
}
