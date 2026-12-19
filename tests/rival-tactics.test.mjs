import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng } from "../src/race.mjs";
import { plan, pace, shouldUse } from "../src/rivals.mjs";
import { tuning } from "../src/terrain.mjs";
import { RIVAL_USE_DELAYS, RIVAL_ID_DELAY } from "../src/item-spec.mjs";

function fixture(item = "turbo", skill = 0) {
  const r = new Race(
    1000,
    () => {},
    tuning[skill],
    undefined,
    undefined,
    undefined,
    { rng: createRng(123) },
  );
  r.pickups = [];
  r.zones = [];
  const c = r.cars[1];
  Object.assign(c, { d: 100, v: 30, item, itemAwardedAt: 0, useAt: 0 });
  r.cars = [r.player, c];
  r.player.d = 300;
  r.time = RIVAL_USE_DELAYS[skill] + RIVAL_ID_DELAY * c.id;
  return { r, c };
}

test("every item respects each difficulty's reaction delay and recovery locks", () => {
  for (let skill = 0; skill < 4; skill++) {
    for (const item of [
      "shield",
      "banana",
      "pulse",
      "turbo",
      "triple",
      "comet",
      "magnet",
      "vault",
      "ghost",
      "bloom",
      "tempest",
    ]) {
      const { r, c } = fixture(item, skill);
      r.player.d = 110;
      r.pickups = [{ type: "star", d: 110, x: 0 }];
      r.time -= 0.001;
      assert.equal(shouldUse(r, c), false, `${skill}/${item} early`);
      r.time = 20;
      for (const lock of ["spin", "recover", "restart", "parked"]) {
        c[lock] = 1;
        assert.equal(shouldUse(r, c), false, `${skill}/${item}/${lock}`);
        c[lock] = 0;
      }
      c.finish = 0;
      assert.equal(shouldUse(r, c), false);
      c.finish = null;
      r.finished = true;
      assert.equal(shouldUse(r, c), false);
    }
  }
});

test("shields react only to visible warnings or nearby unfinished traffic", () => {
  const { r, c } = fixture("shield");
  r.player.item = "tempest";
  assert.equal(shouldUse(r, c), false, "hidden inventory is not a warning");
  r.pendingWeather = [{ targetIds: [c.id], endsAt: r.time + 1 }];
  assert.equal(shouldUse(r, c), true);
  r.pendingWeather[0].endsAt = r.time;
  assert.equal(shouldUse(r, c), false, "expired warning");
  r.player.d = c.d - 22;
  assert.equal(shouldUse(r, c), true);
  r.player.finish = 0;
  assert.equal(shouldUse(r, c), false);
  r.time = 8;
  assert.equal(shouldUse(r, c), true, "safe timeout clears slot");
});

test("local attacks use wrapped geometry and avoid protected, parked or airborne victims", () => {
  const { r, c } = fixture("banana");
  for (const d of [160, 82, 1160]) {
    r.player.d = d;
    assert.equal(shouldUse(r, c), true, `seed ${d}`);
  }
  for (const d of [160.01, 81.99]) {
    r.player.d = d;
    assert.equal(shouldUse(r, c), false, `seed ${d}`);
  }
  c.item = "pulse";
  r.player.d = 122;
  assert.equal(shouldUse(r, c), true);
  for (const [field, value, reset] of [
    ["shield", 1, 0],
    ["immune", 1, 0],
    ["ghost", 1, 0],
    ["height", 1.01, 0],
    ["parked", true, false],
    ["finish", 0, null],
  ]) {
    r.player[field] = value;
    assert.equal(shouldUse(r, c), false, field);
    r.player[field] = reset;
  }
  r.player.d = 122.01;
  assert.equal(shouldUse(r, c), false);
  r.time = 8;
  assert.equal(shouldUse(r, c), true, "empty drum after timeout");
});

test("boost tactics inspect the whole next 30 metres and space triple pips", () => {
  const { r, c } = fixture();
  assert.equal(shouldUse(r, c), true);
  r.bend = (d) => (d >= c.d + 25 ? 0.35 : 0);
  assert.equal(shouldUse(r, c), false);
  r.time = 8;
  assert.equal(shouldUse(r, c), true, "timeout permits a drivable bend");
  for (const field of ["height", "off"]) {
    c[field] = 1;
    assert.equal(shouldUse(r, c), false, field);
    c[field] = 0;
  }
  c.item = "triple";
  c.jet = 0.2;
  assert.equal(shouldUse(r, c), false);
  c.jet = 0.199;
  assert.equal(shouldUse(r, c), true);
  c.nextItemUseAt = r.time + 0.001;
  assert.equal(shouldUse(r, c), false);
});

test("kite, fin and mist wait for an opportunity then use safely at timeout", () => {
  const { r, c } = fixture("magnet");
  assert.equal(shouldUse(r, c), false);
  r.pickups = [{ type: "star", d: 150, x: -4 }];
  assert.equal(shouldUse(r, c), true);
  r.pickups[0].d = 150.01;
  assert.equal(shouldUse(r, c), false);
  c.d = 980;
  r.pickups[0].d = 20;
  assert.equal(shouldUse(r, c), true, "star row across lap seam");
  c.d = 100;
  c.item = "vault";
  for (const gap of [4, 18]) {
    r.player.d = c.d + gap;
    assert.equal(shouldUse(r, c), true);
  }
  c.height = 1;
  assert.equal(shouldUse(r, c), false, "never relaunch in midair");
  c.height = 0;
  c.item = "ghost";
  r.player.d = 300;
  assert.equal(shouldUse(r, c), false);
  c.off = true;
  assert.equal(shouldUse(r, c), true);
  c.off = false;
  r.cars.push({ ...r.player, id: 2, d: 95, x: c.x });
  r.player.d = 105;
  r.player.x = c.x;
  assert.equal(shouldUse(r, c), true, "boxed between cars");
  r.cars = [c];
  r.time = 8;
  for (const item of ["magnet", "vault", "ghost"]) {
    c.item = item;
    assert.equal(shouldUse(r, c), true, item);
  }
});

test("weather uses promptly and delegates invalid conversion to useFor without mutation", () => {
  for (const item of ["bloom", "tempest"]) {
    const { r, c } = fixture(item);
    const inventory = {
      item: c.item,
      charges: c.itemCharges,
      serial: c.itemSerial,
    };
    assert.equal(shouldUse(r, c), true);
    r.player.d = c.d - 5;
    assert.equal(
      shouldUse(r, c),
      true,
      "invalid weather must be converted, not hoarded",
    );
    assert.deepEqual(
      { item: c.item, charges: c.itemCharges, serial: c.itemSerial },
      inventory,
    );
    assert.equal(r.useFor(c.id).used, true);
    assert.ok(c.jet > 0);
    assert.equal(c.item, null);
  }
});

test("Cruise and Sport lane plans do not follow the player's passing lane", () => {
  for (const skill of [0, 1]) {
    const { r, c } = fixture("shield", skill);
    c.d = 110;
    r.player.d = 100;
    const lanes = [];
    for (const x of [-4.8, 4.8]) {
      r.player.x = x;
      plan(r, c);
      lanes.push(c.lane);
    }
    assert.equal(lanes[0], lanes[1]);
  }
});

test("Pro and Legend pace remains the original formula", () => {
  for (const skill of [2, 3]) {
    const { r, c } = fixture("turbo", skill);
    const expected =
      36.4 -
      3.1 +
      r.difficulty -
      1.2 +
      Math.min([1, 3, 4, 5][skill], 200 * 0.055) +
      Math.min([0.6, 1, 1.5, 2][skill], 200 * 0.035) +
      Math.sin(c.d * 0.05 + c.id) * 1.3;
    assert.equal(pace(r, c), expected);
  }
});

test("reaction deadlines include the actual pickup time, car identity and explicit useAt", () => {
  for (let skill = 0; skill < 4; skill++) {
    for (let id = 1; id <= 5; id++) {
      const { r, c } = fixture("shield", skill);
      c.id = id;
      c.itemAwardedAt = 23;
      r.player.d = c.d + 10;
      const deadline = 23 + RIVAL_USE_DELAYS[skill] + RIVAL_ID_DELAY * id;
      r.time = deadline - 0.001;
      assert.equal(shouldUse(r, c), false);
      r.time = deadline;
      assert.equal(shouldUse(r, c), true);
      c.useAt = deadline + 1;
      assert.equal(shouldUse(r, c), false);
    }
  }
});

test("tactics treat a human and an AI in the same geometry equally", () => {
  for (const item of ["shield", "banana", "pulse", "vault"]) {
    const { r, c } = fixture(item);
    r.player.d = c.d + 10;
    const human = shouldUse(r, c);
    const bot = { ...r.player, id: 4 };
    r.cars = [c, bot];
    assert.equal(shouldUse(r, c), human, item);
    bot.shield = 5;
    c.item = "pulse";
    assert.equal(shouldUse(r, c), false);
  }
});

test("lane planning avoids a seed's predicted landing patch rather than its launch point", () => {
  const { r, c } = fixture();
  c.x = 0;
  plan(r, c);
  assert.equal(c.lane, 0);
  r.peels = [{ d: 20, x: 4, landingD: 110, landingX: 0, locked: true }];
  plan(r, c);
  assert.notEqual(c.lane, 0);
  r.peels[0].landingD = 50;
  plan(r, c);
  assert.equal(c.lane, 0);
});
