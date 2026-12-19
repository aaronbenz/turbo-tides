import test from "node:test";
import assert from "node:assert/strict";
import { Race, createRng } from "../src/race.mjs";
function grid() {
  const rng = createRng(0);
  const r = new Race(800, undefined, -1.2, undefined, 0, undefined, {
    assist: false,
    rng: () => rng() * 0.01,
  });
  const [p, b] = r.cars;
  r.cars = [p, b];
  r.zones = [];
  const box = { type: "box", d: 40, x: 0 };
  r.pickups = [box, { type: "box", d: 40, x: 4 }];
  Object.assign(b, { d: 37.5, x: 0, v: 30 });
  Object.assign(p, { d: 31, x: 0, v: 30 });
  return { r, p, b, box };
}
const tick = (r, n) => {
  for (let i = 0; i < n; i++) r.step(1 / 120, { gas: true });
};
test("a rival removes only its box, a following player misses it, then it respawns", () => {
  const { r, p, b, box } = grid();
  tick(r, 4);
  assert.ok(b.item);
  assert.ok(box.readyAt > 3 && box.readyAt < 3.1);
  assert.ok(!r.pickups[1].readyAt);
  tick(r, 40);
  assert.equal(r.item, null);
  assert.ok(p.d > 40);
  tick(r, 550);
  assert.equal(b.item, null);
  assert.equal(b.uses, 1);
  p.d = 37.5;
  p.x = 0;
  tick(r, 5);
  assert.ok(r.item);
});
test("a player gets one immediate use with no refill on the same row", () => {
  const { r, p, b } = grid();
  b.x = 5.8;
  p.d = 37.5;
  tick(r, 5);
  assert.ok(r.item);
  r.use();
  r.use();
  assert.equal(p.uses, 1);
  p.x = 4;
  tick(r, 2);
  assert.equal(r.item, null);
});
test("cars which miss every box never use a free item", () => {
  const { r, b } = grid();
  r.pickups = [];
  tick(r, 1800);
  assert.equal(b.uses, 0);
});
test("a rocket and draft stay below 43 metres per second, and braking cancels boost", () => {
  const { r, p } = grid();
  r.cars = [p];
  r.pickups = [];
  r.boost = 4;
  tick(r, 160);
  assert.ok(p.v > 35 && p.v < 43);
  r.step(0.01, { brake: true });
  assert.equal(r.boost, 0);
});
test("recovery cannot bank a free boost from a pad or a drift", () => {
  const { r, p } = grid();
  r.cars = [p];
  r.pickups = [{ type: "pad", x: p.x, d: p.d }];
  r.charge = 1;
  r.boost = 1;
  p.recover = 0.8;
  p.x = 8;
  r.pickups[0].x = 8;
  tick(r, 1);
  assert.equal(r.boost, 0);
});
test("a full slot keeps its item but can't pass an intact box to a tailgater", () => {
  const { r, b, box } = grid();
  b.item = "magnet";
  b.useAt = 20;
  tick(r, 40);
  assert.equal(b.item, "magnet");
  assert.equal(box.collector, b.id);
  assert.equal(r.item, null);
});
test("a box is available again exactly three seconds after impact", async () => {
  const { available } = await import("../src/boxes.mjs");
  const { r, box } = grid();
  tick(r, 4);
  assert.equal(available(box, box.readyAt - 0.01), false);
  assert.equal(available(box, box.readyAt), true);
});
