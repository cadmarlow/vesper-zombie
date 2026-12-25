/** Seconds a dropped object waits for somebody. */
export const LIFE = 26;

/**
 * What the dead leave behind. prop: the object, modelled in
 * scripts/decor/relief/bounty.py. name, gift, icon: what the interface says
 * of it. color: its light, never shared with another one. glow: how bright its
 * source looks, [at arm's length, from the far end of a nave]. lamp: how much
 * of it reaches the ground. sound: what it lands with, [name, gain, rate].
 */
export const DROPS = {
  health: {
    prop: "drop-health",
    name: "Premiers secours",
    gift: "Vitalité restaurée",
    icon: "cross",
    color: 0xff1408,
    glow: [0.95, 3],
    lamp: 3.4,
    sound: ["slam", 0.5, 1.7],
  },
  ammo: {
    prop: "drop-ammo",
    name: "Munitions max",
    gift: "Toutes vos réserves pleines",
    icon: "bullet",
    color: 0xff9410,
    glow: [0.95, 2.8],
    lamp: 2.6,
    sound: ["slam", 0.6, 2.2],
  },
  double: {
    prop: "drop-double",
    name: "Essences ×2",
    gift: "Pendant 25 secondes",
    icon: "double",
    color: 0x2f9dff,
    glow: [1.3, 3.4],
    lamp: 3.4,
    sound: ["tinkle", 0.38, 1.1],
  },
  insta: {
    prop: "drop-insta",
    name: "Mort subite",
    gift: "Un coup suffit, 18 secondes",
    icon: "skull",
    color: 0x3dff5e,
    glow: [1.2, 3.4],
    lamp: 2.6,
    sound: ["knock", 0.7, 1.7],
  },
};
