// What rounds do to a place. A blow is the meeting of two things: what was sent
// (ROUNDS) and what stood in its way (MATTERS). Neither knows the other.

/**
 * What each weapon sends. `cut`: which drawings of a hole it leaves
 * (src/content/holes.js), `size`: how much larger than life, or nobody would
 * see them from across a room. `force`: 1 for the
 * service pistol; it sets how much flies off, and how far. `pace`: metres a
 * second. `hard`: 0 for bare lead that smears on what it meets, up to 1 for a
 * steel core that throws sparks and rings away.
 */
export const ROUNDS = {
  vigil: { cut: "pistol", size: 1.6, force: 1, pace: 260, hard: 0.35 },
  spectre: { cut: "pistol", size: 1.35, force: 0.75, pace: 370, hard: 0.5 },
  marauder: { cut: "rifle", size: 1.35, force: 1.75, pace: 860, hard: 0.85 },
  requiem: { cut: "pellet", size: 1.75, force: 0.42, pace: 380, hard: 0.2 },
  longinus: { cut: "heavy", size: 1.2, force: 3.6, pace: 900, hard: 1 },
  /** A splinter of a grenade's shell. */
  fragment: { cut: "pellet", size: 1.8, force: 0.5, pace: 900, hard: 0.9 },
};
/** Out of the forge, a weapon hits harder and its rounds no longer smear. */
const FORGED = Object.fromEntries(
  Object.entries(ROUNDS).map(([id, round]) => [
    id,
    { ...round, size: round.size * 1.12, force: round.force * 1.35, hard: 1 },
  ]),
);
export const roundOf = (id, level = 0) => (level ? FORGED : ROUNDS)[id];

/**
 * How each matter answers. `holes`: its drawings, `graze`: those of a round
 * that slid along it. `dust`: linear colour of its powder where nothing better
 * is known (see RAW), `cloud`: how much of it hangs in the air, `grit`: how
 * many grains spray out. `chips`: how many pieces, their colour, their half
 * size, their cut. `sparks`: for a steel core. `rings`: odds that such a round
 * leaves again, whistling. `give`: how much force one place takes before all
 * of it comes down. `sound`: its own name by default.
 */
export const MATTERS = {
  plaster: {
    holes: "plaster",
    graze: "stone",
    dust: [0.56, 0.51, 0.43],
    cloud: 1.1,
    grit: 13,
    chips: [9, 0x8f8470, 0.0065, "plate"],
    give: 7,
  },
  /** Under the plaster. */
  brick: {
    holes: "stone",
    graze: "stone",
    dust: [0.3, 0.13, 0.08],
    cloud: 0.9,
    grit: 14,
    chips: [8, 0x7d4431, 0.007],
    sparks: 2,
    rings: 0.12,
    sound: "stone",
  },
  concrete: {
    holes: "stone",
    graze: "stone",
    dust: [0.42, 0.4, 0.36],
    cloud: 1,
    grit: 15,
    chips: [8, 0x7d786d, 0.0072],
    sparks: 5,
    rings: 0.3,
    give: 12,
    sound: "stone",
  },
  ceramic: {
    holes: "tile",
    graze: "stone",
    dust: [0.52, 0.49, 0.42],
    cloud: 0.7,
    grit: 11,
    chips: [11, 0x99957f, 0.0075, "plate"],
    sparks: 2,
    rings: 0.15,
    give: 5,
  },
  stone: {
    holes: "stone",
    graze: "stone",
    dust: [0.46, 0.43, 0.38],
    cloud: 0.9,
    grit: 15,
    chips: [8, 0x6f6a5b, 0.0075],
    sparks: 7,
    rings: 0.35,
    give: 14,
  },
  metal: {
    holes: "metal",
    graze: "metal",
    dust: [0.35, 0.34, 0.32],
    cloud: 0.22,
    grit: 2,
    chips: [2, 0x55524c, 0.0045, "plate"],
    sparks: 24,
    rings: 0.45,
  },
  wood: {
    holes: "wood",
    graze: "wood",
    dust: [0.5, 0.4, 0.28],
    cloud: 0.5,
    grit: 7,
    chips: [9, 0x8f6c46, 0.0085, "splinter"],
    smokes: true,
  },
  bark: {
    holes: "bark",
    graze: "wood",
    dust: [0.3, 0.23, 0.15],
    cloud: 0.5,
    grit: 9,
    chips: [11, 0x4a3b2c, 0.011, "plate"],
    smokes: true,
    sound: "wood",
  },
  bone: {
    holes: "bone",
    graze: "stone",
    dust: [0.6, 0.52, 0.36],
    cloud: 0.7,
    grit: 9,
    chips: [9, 0xa8976c, 0.008, "plate"],
  },
  cloth: {
    holes: "cloth",
    dust: [0.5, 0.47, 0.42],
    cloud: 0.35,
    grit: 0,
    lint: 5,
  },
  earth: {
    holes: "earth",
    dust: [0.17, 0.13, 0.09],
    cloud: 0.8,
    grit: 16,
    chips: [11, 0x2e241a, 0.011],
    // Loose, it leaves the way it was pushed up.
    lift: 1.5,
  },
  water: {
    dust: [0.5, 0.55, 0.58],
    cloud: 0.4,
    grit: 0,
    drops: 20,
    cut: false,
  },
  flesh: {
    holes: "flesh",
    upright: true,
    dust: [0.3, 0.02, 0.018],
    cloud: 0.3,
    grit: 6,
    chips: [3, 0x4a0d0c, 0.007],
  },
  glass: {
    holes: "glass",
    dust: [0.6, 0.65, 0.65],
    cloud: 0.3,
    grit: 12,
    chips: [10, 0xaab8b6, 0.009, "plate"],
  },
};
/** Which of the recorded blows answers for a matter. */
export const soundOf = (matter) => MATTERS[matter]?.sound ?? matter;

/**
 * Colour of a fresh break, by the name of a surface (src/site/surfaces.js).
 * Paler than the weathered surface, never by more than the lamp can bear.
 */
export const RAW = {
  paint: 0xada798,
  render: 0xa09a8d,
  plaster: 0xa69e8b,
  panels: 0xafaa9b,
  wax: 0xbcaa89,
  concrete: 0x8b857a,
  formwork: 0x9b978d,
  screed: 0xa09a8f,
  slate: 0x8e8b86,
  cobble: 0x80796e,
  stone: 0x9b9180,
  masonry: 0x857e71,
  ashlar: 0x797367,
  limestone: 0xa49b8a,
  tiles: 0x9b826e,
  tilefloor: 0x95806e,
  ceramic: 0xbcb6aa,
  boards: 0x9b8569,
  wood: 0x937a5b,
  oldwood: 0x9b8569,
  varnish: 0x8b6f51,
  bark: 0x9b8263,
  bone: 0xb1a07e,
  ossuary: 0x93866f,
  skulls: 0xa09079,
  mud: 0x3c342a,
  earth: 0x3c342a,
  linen: 0xa29b8b,
  ticking: 0x908979,
  lino: 0x615545,
  leather: 0x6c553f,
  burlap: 0x7e6c52,
  paper: 0xada48b,
  rubber: 0x30302f,
  plastic: 0x9b978e,
};
