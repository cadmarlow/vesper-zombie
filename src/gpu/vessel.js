import {
  cameraPosition,
  materialReference,
  modelWorldMatrixInverse,
  normalGeometry,
  positionGeometry,
  screenCoordinate,
  varying,
  vec4,
  wgsl,
  wgslFn,
} from "three/tsl";
import { ownTexture } from "./own.js";

// WGSL counterpart of src/armory/vessel.js: what lives in the ampoule.

const noise = wgsl(`
fn vesselHash(q:vec3f)->f32{
 var p=fract(q*vec3f(.1031,.103,.0973));
 p+=dot(p,p.yxz+33.33);
 return fract((p.x+p.y)*p.z);
}
fn vesselNoise(x:vec3f)->f32{
 let i=floor(x);
 var f=fract(x);
 f=f*f*(3.-2.*f);
 return mix(
  mix(mix(vesselHash(i),vesselHash(i+vec3f(1.,0.,0.)),f.x),mix(vesselHash(i+vec3f(0.,1.,0.)),vesselHash(i+vec3f(1.,1.,0.)),f.x),f.y),
  mix(mix(vesselHash(i+vec3f(0.,0.,1.)),vesselHash(i+vec3f(1.,0.,1.)),f.x),mix(vesselHash(i+vec3f(0.,1.,1.)),vesselHash(i+vec3f(1.,1.,1.)),f.x),f.y),f.z);
}`);
const thread = wgsl(`
fn vesselThread(k:f32,z:f32,t:f32,shock:f32,form:vec4f,drift:vec3f)->vec2f{
 let m=abs(z)/form.z;
 if(form.w<=0.){
  let b=k+z*.2+.5*sin(z*.17-t*.6+k)+t*.4;
  return (3.6+1.7*sin(z*.31+t*.8+k*2.))*(1.-.7*m*m)*vec2f(cos(b),sin(b));
 }
 var far=mix(form.w*.7,form.y*.86,smoothstep(.02,.42,m))*(1.-.86*smoothstep(.5,1.,m));
 far+=(1.1+1.5*shock)*sin(z*.13+t*.7+k*5.)*smoothstep(.1,.3,m)*(1.-m);
 let a=k+.6*sin(z*.045+t*.23+k*2.)+.24*sin(z*.12-t*.6+k*7.)+shock*.35*sin(z*.4+t*47.+k);
 return drift.xy*(1.-m)+far*vec2f(cos(a),sin(a));
}`);
const inside = wgslFn(
  `
fn inside(place:vec3f,from_:vec3f,normal:vec3f,form:vec4f,along:f32,state:vec3f,drift:vec3f,way:vec3f,detail:vec2f,t:f32,pixel:vec2f)->vec3f{
 var at=place*form.x;
 var eye=from_*form.x;
 var n=normalize(normal);
 var up=way;
 if(along>.5){ at=at.xzy; eye=eye.xzy; n=n.xzy; up=up.xzy; }
 let grain=vesselHash(vec3f(pixel,fract(t)*977.));
 let radius=form.y;
 let halfway=form.z;
 let lit=form.w>0.;
 let life=state.x;
 let shock=state.y;
 let HOT=vec3f(.62,1.,.80);
 let DEEP=vec3f(.02,.42,.29);
 let ABYSS=vec3f(.004,.055,.05);
 let look=normalize(at-eye);
 let v=refract(look,n,.69);
 let rim=pow(1.-clamp(-dot(look,n),0.,1.),3.);
 var light=DEEP*rim*.022*life;
 let a=max(dot(v.xy,v.xy),1e-4);
 let b=dot(at.xy,v.xy);
 let c=dot(at.xy,at.xy)-radius*radius;
 var h=b*b-a*c;
 if(h<=0.){ return light; }
 h=sqrt(h);
 let ends=(vec2f(-halfway,halfway)-at.z)/select(v.z,1e-4,abs(v.z)<1e-4);
 var near=max(max((-b-h)/a,min(ends.x,ends.y)),0.);
 var far=min((-b+h)/a,max(ends.x,ends.y));
 if(far<=near){ return light; }
 let brim=select(mix(-halfway,halfway*.86,state.z),radius*.74,lit);
 let climb=dot(v,up);
 let cross_=(brim-dot(at,up))/select(climb,1e-4,abs(climb)<1e-4);
 let over=dot(at+v*near,up)-brim;
 let wet=exp(-over*over*6.);
 if(over>0.){ near=select(far,min(cross_,far),climb<0.); }
 else if(climb>0.){ far=min(far,cross_); }
 let heart=select(vec3f(0.),drift+vec3f(.9*sin(t*.31),.7*sin(t*.43+2.),1.6*sin(t*.19)),lit);
 let o=at-heart;
 let mid=-dot(o,v);
 let off=dot(o,o)-mid*mid;
 // The core has no clean outline: it breathes and crawls.
 let edge=normalize(o+v*mid);
 let pupil=form.w*(.97-.3*shock+.05*sin(t*1.3)+.14*(vesselNoise(edge*2.6+vec3f(0.,0.,t*.35))-.5));
 let blur=max(.18,length(at-eye)*.0011);
 let hides=select(0.,smoothstep(pupil+blur,pupil-blur,sqrt(max(off,0.)))*step(near,mid),lit);
 let post=-b/a;
 let pin=at+v*post;
 let thin=2.25-dot(pin.xy,pin.xy);
 if(lit&&thin>0.&&abs(pin.z)>halfway*.58&&post>near&&post<far){
  far=post-sqrt(thin/a);
  light+=DEEP*.006*life*(.4+thin*.4);
 }
 if(far>near){
  light+=ABYSS*(1.-exp(-(far-near)*.03))*.20*(1.-.95*hides)*life;
  let reach=sqrt(max(off,5.));
  let a0=atan((near-mid)/reach);
  let turn=(atan((far-mid)/reach)-a0)/detail.x;
  for(var i=0.;i<detail.x;i+=1.){
   let s=mid+reach*tan(a0+(i+grain)*turn);
   let ds=(reach*reach+(s-mid)*(s-mid))/reach*turn;
   let p=at+v*s;
   let q=p-heart;
   let r=max(length(q),.5);
   let open_=1.-smoothstep(.62,1.,abs(p.z)/halfway);
   // Veils with black between them.
   var veil=vesselNoise(p*vec3f(.15,.15,.09)+vec3f(0.,t*.10,-t*.16))*.68+vesselNoise(p*.38-vec3f(t*.18,0.,t*.09))*.32;
   veil=smoothstep(.40,.80,veil);
   var gain=vec3f(0.);
   if(lit){
    gain=DEEP*veil*(.0016+.011*49./(r*r+49.));
    let u=q/r;
    let ray=vesselNoise(u*4.6+vec3f(0.,t*.13,0.))*vesselNoise(u*10.-vec3f(t*.09));
    let gap=max(r-pupil,0.);
    gain+=mix(DEEP,HOT,exp(-gap*.45))*exp(-gap/(.55+8.*ray))*(.03+2.3*ray*ray)*(.13+.7*shock);
    gain*=open_*(1.-hides*select(1.,.985,s<mid));
   }else{ gain=DEEP*veil*.0055; }
   light+=gain*ds*exp(-(s-near)*.025)*life;
  }
  // Never thinner than a pixel, or the threads would sparkle.
  let w=max(.26,length(at-eye)*.0008);
  let count=select(2.,detail.y,lit);
  for(var i=0.;i<count;i+=1.){
   let k=i*6.2831853/count;
   var s=(near+far)*.5;
   for(var j=0;j<4;j+=1){
    s=clamp(dot(vesselThread(k,at.z+v.z*s,t,shock,form,drift)-at.xy,v.xy)/a,near,far);
   }
   let z=at.z+v.z*s;
   let m=abs(z)/halfway;
   let e=length(at.xy+v.xy*s-vesselThread(k,z,t,shock,form,drift));
   let pulse=pow(.5+.5*sin(abs(z)*.19-t*(2.3+6.*shock)+k*3.),7.);
   var line=exp(-e*e/(w*w))+.07*w/(e*1.3+w);
   line*=.26/w*(.035+.40*pulse+1.2*shock)*(1.-smoothstep(.82,1.,m));
   line*=select(1.,.35+.65*smoothstep(0.,.3,m),lit)*(1.-hides*step(mid,s));
   light+=mix(DEEP,HOT,.3+.5*pulse)*line*exp(-(s-near)*.03)*life*life;
  }
 }
 return light+mix(DEEP,HOT,.3)*wet*life*select(.05,.012,lit);
}`,
  [noise, thread],
);

/** Light that comes out of the glass, less what its dirt holds back. */
export function vesselGlow({ wearMap }) {
  const dirt = ownTexture(
    (own) => own.userData.armory.uniforms.wearMap.value,
    wearMap.value,
  ).b;
  const param = (name, type = "vec3") =>
    materialReference("userData.armory.uniforms." + name + ".value", type);
  return inside(
    varying(positionGeometry),
    varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz),
    varying(normalGeometry),
    param("vesselForm", "vec4"),
    param("vesselAlong", "float"),
    param("vesselLife"),
    param("vesselDrift"),
    param("vesselUp"),
    param("vesselDetail", "vec2"),
    param("armoryTime", "float"),
    screenCoordinate.xy,
  ).mul(dirt.mul(0.9).oneMinus());
}
