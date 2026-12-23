import {
  materialColor,
  materialRoughness,
  positionWorld,
  wgsl,
  wgslFn,
  varying,
  attribute,
  materialOpacity,
  vec2,
  positionGeometry,
  texture,
  uv,
  materialReference,
} from "three/tsl";
import { surfaceTexture } from "../surfaces.js";
import { WOUNDS } from "../horde/material.js";

export const patina = wgsl(`
fn mottling(p:vec2f)->f32{
 let a=fract(vec3f(p.xyx)*vec3f(.1031,.103,.0973));
 let b=a+dot(a,a.yzx+33.33);
 return fract((b.x+b.y)*b.z);
}
fn stains(p:vec2f)->f32{
 let i=floor(p);
 let t=smoothstep(vec2f(0.),vec2f(1.),fract(p));
 return mix(mix(mottling(i),mottling(i+vec2f(1,0)),t.x),
            mix(mottling(i+vec2f(0,1)),mottling(i+1.),t.x),t.y);
}
fn moisture(p:vec2f)->f32{
 let field=stains(p*1.6)*.52+stains(p*.53)*.32+stains(p*13.)*.16;
 return smoothstep(.44,.55,field);
}
`);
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

// Use the original bind-space geometry for eyes and impacts, even mid-lunge.
// Flatten the small ring buffer at the WGSL interface so TSL can bind the
// same per-instance arrays as the WebGL material.
const slots = Array.from({ length: WOUNDS }, (_, i) => i);
const skin = wgslFn(
  `
fn infection(q:vec3f,base:vec3f,rough:f32,mask:vec4f,faceUV:vec2f,scan:vec3f,landmarks:vec4f,blood:f32,amount:f32,burn:f32,` +
    slots.map((i) => `w${i}:vec4f,d${i}:vec4f`).join(",") +
    `)->vec4f{
 let wound=array<vec4f,` +
    WOUNDS +
    `>(` +
    slots.map((i) => "w" + i).join(",") +
    `);
 let direction=array<vec4f,` +
    WOUNDS +
    `>(` +
    slots.map((i) => "d" + i).join(",") +
    `);
 let panel=q.xy+q.z*vec2f(.47,.81);
 let clot=stains(panel*38.);
 let pore=stains(panel*364.);
 let tissue=stains(panel*vec2f(73.,38.));
 let spray=stains(panel*vec2f(52.,19.))*.44+pore*.29+tissue*.27;
 let fibers=smoothstep(.43,.69,spray);
 let fresh=smoothstep(1.-blood,1.1-blood,mask.r);
 let face=smoothstep(1.38,1.58,q.y);
 let milk=(1.-mask.a)*(1.-mask.a);
 let island=(1.-smoothstep(.72,1.05,length((faceUV-vec2f(.5,.333))*vec2f(4.21,3.8))))*(1.-milk);
 let crust=smoothstep(.31,.77,mask.r+.25*spray)*fibers;
 var c=mix(base,vec3f(.05+.08*clot,.007,.004),fresh*.9);
 c*=mix(vec3f(1.),mix(vec3f(.29,.23,.17),vec3f(.061,.012,.008),crust),fibers*.51+crust*.46);
 c=mix(c,scan*vec3f(.88,.97,1.02),island*amount);
 c*=mix(vec3f(1.),vec3f(.47,.54,.48),fresh*(1.-island));
 let bruise=smoothstep(.57,.84,tissue*.6+.32*clot+.22*pore);
 let pallor=mix(c,vec3f(dot(c,vec3f(.3,.55,.15))),.36)*mix(vec3f(1.29,1.36,1.23),vec3f(.61,.43,.48),bruise);
 c=mix(c,pallor,face*(1.-fresh))*(.8+.35*pore);
 let retina=q.xy-select(landmarks.zw,landmarks.xy,q.x>0.);
 let radius=length(retina+vec2f(.0003,-.0006));
 let cataract=mix(vec3f(.019,.024,.021),vec3f(.107,.145,.131),1.-smoothstep(.001,.0055,radius));
 let iris=mix(cataract,vec3f(.164,.153,.127)*(.62+.52*pore),smoothstep(.0053,.0067,radius));
 c=mix(c,iris*(.11+.89*smoothstep(.0022,.0033,radius)),milk);
 var wet=max(fresh*(1.-island*.65),max(milk,.38*face*tissue));
 for(var i=0;i<` +
    WOUNDS +
    `;i++){
   let mark=wound[i];
   if(mark.w<=0.){continue;}
   let axis=direction[i].xyz;
   let rel=q-mark.xyz;
   let along=dot(rel,axis);
   let path=rel-axis*along+axis*max(0.,abs(along-.12)-.42);
   let k=length(path)/mark.w+pore*.44;
   let drip=(1.-smoothstep(.25,.9,(length(path.xz)+.012*tissue)/mark.w))*step(rel.y,0.)*exp(min(0.,rel.y)/(.09+mark.w*2.));
   let raw=max(.9*drip,1.-smoothstep(.6,2.,k));
   c=mix(c,mix(vec3f(.015,.002,.001),vec3f(.16,.01,.004),smoothstep(.35,.68,k)),raw);
   wet=max(wet,raw);
 }
 return vec4f(c*(1.-.85*burn),max(mix(rough,.28,wet*.85),.41+.095*clot-.12*island));
}`,
  [patina],
);

const abrasion = wgslFn(`
fn abrasion(base:vec3f,rough:f32,bake:vec3f,grain:vec4f,wear:vec4f,edge:vec3f,surface:vec2f)->vec4f{
 let scratches=smoothstep(.25,.75,bake.g*wear.x*(.45+grain.a*1.1)+(grain.b-.5)*.35);
 let worn=max(scratches,grain.g*wear.x*(.12+bake.g*.5));
 let grime=clamp(bake.b*1.3+(1.-bake.r)*.45,0.,1.)*wear.y;
 let tint=mix(base,edge,worn)*(1.-.55*grime)*(.92+grain.a*.16)*mix(1.,bake.r,wear.w);
 return vec4f(tint,mix(rough*mix(1.,.72+grain.r*.62,wear.z),surface.y,worn));
}`);
function infected(material) {
  const param = (name, type = "float") =>
    materialReference("userData.hordeUniforms." + name + ".value", type);
  const point = param("hordeWounds", "vec4"),
    direction = param("hordeWoundDirs", "vec4");
  const faceUV = uv().mul(vec2(2, 1)).sub(vec2(1, 0));
  return skin(
    varying(positionGeometry),
    materialColor.rgb.mul(param("hordeTint", "color")),
    materialRoughness,
    texture(material.roughnessMap, uv()),
    faceUV,
    texture(surfaceTexture("infectedFace") ?? material.map, faceUV).rgb,
    param("wardEyes", "vec4"),
    param("hordeBlood"),
    param("wardSkin"),
    param("hordeBurn"),
    ...slots.flatMap((i) => [point.element(i), direction.element(i)]),
  );
}
function metal(u) {
  const param = (name, type) =>
    materialReference("userData.armory.uniforms." + name + ".value", type);
  return abrasion(
    materialColor.rgb,
    materialRoughness,
    texture(u.wearMap.value, uv()).rgb,
    texture(u.grungeMap.value, uv(1).mul(7.2)),
    param("wearParams", "vec4"),
    param("edgeColor", "color"),
    param("edgeSurface", "vec2"),
  );
}

// Keep the shared scene usable on both backends. Only extend translation for
// this renderer, leaving the original materials and their GL hooks intact.
export function installSurfaces(renderer) {
  const library = renderer.library;
  const original = library.fromMaterial.bind(library);
  library.fromMaterial = (material) => {
    const node = original(material);
    if (!node || node === material) return node;
    const key = material.customProgramCacheKey();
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
    else if (material.userData.hordeUniforms) layer = infected(material);
    else if (weapon?.wearMap.value && weapon.grungeMap.value)
      layer = metal(weapon);
    if (layer) {
      const finish = layer.toVar();
      node.colorNode = finish.rgb;
      node.roughnessNode = finish.a;
    }
    if (key === "vesper-blood-fade-1")
      node.opacityNode = materialOpacity.mul(
        varying(attribute("bloodFade", "float")),
      );
    return node;
  };
}
