import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng } from "../src/race.mjs";
test("going wide spins the player and returns control on the road", () => {
  const r = new Race(
    830,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(123), assist: false },
  );
  let max = 0,
    spun = false;
  for (let i = 0; i < 500; i++) {
    r.step(1 / 120, { gas: true, steer: i < 205 ? 1 : 0 });
    max = Math.max(max, r.player.x);
    spun ||= r.player.spin > 0;
  }
  assert.ok(max > 9 && spun && Math.abs(r.player.x) < 6 && !r.player.spin);
});
test("vault clears a car and lands", () => {
  const r = new Race(
    830,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(123), assist: false },
  );
  r.item = "vault";
  r.use();
  for (let i = 0; i < 60; i++) r.step(1 / 120, {});
  assert.ok(r.player.height > 3);
  for (let i = 0; i < 120; i++) r.step(1 / 120, {});
  assert.equal(r.player.height, 0);
});
test("star magnet collects outside normal reach", () => {
  const r = new Race(
    830,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(123), assist: false },
  );
  r.pickups = [{ type: "star", x: 5, d: 1 }];
  r.item = "magnet";
  r.use();
  r.step(0.01, {});
  assert.equal(r.stars, 1);
});
test("weather warns before its delayed strike and Tempest grants protected speed", () => {
  for (const item of ["bloom", "tempest"]) {
    const r = new Race(
      830,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { rng: createRng(123), assist: false },
    );
    r.item = item;
    assert.equal(r.use().used, true);
    assert.equal(r.pendingWeather[0].itemId, item);
    if (item === "tempest") assert.ok(r.boost > 0 && r.player.shield > 0);
    else {
      assert.equal(r.boost, 0);
      for (let tick = 0; tick < 150; tick++) r.step(1 / 120, {});
      assert.ok(r.cars.some((c) => c.id && c.shrinkUntil > r.time));
    }
  }
});
test("difficulty changes rival pressure for identical drivers", () => {
  const races = [-5.3, -1.2, 2.1, 5.4].map(
    // Seed awards inside the shield bucket to compare pace, not random attacks.
    (speed) => {
      const rng = createRng(0);
      return new Race(717.36, () => {}, speed, undefined, 0, undefined, {
        assist: false,
        rng: () => rng() * 0.01,
      });
    },
  );
  for (const r of races)
    for (let i = 0; i < 2100; i++) r.step(1 / 120, { gas: true });
  const lead = races.map(
    (r) => Math.max(...r.cars.slice(1).map((c) => c.d)) - r.player.d,
  );
  assert.ok(
    lead[0] < lead[1] && lead[1] < lead[2] && lead[2] < lead[3],
    JSON.stringify(lead),
  );
});
test("a marked beach shortcut boosts instead of bogging down", () => {
  const r = new Race(
    740,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(123), assist: false },
  );
  Object.assign(r.player, { x: 9, d: r.zones[0].d + 2, v: 30 });
  r.step(0.008, {});
  assert.ok(!r.player.off && r.boost > 1);
});
