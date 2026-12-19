// Original synthesized sound only. No context or engine before unlock().
export const MAX_EFFECT_VOICES = 8;
export const ENGINE_DUCK_RATIO = 0.65;
export const THREAT_DUCK_SECONDS = 0.4;
export const PRAISE_COOLDOWN_SECONDS = 3;
const priorities = {
  weatherWarn: 3,
  weatherHit: 3,
  weatherBlocked: 3,
  lightning: 3,
  shrink: 3,
  squash: 3,
  popUp: 2,
  regrow: 2,
  landed: 1.5,
  takeoff: 2,
  trickLanded: 2,
  driftTier: 2,
  driftRelease: 2,
  archBroken: 2,
  lap: 2,
  finish: 2,
  passed: 1,
  pickup: 1,
  itemReveal: 1,
  itemUsed: 1.5,
  star: 1,
  starBoost: 1,
  tailwind: 1,
  slip: 1,
};
// [frequency, duration, delay, gain, waveform, final frequency]
const motifs = {
  itemReveal: [
    [392, 0.1, 0],
    [494, 0.1, 0.05],
    [659, 0.15, 0.1],
  ],
  passed: [
    [523, 0.14, 0],
    [784, 0.2, 0.12],
  ],
  pickup: [
    [650, 0.11, 0],
    [970, 0.14, 0.09],
  ],
  star: [[880, 0.12, 0]],
  starBoost: [
    [880, 0.13, 0],
    [1100, 0.3, 0.09],
    [1430, 0.4, 0.19],
  ],
  lap: [
    [120, 0.12, 0, 0.07, "triangle"],
    [180, 0.12, 0.15, 0.07, "triangle"],
    [240, 0.22, 0.3, 0.07, "triangle"],
  ],
  // A tiny synthesized crowd: breath and three rising, detuned open vowels.
  // These are original gestures, not voice samples or a borrowed victory tune.
  finish: [
    [720, 1.4, 0, 0.035, "noise", 1200],
    [260, 0.7, 0, 0.025, "triangle", 510],
    [310, 0.85, 0.08, 0.025, "triangle", 590],
    [390, 0.7, 0.2, 0.02, "triangle", 740],
    [392, 0.25, 0, 0.04],
    [588, 0.3, 0.23, 0.04],
    [784, 0.4, 0.46, 0.04],
  ],
  squash: [
    [460, 0.09, 0, 0.075, "noise", 90],
    [95, 0.13, 0, 0.07, "triangle", 38],
    [125, 0.24, 0.075, 0.06, "sine", 570],
    [570, 0.16, 0.31, 0.035, "sine", 290],
  ],
  popUp: [
    [140, 0.17, 0, 0.06, "triangle", 860],
    [860, 0.18, 0.17, 0.035, "sine", 530],
  ],
  shrink: [
    [1280, 0.2, 0, 0.028, "sawtooth", 85],
    [940, 0.16, 0.04, 0.04, "sine", 125],
  ],
  regrow: [
    [180, 0.24, 0, 0.05, "sine", 620],
    [310, 0.26, 0.06, 0.035, "triangle", 930],
  ],
  lightning: [
    [2300, 0.12, 0, 0.07, "noise", 310],
    [120, 0.3, 0.015, 0.045, "triangle", 48],
  ],
  weatherWarn: [
    [880, 0.35, 0, 0.05, "sine", 220],
    [330, 0.12, 0.36, 0.04],
  ],
  weatherHit: [
    [90, 0.32, 0, 0.045, "triangle"],
    [220, 0.15, 0.2, 0.035],
  ],
  weatherBlocked: [
    [330, 0.12, 0],
    [495, 0.2, 0.1],
  ],
  tailwind: [
    [294, 0.2, 0, 0.05],
    [440, 0.3, 0.12, 0.05],
  ],
  jump: [[160, 0.35, 0, 0.045, "sine", 800]],
  // A rising air roar opens into a toy slide-whistle during the trick.
  takeoff: [
    [240, 0.38, 0, 0.065, "noise", 1700],
    [85, 0.24, 0, 0.045, "triangle", 220],
    [740, 0.65, 0.24, 0.035, "sine", 1760],
    [1760, 0.32, 0.89, 0.025, "sine", 980],
  ],
  trickLanded: [
    [92, 0.2, 0, 0.075, "triangle", 32],
    [380, 0.12, 0, 0.045, "noise", 110],
    [420, 0.38, 0.07, 0.035, "noise", 1500],
  ],
  driftTier: [[640, 0.19, 0, 0.055, "sine", 960]],
  driftRelease: [
    [420, 0.42, 0, 0.07, "noise", 2200],
    [130, 0.24, 0, 0.045, "triangle", 280],
  ],
  archBroken: [
    [1650, 0.08, 0, 0.06, "noise", 340],
    [680, 0.17, 0.045, 0.045, "noise", 160],
    [160, 0.11, 0, 0.035, "triangle", 65],
  ],
  landed: [
    [88, 0.16, 0, 0.065, "triangle", 36],
    [260, 0.07, 0, 0.035, "noise", 100],
  ],
  bump: [[94, 0.12, 0, 0.05, "triangle"]],
  blocked: [
    [330, 0.12, 0],
    [495, 0.2, 0.1],
  ],
  horn: [
    [330, 0.13, 0, 0.045, "triangle"],
    [440, 0.18, 0.13, 0.045, "triangle"],
  ],
  countdown: [[390, 0.25, 0, 0.06]],
  go: [[880, 0.35, 0, 0.07]],
  boost: [[220, 0.2, 0, 0.05, "sine", 660]],
  recover: [[220, 0.18, 0, 0.04, "sine", 165]],
  dizzy: [[220, 0.18, 0, 0.04, "sine", 165]],
  cut: [
    [330, 0.12, 0],
    [660, 0.18, 0.09],
  ],
  warp: [[220, 0.2, 0, 0.05, "sine", 660]],
  slip: [
    [523, 0.14, 0],
    [784, 0.2, 0.12],
  ],
};
// Public event/cue seam for integration and offline sound verification.
for (const notes of Object.values(motifs)) {
  for (const note of notes) Object.freeze(note);
  Object.freeze(notes);
}
export const AUDIO_CUES = Object.freeze(motifs);
const driftDings = [
  motifs.driftTier,
  motifs.driftTier,
  [[900, 0.22, 0, 0.055, "sine", 1350]],
  [
    [1260, 0.26, 0, 0.055, "sine", 1890],
    [1890, 0.2, 0.1, 0.025, "sine", 2260],
  ],
];
const driftWhooshes = [
  motifs.driftRelease,
  motifs.driftRelease,
  [
    [460, 0.55, 0, 0.075, "noise", 2600],
    [115, 0.3, 0, 0.045, "triangle", 320],
  ],
  [
    [520, 0.7, 0, 0.08, "noise", 3100],
    [95, 0.35, 0, 0.05, "triangle", 390],
  ],
];
const tierIndex = (tier) => Math.max(0, Math.min(3, Math.floor(tier) || 0));
const items = {
  shield: [
    [330, 0.16, 0, 0.06],
    [495, 0.2, 0.09, 0.05],
  ],
  banana: [[540, 0.28, 0, 0.06, "sine", 180]],
  pulse: [
    [120, 0.12, 0, 0.07, "triangle"],
    [180, 0.18, 0.14, 0.06, "triangle"],
  ],
  turbo: [[220, 0.3, 0, 0.055, "sine", 660]],
  triple: [[220, 0.3, 0, 0.055, "sine", 660]],
  comet: [
    [196, 0.35, 0, 0.035],
    [294, 0.35, 0, 0.035],
    [392, 0.35, 0, 0.035],
  ],
  magnet: [523, 659, 784, 988, 1175].map((f, i) => [f, 0.13, i * 0.07, 0.04]),
  vault: [
    [160, 0.16, 0, 0.05, "sine", 800],
    [800, 0.19, 0.16, 0.04, "sine", 300],
  ],
  ghost: [
    [294, 0.35, 0, 0.025],
    [300, 0.35, 0, 0.025],
  ],
  bloom: [
    [300, 0.07, 0, 0.035],
    [360, 0.07, 0.12, 0.035],
    [420, 0.07, 0.24, 0.035],
    [90, 0.3, 0.36, 0.035, "triangle"],
  ],
  tempest: [
    [196, 0.3, 0, 0.035],
    [294, 0.3, 0, 0.035],
    [392, 0.3, 0, 0.035],
  ],
};
export function createAudio({
  context = null,
  maxVoices = MAX_EFFECT_VOICES,
  muted = false,
} = {}) {
  let audio = context,
    owned = false,
    disposed = false,
    motor,
    engine,
    driftSource,
    driftFilter,
    driftGain,
    driftActive = false;
  let noiseBuffer;
  let duckUntil = 0,
    busyUntil = 0,
    busyPriority = -1,
    praiseAt = -Infinity;
  const voices = new Set();
  const limit = Math.max(
    0,
    Math.min(MAX_EFFECT_VOICES, Math.floor(maxVoices) || 0),
  );
  function sharedNoise() {
    if (!noiseBuffer) {
      noiseBuffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const samples = noiseBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        samples[i] = Math.random() * 2 - 1;
    }
    return noiseBuffer;
  }
  function remove(voice, stop = false) {
    if (!voices.delete(voice)) return;
    voice.oscillator.onended = null;
    if (stop) {
      try {
        voice.oscillator.stop();
      } catch {}
    }
    voice.oscillator.disconnect();
    voice.gain.disconnect();
    voice.filter?.disconnect();
  }
  function tone(
    frequency,
    {
      duration = 0.16,
      delay = 0,
      gain = 0.085,
      type = "sine",
      endHz,
      priority = 0,
    } = {},
  ) {
    if (
      disposed ||
      muted ||
      !audio ||
      audio.state === "closed" ||
      voices.size + (driftActive ? 1 : 0) >= limit
    )
      return false;
    if (
      !Number.isFinite(frequency) ||
      frequency <= 0 ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      !Number.isFinite(gain)
    )
      return false;
    const noise =
      type === "noise" && audio.createBufferSource && audio.createBuffer;
    const oscillator = noise
        ? audio.createBufferSource()
        : audio.createOscillator(),
      volume = audio.createGain(),
      filter = noise ? audio.createBiquadFilter() : null;
    const voice = { oscillator, gain: volume, filter, priority };
    const start = audio.currentTime + Math.max(0, Number(delay) || 0);
    if (noise) {
      oscillator.buffer = sharedNoise();
      oscillator.loop = true;
      filter.type = "bandpass";
      filter.Q.value = 0.7;
    } else oscillator.type = type === "noise" ? "triangle" : type;
    const pitch = (filter ?? oscillator).frequency;
    pitch.setValueAtTime?.(frequency, start);
    pitch.value = frequency;
    if (endHz) pitch.exponentialRampToValueAtTime?.(endHz, start + duration);
    volume.gain.setValueAtTime(Math.max(0.001, Math.min(0.1, gain)), start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + duration);
    if (filter) oscillator.connect(filter).connect(volume);
    else oscillator.connect(volume);
    volume.connect(audio.destination);
    voices.add(voice);
    oscillator.onended = () => remove(voice);
    oscillator.start(start);
    oscillator.stop(start + duration);
    return true;
  }
  function engineGain(value) {
    if (!engine) return;
    if (engine.gain.setTargetAtTime)
      engine.gain.setTargetAtTime(value, audio.currentTime, 0.035);
    else engine.gain.value = value;
  }
  function hushDrift() {
    driftActive = false;
    if (driftGain) {
      driftGain.gain.cancelScheduledValues?.(audio.currentTime);
      driftGain.gain.setValueAtTime(0, audio.currentTime);
    }
  }
  return {
    async unlock() {
      if (disposed) return false;
      try {
        if (!audio) {
          const Context =
            globalThis.AudioContext ?? globalThis.webkitAudioContext;
          if (!Context) return false;
          audio = new Context();
          owned = true;
        }
        await audio.resume();
        if (disposed) return false;
        if (!motor && !muted) {
          motor = audio.createOscillator();
          engine = audio.createGain();
          motor.type = "triangle";
          engine.gain.value = 0;
          motor.connect(engine).connect(audio.destination);
          motor.start();
        }
        // One continuous hiss, allocated on the user gesture and reused for the
        // entire session. It shares the same noise buffer as event effects.
        if (
          !driftSource &&
          !muted &&
          limit &&
          audio.createBufferSource &&
          audio.createBuffer
        ) {
          driftSource = audio.createBufferSource();
          driftSource.buffer = sharedNoise();
          driftSource.loop = true;
          driftFilter = audio.createBiquadFilter();
          driftFilter.type = "bandpass";
          driftFilter.Q.value = 0.85;
          driftGain = audio.createGain();
          driftGain.gain.value = 0;
          driftSource
            .connect(driftFilter)
            .connect(driftGain)
            .connect(audio.destination);
          driftSource.start();
        }
        return true;
      } catch {
        return false;
      }
    },
    note: (hz, options) => tone(hz, options),
    cue(type, payload = {}) {
      if (disposed || muted || !audio || audio.state === "closed" || !limit)
        return false;
      let notes = type === "itemUsed" ? items[payload.itemId] : motifs[type];
      if (!notes) return false;
      if (type === "driftTier") notes = driftDings[tierIndex(payload.tier)];
      if (type === "driftRelease")
        notes = driftWhooshes[tierIndex(payload.tier)];
      if (type === "weatherHit")
        notes =
          payload.itemId === "bloom"
            ? [...motifs.lightning, ...motifs.shrink]
            : motifs.lightning;
      if (type === "weatherWarn" && payload.itemId === "bloom")
        notes = [
          [300, 0.07, 0, 0.035],
          [360, 0.07, 0.12, 0.035],
          [420, 0.07, 0.24, 0.035],
        ];
      if (type === "itemUsed" && payload.itemId === "triple")
        notes = [
          ...notes,
          [440 + 110 * (payload.remaining ?? 0), 0.12, 0.25, 0.035],
        ];
      if (type === "star")
        notes = [[850 + ((payload.stars ?? 0) % 5) * 110, 0.12, 0]];
      const priority =
          type === "finish" && payload.raceComplete
            ? 4
            : (priorities[type] ?? 0),
        now = audio.currentTime;
      if (now < busyUntil && priority < busyPriority) return false;
      if (priority === 1 && now - praiseAt < PRAISE_COOLDOWN_SECONDS)
        return false;
      // Cue replacement cancels even scheduled nodes, keeping one sonic callout.
      for (const voice of [...voices]) remove(voice, true);
      if (priority === 1) praiseAt = now;
      if (priority === 3) duckUntil = now + THREAT_DUCK_SECONDS;
      busyPriority = priority;
      busyUntil =
        now + Math.max(...notes.map(([, duration, delay]) => duration + delay));
      let played = false;
      for (const [
        frequency,
        duration,
        delay,
        gain = 0.065,
        type = "sine",
        endHz,
      ] of notes) {
        played =
          tone(frequency, { duration, delay, gain, type, endHz, priority }) ||
          played;
      }
      return played;
    },
    updateEngine(
      speed,
      { active = false, boosted = false, drifting = false, driftTier = 0 } = {},
    ) {
      if (disposed || !motor) return;
      motor.frequency.value =
        53 + Math.max(0, Number(speed) || 0) * 2.2 + (boosted ? 6 : 0);
      engineGain(
        active && !muted
          ? 0.037 * (audio.currentTime < duckUntil ? ENGINE_DUCK_RATIO : 1)
          : 0,
      );
      if (!driftSource) return;
      driftActive = active && drifting && speed > 1 && !muted;
      // Reserve one of the eight effect voices for the continuous hiss.
      if (driftActive && voices.size >= limit) {
        let lowest;
        for (const voice of voices)
          if (!lowest || voice.priority < lowest.priority) lowest = voice;
        if (lowest) remove(lowest, true);
      }
      const tier = tierIndex(driftTier);
      driftFilter.frequency.setTargetAtTime(
        700 + tier * 620 + Math.max(0, speed) * 5,
        audio.currentTime,
        0.06,
      );
      const gain = driftActive
        ? (0.013 + tier * 0.004) *
          (audio.currentTime < duckUntil ? ENGINE_DUCK_RATIO : 1)
        : 0;
      if (gain) driftGain.gain.setTargetAtTime(gain, audio.currentTime, 0.04);
      else hushDrift();
    },
    setMuted(value) {
      muted = Boolean(value);
      if (muted) {
        for (const voice of [...voices]) remove(voice, true);
        engineGain(0);
        hushDrift();
        busyUntil = 0;
        busyPriority = -1;
      }
    },
    get voiceCount() {
      return voices.size + (driftActive ? 1 : 0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const voice of [...voices]) remove(voice, true);
      if (motor) {
        try {
          motor.stop();
        } catch {}
        motor.disconnect();
        engine.disconnect();
      }
      hushDrift();
      if (driftSource) {
        try {
          driftSource.stop();
        } catch {}
        driftSource.disconnect();
        driftFilter.disconnect();
        driftGain.disconnect();
      }
      if (owned) audio?.close()?.catch(() => {});
    },
  };
}
