import * as T from "three";
import { KITS } from "../../content/decor/index.js";
import { REMEDY } from "../../content/services.js";
import { Lamp } from "../../light-pool.js";
import { Climate } from "../../site/climate.js";
import { install, updateServices } from "../services.js";

const { damp, smoothstep } = T.MathUtils;

const HALL = {
    color: [0.0024, 0.0033, 0.0032],
    density: 0.02,
    ground: 0.012,
    height: 0.7,
    beam: 0.042,
  },
  STEAM = {
    color: [0.003, 0.0038, 0.0038],
    density: 0.034,
    ground: 0.05,
    height: 0.9,
    beam: 0.055,
  },
  COLD = {
    color: [0.0024, 0.0033, 0.0044],
    density: 0.022,
    ground: 0.11,
    height: 0.42,
    beam: 0.042,
  },
  SMOKE = {
    color: [0.0044, 0.0028, 0.0018],
    density: 0.038,
    ground: 0.02,
    height: 1.6,
    beam: 0.055,
  };
const AIR = {
  baths: STEAM,
  laundry: STEAM,
  antechamber: COLD,
  morgue: COLD,
  boiler: SMOKE,
  furnaces: SMOKE,
};

const RED = 0xff2a12;
/** What hangs on the wall, the colour of its pilot and the light it gives. */
const MACHINES = {
  A: { prop: "breaker", color: 0xff8a2c, power: 1.7, y: 1.7 },
  B: { prop: "breaker", color: 0xff8a2c, power: 1.7, y: 1.7 },
  exit: { prop: "panel-exit", color: RED, power: 1.8, y: 1.6 },
  key: { prop: "key-cabinet", color: 0xffb45c, power: 0.5, y: 1.95 },
  aid: { prop: "aid-box", color: 0xd6ecd9, power: 1.8, y: 1.6 },
  ammo: { prop: "ammo-box", color: 0xffb768, power: 1.8, y: 1.6 },
};
const SHUTTER = 2.46,
  LEAF = 1.42;

export function buildWard(world) {
  const { scene, root, site, plan, field } = world;
  world.viewPitch = -0.05;
  world.viewDistance = 62;
  world.ceiling = 3.35;
  world.probe = new T.Vector3(0, 1.7, 24);
  world.tint = new T.Color(0xf4e6cc);
  world.echo = 0.85;
  world.torchPower = 1.35;
  world.exposure = field ? 1 : 1.35;
  scene.background = new T.Color(0x020303);
  // On WebGPU the air is drawn by the camera itself (src/gpu/air.js).
  scene.fog = field ? null : new T.FogExp2(0x0c1415, 0.036);
  world.hemi = new T.HemisphereLight(0x9ab2b8, 0x4c473d, 1);
  world.sun = new T.DirectionalLight(0xb9cdd0, field ? 0 : 0.08);
  world.sun.position.set(1, 2, -1);
  root.add(world.hemi, world.sun);
  const climate = new Climate(world, HALL, AIR, { reach: 34, wind: 0.02 });

  // The four ways into the wings that fall shut after the first circuit.
  world.shutters = plan.gates.map(({ id, x, z, yaw, solid }) => ({
    id,
    curtain: site.decor.part("shutter", { x, z, y: SHUTTER, yaw }),
    obstacle: solid,
    drop: 0,
    speed: 0,
    lamps: site.lamps.filter((l) => l.circuit === "gate:" + id),
  }));
  const { bulkhead, barricade } = plan;
  const leaves = [0, Math.PI].map((yaw) =>
    site.decor.part("cold-door", { x: 0, z: -17.71, yaw }),
  );
  world.bulkhead = { obstacle: bulkhead.solid, open: 0 };

  for (const placed of plan.machines) {
    const { kind, id, x, z, yaw } = placed;
    if (kind === REMEDY) {
      install(world, placed);
      continue;
    }
    const supply = /^(aid|ammo)/.test(kind),
      { prop, color, power, y } = MACHINES[supply ? kind.slice(0, -1) : kind];
    const ahead = (d, h) =>
      new T.Vector3(x + Math.sin(yaw) * d, h, z + Math.cos(yaw) * d);
    const machine = {
      kind: "map",
      id,
      supply,
      used: false,
      name: { A: "Circuit A", B: "Circuit B", key: "Badge 13", exit: "Sortie" }[
        id
      ],
      root: site.decor.part(prop, { x, z, yaw }),
      position: ahead(0.35, 1.2),
      /** Pilot lamp, changed by the mission. */
      signal: { color: new T.Color(color), level: 1 },
      shine: 1,
      power,
    };
    machine.lamp = site.pool.add(
      new Lamp(...ahead(0.42, y), {
        color,
        intensity: 0,
        distance: 4.6,
        halo: 0.01,
      }),
    );
    if (prop === "breaker") {
      const { max } = KITS.ward.props.breaker ?? { max: [0.4, 1.9, 0.32] };
      machine.lever = site.decor.part("breaker-lever");
      machine.root.add(machine.lever);
      machine.lever.position.set(max[0] - 0.12, 1.25, 0.2);
      machine.pull = 0;
    }
    if (id === "key") {
      machine.card = site.decor.part("badge");
      machine.root.add(machine.card);
      machine.card.position.set(0, 1.66, 0.052);
    }
    world.interactions.push(machine);
  }

  world.sheet = site.found.get("sleeper");
  world.cupboard = site.found.get("cupboard");
  const boards = site.found.get("boards"),
    horse = site.found.get("horse"),
    rest = new Map(
      [world.sheet, world.cupboard, boards, horse]
        .filter(Boolean)
        .map((g) => [g, { p: g.position.clone(), r: g.rotation.clone() }]),
    );
  world.outageUntil = 0;
  world.tripAt = Infinity;
  world.knockAt = -Infinity;
  world.liveWing = 0;
  let broken = null;
  /** The boards of the crematorium give way. Returns where, for the ear. */
  world.breach = () => {
    if (broken !== null) return null;
    broken = world.time;
    barricade.solid.active = false;
    site.reshape(barricade.solid);
    return new T.Vector3(barricade.x, 1.3, barricade.z);
  };

  /** What reaches a lamp, 0 to 1. The trip runs from north to south. */
  function current({ circuit, source }, t) {
    if (circuit === "flame") return 1;
    if (circuit === "alarm") {
      if (!world.alarm) return 0;
      // A mirror turning behind red glass, each beacon a little later.
      const turn = Math.sin(t * 5.2 - source.z * 0.32);
      return 0.12 + 0.88 * Math.max(0, turn) ** 3;
    }
    if (circuit === "battery") return 1;
    if (t < world.outageUntil) return 0;
    const failure = t - world.tripAt;
    const spared =
      world.power ||
      failure < (source.z < -4 ? 0 : source.z < 12 ? 0.43 : 0.87);
    if (spared) return world.alarm ? 0.2 : 1;
    const wing = circuit === "a" ? -1 : circuit === "b" ? 1 : 0;
    if (!wing) return 0.006;
    return world.liveWing === wing ? 1 : 0.05;
  }
  const back = (group, { p, r }) => {
    group.position.copy(p);
    group.rotation.copy(r);
  };
  return {
    update(dt, t) {
      for (const item of site.lamps)
        if (!item.circuit.startsWith("gate:")) item.forced = current(item, t);
      const failure = t - world.tripAt;
      const level =
        t < world.outageUntil
          ? 0.12
          : failure > 0.87 && !world.power
            ? 0.4
            : world.power
              ? 1.2
              : 0.8;
      world.hemi.intensity = level * (field ? 0.045 : 0.22);
      scene.environmentIntensity = level * 0.1;

      for (const s of world.shutters) {
        const { active } = s.obstacle;
        // It falls like a guillotine, bounces, then climbs back on its motor.
        if (active) {
          s.speed += dt * 11;
          s.drop += s.speed * dt;
          if (s.drop > SHUTTER) {
            s.drop = SHUTTER;
            s.speed *= -0.19;
          }
        } else {
          s.speed = 0;
          s.drop = Math.max(0, s.drop - dt * 0.95);
        }
        s.curtain.position.y = SHUTTER - s.drop;
        const moving = active ? s.drop < SHUTTER : s.drop > 0;
        for (const item of s.lamps)
          item.forced = moving
            ? Math.sin(t * 16) > 0
              ? 1
              : 0.1
            : active
              ? 0.55
              : 0;
      }
      const { obstacle } = world.bulkhead;
      world.bulkhead.open = damp(
        world.bulkhead.open,
        world.power ? 1 : 0,
        1.35,
        dt,
      );
      leaves[0].position.x = LEAF * world.bulkhead.open;
      leaves[1].position.x = -LEAF * world.bulkhead.open;
      if (!obstacle.active && !world.bulkhead.seen) {
        world.bulkhead.seen = true;
        site.reshape(obstacle);
      }

      // Something kicks behind the cupboard door; the sheet answers.
      const shock = t - world.knockAt;
      if (world.cupboard) {
        back(world.cupboard, rest.get(world.cupboard));
        if (shock < 1.4)
          world.cupboard.rotation.y +=
            0.035 * Math.abs(Math.sin(shock * 13)) * Math.exp(-shock * 2.6);
      }
      if (world.sheet) {
        back(world.sheet, rest.get(world.sheet));
        const fit =
          shock > 0.35 && shock < 3
            ? Math.exp(-(shock - 0.35) * 1.5) * Math.sin(shock * 31)
            : 0;
        world.sheet.rotation.z += fit * 0.012;
        world.sheet.rotation.y += fit * 0.01;
        world.sheet.position.x += fit * 0.012;
      }
      if (horse) {
        back(horse, rest.get(horse));
        // Nobody has touched it for months. It has not quite stopped.
        horse.rotation.x +=
          0.085 * Math.sin(t * 2.3) * (0.6 + 0.4 * Math.sin(t * 0.21));
      }
      if (boards && broken !== null) {
        const age = t - broken,
          fall = Math.min(1, (age / 0.55) ** 2);
        back(boards, rest.get(boards));
        // Kicked out from the furnace side, they land flat in the cold room.
        boards.rotation.x += (Math.PI / 2 - 0.05) * fall;
        boards.position.x -= 0.35 * smoothstep(age, 0, 0.5);
        boards.position.y += 0.06 * fall;
      }
      updateServices(world, dt, t);
      for (const i of world.interactions) {
        const { signal } = i;
        if (!signal) continue;
        i.shine = damp(i.shine, signal.level, 6, dt);
        const beat =
          i.id === "exit" && world.alarm ? (Math.sin(t * 9) > 0 ? 1 : 0.1) : 1;
        i.lamp.color.lerp(signal.color, 1 - Math.exp(-dt * 6));
        i.lamp.intensity = i.power * i.shine * beat;
        site.decor.glow(i.root, i.lamp.color, i.shine * beat * 2.2);
        if (i.lever) {
          i.pull = damp(i.pull, i.used ? 1 : 0, 11, dt);
          i.lever.rotation.x = -0.75 + 1.5 * i.pull;
        }
      }
      const eye = world.viewer?.position;
      if (eye) climate.update(dt, eye);
    },
  };
}
