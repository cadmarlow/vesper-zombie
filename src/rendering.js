import * as T from "three";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { BARREL, OVAL } from "./lens.js";
import { NEAR } from "./light-pool.js";

/**
 * WebGL only, once per page. A highlight smaller than a pixel burns for one
 * frame and blooms into a star: no direct reflection goes over this value,
 * which already reads as white.
 */
export function softenGlints(most = 1.1) {
  const chunks = T.ShaderChunk,
    line = `reflectedLight.directSpecular = min( reflectedLight.directSpecular, vec3( ${most.toFixed(1)} ) );`;
  if (!chunks.lights_fragment_end.includes(line))
    chunks.lights_fragment_end += `\n${line}\n`;
}

/** WebGL only, once per page: the torch and its spill up close (NEAR). */
export function softenTorch() {
  const chunks = T.ShaderChunk,
    line =
      "light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );";
  if (!chunks.lights_pars_begin.includes("spotFar"))
    chunks.lights_pars_begin = chunks.lights_pars_begin.replace(
      line,
      `${line}
			float spotFar = pow( lightDistance, spotLight.decay );
			light.color *= spotFar / ( spotFar + ${NEAR.toFixed(2)} );`,
    );
}

/**
 * WebGL only, once per renderer. What moves is sent before a picture begins:
 * the pose of every body, the glow of the lamps, the `maps` of the level.
 * Three.js sends each when it comes to draw it. A phone draws tile by tile,
 * and has to put its unfinished picture aside and fetch it back every time.
 */
export function sendAhead(renderer, maps) {
  const { shadowMap, renderLists, properties } = renderer,
    drawShadows = shadowMap.render;
  const send = (texture) => {
    if (texture && properties.get(texture).__version !== texture.version)
      renderer.initTexture(texture);
  };
  // Three.js calls this once it knows what it will draw, and before it does.
  shadowMap.render = (lights, scene, camera) => {
    for (const map of maps) send(map.value);
    for (const { object } of renderLists.get(scene, 0).opaque)
      if (object.isSkinnedMesh) send(object.skeleton.boneTexture);
      else if (object.isBatchedMesh) send(object._colorsTexture);
    drawShadows.call(shadowMap, lights, scene, camera);
  };
}

export class WorldOcclusionPass extends GTAOPass {
  _renderOverride(renderer, ...args) {
    // The beauty pass has just updated the same scene and camera. AO changes
    // visibility/materials only; a second full transform traversal is redundant.
    const autoUpdate = this.scene.matrixWorldAutoUpdate;
    this.scene.matrixWorldAutoUpdate = false;
    try {
      return super._renderOverride(renderer, ...args);
    } finally {
      this.scene.matrixWorldAutoUpdate = autoUpdate;
    }
  }
  _overrideVisibility() {
    super._overrideVisibility();
    // GTAOPass r185 excludes points/lines, but treats glow sprites, mist and
    // glass as solid rectangles in its normal buffer. Exclude only those from
    // AO; its inherited restore puts them back before the beauty composite.
    this.scene.traverse((o) => {
      if (
        o.visible &&
        (o.isSprite || (o.material?.transparent && !o.material.depthWrite))
      ) {
        o.visible = false;
        this._visibilityCache.push(o);
      }
    });
  }
}

export class ContactShadows {
  constructor(scene) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const c = canvas.getContext("2d"),
      gradient = c.createRadialGradient(32, 32, 3, 32, 32, 31);
    gradient.addColorStop(0, "rgba(255,255,255,.65)");
    gradient.addColorStop(0.45, "rgba(255,255,255,.3)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = gradient;
    c.fillRect(0, 0, 64, 64);
    this.texture = new T.CanvasTexture(canvas);
    this.mesh = new T.InstancedMesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        map: this.texture,
        color: 0x030504,
        transparent: true,
        depthWrite: false,
      }),
      64,
    );
    this.mesh.name = "enemy-contact-shadows";
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.dummy = new T.Object3D();
    this.scene = scene;
    scene.add(this.mesh);
  }
  update(enemies) {
    let i = 0;
    for (const e of enemies) {
      if (i === 64) break;
      if (e.model.position.y < -0.15) continue;
      const { x, y, z } = e.model.position;
      this.dummy.position.set(x, Math.max(0, y) + 0.024, z);
      this.dummy.rotation.set(-Math.PI / 2, 0, -e.model.rotation.y);
      const s = e.model.scale.y;
      this.dummy.scale.set(
        s * (e.dead ? 1.35 : 0.85),
        s * (e.dead ? 1.6 : 0.62),
        1,
      );
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i++, this.dummy.matrix);
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}

// A map-local radiance probe is captured once during loading so architectural
// PBR surfaces reflect the actual building. View models use their own lighting.
// No second scene render is added to the gameplay frame.
export function captureEnvironment(renderer, scene, world, mobile) {
  const cube = new T.WebGLCubeRenderTarget(mobile ? 128 : 256, {
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const camera = new T.CubeCamera(0.2, world.viewDistance || 145, cube);
  camera.position.set(0, 3.3, 10);
  const previous = scene.environment,
    intensity = scene.environmentIntensity;
  const shadowUpdate = renderer.shadowMap.autoUpdate;
  const generator = new T.PMREMGenerator(renderer);
  try {
    // The existing studio radiance is only a weak bounce during probe capture.
    scene.environmentIntensity = 0.18;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    camera.update(renderer, scene);
    return generator.fromCubemap(cube.texture);
  } finally {
    scene.environment = previous;
    scene.environmentIntensity = intensity;
    renderer.shadowMap.autoUpdate = shadowUpdate;
    renderer.shadowMap.needsUpdate = true;
    cube.dispose();
    generator.dispose();
  }
}

export const cinematicShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    hurt: { value: 0 },
    cold: { value: 0 },
    bodyCam: { value: 0 },
    impact: { value: 0 },
    /** Signal lost by the recorder, 0 to 1. */
    loss: { value: 0 },
    /** Earth on the glass, 0 to 1: a wearer being buried. */
    earth: { value: 0 },
    texel: { value: new T.Vector2(1, 1) },
    sharpen: { value: 0.2 },
    // Rifle scope: coverage (0..1), eye-box offset (screen heights), the
    // eye relief shadow opening (0..1) and the illuminated centre.
    scope: { value: 0 },
    scopeShift: { value: new T.Vector2() },
    scopeOpen: { value: 1 },
    scopeGlow: { value: 1 },
    /** What landed on the glass: strength, age, seed, bile instead of blood. */
    stain: { value: new T.Vector4() },
  },
  vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  // Edge-limited sharpening restores scan detail after FXAA without bright
  // ringing. No depth of field or motion blur obscures targets or costs frames.
  // The scope is drawn here: no second scene render, the zoom comes from the
  // world camera's field of view.
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 texel;
    uniform float bodyCam,impact,loss,earth; uniform vec4 stain;
    uniform float time,hurt,cold,sharpen,scope,scopeOpen,scopeGlow; uniform vec2 scopeShift; varying vec2 vUv;
    float draw(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float line(float d, float w, float px){ return 1.0 - smoothstep(w * 0.5, w * 0.5 + px, abs(d)); }
    float stains(vec2 p){
      vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(draw(i),draw(i+vec2(1.,0.)),f.x),mix(draw(i+vec2(0.,1.)),draw(i+1.),f.x),f.y);
    }
    // The twin of sprayLens in gpu/film.js: a speck on the glass is a soft
    // dark blot, torn at its edge; the heavy ones start to run.
    vec3 sprayLens(vec2 p,float scale,float share,float age,float seed){
      vec2 cell=p*scale+seed,id=floor(cell);
      if(draw(id)<1.-share)return vec3(0.);
      float r=.03+.1*pow(draw(id+8.13),1.7);
      vec2 xy=fract(cell)-.32-.36*vec2(draw(id+1.),draw(id-3.));
      xy.y-=clamp(xy.y,-min(.16,age*r*.9),0.);
      vec2 way=p/max(length(p),1e-4);
      vec2 n=vec2(dot(xy,way)/(1.+1.1*draw(id+4.7)),dot(xy,vec2(-way.y,way.x)))/r;
      float torn=stains(xy*31.+id*3.7)*.65+stains(xy*74.-id*2.3)*.35-.5;
      float alpha=1.-smoothstep(.3,1.25,length(n)*(1.+1.5*torn));
      return vec3(n*alpha,alpha);
    }
    // The twins of grains and buried in gpu/film.js.
    vec3 grains(vec2 p){
      vec2 cell=floor(p),at=p-cell;
      float near=9.,next=9.,own=0.;
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec2 k=vec2(float(x),float(y)),id=cell+k;
        float d=length(k+.1+.8*vec2(draw(id+2.3),draw(id+11.9))-at);
        if(d<near){next=near;near=d;own=draw(id+5.1);}else next=min(next,d);
      }
      return vec3(near,next-near,own);
    }
    vec3 buried(vec3 c,vec2 p,float earth){
      // The clods are out of shape, the grains they are made of are not.
      vec2 g=mat2(.82,-.57,.57,.82)*p,q=g+.09*(vec2(stains(p*8.),stains(p*8.+19.))-.5);
      vec3 clod=grains(q*3.6),lump=grains(q*10.+.2*vec2(stains(q*26.),stains(q*26.+7.)));
      float grit=stains(g*58.)*.42+stains(g.yx*131.+3.)*.34+stains(g*263.)*.24;
      float far=smoothstep(.05,1.,length(p)),due=earth*1.18;
      float a=smoothstep(0.,.16,due-(1.-far)*.5-clod.z*.5);
      float b=smoothstep(0.,.1,due-(1.-far)*.45-lump.z*.5-.02);
      float torn=(lump.z-.5)*.22+(grit-.5)*.34;
      float cover=max(smoothstep(0.,.07,a*.98-clod.x+torn),smoothstep(0.,.1,b*.9-lump.x+torn*.5));
      cover=max(cover,smoothstep(.86,1.,earth));
      float heap=(.36+.64*smoothstep(-.05,.5,lump.y+.5*grit-.2))*(.55+.45*lump.z)*(.7+.3*clod.z);
      vec3 soil=vec3(.2,.155,.115)*heap*(.25+1.3*grit);
      soil=mix(soil,vec3(.3,.27,.235)*(.5+.7*grit),step(.95,lump.z)*(1.-smoothstep(.2,.32,lump.x)));
      return mix(c,soil*(1.-smoothstep(.5,.95,earth)),cover);
    }
    void main(){
      vec3 c;
      float aspect = texel.y / texel.x;
      vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
      float px = texel.y;
      float R = 0.44;
      float d = length(p);
      if (scope > 0.001) {
        // Lens: slight barrel magnification and colour fringes at the rim.
        float k = pow(clamp(d / R, 0.0, 1.0), 3.0);
        vec2 dir = d > 1e-5 ? p / d : vec2(0.0);
        vec2 base = vUv - dir * k * 0.018 / vec2(aspect, 1.0);
        vec2 fringe = dir * k * 0.006 / vec2(aspect, 1.0);
        c = vec3(texture2D(tDiffuse, base + fringe).r, texture2D(tDiffuse, base).g, texture2D(tDiffuse, base - fringe).b);
        c *= mix(vec3(1.0), vec3(0.93, 1.0, 1.03), 0.6);
        // Eye box: off-axis, the exit pupil throws a moving crescent shadow.
        float eye = length(p - scopeShift);
        float shadowR = R * mix(0.25, 0.86, scopeOpen);
        float shadow = smoothstep(shadowR, R * 1.05, eye);
        c *= 1.0 - shadow * 0.95;
        c *= 1.0 - smoothstep(R * 0.55, R, d) * 0.25;
        // Duplex reticle: fine centre cross, heavy outer posts, stadia dots.
        float thin = max(line(p.x, 1.4 * px, px) * step(abs(p.y), R * 0.34), line(p.y, 1.4 * px, px) * step(abs(p.x), R * 0.34));
        float post = max(line(p.x, 5.0 * px, px) * step(R * 0.34, abs(p.y)), line(p.y, 5.0 * px, px) * step(R * 0.34, abs(p.x)));
        float dots = 0.0;
        for (int i = 1; i <= 4; i++) {
          float s = float(i) * R * 0.075;
          dots = max(dots, 1.0 - smoothstep(2.2 * px, 3.2 * px, length(p - vec2(0.0, -s))));
          dots = max(dots, 1.0 - smoothstep(2.2 * px, 3.2 * px, length(p - vec2(s, 0.0))));
          dots = max(dots, 1.0 - smoothstep(2.2 * px, 3.2 * px, length(p - vec2(-s, 0.0))));
        }
        float ink = max(max(thin, post), dots) * step(d, R);
        c = mix(c, vec3(0.012), ink * 0.92);
        // Illuminated centre for the dark nave.
        float centre = 1.0 - smoothstep(1.2 * px, 2.6 * px, d);
        float halo = (1.0 - smoothstep(0.0, 9.0 * px, d)) * 0.35;
        c += vec3(1.0, 0.18, 0.08) * (centre * 1.6 + halo) * scopeGlow;
        // Tube: black outside the aperture, a sliver of machined rim.
        float aperture = 1.0 - smoothstep(R - px, R + px, d);
        float rim = line(d - R - 3.0 * px, 4.0 * px, 2.0 * px) * 0.06;
        c = mix(vec3(rim), c, aperture);
        vec3 plain = texture2D(tDiffuse, vUv).rgb;
        c = mix(plain, c, scope);
      } else {
        // Inverse radial distortion keeps the central sight ray fixed.
        vec2 uv=vUv, lens=(vUv-.5)*vec2(${OVAL});
        float r2=dot(lens,lens);
        if(bodyCam > .5){
          uv=.5+(vUv-.5)*(${BARREL.film[0]}+${BARREL.film[1]}*r2+${BARREL.film[2]}*r2*r2);
          uv.x+=sin(vUv.y*5.7+time*.019)*.004*impact*r2;
        }
        // The recorder loses the signal: rows of blocks slide sideways.
        float beat=floor(time*.024),slip=0.;
        if(loss>.004){
          float band=floor(vUv.y/texel.y/16./(2.+3.*draw(vec2(mod(beat,97.),.7))));
          slip=step(1.-loss*.62,draw(vec2(band*.37,mod(beat*3.1,89.))));
          uv.x+=slip*(draw(vec2(mod(beat*1.7,83.),band))-.5)*.2*loss;
        }
        c=texture2D(tDiffuse,uv).rgb;
        vec3 n=texture2D(tDiffuse,uv+vec2(0.,texel.y)).rgb;
        vec3 s=texture2D(tDiffuse,uv-vec2(0.,texel.y)).rgb;
        vec3 e=texture2D(tDiffuse,uv+vec2(texel.x,0.)).rgb;
        vec3 w=texture2D(tDiffuse,uv-vec2(texel.x,0.)).rgb;
        vec3 lo=min(c,min(min(n,s),min(e,w))),hi=max(c,max(max(n,s),max(e,w)));
        c=clamp(c+(c-(n+s+e+w)*.25)*sharpen,lo,hi);
        if(bodyCam>.5){
          vec2 offset=(uv-.5)*r2*(.004+impact*.024);
          c.rb=vec2(texture2D(tDiffuse,uv+offset).r,texture2D(tDiffuse,uv-offset).b);
          // The centre stays clear for the sights.
          if(stain.x>0.&&r2>.06){
            vec3 blots=sprayLens(p,3.7,.3+.3*stain.w,stain.y,stain.z);
            vec3 specks=sprayLens(p,23.,.15+.12*stain.w,stain.y*.4,stain.z+4.1);
            float k=clamp(blots.z*.94+specks.z*.8,0.,1.)*smoothstep(.06,.2,r2)*min(1.,stain.x*1.3);
            vec3 through=texture2D(tDiffuse,uv-blots.xy*.02).rgb;
            c=mix(c,through*mix(vec3(.55,.139,.118),vec3(.7,.66,.31),stain.w)+mix(vec3(.032,.001,.001),vec3(.114,.087,.013),stain.w),k);
          }
          vec2 frame=abs(uv-.5);
          c*=1.-smoothstep(.484,.501,max(frame.x,frame.y));
          c*=1.-smoothstep(.12,.87,r2)*.73;
        }
      }
      float l=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(l),c,.95);
      c*=mix(vec3(.935,1.012,1.037),vec3(1.039,1.014,.961),smoothstep(.08,.8,l));
      c*=mix(vec3(1.),vec3(.965,1.012,1.025),cold);
      float vignette=smoothstep(.25,.77,length((vUv-.5)*vec2(1.,.86)));
      c*=1.-vignette*.15;
      float grain=fract(sin(dot(gl_FragCoord.xy+mod(time,1000.),vec2(12.9898,78.233)))*43758.5453)-.5;
      if(bodyCam>.5){
        float grey=dot(c,vec3(.2126,.7152,.0722));
        c=mix(vec3(grey),c,.78);
        c=c*1.07-.016;
        c+=vec3(.008,.015,.022)*(1.-smoothstep(.0,.32,grey));
        // Fine luminance noise increases with sensor gain in the shadows.
        vec2 seed=gl_FragCoord.xy+floor(time*.03);
        float noise=fract(52.982*fract(dot(seed,vec2(.06711056,.00583715))))-.5;
        c+=noise*mix(.047,.016,smoothstep(.03,.52,grey));
        c*=1.-vignette*(.29+impact*.42);
      }else c+=grain*.0035;
      // Like the sensor of WebGPU: it reddens the picture, never covers it.
      c=mix(c,c*vec3(1.04,.44,.4)+vec3(.07,.006,.004),hurt*vignette*.86);
      if(loss>.004){
        vec2 block=floor(vUv/texel/vec2(24.,16.));
        float lost=step(1.-loss*.12,draw(block*.071+mod(floor(time*.024),61.)));
        c=mix(c,vec3(dot(c,vec3(.3,.55,.15)))*vec3(.72,1.02,.95)+.02*loss,lost*.85);
      }
      if(earth>.001)c=buried(c,p,earth);
      gl_FragColor=vec4(max(c,0.),1.);
    }
  `,
};
