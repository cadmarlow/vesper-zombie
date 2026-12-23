import { wgsl, wgslFn } from "three/tsl";

// Half-resolution passes: scene survey (normals and metric depth), ambient
// occlusion, and the air itself. Everything is measured in metres, so the same
// tuning holds in a corridor and across a churchyard.

export const optics = wgsl(`
fn metres(d:f32,eye:vec4f)->f32{
 return eye.x*eye.y/(eye.y-d*(eye.y-eye.x));
}
fn spotAt(uv:vec2f,z:f32,focal:vec2f)->vec3f{
 return vec3f((uv-.5)*vec2f(2.,-2.)*focal*z,-z);
}
// Interleaved gradient noise: neighbouring pixels cover the whole step.
fn dither(p:vec2f)->f32{
 return fract(52.9829189*fract(dot(p,vec2f(.06711056,.00583715))));
}
`);

/** The multisampled depth texture only changes the parameter's type. */
export const depthType = (samples) =>
  samples > 1 ? "texture_depth_multisampled_2d" : "texture_depth_2d";

export const survey = (samples) =>
  wgslFn(
    `
fn survey(uv:vec2f,depthTex:${depthType(samples)},eye:vec4f,focal:vec2f)->vec4f{
 let size=vec2f(textureDimensions(depthTex));
 let limit=vec2i(size)-1;
 let p=vec2i(uv*size);
 var z:array<f32,5>;
 let around=array<vec2i,5>(vec2i(0),vec2i(2,0),vec2i(-2,0),vec2i(0,2),vec2i(0,-2));
 for(var i=0;i<5;i++){
  z[i]=metres(textureLoad(depthTex,clamp(p+around[i],vec2i(0),limit),0),eye);
 }
 let o=spotAt(uv,z[0],focal);
 let d=2./size;
 // Take the flatter side of each axis: a silhouette never bends the normal.
 let r=spotAt(uv+vec2f(d.x,0.),z[1],focal)-o;
 let l=o-spotAt(uv-vec2f(d.x,0.),z[2],focal);
 let b=spotAt(uv+vec2f(0.,d.y),z[3],focal)-o;
 let t=o-spotAt(uv-vec2f(0.,d.y),z[4],focal);
 let dx=select(r,l,abs(l.z)<abs(r.z));
 let dy=select(b,t,abs(t.z)<abs(b.z));
 var n=normalize(cross(dy,dx));
 if(n.z<0.){n=-n;}
 return vec4f(n,z[0]);
}`,
    [optics],
  );

// Ground-truth style horizon search over two slices. Occluders fade with
// distance so a railing does not darken the wall behind it.
export const occlusion = wgslFn(
  `
fn occlusion(uv:vec2f,surveyTex:texture_2d<f32>,focal:vec2f,frame:f32)->vec4f{
 let size=vec2f(textureDimensions(surveyTex));
 let limit=vec2i(size)-1;
 let here=textureLoad(surveyTex,vec2i(uv*size),0);
 let z=here.w;
 if(z>34.){return vec4f(1.,z,0.,1.);}
 let origin=spotAt(uv,z,focal);
 let v=normalize(-origin);
 let n=here.xyz;
 let reach=.62;
 let radius=min(vec2f(.17),vec2f(reach)/(focal*2.*z));
 let turn=dither(uv*size+frame*5.588);
 let shift=dither(uv.yx*size.yx+frame*3.17+7.);
 var light=0.;
 for(var s=0;s<2;s++){
  let phi=(f32(s)+turn)*1.5707963;
  let axis=vec2f(cos(phi),sin(phi));
  let dirV=vec3f(axis.x,-axis.y,0.);
  let ortho=dirV-dot(dirV,v)*v;
  let plane=normalize(cross(dirV,v));
  let projected=n-plane*dot(n,plane);
  let len=max(length(projected),1e-4);
  let cosN=clamp(dot(projected,v)/len,0.,1.);
  let gamma=sign(dot(ortho,projected))*acos(cosN);
  var horizon=vec2f(-1.);
  for(var side=0;side<2;side++){
   let way=select(-1.,1.,side==1);
   var h=-1.;
   for(var i=0;i<4;i++){
    var k=(f32(i)+shift)*.25;
    k=k*k+.012;
    let tap=uv+way*axis*radius*k;
    if(any(tap<vec2f(0.))||any(tap>vec2f(1.))){break;}
    let other=spotAt(tap,textureLoad(surveyTex,clamp(vec2i(tap*size),vec2i(0),limit),0).w,focal);
    let delta=other-origin;
    let far=length(delta);
    let fade=clamp(1.-far/reach,0.,1.);
    h=max(h,mix(-1.,dot(delta/max(far,1e-4),v),fade));
   }
   horizon[side]=h;
  }
  let h0=gamma+max(-acos(clamp(horizon.x,-1.,1.))-gamma,-1.5707963);
  let h1=gamma+min(acos(clamp(horizon.y,-1.,1.))-gamma,1.5707963);
  let arc=.25*((cosN+2.*h0*sin(gamma)-cos(2.*h0-gamma))+(cosN+2.*h1*sin(gamma)-cos(2.*h1-gamma)));
  light+=len*arc;
 }
 let ao=clamp(light*.5,0.,1.);
 return vec4f(mix(ao,1.,smoothstep(22.,34.,z)),z,0.,1.);
}`,
  [optics],
);

// Single scattering through drifting fog. The torch and the moon are tested
// against their own shadow maps at every step; bare lamps use the closed-form
// integral of a point source along the ray. The lamps of the other players are
// sampled where the ray crosses their cone, evenly as seen from each of them.
export const haze = wgslFn(
  `
fn haze(uv:vec2f,surveyTex:texture_2d<f32>,torchMap:texture_depth_2d,moonMap:texture_depth_2d,
 noiseTex:texture_3d<f32>,s:sampler,lamps:texture_2d<f32>,axes:mat4x4f,focal:vec2f,
 torchMatrix:mat4x4f,torchAt:vec4f,torchDir:vec4f,torchColor:vec4f,
 moonMatrix:mat4x4f,moonColor:vec4f,fogColor:vec4f,fogShape:vec4f,drift:vec4f,frame:f32)->vec4f{
 let size=vec2f(textureDimensions(surveyTex));
 let z=textureLoad(surveyTex,vec2i(uv*size),0).w;
 let ray=(axes*vec4f((uv-.5)*vec2f(2.,-2.)*focal,-1.,0.)).xyz;
 let stretch=length(ray);
 let dir=ray/stretch;
 let origin=axes[3].xyz;
 let end=min(z*stretch,drift.w);
 let jitter=dither(uv*size+frame*5.588);
 let torchSize=vec2f(textureDimensions(torchMap));
 let moonSize=vec2f(textureDimensions(moonMap));
 var clear=1.;
 var glow=vec3f(0.);
 var start=0.;
 const STEPS=16;
 for(var i=0;i<STEPS;i++){
  let k=(f32(i)+1.)/f32(STEPS);
  let to=end*k*sqrt(k);
  let span=to-start;
  let at=origin+dir*(start+span*jitter);
  start=to;
  var density=fogColor.w+fogShape.x*exp(-max(0.,at.y)/fogShape.y);
  let grain=textureSampleLevel(noiseTex,s,at*vec3f(.083,.16,.083)+drift.xyz,0.).r*.62
   +textureSampleLevel(noiseTex,s,at*vec3f(.27,.41,.27)-drift.zyx*1.7,0.).r*.38;
  density*=mix(1.,smoothstep(.22,.78,grain)*2.,fogShape.z);
  var light=fogColor.rgb;
  if(torchColor.a>0.){
   let away=at-torchAt.xyz;
   let far=length(away);
   let cone=smoothstep(torchDir.w,mix(torchDir.w,1.,.42),dot(away/max(far,1e-3),torchDir.xyz));
   if(cone>0. && far<torchAt.w){
    let clip=torchMatrix*vec4f(at,1.);
    let q=clip.xyz/clip.w;
    let lit=step(q.z-.0006,textureLoad(torchMap,vec2i(clamp(vec2f(q.x,1.-q.y),vec2f(0.),vec2f(.9995))*torchSize),0));
    let edge=1.-smoothstep(torchAt.w*.6,torchAt.w,far);
    light+=torchColor.rgb*cone*cone*lit*edge*smoothstep(.2,1.9,far)/(1.+far*far*.21);
   }
  }
  if(moonColor.a>0.){
   let q=(moonMatrix*vec4f(at,1.)).xyz;
   var lit=1.;
   if(all(q.xy>vec2f(0.)) && all(q.xy<vec2f(1.)) && q.z<1.){
    lit=step(q.z-.0016,textureLoad(moonMap,vec2i(vec2f(q.x,1.-q.y)*moonSize),0));
   }
   light+=moonColor.rgb*lit;
  }
  let through=exp(-density*span);
  glow+=clear*(1.-through)*light;
  clear*=through;
 }
 let count=i32(textureDimensions(lamps).x);
 for(var i=0;i<count;i++){
  let body=textureLoad(lamps,vec2i(i,0),0);
  let tint=textureLoad(lamps,vec2i(i,1),0);
  if(tint.a<=0.){continue;}
  let q=origin-body.xyz;
  let b=dot(dir,q);
  // No lamp is a point: a hand's width of softness keeps its heart from burning.
  let near=sqrt(max(dot(q,q)-b*b,0.)+.012);
  if(near>body.w){continue;}
  let inverse=1./near;
  let sum=inverse*(atan((end+b)*inverse)-atan(b*inverse));
  let window=1.-near/body.w;
  // Seen from within, a halo would be a flat veil over the whole picture.
  let away=dot(q,q);
  glow+=tint.rgb*sum*window*window*away/(away+2.2);
 }
 for(var i=0;i<3;i++){
  let tint=textureLoad(lamps,vec2i(i,4),0);
  if(tint.a<=0.){continue;}
  let place=textureLoad(lamps,vec2i(i,2),0);
  let aim=textureLoad(lamps,vec2i(i,3),0);
  let q=origin-place.xyz;
  let b=dot(dir,q);
  let h=sqrt(max(dot(q,q)-b*b,1e-4));
  // Turned this way, the lamp drowns in its own glare.
  let facing=smoothstep(aim.w,1.,dot(q,aim.xyz)/max(length(q),.01));
  if(facing>0. && h<1.8){
   let inverse=1./sqrt(h*h+.0016);
   let window=1.-h/1.8;
   glow+=tint.rgb*tint.a*facing*facing*window*window*inverse*(atan((end+b)*inverse)-atan(b*inverse));
  }
  let n=(q-b*dir)/h;
  let lean=vec2f(dot(n,aim.xyz),dot(dir,aim.xyz));
  let wide=length(lean);
  if(wide<=aim.w || h>=place.w){continue;}
  // Angles around the lamp, from the point of the ray nearest to it.
  let middle=atan2(lean.y,lean.x);
  let half=acos(aim.w/wide);
  let edge=acos(h/place.w);
  let a0=max(max(middle-half,-edge),atan(b/h));
  let a1=min(min(middle+half,edge),atan((end+b)/h));
  if(a1<=a0){continue;}
  let heart=sqrt(h*h+4.76);
  let b0=atan(h*tan(a0)/heart);
  let b1=atan(h*tan(a1)/heart);
  var sum=0.;
  for(var k=0;k<5;k++){
   let along=heart*tan(mix(b0,b1,(f32(k)+jitter)*.2));
   let way=h*n+along*dir;
   let far=length(way);
   let on=dot(way,aim.xyz)/far;
   let cone=smoothstep(aim.w,1.,on);
   let at=place.xyz+way;
   var density=fogColor.w+fogShape.x*exp(-max(0.,at.y)/fogShape.y);
   let grain=textureSampleLevel(noiseTex,s,at*vec3f(.11,.19,.11)+drift.xyz,0.).r;
   density*=mix(1.,smoothstep(.22,.78,grain)*2.,fogShape.z);
   // Droplets throw the light forward: a lamp that turns this way dazzles.
   let toward=-dot(way,dir)/far;
   let forward=pow(1.1225/(1.1225-.7*toward),1.5);
   sum+=cone*cone*density*forward*(1.-smoothstep(place.w*.7,place.w,far))
    *pow(max(clear,.001),clamp((along-b)/max(end,.01),0.,1.));
  }
  glow+=tint.rgb*sum*.2*(b1-b0)*4.76/heart;
 }
 return vec4f(glow,clear);
}`,
  [optics],
);

/** Separable blur that stops at depth edges. */
export const settle = wgslFn(
  `
fn settle(uv:vec2f,src:texture_2d<f32>,surveyTex:texture_2d<f32>,axis:vec2f)->vec4f{
 let size=vec2f(textureDimensions(src));
 let limit=vec2i(size)-1;
 let p=vec2i(uv*size);
 let z=textureLoad(surveyTex,p,0).w;
 var sum=textureLoad(src,p,0);
 var weight=1.;
 for(var i=1;i<=3;i++){
  let g=exp(-.17*f32(i*i));
  for(var side=-1;side<=1;side+=2){
   let q=clamp(p+vec2i(axis)*i*side,vec2i(0),limit);
   let k=g*exp(-abs(textureLoad(surveyTex,q,0).w-z)*9./(z*.34+.5));
   sum+=textureLoad(src,q,0)*k;
   weight+=k;
  }
 }
 return sum/weight;
}`,
);
