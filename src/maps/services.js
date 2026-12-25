import * as T from "three";
import { PERKS, UPGRADE } from "../config.js";
import { REMEDY } from "../content/services.js";
import { WEAPONS } from "../content/weapons.js";
import { Lamp } from "../light-pool.js";
import { createMachine, updateMachine } from "./machines.js";
import { weaponLoaded } from "../armory/models.js";

const NAMES = {
  box: "Le Reliquaire",
  ammo: "Ravitaillement",
  power: "Générateur",
  upgrade: "La Transfiguration",
  extract: "Balise d’extraction",
  [REMEDY]: "Sérum",
};
/** What costs the same everywhere; the rest is in the definition of the map. */
const COSTS = {
  box: 950,
  ammo: 350,
  power: 0,
  upgrade: UPGRADE.costs[0],
  extract: 0,
};

/** What a wave map offers: doors, cabinets, Reliquary, generator, beacon. */
export function buildServices(world) {
  for (const { id, x, z, name, within, cost, solid } of world.plan.doors) {
    const door = {
      kind: "door",
      id: "door:" + id,
      site: id,
      name,
      within,
      cost,
      position: new T.Vector3(x, 1.2, z),
      obstacle: solid,
      open: false,
    };
    world.doors.push(door);
    world.interactions.push(door);
  }
  for (const placed of world.plan.machines) install(world, placed);
}

/** Puts one machine of the plan where it stands: what it sells, and its lamp. */
export function install(world, placed) {
  const { kind, x, z, yaw } = placed;
  const root = new T.Group();
  root.position.set(x, 0, z);
  root.rotation.y = yaw;
  world.root.add(root);
  const machine = createMachine(world, placed, root),
    { home } = machine;
  world.interactions.push({
    kind,
    root,
    position: new T.Vector3(x, 1, z),
    name: PERKS[kind]?.name || NAMES[kind],
    cost: PERKS[kind]?.cost ?? COSTS[kind] ?? world.definition.prices[kind],
    machine,
    // A mission may ask for others: this one is never a goal.
    supply: true,
    // Dark until the generator runs.
    powered: !machine.battery,
    lamp: world.pool.add(
      new Lamp(home.x, home.y, home.z, {
        color: machine.light,
        intensity: 0,
        distance: machine.reach,
        halo: machine.halo,
        standby: machine.standby,
      }),
    ),
  });
}

export function updateServices(world, dt, time) {
  const { hum, viewer } = world;
  let near = Infinity;
  hum.level = 0;
  for (const i of world.interactions) {
    const { machine } = i;
    // The real weapon has been fetched: it takes the place of its stand-in.
    if (
      i.offered &&
      i.display?.userData.fallback &&
      weaponLoaded(WEAPONS[i.offered].look || i.offered)
    )
      world.showBoxWeapon(i.offered);
    if (!machine) continue;
    updateMachine(world, i, dt, time);
    const away = viewer?.position.distanceToSquared(i.position) ?? Infinity;
    if (machine.hum && away < near) {
      near = away;
      hum.position.copy(i.position);
      hum.level = machine.hum;
    }
  }
}
