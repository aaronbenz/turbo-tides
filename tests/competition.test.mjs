import test from "node:test";
import assert from "node:assert/strict";
import { Race, prize, createRng } from "../src/race.mjs";
import { selectCourse, frame, length, landmarks } from "../src/world.js";
test("all four courses leave a safety margin beyond the shoulder", () => {
  const lengths = new Set();
  for (let i = 0; i < 4; i++) {
    selectCourse(i);
    lengths.add(length);
    for (let d = 0; d < length; d += 0.5) {
      const { p, yaw } = frame(d);
      assert.ok(
        Math.abs(Math.sin(frame(d + 1).yaw - yaw)) < 1 / 18,
        "inside shoulder folds",
      );
      for (const { x, z, radius } of landmarks)
        assert.ok(Math.hypot(x - p.x, z - p.z) > radius + 13);
    }
  }
  assert.equal(lengths.size, 4);
});
test("rear impact transfers speed and a side bump pushes both racers", () => {
  const r = new Race(
      740,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { rng: createRng(123), assist: false },
    ),
    [p, c] = r.cars;
  Object.assign(c, { d: 4.45, x: 0, v: 20 });
  p.v = 42;
  r.step(1 / 120, { gas: true });
  assert.ok(c.v > 24 && p.v < 37 && c.d - p.d >= 4.4);
  Object.assign(c, { d: p.d, x: 2.7, vx: -5 });
  p.vx = 5;
  r.step(1 / 120, { steer: 1 });
  assert.ok(c.x - p.x >= 2.79 && p.vx < 0 && c.vx > 0);
});
test("the base table starts with protection at both front and rear", () => {
  assert.equal(prize(6, 0), "shield");
  assert.equal(prize(1, 0), "shield");
  const r = new Race(
    740,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(123), assist: false },
  );
  r.item = "shield";
  r.use();
  assert.ok(r.player.shield > 0);
  r.peels.push({ x: 0, d: 0, owner: r.cars[1] });
  r.player.v = 10;
  r.step(0.01, { gas: true });
  assert.equal(r.player.spin, 0);
  assert.equal(r.player.shield, 0);
});
test("the field overtakes, drafts and uses items without teleporting", () => {
  const r = new Race(
    740,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(123), assist: false },
  );
  let drafting = false,
    bumps = 0;
  for (let j = 0; j < 6800 && !r.finished; j++) {
    const before = r.cars.map((c) => c.d);
    r.step(1 / 120, { gas: true });
    r.cars.forEach((c, i) => {
      assert.ok(Math.abs(c.d - before[i]) < 1);
      drafting ||= c.draft;
      bumps += +!!c.hit;
    });
  }
  assert.ok(drafting && bumps && r.cars.every((c, i) => !i || c.uses > 0));
});
test("cup standings reward consistent finishes and stop at four races", async () => {
  const { Cup } = await import("../src/cup.mjs");
  const cup = new Cup(),
    cars = new Race(
      740,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { rng: createRng(123), assist: false },
    ).cars;
  cup.record(cars);
  cup.record(cars);
  const results = cup.record([...cars].reverse());
  assert.equal(results[0].id, 0);
  cup.record(cars);
  cup.record(cars);
  assert.equal(cup.scores[0], 37);
});
test("a spinning car gets clearance for its sideways nose", () => {
  const r = new Race(
      740,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { rng: createRng(123), assist: false },
    ),
    [p, c] = r.cars;
  Object.assign(c, { d: p.d, x: 3, spin: 0.25 });
  r.step(0.008, {});
  assert.ok(c.x - p.x > 3.6);
});
