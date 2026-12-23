import { Texture } from "three/webgpu";
import {
  positionView,
  screenUV,
  texture,
  uniform,
  uv,
  wgslFn,
} from "three/tsl";

// What hangs in the air is drawn with the scene, before the haze and without a
// depth of its own. It has to know what stands behind it: the camera measured
// that on the last frame, at half size.

const blank = new Texture();
/** Kept up to date by the sensor: normals and depth, then haze. */
export const last = {
  survey: texture(blank),
  air: texture(blank),
  /** Metres after which the haze stops thickening. */
  reach: uniform(30),
};
export function forget() {
  last.survey.value = last.air.value = blank;
}

// x: how much of a card is left where it meets a wall or a body. y: the haze is
// about to be laid as thick as it is up to the surface behind. What lies beyond
// the card is given back, or a body in the smoke would shine through it.
const float = wgslFn(`
fn hang(here:vec3f,at:vec2f,screen:vec2f,survey:texture_2d<f32>,air:texture_2d<f32>,reach:f32)->vec2f{
 let p=vec2i(screen*vec2f(textureDimensions(survey)));
 let behind=textureLoad(survey,p,0).w;
 let z=-here.z;
 let wide=length(dpdx(here))/max(length(dpdx(at)),1e-6);
 let clear=max(textureLoad(air,p,0).a,.05);
 let share=clamp(z/max(min(behind,reach),.01),0.,1.);
 return vec2f(smoothstep(0.,.22*wide,behind-z),pow(clear,share-1.));
}`);

export const afloat = () =>
  float(positionView, uv(), screenUV, last.survey, last.air, last.reach);
