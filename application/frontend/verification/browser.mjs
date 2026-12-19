// Requires a disposable seeded backend at :8000 and a production frontend at :3000.
import { createRequire } from "node:module";
const load = createRequire(import.meta.url);
const { chromium } = load(process.env.PLAYWRIGHT_MODULE || "playwright");
import assert from "node:assert/strict";
import fs from "node:fs";
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  fs.mkdirSync("/tmp/rmm-redesign-screenshots", { recursive: true });
  await page.goto("http://127.0.0.1:3000");
  await page.getByLabel("Connection name").fill("QA Alpha");
  await page
    .getByLabel("Workspace API key", { exact: true })
    .fill("rmm_ws_alpha_key");
  await page
    .getByRole("button", { name: "Connect workspace", exact: true })
    .click();
  await page.getByRole("heading", { name: "Overview", exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => localStorage.getItem("rmm-accounts")),
    null,
  );
  const routes = [
    "/",
    "/models",
    "/playground",
    "/usage",
    "/keys",
    "/settings",
  ];
  const widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
  let views = 0;
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => {
      localStorage.setItem("rmm-theme", t);
      document.documentElement.dataset.theme = t;
    }, theme);
    for (const route of routes) {
      await page.goto("http://127.0.0.1:3000" + route);
      await page.waitForTimeout(300);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForTimeout(40);
        const dims = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          width: innerWidth,
        }));
        assert.ok(
          dims.scroll <= dims.width,
          `Overflow ${route} ${theme} ${width}: ${JSON.stringify(dims)}`,
        );
        if ([390, 768, 1440].includes(width))
          await page.screenshot({
            path: `/tmp/rmm-redesign-screenshots/${route.slice(1) || "overview"}-${theme}-${width}.png`,
            fullPage: true,
          });
        views++;
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://127.0.0.1:3000/models");
  await page
    .getByRole("button", { name: "Register model", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .locator("input[name=id]")
    .fill("browser-test-" + Date.now());
  await page
    .getByRole("dialog")
    .locator("select[name=provider]")
    .selectOption("deterministic");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Register model", exact: true })
    .click();
  await page.getByText("Model registered.", { exact: false }).waitFor();
  await page.goto("http://127.0.0.1:3000/playground");
  await page.getByLabel("Model ID").selectOption("private-echo-v1");
  await page.getByLabel("Prompt", { exact: true }).fill("Browser verification");
  await page.getByRole("button", { name: "Send prompt", exact: true }).click();
  await page
    .getByText("[Deterministic:private-echo-v1]", { exact: false })
    .waitFor();
  await page.getByRole("button", { name: "Clear conversation" }).click();
  await page.goto("http://127.0.0.1:3000/keys");
  await page
    .getByRole("button", { name: "Create API key", exact: true })
    .click();
  await page.getByLabel("Key name", { exact: true }).fill("Browser QA key");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create API key", exact: true })
    .click();
  await page.getByRole("heading", { name: "Save your secret key" }).waitFor();
  await page.getByRole("button", { name: "I have saved the key" }).click();
  assert.equal(await page.locator(".secret-value").count(), 0);
  await page
    .getByRole("button", { name: "Collapse sidebar", exact: true })
    .click();
  assert.equal(
    await page.evaluate(() => localStorage.getItem("rmm-sidebar")),
    "collapsed",
  );
  await page
    .getByRole("button", { name: "Expand sidebar", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "Models", exact: true })
    .click();
  await page.getByRole("heading", { name: "Models", exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Register model", exact: true })
    .click();
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const motion = await page.evaluate(
    () =>
      getComputedStyle(document.querySelector(".workspace-main"))
        .transitionDuration,
  );
  assert.equal(motion, "0s");
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      responsive_theme_views: views,
      screenshots: 36,
      page_errors: errors,
      workflows:
        "connection, registration, streaming, key creation, secret dismissal, sidebar, mobile navigation, Escape, reduced motion passed",
    }),
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
