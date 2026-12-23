// The mission briefing and the simulation use the same starting supplies and timer.
export const WARD_DIFFICULTY = {
  story: { reserve: 36, grenades: 2, alarm: 12 },
  normal: { reserve: 20, grenades: 1, alarm: 18 },
  nightmare: { reserve: 12, grenades: 1, alarm: 24 },
};

export default {
  id: "ward",
  theme: "ward",
  mission: true,
  number: "13",
  name: "Pavillon 13",
  short: "PAVILLON 13",
  sectorPrefix: "P13",
  region: "FRANCE · HAUTE-SAVOIE",
  time: "02:17",
  seed: 1387,
  cold: 0.25,
  art: "/art/ward.webp",
  color: "#e49a71",
  description: "Il y a encore quelqu’un dans la chambre froide.",
  condition: "CONFINEMENT · ÉVACUATION SUSPENDUE",
  coordinates: "46° 11′ N / 06° 39′ E",
};
