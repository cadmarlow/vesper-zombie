import {
  cameraPosition,
  materialReference,
  mix,
  modelViewMatrix,
  modelWorldMatrixInverse,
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

// WGSL counterpart of src/armory/dose.js, where it is explained: the serum, the
// bubble and the blood seen through the glass of a syringe.

const noise = wgsl(`
fn doseHash(q:vec3f)->f32{
 var p=fract(q*vec3f(.1031,.103,.0973));
 p+=dot(p,p.yxz+33.33);
 return fract((p.x+p.y)*p.z);
}
fn doseNoise(x:vec3f)->f32{
 let i=floor(x);
 var f=fract(x);
 f=f*f*(3.-2.*f);
 return mix(
  mix(mix(doseHash(i),doseHash(i+vec3f(1.,0.,0.)),f.x),mix(doseHash(i+vec3f(0.,1.,0.)),doseHash(i+vec3f(1.,1.,0.)),f.x),f.y),
  mix(mix(doseHash(i+vec3f(0.,0.,1.)),doseHash(i+vec3f(1.,0.,1.)),f.x),mix(doseHash(i+vec3f(0.,1.,1.)),doseHash(i+vec3f(1.,1.,1.)),f.x),f.y),f.z);
}`);
const cavity = wgsl(`
fn doseLeave(p:vec3f,w:vec3f,span:vec4f)->f32{
 let k=max(dot(w.xz,w.xz),1e-4);
 let m=dot(p.xz,w.xz);
 let c=dot(p.xz,p.xz)-span.z*span.z;
 return max((sqrt(max(m*m-k*c,0.))-m)/k,0.);
}
fn doseDepth(p:vec3f,w:vec3f,span:vec4f)->f32{
 var far=doseLeave(p,w,span);
 if(w.y>1e-3){ far=min(far,max(span.y-p.y,0.)/w.y); }
 if(w.y< -1e-3){ far=min(far,max(p.y-span.x,0.)/-w.y); }
 return far;
}`);
const cloud = wgsl(
  `
fn doseCloud(p:vec3f,span:vec4f,blood:vec4f,t:f32)->f32{
 let h=p.y-span.x;
 let rise=max(blood.x,.01);
 let q=p+3.4*(vec3f(doseNoise(p*.24+vec3f(0.,-t*.9,3.)),doseNoise(p*.21+vec3f(5.,-t*.7,0.)),doseNoise(p*.24+vec3f(9.,-t*.9,1.)))-.5);
 let threads=doseNoise(q*vec3f(.52,.26,.52)-vec3f(0.,t*.8,0.))*.62+doseNoise(q*vec3f(1.2,.6,1.2)-vec3f(0.,t*1.3,4.))*.38;
 let wide=1.4+6.6*smoothstep(0.,.75,h/rise)*smoothstep(1.,9.,rise);
 let body=(1.-smoothstep(wide*.55,wide+1.2,length(q.xz)))*(1.-smoothstep(rise*.55,rise,h+2.*(threads-.5)));
 return blood.y*body*smoothstep(.30,.66,threads+.22*exp(-h*.35));
}`,
  [noise],
);

const seen = wgslFn(
  `
fn seen(place:vec3f,from_:vec3f,normal:vec3f,fit:vec4f,span:vec4f,blood:vec4f,bubble:vec4f,up:vec3f,
 key:vec3f,keyWay:vec3f,rim:vec3f,rimWay:vec3f,sky:vec3f,ground:vec3f,steps:f32,t:f32,pixel:vec2f)->vec4f{
 let at=place*fit.w+fit.xyz;
 let eye=from_*fit.w+fit.xyz;
 let n=normalize(normal);
 let look=normalize(at-eye);
 let grain=doseHash(vec3f(pixel,fract(t)*977.));
 let facing=clamp(-dot(look,n),.02,1.);
 let slant=sqrt(1.-facing*facing);
 let into=refract(look,n,.667);
 let p=at+into*span.w/max(-dot(into,n),.42);
 let ambient=mix(ground,sky,.5+.5*dot(n,up))*.318;
 // The wall keeps some of the light: its edges are green and bright.
 let wall=smoothstep(.80,.985,slant);
 let edge=vec3f(.17,.21,.17)*(ambient*.8+key*(.05+.16*max(dot(n,keyWay),0.))+rim*(.05+.16*max(dot(n,rimWay),0.)));
 let dry=smoothstep(-.12,.12,p.y-span.y);
 if(dry>.99){
  // Air, and the rod: they are seen for what they are.
  let w=normalize(look+n*.1);
  let back=p+w*doseLeave(p,w,span);
  let out=normalize(vec3f(back.x,1e-4,back.z));
  let shine=max(dot(reflect(w,-out),keyWay),0.);
  // What the piston left on the glass runs down in drops.
  let film=smoothstep(.52,.8,doseNoise(p*vec3f(.8,.17,.8)+vec3f(0.,t*.1,0.)))*step(p.y,-33.)*.16;
  var light=key*(.02*pow(shine,9.)+.12*pow(shine,60.));
  light=mix(light,edge,wall)+vec3f(.40,.25,.05)*film*(ambient+key*.12);
  return vec4f(light,clamp(.09+film+.62*wall,0.,1.));
 }
 let w=refract(look,n,.75);
 var light=vec3f(0.);
 var left=vec3f(1.);
 let hue=vec3f(.56,.32,.06);
 let red=vec3f(.10,1.25,1.5);
 let soak=vec3f(.005,.029,.125)+red*.045*blood.z;
 let far=doseDepth(p,w,span);
 // The bubble: a dark ring, a spark, and the room upside down.
 let to=bubble.xyz-p;
 let along=dot(to,w);
 let off=length(to-w*along)/max(bubble.w,1e-3);
 let caught=step(.05,bubble.w)*step(0.,along)*step(along,far)*(1.-smoothstep(.92,1.04,off));
 let stride=far/steps;
 for(var i=0.;i<steps;i+=1.){
  let here=p+w*(i+grain)*stride;
  let stained=doseCloud(here,span,blood,t);
  let lost=soak+red*stained;
  // How deep the light had to come to reach it.
  let glow=ambient*1.1*exp(-lost*2.)+key*.36*exp(-lost*doseLeave(here,keyWay,span)*.55)+rim*.32*exp(-lost*doseLeave(here,rimWay,span)*.55);
  let part=1.-exp(-(.008+.012*blood.z+stained*1.1)*stride);
  light+=left*part*mix(hue,vec3f(.165,.0075,.0045),clamp(stained*12./(1.+stained*11.),0.,1.))*glow;
  left*=(1.-part)*exp(-lost*stride);
 }
 let end=p+w*far;
 let onPiston=smoothstep(.35,.05,span.y-end.y);
 let onFloor=smoothstep(.35,.05,end.y-span.x);
 // Beyond: a full barrel is a lens, the room is a bright stripe in it.
 let out=normalize(vec3f(end.x,1e-4,end.z));
 let leaves=refract(w,-out,1.33);
 let k=max(dot(leaves,keyWay),0.);
 let r=max(dot(leaves,rimWay),0.);
 var room=key*(.07*k*k*k+1.1*pow(k,16.))+rim*(.07*r*r*r+.7*pow(r,16.))+mix(ground,sky,.5+.5*dot(leaves,up))*.12*dot(leaves,leaves);
 // What came in on one side gathers on the other, along the glass.
 let c=max(-dot(out,keyWay),0.);
 let d=max(-dot(out,rimWay),0.);
 room+=key*(.05*c*c+.30*pow(c,9.))+rim*(.04*d*d+.22*pow(d,9.));
 room=mix(room,vec3f(.020,.017,.015)*(ambient+key*.3),onPiston);
 room=mix(room,vec3f(.20,.19,.17)*(ambient+key*.16),onFloor);
 light+=left*room;
 let ring=caught*smoothstep(.55,.9,off);
 light=mix(light,light*.25+(key*.5+ambient)*smoothstep(.5,.1,length((to-w*along)/max(bubble.w,1e-3)-up*.45)),caught*.8);
 light*=1.-.7*ring;
 // Where it meets the piston it climbs the glass and thins out.
 let brim=span.y-p.y;
 light+=hue*(ambient+key*.3)*.5*exp(-brim*brim*3.);
 light=mix(light,edge,wall*.8);
 // The rest is what stands behind it.
 let clear=.62*left.g*(1.-wall)*(1.-onPiston)*(1.-onFloor)*(1.-caught);
 return vec4f(max(light,vec3f(0.)),mix(1.-clear,.3,dry));
}`,
  [noise, cavity, cloud],
);

/** Dresses the translated material of the glass: the scale, dirt and scratches
 * lie over what is seen through it. */
export function seeDose(node, finish, { wearMap }) {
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
    param("doseFit", "vec4"),
    param("doseSpan", "vec4"),
    param("doseBlood", "vec4"),
    param("doseBubble", "vec4"),
    param("doseUp"),
    param("bottleKey"),
    param("bottleKeyWay"),
    param("bottleRim"),
    param("bottleRimWay"),
    param("bottleSky"),
    param("bottleGround"),
    param("doseSteps", "float"),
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
