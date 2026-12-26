import * as T from "three";
import { FLAT, footholdAt } from "../ground.js";
import { clamp } from "../logic.js";
import {
  EYES,
  RADIUS,
  STRIDE,
  TUCK,
  airtime,
  besidePit,
  closeness,
  easeOut,
  gapAhead,
  landing,
  moveFeet,
  tipOff,
  tuckOver,
  vaultAhead,
  vaultPose,
  vaultTime,
} from "./footing.js";

const GRAVITY = 13,
  RISE = 5;
/** Jumping over an open grave: the most a standing start can give. */
const LEAP = 6.2;
/** Seconds a walker totters at the edge of a grave before going down. */
export const BRINK = 0.62;
/** Seconds after the last step during which the feet can still push off. */
const LATE = 0.13;
/** Whoever has fallen this deep belongs to the grave. */
const TAKEN = 0.3;
/** What somebody who crawls still drags themselves over. */
const DRAG = 0.24;
/** Where a hand feels for a hold, in metres to the left of the body. */
const ASIDE = [0.2, 0.07, 0.32],
  /** And ahead of it, if it has the choice: an arm away once it gets there. */
  AHEAD = 0.8;
/** Nobody bends down to what is no higher than a thigh: one strides over it. */
const LOW = 0.6;
/** How far down a hand feels for a hold, and how far on for its edge. */
const DOWNWARDS = 0.75,
  BEYOND = 0.09;
const UP = new T.Vector3(0, 1, 0),
  DOWN = new T.Vector3(0, -1, 0);

/**
 * The legs of the player: walking over uneven ground, jumping, vaulting, and
 * the edge of the graves. The state lives in `run.player`; what the camera
 * makes of it is read from there (`lag`, `fold`, `brink`).
 */
export class Footwork {
  /**
   * `bury()`: the player went down a grave. `press(palm)`: a hand came down on
   * what they go over, to push on it.
   */
  constructor({ run, sound }, { bury, press }) {
    Object.assign(this, { run, sound, bury, press });
    this.way = { x: 0, z: 0 };
  }
  get ground() {
    return this.run.world.ground ?? FLAT;
  }
  /** Feet above the flat ground of the level. */
  get feet() {
    return this.run.player.position.y - EYES;
  }
  reset() {
    Object.assign(this.run.player, {
      vy: 0,
      grounded: true,
      sprung: null,
      vault: null,
      leap: null,
      lag: 0,
      fold: 0,
      brink: 0,
      grade: 0,
      late: 0,
    });
    this.run.player.floor = 0;
  }
  /** Puts the body down somewhere, on whatever the ground is there. */
  stand(x, z) {
    this.reset();
    const p = this.run.player;
    p.floor = this.ground.height(x, z);
    p.position.set(x, EYES + p.floor, z);
  }
  /** `heading`: where it goes or looks, of unit length; `speed` along it. */
  jump(heading, speed) {
    const p = this.run.player,
      { obstacles } = this.run.world;
    if (p.vault || (!p.grounded && !(p.late > 0))) return false;
    const gap = gapAhead(
      p.position,
      heading,
      this.ground,
      speed > 0.5 ? 1.35 : 0.75,
    );
    const needed = gap && gap / airtime(RISE, GRAVITY);
    if (needed && needed <= LEAP) {
      const v = Math.max(speed, needed);
      p.leap = { x: heading.x * v, z: heading.z * v };
    } else if (p.grounded) {
      const to = vaultAhead(
        p.position,
        heading,
        this.feet,
        obstacles,
        this.ground,
      );
      if (to) {
        this.startVault(to, speed);
        return true;
      }
    }
    /** Where the feet left from, as long as a jump lasts. */
    p.sprung = this.feet;
    p.crouched = false;
    p.vy = RISE;
    p.grounded = false;
    p.late = p.brink = 0;
    this.sound.place?.play("cloth", { gain: 0.16, rate: 1.1, echo: 0.05 });
    return true;
  }
  /** What a jump along `heading` would clear: "gap", "over", or null. */
  ahead(heading, speed) {
    const { position } = this.run.player,
      { ground } = this;
    if (gapAhead(position, heading, ground, speed > 0.5 ? 1.35 : 0.75))
      return "gap";
    const { obstacles } = this.run.world;
    return vaultAhead(position, heading, this.feet, obstacles, ground)
      ? "over"
      : null;
  }
  /**
   * A jump that would end against something: the hands take hold of it on the
   * way. Never of more than what a jump from there goes over.
   */
  catches(vx, vz) {
    const p = this.run.player,
      speed = Math.hypot(vx, vz);
    if (p.grounded || p.leap || (p.sprung ?? null) === null || speed < 0.5)
      return false;
    const { obstacles } = this.run.world,
      heading = { x: vx / speed, z: vz / speed },
      to = vaultAhead(p.position, heading, p.sprung, obstacles, this.ground);
    if (!to) return false;
    // High enough once it gets there: it needs no hand.
    const t = Math.max(0, to.hold.from - RADIUS) / speed,
      feet = this.feet + p.vy * t - (GRAVITY * t * t) / 2;
    if (to.over <= feet + TUCK) return false;
    this.startVault(to, speed);
    return true;
  }
  startVault(to, speed) {
    const p = this.run.player,
      { x, z } = p.position,
      from = { x, z, feet: this.feet },
      duration = vaultTime(to, from.feet, speed > 5),
      palm = this.lean(to);
    this.vaults++;
    p.crouched = false;
    const vault = (p.vault = {
      from,
      to,
      time: 0,
      duration,
      palm,
      tuck: tuckOver(to, from.feet, palm),
      close: closeness(to),
      // The body tips over the hand that leans, else one way or the other.
      side: palm || this.vaults % 3 ? 1 : -1,
    });
    if (palm) {
      const { share, below, ahead } = landing(vault, palm.point);
      Object.assign(palm, { time: share * duration, below, ahead });
    }
    p.grounded = false;
    p.sprung = null;
    p.vy = 0;
    this.sound.place?.play("cloth", { gain: 0.3, echo: 0.08 });
    this.sound.place?.play("thud", {
      gain: 0.16,
      rate: 1.7,
      delay: palm?.time ?? 0.09,
    });
  }
  /**
   * The support hand on what the body goes over: the highest place that it
   * finds on the real stone, or null when it is busy or finds none.
   */
  lean({ x, z, over, length, hold }) {
    const { run } = this,
      { position } = run.player,
      strikes = run.world.site?.strikes;
    if (!strikes || run.reloadTime > 0 || run.meleeTimer > 0) return null;
    if (run.throwTimer > 0 || run.tonic) return null;
    const dx = (x - position.x) / length,
      dz = (z - position.z) / length,
      origin = new T.Vector3();
    const above = (ahead, left) =>
      origin.set(
        position.x + dx * ahead + dz * left,
        over + 0.25,
        position.z + dz * ahead - dx * left,
      );
    const deep = Math.min(hold.depth, 0.8),
      end = hold.from + deep + BEYOND,
      place = new T.Box3();
    for (const left of ASIDE)
      for (const ahead of [hold.from, end])
        place.expandByPoint(above(ahead, left));
    place.min.y -= DOWNWARDS;
    // Up to twenty looks at one place: only through what stands there.
    const near = strikes.around(place.expandByScalar(0.01)),
      feel = (ahead, left) => near.cast(above(ahead, left), DOWN, DOWNWARDS);
    const tries = clamp(Math.ceil(deep / 0.14), 1, 6),
      places = Array.from(
        { length: tries },
        (_, i) => hold.from + (deep * (i + 0.5)) / tries,
      ).sort((a, b) => Math.abs(a - AHEAD) - Math.abs(b - AHEAD));
    let best = null;
    for (const left of ASIDE) {
      for (const ahead of places) {
        const found = feel(ahead, left);
        if (!found || found.t < 0.05 || found.normal.y < 0.6) continue;
        if (found.point.y < (best?.point.y ?? this.feet + LOW) + 0.02) continue;
        best = { ...found, ahead, left };
        // No need to look further than the first good place.
        if (over - found.point.y < 0.05) break;
      }
      if (best && over - best.point.y < 0.12) break;
    }
    if (!best) return null;
    const { point, normal, matter, name, ahead, left } = best;
    // Fingers ahead and outwards, over the edge of what is too thin for a palm.
    const heading = new T.Vector3(dx, 0, dz).applyAxisAngle(UP, 0.35),
      beyond = feel(ahead + BEYOND, left),
      edge = !beyond || point.y - beyond.point.y > 0.06;
    return { point, normal, matter, name, heading, edge };
  }
  /** Struck down over an obstacle or an open grave: beside it, not in it. */
  settle() {
    const { position, vault } = this.run.player,
      pit = this.ground.pitAt(position.x, position.z, 0.05);
    const to =
      vault?.to ||
      (pit && besidePit(pit, position, this.ground, this.run.world.obstacles));
    if (to) this.stand(to.x, to.z);
  }
  updateVault(dt) {
    const p = this.run.player,
      { vault } = p,
      { palm, time } = vault;
    vault.time += dt;
    if (palm && time < palm.time && vault.time >= palm.time) this.press?.(palm);
    const t = Math.min(1, vault.time / vault.duration),
      pose = vaultPose(vault, t);
    p.position.set(pose.x, EYES + pose.feet, pose.z);
    p.fold = pose.fold * vault.tuck;
    p.floor = pose.feet;
    if (t < 1) return;
    p.vault = null;
    p.floor = vault.to.y;
    this.land(vault.to.onto ? 1.5 : 3.4);
  }
  land(speed) {
    const p = this.run.player;
    p.grounded = true;
    p.vy = 0;
    p.sprung = p.leap = null;
    /** Read once by the view model: the weapon dips with the knees. */
    p.landed = speed;
  }
  /**
   * One frame of movement, at (vx, vz) metres a second. Returns what the feet
   * did: "walk", "air", "vault", "brink" or "fall".
   */
  update(dt, vx, vz, { sprinting = false, crawling = false } = {}) {
    const p = this.run.player;
    p.lag = T.MathUtils.damp(p.lag || 0, 0, 13, dt);
    p.late = Math.max(0, (p.late || 0) - dt);
    if (p.vault) {
      this.updateVault(dt);
      return "vault";
    }
    p.fold = T.MathUtils.damp(p.fold || 0, 0, 11, dt);
    if (p.leap && !p.grounded) ({ x: vx, z: vz } = p.leap);
    if (!crawling && this.catches(vx, vz)) return "vault";
    // Going up a heap costs speed, a tall step more than a slope.
    const slow = 1 / (1 + 0.85 * clamp(p.grade || 0, 0, 1.4));
    const { x, z } = p.position;
    moveFeet(
      p.position,
      vx * slow * dt,
      vz * slow * dt,
      this.run.world.obstacles,
      this.feet,
      crawling ? DRAG : p.grounded ? STRIDE : TUCK,
    );
    if (crawling) this.keepOut(x, z);
    const edge = p.grounded && this.holdBrink(dt, x, z, sprinting);
    this.fall(dt, vx, vz, Math.hypot(p.position.x - x, p.position.z - z));
    if (p.grounded) return edge ? "brink" : "walk";
    return this.feet < -0.02 ? "fall" : "air";
  }
  /**
   * The edge of an open grave gives way slowly under a walker, who has time to
   * step back or to jump; nobody running stops in time.
   */
  holdBrink(dt, x, z, sprinting) {
    const p = this.run.player,
      { ground } = this;
    if (!p.brink) p.brink = 0;
    if (!ground.pitAt(p.position.x, p.position.z)) {
      p.brink = Math.max(0, p.brink - dt * 1.4);
      return false;
    }
    if (sprinting || p.brink >= BRINK) {
      p.grounded = false;
      p.vy = 0;
      p.late = LATE;
      p.brink = 0;
      return false;
    }
    if (!p.brink) this.crumble(1);
    p.brink += dt;
    // Along the edge one can still walk.
    const { x: nx, z: nz } = p.position;
    if (!ground.pitAt(nx, z)) p.position.z = z;
    else if (!ground.pitAt(x, nz)) p.position.x = x;
    else {
      p.position.x = x;
      p.position.z = z;
    }
    return true;
  }
  /** Earth running down into the hole. */
  crumble(gain) {
    const { x, z } = this.run.player.position;
    this.sound.place?.play("rubble", { gain: 0.34 * gain, rate: 1.25 });
    this.run.world.bursts?.push({
      point: new T.Vector3(x, 0.05, z),
      power: 0.35 * gain,
    });
  }
  fall(dt, vx, vz, moved) {
    const p = this.run.player,
      { ground } = this,
      { obstacles } = this.run.world,
      feet = this.feet;
    const { x, z } = p.position,
      over = !p.grounded && ground.pitAt(x, z);
    const hold = footholdAt(
      ground,
      obstacles,
      x,
      z,
      feet + (p.grounded ? STRIDE : TUCK),
    );
    if (p.grounded) {
      const rise = hold.height - feet;
      if (rise < -STRIDE) {
        // Nothing under the feet any more.
        p.grounded = false;
        p.vy = 0;
        p.late = LATE;
      } else {
        p.position.y += rise;
        p.lag = clamp(p.lag + rise, -0.7, 0.7);
        p.floor = hold.height;
        p.grade = T.MathUtils.damp(
          p.grade || 0,
          moved > 1e-4 ? clamp(rise / moved, -1, 2) : 0,
          9,
          dt,
        );
        tipOff(p.position, hold.top, vx, vz, dt * 1.7);
      }
    }
    if (p.grounded) {
      easeOut(p.position, obstacles, this.feet, STRIDE, dt * 2.5);
      return;
    }
    p.vy -= dt * GRAVITY;
    p.position.y += p.vy * dt;
    // The mouth of a grave has no floor.
    const floor = over && hold.height < 0.3 ? -Infinity : hold.height;
    if (p.vy <= 0 && this.feet <= floor) {
      const speed = Math.abs(p.vy);
      p.lag = clamp(p.lag + floor - this.feet, -0.4, 0.4);
      p.position.y = EYES + floor;
      p.floor = floor;
      this.land(speed);
      return;
    }
    if (over && this.feet < -TAKEN) {
      this.bury(over);
      return;
    }
    easeOut(p.position, obstacles, this.feet, TUCK, dt * 3);
  }
  /** Pushed by the crowd: against the obstacles, never into a grave. */
  shove(dx, dz) {
    const p = this.run.player,
      { x, z } = p.position;
    moveFeet(
      p.position,
      dx,
      dz,
      this.run.world.obstacles,
      this.feet,
      p.grounded ? STRIDE : TUCK,
    );
    if (p.grounded) this.keepOut(x, z);
  }
  /** Back to (x, z) rather than over the edge of a grave. */
  keepOut(x, z) {
    const { position } = this.run.player;
    if (!this.ground.pitAt(position.x, position.z, 0.02)) return;
    position.x = x;
    position.z = z;
  }
}
Footwork.prototype.vaults = 0;
