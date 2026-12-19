import { GRAVITY } from "./item-spec.mjs";

export const MAX_SIM_STEP = 1 / 120;
export const DRIFT_TIER_SECONDS = Object.freeze([0.35, 0.85, 1.5]);
export const DRIFT_BOOST_SECONDS = Object.freeze([0, 0.6, 1, 1.6]);
export const AUTO_DRIFT_SECONDS = 0.25;
export const AUTO_DRIFT_MIN_SPEED = 18;
export const AUTO_DRIFT_MIN_BEND = 0.35;
export const DRIFT_HOP_SPEED = 3.6;
export const LANDING_BOOST_SECONDS = 0.65;
const BUMPER = 2.1;
const HALF_WIDTH = 1.42;
const LAUNCH_HEIGHT = 0.02;
const EPSILON = 1e-9;

// Allocate once per car/course. Trick poses and credit storage are reused;
// steady flight and drift updates allocate nothing. Events are transitions only.
export function initStunts(car, ramps) {
  car.trick = null;
  car.airFrom = null;
  car.airDriftDirection = 0;
  car.trickPose = { id: null, startedAt: 0, endsAt: 0 };
  car.rampCredits = new Int32Array(ramps.length).fill(-1);
  car.rampIndex = -1;
  car.landingBoostCancelled = false;
  car.landedThisStep = false;
  car.landingFraction = 0;
  car.longestJumpDistance = car.lastJumpDistance = 0;
  car.driftTier = 0;
  car.drifting = false;
  car.driftMode = 0; // 0 idle, 1 Shift, 2 Easy or rival corner
  car.driftDirection = 0;
  car.driftHold = 0;
  car.driftHop = false;
  car.driftInput = { autoDrift: true, steer: 0 };
}

export function cancelDrift(race, car) {
  car.charge = 0;
  car.driftTier = 0;
  car.drifting = false;
  car.driftMode = 0;
  car.driftHold = 0;
  car.driftDirection = 0;
  if (car === race?.player) race.charge = 0;
}

// Item/ordinary terrain launches deliberately discard any ramp trick. An item
// used in midair cannot reset a ramp's flight and then collect its landing reward.
export function launch(car, power = 12) {
  // A small terrain hop interrupts sparks, but keeps the held Easy corner's
  // trajectory. Otherwise that hop drops the inside-line catch mid-corner.
  car.airDriftDirection =
    power <= 12 && car.driftMode === 2 ? car.driftDirection : 0;
  car.trick = null;
  car.airFrom = null;
  car.rampIndex = -1;
  car.driftHop = false;
  cancelDrift(null, car);
  car.height = LAUNCH_HEIGHT;
  car.lift = power;
  car.spin = 0;
}

const flightSeconds = (height, lift) =>
  (lift + Math.sqrt(lift * lift + 2 * GRAVITY * height)) / GRAVITY;

export function advanceFlight(car, dt) {
  car.landedThisStep = false;
  if (!car.height || !(dt > 0)) return;
  const next = car.height + car.lift * dt - (GRAVITY * dt * dt) / 2;
  if (next > 0) {
    car.height = next;
    car.lift -= GRAVITY * dt;
    return;
  }
  car.landingFraction = Math.min(1, flightSeconds(car.height, car.lift) / dt);
  car.height = car.lift = 0;
  car.airDriftDirection = 0;
  car.landedThisStep = true;
  car.driftHop = false;
}

function releaseDrift(race, car) {
  const tier = car.driftTier;
  const seconds = DRIFT_BOOST_SECONDS[tier];
  cancelDrift(race, car);
  if (seconds) {
    if (car === race.player) race.turbo(seconds);
    else car.jet = Math.max(car.jet, seconds);
  }
  race.notify("driftRelease", { actorId: car.id, tier, seconds });
}

// charge is seconds, capped at 1.5 for existing consumers. The start hop belongs
// to the drift and keeps charging; unrelated airborne motion cannot start one.
export function updateDrift(race, car, input, dt) {
  if (!(dt > 0)) return car.drifting;
  const steer = input.steer || 0;
  const direction = Math.sign(steer);
  const unsafe =
    input.brake ||
    car.spin ||
    car.recover ||
    car.restart ||
    car.squashUntil > race.time ||
    car.finish !== null;
  if (unsafe) {
    cancelDrift(race, car);
    return false;
  }
  const onRoad = !car.off && Math.abs(car.x) <= 7;
  const airborne = car.height > 0 && !car.driftHop;
  if (car.driftMode && (!onRoad || airborne || car.v <= 12)) {
    cancelDrift(race, car);
    return false;
  }
  if (car.driftMode === 2) {
    if (input.drift) car.driftMode = 1;
    else if (
      !input.autoDrift ||
      Math.abs(steer) <= 0.2 ||
      direction !== car.driftDirection
    ) {
      releaseDrift(race, car);
      return false;
    }
  }
  if (car.driftMode === 1 && !input.drift) {
    releaseDrift(race, car);
    return false;
  }
  const eligible =
    (car.driftMode === 1 || steer) &&
    car.v > 12 &&
    (car.driftMode || car.x * steer < 5.94) &&
    onRoad &&
    !airborne;
  let chargeTime = dt;
  if (!car.driftMode) {
    if (!eligible || car.height) {
      car.driftHold = 0;
      return false;
    }
    if (!input.drift) {
      if (
        !input.autoDrift ||
        Math.abs(steer) < 0.95 ||
        car.v <= AUTO_DRIFT_MIN_SPEED ||
        race.bend(car.d + 8) * direction < AUTO_DRIFT_MIN_BEND ||
        race.bend(car.d + 16) * direction < 0.2
      ) {
        car.driftHold = 0;
        return false;
      }
      if (direction !== car.driftDirection) car.driftHold = 0;
      car.driftDirection = direction;
      car.driftHold += dt;
      if (car.driftHold + EPSILON < AUTO_DRIFT_SECONDS) return false;
      chargeTime = Math.max(0, car.driftHold - AUTO_DRIFT_SECONDS);
    }
    car.driftMode = input.drift ? 1 : 2;
    car.driftDirection = direction;
    car.driftHop = true;
    car.height = LAUNCH_HEIGHT;
    car.lift = DRIFT_HOP_SPEED;
  }
  car.drifting = Boolean(eligible);
  if (
    car.drifting &&
    (Math.abs(steer) > 0.2 || race.bend(car.d + 8) * car.driftDirection > 0.18)
  ) {
    car.charge = Math.min(1.5, car.charge + chargeTime);
    while (
      car.driftTier < 3 &&
      car.charge + EPSILON >= DRIFT_TIER_SECONDS[car.driftTier]
    ) {
      car.driftTier++;
      race.notify("driftTier", { actorId: car.id, tier: car.driftTier });
    }
  }
  if (car === race.player) race.charge = car.charge;
  return car.drifting;
}

function landTrick(race, car) {
  const ramp = race.ramps[car.rampIndex];
  const trick = car.trick.id;
  const distance = Math.max(
    0,
    car.beforeD + (car.d - car.beforeD) * car.landingFraction - car.airFrom,
  );
  car.lastJumpDistance = distance;
  car.longestJumpDistance = Math.max(car.longestJumpDistance, distance);
  car.trick = null;
  car.airFrom = null;
  car.rampIndex = -1;
  if (
    !car.landingBoostCancelled &&
    !car.spin &&
    !car.recover &&
    !car.restart &&
    !car.off &&
    !(car.squashUntil > race.time)
  ) {
    const seconds = ramp.landingBoostSeconds ?? LANDING_BOOST_SECONDS;
    if (seconds > 0) {
      if (car === race.player) race.turbo(seconds);
      else car.jet = Math.max(car.jet, seconds);
    }
  }
  race.notify("trickLanded", {
    actorId: car.id,
    featureId: ramp.id,
    trick,
    distance,
  });
}

// Both the front bumper and its lateral position are swept. Credits use the
// takeoff lap (zero-based internally, one-based in events), even across a seam.
// A replayed contact, landing in a long trigger or paused update cannot pay twice.
export function sweepStunts(race, car, dt, input) {
  if (!(dt > 0)) return;
  if (car.trick && (input?.brake || car.spin || car.recover || car.restart))
    car.landingBoostCancelled = true;
  if (car.trick && car.landedThisStep) landTrick(race, car);
  const travel = car.d - car.beforeD;
  if (travel <= 0) return;
  for (let i = 0; i < race.ramps.length; i++) {
    const ramp = race.ramps[i];
    const lap = Math.floor((car.d + BUMPER - ramp.d) / race.length);
    const lip = ramp.d + lap * race.length - BUMPER;
    const fraction = (lip - car.beforeD) / travel;
    if (
      lap >= 0 &&
      lap < 3 &&
      fraction >= 0 &&
      fraction <= 1 &&
      car.rampCredits[i] < lap &&
      !car.beforeHeight &&
      !car.height &&
      !car.landedThisStep &&
      !car.spin &&
      !car.recover &&
      !car.beforeRecover &&
      !car.beforeRestart &&
      !car.restart &&
      !(car.squashUntil > race.time) &&
      car.v >= ramp.minEntrySpeed &&
      Math.abs(car.beforeX + (car.x - car.beforeX) * fraction - ramp.x) <=
        ramp.width / 2 + HALF_WIDTH
    ) {
      launch(car, ramp.launchSpeed);
      if (car === race.player) race.charge = 0;
      car.rampCredits[i] = lap;
      car.rampIndex = i;
      car.airFrom = lip;
      car.landingBoostCancelled = Boolean(input?.brake);
      car.trick = car.trickPose;
      car.trick.id = ramp.trick;
      car.trick.startedAt = race.time - dt * (1 - fraction);
      car.trick.endsAt =
        car.trick.startedAt + flightSeconds(LAUNCH_HEIGHT, ramp.launchSpeed);
      advanceFlight(car, dt * (1 - fraction));
      race.notify("takeoff", {
        actorId: car.id,
        featureId: ramp.id,
        lap: lap + 1,
      });
    }
    if (!Number.isFinite(ramp.archD)) continue;
    const archLap = Math.floor((car.d + BUMPER - ramp.archD) / race.length);
    const arch = ramp.archD + archLap * race.length - BUMPER;
    const archFraction = (arch - car.beforeD) / travel;
    // The foam arch belongs to this ramp's flight corridor. It breaks once per
    // lap for the whole field; the first racer through owns the event. Smashing
    // foam never depends on a trick credit and never grants a style boost.
    if (
      archLap >= 0 &&
      race.archCredits[i] < archLap &&
      archFraction >= 0 &&
      archFraction <= 1 &&
      Math.abs(car.beforeX + (car.x - car.beforeX) * archFraction - ramp.x) <=
        5 + HALF_WIDTH
    ) {
      race.archCredits[i] = archLap;
      race.notify("archBroken", { actorId: car.id, featureId: ramp.id });
    }
  }
}
