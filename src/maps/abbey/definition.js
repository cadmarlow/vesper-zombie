export default {
  id: "abbey",
  name: "L’Abbaye des Cendres",
  short: "ABBAYE DES CENDRES",
  region: "FRANCE · MASSIF DES VOSGES",
  time: "03:47",
  description: "Les cloches se sont tues. Ce qui dort sous la nef, non.",
  color: "#ec9565",
  art: "/art/abbey.webp",
  vanguard: ["civilian-08", "civilian-f08", "business-01", "runner-10"],
  theme: "abbey",
  seed: 37,
  /** In essences, by kind of machine. */
  prices: { serum: 500 },
  cold: 0,
  /** Ambience, and the part of the file that repeats, in seconds. */
  bed: { file: "/audio/abbey.mp3", gain: 0.5, loop: [1, 41] },
  gateHint: "Le portail de la nef · 750 essences",
  powerHint: "L’ossuaire, à l’ouest de la nef",
  surviveHint:
    "Les atouts sont dans l’église, la Transfiguration à la sacristie",
  leaveHint: "La balise vous attend à l’entrée du cimetière",
};
