import * as T from "three";

// The glass of a tonic. It has no colour of its own: dirt and scratches lie on
// it, and what is seen through it is worked out per pixel. The look is bent by
// the thick brown wall, then meets the liquid or the air above it. The hands
// are lit by what the room sends back, from ahead: a bottle glows against that
// light, so the liquid is lit through its own depth. Everything is in
// millimetres, in the frame of the bottle. WGSL counterpart: src/gpu/glass.js.

const vec4 = (...v) => ({ value: new T.Vector4(...v) }),
  vec3 = (...v) => ({ value: new T.Vector3(...v) });
/** What the glass holds, and the light around it (bottle.js). */
export const inside = {
  // Middle of the mesh and millimetres per unit of it, set by its loader.
  bottleFit: vec4(0, 81.5, 0, 81.5),
  // The way up, and the height of the liquid along it; the same a moment ago.
  bottleLevel: vec4(0, 1, 0, 100),
  bottleFilm: vec4(0, 1, 0, 100),
  // Agitation, swirl, height of the lowest point.
  bottleStir: vec4(0, 0, 8, 0),
  // The flesh in it: an upright capsule. Middle and radius, then half its axis.
  bottleFlesh: vec4(0, -99, 0, 1),
  bottleLong: { value: 0 },
  // The two strongest lights and the way to them; the glow of the room.
  bottleKey: vec3(0, 0, 0),
  bottleKeyWay: vec3(0, 0, -1),
  bottleRim: vec3(0, 0, 0),
  bottleRimWay: vec3(0, 0, -1),
  bottleSky: vec3(0, 0, 0),
  bottleGround: vec3(0, 0, 0),
  bottleHue: vec3(0, 0, 0),
  bottleSoak: vec3(0, 0, 0),
  bottleFade: vec3(0, 0, 0),
  bottleBrew: vec4(1, 0, 0, 0),
  bottleSteps: { value: 11 },
};

const VERTEX = `
varying vec3 vBottleAt;
varying vec3 vBottleEye;
varying vec3 vBottleEven;
`;
const HEAD = `
varying vec3 vBottleAt;
varying vec3 vBottleEye;
varying vec3 vBottleEven;
uniform mat4 modelViewMatrix;
uniform vec4 bottleFit; // middle of the mesh, millimetres per unit
uniform vec4 bottleLevel; // the way up, height of the liquid along it
uniform vec4 bottleFilm; // the same a moment ago
uniform vec4 bottleStir; // agitation, swirl, lowest point
uniform vec4 bottleFlesh; // middle and radius of what lies in it
uniform float bottleLong; // half the length of its axis
uniform vec4 bottleBrew; // thick, cloudy, kind, clinging
uniform vec3 bottleKey;
uniform vec3 bottleKeyWay;
uniform vec3 bottleRim;
uniform vec3 bottleRimWay;
uniform vec3 bottleSky;
uniform vec3 bottleGround;
uniform vec3 bottleHue;
uniform vec3 bottleSoak;
uniform vec3 bottleFade;
uniform float bottleSteps;
float bottleHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.103, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float bottleNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(bottleHash(i), bottleHash(i + vec3(1, 0, 0)), f.x), mix(bottleHash(i + vec3(0, 1, 0)), bottleHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(bottleHash(i + vec3(0, 0, 1)), bottleHash(i + vec3(1, 0, 1)), f.x), mix(bottleHash(i + vec3(0, 1, 1)), bottleHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
// Where a look leaves a cone, of radius a + b * height, that it is in.
float bottleLeave(vec3 p, vec3 w, float a, float b) {
  float wide = a + b * p.y, k = dot(w.xz, w.xz) - b * b * w.y * w.y;
  float m = dot(p.xz, w.xz) - b * w.y * wide, c = dot(p.xz, p.xz) - wide * wide;
  float q = m * m - k * c;
  if (q < 0.0) return 1e3;
  float s = sqrt(q);
  if (k > 1e-5) return max((s - m) / k, 0.0);
  return m + s > 1e-4 ? max(-c / (m + s), 0.0) : 1e3;
}
// The same for the whole cavity: body, shoulder, neck and foot.
float bottleDepth(vec3 p, vec3 w) {
  float body = bottleLeave(p, w, 28.6, 0.0);
  float neck = min(bottleLeave(p, w, 9.4, 0.0), w.y > 1e-4 ? max((146.0 - p.y) / w.y, 0.0) : 1e3);
  float foot = w.y < -1e-4 ? max((8.0 - p.y) / w.y, 0.0) : 1e3;
  if (p.y > 126.0) return p.y + w.y * neck > 126.0 ? neck : min(body, foot);
  float s = min(body, bottleLeave(p, w, 95.0, -0.674));
  return p.y + w.y * s > 126.0 ? neck : min(s, foot);
}
// Millimetres of liquid still on the wall.
float bottleCling(vec3 p, vec3 up, float seed) {
  float high = dot(p, up);
  float legs = bottleNoise((p - up * high * 0.93) * 0.46 + seed);
  float fine = bottleNoise((p - up * high * 0.8) * 1.3 + seed);
  float old = bottleFilm.w - dot(p, bottleFilm.xyz) + 20.0 * (legs - 0.55) + 5.0 * (fine - 0.5);
  float runs = smoothstep(0.45, 0.75, legs * 0.75 + fine * 0.25);
  return bottleBrew.w * smoothstep(0.0, 6.0, old) * (0.07 + 0.38 * smoothstep(4.0, 80.0, old)) * (0.35 + 2.4 * runs);
}
// Whether the look goes past the flesh, to the far wall: 0 to 1.
float bottlePast(vec3 p, vec3 w) {
  vec3 d = bottleFlesh.xyz - p;
  float k = dot(d.xz, w.xz) / max(dot(w.xz, w.xz), 1e-3);
  d.y += clamp(w.y * k - d.y, -bottleLong, bottleLong);
  return smoothstep(0.75, 1.15, length(d - w * dot(d, w)) / bottleFlesh.w);
}
vec3 bottleSwirl(vec3 p) {
  float a = bottleStir.y * (1.25 - length(p.xz) * 0.03), c = cos(a), s = sin(a);
  return vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
}
// The liquid at a point: what it scatters back, and how much of it.
vec4 bottleMix(vec3 p, vec3 up, float t) {
  vec3 q = bottleSwirl(p);
  float cloud = bottleNoise(q * vec3(0.13, 0.085, 0.13) + vec3(0.0, -t * 0.07, t * 0.05));
  float fine = bottleNoise(q * 0.34 + vec3(t * 0.06, 0.0, -t * 0.09));
  float low = exp(-max(dot(p, up) - bottleStir.z, 0.0) * mix(0.16, 0.05, bottleStir.x));
  float dense = bottleBrew.x * mix(1.0, 0.25 + 1.5 * smoothstep(0.2, 0.85, cloud * 0.65 + fine * 0.35), bottleBrew.y);
  vec3 ink = bottleHue * (0.75 + 0.5 * fine);
  if (bottleBrew.z < 0.5) {
    ink = mix(ink, vec3(0.060, 0.012, 0.006), clamp(low * 1.1 * fine + 0.6 * smoothstep(0.55, 0.8, cloud), 0.0, 1.0));
  } else if (bottleBrew.z < 1.5) {
    dense += low * 0.012;
    ink = mix(ink, vec3(0.50, 0.38, 0.22), low * 0.6);
  } else if (bottleBrew.z < 2.5) {
    dense += low * 0.10;
    ink = mix(ink, vec3(0.030, 0.017, 0.010), low * 0.8);
  } else {
    dense += low * 0.06 + 0.06 * smoothstep(0.6, 0.85, cloud);
    ink = mix(ink, vec3(0.40, 0.42, 0.35), smoothstep(0.45, 0.85, fine) * 0.6);
  }
  return vec4(ink, dense);
}
float bottleSpeck(vec3 p) {
  vec3 cell = floor(p * 0.27);
  vec3 h = vec3(bottleHash(cell), bottleHash(cell + 17.0), bottleHash(cell + 31.0));
  float d = length(fract(p * 0.27) - 0.2 - 0.6 * h.yzx) * (0.7 + 0.8 * h.y);
  return (1.0 - smoothstep(0.09, 0.17, d)) * step(0.72, h.x);
}
// One pale strand across the look: how much of it, and how far.
vec2 bottleNerve(vec3 p, vec3 w, float far, float i, float t) {
  float a = i * 2.4 + bottleStir.y * (0.5 + 0.07 * i), plan = max(dot(w.xz, w.xz), 1e-3);
  vec2 c = (3.5 + 3.4 * i) * vec2(cos(a), sin(a));
  float k = dot(c - p.xz, w.xz) / plan;
  float y = p.y + w.y * clamp(k, 0.0, far);
  c += (2.4 + 4.0 * bottleStir.x) * vec2(sin(y * 0.10 + i * 1.7 + t * 0.9), cos(y * 0.076 + i * 2.3 - t * 0.7));
  c += 0.7 * vec2(sin(y * 0.41 + i), cos(y * 0.37 + i * 3.0));
  k = dot(c - p.xz, w.xz) / plan;
  float d = length(p.xz + w.xz * k - c);
  float knot = pow(0.5 + 0.5 * sin(y * 0.17 + i * 4.0), 9.0);
  float r = (0.38 + 0.42 * fract(i * 0.62)) * (1.0 + 1.5 * knot) * (1.0 - smoothstep(66.0 - 9.0 * i, 94.0 - 9.0 * i, y));
  return vec2((1.0 - smoothstep(r - 0.10, r + 0.16, d)) * step(0.03, r) * step(0.0, k) * step(k, far), k);
}
vec3 bottleRoom(vec3 way, vec3 up) {
  return mix(bottleGround, bottleSky, 0.5 + 0.5 * dot(way, up));
}
vec4 bottleSeen(vec3 at, vec3 eye, vec3 n, vec3 even, float t) {
  vec3 look = normalize(at - eye), up = bottleLevel.xyz;
  float grain = bottleHash(vec3(gl_FragCoord.xy, fract(t) * 977.0));
  float facing = clamp(-dot(look, n), 0.02, 1.0);
  // The wall: brown, thick, with bubbles caught in it.
  vec3 into = refract(look, n, 0.667);
  float wall = 3.4 / max(-dot(into, even), 0.42);
  vec3 p = at + into * wall, mid = at + into * wall * 0.5;
  vec3 tint = exp(-vec3(0.030, 0.058, 0.135) * wall);
  vec2 grid = vec2(atan(mid.x, mid.z) * 30.0 / 9.0, mid.y / 15.0), cell = floor(grid);
  vec3 h = vec3(bottleHash(vec3(cell, 3.0)), bottleHash(vec3(cell, 11.0)), bottleHash(vec3(cell, 23.0)));
  vec2 off = (fract(grid) - 0.3 - 0.4 * h.yz) * vec2(9.0, 15.0) / (mix(0.35, 1.5, h.x * h.x * h.x) * vec2(1.0, 1.9));
  float seed = length(off), caught = step(0.45, h.z) * step(mid.y, 124.0);
  float ring = caught * (1.0 - smoothstep(0.85, 1.1, seed)) * smoothstep(0.35, 0.8, seed);
  float spark = caught * (1.0 - smoothstep(0.1, 0.55, length(off + vec2(0.2, 0.35))));

  vec3 ambient = bottleRoom(even, up) * 0.318;
  float swell = bottleStir.x * (1.1 * sin(p.x * 0.23 + p.z * 0.11 + t * 17.0) + 0.8 * sin(p.z * 0.29 - p.x * 0.07 - t * 21.0));
  float over = dot(p, up) - bottleLevel.w - swell - 1.2;
  vec3 bright = bottleHue * (ambient * 1.3 + bottleKey * 0.35 + bottleRim * 0.3);
  // How a millimetre of it hides and stains what is behind.
  vec3 hides = vec3(bottleBrew.x * 1.3) + bottleSoak * 11.0;
  vec3 light = vec3(0.0), left = vec3(1.0), q = p, w = refract(look, n, 0.75);
  float cover = 1.0;
  bool wet = over < 0.0;
  if (!wet) {
    // Liquid that ran down the wall and has not left it yet.
    float coat = bottleCling(p, up, 0.0);
    light += bright * (1.0 - exp(-bottleBrew.x * 1.3 * coat));
    left *= exp(-hides * coat);
    // Behind it, air: a thin wall hardly bends the look, a slanted one keeps
    // the light to itself.
    w = normalize(look + (n - even) * 0.6);
    float far = bottleDepth(p, w), drop = dot(w, up);
    float down = drop < -1e-3 ? -(over + 1.2) / drop : 1e3;
    float slant = smoothstep(0.84, 0.95, sqrt(1.0 - facing * facing));
    if (slant < 0.5 && down < far) {
      q = p + w * down;
      vec3 crest = normalize(up + bottleStir.x * 0.4 * vec3(sin(q.x * 0.41 + t * 15.0), 0.0, sin(q.z * 0.37 - t * 18.0)));
      float f = 0.02 + 0.98 * pow(1.0 - clamp(-dot(w, crest), 0.0, 1.0), 5.0);
      vec3 d = reflect(w, crest);
      float k = max(dot(d, bottleKeyWay), 0.0);
      light += left * f * (bottleKey * (0.3 * k * k * k + 1.6 * pow(k, 24.0)) + bottleRoom(d, up) * 0.35);
      // It climbs the wall all around.
      float climb = 1.0 - smoothstep(0.4, 3.4, bottleDepth(q, normalize(vec3(q.x, 0.0, q.z) + 1e-4)));
      light += left * bright * climb * 0.8;
      left *= (1.0 - f) * (1.0 - 0.6 * climb);
      w = refract(w, crest, 0.75);
      wet = true;
    } else {
      vec3 back = p + w * far, out_ = normalize(vec3(back.x, 1e-4, back.z));
      // The far wall is not in front of what lies in the bottle.
      float past = bottlePast(p, w), stain = bottleCling(back, up, 9.0) * past;
      light += left * bright * tint * (1.0 - exp(-bottleBrew.x * 1.3 * stain));
      left *= exp(-hides * stain);
      float shine = max(dot(reflect(w, -out_), bottleKeyWay), 0.0);
      light += left * tint * bottleKey * (0.03 * pow(shine, 9.0) + 0.14 * pow(shine, 60.0)) * past;
      cover = 1.0 - dot(left * tint * tint, vec3(0.3, 0.5, 0.2)) * 0.94;
      light = mix(light, vec3(0.34, 0.15, 0.045) * (bottleKey * (0.05 + 0.22 * max(dot(even, bottleKeyWay), 0.0)) + ambient * 0.4), slant);
      cover = mix(cover, 1.0, slant);
    }
  }
  if (wet) {
    float deep = bottleDepth(q, w), climb = dot(w, up);
    float cut = climb > 1e-3 ? max((bottleLevel.w - dot(q, up)) / climb, 0.0) : 1e3;
    vec3 mirror = reflect(w, up);
    float near = min(cut, deep);
    vec3 fold = q + w * near;
    float total = cut < deep ? cut + bottleDepth(fold, mirror) : deep;
    // What floats in it.
    if (bottleBrew.z > 0.5 && bottleBrew.z < 1.5) {
      for (float i = 0.0; i < 6.0; i += 1.0) {
        vec2 strand = bottleNerve(q, w, near, i, t);
        light += left * strand.x * exp(-bottleSoak * strand.y) * vec3(0.40, 0.30, 0.19) * (ambient * 1.2 + (bottleKey + bottleRim) * 0.13);
        left *= 1.0 - strand.x * 0.9;
      }
    } else {
      vec3 flake = mix(vec3(0.018, 0.010, 0.006), vec3(0.42, 0.44, 0.36), step(2.5, bottleBrew.z)) * (ambient + bottleKey * 0.1);
      for (float k = 1.0; k < 10.0; k += 4.2) {
        if (k >= near) break;
        float speck = bottleSpeck(bottleSwirl(q + w * k) + vec3(0.0, -t * 1.5, 0.0)) * exp(-k * bottleBrew.x * 1.4);
        light += left * speck * flake;
        left *= 1.0 - speck;
      }
    }
    float reach = min(total, 5.5 / bottleBrew.x);
    for (float i = 0.0; i < bottleSteps; i += 1.0) {
      float x = (i + grain) / bottleSteps, k = reach * x * x, dk = reach * 2.0 * x / bottleSteps;
      vec3 here = k < cut ? q + w * k : fold + mirror * (k - cut);
      vec4 m = bottleMix(here, up, t);
      float part = 1.0 - exp(-m.w * dk), under = max(bottleLevel.w - dot(here, up), 0.0);
      vec3 glow = ambient * exp(-bottleFade * k * 0.7) * 1.2;
      float d = bottleDepth(here, bottleKeyWay), rise = dot(bottleKeyWay, up);
      if (rise > 1e-3) d = min(d, under / rise);
      glow += bottleKey * 0.35 * exp(-bottleFade * d);
      d = bottleDepth(here, bottleRimWay);
      rise = dot(bottleRimWay, up);
      if (rise > 1e-3) d = min(d, under / rise);
      glow += bottleRim * 0.35 * exp(-bottleFade * d);
      light += left * part * m.rgb * glow;
      left *= (1.0 - part) * exp(-bottleSoak * dk);
    }
    // The rest crosses to the far side: the bottle is a lens, the room is a
    // small bright patch in it.
    vec3 end = total < cut ? q + w * total : fold + mirror * (total - cut);
    float sole = step(end.y, 8.5);
    vec3 out_ = normalize(vec3(end.x, -28.0 * sole, end.z));
    float glued = step(abs(atan(end.x, end.z)), 1.08) * step(13.6, end.y) * step(end.y, 76.0);
    vec3 leaves = refract(total < cut ? w : mirror, -out_, 1.33);
    float k = max(dot(leaves, bottleKeyWay), 0.0);
    vec3 room = bottleKey * (0.3 * k * k * k + 1.4 * pow(k, 18.0)) + bottleRoom(leaves, up) * 0.25 * dot(leaves, leaves);
    light += left * tint * mix(room, vec3(0.42, 0.34, 0.22) * (ambient + bottleKey * 0.05), glued);
    // The foot is solid glass: it gathers what little light there is.
    light += left * sole * vec3(0.30, 0.125, 0.035) * (ambient * 0.7 + bottleKey * 0.07) * (0.55 + 0.9 * bottleNoise(end * vec3(0.16, 1.0, 0.16)));
    // Where its edge touches the glass the liquid thins out and lights up.
    if (over < 0.0) light += bright * exp(-over * over * 2.2) * 0.9;
  }
  light *= tint * (1.0 - 0.6 * ring);
  light += (bottleKey * 0.16 + ambient * 0.3) * spark * tint;
  return vec4(max(light, vec3(0.0)), clamp(max(cover, ring * 0.8), 0.0, 1.0));
}
`;
const SHOW = `
{
  vec4 seen = bottleSeen(
    vBottleAt * bottleFit.w + bottleFit.xyz,
    vBottleEye * bottleFit.w + bottleFit.xyz,
    normalize((vec4(normal, 0.0) * modelViewMatrix).xyz),
    normalize(vBottleEven),
    armoryTime);
  // Dirt, what dried on it and scratches lie over what is seen through it.
  float coat = max(max(smoothstep(0.06, 0.9, armoryBake.b) * 0.72, 1.0 - armoryBake.a), smoothstep(0.2, 0.9, armoryBake.g) * 0.4);
  diffuseColor.rgb *= coat;
  diffuseColor.a = mix(seen.a, 1.0, coat);
  totalEmissiveRadiance += seen.rgb * (1.0 - coat);
}
`;

/** Dresses the finish of the glass. */
export function pour(material) {
  Object.assign(material.userData.armory.uniforms, inside);
  material.userData.bottle = true;
  material.defines = { ...material.defines, USE_BOTTLE: "" };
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
vBottleAt = position;
vBottleEye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
vBottleEven = normal;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${HEAD}`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\n${SHOW}`,
      );
  };
  material.customProgramCacheKey = () => `${key}|bottle-2`;
}

/** Where a mesh of the bottle sits in it, whatever the packer did to it. */
export function fitGlass(mesh, root) {
  root.updateMatrixWorld(true);
  const m = new T.Matrix4()
    .copy(root.matrixWorld)
    .invert()
    .multiply(mesh.matrixWorld);
  const e = m.elements;
  inside.bottleFit.value
    .set(e[12], e[13], e[14], Math.hypot(e[0], e[1], e[2]))
    .multiplyScalar(1000);
}
