// Dry matter swallows the light. With the usual sheen of a dull surface, the
// lamp beside the lens turns dried blood mauve and black cloth grey.

/** Program key of a plain surface made dull, known by both renderers. */
export const DULL = "dull-1";
/** What it adds to the shader of WebGL. Its twin is `dulled` in gpu/surfaces.js. */
export const DULL_FRAGMENT = `#include <lights_physical_fragment>
 float swallowed=mix(1.,.18,smoothstep(.3,.7,roughnessFactor));
 material.specularColor*=swallowed;
 material.specularColorBlended*=swallowed;
 material.specularF90*=swallowed;`;

/** The rougher a point of this material, the less it mirrors. */
export function dull(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_physical_fragment>",
      DULL_FRAGMENT,
    );
  };
  material.customProgramCacheKey = () => DULL;
  return material;
}
