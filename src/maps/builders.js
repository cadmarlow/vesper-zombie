import { KITS } from "../content/decor/index.js";
import { prepareSky } from "../site/sky.js";
import { prepareSite } from "../site/prepare.js";
import { buildAbbey } from "./abbey/layout.js";
import { abbeyPlan } from "./abbey/plan.js";
import { buildWard } from "./ward/layout.js";
import { wardPlan } from "./ward/plan.js";

/** plan: pure data. build: what only this map has, once the site stands. */
const BUILDERS = {
  ward: { plan: wardPlan, build: buildWard },
  abbey: { plan: abbeyPlan, build: buildAbbey, open: true },
};
const builder = (id) => {
  if (!BUILDERS[id]) throw new Error("Missing map builder: " + id);
  return BUILDERS[id];
};
/** Everything to download before a World can be built. */
export async function prepareMap(id, mobile) {
  const { plan, open } = builder(id);
  const [site] = await Promise.all([
    prepareSite(plan(), KITS[id].files, mobile),
    open && prepareSky(mobile),
  ]);
  return site;
}
/** Returns what the map animates by itself: { update, setQuality }. */
export const buildMap = (world) => builder(world.id).build(world);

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
