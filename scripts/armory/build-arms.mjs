// Builds the first-person arms (public/models/armory/gloves*): worn combat
// gloves with bare fingertips and the sleeves of a field jacket. Everything
// is sculpted by scripts/armory/blender/arms (distance fields, one cloth
// simulation, Cycles bakes); this script runs its stages, writes the skinned
// GLB of both arms from the one that is modelled, and encodes the textures.
//
//   node scripts/armory/build-arms.mjs [stage ...]
//
// Stages: drape sculpt low bake compose pack. All of them by default, about
// six minutes. ARMS_WORK=/folder keeps the intermediate files elsewhere.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import * as T from "three";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt, prune, quantize } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "../..",
);
const BLENDER =
  process.env.BLENDER ||
  path.join(ROOT, ".cache/tools/Blender.app/Contents/MacOS/Blender");
const WORK =
  process.env.ARMS_WORK || path.join(ROOT, ".cache/armory-build/arms");
const OUT = path.join(ROOT, "public/models/armory");
const STAGES = ["drape", "sculpt", "low", "bake", "compose"];
// "mesh" alone rewrites the game mesh from the last bake.
const EXTRA = ["mesh"];
const asked = process.argv.slice(2);
fs.mkdirSync(WORK, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

for (const stage of [...EXTRA, ...STAGES])
  if (asked.includes(stage) || (!asked.length && STAGES.includes(stage)))
    execFileSync(
      BLENDER,
      [
        "-b",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "-t",
        process.env.ARMS_THREADS || "0",
        "--python",
        path.join(ROOT, "scripts/armory/blender/arms/build.py"),
        "--",
        stage,
        WORK,
      ],
      { stdio: ["ignore", "ignore", "inherit"] },
    );
if (asked.length && !asked.includes("pack")) process.exit(0);

// ------------------------------------------------------------ skeleton
// Rest pose in view space (eyes at the origin, looking down -z), taken from
// a standing adult. The left arm; the right one is its mirror image in x.
const REST = {
  shoulder: [-0.21037, -0.25792, 0.1194],
  elbow: [-0.41615, -0.45616, 0.11322],
  wrist: [-0.58765, -0.64046, 0.01312],
  forward: [-0.61488, -0.72201, -0.31722],
  lateral: [0.15224, 0.28601, -0.94606],
};
const DIGITS = ["thumb", "index", "middle", "ring", "pinky"];
const JOINTS = ["", "1", "2"];
const mm = 0.001;

const info = JSON.parse(fs.readFileSync(path.join(WORK, "mesh.json"), "utf8"));
const blob = fs.readFileSync(path.join(WORK, "mesh.bin"));
const array = (name) => {
  const { offset, count, type } = info.arrays[name];
  const bytes = blob.buffer.slice(
    blob.byteOffset + offset,
    blob.byteOffset + offset + count * 4,
  );
  return type === "u32" ? new Uint32Array(bytes) : new Float32Array(bytes);
};

/**
 * Joints of one arm. The mesh lives in the frame of the hand (x forward,
 * y toward the index, z out of the palm); the right hand mirrors y so that
 * its frame stays right-handed.
 */
function skeleton(side) {
  const flip = side === "L" ? 1 : -1;
  const point = ([x, y, z]) => new T.Vector3(x, y * flip, z);
  const world = ([x, y, z]) => new T.Vector3(x * flip, y, z);
  const f = world(REST.forward).normalize();
  const l = world(REST.lateral);
  l.addScaledVector(f, -l.dot(f)).normalize();
  const y = l.multiplyScalar(flip);
  const hand = new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().makeBasis(f, y, f.clone().cross(y)),
  );
  const shoulder = world(REST.shoulder),
    elbow = world(REST.elbow),
    wrist = world(REST.wrist);
  const fore = point(info.skeleton.forearm).normalize();
  const a = shoulder.distanceTo(elbow),
    b = elbow.distanceTo(wrist);
  const upper = new T.Quaternion()
    .setFromUnitVectors(
      fore.clone().applyQuaternion(hand),
      elbow.clone().sub(shoulder).normalize(),
    )
    .multiply(hand);
  const at = (p, m = null) => {
    const out = new T.Matrix4();
    if (m)
      out.set(
        m[0][0],
        m[0][1] * flip,
        m[0][2],
        0,
        m[1][0] * flip,
        m[1][1],
        m[1][2] * flip,
        0,
        m[2][0],
        m[2][1] * flip,
        m[2][2],
        0,
        0,
        0,
        0,
        1,
      );
    return out.setPosition(p);
  };
  const bones = [
    {
      name: "UpperArm",
      parent: -1,
      position: shoulder,
      quaternion: upper,
      bind: at(fore.clone().multiplyScalar(-a - b)),
    },
    {
      name: "Forearm",
      parent: 0,
      position: fore.clone().multiplyScalar(a),
      quaternion: upper.clone().invert().multiply(hand),
      bind: at(fore.clone().multiplyScalar(-b)),
    },
    {
      name: "Hand",
      parent: 1,
      position: fore.clone().multiplyScalar(b),
      quaternion: new T.Quaternion(),
      bind: at(new T.Vector3()),
    },
  ];
  DIGITS.forEach((digit, d) => {
    const { rest, bind, turn, axis } = info.skeleton.digits[digit];
    JOINTS.forEach((joint, j) => {
      const here = point(rest[j]);
      if (j) here.sub(point(rest[j - 1]));
      bones.push({
        name: `Finger${d}${joint}`,
        parent: j ? bones.length - 1 : 2,
        position: here.multiplyScalar(mm),
        quaternion: new T.Quaternion(),
        bind: at(point(bind[j]).multiplyScalar(mm), turn[j]),
        // Flexion axis in the frame of the joint, for the runtime poses.
        axis: point(axis).toArray(),
      });
    });
  });
  return bones;
}

/** Four strongest influences of every vertex. */
function influences() {
  const weights = array("weight");
  const width = info.arrays.weight.width;
  const count = weights.length / width;
  const joints = new Uint8Array(count * 4),
    values = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const row = [];
    for (let k = 0; k < width; k++) {
      const w = weights[i * width + k];
      if (w > 0.004) row.push([w, k]);
    }
    row.sort((p, q) => q[0] - p[0]);
    const kept = row.slice(0, 4);
    const total = kept.reduce((s, r) => s + r[0], 0);
    kept.forEach(([w, k], n) => {
      joints[i * 4 + n] = k;
      values[i * 4 + n] = w / total;
    });
  }
  return { joints, values };
}

const doc = new Document();
const buffer = doc.createBuffer();
const accessor = (type, data) =>
  doc.createAccessor().setType(type).setArray(data).setBuffer(buffer);
const position = array("position"),
  normal = array("normal"),
  tangent = array("tangent"),
  uv = array("uv"),
  tri = array("tri");
const part = array("part");
const WATCH = 5; // order of the parts in blender/arms/bake.py
let triangles = 0;
const { joints, values } = influences();
const scene = doc.createScene("arms");
doc.getRoot().setDefaultScene(scene);
const material = doc.createMaterial("arms");
const mirror = (data, width, extra) => {
  const out = data.slice();
  for (let i = 0; i < out.length; i += width) {
    out[i + 1] = -out[i + 1];
    if (extra) out[i + 3] = -out[i + 3];
  }
  return out;
};
const uvs = accessor("VEC2", uv),
  detail = accessor("VEC2", array("detail")),
  jointSet = accessor("VEC4", joints),
  weightSet = accessor("VEC4", values);
for (const side of ["L", "R"]) {
  const left = side === "L";
  const bones = skeleton(side);
  const skin = doc.createSkin(`arm-${side}`);
  const nodes = [];
  const inverse = new Float32Array(bones.length * 16);
  bones.forEach((bone, i) => {
    const node = doc
      .createNode(`Bip01 ${side} ${bone.name}`)
      .setTranslation(bone.position.toArray())
      .setRotation(bone.quaternion.toArray());
    if (bone.axis) node.setExtras({ axis: bone.axis });
    if (bone.parent < 0) scene.addChild(node);
    else nodes[bone.parent].addChild(node);
    nodes.push(node);
    skin.addJoint(node);
    inverse.set(bone.bind.clone().invert().elements, i * 16);
  });
  skin.setSkeleton(nodes[0]);
  skin.setInverseBindMatrices(accessor("MAT4", inverse));
  // The watch is worn on the left wrist only.
  const corners = [];
  for (let i = 0; i < tri.length; i += 3)
    if (left || part[tri[i]] !== WATCH)
      corners.push(tri[i], tri[i + (left ? 1 : 2)], tri[i + (left ? 2 : 1)]);
  const index = new Uint16Array(corners);
  triangles += index.length / 3;
  const primitive = doc
    .createPrimitive()
    .setMaterial(material)
    .setIndices(accessor("SCALAR", index))
    .setAttribute(
      "POSITION",
      accessor("VEC3", left ? position : mirror(position, 3)),
    )
    .setAttribute("NORMAL", accessor("VEC3", left ? normal : mirror(normal, 3)))
    .setAttribute(
      "TANGENT",
      accessor("VEC4", left ? tangent : mirror(tangent, 4, true)),
    )
    .setAttribute("TEXCOORD_0", uvs)
    .setAttribute("TEXCOORD_1", detail)
    .setAttribute("JOINTS_0", jointSet)
    .setAttribute("WEIGHTS_0", weightSet);
  const mesh = doc.createMesh(`arm-${side}`).addPrimitive(primitive);
  scene.addChild(doc.createNode(`arm-${side}`).setMesh(mesh).setSkin(skin));
}
await MeshoptEncoder.ready;
await doc.transform(
  prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
  quantize({
    quantizePosition: 14,
    quantizeNormal: 10,
    quantizeTexcoord: 13,
    quantizeWeight: 8,
    quantizeGeneric: 12,
  }),
  meshopt({ encoder: MeshoptEncoder, level: "medium" }),
);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
await io.write(path.join(OUT, "gloves.glb"), doc);

// ------------------------------------------------------------ textures
const SOURCE = 2048;
const encode = {
  color: { quality: 82, smartSubsample: true },
  normal: { quality: 84, smartSubsample: true },
  surface: { quality: 78, smartSubsample: true },
};
const sizes = {
  [`gloves.glb`]: fs.statSync(path.join(OUT, "gloves.glb")).size,
};
for (const [name, options] of Object.entries(encode)) {
  const raw = fs.readFileSync(path.join(WORK, `${name}.raw`));
  for (const size of [2048, 1024]) {
    const file = `gloves-${name}-${size}.webp`;
    await sharp(raw, { raw: { width: SOURCE, height: SOURCE, channels: 3 } })
      .resize(size, size, { kernel: "lanczos3" })
      .webp({ effort: 5, ...options })
      .toFile(path.join(OUT, file));
    sizes[file] = fs.statSync(path.join(OUT, file)).size;
  }
}
const kib = (n) => `${Math.round(n / 1024)} KiB`;
console.log(`arms: ${triangles} triangles for both`);
for (const [file, size] of Object.entries(sizes))
  console.log(`  ${file}: ${kib(size)}`);
