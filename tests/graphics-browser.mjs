// One GPU-enabled Chrome, fixed crowded race, no server and no shipped hooks.
import { build } from "vite";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const baseline = process.argv.includes("--baseline");
const base = "c8c394b36af85e9741c8ec12c8224bac6ebbdf48";
const srcRoot = new URL("../src/", import.meta.url).pathname;
const entry = new URL("../src/game.js", import.meta.url).pathname;
const htmlPath = new URL("../dist/Graphics-test.html", import.meta.url);
const built = await build({
  configFile: false,
  logLevel: "error",
  plugins: [
    {
      name: "graphics-fixture",
      transform(code, id) {
        // Reproduce the frozen packet base without another checkout or editing
        // the worktree. Only the temporary test bundle receives these sources.
        if (baseline && id.startsWith(srcRoot) && /\.m?js$/.test(id))
          code = execFileSync(
            "git",
            ["show", `${base}:levigame/src/${id.slice(srcRoot.length)}`],
            { encoding: "utf8" },
          );
        if (id !== entry)
          return baseline && id.startsWith(srcRoot) ? code : undefined;
        return (
          code +
          `\nglobalThis.gfx = {
        get race(){return race}, get scene(){return scene}, get cam(){return cam},
        get cars(){return cars}, get renderer(){return renderer},
        get mode(){return mode}, get audio(){return audio},
        freeze(){renderer.setAnimationLoop(null);clearKeys()},
        render(dt=0){update(dt)}, notify,
        start(){start()}, raceMode(){count=0;setMode("race");race.time=20},
        road(d=80){
          race.pickups.forEach(o=>o.readyAt=Infinity);race.zones=[];
          race.cars.forEach((c,i)=>Object.assign(c,{d:d+i*5,x:(i%3-1)*3,lane:(i%3-1)*3,v:28,heading:frame(d+i*5).yaw,turn:0,finish:null,parked:false,shield:0,ghost:0,immune:0,think:100}));
          chaseYaw=race.player.heading;update(0);
        },
        finish(){race.finished=true;race.player.finish=race.time;finish();update(0)},
        track(index){loadTrack(index);setup()},
        ${
          baseline
            ? ""
            : `get shot(){return shot}, get quality(){return quality},
        get director(){return director}, get postTarget(){return postTarget},
        get spectacles(){return worldSpectacles}, get effectPreferences(){return effectPreferences},
        draw:renderFrame,
        ratio(r){renderer.setPixelRatio(r);renderer.setSize(innerWidth,innerHeight,false);postTarget.setSize(innerWidth*r,innerHeight*r);postUniforms.pixel.value.set(1/postTarget.width,1/postTarget.height)},
        async sound(cue){
          const context=new OfflineAudioContext(1,88200,44100);
          const synth=createAudio({context});
          const played=synth.cue(cue);
          const rendered=await context.startRendering();
          const samples=rendered.getChannelData(0);
          let peak=0,energy=0;
          for(const v of samples){peak=Math.max(peak,Math.abs(v));energy+=v*v}
          const voices=synth.voiceCount;synth.dispose();
          return {played,peak,energy,voices};
        },`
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
  (f) => f.type === "chunk",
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
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    headless: false,
    args: ["--enable-gpu", "--disable-background-timer-throttling"],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.tidesMuted = "true";
    localStorage.tidesRejoinAssist = "false";
  });
  await page.goto(htmlPath.href);
  await page.waitForFunction(() => !!window.gfx);
  await page.evaluate(() => {
    gfx.freeze();
    gfx.start();
    gfx.raceMode();
    gfx.road();
  });
  const metrics = await page.evaluate(async () => {
    const renderer = gfx.renderer,
      gl = renderer.getContext();
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    for (let i = 0; i < 30; i++) gfx.render(0);
    const counts = {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    };
    const times = [];
    for (let i = 0; i < 80; i++) {
      const start = performance.now();
      renderer.render(gfx.scene, gfx.cam);
      gl.finish();
      times.push(performance.now() - start);
      if (i % 10 === 0) await new Promise(requestAnimationFrame);
    }
    times.sort((a, b) => a - b);
    return {
      ...counts,
      renderer: debug
        ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER),
      medianMs: times[40],
      p95Ms: times[76],
    };
  });
  console.log(
    JSON.stringify({ baseline, viewport: "1280x720, DPR 1", metrics }, null, 2),
  );
  await writeFile(
    `/tmp/levi-gfx-int-${baseline ? "before" : "after"}.json`,
    JSON.stringify(metrics, null, 2),
  );
  await page.screenshot({
    path: `/tmp/levi-gfx-int-${baseline ? "before" : "after"}.jpg`,
    quality: 90,
  });
  if (!baseline) {
    const courses = await page.evaluate(() => {
      const results = [];
      for (let index = 0; index < 4; index++) {
        gfx.track(index);
        gfx.start();
        gfx.director.skip();
        gfx.raceMode();
        gfx.road(gfx.race.length * [0.55, 0.45, 0.6, 0.65][index] - 26);
        gfx.race.pickups
          .filter((o) => o.type === "star")
          .forEach((o) => (o.readyAt = 0));
        gfx.race.item = "bloom";
        gfx.race.use();
        gfx.render();
        gfx.race.time += 0.4;
        gfx.render();
        const info = gfx.renderer.info.render;
        results.push({
          course: index,
          calls: info.calls,
          triangles: info.triangles,
        });
      }
      gfx.track(0);
      gfx.start();
      gfx.director.skip();
      gfx.raceMode();
      gfx.road();
      return results;
    });
    console.log("Integrated crowded courses", JSON.stringify(courses));
    await writeFile(
      "/tmp/levi-gfx-int-courses.json",
      JSON.stringify(courses, null, 2),
    );
    const benchmark = await page.evaluate(async () => {
      const gl = gfx.renderer.getContext();
      const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
      const pixel = new Uint8Array(4),
        results = [];
      const frame = async (post) => {
        const query = ext ? gl.createQuery() : null;
        if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
        const start = performance.now();
        gfx.draw(post);
        if (query) gl.endQuery(ext.TIME_ELAPSED_EXT);
        // A readback, unlike JS submission timing, waits for GPU completion.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        const wall = performance.now() - start;
        let gpu = null;
        if (query) {
          for (
            let tries = 0;
            tries < 60 &&
            !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE);
            tries++
          )
            await new Promise(requestAnimationFrame);
          if (
            gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE) &&
            !gl.getParameter(ext.GPU_DISJOINT_EXT)
          )
            gpu = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
          gl.deleteQuery(query);
        }
        return { wall, gpu };
      };
      for (const ratio of [1, 1.6]) {
        gfx.ratio(ratio);
        for (let i = 0; i < 30; i++) gfx.draw(true);
        const on = [],
          off = [];
        for (let i = 0; i < 80; i++) {
          // Alternate order so thermal/background changes affect both equally.
          if (i % 2) {
            on.push(await frame(true));
            off.push(await frame(false));
          } else {
            off.push(await frame(false));
            on.push(await frame(true));
          }
          if (i % 8 === 0) await new Promise(requestAnimationFrame);
        }
        const stats = (list, key) => {
          const values = list
            .map((s) => s[key])
            .filter(Number.isFinite)
            .sort((a, b) => a - b);
          return values.length
            ? {
                median: values[Math.floor(values.length / 2)],
                p95: values[Math.floor(values.length * 0.95)],
              }
            : null;
        };
        const post = stats(on, "wall"),
          direct = stats(off, "wall");
        results.push({
          ratio,
          post,
          direct,
          addedMedianMs: post.median - direct.median,
          gpuPost: stats(on, "gpu"),
          gpuDirect: stats(off, "gpu"),
        });
      }
      gfx.ratio(1);
      gfx.render();
      return {
        method:
          "80 alternating pairs per DPR, headed hardware Chrome, synchronized 1px readback; timer query when available",
        timerQuery: !!ext,
        results,
      };
    });
    console.log(
      JSON.stringify({ chrome: await browser.version(), benchmark }, null, 2),
    );
    await writeFile(
      "/tmp/levi-gfx-int-performance.json",
      JSON.stringify(
        {
          chrome: await browser.version(),
          renderer: metrics.renderer,
          benchmark,
        },
        null,
        2,
      ),
    );
    for (const result of benchmark.results)
      assert.ok(
        result.addedMedianMs < 2,
        `Post cost ${result.addedMedianMs} ms at DPR ${result.ratio}`,
      );
    for (const result of benchmark.results)
      if (result.gpuPost && result.gpuDirect)
        assert.ok(
          result.gpuPost.median - result.gpuDirect.median < 2,
          `GPU post cost at DPR ${result.ratio}`,
        );

    const shot = async (name) =>
      page.screenshot({ path: `/tmp/levi-gfx-int-${name}.jpg`, quality: 90 });
    const setup = async () =>
      page.evaluate(() => {
        gfx.start();
        gfx.director.skip();
        gfx.raceMode();
        gfx.road();
      });
    const visible = async (id = 0) =>
      assert.ok(
        await page.evaluate((id) => {
          const v = gfx.cars[id].position.clone();
          v.y += 1;
          v.project(gfx.cam);
          return Math.abs(v.x) < 0.92 && Math.abs(v.y) < 0.95 && v.z < 1;
        }, id),
        `car ${id} stays in view`,
      );
    await page.evaluate(() => {
      gfx.start();
      gfx.render(0.65);
    });
    assert.equal(await page.evaluate(() => gfx.shot.phase), "flyover");
    assert.equal(await page.locator("#raceCountdown b").textContent(), "3");
    await page.waitForTimeout(200);
    await shot("flyover");
    await page.keyboard.down("Space");
    assert.equal(await page.evaluate(() => gfx.shot.phase), "chase");
    await page.keyboard.up("Space");
    await page.evaluate(() => {
      gfx.start();
      for (let i = 0; i < 30; i++) gfx.render(0.1);
      gfx.render(0.12);
    });
    assert.equal(await page.evaluate(() => gfx.shot.phase), "dive");
    assert.equal(await page.evaluate(() => gfx.mode), "race");
    await visible();
    await shot("go-dive");
    const beforeGas = await page.evaluate(() => gfx.race.player.d);
    await page.keyboard.down("Space");
    await page.evaluate(() => gfx.render(0.1));
    assert.ok(await page.evaluate((d) => gfx.race.player.d > d, beforeGas));
    assert.equal(await page.evaluate(() => gfx.shot.phase), "chase");
    await page.keyboard.up("Space");

    await setup();
    await page.evaluate(() => {
      gfx.notify("squash", {
        actorId: 2,
        targetIds: [1],
        endsAt: gfx.race.time + 1.8,
      });
      gfx.render(0.1);
    });
    assert.ok(await page.evaluate(() => Math.abs(gfx.shot.bounce) < 1e-8));
    assert.equal(
      await page.locator("#comicReaction").isHidden(),
      true,
      "AI-only squash does not distract Levi",
    );
    await page.evaluate(() => {
      gfx.race.item = "bloom";
      gfx.race.use();
      gfx.render();
      gfx.race.time += 1.21;
      gfx.race.step(0, {});
      gfx.render(0.08);
    });
    assert.ok(
      await page.evaluate(
        () =>
          gfx.shot.punch > 0 && gfx.race.cars[1].shrinkUntil > gfx.race.time,
      ),
    );
    await visible();
    assert.equal(
      await page.locator("#comicReaction").getAttribute("data-kind"),
      "bloom",
    );
    await shot("bloom-lightning");
    await page.evaluate(() => {
      gfx.race.cars[1].squashUntil = gfx.race.time + 1.4;
      gfx.race.cars[1].squashedBy = 0;
      gfx.notify("squash", {
        actorId: 0,
        targetIds: [1],
        endsAt: gfx.race.time + 1.4,
      });
      gfx.render(0.14);
    });
    assert.ok(await page.evaluate(() => gfx.shot.bounce > 0));
    await visible();
    assert.equal(
      await page.locator("#comicReaction strong").textContent(),
      "SPLAT!",
    );
    assert.ok(
      await page.evaluate(() => gfx.cars[1].userData.body.scale.y < 0.3),
    );
    await page.waitForTimeout(200);
    await shot("squash-bounce");
    await page.evaluate(() => {
      gfx.race.time += 1.5;
      gfx.notify("popUp", { actorId: 0, targetIds: [] });
      gfx.render(0.1);
    });
    await shot("pop-up");
    await page.evaluate(() => {
      gfx.race.time += 2;
      gfx.render(0.1);
      gfx.race.time += 0.5;
      gfx.render(0);
    });
    assert.equal(
      await page.evaluate(() => gfx.cars[1].userData.body.scale.x),
      1,
    );
    await shot("regrow");

    await setup();
    await page.evaluate(() => {
      gfx.race.player.height = 0;
      gfx.notify("landed", { actorId: 0 });
      gfx.render(0.08);
    });
    await visible();
    await shot("landing-thump");
    await setup();
    await page.evaluate(() => {
      gfx.race.boost = 2;
      gfx.race.player.v = 41;
      gfx.render(0.18);
    });
    await visible();
    assert.equal(await page.locator("#speedlines").isVisible(), true);
    await shot("boost-glow");
    await page.evaluate(() => {
      gfx.track(2);
      gfx.start();
      gfx.director.skip();
      gfx.raceMode();
      gfx.road();
    });
    await shot("neon-glow");

    await setup();
    await page.evaluate(() => {
      gfx.race.player.d = 3 * gfx.race.length;
      gfx.race.player.heading = 0;
      gfx.finish();
      gfx.render(0.45);
    });
    await visible();
    const finished = await page.evaluate(() => ({
      time: gfx.race.time,
      d: gfx.race.player.d,
      scores: document.querySelector("#results").textContent,
    }));
    await shot("finish-orbit");
    await page.evaluate(() => gfx.render(0.8));
    assert.deepEqual(
      await page.evaluate(() => ({
        time: gfx.race.time,
        d: gfx.race.player.d,
        scores: document.querySelector("#results").textContent,
      })),
      finished,
    );
    assert.equal(await page.locator("#again").isEnabled(), true);
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => gfx.mode), "count");
    await setup();
    await page.evaluate(() => {
      gfx.race.cars[3].finish = 19;
      gfx.finish();
    });
    assert.equal(await page.evaluate(() => gfx.shot.winnerId), 3);
    assert.deepEqual(
      await page.evaluate(() =>
        gfx.cars
          .map((car, i) => (car.visible ? i : null))
          .filter((i) => i !== null),
      ),
      [3],
      "winner remains clear of other finishers",
    );
    await visible(3);
    await shot("rival-winner");
    await page.setViewportSize({ width: 390, height: 844 });
    await setup();
    await page.evaluate(() => {
      gfx.finish();
      gfx.render(0.4);
    });
    await shot("finish-phone");
    assert.ok(
      await page.evaluate(() => {
        const v = gfx.cars[gfx.shot.winnerId].position.clone();
        v.y += 1;
        v.project(gfx.cam);
        const card = document
          .querySelector("#overlay .card")
          .getBoundingClientRect();
        return ((1 - v.y) * innerHeight) / 2 < card.top && Math.abs(v.x) < 0.9;
      }),
      "phone winner is above the results card",
    );
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await page.evaluate(() => gfx.render());
    await visible();
    await shot("finish-landscape");
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await setup();
    await page.evaluate(() => {
      gfx.race.boost = 2;
      gfx.race.player.v = 41;
      gfx.notify("weatherHit", {
        actorId: 0,
        targetIds: [1],
        itemId: "bloom",
        endsAt: gfx.race.time + 2.5,
      });
      gfx.notify("squash", { actorId: 0, targetIds: [1] });
      gfx.render(0.1);
    });
    assert.equal(await page.evaluate(() => gfx.cam.fov), 61);
    assert.equal(
      await page.evaluate(
        () => gfx.shot.punch + gfx.shot.bounce + gfx.shot.flash,
      ),
      0,
    );
    assert.equal(await page.locator("#speedlines").isVisible(), false);
    assert.equal(
      await page.evaluate(() => {
        const calls = gfx.renderer.info.render.calls;
        gfx.draw(false);
        return gfx.renderer.info.render.calls === calls;
      }),
      true,
      "reduced motion uses the direct render path",
    );
    await shot("gentle-effects");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await setup();
    const allocations = await page.evaluate(() => {
      gfx.render();
      const resources = () => {
        const ids = [];
        gfx.scene.traverse((obj) => {
          if (obj.geometry) ids.push(obj.geometry.uuid);
        });
        return {
          geometries: ids.sort(),
          textures: gfx.renderer.info.memory.textures,
        };
      };
      const before = resources();
      for (let i = 0; i < 120; i++) {
        gfx.notify("squash", { actorId: 0, targetIds: [1] });
        gfx.render(1 / 120);
      }
      return { before, after: resources() };
    });
    assert.deepEqual(allocations.after, allocations.before);
    for (const cue of [
      "squash",
      "popUp",
      "shrink",
      "regrow",
      "lightning",
      "landed",
      "finish",
    ]) {
      const result = await page.evaluate((cue) => gfx.sound(cue), cue);
      assert.equal(result.played, true, cue);
      assert.ok(
        result.peak > 0.01 && result.peak < 0.5,
        cue + " bounded waveform",
      );
      assert.ok(result.energy > 0, cue + " audible");
      assert.equal(result.voices, 0, cue + " disconnected");
    }
    console.log(
      "Graphics: flyover/skip, live GO inputs, Bloom, squash/pop-up seams, regrow, landing, glow, actual-winner orbit, immediate Next, reduced motion, allocation stability and 7 audio waveforms passed",
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await unlink(htmlPath).catch(() => {});
}
