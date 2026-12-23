import {
  BRDF_Lambert,
  diffuseColor,
  materialColor,
  materialNormal,
  materialReference,
  materialRoughness,
  normalView,
  positionGeometry,
  positionView,
  varying,
  vec3,
  vec4,
  wgsl,
  wgslFn,
} from "three/tsl";
import { PhysicalLightingModel, TSL } from "three/webgpu";
import { WOUNDS } from "../horde/material.js";
import { ownTexture } from "./own.js";

// WGSL counterpart of src/horde/material.js: the dead, their wounds and the
// blood on them. Change both together.

const decay = wgsl(`
fn rotHash(q:vec3f)->f32{
 let p=fract(q*.3183099+.1)*17.;
 return fract(p.x*p.y*p.z*(p.x+p.y+p.z));
}
fn rot(x:vec3f)->f32{
 let i=floor(x);
 let t=fract(x);
 let f=t*t*(3.-2.*t);
 return mix(mix(mix(rotHash(i),rotHash(i+vec3f(1,0,0)),f.x),
                mix(rotHash(i+vec3f(0,1,0)),rotHash(i+vec3f(1,1,0)),f.x),f.y),
            mix(mix(rotHash(i+vec3f(0,0,1)),rotHash(i+vec3f(1,0,1)),f.x),
                mix(rotHash(i+vec3f(0,1,1)),rotHash(i+vec3f(1,1,1)),f.x),f.y),f.z);
}
/* One bullet path. Returns hole, raw flesh, blood thickness, relief. */
fn pierced(q:vec3f,w:vec4f,path:vec4f,seed:f32,clot:f32,clock:f32)->vec4f{
 let dir=path.xyz;
 let rel=q-w.xyz;
 let along=dot(rel,dir);
 // The plane across the path: sideways, and down the body.
 let side=normalize(vec3f(dir.z+1e-4,0.,-dir.x));
 var up=cross(dir,side);
 if(up.y<0.){up=-up;}
 let lateral=dot(rel,side);
 let above=dot(rel,up);
 let r=w.w;
 if(abs(lateral)>r*4.||above>r*4.||above<-.42||abs(along-.12)>.5){return vec4f(0.);}
 // Leaving, the round pushes the flesh out in a torn star.
 let leaving=smoothstep(.09,.15,along);
 let star=.5+.5*sin(atan2(above,lateral)*5.+seed*9.+clot*3.);
 let size=r*mix(.62,1.05+.6*star,leaving);
 let k=length(vec2f(lateral,above))/size+(rot(q*190.+seed)-.5)*.5;
 let hole=1.-smoothstep(.42,.62,k);
 let raw=1.-smoothstep(.75,1.15,k)-hole;
 var blood=(1.-smoothstep(.8,2.3,k))*.75;
 // Drops thrown around it.
 blood=max(blood,smoothstep(.80,.86,rot(q*260.+seed*3.)-k*.035)*step(k,5.));
 var relief=raw*.0014-hole*.0045;
 // Runs, longer with time, each on its own wandering line.
 let age=max(0.,clock-path.w);
 let fall=-above;
 if(fall>0.){
  for(var j=0;j<3;j++){
   let id=seed+f32(j)*1.7;
   let luck=rotHash(vec3f(id,id*3.1,.7));
   let reach=r*1.5+(.05+.27*luck)*(1.-exp(-age*(.25+luck)));
   if(fall>reach){continue;}
   let t=fall/reach;
   let bend=(rot(vec3f(fall*34.,id*5.,id))-.5)*.016*min(1.,fall*24.);
   let lane=lateral-(luck-.5)*r*1.5-bend;
   let width=r*(.09+.12*luck)*(1.25-.55*t+.6*smoothstep(.9,1.,t))+.0011;
   let run=(1.-smoothstep(width*.55,width,abs(lane)))*(1.-smoothstep(.985,1.,t));
   blood=max(blood,run);
   relief+=run*.0005;
  }
 }
 return vec4f(hole,raw,blood,relief);
}
`);

// Flatten the small ring buffer at the WGSL interface so TSL can bind the
// same per-instance arrays as the WebGL material.
const slots = Array.from({ length: WOUNDS }, (_, i) => i);
/** Columns: colour; roughness, flesh, relief; strength of the reflections. */
const surface = wgslFn(
  `
fn infection(q:vec3f,base:vec3f,rough:f32,mask:vec4f,far:f32,blood:f32,decayed:vec4f,burn:f32,clock:f32,` +
    slots.map((i) => `w${i}:vec4f,d${i}:vec4f`).join(",") +
    `)->mat3x3<f32>{
 let wound=array<vec4f,${WOUNDS}>(${slots.map((i) => "w" + i).join(",")});
 let path=array<vec4f,${WOUNDS}>(${slots.map((i) => "d" + i).join(",")});
 let eye=smoothstep(.2,.5,1.-mask.a);
 let clot=rot(q*41.);
 let near=exp(-far*far*.35);
 let skin=step(.12,mask.b);
 // Close to the lens: pores of the skin, warp and weft of the cloth.
 var grain=0.;
 if(near>.02){
  grain=rot(q*mix(vec3f(640.,75.,640.),vec3f(310.),skin))-.5;
  if(skin<.5){grain+=rot(q*vec3f(95.,640.,95.))-.5;}
  grain*=near*(1.-eye);
 }
 // What is painted black is a hole: nothing in there mirrors the lamp.
 let open=max(eye,smoothstep(.0006,.005,max(base.r,max(base.g,base.b))));
 var flesh=mask.b;
 var c=base*(1.+grain*mix(.34,.16,skin));
 // No two of them rot alike: patches of livor on the skin, of filth on the
 // cloth, placed by the instance.
 let spots=rot(q*8.5+decayed.x)*.65+rot(q*27.-decayed.x)*.35;
 let spread=smoothstep(.5,.78,spots)*(1.-eye);
 let livor=mix(vec3f(1.),vec3f(.66,.5,.56),spread*decayed.y);
 let filth=mix(vec3f(1.),vec3f(.5,.42,.33),spread*decayed.z);
 c*=mix(filth,livor,skin);
 // Wet blood grows from the painted potential with the instance level.
 let fresh=smoothstep(1.-blood,1.13-blood,mask.r*(.8+.4*clot))*(1.-eye);
 var thick=fresh*(.45+.75*clot)*mix(1.6,1.,skin);
 var hole=0.;
 var raw=0.;
 var relief=grain*mix(.00034,.00022,skin)*(1.-fresh);
 for(var i=0;i<${WOUNDS};i++){
  if(wound[i].w<=0.){continue;}
  let mark=pierced(q,wound[i],path[i],f32(i)*7.3+1.,clot,clock);
  hole=max(hole,mark.x);
  raw=max(raw,mark.y);
  thick=max(thick,mark.z);
  relief+=mark.w;
 }
 // It gathers in beads.
 var bead=.5;
 if(thick>0.){
  bead=rot(q*125.);
  relief+=fresh*bead*.0011;
 }
 // A thin film of blood is red, a thick one nearly black.
 c=mix(c*exp(-vec3f(.95,3.4,3.6)*thick),vec3f(.02,.0017,.0013),smoothstep(.4,1.,thick)*.9);
 c=mix(c,vec3f(.046,.0045,.0037)*(.4+1.1*clot),raw*.9);
 c=mix(c,vec3f(.002,.0003,.0002),hole);
 let wet=max(raw,smoothstep(.1,.6,thick))*(1.-hole);
 flesh*=1.-.7*wet;
 var r=clamp(rough-decayed.w*mask.b*(.4+clot)*(1.-eye),.12,1.);
 // Cloth drinks the blood and only glistens where it clots.
 let soaked=(1.-skin)*(1.-raw);
 let drink=soaked*(.42-.26*smoothstep(.55,.8,bead));
 r=mix(r,.28+.22*(clot-.4)+drink,wet*.9);
 // Fibres and dead skin hardly mirror the lamp beside the lens, and a dead eye
 // catches it without flashing.
 var gloss=mix(mix(mix(.25,.6,skin),.35,eye)*open,1.-.6*soaked,wet);
 // Fire deaths: black, dry and dull.
 c*=mix(1.,.07+.12*clot,burn);
 r=mix(r,.92,burn);
 gloss*=(1.-hole)*(1.-.6*burn);
 flesh*=1.-burn;
 return mat3x3<f32>(c,vec3f(r,flesh,relief),vec3f(gloss));
}`,
  [decay],
);

// Blood and wounds stand out of the surface: bend the normal by the slope of
// their height, measured between neighbouring pixels.
const emboss = wgslFn(`
fn emboss(normal:vec3f,view:vec3f,relief:f32)->vec3f{
 let across=dpdx(view);
 let along=dpdy(view);
 let r1=cross(along,normal);
 let r2=cross(normal,across);
 let area=dot(across,r1);
 let limit=vec3f(abs(area)*1.6);
 let slope=sign(area)*(dpdx(relief)*r1+dpdy(relief)*r2);
 return normalize(abs(area)*normal-clamp(slope,-limit,limit));
}`);

/** Light creeps past the terminator of the skin, the red furthest. */
class FleshLighting extends PhysicalLightingModel {
  constructor(flesh) {
    super();
    this.flesh = flesh;
  }
  direct(input, builder) {
    super.direct(input, builder);
    const facing = normalView.dot(input.lightDirection);
    input.reflectedLight.directDiffuse.addAssign(
      facing
        .mul(facing)
        .mul(-7)
        .exp()
        .mul(this.flesh)
        .mul(vec3(0.3, 0.075, 0.045))
        .mul(input.lightColor)
        .mul(BRDF_Lambert({ diffuseColor })),
    );
  }
}

/**
 * rgb and roughness of a horde material, on top of its maps. Given the node
 * material, also its relief and the light that bleeds through the flesh.
 */
export function infected(material, node) {
  const param = (name, type = "float") =>
    materialReference("userData.hordeUniforms." + name + ".value", type);
  const point = param("hordeWounds", "vec4"),
    direction = param("hordeWoundDirs", "vec4");
  const body = surface(
    varying(positionGeometry),
    materialColor.rgb.mul(param("hordeTint", "color")),
    materialRoughness,
    ownTexture((own) => own.roughnessMap, material.roughnessMap),
    positionView.z,
    param("hordeBlood"),
    param("hordeDecay", "vec4"),
    param("hordeBurn"),
    param("hordeClock"),
    ...slots.flatMap((i) => [point.element(i), direction.element(i)]),
  ).toVar();
  if (node) {
    node.normalNode = emboss(materialNormal, positionView, body.element(1).z);
    node.setupLightingModel = () => new FleshLighting(body.element(1).y);
    const { setupSpecular } = node;
    node.setupSpecular = function () {
      setupSpecular.call(this);
      const { specularColor, specularColorBlended, specularF90 } = TSL;
      for (const part of [specularColor, specularColorBlended, specularF90])
        part.mulAssign(body.element(2).x);
    };
  }
  return vec4(body.element(0), body.element(1).x);
}
