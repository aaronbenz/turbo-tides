import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng } from "../src/race.mjs";
import {
  updateDrift,
  DRIFT_TIER_SECONDS,
  DRIFT_BOOST_SECONDS,
  AUTO_DRIFT_SECONDS,
  AUTO_DRIFT_MIN_SPEED,
} from "../src/stunts.mjs";
import { surface } from "../src/terrain.mjs";
import { driftCorner } from "../src/rivals.mjs";
import { selectCourse, length, frame, bend } from "../src/world.js";

const dt = 1 / 120;
function fixture() {
  const events = [];
  const r = new Race(
    500,
    (type, data) => events.push({ type, ...data }),
    -1.2,
    // Timing fixtures now declare a real corner: Easy rejects straight holds.
    () => 0.7,
    0,
    () => 0,
    { rng: createRng(71), assist: false },
  );
  r.cars = [r.player];
  r.zones = [];
  r.pickups = [];
  r.player.v = 35;
  return { r, c: r.player, events };
}
// Isolate charge timing from road geometry, while advancing the real hop physics.
function corner(r, input, ticks) {
  for (let i = 0; i < ticks; i++) {
    r.time += dt;
    updateDrift(r, r.player, input, dt);
    surface(r, r.player, dt);
  }
}

test("manual drift hops once and reaches blue/orange/ULTRA at .35/.85/1.5 seconds", () => {
  assert.deepEqual(DRIFT_TIER_SECONDS, [0.35, 0.85, 1.5]);
  const { r, c, events } = fixture();
  const input = { gas: true, steer: 1, drift: true };
  corner(r, input, 1);
  assert.ok(c.height > 0 && c.lift > 0);
  assert.ok(c.drifting);
  assert.equal(c.trick, null);
  let ticks = 1;
  for (let tier = 1; tier <= 3; tier++) {
    const threshold = Math.round(DRIFT_TIER_SECONDS[tier - 1] / dt);
    corner(r, input, threshold - ticks - 1);
    assert.equal(c.driftTier, tier - 1);
    corner(r, input, 1);
    assert.equal(c.driftTier, tier);
    ticks = threshold;
  }
  corner(r, input, 120);
  assert.equal(c.height, 0, "holding a drift must not repeatedly hop");
  assert.equal(r.charge, 1.5, "existing charge consumers retain the 1.5 cap");
  assert.deepEqual(
    events.filter((e) => e.type === "driftTier").map((e) => e.tier),
    [1, 2, 3],
  );
});

test("releasing each tier awards .6/1/1.6 seconds exactly once", () => {
  assert.deepEqual(DRIFT_BOOST_SECONDS, [0, 0.6, 1, 1.6]);
  for (let tier = 0; tier <= 3; tier++) {
    const { r, c, events } = fixture();
    corner(
      r,
      { drift: true, steer: -1 },
      tier ? Math.round(DRIFT_TIER_SECONDS[tier - 1] / dt) : 10,
    );
    corner(r, { gas: true }, 1);
    assert.equal(r.boost, DRIFT_BOOST_SECONDS[tier]);
    assert.equal(r.charge, 0);
    assert.equal(c.driftTier, 0);
    assert.equal(c.drifting, false);
    corner(r, {}, 10);
    const releases = events.filter((e) => e.type === "driftRelease");
    assert.equal(releases.length, 1);
    assert.equal(releases[0].tier, tier);
    assert.equal(releases[0].seconds, DRIFT_BOOST_SECONDS[tier]);
  }
});

test("Easy starts after .25 s of full turn above 18 m/s; short taps cannot drift", () => {
  assert.equal(AUTO_DRIFT_SECONDS, 0.25);
  assert.equal(AUTO_DRIFT_MIN_SPEED, 18);
  const { r, c } = fixture();
  const input = { gas: true, steer: 1, autoDrift: true };
  corner(r, input, 29);
  assert.equal(c.drifting, false);
  corner(r, input, 1);
  assert.equal(c.drifting, true);
  assert.equal(c.driftTier, 0);
  corner(r, input, 42);
  assert.equal(c.driftTier, 1);
  assert.equal(c.trick, null);
  assert.equal(r.boost, 0);
});

test("auto-drift releases on centre or opposite steering and needs a new turn hold", () => {
  for (const steer of [0, 0.15, -1]) {
    const { r, c, events } = fixture();
    corner(r, { steer: 1, autoDrift: true }, 72);
    corner(r, { steer, autoDrift: true }, 1);
    assert.equal(c.drifting, false);
    assert.equal(r.boost, 0.6);
    assert.equal(events.filter((e) => e.type === "driftRelease").length, 1);
    corner(r, { steer: -1, autoDrift: true }, 29);
    assert.equal(c.drifting, false);
  }
});

test("auto-drift never starts off-road, airborne, spinning, squashed, slow or against a rail", () => {
  for (const patch of [
    { x: 8 },
    { height: 10, lift: 20 },
    { spin: 2 },
    { squashUntil: 10 },
    { recover: 2, x: 5.5 },
    { v: 18 },
    { x: 6 },
    { restart: true },
  ]) {
    const { r, c } = fixture();
    Object.assign(c, patch);
    corner(r, { autoDrift: true, steer: 1 }, 40);
    assert.equal(c.drifting, false, JSON.stringify(patch));
    assert.equal(r.charge, 0);
  }
});

test("half turns, alternating taps, brakes and Classic without Shift never auto-drift", () => {
  for (const input of [
    { steer: 0.5, autoDrift: true },
    { steer: 1 },
    { steer: 1, autoDrift: false },
    { steer: 1, autoDrift: true, brake: true },
  ]) {
    const { r, c } = fixture();
    corner(r, input, 240);
    assert.equal(c.drifting, false);
    assert.equal(r.charge, 0);
  }
  const { r, c } = fixture();
  for (let i = 0; i < 10; i++)
    corner(r, { autoDrift: true, steer: i % 2 ? 1 : -1 }, 20);
  assert.equal(c.drifting, false);
});

test("brake, squash, spin, recovery and leaving the road cancel auto charge without a reward", () => {
  for (const patch of [
    { spin: 1 },
    { recover: 1 },
    { squashUntil: 10 },
    { x: 8 },
  ]) {
    const { r, c, events } = fixture();
    corner(r, { autoDrift: true, steer: 1 }, 100);
    Object.assign(c, patch);
    corner(r, { autoDrift: true, steer: 0 }, 1);
    assert.equal(r.boost, 0);
    assert.equal(r.charge, 0);
    assert.equal(
      events.some((e) => e.type === "driftRelease"),
      false,
    );
  }
  const { r } = fixture();
  corner(r, { drift: true, steer: 1 }, 100);
  corner(r, { brake: true }, 1);
  assert.equal(r.boost, 0);
  assert.equal(r.charge, 0);
});

test("pause cannot charge or release a drift", () => {
  const { r, c, events } = fixture();
  corner(r, { drift: true, steer: 1 }, 100);
  const charge = r.charge,
    tier = c.driftTier,
    count = events.length;
  for (let i = 0; i < 100; i++) updateDrift(r, c, {}, 0);
  assert.equal(r.charge, charge);
  assert.equal(c.driftTier, tier);
  assert.equal(events.length, count);
});

test("actual Race input enables Easy drift and preserves Classic manual Shift", () => {
  for (const input of [
    { autoDrift: true, steer: 1, gas: true },
    { autoDrift: false, drift: true, steer: 1, gas: true },
  ]) {
    const { r, c } = fixture();
    for (let i = 0; i < 31; i++) r.step(dt, input);
    assert.equal(c.drifting, true);
    assert.ok(c.height > 0);
  }
});

test("Pro and Legend rivals charge through corners and spend real boosts on exit", () => {
  for (const skill of [0, 1, 2, 3]) {
    const { r } = fixture();
    const c = new Race(500).cars[1];
    r.skill = skill;
    c.v = 35;
    r.bend = () => 0.7;
    for (let i = 0; i < 220; i++) {
      r.time += dt;
      driftCorner(r, c, dt);
      surface(r, c, dt);
    }
    assert.equal(c.driftTier, skill >= 2 ? 3 : 0);
    r.bend = () => 0;
    driftCorner(r, c, dt);
    assert.equal(c.jet, skill >= 2 ? 1.6 : 0);
    assert.equal(r.boost, 0);
  }
});

test("a held Easy turn can reach ULTRA on a real bend on every current course", () => {
  for (let course = 0; course < 4; course++) {
    selectCourse(course);
    let completed = false;
    // Course authors can move bends when making room for a flight corridor.
    // Search the actual ribbon for a sustained corner instead of pinning metres.
    for (let d = 50; d < length - 40 && !completed; d += 20) {
      const steer = Math.sign(bend(d + 20));
      const r = new Race(
        length,
        undefined,
        -5.3,
        bend,
        course,
        (d) => frame(d).yaw,
        {
          rng: createRng(71),
          assist: false,
          ramps: [],
        },
      );
      r.cars = [r.player];
      r.pickups = [];
      r.zones = [];
      Object.assign(r.player, {
        d,
        x: -steer * 4.8,
        v: 35,
        heading: frame(d).yaw,
      });
      for (let i = 0; i < 240 && r.player.driftTier < 3; i++) {
        r.step(dt, { gas: true, steer, autoDrift: true });
        if (r.player.off || r.player.recover) break;
      }
      completed =
        r.player.driftTier === 3 && !r.player.off && !r.player.recover;
      if (completed) {
        r.step(dt, { gas: true, steer: 0, autoDrift: true });
        assert.equal(r.boost, 1.6);
      }
    }
    assert.ok(completed, `course ${course} has a usable ULTRA corner`);
  }
});
