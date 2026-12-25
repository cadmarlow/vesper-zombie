// The mission briefing and the simulation use the same starting supplies and timer.
// A dose at an aid post costs 300 essences: what one starts with buys the first
// one, half of it, or nothing.
export const WARD_DIFFICULTY = {
  story: { reserve: 36, grenades: 2, alarm: 12, essences: 300 },
  normal: { reserve: 20, grenades: 1, alarm: 18, essences: 150 },
  nightmare: { reserve: 12, grenades: 1, alarm: 24, essences: 0 },
};

export default {
  id: "ward",
  vanguard: ["spitter-nurse", "spitter-doctor", "civilian-08", "runner-10"],
  theme: "ward",
  mission: true,
  name: "Pavillon 13",
  short: "PAVILLON 13",
  region: "FRANCE · HAUTE-SAVOIE",
  time: "02:17",
  seed: 1387,
  cold: 0.25,
  art: "/art/ward.webp",
  color: "#e49a71",
  /** In essences, by kind of machine. */
  prices: { serum: 300 },
  /** Ambience of the place. */
  bed: { file: "/audio/ward.mp3", gain: 0.64 },
  description: "Il y a encore quelqu’un dans la chambre froide.",
};
