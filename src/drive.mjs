import { SPEED_TARGET_CAP } from "./item-spec.mjs";
// The driver's heading is in world space. The road tangent is just the
// coordinate system used to locate the car and detect contact.
export const angle = (v) => Math.atan2(Math.sin(v), Math.cos(v));
export function drive(r, c, k, dt, grip, drifting, target) {
  const steer = k.steer || 0;
  const road = r.tangent(c.d);
  // Reuse the integrator's one-metre curvature sample for anticipation. The
  // live tangent adapter constructs world vectors, so do not add hot-path calls.
  const curvature = angle(r.tangent(c.d + 1) - road);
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
    const airborne = c.height && !c.driftHop;
    const response = airborne ? 3 : drifting ? Math.max(8, grip) : grip;
    c.wheel +=
      (steer - c.wheel) * Math.min(1, dt * (steer ? response : response * 2.6));
    // The little drift hop keeps tire authority. Slip is a chassis pose, not
    // lost steering: a held drift first bites harder than an ordinary turn.
    const rate =
      Math.min(1.9, c.v * 0.078) *
      (drifting ? 1.22 : 1) *
      (airborne ? 0.55 : 1);
    let yawRate = -c.wheel * rate;
    const direction =
      c.driftDirection || c.airDriftDirection || Math.sign(steer);
    const carried =
      c.height && c.airDriftDirection && k.autoDrift && steer * direction > 0.2;
    // The catch also covers the short commitment window and the landing from
    // a terrain hop. Neither is allowed to throw a held corner off the road
    // while waiting for sparks to restart. No held arrow means no guidance.
    const approach =
      k.autoDrift &&
      Math.abs(steer) >= 0.95 &&
      c.v > 18 &&
      !c.off &&
      Math.abs(c.x) <= 7 &&
      steer * direction > 0;
    const corner =
      carried || ((drifting || approach) && r.bend(c.d + 8) * direction > 0.18);
    if (corner && (!airborne || carried || approach)) {
      // Holding into a corner carves the inside lane. The predictive blend
      // catches excess lock BEFORE the shoulder, so a child can hold the key.
      // Shift keeps its direction latched; neutral/countersteer opens the arc.
      const lane =
        c.driftMode === 2 || carried || approach
          ? direction * 1.6
          : steer * 2.8;
      const ahead = Math.max(4, c.v * 0.16);
      const desired =
        road +
        curvature * ahead +
        Math.atan2((c.x - lane) * 2.4, Math.max(12, c.v));
      const carve = Math.max(
        -2.5,
        Math.min(2.5, angle(desired - c.heading) * 9),
      );
      const predicted = (c.x + c.vx * 0.4) * direction;
      const blend = Math.max(0, Math.min(1, (predicted - 0.5) / 2));
      yawRate += (carve - yawRate) * blend;
    }
    // A child's correction should catch a sliding tail promptly, including
    // the first grounded frame after a hop. This only helps the arrow they
    // are already holding toward the road; idle gas still cannot steer.
    if (k.autoDrift && c.x * steer < 0 && Math.abs(c.x + c.vx * 0.4) > 4) {
      const desired = road + Math.atan2(c.x * 2.4, Math.max(12, c.v));
      const catchRate = Math.max(
        -2.8,
        Math.min(2.8, angle(desired - c.heading) * 9),
      );
      const catchWeight = Math.min(1, (Math.abs(c.x + c.vx * 0.4) - 4) / 2);
      yawRate += (catchRate - yawRate) * catchWeight;
    }
    c.heading += yawRate * dt;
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
    (side - c.vx) * Math.min(1, dt * (c.hit ? 4 : drifting ? 14 : grip * 2));
  if (c.recover)
    c.vx = r.assist && (!k.gas || k.brake) ? 0 : -Math.sign(c.x) * 7;
  c.x += c.vx * dt;
  // A metre on the inside of a bend spans more centreline distance.
  const scale = Math.max(0.55, 1 + c.x * curvature);
  c.d += (Math.max(0, Math.cos(relative)) * c.v * dt) / scale;
  c.yaw = angle(c.heading - r.tangent(c.d));
}
