import * as T from "three";
import { inside, pour } from "./glass.js";
import { FINISHES } from "./material.js";
import { Spring3 } from "./springs.js";

// The bottle of the tonics (scripts/armory/blender/weapon_tonic.py) and what is
// in it: a liquid that has weight and clings, and the thing it was drawn from.
// Labels, wax, cork and flesh are finishes like any other; the glass shows the
// rest (glass.js). Everything is in millimetres, in the frame of the bottle.

const paper = {
  color: 0x9c8a62,
  metalness: 0,
  roughness: 0.94,
  detail: "micro",
  tile: 1.6,
  normal: 0.1,
  edgeMetal: 0,
  edgeRough: 0.8,
  wear: 0.83,
  cavity: 1,
  smudge: 0.15,
  ao: 1,
  tone: 0x15110d,
};
// Meat kept in alcohol: wet, and nothing of it is quite one colour.
const flesh = {
  metalness: 0,
  roughness: 0.26,
  detail: "micro",
  tile: 0.8,
  normal: 0.12,
  edgeMetal: 0,
  edgeRough: 0.3,
  wear: 1,
  cavity: 1,
  smudge: 0.3,
  ao: 1,
};
Object.assign(FINISHES, {
  // Heart and its fat, marrow and its vessels, skin and bone, white and iris;
  // the tone is clotted blood, raw flesh, the pupil. The heart is bled white:
  // seen through its own blood, only a pale one shows.
  organ_health: { ...flesh, color: 0x86463a, edge: 0xcfae78, tone: 0x1c0504 },
  organ_speed: { ...flesh, color: 0xa8956c, edge: 0x5c1c14, tone: 0x4c3222 },
  organ_rate: { ...flesh, color: 0x7b7458, edge: 0xa1946f, tone: 0x3a0d09 },
  organ_focus: { ...flesh, color: 0xb0a486, edge: 0x5f858c, tone: 0x060505 },
  // The second ink of each label.
  label_health: { ...paper, edge: 0x6b1712 },
  label_speed: { ...paper, edge: 0x8d5d12 },
  label_rate: { ...paper, edge: 0x8a3a14 },
  label_focus: { ...paper, edge: 0x17575a },
  // Its tone is what dried on it, its edge the ground glass of the scuffs.
  tonic_glass: {
    color: 0x1a1510,
    metalness: 0,
    roughness: 0.1,
    detail: "micro",
    tile: 0.7,
    normal: 0.02,
    edge: 0x6f6c60,
    edgeMetal: 0,
    edgeRough: 0.55,
    wear: 0.3,
    cavity: 1,
    smudge: 0.8,
    ao: 0.5,
    tone: 0x160a05,
    dress: pour,
  },
  tonic_bore: {
    color: 0x0c0805,
    metalness: 0,
    roughness: 0.16,
    detail: "micro",
    tile: 1,
    normal: 0.03,
    edge: 0x3a2d1d,
    edgeMetal: 0,
    edgeRough: 0.4,
    wear: 0.3,
    cavity: 1,
    smudge: 0.5,
    ao: 1,
  },
  tonic_wax: {
    color: 0x5e120e,
    metalness: 0,
    roughness: 0.38,
    detail: "micro",
    tile: 1,
    normal: 0.06,
    edge: 0x8c3b2c,
    edgeMetal: 0,
    edgeRough: 0.7,
    wear: 0.7,
    cavity: 1,
    smudge: 0.5,
    ao: 1,
    tone: 0x1c0504,
  },
  tonic_cork: {
    color: 0x7d5f3d,
    metalness: 0,
    roughness: 0.92,
    detail: "stipple",
    tile: 1.2,
    normal: 0.2,
    edge: 0x9a7c56,
    edgeMetal: 0,
    edgeRough: 0.95,
    wear: 0.4,
    cavity: 1,
    smudge: 0.1,
    ao: 1,
    tone: 0x1a0c08,
  },
});

/**
 * The four liquids. hue: what they scatter back; soak and fade: what a
 * millimetre keeps of the look and of the light; brew: how thick, how cloudy,
 * what floats in it (0 rust, 1 fibres, 2 filings under oil, 3 milk), how much
 * of it clings to the glass.
 */
const TONICS = {
  health: {
    hue: [0.15, 0.009, 0.007],
    soak: [0.02, 0.2, 0.22],
    fade: [0.075, 0.42, 0.5],
    brew: [0.8, 0.5, 0, 0.92],
  },
  speed: {
    hue: [0.42, 0.215, 0.05],
    soak: [0.002, 0.0105, 0.047],
    fade: [0.004, 0.02, 0.075],
    brew: [0.006, 0.8, 1, 0.3],
  },
  rate: {
    hue: [0.17, 0.05, 0.012],
    soak: [0.008, 0.04, 0.12],
    fade: [0.02, 0.075, 0.2],
    brew: [0.04, 0.7, 2, 0.6],
  },
  focus: {
    hue: [0.165, 0.19, 0.19],
    soak: [0.014, 0.007, 0.0085],
    fade: [0.034, 0.017, 0.02],
    brew: [0.05, 0.7, 3, 0.5],
  },
};
/** Millilitres in a bottle that has not been opened. */
export const FULL = 245;

/** Radius of the cavity. */
const wide = (y) => (y > 127 ? 9.4 : Math.min(28.6, 95 - 0.674 * y));
// The cavity in slices: height of each, radius there.
const STEP = 4;
const SLICES = Array.from({ length: 35 }, (_, i) => {
  const y = 10 + i * STEP;
  return [y, wide(y)];
});
/** The part of a disc on the low side of a line `d` away from its centre. */
const segment = (r, d) =>
  d >= r
    ? Math.PI * r * r
    : d <= -r
      ? 0
      : r * r * Math.acos(-d / r) + d * Math.sqrt(r * r - d * d);

/** How high a volume (ml) stands along `up`, in millimetres. */
export function levelOf(volume, up) {
  const side = Math.max(Math.hypot(up.x, up.z), 1e-4);
  let low = -180,
    high = 180;
  for (let i = 0; i < 18; i++) {
    const h = (low + high) / 2;
    let sum = 0;
    for (const [y, r] of SLICES) sum += segment(r, (h - y * up.y) / side);
    if ((sum * STEP) / 1000 < volume) low = h;
    else high = h;
  }
  return (low + high) / 2;
}

const inverse = new T.Quaternion(),
  last = new T.Quaternion(),
  way = new T.Vector3(),
  world = new T.Vector3(),
  colour = new T.Color();
const STIFF = 420;

/** The lights of the scene, seen from what is held: `at` its place, `inverse`
 * its rotation, inverted. */
export function catchLights(lights, at, inverse) {
  const found = [];
  for (const light of lights) {
    if (light.isHemisphereLight) {
      const { bottleSky: sky, bottleGround: ground } = inside;
      sky.value.setFromColor(light.color).multiplyScalar(light.intensity);
      ground.value
        .setFromColor(light.groundColor)
        .multiplyScalar(light.intensity);
    } else if (light.isDirectionalLight || light.isPointLight) {
      light.getWorldPosition(way);
      let power = light.intensity;
      if (light.isPointLight)
        power /= Math.max(way.distanceTo(at), 0.1) ** light.decay;
      colour.copy(light.color).multiplyScalar(power);
      found.push({
        power: colour.r + colour.g + colour.b,
        colour: new T.Vector3().setFromColor(colour),
        way: (light.isPointLight ? way.sub(at) : way)
          .clone()
          .normalize()
          .applyQuaternion(inverse),
      });
    }
  }
  found.sort((a, b) => b.power - a.power);
  for (const [i, name] of ["bottleKey", "bottleRim"].entries()) {
    if (!found[i]) continue;
    inside[name].value.copy(found[i].colour);
    inside[name + "Way"].value.copy(found[i].way);
  }
}

/** The liquid of the bottle in hand: it has weight, it lags, it clings. */
export class Draught {
  constructor(mobile = false) {
    if (mobile) inside.bottleSteps.value = 6;
    this.slosh = new Spring3(STIFF, 5);
    this.at = new T.Vector3();
    this.speed = new T.Vector3();
    this.up = new T.Vector3(0, 1, 0);
    this.film = new T.Vector3(0, 1, 0);
    this.fill("health");
  }
  fill(kind) {
    const { hue, soak, fade, brew } = TONICS[kind];
    inside.bottleHue.value.fromArray(hue);
    inside.bottleSoak.value.fromArray(soak);
    inside.bottleFade.value.fromArray(fade);
    inside.bottleBrew.value.fromArray(brew);
    this.volume = FULL;
    this.agitation = 0.4;
    this.swirl = this.spin = 0;
    this.slosh.reset();
    this.fresh = true;
  }
  /** `root`: the bottle in the view; `tilt`: pitch of the view. */
  update(dt, root, tilt, lights) {
    root.getWorldQuaternion(inverse).invert();
    root.getWorldPosition(world);
    if (this.fresh) {
      this.at.copy(world);
      this.speed.set(0, 0, 0);
    }
    // What the hand does to the bottle, the liquid does late.
    if (dt > 0) {
      way.copy(world).sub(this.at).divideScalar(dt);
      const pushed = way.clone().sub(this.speed);
      this.speed.copy(way);
      this.at.copy(world);
      if (!this.fresh)
        this.slosh.impulse((pushed.x * STIFF) / 20, 0, (pushed.z * STIFF) / 20);
      this.slosh.update(dt);
      this.slosh.value.clampLength(0, 0.55);
      const effort =
        this.slosh.velocity.length() * 0.05 + pushed.length() * 0.4;
      this.agitation = Math.min(
        1,
        Math.max(this.agitation * Math.exp(-dt * 2.6), Math.min(effort, 0.8)),
      );
    }
    way.set(0, Math.cos(tilt), -Math.sin(tilt)).add(this.slosh.value);
    this.up.copy(way).normalize().applyQuaternion(inverse);
    // Turned around its axis, the glass slides past what it holds.
    if (dt > 0 && !this.fresh) {
      const { y, w } = last.multiply(inverse);
      const turned = (-2 * Math.atan2(y, w)) / dt;
      this.spin += (turned - this.spin) * (1 - Math.exp(-dt / 0.6));
      this.swirl += T.MathUtils.clamp(this.spin - turned, -9, 9) * dt;
    }
    last.copy(inverse).invert();
    const level = levelOf(this.volume, this.up);
    inside.bottleLevel.value.set(...this.up, level);
    // The film: where the liquid was, sinking slowly.
    if (this.fresh) {
      this.film.copy(this.up);
      this.high = level;
    }
    this.film.lerp(this.up, 1 - Math.exp(-dt * 1.4)).normalize();
    this.high = Math.max(levelOf(this.volume, this.film), this.high - 26 * dt);
    inside.bottleFilm.value.set(...this.film, this.high);
    const { x, y, z } = this.up;
    inside.bottleStir.value.set(
      this.agitation,
      this.swirl,
      (y > 0 ? 8 : 143) * y - 28.6 * Math.hypot(x, z),
      0,
    );
    catchLights(lights, world, inverse);
    this.fresh = false;
  }
}

// What each tonic was made from: radius, half the length of its axis, and the
// lowest its middle can lie.
const ORGANS = {
  health: { r: 9, long: 3, low: 21, turn: [0, 0, Math.PI] },
  speed: { r: 5, long: 20, low: 35, turn: [0, 0.6, 0] },
  rate: { r: 7, long: 14, low: 30, turn: [0, 0.25, Math.PI] },
  focus: { r: 10.6, long: 0, low: 19, turn: [1.9, 0.4, -0.7] },
};
/** Millimetres a second: slime holds it back, in the liquid and out of it. */
const CREEP = 27;
const Y = new T.Vector3(0, 1, 0),
  ONE = new T.Vector3(1, 1, 1),
  facing = new T.Quaternion();

/** It lies at the bottom, and creeps along the glass once the bottle tilts. */
export class Organ {
  /** `parts`: the four of them, by kind. */
  constructor(parts) {
    this.parts = parts;
    this.at = new T.Vector3();
    this.turn = new T.Quaternion();
  }
  choose(kind) {
    this.kind = kind;
    const { r, long, low, turn } = ORGANS[kind];
    this.at.set(3, low, 28.6 - r);
    inside.bottleLong.value = long;
    this.turn.setFromEuler(new T.Euler(...turn));
    for (const [name, part] of Object.entries(this.parts))
      part.visible = name === kind;
  }
  /** `up` and `eye` (millimetres), both in the frame of the bottle. */
  update(dt, up, eye) {
    const { r, low } = ORGANS[this.kind],
      { at, turn } = this,
      part = this.parts[this.kind];
    at.addScaledVector(up, -CREEP * dt);
    at.y = Math.max(at.y, low);
    const room = Math.max(wide(at.y) - r, 0),
      off = Math.hypot(at.x, at.z);
    if (off > room) {
      at.x *= room / off;
      at.z *= room / off;
    }
    // An eye turns as it slides, and ends up looking at whoever drinks it.
    if (this.kind === "focus" && up.y < 0) {
      way.copy(eye).sub(at).normalize();
      facing.setFromUnitVectors(Y, way);
      turn.slerp(facing, 1 - Math.exp(-dt * 3.4));
    }
    inside.bottleFlesh.value.set(at.x, at.y, at.z, r);
    part.matrix.compose(way.copy(at).divideScalar(1000), turn, ONE);
  }
}
