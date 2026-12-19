// Shared simulation/scenery descriptors. All measurements are metres.
/**
 * @typedef {Object} CourseFeature
 * @property {string} id Stable ID, unique across all courses.
 * @property {string} name Original public name.
 * @property {number} course Course ID, 0..3 in existing cup order.
 * @property {number} progress Zone start as a fraction of one lap, [0, 1).
 * @property {{type: string, x: number, width: number, span: number}} zone Metres.
 * @property {{x: number, count: number, start: number, step: number}} [stars] Collectible star positions.
 * @property {ReadonlyArray<Object>} [lanes] Extra physics lanes, alongside zone.
 * @property {{approach: number, oncePerLap: boolean}} trigger Approach metres.
 * @property {number} safeX Lateral coordinate of the neutral through lane.
 * @property {{x: number, radius: number, seconds: number}} spectacle Render-only
 * clearance and duration. The wake's placement always comes from zone, never
 * from these scenery coordinates. Radius is the creature's lateral footprint.
 */
/** @type {ReadonlyArray<CourseFeature>} */
export const courseFeatures = Object.freeze([
  Object.freeze({
    id: "whale-wake",
    name: "Whale Wake Causeway",
    course: 0,
    progress: 0.55,
    zone: Object.freeze({ type: "warp", x: 4, width: 3, span: 30 }),
    trigger: Object.freeze({ approach: 90, oncePerLap: true }),
    safeX: 0,
    spectacle: Object.freeze({ x: 32, radius: 16, seconds: 6 }),
  }),
  Object.freeze({
    id: "drumstone-leap",
    name: "Drumstone Leap",
    course: 1,
    progress: 0.45,
    zone: Object.freeze({ type: "jump", x: -3.5, width: 5.5, span: 8 }),
    trigger: Object.freeze({ approach: 65, oncePerLap: true }),
    safeX: 2.5,
    spectacle: Object.freeze({ x: -3.5, radius: 5.8, seconds: 5 }),
  }),
  Object.freeze({
    id: "tunnel-orchestra",
    name: "Tunnel Orchestra",
    course: 2,
    progress: 0.6,
    zone: Object.freeze({ type: "warp", x: -4.6, width: 3.6, span: 40 }),
    lanes: Object.freeze([
      Object.freeze({ type: "warp", x: 4.6, width: 3.6, span: 40 }),
    ]),
    trigger: Object.freeze({ approach: 55, oncePerLap: false }),
    safeX: 0,
    spectacle: Object.freeze({ x: 0, radius: 12, seconds: 5 }),
  }),
  Object.freeze({
    id: "aurora-slide",
    stars: Object.freeze({ x: -4.2, count: 7, start: 3, step: 4.5 }),
    name: "Aurora Slide",
    course: 3,
    progress: 0.65,
    zone: Object.freeze({ type: "ice", x: -4.2, width: 5, span: 35 }),
    trigger: Object.freeze({ approach: 70, oncePerLap: true }),
    safeX: 3,
    spectacle: Object.freeze({ x: -4.2, radius: 10, seconds: 6 }),
  }),
]);
export function featuresForCourse(length, course) {
  return courseFeatures
    .filter((f) => f.course === course)
    .map((f) => ({
      ...f,
      zone: { ...f.zone, d: f.progress * length },
    }))
    .concat(rampsForCourse(length, course));
}
export function featureZones(length, course) {
  return featuresForCourse(length, course)
    .filter((f) => f.kind !== "ramp")
    .flatMap((f) =>
      [f.zone, ...(f.lanes ?? [])].map((zone) => ({
        ...zone,
        d: f.zone.d,
        featureId: f.id,
      })),
    );
}

// Composed for the three road lanes; one motif per crossing, never a note per frame.
export const orchestraMotifs = Object.freeze([
  Object.freeze([196, 294, 245]),
  Object.freeze([262, 349, 330]),
  Object.freeze([392, 490, 588]),
]);
export const ORCHESTRA_COOLDOWN = 0.85;
export function orchestraLane(x) {
  return x < -2.8 ? 0 : x > 2.8 ? 2 : 1;
}

// Pure positions for game.js to apply to existing star pickups before placePickups.
// Reuse seven stars, preserving collection, scoring and fixed model counts.
export function featureStarPositions(length, course) {
  return featuresForCourse(length, course).flatMap((feature) =>
    feature.stars
      ? Array.from({ length: feature.stars.count }, (_, i) => ({
          d: feature.zone.d + feature.stars.start + i * feature.stars.step,
          x: feature.stars.x,
        }))
      : [],
  );
}

// The lip is d; the visible approach rises from d-span to d. The launch window
// begins at the lip. World geometry straightens sourceProgress on the sampled
// original spline, then these measured progress values locate that same lip on
// the final, arc-length-parameterised spline. Keep the legacy landmarks first.
export const rampProfiles = Object.freeze([
  Object.freeze({
    id: "sunskip-launch",
    name: "Sunskip Launch",
    sourceProgress: 0.13,
    blend: 120,
    progress: 0.13546417835281266,
    trick: "star-roll",
    color: 0xffba28,
  }),
  Object.freeze({
    id: "copper-comet",
    name: "Copper Comet",
    sourceProgress: 0.85,
    blend: 180,
    progress: 0.861426096049005,
    trick: "nose-wiggle",
    color: 0x42f0db,
  }),
  Object.freeze({
    id: "neon-skyfan",
    name: "Neon Skyfan",
    sourceProgress: 0.8,
    blend: 160,
    progress: 0.8149270506313877,
    trick: "wheel-fan",
    color: 0xff67de,
  }),
  Object.freeze({
    id: "snowstar-soar",
    name: "Snowstar Soar",
    sourceProgress: 0.85,
    blend: 40,
    progress: 0.8487690498554178,
    trick: "star-roll",
    color: 0xffab35,
  }),
]);
const flightRings = Object.freeze([18, 38, 58]);
/** Pure ramp descriptors, shared by physics and presentation. No world import.
 * d and archD are metres from the start. Continuous road supports the whole
 * corridor. x=-3.5 is the jump lane; safeX=3.2 always leaves a full car clear.
 * landingD starts a broad 60 m touchdown ribbon, covering 18..42.7 m/s entries.
 */
export function rampsForCourse(length, course) {
  const p = rampProfiles[course];
  if (!p) return [];
  const d = p.progress * length;
  return [
    {
      ...p,
      course,
      kind: "ramp",
      d,
      span: 8,
      x: -3.5,
      width: 5.5,
      launchSpeed: 23,
      minEntrySpeed: 18,
      safeX: 3.2,
      landingBoostSeconds: 0.65,
      archD: d + 82,
      archWidth: 6.7,
      archHeight: 8.5,
      approachSignD: d - (course === 2 ? 105 : 125),
      corridorSpan: 100,
      lipHeight: 3.6,
      ringDistances: flightRings,
      landingD: d + 38,
      landingSpan: 60,
      landingWidth: 6.6,
    },
  ];
}

// Use in terrain.features as well as scenery: incidental jumps/ice/warp must
// not turn the neutral bypass into a second, unmarked stunt. Off-road cuts stay.
export function clearRampCorridors(zones, length, course) {
  const ramps = rampsForCourse(length, course);
  return zones.filter(
    (z) =>
      z.type === "cut" ||
      !ramps.some(
        (r) => z.d < r.d + r.corridorSpan && z.d + z.span > r.d - r.span - 8,
      ),
  );
}

// Presentation only. These never alter frame(), distance, launch or gravity.
// The convex profile has a level entry and a 45-degree kicker at the lip.
export function rampDeckHeight(ramp, d) {
  const t = Math.max(0, Math.min(1, (d - ramp.d + ramp.span) / ramp.span));
  return 0.045 + (ramp.lipHeight - 0.045) * Math.pow(t, 2.2);
}
export function rampDeckSlope(ramp, d) {
  const t = Math.max(0, Math.min(1, (d - ramp.d + ramp.span) / ramp.span));
  return (2.2 * (ramp.lipHeight - 0.045) * Math.pow(t, 1.2)) / ramp.span;
}
const smooth = (t) => t * t * (3 - 2 * t);
export function rampVisualLift(ramp, d, x) {
  if (d < ramp.d - ramp.span - 1e-9 || d > ramp.d + 32) return 0;
  const edge = Math.max(
    0,
    Math.min(1, (ramp.width / 2 - Math.abs(x - ramp.x)) / 0.5),
  );
  const h =
    d <= ramp.d
      ? rampDeckHeight(ramp, d)
      : ramp.lipHeight * (1 - smooth((d - ramp.d) / 32));
  return h * smooth(edge);
}
