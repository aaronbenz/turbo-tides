import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  courseFeatures,
  featuresForCourse,
  featureZones,
} from "../src/course-features.mjs";
import { car, island, selectCourse, length, frame } from "../src/world.js";
import {
  createRaceEffects,
  MAX_EFFECT_PARTICLES,
  MAX_WEATHER_VISUALS,
} from "../src/race-effects.js";
import { BLOOM_BODY_SCALE, PULSE_SECONDS } from "../src/item-spec.mjs";

function withCanvas(fn) {
  const previous = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ fillRect() {}, fillText() {} }),
    }),
  };
  try {
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function fixture() {
  selectCourse(0);
  const scene = new T.Scene();
  const cars = withCanvas(() =>
    Array.from({ length: 6 }, (_, i) => car(0xff6633, i)),
  );
  cars.forEach((m, i) => {
    m.position.set(i * 4, 0, 0);
    scene.add(m);
  });
  const state = cars.map((_, id) => ({
    id,
    d: id * 20,
    x: 0,
    height: 0,
    lift: 0,
    v: 35,
    shield: 0,
    ghost: 0,
    jet: 0,
    wave: 0,
    shrinkUntil: 0,
    slowUntil: 0,
    slowRatio: 1,
    finish: null,
    assistState: { tailwindUntil: 0 },
  }));
  const race = {
    time: 20,
    length,
    course: 0,
    boost: 0,
    cars: state,
    player: state[0],
    peels: [],
    pendingWeather: [],
    rng() {
      throw Error("rendering must not consume race randomness");
    },
  };
  return { scene, cars, race };
}
const rootOf = (scene) => scene.getObjectByName("race-effects");
const batch = (scene, name) => rootOf(scene).getObjectByName(name);
function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
}

test("Palm Bay descriptor has bounded zones and a continuous neutral centre lane", () => {
  assert.equal(courseFeatures.length, 4, "one signature moment per world");
  const source = courseFeatures[0];
  assert.ok(Object.isFrozen(courseFeatures) && Object.isFrozen(source.zone));
  assert.deepEqual(source.trigger, { approach: 90, oncePerLap: true });
  for (let course = 0; course < 4; course++) {
    selectCourse(course);
    const zones = featureZones(length, course);
    assert.equal(zones.length, course === 2 ? 2 : 1);
    if (course !== 0) continue;
    for (const zone of zones) {
      assert.ok(zone.d > 0 && zone.d + zone.span < length);
      assert.equal(zone.span, 30);
      assert.equal(zone.width, 3);
      assert.equal(zone.x, 4);
      assert.equal(zone.d, length * 0.55);
      assert.ok(Math.abs(zone.x) + zone.width / 2 <= 7);
      // A full car (2.8 m) can stay on x=0 for the whole spectacle.
      for (let d = zone.d - 90; d <= zone.d + zone.span; d += 0.5) {
        assert.ok(Math.abs(zone.x - source.safeX) - zone.width / 2 >= 1.4);
        assert.ok(Number.isFinite(frame(d, source.safeX).p.y));
      }
      const creature = frame(zone.d + zone.span / 2, source.spectacle.x).p;
      for (let d = 0; d < length; d += 0.5)
        assert.ok(
          creature.distanceTo(frame(d).p) > source.spectacle.radius + 13,
        );
    }
  }
  const copy = featuresForCourse(1000, 0);
  copy[0].zone.x = 99;
  assert.equal(featureZones(1000, 0)[0].x, 4);
});

test("rendered wake strips use the identical physics descriptor and leave the road intact", () => {
  selectCourse(0);
  const scenery = new T.Group();
  withCanvas(() => island(scenery));
  assert.deepEqual(scenery.userData.featureZones, featureZones(length, 0));
  let mesh;
  scenery.traverse((o) => {
    if (o.geometry?.attributes.color) mesh = o;
  });
  const positions = mesh.geometry.attributes.position;
  const colors = mesh.geometry.attributes.color;
  const green = new T.Color(0x39e6a0);
  const zone = featureZones(length, 0)[0];
  for (const along of [0.5, 15.5, 29.5]) {
    const expected = frame(zone.d + along, zone.x).p;
    let nearby = 0;
    for (let i = 0; i < positions.count; i++) {
      if (
        Math.abs(colors.getX(i) - green.r) < 0.001 &&
        Math.abs(colors.getY(i) - green.g) < 0.001 &&
        Math.abs(colors.getZ(i) - green.b) < 0.001 &&
        Math.hypot(
          positions.getX(i) - expected.x,
          positions.getZ(i) - expected.z,
        ) < 2
      )
        nearby++;
    }
    assert.ok(nearby >= 6, `wake geometry at ${along} m`);
  }
});

test("car anchors preserve legacy indices; only the body shrinks and bounces", () => {
  const { scene, cars, race } = fixture();
  const model = cars[0];
  assert.equal(model.userData.body, model.children[0]);
  assert.equal(model.userData.plate, model.children[3]);
  assert.equal(model.userData.shadow, model.children[4]);
  assert.equal(model.children[0].children[0].isMesh, true);
  assert.equal(model.userData.effectAnchor.parent, model);
  const visual = createRaceEffects(scene, cars);
  race.player.shrinkUntil = 23;
  visual.update(race, 0);
  assert.deepEqual(
    model.userData.body.scale.toArray(),
    Array(3).fill(BLOOM_BODY_SCALE),
  );
  assert.deepEqual(model.scale.toArray(), [1, 1, 1]);
  assert.deepEqual(model.userData.plate.scale.toArray(), [1, 1, 1]);
  assert.deepEqual(model.userData.shadow.scale.toArray(), [1.64, 2.47, 1]);
  race.time = 23;
  race.player.height = 0.02;
  race.player.lift = 14;
  visual.update(race, 0.016);
  assert.ok(model.userData.body.scale.y < 1, "takeoff compresses");
  race.time += 0.09;
  visual.update(race, 0.09);
  assert.ok(model.userData.body.scale.y > 1, "takeoff extends");
  race.time += 1.3;
  race.player.height = 0;
  visual.update(race, 1.3);
  assert.equal(model.userData.body.scale.y, 0.88);
  assert.ok(batch(scene, "wake-particles").count > 0, "landing wake spray");
  visual.update(race, 0, { reducedMotion: true });
  assert.deepEqual(model.userData.body.scale.toArray(), [1, 1, 1]);
  assert.equal(batch(scene, "wake-particles").count, 0);
  visual.dispose();
});

test("pooled item silhouettes, target warnings and weather read frozen simulation state", () => {
  const { scene, cars, race } = fixture();
  const visual = createRaceEffects(scene, cars);
  race.boost = 2;
  Object.assign(race.player, { shield: 2.2, wave: PULSE_SECONDS, ghost: 4 });
  race.peels = Array.from({ length: 12 }, (_, i) => ({
    d: 50 + i,
    x: 4,
    air: 0.4,
  }));
  race.pendingWeather = [
    {
      actorId: 0,
      targetIds: [1, 2, 3, 4, 5],
      itemId: "bloom",
      serial: 1,
      endsAt: 21.2,
    },
    { actorId: 0, targetIds: [5], itemId: "tempest", serial: 2, endsAt: 21.8 },
  ];
  freeze(race);
  visual.update(race, 0.016);
  assert.equal(batch(scene, "seed-lobes").count, 36);
  assert.equal(batch(scene, "ember-sails").count, 1);
  assert.equal(batch(scene, "reef-ribbons").count, 3);
  assert.equal(batch(scene, "mist-strips").count, 5);
  assert.equal(batch(scene, "weather-warnings").count, 5);
  assert.equal(batch(scene, "bloom-flower").count, MAX_WEATHER_VISUALS);
  assert.equal(batch(scene, "tempest-ray").count, 0);
  const particles = rootOf(scene).children.filter((o) => o.userData.particles);
  assert.ok(
    particles.reduce((n, o) => n + o.instanceMatrix.count, 0) <=
      MAX_EFFECT_PARTICLES,
  );
  const ids = rootOf(scene).children.map((o) => [
    o.geometry.uuid,
    o.material.uuid,
  ]);
  for (let i = 0; i < 120; i++) visual.update(race, 1 / 60);
  assert.deepEqual(
    rootOf(scene).children.map((o) => [o.geometry.uuid, o.material.uuid]),
    ids,
  );
  visual.dispose();
});

test("Ember Sail stays open after its protection is consumed, until boost ends", () => {
  const { scene, cars, race } = fixture();
  const visual = createRaceEffects(scene, cars);
  race.boost = race.player.shield = 2.2;
  visual.update(race, 0);
  assert.equal(batch(scene, "ember-sails").count, 1);
  race.time += 0.5;
  race.boost = 1.7;
  race.player.shield = 0;
  visual.update(race, 0.5);
  assert.equal(batch(scene, "ember-sails").count, 1);
  race.time += 1.8;
  race.boost = 0;
  visual.update(race, 1.8);
  assert.equal(batch(scene, "ember-sails").count, 0);
  visual.dispose();
});

test("weather finishes with amber roots or a locked wind ray, without retargeting", () => {
  for (const itemId of ["bloom", "tempest"]) {
    const { scene, cars, race } = fixture();
    const visual = createRaceEffects(scene, cars);
    race.pendingWeather = [
      { actorId: 0, targetIds: [5], itemId, serial: 4, endsAt: 21 },
    ];
    visual.update(race, 0);
    assert.equal(
      batch(scene, itemId === "bloom" ? "bloom-flower" : "tempest-ray").count,
      1,
    );
    race.pendingWeather = [];
    race.time = 21.05;
    // Bloom can hit a new passer; Tempest must keep its original locked ID.
    race.cars[4].shrinkUntil = itemId === "bloom" ? 23.5 : 0;
    race.cars[5].slowUntil = itemId === "tempest" ? 23 : 0;
    race.cars[5].slowRatio = 0.65;
    visual.update(race, 0.05);
    assert.equal(batch(scene, "weather-roots").count, 5);
    race.time = 24;
    visual.update(race, 3);
    assert.equal(batch(scene, "weather-roots").count, 0);
    assert.equal(batch(scene, "weather-warnings").count, 0);
    visual.dispose();
  }
});

test("Whale Wake surfaces once per lap, freezes on pause and resets for a new race", () => {
  const { scene, cars, race } = fixture();
  const visual = createRaceEffects(scene, cars);
  const start = featureZones(length, 0)[0].d;
  race.player.d = start - 91;
  visual.update(race, 0);
  assert.equal(batch(scene, "whale-wake").count, 0);
  race.player.d += 2;
  visual.update(race, 0.016);
  assert.equal(batch(scene, "whale-wake").count, 1);
  const paused = Array.from(batch(scene, "whale-wake").instanceMatrix.array);
  visual.update(race, 10);
  assert.deepEqual(
    Array.from(batch(scene, "whale-wake").instanceMatrix.array),
    paused,
  );
  race.time += 7;
  visual.update(race, 7);
  assert.equal(batch(scene, "whale-wake").count, 0);
  race.player.d += length;
  visual.update(race, 0.016);
  assert.equal(batch(scene, "whale-wake").count, 1);
  // The new world presenter supersedes legacy whale pools on all courses.
  selectCourse(1);
  const otherRace = { ...race, course: 1, length };
  const world = createSpectacles(scene);
  visual.update(otherRace, 0);
  world.update(otherRace, 0);
  assert.equal(batch(scene, "whale-wake").visible, false);
  world.dispose();
  visual.dispose();
});

test("twenty effect lifecycles have constant pools and dispose resources exactly once", () => {
  const { scene, cars, race } = fixture();
  let counts;
  for (let cycle = 0; cycle < 20; cycle++) {
    const visual = createRaceEffects(scene, cars);
    const root = rootOf(scene);
    const current = root.children.map((o) => o.instanceMatrix.count);
    if (counts) assert.deepEqual(current, counts);
    else counts = current;
    assert.ok(root.children.length <= 20, "draw call budget");
    assert.ok(
      root.children.reduce(
        (n, o) =>
          n +
          (o.material.transparent &&
          o.material.side === T.DoubleSide &&
          !o.material.forceSinglePass
            ? 2
            : 1),
        0,
      ) <= 20,
      "include transparent back-face passes in the budget",
    );
    const resources = new Set();
    root.traverse((o) => {
      if (o.geometry) resources.add(o.geometry);
      if (o.material) resources.add(o.material);
    });
    const releases = new Map();
    for (const resource of resources)
      resource.addEventListener("dispose", () =>
        releases.set(resource, (releases.get(resource) || 0) + 1),
      );
    visual.update(race, 0.016);
    visual.dispose();
    visual.dispose();
    visual.update(race, 0.016);
    assert.equal(scene.children.length, cars.length);
    assert.equal(root.children.length, 0);
    assert.equal(releases.size, resources.size);
    assert.ok([...releases.values()].every((count) => count === 1));
  }
});

test("seed patches mark the locked landing site and the player's sail leaves its roof visible", () => {
  const { scene, cars, race } = fixture();
  const visual = createRaceEffects(scene, cars);
  race.peels = [
    { d: 10, x: 0, landingD: 50, landingX: 4, air: 0.4, locked: true },
  ];
  race.boost = race.player.shield = 2;
  visual.update(race, 0);
  const matrix = new T.Matrix4(),
    position = new T.Vector3(),
    scale = new T.Vector3(),
    rotation = new T.Quaternion();
  batch(scene, "seed-patches").getMatrixAt(0, matrix);
  position.setFromMatrixPosition(matrix);
  const landing = frame(50, 4).p;
  assert.ok(Math.hypot(position.x - landing.x, position.z - landing.z) < 0.001);
  batch(scene, "ember-sails").getMatrixAt(0, matrix);
  matrix.decompose(position, rotation, scale);
  assert.ok(scale.y <= 0.4);
  assert.ok(
    position.y + 3.6 * scale.y < 2.1,
    "sail stays below the roof sightline",
  );
  visual.dispose();
});

test("landmark dimensions share exact physics zones and full-car safe lanes", () => {
  for (let course = 1; course < 4; course++) {
    selectCourse(course);
    const feature = featuresForCourse(length, course)[0];
    const zones = featureZones(length, course);
    assert.equal(feature.progress, [0.55, 0.45, 0.6, 0.65][course]);
    assert.equal(feature.zone.span, [30, 8, 40, 35][course]);
    for (const zone of zones) {
      assert.ok(zone.d > 0 && zone.d + zone.span < length);
      assert.ok(Math.abs(zone.x) + zone.width / 2 <= 7);
      assert.ok(Math.abs(zone.x - feature.safeX) - zone.width / 2 >= 1.4);
      assert.equal(zone.featureId, feature.id);
    }
    if (course === 1) assert.equal(feature.zone.width, 5.5);
    if (course === 2)
      assert.deepEqual(
        zones.map((z) => z.x),
        [-4.6, 4.6],
      );
    if (course === 3) {
      assert.equal(feature.zone.width, 5);
      assert.ok(feature.zone.x < 0);
    }
  }
});

// World presentation must remain independently disposable and simulation-read-only.
const { createSpectacles } = await import("../src/spectacles.js");
const { features } = await import("../src/terrain.mjs");
const { featureStarPositions, orchestraMotifs } =
  await import("../src/course-features.mjs");

test("every landmark keeps its declared safe lane free of conflicting terrain", () => {
  for (let course = 0; course < 4; course++) {
    selectCourse(course);
    const feature = featuresForCourse(length, course)[0];
    for (
      let d = feature.zone.d;
      d <= feature.zone.d + feature.zone.span;
      d += 0.25
    ) {
      assert.ok(
        !features(length, course).some(
          (z) =>
            d >= z.d &&
            d <= z.d + z.span &&
            Math.abs(feature.safeX - z.x) <= z.width / 2,
        ),
      );
    }
  }
  const stars = featureStarPositions(1000, 3);
  assert.equal(stars.length, 7);
  assert.ok(stars.every((p) => p.d >= 650 && p.d <= 685 && p.x === -4.2));
  assert.deepEqual(featureStarPositions(1000, 0), []);
});

test("all four world pools remain stable, freeze on pause, reduce motion, and dispose once", () => {
  for (let course = 0; course < 4; course++) {
    const { scene, race } = fixture();
    selectCourse(course);
    race.course = course;
    race.length = length;
    race.player.d = featuresForCourse(length, course)[0].zone.d;
    const show = createSpectacles(scene);
    const root = scene.getObjectByName("world-spectacles");
    const resources = new Set();
    let draws = 0;
    root.traverse((o) => {
      if (o.geometry) resources.add(o.geometry);
      if (o.material) resources.add(o.material);
      if (o.isMesh) draws++;
    });
    assert.ok(draws <= 25, `course ${course}: ${draws} world draws`);
    show.update(race, 0);
    race.time += 1.5;
    show.update(race, 1.5);
    const states = () =>
      root.children
        .filter((o) => o.isInstancedMesh)
        .map((o) => Array.from(o.instanceMatrix.array));
    const paused = states();
    show.update(race, 10);
    assert.deepEqual(states(), paused);
    freeze(race);
    for (let i = 0; i < 60; i++) show.update(race, 1 / 60);
    const ids = root.children.map((o) => [o.geometry?.uuid, o.material?.uuid]);
    show.update(race, 0, { gentleEffects: true });
    const gentle = states();
    show.update(race, 0, { reducedMotion: true });
    assert.deepEqual(states(), gentle);
    assert.deepEqual(
      root.children.map((o) => [o.geometry?.uuid, o.material?.uuid]),
      ids,
    );
    const releases = new Map();
    resources.forEach((r) =>
      r.addEventListener("dispose", () =>
        releases.set(r, (releases.get(r) || 0) + 1),
      ),
    );
    show.dispose();
    show.dispose();
    show.update(race, 0);
    assert.equal(root.parent, null);
    assert.equal(root.children.length, 0);
    assert.equal(releases.size, resources.size);
    assert.ok([...releases.values()].every((n) => n === 1));
  }
});

test("orchestra plays lane motifs once per cell and obeys racing-time cooldown", () => {
  const { scene, race } = fixture();
  selectCourse(2);
  race.course = 2;
  race.length = length;
  const notes = [];
  const show = createSpectacles(scene, {
    audio: { note: (hz, options) => notes.push([hz, options]) },
  });
  const d = featuresForCourse(length, 2)[0].zone.d;
  race.player.d = d + 1;
  race.player.x = -4.6;
  show.update(race, 0);
  assert.deepEqual(
    notes.map((n) => n[0]),
    orchestraMotifs[0],
  );
  for (let i = 0; i < 20; i++) show.update(race, 1);
  assert.equal(notes.length, 3);
  race.player.x = 0;
  race.time += 0.4;
  show.update(race, 0);
  assert.equal(notes.length, 3);
  race.player.d += 10;
  race.time += 0.5;
  show.update(race, 0);
  assert.deepEqual(
    notes.slice(3).map((n) => n[0]),
    orchestraMotifs[1],
  );
  race.player.d += 10;
  race.player.x = 4.6;
  race.time += 0.9;
  show.update(race, 0);
  assert.deepEqual(
    notes.slice(6).map((n) => n[0]),
    orchestraMotifs[2],
  );
  assert.ok(notes.every((n) => n[1].gain <= 0.035));
  show.dispose();
});

test("new whale breaches once per lap, retains its quiet silhouette, and resets on retry", () => {
  const { scene, race } = fixture();
  const show = createSpectacles(scene);
  const whale = scene.getObjectByName("breaching-whale"),
    spray = scene.getObjectByName("whale-spout");
  const d = featuresForCourse(length, 0)[0].zone.d;
  race.player.d = d - 91;
  show.update(race, 0);
  assert.equal(whale.count, 0);
  race.player.d += 2;
  show.update(race, 0);
  assert.equal(whale.count, 1);
  race.time += 1.5;
  show.update(race, 0);
  assert.equal(spray.count, 40);
  show.update(race, 0, { gentleEffects: true });
  assert.equal(spray.count, 10);
  assert.equal(whale.count, 1);
  race.time += 7;
  show.update(race, 0);
  assert.equal(whale.count, 0);
  race.player.d += length;
  show.update(race, 0);
  assert.equal(whale.count, 1);
  race.time = 0;
  show.update(race, 0);
  assert.equal(whale.count, 1);
  show.dispose();
});

const { Race } = await import("../src/race.mjs");
const { surface } = await import("../src/terrain.mjs");
test("landmark terrain uses the existing jump, boost and ice mechanics", () => {
  for (let course = 1; course < 4; course++) {
    selectCourse(course);
    const feature = featuresForCourse(length, course)[0];
    const race = new Race(
      length,
      () => {},
      -1.2,
      () => 0,
      course,
    );
    Object.assign(race.player, {
      d: feature.zone.d + 1,
      x: feature.zone.x,
      v: 28,
    });
    surface(race, race.player, 0);
    assert.equal(race.player.zone, feature.zone.type);
    if (course === 1) assert.equal(race.player.lift, 12);
    if (course === 2) assert.equal(race.boost, 1.15);
    Object.assign(race.player, { x: feature.safeX, height: 0, lift: 0 });
    race.boost = 0;
    surface(race, race.player, 0);
    assert.equal(race.player.zone, "");
    assert.equal(race.player.height, 0);
    assert.equal(race.boost, 0);
  }
});

test("track-card previews place their pools without reading an old course race", () => {
  const { scene, race } = fixture();
  selectCourse(3);
  const show = createSpectacles(scene),
    root = scene.getObjectByName("world-spectacles");
  const snow = root.getObjectByName("soft-snowfall");
  assert.equal(snow.count, 12);
  const before = Array.from(snow.instanceMatrix.array);
  show.update(race, 1, { gentleEffects: true });
  assert.equal(root.visible, true);
  assert.deepEqual(Array.from(snow.instanceMatrix.array), before);
  show.dispose();
});

test("quality thins ambient life and kart spray without losing landmarks or compounding", () => {
  const { scene, cars, race } = fixture();
  race.boost = 2;
  race.charge = 0.8;
  const effects = createRaceEffects(scene, cars),
    show = createSpectacles(scene);
  effects.update(race, 0, { particleScale: 1 });
  show.update(race, 0, { particleScale: 1 });
  const wake = scene.getObjectByName("wake-particles");
  const stars = scene.getObjectByName("dizzy-and-drift-stars");
  const clouds = scene.getObjectByName("drifting-clouds");
  const full = [wake.count, stars.count, clouds.count];
  effects.update(race, 0, { particleScale: 0.25 });
  show.update(race, 0, { particleScale: 0.25 });
  assert.ok(wake.count < full[0]);
  assert.ok(stars.count < full[1]);
  assert.ok(clouds.count < full[2]);
  const low = clouds.count;
  for (let i = 0; i < 20; i++) show.update(race, 0, { particleScale: 0.25 });
  assert.equal(clouds.count, low);
  assert.equal(
    scene.getObjectByName("flapping-wings").count,
    scene.getObjectByName("seabirds").count * 2,
  );
  selectCourse(1);
  const canyon = new T.Scene(),
    canyonShow = createSpectacles(canyon);
  canyonShow.update(null, 0, { particleScale: 0.25 });
  assert.equal(
    canyon.getObjectByName("flapping-wings").count,
    canyon.getObjectByName("canyon-hawks").count * 2,
  );
  canyonShow.dispose();
  show.update(race, 0, { particleScale: 1 });
  assert.equal(clouds.count, full[2]);
  assert.ok(scene.getObjectByName("tide-fins").count > 0);
  effects.dispose();
  show.dispose();
});

const { rampsForCourse, rampProfiles } =
  await import("../src/course-features.mjs");

test("mega ramps have a level straight 100 m flight and full-car landing/bypass lanes", (t) => {
  const tricks = new Set();
  for (let c = 0; c < 4; c++) {
    selectCourse(c);
    const ramps = rampsForCourse(length, c);
    assert.equal(ramps.length, 1);
    const r = ramps[0];
    assert.equal(r.kind, "ramp");
    assert.ok(featuresForCourse(length, c).some((f) => f.id === r.id));
    assert.ok(Object.isFrozen(rampProfiles[c]));
    assert.equal(r.launchSpeed, 23);
    assert.equal(r.minEntrySpeed, 18);
    assert.equal(r.landingBoostSeconds, 0.65);
    tricks.add(r.trick);
    assert.ok(r.d > r.span && r.d + 100 < length);
    assert.ok(Math.abs(r.x) + r.width / 2 <= 7);
    assert.ok(Math.abs(r.safeX) + 1.4 <= 7);
    assert.ok(Math.abs(r.safeX - r.x) - r.width / 2 >= 1.4);
    assert.ok(Math.abs(r.x) + r.landingWidth / 2 <= 7);
    assert.ok(r.archD > r.d + 70 && r.archD < r.d + 100);
    const start = frame(r.d, r.x).p,
      end = frame(r.d + 100, r.x).p;
    let curvature = 0,
      low = Infinity,
      high = -Infinity,
      deviation = 0;
    const direction = end.clone().sub(start).normalize();
    for (let d = r.d; d <= r.d + 100; d += 0.25) {
      const p = frame(d, r.x).p,
        a = frame(d - 0.5).yaw,
        b = frame(d + 0.5).yaw;
      curvature = Math.max(
        curvature,
        Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))),
      );
      low = Math.min(low, p.y);
      high = Math.max(high, p.y);
      const delta = p.clone().sub(start);
      deviation = Math.max(
        deviation,
        delta.addScaledVector(direction, -delta.dot(direction)).length(),
      );
      assert.ok(Number.isFinite(frame(d, r.safeX).p.y));
    }
    assert.ok(curvature < 0.001, `course ${c}: curvature ${curvature}`);
    assert.ok(high - low < 0.2, `course ${c}: elevation ${high - low}`);
    assert.ok(deviation < 0.15, `course ${c}: corridor deviation ${deviation}`);
    const old = featuresForCourse(length, c)[0];
    assert.ok(
      r.d + 110 < old.zone.d - old.trigger.approach ||
        r.d - r.span - 20 > old.zone.d + old.zone.span + 35,
    );
    t.diagnostic(
      `${c}: max curvature ${curvature.toExponential(3)} rad/m; elevation change ${(high - low).toFixed(6)} m`,
    );
  }
  assert.equal(tricks.size, 3);
});

test("mega ramp lip, landing and rings agree with their rendered vertices within 2 cm", () => {
  for (let c = 0; c < 4; c++) {
    selectCourse(c);
    const scene = new T.Scene(),
      show = createSpectacles(scene);
    const r = rampsForCourse(length, c)[0];
    const deck = scene.getObjectByName("mega-ramp-deck");
    assert.ok(deck);
    const positions = deck.geometry.attributes.position;
    for (const point of deck.userData.samples) {
      const expected = frame(point.d, point.x).p;
      expected.y += point.h;
      const actual = new T.Vector3().fromBufferAttribute(
        positions,
        point.vertex,
      );
      assert.ok(actual.distanceTo(expected) < 0.02, `${c} / ${point.part}`);
    }
    assert.ok(
      deck.userData.samples.some((s) => s.d === r.d && s.part === "lip"),
    );
    assert.ok(
      deck.userData.samples.some(
        (s) => s.d === r.landingD && s.part === "landing",
      ),
    );
    const rings = scene.getObjectByName("mega-flight-rings"),
      matrix = new T.Matrix4(),
      p = new T.Vector3();
    assert.equal(rings.count, r.ringDistances.length);
    r.ringDistances.forEach((distance, i) => {
      rings.getMatrixAt(i, matrix);
      p.setFromMatrixPosition(matrix);
      const expected = frame(r.d + distance, r.x).p,
        time = distance / 35;
      expected.y +=
        1.1 +
        rampVisualLift(r, r.d + distance, r.x) +
        r.launchSpeed * time -
        10.5 * time * time;
      assert.ok(p.distanceTo(expected) < 0.02);
    });
    const arch = scene.getObjectByName("mega-foam-arch");
    assert.equal(arch.userData.featureId, r.id);
    assert.equal(arch.userData.d, r.archD);
    show.dispose();
  }
});

test("foam arch yields debris to C, stays broken for its lap and restores on retry", () => {
  const { scene, race } = fixture(),
    show = createSpectacles(scene),
    ramp = rampsForCourse(length, 0)[0],
    foam = scene.getObjectByName("mega-foam-arch"),
    crest = scene.getObjectByName("mega-arch-star");
  race.player.d = ramp.archD;
  show.update(race, 0);
  const intact = Array.from(foam.instanceMatrix.array);
  show.update(race, 10);
  assert.deepEqual(
    Array.from(foam.instanceMatrix.array),
    intact,
    "pause holds wobble",
  );
  show.notify("archBroken", { actorId: 0, featureId: "wrong-course" }, race);
  show.update(race, 0);
  assert.equal(foam.count, 14);
  assert.equal(crest.visible, true);
  show.notify("archBroken", { actorId: 0, featureId: ramp.id }, race);
  show.update(race, 0);
  assert.equal(
    foam.count,
    0,
    "intact arch vanishes immediately; C alone bursts",
  );
  assert.equal(crest.visible, false);
  race.time += 5.1;
  show.notify("archBroken", { actorId: 0, featureId: ramp.id }, race);
  show.update(race, 5.1);
  assert.equal(foam.count, 0, "duplicate event never rebuilds a credited lap");
  assert.equal(crest.visible, false);
  race.player.d += length;
  show.update(race, 0);
  assert.equal(foam.count, 14, "next lap restores the same pool");
  assert.equal(crest.visible, true);
  show.notify("archBroken", { actorId: 0, featureId: ramp.id }, race);
  show.update(race, 0, { gentleEffects: true });
  assert.equal(foam.count, 0);
  show.update(race, 0, { reducedMotion: true });
  assert.equal(foam.count, 0);
  race.time = 0;
  show.update(race, 0);
  assert.equal(foam.count, 14, "retry resets lap credits");
  assert.equal(crest.visible, true);
  assert.equal(foam.instanceMatrix.count, 14);
  show.dispose();
});

test("integrated giant arch has one intact renderer and one lap-credited debris burst", () => {
  const { scene, race, cars } = fixture();
  const show = createSpectacles(scene);
  const effects = createRaceEffects(scene, cars, { archDebrisOnly: true });
  const ramp = rampsForCourse(length, 0)[0];
  const intact = scene.getObjectByName("mega-foam-arch");
  const chunks = scene.getObjectByName("breakaway-foam");
  const crest = scene.getObjectByName("mega-arch-star");
  race.player.d = ramp.archD;
  const update = (prefs = {}) => {
    effects.update(race, 0, prefs);
    show.update(race, 0, prefs);
  };
  const smash = (actorId = 0) => {
    const payload = { actorId, featureId: ramp.id };
    effects.handleEvent("archBroken", payload, race);
    show.notify("archBroken", payload, race);
  };
  update();
  assert.equal(intact.count, 14);
  assert.equal(chunks.count, 0, "C never draws a second intact arch");
  smash();
  race.time += 0.15;
  update();
  assert.equal(intact.count, 0);
  assert.equal(crest.visible, false);
  assert.equal(chunks.count, 24);
  const burst = chunks.instanceMatrix.array.slice();
  const matrix = new T.Matrix4();
  chunks.getMatrixAt(14, matrix);
  assert.ok(
    matrix.elements[13] - frame(ramp.archD, ramp.x).p.y > 8.5,
    "debris starts at the giant lintel, not the old low arch",
  );
  smash(1);
  update();
  assert.deepEqual(
    chunks.instanceMatrix.array,
    burst,
    "pause and duplicate events hold one burst",
  );
  race.time += 5.1;
  update();
  assert.equal(intact.count, 0);
  assert.equal(chunks.count, 0);
  race.player.d += length;
  update();
  assert.equal(intact.count, 14);
  assert.equal(chunks.count, 0);
  smash();
  update({ gentleEffects: true });
  assert.equal(intact.count, 0);
  assert.equal(
    chunks.count,
    0,
    "Gentle has the same break with no flying foam",
  );
  race.time = 0;
  update();
  assert.equal(intact.count, 14);
  assert.equal(chunks.count, 0);
  effects.dispose();
  show.dispose();
});

test("corridor filtering removes incidental hazards without losing legacy landmarks or off-road shortcuts", () => {
  for (let c = 0; c < 4; c++) {
    selectCourse(c);
    const ramp = rampsForCourse(length, c)[0],
      original = features(length, c);
    const filtered = clearRampCorridors(original, length, c);
    assert.ok(filtered.some((z) => z.featureId === courseFeatures[c].id));
    assert.equal(
      filtered.filter((z) => z.type === "cut").length,
      original.filter((z) => z.type === "cut").length,
    );
    for (let d = ramp.d - ramp.span; d < ramp.d + 100; d += 0.5)
      assert.ok(
        !filtered.some(
          (z) => z.type !== "cut" && d >= z.d && d <= z.d + z.span,
        ),
      );
    assert.deepEqual(filtered, clearRampCorridors(filtered, length, c));
  }
});
const { clearRampCorridors } = await import("../src/course-features.mjs");

const { rampDeckHeight, rampVisualLift } =
  await import("../src/course-features.mjs");
const { place } = await import("../src/world.js");
test("visual kicker lifts only car models along a curved 3.6 m deck without moving the road or locked triggers", () => {
  const distances = [106.65, 721.94, 705.26, 840.85];
  for (let c = 0; c < 4; c++) {
    selectCourse(c);
    const r = rampsForCourse(length, c)[0];
    assert.ok(Math.abs(r.d - distances[c]) < 1e-7);
    assert.deepEqual([r.span, r.x, r.width, r.launchSpeed], [8, -3.5, 5.5, 23]);
    assert.equal(r.lipHeight, 3.6);
    const model = new T.Group(),
      prop = new T.Group();
    model.userData.body = new T.Group();
    let last = 0;
    for (let d = r.d - r.span; d <= r.d; d += 0.25) {
      const height = rampDeckHeight(r, d);
      assert.ok(height >= last);
      last = height;
      const road = frame(d, r.x).p;
      place(model, d, r.x, 0.025);
      place(prop, d, r.x, 0.025);
      assert.ok(Math.abs(model.position.y - road.y - 0.025 - height) < 1e-8);
      assert.ok(Math.abs(prop.position.y - road.y - 0.025) < 1e-8);
      assert.equal(rampVisualLift(r, d, r.safeX), 0);
    }
    assert.ok(
      rampDeckHeight(r, r.d - 4) < r.lipHeight * 0.3,
      "concave kicker, not a flat incline",
    );
    assert.ok(
      Math.abs(
        rampVisualLift(r, r.d - 0.001, r.x) -
          rampVisualLift(r, r.d + 0.001, r.x),
      ) < 0.002,
    );
    assert.equal(
      rampVisualLift(r, r.d + 32, r.x),
      0,
      "visual offset rejoins the original flight",
    );
    assert.equal(
      rampVisualLift(r, r.d + 82, r.x),
      0,
      "landing physics and pose stay aligned",
    );
  }
});

test("mega silhouettes keep large rings, a toy arch over six metres, and one pooled light/arc batch", () => {
  selectCourse(0);
  const { scene, race } = fixture(),
    show = createSpectacles(scene);
  const foam = scene.getObjectByName("mega-foam-arch"),
    rings = scene.getObjectByName("mega-flight-rings"),
    star = scene.getObjectByName("mega-arch-star"),
    guides = scene.getObjectByName("mega-launch-guides");
  assert.ok(star && guides);
  rings.geometry.computeBoundingBox();
  assert.ok(rings.geometry.boundingBox.max.x >= 6.1);
  const matrix = new T.Matrix4(),
    p = new T.Vector3();
  let top = 0;
  for (let i = 0; i < foam.count; i++) {
    foam.getMatrixAt(i, matrix);
    p.setFromMatrixPosition(matrix);
    top = Math.max(top, p.y);
  }
  const r = rampsForCourse(length, 0)[0];
  assert.ok(top - frame(r.archD, r.x).p.y >= 7.5);
  race.player.d = r.d - 40;
  show.update(race, 0);
  const fade = guides.geometry.getAttribute("instanceFade");
  const approach = fade.getX(0);
  const ringFade = rings.geometry.getAttribute("instanceFade");
  assert.deepEqual(Array.from(ringFade.array), [1, 1, 1]);
  race.player.d = r.d + 20;
  race.player.height = 10;
  race.time += 0.5;
  show.update(race, 0.5);
  assert.ok(fade.getX(0) < approach * 0.3, "arc fades while flying");
  race.player.d = r.d + 32;
  show.update(race, 0);
  assert.deepEqual(
    Array.from(ringFade.array),
    [0, 1, 1],
    "passed ring cannot cover the car or road beside the chase camera",
  );
  show.update(race, 0, { gentleEffects: true });
  const calm = Array.from(fade.array),
    still = Array.from(foam.instanceMatrix.array);
  race.time += 2;
  show.update(race, 2, { gentleEffects: true });
  assert.deepEqual(Array.from(fade.array), calm);
  assert.deepEqual(Array.from(foam.instanceMatrix.array), still);
  show.dispose();
});
