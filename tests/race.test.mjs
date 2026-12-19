import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng } from "../src/race.mjs";
test("three driven laps finish and results freeze", () => {
  const race = new Race(
    600,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(123), assist: false },
  );
  for (let i = 0; i < 7200; i++) race.step(1 / 60, { gas: true });
  assert.equal(race.finished, true);
  assert.equal(race.lap, 3);
  const time = race.time;
  race.step(1, {});
  assert.equal(race.time, time);
});
test("drifting needs steering and releases a turbo", () => {
  const r = new Race(
    900,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(123), assist: false },
  );
  for (let i = 0; i < 100; i++) r.step(0.016, { gas: true, drift: true });
  assert.equal(r.charge, 0);
  for (let i = 0; i < 24; i++)
    r.step(0.016, { gas: true, drift: true, steer: 1 });
  r.step(0.016, {});
  assert.ok(r.boost > 0);
  assert.ok(r.player.x <= 6);
});
test("a peel trips the following car once", () => {
  const r = new Race(
    900,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(123), assist: false },
  );
  for (const c of r.cars.slice(1)) c.d = -12;
  r.item = "banana";
  r.use();
  assert.equal(r.item, null);
  const bot = r.cars[1];
  bot.d = -4;
  bot.x = 0;
  for (let i = 0; i < 15; i++) r.step(0.016, {});
  assert.ok(bot.spin > 0);
  assert.equal(r.peels.length, 0);
});
test("winning rewards active driving", () => {
  // Hold both fields in the seeded protection bucket to measure driving,
  // independently of the newly tactical rivals' offensive item luck.
  const awards = () => {
    const rng = createRng(123);
    return () => rng() * 0.01;
  };
  const r = new Race(
    739.69,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: awards(), assist: false },
  );
  for (let i = 0; i < 9000 && !r.finished; i++) r.step(1 / 120, {});
  assert.ok(r.rank > 1);
  const fast = new Race(
    739.69,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: awards(), assist: false },
  );
  for (let i = 0; i < 9000 && !fast.finished; i++)
    fast.step(1 / 120, { gas: true });
  assert.ok(fast.rank < r.rank && fast.time < r.time);
  assert.equal(r.player.d, 0);
  assert.ok(fast.finished);
});
test("grinding against a rail does not charge drift", () => {
  const r = new Race(
    740,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(123), assist: false },
  );
  r.player.v = 30;
  r.player.x = 6;
  r.step(0.02, { drift: true, steer: 1 });
  assert.equal(r.charge, 0);
});
test("throwing a banana tracks the rival ahead before it lands", () => {
  const r = new Race(
    740,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(123), assist: false },
  );
  const bot = r.cars[1];
  Object.assign(bot, { x: 0, lane: 0, think: 100 });
  r.item = "banana";
  r.use();
  assert.ok(r.peels[0].air > 0);
  for (let j = 0; j < 80; j++) r.step(1 / 120, {});
  assert.equal(bot.spin, 0);
  for (let j = 0; j < 20; j++) r.step(1 / 120, {});
  assert.ok(bot.spin > 0);
});
