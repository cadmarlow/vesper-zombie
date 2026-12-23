// Builds public/models/armory/: the first-person weapons. Each weapon is
// modelled by a Blender script (scripts/armory/blender/weapon_<id>.py) out of
// filleted profiles, lathes and exact booleans. Its edges stay sharp: Cycles
// rounds them in a normal map, where relief.py also presses engravings,
// checkering, tool marks, dents and scratches; the wear map holds occlusion,
// bare metal, dirt and tone. The GLB is then deduplicated, quantized and
// meshopt-compressed. Needs Blender 4.5 LTS: .cache/tools/Blender.app or
// BLENDER=/path/to/Blender.
//
//   node scripts/armory/build-weapons.mjs [id ...] [--surface | --pack]
//
// --surface repaints the last build, --pack only encodes it again.
// WEAPONS_WORK and WEAPONS_OUT move the intermediate files and the result.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, quantize, meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "../..",
);
const BLENDER =
  process.env.BLENDER ||
  path.join(ROOT, ".cache/tools/Blender.app/Contents/MacOS/Blender");
const BUILD =
  process.env.WEAPONS_WORK || path.join(ROOT, ".cache/armory-build");
const OUT = process.env.WEAPONS_OUT || path.join(ROOT, "public/models/armory");
const WEAPON_IDS = [
  "vigil",
  "spectre",
  "marauder",
  "requiem",
  "longinus",
  "eclipse",
];
// The large maps serve desktops, the small ones phones.
const MAPS = {
  normal: {
    channels: 3,
    sizes: [2048, 1024],
    encode: { quality: 82, smartSubsample: true },
  },
  wear: {
    channels: 4,
    sizes: [2048, 1024],
    encode: { quality: 76, alphaQuality: 70, smartSubsample: true },
  },
};

const args = process.argv.slice(2);
const only = args.includes("--pack"),
  repaint = args.includes("--surface");
const ids = args.filter((a) => !a.startsWith("--"));
const targets = ids.length ? ids : WEAPON_IDS;
fs.mkdirSync(BUILD, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });

const reports = {};
for (const id of targets) {
  const built = (suffix) => path.join(BUILD, `${id}${suffix}`);
  const started = Date.now();
  if (!only)
    execFileSync(
      BLENDER,
      [
        "-b",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "-t",
        process.env.WEAPONS_THREADS || "0",
        "--python",
        path.join(ROOT, "scripts/armory/blender/build.py"),
        "--",
        id,
        BUILD,
        process.env.WEAPONS_SIZE || "2048",
        ...(repaint ? ["surface"] : []),
      ],
      { stdio: ["ignore", "ignore", "inherit"] },
    );
  const report = JSON.parse(fs.readFileSync(built(".json"), "utf8"));
  const doc = await io.read(built(".glb"));
  await doc.transform(
    dedup({ keepUniqueNames: true }),
    prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
    quantize({
      quantizePosition: 16,
      quantizeNormal: 10,
      quantizeTexcoord: 14,
      quantizeColor: 8,
      quantizeGeneric: 12,
    }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  const files = { [`${id}.glb`]: 0 };
  await io.write(path.join(OUT, `${id}.glb`), doc);
  for (const [name, { channels, sizes, encode }] of Object.entries(MAPS)) {
    const raw = fs.readFileSync(built(`-${name}.raw`));
    const source = { width: report.size, height: report.size, channels };
    for (const size of sizes) {
      const file = `${id}-${name}-${size}.webp`;
      await sharp(raw, { raw: source })
        .resize(size, size, { kernel: "lanczos3" })
        .webp({ effort: 5, ...encode })
        .toFile(path.join(OUT, file));
      files[file] = 0;
    }
  }
  for (const file of Object.keys(files))
    files[file] = fs.statSync(path.join(OUT, file)).size;
  reports[id] = { triangles: report.total, bytes: files[`${id}.glb`] };
  const kib = (test) =>
    Math.round(
      Object.entries(files)
        .filter(([file]) => test(file))
        .reduce((sum, [, size]) => sum + size, 0) / 1024,
    );
  console.log(
    `${id}: ${report.total} triangles, desktop ${kib((f) => /glb|2048/.test(f))} KiB, phone ${kib((f) => /glb|1024/.test(f))} KiB, ${Math.round((Date.now() - started) / 1000)} s`,
  );
  console.log(
    Object.entries(files)
      .map(([file, size]) => `  ${file} ${Math.round(size / 1024)}`)
      .join("\n"),
  );
}
const manifestPath = path.join(OUT, "manifest.json");
const manifest = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
  : { version: 1, weapons: {} };
for (const [id, report] of Object.entries(reports))
  manifest.weapons[id] = report;
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + "\n");
