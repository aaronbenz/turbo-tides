import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createCarAnimator } from "../src/car-anim.js";
import { createRaceEffects } from "../src/race-effects.js";
import { length, selectCourse } from "../src/world.js";

function fixture(world = false) {
  selectCourse(0);
  const scene = new T.Scene();
  const models = Array.from({ length: 6 }, () => {
    const model = new T.Group();
    model.userData.body = new T.Group();
    model.add(model.userData.body);
    scene.add(model);
    return model;
  });
  const cars = models.map((_, id) => ({
    id,
    d: 150 + id * 5,
    x: 0,
    v: 35,
    height: 0,
    lift: 0,
    finish: null,
    driftTier: 0,
    drifting: false,
    turn: 0.3,
    trick: null,
    shrinkUntil: 0,
    squashUntil: 0,
  }));
  const race = {
    time: 20,
    length,
    course: 0,
    cars,
    player: cars[0],
    charge: 0,
    boost: 0,
    peels: [],
    pendingWeather: [],
    rng() {
      throw Error("Cosmetics must not consume simulation randomness");
    },
  };
  const features = [
    {
      id: "foam-leap",
      kind: "ramp",
      d: 100,
      span: 8,
      x: -2,
      width: 6,
      launchSpeed: 23,
      archD: 174,
    },
  ];
  const effects = world
    ? createRaceEffects(scene, models, { features })
    : createCarAnimator(scene, models);
  effects.update(race, 0);
  return {
    scene,
    models,
    race,
    effects,
    body: models[0].userData.body,
    pool: (name) => scene.getObjectByName(name),
  };
}

for (const id of ["star-roll", "nose-wiggle", "wheel-fan"])
  test(`${id} uses the authored flight clock, settles before touchdown and leaves roots alone`, () => {
    const f = fixture();
    f.race.player.trick = { id, startedAt: 20, endsAt: 22.2 };
    f.race.player.height = 0.02;
    f.effects.update(f.race, 0);
    assert.ok(f.body.scale.y < 1, "takeoff anticipation");
    f.race.time = 21.1;
    f.race.player.height = 12.6;
    f.effects.update(f.race, 0);
    const apex = f.body.quaternion.clone();
    assert.ok(apex.angleTo(new T.Quaternion()) > 0.15, "readable apex pose");
    assert.deepEqual(f.models[0].position.toArray(), [0, 0, 0]);
    f.race.time = 22.19;
    f.effects.update(f.race, 0);
    assert.ok(
      f.body.quaternion.angleTo(new T.Quaternion()) < 0.04,
      "wheels ready before actual end of flight",
    );
    // Short and long flights reach the identical pose at half their own duration.
    f.race.player.trick = { id, startedAt: 22, endsAt: 26 };
    f.race.time = 24;
    f.effects.update(f.race, 0);
    assert.ok(apex.angleTo(f.body.quaternion) < 1e-6);
    f.effects.dispose();
  });

test("drift hops once, leans into the slide, and blue/orange/purple sparks climb", () => {
  const f = fixture();
  f.race.player.drifting = true;
  f.effects.update(f.race, 0);
  f.race.time += 0.1;
  f.effects.update(f.race, 0);
  assert.ok(f.body.position.y > 0.2);
  assert.ok(f.body.rotation.z < 0);
  let last = 0;
  for (const [tier, tint] of [
    [1, 0x39cfff],
    [2, 0xff922e],
    [3, 0xc45cff],
  ]) {
    f.race.player.driftTier = tier;
    f.race.time += 0.4;
    f.effects.update(f.race, 0);
    const stars = f.pool("dizzy-and-drift-stars");
    assert.ok(stars.count > last, "each tier pours more sparks");
    last = stars.count;
    const color = new T.Color();
    stars.getColorAt(0, color);
    const expected = new T.Color(tint);
    assert.ok(
      Math.abs(color.r - expected.r) < 1e-5 &&
        Math.abs(color.g - expected.g) < 1e-5 &&
        Math.abs(color.b - expected.b) < 1e-5,
    );
    assert.ok(f.pool("spring-and-wind-ribbons").count > 0, "tier-up flash");
  }
  assert.equal(f.body.position.y, 0, "hop ends while drift continues");
  f.effects.dispose();
});

test("release event survives tier reset and bursts compact twin flames once", () => {
  const f = fixture(true);
  f.effects.handleEvent(
    "driftRelease",
    { actorId: 0, tier: 3, seconds: 1.6 },
    f.race,
  );
  f.race.time += 0.08;
  f.effects.update(f.race, 0);
  const flames = f.pool("speed-flames");
  assert.equal(flames.count, 4);
  const matrix = new T.Matrix4(),
    p = new T.Vector3(),
    q = new T.Quaternion(),
    s = new T.Vector3();
  flames.getMatrixAt(0, matrix);
  matrix.decompose(p, q, s);
  assert.ok(p.z + s.y / 2 < 4.3, "own flame stays below chase sightline");
  const first = flames.instanceMatrix.array.slice();
  f.effects.update(f.race, 99, { paused: true });
  assert.deepEqual(
    flames.instanceMatrix.array,
    first,
    "race clock freezes burst",
  );
  f.race.time += 0.5;
  f.effects.update(f.race, 0);
  assert.equal(flames.count, 0);
  f.effects.dispose();
});

test("authored landing squashes hard and its shockwave stays at the impact point", () => {
  const f = fixture();
  f.race.player.trick = { id: "star-roll", startedAt: 18, endsAt: 20.2 };
  f.race.player.height = 1;
  f.effects.update(f.race, 0);
  f.race.time = 20.2;
  f.race.player.height = 0;
  f.race.player.trick = null;
  f.effects.update(f.race, 0);
  assert.ok(f.body.scale.y < 0.8);
  const m = new T.Matrix4();
  f.pool("squash-splats").getMatrixAt(0, m);
  const landing = new T.Vector3().setFromMatrixPosition(m);
  f.models[0].position.z = -8;
  f.race.time += 0.1;
  f.effects.update(f.race, 0);
  f.pool("squash-splats").getMatrixAt(0, m);
  assert.ok(
    landing.distanceTo(new T.Vector3().setFromMatrixPosition(m)) < 0.001,
  );
  f.effects.dispose();
});

test("foam arch is one <=72-slot pool, breaks once per lap and expires in 0.6 seconds", () => {
  const f = fixture(true);
  const foam = f.pool("breakaway-foam");
  assert.ok(foam.instanceMatrix.count <= 72);
  assert.equal(foam.count, 24);
  f.effects.handleEvent(
    "archBroken",
    { actorId: 0, featureId: "foam-leap" },
    f.race,
  );
  f.race.time += 0.2;
  f.effects.update(f.race, 0);
  const chunks = foam.instanceMatrix.array.slice();
  assert.equal(foam.count, 24);
  f.effects.handleEvent(
    "archBroken",
    { actorId: 1, featureId: "foam-leap" },
    f.race,
  );
  f.effects.update(f.race, 0);
  assert.deepEqual(
    foam.instanceMatrix.array,
    chunks,
    "same lap does not replay",
  );
  f.race.time += 0.4;
  f.effects.update(f.race, 0);
  assert.equal(foam.count, 0);
  f.race.player.d += length;
  f.effects.update(f.race, 0);
  assert.equal(foam.count, 24, "rebuilt next lap");
  f.effects.dispose();
});

for (const pref of ["gentleEffects", "reducedMotion"])
  test(`${pref} leaves trick physics intact and removes hop, roll, crackle, flash and flying foam`, () => {
    const f = fixture(true);
    Object.assign(f.race.player, {
      height: 12.6,
      drifting: true,
      driftTier: 3,
      trick: { id: "star-roll", startedAt: 19, endsAt: 21 },
    });
    f.effects.handleEvent(
      "archBroken",
      { actorId: 0, featureId: "foam-leap" },
      f.race,
    );
    const before = JSON.stringify(f.race);
    f.effects.update(f.race, 0, { [pref]: true });
    assert.equal(JSON.stringify(f.race), before);
    assert.equal(f.body.rotation.z, 0);
    assert.equal(f.body.position.y, 0);
    assert.equal(f.pool("breakaway-foam").count, 0);
    assert.equal(f.pool("dizzy-and-drift-stars").count, 0);
    f.effects.dispose();
  });

test("crowded effects retain buffers, never mutate frozen simulation and reset on restart", () => {
  const f = fixture(true);
  for (const c of f.race.cars)
    Object.assign(c, { drifting: true, driftTier: 3 });
  Object.assign(f.race.player, {
    height: 12.6,
    trick: { id: "wheel-fan", startedAt: 19, endsAt: 21 },
  });
  const pools = [];
  f.scene.traverse((o) => {
    if (o.isInstancedMesh) pools.push(o);
  });
  const ids = pools.map((o) => [
    o.geometry.uuid,
    o.material.uuid,
    o.instanceMatrix.array,
  ]);
  for (const c of f.race.cars) Object.freeze(c);
  Object.freeze(f.race);
  for (let i = 0; i < 300; i++) f.effects.update(f.race, 1 / 60);
  assert.deepEqual(
    pools.map((o) => [
      o.geometry.uuid,
      o.material.uuid,
      o.instanceMatrix.array,
    ]),
    ids,
  );
  for (const p of pools) assert.ok(p.count <= p.instanceMatrix.count);
  const restarted = {
    ...f.race,
    time: 0,
    cars: f.race.cars.map((c) => ({
      ...c,
      height: 0,
      trick: null,
      drifting: false,
      driftTier: 0,
    })),
  };
  restarted.player = restarted.cars[0];
  f.effects.update(restarted, 0);
  assert.equal(f.pool("speed-flames").count, 0);
  assert.equal(f.pool("squash-splats").count, 0);
  f.effects.dispose();
  f.effects.dispose();
});

test("events arriving before the first frame or after a time rewind are retained", () => {
  const f = fixture(true);
  f.race.time = 2;
  f.effects.handleEvent(
    "archBroken",
    { actorId: 0, featureId: "foam-leap" },
    f.race,
  );
  f.effects.handleEvent(
    "driftRelease",
    { actorId: 0, tier: 2, seconds: 1 },
    f.race,
  );
  f.race.time += 0.1;
  f.effects.update(f.race, 0);
  assert.equal(f.pool("speed-flames").count, 4);
  f.race.time += 0.5;
  f.effects.update(f.race, 0);
  assert.equal(f.pool("breakaway-foam").count, 0);
  const next = { ...f.race, time: 0 };
  f.effects.handleEvent(
    "archBroken",
    { actorId: 0, featureId: "foam-leap" },
    next,
  );
  next.time = 0.61;
  f.effects.update(next, 0);
  assert.equal(f.pool("breakaway-foam").count, 0);
  f.effects.dispose();
});

test("authoritative tier zero cannot turn legacy charge into an earned boost color", () => {
  const f = fixture();
  f.race.charge = 1.5;
  f.race.player.drifting = true;
  f.race.player.driftTier = 0;
  f.effects.update(f.race, 0);
  const stars = f.pool("dizzy-and-drift-stars");
  assert.equal(stars.count, 6);
  assert.equal(f.pool("spring-and-wind-ribbons").count, 0);
  f.race.player.drifting = false;
  f.effects.update(f.race, 0);
  assert.equal(f.pool("speed-flames").count, 0);
  f.effects.dispose();
});

test("car label visibility never re-enables hidden sparks or cosmetic pools", () => {
  const f = fixture();
  f.effects.dispose();
  const label = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ map: new T.Texture() }),
  );
  const spark = new T.Mesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial(),
  );
  const trail = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial(),
    4,
  );
  spark.visible = trail.visible = false;
  f.models[0].add(label, spark, trail);
  const animator = createCarAnimator(f.scene, f.models);
  f.race.player.drifting = true;
  f.race.player.driftTier = 3;
  animator.update(f.race, 0);
  assert.equal(label.visible, true);
  assert.equal(spark.visible, false);
  assert.equal(trail.visible, false);
  f.race.player.height = 12;
  animator.update(f.race, 0);
  assert.equal(label.visible, false);
  assert.equal(spark.visible, false);
  assert.equal(trail.visible, false);
  animator.dispose();
  for (const mesh of [label, spark, trail]) {
    mesh.material.map?.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

test("a drift's start hop never rolls the car onto its side", () => {
  const f = fixture();
  const p = f.race.player;
  p.drifting = true;
  p.driftHop = true;
  p.lift = 3.6;
  p.height = 0.02;
  let worst = 0;
  for (let step = 0; step <= 40; step++) {
    f.race.time = 20 + step * 0.01;
    p.height = Math.max(
      0,
      0.02 + 3.6 * step * 0.01 - 10.5 * (step * 0.01) ** 2,
    );
    if (!p.height) p.driftHop = false;
    f.effects.update(f.race, 0.01);
    worst = Math.max(worst, Math.abs(f.body.rotation.z));
  }
  assert.ok(worst < 0.3, `drift hop rolled the body ${worst.toFixed(2)} rad`);
});

test("short item hops bounce instead of half-rolling and snapping back", () => {
  const f = fixture();
  const p = f.race.player;
  p.lift = 6; // about 0.57 s in the air: too short for a full roll
  p.height = 0.02;
  let worst = 0;
  for (let step = 0; step <= 60; step++) {
    f.race.time = 20 + step * 0.01;
    const t = step * 0.01;
    p.height = Math.max(0, 0.02 + 6 * t - 10.5 * t * t);
    f.effects.update(f.race, 0.01);
    worst = Math.max(worst, Math.abs(f.body.rotation.z));
  }
  assert.ok(worst < 0.3, `short hop rolled the body ${worst.toFixed(2)} rad`);
});

test("drift yaw eases to 26 degrees into the corner and unwinds without tipping", () => {
  for (const gentleEffects of [false, true]) {
    const f = fixture();
    const p = f.race.player;
    Object.assign(p, { drifting: true, driftDirection: 1 });
    f.effects.update(f.race, 0, { gentleEffects });
    let previous = 0;
    for (let i = 0; i < 90; i++) {
      f.race.time += 1 / 120;
      f.effects.update(f.race, 1 / 120, { gentleEffects });
      assert.ok(Math.abs(f.body.rotation.y - previous) < 0.04);
      assert.ok(Math.abs(f.body.rotation.z) < 0.06);
      previous = f.body.rotation.y;
    }
    assert.ok(previous < (gentleEffects ? -0.25 : -0.45));
    p.drifting = false;
    f.race.time += 1 / 120;
    f.effects.update(f.race, 1 / 120, { gentleEffects });
    assert.ok(Math.abs(f.body.rotation.y - previous) < 0.04);
    for (let i = 0; i < 90; i++) {
      f.race.time += 1 / 120;
      f.effects.update(f.race, 1 / 120, { gentleEffects });
    }
    assert.ok(Math.abs(f.body.rotation.y) < 0.001);
    f.effects.dispose();
  }
});
