import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng } from "../src/race.mjs";
import { collectBoxes } from "../src/boxes.mjs";
import { updateItemEffects } from "../src/item-effects.mjs";
import * as spec from "../src/item-spec.mjs";

function fixture(seed = 1904, difficulty = -1.2) {
  const events = [];
  const r = new Race(
    1000,
    (type, payload) => events.push({ type, ...payload }),
    difficulty,
    () => 0,
    0,
    () => 0,
    { rng: createRng(seed), assist: false },
  );
  r.time = 20;
  r.zones = [];
  r.pickups = [];
  r.cars.forEach((c, i) => {
    Object.assign(c, {
      d: 500 + 60 * i,
      v: 30,
      x: 0,
      think: 100,
      nextPad: Infinity,
    });
  });
  return { r, p: r.player, events };
}
function effectsAt(r, time) {
  const dt = time - r.time;
  r.time = time;
  updateItemEffects(r, dt);
}
function use(r, car, item) {
  car.item = item;
  assert.equal(r.useFor(car.id).used, true);
}
function ticks(r, seconds, input = { gas: true }) {
  for (let i = 0; i < Math.round(seconds * 120); i++) r.step(1 / 120, input);
}

for (const item of ["bloom", "tempest"]) {
  test(`${item} warns, resolves once at its deadline, and releases the weather budget`, () => {
    const { r, p, events } = fixture();
    use(r, p, item);
    const warning = events.find((e) => e.type === "weatherWarn");
    assert.ok(warning);
    const duration =
      item === "bloom"
        ? spec.BLOOM_WARNING_SECONDS
        : spec.TEMPEST_WARNING_SECONDS;
    assert.equal(warning.endsAt, 20 + duration);
    assert.deepEqual(
      warning.targetIds,
      item === "bloom" ? [5, 4, 3, 2, 1] : [5],
    );
    assert.equal(r.pendingWeather.length, 1);
    assert.equal(r.weatherReservation.endsAt, warning.endsAt);
    effectsAt(r, warning.endsAt - 0.001);
    assert.ok(r.cars.every((c) => c.slowUntil === 0));
    effectsAt(r, warning.endsAt);
    const hit = events.find((e) => e.type === "weatherHit");
    assert.deepEqual(hit.targetIds, warning.targetIds);
    assert.equal(hit.serial, warning.serial);
    assert.equal(r.cars[5].slowRatio, item === "bloom" ? 0.8 : 0.65);
    assert.equal(r.cars[5].spin, 0);
    assert.equal(r.cars[5].v, 30);
    assert.equal(r.cars[5].immune, (item === "bloom" ? 2.5 : 2) + 2);
    assert.equal(r.weatherReservation, null);
    assert.equal(r.pendingWeather.length, 0);
    assert.equal(r.weatherCooldownUntil, warning.endsAt + 18);
    effectsAt(r, warning.endsAt + 0.01);
    assert.equal(events.filter((e) => e.type === "weatherHit").length, 1);
  });
}

test("Bloom recomputes ahead-only targets at impact using total race distance", () => {
  const { r, p, events } = fixture();
  p.d = 1500;
  r.cars[1].d = 501; // Physically one metre ahead, a lap behind.
  r.cars[2].d = 1530;
  r.cars[3].d = 1490;
  r.cars[4].d = 1600;
  r.cars[5].d = 1700;
  use(r, p, "bloom");
  r.cars[2].d = 1495;
  r.cars[3].d = 1540;
  r.cars[4].finish = 20.2;
  r.cars[5].height = 4;
  effectsAt(r, 21.2);
  assert.deepEqual(
    events.find((e) => e.type === "weatherHit").targetIds,
    [5, 3],
  );
  for (const id of [0, 1, 2, 4]) assert.equal(r.cars[id].slowUntil, 0);
  assert.equal(r.cars[5].shrinkUntil, 23.7);
});

test("Tempest reaches a leader 300 m away and locks that ID through a lead change", () => {
  const { r, p, events } = fixture();
  assert.equal(r.cars[5].d - p.d, 300);
  p.spin = 0.4;
  use(r, p, "tempest");
  assert.equal(r.boost, 2.2);
  assert.equal(p.shield, 2.2);
  assert.equal(p.spin, 0);
  r.cars[4].d = 900;
  effectsAt(r, 21.8);
  assert.deepEqual(events.find((e) => e.type === "weatherHit").targetIds, [5]);
  assert.equal(r.cars[4].slowUntil, 0);
  assert.equal(r.cars[5].shrinkUntil, 0);
});

test("weather protection has deterministic precedence and cannot stack or refresh a slow", () => {
  const { r, p, events } = fixture();
  Object.assign(r.cars[1], { shield: 5, parked: true });
  Object.assign(r.cars[2], {
    shield: 5,
    immune: 3,
    slowUntil: 25,
    slowRatio: 0.65,
  });
  Object.assign(r.cars[3], { shield: 5, ghost: 4 });
  Object.assign(r.cars[4], { shield: 5 });
  Object.assign(r.cars[5], { height: 4 });
  use(r, p, "bloom");
  effectsAt(r, 21.2);
  assert.deepEqual(events.find((e) => e.type === "weatherHit").targetIds, [5]);
  assert.deepEqual(
    events.find((e) => e.type === "weatherBlocked").targetIds,
    [4, 3, 2],
  );
  assert.equal(r.cars[1].shield, 5);
  assert.equal(r.cars[2].shield, 5);
  assert.equal(r.cars[2].immune, 3);
  assert.equal(r.cars[2].slowUntil, 25);
  assert.equal(r.cars[2].slowRatio, 0.65);
  assert.equal(r.cars[3].shield, 5);
  assert.equal(r.cars[4].shield, 0);
  assert.equal(r.cars[4].immune, 1);
  assert.equal(p.spin, 0);
  effectsAt(r, 23.7);
  assert.equal(r.cars[5].slowRatio, 1);
  assert.equal(r.cars[5].shrinkUntil, 0);
});

for (const defense of ["shield", "ghost"]) {
  test(`the marked leader can activate ${defense} during a Tempest warning`, () => {
    const { r, p, events } = fixture();
    use(r, p, "tempest");
    use(r, r.cars[5], defense);
    effectsAt(r, 21.8);
    assert.equal(r.cars[5].slowUntil, 0);
    assert.equal(
      events.some((e) => e.type === "weatherHit"),
      false,
    );
    assert.deepEqual(
      events.find((e) => e.type === "weatherBlocked").targetIds,
      [5],
    );
    assert.equal(r.boost, 2.2);
  });
}

test("weather targets the player with identical protection and leaves steering available", () => {
  for (const item of ["bloom", "tempest"]) {
    const { r, p } = fixture();
    p.d = 900;
    use(r, r.cars[1], item);
    effectsAt(r, r.pendingWeather[0].endsAt);
    assert.equal(p.spin, 0);
    assert.equal(p.immune, 4.5);
    const heading = p.heading;
    r.step(1 / 120, { gas: true, steer: 1 });
    assert.ok(p.heading < heading);
    assert.ok(p.v > 0);
  }
});

test("weather caps the full boosted/drafted speed target for humans and rivals", () => {
  for (const id of [0, 1]) {
    const { r } = fixture();
    const car = r.cars[id];
    r.cars = id ? [r.player, car] : [car];
    if (id) r.player.d = -200;
    car.slowUntil = 100;
    car.slowRatio = 0.65;
    r.boost = car.jet = 100;
    ticks(r, 3);
    assert.ok(car.v > 24 && car.v < 28, `${id}: ${car.v}`);
    assert.equal(car.spin, 0);
  }
});

for (const cancel of [
  "passed",
  "target finished",
  "actor finished",
  "released",
]) {
  test(`Tempest cancellation: ${cancel}`, () => {
    const { r, p, events } = fixture();
    use(r, p, "tempest");
    const serial = p.itemSerial;
    if (cancel === "passed") r.cars[5].d = p.d - 1;
    if (cancel === "target finished") r.cars[5].finish = 20.5;
    if (cancel === "actor finished") p.finish = 20.5;
    if (cancel === "released") r.releaseWeather(serial);
    effectsAt(r, 21.8);
    assert.equal(
      events.some((e) => e.type === "weatherHit"),
      false,
    );
    assert.equal(r.pendingWeather.length, 0);
    assert.equal(r.weatherReservation, null);
    assert.ok(r.weatherCooldownUntil >= 38);
    assert.ok(r.cars.every((c) => c.slowUntil === 0));
  });
}

test("crossing the finish during the impact step cancels the locked strike", () => {
  const { r, p, events } = fixture();
  use(r, p, "tempest");
  const impact = r.pendingWeather[0].endsAt;
  r.time = impact - 1 / 120;
  Object.assign(r.cars[5], { d: 2999.9, v: 30 });
  r.step(1 / 120, { gas: true });
  assert.notEqual(r.cars[5].finish, null);
  assert.equal(r.cars[5].slowUntil, 0);
  assert.equal(
    events.some((e) => e.type === "weatherHit"),
    false,
  );
});

test("same-tick weather contacts reserve atomically and full triples still break boxes", () => {
  const { r, p } = fixture();
  r.cars.forEach((c, i) =>
    Object.assign(c, {
      d: i < 2 ? 40 : 400 + i * 50,
      beforeD: i < 2 ? 37 : 400 + i * 50,
      x: i === 1 ? 4 : 0,
      beforeX: i === 1 ? 4 : 0,
    }),
  );
  r.pickups = [
    { type: "box", d: 40, x: 0 },
    { type: "box", d: 40, x: 4 },
  ];
  r.cars.reverse();
  collectBoxes(r, 0.1);
  assert.equal(p.item, "tempest");
  assert.equal(r.cars.find((c) => c.id === 1).item, "comet");
  assert.equal(r.weatherReservation.actorId, 0);
  r.releaseWeather(p.itemSerial);
  p.item = "triple";
  use(r, p, "triple");
  const serial = p.itemSerial;
  p.row = null;
  r.time += 3;
  collectBoxes(r, 0.1);
  assert.equal(p.itemCharges, 2);
  assert.equal(p.itemSerial, serial);
  assert.equal(r.pickups[0].collector, 0);
  assert.ok(r.pickups[0].readyAt > r.time);
});

test("held expiry converts in place, a launched warning outlives its former hold deadline", () => {
  const { r, p, events } = fixture();
  assert.equal(r.award(0), "tempest");
  const serial = p.itemSerial;
  const awardedAt = p.itemAwardedAt;
  const paused = JSON.stringify({
    time: r.time,
    reservation: r.weatherReservation,
    item: p.item,
  });
  // Presenters may read repeatedly during pause; no step means no elapsed racing time.
  for (let i = 0; i < 100; i++) void r.order;
  assert.equal(
    JSON.stringify({
      time: r.time,
      reservation: r.weatherReservation,
      item: p.item,
    }),
    paused,
  );
  effectsAt(r, 29.999);
  assert.equal(p.item, "tempest");
  effectsAt(r, 30);
  assert.equal(p.item, "comet");
  assert.equal(p.itemSerial, serial);
  assert.equal(p.itemAwardedAt, awardedAt);
  assert.equal(r.weatherCooldownUntil, 48);
  assert.equal(events.filter((e) => e.type === "itemAwarded").length, 2);
  const second = fixture().r;
  second.award(0);
  second.time = 29.9;
  second.use();
  effectsAt(second, 30);
  assert.equal(second.pendingWeather.length, 1);
  assert.equal(second.weatherReservation.endsAt, 31.7);
  effectsAt(second, 31.7);
  assert.equal(second.pendingWeather.length, 0);
});

test("use-time conversion tests ahead and finish margin without repeating collection gap gates", () => {
  for (const distance of [1, 50]) {
    const { r, p } = fixture();
    r.cars.slice(1).forEach((c) => {
      c.d = p.d + distance;
    });
    use(r, p, "tempest");
    assert.equal(r.pendingWeather.length, 1);
    assert.deepEqual(r.pendingWeather[0].targetIds, [1]);
  }
  for (const invalid of ["lead", "finish margin"]) {
    const { r, p, events } = fixture();
    r.award(0);
    const serial = p.itemSerial;
    if (invalid === "lead") p.d = 900;
    else r.cars[5].d = 2880.001;
    r.use();
    assert.equal(r.pendingWeather.length, 0);
    assert.equal(events.findLast((e) => e.type === "itemUsed").itemId, "comet");
    assert.equal(p.itemSerial, serial);
    assert.equal(r.boost, 2.2);
  }
});

test("orphaned or finished held reservations release once, and a new race resets everything", () => {
  for (const finish of [false, true]) {
    const { r, p } = fixture();
    r.award(0);
    const serial = p.itemSerial;
    if (finish) p.finish = 20;
    else p.item = null;
    effectsAt(r, 20.1);
    assert.equal(r.weatherReservation, null);
    const cooldown = r.weatherCooldownUntil;
    r.releaseWeather(serial);
    effectsAt(r, 21);
    assert.equal(r.weatherCooldownUntil, cooldown);
  }
  const { r } = fixture();
  assert.equal(r.itemSequence, 0);
  assert.equal(r.weatherReservation, null);
  assert.equal(r.weatherCooldownUntil, 0);
  assert.deepEqual(r.pendingWeather, []);
  assert.deepEqual(r.peels, []);
  assert.ok(
    r.cars.every(
      (c) => !c.item && !c.slowUntil && !c.shrinkUntil && c.stars === 0,
    ),
  );
});

test("triple uses one pip per fresh call, cannot bank boost, and survives held input/braking", () => {
  const { r, p } = fixture();
  r.cars = [p];
  use(r, p, "triple");
  const serial = p.itemSerial;
  assert.deepEqual(r.useFor(0), { used: false, remaining: 2 });
  r.time += 0.299;
  assert.equal(r.use().used, false);
  r.time = 20.3;
  assert.deepEqual(r.use(), { used: true, remaining: 1 });
  assert.equal(r.boost, 1.5);
  ticks(r, 0.5, { gas: true, item: true });
  assert.equal(p.itemCharges, 1);
  r.step(1 / 120, { brake: true });
  assert.equal(r.boost, 0);
  assert.equal(p.itemCharges, 1);
  assert.deepEqual(r.use(), { used: true, remaining: 0 });
  assert.equal(p.itemSerial, serial);
  assert.equal(p.item, null);
});

for (const item of ["turbo", "triple", "comet"]) {
  test(`${item} has identical boost duration for the player and every rival`, () => {
    const { r } = fixture();
    for (const car of r.cars) use(r, car, item);
    const duration = item === "comet" ? 2.2 : 1.5;
    assert.equal(r.boost, duration);
    for (const car of r.cars.slice(1)) assert.equal(car.jet, duration);
  });
}

test("self buffs use the catalog numbers and neither comet nor mist clears recovery", () => {
  const { r, p } = fixture();
  for (const [item, field, value] of [
    ["shield", "shield", 5],
    ["magnet", "magnet", 7],
    ["vault", "lift", 14],
    ["ghost", "ghost", 4],
  ]) {
    p.nextItemUseAt = 0;
    use(r, p, item);
    assert.equal(p[field], value);
  }
  p.recover = 0.8;
  p.restart = true;
  for (const item of ["comet", "ghost"]) {
    p.spin = 0.4;
    p.nextItemUseAt = 0;
    use(r, p, item);
    assert.equal(p.spin, 0);
    assert.equal(p.recover, 0.8);
    assert.equal(p.restart, true);
  }
});

test("pulse is local across laps, skips airborne and finished cars, and respects parked protection", () => {
  const { r, p } = fixture();
  r.cars[1].d = p.d + r.length + 10;
  Object.assign(r.cars[2], { d: p.d - 10, height: 1.01, shield: 5 });
  Object.assign(r.cars[3], { d: p.d + 20, shield: 5, parked: true });
  Object.assign(r.cars[4], { d: p.d + 21, finish: 19, shield: 5 });
  Object.assign(r.cars[5], { d: p.d + 23 });
  use(r, p, "pulse");
  assert.equal(p.wave, 0.52);
  assert.equal(r.cars[1].spin, 0.55);
  assert.equal(r.cars[1].immune, 2.55);
  for (const id of [2, 3, 4]) {
    assert.equal(r.cars[id].shield, 5);
    assert.equal(r.cars[id].spin, 0);
  }
  assert.equal(r.cars[5].spin, 0);
});

test("local spin caps the player at 0.55 s and protects through the effect plus recovery", () => {
  const { r, p } = fixture();
  r.trip(p, 1);
  assert.equal(p.spin, 0.55);
  assert.equal(p.immune, 4.5);
  const speed = p.v;
  r.trip(p, 1);
  assert.equal(p.v, speed);
  const bot = r.cars[1];
  bot.shield = 5;
  r.trip(bot, 0.55);
  assert.equal(bot.shield, 0);
  assert.equal(bot.immune, 1);
  assert.equal(bot.spin, 0);
});

test("seed telegraphs for 0.8 s, locks its landing lane at 0.4 s, and permits a late dodge", () => {
  const { r, p } = fixture();
  const target = r.cars[1];
  target.d = p.d + 30;
  use(r, p, "banana");
  const seed = r.peels[0];
  assert.equal(seed.air, 0.8);
  target.x = 2;
  effectsAt(r, 20.4);
  assert.equal(seed.locked, true);
  assert.equal(seed.landingX, 2);
  target.x = -3;
  effectsAt(r, 20.799);
  assert.ok(seed.air > 0);
  assert.equal(target.spin, 0);
  effectsAt(r, 20.8);
  assert.equal(seed.air, 0);
  assert.equal(seed.x, 2);
  assert.equal(target.spin, 0);
  target.x = 2;
  effectsAt(r, 20.81);
  assert.equal(target.spin, 0.55);
  assert.equal(r.peels.length, 0);
});

test("seeds use physical forward targeting across laps and ignore finished candidates", () => {
  const { r, p } = fixture();
  p.d = 1500;
  r.cars[1].d = 510;
  r.cars[2].d = 1510;
  r.cars[2].finish = 18;
  r.cars[3].d = 1510;
  r.cars[4].d = 1511;
  r.cars[5].d = 1400;
  r.cars.reverse();
  use(r, p, "banana");
  assert.equal(r.peels[0].target.id, 1);
});

test("rear seeds expire after 8 racing seconds and the reusable pool never exceeds 12", () => {
  const { r, p } = fixture();
  r.cars = [p];
  const objects = new Set();
  for (let i = 0; i < 60; i++) {
    r.activate(p, "banana");
    assert.ok(r.peels.length <= 12);
    r.peels.forEach((seed) => objects.add(seed));
  }
  assert.equal(objects.size, 12);
  assert.equal(r.peels[0].d, p.d - 3);
  assert.equal(r.peels[0].air, 0);
  effectsAt(r, 27.999);
  assert.equal(r.peels.length, 12);
  effectsAt(r, 28);
  assert.equal(r.peels.length, 0);
  for (let i = 0; i < 12; i++) r.activate(p, "banana");
  assert.ok(r.peels.every((seed) => objects.has(seed)));
});

test("a ground seed hits one shielded victim and misses phase, height, parked and finished cars", () => {
  const { r, p } = fixture();
  r.cars.slice(1).forEach((c) => {
    c.d = p.d - 3;
  });
  Object.assign(r.cars[1], { ghost: 2, shield: 5 });
  Object.assign(r.cars[2], { height: 1.1, shield: 5 });
  Object.assign(r.cars[3], { parked: true, shield: 5 });
  Object.assign(r.cars[4], { finish: 19, shield: 5 });
  r.cars[5].shield = 5;
  use(r, p, "banana");
  effectsAt(r, 20.01);
  assert.equal(r.peels.length, 0);
  for (const id of [1, 2, 3, 4]) assert.equal(r.cars[id].shield, 5);
  assert.equal(r.cars[5].shield, 0);
  assert.equal(r.cars[5].immune, 1);
});

test("Star Kite credits each car independently per lap and keeps the player adapter", () => {
  const { r, p } = fixture();
  const bot = r.cars[1];
  r.cars = [p, bot];
  r.pickups = Array.from({ length: 5 }, (_, i) => ({
    type: "star",
    x: 12,
    d: 100 + 4 * i,
  }));
  use(r, p, "magnet");
  use(r, bot, "magnet");
  for (const star of r.pickups) {
    p.d = bot.d = star.d;
    p.x = 0;
    bot.x = 4;
    r.step(0, { gas: true });
  }
  assert.equal(r.stars, 5);
  assert.equal(p.stars, 5);
  assert.equal(bot.stars, 5);
  assert.equal(r.boost, 1.7);
  assert.equal(bot.jet, 1.7);
  r.step(0, { gas: true });
  assert.equal(bot.stars, 5);
  p.d += r.length;
  bot.d += r.length;
  r.step(0, { gas: true });
  assert.equal(r.stars, 6);
  assert.equal(bot.stars, 6);
  r.stars = 9;
  assert.equal(p.stars, 9);
});

test("a rival collecting a star leaves the player's star visible and collectible", () => {
  const { r, p } = fixture();
  const bot = r.cars[1];
  r.cars = [p, bot];
  const star = { type: "star", x: 0, d: 100 };
  r.pickups = [star];
  bot.d = 100;
  r.step(0, { gas: true });
  assert.equal(bot.stars, 1);
  assert.equal(star.taken, undefined);
  p.d = 100;
  bot.d = 130;
  r.step(0, { gas: true });
  assert.equal(r.stars, 1);
  assert.equal(star.taken, 0);
});

test("passed events describe actual order changes once with stable car IDs", () => {
  const { r, p, events } = fixture();
  r.cars = [r.cars[1], p];
  const bot = r.cars[0];
  Object.assign(p, { d: 100, x: -4, v: 40 });
  Object.assign(bot, { d: 100.1, x: 4, v: 10 });
  r.step(1 / 120, { gas: true });
  assert.deepEqual(
    events
      .filter((e) => e.type === "passed")
      .map((e) => [e.actorId, e.targetIds]),
    [[0, [1]]],
  );
  r.step(1 / 120, { gas: true });
  assert.equal(events.filter((e) => e.type === "passed").length, 1);
});

test("rival use is evaluated on think ticks after the reaction delay", () => {
  const { r } = fixture();
  const bot = r.cars[1];
  r.award(bot.id);
  bot.item = "shield";
  bot.think = 0;
  r.step(1 / 120, { gas: true });
  assert.equal(bot.uses, 0);
  r.time = bot.useAt;
  bot.think = 0.1;
  r.step(1 / 120, { gas: true });
  assert.equal(bot.uses, 0);
  bot.think = 0;
  r.cars[2].d = bot.d + 10;
  r.step(1 / 120, { gas: true });
  assert.equal(bot.uses, 1);
});

test("finished race freezes pending effects, shields, charges and seeds", () => {
  const { r, p } = fixture();
  use(r, p, "tempest");
  r.activate(p, "banana");
  r.finished = true;
  const before = JSON.stringify(r);
  r.step(100, { gas: true, item: true });
  assert.equal(JSON.stringify(r), before);
  assert.equal(r.use().used, false);
  assert.equal(r.award(0), null);
  assert.equal(r.activate(p, "pulse"), false);
});

test("pause freezes warning, seed and buff deadlines until simulation resumes", () => {
  const { r, p, events } = fixture();
  use(r, p, "tempest");
  r.activate(p, "banana");
  const before = JSON.stringify({
    time: r.time,
    warning: r.pendingWeather,
    seed: r.peels,
    shield: p.shield,
    boost: r.boost,
  });
  for (let frame = 0; frame < 1000; frame++) {
    void r.pendingWeather[0].endsAt;
    void r.peels[0].air;
  }
  assert.equal(
    JSON.stringify({
      time: r.time,
      warning: r.pendingWeather,
      seed: r.peels,
      shield: p.shield,
      boost: r.boost,
    }),
    before,
  );
  ticks(r, 1);
  assert.equal(
    events.some((e) => e.type === "weatherHit"),
    false,
  );
  assert.ok(p.shield > 1.19 && p.shield < 1.21);
  ticks(r, 0.9);
  assert.equal(events.filter((e) => e.type === "weatherHit").length, 1);
});

test("finishers cannot consume inventory or launch effects and shields keep their duration", () => {
  const { r } = fixture();
  const car = r.cars[1];
  car.item = "pulse";
  car.shield = 3;
  car.finish = 19;
  assert.deepEqual(r.useFor(car.id), { used: false, remaining: 0 });
  assert.equal(r.activate(car, "tempest"), false);
  assert.equal(r.award(car.id), null);
  r.trip(car, 0.55);
  assert.equal(car.shield, 3);
  assert.equal(car.spin, 0);
});

test("a seed lands safely when its marked car finishes during flight", () => {
  const { r, p } = fixture();
  r.cars[1].d = p.d + 20;
  use(r, p, "banana");
  const seed = r.peels[0];
  effectsAt(r, 20.2);
  r.cars[1].finish = 20.2;
  effectsAt(r, 20.8);
  assert.equal(seed.air, 0);
  assert.ok(Number.isFinite(seed.d) && Number.isFinite(seed.x));
  assert.equal(r.cars[1].spin, 0);
  effectsAt(r, 28);
  assert.equal(r.peels.length, 0);
});

test("weather followed by local attacks cannot consume another shield or extend immunity", () => {
  const { r, p } = fixture();
  use(r, p, "bloom");
  effectsAt(r, 21.2);
  const car = r.cars[1];
  const until = car.slowUntil;
  const immunity = car.immune;
  car.shield = 5;
  r.trip(car, 0.55);
  assert.equal(car.shield, 5);
  assert.equal(car.spin, 0);
  assert.equal(car.immune, immunity);
  assert.equal(car.slowUntil, until);
  const lead = r.cars[5];
  r.cars = [p, lead];
  ticks(r, 2.5);
  assert.ok(r.time >= until - 1e-9);
  r.step(1 / 120, { gas: true });
  assert.equal(lead.slowRatio, 1);
  assert.ok(lead.immune > 1.98);
});

test("a directly assigned weather item starts its hold clock on normalization", () => {
  const { r, p } = fixture();
  r.item = "tempest";
  r.step(0, { gas: true });
  assert.equal(p.item, "tempest");
  assert.equal(r.use().used, true);
  assert.ok(p.itemSerial > 0);
  assert.equal(p.itemAwardedAt, 20);
  assert.equal(r.pendingWeather[0].serial, p.itemSerial);
});

test("a shield expiring during the warning cannot block the eventual impact", () => {
  const { r, p, events } = fixture();
  r.cars[5].shield = 1;
  use(r, p, "tempest");
  ticks(r, 1.9);
  assert.deepEqual(events.find((e) => e.type === "weatherHit").targetIds, [5]);
  assert.equal(
    events.some((e) => e.type === "weatherBlocked"),
    false,
  );
});
