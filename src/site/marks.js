import * as T from "three";
import DECALS from "../content/decals.js";
import { dull } from "../dull.js";
import { loadTexture } from "../surfaces.js";

let atlas = null,
  loaded = 0;
export async function prepareMarks(mobile) {
  const size = mobile ? 1024 : 2048;
  if (atlas && loaded === size) return;
  const maps = await Promise.all(
    ["color", "normal", "rough"].map((channel) =>
      loadTexture(
        `/textures/decals/site-${channel}-${size}.webp`,
        channel === "color",
      ),
    ),
  );
  for (const map of maps)
    if (map) map.wrapS = map.wrapT = T.ClampToEdgeWrapping;
  atlas = maps;
  loaded = size;
}

/** Lit like the wall it lies on. Null while the atlas is not loaded. */
export function markMaterial() {
  if (!atlas?.[0]) return null;
  const material = new T.MeshStandardMaterial({
    map: atlas[0],
    normalMap: atlas[1],
    roughnessMap: atlas[2],
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  material.name = "marks";
  return dull(material);
}

const LIFT = 0.004,
  UP = new T.Vector3(0, 1, 0);

/**
 * Blood, cracks, soot and writing: every mark of the level in one mesh. They
 * are lit like the wall behind them, so fresh blood shines when the lamp
 * passes and dries to brown when it leaves.
 */
export function buildMarks(parent, marks) {
  if (!atlas?.[0]) return null;
  const position = [],
    normal = [],
    uv = [],
    shade = [],
    index = [];
  const n = new T.Vector3(),
    across = new T.Vector3(),
    up = new T.Vector3(),
    point = new T.Vector3(),
    turn = new T.Quaternion();
  marks.forEach(({ name, x, y, z, face, turn: angle, scale, tone }, order) => {
    const cell = DECALS[name];
    if (!cell) return;
    if (face === null) {
      n.set(0, 1, 0);
      across.set(1, 0, 0);
      up.set(0, 0, -1);
    } else {
      n.set(Math.sin(face), 0, Math.cos(face));
      up.copy(UP);
      across.crossVectors(up, n);
    }
    turn.setFromAxisAngle(n, angle);
    across.applyQuaternion(turn);
    up.applyQuaternion(turn);
    const [w, h] = cell.size.map((v) => (v * scale) / 2),
      [u0, v0, u1, v1] = cell.uv,
      first = position.length / 3;
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      point
        .set(x, y, z)
        .addScaledVector(across, a * w)
        .addScaledVector(up, b * h)
        // Overlapping marks keep a stable order without a depth fight.
        .addScaledVector(n, LIFT + (order % 7) * 0.0006);
      position.push(point.x, point.y, point.z);
      normal.push(n.x, n.y, n.z);
      uv.push(a < 0 ? u0 : u1, b < 0 ? v0 : v1);
      shade.push(tone, tone, tone);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });
  if (!index.length) return null;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new T.Float32BufferAttribute(shade, 3));
  geometry.setIndex(index);
  const mesh = new T.Mesh(geometry, markMaterial());
  mesh.name = "marks";
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  parent.add(mesh);
  return mesh;
}
