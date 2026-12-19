import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng } from "../src/race.mjs";
import {
  createLocalPlay,
  createCallouts,
  flightPose,
  boostFov,
  createCameraDirector,
  createRenderQuality,
} from "../src/local-play.mjs";
import { createAudio, ENGINE_DUCK_RATIO } from "../src/audio.js";
import {
  readSettings,
  writeSettings,
  settingsDefaults,
  settingsKeys,
} from "../src/settings.mjs";

test("Pit Crew and solo share fresh presses without interrupting held gas", () => {
  const race = new Race(
    800,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { rng: createRng(1) },
  );
  race.item = "triple";
  let horns = 0;
  const input = createLocalPlay({
    useItem: () => race.use(),
    horn: () => horns++,
  });
  input.keydown("Space", { pitCrew: true });
  input.keydown("ArrowUp", { pitCrew: true });
  input.keydown("KeyJ", { pitCrew: true });
  assert.equal(race.player.itemCharges, 2);
  assert.ok(input.keys.has("Space"));
  race.time = 1;
  input.keydown("KeyJ", { pitCrew: true, repeat: true });
  input.keydown("ArrowUp", { pitCrew: true });
  assert.equal(race.player.itemCharges, 2);
  input.keyup("KeyJ");
  input.keydown("KeyJ", { pitCrew: true });
  assert.equal(race.player.itemCharges, 1);
  input.keydown("KeyK", { pitCrew: true });
  input.keydown("KeyK", { pitCrew: true, repeat: true });
  assert.equal(horns, 1);
  input.clear();
  input.keydown("KeyJ", { pitCrew: false });
  assert.equal(race.player.itemCharges, 1);
  input.keydown("Space", { controls: "classic" });
  assert.equal(race.player.itemCharges, 1); // still in the shared item cooldown
  race.time = 2;
  input.keyup("Space");
  input.keydown("Space", { controls: "classic" });
  assert.equal(race.item, null);
  assert.equal(race.player.uses, 3);
});

test("every contracted preference persists, invalid values default, and denied writes stay usable", () => {
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
  };
  const prefs = {
    ...settingsDefaults,
    controls: "classic",
    showKeys: false,
    pitCrew: true,
    rejoinAssist: false,
    gentleEffects: true,
    muted: true,
  };
  assert.deepEqual(writeSettings(prefs, storage), prefs);
  assert.deepEqual(readSettings(storage), prefs);
  assert.equal(data.size, Object.keys(settingsKeys).length);
  for (const key of Object.values(settingsKeys)) data.set(key, "invalid");
  assert.deepEqual(readSettings(storage), settingsDefaults);
  assert.deepEqual(
    writeSettings(prefs, {
      setItem() {
        throw Error("full");
      },
    }),
    prefs,
  );
  assert.deepEqual(readSettings(null), settingsDefaults);
});

test("one visible callout prioritizes threats and limits ordinary praise on racing time", () => {
  const calls = createCallouts();
  assert.ok(calls.show("star", "Star", 0));
  assert.equal(calls.show("passed", "Pass", 1), false);
  assert.ok(calls.show("lap", "Final lap", 1));
  assert.ok(calls.show("weatherWarn", "Ray incoming", 1.1, 1.8));
  assert.equal(calls.show("lap", "Lap", 1.2), false);
  assert.equal(calls.show("passed", "Pass", 2.8), false);
  assert.equal(calls.text(2), "Ray incoming");
  assert.equal(calls.text(2), "Ray incoming"); // paused time remains paused
  assert.ok(calls.show("passed", "Pass", 3.1));
  calls.clear();
  assert.equal(calls.text(0), "");
});

test("flight and FOV hooks have bounded timing and reduced motion stays still", () => {
  assert.equal(flightPose({ takeoffAge: 0 }).y, 0.88);
  assert.ok(flightPose({ takeoffAge: 0.08 }).y > 1);
  assert.deepEqual(flightPose({ takeoffAge: 0.12 }), { x: 1, y: 1, z: 1 });
  assert.equal(flightPose({ landingAge: 0 }).y, 0.88);
  assert.deepEqual(flightPose({ landingAge: 0.1 }), { x: 1, y: 1, z: 1 });
  assert.deepEqual(flightPose({ landingAge: 0, reducedMotion: true }), {
    x: 1,
    y: 1,
    z: 1,
  });
  assert.equal(boostFov(61, true, true, 0.18), 67);
  assert.equal(boostFov(67, true, false, 0.35), 61);
  assert.equal(boostFov(73, false, true, 0.18), 79);
  assert.equal(boostFov(79, false, true, 0.18, true), 73);
});

function fakeContext() {
  const oscillators = [],
    gains = [];
  const param = () => ({
    value: 0,
    setValueAtTime(value) {
      this.value = value;
    },
    exponentialRampToValueAtTime() {},
    setTargetAtTime(value) {
      this.value = value;
    },
  });
  const node = () => ({
    connect(next) {
      return next;
    },
    disconnect() {
      this.disconnected = true;
    },
  });
  return {
    currentTime: 0,
    destination: {},
    state: "running",
    oscillators,
    gains,
    resume: async () => {},
    createOscillator() {
      const n = {
        ...node(),
        frequency: param(),
        start() {},
        stop() {
          this.stopped = true;
        },
      };
      oscillators.push(n);
      return n;
    },
    createGain() {
      const n = { ...node(), gain: param() };
      gains.push(n);
      return n;
    },
  };
}

test("sound priority, quiet threat rumble, engine ducking and lifecycle stay bounded", async () => {
  const context = fakeContext();
  const audio = createAudio({ context });
  await audio.unlock();
  audio.updateEngine(30, { active: true });
  const engine = context.gains[0];
  const normal = engine.gain.value;
  assert.ok(audio.cue("passed"));
  assert.equal(audio.cue("star"), false);
  assert.ok(audio.cue("weatherWarn", { itemId: "tempest" }));
  assert.equal(audio.cue("finish"), false);
  audio.updateEngine(30, { active: true });
  assert.equal(engine.gain.value, normal * ENGINE_DUCK_RATIO);
  assert.ok(audio.voiceCount <= 8);
  context.currentTime = 0.41;
  audio.updateEngine(30, { active: true });
  assert.equal(engine.gain.value, normal);
  context.currentTime = 3;
  assert.ok(audio.cue("finish"));
  assert.equal(audio.cue("passed"), false);
  audio.setMuted(true);
  assert.equal(engine.gain.value, 0);
  assert.equal(audio.voiceCount, 0);
  audio.dispose();
  audio.dispose();
  assert.ok(context.oscillators.every((n) => n.disconnected));
  assert.ok(context.gains.every((n) => n.disconnected));
});

test("all original item motifs are bounded, distinct threats supersede a full pool, and engine remains separate", async () => {
  const { itemIds } = await import("../src/item-spec.mjs");
  const context = fakeContext();
  const audio = createAudio({ context });
  await audio.unlock();
  for (const itemId of itemIds) {
    context.currentTime += 4;
    assert.ok(audio.cue("itemUsed", { itemId, remaining: 2 }), itemId);
    assert.ok(audio.voiceCount > 0 && audio.voiceCount <= 8);
  }
  context.currentTime += 4;
  while (audio.voiceCount < 8) assert.ok(audio.note(440));
  assert.equal(audio.note(440), false);
  assert.ok(audio.cue("weatherWarn", { itemId: "bloom" }));
  assert.equal(audio.voiceCount, 3);
  audio.setMuted(true);
  assert.equal(audio.cue("weatherWarn"), false);
  audio.dispose();
  assert.ok(context.gains.every((node) => node.disconnected));
});

test("disposal during an asynchronous audio unlock cannot leave an engine running", async () => {
  const context = fakeContext();
  let resumed;
  context.resume = () => new Promise((resolve) => (resumed = resolve));
  const audio = createAudio({ context });
  const pending = audio.unlock();
  audio.dispose();
  resumed();
  assert.equal(await pending, false);
  assert.equal(context.oscillators.length, 0);
});

test("an early item press can play its action motif over the reveal flourish", () => {
  const audio = createAudio({ context: fakeContext() });
  assert.ok(audio.cue("itemReveal"));
  assert.ok(audio.cue("itemUsed", { itemId: "triple", remaining: 2 }));
  assert.ok(audio.voiceCount > 0 && audio.voiceCount <= 8);
  audio.dispose();
});

test("cinematics skip immediately, pause exactly, and never own simulation time", () => {
  const director = createCameraDirector();
  const state = director.reset();
  assert.equal(state.phase, "flyover");
  director.advance(1);
  assert.equal(state.age, 1);
  director.advance(1, { paused: true });
  assert.equal(state.age, 1);
  director.skip();
  director.go();
  assert.equal(state.phase, "chase");
  director.reset();
  director.go();
  assert.equal(state.phase, "dive");
  director.advance(0.8);
  assert.equal(state.phase, "chase");
  const race = new Race(800);
  const before = race.time;
  director.finish(4);
  director.advance(0.1);
  assert.equal(state.winnerId, 4);
  assert.ok(state.dt > 0 && state.dt < 0.03);
  assert.equal(race.time, before);
  race.step(1 / 120, { gas: true });
  assert.equal(race.time, before + 1 / 120);
});

test("camera impacts are bounded and motion preferences remove all choreography immediately", () => {
  const director = createCameraDirector();
  const state = director.reset();
  director.skip();
  director.hit("bloom");
  director.advance(0.1);
  assert.ok(state.punch > 0 && state.punch <= 1);
  assert.ok(state.zoom < 0 && state.zoom >= -7);
  director.hit("squash");
  director.advance(0.15);
  assert.ok(state.bounce > 0 && state.bounce < 1);
  assert.ok(Math.abs(state.shake) <= 0.2);
  director.advance(0, { reducedMotion: true });
  for (const key of ["punch", "zoom", "bounce", "shake", "flash"])
    assert.equal(state[key], 0, key);
  director.finish(0);
  director.advance(0.2, { reducedMotion: true });
  assert.equal(state.dt, 0.2);
  assert.equal(state.age, 3.2);
  director.reset(true);
  assert.equal(state.phase, "chase");
});

test("quality sheds decoration before pixels, with hysteresis and no response to suspended frames", () => {
  const quality = createRenderQuality();
  assert.equal(quality.tier, 2);
  for (let i = 0; i < 80; i++) quality.sample(28);
  assert.equal(quality.tier, 1);
  assert.equal(quality.post, false);
  assert.equal(quality.pixelRatio, 1.6);
  for (let i = 0; i < 80; i++) quality.sample(28);
  assert.equal(quality.tier, 0);
  assert.equal(quality.pixelRatio, 1);
  for (let i = 0; i < 80; i++) quality.sample(16);
  assert.equal(quality.tier, 0);
  for (let i = 0; i < 700; i++) quality.sample(16);
  assert.equal(quality.tier, 2);
  for (let i = 0; i < 200; i++) quality.sample(500);
  assert.equal(quality.tier, 2);
});

test("splat, spring, shrink, regrow, lightning and crowd cues are original bounded voices", async () => {
  const context = fakeContext();
  const audio = createAudio({ context });
  await audio.unlock();
  for (const cue of [
    "squash",
    "popUp",
    "shrink",
    "regrow",
    "lightning",
    "landed",
    "finish",
  ]) {
    context.currentTime += 5;
    assert.equal(audio.cue(cue), true, cue);
    assert.ok(audio.voiceCount > 0 && audio.voiceCount <= 8, cue);
  }
  audio.setMuted(true);
  assert.equal(audio.voiceCount, 0);
  assert.equal(audio.cue("squash"), false);
  audio.dispose();
  assert.ok(context.oscillators.every((n) => n.disconnected));
});
