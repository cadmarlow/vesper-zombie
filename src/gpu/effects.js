import { MeshBasicNodeMaterial } from "three/webgpu";
import { ADDED } from "../effects/added.js";
import {
  materialReference,
  modelViewMatrix,
  normalView,
  positionView,
  uv,
  varying,
  vec4,
  wgslFn,
} from "three/tsl";

// WGSL counterparts of the few materials written directly in GLSL: gun
// sights and the reliquary. `userData.effect` names the translation.

const reticle = wgslFn(`
fn reticle(view:vec3f,forward:vec3f,side:vec3f,n:vec3f,tint:vec3f,kind:f32,scale:f32,power:f32,hold:f32,time:f32)->vec4f{
 let d=normalize(view);
 let ahead=normalize(mix(forward,vec3f(0.,0.,-1.),hold));
 let right=normalize(side-ahead*dot(side,ahead));
 let z=max(dot(d,ahead),1e-3);
 // Angular offset from the sight axis, in milliradians.
 let a=vec2f(dot(d,right),dot(d,cross(right,ahead)))/z*1000./scale;
 let r=length(a);
 let aa=max(fwidth(r)*select(1.,.7,kind<1.5),.04);
 var m=0.;
 // Red stays red up to about this radiance; above it, the film bleaches the
 // reticle to a pale pink that gets lost on a light wall.
 var glow=1.25;
 if(kind<.5){
  m=1.-smoothstep(2.5-aa,2.5+aa,r);
 }else if(kind<1.5){
  m=max(1.-smoothstep(1.2-aa,1.2+aa,r),1.-smoothstep(.75-aa,.75+aa,abs(r-9.5)));
  // Four ticks on the circle.
  let b=abs(a);
  let far=max(b.x,b.y);
  m=max(m,(1.-smoothstep(.7-aa,.7+aa,min(b.x,b.y)))*step(9.5,far)*(1.-smoothstep(12.4-aa,12.4+aa,far)));
 }else{
  let corona=1.-smoothstep(.6-aa,.6+aa,abs(r-4.5))+(1.-smoothstep(1.75-aa*3.,1.75+aa*3.,abs(r-4.5)))*.35;
  m=corona*(.85+.15*sin(time*9.+atan2(a.y,a.x)*5.))+1.-smoothstep(.35-aa,.35+aa,r);
  glow=3.2;
 }
 let fresnel=pow(1.-abs(dot(normalize(n),-d)),3.);
 let glass=mix(vec3f(.05,.09,.11),vec3f(.35,.5,.55),fresnel);
 let alpha=.05+fresnel*.2;
 return vec4f(glass*alpha*.35+tint*m*glow*power,clamp(alpha+m,0.,1.));
}`);

// Dust in the light of the reliquary: thick where it gets out, never still.
// Seen edge on, a sheet is sampled far outside of itself: hence the clamp.
const veil = wgslFn(`
fn veil(seen:vec2f,tint:vec3f,time:f32,power:f32)->vec4f{
 let at=clamp(seen,vec2f(0.),vec2f(1.));
 let edge=1.-abs(at.x*2.-1.);
 let rays=.55+.45*sin(at.x*19.+time*.17)*sin(at.x*8.3-time*.11);
 let smoke=.78+.22*sin(at.x*2.+at.y*3.-time*.4);
 let fade=smoothstep(0.,.16,at.y)*pow(1.-at.y,1.5)/(1.+1.5*at.y);
 return vec4f(tint,edge*edge*(3.-2.*edge)*rays*smoke*fade*power);
}`);

const uniformOf = (name, type = "float") =>
  materialReference("uniforms." + name + ".value", type);
const axis = (x, y, z) =>
  varying(modelViewMatrix.mul(vec4(x, y, z, 0)).xyz).normalize();

/** Node material standing in for a GLSL one, or null when none is known. */
export function translateEffect(material) {
  const kind = material.userData.effect;
  if (!kind) return null;
  const node = new MeshBasicNodeMaterial();
  for (const key of [
    "transparent",
    "depthWrite",
    "depthTest",
    "side",
    ...Object.keys(ADDED),
  ])
    node[key] = material[key];
  node.fog = false;
  let color;
  if (kind === "reticle")
    color = reticle(
      positionView,
      axis(0, 0, -1),
      axis(1, 0, 0),
      normalView,
      uniformOf("reticleColor", "color"),
      uniformOf("kind"),
      uniformOf("scale"),
      uniformOf("brightness"),
      uniformOf("hold"),
      uniformOf("time"),
    );
  else
    color = veil(
      uv(),
      uniformOf("tint", "color"),
      uniformOf("time"),
      uniformOf("power"),
    );
  const shade = color.toVar();
  node.colorNode = shade.rgb;
  node.opacityNode = shade.a;
  // Three only refreshes uniforms of a still object when its material says
  // that it holds nodes; the original is the one it asks.
  material.animated = shade;
  return node;
}
