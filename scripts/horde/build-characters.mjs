// Builds the zombie character packs in public/models/horde/ from the
// Microsoft Rocketbox avatars (MIT licence).
//
//   node scripts/horde/build-characters.mjs [id ...] [--force] [--desktop]
//
// Per character: convert the FBX with Blender (blender-character.py), wither
// or swell the body (sculpt.mjs), cut its wounds open (wounds.mjs), lay out a
// texture atlas that favours the face (atlas.mjs), paint the dead from 3D
// texel positions (zombify.mjs), grow matted hair (hair.mjs), close what could
// be seen through from behind (lining.mjs), then write a desktop pack
// (full/lite/far, 2048x1024 atlas) and a mobile pack (lite/far, 1024x512
// atlas).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { Document, NodeIO } from "@gltf-transform/core";
import {
  ALL_EXTENSIONS,
  EXTTextureWebP,
  KHRMaterialsSpecular,
} from "@gltf-transform/extensions";
import { MeshoptSimplifier } from "meshoptimizer";
import { islands, layout } from "./atlas.mjs";
import {
  compact,
  concat,
  distance,
  pickTriangles,
  readPrimitive,
  subdivide,
  Surface,
  vertexCount,
  weld,
} from "./geometry.mjs";
import { entrails } from "./entrails.mjs";
import { growHair, zombifyHair } from "./hair.mjs";
import { lining } from "./lining.mjs";
import { encode, loadImage, resize } from "./pixels.mjs";
import { ROSTER, ROCKETBOX_REPO, STYLE } from "./roster.mjs";
import {
  anatomy,
  BODY,
  EYE_L,
  EYE_R,
  FLESH,
  GEAR,
  MOUTH,
  sculpt,
  SKIN,
} from "./sculpt.mjs";
import { rasterizeUV, triangleFrames } from "./uvraster.mjs";
import { fray } from "./rags.mjs";
import { openWound } from "./wounds.mjs";
import { zombify } from "./zombify.mjs";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "../..",
);
const CACHE = path.join(ROOT, ".cache");
const SRC = path.join(CACHE, "horde-sources/rocketbox");
const BUILD = process.env.HORDE_BUILD || path.join(CACHE, "horde-build/bodies");
const OUT = path.join(ROOT, "public/models/horde");
const BLENDER =
  process.env.BLENDER ||
  path.join(CACHE, "tools/Blender.app/Contents/MacOS/Blender");
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith("--"));

const WIDTH = 2048,
  HEIGHT = 1024;
// `budget`: KiB for the maps; the JPEG quality gives way. The relief holds at
// half the size of the colour, even in a portrait, for a quarter of the memory.
const PROFILES = {
  desktop: {
    color: 2048,
    normal: 1024,
    mask: 1024,
    hair: 1024,
    lods: ["full", "lite", "far"],
    quality: { color: 86, normal: 92 },
    budget: 1240,
  },
  mobile: {
    color: 1024,
    normal: 512,
    mask: 512,
    hair: 512,
    lods: ["lite", "far"],
    quality: { color: 82, normal: 76 },
    budget: 330,
  },
};
// Share of the triangles kept by each level: the head loses fewer.
/** Shares of the triangles kept, and how many a level may draw with its hair. */
const LODS = {
  full: { head: 1, body: 1, limit: 11000 },
  lite: { head: 0.55, body: 0.46, limit: 6000 },
  far: { head: 0.17, body: 0.2, limit: 3200 },
};

// The bones behind each hit volume of the game (see src/horde/library.js).
const VOLUMES = {
  head: ["Head", "MJaw"],
  chest: ["Spine2", "Spine1"],
  pelvis: ["Pelvis", "Spine"],
};
for (const side of ["L", "R"]) {
  VOLUMES[`thigh${side}`] = [`${side} Thigh`];
  VOLUMES[`calf${side}`] = [`${side} Calf`];
  VOLUMES[`arm${side}`] = [`${side} UpperArm`];
  VOLUMES[`forearm${side}`] = [`${side} Forearm`];
}

fs.mkdirSync(BUILD, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------------------
// Sources

async function treeFiles() {
  const file = path.join(CACHE, "horde-sources/rocketbox-tree.json");
  if (!fs.existsSync(file)) {
    const res = await fetch(
      "https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/master?recursive=1",
    );
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return JSON.parse(fs.readFileSync(file)).tree.map((e) => e.path);
}

async function download(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url);
    if (res.ok) {
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      return;
    }
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }
  throw new Error(`download failed: ${url}`);
}

async function fetchAvatar(entry, tree) {
  const prefix = `Assets/Avatars/${entry.avatar}/`;
  const name = entry.avatar.split("/").pop();
  const files = tree.filter(
    (p) =>
      p.startsWith(prefix) &&
      (p === `${prefix}Export/${name}.fbx` || /Textures\/.*\.tga$/.test(p)),
  );
  await Promise.all(
    files.map((p) =>
      download(
        `${ROCKETBOX_REPO}/${p.slice("Assets/Avatars/".length)}`,
        path.join(SRC, p.slice("Assets/Avatars/".length)),
      ),
    ),
  );
  const dir = path.join(SRC, entry.avatar);
  const textures = fs.readdirSync(path.join(dir, "Textures"));
  // Some sheets carry a variant after the channel (sm004_body_color_acu).
  const map = (sheet, channel) => {
    const wanted = new RegExp(`_${sheet}_${channel}(_[a-z0-9]+)?\\.tga$`, "i");
    const f = textures.find((t) => wanted.test(t));
    return f ? path.join(dir, "Textures", f) : null;
  };
  return { fbx: path.join(dir, "Export", `${name}.fbx`), map };
}

function convert(entry, sources) {
  const glb = path.join(BUILD, `${entry.id}.glb`);
  const json = path.join(BUILD, `${entry.id}.json`);
  const script = path.join(ROOT, "scripts/horde/blender-character.py");
  const stale =
    !fs.existsSync(glb) ||
    fs.statSync(glb).mtimeMs < fs.statSync(script).mtimeMs;
  if (args.includes("--force") || stale) {
    execFileSync(
      BLENDER,
      [
        "-b",
        "--factory-startup",
        "-t",
        "3",
        "--python",
        script,
        "--",
        sources.fbx,
        glb,
        json,
        String(entry.claw ?? 0.55),
      ],
      { stdio: ["ignore", "ignore", "inherit"] },
    );
  }
  return { glb, meta: JSON.parse(fs.readFileSync(json)) };
}

// ---------------------------------------------------------------------------
// Geometry

/** The connected pieces of a mesh as lists of vertices, largest first. */
function pieces(mesh) {
  const { group, groups } = weld(mesh);
  const parent = Int32Array.from({ length: groups }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const a = find(group[mesh.indices[t]]);
    parent[find(group[mesh.indices[t + 1]])] = a;
    parent[find(group[mesh.indices[t + 2]])] = a;
  }
  const lists = new Map();
  for (let i = 0; i < group.length; i++) {
    const root = find(group[i]);
    if (!lists.has(root)) lists.set(root, []);
    lists.get(root).push(i);
  }
  return [...lists.values()].sort((a, b) => b.length - a.length);
}

/** Take off the loose pieces that lie inside one of the boxes [min, max]. */
function shed(mesh, boxes) {
  if (!boxes.length) return mesh;
  const gone = new Uint8Array(mesh.part.length);
  for (const list of pieces(mesh))
    for (const [min, max] of boxes)
      if (
        list.every((i) =>
          [0, 1, 2].every((k) => {
            const v = mesh.positions[i * 3 + k];
            return v >= min[k] && v <= max[k];
          }),
        )
      )
        for (const i of list) gone[i] = 1;
  return pickTriangles(mesh, (t, a) => !gone[a]);
}

/**
 * Label skin, eyeballs and mouth of the head. The eyes are loose pieces; the
 * lining of the mouth hangs on the lips but has its own islands in the maps.
 */
function labelHead(head, landmarks) {
  pieces(head).forEach((list, rank) => {
    const c = [0, 1, 2].map(
      (k) =>
        list.reduce((sum, i) => sum + head.positions[i * 3 + k], 0) /
        list.length,
    );
    const from = (p) => Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
    let kind = SKIN;
    if (rank > 0) {
      if (from(landmarks.eyeL) < 0.03) kind = EYE_L;
      else if (from(landmarks.eyeR) < 0.03) kind = EYE_R;
    }
    for (const i of list) head.part[i] = kind;
  });
  const [x, y, z] = landmarks.mouth;
  const inner = (i) => {
    const [a, b, c] = head.positions.subarray(i * 3, i * 3 + 3);
    return (
      Math.abs(a - x) < 0.045 &&
      b - y > -0.02 &&
      b - y < 0.04 &&
      c - z < 0.012 &&
      c - z > -0.085
    );
  };
  const [, ...others] = islands(head, (i) => head.part[i] === SKIN).sort(
    (a, b) => b.length - a.length,
  );
  for (const list of others)
    if (list.every(inner)) for (const i of list) head.part[i] = MOUTH;
}

/** Spend `budget` triangles on the largest facets of the face. */
function refineFace(mesh, at, budget) {
  const p = mesh.positions;
  const front = [0, (at.nose[1] + at.brow[1]) / 2, at.nose[2] - 0.045];
  const facets = [];
  const size = (centre, a, b, c) => {
    if (mesh.part[a] !== SKIN) return 0;
    const d = Math.hypot(
      (centre[0] - front[0]) / 0.09,
      (centre[1] - front[1]) / 0.125,
      (centre[2] - front[2]) / 0.085,
    );
    if (d > 1) return 0;
    const u = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]),
      v = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]);
    return (
      Math.hypot(
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ) *
      (1.2 - d)
    );
  };
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const [a, b, c] = mesh.indices.subarray(t, t + 3);
    const centre = [0, 1, 2].map(
      (k) => (p[a * 3 + k] + p[b * 3 + k] + p[c * 3 + k]) / 3,
    );
    const s = size(centre, a, b, c);
    if (s > 0) facets.push(s);
  }
  // A split facet costs three triangles, and about two more around it.
  const limit = facets.sort((a, b) => b - a)[Math.floor(budget / 4.2)] ?? 0;
  return subdivide(mesh, (...facet) => size(...facet) > limit, 0.75);
}

/**
 * Seam-aware simplification. For the library 1 locks a vertex, here those that
 * several UV islands share; 2 lets a seam shrink but never open, so that a
 * wound keeps its bottom however far the body stands.
 */
function simplify(mesh, ratio, slack) {
  if (ratio >= 1) return mesh;
  const count = vertexCount(mesh);
  const { group, groups } = weld(mesh, 1e4);
  const shared = new Uint8Array(groups),
    torn = new Uint8Array(groups);
  group.forEach((g, i) => {
    shared[g]++;
    if (mesh.part[i] >= FLESH) torn[g] = 1;
  });
  const lock = Uint8Array.from(group, (g) =>
    shared[g] < 2 ? 0 : torn[g] ? 2 : slack ? 0 : 1,
  );
  // Attributes: uv (x2, strong) and normal (x3, weak).
  const attributes = new Float32Array(count * 5);
  for (let i = 0; i < count; i++) {
    attributes.set(mesh.uvs.subarray(i * 2, i * 2 + 2), i * 5);
    attributes.set(mesh.normals.subarray(i * 3, i * 3 + 3), i * 5 + 2);
  }
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(
    mesh.indices,
    mesh.positions,
    3,
    attributes,
    5,
    [2, 2, 0.4, 0.4, 0.4],
    lock,
    Math.floor((mesh.indices.length * ratio) / 3) * 3,
    0.05,
    ["Permissive"],
  );
  return compact({ ...mesh, indices });
}

/**
 * Seams that must hold resist simplification: ask for less until it fits, and
 * let them slip as a last resort (only ever needed far away).
 */
function reduce(mesh, { head, body, limit }, hair, cuts) {
  const room = limit * 3 - (hair?.indices.length || 0);
  // A wound that opens into the mouth is also seen from inside it.
  const through = (part) => cuts[part - FLESH]?.through;
  let out = null;
  for (const slack of [false, true])
    for (let keep = 1; keep > 0.75; keep *= 0.95) {
      out = thin(mesh, cuts, {
        head: head < 1 ? head * keep : 1,
        body: body * keep,
        slack,
      });
      if (out.indices.length > room) continue;
      out = lining(out, through);
      if (out.indices.length <= room) return out;
    }
  return out;
}

function thin(mesh, cuts, ratios) {
  // The bottom of a wound goes with the skin it was cut from.
  const onHead = (part) => {
    const skin = part >= FLESH ? (cuts[part - FLESH].part ?? BODY) : part;
    return skin !== BODY && skin < GEAR;
  };
  const half = (head, ratio) =>
    simplify(
      pickTriangles(mesh, (t, a) => onHead(mesh.part[a]) === head),
      ratio,
      ratios.slack,
    );
  return concat([half(false, ratios.body), half(true, ratios.head)]);
}

/**
 * Where the game aims at each part of the body: the mean vertex of the intact
 * avatar. Open wounds are much finer than the skin around them and would pull
 * the hit volumes out of the limbs.
 */
function hitVolumes(mesh, bones) {
  const centres = {};
  for (const [name, parts] of Object.entries(VOLUMES)) {
    const wanted = new Set(parts.map((part) => bones.indexOf(part)));
    const sum = [0, 0, 0];
    let count = 0;
    for (let i = 0; i < vertexCount(mesh); i++) {
      let weight = 0;
      for (let k = i * 4; k < i * 4 + 4; k++)
        if (wanted.has(mesh.joints[k])) weight += mesh.weights[k];
      if (weight < 0.6) continue;
      for (let c = 0; c < 3; c++) sum[c] += mesh.positions[i * 3 + c];
      count++;
    }
    if (count) centres[name] = sum.map((v) => +(v / count).toFixed(4));
  }
  return centres;
}

function restPositions(skin) {
  const world = {};
  const walk = (node, parent) => {
    const m = multiply(parent, node.getMatrix());
    world[node.getName().replace("Bip01 ", "")] = [m[12], m[13], m[14]];
    for (const c of node.listChildren()) walk(c, m);
  };
  const joints = skin.listJoints();
  walk(
    joints.find((j) => !joints.some((p) => p.listChildren().includes(j))),
    [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  );
  return world;
}

function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

// ---------------------------------------------------------------------------

async function buildEntry(entry, tree) {
  const started = Date.now();
  const style = {
    ...STYLE,
    ...entry.style,
    hair: { ...STYLE.hair, ...entry.style.hair },
    eye: { ...STYLE.eye, ...entry.style.eye },
  };
  const sources = await fetchAvatar(entry, tree);
  const { glb, meta } = convert(entry, sources);
  const doc = await io.read(glb);
  const skin = doc.getRoot().listSkins()[0];
  const primitives = doc
    .getRoot()
    .listNodes()
    .find((n) => n.getMesh())
    .getMesh()
    .listPrimitives();
  const primitive = (sheet) =>
    primitives.find((p) =>
      p.getMaterial()?.getName().toLowerCase().endsWith(`_${sheet}`),
    );
  const at = anatomy(meta.landmarks, restPositions(skin));

  // Shape.
  const head = readPrimitive(primitive("head"), SKIN);
  labelHead(head, meta.landmarks);
  const gear = (style.gear || []).map((sheet, i) =>
    readPrimitive(primitive(sheet), GEAR + i),
  );
  let mesh = concat([readPrimitive(primitive("body"), BODY), head, ...gear]);
  const bones = skin.listJoints().map((j) => j.getName().replace("Bip01 ", ""));
  const volumes = hitVolumes(mesh, bones);
  mesh = shed(mesh, style.shed);
  if (style.refine) mesh = refineFace(mesh, at, style.refine);
  sculpt(mesh, at, style);
  let hair = primitive("opacity")
    ? readPrimitive(primitive("opacity"), SKIN)
    : null;
  if (hair) {
    const drop = new Set(style.hair.drop.flatMap((i) => pieces(hair)[i]));
    hair = pickTriangles(hair, (t, a) => !drop.has(a));
    sculpt(hair, at, style);
  }
  let hems;
  ({ mesh, hems } = fray(mesh, at, style));
  const cuts = style.open.map((make) => make(at));
  const joints = { head: bones.indexOf("Head"), jaw: bones.indexOf("MJaw") };
  const surface = new Surface(mesh);
  cuts.forEach((wound, i) => {
    // The flesh has sunk since the landmarks were taken.
    if (!wound.flat) wound.at = surface.closest(wound.at).point;
    mesh = openWound(mesh, wound, i, style.seed, joints);
  });
  for (const wound of cuts.filter((cut) => cut.spill)) {
    mesh = concat([
      mesh,
      entrails(surface.mesh, wound, FLESH + cuts.length, style.seed),
    ]);
    cuts.push({
      kind: "bowel",
      where: wound.where,
      size: wound.size,
      texels: [288, 168],
    });
  }
  const labelled = (part) =>
    [...mesh.part.keys()].filter((i) => mesh.part[i] === part);
  const charts = [
    ...cuts.map((wound, i) => ({
      vertices: labelled(FLESH + i),
      size: wound.texels,
    })),
    ...eyeCharts(mesh, at),
  ].filter((chart) => chart.vertices.length);

  // Atlas.
  const sheet = layout(mesh, {
    body: (i) => mesh.part[i] === BODY,
    head: (i) => mesh.part[i] !== BODY,
    zoom: (list) => share(mesh, list, at),
    charts,
    face: style.face,
  });
  const map = rasterizeUV({
    width: WIDTH,
    height: HEIGHT,
    mesh,
    source: sheet.source,
  });
  const maps = {};
  for (const name of ["body", "head", ...(style.gear || [])]) {
    const [color, normal, spec] = await Promise.all(
      ["color", "normal", "specular"].map((channel) =>
        loadImage(sources.map(name, channel), 2048),
      ),
    );
    maps[name] = { color, normal, spec };
  }
  const painted = await zombify({
    map,
    frames: triangleFrames(map),
    maps,
    gear: style.gear || [],
    at,
    cuts,
    hems,
    style,
    raw: args.includes("--raw"),
  });

  const hairSheet = zombifyHair(
    await loadImage(sources.map("opacity", "color"), 512),
    style,
  );
  hair = growHair({ mesh, hair, at, style, map, layers: painted.layers });

  const levels = {},
    hairLevels = {};
  for (const [lod, ratios] of Object.entries(LODS)) {
    levels[lod] = reduce(mesh, ratios, hair[lod], cuts);
    hairLevels[lod] = hair[lod];
  }

  const report = {
    id: entry.id,
    avatar: entry.avatar,
    types: entry.types,
    packs: {},
  };
  for (const [profile, cfg] of Object.entries(PROFILES)) {
    if (profile === "mobile" && args.includes("--desktop")) continue;
    const scaled = (data, width) =>
      resize(data, WIDTH, HEIGHT, width, width / 2);
    const images = {
      mask: await encode.webp(
        await scaled(painted.mask, cfg.mask),
        cfg.mask,
        cfg.mask / 2,
        86,
        100,
      ),
      hair:
        (hair.full || hair.lite) &&
        (await encode.webp(
          await resize(
            hairSheet.data,
            hairSheet.width,
            hairSheet.height,
            cfg.hair,
            (cfg.hair * hairSheet.height) / hairSheet.width,
          ),
          cfg.hair,
          (cfg.hair * hairSheet.height) / hairSheet.width,
          82,
        )),
    };
    const color = await scaled(painted.color, cfg.color),
      normal = await scaled(painted.normal, cfg.normal);
    for (let drop = 0; drop <= 16; drop += 4) {
      const jpeg = (data, size, quality) =>
        encode.jpeg(data, size, size / 2, quality - drop, "4:4:4");
      images.color = await jpeg(color, cfg.color, cfg.quality.color);
      images.normal = await jpeg(normal, cfg.normal, cfg.quality.normal);
      const total = Object.values(images).reduce(
        (sum, v) => sum + (v?.length || 0),
        0,
      );
      if (total < cfg.budget * 1024) break;
    }
    const file = path.join(
      OUT,
      `${entry.id}${profile === "mobile" ? "-mobile" : ""}.glb`,
    );
    report.packs[profile] = await writePack(file, {
      skin,
      lods: cfg.lods,
      levels,
      hairLevels,
      images,
      meta: {
        id: entry.id,
        types: entry.types,
        landmarks: Object.fromEntries(
          ["eyeL", "eyeR", "jaw", "mouth", "nose"].map((k) => [
            k,
            painted.landmarks[k] || meta.landmarks[k],
          ]),
        ),
        height: meta.height,
        hipHeight: at.pelvis[1],
        volumes,
        wounds: painted.wounds.map((w) => ({
          p: w.p.map((v) => +v.toFixed(4)),
          r: +w.r.toFixed(4),
        })),
        profile,
      },
    });
  }
  report.seconds = (Date.now() - started) / 1000;
  report.fill = sheet.fill;
  report.shrunk = sheet.shrunk;
  // Review images (not shipped).
  for (const [name, data] of [
    ["color", painted.color],
    ["normal", painted.normal],
    ["mask", painted.mask],
  ])
    fs.writeFileSync(
      path.join(BUILD, `${entry.id}-${name}.jpg`),
      await encode.jpeg(data, WIDTH, HEIGHT, 90, "4:4:4"),
    );
  if (args.includes("--layers"))
    for (const [name, plane] of Object.entries(painted.layers)) {
      const signed = name === "cavity",
        scale = name === "height" ? 4e4 : 255;
      const data = new Uint8Array(plane.length * 4);
      plane.forEach((v, i) =>
        data.fill(
          Math.max(
            0,
            Math.min(
              255,
              signed || scale > 255 ? 128 + (v * scale) / 2 : v * 255,
            ),
          ),
          i * 4,
          i * 4 + 3,
        ),
      );
      fs.writeFileSync(
        path.join(BUILD, `${entry.id}-layer-${name}.jpg`),
        await encode.jpeg(data, WIDTH, HEIGHT, 85),
      );
    }
  return report;
}

/**
 * Room for an island of the head: the mouth needs it, and so does the slot of
 * a balaclava, where the only skin shows; a helmet does with less.
 */
function share(mesh, list, at) {
  const part = mesh.part[list[0]];
  if (part >= GEAR && part < FLESH) return 0.5;
  if (part === MOUTH) return 1.5;
  const near = (i) =>
    at.sides.some(
      (f) => distance(f.eye, mesh.positions.subarray(i * 3, i * 3 + 3)) < 0.022,
    );
  return part === SKIN && list.some(near) ? 1.7 : 1;
}

/** The front of each eyeball gets a disc of its own. */
function eyeCharts(mesh, at) {
  return [
    [EYE_L, at.left.eye],
    [EYE_R, at.right.eye],
  ].map(([part, centre]) => {
    const vertices = [];
    let radius = 0.0001;
    for (let i = 0; i < mesh.part.length; i++)
      if (mesh.part[i] === part) {
        vertices.push(i);
        radius = Math.max(
          radius,
          Math.hypot(
            mesh.positions[i * 3] - centre[0],
            mesh.positions[i * 3 + 1] - centre[1],
          ),
        );
      }
    for (const i of vertices) {
      let x = (mesh.positions[i * 3] - centre[0]) / radius,
        y = (mesh.positions[i * 3 + 1] - centre[1]) / radius;
      if (mesh.normals[i * 3 + 2] < 0.02) {
        const l = Math.hypot(x, y) || 1;
        x /= l;
        y /= l;
      }
      mesh.uvs[i * 2] = 0.5 + x * 0.47;
      mesh.uvs[i * 2 + 1] = 0.5 - y * 0.47;
    }
    return { vertices, size: [152, 152], eye: part };
  });
}

async function writePack(
  file,
  { skin, lods, levels, hairLevels, images, meta },
) {
  const doc = new Document();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const buffer = doc.createBuffer();
  const scene = doc.createScene("horde-character");
  // Joints: copy hierarchy and rest transforms.
  const joints = skin.listJoints();
  const nodes = new Map();
  const copy = (n) => {
    const node = doc
      .createNode(n.getName())
      .setTranslation(n.getTranslation())
      .setRotation(n.getRotation())
      .setScale(n.getScale());
    nodes.set(n, node);
    for (const c of n.listChildren())
      if (joints.includes(c)) node.addChild(copy(c));
    return node;
  };
  const rootJoint = joints.find(
    (j) => !joints.some((p) => p.listChildren().includes(j)),
  );
  scene.addChild(doc.createNode("Armature").addChild(copy(rootJoint)));
  const newSkin = doc
    .createSkin("horde")
    .setSkeleton(nodes.get(rootJoint))
    .setInverseBindMatrices(
      doc
        .createAccessor()
        .setType("MAT4")
        .setArray(skin.getInverseBindMatrices().getArray().slice())
        .setBuffer(buffer),
    );
  for (const j of joints) newSkin.addJoint(nodes.get(j));

  const texture = (name, bytes, mime) =>
    doc.createTexture(name).setImage(bytes).setMimeType(mime);
  const skinMaterial = doc
    .createMaterial("zombie")
    .setBaseColorTexture(texture("color", images.color, "image/jpeg"))
    .setNormalTexture(texture("normal", images.normal, "image/jpeg"))
    .setMetallicRoughnessTexture(texture("mask", images.mask, "image/webp"))
    .setMetallicFactor(0)
    .setRoughnessFactor(1);
  const hairMaterial =
    images.hair &&
    doc
      .createMaterial("hair")
      .setBaseColorTexture(texture("hair", images.hair, "image/webp"))
      .setAlphaMode("MASK")
      .setAlphaCutoff(0.42)
      .setDoubleSided(true)
      .setRoughnessFactor(0.7)
      .setMetallicFactor(0)
      // The lamp beside the lens would turn every flat card grey.
      .setExtension(
        "KHR_materials_specular",
        doc
          .createExtension(KHRMaterialsSpecular)
          .createSpecular()
          .setSpecularFactor(0.25),
      );
  const stats = {};
  const accessor = (type, array) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  // Weights and texture coordinates lie between 0 and 1: 16 bits hold them,
  // and a pack loses a fifth of its geometry.
  const unit = (type, values) =>
    values.every((v) => v >= 0 && v <= 1)
      ? accessor(
          type,
          Uint16Array.from(values, (v) => Math.round(v * 65535)),
        ).setNormalized(true)
      : accessor(type, new Float32Array(values));
  const add = (mesh, m, material) =>
    mesh.addPrimitive(
      doc
        .createPrimitive()
        .setAttribute(
          "POSITION",
          accessor("VEC3", new Float32Array(m.positions)),
        )
        .setAttribute("NORMAL", accessor("VEC3", new Float32Array(m.normals)))
        .setAttribute("TEXCOORD_0", unit("VEC2", m.uvs))
        .setAttribute("JOINTS_0", accessor("VEC4", new Uint8Array(m.joints)))
        .setAttribute("WEIGHTS_0", unit("VEC4", m.weights))
        .setIndices(accessor("SCALAR", new Uint16Array(m.indices)))
        .setMaterial(material),
    );
  for (const lod of lods) {
    const mesh = doc.createMesh(`body-${lod}`);
    add(mesh, levels[lod], skinMaterial);
    stats[lod] = levels[lod].indices.length / 3;
    if (hairMaterial && hairLevels[lod]?.indices.length) {
      add(mesh, hairLevels[lod], hairMaterial);
      stats[lod] += hairLevels[lod].indices.length / 3;
    }
    scene.addChild(
      doc
        .createNode(`body-${lod}`)
        .setMesh(mesh)
        .setSkin(newSkin)
        .setExtras({ vesperDetail: lod }),
    );
  }
  doc.getRoot().setExtras({ vesperHorde: meta });
  // The running game may be loading this pack: replace it in one step.
  fs.writeFileSync(`${file}.tmp`, await io.writeBinary(doc));
  fs.renameSync(`${file}.tmp`, file);
  stats.bytes = fs.statSync(file).size;
  stats.images = Object.fromEntries(
    Object.entries(images).map(([k, v]) => [k, v ? v.length : 0]),
  );
  return stats;
}

// ---------------------------------------------------------------------------

await MeshoptSimplifier.ready;
const tree = await treeFiles();
for (const entry of ROSTER.filter((e) => !only.length || only.includes(e.id))) {
  const report = await buildEntry(entry, tree);
  const packs = Object.entries(report.packs).map(
    ([profile, s]) =>
      `${profile} ${(s.bytes / 1024).toFixed(0)} KiB (${Object.entries(s.images)
        .map(([k, v]) => `${k} ${(v / 1024).toFixed(0)}`)
        .join(", ")}) ${["full", "lite", "far"]
        .filter((k) => s[k])
        .map((k) => `${k} ${s[k]}`)
        .join(" ")}`,
  );
  console.log(
    `${entry.id} ${report.seconds.toFixed(1)}s, atlas ${(report.fill * 100).toFixed(0)}%`,
    report.shrunk.length ? `shrunk ${report.shrunk}` : "",
    `\n  ${packs.join("\n  ")}`,
  );
}
