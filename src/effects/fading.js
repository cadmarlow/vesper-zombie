import * as T from "three";

export const FADING = "vesper-blood-fade-1";
/**
 * Basic material whose copies fade one by one, from the `bloodFade` attribute.
 * src/gpu/surfaces.js knows it by its cache key and does the same on WebGPU.
 */
export function fadingMaterial(options) {
  const material = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    ...options,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float bloodFade; varying float vBloodFade;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvBloodFade = bloodFade;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying float vBloodFade;",
      )
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.a *= vBloodFade;",
      );
  };
  material.customProgramCacheKey = () => FADING;
  return material;
}

/** Copies of one mesh, moved every frame, `count` of them drawn. */
export function pool(geometry, material, count, fading = false) {
  if (fading)
    geometry.setAttribute(
      "bloodFade",
      new T.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(
        T.DynamicDrawUsage,
      ),
    );
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.instanceColor = new T.InstancedBufferAttribute(
    new Float32Array(count * 3).fill(1),
    3,
  );
  mesh.instanceColor.setUsage(T.DynamicDrawUsage);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}
