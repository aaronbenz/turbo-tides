import { SQUASH_SPEED_CAP } from "./item-spec.mjs";

// Distances are in metres along and across the road. Use the shortest
// signed gap so a lapped car still has a solid bumper.
export function gap(a, b, length) {
  const d = b.d - a.d;
  return d - length * Math.round(d / length);
}
export function rail(c) {
  if (Math.abs(c.x) <= 11.15) return;
  const side = Math.sign(c.x);
  c.x = side * 11.15;
  if (side * c.vx > 0) {
    if (Math.abs(c.vx) > 5) {
      c.v *= 0.96;
      c.hit = 0.16;
    }
    c.vx *= -0.32;
  }
}
export function resolve(cars, length) {
  // A sideways spinning car occupies nearly its full length across the lane.
  for (const c of cars) {
    if (c.squashUntil > 0) c.v = Math.min(c.v, SQUASH_SPEED_CAP);
    c.turn =
      c.yaw + (c.spin ? (Math.PI * 2 * c.spin) / (c.spinDuration || 1) : 0);
    c.halfWidth = c.spin
      ? 1.42 + 0.98 * Math.abs(Math.sin(c.turn))
      : 1.42 + Math.abs(Math.sin(c.yaw)) * 0.98;
  }
  // Re-solve contacts after the rails and adjacent cars push back.
  for (let iter = 0; iter < 5; iter++)
    for (let i = 1; i < cars.length; i++)
      for (let j = 0; j < i; j++) {
        const a = cars[j],
          b = cars[i],
          dx = b.x - a.x,
          dz = gap(a, b, length);
        if (
          ((a.parked || b.parked) && Math.abs(a.d - b.d) > length / 2) ||
          a.ghost ||
          b.ghost ||
          // Miniature cars fit beneath a full-size chassis. The effects pass
          // tests the closer drive-over footprint after ordinary movement.
          a.squashUntil > 0 ||
          b.squashUntil > 0 ||
          !!a.shrinkUntil !== !!b.shrinkUntil ||
          Math.abs(a.height - b.height) > 1.85
        )
          continue;
        const side = a.halfWidth + b.halfWidth - Math.abs(dx);
        const end = 4.48 - Math.abs(dz);
        if (side <= 0 || end <= 0) continue;
        const lateral = side < end || end > 0.6;
        const sign = Math.sign(lateral ? dx : dz) || 1;
        const speed = lateral ? "vx" : "v",
          pos = lateral ? "x" : "d";
        const closing = (a[speed] - b[speed]) * sign;
        const share = b.mass / (a.mass + b.mass);
        const depth = (lateral ? side : end) + 0.001;
        a[pos] -= sign * depth * share;
        b[pos] += sign * depth * (1 - share);
        if (closing > 0) {
          const impulse = closing * (lateral ? 1.45 : 1.26) * sign;
          a[speed] -= impulse * share;
          b[speed] += impulse * (1 - share);
          if (closing > 3) {
            a.hit = b.hit = 0.21;
            if (!lateral) {
              const kick = (Math.sign(dx) || 1) * Math.min(4, closing * 0.28);
              a.vx -= kick;
              b.vx += kick;
            }
          }
        }
        rail(a);
        rail(b);
      }
}
