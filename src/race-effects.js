import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { frame } from "./world.js";
import { createCarAnimator } from "./car-anim.js";
import { featuresForCourse } from "./course-features.mjs";
import {
  BLOOM_WARNING_SECONDS,
  TEMPEST_WARNING_SECONDS,
  TEMPEST_SPEED_RATIO,
  PULSE_SECONDS,
  PULSE_RADIUS,
  SEED_FLIGHT_SECONDS,
  SEED_MAX_ACTIVE,
  SEED_LATERAL_RADIUS,
  SEED_LONGITUDINAL_RADIUS,
} from "./item-spec.mjs";

export const MAX_EFFECT_PARTICLES = 256;
export const MAX_WEATHER_VISUALS = 1;
export const MAX_FOAM_CHUNKS = 72;
export const FOAM_BURST_SECONDS = 0.6;
const NO_PREFS = Object.freeze({});
const FOAM_BLOCKS_PER_ARCH = 24;
const PI = Math.PI;
const palette = {
  foam: 0xe9fff5,
  teal: 0x32ebc9,
  copper: 0xffad4b,
  sand: 0xffe6b0,
  coral: 0xff769a,
  violet: 0xbca0ff,
  amber: 0xffc55c,
};

// All sculpting happens during creation. Each sculpt becomes one instanced
// draw call, including its differently coloured facets and ribs.
function sculpt(draw) {
  const parts = [];
  const transform = new T.Object3D();
  const color = new T.Color();
  draw(
    (source, tint, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
      const geo = source.index ? source.toNonIndexed() : source.clone();
      source.dispose();
      transform.position.set(x, y, z);
      transform.scale.set(sx, sy, sz);
      transform.rotation.set(rx, ry, rz);
      transform.updateMatrix();
      geo.applyMatrix4(transform.matrix);
      geo.deleteAttribute("uv");
      const colors = new Float32Array(geo.attributes.position.count * 3);
      color.setHex(tint);
      for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
      geo.setAttribute("color", new T.BufferAttribute(colors, 3));
      parts.push(geo);
    },
  );
  const result = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return result;
}
function facets(points, colors) {
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(points.flat(), 3));
  geo.setAttribute(
    "color",
    new T.Float32BufferAttribute(
      colors.flatMap((c) => new T.Color(c).toArray()),
      3,
    ),
  );
  geo.computeVertexNormals();
  return geo;
}
function sailGeometry() {
  return facets(
    [
      [0, 3.6, 0],
      [-1.5, 0, 0.5],
      [0, 0.3, -0.6],
      [0, 3.6, 0],
      [0, 0.3, -0.6],
      [1.5, 0, 0.5],
    ],
    [0xffdd83, 0xff742e, 0xb74728, 0xffdd83, 0xb74728, 0xff9b42],
  );
}
function kiteGeometry() {
  return sculpt((add) => {
    const cloth = new T.Shape();
    cloth.moveTo(0, 1.3);
    cloth.lineTo(0.9, 0);
    cloth.lineTo(0, -1.3);
    cloth.lineTo(-0.9, 0);
    cloth.closePath();
    add(new T.ShapeGeometry(cloth), 0xffed89, 0, 0, 0);
    add(new T.CylinderGeometry(0.025, 0.025, 2.7, 4), 0xff769a, 0, 0, 0.03);
    add(
      new T.CylinderGeometry(0.025, 0.025, 1.8, 4),
      0xff769a,
      0,
      0,
      0.03,
      1,
      1,
      1,
      0,
      0,
      PI / 2,
    );
    for (let i = 0; i < 5; i++) {
      const a = (i * PI * 2) / 5;
      add(
        new T.OctahedronGeometry(0.14),
        0xffffff,
        Math.cos(a) * 0.55,
        Math.sin(a) * 0.7,
        0.08,
      );
    }
    add(new T.CylinderGeometry(0.018, 0.018, 2.4, 4), 0xe9fff5, 0, -2.45, 0);
    for (let i = 0; i < 3; i++)
      add(
        new T.ConeGeometry(0.18, 0.45, 3),
        i % 2 ? 0xff769a : 0x32ebc9,
        0,
        -1.6 - i * 0.55,
        0,
        1,
        1,
        1,
        0,
        0,
        PI / 2,
      );
  });
}
function finGeometry() {
  const outline = new T.Shape();
  outline.moveTo(0, 0);
  outline.quadraticCurveTo(-0.3, 1.6, 0.9, 2.2);
  outline.quadraticCurveTo(0.5, 0.7, 2.3, 0);
  outline.closePath();
  return sculpt((add) =>
    add(new T.ShapeGeometry(outline, 5), 0x32ebc9, 0, 0, 0, 1, 1, 1),
  );
}
function drumGeometry() {
  return sculpt((add) => {
    add(new T.CylinderGeometry(0.65, 0.65, 0.5, 12), 0xc57040, 0, 0, 0);
    add(new T.CylinderGeometry(0.7, 0.7, 0.06, 12), 0xffe6b0, 0, 0.28, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4;
      add(
        new T.BoxGeometry(0.06, 0.5, 0.05),
        0xffd27d,
        Math.cos(a) * 0.65,
        0,
        Math.sin(a) * 0.65,
        1,
        1,
        1,
        0,
        -a,
      );
    }
  });
}
function rayGeometry() {
  return sculpt((add) => {
    add(new T.SphereGeometry(1, 10, 6), 0xd58a57, 0, 0, 0, 1.4, 0.45, 2.9);
    for (const side of [-1, 1]) {
      add(
        new T.ConeGeometry(1, 1, 3),
        0xecb986,
        side * 2.8,
        0,
        0.4,
        3.5,
        4.5,
        0.16,
        PI / 2,
        0,
        side * 1.2,
      );
      for (let rib = 0; rib < 3; rib++) {
        add(
          new T.CylinderGeometry(0.05, 0.05, 1, 4),
          0x78ffe3,
          side * (1.6 + rib * 0.7),
          0.2,
          0.5,
          1,
          4.5 - rib * 0.65,
          1,
          0,
          0,
          side * (0.7 + rib * 0.23),
        );
      }
    }
    add(new T.ConeGeometry(0.22, 5, 5), 0x78ffe3, 0, 0, 4.2, 1, 1, 1, PI / 2);
  });
}
function flowerGeometry() {
  return sculpt((add) => {
    for (let i = 0; i < 7; i++) {
      const a = (i * PI * 2) / 7;
      add(
        new T.SphereGeometry(1, 8, 6),
        i % 2 ? 0x9c79da : 0xc1a0f4,
        Math.cos(a) * 3.2,
        0.4,
        Math.sin(a) * 3.2,
        2.5,
        1.2,
        2,
      );
    }
    add(new T.SphereGeometry(1, 10, 6), 0xe9d7ff, 0, 0.7, 0, 2.3, 1.6, 2.3);
    add(new T.SphereGeometry(1, 8, 6), 0xffcf77, 0, -0.3, 0, 1.4, 0.4, 1.4);
  });
}
function whaleGeometry() {
  return sculpt((add) => {
    add(new T.SphereGeometry(1, 12, 8), 0x458cba, 0, 0, 0, 7, 4.5, 13);
    add(new T.SphereGeometry(1, 12, 8), 0xa5f6e4, 0, -1.4, -4, 6.7, 2.5, 8);
    add(
      new T.TorusGeometry(1.3, 0.08, 3, 16, PI),
      0x142a50,
      0,
      -0.2,
      -11.7,
      1.8,
      0.6,
      1,
      0,
      0,
      PI,
    );
    for (const side of [-1, 1]) {
      add(
        new T.SphereGeometry(1, 8, 6),
        0x69dbcd,
        side * 6,
        -1.5,
        0,
        1.6,
        0.6,
        5,
        0,
        side * 0.45,
        side * 0.3,
      );
      add(
        new T.SphereGeometry(1, 8, 6),
        0x142a50,
        side * 5.2,
        1,
        -8.4,
        0.45,
        0.52,
        0.38,
      );
      add(
        new T.SphereGeometry(1, 6, 4),
        0xf6ffff,
        side * 5.25,
        1.15,
        -8.65,
        0.15,
        0.18,
        0.12,
      );
      add(
        new T.SphereGeometry(1, 8, 6),
        0x458cba,
        side * 3.1,
        0.8,
        13,
        4.1,
        0.8,
        2.9,
        0,
        -side * 0.35,
      );
    }
    // A crown of three water fins gives this sea creature its own silhouette.
    for (let i = -1; i <= 1; i++)
      add(
        new T.ConeGeometry(1, 3, 5),
        0x98f9de,
        i * 1.3,
        4.2 - Math.abs(i) * 0.5,
        -1,
        0.7,
        1,
        0.65,
        0,
        0,
        -i * 0.3,
      );
  });
}

/**
 * Presentation only. Call once per rendered racing frame AFTER placing cars.
 * Timelines use race.time (dt never advances a paused effect). All temporary
 * shapes are fixed pools. This presenter's decorative particle pools stay below
 * 256 slots; the car animator reuses four separate batches. Resources belong
 * exclusively to this instance.
 * Forward race notifications to handleEvent(type, payload, race). It only reads
 * simulation state; it never grants a reward. Optional features are resolved
 * descriptors for deterministic fixtures; production reads featuresForCourse.
 */
export function createRaceEffects(scene, cars, options = NO_PREFS) {
  // The W0 import/lifecycle smoke test intentionally supplies a plain object.
  if (!scene?.isObject3D)
    return { update() {}, handleEvent() {}, dispose() {} };
  const root = new T.Group();
  root.name = "race-effects";
  scene.add(root);
  const pools = [];
  const colors = Object.fromEntries(
    Object.entries(palette).map(([key, c]) => [key, new T.Color(c)]),
  );
  const solid = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const glow = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    forceSinglePass: true,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  });
  const mistMaterial = new T.MeshBasicMaterial({
    color: 0xe2fff9,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const addPool = (
    name,
    geometry,
    capacity,
    material = glow,
    particles = false,
  ) => {
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.userData.particles = particles;
    // Allocate colour buffers now, never on the first active frame.
    if (!material.vertexColors) {
      for (let i = 0; i < capacity; i++) mesh.setColorAt(i, colors.foam);
      mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    }
    pools.push(mesh);
    root.add(mesh);
    return mesh;
  };
  const particles = addPool(
    "wake-particles",
    new T.SphereGeometry(1, 5, 3),
    96,
    glow,
    true,
  );
  const echoes = addPool(
    "echo-rings",
    new T.TorusGeometry(1, 0.035, 3, 48),
    12,
    glow,
    true,
  );
  const warnings = addPool(
    "weather-warnings",
    new T.TorusGeometry(1, 0.07, 3, 32),
    6,
    glow,
    true,
  );
  const patches = addPool(
    "seed-patches",
    new T.TorusGeometry(1, 0.07, 3, 24),
    SEED_MAX_ACTIVE,
    glow,
    true,
  );
  const roots = addPool(
    "weather-roots",
    new T.CylinderGeometry(1, 1, 1, 4),
    30,
    glow,
    true,
  );
  const lobes = addPool(
    "seed-lobes",
    new T.SphereGeometry(1, 7, 5),
    SEED_MAX_ACTIVE * 3,
  );
  const fronds = addPool(
    "seed-fronds",
    new T.ConeGeometry(1, 1, 3),
    SEED_MAX_ACTIVE * 4,
  );
  const kites = addPool("star-kites", kiteGeometry(), cars.length || 6, solid);
  const fins = addPool(
    "tide-fins",
    finGeometry(),
    (cars.length || 6) * 2,
    solid,
  );
  const drums = addPool("echo-drums", drumGeometry(), cars.length || 6, solid);
  const sails = addPool("ember-sails", sailGeometry(), cars.length || 6, solid);
  const ribbons = addPool(
    "reef-ribbons",
    new T.TorusGeometry(1, 0.065, 3, 32, PI * 1.7),
    (cars.length || 6) * 3,
  );
  const strips = addPool(
    "mist-strips",
    new T.BoxGeometry(1, 1, 1),
    (cars.length || 6) * 5,
    mistMaterial,
  );
  const bloom = addPool(
    "bloom-flower",
    flowerGeometry(),
    MAX_WEATHER_VISUALS,
    solid,
  );
  const tempest = addPool(
    "tempest-ray",
    rayGeometry(),
    MAX_WEATHER_VISUALS,
    solid,
  );
  const sky = addPool(
    "sky-ribbon",
    new T.TorusGeometry(1, 0.018, 3, 32, PI * 1.6),
    1,
  );
  const whale = addPool("whale-wake", whaleGeometry(), 1, solid);
  const water = addPool(
    "whale-water",
    new T.TorusGeometry(1, 0.035, 3, 48),
    6,
    glow,
    true,
  );
  // Intact arch and its flying pieces share ONE draw and the same 72 slots.
  const foamMaterial = new T.MeshLambertMaterial();
  const foam = addPool(
    "breakaway-foam",
    new T.BoxGeometry(1, 1, 1),
    MAX_FOAM_CHUNKS,
    foamMaterial,
  );
  const foamColors = [
    new T.Color(0x65ffe0),
    new T.Color(0xffc851),
    new T.Color(0xff83b1),
    new T.Color(0xfff4d6),
  ];
  const arches = Array.from(
    { length: MAX_FOAM_CHUNKS / FOAM_BLOCKS_PER_ARCH },
    () => ({
      feature: null,
      matrix: new T.Matrix4(),
      top: 4.3,
      width: 6,
      brokenAt: -Infinity,
      brokenLap: -1,
    }),
  );
  const transform = new T.Object3D();
  const matrix = new T.Matrix4();
  const at = new T.Vector3();
  const from = new T.Vector3();
  const to = new T.Vector3();
  const direction = new T.Vector3();
  const up = new T.Vector3(0, 1, 0);
  const weatherAt = new T.Vector3();
  const bodyStates = cars.map((model) => {
    const body = model.userData.body || model.children[0];
    const materials = [];
    body?.traverse((o) => {
      if (o.material)
        materials.push({
          material: o.material,
          opacity: o.material.opacity,
          transparent: o.material.transparent,
          depthWrite: o.material.depthWrite,
        });
    });
    return {
      body,
      scale: body?.scale.clone(),
      materials,
      height: 0,
      takeoff: -Infinity,
      shield: 0,
      shieldHitAt: -Infinity,
      landing: -Infinity,
      sailUntil: -Infinity,
    };
  });
  const carAnimator = createCarAnimator(scene, cars);
  let disposed = false;
  let lastRace = null;
  let lastTime = -Infinity;
  let feature = null;
  let triggeredLap = -1;
  let surfacedAt = -Infinity;
  let weather = null;

  function put(
    pool,
    parent,
    x,
    y,
    z,
    sx = 1,
    sy = sx,
    sz = sx,
    rx = 0,
    ry = 0,
    rz = 0,
    color = colors.foam,
  ) {
    if (pool.count >= pool.instanceMatrix.count) return;
    transform.position.set(x, y, z);
    transform.scale.set(sx, sy, sz);
    transform.rotation.set(rx, ry, rz);
    transform.updateMatrix();
    if (parent) matrix.multiplyMatrices(parent, transform.matrix);
    else matrix.copy(transform.matrix);
    pool.setMatrixAt(pool.count, matrix);
    if (pool.instanceColor) pool.setColorAt(pool.count, color);
    pool.count++;
  }
  function segment(a, b, width, color) {
    direction.subVectors(b, a);
    const distance = direction.length();
    if (!distance) return;
    transform.position.copy(a).add(b).multiplyScalar(0.5);
    transform.quaternion.setFromUnitVectors(
      up,
      direction.divideScalar(distance),
    );
    transform.scale.set(width, distance, width);
    transform.updateMatrix();
    if (roots.count < roots.instanceMatrix.count) {
      roots.setMatrixAt(roots.count, transform.matrix);
      roots.setColorAt(roots.count++, color);
    }
  }
  function reset(race) {
    lastRace = race;
    lastTime = race.time;
    triggeredLap = -1;
    surfacedAt = -Infinity;
    weather = null;
    const descriptors =
      options.features ?? featuresForCourse(race.length, race.course);
    feature = null;
    let index = 0;
    for (const arch of arches) {
      arch.feature = null;
      arch.brokenAt = -Infinity;
      arch.brokenLap = -1;
    }
    for (const descriptor of descriptors) {
      if (descriptor.kind !== "ramp") {
        if (
          !feature &&
          descriptor.spectacle &&
          descriptor.zone &&
          descriptor.trigger
        )
          feature = descriptor;
        continue;
      }
      if (index === arches.length || !Number.isFinite(descriptor.archD))
        continue;
      const arch = arches[index++];
      arch.feature = descriptor;
      const point = frame(descriptor.archD, descriptor.x);
      transform.position.copy(point.p);
      transform.rotation.set(point.pitch, point.yaw, 0, "YXZ");
      transform.scale.set(1, 1, 1);
      transform.updateMatrix();
      arch.matrix.copy(transform.matrix);
      transform.rotation.order = "XYZ";
      arch.width = Math.max(4, descriptor.archWidth ?? descriptor.width);
      const travel =
        T.MathUtils.euclideanModulo(
          descriptor.archD - descriptor.d - descriptor.span,
          race.length,
        ) / 35;
      const height = Math.max(
        0,
        descriptor.launchSpeed * travel - 10.5 * travel * travel,
      );
      arch.top = descriptor.archHeight ?? Math.max(4.3, height + 1.4);
    }
    for (const state of bodyStates) {
      state.height = state.shield = 0;
      state.shieldHitAt = -Infinity;
      state.takeoff = state.landing = -Infinity;
      state.sailUntil = -Infinity;
    }
  }

  function handleEvent(type, payload, race) {
    if (disposed || !race) return;
    if (lastRace !== race || race.time < lastTime) reset(race);
    carAnimator.handleEvent(type, payload, race);
    if (type !== "archBroken") return;
    const actor = race.cars[payload.actorId];
    if (!actor) return;
    const lap = Math.floor(actor.d / race.length);
    for (const arch of arches) {
      if (arch.feature?.id !== payload.featureId || lap <= arch.brokenLap)
        continue;
      arch.brokenLap = lap;
      arch.brokenAt = race.time;
    }
  }
  function update(race, dt, prefs = NO_PREFS) {
    if (disposed) return;
    const time = race.time;
    const gentle = !!(prefs.reducedMotion || prefs.gentleEffects);
    const density = Math.max(0.25, Math.min(1, prefs.particleScale ?? 1));
    if (lastRace !== race || time < lastTime) reset(race);
    lastTime = time;
    carAnimator.update(race, dt, prefs);
    for (const pool of pools) pool.count = 0;
    for (const arch of arches) {
      if (!arch.feature) continue;
      const lap = Math.floor((race.player?.d ?? 0) / race.length);
      const broken = arch.brokenLap >= lap;
      const age = time - arch.brokenAt;
      if (options.archDebrisOnly && !broken) continue;
      if (broken && (gentle || age < 0 || age >= FOAM_BURST_SECONDS - 1e-8))
        continue;
      const travel = broken ? age : 0;
      const size = broken ? 1 - Math.pow(age / FOAM_BURST_SECONDS, 3) : 1;
      for (let i = 0; i < FOAM_BLOCKS_PER_ARCH; i++) {
        const lintel = i >= 14;
        const side = i < 7 || (lintel && i < 19) ? -1 : 1;
        const x = lintel
          ? ((i - 14) / 9 - 0.5) * arch.width
          : side * arch.width * 0.5;
        const y = lintel ? arch.top : (((i % 7) + 0.5) * arch.top) / 7;
        // Toss away from the driving lane. No foam sheet in the player's face.
        const vx = side * (4 + (i % 4) * 1.3);
        const vy = 3 + (i % 5) * 0.9;
        put(
          foam,
          arch.matrix,
          x + travel * vx,
          y + travel * vy - 8 * travel * travel,
          travel * ((i % 3) - 1) * 4,
          (lintel ? (arch.width / 9) * 0.94 : 0.85) * size,
          (lintel ? 0.85 : (arch.top / 7) * 0.94) * size,
          0.8 * size,
          travel * side * 8,
          travel * 5,
          travel * side * 6,
          foamColors[i % foamColors.length],
        );
      }
    }
    for (const c of race.cars) {
      const model = cars[c.id];
      const state = bodyStates[c.id];
      if (!model || !state) continue;
      const airborne = c.height > 0;
      if (airborne && state.height <= 0) state.takeoff = time;
      if (!airborne && state.height > 0) state.landing = time;
      state.height = c.height;
      if (state.body) {
        for (const original of state.materials) {
          const transparent = !!c.ghost || original.transparent;
          if (original.material.transparent !== transparent) {
            original.material.transparent = transparent;
            original.material.needsUpdate = true;
          }
          original.material.opacity = c.ghost ? 0.3 : original.opacity;
          original.material.depthWrite = c.ghost ? false : original.depthWrite;
        }
      }
      model.updateWorldMatrix(true, false);
      if (!model.visible) continue;
      const parent = model.matrixWorld;
      const boostSeconds = c.id === 0 ? race.boost : c.jet;
      const boosted = boostSeconds > 0;
      if (state.shield > 0 && c.shield <= 0 && c.immune > 0)
        state.shieldHitAt = time;
      state.shield = c.shield;
      const shieldHit = time - state.shieldHitAt;
      if (shieldHit < 0.3)
        put(
          echoes,
          parent,
          0,
          1,
          0,
          2.3 + shieldHit * 2,
          2.3 + shieldHit * 2,
          1,
          0,
          0,
          0,
          colors.coral,
        );
      if (boosted && c.shield > 0)
        state.sailUntil = Math.max(
          state.sailUntil,
          time + Math.min(boostSeconds, c.shield),
        );
      const sailing = boosted && state.sailUntil > time;
      // Sail comes from active boost/protection, including Tempest's self-buff.
      // Remember its visible duration when a hit consumes protection early.
      if (sailing)
        put(
          sails,
          parent,
          0,
          c.id === 0 ? 0.65 : 1,
          c.id === 0 ? 2.5 : 1.8,
          c.id === 0 ? 0.65 : 1,
          c.id === 0 ? 0.38 : 1,
          c.id === 0 ? 0.65 : 1,
          0,
          gentle ? 0 : Math.sin(time * 5) * 0.06,
        );
      if (c.shield > 0) {
        for (let i = 0; i < 3; i++)
          put(
            ribbons,
            parent,
            0,
            1.1,
            0,
            2,
            2.6,
            1.5,
            PI / 2 + (i - 1) * 0.7,
            i * 1.05 + (gentle ? 0 : time * 0.7),
            0,
            i === 1 ? colors.coral : colors.teal,
          );
      }
      if (c.ghost > 0) {
        for (let i = 0; i < 5; i++)
          put(
            strips,
            parent,
            gentle ? 0 : Math.sin(time * 2 + i) * 0.2,
            0.3 + i * 0.38,
            0.2,
            2.7,
            0.13,
            4.6 - i * 0.35,
          );
      }
      if (c.magnet > 0)
        put(
          kites,
          parent,
          c.id === 0 ? 2.1 : 0,
          4.2,
          1.2,
          0.7,
          0.7,
          0.7,
          -0.15,
          gentle ? 0 : Math.sin(time * 2 + c.id) * 0.18,
        );
      if (boosted && !sailing) {
        // The chase camera magnifies our own wake; rivals keep the full fins.
        const player = c.id === 0;
        for (let side = -1; side <= 1; side += 2)
          put(
            fins,
            parent,
            side * (player ? 0.65 : 1.25),
            0.12,
            2.2,
            side * (player ? 0.3 : 0.8),
            player ? 0.38 : 0.85,
            1.1,
            0,
            0,
            gentle ? 0 : side * Math.sin(time * 6) * 0.06,
          );
      }
      if (c.wave > 0) {
        put(
          drums,
          parent,
          0,
          2.3,
          0.4,
          1,
          gentle ? 1 : 0.8 + 0.2 * Math.sin(time * 30),
          1,
        );
        const radius = Math.max(
          0.4,
          (1 - c.wave / PULSE_SECONDS) * PULSE_RADIUS,
        );
        for (let i = 0; i < 2; i++)
          put(
            echoes,
            parent,
            0,
            0.16 + i * 0.05,
            0,
            radius * (1 - i * 0.18),
            radius * (1 - i * 0.18),
            1,
            PI / 2,
            0,
            0,
            i ? colors.copper : colors.sand,
          );
      }
      const landingAge = time - state.landing;
      const landing = landingAge >= 0 && landingAge < 0.3;
      const tailwind = c.assistState?.tailwindUntil > time;
      if (!gentle && (landing || boosted || tailwind) && c.v > 1) {
        for (let i = 0; i < Math.ceil(16 * density); i++) {
          const phase = landing ? landingAge / 0.3 : (time * 2.2 + i / 16) % 1;
          const side = i % 2 ? -1 : 1;
          const width = landing ? 1.2 + phase * 2 : 0.85 + phase * 0.2;
          const size = (1 - phase) * 0.14 + 0.025;
          put(
            particles,
            parent,
            side * width,
            0.2 + Math.sin(phase * PI) * (landing ? 1 : 0.3),
            1.8 + phase * 7 + (i % 4) * 0.2,
            size,
            size * 0.7,
            size * (landing ? 1.3 : 4),
            0,
            0,
            0,
            sailing ? colors.copper : colors.foam,
          );
        }
      }
    }
    // Seeds use their simulation coordinates and locked landing lane. No target
    // steering, collision, lifetime or visual random number affects simulation.
    for (
      let i = 0;
      i < Math.min(SEED_MAX_ACTIVE, race.peels?.length || 0);
      i++
    ) {
      const seed = race.peels[i];
      const point = frame(seed.d, seed.x);
      const air = Math.max(0, seed.air || 0);
      const arc = air
        ? Math.sin(PI * Math.min(1, air / SEED_FLIGHT_SECONDS)) * 2.3 +
          air * 0.9
        : 0;
      for (let lobe = 0; lobe < 3; lobe++) {
        const angle = (lobe * PI * 2) / 3;
        put(
          lobes,
          null,
          point.p.x + Math.cos(angle) * 0.32,
          point.p.y + 0.35 + arc,
          point.p.z + Math.sin(angle) * 0.32,
          air ? 0.5 : 0.7,
          air ? 0.4 : 0.12,
          air ? 0.5 : 0.7,
          0,
          gentle ? 0 : air * 5,
          0,
          colors.coral,
        );
      }
      if (!air) {
        for (let leaf = 0; leaf < 4; leaf++) {
          const angle = (leaf * PI) / 2 + point.yaw;
          put(
            fronds,
            null,
            point.p.x + Math.cos(angle) * 0.8,
            point.p.y + 0.15,
            point.p.z + Math.sin(angle) * 0.8,
            0.7,
            2.3,
            0.13,
            PI / 2,
            0,
            angle,
            colors.teal,
          );
        }
      }
      // Warn at the predicted landing site, not underneath the flying seed.
      const landing = frame(seed.landingD ?? seed.d, seed.landingX ?? seed.x);
      // A quiet, full-size landing patch is readable in gentle mode too.
      put(
        patches,
        null,
        landing.p.x,
        landing.p.y + 0.1,
        landing.p.z,
        SEED_LATERAL_RADIUS,
        SEED_LONGITUDINAL_RADIUS,
        1,
        PI / 2,
        0,
        landing.yaw,
        air ? (seed.locked ? colors.coral : colors.sand) : colors.teal,
      );
    }
    const pending = race.pendingWeather?.[0];
    if (
      pending &&
      (pending.itemId === "bloom" || pending.itemId === "tempest")
    ) {
      if (!weather || weather.serial !== pending.serial)
        weather = { ...pending, targetIds: [...pending.targetIds] };
    }
    if (weather && !pending && time >= weather.endsAt && !weather.impacted) {
      weather.impacted = true;
      // Bloom recomputes ahead cars at impact. Preview IDs are not the hit list.
      if (weather.itemId === "bloom")
        weather.targetIds = race.cars
          .filter((c) => c.finish === null && c.shrinkUntil > time)
          .map((c) => c.id);
    }
    if (weather && time <= weather.endsAt + 0.65) {
      const isBloom = weather.itemId === "bloom";
      const warning = time < weather.endsAt;
      const seconds = isBloom ? BLOOM_WARNING_SECONDS : TEMPEST_WARNING_SECONDS;
      const progress = T.MathUtils.clamp(
        1 - (weather.endsAt - time) / seconds,
        0,
        1,
      );
      let targets = 0;
      weatherAt.set(0, 0, 0);
      for (const id of weather.targetIds) {
        const model = cars[id];
        if (!model || !race.cars.some((c) => c.id === id && c.finish === null))
          continue;
        model.updateWorldMatrix(true, false);
        at.setFromMatrixPosition(model.matrixWorld);
        weatherAt.add(at);
        targets++;
        if (warning)
          put(
            warnings,
            null,
            at.x,
            at.y + 0.14,
            at.z,
            2.7,
            2.7,
            1,
            PI / 2,
            0,
            0,
            isBloom ? colors.violet : colors.amber,
          );
      }
      if (targets) {
        weatherAt.divideScalar(targets);
        weatherAt.y += 5.5;
        if (!isBloom) {
          // Approach along the course in front of the target's chase camera.
          // Global world-Z put the ray behind the camera on half the island.
          const target = race.cars.find((c) => c.id === weather.targetIds[0]);
          const arrival = frame(
            (target?.d ?? 0) + (gentle ? 28 : 8 + (1 - progress) * 38),
            (target?.x ?? 0) + (gentle ? 7 : 4 + (1 - progress) * 10),
          );
          weatherAt.copy(arrival.p);
          weatherAt.y += gentle ? 4.5 : 3 + (1 - progress) * 3;
        }
        if (isBloom)
          put(
            bloom,
            null,
            weatherAt.x,
            weatherAt.y,
            weatherAt.z,
            gentle ? 1 : 0.75 + progress * 0.25,
            1,
            1,
          );
        else
          put(
            tempest,
            null,
            weatherAt.x,
            weatherAt.y,
            weatherAt.z,
            1,
            1,
            1,
            gentle ? -0.35 : -0.75 + progress * 0.35,
            frame(race.cars.find((c) => c.id === weather.targetIds[0])?.d ?? 0)
              .yaw,
          );
        put(
          sky,
          null,
          weatherAt.x,
          weatherAt.y + 0.4,
          weatherAt.z,
          7,
          13,
          1,
          PI / 2,
          0,
          0,
          isBloom ? colors.violet : colors.teal,
        );
        for (const id of weather.targetIds) {
          const c = race.cars.find((c) => c.id === id);
          if (!c || c.finish !== null || !cars[id]) continue;
          const hit = isBloom
            ? c.shrinkUntil > time
            : c.slowUntil > time && c.slowRatio <= TEMPEST_SPEED_RATIO;
          if (warning || !hit) continue;
          put(
            echoes,
            cars[id].matrixWorld,
            0,
            0.12,
            0,
            isBloom ? 2.3 : 3.5,
            isBloom ? 2.3 : 3.5,
            1,
            PI / 2,
            0,
            0,
            isBloom ? colors.amber : colors.teal,
          );
          to.setFromMatrixPosition(cars[id].matrixWorld);
          to.y += 1;
          // Five quiet amber branches per actual hit, no full-screen flash.
          from.copy(weatherAt);
          for (let branch = 0; branch < 5; branch++) {
            at.lerpVectors(weatherAt, to, (branch + 1) / 5);
            if (branch < 4)
              at.x += (branch % 2 ? -1 : 1) * (gentle ? 0.25 : 1.4);
            segment(
              from,
              at,
              isBloom ? 0.22 : 0.16,
              isBloom ? colors.amber : colors.teal,
            );
            from.copy(at);
          }
        }
      }
    } else if (!pending) weather = null;

    if (feature && race.course === feature.course && race.player) {
      const player = race.player;
      const lap = Math.floor(player.d / race.length);
      const local = player.d - lap * race.length;
      if (
        player.finish === null &&
        lap !== triggeredLap &&
        local >= feature.zone.d - feature.trigger.approach &&
        local <= feature.zone.d + feature.zone.span
      ) {
        triggeredLap = lap;
        surfacedAt = time;
      }
      const age = time - surfacedAt;
      if (age >= 0 && age < feature.spectacle.seconds) {
        const point = frame(
          feature.zone.d + feature.zone.span / 2,
          feature.spectacle.x,
        );
        const envelope = gentle
          ? 1
          : Math.min(1, age / 1.1, (feature.spectacle.seconds - age) / 1.2);
        // Remain well outside the verge and below the sightline to the next bend.
        put(
          whale,
          null,
          point.p.x,
          point.p.y - 9 + envelope * 10,
          point.p.z,
          1,
          1,
          1,
          0,
          point.yaw + PI / 2,
          0,
        );
        for (let i = 0; i < 6; i++) {
          const phase = gentle ? i / 6 : (age * 0.35 + i / 6) % 1;
          put(
            water,
            null,
            point.p.x,
            point.p.y - 1.8 + i * 0.035,
            point.p.z,
            7 + phase * 8,
            13 + phase * 7,
            1,
            PI / 2,
            0,
            point.yaw,
            colors.foam,
          );
        }
      }
    }
    for (const pool of pools) {
      pool.visible = pool.count > 0;
      if (pool.count) {
        pool.instanceMatrix.needsUpdate = true;
        if (pool.instanceColor) pool.instanceColor.needsUpdate = true;
      }
    }
    void dt;
  }
  return {
    update,
    handleEvent,
    dispose() {
      if (disposed) return;
      disposed = true;
      carAnimator.dispose();
      root.removeFromParent();
      const geometries = new Set();
      const materials = new Set();
      for (const pool of pools) {
        geometries.add(pool.geometry);
        materials.add(pool.material);
        pool.dispose();
      }
      geometries.forEach((geo) => geo.dispose());
      materials.forEach((material) => material.dispose());
      for (const state of bodyStates) {
        if (state.body) state.body.scale.copy(state.scale);
        for (const original of state.materials) {
          original.material.opacity = original.opacity;
          if (original.material.transparent !== original.transparent) {
            original.material.transparent = original.transparent;
            original.material.needsUpdate = true;
          }
          original.material.depthWrite = original.depthWrite;
        }
      }
      root.clear();
      pools.length = 0;
      weather = null;
      lastRace = null;
    },
  };
}
