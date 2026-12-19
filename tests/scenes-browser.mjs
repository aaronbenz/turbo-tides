// Deterministic visual integration fixtures. Instrument only this test build;
// the shipped single-file bundle contains no simulation controls or test hooks.
import { build } from "vite";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const htmlPath = new URL("../dist/Scenes-test.html", import.meta.url);
const entry = new URL("../src/game.js", import.meta.url).pathname;
const built = await build({
  configFile: false,
  logLevel: "error",
  plugins: [
    {
      name: "visual-fixture",
      transform(code, id) {
        if (id === entry)
          return (
            code +
            `\nglobalThis.fixture = {
      get race(){return race}, get scene(){return scene}, get cars(){return cars},
      get cam(){return cam}, get effects(){return raceEffects},
      get passport(){return passport.read()}, get bank(){return totalStars},
      freeze(){renderer.setAnimationLoop(null); clearKeys()},
      render(dt=0){update(dt)},
      start(){start(); count=0; setMode("race"); race.time=20; update(0)},
      use(){useItem()},
      finish(){race.finished=true; race.player.finish=race.time; finish(); update(0)},
      cosmetic(id){applyCosmeticPreview(id); update(0)},
      award(item){
        race.item=item; race.normalizeItem(race.player);
        notify("itemAwarded",{actorId:0,itemId:item,serial:race.player.itemSerial});
      },
      road(d=80){
        race.pickups.forEach(o=>o.readyAt=Infinity); race.zones=[];
        race.cars.forEach((c,i)=>Object.assign(c,{d:d+i*12,x:(i%3-1)*3,lane:(i%3-1)*3,v:28,heading:frame(d+i*12).yaw,turn:0,finish:null,parked:false,shield:0,ghost:0,immune:0,think:100}));
        chaseYaw=race.player.heading; update(0);
      }
    };`
          );
      },
    },
  ],
  build: {
    write: false,
    minify: true,
    lib: { entry, formats: ["es"] },
    rollupOptions: { output: { codeSplitting: false } },
  },
});
const code = (Array.isArray(built) ? built[0] : built).output.find(
  (file) => file.type === "chunk",
).code;
const html = (
  await readFile(new URL("../dist/Turbo-Tides.html", import.meta.url), "utf8")
).replace(
  /<script type="module">[\s\S]*?<\/script>/,
  () =>
    '<script type="module">' +
    code.replaceAll("</script", "<\\/script") +
    "</script>",
);
await writeFile(htmlPath, html);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.tidesRejoinAssist = "false";
    localStorage.tidesMuted = "true";
  });
  await page.goto(htmlPath.href);
  await page.waitForFunction(() => !!window.fixture);
  const setup = async () =>
    page.evaluate(() => {
      fixture.freeze();
      fixture.start();
      fixture.road();
    });
  const shot = async (name) =>
    page.screenshot({ path: `/tmp/levi-w2-${name}.jpg`, quality: 90 });
  await setup();
  assert.ok(
    await page.evaluate(() => {
      const c = fixture.race.cars[5];
      c.d = fixture.race.player.d + 300;
      fixture.render();
      const model = fixture.cars[5];
      return (
        !model.visible &&
        model.position.distanceTo(fixture.cars[0].position) > 50
      );
    }),
  );
  await setup();
  await page.evaluate(() => {
    fixture.award("triple");
    fixture.render();
  });
  assert.equal(await page.getAttribute("#item", "data-phase"), "rolling");
  await shot("roulette");
  await page.evaluate(() => {
    fixture.race.time += 0.8;
    fixture.render();
  });
  assert.equal(await page.locator(".itemPips .full").count(), 3);
  await shot("triple");
  // Fresh presses reveal immediately. Holding gas survives J/Up and duplicates.
  await page.evaluate(() => {
    document.querySelector("#helpPitCrew").checked = true;
    document.querySelector("#helpPitCrew").dispatchEvent(new Event("change"));
  });
  await page.keyboard.down("Space");
  await page.keyboard.down("ArrowUp");
  await page.keyboard.down("j");
  assert.equal(await page.locator(".itemPips .full").count(), 2);
  await page.evaluate(() => {
    fixture.race.time += 1;
    fixture.render();
  });
  await page.keyboard.down("j");
  assert.equal(await page.locator(".itemPips .full").count(), 2);
  assert.ok(await page.locator('[data-action="gas"].held').count());
  await page.keyboard.up("ArrowUp");
  await page.keyboard.up("j");
  await page.keyboard.up("Space");
  // Mid-spin use and pause freeze are tested independently of settle timing.
  await setup();
  await page.evaluate(() => {
    fixture.award("triple");
    fixture.render();
  });
  await page.keyboard.press("ArrowUp");
  assert.equal(await page.locator(".itemPips .full").count(), 2);
  assert.equal(await page.getAttribute("#item", "data-phase"), "ready");
  await setup();
  await page.evaluate(() => {
    fixture.award("shield");
    fixture.render();
  });
  await page.keyboard.press("Escape");
  const paused = await page.innerHTML("#item");
  await page.evaluate(() => fixture.render(1));
  assert.equal(await page.innerHTML("#item"), paused);
  await setup();
  await page.evaluate(() => {
    fixture.award("bloom");
    fixture.use();
    fixture.render();
    if (!document.querySelector("#item .rankBadge.quiet"))
      throw Error("Resolving weather must reserve the next box pool");
    fixture.race.time += 1.25;
    fixture.race.step(0, {});
    fixture.render();
  });
  assert.ok(
    await page.evaluate(() =>
      fixture.race.cars
        .slice(1)
        .every((c) => c.shrinkUntil > fixture.race.time),
    ),
  );
  assert.ok(
    await page.evaluate(
      () => fixture.scene.getObjectByName("weather-roots").count > 0,
    ),
  );
  assert.equal(
    await page.evaluate(() => fixture.cars[1].userData.body.scale.x),
    0.65,
  );
  await shot("bloom");
  await setup();
  await page.evaluate(() => {
    fixture.road(110);
    fixture.race.cars.slice(1).forEach((c, i) => (c.d = 100 - i * 8));
    fixture.race.cars[1].item = "tempest";
    fixture.race.useFor(1);
    fixture.render();
  });
  assert.equal(await page.locator("#weatherWarning.targeted").count(), 1);
  assert.ok(
    await page.evaluate(
      () => fixture.scene.getObjectByName("tempest-ray").count === 1,
    ),
  );
  assert.equal(
    await page.evaluate(() => {
      const a = document.querySelector("#message").getBoundingClientRect();
      const b = document
        .querySelector("#weatherWarning")
        .getBoundingClientRect();
      return (
        a.top < b.bottom &&
        a.bottom > b.top &&
        a.left < b.right &&
        a.right > b.left
      );
    }),
    false,
  );
  await page.evaluate(() => {
    fixture.race.time += 0.5;
    fixture.render();
  });
  await shot("tempest-warning");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(resolve)),
  );
  await page.evaluate(() => {
    fixture.cam.fov = 73;
    fixture.render();
  });
  await shot("tempest-phone");
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(resolve)),
  );
  await setup();
  await page.evaluate(() => {
    fixture.award("comet");
    fixture.use();
    fixture.race.time += 0.1;
    fixture.render();
  });
  await shot("sail");
  await setup();
  await page.evaluate(() => {
    fixture.race.cars
      .slice(1)
      .forEach((c, i) => (c.d = fixture.race.player.d + 120 + i * 12));
    fixture.render();
  });
  assert.equal(await page.locator("#nextRival").isVisible(), true);
  await shot("chasing");
  await setup();
  await page.evaluate(() => {
    fixture.road(fixture.race.length * 0.55 - 40);
    fixture.render();
    fixture.race.time += 1.2;
    fixture.render();
  });
  assert.equal(
    await page.evaluate(
      () => fixture.scene.getObjectByName("whale-wake").count,
    ),
    1,
  );
  await shot("whale");
  await page.evaluate(() => {
    fixture.race.stars = 12;
    fixture.finish();
  });
  assert.equal(await page.locator("#finishHighlight").isVisible(), true);
  assert.equal(await page.locator("#again").isEnabled(), true);
  assert.equal(
    await page.evaluate(() => fixture.passport.stamps.includes(0)),
    true,
  );
  const bank = await page.evaluate(() => fixture.passport.totalStars);
  // Store itself rejects a repeat presentation of the same actual finish.
  await shot("finish");
  await page.evaluate(() => fixture.finish());
  assert.equal(await page.evaluate(() => fixture.passport.totalStars), bank);
  assert.equal(await page.evaluate(() => fixture.bank), 12);
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#overlay").isVisible(), false);
  assert.equal(await page.evaluate(() => fixture.passport.totalStars), bank);
  await page.evaluate(() => {
    fixture.freeze();
    fixture.cosmetic("windFin");
  });
  assert.ok(
    await page.evaluate(() =>
      fixture.cars[0].userData.body.children.some(
        (c) => c.visible && c.geometry?.type === "ConeGeometry",
      ),
    ),
  );
  for (const id of ["wakeTrail", "sparkTrail"]) {
    await page.evaluate((id) => {
      fixture.race.player.v = 28;
      fixture.cosmetic(id);
    }, id);
    assert.deepEqual(
      await page.evaluate(() => {
        const trail = fixture.cars[0].getObjectByName("cosmetic-trail");
        return { instanced: trail.isInstancedMesh, count: trail.count };
      }),
      { instanced: true, count: 16 },
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "Visual integration: roulette, early use, triple hold, pause, Bloom, Tempest, whale, finish/passport/Next and live cosmetic passed; 0 page errors",
  );
} finally {
  await browser.close();
  await unlink(htmlPath).catch(() => {});
}
