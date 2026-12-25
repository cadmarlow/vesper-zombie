import { KITS } from "../../content/decor/index.js";
import { DROPS } from "../../content/drops.js";
import { GRAVE } from "../../content/graves.js";
import { EAST, NORTH, Plan, SOUTH, WEST } from "../../site/plan.js";
import { aidPost, furnish } from "../machines.js";

// L'Abbaye des Cendres. The dead of the epidemic were carried here once the
// cemeteries were full. From south to north: the churchyard, the nave, the
// choir. West of the nave the ossuary, then the scriptorium; east of it the
// cloister, then the room of the rite. Each side is a loop.

const PIERS = [9, 4, -1, -6, -11, -16, -21, -26];
const BAYS = [11.5, 6.5, 1.5, -3.5, -8.5, -13.5, -18.5, -23.5, -28.5];
const CABINET = [1.6, 1.5, 2.7];
const CANDLE = 0xff9340,
  EMBER = 0xff7c28,
  BULB = 0xffbf78;

/** World position of a point given in the frame of a turned prop. */
const spot = (x, z, yaw, dx, dz) => [
  x + dx * Math.cos(yaw) + dz * Math.sin(yaw),
  z - dx * Math.sin(yaw) + dz * Math.cos(yaw),
];

/** A flame in the plan: the candles, the light they send and their soot. */
function flames(p, name, x, z, { y = 0, yaw, power = 2.4, reach = 6 } = {}) {
  const tall = name === "candelabra";
  const body = p.prop(name, x, z, {
    y,
    yaw: yaw ?? p.range(0, 6.28),
    solid: tall ? undefined : false,
  });
  p.lamp(x, y + (tall ? 1.72 : 0.42), z, {
    body,
    color: CANDLE,
    power,
    reach,
    circuit: "flame",
    mood: "flame",
    halo: 0.009,
  });
}
/** Something that hangs from `top` and never stops moving. */
function hang(p, name, x, z, top, drop, options = {}) {
  p.prop(name, x, z, {
    y: top,
    drop,
    loose: true,
    solid: false,
    yaw: p.range(0, 6.28),
    swing: p.range(0.02, 0.05),
    ...options,
  });
}
/** Two jambs of a doorway: the module itself is hollow. */
function jambs(p, x, z, yaw, width, opening, depth, back) {
  const side = (width - opening) / 2;
  for (const s of [-1, 1]) {
    const [cx, cz] = spot(x, z, yaw, (s * (opening + side)) / 2, back);
    const turned = Math.abs(Math.sin(yaw)) > 0.5;
    p.solid(cx, cz, turned ? depth : side, turned ? side : depth, 7, {
      wall: true,
    });
  }
}

function church(p) {
  p.room("nave", -10.8, -16, 10.8, 14, { label: "Nef", floor: "slate" });
  p.room("choir", -10.8, -31, 10.8, -16, { label: "Chœur", floor: "slate" });
  for (const side of [-1, 1]) {
    for (const z of PIERS) {
      const broken = side > 0 && z === -6;
      p.prop(
        broken ? "pier-broken" : p.random() < 0.4 ? "pier-b" : "pier-a",
        side * 5,
        z,
        {
          yaw: p.pick([0, EAST, NORTH, WEST]),
          solid: [1, 1, 4.4],
        },
      );
    }
    // The last arch of the choir lands on a pier caught in the east wall.
    p.prop(side < 0 ? "pier-a" : "pier-b", side * 5, -31, {
      solid: [1, 1, 4.4],
    });
    for (const z of BAYS) {
      const inward = side < 0 ? EAST : WEST;
      const ruined = side > 0 && (z === -3.5 || z === -8.5);
      p.prop(ruined ? "arcade-broken" : "arcade", side * 5, z, {
        yaw: z === -8.5 ? inward + Math.PI : inward,
        solid: false,
      });
      p.prop(
        ruined || (side < 0 && z === 1.5) ? "clerestory-broken" : "clerestory",
        side * 5,
        z,
        { yaw: inward, solid: false },
      );
      p.prop(
        (side > 0 && (z === -3.5 || z === -8.5)) || (side < 0 && z === 11.5)
          ? "vault-aisle-broken"
          : "vault-aisle",
        side * 7.5,
        z,
        { solid: false },
      );
    }
  }
  // Open sky over the middle of the nave and over the altar.
  const vaults = {
    11.5: "vault-nave",
    6.5: "vault-nave-broken",
    1.5: "rib-nave",
    [-3.5]: "rib-nave",
    [-8.5]: "vault-nave-broken",
    [-13.5]: "vault-nave",
    [-18.5]: "vault-nave",
    [-23.5]: "vault-nave-broken",
    [-28.5]: "vault-nave",
  };
  for (const z of BAYS)
    p.prop(vaults[z], 0, z, {
      solid: false,
      // The same ruin never twice the same way round.
      yaw: z === -8.5 || z === -3.5 ? Math.PI : 0,
    });
  const west = {
      11.5: "wall-breach",
      [-3.5]: "wall-door",
      [-23.5]: "wall-door",
    },
    east = {
      6.5: "wall-window",
      1.5: "wall-door",
      [-3.5]: "wall-window",
      [-8.5]: "wall-window",
      [-13.5]: "wall-window",
      [-23.5]: "wall-door",
    };
  for (const [side, row] of [
    [-1, west],
    [1, east],
  ])
    for (const z of BAYS) {
      const name = row[z] || "wall-blind",
        yaw = side < 0 ? EAST : WEST;
      const doorway = name === "wall-door";
      p.prop(name, side * 10, z, { yaw, solid: false });
      if (doorway) jambs(p, side * 10, z, yaw, 5, 2, 0.8, -0.4);
      else p.solid(side * 10.4, z, 0.8, 5, 7.2, { wall: true });
      if (name === "wall-breach") {
        p.solid(-9.5, z, 1, 2.6, 1.5);
        p.anchor(-8, z);
      }
    }
  // West front: a wall as thick as a room, a rose, a broken gable, the stump
  // of the bell tower over the first bay.
  p.prop("portal", 0, 14, { solid: false });
  jambs(p, 0, 14, 0, 7, 2.8, 1.8, 0);
  const front = { thick: 1.2, finish: "limestone", decay: 0.6 };
  p.wall(-10.8, 14, -3.4, 14, { ...front, height: 8.5 });
  p.wall(3.4, 14, 10.8, 14, { ...front, height: 8.5, crest: 1.4 });
  // Blind arcades between the buttresses, a drip course over everything.
  for (const s of [-1, 1]) {
    p.prop("facade-bay", s * 7.7, 14.6, { solid: [4.5, 0.9, 7.5] });
    for (const x of [4.55, 7.05, 9.55])
      p.prop("string-course", s * x, 14.6, { y: 8.26, solid: false });
  }
  p.wall(-5.6, 14, 5.6, 14, {
    ...front,
    base: 8.5,
    height: 13.6,
    openings: [{ at: 5.6, width: 4.4, height: 4.4, sill: 8.8 }],
  });
  p.prop("rose", 0, 14, { y: 11, solid: false });
  p.prop("gable", 0, 14, { y: 13.6, solid: false });
  for (const x of [-10.9, -4.5, 4.5, 10.9])
    p.prop("buttress", x, 15.3, { solid: [1, 1.6, 7.5] });
  const tower = { thick: 0.9, finish: "masonry", base: 8.5, decay: 0.7 };
  const louvre = [{ at: 2.8, width: 1.3, height: 3.6, sill: 14.2 }];
  p.wall(-10.8, 14, -5.2, 14, {
    ...tower,
    height: 20.5,
    crest: 2.6,
    openings: louvre,
  });
  p.wall(-10.8, 8.6, -5.2, 8.6, {
    ...tower,
    height: 18.4,
    crest: 3,
    openings: louvre,
  });
  p.wall(-10.8, 8.6, -10.8, 14, { ...tower, height: 19.4, crest: 3 });
  p.wall(-5.2, 8.6, -5.2, 14, {
    ...tower,
    height: 17,
    crest: 3.4,
    openings: louvre,
  });
  // Flat east end: the rose throws the moon onto the altar.
  p.wall(-10.8, -31.2, 10.8, -31.2, {
    thick: 1,
    finish: "masonry",
    height: 13.6,
    crest: 2,
    decay: 0.7,
    openings: [
      { at: 5.3, width: 1.1, height: 3.4, sill: 2.6 },
      { at: 10.8, width: 4.4, height: 4.4, sill: 6.4 },
      { at: 16.3, width: 1.1, height: 3.4, sill: 2.6 },
    ],
  });
  p.prop("rose", 0, -31.2, { y: 8.6, solid: false });

  // Choir screen; the aisles beside it are buried under their own vaults.
  for (const s of [-1, 1]) {
    p.prop("screen", s * 3.25, -16, { solid: [3.5, 0.6, 4.4] });
    p.prop(s < 0 ? "rubble-c" : "rubble-b", s * 7.4, -16.2, {
      solid: false,
      yaw: s < 0 ? 0.12 : 2.6,
      scale: 1.35,
    });
    p.prop("beam-a", s * 7.8, -15.4, {
      solid: false,
      y: 0.9,
      yaw: s * 0.15,
      tilt: [0.5, 0.2],
    });
    p.solid(s * 7.75, -16.1, 4.5, 2, 3);
  }
  p.door("portal", 0, 14, 2.8, {
    name: "La nef",
    within: "À l’ouest, l’ossuaire. À l’est, le cloître.",
    cost: 750,
    leaves: [
      ["portal-leaf", -1.4, 13.9, 0, 1.72],
      ["portal-leaf", 1.4, 13.9, Math.PI, -1.42],
    ],
  });
  p.door("choir", 0, -16, 3, {
    name: "Le chœur",
    within: "L’autel a servi. Deux machines y tiennent encore debout.",
    cost: 1250,
    leaves: [
      ["gate-iron", -1.5, -16, 0, 1.75],
      ["gate-iron", 1.5, -16, Math.PI, -1.6],
    ],
  });
  for (const [id, name, cost, side, z, within] of [
    // prettier-ignore
    ["ossuary", "L’ossuaire", 1000, -1, -3.5, "Le groupe électrogène est au fond, sous les voûtes."],
    [
      "cloister",
      "Le cloître",
      1000,
      1,
      1.5,
      "Vous êtes à découvert. La salle du rite est au nord.",
    ],
  ])
    p.door(id, side * 10.4, z, 2, {
      name,
      within,
      cost,
      turned: true,
      leaves: [
        ["door-leaf", side * 10.4, z + 1, EAST, side * 1.9],
        ["door-leaf", side * 10.4, z - 1, WEST, side * -1.7],
      ],
    });
}

function nave(p) {
  // What is left of the pews. The rows are islands: one can always go round,
  // and the largest infected needs a lane 1.2 m wide, on whole half metres.
  const rows = [
    [8.55, "a", "b"],
    [5.7, "a", null],
    [3.3, "c", null],
    [3.8, null, "a"],
    [-1.4, "a", "a"],
    [-4.0, "b", null],
    [-6.85, "a", "c"],
    [-9.8, null, "a"],
    [-12.4, "a", "b"],
  ];
  for (const [z, left, right] of rows)
    for (const [side, kind] of [
      [-1, left],
      [1, right],
    ])
      if (kind)
        p.prop("pew-" + kind, side * 2.75 + p.range(-0.15, 0.15), z, {
          yaw: Math.PI + p.range(-0.09, 0.09) * (kind === "a" ? 1 : 3.5),
        });
  p.prop("kneeler", 1.4, 6.6, { yaw: 2.2, solid: false });
  p.prop("chandelier-fallen", 1.55, 0.74, { yaw: 0.7, scale: 0.95 });
  p.prop("rubble-a", 3.6, -3.6, { yaw: 0.4 });
  p.prop("rubble-b", 7.4, -6.8, { yaw: 0.6, scale: 0.86 });
  p.prop("beam-b", 2.2, -5.4, {
    yaw: 0.9,
    y: 0.35,
    tilt: [0.1, 0.16],
    solid: false,
  });
  p.prop("truss", -7.6, -11.65, { yaw: 1.45 });
  p.copies("block-a", [
    [1.9, -2.2, 0.4],
    [6.2, -3.1, 1.9],
  ]);
  p.copies("block-b", [
    [4.1, -6.3, 2.4],
    [-2.7, 1.8, 0.2],
  ]);
  p.copies("block-c", [
    [7.9, -5.2, 0.8],
    [1.95, -5.35, 1.1],
    [-6.05, 9.2, 2.6],
  ]);
  p.prop("font", 3.3, 11.7, { yaw: 0.6 });
  p.prop("confessional", -9.4, 1.5, { yaw: EAST });
  p.prop("effigy", 8.6, 11.4, { yaw: 0 });
  p.prop("effigy", -8.7, -13.6, { yaw: Math.PI });
  p.prop("statue-virgin", -9.35, -7.5, { yaw: EAST });
  p.prop("statue-monk", 9.2, 8.9, { yaw: WEST });
  p.prop("statue-monk", -9.3, -5.9, { yaw: EAST });
  p.prop("lectern", -1.5, -14.6, { yaw: 0.35 });
  p.prop("bell", -8, 12.1, { yaw: 0.9 });
  p.prop("sandbags", 1.9, 12.3, { yaw: 0.15 });
  // Burial slabs pushed aside from below.
  for (const [x, z, yaw] of [
    [-7.3, 3.7, 0.12],
    [7.4, 3.9, -0.2],
    [-2.5, -10.6, 0.08],
  ]) {
    p.prop("trapdoor", x, z, { yaw });
    p.anchor(x, z);
  }
  hang(p, "chandelier", -7.5, 6.5, 6.5, 0, { swing: 0.03 });
  hang(p, "hanged-a", 5.1, 6.5, 6.8, 1.9);
  hang(p, "hanged-b", -5, -8.5, 6.8, 2.1);
  hang(p, "cage", 7.5, -13.5, 6.5, 1.2, { swing: 0.04 });
  hang(p, "hanged-a", -7.6, -1.2, 6.2, 1.3);
  p.copies("shroud-a", [
    [-3.9, 11.2, 0.3],
    [-2.9, 11.3, 0.12],
    [8.9, -0.9, 0.05],
  ]);
  p.copies("shroud-b", [
    [-4.9, 11.1, -0.1],
    [8.0, -1.2, -0.15],
    [-9.1, 8.9, 1.5],
  ]);
  p.copies("shroud-c", [
    [-5.75, 3.95, WEST],
    [9.45, -10.9, WEST],
  ]);
  p.prop("bone-scatter", 7.1, 4.9, { yaw: 1.2, solid: false });
  flames(p, "candelabra", -5.9, 10, { power: 4.2, reach: 7.5 });
  flames(p, "candles-a", 8.9, 9.9, {});
  flames(p, "candles-b", -9.2, -7.2, { power: 2.8 });
  flames(p, "candles-c", 4.1, 3.6, {});
  flames(p, "candles-a", -4.4, -5.6, {});
  flames(p, "candles-b", 9.3, -12.1, {});
  flames(p, "candles-c", -1.4, -15.2, { power: 3 });
  flames(p, "candelabra", 1.95, -14.9, { power: 4.2, reach: 7.5 });
  for (const [x, z, y] of [
    [-3.7, 9, 4.6],
    [3.7, -1, 4.6],
    [-3.7, -11, 4.6],
    [8.2, 1.5, 4.7],
    [-8.2, -3.5, 4.7],
  ])
    bulb(p, x, y, z, { delay: Math.abs(z - 9) * 0.05 });
  p.prop("lamp-pole", 8.6, -8.9, { yaw: -2.2 });
  p.lamp(8.4, 2.05, -9.1, {
    color: 0xfff0d2,
    power: 26,
    reach: 16,
    mood: "dying",
    halo: 0.009,
    delay: 0.9,
  });
  p.copies("cable-run", [
    [-3.7, 6, 0, { y: 4.9 }],
    [-3.7, 3, 0, { y: 4.9 }],
    [3.7, -4, 0, { y: 4.9 }],
  ]);
}
/** Caged bulb of the improvised circuit. */
function bulb(p, x, y, z, options = {}) {
  p.lamp(x, y - 0.4, z, {
    color: BULB,
    power: 13,
    reach: 13,
    fixture: "lamp-cage",
    fy: y,
    mood: p.random() < 0.35 ? "dying" : "steady",
    halo: 0.007,
    ...options,
  });
}

function choir(p) {
  p.prop("altar-ritual", 0, -25, { yaw: 0 });
  p.prop("altar", 0, -29.6, { yaw: 0 });
  p.prop("organ", -7.6, -29.9, { yaw: 0 });
  p.prop("effigy", 7.7, -29.2, { yaw: EAST });
  p.prop("statue-monk", -4, -30, { yaw: 0.3 });
  p.prop("statue-monk", 4, -30, { yaw: -0.3 });
  p.prop("trapdoor", -7.6, -20.6, { yaw: 0.3 });
  p.anchor(-7.6, -20.6);
  p.prop("trapdoor", 7.4, -25.6, { yaw: -0.15 });
  p.anchor(7.4, -25.6);
  p.anchor(0, -28);
  // The rite: seven bodies over the slab, their ropes lost in the vault.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    hang(
      p,
      i % 2 ? "hanged-b" : "hanged-a",
      Math.sin(a) * 3.1,
      -25 + Math.cos(a) * 2.7,
      11.4,
      6 + (i % 3) * 0.55,
      { yaw: a, swing: p.range(0.008, 0.018) },
    );
  }
  for (const [x, z] of [
    [-1.9, -23.4],
    [1.9, -23.4],
    [-2.1, -26.8],
    [2.1, -26.8],
  ])
    flames(p, "candelabra", x, z, { power: 3.4, reach: 7 });
  flames(p, "candles-b", -0.7, -22.9, { power: 2 });
  flames(p, "candles-c", 0.8, -22.8, { power: 2 });
  flames(p, "candles-a", 1.1, -29.3, { y: 1.05, power: 2.2 });
  flames(p, "candles-a", -8.9, -18.4, {});
  p.copies("shroud-b", [
    [-3.4, -19.1, 0.4],
    [3.6, -20.2, -0.3],
  ]);
  p.prop("rubble-a", 3.4, -18.6, { yaw: 1.9 });
  p.prop("pew-c", -2.6, -18.3, { yaw: 2.5 });
  p.prop("bones-pile", 0, -27.1, { solid: false });
  bulb(p, -8.1, 4.7, -23.5, { delay: 1.6 });
  bulb(p, 8.1, 4.7, -23.5, { delay: 1.7 });
  p.lamp(0, 5.2, -20.4, {
    color: 0xffe6c0,
    power: 18,
    reach: 15,
    fixture: "lamp-cage",
    fy: 5.6,
    delay: 1.5,
  });
  p.stain(0, -25, 3.4, 3);
  p.mark("pool-a", 0.3, 0, -23.3, { scale: 1.3 });
  p.mark("smear-a", -0.5, 0, -20.4, { turn: 0.1 });
}

const VAULT = 3.6,
  CRYPT_X = [-12.9, -16.5, -20.1, -23.7, -27.3],
  CRYPT_Z = [7.5, 3.9, 0.3, -3.3, -6.9, -10.5, -14.1, -17.7];
function ossuary(p) {
  p.room("ossuary", -29.4, -20.1, -10.8, 9.6, {
    label: "Ossuaire",
    floor: "slate",
    floorCoat: 0xb8aa96,
    wall: "masonry",
    decay: 1,
    height: 3.2,
  });
  const wall = { thick: 0.6, height: 3.2 };
  p.wall(-29.4, 9.6, -10.8, 9.6, wall);
  p.wall(-29.4, -20.1, -29.4, 9.6, wall);
  p.wall(-29.4, -20.1, -10.8, -20.1, {
    ...wall,
    openings: [{ at: 9.4, width: 2.4, height: 2.35 }],
  });
  const missing = new Set(["-23.7,0.3", "-16.5,-10.5"]);
  for (const x of CRYPT_X)
    for (const z of CRYPT_Z)
      if (!missing.has(`${x},${z}`))
        p.prop("crypt-vault", x, z, {
          solid: false,
          yaw: p.pick([0, Math.PI]),
        });
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 7; j++)
      p.prop("crypt-pier", CRYPT_X[i] - VAULT / 2, CRYPT_Z[j] - VAULT / 2, {
        yaw: p.pick([0, EAST, NORTH, WEST]),
        solid: [0.62, 0.62, 2.6],
      });
  const panel = () => p.pick(["ossuary-a", "ossuary-b", "ossuary-c"]);
  const niche = (x, z, yaw, name = panel()) => {
    const [ax, az] = spot(x, z, yaw, 0, 0);
    p.prop("crypt-arch", ax, az, { yaw, solid: false });
    const [bx, bz] = spot(x, z, yaw, 0, 0.12);
    p.prop(name, bx, bz, {
      yaw,
      y: name === "loculus" ? 0.7 : 0,
      solid: false,
    });
    const turned = Math.abs(Math.sin(yaw)) > 0.5;
    p.solid(bx, bz, turned ? 0.5 : 2.2, turned ? 2.2 : 0.5, 2.4);
  };
  for (const x of CRYPT_X) {
    niche(x, 9.3, NORTH);
    if (x !== -20.1) niche(x, -19.8, SOUTH);
  }
  for (const z of CRYPT_Z) {
    niche(-29.1, z, EAST, z === 0.3 || z === -10.5 ? "loculus" : undefined);
    if (z !== -3.3) niche(-10.95, z, WEST, z === 3.9 ? "loculus" : undefined);
  }
  // Walls of bones between some piers turn the hall into a maze. The dead are
  // stacked on both sides of a thin core, between stone jambs and a lintel.
  const partition = (x1, z1, x2, z2) => {
    const alongX = z1 === z2,
      x = (x1 + x2) / 2,
      z = (z1 + z2) / 2,
      end = x2 - x + (z2 - z) - 0.3,
      side = 1.03;
    const course = (from, to, look) =>
      p.wall(
        alongX ? x + from : x,
        alongX ? z : z + from,
        alongX ? x + to : x,
        alongX ? z : z + to,
        { height: 2.95, thick: 1, finish: "masonry", decay: 1, ...look },
      );
    course(-end, -side);
    course(side, end);
    course(-side, side, { thick: 0.34, height: 2.42 });
    course(-side, side, { base: 2.4 });
    for (const s of [1, -1])
      p.prop(
        panel(),
        x + (alongX ? 0 : s * 0.32),
        z + (alongX ? s * 0.32 : 0),
        {
          yaw: alongX ? (s > 0 ? SOUTH : NORTH) : s > 0 ? EAST : WEST,
          solid: [2.1, 0.3, 2.4],
        },
      );
  };
  partition(-18.3, 2.1, -14.7, 2.1);
  partition(-21.9, 2.1, -21.9, 5.7);
  partition(-25.5, -1.5, -21.9, -1.5);
  partition(-18.3, -8.7, -18.3, -5.1);
  partition(-25.5, -8.7, -25.5, -5.1);
  partition(-18.3, -12.3, -14.7, -12.3);
  partition(-25.5, -12.3, -21.9, -12.3);
  partition(-21.9, -19.8, -21.9, -15.9);
  // Seen first from the door: a body at eye level, then the glow behind it.
  hang(p, "hanged-b", -16.4, -3.1, 2.9, 0, { swing: 0.045, yaw: 1.2 });
  hang(p, "hanged-a", -23.8, 4.1, 2.9, 0);
  hang(p, "hanged-a", -13, -14.2, 2.9, 0);
  hang(p, "cage", -20.1, -10.4, 2.95, 0, { swing: 0.03 });
  p.copies("bones-pile", [
    [-11.7, -7.9, 0.4, { solid: false }],
    [-26.6, 8.4, 2, { solid: false }],
    [-19.5, 7.9, 1.2, { solid: false }],
    [-28, -8.4, 1.4, { solid: false }],
  ]);
  p.copies("bone-scatter", [
    [-20.2, -3.4, 0.6, { solid: false }],
    [-16, 5.8, 2.9, { solid: false }],
    [-24, -16.1, 1.1, { solid: false }],
  ]);
  p.copies("shroud-a", [
    [-27.9, 5.4, 0.05],
    [-15.9, 8.3, 1.5],
    [-12.2, -17.6, 0.3],
  ]);
  p.copies("shroud-c", [
    [-28.4, -5.1, EAST],
    [-18.3, -14.8, SOUTH],
  ]);
  p.prop("coffin-b", -24, 7.9, { yaw: 1.35 });
  p.prop("statue-virgin", -27.4, -3.4, { yaw: EAST });
  p.machine("power", -28, -17.6, EAST, { size: CABINET });
  for (const [name, x, z, power] of [
    ["candles-a", -14.7, 1.3, 2.4],
    ["candles-b", -20.2, 3.3, 2.6],
    ["candles-c", -27.6, 0.4, 2.2],
    ["candles-a", -22.7, -5.8, 2.4],
    ["candles-b", -16.7, -7.2, 2.4],
    ["candles-c", -20, -14.2, 2.6],
    ["candles-a", -26.7, -15.1, 2.6],
    ["candles-b", -13, -11.2, 2],
  ])
    flames(p, name, x, z, { power, reach: 5.5 });
  for (const [x, z] of [
    [-12.9, -3.3],
    [-20.1, -3.3],
    [-27.3, -6.9],
    [-20.1, 7.5],
    [-16.5, -17.7],
  ])
    bulb(p, x, 2.9, z, { power: 7.5, reach: 9, delay: 0.3 });
  for (const [x, z] of [
    [-27.6, 7.6],
    [-13, 7.6],
    [-28, 0.3],
    [-27.6, -11],
    [-12.4, -16.4],
    [-20.4, -8],
  ])
    p.anchor(x, z);
  p.pool(-22, -4.4, 1.8, 1.1);
  p.pool(-14.9, -15.4, 1.3, 1.9);
  p.pool(-26.4, 3.2, 1.2, 1.6);
}

function scriptorium(p) {
  p.room("scriptorium", -24.4, -31.2, -10.8, -20.1, {
    label: "Scriptorium",
    floor: "boards",
    wall: "masonry",
    ceiling: "boards",
    ceilingCoat: 0x6e6256,
    decay: 0.9,
    height: 4.2,
    gaps: [
      { x: -20.4, z: -27.8, w: 2.6, d: 1.7 },
      { x: -14, z: -23, w: 1.4, d: 2.2 },
    ],
  });
  p.wall(-24.4, -31.2, -10.8, -31.2, { thick: 0.6 });
  p.wall(-24.4, -31.2, -24.4, -20.1, { thick: 0.6 });
  p.door("scriptorium", -20, -20.1, 2.4, {
    name: "Le scriptorium",
    within:
      "Ils y ont recopié les noms jusqu’à la fin. Un casier de munitions y est resté.",
    cost: 1000,
    fallen: true,
    leaves: [["planks", -20, -19.75, 0, 0]],
  });
  p.copies("bookcase", [
    [-22.6, -30.65, SOUTH],
    [-20.8, -30.65, SOUTH],
    [-17.2, -30.65, SOUTH],
    [-15.4, -30.65, SOUTH],
    [-23.85, -28.6, EAST],
    [-23.85, -25.2, EAST],
    [-23.85, -23.4, EAST],
    [-12.4, -20.65, NORTH],
    [-14.2, -20.65, NORTH],
  ]);
  p.prop("table-long", -18.7, -26.4, { yaw: 0.12 });
  p.prop("table-long", -14.6, -27.4, { yaw: 1.42 });
  p.prop("lectern", -21, -24, { yaw: 0.8 });
  p.prop("lectern", -13, -29.6, { yaw: -0.6 });
  p.prop("shroud-c", -11.5, -30.56, { yaw: WEST });
  p.prop("statue-monk", -11.6, -26.4, { yaw: WEST });
  p.prop("rubble-b", -21.3, -27.9, { yaw: 4, scale: 1.08 });
  p.prop("beam-b", -21.1, -28.1, {
    yaw: 0.6,
    y: 0.6,
    tilt: [0.3, 0.1],
    solid: false,
  });
  hang(p, "hanged-b", -17.2, -23.4, 4.15, 0.35);
  flames(p, "candles-b", -19.1, -26.3, { y: 0.8, power: 3 });
  flames(p, "candles-a", -14.6, -28, { y: 0.8, power: 2.2 });
  flames(p, "candelabra", -22.9, -21.6, { power: 3.6, reach: 7 });
  bulb(p, -18, 4.1, -25.6, { delay: 0.7 });
  p.anchor(-22, -22.4);
  p.anchor(-13, -24.6);
  p.pool(-19.6, -29, 1.3, 0.9);
}

function sacristy(p) {
  p.room("sacristy", 10.8, -31.2, 24.4, -14.3, {
    label: "Salle du rite",
    floor: "slate",
    floorCoat: 0xa89f92,
    wall: "masonry",
    ceiling: "boards",
    ceilingCoat: 0x5e5348,
    decay: 0.9,
    height: 4.6,
    gaps: [{ x: 20.6, z: -27, w: 2.2, d: 3 }],
  });
  p.wall(10.8, -31.2, 24.4, -31.2, { thick: 0.6 });
  p.wall(24.4, -31.2, 24.4, -14.3, {
    thick: 0.6,
    openings: [
      { at: 5.2, width: 1.1, height: 2, sill: 1.6 },
      { at: 11.4, width: 1.1, height: 2, sill: 1.6 },
    ],
  });
  p.door("sacristy", 17.5, -14.3, 2.4, {
    name: "La salle du rite",
    within: "L’autel de Transfiguration attend le courant.",
    cost: 1250,
    fallen: true,
    leaves: [["planks", 17.5, -13.95, 0, 0]],
  });
  p.machine("upgrade", 17.5, -30.1, SOUTH, { size: CABINET });
  p.prop("table-long", 14.2, -26.6, { yaw: 1.5 });
  p.prop("table-long", 20.8, -20.6, { yaw: 0.1 });
  p.prop("shroud-a", 14.2, -26.6, { yaw: 0, y: 0.8, solid: false });
  p.prop("shroud-b", 20.8, -20.6, { yaw: 1.6, y: 0.8, solid: false });
  p.copies("shroud-a", [
    [12.1, -17.2, 0.1],
    [22.9, -26.4, -0.1],
  ]);
  p.copies("shroud-b", [
    [13, -17.1, -0.1],
    [21.9, -28.6, 1.4],
  ]);
  p.prop("shroud-c", 23.8, -17, { yaw: WEST });
  p.prop("cart", 13.1, -20.8, { yaw: 0.5 });
  p.prop("bookcase", 23.85, -23.1, { yaw: WEST });
  p.prop("statue-virgin", 11.8, -30.3, { yaw: 0.7 });
  p.prop("bones-pile", 23.4, -30.2, { solid: false });
  hang(p, "cage", 20.9, -25.4, 4.5, 0.6);
  hang(p, "hanged-a", 15.3, -20.4, 4.55, 0.6);
  hang(p, "hanged-b", 19.4, -17.6, 4.55, 0.75);
  hang(p, "hanged-a", 21.6, -23.4, 4.55, 0.5);
  flames(p, "candelabra", 15.4, -29.6, { power: 3.6, reach: 7 });
  flames(p, "candelabra", 19.7, -29.6, { power: 3.6, reach: 7 });
  flames(p, "candles-b", 12.2, -24.9, {});
  flames(p, "candles-c", 16.9, -24.6, { power: 2.8 });
  flames(p, "candles-a", 23.4, -20.8, {});
  bulb(p, 14.6, 4.5, -23.2, { delay: 1.4 });
  bulb(p, 20.8, 4.5, -19, { delay: 1.2 });
  p.anchor(22.6, -29);
  p.anchor(12.2, -22.8);
  p.anchor(22.6, -16.4);
  p.stain(17.4, -25, 2.4, 2);
  p.pool(16.6, -19, 1.4, 1);
  p.mark("text-ils-sont-dessous", 24.08, 1.9, -20, { face: WEST });
}

function cloister(p) {
  const [w, e, n, s] = [14.6, 26.6, -9.5, 5.5];
  const gallery = {
    floor: "slate",
    wall: "masonry",
    ceiling: "boards",
    ceilingCoat: 0x6a5e52,
    decay: 0.8,
    height: 3.72,
    label: "Cloître",
  };
  p.room("cloister-court", w, n, e, s, {
    label: "Préau",
    terrain: "earth",
    height: 9,
  });
  p.room("cloister-south", 10.8, s, 30.6, 10, {
    ...gallery,
    gaps: [{ x: 24, z: 8, w: 2.4, d: 1.7 }],
  });
  p.room("cloister-north", 10.8, -14.3, 30.6, n, {
    ...gallery,
    gaps: [{ x: 21.4, z: -11.7, w: 3, d: 1.9 }],
  });
  p.room("cloister-west", 10.8, n, w, s, {
    ...gallery,
    gaps: [{ x: 13, z: -5.6, w: 1.8, d: 2.4 }],
  });
  p.room("cloister-east", e, n, 30.6, s, {
    ...gallery,
    gaps: [{ x: 28.3, z: 1.6, w: 2, d: 2.6 }],
  });
  p.wall(10.8, 10, 30.6, 10, {
    thick: 0.7,
    finish: "masonry",
    height: 4.6,
    crest: 1,
  });
  p.wall(30.6, -14.3, 30.6, 10, {
    thick: 0.7,
    finish: "masonry",
    height: 4.6,
    crest: 1.4,
  });
  p.wall(10.8, -14.3, 30.6, -14.3, {
    thick: 0.6,
    finish: "masonry",
    height: 5,
    openings: [{ at: 6.7, width: 2.4, height: 2.5 }],
  });
  const row = (list, place) =>
    list.forEach((name, i) => {
      const [x, z, yaw] = place(i);
      const open = name === "cloister-open";
      p.prop(name, x, z, { yaw, solid: open ? false : [3, 0.45, 0.88] });
      if (!open) return;
      const turned = Math.abs(Math.sin(yaw)) > 0.5;
      for (const d of [-1.4, 1.4])
        p.solid(
          x + (turned ? 0 : d),
          z + (turned ? d : 0),
          turned ? 0.4 : 0.22,
          turned ? 0.22 : 0.4,
          1.9,
        );
    });
  const [bay, open, broken] = [
    "cloister-bay",
    "cloister-open",
    "cloister-broken",
  ];
  row([bay, open, bay, broken], (i) => [w + 1.5 + i * 3, s, SOUTH]);
  row([broken, bay, open, bay], (i) => [w + 1.5 + i * 3, n, NORTH]);
  row([bay, open, bay, bay, broken], (i) => [w, s - 1.5 - i * 3, WEST]);
  row([bay, broken, bay, open, bay], (i) => [e, s - 1.5 - i * 3, EAST]);
  for (const x of [w, e])
    for (const z of [n, s])
      p.prop("cloister-corner", x, z, { solid: [0.6, 0.6, 3.7] });

  // The garden became a pit when the churchyard was full.
  p.path(w, 1, 19, -1, 1.6);
  p.path(19, -1, e, -5, 1.6);
  p.prop("tree-b", 21.2, -1.6, { yaw: 0.8, solid: [0.8, 0.8, 5] });
  p.prop("roots", 21, -1.4, { yaw: 1.7, solid: false });
  hang(p, "hanged-a", 19.6, -2.4, 4.4, 0.5);
  hang(p, "hanged-b", 22.7, -0.4, 4.7, 0.7);
  for (let i = 0; i < 9; i++)
    p.prop(
      p.pick(["shroud-a", "shroud-b"]),
      16.2 + i * 0.72,
      3.9 + p.range(-0.2, 0.2),
      {
        yaw: p.range(-0.14, 0.14) + (i % 2 ? Math.PI : 0),
        solid: false,
      },
    );
  p.solid(19.1, 3.9, 6.5, 1.8, 0.4);
  p.prop("cart", 24.7, 2.6, { yaw: 2.6 });
  p.prop("dirt-mound", 24.5, -7.4, { yaw: 0.4 });
  p.prop("shovel", 23.4, -6.4, { solid: false });
  for (const [x, z, yaw] of [
    [17, -6.8, 0.1],
    [19.6, -7.1, -0.12],
    [22.3, -7, 0.05],
  ]) {
    grave(p, x, z, yaw);
  }
  p.anchor(25, 0.4);
  p.prop("tomb-chest", 29.4, 8.3, { yaw: 0 });
  p.prop("statue-monk", 11.6, 9, { yaw: 2.4 });
  p.prop("statue-monk", 29.7, -13.2, { yaw: -0.8 });
  p.prop("shroud-c", 11.5, -8.4, { yaw: EAST });
  p.prop("shroud-c", 24.8, 9.25, { yaw: NORTH });
  p.prop("rubble-b", 27.7, 1.4, { yaw: 5.3, scale: 0.94 });
  p.prop("beam-a", 28.4, 0.4, {
    yaw: 1.2,
    y: 0.5,
    tilt: [0.25, 0],
    solid: false,
  });
  p.prop("planks", 21.4, -13.95, { yaw: 0, solid: false });
  p.machine("rate", 29.6, -5.5, WEST, { size: CABINET });
  scatter(p, "grass-a", 26, [w + 0.6, n + 0.6, e - 0.6, s - 0.6]);
  scatter(p, "grass-b", 18, [w + 0.6, n + 0.6, e - 0.6, s - 0.6]);
  flames(p, "candles-b", 12, 7.6, {});
  flames(p, "candles-a", 29.5, 4.2, {});
  flames(p, "candles-c", 25.9, -12.9, {});
  flames(p, "candelabra", 15.5, -13.3, { power: 3.6, reach: 7 });
  flames(p, "candles-a", 18.4, 4.95, { power: 2.6 });
  for (const [x, z] of [
    [12.7, 1.5],
    [18, 7.8],
    [28.6, 7],
    [28.6, -8],
    [17.5, -12],
  ])
    bulb(p, x, 3.7, z, { power: 9, reach: 11, delay: 0.6 });
  p.anchor(28.4, -11.8);
  p.anchor(27.6, 8.4);
  p.pool(20.4, -4.4, 2.2, 1.3);
  p.pool(24.6, -1.6, 1.2, 1.7);
  p.pool(12.6, -5.8, 0.9, 1.5);
  p.pool(28.2, 2, 1.2, 1.4);
  p.pool(21.6, -11.6, 1.7, 0.9);
}

/** Tufts and litter, off the paths and off whatever stands there. */
function scatter(p, name, count, [x1, z1, x2, z2]) {
  for (let i = 0, tries = 0; i < count && tries < count * 8; tries++) {
    const x = p.range(x1, x2),
      z = p.range(z1, z2);
    const trodden = p.paths.some((path) => {
      const dx = path.x2 - path.x1,
        dz = path.z2 - path.z1,
        t = Math.max(
          0,
          Math.min(
            1,
            ((x - path.x1) * dx + (z - path.z1) * dz) / (dx * dx + dz * dz),
          ),
        );
      return (
        Math.hypot(x - path.x1 - dx * t, z - path.z1 - dz * t) <
        path.width * 0.42
      );
    });
    if (
      trodden ||
      p.solids.some(
        (s) =>
          Math.abs(x - s.x) < s.w / 2 + 0.05 &&
          Math.abs(z - s.z) < s.d / 2 + 0.05,
      )
    )
      continue;
    p.prop(name, x, z, {
      yaw: p.range(0, 6.28),
      scale: p.range(0.75, 1.35),
      solid: false,
    });
    i++;
  }
}

function churchyard(p) {
  p.room("churchyard", -22, 14, 22, 38.6, {
    label: "Cimetière",
    terrain: "earth",
    height: 9,
  });
  p.path(0, 39, 0, 14, 3.3);
  p.path(-17, 27, 17, 27, 2.1);
  // Enclosure. Nobody was meant to leave either.
  for (const x of [-22, 22])
    for (const z of [16.5, 21.5, 26.5, 31.5, 36.5])
      p.prop("wall-high", x, z, {
        yaw: x < 0 ? EAST : WEST,
        solid: [5, 0.6, 3.4],
      });
  for (const s of [-1, 1]) {
    for (const x of [19.5, 14.5, 9.5, 4.5])
      p.prop("wall-high", s * x, 38.6, { yaw: NORTH, solid: [5, 0.6, 3.4] });
    for (const x of [19.5, 14.4])
      p.prop("wall-high", s * x, 14.3, { yaw: SOUTH, solid: [5.1, 0.6, 3.4] });
    p.prop("fence-post", s * 1.75, 38.6, { solid: [0.6, 0.6, 2.2] });
  }
  p.prop("gate-iron", -1.5, 38.6, { yaw: 0.04, solid: false });
  p.prop("gate-iron", 1.5, 38.6, { yaw: Math.PI - 0.05, solid: false });
  p.solid(0, 38.6, 3.2, 0.3, 3.4);
  p.prop("cross-stone", -2.95, 25, { yaw: 0.16 });
  p.prop("mausoleum", -16.4, 18, { yaw: 0.35 });
  p.prop("mausoleum", 17.2, 33.4, { yaw: -2.2 });
  p.prop("tree-a", -12.6, 30.3, { yaw: 0.5, solid: [0.9, 0.9, 5] });
  p.prop("roots", -12.4, 30.2, { yaw: 0.9, solid: false });
  p.prop("tree-b", 14.9, 21.2, { yaw: 2.6, solid: [0.9, 0.9, 5] });
  p.prop("tree-c", -19.4, 23.4, { yaw: 1.1, solid: [0.8, 0.8, 5] });
  p.prop("tree-c", 7.4, 35.2, { yaw: 4.1, solid: [0.8, 0.8, 5] });
  p.prop("stump", 11.6, 29.3, { yaw: 0.6 });
  hang(p, "hanged-a", -10.8, 29.2, 4.6, 0.5, { swing: 0.05 });
  hang(p, "hanged-b", -14.1, 28.7, 4.9, 0.9, { swing: 0.04 });
  hang(p, "cage", 13.2, 22.6, 5, 1.2, { swing: 0.05 });
  for (const [x, z, yaw, box] of [
    [-6.6, 24.1, 0.06, "coffin-b"],
    [8.4, 24.3, -0.08, "coffin-a"],
    [5.6, 31.3, 0.1, "coffin-b"],
    [-16.6, 34.1, -0.14, null],
    [11.8, 17.6, 0.05, null],
  ]) {
    grave(p, x, z, yaw);
    const side = x < 0 ? -1 : 1;
    p.prop("dirt-mound", x + side * 1.55, z + 0.2, { yaw: yaw + 1.5 });
    if (box) p.prop(box, x - side * 0.2, z - 2.1, { yaw: yaw + 1.2 });
  }
  p.prop("shovel", 6.9, 30.4, { yaw: 0.8, solid: false });
  // Buried with a cord in the hand, in case the doctor had been wrong.
  p.copies("grave-bell", [
    [-3.3, 31.1, 0.12],
    [-9.3, 25.9, -0.1],
    [12.2, 25.4, 0.06],
  ]);
  limePit(p);
  p.prop("cart", -5.4, 20.1, { yaw: 2.2 });
  p.prop("hatch", -13, 15.5, { yaw: 0.02 });
  p.copies("shroud-a", [
    [-3.4, 18.1, 0.2],
    [-4.3, 17.9, -0.05],
    [3.6, 17.4, 0.1],
  ]);
  p.copies("shroud-b", [
    [-2.5, 17.6, 0.06],
    [4.5, 17.7, -0.12],
  ]);
  p.prop("shroud-c", -2.75, 15.35, { yaw: 0.2 });
  p.copies("fence", [
    [8.3, 19.1, 0],
    [10.8, 19.1, 0],
    [-8.4, 34, 0.04],
    [-10.9, 34.1, 0],
  ]);
  p.prop("fence-bent", 13.3, 19.2, { yaw: 0.1 });
  graves(p);
  p.machine("box", -18.3, 27, EAST, { size: [2.9, 1.4, 1.3] });
  p.machine("ammo", 18.6, 27, WEST, { size: CABINET });
  p.machine("extract", 4.4, 36.6, NORTH, { size: [0.9, 0.7, 1.1] });
  scatter(p, "grass-a", 130, [-21.4, 15.4, 21.4, 38]);
  scatter(p, "grass-b", 90, [-21.4, 15.4, 21.4, 38]);
  p.lamp(6.2, 0.45, 32.2, {
    fixture: "lantern-old",
    fy: 0,
    color: 0xffa050,
    power: 3.2,
    reach: 7,
    circuit: "flame",
    mood: "flame",
    halo: 0.014,
  });
  p.lamp(-7.6, 0.45, 23, {
    fixture: "lantern-old",
    fy: 0,
    color: 0xffa050,
    power: 2.8,
    reach: 6.5,
    circuit: "flame",
    mood: "flame",
    halo: 0.014,
  });
  for (const [x, z] of [
    [-3.1, 16.3],
    [3.2, 16.2],
  ]) {
    // Nobody climbs over a fire, not even them.
    const body = p.prop("brazier", x, z, { solid: [0.62, 0.62, 1.4] });
    p.lamp(x, 1.25, z, {
      body,
      color: EMBER,
      power: 7.5,
      reach: 10,
      circuit: "flame",
      mood: "flame",
      halo: 0.009,
    });
  }
  flames(p, "candles-b", -2.1, 26.3, { power: 2 });
  flames(p, "candles-a", -15.3, 20.4, { power: 2 });
  flames(p, "candles-c", 9.3, 21.7, { power: 2 });
  p.anchor(-15, 21.6);
  p.anchor(15.4, 31.6);
  p.anchor(-19.4, 37);
  p.pool(1.7, 30.2, 1.5, 1.1);
  p.pool(-4.8, 28.4, 1.9, 1.2);
  p.pool(-1.1, 21.4, 1.1, 1.6);
  p.pool(9.8, 27.2, 1.7, 0.9);
  p.pool(-13.2, 25.4, 1.3, 1.7);
  p.pool(16.4, 24.4, 1.2, 1.5);
  p.mark("smear-b", 0.7, 0, 18.2, { turn: 0.15 });
  p.mark("text-memento-mori", 7.1, 2.2, 14.62, { face: SOUTH });
  outside(p);
}

/** What stops a body: the stone, without the earth and grass at its foot. */
const HEADSTONES = {
  "tomb-a": [0.86, 0.36, 1.3],
  "tomb-b": [0.86, 0.56, 1.5],
  "tomb-c": [1, 0.8, 0.76],
  "tomb-d": [0.8, 0.44, 1.06],
  "tomb-e": [1.06, 0.5, 1.07],
  "tomb-f": [0.86, 0.5, 0.77],
  "cross-iron": [0.62, 0.4, 1.6],
};

/** Uneven rows of headstones, none upright, with the odd gap. */
function graves(p) {
  const kinds = Object.keys(HEADSTONES).filter((name) => /^tomb/.test(name));
  for (const z of [18.7, 21.6, 24.6, 29.6, 32.7, 35.6])
    for (const side of [-1, 1])
      for (let i = 0; i < 7; i++) {
        const x = side * (3.7 + i * 2.35 + p.range(-0.3, 0.3)),
          zz = z + p.range(-0.35, 0.35);
        const taken = p.solids.some(
          (s) =>
            Math.abs(x - s.x) < s.w / 2 + 0.75 &&
            Math.abs(zz - s.z) < s.d / 2 + 0.7,
        );
        const machine =
          Math.hypot(Math.abs(x) - 18.4, zz - 27) < 3 ||
          Math.hypot(x - 4.4, zz - 36.6) < 2.2;
        if (p.random() < 0.2 || taken || machine || Math.abs(x) > 20.7)
          continue;
        const kind = p.random() < 0.16 ? "cross-iron" : p.pick(kinds);
        p.prop(kind, x, zz, {
          solid: HEADSTONES[kind],
          yaw: p.range(-0.22, 0.22),
          tilt: [p.range(-0.09, 0.09), p.range(-0.07, 0.07)],
          tone: p.range(0.8, 1.1),
        });
      }
}

/** A hole left open: the ground stops there, and something waits below. */
function grave(p, x, z, yaw) {
  p.prop("grave-open", x, z, { yaw, solid: false });
  p.pit(x, z, yaw, GRAVE);
}

/** The last ones went in together, under lime, with a stick for a name. */
function limePit(p) {
  for (const [x, z, yaw] of [
    [16.1, 22.6, 0.04],
    [17.7, 22.8, -0.05],
  ]) {
    grave(p, x, z, yaw);
  }
  p.prop("lime-sacks", 19.2, 22, { yaw: -0.1 });
  p.prop("shroud-b", 19.1, 24.1, { yaw: 0.35 });
  p.prop("shroud-c", 18.3, 24.7, { yaw: 1.5 });
  p.prop("shovel", 18.7, 21.5, { yaw: 2.4, solid: false });
  for (const [name, x, z, yaw] of [
    ["cross-wood-a", 16.1, 21.2, 0.1],
    ["cross-wood-b", 17.8, 21.3, -0.24],
    ["cross-wood-b", -19.2, 30.4, 1.4],
    ["cross-wood-a", -19.3, 31.6, 1.72],
    ["cross-wood-b", -19.1, 32.8, 1.5],
    ["cross-wood-a", 9.7, 37.3, 2.9],
    ["cross-wood-b", 11.2, 37.4, 3.3],
    ["cross-wood-a", 12.8, 37.2, 3.05],
  ])
    p.prop(name, x, z, { yaw, solid: false });
  for (const [x, z, yaw] of [
    [-18.1, 30.4, 1.5],
    [-18.2, 31.7, 1.7],
    [-18, 32.9, 1.55],
    [9.7, 36.2, 0.02],
    [11.3, 36.3, 0.12],
    [12.8, 36.1, -0.06],
  ])
    p.prop("dirt-mound", x, z, { yaw, scale: 0.8 });
}

/** Never reached: a wood that comes up to the walls and hides the horizon. */
function outside(p) {
  const kinds = ["tree-far-a", "tree-far-b", "tree-far-c"];
  const plant = (x, z) =>
    p.prop(p.pick(kinds), x + p.range(-1.1, 1.1), z + p.range(-1.1, 1.1), {
      solid: false,
      scale: p.range(1.15, 1.75),
      yaw: p.range(0, 6.28),
    });
  for (let z = 16; z < 50; z += 4.6) {
    plant(-26.5 - ((z / 4.6) % 2) * 2.4, z);
    plant(26.5 + ((z / 4.6) % 2) * 2.4, z);
  }
  for (let x = -22; x <= 22; x += 4.4) plant(x, 43.6 + ((x / 4.4) % 2) * 1.6);
}

/** What seeps out of the dead, on any paving: [mark, aside, along, scale]. */
const SEEP = {
  // Lying: the head is at the far end of the prop.
  "shroud-a": [
    ["pool-a", 0.12, -0.5, 0.74],
    ["pool-c", -0.16, 0.24, 0.9],
  ],
  "shroud-b": [
    ["pool-b", -0.1, -0.56, 0.86],
    ["pool-c", 0.2, -0.05, 0.8],
  ],
  // Sitting: it ran down between the legs.
  "shroud-c": [
    ["pool-b", 0.05, 0.34, 0.8],
    ["pool-c", -0.2, 0.05, 1.1],
  ],
  // Hanged: by the neck it only drips, by the feet everything came down.
  "hanged-a": [
    ["splat-b", 0, 0, 0.9],
    ["pool-c", 0.05, 0.03, 0.55],
  ],
  "hanged-b": [
    ["splat-d", 0.12, 0.05, 1],
    ["pool-a", 0, 0, 0.62],
  ],
};
function seep(p) {
  let i = 0;
  for (const { name, x, y, z, yaw, drop } of [...p.props]) {
    const lies = drop === undefined;
    if (!SEEP[name] || (lies && y > 0) || p.roomAt(x, z)?.terrain) continue;
    for (const [mark, aside, along, scale] of SEEP[name]) {
      const [px, pz] = spot(x, z, yaw, aside, along);
      // Old: it went brown, then black.
      p.mark(mark, px, 0, pz, {
        turn: yaw + (i * 2.4 - 1.2) * (lies ? 0.2 : 1),
        scale: scale * (0.9 + ((i * 7) % 5) * 0.06),
        tone: 0.8 + ((i * 3) % 4) * 0.08,
      });
      i += 1;
    }
  }
}

export function abbeyPlan() {
  const p = new Plan(KITS.abbey.props, 37);
  p.bounds = { x1: -32, z1: -33, x2: 32, z2: 40 };
  p.spawn = [0, 33];
  church(p);
  nave(p);
  choir(p);
  ossuary(p);
  scriptorium(p);
  sacristy(p);
  cloister(p);
  churchyard(p);
  p.machine("health", -9.1, 6.5, EAST, { size: CABINET });
  p.machine("speed", 9.1, -13.4, WEST, { size: CABINET });
  p.machine("focus", 9.1, -18.5, WEST, { size: CABINET });
  // The churchyard is a long way back from the far end of the abbey.
  p.machine("ammo", -19, -30.15, SOUTH, { size: CABINET });
  // Aid posts, each seen from afar: by the porch, behind the altar, at the far
  // end of the cloister.
  aidPost(p, -4.46, 16.14, SOUTH);
  aidPost(p, 2.5, -30.7, SOUTH);
  aidPost(p, 30.25, 2.4, WEST);
  p.dust = { wind: 0.16, sink: 0.09, size: 1.5 };
  seep(p);
  furnish(p);
  // What the dead let go of.
  p.parts.push(...Object.values(DROPS).map(({ prop }) => prop));
  return p;
}
