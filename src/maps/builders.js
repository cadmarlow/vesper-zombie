import { buildWard } from "./ward/layout.js";
import { buildAbbey } from "./abbey/layout.js";
import { enrichWorld } from "../world-detail.js";
import { buildArchitecture } from "../world-architecture.js";
export const MAP_BUILDERS = {
  ward: buildWard,
  abbey: buildAbbey,
};
export function buildMap(world, definition) {
  const build = MAP_BUILDERS[definition.id];
  if (!build) throw new Error("Missing map builder: " + definition.id);
  if (definition.mission) {
    world.detail = build(world);
    return;
  }
  world.environment();
  world.floor();
  build(world);
  world.machines();
  world.dressing();
  world.electricalNetwork();
  world.weather();
  world.detail = enrichWorld(world);
  buildArchitecture(world);
}
export function validateWorld(world) {
  const fail = (message) => {
    throw new Error(world.id + ": " + message);
  };
  if (!world.spawn || !world.spawn.toArray().every(Number.isFinite))
    fail("invalid player spawn");
  if (
    !world.spawnPoints.length ||
    world.spawnPoints.some((p) => p.length !== 2 || !p.every(Number.isFinite))
  )
    fail("invalid enemy spawn anchors");
  if (world.definition?.mission) {
    for (const id of ["A", "B", "key", "exit"])
      if (!world.interactions.some((i) => i.id === id)) fail("missing " + id);
  } else
    for (const kind of ["box", "power", "extract"])
      if (world.interactions.filter((i) => i.kind === kind).length !== 1)
        fail("survival requires exactly one " + kind);
  const ids = new Set();
  for (const interaction of world.interactions) {
    interaction.id ??=
      interaction.kind +
      ":" +
      interaction.position.x +
      ":" +
      interaction.position.z;
    if (ids.has(interaction.id))
      fail("duplicate interaction id " + interaction.id);
    ids.add(interaction.id);
  }
}
