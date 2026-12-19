import { gap } from "./contact.mjs";
import {
  RIVAL_USE_DELAYS,
  RIVAL_ID_DELAY,
  RIVAL_MAX_HOLD_SECONDS,
  PULSE_RADIUS,
  SEED_RANGE,
  GROUND_CLEARANCE,
} from "./item-spec.mjs";
import { PACE_ASSIST_RIVAL_GAP } from "./assist.mjs";
import { updateDrift } from "./stunts.mjs";
export const drivers = [
  ["Levi", 0xfc2038, 1, 0],
  ["Finn", 0x6351ff, 1.1, 36.4],
  ["Sunny", 0xffaa00, 1.35, 36],
  ["Mint", 0x08cda0, 0.88, 36.9],
  ["Pop", 0xff4db2, 0.96, 36.5],
  ["Sky", 0x008bff, 1, 37.2],
];

// Pro/Legend commit to sustained bends and earn the same tier rewards as Levi.
// Hysteresis avoids flickering between drift and straight on adjacent samples.
export function driftCorner(race, car, dt) {
  if (race.skill < 2) return;
  const bend = race.bend(car.d + 8);
  const magnitude = Math.abs(bend);
  car.driftInput.steer =
    magnitude >= 0.35
      ? Math.sign(bend)
      : magnitude <= 0.18
        ? 0
        : car.driftDirection * 0.5;
  updateDrift(race, car, car.driftInput, dt);
}
export function plan(r, c) {
  const i = c.id;
  // Finn cuts corners, Sunny holds the middle, Mint hunts boost pads,
  // Pop weaves through traffic and Sky saves a sprint for each finish.
  const t = (c.d % r.length) / r.length;
  const pad = r.pickups.find(
    (o) => o.type === "pad" && o.d >= t * r.length && o.d < t * r.length + 48,
  );
  const wave = Math.sin(c.d * 0.033 + i * 2);
  const preferred = [
    0,
    4 * r.bend(c.d + 12),
    wave * 1.25,
    pad?.x ?? wave * 3,
    4 * Math.sin(c.d * 0.071),
    -3 * wave,
  ][i];
  const zone = r.zones.find(
    (z) => z.d - t * r.length > 0 && z.d - t * r.length < 48,
  );
  let best = -Infinity;
  for (const x of [-4.8, -2.4, 0, 2.4, 4.8]) {
    let score = -Math.abs(x - preferred) - Math.abs(x - c.x) * 0.45;
    if (r.skill >= 2) {
      if (pad && Math.abs(x - pad.x) < 1.8) score += 6;
      if (zone && Math.abs(zone.x - x) < zone.width / 2)
        score += zone.type === "ice" ? -9 : 7;
      if (
        c.d > r.player.d &&
        c.d - r.player.d < 12 &&
        Math.abs(x - r.player.x) < 1.4
      )
        score += r.skill === 3 ? 9 : 4;
    }
    for (const other of r.cars) {
      if (c === other) continue;
      const d = gap(c, other, r.length);
      if (d < -4 || d > 23) continue;
      if (Math.abs(other.x - x) < 2.9) {
        if (d < 11 || c.v > other.v + 1) score -= i === 2 ? 6 : 12;
        else score += 3;
      }
    }
    for (const peel of r.peels)
      if (
        (peel.landingD ?? peel.d) > c.d &&
        (peel.landingD ?? peel.d) - c.d < 22 &&
        Math.abs((peel.landingX ?? peel.x) - x) < 2
      )
        score -= 15;
    if (score > best) {
      best = score;
      c.lane = x;
    }
  }
  c.think = [0.58, 0.19, 0.11, 0.065][r.skill] + i * 0.009;
}
export function pace(r, c) {
  const lead = r.player.d - c.d;
  const behind = Math.max(0, ...r.cars.map((o) => o.d - c.d));
  const sprint = c.id === 5 && c.d % r.length > r.length * 0.8 ? 2.8 : 0;
  const recovery =
    Math.max(-2, Math.min([1, 3, 4, 5][r.skill], lead * 0.055)) +
    Math.min([0.6, 1, 1.5, 2][r.skill], behind * 0.035);
  return (
    drivers[c.id][3] +
    [0, -3.1, -1.45, 0.1, -2, 0.7][c.id] +
    r.difficulty -
    1.2 +
    recovery +
    sprint +
    Math.sin(c.d * 0.05 + c.id) * 1.3 -
    (r.skill <= 1 &&
    r.player.assistState?.paceActive &&
    c.d - r.player.d > PACE_ASSIST_RIVAL_GAP &&
    c.finish === null
      ? r.player.assistState.paceReduction
      : 0)
  );
}

// A predicate only: inventory, targeting and weather conversion belong to Race.
export function shouldUse(race, car) {
  const held = race.time - car.itemAwardedAt;
  const readyAt = Math.max(
    car.useAt || 0,
    car.itemAwardedAt + RIVAL_USE_DELAYS[race.skill] + RIVAL_ID_DELAY * car.id,
    car.nextItemUseAt || 0,
  );
  if (
    race.finished ||
    !car.id ||
    !car.item ||
    car.finish !== null ||
    race.time < readyAt ||
    car.spin ||
    car.recover ||
    car.restart ||
    car.parked
  )
    return false;
  const timeout = held >= RIVAL_MAX_HOLD_SECONDS;
  const traffic = race.cars.filter(
    (other) => other !== car && other.finish === null,
  );
  const vulnerable = (other) =>
    !other.parked &&
    !other.immune &&
    !other.shield &&
    !other.ghost &&
    other.height <= GROUND_CLEARANCE;
  const nearby = (other, range) =>
    Math.abs(gap(car, other, race.length)) <= range;
  const grounded = !car.height;
  const boostSafe = () => {
    if (!grounded || car.off) return false;
    if (timeout) return true;
    // bend() resolves metre-sized samples, so inspect each one up to the horizon.
    for (let ahead = 0; ahead <= 30; ahead++)
      if (Math.abs(race.bend(car.d + ahead)) >= 0.35) return false;
    return true;
  };
  switch (car.item) {
    case "shield":
      return (
        timeout ||
        traffic.some((other) => nearby(other, PULSE_RADIUS)) ||
        race.pendingWeather.some(
          (warning) =>
            warning.endsAt > race.time && warning.targetIds.includes(car.id),
        )
      );
    case "banana":
      return (
        timeout ||
        traffic.some((other) => {
          const d = gap(car, other, race.length);
          return (
            vulnerable(other) &&
            ((d > 0 && d <= SEED_RANGE) || (d < 0 && d >= -18))
          );
        })
      );
    case "pulse":
      return (
        timeout ||
        traffic.some(
          (other) => vulnerable(other) && nearby(other, PULSE_RADIUS),
        )
      );
    case "triple":
      return car.jet < 0.2 && boostSafe();
    case "turbo":
    case "comet":
      return boostSafe();
    case "magnet":
      return (
        timeout ||
        race.pickups.some(
          (pickup) =>
            pickup.type === "star" &&
            (pickup.d - (car.d % race.length) + race.length) % race.length <=
              50,
        )
      );
    case "vault":
      return (
        grounded &&
        (timeout ||
          traffic.some((other) => {
            const d = gap(car, other, race.length);
            return !other.parked && d >= 4 && d <= 18;
          }))
      );
    case "ghost": {
      const close = traffic.filter((other) => nearby(other, 8));
      const boxed =
        (close.some((other) => gap(car, other, race.length) > 0) &&
          close.some((other) => gap(car, other, race.length) < 0)) ||
        (close.some((other) => other.x < car.x - 1) &&
          close.some((other) => other.x > car.x + 1));
      return timeout || car.off || boxed;
    }
    case "bloom":
    case "tempest":
      // useFor converts invalid weather immediately, retaining serial and award time.
      return true;
    default:
      return false;
  }
}
