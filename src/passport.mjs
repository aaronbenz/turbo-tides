// Owner C. E creates one store per page session and passes real finish records.
export const PASSPORT_KEY = "tidesPassport";
export const PASSPORT_VERSION = 1;
export const TRAIL_STAR_THRESHOLDS = Object.freeze([50, 100]);
// Storage is untrusted JSON. Never coerce objects (their conversion can throw).
const count = (value) => {
  if (typeof value !== "number" && typeof value !== "string") return 0;
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(number)))
    : 0;
};
export function emptyPassport(totalStars = 0) {
  return {
    version: PASSPORT_VERSION,
    stamps: [],
    totalStars: count(totalStars),
    claimedRaces: [],
  };
}
export function normalizePassport(record, legacyStars = 0) {
  if (!record || record.version !== PASSPORT_VERSION)
    return emptyPassport(legacyStars);
  return {
    version: PASSPORT_VERSION,
    stamps: [
      ...new Set(
        (Array.isArray(record.stamps) ? record.stamps : []).filter(
          (n) => Number.isInteger(n) && n >= 0 && n < 4,
        ),
      ),
    ].sort(),
    totalStars: Math.max(count(record.totalStars), count(legacyStars)),
    claimedRaces: [
      ...new Set(
        (Array.isArray(record.claimedRaces) ? record.claimedRaces : []).filter(
          (id) => typeof id === "string" && id.length > 0,
        ),
      ),
    ],
  };
}
export function passportUnlocks(record) {
  const value = normalizePassport(record);
  return {
    windFin: value.stamps.length === 4,
    wakeTrail: value.totalStars >= TRAIL_STAR_THRESHOLDS[0],
    sparkTrail: value.totalStars >= TRAIL_STAR_THRESHOLDS[1],
  };
}
export function createPassport(storage) {
  if (storage === undefined) {
    try {
      storage = globalThis.localStorage;
    } catch {}
  }
  let legacyStars = 0;
  let record;
  try {
    legacyStars = count(storage?.getItem("tidesStars"));
  } catch {}
  try {
    record = JSON.parse(storage?.getItem(PASSPORT_KEY) ?? "null");
  } catch {}
  record = normalizePassport(record, legacyStars);
  const read = () => ({
    ...record,
    stamps: [...record.stamps],
    claimedRaces: [...record.claimedRaces],
  });
  return {
    read,
    recordFinish({ raceId, course, stars = 0, finished = false }) {
      if (
        finished !== true ||
        typeof raceId !== "string" ||
        !raceId ||
        record.claimedRaces.includes(raceId) ||
        !Number.isInteger(course) ||
        course < 0 ||
        course > 3
      )
        return { awarded: false, record: read() };
      record.totalStars = count(record.totalStars + count(stars));
      if (!record.stamps.includes(course)) record.stamps.push(course);
      record.stamps.sort();
      record.claimedRaces.push(raceId);
      try {
        storage?.setItem(PASSPORT_KEY, JSON.stringify(record));
      } catch {}
      return { awarded: true, record: read() };
    },
  };
}
