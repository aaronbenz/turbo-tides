// Real keyboard driving of the shipped offline HTML. No game fixture, state
// assignments, item injection or position teleports. The minimap is the sensor.
import { chromium } from "playwright-core";
import { writeFile, access } from "node:fs/promises";
import assert from "node:assert/strict";
import { installWheel } from "./wheel.mjs";
const squash = process.argv.includes("--squash");
const browser = await chromium.launch({
  channel: "chrome",
  headless: false,
  args: ["--enable-gpu"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.tidesMuted = "true";
    localStorage.tidesRejoinAssist = "true";
    const raf = requestAnimationFrame.bind(window);
    let clock = performance.now();
    window.raceRate = 3;
    window.requestAnimationFrame = (callback) =>
      raf(function tick(t) {
        if (window.holdFrames) return raf(tick);
        callback((clock += Math.min(100, (1000 / 60) * window.raceRate)));
      });
  });
  await page.addInitScript(installWheel);
  await page.goto(new URL("../dist/Turbo-Tides.html", import.meta.url).href);
  await page.waitForSelector("#play:enabled");
  assert.equal(await page.evaluate(() => typeof window.gfx), "undefined");
  assert.equal(await page.evaluate(() => typeof window.fixture), "undefined");
  const shot = async (name) =>
    page.screenshot({ path: `/tmp/levi-gfx-int-${name}.jpg`, quality: 92 });
  if (!squash) {
    const courseCount = process.argv.includes("--finish") ? 1 : 4;
    for (let course = 0; course < courseCount; course++) {
      if (course) await page.click("#exit");
      await page.click(`#tracks button:nth-child(${course + 1})`);
      await page.evaluate(() => {
        window.raceRate = 1;
        window.drive = false;
      });
      await page.click("#play");
      if (course === 0) {
        await page.waitForTimeout(500);
        await shot("countdown-flyover");
      }
      await page.waitForSelector("#pause:visible");
      await page.evaluate(() => {
        window.drive = true;
        window.raceRate = 3;
      });
      await page.keyboard.down("Space");
      const near = [103, 85, 114, 124][course];
      await page.waitForFunction(
        (n) =>
          window.wheelState?.closest >= n && window.wheelState?.closest < n + 9,
        near,
        { timeout: 90000 },
      );
      await page.evaluate(() => {
        window.holdFrames = true;
      });
      await shot(`landmark-${course}`);
      console.log(
        "DRIVEN landmark",
        course,
        await page.evaluate(() => ({
          wheel: window.wheelState,
          speed: document.querySelector("#speed").textContent,
        })),
      );
      await page.evaluate(() => {
        window.holdFrames = false;
      });
      await page.waitForSelector("#overlay:visible", { timeout: 150000 });
      await page.keyboard.up("Space");
      if (course === 0) {
        await page.waitForTimeout(550);
        await shot("driven-finish-orbit");
      }
    }
  } else {
    await page.evaluate(() => {
      window.squashCapture = null;
      window.drivenEvents = [];
      new MutationObserver(() => {
        const message = document.querySelector("#message").textContent;
        if (message !== "SPLAT!" && message !== "Squished! Spring back!")
          window.lastCaptureMessage = "";
        if (message !== window.lastMessage) {
          window.lastMessage = message;
          window.drivenEvents.push({
            message,
            time: performance.now(),
            item: document.querySelector("#item").dataset.slot,
            rank: document.querySelector("#rank").textContent,
          });
        }
        if (
          window.lastCaptureMessage !== message &&
          !window.squashCapture &&
          (message === "SPLAT!" || message === "Squished! Spring back!")
        ) {
          window.lastCaptureMessage = message;
          window.squashCapture = message === "SPLAT!" ? "rival" : "levi";
          window.holdFrames = true;
        }
      }).observe(document.querySelector("#hud"), {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["data-slot"],
      });
    });
    // Ordinary races, boxes and AI item choices. Hold on to Bloom until traffic
    // is visible; other items are used with normal fresh presses.
    const captured = new Set();
    if (process.argv.includes("--resume"))
      for (const side of ["rival", "levi"])
        try {
          await access(`/tmp/levi-gfx-int-driven-squash-${side}.jpg`);
          captured.add(side);
        } catch {}
    // Cruise keeps the driver ahead of an AI that can use Bloom. Once one
    // direction is captured, stop spending defensive prizes to allow the hit.
    let cruising = false;
    for (let attempt = 0; attempt < 12 && captured.size < 2; attempt++) {
      if (attempt) {
        await page.evaluate(() => {
          window.holdFrames = false;
          window.squashCapture = null;
          window.drive = false;
        });
        if (await page.locator("#overlay").isHidden())
          await page.keyboard.press("Escape");
        await page.click("#exit");
      }
      if (captured.has("rival") && !cruising) {
        for (let i = 0; i < 3; i++) await page.click("#level");
        cruising = true;
      }
      await page.click("#play");
      await page.waitForSelector("#pause:visible");
      await page.evaluate(() => {
        window.drive = true;
        window.raceRate = 3;
      });
      await page.keyboard.down("Space");
      const until = Date.now() + 90000;
      let lastUse = 0;
      while (
        Date.now() < until &&
        (await page.locator("#overlay").isHidden())
      ) {
        const info = await page.evaluate(() => ({
          capture: window.squashCapture,
          item: document.querySelector("#item").dataset.slot,
          ready: document.querySelector("#item").classList.contains("ready"),
          effect: document.querySelector("#effect").textContent,
          rank: document.querySelector("#rank").textContent,
          near: [...document.querySelectorAll(".badge")].filter(
            (e) => !e.hidden,
          ).length,
          events: window.drivenEvents.slice(-3),
        }));
        if (info.capture) {
          if (!captured.has(info.capture)) {
            await page.waitForTimeout(200);
            await shot(`driven-squash-${info.capture}`);
            captured.add(info.capture);
            console.log(
              "REAL SQUASH",
              info.capture,
              JSON.stringify(info.events),
            );
          }
          await page.evaluate(() => {
            window.holdFrames = false;
            window.squashCapture = null;
          });
        }
        if (captured.has("rival") && !captured.has("levi")) {
          if (info.effect.startsWith("Tiny"))
            await page.keyboard.down("ArrowDown");
          else await page.keyboard.up("ArrowDown");
        }
        if (
          !captured.has("rival") &&
          info.ready &&
          Date.now() - lastUse > 500
        ) {
          if (info.item !== "bloom" || info.near > 0) {
            await page.keyboard.press("ArrowUp");
            lastUse = Date.now();
            console.log("USE", attempt, info.item, info.rank);
          }
        }
        if (captured.size === 2) break;
        await page.waitForTimeout(100);
      }
      await page.keyboard.up("Space");
      await page.keyboard.up("ArrowDown");
      console.log("ATTEMPT", attempt, "captures", [...captured]);
    }
    await writeFile(
      "/tmp/levi-gfx-int-driven-events.json",
      JSON.stringify(await page.evaluate(() => window.drivenEvents), null, 2),
    );
    assert.equal(
      captured.size,
      2,
      "Both natural squash directions must be driven",
    );
  }
  assert.deepEqual(errors, []);
  console.log("Driven integrated game passed");
} finally {
  await browser.close();
}
