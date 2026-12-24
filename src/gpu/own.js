import { texture, uv, vec2 } from "three/tsl";
import { NodeUpdateType } from "three/webgpu";

// Three.js compiles one shader for all materials of the same make, around the
// nodes built for the first one. A plain texture node would lend its picture to
// all the others. These look theirs up again on whatever is being drawn.

/** `read(material, object)` finds the picture; `sample` is the first one. */
export function ownTexture(read, sample, at = uv()) {
  const node = texture(sample, at);
  node.getUpdateType = () => NodeUpdateType.OBJECT;
  node.update = ({ material, object }) => {
    node.value = read(material, object);
  };
  return node;
}

const PLACEMENTS = ["_matricesTexture", "_indirectTexture", "_colorsTexture"];
/** Stands in for a batch while its shader is built: any other can then use it. */
export function anyBatch(batch) {
  const stand = Object.create(batch);
  for (const slot of PLACEMENTS)
    if (batch[slot])
      stand[slot] = ownTexture(
        (_, object) => object[slot],
        batch[slot],
        vec2(0),
      );
  return stand;
}
