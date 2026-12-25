import * as T from "three";
import { catchLights } from "./bottle.js";
import { inside } from "./glass.js";
import { FINISHES } from "./material.js";

// The syringe of the aid posts (scripts/armory/blender/weapon_syringe.py) and
// what is in it. Its glass takes the lamp, the dirt and the burnt-in scale of
// its maps; the serum behind it is worked out per pixel, like the liquid of
// the tonics (glass.js): the look is bent by the wall, crosses a pale straw
// that glows against the light, meets a bubble, the piston, and the blood that
// blossoms up from the needle once it has found a vessel. Everything is in
// millimetres, in the frame of the syringe: y runs from the needle to the
// thumb. WGSL counterpart: src/gpu/dose.js.

/** The cavity: its floor, the piston when it is full, its bore. */
export const CAVITY = { floor: -80, brim: -32, bore: 7.9, wall: 1.5 };
/** How far the thumb pushes. */
export const STROKE = CAVITY.brim - CAVITY.floor;

const vec4 = (...v) => ({ value: new T.Vector4(...v) }),
  vec3 = (...v) => ({ value: new T.Vector3(...v) });
const held = {
  // Middle of the mesh and millimetres per unit of it, set by its loader.
  doseFit: vec4(0, -43, 0, 38),
  // Floor, piston, bore, wall.
  doseSpan: vec4(CAVITY.floor, CAVITY.brim, CAVITY.bore, CAVITY.wall),
  // The blood in it: how high it has come, how much, how much is mixed in,
  // and how hard it is being pushed.
  doseBlood: vec4(0, 0, 0, 0),
  doseBubble: vec4(0, -36, 0, 0),
  doseUp: vec3(0, 1, 0),
  doseSteps: { value: 8 },
  // The lights are those of the bottle: one of them is held at a time.
  ...Object.fromEntries(
    ["Key", "KeyWay", "Rim", "RimWay", "Sky", "Ground"].map((name) => [
      "bottle" + name,
      inside["bottle" + name],
    ]),
  ),
};

Object.assign(FINISHES, {
  // Nickel over brass, boiled ten thousand times: the brass comes through.
  nickel: {
    color: 0x8d887d,
    metalness: 0.86,
    roughness: 0.33,
    detail: "micro",
    tile: 1.6,
    normal: 0.12,
    edge: 0xa9813f,
    edgeMetal: 0.95,
    edgeRough: 0.3,
    wear: 0.75,
    cavity: 0.95,
    smudge: 0.65,
    ao: 1,
    tone: 0x2c241b,
  },
  syringe_brass: {
    color: 0x7f6231,
    metalness: 0.9,
    roughness: 0.42,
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
  },
  // Red rubber, gone chalky.
  syringe_rubber: {
    color: 0x5b1712,
    metalness: 0,
    roughness: 0.72,
    detail: "stipple",
    tile: 1.3,
    normal: 0.14,
    edge: 0x8a5247,
    edgeMetal: 0,
    edgeRough: 0.92,
    wear: 0.6,
    cavity: 0.9,
    smudge: 0.25,
    ao: 1,
    tone: 0x1c0605,
  },
  // Its second ink is the red cross of the depot.
  syringe_label: {
    color: 0x9c8a62,
    metalness: 0,
    roughness: 0.94,
    detail: "micro",
    tile: 1.6,
    normal: 0.1,
    edge: 0x74160f,
    edgeMetal: 0,
    edgeRough: 0.8,
    wear: 0.83,
    cavity: 1,
    smudge: 0.15,
    ao: 1,
    tone: 0x15110d,
  },
  syringe_blood: {
    color: 0x3c0503,
    metalness: 0,
    roughness: 0.13,
    detail: "micro",
    tile: 1,
    normal: 0.02,
    wear: 0,
    cavity: 0,
    smudge: 0.1,
    ao: 0.4,
  },
  syringe_serum: {
    color: 0x8a6a1f,
    metalness: 0,
    roughness: 0.06,
    detail: "micro",
    tile: 1,
    normal: 0,
    wear: 0,
    cavity: 0,
    smudge: 0,
    ao: 0,
  },
  // Its tone is the black enamel of the scale, its edge the scratches.
  syringe_glass: {
    color: 0x14150f,
    metalness: 0,
    roughness: 0.07,
    detail: "micro",
    tile: 0.7,
    normal: 0.015,
    edge: 0x77776c,
    edgeMetal: 0,
    edgeRough: 0.5,
    wear: 0.3,
    cavity: 1,
    smudge: 0.7,
    ao: 0.5,
    tone: 0x080605,
    dress: load,
  },
});

const VERTEX = `
varying vec3 vDoseAt;
varying vec3 vDoseEye;
`;
const HEAD = `
varying vec3 vDoseAt;
varying vec3 vDoseEye;
uniform mat4 modelViewMatrix;
uniform vec4 doseFit; // middle of the mesh, millimetres per unit
uniform vec4 doseSpan; // floor, piston, bore, wall
uniform vec4 doseBlood; // how high it came, how much, mixed in, pushed
uniform vec4 doseBubble; // middle and radius
uniform vec3 doseUp;
uniform float doseSteps;
uniform vec3 bottleKey;
uniform vec3 bottleKeyWay;
uniform vec3 bottleRim;
uniform vec3 bottleRimWay;
uniform vec3 bottleSky;
uniform vec3 bottleGround;
float doseHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.103, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float doseNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(doseHash(i), doseHash(i + vec3(1, 0, 0)), f.x), mix(doseHash(i + vec3(0, 1, 0)), doseHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(doseHash(i + vec3(0, 0, 1)), doseHash(i + vec3(1, 0, 1)), f.x), mix(doseHash(i + vec3(0, 1, 1)), doseHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
// Where a look leaves the bore, sideways.
float doseLeave(vec3 p, vec3 w) {
  float k = max(dot(w.xz, w.xz), 1e-4), m = dot(p.xz, w.xz), c = dot(p.xz, p.xz) - doseSpan.z * doseSpan.z;
  return max((sqrt(max(m * m - k * c, 0.0)) - m) / k, 0.0);
}
// The same, stopped by the floor or by the piston.
float doseDepth(vec3 p, vec3 w) {
  float far = doseLeave(p, w);
  if (w.y > 1e-3) far = min(far, max(doseSpan.y - p.y, 0.0) / w.y);
  if (w.y < -1e-3) far = min(far, max(p.y - doseSpan.x, 0.0) / -w.y);
  return far;
}
// Blood in the serum: a smoke of threads that rises from the needle, curls
// against the glass and thins out.
float doseCloud(vec3 p, float t) {
  float h = p.y - doseSpan.x, rise = max(doseBlood.x, 0.01);
  vec3 q = p + 3.4 * (vec3(doseNoise(p * 0.24 + vec3(0.0, -t * 0.9, 3.0)), doseNoise(p * 0.21 + vec3(5.0, -t * 0.7, 0.0)), doseNoise(p * 0.24 + vec3(9.0, -t * 0.9, 1.0))) - 0.5);
  float threads = doseNoise(q * vec3(0.52, 0.26, 0.52) - vec3(0.0, t * 0.8, 0.0)) * 0.62 + doseNoise(q * vec3(1.2, 0.6, 1.2) - vec3(0.0, t * 1.3, 4.0)) * 0.38;
  float wide = 1.4 + 6.6 * smoothstep(0.0, 0.75, h / rise) * smoothstep(1.0, 9.0, rise);
  float body = (1.0 - smoothstep(wide * 0.55, wide + 1.2, length(q.xz))) * (1.0 - smoothstep(rise * 0.55, rise, h + 2.0 * (threads - 0.5)));
  return doseBlood.y * body * smoothstep(0.30, 0.66, threads + 0.22 * exp(-h * 0.35));
}
vec3 doseRoom(vec3 way) {
  return mix(bottleGround, bottleSky, 0.5 + 0.5 * dot(way, doseUp));
}
vec4 doseSeen(vec3 at, vec3 eye, vec3 n, float t) {
  vec3 look = normalize(at - eye);
  float grain = doseHash(vec3(gl_FragCoord.xy, fract(t) * 977.0));
  float facing = clamp(-dot(look, n), 0.02, 1.0), slant = sqrt(1.0 - facing * facing);
  vec3 into = refract(look, n, 0.667);
  vec3 p = at + into * doseSpan.w / max(-dot(into, n), 0.42);
  vec3 ambient = doseRoom(n) * 0.318;
  // The wall keeps some of the light: its edges are green and bright.
  float wall = smoothstep(0.80, 0.985, slant);
  vec3 edge = vec3(0.17, 0.21, 0.17) * (ambient * 0.8 + bottleKey * (0.05 + 0.16 * max(dot(n, bottleKeyWay), 0.0)) + bottleRim * (0.05 + 0.16 * max(dot(n, bottleRimWay), 0.0)));
  float dry = smoothstep(-0.12, 0.12, p.y - doseSpan.y);
  if (dry > 0.99) {
    // Air, and the rod: they are seen for what they are.
    vec3 w = normalize(look + n * 0.1), back = p + w * doseLeave(p, w), out_ = normalize(vec3(back.x, 1e-4, back.z));
    float shine = max(dot(reflect(w, -out_), bottleKeyWay), 0.0);
    // What the piston left on the glass runs down in drops.
    float film = smoothstep(0.52, 0.8, doseNoise(p * vec3(0.8, 0.17, 0.8) + vec3(0.0, t * 0.1, 0.0))) * step(p.y, -33.0) * 0.16;
    vec3 light = bottleKey * (0.02 * pow(shine, 9.0) + 0.12 * pow(shine, 60.0));
    light = mix(light, edge, wall) + vec3(0.40, 0.25, 0.05) * film * (ambient + bottleKey * 0.12);
    return vec4(light, clamp(0.09 + film + 0.62 * wall, 0.0, 1.0));
  }
  vec3 w = refract(look, n, 0.75), light = vec3(0.0), left = vec3(1.0);
  const vec3 SOAK = vec3(0.005, 0.029, 0.125), HUE = vec3(0.56, 0.32, 0.06);
  const vec3 RED = vec3(0.10, 1.25, 1.5), CLOT = vec3(0.165, 0.0075, 0.0045);
  vec3 soak = SOAK + RED * 0.045 * doseBlood.z;
  float far = doseDepth(p, w);
  // The bubble: a dark ring, a spark, and the room upside down.
  vec3 to = doseBubble.xyz - p;
  float along = dot(to, w), off = length(to - w * along) / max(doseBubble.w, 1e-3);
  float bubble = step(0.05, doseBubble.w) * step(0.0, along) * step(along, far) * (1.0 - smoothstep(0.92, 1.04, off));
  float stepLong = far / doseSteps;
  for (float i = 0.0; i < doseSteps; i += 1.0) {
    vec3 here = p + w * (i + grain) * stepLong;
    float blood = doseCloud(here, t);
    vec3 lost = soak + RED * blood;
    // How deep the light had to come to reach it.
    vec3 glow = ambient * 1.1 * exp(-lost * 2.0) + bottleKey * 0.36 * exp(-lost * doseLeave(here, bottleKeyWay) * 0.55) + bottleRim * 0.32 * exp(-lost * doseLeave(here, bottleRimWay) * 0.55);
    float haze = 0.008 + 0.012 * doseBlood.z, part = 1.0 - exp(-(haze + blood * 1.1) * stepLong);
    light += left * part * mix(HUE, CLOT, clamp(blood * 12.0 / (1.0 + blood * 11.0), 0.0, 1.0)) * glow;
    left *= (1.0 - part) * exp(-lost * stepLong);
  }
  vec3 end = p + w * far;
  float onPiston = smoothstep(0.35, 0.05, doseSpan.y - end.y), onFloor = smoothstep(0.35, 0.05, end.y - doseSpan.x);
  // Beyond: a full barrel is a lens, the room is a bright stripe in it.
  vec3 out_ = normalize(vec3(end.x, 1e-4, end.z)), leaves = refract(w, -out_, 1.33);
  float k = max(dot(leaves, bottleKeyWay), 0.0), r = max(dot(leaves, bottleRimWay), 0.0);
  vec3 room = bottleKey * (0.07 * k * k * k + 1.1 * pow(k, 16.0)) + bottleRim * (0.07 * r * r * r + 0.7 * pow(r, 16.0)) + doseRoom(leaves) * 0.12 * dot(leaves, leaves);
  // What came in on one side gathers on the other, along the glass.
  float c = max(-dot(out_, bottleKeyWay), 0.0), d = max(-dot(out_, bottleRimWay), 0.0);
  room += bottleKey * (0.05 * c * c + 0.30 * pow(c, 9.0)) + bottleRim * (0.04 * d * d + 0.22 * pow(d, 9.0));
  room = mix(room, vec3(0.020, 0.017, 0.015) * (ambient + bottleKey * 0.3), onPiston);
  room = mix(room, vec3(0.20, 0.19, 0.17) * (ambient + bottleKey * 0.16), onFloor);
  light += left * room;
  float ring = bubble * smoothstep(0.55, 0.9, off);
  light = mix(light, light * 0.25 + (bottleKey * 0.5 + ambient) * smoothstep(0.5, 0.1, length((to - w * along) / max(doseBubble.w, 1e-3) - doseUp * 0.45)), bubble * 0.8);
  light *= 1.0 - 0.7 * ring;
  // Where it meets the piston it climbs the glass and thins out.
  float brim = doseSpan.y - p.y;
  light += HUE * (ambient + bottleKey * 0.3) * 0.5 * exp(-brim * brim * 3.0);
  light = mix(light, edge, wall * 0.8);
  // The rest is what stands behind it.
  float clear = 0.62 * left.g * (1.0 - wall) * (1.0 - onPiston) * (1.0 - onFloor) * (1.0 - bubble);
  return vec4(max(light, vec3(0.0)), mix(1.0 - clear, 0.3, dry));
}
`;
const SHOW = `
{
  vec4 seen = doseSeen(
    vDoseAt * doseFit.w + doseFit.xyz,
    vDoseEye * doseFit.w + doseFit.xyz,
    normalize((vec4(normal, 0.0) * modelViewMatrix).xyz),
    armoryTime);
  // The scale, dirt and scratches lie over what is seen through it.
  float coat = max(max(smoothstep(0.06, 0.9, armoryBake.b) * 0.72, 1.0 - armoryBake.a), smoothstep(0.2, 0.9, armoryBake.g) * 0.4);
  diffuseColor.rgb *= coat;
  diffuseColor.a = mix(seen.a, 1.0, coat);
  totalEmissiveRadiance += seen.rgb * (1.0 - coat);
}
`;

/** Dresses the finish of the glass. */
function load(material) {
  Object.assign(material.userData.armory.uniforms, held);
  material.userData.dose = true;
  material.defines = { ...material.defines, USE_DOSE: "" };
  // What is seen through it comes already weighed: highlights stay whole.
  Object.assign(material, {
    transparent: true,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    blendSrcAlpha: T.OneFactor,
    blendDstAlpha: T.OneMinusSrcAlphaFactor,
  });
  const worn = material.onBeforeCompile,
    key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    worn(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX}`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vDoseAt = position;
vDoseEye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${HEAD}`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\n${SHOW}`,
      );
  };
  material.customProgramCacheKey = () => `${key}|dose-2`;
}

const inverse = new T.Quaternion(),
  world = new T.Vector3(),
  way = new T.Vector3(),
  aim = new T.Vector3(),
  m = new T.Matrix4();

/** What the syringe in hand holds: a dose, a bubble, then some blood. */
export class Dose {
  constructor(mobile = false) {
    if (mobile) held.doseSteps.value = 5;
    this.up = new T.Vector3(0, 1, 0);
    this.bubble = new T.Vector3();
    this.reset();
  }
  reset() {
    /** How far the piston went down, in millimetres. */
    this.pushed = 0;
    /** Height of the blood in millimetres, how dense, how much is mixed in. */
    this.blood = 0;
    this.dense = 0;
    this.mixed = 0;
    this.air = 2.1;
    this.fresh = true;
  }
  /** Where the mesh of the glass sits in the syringe. */
  fit(mesh, root) {
    root.updateMatrixWorld(true);
    const e = m
      .copy(root.matrixWorld)
      .invert()
      .multiply(mesh.matrixWorld).elements;
    held.doseFit.value
      .set(e[12], e[13], e[14], Math.hypot(e[0], e[1], e[2]))
      .multiplyScalar(1000);
  }
  /** `root`: the syringe in the view; `tilt`: pitch of the view. */
  update(dt, root, tilt, lights) {
    root.getWorldQuaternion(inverse).invert();
    root.getWorldPosition(world);
    way.set(0, Math.cos(tilt), -Math.sin(tilt)).applyQuaternion(inverse);
    held.doseUp.value.copy(way);
    this.up.copy(way);
    const { floor, brim, bore } = CAVITY,
      piston = brim - this.pushed,
      room = bore - this.air - 0.2;
    // The bubble slides along the glass to the highest corner.
    const side = Math.hypot(way.x, way.z) || 1;
    aim.set((way.x / side) * room, 0, (way.z / side) * room);
    aim.y = way.y > 0 ? piston - this.air : floor + this.air;
    if (this.fresh) this.bubble.copy(aim);
    const slide = 1 - Math.exp(-dt * 9);
    this.bubble.x += (aim.x - this.bubble.x) * slide;
    this.bubble.z += (aim.z - this.bubble.z) * slide;
    this.bubble.y += T.MathUtils.clamp(
      (aim.y - this.bubble.y) * slide,
      -160 * dt,
      160 * dt,
    );
    this.bubble.y = T.MathUtils.clamp(
      this.bubble.y,
      floor + this.air,
      Math.max(piston - this.air, floor + this.air),
    );
    this.fresh = false;
    held.doseSpan.value.y = piston;
    held.doseBubble.value.set(
      ...this.bubble,
      STROKE - this.pushed > 5 ? this.air : 0,
    );
    held.doseBlood.value.set(this.blood, this.dense, this.mixed, 0);
    catchLights(lights, world, inverse);
  }
}
