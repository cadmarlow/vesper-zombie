import * as T from "three";
import { sortGround } from "../ground-squares.js";
import { clearPath, rng } from "../logic.js";
import { Dust } from "../dust.js";
import { Lamp, LightPool } from "../light-pool.js";
import { DecorSet } from "./decor.js";
import { Glow } from "./glow.js";
import { groundMap, refreshGround } from "./ground.js";
import { buildMarks } from "./marks.js";
import {
  setGlow,
  setGround,
  shellMaterial,
  siteClock,
  siteGlow,
  siteGround,
} from "./material.js";
import { Shell } from "./shell.js";
import { buildSigns } from "./signs.js";
import { Strikes } from "./strike.js";

const { damp } = T.MathUtils;
// How bright a source looks for the light it gives.
const GLARE = { tube: 0.55, flame: 1.7 };
const REAL_LAMPS = 9;
/**
 * Point lights of a WebGL picture. Every pixel pays for each of them, lit or
 * not, and their number cannot change without building all the shaders again.
 */
const LAMPS = 6,
  LAMPS_MOBILE = 4;

/** Brightness over time of a source, 0 to about 1. `s` is its own seed. */
const MOODS = {
  steady: (t, s) =>
    1 + 0.02 * Math.sin(t * 21 + s) + 0.02 * Math.sin(t * 13.8 - s),
  // A worn tube: long calm stretches, then a fit of stutters.
  dying(t, s) {
    const phase = (t + s * 3.1) % (7 + (s % 5));
    if (phase > 1.1) return 0.96 + 0.04 * Math.sin(t * 27 + s);
    return Math.sin(t * 47 + s) + Math.sin(t * 71 + s * 2) > 0.1 ? 0.92 : 0.07;
  },
  // Almost dead: it only strikes now and then.
  stutter(t, s) {
    const phase = (t * 0.83 + s) % 4.7;
    return phase < 0.05 || (phase > 0.17 && phase < 0.24)
      ? 1
      : phase > 0.9 && phase < 1.5
        ? 0.5 + 0.5 * Math.sin(t * 90)
        : 0.015;
  },
  flame: (t, s) =>
    0.82 +
    0.1 * Math.sin(t * 7.3 + s) +
    0.07 * Math.sin(t * 13.1 + s * 1.7) +
    0.06 * Math.sin(t * 23.7 + s * 0.6),
  pulse: (t, s) => 0.62 + 0.38 * Math.sin(t * 2.1 + s),
};

/**
 * A level brought to life from its plan: shell, props, marks, doors, lamps,
 * dust. Both maps are built here and only here, which makes them one game.
 */
export class Site {
  constructor(world, { plan, kit, mobile }) {
    this.world = world;
    this.plan = plan;
    this.random = rng(world.definition.seed * 31 + 7);
    this.ground = groundMap(plan, siteGround.size, world.ground);
    setGround(this.ground);
    this.buildShell();
    this.decor = new DecorSet(world.root, kit, mobile);
    /** Copies, parts and lamps the game wants to find again, by id. */
    this.found = new Map();
    this.swinging = [];
    const bodies = new Map();
    for (const prop of plan.props) {
      const thing = prop.loose
        ? this.decor.part(prop.name, prop)
        : this.decor.add(prop);
      if (!thing) continue;
      bodies.set(prop, thing);
      if (prop.id) this.found.set(prop.id, thing);
      if (prop.swing)
        this.swinging.push({
          group: thing,
          reach: prop.swing,
          // A long rope swings slowly.
          pace: 3.1 / Math.sqrt(1.1 + (prop.drop || 0)),
          seed: this.random() * 20,
          push: 0,
        });
    }
    this.lamps = plan.lamps.map((source) => this.fit(source, bodies));
    this.doors = new Map(plan.doors.map((door) => [door.id, this.hang(door)]));
    this.decor.build();
    /** The level as it is drawn: where a round lands, what a mark covers. */
    this.strikes = new Strikes({
      sheets: this.sheets,
      copies: this.decor.copies,
      loose: this.decor.loose,
      wet: (x, z) => this.underfoot(x, z) === "wet",
    });
    buildMarks(world.root, plan.marks);
    buildSigns(world.root, plan.signs);
    this.pool = new LightPool(
      world.root,
      world.field ? REAL_LAMPS : mobile ? LAMPS_MOBILE : LAMPS,
      world.field,
    );
    for (const { lamp } of this.lamps) this.pool.add(lamp);
    this.glow = new Glow(plan, this.ground, this.lamps, siteGlow.size);
    // Without the metering of the sensor each grain would be a star.
    this.dust = new Dust(world.root, 240, {
      ...plan.dust,
      glow: world.field ? 1 : 0.07,
    });
    /** What each circuit receives, 0 to 1. Lamps follow, each at its pace. */
    this.circuits = { mains: 1, flame: 1, battery: 1 };
    this.struck = -Infinity;
    this.trouble = 0;
    this.time = 0;
    const tall = sortGround(
      plan.solids.filter((s) => s.h >= 2.2 && !s.machine),
    );
    this.clear = (from, to) => clearPath(from, to, tall, 0.02);
  }
  buildShell() {
    const materials = new Map();
    this.sheets = [];
    for (const sheet of new Shell(this.plan).sheets.values()) {
      const geometry = new T.BufferGeometry();
      const set = (name, list, size, bytes = false) =>
        geometry.setAttribute(
          name,
          bytes
            ? new T.BufferAttribute(Uint8Array.from(list), size, true)
            : new T.Float32BufferAttribute(list, size),
        );
      set("position", sheet.position, 3);
      set("normal", sheet.normal, 3);
      set("uv", sheet.uv, 2);
      set("coat", sheet.coat, 4, true);
      set("band", sheet.band, 4, true);
      geometry.setIndex(sheet.index);
      if (!materials.has(sheet.finish))
        materials.set(sheet.finish, shellMaterial(sheet.finish));
      const mesh = new T.Mesh(geometry, materials.get(sheet.finish));
      mesh.name = "shell-" + sheet.finish;
      mesh.castShadow = mesh.receiveShadow = true;
      this.world.root.add(mesh);
      this.sheets.push({
        finish: sheet.finish,
        position: geometry.attributes.position.array,
        normal: geometry.attributes.normal.array,
        uv: geometry.attributes.uv.array,
        index: geometry.index.array,
      });
    }
  }
  /** A source, the fixture that carries it and the light it sends. */
  fit(source, bodies) {
    const { x, y, z, fixture, color, power, reach, mood, circuit } = source;
    const copy = fixture
      ? this.decor.add({
          name: fixture,
          x: source.fx ?? x,
          y: source.fy ?? y,
          z: source.fz ?? z,
          yaw: source.yaw,
          scale: source.scale ?? 1,
        })
      : bodies.get(source.body);
    const lamp = new Lamp(x, y, z, {
      color,
      intensity: 0,
      distance: reach,
      decay: source.decay ?? 1.7,
      halo: source.halo ?? 0.02,
      shaded: /^(lamp-tube|op-lamp)/.test(fixture),
    });
    const item = {
      lamp,
      copy,
      source,
      power,
      circuit,
      mood: MOODS[mood] || MOODS.steady,
      seed: this.random() * 40,
      delay: source.delay ?? 0,
      /** Set by the game to take a lamp off its circuit, 0 to 1. */
      forced: null,
      level: 0,
      shine: 0,
      glare: GLARE[circuit === "flame" ? "flame" : "tube"],
    };
    if (copy) this.decor.light(copy);
    if (source.id) this.found.set(source.id, item);
    return item;
  }
  /** Feeds a circuit, 0 to 1. Mains lamps strike one after the other. */
  feed(circuit, level) {
    if (level > 0 && !this.circuits[circuit]) this.struck = this.time;
    this.circuits[circuit] = level;
  }
  current({ forced, circuit, delay, seed }, t) {
    if (forced !== null) return forced;
    const level = this.circuits[circuit] ?? 0;
    if (circuit !== "mains" || !level) return level;
    const age = t - this.struck - delay;
    if (age < 0) return 0;
    if (age > 0.9) return level;
    return Math.sin(age * 71 + seed) > 0.4 - age ? level : 0.05;
  }
  hang(door) {
    const leaves = door.leaves.map(([name, x, z, yaw, swing]) => ({
      group: this.decor.part(name, { x, z, yaw }),
      yaw,
      swing,
    }));
    return { door, leaves, open: false, age: 0 };
  }
  /** Lets bodies and light through. `now`: already open when the run loads. */
  openDoor(id, now = false) {
    const item = this.doors.get(id);
    if (!item || item.open) return;
    item.open = true;
    item.age = now ? 60 : 0;
    const { solid } = item.door;
    solid.active = false;
    this.reshape(solid);
  }
  /** A tall obstacle came or went: redraw what light sees of it. */
  reshape(solid) {
    refreshGround(this.ground, this.plan.solids, solid);
    setGround(this.ground);
    this.glow.refresh(this.ground, solid);
    if (this.world.moon) this.world.moon.shadow.needsUpdate = true;
  }
  moveDoors(dt) {
    for (const { door, leaves, open, age } of this.doors.values()) {
      if (!open || age > 60) continue;
      const item = this.doors.get(door.id);
      item.age += dt;
      const t = item.age;
      for (const { group, yaw, swing } of leaves)
        if (door.fallen) {
          // Boards let go at the top, hit the floor and bounce once.
          const fall = Math.min(1, (t / 0.62) ** 2),
            bounce =
              t > 0.62 ? Math.max(0, Math.sin((t - 0.62) * 13)) * 0.09 : 0;
          group.rotation.x =
            (Math.PI / 2 - 0.03) * fall - bounce * Math.exp(-(t - 0.62) * 5);
          group.position.y = 0.05 * fall;
        } else
          group.rotation.y =
            yaw + swing * (1 - Math.exp(-t * 2.7) * Math.cos(t * 2.9));
      if (t > 6) item.age = 61;
    }
  }
  /** What a boot lands on: "wet", "earth" or "hard". */
  underfoot(x, z) {
    const { data, size, cell, x: x1, z: z1 } = this.ground,
      column = Math.floor((x - x1) / cell),
      row = Math.floor((z - z1) / cell);
    if (data[(row * size + column) * 4 + 1] > 140) return "wet";
    return this.soil(x, z) ? "earth" : "hard";
  }
  /** Bare ground, that can be dug: not a floor. */
  soil(x, z) {
    return !!this.plan.roomAt(x, z)?.terrain;
  }
  /** Raised by the game: every mains lamp misbehaves for a while. */
  disturb(seconds) {
    this.trouble = Math.max(this.trouble, this.time + seconds);
  }
  /** A gust: flames lie down, whatever hangs starts to swing. */
  blow(seconds) {
    this.gust = { at: this.time, seconds };
    for (const s of this.swinging) s.push = s.reach * 1.6 + 0.02;
  }
  update(dt, t) {
    this.time = t;
    siteClock.value = t;
    const { world, gust } = this,
      shaken = t < this.trouble;
    const wind =
      gust && t < gust.at + gust.seconds
        ? Math.sin((Math.PI * (t - gust.at)) / gust.seconds) ** 2
        : 0;
    for (const item of this.lamps) {
      const { lamp, seed, circuit } = item;
      const fed = this.current(item, t);
      item.level = damp(item.level, fed, fed > item.level ? 9 : 14, dt);
      let level = item.level * Math.max(0, item.mood(t, seed));
      if (shaken && circuit === "mains")
        level *=
          Math.sin(t * 53 + seed) + Math.sin(t * 31 + seed * 2) > 0.35
            ? 1
            : 0.04;
      if (wind && circuit === "flame")
        level *= 1 - wind * (0.5 + 0.4 * Math.sin(t * 17 + seed * 3));
      item.shine = level;
      lamp.intensity = item.power * level;
      if (item.copy)
        this.decor.glow(item.copy, lamp.color, level * item.power * item.glare);
    }
    this.moveDoors(dt);
    for (const s of this.swinging) {
      s.push = damp(s.push, 0, 0.35, dt);
      const reach = s.reach + s.push,
        a = t * s.pace + s.seed;
      s.group.rotation.x =
        reach * Math.sin(a) + reach * 0.3 * Math.sin(a * 0.37);
      s.group.rotation.z = reach * 0.7 * Math.sin(a * 0.93 + 1.3);
    }
    if (this.glow.update(dt, (i) => this.lamps[i].shine)) setGlow(this.glow);
    const eye = world.viewer?.position;
    if (!eye) return;
    this.pool.update(eye, dt, this.clear);
    world.air.halos = this.pool.halos;
    if (world.torch)
      this.dust.update(
        dt,
        t,
        world.viewer,
        world.torch,
        this.pool.slots.filter((s) => s.lamp?.sight).map((s) => s.light),
      );
  }
  setQuality(quality, mobile) {
    const low = quality === "low" || mobile;
    this.pool.limit(
      low ? LAMPS_MOBILE : quality === "medium" ? LAMPS : REAL_LAMPS,
    );
    this.dust.limit(low ? 70 : quality === "medium" ? 140 : 240);
  }
  dispose() {
    this.pool?.dispose();
    this.dust?.dispose();
  }
}
