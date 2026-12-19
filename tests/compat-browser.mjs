import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

// Older browsers: the :has() fallback must agree with native :has() in every
// state we can reach, and a browser that can't draw the track gets a clear
// explanation instead of a broken page.
const file = pathToFileURL("dist/Turbo-Tides.html").href;
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const ready = (page) =>
  page.waitForFunction(
    () => document.querySelector("#play")?.disabled === false,
    null,
    { timeout: 30000 },
  );
// Compare every fallback class with what native :has() says right now.
const agree = (page) =>
  page.evaluate(() => {
    const wrong = [];
    for (const p of window.__ttHasPatterns) {
      const subject = p.subject.replace(/\.ttHas\d+/g, "") || "*";
      for (const el of document.querySelectorAll(subject)) {
        const native = el.matches(`${subject}:has(${p.relative})`);
        if (native !== el.classList.contains(p.cls))
          wrong.push(`${subject}:has(${p.relative}) native=${native}`);
      }
    }
    return { count: window.__ttHasPatterns.length, wrong };
  });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.__ttForceHasShim = true;
    localStorage.clear();
  });
  await page.goto(file);
  await ready(page);
  const flush = () => page.evaluate(() => new Promise(requestAnimationFrame));
  await flush();
  let state = await agree(page);
  assert.ok(state.count >= 18, `only ${state.count} :has() rules converted`);
  assert.deepEqual(state.wrong, [], "home");
  await page.click("#help");
  await flush();
  assert.deepEqual((await agree(page)).wrong, [], "guide open");
  await page.click("#close");
  await page.click("#play");
  for (const ms of [1500, 3000, 6000]) {
    await page.waitForTimeout(ms);
    await page.keyboard.down("Space");
    await page.keyboard.down("ArrowLeft");
    await page.waitForTimeout(400);
    await flush();
    state = await agree(page);
    assert.deepEqual(state.wrong, [], `racing ${ms}`);
    await page.keyboard.up("ArrowLeft");
  }
  await page.keyboard.up("Space");
  await page.screenshot({ path: "/tmp/levi-compat-shim.jpg", quality: 80 });
  assert.deepEqual(errors, []);
  console.log(
    `compat: ${state.count} :has() rules agree with native in every state`,
  );

  // No WebGL 2 (old Safari, blocked graphics): explain and name alternatives.
  const old = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await old.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return kind === "webgl2" ? null : get.call(this, kind, ...rest);
    };
  });
  await old.goto(file);
  await old.waitForSelector("#tooOld", { timeout: 10000 });
  const text = await old.textContent("#tooOld");
  for (const words of [
    "needs a newer browser",
    "3D race track",
    "Google Chrome",
    "Firefox",
    "Safari 15 or newer",
  ])
    assert.ok(text.includes(words), `card missing "${words}"`);
  await old.screenshot({ path: "/tmp/levi-compat-too-old.jpg", quality: 80 });
  await old.click("#tooOldTry");
  assert.equal(await old.locator("#tooOld").count(), 0);
  console.log("compat: unsupported browser sees the explanation card");

  // A capable browser never sees the card, even after the start watchdog.
  assert.equal(await page.locator("#tooOld").count(), 0);
} finally {
  await browser.close();
}
