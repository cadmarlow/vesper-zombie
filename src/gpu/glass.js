import {
  cameraPosition,
  materialReference,
  mix,
  modelViewMatrix,
  modelWorldMatrixInverse,
  normalGeometry,
  normalView,
  positionGeometry,
  screenCoordinate,
  smoothstep,
  varying,
  vec4,
  wgsl,
  wgslFn,
} from "three/tsl";
import { ownTexture } from "./own.js";

// WGSL counterpart of src/armory/glass.js, where it is explained: what is seen
// through the glass of a tonic.

const noise = wgsl(`
fn bottleHash(q:vec3f)->f32{
 var p=fract(q*vec3f(.1031,.103,.0973));
 p+=dot(p,p.yxz+33.33);
 return fract((p.x+p.y)*p.z);
}
fn bottleNoise(x:vec3f)->f32{
 let i=floor(x);
 var f=fract(x);
 f=f*f*(3.-2.*f);
 return mix(
  mix(mix(bottleHash(i),bottleHash(i+vec3f(1.,0.,0.)),f.x),mix(bottleHash(i+vec3f(0.,1.,0.)),bottleHash(i+vec3f(1.,1.,0.)),f.x),f.y),
  mix(mix(bottleHash(i+vec3f(0.,0.,1.)),bottleHash(i+vec3f(1.,0.,1.)),f.x),mix(bottleHash(i+vec3f(0.,1.,1.)),bottleHash(i+vec3f(1.,1.,1.)),f.x),f.y),f.z);
}`);
const cavity = wgsl(`
fn bottleLeave(p:vec3f,w:vec3f,a:f32,b:f32)->f32{
 let wide=a+b*p.y;
 let k=dot(w.xz,w.xz)-b*b*w.y*w.y;
 let m=dot(p.xz,w.xz)-b*w.y*wide;
 let c=dot(p.xz,p.xz)-wide*wide;
 let q=m*m-k*c;
 if(q<0.){ return 1e3; }
 let s=sqrt(q);
 if(k>1e-5){ return max((s-m)/k,0.); }
 return select(1e3,max(-c/(m+s),0.),m+s>1e-4);
}
fn bottleDepth(p:vec3f,w:vec3f)->f32{
 let body=bottleLeave(p,w,28.6,0.);
 let neck=min(bottleLeave(p,w,9.4,0.),select(1e3,max((146.-p.y)/w.y,0.),w.y>1e-4));
 let foot=select(1e3,max((8.-p.y)/w.y,0.),w.y< -1e-4);
 if(p.y>126.){ return select(min(body,foot),neck,p.y+w.y*neck>126.); }
 let s=min(body,bottleLeave(p,w,95.,-.674));
 return select(min(s,foot),neck,p.y+w.y*s>126.);
}`);
const coating = wgsl(
  `
fn bottleFilm(p:vec3f,up:vec3f,film:vec4f,cling:f32,seed:f32)->f32{
 let legs=bottleNoise((p-up*dot(p,up)*.93)*.46+seed);
 let fine=bottleNoise((p-up*dot(p,up)*.8)*1.3+seed);
 let old=film.w-dot(p,film.xyz)+20.*(legs-.55)+5.*(fine-.5);
 let runs=smoothstep(.45,.75,legs*.75+fine*.25);
 return cling*smoothstep(0.,6.,old)*(.07+.38*smoothstep(4.,80.,old))*(.35+2.4*runs);
}`,
  [noise],
);
const past = wgsl(`
fn bottlePast(p:vec3f,w:vec3f,flesh:vec4f,long:f32)->f32{
 var d=flesh.xyz-p;
 let k=dot(d.xz,w.xz)/max(dot(w.xz,w.xz),1e-3);
 d.y+=clamp(w.y*k-d.y,-long,long);
 return smoothstep(.75,1.15,length(d-w*dot(d,w))/flesh.w);
}`);
const contents = wgsl(
  `
fn bottleSwirl(p:vec3f,turn:f32)->vec3f{
 let a=turn*(1.25-length(p.xz)*.03);
 let c=cos(a);
 let s=sin(a);
 return vec3f(p.x*c-p.z*s,p.y,p.x*s+p.z*c);
}
fn bottleBrew(p:vec3f,up:vec3f,hue:vec3f,brew:vec4f,stir:vec4f,t:f32)->vec4f{
 let q=bottleSwirl(p,stir.y);
 let cloud=bottleNoise(q*vec3f(.13,.085,.13)+vec3f(0.,-t*.07,t*.05));
 let fine=bottleNoise(q*.34+vec3f(t*.06,0.,-t*.09));
 let low=exp(-max(dot(p,up)-stir.z,0.)*mix(.16,.05,stir.x));
 var dense=brew.x*mix(1.,.25+1.5*smoothstep(.2,.85,cloud*.65+fine*.35),brew.y);
 var ink=hue*(.75+.5*fine);
 if(brew.z<.5){
  ink=mix(ink,vec3f(.060,.012,.006),clamp(low*1.1*fine+.6*smoothstep(.55,.8,cloud),0.,1.));
 }else if(brew.z<1.5){
  dense+=low*.012;
  ink=mix(ink,vec3f(.50,.38,.22),low*.6);
 }else if(brew.z<2.5){
  dense+=low*.10;
  ink=mix(ink,vec3f(.030,.017,.010),low*.8);
 }else{
  dense+=low*.06+.06*smoothstep(.6,.85,cloud);
  ink=mix(ink,vec3f(.40,.42,.35),smoothstep(.45,.85,fine)*.6);
 }
 return vec4f(ink,dense);
}
fn bottleSpeck(p:vec3f)->f32{
 let cell=floor(p*.27);
 let h=vec3f(bottleHash(cell),bottleHash(cell+17.),bottleHash(cell+31.));
 return smoothstep(.17,.09,length(fract(p*.27)-.2-.6*h.yzx)*(.7+.8*h.y))*step(.72,h.x);
}
fn bottleNerve(p:vec3f,w:vec3f,far:f32,i:f32,stir:vec4f,t:f32)->vec2f{
 let a=i*2.4+stir.y*(.5+.07*i);
 let flat=max(dot(w.xz,w.xz),1e-3);
 var c=(3.5+3.4*i)*vec2f(cos(a),sin(a));
 var k=dot(c-p.xz,w.xz)/flat;
 let y=p.y+w.y*clamp(k,0.,far);
 c+=(2.4+4.*stir.x)*vec2f(sin(y*.10+i*1.7+t*.9),cos(y*.076+i*2.3-t*.7))+.7*vec2f(sin(y*.41+i),cos(y*.37+i*3.));
 k=dot(c-p.xz,w.xz)/flat;
 let d=length(p.xz+w.xz*k-c);
 let knot=pow(.5+.5*sin(y*.17+i*4.),9.);
 let r=(.38+.42*fract(i*.62))*(1.+1.5*knot)*smoothstep(94.-9.*i,66.-9.*i,y);
 return vec2f(smoothstep(r+.16,r-.10,d)*step(.03,r)*step(0.,k)*step(k,far),k);
}`,
  [noise],
);

const seen = wgslFn(
  `
fn seen(place:vec3f,from_:vec3f,normal:vec3f,even:vec3f,fit:vec4f,level:vec4f,film:vec4f,stir:vec4f,flesh:vec4f,long:f32,
 key:vec3f,keyWay:vec3f,rim:vec3f,rimWay:vec3f,sky:vec3f,ground:vec3f,
 hue:vec3f,soak:vec3f,fade:vec3f,brew:vec4f,steps:f32,t:f32,pixel:vec2f)->vec4f{
 let at=place*fit.w+fit.xyz;
 let eye=from_*fit.w+fit.xyz;
 let n=normalize(normal);
 let smooth_=normalize(even);
 let look=normalize(at-eye);
 let up=level.xyz;
 let grain=bottleHash(vec3f(pixel,fract(t)*977.));
 let facing=clamp(-dot(look,n),.02,1.);
 // The wall: brown, thick, with bubbles caught in it.
 let into=refract(look,n,.667);
 let wall=3.4/max(-dot(into,smooth_),.42);
 let p=at+into*wall;
 let tint=exp(-vec3f(.030,.058,.135)*wall);
 let mid=at+into*wall*.5;
 let turn=atan2(mid.x,mid.z);
 let grid=vec2f(turn*30./9.,mid.y/15.);
 let cell=floor(grid);
 let h=vec3f(bottleHash(vec3f(cell,3.)),bottleHash(vec3f(cell,11.)),bottleHash(vec3f(cell,23.)));
 let size=mix(.35,1.5,h.x*h.x*h.x);
 let off=(fract(grid)-.3-.4*h.yz)*vec2f(9.,15.)/(size*vec2f(1.,1.9));
 let seed=length(off);
 let caught=step(.45,h.z)*step(mid.y,124.);
 let ring=caught*smoothstep(1.1,.85,seed)*smoothstep(.35,.8,seed);
 let spark=caught*smoothstep(.55,.1,length(off+vec2f(.2,.35)));

 let ambient=mix(ground,sky,.5+.5*dot(smooth_,up))*.318;
 let swell=stir.x*(1.1*sin(p.x*.23+p.z*.11+t*17.)+.8*sin(p.z*.29-p.x*.07-t*21.));
 let over=dot(p,up)-level.w-swell-1.2;
 let bright=hue*(ambient*1.3+key*.35+rim*.3);
 // How a millimetre of it hides and stains what is behind.
 let hides=vec3f(brew.x*1.3)+soak*11.;
 var light=vec3f(0.);
 var left=vec3f(1.);
 var cover=1.;
 var q=p;
 var w=refract(look,n,.75);
 var wet=over<0.;
 if(!wet){
  // Liquid that ran down the wall and has not left it yet.
  let coat=bottleFilm(p,up,film,brew.w,0.);
  light+=bright*(1.-exp(-brew.x*1.3*coat));
  left*=exp(-hides*coat);
  // Behind it, air: a thin wall hardly bends the look, a slanted one keeps
  // the light to itself.
  w=normalize(look+(n-smooth_)*.6);
  let far=bottleDepth(p,w);
  let drop=dot(w,up);
  let down=select(1e3,-(over+1.2)/drop,drop< -1e-3);
  let slant=smoothstep(.84,.95,sqrt(1.-facing*facing));
  if(slant<.5&&down<far){
   q=p+w*down;
   let crest=normalize(up+stir.x*.4*vec3f(sin(q.x*.41+t*15.),0.,sin(q.z*.37-t*18.)));
   let c=clamp(-dot(w,crest),0.,1.);
   let f=.02+.98*pow(1.-c,5.);
   let d=reflect(w,crest);
   let k=max(dot(d,keyWay),0.);
   light+=left*f*(key*(.3*k*k*k+1.6*pow(k,24.))+mix(ground,sky,.5+.5*dot(d,up))*.35);
   // It climbs the wall all around.
   let climb=smoothstep(3.4,.4,bottleDepth(q,normalize(vec3f(q.x,0.,q.z)+1e-4)));
   light+=left*bright*climb*.8;
   left*=(1.-f)*(1.-.6*climb);
   w=refract(w,crest,.75);
   wet=true;
  }else{
   let back=p+w*far;
   let out=normalize(vec3f(back.x,1e-4,back.z));
   // The far wall is not in front of what lies in the bottle.
   let past=bottlePast(p,w,flesh,long);
   let stain=bottleFilm(back,up,film,brew.w,9.)*past;
   light+=left*bright*tint*(1.-exp(-brew.x*1.3*stain));
   left*=exp(-hides*stain);
   let shine=max(dot(reflect(w,-out),keyWay),0.);
   light+=left*tint*key*(.03*pow(shine,9.)+.14*pow(shine,60.))*past;
   cover=1.-dot(left*tint*tint,vec3f(.3,.5,.2))*.94;
   light=mix(light,vec3f(.34,.15,.045)*(key*(.05+.22*max(dot(smooth_,keyWay),0.))+ambient*.4),slant);
   cover=mix(cover,1.,slant);
  }
 }
 if(wet){
  let deep=bottleDepth(q,w);
  let climb=dot(w,up);
  let cut=select(1e3,max((level.w-dot(q,up))/climb,0.),climb>1e-3);
  let mirror=reflect(w,up);
  let near=min(cut,deep);
  let fold=q+w*near;
  var total=deep;
  if(cut<deep){ total=cut+bottleDepth(fold,mirror); }
  // What floats in it.
  if(brew.z>.5&&brew.z<1.5){
   for(var i=0.;i<6.;i+=1.){
    let strand=bottleNerve(q,w,near,i,stir,t);
    light+=left*strand.x*exp(-soak*strand.y)*vec3f(.40,.30,.19)*(ambient*1.2+key*.13+rim*.13);
    left*=1.-strand.x*.9;
   }
  }else{
   for(var i=0.;i<3.;i+=1.){
    let k=1.+i*4.2;
    if(k<near){
     let here=bottleSwirl(q+w*k,stir.y);
     let speck=bottleSpeck(here+vec3f(0.,-t*1.5,0.))*exp(-k*brew.x*1.4);
     light+=left*speck*mix(vec3f(.018,.010,.006),vec3f(.42,.44,.36),step(2.5,brew.z))*(ambient+key*.1);
     left*=1.-speck;
    }
   }
  }
  let reach=min(total,5.5/brew.x);
  for(var i=0.;i<steps;i+=1.){
   let x=(i+grain)/steps;
   let k=reach*x*x;
   let dk=reach*2.*x/steps;
   let here=select(fold+mirror*(k-cut),q+w*k,k<cut);
   let m=bottleBrew(here,up,hue,brew,stir,t);
   let part=1.-exp(-m.w*dk);
   var glow=ambient*exp(-fade*k*.7)*1.2;
   var d=bottleDepth(here,keyWay);
   var rise=dot(keyWay,up);
   if(rise>1e-3){ d=min(d,max(level.w-dot(here,up),0.)/rise); }
   glow+=key*.35*exp(-fade*d);
   d=bottleDepth(here,rimWay);
   rise=dot(rimWay,up);
   if(rise>1e-3){ d=min(d,max(level.w-dot(here,up),0.)/rise); }
   glow+=rim*.35*exp(-fade*d);
   light+=left*part*m.rgb*glow;
   left*=(1.-part)*exp(-soak*dk);
  }
  // The rest crosses to the far side: the bottle is a lens, the room is a
  // small bright patch in it.
  let end=select(fold+mirror*(total-cut),q+w*total,total<cut);
  let d=select(mirror,w,total<cut);
  let sole=step(end.y,8.5);
  let out=normalize(vec3f(end.x,-28.*sole,end.z));
  let glued=step(abs(atan2(end.x,end.z)),1.08)*step(13.6,end.y)*step(end.y,76.);
  let leaves=refract(d,-out,1.33);
  let k=max(dot(leaves,keyWay),0.);
  let room=key*(.3*k*k*k+1.4*pow(k,18.))+mix(ground,sky,.5+.5*dot(leaves,up))*.25*dot(leaves,leaves);
  light+=left*tint*mix(room,vec3f(.42,.34,.22)*(ambient+key*.05),glued);
  // The foot is solid glass: it gathers what little light there is.
  light+=left*sole*vec3f(.30,.125,.035)*(ambient*.7+key*.07)*(.55+.9*bottleNoise(end*vec3f(.16,1.,.16)));
  // Where its edge touches the glass the liquid thins out and lights up.
  if(over<0.){ light+=bright*exp(-over*over*2.2)*.9; }
 }
 light*=tint*(1.-.6*ring);
 light+=(key*.16+ambient*.3)*spark*tint;
 return vec4f(max(light,vec3f(0.)),clamp(max(cover,ring*.8),0.,1.));
}`,
  [noise, cavity, coating, past, contents],
);

/** Dresses the translated material of the glass: dirt and scratches lie over
 * what is seen through it. */
export function seeThrough(node, finish, { wearMap }) {
  const bake = ownTexture(
    (own) => own.userData.armory.uniforms.wearMap.value,
    wearMap.value,
  );
  const param = (name, type = "vec3") =>
    materialReference("userData.armory.uniforms." + name + ".value", type);
  const inside = seen(
    varying(positionGeometry),
    varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz),
    vec4(normalView, 0).mul(modelViewMatrix).xyz,
    varying(normalGeometry),
    param("bottleFit", "vec4"),
    param("bottleLevel", "vec4"),
    param("bottleFilm", "vec4"),
    param("bottleStir", "vec4"),
    param("bottleFlesh", "vec4"),
    param("bottleLong", "float"),
    param("bottleKey"),
    param("bottleKeyWay"),
    param("bottleRim"),
    param("bottleRimWay"),
    param("bottleSky"),
    param("bottleGround"),
    param("bottleHue"),
    param("bottleSoak"),
    param("bottleFade"),
    param("bottleBrew", "vec4"),
    param("bottleSteps", "float"),
    param("armoryTime", "float"),
    screenCoordinate.xy,
  ).toVar();
  const coat = smoothstep(0.06, 0.9, bake.b)
    .mul(0.72)
    .max(bake.a.oneMinus())
    .max(smoothstep(0.2, 0.9, bake.g).mul(0.4))
    .toVar();
  node.colorNode = finish.rgb.mul(coat);
  node.emissiveNode = inside.rgb.mul(coat.oneMinus());
  node.opacityNode = mix(inside.a, 1, coat);
}
