import * as T from "three";
import { Clouds } from "./effects/clouds.js";
import { Debris } from "./effects/debris.js";
import { between, pick, spread } from "./effects/random.js";
import { sprayTexture } from "./effects/textures.js";

const UP = new T.Vector3(0, 1, 0),
  DOWN = new T.Vector3(0, -1, 0);
// Old blood: it only looks red where the lamp goes through it.
const MIST = [0.085, 0.0045, 0.004],
  DROP = [0.12, 0.004, 0.004],
  FLESH = 0x4a0b0a,
  BONE = 0xa99a7c;
const FLOOR = ["splat-a", "splat-b"],
  WALL = ["splat-a", "splat-b", "splat-c", "splat-d"],
  POOL = ["wet-a", "wet-b"],
  DRAG = ["smear-a", "smear-b", "smear-c"],
  RUN = ["drip-a", "drip-b", "drip-c"];

/**
 * Blood of a wound: spray leaving on the far side, a little coming back,
 * droplets that fall and stain, and what lands on the wall behind. Fixed
 * pools, whatever the number of hits.
 */
export class BloodEffects {
  /** `effects`: the CombatEffects whose droplets and marks it shares. */
  constructor(effects, mobile) {
    this.effects = effects;
    this.mobile = mobile;
    this.bursts = this.headBursts = this.stains = 0;
    this.spray = new Clouds(effects.root, mobile ? 14 : 34, sprayTexture());
    this.bits = new Debris(effects.root, mobile ? 26 : 70, {
      floor: (p) => effects.floorAt(p),
      material: new T.MeshStandardMaterial({ roughness: 0.34 }),
      onLand: ({ p, size }) => {
        if (Math.random() < 0.5)
          this.stain(p, UP, 0.07 + size.length() * between(3, 7));
      },
    });
    this.direction = new T.Vector3();
    this.point = new T.Vector3();
  }
  /**
   * `headKill` counts a head burst; `gore` (default: the same) sizes the
   * spray, so torn limbs spray like a head without counting as one.
   */
  hit(position, direction, headKill = false, gore = headKill) {
    const { effects, mobile, spray, bits } = this;
    const d = this.direction.copy(direction);
    if (d.lengthSq() < 1e-6) d.set(0, 0, -1);
    d.normalize();
    this.bursts++;
    if (headKill) this.headBursts++;
    const share = mobile ? 0.45 : 1;
    // Thrown forward by the round, in a widening cone.
    for (let i = 0; i < (gore ? 5 : 2) * (mobile ? 0.6 : 1); i++) {
      const speed = (gore ? 3.4 : 2.3) * between(0.35, 1.2),
        wide = gore ? 1.1 : 0.45;
      spray.add(position, {
        vx: d.x * speed + spread(wide),
        vy: d.y * speed + spread(wide) + (gore ? 0.7 : 0.2),
        vz: d.z * speed + spread(wide),
        from: gore ? 0.13 : 0.06,
        to: (gore ? 0.85 : 0.42) * between(0.75, 1.25),
        life: (gore ? 0.62 : 0.36) * between(0.8, 1.3),
        alpha: gore ? 0.95 : 0.85,
        tint: MIST,
        drag: 5.5,
        rise: -1.6,
        onset: 0.01,
      });
    }
    // The wound itself coughs back toward the shooter.
    spray.add(position, {
      vx: -d.x * 0.8 + spread(0.2),
      vy: -d.y * 0.8 + 0.25,
      vz: -d.z * 0.8 + spread(0.2),
      from: 0.05,
      to: gore ? 0.42 : 0.22,
      life: 0.26,
      alpha: 0.8,
      tint: MIST,
      drag: 7,
      rise: -1,
      onset: 0.01,
    });
    const count = Math.round((gore ? 64 : 18) * share);
    for (let i = 0; i < count; i++) {
      const back = i % 5 === 4,
        speed = (back ? -1.5 : gore ? 4.2 : 3) * between(0.25, 1.35),
        wide = (gore ? 1.7 : 0.8) * (back ? 0.6 : 1);
      effects.drops.add(
        position,
        d.x * speed + spread(wide),
        d.y * speed + spread(wide) + between(0.1, gore ? 2.1 : 1.1),
        d.z * speed + spread(wide),
        {
          size: 0.0022 + 0.0042 * Math.random() ** 3 * (gore ? 1.6 : 1),
          life: 1.6,
          color: DROP,
          drag: 0.9,
          mark: i % (gore ? 7 : 5) === 0 ? between(0.05, gore ? 0.2 : 0.12) : 0,
        },
      );
    }
    if (gore)
      for (let i = 0; i < 13 * share; i++) {
        const bone = i % 4 === 3,
          speed = between(0.5, 3.4);
        bits.add(
          position,
          d.x * speed + spread(1.3),
          between(0.4, 3),
          d.z * speed + spread(1.3),
          {
            size: bone ? between(0.004, 0.009) : between(0.006, 0.019),
            color: bone ? BONE : FLESH,
            bounce: 0.12,
            life: 40,
          },
        );
      }
    this.project(position, d, gore);
  }
  /** What reaches the wall behind, and the floor under it. */
  project(position, direction, gore) {
    const { strikes } = this.effects;
    if (!strikes) return;
    const reach = gore ? 3.6 : 2,
      hit = strikes.cast(position, direction, reach);
    if (hit) {
      // Close behind: dense and small. Farther: thin and wide.
      const wide = (gore ? 0.55 : 0.28) + hit.t * (gore ? 0.2 : 0.13);
      this.mark(pick(WALL), hit, wide);
      if (Math.abs(hit.normal.y) < 0.4 && (gore || Math.random() < 0.35)) {
        const scale = gore ? between(0.6, 0.95) : between(0.3, 0.55);
        // The cell hangs from its top: the run starts in the stain.
        this.point.copy(hit.point).y -= 0.52 * scale;
        this.effects.marks.add(pick(RUN), this.point, hit.normal, {
          scale,
          turn: 0,
          thing: hit.thing,
        });
      }
    }
    if (hit?.normal.y > 0.5 || Math.random() < (gore ? 0 : 0.5)) return;
    const slope = this.point
      .set(direction.x, -between(0.7, 1.6), direction.z)
      .normalize();
    const floor = strikes.cast(position, slope, 3.2);
    if (floor && floor.normal.y > 0.5)
      this.mark(pick(FLOOR), floor, gore ? between(0.7, 1.05) : 0.4);
  }
  /** `wide`: size of the mark in metres, whatever the cell's own. */
  mark(name, { point, normal, thing = null }, wide, options) {
    const added = this.effects.marks.add(name, point, normal, {
      scale: wide / 0.85,
      thing,
      ...options,
    });
    if (added) this.stains++;
    return added;
  }
  /** A stain at a known place: under a cut, a drop, a bit of flesh. */
  stain(position, normal = UP, size = 0.4) {
    this.point.copy(position);
    if (normal.y > 0.9) this.point.y = this.ground(position);
    return this.mark(pick(FLOOR), { point: this.point, normal }, size * 1.3);
  }
  /** What somebody who drags themselves leaves behind, along `yaw`. */
  trail(position, yaw) {
    this.point.copy(position);
    this.point.y = this.ground(position);
    return this.effects.marks.add(pick(DRAG), this.point, UP, {
      scale: between(0.36, 0.46),
      turn: yaw + spread(0.16),
      depth: 0.09,
    });
  }
  /** Blood leaving a body for good: it spreads for a while. */
  pool(position, size) {
    this.point.copy(position).y = this.ground(position);
    return this.mark(pick(POOL), { point: this.point, normal: UP }, size, {
      grow: between(6, 9),
      depth: 0.05,
    });
  }
  ground({ x, y, z }) {
    const hit = this.effects.strikes?.cast(
      this.point.set(x, y + 0.25, z),
      DOWN,
      1.2,
    );
    const level = hit ? hit.point.y : 0;
    this.point.set(x, level, z);
    return level;
  }
  update(dt, camera, light) {
    this.spray.update(dt, camera, light);
    this.bits.update(dt);
  }
}
