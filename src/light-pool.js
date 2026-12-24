import * as T from "three";

export const FIELD_SIZE = 20;
const aim = new T.Vector3();

/**
 * A reflector is not a point: what it nearly touches receives far less than
 * 1 / d^decay. That light becomes 1 / (d^decay + NEAR), on both renderers, or
 * a face at arm's length would burn out.
 */
export const NEAR = 1.2;
/** The lamp of the body camera. */
export class Torch extends T.SpotLight {}

/**
 * All the bare lamps of the scene as one light (WebGPU only, src/gpu/lights.js).
 * The arrays are uniforms: adding or dimming a lamp never recompiles a surface.
 */
export class LampField extends T.Light {
  constructor() {
    super(0xffffff, 1);
    this.type = "LampField";
    const list = () =>
      Array.from({ length: FIELD_SIZE }, () => new T.Vector4());
    this.place = list();
    this.tint = list();
    /** Where a reflector points and the cosine of its angle, or below -1. */
    this.axis = list();
    this.count = 0;
  }
  /** Start again, with what the player's own torch sheds beside its beam. */
  begin(spill) {
    this.count = 0;
    const { position, color, intensity, distance, decay, angle } = spill;
    aim.subVectors(spill.target.position, position).normalize();
    this.add({ position, color, intensity, distance, decay, aim, angle }, true);
  }
  /**
   * `free`: a light of the player's own, that no wall can stand before.
   * A `shaded` one hangs under a housing that keeps it off the ceiling, one
   * with an `aim` only lights the cone of half-angle `angle` around it.
   */
  add(
    { position, color, intensity, distance, decay, shaded, aim, angle },
    free = false,
  ) {
    if (intensity <= 0.0005 || this.count === FIELD_SIZE) return;
    const i = this.count++,
      span = distance || 60;
    this.place[i].set(
      position.x,
      position.y,
      position.z,
      shaded ? -span : span,
    );
    this.tint[i].set(
      color.r * intensity,
      color.g * intensity,
      color.b * intensity,
      free ? -decay : decay,
    );
    if (aim) this.axis[i].set(aim.x, aim.y, aim.z, Math.cos(angle));
    else this.axis[i].w = -2;
  }
}

/**
 * A source in the level: a tube, a candle, a fire. It owns no GPU resource,
 * so a map may hold hundreds. The game animates `intensity`; the pool lends a
 * real light to those that matter from where the player stands.
 */
export class Lamp {
  constructor(
    x,
    y,
    z,
    {
      color = 0xffffff,
      intensity = 6,
      distance = 8,
      decay = 1.8,
      halo = 0.02,
      reach = 2.4,
      shaded = false,
      lift = 0,
      standby = 0,
    } = {},
  ) {
    this.position = new T.Vector3(x, y, z);
    this.color = new T.Color(color);
    this.base = this.intensity = intensity;
    this.distance = distance;
    this.decay = decay;
    this.halo = halo;
    this.radius = reach;
    this.shaded = shaded;
    // What lies on the ground lights it from a little above, or it would only
    // burn out the stone it touches.
    this.lift = lift;
    // Where its light leaves it, when that is not where one sees it shine.
    this.from = null;
    // A flash is over before a light could be found for it: dark, such a lamp
    // is still ranked as if it gave this much.
    this.standby = standby;
    // Fraction of the fog glow the camera can see past walls, 0 to 1.
    this.seen = 0;
    this.strength = 0;
  }
}

const FADE = 5.5;
export class LightPool {
  /** `real`: point lights on WebGL. On WebGPU the lamps go to the field. */
  constructor(parent, size, field = null) {
    this.lamps = [];
    this.halos = [];
    this.clock = 0;
    this.field = field;
    /** What every source sheds, without a word on the haze around it. */
    this.power = 1;
    this.slots = Array.from({ length: size }, () => {
      const light = field
        ? {
            position: new T.Vector3(),
            color: new T.Color(),
            intensity: 0,
            distance: 1,
            decay: 2,
          }
        : new T.PointLight(0xffffff, 0, 1, 1.8);
      if (!field) parent.add(light);
      return { light, lamp: null, gain: 0 };
    });
  }
  add(lamp) {
    this.lamps.push(lamp);
    return lamp;
  }
  /** A source that left the level. Its light goes out by itself. */
  remove(lamp) {
    const others = (list) => list.filter((other) => other !== lamp);
    this.lamps = others(this.lamps);
    this.halos = others(this.halos);
    this.wanted?.delete(lamp);
  }
  /** Phones and the low preset light fewer sources, without a recompile. */
  limit(count) {
    this.active = Math.min(count, this.slots.length);
  }
  assign(eye, clear) {
    const ranked = [];
    for (const lamp of this.lamps) {
      const d = lamp.position.distanceTo(eye);
      // The nearest point of the lit volume counts, not the bulb itself.
      const gap = Math.max(0, d - lamp.distance * 0.55);
      const lent = this.slots.some((s) => s.lamp === lamp);
      lamp.sight = !clear || d < 1.5 || clear(eye, lamp.position, d);
      lamp.score =
        (Math.max(lamp.intensity, lamp.standby) / (1.4 + gap * gap * 0.4)) *
        (lamp.sight ? 1 : 0.24) *
        (lent ? 1.45 : 1);
      if (d < 46) ranked.push(lamp);
    }
    ranked.sort((a, b) => b.score - a.score);
    this.wanted = new Set(ranked.slice(0, this.active ?? this.slots.length));
    this.halos = ranked
      .filter((lamp) => lamp.halo > 0 && (lamp.sight || lamp.seen > 0.01))
      .slice(0, 10);
  }
  /** `clear(from, to, distance)`: is there a line of sight? */
  update(eye, dt, clear) {
    this.clock -= dt;
    if (this.clock <= 0 || !this.wanted) {
      this.clock = 0.13;
      this.assign(eye, clear);
    }
    const waiting = [...this.wanted].filter(
      (lamp) => !this.slots.some((s) => s.lamp === lamp),
    );
    for (const slot of this.slots) {
      const keep = slot.lamp && this.wanted.has(slot.lamp);
      slot.gain = T.MathUtils.clamp(slot.gain + (keep ? dt : -dt) * FADE, 0, 1);
      if (!keep && slot.gain === 0) {
        slot.lamp = waiting.shift() || null;
        if (slot.lamp) {
          const { light, lamp } = slot;
          light.distance = lamp.distance;
          light.decay = lamp.decay;
          light.shaded = lamp.shaded;
          // Nothing was on screen yet: start lit rather than fade in.
          if (!this.started) slot.gain = 1;
        }
      }
      if (slot.lamp) {
        const { light, lamp } = slot;
        // An arc does not burn where the bulbs of its machine do.
        light.position.copy(lamp.from ?? lamp.position);
        light.position.y += lamp.lift;
        light.color.copy(lamp.color);
        light.intensity = lamp.intensity * slot.gain * this.power;
      } else slot.light.intensity = 0;
    }
    this.started = true;
    for (const lamp of this.halos) {
      lamp.seen = T.MathUtils.damp(lamp.seen, lamp.sight ? 1 : 0, 7, dt);
      lamp.strength = lamp.intensity * lamp.halo * lamp.seen;
    }
  }
  /** Nearest pool light by contribution at a point, for the view model. */
  strongest(eye) {
    let best = null,
      strength = 0;
    for (const { lamp, light } of this.slots) {
      if (!lamp?.sight) continue;
      const value =
        light.intensity / (1.2 + light.position.distanceToSquared(eye));
      if (value > strength) {
        strength = value;
        best = light;
      }
    }
    return { light: best, strength };
  }
  dispose() {
    if (!this.field) for (const { light } of this.slots) light.dispose();
  }
}
