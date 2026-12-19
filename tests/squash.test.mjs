import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng } from "../src/race.mjs";
import { updateItemEffects } from "../src/item-effects.mjs";
import { resolve } from "../src/contact.mjs";

function fixture(seed = 20261219, victimId = 1) {
  const events = [];
  const r = new Race(
    1000,
    (type, p) => events.push({ type, ...p }),
    -1.2,
    () => 0,
    0,
    () => 0,
    { rng: createRng(seed), assist: false },
  );
  r.time = 20;
  r.zones = r.pickups = [];
  r.cars.forEach((c, i) =>
    Object.assign(c, {
      d: 100 + i * 70,
      x: 0,
      v: 30,
      think: 100,
      nextPad: Infinity,
    }),
  );
  const victim = r.cars[victimId],
    actor = r.cars[victimId ? 0 : 1];
  Object.assign(victim, { d: 105, shrinkUntil: 22.5, immune: 4.5 });
  actor.d = 105;
  return { r, victim, actor, events };
}
function at(r, t) {
  r.time = t;
  updateItemEffects(r, 0);
}

test("Bloom mini car becomes a steerable pancake for 1.8s, with a squasher boost", () => {
  const { r, victim, actor, events } = fixture();
  updateItemEffects(r, 0);
  assert.equal(victim.squashUntil, 21.8);
  assert.equal(victim.squashedBy, actor.id);
  assert.equal(victim.v, 14);
  assert.equal(victim.spin, 0);
  assert.ok(r.boost >= 0.35);
  const event = events.find((e) => e.type === "squash");
  assert.deepEqual(event.targetIds, [victim.id]);
  assert.equal(event.actorId, actor.id);
  assert.equal(event.endsAt, 21.8);
  updateItemEffects(r, 0);
  assert.equal(events.filter((e) => e.type === "squash").length, 1);
  at(r, 21.8);
  assert.equal(victim.squashUntil, 0);
  assert.equal(victim.squashedBy, null);
  assert.equal(events.filter((e) => e.type === "popUp").length, 1);
  assert.equal(events.find((e) => e.type === "popUp").actorId, victim.id);
  at(r, 21.9);
  assert.equal(events.filter((e) => e.type === "popUp").length, 1);
});

test("a real Bloom hit permits squashing through its ordinary hit immunity", () => {
  const { r, victim, actor, events } = fixture();
  victim.shrinkUntil = victim.immune = 0;
  victim.d = 125;
  actor.item = "bloom";
  r.useFor(actor.id);
  at(r, 21.2);
  assert.ok(victim.shrinkUntil > r.time && victim.immune > 0);
  actor.d = victim.d;
  updateItemEffects(r, 0);
  assert.ok(events.some((e) => e.type === "squash"));
});

for (const [key, value] of [
  ["shield", 3],
  ["ghost", 3],
  ["height", 2],
  ["parked", true],
  ["finish", 19],
]) {
  test(`${key} protects a mini car`, () => {
    const { r, victim, events } = fixture();
    victim[key] = value;
    updateItemEffects(r, 0);
    assert.equal(events.filter((e) => e.type === "squash").length, 0);
    if (key === "shield") {
      assert.equal(victim.shield, 0);
      assert.ok(victim.squashImmuneUntil >= r.time + 1);
      updateItemEffects(r, 0);
      assert.equal(events.filter((e) => e.type === "squash").length, 0);
    }
  });
}

test("phase takes precedence over consuming a shield", () => {
  const { r, victim } = fixture();
  victim.ghost = 2;
  victim.shield = 2;
  updateItemEffects(r, 0);
  assert.equal(victim.shield, 2);
});

for (const setup of [
  ({ actor }) => {
    actor.shrinkUntil = 22;
  },
  ({ actor }) => {
    actor.v = 0;
  },
  ({ actor }) => {
    actor.height = 2;
  },
  ({ actor }) => {
    actor.ghost = 2;
  },
  ({ actor }) => {
    actor.finish = 19;
  },
  ({ actor }) => {
    actor.parked = true;
  },
  ({ actor }) => {
    actor.x = 1.9;
  },
  ({ actor }) => {
    actor.d += 3.1;
  },
])
  test("squash requires a driving, grounded, full-size overlapping attacker", () => {
    const f = fixture();
    setup(f);
    updateItemEffects(f.r, 0);
    assert.equal(f.events.filter((e) => e.type === "squash").length, 0);
  });

test("physical overlap wraps at the lap seam and chooses the lowest actor ID", () => {
  const { r, victim, actor, events } = fixture();
  victim.d = 1000.2;
  actor.d = 999.4;
  Object.assign(r.cars[2], { d: 1000.2, x: 0 });
  r.cars.reverse();
  updateItemEffects(r, 0);
  assert.equal(events.find((e) => e.type === "squash").actorId, 0);
});

test("contact solver preserves the drive-over overlap and flat cars cannot pin traffic", () => {
  const { r, victim, actor } = fixture();
  resolve([actor, victim], r.length);
  assert.equal(actor.x, victim.x);
  assert.equal(actor.d, victim.d);
  updateItemEffects(r, 0);
  victim.shrinkUntil = 0;
  resolve([actor, victim], r.length);
  assert.equal(actor.x, victim.x);
});

test("rivals squash the player symmetrically, steering works, and a 6s limit survives pop-up", () => {
  const { r, victim, actor, events } = fixture(77, 0);
  updateItemEffects(r, 0);
  assert.equal(victim.squashedBy, 1);
  assert.ok(actor.jet >= 0.35);
  const oldHeading = victim.heading;
  actor.d += 40;
  for (let i = 0; i < 60; i++) r.step(1 / 120, { gas: true, steer: 1 });
  assert.notEqual(victim.heading, oldHeading);
  assert.equal(victim.spin, 0);
  assert.ok(victim.v <= 14);
  at(r, 21.8);
  victim.shrinkUntil = 30;
  actor.d = victim.d;
  actor.x = victim.x;
  at(r, 25.99);
  assert.equal(events.filter((e) => e.type === "squash").length, 1);
  at(r, 26);
  assert.equal(events.filter((e) => e.type === "squash").length, 2);
});

test("pop-up grants two seconds of squash immunity to rivals", () => {
  const { r, victim, events } = fixture();
  updateItemEffects(r, 0);
  at(r, 21.8);
  victim.shrinkUntil = 30;
  at(r, 23.79);
  assert.equal(events.filter((e) => e.type === "squash").length, 1);
  at(r, 23.8);
  assert.equal(events.filter((e) => e.type === "squash").length, 2);
});

test("pause and finish freeze squash; repeated seeded driving is deterministic", () => {
  const run = () => {
    const f = fixture(123, 0);
    updateItemEffects(f.r, 0);
    const until = f.victim.squashUntil;
    updateItemEffects(f.r, 99);
    assert.equal(f.victim.squashUntil, until);
    for (let i = 0; i < 120; i++)
      f.r.step(1 / 120, { gas: true, steer: i < 40 ? 0.3 : 0 });
    f.r.finished = true;
    at(f.r, 30);
    assert.equal(f.victim.squashUntil, until);
    return { events: f.events, x: f.victim.x, d: f.victim.d };
  };
  assert.deepEqual(run(), run());
});

// Presentation assertions complement the real chase-camera captures. Geometry
// identities and simulation snapshots catch accidental per-frame rebuilding.
import * as T from "three";
import { createCarAnimator } from "../src/car-anim.js";
function visualFixture(withPlate = false) {
  const f = fixture();
  const scene = new T.Scene();
  const models = f.r.cars.map((_, id) => {
    const model = new T.Group(),
      body = new T.Group();
    model.add(body);
    model.userData.body = body;
    if (withPlate && id === 0) {
      const plate = new T.Mesh();
      plate.position.set(0, 0.9, 2.13);
      model.add(plate);
      model.userData.plate = plate;
      const shadow = new T.Object3D(),
        anchor = new T.Object3D();
      shadow.position.y = 0.055;
      anchor.position.set(0, 1.1, 2);
      model.add(shadow, anchor);
      model.userData.shadow = shadow;
      model.userData.effectAnchor = anchor;
    }
    scene.add(model);
    return model;
  });
  const animator = createCarAnimator(scene, models);
  return { ...f, scene, models, animator };
}

test("pancake body has full width and .15 height without moving the camera root", () => {
  const f = visualFixture();
  updateItemEffects(f.r, 0);
  f.animator.update(f.r, 0);
  const body = f.models[1].userData.body;
  assert.deepEqual(body.scale.toArray(), [1.06, 0.15, 1.08]);
  assert.deepEqual(f.models[1].scale.toArray(), [1, 1, 1]);
  assert.ok(f.scene.getObjectByName("squash-splats").count > 0);
  f.animator.dispose();
  assert.deepEqual(body.scale.toArray(), [1, 1, 1]);
});

test("car animation reuses every pool and never writes simulation state or RNG", () => {
  const f = visualFixture();
  f.r.boost = 2;
  f.r.charge = 1.3;
  f.r.cars[2].spin = 0.4;
  const before = JSON.stringify(f.r.cars);
  const root = f.scene.getObjectByName("car-animation");
  const ids = root.children.map((p) => [
    p.geometry.uuid,
    p.material.uuid,
    p.instanceMatrix.array,
  ]);
  for (let i = 0; i < 180; i++)
    f.animator.update(f.r, 1 / 60, { presentationTime: i / 60 });
  assert.equal(JSON.stringify(f.r.cars), before);
  assert.deepEqual(
    root.children.map((p) => [
      p.geometry.uuid,
      p.material.uuid,
      p.instanceMatrix.array,
    ]),
    ids,
  );
  assert.equal(root.children.length, 4);
  f.animator.dispose();
  f.animator.dispose();
  assert.equal(f.scene.getObjectByName("car-animation"), undefined);
});

for (const preference of ["gentleEffects", "reducedMotion"])
  test(`${preference} keeps squash/boost/spin readable without decorative motion`, () => {
    const f = visualFixture();
    updateItemEffects(f.r, 0);
    f.r.cars[2].spin = 0.4;
    f.r.charge = 1.5;
    f.animator.update(f.r, 0, { [preference]: true });
    assert.equal(f.models[1].userData.body.scale.y, 0.15);
    assert.equal(f.models[2].userData.body.rotation.z, 0);
    assert.equal(f.scene.getObjectByName("dizzy-and-drift-stars").count, 2);
    assert.equal(f.scene.getObjectByName("squash-splats").count, 1);
    f.animator.dispose();
  });

test("grid and finish use a presentation clock that freezes on pause", () => {
  const f = visualFixture(),
    body = f.models[0].userData.body;
  f.r.player.v = 0;
  f.animator.update(f.r, 0, { presentationTime: 10 });
  const idle = body.position.y;
  f.animator.update(f.r, 0, { presentationTime: 10.05 });
  assert.notEqual(body.position.y, idle);
  f.r.player.finish = 20;
  f.animator.update(f.r, 0, { presentationTime: 11 });
  f.animator.update(f.r, 0, { presentationTime: 11.2 });
  assert.ok(body.position.y > 0.5);
  const pose = [body.position.y, body.rotation.y];
  f.animator.update(f.r, 0, { presentationTime: 40, paused: true });
  assert.deepEqual([body.position.y, body.rotation.y], pose);
  f.animator.dispose();
});

test("the rear plate follows body hops, flips, tumble, squash and recovery without moving world anchors", () => {
  const f = visualFixture(true),
    model = f.models[0];
  const { body, plate, shadow, effectAnchor } = model.userData;
  const home = plate.position.clone(),
    shadowHome = shadow.position.clone();
  const anchorHome = effectAnchor.position.clone();
  const assertAttached = () => {
    f.animator.update(f.r, 0);
    body.updateMatrix();
    const expected = home.clone().applyMatrix4(body.matrix);
    assert.ok(plate.position.distanceTo(expected) < 1e-9);
    assert.ok(plate.quaternion.angleTo(body.quaternion) < 1e-7);
    assert.equal(plate.visible, true);
    assert.equal(plate.parent, model);
    assert.deepEqual(plate.scale.toArray(), [1, 1, 1]);
    assert.deepEqual(model.position.toArray(), [0, 0, 0]);
    assert.deepEqual(model.rotation.toArray().slice(0, 3), [0, 0, 0]);
    assert.deepEqual(model.scale.toArray(), [1, 1, 1]);
    assert.deepEqual(shadow.position, shadowHome);
    assert.deepEqual(effectAnchor.position, anchorHome);
  };
  f.victim.squashedBy = 0;
  f.victim.squashUntil = 21.8;
  f.r.time = 20.12;
  assertAttached();
  assert.ok(plate.position.y > home.y + 0.5, "plate rises with the squasher");
  f.r.player.height = 3;
  assertAttached();
  f.r.time += 0.5;
  assertAttached();
  f.r.player.height = 0;
  f.r.player.spin = 0.35;
  assertAttached();
  f.r.player.spin = 0;
  f.r.player.squashUntil = f.r.time + 1.8;
  assertAttached();
  assert.ok(plate.position.y < 0.2, "plate sits on the pancake body");
  f.r.player.squashUntil = 0;
  assertAttached();
  f.r.time += 0.08;
  assertAttached();
  f.animator.dispose();
  assert.deepEqual(plate.position, home);
  assert.deepEqual(plate.quaternion.toArray(), [0, 0, 0, 1]);
});
