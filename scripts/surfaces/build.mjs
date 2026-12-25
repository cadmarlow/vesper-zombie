// Builds the site's surface library: seamless PBR sets modelled from height
// fields and material masks, dressed with detail taken from the CC0 scans, and
// the atlas of marks (blood, decay, writing) laid over them.
//
//   node scripts/surfaces/build.mjs [name…] [--draft] [--out folder]
//
// Without a name, builds every set, then the two atlases: `decals`, the marks
// of the place, and `holes`, what rounds leave in it.
// `--draft` works at half the resolution and writes only the large size. A set
// covers a real size (see `metres` in its recipe) and ships as
// <name>-{color,normal,arm}-<size>.webp. An atlas comes with the table of its
// cells, src/content/<name>.js. A set with a `relief` also leaves its heights
// beside the Blender scripts that give it a body.
import fs from "node:fs";
import path from "node:path";
import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from "node:worker_threads";
import { save, saveRelief } from "./bake.mjs";
import { buildDecals, buildHoles } from "./decals/atlas.mjs";
import { TEXTURES } from "./scan.mjs";
import { Sheet } from "./sheet.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname),
  ATLASES = { decals: buildDecals, holes: buildHoles };

async function build(name, { draft, out }) {
  const start = performance.now();
  if (ATLASES[name]) {
    const table =
      out === TEXTURES
        ? path.resolve(HERE, `../../src/content/${name}.js`)
        : path.join(out, `${name}.js`);
    const report = await ATLASES[name]({
      out: path.join(out, "decals"),
      table,
    });
    return `${report}  (${((performance.now() - start) / 1000).toFixed(1)} s)`;
  }
  const recipe = await import(`./sets/${name}.mjs`);
  const size = recipe.size ?? 1024;
  // Authored at twice the delivered size: thin cracks stay clean once shrunk.
  const s = new Sheet(draft ? size : size * 2, recipe.metres);
  const layers = await recipe.default(s);
  const sizes = draft ? [size] : [size, size / 2];
  const report = await save(s, name, layers, { out, sizes });
  if (recipe.relief && !draft)
    await saveRelief(s, layers.height, {
      ...recipe.relief,
      file: path.resolve(HERE, recipe.relief.file),
    });
  return `${name}: ${report}  (${((performance.now() - start) / 1000).toFixed(1)} s)`;
}

if (isMainThread) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--out");
  const out = at < 0 ? TEXTURES : path.resolve(args.splice(at, 2)[1]);
  const draft = args.includes("--draft");
  const names = args.filter((a) => !a.startsWith("--"));
  const queue = names.length
    ? names
    : [
        ...fs
          .readdirSync(path.join(HERE, "sets"))
          .map((f) => path.basename(f, ".mjs")),
        ...Object.keys(ATLASES),
      ];
  if (queue.length === 1) console.log(await build(queue[0], { draft, out }));
  else
    await Promise.all(
      Array.from({ length: Math.min(3, queue.length) }, async () => {
        while (queue.length) {
          const name = queue.shift();
          await new Promise((resolve, reject) => {
            const worker = new Worker(new URL(import.meta.url), {
              workerData: { name, draft, out },
            });
            worker.on("message", (line) => console.log(line));
            worker.on("error", reject);
            worker.on("exit", resolve);
          });
        }
      }),
    );
} else parentPort.postMessage(await build(workerData.name, workerData));
