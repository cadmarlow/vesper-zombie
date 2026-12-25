import * as T from "three";
import { GLOW_RANGE } from "./glow.js";
import { FINISHES, SURFACES } from "./surfaces.js";
import { noiseTexture, textureSet } from "./textures.js";

// One look for both maps. The materials below are ordinary PBR materials; the
// GLSL here ages them on WebGL, src/gpu/site.js does the same on WebGPU.

/** A map of the level seen from above, kept for the life of the page: bodies
 * and weapons outlive a level and stay bound to it. */
function plate(size, fill) {
  const map = new T.DataTexture(
    new Uint8Array(size * size * 4).fill(fill),
    size,
    size,
  );
  map.magFilter = map.minFilter = T.LinearFilter;
  map.userData.sharedSurface = true;
  map.needsUpdate = true;
  return map;
}
const GROUND = 768,
  GLOW = 256;
export const siteGround = {
  size: GROUND,
  texture: { value: plate(GROUND, 255) },
  // Origin of the map in metres, then the inverse of its size.
  frame: { value: new T.Vector4(0, 0, 1, 1) },
};
/** Call it again after refreshGround(): a door opened, light goes through. */
export function setGround({ data, cell, x, z }) {
  const map = siteGround.texture.value;
  map.image.data.set(data);
  map.needsUpdate = true;
  siteGround.frame.value.set(x, z, 1 / (GROUND * cell), 1 / (GROUND * cell));
}
/** Light sent back by the rooms, and the share of sky (see glow.js). */
export const siteGlow = {
  size: GLOW,
  texture: { value: plate(GLOW, 0) },
  frame: { value: new T.Vector4(0, 0, 1, 1) },
  /** Colour of an open night sky. */
  sky: { value: new T.Color(0, 0, 0) },
};
export function setGlow({ data, cell, x, z }) {
  const map = siteGlow.texture.value;
  map.image.data.set(data);
  map.needsUpdate = true;
  siteGlow.frame.value.set(x, z, 1 / (GLOW * cell), 1 / (GLOW * cell));
}
export const siteClock = { value: 0 };

const HEAD = `
varying vec4 vSiteA; varying vec4 vSiteB; varying vec3 vSiteP; varying vec3 vSiteN;
uniform sampler2D siteNoise; uniform vec4 siteTraits;
uniform sampler2D siteGlowMap; uniform vec4 siteGlowFrame; uniform vec3 siteSky;
#ifdef SITE_SHELL
uniform sampler2D siteGround; uniform vec4 siteFrame;
#ifdef SITE_OVER
uniform sampler2D siteOver; uniform sampler2D siteOverArm; uniform float siteScale;
#endif
#else
uniform vec3 siteEdge;
#endif
float siteShade=1.;
vec3 siteGlow(){
 vec4 g=texture2D(siteGlowMap,(vSiteP.xz+vSiteN.xz*.35-siteGlowFrame.xy)*siteGlowFrame.zw);
 return g.rgb*g.rgb*${GLOW_RANGE.toFixed(1)}*exp(-max(0.,vSiteP.y-2.6)*.3)+siteSky*g.a*g.a*(.55+.45*vSiteN.y);
}`;

// Bare earth over an older paving; the band's alpha says how much shows.
const OVER_COLOR = `
 vec2 siteAt=vMapUv*siteScale;
 vec3 siteOld=texture2D(siteOverArm,siteAt).rgb;
 float siteBare=smoothstep(.38,.62,vSiteB.a+(siteOld.r-.6)*.5+(texture2D(siteNoise,vSiteP.xz*.9).r-.5)*.5);
 diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(siteOver,siteAt).rgb,siteBare);`;

const SHELL_COLOR = `
 vec3 siteArm=texture2D(roughnessMap,vRoughnessMapUv).rgb;
 float siteFlat=step(.5,abs(vSiteN.y));
 float siteWall=1.-siteFlat;
 vec2 siteSide=vec2(vSiteP.x+vSiteP.z,vSiteP.y);
 vec4 siteMacro=texture2D(siteNoise,mix(siteSide*.13,vSiteP.xz*.13,siteFlat));
 vec4 siteStreak=texture2D(siteNoise,siteSide*vec2(.62,.028));
 vec4 siteGrit=texture2D(siteNoise,mix(siteSide*.9,vSiteP.xz*.9,siteFlat));
 vec4 sitePlace=texture2D(siteGround,(vSiteP.xz+vSiteN.xz*.5-siteFrame.xy)*siteFrame.zw);
 float siteHolds=mix(1.,siteArm.b,siteTraits.x);
 diffuseColor.rgb*=mix(.74,1.14,siteMacro.r);
 float siteLine=vSiteB.a*4.+(siteGrit.r-.5)*.02;
#ifdef SITE_OVER
 float siteTwo=0.;
#else
 float siteTwo=step(.02,vSiteB.a);
#endif
 diffuseColor.rgb*=mix(vec3(1.),mix(vSiteA.rgb,vSiteB.rgb,step(vSiteP.y,siteLine)*siteTwo),siteHolds);
 diffuseColor.rgb*=1.-.7*(1.-smoothstep(.014,.02,abs(vSiteP.y-siteLine)))*siteTwo*siteHolds;
 float siteRun=smoothstep(.5,.74,siteStreak.r*.6+siteStreak.g*.2+siteMacro.g*.28)*siteWall*siteTraits.y;
 diffuseColor.rgb*=mix(vec3(1.),vec3(.34,.25,.17),siteRun*.8);
 float siteCorner=1.-smoothstep(.03,.18,sitePlace.r);
 float siteDamp=smoothstep(.58,.9,siteMacro.b*.5+siteGrit.b*.2+siteCorner*.34+vSiteA.a*.2)*mix(1.,.6,siteFlat);
 diffuseColor.rgb*=mix(vec3(1.),vec3(.22,.2,.15),siteDamp*.75);
 float siteFoot=mix(smoothstep(.6,0.,vSiteP.y)*(.35+.65*siteGrit.r),sitePlace.b,siteFlat);
 diffuseColor.rgb*=1.-siteFoot*.6;
 float siteShore=(sitePlace.g*2.-1.+(1.-siteArm.r)*.5+(siteGrit.r-.5)*.5)*siteTraits.z;
 float siteWet=smoothstep(0.,.14,siteShore)*step(.5,vSiteN.y)*step(.01,siteTraits.z);
 diffuseColor.rgb*=1.-.5*smoothstep(-.5,.05,siteShore)*siteFlat*step(.01,siteTraits.z);
 siteShade=mix(1.,.5,siteCorner)*(1.-.45*siteFoot);`;

const DECOR_COLOR = `
 vec3 siteArm=texture2D(roughnessMap,vRoughnessMapUv).rgb;
 vec4 siteMacro=texture2D(siteNoise,vec2(vSiteP.x+vSiteP.z*.7,vSiteP.y+vSiteP.z*.4)*.31);
 vec4 siteGrit=texture2D(siteNoise,vec2(vSiteP.x+vSiteP.y*.6,vSiteP.z+vSiteP.y*.8)*2.3);
 float siteHolds=mix(1.,siteArm.b,max(siteTraits.x,0.));
 diffuseColor.rgb*=mix(vec3(1.),vSiteB.rgb,siteHolds)*mix(.8,1.12,siteMacro.r);
 float siteRub=smoothstep(.28,.82,vSiteA.g*(.55+siteGrit.r*.9))*siteTraits.z;
 diffuseColor.rgb=mix(diffuseColor.rgb,siteEdge*(.6+.8*siteGrit.g),siteRub*.8);
 float siteFilth=clamp(vSiteA.b*(.55+.9*siteGrit.b)+(1.-vSiteA.r)*.35,0.,1.);
 diffuseColor.rgb*=mix(vec3(1.),vec3(.27,.215,.16),siteFilth*.8);
 float siteDust=smoothstep(.5,.95,vSiteN.y)*siteTraits.w*smoothstep(.12,.62,siteMacro.g*.6+siteGrit.r*.5)*vSiteA.r;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.18,.15),siteDust*.55);
 float sitePorous=step(siteTraits.x,-.5);
 diffuseColor.rgb*=mix(vec3(1.),vec3(.4,.43,.34),smoothstep(.1,.7,vSiteA.a*(.55+.9*siteGrit.g))*sitePorous);
 float siteBled=vSiteA.a*(.62+.76*siteGrit.g)*(1.-sitePorous);
 float siteSoak=smoothstep(.2,.55,siteBled);
 diffuseColor.rgb*=mix(vec3(1.),vec3(.58,.38,.23),smoothstep(.09,.3,siteBled));
 diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.29,.06,.036)+vec3(.005,.0006,.0003),siteSoak);
 float siteThick=smoothstep(.5,.92,vSiteA.a*(.7+.5*siteGrit.b));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.013,.0032,.0026),siteThick*siteSoak);
 siteShade=vSiteA.r;`;

function age(material, shell, traits, edge, over = null) {
  material.userData.site = { shell, traits, edge, over };
  material.defines = {
    ...material.defines,
    [shell ? "SITE_SHELL" : "SITE_DECOR"]: 1,
    ...(over ? { SITE_OVER: 1 } : {}),
  };
  const [a, b] = shell ? ["coat", "band"] : ["wear", "tint"];
  material.customProgramCacheKey = () => "site-" + (shell ? "shell" : "decor");
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      siteNoise: { value: noiseTexture() },
      siteTraits: { value: traits },
      siteEdge: { value: edge },
      siteGround: siteGround.texture,
      siteFrame: siteGround.frame,
      siteGlowMap: siteGlow.texture,
      siteGlowFrame: siteGlow.frame,
      siteSky: siteGlow.sky,
      siteOver: { value: over?.maps[0] ?? null },
      siteOverArm: { value: over?.maps[2] ?? null },
      siteScale: { value: over?.scale ?? 1 },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec4 ${a}; attribute vec4 ${b};
varying vec4 vSiteA; varying vec4 vSiteB; varying vec3 vSiteP; varying vec3 vSiteN;`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
 mat4 siteMatrix=modelMatrix;
#ifdef USE_BATCHING
 siteMatrix=modelMatrix*batchingMatrix;
#endif
 vSiteA=${a}; vSiteB=${b};
 vSiteP=(siteMatrix*vec4(transformed,1.)).xyz;
 vSiteN=normalize(mat3(siteMatrix)*normal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>" + HEAD)
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>" +
          (over ? OVER_COLOR : "") +
          (shell ? SHELL_COLOR : DECOR_COLOR),
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\n" +
          (shell
            ? "roughnessFactor=mix(mix(roughnessFactor,.95,siteFoot*.4),.045+.05*siteGrit.a,siteWet);"
            : "roughnessFactor=mix(mix(mix(roughnessFactor,.42,siteRub*.6),.95,max(siteFilth*.6,siteDust*.8)),mix(.94,.13,smoothstep(.55,.72,siteThick)),siteSoak);"),
      )
      .replace(
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\n" +
          // Standing water is level: the grain below would glitter through it.
          (shell
            ? "normal=normalize(mix(normal,nonPerturbedNormal,siteWet*.9));"
            : ""),
      )
      .replace(
        "#include <metalnessmap_fragment>",
        shell
          ? "float metalnessFactor=0.;"
          : "float metalnessFactor=mix(siteTraits.y*siteArm.b,(1.-siteHolds)*.55,max(siteTraits.x,0.))*(1.-siteFilth*.8)*(1.-siteDust)*(1.-siteSoak);",
      )
      .replace(
        "#include <emissivemap_fragment>",
        "totalEmissiveRadiance+=diffuseColor.rgb*(1.-metalnessFactor)*siteGlow()*siteShade*siteArm.r;",
      )
      .replace(
        "#include <aomap_fragment>",
        "float siteHush=siteShade*siteArm.r; reflectedLight.indirectDiffuse*=siteHush; reflectedLight.indirectSpecular*=siteHush;",
      );
  };
  return material;
}
const standard = ([map, normalMap, arm], options) =>
  new T.MeshStandardMaterial({
    map,
    normalMap,
    roughnessMap: arm,
    roughness: 1,
    metalness: 0,
    ...options,
  });

/** Walls, floors, ceilings. */
export function shellMaterial(finish) {
  const {
    set,
    metres,
    coat = 0,
    leak = 0,
    flood = 0,
    moss = 0,
    over,
  } = FINISHES[finish];
  const m = standard(textureSet(set), {
    normalScale: new T.Vector2(1.15, 1.15),
  });
  m.name = "shell-" + finish;
  return age(
    m,
    true,
    new T.Vector4(coat, leak, flood, moss),
    null,
    over && {
      maps: textureSet(FINISHES[over].set),
      scale: metres / FINISHES[over].metres,
    },
  );
}

/** Props of the kits. */
export function decorMaterial(kind, loose = false) {
  const s = SURFACES[kind];
  const m = standard(textureSet(s.set), {
    side: s.thin ? T.DoubleSide : T.FrontSide,
    normalScale: new T.Vector2(1, 1),
  });
  m.name = "decor-" + kind;
  const { porous, paint = 0, metal = 0, rub = 0.25, dust = 0 } = s;
  age(
    m,
    false,
    new T.Vector4(porous ? -1 : paint, metal, rub, dust),
    new T.Color(s.edge),
  );
  // A part that moves carries its own stains along.
  m.userData.site.loose = loose;
  return m;
}

/** Enamel plates (signs.js): the drawing already holds the paint and its age. */
export function signMaterial(map, arm) {
  const m = new T.MeshStandardMaterial({
    map,
    roughnessMap: arm,
    roughness: 1,
    metalness: 0,
  });
  m.name = "signs";
  return age(m, false, new T.Vector4(0, 1, 0, 0.3), new T.Color(0x6a6358));
}

/**
 * Candle and lantern flames. `flame` attribute: height within the flame, then
 * a number of its own. The tip wanders, the foot holds to the wick.
 */
export function flameMaterial() {
  const m = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  m.name = "decor-flame";
  m.userData.flame = true;
  m.customProgramCacheKey = () => "site-flame";
  m.onBeforeCompile = (shader) => {
    shader.uniforms.siteClock = siteClock;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec2 flame; uniform float siteClock; varying float vFlame;",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
 vFlame=flame.x;
 float flameT=siteClock*(7.+flame.y*3.)+flame.y*41.;
 transformed.xz+=flame.x*flame.x*.011*vec2(sin(flameT)+.6*sin(flameT*2.3+1.),cos(flameT*1.17)+.5*sin(flameT*2.9));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vFlame;")
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.rgb*=mix(vec3(1.3,1.25,1.1),vec3(1.,.62,.3),smoothstep(.35,1.,vFlame));",
      );
  };
  return m;
}

/**
 * Filaments and tubes: nothing but light, in linear values. `soiled`: a pane
 * with a lamp behind it, darker where its vertices say so.
 */
export function bulbMaterial(soiled = false) {
  const m = new T.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: soiled,
    toneMapped: false,
  });
  m.name = soiled ? "decor-opal" : "decor-bulb";
  return m;
}

/**
 * Colour, roughness, how much it hides. Filth: panes nobody ever washed. Vial:
 * clean glass over something that glows, all of it reflections. Soot: a film
 * that only darkens, and never answers a lamp.
 */
export const GLAZING = {
  glass: [0x9fb0a8, 0.12, 0.2],
  stained: [0x6d5440, 0.35, 0.82],
  filth: [0x2a231a, 0.3, 0.5],
  vial: [0x060504, 0.1, 0.22],
  soot: [0x040303, 1, 0.55],
};
export function glassMaterial(kind) {
  const [color, roughness, opacity] = GLAZING[kind];
  const m = new T.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0,
    transparent: true,
    opacity,
    side: T.DoubleSide,
    depthWrite: false,
  });
  m.name = "decor-" + kind;
  return m;
}
