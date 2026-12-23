import * as T from "three";

// Zombie surface on top of the pack's MeshStandardMaterial:
// - roughness/metalness map is the painted mask: R fresh-blood potential,
//   G roughness, B unused (metalness factor 0), A eye glow;
// - per instance: skin tint, fresh blood amount, eye glow colour and up to
//   WOUNDS bullet wounds stored in bind space, so they stay on the body
//   whatever the animation does.
// All instances share one program; only uniform values differ.

export const WOUNDS = 8;
const VERSION = "vesper-horde-surface-3";

export function hordeUniforms() {
  return {
    hordeTint: { value: new T.Color(1, 1, 1) },
    hordeBlood: { value: 0 },
    wardSkin: { value: 0 },
    wardFace: { value: null },
    wardEyes: { value: new T.Vector4() },
    hordeEye: { value: new T.Color(1, 0.5, 0.1) },
    // Bullet paths in bind space: point on the path + radius, direction.
    // Wounds mark the body where it crosses the path (entry and exit).
    hordeWounds: {
      value: Array.from({ length: WOUNDS }, () => new T.Vector4(0, -10, 0, 0)),
    },
    hordeWoundDirs: {
      value: Array.from({ length: WOUNDS }, () => new T.Vector4(0, 0, 1, 0)),
    },
    hordeBurn: { value: 0 },
  };
}

/** Configure a shared template material; instances call instanceMaterial(). */
export function prepareHordeMaterial(material, { mobile = false } = {}) {
  material.userData.hordeMobile = mobile;
  material.onBeforeCompile = function (shader) {
    const u = this.userData.hordeUniforms || hordeUniforms();
    Object.assign(shader.uniforms, u);
    shader.defines ||= {};
    shader.defines.HORDE_WOUNDS = WOUNDS;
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
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vHordeBind;
uniform vec3 hordeTint;
uniform float hordeBlood;
uniform float wardSkin;
uniform sampler2D wardFace;
uniform vec4 wardEyes;
uniform vec3 hordeEye;
uniform vec4 hordeWounds[HORDE_WOUNDS];
uniform vec4 hordeWoundDirs[HORDE_WOUNDS];
uniform float hordeBurn;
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
}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
vec4 hordeMask = texture2D(roughnessMap, vRoughnessMapUv);
diffuseColor.rgb *= hordeTint;
// Fresh blood grows from the painted potential with the instance level.
float hordeFresh = smoothstep(1.0 - hordeBlood, 1.0 - hordeBlood + 0.1, hordeMask.r);
float hordeClot = hordeNoise(vHordeBind * 38.0);
vec3 hordeBloodColor = mix(vec3(0.05, 0.006, 0.004), vec3(0.13, 0.008, 0.005), hordeClot);
diffuseColor.rgb = mix(diffuseColor.rgb, hordeBloodColor, hordeFresh * 0.9);
float hordeWet = hordeFresh;
float wardMask=0.;
if(wardSkin>.5){
  // Scabbed patches and cold, bloodless skin on the head and neck. Eye whites
  // reflect the beam, with only a pinprick of residual light when it goes out.
  float face=smoothstep(1.38,1.58,vHordeBind.y);
  float tissue=hordeNoise(vHordeBind*vec3(73.,38.,73.));
  float pore=hordeNoise(vHordeBind*364.);
  float bruising=smoothstep(.57,.84,tissue*.6+.32*hordeClot+.22*pore);
  float milk=pow(1.-hordeMask.a,2.);
  float spray=hordeNoise(vHordeBind*vec3(52.,19.,42.))*.44+pore*.29+tissue*.27;
  float fibers=smoothstep(.43,.69,spray);
  float clot=smoothstep(.31,.77,hordeMask.r+.25*spray)*fibers;
  vec3 dirt=mix(vec3(.29,.23,.17),vec3(.061,.012,.008),clot);
  diffuseColor.rgb*=mix(vec3(1.),dirt,clamp(fibers*.51+clot*.46,0.,1.));
  // The head atlas occupies the right half of every body. Restrict the
  // extra scan to the shared facial island, leaving eyes, hair and teeth intact.
  vec2 faceUV=vec2(vMapUv.x*2.-1.,vMapUv.y);
  vec2 radial=(faceUV-vec2(.5,.333))*vec2(4.21,3.8);
  wardMask=(1.-smoothstep(.72,1.05,length(radial)))*(1.-milk);
  vec3 complexion=texture2D(wardFace,faceUV).rgb;
  diffuseColor.rgb=mix(diffuseColor.rgb,complexion*vec3(.88,.97,1.02),wardMask*wardSkin);
  hordeWet*=1.-wardMask*.65;
  diffuseColor.rgb*=mix(vec3(1.),vec3(.47,.54,.48),hordeFresh*(1.-wardMask));
  vec3 skin=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.55,.15))),.36);
  skin*=mix(vec3(1.29,1.36,1.23),vec3(.61,.43,.48),bruising);
  diffuseColor.rgb=mix(diffuseColor.rgb,skin,face*(1.-hordeFresh));
  diffuseColor.rgb*=.8+.35*pore;
  // Bind-space irises stay attached to the eye geometry through each LOD.
  vec2 retina=vHordeBind.xy-(vHordeBind.x>0.?wardEyes.xy:wardEyes.zw);
  float radius=length(retina+vec2(.0003,-.0006));
  float iris=1.-smoothstep(.0053,.0067,radius);
  float pupil=1.-smoothstep(.0022,.0033,radius);
  vec3 sclera=vec3(.164,.153,.127)*(.62+.52*pore);
  vec3 cataract=mix(vec3(.019,.024,.021),vec3(.107,.145,.131),1.-smoothstep(.001,.0055,radius));
  vec3 eye=mix(sclera,cataract,iris)*(1.-.89*pupil);
  diffuseColor.rgb=mix(diffuseColor.rgb,eye,milk);
  hordeWet=max(hordeWet,max(milk,.38*face*tissue));
}
// Bullet wounds: dark hole, raw rim, blood running down the body.
for (int i = 0; i < HORDE_WOUNDS; i++) {
  vec4 w = hordeWounds[i];
  if (w.w <= 0.0) continue;
  vec3 dir = hordeWoundDirs[i].xyz;
  vec3 rel = vHordeBind - w.xyz;
  float along = dot(rel, dir);
  // Distance to the bullet path, limited to the stretch crossing the body.
  vec3 d = rel - dir * along;
  d += dir * max(0.0, abs(along - 0.12) - 0.42);
  float r = w.w;
  float edge = hordeNoise(vHordeBind * 90.0 + float(i) * 7.0) * 0.45;
  float k = length(d) / r + edge;
  float hole = 1.0 - smoothstep(0.35, 0.6, k);
  float rim = (1.0 - smoothstep(0.6, 1.0, k)) - hole;
  float splash = (1.0 - smoothstep(1.0, 2.6, k)) * 0.55;
#ifndef HORDE_MOBILE
  float below = w.y - vHordeBind.y;
  float lateral = length(d.xz);
  float drip = (1.0 - smoothstep(r * 0.25, r * 0.9, lateral + hordeNoise(vHordeBind * vec3(60.0, 6.0, 60.0)) * 0.012))
    * step(0.0, below) * exp(-below / (0.09 + r * 2.0));
  splash = max(splash, drip * 0.9);
#endif
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.007, 0.004), clamp(splash, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.02, 0.012), clamp(rim, 0.0, 1.0) * 0.9);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.002, 0.001), hole);
  hordeWet = max(hordeWet, max(rim, splash));
}
// Burning/charring for fire deaths and the corpse fade.
diffuseColor.rgb *= 1.0 - hordeBurn * 0.85;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.28, hordeWet * 0.85);
if(wardSkin>.5) roughnessFactor=max(roughnessFactor,.41+.095*hordeClot-.12*wardMask);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += hordeEye * pow(1.0 - hordeMask.a, 2.2);`,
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
  u.hordeWounds.value[index].set(
    bindPosition.x,
    bindPosition.y,
    bindPosition.z,
    radius,
  );
  u.hordeWoundDirs.value[index].set(
    bindDirection.x,
    bindDirection.y,
    bindDirection.z,
    0,
  );
}
