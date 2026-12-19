// Deterministic presentation contract alongside the real keyboard driving test.
// Only this temporary bundle stages flight/events; the shipped game has no hooks.
import { build } from "vite";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const baseline = process.argv.includes("--baseline");
const base = "85ec3e4b9888c29afd44103c401472a26881a33f";
const src = new URL("../src/", import.meta.url).pathname;
const entry = src + "game.js";
const fixture = new URL("../dist/Leap-test.html", import.meta.url);
const built = await build({
  configFile: false,
  logLevel: "error",
  plugins: [
    {
      name: "leap-fixture",
      transform(code, id) {
        if (baseline && id.startsWith(src) && /\.m?js$/.test(id))
          code = execFileSync(
            "git",
            ["show", `${base}:levigame/src/${id.slice(src.length)}`],
            { encoding: "utf8" },
          );
        if (id !== entry)
          return baseline && id.startsWith(src) ? code : undefined;
        return (
          code +
          `
globalThis.leap = {
  get race(){return race}, get shot(){return shot}, get camera(){return cam},
  get input(){return this.lastInput}, get director(){return director},
  get audio(){return audio}, notify,
  start(){renderer.setAnimationLoop(null);start();clock=0;director.skip();setMode("race");race.time=20;clearKeys()},
  render(dt=0){
    const step=race.step;
    race.step=(delta,input)=>{this.lastInput={...input};this.maxStep=Math.max(this.maxStep||0,delta)};
    try{update(dt)}finally{race.step=step}
  },
  road(d=80){
    race.zones=[];
    race.pickups.forEach(o=>o.readyAt=o.type==="star"?0:Infinity);
    race.cars.forEach((c,i)=>Object.assign(c,{d:d+i*5,x:i?(i%2?3:-3):0,v:35,heading:frame(d+i*5).yaw,turn:0,finish:null,parked:false,height:0,lift:0,trick:null,airFrom:null,drifting:false,driftTier:0}));
    chaseYaw=race.player.heading;
    this.render();
  },
  flight(time){
    const p=race.player;
    const d=80+35*time;
    race.cars.forEach((c,i)=>{c.d=d+i*5;c.heading=frame(c.d).yaw});
    Object.assign(p,{height:Math.max(0,23*time-10.5*time*time),lift:23-21*time,airFrom:80,trick:{id:"star-roll",startedAt:20,endsAt:22.19}});
    chaseYaw=p.heading;
    this.render(1/60);
  },
  landed(){Object.assign(race.player,{height:0,lift:0,airFrom:null,trick:null});notify("trickLanded",{actorId:0,featureId:"fixture-ramp",trick:"star-roll",distance:76.7});this.render(.08)},
  gentle(value){preferences.gentleEffects=value;updateMotion();this.render()},
  snapshot(){
    cam.updateMatrixWorld();
    const player=cars[0].position.clone();player.y+=1;player.project(cam);
    const destination=frame(80+76.7).p.clone().project(cam);
    return {calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,
      visibleCars:cars.filter(c=>c.visible).length,player:player.toArray(),destination:destination.toArray(),
      camera:cam.position.toArray(),fov:cam.fov,shot:{...shot},
      time:race.time,d:race.player.d,height:race.player.height,boost:race.boost};
  },
  async sound(type,tier=1){
    const context=new OfflineAudioContext(1,88200,44100);
    const synth=createAudio({context});
    const played=synth.cue(type,{tier});
    const rendered=await context.startRendering();
    let peak=0,energy=0;
    for(const v of rendered.getChannelData(0)){peak=Math.max(peak,Math.abs(v));energy+=v*v}
    synth.dispose();return {played,peak,energy};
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
await writeFile(fixture, html);
let browser;
let passed = 0;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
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
    let seed = 321;
    Math.random = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  });
  await page.goto(fixture.href);
  await page.waitForFunction(() => !!window.leap);
  await page.evaluate(() => {
    leap.start();
    leap.road();
    raceWarning();
    function raceWarning() {
      leap.race.item = "bloom";
      leap.race.use();
      leap.race.time += 0.4;
      leap.render();
    }
  });
  const metrics = await page.evaluate(() => leap.snapshot());
  assert.equal(metrics.visibleCars, 6);
  assert.ok(metrics.calls <= 90 && metrics.triangles <= 350000);
  passed++;
  const label = baseline ? "before" : "after";
  await writeFile(
    `/tmp/levi-leap-final-presentation-${label}.json`,
    JSON.stringify(metrics, null, 2),
  );
  await page.screenshot({
    path: `/tmp/levi-leap-final-presentation-${label}.jpg`,
    quality: 90,
  });
  console.log(
    JSON.stringify({
      baseline,
      calls: metrics.calls,
      triangles: metrics.triangles,
      visibleCars: metrics.visibleCars,
    }),
  );
  if (!baseline) {
    await page.evaluate(() => {
      leap.start();
      leap.road();
    });
    await page.keyboard.down("Space");
    await page.keyboard.down("ArrowRight");
    await page.evaluate(() => leap.render(0.02));
    assert.deepEqual(await page.evaluate(() => leap.input), {
      steer: 1,
      gas: true,
      brake: false,
      drift: false,
      autoDrift: true,
    });
    await page.keyboard.down("Shift");
    await page.evaluate(() => leap.render(0.02));
    assert.equal(await page.evaluate(() => leap.input.drift), true);
    await page.keyboard.up("Shift");
    await page.keyboard.up("Space");
    await page.keyboard.up("ArrowRight");
    await page.keyboard.press("Escape");
    await page.uncheck("#pauseEasy");
    await page.click("#again");
    await page.keyboard.down("ArrowUp");
    await page.keyboard.down("Shift");
    await page.evaluate(() => leap.render(0.02));
    assert.deepEqual(await page.evaluate(() => leap.input), {
      steer: 0,
      gas: true,
      brake: false,
      drift: true,
      autoDrift: false,
    });
    assert.ok(await page.evaluate(() => leap.maxStep <= 1 / 120));
    await page.keyboard.up("ArrowUp");
    await page.keyboard.up("Shift");
    await page.keyboard.press("Escape");
    await page.check("#pauseEasy");
    await page.click("#again");
    passed++;

    const route = await page.evaluate(() => {
      const before = leap.snapshot();
      leap.notify("driftRelease", { actorId: 1, tier: 3, seconds: 1.6 });
      leap.render(0.05);
      const rival = leap.shot.punch;
      leap.notify("boost", { actorId: 0 });
      leap.notify("driftRelease", { actorId: 0, tier: 3, seconds: 1.6 });
      leap.render(0.05);
      const own = leap.snapshot();
      return { before, rival, own };
    });
    assert.equal(route.rival, 0);
    assert.ok(route.own.shot.punch > 0);
    assert.equal(route.before.time, route.own.time);
    assert.equal(route.before.boost, route.own.boost);
    assert.equal(
      await page.locator("#leapCallout").getAttribute("data-kind"),
      "release",
    );
    assert.equal(
      await page.locator("#leapCallout strong").textContent(),
      "ULTRA BOOST!",
    );
    assert.equal(
      await page.locator("#message").textContent(),
      "",
      "the legacy boost callout yields to the leap card",
    );
    await page.screenshot({
      path: "/tmp/levi-leap-final-presentation-release.jpg",
      quality: 90,
    });
    passed++;

    await page.evaluate(() => {
      leap.start();
      leap.road();
      leap.notify("takeoff", { actorId: 0, featureId: "fixture-ramp", lap: 1 });
    });
    await page.screenshot({
      path: "/tmp/levi-leap-final-presentation-approach.jpg",
      quality: 90,
    });
    await page.evaluate(() => {
      for (let i = 0; i <= 66; i++) leap.flight(i / 60);
    });
    const apex = await page.evaluate(() => leap.snapshot());
    assert.ok(apex.shot.pullback > 7);
    assert.equal(
      await page.locator(".badge:visible").count(),
      0,
      "rival labels cannot cover the flying car",
    );
    for (const point of [apex.player, apex.destination]) {
      assert.ok(point.every(Number.isFinite));
      assert.ok(
        Math.abs(point[0]) < 1 && Math.abs(point[1]) < 1 && point[2] < 1,
        JSON.stringify(point),
      );
    }
    await page.screenshot({
      path: "/tmp/levi-leap-final-presentation-apex.jpg",
      quality: 90,
    });
    await page.evaluate(() => {
      for (let i = 67; i <= 131; i++) leap.flight(i / 60);
      leap.race.boost = 0.65;
      leap.landed();
    });
    assert.ok(await page.evaluate(() => leap.shot.bounce > 0));
    assert.match(
      await page.locator("#leapCallout .leapDetail").textContent(),
      /Landing boost!/,
    );
    await page.evaluate(() => {
      leap.race.player.landingBoostCancelled = true;
      leap.notify("trickLanded", {
        actorId: 0,
        featureId: "fixture-ramp",
        trick: "star-roll",
        distance: 76.7,
      });
      leap.render();
    });
    assert.match(
      await page.locator("#leapCallout .leapDetail").textContent(),
      /Clean landing!/,
    );
    await page.screenshot({
      path: "/tmp/levi-leap-final-presentation-landing.jpg",
      quality: 90,
    });
    passed++;

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(
      () => Math.abs(leap.camera.aspect - 390 / 844) < 0.001,
    );
    await page.evaluate(() => {
      leap.start();
      leap.road();
      for (let i = 0; i <= 66; i++) leap.flight(i / 60);
    });
    const phone = await page.evaluate(() => leap.snapshot());
    assert.ok(
      Math.abs(phone.player[0]) < 0.9 && Math.abs(phone.player[1]) < 0.9,
    );
    await page.screenshot({
      path: "/tmp/levi-leap-final-presentation-phone.jpg",
      quality: 90,
    });
    await page.evaluate(() => {
      leap.gentle(true);
      leap.notify("driftRelease", { actorId: 0, tier: 3 });
      leap.render(0.1);
    });
    const gentle = await page.evaluate(() => leap.snapshot());
    for (const key of ["pullback", "punch", "zoom", "bounce", "shake", "flash"])
      assert.equal(gentle.shot[key], 0);
    assert.equal(gentle.height, phone.height);
    assert.equal(gentle.d, phone.d);
    assert.equal(gentle.time, phone.time);
    await page.screenshot({
      path: "/tmp/levi-leap-final-presentation-gentle.jpg",
      quality: 90,
    });
    passed++;

    const sounds = {};
    for (const cue of [
      "takeoff",
      "trickLanded",
      "driftTier",
      "driftRelease",
      "archBroken",
    ])
      sounds[cue] = await page.evaluate((cue) => leap.sound(cue, 3), cue);
    for (const [cue, sound] of Object.entries(sounds)) {
      assert.equal(sound.played, true, cue);
      assert.ok(
        sound.peak > 0.001 && sound.peak < 0.8 && sound.energy > 0.01,
        cue,
      );
    }
    await writeFile(
      "/tmp/levi-leap-final-presentation-sounds.json",
      JSON.stringify(sounds, null, 2),
    );
    passed++;
    const memory = await page.evaluate(() => {
      leap.gentle(false);
      leap.road();
      leap.render();
      const before = leap.snapshot();
      for (let n = 0; n < 8; n++) {
        for (let i = 0; i <= 132; i++) leap.flight(i / 60);
        leap.landed();
      }
      leap.road();
      leap.render();
      return { before, after: leap.snapshot() };
    });
    assert.equal(memory.after.geometries, memory.before.geometries);
    assert.equal(memory.after.textures, memory.before.textures);
    passed++;
  }
  assert.deepEqual(errors, []);
  passed++;
  console.log(
    `Leap presentation: ${passed} passed, 0 failed; staged flight/events, no physics claim`,
  );
} finally {
  await browser?.close();
  await unlink(fixture).catch(() => {});
}
