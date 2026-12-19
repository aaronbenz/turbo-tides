import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng } from "../src/race.mjs";
import { angle } from "../src/drive.mjs";
import { frame, selectCourse, length, bend } from "../src/world.js";
import { features, launch, surface, tuning } from "../src/terrain.mjs";
import { featureZones } from "../src/course-features.mjs";
import { pace } from "../src/rivals.mjs";
import {
  createAssistState,
  canTailwind,
  updateTailwind,
  updateRejoin,
  TAILWIND_SPEED,
  TAILWIND_SECONDS,
  TAILWIND_COOLDOWN_SECONDS,
  PACE_ASSIST_MAX,
  REJOIN_SPEED,
} from "../src/assist.mjs";

const dt = 1 / 120;
const gas = { gas: true };
function isolated(skill = 0, assist = true, notify = () => {}) {
  const r = new Race(
    1000,
    notify,
    tuning[skill],
    () => 0,
    0,
    () => 0,
    { assist, rng: createRng(1) },
  );
  r.pickups = [];
  r.zones = [];
  r.cars = [r.player];
  return r;
}
function windFixture(skill = 0) {
  const events = [];
  const r = isolated(skill, true, (type, payload) =>
    events.push({ type, payload }),
  );
  const other = {
    ...r.player,
    id: 1,
    d: 200,
    assistState: createAssistState(),
  };
  r.cars.push(other);
  r.player.v = 30;
  function tick(input = gas, gap = 120, advancing = true) {
    r.time += dt;
    r.player.beforeD = r.player.d;
    if (advancing) r.player.d += r.player.v * dt;
    other.d = r.player.d + gap;
    return updateTailwind(r, r.player, input, dt);
  }
  return { r, other, events, tick };
}

test("tailwind needs three continuous racing seconds of active progress and emits once", () => {
  const { r, events, tick } = windFixture();
  for (let i = 0; i < 359; i++) assert.equal(tick(), 0);
  let addition = tick();
  for (let i = 0; i < 3 && !addition; i++) addition = tick();
  assert.equal(addition, TAILWIND_SPEED);
  assert.equal(
    canTailwind(r, r.player, gas),
    false,
    "cooldown prevents a second award",
  );
  const event = events.find((e) => e.type === "tailwind");
  assert.equal(event.payload.actorId, 0);
  assert.deepEqual(event.payload.targetIds, []);
  assert.ok(Math.abs(event.payload.endsAt - r.time - TAILWIND_SECONDS) < 0.001);
  assert.ok(
    Math.abs(
      r.player.assistState.cooldownUntil - r.time - TAILWIND_COOLDOWN_SECONDS,
    ) < 0.001,
  );
  assert.equal(events.length, 1);
  assert.equal(tick(gas, 55), 1.5, "wind fades between 80 and 30 m");
  assert.equal(tick(gas, 30), 0);
  assert.equal(tick(gas, 120), 0, "close racing consumes the wind, no banking");
});

test("tailwind never rewards idle, coasting, braking, reverse progress or hard difficulties", () => {
  for (const skill of [0, 1, 2, 3]) {
    for (const [input, advancing, speed, gap] of [
      [{}, true, 30, 120],
      [{ gas: true, brake: true }, true, 30, 120],
      [gas, false, 30, 120],
      [gas, true, 8, 120],
      [gas, true, 30, 80],
      [gas, true, 30, 120],
    ]) {
      const { r, events, tick } = windFixture(skill);
      r.player.v = speed;
      for (let i = 0; i < 500; i++) tick(input, gap, advancing);
      assert.equal(
        events.length,
        skill < 2 &&
          input.gas &&
          !input.brake &&
          advancing &&
          speed > 8 &&
          gap > 80
          ? 1
          : 0,
      );
    }
  }
});

test("interruption resets the wait, cancels wind, and respects twenty-second cooldown", () => {
  for (const lock of ["spin", "recover", "restart"]) {
    const { r, events, tick } = windFixture();
    for (let i = 0; i < 240; i++) tick();
    r.player[lock] = 1;
    assert.equal(tick(), 0);
    r.player[lock] = 0;
    for (let i = 0; i < 359; i++) assert.equal(tick(), 0);
    for (let i = 0; i < 3; i++) tick();
    assert.equal(events.length, 1);
    r.player[lock] = 1;
    assert.equal(tick(), 0);
    r.player[lock] = 0;
    assert.equal(tick(), 0);
    while (r.time + dt < r.player.assistState.cooldownUntil) {
      tick();
      assert.equal(events.length, 1);
    }
    for (let i = 0; i < 3; i++) tick();
    assert.equal(events.length, 2);
  }
});

test("pace help blends over two seconds only for cars far ahead of an active child", () => {
  for (const skill of [0, 1, 2, 3]) {
    const { r, other, tick } = windFixture(skill);
    for (let i = 0; i < 400; i++) tick();
    const helped = pace(r, other);
    const saved = r.player.assistState;
    r.player.assistState = createAssistState();
    const ordinary = pace(r, other);
    r.player.assistState = saved;
    assert.ok(
      Math.abs(ordinary - helped - (skill < 2 ? PACE_ASSIST_MAX : 0)) < 1e-9,
    );
    other.d = r.player.d - 80;
    const behind = pace(r, other);
    r.player.assistState = createAssistState();
    assert.equal(pace(r, other), behind, "never slow a car behind the child");
  }
  const { r, other, tick } = windFixture();
  for (let i = 0; i < 120; i++) tick();
  const helped = pace(r, other);
  const saved = r.player.assistState;
  r.player.assistState = createAssistState();
  const difference = pace(r, other) - helped;
  r.player.assistState = saved;
  assert.ok(
    difference > 0 && difference <= 1.01,
    "halfway blended at one second",
  );
  tick({});
  const idlePace = pace(r, other);
  r.player.assistState = createAssistState();
  assert.equal(
    pace(r, other),
    idlePace,
    "idle immediately removes eligibility",
  );
});

test("rejoin resumes only a recovery transition, with gas, inside the safe lane", () => {
  for (const skill of [0, 1, 2, 3]) {
    for (const assist of [false, true]) {
      const r = isolated(skill, assist);
      const c = r.player;
      Object.assign(c, { x: 9, v: 15, recover: 1, heading: 1 });
      assert.equal(updateRejoin(r, c, gas, dt), false);
      c.recover = 0;
      c.restart = true;
      c.x = 5;
      assert.equal(updateRejoin(r, c, gas, dt), false);
      c.x = 4.99;
      c.spin = 0;
      assert.equal(updateRejoin(r, c, gas, dt), assist);
      assert.equal(c.restart, !assist);
      if (assist) {
        assert.equal(c.v, REJOIN_SPEED);
        assert.equal(c.heading, 0);
        assert.equal(updateRejoin(r, c, gas, dt), false, "one transition only");
      }
    }
  }
  for (const input of [{}, { gas: true, brake: true }]) {
    const r = isolated();
    r.player.recover = 1;
    updateRejoin(r, r.player, input, dt);
    r.player.recover = 0;
    r.player.restart = true;
    assert.equal(updateRejoin(r, r.player, input, dt), false);
    assert.equal(r.player.restart, true);
  }
});

test("real off-road recovery rejoins without a gas re-press; disabled mode retains the stop", () => {
  for (const assist of [false, true]) {
    const r = isolated(0, assist);
    Object.assign(r.player, { x: 10.8, v: 20 });
    for (let i = 0; i < 360; i++) r.step(dt, gas);
    assert.ok(Math.abs(r.player.x) < 5);
    assert.equal(r.player.restart, !assist);
    if (assist) assert.ok(r.player.v > 12);
    else {
      assert.equal(r.player.v, 0);
      const stopped = r.player.d;
      for (let i = 0; i < 120; i++) r.step(dt, gas);
      assert.equal(r.player.d, stopped);
      r.step(dt, { gas: true, steer: 1 });
      assert.ok(r.player.v > 0);
    }
  }
});

test("stationary children remain still on every course and difficulty, including the shoulder", () => {
  for (let course = 0; course < 4; course++) {
    for (let skill = 0; skill < 4; skill++) {
      for (const x of [0, 10.8]) {
        const r = isolated(skill);
        r.course = course;
        r.player.x = x;
        for (let i = 0; i < 500; i++) r.step(dt, {});
        assert.equal(r.player.d, 0);
        assert.equal(r.player.x, x);
        assert.equal(r.player.v, 0);
      }
    }
  }
});

test("ordinary corners stay manual and gas alone cannot complete a curved course", () => {
  for (let course = 0; course < 4; course++) {
    selectCourse(course);
    const tangent = (d) => frame(d).yaw;
    const r = new Race(length, () => {}, tuning[0], bend, course, tangent);
    r.cars = [r.player];
    r.pickups = [];
    r.zones = [];
    const start = r.player.heading;
    for (let i = 0; i < 300 && !r.player.recover && !r.player.spin; i++) {
      r.step(dt, gas);
      if (!r.player.recover && !r.player.spin)
        assert.ok(Math.abs(angle(r.player.heading - start)) < 1e-9);
    }
    for (let i = 0; i < 12000; i++) r.step(dt, gas);
    assert.ok(r.player.d < length * 3, `gas alone course ${course}`);
  }
});

test("landing emits exactly once for every car, without granting a boost", () => {
  const events = [];
  const r = isolated(0, true, (type, payload) =>
    events.push({ type, payload }),
  );
  for (const id of [0, 3]) {
    const c = { ...r.player, id, x: 0, height: 0, lift: 0 };
    launch(c, 14);
    for (let i = 0; i < 200; i++) surface(r, c, dt);
    assert.equal(c.height, 0);
    assert.equal(c.lift, 0);
  }
  assert.deepEqual(
    events.filter((e) => e.type === "landed").map((e) => e.payload.actorId),
    [0, 3],
  );
  assert.equal(r.boost, 0);
});

test("terrain appends the shared spectacle zones without changing their descriptors", () => {
  for (let course = 0; course < 4; course++) {
    const expected = featureZones(1000, course);
    assert.deepEqual(
      features(1000, course).filter((zone) => zone.featureId),
      expected,
    );
  }
});

// Fixed controller: aim 9 m down the centreline using heading and lane error.
// It applies real steering and gas to Race.step, never writes position/heading.
function competentInput(r) {
  const p = r.player;
  const desired = r.tangent(p.d + 9) + Math.atan2(p.x, 14);
  return {
    gas: true,
    steer: Math.max(-1, Math.min(1, angle(p.heading - desired) * 3)),
  };
}
function sweep(seed, leading = false, skill = 0, course = 0) {
  selectCourse(course);
  const r = new Race(
    length,
    () => {},
    tuning[skill],
    bend,
    course,
    (d) => frame(d).yaw,
    { rng: createRng(seed), assist: false },
  );
  if (leading) r.player.d = 105;
  else
    r.cars.slice(1).forEach((c, i) => {
      c.d = 120 + i * 5;
    });
  r.player.heading = r.tangent(r.player.d);
  let maxStep = 0;
  for (let i = 0; i < 3600; i++) {
    const before = r.cars.map((c) => c.d);
    if (leading && i === 1200) r.trip(r.player, 0.55);
    if (r.item && r.time >= r.player.nextItemUseAt) r.use();
    r.step(dt, competentInput(r));
    r.cars.forEach((c, j) => {
      maxStep = Math.max(maxStep, Math.abs(c.d - before[j]));
    });
  }
  const ahead = r.cars.filter(
    (c) => c.id && c.finish === null && c.d > r.player.d,
  );
  return {
    gap: ahead.length ? Math.min(...ahead.map((c) => c.d - r.player.d)) : 0,
    maxStep,
    d: r.player.d,
    lead: r.player.d - Math.max(...r.cars.slice(1).map((c) => c.d)),
  };
}

test("100 seeded Cruise catch-ups report a distribution; a forced hit does not steal an 80 m lead", () => {
  const runs = Array.from({ length: 100 }, (_, seed) => sweep(seed + 1));
  const gaps = runs.map((run) => run.gap).sort((a, b) => a - b);
  const median = (gaps[49] + gaps[50]) / 2;
  const summary = {
    seeds: 100,
    noRivalAhead: runs.filter((run) => run.gap === 0).length,
    failedSeeds: runs.flatMap((run, index) =>
      run.gap >= 40 ? [index + 1] : [],
    ),
    min: gaps[0],
    p10: gaps[9],
    median,
    p90: gaps[89],
    max: gaps[99],
    failuresAt40m: gaps.filter((gap) => gap >= 40).length,
    maxStep: Math.max(...runs.map((run) => run.maxStep)),
  };
  console.log(
    "Cruise catch-up (120 m behind, 30 s, Palm Bay, seeds 1–100):",
    JSON.stringify(summary),
  );
  assert.ok(median < 40, `median ${median}`);
  assert.ok(runs.every((run) => run.maxStep < 1 && run.d > 700));
  for (let seed = 1; seed <= 10; seed++)
    assert.ok(sweep(seed, true).lead > 0, `leader seed ${seed}`);
});

test("competent steering fixtures advance continuously across all courses and difficulties", () => {
  for (let course = 0; course < 4; course++) {
    for (let skill = 0; skill < 4; skill++) {
      for (const leading of [false, true]) {
        const run = sweep(42, leading, skill, course);
        assert.ok(run.d > 700, `${course}/${skill}/${leading}: ${run.d}`);
        assert.ok(
          run.maxStep < 1,
          `${course}/${skill}/${leading}: step ${run.maxStep}`,
        );
      }
    }
  }
});

test("wind expires after five seconds, freezes with racing time and stores bounded progress", () => {
  const { r, events, tick } = windFixture();
  while (!events.length) tick();
  const until = r.player.assistState.tailwindUntil;
  const snapshot = structuredClone(r.player.assistState);
  for (let i = 0; i < 100; i++) updateTailwind(r, r.player, gas, 0);
  assert.deepEqual(r.player.assistState, snapshot);
  while (r.time + dt < until) assert.equal(tick(), TAILWIND_SPEED);
  tick();
  tick();
  assert.equal(r.player.assistState.windSpeed, 0);
  assert.equal(events.length, 1);
  assert.ok(r.player.assistState.progress.length <= 363);
  assert.ok(r.player.assistState.progress[0].time >= r.time - 3 - dt * 1.01);
});

test("wind, boost and drafting obey the shared speed ceiling; braking cancels both boosts", () => {
  const events = [];
  const r = isolated(0, true, (type) => events.push(type));
  const bot = new Race(1000).cars[1];
  Object.assign(bot, { d: 120, v: 35, ghost: 100 });
  r.cars.push(bot);
  for (let i = 0; i < 1000; i++) {
    bot.d = r.player.d + 120;
    r.boost = 2;
    r.step(dt, gas);
    assert.ok(r.player.v <= 42.7);
  }
  assert.ok(events.includes("tailwind"));
  assert.ok(r.player.v > 41);
  const before = r.player.v;
  r.step(dt, { gas: true, brake: true });
  assert.ok(r.player.v < before);
  assert.equal(r.boost, 0);
  assert.equal(r.player.assistState.tailwindUntil, 0);
  for (let i = 0; i < 600; i++) {
    bot.d = r.player.d + 12;
    r.boost = 2;
    r.step(dt, gas);
    assert.ok(r.player.v <= 42.7);
    assert.ok(r.player.draft);
  }
});

test("pace correction fades out over two seconds as an active child reaches the pack", () => {
  const { r, other, tick } = windFixture();
  for (let i = 0; i < 400; i++) tick();
  for (let i = 0; i < 120; i++) tick(gas, 90);
  const helped = pace(r, other);
  const saved = r.player.assistState;
  r.player.assistState = createAssistState();
  assert.ok(Math.abs(pace(r, other) - helped - 1) < 0.02);
  r.player.assistState = saved;
  for (let i = 0; i < 121; i++) tick(gas, 90);
  assert.equal(r.player.assistState.paceReduction, 0);
});

test("the appended Whale Wake strip gives speed while its safe centre remains neutral", () => {
  for (const [x, boosted] of [
    [4, true],
    [0, false],
  ]) {
    const r = isolated();
    r.zones = features(r.length, 0);
    Object.assign(r.player, { d: r.length * 0.55 + 1, x, v: 20 });
    surface(r, r.player, dt);
    assert.equal(r.boost > 0, boosted);
    assert.equal(r.player.off, false);
  }
});

test("off-road rejoin fixtures work on all sixteen course and difficulty combinations", () => {
  for (let course = 0; course < 4; course++) {
    selectCourse(course);
    for (let skill = 0; skill < 4; skill++) {
      for (const assist of [false, true]) {
        const r = new Race(
          length,
          () => {},
          tuning[skill],
          bend,
          course,
          (d) => frame(d).yaw,
          { assist },
        );
        r.cars = [r.player];
        r.pickups = [];
        r.zones = [];
        Object.assign(r.player, { x: 10.8, v: 20 });
        let rejoined = false;
        for (let i = 0; i < 360; i++) {
          const beforeD = r.player.d;
          const beforeX = r.player.x;
          r.step(dt, gas);
          assert.ok(Math.abs(r.player.d - beforeD) < 1);
          assert.ok(Math.abs(r.player.x - beforeX) < 0.2);
          if (
            assist &&
            !r.player.restart &&
            !r.player.recover &&
            !r.player.spin &&
            Math.abs(r.player.x) < 5
          ) {
            assert.ok(r.player.v >= REJOIN_SPEED);
            rejoined = true;
            break;
          }
        }
        if (assist) assert.ok(rejoined, `${course}/${skill} must rejoin`);
        else {
          assert.equal(r.player.restart, true);
          assert.equal(r.player.v, 0);
        }
      }
    }
  }
});
