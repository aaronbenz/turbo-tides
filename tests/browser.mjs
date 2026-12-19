import { installWheel } from "./wheel.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  page.on("pageerror", (err) => console.log(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 250));
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  // These races drive with the classic arrow layout.
  await page.addInitScript(() => (localStorage.tidesControls = "classic"));
  await page.addInitScript(installWheel);
  await page.addInitScript(() => (localStorage.tidesRejoinAssist = "false"));
  await page.goto(new URL("../dist/Turbo-Tides.html", import.meta.url).href);
  await page.waitForSelector("#play:enabled", { timeout: 12000 });
  const shot = async (name) => {
    await page.waitForTimeout(550);
    await page.screenshot({ path: "/tmp/levi-" + name + ".jpg", quality: 85 });
  };
  await shot("home");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#pause:visible");
  await shot("race");
  assert.equal(await page.innerText("#speed"), "0");
  assert.match(
    await page.getAttribute("#item", "aria-label"),
    /^Empty item slot/,
  );
  await page.keyboard.press("Space");
  assert.ok(await page.locator("#item").isDisabled());
  const start = await page.evaluate(() => window.dial.heading);
  await page.evaluate(() => {
    window.pickupTokenSeen = false;
    const observer = new MutationObserver(() => {
      if (document.querySelector(".token svg")) {
        window.pickupTokenSeen = true;
        observer.disconnect();
      }
    });
    observer.observe(document.querySelector("#hud"), {
      childList: true,
      subtree: true,
    });
  });
  await page.keyboard.down("ArrowUp");
  await page.waitForFunction(
    () => document.querySelector("#speed").textContent > 50,
  );
  assert.ok(
    Math.abs(
      Math.sin((await page.evaluate(() => window.dial.heading)) - start),
    ) < 0.02,
  );
  await page.waitForSelector("#item.ready", { timeout: 8000 });
  await page.waitForFunction(() => window.pickupTokenSeen === true, null, {
    timeout: 2000,
  });
  await page.screenshot({ path: "/tmp/levi-pickup.jpg" });
  await page.waitForFunction(
    () => document.querySelector("#message").textContent === "Steer to rejoin",
    null,
    { timeout: 15000 },
  );
  await shot("miss");
  await page.keyboard.up("ArrowUp");

  await page.keyboard.press("Escape");
  assert.equal(await page.innerText("#headline"), "Pit stop");
  await page.click("#again");
  await page.evaluate(() => {
    window.drive = true;
  });
  await page.keyboard.down("ArrowUp");
  await page.waitForFunction(
    () => document.querySelector("#item").classList.contains("ready"),
    null,
    { timeout: 15000 },
  );
  await page.keyboard.press("Space");
  await page.waitForFunction(
    () => Number(document.querySelector("#speed").textContent) > 35,
    null,
    { timeout: 5000 },
  );
  await page.waitForFunction(
    () => !document.querySelector("#overlay").hidden,
    null,
    { timeout: 155000 },
  );
  await page.keyboard.up("ArrowUp");
  await shot("finish");
  assert.ok(await page.evaluate(() => window.turns > 10));
  assert.match(await page.innerText("#score"), /seconds/);
  await page.click("#exit");
  await page.click("#paint button:nth-child(2)");
  assert.equal(
    await page.getAttribute("#paint button:nth-child(2)", "aria-pressed"),
    "true",
  );
  assert.deepEqual(errors, []);
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("phone");
  assert.ok(
    await page.evaluate(() => {
      const r = document.querySelector("#play").getBoundingClientRect();
      return r.left > 0 && r.right < innerWidth && r.bottom < innerHeight;
    }),
  );
} finally {
  await browser.close();
}
