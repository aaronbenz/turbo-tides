import { writeFile } from "node:fs/promises";
import { createCupDiagnostics } from "./cup-diagnostics.mjs";
import { installWheel } from "./wheel.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const diagnostic =
  process.env.TIDES_CUP_DIAGNOSTICS === "1"
    ? await createCupDiagnostics()
    : null;
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1060, height: 640 } });
  const errors = [];
  p.on("pageerror", (e) => {
    console.log(e.message);
    errors.push(e.message);
  });
  await p.addInitScript(() => {
    const raf = requestAnimationFrame.bind(window);
    let t = performance.now();
    window.requestAnimationFrame = (cb) => raf(() => cb((t += 100)));
  });
  // These races drive with the classic arrow layout.
  await p.addInitScript(() => (localStorage.tidesControls = "classic"));
  await p.addInitScript(installWheel);
  await p.addInitScript(() => (localStorage.tidesRejoinAssist = "false"));
  await p.goto(
    diagnostic?.url ??
      new URL("../dist/Turbo-Tides.html", import.meta.url).href,
  );
  await p.click("#help");
  assert.equal(await p.locator("#catalog svg").count(), 11);
  await p.screenshot({ path: "/tmp/levi-guide.jpg" });
  await p.click("#close");
  await p.click("#level");
  assert.match(await p.innerText("#level"), /Pro/);
  for (const [i, name] of [
    "Palm Bay",
    "Copper Canyon",
    "Neon Heights",
    "Glacier Run",
  ].entries()) {
    await p.click(i ? "#again" : "#play");
    await p.waitForSelector("#pause:visible");
    assert.match(await p.innerText("#stage"), new RegExp(name));
    if (diagnostic)
      console.log(
        "START",
        name,
        await p.evaluate(() => ({
          wheel: window.wheelState,
          state: window.cupProbe?.(),
        })),
      );
    await p.evaluate(() => {
      window.drive = true;
      window.turns = 0;
    });
    await p.keyboard.down("ArrowUp");
    await p.waitForSelector("#item.ready");
    assert.equal(await p.locator("#item").isEnabled(), true);
    assert.match(await p.innerText("#item"), /SPACE/);
    const slot = p.locator("#item");
    const id = await slot.getAttribute("data-slot");
    const charges = id === "triple" ? 3 : 1;
    for (let remaining = charges - 1; remaining >= 0; remaining--) {
      await p.keyboard.press("Space");
      if (remaining) {
        assert.equal(await slot.getAttribute("data-slot"), "triple");
        assert.match(
          await slot.getAttribute("aria-label"),
          new RegExp(remaining + " charges"),
        );
        await p.waitForTimeout(350);
      }
    }
    assert.equal(await p.getAttribute("#item", "data-slot"), "empty");
    assert.ok(await p.locator("#item").isDisabled());
    await p.waitForTimeout(850);
    await p.screenshot({ path: "/tmp/levi-track" + i + ".jpg" });
    try {
      await p.waitForFunction(
        () => !document.querySelector("#overlay").hidden || window.cupStall,
        null,
        { timeout: 110000 },
      );
      if (await p.evaluate(() => !!window.cupStall))
        throw Error(
          "Racing gas is held but progress has stalled for 20 racing seconds",
        );
    } catch (error) {
      const state = await p.evaluate(() => ({
        current: window.cupProbe?.(),
        stalled: window.cupStall,
        history: window.cupHistory,
        driver: window.dial,
        wheel: window.wheelState,
        message: document.querySelector("#message").textContent,
        effect: document.querySelector("#effect").textContent,
      }));
      const stem = "/tmp/levi-cup-stall-" + i;
      await p.screenshot({ path: stem + ".jpg" });
      await writeFile(stem + ".json", JSON.stringify(state, null, 2));
      console.error("STALL", JSON.stringify(state.current ?? state));
      throw error;
    }
    assert.ok(await p.evaluate(() => window.turns > 10));
    await p.keyboard.up("ArrowUp");
    const sum = await p
      .locator("#results strong")
      .evaluateAll((cells) =>
        cells.reduce((s, e) => s + parseInt(e.textContent), 0),
      );
    console.log(name, await p.innerText("#headline"), sum);
    assert.equal(sum, (i + 1) * 37);
    await p.screenshot({ path: "/tmp/levi-end" + i + ".jpg" });
  }
  assert.equal(await p.innerText("#again"), "New cup");
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  await diagnostic?.dispose();
}
