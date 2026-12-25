import { prepareHoles } from "./holes.js";
import { prepareKit } from "./kit.js";
import { prepareMarks } from "./marks.js";
import { FINISHES, SURFACES } from "./surfaces.js";
import { prepareSigns } from "./signs.js";
import { prepareSets } from "./textures.js";

/** Loads what a plan needs and nothing else: props, surfaces and marks. */
export async function prepareSite(plan, kits, mobile) {
  // The first file wins when two of them provide the same prop.
  // A lost file leaves holes in the decor, not a player on the loading screen.
  const files = await Promise.all(
    kits.map((name) =>
      prepareKit(name, mobile).catch((error) => {
        console.warn("Decor unavailable", name, error);
        return new Map();
      }),
    ),
  );
  const kit = new Map(files.reverse().flatMap((parts) => [...parts]));
  const finishes = new Set();
  for (const room of plan.rooms) {
    for (const key of ["floor", "ceiling", "wall", "terrain"])
      finishes.add(room[key]);
    if (room.tileTo) finishes.add("tiles");
    if (room.gaps) finishes.add("formwork");
    for (const trim of room.trims || []) finishes.add(trim.finish || "paint");
  }
  for (const wall of plan.walls) finishes.add(wall.finish);
  finishes.delete(undefined);
  for (const name of [...finishes])
    if (FINISHES[name].over) finishes.add(FINISHES[name].over);
  const sets = [...finishes].map((name) => FINISHES[name].set);
  const names = new Set([
    ...plan.props.map((p) => p.name),
    ...plan.lamps.map((l) => l.fixture).filter(Boolean),
    ...plan.doors.flatMap((d) => d.leaves.map(([name]) => name)),
    ...plan.parts,
  ]);
  // Ropes and chains are made on the spot.
  if (plan.props.some((p) => p.drop)) sets.push("burlap", "iron");
  for (const name of names)
    for (const { kind } of kit.get(name) || [])
      if (SURFACES[kind]) sets.push(SURFACES[kind].set);
  await Promise.all([
    prepareSets(sets, mobile),
    prepareMarks(mobile),
    prepareHoles(mobile),
    prepareSigns(plan, mobile),
  ]);
  return { plan, kit, mobile };
}
