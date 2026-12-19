import { SPEED_TARGET_CAP } from "./item-spec.mjs";
// The driver's heading is in world space. The road tangent is just the
// coordinate system used to locate the car and detect contact.
export const angle = (v) => Math.atan2(Math.sin(v), Math.cos(v));
export function drive(r, c, k, dt, grip, drifting, target) {
  const steer = k.steer || 0;
  const road = r.tangent(c.d);
  if (!k.gas || steer) c.restart = false;
  if (c.recover) {
    c.heading += angle(road - c.heading) * Math.min(1, dt * 7);
    c.wheel = 0;
    c.restart = true;
    target = r.assist && (!k.gas || k.brake) ? 0 : 6;
  } else if (c.spin) {
    c.heading += angle(road - c.heading) * Math.min(1, dt * 6);
    c.wheel = 0;
    target = Math.min(c.v, 12);
  } else {
    const response = c.height ? 3 : grip;
    c.wheel +=
      (steer - c.wheel) * Math.min(1, dt * (steer ? response : response * 2.6));
    // Tap for fine adjustments, hold the wheel for tight corners.
    const rate =
      Math.min(1.9, c.v * 0.078) *
      // A digital full turn starts Easy's drift. Ease its yaw rate so holding
      // that corner can charge ULTRA within a road-width arc. Shift retains
      // its existing sharper steering; neither mode follows the road for you.
      (drifting ? (c.driftMode === 2 ? 0.58 : 1.18) : 1) *
      (c.height ? 0.55 : 1);
    c.heading -= c.wheel * rate * dt;
  }
  if (!c.recover && !c.spin) {
    if (c.restart || k.brake) target = 0;
    else if (!k.gas) target = 0;
  }
  target = Math.min(SPEED_TARGET_CAP, target);
  if (!target) c.v = Math.max(0, c.v - (k.brake ? 34 : 10) * dt);
  else c.v += Math.min(35, (target - c.v) * (target > c.v ? 1.7 : 2.5)) * dt;
  const relative = angle(c.heading - road);
  const side = -Math.sin(relative) * c.v;
  c.vx +=
    (side - c.vx) * Math.min(1, dt * (c.hit ? 4 : drifting ? 6 : grip * 2));
  if (c.recover)
    c.vx = r.assist && (!k.gas || k.brake) ? 0 : -Math.sign(c.x) * 7;
  c.x += c.vx * dt;
  // A metre on the inside of a bend spans more centreline distance.
  const curvature = angle(r.tangent(c.d + 1) - road);
  const scale = Math.max(0.55, 1 + c.x * curvature);
  c.d += (Math.max(0, Math.cos(relative)) * c.v * dt) / scale;
  c.yaw = angle(c.heading - r.tangent(c.d)) - r.slide * 0.22;
}
