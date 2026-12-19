import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { installWheel } from "./wheel.mjs";

// One real keyboard-driven race from the self-contained file. No dev server.
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors = [],
    network = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(/^https?:\/\//, (route) => {
    network.push(route.request().url());
    return route.abort("blockedbyclient");
  });
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.tidesControls = "classic";
    localStorage.tidesRejoinAssist = "false";
    const raf = requestAnimationFrame.bind(window);
    let time = performance.now();
    window.requestAnimationFrame = (callback) =>
      raf(() => callback((time += 100)));
  });
  await page.addInitScript(installWheel);
  await page.goto(new URL("../dist/Turbo-Tides.html", import.meta.url).href);
  assert.equal(new URL(page.url()).protocol, "file:");
  assert.equal(await page.evaluate(() => typeof window.fixture), "undefined");
  await page.click("#play");
  await page.waitForSelector("#pause:visible");
  await page.evaluate(() => {
    window.drive = true;
    window.turns = 0;
  });
  await page.keyboard.down("ArrowUp");
  await page.waitForFunction(
    () => Number(document.querySelector("#speed").textContent) > 35,
  );
  await page.waitForSelector("#overlay:visible", { timeout: 110000 });
  await page.keyboard.up("ArrowUp");
  assert.ok(await page.evaluate(() => window.turns > 10));
  assert.match(await page.innerText("#score"), /seconds/);
  assert.equal(
    await page
      .locator("#results strong")
      .evaluateAll((nodes) =>
        nodes.reduce((sum, node) => sum + parseInt(node.textContent), 0),
      ),
    37,
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(network, []);
  await page.screenshot({ path: "/tmp/levi-offline-finish.jpg" });
  console.log(
    "Offline file race finished; 0 HTTP(S) attempts; 0 page errors; 37 points",
  );
} finally {
  await browser.close();
}
