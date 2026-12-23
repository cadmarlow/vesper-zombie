import {
  add,
  bitangentView,
  float,
  materialColor,
  materialEmissive,
  materialMetalness,
  materialNormal,
  materialReference,
  materialRoughness,
  mix,
  modelScale,
  normalView,
  positionGeometry,
  positionView,
  positionViewDirection,
  smoothstep,
  step,
  tangentView,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
  wgsl,
  wgslFn,
} from "three/tsl";
import { ARMS_TILES, UV_RANGE } from "../armory/material.js";
import { ownTexture } from "./own.js";

// WGSL counterpart of src/armory/material.js: worn finishes, camouflage, arms.

// Transfiguration, cracks and tempered steel: armoryCracks and armoryTemper of
// material.js, where they are explained.
const mineral = wgsl(`
fn mineral(q:vec3f)->vec3f{
 var p=fract(q*vec3f(.1031,.1030,.0973));
 p+=dot(p,p.yxz+33.33);
 return fract((p.xxy+p.yxx)*p.zyx);
}`);
const cracks = wgslFn(
  `
fn cracks(at:vec3f,time:f32,share:f32)->vec4f{
 let ax=dpdx(at);
 let ay=dpdy(at);
 var skin=cross(ax,ay);
 skin/=max(length(skin),1e-12);
 var p=at*40.;
 p+=.35*abs(fract(p.yzx*.9+vec3f(.1,.4,.7))-.5);
 p+=.07*abs(fract(p.zxy*3.7+vec3f(.3,.9,.2))-.5);
 p+=.02*abs(fract(p.yzx*11.)-.5);
 let cell=floor(p-.5);
 let f=p-.5-cell;
 var near=vec3f(9.);
 var best=99.;
 var key=0.;
 for(var i=0;i<8;i++){
  let o=vec3f(f32(i&1),f32((i>>1)&1),f32(i>>2));
  let h=mineral(cell+o);
  let r=o+(h-.5)*.86-f;
  let d=dot(r,r);
  if(d<best){best=d;near=r;key=dot(h,vec3f(1.7,2.9,4.1));}
 }
 let open=share*(1.+.85*sin(dot(p,vec3f(.9,.6,.35))+2.*sin(dot(p,vec3f(-.4,.7,.5)))));
 var ember=.5+.25*sin(dot(p,vec3f(7.1,8.3,4.7)))+.25*sin(dot(p,vec3f(-4.9,3.7,6.1))+time*.7);
 ember=smoothstep(.1,.9,ember);
 var light=0.;
 var gap=0.;
 var reach=0.;
 for(var i=0;i<8;i++){
  let o=vec3f(f32(i&1),f32((i>>1)&1),f32(i>>2));
  let h=mineral(cell+o);
  let r=o+(h-.5)*.86-f;
  let far=length(r-near);
  if(far<1e-3){continue;}
  let way=(r-near)/far;
  let edge=dot(.5*(near+r),way)/40.;
  if(edge>.007){continue;}
  let fate=fract(key+dot(h,vec3f(1.7,2.9,4.1)));
  let lean=dot(way,skin);
  let across=sqrt(max(1.-lean*lean,0.));
  let shown=smoothstep(.35,.65,across);
  let lit=smoothstep(0.,.22,open-fate)*shown;
  let wide=mix(.07,.17+.17*ember,lit)*1e-3*across;
  let px=max(abs(dot(ax,way))+abs(dot(ay,way)),1e-6);
  let line=max(min(edge+.5*px,wide)-max(edge-.5*px,-wide),0.)/px;
  light=max(light,line*lit);
  gap=max(gap,max(line,.5-edge*600.)*step(fate,.7)*shown);
  reach=max(reach,lit*(1.-edge/.007));
 }
 ember=mix(.1,1.,ember)*(.75+.25*sin(time*.9+dot(p,vec3f(.31,.23,.57))));
 return vec4f(light*ember,gap,pow(reach,6.)*ember,reach*reach);
}`,
  [mineral],
);
const temper = wgslFn(`
fn temper(at:vec3f,start:f32,heat:f32,facing:f32)->vec3f{
 let t=start+heat*.3+.14*sin(at.z*61.+2.*sin(at.y*83.+at.x*47.))+.07*sin(at.x*190.+at.y*130.+3.*sin(at.z*140.))-.1*(1.-facing);
 var c=mix(vec3f(.152,.124,.084),vec3f(.16,.086,.034),smoothstep(0.,.25,t));
 c=mix(c,vec3f(.128,.056,.104),smoothstep(.25,.48,t));
 c=mix(c,vec3f(.04,.072,.168),smoothstep(.45,.7,t));
 return mix(c,vec3f(.128,.168,.192),smoothstep(.7,1.,t));
}`);

// What a weapon went through. x: worn (burnished first, then bare), y: dirt,
// z: blood.
const history = wgslFn(`
fn history(bake:vec4f,grain:vec4f,stain:vec4f,broad:vec4f,wear:vec4f,level:vec2f)->vec3f{
 let thin=bake.g*(.5+.6*wear.x);
 let worn=saturate(thin+(grain.b-.5)*1.8*thin*thin*(1.-thin));
 return vec3f(
  max(worn,grain.g*wear.x*.1),
  clamp(bake.b*(.75+.5*grain.a),0.,1.)*wear.y*level.y,
  stain.r*smoothstep(.42,.7,broad.r*.7+broad.a*.45)*level.x*wear.w);
}`);
const patinate = wgslFn(`
fn patinate(base:vec3f,rough:f32,state:vec3f,bake:vec4f,grain:vec4f,wear:vec4f,tone:vec3f,edge:vec3f,surface:vec2f)->vec4f{
 var c=mix(tone,base,bake.a);
 c=mix(c,edge*mix(.7,1.,bake.a),smoothstep(.2,.9,state.x))*(.9+grain.a*.2);
 c=mix(c,vec3f(.034,.029,.023),state.y*.85);
 c=mix(c,c*vec3f(.36,.1,.07)+vec3f(.005,.0009,.0006),smoothstep(.05,.38,state.z));
 c=mix(c,vec3f(.017,.0026,.0019),smoothstep(.42,.85,state.z));
 // Occlusion also grounds direct light: the weapon casts no shadow.
 c*=mix(1.,bake.r,.62*wear.w);
 var r=mix(rough,surface.y,state.x)*mix(1.,.72+grain.r*.62,wear.z);
 r=mix(r,.88,state.y*.8);
 r=mix(r,.42,smoothstep(.1,.6,state.z)*.8);
 return vec4f(c,clamp(r,.04,1.));
}`);
const lustre = wgslFn(`
fn lustre(metal:f32,edge:f32,state:vec3f)->f32{
 return mix(metal,edge,smoothstep(.2,.9,state.x))*(1.-.85*state.y)*(1.-smoothstep(.42,.85,state.z));
}`);
// The second UV set is turned at random against the atlas: the grain gets its
// own frame, from the way its coordinates run across the screen.
const engrain = wgslFn(`
fn engrain(n:vec3f,at:vec3f,st:vec2f,tilt:vec2f)->vec3f{
 let a=cross(-dpdy(at),n);
 let b=cross(n,dpdx(at));
 let s0=dpdx(st);
 let s1=-dpdy(st);
 let u=a*s0.x+b*s1.x;
 let v=a*s0.y+b*s1.y;
 let k=inverseSqrt(max(max(dot(u,u),dot(v,v)),1e-14));
 return normalize(n+(u*tilt.x+v*tilt.y)*k);
}`);

// What the atlas of the arms is made of: skin, gear, cloth, and leather as
// the part of the gear that has a grain.
const matter = wgsl(`
fn matter(b:f32)->vec4f{
 let cloth=smoothstep(.62,.88,b);
 let skin=1.-smoothstep(.06,.2,b);
 let gear=(1.-cloth)*(1.-skin);
 return vec4f(skin,gear,cloth,gear*smoothstep(.36,.46,b));
}`);
// x soaked, y blood, z dust: the state of the arm at this point.
const filth = wgslFn(`
fn filth(bake:vec3f,smudge:vec4f,broad:vec4f,stain:vec4f,level:vec4f)->vec3f{
 return vec3f(
  smoothstep(.38,.72,broad.a*.75+smudge.a*.35)*level.w,
  stain.r*smoothstep(.25,.6,broad.r*.7+smudge.a*.4)*level.y,
  stain.a*(.35+.65*bake.r)*level.z);
}`);
const fabric = wgslFn(
  `
fn fabric(base:vec3f,bake:vec3f,weave:vec3f,grain:vec3f,smudge:vec4f,state:vec3f,gain:vec3f)->vec4f{
 let kind=matter(bake.b);
 var c=base*mix(1.,.62+.62*weave.b,kind.z)*mix(1.,.72+.5*grain.b,kind.w)*mix(1.,.9+.18*grain.b,kind.x);
 c=mix(c,vec3f(.088,.076,.06),state.z*.34*(1.-state.x)*(1.-.6*kind.x));
 c*=mix(1.,.56,state.x*kind.z);
 c=mix(c,c*vec3f(.44,.1,.07)+vec3f(.005,.0008,.0005),smoothstep(.04,.38,state.y));
 c=mix(c,vec3f(.017,.0026,.0019),smoothstep(.42,.85,state.y)*mix(1.,.7,kind.z));
 c*=dot(gain,kind.xyz);
 // Occlusion also grounds direct light: the arms cast no shadow.
 let deep=mix(vec3f(bake.r),pow(vec3f(bake.r),vec3f(.8,1.,1.08)),kind.x);
 c*=mix(vec3f(1.),deep,.75);
 var r=bake.g+(.5-grain.b)*.3*kind.w+(.45-grain.b)*.16*kind.x-(smudge.r-.4)*.16*(1.-kind.z);
 r=mix(r,mix(.3,.52,kind.z),state.x*mix(.5,.75,kind.z));
 r=mix(r,mix(.27,.6,kind.z),smoothstep(.1,.6,state.y)*.8);
 return vec4f(c,clamp(r,.1,1.));
}`,
  [matter],
);
const relief = wgslFn(
  `
fn relief(bake:vec3f,weave:vec3f,grain:vec3f,soak:f32)->vec2f{
 let kind=matter(bake.b);
 return (weave.rg*2.-1.)*.6*kind.z*(1.-.35*soak)+(grain.rg*2.-1.)*(.42*kind.w+.24*kind.x);
}`,
  [matter],
);
// Relief must not turn away from the eye: it would shade as a black hole
// (three.js divides by zero in the sheen when neither eye nor light see it).
const facing = wgslFn(`
fn facing(n:vec3f,eye:vec3f)->vec3f{
 let m=normalize(n);
 return normalize(m+eye*max(0.,.1-dot(m,eye)));
}`);
const fuzz = wgslFn(
  `
fn fuzz(bake:vec3f,soak:f32)->vec3f{
 let kind=matter(bake.b);
 return (vec3f(.15,.15,.135)*kind.z*(1.-.8*soak)+vec3f(.06,.035,.025)*kind.x)*bake.r;
}`,
  [matter],
);

const worn = (slot) => (material) =>
  material.userData.armory.uniforms[slot].value;
const wearOf = (u) => ownTexture(worn("wearMap"), u.wearMap.value);

/** Gloves, fingertips and sleeves. Also sets what `metal` cannot return. */
function arms(u, node, param) {
  const own = (slot, at) => ownTexture(worn(slot), u[slot].value, at);
  const at = varying(positionGeometry);
  const cloth = uv(1).mul(ARMS_TILES);
  const level = param("armsFilth", "vec4");
  const panel = at.xy.add(at.z.mul(vec2(0.47, 0.81)));
  const bake = wearOf(u).rgb.toVar();
  const weave = own("weaveMap", cloth).rgb.toVar();
  const grain = own("hideMap", cloth.mul(1.25)).rgb.toVar();
  const smudge = own(
    "grungeMap",
    cloth.mul(0.19).add(level.x.mul(0.31)),
  ).toVar();
  const state = filth(
    bake,
    smudge,
    own("grungeMap", panel.mul(0.83).add(level.x.mul(vec2(0.23, 0.41)))),
    own("goreMap", panel.mul(1.9).add(level.x.mul(vec2(0.37, 0.21)))),
    level,
  ).toVar();
  if (node) {
    const bump = relief(bake, weave, grain, state.x).toVar();
    node.normalNode = facing(
      node.normalMap
        ? materialNormal
            .add(tangentView.mul(bump.x))
            .add(bitangentView.mul(bump.y))
        : normalView,
      positionViewDirection,
    );
    node.sheenNode = fuzz(bake, state.x);
    node.sheenRoughnessNode = float(0.48);
    node.metalnessNode = float(0);
    node.specularIntensityNode = mix(0.25, 1, bake.r);
    node.aoNode = bake.r;
  }
  return fabric(
    materialColor.rgb,
    bake,
    weave,
    grain,
    smudge,
    state,
    param("armsGain", "vec3"),
  );
}

/** `node`, when given, also gets its normal, metalness and occlusion. */
export function metal(u, node) {
  const param = (name, type) =>
    materialReference("userData.armory.uniforms." + name + ".value", type);
  if (u.weaveMap) return arms(u, node, param);
  const own = (slot, at) => ownTexture(worn(slot), u[slot].value, at);
  const tiles = uv(1).mul(UV_RANGE);
  const wear = param("wearParams", "vec4"),
    edge = param("edgeSurface", "vec2"),
    detail = param("detailParams", "vec2");
  const bake = wearOf(u).toVar();
  const grain = own(
    "grungeMap",
    tiles.mul(param("grungeTile", "float")),
  ).toVar();
  const state = history(
    bake,
    grain,
    own("goreMap", tiles.mul(0.11)),
    own("grungeMap", add(tiles.mul(0.083), 0.37)),
    wear,
    param("weaponFilth", "vec2"),
  ).toVar();
  let base = materialColor.rgb,
    tone = param("toneColor", "color"),
    shine = materialMetalness,
    whole = 1;
  if (u.camoFire.value.x) {
    const fire = param("camoFire", "vec3");
    // Every mesh of a model is stored at a scale of its own.
    const at = varying(positionGeometry.mul(modelScale));
    const crack = cracks(at, param("armoryTime", "float"), fire.y).toVar();
    const burnt = step(0.3, edge.x);
    const steel = temper(
      at,
      fire.z,
      crack.w,
      normalView.dot(positionViewDirection).clamp(),
    ).toVar();
    base = mix(base.mul(0.45), steel, burnt);
    tone = mix(tone.mul(0.45), steel.mul(0.5), burnt);
    shine = mix(shine, 0.85, burnt);
    whole = crack.y.mul(0.85).oneMinus();
    if (node)
      node.emissiveNode = materialEmissive.add(
        param("camoVein", "color")
          .mul(fire.x)
          .mul(crack.x.add(crack.z.mul(0.03)))
          .mul(state.y.mul(0.5).oneMinus())
          .mul(smoothstep(0.42, 0.85, state.z).oneMinus()),
      );
  }
  if (node) {
    if (node.normalMap)
      node.normalNode = engrain(
        materialNormal,
        positionView,
        tiles,
        own("detailMap", tiles.mul(detail.x)).xy.mul(2).sub(1).mul(detail.y),
      );
    node.metalnessNode = lustre(shine, edge.x, state);
    node.aoNode = mix(1, bake.r, wear.w);
  }
  return patinate(
    base,
    materialRoughness,
    state,
    bake,
    grain,
    wear,
    tone,
    param("edgeColor", "color"),
    edge,
  ).mul(vec4(vec3(whole), 1));
}
