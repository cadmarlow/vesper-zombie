// Rig data of each first-person weapon: where the weapon sits in the view,
// how the hands hold it and how its mechanism moves. Positions are metres
// in the weapon's own frame (bore along -z, breech face at the origin)
// unless stated otherwise. Tuned in scripts/armory/lab.html.

const deg = Math.PI / 180;

/**
 * Pistol reload: muzzle up and in, the magazine well turned toward the eye;
 * the magazine drops, a fresh one comes from the belt and is seated and,
 * when the slide is locked back, the thumb trips the slide stop.
 */
function pistolReload(empty) {
  const seatAt = 0.6;
  // The support hand pushes the magazine in from below, palm up.
  const seat = {
    t: seatAt,
    knuckle: [-0.01, -0.152, 0.026],
    forward: [0.1, 0.35, -0.93],
    lateral: [-1, 0.1, 0],
    pose: "grab",
    pole: [-0.4, -1, 0.3],
  };
  const left = [
    { t: 0, grip: "rest" },
    { t: 0.08, grip: "rest" },
    {
      t: 0.2,
      space: "view",
      knuckle: [-0.1, -0.3, -0.28],
      forward: [0.3, -0.5, -0.8],
      lateral: [-0.2, 0.8, -0.5],
      pose: "relaxed",
    },
    {
      t: 0.33,
      space: "view",
      knuckle: [-0.12, -0.4, -0.22],
      forward: [0.2, 0.6, -0.8],
      lateral: [-1, 0, 0],
      pose: "grab",
    },
    { ...seat, t: 0.5, knuckle: [-0.012, -0.21, 0.045] },
    seat,
    {
      ...seat,
      t: seatAt + 0.05,
      knuckle: [-0.01, -0.142, 0.023],
      pose: "slap",
    },
    { t: 0.84, grip: "rest" },
    { t: 1, grip: "rest" },
  ];
  // Muzzle up and in: the magazine well turns toward the eye.
  const up = [0.55, 0.28, -0.3];
  const rot = [
    [0, [0, 0, 0]],
    [0.12, up],
    [0.5, [0.58, 0.3, -0.32]],
    [seatAt, [0.5, 0.26, -0.28]],
    [seatAt + 0.03, [0.6, 0.28, -0.3]],
    [0.68, [0.52, 0.26, -0.28]],
  ];
  const pos = [
    [0, [0, 0, 0]],
    [0.12, [-0.045, 0.06, 0.035]],
    [0.5, [-0.05, 0.065, 0.04]],
    [seatAt, [-0.045, 0.062, 0.038]],
    [seatAt + 0.03, [-0.045, 0.07, 0.034]],
    [0.68, [-0.045, 0.062, 0.036]],
  ];
  if (empty) {
    // Thumb on the slide stop: the slide slams home, the weapon jumps.
    rot.push(
      [0.73, [0.5, 0.26, -0.28]],
      [0.75, [0.38, 0.22, -0.2]],
      [0.8, [0.46, 0.24, -0.26]],
    );
    pos.push(
      [0.73, [-0.045, 0.06, 0.036]],
      [0.75, [-0.04, 0.066, 0.05]],
      [0.8, [-0.042, 0.06, 0.04]],
    );
  }
  rot.push([1, [0, 0, 0]]);
  pos.push([1, [0, 0, 0]]);
  return {
    weaponPosition: pos,
    weaponRotation: rot,
    left,
    seat,
    mag: [
      [0, "in"],
      [0.1, "drop"],
      [0.32, "hand"],
      [seatAt, "in"],
    ],
    action: empty
      ? [
          [0, 0.82],
          [0.73, 0.82],
          [0.745, 0],
        ]
      : null,
    events: [
      [0.1, "magout"],
      [seatAt, "magin"],
      ...(empty ? [[0.73, "release"]] : []),
    ],
  };
}

/**
 * SMG reload: roll the weapon, the magazine drops, a fresh one is rocked in;
 * empty: the support hand pulls the cocking handle back and slaps it home.
 */
function smgReload(empty) {
  const seatAt = empty ? 0.5 : 0.62;
  const seat = {
    t: seatAt,
    knuckle: [0.008, -0.225, -0.06],
    forward: [0.2, 0.35, -0.9],
    lateral: [-1, 0.1, -0.1],
    pose: "grab",
    pole: [-0.5, -1, 0.1],
  };
  const left = [
    { t: 0, grip: "rest" },
    { t: 0.06, grip: "rest" },
    {
      t: 0.18,
      space: "view",
      knuckle: [-0.12, -0.3, -0.3],
      forward: [0.3, -0.5, -0.8],
      lateral: [-0.2, 0.8, -0.5],
      pose: "relaxed",
    },
    {
      t: seatAt - 0.2,
      space: "view",
      knuckle: [-0.13, -0.42, -0.26],
      forward: [0.2, 0.6, -0.8],
      lateral: [-1, 0, 0],
      pose: "grab",
    },
    { ...seat, t: seatAt - 0.08, knuckle: [0.006, -0.29, -0.066] },
    seat,
    {
      ...seat,
      t: seatAt + 0.05,
      knuckle: [0.006, -0.214, -0.058],
      pose: "slap",
    },
  ];
  // Raised and rolled clockwise: the magazine well turns to the support
  // hand and into view, so the swap is seen, not guessed.
  const rot = [
    [0, [0, 0, 0]],
    [0.12, [0.28, 0.18, -0.6]],
    [seatAt, [0.3, 0.2, -0.62]],
    [seatAt + 0.03, [0.38, 0.2, -0.6]],
    [seatAt + 0.08, [0.3, 0.2, -0.62]],
  ];
  const pos = [
    [0, [0, 0, 0]],
    [0.12, [-0.02, 0.07, 0.01]],
    [seatAt, [-0.02, 0.075, 0.015]],
    [seatAt + 0.03, [-0.02, 0.082, 0.01]],
    [seatAt + 0.08, [-0.02, 0.075, 0.014]],
  ];
  const charging = empty
    ? [
        [0, 0],
        [0.68, 0],
        [0.76, 1],
        [0.82, 1],
        [0.84, 0],
      ]
    : null;
  if (empty) {
    // HK slap: grab the handle, pull it back, slap it out of its notch.
    const handle = {
      space: "charging_handle",
      forward: [0.2, 0.6, -0.75],
      lateral: [0.2, 0.7, 0.65],
      pose: "pinch",
      pole: [-0.6, -0.8, 0.2],
    };
    left.push(
      {
        t: 0.62,
        space: "view",
        knuckle: [-0.1, -0.18, -0.4],
        forward: [0.4, 0.3, -0.85],
        lateral: [-0.3, 0.9, 0.1],
        pose: "relaxed",
      },
      { ...handle, t: 0.68, knuckle: [-0.045, 0.01, -0.006] },
      { ...handle, t: 0.76, knuckle: [-0.045, 0.01, -0.006] },
      { t: 0.8, ...handle, knuckle: [-0.04, 0.03, 0.01], pose: "slap" },
      { t: 0.84, ...handle, knuckle: [-0.03, 0.02, -0.02], pose: "slap" },
    );
    rot.push(
      [0.68, [0.08, 0.2, 0.3]],
      [0.8, [0.1, 0.22, 0.34]],
      [0.84, [0.02, 0.18, 0.26]],
      [0.88, [0.08, 0.2, 0.3]],
    );
    pos.push([0.68, [-0.04, 0.03, 0.05]], [0.84, [-0.04, 0.026, 0.056]]);
  }
  left.push({ t: 0.92, grip: "rest" }, { t: 1, grip: "rest" });
  rot.push([1, [0, 0, 0]]);
  pos.push([1, [0, 0, 0]]);
  return {
    weaponPosition: pos,
    weaponRotation: rot,
    left,
    seat,
    mag: [
      [0, "in"],
      [0.1, "drop"],
      [seatAt - 0.22, "hand"],
      [seatAt, "in"],
    ],
    charging_handle: charging,
    events: [
      [0.1, "magout"],
      [seatAt, "magin"],
      ...(empty
        ? [
            [0.76, "charge"],
            [0.84, "release"],
          ]
        : []),
    ],
  };
}

/**
 * Carbine reload: cant the rifle, the magazine drops free, a fresh one is
 * seated and tapped; empty: the support palm slaps the bolt catch.
 */
function rifleReload(empty, hold = null) {
  const seatAt = empty ? 0.52 : 0.62;
  const seat = {
    t: seatAt,
    knuckle: [-0.004, -0.228, -0.05],
    forward: [0.15, 0.3, -0.94],
    lateral: [-1, 0.1, -0.05],
    pose: "grab",
    pole: [-0.5, -1, 0.1],
    ...hold?.seat,
  };
  const near = (...by) => seat.knuckle.map((v, i) => v + by[i]);
  const left = [
    { t: 0, grip: "rest" },
    { t: 0.06, grip: "rest" },
    {
      t: 0.18,
      space: "view",
      knuckle: [-0.12, -0.3, -0.3],
      forward: [0.3, -0.5, -0.8],
      lateral: [-0.2, 0.8, -0.5],
      pose: "relaxed",
    },
    {
      t: seatAt - 0.2,
      space: "view",
      knuckle: [-0.13, -0.42, -0.26],
      forward: [0.2, 0.6, -0.8],
      lateral: [-1, 0, 0],
      pose: "grab",
      ...hold?.pouch,
    },
    { ...seat, t: seatAt - 0.08, knuckle: near(-0.002, -0.072, -0.008) },
    seat,
    ...(hold
      ? [
          { ...seat, t: seatAt + 0.04 },
          {
            ...seat,
            t: seatAt + 0.12,
            knuckle: near(-0.022, -0.04, -0.03),
            pose: "relaxed",
          },
        ]
      : [
          {
            ...seat,
            t: seatAt + 0.05,
            knuckle: near(0, 0.014, 0.002),
            pose: "slap",
          },
        ]),
  ];
  // Raised and rolled clockwise: the magazine well and the bolt catch
  // (left side) turn toward the support hand and into view.
  const rot = [
    [0, [0, 0, 0]],
    [0.12, [0.26, 0.16, -0.55]],
    [seatAt, [0.28, 0.18, -0.58]],
    [seatAt + 0.03, [0.34, 0.18, -0.55]],
    [seatAt + 0.08, [0.28, 0.18, -0.58]],
  ];
  const pos = [
    [0, [0, 0, 0]],
    [0.12, [-0.02, 0.065, 0.015]],
    [seatAt, [-0.02, 0.07, 0.02]],
    [seatAt + 0.03, [-0.02, 0.077, 0.015]],
    [seatAt + 0.08, [-0.02, 0.07, 0.019]],
  ];
  if (empty) {
    // Fingers forward, palm on the bolt catch: the carrier slams home.
    const slap = {
      space: "weapon",
      forward: [0.12, 0.5, -0.86],
      lateral: [0.1, 0.86, 0.5],
      pose: "slap",
      pole: [-0.6, -0.8, 0.1],
    };
    left.push(
      { ...slap, t: 0.66, knuckle: [-0.066, -0.012, -0.03] },
      { ...slap, t: 0.72, knuckle: [-0.037, 0.006, -0.03] },
      { ...slap, t: 0.76, knuckle: [-0.05, 0, -0.032] },
    );
    rot.push(
      [0.7, [0.24, 0.16, -0.5]],
      [0.72, [0.19, 0.12, -0.44]],
      [0.76, [0.24, 0.15, -0.5]],
    );
    pos.push([0.72, [-0.02, 0.064, 0.028]]);
  }
  left.push({ t: 0.9, grip: "rest" }, { t: 1, grip: "rest" });
  rot.push([1, [0, 0, 0]]);
  pos.push([1, [0, 0, 0]]);
  return {
    weaponPosition: pos,
    weaponRotation: rot,
    left,
    seat,
    mag: [
      [0, "in"],
      [0.1, "drop"],
      [seatAt - 0.22, "hand"],
      [seatAt, "in"],
    ],
    action: empty
      ? [
          [0, 0.9],
          [0.72, 0.9],
          [0.74, 0],
        ]
      : null,
    events: [
      [0.1, "magout"],
      [seatAt, "magin"],
      ...(empty ? [[0.72, "release"]] : []),
    ],
  };
}

/** Pump stroke after a shot: the support hand rides the fore-end. */
const PUMP = {
  pump: [
    [0, 0],
    [0.1, 0],
    [0.42, 1],
    [0.52, 1],
    [0.86, 0],
  ],
  bolt: [
    [0, 0],
    [0.1, 0],
    [0.42, 1],
    [0.52, 1],
    [0.86, 0],
  ],
  weaponRotation: [
    [0, [0, 0, 0]],
    [0.35, [0.04, 0.02, 0.08]],
    [0.6, [0.02, 0.01, 0.05]],
    [1, [0, 0, 0]],
  ],
  weaponPosition: [
    [0, [0, 0, 0]],
    [0.42, [0, -0.006, 0.012]],
    [0.86, [0, 0, 0]],
    [1, [0, 0, 0]],
  ],
  events: [
    [0.12, "pumpback"],
    [0.44, "eject"],
    [0.62, "pumpforward"],
  ],
};

/**
 * Shotgun loading, one shell at a time: start (cant the weapon, the hand
 * leaves the pump), shell (fetch, push through the loading port), end
 * (back to the pump; a pump stroke when the weapon was empty).
 */
const SHOTGUN_TILT = { rot: [0.05, 0.1, -0.5], pos: [-0.01, 0.03, 0.02] };
function shotgunLoad() {
  // The loose shell lies across the fingers, the thumb on it: the hand that
  // holds it, for a shell at the origin of the weapon.
  const hold = {
    knuckle: [0.0322, -0.0473, -0.0158],
    forward: [0.7194, 0.4865, -0.4957],
    lateral: [-0.5609, -0.014, -0.8278],
    pose: {
      index: [0.59, 0.69, 0.49],
      middle: [0.88, 0.45, 0.66],
      ring: [0.69, 0.69, 0.36],
      pinky: [0.74, 0.96, 0.48],
      thumb: [0.59, 0.44, 0.55, 0.37],
    },
  };
  const hand = (t, shell, pose = hold.pose) => ({
    t,
    space: "weapon",
    knuckle: hold.knuckle.map((v, i) => v + shell[i]),
    forward: hold.forward,
    lateral: hold.lateral,
    pose,
    pole: [-0.5, -1, 0.1],
  });
  const port = [0, -0.055, -0.012];
  // At the pouch, just below the view: a loading hand pauses there, so the
  // actions of the chain join there.
  const pouch = (t) => ({
    t,
    space: "view",
    knuckle: [-0.05, -0.27, -0.28],
    forward: [0.7, 0.35, -0.62],
    lateral: [-0.6, 0.3, -0.74],
    pose: hold.pose,
    pole: [-0.5, -1, 0.1],
  });
  return {
    reloadStart: {
      weaponPosition: [
        [0, [0, 0, 0]],
        [1, SHOTGUN_TILT.pos],
      ],
      weaponRotation: [
        [0, [0, 0, 0]],
        [1, SHOTGUN_TILT.rot],
      ],
      left: [{ t: 0, grip: "rest" }, pouch(1)],
      events: [[0.3, "cloth"]],
      unaim: true,
      linked: true,
    },
    reloadShell: {
      weaponPosition: [
        [0, SHOTGUN_TILT.pos],
        [0.55, [-0.01, 0.034, 0.02]],
        [0.62, [-0.01, 0.038, 0.018]],
        [1, SHOTGUN_TILT.pos],
      ],
      weaponRotation: [
        [0, SHOTGUN_TILT.rot],
        [0.55, [0.06, 0.1, -0.52]],
        [0.62, [0.09, 0.1, -0.5]],
        [1, SHOTGUN_TILT.rot],
      ],
      left: [
        pouch(0),
        hand(0.36, [-0.004, -0.084, 0.004]),
        hand(0.54, port),
        hand(0.66, [0, -0.049, -0.03], "relaxed"),
        pouch(1),
      ],
      // The loose shell rides in the fingers, then slides into the port.
      shell: {
        hand: hand(0.54, port),
        at: port,
        to: 0.54,
        into: [0, -0.0265, -0.045],
        gone: 0.66,
      },
      events: [
        [0.08, "shellgrab"],
        [0.6, "shell"],
      ],
      unaim: true,
      linked: true,
    },
    reloadEnd: {
      weaponPosition: [
        [0, SHOTGUN_TILT.pos],
        [1, [0, 0, 0]],
      ],
      weaponRotation: [
        [0, SHOTGUN_TILT.rot],
        [1, [0, 0, 0]],
      ],
      left: [pouch(0), { t: 0.92, grip: "rest" }, { t: 1, grip: "rest" }],
      unaim: true,
    },
  };
}

const BOLT_SHOULDER = [0.02, 0.05, -0.12];
/** Bolt cycle: lift, pull, push, lower, with the right hand on the knob. */
function boltCycle(start = 0, span = 1, extra = {}) {
  const k = (t) => start + t * span;
  // The knob between thumb and index finger; `away` is how far the hand is
  // still, or already, beside it.
  const knob = (t, away = 0) => ({
    t: k(t),
    space: "bolt_handle",
    knuckle: [0.1196 + away, -0.0164 - away * 0.4, 0.1165],
    forward: [0.0656, -0.1657, -0.984],
    lateral: [-0.2407, 0.9544, -0.1767],
    pose: away
      ? "relaxed"
      : {
          index: [0.77, 0.31, 0.48],
          middle: [0.79, 0.43, 0.59],
          ring: [0.89, 1.02, 0.51],
          pinky: [0.98, 1.09, 0.5],
          thumb: [0.25, 0.33, 0.7, 0.26],
        },
    pole: [0.4, -1, 0.1],
  });
  const travel = [
    [k(0), 0],
    [k(0.38), 0],
    [k(0.48), 1],
    [k(0.55), 1],
    [k(0.64), 0],
  ];
  return {
    right: [
      { t: k(0), grip: "rest" },
      { t: k(0.1), grip: "rest" },
      knob(0.22, 0.03),
      knob(0.3),
      knob(0.74),
      knob(0.81, 0.03),
      { t: k(0.95), grip: "rest" },
    ],
    bolt_handleTurn: [
      [k(0), 0],
      [k(0.3), 0],
      [k(0.38), 1],
      [k(0.64), 1],
      [k(0.72), 0],
    ],
    // The end of the bolt slides along without turning.
    bolt_handle: travel,
    bolt: travel,
    // The right shoulder where a real one sits: the forearm comes up from
    // the lower right instead of crossing the eye.
    shoulders: {
      right: [
        [k(0), [0, 0, 0]],
        [k(0.2), BOLT_SHOULDER],
        [k(0.82), BOLT_SHOULDER],
        [k(1), [0, 0, 0]],
      ],
    },
    events: [
      [k(0.34), "boltup"],
      [k(0.47), "boltback"],
      [k(0.48), "eject"],
      [k(0.62), "boltforward"],
      [k(0.72), "boltdown"],
    ],
    ...extra,
  };
}
// While the bolt is worked the rifle dips, rolls onto its left side and
// moves off the eye, the bolt turned toward the view.
const BOLT_AWAY = [-0.02, -0.05, -0.085];
const BOLT_ROLL = [0.06, 0.12, 0.4];
function sniperCycle() {
  return {
    ...boltCycle(0, 1),
    weaponPosition: [
      [0, [0, 0, 0]],
      [0.25, BOLT_AWAY],
      [0.72, [BOLT_AWAY[0], BOLT_AWAY[1] - 0.004, BOLT_AWAY[2]]],
      [1, [0, 0, 0]],
    ],
    weaponRotation: [
      [0, [0, 0, 0]],
      [0.25, BOLT_ROLL],
      [0.72, [BOLT_ROLL[0] + 0.01, BOLT_ROLL[1], BOLT_ROLL[2] + 0.02]],
      [1, [0, 0, 0]],
    ],
    unaim: true,
  };
}
// The short box magazine lies in the palm, the thumb along its left side.
const BOX_HOLD = {
  index: [0.5, 0.75, 0.32],
  middle: [0.73, 0.74, 0.23],
  ring: [0.74, 0.66, 0.24],
  pinky: [0.51, 0.64, 0.26],
  thumb: [0.2, 0.18, 0.18, 0.15],
};
function sniperReload(empty) {
  const base = rifleReload(false, {
    seat: {
      knuckle: [-0.0046, -0.1607, -0.072],
      forward: [0.8295, -0.3362, -0.4459],
      lateral: [-0.4726, 0.0028, -0.8813],
      pose: BOX_HOLD,
    },
    pouch: {
      forward: [0.45, -0.15, -0.85],
      lateral: [-0.6, 0.5, -0.62],
      pose: BOX_HOLD,
    },
  });
  if (!empty) return { ...base, unaim: true };
  // Magazine first, then the bolt feeds a round.
  const squeeze = (track) => track.map(([t, v]) => [t * 0.62, v]);
  const hand = (list) => list.map((h) => ({ ...h, t: h.t * 0.62 }));
  const cycle = boltCycle(0.62, 0.38);
  return {
    weaponPosition: [
      ...squeeze(base.weaponPosition).slice(0, -1),
      [0.7, BOLT_AWAY],
      [0.9, [BOLT_AWAY[0], BOLT_AWAY[1] - 0.004, BOLT_AWAY[2]]],
      [1, [0, 0, 0]],
    ],
    weaponRotation: [
      ...squeeze(base.weaponRotation).slice(0, -1),
      [0.7, BOLT_ROLL],
      [0.9, [BOLT_ROLL[0] + 0.01, BOLT_ROLL[1], BOLT_ROLL[2] + 0.02]],
      [1, [0, 0, 0]],
    ],
    left: hand(base.left),
    seat: { ...base.seat, t: base.seat.t * 0.62 },
    mag: base.mag.map(([t, v]) => [t * 0.62, v]),
    right: cycle.right,
    shoulders: cycle.shoulders,
    bolt_handleTurn: cycle.bolt_handleTurn,
    bolt_handle: cycle.bolt_handle,
    bolt: cycle.bolt,
    events: [
      ...base.events.map(([t, n]) => [t * 0.62, n]),
      ...cycle.events.filter(([, n]) => n !== "eject"),
    ],
    unaim: true,
  };
}

/**
 * The feed of the eclipse: a glass vial held by its lower cap like a candle.
 * A quarter turn frees the spent one, which is pulled and thrown aside while
 * the core starves; the new one comes up glowing, is pushed home and locked.
 */
function phialReload() {
  const seat = {
    knuckle: [-0.0156, -0.0925, -0.0905],
    forward: [0.5785, 0.342, -0.7405],
    lateral: [-0.2106, 0.9397, 0.2695],
    pole: [-0.5, -1, 0.1],
    pose: {
      index: [0.92, 0.87, 0.57],
      middle: [1.04, 0.99, 0.65],
      ring: [1.04, 0.99, 0.65],
      pinky: [0.89, 0.84, 0.55],
      thumb: [0.8, 0.1, 0.47, 0.47],
    },
  };
  /** The hand turned about the axis of the vial, then moved. */
  const around = (angle, by = [0, 0, 0], pose = seat.pose) => {
    const c = Math.cos(angle * deg),
      s = Math.sin(angle * deg);
    const turned = ([x, y, z]) => [c * x + s * z, y, c * z - s * x];
    const [x, y, z] = turned([
      seat.knuckle[0],
      seat.knuckle[1],
      seat.knuckle[2] + 0.052,
    ]);
    return {
      ...seat,
      pose,
      knuckle: [x + by[0], y + by[1], z - 0.052 + by[2]],
      forward: turned(seat.forward),
      lateral: turned(seat.lateral),
    };
  };
  const open = {
    index: [0.45, 0.5, 0.25],
    middle: [0.5, 0.55, 0.3],
    ring: [0.55, 0.6, 0.3],
    pinky: [0.6, 0.6, 0.3],
    thumb: [0.35, 0.1, 0.2, 0.2],
    spread: 0.4,
  };
  const LOOSE = 38;
  return {
    weaponPosition: [
      [0, [0, 0, 0]],
      [0.13, [-0.015, 0.06, 0.01]],
      [0.19, [-0.018, 0.062, 0.012]],
      [0.25, [-0.014, 0.052, 0.012]],
      [0.36, [-0.012, 0.064, 0.006]],
      [0.64, [-0.012, 0.066, 0.008]],
      [0.7, [-0.014, 0.078, 0.006]],
      [0.76, [-0.012, 0.068, 0.01]],
      [1, [0, 0, 0]],
    ],
    weaponRotation: [
      [0, [0, 0, 0]],
      [0.13, [0.24, 0.16, -0.5]],
      [0.19, [0.24, 0.13, -0.55]],
      [0.25, [0.17, 0.15, -0.52]],
      [0.36, [0.22, 0.17, -0.48]],
      [0.64, [0.24, 0.17, -0.52]],
      [0.7, [0.31, 0.17, -0.5]],
      [0.76, [0.25, 0.21, -0.45]],
      [1, [0, 0, 0]],
    ],
    left: [
      { t: 0, grip: "rest" },
      { t: 0.03, grip: "rest" },
      { ...around(-4, [-0.034, -0.02, 0.012], open), t: 0.09 },
      { ...seat, t: 0.13 },
      { ...around(LOOSE), t: 0.19 },
      { ...around(LOOSE, [-0.004, -0.058, 0.002]), t: 0.25 },
      {
        t: 0.32,
        space: "view",
        knuckle: [-0.13, -0.235, -0.34],
        forward: [0.1, 0.5, -0.86],
        lateral: [-0.86, 0.5, 0.1],
        pose: seat.pose,
        pole: seat.pole,
      },
      {
        t: 0.36,
        space: "view",
        knuckle: [-0.21, -0.25, -0.33],
        forward: [-0.25, 0.4, -0.88],
        lateral: [-0.9, 0.3, 0.32],
        pose: open,
        pole: seat.pole,
      },
      {
        t: 0.44,
        space: "view",
        knuckle: [-0.13, -0.44, -0.24],
        forward: [0.3, 0.2, -0.93],
        lateral: [-0.3, 0.93, 0.1],
        pose: seat.pose,
        pole: seat.pole,
      },
      {
        t: 0.54,
        space: "view",
        knuckle: [-0.105, -0.13, -0.36],
        forward: [0.62, 0.28, -0.73],
        lateral: [-0.1, 0.95, 0.28],
        pose: seat.pose,
        pole: seat.pole,
      },
      {
        t: 0.57,
        space: "view",
        knuckle: [-0.1, -0.135, -0.358],
        forward: [0.64, 0.24, -0.73],
        lateral: [-0.02, 0.96, 0.26],
        pose: seat.pose,
        pole: seat.pole,
      },
      { ...around(LOOSE, [-0.002, -0.062, 0.002]), t: 0.65 },
      { ...around(LOOSE), t: 0.7 },
      { ...seat, t: 0.76 },
      { ...around(-4, [-0.03, -0.022, 0.004], open), t: 0.82 },
      { t: 0.92, grip: "rest" },
      { t: 1, grip: "rest" },
    ],
    seat,
    mag: [
      [0, "in"],
      [0.13, "spent"],
      [0.335, "cast"],
      [0.43, "hand"],
      [0.76, "in"],
    ],
    events: [
      [0.13, "dryfire"],
      [0.2, "magout"],
      [0.34, "cast"],
      [0.5, "cloth"],
      [0.7, "dryfire"],
      [0.76, "magin"],
    ],
  };
}

/**
 * Inspection: the weapon comes toward the centre, rolls to show its left
 * flank, then turns to show the ejection port side, and settles back.
 * `far` is that second hold, for a weapon whose support arm would otherwise
 * come too close to the eye.
 */
function inspect({
  yaw = 1.05,
  lift = 0.07,
  near = -0.09,
  side = -0.1,
  roll = 0.15,
  far = null,
} = {}) {
  if (far)
    return {
      weaponPosition: [
        [0, [0, 0, 0]],
        [0.15, [side, lift, near]],
        [0.38, [side - 0.006, lift + 0.006, near]],
        [0.62, far.position],
        [0.85, far.position.map((v, i) => v + (i === 1 ? 0.006 : 0))],
        [1, [0, 0, 0]],
      ],
      weaponRotation: [
        [0, [0, 0, 0]],
        [0.15, [0.05, yaw, roll]],
        [0.38, [0.08, yaw + 0.06, roll + 0.05]],
        [0.62, far.rotation],
        [0.85, far.rotation.map((v) => v * 1.06)],
        [1, [0, 0, 0]],
      ],
      events: [
        [0.08, "cloth"],
        [0.46, "cloth"],
      ],
    };
  return {
    weaponPosition: [
      [0, [0, 0, 0]],
      [0.16, [side, lift, near]],
      [0.46, [side - 0.006, lift + 0.006, near]],
      [0.6, [side * 0.8, lift * 0.85, near * 0.8]],
      [0.86, [side * 0.8, lift * 0.9, near * 0.8]],
      [1, [0, 0, 0]],
    ],
    weaponRotation: [
      [0, [0, 0, 0]],
      [0.16, [0.05, yaw, roll]],
      [0.46, [0.08, yaw + 0.06, roll + 0.05]],
      [0.6, [0.3, yaw * 0.7, -0.85]],
      [0.86, [0.36, yaw * 0.68, -0.92]],
      [1, [0, 0, 0]],
    ],
    events: [
      [0.08, "cloth"],
      [0.55, "cloth"],
    ],
  };
}

export const RIGS = {
  vigil: {
    // In kilograms, loaded: how it follows the hands (heft.js).
    mass: 1.1,
    // Weapon root in the view frame (eyes at the origin, looking down -z).
    hip: { position: [0.07, -0.078, -0.36], rotation: [0.02, 0.05, -0.02] },
    // Virtual shoulders behind the eye keep the arms almost straight.
    shoulders: { right: [0, -0.04, 0.18], left: [0, -0.04, 0.18] },
    shouldersAim: { right: [-0.02, -0.24, 0.1], left: [0.05, -0.28, 0.08] },
    flash: "pistol",
    kick: { back: 0.9, rise: 0.1, pitch: 3.2, yaw: 0.5, roll: 1.0, ads: 0.5 },
    // Sprint: high ready, the muzzle up and the pistol by the cheek.
    sprint: { position: [0.11, -0.1, -0.3], rotation: [0.9, 0.25, -0.25] },
    // Eye relief behind the rear sight when aiming.
    relief: 0.4,
    grips: {
      right: {
        // Middle knuckle, forward (wrist -> knuckle), lateral (pinky -> index).
        knuckle: [0.0518, -0.0551, 0.0501],
        forward: [0.4749, 0.1604, -0.8653],
        lateral: [-0.1616, 0.9824, 0.0935],
        pole: [0.7, -0.9, 0.3],
        pose: {
          index: [0.52, 0.61, 0.12],
          middle: [0.8, 0.62, 0.4],
          ring: [0.85, 0.46, 0.42],
          pinky: [0.7, 0.29, 0.32],
          thumb: [0.25, 0.61, 0.6, 0.15],
        },
      },
      left: {
        knuckle: [-0.0409, -0.095, -0.0028],
        forward: [0.2412, -0.2074, -0.948],
        lateral: [-0.0979, 0.9667, -0.2364],
        pole: [-0.5, -1, 0.1],
        pose: {
          index: [0.86, 0.37, 0.14],
          middle: [0.97, 0.21, 0.21],
          ring: [0.97, 0.13, 0.15],
          pinky: [0.94, 0.28, 0.17],
          thumb: [-0.6, -0.31, -0.25, -0.32],
        },
      },
    },
    muzzle: "muzzle",
    eject: "eject",
    action: { part: "slide", travel: 0.052, lock: 0.82, lockOnEmpty: true },
    actions: {
      inspect: inspect({ yaw: 0.95, lift: 0.05, near: -0.02, side: -0.07 }),
      reload: pistolReload(false),
      reloadEmpty: pistolReload(true),
    },
  },
  spectre: {
    mass: 2.9,
    hip: { position: [0.085, -0.112, -0.34], rotation: [0.01, 0.04, -0.03] },
    // Sprint: carried across the chest, canted, the muzzle to the left.
    sprint: { position: [0.12, -0.085, -0.3], rotation: [-0.1, 0.75, 0.7] },
    shoulders: { right: [0, -0.07, 0.14], left: [0.05, -0.12, -0.14] },
    shouldersAim: { right: [-0.03, -0.16, 0.12], left: [0.03, -0.14, -0.04] },
    // Red dot: the tube's axis, eye a hand's breadth behind the rear hood.
    relief: 0.15,
    pivot: [0, -0.05, 0.08],
    flash: "smg",
    kick: {
      back: 0.55,
      rise: 0.06,
      pitch: 1.3,
      yaw: 0.55,
      roll: 0.7,
      ads: 0.45,
    },
    aimRate: 13,
    grips: {
      right: {
        knuckle: [0.0539, -0.0819, 0.0656],
        forward: [0.3756, 0.2666, -0.8876],
        lateral: [-0.1304, 0.9634, 0.2341],
        pole: [0.7, -0.9, 0.3],
        pose: {
          index: [0.55, 0, -0.1],
          middle: [1.21, 0.55, 0.27],
          ring: [1.23, 0.4, 0.25],
          pinky: [1.17, 0.2, 0.2],
          thumb: [0.63, 0.67, 0.66, 0.2],
        },
      },
      left: {
        knuckle: [0.0114, -0.0619, -0.1582],
        forward: [0.8448, -0.1537, -0.5126],
        lateral: [-0.5009, 0.1101, -0.8585],
        pole: [-0.4, -1, 0.15],
        pose: {
          index: [0.5, 0.79, 0.42],
          middle: [0.85, 0.63, 0.24],
          ring: [0.91, 0.46, 0.28],
          pinky: [0.79, 0.28, 0.18],
          thumb: [-0.04, 0.08, -0.25, -0.1],
        },
      },
    },
    muzzle: "muzzle",
    eject: "eject",
    action: { part: "bolt", travel: 0.042 },
    parts: { charging_handle: { axis: [0, 0, 1], travel: 0.06 } },
    actions: {
      inspect: inspect({
        far: { position: [-0.14, 0.08, -0.12], rotation: [0.1, -0.8, 0.25] },
      }),
      reload: smgReload(false),
      reloadEmpty: smgReload(true),
    },
  },
  marauder: {
    mass: 3.8,
    hip: { position: [0.09, -0.118, -0.39], rotation: [0.01, 0.035, -0.03] },
    sprint: { position: [0.12, -0.085, -0.3], rotation: [-0.1, 0.75, 0.7] },
    shoulders: { right: [0, -0.07, 0.14], left: [0.05, -0.12, -0.2] },
    shouldersAim: { right: [-0.03, -0.16, 0.12], left: [0.03, -0.14, -0.08] },
    relief: 0.145,
    pivot: [0, -0.05, 0.08],
    flash: "rifle",
    kick: {
      back: 0.75,
      rise: 0.07,
      pitch: 1.6,
      yaw: 0.5,
      roll: 0.8,
      ads: 0.45,
    },
    aimRate: 11,
    grips: {
      right: {
        knuckle: [0.0538, -0.067, 0.0984],
        forward: [0.434, 0.1611, -0.8864],
        lateral: [-0.1255, 0.9851, 0.1176],
        pole: [0.7, -0.9, 0.3],
        pose: {
          index: [0.61, 0.19, -0.1],
          middle: [1.04, 0.58, 0.36],
          ring: [1.11, 0.4, 0.38],
          pinky: [1.02, 0.23, 0.34],
          thumb: [0.78, 0.45, 0.2, 0.63],
        },
      },
      left: {
        knuckle: [0.0165, -0.0511, -0.2179],
        forward: [0.8439, 0.0023, -0.5365],
        lateral: [-0.5364, 0.0193, -0.8437],
        pole: [-0.4, -1, 0.15],
        pose: {
          index: [0.37, 0.88, 0.33],
          middle: [0.82, 0.57, 0.29],
          ring: [0.94, 0.48, 0.17],
          pinky: [0.83, 0.54, 0.2],
          thumb: [-0.02, -0.08, -0.25, -0.15],
        },
      },
    },
    muzzle: "muzzle",
    eject: "eject",
    action: { part: "bolt", travel: 0.08, lock: 0.9, lockOnEmpty: true },
    actions: {
      inspect: inspect(),
      reload: rifleReload(false),
      reloadEmpty: rifleReload(true),
    },
  },
  requiem: {
    mass: 3.6,
    hip: { position: [0.09, -0.12, -0.37], rotation: [0.01, 0.035, -0.03] },
    sprint: { position: [0.12, -0.085, -0.3], rotation: [-0.1, 0.75, 0.7] },
    shoulders: { right: [0, -0.07, 0.14], left: [0.05, -0.12, -0.2] },
    shouldersAim: { right: [-0.03, -0.16, 0.12], left: [0.03, -0.14, -0.08] },
    // Cheek on the comb: the ghost ring open around the bead, the stock
    // below the view.
    relief: 0.125,
    pivot: [0, -0.05, 0.1],
    flash: "shotgun",
    kick: { back: 1.4, rise: 0.12, pitch: 4.2, yaw: 0.7, roll: 1.4, ads: 0.6 },
    aimRate: 10,
    ejectOnCycle: true,
    shellEject: true,
    cycle: { name: "pump", duration: 0.46, delay: 0.1 },
    grips: {
      right: {
        knuckle: [0.0502, -0.059, 0.1327],
        forward: [-0.067, -0.5354, -0.8419],
        lateral: [0.3431, 0.78, -0.5234],
        pole: [0.7, -0.9, 0.3],
        pose: {
          index: [0.29, 0.08, -0.09],
          middle: [0.97, 0.51, 0.26],
          ring: [1.14, 0.22, 0.49],
          pinky: [0.95, 0.25, 0.29],
          thumb: [-0.36, -0.46, -0.25, -0.17],
        },
      },
      left: {
        space: "pump",
        knuckle: [0.0077, -0.0512, 0.0106],
        forward: [0.8217, -0.1873, -0.5382],
        lateral: [-0.5317, 0.0877, -0.8424],
        pole: [-0.4, -1, 0.15],
        pose: {
          index: [0.37, 0.78, 0.45],
          middle: [0.75, 0.7, 0.41],
          ring: [0.82, 0.58, 0.4],
          pinky: [0.73, 0.37, 0.26],
          thumb: [-0.14, -0.02, -0.25, -0.23],
        },
      },
    },
    muzzle: "muzzle",
    eject: "eject",
    parts: {
      pump: { axis: [0, 0, 1], travel: 0.085 },
      bolt: { axis: [0, 0, 1], travel: 0.085 },
    },
    actions: {
      pump: PUMP,
      inspect: inspect({
        far: { position: [-0.09, 0.08, -0.13], rotation: [0.3, 0.6, 0.9] },
      }),
      ...shotgunLoad(),
    },
    shellReload: { start: 0.32, shell: 0.5, end: 0.3 },
  },
  longinus: {
    mass: 6.5,
    hip: { position: [0.095, -0.13, -0.42], rotation: [0.01, 0.03, -0.03] },
    sprint: { position: [0.12, -0.085, -0.3], rotation: [-0.1, 0.75, 0.7] },
    shoulders: { right: [0, -0.07, 0.14], left: [0.05, -0.12, -0.22] },
    shouldersAim: { right: [-0.03, -0.16, 0.12], left: [0.03, -0.14, -0.1] },
    relief: 0.09,
    pivot: [0, -0.05, 0.08],
    flash: "sniper",
    kick: { back: 1.6, rise: 0.1, pitch: 3.6, yaw: 0.5, roll: 1.2, ads: 0.35 },
    aimRate: 7.5,
    ejectOnCycle: true,
    cycle: { name: "bolt", duration: 0.78, delay: 0.16, unaim: true },
    grips: {
      right: {
        knuckle: [0.0598, -0.0889, 0.0799],
        forward: [0.3892, 0.257, -0.8846],
        lateral: [-0.112, 0.9664, 0.2315],
        pole: [0.7, -0.9, 0.3],
        pose: {
          index: [0.55, 0, -0.1],
          middle: [1.21, 0.33, 0.34],
          ring: [1.25, 0.15, 0.47],
          pinky: [1.17, 0, 0.25],
          thumb: [0.53, 0.8, 0.51, 0.59],
        },
      },
      left: {
        knuckle: [0.0014, -0.0765, -0.1937],
        forward: [0.7811, -0.3152, -0.539],
        lateral: [-0.498, 0.2062, -0.8423],
        pole: [-0.4, -1, 0.15],
        pose: {
          index: [0.43, 0.9, 0.27],
          middle: [0.87, 0.54, 0.24],
          ring: [0.97, 0.35, 0.18],
          pinky: [0.63, 0.59, 0.29],
          thumb: [-0.07, 0.1, -0.25, -0.18],
        },
      },
    },
    muzzle: "muzzle",
    eject: "eject",
    parts: {
      bolt_handle: {
        axis: [0, 0, 1],
        travel: 0.1,
        turnAxis: [0, 0, 1],
        turn: 1.1,
      },
      bolt: { axis: [0, 0, 1], travel: 0.1 },
    },
    actions: {
      inspect: inspect({
        yaw: 1.0,
        lift: 0.08,
        near: -0.14,
        side: -0.12,
        far: { position: [-0.1, 0.05, -0.12], rotation: [0.35, 0.35, 1.25] },
      }),
      bolt: sniperCycle(),
      reload: sniperReload(false),
      reloadEmpty: sniperReload(true),
    },
  },
  eclipse: {
    mass: 4.5,
    hip: { position: [0.09, -0.115, -0.36], rotation: [0.01, 0.035, -0.03] },
    sprint: { position: [0.12, -0.085, -0.3], rotation: [-0.1, 0.75, 0.7] },
    shoulders: { right: [0, -0.07, 0.14], left: [0.04, -0.12, -0.08] },
    shouldersAim: { right: [-0.03, -0.16, 0.12], left: [0.03, -0.04, 0.05] },
    relief: 0.14,
    pivot: [0, -0.05, 0.08],
    flash: "energy",
    kick: { back: 0.8, rise: 0.08, pitch: 2.2, yaw: 0.5, roll: 1.1, ads: 0.5 },
    aimRate: 11,
    grips: {
      right: {
        knuckle: [0.0545, -0.0702, 0.0733],
        forward: [0.3416, 0.0523, -0.9384],
        lateral: [-0.0179, 0.9986, 0.0492],
        pole: [0.7, -0.9, 0.3],
        pose: {
          spread: 0.6,
          index: [0.36, 0.36, 0.03],
          middle: [0.87, 0.87, 0.57],
          ring: [0.84, 0.84, 0.55],
          pinky: [0.69, 0.69, 0.45],
          thumb: [1.16, 0.57, 0.33, 0.9],
        },
      },
      left: {
        knuckle: [-0.0208, -0.0833, -0.1611],
        forward: [0.5221, 0.5299, -0.6683],
        lateral: [-0.3263, 0.848, 0.4176],
        pole: [-0.4, -1, 0.15],
        pose: {
          index: [0.68, 0.63, 0.41],
          middle: [0.95, 0.9, 0.59],
          ring: [0.89, 0.84, 0.55],
          pinky: [0.77, 0.72, 0.47],
          thumb: [0.65, 0.24, 0.84, 0.7],
        },
      },
    },
    muzzle: "muzzle",
    actions: {
      inspect: inspect(),
      reload: phialReload(),
      reloadEmpty: phialReload(),
    },
  },
};

export const deg2rad = deg;
