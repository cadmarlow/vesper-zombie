import {
  attribute,
  dFdx,
  dFdy,
  mix,
  normalViewGeometry,
  positionView,
  sampler,
  uv,
  varying,
  vec3,
  wgsl,
  wgslFn,
} from "three/tsl";
import { DEEP, STEPS } from "../site/holes.js";
import { ownTexture } from "./own.js";

// WGSL counterpart of src/site/holes.js.

// How much u and v grow for each metre along the surface.
const slopes = wgsl(`
fn slopes(at:vec2f,p:vec3f,n:vec3f)->mat2x3f{
 let ax=dpdx(p);
 let ay=dpdy(p);
 let ux=dpdx(at);
 let uy=dpdy(at);
 let a=cross(ay,n);
 let b=cross(n,ax);
 var area=dot(ax,a);
 if(abs(area)<1e-14){area=1e-14;}
 return mat2x3f((a*ux.x+b*uy.x)/area,(a*ux.y+b*uy.y)/area);
}`);
// Follows the look of the lens down into the relief.
const sink = wgslFn(
  `
fn sink(at:vec2f,p:vec3f,normal:vec3f,relief:texture_2d<f32>,s:sampler)->vec2f{
 let n=normalize(normal);
 let ux=dpdx(at);
 let uy=dpdy(at);
 let grow=slopes(at,p,n);
 let ray=normalize(p);
 let down=max(-dot(ray,n),.22);
 let slide=ray+n*down;
 let pace=vec2f(dot(grow[0],slide),dot(grow[1],slide))*(${DEEP}/down)
  *(1.-smoothstep(7.,10.,length(p)));
 var h=0.;
 var was=0.;
 var low=textureSampleGrad(relief,s,at,ux,uy).b;
 for(var i=0;i<${STEPS};i++){
  if(h>=low-.004){break;}
  was=low-h;
  h+=1./${STEPS}.;
  low=textureSampleGrad(relief,s,at+pace*h,ux,uy).b;
 }
 let over=max(h-low,0.);
 return at+pace*max(0.,h-over/max(over+was,1e-4)/${STEPS}.);
}`,
  [slopes],
);
const lean = wgslFn(
  `
fn lean(at:vec2f,p:vec3f,normal:vec3f,relief:vec2f)->vec3f{
 let n=normalize(normal);
 let grow=slopes(at,p,n);
 let t=relief*2.-1.;
 return normalize(normalize(grow[0])*t.x+normalize(grow[1])*t.y
  +n*sqrt(max(0.,1.-dot(t,t))));
}`,
  [slopes],
);

export function translateHoles(node, material) {
  const at = uv(),
    relief = ownTexture((own) => own.normalMap, material.normalMap),
    sunk = sink(
      at,
      positionView,
      normalViewGeometry,
      relief,
      sampler(relief),
    ).toVar();
  const read = (slot) => {
    const picture = ownTexture((own) => own[slot], material[slot], sunk);
    picture.gradNode = [dFdx(at), dFdy(at)];
    return picture.toVar();
  };
  const printed = read("map"),
    matter = read("roughnessMap");
  node.vertexColors = false;
  node.colorNode = printed.rgb.mul(
    mix(vec3(1), varying(attribute("color", "vec3")), matter.r),
  );
  node.opacityNode = printed.a;
  node.roughnessNode = matter.g;
  node.metalnessNode = matter.b;
  node.normalNode = lean(
    at,
    positionView,
    normalViewGeometry,
    read("normalMap").rg,
  );
  return node;
}
