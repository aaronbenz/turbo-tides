import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng } from "../src/race.mjs";
import { launch } from "../src/terrain.mjs";
import { resolve } from "../src/contact.mjs";
import { MAX_SIM_STEP } from "../src/stunts.mjs";

const dt = 1 / 120;
const ramp = Object.freeze({
  id: "test-sky-skip",
  kind: "ramp",
  d: 50,
  span: 8,
  x: 0,
  width: 5.5,
  launchSpeed: 23,
  minEntrySpeed: 18,
  safeX: 5,
  trick: "star-roll",
  landingBoostSeconds: 0.65,
  archD: 115,
});

function fixture(descriptor = ramp, settings = {}) {
  const events = [];
  const r = new Race(
    500,
    (type, data) => events.push({ type, ...data }),
    -1.2,
    () => 0,
    0,
    () => 0,
    { rng: createRng(81), assist: false, ramps: [descriptor], settings },
  );
  r.cars = [r.player];
  r.pickups = [];
  r.zones = [];
  r.player.d = 47;
  r.player.v = 35;
  return { r, c: r.player, events };
}
function fly(r, input = { gas: true }) {
  for (let i = 0; i < 400 && !r.player.trick; i++) r.step(dt, input);
  assert.ok(r.player.trick, "crossed the ramp");
  let apex = 0;
  const startedAt = r.player.trick.startedAt;
  const endsAt = r.player.trick.endsAt;
  while (r.player.trick) {
    apex = Math.max(apex, r.player.height);
    r.step(dt, input);
    assert.ok(r.time < startedAt + 3, "flight must land");
  }
  return { apex, airtime: endsAt - startedAt };
}

test("35 m/s ramp flight clears 12–13 m for 2.1–2.3 seconds and lands once", () => {
  const { r, c, events } = fixture();
  const flight = fly(r);
  assert.ok(flight.apex >= 12 && flight.apex <= 13, flight.apex);
  assert.ok(flight.airtime >= 2.1 && flight.airtime <= 2.3, flight.airtime);
  const landed = events.filter((e) => e.type === "trickLanded");
  assert.equal(landed.length, 1);
  assert.ok(landed[0].distance > 75 && landed[0].distance < 78);
  assert.equal(landed[0].trick, ramp.trick);
  assert.equal(landed[0].featureId, ramp.id);
  assert.equal(c.longestJumpDistance, landed[0].distance);
  assert.equal(c.airFrom, null);
  assert.equal(c.trick, null);
  assert.ok(r.boost > 0.64 && r.boost <= 0.65);
  assert.equal(events.filter((e) => e.type === "archBroken").length, 1);
});

test("three laps grant three credits, including landing inside a wide ramp", () => {
  const { r, c, events } = fixture({ ...ramp, span: 140 });
  for (let lap = 0; lap < 3; lap++) {
    Object.assign(c, { d: 47 + 500 * lap, v: 35 });
    fly(r);
    for (let i = 0; i < 120; i++) r.step(dt, { gas: true });
    assert.equal(c.trick, null);
  }
  assert.deepEqual(
    events.filter((e) => e.type === "takeoff").map((e) => e.lap),
    [1, 2, 3],
  );
  assert.equal(events.filter((e) => e.type === "trickLanded").length, 3);
  assert.equal(events.filter((e) => e.type === "archBroken").length, 3);
  assert.equal(c.rampCredits[0], 2);
});

test("paused or zero-time updates cannot launch, advance, or duplicate rewards", () => {
  const { r, c, events } = fixture();
  for (let i = 0; i < 50; i++) r.step(0, { gas: true });
  assert.equal(c.trick, null);
  r.step(0.1, { gas: true });
  assert.ok(c.trick);
  const snapshot = [r.time, c.height, c.lift, c.trick.startedAt, events.length];
  for (let i = 0; i < 50; i++) r.step(0, { gas: true });
  assert.deepEqual(
    [r.time, c.height, c.lift, c.trick.startedAt, events.length],
    snapshot,
  );
  while (c.trick) r.step(dt, { gas: true });
  const count = events.length;
  for (let i = 0; i < 50; i++) r.step(0, {});
  assert.equal(events.length, count);
});

test("braking in flight cancels the landing boost even after releasing brake", () => {
  const { r, c, events } = fixture();
  r.step(0.1, { gas: true });
  r.step(dt, { gas: true, brake: true });
  while (c.trick) r.step(dt, { gas: true });
  assert.equal(r.boost, 0);
  assert.equal(events.filter((e) => e.type === "trickLanded").length, 1);
});

test("item hops never earn style boosts, including an item used during a ramp trick", () => {
  for (const duringRamp of [false, true]) {
    const { r, c, events } = fixture();
    if (duringRamp) r.step(0.1, { gas: true });
    else c.d = 200;
    r.activate(c, "vault");
    assert.equal(c.trick, null);
    while (c.height) r.step(dt, { gas: true });
    assert.equal(r.boost, 0);
    assert.equal(events.filter((e) => e.type === "trickLanded").length, 0);
  }
});

test("swept entry catches a narrow ramp at the front bumper and samples lateral position", () => {
  const { r, c, events } = fixture({ ...ramp, span: 0.001 });
  c.d = 47.8;
  r.step(dt, { gas: true });
  assert.ok(c.trick);
  assert.ok(c.d < ramp.d, "the centre has not crossed the ramp yet");
  assert.ok(Math.abs(c.airFrom - 47.9) < 1e-8);
  assert.equal(events.filter((e) => e.type === "takeoff").length, 1);
});

test("slow, bypassing, airborne, spinning, squashed and recovering cars cannot launch", () => {
  for (const patch of [
    { v: 10 },
    { x: ramp.safeX },
    { height: 3, lift: 1 },
    { spin: 1 },
    { squashUntil: 5 },
    { recover: 1 },
    { restart: true },
  ]) {
    const { r, c, events } = fixture();
    c.d = 47.89;
    Object.assign(c, patch);
    r.step(dt, { gas: true });
    assert.equal(
      events.some((e) => e.type === "takeoff"),
      false,
      JSON.stringify(patch),
    );
  }
});

test("five cars underneath an airborne racer cannot collide with it", () => {
  const { r, c } = fixture();
  r.step(1, { gas: true });
  assert.ok(c.height > 11);
  const others = new Race(
    500,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      rng: createRng(81),
    },
  ).cars.slice(1);
  others.forEach((other, i) =>
    Object.assign(other, {
      d: c.d + i - 2,
      x: c.x,
      v: 30,
      height: 0,
    }),
  );
  const before = [c.d, c.x, c.v, c.vx, c.hit];
  resolve([c, ...others], 500);
  assert.deepEqual([c.d, c.x, c.v, c.vx, c.hit], before);
});

test("rivals use the same ramp, trick, arch and descriptor landing reward", () => {
  const { r, events } = fixture({
    ...ramp,
    trick: "wheel-fan",
    landingBoostSeconds: 0.9,
  });
  const rival = new Race(500).cars[1];
  // Keep the constructed stunt pools sized to this fixture's course.
  const { c } = fixture();
  Object.assign(c, { id: 1, name: rival.name, d: 47, lane: 0, think: 100 });
  r.player.d = 250;
  r.player.v = 0;
  r.cars.push(c);
  for (let i = 0; i < 400 && !events.some((e) => e.type === "trickLanded"); i++)
    r.step(dt, {});
  const landed = events.find((e) => e.type === "trickLanded");
  assert.equal(landed.actorId, 1);
  assert.equal(landed.trick, "wheel-fan");
  assert.equal(c.jet, 0.9);
  assert.equal(r.boost, 0);
  assert.equal(events.filter((e) => e.type === "takeoff").length, 1);
});

test("long steps subdivide to at most 1/120 s and match fine-step flight", () => {
  assert.equal(MAX_SIM_STEP, dt);
  const a = fixture(),
    b = fixture();
  a.r.step(1, { gas: true });
  for (let i = 0; i < 120; i++) b.r.step(dt, { gas: true });
  for (const key of ["d", "height", "lift", "v"])
    assert.ok(Math.abs(a.c[key] - b.c[key]) < 1e-8, key);
  assert.deepEqual(a.events, b.events);
});

test("Gentle effects keeps identical flight physics and rewards", () => {
  const a = fixture(),
    b = fixture(ramp, { gentleEffects: true });
  assert.deepEqual(fly(a.r), fly(b.r));
  assert.deepEqual(a.events, b.events);
});

test("a second pass backwards across an already credited lip cannot re-award", () => {
  const { r, c, events } = fixture();
  fly(r);
  c.d = 47;
  c.v = 35;
  r.step(0.1, { gas: true });
  assert.equal(c.trick, null);
  assert.equal(events.filter((e) => e.type === "takeoff").length, 1);
  launch(c);
  assert.equal(c.airFrom, null);
});

test("a grounded racer can smash the foam arch once per lap without a trick bonus", () => {
  const { r, c, events } = fixture();
  c.d = ramp.archD - 2.2;
  r.step(dt, { gas: true });
  assert.equal(events.filter((e) => e.type === "archBroken").length, 1);
  c.d = ramp.archD - 2.2;
  r.step(dt, { gas: true });
  assert.equal(events.filter((e) => e.type === "archBroken").length, 1);
  assert.equal(r.boost, 0);
  assert.equal(events.filter((e) => e.type === "trickLanded").length, 0);
});
