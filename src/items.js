import { icon } from "./art.js";
import {
  itemIds,
  itemNames,
  itemCharges,
  rankWeights,
  REVEAL_SECONDS,
  REVEAL_STEPS,
  REVEAL_SETTLE_SECONDS,
  TOKEN_FLIGHT_SECONDS,
  BLOOM_WARNING_SECONDS,
  TEMPEST_WARNING_SECONDS,
} from "./item-spec.mjs";

export const itemKey = () =>
  globalThis.document?.documentElement.dataset.controls === "classic"
    ? "Space"
    : "↑";
const reduced = () =>
  globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const pips = (n) =>
  '<span class="itemPips" aria-hidden="true">' +
  Array.from(
    { length: 3 },
    (_, i) => `<i class="${i < n ? "full" : "spent"}"></i>`,
  ).join("") +
  "</span>";
function clearFlight(button) {
  button.parentElement?.querySelector(".token")?.remove();
  for (const a of button.getAnimations?.() ?? []) a.cancel();
}
// Compatibility adapter. A changed charge count repaints without replaying pickup.
export function showSlot(button, item, charges = itemCharges[item] ?? 0) {
  item = itemIds.includes(item) ? item : null;
  charges = Math.max(
    0,
    Math.min(itemCharges[item] ?? 0, Math.floor(charges) || 0),
  );
  const key = `${item || "empty"}:${charges}:${itemKey()}`;
  if (button.dataset.slotKey === key) return;
  const pickup = !!item && button.dataset.slot !== item;
  clearFlight(button);
  button.dataset.slotKey = key;
  button.dataset.slot = item || "empty";
  button.dataset.phase = "ready";
  button.classList.toggle("ready", !!item);
  button.disabled = !item;
  button.setAttribute(
    "aria-label",
    item
      ? `Use ${itemNames[item]}${item === "triple" ? `, ${charges} charges` : ""} with ${itemKey()} or tap`
      : "Empty item slot. Collect a box.",
  );
  button.innerHTML = item
    ? icon(item) +
      `<span>${itemNames[item]}</span>` +
      (item === "triple" ? pips(charges) : "") +
      `<small>${itemKey().toUpperCase()}</small>`
    : '<span class="vacant"></span><span>Empty</span><small>Get a box</small>';
  if (!pickup || reduced() || button.dataset.reducedMotion === "true") return;
  const token = button.ownerDocument.createElement("div");
  token.className = "token";
  token.setAttribute("aria-hidden", "true");
  token.innerHTML = icon(item);
  button.parentElement?.append(token);
  const rect = button.getBoundingClientRect();
  const x = rect.left + rect.width * 0.5 - innerWidth * 0.5;
  const y = rect.top + rect.height * 0.38 - innerHeight * 0.57;
  const flight = token.animate(
    [
      { transform: "translate(0,0) scale(.6)", opacity: 0 },
      {
        transform: "translate(6vw,-10vh) scale(1.15)",
        opacity: 1,
        offset: 0.32,
      },
      { transform: `translate(${x}px,${y}px) scale(.52)`, opacity: 1 },
    ],
    { duration: TOKEN_FLIGHT_SECONDS * 1000, easing: "ease-in-out" },
  );
  flight.onfinish = () => token.remove();
}

export function rankBadge(rank, weatherEligible = false) {
  const name = rank === 1 ? "shield" : rank <= 3 ? "arrows" : "wind";
  return `<span class="rankBadge ${rank >= 4 && !weatherEligible ? "quiet" : ""}" aria-label="${rank === 1 ? "Protection" : rank <= 3 ? "Chase" : weatherEligible ? "Storm available" : "Catch up"}">${icon(name)}</span>`;
}

// No wall-clock timers and no prize selection. E advances this with race.time.
// eligibleIds must be the pickup-time pool after weather gates, never the raw roster.
export function createItemReveal(button, { cue = () => {} } = {}) {
  let state = null;
  let prefs = {};
  let lastSerial = null;
  let emptyKey = null;
  function empty() {
    const key = `${itemKey()}:${prefs.rank}:${prefs.weatherEligible}`;
    if (emptyKey === key) return;
    emptyKey = key;
    delete button.dataset.slotKey;
    showSlot(button, null);
    button.insertAdjacentHTML(
      "beforeend",
      rankBadge(prefs.rank ?? 1, prefs.weatherEligible),
    );
  }
  function ready(flight = true) {
    if (!state) return;
    const wasRolling = state.phase !== "ready";
    state.phase = "ready";
    delete button.dataset.slotKey;
    if (wasRolling) button.dataset.slot = "empty";
    button.dataset.reducedMotion = String(
      !flight || prefs.reducedMotion || reduced(),
    );
    showSlot(button, state.itemId, state.charges);
    button.insertAdjacentHTML(
      "beforeend",
      rankBadge(prefs.rank ?? 1, prefs.weatherEligible),
    );
    state.paintKey = `${state.itemId}:${state.charges}:${itemKey()}:${prefs.rank}:${prefs.weatherEligible}`;
    if (wasRolling) cue("itemReveal", { itemId: state.itemId });
  }
  function update(time, options = {}) {
    prefs = { ...prefs, ...options };
    if (!state) {
      empty();
      return;
    }
    if ("item" in options) state.itemId = options.item;
    if ("charges" in options) state.charges = options.charges;
    if (!state.itemId) {
      reset();
      return;
    }
    if (prefs.reducedMotion || reduced() || state.phase === "ready") {
      const key = `${state.itemId}:${state.charges}:${itemKey()}:${prefs.rank}:${prefs.weatherEligible}`;
      if (state.paintKey !== key || state.phase !== "ready") {
        ready(!prefs.reducedMotion);
        state.paintKey = key;
      }
      return;
    }
    const elapsed = Math.max(0, time - state.at);
    if (elapsed >= REVEAL_SECONDS + REVEAL_SETTLE_SECONDS) {
      ready();
      return;
    }
    const settling = elapsed >= REVEAL_SECONDS;
    // Six increasingly spaced changes: the last icon is always the real prize.
    const step = settling
      ? REVEAL_STEPS
      : Math.min(
          REVEAL_STEPS - 1,
          Math.floor(Math.sqrt(elapsed / REVEAL_SECONDS) * REVEAL_STEPS),
        );
    const phase = settling ? "settling" : "rolling";
    const key = `${step}:${phase}:${itemKey()}:${prefs.rank}:${prefs.weatherEligible}`;
    if (state.paintKey === key) return;
    state.paintKey = key;
    state.phase = phase;
    const display = settling
      ? state.itemId
      : state.pool[step % state.pool.length];
    button.disabled = false;
    button.classList.remove("ready");
    button.dataset.phase = phase;
    button.setAttribute(
      "aria-label",
      `Item collected. Press ${itemKey()} or tap to reveal and use now.`,
    );
    button.innerHTML =
      icon(display) +
      '<span class="rouletteDots" aria-hidden="true">● ● ●</span><small>USE NOW</small>' +
      rankBadge(prefs.rank ?? 1, prefs.weatherEligible);
  }
  function award(
    {
      itemId,
      serial,
      charges = itemCharges[itemId],
      time = 0,
      eligibleIds = [itemId],
    },
    options = {},
  ) {
    if (!itemIds.includes(itemId)) return;
    if (serial === lastSerial && state) {
      state.itemId = itemId;
      state.charges = charges;
      state.pool = [itemId]; // conversion is not another pickup or fake storm near-miss
      ready(false);
      return;
    }
    clearFlight(button);
    lastSerial = serial;
    const pool = eligibleIds.filter((id) => itemIds.includes(id));
    state = {
      itemId,
      serial,
      charges,
      at: time,
      phase: "rolling",
      pool: pool.length ? pool : [itemId],
    };
    update(time, options);
  }
  function press(use, { repeat = false } = {}) {
    if (repeat || !state?.itemId)
      return { used: false, remaining: state?.charges ?? 0 };
    ready(false);
    clearFlight(button);
    const active = state;
    const result = use(); // same input event; never queued behind animation
    // itemUsed callbacks may synchronously synchronize or clear this presenter.
    if (result.used && state === active) {
      state.charges = result.remaining;
      if (!result.remaining) reset();
      else ready(false);
    }
    return result;
  }
  function reset() {
    clearFlight(button);
    state = null;
    lastSerial = null;
    emptyKey = null;
    empty();
  }
  return { award, update, press, reset };
}

// Pure pickup-pool helper; caller supplies actual simulation eligibility gates.
export function revealPool(rank, { bloom = false, tempest = false } = {}) {
  return itemIds.filter(
    (id, i) =>
      rankWeights[Math.max(0, Math.min(5, rank - 1))][i] > 0 &&
      (id !== "bloom" || bloom) &&
      (id !== "tempest" || tempest),
  );
}

export function showWeatherWarning(
  element,
  pending = [],
  time = 0,
  playerId = 0,
) {
  const warning = pending.find((w) => w.endsAt > time);
  element.hidden = !warning;
  if (!warning) {
    delete element.dataset.warningKey;
    element.innerHTML = "";
    return;
  }
  const seconds = Math.max(0, warning.endsAt - time);
  const duration =
    warning.itemId === "bloom"
      ? BLOOM_WARNING_SECONDS
      : TEMPEST_WARNING_SECONDS;
  const targeted = warning.targetIds.includes(playerId);
  const key = `${warning.serial}:${Math.ceil(seconds * 10)}:${warning.targetIds.join(",")}:${targeted}`;
  if (element.dataset.warningKey === key) return;
  element.dataset.warningKey = key;
  element.classList.toggle("targeted", targeted);
  element.setAttribute(
    "aria-label",
    `${itemNames[warning.itemId]} in ${seconds.toFixed(1)} seconds. ${targeted ? "Protect your car!" : "Racers ahead targeted."}`,
  );
  element.innerHTML =
    icon(warning.itemId) +
    `<b>${seconds.toFixed(1)}</b><span class="warningTargets">` +
    warning.targetIds
      .map(
        (id) =>
          `<span class="${id === playerId ? "you" : ""}" aria-label="${id === playerId ? "You" : `Car ${id + 1}`}">${icon("car")}${id === playerId ? "<b>!</b>" : ""}</span>`,
      )
      .join("") +
    `</span><span class="warningTrack"><i style="width:${Math.min(100, (seconds / duration) * 100)}%"></i></span>`;
}

// One fixed DOM layer, no frame loop, timers, geometry or simulation mutation.
// D owns event routing. Call reset on start/home; dispose when tearing down.
export function createHudMotion(root = document) {
  const find = (id) => root.getElementById(id);
  const countdown = find("raceCountdown");
  const reaction = find("comicReaction");
  const bursts = find("starBurst");
  const active = new Map();
  const quiet = () =>
    reduced() ||
    root.documentElement?.dataset.reducedMotion === "true" ||
    root.documentElement?.dataset.gentleEffects === "true";
  function play(
    element,
    frames,
    duration,
    hide = false,
    easing = "cubic-bezier(.2,.8,.25,1)",
  ) {
    if (!element) return;
    active.get(element)?.cancel();
    element.hidden = false;
    const animation = element.animate(
      quiet() ? [{ opacity: 1 }, { opacity: 1 }] : frames,
      { duration, easing },
    );
    active.set(element, animation);
    animation.onfinish = () => {
      if (active.get(element) !== animation) return;
      if (hide) element.hidden = true;
      active.delete(element);
    };
  }
  const pop = [
    { transform: "scale(.5) rotate(-12deg)", opacity: 0 },
    { transform: "scale(1.22, .82) rotate(4deg)", opacity: 1, offset: 0.3 },
    { transform: "scale(.94, 1.1) rotate(-3deg)", offset: 0.6 },
    { transform: "scale(1)", opacity: 1 },
  ];
  function countdownTick(n) {
    if (!countdown || ![0, 1, 2, 3].includes(n)) return;
    countdown.dataset.go = String(n === 0);
    countdown.querySelector("b").textContent = n || "GO!";
    countdown.querySelector("span").textContent = n
      ? `Press ${root.documentElement?.dataset.controls === "classic" ? "↑" : "Space"} on 1!`
      : "MAKE WAVES!";
    play(
      countdown,
      [
        {
          transform: "translateY(-100px) scale(.55,1.5)",
          opacity: 0,
          offset: 0,
        },
        {
          transform: "translateY(12px) scale(1.25,.72)",
          opacity: 1,
          offset: 0.12,
        },
        {
          transform: "translateY(-6px) scale(.94,1.1)",
          opacity: 1,
          offset: 0.22,
        },
        { transform: "scale(1)", opacity: 1, offset: 0.3 },
        { transform: "scale(1)", opacity: 1, offset: 0.9 },
        { transform: "scale(1.2,.8)", opacity: 0, offset: 1 },
      ],
      980,
      true,
      "linear",
    );
  }
  function react(kind, { endsAt = 0 } = {}) {
    if (!reaction) return;
    const info = {
      squash: ["splat", "SPLAT!"],
      bloom: ["lightning", "ZAP! TINY!"],
      tempest: ["wind", "WHOOOOSH!"],
      popUp: ["vault", "POP! BACK UP!"],
    }[kind];
    if (!info) return;
    reaction.dataset.kind = kind;
    reaction.dataset.endsAt = String(endsAt);
    reaction.querySelector(".reactionArt").innerHTML =
      kind === "squash"
        ? icon(info[0]).replace("<svg ", '<svg preserveAspectRatio="none" ')
        : icon(info[0]);
    reaction.querySelector("strong").textContent = info[1];
    play(
      reaction,
      [
        ...pop.slice(0, 3),
        { transform: "scale(1)", opacity: 1, offset: 0.8 },
        { transform: "translateY(-20px) scale(.9)", opacity: 0 },
      ],
      1050,
      true,
      "linear",
    );
  }
  function reset() {
    for (const animation of active.values()) animation.cancel();
    active.clear();
    for (const element of [countdown, reaction, bursts])
      if (element) element.hidden = true;
  }
  return {
    countdownTick,
    react,
    reset,
    dispose: reset,
    showSquashSplat: (endsAt) => react("squash", { endsAt }),
    callout: () => play(find("message"), pop, 430),
    positionChanged: () => play(find("rank"), pop, 550),
    starBurst() {
      play(find("stars"), pop, 420);
      if (!quiet())
        play(
          bursts,
          [
            { transform: "translateY(0) scale(.5)", opacity: 0 },
            {
              transform: "translateY(-12px) scale(1.3)",
              opacity: 1,
              offset: 0.35,
            },
            { transform: "translateY(-35px) scale(1.6)", opacity: 0 },
          ],
          650,
          true,
        );
    },
  };
}

const driftLabels = ["", "Spark!", "Blaze!", "ULTRA!"];
const trickLabels = {
  "star-roll": "Star Roll!",
  "nose-wiggle": "Nose Wiggle!",
  "wheel-fan": "Wheel Fan!",
};

// E: handle(type, payload, race.time), then update(race.time, reducedMotion).
// Two animations and one fixed DOM card are pooled at creation. update allocates
// nothing; seeking paused animations with simulation time also freezes on pause.
// reset on start/home/finish; dispose when tearing down. Player events only.
export function createLeapCallouts(root = document, { playerId = 0 } = {}) {
  const card = root.getElementById("leapCallout");
  const title = card?.querySelector("strong");
  const detail = card?.querySelector(".leapDetail");
  const pictures = card?.querySelectorAll("[data-leap-art]");
  const pips = card?.querySelectorAll(".leapPips i");
  const motion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const pop = card?.animate(
    [
      { transform: "translateY(14px) scale(.65) rotate(-6deg)", opacity: 0 },
      {
        transform: "translateY(-3px) scale(1.08) rotate(2deg)",
        opacity: 1,
        offset: 0.12,
      },
      {
        transform: "translateY(0) scale(1) rotate(-1deg)",
        opacity: 1,
        offset: 0.24,
      },
      {
        transform: "translateY(0) scale(1) rotate(-1deg)",
        opacity: 1,
        offset: 0.82,
      },
      { transform: "translateY(-12px) scale(.96)", opacity: 0 },
    ],
    { duration: 1000, fill: "both" },
  );
  const calm = card?.animate([{ opacity: 1 }, { opacity: 1 }], {
    duration: 1000,
    fill: "both",
  });
  pop?.cancel();
  calm?.cancel();
  let animation = null;
  let startedAt = 0;
  let duration = 0;
  let kind = "";
  let disposed = false;
  function reset() {
    pop?.cancel();
    calm?.cancel();
    animation = null;
    duration = 0;
    kind = "";
    if (card) card.hidden = true;
  }
  function update(time, gentleEffects = false) {
    if (!duration || !Number.isFinite(time)) return;
    const elapsed = Math.max(0, time - startedAt);
    if (elapsed >= duration) {
      reset();
      return;
    }
    const quiet =
      gentleEffects ||
      motion?.matches ||
      root.documentElement?.dataset.gentleEffects === "true" ||
      root.documentElement?.dataset.reducedMotion === "true";
    const next = quiet ? calm : pop;
    if (next !== animation) {
      animation?.cancel();
      animation = next;
      animation.pause();
    }
    animation.currentTime = (elapsed / duration) * 1000;
  }
  function handle(type, payload, time = 0) {
    if (
      disposed ||
      !card ||
      payload?.actorId !== playerId ||
      !Number.isFinite(time)
    )
      return false;
    let nextKind, heading, caption;
    const tier = payload.tier;
    if (type === "trickLanded") {
      if (
        !Object.hasOwn(trickLabels, payload.trick) ||
        !Number.isFinite(payload.distance) ||
        payload.distance <= 0
      )
        return false;
      nextKind = "landing";
      heading = trickLabels[payload.trick];
      caption = `${Math.floor(payload.distance)} m · ${payload.boosted === false ? "Clean landing!" : "Landing boost!"}`;
    } else if (type === "driftTier" || type === "driftRelease") {
      if (!Number.isInteger(tier) || tier < 1 || tier > 3) return false;
      if (
        type === "driftRelease" &&
        (!Number.isFinite(payload.seconds) || payload.seconds <= 0)
      )
        return false;
      // Let a landed trick breathe if another tier arrives immediately.
      if (kind === "landing" && time - startedAt < 1.4) return false;
      nextKind = type === "driftTier" ? "tier" : "release";
      heading =
        nextKind === "tier"
          ? driftLabels[tier]
          : tier === 3
            ? "ULTRA BOOST!"
            : "BOOST!";
      caption =
        nextKind === "tier"
          ? root.documentElement?.dataset.controls === "classic"
            ? "Release Shift to boost!"
            : "Straighten to boost!"
          : `${payload.seconds.toFixed(1)} s · WHOOSH!`;
    } else return false;
    kind = nextKind;
    startedAt = time;
    duration = kind === "landing" ? 2.2 : kind === "release" ? 1.4 : 1.1;
    card.dataset.kind = kind;
    card.dataset.tier = String(kind === "landing" ? 0 : tier);
    title.textContent = heading;
    detail.textContent = caption;
    for (const picture of pictures)
      picture.hidden = picture.dataset.leapArt !== kind;
    for (let i = 0; i < pips.length; i++)
      pips[i].hidden = kind === "landing" || i >= tier;
    card.hidden = false;
    update(time);
    return true;
  }
  return {
    handle,
    update,
    reset,
    dispose() {
      reset();
      disposed = true;
    },
  };
}
