import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { SURFACES } from "./surfaces.js";
import { GLAZING } from "./material.js";
import { loadModel } from "../model-file.js";

// Props modelled offline in scripts/decor/. A kit is loaded once and shared by
// every run; a level only stores matrices. Phones have their own: fewer
// triangles, and a lighter model of each part for the distance.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const kits = new Map();

/** Family drawn together: "painted.green" and "painted.cream" are one. */
export const family = (slot) => {
  const [base, tint] = slot.split(".");
  if (base === "bulb" || base === "opal") return base;
  if (base === "glass")
    return tint in GLAZING ? tint : tint ? "stained" : "glass";
  // The dead, whatever stuff their kit was modelled with.
  if (tint === "skin" || slot === "flesh.dead") return "skin";
  return SURFACES[base] ? base : "concrete";
};

/** Decoded, unquantized geometry with the attributes of the site shader. */
function dress(mesh) {
  const { geometry, material } = mesh,
    slot = material.name || "concrete",
    kind = family(slot);
  const source = geometry.attributes,
    count = source.position.count,
    { metres = 1, tone = 1 } = SURFACES[kind] || {};
  const position = new Float32Array(count * 3),
    normal = new Float32Array(count * 3),
    uv = new Float32Array(count * 2),
    wear = new Uint8Array(count * 4),
    tint = new Uint8Array(count * 4);
  const point = new T.Vector3(),
    turn = new T.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const { color } = material,
    rough = T.MathUtils.clamp(material.roughness, 0, 1);
  const stamp = [color.r * tone, color.g * tone, color.b * tone, rough].map(
    (v) => Math.round(Math.min(1, v) * 255),
  );
  for (let i = 0; i < count; i++) {
    point
      .fromBufferAttribute(source.position, i)
      .applyMatrix4(mesh.matrixWorld);
    point.toArray(position, i * 3);
    point.fromBufferAttribute(source.normal, i).applyMatrix3(turn).normalize();
    point.toArray(normal, i * 3);
    if (source.uv) {
      uv[i * 2] = source.uv.getX(i) / metres;
      uv[i * 2 + 1] = source.uv.getY(i) / metres;
    }
    if (source.color)
      for (let k = 0; k < 4; k++)
        wear[i * 4 + k] = Math.round(
          T.MathUtils.clamp(
            k < source.color.itemSize ? source.color.getComponent(i, k) : 0,
            0,
            1,
          ) * 255,
        );
    else wear.set([255, 0, 0, 0], i * 4);
    tint.set(stamp, i * 4);
  }
  // Whatever soils a lit pane takes its light, the blue of it first.
  const soot = kind === "opal" && new Uint8Array(count * 3);
  for (let i = 0; soot && i < count; i++)
    [1, 1.5, 2.2].forEach((power, k) => {
      soot[i * 3 + k] = Math.round((1 - wear[i * 4 + 2] / 255) ** power * 255);
    });
  const clean = new T.BufferGeometry();
  clean.setAttribute("position", new T.BufferAttribute(position, 3));
  clean.setAttribute("normal", new T.BufferAttribute(normal, 3));
  clean.setAttribute("uv", new T.BufferAttribute(uv, 2));
  clean.setAttribute("wear", new T.BufferAttribute(wear, 4, true));
  clean.setAttribute("tint", new T.BufferAttribute(tint, 4, true));
  if (soot) clean.setAttribute("color", new T.BufferAttribute(soot, 3, true));
  const index = geometry.index
    ? Uint32Array.from(geometry.index.array)
    : Uint32Array.from({ length: count }, (_, i) => i);
  clean.setIndex(new T.BufferAttribute(index, 1));
  // Kits outlive a run: leaving a level must not free them.
  clean.userData.sharedSurface = true;
  clean.computeBoundingSphere();
  clean.computeBoundingBox();
  return { kind, slot, geometry: clean };
}

/** Props whose light is fire: their `bulb` slot holds flames. */
const BURNING = /^(altar|brazier|candelabra|candles|censer|chandelier|lantern)/;

/**
 * Every flame of the part on its own: how high each vertex stands in it, and
 * a random number so that no two flicker together.
 */
function kindle(geometry) {
  const { position } = geometry.attributes,
    index = geometry.index.array,
    root = Int32Array.from({ length: position.count }, (_, i) => i);
  const find = (i) => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  // Seams split vertices: join those that share a place first.
  const places = new Map();
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((v) => Math.round(v * 2000))
      .join();
    if (places.has(key)) root[find(i)] = find(places.get(key));
    else places.set(key, i);
  }
  for (let i = 0; i < index.length; i += 3)
    for (let k = 1; k < 3; k++) root[find(index[i + k])] = find(index[i]);
  const spans = new Map();
  for (let i = 0; i < position.count; i++) {
    const id = find(i),
      y = position.getY(i),
      span = spans.get(id) || [y, y];
    spans.set(id, [Math.min(span[0], y), Math.max(span[1], y)]);
  }
  const flame = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const id = find(i),
      [low, high] = spans.get(id);
    flame[i * 2] = (position.getY(i) - low) / Math.max(1e-4, high - low);
    flame[i * 2 + 1] = (id * 0.618034) % 1;
  }
  geometry.setAttribute("flame", new T.BufferAttribute(flame, 2));
}

/** name → parts, one part per surface of the prop. */
export function prepareKit(name, mobile = false) {
  const file = name + (mobile ? "-mobile" : "");
  if (!kits.has(file))
    kits.set(
      file,
      loadModel(loader, `/models/decor/${file}.glb`)
        .then(({ scene }) => {
          scene.updateMatrixWorld(true);
          const parts = new Map();
          for (const node of scene.children) {
            const list = [],
              name = node.userData.name || node.name;
            node.traverse((o) => {
              if (!o.isMesh) return;
              const part = dress(o);
              // The part before this one, as phones draw it from afar.
              if (o.geometry.userData.level)
                return (list.at(-1).light = part.geometry);
              if (part.kind === "bulb" && BURNING.test(name)) {
                part.kind = "flame";
                kindle(part.geometry);
              }
              list.push(part);
            });
            parts.set(name, list);
          }
          return parts;
        })
        .catch((error) => {
          kits.delete(file);
          throw error;
        }),
    );
  return kits.get(file);
}
