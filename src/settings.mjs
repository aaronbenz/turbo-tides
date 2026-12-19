// Owner E. Reading preferences never writes storage or touches the DOM.
export const settingsDefaults = Object.freeze({
  controls: "easy",
  showKeys: true,
  pitCrew: false,
  rejoinAssist: true,
  gentleEffects: false,
  muted: false,
});
export const settingsKeys = Object.freeze({
  controls: "tidesControls",
  showKeys: "tidesShowKeys",
  pitCrew: "tidesPitCrew",
  rejoinAssist: "tidesRejoinAssist",
  gentleEffects: "tidesGentleEffects",
  muted: "tidesMuted",
});
export function normalizeSettings(settings = {}) {
  const result = { ...settingsDefaults };
  for (const key of Object.keys(result)) {
    const value = settings[key];
    if (key === "controls") {
      if (value === "easy" || value === "classic") result[key] = value;
    } else if (typeof value === "boolean") result[key] = value;
  }
  return result;
}
export function readSettings(storage) {
  const values = {};
  try {
    if (storage === undefined) storage = globalThis.localStorage;
    for (const [key, name] of Object.entries(settingsKeys)) {
      const value = storage?.getItem(name);
      if (key === "controls") values[key] = value;
      else if (value === "true" || value === "false")
        values[key] = value === "true";
    }
  } catch {}
  return normalizeSettings(values);
}

// Return the normalized session preferences even when browser storage is full.
export function writeSettings(partial = {}, storage) {
  const settings = normalizeSettings(partial);
  try {
    if (storage === undefined) storage = globalThis.localStorage;
    for (const [key, name] of Object.entries(settingsKeys)) {
      try {
        storage?.setItem(name, String(settings[key]));
      } catch {}
    }
  } catch {}
  return settings;
}
