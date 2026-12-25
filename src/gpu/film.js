import { wgsl, wgslFn } from "three/tsl";
import { BARREL, OVAL } from "../lens.js";
import { patina } from "./noise.js";
import { depthType, optics } from "./air.js";

// Full-resolution stages of the body camera: the lit scene with its air and
// wet floors, the glare chain, the light meter, then lens, sensor and grade.

const mirror = (samples) =>
  wgsl(
    `
// March a reflected ray in camera space. Materials leave how wet they are in
// the alpha channel, so only puddles pay for this and misses keep PBR light.
fn puddle(depthTex:${depthType(samples)},src:texture_2d<f32>,s:sampler,eye:vec4f,
 focal:vec2f,v:vec3f,up:vec3f,at:vec2f,water:f32)->vec3f{
 let ripple=vec2f(stains(at*32.),stains(at.yx*19.))-.5;
 let dir=reflect(normalize(v),normalize(up+vec3f(ripple*.03,0.)));
 let fresnel=pow(1.-clamp(dot(up,dir),0.,1.),4.);
 let size=vec2f(textureDimensions(depthTex));
 let limit=vec2i(size)-1;
 var last=0.;
 for(var i=1;i<=24;i++){
  let stride=.021*f32(i*i)+.045*f32(i);
  let p=v+dir*stride;
  if(p.z>-.08){break;}
  let tap=.5+vec2f(.5,-.5)*p.xy/(-p.z*focal);
  let border=.5-max(abs(tap.x-.5),abs(tap.y-.5));
  if(border<=0.){break;}
  let gap=-p.z-metres(textureLoad(depthTex,clamp(vec2i(tap*size),vec2i(0),limit),0),eye);
  if(gap>0. && last<0. && gap<.22+.05*f32(i)){
   let stepBack=(.042*f32(i)+.024)*gap/(gap-last);
   let hit=p-dir*stepBack;
   let uv=.5+vec2f(.5,-.5)*hit.xy/(-hit.z*focal);
   let light=textureSampleLevel(src,s,uv,0.).rgb;
   return min(light,vec3f(6.))*smoothstep(0.,.08,border)*water*(.035+.62*fresnel);
  }
  last=gap;
 }
 return vec3f(0.);
}
`,
    [patina, optics],
  );

// Phones draw one sample per pixel: smooth each stair along its own direction.
// `cut` adds the coverage of the view model to what makes an edge.
const steady = wgsl(`
fn rung(c:vec4f,cut:f32)->f32{
 return sqrt(max(dot(c.rgb,vec3f(.2126,.7152,.0722)),0.))+c.a*cut;
}
fn steady(src:texture_2d<f32>,s:sampler,uv:vec2f,cut:f32)->vec4f{
 let d=1./vec2f(textureDimensions(src));
 let c=textureSampleLevel(src,s,uv,0.);
 let nw=rung(textureSampleLevel(src,s,uv+d*vec2f(-.5,-.5),0.),cut);
 let ne=rung(textureSampleLevel(src,s,uv+d*vec2f(.5,-.5),0.),cut);
 let sw=rung(textureSampleLevel(src,s,uv+d*vec2f(-.5,.5),0.),cut);
 let se=rung(textureSampleLevel(src,s,uv+d*vec2f(.5,.5),0.),cut);
 let here=rung(c,cut);
 let low=min(here,min(min(nw,ne),min(sw,se)));
 let high=max(here,max(max(nw,ne),max(sw,se)));
 if(high-low<max(.012,high*.09)){return c;}
 var dir=vec2f(sw+se-nw-ne,nw+sw-ne-se);
 let calm=max((nw+ne+sw+se)*.03,.002);
 dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+calm),vec2f(-6.),vec2f(6.))*d;
 let near=(textureSampleLevel(src,s,uv-dir/6.,0.)+textureSampleLevel(src,s,uv+dir/6.,0.))*.5;
 let wide=near*.5+(textureSampleLevel(src,s,uv-dir*.5,0.)+textureSampleLevel(src,s,uv+dir*.5,0.))*.25;
 let l=rung(wide,cut);
 return select(wide,near,l<low||l>high);
}
`);

export const develop = (samples) =>
  wgslFn(
    `
fn develop(uv:vec2f,sceneTex:texture_2d<f32>,hands:texture_2d<f32>,depthTex:${depthType(samples)},
 surveyTex:texture_2d<f32>,shade:texture_2d<f32>,air:texture_2d<f32>,s:sampler,
 eye:vec4f,axes:mat4x4f,focal:vec2f,show:vec4f)->vec4f{
 let size=vec2f(textureDimensions(sceneTex));
 let pixel=vec2i(uv*size);
 let surface=${samples > 1 ? "textureLoad(sceneTex,pixel,0)" : "steady(sceneTex,s,uv,0.)"};
 let hand=${samples > 1 ? "textureLoad(hands,pixel,0)" : "steady(hands,s,uv,1.)"};
 var c=surface.rgb;
 // A flash adds its own coverage to that of the hands.
 let cover=min(hand.a*show.x,1.);
 if(cover<.999){
  let z=metres(textureLoad(depthTex,pixel,0),eye);
  // Rejoin the half-resolution passes along the full-resolution silhouette.
  let half=vec2f(textureDimensions(surveyTex));
  let limit=vec2i(half)-1;
  let g=uv*half-.5;
  let base=vec2i(floor(g));
  let f=fract(g);
  var ao=0.;
  var fog=vec4f(0.);
  var sum=0.;
  for(var i=0;i<4;i++){
   let o=vec2i(i&1,i>>1);
   let q=clamp(base+o,vec2i(0),limit);
   let edge=abs(textureLoad(surveyTex,q,0).w-z)/(z*.05+.04);
   let k=(mix(1.-f.x,f.x,f32(o.x))*mix(1.-f.y,f.y,f32(o.y))+.004)/(1.+edge*edge*6.);
   ao+=textureLoad(shade,q,0).r*k;
   fog+=textureLoad(air,q,0)*k;
   sum+=k;
  }
  ao/=sum;
  fog/=sum;
  let peak=max(c.r,max(c.g,c.b));
  // Direct light fills a crevice more than the ambient term does. Bounced
  // light also takes the surface colour, so the darkening keeps its hue.
  let open=mix(ao,1.,smoothstep(.0,1.6,peak)*.55);
  let tint=clamp(c/max(peak,1e-4),vec3f(0.),vec3f(1.));
  c*=mix(vec3f(open),sqrt(vec3f(open))*tint+vec3f(open)*(1.-tint),.35);
  let water=1.-surface.a;
  if(water>.02 && z<24.){
   let up=vec3f(axes[0].y,axes[1].y,axes[2].y);
   let v=spotAt(uv,z,focal);
   let at=(axes*vec4f(v,1.)).xz;
   c+=puddle(depthTex,sceneTex,s,eye,focal,v,up,at,water);
  }
  c=c*fog.a+fog.rgb;
 }
 // The view model is resolved over black: already multiplied by coverage.
 return vec4f(c*(1.-cover)+hand.rgb*show.x,cover);
}`,
    [mirror(samples), steady],
  );

/**
 * Gain for a reading. The automatic closes for good in front of something
 * bright, and opens with regret in the dark: night has to stay night.
 */
const automatic = wgsl(`
fn gainFor(reading:f32,grade:vec4f)->f32{
 let ratio=grade.x/max(reading,1e-4);
 return clamp(pow(ratio,select(.92,grade.y,ratio>1.)),grade.z,grade.w);
}
`);

// Glare from exposed lamps and muzzle flashes. The entire chain stays linear,
// including the wide, low-energy scatter that lifts the blacks near a source.
export const bright = wgslFn(
  `
fn isolate(uv:vec2f,sceneTex:texture_2d<f32>,meterTex:texture_2d<f32>,s:sampler,lens:vec4f,grade:vec4f)->vec4f{
 let d=1./vec2f(textureDimensions(sceneTex));
 let gain=lens.x*gainFor(textureLoad(meterTex,vec2i(0),0).r,grade);
 var light=vec3f(0.);
 var sum=0.;
 for(var i=0;i<4;i++){
   let p=uv+d*vec2f(select(-1.,1.,i%2==1),select(-1.,1.,i>=2));
   let c=textureSampleLevel(sceneTex,s,p,0.).rgb*gain;
   let peak=max(c.r,max(c.g,c.b));
   // Weigh down single hot texels: they would twinkle at quarter size.
   let k=1./(1.+peak*.35);
   light+=min(c,vec3f(14.))*smoothstep(.62,1.7,peak)*k;
   sum+=k;
 }
 return vec4f(light/sum,1.);
}`,
  [automatic],
);
export const diffuse = wgslFn(`
fn scatter(uv:vec2f,src:texture_2d<f32>,s:sampler,axis:vec2f)->vec4f{
 let delta=axis/vec2f(textureDimensions(src));
 var c=textureSampleLevel(src,s,uv,0.).rgb*.174;
 for(var i=1;i<=6;i++){
   let d=delta*f32(i);
   let weight=.174*exp(-.094*f32(i*i));
   c+=weight*(textureSampleLevel(src,s,uv+d,0.).rgb+textureSampleLevel(src,s,uv-d,0.).rgb);
 }
 return vec4f(c,1.);
}`);

// One texel holds the sensor's reading. It closes fast on a flash or a wall
// at arm's length and opens slowly in the dark, like a real automatic gain.
export const meter = wgslFn(`
fn reading(uv:vec2f,picture:texture_2d<f32>,previous:texture_2d<f32>,s:sampler,rate:vec4f)->vec4f{
 var sum=0.;
 var mean=0.;
 var hot=0.;
 var weight=0.;
 for(var y=0;y<14;y++){
  for(var x=0;x<24;x++){
   let p=(vec2f(f32(x),f32(y))+.5)/vec2f(24.,14.);
   let d=(p-.5)*vec2f(1.7,1.9);
   let c=textureSampleLevel(picture,s,p,0.);
   let k=exp(-dot(d,d)*2.1)*(1.-.9*c.a);
   let l=clamp(dot(c.rgb,vec3f(.2126,.7152,.0722)),.0006,16.);
   sum+=log2(l)*k;
   mean+=l*k;
   hot+=min(l*l,30.)*k;
   weight+=k;
  }
 }
 // The log average reads the room; the plain mean reacts to a pale face that
 // fills a tenth of the frame, the square mean to what the lamp burns out.
 weight=max(weight,.001);
 let now=exp2(sum/weight)*.42+mean/weight*.4+sqrt(hot/weight)*.18;
 let last=textureLoad(previous,vec2i(0),0).r;
 if(rate.z>.5 || last<=0.){return vec4f(now,now,0.,1.);}
 return vec4f(mix(last,now,select(rate.y,rate.x,now>last)),now,0.,1.);
}`);

// What is left of the picture when the recorder loses the signal: rows of
// blocks slide, some freeze without colour. `beat` is the frame of the loss.
const parasite = wgsl(
  `
fn torn(uv:vec2f,size:vec2f,beat:f32,loss:f32)->vec2f{
 let row=floor(uv.y*size.y/16.);
 let band=floor(row/(2.+3.*mottling(vec2f(beat,.7))));
 let slip=step(1.-loss*.62,mottling(vec2f(band*.37,beat*3.1)));
 return vec2f(slip*(mottling(vec2f(beat*1.7,band))-.5)*.2*loss,slip);
}
fn frozen(c:vec3f,uv:vec2f,size:vec2f,beat:f32,loss:f32,slip:f32)->vec3f{
 let block=floor(uv*size/vec2f(24.,16.));
 let lost=step(1.-loss*(.05+.2*slip),mottling(block*.71+beat*vec2f(1.3,2.9)));
 let grey=dot(c,vec3f(.3,.55,.15));
 var d=mix(c,vec3f(grey)*vec3f(.72,1.02,.95)+.02*loss,lost*.85);
 d+=loss*.09*step(.982,mottling(vec2f(floor(uv.y*size.y*.5),beat)))*mottling(vec2f(uv.x*41.,beat));
 return d;
}
`,
  [patina],
);

const lensfield = wgsl(
  `
// Blood on the glass, a finger's breadth from the lens: far out of focus, a
// speck is a soft dark blot, torn at its edge and drawn out along its flight.
// Only a share of the cells hold one; the heavy ones start to run.
fn sprayLens(p:vec2f,scale:f32,share:f32,age:f32,seed:f32)->vec3f{
 let cell=p*scale+seed;
 let id=floor(cell);
 if(mottling(id)<1.-share){return vec3f(0.);}
 let r=.03+.1*pow(mottling(id+8.13),1.7);
 let center=.32+.36*vec2f(mottling(id+1.),mottling(id-3.));
 var xy=fract(cell)-center;
 let run=min(.16,age*r*.9);
 xy.y-=clamp(xy.y,0.,run);
 let way=p/max(length(p),1e-4);
 let long=1.+1.1*mottling(id+4.7);
 let n=vec2f(dot(xy,way)/long,dot(xy,vec2f(-way.y,way.x)))/r;
 let torn_=stains(xy*31.+id*3.7)*.65+stains(xy*74.-id*2.3)*.35-.5;
 let alpha=1.-smoothstep(.3,1.25,length(n)*(1.+1.5*torn_));
 return vec3f(n*alpha,alpha);
}
// The lump of a heap a point falls in: how near its middle, how far from the
// next one, and a number of its own.
fn grains(p:vec2f)->vec3f{
 let cell=floor(p);
 let at=p-cell;
 var near=9.;
 var next=9.;
 var own=0.;
 for(var y=-1;y<=1;y++){
  for(var x=-1;x<=1;x++){
   let k=vec2f(f32(x),f32(y));
   let id=cell+k;
   let d=length(k+.1+.8*vec2f(mottling(id+2.3),mottling(id+11.9))-at);
   if(d<near){next=near;near=d;own=mottling(id+5.1);}else{next=min(next,d);}
  }
 }
 return vec3f(near,next-near,own);
}
// Earth thrown on the glass, clod after clod: it holds at the edges first, then
// closes over the centre, and nothing lights it any more.
fn buried(c:vec3f,p:vec2f,earth:f32)->vec3f{
 let warp=vec2f(stains(p*8.),stains(p*8.+19.))-.5;
 // The clods are out of shape, the grains they are made of are not.
 let g=vec2f(.82*p.x+.57*p.y,.82*p.y-.57*p.x);
 let q=g+.09*warp;
 let clod=grains(q*3.6);
 let lump=grains(q*10.+.2*vec2f(stains(q*26.),stains(q*26.+7.)));
 let grit=stains(g*58.)*.42+stains(g.yx*131.+3.)*.34+stains(g*263.)*.24;
 let far=smoothstep(.05,1.,length(p));
 let due=earth*1.18;
 let a=smoothstep(0.,.16,due-(1.-far)*.5-clod.z*.5);
 let b=smoothstep(0.,.1,due-(1.-far)*.45-lump.z*.5-.02);
 let ragged=(lump.z-.5)*.22+(grit-.5)*.34;
 var cover=max(smoothstep(0.,.07,a*.98-clod.x+ragged),smoothstep(0.,.1,b*.9-lump.x+ragged*.5));
 cover=max(cover,smoothstep(.86,1.,earth));
 let heap=(.36+.64*smoothstep(-.05,.5,lump.y+.5*grit-.2))*(.55+.45*lump.z)*(.7+.3*clod.z);
 var soil=vec3f(.034,.022,.0135)*heap*(.25+1.3*grit);
 let stone=step(.95,lump.z)*(1.-smoothstep(.2,.32,lump.x));
 soil=mix(soil,vec3f(.075,.06,.046)*(.5+.7*grit),stone);
 return mix(c,soil*(1.-smoothstep(.5,.95,earth)),cover);
}
fn stroke(d:f32,w:f32,px:f32)->f32{
 return 1.-smoothstep(w*.5,w*.5+px,abs(d));
}
`,
  [patina, optics],
);

export const film = (samples) =>
  wgslFn(
    `
fn expose(uv:vec2f,picture:texture_2d<f32>,depthTex:${depthType(samples)},
 glow:texture_2d<f32>,veil:texture_2d<f32>,gain:texture_2d<f32>,s:sampler,
 lens:vec4f,eye:vec4f,axes:mat4x4f,before:mat4x4f,focal:vec2f,motion:vec4f,
 scope:vec4f,sight:vec4f,grade:vec4f,stain:vec4f)->vec4f{
 let size=vec2f(textureDimensions(picture));
 let texel=1./size;
 let p=uv-.5;
 let aspect=size.x/size.y;
 let oval=p*vec2f(${OVAL});
 let r2=dot(oval,oval);
 let impact=lens.w;
 var coord=.5+p*(${BARREL.sensor[0]}+r2*(${BARREL.sensor[1]}+${BARREL.sensor[2]}*r2));
 // The sensor reads line by line: a fast pan leans the verticals.
 coord+=motion.yz*p.y*(1.-scope.x);
 coord.x+=.005*r2*impact*sin(uv.y*8.+lens.y*19.);
 var fringe=p*r2*(.0052+impact*.023);
 let beat=floor(lens.y*24.);
 var tear=vec2f(0.);
 if(sight.y>.004){
  tear=torn(uv,size,beat,sight.y);
  coord.x+=tear.x;
  fringe.x+=tear.y*.011*sight.y;
 }
 let flat=p*vec2f(aspect,1.);
 let radius=.44;
 let d=length(flat);
 if(scope.x>.5){
  let k=pow(clamp(d/radius,0.,1.),3.);
  let dir=flat/max(d,1e-5);
  coord=uv-dir*k*.018/vec2f(aspect,1.);
  fringe=dir*k*.006/vec2f(aspect,1.);
 }
 let noise=dither(uv*size+floor(lens.y*60.)*vec2f(5.3,3.1));
 // Shutter: follow the point under this pixel back to the previous frame.
 var trail=vec2f(0.);
 let mask=textureSampleLevel(picture,s,coord,0.).a;
 if(motion.x>0. && mask<.5){
  let limit=vec2i(textureDimensions(depthTex))-1;
  let z=metres(textureLoad(depthTex,clamp(vec2i(coord*size),vec2i(0),limit),0),eye);
  let clip=before*(axes*vec4f(spotAt(coord,z,focal),1.));
  if(clip.w>.05){
   trail=(coord-(vec2f(.5,-.5)*clip.xy/clip.w+.5))*motion.x;
   trail*=min(1.,.045/max(length(trail),1e-5));
  }
 }
 let moving=length(trail*size);
 var c=vec3f(0.);
 var sum=vec3f(0.);
 let taps=select(3,9,moving>1.2 || r2>.16);
 for(var i=0;i<taps;i++){
  let k=(f32(i)+select(.5,noise,moving>1.2))/f32(taps);
  // Red lands outside, blue inside: the spectrum of a cheap wide lens.
  let hue=fract(k*3.+.5/f32(taps));
  let w=vec3f(smoothstep(.3,1.,hue),1.-abs(hue*2.-1.)*.75,1.-smoothstep(.0,.7,hue))+.06;
  let tap=textureSampleLevel(picture,s,coord+trail*(k-.5)+fringe*(hue*2.-1.),0.);
  let keep=w*mix(1.,.04,smoothstep(.1,.4,abs(tap.a-mask)));
  c+=min(tap.rgb,vec3f(40.))*keep;
  sum+=keep;
 }
 c/=sum;
 // Small-sensor sharpening, with the halo such cameras leave on hard edges.
 let e=texel*1.15;
 let around=(textureSampleLevel(picture,s,coord+vec2f(e.x,0.),0.).rgb+textureSampleLevel(picture,s,coord-vec2f(e.x,0.),0.).rgb+
  textureSampleLevel(picture,s,coord+vec2f(0.,e.y),0.).rgb+textureSampleLevel(picture,s,coord-vec2f(0.,e.y),0.).rgb)*.25;
 let detail=clamp(c-min(around,vec3f(40.)),-c*.4,c*.55+.02);
 c+=detail*.42*(1.-smoothstep(.5,3.,moving));
 // Glare, plus the greasy film on the glass that only shows against a light.
 let halo=textureSampleLevel(glow,s,coord,0.).rgb;
 let wash=textureSampleLevel(veil,s,coord,0.).rgb;
 let smear=stains(flat*vec2f(5.,3.1)+3.7)*.6+stains(flat*vec2f(17.,13.))*.4;
 let reading=textureLoad(gain,vec2i(0),0).r;
 let auto_=gainFor(reading,grade);
 let exposure=lens.x*auto_;
 // Such cameras hold back the burnt areas one by one ("wide dynamic range"):
 // the broad glare tells where they are.
 c*=exposure/(1.+.6*dot(wash,vec3f(.2126,.7152,.0722)));
 c+=halo*.2+wash*(.24+.5*smoothstep(.45,.8,smear));
 if(scope.x>.5){
  // Eye box: off-axis, the exit pupil throws a moving crescent shadow.
  let px=texel.y;
  let shift=length(flat-scope.zw);
  let open=radius*mix(.25,.86,scope.y);
  c*=1.-smoothstep(open,radius*1.05,shift)*.95;
  c*=1.-smoothstep(radius*.55,radius,d)*.25;
  // Duplex reticle: fine centre cross, heavy outer posts, stadia dots.
  let thin=max(stroke(flat.x,1.4*px,px)*step(abs(flat.y),radius*.34),stroke(flat.y,1.4*px,px)*step(abs(flat.x),radius*.34));
  let post=max(stroke(flat.x,5.*px,px)*step(radius*.34,abs(flat.y)),stroke(flat.y,5.*px,px)*step(radius*.34,abs(flat.x)));
  var dots=0.;
  for(var i=1;i<=4;i++){
   let t=f32(i)*radius*.075;
   dots=max(dots,1.-smoothstep(2.2*px,3.2*px,min(length(flat-vec2f(0.,t)),min(length(flat-vec2f(t,0.)),length(flat+vec2f(t,0.))))));
  }
  c=mix(c,vec3f(.004),max(max(thin,post),dots)*step(d,radius)*.94);
  let centre=1.-smoothstep(1.2*px,2.6*px,d);
  c+=vec3f(1.,.16,.07)*(centre*1.8+(1.-smoothstep(0.,9.*px,d))*.3)*sight.x;
  c=mix(vec3f(stroke(d-radius-3.*px,4.*px,2.*px)*.03),c,1.-smoothstep(radius-px,radius+px,d));
 }
 // The centre stays clear for the sights.
 if(stain.x>0. && r2>.06 && scope.x<.5){
  let blots=sprayLens(flat,3.7,.3+.3*stain.w,stain.y,stain.z);
  let specks=sprayLens(flat,23.,.15+.12*stain.w,stain.y*.4,stain.z+4.1);
  let k=clamp(blots.z*.94+specks.z*.8,0.,1.)*smoothstep(.06,.2,r2)*min(1.,stain.x*1.3);
  if(k>.002){
   let through=textureSampleLevel(picture,s,coord-blots.xy*.02,0.).rgb*exposure;
   let tint=mix(vec3f(.27,.013,.009),vec3f(.46,.4,.075),stain.w);
   c=mix(c,min(through,vec3f(3.))*tint+vec3f(.0025,.0001,.0001)*(1.+stain.w*vec3f(4.,80.,9.)),k);
  }
 }
 // Grade: weak colour in the dark, warm highlights, cold shadows.
 let luma=dot(c,vec3f(.2126,.7152,.0722));
 c=mix(vec3f(luma),c,mix(.52,.84,smoothstep(.01,.5,luma)));
 c*=mix(vec3f(.84,.955,1.03),vec3f(1.045,1.,.925),smoothstep(.03,.8,luma));
 c=max(c-vec3f(.0022),vec3f(0.));
 c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),vec3f(0.),vec3f(1.));
 // Behind the ring of a scope there is only the inside of a tube.
 let open=1.-scope.x*smoothstep(radius-texel.y,radius+4.*texel.y,d);
 // Sensor noise rises with the gain. Coarse blotches survive compression.
 let tick=floor(lens.y*30.);
 let cell=floor(uv*size);
 let fine=mottling(cell+vec2f(tick*7.13,tick*3.7))-.5;
 let coarse=stains(uv*size*.38+vec2f(tick*11.3,-tick*6.1))-.5;
 let tone=dot(c,vec3f(.2126,.7152,.0722));
 let strength=(.003+.043*sqrt(tone))*(1.-.72*smoothstep(.12,.9,tone))*mix(.7,1.35,smoothstep(1.,2.5,auto_))*motion.w*open;
 c+=(fine*.9+coarse*.75)*strength;
 c+=vec3f(mottling(cell.yx+tick)-.5,0.,mottling(cell+31.-tick)-.5)*strength*.45;
 // A cheap sensor never sends a true black.
 c+=vec3f(.0019,.0024,.003)*open;
 if(sight.y>.004){c=frozen(c,uv,size,beat,sight.y,tear.y);}
 let edge=smoothstep(.10,.86,r2);
 c*=1.-edge*(.8+.2*impact)*(1.-scope.x);
 // A blow reddens the light that is there. It never paints over the picture.
 c=mix(c,c*vec3f(1.04,.3,.25)+vec3f(.014,.0005,.0003),lens.z*smoothstep(.04,.62,r2)*.86);
 if(sight.z>.001){c=buried(c,flat,sight.z);}
 // The barrel of the lens hood closes the corners.
 let frame=abs(coord-.5);
 c*=1.-smoothstep(.478,.5005,max(frame.x,frame.y)+.09*r2*r2)*(1.-scope.x);
 return vec4f(max(c,vec3f(0.)),1.);
}`,
    [lensfield, automatic, parasite],
  );
