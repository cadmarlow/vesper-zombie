import {
  attribute,
  float,
  materialNormal,
  materialReference,
  mix,
  normalMap,
  normalView,
  normalWorldGeometry,
  output,
  positionGeometry,
  positionLocal,
  positionWorld,
  renderGroup,
  texture,
  time,
  uniform,
  uv,
  varying,
  vec2,
  vec4,
  wgsl,
  wgslFn,
} from "three/tsl";
import { GLOW_RANGE } from "../site/glow.js";
import { siteGlow, siteGround } from "../site/material.js";
import { noiseTexture } from "../site/textures.js";
import { ownTexture } from "./own.js";

// WGSL counterpart of src/site/material.js, with more depth: standing water,
// mould that follows the corners, blood with a skin on it.

const shared = wgsl(`
// Distance to the shore of a puddle: water fills the hollows of the scan first.
fn shore(place:vec4f,cavity:f32,grit:f32,flood:f32)->f32{
 return (place.g*2.-1.+(1.-cavity)*.5+(grit-.5)*.5)*step(.01,flood);
}
`);

const shell = wgslFn(
  `
fn shell(p:vec3f,n:vec3f,albedo:vec3f,broad:vec3f,arm:vec3f,coat:vec4f,band:vec4f,
 place:vec4f,broadly:vec4f,streak:vec4f,grit:vec4f,traits:vec4f)->vec4f{
 let level=step(.5,abs(n.y));
 let wall=1.-level;
 // A second, wider reading of the scan hides its repetition.
 let tone=dot(broad,vec3f(.3333));
 var c=albedo*mix(1.,clamp(tone*3.,.45,1.5),.34)*mix(.72,1.16,broadly.r);
 var r=arm.g*mix(1.12,.9,broadly.g);
 // Two coats of oil paint meeting at a hand-drawn stripe.
 let holds=mix(1.,arm.b,traits.x);
 let two=step(.02,band.a);
 let line=band.a*4.+(grit.r-.5)*.022;
 c*=mix(vec3f(1.),mix(coat.rgb,band.rgb,step(p.y,line)*two),holds);
 c*=1.-.72*(1.-smoothstep(.013,.019,abs(p.y-line)))*two*holds;
 // Leaks run down the walls and rust what they touch.
 let run=smoothstep(.5,.74,streak.r*.6+streak.g*.2+broadly.g*.28)*wall*traits.y;
 let thread=smoothstep(.62,.8,streak.a*.55+streak.b*.45)*run;
 c*=mix(vec3f(1.),vec3f(.36,.26,.17),run*.78)*(1.-thread*.42);
 r=mix(r,.38,run*.55);
 // Black mould lives in the corners and wherever the damp stays.
 let corner=1.-smoothstep(.03,.18,place.r);
 let damp=broadly.b*.5+grit.b*.2+corner*.34+coat.a*.2-level*.05;
 let mould=smoothstep(.58,.9,damp)*mix(1.,.6,level);
 let spots=smoothstep(.58,.74,grit.a*.6+damp*.45)*smoothstep(.52,.7,damp)*wall;
 c*=mix(vec3f(1.),vec3f(.22,.2,.15),mould*.7)*(1.-spots*.38);
 let moss=smoothstep(.52,.74,broadly.a*.35+broadly.b*.3+grit.b*.2+corner*.2+smoothstep(1.2,0.,p.y)*wall*.16)*traits.w;
 c=mix(c,vec3f(.026,.036,.012)*(.5+grit.a*1.2),moss*.62);
 r=mix(r,.96,moss*.7);
 // Dirt gathers along the skirting and under the furniture.
 let foot=mix(smoothstep(.62,0.,p.y)*(.3+.7*grit.r)*wall,place.b*(.62+.38*grit.g),level);
 c*=1.-foot*.66;
 r=mix(r,.95,foot*.45);
 // Soot and old blood, where the plan put them.
 let burn=smoothstep(.36,.62,place.a+(grit.r-.5)*.34)*step(.02,place.a);
 c=mix(c,vec3f(.017,.01,.008),burn*.88);
 r=mix(r,.42,burn*.6);
 // Dry overhead: a ceiling never shines like a wet road.
 r=max(r,.84*step(.5,-n.y));
 // A dark rim, then water.
 let edge=shore(place,arm.r,grit.r,traits.z)*level;
 let wet=smoothstep(0.,.13,edge);
 let soaked=smoothstep(-.55,.04,edge)*step(.01,traits.z)*level*step(.03,place.g);
 c*=1.-.52*soaked;
 r=mix(mix(r,.34,soaked*.75),.045+.05*grit.a,wet);
 return vec4f(c,clamp(r,.04,1.));
}`,
  [shared],
);
// Bumps smaller than a pixel read as roughness, or the lamp makes them sparkle
// (Tokuyoshi and Kaplanyan's filter on the mapped normal).
const calm = wgslFn(`
fn calm(r:f32,n:vec3f)->f32{
 let du=dpdx(n);
 let dv=dpdy(n);
 let spread=min(.5*(dot(du,du)+dot(dv,dv)),.3);
 return clamp(sqrt(r*r+spread),.04,1.);
}`);
const showing = wgslFn(`
fn showing(share:f32,height:f32,grit:f32)->f32{
 return smoothstep(.38,.62,share+(height-.6)*.5+(grit-.5)*.5);
}`);
const water = wgslFn(
  `
fn water(n:vec3f,arm:vec3f,place:vec4f,grit:vec4f,traits:vec4f)->f32{
 return smoothstep(0.,.13,shore(place,arm.r,grit.r,traits.z))*step(.5,n.y);
}`,
  [shared],
);
const nook = wgslFn(`
fn nook(p:vec3f,n:vec3f,arm:vec3f,place:vec4f)->f32{
 let level=step(.5,abs(n.y));
 let corner=1.-smoothstep(.02,.2,place.r);
 return arm.r*mix(1.,.45,corner)*(1.-.5*place.b*level)*(1.-.35*exp(-p.y*4.5)*(1.-level));
}`);

// Returns colour, and roughness and metalness packed in the last channel.
const dress = wgslFn(`
fn dress(p:vec3f,up:f32,albedo:vec3f,arm:vec3f,tint:vec4f,wear:vec4f,broadly:vec4f,grit:vec4f,
 edge:vec3f,traits:vec4f)->vec4f{
 let painted=max(traits.x,0.);
 let holds=mix(1.,arm.b,painted);
 var c=albedo*mix(vec3f(1.),tint.rgb,holds)*mix(.76,1.14,broadly.r);
 var r=arm.g*mix(.72,1.22,tint.a);
 var m=mix(traits.y*arm.b,(1.-holds)*.55,painted);
 // Edges rubbed bare by decades of hands and trolleys.
 let rub=smoothstep(.26,.8,wear.g*(.5+grit.r))*traits.z;
 c=mix(c,edge*(.55+.9*grit.g),rub*.82);
 r=mix(r,.4,rub*.55);
 // Grease and dirt stay in the crevices.
 let filth=clamp(wear.b*(.5+grit.b)+(1.-wear.r)*.38,0.,1.);
 c*=mix(vec3f(1.),vec3f(.25,.2,.145),filth*.82);
 r=mix(r,.92,filth*.55);
 m*=1.-filth*.8;
 // Dust lies on whatever faces up and was not touched since.
 let dust=smoothstep(.45,.95,up)*traits.w*smoothstep(.12,.62,broadly.g*.6+grit.r*.5)*wear.r;
 c=mix(c,vec3f(.19,.172,.142)*(.75+.5*grit.a),dust*.6);
 r=mix(r,.97,dust*.85);
 m*=1.-dust;
 // Stone and wood drink water: it darkens them and feeds a green film.
 let porous=step(traits.x,-.5);
 let damp=smoothstep(.1,.7,wear.a*(.55+.9*grit.g))*porous;
 c*=mix(vec3f(1.),vec3f(.4,.43,.34),damp);
 r=mix(r,.5,damp*.6);
 // Blood: a brown tide in the fibres, dark red where it soaked through, and a
 // glossy skin where it pooled. It only takes light away: never pink.
 let bled=wear.a*(.58+.84*grit.g)*(1.-porous);
 let soak=smoothstep(.2,.52,bled);
 let thick=smoothstep(.5,.92,wear.a*(.7+.5*grit.b));
 c*=mix(vec3f(1.),vec3f(.58,.38,.23),smoothstep(.09,.3,bled));
 c=mix(c,c*vec3f(.34,.07,.042)+vec3f(.006,.0007,.0003),soak);
 c=mix(c,vec3f(.013,.0032,.0026),thick*soak);
 // Dull or sharp, nothing between: a half gloss turns mauve under the torch.
 r=mix(r,mix(.94,.13,smoothstep(.55,.72,thick)),soak);
 m*=1.-soak;
 return vec4f(c,floor(clamp(r,.05,1.)*255.)+clamp(m,0.,1.)*.98);
}`);

const spill = wgslFn(`
fn spill(p:vec3f,n:vec3f,g:vec4f,sky:vec3f)->vec3f{
 // Lamps hang low: their glow dies under the vaults, the sky's does not.
 return g.rgb*g.rgb*${GLOW_RANGE.toFixed(2)}*exp(-max(0.,p.y-2.6)*.3)+sky*g.a*g.a*(.55+.45*n.y);
}`);
// Shared by every material: animated once per frame, whatever stands still.
const whole = (value) => uniform(value).setGroup(renderGroup);
/** Radiance a surface receives from its surroundings, torch and lamps aside. */
export function surroundings(p = positionWorld, n = normalWorldGeometry) {
  const frame = whole(siteGlow.frame.value);
  const at = p.xz.add(n.xz.mul(0.35)).sub(frame.xy).mul(frame.zw);
  return spill(
    p,
    n,
    texture(siteGlow.texture.value, at),
    whole(siteGlow.sky.value),
  );
}
const sway = wgslFn(`
fn sway(flame:vec2f,time:f32)->vec3f{
 let t=time*(7.+flame.y*3.)+flame.y*41.;
 return flame.x*flame.x*.011*vec3f(sin(t)+.6*sin(t*2.3+1.),.5*sin(t*1.9),cos(t*1.17)+.5*sin(t*2.9));
}`);
const burn = wgslFn(`
fn burn(h:f32)->vec3f{
 return mix(vec3f(1.3,1.25,1.1),vec3f(1.,.62,.3),smoothstep(.35,1.,h));
}`);
/** Candle flames (see flameMaterial). */
export function translateFlame(node) {
  const flame = attribute("flame", "vec2");
  node.positionNode = positionLocal.add(sway(flame, time));
  node.colorNode = burn(varying(flame.x));
  return node;
}

const maps = (material) => ({
  albedo: ownTexture((own) => own.map, material.map).rgb,
  arm: ownTexture((own) => own.roughnessMap, material.roughnessMap).rgb.toVar(),
});
const trait = () => materialReference("userData.site.traits", "vec4");
/** Maps of the older surface that shows through (see OVER_COLOR). */
const older = (material, slot, at) =>
  ownTexture(
    (own) => own.userData.site.over.maps[slot],
    material.userData.site.over.maps[slot],
    at,
  );

/** Fills the node material of a surface made by src/site/material.js. */
export function translateSite(node, material) {
  const { site } = material.userData,
    noise = noiseTexture(),
    p = positionWorld,
    n = normalWorldGeometry;
  let { albedo, arm } = maps(material),
    relief = materialNormal,
    band = varying(attribute(site.shell ? "band" : "tint", "vec4"));
  if (site.shell) {
    const frame = whole(siteGround.frame.value);
    const flat = n.y.abs().step(0.5);
    const side = vec2(p.x.add(p.z), p.y),
      seen = mix(side, p.xz, flat).toVar();
    const place = texture(
      siteGround.texture.value,
      p.xz.add(n.xz.mul(0.5)).sub(frame.xy).mul(frame.zw),
    ).toVar();
    const macro = texture(noise, seen.mul(0.13)),
      streak = texture(noise, side.mul(vec2(0.62, 0.028))),
      grit = texture(noise, seen.mul(0.9)).toVar();
    const broad = ownTexture(
      (own) => own.map,
      material.map,
      uv().yx.mul(0.31),
    ).rgb;
    if (site.over) {
      // Earth over an older paving: the tallest stones come out first.
      const spot = uv().mul(
          materialReference("userData.site.over.scale", "float"),
        ),
        below = older(material, 2, spot).rgb.toVar();
      const bare = showing(band.a, below.r, grit.r).toVar();
      albedo = mix(albedo, older(material, 0, spot).rgb, bare);
      arm = mix(arm, below, bare).toVar();
      relief = mix(
        materialNormal,
        normalMap(older(material, 1, spot), vec2(1.15)),
        bare,
      ).normalize();
      band = vec4(0);
    }
    const finish = shell(
      p,
      n,
      albedo,
      broad,
      arm,
      varying(attribute("coat", "vec4")),
      band,
      place,
      macro,
      streak,
      grit,
      trait(),
    ).toVar();
    node.colorNode = finish.rgb;
    node.metalnessNode = float(0);
    const shade = nook(p, n, arm, place).toVar();
    node.aoNode = shade;
    node.emissiveNode = finish.rgb.mul(surroundings()).mul(shade);
    // Standing water is level: it hides the grain of the slab below.
    const wet = water(n, arm, place, grit, trait()).toVar();
    node.normalNode = mix(relief, normalView, wet.mul(0.9)).normalize();
    node.roughnessNode = calm(finish.a, node.normalNode);
    // The lens reads how wet a surface is from the alpha channel.
    node.outputNode = vec4(output.rgb, wet.oneMinus());
    return node;
  }
  // A moving part keeps its stains: they are drawn in its own space.
  const at = site.loose ? varying(positionGeometry) : p;
  const macro = texture(
      noise,
      vec2(at.x.add(at.z.mul(0.7)), at.y.add(at.z.mul(0.4))).mul(0.31),
    ),
    grit = texture(
      noise,
      vec2(at.x.add(at.y.mul(0.6)), at.z.add(at.y.mul(0.8))).mul(2.3),
    );
  const wear = varying(attribute("wear", "vec4")).toVar();
  const finish = dress(
    p,
    n.y,
    albedo,
    arm,
    band,
    wear,
    macro,
    grit,
    materialReference("userData.site.edge", "color"),
    trait(),
  ).toVar();
  node.colorNode = finish.rgb;
  node.roughnessNode = calm(finish.a.floor().div(255), materialNormal);
  node.metalnessNode = finish.a.fract();
  node.aoNode = arm.r.mul(wear.r);
  node.emissiveNode = finish.rgb
    .mul(surroundings())
    .mul(arm.r.mul(wear.r))
    .mul(finish.a.fract().oneMinus());
  return node;
}
