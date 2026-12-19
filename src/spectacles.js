import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { course, length, frame } from "./world.js";
import {
  featuresForCourse,
  rampsForCourse,
  rampDeckHeight,
  rampDeckSlope,
  rampVisualLift,
  orchestraLane,
  orchestraMotifs,
  ORCHESTRA_COOLDOWN,
} from "./course-features.mjs";

const PI = Math.PI;
const WATER_Y = -2.13;
const palettes = [
  [0x177bd8, 0xb2f8f2, 0xffed9d, 0xffffff],
  [0x754eaf, 0xffbc72, 0xffdf83, 0xffdfba],
  [0x090b32, 0x593594, 0xc6eaff, 0x7e6fbe],
  [0x122c67, 0x79d5ef, 0xf2faff, 0xc5e9ff],
];
const vertex = `varying vec3 vPosition;
void main(){vPosition=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const output = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

function instanceFadeShader(shader) {
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nattribute float instanceFade; varying float vFade;",
    )
    .replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvFade=instanceFade;",
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float vFade;")
    .replace(
      "#include <color_fragment>",
      "#include <color_fragment>\ndiffuseColor.a*=vFade;",
    );
}

// Build once. Vertex colours let a whole character or prop cost one draw call.
function sculpt(draw) {
  const parts = [],
    transform = new T.Object3D();
  const add = (
    geo,
    color,
    x = 0,
    y = 0,
    z = 0,
    sx = 1,
    sy = 1,
    sz = 1,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    const part = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    transform.position.set(x, y, z);
    transform.scale.set(sx, sy, sz);
    transform.rotation.set(rx, ry, rz);
    transform.updateMatrix();
    part.applyMatrix4(transform.matrix);
    part.deleteAttribute("uv");
    const colors = new Float32Array(part.attributes.position.count * 3);
    const tint = new T.Color(color);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    part.setAttribute("color", new T.BufferAttribute(colors, 3));
    parts.push(part);
  };
  draw(add);
  const result = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return result;
}
const orb = () => new T.SphereGeometry(1, 10, 7);
const block = () => new T.BoxGeometry();
function whaleShape() {
  return sculpt((a) => {
    a(orb(), 0x247ac3, 0, 0, 0, 6, 4.5, 11);
    a(orb(), 0x9bf6dd, 0, -1.6, -3, 5.6, 2.8, 8.3);
    for (const s of [-1, 1]) {
      a(orb(), 0x27b4d0, s * 6, -1, 1, 3.8, 0.65, 3.1, 0, -s * 0.6, s * 0.35);
      a(orb(), 0x247ac3, s * 3, 1, 11, 4.1, 0.8, 3, 0, s * 0.4, 0);
      a(orb(), 0xffffff, s * 4.2, 1.2, -7.8, 1.3, 1.3, 0.8);
      a(orb(), 0x16375e, s * 4.2, 1.22, -8.45, 0.65, 0.8, 0.18);
      a(orb(), 0xffffff, s * 4.2 - 0.2, 1.6, -8.6, 0.23, 0.25, 0.08);
      a(orb(), 0xffa7ba, s * 4.8, -0.25, -7.7, 0.7, 0.35, 0.18);
    }
    a(
      new T.TorusGeometry(1, 0.09, 4, 20, PI),
      0x173759,
      0,
      -0.3,
      -10.3,
      2.3,
      1.3,
      1,
      0,
      0,
      PI,
    );
    a(orb(), 0x173759, 0, 4, -3, 0.65, 0.2, 0.7);
  });
}
function crowdShape(snow) {
  return sculpt((a) => {
    a(orb(), snow ? 0xe1faff : 0x26baa8, 0, 1.05, 0, 0.85, 1.08, 0.7);
    a(orb(), snow ? 0xffffff : 0xffd195, 0, 2.35, 0, 0.64, 0.65, 0.62);
    a(block(), snow ? 0xf65e87 : 0xffc745, 0, 1.9, 0, 1.2, 0.23, 0.95);
    a(block(), 0x27375b, 0, 3, 0, 1.05, 0.18, 0.85);
    a(block(), snow ? 0x284876 : 0xf65e87, 0, 3.3, 0, 0.65, 0.55, 0.65);
    for (const s of [-1, 1])
      a(orb(), 0x172c4d, s * 0.23, 2.5, -0.56, 0.09, 0.12, 0.08);
    a(
      new T.ConeGeometry(0.18, 0.6, 6),
      0xff8a3b,
      0,
      2.25,
      -0.7,
      1,
      1,
      1,
      PI / 2,
    );
    if (snow)
      for (let i = 0; i < 3; i++)
        a(orb(), 0x32516d, 0, 0.8 + i * 0.35, -0.67, 0.09, 0.1, 0.06);
  });
}

/** Course-local, render-only presentation. Call after race effects, before render.
 * audio is the existing capped/mutable Audio adapter; no AudioContext is created.
 * update uses absolute race time, so pause freezes all motion and motif crossings.
 * Dispose before selecting another course. No geometry/material/texture allocation
 * occurs in update; every repeated prop and particle uses a fixed instance pool.
 */
export function createSpectacles(scene, { audio = null } = {}) {
  const index = course,
    lapLength = length,
    feature = featuresForCourse(length, course)[0],
    ramp = rampsForCourse(length, course)[0];
  const root = new T.Group();
  root.name = "world-spectacles";
  scene.add(root);
  const pools = [],
    callbacks = [],
    resources = new Set(),
    dummy = new T.Object3D();
  const tint = new T.Color(),
    litArch = new T.Color(0xffe6a3),
    palette = palettes[index];
  let disposed = false,
    previousRace = null,
    previousTime = -Infinity;
  let triggeredLap = -1,
    surfacedAt = -Infinity,
    lastNote = -Infinity,
    previousCell = -1,
    archBrokenAt = -Infinity,
    archBrokenLap = -1;
  const archCredits = new Int32Array(6).fill(-1);
  const solid = new T.MeshLambertMaterial({ vertexColors: true });
  const luminous = new T.MeshBasicMaterial({ vertexColors: true });
  resources.add(solid);
  resources.add(luminous);
  const own = (geometry, material, name) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    root.add(mesh);
    resources.add(geometry);
    resources.add(material);
    return mesh;
  };
  const pool = (name, geometry, count, material = solid) => {
    const mesh = new T.InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    pools.push(mesh);
    resources.add(geometry);
    resources.add(material);
    return mesh;
  };
  const put = (
    mesh,
    i,
    x,
    y,
    z,
    sx = 1,
    sy = 1,
    sz = 1,
    rx = 0,
    ry = 0,
    rz = 0,
    color = null,
  ) => {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set(rx, ry, rz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (color !== null) {
      tint.setHex(color);
      mesh.setColorAt(i, tint);
    }
  };
  const at = (d, x = 0) => frame(d, x);
  const center = at(
    feature.zone.d + feature.zone.span / 2,
    feature.spectacle.x,
  );
  const samples = Array.from(
    { length: Math.ceil(length / 5) },
    (_, i) => at(i * 5).p,
  );

  const sky = own(
    new T.SphereGeometry(420, 24, 12),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new T.Color(palette[0]) },
        bottom: { value: new T.Color(palette[1]) },
      },
      vertexShader: vertex,
      fragmentShader: `uniform vec3 top;uniform vec3 bottom;varying vec3 vPosition;
    void main(){float h=clamp(normalize(vPosition).y,0.,1.);gl_FragColor=vec4(mix(bottom,top,pow(h,.6)),1.);${output}}`,
    }),
    "gradient-sky",
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  sky.onBeforeRender = (_r, _s, camera) => {
    sky.position.copy(camera.position);
    sky.updateMatrixWorld();
  };
  const sun = own(
    new T.SphereGeometry(index === 2 ? 13 : 23, 20, 12),
    new T.MeshBasicMaterial({ color: palette[2], fog: false }),
    "sun-moon",
  );
  sun.position.set(-95, 145, -175);
  const clouds = pool(
    "drifting-clouds",
    orb(),
    54,
    new T.MeshLambertMaterial({ color: palette[3] }),
  );
  callbacks.push((time, gentle) => {
    for (let i = 0; i < 18; i++)
      for (let j = 0; j < 3; j++) {
        const a = i * 2.399,
          drift = gentle ? 0 : Math.sin(time * 0.025 + i) * 14;
        put(
          clouds,
          i * 3 + j,
          80 + Math.cos(a) * (165 + i * 4) + j * 10 + drift,
          65 + (i % 5) * 12 + (j === 1 ? 4 : 0),
          50 + Math.sin(a) * (160 + i * 4),
          12,
          j === 1 ? 7 : 4,
          7,
        );
      }
  });

  if (index === 0 || index === 3) {
    const water = own(
      new T.PlaneGeometry(1200, 1200),
      new T.ShaderMaterial({
        uniforms: {
          time: { value: 0 },
          deep: { value: new T.Color(index === 0 ? 0x08a7b8 : 0x245b9d) },
          foam: { value: new T.Color(index === 0 ? 0x8af8df : 0x96e6ff) },
        },
        vertexShader: vertex,
        fragmentShader: `uniform float time;uniform vec3 deep;uniform vec3 foam;varying vec3 vPosition;
      void main(){vec2 p=vPosition.xy;float wave=sin(p.x*.16+time*.65+sin(p.y*.09))*sin(p.y*.24-time*.42);
      float crest=smoothstep(.72,.94,wave);float spark=pow(max(0.,sin(p.x*1.7+sin(p.y*.4)+time)*sin(p.y*1.1-time*.7)),28.);
      gl_FragColor=vec4(mix(deep,foam,.12+.18*wave+crest*.38)+spark*.4,1.);${output}}`,
      }),
      "living-water",
    );
    water.rotation.x = -PI / 2;
    water.position.set(80, WATER_Y, 70);
    callbacks.push(
      (time, gentle) =>
        (water.material.uniforms.time.value = gentle ? 0 : time),
    );
  }

  // A cheering line on both verges. Snow people repeat beside the ice ribbon.
  const crowdLocations = [];
  for (const s of [-1, 1])
    for (let i = 0; i < 9; i++)
      crowdLocations.push(at(-22 + i * 4, s * (11 + (i % 2) * 1.7)));
  if (index === 3)
    for (let i = 0; i < 10; i++)
      crowdLocations.push(at(feature.zone.d + i * 4, 10.5));
  const crowd = pool(
    "cheering-crowd",
    crowdShape(index === 3),
    crowdLocations.length,
  );
  const arms = pool(
    "waving-arms",
    new T.CylinderGeometry(0.12, 0.14, 1.5, 5),
    crowdLocations.length * 2,
    new T.MeshLambertMaterial({ color: index === 3 ? 0x8f5966 : 0xffc59a }),
  );
  const flags = pool(
    "waving-flags",
    sculpt((a) => {
      a(new T.CylinderGeometry(0.045, 0.045, 2.3, 5), 0xf8eccc, 0, 0, 0);
      a(block(), 0xffd24e, 0.5, 0.65, 0, 1, 0.75, 0.06);
      a(block(), 0xfa4c8c, 0.5, 0.65, 0.04, 0.3, 0.75, 0.03);
    }),
    crowdLocations.length,
  );
  callbacks.push((time, gentle) => {
    crowdLocations.forEach(({ p, yaw }, i) => {
      const wave = gentle ? 0 : Math.sin(time * 3.5 + i) * 0.26;
      put(crowd, i, p.x, p.y, p.z, 1, 1, 1, 0, yaw + PI, 0);
      for (let s = 0; s < 2; s++) {
        const side = s ? 1 : -1;
        put(
          arms,
          i * 2 + s,
          p.x + Math.cos(yaw) * side,
          p.y + 2,
          p.z - Math.sin(yaw) * side,
          1,
          1,
          1,
          0,
          yaw,
          side * (0.8 + wave),
        );
      }
      put(
        flags,
        i,
        p.x + Math.cos(yaw) * 1.4,
        p.y + 3.5,
        p.z - Math.sin(yaw) * 1.4,
        1,
        1,
        1,
        0,
        yaw,
        wave,
      );
    });
  });

  if (index === 0 || index === 1) {
    const birds = pool(
      index === 0 ? "seabirds" : "canyon-hawks",
      sculpt((a) => {
        a(orb(), index === 0 ? 0xf9ffff : 0x77405c, 0, 0, 0, 0.25, 0.22, 0.7);
        a(
          new T.ConeGeometry(0.13, 0.45, 5),
          0xffc75d,
          0,
          0,
          -0.8,
          1,
          1,
          1,
          -PI / 2,
        );
      }),
      9,
    );
    const wings = pool(
      "flapping-wings",
      sculpt((a) =>
        a(
          new T.ConeGeometry(1, 1, 3),
          index === 0 ? 0xffffff : 0xc07f59,
          0,
          0,
          0,
          0.35,
          0.1,
          1.5,
          0,
          0,
          PI / 2,
        ),
      ),
      18,
    );
    callbacks.push((time, gentle) => {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.399 + (gentle ? 0 : time * 0.09),
          r = 50 + i * 9;
        const x = center.p.x + Math.cos(a) * r,
          y = 30 + (i % 3) * 8,
          z = center.p.z + Math.sin(a) * r;
        put(birds, i, x, y, z, 1.8, 1.8, 1.8, 0, -a, 0);
        for (let s = 0; s < 2; s++) {
          const side = s ? 1 : -1;
          put(
            wings,
            i * 2 + s,
            x + Math.cos(a) * side * 1.3,
            y,
            z + Math.sin(a) * side * 1.3,
            1.4,
            1.4,
            1.4,
            0,
            -a,
            side * (gentle ? 0.1 : Math.sin(time * 4 + i) * 0.5),
          );
        }
      }
    });
  }

  if (index === 0) {
    const fish = pool(
      "jumping-fish",
      sculpt((a) => {
        a(orb(), 0xffbd4b, 0, 0, 0, 0.6, 0.9, 1.4);
        a(
          new T.ConeGeometry(0.85, 1.2, 3),
          0xff7947,
          0,
          0,
          1.6,
          1,
          1,
          1,
          PI / 2,
        );
        for (const s of [-1, 1])
          a(orb(), 0x123f66, s * 0.5, 0.2, -0.6, 0.15, 0.19, 0.2);
      }),
      10,
    );
    const fishLocations = Array.from({ length: 10 }, (_, i) =>
      at(feature.zone.d - 50 + i * 10, 25 + (i % 3) * 7),
    );
    callbacks.push((time, gentle) => {
      fish.count = gentle ? 3 : 10;
      for (let i = 0; i < fish.count; i++) {
        const p = fishLocations[i].p,
          phase = gentle ? 0.42 : (time * 0.18 + i * 0.21) % 1;
        put(
          fish,
          i,
          p.x,
          -2 + Math.sin(phase * PI) * 5,
          p.z + (phase - 0.5) * 9,
          1,
          1,
          1,
          (phase - 0.5) * 2,
          fishLocations[i].yaw,
        );
      }
    });
    const whale = pool("breaching-whale", whaleShape(), 1);
    const splash = pool(
      "whale-splash-arc",
      orb(),
      48,
      new T.MeshBasicMaterial({ color: 0xc6fff5 }),
    );
    const spout = pool(
      "whale-spout",
      orb(),
      40,
      new T.MeshBasicMaterial({ color: 0xd8fffb }),
    );
    const wake = pool(
      "whale-splash-rings",
      new T.TorusGeometry(1, 0.05, 4, 48),
      3,
      new T.MeshBasicMaterial({ color: 0x9ffff2 }),
    );
    const road = at(feature.zone.d + feature.zone.span / 2, 0).p;
    callbacks.push((time, gentle, race) => {
      const player = race.player,
        lap = Math.floor(player.d / lapLength),
        local = player.d - lap * lapLength;
      if (
        player.finish === null &&
        lap !== triggeredLap &&
        local >= feature.zone.d - feature.trigger.approach &&
        local <= feature.zone.d + feature.zone.span
      ) {
        triggeredLap = lap;
        surfacedAt = time;
      }
      const age = time - surfacedAt,
        active = age >= 0 && age < feature.spectacle.seconds;
      whale.count = active ? 1 : 0;
      splash.count = active ? (gentle ? 8 : 48) : 0;
      spout.count = active ? (gentle ? 10 : 40) : 0;
      wake.count = active ? 3 : 0;
      if (!active) return;
      const rise = gentle
        ? 0.72
        : Math.sin(Math.min(1, age / feature.spectacle.seconds) * PI);
      const y = WATER_Y - 6 + rise * 22;
      put(
        whale,
        0,
        center.p.x,
        y,
        center.p.z,
        1,
        1,
        1,
        gentle ? -0.1 : -0.45 + age * 0.13,
        center.yaw + PI / 2,
        gentle ? 0 : Math.sin(age) * 0.14,
      );
      for (let i = 0; i < splash.count; i++) {
        const a = i * 2.399,
          phase = gentle ? 0.3 : (age * 0.45 + i / 48) % 1,
          r = 7 + phase * 15;
        put(
          splash,
          i,
          center.p.x + Math.cos(a) * r,
          WATER_Y + 0.1 + Math.sin(phase * PI) * 8,
          center.p.z + Math.sin(a) * r * 0.65,
          0.4,
          0.6 + Math.sin(phase * PI) * 0.8,
          0.4,
        );
      }
      for (let i = 0; i < spout.count; i++) {
        const q = i / Math.max(1, spout.count - 1),
          phase = gentle ? q : (q + age * 0.12) % 1;
        // The arc crosses above the cars with >12 m clearance; no screen veil.
        put(
          spout,
          i,
          center.p.x + (road.x - center.p.x) * phase,
          y + 4 + (road.y + 17 - y) * phase + Math.sin(phase * PI) * 15,
          center.p.z + (road.z - center.p.z) * phase,
          0.3 + phase * 0.3,
          0.65,
          0.3 + phase * 0.3,
        );
      }
      for (let i = 0; i < 3; i++) {
        const r = 9 + (gentle ? i * 0.23 : (age * 0.3 + i / 3) % 1) * 17;
        put(
          wake,
          i,
          center.p.x,
          WATER_Y + 0.07 + i * 0.035,
          center.p.z,
          r,
          r * 0.8,
          1,
          PI / 2,
        );
      }
    });
  }

  if (index === 1) {
    const tumble = pool(
      "rolling-tumbleweeds",
      sculpt((a) => {
        for (let i = 0; i < 4; i++)
          a(
            new T.TorusGeometry(1, 0.1, 4, 12),
            i % 2 ? 0xc27f44 : 0xffc875,
            0,
            0,
            0,
            1,
            1,
            1,
            i * 0.7,
            i * 1.1,
            i * 0.6,
          );
      }),
      10,
    );
    const tumbleLocations = Array.from({ length: 10 }, (_, i) =>
      at(feature.zone.d - 55 + i * 14, i % 2 ? 11.5 : -11.5),
    );
    callbacks.push((time, gentle) => {
      tumbleLocations.forEach(({ p, yaw }, i) =>
        put(
          tumble,
          i,
          p.x + (gentle ? 0 : Math.sin(time * 0.35 + i) * 2),
          p.y + 1.1,
          p.z,
          1.1,
          1.1,
          1.1,
          0,
          yaw,
          gentle ? 0 : time * 0.8 + i,
        ),
      );
    });
    const rings = pool(
      "hanging-copper-rings",
      sculpt((a) => {
        a(new T.TorusGeometry(5.8, 0.42, 8, 48), 0xffa14d);
        a(new T.TorusGeometry(5.8, 0.1, 4, 48), 0xffe6a1, 0, 0, -0.4);
        for (let i = 0; i < 12; i++) {
          const a0 = (i * PI) / 6;
          a(
            orb(),
            0xffe8aa,
            Math.cos(a0) * 5.8,
            Math.sin(a0) * 5.8,
            -0.4,
            0.18,
            0.18,
            0.14,
          );
        }
      }),
      3,
    );
    const rig = pool(
      "drumstone-gantries",
      sculpt((a) => {
        for (const s of [-1, 1]) {
          a(new T.CylinderGeometry(1, 1.7, 18, 7), 0x873f45, s * 12, 9, 0);
          a(new T.CylinderGeometry(3.4, 3.4, 3, 12), 0xd77b4d, s * 12, 2, 0);
          a(
            new T.TorusGeometry(3.4, 0.15, 4, 24),
            0xffd47e,
            s * 12,
            3.5,
            0,
            1,
            1,
            1,
            PI / 2,
          );
        }
        a(block(), 0xc67249, 0, 18, 0, 27, 1, 1);
        for (const x of [-6.5, -0.5])
          a(new T.CylinderGeometry(0.08, 0.08, 8, 5), 0xffcf8c, x, 14, 0);
      }),
      3,
    );
    const ringLocations = Array.from({ length: 3 }, (_, i) =>
      at(feature.zone.d + 10 + i * 11, feature.zone.x),
    );
    const rigLocations = Array.from({ length: 3 }, (_, i) =>
      at(feature.zone.d + 10 + i * 11, 0),
    );
    callbacks.push((time, gentle) => {
      ringLocations.forEach(({ p, yaw }, i) => {
        put(
          rings,
          i,
          p.x,
          p.y + 6,
          p.z,
          1,
          1,
          1,
          0,
          yaw,
          gentle ? 0 : Math.sin(time * 0.7 + i) * 0.04,
        );
        const q = rigLocations[i];
        put(rig, i, q.p.x, q.p.y, q.p.z, 1, 1, 1, 0, q.yaw);
      });
    });
  }

  if (index === 2) {
    const archShape = sculpt((a) => {
      a(new T.TorusGeometry(11, 0.3, 6, 32, PI), 0xffffff);
      for (const s of [-1, 1]) {
        a(block(), 0xffffff, s * 11, -1, 0, 0.6, 2, 0.6);
        a(
          new T.CylinderGeometry(1.3, 1.3, 2.2, 10),
          0xffffff,
          s * 10,
          1.4,
          0,
          1,
          1,
          1,
          PI / 2,
        );
      }
    });
    const arches = pool("orchestra-arches", archShape, 9, luminous);
    const archLocations = Array.from({ length: 9 }, (_, i) =>
      at(feature.zone.d + i * 5, 0),
    );
    const keys = pool(
      "orchestra-lane-keys",
      block(),
      27,
      new T.MeshBasicMaterial({ color: 0xffffff }),
    );
    const keyLocations = Array.from({ length: 27 }, (_, i) =>
      at(feature.zone.d + Math.floor(i / 3) * 5, ((i % 3) - 1) * 4.6),
    );
    const signs = pool(
      "neon-signs",
      sculpt((a) => {
        a(block(), 0x24134e, 0, 0, 0, 6, 4, 0.3);
        for (const s of [-1, 1])
          a(
            new T.TorusGeometry(0.7, 0.13, 4, 12),
            0x31fff3,
            s * 1.3,
            0.4,
            -0.2,
          );
        a(
          new T.TorusGeometry(1, 0.12, 4, 16, PI),
          0xff72d8,
          0,
          -0.4,
          -0.2,
          1.5,
          0.7,
          1,
          0,
          0,
          PI,
        );
      }),
      12,
      luminous,
    );
    const signLocations = Array.from({ length: 12 }, (_, i) =>
      at(feature.zone.d - 35 + i * 10, i % 2 ? 17 : -17),
    );
    const beams = pool(
      "city-searchlights",
      new T.ConeGeometry(9, 70, 12, 1, true),
      6,
      new T.MeshBasicMaterial({
        color: 0x7acaff,
        transparent: true,
        opacity: 0.07,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: T.AdditiveBlending,
      }),
    );
    callbacks.push((time, gentle, race) => {
      const local = T.MathUtils.euclideanModulo(race.player.d, lapLength),
        inside =
          local >= feature.zone.d &&
          local <= feature.zone.d + feature.zone.span;
      const cell = inside
        ? Math.floor((local - feature.zone.d) / 10) * 3 +
          orchestraLane(race.player.x)
        : -1;
      if (
        cell !== previousCell &&
        cell >= 0 &&
        time - lastNote >= ORCHESTRA_COOLDOWN &&
        race.player.finish === null
      ) {
        lastNote = time;
        const notes = orchestraMotifs[cell % 3];
        for (let i = 0; i < 3; i++)
          audio?.note(notes[i], {
            duration: 0.18,
            delay: i * 0.11,
            gain: 0.035,
            type: "sine",
          });
      }
      previousCell = cell;
      archLocations.forEach(({ p, yaw }, i) => {
        const distance = Math.abs(local - feature.zone.d - i * 5);
        put(arches, i, p.x, p.y + 1.5, p.z, 1, 1, 1, 0, yaw);
        // A broad travelling glow, with no hard flash or speed-driven strobe.
        tint
          .setHex(i % 2 ? 0xec4db8 : 0x30cfd8)
          .lerp(litArch, Math.max(0, 1 - distance / 16));
        arches.setColorAt(i, tint);
      });
      keyLocations.forEach(({ p, yaw }, i) =>
        put(
          keys,
          i,
          p.x,
          p.y + 0.12,
          p.z,
          i % 3 === 1 ? 1.3 : 2.7,
          0.035,
          0.55,
          0,
          yaw,
          0,
          [0x33e5f7, 0xffd064, 0xff5bbe][i % 3],
        ),
      );
      signLocations.forEach(({ p, yaw }, i) => {
        const glow = gentle ? 1 : 0.85 + 0.15 * Math.sin(time * 1.7 + i * 2.4);
        put(
          signs,
          i,
          p.x,
          p.y + 7,
          p.z,
          1,
          1,
          1,
          0,
          yaw + (i % 2 ? PI / 2 : -PI / 2),
          0,
        );
        tint.setRGB(glow, glow, glow);
        signs.setColorAt(i, tint);
      });
      for (let i = 0; i < 6; i++) {
        const p = signLocations[i * 2].p;
        put(
          beams,
          i,
          p.x,
          p.y + 35,
          p.z,
          1,
          1,
          1,
          0.3,
          0,
          PI + (gentle ? 0.3 : Math.sin(time * 0.17 + i) * 0.5),
        );
      }
    });
  }

  if (index === 3) {
    const positions = [],
      colors = [],
      uvs = [],
      indices = [];
    const color = new T.Color();
    for (let row = 0; row < 3; row++)
      for (let i = 0; i <= 48; i++) {
        const p = at(feature.zone.d - 12 + i * 1.35, -9 + row * 8).p;
        for (let side = 0; side < 2; side++) {
          positions.push(
            p.x,
            p.y + 10 + side * 10 + Math.sin(i * 0.25 + row) * 2,
            p.z,
          );
          color.setHex(
            side
              ? [0x4886ff, 0xbc75ff, 0x41dfd5][row]
              : [0x76ffd4, 0x4ce6ff, 0xefa9f9][row],
          );
          color.toArray(colors, colors.length);
          uvs.push(i / 48, side);
        }
        if (i < 48) {
          const n = row * 98 + i * 2;
          indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
        }
      }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    const aurora = own(
      geo,
      new T.ShaderMaterial({
        side: T.DoubleSide,
        transparent: true,
        forceSinglePass: true,
        depthWrite: false,
        vertexColors: true,
        uniforms: { time: { value: 0 }, jump: { value: 0 } },
        vertexShader: `uniform float time;uniform float jump;varying vec3 vColor;varying vec2 vUv;
      void main(){vec3 p=position;p.y+=sin(p.z*.08+time*.5)*1.4+jump*1.5;p.x+=sin(p.z*.08+time*.35)*2.;vColor=color;vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
        fragmentShader: `varying vec3 vColor;varying vec2 vUv;void main(){float bands=.42+.25*pow(sin(vUv.x*155.),2.);float edge=pow(sin(vUv.y*3.14159),.35);gl_FragColor=vec4(vColor,bands*edge);${output}}`,
      }),
      "aurora-curtains",
    );
    const snow = pool(
      "soft-snowfall",
      new T.OctahedronGeometry(0.12),
      96,
      new T.MeshBasicMaterial({ color: 0xffffff }),
    );
    const ribbon = pool(
      "ice-ribbon-crystals",
      new T.OctahedronGeometry(1),
      18,
      new T.MeshLambertMaterial({ color: 0x88eafa, emissive: 0x18467d }),
    );
    const crystalLocations = Array.from({ length: 18 }, (_, i) =>
      at(feature.zone.d + i * 2, -7.7),
    );
    callbacks.push((time, gentle, race) => {
      aurora.material.uniforms.time.value = gentle ? 0 : time;
      let jump = 0;
      for (const car of race.cars) {
        const distance = T.MathUtils.euclideanModulo(car.d, lapLength);
        if (
          distance > feature.zone.d - 20 &&
          distance < feature.zone.d + feature.zone.span + 20
        )
          jump = Math.max(jump, car.height || 0);
      }
      aurora.material.uniforms.jump.value = gentle ? 0 : Math.min(4, jump);
      snow.count = gentle ? 12 : 96;
      const local = T.MathUtils.euclideanModulo(race.player.d, lapLength),
        p = samples[Math.floor(local / 5) % samples.length];
      for (let i = 0; i < snow.count; i++)
        put(
          snow,
          i,
          p.x + Math.sin(i * 73) * 36,
          p.y + 3 + ((((i * 0.73 - (gentle ? 0 : time * 0.8)) % 20) + 20) % 20),
          p.z + Math.cos(i * 59) * 40,
          1,
          1,
          1,
        );
      crystalLocations.forEach(({ p, yaw }, i) =>
        put(
          ribbon,
          i,
          p.x,
          p.y + 1.1,
          p.z,
          0.7,
          1.4 + (i % 3) * 0.3,
          0.7,
          0,
          yaw,
          i % 2 ? 0.3 : -0.3,
        ),
      );
    });
  }

  // Five total draws for the whole encounter: merged deck/furniture, rings,
  // foam blocks, star crest, and a shared guide/light pool. Build all once.
  const look = [
    {
      deck: [0xc88342, 0xe6ad64],
      structure: 0x7c492f,
      rail: 0x2ce3cf,
      foam: [0xff527b, 0x31e7d1, 0xffc539],
    },
    {
      deck: [0x46536b, 0x59677e],
      structure: 0x9e442e,
      rail: 0xff792a,
      foam: [0xff7935, 0x38e4df, 0xffd04e],
    },
    {
      deck: [0x1a1643, 0x282051],
      structure: 0x242158,
      rail: 0x18e8ff,
      foam: [0xff39d1, 0x22eaff, 0xffe04b],
    },
    {
      deck: [0x7cdbf3, 0xbbf3ff],
      structure: 0x278bcb,
      rail: 0xe7ffff,
      foam: [0x248dff, 0xb1f6ff, 0xc76bff],
    },
  ][index];
  const deckPositions = [],
    deckColors = [],
    deckSamples = [];
  const deckColor = new T.Color();
  function ribbon(d, span, x, width, h0, h1, color, part) {
    const n = Math.ceil(span * (part === "approach" ? 4 : 1));
    for (let i = 0; i < n; i++) {
      const a = d + (span * i) / n,
        b = d + (span * (i + 1)) / n;
      for (const [along, side] of [
        [a, -1],
        [a, 1],
        [b, 1],
        [a, -1],
        [b, 1],
        [b, -1],
      ]) {
        const lateral = x + (side * width) / 2,
          h =
            part === "approach"
              ? rampDeckHeight(ramp, along)
              : h0 + ((h1 - h0) * (along - d)) / span,
          p = at(along, lateral).p;
        deckSamples.push({
          d: along,
          x: lateral,
          h,
          vertex: deckPositions.length / 3,
          part: part === "approach" && along === ramp.d ? "lip" : part,
        });
        deckPositions.push(p.x, p.y + h, p.z);
        const paint =
          part === "approach"
            ? look.deck[Math.floor((a - d) * 2 + 0.001) % 2]
            : color;
        deckColor.setHex(paint).toArray(deckColors, deckColors.length);
      }
    }
  }
  ribbon(
    ramp.d - ramp.span,
    ramp.span,
    ramp.x,
    ramp.width,
    0.06,
    ramp.lipHeight,
    ramp.color,
    "approach",
  );
  ribbon(
    ramp.landingD,
    ramp.landingSpan,
    ramp.x,
    ramp.landingWidth,
    0.055,
    0.055,
    0x197a94,
    "landing",
  );
  // A calm white edge and broad alternating touchdown bars, readable from air.
  for (const side of [-1, 1]) {
    ribbon(
      ramp.landingD,
      ramp.landingSpan,
      ramp.x + side * (ramp.landingWidth / 2 - 0.18),
      0.27,
      0.068,
      0.068,
      0xfaffdc,
      "edge",
    );
    ribbon(
      ramp.d - 28,
      28,
      ramp.safeX + side * 1.6,
      0.16,
      0.055,
      0.055,
      0x9bf5c0,
      "bypass",
    );
  }
  for (let i = 0; i < 7; i++)
    ribbon(
      ramp.landingD + 1 + i * 8,
      1.2,
      ramp.x,
      ramp.landingWidth - 1,
      0.07,
      0.07,
      i % 2 ? 0xfaffdc : ramp.color,
      "touchdown",
    );
  for (const d of [
    ramp.d - 24,
    ramp.d - 18,
    ramp.d - 12,
    ramp.d - 6,
    ramp.d - 2,
  ]) {
    for (const side of [-1, 1]) {
      const corners = [
        [0.12, 0.9],
        [1.95, -0.5],
        [1.95, -1.15],
        [0.12, 0.25],
      ];
      for (const i of side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
        const along = d + corners[i][1],
          x = ramp.x + side * corners[i][0],
          h =
            along < ramp.d - ramp.span
              ? 0.09
              : rampDeckHeight(ramp, along) + 0.04,
          p = at(along, x).p;
        deckPositions.push(p.x, p.y + h, p.z);
        deckColor
          .setHex(along < ramp.d - ramp.span ? ramp.color : 0xfaffd4)
          .toArray(deckColors, deckColors.length);
      }
    }
  }
  const deckGeometry = new T.BufferGeometry();
  deckGeometry.setAttribute(
    "position",
    new T.Float32BufferAttribute(deckPositions, 3),
  );
  deckGeometry.setAttribute(
    "color",
    new T.Float32BufferAttribute(deckColors, 3),
  );
  deckGeometry.computeVertexNormals();
  const deck = own(deckGeometry, luminous, "mega-ramp-deck");
  deck.userData.samples = deckSamples;
  deck.userData.featureId = ramp.id;

  const furniture = sculpt((add) => {
    // Sculpt in road coordinates at each anchor, then bake to world space.
    const anchor = new T.Object3D(),
      position = new T.Vector3();
    function local(d, x, draw) {
      const f = at(d, x);
      anchor.position.copy(f.p);
      anchor.rotation.set(0, f.yaw, 0);
      anchor.updateMatrix();
      draw(
        (
          geo,
          color,
          px = 0,
          py = 0,
          pz = 0,
          sx = 1,
          sy = 1,
          sz = 1,
          rz = 0,
        ) => {
          position.set(px, py, pz).applyMatrix4(anchor.matrix);
          // All pieces rotate around local Z after yaw. Bake that rotation into
          // the input geometry so sculpt's world transform stays unambiguous.
          geo.scale(sx, sy, sz);
          geo.rotateZ(rz);
          geo.rotateY(f.yaw);
          add(geo, color, position.x, position.y, position.z);
        },
      );
    }
    // Solid curved cheeks, high rails and different construction per island.
    for (let i = 0; i < 16; i++) {
      const d = ramp.d - ramp.span + ((i + 0.5) * ramp.span) / 16,
        height = rampDeckHeight(ramp, d),
        slope = Math.atan(rampDeckSlope(ramp, d));
      local(d, ramp.x, (a) => {
        for (const side of [-1, 1]) {
          a(
            block(),
            look.structure,
            side * (ramp.width / 2 - 0.12),
            height / 2,
            0,
            0.32,
            height + 0.06,
            0.53,
          );
          const rail = new RoundedBoxGeometry(
            0.43,
            0.55,
            0.65,
            2,
            0.12,
          ).rotateX(slope);
          a(
            rail,
            i % 4 < 2 ? look.rail : ramp.color,
            side * (ramp.width / 2 - 0.12),
            height + 0.62,
            0,
          );
          if (i % 4 === 1) {
            a(
              block(),
              look.structure,
              side * (ramp.width / 2 - 0.12),
              height + 0.3,
              0,
              0.24,
              0.7,
              0.24,
            );
            if (index === 1)
              a(
                orb(),
                0xc7d9e7,
                side * (ramp.width / 2 + 0.07),
                height * 0.65,
                0,
                0.16,
                0.16,
                0.16,
              );
            if (index === 3)
              a(
                new T.OctahedronGeometry(0.42),
                0xc7ffff,
                side * (ramp.width / 2 + 0.1),
                height + 0.7,
                0,
              );
          }
        }
      });
    }
    local(ramp.d, ramp.x, (a) => {
      a(block(), 0xfaffdc, 0, ramp.lipHeight, 0, ramp.width, 0.16, 0.26);
      // Finish-like takeoff towers and pennants make the kicker visible over cars.
      for (const side of [-1, 1]) {
        a(
          new RoundedBoxGeometry(0.5, 9, 0.5, 2, 0.12),
          look.structure,
          side * 3.85,
          4.5,
          0,
        );
        a(orb(), ramp.color, side * 3.85, 9.2, 0, 0.65, 0.65, 0.65);
        for (let j = 0; j < 3; j++)
          a(
            block(),
            j % 2 ? look.rail : ramp.color,
            side * 3.85,
            7.1 + j * 0.6,
            0,
            1.05,
            0.32,
            0.8,
          );
      }
      a(block(), 0xfaffdc, 0, 8.65, 0, 7.7, 0.09, 0.09);
      for (let j = 0; j < 9; j++) {
        const triangle = new T.ConeGeometry(0.47, 1.1, 3).rotateZ(PI);
        a(
          triangle,
          j % 2 ? look.rail : ramp.color,
          (j - 4) * 0.82,
          8.05,
          0,
          1,
          1,
          0.12,
        );
      }
    });
    for (const signD of [ramp.approachSignD, ramp.d - 12])
      local(signD, -14, (a) => {
        a(block(), 0x22375a, 0, 5, 0, 0.65, 10, 0.6);
        a(block(), ramp.color, 0, 11, 0, 12, 9, 0.7);
        a(block(), 0x152b51, 0, 11, 0.42, 10.9, 7.9, 0.18);
        // Original toy-car picture: wheels, windscreen, swooping dotted flight.
        a(block(), 0xfaffdc, -1.9, 11.6, 0.65, 4.2, 1.6, 0.25, 0.22);
        a(block(), 0x62ecf5, -1.9, 12.55, 0.65, 2.3, 1, 0.26, 0.22);
        for (const x of [-3.1, -0.7])
          a(
            new T.CylinderGeometry(0.65, 0.65, 0.24, 12).rotateX(PI / 2),
            ramp.color,
            x,
            10.7 + (x + 1.9) * 0.22,
            0.85,
          );
        a(block(), ramp.color, -2.4, 8.1, 0.65, 4, 0.7, 0.25, 0.3);
        for (let i = 0; i < 5; i++)
          a(
            orb(),
            0xfaffdc,
            0.8 + i * 0.7,
            13.2 - i * i * 0.19,
            0.7,
            0.21,
            0.21,
            0.16,
          );
        a(
          new T.ConeGeometry(0.7, 1.5, 3).rotateZ(PI),
          ramp.color,
          3.8,
          9.2,
          0.7,
        );
        a(block(), 0xfaffdc, 3.7, 7.9, 0.7, 2, 0.25, 0.2);
      });
    local(ramp.d - 18, ramp.safeX, (a) => {
      a(block(), 0xb9ffe4, 0, 0.08, 0.5, 0.55, 0.05, 3.2);
      for (const side of [-1, 1]) {
        const geo = block();
        geo.scale(1.7, 0.05, 0.42).rotateY(-side * 0.65);
        a(geo, 0xb9ffe4, side * 0.55, 0.08, -1);
      }
    });
    // Landing flags sit beyond the road; the playable ribbon stays clear.
    for (const side of [-1, 1])
      local(ramp.archD, side * 9, (a) => {
        a(block(), 0x263b61, 0, 3, 0, 0.22, 6, 0.22);
        a(block(), ramp.color, 0, 5.1, 0, 2, 1.6, 0.14);
        a(new T.OctahedronGeometry(1), 0xfaffdc, 0, 7, 0, 0.8, 0.8, 0.4);
      });
  });
  const mergedDeck = mergeGeometries([deckGeometry, furniture]);
  deck.geometry = mergedDeck;
  resources.add(mergedDeck);
  resources.delete(deckGeometry);
  deckGeometry.dispose();
  furniture.dispose();
  const flightRings = pool(
    "mega-flight-rings",
    sculpt((a) => {
      a(new T.TorusGeometry(6.1, 0.43, 8, 48), ramp.color);
      a(new T.TorusGeometry(6.1, 0.16, 4, 48), 0xfaffdc, 0, 0, 0.3);
    }),
    ramp.ringDistances.length,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  const ringFades = new T.InstancedBufferAttribute(
    new Float32Array(ramp.ringDistances.length).fill(1),
    1,
  );
  ringFades.setUsage(T.DynamicDrawUsage);
  flightRings.geometry.setAttribute("instanceFade", ringFades);
  flightRings.material.onBeforeCompile = instanceFadeShader;
  ramp.ringDistances.forEach((distance, i) => {
    const f = at(ramp.d + distance, ramp.x),
      time = distance / 35;
    put(
      flightRings,
      i,
      f.p.x,
      f.p.y +
        1.1 +
        rampVisualLift(ramp, ramp.d + distance, ramp.x) +
        ramp.launchSpeed * time -
        10.5 * time * time,
      f.p.z,
      1,
      1,
      1,
      0,
      f.yaw,
    );
  });
  const foam = pool(
    "mega-foam-arch",
    new RoundedBoxGeometry(1, 1, 1, 2, 0.14),
    14,
    new T.MeshLambertMaterial({ color: 0xffffff, emissive: 0x333333 }),
  );
  foam.userData.featureId = ramp.id;
  foam.userData.d = ramp.archD;
  const archFrame = at(ramp.archD, ramp.x),
    archPositions = [],
    archTransform = new T.Object3D(),
    archVector = new T.Vector3();
  for (let i = 0; i < 14; i++) {
    const side = i < 8 ? (i < 4 ? -1 : 1) : 0;
    archPositions.push({
      x: side ? side * 3.35 : (i - 10.5) * 1.3,
      y: side ? 0.86 + (i % 4) * 1.73 : 7.75,
      sx: side ? 1.28 : 1.26,
      sy: side ? 1.64 : 1.42,
    });
  }
  const starOutline = new T.Shape();
  for (let i = 0; i < 16; i++) {
    const angle = PI / 2 + (i * PI) / 8,
      radius = i % 2 ? 1.42 : 2.35;
    if (i === 0)
      starOutline.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    else starOutline.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  starOutline.closePath();
  const crest = own(
    sculpt((a) => {
      a(
        new T.ExtrudeGeometry(starOutline, {
          depth: 0.5,
          bevelEnabled: true,
          bevelThickness: 0.16,
          bevelSize: 0.12,
          bevelSegments: 2,
          steps: 1,
        }),
        0xffe84e,
      );
      a(orb(), 0x18334e, -0.48, 0.25, 0.72, 0.16, 0.24, 0.1);
      a(
        new RoundedBoxGeometry(0.4, 0.12, 0.1, 1, 0.05),
        0x18334e,
        0.48,
        0.25,
        0.72,
      );
      a(
        new T.TorusGeometry(0.45, 0.1, 4, 12, PI),
        0x18334e,
        0,
        -0.1,
        0.73,
        1,
        0.75,
        1,
        0,
        0,
        PI,
      );
    }),
    luminous,
    "mega-arch-star",
  );
  crest.position.copy(archFrame.p);
  crest.position.y += 10;
  crest.rotation.set(0, archFrame.yaw, 0, "YXZ");
  crest.userData.featureId = ramp.id;

  // One instanced draw shares the faint flight dots and the launch bulbs.
  // Per-instance alpha fades the arc without changing its readable trajectory.
  const arcCount = 27,
    bulbCount = 18,
    guideCount = arcCount + bulbCount;
  const guideGeometry = orb(),
    fades = new T.InstancedBufferAttribute(new Float32Array(guideCount), 1);
  fades.setUsage(T.DynamicDrawUsage);
  guideGeometry.setAttribute("instanceFade", fades);
  const guideMaterial = new T.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  guideMaterial.onBeforeCompile = instanceFadeShader;
  const guides = pool(
    "mega-launch-guides",
    guideGeometry,
    guideCount,
    guideMaterial,
  );
  for (let i = 0; i < arcCount; i++) {
    const distance = 3 + i * 2.7,
      time = distance / 35,
      f = at(ramp.d + distance, ramp.x);
    put(
      guides,
      i,
      f.p.x,
      f.p.y +
        1.1 +
        rampVisualLift(ramp, ramp.d + distance, ramp.x) +
        23 * time -
        10.5 * time * time,
      f.p.z,
      0.22,
      0.22,
      0.22,
      0,
      0,
      0,
      0xc8ffff,
    );
  }
  for (let i = 0; i < bulbCount; i++) {
    const d = ramp.d - ramp.span + ((i >> 1) * ramp.span) / 8,
      f = at(d, ramp.x + (i % 2 ? 1 : -1) * (ramp.width / 2 - 0.12));
    put(
      guides,
      arcCount + i,
      f.p.x,
      f.p.y + rampDeckHeight(ramp, d) + 1.03,
      f.p.z,
      0.25,
      0.25,
      0.25,
      0,
      0,
      0,
      i % 4 < 2 ? look.rail : ramp.color,
    );
  }
  callbacks.push((time, gentle, race) => {
    const age = time - archBrokenAt,
      broken =
        age >= 0 && Math.floor(race.player.d / lapLength) <= archBrokenLap;
    // C receives the same archBroken event and owns all flying chunks.
    foam.count = broken ? 0 : 14;
    crest.visible = !broken;
    archTransform.position.copy(archFrame.p);
    archTransform.rotation.set(0, archFrame.yaw, 0);
    archTransform.updateMatrix();
    for (let i = 0; i < foam.count; i++) {
      const p = archPositions[i],
        wobble = gentle ? 0 : Math.sin(time * 1.7 + i * 0.8) * 0.045;
      archVector
        .set(p.x + wobble * 0.4, p.y, 0)
        .applyMatrix4(archTransform.matrix);
      put(
        foam,
        i,
        archVector.x,
        archVector.y,
        archVector.z,
        p.sx,
        p.sy,
        1.4,
        0,
        archFrame.yaw,
        wobble,
        look.foam[i % 3],
      );
    }
    crest.rotation.z = gentle ? 0 : Math.sin(time * 1.7) * 0.05;
    const delta =
      T.MathUtils.euclideanModulo(
        race.player.d - ramp.d + lapLength / 2,
        lapLength,
      ) -
      lapLength / 2;
    // A passed ring can sit between the chase camera and the car. Fade that
    // rim behind the racer, preserving full size/brightness through the pass.
    for (let i = 0; i < ramp.ringDistances.length; i++)
      ringFades.setX(
        i,
        1 - T.MathUtils.clamp((delta - ramp.ringDistances[i] - 4) / 6, 0, 1),
      );
    ringFades.needsUpdate = true;
    const inView = delta >= -165 && delta < 100;
    const flight = Math.min(1, (race.player.height || 0) / 3);
    const arcAlpha = inView ? (gentle ? 0.25 : 0.33) * (1 - 0.94 * flight) : 0;
    for (let i = 0; i < arcCount; i++) fades.setX(i, arcAlpha);
    for (let i = 0; i < bulbCount; i++) {
      const glow = gentle
        ? 0.9
        : 0.45 +
          0.55 *
            Math.pow(
              0.5 + 0.5 * Math.sin(time * PI * 2 * 1.4 - (i >> 1) * 0.7),
              3,
            );
      fades.setX(arcCount + i, glow);
    }
    fades.needsUpdate = true;
  });

  const preview = {
    course: index,
    time: 0,
    player: { d: 0, x: 0, height: 0, finish: 0 },
    cars: [],
  };
  // Only ambient decoration is thinned. Race landmarks, lane keys and safe
  // routes stay complete at every tier. Groups keep birds and wings together.
  const densityGroups = {
    "drifting-clouds": 3,
    seabirds: 1,
    "canyon-hawks": 1,
    "flapping-wings": 2,
    "jumping-fish": 1,
    "whale-splash-arc": 1,
    "whale-spout": 1,
    "rolling-tumbleweeds": 1,
    "soft-snowfall": 1,
  };
  function update(race, dt = 0, prefs = {}) {
    if (disposed) return;
    // Track cards change before a new Race is created. Keep a quiet, correctly
    // placed world in the garage instead of reading the previous course's car.
    if (!race || race.course !== index) race = preview;
    root.visible = true;
    // The legacy presenter assumes the first descriptor is a whale. Supersede
    // those two pools on every course, after race effects have updated them.
    const oldWhale = scene.getObjectByName("whale-wake"),
      oldWater = scene.getObjectByName("whale-water");
    if (oldWhale) oldWhale.visible = false;
    if (oldWater) oldWater.visible = false;
    if (race !== previousRace || race.time < previousTime) {
      previousRace = race;
      triggeredLap = -1;
      surfacedAt = -Infinity;
      lastNote = -Infinity;
      previousCell = -1;
      archBrokenAt = -Infinity;
      archBrokenLap = -1;
      archCredits.fill(-1);
    }
    const gentle = !!(prefs.gentleEffects || prefs.reducedMotion);
    const density = Math.max(0.25, Math.min(1, prefs.particleScale ?? 1));
    for (const mesh of pools)
      if (mesh.userData.fullCount !== undefined)
        mesh.count = mesh.userData.fullCount;
    for (const callback of callbacks) callback(race.time, gentle, race);
    for (const mesh of pools) {
      mesh.userData.fullCount = mesh.count;
      const group = densityGroups[mesh.name];
      if (group)
        mesh.count = Math.floor((mesh.count * density) / group) * group;
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    previousTime = race.time;
    void dt;
  }
  // Populate every matrix/instance-colour buffer before the first render.
  update(preview, 0, { gentleEffects: true });
  return {
    update,
    // E forwards simulation events here; rendering never grants a reward.
    notify(type, payload, race) {
      if (
        disposed ||
        type !== "archBroken" ||
        payload?.featureId !== ramp.id ||
        !race ||
        race.course !== index
      )
        return;
      const actor = race.cars[payload.actorId];
      if (!actor) return;
      const lap = Math.floor(actor.d / lapLength);
      if (archCredits[actor.id] === lap || lap <= archBrokenLap) return;
      archCredits[actor.id] = lap;
      archBrokenAt = race.time;
      archBrokenLap = lap;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      for (const resource of resources) resource.dispose();
      root.clear();
    },
  };
}
