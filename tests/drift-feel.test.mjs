import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng } from "../src/race.mjs";
import { drive, angle } from "../src/drive.mjs";
import { updateDrift, launch } from "../src/stunts.mjs";
const dt = 1 / 120;
function corner(curvature = -0.02) {
  const r = new Race(
    1000,
    () => {},
    -5.3,
    () => -Math.sin(curvature * 16) * 2,
    0,
    (d) => d * curvature,
    { rng: createRng(71), assist: false, ramps: [] },
  );
  r.cars = [r.player];
  r.pickups = [];
  r.zones = [];
  r.player.v = 35;
  return r;
}
test("Easy rejects long holds on straight, gentle and opposite bends", () => {
  for (const curvature of [0, -0.004, 0.02]) {
    const r = corner(curvature);
    for (let i = 0; i < 200; i++) {
      r.time += dt;
      updateDrift(r, r.player, { steer: 1, autoDrift: true }, dt);
    }
    assert.equal(r.player.drifting, false);
  }
});
test("drift turn initially carves at least as tightly as the ordinary turn, including its hop", () => {
  const a = corner(),
    b = corner();
  b.player.driftMode = 1;
  b.player.driftDirection = 1;
  b.player.driftHop = true;
  b.player.height = 0.1;
  for (let i = 0; i < 24; i++) {
    drive(a, a.player, { gas: true, steer: 1 }, dt, 8, false, 35);
    drive(b, b.player, { gas: true, steer: 1 }, dt, 8, true, 35);
  }
  assert.ok(
    Math.abs(b.player.heading) >= Math.abs(a.player.heading),
    `${b.player.heading} vs ${a.player.heading}`,
  );
});
test("a child can hold a real corner for five seconds without rough ground or recovery", () => {
  for (const curvature of [-0.012, -0.025, -0.045, 0.025]) {
    const r = corner(curvature),
      steer = -Math.sign(curvature);
    for (let i = 0; i < 600; i++) {
      r.step(dt, { gas: true, steer, autoDrift: true });
      assert.ok(Math.abs(r.player.x) < 6.8, `${curvature}: x=${r.player.x}`);
      assert.equal(r.player.recover, 0);
    }
    assert.equal(r.player.driftTier, 3);
    r.step(dt, { gas: true, autoDrift: true });
    assert.ok(r.boost > 1.5);
    assert.ok(Math.abs(angle(r.player.heading - r.tangent(r.player.d))) < 0.3);
  }
});
test("manual countersteer widens the slide without discarding earned charge", () => {
  const r = corner();
  for (let i = 0; i < 150; i++)
    r.step(dt, { gas: true, steer: 1, drift: true });
  const charge = r.player.charge;
  for (let i = 0; i < 20; i++)
    r.step(dt, { gas: true, steer: -1, drift: true });
  assert.ok(r.player.drifting);
  assert.ok(r.player.charge >= charge);
  r.step(dt, { gas: true });
  assert.ok(r.boost > 0);
});

test("a small terrain hop keeps the held Easy corner but cancels its charge", () => {
  const r = corner(-0.02),
    p = r.player;
  for (let i = 0; i < 120; i++)
    r.step(dt, { gas: true, steer: 1, autoDrift: true });
  assert.ok(p.charge > 0);
  launch(p, 12);
  assert.equal(p.charge, 0);
  for (let i = 0; i < 140; i++) {
    r.step(dt, { gas: true, steer: 1, autoDrift: true });
    assert.ok(Math.abs(p.x) < 6.8, `hop x=${p.x}`);
  }
  assert.equal(p.airDriftDirection, 0);
});

test("Easy countersteering catches the tail before it reaches the shoulder", () => {
  const r = corner(-0.02),
    p = r.player;
  Object.assign(p, { x: 4.6, vx: 14, heading: -0.45 });
  for (let i = 0; i < 50; i++) {
    r.step(dt, { gas: true, steer: -1, autoDrift: true });
    assert.ok(p.x < 6.8, `countersteer x=${p.x}`);
  }
});
