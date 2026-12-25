import {
  attribute,
  materialColor,
  materialNormal,
  materialOpacity,
  materialRoughness,
  mix,
  normalView,
  output,
  positionGeometry,
  positionWorld,
  roughness,
  smoothstep,
  specularColor,
  specularF90,
  varying,
  vec4,
  wgslFn,
} from "three/tsl";
import { TSL } from "three/webgpu";
import { DULL } from "../dull.js";
import { CLOUD } from "../effects/clouds.js";
import { FADING } from "../effects/fading.js";
import { afloat } from "./afloat.js";
import { seeDose } from "./dose.js";
import { seeThrough } from "./glass.js";
import { HOLES } from "../site/holes.js";
import { translateEffect } from "./effects.js";
import { translateHoles } from "./holes.js";
import { metal } from "./metal.js";
import { patina } from "./noise.js";
import { anyBatch, ownTexture } from "./own.js";
import { translateFlame, translateSite } from "./site.js";
import { infected } from "./skin.js";
import { vesselGlow } from "./vessel.js";

// The camera reads how wet a surface is from the alpha channel.
const film = wgslFn(`fn dryness(p:vec2f)->f32{ return 1.-moisture(p); }`, [
  patina,
]);
const weather = wgslFn(
  `
fn weather(q:vec3f,base:vec3f,rough:f32,kind:f32)->vec4f{
 var c=base;
 var r=rough;
 let panel=vec2f(q.x+q.z,q.y);
 if(kind==1.){
  let leak=stains(panel*vec2f(4.,.68))*.48+stains(panel*vec2f(23.,2.8))*.24+stains(panel*vec2f(1.,.62))*.28;
  let grain=stains(panel*65.);
  let tide=1.-smoothstep(.01,.47,min(q.y,3.37-q.y));
  let rot=smoothstep(.57,.84,leak+tide*.18);
  let peel=smoothstep(.60,.68,leak+grain*.09);
  let streak=smoothstep(.66,.84,stains(panel*vec2f(51.,1.4)))*smoothstep(.45,.7,leak);
  let paint=mix(vec3f(.225,.48,.433),vec3f(.92,.9,.79),step(1.47,q.y+grain*.01));
  c*=mix(paint,vec3f(.53,.44,.33),peel*.81);
  c*=mix(vec3f(1.),vec3f(.19,.15,.115),rot)*(1.-.52*tide)*(1.-streak*.56);
  r=mix(r,.35,streak);
 }else if(kind==2.){
  let sq=q.xz/.46;
  let grid=abs(fract(sq)-.5);
  let edge=max(grid.x,grid.y);
  let fw=clamp(fwidth(edge)*.65,.001,.12);
  let joint=smoothstep(.493-fw,.493+fw,edge);
  let pool=moisture(q.xz);
  let abrasion=stains(q.xz*26.);
  let line=step(abs(abs(q.x)-1.33),.033)*step(-8.8,q.z)*(1.-smoothstep(.4,.69,abrasion));
  c=mix(c,vec3f(.33,.238,.091),line*.84);
  c*=mix(.53,1.05,mottling(floor(sq)*7.73))*(1.-joint*.79)*(1.-pool*.61);
  r=mix(r,.10+.07*abrasion,pool*(1.-joint));
 }else{
  let grid=abs(fract(q.xz/vec2f(.6,1.2))-.5);
  c*=(1.-.84*smoothstep(.48,.498,max(grid.x,grid.y)))*(.54+.5*stains(q.xz));
 }
 return vec4f(c,r);
}`,
  [patina],
);

// Painted tin of the service machines and power-ups: chips on the baked
// edges, grime in the cavities, rain streaks down the sides.
const tin = wgslFn(
  `
fn tin(q:vec3f,base:vec3f,rough:f32,bake:vec3f)->vec4f{
 let grain=mottling(floor(q.xy*530.)+floor(q.z*530.)*7.3);
 let patches=stains(q.xy*7.+q.z*.6);
 let streak=stains(vec2f(q.x*70.+q.z*47.,q.y*2.2));
 let chip=smoothstep(.12,.65,bake.g*(.6+grain*.8));
 var c=mix(base,vec3f(.39,.37,.31),chip*.7)*mix(.53,1.,bake.r)*(1.-bake.b*.33)*(.96+grain*.08);
 c*=mix(.92,1.04,patches)*mix(.9,1.,smoothstep(.2,.6,streak));
 return vec4f(c,clamp(rough+bake.b*.18-chip*.12+(grain-.5)*.045,.17,.98));
}`,
  [patina],
);
const SLOTS = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "aoMap",
  "emissiveMap",
  "alphaMap",
];
// What shapes the code of a material: which slots are filled, and which of them
// hold the same picture. Never the pictures themselves (see own.js).
function make(material) {
  const { armory, supplyWear, site } = material.userData;
  const images = [
    ...SLOTS.map((slot) => material[slot]),
    armory?.uniforms.wearMap.value,
    armory?.uniforms.grungeMap.value,
    armory?.uniforms.weaveMap?.value,
    armory?.uniforms.hideMap?.value,
    armory?.uniforms.goreMap?.value,
    armory?.uniforms.detailMap?.value,
    supplyWear,
    ...(site?.over?.maps || []),
  ];
  return [
    ...Object.keys(material.defines || {}),
    armory?.dull ? "dull" : "",
    site?.loose ? "loose" : "",
    ...images.map((image) =>
      image ? images.indexOf(image) + ":" + image.channel : "",
    ),
  ].join("|");
}
/** The number types of the vertices, in the order of the attributes. */
const numbers = ({ attributes }) =>
  Object.keys(attributes)
    .sort()
    .map((name) => attributes[name].array.constructor.name)
    .join();
/** Dry matter swallows the light (see dull.js). */
function dulled(node) {
  const usual = node.setupSpecular;
  node.setupSpecular = function () {
    usual.call(this);
    const swallowed = mix(1, 0.18, smoothstep(0.3, 0.7, roughness)).toVar();
    for (const part of [specularColor, TSL.specularColorBlended, specularF90])
      part.mulAssign(swallowed);
  };
  return node;
}
// Keep the shared scene usable on both backends. Only extend translation for
// this renderer, leaving the original materials and their GL hooks intact.
export function installSurfaces(renderer) {
  const nodes = renderer._nodes,
    keyOf = nodes.getForRenderCacheKey.bind(nodes);
  nodes.getForRenderCacheKey = (object) =>
    keyOf(object) + make(object.material);
  const { backend } = renderer,
    build = backend.createNodeBuilder.bind(backend),
    pipelineOf = backend.getRenderCacheKey.bind(backend),
    destroy = backend.destroyTexture.bind(backend);
  // Three.js only looks at an object and its material to tell whether it
  // changed, which misses two things. A batch is culled and sorted anew for
  // every camera: all but the first of a shader would keep an older drawing
  // order. And when a drawn picture is replaced, by a new size of the screen or
  // of a shadow, what stands still would go on reading the one destroyed.
  let replaced = 0;
  backend.destroyTexture = (texture, ...rest) => {
    if (texture.isRenderTargetTexture || texture.isDepthTexture) replaced++;
    destroy(texture, ...rest);
  };
  const changed = nodes.needsRefresh.bind(nodes);
  nodes.needsRefresh = (object) => {
    const behind = object.replaced !== replaced;
    object.replaced = replaced;
    return changed(object) || behind || object.object.isBatchedMesh;
  };
  // Two models of one make share a pipeline, but three.js never compares the
  // number types of their vertices: the second would be read as the first.
  backend.getRenderCacheKey = (object) =>
    pipelineOf(object) + numbers(object.geometry);
  backend.createNodeBuilder = (object, ...rest) =>
    build(object?.isBatchedMesh ? anyBatch(object) : object, ...rest);
  const library = renderer.library;
  const original = library.fromMaterial.bind(library);
  library.fromMaterial = (material) => {
    const node = original(material);
    if (!node) return translateEffect(material);
    if (node === material) return node;
    if (material.userData.site) return translateSite(node, material);
    if (material.userData.flame) return translateFlame(node);
    const key = material.customProgramCacheKey();
    if (key === DULL) return dulled(node);
    if (key === HOLES) return dulled(translateHoles(node, material));
    const kind = { "ward-wall": 1, "ward-floor": 2, "ward-ceiling": 3 }[key];
    const weapon = material.userData.armory?.uniforms;
    let layer;
    if (kind)
      layer = weather(
        positionWorld,
        materialColor.rgb,
        materialRoughness,
        kind,
      );
    else if (material.userData.hordeUniforms) layer = infected(material, node);
    else if (weapon?.wearMap.value && weapon.grungeMap.value)
      layer = metal(
        weapon,
        material.userData.armory.dull ? dulled(node) : node,
      );
    else if (material.userData.supplyWear)
      layer = tin(
        varying(positionGeometry),
        materialColor.rgb,
        materialRoughness,
        ownTexture(
          (own) => own.userData.supplyWear,
          material.userData.supplyWear,
        ).rgb,
      );
    if (layer) {
      const finish = layer.toVar();
      node.colorNode = finish.rgb;
      node.roughnessNode = finish.a;
      if (material.userData.vessel) node.emissiveNode = vesselGlow(weapon);
      if (material.userData.bottle) seeThrough(node, finish, weapon);
      if (material.userData.dose) seeDose(node, finish, weapon);
    }
    if (kind === 2) {
      // Standing water is level: it hides the grain of the slab below.
      const dry = film(positionWorld.xz).toVar();
      node.normalNode = mix(
        normalView,
        materialNormal,
        dry.mul(0.88).add(0.12),
      ).normalize();
      node.outputNode = vec4(output.rgb, dry);
    }
    if (key === FADING || key === CLOUD)
      node.opacityNode = materialOpacity.mul(
        varying(attribute("bloodFade", "float")),
      );
    if (key === CLOUD) {
      const hung = afloat().toVar();
      node.opacityNode = node.opacityNode.mul(hung.x);
      node.colorNode = materialColor.mul(vec4(hung.yyy, 1));
    }
    return node;
  };
}
