import { defineConfig } from "vite";
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { RELEASES } from "./src/content/changelog.js";
const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url)),
);
const build = process.env.VERCEL_GIT_COMMIT_SHA || `local-${Date.now()}`;
// The newest notes travel with the version so an open game can announce
// what an update brings before reloading.
const notes = RELEASES.find((r) => r.version === version);
const release = JSON.stringify({
  version,
  build,
  ...(notes && { title: notes.title, highlights: notes.highlights }),
});
let models;
export default defineConfig({
  // Keep Vesper separate from other local games using Vite's default port.
  server: { port: 5180, strictPort: true },
  // Local audit worktrees can contain different Three.js versions. Only scan
  // this app and the horde labs, never archived HTML under artifacts/.
  optimizeDeps: {
    include: ["three/webgpu", "three/tsl"],
    entries: [
      "index.html",
      "scripts/horde/lab.html",
      "scripts/horde/live.html",
    ],
  },
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __BUILD_ID__: JSON.stringify(build),
  },
  plugins: [
    {
      name: "release-version",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "version.json",
          source: release,
        });
      },
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.split("?")[0] !== "/version.json") return next();
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(release);
        });
      },
    },
    {
      // A static host sends models as they are: src/model-file.js unpacks them.
      name: "packed-models",
      apply: "build",
      configResolved({ root, build }) {
        models = resolve(root, build.outDir, "models");
      },
      closeBundle() {
        for (const name of globSync("**/*.glb", { cwd: models })) {
          const file = join(models, name);
          writeFileSync(file, gzipSync(readFileSync(file), { level: 9 }));
        }
      },
    },
  ],
  build: {
    manifest: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Keep the shared math and scene classes out of the optional WebGPU download.
          includeDependenciesRecursively: false,
          groups: [
            {
              name: "three-webgpu",
              test: /node_modules\/three\/build\/three\.(webgpu|tsl)/,
            },
            {
              name: "three-core",
              test: /node_modules\/three\/build\/three\.core/,
            },
            {
              name: "three-webgl",
              test: /node_modules\/three\/build\/three\.module/,
            },
            { name: "three-effects", test: /node_modules\/three\/examples/ },
          ],
        },
      },
    },
  },
});
