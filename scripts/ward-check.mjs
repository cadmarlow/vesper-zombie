import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { chromiumOptions } from "./browser.mjs";
import { openGameAudit } from "./game-audit.mjs";

const browser = await chromium.launch({
  ...chromiumOptions,
  args: ["--enable-webgl", "--ignore-gpu-blocklist"],
});
const errors = [];
async function launch(touch = false, forceGL = false) {
  const page = await browser.newPage({
    viewport: touch
      ? { width: 844, height: 390 }
      : { width: 1440, height: 900 },
    hasTouch: touch,
    isMobile: touch,
  });
  page.on("pageerror", (error) => {
    console.error(error);
    errors.push(String(error));
  });
  page.on("console", (msg) => {
    if (
      msg.type() === "error" ||
      (msg.type() === "warning" &&
        /retour à WebGL|invalid|GPUValidation|WebGPU.*error|shader module/i.test(
          msg.text(),
        ))
    )
      errors.push([touch, forceGL, msg.text().slice(0, 800)]);
  });
  if (forceGL)
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "gpu", { value: undefined }),
    );
  await openGameAudit(page);
  if (touch) await page.tap("[data-mode=ward]");
  else await page.click("[data-mode=ward]");
  const level = touch ? "story" : forceGL ? "nightmare" : "normal";
  const choice = page.locator("[data-difficulty=" + level + "]");
  if (touch) await choice.tap();
  else await choice.click();
  const button = page.locator("#play-button");
  if (touch) await button.tap();
  else await button.click();
  await page.waitForFunction(() => window.__vesper?.state === "playing", null, {
    timeout: 90000,
  });
  await page.waitForFunction(
    () =>
      window.__vesper.run.time > 0.35 &&
      window.__vesper.sound.place?.source?.loop,
  );
  const inventory = await page.evaluate(() => {
    const { map, difficultyId, weapons, player } = window.__vesper.run;
    return [map, difficultyId, weapons[0].reserve, player.grenades];
  });
  assert.deepEqual(inventory, [
    "ward",
    level,
    ...{ story: [36, 2], normal: [20, 1], nightmare: [12, 1] }[level],
  ]);
  const backend = await page.evaluate(() => {
    const g = window.__vesper;
    const native = g.view.renderer.backend?.isWebGPUBackend === true;
    if (
      native !== !!document.querySelector("#sensor-canvas") ||
      native !== (g.inspect().renderer === "webgpu")
    )
      throw Error("Renderer and active canvas disagree");
    return g.inspect().renderer;
  });
  if (forceGL) assert.equal(backend, "webgl");
  else if (process.env.VESPER_REQUIRE_WEBGPU === "1")
    assert.equal(backend, "webgpu");
  console.log(touch ? "Touch" : "Desktop", backend);
  return page;
}
const snap = async (page, id) => {
  await page.evaluate(async () => {
    const g = window.__vesper;
    if (g.state !== "audit" || !g.view.gpu) return;
    // Manual stepping spans many simulation frames in one browser tick.
    // Present once with a fresh node frame and wait for the GPU submission.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    g.composer.render();
    await g.renderer.backend.device.queue.onSubmittedWorkDone();
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
  await page.screenshot({ path: "artifacts/ward/" + id + ".jpg", quality: 94 });
};
try {
  const page = await launch();
  assert.equal(await page.locator(".wave-line").isVisible(), false);
  assert.equal(await page.locator("#recording").isVisible(), true);
  await page.evaluate(async () => {
    const g = window.__vesper;
    if (!g.view.gpu) return;
    const original = g.settings;
    for (const settings of [{ ...original, quality: "low" }, original]) {
      g.applySettings(settings);
      for (let i = 0; i < 3; i++)
        await new Promise((resolve) => requestAnimationFrame(resolve));
      if (!g.view.gpu || g.view.ao.enabled !== (settings.quality === "high"))
        throw Error("Quality switch broke the WebGPU pipeline");
    }
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.evaluate(() => window.__vesper.resize());
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.__vesper.resize());
  await page.keyboard.press("f");
  await page.waitForFunction(
    () => window.__vesper.view.flashlight.intensity < 0.01,
  );
  await page.keyboard.press("f");
  await page.waitForFunction(
    () => window.__vesper.view.flashlight.intensity > 1,
  );
  await page.evaluate(() => {
    const g = window.__vesper,
      m = g.run.mapGameplay;
    if (
      !g.view.flashlight.castShadow ||
      g.view.flashlight.intensity <= 0 ||
      g.film.uniforms.bodyCam.value !== 1
    )
      throw Error("Body camera");
    const { place } = g.sound,
      source = place.source;
    g.pause();
    if (
      document.querySelector("#pause-version").title !==
      (g.view.gpu ? "WebGPU" : "WebGL 2")
    )
      throw Error("Pause renderer");
    if (place.source) throw Error("Room tone continued while paused");
    g.resume(false, false);
    if (!place.source?.loop || place.source === source || place.offset <= 0)
      throw Error("Room tone did not resume");
    g.sound.setVolume(0);
    // Step the actual simulation at a fixed rate so the checks also run on slow GPUs.
    g.state = "audit";
    window.stepWard = (count, until = () => false) => {
      g.state = "playing";
      for (let i = 0; i < count && g.state === "playing" && !until(); i++)
        g.update(1 / 60);
      g.updateHUD();
      if (g.state !== "playing") return;
      g.state = "audit";
      g.view.needsRender = false;
      g.view.viewPass.enabled = true;
      g.renderer.shadowMap.needsUpdate = true;
      g.film.uniforms.time.value = g.time * 1000;
      g.view.contactShadows.update(g.enemies);
      g.composer.render();
    };
    m.nextSpawn = Infinity;
    window.stepWard(64);
    // Bodies already wait in the rooms, none of them alerted.
    const asleep = g.enemies.filter((e) => !e.awake);
    if (asleep.length < 4 || asleep.length !== g.enemies.length)
      throw Error("Sleepers in the rooms");
    // They would join in at random: the rest of the mission runs without them.
    for (const e of g.enemies.splice(0)) e.model.removeFromParent();
  });
  await snap(page, "couloir");
  const hit = await page.evaluate(() => {
    const g = window.__vesper,
      m = g.run.mapGameplay;
    // Choose a hidden side door, then let navigation and the attack controller run.
    g.world.spawnPoints = g.world.spawnPoints.filter(
      ([x, z]) => x > -8 && x < -5 && z > 12 && z < 16,
    );
    m.knockAt = g.time + 0.48;
    m.nextSpawn = g.time + 1.6;
    window.stepWard(98);
    if (g.world.hemi.intensity >= 0.1 || g.world.knockAt < 0)
      throw Error("Power cascade");
    const attacker = g.enemies[0];
    if (!attacker || attacker.model.position.x > -4)
      throw Error("Missing ambush");
    m.nextSpawn = Infinity;
    window.stepWard(600, () => !!m.grappler);
    if (!m.grappler)
      throw Error("No pounce at " + attacker.model.position.toArray());
    window.stepWard(18);
    return g.player.health;
  });
  assert.equal(hit, 83);
  assert.equal(await page.locator("#grip").isVisible(), true);
  await snap(page, "attaque");
  await page.evaluate(() => {
    const g = window.__vesper,
      m = g.run.mapGameplay,
      p = g.player;
    const check = (test, msg) => {
      if (!test) throw Error(msg);
    };
    g.state = "playing";
    g.melee();
    window.stepWard(160);
    check(!m.grappler && p.health === 83 && p.kills === 1, "Knife counter");
    // Walks up to a panel, then uses it.
    const use = (window.useWard = (id) => {
      window.auditStand(id);
      g.updateNavigation();
      g.state = "playing";
      g.interact();
      m.nextSpawn = Infinity;
    });
    // Is there a way on foot to the cell in front of a panel?
    const reach = (window.reachWard = (id) => {
      const from = p.position.clone();
      window.auditStand(id);
      const to = p.position.clone();
      p.position.copy(from);
      return !!g.navigation.route(from, to, 9000);
    });
    use("exit");
    check(g.state === "playing" && g.wave === 0, "Unsecured exit");
    check(!reach("key"), "Open cold room");
    check(reach("A") && reach("B"), "Circuit out of reach");
    use("A");
    window.stepWard(640);
    check(p.health === 83, "Unexpected regeneration");
    check(
      g.world.shutters.every((s) => s.obstacle.active),
      "Isolation doors",
    );
    check(reach("B"), "No way round the isolation doors");
    use("aid1");
    check(p.health === 100 && !g.nearInteraction(), "Single-use first aid");
    use("ammo1");
    check(
      g.weapons[0].reserve === 32 && !g.nearInteraction(),
      "Single-use ammunition",
    );
    use("B");
    check(!g.world.power, "Instant power");
    window.stepWard(193);
    check(
      g.world.power &&
        !g.world.bulkhead.obstacle.active &&
        g.world.shutters.every((s) => !s.obstacle.active),
      "Power and doors",
    );
    check(reach("key"), "Cold room inaccessible");
    const patient = g.enemies.find((e) => e.prone);
    check(patient, "No body in cold room");
    const headHeight = () =>
      patient.model.userData.horde.bones.head.getWorldPosition(
        p.position.clone(),
      ).y;
    check(headHeight() < 0.6, "Patient already upright at " + headHeight());
    p.position.set(-0.6, 1.7, -21.6);
    g.pitch = -0.24;
    g.yaw = -0.32;
    window.stepWard(30);
  });
  await snap(page, "morgue");
  await page.evaluate(() => {
    const g = window.__vesper,
      m = g.run.mapGameplay,
      p = g.player;
    const check = (test, msg) => {
      if (!test) throw Error(msg);
    };
    const use = window.useWard;
    const patient = g.enemies.find((e) => e.prone);
    use("key");
    check(m.key && g.world.alarm && g.wave === 3, "Badge");
    check(window.reachWard("exit"), "No way back to the exit");
    // The body gets up behind the player, who watches it from a safe distance.
    p.invulnerable = Infinity;
    g.pitch = -0.1;
    g.yaw = Math.atan2(
      p.position.x - patient.model.position.x,
      p.position.z - patient.model.position.z,
    );
    window.stepWard(150);
    const head = patient.model.userData.horde.bones.head;
    check(
      !patient.prone &&
        patient.awake &&
        head.getWorldPosition(p.position.clone()).y > 1,
      "Patient stayed on floor",
    );
    g.state = "playing";
    const body = patient.model.userData.horde.body[0];
    const layout = () =>
      Object.entries(body.geometry.attributes)
        .map(([name, a]) => [name, a.itemSize, a.data?.stride, a.offset])
        .sort()
        .join("|");
    const before = layout();
    g.damageEnemy(patient, 999, true);
    check(
      patient.model.userData.headDestroyed && layout() === before,
      "Headshot changed the vertex layout",
    );
    window.stepWard(12);
    use("exit");
    check(g.state === "playing", "Early escape");
    g.pitch = -0.075;
    p.position.set(0, 1.7, -10);
    g.yaw = Math.PI;
    window.stepWard(120);
  });
  await snap(page, "alarme");
  const record = await page.evaluate(() => {
    const g = window.__vesper;
    window.stepWard(970);
    if (g.world.alarm) throw Error("Alarm did not stop");
    window.auditStand("exit");
    g.state = "playing";
    g.interact();
    if (g.state !== "gameover") throw Error("No extraction");
    return JSON.parse(localStorage.getItem("vesper-save")).records.ward;
  });
  assert.equal(record.victory, true);
  assert.equal(record.wave, 4);
  await page.click("#end-menu");
  await page.click("[data-mode=abbey]");
  await page.click("#play-button");
  await page.waitForFunction(() => window.__vesper.state === "playing", null, {
    timeout: 90000,
  });
  // Same camera and same recording on both maps; only the rules differ.
  assert.equal(
    await page.evaluate(() => window.__vesper.film.uniforms.bodyCam.value),
    1,
  );
  assert.equal(await page.locator(".wave-line").isVisible(), true);
  assert.equal(await page.locator("#recording").isVisible(), true);
  await page.close();
  const mobile = await launch(true);
  assert.equal(await mobile.locator('[data-action="melee"]').isVisible(), true);
  await snap(mobile, "mobile");
  await mobile.locator('[data-action="light"]').tap();
  await mobile.waitForFunction(
    () => window.__vesper.view.flashlight.intensity < 0.01,
  );
  await mobile.close();
  const fallback = await launch(false, true);
  await fallback.close();
  assert.deepEqual(errors, []);
  console.log(
    "Pavillon 13 OK · ambush, knife, lockdown, supplies, cold room, return, classic reset, touch",
  );
} finally {
  await browser.close();
}
