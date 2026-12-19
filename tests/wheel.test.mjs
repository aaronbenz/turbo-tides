import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { installWheel } from "./wheel.mjs";

function fixture() {
  const pressed = new Set(),
    events = [];
  const scope = vm.createContext({
    document: {
      querySelector(selector) {
        const code = selector.includes('"left"') ? "ArrowLeft" : "ArrowRight";
        return { classList: { contains: () => pressed.has(code) } };
      },
    },
    window: {
      drive: true,
      dispatchEvent(event) {
        events.push(event);
        if (event.type === "keydown") pressed.add(event.code);
        else if (event.type === "keyup") pressed.delete(event.code);
      },
    },
    KeyboardEvent: class {
      constructor(type, properties) {
        Object.assign(this, { type }, properties);
      }
    },
    Path2D: class {
      lineTo() {}
    },
    CanvasRenderingContext2D: class {
      constructor() {
        this.canvas = { id: "map" };
      }
      translate() {}
      rotate() {}
    },
  });
  vm.runInContext(
    `(${installWheel.toString()})();var canvas=new CanvasRenderingContext2D();`,
    scope,
  );
  const route = () =>
    vm.runInContext(
      "var path=new Path2D();for(var i=0;i<200;i++)path.lineTo(0,-i);",
      scope,
    );
  const draw = () =>
    vm.runInContext("canvas.translate(0,0);canvas.rotate(0.3);", scope);
  return { pressed, events, route, draw };
}

test("the minimap driver re-presses the same steering direction after a course change clears game input", () => {
  const f = fixture();
  f.route();
  f.draw();
  assert.ok(f.pressed.has("ArrowLeft"));
  // start() builds the new route, then clears held keys for its countdown.
  f.route();
  f.pressed.clear();
  f.draw();
  assert.ok(
    f.pressed.has("ArrowLeft"),
    "a cached turn from the last race is not a held key in this race",
  );
  assert.equal(
    f.events.filter((e) => e.type === "keydown" && e.code === "ArrowLeft")
      .length,
    2,
  );
});
test("an unchanged route keeps held steering without synthetic key-repeat spam", () => {
  const f = fixture();
  f.route();
  for (let i = 0; i < 30; i++) f.draw();
  assert.equal(f.events.filter((e) => e.type === "keydown").length, 1);
});

test("the driver reconciles cleared held keys even when the course and desired turn stay unchanged", () => {
  const f = fixture();
  f.route();
  f.draw();
  f.pressed.clear(); // pause/blur/new-countdown input reset
  f.draw();
  assert.ok(f.pressed.has("ArrowLeft"));
  f.draw();
  assert.equal(f.events.filter((e) => e.type === "keydown").length, 2);
});
