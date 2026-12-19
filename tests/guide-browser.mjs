import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await p.addInitScript(() => {
    if (localStorage.getItem("tidesRejoinAssist") === null)
      localStorage.tidesRejoinAssist = "false";
  });
  await p.goto(new URL("../dist/Turbo-Tides.html", import.meta.url).href);
  await p.click("#play");
  const guide = p.locator("#keyGuide");
  await guide.waitFor({ timeout: 2500 });
  await p.waitForSelector("#pause");
  const active = async (...names) =>
    assert.deepEqual(
      await guide
        .locator(".held:visible")
        .evaluateAll((nodes) => nodes.map((n) => n.dataset.action).sort()),
      names.sort(),
    );
  // Easy driving is the default: Space is gas, up uses the item.
  assert.equal(await p.locator("#tips .easyOnly").first().isVisible(), false);
  await p.keyboard.down("Space");
  await p.keyboard.down("ArrowLeft");
  await active("gas", "left");
  assert.equal(await p.innerText("#upCap em:visible"), "Item");
  await p.screenshot({ path: "/tmp/levi-easy.jpg" });
  await p.keyboard.up("Space");
  await p.keyboard.up("ArrowLeft");
  await p.keyboard.down("ArrowUp");
  await active("item");
  await p.keyboard.up("ArrowUp");
  await p.keyboard.press("Escape");
  assert.equal(await p.isChecked("#pauseEasy"), true);
  await p.uncheck("#pauseEasy");
  await p.click("#again");
  await p.keyboard.down("ArrowUp");
  await p.keyboard.down("ArrowLeft");
  await active("gas", "left");
  assert.equal(await p.innerText("#upCap em:visible"), "Gas");
  assert.ok(await guide.locator(".space").isHidden());
  assert.equal(
    await guide
      .locator("circle.middle")
      .evaluate((el) => getComputedStyle(el).stroke),
    "rgb(255, 255, 255)",
  );
  await p.screenshot({ path: "/tmp/levi-keys.jpg" });
  await p.keyboard.up("ArrowLeft");
  await p.keyboard.down("ArrowRight");
  await active("gas", "right");
  await p.keyboard.up("ArrowUp");
  await p.keyboard.up("ArrowRight");
  await p.keyboard.down("ArrowDown");
  await active("brake");
  await p.keyboard.up("ArrowDown");
  await p.keyboard.down("w");
  await active("gas");
  await p.keyboard.press("Escape");
  await p.keyboard.up("w");
  await active();
  await p.screenshot({ path: "/tmp/levi-pit.jpg" });
  await p.uncheck("#pauseKeys");
  await p.click("#again");
  assert.ok(await guide.isHidden());
  await p.reload();
  await p.click("#help");
  assert.equal(await p.isChecked("#helpKeys"), false);
  assert.equal(await p.isChecked("#helpEasy"), false);
  await p.check("#helpEasy");
  await p.check("#helpKeys");
  for (const id of ["PitCrew", "Rejoin", "Gentle"]) await p.check("#help" + id);
  assert.equal(await p.evaluate(() => localStorage.tidesGentleEffects), "true");
  await p.click("#close");
  await p.reload();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.click("#help");
  for (const id of ["PitCrew", "Rejoin", "Gentle"])
    assert.equal(await p.isChecked("#help" + id), true);
  await p.click("#close");
  await p.click("#play");
  await guide.waitFor();
  await p.screenshot({ path: "/tmp/levi-smallkeys.jpg" });
  for (const [width, height] of [
    [390, 844],
    [1280, 720],
    [1024, 768],
    [800, 600],
    [1366, 600],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height });
    const overlaps = await guide.evaluate((el) => {
      const a = el.getBoundingClientRect();
      return [
        ...document.querySelectorAll("#board, #dial, #touch, #item, #progress"),
      ]
        .filter((n) => {
          const b = n.getBoundingClientRect();
          return (
            b.width &&
            b.left < a.right &&
            b.right > a.left &&
            b.top < a.bottom &&
            b.bottom > a.top
          );
        })
        .map((n) => n.id);
    });
    assert.deepEqual(overlaps, [], width + "x" + height + " " + overlaps);
  }
  await p.setViewportSize({ width: 1280, height: 720 });
  await p.waitForSelector("#pause:visible");
  await p.keyboard.press("Escape");
  for (const id of ["PitCrew", "Rejoin", "Gentle"]) {
    assert.equal(await p.isChecked("#pause" + id), true);
    await p.uncheck("#pause" + id);
    assert.equal(await p.isChecked("#help" + id), false);
  }
  assert.equal(
    await p.evaluate(() => localStorage.tidesGentleEffects),
    "false",
  );
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.waitForFunction(
    () => document.documentElement.dataset.reducedMotion === "true",
  );
  console.log(
    "Guide inputs, all settings pairs, persistence, OS motion and phone passed",
  );
} finally {
  await browser.close();
}
