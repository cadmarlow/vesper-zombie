import { wgsl } from "three/tsl";

// Value noise shared by every hand-written WGSL surface and by the lens.
export const patina = wgsl(`
fn mottling(p:vec2f)->f32{
 let a=fract(vec3f(p.xyx)*vec3f(.1031,.103,.0973));
 let b=a+dot(a,a.yzx+33.33);
 return fract((b.x+b.y)*b.z);
}
fn stains(p:vec2f)->f32{
 let i=floor(p);
 let t=smoothstep(vec2f(0.),vec2f(1.),fract(p));
 return mix(mix(mottling(i),mottling(i+vec2f(1,0)),t.x),
            mix(mottling(i+vec2f(0,1)),mottling(i+1.),t.x),t.y);
}
fn moisture(p:vec2f)->f32{
 let field=stains(p*1.6)*.52+stains(p*.53)*.32+stains(p*13.)*.16;
 return smoothstep(.44,.55,field);
}
`);
