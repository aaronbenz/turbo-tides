import { featureZones } from "./course-features.mjs";
import { createAssistState, REJOIN_LANE } from "./assist.mjs";
import { launch, advanceFlight } from "./stunts.mjs";
export { launch } from "./stunts.mjs";
export const themes = [
  "Palm Bay",
  "Copper Canyon",
  "Neon Heights",
  "Glacier Run",
];
export const hints = [
  "Beach shortcuts",
  "Cliff jumps",
  "Hyper lanes",
  "Slippery ice",
];
export const levels = ["Cruise", "Sport", "Pro", "Legend"];
export const tuning = [-5.3, -1.2, 2.1, 5.4];
export { itemNames } from "./item-spec.mjs";
export const terrain = [
  { surface: "Sand", grip: 8, loss: 20 },
  { surface: "Gravel", grip: 7, loss: 18 },
  { surface: "Static", grip: 10, loss: 16 },
  { surface: "Snow", grip: 5, loss: 14 },
];
export function features(length, course) {
  const zones = [];
  for (let n = 0; n < 4; n++) {
    const x = n % 2 ? -1 : 1;
    const d = ((n + 0.4) * length) / 4;
    const spec = [
      ["cut", x * 9, 3.9, 35],
      ["jump", x * 2.7, 5.5, 6],
      ["warp", x * 4, 3, 30],
      ["ice", x * 2, 9, 42],
    ][course];
    const [type, offset, width, span] = spec;
    zones.push({ type, x: offset, width, span, d });
    if (course !== 0)
      zones.push({ type: "cut", x: -x * 9, width: 3.9, span: 24, d: d + 51 });
    if (course !== 1 && n % 2 === 0)
      zones.push({ type: "jump", x: -x * 3, width: 5, span: 6, d: d + 83 });
  }
  const landmarks = featureZones(length, course);
  return zones
    .filter(
      (zone) =>
        !landmarks.some(
          (landmark) =>
            zone.type !== "cut" &&
            zone.d < landmark.d + landmark.span &&
            zone.d + zone.span > landmark.d,
        ),
    )
    .concat(landmarks);
}
export function surface(r, c, dt) {
  const dist = c.d % r.length,
    ground = terrain[r.course];
  c.zone = "";
  for (const z of r.zones) {
    if (dist < z.d || dist > z.d + z.span || Math.abs(c.x - z.x) > z.width / 2)
      continue;
    c.zone = z.type;
    if (z.type === "jump" && !c.height && c.v > 14) {
      launch(c, r.course === 1 ? 12 : 10);
      if (!c.id) r.notify("jump");
    }
    if (z.type === "cut" || z.type === "warp") {
      if (!c.id) {
        if (!r.boost) r.notify(z.type);
        r.boost = Math.max(r.boost, 1.15);
      } else c.jet = Math.max(c.jet, 0.9);
    }
  }
  advanceFlight(c, dt);
  if (c.landedThisStep) r.notify("landed", { actorId: c.id, targetIds: [] });
  c.off = Math.abs(c.x) > 7 && !c.height && !c.ghost && c.zone !== "cut";
  c.exposure = c.off ? c.exposure + dt : 0;
  if (
    c.off &&
    !c.recover &&
    !(r.assist && !c.id && c.parked) &&
    (Math.abs(c.x) > 10.55 || c.exposure > 1.35)
  ) {
    if (!c.immune) r.trip(c, 0.84);
    c.recover = 1.05;
    if (!c.id && r.assist)
      (c.assistState ??= createAssistState()).rejoining = true;
    c.vx = -Math.sign(c.x) * 8;
    if (!c.id) {
      r.charge = 0;
      r.notify("recover");
    }
  }
  if (c.recover && Math.abs(c.x) < REJOIN_LANE) c.recover = 0;
  return ground;
}
