import * as T from "three";

/**
 * Blending of whatever only sheds light. It adds to the picture and leaves
 * its alpha alone, where the body camera reads how wet the ground is, or how
 * much of a pixel the hands cover.
 */
export const ADDED = {
  blending: T.CustomBlending,
  blendSrc: T.SrcAlphaFactor,
  blendDst: T.OneFactor,
  blendSrcAlpha: T.ZeroFactor,
  blendDstAlpha: T.OneFactor,
};
