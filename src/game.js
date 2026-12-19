import {
  itemDescriptions,
  WEATHER_MIN_GAPS,
  WEATHER_START_SECONDS,
  WEATHER_FINISH_MARGIN,
} from "./item-spec.mjs";
import {
  createItemReveal,
  revealPool,
  showWeatherWarning,
  createHudMotion,
  createLeapCallouts,
} from "./items.js";
import { createSpectacles } from "./spectacles.js";
import { featureStarPositions } from "./course-features.mjs";
import {
  createHighlightTracker,
  showFinish,
  createPassportView,
} from "./finish-ui.js";
import { createPassport } from "./passport.mjs";
import { createRaceEffects } from "./race-effects.js";
import { available, recharge } from "./boxes.mjs";
import { angle } from "./drive.mjs";
import { levels, tuning, itemNames as items, hints } from "./terrain.mjs";
import { icon, landscape } from "./art.js";
import * as T from "three";
import { Race, clamp } from "./race.mjs";
import { Cup, points } from "./cup.mjs";
import { createAudio } from "./audio.js";
import { readSettings, writeSettings } from "./settings.mjs";
import {
  createLocalPlay,
  createCallouts,
  boostFov,
  createCameraDirector,
  createRenderQuality,
} from "./local-play.mjs";
import {
  island,
  car,
  frame,
  place,
  length,
  label,
  courses,
  course,
  selectCourse,
  bend,
} from "./world.js";
const $ = (id) => document.getElementById(id);
let preferences = readSettings();
const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
let reducedMotion = motionQuery.matches || preferences.gentleEffects;
function updateMotion() {
  hudMotion.reset();
  reducedMotion = motionQuery.matches || preferences.gentleEffects;
  document.documentElement.dataset.reducedMotion = String(reducedMotion);
  document.documentElement.dataset.gentleEffects = String(
    preferences.gentleEffects,
  );
  if (reducedMotion) {
    document.querySelectorAll(".token, .confetti").forEach((el) => el.remove());
    $("item")
      .getAnimations()
      .forEach((animation) => animation.cancel());
  }
}
motionQuery.addEventListener("change", updateMotion);
const audio = createAudio({ muted: preferences.muted });
const hudMotion = createHudMotion(document);
const leapUI = createLeapCallouts(document);
const callouts = createCallouts();
const reveal = createItemReveal($("item"), {
  cue: (type, payload) => audio.cue(type, payload),
});
const passport = createPassport();
let raceId = null,
  finishedRaceId = null,
  highlights = createHighlightTracker();
const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(55, 1, 0.1, 500);
const renderer = new T.WebGLRenderer({ canvas: $("view"), antialias: true });
const quality = createRenderQuality();
const director = createCameraDirector(),
  shot = director.state;
// Reused hot-path inputs. B owns drift/flight physics; presentation reads only.
const raceInput = {
  steer: 0,
  gas: false,
  brake: false,
  drift: false,
  autoDrift: true,
};
const cameraInput = {
  paused: false,
  reducedMotion: false,
  airborne: false,
  height: 0,
};
const engineInput = {
  active: false,
  boosted: false,
  drifting: false,
  driftTier: 0,
};
const cameraAim = new T.Vector3(),
  chasePosition = new T.Vector3(),
  chaseAim = new T.Vector3(),
  cameraDirection = new T.Vector3(),
  divePosition = new T.Vector3(),
  diveAim = new T.Vector3();
// One scene render and one full-screen triangle. No blur pyramid, cloned scene,
// dynamic textures or per-frame geometry. The quality governor drops this first.
const postTarget = new T.WebGLRenderTarget(1, 1, {
  type: T.HalfFloatType,
  samples: 4,
});
const postUniforms = {
  picture: { value: postTarget.texture },
  pixel: { value: new T.Vector2() },
  glow: { value: 0.09 },
  vignette: { value: 0.1 },
  boost: { value: 0 },
};
const postGeometry = new T.BufferGeometry();
postGeometry.setAttribute(
  "position",
  new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
);
const postMaterial = new T.ShaderMaterial({
  uniforms: postUniforms,
  depthTest: false,
  depthWrite: false,
  vertexShader: `varying vec2 vUv;
    void main(){vUv=position.xy*0.5+0.5;gl_Position=vec4(position,1.0);}`,
  fragmentShader: `uniform sampler2D picture;
    uniform vec2 pixel;
    uniform float glow, vignette, boost;
    varying vec2 vUv;
    vec3 bright(vec2 at){
      vec3 c=texture2D(picture,clamp(at,0.0,1.0)).rgb;
      float peak=max(c.r,max(c.g,c.b));
      return c*clamp((peak-1.1)/max(peak,0.001),0.0,1.0);
    }
    void main(){
      vec2 uv=vUv;
      vec3 c=texture2D(picture,uv).rgb;
      vec3 halo=bright(uv+pixel*vec2(5.,0.))+bright(uv-pixel*vec2(5.,0.))
        +bright(uv+pixel*vec2(0.,5.))+bright(uv-pixel*vec2(0.,5.))
        +bright(uv+pixel*vec2(11.,11.))+bright(uv-pixel*vec2(11.,11.))
        +bright(uv+pixel*vec2(-11.,11.))+bright(uv-pixel*vec2(-11.,11.));
      float edge=smoothstep(0.35,0.78,length((uv-0.5)*vec2(1.0,0.9)));
      c=c*(1.0-edge*vignette)+halo*glow*0.125;
      c+=vec3(0.0,0.12,0.17)*edge*boost;
      gl_FragColor=vec4(c,1.0);
      #include <colorspace_fragment>
    }`,
});
const postScene = new T.Scene(),
  postCamera = new T.Camera();
postScene.add(new T.Mesh(postGeometry, postMaterial));
renderer.info.autoReset = false;
function renderFrame(post = quality.post && !reducedMotion && mode !== "home") {
  renderer.info.reset();
  renderer.setRenderTarget(post ? postTarget : null);
  renderer.render(scene, cam);
  if (post) {
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCamera);
  }
}
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  const ratio = renderer.getPixelRatio();
  postTarget.setSize(
    Math.floor(innerWidth * ratio),
    Math.floor(innerHeight * ratio),
  );
  postUniforms.pixel.value.set(1 / postTarget.width, 1 / postTarget.height);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
}
resize();
window.addEventListener("resize", () => {
  resize();
  layoutFinish();
});
let scenery,
  worldSpectacles = null,
  keyLight,
  keyLightIntensity = 2.15;
const keyLightColor = new T.Color(),
  lightningColor = new T.Color(0x9bdbff);
let raceEffects = null;
function loadTrack(index) {
  worldSpectacles?.dispose();
  worldSpectacles = null;
  raceEffects?.dispose();
  raceEffects = null;
  if (scenery) {
    scene.remove(scenery);
    scenery.traverse((obj) => {
      obj.geometry?.dispose();
      obj.material?.map?.dispose();
      obj.material?.dispose();
    });
  }
  selectCourse(index);
  scenery = new T.Group();
  island(scenery);
  scene.background = scenery.background;
  scene.fog = scenery.fog;
  scene.add(scenery);
  worldSpectacles = createSpectacles(scene, { audio });
  keyLight = scenery.children.find((obj) => obj.isDirectionalLight);
  if (keyLight) {
    keyLightIntensity = keyLight.intensity;
    keyLightColor.copy(keyLight.color);
  }
}
loadTrack(0);
let cup = new Cup(),
  level = 1;
$("tracks").innerHTML = courses
  .map(
    (name, i) =>
      '<button aria-label="' +
      name +
      '">' +
      landscape(i) +
      "<strong>" +
      name +
      "</strong><small>" +
      hints[i] +
      "</small></button>",
  )
  .join("");
const trackCards = [...$("tracks").children];
trackCards.forEach(
  (card, i) =>
    (card.onclick = () => {
      if (i !== course) loadTrack(i);
      setup();
    }),
);
$("audio").innerHTML = icon(preferences.muted ? "mute" : "sound");
$("audio").setAttribute("aria-pressed", String(!preferences.muted));
$("pause").innerHTML = icon("pause");
$("starIcon").innerHTML = icon("star");
$("lapIcon").innerHTML = icon("flag");
const tint = (c) => "#" + c.color.toString(16).padStart(6, "0");
let kick = 0,
  chaseYaw = 0,
  chaseFov = 61,
  starFlash = 0;
const explain = itemDescriptions;
$("catalog").innerHTML = Object.entries(items)
  .map(
    ([name, title]) =>
      "<div>" +
      icon(name) +
      "<div><strong>" +
      title +
      "</strong><br>" +
      explain[name] +
      "</div></div>",
  )
  .join("");
$("help").onclick = () => $("guide").showModal();
$("close").onclick = () => $("guide").close();
let launchReady = false;

let mode = "home",
  race = new Race(length),
  clock = 0,
  count = 0,
  until = 0,
  lastCount;
for (const car of race.cars) {
  car.squashUntil = 0;
  car.squashedBy = null;
}
const localPlay = createLocalPlay({
  useItem,
  horn: () => {
    if (mode === "race") audio.cue("horn");
  },
});
const keys = localPlay.keys,
  map = $("map").getContext("2d");
function sound() {
  void audio.unlock();
}
function announce(event, text, duration = 0.95) {
  if (callouts.show(event, text, race.time, duration)) {
    $("message").textContent = text;
    $("message").dataset.cue = event;
    hudMotion.callout();
  }
}
function weatherEligibility(serial = null, at = race.time) {
  const leader = race.order.find((c) => c.finish === null);
  const available =
    leader &&
    at >= WEATHER_START_SECONDS &&
    3 * race.length - leader.d >= WEATHER_FINISH_MARGIN &&
    at >= race.weatherCooldownUntil &&
    (!race.weatherReservation || race.weatherReservation.serial === serial);
  const gap = leader ? leader.d - race.player.d : 0;
  return {
    bloom: !!available && gap >= WEATHER_MIN_GAPS.bloom,
    tempest: !!available && gap >= WEATHER_MIN_GAPS.tempest,
  };
}
function presentation() {
  const gates = weatherEligibility(race.item ? race.player.itemSerial : null);
  return {
    item: race.item,
    charges: race.player.itemCharges,
    rank: race.rank,
    weatherEligible: race.rank >= 4 && (gates.bloom || gates.tempest),
    reducedMotion,
  };
}
function displaySlot() {
  reveal.update(race.time, presentation());
}
function notify(event, payload = {}) {
  if (event === "trickLanded" && payload.actorId === 0)
    payload = {
      ...payload,
      boosted:
        race.boost > 0 &&
        !race.player.landingBoostCancelled &&
        !race.player.spin &&
        !race.player.recover &&
        !race.player.restart &&
        !race.player.off &&
        !(race.player.squashUntil > race.time),
    };
  raceEffects?.handleEvent(event, payload, race);
  worldSpectacles?.notify(event, payload, race);
  if (
    event === "driftTier" ||
    event === "driftRelease" ||
    event === "trickLanded"
  ) {
    highlights.record(event, payload);
    if (
      leapUI.handle(event, payload, race.time) &&
      $("message").dataset.cue === "boost"
    ) {
      callouts.clear();
      until = clock;
      write("message", "");
    }
  }
  const own = payload.actorId == null || payload.actorId === 0;
  if (event === "squash" || event === "popUp") {
    const targeted = payload.targetIds?.includes(0);
    const ourRecovery =
      event === "popUp" && playerSquashedTargets[payload.actorId];
    if (event === "popUp") playerSquashedTargets[payload.actorId] = false;
    if (!own && !targeted && !ourRecovery) return;
    if (event === "squash") {
      if (own)
        for (const id of payload.targetIds ?? [])
          playerSquashedTargets[id] = true;
      hudMotion.showSquashSplat(payload.endsAt);
      if (!reducedMotion) director.hit("squash");
    } else hudMotion.react("popUp");
    audio.cue(event, payload);
    announce(
      event,
      event === "popUp"
        ? "BOING!"
        : targeted
          ? "Squished! Spring back!"
          : "SPLAT!",
      0.85,
    );
    return;
  }
  if (event === "itemAwarded" || event === "itemUsed") {
    if (own) {
      if (event === "itemAwarded") {
        const gates = weatherEligibility(
          payload.serial,
          race.player.itemAwardedAt,
        );
        reveal.award(
          {
            ...payload,
            time: race.time,
            charges: race.player.itemCharges,
            eligibleIds: revealPool(race.rank, gates),
          },
          presentation(),
        );
      } else displaySlot();
      if (event === "itemUsed")
        audio.cue(event, { ...payload, remaining: race.player.itemCharges });
    }
    return;
  }
  if (
    event === "weatherWarn" ||
    event === "weatherHit" ||
    event === "weatherBlocked"
  ) {
    showWeatherWarning($("weatherWarning"), race.pendingWeather, race.time, 0);
    const targeted = payload.targetIds?.includes(0);
    if (!targeted && !own) return;
    if (event === "weatherHit" && payload.targetIds?.length) {
      if (targeted || own) hudMotion.react(payload.itemId, payload);
      if (!reducedMotion && payload.itemId === "bloom") director.hit("bloom");
      if (payload.itemId === "bloom")
        for (const id of payload.targetIds)
          regrowAt[id] = payload.endsAt ?? race.cars[id]?.shrinkUntil ?? 0;
    }
    audio.cue(event, payload);
    announce(
      event,
      event === "weatherWarn"
        ? targeted
          ? "◉ Protect your car!"
          : (items[payload.itemId] ?? "Weather") + "!"
        : event === "weatherBlocked"
          ? targeted
            ? "◉ Saved!"
            : "◉ They blocked it!"
          : targeted
            ? "◉ Ride it out!"
            : payload.itemId === "bloom"
              ? "Tiny racers ahead!"
              : "Ray landed!",
      Math.max(0.95, (payload.endsAt ?? race.time) - race.time),
    );
    return;
  }
  if (!own) return;
  // All racers' visuals were routed above; only Levi gets sound/camera cues.
  // These callbacks never grant boosts, alter flight or advance race time.
  if (
    event === "takeoff" ||
    event === "trickLanded" ||
    event === "driftTier" ||
    event === "driftRelease" ||
    event === "archBroken"
  ) {
    if (event === "driftRelease" && !(payload.seconds > 0)) return;
    audio.cue(
      event === "trickLanded" && !payload.boosted ? "landed" : event,
      payload,
    );
    if (!reducedMotion) director.hit(event, payload);
    return;
  }
  if (event === "starBoost") starFlash = 1.25;
  if (event === "pickup") return; // itemAwarded owns the roulette; flourish sounds at settle.
  if (event === "star") {
    audio.cue("star", { stars: race.stars });
    return;
  }
  if (event === "bump") {
    kick = reducedMotion ? 0 : 0.18;
    audio.cue("bump");
    return;
  }
  if (event === "landed") {
    if (!reducedMotion) director.hit("landed");
    audio.cue("landed");
    return;
  }
  const titles = {
    starBoost: "★ 5 stars! Turbo!",
    ghost: "Mist Fold!",
    vault: "Spring Fin!",
    magnet: "Star Kite!",
    jump: "Big air!",
    recover: "Steer to rejoin",
    cut: "Shortcut!",
    warp: "Hyper lane!",
    blocked: "◉ Saved!",
    pulse: "Echo Drum!",
    shield: "Reef Wrap!",
    dizzy: "Spin out!",
    banana: "Seed dropped!",
    throw: "Seed toss!",
    slip: "Got ’em!",
    boost: "TURBO!",
    passed: "❯ Nice pass!",
    tailwind: "❯ Tailwind!",
    lap: race.lap === 3 ? "⚑ ⚑ ⚑ Final lap!" : "⚑ Lap " + race.lap,
  };
  if (!titles[event]) return;
  announce(event, titles[event]);
  // Item motifs are emitted once from itemUsed, not again for legacy callbacks.
  if (
    ![
      "ghost",
      "vault",
      "magnet",
      "pulse",
      "shield",
      "banana",
      "throw",
    ].includes(event)
  )
    audio.cue(event, payload);
}
const cars = race.cars.map((c, i) => {
  const m = car(c.color, i);
  scene.add(m);

  return m;
});
const regrowAt = new Float64Array(cars.length);
const playerSquashedTargets = new Array(cars.length).fill(false);
const effectPreferences = {
  gentleEffects: false,
  reducedMotion: false,
  particleScale: 1,
  qualityTier: 2,
  presentationTime: 0,
  paused: false,
};
const paintColors = [0xfc2038, 0x098bff, 0xffb500, 0xdc37ee];
let paint = 0,
  totalStars = 0;
try {
  totalStars = Number(localStorage.tidesStars) || 0;
  paint = Number(localStorage.tidesPaint) || 0;
} catch {}
const paintNames = ["Cherry", "Ocean blue", "Mango", "Grape"];
function nextPaint() {
  const next = 1 + Math.floor(totalStars / 10);
  return next < 4
    ? next * 10 - totalStars + " more ★ for " + paintNames[next]
    : "All paint unlocked!";
}
function paintCar() {
  $("bank").textContent = totalStars + " ★ saved  ·  " + nextPaint();
  const swatches = document.querySelectorAll("#paint button");
  swatches.forEach((b, i) => {
    b.disabled = totalStars < i * 10;
    b.textContent = b.disabled ? "★" + i * 10 : i === paint ? "✓" : "";
    b.setAttribute("aria-pressed", String(i === paint));
  });
  const geometry = cars[0].userData.body.children[0].geometry;
  const colors = geometry.attributes.color;
  const next = new T.Color(paintColors[paint]);
  for (const index of paintIndices)
    colors.setXYZ(index, next.r, next.g, next.b);
  colors.needsUpdate = true;
  race.player.color = paintColors[paint];
}
const paintIndices = [];
const bodyColors = cars[0].userData.body.children[0].geometry.attributes.color;
const red = new T.Color(paintColors[0]);
for (let i = 0; i < bodyColors.count; i++) {
  if (
    Math.abs(bodyColors.getX(i) - red.r) < 0.00001 &&
    Math.abs(bodyColors.getY(i) - red.g) < 0.00001
  )
    paintIndices.push(i);
}
document.querySelectorAll("#paint button").forEach(
  (b, i) =>
    (b.onclick = () => {
      paint = i;
      paintCar();
      try {
        localStorage.tidesPaint = paint;
      } catch {}
    }),
);
paintCar();
// Cosmetic-only meshes are created once, separate from physics and the camera.
let cosmetic = "none";
const roofFin = new T.Mesh(
  new T.ConeGeometry(0.55, 1.2, 3),
  new T.MeshStandardMaterial({ color: 0x55e8d0, emissive: 0x163e35 }),
);
roofFin.position.set(0, 2.5, 0.4);
roofFin.rotation.y = Math.PI / 2;
cars[0].userData.body.add(roofFin);
const trailGeometry = new T.OctahedronGeometry(0.14);
const trailMaterial = new T.MeshBasicMaterial({ color: 0x70fff1 });
const cosmeticTrail = new T.InstancedMesh(trailGeometry, trailMaterial, 16);
cosmeticTrail.name = "cosmetic-trail";
cosmeticTrail.frustumCulled = false;
cosmeticTrail.instanceMatrix.setUsage(T.DynamicDrawUsage);
cars[0].add(cosmeticTrail);
const cosmeticPoint = new T.Object3D();
function applyCosmeticPreview(id) {
  cosmetic = id;
}
function updateCosmetics(home) {
  roofFin.visible = cosmetic === "windFin";
  trailMaterial.color.setHex(cosmetic === "sparkTrail" ? 0xffd65c : 0x70fff1);
  cosmeticTrail.visible =
    (cosmetic === "wakeTrail" || cosmetic === "sparkTrail") &&
    (home || (!reducedMotion && race.player.v > 1));
  cosmeticTrail.count = cosmeticTrail.visible ? 16 : 0;
  for (let i = 0; i < cosmeticTrail.count; i++) {
    const phase = reducedMotion ? i / 16 : (clock * 1.8 + i / 16) % 1;
    cosmeticPoint.position.set(
      (i % 2 ? -1 : 1) * (0.8 + phase * 0.8),
      0.25 + (cosmetic === "sparkTrail" ? Math.sin(phase * Math.PI) * 0.5 : 0),
      2.3 + phase * 5,
    );
    cosmeticPoint.scale.setScalar(1 - phase * 0.7);
    cosmeticPoint.updateMatrix();
    cosmeticTrail.setMatrixAt(i, cosmeticPoint.matrix);
  }
  if (cosmeticTrail.visible) cosmeticTrail.instanceMatrix.needsUpdate = true;
}
const garage = createPassportView($("passport"), {
  onPreview: applyCosmeticPreview,
});
garage.render(passport.read());
const shape = new T.Shape();
for (let i = 0; i < 10; i++) {
  const a = (i * Math.PI) / 5,
    r = i % 2 ? 0.33 : 0.7;
  shape[i ? "lineTo" : "moveTo"](Math.sin(a) * r, Math.cos(a) * r);
}
shape.closePath();
const star = new T.ExtrudeGeometry(shape, {
  depth: 0.15,
  bevelThickness: 0.06,
  bevelSize: 0.04,
  bevelSegments: 2,
});
const starMat = new T.MeshStandardMaterial({
  color: 0xffcb00,
  emissive: 0xff8100,
  emissiveIntensity: 0.55,
});
const pickups = race.pickups.map((o) => {
  const m = new T.Group();
  scene.add(m);
  if (o.type === "star") m.add(new T.Mesh(star, starMat));
  if (o.type === "box") {
    const geo = new T.BoxGeometry(1.65, 1.65, 1.65);
    m.add(
      new T.Mesh(
        geo,
        new T.MeshStandardMaterial({ color: 0x5d28ff, emissive: 0x4300ba }),
      ),
      new T.LineSegments(
        new T.EdgesGeometry(geo),
        new T.LineBasicMaterial({ color: 0xffffff }),
      ),
    );
    for (let i = 0; i < 4; i++) {
      const q = label(m, "?", 1.5, 1.6, "#6322ec");
      q.rotation.y = (i * Math.PI) / 2;
      q.translateZ(0.84);
    }
  }
  if (o.type === "pad") {
    const pad = label(m, "❯❯❯", 4, 4, "#ff7600", "#fffa4a");
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = Math.PI / 2;
  }
  place(m, o.d, o.x, o.type === "pad" ? 0.05 : 1.2);
  return m;
});
// A short-lived spray at the actual box position shows who got there first.
const shards = new T.InstancedMesh(
  new T.OctahedronGeometry(0.16),
  new T.MeshBasicMaterial(),
  128,
);
shards.frustumCulled = false;
scene.add(shards);
const shard = new T.Object3D(),
  shardColor = new T.Color();
function bursts() {
  let count = 0;
  for (const box of race.pickups) {
    if (!box.readyAt) continue;
    const t = (race.time - box.readyAt + recharge) / 0.4;
    if (t < 0 || t >= 1) continue;
    const base = frame(box.d, box.x).p;
    for (let n = 0; n < 12 * quality.particleScale && count < 128; n++) {
      const a = (n * Math.PI) / 6;
      shard.position.copy(base);
      shard.position.x += Math.sin(a) * t * 2.2;
      shard.position.z += Math.cos(a) * t * 2.2;
      shard.position.y += 1.2 + (4 + (n % 3)) * t - 4 * t * t;
      shard.rotation.set(a, t * 10, a - t * 7);
      shard.scale.set(1 - t, 2 * (1 - t), 1 - t);
      shard.updateMatrix();
      shards.setMatrixAt(count, shard.matrix);
      shards.setColorAt(
        count++,
        shardColor.setHex(n % 2 ? 0xffffff : race.cars[box.collector].color),
      );
    }
  }
  shards.count = count;
  shards.visible = count > 0;
  if (count) {
    shards.instanceMatrix.needsUpdate = true;
    shards.instanceColor.needsUpdate = true;
  }
}
let route,
  centerX = 95,
  centerZ = 45,
  scale = 1;
function dot(d) {
  const { p } = frame(d);
  return [160 + (p.x - centerX) * scale, 160 + (p.z - centerZ) * scale];
}
function setup() {
  trackCards.forEach((card, i) =>
    card.setAttribute("aria-pressed", String(course === i)),
  );
  $("level").innerHTML =
    '<span class="bars">' +
    levels
      .map(
        (_, i) =>
          '<i style="height:' +
          (7 + i * 4) +
          "px;opacity:" +
          (level >= i ? 1 : 0.26) +
          '"></i>',
      )
      .join("") +
    "</span>" +
    levels[level] +
    " <span>›</span>";
  const path = Array.from(
    { length: 200 },
    (_, i) => frame((i * length) / 200).p,
  );
  const xs = path.map((p) => p.x),
    zs = path.map((p) => p.z);
  centerX = (Math.max(...xs) + Math.min(...xs)) / 2;
  centerZ = (Math.max(...zs) + Math.min(...zs)) / 2;
  scale =
    270 /
    Math.max(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...zs) - Math.min(...zs),
    );
  route = new Path2D();
  for (let i = 0; i <= 200; i++) route.lineTo(...dot((i * length) / 200));
  route.closePath();
  const key = "worldBest" + course + "_" + level;
  try {
    const time = localStorage[key];
    write("best", time ? "Best time  " + time + " s" : "");
  } catch {}
}
$("level").onclick = () => {
  level = (level + 1) % levels.length;
  setup();
};
const badges = cars.map((m, i) => {
  const el = document.createElement("div");
  el.className = "badge";
  $("hud").append(el);
  return el;
});
const sparks = Array.from({ length: 20 }, (_, i) => {
  const m = new T.Mesh(
    new T.BoxGeometry(0.075, 0.075, 0.38),
    new T.MeshBasicMaterial({ color: i % 2 ? 0xffab22 : 0xfff99b }),
  );
  cars[0].add(m);
  return m;
});
let lastBoard = "";
function leaderboard() {
  const order = race.order;
  const next = order
    .filter((c) => c.id && c.finish === null && c.d > race.player.d)
    .sort((a, b) => a.d - b.d || a.id - b.id)[0];
  const gap = next ? next.d - race.player.d : 0;
  const marker = $("nextRival");
  marker.hidden = !next || gap <= 25;
  if (!marker.hidden) {
    const direction =
      next.x < race.player.x - 1 ? "↖" : next.x > race.player.x + 1 ? "↗" : "↑";
    const key = next.id + ":" + Math.ceil(gap) + ":" + direction;
    if (marker.dataset.rival !== key) {
      marker.dataset.rival = key;
      marker.innerHTML =
        '<span class="gapArc">' +
        icon("car") +
        "</span><span><b>" +
        next.name +
        "</b> " +
        Math.ceil(gap) +
        " m</span><strong>" +
        direction +
        "</strong>";
      marker.style.setProperty("--rival", tint(next));
      marker.style.setProperty("--gap", Math.min(1, 25 / gap) * 360 + "deg");
    }
  }
  const labels = [];
  const signature = order.map((c) => c.id).join("") + race.player.color;
  if (lastBoard !== signature) {
    lastBoard = signature;
    $("board").innerHTML = order
      .map(
        (c, i) =>
          '<div class="' +
          (c.id ? "" : "mine") +
          '"><b>' +
          (i + 1) +
          '</b><span style="color:' +
          tint(c) +
          '">' +
          icon("car") +
          "</span>" +
          c.name +
          "</div>",
      )
      .join("");
  }
  cam.updateMatrixWorld();
  for (const [i, c] of order.entries()) {
    const el = badges[c.id],
      m = cars[c.id];
    el.hidden =
      !c.id ||
      race.player.airFrom != null ||
      !$("leapCallout").hidden ||
      !m.visible ||
      c.d - race.player.d < 5 ||
      c.d - race.player.d > 38 ||
      i > 2;
    if (el.hidden) continue;
    const v = m.position.clone();
    v.y += 3.2;
    v.project(cam);
    const x = ((v.x + 1) * innerWidth) / 2;
    let y = ((1 - v.y) * innerHeight) / 2;
    while (labels.some((l) => Math.abs(l.x - x) < 85 && Math.abs(l.y - y) < 26))
      y -= 27;
    labels.push({ x, y });
    el.style.left = x + "px";
    el.style.top = y + "px";
    el.style.borderColor = tint(c);
    writeBadge(el, i + 1 + "  " + c.name);
  }
}
function writeBadge(el, label) {
  if (el.textContent !== label) el.textContent = label;
}

function minimap() {
  map.clearRect(0, 0, 320, 320);
  for (const [w, c] of [
    [23, "#132041"],
    [11, "#fff"],
  ]) {
    map.lineWidth = w;
    map.strokeStyle = c;
    map.stroke(route);
  }
  for (let i = cars.length - 1; i >= 0; i--) {
    const c = race.cars[i];
    map.fillStyle = "#" + c.color.toString(16).padStart(6, "0");
    map.beginPath();
    if (i) map.arc(...dot(c.d), 9, 0, 7);
    else {
      const { x, z } = frame(c.d, c.x).p;
      map.save();
      map.translate(160 + (x - centerX) * scale, 160 + (z - centerZ) * scale);
      map.rotate(-c.heading);
      map.moveTo(0, -22);
      map.lineTo(16, 16);
      map.lineTo(0, 10);
      map.lineTo(-16, 16);
      map.closePath();
      map.restore();
    }
    map.lineWidth = 5;
    map.strokeStyle = i ? "#132041" : "white";
    map.stroke();
    map.fill();
  }
}
function layoutFinish() {
  const finish = mode === "finish",
    side = innerWidth > innerHeight && innerWidth >= 720;
  const portrait = innerHeight > innerWidth;
  $("overlay").style.background = finish ? "transparent" : "";
  $("overlay").style.backdropFilter = finish ? "none" : "";
  $("overlay").style.justifyItems = finish && side ? "end" : "";
  $("overlay").style.paddingRight = finish && side ? "3vw" : "";
  $("overlay").style.alignItems = finish && portrait ? "end" : "";
  $("overlay").style.paddingBottom = finish && portrait ? "2vh" : "";
  $("overlay").querySelector(".card").style.maxHeight =
    finish && portrait ? "70vh" : "";
  $("overlay").querySelector(".card").style.width =
    finish && side ? "min(58vw, 720px)" : "";
  // Compact the existing card so a phone has room for the winner and readable
  // results. C can move these presentation overrides into its finish layout.
  const compact = finish && portrait;
  $("headline").style.fontSize = compact ? "38px" : "";
  $("score").style.fontSize = compact ? "14px" : "";
  $("score").style.margin = compact ? "8px 0" : "";
  $("results").style.fontSize = compact ? "14px" : "";
  $("results").style.margin = compact ? "8px auto" : "";
  $("again").style.fontSize = compact ? "24px" : "";
  $("again").style.minHeight = compact ? "48px" : "";
  $("exit").style.margin = compact ? "6px auto 0" : "";
  $("exit").style.minHeight = compact ? "48px" : "";
  const finishCar = $("finishHighlight").querySelector(".finishCar .glyph");
  if (finishCar) {
    finishCar.style.width = compact ? "40px" : "";
    finishCar.style.height = compact ? "40px" : "";
  }
}
function setMode(m) {
  mode = m;
  if (m === "home" || m === "count" || m === "finish") leapUI.reset();
  if (m !== "race") clearKeys();
  $("pauseKeys").parentElement.hidden = m !== "pause";
  $("pauseEasy").parentElement.hidden = m !== "pause";
  $("overlay").querySelector(".raceSettings").hidden = m !== "pause";
  if (m === "pause") $("finishHighlight").hidden = true;
  $("home").hidden = m !== "home";
  $("hud").hidden = !["race", "count"].includes(m);
  $("overlay").hidden = !["pause", "finish"].includes(m);
  // Leave the finish camera visible beside C's card. Next is live immediately.
  layoutFinish();
  $("pause").hidden = m !== "race";
  if (m === "home") {
    hudMotion.reset();
    setup();
  }
}
function start() {
  sound();
  if (mode === "finish" && cup.round < courses.length)
    loadTrack((course + 1) % courses.length);
  else cup = new Cup();
  setup();
  race = new Race(
    length,
    notify,
    tuning[level],
    bend,
    course,
    (d) => frame(d).yaw,
    { settings: preferences },
  );
  for (const car of race.cars) {
    car.squashUntil = 0;
    car.squashedBy = null;
  }
  const featureStars = featureStarPositions(length, course);
  race.pickups
    .filter((o) => o.type === "star")
    .slice(0, featureStars.length)
    .forEach((star, i) => Object.assign(star, featureStars[i]));
  hudMotion.reset();
  playerSquashedTargets.fill(false);
  callouts.clear();
  raceId = crypto.randomUUID();
  highlights = createHighlightTracker();
  highlights.update(race);
  reveal.reset();
  $("finishHighlight").hidden = true;
  showWeatherWarning($("weatherWarning"), [], 0);
  cam.fov = cam.aspect > 1 ? 61 : 73;
  chaseFov = cam.fov;
  chaseYaw = race.player.heading;
  starFlash = 0;
  kick = 0;
  regrowAt.fill(0);
  director.reset(reducedMotion);
  paintCar();
  pickups.forEach((m, i) => {
    const o = race.pickups[i];
    place(m, o.d, o.x, o.type === "pad" ? 0.05 : 1.2);
  });
  write(
    "stage",
    courses[course] + "  •  " + (cup.round + 1) + "/" + courses.length,
  );
  $("results").hidden = true;
  launchReady = false;
  count = 3;
  lastCount = 0;
  until = 0;
  setMode("count");
}
function pause() {
  if (mode === "pause") {
    setMode("race");
    return;
  }
  if (mode !== "race") return;
  $("headline").textContent = "Pit stop";
  $("subtitle").textContent = "WORLD CUP";
  $("score").textContent =
    preferences.controls === "easy"
      ? "Hold a hard turn to charge. Straighten up to boost! Shift works too."
      : "Hold Shift and steer. Release Shift to boost.";
  $("again").textContent = "Resume";
  setMode("pause");
}
function position() {
  return race.rank + (["", "st", "nd", "rd"][race.rank] || "th");
}
function celebrate() {
  if (reducedMotion) return;
  for (let i = 0; i < 80; i++) {
    const paper = document.createElement("i");
    paper.className = "confetti";
    paper.style.left = Math.random() * 100 + "%";
    paper.style.background = ["#ff3070", "#29efff", "#ffe500", "#89fb36"][
      i % 4
    ];
    $("overlay").append(paper);
    const fall = paper.animate(
      [
        { transform: "translateY(-5vh)" },
        {
          transform:
            "translateY(110vh) rotate(" + Math.random() * 1200 + "deg)",
        },
      ],
      { duration: 1500 + Math.random() * 2000, delay: Math.random() * 650 },
    );
    fall.onfinish = () => paper.remove();
  }
}
function finish() {
  if (!raceId || finishedRaceId === raceId) return;
  finishedRaceId = raceId;
  director.finish(race.order[0].id);
  celebrate();
  setMode("finish");
  const t = race.time.toFixed(2);
  const key = "worldBest" + course + "_" + level;
  const standings = cup.record(race.order);
  const final = cup.round === courses.length;
  $("results").hidden = false;
  $("results").innerHTML = standings
    .map(
      (c, i) =>
        '<div class="' +
        (c.id ? "" : "mine") +
        '"><b>' +
        (i + 1) +
        '</b><i style="background:' +
        tint(c) +
        '"></i>' +
        c.name +
        "<span>+" +
        points[race.order.indexOf(c)] +
        "</span><strong>" +
        cup.scores[c.id] +
        (cup.scores[c.id] === 1 ? " pt" : " pts") +
        "</strong></div>",
    )
    .join("");

  const before = Math.min(3, Math.floor(totalStars / 10));
  totalStars += race.stars;
  const unlocked = Math.min(3, Math.floor(totalStars / 10)) - before;
  try {
    localStorage.tidesStars = totalStars;
  } catch {}
  paintCar();
  const reward = passport.recordFinish({
    raceId,
    course,
    stars: race.stars,
    finished: true,
  });
  garage.render(reward.record);
  showFinish({
    highlightElement: $("finishHighlight"),
    nextButton: $("again"),
    place: race.rank,
    stats: {
      ...highlights.read(race.stars),
      longestJumpMetres: race.player.longestJumpDistance,
    },
    final,
    reducedMotion,
  });
  layoutFinish();
  let record = false;
  try {
    if (!localStorage[key] || +localStorage[key] > race.time) {
      localStorage[key] = t;
      record = true;
    }
  } catch {}
  $("subtitle").textContent =
    (final
      ? "WORLD CUP • FINAL"
      : courses[course].toUpperCase() + " • CUP STANDINGS") +
    (record ? " • NEW BEST" : "");
  $("headline").textContent = final
    ? standings[0].id === 0
      ? "Cup champion!"
      : "Cup place #" + (standings.indexOf(race.player) + 1)
    : race.rank === 1
      ? "Race winner!"
      : position() + " place!";
  const prizes = paintNames.slice(before + 1, before + unlocked + 1);
  const boosts = Math.floor(race.stars / 5);
  $("score").textContent =
    t +
    " seconds  •  " +
    race.stars +
    " ★  •  " +
    boosts +
    " star turbo" +
    (boosts === 1 ? "" : "s") +
    "\n" +
    (prizes.length ? "Unlocked " + prizes.join(", ") + "!  " : "") +
    totalStars +
    " ★ saved  •  " +
    nextPaint();
  $("again").textContent = final
    ? "New cup"
    : "Next • " + courses[(course + 1) % courses.length];
  audio.cue("finish", { raceComplete: true });
}
$("play").disabled = false;
$("play").textContent = "Race!  ▶";
$("play").onclick = start;
$("again").onclick = () => (mode === "pause" ? pause() : start());
$("exit").onclick = () => setMode("home");
$("pause").onclick = pause;
$("audio").onclick = () => {
  preferences = writeSettings({ ...preferences, muted: !preferences.muted });
  audio.setMuted(preferences.muted);
  $("audio").innerHTML = icon(preferences.muted ? "mute" : "sound");
  $("audio").setAttribute("aria-pressed", String(!preferences.muted));
  if (!preferences.muted) {
    sound();
    audio.cue("horn");
  }
};
function useItem() {
  if (mode !== "race" || !race.item) return;
  reveal.press(() => race.use());
  displaySlot();
}
$("item").onclick = useItem;
window.addEventListener("keydown", (e) => {
  if (e.repeat || keys.has(e.code) || $("guide").open) return;
  if (mode === "count" || shot.phase === "dive") director.skip();
  if (
    e.code === "Enter" &&
    e.target.closest("button") &&
    !["play", "again"].includes(e.target.id) &&
    e.target.matches(":focus-visible")
  )
    return;
  if (mode === "count" && drivingKeys.gas.includes(e.code) && count <= 1)
    launchReady = true;
  if (e.code === "Escape" || e.code === "KeyP") pause();
  if (e.code === "Enter" && ["home", "finish"].includes(mode)) {
    e.preventDefault();
    start();
    return;
  }
  if (e.code === "Space" && ["race", "count"].includes(mode))
    e.preventDefault();
  if (localPlay.keydown(e.code, { ...preferences, repeat: e.repeat }))
    e.preventDefault();
  press(e.code);
});
function press(code) {
  if (mode === "race" && drivingKeys.gas.includes(code) && !race.player.recover)
    race.player.restart = false;
  keys.add(code);
  showPressedKeys();
}
function release(code) {
  if (localPlay.keyup(code)) showPressedKeys();
}
function clearKeys() {
  localPlay.clear();
  showPressedKeys();
}
window.addEventListener("keyup", (e) => release(e.code));
window.addEventListener(
  "pointerdown",
  () => {
    if (mode === "count" || shot.phase === "dive") director.skip();
  },
  { capture: true },
);
window.addEventListener("blur", () => {
  clearKeys();
  if (mode === "race") pause();
});
for (const [id, key] of [
  ["gas", "TouchGas"],
  ["left", "ArrowLeft"],
  ["right", "ArrowRight"],
  ["drift", "ShiftLeft"],
]) {
  const el = $(id);
  el.onpointerdown = (e) => {
    el.setPointerCapture(e.pointerId);
    if (key === "TouchGas" && mode === "count" && count <= 1)
      launchReady = true;
    press(key);
  };
  el.onlostpointercapture = () => release(key);
}
const held = (...list) => list.some((k) => keys.has(k));
// Easy driving (the default) is for small hands: steer with the arrows, hold
// Space with a thumb for gas, and tap up to use the item.
const controlSchemes = {
  easy: { gas: ["Space", "KeyW", "TouchGas"], item: ["ArrowUp"] },
  classic: { gas: ["ArrowUp", "KeyW", "TouchGas"], item: ["Space"] },
};
let drivingKeys = {
  brake: ["ArrowDown", "KeyS"],
  left: ["ArrowLeft", "KeyA"],
  right: ["ArrowRight", "KeyD"],
};
const keyCaps = [...$("keyGuide").querySelectorAll("[data-action]")];
function showPressedKeys() {
  for (const cap of keyCaps)
    cap.classList.toggle("held", held(...drivingKeys[cap.dataset.action]));
}
const keySettings = [$("pauseKeys"), $("helpKeys")];
function setGuide(show) {
  $("keyGuide").hidden = !show;
  $("tips").hidden = !show;
  for (const input of keySettings) input.checked = show;
}
setGuide(preferences.showKeys);
for (const input of keySettings)
  input.onchange = () => {
    preferences = writeSettings({ ...preferences, showKeys: input.checked });
    setGuide(preferences.showKeys);
  };
const easySettings = [$("pauseEasy"), $("helpEasy")];
function setControls(scheme) {
  drivingKeys = { ...drivingKeys, ...controlSchemes[scheme] };
  document.documentElement.dataset.controls = scheme;
  for (const input of easySettings) input.checked = scheme === "easy";
  $("upCap").dataset.action = scheme === "easy" ? "item" : "gas";
  displaySlot();
  showPressedKeys();
}
setControls(preferences.controls);
for (const input of easySettings)
  input.onchange = () => {
    preferences = writeSettings({
      ...preferences,
      controls: input.checked ? "easy" : "classic",
    });
    clearKeys();
    setControls(preferences.controls);
  };
// Keep guide and pit-stop controls paired; settings.mjs owns persistence.
for (const [key, ids] of Object.entries({
  pitCrew: ["pausePitCrew", "helpPitCrew"],
  rejoinAssist: ["pauseRejoin", "helpRejoin"],
  gentleEffects: ["pauseGentle", "helpGentle"],
})) {
  const inputs = [
    ...new Set([
      ...ids.map($).filter(Boolean),
      ...document.querySelectorAll(`[data-setting="${key}"]`),
    ]),
  ];
  for (const input of inputs) {
    input.checked = preferences[key];
    input.onchange = () => {
      preferences = writeSettings({ ...preferences, [key]: input.checked });
      inputs.forEach((other) => (other.checked = preferences[key]));
      race.settings = { ...preferences };
      race.assist = preferences.rejoinAssist;
      clearKeys();
      updateMotion();
    };
  }
}
updateMotion();
window.addEventListener(
  "pagehide",
  () => {
    audio.dispose();
    hudMotion.dispose();
    leapUI.dispose();
    worldSpectacles?.dispose();
    raceEffects?.dispose();
    renderer.setAnimationLoop(null);
    postTarget.dispose();
    postGeometry.dispose();
    postMaterial.dispose();
    renderer.dispose();
  },
  { once: true },
);

function write(id, v) {
  if ($(id).textContent === v) return;
  $(id).textContent = v;
  if (id === "rank") hudMotion.positionChanged();
  else if (id === "stars") hudMotion.starBurst();
  else if (id === "message" && v) hudMotion.callout();
}
function update(dt) {
  const p = race.player;
  cameraInput.paused = mode === "pause";
  cameraInput.reducedMotion = reducedMotion;
  cameraInput.airborne = p.airFrom != null || p.trick != null;
  cameraInput.height = p.height;
  director.advance(dt, cameraInput);
  clock += shot.dt;
  const steer = +held(...drivingKeys.right) - held(...drivingKeys.left);
  if (mode === "count") {
    count -= dt;
    if (Math.ceil(count) !== lastCount) {
      lastCount = Math.ceil(count);
      hudMotion.countdownTick(lastCount);
      audio.cue(lastCount ? "countdown" : "go");
      write("message", String(lastCount || "GO!"));
      if (count <= 0) {
        divePosition.copy(cam.position);
        diveAim.copy(cameraAim);
        director.go();
        until = clock + 0.7;
        if (launchReady && held(...drivingKeys.gas)) {
          race.boost = 0.8;
          write("message", "Perfect start!");
        }
        setMode("race");
      }
    }
  }
  if (mode === "race") {
    const input = raceInput;
    input.steer = steer;
    input.gas = held(...drivingKeys.gas);
    input.brake = held(...drivingKeys.brake);
    input.drift = held("ShiftLeft", "ShiftRight");
    input.autoDrift = preferences.controls === "easy";
    for (let left = dt; left > 0; left -= 1 / 120)
      race.step(Math.min(left, 1 / 120), input);
    highlights.update(race);
    starFlash = Math.max(0, starFlash - dt);
    const callout = callouts.text(race.time);
    if (callout || clock > until)
      write(
        "message",
        callout ||
          (p.restart && !p.recover
            ? "Steer to rejoin"
            : p.v < 0.1 && !input.gas
              ? "Hold gas to drive"
              : ""),
      );
    if (race.finished) finish();
  }
  leapUI.update(race.time, reducedMotion);
  engineInput.active = mode === "race";
  engineInput.boosted = race.boost > 0;
  engineInput.drifting = p.drifting ?? race.charge > 0;
  engineInput.driftTier = p.driftTier ?? 0;
  audio.updateEngine(p.v, engineInput);
  for (let i = 0; i < regrowAt.length; i++) {
    if (regrowAt[i] && race.time >= regrowAt[i]) {
      regrowAt[i] = 0;
      if (i === 0 || Math.abs(race.cars[i].d - p.d) < 35) {
        audio.cue("regrow");
        if (i === 0) announce("regrow", "Full size!", 0.8);
      }
    }
  }
  const home = mode === "home",
    wide = cam.aspect > 1;
  kick = Math.max(0, kick - shot.dt);
  sparks.forEach((m, i) => {
    const phase = (clock * 4 + i * 0.17) % 1;
    m.visible =
      !reducedMotion &&
      !home &&
      !p.drifting &&
      i < 20 * quality.particleScale &&
      (kick > 0 || p.off);
    m.material.color.setHex(
      p.off
        ? [0xffce71, 0xd96524, 0xff42ec, 0xfaffff][course]
        : i % 2
          ? 0xffab22
          : 0xfff99b,
    );
    m.position.set(
      (i % 2 ? -1 : 1) * (1.2 + phase * 0.6),
      0.12 + phase * (0.3 + (i % 4) * 0.19),
      1.5 + phase * 2.6,
    );
  });
  const boosted = mode === "race" && race.boost > 0 && p.v > 34 && !p.recover;
  $("speedlines").hidden = !boosted || reducedMotion;
  $("speedlines").style.opacity = String(
    boosted ? 0.16 + Math.min(1, (p.v - 34) / 7) * 0.14 : 0,
  );
  for (const [i, m] of cars.entries()) {
    const c = race.cars[i];
    const gap =
      T.MathUtils.euclideanModulo(c.d - p.d + length / 2, length) - length / 2;
    m.visible =
      mode === "finish"
        ? i === shot.winnerId
        : !i || (!home && gap >= -2.4 && gap < 180);
    // Global weather needs current world anchors even for racers culled from view.
    place(
      m,
      home
        ? -12
        : c.d +
            (mode === "finish" && !reducedMotion
              ? Math.min(8, shot.time * Math.min(c.v, 30))
              : 0),
      home ? 0 : c.x,
      0.025 + (home ? 0 : c.height),
      home ? 0 : reducedMotion ? c.yaw : c.turn,
    );
    if (!reducedMotion && !home && c.height) m.rotateX(c.lift * 0.018);
    m.userData.shadow.visible = home || !c.height;
  }
  effectPreferences.gentleEffects = preferences.gentleEffects;
  effectPreferences.reducedMotion = reducedMotion;
  effectPreferences.particleScale = quality.particleScale;
  effectPreferences.qualityTier = quality.tier;
  effectPreferences.presentationTime = clock;
  effectPreferences.paused = mode === "pause";
  if (home) {
    raceEffects?.dispose();
    raceEffects = null;
  } else {
    // A owns the intact giant arch; C owns its single pooled debris burst.
    raceEffects ??= createRaceEffects(scene, cars, {
      archDebrisOnly: true,
    });
    raceEffects.update(race, shot.dt, effectPreferences);
  }
  updateCosmetics(home);
  displaySlot();
  showWeatherWarning($("weatherWarning"), race.pendingWeather, race.time, 0);
  pickups.forEach((m, i) => {
    const o = race.pickups[i],
      delta = T.MathUtils.euclideanModulo(o.d - p.d, length);
    m.visible =
      !home &&
      delta < 140 &&
      available(o, race.time) &&
      (o.taken !== Math.floor(p.d / length) || o.d < p.d % length);
    if (m.visible && o.type !== "pad") {
      if (o.type === "box") {
        const age = race.time - (o.readyAt ?? -1);
        m.scale.setScalar(
          !reducedMotion && age < 0.28
            ? 0.12 + 0.88 * Math.sin(((age / 0.28) * Math.PI) / 2)
            : 1,
        );
        m.rotation.z = reducedMotion ? 0 : 0.15 * Math.sin(clock * 2 + i);
        m.rotation.x = 0.12;
      }

      const pull = o.type === "star" && p.magnet && delta < 23;
      const point = frame(
        o.d,
        pull ? o.x + (p.x - o.x) * (1 - delta / 23) : o.x,
      ).p;
      m.position.x = point.x;
      m.position.z = point.z;
      m.rotation.y = reducedMotion ? 0 : clock * (o.type === "star" ? 2 : 0.72);
      m.position.y =
        frame(o.d).p.y +
        1.4 +
        (reducedMotion ? 0 : 0.16 * Math.sin(clock * 3 + i));
    }
  });
  if (home || reducedMotion) shards.visible = false;
  else bursts();
  if (home) {
    const base = cars[0].position;
    cam.fov = wide ? 41 : Math.min(79, 36 / cam.aspect);
    cam.position
      .copy(base)
      .add(
        cameraDirection.set(
          -5.8 + (reducedMotion ? 0 : 0.45 * Math.sin(clock * 0.5)),
          3.15,
          -6.1,
        ),
      );
    cameraAim.copy(base).y += 0.95;
    cam.lookAt(cameraAim);
    cam.setViewOffset(
      innerWidth,
      innerHeight,
      wide ? -innerWidth * 0.205 : 0,
      wide ? -innerHeight * 0.005 : -innerHeight * 0.13,
      innerWidth,
      innerHeight,
    );
  } else {
    cam.clearViewOffset();
    chaseFov = boostFov(
      chaseFov,
      wide,
      boosted,
      mode === "pause" ? 0 : dt,
      reducedMotion,
    );
    cam.fov = chaseFov;
    // Follow the actual driver, independent of upcoming bends and spin animations.
    chaseYaw += angle(p.heading - chaseYaw) * (1 - Math.exp(-12 * shot.dt));
    const base = frame(p.d, p.x);
    const direction = cameraDirection.set(
      -Math.sin(chaseYaw),
      0,
      -Math.cos(chaseYaw),
    );
    const slope = Math.sin(base.pitch) * Math.cos(chaseYaw - base.yaw);
    const distance = 7.7 + shot.pullback;
    const lookAhead = 7 + shot.pullback * 0.55;
    chasePosition.copy(base.p).addScaledVector(direction, -distance);
    chasePosition.y += 4.45 - distance * slope + p.height + shot.pullback * 0.3;
    chaseAim.copy(base.p).addScaledVector(direction, lookAhead);
    chaseAim.y +=
      0.7 + lookAhead * slope + p.height * (1 - shot.pullback * 0.0375);
    cam.position.copy(chasePosition);
    cameraAim.copy(chaseAim);
    if (shot.phase === "flyover" && mode === "count") {
      const t = clamp(shot.age / 3, 0, 1),
        ease = t * t * (3 - 2 * t);
      const fly = frame(length * 0.08 * (1 - ease));
      const look = frame(length * 0.08 * (1 - ease) + 18);
      cameraDirection.set(-Math.sin(fly.yaw), 0, -Math.cos(fly.yaw));
      cam.position.copy(fly.p).addScaledVector(cameraDirection, -12);
      cam.position.y += 24 - ease * 14;
      cameraAim.copy(look.p).y += 0.8;
      cam.fov = wide ? 64 : 73;
    } else if (shot.phase === "dive") {
      const t = clamp(shot.age / 0.65, 0, 1),
        ease = 1 - (1 - t) ** 3;
      cam.position.lerpVectors(divePosition, chasePosition, ease);
      cameraAim.lerpVectors(diveAim, chaseAim, ease);
    } else if (mode === "finish") {
      // The real result is already banked. Only these meshes coast in slow time;
      // race distances, ranking, timers and rewards are never touched.
      const winner = race.cars[shot.winnerId],
        base = cars[shot.winnerId].position;
      const orbit = reducedMotion ? 0 : Math.min(shot.age, 3.2) / 3.2;
      const yaw = winner.heading + 0.4 + orbit * 1.35;
      const radius = wide ? 7.7 : 13.2;
      cam.position
        .copy(base)
        .add(
          cameraDirection.set(
            Math.sin(yaw) * radius,
            wide ? 3.7 : 6,
            Math.cos(yaw) * radius,
          ),
        );
      cameraAim.copy(base).y += 1.0;
      cam.fov = wide ? 47 : 62;
      if (wide && innerWidth >= 720)
        cam.setViewOffset(
          innerWidth,
          innerHeight,
          innerWidth * 0.27,
          0,
          innerWidth,
          innerHeight,
        );
      else if (!wide)
        cam.setViewOffset(
          innerWidth,
          innerHeight,
          0,
          innerHeight * 0.34,
          innerWidth,
          innerHeight,
        );
    }
    if (!reducedMotion && mode === "race" && shot.phase === "chase") {
      cam.position.addScaledVector(direction, shot.punch * 0.48);
      cam.position.x += kick * Math.sin(clock * 90) + shot.shake;
      cam.position.y += shot.bounce;
      cameraAim.y -= shot.bounce * 0.7 + shot.punch * 0.4;
      cam.fov = clamp(cam.fov + shot.zoom, wide ? 54 : 66, wide ? 90 : 79);
    }
    cam.lookAt(cameraAim);
    // Keep the horizon level through drifts, storms and flight.

    leaderboard();
    write(
      "effect",
      p.squashUntil > race.time
        ? "Squished!"
        : p.shrinkUntil > race.time
          ? "Tiny! " + Math.ceil(p.shrinkUntil - race.time)
          : p.height
            ? "Airborne"
            : p.recover
              ? "Recovering"
              : p.off
                ? ["Sand", "Gravel", "Static", "Snow"][course]
                : p.zone === "ice"
                  ? "Thin ice"
                  : p.ghost
                    ? "Mist Fold " + Math.ceil(p.ghost)
                    : p.magnet
                      ? "Star Kite " + Math.ceil(p.magnet)
                      : p.shield > 0
                        ? "◉ Reef Wrap " + Math.ceil(p.shield)
                        : p.draft
                          ? "» Drafting"
                          : race.charge > 0.1
                            ? "Drifting"
                            : "",
    );
    minimap();
    write("rank", position());
    write("lap", "Lap " + race.lap + "/3");
    write("stars", String(race.stars));
    const filled = starFlash ? 5 : race.stars % 5;
    if ($("meter").dataset.fill !== String(filled)) {
      $("meter").dataset.fill = String(filled);
      $("meter").innerHTML = Array.from(
        { length: 5 },
        (_, i) =>
          '<span class="' +
          (i < filled ? "earned" : "") +
          '">' +
          icon("star") +
          "</span>",
      ).join("");
    }
    write("reward", starFlash ? "TURBO!" : 5 - filled + " to turbo");

    write("speed", String(Math.round(p.v * 3.6)));
    $("dial").style.setProperty("--speed", Math.min(275, p.v * 5) + "deg");
    $("charge").firstElementChild.style.width = (race.charge / 1.5) * 100 + "%";
    displaySlot();
  }
  cam.updateProjectionMatrix();
  weather.visible = !reducedMotion && (course === 3 || course === 1);
  weather.geometry.setDrawRange(0, Math.floor(900 * quality.particleScale));
  if (weather.visible) {
    weather.position.copy(cam.position);
    const points = weather.geometry.attributes.position;
    const snow = course === 3;
    weather.material.color.setHex(snow ? 0xffffff : 0xffc068);
    weather.material.size = snow ? 0.085 : 0.045;
    for (let i = 0; i < points.count; i++) {
      points.setY(
        i,
        ((points.getY(i) + 30 - shot.dt * (snow ? 2.3 : 0.4)) % 20) - 10,
      );
      points.setX(
        i,
        ((points.getX(i) + 48 + shot.dt * (snow ? 1 : 4)) % 32) - 16,
      );
    }
    points.needsUpdate = true;
  }
  if (keyLight) {
    keyLight.intensity = keyLightIntensity * (1 + shot.flash);
    keyLight.color.copy(keyLightColor).lerp(lightningColor, shot.flash);
  }
  postUniforms.glow.value = course === 2 ? 0.22 : boosted ? 0.18 : 0.09;
  postUniforms.boost.value = boosted ? clamp((p.v - 34) / 7, 0, 1) : 0;
  postUniforms.vignette.value =
    mode === "finish" ? 0.19 : boosted ? 0.14 : 0.07;
  worldSpectacles?.update(race, shot.dt, effectPreferences);
  renderFrame();
}
setMode("home");
const flurry = new T.BufferGeometry();
flurry.setAttribute(
  "position",
  new T.Float32BufferAttribute(
    Array.from(
      { length: 2700 },
      (_, i) => (Math.random() - 0.5) * [32, 20, 42][i % 3],
    ),
    3,
  ),
);
const weather = new T.Points(
  flurry,
  new T.PointsMaterial({
    color: 0xffffff,
    size: 0.08,
    transparent: true,
    opacity: 0.73,
    depthWrite: false,
  }),
);
scene.add(weather);
let last = performance.now();
renderer.setAnimationLoop((t) => {
  if (mode === "race" && !document.hidden && quality.sample(t - last)) resize();
  update(clamp((t - last) / 1000, 0, 0.1));
  last = t;
});
