import * as T from "three";
import HOLES from "../content/holes.js";
import { MATTERS, RAW, ROUNDS, soundOf } from "../content/impacts.js";
import { between, pick, spread } from "./random.js";

const UP = new T.Vector3(0, 1, 0);
const CUTS = ["scratch-a", "scratch-b"];
/** The middle grey in which bare matter is painted on the holes. */
const PAINTED = 0.46;
const SPARK = [15, 8, 3.2],
  WATER = [0.5, 0.56, 0.58];
/** How far apart two blows still work on the same place, squared. */
const NEAR = 0.045,
  /** What lies behind a wall that came down shows this far around. */
  BARED = 0.03;
/** Places remembered for the blows they took. */
const SPOTS = 24;
/** Holes that go on losing grains at the same time. */
const LEAKS = 14;

const colour = new T.Color();
const colours = new Map();
/** What a surface is made of under its skin: linear colour, and as a hex. */
function rawOf({ name, matter }) {
  const key = RAW[name] === undefined || matter === "brick" ? matter : name;
  let raw = colours.get(key);
  if (!raw) {
    const hex = RAW[key],
      linear =
        hex === undefined ? MATTERS[matter].dust : colour.setHex(hex).toArray();
    raw = {
      linear,
      tint: linear.map((v) => v / PAINTED),
      // The pieces that fly off show as much old skin as fresh break.
      hex:
        hex === undefined
          ? MATTERS[matter].chips?.[1]
          : colour.setHex(hex).multiplyScalar(0.72).getHex(),
    };
    colours.set(key, raw);
  }
  return raw;
}
const drawn = new Map();
/** Every drawing of a matter struck by one cut of round. */
export function drawings(kind, cut) {
  const key = `${kind}-${cut}-`;
  if (!drawn.has(key)) {
    const names = Object.keys(HOLES),
      own = names.filter((name) => name.startsWith(key));
    drawn.set(
      key,
      own.length ? own : names.filter((name) => name.startsWith(`${kind}-`)),
    );
  }
  return drawn.get(key);
}
/** Half extents of a piece of about `size`, as its matter breaks. */
export function cut(kind, size) {
  const s = size * between(0.55, 1.5);
  return kind === "splinter"
    ? [s * 0.22, s * between(1.2, 2.6), s * 0.18]
    : kind === "plate"
      ? [s, s * 0.22, s * between(0.5, 1)]
      : s;
}

/**
 * Rounds in a place: the hole, what flies out of it, what hangs in the air,
 * what is heard. Everything is thrown in the pools of CombatEffects.
 */
export class Impacts {
  constructor(effects) {
    this.effects = effects;
    /** Rounds whose landing point is still to be found. */
    this.queue = [];
    /** Places struck lately: { point, normal, matter, load, down }. */
    this.spots = [];
    /** Fine stuff that goes on falling: { from, color, reach, rate, left }. */
    this.leaks = [];
    this.heard = { blow: -1, ring: -1, fall: -1 };
    this.at = new T.Vector3();
    this.away = new T.Vector3();
  }
  /**
   * A round that no body stopped: marks whatever is drawn on its way.
   * `muzzle()`: where the arc of the wonder weapon starts. `blade`: a cut
   * instead of a hole. `fragment`: one of many, thrown by a blast.
   * `shield`: { t, normal } of a machine, which the level does not hold.
   */
  strike(
    origin,
    direction,
    { round = ROUNDS.vigil, reach = 90, muzzle, shield, blade, fragment } = {},
  ) {
    if (this.queue.length < 48)
      this.queue.push({
        origin: origin.clone(),
        direction: direction.clone(),
        round,
        reach,
        muzzle,
        shield,
        blade,
        fragment,
      });
  }
  land({ origin, direction, round, reach, muzzle, shield, blade, fragment }) {
    const { effects } = this;
    let hit = effects.strikes?.cast(origin, direction, reach);
    if (shield && (!hit || shield.t < hit.t))
      hit = {
        t: shield.t,
        point: origin.clone().addScaledVector(direction, shield.t),
        normal: shield.normal,
        matter: "metal",
        bare: true,
      };
    if (muzzle) {
      effects.discharge.strike(
        muzzle,
        hit?.point || origin.clone().addScaledVector(direction, reach),
      );
      if (hit) effects.plasma(hit.point, hit.normal, hit);
      return;
    }
    if (!hit) return;
    const answer = () =>
        this.answer(hit, direction, { round, blade, fragment }),
      // Even a round takes time: across a nave, its dust comes after its shot.
      flight = hit.t / round.pace;
    if (flight > 0.03 && !blade) effects.after(flight, answer);
    else answer();
  }
  answer(hit, direction, { round = ROUNDS.vigil, blade, fragment } = {}) {
    const { effects } = this,
      { point, normal, thing, bare } = hit;
    if (blade) {
      if (MATTERS[hit.matter].cut !== false && !bare)
        effects.marks.add(pick(CUTS), point, normal, {
          scale: between(0.42, 0.6),
          thing,
        });
      round = { ...round, force: 0.45, hard: 0.6 };
    }
    const spot = blade || bare ? null : this.spot(hit, round.force);
    // The plaster is gone: the round meets the bricks.
    if (spot?.down && spot.matter === "plaster")
      hit = { ...hit, matter: "brick" };
    const traits = MATTERS[hit.matter],
      raw = rawOf(hit),
      facing = Math.min(1, Math.abs(direction.dot(normal))),
      skims = !blade && !!traits.graze && facing < 0.3;
    if (!bare && !blade) {
      this.mark(hit, direction, { round, traits, raw, facing, skims });
      if (spot && !spot.down && spot.load >= (traits.give ?? Infinity))
        this.breach(spot, hit, raw);
    }
    this.at.copy(point).addScaledVector(normal, 0.02);
    // The way the round would have bounced.
    this.away
      .copy(direction)
      .addScaledVector(normal, -2 * direction.dot(normal));
    const blow = { round, traits, raw, normal, facing, fragment };
    this.powder(blow);
    this.pieces(blow);
    const rings = !blade && this.sparks(blow, skims);
    if (!blade && !fragment) this.sound(hit, blow, rings);
  }

  /** A palm that comes down on something: dust jumps off it, crumbs roll away. */
  press(hold) {
    const { effects, at } = this,
      { smoke, chips, share } = effects,
      { cloud, chips: [crumbs = 0, plain] = [] } = MATTERS[hold.matter],
      { linear, hex } = rawOf(hold);
    at.copy(hold.point).addScaledVector(hold.normal, 0.015);
    for (let i = 0; i < 8 * share; i++) {
      const way = between(0, Math.PI * 2),
        speed = between(0.5, 1.7);
      smoke.add(at, {
        vx: Math.cos(way) * speed,
        vy: between(0.1, 0.5),
        vz: Math.sin(way) * speed,
        from: 0.03,
        to: between(0.12, 0.26),
        life: between(0.4, 1),
        alpha: 0.3 * Math.min(1, 0.2 + cloud),
        tint: linear,
        drag: 5,
        rise: -0.1,
        onset: 0.01,
      });
    }
    for (let i = 0; i < Math.min(5, crumbs) * share; i++)
      chips.add(at, spread(0.9), between(0.3, 1.1), spread(0.9), {
        size: cut("plate", 0.004),
        color: hex ?? plain,
        flat: true,
      });
  }

  // ------------------------------------------------------------- the surface
  mark(hit, direction, { round, traits, raw, facing, skims }) {
    if (!traits.holes) return;
    const { point, normal, grain, thing } = hit;
    let size = round.size * between(0.88, 1.14),
      scale = size,
      along = traits.upright ? UP : grain,
      name = pick(drawings(traits.holes, round.cut));
    if (skims) {
      name = pick(drawings(traits.graze, "graze"));
      along = direction;
      size *= 0.8 * round.force ** 0.2;
      scale = [size * between(0.8, 1.1), size * between(0.65, 1.1)];
    } else if (grain) {
      if (Math.random() < 0.5) along = grain.clone().negate();
    } else if (!along && facing < 0.85) {
      // Struck askew, a crater is longer than it is wide.
      along = direction;
      scale = [size, size * (1 + 0.6 * (0.85 - facing))];
    }
    this.effects.holes.add(name, point, normal, {
      scale,
      along,
      turn: along ? spread(0.07) : undefined,
      tone: raw.tint,
      thing,
    });
  }
  /** The place that this blow works on, with what it has taken so far. */
  spot({ point, normal, matter }, force) {
    const { spots } = this;
    let spot = spots.find(
      (s) =>
        s.matter === matter &&
        s.normal.dot(normal) > 0.9 &&
        s.point.distanceToSquared(point) < (s.down ? BARED : NEAR),
    );
    if (!spot) {
      spot = { point: point.clone(), normal: normal.clone(), matter, load: 0 };
      spots.push(spot);
      if (spots.length > SPOTS) spots.shift();
    }
    if (!spot.down) {
      spot.load += force;
      spot.point.lerp(point, force / spot.load);
    }
    return spot;
  }
  /** One blow too many: all that the others loosened comes down at once. */
  breach(spot, { name, matter, normal, thing }, raw) {
    spot.down = true;
    const { effects } = this,
      { share, mobile } = effects,
      wall = Math.abs(normal.y) < 0.4,
      // Only a coat of plaster on a wall hides something else.
      coat = matter === "plaster" && name !== "panels" && wall;
    if (matter === "plaster" && !coat) return;
    effects.holes.add(
      coat ? "plaster-breach-a" : `${MATTERS[matter].holes}-heavy-a`,
      spot.point,
      normal,
      {
        scale: between(0.82, 1.12),
        along: coat ? UP : null,
        turn: coat
          ? (Math.random() < 0.5 ? Math.PI : 0) + spread(0.03)
          : undefined,
        tone: raw.tint,
        thing,
      },
    );
    const at = this.at.copy(spot.point).addScaledVector(normal, 0.05),
      [, , size, kind] = MATTERS[matter].chips,
      reach = coat ? 0.18 : 0.09;
    for (let i = 0; i < (coat ? 34 : 22) * share; i++) {
      // Most of it slides down the wall, some of it is thrown.
      const speed = i % 3 ? between(0.1, 0.8) : between(0.8, 2.6);
      effects.chips.add(
        this.away.set(spread(reach), spread(reach), spread(reach)).add(at),
        normal.x * speed + spread(0.35),
        normal.y * speed + spread(0.4),
        normal.z * speed + spread(0.35),
        {
          size: cut(kind, size * between(0.7, i % 6 ? 2 : 4.4)),
          color: raw.hex,
          flat: kind === "plate",
          bounce: 0.18,
          life: 40,
        },
      );
    }
    for (let i = 0; i < (mobile ? 4 : 9); i++) {
      const speed = between(0.2, 1.5);
      effects.smoke.add(
        this.away.set(spread(reach), spread(reach), spread(reach)).add(at),
        {
          vx: normal.x * speed + spread(0.3),
          vy: normal.y * speed + between(-0.9, 0.2),
          vz: normal.z * speed + spread(0.3),
          from: 0.12,
          to: between(0.5, 1.1),
          life: between(1.6, 3.6),
          alpha: 0.34,
          tint: raw.linear,
          drag: 2.4,
          rise: -0.12,
          onset: 0.04,
        },
      );
    }
    this.trickle(at.clone(), raw, 60, 1.7, reach * 0.8);
    effects.sound?.place?.play("crumble", {
      position: spot.point,
      gain: coat ? 0.8 : 0.6,
      echo: 0.35,
      delay: 0.03,
    });
  }

  // ------------------------------------------------------------------ the air
  powder({ round, traits, raw, normal, fragment }) {
    const { effects, at, away } = this,
      { smoke, drops, mobile, share } = effects,
      push = Math.sqrt(round.force),
      wide = Math.cbrt(round.force),
      { cloud, lift = 1 } = traits;
    // A jet out of the hole, gone in a quarter of a second.
    for (
      let i = 0, n = mobile || fragment ? 1 : round.force > 0.6 ? 4 : 2;
      i < n;
      i++
    ) {
      const speed = between(1.2, 5.2) * push;
      smoke.add(at, {
        vx: (normal.x + away.x * 0.3) * speed + spread(0.5 * push),
        vy: (normal.y * lift + away.y * 0.3) * speed + spread(0.5 * push),
        vz: (normal.z + away.z * 0.3) * speed + spread(0.5 * push),
        from: 0.028 * wide,
        to: between(0.14, 0.36) * wide * (0.45 + 0.55 * cloud),
        life: between(0.28, 0.7),
        alpha: 0.72 * Math.min(1, 0.25 + cloud),
        tint: raw.linear,
        drag: 7,
        rise: -0.35,
        onset: 0.008,
      });
    }
    if (!fragment) {
      // The powder that hangs in the lamp, then what runs down the wall.
      smoke.add(at, {
        vx: normal.x * 0.55 * push + spread(0.1),
        vy: normal.y * 0.55 * push * lift + 0.05,
        vz: normal.z * 0.55 * push + spread(0.1),
        from: 0.08 * wide,
        to: (0.4 + 0.42 * cloud) * wide,
        life: between(1.5, 2.6) * wide,
        alpha: 0.19 * Math.min(1, cloud) * Math.min(1, round.force),
        tint: raw.linear,
        drag: 1.7,
        rise: 0.02,
      });
      if (Math.abs(normal.y) < 0.5 && cloud > 0.4 && round.force > 0.6)
        smoke.add(at, {
          vx: normal.x * 0.14,
          vy: -0.3,
          vz: normal.z * 0.14,
          from: 0.06 * wide,
          to: between(0.24, 0.4) * wide,
          life: between(0.9, 1.7),
          alpha: 0.24 * Math.min(1, cloud),
          tint: raw.linear,
          drag: 1.1,
          rise: -0.55,
          onset: 0.1,
        });
    }
    // Grains, too fast to be more than streaks.
    for (let i = 0; i < traits.grit * round.force ** 0.6 * share; i++) {
      const speed = between(1.4, 6.8) * push;
      drops.add(
        at,
        (normal.x * 0.75 + away.x * 0.4) * speed + spread(speed * 0.42),
        (normal.y * 0.75 * lift + away.y * 0.4) * speed + spread(speed * 0.42),
        (normal.z * 0.75 + away.z * 0.4) * speed + spread(speed * 0.42),
        {
          size: between(0.0011, 0.0034),
          life: between(0.16, 0.6),
          color: raw.linear,
          drag: 3,
        },
      );
    }
    for (let i = 0; i < (traits.drops || 0) * round.force ** 0.8 * share; i++)
      drops.add(
        at,
        spread(0.9 * push),
        between(0.8, 3.4) * push,
        spread(0.9 * push),
        { size: between(0.003, 0.009), life: 1.2, color: WATER },
      );
    // Threads of cloth, light enough to float down.
    for (let i = 0; i < (traits.lint || 0) * share; i++)
      smoke.add(at, {
        vx: normal.x * between(0.3, 1.3) + spread(0.5),
        vy: normal.y * between(0.3, 1.3) + between(0, 0.8),
        vz: normal.z * between(0.3, 1.3) + spread(0.5),
        from: 0.008,
        to: between(0.009, 0.018),
        life: between(2.2, 4.4),
        alpha: 0.85,
        tint: raw.linear,
        drag: 2.6,
        rise: -0.45,
        turn: 3,
        onset: 0.02,
      });
    // Wood goes on smoking where a fast round burnt its way in.
    if (traits.smokes && round.force > 1.5) {
      const from = at.clone();
      for (let i = 0; i < 3; i++)
        effects.after(between(0.12, 0.9), () =>
          smoke.add(from, {
            vx: normal.x * 0.12,
            vy: between(0.1, 0.22),
            vz: normal.z * 0.12,
            from: 0.015,
            to: between(0.1, 0.2),
            life: between(0.9, 1.7),
            alpha: 0.12,
            tint: [0.42, 0.42, 0.41],
            drag: 0.8,
            rise: 0.12,
          }),
        );
    }
  }
  pieces({ round, traits, raw, normal, fragment }) {
    const { chips, share } = this.effects,
      { at, away } = this,
      { lift = 1 } = traits,
      [count = 0, plain, size, kind] = traits.chips || [],
      push = Math.sqrt(round.force),
      large = round.force ** 0.32;
    for (let i = 0; i < count * round.force ** 0.75 * share; i++) {
      const speed = between(0.4, 3.1) * push;
      chips.add(
        at,
        (normal.x + away.x * 0.25) * speed + spread(1.1),
        (normal.y * lift + away.y * 0.25) * speed + spread(1.1) + 0.5,
        (normal.z + away.z * 0.25) * speed + spread(1.1),
        {
          // One piece in seven came off whole.
          size: cut(kind, size * large * (i % 7 === 6 ? between(1.5, 2.6) : 1)),
          color: raw.hex ?? plain,
          flat: kind === "splinter" || kind === "plate",
        },
      );
    }
    if (count && round.force > 0.6 && !fragment)
      this.trickle(at.clone(), raw, 9 * round.force, 0.9, 0.012);
  }
  /** Fine stuff that goes on falling out of a hole after the blow. */
  trickle(from, raw, count, seconds, reach) {
    this.leaks.push({
      from,
      color: raw.linear,
      reach,
      seconds,
      left: seconds,
      owed: 0,
      rate: (2 * count * this.effects.share) / seconds,
    });
    if (this.leaks.length > LEAKS) this.leaks.shift();
  }
  leak(dt) {
    const { leaks, at } = this;
    for (let i = leaks.length - 1; i >= 0; i--) {
      const l = leaks[i];
      // It runs dry, less and less at a time.
      l.owed += l.rate * dt * (l.left / l.seconds);
      for (; l.owed > 1; l.owed--) {
        at.copy(l.from);
        at.x += spread(l.reach);
        at.y += spread(l.reach);
        at.z += spread(l.reach);
        this.effects.drops.add(at, spread(0.1), between(-0.5, 0), spread(0.1), {
          size: between(0.001, 0.0024),
          life: between(0.5, 1),
          color: l.color,
          drag: 0.5,
        });
      }
      if ((l.left -= dt) <= 0) leaks.splice(i, 1);
    }
  }
  /** Returns whether the round left again, in one piece. */
  sparks({ round, traits, normal, facing }, skims) {
    const { sparks, share, time } = this.effects,
      { at, away } = this,
      count =
        (traits.sparks || 0) * (0.2 + 0.8 * round.hard) * round.force ** 0.6;
    for (let i = 0; i < count * share; i++) {
      const speed =
        between(2, 10) * Math.min(1.7, Math.sqrt(round.force) + 0.2);
      sparks.add(
        at,
        (away.x * 0.6 + normal.x * 0.5) * speed + spread(speed * 0.36),
        (away.y * 0.6 + normal.y * 0.5) * speed + spread(speed * 0.36),
        (away.z * 0.6 + normal.z * 0.5) * speed + spread(speed * 0.36),
        {
          size: between(0.0024, 0.0068),
          life: between(0.08, 0.46),
          color: SPARK,
          drag: 1.6,
          bounce: 0.35,
        },
      );
    }
    // Torn steel glows for an instant.
    if (traits.holes === "metal" && round.hard > 0.6)
      sparks.add(at, 0, 0, 0, {
        size: 0.009 * round.force ** 0.4,
        life: 0.3,
        color: SPARK,
        weight: 0,
      });
    const odds =
      (traits.rings || 0) * round.hard * (skims ? 2.4 : 1.2 - facing);
    if (Math.random() > odds || time - this.heard.ring < 0.12) return false;
    this.heard.ring = time;
    const speed = between(24, 48);
    sparks.add(
      at,
      away.x * speed + spread(3),
      away.y * speed + spread(3),
      away.z * speed + spread(3),
      {
        size: between(0.005, 0.008),
        life: between(0.12, 0.3),
        color: SPARK,
        drag: 0.4,
        weight: 3,
        bounce: 0.5,
      },
    );
    return true;
  }

  // --------------------------------------------------------------- the sound
  sound({ point, matter, t = 0 }, { round, traits, raw }, rings) {
    const { effects, heard } = this,
      place = effects.sound?.place,
      now = effects.time;
    if (!place || now - heard.blow < 0.028) return;
    heard.blow = now;
    const { force } = round,
      // From the far end of a nave, it comes a little late.
      delay = Math.max(0, t - 6) / 343;
    place.play("hit-" + soundOf(matter), {
      position: point,
      gain: Math.min(1.1, 0.72 * force ** 0.28),
      rate: between(0.95, 1.06) * force ** -0.13,
      echo: 0.35,
      delay,
    });
    if (rings)
      place.play("ricochet", {
        position: point,
        gain: 0.34 * Math.min(1.3, force ** 0.4),
        rate: between(0.86, 1.18) * force ** -0.06,
        echo: 0.5,
        delay: delay + 0.012,
      });
    if (raw.hex === undefined || force < 0.7 || !traits.chips) return;
    if (now - heard.fall < 0.4) return;
    heard.fall = now;
    place.play("patter", {
      position: effects.under(point),
      gain: 0.3 * Math.min(1.5, force ** 0.5),
      rate: between(0.9, 1.15),
      echo: 0.3,
      delay: delay + between(0.22, 0.4),
    });
  }
  update(dt) {
    this.leak(dt);
    for (let n = this.effects.mobile ? 2 : 4; n && this.queue.length; n--)
      this.land(this.queue.shift());
  }
  dispose() {
    this.queue.length = this.spots.length = this.leaks.length = 0;
  }
}
