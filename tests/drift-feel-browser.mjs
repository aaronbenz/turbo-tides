// Keyboard-only lap probe. Steering sees the drawn minimap, telemetry only
// measures outcomes. No car writes, staged awards, events or physics shortcuts.
import { build } from "vite";
import { execFileSync } from "node:child_process";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const label = process.argv.includes("--before") ? "before" : "after";
const gentle = process.argv.includes("--gentle");
const entry = new URL("../src/game.js", import.meta.url).pathname;
const fixture = new URL(
  `file:///tmp/levi-drift-probe-${process.pid}.html`,
  import.meta.url,
);
const bundle = await build({
  configFile: false,
  logLevel: "error",
  plugins: [
    {
      name: "read-only-drift-probe",
      load(id) {
        if (
          label === "before" &&
          id.startsWith(new URL("../src/", import.meta.url).pathname) &&
          /\.(mjs|js)$/.test(id)
        )
          return execFileSync(
            "git",
            [
              "show",
              "bef3be117f0a90d435d7445153f50d0d72b661b4:levigame/src/" +
                id.split("/").at(-1),
            ],
            { encoding: "utf8" },
          );
      },
      transform(code, id) {
        if (id === new URL("../src/contact.mjs", import.meta.url).pathname)
          return code.replace(
            "if (Math.abs(c.x) <= 11.15) return;",
            "if (Math.abs(c.x) <= 11.15) return; globalThis.driftRail?.(c.id);",
          );
        if (id !== entry) return;
        return (
          code
            .replace(
              "{ settings: preferences }",
              "{ settings: preferences, rng: globalThis.driftRandom }",
            )
            .replace(
              "function notify(event, payload = {}) {",
              "function notify(event, payload = {}) { globalThis.driftEvent?.(event, payload, race.time);",
            )
            .replace(
              "  renderFrame();\n}",
              "  renderFrame();\n  globalThis.driftFrame?.(globalThis.readDrift());\n}",
            ) +
          `
globalThis.readDrift=()=>{const p=race.player,b=cars[0].userData.body;return {
 mode,course,time:race.time,length,boost:race.boost,
 p:Object.fromEntries(['d','x','v','height','drifting','driftTier','driftDirection','driftMode','off','recover','hit','spin','heading','yaw','wheel'].map(k=>[k,p[k]])),
 bend:bend(p.d+8),rejoining:!!p.assistState.rejoining,
 bodyYaw:b.rotation.y,bodyRoll:b.rotation.z,rootYaw:cars[0].rotation.y,
 camera:{punch:shot.punch,bounce:shot.bounce,shake:shot.shake},
 flames:scene.getObjectByName('speed-flames')?.count,sparks:scene.getObjectByName('dizzy-and-drift-stars')?.count};};`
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
const code = (Array.isArray(bundle) ? bundle[0] : bundle).output.find(
  (x) => x.type === "chunk",
).code;
await writeFile(
  fixture,
  (
    await readFile(new URL("../dist/Turbo-Tides.html", import.meta.url), "utf8")
  ).replace(
    /<script type="module">[\s\S]*?<\/script>/,
    () =>
      '<script type="module">' +
      code.replaceAll("</script", "<\\/script") +
      "</script>",
  ),
);
function install({ gentle }) {
  let seed = 71;
  window.driftRandom = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  localStorage.clear();
  localStorage.tidesControls = "easy";
  localStorage.tidesMuted = "true";
  localStorage.tidesRejoinAssist = "true";
  localStorage.tidesGentleEffects = String(gentle);
  // Fixed presentation clock; all simulation steps still go through normal input
  // wiring and the game's <=1/120 s subdivision. One Chrome, no server.
  const raf = requestAnimationFrame.bind(window);
  let clock = performance.now();
  window.requestAnimationFrame = (cb) =>
    raf(function tick() {
      if (window.holdDrift) return raf(tick);
      cb((clock += 50));
    });
  let route = [],
    x = 0,
    z = 0,
    heading = 0;
  const line = Path2D.prototype.lineTo;
  Path2D.prototype.lineTo = function (a, b) {
    if (this !== window.mapPath) {
      window.mapPath = this;
      route = [];
    }
    route.push([a, b]);
    return line.call(this, a, b);
  };
  const proto = CanvasRenderingContext2D.prototype,
    translate = proto.translate,
    rotate = proto.rotate;
  proto.translate = function (a, b) {
    if (this.canvas.id === "map") {
      x = a;
      z = b;
    }
    return translate.call(this, a, b);
  };
  proto.rotate = function (a) {
    if (this.canvas.id === "map") heading = -a;
    return rotate.call(this, a);
  };
  const key = (code, on) =>
    window.dispatchEvent(new KeyboardEvent(on ? "keydown" : "keyup", { code }));
  let held = "",
    shift = false,
    gas = false,
    corner = 0,
    last = null,
    lastDecision = -1,
    lastTurn = 0;
  let lastRail = false;
  window.railSeen = false;
  window.driftRail = (id) => {
    if (id === 0) window.railSeen = true;
  };
  window.events = [];
  window.captures = {};
  window.metrics = {
    started: 0,
    gentleStarts: 0,
    tiers: [0, 0, 0, 0],
    boosts: 0,
    rough: 0,
    offroad: 0,
    scrapes: 0,
    rejoins: 0,
    corrections: 0,
    turnChanges: 0,
    maxYaw: 0,
    maxRoll: 0,
    driftOff: 0,
    incidents: [],
  };
  window.driftEvent = (type, payload, time) => {
    if (
      (type === "driftRelease" || type === "driftTier") &&
      payload.actorId === 0
    ) {
      window.events.push({ type, ...payload, time });
      if (type === "driftRelease" && payload.seconds > 0)
        window.metrics.boosts++;
    }
  };
  const capture = (name, q) => {
    if (window.captures[name] || window.captureName) return;
    window.captures[name] = q;
    window.captureName = name;
    window.holdDrift = true;
  };
  window.driftFrame = (q) => {
    window.q = q;
    if (!window.enabled || q.mode !== "race" || route.length < 200) return;
    const m = window.metrics,
      p = q.p,
      dt = last ? Math.max(0, q.time - last.time) : 0;
    if (p.driftMode && !last?.p.driftMode) {
      m.started++;
      if (Math.abs(q.bend) < 0.35) m.gentleStarts++;
    }
    if (last?.p.driftMode && !p.driftMode) m.tiers[last.p.driftTier]++;
    if (Math.abs(p.x) > 7 && Math.abs(last?.p.x || 0) <= 7)
      m.incidents.push({ previous: last, current: q, held, corner });
    if (p.off) m.rough += dt;
    if (Math.abs(p.x) > 7) m.offroad += dt;
    if (p.drifting && Math.abs(p.x) > 7) m.driftOff += dt;
    if (window.railSeen && !lastRail) m.scrapes++;
    lastRail = window.railSeen;
    window.railSeen = false;
    if (q.rejoining && !last?.rejoining) m.rejoins++;
    if (p.drifting) {
      m.maxYaw = Math.max(m.maxYaw, Math.abs(q.bodyYaw));
      m.maxRoll = Math.max(m.maxRoll, Math.abs(q.bodyRoll));
    }
    if (
      q.time > 5 &&
      p.drifting &&
      p.driftTier >= 1 &&
      p.height === 0 &&
      !p.spin
    )
      capture("course-" + q.course, q);
    const ultra = window.events.findLast(
      (e) => e.type === "driftTier" && e.tier === 3,
    );
    if (
      q.time > 5 &&
      p.drifting &&
      p.driftTier === 3 &&
      p.height === 0 &&
      ultra &&
      q.time - ultra.time > 0.15 &&
      q.time - ultra.time < 0.4
    )
      capture("ultra", q);
    const release = window.events.findLast((e) => e.type === "driftRelease");
    if (
      q.time > 5 &&
      release?.tier > 0 &&
      q.time - release.time >= 0.15 &&
      q.time - release.time < 0.3 &&
      q.flames > 0
    )
      capture("release", q);
    if (p.d >= q.length) {
      if (p.drifting) m.tiers[p.driftTier]++;
      m.lapTime = q.time;
      m.complete = true;
      window.holdDrift = true;
      return;
    }
    if (q.time > 180) {
      m.lapTime = q.time;
      m.complete = false;
      window.holdDrift = true;
      return;
    }
    last = q;
    if (q.time - lastDecision < 0.1) return;
    lastDecision = q.time;
    let closest = 0,
      distance = Infinity;
    for (let i = 0; i < 200; i++) {
      const d = Math.hypot(x - route[i][0], z - route[i][1]);
      if (d < distance) {
        distance = d;
        closest = i;
      }
    }
    const at = (n) => route[(closest + n + 200) % 200],
      a = at(0),
      b = at(2),
      c = at(5),
      target = at(3);
    const yaw = (a, b) => Math.atan2(a[0] - b[0], a[1] - b[1]),
      wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const curve = wrap(yaw(a, b) - yaw(b, c)),
      error = wrap(heading - Math.atan2(x - target[0], z - target[1]));
    // Child holds into a visible corner until it straightens; when clearly
    // facing away (>40 degrees), looks back at the road and corrects. Adult
    // aims at the centreline and holds Shift for the same visible corner.
    if (Math.abs(curve) > 0.13) corner = Math.sign(curve);
    else if (Math.abs(curve) < 0.065) corner = 0;
    const correction = Math.abs(error) > 0.7;
    let next =
      window.policy === "kid" && corner && !correction
        ? corner > 0
          ? "ArrowRight"
          : "ArrowLeft"
        : Math.abs(error) < 0.06
          ? ""
          : error > 0
            ? "ArrowRight"
            : "ArrowLeft";
    const turn = next === "ArrowRight" ? 1 : next === "ArrowLeft" ? -1 : 0;
    if (next !== held) {
      if (held) key(held, false);
      if (next) key(next, true);
      held = next;
      m.turnChanges++;
      if (turn && lastTurn && turn !== lastTurn) m.corrections++;
      if (turn) lastTurn = turn;
    }
    const nextShift = window.policy === "adult" && !!corner;
    if (nextShift !== shift) {
      key("ShiftLeft", nextShift);
      shift = nextShift;
    }
    if (!gas) {
      key("Space", true);
      gas = true;
    }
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
  await page.addInitScript(install, { gentle });
  const courseArg = process.argv.indexOf("--course"),
    courses =
      courseArg >= 0
        ? [Number(process.argv[courseArg + 1])]
        : gentle
          ? [0]
          : [0, 1, 2, 3];
  for (const course of courses)
    for (const policy of gentle ? ["kid"] : ["kid", "adult"]) {
      await page.goto(fixture.href);
      await page.waitForFunction(() => !!window.readDrift);
      await page.click(`#tracks button:nth-child(${course + 1})`);
      for (let i = 0; i < 3; i++) await page.click("#level");
      assert.match(await page.innerText("#level"), /Cruise/);
      await page.evaluate((policy) => {
        window.policy = policy;
        window.enabled = true;
      }, policy);
      await page.click("#play");
      await page.waitForSelector("#pause:visible");
      const deadline = Date.now() + 150000;
      while (Date.now() < deadline) {
        await page.waitForTimeout(100);
        const s = await page.evaluate(() => ({
          name: window.captureName,
          done: window.metrics.complete !== undefined,
        }));
        if (s.name) {
          const path = `/tmp/levi-drift-${label}-${policy}-${s.name.startsWith("course-") ? s.name : `course-${course}-${s.name}`}${gentle ? "-gentle" : ""}.jpg`;
          await page.screenshot({ path, quality: 90 });
          await page.evaluate(() => {
            window.captureName = null;
            if (window.metrics.complete === undefined) window.holdDrift = false;
          });
        }
        if (s.done) break;
      }
      const data = await page.evaluate(() => ({
        policy: window.policy,
        ...window.metrics,
        captures: window.captures,
        events: window.events,
        final: window.q,
      }));
      evidence.push({ course, ...data });
      console.log(
        "LAP",
        course,
        policy,
        JSON.stringify({
          ...data,
          captures: undefined,
          incidents: undefined,
          events: undefined,
          final: undefined,
        }),
      );
      await writeFile(
        `/tmp/levi-drift-${label}${gentle ? "-gentle" : ""}.json`,
        JSON.stringify({ evidence, errors }, null, 2),
      );
      assert.equal(data.complete, true, "keyboard lap completed");
      assert.ok(
        data.captures[`course-${course}`],
        "earned a mid-corner screenshot",
      );
      if (label === "after") {
        assert.ok(data.maxRoll < 0.1, "drift stays wheels-down");
        assert.ok(
          data.maxYaw > (gentle ? 0.25 : 0.44),
          "committed nose-in slide",
        );
        assert.equal(data.driftOff, 0, "no drift leaves the road");
        if (policy === "kid") {
          assert.equal(
            data.gentleStarts,
            0,
            "Easy only starts on real corners",
          );
          assert.equal(data.rejoins, 0, "held kid corners need no rejoin help");
        }
        if (gentle)
          for (const q of Object.values(data.captures))
            assert.ok(
              Object.values(q.camera).every((v) => v === 0),
              "Gentle camera stays steady",
            );
      }
    }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await unlink(fixture).catch(() => {});
}
