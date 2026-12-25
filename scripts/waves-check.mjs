import { chromiumOptions } from "./browser.mjs";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { openGameAudit } from "./game-audit.mjs";
import { rng, inside, canStand } from "../src/logic.js";
import { ENEMIES } from "../src/config.js";
const browser = await chromium.launch({
  headless: true,
  ...chromiumOptions,
  args: ["--enable-webgl", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }),
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
  else if (message.text().startsWith("WAVES ")) console.log(message.text());
});
try {
  await openGameAudit(page, "abbey");
  if (process.env.VESPER_WAVE_MAP)
    await page.evaluate((map) => {
      window.__waveMap = map;
    }, process.env.VESPER_WAVE_MAP);
  // Keep the test oracle independent of the bundled navigation under test: it
  // looks at every obstacle, not at the ones filed near a point.
  await page.addScriptTag({
    content: `window.__waveOracle = (() => { const near = (obstacles) => obstacles; ${rng.toString()} ${inside.toString()} ${canStand.toString()} return { rng, canStand, radii: ${JSON.stringify(Object.fromEntries(Object.entries(ENEMIES).map(([k, v]) => [k, v.radius || 0.36])))} }; })();`,
  });
  await page.click("#play-button");
  await page.waitForFunction(() => window.__vesper?.state === "playing", null, {
    timeout: 90000,
  });
  const reports = await page.evaluate(async () => {
    const g = window.__vesper;
    g.emit = () => {};
    g.sound.setVolume(0);
    const { rng, canStand, radii } = window.__waveOracle;
    const reports = [],
      originalRandom = Math.random;
    try {
      const scenarios = [
        [0, 28],
        [-16.5, 27],
        [16.5, 27],
        [0, 16],
        [3.2, 1, "portal"],
        [-22, 0, "portal", "ossuary"],
        [12.5, 5, "portal", "cloister"],
        [0, -21, "portal", "choir"],
      ].map(([x, z, ...gates]) => ({ map: "abbey", x, z, gates }));
      for (const { map, x, z, gates } of scenarios) {
        if (window.__waveMap && map !== window.__waveMap) continue;
        const open = gates.length > 0;
        Math.random = rng(2026 + reports.length);
        await g.start(map, "normal", true);
        if (open) {
          for (const door of g.world.doors)
            if (gates.includes(door.site)) g.world.openDoor(door);
          g.updateNavigation(true);
        }
        g.player.position.set(x, 1.7, z);
        g.updateNavigation();
        g.player.invulnerable = 1e9;
        g.phaseTimer = 0;
        let completed = 0,
          lastKill = 0,
          invalidSpawns = 0,
          slowestWave = 0,
          waveStart = 0;
        const types = new Set();
        // An open grave is a hole in the way: whoever wakes up in one is meant
        // to be there, and has to climb out of it.
        const buried = ({ x, z }) =>
          g.world.pits?.some((pit) => {
            const c = Math.cos(pit.yaw),
              s = Math.sin(pit.yaw),
              dx = x - pit.x,
              dz = z - pit.z;
            return (
              Math.abs(dx * c - dz * s) <= pit.w / 2 &&
              Math.abs(dx * s + dz * c) <= pit.d / 2
            );
          });
        let stalled = false;
        // Independent 100-second no-kill watchdog to detect stalls.
        for (let frame = 0; frame < 42000; frame++) {
          g.update(1 / 30);
          for (const e of g.enemies) {
            if (e.dead) continue;
            types.add(e.type);
            if (
              e.age < 0.05 &&
              !buried(e.model.position) &&
              !canStand(
                e.model.position.x,
                e.model.position.z,
                g.world.obstacles,
                radii[e.type] || 0.36,
              )
            )
              invalidSpawns++;
            if (e.model.position.y < -0.1) continue;
            const v = e.model.position
                .clone()
                .add({ x: 0, y: 1.3, z: 0 })
                .sub(g.player.position),
              d = v.length();
            // A stationary test defender can only eliminate an enemy that actually
            // reaches it with an unobstructed shot. Never kill remote/stuck actors.
            if (
              d < 3.2 &&
              g.obstacleDistance(g.player.position, v.normalize(), d) >=
                d - 0.15
            ) {
              g.damageEnemy(e, 1e9, false);
              lastKill = g.time;
            }
          }
          if (g.phase === "rest" && g.wave > completed) {
            completed = g.wave;
            slowestWave = Math.max(slowestWave, g.time - waveStart);
            waveStart = g.time;
            g.phaseTimer = 0;
            if (completed >= 10) break;
          }
          if (g.time - lastKill > 100) {
            stalled = true;
            break;
          }
        }
        const stuck = g.enemies
          .filter((e) => !e.dead)
          .map((e) => ({
            type: e.type,
            position: e.model.position.toArray(),
          }));
        const report = {
          map,
          player: [x, z],
          open,
          gates,
          completed,
          invalidSpawns,
          types: [...types],
          slowestWave,
          elapsed: g.time,
          stalled,
          remaining: g.remaining,
          stuck,
        };
        reports.push(report);
        console.log(
          `WAVES ${map} ${x},${z} ${open ? "open" : "closed"}: ${completed}/10, invalid spawns: ${invalidSpawns}`,
        );
      }
    } finally {
      Math.random = originalRandom;
    }
    return reports;
  });
  fs.mkdirSync("artifacts", { recursive: true });
  const file = `artifacts/waves-regression-${Date.now()}.json`;
  fs.writeFileSync(file, JSON.stringify({ reports, errors }, null, 2));
  console.log("Report:", file);
  assert.equal(reports.length, 8, "All eight Abbey stands must be exercised");
  for (const r of reports) {
    assert.equal(
      r.completed,
      10,
      `${r.map} ${r.player}: ${JSON.stringify(r.stuck)}`,
    );
    assert.equal(r.invalidSpawns, 0);
    assert.equal(r.remaining, 0);
    // Five regular types plus the Archonte of waves 5 and 10.
    assert.equal(r.types.length, 6);
  }
  assert.deepEqual(errors, []);
  console.log(
    `PASS: ${reports.length * 10} completed waves in the Abbey, all five enemy types and the Archonte, no invalid spawns or stalled waves.`,
  );
} finally {
  await browser.close();
}
