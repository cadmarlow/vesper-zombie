import { existsSync } from "node:fs";
import { webkit } from "@playwright/test";

const macChrome =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
// Let Playwright select its supported headless shell in CI and on Linux.
export const chromiumOptions = {
  executablePath:
    process.env.CHROME_PATH ||
    (!process.env.CI && existsSync(macChrome) ? macChrome : undefined),
};

/** Some machines only carry Chromium: a check says so and leaves WebKit out. */
export const hasWebkit = existsSync(webkit.executablePath());
export const engines = (profiles) =>
  profiles.filter((profile) => {
    if (hasWebkit || !profile.startsWith("webkit")) return true;
    console.log(`SKIP ${profile}: WebKit is not installed here`);
    return false;
  });
