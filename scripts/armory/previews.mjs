// Run with the Vite dev server open. Use the actual rigs and finishes from the game.
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { WEAPONS } from "../../src/content/weapons.js";
import { chromiumOptions } from "../browser.mjs";

const output = "public/art/arsenal";
await mkdir(output, { recursive: true });
const browser = await chromium.launch(chromiumOptions);
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 840 },
  });
  await page.goto("http://127.0.0.1:5180/scripts/armory/model.html?preview");
  await page.waitForFunction(() => window.viewer?.ready);
  for (const { look } of Object.values(WEAPONS)) {
    const png = await page.evaluate(async (id) => {
      const viewer = window.viewer;
      await viewer.load(id);
      viewer.view(76, 11, id === "vigil" ? 1.09 : 1.55);
      return document.querySelector("canvas").toDataURL();
    }, look);
    const raw = Buffer.from(png.split(",")[1], "base64");
    const result = await sharp(raw)
      .trim({ threshold: 1 })
      .resize(840, 310, { fit: "inside" })
      .webp({ quality: 92 })
      .toFile(output + "/" + look + ".webp");
    console.log(look, result.width, result.height);
  }
} finally {
  await browser.close();
}
