import * as T from "three";
import { DULL_FRAGMENT } from "../dull.js";
import { loadTexture } from "../surfaces.js";

// Holes in the level that are drawn on it, yet deep: the lens looks into them
// and their far side slides behind the near edge as it moves.

/** Program key of these marks. src/gpu/holes.js draws them on WebGPU. */
export const HOLES = "vesper-holes-1";
/**
 * Metres that the deepest shade of the relief stands for, and steps taken on
 * the way down. scripts/surfaces/decals/atlas.mjs paints 48 mm; the game shows
 * the holes half as large again as they are.
 */
export const DEEP = 0.07,
  STEPS = 14;

let atlas = null,
  loaded = 0;
export async function prepareHoles(mobile) {
  const size = mobile ? 768 : 1536;
  if (atlas && loaded === size) return;
  const maps = await Promise.all(
    ["color", "normal", "rough"].map((channel) =>
      loadTexture(
        `/textures/decals/holes-${channel}-${size}.webp`,
        channel === "color",
      ),
    ),
  );
  for (const map of maps)
    if (map) map.wrapS = map.wrapT = T.ClampToEdgeWrapping;
  atlas = maps;
  loaded = size;
}

// Pictures of an atlas of holes: the colour; the slopes with the depth in
// place of their third part; where the bare matter shows, how rough it is and
// where it is metal. The bare matter takes the colour of the vertices.
const READ = `
 vec2 uvx=dFdx(vMapUv),uvy=dFdy(vMapUv);
 vec3 facing=normalize(vNormal),across,upward;
 vec2 sunk=vMapUv;
 {
  vec3 at=-vViewPosition,ax=dFdx(at),ay=dFdy(at),ray=normalize(at);
  vec3 a=cross(ay,facing),b=cross(facing,ax);
  float area=dot(ax,a);
  area=abs(area)<1e-14?1e-14:area;
  across=(a*uvx.x+b*uvy.x)/area;
  upward=(a*uvx.y+b*uvy.y)/area;
  float down=max(-dot(ray,facing),.22);
  vec3 slide=ray+facing*down;
  vec2 pace=vec2(dot(across,slide),dot(upward,slide))*(${DEEP}/down);
  pace*=1.-smoothstep(7.,10.,length(at));
  float h=0.,was=0.,low=textureGrad(normalMap,sunk,uvx,uvy).b;
  for(int i=0;i<${STEPS};i++){
   if(h>=low-.004)break;
   was=low-h;
   h+=1./${STEPS}.;
   low=textureGrad(normalMap,vMapUv+pace*h,uvx,uvy).b;
  }
  float over=max(h-low,0.);
  sunk+=pace*max(0.,h-over/max(over+was,1e-4)/${STEPS}.);
 }
 vec4 matter=textureGrad(roughnessMap,sunk,uvx,uvy);
 vec4 printed=textureGrad(map,sunk,uvx,uvy);
 printed.rgb*=mix(vec3(1.),vColor.rgb,matter.r);
 diffuseColor*=printed;
`;
const SLOPE = `
 {
  vec2 lean=textureGrad(normalMap,sunk,uvx,uvy).rg*2.-1.;
  float flat_=sqrt(max(0.,1.-dot(lean,lean)));
  normal=normalize(normalize(across)*lean.x+normalize(upward)*lean.y+facing*flat_);
 }
`;

/** Null while the pictures are not loaded. */
export function holeMaterial() {
  if (!atlas?.every(Boolean)) return null;
  const material = new T.MeshStandardMaterial({
    map: atlas[0],
    normalMap: atlas[1],
    roughnessMap: atlas[2],
    metalnessMap: atlas[2],
    roughness: 1,
    metalness: 1,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  material.name = "holes";
  material.onBeforeCompile = (shader) => {
    const swap = (chunk, code) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        `#include <${chunk}>`,
        code,
      );
    };
    swap("map_fragment", READ);
    swap("color_fragment", "");
    swap("roughnessmap_fragment", "float roughnessFactor=matter.g;");
    swap("metalnessmap_fragment", "float metalnessFactor=matter.b;");
    swap("normal_fragment_maps", SLOPE);
    swap("lights_physical_fragment", DULL_FRAGMENT);
  };
  material.customProgramCacheKey = () => HOLES;
  return material;
}
