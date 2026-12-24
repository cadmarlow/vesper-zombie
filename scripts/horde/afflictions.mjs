// What happened to them. Quantities come from the style of each body; the
// places come from its anatomy, so one recipe fits every avatar.
import { smoothstep } from "./noise.mjs";
import { add, distance, normalize } from "./geometry.mjs";
import { BODY } from "./sculpt.mjs";

/** Everything a style asks for, from the skin outwards. */
export function afflict(marks, at, style, cuts, hems) {
  for (const cut of cuts) border(marks, cut);
  veins(marks, at, style.veins);
  capillaries(marks, at, style.capillaries);
  slips(marks, at, style.slips);
  sores(marks, at, style.sores, style.pustules);
  feeding(marks, at, style.gore);
  vomit(marks, at, style.bile);
  hands(marks, at, style.hands);
  clothes(marks, at, style);
  rags(marks, hems);
}

/** Torn edges of an open wound, and the blood it lost. */
function border(marks, cut) {
  const { layers, map, noise } = marks;
  const p = map.position;
  const size = Math.max(...cut.size);
  const bleed = cut.bleed ?? 1;
  if (bleed) {
    marks.soak(cut.at, size * 1.25, {
      amount: 0.95 * bleed,
      stretch: [1, 1.25, 1],
      ragged: 0.75,
      scale: 1.4,
    });
    const down = marks.gravity(cut.at);
    for (let i = 0; i < Math.round((5 + size * 90) * bleed); i++) {
      const side = marks.between(-0.85, 0.85);
      const { axes } = cut.where(cut.at);
      const from = add(
        add(cut.at, axes[0], side * cut.size[0]),
        down,
        cut.size[1] * 0.8 * Math.sqrt(1 - side * side),
      );
      marks.run(from, {
        length: marks.between(0.04, 0.12) + size * marks.between(1, 4),
        width: marks.between(2, 3 + size * 60),
        amount: marks.between(0.6, 1.1) * bleed,
        wander: 0.2,
      });
    }
  }
  marks.cloud.ball(cut.at, size * 2 + 0.01, (o) => {
    if (map.part[o] !== cut.part) return;
    const q = [p[o * 3], p[o * 3 + 1], p[o * 3 + 2]];
    const { r, h } = cut.where(q);
    if (r < 0.9 || r > 2 || Math.abs(h) > (cut.reach ?? size * 0.9)) return;
    const mm = (r - 1) * Math.min(...cut.size) * 1000;
    const grit = noise.fbm(q[0] * 190, q[1] * 190, q[2] * 190, 2);
    const lip = 1 - smoothstep(0.6, 2.2, mm + grit * 2.4);
    if (layers.skin[o] > 0.5) {
      layers.raw[o] = Math.max(layers.raw[o], lip * 0.95);
      layers.scab[o] = Math.max(
        layers.scab[o],
        (1 - smoothstep(1.5, 5, mm + grit * 5)) * (1 - lip) * 0.8,
      );
      layers.red[o] += (1 - smoothstep(2, 15, mm + grit * 7)) * 0.8;
      layers.vein[o] = Math.max(
        layers.vein[o],
        (1 - smoothstep(4, 22, mm + grit * 14)) * 0.5,
      );
      layers.height[o] += lip * 0.0005;
    } else {
      // Frayed threads, stiff with blood.
      layers.blood[o] = Math.max(
        layers.blood[o],
        (1 - smoothstep(0.5, 6, mm + grit * 6)) * bleed,
      );
      layers.dirt[o] += lip * 0.5;
      layers.height[o] += (1 - smoothstep(0, 2.5, mm)) * 0.0008;
    }
  });
}

/** Hems come apart: missing threads, rips that climb from them, filth. */
function rags(marks, hems) {
  const { layers, map, noise } = marks;
  const p = map.position;
  for (const { p: a, q: b, up } of hems) {
    marks.cloud.stroke(
      [a, add(a, add(b, a, -1), 0.5), b],
      () => 0.02,
      (o, d) => {
        if (layers.skin[o] > 0.5) return;
        const q = [p[o * 3], p[o * 3 + 1], p[o * 3 + 2]];
        const bite =
          noise.noise(q[0] * 150, q[1] * 40, q[2] * 150) * 0.011 +
          noise.noise(q[0] * 420, q[1] * 60, q[2] * 420) * 0.004;
        layers.hole[o] = Math.max(
          layers.hole[o],
          1 - smoothstep(-0.0008, 0.0006, d - bite),
        );
        layers.dirt[o] += (1 - smoothstep(0.002, 0.02, d + bite * 0.6)) * 0.55;
      },
    );
    if (marks.random() < 0.32)
      marks.tear(
        add(a, up, 0.003),
        add(up, [marks.between(-0.4, 0.4), 0, marks.between(-0.4, 0.4)]),
        {
          length: marks.between(0.02, 0.1),
          width: marks.between(5, 14),
          bloody: 0.05,
          open: true,
        },
      );
  }
}

const face = (at, q, reach = 0.11) => distance(q, at.nose) < reach * at.unit;

function veins(marks, at, amount) {
  if (!amount) return;
  const u = at.unit;
  const { between } = marks;
  const rand = (a, b) => between.call(marks, a, b);
  for (const f of at.sides) {
    const s = f.s;
    // Temple: from in front of the ear up across the forehead.
    for (let i = 0; i < 2; i++)
      marks.vein(
        add(f.temple, [0.012 * s, -0.018 + i * 0.012, -0.006]),
        [-0.25 * s, 1, 0.45 + i * 0.4],
        {
          length: 0.075 * u,
          width: rand(1.1, 1.6),
          strength: 0.75 * amount,
          wander: 0.75,
          raised: 0.4,
        },
      );
    // Under the eye and over the cheek.
    marks.vein(add(f.eye, [0.012 * s, -0.021, 0.02]), [0.5 * s, -1, 0], {
      length: 0.05 * u,
      width: 0.9,
      strength: 0.6 * amount,
      wander: 0.9,
      raised: 0.1,
    });
    marks.vein(add(f.masseter, [0.006 * s, -0.012, 0.01]), [-0.5 * s, 1, 0.5], {
      length: 0.06 * u,
      width: 1,
      strength: 0.62 * amount,
      wander: 0.9,
      raised: 0.1,
    });
    // Neck: jugulars, climbing from the collar.
    for (let i = 0; i < 3; i++)
      marks.vein(
        [
          s * (0.03 + i * 0.016),
          at.neck[1] - 0.025 + i * 0.006,
          at.neck[2] + 0.07 - i * 0.03,
        ],
        [0.12 * s, 1, -0.1],
        {
          length: 0.1,
          width: rand(1.3, 2.1),
          strength: 0.85 * amount,
          wander: 0.55,
          raised: 0.5,
        },
      );
    // Forearm and back of the hand.
    const along = normalize(add(f.hand, f.forearm, -1));
    for (let i = 0; i < 6; i++) {
      const t = rand(0.05, 0.95);
      const p = add(add(f.forearm, along, t * distance(f.forearm, f.hand)), [
        rand(-0.03, 0.04),
        rand(0, 0.05),
        rand(-0.04, 0.05),
      ]);
      marks.vein(
        p,
        along.map((v) => v * (i % 2 ? 1 : -1)),
        {
          length: rand(0.08, 0.16),
          width: rand(1.4, 2.4),
          strength: 0.75 * amount,
          wander: 0.5,
          raised: 0.6,
        },
      );
    }
  }
}

function capillaries(marks, at, amount) {
  const count = Math.round(26 * amount);
  for (const p of marks.scatter(count, (q) => face(at, q, 0.085)))
    marks.capillaries(
      p,
      4 + Math.floor(marks.random() * 5),
      marks.between(0.004, 0.011),
      marks.between(0.5, 1),
    );
}

/** Sheets of skin come off with the first touch. */
function slips(marks, at, count) {
  const clear = (q) =>
    at.sides.every((f) => distance(q, f.eye) > 0.03 * at.unit) &&
    distance(q, at.mouth) > 0.036 * at.unit;
  const onFace = Math.round(count * 0.4);
  for (const p of marks.scatter(onFace, (q) => face(at, q, 0.1) && clear(q)))
    marks.slip(p, marks.between(0.0095, 0.018));
  for (const p of marks.scatter(count - onFace, (q) => !face(at, q, 0.1)))
    marks.slip(p, marks.between(0.012, 0.028));
}

function sores(marks, at, count, pustules) {
  const onFace = Math.ceil(count * 0.45);
  const clear = (q) =>
    at.sides.every((f) => distance(q, f.eye) > 0.021 * at.unit);
  for (const p of marks.scatter(onFace, (q) => face(at, q) && clear(q)))
    marks.sore(p, marks.between(0.0022, 0.0062), {
      deep: marks.between(0.5, 1),
    });
  for (const p of marks.scatter(count - onFace, (q) => !face(at, q, 0.09)))
    marks.sore(p, marks.between(0.003, 0.012), { deep: marks.between(0.5, 1) });
  for (let i = 0; i < pustules; i++) {
    const [centre] = marks.scatter(1, clear);
    if (!centre) break;
    // They come in clusters.
    for (let k = 0; k < 5; k++)
      marks.pustule(
        add(
          centre,
          [
            marks.between(-1, 1),
            marks.between(-1, 1),
            marks.between(-0.5, 0.5),
          ],
          0.011,
        ),
        marks.between(0.0011, 0.0034),
      );
  }
}

/** It ate: mouth, chin, throat and shirt front. */
function feeding(marks, at, amount) {
  if (!amount) return;
  const u = at.unit;
  const { mouth, chin } = at;
  const wide = u * Math.sqrt(amount);
  marks.soak(add(mouth, [0.002, -0.006 * u, 0]), 0.026 * wide, {
    amount: 0.95 * amount,
    stretch: [1.35, 1, 1.6],
    ragged: 0.75,
    scale: 1.5,
  });
  marks.soak(add(chin, [0.004, 0, 0]), 0.024 * wide, {
    amount: 0.8 * amount,
    stretch: [1.2, 1.25, 1.6],
    ragged: 0.9,
    scale: 1.7,
  });
  const runs = Math.round(15 * amount);
  for (let i = 0; i < runs; i++) {
    const x = marks.between(-1, 1);
    marks.run(
      add(mouth, [
        x * 0.026 * u,
        -0.007 * u - (1 - x * x) * 0.004,
        -Math.abs(x) * 0.012,
      ]),
      {
        length: marks.between(0.03, 0.17),
        width: marks.between(1.2, 3.8),
        amount: marks.between(0.5, 1.05),
        wander: 0.3,
      },
    );
  }
  for (const s of [-1, 1])
    marks.run(add(at.nose, [0.007 * s, -0.011 * u, -0.006]), {
      length: marks.between(0.012, 0.03),
      width: 2.6,
      amount: 0.75 * amount,
      wander: 0.15,
    });
  marks.splatter(add(mouth, [0, 0.01, 0]), 0.09, Math.round(90 * amount), {
    size: 1,
  });
  gorge(marks, at, 0.7 * amount, "blood");
  // The shirt front, soaked over days.
  const chest = [
    marks.between(-0.02, 0.02),
    at.neck[1] - 0.115,
    at.neck[2] + 0.13,
  ];
  marks.soak(chest, 0.105, {
    amount: 0.95 * amount,
    stretch: [0.95, 1.5, 1.4],
    ragged: 0.6,
  });
  marks.soak(add(chest, [marks.between(-0.03, 0.03), -0.14, 0]), 0.075, {
    amount: 0.75 * amount,
    stretch: [0.8, 1.7, 1.4],
    ragged: 0.8,
  });
  for (let i = 0; i < runs; i++)
    marks.run(
      add(chest, [
        marks.between(-0.085, 0.085),
        marks.between(-0.1, 0.05),
        0.03,
      ]),
      {
        length: marks.between(0.08, 0.34),
        width: marks.between(3, 8),
        amount: marks.between(0.45, 0.9),
        wander: 0.2,
      },
    );
  marks.splatter(add(chest, [0, -0.08, 0.04]), 0.3, Math.round(170 * amount), {
    size: 2.6,
  });
}

/** What ran down the neck and gathered between the collar bones. */
function gorge(marks, at, amount, kind) {
  const base = [
    marks.between(-0.02, 0.02),
    at.neck[1] - 0.035,
    at.neck[2] + 0.07,
  ];
  marks.soak(base, 0.05, {
    amount,
    stretch: [1.2, 1.1, 1.3],
    ragged: 0.9,
    scale: 1.3,
    kind,
  });
  marks.soak(add(base, [marks.between(-0.02, 0.02), 0.045, 0]), 0.03, {
    amount: amount * 0.8,
    stretch: [0.8, 1.7, 1.3],
    ragged: 1,
    scale: 1.3,
    kind,
  });
}

/** The spitters: yellow bile and black clots down to the belt. */
function vomit(marks, at, amount) {
  if (!amount) return;
  const u = at.unit;
  const { mouth, chin } = at;
  const kind = "bile";
  marks.soak(add(mouth, [0, -0.012 * u, 0]), 0.03 * u, {
    amount: 1.5 * amount,
    stretch: [1.2, 1.3, 1.6],
    ragged: 0.8,
    scale: 1.5,
    kind,
  });
  marks.soak(add(chin, [0, -0.01, 0]), 0.03 * u, {
    amount: 1.3 * amount,
    stretch: [1.1, 1.5, 1.6],
    ragged: 0.9,
    scale: 1.5,
    kind,
  });
  gorge(marks, at, 1.1 * amount, kind);
  const chest = [0, at.neck[1] - 0.13, at.neck[2] + 0.13];
  marks.soak(chest, 0.115, {
    amount: 1.6 * amount,
    stretch: [0.9, 1.7, 1.4],
    ragged: 0.7,
    kind,
  });
  marks.soak(add(chest, [0.02, -0.2, 0]), 0.09, {
    amount: 1.2 * amount,
    stretch: [0.8, 1.9, 1.4],
    ragged: 0.9,
    kind,
  });
  for (let i = 0; i < Math.round(22 * amount); i++) {
    const low = i % 2;
    const from = low
      ? add(chest, [marks.between(-0.1, 0.1), marks.between(-0.12, 0.05), 0.03])
      : add(mouth, [marks.between(-0.024, 0.024) * u, -0.01 * u, -0.004]);
    marks.run(from, {
      length: low ? marks.between(0.12, 0.42) : marks.between(0.05, 0.18),
      width: low ? marks.between(4, 10) : marks.between(2, 5),
      amount: marks.between(0.9, 1.7) * amount,
      wander: 0.2,
      kind,
    });
  }
}

function hands(marks, at, amount) {
  if (!amount) return;
  for (const f of at.sides) {
    const along = normalize(add(f.hand, f.forearm, -1));
    const tips = add(f.hand, along, 0.15);
    marks.soak(tips, 0.1, {
      amount: amount * marks.between(0.7, 1.1),
      ragged: 0.9,
      scale: 1.6,
    });
    marks.soak(add(f.hand, along, 0.05), 0.05, {
      amount: amount * 0.7,
      ragged: 1.1,
      scale: 1.4,
    });
    for (let i = 0; i < 5; i++)
      marks.run(
        add(add(f.hand, along, -0.16 * marks.random()), [
          marks.between(-0.03, 0.03),
          0.02,
          marks.between(-0.03, 0.03),
        ]),
        {
          length: marks.between(0.05, 0.14),
          width: marks.between(2, 4.5),
          amount: amount * marks.between(0.5, 1),
        },
      );
    // Black earth under the nails and in the knuckles.
    const { dirt, skin } = marks.layers;
    marks.cloud.ball(tips, 0.11, (o, d) => {
      dirt[o] += skin[o] * 0.45 * (1 - smoothstep(0.02, 0.11, d));
    });
  }
}

function clothes(marks, at, style) {
  const { layers } = marks;
  const cloth = (q) => q[1] < at.neck[1] - 0.04 && q[1] > 0.12;
  // Old wounds bled through.
  for (const p of marks.scatter(
    style.stab,
    (q) => cloth(q) && q[1] > 0.35,
    marks.clothTexels,
  )) {
    const r = marks.between(0.02, 0.055);
    marks.soak(p, r, {
      amount: marks.between(0.7, 1.1),
      stretch: [1, 1.35, 1],
      ragged: 0.8,
    });
    for (let i = 0; i < 4; i++)
      marks.run(add(p, [marks.between(-r, r) * 0.5, -r * 0.4, 0]), {
        length: marks.between(0.06, 0.22),
        width: marks.between(3, 7),
        amount: marks.between(0.5, 0.95),
        wander: 0.18,
      });
  }
  for (const p of marks.scatter(style.tears, cloth, marks.clothTexels)) {
    const n = marks.locate(p);
    marks.tear(
      p,
      marks.random() < 0.6
        ? [marks.between(-0.5, 0.5), -1, 0.1]
        : [1, marks.between(-0.6, 0.6), 0.3],
      {
        length: marks.between(0.035, 0.12),
        width: marks.between(4, 13),
        bloody: n && marks.random() < 0.5 ? marks.between(0.4, 0.9) : 0.1,
      },
    );
  }
  for (const p of marks.scatter(
    Math.round(3 * style.damp),
    cloth,
    marks.clothTexels,
  ))
    marks.soak(p, marks.between(0.07, 0.17), {
      amount: 0.9,
      kind: "damp",
      stretch: [1, 1.5, 1],
      ragged: 0.8,
    });
  const { part, position } = marks.map;
  for (let o = 0; o < part.length; o++)
    if (part[o] === BODY && position[o * 3 + 1] < 0.11 && marks.map.tri[o] >= 0)
      layers.dirt[o] += 0.5 * style.mud;
}
