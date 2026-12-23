import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng } from "../logic.js";

const FLIGHT = new T.Vector3(0, 0, 1);
let shape = null,
  surface = null;

/** Gouts that a mouth lets go one after the other: [x, y, z, radius, length]. */
const GOUTS = [
  [0, 0, 0.05, 0.022, 1.7],
  [0.02, 0.013, 0.02, 0.014, 2.4],
  [-0.05, 0.036, -0.09, 0.012, 2.6],
  [0.012, -0.03, -0.04, 0.016, 2],
  [-0.032, -0.012, 0.03, 0.008, 2.4],
  [0.062, -0.018, -0.13, 0.009, 3],
  [-0.014, 0.052, -0.2, 0.007, 3.6],
  [0.038, 0.06, -0.06, 0.006, 3],
  [-0.066, -0.04, -0.17, 0.007, 3],
  [0.006, -0.071, -0.12, 0.006, 3.4],
];
/** All of them in one mesh, torn and stretched along +z, the way it flies. */
function clot() {
  const random = rng(4409),
    parts = GOUTS.map(([x, y, z, radius, long]) => {
      const part = new T.IcosahedronGeometry(radius, 2),
        { position } = part.attributes,
        turn = random() * 6.28;
      for (let i = 0; i < position.count; i++) {
        const px = position.getX(i),
          py = position.getY(i),
          pz = position.getZ(i) / radius,
          // A round head, then a tail that thins out behind it.
          thin = pz > 0 ? 1 : 1 - 0.72 * -pz,
          a = Math.atan2(py, px) + turn,
          lump =
            1 +
            0.22 * Math.sin(a * 2 + pz * 4) +
            0.16 * Math.sin(a * 3 - pz * 7 + 1);
        position.setXYZ(
          i,
          x + px * thin * lump,
          y + py * thin * lump,
          z + pz * radius * (pz > 0 ? 1.1 : long * 1.6),
        );
      }
      part.computeVertexNormals();
      return part;
    }),
    geometry = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  geometry.userData.sharedSurface = true;
  return geometry;
}

/** What a bloated body throws up, in flight. Shared by host and guests. */
export function createBile() {
  shape ||= clot();
  if (!surface) {
    surface = new T.MeshStandardMaterial({
      color: 0x2b2710,
      roughness: 0.14,
      metalness: 0,
      // It must be seen coming in the dark, no more.
      emissive: 0x1a1a08,
      emissiveIntensity: 0.25,
    });
    surface.userData.sharedSurface = true;
  }
  const mesh = new T.Mesh(shape, surface);
  mesh.castShadow = true;
  return mesh;
}
/** Turns the clot along its flight and lets it wobble. */
export function flyBile(mesh, velocity, time) {
  if (velocity.lengthSq() > 1e-6)
    mesh.quaternion.setFromUnitVectors(FLIGHT, velocity.clone().normalize());
  mesh.rotateZ(time * 5);
  const beat = Math.sin(time * 27) * 0.12;
  mesh.scale.set(1 + beat, 1 - beat, 1 + 0.08 * Math.sin(time * 19));
}
