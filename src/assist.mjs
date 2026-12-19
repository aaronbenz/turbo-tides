export const TAILWIND_GAP = 80;
export const TAILWIND_WAIT_SECONDS = 3;
export const TAILWIND_SPEED = 3;
export const TAILWIND_SECONDS = 5;
export const TAILWIND_COOLDOWN_SECONDS = 20;
export const TAILWIND_RELEASE_GAP = 30;
export const ACTIVE_MIN_SPEED = 8;
export const PACE_ASSIST_PLAYER_GAP = 100;
export const PACE_ASSIST_RIVAL_GAP = 60;
export const PACE_ASSIST_MAX = 2;
export const PACE_ASSIST_BLEND_SECONDS = 2;
export const REJOIN_LANE = 5;
export const REJOIN_SPEED = 12;
export function createAssistState() {
  return { behindSeconds: 0, tailwindUntil: 0, cooldownUntil: 0, progress: [] };
}

function nearestAhead(race, car) {
  return Math.min(
    Infinity,
    ...race.cars
      .filter(
        (other) => other !== car && other.finish === null && other.d > car.d,
      )
      .map((other) => other.d - car.d),
  );
}
function driving(race, car, input) {
  const samples = car.assistState?.progress ?? [];
  const first = samples[0];
  return Boolean(
    car.id === 0 &&
    !race.finished &&
    car.finish === null &&
    input.gas &&
    !input.brake &&
    car.v > ACTIVE_MIN_SPEED &&
    !car.spin &&
    !car.recover &&
    !car.restart &&
    first &&
    race.time > first.time &&
    car.d - first.d > 0.01,
  );
}
export function canTailwind(race, car, input) {
  const state = car.assistState;
  const gap = nearestAhead(race, car);
  return Boolean(
    race.skill <= 1 &&
    driving(race, car, input) &&
    Number.isFinite(gap) &&
    gap > TAILWIND_GAP &&
    race.time >= (state?.cooldownUntil ?? 0),
  );
}
// Return a speed-target addition only. Timers advance exclusively in racing time.
// The nearest unfinished racer is the tailwind goal; the field leader gates pace.
export function updateTailwind(race, car, input, dt) {
  const state = (car.assistState ??= createAssistState());
  if (!(dt > 0) || state.sampledAt === race.time) return state.windSpeed ?? 0;
  state.sampledAt = race.time;
  if (!state.progress.length)
    state.progress.push({ time: race.time - dt, d: car.beforeD ?? car.d });
  state.progress.push({ time: race.time, d: car.d });
  while (
    state.progress.length > 2 &&
    state.progress[1].time <= race.time - TAILWIND_WAIT_SECONDS
  )
    state.progress.shift();

  // The newest step must also advance: old progress cannot reward a stuck car.
  const previous = state.progress[state.progress.length - 2];
  const active = driving(race, car, input) && car.d > previous.d;
  const eligible = race.skill <= 1 && active;
  const gap = nearestAhead(race, car);
  const leaderGap = Math.max(
    0,
    ...race.cars
      .filter((other) => other.finish === null)
      .map((other) => other.d - car.d),
  );
  state.paceActive = eligible;
  const paceTarget =
    eligible && leaderGap > PACE_ASSIST_PLAYER_GAP ? PACE_ASSIST_MAX : 0;
  const paceDelta = (PACE_ASSIST_MAX * dt) / PACE_ASSIST_BLEND_SECONDS;
  const current = state.paceReduction ?? 0;
  state.paceReduction =
    current + Math.max(-paceDelta, Math.min(paceDelta, paceTarget - current));

  const waiting = eligible && Number.isFinite(gap) && gap > TAILWIND_GAP;
  state.behindSeconds = waiting ? state.behindSeconds + dt : 0;
  if (
    state.behindSeconds + 1e-9 >= TAILWIND_WAIT_SECONDS &&
    canTailwind(race, car, input)
  ) {
    state.tailwindUntil = race.time + TAILWIND_SECONDS;
    state.cooldownUntil = race.time + TAILWIND_COOLDOWN_SECONDS;
    state.behindSeconds = 0;
    race.notify("tailwind", {
      actorId: car.id,
      targetIds: [],
      endsAt: state.tailwindUntil,
    });
  }
  if (!eligible || !Number.isFinite(gap) || gap <= TAILWIND_RELEASE_GAP)
    state.tailwindUntil = 0;
  state.windSpeed =
    race.time < state.tailwindUntil
      ? TAILWIND_SPEED *
        Math.max(
          0,
          Math.min(
            1,
            (gap - TAILWIND_RELEASE_GAP) /
              (TAILWIND_GAP - TAILWIND_RELEASE_GAP),
          ),
        )
      : 0;
  return state.windSpeed;
}
// True only once on a recovery-to-road transition. Ordinary corners stay manual.
// surface() latches the transition too, since it may clear recover before this call.
export function updateRejoin(race, car, input, dt) {
  void dt;
  if (!race.assist || car.id !== 0 || race.finished || car.finish !== null)
    return false;
  const state = (car.assistState ??= createAssistState());
  if (car.recover) {
    state.rejoining = true;
    return false;
  }
  if (!state.rejoining || Math.abs(car.x) >= REJOIN_LANE || car.spin)
    return false;
  state.rejoining = false;
  if (!input.gas || input.brake) return false;
  car.heading = race.tangent(car.d);
  car.wheel = car.vx = car.yaw = 0;
  car.restart = false;
  car.v = REJOIN_SPEED;
  return true;
}
