import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { installWheel } from "./wheel.mjs";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.tidesRejoinAssist = "false";
    localStorage.tidesPitCrew = "true";
    localStorage.tidesGentleEffects = "true";
    localStorage.tidesMuted = "true";
    Math.random = () => 123 / 4294967296;
  });
  await page.addInitScript(installWheel);
  await page.goto(new URL("../dist/Turbo-Tides.html", import.meta.url).href);
  assert.equal(
    await page.locator("html").getAttribute("data-controls"),
    "easy",
  );
  assert.equal(
    await page.locator("html").getAttribute("data-reduced-motion"),
    "true",
  );
  await page.click("#play");
  await page.waitForSelector("#pause:visible");
  await page.evaluate(() => {
    window.drive = true;
  });
  await page.keyboard.down("Space");
  await page.waitForSelector("#item.ready", { timeout: 12000 });
  assert.equal(await page.locator(".token").count(), 0);
  const slot = page.locator("#item");
  const id = await slot.getAttribute("data-slot");
  const before = id === "triple" ? 3 : 1;
  // A parent and child can press together; only one activation reaches the slot.
  await page.keyboard.down("ArrowUp");
  await page.keyboard.down("j");
  if (before === 3) {
    assert.match(await slot.getAttribute("aria-label"), /2 charges/);
    await page.waitForTimeout(400);
    // Real repeat events, plus duplicate synthetic down events, cannot spend pips.
    await page.keyboard.down("j");
    await page.evaluate(() =>
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyJ" })),
    );
    assert.match(await slot.getAttribute("aria-label"), /2 charges/);
    await page.keyboard.up("j");
    await page.keyboard.press("j");
    assert.match(await slot.getAttribute("aria-label"), /1 charges/);
    await page.waitForTimeout(350);
    await page.keyboard.up("ArrowUp");
    await page.keyboard.press("ArrowUp");
  }
  assert.equal(await slot.getAttribute("data-slot"), "empty");
  assert.ok(await slot.isDisabled());
  const held = await page.locator('#keyGuide [data-action="gas"].held').count();
  assert.ok(held > 0, "Space remains gas while Up uses the shared item");
  await page.keyboard.press("k");
  assert.equal(await slot.getAttribute("data-slot"), "empty");
  await page.keyboard.up("ArrowUp");
  await page.keyboard.up("j");
  await page.keyboard.up("Space");
  await page.keyboard.press("Escape");
  await page.screenshot({ path: "/tmp/levi-pit-crew-items.jpg" });
  assert.deepEqual(errors, []);
  console.log(
    `Easy gas + Up/J item, no repeats, K horn, muted Gentle effects passed (${id})`,
  );
} finally {
  await browser.close();
}
