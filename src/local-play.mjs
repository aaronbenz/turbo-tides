// Solo and Pit Crew operate the same slot. Simulation owns charges and cooldowns.
export function createLocalPlay({ useItem = () => {}, horn = () => {} } = {}) {
  const keys = new Set();
  return {
    keys,
    keydown(code, { controls = "easy", pitCrew = false, repeat = false } = {}) {
      if (repeat || keys.has(code)) return false;
      keys.add(code);
      if (
        code === (controls === "classic" ? "Space" : "ArrowUp") ||
        (pitCrew && code === "KeyJ")
      ) {
        useItem();
        return true;
      }
      if (pitCrew && code === "KeyK") {
        horn();
        return true;
      }
      return false;
    },
    keyup(code) {
      return keys.delete(code);
    },
    clear() {
      keys.clear();
    },
  };
}

export function calloutPriority(type) {
  if (["weatherWarn", "weatherHit", "weatherBlocked", "squash"].includes(type))
    return 3;
  if (["lap", "finish", "popUp", "regrow"].includes(type)) return 2;
  if (
    [
      "passed",
      "pickup",
      "itemAwarded",
      "star",
      "starBoost",
      "tailwind",
      "slip",
    ].includes(type)
  )
    return 1;
  return 0;
}

// Times come from the race, so pause never expires a warning or praise cooldown.
export function createCallouts() {
  let current = null,
    praiseAt = -Infinity;
  return {
    show(type, text, time, duration = 0.95) {
      const priority = calloutPriority(type);
      if (current && time < current.until && priority < current.priority)
        return false;
      if (priority === 1 && time - praiseAt < 3) return false;
      if (priority === 1) praiseAt = time;
      current = { text, priority, until: time + duration };
      return true;
    },
    text(time) {
      return current && time < current.until ? current.text : "";
    },
    clear() {
      current = null;
      praiseAt = -Infinity;
    },
  };
}

// Body-only animation hooks. Never scale the shadow, heading or camera anchor.
export function flightPose({
  takeoffAge = Infinity,
  landingAge = Infinity,
  reducedMotion = false,
} = {}) {
  let y = 1;
  if (!reducedMotion) {
    if (landingAge >= 0 && landingAge < 0.1)
      y = 1 - 0.12 * (1 - landingAge / 0.1);
    else if (takeoffAge >= 0 && takeoffAge < 0.12) {
      const t = takeoffAge / 0.12;
      y = t < 0.5 ? 0.88 + t * 0.48 : 1.24 - t * 0.24;
    }
  }
  return { x: 1 + (1 - y) * 0.5, y, z: 1 + (1 - y) * 0.5 };
}

export function boostFov(current, wide, boosted, dt, reducedMotion = false) {
  const base = wide ? 61 : 73;
  if (reducedMotion) return base;
  const target = Math.min(wide ? 90 : 79, base + (boosted ? 6 : 0));
  const duration = boosted ? 0.18 : 0.35;
  const step = (6 * Math.max(0, dt)) / duration;
  return (
    current +
    Math.sign(target - current) * Math.min(Math.abs(target - current), step)
  );
}

// A presentation clock only. Never advances a Race or changes its step size.
// The returned state is reused so game.js can read it without frame allocations.
export function createCameraDirector() {
  const state = {
    phase: "chase",
    age: 0,
    time: 0,
    dt: 0,
    winnerId: 0,
    punch: 0,
    zoom: 0,
    bounce: 0,
    shake: 0,
    flash: 0,
    pullback: 0,
  };
  let bloomAge = Infinity,
    squashAge = Infinity,
    landingAge = Infinity,
    releaseAge = Infinity,
    releaseStrength = 0,
    landingStrength = 0.16;
  const clearImpacts = () => {
    bloomAge = squashAge = landingAge = releaseAge = Infinity;
    state.punch = state.zoom = state.bounce = state.shake = state.flash = 0;
  };
  return {
    state,
    reset(gentle = false) {
      state.phase = gentle ? "chase" : "flyover";
      state.age = state.time = state.dt = state.winnerId = 0;
      clearImpacts();
      state.pullback = 0;
      return state;
    },
    skip() {
      if (state.phase === "finish") state.age = 3.2;
      else state.phase = "chase";
    },
    go() {
      if (state.phase === "flyover") {
        state.phase = "dive";
        state.age = 0;
      }
    },
    hit(type, payload = {}) {
      if (type === "bloom") bloomAge = 0;
      if (type === "squash") squashAge = 0;
      if (type === "landed" || type === "trickLanded") {
        const strength = type === "trickLanded" ? 0.3 : 0.16;
        // Terrain may emit both events in either order during one physics step.
        landingStrength =
          landingAge === 0 ? Math.max(landingStrength, strength) : strength;
        landingAge = 0;
      }
      if (type === "driftRelease") {
        releaseAge = 0;
        releaseStrength =
          0.6 + Math.max(1, Math.min(3, payload.tier || 1)) * 0.2;
      }
    },
    finish(winnerId) {
      state.phase = "finish";
      state.winnerId = winnerId;
      state.age = state.time = 0;
      clearImpacts();
      state.pullback = 0;
    },
    advance(
      dt,
      {
        paused = false,
        reducedMotion = false,
        airborne = false,
        height = 0,
      } = {},
    ) {
      dt = paused ? 0 : Math.max(0, Number(dt) || 0);
      state.age += dt;
      if (reducedMotion) {
        clearImpacts();
        state.pullback = 0;
        if (state.phase === "finish") state.age = 3.2;
        else state.phase = "chase";
      }
      const slow =
        state.phase === "finish" && !reducedMotion
          ? 0.18 + 0.82 * Math.min(1, Math.max(0, (state.age - 1.2) / 2))
          : 1;
      state.dt = dt * slow;
      state.time += state.dt;
      bloomAge += dt;
      squashAge += dt;
      landingAge += dt;
      releaseAge += dt;
      const release = Math.max(0, 1 - releaseAge / 0.32) ** 2 * releaseStrength;
      state.punch = Math.max(Math.max(0, 1 - bloomAge / 0.48) ** 2, release);
      state.zoom =
        -7 * Math.sin(Math.min(1, bloomAge / 0.48) * Math.PI) + release * 2.5;
      const bounce = Math.min(1, squashAge / 0.58);
      state.bounce =
        Math.sin(bounce * Math.PI) * (1 - bounce) * 1.55 +
        (landingAge < 0.24
          ? Math.sin((landingAge / 0.24) * Math.PI) * landingStrength
          : 0);
      state.shake =
        Math.sin(squashAge < 0.58 ? squashAge * 84 : 0) *
        Math.max(0, 1 - bounce) *
        0.18;
      state.flash = Math.max(0, 1 - bloomAge / 0.36) * 0.22;
      const target =
        airborne && !reducedMotion
          ? 2 + Math.min(1, Math.max(0, height) / 12.6) * 6
          : 0;
      state.pullback +=
        (target - state.pullback) *
        (1 - Math.exp(-dt / (airborne ? 0.22 : 0.55)));
      if (reducedMotion) clearImpacts();
      if (state.phase === "dive" && state.age >= 0.65) state.phase = "chase";
      return state;
    },
  };
}

// Slow frames first lose the composite/glow and half the decoration. Only a
// second sustained slowdown drops resolution. Long tab suspensions do not count.
export function createRenderQuality() {
  let tier = 2,
    slow = 0,
    fast = 0;
  return {
    get tier() {
      return tier;
    },
    get post() {
      return tier === 2;
    },
    get pixelRatio() {
      return tier === 0 ? 1 : 1.6;
    },
    get particleScale() {
      return tier === 2 ? 1 : tier === 1 ? 0.5 : 0.25;
    },
    sample(ms) {
      if (!Number.isFinite(ms) || ms <= 0 || ms > 100) return false;
      slow = ms > 22 ? slow + 1 : Math.max(0, slow - 2);
      fast = ms < 18 ? fast + 1 : 0;
      const before = tier;
      if (slow >= 75 && tier > 0) {
        tier--;
        slow = fast = 0;
      } else if (fast >= 360 && tier < 2) {
        tier++;
        slow = fast = 0;
      }
      return before !== tier;
    },
  };
}
