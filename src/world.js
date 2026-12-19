import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
const V = T.Vector3,
  pi = Math.PI;
import { themes, features } from "./terrain.mjs";
import {
  featureZones,
  rampProfiles,
  rampsForCourse,
  clearRampCorridors,
  rampVisualLift,
  rampDeckSlope,
} from "./course-features.mjs";
export const courses = themes;
export let track, length, landmarks, course;
const routes = [
  [
    [0, 1, 70],
    [0, 2, 0],
    [40, 6, -46],
    [115, 2, -77],
    [166, 4, -25],
    [133, 9, 48],
    [186, 5, 108],
    [150, 2, 168],
    [75, 7, 146],
    [18, 3, 139],
  ],
  [
    [0, 1, 70],
    [-13, 5, 4],
    [17, 12, -71],
    [75, 4, -68],
    [115, 3, 2],
    [178, 11, -30],
    [210, 3, 35],
    [164, 4, 80],
    [130, 10, 160],
    [58, 4, 180],
    [49, 9, 120],
  ],
  [
    [0, 1, 70],
    [24, 8, 12],
    [5, 4, -58],
    [75, 3, -90],
    [164, 10, -55],
    [145, 6, 5],
    [207, 1, 65],
    [198, 9, 139],
    [141, 6, 168],
    [93, 2, 103],
    [32, 9, 154],
  ],
  [
    [-30, 4, 70],
    [-19, 12, -21],
    [70, 23, -80],
    [160, 10, -65],
    [205, 3, 15],
    [190, 10, 97],
    [215, 17, 165],
    [144, 22, 189],
    [80, 11, 120],
    [10, 3, 174],
    [-50, 6, 145],
  ],
];
let turns, courseRamp;
export function bend(d) {
  return turns[((Math.round(d) % turns.length) + turns.length) % turns.length];
}
export function selectCourse(index) {
  course = index;
  // Round out tight corners before offsetting the road edges.
  let knots = routes[index].map((a) => new V(...a));
  for (let pass = 0; pass < (index === 0 ? 1 : 2); pass++) {
    knots = knots.map((v, i) =>
      v
        .clone()
        .multiplyScalar(0.76)
        .addScaledVector(knots[(i + 1) % knots.length], 0.12)
        .addScaledVector(knots[(i + knots.length - 1) % knots.length], 0.12),
    );
  }
  const scale = [1.08, 1.18, 1.22, 1.24][index];
  for (const v of knots) {
    v.x = 90 + (v.x - 90) * scale;
    v.z = 45 + (v.z - 45) * scale;
  }
  if (index === 1) knots.forEach((v, i) => (v.y = 10 + Math.sin(i * 1.8) * 8));
  if (index === 3) knots.reverse();
  track = new T.CatmullRomCurve3(knots, true);
  track.arcLengthDivisions = 1600;
  // Author from the real smoothed spline, never guessed world coordinates.
  // A 130 m straight core leaves 15 m on either side of the 100 m flight;
  // broad quintic shoulders preserve the existing 18 m inside-radius floor.
  const source = track,
    sourceLength = source.getLength(),
    start = sourceLength * rampProfiles[index].sourceProgress,
    middle = start + 50,
    center = source.getPointAt(middle / sourceLength),
    direction = source
      .getPointAt((start + 100) / sourceLength)
      .sub(source.getPointAt(start / sourceLength))
      .setY(0)
      .normalize(),
    count = Math.ceil(sourceLength / 4);
  const authored = Array.from({ length: count }, (_, i) => {
    const d = (i * sourceLength) / count,
      delta =
        T.MathUtils.euclideanModulo(
          d - middle + sourceLength / 2,
          sourceLength,
        ) -
        sourceLength / 2,
      u = T.MathUtils.clamp(
        (Math.abs(delta) - 65) / rampProfiles[index].blend,
        0,
        1,
      ),
      weight = 1 - u * u * u * (u * (u * 6 - 15) + 10);
    return source
      .getPointAt(i / count)
      .lerp(center.clone().addScaledVector(direction, delta), weight);
  });
  track = new T.CatmullRomCurve3(authored, true);
  track.arcLengthDivisions = 4800;
  length = track.getLength();
  courseRamp = rampsForCourse(length, index)[0];
  const path = Array.from({ length: Math.ceil(length) }, (_, d) => frame(d).p);
  turns = path.map((_, i) => Math.sin(frame(i - 8).yaw - frame(i + 8).yaw) * 2);
  landmarks = [];
  function add(x, z, radius, kind, h) {
    // Move each whole footprint beyond the verge. Check again after moving
    // because the nearest section of road can change around a hairpin.
    for (let j = 0; j < 120; j++) {
      const closest = path.reduce(
        (dist, p) => Math.min(dist, Math.hypot(p.x - x, p.z - z)),
        Infinity,
      );
      if (closest > radius + 15) {
        landmarks.push({ x, z, radius, kind, h });
        return;
      }
      const angle = Math.atan2(z - 52, x - 80);
      x += Math.cos(angle) * 4;
      z += Math.sin(angle) * 4;
    }
  }
  for (let i = 0; i < 28; i++)
    add(
      80 + Math.sin(i * 2.4) * (130 + i * 1.6),
      52 + Math.cos(i * 2.4) * (157 + i * 0.9),
      27,
      "mountain",
      14 + (i % 7) * 6,
    );
  for (const [x, z] of [
    [-25, 41],
    [88, 75],
    [129, -12],
    [168, 189],
  ])
    add(x, z, 15, "light");
}
selectCourse(0);
export function frame(d, x = 0) {
  const t = T.MathUtils.euclideanModulo(d / length, 1),
    p = track.getPointAt(t),
    f = track.getTangentAt(t);
  p.x -= f.z * x;
  p.z += f.x * x;
  return { p, yaw: Math.atan2(-f.x, -f.z), pitch: Math.asin(f.y) };
}
export function place(obj, d, x, h = 0, turn = 0) {
  const { p, yaw, pitch } = frame(d, x);
  obj.position.copy(p);
  // Only the existing car anchor opts in. Pickups, road, collision frames and
  // scenery keep their original coordinates. No per-frame objects are created.
  const local = T.MathUtils.euclideanModulo(d, length),
    lift = obj.userData.body ? rampVisualLift(courseRamp, local, x) : 0;
  let kickerPitch = 0;
  if (lift > 0) {
    const after = Math.max(0, Math.min(1, (local - courseRamp.d) / 10));
    kickerPitch =
      Math.atan(rampDeckSlope(courseRamp, local)) *
      (1 - after * after * (3 - 2 * after));
  }
  obj.position.y += h + lift;
  obj.rotation.set(pitch + kickerPitch, yaw + turn, 0, "YXZ");
}
const cube = new T.BoxGeometry(),
  sphere = new T.SphereGeometry(1, 12, 8);
const mats = new Map();
function mesh(parent, geo, c, x, y, z, w = 1, h = 1, l = 1) {
  if (!mats.has(c))
    mats.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.6 }));
  const m = new T.Mesh(geo, mats.get(c));
  m.position.set(x, y, z);
  m.scale.set(w, h, l);
  parent.add(m);
  return m;
}
const box = (a, ...args) => mesh(a, cube, ...args),
  ball = (a, ...args) => mesh(a, sphere, ...args);
function round(a, c, x, y, z, w, h, l, r = 0.1) {
  return mesh(a, new RoundedBoxGeometry(w, h, l, 2, r), c, x, y, z);
}
function tube(a, c, x, y, z, r, h, b = r, n = 12) {
  return mesh(a, new T.CylinderGeometry(r, b, h, n), c, x, y, z);
}
function group(a, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  a.add(g);
  g.position.set(x, y, z);
  return g;
}
// Bake static parts into a single draw call per model.
function bake(g) {
  g.updateWorldMatrix(true, true);
  const inverse = g.matrixWorld.clone().invert(),
    parts = [];
  g.traverse((m) => {
    if (!m.isMesh) return;
    const geo = m.geometry.index
      ? m.geometry.toNonIndexed()
      : m.geometry.clone();
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, m.matrixWorld));
    geo.deleteAttribute("uv");
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3)
      m.material.color.toArray(colors, i);
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    parts.push(geo);
  });
  const out = new T.Mesh(
    mergeGeometries(parts),
    new T.MeshLambertMaterial({ vertexColors: true }),
  );
  g.clear();
  g.add(out);
  return g;
}
export function label(parent, text, w, h, bg, fg = "#fff") {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = fg;
  ctx.font = "italic 1000 195px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 140, 450);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const m = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map, transparent: true }),
  );
  parent.add(m);
  return m;
}
const dark = 0x18203c,
  white = 0xfff9e9,
  gold = 0xffbe0a;
export function car(c, i) {
  const root = new T.Group(),
    g = group(root);
  round(g, dark, 0, 0.46, 0, 2.22, 0.44, 3.8, 0.2);
  round(g, c, 0, 0.83, 0, 2.4, 0.86, 4.05, 0.34);
  round(g, c, 0, 1.16, -0.78, 2.03, 0.32, 2.13, 0.16);
  round(g, 0x12305a, 0, 1.35, 0.26, 1.83, 1.17, 2.16, 0.53);
  round(g, c, 0, 1.86, 0.28, 1.59, 0.24, 1.55, 0.12);
  round(g, 0x3875aa, 0, 1.53, -0.737, 1.46, 0.38, 0.12, 0.06).rotation.x = 0.19;
  round(g, dark, 0, 0.72, -2.015, 1.26, 0.35, 0.1, 0.05);
  round(g, dark, 0, 0.91, 2, 2.06, 0.52, 0.14, 0.06);
  for (const s of [-1, 1]) {
    round(g, white, s * 0.18, 1.327, -1.28, 0.21, 0.025, 1.03, 0.011);
    box(g, white, s * 0.18, 1.991, 0.28, 0.21, 0.02, 1.29);
    round(
      g,
      white,
      s * 0.84,
      0.97,
      -1.985,
      0.49,
      0.24,
      0.115,
      0.055,
    ).rotation.z = s * 0.14;
    round(g, gold, s * 0.88, 0.65, -2, 0.28, 0.09, 0.08, 0.035);
    round(g, 0xff3828, s * 0.7, 0.94, 2.09, 0.5, 0.21, 0.07, 0.03);
    round(g, 0xff9765, s * 0.7, 0.97, 2.13, 0.39, 0.065, 0.02, 0.01);
    tube(g, 0x99aabe, s * 0.8, 0.43, 2, 0.19, 0.31).rotation.x = pi / 2;
    tube(g, dark, s * 0.8, 0.43, 2.16, 0.142, 0.025).rotation.x = pi / 2;
    box(g, dark, s * 0.73, 1.45, 1.61, 0.1, 0.52, 0.25);
    box(g, c, s * 1.16, 1.71, 1.65, 0.09, 0.34, 0.52);
    round(g, c, s * 1.13, 1.39, -0.43, 0.37, 0.22, 0.32);
    box(g, gold, s * 1.203, 0.64, 0, 0.026, 0.12, 1.6);
    for (const z of [-1.2, 1.2]) {
      round(g, c, s * 1.02, 1, z, 0.49, 0.5, 1.28, 0.23);
      for (const [x, r, color, w] of [
        [1.13, 0.66, dark, 0.48],
        [1.374, 0.43, white, 0.034],
        [1.4, 0.32, 0x354060, 0.04],
        [1.41, 0.157, gold, 0.052],
      ])
        tube(g, color, s * x, 0.56, z, r, w, r, 24).rotation.z = pi / 2;
    }
  }
  round(g, c, 0, 1.72, 1.65, 2.42, 0.17, 0.44, 0.08);
  round(g, white, 0, 0.9, 2.09, 0.66, 0.31, 0.06, 0.03);
  // Give each opponent a silhouette that reads in the chase camera.
  if (i === 1)
    for (const side of [-1, 1])
      box(g, gold, side * 0.8, 2.07, 1.62, 0.15, 0.72, 0.43).rotation.z =
        -side * 0.32;
  if (i === 2)
    for (let j = -2; j <= 2; j++)
      ball(g, white, j * 0.27, 2.08, 0, 0.12, 0.12, 0.12);
  if (i === 3)
    for (const side of [-1, 1])
      tube(g, 0x364065, side * 0.68, 1.88, 1.5, 0.13, 0.96);
  if (i === 4)
    for (const side of [-1, 1])
      ball(g, c, side * 0.67, 2, 0.24, 0.34, 0.36, 0.19);
  if (i === 5) box(g, white, 0, 2.21, 1.62, 2.6, 0.15, 0.52);
  // Original wave-racer silhouettes: wide shoulders, chunky tires and a
  // split wake fin. These bake into the existing single body draw call.
  for (const side of [-1, 1]) {
    const fin = mesh(
      g,
      new T.ConeGeometry(0.5, 1.4, 3),
      c,
      side * 1.03,
      1.8,
      1.48,
    );
    fin.rotation.set(0.25, side * 0.3, -side * 0.4);
  }
  if (i === 0) {
    box(g, gold, 0, 2.15, 0.65, 0.14, 0.5, 0.9).rotation.x = -0.28;
    round(g, white, 0, 0.88, -2.09, 1.25, 0.16, 0.12, 0.06);
  }
  bake(g);
  for (const s of [-1, 1]) {
    const logo = label(root, String(i || 7), 0.67, 0.68, "#fffae5", "#12214e");
    logo.position.set(s * 1.209, 0.984, 0);
    logo.rotation.y = (s * pi) / 2;
  }
  const plate = label(
    root,
    ["LEVI", "FINN", "SUNNY", "MINT", "POP", "SKY"][i],
    0.58,
    0.23,
    "#fff9e9",
    "#142048",
  );
  plate.position.set(0, 0.9, 2.13);
  const shade = new T.Mesh(
    new T.CircleGeometry(1, 32),
    new T.MeshBasicMaterial({
      color: 0x15123d,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  shade.rotation.x = -pi / 2;
  shade.scale.set(1.64, 2.47, 1);
  shade.position.y = 0.055;
  root.add(shade);
  // Append anchors only: painting still uses children[0].children[0], and
  // the legacy shadow stays at children[4]. Labels never inherit body shrink.
  const effectAnchor = group(root, 0, 1.1, 2);
  effectAnchor.name = "effect-anchor";
  Object.assign(root.userData, {
    body: g,
    shadow: shade,
    plate,
    effectAnchor,
  });
  return root;
}
function strip(parent, left, right, y, color, step = 1, skip = 1) {
  const points = [],
    N = 400;
  for (let i = 0; i < N; i += skip) {
    const a = frame((i * length) / N, left).p,
      b = frame((i * length) / N, right).p,
      c = frame(((i + step) * length) / N, right).p,
      d = frame(((i + step) * length) / N, left).p;
    for (const v of [a, b, c, a, c, d]) points.push(v.x, v.y + y, v.z);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geo.computeVertexNormals();
  mesh(parent, geo, color, 0, 0, 0);
}
export function island(scene) {
  scene.background = new T.Color(
    [0xb2f8f2, 0xffbc72, 0x593594, 0x79d5ef][course],
  );
  scene.fog = new T.FogExp2(
    [0xb2f8f2, 0xffbc72, 0x593594, 0x79d5ef][course],
    [0.0035, 0.004, 0.0045, 0.0038][course],
  );
  scene.add(
    new T.HemisphereLight(
      [0xfff9ed, 0xffceaa, 0x9cafff, 0xbee9ff][course],
      [0x85c5c7, 0xc27968, 0x42377f, 0x729ac0][course],
      [1.75, 1.5, 1.35, 1.65][course],
    ),
  );
  const sun = new T.DirectionalLight(
    [0xfff2d3, 0xffae88, 0xf082ff, 0xfffafa][course],
    [2.1, 2.3, 1.6, 1.9][course],
  );
  sun.position.set(-60, 90, -30);
  scene.add(sun);
  const land = group(scene);
  const ramp = rampsForCourse(length, course)[0];
  box(
    land,
    [0x00c6d9, 0xcf573a, 0x16123a, 0x56cee9][course],
    80,
    -2.7,
    70,
    1200,
    1,
    1200,
  );
  strip(land, -7, 7, 0, [0x494967, 0xa95736, 0x211e53, 0x709ec3][course]);
  for (const s of [-1, 1]) {
    const band = (a, b, y, c, n, m) =>
      strip(land, s > 0 ? a : -b, s > 0 ? b : -a, y, c, n, m);
    band(7, 7.55, 0, white);
    band(
      7,
      7.55,
      0.015,
      [0xff3549, 0x332445, 0xff15cb, 0x2082fa][course],
      1,
      2,
    );
    band(6.5, 6.7, 0.026, course === 2 ? 0x00ffff : white);
    band(2.3, 2.42, 0.022, course === 1 ? 0xffcd76 : 0xaeb4d0, 2, 5);
    band(7.55, 16, -0.04, [0xffdc86, 0xef9049, 0x7130b9, 0xf4ffff][course]);
    band(12.6, 13, 0.01, [0x55cc45, 0x8e392d, 0x00faff, 0x1574c0][course]);
    for (let i = 0; i < 200; i++) {
      const o = group(land),
        d = (i * length) / 200;
      const signClear =
        s > 0 ||
        [ramp.approachSignD, ramp.d - 12].every(
          (signD) =>
            Math.abs(
              T.MathUtils.euclideanModulo(d - signD + length / 2, length) -
                length / 2,
            ) > 10,
        );
      place(o, d, s * 14.5);
      box(
        o,
        [0xf0bd65, 0xa4422c, 0x352163, 0xc6faff][course],
        0,
        -14,
        0,
        3,
        27.5,
        length / 160,
      );
      if (i % 3 === 0)
        box(o, i % 2 ? white : 0xff4455, -s * 1.25, 0.43, 0, 0.24, 0.9, 0.23);
      if (course === 1 && i % 5 === 0 && signClear) {
        const cactus = group(o);
        cactus.scale.setScalar(1 + 0.45 * Math.sin(i));
        round(cactus, 0x309c63, 0, 2, 0, 0.85, 4, 0.85, 0.4);
        for (const k of [-1, 1]) {
          box(cactus, 0x268353, 0.55 * k, 2 + k * 0.5, 0, 1.3, 0.48, 0.48);
          round(
            cactus,
            0x309c63,
            1.12 * k,
            2.5 + k * 0.5,
            0,
            0.56,
            1.5,
            0.56,
            0.26,
          );
        }
        ball(cactus, 0xff5075, 0, 4.06, 0, 0.34, 0.23, 0.34);
      }
      if (course === 2) {
        box(o, 0x110d3e, 0, 0.64, 0, 1.1, 1.3, length / 190);
        box(
          o,
          i % 4 < 2 ? 0x00ffff : 0xff00ff,
          -s * 0.64,
          1,
          0,
          0.16,
          0.36,
          length / 190,
        );
        if (i % 5 === 0 && signClear) {
          box(o, 0x261948, 0, 4, 0, 0.55, 8, 0.55);
          box(o, 0x00ffff, -s * 1.8, 8, 0, 4, 0.2, 0.5);
        }
      }
      if (course === 3 && i % 2 === 0 && signClear) {
        const tree = group(o);
        tree.scale.setScalar(0.75 + 0.32 * Math.sin(i * 17));
        tube(tree, 0x754459, 0, 1, 0, 0.42, 2);
        for (let j = 0; j < 3; j++) {
          tube(
            tree,
            0x117b83,
            0,
            2.8 + j * 1.55,
            0,
            0.04,
            3.9,
            2.2 - j * 0.4,
            8,
          );
          tube(
            tree,
            white,
            0,
            3.35 + j * 1.55,
            0,
            0.02,
            3.45,
            2.04 - j * 0.4,
            8,
          );
        }
      }
      if (course === 0 && i % 6 === 0 && signClear) {
        const palm = group(o);
        palm.scale.setScalar(0.78 + 0.32 * Math.sin(i * 17 + s));
        tube(palm, 0xb06039, 0, 3, 0, 0.2, 6, 0.42, 8).rotation.z = 0.11 * s;
        for (let j = 0; j < 8; j++) {
          const leaf = group(palm, -0.32 * s, 6);
          leaf.rotation.y = (j * pi) / 4;
          ball(
            leaf,
            j % 2 ? 0x149944 : 0x70d520,
            1.33,
            0,
            0,
            1.91,
            0.28,
            0.65,
          ).rotation.z = j % 2 ? -0.32 : 0.27;
        }
        ball(palm, gold, 0, 5.64, 0, 0.48, 0.48, 0.48);
      } else if (course === 0 && i % 3 === 0 && signClear) {
        tube(o, white, 0, 2, 0, 0.055, 4);
        box(o, i % 2 ? 0xff1762 : 0x00a8ff, 0, 3, 0.56, 0.08, 1.8, 1.2);
      }
    }
  }
  for (const { x, z, h, kind } of landmarks) {
    if (kind !== "mountain") continue;
    if (course === 1) {
      for (let j = 0; j < 5; j++)
        tube(
          land,
          [0x933529, 0xc74f28, 0xef7538, 0xaa3724, 0xffac53][j],
          x,
          (j + 0.5) * h * 0.27 - 4,
          z,
          19 - j,
          h * 0.27,
          20 - j,
          7,
        );
      continue;
    }
    if (course === 2) {
      for (let j = -1; j <= 1; j++) {
        const tower = group(land, x + 12 * j, 0, z);
        const H = h * (1.65 + 0.6 * Math.sin(x * j + z));
        box(tower, 0x141236, 0, H / 2 - 3, 0, 11, H, 13);
        for (const face of [-1, 1]) {
          box(tower, 0xff00ff, face * 5.6, H / 2, 0, 0.32, H, 1);
          for (let y = 2; y < H - 4; y += 4) {
            box(
              tower,
              y % 3 ? 0x00ffff : 0xff0099,
              0,
              y,
              face * 6.55,
              8,
              0.9,
              0.3,
            );
            box(tower, 0x00ffff, face * 5.55, y, 0, 0.2, 0.6, 10);
          }
        }
      }
      continue;
    }
    if (course === 3) {
      tube(land, 0x4977b9, x, h * 0.72 - 4, z, 0.1, h * 1.44, 26, 7);
      tube(land, 0xf2fdff, x, h * 1.13 - 3, z, 0.1, h * 0.67, 13, 7);
      continue;
    }
    tube(land, 0xf88b58, x, h / 2 - 5, z, 12, h, 27, 9);
    tube(land, 0xffba72, x, h - 6, z, 12.4, 3, 13.6, 9);
    tube(land, 0x77cc37, x, h - 4, z, 11, 2, 13, 9);
    for (let j = -1; j < 2; j++)
      ball(
        land,
        white,
        x + j * 10,
        h + 18 - Math.abs(j) * 3,
        z,
        13,
        j ? 6 : 10,
        9,
      );
  }
  for (const { x, z, kind } of landmarks) {
    if (kind !== "light") continue;
    if (course === 1) {
      for (const k of [-1, 1])
        tube(land, 0xaf4229, x + k * 8, 7, z, 3, 20, 5, 7);
      box(land, 0xff8844, x, 18, z, 24, 5, 8);
      continue;
    }
    if (course === 3 || course === 2) {
      for (let j = -2; j <= 2; j++)
        tube(
          land,
          course === 3 ? 0x80faff : 0xff10ff,
          x + j * 3,
          5,
          z,
          0.05,
          20 - 4 * Math.abs(j),
          3,
          6,
        ).rotation.z = -j * 0.18;
      continue;
    }
    ball(land, 0x69d445, x, -4, z, 15, 8, 15);
    for (let j = 0; j < 5; j++)
      tube(
        land,
        j % 2 ? white : 0xff4051,
        x,
        5 + j * 3,
        z,
        3.5 - j * 0.3,
        3,
        3.8 - j * 0.3,
      );
    tube(land, dark, x, 19, z, 3.4, 0.75);
    tube(land, 0xffec83, x, 20.5, z, 2.1, 3);
    tube(land, 0xff4051, x, 23, z, 0.15, 3, 3.6);
  }
  // Tropical hot-air balloons and glints on the water
  if (course === 0)
    for (const [x, y, z, c] of [
      [24, 17, 95, 0xff2170],
      [89, 21, -20, 0xff6315],
      [-28, 20, -18, 0xff4646],
      [97, 19, 105, 0x6544ff],
      [222, 22, 56, 0xff3123],
    ]) {
      const air = group(land, x, y, z);
      for (let j = 0; j < 10; j++) {
        const angle = (j * Math.PI) / 5;
        ball(
          air,
          j % 2 ? gold : c,
          Math.sin(angle) * 2,
          0,
          Math.cos(angle) * 2,
          1.75,
          4.1,
          1.75,
        );
      }
      tube(air, 0x955030, 0, -5.6, 0, 1, 1.25, 0.78);
      for (const side of [-1, 1])
        tube(air, dark, side * 0.75, -4.2, 0, 0.06, 2);
    }
  if (course === 2) {
    for (let i = 0; i < 300; i++) {
      const a = (i * 6.28) / 300;
      ball(
        land,
        white,
        90 + Math.cos(a) * 95,
        25 + ((i * 73) % 60),
        50 + Math.sin(a) * 95,
        0.32,
        0.32,
        0.32,
      );
    }
    for (let i = 0; i < 24; i++) {
      const d = (Math.floor(i / 6) * 0.25 + 0.06 + (i % 6) * 0.014) * length;
      // Keep ordinary overhead hoops out of the mega jump's flight volume.
      if (d > ramp.d - 12 && d < ramp.d + 110) continue;
      const arch = group(land);
      place(arch, d, 0);
      const neon = new T.Mesh(
        new T.TorusGeometry(13.5, 0.32, 6, 32, Math.PI),
        new T.MeshBasicMaterial({ color: i % 2 ? 0xff39cd : 0x29ffff }),
      );
      arch.add(neon);
    }
  }
  if (course === 1 || course === 3) {
    for (let j = 0; j < 18; j++) {
      const g = group(land);
      place(g, (0.23 + j * 0.007) * length, 0);
      if (course === 1) {
        for (const side of [-1, 1])
          box(g, 0x623339, side * 13.9, 5, 0, 0.85, 11, 0.9);
        box(g, 0x713531, 0, 10.6, 0, 29, 0.85, 0.9);
        box(g, 0xffbe37, 0, 10, 0, 19, 0.28, 0.88);
      } else {
        const geo = new T.TorusGeometry(14.7, 1.25, 5, 12, Math.PI);
        mesh(g, geo, j % 2 ? 0x77ddf9 : 0xb2faff, 0, 0, 0);
        for (const x of [-8, 4, 8])
          tube(g, white, x, 11.5, 0, 0.67, 2 + Math.sin(x + j), 0.04, 5);
      }
    }
  }
  const spectacleZones = featureZones(length, course);
  scene.userData.featureZones = spectacleZones;
  // B appends these to terrain.features. Keep this renderer compatible with
  // both W0 and the integrated terrain without painting the wake twice.
  const zones = clearRampCorridors(
    features(length, course),
    length,
    course,
  ).filter((z) => !spectacleZones.some((f) => f.featureId === z.featureId));
  for (const z of [...zones, ...spectacleZones]) {
    for (let j = 0; j < z.span; j++) {
      const g = group(land);
      place(g, z.d + j + 0.5, z.x, 0.064);
      const jump = z.type === "jump",
        ice = z.type === "ice";
      const color =
        z.featureId === "whale-wake"
          ? 0x39e6a0
          : ice
            ? 0xa1f9ff
            : jump
              ? 0xff5607
              : z.type === "warp"
                ? 0x00faff
                : 0x20be70;
      box(g, color, 0, 0, 0, z.width, 0.04, 1.24);
      if (ice) {
        box(
          g,
          white,
          Math.sin(j) * (z.width / 2 - 0.8),
          0.034,
          0,
          1.5,
          0.02,
          0.077,
        ).rotation.y = j;
      } else if (j % 4 === 1) {
        for (const side of [-1, 1])
          box(
            g,
            white,
            side * z.width * 0.215,
            0.048,
            0,
            z.width * 0.48,
            0.05,
            0.42,
          ).rotation.y = -side * 0.45;
      }
    }
  }
  const gate = group(land);
  place(gate, 0, 0);
  for (let i = 0; i < 24; i++)
    for (let j = 0; j < 3; j++)
      box(
        gate,
        (i + j) % 2 ? white : dark,
        (i - 11.5) * 0.58,
        0.032,
        j * 0.58,
        0.58,
        0.028,
        0.58,
      );
  for (const s of [-1, 1]) box(gate, 0x15265a, s * 13.4, 5, 0, 0.75, 10, 0.8);
  box(gate, 0xff3558, 0, 9, 0, 28, 2.5, 0.9);
  for (let i = 0; i < 24; i++)
    box(
      gate,
      i % 2 ? dark : white,
      (i - 11.5) * 0.65,
      7.57,
      0,
      0.65,
      0.44,
      0.87,
    );
  bake(land);
  if (course === 2) {
    const colors = land.children[0].geometry.attributes.color;
    for (let i = 0; i < colors.count; i++) {
      if (
        (colors.getZ(i) > 0.88 && colors.getY(i) < 0.08) ||
        (colors.getY(i) > 0.9 && colors.getX(i) < 0.05)
      ) {
        colors.setXYZ(
          i,
          colors.getX(i) * 3,
          colors.getY(i) * 3,
          colors.getZ(i) * 3,
        );
      }
    }
  }
  const banner = label(scene, "TURBO TIDES", 14, 2.25, "#ff3558");
  place(banner, 0, 0, 9);
  banner.translateZ(0.47);
}
