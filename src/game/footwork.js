import * as T from "three";
import { FLAT, footholdAt } from "../ground.js";
import { clamp } from "../logic.js";
import {
  EYES,
  STRIDE,
  TUCK,
  airtime,
  besidePit,
  easeOut,
  gapAhead,
  moveFeet,
  tipOff,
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
/** Where a hand feels for a hold: metres further than the best, to its left. */
const HOLDS = [
  [0, 0.24],
  [0, 0.12],
  [-0.08, 0.2],
  [0.08, 0.2],
  [0, 0],
  [-0.08, 0.05],
];
/** Share of a vault after which the palm is on the stone. */
const PALM = 0.23;
const UP = new T.Vector3(0, 1, 0),
  DOWN = new T.Vector3(0, -1, 0);

/**
 * The legs of the player: walking over uneven ground, jumping, vaulting, and
 * the edge of the graves. The state lives in `run.player`; what the camera
 * makes of it is read from there (`lag`, `fold`, `brink`).
 */
export class Footwork {
  constructor({ run, sound }, { bury }) {
    Object.assign(this, { run, sound, bury });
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
  startVault(to, speed) {
    const p = this.run.player,
      { x, z } = p.position,
      duration = vaultTime(to, this.feet, speed > 5),
      palm = this.lean(to, PALM * duration);
    this.vaults++;
    p.crouched = false;
    p.vault = {
      from: { x, z, feet: this.feet },
      to,
      time: 0,
      duration,
      palm,
      // The body tips over the hand that leans, else one way or the other.
      side: palm || this.vaults % 3 ? 1 : -1,
    };
    p.grounded = false;
    p.vy = 0;
    this.sound.place?.play("cloth", { gain: 0.3, echo: 0.08 });
    this.sound.place?.play("thud", {
      gain: 0.16,
      rate: 1.7,
      delay: palm?.time ?? 0.09,
    });
  }
  /**
   * The support hand on the obstacle, when it is free and finds a hold. It is
   * there after `time`, in seconds.
   */
  lean({ x, z, over, length, hand }, time) {
    const { run } = this,
      { position } = run.player,
      strikes = run.world.site?.strikes;
    if (!strikes || run.reloadTime > 0 || run.meleeTimer > 0) return null;
    if (run.throwTimer > 0 || run.tonic) return null;
    const dx = (x - position.x) / length,
      dz = (z - position.z) / length,
      from = new T.Vector3();
    for (const [further, left] of HOLDS) {
      const s = hand.at + further;
      from.set(
        position.x + dx * s + dz * left,
        over + 0.3,
        position.z + dz * s - dx * left,
      );
      const hold = strikes.cast(from, DOWN, 0.6);
      if (!hold || hold.normal.y < 0.75 || hold.t < 0.08) continue;
      const { point, normal } = hold;
      // Fingers ahead and outwards.
      const heading = new T.Vector3(dx, 0, dz).applyAxisAngle(UP, 0.35);
      return { point, normal, heading, edge: hand.thin, time };
    }
    return null;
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
      { vault } = p;
    vault.time += dt;
    const t = Math.min(1, vault.time / vault.duration),
      pose = vaultPose(vault, t);
    p.position.set(pose.x, EYES + pose.feet, pose.z);
    p.fold = pose.fold * clamp(vault.to.over - vault.from.feet, 0.5, 1.2);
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
    p.leap = null;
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
