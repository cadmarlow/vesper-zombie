// Makes the kits that phones load from the full ones: fewer triangles up
// close, and a lighter model of every part for what stands further away.
//   node scripts/decor/lighten.mjs [kit...]
// Outputs public/models/decor/<kit>-mobile.glb. A lighter model is a primitive
// that follows its own part and says its `level` (see src/site/kit.js).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import {
  ALL_EXTENSIONS,
  EXTMeshoptCompression,
} from "@gltf-transform/extensions";
import { dedup, dequantize, prune, quantize } from "@gltf-transform/functions";
import {
  MeshoptDecoder,
  MeshoptEncoder,
  MeshoptSimplifier,
} from "meshoptimizer";
import { LEVELS, dress, simplify } from "./simplify.mjs";

const FOLDER = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../public/models/decor",
);
export const KITS = [
  "abbey",
  "yard",
  "remains",
  "relief",
  "machines",
  "ward",
  "annex",
];

/** The front of the abbey is looked at from across the churchyard. */
const LANDMARKS = /^(portal|rose|facade|wall-(blind|window|door|breach))/;

const NAMES = {
  position: "POSITION",
  normal: "NORMAL",
  color: "COLOR_0",
  uv: "TEXCOORD_0",
};

/** Adds the levels of a part to its mesh. Returns what each draws. */
function lightenPart(document, mesh, primitive, scale, fine) {
  const buffer = document.getRoot().listBuffers()[0],
    index = Uint32Array.from(primitive.getIndices().getArray()),
    part = {};
  for (const [key, name] of Object.entries(NAMES))
    part[key] = primitive.getAttribute(name)?.getArray();
  part.position = Float32Array.from(part.position, (v) => v * scale);
  // Filaments and flames are tiny, and each flame moves as a whole. What soils
  // a lit pane is in its vertices.
  const lists = /^(bulb|opal)/.test(primitive.getMaterial().getName())
    ? [index]
    : simplify(part, index, fine);
  let last = Infinity;
  const drawn = [];
  dress(part, index, lists).forEach((level, i) => {
    // One that saves little is left out: the part itself serves from afar.
    if (level.index.length > last * 0.85)
      return drawn.push({ triangles: last / 3, vertices: 0 });
    last = level.index.length;
    drawn.push({ triangles: last / 3, vertices: level.vertices });
    // Half a texel is precise enough: see settle() in build.mjs.
    level.uv = level.uv.map((v) => Math.round(v * 2048) / 2048);
    level.position = level.position.map((v) => v / scale);
    const light = document
      .createPrimitive()
      .setExtras({ level: i })
      .setMaterial(primitive.getMaterial())
      .setIndices(
        document
          .createAccessor("", buffer)
          .setType("SCALAR")
          .setArray(
            level.vertices > 65535
              ? level.index
              : Uint16Array.from(level.index),
          ),
      );
    for (const [key, name] of Object.entries(NAMES)) {
      const from = primitive.getAttribute(name);
      if (from)
        light.setAttribute(
          name,
          document
            .createAccessor(from.getName(), buffer)
            .setType(from.getType())
            .setArray(level[key]),
        );
    }
    mesh.addPrimitive(light);
  });
  return drawn;
}

export async function lighten(kit) {
  await Promise.all([
    MeshoptDecoder.ready,
    MeshoptEncoder.ready,
    MeshoptSimplifier.ready,
  ]);
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      "meshopt.decoder": MeshoptDecoder,
      "meshopt.encoder": MeshoptEncoder,
    });
  const document = await io.read(path.join(FOLDER, `${kit}.glb`));
  await document.transform(dequantize());
  const seen = new Set(),
    totals = [0, ...LEVELS.map(() => 0)],
    vertices = totals.slice();
  const nodes = [];
  for (const prop of document.getRoot().listScenes()[0].listChildren())
    prop.traverse((node) => nodes.push([node, prop.getName()]));
  for (const [node, name] of nodes) {
    const mesh = node.getMesh();
    if (!mesh || seen.has(mesh)) continue;
    seen.add(mesh);
    const parts = mesh.listPrimitives();
    for (const part of parts) mesh.removePrimitive(part);
    for (const part of parts) {
      totals[0] += part.getIndices().getCount() / 3;
      vertices[0] += part.getAttribute("POSITION").getCount();
      const drawn = lightenPart(
        document,
        mesh,
        part,
        node.getWorldScale()[0],
        LANDMARKS.test(name) ? 2.5 : 1,
      );
      LEVELS.forEach((_, i) => {
        totals[i + 1] += (drawn[i] ?? drawn.at(-1)).triangles;
        vertices[i + 1] += drawn[i]?.vertices ?? 0;
      });
    }
  }
  await document.transform(
    quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeColor: 8 }),
    dedup({ keepUniqueNames: true }),
    prune({ keepAttributes: true }),
  );
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const out = path.join(FOLDER, `${kit}-mobile.glb`);
  await io.write(out, document);
  const size = (file) => (fs.statSync(file).size / 1024).toFixed(0);
  console.log(
    `${kit}: ${totals.map(Math.round).join(" > ")} triangles, ${vertices[0]} > ${vertices.slice(1).join(" + ")} vertices, ${size(path.join(FOLDER, `${kit}.glb`))} > ${size(out)} KB`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const kit of process.argv.length > 2 ? process.argv.slice(2) : KITS)
    await lighten(kit);
