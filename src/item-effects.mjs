import { gap } from "./contact.mjs";
import { launch } from "./terrain.mjs";
import {
  itemIds,
  WEATHER_IDS,
  WEATHER_HOLD_SECONDS,
  WEATHER_FINISH_MARGIN,
  SHIELD_SECONDS,
  MAGNET_SECONDS,
  GHOST_SECONDS,
  VAULT_VELOCITY,
  PULSE_SECONDS,
  PULSE_RADIUS,
  SPIN_SECONDS,
  SEED_RANGE,
  SEED_REAR_DISTANCE,
  SEED_FLIGHT_SECONDS,
  SEED_LOCK_SECONDS,
  SEED_LIFETIME_SECONDS,
  SEED_MAX_ACTIVE,
  SEED_LATERAL_RADIUS,
  SEED_LONGITUDINAL_RADIUS,
  GROUND_CLEARANCE,
  COMET_SECONDS,
  TURBO_SECONDS,
  BLOOM_WARNING_SECONDS,
  BLOOM_SECONDS,
  BLOOM_SPEED_RATIO,
  TEMPEST_WARNING_SECONDS,
  TEMPEST_SECONDS,
  TEMPEST_SPEED_RATIO,
  HIT_PROTECTION_SECONDS,
  PLAYER_PROTECTION_SECONDS,
  BLOCK_PROTECTION_SECONDS,
  SQUASH_SECONDS,
  SQUASH_SPEED_CAP,
  SQUASH_LATERAL_RADIUS,
  SQUASH_LONGITUDINAL_RADIUS,
  SQUASH_MIN_SPEED,
  SQUASH_BOOST_SECONDS,
  SQUASH_POP_IMMUNITY,
  SQUASH_PLAYER_INTERVAL,
} from "./item-spec.mjs";

const ahead = (race, car) =>
  race.order.filter((other) => other.finish === null && other.d > car.d);

function boost(race, car, seconds, sail = false) {
  if (sail) {
    car.shield = COMET_SECONDS;
    car.spin = 0;
  }
  if (car === race.player) race.turbo(seconds);
  else car.jet = Math.max(car.jet, seconds);
}

function warn(race, car, itemId) {
  const targets = ahead(race, car);
  const reserved = race.weatherReservation;
  if (
    race.pendingWeather.length ||
    (reserved && reserved.serial !== car.itemSerial) ||
    (!reserved && race.time < race.weatherCooldownUntil)
  )
    return false;
  if (!targets.length || 3 * race.length - targets[0].d < WEATHER_FINISH_MARGIN)
    return false;
  const serial = reserved?.serial ?? ++race.itemSequence;
  const warning = {
    actorId: car.id,
    targetIds: (itemId === "tempest" ? targets.slice(0, 1) : targets).map(
      (target) => target.id,
    ),
    itemId,
    serial,
    endsAt:
      race.time +
      (itemId === "bloom" ? BLOOM_WARNING_SECONDS : TEMPEST_WARNING_SECONDS),
  };
  race.weatherReservation = {
    actorId: car.id,
    itemId,
    serial,
    endsAt: warning.endsAt,
  };
  race.pendingWeather.push(warning);
  race.notify("weatherWarn", { ...warning, targetIds: [...warning.targetIds] });
  if (itemId === "tempest") boost(race, car, COMET_SECONDS, true);
  return true;
}

function throwSeed(race, car) {
  const target = race.cars
    .filter((other) => {
      const distance = gap(car, other, race.length);
      return other.finish === null && distance > 0 && distance <= SEED_RANGE;
    })
    .sort(
      (a, b) =>
        gap(car, a, race.length) - gap(car, b, race.length) || a.id - b.id,
    )[0];
  // Recycle the oldest live seed at capacity, then reuse retired seeds.
  const seed =
    race.peels.length >= SEED_MAX_ACTIVE
      ? race.peels.shift()
      : (race.seedPool.pop() ?? {});
  const d = target ? car.d : car.d - SEED_REAR_DISTANCE;
  Object.assign(seed, {
    d,
    x: car.x,
    owner: car,
    target: target ?? null,
    launchD: d,
    launchX: car.x,
    landingD: target
      ? car.d + gap(car, target, race.length) + target.v * SEED_FLIGHT_SECONDS
      : d,
    landingX: target?.x ?? car.x,
    locked: !target,
    spawnedAt: race.time,
    locksAt: race.time + SEED_LOCK_SECONDS,
    landsAt: race.time + (target ? SEED_FLIGHT_SECONDS : 0),
    expiresAt: race.time + SEED_LIFETIME_SECONDS,
    air: target ? SEED_FLIGHT_SECONDS : 0,
  });
  race.peels.push(seed);
  if (car === race.player) race.notify(target ? "throw" : "banana");
}

// Effects never spend inventory. Race.useFor owns charges and the use cooldown.
export function activateItem(race, car, itemId) {
  if (race.finished || car.finish !== null || !itemIds.includes(itemId))
    return false;
  if (WEATHER_IDS.includes(itemId)) return warn(race, car, itemId);
  if (itemId === "vault") launch(car, VAULT_VELOCITY);
  else if (itemId === "magnet") car.magnet = MAGNET_SECONDS;
  else if (itemId === "ghost") {
    car.ghost = GHOST_SECONDS;
    car.spin = 0;
  } else if (itemId === "shield") car.shield = SHIELD_SECONDS;
  else if (itemId === "pulse") {
    car.wave = PULSE_SECONDS;
    for (const other of race.cars)
      if (
        other !== car &&
        Math.abs(gap(car, other, race.length)) <= PULSE_RADIUS
      )
        race.trip(other, SPIN_SECONDS);
  } else if (itemId === "banana") {
    throwSeed(race, car);
    return true;
  } else {
    const sail = itemId === "comet";
    boost(race, car, sail ? COMET_SECONDS : TURBO_SECONDS, sail);
    return true;
  }
  if (car === race.player) race.notify(itemId);
  return true;
}

function impact(race, warning, actor) {
  const bloom = warning.itemId === "bloom";
  const candidates = ahead(race, actor);
  const targets = bloom
    ? candidates
    : candidates.filter((car) => warning.targetIds.includes(car.id));
  const hit = [],
    blocked = [];
  const seconds = bloom ? BLOOM_SECONDS : TEMPEST_SECONDS;
  const endsAt = race.time + seconds;
  let protectionEndsAt = race.time;
  for (const car of targets) {
    if (car.parked) continue;
    // Phase and existing immunity take precedence: never waste a held shield.
    if (car.immune || car.ghost || car.shield) {
      if (!car.immune && !car.ghost) {
        car.shield = 0;
        car.immune = BLOCK_PROTECTION_SECONDS;
        if (car === race.player) race.notify("blocked");
      }
      blocked.push(car.id);
      protectionEndsAt = Math.max(
        protectionEndsAt,
        race.time + Math.max(car.immune, car.ghost),
      );
      continue;
    }
    car.slowUntil = endsAt;
    car.slowRatio = bloom ? BLOOM_SPEED_RATIO : TEMPEST_SPEED_RATIO;
    if (bloom) car.shrinkUntil = endsAt;
    car.immune = Math.max(
      seconds + HIT_PROTECTION_SECONDS,
      car === race.player ? PLAYER_PROTECTION_SECONDS : 0,
    );
    hit.push(car.id);
  }
  if (hit.length)
    race.notify("weatherHit", { ...warning, targetIds: hit, endsAt });
  if (blocked.length)
    race.notify("weatherBlocked", {
      ...warning,
      targetIds: blocked,
      endsAt: protectionEndsAt,
    });
}

function updateWeather(race) {
  for (const car of race.cars) {
    if (race.time >= car.slowUntil) {
      car.slowUntil = 0;
      car.slowRatio = 1;
    }
    if (race.time >= car.shrinkUntil) car.shrinkUntil = 0;
    if (
      WEATHER_IDS.includes(car.item) &&
      car.normalizedItem === car.item &&
      car.itemSerial > 0 &&
      (car.finish !== null ||
        race.time - car.itemAwardedAt >= WEATHER_HOLD_SECONDS)
    )
      race.convertWeather(car);
  }
  // A finish is recorded before this update, including a finish on this tick.
  for (const warning of [...race.pendingWeather]) {
    const actor = race.cars.find((car) => car.id === warning.actorId);
    if (!actor || actor.finish !== null || race.player.finish !== null) {
      race.releaseWeather(warning.serial);
      continue;
    }
    if (race.time < warning.endsAt) continue;
    impact(race, warning, actor);
    race.releaseWeather(warning.serial);
  }
  const held = race.weatherReservation;
  if (held && !race.pendingWeather.some((w) => w.serial === held.serial)) {
    const car = race.cars.find((c) => c.id === held.actorId);
    if (
      !car ||
      car.itemSerial !== held.serial ||
      car.item !== held.itemId ||
      race.time >= held.endsAt ||
      race.player.finish !== null
    )
      race.releaseWeather(held.serial);
  }
}

function updateSeeds(race, dt) {
  for (let i = race.peels.length - 1; i >= 0; i--) {
    const seed = race.peels[i];
    // Keep simulation fixtures that directly place a ground hazard compatible.
    seed.expiresAt ??= race.time + SEED_LIFETIME_SECONDS;
    let retire = race.time >= seed.expiresAt;
    if (!retire && seed.air > 0) {
      const target = seed.target;
      const remaining = Math.max(0, seed.landsAt - race.time);
      if (target?.finish === null) {
        seed.landingD =
          seed.d + gap(seed, target, race.length) + target.v * remaining;
        if (!seed.locked) {
          const fraction =
            dt > 0
              ? Math.max(0, Math.min(1, (seed.locksAt - (race.time - dt)) / dt))
              : 1;
          seed.landingX =
            (target.beforeX ?? target.x) +
            (target.x - (target.beforeX ?? target.x)) * fraction;
        }
      }
      seed.locked ||= race.time >= seed.locksAt;
      const flight = Math.min(
        1,
        (race.time - seed.spawnedAt) / SEED_FLIGHT_SECONDS,
      );
      seed.d = seed.launchD + (seed.landingD - seed.launchD) * flight;
      seed.x = seed.launchX + (seed.landingX - seed.launchX) * flight;
      seed.air = remaining;
    }
    if (!retire && !seed.air) {
      const victim = race.cars
        .filter(
          (car) =>
            car !== seed.owner &&
            car.finish === null &&
            !car.parked &&
            !car.immune &&
            !car.ghost &&
            car.height <= GROUND_CLEARANCE &&
            Math.abs(gap(seed, car, race.length)) <= SEED_LONGITUDINAL_RADIUS &&
            Math.abs(car.x - seed.x) <= SEED_LATERAL_RADIUS,
        )
        .sort((a, b) => a.id - b.id)[0];
      if (victim) {
        const hit = race.trip(victim, SPIN_SECONDS);
        if (hit && seed.owner === race.player) race.notify("slip");
        retire = true;
      }
    }
    if (retire) {
      race.peels.splice(i, 1);
      if (race.seedPool.length < SEED_MAX_ACTIVE) race.seedPool.push(seed);
    }
  }
}

function updateSquash(race) {
  const time = race.time;
  for (const car of race.cars) {
    // Lazy defaults keep old Race constructors and direct simulation fixtures
    // compatible. No rendering or event handler owns these timers.
    car.squashUntil ??= 0;
    car.squashedBy ??= null;
    car.squashImmuneUntil ??= 0;
    car.lastSquashAt ??= -Infinity;
    if (car.squashUntil && time >= car.squashUntil) {
      const poppedAt = car.squashUntil;
      car.squashUntil = 0;
      car.squashedBy = null;
      car.squashImmuneUntil = Math.max(
        car.squashImmuneUntil,
        poppedAt + SQUASH_POP_IMMUNITY,
      );
      car.immune = Math.max(car.immune, SQUASH_POP_IMMUNITY);
      race.notify("popUp", { actorId: car.id });
    }
    if (car.squashUntil > time) car.v = Math.min(car.v, SQUASH_SPEED_CAP);
  }
  for (const victim of race.cars) {
    if (
      victim.finish !== null ||
      victim.parked ||
      victim.ghost ||
      victim.height > GROUND_CLEARANCE ||
      victim.shrinkUntil <= time ||
      victim.squashUntil > time ||
      victim.squashImmuneUntil > time ||
      (victim === race.player &&
        time - victim.lastSquashAt < SQUASH_PLAYER_INTERVAL)
    )
      continue;
    let actor = null;
    for (const other of race.cars) {
      if (
        other === victim ||
        other.finish !== null ||
        other.parked ||
        other.ghost ||
        other.spin ||
        other.recover ||
        other.shrinkUntil > time ||
        other.squashUntil > time ||
        other.height > GROUND_CLEARANCE ||
        other.v < SQUASH_MIN_SPEED ||
        Math.abs(gap(other, victim, race.length)) >
          SQUASH_LONGITUDINAL_RADIUS ||
        Math.abs(other.x - victim.x) > SQUASH_LATERAL_RADIUS
      )
        continue;
      if (!actor || other.id < actor.id) actor = other;
    }
    if (!actor) continue;
    if (victim.shield > 0) {
      victim.shield = 0;
      victim.immune = Math.max(victim.immune, BLOCK_PROTECTION_SECONDS);
      victim.squashImmuneUntil = time + BLOCK_PROTECTION_SECONDS;
      race.notify("blocked", { actorId: victim.id, targetIds: [victim.id] });
      continue;
    }
    // Bloom's ordinary attack immunity intentionally permits this follow-up.
    // Separate squash immunity prevents repeated flattening after a pop/block.
    victim.squashUntil = time + SQUASH_SECONDS;
    victim.squashedBy = actor.id;
    victim.lastSquashAt = time;
    victim.v = Math.min(victim.v, SQUASH_SPEED_CAP);
    victim.spin = 0;
    boost(race, actor, SQUASH_BOOST_SECONDS);
    race.notify("squash", {
      actorId: actor.id,
      targetIds: [victim.id],
      endsAt: victim.squashUntil,
    });
  }
}

export function updateItemEffects(race, dt) {
  if (race.finished) return;
  updateWeather(race);
  updateSquash(race);
  updateSeeds(race, dt);
}
