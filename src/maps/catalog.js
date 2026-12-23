import ward from "./ward/definition.js";
import abbey from "./abbey/definition.js";
// Keep the full archive independent from the maps offered in a wave lobby.
export const MAPS = [ward, abbey];
export const WAVE_MAPS = MAPS.filter((map) => !map.mission);
export function mapDefinition(id) {
  const map = MAPS.find((map) => map.id === id);
  if (!map) throw new Error("Unknown map: " + id);
  return map;
}
