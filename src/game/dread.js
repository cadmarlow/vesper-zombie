import * as T from "three";
import { ENEMIES } from "../config.js";
import { listenFrom } from "../site/audio.js";

const { clamp, lerp } = T.MathUtils;
const between = (a, b) => a + Math.random() * (b - a);
const look = new T.Vector3(),
  toward = new T.Vector3();

/**
 * What a place does by itself: how likely each event is when nothing has
 * happened for a while, and in the middle of a fight.
 */
const COMMON = {
  steps: [3, 0],
  cry: [2.4, 1.2],
  lamps: [2, 2.6],
  torch: [1.1, 1.4],
  feast: [1.4, 0],
  scrape: [1.8, 0.4],
  creak: [1.6, 0],
  groan: [1.4, 0.8],
  thud: [1.6, 0.8],
  whisper: [0.7, 0],
  sob: [1, 0],
};
const HABITS = {
  ward: { ...COMMON, slam: [2.2, 1], knock: [1.6, 0], glass: [0.9, 0.3] },
  abbey: {
    ...COMMON,
    gust: [3, 1.6],
    chain: [1.6, 0.4],
    knock: [0.9, 0],
    grave: [3, 0.8],
  },
};
// The same trick twice in a row stops working.
const MEMORY = 3;

/**
 * The pressure shared by both modes. It has no rule of its own: it decides
 * when a lamp fails, what walks behind the wall and how the wearer reacts.
 */
export class Dread {
  constructor({ run, view, sound }) {
    Object.assign(this, { run, view, sound });
    this.habits = HABITS[run.world.theme];
    this.calm = 0;
    this.next = between(9, 14);
    this.nextDrip = 3;
    this.nextLook = 0;
    this.recent = [];
    this.lastSeen = 0;
    this.lastStartle = -30;
    this.shots = 0;
    this.pending = [];
    this.loss = 0;
    this.nextCrackle = 0;
    this.wave = run.wave;
    this.power = run.world.power;
    this.shut = new Set(run.world.doors.filter((door) => !door.open));
  }
  get place() {
    return this.sound.place;
  }
  /** Something to happen in `seconds`, unless the run ends before. */
  later(seconds, action) {
    this.pending.push({ at: this.run.time + seconds, action });
  }
  update(dt) {
    const { run, view } = this,
      t = run.time,
      { world } = run;
    this.jam(dt, t);
    if (!this.place?.ready) return;
    listenFrom(this.sound.ctx, view.camera);
    // A place without a sky has its ambience recorded from the inside.
    this.place.shelter(world.open ?? 1);
    this.watch(dt, t);
    for (const { name, ...how } of world.noises) this.place.play(name, how);
    this.place.hum(world.hum);
    if (this.pending.length) {
      const due = this.pending.filter((p) => p.at <= t);
      this.pending = this.pending.filter((p) => p.at > t);
      for (const { action } of due) action();
    }
    if (world.thunderAt && t >= world.thunderAt) {
      world.thunderAt = 0;
      this.place.play("thunder", {
        gain: between(0.5, 0.95),
        rate: between(0.82, 1),
        dull: lerp(420, 5000, world.open ?? 1),
        echo: 0.35,
      });
    }
    if (t >= this.nextDrip) {
      this.nextDrip = t + between(1.6, 6.5);
      const at = this.around(2.5, 9);
      if (at)
        this.place.play("drip", {
          position: at.setY(0.1),
          gain: between(0.05, 0.16),
          rate: between(0.75, 1.3),
          echo: 1.1,
        });
    }
    for (const door of this.shut)
      if (door.open) {
        this.shut.delete(door);
        this.opened(door);
      }
    if (world.power !== this.power) {
      this.power = world.power;
      world.site.disturb(2.4);
      for (let i = 0; i < 4; i++) this.later(0.2 + i * 0.5, () => this.spark());
    }
    if (run.wave !== this.wave) {
      this.wave = run.wave;
      this.answer();
    }
    if (t >= this.next) {
      // The longer the quiet, the less the place leaves it alone.
      const quiet = clamp(this.calm / 50, 0, 1);
      this.next = t + lerp(19, 8.5, quiet) * between(0.7, 1.35);
      this.disturb(this.calm > 5 ? 0 : 1);
    }
  }
  /** Follows how long the player has been left alone, and what they face. */
  watch(dt, t) {
    const { run, view } = this,
      p = run.player;
    const threat = run.bodyCamera.threat;
    if (threat < 12 || p.shots !== this.shots || t - p.lastHurt < 4)
      this.calm = 0;
    else this.calm += dt;
    this.shots = p.shots;
    if (t < this.nextLook) return;
    this.nextLook = t + 0.09;
    const eye = view.camera.position;
    view.camera.getWorldDirection(look);
    for (const e of run.enemies) {
      if (e.dead || e.prone || e.model.position.y < -0.3) continue;
      toward.copy(e.model.position).setY(1.4).sub(eye);
      const d = toward.length();
      if (d > 11 || toward.dot(look) < d * 0.74) continue;
      if (!run.world.site.clear(eye, e.model.position)) continue;
      // Nothing for a while, then a body at arm's length.
      if (d < 5.2 && t - this.lastSeen > 6 && t - this.lastStartle > 15)
        this.startle(t, 1 - d / 9);
      this.lastSeen = t;
      break;
    }
  }
  /**
   * Some of them cannot be recorded. The picture breaks up as they come near,
   * and every time the camera loses one it was filming.
   */
  jam(dt, t) {
    const { run, view } = this,
      eye = view.camera.position;
    let near = 0;
    view.camera.getWorldDirection(look);
    for (const e of run.enemies) {
      if (e.dead || ENEMIES[e.type].behavior !== "wraith") continue;
      toward.copy(e.model.position).setY(1.4).sub(eye);
      const d = toward.length(),
        close = clamp(1 - d / 17, 0, 1);
      near = Math.max(near, close);
      if (e.recorded === e.model.visible) continue;
      e.recorded = e.model.visible;
      if (!close || toward.dot(look) < d * 0.6) continue;
      if (!run.world.site.clear(eye, e.model.position)) continue;
      this.loss = Math.max(this.loss, 0.3 + close * 0.6);
      if (t < this.nextCrackle || !this.place?.ready) continue;
      this.nextCrackle = t + 0.4;
      this.place.play("arc", {
        gain: 0.04 + close * 0.08,
        rate: between(1.9, 2.6),
        echo: 0,
      });
    }
    this.loss = T.MathUtils.damp(this.loss, near * near * 0.2, 7, dt);
    view.film.uniforms.loss.value =
      this.loss < 0.01 ? 0 : this.loss * (run.settings.shake ? 1 : 0.4);
  }
  startle(t, force) {
    const { run, sound } = this;
    this.lastStartle = t;
    run.bodyCamera.startle(force);
    this.place.play("gasp", { gain: 0.34 + force * 0.3, echo: 0.1 });
    sound.tone(47, 1.5, 0.16 + force * 0.2, "sine", 26);
  }
  /** Wood that has not moved for years, or boards that come down. */
  opened({ position, site }) {
    const { doors } = this.run.world.site;
    const fallen = doors.get(site)?.door.fallen;
    this.next = this.run.time + between(9, 14);
    this.place.play("creak", {
      position,
      gain: fallen ? 0.6 : 1,
      rate: 0.62,
      echo: 0.7,
    });
    if (fallen)
      this.later(0.62, () =>
        this.place.play("thud", { position, gain: 1, echo: 0.8 }),
      );
    else
      this.place.play("groan", { position, gain: 0.8, rate: 0.9, echo: 0.8 });
    this.later(1.7, () => this.cry(between(16, 28), 1));
  }
  /** Horde and building answer the bell that opens a wave. */
  answer() {
    const { run } = this;
    if (!run.wave || run.world.definition.mission) return;
    run.world.site.disturb(1.1);
    this.next = run.time + between(14, 20);
    for (const seconds of [1.5, 2.3, 3.4])
      this.later(seconds, () => this.cry(between(22, 36), 1.1));
  }
  /** Picks an event the player has not just been through. */
  disturb(fight) {
    const choices = Object.entries(this.habits).filter(
      ([name, odds]) => odds[fight] > 0 && !this.recent.includes(name),
    );
    let draw =
      Math.random() * choices.reduce((sum, [, odds]) => sum + odds[fight], 0);
    const [name] = choices.find(([, odds]) => (draw -= odds[fight]) <= 0) || [];
    if (!name) return;
    this.recent.push(name);
    if (this.recent.length > MEMORY) this.recent.shift();
    this[name]();
  }
  /**
   * A spot on the floor at that distance: out of sight when there is one,
   * behind the player otherwise. Null when the draw finds nothing.
   */
  around(near, far, hidden = false) {
    const { run, view } = this,
      eye = view.camera.position,
      { bounds, site } = run.world;
    view.camera.getWorldDirection(look);
    let behind = null;
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2,
        d = between(near, far);
      const at = new T.Vector3(
        eye.x + Math.cos(a) * d,
        1.3,
        eye.z + Math.sin(a) * d,
      );
      if (Math.abs(at.x) > bounds.x || Math.abs(at.z) > bounds.z) continue;
      if (!hidden || !site.clear(eye, at)) return at;
      if ((at.x - eye.x) * look.x + (at.z - eye.z) * look.z < 0) behind = at;
    }
    return behind;
  }
  /** One sound of the building, from somewhere the player cannot see. */
  heard(name, [near, far], options = {}) {
    const position = this.around(near, far, true);
    if (position) this.place.play(name, { position, echo: 0.8, ...options });
    return position;
  }
  voice(category, position, gain, rate) {
    this.sound.horde?.play(category, { position, gain, rate });
  }

  // ---- events -------------------------------------------------------------
  slam() {
    this.heard("slam", [12, 26], {
      gain: between(0.7, 1),
      rate: between(0.72, 1),
    });
  }
  thud() {
    this.heard("thud", [7, 18], {
      gain: between(0.7, 1),
      rate: between(0.7, 1),
    });
  }
  knock() {
    this.heard("knock", [5, 13], { gain: 0.75, rate: between(0.85, 1.05) });
  }
  creak() {
    this.heard("creak", [4, 11], { gain: 0.42, rate: between(0.7, 1.1) });
  }
  groan() {
    this.heard("groan", [9, 20], { gain: 0.8, rate: between(0.6, 0.95) });
  }
  scrape() {
    this.heard("scrape", [7, 15], { gain: 0.5, rate: between(0.62, 0.95) });
  }
  chain() {
    this.heard("chain", [5, 13], { gain: 0.42, rate: between(0.7, 1) });
  }
  glass() {
    this.heard("glass", [7, 16], { gain: 0.5, rate: between(0.8, 1.05) });
  }
  cry(distance = between(17, 34), gain = 0.95) {
    const at = this.around(distance * 0.85, distance, true);
    if (at) this.voice("scream", at, gain, between(0.56, 0.8));
  }
  sob() {
    const at = this.around(8, 15, true);
    if (!at) return;
    for (let i = 0; i < 3; i++)
      this.later(i * between(1.5, 2.3), () =>
        this.voice("female", at, 0.62, between(0.74, 0.86)),
      );
  }
  feast() {
    const at = this.around(7, 13, true)?.setY(0.4);
    if (!at) return;
    for (let i = 0; i < 5; i++)
      this.later(i * between(0.7, 1.2), () =>
        this.voice("eat", at, 0.9, between(0.78, 0.95)),
      );
  }
  /**
   * Some coffins were buried with a cord tied to a bell, in case the doctor
   * had been wrong. The nearest one rings, stops, then something knocks.
   */
  grave() {
    const { plan } = this.run.world,
      eye = this.view.camera.position;
    const [bell] = plan.props
      .filter((prop) => prop.name === "grave-bell")
      .map((prop) => new T.Vector3(prop.x, 0.9, prop.z))
      .sort((a, b) => a.distanceToSquared(eye) - b.distanceToSquared(eye));
    if (!bell) return;
    const ring = (seconds, gain) =>
      this.later(seconds, () =>
        this.place.play("tinkle", { position: bell, gain, echo: 0.6 }),
      );
    ring(0, 0.5);
    ring(between(2.6, 3.4), 0.8);
    if (Math.random() < 0.6) ring(between(5.2, 6.4), 1);
    this.later(between(7.4, 8.6), () =>
      this.place.play("knock", {
        position: bell.clone().setY(0.1),
        gain: 0.6,
        rate: 0.72,
        dull: 900,
        echo: 0.2,
      }),
    );
  }
  /** Someone walks on the other side, then stops when the player does. */
  steps() {
    const at = this.around(6, 11, true)?.setY(0.1);
    if (!at) return;
    const a = Math.random() * Math.PI * 2,
      count = Math.round(between(5, 10)),
      pace = between(0.44, 0.62);
    for (let i = 0; i < count; i++)
      this.later(i * pace * between(0.94, 1.06), () => {
        at.x += Math.cos(a) * 0.62;
        at.z += Math.sin(a) * 0.62;
        this.voice("step", at.clone(), 1.5, between(0.68, 0.8));
      });
    this.later(count * pace + 0.9, () =>
      this.voice("breath", at.setY(1.4).clone(), 0.9, 0.78),
    );
  }
  /** Right behind the shoulder, and nobody there. */
  whisper() {
    const { camera } = this.view,
      side = Math.random() < 0.5 ? -1 : 1;
    camera.getWorldDirection(look);
    const at = camera.position.clone().addScaledVector(look, -1.1);
    at.x -= look.z * side * 0.9;
    at.z += look.x * side * 0.9;
    this.place.play("whisper", { position: at, gain: 0.3, echo: 0.5 });
  }
  lamps() {
    const { site } = this.run.world,
      seconds = between(0.7, 2.1);
    if (!site.circuits.mains) return this.torch();
    site.disturb(seconds);
    this.spark();
  }
  /** The nearest lamp crackles. */
  spark() {
    const { site } = this.run.world,
      eye = this.view.camera.position;
    const nearest = site.lamps
      .filter((item) => item.circuit === "mains")
      .map(({ lamp }) => lamp.position)
      .sort((a, b) => a.distanceToSquared(eye) - b.distanceToSquared(eye))[0];
    if (nearest)
      this.place.play("arc", {
        position: nearest,
        gain: 0.6,
        echo: 0.4,
      });
  }
  torch() {
    const { bodyCamera } = this.run;
    if (!bodyCamera.lightOn) return;
    bodyCamera.flicker(between(0.25, 0.9));
    this.place.play("arc", { gain: 0.07, rate: 1.7, echo: 0 });
  }
  gust() {
    const { world } = this.run,
      seconds = this.place.play("gust", {
        gain: lerp(0.4, 0.85, world.open ?? 1),
        dull: lerp(700, 9000, world.open ?? 1),
        rate: between(0.85, 1.1),
        echo: 0.2,
      });
    world.site.blow(seconds || 5);
  }
}
