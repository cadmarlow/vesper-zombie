import { chromiumOptions } from "./browser.mjs";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { MAPS, WAVE_MAPS } from "../src/maps/catalog.js";
const browser = await chromium.launch({
  headless: true,
  ...chromiumOptions,
});
const page = await browser.newPage();
const url = process.env.VESPER_URL || "http://localhost:5180/";
const out = `artifacts/menu-audit-${Date.now()}`;
fs.mkdirSync(out, { recursive: true });
const failures = [];
assert.deepEqual(
  MAPS.map((m) => m.id),
  ["ward", "abbey"],
);
assert.deepEqual(
  WAVE_MAPS.map((m) => m.id),
  ["abbey"],
);
let count = 0;
try {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem(
      "vesper-save",
      JSON.stringify({
        runs: 3,
        records: {
          ward: { wave: 4, kills: 21, time: 125 },
          abbey: { wave: 9, kills: 40, time: 421 },
          retired: { wave: 100, kills: 500, time: 3000 },
        },
      }),
    );
    localStorage.setItem("vesper-settings", JSON.stringify({ volume: 0 }));
  });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  assert.deepEqual(
    await page
      .locator("[data-mode]")
      .evaluateAll((buttons) => buttons.map((b) => b.dataset.mode)),
    ["ward", "abbey"],
  );
  assert(await page.locator("#mode-setup").isHidden());
  assert(await page.locator("#play-button").isHidden());
  assert.match(
    await page.locator("#mode-ward").textContent(),
    /Survival.*PAVILLON 13/,
  );
  assert.match(
    await page.locator("#mode-abbey").textContent(),
    /Par vagues.*ABBAYE DES CENDRES/,
  );
  const selected = () =>
    page
      .locator("[data-difficulty][aria-pressed=true]")
      .getAttribute("data-difficulty");
  await page.keyboard.press("Enter");
  assert(await page.locator("[data-map=ward]").isVisible());
  assert(await page.locator("#mode-setup").isVisible());
  assert(await page.locator("#coop-button").isHidden());
  assert.equal(await selected(), "normal");
  for (const [id, ammo, alarm] of [
    ["normal", 20, 18],
    ["nightmare", 12, 24],
    ["story", 36, 12],
  ]) {
    await page.click("[data-difficulty=" + id + "]");
    assert.equal(await selected(), id);
    const info = await page.locator("#challenge-hint").innerText();
    assert(info.includes(ammo + " balles") && info.includes(alarm + " s"));
    assert(await page.locator("#loading").isHidden());
  }
  await page.keyboard.press("Escape");
  assert.equal(
    await page.evaluate(() => document.activeElement.dataset.mode),
    "ward",
  );
  const card = await page.locator("#mode-abbey").boundingBox();
  await page.mouse.click(card.x + 10, card.y + 10);
  assert.equal(await selected(), "normal");
  assert(await page.locator("#coop-button").isVisible());
  await page.click("[data-difficulty=nightmare]");
  assert.match(await page.locator("#challenge-hint").innerText(), /Hordes/);
  await page.click("#coop-button");
  await page.keyboard.press("Escape");
  assert(await page.locator("#mode-setup").isVisible());
  await page.click("#mode-back");
  await page.click("[data-mode=ward]");
  assert.equal(await selected(), "story");
  await page.click("[data-panel=home]");
  await page.click("[data-mode=abbey]");
  assert.equal(await selected(), "nightmare");
  await page.click("#mode-back");
  assert.equal(
    await page.locator("#sound-button").getAttribute("aria-label"),
    "Activer le son",
  );
  await page.click("#sound-button");
  assert.equal(
    await page.locator("#sound-button").getAttribute("aria-label"),
    "Couper le son",
  );
  await page.click("[data-panel=archives]");
  assert.equal(await page.locator(".archive-maps article").count(), 2);
  assert.equal(
    await page.locator(".archive-summary strong").last().innerText(),
    "9",
  );
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("vesper-save")).records.retired.wave,
    ),
    100,
  );
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#panel").isHidden(), true);
  await page.click("[data-panel=arsenal]");
  const previews = await page
    .locator(".weapon-preview")
    .evaluateAll(async (images) => {
      await Promise.all(images.map((image) => image.decode()));
      return images.map((image) => image.src);
    });
  assert.equal(new Set(previews).size, 6);
  await page.click("#close-panel");
  await page.click("#controls-button");
  const guide = await page.locator("#panel-content").textContent();
  assert.match(guide, /Survival · Pavillon 13/);
  assert.match(guide, /PAR VAGUES · ABBAYE DES CENDRES/);
  await page.click("#close-panel");
  await page.mouse.move(0, 0);
  for (const mode of ["home", "ward", "abbey"]) {
    if (mode !== "home") await page.click("[data-mode=" + mode + "]");
    for (const width of [
      320, 375, 390, 430, 568, 600, 601, 667, 768, 820, 844, 899, 900, 901,
      1024, 1100, 1101, 1280, 1440, 1489, 1600, 1920, 2560,
    ])
      for (const height of [
        320, 375, 390, 560, 561, 650, 700, 768, 780, 781, 809, 810, 850, 851,
        900, 1080, 1180,
      ]) {
        await page.setViewportSize({ width, height });
        const layout = await page.evaluate((mode) => {
          const menu = document.getElementById("menu");
          const bounds = (selector) =>
            [...menu.querySelectorAll(selector)]
              .map((e) => e.getBoundingClientRect())
              .filter((r) => r.width);
          const overlap = (a, b) =>
            a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
          const collision = (rects) =>
            rects.some((a, i) => rects.slice(i + 1).some((b) => overlap(a, b)));
          const areas = bounds(
            ".start-header, h1, .mode-heading, .mode-card, #challenge-title, .challenge, #challenge-hint, .mode-actions, #coop-rule, .start-footer",
          );
          const buttons = bounds("button");
          return {
            overflow: menu.scrollWidth > menu.clientWidth,
            content: collision(areas),
            actions: collision(buttons),
            clipped: buttons.some(
              (r) => r.left < 0 || r.right > innerWidth + 1 || r.height < 30,
            ),
            buttonsMissing:
              buttons.length !==
              (mode === "home" ? 10 : mode === "ward" ? 13 : 14),
            cards: [...menu.querySelectorAll(".mode-card")].some((card) => {
              const frame = card.getBoundingClientRect();
              if (!frame.width) return false;
              return [...card.querySelectorAll("h2, p, button")].some(
                (element) => {
                  const rect = element.getBoundingClientRect();
                  if (!rect.width) return false;
                  return (
                    rect.left < frame.left ||
                    rect.top < frame.top ||
                    rect.right > frame.right ||
                    rect.bottom > frame.bottom ||
                    element.scrollWidth > element.clientWidth + 1
                  );
                },
              );
            }),
          };
        }, mode);
        count++;
        if (Object.values(layout).some(Boolean))
          failures.push({ mode, width, height, ...layout });
      }
    if (mode !== "home") await page.click("#mode-back");
  }
  for (const [width, height] of [
    [844, 390],
    [1440, 900],
    [390, 844],
    [900, 780],
    [1024, 650],
    [568, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await page.screenshot({
      path: `${out}/menu-${width}x${height}.png`,
      fullPage: true,
    });
  }
  assert.deepEqual(
    failures,
    [],
    "Menu content must not overlap at responsive breakpoints",
  );
  assert.deepEqual(errors, []);
  console.log(`PASS ${count} mode and viewport combinations`);
} finally {
  fs.writeFileSync(
    `${out}/report.json`,
    JSON.stringify({ url, count, failures }, null, 2),
  );
  console.log("Artifacts:", out);
  await browser.close();
}
