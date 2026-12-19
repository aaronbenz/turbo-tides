// Real keyboard driving from the starting grid. The temporary bundle exposes
// read-only telemetry; it cannot move cars, award items, or call race events.
// Frame holds preserve an earned scene for screenshots without advancing time.
import { build } from "vite";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const prefix = "/tmp/levi-leap-final";
const gentleRun = process.argv.includes("--gentle");
const entry = new URL("../src/game.js", import.meta.url).pathname;
const fixture = new URL(
  `../dist/Leap-drive-${process.pid}.html`,
  import.meta.url,
);
const result = await build({
  configFile: false,
  logLevel: "error",
  plugins: [
    {
      name: "read-only-leap-probe",
      transform(code, id) {
        if (id !== entry) return;
        return (
          code
            .replace(
              "function notify(event, payload = {}) {",
              "function notify(event, payload = {}) { globalThis.onLeapEvent?.(event, {...payload}, race.time);",
            )
            .replace(
              "  renderFrame();\n}",
              "  renderFrame();\n  globalThis.onLeapFrame?.(globalThis.readLeap());\n}",
            ) +
          `
globalThis.readLeap=()=>{
  const p=race.player, local=((p.d%length)+length)%length;
  const lane=globalThis.driveLane||0;
  const here=frame(p.d,p.x).p, there=frame(p.d+Math.max(9,p.v*.3),lane).p;
  const projected=cars[0].position.clone();projected.y+=1;projected.project(cam);
  return {mode,course,time:race.time,length,local,boost:race.boost,
    ramp:{...race.ramps[0]},
    player:Object.fromEntries(["d","x","v","heading","wheel","height","lift","driftTier","driftDirection","drifting","charge","spin","recover","off","ghost","longestJumpDistance"].map(key=>[key,p[key]])),
    trick:p.trick?{...p.trick}:null,
    targetYaw:Math.atan2(here.x-there.x,here.z-there.z),roadYaw:frame(p.d).yaw,
    rivals:race.cars.slice(1).map(c=>({id:c.id,d:c.d,x:c.x,v:c.v,height:c.height})),
    calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
    projected:projected.toArray(),
    visualLift:cars[0].position.y-here.y-p.height-.025,
    rootPitch:cars[0].rotation.x,
    arcAlpha:scene.getObjectByName("mega-launch-guides")?.geometry.getAttribute("instanceFade").getX(0),
    ringAlphas:Array.from(scene.getObjectByName("mega-flight-rings")?.geometry.getAttribute("instanceFade").array || []),
    bulbAlpha:scene.getObjectByName("mega-launch-guides")?.geometry.getAttribute("instanceFade").getX(27),
    crestVisible:scene.getObjectByName("mega-arch-star")?.visible,
    archCredit:race.archCredits[0],
    camera:{pullback:shot.pullback,punch:shot.punch,bounce:shot.bounce,shake:shot.shake},
    legacySparks:sparks.filter(s=>s.visible).length,
    effects:{flames:scene.getObjectByName("speed-flames")?.count,
      sparks:scene.getObjectByName("dizzy-and-drift-stars")?.count,
      arch:scene.getObjectByName("mega-foam-arch")?.count,
      debris:scene.getObjectByName("breakaway-foam")?.count}
  };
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
const code = (Array.isArray(result) ? result[0] : result).output.find(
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

function installDriver(gentle) {
  localStorage.clear();
  localStorage.tidesControls = "easy";
  localStorage.tidesMuted = "true";
  localStorage.tidesRejoinAssist = "true";
  localStorage.tidesGentleEffects = String(gentle);
  window.gentleRun = gentle;
  const raf = requestAnimationFrame.bind(window);
  let clock = performance.now();
  window.requestAnimationFrame = (cb) =>
    raf(function tick() {
      if (window.holdFrames) return raf(tick);
      cb((clock += 1000 / 60));
    });
  let held = "",
    gas = false,
    brake = false,
    lastTime = -1,
    lapWait = -1,
    waiting = false;
  let driftStarted = false,
    driftReleased = false,
    releaseAt = Infinity;
  window.driveLane = 0;
  window.driveEnabled = false;
  window.leapEvents = [];
  window.captures = {};
  window.clearedFrames = 0;
  window.onLeapEvent = (type, payload, time) => {
    if (
      [
        "takeoff",
        "trickLanded",
        "archBroken",
        "driftTier",
        "driftRelease",
      ].includes(type)
    )
      window.leapEvents.push({ type, ...payload, time });
  };
  const key = (code, down) =>
    window.dispatchEvent(
      new KeyboardEvent(down ? "keydown" : "keyup", { code }),
    );
  const turn = (next) => {
    if (next === held) return;
    if (held) key(held, false);
    held = next;
    if (held) key(held, true);
  };
  const drive = (nextGas, nextBrake) => {
    if (nextGas !== gas) {
      gas = nextGas;
      key("Space", gas);
    }
    if (nextBrake !== brake) {
      brake = nextBrake;
      key("ArrowDown", brake);
    }
  };
  const capture = (name, q) => {
    if (
      window.captures[name] ||
      window.captureName ||
      !window.wantedCaptures?.includes(name)
    )
      return;
    window.captures[name] = q;
    window.captureName = name;
    window.holdFrames = true;
  };
  window.onLeapFrame = (q) => {
    window.lastLeap = q;
    if (q.time < lastTime) {
      held = "";
      gas = brake = false;
      lapWait = -1;
      waiting = false;
      driftStarted = driftReleased = false;
      releaseAt = Infinity;
    }
    lastTime = q.time;
    if (q.mode !== "race" || !window.driveEnabled) return;
    const p = q.player,
      ramp = q.ramp,
      remaining = ramp.d - q.local;
    let wantGas = true,
      wantBrake = false;
    const lap = Math.floor(p.d / q.length);
    const lastBreak = window.leapEvents.findLast(
      (e) => e.type === "archBroken",
    );
    if (lastBreak && q.time - lastBreak.time > 0.61 && lap <= q.archCredit) {
      if (q.effects.arch !== 0 || q.effects.debris !== 0 || q.crestVisible)
        window.driverFailure =
          "credited arch reappeared or burst failed to expire";
      window.clearedFrames++;
    }
    if (!window.driftRun) {
      const slot = document.querySelector("#item");
      const speedItem = ["turbo", "triple", "comet"].includes(
        slot.dataset.slot,
      );
      if (
        (!speedItem ||
          remaining > 250 ||
          (remaining < 80 && remaining > -95)) &&
        // Save Mist Fold until after the jump so the photographed trick is visible.
        (slot.dataset.slot !== "ghost" ||
          remaining > 200 ||
          remaining < -115) &&
        q.time - (window.usedAt ?? -Infinity) > 1.2 &&
        slot.classList.contains("ready")
      ) {
        key("ArrowUp", true);
        key("ArrowUp", false);
        window.usedAt = q.time;
      }
      window.driveLane = remaining < 180 && remaining > -115 ? ramp.x : 0;
      const front = Math.max(...q.rivals.map((c) => c.d)),
        gap = front - p.d;
      if (
        (window.gentleRun || window.captures[`course-${q.course}-arch`]) &&
        !window.captures[`course-${q.course}-apex`] &&
        q.time > 8 &&
        remaining < 175 &&
        remaining > 130 &&
        lapWait !== lap
      ) {
        waiting = true;
        lapWait = lap;
      }
      if (waiting) {
        if (gap > 12) waiting = false;
        else {
          wantBrake = true;
          wantGas = false;
        }
      }
      if (
        (window.gentleRun || window.captures[`course-${q.course}-arch`]) &&
        !window.captures[`course-${q.course}-apex`] &&
        !waiting &&
        remaining < 130 &&
        remaining > 45 &&
        q.time > 8
      ) {
        const leader = q.rivals.reduce((a, b) => (a.d > b.d ? a : b));
        const target = Math.max(16, Math.min(35, leader.v + (gap - 10) * 1.2));
        wantBrake = p.v > target + 2;
        wantGas = p.v < target;
      }
      if (remaining < 3.5 && remaining > 2.2 && !p.height)
        capture(`course-${q.course}-lip`, q);
      const below = q.rivals.filter(
        (c) => c.d >= p.d - 2 && c.d < p.d + 65 && c.height < p.height - 3,
      );
      if (
        q.trick &&
        p.height > 11 &&
        p.lift < 1.4 &&
        p.lift > -2 &&
        !p.ghost &&
        below.length
      )
        capture(`course-${q.course}-apex`, { ...q, below: below.length });
      const landing = window.leapEvents.findLast(
        (e) => e.type === "trickLanded" && e.actorId === 0,
      );
      if (
        landing &&
        q.time - landing.time >= 0.3 &&
        q.time - landing.time < 0.45 &&
        q.boost > 0
      )
        capture(`course-${q.course}-landing`, q);
      const smash = window.leapEvents.findLast(
        (e) => e.type === "archBroken" && e.actorId === 0,
      );
      if (smash && q.time - smash.time >= 0.06 && q.time - smash.time < 0.3)
        capture(`course-${q.course}-arch`, q);
    } else {
      window.driveLane = q.local > 380 && q.local < 475 ? -4.8 : 0;
      if (p.driftTier === 3 && p.drifting && !driftStarted) {
        driftStarted = true;
        window.driftBegan = q;
        window.driftTurn = p.driftDirection > 0 ? "ArrowRight" : "ArrowLeft";
      }
      if (!driftStarted && q.local >= 475 && q.local < 480 && p.v > 30) {
        driftStarted = true;
        window.driftBegan = q;
      }
      if (driftStarted && !driftReleased) {
        turn(window.driftTurn || "ArrowRight");
        drive(true, false);
        const ultra = window.leapEvents.findLast(
          (e) => e.type === "driftTier" && e.actorId === 0 && e.tier === 3,
        );
        if (
          ultra &&
          p.driftTier === 3 &&
          p.drifting &&
          q.time - ultra.time > 0.14 &&
          q.time - ultra.time < 0.4
        )
          capture("ultra", q);
        if (window.releaseDrift) {
          turn("");
          driftReleased = true;
          releaseAt = q.time;
        }
        return;
      }
      if (driftReleased && q.time - releaseAt < 0.35) {
        turn("");
        drive(true, false);
        if (q.time - releaseAt >= 0.23) capture("release", q);
        return;
      }
    }
    let yaw = q.targetYaw;
    if (window.driftRun && q.local > 467 && q.local < 475) yaw = q.roadYaw;
    const error =
      Math.atan2(Math.sin(p.heading - yaw), Math.cos(p.heading - yaw)) -
      p.wheel * 0.12;
    turn(Math.abs(error) < 0.035 ? "" : error > 0 ? "ArrowRight" : "ArrowLeft");
    drive(wantGas, wantBrake);
  };
}

let browser;
const evidence = [];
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
  await page.addInitScript(installDriver, gentleRun);
  const driftOnly = process.argv.includes("--drift");
  const courseArg = process.argv.indexOf("--course");
  const courses = driftOnly
    ? [0]
    : courseArg >= 0
      ? [Number(process.argv[courseArg + 1])]
      : [0, 1, 2, 3];
  for (const course of courses) {
    await page.goto(fixture.href);
    await page.waitForFunction(() => !!window.readLeap);
    await page.click(`#tracks button:nth-child(${course + 1})`);
    for (let i = 0; i < 3; i++) await page.click("#level");
    assert.match(await page.innerText("#level"), /Cruise/);
    await page.click("#play");
    await page.waitForSelector("#pause:visible");
    const needed = driftOnly
      ? ["ultra", "release"]
      : (gentleRun ? ["lip", "apex"] : ["lip", "apex", "landing", "arch"]).map(
          (s) => `course-${course}-${s}`,
        );
    await page.evaluate(
      ({ drift, needed }) => {
        window.driftRun = drift;
        window.wantedCaptures = needed;
        window.driveEnabled = true;
      },
      { drift: driftOnly, needed },
    );
    const deadline = Date.now() + 180000;
    const captured = new Set();
    while (captured.size < needed.length && Date.now() < deadline) {
      await page.waitForTimeout(180);
      const status = await page.evaluate(() => ({
        name: window.captureName,
        q: window.lastLeap,
        events: window.leapEvents,
        driftBegan: window.driftBegan,
        failure: window.driverFailure,
      }));
      assert.equal(status.failure, undefined);
      if (status.name) {
        const q = await page.evaluate(
          (name) => window.captures[name],
          status.name,
        );
        await page.screenshot({
          path: `${prefix}-${status.name}${gentleRun ? "-gentle" : ""}.jpg`,
          quality: 92,
        });
        await writeFile(
          `${prefix}-${status.name}${gentleRun ? "-gentle" : ""}.json`,
          JSON.stringify(
            { q, events: status.events, driftBegan: status.driftBegan },
            null,
            2,
          ),
        );
        assert.ok(
          !(q.effects.arch > 0 && q.effects.debris > 0),
          "one intact arch or one burst, never both",
        );
        if (status.name.endsWith("-lip"))
          assert.ok(q.visualLift > 0.8, "car visibly climbs the tall deck");
        if (status.name.endsWith("-apex"))
          assert.ok(
            q.arcAlpha > 0 && q.arcAlpha < 0.03,
            "flight guide fades above the pack",
          );
        if (status.name.endsWith("-apex"))
          q.ramp.ringDistances.forEach((d, i) => {
            if (q.local - q.ramp.d >= d + 10)
              assert.equal(
                q.ringAlphas[i],
                0,
                "passed ring clears the chase camera",
              );
          });
        if (status.name.endsWith("-arch")) {
          assert.equal(q.effects.arch, 0);
          assert.equal(q.crestVisible, false);
          assert.ok(q.effects.debris > 0 && q.effects.debris <= 72);
        }
        if (gentleRun) {
          assert.ok(Object.values(q.camera).every((v) => v === 0));
          assert.equal(q.effects.debris, 0);
          assert.ok(Math.abs(q.bulbAlpha - 0.9) < 0.0001);
        }
        if (status.name === "ultra") {
          assert.equal(q.player.driftTier, 3);
          assert.equal(q.legacySparks, 0);
          assert.ok(q.effects.sparks > 0);
          assert.match(
            await page.locator("#leapCallout strong").innerText(),
            /ULTRA/,
          );
          assert.notEqual(
            await page.locator("#message").innerText(),
            "Release to boost!",
          );
        }
        if (status.name === "release") {
          assert.ok(q.boost > 0 && q.effects.flames > 0);
          assert.match(
            await page.locator("#leapCallout strong").innerText(),
            /ULTRA BOOST/,
          );
        }
        evidence.push({ capture: status.name, ...q, events: status.events });
        captured.add(status.name);
        console.log(
          "DRIVEN",
          status.name,
          JSON.stringify({
            time: q.time,
            d: q.player.d,
            x: q.player.x,
            height: q.player.height,
            boost: q.boost,
            below: q.below,
            effects: q.effects,
            visualLift: q.visualLift,
            arcAlpha: q.arcAlpha,
          }),
        );
        await page.evaluate((name) => {
          if (name === "ultra") window.releaseDrift = true;
          window.captureName = null;
          window.holdFrames = false;
        }, status.name);
      }
      if (status.q.mode === "finish") break;
    }
    const final = await page.evaluate(() => ({
      q: window.lastLeap,
      events: window.leapEvents,
      driftBegan: window.driftBegan,
      clearedFrames: window.clearedFrames,
      failure: window.driverFailure,
    }));
    await writeFile(
      `${prefix}-driven-${driftOnly ? "drift" : course}${gentleRun ? "-gentle" : ""}.json`,
      JSON.stringify({ evidence, final, errors }, null, 2),
    );
    if (captured.size !== needed.length) {
      await page.screenshot({
        path: `${prefix}-missing-${driftOnly ? "drift" : course}${gentleRun ? "-gentle" : ""}.jpg`,
        quality: 92,
      });
      console.log(
        "MISSING",
        needed.filter((n) => !captured.has(n)),
        JSON.stringify(final),
      );
    }
    assert.equal(
      captured.size,
      needed.length,
      `earned screenshots for course ${course}`,
    );
    if (!driftOnly && !gentleRun)
      assert.ok(
        final.clearedFrames > 0,
        "broken arches stayed absent after the burst",
      );
  }
  assert.deepEqual(errors, []);
  console.log(
    `Driven leap evidence: ${evidence.length} captures; 0 page errors; keyboard input only`,
  );
} finally {
  await browser?.close();
  await unlink(fixture).catch(() => {});
}
