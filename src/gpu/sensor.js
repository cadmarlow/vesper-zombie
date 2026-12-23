import * as T from "three/webgpu";
import {
  texture,
  sampler,
  wgsl,
  wgslFn,
  uniform,
  screenUV,
  vec2,
} from "three/tsl";
import { patina } from "./surfaces.js";

// Glare from exposed lamps and muzzle flashes. The entire chain stays linear,
// including the wide, low-energy scatter that lifts the blacks near a source.
const bright = wgslFn(`
fn isolate(uv:vec2f,sceneTex:texture_2d<f32>,s:sampler)->vec4f{
 let d=1./vec2f(textureDimensions(sceneTex));
 var light=vec3f(0.);
 for(var i=0;i<4;i++){
   let p=uv+d*vec2f(select(-1.,1.,i%2==1),select(-1.,1.,i>=2));
   let c=textureSampleLevel(sceneTex,s,p,0.).rgb;
   let peak=max(c.r,max(c.g,c.b));
   light+=min(c,vec3f(12.))*smoothstep(.48,1.35,peak);
 }
 return vec4f(light*.25,1.);
}`);
const diffuse = wgslFn(`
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

const field = wgsl(
  `
// A curved drop refracts light from the scene behind it. The center stays
// clear for the sights. Different droplet sizes slide down at different rates.
fn sprayLens(p:vec2f,scale:f32,age:f32,seed:f32)->vec3f{
 let cell=p*scale+seed;
 let id=floor(cell);
 let random=mottling(id);
 if(random<.77){return vec3f(0.);}
 let r=.039+.119*pow(mottling(id+8.13),2.);
 let center=.24+.39*vec2f(mottling(id+1.),mottling(id-3.));
 let fall=min(.22,age*age*r*.35);
 var xy=fract(cell)-center-vec2f(.0,fall);
 xy.x+=sin(id.y+xy.y*28.)*.008;
 xy.y*=1.-fall*1.25;
 let n=xy/r;
 let alpha=1.-smoothstep(.72,1.26,length(n));
 return vec3f(n*alpha,alpha);
}
fn distanceZ(t:texture_depth_2d,uv:vec2f,eye:vec4f)->f32{
 let d=textureLoad(t,vec2i(uv*vec2f(textureDimensions(t))),0);
 return eye.x*eye.y/(eye.y-d*(eye.y-eye.x));
}
// Compare opposite depth samples to reject a tilted plane. Reduce the radius
// with distance and discard background surfaces across large depth jumps.
fn contact(t:texture_depth_2d,coord:vec2f,z:f32,eye:vec4f,focal:vec2f)->f32{
 var occlusion=0.;
 let radius=.14/(focal*max(z,.95));
 for(var i=0;i<5;i++){
  let angle=f32(i)*2.39996;
  let d=vec2f(cos(angle),sin(angle))*radius*(.21+.19*f32(i));
  let a=z-distanceZ(t,coord+d,eye);
  let b=z-distanceZ(t,coord-d,eye);
  let bias=.006+z*.001;
  let bend=smoothstep(bias,.085,a+b);
  occlusion+=bend*(1.-smoothstep(.055,.39,max(abs(a),abs(b))));
 }
 return 1.-occlusion*.126;
}
// March a reflected ray in camera space. Only the wet patches on the actual
// floor can reflect. Fade at the boundaries and retain PBR lighting on misses.
fn puddle(t:texture_depth_2d,src:texture_2d<f32>,s:sampler,eye:vec4f,
 focal:vec2f,v:vec3f,up:vec3f,point:vec3f)->vec3f{
 let water=moisture(point.xz);
 if(water<.04){return vec3f(0.);}
 let ripple=vec2f(stains(point.xz*32.),stains(point.zx*19.))-.5;
 let dir=reflect(normalize(v),normalize(up+vec3f(ripple*.037,0.)));
 let fresnel=pow(1.-clamp(dot(up,dir),0.,1.),3.);
 var last=0.;
 for(var i=1;i<=20;i++){
  let stride=.027*f32(i*i)+.045*f32(i);
  let p=v+dir*stride;
  if(p.z>-.08){break;}
  let tap=.5+vec2f(.5,-.5)*p.xy/(-p.z*focal);
  let border=.5-max(abs(tap.x-.5),abs(tap.y-.5));
  if(border<=0.){break;}
  let gap=-p.z-distanceZ(t,tap,eye);
  if(gap>0. && last<0. && gap<.19+.047*f32(i)){
   let stepBack=(.054*f32(i)+.018)*gap/(gap-last);
   let hit=p-dir*stepBack;
   let uv=.5+vec2f(.5,-.5)*hit.xy/(-hit.z*focal);
   let light=textureSampleLevel(src,s,uv,0.).rgb;
   return min(light,vec3f(1.7))*smoothstep(0.,.09,border)*water*(.048+.34*fresnel)*(1.-stride*.077);
  }
  last=gap;
 }
 return vec3f(0.);
}
`,
  [patina],
);
const film = wgslFn(
  `
fn expose(uv:vec2f,sceneTex:texture_2d<f32>,hands:texture_2d<f32>,depthTex:texture_depth_2d,
 glow:texture_2d<f32>,veil:texture_2d<f32>,s:sampler,lens:vec4f,eye:vec4f,
 axes:mat4x4f,focal:vec2f,torch:vec4f,stain:vec3f)->vec4f{
 let p=uv-0.5;
 let r2=dot(p*vec2f(1.48,1.12),p*vec2f(1.48,1.12));
 let coord=0.5+p*(.911+r2*(.139+.052*r2))+vec2f(.005*r2*eye.z*sin(uv.y*8.+lens.y*19.),0.);
 let size=vec2f(textureDimensions(sceneTex));
 let d=.78/size;
 let fringe=p*r2*(.004+eye.z*.023);
 var c=textureSampleLevel(sceneTex,s,coord,0.).rgb;
 let edges=textureSampleLevel(sceneTex,s,coord+d,0.).rgb+textureSampleLevel(sceneTex,s,coord-d,0.).rgb+
  textureSampleLevel(sceneTex,s,coord+vec2f(d.x,-d.y),0.).rgb+textureSampleLevel(sceneTex,s,coord-vec2f(d.x,-d.y),0.).rgb;
 let delta=edges*.25-c;
 let aa=smoothstep(.018,.28,length(delta));
 c+=delta*mix(-.1,.42,aa);
 c.r=mix(c.r,textureSampleLevel(sceneTex,s,coord+fringe,0.).r,.68);
 c.b=mix(c.b,textureSampleLevel(sceneTex,s,coord-fringe,0.).b,.68);
 let z=distanceZ(depthTex,coord,eye);
 let ray=vec3f((coord-.5)*vec2f(2.,-2.)*focal,-1.);
 let dir=(axes*vec4f(ray,0.)).xyz;
 let hand=textureSampleLevel(hands,s,coord,0.);
 let cover=hand.a*lens.w;
 if(eye.w>.5 && z<19. && cover<.999){
  c*=contact(depthTex,coord,z,eye,focal);
  let point=axes[3].xyz+dir*z;
  if(abs(point.y)<.022){
   let up=vec3f(axes[0].y,axes[1].y,axes[2].y);
   c+=puddle(depthTex,sceneTex,s,eye,focal,z*ray,up,point);
  }
 }
 // The airborne haze follows the delayed flashlight cone, stopping at
 // geometry and attenuating towards the camera.
 let cone=smoothstep(.889,.999,dot(normalize(dir),torch.xyz));
 let air=(1.-exp(-.108*z))*cone*cone*torch.w;
 c+=vec3f(.013,.014,.0135)*air;
 c=mix(c,hand.rgb,cover);
 let spill=textureSampleLevel(glow,s,coord,0.).rgb*.23+textureSampleLevel(veil,s,coord,0.).rgb*.52;
 c=max(c+spill*(1.-cover*.82),vec3f(0.))*lens.x;
 c=mix(vec3f(dot(c,vec3f(.2126,.7152,.0722))),c,.74);
 c*=mix(vec3f(.76,.924,1.023),vec3f(1.05,1.,.91),smoothstep(.06,.73,c.g));
 c=clamp((c*(2.51*c+0.026))/(c*(2.43*c+0.59)+0.14),vec3f(0.),vec3f(1.));
 let edge=smoothstep(.095,.83,r2);
 let seed=uv*size+floor(lens.y*30.);
 let grain=fract(52.982*fract(dot(seed,vec2f(.06711056,.00583715))))-.5;
 c+=vec3f(.0009,.0014,.0019)+grain*(.004+.041*sqrt(c.g))*(1.-smoothstep(.1,.94,c.g)*.62);
 c*=1.-edge*(.87+.13*eye.z);
 c=mix(c,vec3f(.221,.007,.004),lens.z*edge*.68);
 if(stain.x>0. && r2>.083){
   let pxy=p*vec2f(focal.x/focal.y,1.);
   let droplet=sprayLens(pxy,8.,stain.y,stain.z)+sprayLens(pxy,27.,stain.y*.54,stain.z+4.1);
   let k=clamp(droplet.z,0.,1.)*smoothstep(.083,.24,r2)*stain.x;
   if(k>.001){
     let refracted=textureSampleLevel(sceneTex,s,coord-droplet.xy*.046,0.).rgb;
     let glint=pow(max(0.,dot(normalize(vec3f(droplet.xy,.66)),vec3f(-.37,-.49,.79))),16.);
     let filmColor=vec3f(.047,.0013,.0009)+refracted*vec3f(.38,.035,.02)+vec3f(.069,.048,.042)*glint;
     c=mix(c,filmColor,k);
   }
 }
 let frame=abs(coord-.5);
 c*=1.-smoothstep(.48,.501,max(frame.x,frame.y)+.08*r2*r2);
 return vec4f(max(c,vec3f(0.)),1.);
}`,
  [field],
);

function quad(fragment) {
  const material = new T.NodeMaterial();
  material.depthTest = material.depthWrite = false;
  material.fragmentNode = fragment;
  return new T.QuadMesh(material);
}
function surface() {
  return new T.RenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
  });
}
export class Sensor {
  constructor(renderer, view) {
    this.renderer = renderer;
    this.view = view;
    this.scene = new T.RenderTarget(1, 1, {
      type: T.HalfFloatType,
      depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    });
    this.hands = new T.RenderTarget(1, 1, { type: T.HalfFloatType });
    this.lens = uniform(new T.Vector4());
    this.eye = uniform(new T.Vector4());
    this.axes = uniform(new T.Matrix4());
    this.focal = uniform(new T.Vector2());
    this.torch = uniform(new T.Vector4());
    this.stain = uniform(new T.Vector3());
    const color = texture(this.scene.texture);
    const s = sampler(color);
    this.passes = [];
    const stage = (scale, fragment) => {
      const target = surface();
      this.passes.push({ scale, target, mesh: quad(fragment) });
      return texture(target.texture);
    };
    // Measure both axes in destination texels when the first pass downsamples.
    const blur = (scale, source, reduction = 1) =>
      stage(
        scale,
        diffuse(
          screenUV,
          stage(scale, diffuse(screenUV, source, s, vec2(reduction, 0))),
          s,
          vec2(0, 1),
        ),
      );
    const glow = blur(4, stage(4, bright(screenUV, color, s)));
    const veil = blur(16, blur(8, glow, 2), 2);
    this.quad = quad(
      film(
        screenUV,
        color,
        texture(this.hands.texture),
        texture(this.scene.depthTexture),
        glow,
        veil,
        s,
        this.lens,
        this.eye,
        this.axes,
        this.focal,
        this.torch,
        this.stain,
      ),
    );
  }
  resize(w, h) {
    this.scene.setSize(w, h);
    this.hands.setSize(w, h);
    for (const { scale, target } of this.passes)
      target.setSize(Math.ceil(w / scale), Math.ceil(h / scale));
  }
  render() {
    const { renderer: r, view: v } = this;
    const u = v.film.uniforms;
    this.lens.value.set(
      r.toneMappingExposure,
      u.time.value * 0.001,
      u.hurt.value,
      v.viewPass.enabled ? 1 : 0,
    );
    const splash = v.lensSplash;
    if (splash) {
      const age = v.run.time - splash.time;
      this.stain.value.set(
        splash.strength * (1 - T.MathUtils.smoothstep(age, 0.65, 3.8)),
        age,
        splash.seed,
      );
    } else this.stain.value.x = 0;
    this.eye.value.set(
      v.camera.near,
      v.camera.far,
      u.impact.value,
      v.ao.enabled ? 1 : 0,
    );
    const lamp = v.flashlight;
    this.torch.value.set(
      (lamp.target.position.x - lamp.position.x) / 14,
      (lamp.target.position.y - lamp.position.y) / 14,
      (lamp.target.position.z - lamp.position.z) / 14,
      Math.min(1, lamp.intensity / 35),
    );
    r.setRenderTarget(this.scene);
    r.render(v.scene, v.camera);
    this.axes.value.copy(v.camera.matrixWorld);
    const projection = v.camera.projectionMatrix.elements;
    this.focal.value.set(1 / projection[0], 1 / projection[5]);
    r.setRenderTarget(this.hands);
    if (v.viewPass.enabled) r.render(v.viewScene, v.viewCamera);
    else r.clear();
    for (const { mesh, target } of this.passes) {
      r.setRenderTarget(target);
      mesh.render(r);
    }
    r.setRenderTarget(null);
    this.quad.render(r);
  }
  dispose() {
    for (const { mesh, target } of this.passes) {
      mesh.material.dispose();
      target.dispose();
    }
    this.quad.material.dispose();
    this.scene.dispose();
    this.hands.dispose();
  }
}
