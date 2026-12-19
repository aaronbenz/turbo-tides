import * as T from "three";
import {
  BLOOM_BODY_SCALE,
  GRAVITY as AIR_GRAVITY,
  SQUASH_SECONDS,
} from "./item-spec.mjs";

const PI = Math.PI;
// A free barrel roll needs this much air to finish wheels-down; shorter hops
// get a bounce instead of a half-roll that snaps back on landing.
export const FREE_ROLL_MIN_AIR = 0.9;
const clamp = T.MathUtils.clamp;
const NO_PREFS = Object.freeze({});
const DRIFT_COLORS = [0x9cecff, 0x39cfff, 0xff922e, 0xc45cff];
function smooth(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}
function burstGeometry(inner = 0.42, points = 5, hole = 0) {
  const vertices = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i * PI) / points,
      b = ((i + 1) * PI) / points;
    const r = i % 2 ? inner : 1,
      s = i % 2 ? 1 : inner;
    vertices.push(
      Math.cos(a) * r,
      Math.sin(a) * r,
      0,
      Math.cos(b) * s,
      Math.sin(b) * s,
      0,
      Math.cos(a) * hole,
      Math.sin(a) * hole,
      0,
    );
    if (hole)
      vertices.push(
        Math.cos(b) * s,
        Math.sin(b) * s,
        0,
        Math.cos(b) * hole,
        Math.sin(b) * hole,
        0,
        Math.cos(a) * hole,
        Math.sin(a) * hole,
        0,
      );
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Body-only cartoon physics. Four fixed instanced draws for all six cars.
 * Call after world placement. Presentation never changes the simulation or RNG.
 * presentationTime (optional) lets the grid/finish move while race.time is frozen.
 */
export function createCarAnimator(scene, cars) {
  if (!scene?.isObject3D)
    return { update() {}, handleEvent() {}, dispose() {} };
  const root = new T.Group();
  root.name = "car-animation";
  scene.add(root);
  const material = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    forceSinglePass: true,
  });
  const pools = [];
  const color = new T.Color(),
    transform = new T.Object3D(),
    matrix = new T.Matrix4();
  function pool(name, geometry, capacity) {
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < capacity; i++) mesh.setColorAt(i, color);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    pools.push(mesh);
    return mesh;
  }
  const stars = pool("dizzy-and-drift-stars", burstGeometry(), 168);
  const flames = pool("speed-flames", new T.ConeGeometry(1, 1, 7), 24);
  const ribbons = pool(
    "spring-and-wind-ribbons",
    new T.TorusGeometry(1, 0.045, 3, 24, PI * 1.7),
    54,
  );
  const splats = pool("squash-splats", burstGeometry(0.7, 12, 0.56), 12);
  const states = cars.map((model) => {
    const body = model.userData.body || model.children[0];
    const plate = model.userData.plate;
    body.updateMatrix();
    const plateState = plate
      ? {
          mesh: plate,
          position: plate.position.clone(),
          rotation: plate.quaternion.clone(),
          anchor: plate.position
            .clone()
            .applyMatrix4(body.matrix.clone().invert()),
          turn: body.quaternion.clone().invert().multiply(plate.quaternion),
        }
      : null;
    return {
      body,
      plate: plateState,
      scale: body.scale.clone(),
      position: body.position.clone(),
      rotation: body.rotation.clone(),
      labels: model.children.filter(
        (c) =>
          c.isMesh &&
          c.geometry?.type === "PlaneGeometry" &&
          c.material?.map &&
          c !== plate,
      ),
      height: 0,
      authoredAir: false,
      bigLanding: false,
      landingMatrix: new T.Matrix4(),
      drifting: false,
      driftYaw: 0,
      driftAt: -Infinity,
      tier: 0,
      tierAt: -Infinity,
      releaseTier: 0,
      releaseAt: -Infinity,
      airAt: -Infinity,
      landAt: -Infinity,
      mini: false,
      miniAt: -Infinity,
      growAt: -Infinity,
      flat: false,
      popAt: -Infinity,
      bounceAt: -Infinity,
      finishAt: null,
    };
  });
  let lastRace = null,
    lastTime = -Infinity,
    presentationTime = 0,
    disposed = false;
  function put(
    pool,
    parent,
    x,
    y,
    z,
    sx,
    sy,
    sz,
    rx = 0,
    ry = 0,
    rz = 0,
    tint = 0xffe467,
  ) {
    if (pool.count === pool.instanceMatrix.count) return;
    transform.position.set(x, y, z);
    transform.rotation.set(rx, ry, rz);
    transform.scale.set(sx, sy, sz);
    transform.updateMatrix();
    matrix.multiplyMatrices(parent, transform.matrix);
    pool.setMatrixAt(pool.count, matrix);
    color.setHex(tint);
    pool.setColorAt(pool.count++, color);
  }
  function restore(s) {
    s.body.scale.copy(s.scale);
    s.body.position.copy(s.position);
    s.body.rotation.copy(s.rotation);
    if (s.plate) {
      s.plate.mesh.position.copy(s.plate.position);
      s.plate.mesh.quaternion.copy(s.plate.rotation);
    }
    for (const label of s.labels) label.visible = true;
  }
  function reset(race) {
    for (const s of states) {
      restore(s);
      s.height = 0;
      s.mini = s.flat = s.authoredAir = s.bigLanding = s.drifting = false;
      s.tier = s.releaseTier = s.driftYaw = 0;
      s.airAt =
        s.landAt =
        s.miniAt =
        s.growAt =
        s.popAt =
        s.bounceAt =
        s.driftAt =
        s.tierAt =
        s.releaseAt =
          -Infinity;
      s.finishAt = null;
    }
    lastRace = race;
    lastTime = race.time;
  }
  // E forwards simulation events before its player-only audio/HUD filtering.
  // No event changes physics, boost duration or the seeded simulation RNG.
  function handleEvent(type, payload, race) {
    if (disposed || !race) return;
    if (lastRace !== race || race.time < lastTime) reset(race);
    const s = states[payload.actorId];
    if (!s) return;
    if (type === "driftTier" && payload.tier > s.tier) {
      s.tier = clamp(payload.tier, 0, 3);
      s.tierAt = race.time;
    } else if (
      type === "driftRelease" &&
      payload.tier > 0 &&
      payload.seconds > 0
    ) {
      s.releaseAt = race.time;
      s.releaseTier = clamp(payload.tier, 0, 3);
    } else if (type === "trickLanded") {
      s.authoredAir = true;
      s.bigLanding = true;
      s.landAt = race.time;
      // Position is captured in update, after the current simulation pose is placed.
      s.height = Math.max(s.height, 0.02);
    }
  }
  function update(race, dt, prefs = NO_PREFS) {
    if (disposed) return;
    const time = race.time,
      gentle = !!(prefs.gentleEffects || prefs.reducedMotion);
    if (!prefs.paused) presentationTime = prefs.presentationTime ?? time;
    const showTime = presentationTime;
    const density = Math.max(0.25, Math.min(1, prefs.particleScale ?? 1));
    if (lastRace !== race || time < lastTime) reset(race);
    const elapsed = Math.max(0, Math.min(0.1, time - lastTime));
    lastTime = time;
    for (const p of pools) p.count = 0;
    for (const c of race.cars) {
      const model = cars[c.id],
        s = states[c.id];
      if (!model || !s) continue;
      // A drift's little start hop is not a jump: it gets its own bounce below.
      const airborne = c.height > 0 && !c.driftHop,
        mini = c.shrinkUntil > time,
        flat = c.squashUntil > time;
      if (airborne && !s.height) {
        s.airAt = time;
        // Expected time in the air, so a free roll finishes before touchdown.
        s.airFor = c.lift > 0 ? (2 * c.lift) / AIR_GRAVITY : 0;
      }
      if (!airborne && s.height) {
        s.landAt = time;
        s.bigLanding = s.authoredAir;
        model.updateWorldMatrix(true, false);
        s.landingMatrix.copy(model.matrixWorld);
        s.authoredAir = false;
      }
      const trick = airborne ? c.trick : null;
      if (trick) s.authoredAir = true;
      const flight = trick
        ? clamp(
            (time - trick.startedAt) /
              Math.max(0.01, trick.endsAt - trick.startedAt),
            0,
            1,
          )
        : clamp((time - s.airAt) / Math.max(0.2, s.airFor || 1.18), 0, 1);
      const charge = (c.id === 0 ? race.charge : c.charge) || 0;
      const drifting = c.drifting ?? charge > 0.05;
      const tier = clamp(
        c.driftTier ??
          (charge >= 1 ? 3 : charge >= 0.5 ? 2 : charge > 0.05 ? 1 : 0),
        0,
        3,
      );
      if (drifting && !s.drifting) s.driftAt = time;
      if (tier > s.tier) s.tierAt = time;
      if (
        !drifting &&
        s.drifting &&
        s.tier > 0 &&
        (c.id === 0 ? race.boost : c.jet) > 0
      ) {
        if (time - s.releaseAt > 0.4) s.releaseAt = time;
        s.releaseTier = s.tier;
      }
      s.drifting = drifting;
      s.tier = tier;
      if (mini && !s.mini) s.miniAt = time;
      if (!mini && s.mini) s.growAt = time;
      if (!flat && s.flat) s.popAt = time;
      s.height = c.height;
      s.mini = mini;
      s.flat = flat;
      if (c.finish !== null && s.finishAt === null) s.finishAt = showTime;
      restore(s);
      let size = mini ? BLOOM_BODY_SCALE : 1,
        wide = 1,
        tall = 1;
      const shrinkAge = time - s.miniAt,
        growAge = time - s.growAt,
        popAge = time - s.popAt,
        landAge = time - s.landAt;
      if (!gentle) {
        if (mini && shrinkAge < 0.3) {
          const t = clamp(shrinkAge / 0.3, 0, 1);
          size = BLOOM_BODY_SCALE - Math.sin(t * PI) * 0.16;
        }
        if (!mini && growAge < 0.4)
          size = 1 + Math.sin((growAge / 0.4) * PI) * 0.24;
        if (popAge < 0.62) {
          tall = 1 + Math.sin(popAge * 22) * Math.exp(-popAge * 6) * 0.65;
          wide = 1 / Math.sqrt(tall);
          s.body.rotation.z =
            Math.sin(popAge * 30) * 0.18 * Math.exp(-popAge * 5);
          s.body.position.y += Math.sin(clamp(popAge / 0.5, 0, 1) * PI) * 0.65;
        } else if (!airborne && landAge < 0.34) {
          const t = clamp(landAge / 0.34, 0, 1);
          tall = s.bigLanding
            ? 0.62 + 0.38 * t - 0.27 * Math.sin(t * PI)
            : 0.88 + 0.12 * t - 0.38 * Math.sin(t * PI);
          wide = 1 / Math.sqrt(tall);
        }
        if (airborne) {
          const t = flight;
          if (trick) {
            const lift = smooth(t / 0.16) * (1 - smooth((t - 0.78) / 0.16));
            // A readable hold around the apex, then wheels down BEFORE touchdown.
            if (trick.id === "nose-wiggle") {
              s.body.rotation.x -= lift * (0.42 + Math.sin(t * PI * 6) * 0.22);
              s.body.rotation.y += Math.sin(t * PI * 6) * lift * 0.48;
              s.body.rotation.z += Math.sin(t * PI * 6) * lift * 0.12;
            } else if (trick.id === "wheel-fan") {
              s.body.rotation.x -= lift * 0.42;
              s.body.rotation.y += Math.sin(t * PI) * lift * 0.58;
              s.body.rotation.z += Math.sin(t * PI * 2) * lift * 0.18;
            } else {
              const roll =
                smooth((t - 0.09) / 0.29) + smooth((t - 0.58) / 0.29);
              s.body.rotation.z += roll * PI;
              s.body.rotation.x -= lift * 0.12;
              // Rotate around the chassis centre instead of flipping through the road.
              s.body.position.y += (1 - Math.cos(roll * PI)) * 0.8;
            }
            tall *= 1 - 0.18 * (1 - smooth(t / 0.06)) + 0.12 * lift;
            wide *= 1 + 0.08 * (1 - smooth(t / 0.06)) - 0.04 * lift;
          } else if (s.airFor >= FREE_ROLL_MIN_AIR) {
            s.body.rotation.z += smooth(t) * PI * 2;
            s.body.position.y += 0.7 * Math.sin(t * PI);
            const age = time - s.airAt;
            tall *=
              age < 0.04
                ? 0.88 + age * 3
                : age < 0.12
                  ? 1 + Math.sin(((age - 0.04) / 0.08) * PI) * 0.15
                  : 1 + 0.15 * Math.sin(t * PI);
            wide *= 1 - 0.08 * Math.sin(t * PI);
          } else {
            s.body.rotation.x -= 0.1 * Math.sin(t * PI);
            tall *= 1 + 0.1 * Math.sin(t * PI);
          }
        }
        if (drifting && !airborne && !flat && !c.spin) {
          const hop = clamp((time - s.driftAt) / 0.24, 0, 1);
          const slide = clamp(
            (c.id === 0 ? race.slide : c.turn) || c.turn || 0,
            -1,
            1,
          );
          s.body.position.y += hop < 1 ? Math.sin(hop * PI) * 0.42 : 0;
          s.body.rotation.z -= slide * 0.055;
          tall *= 1 - 0.1 * Math.sin(hop * PI);
        }
        if (c.spin && !flat) {
          s.body.rotation.z += Math.sin(c.spin * 17) * 0.65;
          s.body.rotation.x += Math.sin(c.spin * 13) * 0.45;
          s.body.position.y += Math.abs(Math.sin(c.spin * 12)) * 0.5;
        }
        if (!airborne && !flat && !c.spin && c.v < 1 && c.finish === null) {
          s.body.rotation.z += Math.sin(showTime * 19 + c.id) * 0.025;
          s.body.position.y += Math.abs(Math.sin(showTime * 23 + c.id)) * 0.045;
        }
        if (s.finishAt !== null) {
          const age = showTime - s.finishAt;
          s.body.rotation.y += age * 3.8;
          s.body.position.y += Math.abs(Math.sin(age * 5)) * 0.95;
          s.body.rotation.z += Math.sin(age * 5) * 0.13;
        }
      }
      // Nose into the corner, tail out. Ease the pose on BOTH edges; it never
      // changes the travel heading or tips the wheels onto their sides.
      const driftDirection =
        c.driftDirection ||
        Math.sign((c.id === 0 ? race.slide : c.turn) || c.turn || 0);
      const driftPose = drifting && !airborne && !flat && !c.spin;
      const targetYaw = driftPose
        ? -driftDirection * (gentle ? 0.26 : 0.46)
        : 0;
      s.driftYaw += (targetYaw - s.driftYaw) * (1 - Math.exp(-10 * elapsed));
      if (!airborne && !flat && !c.spin) s.body.rotation.y += s.driftYaw;
      if (flat) {
        size = 1;
        wide = 1.06;
        tall = 0.15;
        s.body.rotation.set(0, 0, gentle ? 0 : Math.sin(time * 13) * 0.035);
        s.body.position.y = s.position.y;
      }
      s.body.scale.set(
        s.scale.x * size * wide,
        s.scale.y * size * tall,
        s.scale.z * size * (flat ? 1.08 : wide),
      );
      for (const label of s.labels)
        label.visible = !(
          flat ||
          mini ||
          airborne ||
          c.spin ||
          s.finishAt !== null
        );
      // The squasher's chassis gives a small celebratory hop, without changing
      // vertical physics (and without cancelling the next drive-over).
      for (const victim of race.cars)
        if (victim.squashedBy === c.id && victim.squashUntil > time)
          s.bounceAt = Math.max(
            s.bounceAt,
            victim.squashUntil - SQUASH_SECONDS,
          );
      const bounce = time - s.bounceAt;
      if (!gentle && !flat && bounce >= 0 && bounce < 0.45)
        s.body.position.y += Math.sin((bounce / 0.45) * PI) * 0.85;
      // Keep the legacy root child index, but attach the plate's pose to the
      // finished body transform. Its lettering retains a readable fixed size.
      if (s.plate) {
        s.body.updateMatrix();
        s.plate.mesh.position.copy(s.plate.anchor).applyMatrix4(s.body.matrix);
        s.plate.mesh.quaternion.copy(s.body.quaternion).multiply(s.plate.turn);
      }
      model.updateWorldMatrix(true, false);
      if (!model.visible) continue;
      s.body.updateWorldMatrix(true, false);
      const tailParent = s.body.matrixWorld;
      const parent = model.matrixWorld,
        boosted = (c.id === 0 ? race.boost : c.jet) > 0,
        releaseAge = time - s.releaseAt,
        release = releaseAge >= 0 && releaseAge < 0.38,
        burst = release && !gentle ? Math.sin((releaseAge / 0.38) * PI) : 0;
      if ((boosted || release) && c.v > 1 && !flat) {
        const speed = clamp(c.v / 41, 0.2, 1),
          flicker = gentle ? 1 : 1 + 0.1 * Math.sin(time * 35 + c.id),
          player = c.id === 0;
        for (let side = -1; side <= 1; side += 2) {
          put(
            flames,
            tailParent,
            side * 0.8,
            0.45,
            player ? 2.25 + speed * 0.16 : 2.5 + speed * 0.7,
            (player ? 0.2 : 0.32) + burst * 0.16,
            (0.8 + speed * 2.4 * flicker) * (player ? 0.34 : 1) +
              burst * (player ? 0.75 : 1.8),
            (player ? 0.2 : 0.32) + burst * 0.16,
            PI / 2,
            0,
            0,
            release ? DRIFT_COLORS[s.releaseTier] : 0xff8534,
          );
          put(
            flames,
            tailParent,
            side * 0.8,
            0.45,
            player ? 2.2 + speed * 0.12 : 2.4 + speed * 0.4,
            player ? 0.11 : 0.17,
            (0.6 + speed * 1.7) * (player ? 0.34 : 1),
            player ? 0.11 : 0.17,
            PI / 2,
            0,
            0,
            0xffef91,
          );
        }
      }
      if (c.spin) {
        for (let i = 0; i < (gentle ? 2 : 4); i++) {
          const a = (i * PI) / 2 + (gentle ? 0 : time * 5);
          put(
            stars,
            parent,
            Math.cos(a) * 1.8,
            2.6 + Math.sin(a * 2) * 0.15,
            Math.sin(a) * 1.4,
            0.38,
            0.38,
            0.38,
            0,
            0,
            gentle ? 0 : -a,
          );
        }
      }
      if (drifting && !flat && !airborne) {
        const tint = DRIFT_COLORS[tier];
        // Two quiet wheel glows retain charge information in Gentle effects.
        if (gentle && c.driftTier > 0) {
          for (let side = -1; side <= 1; side += 2)
            put(
              ribbons,
              tailParent,
              side * 1.35,
              0.17,
              1.2,
              0.24 + tier * 0.06,
              0.24 + tier * 0.06,
              1,
              PI / 2,
              0,
              0,
              tint,
            );
        } else if (!gentle) {
          const count = Math.ceil((6 + tier * 4) * density);
          for (let i = 0; i < count; i++) {
            const side = i % 2 ? 1 : -1;
            const t =
              (time * (3 + tier * 0.7) +
                Math.floor(i / 2) / Math.ceil(count / 2)) %
              1;
            const size = (0.1 + tier * 0.045) * (1 - t * 0.75);
            put(
              stars,
              tailParent,
              side * (1.35 + t * (0.25 + tier * 0.12)),
              0.16 + Math.sin(t * PI) * (0.18 + tier * 0.09),
              1.2 + t * (c.id === 0 ? 1.8 : 2.8),
              size,
              size * 1.6,
              size,
              PI / 4,
              0,
              i * 2.4 + time * 6,
              tint,
            );
          }
          // Purple has little zigzag teeth, kept down beside the rear tires.
          if (tier === 3)
            for (let side = -1; side <= 1; side += 2)
              for (let j = 0; j < 3; j++)
                put(
                  stars,
                  tailParent,
                  side * (1.5 + j * 0.13),
                  0.24 + (j % 2) * 0.12,
                  1.4 + j * 0.28,
                  0.07,
                  0.25,
                  0.07,
                  PI / 3,
                  0,
                  side * (j % 2 ? -0.6 : 0.6),
                  0xefc8ff,
                );
          const flash = time - s.tierAt;
          if (tier && flash >= 0 && flash < 0.24) {
            const radius = 1 + flash * 2;
            put(
              ribbons,
              tailParent,
              0,
              0.8,
              0,
              1.5 * radius,
              2 * radius,
              1,
              PI / 2,
              0,
              0,
              tint,
            );
            for (let side = -1; side <= 1; side += 2)
              put(
                stars,
                tailParent,
                side * 1.6,
                1.1,
                0.9,
                0.35 * (1 - flash / 0.24),
                0.55 * (1 - flash / 0.24),
                1,
                0,
                0,
                0,
                tint,
              );
          }
        }
      }
      if (c.assistState?.tailwindUntil > time) {
        for (let i = 0; i < (gentle ? 1 : 3); i++)
          put(
            ribbons,
            parent,
            0,
            0.5 + i * 0.35,
            3 + i * 1.3,
            1.6,
            2.1 + i * 0.4,
            1,
            PI / 2,
            gentle ? 0 : Math.sin(time * 4 + i) * 0.12,
            0,
            0x9cffe4,
          );
      }
      if (trick?.id === "wheel-fan" && !gentle) {
        s.body.updateWorldMatrix(true, false);
        const fan = Math.sin(flight * PI);
        for (let i = 0; i < 4; i++) {
          const side = i % 2 ? 1 : -1;
          put(
            ribbons,
            s.body.matrixWorld,
            side * 1.44,
            0.56,
            i < 2 ? -1.2 : 1.2,
            0.7 + fan * 0.22,
            0.7 + fan * 0.22,
            1,
            flight * PI * 10,
            PI / 2,
            0,
            i % 2 ? 0xffe77d : 0x74ffe4,
          );
        }
      } else if (airborne || popAge < 0.5) {
        for (let i = 0; i < (trick && gentle ? 1 : 4); i++)
          put(
            ribbons,
            parent,
            0,
            0.1 +
              i *
                (gentle
                  ? 0.15
                  : 0.15 + 0.12 * Math.sin(clamp(popAge / 0.5, 0, 1) * PI)),
            0,
            1 - i * 0.13,
            1 - i * 0.13,
            1,
            PI / 2,
            0,
            i * PI * 0.5,
            0x9cffe4,
          );
      }
      if (
        flat ||
        (landAge >= 0 &&
          landAge < (s.bigLanding ? 0.42 : 0.28) &&
          (!gentle || s.bigLanding))
      ) {
        const age = flat ? time - (c.squashUntil - SQUASH_SECONDS) : landAge;
        const ring = gentle
          ? 1.8
          : 1.6 + clamp(age / 0.42, 0, 1) * (s.bigLanding ? 3.2 : 0.9);
        put(
          splats,
          flat ? parent : s.landingMatrix,
          0,
          0.08 - c.height,
          0,
          ring,
          ring,
          1,
          PI / 2,
          0,
          0,
          flat ? 0xffbd54 : 0x9cffe4,
        );
        if (flat && !gentle && age < 0.4)
          for (let i = 0; i < Math.ceil(6 * density); i++) {
            const a = (i * PI) / 3;
            put(
              stars,
              parent,
              Math.cos(a) * (1.9 + age * 3),
              0.4 + Math.sin((age / 0.4) * PI),
              Math.sin(a) * (1.9 + age * 3),
              0.24,
              0.24,
              0.24,
              0,
              0,
              a,
              0xffdd67,
            );
          }
      }
    }
    for (const p of pools) {
      p.visible = p.count > 0;
      if (p.count) {
        p.instanceMatrix.needsUpdate = true;
        p.instanceColor.needsUpdate = true;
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
      states.forEach(restore);
      root.removeFromParent();
      for (const p of pools) {
        p.geometry.dispose();
        p.dispose();
      }
      material.dispose();
      root.clear();
    },
  };
}
