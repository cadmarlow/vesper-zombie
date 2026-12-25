import { chromiumOptions } from "./browser.mjs";
import { chromium } from "@playwright/test";
import fs from "node:fs";
import assert from "node:assert/strict";
import { openGameAudit, steady } from "./game-audit.mjs";
process.env.VESPER_URL ||= "http://localhost:4173";
const browser = await chromium.launch({
  headless: true,
  ...chromiumOptions,
  args: ["--enable-webgl", "--ignore-gpu-blocklist"],
});
const out = `artifacts/graphics-lifecycle-${Date.now()}`;
fs.mkdirSync(out, { recursive: true });
const report = { checks: [], errors: [], memory: [] };
const check = (name, ok) => {
  assert(ok, name);
  report.checks.push(name);
  console.log("PASS", name);
};
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 844, height: 390 }
        : { width: 1280, height: 800 },
      hasTouch: mobile,
      isMobile: mobile,
    });
    page.on("pageerror", (e) => report.errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") report.errors.push(m.text());
    });
    // More files than the browser remembers by default.
    await page.addInitScript(() =>
      performance.setResourceTimingBufferSize(2000),
    );
    await openGameAudit(page, "abbey");
    await page.click("#play-button");
    await page.waitForFunction(
      () => window.__vesper?.state === "playing",
      null,
      { timeout: 90000 },
    );
    await page.evaluate(() => {
      const g = window.__vesper;
      g.phaseTimer = 10000;
      g.player.invulnerable = 1e8;
    });
    await steady(page);
    check(
      `${mobile}: correct texture resolution loaded`,
      await page.evaluate((mobile) => {
        // Every material comes as colour, normal and packed maps, in two sizes:
        // large ones in 1024 or 512, small ones in 512 or 256.
        const sizes = {};
        for (const { name } of performance.getEntriesByType("resource")) {
          const found =
            /\/textures\/([a-z-]+)-(color|normal|arm)-(\d+)\.webp$/.exec(name);
          if (found) (sizes[found[1]] ||= []).push(+found[3]);
        }
        const all = Object.values(sizes);
        return (
          all.length >= 15 &&
          all.every((s) => s.length === 3 && new Set(s).size === 1) &&
          all.every(([size]) =>
            (mobile ? [512, 256] : [1024, 512]).includes(size),
          ) &&
          all.filter(([size]) => size === (mobile ? 512 : 1024)).length >= 8
        );
      }, mobile),
    );
    for (let cycle = 0; cycle < 3; cycle++) {
      await page.evaluate(() => {
        const g = window.__vesper;
        for (let i = 0; i < 10; i++) {
          g.spawnEnemy(
            ["walker", "runner", "brute", "spitter", "wraith"][i % 5],
            g.player.position
              .clone()
              .set(((i % 5) - 2) * 1.2, 0, 26 - Math.floor(i / 5) * 2),
          );
          g.enemies.at(-1).model.position.y = 0;
        }
      });
      await page.waitForTimeout(300);
      check(
        `${mobile}: independent finite skinned characters, cycle ${cycle}`,
        await page.evaluate(() => {
          const e = window.__vesper.enemies,
            a = e[0].model.userData.arms[0],
            b = e[5].model.userData.arms[0];
          let ok = a !== b;
          a.rotation.x = 0.4;
          ok &&= b.rotation.x !== a.rotation.x;
          for (const enemy of e)
            enemy.model.traverse((o) => {
              if (o.isSkinnedMesh)
                ok &&= o.skeleton.bones.every((b) =>
                  b.matrixWorld.elements.every(Number.isFinite),
                );
            });
          return ok;
        }),
      );
      await page.evaluate(() => {
        const g = window.__vesper;
        for (const e of g.enemies) g.damageEnemy(e, 1e8, true);
      });
      // Corpses stay a few seconds (longer for motion-captured bodies).
      await page.waitForFunction(
        () => window.__vesper.enemies.length === 0,
        null,
        {
          timeout: 12000,
        },
      );
      await page.evaluate(() => {
        const g = window.__vesper;
        for (const p of g.pickups) p.life = 0;
        g.updateEffects(0.01);
      });
      await page.waitForTimeout(120);
      const memory = await page.evaluate(() => ({
        enemies: window.__vesper.enemies.length,
        ...window.__vesper.renderer.info.memory,
      }));
      report.memory.push({ mobile, cycle, ...memory });
      check(
        `${mobile}: dead bodies removed, cycle ${cycle}`,
        memory.enemies === 0,
      );
    }
    const cycles = report.memory.filter((m) => m.mobile === mobile);
    check(
      `${mobile}: repeated hordes do not leak GPU textures`,
      // The first horde still shares its time with the arsenal being loaded.
      cycles[2].textures <= cycles[1].textures + 1,
    );
    await page.evaluate(() => {
      const g = window.__vesper;
      window.__volley = (count) => {
        const from = g.player.position.clone().set(0, 1.4, 30);
        for (let i = 0; i < count; i++) {
          const a = i * 2.399;
          g.combatEffects.strike(
            from,
            from.clone().set(Math.sin(a), -0.35, Math.cos(a)).normalize(),
          );
          g.combatEffects.update(0.016);
        }
      };
      window.__volley(4);
    });
    await page.waitForTimeout(100);
    const before = await page.evaluate(
      () => window.__vesper.renderer.info.memory.geometries,
    );
    await page.evaluate(() => {
      window.__volley(500);
    });
    await page.waitForTimeout(100);
    check(
      `${mobile}: 500 impacts reuse fixed geometry`,
      await page.evaluate(
        (before) => window.__vesper.renderer.info.memory.geometries === before,
        before,
      ),
    );
    await page.evaluate(() => {
      const g = window.__vesper;
      g.pitch = -0.65;
      g.yaw = 0;
      g.mouse.fire = false;
      g.shotTimer = 0;
      g.weapon.ammo = 12;
    });
    await page.waitForTimeout(80);
    const marked = await page.evaluate(() => {
      const g = window.__vesper,
        { holes } = g.combatEffects,
        before = holes.serial;
      g.shoot();
      g.combatEffects.update(0.016);
      return holes.serial > before;
    });
    check(`${mobile}: real shot marks the ground`, marked);
    // The case leaves with the slide, a few frames later.
    await page.waitForFunction(
      () => window.__vesper.combatEffects.brass.cursor > 0,
      null,
      { timeout: 4000 },
    );
    check(`${mobile}: real shot ejects a casing`, true);
    await page.screenshot({
      path: `${out}/impact-${mobile ? "mobile" : "desktop"}.png`,
    });
    for (const quality of ["low", "high", "medium", "high"]) {
      await page.evaluate(
        (q) =>
          window.__vesper.applySettings({
            ...window.__vesper.settings,
            quality: q,
          }),
        quality,
      );
      await page.waitForTimeout(80);
      check(
        `${mobile}: ${quality} quality changes safely`,
        await page.evaluate(() => {
          const g = window.__vesper;
          return (
            g.renderer.info.render.calls > 0 && Number.isFinite(g.camera.aspect)
          );
        }),
      );
    }
    // In a paused game nothing moves, not even the smoke of the last shot: it
    // must not go on reading the pictures that new sizes have replaced.
    await page.evaluate(() => {
      const g = window.__vesper;
      g.shotTimer = 0;
      g.weapon.ammo = 12;
      g.shoot();
    });
    await page.waitForTimeout(120);
    const smoke = await page.evaluate(() => {
      const g = window.__vesper;
      g.pause();
      return g.combatEffects.smoke.live.length;
    });
    const { width, height } = page.viewportSize();
    for (const quality of ["low", "high"]) {
      await page.evaluate((quality) => {
        const g = window.__vesper;
        g.applySettings({ ...g.settings, quality });
      }, quality);
      for (const shrink of [90, 0]) {
        await page.setViewportSize({
          width: width - shrink,
          height: height - shrink / 2,
        });
        await page.waitForTimeout(150);
      }
    }
    await page.evaluate(() => window.__vesper.resume(false));
    await page.waitForTimeout(300);
    check(
      `${mobile}: a paused game takes new sizes, smoke and all`,
      smoke > 0 && !report.errors.some((e) => /destroyed|invalid/i.test(e)),
    );
    await page.close();
  }
  check("No browser, shader or texture errors", report.errors.length === 0);
} finally {
  fs.writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
  console.log(out);
  await browser.close();
}
