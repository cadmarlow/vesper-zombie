import { chromiumOptions } from "./browser.mjs";
import { openGameAudit } from "./game-audit.mjs";
import { chromium } from "@playwright/test";
// Survival with a friend: start, circuits, a cut line, a reloaded page, a host
// who leaves for good, and the way out. One relay, separate browsers.
// One browser each: on a machine without a GPU they would queue for one.
const browsers = [];
const errors = [];
let failed = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failed++;
  console.log(ok ? "PASS" : "FAIL", name, extra);
};
const LONG = { timeout: 120000 };
const settled = (page, outcome, arg) =>
  page
    .waitForFunction(outcome, arg, { timeout: 15000 })
    .then(() => true)
    .catch(() => false);
const watch = (page, label) =>
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(label, "PAGEERROR", e.stack?.slice(0, 600));
  });
async function open(label) {
  const browser = await chromium.launch({
    headless: true,
    ...chromiumOptions,
    args: ["--enable-webgl", "--ignore-gpu-blocklist"],
  });
  browsers.push(browser);
  const context = await browser.newContext({
    viewport: { width: 320, height: 180 },
  });
  // The lightest picture: this looks at the rules, not at the image.
  await context.addInitScript(() =>
    localStorage.setItem(
      "vesper-settings",
      JSON.stringify({ quality: "low", volume: 0 }),
    ),
  );
  const page = await context.newPage();
  watch(page, label);
  await openGameAudit(page, "ward", { gl: true });
  return page;
}
const playing = (page) =>
  page.waitForFunction(() => window.__vesper?.state === "playing", null, LONG);
/** Headless pages have no pointer to lose: keep the run going. */
const calm = (page) =>
  page.evaluate(() => {
    const g = window.__vesper;
    g.player.invulnerable = 1e9;
  });
const stand = (page, id) => page.evaluate((id) => window.auditStand(id), id);

const [alpha, bravo] = await Promise.all([open("alpha"), open("bravo")]);
await alpha.click("#coop-button");
await alpha.fill("#coop-name", "Alpha");
await alpha.click("#coop-create");
await alpha.waitForSelector(".lobby-code");
const code = await alpha.locator(".lobby-code").innerText();
check(
  "A room made from Survival opens on Survival",
  (await alpha.inputValue("#coop-map")) === "ward",
);
await bravo.click("#coop-button");
await bravo.fill("#coop-name", "Bravo");
await bravo.fill("#coop-code", code);
await bravo.click("#coop-join");
await bravo.waitForSelector(".lobby-players");
await settled(
  alpha,
  () => document.querySelectorAll(".lobby-players li:not(.empty)").length === 2,
);
await alpha.click("#coop-start");
await Promise.all([alpha, bravo].map(playing));
await Promise.all([alpha, bravo].map(calm));
check(
  "Both walk into Pavillon 13",
  (
    await Promise.all(
      [alpha, bravo].map((p) =>
        p.evaluate(
          () =>
            window.__vesper.map === "ward" &&
            window.__vesper.session.players.size === 1,
        ),
      ),
    )
  ).every(Boolean),
);
check(
  "The guest sees the infected who lie in wait",
  await settled(bravo, () => window.__vesper.enemies.length > 0),
);

// The guest throws the first breaker.
await stand(bravo, "A");
await bravo.waitForTimeout(700);
await bravo.evaluate(() => window.__vesper.interact());
check(
  "A circuit worked by the guest counts for both",
  (await settled(
    alpha,
    () => window.__vesper.run.mapGameplay.circuits === 1,
  )) &&
    (await settled(
      bravo,
      () => window.__vesper.run.mapGameplay.circuits === 1,
    )),
);

// A phone that changes network.
await bravo.evaluate(() => window.__vesper.session.net.socket.close());
await bravo.waitForTimeout(300);
check(
  "A cut line comes back into the same run",
  (await settled(
    bravo,
    () =>
      !window.__vesper.session?.net.interrupted &&
      window.__vesper.state === "playing",
  )) &&
    (await settled(alpha, () =>
      [...window.__vesper.session.players.values()].every((p) => !p.away),
    )),
);

// A page loaded again in the middle of the run.
await bravo.evaluate(() => (window.__vesper.player.points = 4321));
await bravo.waitForTimeout(3000);
await openGameAudit(bravo, null, { gl: true });
await bravo.waitForSelector("#coop-enter", { timeout: 30000 });
check("A reloaded page finds its room again", true);
await bravo.click("#coop-enter");
await playing(bravo);
await calm(bravo);
const back = await bravo.evaluate(() => ({
  points: window.__vesper.player.points,
  circuits: window.__vesper.run.mapGameplay.circuits,
  host: window.__vesper.session.host,
}));
check(
  "It enters the run as it stands, with what its player carried",
  back.points === 4321 && back.circuits === 1 && !back.host,
  JSON.stringify(back),
);
check(
  "The host sees one teammate, not two",
  await settled(alpha, () => window.__vesper.session.players.size === 1),
);

// The host leaves for good.
await alpha.context().close();
check(
  "The guest takes the run over",
  await bravo
    .waitForFunction(() => window.__vesper.session?.host, null, {
      timeout: 40000,
    })
    .then(() => true)
    .catch(() => false),
);
const led = await bravo.evaluate(async () => {
  const g = window.__vesper;
  if (g.state === "paused") g.resume();
  const before = g.time;
  await new Promise((r) => setTimeout(r, 2500));
  return {
    state: g.state,
    moving: g.time > before,
    local: g.enemies.every((e) => !e.remote),
    circuits: g.run.mapGameplay.circuits,
  };
});
check(
  "The run goes on under its new host",
  led.state === "playing" && led.moving && led.local && led.circuits === 1,
  JSON.stringify(led),
);

// Somebody new comes in by the code, in the middle of it all.
const delta = await open("delta");
await delta.click("#coop-button");
await delta.fill("#coop-name", "Delta");
await delta.fill("#coop-code", code);
await delta.click("#coop-join");
await playing(delta);
await calm(delta);
check(
  "A friend joins a run that has begun",
  await settled(
    bravo,
    () =>
      [...window.__vesper.session.players.values()].filter((p) => !p.away)
        .length === 1,
  ),
);

// To the end, together.
await stand(bravo, "B");
await bravo.evaluate(() => window.__vesper.interact());
check(
  "The cold room opens for both",
  await settled(
    delta,
    () =>
      window.__vesper.world.power &&
      window.__vesper.world.bulkhead.obstacle.active === false,
  ),
);
await stand(delta, "key");
await delta.waitForTimeout(700);
await delta.evaluate(() => window.__vesper.interact());
check(
  "The guest takes the badge, the alarm sounds everywhere",
  (await settled(bravo, () => window.__vesper.run.mapGameplay.key)) &&
    (await settled(delta, () => window.__vesper.world.alarm)),
);
await bravo.evaluate(() => {
  const g = window.__vesper;
  g.run.mapGameplay.exitTime = g.time + 1;
});
await stand(bravo, "exit");
await settled(delta, () => !window.__vesper.world.alarm);
await bravo.evaluate(() => window.__vesper.interact());
await bravo.waitForTimeout(500);
check(
  "The door waits for the whole team",
  await bravo.evaluate(() => window.__vesper.state === "playing"),
);
await stand(delta, "exit");
await delta.waitForTimeout(700);
await delta.evaluate(() => window.__vesper.interact());
check(
  "Everybody gets out",
  (await settled(bravo, () => window.__vesper.state === "gameover")) &&
    (await settled(delta, () => window.__vesper.state === "gameover")),
);
check(
  "The guest's record counts the four objectives",
  (await delta.locator("#end-stats").innerText()).includes("4/4"),
);
await delta.click("#retry-button");
await delta.waitForSelector(".lobby-code");
check(
  "The room is a lobby again",
  !(await delta.locator("#coop-enter").count()),
);
check("No page error", !errors.length, errors.join(" | "));
await Promise.all(browsers.map((browser) => browser.close()));
process.exitCode = failed ? 1 : 0;
