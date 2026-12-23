import * as T from "three";
import { Beams } from "../effects/beams.js";
import { Discharge, crooked } from "../effects/discharge.js";
import { between, spread } from "../effects/random.js";
import { FINISHES } from "./material.js";
import { Spring3, approach } from "./springs.js";

// The glass of the eclipse and what lives in it. The glass itself is an
// ordinary finish: it takes the lamp, the dirt and the scratches of its maps.
// What shows through is worked out per pixel: the look is bent by the thick
// wall, crosses the cavity and gathers the light of a black core, its corona,
// the threads it throws to both electrodes and the clouds of the liquid. All
// of it has a place in depth, so it slides behind the glass as the weapon
// moves. WGSL counterpart: src/gpu/vessel.js.

/** The two vessels: millimetres per unit of their mesh, which the packer
 * centres and scales to its longest half; then the cavity. */
const FORMS = {
  ampoule: { unit: 72.5, radius: 20, half: 64, core: 7, along: 0 },
  phial: { unit: 22, radius: 9.2, half: 21, core: 0, along: 1 },
};
const glass = {
  color: 0x060908,
  metalness: 0,
  roughness: 0.09,
  detail: "micro",
  tile: 0.7,
  normal: 0.03,
  edge: 0x8d9a94,
  edgeMetal: 0,
  edgeRough: 0.42,
  wear: 0.35,
  cavity: 0.9,
  smudge: 0.75,
  ao: 0.6,
  tone: 0x0a0906,
};
for (const [name, form] of Object.entries(FORMS))
  FINISHES[name] = {
    ...glass,
    dress: (material) => fill(material, form, name),
  };
// Silvered brass, tarnished, that sends the light back into the ampoule.
FINISHES.mirror = {
  color: 0x9f9073,
  metalness: 0.9,
  roughness: 0.36,
  detail: "micro",
  tile: 1.5,
  normal: 0.08,
  edge: 0xd2c39c,
  edgeMetal: 0.95,
  edgeRough: 0.22,
  wear: 0.6,
  cavity: 0.9,
  smudge: 0.5,
  ao: 1,
  tone: 0x241b10,
};
// Blued steel, brass and bone that have been handled for seventy years.
FINISHES.old_steel = {
  ...FINISHES.steel_dark,
  color: 0x3a3836,
  roughness: 0.46,
  smudge: 0.6,
  edge: 0x7f7a73,
  edgeRough: 0.36,
  tone: 0x2b170c,
};
FINISHES.old_brass = {
  color: 0x86652f,
  metalness: 0.92,
  roughness: 0.44,
  detail: "micro",
  tile: 1.6,
  normal: 0.1,
  edge: 0xc09a55,
  edgeMetal: 1,
  edgeRough: 0.27,
  wear: 0.75,
  cavity: 0.9,
  smudge: 0.55,
  ao: 1,
  tone: 0x2e2112,
};
FINISHES.old_bone = {
  color: 0x7f7050,
  metalness: 0,
  roughness: 0.46,
  detail: "micro",
  tile: 1,
  normal: 0.1,
  edge: 0xa3977a,
  edgeMetal: 0,
  edgeRough: 0.32,
  wear: 0.5,
  cavity: 0.95,
  smudge: 0.35,
  ao: 1,
  tone: 0x34240f,
};
// Sealing wax, and the strip of paper it holds.
FINISHES.wax = {
  color: 0x4a0d0a,
  metalness: 0,
  roughness: 0.34,
  detail: "micro",
  tile: 1,
  normal: 0.06,
  edge: 0x74271b,
  edgeMetal: 0,
  edgeRough: 0.55,
  wear: 0.7,
  cavity: 1,
  smudge: 0.5,
  ao: 1,
  tone: 0x1c0504,
};
FINISHES.paper = {
  color: 0xa8976f,
  metalness: 0,
  roughness: 0.93,
  detail: "micro",
  tile: 2,
  normal: 0.12,
  edge: 0xc0b48f,
  edgeMetal: 0,
  edgeRough: 1,
  wear: 0.8,
  cavity: 1,
  smudge: 0.2,
  ao: 1,
  tone: 0x4d3a1f,
};
FINISHES.porcelain = {
  color: 0xa39c89,
  metalness: 0,
  roughness: 0.27,
  detail: "micro",
  tile: 0.8,
  normal: 0.03,
  edge: 0x5e5345,
  edgeMetal: 0,
  edgeRough: 0.7,
  wear: 0.5,
  cavity: 1,
  smudge: 0.6,
  ao: 1,
  tone: 0x4e3c25,
};

const contents = () => ({
  // Glow, agitation, height of the liquid, all from 0 to 1.
  vesselLife: { value: new T.Vector3(1, 0, 1) },
  // The way up, seen from the vessel.
  vesselUp: { value: new T.Vector3(0, 1, 0) },
});
// What the player holds. Copies in the level stay full and calm.
const inside = { ampoule: contents(), phial: contents() };
// Where the core floats, in millimetres.
const vesselDrift = { value: new T.Vector3() };
// Steps through the cavity, threads.
const vesselDetail = { value: new T.Vector2(14, 7) };

const turn = new T.Quaternion(),
  axis = new T.Vector3();
/** Candela: enough for the brass around the glass and the hand below it. */
const GLOW_POWER = 0.006;
/** The needle sweeps three quarters of its dial. */
const SWEEP = Math.PI * 1.5;
const EMBER = new T.Color().setRGB(0.09, 0.78, 0.6),
  FLARE = new T.Color().setRGB(0.5, 1, 0.8);

/** Tips of the three tines, and the point ahead of them where arcs meet. */
const TINES = [90, 210, 330].map((a) => {
  const [c, s] = [Math.cos, Math.sin].map((f) => f((a * Math.PI) / 180));
  return new T.Vector3(0.0084 * c, 0.0084 * s, -0.468);
});
const EYE = { position: new T.Vector3() };

/** The weapon in the player's hands: a core that floats and lags, a liquid
 * that finds its level, a gauge, arcs on the tines, and the light all this
 * throws around. */
export class Vessel {
  constructor(root, mobile) {
    if (mobile) vesselDetail.value.set(8, 5);
    this.arcs = new Beams(root, 48);
    this.discharge = new Discharge(this.arcs);
    this.drift = new Spring3(46, 4.2);
    this.slosh = new Spring3(80, 4.6);
    this.gauge = new Spring3(150, 9);
    this.rest();
  }

  /** As it is on display, and when it is taken in hand. */
  rest() {
    this.life = this.glow = this.shown = 1;
    this.shock = this.flare = 0;
    this.yaw = this.pitch = 0;
    this.fresh = false;
    this.burst = this.beat = 0;
    this.itch = 3;
    this.arcs.clear();
    this.drift.reset();
    this.slosh.reset();
    this.gauge.reset();
    this.gauge.value.x = 1;
    vesselDrift.value.set(0, 0, 0);
    for (const { vesselLife, vesselUp } of Object.values(inside)) {
      vesselLife.value.set(1, 0, 1);
      vesselUp.value.set(0, 1, 0);
    }
  }

  fire() {
    this.shock = 1;
    this.drift.impulse(Math.random() * 40 - 20, -16, -95);
    this.slosh.impulse(Math.random() - 0.5, 0, 1.6);
    this.gauge.impulse(-1.2, 0, 0);
    this.burst = 0.08;
    this.beat = 0;
    this.shot = true;
  }

  /** Arcs on the tines: all three spit when it fires. Now and then what is
   * inside twitches, and one jumps from a tine to the next. */
  crackle(dt, weapon) {
    this.itch -= dt;
    if (this.itch < 0 && this.life > 0.5) {
      this.itch = between(1.4, 7);
      this.burst = between(0.05, 0.16);
      this.shot = false;
      this.shock = Math.max(this.shock, 0.22);
    }
    this.burst -= dt;
    this.beat -= dt;
    if (this.burst > 0 && this.beat <= 0 && weapon.visible) {
      this.beat = 0.026;
      const [first, ...others] = TINES.map((tip) => tip.clone()).sort(
        () => Math.random() - 0.5,
      );
      if (this.shot) {
        const meet = new T.Vector3(spread(0.004), spread(0.004), -0.476);
        meet.z -= between(0.04, 0.08);
        for (const tip of [first, ...others])
          this.jump(weapon, tip, meet, 0.0065, 1);
      } else {
        first.z += between(0, 0.05);
        others[0].z += between(0, 0.05);
        this.jump(weapon, first, others[0], 0.0036, 0.5);
      }
    }
    this.arcs.update(dt, EYE);
  }
  jump(weapon, a, b, width, power) {
    [a, b] = [a, b].map((p) => weapon.localToWorld(p.clone()));
    const step = a.distanceTo(b) / 5;
    const joints = crooked(a, b, { step, loose: () => step * 0.45 });
    this.discharge.thread(joints, { width, life: 0.04, power });
  }

  /** s: { charge, magazine (state of the vial: "in", "spent" and "cast" for
   * the old one, "hand" for the new one), working, yaw, pitch (rad/s), tilt
   * (pitch of the view), time } */
  update(dt, weapon, s) {
    const { parts, rest } = weapon.userData.armory;
    // No vial, no feed: the needle drops and the core starves. The new one
    // counts as soon as it is seated, before the rules hear of it.
    const seated = s.magazine === "in";
    if (!s.working) this.fresh = false;
    else if (s.magazine === "hand") this.fresh = true;
    const charge = !seated ? 0 : this.fresh ? 1 : s.charge;
    if (charge > this.shown + 0.2) this.flare = 1;
    this.shown = charge;
    this.crackle(dt, weapon);
    this.shock *= Math.exp(-dt * 5.5);
    this.flare *= Math.exp(-dt * 2.2);
    const life = charge > 0 ? 0.55 + 0.45 * Math.sqrt(charge) : 0.13;
    this.life = approach(this.life, life, life > this.life ? 4 : 2.4, dt);
    // What floats stays behind when the view turns.
    const yaw = s.yaw - this.yaw,
      pitch = s.pitch - this.pitch;
    this.yaw = s.yaw;
    this.pitch = s.pitch;
    this.drift.impulse(yaw * 11, -pitch * 11, 0).update(dt);
    this.slosh.impulse(yaw * 0.5, 0, pitch * 0.3).update(dt);
    vesselDrift.value.copy(this.drift.value).clampLength(0, 8.5);
    const { ampoule, phial } = inside;
    const boost = 1 + 0.7 * this.flare;
    ampoule.vesselLife.value.set(this.life * boost, this.shock, 1);
    // A vial shines by what is left in it.
    const level = this.fresh ? 1 : s.charge;
    this.glow = approach(this.glow, 0.25 + 0.75 * Math.sqrt(level), 5, dt);
    phial.vesselLife.value.set(this.glow * boost, this.shock, level);
    ampoule.vesselUp.value
      .set(0, Math.cos(s.tilt), -Math.sin(s.tilt))
      .applyQuaternion(turn.copy(weapon.quaternion).invert());
    phial.vesselUp.value
      .copy(ampoule.vesselUp.value)
      .applyQuaternion(turn.copy(parts.magazine.quaternion).invert());
    for (const { vesselUp } of [ampoule, phial])
      vesselUp.value.addScaledVector(this.slosh.value, 0.35).normalize();
    // The gauge.
    this.gauge.target.x = charge;
    this.gauge.update(dt);
    const tremble =
      0.004 * Math.sin(s.time * 37) + 0.03 * this.shock * Math.sin(s.time * 90);
    axis.fromArray(parts.needle.userData.axis);
    parts.needle.quaternion
      .copy(rest.get(parts.needle).quaternion)
      .premultiply(
        turn.setFromAxisAngle(
          axis,
          (0.5 -
            T.MathUtils.clamp(this.gauge.value.x, -0.02, 1.03) -
            tremble * charge) *
            SWEEP,
        ),
      );
  }

  /** The point light of the view model between two shots. */
  shine(light, weapon, time) {
    weapon.userData.armory.sockets.core.getWorldPosition(light.position);
    light.color.lerpColors(EMBER, FLARE, Math.min(1, this.shock + this.flare));
    const flicker =
      0.9 +
      0.07 * Math.sin(time * 2.1) +
      0.05 * Math.sin(time * 9.7 + 2 * Math.sin(time * 3.3));
    light.intensity =
      GLOW_POWER * this.life * flicker * (1 + 3 * this.shock + 2 * this.flare);
  }
}

const VERTEX = `
varying vec3 vVesselAt;
varying vec3 vVesselEye;
varying vec3 vVesselNormal;
`;
const HEAD = `
varying vec3 vVesselAt;
varying vec3 vVesselEye;
varying vec3 vVesselNormal;
uniform vec4 vesselForm; // unit, radius, half length, core
uniform float vesselAlong; // 1 when the axis of the vessel is y
uniform vec3 vesselLife;
uniform vec3 vesselDrift;
uniform vec3 vesselUp;
uniform vec2 vesselDetail;
float vesselHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.103, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vesselNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(vesselHash(i), vesselHash(i + vec3(1, 0, 0)), f.x), mix(vesselHash(i + vec3(0, 1, 0)), vesselHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(vesselHash(i + vec3(0, 0, 1)), vesselHash(i + vec3(1, 0, 1)), f.x), mix(vesselHash(i + vec3(0, 1, 1)), vesselHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
// A thread leaves the core, leans on the glass and dives to an electrode. In
// the vial two of them coil around each other.
vec2 vesselThread(float k, float z, float t, float shock) {
  float m = abs(z) / vesselForm.z;
  if (vesselForm.w <= 0.0) {
    float b = k + z * 0.2 + 0.5 * sin(z * 0.17 - t * 0.6 + k) + t * 0.4;
    return (3.6 + 1.7 * sin(z * 0.31 + t * 0.8 + k * 2.0)) * (1.0 - 0.7 * m * m) * vec2(cos(b), sin(b));
  }
  float far = mix(vesselForm.w * 0.7, vesselForm.y * 0.86, smoothstep(0.02, 0.42, m)) * (1.0 - 0.86 * smoothstep(0.5, 1.0, m));
  far += (1.1 + 1.5 * shock) * sin(z * 0.13 + t * 0.7 + k * 5.0) * smoothstep(0.1, 0.3, m) * (1.0 - m);
  float a = k + 0.6 * sin(z * 0.045 + t * 0.23 + k * 2.0) + 0.24 * sin(z * 0.12 - t * 0.6 + k * 7.0);
  a += shock * 0.35 * sin(z * 0.4 + t * 47.0 + k);
  return vesselDrift.xy * (1.0 - m) + far * vec2(cos(a), sin(a));
}
vec3 vessel(vec3 at, vec3 eye, vec3 n, float t, float grain) {
  float radius = vesselForm.y, halfway = vesselForm.z;
  bool lit = vesselForm.w > 0.0;
  float life = vesselLife.x, shock = vesselLife.y;
  vec3 up = vesselAlong > 0.5 ? vesselUp.xzy : vesselUp;
  const vec3 HOT = vec3(0.62, 1.0, 0.80), DEEP = vec3(0.02, 0.42, 0.29), ABYSS = vec3(0.004, 0.055, 0.05);
  vec3 look = normalize(at - eye);
  vec3 v = refract(look, n, 0.69);
  // Thick walls carry the light along: they glow at their edges.
  float rim = pow(1.0 - clamp(-dot(look, n), 0.0, 1.0), 3.0);
  vec3 light = DEEP * rim * 0.022 * life;
  float a = max(dot(v.xy, v.xy), 1e-4), b = dot(at.xy, v.xy), c = dot(at.xy, at.xy) - radius * radius;
  float h = b * b - a * c;
  if (h <= 0.0) return light;
  h = sqrt(h);
  vec2 ends = (vec2(-halfway, halfway) - at.z) / (abs(v.z) < 1e-4 ? 1e-4 : v.z);
  float near = max(max((-b - h) / a, min(ends.x, ends.y)), 0.0);
  float far = min((-b + h) / a, max(ends.x, ends.y));
  if (far <= near) return light;
  // Gas above the liquid.
  float brim = lit ? radius * 0.74 : mix(-halfway, halfway * 0.86, vesselLife.z);
  float climb = dot(v, up);
  float cross_ = (brim - dot(at, up)) / (abs(climb) < 1e-4 ? 1e-4 : climb);
  float over = dot(at + v * near, up) - brim;
  float wet = exp(-over * over * 6.0);
  if (over > 0.0) near = climb < 0.0 ? min(cross_, far) : far;
  else if (climb > 0.0) far = min(far, cross_);
  vec3 heart = lit ? vesselDrift + vec3(0.9 * sin(t * 0.31), 0.7 * sin(t * 0.43 + 2.0), 1.6 * sin(t * 0.19)) : vec3(0.0);
  vec3 o = at - heart;
  float mid = -dot(o, v), off = dot(o, o) - mid * mid;
  // The core has no clean outline: it breathes and crawls.
  vec3 edge = normalize(o + v * mid);
  float pupil = vesselForm.w * (0.97 - 0.3 * shock + 0.05 * sin(t * 1.3) + 0.14 * (vesselNoise(edge * 2.6 + vec3(0.0, 0.0, t * 0.35)) - 0.5));
  float blur = max(0.18, length(at - eye) * 0.0011);
  float hides = lit ? (1.0 - smoothstep(pupil - blur, pupil + blur, sqrt(max(off, 0.0)))) * step(near, mid) : 0.0;
  // Tungsten leads, in the axis at both ends.
  float post = -b / a;
  vec3 pin = at + v * post;
  float thin = 2.25 - dot(pin.xy, pin.xy);
  if (lit && thin > 0.0 && abs(pin.z) > halfway * 0.58 && post > near && post < far) {
    far = post - sqrt(thin / a);
    light += DEEP * 0.006 * life * (0.4 + thin * 0.4);
  }
  if (far > near) {
    light += ABYSS * (1.0 - exp(-(far - near) * 0.03)) * 0.20 * (1.0 - 0.95 * hides) * life;
    // Samples crowd where the look passes closest to the core.
    float reach = sqrt(max(off, 5.0));
    float a0 = atan((near - mid) / reach);
    float turn = (atan((far - mid) / reach) - a0) / vesselDetail.x;
    for (float i = 0.0; i < vesselDetail.x; i++) {
      float s = mid + reach * tan(a0 + (i + grain) * turn);
      float ds = (reach * reach + (s - mid) * (s - mid)) / reach * turn;
      vec3 p = at + v * s, q = p - heart;
      float r = max(length(q), 0.5);
      float open_ = 1.0 - smoothstep(0.62, 1.0, abs(p.z) / halfway);
      // Veils with black between them.
      float veil = vesselNoise(p * vec3(0.15, 0.15, 0.09) + vec3(0.0, t * 0.10, -t * 0.16)) * 0.68;
      veil += vesselNoise(p * 0.38 - vec3(t * 0.18, 0.0, t * 0.09)) * 0.32;
      veil = smoothstep(0.40, 0.80, veil);
      vec3 gain = vec3(0.0);
      if (lit) {
        gain = DEEP * veil * (0.0016 + 0.011 * 49.0 / (r * r + 49.0));
        vec3 u = q / r;
        float ray = vesselNoise(u * 4.6 + vec3(0.0, t * 0.13, 0.0)) * vesselNoise(u * 10.0 - vec3(t * 0.09));
        float gap = max(r - pupil, 0.0);
        gain += mix(DEEP, HOT, exp(-gap * 0.45)) * exp(-gap / (0.55 + 8.0 * ray)) * (0.03 + 2.3 * ray * ray) * (0.13 + 0.7 * shock);
        gain *= open_ * (1.0 - hides * (s < mid ? 0.985 : 1.0));
      } else gain = DEEP * veil * 0.0055;
      light += gain * ds * exp(-(s - near) * 0.025) * life;
    }
    // Never thinner than a pixel, or the threads would sparkle.
    float w = max(0.26, length(at - eye) * 0.0008);
    float count = lit ? vesselDetail.y : 2.0;
    for (float i = 0.0; i < count; i++) {
      float k = i * 6.2831853 / count;
      float s = (near + far) * 0.5;
      for (int j = 0; j < 4; j++)
        s = clamp(dot(vesselThread(k, at.z + v.z * s, t, shock) - at.xy, v.xy) / a, near, far);
      float z = at.z + v.z * s, m = abs(z) / halfway;
      float e = length(at.xy + v.xy * s - vesselThread(k, z, t, shock));
      float pulse = pow(0.5 + 0.5 * sin(abs(z) * 0.19 - t * (2.3 + 6.0 * shock) + k * 3.0), 7.0);
      float line = exp(-e * e / (w * w)) + 0.07 * w / (e * 1.3 + w);
      line *= 0.26 / w * (0.035 + 0.40 * pulse + 1.2 * shock) * (1.0 - smoothstep(0.82, 1.0, m));
      if (lit) line *= (0.35 + 0.65 * smoothstep(0.0, 0.3, m)) * (1.0 - hides * step(mid, s));
      light += mix(DEEP, HOT, 0.3 + 0.5 * pulse) * line * exp(-(s - near) * 0.03) * life * life;
    }
  }
  // The film of the liquid climbs the glass.
  return light + mix(DEEP, HOT, 0.3) * wet * life * (lit ? 0.012 : 0.05);
}
`;
const GLOW = `
{
  vec3 at = vVesselAt * vesselForm.x, from = vVesselEye * vesselForm.x, n = normalize(vVesselNormal);
  if (vesselAlong > 0.5) { at = at.xzy; from = from.xzy; n = n.xzy; }
  float grain = vesselHash(vec3(gl_FragCoord.xy, fract(armoryTime) * 977.0));
  totalEmissiveRadiance += vessel(at, from, n, armoryTime, grain) * (1.0 - 0.9 * armoryGrime) * (1.0 - 0.85 * smoothstep(0.05, 0.5, armoryGore));
}
`;

/** Pours the inside into a finish made by armoryMaterial. */
function fill(material, form, name) {
  const { uniforms, dull } = material.userData.armory;
  Object.assign(uniforms, dull ? contents() : inside[name], {
    vesselDrift: dull ? { value: new T.Vector3() } : vesselDrift,
    vesselDetail,
    vesselForm: {
      value: new T.Vector4(form.unit, form.radius, form.half, form.core),
    },
    vesselAlong: { value: form.along },
  });
  material.userData.vessel = true;
  material.defines = { ...material.defines, USE_VESSEL: "" };
  const worn = material.onBeforeCompile,
    key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    worn(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX}`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vVesselAt = position;
vVesselEye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
vVesselNormal = normal;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${HEAD}`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\n${GLOW}`,
      );
  };
  material.customProgramCacheKey = () => `${key}|vessel-1`;
}
