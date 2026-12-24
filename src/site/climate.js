import * as T from "three";

const { damp, lerp } = T.MathUtils;
const KEYS = ["density", "ground", "height", "beam", "shafts"];
// What a place does to the wearer's own lamp and to the picture, if the base
// of the climate says so (body-camera.js). Tuned for the WebGPU sensor.
const OWN = ["torchPower", "echo", "exposure"];

/**
 * The air of each part of a level: colour and density of the haze, the layer
 * lying on the ground, how much of the lamp it catches, and how the lamp fares
 * in there. Crossing a doorway slides from one to the other.
 */
export class Climate {
  /** `zones`: room id → air. Rooms without one breathe `base`. */
  constructor(world, base, zones, options = {}) {
    this.world = world;
    this.base = base;
    this.zones = zones;
    world.air = {
      shafts: 0,
      ...base,
      color: new T.Color(...base.color),
      grain: 0.85,
      reach: 40,
      wind: 0.03,
      ...options,
    };
  }
  update(dt, eye) {
    const { world } = this,
      { air, plan } = world,
      here = this.zones[plan.roomAt(eye.x, eye.z)?.id] || this.base,
      k = 1 - Math.exp(-dt * 1.6),
      { color } = air;
    for (const key of KEYS)
      air[key] = damp(air[key], here[key] ?? this.base[key] ?? 0, 1.6, dt);
    for (const key of OWN)
      if (world.field && key in this.base)
        world[key] = damp(world[key], here[key] ?? this.base[key], 1.6, dt);
    color.r = lerp(color.r, here.color[0], k);
    color.g = lerp(color.g, here.color[1], k);
    color.b = lerp(color.b, here.color[2], k);
  }
}
