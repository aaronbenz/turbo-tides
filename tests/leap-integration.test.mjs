import test from "node:test";
import assert from "node:assert/strict";
import { Race } from "../src/race.mjs";
import { features } from "../src/terrain.mjs";
import { clearRampCorridors, rampsForCourse } from "../src/course-features.mjs";
import { createHighlightTracker, selectHighlight } from "../src/finish-ui.js";
import { selectCourse, length, frame, bend } from "../src/world.js";

test("each live Race uses the authored ramp and clears incidental corridor terrain", () => {
  for (let course = 0; course < 4; course++) {
    selectCourse(course);
    const race = new Race(
      length,
      undefined,
      -5.3,
      bend,
      course,
      (d) => frame(d).yaw,
    );
    assert.deepEqual(race.ramps, rampsForCourse(length, course));
    assert.deepEqual(
      race.zones,
      clearRampCorridors(features(length, course), length, course),
    );
    for (const ramp of race.ramps)
      assert.ok(
        race.zones.every(
          (zone) =>
            zone.type === "cut" ||
            zone.d >= ramp.d + ramp.corridorSpan ||
            zone.d + zone.span <= ramp.d - ramp.span - 8,
        ),
      );
  }
});

test("completed simulation tricks reach the finish tracker with the same measured metres", () => {
  selectCourse(0);
  const tracker = createHighlightTracker();
  const race = new Race(
    length,
    (type, payload) => tracker.record(type, payload),
    -5.3,
    bend,
    0,
    (d) => frame(d).yaw,
  );
  const ramp = race.ramps[0];
  race.cars = [race.player];
  race.pickups = [];
  Object.assign(race.player, {
    d: ramp.d - 3,
    x: ramp.x,
    v: 35,
    heading: frame(ramp.d).yaw,
  });
  for (let i = 0; i < 350 && !race.player.longestJumpDistance; i++) {
    race.step(1 / 120, { gas: true, autoDrift: true });
    tracker.update(race);
  }
  const stats = tracker.read();
  assert.ok(stats.longestJumpMetres > 70);
  assert.equal(stats.longestJumpMetres, race.player.longestJumpDistance);
  assert.match(selectHighlight(stats).text, /m · Longest jump!/);
});
