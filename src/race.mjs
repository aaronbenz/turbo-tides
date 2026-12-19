import { collectBoxes } from "./boxes.mjs";
import { drive } from "./drive.mjs";
import { surface, features } from "./terrain.mjs";
import { gap, rail, resolve } from "./contact.mjs";
import { drivers, plan, pace, shouldUse, driftCorner } from "./rivals.mjs";
import { activateItem, updateItemEffects } from "./item-effects.mjs";
import { createAssistState, updateTailwind, updateRejoin } from "./assist.mjs";
import { normalizeSettings } from "./settings.mjs";
import { featuresForCourse, clearRampCorridors } from "./course-features.mjs";
import {
  MAX_SIM_STEP,
  initStunts,
  updateDrift,
  cancelDrift,
  sweepStunts,
} from "./stunts.mjs";
import {
  itemIds,
  itemCharges,
  rankWeights,
  WEATHER_IDS,
  WEATHER_MIN_GAPS,
  WEATHER_START_SECONDS,
  WEATHER_FINISH_MARGIN,
  WEATHER_HOLD_SECONDS,
  WEATHER_COOLDOWN_SECONDS,
  ITEM_USE_COOLDOWN,
  RIVAL_USE_DELAYS,
  RIVAL_ID_DELAY,
  BOOST_SPEED,
  SPEED_TARGET_CAP,
  MAGNET_RADIUS,
  STAR_REWARD_COUNT,
  STAR_REWARD_SECONDS,
  GROUND_CLEARANCE,
  BLOCK_PROTECTION_SECONDS,
  PLAYER_PROTECTION_SECONDS,
  HIT_PROTECTION_SECONDS,
  SPIN_SECONDS,
} from "./item-spec.mjs";
export const colors = drivers.map((d) => d[1]);
// Seeded simulation RNG. Rendering must never consume this stream.
export function createRng(seed = Math.floor(Math.random() * 4294967296)) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export function prize(rank, roll) {
  const row =
    rankWeights[Math.max(0, Math.min(5, Math.trunc(rank) - 1))] ??
    rankWeights[0];
  const value = Math.max(0, Math.min(1 - Number.EPSILON, Number(roll) || 0));
  let cumulative = 0;
  for (let i = 0; i < row.length; i++) {
    cumulative += row[i];
    if (value < cumulative / 100) return itemIds[i];
  }
}
// Pure selection: one sample, no reroll and no reservation mutation.
export function awardFor({
  rank,
  gapToLeader = 0,
  raceTime = 0,
  leaderRemaining = 0,
  weatherReserved = false,
  rng = Math.random,
}) {
  const item = prize(rank, rng());
  if (
    WEATHER_IDS.includes(item) &&
    (weatherReserved ||
      !(raceTime >= WEATHER_START_SECONDS) ||
      !(leaderRemaining >= WEATHER_FINISH_MARGIN) ||
      !(gapToLeader >= WEATHER_MIN_GAPS[item]))
  )
    return "comet";
  return item;
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export class Race {
  constructor(
    length,
    notify = () => {},
    difficulty = -1.2,
    bend = () => 0,
    course = 0,
    tangent = () => 0,
    options = {},
  ) {
    this.length = length;
    this.tangent = tangent;
    this.bend = bend;
    this.course = course;
    this.ramps =
      options.ramps ??
      featuresForCourse(length, course).filter((f) => f.kind === "ramp");
    // A ramp's optional terrain zone is scenery metadata. Swept stunts own its
    // launch, including long zones that still surround the car after landing.
    this.zones = clearRampCorridors(
      features(length, course),
      length,
      course,
    ).filter(
      (zone) =>
        zone.type !== "ramp" &&
        !this.ramps.some((ramp) => ramp.id === zone.featureId),
    );
    this.archCredits = new Int32Array(this.ramps.length).fill(-1);
    this.skill =
      difficulty < -3 ? 0 : difficulty < 1 ? 1 : difficulty < 5 ? 2 : 3;
    this.difficulty = difficulty;
    this.onNotify = notify;
    this.rng = options.rng ?? createRng();
    this.settings = normalizeSettings(options.settings);
    this.assist = options.assist ?? this.settings.rejoinAssist;
    this.itemSequence = 0;
    this.weatherReservation = null;
    this.weatherCooldownUntil = 0;
    this.pendingWeather = [];
    this.cars = colors.map((color, i) => ({
      color,
      d: i * 5,
      x: i ? (i % 2 ? -3 : 3) : 0,
      v: 0,
      spin: 0,
      heading: tangent(0),
      wheel: 0,
      restart: false,
      height: 0,
      lift: 0,
      ghost: 0,
      shrinkUntil: 0,
      slowUntil: 0,
      slowRatio: 1,
      magnet: 0,
      exposure: 0,
      recover: 0,
      turn: 0,
      nextPad: 0,
      id: i,
      name: drivers[i][0],
      mass: drivers[i][2],
      yaw: 0,
      vx: 0,
      hit: 0,
      shield: 0,
      immune: 0,
      jet: 0,
      think: 0,
      lane: 0,
      uses: 0,
      item: null,
      itemCharges: 0,
      itemAwardedAt: 0,
      itemSerial: 0,
      nextItemUseAt: 0,
      normalizedItem: null,
      assistState: createAssistState(),
      useAt: 0,
      row: null,
      charge: 0,
      stars: 0,
      starCredits: new Map(),
      finish: null,
    }));
    this.player = this.cars[0];
    for (const car of this.cars) initStunts(car, this.ramps);
    this.boost = this.time = this.charge = this.stars = this.slide = 0;
    this.peels = [];
    this.seedPool = [];
    this.finished = false;
    this.pickups = [];
    for (let i = 0; i < 8; i++) {
      const d = ((i + 0.34) * length) / 8;
      const lanes = i % 2 === 0 ? [-5.6, -2.8, 0, 2.8, 5.6] : [-4, 0, 4];
      for (const x of lanes)
        this.pickups.push({
          d: i === 0 ? 12 : d,
          x,
          type: "box",
          reach: lanes.length === 5 ? 1.4 : 2,
        });
      for (let j = 0; j < 5; j++)
        this.pickups.push({
          d: d + 18 + j * 4,
          x: Math.sin(i * 2 + j * 0.25) * 4,
          type: "star",
        });
      this.pickups.push({ d: d + 47, x: i % 2 ? -3 : 3, type: "pad" });
    }
  }
  get stars() {
    return this.player.stars;
  }
  set stars(value) {
    this.player.stars = value;
  }
  get item() {
    return this.player.item;
  }
  set item(value) {
    this.player.item = value;
    this.player.normalizedItem = null;
    this.player.itemCharges = 0;
    this.player.nextItemUseAt = 0;
  }
  get order() {
    return [...this.cars].sort(
      (a, b) =>
        (a.finish ?? Infinity) - (b.finish ?? Infinity) ||
        b.d - a.d ||
        a.id - b.id,
    );
  }
  get rank() {
    return this.order.indexOf(this.player) + 1;
  }
  get lap() {
    return Math.min(3, 1 + Math.floor(this.player.d / this.length));
  }
  turbo(seconds) {
    this.boost = Math.max(seconds, this.boost);
    this.notify("boost");
  }
  notify(type, payload = {}) {
    this.onNotify(type, {
      actorId: null,
      targetIds: [],
      itemId: null,
      serial: null,
      endsAt: null,
      ...payload,
    });
  }
  normalizeItem(car) {
    if (!itemIds.includes(car.item)) return false;
    if (car.normalizedItem !== car.item || car.itemCharges <= 0) {
      car.itemCharges = itemCharges[car.item];
      car.itemAwardedAt = this.time;
      car.itemSerial = ++this.itemSequence;
      car.nextItemUseAt = this.time;
      car.normalizedItem = car.item;
    }
    return true;
  }
  award(carId, awardedAt = this.time) {
    const car = this.cars.find((c) => c.id === carId);
    if (!car || car.item || car.finish !== null || this.finished) return null;
    const leader = this.order.find((c) => c.finish === null);
    car.item = awardFor({
      rank: this.order.indexOf(car) + 1,
      gapToLeader: leader ? leader.d - car.d : 0,
      raceTime: awardedAt,
      leaderRemaining: leader ? 3 * this.length - leader.d : 0,
      weatherReserved:
        !!this.weatherReservation || awardedAt < this.weatherCooldownUntil,
      rng: this.rng,
    });
    this.normalizeItem(car);
    car.itemAwardedAt = awardedAt;
    car.nextItemUseAt = awardedAt;
    car.useAt =
      awardedAt + RIVAL_USE_DELAYS[this.skill] + RIVAL_ID_DELAY * car.id;
    if (WEATHER_IDS.includes(car.item))
      this.weatherReservation = {
        actorId: car.id,
        itemId: car.item,
        serial: car.itemSerial,
        endsAt: awardedAt + WEATHER_HOLD_SECONDS,
      };
    this.notify("itemAwarded", {
      actorId: car.id,
      itemId: car.item,
      serial: car.itemSerial,
      endsAt: WEATHER_IDS.includes(car.item)
        ? awardedAt + WEATHER_HOLD_SECONDS
        : null,
    });
    if (!car.id) this.notify("pickup");
    return car.item;
  }
  releaseWeather(serial) {
    if (this.weatherReservation?.serial !== serial) return;
    this.weatherReservation = null;
    this.pendingWeather = this.pendingWeather.filter(
      (w) => w.serial !== serial,
    );
    this.weatherCooldownUntil = this.time + WEATHER_COOLDOWN_SECONDS;
  }
  convertWeather(car) {
    if (!WEATHER_IDS.includes(car.item)) return;
    this.releaseWeather(car.itemSerial);
    car.item = car.normalizedItem = "comet";
    car.itemCharges = itemCharges.comet;
    this.notify("itemAwarded", {
      actorId: car.id,
      itemId: car.item,
      serial: car.itemSerial,
    });
  }
  use() {
    return this.useFor(0);
  }
  useFor(carId) {
    const car = this.cars.find((c) => c.id === carId);
    if (
      !car ||
      this.finished ||
      car.finish !== null ||
      !this.normalizeItem(car)
    )
      return { used: false, remaining: car?.itemCharges ?? 0 };
    if (this.time < car.nextItemUseAt)
      return { used: false, remaining: car.itemCharges };
    if (WEATHER_IDS.includes(car.item)) {
      const leader = this.order.find((c) => c.finish === null);
      if (
        !leader ||
        leader.d <= car.d ||
        3 * this.length - leader.d < WEATHER_FINISH_MARGIN ||
        this.time - car.itemAwardedAt >= WEATHER_HOLD_SECONDS ||
        (this.weatherReservation &&
          this.weatherReservation.serial !== car.itemSerial) ||
        (!this.weatherReservation && this.time < this.weatherCooldownUntil)
      )
        this.convertWeather(car);
      else if (!this.weatherReservation)
        this.weatherReservation = {
          actorId: car.id,
          itemId: car.item,
          serial: car.itemSerial,
          endsAt: car.itemAwardedAt + WEATHER_HOLD_SECONDS,
        };
    }
    const itemId = car.item;
    if (!this.activate(car, itemId))
      return { used: false, remaining: car.itemCharges };
    car.itemCharges--;
    car.nextItemUseAt = this.time + ITEM_USE_COOLDOWN;
    if (!car.itemCharges) car.item = car.normalizedItem = null;
    this.notify("itemUsed", {
      actorId: car.id,
      itemId,
      serial: car.itemSerial,
    });
    return { used: true, remaining: car.itemCharges };
  }
  activate(car, itemId) {
    if (this.finished || car.finish !== null) return false;
    const used = activateItem(this, car, itemId);
    if (used) car.uses++;
    return used;
  }
  trip(c, seconds) {
    if (
      c.parked ||
      c.finish !== null ||
      c.immune ||
      c.height > GROUND_CLEARANCE ||
      c.ghost
    )
      return false;
    if (c.shield) {
      c.shield = 0;
      c.immune = BLOCK_PROTECTION_SECONDS;
      if (!c.id) this.notify("blocked");
      return false;
    }
    if (c === this.player) seconds = Math.min(seconds, SPIN_SECONDS);
    c.spinDuration = seconds;
    c.spin = seconds;
    c.immune = Math.max(
      seconds + HIT_PROTECTION_SECONDS,
      c.id ? 0 : PLAYER_PROTECTION_SECONDS,
    );
    c.v *= c.id ? 0.45 : 0.74;
    if (!c.id) {
      this.boost = 0;
      this.notify("dizzy");
    }
    return true;
  }
  step(dt, k = {}) {
    if (!Number.isFinite(dt) || dt < 0 || this.finished) return;
    // Existing zero-time fixtures resolve pickups and item deadlines. Stunt
    // updates explicitly reject zero time, so they cannot consume a ramp or
    // advance/release a drift while paused.
    const steps = Math.max(1, Math.ceil(dt / MAX_SIM_STEP));
    const step = dt / steps;
    for (let i = 0; i < steps && !this.finished; i++) this.tick(step, k);
  }
  tick(dt, k) {
    if (this.finished) return;
    const previousOrder = this.order;
    const previousRanks = new Map(previousOrder.map((c, i) => [c.id, i]));
    const racing = new Set(
      previousOrder.filter((c) => c.finish === null).map((c) => c.id),
    );
    const p = this.player,
      lap = this.lap,
      steer = k.steer || 0;
    p.parked = !k.gas && !this.boost && p.v === 0 && !p.spin && !p.recover;
    this.time += dt;
    this.boost = Math.max(0, this.boost - dt);
    const drifting = updateDrift(this, p, k, dt);
    this.slide += ((drifting ? steer : 0) - this.slide) * 8 * dt;
    const wasHit = p.hit;
    for (const c of this.cars) {
      for (const field of [
        "spin",
        "shield",
        "immune",
        "hit",
        "jet",
        "wave",
        "recover",
        "magnet",
        "ghost",
      ])
        c[field] = Math.max(0, (c[field] || 0) - dt);
    }
    for (const c of this.cars) {
      c.beforeD = c.d;
      c.beforeX = c.x;
      c.beforeHeight = c.height;
      c.beforeRestart = c.restart;
      c.beforeRecover = c.recover;
      if (c.finish !== null) continue;
      if (c.id) driftCorner(this, c, dt);
      const ground = surface(this, c, dt);
      c.draft = this.cars.some((o) => {
        const d = gap(c, o, this.length);
        return d > 4.4 && d < 19 && Math.abs(o.x - c.x) < 1.8;
      });
      let target = this.boost ? BOOST_SPEED : 35;
      let lateral = steer * (drifting ? 6.8 : 10);
      if (c.id) {
        c.think -= dt;
        if (c.think <= 0) {
          plan(this, c);
          if (shouldUse(this, c)) this.useFor(c.id);
        }
        lateral = clamp((c.lane - c.x) * 3, -8, 8);
        if (c.d >= ((c.nextPad + 0.34) * this.length) / 8 + 47) {
          const lane = c.nextPad++ % 2 ? -3 : 3;
          if (Math.abs(lane - c.x) < 2) c.jet = Math.max(c.jet, 0.58);
        }
        target = c.jet ? BOOST_SPEED : pace(this, c);
      }
      if (c.spin) {
        target = c.id ? 12 : 23;
        lateral = 0;
      } else if (c.draft && (c.id || !k.brake)) target += 1.7;
      let grip = c.hit ? 3 : drifting && !c.id ? 5 : ground.grip;
      if (c.zone === "ice" && !c.ghost && !c.height) {
        grip = 2;
        lateral += Math.sin(c.d * 0.13) * 2;
      }
      if (c.off) {
        target = Math.min(target, ground.loss);
        grip = 4;
      }
      if (!c.id) {
        updateRejoin(this, c, k, dt);
        target = Math.min(
          SPEED_TARGET_CAP,
          target + updateTailwind(this, c, k, dt),
        );
        if (this.time < c.slowUntil) target *= c.slowRatio;
        drive(this, c, k, dt, grip, drifting, target);
        rail(c);
        sweepStunts(this, c, dt, k);
        continue;
      }
      if (c.recover) {
        lateral = -Math.sign(c.x) * 9;
        grip = 12;
      }
      c.vx += (lateral - c.vx) * Math.min(1, dt * grip);
      c.x += c.vx * dt;
      rail(c);
      c.yaw = clamp(
        -c.vx * 0.014 - (c.id ? 0 : this.slide * 0.24),
        -0.36,
        0.36,
      );
      target = Math.min(SPEED_TARGET_CAP, target);
      if (this.time < c.slowUntil) target *= c.slowRatio;
      c.v += (target - c.v) * dt * (c.id ? 2 : 3);
      const line = clamp(1 + this.bend(c.d) * c.x * 0.013, 0.87, 1.13);
      c.d += Math.max(0, c.v) * dt * line;
      sweepStunts(this, c, dt);
    }
    resolve(
      this.cars.filter((c) => c.finish === null),
      this.length,
    );
    if (!wasHit && p.hit) this.notify("bump");
    for (const c of this.cars)
      if (c.d >= 3 * this.length && c.finish === null)
        c.finish = this.time - (c.d - 3 * this.length) / Math.max(c.v, 1);
    if (lap !== this.lap) this.notify("lap");
    updateItemEffects(this, dt);
    collectBoxes(this, dt);
    for (const c of this.cars) {
      if (c.finish !== null) continue;
      for (const o of this.pickups) {
        if (o.type === "box" || (c.id && o.type !== "star")) continue;
        const n = Math.floor(c.d / this.length);
        const credited =
          o.type === "star" ? c.starCredits.get(o)?.has(n) : o.taken === n;
        if (
          credited ||
          Math.abs((c.d % this.length) - o.d) > 1.65 ||
          Math.abs(o.x - c.x) >
            (o.type === "star" && c.magnet ? MAGNET_RADIUS : 2)
        )
          continue;
        if (o.type === "star") {
          if (!c.starCredits.has(o)) c.starCredits.set(o, new Set());
          c.starCredits.get(o).add(n);
          if (!c.id) this.notify("star");
          if (++c.stars % STAR_REWARD_COUNT === 0) {
            if (!c.id) {
              this.boost += STAR_REWARD_SECONDS;
              this.notify("starBoost");
            } else c.jet += STAR_REWARD_SECONDS;
          }
        } else if (!c.recover && !c.spin && !c.restart) this.turbo(0.55);
        // Only the player's credits hide stars in the existing renderer.
        if (!c.id) o.taken = n;
      }
    }
    const order = this.order;
    for (const [rank, car] of order.entries()) {
      if (!racing.has(car.id)) continue;
      const passed = order
        .slice(rank + 1)
        .filter(
          (other) =>
            racing.has(other.id) &&
            previousRanks.get(other.id) < previousRanks.get(car.id),
        );
      if (passed.length)
        this.notify("passed", {
          actorId: car.id,
          targetIds: passed.map((other) => other.id),
        });
    }
    if (p.spin || p.recover || p.restart || k.brake) {
      this.boost = 0;
      cancelDrift(this, p);
    }
    this.charge = p.charge;
    if (p.finish !== null) this.finished = true;
  }
}
