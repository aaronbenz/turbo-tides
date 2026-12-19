import test from "node:test";
import assert from "node:assert/strict";
import { Race, prize, awardFor, createRng } from "../src/race.mjs";
import {
  itemIds,
  itemNames,
  itemDescriptions,
  itemCharges,
  rankWeights,
  WEATHER_HOLD_SECONDS,
  WEATHER_COOLDOWN_SECONDS,
} from "../src/item-spec.mjs";
import { itemNames as terrainNames } from "../src/terrain.mjs";
import { settingsDefaults, readSettings } from "../src/settings.mjs";
import { icon } from "../src/art.js";

const expectedWeights = [
  [40, 25, 5, 10, 0, 0, 15, 5, 0, 0, 0],
  [25, 20, 15, 15, 5, 0, 10, 10, 0, 0, 0],
  [15, 10, 15, 20, 15, 5, 5, 10, 5, 0, 0],
  [10, 5, 10, 15, 20, 15, 5, 5, 5, 7, 3],
  [5, 0, 5, 10, 25, 20, 0, 5, 10, 12, 8],
  [5, 0, 0, 5, 25, 25, 0, 5, 10, 15, 10],
];
const context = (overrides = {}) => ({
  rank: 6,
  gapToLeader: 100,
  raceTime: 12,
  leaderRemaining: 120,
  weatherReserved: false,
  rng: () => 0.95,
  ...overrides,
});
const raceWith = (options = {}, notify) =>
  new Race(
    800,
    notify,
    -1.2,
    () => 0,
    0,
    () => 0,
    { rng: createRng(197), ...options },
  );

test("the registry has the exact ordered roster and shared names", () => {
  assert.deepEqual(itemIds, [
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
  ]);
  assert.equal(terrainNames, itemNames);
  assert.deepEqual(Object.values(itemNames), [
    "Reef Wrap",
    "Skid Seed",
    "Echo Drum",
    "Tide Kick",
    "Triple Tide Kick",
    "Ember Sail",
    "Star Kite",
    "Spring Fin",
    "Mist Fold",
    "Rumble Bloom",
    "Tempest Ray",
  ]);
  for (const id of itemIds) {
    assert.ok(itemDescriptions[id]);
    assert.equal(itemCharges[id], id === "triple" ? 3 : 1);
    assert.ok(!icon(id).includes("undefined"), id);
  }
});

test("10,000 evenly spaced rolls reproduce each exact base percentage", () => {
  assert.deepEqual(rankWeights, expectedWeights);
  for (const [index, row] of rankWeights.entries()) {
    assert.equal(
      row.reduce((a, b) => a + b, 0),
      100,
    );
    const counts = Object.fromEntries(itemIds.map((id) => [id, 0]));
    for (let i = 0; i < 10000; i++) counts[prize(index + 1, i / 10000)]++;
    assert.deepEqual(
      itemIds.map((id) => counts[id]),
      row.map((n) => n * 100),
    );
    const last = row.findLastIndex((n) => n > 0);
    assert.equal(prize(index + 1, 1), itemIds[last]);
    let boundary = 0;
    row.forEach((weight, bucket) => {
      if (weight)
        assert.equal(prize(index + 1, boundary / 100), itemIds[bucket]);
      boundary += weight;
    });
  }
});

test("weather gates use inclusive gap/time/finish boundaries and one roll", () => {
  for (const [id, roll, gap] of [
    ["bloom", 0.8, 35],
    ["tempest", 0.95, 70],
  ]) {
    let calls = 0;
    const eligible = context({
      gapToLeader: gap,
      rng: () => {
        calls++;
        return roll;
      },
    });
    assert.equal(awardFor(eligible), id);
    assert.equal(calls, 1);
    for (const override of [
      { gapToLeader: gap - 0.001 },
      { raceTime: 11.999 },
      { leaderRemaining: 119.999 },
      { weatherReserved: true },
    ])
      assert.equal(awardFor({ ...eligible, ...override }), "comet");
    assert.equal(calls, 5);
  }
  assert.equal(
    awardFor(context({ rng: () => 0, weatherReserved: true })),
    "shield",
  );
});

test("useFor normalizes directly assigned triples and spends one charge per cooldown", () => {
  const r = raceWith();
  const p = r.player;
  r.item = "triple";
  assert.deepEqual(r.use(), { used: true, remaining: 2 });
  const serial = p.itemSerial;
  assert.ok(serial > 0);
  assert.equal(p.itemAwardedAt, 0);
  assert.equal(p.nextItemUseAt, 0.3);
  assert.equal(r.boost, 1.5);
  assert.deepEqual(r.useFor(0), { used: false, remaining: 2 });
  r.time = 0.3;
  assert.deepEqual(r.useFor(0), { used: true, remaining: 1 });
  assert.equal(r.boost, 1.5);
  assert.equal(p.itemSerial, serial);
  r.time = 0.6;
  assert.deepEqual(r.useFor(0), { used: true, remaining: 0 });
  assert.equal(r.item, null);
  assert.equal(p.uses, 3);
  assert.deepEqual(r.useFor(0), { used: false, remaining: 0 });
  assert.deepEqual(r.useFor(99), { used: false, remaining: 0 });
  const bot = r.cars[1];
  bot.item = "triple";
  assert.deepEqual(r.useFor(bot.id), { used: true, remaining: 2 });
  assert.equal(r.item, null);
  assert.equal(bot.jet, 1.5);
});

test("each new ID is usable, finish freezes use, and notification payloads stay compatible", () => {
  for (const id of itemIds) {
    const events = [];
    const r = raceWith({}, (type, payload) => events.push({ type, payload }));
    r.item = id;
    assert.equal(r.useFor(0).used, true, id);
    const used = events.find((e) => e.type === "itemUsed");
    assert.equal(used.payload.actorId, 0);
    assert.ok(itemIds.includes(used.payload.itemId));
    assert.equal(used.payload.serial, r.player.itemSerial);
    assert.ok(Array.isArray(used.payload.targetIds));
    assert.ok(Object.hasOwn(used.payload, "endsAt"));
  }
  const events = [];
  const r = raceWith({}, (type) => events.push(type));
  r.notify("lap");
  r.notify("weatherWarn", {
    actorId: 1,
    targetIds: [0],
    itemId: "tempest",
    serial: 9,
    endsAt: 20,
  });
  assert.deepEqual(events, ["lap", "weatherWarn"]);
  let received;
  const other = raceWith({}, (type, payload) => {
    received = { type, payload };
  });
  other.notify("jump");
  assert.deepEqual(received.payload, {
    actorId: null,
    targetIds: [],
    itemId: null,
    serial: null,
    endsAt: null,
  });
  const payload = {
    actorId: 2,
    targetIds: [0, 1],
    itemId: "bloom",
    serial: 4,
    endsAt: 6,
  };
  other.notify("weatherWarn", payload);
  assert.deepEqual(received, { type: "weatherWarn", payload });
  r.item = "triple";
  r.finished = true;
  assert.equal(r.useFor(0).used, false);
  assert.equal(r.item, "triple");
});

test("seeded awards share the weather reservation and expire on simulation time", () => {
  const a = createRng(123),
    b = createRng(123);
  assert.deepEqual(
    Array.from({ length: 30 }, a),
    Array.from({ length: 30 }, b),
  );
  const r = raceWith({ rng: () => 0.99 });
  r.time = 12;
  r.cars.forEach((c, i) => {
    c.d = i * 100;
  });
  assert.equal(r.award(0), "tempest");
  const serial = r.player.itemSerial;
  assert.equal(r.weatherReservation.serial, serial);
  assert.equal(r.award(1), "comet");
  r.pickups = [];
  r.time += WEATHER_HOLD_SECONDS;
  r.step(0, {});
  assert.equal(r.item, "comet");
  assert.equal(r.player.itemSerial, serial);
  assert.equal(r.weatherReservation, null);
  assert.equal(r.weatherCooldownUntil, r.time + WEATHER_COOLDOWN_SECONDS);
});

test("settings default to Easy with rejoin enabled and tolerate denied storage", () => {
  assert.equal(settingsDefaults.controls, "easy");
  assert.equal(settingsDefaults.rejoinAssist, true);
  assert.equal(settingsDefaults.pitCrew, false);
  assert.deepEqual(
    readSettings({
      getItem() {
        throw Error("denied");
      },
    }),
    settingsDefaults,
  );
  assert.equal(
    readSettings({
      getItem: (key) => (key === "tidesRejoinAssist" ? "false" : null),
    }).rejoinAssist,
    false,
  );
  assert.equal(raceWith({ assist: false }).assist, false);
  assert.equal(raceWith().assist, true);
});

test("held weather falls back at use when the leader finishes or the user takes the lead", () => {
  for (const invalidate of [
    (r) => {
      r.cars[5].d = 3 * r.length - 119;
    },
    (r) => {
      r.player.d = 501;
    },
    (r) => {
      r.cars.slice(1).forEach((c) => {
        c.finish = 0;
      });
    },
  ]) {
    const events = [];
    const r = raceWith({ rng: () => 0.99 }, (type, payload) =>
      events.push({ type, payload }),
    );
    r.time = 12;
    r.cars.forEach((c, i) => {
      c.d = i * 100;
    });
    r.award(0);
    invalidate(r);
    assert.equal(r.useFor(0).used, true);
    assert.equal(
      events.findLast((e) => e.type === "itemUsed").payload.itemId,
      "comet",
    );
    assert.equal(r.weatherReservation, null);
  }
});

test("same-tick box contacts reserve one weather item with car ID as the exact tie break", async () => {
  const { collectBoxes } = await import("../src/boxes.mjs");
  const r = raceWith({ rng: () => 0.99 });
  r.time = 20;
  r.cars.forEach((c, i) =>
    Object.assign(c, {
      d: i < 2 ? 40 : 400 + i * 50,
      beforeD: i < 2 ? 37 : 400 + i * 50,
      beforeX: i === 1 ? 4 : 0,
      x: i === 1 ? 4 : 0,
    }),
  );
  r.pickups = [
    { type: "box", d: 40, x: 0 },
    { type: "box", d: 40, x: 4 },
  ];
  r.cars.reverse();
  collectBoxes(r, 0.1);
  assert.equal(r.player.item, "tempest");
  assert.equal(r.cars.find((c) => c.id === 1).item, "comet");
  assert.equal(r.weatherReservation.actorId, 0);
});

test("audio rejects a ninth effect voice and disconnects voices on end, mute and disposal", async () => {
  const { createAudio } = await import("../src/audio.js");
  const nodes = [];
  const node = () => {
    const value = {
      disconnected: false,
      connect(next) {
        return next;
      },
      disconnect() {
        this.disconnected = true;
      },
    };
    nodes.push(value);
    return value;
  };
  const context = {
    currentTime: 0,
    destination: {},
    createOscillator: () =>
      Object.assign(node(), { frequency: {}, start() {}, stop() {} }),
    createGain: () =>
      Object.assign(node(), {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      }),
  };
  const audio = createAudio({ context, maxVoices: 99 });
  for (let i = 0; i < 8; i++) assert.equal(audio.note(440), true);
  assert.equal(audio.note(440), false);
  assert.equal(audio.voiceCount, 8);
  nodes[0].onended();
  assert.ok(nodes[0].disconnected && nodes[1].disconnected);
  assert.equal(audio.note(440), true);
  audio.setMuted(true);
  assert.equal(audio.voiceCount, 0);
  assert.equal(audio.note(440), false);
  assert.ok(nodes.every((n) => n.disconnected));
  audio.setMuted(false);
  assert.equal(audio.note(440), true);
  audio.dispose();
  audio.dispose();
  assert.ok(nodes.every((n) => n.disconnected));
  assert.equal(audio.voiceCount, 0);
  assert.equal(audio.note(440), false);
});

test("passport migrates stars without touching paint and keeps session rewards when writes fail", async () => {
  const { createPassport, passportUnlocks, PASSPORT_KEY } =
    await import("../src/passport.mjs");
  const data = new Map([
    ["tidesStars", "49"],
    ["tidesPaint", "2"],
    [PASSPORT_KEY, "{bad json"],
  ]);
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
  const passport = createPassport(storage);
  passport.recordFinish({
    raceId: "finished",
    course: 3,
    stars: 1,
    finished: true,
  });
  assert.equal(passportUnlocks(passport.read()).wakeTrail, true);
  assert.equal(data.get("tidesPaint"), "2");
  assert.equal(data.get("tidesStars"), "49");
  const reloaded = createPassport(storage);
  assert.equal(
    reloaded.recordFinish({
      raceId: "finished",
      course: 3,
      stars: 1,
      finished: true,
    }).awarded,
    false,
  );
  const copy = reloaded.read();
  copy.stamps.push(2);
  assert.deepEqual(reloaded.read().stamps, [3]);
  const denied = createPassport({
    getItem() {
      throw Error("denied");
    },
    setItem() {
      throw Error("full");
    },
  });
  assert.equal(
    denied.recordFinish({
      raceId: "session",
      course: 1,
      stars: 5,
      finished: true,
    }).record.totalStars,
    5,
  );
  assert.equal(denied.read().totalStars, 5);
});

test("all workstream modules import and their starter APIs execute without a browser", async () => {
  const effects = await import("../src/item-effects.mjs");
  const assist = await import("../src/assist.mjs");
  const { shouldUse } = await import("../src/rivals.mjs");
  const { courseFeatures, featureZones } =
    await import("../src/course-features.mjs");
  const { createRaceEffects } = await import("../src/race-effects.js");
  const { createAudio } = await import("../src/audio.js");
  const { createPassport } = await import("../src/passport.mjs");
  const r = raceWith();
  assert.equal(typeof effects.activateItem, "function");
  effects.updateItemEffects(r, 0);
  assert.equal(assist.updateTailwind(r, r.player, {}, 0), 0);
  assert.equal(assist.updateRejoin(r, r.player, {}, 0), false);
  assert.equal(shouldUse(r, r.cars[1]), false);
  assert.equal(courseFeatures[0].progress, 0.55);
  assert.deepEqual(featureZones(1000, 0), [
    { type: "warp", x: 4, width: 3, span: 30, d: 550, featureId: "whale-wake" },
  ]);
  const visual = createRaceEffects({}, []);
  visual.update(r, 0, { gentleEffects: true });
  visual.dispose();
  visual.dispose();
  const audio = createAudio();
  assert.equal(audio.note(440), false);
  audio.dispose();
  const passport = createPassport(null);
  assert.equal(
    passport.recordFinish({
      raceId: "one",
      course: 0,
      stars: 3,
      finished: false,
    }).awarded,
    false,
  );
  assert.equal(
    passport.recordFinish({
      raceId: "one",
      course: 0,
      stars: 3,
      finished: true,
    }).awarded,
    true,
  );
  assert.equal(
    passport.recordFinish({
      raceId: "one",
      course: 0,
      stars: 3,
      finished: true,
    }).awarded,
    false,
  );
  assert.deepEqual(passport.read().stamps, [0]);
  assert.equal(passport.read().totalStars, 3);
});
