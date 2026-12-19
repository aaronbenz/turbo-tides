// Drive via the same keyboard events as a player, reading only the path
// and the arrow drawn on the minimap, plus the key guide to reconcile held
// input after countdown/pause resets. Never loaded by the shipped game.
export function installWheel() {
  let route = [],
    x,
    z,
    heading,
    key = "";
  const line = Path2D.prototype.lineTo;
  Path2D.prototype.lineTo = function (a, b) {
    if (this !== window.routePath) {
      window.routePath = this;
      route = [];
    }
    route.push([a, b]);
    return line.call(this, a, b);
  };
  const proto = CanvasRenderingContext2D.prototype;
  const translate = proto.translate,
    rotate = proto.rotate;
  proto.translate = function (a, b) {
    if (this.canvas.id === "map") {
      x = a;
      z = b;
    }
    return translate.call(this, a, b);
  };
  proto.rotate = function (a) {
    if (this.canvas.id === "map") {
      heading = -a;
      window.dial = { heading, x, z };
      if (window.drive && route.length >= 200) {
        let closest = 0,
          distance = Infinity;
        route.forEach(([u, v], i) => {
          const d = Math.hypot(x - u, z - v);
          if (d < distance) {
            closest = i;
            distance = d;
          }
        });
        const [tx, tz] = route[(closest + 3) % 200];
        const error = Math.sin(heading - Math.atan2(x - tx, z - tz));
        const next =
          Math.abs(error) < 0.045 ? "" : error > 0 ? "ArrowRight" : "ArrowLeft";
        const cap =
          next &&
          document.querySelector(
            '#keyGuide [data-action="' +
              (next === "ArrowLeft" ? "left" : "right") +
              '"]',
          );
        const lostPress = !!(cap && !cap.classList.contains("held"));
        window.wheelState = { key, next, error, closest, distance, lostPress };
        // The game clears its input at a new countdown and at pause/blur. Our
        // cached direction is only a request; the guide reflects actual input.
        if (next !== key || (next && lostPress)) {
          if (key)
            window.dispatchEvent(new KeyboardEvent("keyup", { code: key }));
          if (next)
            window.dispatchEvent(new KeyboardEvent("keydown", { code: next }));
          key = next;
          window.turns = (window.turns || 0) + 1;
        }
      }
    }
    return rotate.call(this, a);
  };
}
