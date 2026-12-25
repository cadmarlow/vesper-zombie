import * as T from "three";
import { BloodEffects } from "./blood-effects.js";
import { Beams } from "./effects/beams.js";
import { caseGeometry, hullGeometry } from "./effects/cartridges.js";
import { Clouds } from "./effects/clouds.js";
import { Debris } from "./effects/debris.js";
import { Discharge } from "./effects/discharge.js";
import { Incident } from "./effects/incident.js";
import { Marks } from "./effects/marks.js";
import { between, pick, spread } from "./effects/random.js";
import { Streaks } from "./effects/streaks.js";
import { puffTexture } from "./effects/textures.js";

const UP = new T.Vector3(0, 1, 0),
  DOWN = new T.Vector3(0, -1, 0);
const CUTS = ["scratch-a", "scratch-b"];
const SPARK = [15, 8, 3.2],
  PLASMA = [0.6, 9, 7.6],
  ELECTRIC = [5, 9, 16],
  BILE = [0.075, 0.066, 0.02],
  BILE_MIST = [0.16, 0.155, 0.075];

/**
 * What each matter answers to a round. `marks`: cells of the decal atlas.
 * `cut`: false where a blade leaves nothing. `dust`: colour of its powder, `cloud`: how much of it. `chips`: how many
 * pieces, their colour, their half size, their cut.
 */
const REPLIES = {
  plaster: {
    marks: ["bullet-a", "bullet-b"],
    dust: [0.56, 0.51, 0.43],
    cloud: 1,
    chips: [9, 0x8f8470, 0.0065, "plate"],
  },
  ceramic: {
    marks: ["shard-a", "shard-b"],
    dust: [0.52, 0.49, 0.42],
    cloud: 0.7,
    chips: [9, 0x99957f, 0.0075, "plate"],
    sparks: 1,
  },
  stone: {
    marks: ["spall-a", "spall-b"],
    dust: [0.46, 0.43, 0.38],
    cloud: 0.85,
    chips: [8, 0x6f6a5b, 0.0075],
    sparks: 4,
  },
  metal: {
    marks: ["dent-a", "dent-b"],
    dust: [0.35, 0.34, 0.32],
    cloud: 0.24,
    chips: [1, 0x55524c, 0.005, "plate"],
    sparks: 15,
  },
  wood: {
    marks: ["splinter-a", "splinter-b"],
    // The cells tear along a vertical grain.
    upright: true,
    dust: [0.5, 0.4, 0.28],
    cloud: 0.55,
    chips: [9, 0x8f6c46, 0.0085, "splinter"],
  },
  cloth: { marks: ["fray-a"], dust: [0.5, 0.47, 0.42], cloud: 0.35 },
  earth: {
    marks: ["churn-a"],
    scale: 0.13,
    dust: [0.17, 0.13, 0.09],
    cloud: 0.8,
    chips: [10, 0x2e241a, 0.011],
  },
  water: { dust: [0.5, 0.55, 0.58], cloud: 0.4, drops: 22, cut: false },
  flesh: {
    marks: ["splat-b"],
    scale: 0.32,
    dust: [0.3, 0.02, 0.018],
    cloud: 0.3,
    chips: [3, 0x4a0d0c, 0.007],
  },
  glass: {
    marks: ["star-a"],
    dust: [0.6, 0.65, 0.65],
    cloud: 0.3,
    chips: [10, 0xaab8b6, 0.009, "plate"],
  },
};
/** Half extents of a piece of about `size`, as its matter breaks. */
const cut = (kind, size) => {
  const s = size * between(0.55, 1.5);
  return kind === "splinter"
    ? [s * 0.22, s * between(1.2, 2.6), s * 0.18]
    : kind === "plate"
      ? [s, s * 0.22, s * between(0.5, 1)]
      : s;
};

/**
 * Everything a fight throws in the air and leaves on the level. Pools of a
 * fixed size: automatic fire recycles slots and allocates nothing on the GPU.
 */
export class CombatEffects {
  constructor({ view, world, sound = null, mobile = false }) {
    this.view = view;
    this.world = world;
    this.sound = sound;
    this.mobile = mobile;
    this.share = mobile ? 0.45 : 1;
    this.strikes = world?.site?.strikes ?? null;
    this.root = new T.Group();
    this.root.name = "combat-effects";
    view.scene.add(this.root);
    const { root } = this,
      floor = (p) => this.floorAt(p);
    this.light = new Incident(!!view.gpu);
    // Fire is measured for a lens that closes in front of it (WebGPU).
    this.heat = view.gpu ? 1 : 0.3;
    this.marks = new Marks(root, this.strikes, mobile ? 1500 : 4500);
    this.smoke = new Clouds(root, mobile ? 40 : 110, puffTexture());
    this.sparks = new Streaks(root, mobile ? 70 : 180, {
      burning: true,
      floor,
    });
    this.drops = new Streaks(root, mobile ? 110 : 280, {
      floor,
      onLand: (p, v, size) => this.blood.stain(p, UP, size),
    });
    this.chips = new Debris(root, mobile ? 90 : 240, {
      floor,
      material: new T.MeshStandardMaterial({ roughness: 0.92 }),
    });
    this.brass = new Debris(root, mobile ? 14 : 44, {
      floor,
      geometry: caseGeometry(),
      material: new T.MeshStandardMaterial({ metalness: 1, roughness: 0.34 }),
    });
    this.hulls = new Debris(root, mobile ? 8 : 20, {
      floor,
      geometry: hullGeometry(),
      material: new T.MeshStandardMaterial({
        roughness: 0.45,
        vertexColors: true,
      }),
    });
    this.beams = new Beams(root, mobile ? 60 : 180);
    this.discharge = new Discharge(
      this.beams,
      (wait, act) => this.after(wait, act),
      { mobile, heat: this.heat },
    );
    this.blood = new BloodEffects(this, mobile);
    /** Rounds whose landing point is still to be found. */
    this.queue = [];
    /** Things that happen a little after a blast. */
    this.later = [];
    this.time = 0;
    this.heard = -1;
    this.flare = null;
    this.muzzle = view.flash && {
      color: view.flash.color.clone(),
      distance: view.flash.distance,
    };
    this.at = new T.Vector3();
    this.way = new T.Vector3();
  }

  /** What a bit in the air comes down on: a heap, or the bottom of a grave. */
  floorAt({ x, y, z }) {
    const ground = this.world?.ground;
    if (!ground) return 0;
    // Below the ground it is inside a grave, or in the earth of its sides.
    const pit = ground.pitAt(x, z, y < -0.05 ? 0.3 : 0);
    return pit ? -pit.depth : ground.height(x, z);
  }

  // ------------------------------------------------------------------ rounds
  /**
   * A round that no body stopped: marks whatever is drawn on its way.
   * `muzzle()`: where the arc of the wonder weapon starts. `blade`: a cut
   * instead of a hole. `fragment`: one of many, thrown by a blast.
   * `shield`: { t, normal } of a machine, which the level does not hold.
   */
  strike(origin, direction, { reach = 90, power = 1, ...how } = {}) {
    if (this.queue.length < 48)
      this.queue.push({
        origin: origin.clone(),
        direction: direction.clone(),
        reach,
        power,
        ...how,
      });
  }
  land({ origin, direction, reach, power, muzzle, shield, ...how }) {
    let hit = this.strikes?.cast(origin, direction, reach);
    if (shield && (!hit || shield.t < hit.t))
      hit = {
        t: shield.t,
        point: origin.clone().addScaledVector(direction, shield.t),
        normal: shield.normal,
        matter: "metal",
        bare: true,
      };
    if (muzzle)
      this.discharge.strike(
        muzzle,
        hit?.point || origin.clone().addScaledVector(direction, reach),
      );
    if (!hit) return;
    if (muzzle) this.plasma(hit.point, hit.normal, hit);
    else this.answer(hit, direction, power, how);
  }
  answer(hit, direction, power, { blade, fragment }) {
    const { point, normal, matter, thing, bare } = hit,
      { share, smoke, sparks, chips } = this,
      reply = REPLIES[matter];
    if (blade) {
      if (reply.cut !== false && !bare)
        this.marks.add(pick(CUTS), point, normal, {
          scale: between(0.42, 0.6),
          thing,
        });
    } else if (reply.marks && !bare)
      this.marks.add(pick(reply.marks), point, normal, {
        scale: (reply.scale ?? 1) * between(0.85, 1.2) * (0.6 + 0.4 * power),
        turn: reply.upright ? spread(0.07) : undefined,
        thing,
      });
    const at = this.at.copy(point).addScaledVector(normal, 0.03),
      { dust } = reply,
      cloud = reply.cloud * power;
    // A jet out of the hole, then the powder that hangs in the lamp.
    for (let i = 0; i < (this.mobile || fragment ? 1 : 3); i++) {
      const speed = between(0.7, 2.4);
      smoke.add(at, {
        vx: normal.x * speed + spread(0.4),
        vy: normal.y * speed + spread(0.4),
        vz: normal.z * speed + spread(0.4),
        from: 0.035,
        to: between(0.2, 0.42) * (0.5 + 0.5 * cloud),
        life: between(0.4, 0.85),
        alpha: 0.55 * Math.min(1, cloud),
        tint: dust,
        drag: 4.5,
        rise: -0.2,
        onset: 0.012,
      });
    }
    if (!fragment)
      smoke.add(at, {
        vx: normal.x * 0.4 + spread(0.08),
        vy: normal.y * 0.4 + 0.05,
        vz: normal.z * 0.4 + spread(0.08),
        from: 0.09,
        to: 0.45 + 0.4 * cloud,
        life: between(1.4, 2.4),
        alpha: 0.17 * Math.min(1, cloud),
        tint: dust,
        drag: 1.6,
        rise: 0.02,
      });
    const [count = 0, color, size, kind] = reply.chips || [];
    for (let i = 0; i < count * share * power; i++) {
      const speed = between(0.5, 3.2);
      chips.add(
        at,
        normal.x * speed + spread(1.1),
        normal.y * speed + spread(1.1) + 0.5,
        normal.z * speed + spread(1.1),
        { size: cut(kind, size), color, flat: kind === "splinter" },
      );
    }
    // Sparks leave along the path the round would have bounced on.
    const away = this.way
      .copy(direction)
      .addScaledVector(normal, -2 * direction.dot(normal));
    for (let i = 0; i < (reply.sparks || 0) * share; i++) {
      const speed = between(2, 9.5);
      sparks.add(
        at,
        (away.x * 0.6 + normal.x * 0.5) * speed + spread(speed * 0.34),
        (away.y * 0.6 + normal.y * 0.5) * speed + spread(speed * 0.34),
        (away.z * 0.6 + normal.z * 0.5) * speed + spread(speed * 0.34),
        {
          size: between(0.003, 0.007),
          life: between(0.09, 0.42),
          color: SPARK,
          drag: 1.6,
          bounce: 0.35,
        },
      );
    }
    for (let i = 0; i < (reply.drops || 0) * share; i++)
      this.drops.add(at, spread(1.1), between(0.8, 3.4), spread(1.1), {
        size: between(0.003, 0.008),
        life: 1.2,
        color: [0.5, 0.56, 0.58],
      });
    if (!blade && !fragment && this.time - this.heard > 0.028) {
      this.heard = this.time;
      this.sound?.place?.play("hit-" + matter, {
        position: point,
        gain: 0.7 * power,
        echo: 0.35,
      });
    }
  }
  /** Where the wonder weapon burns: teal vapour and a scorched ring. */
  plasma(point, normal, hit = null) {
    const at = this.at.copy(point).addScaledVector(normal, 0.05);
    this.discharge.crawl(point, normal, hit ? 0.5 : 0.42, !!hit);
    if (hit && !hit.bare)
      this.marks.add("burn-a", point, normal, {
        scale: between(0.24, 0.34),
        thing: hit.thing,
      });
    for (let i = 0; i < 22 * this.share; i++) {
      const speed = between(1, 5.5);
      this.sparks.add(
        at,
        normal.x * speed + spread(2.4),
        normal.y * speed + spread(2.4),
        normal.z * speed + spread(2.4),
        {
          size: between(0.004, 0.009),
          life: between(0.12, 0.5),
          color: PLASMA,
          drag: 3,
          weight: 4,
          bounce: 0.3,
        },
      );
    }
    for (let i = 0; i < (this.mobile ? 2 : 4); i++)
      this.smoke.add(at, {
        vx: normal.x * 0.8 + spread(0.5),
        vy: normal.y * 0.8 + spread(0.5),
        vz: normal.z * 0.8 + spread(0.5),
        from: 0.09,
        to: between(0.45, 0.8),
        life: between(0.5, 1.1),
        alpha: 0.5,
        tint: [0.3, 0.36, 0.35],
        drag: 4,
        rise: 0.35,
        onset: 0.01,
        fire: [0.15, 3.6, 3].map((v) => v * this.heat),
        burn: 0.24,
      });
    // Away from the wall, or the light would burn a disc into the picture.
    this.shine(this.way.copy(point).addScaledVector(normal, 0.45), {
      color: [0.25, 1, 0.88],
      power: 26 * this.heat,
      reach: 7,
      life: 0.2,
    });
  }
  /**
   * Smoke blown out of the barrel along `way`. A volley must leave a veil
   * hanging in the beam, never a ball in front of the sights: the shorter the
   * wait between two shots (`rate`), the less each of them leaves.
   */
  puff(position, way, rate = 0.14) {
    const speed = between(1.4, 4.6),
      share = Math.min(2.6, (rate / 0.14) ** 0.6);
    this.smoke.add(position, {
      vx: way.x * speed + spread(0.45),
      vy: way.y * speed + between(-0.1, 0.4),
      vz: way.z * speed + spread(0.45),
      from: 0.05,
      to: between(0.55, 1.05) * share ** 0.3,
      life: between(0.7, 1.6),
      alpha: between(0.04, 0.085) * share,
      tint: [0.3, 0.3, 0.285],
      drag: 4.2,
      rise: 0.2,
      turn: 0.8,
      onset: 0.03,
    });
  }
  /** `shell`: a shotgun hull instead of a brass case. */
  casing(position, quaternion, shell = false) {
    const v = this.way
      .set(
        between(0.8, 1.7),
        between(0.7, 1.6) * (shell ? 0.7 : 1),
        between(-0.2, 0.4),
      )
      .applyQuaternion(quaternion);
    (shell ? this.hulls : this.brass).add(position, v.x, v.y, v.z, {
      size: [1, 1, 1],
      color: shell ? 0xffffff : 0xd9a94e,
      tone: 0.15,
      rest: shell ? 0.0102 : 0.0048,
      bounce: 0.4,
      life: 90,
      flat: true,
    });
  }

  /** The moon on a cloud at `point`, or null when something covers it. */
  moonlight(point) {
    const { moon } = this.world || {};
    if (!moon || this.strikes?.cast(point, UP, 40)) return null;
    // Half of what a flat surface of its colour would send back.
    return moon.color.clone().multiplyScalar(moon.intensity * 0.16);
  }

  // ------------------------------------------------------------------ blasts
  /** A light that dies in a fraction of a second. It borrows the muzzle's. */
  shine(position, { color, power, reach, life }) {
    if (!this.muzzle || (this.flare && this.flare.power > power)) return;
    this.flare = { position: position.clone(), color, power, reach, life };
    this.flare.age = 0;
  }
  glare(dt) {
    const { flare, muzzle } = this,
      { flash } = this.view;
    if (!flare) return;
    const k = 1 - flare.age / flare.life;
    flare.age += dt;
    if (k <= 0) {
      flash.intensity = 0;
      flash.color.copy(muzzle.color);
      flash.distance = muzzle.distance;
      this.flare = null;
      return;
    }
    flash.position.copy(flare.position);
    flash.color.setRGB(...flare.color);
    flash.distance = flare.reach;
    flash.intensity = flare.power * k ** 4;
  }
  after(wait, act) {
    if (this.later.length < 60) this.later.push({ wait, act });
  }
  /**
   * A grenade: one blinding frame, then the dust of the room itself. What it
   * throws up is made of whatever lies under it.
   */
  blast(position) {
    const { share, mobile, smoke, sparks, chips, strikes, world, heat } = this;
    const centre = position.clone(),
      sky = this.moonlight(centre),
      ground = strikes?.cast(centre, DOWN, 1.8),
      reply = REPLIES[ground?.matter] || REPLIES.stone,
      { dust } = reply;
    this.shine(centre, {
      color: [1, 0.74, 0.46],
      power: 330 * heat,
      reach: 24,
      life: 0.3,
    });
    // The fire is over before the eye has read it; its soot is not.
    for (let i = 0; i < (mobile ? 4 : 7); i++)
      smoke.add(centre, {
        vx: spread(9),
        vy: between(0.5, 8),
        vz: spread(9),
        from: 0.7,
        to: between(1.5, 2.6),
        life: between(1.2, 2.4),
        alpha: 0.9,
        tint: [0.12, 0.112, 0.105],
        drag: 7.5,
        rise: 0.4,
        onset: 0.004,
        fire: [46 * heat, 20 * heat, 6 * heat],
        burn: between(0.06, 0.17),
        sky,
      });
    // What it tore off hangs in the room long after.
    for (let i = 0; i < (mobile ? 7 : 18); i++) {
      const a = Math.random() * 6.28,
        speed = between(0.6, 6.5);
      smoke.add(centre, {
        vx: Math.cos(a) * speed,
        vy: between(0.3, 4),
        vz: Math.sin(a) * speed,
        from: 0.7,
        to: between(2, 3.6),
        life: between(5, 9.5),
        alpha: 0.7,
        tint: dust.map((v) => v * 0.7 + 0.08),
        drag: 2.8,
        rise: 0.02,
        onset: 0.05,
        sky,
      });
    }
    // A ring of dust runs along the floor.
    const low = centre.clone();
    low.y = (ground?.point.y ?? 0) + 0.22;
    for (let i = 0, n = mobile ? 5 : 11; i < n; i++) {
      const a = ((i + Math.random()) / n) * 6.28,
        speed = between(4, 7.5);
      smoke.add(low, {
        vx: Math.cos(a) * speed,
        vy: 0.1,
        vz: Math.sin(a) * speed,
        from: 0.25,
        to: between(1.1, 1.8),
        life: between(1.6, 3.2),
        alpha: 0.5,
        tint: dust,
        drag: 3,
        rise: 0.04,
        onset: 0.03,
        sky,
      });
    }
    for (let i = 0; i < 54 * share; i++) {
      const speed = between(4, 17),
        a = Math.random() * 6.28,
        lift = between(0.05, 1);
      sparks.add(
        centre,
        Math.cos(a) * speed * (1.1 - lift * 0.6),
        speed * lift,
        Math.sin(a) * speed * (1.1 - lift * 0.6),
        {
          size: between(0.005, 0.012),
          life: between(0.2, 0.95),
          color: SPARK,
          drag: 1.9,
          bounce: 0.4,
        },
      );
    }
    const [, color, size, kind] = reply.chips || REPLIES.stone.chips;
    for (let i = 0; i < 46 * share; i++) {
      const speed = between(1.5, 7.5),
        a = Math.random() * 6.28;
      chips.add(
        low,
        Math.cos(a) * speed * 0.7,
        between(1.5, 6.5),
        Math.sin(a) * speed * 0.7,
        { size: cut(kind, size * between(1, 2.4)), color, life: 30 },
      );
    }
    if (ground)
      this.marks.add("blast-a", ground.point, ground.normal, {
        scale: between(1.2, 1.4),
        thing: ground.thing,
      });
    // Soot on the walls it was near, holes where the fragments went.
    for (let i = 0; i < 6 && strikes; i++) {
      this.way.set(Math.cos(i * 1.047), 0, Math.sin(i * 1.047));
      const wall = strikes.cast(centre, this.way, 1.7);
      if (wall)
        this.marks.add("blast-a", wall.point, wall.normal, {
          scale: 0.62 * (1.15 - wall.t / 2.4),
          thing: wall.thing,
        });
    }
    for (let i = 0; i < (mobile ? 6 : 15); i++)
      this.strike(
        centre,
        this.way
          .set(spread(1), between(-0.25, 0.8), spread(1))
          .normalize()
          .clone(),
        { reach: 14, power: 0.55, fragment: true },
      );
    if (world?.ceiling) this.rain(centre, world.ceiling);
  }
  /** What the shock loosens overhead comes down for a second. */
  rain(centre, ceiling) {
    for (let i = 0; i < (this.mobile ? 4 : 10); i++) {
      const from = new T.Vector3(
        centre.x + spread(3.2),
        ceiling - 0.05,
        centre.z + spread(3.2),
      );
      this.after(between(0.12, 1.3), () => {
        this.smoke.add(from, {
          vy: -1.1,
          from: 0.1,
          to: between(0.5, 0.9),
          life: between(1.4, 2.3),
          alpha: 0.32,
          tint: REPLIES.plaster.dust,
          drag: 0.7,
          rise: -0.9,
        });
        for (let k = 0; k < 3; k++)
          this.chips.add(from, spread(0.5), -0.3, spread(0.5), {
            size: between(0.006, 0.02),
            color: 0xaaa18c,
            life: 30,
          });
      });
    }
  }
  /** Current jumping across a contact. */
  arc(position) {
    for (let i = 0; i < 40 * this.share; i++)
      this.sparks.add(position, spread(3), between(-0.5, 3.6), spread(3), {
        size: between(0.003, 0.008),
        life: between(0.25, 0.9),
        color: ELECTRIC,
        drag: 0.8,
        bounce: 0.45,
      });
    for (let i = 0; i < 2; i++)
      this.smoke.add(position, {
        vy: 0.3,
        from: 0.1,
        to: 0.7,
        life: 1.6,
        alpha: 0.24,
        tint: [0.42, 0.44, 0.46],
        rise: 0.25,
      });
    this.shine(position, {
      color: [0.6, 0.8, 1],
      power: 30,
      reach: 9,
      life: 0.3,
    });
  }

  // ------------------------------------------------------------------ bodies
  /** Ground broken from below, at three depths of the climb (0 to 2). */
  soil(position, stage, scale = 1) {
    const [, color, size] = REPLIES.earth.chips,
      at = this.at.copy(position).setY(0.05);
    if (!stage) {
      const under = this.strikes?.cast(
        this.way.copy(position).setY(0.6),
        DOWN,
        2,
      );
      if (under)
        this.marks.add("churn-a", under.point, under.normal, {
          scale: 0.95 * scale,
          grow: 1.1,
        });
    }
    for (let i = 0; i < [16, 11, 7][stage] * this.share; i++)
      this.chips.add(at, spread(1.1), between(0.9, 2.9), spread(1.1), {
        size: size * between(0.8, 2.6) * scale,
        color,
        bounce: 0.12,
        life: 25,
      });
    for (let i = 0; i < (stage === 1 ? 1 : 2); i++)
      this.smoke.add(at, {
        vx: spread(0.7),
        vy: between(0.3, 1),
        vz: spread(0.7),
        from: 0.25,
        to: between(0.8, 1.3) * scale,
        life: between(1, 1.8),
        alpha: 0.4,
        tint: REPLIES.earth.dust,
        drag: 2.6,
      });
  }
  /** Earth that something breaks through, sideways or from under. */
  burst(point, normal, power = 1) {
    const {
        dust,
        chips: [, color, size],
      } = REPLIES.earth,
      at = this.at.copy(point).addScaledVector(normal, 0.04);
    for (let i = 0; i < 30 * this.share * power; i++) {
      const speed = between(0.4, 3.4);
      this.chips.add(
        at,
        normal.x * speed + spread(0.9),
        normal.y * speed + between(-0.2, 1.2),
        normal.z * speed + spread(0.9),
        {
          size: size * between(0.5, i % 5 ? 1.5 : 3.6),
          color,
          bounce: 0.1,
          life: 30,
        },
      );
    }
    for (let i = 0; i < (this.mobile ? 3 : 7) * power; i++)
      this.smoke.add(at, {
        vx: normal.x * between(0.3, 1.8) + spread(0.3),
        vy: normal.y * between(0.3, 1.8) + spread(0.3),
        vz: normal.z * between(0.3, 1.8) + spread(0.3),
        from: 0.08,
        to: between(0.35, 0.8),
        life: between(0.9, 2.2),
        alpha: 0.42,
        tint: dust,
        drag: 3.4,
        rise: -0.12,
        onset: 0.02,
      });
  }
  /** Clods and fine earth that come down from an edge, round whoever looks. */
  pour(point, count, eyes) {
    const {
      dust,
      chips: [, color, size],
    } = REPLIES.earth;
    for (let i = 0; i < count * (this.mobile ? 0.6 : 1); i++) {
      const from = new T.Vector3(
        point.x + spread(0.22),
        point.y + spread(0.05),
        point.z + spread(0.22),
      );
      // A clod a finger away from the lens is only a flat polygon.
      const off = Math.hypot(from.x - eyes.x, from.z - eyes.z);
      if (off < 0.2) {
        const out = between(0.2, 0.34) / Math.max(off, 1e-3);
        from.x = eyes.x + (from.x - eyes.x) * out;
        from.z = eyes.z + (from.z - eyes.z) * out;
      }
      this.after(between(0, 0.45), () => {
        this.chips.add(from, spread(0.3), between(-1.2, 0), spread(0.3), {
          size: size * between(0.4, 2.1),
          color,
          bounce: 0.08,
          life: 30,
        });
        if (i % 4) return;
        this.smoke.add(from, {
          vy: between(-2.2, -0.8),
          from: 0.1,
          to: between(0.4, 0.7),
          life: between(0.8, 1.5),
          alpha: 0.4,
          tint: dust,
          drag: 0.8,
          rise: -1.6,
          onset: 0.03,
        });
      });
    }
  }
  /** Threads that a flying clot of bile leaves behind it. */
  trail(clot, dt) {
    clot.wake = (clot.wake ?? 0) - dt;
    if (clot.wake > 0) return;
    clot.wake = 0.024;
    const { velocity } = clot,
      { position } = clot.mesh;
    for (let i = 0; i < (this.mobile ? 1 : 3); i++) {
      // Some of it keeps up with the clot, the rest falls behind.
      const pace = between(0.55, 0.97);
      this.drops.add(
        position,
        velocity.x * pace + spread(0.45),
        velocity.y * pace + spread(0.45),
        velocity.z * pace + spread(0.45),
        {
          size: 0.003 + 0.009 * Math.random() ** 2,
          life: between(0.4, 0.9),
          color: BILE,
        },
      );
    }
    this.smoke.add(position, {
      vx: velocity.x * 0.5,
      vy: velocity.y * 0.5,
      vz: velocity.z * 0.5,
      from: 0.05,
      to: 0.16,
      life: 0.3,
      alpha: 0.16,
      tint: BILE_MIST,
      drag: 3,
      rise: -1,
      onset: 0.02,
    });
  }
  /** The clot bursts on whatever stopped it, or in the wearer's face. */
  splatter(position, velocity) {
    const way = this.way.copy(velocity).normalize(),
      back = position.clone().addScaledVector(way, -0.35),
      hit = this.strikes?.cast(back, way, 1.1);
    if (hit)
      this.marks.add("bile-a", hit.point, hit.normal, {
        scale: between(0.9, 1.25),
        // It runs down a wall, whichever way it came.
        turn: Math.abs(hit.normal.y) < 0.5 ? 0 : undefined,
        thing: hit.thing,
      });
    const at = hit
      ? hit.point.clone().addScaledVector(hit.normal, 0.06)
      : position;
    for (let i = 0; i < 34 * this.share; i++)
      this.drops.add(
        at,
        -way.x * between(0, 1.6) + spread(1.6),
        between(0.2, 2.6),
        -way.z * between(0, 1.6) + spread(1.6),
        {
          size: between(0.003, 0.012),
          life: 1.2,
          color: BILE,
        },
      );
    for (let i = 0; i < 3; i++)
      this.smoke.add(at, {
        vx: spread(0.6),
        vy: between(0.1, 0.7),
        vz: spread(0.6),
        from: 0.12,
        to: between(0.6, 1),
        life: between(0.9, 1.8),
        alpha: 0.2,
        tint: BILE_MIST,
        drag: 2.4,
        rise: 0.3,
      });
    this.sound?.place?.play("splat", { position: at, gain: 0.8, echo: 0.2 });
  }

  update(dt) {
    const { view, light } = this,
      { camera } = view;
    this.time += dt;
    this.glare(dt);
    light.gather(
      view.flashlight,
      (this.world?.pool?.slots ?? [])
        .filter((slot) => slot.lamp?.sight)
        .map((slot) => slot.light),
      view.flash,
    );
    for (let n = this.mobile ? 2 : 4; n && this.queue.length; n--)
      this.land(this.queue.shift());
    for (const { power = 1, fragment, ...hit } of this.world?.bursts ?? [])
      this.answer(
        { matter: "earth", normal: UP, bare: true, ...hit },
        DOWN,
        power,
        { fragment },
      );
    for (let i = this.later.length - 1; i >= 0; i--)
      if ((this.later[i].wait -= dt) <= 0) this.later.splice(i, 1)[0].act();
    this.marks.update(dt);
    this.blood.update(dt, camera, light);
    this.smoke.update(dt, camera, light);
    this.sparks.update(dt, camera, light);
    this.drops.update(dt, camera, light);
    this.beams.update(dt, camera);
    this.chips.update(dt);
    this.brass.update(dt);
    this.hulls.update(dt);
  }
  dispose() {
    this.queue.length = this.later.length = 0;
    if (this.flare) {
      this.flare.age = this.flare.life;
      this.glare(0);
    }
    this.root.removeFromParent();
    // The pictures belong to the page: they serve the next run.
    this.root.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      o.geometry?.dispose();
      o.material?.dispose();
    });
  }
}
