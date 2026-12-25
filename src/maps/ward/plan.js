import { KITS } from "../../content/decor/index.js";
import { EAST, NORTH, Plan, SOUTH, WEST } from "../../site/plan.js";
import { aidPost, furnish } from "../machines.js";

// Pavillon 13. A surgical and psychiatric wing built in 1935, refitted in 1970,
// sealed with its patients. One long spine runs from the reception, south, to
// the morgue, north. West of it wing A: dormitory, children's ward, isolation
// cells, laundry, baths. East of it wing B: theatre, radiology, boiler room,
// crematorium. Every room has two ways out, except where the plan wants fear.

const TUBE = 0xd3e4cf,
  OLD = 0xe9d9a4,
  COLD = 0xbfd6f2,
  RED = 0xff3016,
  AMBER = 0xff9b45;
const CEILING = 3.35;

const CREAM = 0xd6ccb0,
  GREEN = 0x5d7d6f,
  SMOKE = 0x8f958a,
  OCHRE = 0xb08a5c;
const SKIRT = { y: 0, h: 0.13, depth: 0.02, coat: 0x2f2d28 },
  RAIL = { y: 0.88, h: 0.11, depth: 0.05, coat: 0x54402c },
  BUMPER = { y: 0.34, h: 0.16, depth: 0.025, coat: 0x6d6a5e };

const CORRIDOR = {
  floor: "lino",
  floorCoat: 0xc4bfae,
  wall: "paint",
  coat: CREAM,
  band: GREEN,
  bandAt: 1.42,
  ceiling: "panels",
  decay: 0.75,
  trims: [SKIRT, RAIL],
};
const WARD = { ...CORRIDOR, trims: [SKIRT] };
const WET = {
  floor: "tilefloor",
  floorCoat: 0xa9aaa0,
  wall: "paint",
  coat: 0xc3cbbd,
  tileTo: 2.05,
  ceiling: "render",
  ceilingCoat: 0xdedace,
  decay: 0.85,
  trims: [],
};
const CELLAR = {
  floor: "screed",
  floorCoat: 0x8d887c,
  wall: "masonry",
  coat: 0xb4aca0,
  ceiling: "formwork",
  ceilingCoat: 0xcbc6ba,
  decay: 1,
};

/** Openings given by their place in the world, not along the wall. */
const across = (p, z, x1, x2, holes = [], look = {}) =>
  p.wall(x1, z, x2, z, {
    height: CEILING,
    ...look,
    openings: holes.map(([x, width, height = 2.24, sill = 0]) => ({
      at: x - x1,
      width,
      height,
      sill,
    })),
  });
const along = (p, x, z1, z2, holes = [], look = {}) =>
  p.wall(x, z1, x, z2, {
    height: CEILING,
    ...look,
    openings: holes.map(([z, width, height = 2.24, sill = 0]) => ({
      at: z - z1,
      width,
      height,
      sill,
    })),
  });

/** Sets the back of a prop on the surface of a wall. `face`: its front. */
function against(p, name, x, z, face, { turn = 0, gap = 0.012, ...rest } = {}) {
  const back = gap - (KITS.ward.props[name]?.min[2] ?? 0) * (rest.scale ?? 1);
  return p.prop(name, x + Math.sin(face) * back, z + Math.cos(face) * back, {
    yaw: face + turn,
    ...rest,
  });
}
/** Two swing leaves in their frame. `open`: angle of each, null if torn off. */
function swingDoor(p, x, z, { turned = false, open = [1.5, -1.4] } = {}) {
  p.prop("door-frame-double", x, z, { yaw: turned ? EAST : 0, solid: false });
  const hinges = turned
    ? [
        [x, z - 1, WEST],
        [x, z + 1, EAST],
      ]
    : [
        [x - 1, z, 0],
        [x + 1, z, Math.PI],
      ];
  hinges.forEach(([hx, hz, yaw], i) => {
    if (open[i] !== null) p.prop("door-swing", hx, hz, { yaw: yaw + open[i] });
  });
}
function singleDoor(
  p,
  x,
  z,
  { turned = false, open = 1.4, flip = false } = {},
) {
  p.prop("door-frame-single", x, z, { yaw: turned ? EAST : 0, solid: false });
  if (open === null) return;
  const s = flip ? 1 : -1;
  const yaw = (turned ? WEST : 0) + (flip ? Math.PI : 0);
  p.prop(
    "door-single",
    x + (turned ? 0 : s * 0.47),
    z + (turned ? s * 0.47 : 0),
    {
      yaw: yaw + open,
    },
  );
}

/** Ceiling fixture and its light. Dead ones stay up: they are props. */
function tube(p, x, z, options = {}) {
  const { hanging = false, turned = false, ...rest } = options;
  p.lamp(x, hanging ? 2.72 : 3.1, z, {
    fixture: hanging ? "lamp-tube-hanging" : "lamp-tube",
    fy: CEILING,
    yaw: turned ? EAST : p.pick([0, Math.PI]),
    color: TUBE,
    power: 9.5,
    reach: 9.5,
    decay: 1.75,
    halo: 0.007,
    circuit: "core",
    ...rest,
  });
}
const deadTubes = (p, spots) =>
  spots.forEach(([x, z, yaw = 0, name = "lamp-tube"]) =>
    p.prop(name, x, z, { y: CEILING, yaw, solid: false }),
  );
/** Battery lamp above a way out: the last ones to die. */
function emergency(p, x, z, face, options = {}) {
  p.lamp(x + Math.sin(face) * 0.2, 2.5, z + Math.cos(face) * 0.2, {
    fixture: "lamp-emergency",
    fx: x,
    fz: z,
    fy: 0,
    yaw: face,
    color: RED,
    power: 3.4,
    reach: 6.5,
    halo: 0.011,
    circuit: "battery",
    mood: "pulse",
    ...options,
  });
}
function cage(p, x, z, options = {}) {
  p.lamp(x, 2.93, z, {
    fixture: "lamp-cage",
    fy: CEILING,
    color: AMBER,
    power: 7,
    reach: 9,
    halo: 0.009,
    circuit: "core",
    ...options,
  });
}
const pipes = (p, x, z1, z2, torn = []) => {
  for (let i = 0, z = z1 + 1.5; z < z2; z += 3, i++)
    p.prop(torn.includes(i) ? "pipe-run-broken" : "pipe-run", x, z, {
      y: CEILING,
      solid: false,
    });
};

function shell(p) {
  const room = (...args) => p.room(...args);
  room("reception", -9, 22, 9, 32, {
    ...CORRIDOR,
    label: "Accueil",
    floor: "tilefloor",
    floorCoat: 0xb9b2a0,
    trims: [SKIRT],
    gaps: [
      { x: 4.2, z: 28.2, w: 2.4, d: 2.4 },
      { x: -2.4, z: 24, w: 1.2, d: 1.2 },
    ],
  });
  room("spine", -2.4, -12, 2.4, 22, {
    ...CORRIDOR,
    label: "Couloir central",
    trims: [SKIRT, RAIL, BUMPER],
    gaps: [
      { x: 0.9, z: 11.4, w: 1.2, d: 2.4 },
      { x: -1.2, z: 1.8, w: 1.2, d: 1.2 },
      { x: 0.3, z: -6.6, w: 2.4, d: 1.2 },
    ],
  });
  room("dormitory", -14, 8, -2.4, 22, {
    ...WARD,
    label: "Dortoir · Aile A",
    gaps: [{ x: -7.8, z: 17.4, w: 2.4, d: 1.2 }],
  });
  room("children", -22, 8, -14, 22, {
    ...WARD,
    label: "Pédiatrie · Aile A",
    coat: 0xcfc6a6,
    band: OCHRE,
    bandAt: 1.18,
    gaps: [{ x: -19.2, z: 12.6, w: 1.2, d: 2.4 }],
  });
  room("cross-a", -22, 4, -2.4, 8, {
    ...CORRIDOR,
    label: "Galerie A",
    gaps: [{ x: -13.2, z: 6, w: 2.4, d: 1.2 }],
  });
  room("cell-walk", -8.5, -8, -6, 4, {
    label: "Isolement · Aile A",
    floor: "screed",
    floorCoat: 0x9b968a,
    wall: "paint",
    coat: 0xa9aca0,
    band: SMOKE,
    bandAt: 1.6,
    ceiling: "formwork",
    ceilingCoat: 0xd6d1c4,
    decay: 0.95,
    trims: [SKIRT],
  });
  const CELL = {
    label: "Cellule",
    floor: "screed",
    floorCoat: 0x857f74,
    wall: "paint",
    coat: 0xb6b3a3,
    band: 0x8d8a7c,
    bandAt: 1.5,
    ceiling: "formwork",
    ceilingCoat: 0xc6c1b4,
    decay: 1,
  };
  room("cells-west", -12, -8, -8.5, 4, CELL);
  room("cells-east", -6, -8, -2.4, 4, CELL);
  room("laundry", -22, -8, -12, 4, {
    ...WET,
    label: "Buanderie · Aile A",
    tileTo: 1.6,
    floor: "screed",
    floorCoat: 0x9d998e,
    coat: 0xbdb9a7,
  });
  room("north-a", -22, -12, -2.4, -8, { ...CORRIDOR, label: "Galerie nord A" });
  room("baths", -22, -22, -8, -12, {
    ...WET,
    label: "Hydrothérapie · Aile A",
    coat: 0xaebdb0,
  });
  room("scrub", 2.4, 8, 10, 22, {
    ...WET,
    label: "Stérilisation · Aile B",
    floor: "lino",
    floorCoat: 0xb4b9ad,
  });
  room("theatre", 10, 8, 22, 22, {
    ...WET,
    label: "Bloc opératoire · Aile B",
    tileTo: 2.4,
    coat: 0xa8bcb0,
    gaps: [{ x: 19.8, z: 10.2, w: 2.4, d: 1.2 }],
  });
  room("cross-b", 2.4, 4, 22, 8, {
    ...CORRIDOR,
    label: "Galerie B",
    gaps: [{ x: 11.4, z: 5.4, w: 1.2, d: 2.4 }],
  });
  room("archives", 2.4, -8, 8, 4, { ...WARD, label: "Archives" });
  room("radiology", 8, -8, 22, 4, {
    ...WARD,
    label: "Radiologie · Aile B",
    coat: 0xc7c6b2,
    band: 0x60706e,
    bandAt: 1.5,
    gaps: [{ x: 11.4, z: -6.6, w: 2.4, d: 1.2 }],
  });
  room("north-b", 2.4, -12, 22, -8, { ...CORRIDOR, label: "Galerie nord B" });
  room("boiler", 8, -22, 22, -12, { ...CELLAR, label: "Chaufferie · Aile B" });
  room("antechamber", -8, -18, 8, -12, {
    ...WET,
    label: "Dépôt mortuaire",
    tileTo: 1.6,
    coat: 0xaeb0a2,
  });
  room("morgue", -8, -32, 8, -18, {
    ...WET,
    label: "Chambre froide",
    tileTo: 2.6,
    floorCoat: 0xa3a8a4,
    coat: 0x9ba7a2,
  });
  room("furnaces", 8, -32, 22, -22, { ...CELLAR, label: "Crématorium" });
  room("pharmacy", -17, 22, -9, 30, {
    ...WARD,
    label: "Pharmacie",
    floor: "tilefloor",
    floorCoat: 0xaaa595,
  });
  room("changing", 9, 22, 17, 30, {
    ...WARD,
    label: "Vestiaires",
    band: 0x6b6f58,
  });

  // From south to north, then from west to east.
  const thick = 0.24,
    bearing = { thick: 0.36 };
  across(p, 32, -9, 9, [[0, 2.1]], bearing);
  across(p, 30, -17, -9);
  across(p, 30, 9, 17);
  across(p, 22, -22, 22, [
    [-11.5, 1.05, 2.17],
    [0, 3.4, 2.6],
    [13.5, 1.05, 2.17],
  ]);
  across(p, 8, -22, -2.4, [
    [-17.5, 1.05, 2.17],
    [-9.5, 2.1],
  ]);
  across(p, 8, 2.4, 22, [
    [5.5, 1.05, 2.17],
    [16.5, 2.1],
  ]);
  across(p, 4, -22, -2.4, [
    [-16.5, 2.1],
    [-7.5, 1.6],
  ]);
  across(p, 4, 2.4, 22, [
    [5.5, 1.05, 2.17],
    [13.5, 2.1],
  ]);
  across(p, -8, -22, -2.4, [
    [-18.5, 2.1],
    [-7.5, 1.6],
  ]);
  across(p, -8, 2.4, 22, [
    [5.5, 1.05, 2.17],
    [17.5, 2.1],
  ]);
  across(p, -12, -22, 22, [
    [-15.5, 2.1],
    [0, 3.4, 2.6],
    [12.5, 1.7],
  ]);
  across(p, -18, -8, 8, [[0, 2.9, 2.5]], bearing);
  across(p, -22, -22, -8);
  across(p, -22, 8, 22, [[15.5, 1.7]]);
  across(p, -32, -8, 22, [], bearing);

  along(p, -22, -22, 22, [], bearing);
  along(p, 22, -32, 22, [], bearing);
  along(p, -17, 22, 30);
  along(p, 17, 22, 30);
  along(p, -9, 22, 32, [[24.5, 2.1]]);
  along(p, 9, 22, 32, [[26.5, 2.1]]);
  along(p, -14, 8, 22, [[17.5, 2.1]]);
  along(p, 10, 8, 22, [[14.5, 2.1]]);
  for (const side of [-1, 1])
    along(p, side * 2.4, -12, 22, [
      [14.5, 3, 2.45],
      [6, 3, 2.45],
      [-10, 3, 2.45],
      ...(side > 0 ? [[-2, 2.4, 1.2, 1.05]] : []),
    ]);
  along(p, -12, -8, 4);
  for (const x of [-8.5, -6])
    along(
      p,
      x,
      -8,
      4,
      [2.5, -0.5, -3.5, -6.5].map((z) => [z, 1.05, 2.17]),
    );
  for (const z of [1, -2, -5]) {
    across(p, z, -12, -8.5, [], { thick });
    across(p, z, -6, -2.4, [], { thick });
  }
  along(p, 8, -8, 4, [[-4.5, 1.05, 2.17]]);
  along(p, 8, -32, -12, [
    [-27.5, 1.7],
    [-15.5, 3, 2.45],
  ]);
  along(p, -8, -32, -12, [[-15.5, 3, 2.45]]);

  // Isolation shutters, dropped once the first circuit is back.
  for (const [id, x, z] of [
    ["dormitory", -2.4, 14.5],
    ["scrub", 2.4, 14.5],
    ["baths", -8, -15.5],
    ["boiler", 8, -15.5],
  ]) {
    p.gates.push({
      id,
      x,
      z,
      yaw: EAST,
      solid: p.solid(x, z, 0.2, 3, 2.5, { active: false, gate: id }),
    });
    for (const [side, yaw] of [
      [-1.45, WEST],
      [1.45, EAST],
    ])
      p.prop("shutter-rail", x, z + side, { yaw, solid: false });
    // Its housing carries a lamp: the first thing that says it is falling.
    p.lamp(x - Math.sign(x) * 0.34, 2.5, z, {
      fixture: "shutter-box",
      fx: x,
      fy: 2.42,
      fz: z,
      yaw: x < 0 ? EAST : WEST,
      color: RED,
      power: 2.4,
      reach: 5,
      halo: 0.02,
      circuit: "gate:" + id,
    });
  }
  /** The cold room, shut until both circuits run. */
  p.bulkhead = {
    x: 0,
    z: -18,
    solid: p.solid(0, -18, 2.9, 0.3, 2.5, { gate: "bulkhead" }),
  };
  /** Boards that give way when the badge is taken. */
  p.barricade = {
    x: 8,
    z: -27.5,
    solid: p.solid(8, -27.5, 0.3, 1.7, 2.3, { gate: "barricade" }),
  };
}

function reception(p) {
  // Way out: shut leaves, a red lamp, a glimmer of night behind the portholes.
  p.prop("door-frame-double", 0, 32, { solid: false });
  p.prop("door-swing", -1, 32, { yaw: 0, solid: false });
  p.prop("door-swing", 1, 32, { yaw: Math.PI, solid: false });
  p.solid(0, 32, 2.1, 0.3, 2.3, { gate: "exit" });
  against(p, "sign-exit", 0, 31.82, NORTH, {
    y: 2.42,
    solid: false,
    id: "sign",
  });
  p.machine("exit", 1.75, 31.82, NORTH, { id: "exit" });
  emergency(p, -1.9, 31.82, NORTH);
  p.prop("desk-reception", -4.9, 26.8, { yaw: EAST });
  p.prop("chair-office", -6.5, 27.4, { yaw: -2.1 });
  p.prop("crt", -5, 25.9, { y: 1.1, yaw: WEST + 0.3, solid: false });
  p.prop("papers-a", -5.9, 26.2, { yaw: 0.6, solid: false });
  for (const [name, z] of [
    ["filing-b", 28.4],
    ["filing", 28.95],
    ["filing-b", 29.5],
  ])
    against(p, name, -8.88, z, EAST, { turn: p.range(-0.05, 0.05) });
  against(p, "shelf", -8.88, 26.8, EAST);
  against(p, "phone-wall", -8.88, 25.6, EAST, { solid: false });
  against(p, "clock", -4.9, 22.12, SOUTH, { y: 2.5, solid: false });
  p.prop("chair-row", 7.9, 30.1, { yaw: WEST });
  p.prop("chair-row-b", 7.9, 24.3, { yaw: WEST + 0.08 });
  p.prop("chair-row", 5.1, 31.2, { yaw: NORTH });
  p.prop("chair-row-b", 4.4, 25.4, { yaw: 0.9 });
  p.prop("debris-ceiling", 4.2, 28.4, { yaw: 0.7 });
  p.prop("rubble-a", 6.2, 27.6, { yaw: 2.2, solid: false });
  p.prop("wheelchair", 1.7, 24.4, { yaw: 2.7 });
  p.prop("gurney-a", -2.2, 23.3, { yaw: 0.5 });
  p.prop("bodybag-a", 5.9, 23.2, { yaw: 1.45 });
  p.prop("bodybag-b", 6, 22.9, { yaw: 1.62, y: 0.2, solid: false });
  p.prop("papers-b", 1.1, 28.6, { yaw: 1.9, solid: false });
  p.prop("glass-shards", -0.6, 31.1, { yaw: 0.4, solid: false });
  p.prop("extinguisher", 3.1, 22.3, { yaw: 0.8, solid: false });
  against(p, "radiator", 8.88, 28.2, WEST);
  against(p, "cctv", 8.88, 23.2, WEST, { y: 2.6, solid: false });
  p.prop("sandbags", 2.9, 30.6, { yaw: 2.4 });
  tube(p, 0, 27.6, { color: OLD, power: 11, mood: "dying", halo: 0.009 });
  tube(p, -5.6, 25, { power: 6, mood: "stutter" });
  deadTubes(p, [
    [5.4, 24.4],
    [0, 30.6],
    [4.8, 29.2, 0.4, "lamp-tube-hanging"],
  ]);
  p.mark("pool-a", 5.8, 0, 24.1, { turn: 0.5 });
  p.mark("smear-a", 3.4, 0, 23.1, { turn: 1.5 });
  p.mark("smear-b", 0.9, 0, 21.6, { turn: 0.25 });
  p.mark("bullet-a", 3.6, 1.5, 22.12, { face: SOUTH });
  p.mark("bullet-b", 4.6, 1.2, 22.12, { face: SOUTH });
  p.mark("splat-a", 4.4, 1.45, 22.12, { face: SOUTH });
  p.mark("text-n-ouvrez-pas", -3.4, 1.75, 31.82, { face: NORTH });
  p.mark("hand-b", 1.2, 1.2, 31.9, { face: NORTH, turn: -0.2 });
  p.mark("dirt-a", 8.88, 0.5, 26.9, { face: WEST });
  p.mark("leak-a", -8.88, 2.5, 30.6, { face: EAST });

  // Pharmacy, west.
  swingDoor(p, -9, 24.5, { turned: true, open: [1.6, null] });
  singleDoor(p, -11.5, 22, { open: -1.7 });
  against(p, "cabinet-glass", -16.88, 24, EAST);
  against(p, "cabinet-glass", -16.88, 28.3, EAST);
  against(p, "cabinet-glass", -13.6, 29.88, NORTH);
  against(p, "shelf", -11.4, 29.88, NORTH);
  against(p, "shelf-b", -14.8, 29.88, NORTH);
  p.machine("aid1", -16.88, 26.2, EAST, { id: "aid1" });
  p.prop("desk", -12.9, 25.7, { yaw: 0.12 });
  p.prop("trolley", -10.4, 28.6, { yaw: 0.7 });
  p.prop("glass-shards", -15.5, 27.8, { yaw: 1.2, solid: false });
  p.prop("glass-shards", -12.6, 28.8, { yaw: 2.6, solid: false });
  p.prop("papers-a", -11.7, 26.9, { yaw: 2.2, solid: false });
  p.prop("shroud-floor", -14.9, 23, { yaw: 1.5 });
  tube(p, -13, 26, { power: 7.5, mood: "stutter", color: TUBE });
  p.mark("pool-b", -14.6, 0, 23.4, { scale: 0.8 });
  p.mark("text-ne-dors-pas", -13, 1.7, 22.12, { face: SOUTH });

  // Changing rooms, east.
  swingDoor(p, 9, 26.5, { turned: true, open: [-1.5, 1.7] });
  singleDoor(p, 13.5, 22, { open: 1.6 });
  for (const x of [10, 10.9, 11.8, 14.9, 15.8])
    against(p, "lockers", x, 29.88, NORTH);
  for (const z of [23.4, 24.3, 28.6]) against(p, "lockers", 16.88, z, WEST);
  p.prop("locker-door", 11.1, 27.9, {
    y: 0.03,
    yaw: 0.7,
    tilt: [Math.PI / 2, 0],
    solid: false,
  });
  p.prop("bench", 12.2, 26.4, { yaw: EAST });
  p.prop("bench", 14.4, 25.9, { yaw: EAST + 0.2 });
  p.machine("ammo1", 16.88, 26.4, WEST, { id: "ammo1" });
  p.prop("laundry-cart", 10.2, 23.4, { yaw: 0.4 });
  p.prop("linen-pile-a", 12, 24.1, { yaw: 1.7, solid: false });
  p.prop("bin", 9.6, 28.4);
  tube(p, 13, 26, { power: 7.5, mood: "dying", color: OLD });
  p.mark("splat-b", 13.2, 1.5, 29.86, { face: NORTH, scale: 0.8 });
  p.mark("drip-a", 13.2, 1.1, 29.85, { face: NORTH });
}

/** Red beacons that only wake with the alarm, all the way to the exit. */
function beacons(p) {
  for (const [x, z, face] of [
    [2.28, -8.3, WEST],
    [-2.28, 0.4, EAST],
    [2.28, 9.6, WEST],
    [-2.28, 17.6, EAST],
    [-3.2, 31.82, NORTH],
    [7.88, -20.4, WEST],
  ])
    p.lamp(x + Math.sin(face) * 0.24, 2.72, z + Math.cos(face) * 0.24, {
      fixture: "alarm-light",
      fx: x,
      fy: 2.62,
      fz: z,
      yaw: face,
      color: RED,
      power: 12,
      reach: 11,
      halo: 0.014,
      circuit: "alarm",
    });
}

function spine(p) {
  // Thirty-four metres, seen from the first second.
  pipes(p, -1.75, -12, 21, [4, 8]);
  for (const [z, options] of [
    [19.4, { mood: "steady", power: 10 }],
    [14.5, { mood: "dying", color: OLD }],
    [9.4, { hanging: true, mood: "stutter", power: 8 }],
    [4.2, { mood: "steady", power: 8 }],
    [-0.8, { mood: "stutter", color: OLD, power: 8 }],
    [-5.4, { mood: "dying", power: 9 }],
    [-10, { mood: "steady", power: 7, color: COLD }],
  ])
    tube(p, 0.35, z, options);
  emergency(p, 2.28, 10.4, WEST);
  emergency(p, -2.28, -6.4, EAST);
  for (const [z, front, back] of [
    [17.4, "← A   SOINS        BLOC   B →", "ACCUEIL · SORTIE"],
    [3.1, "← CELLULES     ARCHIVES →", "SORTIE   ↑"],
    [-7.4, "MORGUE   ↑", "SORTIE   ↑"],
  ]) {
    p.prop("overhead-sign", 0, z, { y: CEILING, solid: false });
    p.sign(front, 0, 2.59, z + 0.032, SOUTH, 2.5);
    p.sign(back, 0, 2.59, z - 0.032, NORTH, 2.5);
  }
  for (const [side, z, text] of [
    [-1, 17, "A   SOINS"],
    [1, 17, "B   BLOC OPÉRATOIRE"],
    [-1, 3.5, "ISOLEMENT"],
    [1, 3.5, "RADIOLOGIE"],
    [-1, -7.6, "HYDROTHÉRAPIE"],
    [1, -7.6, "CHAUFFERIE"],
  ])
    p.sign(text, side * 2.27, 2.12, z, side < 0 ? EAST : WEST, 1.15);
  p.prop("gurney-b", 1.55, 18.7, { yaw: 0.05, id: "sleeper", loose: true });
  p.solid(1.55, 18.7, 0.9, 2.05, 1);
  p.prop("iv-stand", 0.75, 19.4, { yaw: 1, solid: false });
  // A linen cupboard, shut from outside.
  p.prop("door-frame-single", -2.21, 19.5, { yaw: EAST, solid: false });
  p.prop("door-single", -2.21, 19.97, {
    yaw: EAST,
    solid: false,
    loose: true,
    id: "cupboard",
  });
  p.sign("LINGERIE", -2.05, 2.4, 19.5, EAST, 0.72);
  p.solid(-2.2, 19.5, 0.36, 1.1, 2.2);
  against(p, "bench", -2.28, 11.6, EAST);
  p.prop("wheelchair", -1.2, 9.7, { yaw: -0.9 });
  p.prop("debris-ceiling-b", 1.1, 11.4, { yaw: 1.2 });
  p.prop("gurney-a", -1.6, 1.9, { yaw: 0.12 });
  p.prop("bodybag-a", 1.75, 0.6, { yaw: -0.06 });
  p.prop("bodybag-b", 1.7, -4.4, { yaw: 0.1 });
  p.prop("shroud-floor", -1.6, -3.4, { yaw: 0.2 });
  p.prop("mop-bucket", -1.7, 8, { yaw: 1.1, solid: false });
  p.prop("chair-office-b", 1.6, 2.7, { yaw: 2.3 });
  p.prop("gurney-a", 1.3, -8.1, { yaw: 1.2 });
  p.prop("papers-b", 0.4, 6.6, { yaw: 0.8, solid: false });
  p.prop("papers-a", -0.7, 15.6, { yaw: 2.4, solid: false });
  p.prop("rubble-b", -1.7, -7.1, { yaw: 0.5, solid: false });
  p.prop("rubble-c", 1.5, 5.1, { yaw: 1.5, solid: false });
  p.prop("cables", 0.9, 11, {
    y: CEILING,
    solid: false,
    loose: true,
    swing: 0.05,
  });
  p.prop("cables", -1.1, 1.8, {
    y: CEILING,
    solid: false,
    loose: true,
    swing: 0.06,
  });
  p.prop("cables", 0.4, -6.6, {
    y: CEILING,
    solid: false,
    loose: true,
    swing: 0.05,
  });
  against(p, "speaker", 2.28, 12.4, WEST, { y: 2.6, solid: false });
  against(p, "phone-wall", 2.28, 8.6, WEST, { solid: false });
  against(p, "extinguisher", -2.28, 16.6, EAST, { y: 0.7, solid: false });
  against(p, "cctv", -2.28, 21.5, EAST, { y: 2.7, solid: false });
  p.pool(0.7, 11, 1.1, 1.9);
  p.pool(-0.9, 1.4, 0.9, 1.3);
  // Someone still thought that a bucket would do.
  p.prop("drip-bucket", -1.35, 1.7, { yaw: 0.5 });
  p.pool(0.3, -7, 1.5, 1.1);
  // Someone was dragged all the way to the cold room, bled where they lay and
  // held on to the floor. The trail never breaks: it leads there.
  const trail = (z) => -0.3 + 0.34 * Math.sin(z * 0.42);
  for (const [k, name] of [..."abcabcbacbabca"].entries()) {
    const z = 17.6 - 2.02 * k,
      turn = Math.atan2(trail(z - 1) - trail(z + 1), 2);
    p.mark(`smear-${name}`, trail(z), 0, z, { turn: -turn });
  }
  p.mark("pool-b", trail(18.7), 0, 18.75, { scale: 0.62, turn: 0.4 });
  p.mark("pool-c", -1.5, 0, -2.6, { scale: 0.8 });
  p.mark("steps-a", 0.9, 0, 3.4, { turn: 0.05 });
  p.mark("hand-a", -2.28, 1.24, 12.8, { face: EAST, turn: 0.2 });
  p.mark("hand-c", -2.28, 1.1, 12.3, { face: EAST, turn: 0.5 });
  p.mark("hand-d", 2.28, 1.3, 8.1, { face: WEST, turn: -0.3 });
  p.mark("splat-c", 2.28, 1.5, 1.3, { face: WEST });
  p.mark("drip-b", 2.28, 1.1, 1.2, { face: WEST });
  p.mark("text-ils-entendent", -2.28, 1.75, 0.6, { face: EAST });
  p.mark("scratch-a", 2.28, 1.1, -5.6, { face: WEST });
  p.mark("scratch-b", -2.28, 1.2, 18.2, { face: EAST });
  for (const [x, z, name] of [
    [-2.28, 20.6, "leak-b"],
    [2.28, 11, "leak-c"],
    [-2.28, 2.2, "leak-d"],
    [2.28, -6.7, "leak-a"],
    [2.28, 19.8, "mold-a"],
    [-2.28, -5.2, "mold-b"],
  ])
    p.mark(name, x, 2.45, z, { face: x < 0 ? EAST : WEST });
  p.mark("crack-a", -2.28, 1.6, 9.6, { face: EAST });
  p.mark("crack-c", 2.28, 1.9, 4.05, { face: WEST });
}

function wingA(p) {
  // Dormitory: twelve beds, a few still made, none empty for long.
  swingDoor(p, -9.5, 8, { open: [-1.6, null] });
  p.prop("door-broken", -8.6, 6.9, { yaw: 0.6, solid: false });
  p.prop("door-frame-double", -14, 17.5, { yaw: EAST, solid: false });
  const beds = [
    [-12.75, 9.7, EAST, "bed-a"],
    [-12.75, 12, EAST, "bed-c"],
    [-12.7, 14.3, EAST + 0.1, "bed-b"],
    [-12.75, 20.4, EAST, "bed-a"],
    [-3.7, 9.6, WEST, "bed-b"],
    [-3.7, 11.8, WEST - 0.06, "bed-a"],
    [-3.7, 17.6, WEST, "bed-c"],
    [-3.7, 20.2, WEST + 0.14, "bed-a"],
    [-8.1, 12.3, 0.1, "bed-b"],
    [-7.8, 15.5, 0.12, "bed-fallen"],
    [-7.6, 20.4, 0.05, "bed-a"],
  ];
  for (const [x, z, yaw, name] of beds)
    p.prop(name, x, z, {
      yaw,
      // Its mattress slid off: only the frame stops a body.
      solid: name === "bed-fallen" ? [2.07, 1, 1, 0, -0.38] : undefined,
    });
  for (const [x, z, face] of [
    [-13.88, 10.85, EAST],
    [-13.88, 13.1, EAST],
    [-13.88, 19.2, EAST],
    [-2.52, 10.7, WEST],
    [-2.52, 19, WEST],
  ])
    against(p, "bedside", x, z, face, { turn: p.range(-0.25, 0.25) });
  p.copies("iv-stand", [
    [-13.3, 11.2, 0.4, { solid: false }],
    [-3.1, 12.8, 2, { solid: false }],
    [-7.2, 13.4, 1.2, { solid: false }],
  ]);
  p.prop("curtain-a", -10.3, 13, { yaw: EAST + 0.2 });
  p.prop("curtain-b", -5.62, 18.7, { yaw: EAST - 0.1 });
  p.prop("curtain-a", -10.2, 20.4, { yaw: EAST });
  p.prop("curtain-b", -6.2, 10, { yaw: EAST + 0.3 });
  p.prop("shroud-floor", -5.6, 14.9, { yaw: 1.2 });
  p.prop("bodybag-a", -10.6, 16.4, { yaw: 1.7 });
  p.prop("linen-pile-b", -11.6, 21.2, { yaw: 0.3, solid: false });
  p.prop("debris-ceiling", -7.8, 17.5, { yaw: 1.9, solid: false });
  p.prop("rubble-c", -6.8, 17.1, { yaw: 0.9, solid: false });
  p.prop("trolley", -5.4, 12.9, { yaw: 1.1 });
  p.prop("cables", -7.4, 17.4, {
    y: CEILING,
    solid: false,
    loose: true,
    swing: 0.06,
  });
  against(p, "radiator", -13.88, 15.6, EAST);
  against(p, "planks", -13, 21.88, NORTH, { y: 0.4, solid: false });
  against(p, "radiator", -6, 21.88, NORTH);
  tube(p, -11, 11, { circuit: "a", power: 7, mood: "stutter" });
  tube(p, -5, 14.5, { circuit: "a", mood: "dying", color: OLD });
  tube(p, -11, 18.6, {
    circuit: "a",
    hanging: true,
    power: 7.5,
    mood: "stutter",
  });
  deadTubes(p, [
    [-5, 19.6],
    [-5, 10],
  ]);
  emergency(p, -2.52, 12.4, WEST);
  p.pool(-7.8, 17.2, 1.7, 1.1);
  p.prop("drip-bucket", -7.3, 17.55, { yaw: 2.4 });
  p.mark("pool-a", -5.4, 0, 15.3, { turn: 1.1 });
  p.mark("smear-c", -7.6, 0, 9.5, { turn: 0.4 });
  p.mark("pool-b", -12, 0, 12.8, { scale: 0.7 });
  p.mark("splat-d", -13.88, 1.4, 12.1, { face: EAST });
  p.mark("drip-c", -13.88, 1, 12, { face: EAST });
  p.mark("hand-a", -14.12, 1.2, 18.9, { face: WEST, turn: 0.3 });
  p.mark("hand-b", -13.88, 1.35, 18.8, { face: EAST, turn: -0.4 });
  p.mark("text-elle-est-encore-la", -7.6, 1.85, 8.12, {
    face: SOUTH,
    scale: 0.9,
  });
  p.mark("mold-c", -13.88, 2.6, 21, { face: EAST });
  p.mark("leak-b", -2.52, 2.5, 21, { face: WEST });
  p.mark("crack-b", -10.4, 2, 21.88, { face: NORTH });

  // Children's ward. Breaker A is on the far wall, behind the horse.
  p.copies("bed-child", [
    [-21.2, 13.2, EAST],
    [-21.2, 15.4, EAST],
    [-21.2, 17.6, EAST + 0.2],
    [-21.2, 19.9, EAST],
    [-17.9, 20.9, 0.1],
    [-15.2, 12.4, WEST],
    [-15.2, 14.6, WEST - 0.1],
  ]);
  p.prop("toy-horse", -18.6, 15.9, { yaw: 2.1, id: "horse", loose: true });
  p.solid(-18.6, 15.9, 0.7, 0.8, 0.9);
  p.prop("table-child", -18.3, 11.4, { yaw: 0.3 });
  p.prop("chair-child", -19.2, 11.6, { yaw: 1.4, solid: false });
  p.prop("chair-child", -17.6, 12.2, { yaw: -2.4, solid: false });
  p.prop("doll", -19.2, 11.6, { y: 0.32, yaw: 1.4, solid: false });
  p.prop("doll", -15, 21.4, { yaw: -2.6, solid: false });
  p.prop("blocks", -17.4, 17.6, { yaw: 0.6, solid: false });
  p.prop("blocks", -19.8, 9.8, { yaw: 2.2, solid: false });
  p.prop("shroud-floor", -16.2, 9.6, { yaw: 1.4, scale: 0.62 });
  p.prop("chair-office-b", -20.6, 21.2, { yaw: 2.6 });
  against(p, "radiator", -21.82, 11.7, EAST);
  against(p, "shelf-b", -19.8, 21.88, NORTH);
  p.machine("A", -21.82, 9.6, EAST, { id: "A" });
  p.sign("DISJONCTEUR A", -21.81, 2.35, 9.6, EAST, 0.95);
  singleDoor(p, -17.5, 8, { open: -1.9 });
  tube(p, -18, 18.4, { circuit: "a", mood: "stutter", color: OLD, power: 7 });
  tube(p, -18, 11.6, { circuit: "a", mood: "dying", power: 6 });
  emergency(p, -21.82, 11, EAST, { power: 2.6 });
  p.mark("text-13", -14.12, 1.4, 11, { face: WEST });
  p.mark("text-pardon", -18.4, 1.1, 21.88, { face: NORTH, scale: 0.8 });
  p.mark("hand-c", -21.82, 0.7, 14.3, { face: EAST, scale: 0.6 });
  p.mark("hand-d", -21.82, 0.8, 16.5, { face: EAST, scale: 0.6, turn: 0.3 });
  p.mark("smear-b", -17.3, 0, 13.8, { turn: 0.7, scale: 0.8 });
  p.mark("pool-c", -16.2, 0, 9.9, { scale: 0.6 });
  p.mark("mold-a", -21.82, 2.7, 20.6, { face: EAST });
  p.mark("leak-c", -16.2, 2.6, 21.88, { face: NORTH });
  p.pool(-19.2, 12.8, 0.8, 1.3);

  // Gallery A.
  pipesAcross(p, 7.3, -21, -3, [3]);
  p.prop("bed-pile", -20.9, 6, { yaw: EAST + 0.06 });
  p.prop("gurney-a", -13.6, 7.1, { yaw: EAST });
  p.prop("debris-ceiling-b", -13.2, 5.8, { yaw: 0.2, solid: false });
  p.prop("chair-row-b", -5, 7.55, { yaw: NORTH });
  p.prop("bodybag-b", -11, 4.75, { yaw: 1.5 });
  p.prop("laundry-cart", -14.4, 4.9, { yaw: 1.8 });
  p.prop("wheelchair-fallen", -4.1, 4.9, { yaw: 1.4 });
  p.prop("papers-a", -8.4, 6.1, { yaw: 1.3, solid: false });
  tube(p, -5.5, 6, { circuit: "a", turned: true, mood: "dying", power: 7 });
  tube(p, -13, 6, {
    circuit: "a",
    turned: true,
    mood: "stutter",
    hanging: true,
  });
  tube(p, -19, 6, { circuit: "a", turned: true, power: 6, color: OLD });
  p.sign("ISOLEMENT", -7.5, 2.52, 4.125, SOUTH, 1.3);
  p.sign("BUANDERIE", -16.5, 2.52, 4.125, SOUTH, 1.3);
  p.sign("← PÉDIATRIE", -12.4, 2.05, 7.875, NORTH, 1.2);
  p.mark("smear-a", -10.4, 0, 6.2, { turn: 1.5 });
  p.mark("splat-a", -11, 1.4, 4.12, { face: SOUTH });
  p.mark("leak-a", -18.6, 2.5, 7.88, { face: NORTH });
  p.mark("crack-d", -4, 1.8, 4.12, { face: SOUTH });
  p.pool(-13, 5.6, 1.5, 1);

  cells(p);

  // Laundry.
  for (const [name, z] of [
    ["washer-b", 2.4],
    ["washer", 1.1],
    ["washer-b", -0.2],
    ["washer-b", -3.6],
    ["washer", -4.9],
  ])
    against(p, name, -21.82, z, EAST, { solid: [0.9, 0.75, 1.35, 0, -0.05] });
  p.machine("ammo2", -21.82, -1.9, EAST, { id: "ammo2" });
  // The last wash was never taken down. One sheet has kept a shape.
  p.prop("sheet-line-a", -16.3, 0.1, { yaw: 0.04 });
  p.prop("sheet-line-b", -16.9, -3.7, { yaw: -0.05 });
  p.prop("laundry-cart", -19.5, 2.9, { yaw: 0.3 });
  p.prop("laundry-cart-b", -13.1, -2.6, { yaw: 1.7 });
  p.prop("laundry-cart-b", -16.9, -5.8, { yaw: 1.2 });
  p.copies("linen-pile-a", [
    [-15.6, -1.4, 0.8, { solid: false }],
    [-13.2, 2.4, 2, { solid: false }],
  ]);
  p.copies("linen-pile-b", [
    [-14.6, -5.9, 2.6, { solid: false }],
    [-19.4, -2.7, 1.2, { solid: false }],
  ]);
  p.prop("shroud-floor", -13.4, 0.3, { yaw: 0.1 });
  against(p, "shelf", -12.12, 2.6, WEST);
  against(p, "shelf-b", -12.12, -4.6, WEST);
  against(p, "pipe-valve", -20.4, -7.88, SOUTH, { solid: [0.9, 0.5, 2.3] });
  against(p, "bin", -12.7, -7.3, SOUTH, { gap: 0 });
  pipes(p, -20.6, -8, 4, [1]);
  pipes(p, -14.4, -8, 4, [2]);
  swingDoor(p, -16.5, 4, { open: [1.7, -1.3] });
  swingDoor(p, -18.5, -8, { open: [null, 1.5] });
  cage(p, -17, 1.4, { circuit: "a", mood: "dying" });
  cage(p, -17, -4.6, { circuit: "a", mood: "stutter", power: 8 });
  p.pool(-17.4, -1.6, 2.6, 1.6);
  p.pool(-20, -5.6, 1.1, 1.5);
  p.mark("pool-a", -13.5, 0, -0.4, { scale: 0.9 });
  p.mark("hand-a", -12.12, 1.1, 0.4, { face: WEST, turn: 0.9 });
  p.mark("mold-b", -12.12, 2.5, -1.4, { face: WEST });
  p.mark("leak-d", -21.82, 2.6, -2.6, { face: EAST });

  // North gallery A.
  pipesAcross(p, -11.3, -21, -3, [1, 4]);
  p.prop("gurney-b", -6, -8.7, { yaw: EAST });
  p.prop("bodybag-a", -9.8, -11.4, { yaw: 1.5 });
  p.prop("bodybag-b", -11.9, -11.35, { yaw: 1.62 });
  p.prop("rubble-a", -20.6, -10.4, { yaw: 1.1 });
  p.prop("bed-b", -13.4, -8.8, { yaw: EAST + 0.15 });
  p.prop("curtain-b", -17.4, -11.2, { yaw: 0.3 });
  p.prop("chair-office", -4.3, -11.2, { yaw: 0.8 });
  tube(p, -5.6, -10, { circuit: "a", turned: true, mood: "stutter" });
  tube(p, -13.2, -10, {
    circuit: "a",
    turned: true,
    mood: "dying",
    color: OLD,
  });
  deadTubes(p, [[-19.4, -10, EAST, "lamp-tube-hanging"]]);
  p.sign("HYDROTHÉRAPIE", -15.5, 2.52, -11.875, SOUTH, 1.3);
  p.mark("smear-c", -8.4, 0, -10, { turn: 1.55 });
  p.mark("scratch-a", -10.4, 1.2, -11.88, { face: SOUTH });
  p.mark("drip-a", -11.6, 1.5, -8.12, { face: NORTH });
  p.pool(-17.2, -9.5, 1.8, 1);

  baths(p);
}
/** Ceiling pipes along a gallery: the module lies on Z, turned a quarter. */
function pipesAcross(p, z, x1, x2, torn = []) {
  for (let i = 0, x = x1 + 1.5; x < x2; x += 3, i++)
    p.prop(torn.includes(i) ? "pipe-run-broken" : "pipe-run", x, z, {
      y: CEILING,
      yaw: EAST,
      solid: false,
    });
}

function cells(p) {
  const leaf = (x, z, face, open) => {
    // Frames look into the walk; the leaf hinges on its left.
    p.prop("cell-frame", x, z, { yaw: face, solid: false });
    const side = face === EAST ? 1 : -1;
    p.prop("cell-door", x, z + side * 0.48, {
      yaw: face + open,
      // The leaf alone: its handles must not narrow the way in.
      solid: open ? [0.98, 0.1, 2.1, 0.47, 0] : false,
    });
    if (!open) p.solid(x, z, 0.24, 1.05, 2.17);
  };
  leaf(-8.5, -0.5, EAST, -1.9);
  leaf(-8.5, -6.5, EAST, -1.75);
  leaf(-6, -3.5, WEST, -2.1);
  // The others never opened. Whoever is inside still hears the corridor.
  for (const z of [2.5, -3.5]) leaf(-8.5, z, EAST, 0);
  for (const z of [2.5, -0.5, -6.5]) leaf(-6, z, WEST, 0);
  p.prop("cell-bunk", -11.4, -0.5, { yaw: 0 });
  p.prop("cell-bunk", -11.4, -6.5, { yaw: 0 });
  p.prop("cell-bunk", -2.98, -3.5, { yaw: 0 });
  p.prop("toilet", -9.2, 0.55, { yaw: NORTH });
  p.prop("shroud-floor", -10.2, -6.6, { yaw: 0.3 });
  p.prop("mattress-floor", -10.1, -1, { yaw: 0.2 });
  p.prop("chair-restraint", -4.5, -2.72, { yaw: -2.06 });
  cage(p, -7.25, 1.6, { circuit: "a", mood: "dying", power: 5.5 });
  cage(p, -7.25, -5, { circuit: "a", mood: "stutter", power: 6.5 });
  cage(p, -4.2, -3.5, {
    circuit: "battery",
    mood: "stutter",
    power: 5,
    color: OLD,
    reach: 6,
  });
  p.sign("SILENCE", -8.375, 2.45, 1, EAST, 0.85);
  p.mark("tally-a", -11.88, 1.5, -0.4, { face: EAST });
  p.mark("scratch-a", -9.6, 1.3, 0.88, { face: NORTH });
  p.mark("text-aidez-nous", -2.52, 1.6, -3.4, { face: WEST });
  p.mark("scratch-b", -4.2, 1.2, -2.12, { face: NORTH });
  p.mark("text-eteins-la-lumiere", -11.88, 1.7, -6.5, {
    face: EAST,
    scale: 0.8,
  });
  p.mark("pool-b", -10.1, 0, -6.2, { scale: 0.8 });
  p.mark("splat-b", -8.62, 1.4, -7.3, { face: WEST, scale: 0.7 });
  p.mark("hand-d", -8.38, 1.2, -5.7, { face: EAST, turn: 0.4 });
  p.mark("smear-b", -7.2, 0, -1.4, { turn: 0.05 });
  p.mark("mold-c", -6.12, 2.5, 0.8, { face: WEST });
  p.mark("leak-a", -8.38, 2.5, -1.9, { face: EAST });
}

function baths(p) {
  p.copies("bathtub-a", [
    [-20.6, -20.2, 0.04],
    [-18.4, -20.3, -0.03],
  ]);
  // The covers were laced shut around the neck.
  p.prop("hydro-cover", -13.9, -20.2, { yaw: 0.02 });
  p.copies("bathtub-b", [
    [-16.2, -20.2, 0.05],
    [-11.7, -20.3, -0.05],
  ]);
  p.prop("hydro-cover", -20.8, -14.8, { yaw: EAST });
  p.prop("curtain-a", -17.4, -18.4, { yaw: EAST + 0.1 });
  p.prop("curtain-b", -12.8, -18.6, { yaw: EAST - 0.2 });
  p.prop("wheelchair", -10.4, -17.4, { yaw: -2 });
  p.prop("trolley", -19.9, -17.3, { yaw: 0.6 });
  p.prop("tiles-fallen", -9.4, -19.6, { yaw: 0.8, solid: false });
  p.prop("tiles-fallen", -21, -17.6, { yaw: 1.8, solid: false });
  p.prop("gurney-a", -9.2, -13.2, { yaw: EAST + 0.2 });
  against(p, "pipe-valve", -21.82, -18, EAST, { solid: [0.5, 0.9, 2.3] });
  against(p, "bench", -12.6, -12.12, NORTH);
  p.copies("linen-pile-b", [[-14.9, -13.5, 1, { solid: false }]]);
  pipes(p, -20.9, -22, -12, [0]);
  pipes(p, -9.2, -22, -12, [2]);
  // Plastic strips kept the steam in. Something went through them.
  p.prop("strip-curtain", -15.5, -12.24, { yaw: NORTH, solid: false });
  tube(p, -18.4, -17.4, {
    circuit: "a",
    mood: "stutter",
    color: COLD,
    power: 8,
  });
  tube(p, -12, -17, { circuit: "a", mood: "dying", color: COLD, power: 7 });
  emergency(p, -8.12, -13, WEST);
  p.pool(-16, -17.6, 4.4, 2.2);
  p.pool(-11.2, -18.8, 2, 1.4);
  p.mark("pool-c", -15.4, 0, -18.9);
  p.mark("smear-c", -11, 0, -15.6, { turn: 1.4 });
  p.mark("hand-c", -8.12, 1.2, -18, { face: WEST, turn: -0.6 });
  p.mark("text-ils-sont-dessous", -15.2, 1.85, -21.88, { face: SOUTH });
  p.mark("leak-b", -19.4, 2.5, -21.88, { face: SOUTH });
  p.mark("leak-c", -12.6, 2.5, -21.88, { face: SOUTH });
  p.mark("mold-a", -21.82, 2.5, -20.4, { face: EAST });
}

function wingB(p) {
  // Sterilisation.
  against(p, "scrub-sink", 9.88, 18, WEST);
  against(p, "scrub-sink", 9.88, 20.2, WEST);
  against(p, "cabinet-glass", 6.6, 21.88, NORTH);
  against(p, "cabinet-glass", 4.4, 21.88, NORTH);
  against(p, "cylinders", 9.88, 10.6, WEST);
  against(p, "shelf-b", 2.52, 18.4, EAST);
  against(p, "jars-shelf", 2.52, 10.4, EAST, {
    solid: [1.05, 0.5, 1.88, 0, 0.25],
  });
  p.prop("gurney-b", 6.1, 18.4, { yaw: 0.35 });
  p.prop("trolley", 4.4, 16.9, { yaw: 1.4 });
  p.prop("trolley", 8.4, 12.4, { yaw: 0.5 });
  p.prop("curtain-b", 6.6, 11.6, { yaw: 0.2 });
  p.prop("shroud-floor", 4, 12.6, { yaw: 0.5 });
  p.prop("glass-shards", 6.3, 20.8, { yaw: 0.7, solid: false });
  p.prop("linen-pile-a", 8.9, 8.9, { yaw: 1.3, solid: false });
  p.prop("bin", 9.4, 16.3);
  singleDoor(p, 5.5, 8, { open: 1.8 });
  swingDoor(p, 10, 14.5, { turned: true, open: [1.2, -1.75] });
  tube(p, 6, 18.4, { circuit: "b", mood: "dying" });
  tube(p, 6, 11.6, { circuit: "b", mood: "stutter", color: COLD, power: 7.5 });
  emergency(p, 2.52, 12.4, EAST);
  p.sign("BLOC OPÉRATOIRE", 9.875, 2.52, 14.5, WEST, 1.6);
  p.mark("smear-a", 7.6, 0, 14.6, { turn: 1.6 });
  p.mark("hand-a", 9.88, 1.25, 12.9, { face: WEST, turn: 0.3 });
  p.mark("splat-c", 9.88, 1.7, 16.5, { face: WEST });
  p.mark("pool-b", 4.3, 0, 12.9, { scale: 0.8 });
  p.mark("leak-d", 2.52, 2.6, 20.4, { face: EAST });
  p.pool(8.3, 19.2, 1.2, 1.6);

  // Operating theatre. Its lamp runs on batteries, over someone.
  p.prop("op-table", 16, 15.4, { yaw: 0.06 });
  p.lamp(16, 1.92, 15.2, {
    fixture: "op-lamp",
    fy: CEILING,
    color: 0xe8f0ff,
    power: 11,
    reach: 8.5,
    decay: 1.9,
    circuit: "battery",
    mood: "dying",
    halo: 0.0012,
    id: "op-lamp",
  });
  p.prop("anaesthesia", 14.2, 14.1, { yaw: 1.1 });
  p.prop("trolley", 17.4, 14.5, { yaw: 0.3 });
  p.prop("trolley", 17.1, 16.8, { yaw: 2.2 });
  p.prop("iv-stand", 14.9, 16.3, { yaw: 0.6, solid: false });
  p.prop("iv-stand", 17, 13.8, { yaw: 2.1, solid: false });
  p.prop("bodybag-a", 19.9, 20.6, { yaw: 1.55 });
  p.prop("bodybag-b", 20, 19.8, { yaw: 1.6 });
  p.prop("bodybag-a", 20.1, 20.2, { yaw: 1.5, y: 0.24, solid: false });
  p.prop("gurney-a", 12.2, 19.4, { yaw: -0.4 });
  p.prop("gurney-b", 20.6, 13.6, { yaw: 0.1 });
  p.prop("debris-ceiling", 19.8, 10.2, { yaw: 0.4 });
  p.prop("cables", 19.8, 10.2, {
    y: CEILING,
    solid: false,
    loose: true,
    swing: 0.05,
  });
  against(p, "cabinet-glass", 21.82, 17.4, WEST);
  against(p, "lightbox", 16, 8.12, SOUTH, { y: 1.35, solid: false });
  against(p, "cylinders", 10.12, 11, EAST);
  against(p, "scrub-sink", 18.8, 21.88, NORTH);
  against(p, "clock", 14.6, 21.88, NORTH, { y: 2.5, solid: false });
  swingDoor(p, 16.5, 8, { open: [-1.5, 1.2] });
  tube(p, 12.6, 11, { circuit: "b", mood: "stutter", power: 7 });
  tube(p, 19.4, 18.4, { circuit: "b", mood: "stutter", color: COLD, power: 7 });
  p.mark("pool-a", 16.1, 0, 16.2, { scale: 1.3 });
  p.mark("pool-c", 15.2, 0, 14.4, { turn: 1.9 });
  p.mark("splat-a", 16.9, 0, 17.6, { turn: 0.4 });
  p.mark("smear-b", 13.6, 0, 15.3, { turn: 1.45 });
  p.mark("smear-c", 18.4, 0, 18.4, { turn: -0.8 });
  p.mark("splat-d", 21.82, 1.5, 15.4, { face: WEST });
  p.mark("drip-b", 21.82, 1.1, 15.3, { face: WEST });
  p.mark("hand-d", 15.2, 1.25, 8.12, { face: SOUTH, turn: 0.5 });
  p.mark("text-memento-mori", 14.4, 1.9, 21.88, { face: NORTH });
  p.pool(19.6, 10.8, 1.6, 1.2);

  // Gallery B.
  pipesAcross(p, 7.3, 3, 21, [2]);
  p.prop("chair-row", 9.4, 7.55, { yaw: NORTH });
  p.prop("chair-row-b", 12.6, 7.5, { yaw: NORTH - 0.06 });
  p.prop("gurney-a", 19.2, 4.8, { yaw: EAST - 0.15 });
  p.prop("wheelchair", 7.4, 4.8, { yaw: 0.9 });
  p.prop("debris-ceiling-b", 11.4, 5.4, { yaw: 1.7, solid: false });
  p.prop("rubble-b", 21, 6.6, { yaw: 0.4 });
  p.prop("lead-screen", 15.6, 4.7, { yaw: 0.3 });
  p.prop("papers-b", 8.2, 6, { yaw: 0.2, solid: false });
  p.prop("shroud-floor", 18, 7.3, { yaw: 1.5 });
  tube(p, 5.6, 6, { circuit: "b", turned: true, mood: "stutter" });
  tube(p, 13.2, 6, { circuit: "b", turned: true, mood: "dying", color: OLD });
  tube(p, 19.4, 6, {
    circuit: "b",
    turned: true,
    mood: "stutter",
    hanging: true,
  });
  p.sign("ARCHIVES", 5.5, 2.45, 4.125, SOUTH, 1);
  p.sign("RADIOLOGIE", 13.5, 2.52, 4.125, SOUTH, 1.3);
  p.sign("← BLOC OPÉRATOIRE", 12.6, 2.05, 7.875, NORTH, 1.5);
  p.mark("smear-a", 9.8, 0, 5.9, { turn: 1.62 });
  p.mark("hand-b", 12.2, 1.25, 4.12, { face: SOUTH, turn: -0.3 });
  p.mark("leak-b", 17.9, 2.5, 7.88, { face: NORTH });
  p.mark("mold-b", 8.2, 2.5, 4.12, { face: SOUTH });
  p.pool(11.6, 5.2, 1.3, 1.1);
  p.prop("drip-bucket", 11.9, 4.9, { yaw: 4.1 });

  // Archives, with their window on the corridor.
  for (const [name, z] of [
    ["shelf-b", 2.7],
    ["shelf-c", -5.4],
    ["shelf", -6.5],
  ])
    against(p, name, 7.88, z, WEST, { solid: [1.05, 0.52, 2] });
  against(p, "jars-shelf", 7.88, 0.6, WEST, {
    solid: [1.05, 0.5, 1.88, 0, 0.25],
  });
  for (const [name, z] of [
    ["filing", 1.2],
    ["filing-b", 1.75],
    ["filing-b", -4.6],
  ])
    against(p, name, 2.52, z, EAST);
  p.prop("desk", 4.1, -2, { yaw: EAST });
  p.prop("chair-office", 5.2, -1.6, { yaw: 1.9 });
  p.prop("crt", 4, -2.3, { y: 0.77, yaw: EAST + 0.3, solid: false });
  p.prop("shelf", 5.4, -6.2, { yaw: 0.05 });
  p.prop("papers-a", 5.6, 0.3, { yaw: 0.4, solid: false });
  p.prop("papers-b", 5.1, -4, { yaw: 1.6, solid: false });
  p.prop("files-spilled", 3.4, 0.4, { yaw: 1.3, solid: false });
  p.prop("files-spilled", 6.9, -3.5, { yaw: -1.9, solid: false });
  p.prop("glass-shards", 1.7, -2.1, { yaw: 0.5, solid: false });
  singleDoor(p, 5.5, 4, { open: -1.6 });
  singleDoor(p, 5.5, -8, { open: 1.5 });
  singleDoor(p, 8, -4.5, { turned: true, open: null });
  tube(p, 5.2, -2, { circuit: "b", mood: "stutter", color: OLD, power: 7 });
  p.mark("splat-b", 7.88, 1.6, -1.6, { face: WEST });
  p.mark("text-ils-entendent", 7.88, 1.9, -2.6, { face: WEST, scale: 0.8 });

  // Radiology.
  p.prop("xray", 15.4, -1.6, { yaw: 0.05 });
  p.prop("lead-screen", 12.2, -3.4, { yaw: 1.2 });
  p.prop("gurney-b", 18.9, -3.3, { yaw: 0.6 });
  for (const [z, lit] of [
    [1.8, "stutter"],
    [0.7, "dying"],
  ])
    p.lamp(8.4, 1.6, z, {
      fixture: "lightbox",
      fx: 8.13,
      fy: 1.35,
      fz: z,
      yaw: EAST,
      color: COLD,
      power: 3.2,
      reach: 5.5,
      circuit: "battery",
      mood: lit,
      halo: 0.008,
    });
  p.machine("aid2", 21.82, -1.9, WEST, { id: "aid2" });
  against(p, "cabinet-glass", 21.82, 1.6, WEST);
  against(p, "filing", 21.82, -5.6, WEST);
  against(p, "filing-b", 21.82, -6.15, WEST);
  p.prop("desk", 10.4, -6.4, { yaw: 0.1 });
  p.prop("chair-office", 10.9, -5.4, { yaw: 2.9 });
  p.prop("debris-ceiling-b", 12, -6.4, { yaw: 2.2, solid: false });
  p.prop("bodybag-a", 18.6, 2.9, { yaw: 1.4 });
  p.prop("curtain-a", 17.6, 0.8, { yaw: 0.4 });
  p.prop("papers-b", 13.6, 0.9, { yaw: 1, solid: false });
  p.prop("cables", 11.4, -6.6, {
    y: CEILING,
    solid: false,
    loose: true,
    swing: 0.06,
  });
  swingDoor(p, 13.5, 4, { open: [1.5, null] });
  swingDoor(p, 17.5, -8, { open: [-1.6, 1.3] });
  tube(p, 15.4, -5, { circuit: "b", mood: "dying" });
  tube(p, 18.6, 1, { circuit: "b", mood: "stutter", power: 7 });
  p.mark("pool-b", 15.3, 0, -0.2);
  p.mark("smear-c", 16.4, 0, -5.6, { turn: 0.3 });
  p.mark("hand-c", 8.12, 1.25, -3.2, { face: EAST, turn: 0.2 });
  p.mark("crack-a", 21.82, 1.9, 0.2, { face: WEST });
  p.mark("mold-c", 10.2, 2.5, 3.88, { face: NORTH });
  p.pool(11.6, -6, 1.2, 0.9);

  // North gallery B.
  pipesAcross(p, -11.3, 3, 21, [0, 3]);
  p.prop("gurney-a", 9.4, -8.75, { yaw: EAST });
  p.prop("bodybag-b", 15, -11.35, { yaw: 1.55 });
  p.prop("rubble-a", 20.8, -9.8, { yaw: 2.4 });
  p.prop("mop-bucket", 7.1, -11.2, { yaw: 0.5, solid: false });
  p.prop("lockers", 9.4, -11.87, { yaw: SOUTH });
  p.prop("chair-office-b", 19, -11, { yaw: -0.6 });
  tube(p, 6, -10, { circuit: "b", turned: true, mood: "dying" });
  tube(p, 13.6, -10, {
    circuit: "b",
    turned: true,
    mood: "stutter",
    hanging: true,
  });
  deadTubes(p, [[19.6, -10, EAST]]);
  p.sign("CHAUFFERIE", 12.5, 2.52, -11.875, SOUTH, 1.3);
  p.mark("smear-b", 9.8, 0, -10.1, { turn: 1.5 });
  p.mark("scratch-b", 16.2, 1.2, -11.88, { face: SOUTH });
  p.mark("leak-c", 14, 2.5, -8.12, { face: NORTH });
  p.pool(17.8, -9.3, 1.5, 0.9);

  // Boiler room and breaker B.
  const fire = against(p, "boiler", 11.2, -21.88, SOUTH);
  against(p, "boiler", 18.8, -21.88, SOUTH);
  p.prop("boiler-tank", 20.8, -13.2, { yaw: WEST });
  p.prop("boiler-tank", 9, -12.95, { yaw: 0 });
  against(p, "generator-old", 21.82, -20.4, WEST);
  against(p, "pipe-valve", 21.82, -15.2, WEST, { solid: [0.5, 0.9, 2.3] });
  p.machine("B", 21.82, -17.6, WEST, { id: "B" });
  p.sign("DISJONCTEUR B", 21.81, 2.35, -17.6, WEST, 0.95);
  pipes(p, 14, -22, -12, [1]);
  pipes(p, 19.6, -22, -12, []);
  p.prop("rubble-c", 16.8, -19.8, { yaw: 1.1, solid: false });
  p.prop("rubble-b", 15.2, -13.4, { yaw: 2.7 });
  p.prop("laundry-cart-b", 17.6, -14.8, { yaw: 0.9 });
  p.prop("shroud-floor", 13.4, -17.4, { yaw: 2 });
  p.prop("bin", 10.2, -16.2);
  p.prop("door-frame-single", 12.5, -12, { solid: false, scale: 1 });
  p.lamp(11.2, 1, -19.6, {
    body: fire,
    color: 0xff5a1e,
    power: 5.5,
    reach: 7,
    circuit: "flame",
    mood: "flame",
    halo: 0.008,
  });
  cage(p, 15.4, -15, { circuit: "b", mood: "dying", power: 8 });
  cage(p, 19.2, -18.4, { circuit: "b", mood: "stutter", power: 7 });
  emergency(p, 21.82, -16, WEST, { power: 2.6 });
  p.pool(15.6, -16.8, 2, 1.4);
  p.pool(10.4, -14.6, 1.1, 1.3);
  p.mark("pool-c", 13.6, 0, -16.8);
  p.mark("soot-a", 11.2, 2.4, -21.88, { face: SOUTH, scale: 1.3 });
  p.mark("soot-b", 18.8, 2.4, -21.88, { face: SOUTH, scale: 1.3 });
  p.mark("hand-a", 14.4, 1.3, -21.88, { face: SOUTH, turn: 0.4 });
}

function deadRooms(p) {
  // Where the trolleys queued when the drawers were full.
  for (const [x, z, yaw, name] of [
    [-6.2, -16.9, EAST, "gurney-b"],
    [-3.6, -17, EAST - 0.1, "gurney-a"],
    [-5.2, -13, EAST + 0.05, "gurney-b"],
    [5.7, -16.9, EAST, "gurney-b"],
    [5.1, -13.1, EAST + 0.14, "gurney-a"],
  ])
    p.prop(name, x, z, { yaw });
  p.copies("bodybag-a", [
    [-6.9, -14, 0.1],
    [3.1, -16.7, 1.4],
    [6.8, -14, -0.1],
  ]);
  p.copies("bodybag-b", [[-2.6, -13.1, 1.5]]);
  for (const x of [-4, 4])
    p.wall(x - 0.25, -15, x + 0.25, -15, {
      thick: 0.5,
      height: CEILING,
      finish: "tiles",
      plain: true,
    });
  p.machine("ammo3", -3, -12.12, NORTH, { id: "ammo3" });
  tube(p, 0, -14.8, { color: COLD, power: 8, mood: "stutter" });
  emergency(p, -1.9, -17.82, SOUTH);
  emergency(p, 1.9, -17.82, SOUTH);
  p.sign("CHAMBRE FROIDE", 0, 2.8, -17.81, SOUTH, 2);
  p.mark("smear-a", 0.1, 0, -13.4, { turn: 0.02 });
  p.mark("smear-c", -0.1, 0, -16, { turn: -0.05 });
  p.mark("hand-b", -1.7, 1.2, -17.82, { face: SOUTH, turn: 0.4 });
  p.mark("hand-c", 1.75, 1.1, -17.82, { face: SOUTH, turn: -0.5 });
  p.mark("splat-d", 2.6, 1.4, -17.82, { face: SOUTH });
  p.pool(-0.6, -15.6, 1.5, 1.2);

  // The cold room. The badge hangs at the far end, past the tables.
  for (const x of [-5.4, -3.1, 2.6])
    against(p, x === -3.1 ? "morgue-wall" : "morgue-wall-b", x, -31.82, SOUTH);
  for (const z of [-28.6, -26.3, -21.4])
    against(p, z === -26.3 ? "morgue-wall" : "morgue-wall-b", -7.88, z, EAST);
  p.machine("key", 5.6, -31.82, SOUTH, { id: "key" });
  p.sign("PERSONNEL AUTORISÉ", 5.6, 2.35, -31.81, SOUTH, 1.2);
  p.prop("autopsy", -2.4, -23.6, { yaw: 0.05 });
  p.prop("autopsy", 2.5, -23.8, { yaw: -0.08 });
  p.prop("autopsy", 0.2, -28.2, { yaw: 0.12 });
  p.prop("shroud-floor", 2.5, -23.8, { y: 0.9, yaw: -0.08, solid: false });
  p.prop("trolley", 3.9, -22.9, { yaw: 1.7 });
  p.prop("trolley", -0.9, -24.6, { yaw: 0.3 });
  p.prop("gurney-a", 5.9, -21.1, { yaw: 0.3 });
  p.prop("bodybag-a", -5, -20.4, { yaw: 1.2 });
  p.prop("bodybag-b", 4.8, -29.9, { yaw: 1.7 });
  p.prop("shroud-floor", -4.6, -24.4, { yaw: 0.2 });
  p.prop("scale-column", 6.9, -24.6, { yaw: WEST });
  p.lamp(0.2, 1.92, -28.2, {
    fixture: "op-lamp",
    fy: CEILING,
    color: 0xdfeaff,
    power: 15,
    reach: 8.5,
    decay: 1.9,
    mood: "dying",
    halo: 0.0012,
  });
  tube(p, -2.4, -22.4, { color: COLD, power: 8.5, mood: "dying" });
  tube(p, 2.6, -21.6, { color: COLD, power: 7, mood: "stutter" });
  tube(p, -4.6, -28.6, {
    color: COLD,
    power: 7,
    mood: "stutter",
    hanging: true,
  });
  against(p, "planks", 7.86, -27.5, WEST, {
    solid: false,
    loose: true,
    id: "boards",
  });
  p.mark("pool-a", 2.4, 0, -22.7);
  p.mark("pool-b", -2.6, 0, -25);
  p.mark("smear-b", 0.3, 0, -20.2, { turn: 0.1 });
  p.mark("smear-a", -1.2, 0, -26.6, { turn: 0.7 });
  p.mark("splat-a", 7.88, 1.4, -23, { face: WEST });
  p.mark("hand-d", 6.7, 1.2, -31.82, { face: SOUTH, turn: 0.3 });
  p.mark("leak-d", -7.88, 2.7, -24.4, { face: EAST });
  p.pool(0.8, -25.6, 2.2, 1.4);
  p.pool(-5.6, -22.8, 1.2, 1.7);

  // The crematorium still burns.
  for (const x of [12.2, 17.4])
    p.lamp(x, 1.1, -29.5, {
      body: against(p, "furnace", x, -31.82, SOUTH),
      color: 0xff5416,
      power: x > 15 ? 5 : 11,
      reach: 9,
      circuit: "flame",
      mood: "flame",
      halo: 0.008,
    });
  p.prop("ash-tray", 12.3, -28.2, { yaw: 0.04 });
  p.prop("ash-tray", 18.4, -26.3, { yaw: 1.2 });
  p.prop("bodybag-a", 20.9, -29.4, { yaw: 0.1 });
  p.prop("bodybag-b", 20.8, -26.9, { yaw: -0.1 });
  p.prop("shroud-floor", 9.6, -24.2, { yaw: 0.3 });
  p.prop("rubble-a", 20.6, -23.4, { yaw: 0.9 });
  p.machine("aid3", 21.82, -25, WEST, { id: "aid3" });
  pipes(p, 14.8, -32, -22, [2]);
  cage(p, 15.4, -25, { mood: "stutter", power: 7 });
  p.stain(12.2, -29, 1.8, 1.4);
  p.stain(17.4, -29, 1.8, 1.4);
  p.mark("soot-a", 12.2, 2.7, -31.8, { face: SOUTH, scale: 1.5 });
  p.mark("soot-b", 17.4, 2.7, -31.8, { face: SOUTH, scale: 1.5 });
  p.mark("smear-c", 11.6, 0, -26, { turn: 0.5 });
  p.mark("hand-a", 8.12, 1.25, -26.2, { face: EAST, turn: 0.2 });
}

export function wardPlan() {
  const p = new Plan(KITS.ward.props, 1387);
  p.bounds = { x1: -22.5, z1: -32.5, x2: 22.5, z2: 32.5 };
  p.spawn = [0, 29.4];
  p.dust = { wind: 0.03, sink: 0.01, size: 1 };
  p.gates = [];
  shell(p);
  reception(p);
  spine(p);
  wingA(p);
  wingB(p);
  deadRooms(p);
  beacons(p);
  p.parts.push(
    "shutter",
    "cold-door",
    "breaker",
    "breaker-lever",
    "panel-exit",
    "key-cabinet",
    "badge",
    "aid-box",
    "ammo-box",
  );
  // Out of sight of the doorways: the director picks among them.
  for (const [x, z] of [
    [-5.5, 23.4],
    [6.6, 29.5],
    [-14.8, 28.3],
    [-12.4, 23.6],
    [15.6, 24.9],
    [11, 28],
    [-6.5, 13.9],
    [-12.4, 17.6],
    [-10.4, 10.4],
    [-16.4, 19.5],
    [-20.4, 11.6],
    [-18.6, 5.8],
    [-10.4, 6.3],
    [-4, -4.4],
    [-7.2, -5.4],
    [-16.4, -1.6],
    [-13.4, -4.2],
    [-20.5, -9.6],
    [-8.6, -9.4],
    [-19.4, -13.6],
    [-9.6, -19.5],
    [3.6, 14.5],
    [8.6, 9.6],
    [4, 20.4],
    [11.4, 13],
    [20.6, 16],
    [12, 21],
    [19.3, 6.3],
    [8, 6.4],
    [4.4, -6.6],
    [6.4, 1.8],
    [20.4, -0.2],
    [9.6, -1.6],
    [19.8, -6.8],
    [16.4, -9.4],
    [5, -9.4],
    [16.6, -20.4],
    [9.4, -17.6],
    [20.2, -15],
    [-7, -15.4],
    [7, -15.4],
    [-1, -4.4],
    [0.6, 9],
    [-6.6, -30.2],
    [6.8, -19.4],
    [-1, -30.6],
    [14.8, -30],
    [10.4, -27.4],
    [19.6, -24],
  ])
    p.anchor(x, z);
  // Aid posts: half way up the spine, and before the door of the cold room.
  aidPost(p, -2.28, -1.2, EAST);
  aidPost(p, 3.3, -17.82, SOUTH);
  furnish(p);
  return p;
}
