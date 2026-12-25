// What the levels are made of. Every surface of both maps comes from this
// table: the texture set, how many metres one repeat covers, and how the thing
// ages. The two shaders (src/site/material.js, src/gpu/site.js) do the rest.

const RUST = 0x3d1c0c,
  BARE = 0x6f6f6a,
  PALE = 0x8d8268,
  /** The folds of a cloth wear thin, they never shine. */
  FOLD = 0x6b6250;

/**
 * Slots of the decor kits. paint: the tint only colours what the coat still
 * covers. metal: base metalness. rub: how much edges shine. dust: how much
 * settles on top. thin: seen from both sides. porous: the kit's stain mask is
 * damp there, and blood everywhere else. tone: whites nobody has washed for
 * years, or the torch burns them out.
 */
export const SURFACES = {
  painted: {
    set: "painted",
    metres: 0.6,
    paint: 1,
    edge: RUST,
    rub: 0.8,
    dust: 0.75,
  },
  steel: {
    set: "inox",
    metres: 1,
    metal: 1,
    edge: 0xb9b7ae,
    rub: 0.5,
    dust: 0.5,
  },
  iron: {
    set: "iron",
    metres: 0.5,
    metal: 0.85,
    edge: BARE,
    rub: 0.7,
    dust: 0.6,
  },
  rust: {
    set: "rust",
    metres: 0.6,
    metal: 0.25,
    edge: 0x5a2c12,
    rub: 0.5,
    dust: 0.5,
  },
  brass: {
    set: "brass",
    metres: 0.4,
    metal: 1,
    edge: 0xb48a45,
    rub: 0.7,
    dust: 0.5,
  },
  metal: {
    set: "metal",
    metres: 1.2,
    metal: 0.4,
    edge: BARE,
    rub: 0.6,
    dust: 0.6,
  },
  linen: {
    set: "linen",
    metres: 0.8,
    edge: FOLD,
    rub: 0.1,
    dust: 0.25,
    thin: true,
    tone: 0.68,
  },
  shroud: { set: "shroud", metres: 1, edge: 0x5a503c, dust: 0.2, thin: true },
  ticking: {
    set: "ticking",
    metres: 0.6,
    edge: FOLD,
    rub: 0.1,
    dust: 0.3,
    tone: 0.62,
  },
  leather: {
    set: "leather",
    metres: 0.5,
    edge: 0x57442f,
    rub: 0.15,
    dust: 0.7,
  },
  burlap: {
    set: "burlap",
    metres: 0.5,
    edge: FOLD,
    rub: 0.1,
    dust: 0.3,
    thin: true,
  },
  cloth: {
    set: "cloth",
    metres: 1.1,
    edge: FOLD,
    rub: 0.1,
    dust: 0.4,
    thin: true,
  },
  ceramic: {
    set: "ceramic",
    metres: 0.8,
    tone: 0.6,
    edge: 0x4d4437,
    rub: 0.35,
    dust: 0.6,
  },
  plaster: {
    porous: true,
    set: "plaster",
    metres: 2,
    edge: 0xa09a8a,
    rub: 0.3,
    dust: 0.8,
  },
  concrete: {
    porous: true,
    set: "concrete",
    metres: 2,
    edge: 0x8f897c,
    rub: 0.3,
    dust: 0.7,
  },
  stone: {
    porous: true,
    set: "stone",
    metres: 1.6,
    edge: 0x7f7a6c,
    rub: 0.3,
    dust: 0.8,
    moss: 1,
  },
  masonry: {
    porous: true,
    set: "masonry",
    metres: 2.4,
    edge: 0x7f7a6c,
    rub: 0.3,
    dust: 0.7,
    moss: 1,
  },
  ashlar: {
    porous: true,
    set: "ashlar",
    metres: 2.4,
    edge: 0x7f7a6c,
    rub: 0.3,
    dust: 0.7,
    moss: 1,
  },
  limestone: {
    porous: true,
    set: "limestone",
    metres: 1.6,
    edge: 0x8b8470,
    rub: 0.38,
    dust: 0.85,
    moss: 1,
  },
  bone: { set: "bone", metres: 0.3, edge: 0x9a8a63, rub: 0.4, dust: 0.6 },
  ossuary: { set: "ossuary", metres: 1, edge: 0x9a8a63, rub: 0, dust: 0.3 },
  // Four skulls on a sheet: each knows its place on it.
  skulls: { set: "skulls", metres: 1, edge: 0x9a8a63, rub: 0, dust: 0.3 },
  wax: { set: "wax", metres: 0.3, edge: 0xb7a57d, rub: 0.2, dust: 0.3 },
  bark: {
    porous: true,
    set: "bark",
    metres: 0.8,
    edge: 0x5d5445,
    rub: 0.2,
    dust: 0.1,
    moss: 1,
  },
  mud: { porous: true, set: "mud", metres: 2, edge: 0x2a2118, dust: 0 },
  flesh: { set: "flesh", metres: 0.4, edge: 0x3a0f0a, dust: 0 },
  skin: { set: "skin", metres: 0.4, edge: 0x4a1a14, rub: 0.15, dust: 0.1 },
  wood: {
    porous: true,
    set: "wood",
    metres: 1.2,
    edge: 0x8a7354,
    rub: 0.5,
    dust: 0.75,
  },
  oldwood: {
    porous: true,
    set: "oldwood",
    metres: 1,
    edge: 0x77706a,
    rub: 0.45,
    dust: 0.5,
    moss: 0.6,
  },
  varnish: { set: "varnish", metres: 1, edge: 0x6e4a2a, rub: 0.7, dust: 0.8 },
  rubber: { set: "rubber", metres: 0.5, edge: 0x2c2c2a, rub: 0.2, dust: 0.8 },
  plastic: {
    set: "plastic",
    metres: 0.5,
    edge: 0x77736a,
    rub: 0.25,
    dust: 0.75,
  },
  paper: {
    set: "paper",
    metres: 0.4,
    edge: PALE,
    dust: 0.3,
    thin: true,
    tone: 0.75,
  },
};

/**
 * Finishes of the built shell. coat: 1 when the room's colours only tint the
 * paint layer. leak: streaks running down. flood: how readily water stands.
 */
export const FINISHES = {
  paint: { set: "peel", metres: 2.4, coat: 1, leak: 1 },
  tiles: { set: "tiles", metres: 1.2, leak: 0.75 },
  lino: { set: "lino", metres: 2.4, flood: 1 },
  tilefloor: { set: "tiles", metres: 1.2, flood: 1 },
  // Cast between boards, and the same grey worn flat by the trolleys.
  formwork: { set: "formwork", metres: 2.4, leak: 0.8 },
  screed: { set: "render", metres: 3.1, flood: 1 },
  render: { set: "render", metres: 2.4, leak: 1 },
  panels: { set: "ceiling", metres: 1.2, leak: 0.5 },
  plaster: { set: "plaster", metres: 2.4, leak: 1 },
  slate: { set: "floor", metres: 2.3, flood: 1, moss: 0.6 },
  cobble: { set: "cobble", metres: 2, flood: 1, moss: 1 },
  mud: { set: "mud", metres: 2, flood: 1.3 },
  // Churchyard: earth with an old paving under it (see Shell.terrain).
  earth: { set: "mud", metres: 2, flood: 1.3, moss: 0.4, over: "cobble" },
  boards: { set: "oldwood", metres: 1.4, leak: 0.6, moss: 0.3 },
  masonry: { set: "masonry", metres: 2.4, leak: 0.9, moss: 1 },
  ashlar: { set: "ashlar", metres: 3.4, leak: 0.9, moss: 1 },
  limestone: { set: "limestone", metres: 1.6, leak: 0.8, moss: 0.8 },
};
