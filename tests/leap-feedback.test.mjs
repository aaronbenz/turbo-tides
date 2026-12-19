import test from "node:test";
import assert from "node:assert/strict";
import { AUDIO_CUES, createAudio, MAX_EFFECT_VOICES } from "../src/audio.js";
import { createCameraDirector } from "../src/local-play.mjs";

function context() {
  const nodes = [];
  const parameter = () => ({
    value: 0,
    setValueAtTime(value) {
      this.value = value;
    },
    setTargetAtTime(value) {
      this.value = value;
    },
    exponentialRampToValueAtTime() {},
  });
  const node = (kind) => {
    const n = {
      kind,
      frequency: parameter(),
      gain: parameter(),
      Q: parameter(),
      connect(next) {
        return next;
      },
      disconnect() {
        this.disconnected = true;
      },
      start() {},
      stop() {
        this.stopped = true;
      },
    };
    nodes.push(n);
    return n;
  };
  return {
    nodes,
    currentTime: 0,
    state: "running",
    sampleRate: 44100,
    destination: {},
    buffers: 0,
    resume: async () => {},
    createOscillator: () => node("oscillator"),
    createGain: () => node("gain"),
    createBiquadFilter: () => node("filter"),
    createBufferSource: () => node("noise"),
    createBuffer() {
      this.buffers++;
      return { getChannelData: () => new Float32Array(44100) };
    },
  };
}

test("every leap event has an original bounded cue, and each drift tier rises", () => {
  const ctx = context();
  const sound = createAudio({ context: ctx });
  for (const event of [
    "takeoff",
    "trickLanded",
    "driftTier",
    "driftRelease",
    "archBroken",
  ]) {
    assert.ok(Object.isFrozen(AUDIO_CUES[event]), event);
    assert.ok(AUDIO_CUES[event].length > 0, event);
    ctx.currentTime += 5;
    assert.equal(sound.cue(event, { tier: 1 }), true, event);
    assert.ok(sound.voiceCount > 0 && sound.voiceCount <= MAX_EFFECT_VOICES);
  }
  let previous = 0;
  for (let tier = 1; tier <= 3; tier++) {
    ctx.currentTime += 5;
    const before = ctx.nodes.length;
    assert.ok(sound.cue("driftTier", { tier }));
    const pitch = ctx.nodes.slice(before).find((n) => n.kind === "oscillator")
      .frequency.value;
    assert.ok(pitch > previous);
    previous = pitch;
  }
  ctx.currentTime += 5;
  sound.cue("weatherWarn");
  assert.equal(sound.cue("driftTier", { tier: 3 }), false);
  assert.equal(sound.cue("takeoff"), false);
  sound.dispose();
  assert.ok(ctx.nodes.every((n) => n.disconnected));
});

test("drift hiss reuses one noise buffer and nodes, rises with tier, and stops when inactive or muted", async () => {
  const ctx = context();
  const sound = createAudio({ context: ctx });
  await sound.unlock();
  const created = ctx.nodes.length;
  const filter = ctx.nodes.find((n) => n.kind === "filter");
  assert.ok(filter, "unlock preallocates the filtered drift hiss");
  let previous = 0;
  const options = { active: true, drifting: true, driftTier: 0 };
  for (let tier = 0; tier <= 3; tier++) {
    options.driftTier = tier;
    for (let frame = 0; frame < 120; frame++) sound.updateEngine(35, options);
    assert.ok(filter.frequency.value > previous);
    previous = filter.frequency.value;
  }
  assert.equal(ctx.nodes.length, created);
  assert.equal(ctx.buffers, 1);
  while (sound.voiceCount < MAX_EFFECT_VOICES) assert.ok(sound.note(440));
  assert.equal(sound.note(440), false);
  assert.ok(sound.cue("driftRelease", { tier: 3 }));
  assert.ok(sound.voiceCount <= MAX_EFFECT_VOICES);
  options.active = false;
  sound.updateEngine(35, options);
  const hissGain = ctx.nodes[ctx.nodes.indexOf(filter) + 1];
  assert.equal(hissGain.gain.value, 0);
  options.active = true;
  sound.updateEngine(35, options);
  assert.ok(hissGain.gain.value > 0);
  sound.setMuted(true);
  assert.equal(hissGain.gain.value, 0);
  assert.equal(sound.voiceCount, 0);
  sound.dispose();
  sound.dispose();
  assert.ok(ctx.nodes.every((n) => n.disconnected));
});

test("jump camera pulls back with actual height, eases home, and reuses its state", () => {
  const director = createCameraDirector();
  const state = director.state;
  director.skip();
  assert.equal(state.pullback, 0);
  director.advance(1 / 60, { airborne: true, height: 0 });
  assert.ok(state.pullback > 0 && state.pullback < 1);
  for (let frame = 0; frame < 90; frame++)
    assert.equal(
      director.advance(1 / 60, { airborne: true, height: 12.6 }),
      state,
    );
  assert.ok(state.pullback > 7 && state.pullback <= 8);
  const apex = state.pullback;
  director.advance(1, { paused: true, airborne: false });
  assert.equal(state.pullback, apex);
  director.advance(1 / 60, { height: 0 });
  assert.ok(state.pullback < apex && state.pullback > apex * 0.9);
  for (let frame = 0; frame < 240; frame++) director.advance(1 / 60);
  assert.ok(state.pullback < 0.01);
});

test("release and landing kick pause exactly; Gentle effects clears all new camera motion", () => {
  const director = createCameraDirector();
  const state = director.state;
  director.hit("driftRelease", { tier: 3 });
  director.advance(0.05);
  assert.ok(state.punch > 0 && state.zoom > 0);
  const punch = state.punch;
  director.advance(0.5, { paused: true });
  assert.equal(state.punch, punch);
  director.advance(1);
  assert.equal(state.punch, 0);
  director.hit("trickLanded");
  director.advance(0.08);
  assert.ok(state.bounce > 0);
  director.advance(0.1, { airborne: true, height: 12.6, reducedMotion: true });
  for (const key of ["pullback", "punch", "zoom", "bounce", "shake", "flash"])
    assert.equal(state[key], 0, key);
  director.advance(0.1);
  assert.equal(
    state.bounce,
    0,
    "motion cannot return after switching Gentle off",
  );
  director.reset();
  assert.equal(state.pullback, 0);
});

test("legacy landed and trickLanded produce one full landing kick in either event order", () => {
  const first = createCameraDirector(),
    second = createCameraDirector();
  first.hit("landed");
  first.hit("trickLanded");
  second.hit("trickLanded");
  second.hit("landed");
  assert.equal(first.advance(0.08).bounce, second.advance(0.08).bounce);
});
