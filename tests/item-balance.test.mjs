import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng, awardFor } from "../src/race.mjs";
import { updateItemEffects } from "../src/item-effects.mjs";
import {
  itemIds,
  rankWeights,
  WEATHER_IDS,
  SEED_MAX_ACTIVE,
} from "../src/item-spec.mjs";

function simulation(seed, notify, difficulty = -1.2) {
  const r = new Race(
    2000,
    notify,
    difficulty,
    () => 0,
    seed % 4,
    () => 0,
    {
      rng: createRng(seed),
      assist: false,
    },
  );
  r.time = 12;
  r.zones = [];
  r.pickups = [];
  r.cars.forEach((c, i) =>
    Object.assign(c, { d: 500 + i * 60, v: 32, nextPad: Infinity }),
  );
  return r;
}

// Selection is pure; these evenly spaced inputs intentionally cover exact intervals.
test("weather gates preserve exact mass in all six 10,000-roll distributions", () => {
  for (let rank = 1; rank <= 6; rank++) {
    for (const eligible of [false, true]) {
      const counts = Object.fromEntries(itemIds.map((id) => [id, 0]));
      for (let i = 0; i < 10000; i++) {
        let calls = 0;
        const id = awardFor({
          rank,
          gapToLeader: 300,
          raceTime: 12,
          leaderRemaining: 120,
          weatherReserved: !eligible,
          rng: () => {
            calls++;
            return i / 10000;
          },
        });
        assert.equal(calls, 1);
        counts[id]++;
      }
      const row = [...rankWeights[rank - 1]];
      if (!eligible) {
        row[5] += row[9] + row[10];
        row[9] = row[10] = 0;
      }
      assert.deepEqual(
        itemIds.map((id) => counts[id]),
        row.map((weight) => weight * 100),
      );
    }
  }
});

test("weather cooldown is global, inclusive at expiry, and never consumes a second reservation", () => {
  const r = simulation(1904);
  assert.equal(r.award(0), "tempest");
  r.use();
  const serial = r.weatherReservation.serial;
  const endsAt = r.weatherReservation.endsAt;
  assert.equal(r.award(1), "comet");
  assert.equal(r.weatherReservation.serial, serial);
  r.time = endsAt;
  updateItemEffects(r, 0);
  const until = r.weatherCooldownUntil;
  r.time = until - 0.001;
  r.rng = createRng(1904);
  assert.equal(r.award(0), "comet");
  r.player.item = null;
  r.time = until;
  r.rng = createRng(1904);
  assert.equal(r.award(0), "tempest");
  assert.ok(r.weatherReservation.serial > serial);
});

test("simultaneous debug assignments obey the same one-weather limit", () => {
  const r = simulation(44);
  r.player.item = "bloom";
  assert.equal(r.use().used, true);
  const serial = r.weatherReservation.serial;
  r.cars[1].item = "tempest";
  assert.equal(r.useFor(1).used, true);
  assert.equal(r.pendingWeather.length, 1);
  assert.equal(r.pendingWeather[0].itemId, "bloom");
  assert.equal(r.weatherReservation.serial, serial);
  assert.equal(r.cars[1].jet, 2.2);
});

test("a delayed strike and its event stream replay identically from a seeded race", () => {
  function replay(seed) {
    const events = [];
    const r = simulation(seed, (type, payload) =>
      events.push({ time: r.time, type, ...payload }),
    );
    for (const c of r.cars) r.award(c.id);
    for (let tick = 0; tick < 12 * 120; tick++) {
      if (tick % 120 === 0) {
        r.use();
        for (const c of r.cars) if (!c.item) r.award(c.id);
      }
      r.step(1 / 120, { gas: true });
    }
    return {
      events,
      cars: r.cars.map(({ id, d, x, v, item, itemCharges, stars, uses }) => ({
        id,
        d,
        x,
        v,
        item,
        itemCharges,
        stars,
        uses,
      })),
      nextRoll: r.rng(),
    };
  }
  assert.deepEqual(replay(1904), replay(1904));
  assert.notDeepEqual(replay(1904), replay(65));
});

test("24 seeded crowded races keep weather, immunity and projectile pools bounded", (t) => {
  let warnings = 0,
    hits = 0,
    blocked = 0,
    peakSeeds = 0;
  for (let seed = 0; seed < 24; seed++) {
    let previousRelease = -Infinity;
    const r = simulation(
      seed + 1888,
      (type, payload) => {
        if (type === "weatherWarn") {
          warnings++;
          assert.ok(r.time >= previousRelease);
          assert.ok(payload.targetIds.every((id) => id !== payload.actorId));
        }
        if (type === "weatherHit") hits += payload.targetIds.length;
        if (type === "weatherBlocked") blocked += payload.targetIds.length;
      },
      [-5.3, -1.2, 2.1, 5.4][seed % 4],
    );
    for (let tick = 0; tick < 30 * 120; tick++) {
      if (tick % 120 === 0) {
        r.use();
        for (const car of r.cars) if (!car.item) r.award(car.id);
      }
      r.step(1 / 120, { gas: true });
      previousRelease = r.weatherCooldownUntil;
      assert.ok(r.pendingWeather.length <= 1);
      assert.ok(
        r.cars.filter((c) => WEATHER_IDS.includes(c.item)).length +
          r.pendingWeather.length <=
          1,
      );
      assert.ok(r.peels.length + r.seedPool.length <= SEED_MAX_ACTIVE);
      peakSeeds = Math.max(peakSeeds, r.peels.length);
      for (const car of r.cars) {
        assert.ok(Number.isFinite(car.d) && Number.isFinite(car.v));
        assert.ok(car.slowRatio >= 0.65 && car.slowRatio <= 1);
        assert.ok(car.itemCharges >= 0 && car.itemCharges <= 3);
        if (car.slowUntil > r.time) assert.ok(car.immune > 0);
      }
    }
  }
  assert.ok(warnings > 0 && hits > 0 && blocked > 0 && peakSeeds > 0);
  t.diagnostic(
    `24 seeds, 30 s each: ${warnings} warnings, ${hits} targets hit, ${blocked} protected targets, peak ${peakSeeds}/12 seeds.`,
  );
});

test("100 seeded Tempest comparisons recover distance without erasing an 80 m lead", (t) => {
  const improvements = [];
  let smallestRemainingLead = Infinity;
  for (let seed = 0; seed < 100; seed++) {
    function run(attack) {
      const r = simulation(seed, undefined, [-5.3, -1.2, 2.1, 5.4][seed % 4]);
      const leader = r.cars[5];
      r.cars = [r.player, leader];
      const initialGap = seed % 2 ? 300 : 80;
      leader.d = r.player.d + initialGap;
      leader.x = 4;
      leader.v = 30 + r.rng() * 5;
      if (attack) {
        r.item = "tempest";
        assert.equal(r.use().used, true);
      }
      for (let tick = 0; tick < 8 * 120; tick++) {
        r.step(1 / 120, { gas: true });
        assert.equal(leader.spin, 0);
        assert.equal(r.player.spin, 0);
      }
      return leader.d - r.player.d;
    }
    const baseline = run(false),
      attacked = run(true);
    const improvement = baseline - attacked;
    assert.ok(improvement > 15 && improvement < 65, `${seed}: ${improvement}`);
    assert.ok(
      attacked > 0,
      `${seed}: leader overtaken without earning the remaining gap`,
    );
    improvements.push(improvement);
    if (seed % 2 === 0)
      smallestRemainingLead = Math.min(smallestRemainingLead, attacked);
  }
  improvements.sort((a, b) => a - b);
  t.diagnostic(
    `100 seeds, 8 s paired straight-road runs: recovered distance p10/median/p90 ${[improvements[9], improvements[49], improvements[89]].map((n) => n.toFixed(1)).join("/")} m; smallest remaining lead from 80 m: ${smallestRemainingLead.toFixed(1)} m.`,
  );
});
