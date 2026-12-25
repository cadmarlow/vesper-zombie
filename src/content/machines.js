/**
 * What the machines of a wave map are made of, and the aid posts of every map.
 * Places are metres from the middle of the foot: x to the right of whoever
 * faces the machine, y up, z toward him. They repeat the pivots drawn in
 * scripts/decor/machines/ and scripts/decor/relief/infirmary.py.
 *
 * parts: name → [prop, x, y, z], everything that moves or burns on its own.
 * pilot: the small lamp that still burns without current. lamp: where the
 * light of its bulbs comes from, light: its colour. plate: its enamel name.
 * marks: decals on its sheets, [name, x, y, z, scale, turn, tone, side], side:
 * 1 on its right flank, null on the ground.
 *
 * dim: share of the usual light it gives, halo: how much of it the fog holds,
 * glow: how bright its bulbs and its lit pane look.
 * reach: how far this light goes.
 * battery: its lamp needs nobody's current. standby: how much its light
 * matters while it is off, for a lamp that flashes. twins: what changes from
 * one machine of a kind to the next on the same map, tenant: who is in there.
 */
export const MACHINES = {
  power: {
    body: "groupe-electrogene",
    parts: {
      wheel: ["power-wheel", -0.36, 0.64, 0.262],
      governor: ["power-governor", -0.145, 1.124, -0.1],
      lever: ["power-lever", 0.22, 1.2, -0.005],
      arm: ["power-arm", 0.422, 1.565, -0.005],
      arc: ["power-arc", 0.22, 1.505, 0.012],
      volts: ["power-volts", 0.615, 1.6, -0.028],
      amps: ["power-amps", 0.615, 1.345, -0.035],
    },
    pilot: [0.43, 1.695, -0.059],
    lamp: [0.25, 1.9, 0.8],
    light: 0xffdcaa,
    plate: {
      text: "GÉNÉRATEUR",
      at: [0.4, 2.075, -0.082],
      width: 0.54,
      coat: "green",
    },
    marks: [
      ["soot-a", 0.21, 1.6, -0.058, 0.42],
      ["hand-b", 0.1, 1.09, -0.058, 0.9, 0.35, 0.9],
    ],
  },
  ammo: {
    body: "armoire-munitions",
    battery: true,
    parts: {},
    pilot: [0.37, 2.05, 0.226],
    lamp: [0.42, 1.1, 0.55],
    light: 0xffd596,
    dim: 0.5,
    halo: 0.002,
    plate: {
      text: "RAVITAILLEMENT",
      at: [-0.04, 2.055, 0.229],
      width: 0.66,
      coat: "cream",
      tone: 0.38,
    },
    marks: [],
    twins: [
      {
        tenant: "munitions-gardien",
        parts: { head: ["munitions-tete", 0.014, 0.858, 0.199] },
        marks: [
          ["hand-c", -0.43, 0.5, 0.257, 0.8, 0.5, 0.9],
          ["pool-b", 0.02, 0, 0.62, 0.6, 0.4, 0.45, null],
        ],
      },
      {
        tenant: "munitions-place-vide",
        marks: [
          ["smear-b", 0.12, 0, 0.98, 1, 0.1, 0.55, null],
          ["hand-a", -0.538, 1.02, 0.252, 1, -0.2, 0.9],
          ["hand-c", 0.538, 0.74, 0.252, 0.8, 0.5, 0.9],
        ],
      },
    ],
  },
  upgrade: {
    body: "autel-transfiguration",
    parts: {
      pane: ["transfig-lueur", 0, 1.93, -0.07],
      soul: ["transfig-hostie", 0, 1.93, 0.06],
      palms: ["transfig-paumes", 0, 1.93, 0.06],
      rays: ["transfig-rayons-a", 0, 1.93, 0.06],
      others: ["transfig-rayons-b", 0, 1.93, 0.06],
      hands: ["transfig-mains", 0, 1.066, -0.055],
    },
    pilot: [0.47, 0.862, 0.405],
    lamp: [0, 1.38, 0.88],
    light: 0x9a64ff,
    dim: 1.5,
    halo: 0,
    glow: [0.9, 0.8],
    plate: {
      text: "LA TRANSFIGURATION",
      at: [0, 0.862, 0.414],
      width: 0.62,
      coat: "violet",
    },
    marks: [
      ["drip-b", 0.05, 0.56, 0.4025, 0.56, 0, 0.55],
      ["hand-c", 0.318, 0.42, 0.402, 0.62, 0.2, 0.6],
      ["smear-a", 0.1, 0, 1.05, 0.9, 0.3, 0.6, null],
    ],
  },
  box: {
    body: "reliquaire",
    battery: true,
    parts: {
      lid: ["reliquaire-couvercle", 0, 1.07, -0.59],
      roof: ["reliquaire-lueur-toit", 0, 0, 0],
      haspLeft: ["reliquaire-moraillon", -0.91, 0.01, 1.28],
      haspRight: ["reliquaire-moraillon", 0.91, 0.01, 1.28],
      sealLeft: ["reliquaire-sceau", 0, 0, 0],
      sealRight: ["reliquaire-sceau", 0, 0, 0],
      wheel: ["reliquaire-roue", 0, 0.585, 0.655],
      seep: ["reliquaire-lueur", 0, 0, 0],
      depths: ["reliquaire-lueur-terre", 0, 0, 0],
      left: ["reliquaire-bras-g", -0.36, 0.905, -0.09],
      right: ["reliquaire-bras-d", 0.5, 0.905, -0.09],
      clutch: ["reliquaire-main-a", -0.8, 0.905, -0.16],
      grope: ["reliquaire-main-b", 0.9, 0.905, -0.02],
      grab: ["reliquaire-main-a", 0.1, 0.905, -0.26],
      scratch: ["reliquaire-main-b", -0.12, 0.905, 0.2],
      fingers: ["reliquaire-doigts", 0, 0, 0],
      flames: ["candles-voeu", 0, 0, 0],
    },
    lamp: [0, 1, 0.05],
    light: 0xa6c79a,
    reach: 7,
    halo: 0.0012,
    plate: {
      text: "LE RELIQUAIRE",
      at: [0, 0.185, 0.724],
      width: 0.62,
      coat: "cream",
      tone: 0.24,
    },
    marks: [
      ["smear-b", 0.55, 0, 1.95, 1.1, 0.3, 0.45, null],
      ["dirt-a", -0.92, 0, 1.1, 1.05, 3.14, 0.55, null],
      ["dirt-b", 0.92, 0, 1.1, 1.05, 3.14, 0.55, null],
      ["dirt-c", 1.84, 0, 0, 0.92, -1.57, 0.55, null],
      ["dirt-a", -1.84, 0, 0, 0.92, 1.57, 0.55, null],
      ["dirt-c", -0.8, 0, -1.08, 1, 0, 0.55, null],
      ["dirt-b", 0.9, 0, -1.08, 1, 0, 0.55, null],
      // Those who carried it wanted to keep it.
      ["scratch-a", 0.36, 0.62, -0.662, 1, 0.3, 0.14, 2],
      ["scratch-b", -0.42, 0.52, -0.662, 1, -0.5, 0.14, 2],
      ["hand-c", 0.02, 0.6, -0.662, 1, 0.25, 0.45, 2],
      ["hand-a", 1.424, 0.77, -0.2, 0.9, 0.5, 0.45, 1],
      ["hand-c", -1.424, 0.6, 0.24, 0.95, -0.2, 0.45, 3],
    ],
  },
  extract: {
    body: "balise",
    tenant: "balise-operateur",
    parts: {
      hand: ["balise-main", -0.278, 0.057, 0.444],
      whip: ["balise-fouet", -0.235, 1.204, -0.105],
      crank: ["balise-manivelle", 0.44, 0.345, 0],
      receiver: ["balise-combine", -0.342, 0.83, 0.105],
      dial: ["balise-cadran", -0.02, 1.04, 0.179],
      needle: ["balise-aiguille", 0.2, 1.03, 0.196],
      mirror: ["balise-miroir", 0.354, 1.64, -0.06],
    },
    pilot: [0.262, 0.785, 0.176],
    lamp: [0.354, 1.69, -0.06],
    light: 0xff3a1e,
    dim: 2,
    halo: 0.006,
    glow: [5, 0],
    reach: 9,
    standby: 6,
    plate: {
      text: "EXTRACTION",
      at: [0, 1.497, 0.158],
      width: 0.5,
      coat: "yellow",
      tone: 0.2,
    },
    marks: [
      ["hand-b", -0.13, 0.84, 0.1775, 0.7, 0.4, 0.4],
      ["hand-c", 0.326, 0.86, 0.02, 0.8, -0.3, 0.35, 1],
      // He crawled there.
      ["smear-b", -0.14, 0, 1.25, 1, 0.2, 0.5, null],
    ],
  },
  health: {
    body: "sang-de-fer",
    parts: {
      rotor: ["sang-rotor", 0.115, 1.035, 0.15],
      needle: ["sang-needle", -0.285, 1.185, 0.171],
      lever: ["sang-lever", 0.46, 0.98, -0.02],
      pane: ["sang-pane", 0, 0.64, 0.002],
    },
    pilot: [-0.385, 1.382, 0.141],
    lamp: [-0.3, 1.62, 0.42],
    light: 0xff9468,
    plate: {
      text: "SANG DE FER",
      at: [0.065, 1.381, 0.155],
      width: 0.66,
      coat: "red",
    },
    marks: [
      ["drip-b", 0.27, 1.16, 0.146, 0.62, 0, 0.8],
      ["drip-a", -0.02, 0.36, 0.146, 0.36, 0, 0.7],
      ["leak-d", -0.17, 1.02, 0.146, 0.42, 0, 0.8],
      ["leak-d", 0.36, 1.03, 0.146, 0.36, 0, 0.8],
    ],
  },
  speed: {
    body: "nerfs-dacier",
    parts: {
      crank: ["nerfs-crank", 0.4, 0.72, -0.12],
      needle: ["nerfs-needle", 0, 1.69, -0.286],
      arc: ["nerfs-arc", 0, 1.941, -0.15],
      pane: ["nerfs-pane", 0, 0.535, -0.022],
    },
    pilot: [-0.335, 0.918, 0.121],
    lamp: [0.26, 1.2, 0.34],
    light: 0xffd48e,
    plate: {
      text: "NERFS D’ACIER",
      at: [0.03, 0.918, 0.134],
      width: 0.56,
      coat: "yellow",
    },
    marks: [
      ["hand-c", 0.406, 0.53, 0.02, 1, 0.12, 0.9, 1],
      ["leak-a", 0.406, 0.6, -0.28, 0.4, 0, 0.9, 1],
    ],
  },
  rate: {
    body: "main-de-fer",
    parts: {
      ram: ["fer-ram", 0, 1.56, -0.02],
      screw: ["fer-screw", 0, 1.56, -0.02],
      needle: ["fer-needle", 0.27, 0.5, 0.2755],
      pane: ["fer-pane", -0.14, 0.455, 0.028],
    },
    pilot: [0.27, 0.71, 0.241],
    lamp: [-0.14, 1.4, 0.4],
    light: 0xff9c55,
    plate: {
      text: "MAIN DE FER",
      at: [0, 1.755, 0.094],
      width: 0.56,
      coat: "orange",
    },
    marks: [
      ["drip-c", 0.02, 0.62, 0.246, 0.26, 0, 0.8],
      ["leak-d", 0.38, 0.45, 0.246, 0.36, 0, 0.8],
      ["leak-a", 0.456, 0.6, 0.02, 0.42, 0, 0.9, 1],
    ],
  },
  focus: {
    body: "oeil-du-veilleur",
    parts: {
      eye: ["veilleur-eye", 0, 1.806, -0.196],
      upper: ["veilleur-lid", 0, 1.806, -0.196],
      lower: ["veilleur-lid", 0, 1.806, -0.196],
      pane: ["veilleur-pane", 0, 0.59, 0.004],
    },
    pilot: [-0.295, 0.79, 0.171],
    lamp: [0, 1.62, 0.85],
    light: 0xb4d9c4,
    plate: {
      text: "ŒIL DU VEILLEUR",
      at: [0.035, 0.79, 0.184],
      width: 0.56,
      coat: "teal",
    },
    marks: [["leak-b", 0.356, 0.72, -0.1, 0.42, 0, 0.9, 1]],
  },
  serum: {
    body: "poste-serum",
    battery: true,
    parts: {
      wheel: ["serum-roue", 0, 1.47, 0.143],
      pane: ["serum-fond", 0, 1.47, 0.062],
      cross: ["serum-croix", 0, 1.856, 0.2305],
      dose: ["serum-dose", 0.012, 1.0575, 0.292],
    },
    lamp: [0, 1.5, 1.05],
    light: 0xcfeadd,
    dim: 0.62,
    halo: 0.005,
    reach: 5,
    glow: [0.5, 0.62],
    plate: {
      text: "SÉRUM",
      at: [0, 2.052, 0.2],
      width: 0.46,
      coat: "red",
    },
    marks: [
      ["hand-c", 0.265, 1.33, 0.2275, 0.72, -0.35, 0.8],
      ["drip-b", -0.13, 0.985, 0.2275, 0.3, 0, 0.75],
      ["leak-d", 0.19, 0.985, 0.2275, 0.3, 0, 0.7],
      // Many a hand was wiped on the way out.
      ["smear-a", 0.62, 1.05, 0.004, 0.55, 0.25, 0.6],
      ["pool-b", 0.12, 0, 0.62, 0.42, 0.4, 0.4, null],
    ],
  },
};
