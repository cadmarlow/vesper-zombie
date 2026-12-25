import * as T from "three";
import { MACHINES } from "../content/machines.js";
import { REMEDY } from "../content/services.js";
import { createReliquary, updateReliquary } from "../reliquary.js";
import { updateBeacon } from "./beacon.js";
import { point, surge } from "./motion.js";

const { clamp, damp } = T.MathUtils;
const PILOT = "machine-pilot";

/** From the frame of a machine to the plan: x to its right, z to its front. */
const across = ({ x, z, yaw }, lx, lz) => [
  x + lx * Math.cos(yaw) + lz * Math.sin(yaw),
  z - lx * Math.sin(yaw) + lz * Math.cos(yaw),
];

/** A map may hold two machines of a kind: its place names each of them. */
const label = (part, { kind, x, z }) => `${part}:${kind}@${x},${z}`;

/** What one machine of a plan is made of: twins never tell the same story. */
export function dressed(plan, placed) {
  const { twins, ...look } = MACHINES[placed.kind];
  if (!twins) return look;
  const kin = plan.machines.filter(({ kind }) => kind === placed.kind);
  return { ...look, ...twins[kin.indexOf(placed) % twins.length] };
}

/** An aid post, its back to a wall: (x, z) is on it, `yaw` is where it looks. */
export const aidPost = (plan, x, z, yaw) =>
  plan.machine(REMEDY, x, z, yaw, { size: [0.84, 0.72, 2.1] });

/**
 * Adds to a plan what its machines are made of. Fixed bodies are drawn with
 * the rest of the decor, so they must be there before the level is built. A
 * map may have others that it builds itself (src/maps/ward/layout.js).
 */
export function furnish(plan) {
  for (const machine of plan.machines) {
    if (!MACHINES[machine.kind]) continue;
    const look = dressed(plan, machine),
      { x, z, yaw } = machine;
    plan.prop(look.body, x, z, {
      yaw,
      solid: false,
      id: label("machine", machine),
    });
    if (look.tenant) plan.prop(look.tenant, x, z, { yaw, solid: false });
    if (look.pilot) {
      const [px, py, pz] = look.pilot;
      plan.prop(PILOT, ...across(machine, px, pz), {
        y: py,
        yaw,
        solid: false,
        id: label("pilot", machine),
      });
    }
    const { text, at, width, coat, tone = 0.52 } = look.plate;
    const [sx, sz] = across(machine, at[0], at[2]);
    plan.sign(text, sx, at[1], sz, yaw, width, {
      coat,
      matt: true,
      tone,
    });
    for (const mark of look.marks) {
      const [name, dx, y, dz, scale = 1, turn = 0, tone = 1, side = 0] = mark;
      const [mx, mz] = across(machine, dx, dz),
        face = side === null ? null : yaw + (side * Math.PI) / 2;
      plan.mark(name, mx, y, mz, {
        face,
        scale,
        turn: side === null ? turn + yaw : turn,
        tone,
      });
    }
    plan.parts.push(...Object.values(look.parts).map(([prop]) => prop));
  }
}

/** The moving parts and lamps of one `placed` machine of the plan. */
export function createMachine(world, placed, root) {
  const { site } = world,
    look = dressed(world.plan, placed),
    parts = {};
  for (const [name, [prop, x, y, z]] of Object.entries(look.parts)) {
    const part = (parts[name] = site.decor.part(prop));
    part.position.set(x, y, z);
    root.add(part);
  }
  const at = (x, y, z) => root.localToWorld(new T.Vector3(x, y, z)),
    home = at(...look.lamp);
  let spark = home;
  if (parts.arc) {
    parts.arc.visible = false;
    const [, x, y, z] = look.parts.arc;
    spark = at(x, y + 0.1, z + 0.3);
  }
  const machine = {
    parts,
    body: site.found.get(label("machine", placed)),
    pilot: site.found.get(label("pilot", placed)),
    light: new T.Color(look.light),
    battery: look.battery,
    dim: look.dim ?? 1,
    halo: look.halo ?? 0.0015,
    reach: look.reach ?? 5.5,
    glow: look.glow ?? [2.6, 0.15],
    standby: look.standby ?? (parts.arc ? 5 : 0),
    /** Where its light comes from: its bulbs, or the arc while it lasts. */
    home,
    spark,
    /** What its bulbs give, 0 to 1, and how much of it is heard. */
    level: 0,
    hum: 0,
    /** Seconds since somebody last used it. */
    since: Infinity,
    /** What a mechanism remembers from one frame to the next. */
    state: {},
  };
  if (placed.kind === "box") createReliquary(machine, root, site);
  return machine;
}

const PILOT_COLOR = new T.Color(1, 0.16, 0.05),
  READY = new T.Color(0.35, 1, 0.3),
  SPARK = new T.Color(0.62, 0.72, 1),
  RED = new T.Color(1, 0.004, 0.002),
  AMBER = new T.Color(1, 0.52, 0.09);

/** Bulbs that have not burnt for years: they catch, die, and catch again. */
function strike(age, seed) {
  const t = age - 0.35 - seed * 0.7;
  if (t < 0) return 0;
  if (t > 2.4) return 1;
  const stutter = Math.sin(t * 31 + seed * 9) + Math.sin(t * 47 + seed * 23);
  return stutter > 0.9 - t * 1.1 ? 0.35 + 0.27 * t : 0.04;
}

const where = new T.Vector3(),
  ahead = new T.Vector3(),
  gaze = new T.Vector2();

/** Shows an arc for as long as `state.arc` lasts: is it there right now? */
function crackle({ parts, state }, dt, time, power = 1) {
  state.arc = Math.max(0, (state.arc || 0) - dt);
  const burning = state.arc > 0,
    lit = burning && Math.sin(time * 83) > -0.55;
  parts.arc.visible = lit;
  // The same few branches, thrown another way every time.
  if (lit) parts.arc.scale.x = Math.random() < 0.5 ? 1 : -1;
  // Its light only shivers: a whole room going on and off would hurt.
  state.flash = burning ? power * (lit ? 1 : 0.75) : 0;
  return lit;
}

/** The switch: how far it hangs open, the seconds it takes to go home. */
const OPEN = 1.95,
  THROW = 0.26;

/**
 * An aid post, in seconds since a dose was paid for: the hand takes the one
 * that lies there, the wheel gives up the next, and it falls into the tray.
 */
const DOSE = { taken: 0.32, turns: 1.05, stops: 1.62, falls: 1.7, lands: 1.88 },
  /** What it falls from. Clips on the wheel, teeth of the ratchet to a clip. */
  CHUTE = 0.15,
  CLIPS = 8,
  TEETH = 3;

/**
 * How each machine moves. `live`: the current it gets, 0 to 1. `since`: the
 * seconds gone by since it was last used, `thrown`: since the current is back.
 * `say` plays a sound from it. `use`: what the players know of it, `away`: how
 * far the wearer stands, `burst` throws earth from a point of the machine.
 */
const MOTION = {
  box: updateReliquary,
  extract: updateBeacon,
  /** Nobody throws this switch alone: whoever did it last still holds on. */
  power(machine, { live, thrown, dt, time, say }) {
    const { parts, state } = machine,
      { lever, arm, wheel, governor } = parts,
      home = clamp(thrown / THROW, 0, 1),
      open = OPEN * (1 - home ** 2.4);
    lever.rotation.x = open;
    // His arm is dead weight at the end of the bar.
    const [, , hinge, depth] = MACHINES.power.parts.lever,
      reach = MACHINES.power.parts.arm[2] - hinge;
    arm.position.y = hinge + reach * Math.cos(open);
    arm.position.z = depth + reach * Math.sin(open);
    state.swing ??= 0;
    state.speed ??= 0;
    if (home === 1 && !state.home) {
      // Thrown in front of somebody, not found that way by a late comer.
      if (thrown < 1) {
        state.arc = 0.55;
        state.speed = 4.2;
        say("slam", { gain: 0.8, rate: 1.25, echo: 0.6 });
        say("arc", { gain: 1, rate: 0.8, echo: 0.6 });
      }
      state.home = true;
    }
    // A draught is enough to stir it.
    const draught = 0.35 * Math.sin(time * 0.71) * Math.sin(time * 0.23);
    state.speed +=
      (draught - 34 * Math.sin(state.swing) - 0.8 * state.speed) * dt;
    state.swing += state.speed * dt;
    // Once the switch is home, the slate is right behind it.
    if (state.home && state.swing < 0) {
      state.swing = 0;
      state.speed *= -0.4;
    }
    arm.rotation.x = -state.swing;
    // Open, its poles still spit now and then: it is found by that.
    state.next ??= time + 2;
    if (!thrown && time > state.next) {
      state.next = time + 2.5 + Math.random() * 5;
      state.arc = 0.07 + Math.random() * 0.22;
      say("arc", { gain: 0.3, rate: 1.3, echo: 0.7 });
    }
    const lit = crackle(machine, dt, time, thrown ? 1.7 : 1);
    // Tons of iron take their time, and each turn is heard.
    state.spin = damp(state.spin ?? 0, thrown > THROW ? 11 : 0, 0.7, dt);
    const turns = Math.floor((state.turn ?? 0) / (Math.PI * 2));
    state.turn = (state.turn ?? 0) + state.spin * dt;
    if (Math.floor(state.turn / (Math.PI * 2)) > turns) {
      say("thud", { gain: 0.14, rate: 1.1, echo: 0.3 });
      // It shakes the board: his knuckles tap on the slate, on and on.
      state.speed += 0.5;
    }
    wheel.rotation.z = -state.turn;
    governor.rotation.y = state.turn * 1.4;
    const load = 0.42 + 0.03 * Math.sin(time * 3.1) + (lit ? 0.4 : 0);
    point(parts.volts, live * (0.7 + 0.015 * Math.sin(time * 7)), dt, 5);
    point(parts.amps, live * load, dt, 9);
  },
  /** He never moves. He is only turned another way when one looks again. */
  ammo({ parts: { head }, state, root }, { since, viewer, dt, time, say }) {
    if (since === 0) {
      say("slam", { gain: 0.35, rate: 1.8, echo: 0.3 });
      say("tinkle", { gain: 0.5, rate: 0.8, echo: 0.3 });
    }
    if (!head) return;
    state.pitch ??= 0.3;
    state.yaw ??= 0.18;
    if (!viewer) return;
    root.worldToLocal(where.copy(viewer.position)).sub(head.position);
    const away = where.length(),
      yaw = clamp(Math.atan2(where.x, where.z), -1.05, 1.05),
      pitch = clamp(-Math.atan2(where.y - 0.12, away), -0.5, 0.3);
    viewer.getWorldDirection(ahead);
    ahead.applyQuaternion(root.quaternion.clone().invert());
    const watched = -ahead.dot(where) / away > 0.45;
    if (watched) state.met ||= away < 5;
    else if (state.met && away < 14) {
      if (Math.abs(yaw - state.yaw) > 0.3 && time > (state.next ?? 0)) {
        state.next = time + 25;
        say("creak", { gain: 0.16, rate: 1.5, echo: 0.4 });
      }
      state.yaw = yaw;
      state.pitch = pitch;
    }
    // Whoever pays, he looks in the eye, long enough to be sure of it.
    const lift = T.MathUtils.smoothstep(surge(since, 0.1, 0.55, 3.6), 0, 0.5);
    head.rotation.order = "YXZ";
    head.rotation.y = damp(
      head.rotation.y,
      state.yaw + (yaw - state.yaw) * lift,
      watched ? 9 : 99,
      dt,
    );
    head.rotation.x = damp(
      head.rotation.x,
      state.pitch + (pitch - state.pitch) * lift,
      watched ? 9 : 99,
      dt,
    );
    head.rotation.z = -0.14 * (1 - lift);
  },
  /** Whoever is in the glass does the work, and every time it costs him. */
  upgrade({ parts, state, root }, { live, since, viewer, dt, time, say }) {
    const { soul, palms, hands, rays, others } = parts;
    let close = 0;
    if (viewer) {
      root.worldToLocal(where.copy(viewer.position)).sub(soul.position);
      close = clamp(1.35 - where.length() / 6, 0, 1);
    }
    // The nearer one comes, the faster it beats.
    const beat = ((state.beat ?? 0) + dt * live * (0.7 + 0.75 * close)) % 1;
    if (beat < (state.beat ?? 0) && live > 0.9)
      say("heart", { gain: 0.25 + 0.4 * close, rate: 0.72, echo: 0.7 });
    state.beat = beat;
    const kick = Math.exp(-beat * 9) + 0.7 * Math.exp(-((beat + 0.72) % 1) * 9);
    if (since === 0) {
      say("gasp", { gain: 0.7, rate: 0.62, echo: 0.8 });
      say("glass", { gain: 0.35, rate: 0.6, delay: 0.3, echo: 0.6 });
      say("slam", { gain: 0.8, rate: 0.7, delay: 0.3, echo: 0.8 });
      say("groan", { gain: 0.9, rate: 1.5, delay: 0.34, echo: 0.9 });
    }
    // He breathes the light in, then it all comes out at once.
    const drawn = surge(since, 0, 0.26, 0.36),
      burst = surge(since, 0.3, 0.4, 2.6),
      agony = surge(since, 0.3, 0.34, 1.9) ** 0.5;
    state.gain = live && (0.8 + 0.28 * kick) * (1 - 0.92 * drawn) + burst * 2.4;
    // His face follows whoever is there, and stays against the glass.
    const yaw = clamp(Math.atan2(where.x, where.z), -0.5, 0.5),
      pitch = clamp(-Math.atan2(where.y, where.length()), -0.1, 0.3),
      seen = live * close * (1 - agony);
    state.yaw = damp(state.yaw ?? 0, seen * yaw, 2.2, dt);
    state.pitch = damp(
      state.pitch ?? 0.3,
      live ? seen * pitch + 0.04 * Math.sin(time * 0.8) : 0.3,
      2.2,
      dt,
    );
    // Too fast to be followed by an eye.
    soul.rotation.set(
      state.pitch + agony * 0.16 * Math.sin(time * 83),
      state.yaw + agony * 0.55 * Math.sin(time * 71),
      agony * 0.24 * Math.sin(time * 97),
    );
    const [, , , front] = MACHINES.upgrade.parts.soul;
    state.back = damp(
      state.back ?? 0.05,
      drawn * 0.05 + (1 - live * (0.35 + 0.65 * close)) * 0.045,
      since < 1 ? 40 : 3,
      dt,
    );
    soul.position.z = front - state.back;
    // His palms slip on the glass, and strike it.
    palms.position.z = front - 0.7 * state.back;
    palms.position.y =
      soul.position.y + live * 0.006 * Math.sin(time * 0.9) - 0.03 * agony;
    palms.rotation.z = agony * 0.05 * Math.sin(time * 53);
    // The arms reach out with him.
    const stretch = 1 + 0.012 * kick * live + 0.1 * agony - 0.03 * drawn,
      sway = live * 0.035;
    for (const [part, side] of [
      [rays, 1],
      [others, -1],
    ]) {
      part.scale.setScalar(stretch);
      part.rotation.z =
        side * sway * Math.sin(time * 0.6 + side) +
        side * agony * (0.12 + 0.05 * Math.sin(time * 67 + side));
    }
    // The two on the slab offer what they were given to the glass.
    const lift = T.MathUtils.smoothstep(surge(since, 0, 0.35, 2.4), 0, 0.7);
    hands.rotation.x = -0.62 * lift - 0.012 * live * Math.sin(time * 1.1);
  },
  /** The pump turns by itself; the gauge has a pulse, from nobody. */
  health({ parts, state }, { live, since, dt, time, say }) {
    const work = surge(since, 0, 0.5, 3.2);
    parts.rotor.rotation.z -= dt * live * (1.1 + work * 7);
    const beat = (time * 1.15) % 1;
    if (live > 0.9 && beat < state.beat)
      say("heart", { gain: 0.2 + work * 0.5, rate: 0.9, echo: 0.3 });
    state.beat = beat;
    const kick = Math.exp(-beat * 5);
    point(parts.needle, live * (0.52 + 0.16 * kick + work * 0.36), dt);
    const pull = surge(since, 0, 0.16, 1.1);
    parts.lever.rotation.x = -0.5 + 1.5 * Math.min(1, pull * 1.6);
  },
  /** Charge climbs until the spheres let it go. */
  speed(machine, { live, since, dt, time, say }) {
    const { parts, state } = machine;
    state.next ??= time + 3;
    const span = 5.5,
      due = state.next - time;
    if (live < 0.9) state.next = Math.max(state.next, time + 2);
    else if (due <= 0 || since === 0) {
      state.next = time + span * (0.6 + Math.random() * 0.9);
      state.arc = since === 0 ? 0.9 : 0.12 + Math.random() * 0.2;
      say("arc", { gain: since === 0 ? 0.9 : 0.4, rate: 1.1, echo: 0.5 });
    }
    const lit = crackle(machine, dt, time);
    if (lit) parts.arc.rotation.x = Math.floor(time * 24) * 2.4;
    const charge = clamp(1 - due / span, 0, 1);
    point(parts.needle, live * (0.12 + 0.78 * charge), dt, lit ? 30 : 9);
    parts.crank.rotation.x -= dt * live * (0.5 + 9 * surge(since, 0, 0.3, 2));
  },
  /** The bar sways on its own weight; a hand pays for the rest. */
  rate({ parts, state }, { live, since, dt, time, say }) {
    // Down in a fifth of a second, back up on its springs.
    const press = Math.max(
      surge(since, 0.25, 0.42, 1.5),
      surge(since, 1.55, 1.7, 2.7),
    );
    if (press > 0.96 && !state.struck)
      say("slam", { gain: 0.9, rate: 1.5, echo: 0.5 });
    state.struck = press > 0.96;
    const depth = 0.115 * press,
      sway = live * 0.05 * Math.sin(time * 0.6);
    parts.ram.position.y = MACHINES.rate.parts.ram[2] - depth;
    parts.screw.position.y = parts.ram.position.y;
    parts.screw.rotation.y = 0.24 + sway + press * 3.3;
    const load = live * (0.1 + 0.05 * Math.sin(time * 0.9)) + press * 0.8;
    point(parts.needle, load, dt, 20);
  },
  /** It has no reason to be able to see. */
  focus({ parts, state, root }, { live, since, dt, time, viewer, say }) {
    const lean = 0.192;
    // Eyes do not glide: they jump, and hold.
    if (viewer && live > 0.5) {
      if (time > (state.jump ?? 0)) {
        state.jump = time + 0.12 + Math.random() * 0.5;
        root.worldToLocal(where.copy(viewer.position)).sub(parts.eye.position);
        const away = where.length();
        const watched = away < 14 && where.z > 0.3;
        state.yaw = watched
          ? clamp(Math.atan2(where.x, where.z), -0.62, 0.62)
          : Math.sin(time * 1.7) * 0.4;
        state.pitch = watched
          ? clamp(-Math.atan2(where.y, Math.hypot(where.x, where.z)), -0.4, 0.5)
          : 0.2 + Math.sin(time * 2.9) * 0.15;
        state.wide = watched ? clamp(1.25 - away / 9, 0, 1) : 0;
      }
      if (time > (state.blink ?? 0)) {
        state.blink = time + 3 + Math.random() * 6;
        state.shut = time;
        say("wade", { gain: 0.1, rate: 2.2, echo: 0 });
      }
    }
    gaze.set(state.yaw ?? 0, state.pitch ?? 0.5);
    parts.eye.rotation.order = "YXZ";
    parts.eye.rotation.y = damp(parts.eye.rotation.y, gaze.x, 38, dt);
    parts.eye.rotation.x = damp(parts.eye.rotation.x, gaze.y, 38, dt);
    const blink = Math.max(
      surge(time - (state.shut ?? -9), 0, 0.07, 0.24),
      surge(since, 0, 0.08, 0.5),
      surge(since, 0.6, 0.68, 1.3),
    );
    const open = live * (1 - blink) * (0.58 + 0.42 * (state.wide ?? 0));
    state.open = damp(state.open ?? 0, open, blink ? 45 : 7, dt);
    parts.upper.rotation.x = lean - 0.9 * state.open;
    parts.lower.rotation.set(lean + 0.72 * state.open, 0, Math.PI);
  },
  /** One dose always lies in the tray. The wheel has never been empty. */
  serum({ parts, state }, { since, dt, time, decor, say }) {
    const { wheel, cross, dose } = parts;
    if (since === 0) {
      state.given = (state.given ?? 0) + 1;
      state.tooth = 0;
    }
    // A ratchet: each tooth resists, then lets go at once.
    const t = Math.min(since, 9),
      turned =
        TEETH * clamp((t - DOSE.turns) / (DOSE.stops - DOSE.turns), 0, 1),
      tooth = Math.floor(turned);
    if (tooth > (state.tooth ?? TEETH)) {
      state.tooth = tooth;
      say("gear", { gain: 0.3, rate: 1.5 + 0.12 * tooth, echo: 0.3 });
    }
    const notches =
      (state.given ?? 0) - 1 + (tooth + (turned - tooth) ** 4) / TEETH;
    wheel.rotation.z = (notches * -2 * Math.PI) / CLIPS;
    // Glass on tin: it bounces twice, then lies still.
    const [, , rest] = MACHINES.serum.parts.dose,
      fall = clamp((t - DOSE.falls) / (DOSE.lands - DOSE.falls), 0, 1),
      after = t - DOSE.lands,
      settling = after > 0 ? Math.exp(-after * 8) : 0;
    dose.visible = t < DOSE.taken || fall > 0;
    dose.position.y =
      rest +
      (fall > 0 ? CHUTE * (1 - fall ** 2) : 0) +
      0.014 * settling * Math.abs(Math.sin(after * 21));
    dose.rotation.z = 0.16 * settling * Math.sin(after * 34);
    if (state.down !== after > 0) {
      state.down = after > 0;
      if (state.down && after < 0.5) {
        say("tinkle", { gain: 0.4, rate: 1.35, echo: 0.25 });
        say("knock", { gain: 0.16, rate: 2.1, echo: 0.2 });
      }
    }
    // Its accumulators are old: every now and then the light thinks twice.
    if (time > (state.next ?? 0)) {
      state.next = time + 4 + Math.random() * 9;
      state.fault = 0.12 + Math.random() * 0.3;
    }
    state.fault = Math.max(0, (state.fault ?? 0) - dt);
    const lit =
      state.fault > 0 && Math.sin(time * 61) + Math.sin(time * 37) > 0.1
        ? 0.42
        : 1;
    state.gain = damp(state.gain ?? 1, lit, 38, dt);
    decor.glow(cross, RED, 0.8 * state.gain);
    decor.glow(wheel, AMBER, 1.4 * state.gain);
    decor.glow(dose, AMBER, 0.5);
  },
};

export function updateMachine(world, i, dt, time) {
  const { machine, kind, position, lamp } = i,
    { parts, body, pilot, light } = machine,
    { decor } = world.site,
    seed = (Math.abs(position.x * 7.31 + position.z * 3.17) % 1) + 0.01;
  // `pulse` is set to 1 by whoever uses the machine.
  if (i.pulse) {
    i.pulse = 0;
    machine.since = 0;
  } else machine.since += dt;
  const fed = machine.battery || world.power,
    live = machine.battery
      ? 1
      : world.power
        ? strike(world.powerTime, seed)
        : 0;
  // A worn filament never holds quite still.
  const tremor =
    0.94 + 0.04 * Math.sin(time * 23 + seed * 40) + 0.02 * Math.sin(time * 61);
  const work = surge(machine.since, 0, 0.3, 2.6);
  machine.root = i.root;
  MOTION[kind](machine, {
    live,
    since: machine.since,
    thrown: world.power ? world.powerTime : 0,
    dt,
    time,
    viewer: world.viewer,
    away: world.viewer?.position.distanceTo(position) ?? Infinity,
    use: i,
    calling: world.calling,
    torches: (world.torches ||= []),
    clear: world.site.clear,
    decor,
    quality: world.quality,
    say: (name, how) =>
      world.noises.push({ name, position: position.clone(), ...how }),
    burst: (x, y, z, how) =>
      world.bursts.push({
        point: i.root.localToWorld(new T.Vector3(x, y, z)),
        ...how,
      }),
  });
  const flash = machine.state.flash || 0;
  // A machine whose light is alive says how much of it there is.
  const given = machine.state.gain ?? 1 + work * 0.7;
  machine.level = live * tremor * given + flash * 1.6;
  // What runs on a battery makes no sound.
  machine.hum = machine.battery ? 0 : (machine.state.hum ?? machine.level);
  lamp.intensity = 2.8 * machine.level * machine.dim;
  lamp.color.copy(light).lerp(SPARK, Math.min(1, flash));
  lamp.position.copy(flash ? machine.spark : machine.home);
  const [bulbs, pane] = machine.glow;
  decor.glow(body, light, live * tremor * bulbs * given);
  if (parts.pane) decor.glow(parts.pane, light, live * tremor * pane * given);
  if (parts.arc) decor.glow(parts.arc, SPARK, 9);
  if (!pilot) return;
  decor.glow(
    pilot,
    fed ? READY : PILOT_COLOR,
    fed ? 1.6 : 0.8 + 0.25 * Math.sin(time * 1.7 + seed * 6),
  );
}
