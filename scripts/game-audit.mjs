// Test-only observation of the deployed Game instance. This file is never bundled
// into the game. It changes only the isolated Playwright page, never the server.
// `gl`: hides WebGPU, for the checks that read the WebGL pipeline itself.
// On a machine without a GPU: VESPER_GL=1 hides it everywhere, VESPER_BLIND=1
// also skips the drawing, for the checks about rules and not about the image.
export async function openGameAudit(
  page,
  mode,
  { gl = !!process.env.VESPER_GL } = {},
) {
  if (gl)
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "gpu", { value: undefined }),
    );
  await page.addInitScript(() => {
    /**
     * Stands the player where a machine or a door answers, facing it, so that
     * a check does not depend on the layout. `wanted`: a kind or a site id.
     */
    window.auditStand = (wanted) => {
      const g = window.__vesper;
      const i = g.world.interactions.find(
        (i) => i.kind === wanted || i.site === wanted || i.id === wanted,
      );
      if (!i) throw new Error("No interaction " + wanted);
      const free = (x, z) =>
        !g.world.obstacles.some(
          (o) =>
            o.active !== false &&
            Math.abs(x - o.x) < o.w / 2 + 0.38 &&
            Math.abs(z - o.z) < o.d / 2 + 0.38,
        );
      for (let r = 0.8; r < 3; r += 0.2)
        for (let turn = 0; turn < 24; turn++) {
          // South first: that is the side the survivors come from.
          const a = (((turn + 1) >> 1) * (turn & 1 ? 1 : -1) * Math.PI) / 12,
            x = i.position.x + Math.sin(a) * r,
            z = i.position.z + Math.cos(a) * r;
          if (!free(x, z)) continue;
          g.player.position.set(x, 1.7, z);
          if (g.nearInteraction() !== i) continue;
          g.yaw = Math.atan2(x - i.position.x, z - i.position.z);
          g.pitch = 0;
          return true;
        }
      throw new Error("Cannot stand in front of " + wanted);
    };
  });
  // VESPER_DEV_URL: a dev server on another port (the build is instrumented
  // only through VESPER_URL).
  const url =
    process.env.VESPER_URL ||
    process.env.VESPER_DEV_URL ||
    "http://localhost:5180";
  if (process.env.VESPER_RELAY)
    await page.addInitScript((relay) => {
      const Native = window.WebSocket;
      window.WebSocket = class extends Native {
        constructor(url, protocols) {
          super(/^wss?:/.test(String(url)) ? relay : url, protocols);
        }
      };
    }, process.env.VESPER_RELAY);
  await page.goto(url);
  if (mode) await page.click("[data-mode=" + mode + "]");
  if (!process.env.VESPER_URL) return;
  await page.evaluate(async (blind) => {
    const manifest = await fetch("/.vite/manifest.json").then((r) => r.json());
    const chunk = manifest["src/game.js"]?.file;
    if (!chunk) throw new Error("Game entry missing from build manifest");
    const { Game } = await import("/" + chunk);
    const start = Game.prototype.start;
    Game.prototype.start = function (...args) {
      window.__vesper = this.debug();
      return start.apply(this, args);
    };
    if (!blind) return;
    const { loop } = Game.prototype,
      blinded = new WeakSet();
    Game.prototype.loop = function (now) {
      const { composer } = this.view;
      // Once: a check may count the pictures that would have been drawn.
      if (!blinded.has(composer)) {
        blinded.add(composer);
        composer.render = () => {};
      }
      return loop.call(this, now);
    };
  }, !!process.env.VESPER_BLIND);
}

/**
 * Waits until the game keeps time. The first seconds of a run share the machine
 * with all that is being loaded: a check that counts in seconds would measure
 * the loading.
 */
export const steady = (page) =>
  page.waitForFunction(
    () => {
      const { time } = window.__vesper,
        now = performance.now(),
        pace = (window.auditPace ||= { now, time, kept: 0 }),
        passed = (now - pace.now) / 1000;
      if (passed < 1) return false;
      const kept = time - pace.time > 0.9 * passed ? pace.kept + 1 : 0;
      window.auditPace = { now, time, kept };
      return kept >= 2;
    },
    null,
    { timeout: 60000, polling: 100 },
  );
