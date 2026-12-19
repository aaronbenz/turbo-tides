// Owner A. Metres, seconds and ratios throughout; array order is the prize order.
export const itemIds = Object.freeze([
  "shield",
  "banana",
  "pulse",
  "turbo",
  "triple",
  "comet",
  "magnet",
  "vault",
  "ghost",
  "bloom",
  "tempest",
]);
export const itemNames = Object.freeze({
  shield: "Reef Wrap",
  banana: "Skid Seed",
  pulse: "Echo Drum",
  turbo: "Tide Kick",
  triple: "Triple Tide Kick",
  comet: "Ember Sail",
  magnet: "Star Kite",
  vault: "Spring Fin",
  ghost: "Mist Fold",
  bloom: "Rumble Bloom",
  tempest: "Tempest Ray",
});
export const itemDescriptions = Object.freeze({
  shield: "Wrap up and block one hit.",
  banana: "Toss a sticky seed ahead or drop it behind.",
  pulse: "Beat a drum to spin nearby racers.",
  turbo: "Hold gas and ride a burst of speed.",
  triple: "Three speed bursts. Press once for each!",
  comet: "Open a fiery sail for speed and protection.",
  magnet: "Fly a kite to pull in faraway stars.",
  vault: "Spring up and leap over traffic.",
  ghost: "Fold into mist and slip through trouble.",
  bloom: "Shrink racers ahead, then drive over them to squash them!",
  tempest: "Send a wind ray to the leader and race ahead!",
});
export const itemCharges = Object.freeze(
  Object.fromEntries(itemIds.map((id) => [id, id === "triple" ? 3 : 1])),
);
export const rankWeights = Object.freeze(
  [
    [40, 25, 5, 10, 0, 0, 15, 5, 0, 0, 0],
    [25, 20, 15, 15, 5, 0, 10, 10, 0, 0, 0],
    [15, 10, 15, 20, 15, 5, 5, 10, 5, 0, 0],
    [10, 5, 10, 15, 20, 15, 5, 5, 5, 7, 3],
    [5, 0, 5, 10, 25, 20, 0, 5, 10, 12, 8],
    [5, 0, 0, 5, 25, 25, 0, 5, 10, 15, 10],
  ].map(Object.freeze),
);

export const WEATHER_IDS = Object.freeze(["bloom", "tempest"]);
export const WEATHER_MIN_GAPS = Object.freeze({ bloom: 35, tempest: 70 });
export const WEATHER_START_SECONDS = 12;
export const WEATHER_FINISH_MARGIN = 120;
export const WEATHER_HOLD_SECONDS = 10;
export const WEATHER_COOLDOWN_SECONDS = 18;
export const WEATHER_MAX_ACTIVE = 1;
export const SHIELD_SECONDS = 5;
export const SEED_RANGE = 60;
export const SEED_REAR_DISTANCE = 3;
export const SEED_FLIGHT_SECONDS = 0.8;
export const SEED_LOCK_SECONDS = 0.4;
export const SEED_LATERAL_RADIUS = 2.2;
export const SEED_LONGITUDINAL_RADIUS = 2;
export const SEED_LIFETIME_SECONDS = 8;
export const SEED_MAX_ACTIVE = 12;
export const SPIN_SECONDS = 0.55;
export const GROUND_CLEARANCE = 1;
export const PULSE_RADIUS = 22;
export const PULSE_SECONDS = 0.52;
export const BOOST_SPEED = 41;
export const SPEED_TARGET_CAP = 42.7;
export const TURBO_SECONDS = 1.5;
export const ITEM_USE_COOLDOWN = 0.3;
export const COMET_SECONDS = 2.2;
export const MAGNET_RADIUS = 16;
export const MAGNET_SECONDS = 7;
export const STAR_REWARD_COUNT = 5;
export const STAR_REWARD_SECONDS = 1.7;
export const VAULT_VELOCITY = 14;
export const GRAVITY = 21;
export const GHOST_SECONDS = 4;
export const BLOOM_WARNING_SECONDS = 1.2;
export const BLOOM_SECONDS = 2.5;
export const BLOOM_BODY_SCALE = 0.65;
export const BLOOM_SPEED_RATIO = 0.8;
export const SQUASH_SECONDS = 1.8;
export const SQUASH_SPEED_CAP = 14;
export const SQUASH_LATERAL_RADIUS = 1.8;
export const SQUASH_LONGITUDINAL_RADIUS = 3;
export const SQUASH_MIN_SPEED = 6;
export const SQUASH_BOOST_SECONDS = 0.35;
export const SQUASH_POP_IMMUNITY = 2;
export const SQUASH_PLAYER_INTERVAL = 6;
export const TEMPEST_WARNING_SECONDS = 1.8;
export const TEMPEST_SECONDS = 2;
export const TEMPEST_SPEED_RATIO = 0.65;
export const HIT_PROTECTION_SECONDS = 2;
export const PLAYER_PROTECTION_SECONDS = 4.5;
export const BLOCK_PROTECTION_SECONDS = 1;
export const RIVAL_USE_DELAYS = Object.freeze([6.5, 4.3, 3.2, 2.65]);
export const RIVAL_ID_DELAY = 0.13;
export const RIVAL_MAX_HOLD_SECONDS = 8;
export const REVEAL_SECONDS = 0.65;
export const REVEAL_STEPS = 6;
export const REVEAL_SETTLE_SECONDS = 0.12;
export const TOKEN_FLIGHT_SECONDS = 0.43;
