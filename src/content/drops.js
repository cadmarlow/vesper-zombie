/** Seconds a dropped object waits for somebody. */
export const LIFE = 24;

/**
 * What the dead leave behind. prop: the object, modelled in
 * scripts/decor/machines/drops.py. color: its light. glow: how bright its
 * source looks, [at arm's length, from the far end of a nave]. lamp: how much of
 * it reaches the ground. sound: what it lands with, [name, gain, rate].
 */
export const DROPS = {
  health: {
    prop: "drop-health",
    color: 0xff2a14,
    glow: [2.4, 9],
    lamp: 2.6,
    sound: ["thud", 0.8, 1.35],
  },
  ammo: {
    prop: "drop-ammo",
    color: 0xff7410,
    glow: [2.2, 10],
    lamp: 1.9,
    sound: ["slam", 0.55, 2.2],
  },
  double: {
    prop: "drop-double",
    color: 0xffb818,
    glow: [1.3, 7],
    lamp: 1.9,
    sound: ["tinkle", 0.34, 1.1],
  },
  insta: {
    prop: "drop-insta",
    color: 0x6cff86,
    glow: [1.1, 6],
    lamp: 1.6,
    sound: ["knock", 0.7, 1.7],
  },
};
