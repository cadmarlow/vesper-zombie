// Builds what the hands bring out besides the weapons, into
// public/models/armory/: the combat knife, the fragmentation grenade, the
// bottle of the tonics and the syringe of the aid posts. Same tools as
// build-weapons.mjs (Blender models the piece, relief.py paints its maps), but
// the pieces are small: their maps are halved, what moves as one is joined by
// finish, and they may carry pictures of their own (fresh blood). The labels of
// the bottle are set by tonic-labels.mjs in typefaces of macOS.
//
//   node scripts/armory/build-gear.mjs [knife] [grenade] [tonic] [syringe] [--surface | --pack]
//
// --surface repaints the last build, --pack only encodes it again.
// GEAR_WORK and GEAR_OUT move the intermediate files and the result.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
  dedup,
  join,
  prune,
  quantize,
  meshopt,
} from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { drawLabels } from "./tonic-labels.mjs";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "../..",
);
const BLENDER =
  process.env.BLENDER ||
  path.join(ROOT, ".cache/tools/Blender.app/Contents/MacOS/Blender");
const WORK = process.env.GEAR_WORK || path.join(ROOT, ".cache/armory-build");
const OUT = process.env.GEAR_OUT || path.join(ROOT, "public/models/armory");
const NORMAL = { channels: 3, quality: 80, smartSubsample: true };
const WEAR = {
  channels: 4,
  quality: 42,
  alphaQuality: 26,
  smartSubsample: true,
};
// Sizes: desktop, then phones.
const GEAR = {
  knife: {
    normal: { ...NORMAL, sizes: [1024, 512] },
    wear: { ...WEAR, sizes: [1024, 512] },
    fresh: {
      channels: 4,
      quality: 60,
      alphaQuality: 70,
      smartSubsample: true,
      sizes: [512, 256],
    },
    "fresh-normal": { ...NORMAL, quality: 70, sizes: [512, 256] },
  },
  grenade: {
    normal: { ...NORMAL, quality: 67, sizes: [704, 352] },
    wear: { ...WEAR, quality: 24, alphaQuality: 16, sizes: [704, 352] },
  },
  tonic: {
    normal: { ...NORMAL, quality: 62, sizes: [1024, 768] },
    wear: { ...WEAR, quality: 40, alphaQuality: 40, sizes: [1024, 768] },
  },
  syringe: {
    normal: { ...NORMAL, quality: 70, sizes: [1024, 512] },
    wear: { ...WEAR, quality: 44, alphaQuality: 60, sizes: [1024, 512] },
  },
};

const args = process.argv.slice(2);
const ids = args.filter((a) => !a.startsWith("--"));
fs.mkdirSync(WORK, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });

for (const id of ids.length ? ids : Object.keys(GEAR)) {
  const built = (suffix) => path.join(WORK, `${id}${suffix}`);
  const started = Date.now();
  if (id === "tonic") await drawLabels(built("-labels.raw"));
  if (!args.includes("--pack"))
    execFileSync(
      BLENDER,
      [
        "-b",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "-t",
        process.env.GEAR_THREADS || "0",
        "--python",
        path.join(ROOT, "scripts/armory/blender/build.py"),
        "--",
        id,
        WORK,
        process.env.GEAR_SIZE || "2048",
        ...(args.includes("--surface") ? ["surface"] : []),
      ],
      { stdio: ["ignore", "ignore", "inherit"] },
    );
  const report = JSON.parse(fs.readFileSync(built(".json"), "utf8"));
  const doc = await io.read(built(".glb"));
  await doc.transform(
    // The finishes only differ by their names here: keep them apart.
    dedup({ keepUniqueNames: true }),
    // Parts that leave the piece keep a node of their own.
    join(),
    prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
    // Normals and tangents stay in 16-bit numbers like those of the weapons.
    // Under WebGPU three.js gives models of one make the same pipeline and
    // never looks at the number type: 8 bits here would garble the others.
    quantize({
      quantizePosition: 13,
      quantizeNormal: 10,
      quantizeTexcoord: 13,
    }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  await io.write(path.join(OUT, `${id}.glb`), doc);
  const files = [
    [`${id}.glb`, 0],
    [`${id}.glb`, 1],
  ];
  for (const [name, { channels, sizes, ...encode }] of Object.entries(
    GEAR[id],
  )) {
    const raw = fs.readFileSync(built(`-${name}.raw`));
    for (const [rank, size] of sizes.entries()) {
      const file = `${id}-${name}-${size}.webp`;
      await sharp(raw, {
        raw: { width: report.size, height: report.size, channels },
      })
        .resize(size, size, { kernel: "lanczos3" })
        .webp({ effort: 6, ...encode })
        .toFile(path.join(OUT, file));
      files.push([file, rank]);
    }
  }
  const kib = (rank) =>
    files
      .filter(([, r]) => r === rank)
      .map(([file]) => [file, fs.statSync(path.join(OUT, file)).size / 1024]);
  for (const [rank, device] of ["desktop", "phone"].entries()) {
    const list = kib(rank);
    console.log(
      `${id}, ${device}: ${report.total} triangles, ${Math.round(list.reduce((sum, [, k]) => sum + k, 0))} KiB (${list.map(([file, k]) => `${file} ${Math.round(k)}`).join(", ")})`,
    );
  }
  console.log(`${Math.round((Date.now() - started) / 1000)} s`);
}
