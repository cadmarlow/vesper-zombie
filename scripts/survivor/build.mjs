// Builds the teammate of co-op games, public/models/survivor.glb:
//
//   node scripts/survivor/build.mjs [--force] [--maps folder]
//
// Body: the police avatar of the Microsoft Rocketbox library (MIT licence),
// converted and equipped by convert.py. Its five sheets go into one atlas, its
// markings and bare fingers are painted out, and the night is painted on it.
// Motion: walks and runs captured at Carnegie Mellon, through the tools of the
// horde but without an injury; the rest from the Quaternius Universal Animation
// Library 1 and 2 (CC0). The arms and the aim belong to the game.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import * as T from "three";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";
import { buildGait, gaitClip } from "../horde/gaits.mjs";
import { concat, readPrimitive } from "../horde/geometry.mjs";
import { posture } from "../horde/impair.mjs";
import { createNoise, mix, smoothstep } from "../horde/noise.mjs";
import {
  encode,
  LINEAR,
  loadImage,
  luma,
  padIslands,
  resize,
  toSrgb,
} from "../horde/pixels.mjs";
import {
  gltfSource,
  readGLTFClips,
  readTargetSkeleton,
  retarget,
} from "../horde/retarget.mjs";
import { UAL_MAP, UE_MAP } from "../horde/sources.mjs";
import { rasterizeUV } from "../horde/uvraster.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname),
  ROOT = path.resolve(HERE, "../.."),
  CACHE = path.join(ROOT, ".cache"),
  SOURCES = path.join(CACHE, "horde-sources"),
  AVATAR = path.join(SOURCES, "rocketbox/Professions/Police_Male_02"),
  BUILD = path.join(CACHE, "survivor-build"),
  OUT = path.join(ROOT, "public/models/survivor.glb");
const BLENDER =
  process.env.BLENDER ||
  path.join(CACHE, "tools/Blender.app/Contents/MacOS/Blender");
const args = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

// ---------------------------------------------------------------------------
// The atlas. `at`: x, y, width, height in texels. `v`: how much of the height
// of the sheet holds anything. A tile without a sheet is one plain matter.

const WIDTH = 2048,
  HEIGHT = 1024;
const TILES = {
  body: { at: [0, 0, 1024, 1024], v: 1 },
  helmet: { at: [1024, 0, 512, 512], v: 1 },
  equipment: { at: [1536, 0, 512, 318], v: 0.62 },
  pistol: { at: [1536, 320, 192, 192], v: 1 },
  head: { at: [1024, 512, 1024, 512], v: 0.53 },
  metal: { at: [1728, 320, 96, 96], tone: 0.035, rough: 0.42, metal: 0.8 },
  polymer: { at: [1824, 320, 96, 96], tone: 0.018, rough: 0.62, metal: 0 },
  glass: { at: [1920, 320, 96, 96], tone: 0.004, rough: 0.08, metal: 0 },
};
/** Drawn on their own: they glow, or carry the colour of their owner. */
const OWN = ["signal", "band", "lens", "led"];

function body() {
  const glb = path.join(BUILD, "body.glb"),
    json = path.join(BUILD, "body.json"),
    script = path.join(HERE, "convert.py");
  fs.mkdirSync(BUILD, { recursive: true });
  if (
    args.includes("--force") ||
    !fs.existsSync(glb) ||
    fs.statSync(glb).mtimeMs < fs.statSync(script).mtimeMs
  )
    execFileSync(
      BLENDER,
      [
        "-b",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "--python",
        script,
        "--",
        path.join(AVATAR, "Export/Police_Male_02.fbx"),
        glb,
        json,
      ],
      { stdio: ["ignore", "ignore", "inherit"] },
    );
  return { glb, meta: JSON.parse(fs.readFileSync(json)) };
}

/** Linear colour, tangent-space normal, and gloss of the photographed sheets. */
async function compose() {
  const count = WIDTH * HEIGHT,
    color = new Float32Array(count * 3),
    normal = new Float32Array(count * 3),
    gloss = new Float32Array(count);
  const grain = createNoise(77);
  for (const [name, { at, v, tone, rough }] of Object.entries(TILES)) {
    const [x0, y0, w, h] = at;
    const sheet = async (channel) => {
      const file = path.join(AVATAR, `Textures/m158_${name}_${channel}.tga`);
      const { data, size } = await loadImage(file, 2048);
      const rows = Math.round(size * v);
      return resize(data.subarray(0, rows * size * 4), size, rows, w, h);
    };
    const [c, n, s] = v
      ? await Promise.all(["color", "normal", "specular"].map(sheet))
      : [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const from = (y * w + x) * 4,
          to = (y0 + y) * WIDTH + x0 + x;
        if (!v) {
          const speck = grain.noise(x * 0.61, y * 0.61, 3);
          color.fill(tone * (1 + speck * 0.5), to * 3, to * 3 + 3);
          normal.set([speck * 0.05, 0, 1], to * 3);
          gloss[to] = rough;
          continue;
        }
        for (let k = 0; k < 3; k++) {
          color[to * 3 + k] = LINEAR[c[from + k]];
          normal[to * 3 + k] = n[from + k] / 127.5 - 1;
        }
        gloss[to] = (s[from] + s[from + 1] + s[from + 2]) / 765;
      }
  }
  return { color, normal, gloss };
}

const tileAt = (x, y) =>
  Object.keys(TILES).find((name) => {
    const [x0, y0, w, h] = TILES[name].at;
    return x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
  });

/** How yellow a texel is: the letters on the vest. */
const lettering = (r, g, b) =>
  smoothstep(1.5, 2.6, r / (b + 0.004)) * smoothstep(1.3, 2, g / (b + 0.004));
/** How much of a texel is bare skin. */
const skin = (r, g, b) =>
  smoothstep(1.25, 1.6, r / (g + 0.004)) * smoothstep(0.05, 0.12, r - b * 0.6);

const MUD = [0.058, 0.044, 0.03],
  ASH = [0.12, 0.112, 0.1],
  BLOOD = [0.033, 0.0042, 0.0021];

/**
 * A night out there: mud from the boots up and on the knees, ash on the
 * shoulders, and the blood of the others down the arms and the chest.
 */
function paint(sheets, map) {
  const { color, normal, gloss } = sheets,
    count = WIDTH * HEIGHT;
  const planes = Array.from({ length: 8 }, () => new Float32Array(count)),
    [R, G, B, X, Y, Z, Q, M] = planes;
  const n = createNoise(1313);
  for (let o = 0; o < count; o++) {
    const tile = tileAt(o % WIDTH, Math.floor(o / WIDTH));
    if (!tile) continue;
    let [r, g, b] = color.subarray(o * 3, o * 3 + 3);
    const { rough: plain, metal: plate = 0 } = TILES[tile];
    let rough = plain ?? mix(0.93, 0.34, smoothstep(0.05, 0.55, gloss[o])),
      metal = plain
        ? plate
        : tile === "helmet"
          ? 0
          : smoothstep(0.3, 0.6, gloss[o]) * 0.8;
    const tint = ([a, c, d], k) => {
      r = mix(r, a, k);
      g = mix(g, c, k);
      b = mix(b, d, k);
    };
    const light = luma(r, g, b);
    if (tile === "body") {
      tint([0.0125, 0.0125, 0.012], lettering(r, g, b));
      // Full gloves: the folds of the fingers stay, their skin goes.
      const bare = skin(r, g, b);
      const leather = 0.012 + light * 0.055;
      tint([leather * 1.04, leather, leather * 0.96], bare);
      rough = mix(rough, 0.68, bare);
    } else if (tile === "helmet") {
      // Paint worn to a dull shine; the goggles are the only clean surface.
      rough = gloss[o] > 0.4 ? 0.07 : 0.6;
      if (gloss[o] > 0.4) tint([0.004, 0.005, 0.006], 0.85);
    } else if (tile === "head") {
      const u = (o % WIDTH) - TILES.head.at[0],
        v = Math.floor(o / WIDTH) - TILES.head.at[1];
      const eye = u > 410 && u < 610 && v < 116;
      const bare = skin(r, g, b);
      if (eye) rough = 0.16;
      else {
        // White stitches would shine at the back of the neck.
        const thread = (1 - bare) * smoothstep(0.06, 0.2, light);
        tint([0.02, 0.02, 0.02], thread);
        // What little shows of the face is smeared black.
        const smear = 0.5 + 0.3 * n.fbm(u * 0.03, v * 0.03, 7);
        tint([r * 0.26, g * 0.24, b * 0.24], bare * smear);
        rough = mix(rough, 0.6, bare);
      }
    }
    if (map.tri[o] >= 0 && !(tile === "head" && rough < 0.2)) {
      const [x, y, z] = map.position.subarray(o * 3, o * 3 + 3),
        up = map.normal[o * 3 + 1];
      const broad = n.fbm(x * 5, y * 5, z * 5, 4),
        fine = n.fbm(x * 31, y * 31, z * 31, 3);
      const knee =
        smoothstep(0.13, 0.05, Math.hypot(y - 0.52, Math.min(0, z - 0.03))) *
        (z > 0 ? 1 : 0.2);
      const mud = smoothstep(
        0.42,
        0.78,
        smoothstep(0.62, 0.02, y) * 0.85 +
          knee * 0.55 +
          broad * 0.7 +
          fine * 0.3,
      );
      tint(MUD, mud * 0.82);
      rough = mix(rough, 0.95, mud);
      metal *= 1 - mud;
      const ash =
        smoothstep(0.35, 1, up) * smoothstep(-0.15, 0.5, fine + broad);
      tint(ASH, ash * 0.3 * (gloss[o] > 0.4 ? 0.25 : 1));
      // Splashes: dense on the forearms and gloves, thin on the chest.
      const arm = smoothstep(0.42, 0.62, Math.abs(x)),
        chest =
          smoothstep(0.02, 0.1, z) * smoothstep(0.32, 0.1, Math.abs(y - 1.25));
      const splash =
        n.fbm(x * 14 + 5, y * 14, z * 14, 4) +
        0.35 * n.fbm(x * 60, y * 60 + 9, z * 60, 2);
      const blood =
        smoothstep(0.3, 0.38, splash + arm * 0.24 + chest * 0.1 - 0.06) *
        (0.25 + 0.75 * Math.max(arm, chest));
      if (tile !== "head") {
        tint(BLOOD, blood * 0.9);
        rough = mix(rough, 0.95, blood);
        metal *= 1 - blood;
      }
    }
    [R[o], G[o], B[o]] = [r, g, b];
    [X[o], Y[o], Z[o]] = normal.subarray(o * 3, o * 3 + 3);
    [Q[o], M[o]] = [rough, metal];
  }
  const covered = new Uint8Array(count);
  for (let o = 0; o < count; o++) covered[o] = map.tri[o] >= 0 ? 1 : 0;
  padIslands(planes, covered, WIDTH, HEIGHT);
  const bytes = (fill) => {
    const out = new Uint8Array(count * 4).fill(255);
    for (let o = 0; o < count; o++)
      fill(o).forEach((v, k) => {
        out[o * 4 + k] = Math.max(0, Math.min(255, Math.round(v * 255)));
      });
    return out;
  };
  return {
    color: bytes((o) => [toSrgb(R[o]), toSrgb(G[o]), toSrgb(B[o])]),
    normal: bytes((o) => {
      const l = Math.hypot(X[o], Y[o], Z[o]) || 1;
      return [X[o], Y[o], Z[o]].map((v) => (v / l) * 0.5 + 0.5);
    }),
    mask: bytes((o) => [1, Q[o], M[o]]),
  };
}

// ---------------------------------------------------------------------------
// Motion

/** Somebody fit, a weapon at the shoulder: see scripts/horde/gaits.mjs. */
const carried = (waist, neck) => (t) =>
  posture(t, () => ({ waist: [waist, 0, 0], neck: [neck, 0, 0] }));
const WALK = { from: ["132_18", 0, 3.4], loop: [0.8, 1.4] };
const GAITS = {
  Walk: { ...WALK, speed: 1.75, pose: carried(0.08, -0.06) },
  // The same steps on bent knees, the trunk over them.
  Sneak: { ...WALK, speed: 1.8, drop: 0.23, pose: carried(0.34, -0.26) },
  Jog: {
    from: ["35_18", 0, 1.46],
    loop: [0.5, 1.1],
    contact: { least: 0.05 },
    speed: 3.5,
    width: 0.13,
    pose: carried(0.1, -0.1),
  },
  Sprint: {
    from: ["104_37", 0, 1.25],
    loop: [0.5, 1.1],
    reach: 1.2,
    speed: 6.6,
    width: 0.12,
    pose: carried(0.14, -0.14),
  },
};
const CLIPS = {
  Idle: { library: 1, clip: "Pistol_Idle_Loop", loop: true },
  Crouch: { library: 1, clip: "Crouch_Idle_Loop", loop: true },
  Kneel: { library: 1, clip: "Fixing_Kneeling", loop: true },
  Fall: { library: 1, clip: "Death01" },
  Rise: { library: 2, clip: "LayToIdle" },
};
const LIBRARIES = {
  1: {
    file: "quaternius/ual1/Animation Library[Standard]/Godot/AnimationLibrary_Godot_Standard.glb",
    map: UAL_MAP,
  },
  2: {
    file: "quaternius/ual2/Universal Animation Library 2 [Standard]/Unreal-Godot/UAL2_Standard.glb",
    map: UE_MAP,
  },
};

/** The same loop, from the moment the left foot lands. */
function fromLeft({ frames, feet, ...motion }) {
  const n = frames.length - 1,
    k = Math.round(feet[0][0][0] * n) % n;
  const ring = [...frames.slice(k, n), ...frames.slice(0, k)];
  return {
    ...motion,
    frames: [...ring, ring[0]],
    feet: feet.map((list) => {
      if (list.length !== 1) throw new Error("One stride per loop, please");
      const from = k && list === feet[0] ? 0 : (list[0][0] - k / n + 1) % 1;
      return [+from.toFixed(4), +(from + list[0][1] - list[0][0]).toFixed(4)];
    }),
  };
}

async function motions(target) {
  const libraries = {};
  for (const [id, { file, map }] of Object.entries(LIBRARIES))
    libraries[id] = {
      map,
      clips: await readGLTFClips(path.join(SOURCES, file)),
    };
  const captured = Object.entries(GAITS).map(([name, recipe]) => {
    const motion = fromLeft(
      gaitClip(
        target,
        buildGait(target, name, SOURCES, { uneven: 0, balance: 0, ...recipe }),
      ),
    );
    const { speed, feet } = motion;
    return { name, motion, info: { speed: +speed.toFixed(3), feet } };
  });
  const drawn = Object.entries(CLIPS).map(([name, { library, clip, loop }]) => {
    const { map, clips } = libraries[library];
    const source = gltfSource(clips, clip, 30, "A_TPose");
    return { name, motion: retarget(target, source, map), info: { loop } };
  });
  return [...captured, ...drawn];
}

// ---------------------------------------------------------------------------

const { glb, meta } = body();
const doc = await io.read(glb);
const root = doc.getRoot(),
  buffer = root.listBuffers()[0],
  skeleton = root.listSkins()[0];
const holder = root.listNodes().find((node) => node.getMesh());
const drawn = {},
  tiled = [];
for (const primitive of holder.getMesh().listPrimitives()) {
  const slot = primitive.getMaterial().getName().replace("m158_", "");
  const mesh = readPrimitive(
    primitive,
    Math.max(0, Object.keys(TILES).indexOf(slot)),
  );
  mesh.face = {};
  if (OWN.includes(slot)) {
    drawn[slot] = mesh;
    continue;
  }
  const { at, v = 1 } = TILES[slot];
  // Half a texel inside, or the neighbour bleeds through the filter.
  for (let i = 0; i < mesh.uvs.length; i += 2) {
    const u = Math.min(1, Math.max(0, mesh.uvs[i])),
      w = Math.min(1, Math.max(0, mesh.uvs[i + 1] / v));
    mesh.uvs[i] = (at[0] + 1 + u * (at[2] - 2)) / WIDTH;
    mesh.uvs[i + 1] = (at[1] + 1 + w * (at[3] - 2)) / HEIGHT;
  }
  tiled.push(mesh);
}
drawn.survivor = concat(tiled);

const map = rasterizeUV({
  width: WIDTH,
  height: HEIGHT,
  mesh: drawn.survivor,
  source: drawn.survivor.uvs,
});
const maps = paint(await compose(), map);
const half = async (data) => resize(data, WIDTH, HEIGHT, WIDTH / 2, HEIGHT / 2);
const images = {
  color: await encode.jpeg(maps.color, WIDTH, HEIGHT, 84, "4:4:4"),
  normal: await encode.jpeg(
    await half(maps.normal),
    WIDTH / 2,
    HEIGHT / 2,
    90,
    "4:4:4",
  ),
  mask: await encode.webp(
    await half(maps.mask),
    WIDTH / 2,
    HEIGHT / 2,
    84,
    100,
  ),
};
const review = args.indexOf("--maps");
if (review >= 0)
  for (const [name, data] of Object.entries(maps))
    fs.writeFileSync(
      path.join(args[review + 1], `survivor-${name}.jpg`),
      await encode.jpeg(data, WIDTH, HEIGHT, 90, "4:4:4"),
    );

doc.createExtension(EXTTextureWebP).setRequired(true);
const texture = (name, mime) =>
  doc.createTexture(name).setImage(images[name]).setMimeType(mime);
const materials = {
  survivor: doc
    .createMaterial("survivor")
    .setBaseColorTexture(texture("color", "image/jpeg"))
    .setNormalTexture(texture("normal", "image/jpeg"))
    .setMetallicRoughnessTexture(texture("mask", "image/webp"))
    .setMetallicFactor(1)
    .setRoughnessFactor(1),
};
for (const slot of OWN)
  materials[slot] = doc
    .createMaterial(slot)
    .setMetallicFactor(0)
    .setRoughnessFactor(0.6);
const accessor = (type, array, normalized = false) =>
  doc
    .createAccessor()
    .setType(type)
    .setArray(array)
    .setNormalized(normalized)
    .setBuffer(buffer);
const unit = (type, values) =>
  accessor(
    type,
    Uint16Array.from(values, (v) => Math.round(v * 65535)),
    true,
  );
const scene = root.listScenes()[0];
for (const [slot, mesh] of Object.entries(drawn)) {
  const primitive = doc
    .createPrimitive()
    .setAttribute("POSITION", accessor("VEC3", mesh.positions))
    .setAttribute("NORMAL", accessor("VEC3", mesh.normals))
    .setAttribute("JOINTS_0", accessor("VEC4", mesh.joints))
    .setAttribute("WEIGHTS_0", unit("VEC4", mesh.weights))
    .setIndices(accessor("SCALAR", Uint16Array.from(mesh.indices)))
    .setMaterial(materials[slot]);
  if (slot === "survivor")
    primitive.setAttribute("TEXCOORD_0", unit("VEC2", mesh.uvs));
  scene.addChild(
    doc
      .createNode(slot)
      .setMesh(doc.createMesh(slot).addPrimitive(primitive))
      .setSkin(skeleton),
  );
}
holder.dispose();

const target = await readTargetSkeleton(glb);
const nodes = new Map(
  skeleton.listJoints().map((node) => [node.getName(), node]),
);
const clips = {};
for (const { name, motion, info } of await motions(target)) {
  const animation = doc.createAnimation(name);
  const times = accessor(
    "SCALAR",
    Float32Array.from(motion.frames, (_, i) => i / motion.fps),
  );
  const channel = (node, way, type, values, normalized) => {
    const sampler = doc
      .createAnimationSampler()
      .setInput(times)
      .setOutput(accessor(type, values, normalized));
    animation
      .addSampler(sampler)
      .addChannel(
        doc
          .createAnimationChannel()
          .setTargetNode(nodes.get(node))
          .setTargetPath(way)
          .setSampler(sampler),
      );
  };
  for (const joint of target.joints) {
    const last = new T.Quaternion();
    const values = motion.frames.flatMap(({ rotations }) => {
      const q = rotations.get(joint.name).clone().normalize();
      if (q.dot(last) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      last.copy(q);
      return q.toArray();
    });
    channel(
      joint.name,
      "rotation",
      "VEC4",
      Int16Array.from(values, (v) => Math.round(v * 32767)),
      true,
    );
  }
  channel(
    motion.rootName,
    "translation",
    "VEC3",
    Float32Array.from(motion.frames.flatMap(({ root }) => root.toArray())),
  );
  clips[name] = info;
}
root.setExtras({ survivor: { ...meta, clips } });
await doc.transform(prune({ keepLeaves: true, keepExtras: true }));
fs.writeFileSync(`${OUT}.tmp`, await io.writeBinary(doc));
fs.renameSync(`${OUT}.tmp`, OUT);
console.log(
  `survivor.glb ${(fs.statSync(OUT).size / 1024).toFixed(0)} KiB (${Object.entries(
    images,
  )
    .map(([name, data]) => `${name} ${(data.length / 1024).toFixed(0)}`)
    .join(", ")}), ${meta.triangles} triangles`,
);
console.log(
  Object.entries(clips)
    .map(([name, { speed }]) => `${name}${speed ? ` ${speed} m/s` : ""}`)
    .join(", "),
);
