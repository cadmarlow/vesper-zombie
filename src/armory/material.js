import * as T from "three";
import { DULL_FRAGMENT } from "../dull.js";

// Weapon surfaces. Each weapon has two maps in its own UV atlas, made by
// scripts/armory/blender/relief.py: a normal map (rounded edges, engravings,
// checkering, scratches, dents) and a wear map with R ambient occlusion,
// G bare metal, B dirt, A tone (heat, grain of the wood; 1 leaves the finish
// alone). The shader adds what an atlas cannot hold: tiling grain, grease
// and dried blood on the second UV set, and the animated camouflage. One
// program serves every finish; finishes differ by uniforms.

export const UV_RANGE = 16; // matches kit.UV_RANGE
const MAPS = ["grunge", "micro", "stipple", "checker", "weave", "hide", "gore"];
let library = null;
let libraryKey = "";

export function prepareArmoryMaps(mobile = false) {
  const size = mobile ? 256 : 512;
  const key = String(size);
  if (library && libraryKey === key) return library;
  libraryKey = key;
  const loader = new T.TextureLoader();
  library = Promise.all(
    MAPS.map((name) =>
      loader
        .loadAsync(`/textures/armory/${name}-${size}.webp`)
        .then((texture) => {
          texture.wrapS = texture.wrapT = T.RepeatWrapping;
          texture.colorSpace = T.NoColorSpace;
          texture.anisotropy = 8;
          texture.userData.sharedSurface = true;
          return [name, texture];
        })
        .catch((error) => {
          console.warn(`Armory detail map unavailable: ${name}`, error);
          return [name, null];
        }),
    ),
  ).then((entries) => {
    const maps = Object.fromEntries(entries);
    if (entries.some(([, t]) => !t)) library = null;
    return maps;
  });
  return library;
}

/** Surface presets, keyed by the material names written by the Blender kit. */
export const FINISHES = {
  // Black nitride slide and carbon steel parts.
  steel: {
    color: 0x4f4c48,
    metalness: 0.5,
    roughness: 0.43,
    detail: "micro",
    tile: 1.2,
    normal: 0.2,
    edge: 0xa39e96,
    edgeMetal: 0.7,
    edgeRough: 0.3,
    wear: 0.9,
    cavity: 0.85,
    smudge: 0.45,
    ao: 1,
    tone: 0x1f1c20,
  },
  steel_dark: {
    color: 0x403e3b,
    metalness: 0.45,
    roughness: 0.48,
    detail: "micro",
    tile: 1.2,
    normal: 0.2,
    edge: 0xaaa59e,
    edgeMetal: 0.7,
    edgeRough: 0.32,
    wear: 0.85,
    cavity: 0.85,
    smudge: 0.45,
    ao: 1,
    tone: 0x1b191c,
  },
  // Stainless: barrels, bushings, triggers, screws.
  steel_bright: {
    color: 0xa5a29d,
    metalness: 0.8,
    roughness: 0.29,
    detail: "micro",
    tile: 1.6,
    normal: 0.14,
    edge: 0xcfcbc4,
    edgeMetal: 0.8,
    edgeRough: 0.18,
    wear: 0.4,
    cavity: 0.8,
    smudge: 0.55,
    ao: 1,
    tone: 0x54443f,
  },
  // Cerakoted aluminium: frames and receivers.
  alloy: {
    color: 0x403e3b,
    metalness: 0.15,
    roughness: 0.55,
    detail: "micro",
    tile: 1.0,
    normal: 0.16,
    edge: 0xaba8a3,
    edgeMetal: 0.7,
    edgeRough: 0.3,
    wear: 0.9,
    cavity: 0.8,
    smudge: 0.3,
    ao: 1,
    tone: 0x191a1b,
  },
  // Sage paint baked over aluminium: sniper chassis.
  alloy_grey: {
    color: 0x494d3b,
    metalness: 0,
    roughness: 0.6,
    detail: "micro",
    tile: 1.0,
    normal: 0.16,
    edge: 0xa8a7a0,
    edgeMetal: 0.6,
    edgeRough: 0.34,
    wear: 0.9,
    cavity: 0.85,
    smudge: 0.3,
    ao: 1,
    tone: 0x1d1e16,
  },
  polymer: {
    color: 0x27292a,
    metalness: 0,
    roughness: 0.62,
    detail: "stipple",
    tile: 0.6,
    normal: 0.14,
    edge: 0x3b3e41,
    edgeMetal: 0,
    edgeRough: 0.45,
    wear: 0.6,
    cavity: 0.7,
    smudge: 0.35,
    ao: 1,
    tone: 0x121314,
  },
  polymer_grip: {
    color: 0x242627,
    metalness: 0,
    roughness: 0.74,
    detail: "stipple",
    tile: 1,
    normal: 0.3,
    edge: 0x35383b,
    edgeMetal: 0,
    edgeRough: 0.55,
    wear: 0.5,
    cavity: 0.7,
    smudge: 0.2,
    ao: 1,
    tone: 0x101112,
  },
  polymer_tan: {
    color: 0x6b5b45,
    metalness: 0,
    roughness: 0.64,
    detail: "stipple",
    tile: 0.6,
    normal: 0.12,
    edge: 0x8b7b63,
    edgeMetal: 0,
    edgeRough: 0.5,
    wear: 0.6,
    cavity: 0.8,
    smudge: 0.3,
    ao: 1,
    tone: 0x32291f,
  },
  rubber: {
    color: 0x1c1c1c,
    metalness: 0,
    roughness: 0.86,
    detail: "stipple",
    tile: 1.8,
    normal: 0.35,
    edge: 0x262626,
    edgeMetal: 0,
    edgeRough: 0.8,
    wear: 0.3,
    cavity: 0.7,
    smudge: 0.1,
    ao: 1,
    tone: 0x0e0e0e,
  },
  g10: {
    color: 0x474c3e,
    metalness: 0,
    roughness: 0.55,
    detail: "stipple",
    tile: 0.9,
    normal: 0.12,
    edge: 0x585c52,
    edgeMetal: 0,
    edgeRough: 0.4,
    wear: 0.5,
    cavity: 0.8,
    smudge: 0.25,
    ao: 1,
    tone: 0x15170f,
  },
  wood: {
    color: 0x744a2e,
    metalness: 0,
    roughness: 0.52,
    detail: "micro",
    tile: 0.8,
    normal: 0.12,
    edge: 0x8d6b4a,
    edgeMetal: 0,
    edgeRough: 0.28,
    wear: 0.45,
    cavity: 0.8,
    smudge: 0.3,
    ao: 1,
    tone: 0x28160d,
  },
  brass: {
    color: 0xc4943f,
    metalness: 1,
    roughness: 0.33,
    detail: "micro",
    tile: 2,
    normal: 0.12,
    edge: 0xf0cd84,
    edgeMetal: 1,
    edgeRough: 0.18,
    wear: 0.4,
    cavity: 0.6,
    smudge: 0.4,
    ao: 1,
    tone: 0x5b3d1c,
  },
  copper: {
    color: 0xc0714a,
    metalness: 1,
    roughness: 0.3,
    detail: "micro",
    tile: 2,
    normal: 0.1,
    edge: 0xe9a07a,
    edgeMetal: 1,
    edgeRough: 0.2,
    wear: 0.3,
    cavity: 0.5,
    smudge: 0.3,
    ao: 1,
    tone: 0x4d2918,
  },
  shell_red: {
    color: 0x64140f,
    metalness: 0,
    roughness: 0.52,
    detail: "micro",
    tile: 2,
    normal: 0.25,
    edge: 0x8f4a3d,
    edgeMetal: 0,
    edgeRough: 0.35,
    wear: 0.4,
    cavity: 0.5,
    smudge: 0.3,
    ao: 1,
  },
  gold: {
    color: 0xc08c38,
    metalness: 1,
    roughness: 0.3,
    detail: "micro",
    tile: 1.5,
    normal: 0.12,
    edge: 0xffdc8f,
    edgeMetal: 1,
    edgeRough: 0.14,
    wear: 0.4,
    cavity: 0.85,
    smudge: 0.35,
    ao: 1,
    tone: 0x4a2f12,
  },
  bone: {
    color: 0xc9bd9f,
    metalness: 0,
    roughness: 0.5,
    detail: "micro",
    tile: 1,
    normal: 0.1,
    edge: 0xefe9d8,
    edgeMetal: 0,
    edgeRough: 0.4,
    wear: 0.2,
    cavity: 0.85,
    smudge: 0.2,
    ao: 1,
    tone: 0x6b5232,
  },
  cloth: {
    color: 0x2d2f28,
    metalness: 0,
    roughness: 0.92,
    detail: "stipple",
    tile: 2,
    normal: 0.3,
    edge: 0x3d4036,
    edgeMetal: 0,
    edgeRough: 0.9,
    wear: 0.2,
    cavity: 0.4,
    smudge: 0,
    ao: 1,
  },
  obsidian: {
    color: 0x0b0c0f,
    metalness: 0.4,
    roughness: 0.14,
    detail: "micro",
    tile: 1,
    normal: 0.12,
    edge: 0x2a2e36,
    edgeMetal: 0.6,
    edgeRough: 0.1,
    wear: 0.3,
    cavity: 0.4,
    smudge: 0.3,
    ao: 1,
    tone: 0x1c1f28,
  },
  // Self-lit parts: sights, fibres, energy.
  tritium: {
    color: 0x0c140a,
    emissive: 0x7dff4a,
    emissiveIntensity: 2.4,
    roughness: 0.3,
    ao: 0,
  },
  fiber: {
    color: 0x2a0c02,
    emissive: 0xff5a14,
    emissiveIntensity: 1.8,
    roughness: 0.3,
    ao: 0,
  },
  emitter: {
    color: 0x04100d,
    emissive: 0x5dffd8,
    emissiveIntensity: 2.6,
    roughness: 0.3,
    ao: 0,
  },
  // Black behind an anti-reflective coating: only a faint green comes back.
  lens: { color: 0x2c4a3a, metalness: 1, roughness: 0.26, ao: 0.4 },
  glass: { color: 0x0a0f0e, metalness: 0.1, roughness: 0.05, ao: 0.4 },
};

const shared = {
  time: { value: 0 },
};
/** Advance the animated finishes (camouflage, energy). */
export function tickArmory(time) {
  shared.time.value = time;
}

// Transfiguration tiers: what shines in the cracks and how strongly, the share
// of them that is still alight, and how far the steel was tempered (0 straw ..
// 1 pale blue).
export const CAMO = [
  null,
  { vein: 0xffa53a, glow: 2.2, open: 0.2, temper: 0.2 },
  { vein: 0xc050ff, glow: 2.3, open: 0.3, temper: 0.52 },
  { vein: 0x6ff6ff, glow: 2, open: 0.34, temper: 0.8 },
];
// It spares the ammunition, the lenses, china and living glass.
const SPARED = new Set([
  "brass",
  "copper",
  "shell_red",
  "lens",
  "ampoule",
  "phial",
  "porcelain",
]);

const VERTEX_HEAD = `
#ifndef USE_UV1
attribute vec2 uv1;
#endif
varying vec2 vWearUv;
varying vec2 vArmoryUv;
varying vec3 vArmoryPos;
`;
const VERTEX_BODY = `
vWearUv = uv;
vArmoryUv = uv1 * ${UV_RANGE.toFixed(1)};
// Every mesh of a model is stored at a scale of its own.
vArmoryPos = position * length(modelViewMatrix[0].xyz);
`;
const FRAGMENT_HEAD = `
varying vec2 vWearUv;
varying vec2 vArmoryUv;
#ifdef USE_WEAR
uniform sampler2D wearMap;
#endif
varying vec3 vArmoryPos;
uniform sampler2D grungeMap;
uniform sampler2D detailMap;
uniform sampler2D goreMap;
uniform vec2 detailParams; // repeats and strength of the grain
uniform vec2 weaponFilth; // blood, dirt
uniform vec4 wearParams; // wear, cavity, smudge, ao
uniform vec3 toneColor;
uniform vec3 edgeColor;
uniform vec2 edgeSurface; // metalness, roughness of the worn edge
uniform float grungeTile;
uniform float armoryTime;
// The second UV set is turned at random against the atlas: the grain gets its
// own frame, from the way its coordinates run across the screen.
vec3 armoryGrain(vec3 n, vec3 at, vec2 st, vec2 tilt) {
  vec3 a = cross(dFdy(at), n), b = cross(n, dFdx(at));
  vec2 s0 = dFdx(st), s1 = dFdy(st);
  vec3 u = a * s0.x + b * s1.x, v = a * s0.y + b * s1.y;
  float k = inversesqrt(max(max(dot(u, u), dot(v, v)), 1e-14));
  return normalize(n + (u * tilt.x + v * tilt.y) * k);
}
#ifdef USE_CAMO
uniform vec3 camoVein;
uniform vec3 camoFire; // glow, share of open cracks, temper
vec3 armoryHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
// Cracks between the cells of a mineral. Widths are in metres and weighed
// against what a pixel covers: a thin crack gets fainter with distance, it does
// not break into dots. x: light of the open ones, y: the black of the gaps,
// z: light on the metal beside them, w: heat around them.
vec4 armoryCracks(vec3 at, float time, float open) {
  vec3 ax = dFdx(at), ay = dFdy(at), skin = cross(ax, ay), p = at * 40.0;
  skin /= max(length(skin), 1e-12);
  p += 0.35 * abs(fract(p.yzx * 0.9 + vec3(0.1, 0.4, 0.7)) - 0.5);
  p += 0.07 * abs(fract(p.zxy * 3.7 + vec3(0.3, 0.9, 0.2)) - 0.5);
  p += 0.02 * abs(fract(p.yzx * 11.0) - 0.5);
  // The eight nearest cells only: a quarter of the cost of all twenty-seven, and
  // what they miss just leaves a crack with an open end.
  vec3 cell = floor(p - 0.5), f = p - 0.5 - cell, near = vec3(9.0);
  float best = 99.0, key = 0.0;
  for (int i = 0; i < 8; i++) {
    vec3 o = vec3(i & 1, (i >> 1) & 1, i >> 2), h = armoryHash(cell + o), r = o + (h - 0.5) * 0.86 - f;
    float d = dot(r, r);
    if (d < best) { best = d; near = r; key = dot(h, vec3(1.7, 2.9, 4.1)); }
  }
  // They come in clusters, and glow like embers: here and there, slowly moving.
  open *= 1.0 + 0.85 * sin(dot(p, vec3(0.9, 0.6, 0.35)) + 2.0 * sin(dot(p, vec3(-0.4, 0.7, 0.5))));
  float ember = 0.5 + 0.25 * sin(dot(p, vec3(7.1, 8.3, 4.7))) + 0.25 * sin(dot(p, vec3(-4.9, 3.7, 6.1)) + time * 0.7);
  ember = smoothstep(0.1, 0.9, ember);
  float light = 0.0, gap = 0.0, reach = 0.0;
  for (int i = 0; i < 8; i++) {
    vec3 o = vec3(i & 1, (i >> 1) & 1, i >> 2), h = armoryHash(cell + o), r = o + (h - 0.5) * 0.86 - f, way = r - near;
    float far = length(way);
    if (far < 1e-3) continue;
    way /= far;
    float edge = dot(0.5 * (near + r), way) / 40.0;
    if (edge > 0.007) continue;
    // The same number from both sides of a crack: its fate.
    float fate = fract(key + dot(h, vec3(1.7, 2.9, 4.1)));
    // One that runs just under the surface does not show.
    float lean = dot(way, skin), across = sqrt(max(1.0 - lean * lean, 0.0)), shown = smoothstep(0.35, 0.65, across);
    float lit = smoothstep(0.0, 0.22, open - fate) * shown;
    float wide = mix(0.07, 0.17 + 0.17 * ember, lit) * 1e-3 * across;
    float px = max(abs(dot(ax, way)) + abs(dot(ay, way)), 1e-6);
    float line = max(min(edge + 0.5 * px, wide) - max(edge - 0.5 * px, -wide), 0.0) / px;
    light = max(light, line * lit);
    gap = max(gap, max(line, 0.5 - edge * 600.0) * step(fate, 0.7) * shown);
    reach = max(reach, lit * (1.0 - edge / 0.007));
  }
  ember = mix(0.1, 1.0, ember) * (0.75 + 0.25 * sin(time * 0.9 + dot(p, vec3(0.31, 0.23, 0.57))));
  return vec4(light * ember, gap, pow(reach, 6.0) * ember, reach * reach);
}
// Oxide on hot steel: straw, bronze, purple, blue, then pale again.
vec3 armoryTemper(float t) {
  vec3 c = mix(vec3(0.152, 0.124, 0.084), vec3(0.16, 0.086, 0.034), smoothstep(0.0, 0.25, t));
  c = mix(c, vec3(0.128, 0.056, 0.104), smoothstep(0.25, 0.48, t));
  c = mix(c, vec3(0.04, 0.072, 0.168), smoothstep(0.45, 0.7, t));
  return mix(c, vec3(0.128, 0.168, 0.192), smoothstep(0.7, 1.0, t));
}
#endif
`;
const FRAGMENT_COLOR = `
vec4 grunge = texture2D(grungeMap, vArmoryUv * grungeTile);
#ifdef USE_WEAR
vec4 armoryBake = texture2D(wearMap, vWearUv);
#else
vec4 armoryBake = vec4(1.0, 0.0, 0.0, 1.0);
#endif
vec4 armoryStain = texture2D(goreMap, vArmoryUv * 0.11);
vec4 armoryBroad = texture2D(grungeMap, vArmoryUv * 0.083 + 0.37);
float armoryAo = armoryBake.r;
// A worn finish is burnished first, then bare; the border of the bare metal
// is nibbled by the grain of the finish.
float armoryWear = armoryBake.g * (0.5 + 0.6 * wearParams.x);
armoryWear = saturate(armoryWear + (grunge.b - 0.5) * 1.8 * armoryWear * armoryWear * (1.0 - armoryWear));
armoryWear = max(armoryWear, grunge.g * wearParams.x * 0.1);
float armoryBare = smoothstep(0.2, 0.9, armoryWear);
float armoryGrime = clamp(armoryBake.b * (0.75 + 0.5 * grunge.a), 0.0, 1.0) * wearParams.y * weaponFilth.y;
float armoryGore = armoryStain.r * smoothstep(0.42, 0.7, armoryBroad.r * 0.7 + armoryBroad.a * 0.45) * weaponFilth.x * wearParams.w;
float armoryCrust = smoothstep(0.42, 0.85, armoryGore);
diffuseColor.rgb = mix(toneColor, diffuseColor.rgb, armoryBake.a);
#ifdef USE_CAMO
// Transfiguration: a fire has burnt the coating off what is metal underneath
// and tempered it; the rest is charred.
vec4 crack = armoryCracks(vArmoryPos, armoryTime, camoFire.y);
float burnt = step(0.3, edgeSurface.x);
float temper = camoFire.z + crack.w * 0.3 + 0.14 * sin(vArmoryPos.z * 61.0 + 2.0 * sin(vArmoryPos.y * 83.0 + vArmoryPos.x * 47.0))
  + 0.07 * sin(vArmoryPos.x * 190.0 + vArmoryPos.y * 130.0 + 3.0 * sin(vArmoryPos.z * 140.0))
  - 0.1 * (1.0 - saturate(dot(normalize(vNormal), normalize(vViewPosition))));
diffuseColor.rgb = mix(diffuseColor.rgb * 0.45, armoryTemper(temper) * mix(0.5, 1.0, armoryBake.a), burnt);
#endif
diffuseColor.rgb = mix(diffuseColor.rgb, edgeColor * mix(0.7, 1.0, armoryBake.a), armoryBare);
diffuseColor.rgb *= 0.9 + grunge.a * 0.2;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.034, 0.029, 0.023), armoryGrime * 0.85);
// Thin blood filters what is under it, thick blood hides it.
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.36, 0.1, 0.07) + vec3(0.005, 0.0009, 0.0006), smoothstep(0.05, 0.38, armoryGore));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.017, 0.0026, 0.0019), armoryCrust);
#ifdef USE_CAMO
diffuseColor.rgb *= 1.0 - 0.85 * crack.y;
#endif
`;
const FRAGMENT_SURFACE = `
roughnessFactor = mix(roughnessFactor, edgeSurface.y, armoryWear);
#ifdef USE_CAMO
metalnessFactor = mix(metalnessFactor, 0.85, burnt);
#endif
metalnessFactor = mix(metalnessFactor, edgeSurface.x, armoryBare);
// Smudges and fingerprints polish or dull the finish in patches.
roughnessFactor *= mix(1.0, 0.72 + grunge.r * 0.62, wearParams.z);
roughnessFactor = mix(roughnessFactor, 0.88, armoryGrime * 0.8);
roughnessFactor = mix(roughnessFactor, 0.42, smoothstep(0.1, 0.6, armoryGore) * 0.8);
roughnessFactor = clamp(roughnessFactor, 0.04, 1.0);
metalnessFactor *= (1.0 - armoryGrime * 0.85) * (1.0 - armoryCrust);
`;
const FRAGMENT_NORMAL = `
#ifdef USE_NORMALMAP_TANGENTSPACE
normal = armoryGrain(normal, -vViewPosition, vArmoryUv, (texture2D(detailMap, vArmoryUv * detailParams.x).xy * 2.0 - 1.0) * detailParams.y);
#endif
`;
const FRAGMENT_EMISSIVE = `
#ifdef USE_CAMO
totalEmissiveRadiance += camoVein * camoFire.x * (crack.x + crack.z * 0.03) * (1.0 - armoryGrime * 0.5) * (1.0 - armoryCrust);
#endif
`;
const FRAGMENT_OCCLUSION = `
{
  float occlusion = mix(1.0, armoryAo, wearParams.w);
  reflectedLight.indirectDiffuse *= occlusion;
  reflectedLight.indirectSpecular *= occlusion * occlusion;
  // No shadow maps on the view model: occlusion also grounds direct light
  // in crevices, under the slide and inside the guard.
  reflectedLight.directDiffuse *= mix(1.0, occlusion, 0.7);
  reflectedLight.directSpecular *= mix(1.0, occlusion, 0.55);
}
`;

const cache = new Map();

/** Dried blood and dirt on the weapons (0 clean .. 1 filthy). */
export const WEAPON_FILTH = { gore: 0.6, dirt: 1 };

/**
 * Material for one finish. Materials are cached per finish, camouflage tier
 * and weapon, and shared by every model of a session. `surface` holds the
 * two maps of the weapon, or null while they load. `shade` darkens it for the
 * lamps of the level, far stronger than those of the view model.
 */
export function armoryMaterial(
  name,
  maps,
  { camo = 0, surface = null, shade = 1 } = {},
) {
  const base = name.replace(/\.\d+$/, "");
  const f = FINISHES[base] || FINISHES.steel;
  const tier = f.emissive || SPARED.has(base) ? 0 : camo;
  const wearMap = surface?.wear || null;
  const key = `${base}|${tier}|${shade}|${wearMap?.uuid || "-"}`;
  if (cache.has(key)) return cache.get(key);
  const shaded = (color) => new T.Color(color).multiplyScalar(shade);
  const material = new T.MeshStandardMaterial({
    color: shaded(f.color),
    metalness: f.metalness ?? 0,
    roughness: f.roughness ?? 0.5,
    emissive: f.emissive ?? 0x000000,
    emissiveIntensity: f.emissiveIntensity ?? 1,
    normalMap: surface?.normal || null,
  });
  material.name = `armory-${base}`;
  const camoTier = CAMO[tier];
  const uniforms = {
    wearMap: { value: wearMap },
    grungeMap: { value: maps?.grunge || null },
    detailMap: { value: maps?.[f.detail || "micro"] || null },
    goreMap: { value: maps?.gore || null },
    detailParams: { value: new T.Vector2(f.tile ?? 1, f.normal ?? 0) },
    weaponFilth: {
      value: new T.Vector2(WEAPON_FILTH.gore, WEAPON_FILTH.dirt),
    },
    toneColor: { value: shaded(f.tone ?? f.color) },
    wearParams: {
      value: new T.Vector4(
        f.wear ?? 0,
        f.cavity ?? 0,
        f.smudge ?? 0,
        f.ao ?? 1,
      ),
    },
    edgeColor: { value: shaded(f.edge ?? f.color) },
    edgeSurface: {
      value: new T.Vector2(
        f.edgeMetal ?? f.metalness ?? 0,
        f.edgeRough ?? f.roughness ?? 0.5,
      ),
    },
    grungeTile: { value: 0.45 },
    armoryTime: shared.time,
    camoVein: { value: new T.Color(camoTier?.vein ?? 0) },
    camoFire: {
      value: new T.Vector3(
        camoTier?.glow ?? 0,
        camoTier?.open ?? 0,
        camoTier?.temper ?? 0,
      ),
    },
  };
  material.userData.armory = { finish: base, uniforms, dull: shade < 1 };
  material.userData.sharedSurface = true;
  if (wearMap) material.defines = { ...material.defines, USE_WEAR: "" };
  if (camoTier) material.defines = { ...material.defines, USE_CAMO: "" };
  const usable = !!uniforms.grungeMap.value;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    if (!usable) shader.defines.ARMORY_NO_GRUNGE = "";
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`)
      .replace("#include <uv_vertex>", `#include <uv_vertex>\n${VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>\n${usable ? FRAGMENT_COLOR : FRAGMENT_COLOR.replace("texture2D(grungeMap, vArmoryUv * grungeTile)", "vec4(0.5)")}`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>\n${FRAGMENT_SURFACE}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>\n${FRAGMENT_NORMAL}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\n${FRAGMENT_EMISSIVE}`,
      )
      .replace(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>\n${FRAGMENT_OCCLUSION}`,
      );
    if (shade < 1)
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_physical_fragment>",
        DULL_FRAGMENT,
      );
  };
  material.customProgramCacheKey = () =>
    `vesper-armory-5|${usable ? 1 : 0}|${shade < 1 ? 1 : 0}`;
  // A finish may add something of its own: see vessel.js.
  f.dress?.(material);
  cache.set(key, material);
  return material;
}

export function releaseArmoryMaterials() {
  for (const material of cache.values()) {
    material.userData.sharedSurface = false;
    material.dispose();
  }
  cache.clear();
}

// ------------------------------------------------------- first-person arms
// Gloves, bare fingertips, wrists and sleeves share one atlas baked by
// scripts/armory/blender/arms: colour, normal, and a surface map with
// R ambient occlusion, G roughness, B what it is made of (0 skin, 0.3 smooth
// plastic, 0.5 leather, 1 cloth). The shader adds what an atlas cannot hold: weave and
// pores, the wet, and stains that differ from one arm to the other.

/**
 * Brightness of the hands and sleeves, by what they are made of. This is the
 * one place to calibrate them against the lights of the game: plain factors
 * on the albedo, the same for both renderers.
 */
export const ARMS_GAIN = { skin: 1, gloves: 1, sleeves: 1 };

/** What the arms went through: blood, dust, rain (0 clean .. 1 drenched). */
export const ARMS_FILTH = { gore: 0.8, dust: 0.5, wet: 0.6 };

/** Repeats of the 32 mm cloth tile across the second UV set (1.024 m). */
export const ARMS_TILES = 32;

const ARMS_VERTEX = `
vWearUv = uv;
vArmoryUv = uv1 * ${ARMS_TILES.toFixed(1)};
vArmoryPos = position;
`;
const ARMS_HEAD = `
varying vec2 vWearUv;
varying vec2 vArmoryUv;
varying vec3 vArmoryPos;
uniform sampler2D wearMap;
uniform sampler2D grungeMap;
uniform sampler2D weaveMap;
uniform sampler2D hideMap;
uniform sampler2D goreMap;
uniform vec4 armsFilth; // which arm, gore, dust, wet
uniform vec3 armsGain; // skin, gloves, sleeves
`;
const ARMS_COLOR = `
vec3 armsBake = texture2D(wearMap, vWearUv).rgb;
float armsCloth = smoothstep(0.62, 0.88, armsBake.b);
float armsSkin = 1.0 - smoothstep(0.06, 0.2, armsBake.b);
float armsGear = (1.0 - armsCloth) * (1.0 - armsSkin);
float armsHide = armsGear * smoothstep(0.36, 0.46, armsBake.b);
vec3 armsWeave = texture2D(weaveMap, vArmoryUv).rgb;
vec3 armsGrain = texture2D(hideMap, vArmoryUv * 1.25).rgb;
vec4 armsSmudge = texture2D(grungeMap, vArmoryUv * 0.19 + armsFilth.x * 0.31);
// Stains ignore the seams of the atlas: they follow the arm in space.
vec2 armsPanel = vArmoryPos.xy + vArmoryPos.z * vec2(0.47, 0.81);
vec4 armsStain = texture2D(goreMap, armsPanel * 1.9 + armsFilth.x * vec2(0.37, 0.21));
vec4 armsBroad = texture2D(grungeMap, armsPanel * 0.83 + armsFilth.x * vec2(0.23, 0.41));
float armsSoak = smoothstep(0.38, 0.72, armsBroad.a * 0.75 + armsSmudge.a * 0.35) * armsFilth.w;
float armsGore = armsStain.r * smoothstep(0.25, 0.6, armsBroad.r * 0.7 + armsSmudge.a * 0.4) * armsFilth.y;
float armsDust = armsStain.a * (0.35 + 0.65 * armsBake.r) * armsFilth.z;
vec3 armsTint = diffuseColor.rgb;
armsTint *= mix(1.0, 0.62 + 0.62 * armsWeave.b, armsCloth);
armsTint *= mix(1.0, 0.72 + 0.5 * armsGrain.b, armsHide);
armsTint *= mix(1.0, 0.9 + 0.18 * armsGrain.b, armsSkin);
armsTint = mix(armsTint, vec3(0.088, 0.076, 0.06), armsDust * 0.34 * (1.0 - armsSoak) * (1.0 - 0.6 * armsSkin));
armsTint *= mix(1.0, 0.56, armsSoak * armsCloth);
// Thin blood filters what is under it, thick blood hides it.
armsTint = mix(armsTint, armsTint * vec3(0.44, 0.1, 0.07) + vec3(0.005, 0.0008, 0.0005), smoothstep(0.04, 0.38, armsGore));
armsTint = mix(armsTint, vec3(0.017, 0.0026, 0.0019), smoothstep(0.42, 0.85, armsGore) * mix(1.0, 0.7, armsCloth));
diffuseColor.rgb = armsTint * (armsGain.x * armsSkin + armsGain.y * armsGear + armsGain.z * armsCloth);
`;
const ARMS_SURFACE = `
roughnessFactor = armsBake.g;
roughnessFactor += (0.5 - armsGrain.b) * 0.3 * armsHide + (0.45 - armsGrain.b) * 0.16 * armsSkin;
roughnessFactor -= (armsSmudge.r - 0.4) * 0.16 * (1.0 - armsCloth);
roughnessFactor = mix(roughnessFactor, mix(0.3, 0.52, armsCloth), armsSoak * mix(0.5, 0.75, armsCloth));
roughnessFactor = mix(roughnessFactor, mix(0.27, 0.6, armsCloth), smoothstep(0.1, 0.6, armsGore) * 0.8);
roughnessFactor = clamp(roughnessFactor, 0.1, 1.0);
metalnessFactor = 0.0;
`;
const ARMS_NORMAL = `
#ifdef USE_NORMALMAP_TANGENTSPACE
{
  vec2 bump = (armsWeave.rg * 2.0 - 1.0) * 0.6 * armsCloth * (1.0 - 0.35 * armsSoak);
  bump += (armsGrain.rg * 2.0 - 1.0) * (0.42 * armsHide + 0.24 * armsSkin);
  normal = normalize(normal + tbn[0] * bump.x + tbn[1] * bump.y);
  // Relief must not turn away from the eye: it would shade as a black hole.
  vec3 toEye = normalize(vViewPosition);
  normal = normalize(normal + toEye * max(0.0, 0.1 - dot(normal, toEye)));
}
#endif
`;
const ARMS_SHEEN = `
// Loose fibres catch the light at grazing angles, until they are wet.
material.sheenColor = vec3(0.15, 0.15, 0.135) * armsCloth * (1.0 - 0.8 * armsSoak) + vec3(0.06, 0.035, 0.025) * armsSkin;
material.sheenRoughness = 0.48;
`;
const ARMS_OCCLUSION = `
{
  // Light that enters the skin comes out red in the folds.
  vec3 deep = mix(vec3(armsBake.r), pow(vec3(armsBake.r), vec3(0.8, 1.0, 1.08)), armsSkin);
  reflectedLight.indirectDiffuse *= deep;
  reflectedLight.indirectSpecular *= armsBake.r * armsBake.r;
  reflectedLight.directDiffuse *= mix(vec3(1.0), deep, 0.75);
  reflectedLight.directSpecular *= mix(1.0, armsBake.r, 0.75);
  #ifdef USE_SHEEN
  sheenSpecularDirect *= armsBake.r;
  sheenSpecularIndirect *= armsBake.r;
  #endif
}
`;

let armsLibrary = null;
let armsLibraryKey = 0;
/** Baked maps of the arms and the tiling details they share with weapons. */
export function prepareArmsMaps(mobile = false) {
  const size = mobile ? 1024 : 2048;
  if (armsLibrary && armsLibraryKey === size) return armsLibrary;
  armsLibraryKey = size;
  const loader = new T.TextureLoader();
  const load = (name) =>
    loader
      .loadAsync(`/models/armory/gloves-${name}-${size}.webp`)
      .then((texture) => {
        texture.flipY = false;
        texture.anisotropy = 8;
        if (name === "color") texture.colorSpace = T.SRGBColorSpace;
        texture.userData.sharedSurface = true;
        return texture;
      });
  armsLibrary = Promise.all([
    prepareArmoryMaps(mobile),
    ...["color", "normal", "surface"].map(load),
  ])
    .then(([details, color, normal, surface]) => ({
      ...details,
      color,
      normal,
      surface,
    }))
    .catch((error) => {
      armsLibrary = null;
      throw error;
    });
  return armsLibrary;
}

/** Material of one arm; `arm` is -1 for the left one and 1 for the right. */
export function armsMaterial(maps, arm) {
  const material = new T.MeshPhysicalMaterial({
    map: maps.color,
    normalMap: maps.normal,
    roughness: 0.8,
    metalness: 0,
    sheen: 1,
    sheenColor: 0x262622,
    sheenRoughness: 0.48,
  });
  material.name = "armory-arms";
  const uniforms = {
    wearMap: { value: maps.surface },
    grungeMap: { value: maps.grunge },
    weaveMap: { value: maps.weave },
    hideMap: { value: maps.hide },
    goreMap: { value: maps.gore },
    armsFilth: {
      value: new T.Vector4(
        arm,
        ARMS_FILTH.gore,
        ARMS_FILTH.dust,
        ARMS_FILTH.wet,
      ),
    },
    armsGain: {
      value: new T.Vector3(ARMS_GAIN.skin, ARMS_GAIN.gloves, ARMS_GAIN.sleeves),
    },
  };
  material.userData.armory = { finish: "arms", uniforms };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`)
      .replace("#include <uv_vertex>", `#include <uv_vertex>\n${ARMS_VERTEX}`);
    const after = {
      common: ARMS_HEAD,
      color_fragment: ARMS_COLOR,
      metalnessmap_fragment: ARMS_SURFACE,
      normal_fragment_maps: ARMS_NORMAL,
      lights_physical_fragment: ARMS_SHEEN,
      aomap_fragment: ARMS_OCCLUSION,
    };
    for (const [chunk, code] of Object.entries(after))
      shader.fragmentShader = shader.fragmentShader.replace(
        `#include <${chunk}>`,
        `#include <${chunk}>\n${code}`,
      );
  };
  material.customProgramCacheKey = () => "vesper-arms-1";
  return material;
}

// ---------------------------------------------------------------- sights
// Reflex and holographic reticles are collimated: they appear at infinity,
// on the sight's axis. On the glass, a fragment shows the reticle where its
// view ray, measured in angle from that axis, meets the pattern. The dot
// stays on target when the weapon sways; aiming centres it exactly.
const RETICLES = { dot: 0, holo: 1, eclipse: 2 };
const reticleCache = new Map();
export function reticleMaterial(
  kind = "dot",
  { color = 0xff2b1c, mobile = false } = {},
) {
  const key = `${kind}|${color}|${mobile}`;
  if (reticleCache.has(key)) return reticleCache.get(key);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      reticleColor: { value: new T.Color(color) },
      kind: { value: RETICLES[kind] ?? 0 },
      scale: { value: mobile ? 1.8 : 1 },
      brightness: { value: 1 },
      // At the eye (1) the reticle stands on the shot line, the middle of the
      // picture, however the weapon moves around it.
      hold: { value: 0 },
      time: shared.time,
    },
    vertexShader: `
      varying vec3 vView, vF, vR, vN;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = mv.xyz;
        vF = normalize((modelViewMatrix * vec4(0.0, 0.0, -1.0, 0.0)).xyz);
        vR = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 reticleColor; uniform float kind, scale, brightness, hold, time;
      varying vec3 vView, vF, vR, vN;
      float ring(float r, float radius, float width, float aa) {
        return 1.0 - smoothstep(width * 0.5 - aa, width * 0.5 + aa, abs(r - radius));
      }
      void main() {
        vec3 d = normalize(vView);
        vec3 ahead = normalize(mix(vF, vec3(0.0, 0.0, -1.0), hold));
        vec3 right = normalize(vR - ahead * dot(vR, ahead));
        float z = max(dot(d, ahead), 1e-3);
        // Angular offset from the sight axis, in milliradians.
        vec2 a = vec2(dot(d, right), dot(d, cross(right, ahead))) / z * 1000.0 / scale;
        float r = length(a);
        float aa = max(fwidth(r) * (kind < 1.5 ? 0.7 : 1.0), 0.04);
        float m = 0.0;
        // Red stays red up to about this radiance; above it, the film bleaches
        // the reticle to a pale pink that gets lost on a light wall.
        float power = 1.25;
        if (kind < 0.5) {
          m = 1.0 - smoothstep(2.5 - aa, 2.5 + aa, r);
        } else if (kind < 1.5) {
          m = max(1.0 - smoothstep(1.2 - aa, 1.2 + aa, r), ring(r, 9.5, 1.5, aa));
          // Four ticks on the circle.
          vec2 b = abs(a);
          float far = max(b.x, b.y);
          m = max(m, (1.0 - smoothstep(0.7 - aa, 0.7 + aa, min(b.x, b.y))) * step(9.5, far) * (1.0 - smoothstep(12.4 - aa, 12.4 + aa, far)));
          // Fixed exposure and the smoothing of edges dim so thin a line here,
          // unlike on WebGPU.
          power = 2.4;
        } else {
          // Eclipse: a dark disc with a burning corona.
          float corona = ring(r, 4.5, 1.2, aa) + ring(r, 4.5, 3.5, aa * 3.0) * 0.35;
          float flicker = 0.85 + 0.15 * sin(time * 9.0 + atan(a.y, a.x) * 5.0);
          m = corona * flicker + (1.0 - smoothstep(0.35 - aa, 0.35 + aa, r));
          power = 3.2;
        }
        // Coated glass: faint tint, brighter toward grazing angles.
        float fresnel = pow(1.0 - abs(dot(normalize(vN), -d)), 3.0);
        vec3 glass = mix(vec3(0.05, 0.09, 0.11), vec3(0.35, 0.5, 0.55), fresnel);
        float alpha = 0.08 + fresnel * 0.25;
        vec3 color = glass * alpha + reticleColor * m * power * brightness;
        gl_FragColor = vec4(color, clamp(alpha + m, 0.0, 1.0));
      }`,
  });
  material.name = `armory-reticle-${kind}`;
  material.userData.effect = "reticle";
  material.userData.sharedSurface = true;
  material.extensions = { derivatives: true };
  reticleCache.set(key, material);
  return material;
}

/** Plain see-through glass (front element of a sight, scope lenses). */
let glassMaterial = null;
export function sightGlass() {
  glassMaterial ||= new T.MeshStandardMaterial({
    color: 0x0c1416,
    metalness: 0.1,
    roughness: 0.04,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    envMapIntensity: 1.6,
  });
  glassMaterial.userData.sharedSurface = true;
  return glassMaterial;
}
