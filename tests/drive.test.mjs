import assert from "node:assert/strict";
import test from "node:test";
import { Race, createRng } from "../src/race.mjs";
import { frame, selectCourse, length, bend } from "../src/world.js";
const tangent = (d) => frame(d).yaw;
function trackRace() {
  const r = new Race(length, () => {}, -1.2, bend, 0, tangent, {
    rng: createRng(123),
    assist: false,
  });
  r.cars = [r.player];
  r.pickups = [];
  r.zones = [];
  return r;
}
test("the car stays on the grid without gas and coasts to a stop", () => {
  const r = trackRace();
  for (let i = 0; i < 360; i++) r.step(1 / 120, {});
  assert.equal(r.player.d, 0);
  for (let i = 0; i < 60; i++) r.step(1 / 120, { gas: true });
  const speed = r.player.v;
  r.step(0.01, {});
  assert.ok(r.player.v > 0 && r.player.v < speed);
  for (let i = 0; i < 540; i++) r.step(1 / 120, {});
  assert.equal(r.player.v, 0);
});
test("without steering world heading stays fixed and the road curves away on every course", () => {
  for (let i = 0; i < 4; i++) {
    selectCourse(i);
    const r = trackRace(),
      p = r.player,
      start = tangent(0);
    for (let j = 0; j < 600 && !p.off; j++) {
      r.step(1 / 120, { gas: true });
      assert.ok(Math.abs(Math.sin(tangent(p.d) + p.yaw - start)) < 0.01);
    }
    assert.ok(p.off);
  }
});
test("steering changes heading and letting go does not snap it back", () => {
  for (const steer of [-1, 1]) {
    const r = new Race(
      800,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { rng: createRng(123), assist: false },
    );
    r.cars = [r.player];
    for (let j = 0; j < 50; j++) r.step(1 / 120, { gas: true, steer });
    const angle = r.player.yaw;
    assert.ok(angle * steer < -0.2);
    r.step(0.01, { gas: true });
    assert.ok(Math.abs(r.player.yaw - angle) < 0.03);
  }
});
test("five stars cause a named turbo even if the player already has a boost", () => {
  const events = [],
    r = new Race(
      800,
      (e) => events.push(e),
      undefined,
      undefined,
      undefined,
      undefined,
      { rng: createRng(123), assist: false },
    );
  r.stars = 4;
  r.boost = 2;
  r.pickups = [{ type: "star", x: 0, d: 0 }];
  r.step(0.01, { gas: true });
  assert.equal(r.stars, 5);
  assert.ok(r.boost > 3.6 && events.includes("starBoost"));
});
test("gas alone cannot finish a race via automatic spin recovery", () => {
  selectCourse(0);
  const r = trackRace();
  for (let i = 0; i < 1500; i++) r.step(1 / 120, { gas: true });
  assert.ok(r.player.restart);
  assert.equal(r.player.v, 0);
  const stopped = r.player.d;
  for (let i = 0; i < 240; i++) r.step(1 / 120, { gas: true });
  assert.equal(r.player.d, stopped);
  r.step(0.01, { gas: true, steer: 1 });
  assert.ok(r.player.v > 0);
});
