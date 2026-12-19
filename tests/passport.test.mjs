import test from "node:test";
import assert from "node:assert/strict";
import {
  createPassport,
  PASSPORT_KEY,
  normalizePassport,
  passportUnlocks,
} from "../src/passport.mjs";
import { createHighlightTracker, selectHighlight } from "../src/finish-ui.js";
import {
  createItemReveal,
  revealPool,
  showWeatherWarning,
} from "../src/items.js";
import { itemIds } from "../src/item-spec.mjs";
import { icon } from "../src/art.js";
const storage = (values = {}) => ({
  getItem: (k) => values[k] ?? null,
  setItem: (k, v) => {
    values[k] = v;
  },
});
const finish = { raceId: "race-1", course: 0, stars: 8, finished: true };
test("only an actual finish banks a stamp or stars", () => {
  const p = createPassport(null);
  for (const finished of [false, undefined, 1, "true"])
    assert.equal(p.recordFinish({ ...finish, finished }).awarded, false);
  for (const course of [-1, 4, 1.5, NaN])
    assert.equal(p.recordFinish({ ...finish, course }).awarded, false);
  assert.equal(p.read().totalStars, 0);
  assert.deepEqual(p.read().stamps, []);
  assert.equal(p.recordFinish(finish).awarded, true);
  assert.equal(p.read().totalStars, 8);
});
test("finish presentation and reload cannot double bank", () => {
  const s = storage();
  const p = createPassport(s);
  p.recordFinish(finish);
  assert.equal(p.recordFinish({ ...finish, stars: 99 }).awarded, false);
  assert.equal(createPassport(s).recordFinish(finish).awarded, false);
  const copy = p.read();
  copy.stamps.push(3);
  copy.claimedRaces.length = 0;
  assert.deepEqual(p.read().stamps, [0]);
  assert.equal(p.read().totalStars, 8);
});
test("legacy stars migrate without writing paint, records or the old bank", () => {
  const data = { tidesStars: "37", tidesPaint: "2", worldBest0_1: "42" };
  const s = storage(data);
  const p = createPassport(s);
  assert.equal(p.read().totalStars, 37);
  p.recordFinish(finish);
  assert.equal(createPassport(s).read().totalStars, 45);
  assert.equal(data.tidesStars, "37");
  assert.equal(data.tidesPaint, "2");
  assert.equal(data.worldBest0_1, "42");
});
test("missing, malformed and future records recover from legacy bank", () => {
  for (const bad of [
    undefined,
    "{broken",
    "null",
    "[]",
    '"x"',
    '{"version":99}',
  ]) {
    assert.equal(
      createPassport(storage({ [PASSPORT_KEY]: bad, tidesStars: "12" })).read()
        .totalStars,
      12,
    );
  }
  assert.deepEqual(
    normalizePassport({
      version: 1,
      stamps: [3, 3, -1, "2", 0],
      totalStars: -9,
      claimedRaces: ["a", "a", null, ""],
    }),
    { version: 1, stamps: [0, 3], totalStars: 0, claimedRaces: ["a"] },
  );
});
test("unavailable or full storage retains safe session rewards", () => {
  for (const s of [
    null,
    {},
    {
      getItem() {
        throw Error("blocked");
      },
      setItem() {
        throw Error("full");
      },
    },
    {
      getItem() {
        return null;
      },
      setItem() {
        throw Error("full");
      },
    },
  ]) {
    const p = createPassport(s);
    assert.equal(p.recordFinish(finish).awarded, true);
    assert.equal(p.recordFinish(finish).awarded, false);
    assert.equal(p.read().totalStars, 8);
  }
});
test("sixth place earns exactly the first-place stamp and cosmetic unlocks", () => {
  const first = createPassport(null),
    sixth = createPassport(null);
  for (let course = 0; course < 4; course++) {
    const data = { ...finish, course, raceId: `r${course}`, stars: 25 };
    first.recordFinish({ ...data, place: 1 });
    sixth.recordFinish({ ...data, place: 6 });
  }
  assert.deepEqual(first.read(), sixth.read());
  assert.deepEqual(passportUnlocks(sixth.read()), {
    windFin: true,
    wakeTrail: true,
    sparkTrail: true,
  });
  assert.equal(
    passportUnlocks({ version: 1, stamps: [], totalStars: 49 }).wakeTrail,
    false,
  );
  assert.equal(
    passportUnlocks({ version: 1, stamps: [], totalStars: 50 }).wakeTrail,
    true,
  );
  assert.equal(
    passportUnlocks({ version: 1, stamps: [], totalStars: 99 }).sparkTrail,
    false,
  );
});
test("highlight records real regained places and completed jump time", () => {
  const t = createHighlightTracker();
  t.update({ rank: 6, time: 0, player: { height: 0 } });
  t.update({ rank: 4, time: 1, player: { height: 1 } });
  t.update({ rank: 5, time: 2.3, player: { height: 0 } });
  assert.deepEqual(t.read(7), {
    placesRegained: 2,
    longestJump: 1.2999999999999998,
    stars: 7,
  });
  assert.equal(selectHighlight(t.read(7)).text, "2 places regained!");
  assert.equal(
    selectHighlight({ longestJump: 1.3 }).text,
    "1.3 seconds in flight!",
  );
  assert.equal(selectHighlight({ stars: 7 }).text, "7 stars collected!");
});
function button() {
  const classes = new Set();
  return {
    dataset: {},
    disabled: true,
    innerHTML: "",
    setAttribute(k, v) {
      this[k] = v;
    },
    getAnimations() {
      return [];
    },
    classList: {
      toggle(k, on) {
        on ? classes.add(k) : classes.delete(k);
      },
      remove(k) {
        classes.delete(k);
      },
      contains(k) {
        return classes.has(k);
      },
    },
    insertAdjacentHTML(_, s) {
      this.innerHTML += s;
    },
    parentElement: {
      querySelector() {
        return null;
      },
    },
  };
}
test("roulette never mutates inventory; early fresh press reveals and uses once", () => {
  const b = button();
  const r = createItemReveal(b);
  let calls = 0;
  r.award({
    itemId: "triple",
    serial: 1,
    time: 10,
    eligibleIds: ["turbo", "triple"],
  });
  assert.equal(b.disabled, false);
  assert.equal(b.dataset.phase, "rolling");
  r.update(10);
  assert.equal(calls, 0); // paused racing clock
  r.press(() => {
    calls++;
    return { used: true, remaining: 2 };
  });
  assert.equal(calls, 1);
  assert.equal(b.dataset.phase, "ready");
  assert.equal((b.innerHTML.match(/class="full"/g) || []).length, 2);
  r.press(
    () => {
      calls++;
    },
    { repeat: true },
  );
  assert.equal(calls, 1);
  r.press(() => {
    calls++;
    return { used: true, remaining: 1 };
  });
  r.press(() => {
    calls++;
    return { used: true, remaining: 0 };
  });
  assert.equal(calls, 3);
  assert.equal(b.disabled, true);
});
test("reduced motion immediately shows committed icon and all icons are defined", () => {
  const b = button(),
    r = createItemReveal(b);
  r.award(
    { itemId: "tempest", serial: 2, time: 0 },
    { reducedMotion: true, rank: 6, weatherEligible: true },
  );
  assert.equal(b.dataset.phase, "ready");
  assert.ok(b.innerHTML.includes("Tempest Ray"));
  for (const id of itemIds) assert.ok(!icon(id).includes("undefined"));
  assert.ok(!revealPool(6).includes("tempest"));
  assert.ok(revealPool(6, { tempest: true }).includes("tempest"));
});
test("weather countdown uses racing time and marks the player without relying on text", () => {
  const b = button();
  const pending = [
    { itemId: "tempest", serial: 1, targetIds: [0], endsAt: 11.8 },
  ];
  showWeatherWarning(b, pending, 10);
  assert.equal(b.hidden, false);
  assert.ok(b.innerHTML.includes('class="you"'));
  const markup = b.innerHTML;
  showWeatherWarning(b, pending, 10);
  assert.equal(b.innerHTML, markup);
  showWeatherWarning(b, pending, 12);
  assert.equal(b.hidden, true);
});

test("weather conversion keeps serial and never restarts the roulette", () => {
  const b = button(),
    r = createItemReveal(b);
  r.award({ itemId: "bloom", serial: 10, time: 2 });
  r.award({ itemId: "comet", serial: 10, time: 3 });
  assert.equal(b.dataset.phase, "ready");
  assert.ok(b.innerHTML.includes("Ember Sail"));
  assert.ok(!b.innerHTML.includes("Rumble Bloom"));
});
test("itemUsed may synchronously clear the controller during an early press", () => {
  const b = button(),
    r = createItemReveal(b);
  r.award({ itemId: "shield", serial: 11, time: 0 });
  assert.doesNotThrow(() =>
    r.press(() => {
      r.reset();
      return { used: true, remaining: 0 };
    }),
  );
  assert.equal(b.disabled, true);
});

test("malformed numeric fields cannot throw during migration or finish", () => {
  const s = storage({
    [PASSPORT_KEY]: JSON.stringify({
      version: 1,
      totalStars: { toString: 0, valueOf: 0 },
      stamps: {},
      claimedRaces: 3,
    }),
  });
  const p = createPassport(s);
  assert.equal(p.read().totalStars, 0);
  assert.doesNotThrow(() =>
    p.recordFinish({ ...finish, stars: { toString: 0, valueOf: 0 } }),
  );
  assert.equal(p.read().totalStars, 0);
  assert.deepEqual(p.read().stamps, [0]);
});
test("denied browser storage getter falls back to a session passport", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw Error("denied");
    },
  });
  try {
    const p = createPassport();
    assert.equal(p.recordFinish(finish).awarded, true);
    assert.equal(p.recordFinish(finish).awarded, false);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  }
});

test("empty slot advertises the current rank pool before a pickup", () => {
  const b = button(),
    r = createItemReveal(b);
  r.update(0, { rank: 6, weatherEligible: false });
  assert.equal(b.disabled, true);
  assert.ok(b.innerHTML.includes("Catch up"));
  r.update(1, { rank: 6, weatherEligible: true });
  assert.ok(b.innerHTML.includes("Storm available"));
  r.update(2, { rank: 1 });
  assert.ok(b.innerHTML.includes("Protection"));
});

test("a new race can reuse a warning serial after the old warning clears", () => {
  const element = button();
  const warning = {
    serial: 1,
    itemId: "tempest",
    actorId: 1,
    targetIds: [0],
    endsAt: 1.8,
  };
  showWeatherWarning(element, [warning], 0);
  const first = element.innerHTML;
  assert.ok(first.includes("1.8"));
  showWeatherWarning(element, [], 2);
  assert.equal(element.innerHTML, "");
  showWeatherWarning(element, [warning], 0);
  assert.equal(element.innerHTML, first);
  assert.equal(element.hidden, false);
});

test("HUD reactions reuse nodes, keep Next untouched and cancel stale finishes", async () => {
  const { createHudMotion } = await import("../src/items.js");
  const nodes = new Map();
  for (const id of [
    "raceCountdown",
    "comicReaction",
    "starBurst",
    "message",
    "rank",
    "stars",
  ]) {
    const children = new Map();
    nodes.set(id, {
      hidden: true,
      dataset: {},
      animations: [],
      querySelector(selector) {
        if (!children.has(selector)) children.set(selector, {});
        return children.get(selector);
      },
      animate(frames, options) {
        const animation = {
          frames,
          options,
          cancelled: false,
          cancel() {
            this.cancelled = true;
          },
        };
        this.animations.push(animation);
        return animation;
      },
    });
  }
  const root = {
    documentElement: { dataset: { controls: "classic" } },
    getElementById: (id) => nodes.get(id),
  };
  const hud = createHudMotion(root);
  hud.countdownTick(1);
  assert.equal(
    nodes.get("raceCountdown").querySelector("span").textContent,
    "Press ↑ on 1!",
  );
  const slam = nodes.get("raceCountdown").animations.at(-1);
  assert.equal(slam.options.easing, "linear");
  assert.equal(slam.options.duration, 980);
  assert.ok(
    slam.frames
      .filter((f) => f.offset >= 0.3 && f.offset <= 0.9)
      .every((f) => f.opacity === 1 && f.transform === "scale(1)"),
  );
  hud.showSquashSplat(30);
  const reaction = nodes.get("comicReaction");
  assert.equal(reaction.dataset.endsAt, "30");
  const stale = reaction.animations[0];
  hud.react("popUp");
  assert.equal(stale.cancelled, true);
  stale.onfinish();
  assert.equal(reaction.hidden, false);
  assert.equal(reaction.querySelector("strong").textContent, "POP! BACK UP!");
  root.documentElement.dataset.gentleEffects = "true";
  hud.react("bloom");
  assert.deepEqual(reaction.animations.at(-1).frames, [
    { opacity: 1 },
    { opacity: 1 },
  ]);
  hud.starBurst();
  assert.equal(nodes.get("starBurst").hidden, true);
  hud.reset();
  assert.equal(reaction.hidden, true);
  assert.equal(nodes.get("raceCountdown").hidden, true);
  assert.equal(reaction.animations.at(-1).cancelled, true);
});
