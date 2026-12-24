import * as T from "three";

// The dead, on top of the pack's MeshStandardMaterial:
// - the metalness/roughness map is a painted mask: R where wet blood may
//   show, G roughness, B how much light passes through the flesh (metalness
//   itself is 0), A below 1 on the eyeballs;
// - per instance: tint, wet blood, a private pattern of decay and up to
//   WOUNDS bullet wounds stored in bind space, so they stay on the body
//   whatever the animation does.
// All instances share one program; only uniform values differ.
// src/gpu/skin.js is the WGSL counterpart: change both together.

export const WOUNDS = 8;
const VERSION = "vesper-horde-surface-10";
// The WebGL renderer has no automatic gain: it needs paler bodies than the
// WebGPU one for the same picture.
const GAIN = 1.6;
const seconds = () => (globalThis.performance?.now() ?? 0) / 1000;

export function hordeUniforms() {
  return {
    hordeTint: { value: new T.Color(1, 1, 1) },
    hordeBlood: { value: 0 },
    // Seed, livor, filth, sweat.
    hordeDecay: { value: new T.Vector4(0, 0, 0, 0) },
    // Centres of the eyeballs in the bind pose: left xy, right xy.
    wardEyes: { value: new T.Vector4() },
    hordeEye: { value: new T.Color(0, 0, 0) },
    // Bullet paths in bind space: point on the path + radius, direction and
    // time of the impact. The body is marked where it crosses the path, on
    // the way in and on the way out, and the blood takes seconds to run.
    hordeWounds: {
      value: Array.from({ length: WOUNDS }, () => new T.Vector4(0, -10, 0, 0)),
    },
    hordeWoundDirs: {
      value: Array.from({ length: WOUNDS }, () => new T.Vector4(0, 0, 1, 0)),
    },
    hordeClock: {
      get value() {
        return seconds();
      },
    },
    hordeBurn: { value: 0 },
  };
}

const PARS = /* glsl */ `
varying vec3 vHordeBind;
uniform vec3 hordeTint;
uniform float hordeBlood;
uniform vec4 hordeDecay;
uniform vec3 hordeEye;
uniform vec4 hordeWounds[HORDE_WOUNDS];
uniform vec4 hordeWoundDirs[HORDE_WOUNDS];
uniform float hordeClock;
uniform float hordeBurn;
float hordeFlesh = 0.0;  // light let through by the skin
float hordeHeight = 0.0; // relief of blood and wounds, metres
float hordeWet = 0.0;
float hordeGloss = 1.0; // strength of the reflections
float hordeHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float hordeNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hordeHash(i), hordeHash(i + vec3(1,0,0)), f.x),
                 mix(hordeHash(i + vec3(0,1,0)), hordeHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hordeHash(i + vec3(0,0,1)), hordeHash(i + vec3(1,0,1)), f.x),
                 mix(hordeHash(i + vec3(0,1,1)), hordeHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
/* One bullet path. Returns hole, raw flesh, blood thickness, relief. */
vec4 hordeWound(vec3 q, vec4 w, vec4 path, float seed, float clot) {
  vec3 dir = path.xyz;
  vec3 rel = q - w.xyz;
  float along = dot(rel, dir);
  // The plane across the path: sideways, and down the body.
  vec3 side = normalize(vec3(dir.z, 0.0, -dir.x) + vec3(1e-4, 0.0, 0.0));
  vec3 up = cross(dir, side);
  up *= up.y < 0.0 ? -1.0 : 1.0;
  float lateral = dot(rel, side);
  float above = dot(rel, up);
  float r = w.w;
  if (abs(lateral) > r * 4.0 || above > r * 4.0 || above < -0.42 || abs(along - 0.12) > 0.5)
    return vec4(0.0);
  // Leaving, the round pushes the flesh out in a torn star.
  float leaving = smoothstep(0.09, 0.15, along);
  float angle = atan(above, lateral);
  float star = 0.5 + 0.5 * sin(angle * 5.0 + seed * 9.0 + clot * 3.0);
  float size = r * mix(0.62, 1.05 + 0.6 * star, leaving);
  float k = length(vec2(lateral, above)) / size
    + (hordeNoise(q * 190.0 + seed) - 0.5) * 0.5;
  float hole = 1.0 - smoothstep(0.42, 0.62, k);
  float raw = (1.0 - smoothstep(0.75, 1.15, k)) - hole;
  float blood = (1.0 - smoothstep(0.8, 2.3, k)) * 0.75;
  // Drops thrown around it.
  float spray = hordeNoise(q * 260.0 + seed * 3.0);
  blood = max(blood, smoothstep(0.80, 0.86, spray - k * 0.035) * step(k, 5.0));
  float relief = raw * 0.0014 - hole * 0.0045;
#ifndef HORDE_MOBILE
  // Runs, longer with time, each on its own wandering line.
  float age = max(0.0, hordeClock - path.w);
  float fall = -above;
  if (fall > 0.0)
    for (int j = 0; j < 3; j++) {
      float id = seed + float(j) * 1.7;
      float luck = hordeHash(vec3(id, id * 3.1, 0.7));
      float reach = r * 1.5 + (0.05 + 0.27 * luck) * (1.0 - exp(-age * (0.25 + luck)));
      if (fall > reach) continue;
      float t = fall / reach;
      float bend = (hordeNoise(vec3(fall * 34.0, id * 5.0, id)) - 0.5) * 0.016 * min(1.0, fall * 24.0);
      float lane = lateral - (luck - 0.5) * r * 1.5 - bend;
      float width = r * (0.09 + 0.12 * luck) * (1.25 - 0.55 * t + 0.6 * smoothstep(0.9, 1.0, t)) + 0.0011;
      float run = 1.0 - smoothstep(width * 0.55, width, abs(lane));
      run *= 1.0 - smoothstep(0.985, 1.0, t);
      blood = max(blood, run);
      relief += run * 0.0005;
    }
#endif
  return vec4(hole, raw, blood, relief);
}`;

const SURFACE = /* glsl */ `
vec4 hordeMask = texture2D(roughnessMap, vRoughnessMapUv);
float hordeEyeball = smoothstep(0.2, 0.5, 1.0 - hordeMask.a);
float hordeClot = hordeNoise(vHordeBind * 41.0);
float hordeNear = exp(-vViewPosition.z * vViewPosition.z * 0.35);
hordeFlesh = hordeMask.b;
float hordeSkin = step(0.12, hordeFlesh);
// Close to the lens: pores of the skin, warp and weft of the cloth.
float hordeGrain = 0.0;
if (hordeNear > 0.02) {
  hordeGrain = hordeNoise(vHordeBind * mix(vec3(640.0, 75.0, 640.0), vec3(310.0), hordeSkin)) - 0.5;
  if (hordeSkin < 0.5) hordeGrain += hordeNoise(vHordeBind * vec3(95.0, 640.0, 95.0)) - 0.5;
  hordeGrain *= hordeNear * (1.0 - hordeEyeball);
}
// What is painted black is a hole: nothing in there mirrors the lamp.
vec3 hordeBase = diffuseColor.rgb * hordeTint;
float hordeOpen = max(hordeEyeball, smoothstep(0.0006, 0.005, max(hordeBase.r, max(hordeBase.g, hordeBase.b))));
diffuseColor.rgb *= HORDE_GAIN * hordeTint * (1.0 + hordeGrain * mix(0.34, 0.16, hordeSkin));
{
  // No two of them rot alike: patches of livor on the skin, of filth on the
  // cloth, placed by the instance.
  float spots = hordeNoise(vHordeBind * 8.5 + hordeDecay.x) * 0.65
    + hordeNoise(vHordeBind * 27.0 - hordeDecay.x) * 0.35;
  float spread = smoothstep(0.5, 0.78, spots) * (1.0 - hordeEyeball);
  vec3 livor = mix(vec3(1.0), vec3(0.66, 0.5, 0.56), spread * hordeDecay.y);
  vec3 filth = mix(vec3(1.0), vec3(0.5, 0.42, 0.33), spread * hordeDecay.z);
  diffuseColor.rgb *= mix(filth, livor, hordeSkin);
}
// Wet blood grows from the painted potential with the instance level.
float hordeFresh = smoothstep(1.0 - hordeBlood, 1.13 - hordeBlood,
  hordeMask.r * (0.8 + 0.4 * hordeClot)) * (1.0 - hordeEyeball);
float hordeThick = hordeFresh * (0.45 + 0.75 * hordeClot) * mix(1.6, 1.0, hordeSkin);
float hordeHole = 0.0;
float hordeRaw = 0.0;
for (int i = 0; i < HORDE_WOUNDS; i++) {
  if (hordeWounds[i].w <= 0.0) continue;
  vec4 mark = hordeWound(vHordeBind, hordeWounds[i], hordeWoundDirs[i], float(i) * 7.3 + 1.0, hordeClot);
  hordeHole = max(hordeHole, mark.x);
  hordeRaw = max(hordeRaw, mark.y);
  hordeThick = max(hordeThick, mark.z);
  hordeHeight += mark.w;
}
hordeHeight += hordeGrain * mix(0.00034, 0.00022, hordeSkin) * (1.0 - hordeFresh);
// It gathers in beads.
float hordeBead = 0.5;
if (hordeThick > 0.0) {
  hordeBead = hordeNoise(vHordeBind * 125.0);
  hordeHeight += hordeFresh * hordeBead * 0.0011;
}
// A thin film of blood is red, a thick one nearly black.
diffuseColor.rgb = mix(diffuseColor.rgb * exp(-vec3(0.95, 3.4, 3.6) * hordeThick),
  vec3(0.02, 0.0017, 0.0013), smoothstep(0.4, 1.0, hordeThick) * 0.9);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.046, 0.0045, 0.0037) * (0.4 + 1.1 * hordeClot), hordeRaw * 0.9);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.002, 0.0003, 0.0002), hordeHole);
hordeWet = max(hordeRaw, smoothstep(0.1, 0.6, hordeThick)) * (1.0 - hordeHole);
// Cloth drinks the blood and only glistens where it clots.
float hordeSoaked = (1.0 - hordeSkin) * (1.0 - hordeRaw);
float hordeDrink = hordeSoaked * (0.42 - 0.26 * smoothstep(0.55, 0.8, hordeBead));
// Fibres and dead skin hardly mirror the lamp beside the lens, and a dead eye
// catches it without flashing.
hordeGloss = mix(mix(mix(0.25, 0.6, hordeSkin), 0.35, hordeEyeball) * hordeOpen, 1.0 - 0.6 * hordeSoaked, hordeWet);
hordeFlesh *= 1.0 - 0.7 * hordeWet;
// Nothing mirrors the lamp from inside a bullet hole.
hordeGloss *= 1.0 - hordeHole;
// Fire deaths: black, dry and dull.
diffuseColor.rgb *= mix(1.0, 0.07 + 0.12 * hordeClot, hordeBurn);
hordeGloss *= 1.0 - 0.6 * hordeBurn;
hordeFlesh *= 1.0 - hordeBurn;`;

// Light creeps past the terminator of the skin, the red furthest.
const LIGHTING = /* glsl */ `
void RE_Direct_Horde(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  float facing = dot(geometryNormal, directLight.direction);
  reflectedLight.directDiffuse += hordeFlesh * vec3(0.30, 0.075, 0.045) * exp(-facing * facing * 7.0)
    * directLight.color * BRDF_Lambert(material.diffuseContribution);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Horde`;

const RELIEF = /* glsl */ `
{
  vec3 across = dFdx(vViewPosition), along = dFdy(vViewPosition);
  vec3 r1 = cross(along, normal), r2 = cross(normal, across);
  float area = dot(across, r1);
  // vViewPosition points at the lens: both products change sign twice.
  vec3 slope = sign(area) * (dFdx(hordeHeight) * r1 + dFdy(hordeHeight) * r2);
  normal = normalize(abs(area) * normal + clamp(slope, -abs(area) * 1.6, abs(area) * 1.6));
}`;

/** Configure a shared template material; instances call instanceMaterial(). */
export function prepareHordeMaterial(material, { mobile = false } = {}) {
  material.userData.hordeMobile = mobile;
  material.onBeforeCompile = function (shader) {
    const u = this.userData.hordeUniforms || hordeUniforms();
    Object.assign(shader.uniforms, u);
    shader.defines ||= {};
    shader.defines.HORDE_WOUNDS = WOUNDS;
    shader.defines.HORDE_GAIN = GAIN.toFixed(2);
    if (this.userData.hordeMobile) shader.defines.HORDE_MOBILE = 1;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vHordeBind;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvHordeBind = position;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>${PARS}`)
      .replace("#include <map_fragment>", `#include <map_fragment>${SURFACE}`)
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor - hordeDecay.w * hordeFlesh * (0.4 + hordeClot) * (1.0 - hordeEyeball), 0.12, 1.0);
roughnessFactor = mix(roughnessFactor, 0.28 + 0.22 * (hordeClot - 0.4) + hordeDrink, hordeWet * 0.9);
roughnessFactor = mix(roughnessFactor, 0.92, hordeBurn);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>${RELIEF}`,
      )
      .replace(
        "#include <lights_physical_pars_fragment>",
        `#include <lights_physical_pars_fragment>${LIGHTING}`,
      )
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
material.specularColor *= hordeGloss;
material.specularColorBlended *= hordeGloss;
material.specularF90 *= hordeGloss;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += hordeEye * hordeEyeball;`,
      );
  };
  material.customProgramCacheKey = function () {
    return `${VERSION}:${this.userData.hordeMobile ? 1 : 0}`;
  };
  material.needsUpdate = true;
  return material;
}

/** Per-instance clone sharing textures and program. */
export function instanceMaterial(template) {
  const material = template.clone();
  material.onBeforeCompile = template.onBeforeCompile;
  material.customProgramCacheKey = template.customProgramCacheKey;
  material.userData.hordeMobile = template.userData.hordeMobile;
  material.userData.hordeUniforms = hordeUniforms();
  return material;
}

/** Record a bullet path in bind space (ring buffer of WOUNDS). */
export function addWound(material, bindPosition, bindDirection, radius) {
  const u = material.userData.hordeUniforms;
  if (!u) return;
  const index = (material.userData.hordeNextWound || 0) % WOUNDS;
  material.userData.hordeNextWound = index + 1;
  // A hole made for a chest would swallow a wrist or a hand.
  const limb = Math.min(
    1,
    Math.max(0, (Math.abs(bindPosition.x) - 0.24) / 0.3),
  );
  u.hordeWounds.value[index].set(
    bindPosition.x,
    bindPosition.y,
    bindPosition.z,
    radius * (1 - 0.65 * limb),
  );
  u.hordeWoundDirs.value[index].set(
    bindDirection.x,
    bindDirection.y,
    bindDirection.z,
    seconds(),
  );
}
