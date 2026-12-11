import * as THREE from "three";
import {
  acaciaParts,
  at,
  ball,
  bananaParts,
  box,
  cabbageGeometry,
  cloudGeometry,
  coffeeGeometry,
  COLOR,
  cyl,
  houseParts,
  islandShape,
  leafGeometry,
  leafPoint,
  lerp,
  letterSprite,
  maizeGeometry,
  merge,
  mountainGeometry,
  paint,
  personGeometry,
  pinGeometry,
  random,
  slab,
  smooth,
  sunflowerGeometry,
  type P2,
  type V3,
} from "./models";

/**
 * The 3D farm on the landing page: a small block of Tanzanian farmland that
 * tells the product story as the visitor scrolls. Story position `p`:
 *   0 the whole farm        1 an officer walks a field boundary
 *   2 the field lifts out   3 a maize leaf is scanned
 *   4 fields coloured and raised by status
 * Loaded on demand by farm-story.tsx.
 */
export type FarmScene = {
  setProgress: (p: number, instant?: boolean) => void;
  setPointer: (x: number, y: number) => void;
  setPaused: (paused: boolean) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
};

type Options = {
  /** Which way the farm moves to leave room for the text */
  shift: "right" | "up" | "none";
  /** Height in pixels above the opening text, when the text is below the farm */
  openingSpace?: () => number;
  lowPower?: boolean;
  onReady?: () => void;
  onLost?: () => void;
};

type Crop = "maize" | "sunflower" | "cabbage" | "coffee";
type FieldDef = { points: readonly P2[]; color: string; crop: Crop; status: string; height: number; scale: number; gap: P2 };

/** The field in the middle: it is walked, mapped and lifted out. */
const MAPPED: readonly P2[] = [
  [-2.6, -2.2],
  [2.1, -2.5],
  [2.0, 2.0],
  [-2.9, 1.9],
];

const FIELDS: readonly FieldDef[] = [
  { points: MAPPED, color: "#8a5b38", crop: "maize", status: COLOR.approved, height: 1.1, scale: 0.72, gap: [0.48, 0.62] },
  { points: [[-7.5, -1.7], [-3.2, -2.1], [-3.5, 1.9], [-7.4, 1.8]], color: "#7c9a3f", crop: "sunflower", status: COLOR.waiting, height: 0.65, scale: 1.15, gap: [0.45, 0.5] },
  { points: [[-2.4, -6.9], [2.0, -6.8], [2.1, -3.1], [-2.6, -2.8]], color: "#6d8f3c", crop: "maize", status: COLOR.approved, height: 1.5, scale: 1, gap: [0.42, 0.5] },
  { points: [[3.8, -7.2], [7.5, -7.0], [7.4, -3.4], [3.8, -3.2]], color: "#9a6a42", crop: "coffee", status: COLOR.approved, height: 0.9, scale: 1, gap: [0.68, 0.7] },
  { points: [[-7.4, 3.6], [-3.0, 3.5], [-3.2, 7.3], [-7.1, 7.2]], color: "#80502f", crop: "cabbage", status: COLOR.correction, height: 0.4, scale: 1, gap: [0.46, 0.6] },
  { points: [[-2.5, 3.6], [2.1, 3.5], [2.2, 7.3], [-2.6, 7.4]], color: "#6b8a3a", crop: "maize", status: COLOR.approved, height: 1.25, scale: 0.95, gap: [0.44, 0.54] },
  { points: [[3.8, 3.5], [7.4, 3.6], [7.2, 7.2], [3.8, 7.3]], color: "#d8b65c", crop: "sunflower", status: COLOR.waiting, height: 0.75, scale: 1, gap: [0.42, 0.62] },
];

const centre = (pts: readonly P2[]): P2 => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];

function inside([x, z]: P2, pts: readonly P2[], margin: number) {
  const [cx, cz] = centre(pts);
  return pts.every((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d = (px: number, pz: number) => ((b[0] - a[0]) * (pz - a[1]) - (b[1] - a[1]) * (px - a[0])) / len;
    return d(x, z) * Math.sign(d(cx, cz)) >= margin;
  });
}

// The maize plant that gets scanned, and the leaf with the marks on it.
const SCANNED: V3 = [2.42, 0.02, 7.9];
const LEAF = { length: 0.66, width: 0.13, base: 0.42, turn: 0.45 };

/** Camera stops, one per step of the story. */
const SHOTS: readonly { pos: V3; look: V3 }[] = [
  { pos: [17, 16, 23], look: [0, -0.4, 0] },
  { pos: [7, 10, 12.5], look: [-0.3, 0, -0.1] },
  { pos: [8.5, 7, 13], look: [-0.3, 0.5, -0.1] },
  { pos: [3.32, 1.82, 9.45], look: [2.74, 0.84, 7.85] },
  { pos: [12, 24, 20], look: [0, 0.2, 0.2] },
];

export function createFarmScene(canvas: HTMLCanvasElement, options: Options): FarmScene {
  const { lowPower = false, shift } = options;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearAlpha(0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  let maxRatio = lowPower ? 1.5 : 1.75;

  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 160);

  scene.add(new THREE.HemisphereLight("#ffffff", "#c9d6b4", 1.9));
  const sun = new THREE.DirectionalLight("#fff3dc", 2.3);
  sun.position.set(-9, 16, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(lowPower ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 45 });
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  const time = { value: 0 };
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  // Crops bend a little in the wind.
  const windy = solid.clone();
  windy.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      float seed = instanceMatrix[3][0] * 0.6 + instanceMatrix[3][2] * 0.4;
      transformed.x += sin(uTime * 1.6 + seed) * 0.07 * position.y * position.y;`,
    );
  };

  const add = (geo: THREE.BufferGeometry, parent: THREE.Object3D = root, material: THREE.Material = solid) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Land, with a pit under the mapped field so it can lift out ----------------
  const rnd = random(7);
  const lower = islandShape(8.4, 1.3);
  add(
    merge([
      paint(slab(islandShape(8.6, 1.3), 0, 0.3, MAPPED), COLOR.grass),
      paint(slab(lower, -0.3, 0.55, MAPPED), COLOR.topsoil),
      paint(slab(lower, -0.85, 0.85, MAPPED), COLOR.laterite),
      paint(slab(islandShape(8.15, 1.3), -1.7, 0.75), COLOR.rock),
      paint(slab([[2.55, -8.3], [3.3, -8.3], [3.35, 8.4], [2.6, 8.4]], 0.03, 0.02), COLOR.road),
      paint(slab([[-8.4, 2.35], [8.4, 2.4], [8.4, 3.05], [-8.4, 3.05]], 0.028, 0.02), COLOR.road),
      paint(slab([[3.3, 0.6], [4.6, 0.6], [4.6, 1.1], [3.3, 1.1]], 0.026, 0.02), COLOR.road),
    ]),
  );

  const place = (parts: THREE.BufferGeometry[], x: number, z: number, s = 1, turn = 0) => {
    const m = new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(s, s, s)).setPosition(x, 0, z);
    return parts.map((g) => g.applyMatrix4(m));
  };
  const props = [
    ...place([mountainGeometry()], -5.6, -5.5),
    ...place(houseParts(), 5.6, -0.7, 1.05, 0.15),
    ...place(acaciaParts(), 6.9, 1.3, 1.05, 0.4),
    ...place(acaciaParts(), -7.2, -2.9, 0.85, 1.3),
    ...place(acaciaParts(), -3.1, -7.4, 0.75, 2),
    ...place(acaciaParts(), 7.7, -7.8, 0.7, 0.2),
    ...place(bananaParts(), 4.1, -2.3, 0.95, 0.2),
    ...place(bananaParts(), 4.6, -1.9, 0.75, 1),
    ...place(bananaParts(), 7.6, -1.9, 0.9, 2),
    // Water tank on a stand
    at(cyl(0.32, 0.32, 0.62, 12), COLOR.navy, [7.4, 0.85, -0.6]),
    at(box(0.7, 0.08, 0.7), COLOR.trunk, [7.4, 0.52, -0.6]),
    ...([[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]] as const).map(([x, z]) => at(box(0.07, 0.5, 0.07), COLOR.trunk, [7.4 + x, 0.25, -0.6 + z])),
    // Pond
    paint(slab([[4.1, 1.35], [4.8, 1.25], [5.6, 1.4], [5.7, 1.85], [5.0, 2.1], [4.2, 1.95]], 0.02, 0.02), COLOR.water),
  ];
  // Forest at the foot of the mountain
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 2.5 + rnd() * 0.7;
    const s = 0.7 + rnd() * 0.5;
    const x = -5.6 + Math.cos(a) * r;
    const z = -5.4 + Math.sin(a) * r;
    if (Math.abs(x) > 8 || Math.abs(z) > 8 || z > -2.6 || x > -2.9) continue;
    props.push(at(new THREE.ConeGeometry(0.22, 0.75, 6), i % 2 ? COLOR.leaf : COLOR.grassDark, [x, 0.45 * s, z], [s, s, s]));
  }
  add(merge(props));

  // The block of ground that lifts out ------------------------------------------
  const block = new THREE.Group();
  root.add(block);
  const stones = Array.from({ length: 26 }, (_, i) => {
    // On the two sides that face the visitor.
    const [a, b] = i % 2 ? [MAPPED[2], MAPPED[3]] : [MAPPED[1], MAPPED[2]];
    const f = 0.05 + rnd() * 0.9;
    return at(ball(0.05 + rnd() * 0.07, 0), i % 3 ? "#8f4423" : "#d9a077", [lerp(a[0], b[0], f), -0.95 - rnd() * 0.65, lerp(a[1], b[1], f)]);
  });
  add(
    merge([
      paint(slab(MAPPED, 0, 0.3), COLOR.grassDark),
      paint(slab(MAPPED, -0.3, 0.55), COLOR.topsoil),
      paint(slab(MAPPED, -0.85, 0.84), COLOR.laterite),
      ...stones,
    ]),
    block,
  );

  // Fields and crops ---------------------------------------------------------------
  const cropGeometry: Record<Crop, THREE.BufferGeometry> = {
    maize: maizeGeometry("low"),
    sunflower: sunflowerGeometry(),
    cabbage: cabbageGeometry(),
    coffee: coffeeGeometry(),
  };
  const fields = FIELDS.map((def) => {
    const parent = def.points === MAPPED ? block : root;
    const material = new THREE.MeshLambertMaterial({ color: def.color });
    const ground = add(slab(def.points, 1, 1), parent, material);

    const spots: P2[] = [];
    const [cx, cz] = centre(def.points);
    for (let x = cx - 3; x < cx + 3; x += def.gap[0])
      for (let z = cz - 3; z < cz + 3; z += def.gap[1]) {
        const p: P2 = [x + (rnd() - 0.5) * 0.08, z + (rnd() - 0.5) * 0.06];
        if (inside(p, def.points, 0.24)) spots.push(p);
      }
    const crops = new THREE.InstancedMesh(cropGeometry[def.crop], windy, spots.length);
    crops.castShadow = true;
    crops.receiveShadow = true;
    crops.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    spots.forEach(([x, z], i) => {
      const s = def.scale * (0.88 + rnd() * 0.24);
      q.setFromAxisAngle(up, def.crop === "sunflower" ? 0.6 + (rnd() - 0.5) * 0.5 : rnd() * 6.3);
      crops.setMatrixAt(i, m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s, s)));
    });
    parent.add(crops);

    const pin = add(pinGeometry(COLOR.navy), parent);
    pin.position.set(cx, 0, cz);
    pin.scale.setScalar(1.7);
    return { def, ground, material, crops, pin, base: new THREE.Color(def.color), status: new THREE.Color(def.status) };
  });

  // Boundary walk --------------------------------------------------------------------
  const boundary = new THREE.Group();
  block.add(boundary);
  const lineMaterial = new THREE.MeshBasicMaterial({ color: COLOR.white });
  const postMaterial = new THREE.MeshBasicMaterial({ color: COLOR.blue });
  // Starts and ends at the corner nearest the visitor.
  const path = [2, 3, 0, 1, 2].map((i): P2 => [MAPPED[i][0] * 1.02, MAPPED[i][1] * 1.02]);
  const segments = path.slice(1).map((b, i) => {
    const a = path[i];
    const mesh = new THREE.Mesh(box(1, 0.09, 0.09).translate(0.5, 0, 0), lineMaterial);
    mesh.position.set(a[0], 0.2, a[1]);
    mesh.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const post = new THREE.Mesh(ball(0.17, 2), postMaterial);
    post.position.set(a[0], 0.22, a[1]);
    boundary.add(mesh, post);
    return { a, b, length: Math.hypot(b[0] - a[0], b[1] - a[1]), mesh, post };
  });
  const total = segments.reduce((sum, s) => sum + s.length, 0);
  const officer = add(personGeometry(), block);
  officer.scale.setScalar(1.25);
  const mapPin = add(pinGeometry(COLOR.blue), block);
  mapPin.scale.setScalar(1.6);

  // Nitrogen, phosphorus and potassium markers beside the lifted field
  const nutrients = [letterSprite("N", COLOR.blue), letterSprite("P", COLOR.approved), letterSprite("K", "#b45309")];
  nutrients.forEach((n) => block.add(n));

  // Scanned plant ----------------------------------------------------------------------
  const plant = new THREE.Group();
  plant.position.set(...SCANNED);
  plant.scale.setScalar(1.25);
  root.add(plant);
  const onLeaf = (t: number, side: number, up = 0.006): V3 => {
    const p = leafPoint(t, side, LEAF.length, LEAF.width, LEAF.base);
    return [p[0], p[1] + up, p[2]];
  };
  const marks = ([[0.3, 0.3, 1], [0.4, -0.4, 1.3], [0.5, 0.35, 1.1], [0.66, -0.2, 1.2], [0.75, 0.3, 0.8]] as const).map(([t, side, k]) =>
    at(ball(0.02), "#8a4b1f", onLeaf(t, side), [1.5 * k, 0.35, k]),
  );
  // A fall armyworm, the common maize pest
  const larva = Array.from({ length: 6 }, (_, i) =>
    at(ball(i === 5 ? 0.024 : 0.021), i === 5 ? "#3b2a1a" : i % 2 ? "#b79a52" : "#a4874a", onLeaf(0.5 + i * 0.026, 0.05, 0.024 + (i % 2) * 0.004)),
  );
  const sickLeaf = merge([paint(leafGeometry(LEAF.length, LEAF.width, LEAF.base, 14), "#86bf55"), ...marks, ...larva]);
  sickLeaf.rotateY(LEAF.turn);
  add(merge([maizeGeometry("high"), sickLeaf]), plant);

  const frame = new THREE.Group();
  frame.position.set(...onLeaf(0.52, 0)).applyAxisAngle(new THREE.Vector3(0, 1, 0), LEAF.turn);
  plant.add(frame);
  const frameMaterial = new THREE.MeshBasicMaterial({ color: COLOR.white, depthTest: false, transparent: true });
  const sweepMaterial = new THREE.MeshBasicMaterial({ color: "#7fd0ff", depthTest: false, transparent: true });
  const bar = (w: number, h: number, x: number, y: number, material: THREE.Material = frameMaterial) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    m.position.set(x, y, 0);
    m.renderOrder = 10;
    frame.add(m);
    return m;
  };
  const FW = 0.27;
  const FH = 0.2;
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      bar(0.11, 0.016, x * (FW - 0.047), y * FH);
      bar(0.016, 0.11, x * FW, y * (FH - 0.047));
    }
  const sweep = bar(FW * 2, 0.012, 0, 0, sweepMaterial);

  // Clouds
  const cloudMaterial = new THREE.MeshLambertMaterial({ color: COLOR.white, flatShading: true });
  const clouds = (
    [
      [-5, 5.4, -4, 1],
      [4.5, 6, -5.5, 0.8],
      [-7, 5.2, 4.5, 0.65],
    ] as const
  ).map(([x, y, z, size]) => {
    const mesh = add(cloudGeometry(), root, cloudMaterial);
    mesh.receiveShadow = false;
    mesh.position.set(x, y, z);
    return { mesh, x, size };
  });

  // Animation ----------------------------------------------------------------------------
  let target = 0;
  let p = 0;
  let paused = false;
  let visible = true;
  let raf = 0;
  let last = 0;
  let clock = 0;
  const pointer = new THREE.Vector2();
  const drift = new THREE.Vector2();
  const look = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const turn = new THREE.Quaternion();

  /** Opening view on phones: fit the farm into the space above the text. */
  function openingView() {
    if (shift !== "up") return 1;
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const space = Math.min(options.openingSpace?.() ?? h * 0.6, h);
    const open = 1 - smooth(0.16, 0.84, p);
    camera.setViewOffset(w, h, 0, h * lerp(0.2, 0.5 - space / h / 2, open), w, h);
    return lerp(1, Math.min(1.8, Math.max(1, (0.78 * Math.min(w, 1.25 * h)) / space)), open);
  }

  function pose() {
    const opening = openingView();
    // The camera rests at each stop and travels between them.
    const i = Math.min(SHOTS.length - 2, Math.floor(p));
    const f = smooth(0.16, 0.84, p - i);
    const a = SHOTS[i];
    const b = SHOTS[i + 1];
    look.set(lerp(a.look[0], b.look[0], f), lerp(a.look[1], b.look[1], f), lerp(a.look[2], b.look[2], f));
    eye.set(lerp(a.pos[0], b.pos[0], f), lerp(a.pos[1], b.pos[1], f), lerp(a.pos[2], b.pos[2], f)).sub(look);
    // A narrow picture needs more distance to show the same width.
    const close = smooth(2.4, 2.9, p) * (1 - smooth(3.1, 3.6, p));
    const fit = shift === "right" ? Math.max(1, 1.6 / camera.aspect) * lerp(1.45, 1.34, smooth(0.16, 0.84, p)) : Math.max(1, 1.25 / camera.aspect) * 1.05 * opening;
    camera.position.copy(eye.multiplyScalar(lerp(fit, Math.min(fit, Math.max(1.35, 0.95 / camera.aspect)), close))).add(look);
    camera.lookAt(look);

    // The farm turns gently, and holds still when the camera is near.
    const free = (1 - 0.8 * smooth(0.2, 0.8, p) * (1 - smooth(3.4, 4, p))) * (1 - close);
    root.rotation.y = (Math.sin(clock * 0.22) * 0.16 + drift.x * 0.12) * free;
    root.rotation.x = drift.y * 0.03 * free;
    root.position.y = Math.sin(clock * 0.7) * 0.08 * free;

    const status = smooth(3.35, 3.9, p);

    // 1: the officer walks the boundary, then the pin drops
    const walk = smooth(0.4, 0.92, p);
    boundary.visible = walk > 0.001 && status < 0.5;
    let left = walk * total;
    for (const s of segments) {
      const done = Math.min(Math.max(left, 0), s.length);
      s.mesh.scale.x = Math.max(done, 0.001);
      s.post.scale.setScalar(left > 0 ? Math.min(1, left * 2) : 0.001);
      if (left >= 0 && left <= s.length + 0.001) {
        officer.position.set(lerp(s.a[0], s.b[0], done / s.length), 0.06 + Math.abs(Math.sin(left * 5)) * 0.05, lerp(s.a[1], s.b[1], done / s.length));
        officer.rotation.y = walk >= 1 ? 0.6 : Math.atan2(s.b[0] - s.a[0], s.b[1] - s.a[1]);
      }
      left -= s.length;
    }
    officer.visible = status < 0.2;
    const drop = smooth(0.86, 1.02, p);
    mapPin.visible = drop > 0 && status < 0.5;
    mapPin.position.set(-0.35, 0.7 + (1 - drop) * 4, -0.2);

    // 2: the field lifts out of the ground
    block.position.y = smooth(1.5, 1.95, p) * (1 - smooth(2.3, 2.75, p)) * 2.1;
    nutrients.forEach((n, k) => {
      const show = smooth(1.75 + k * 0.06, 1.95 + k * 0.06, p) * (1 - smooth(2.25, 2.45, p));
      n.visible = show > 0.01;
      n.scale.setScalar(0.75 * show + 0.001);
      n.position.set(2.75, -0.45 - k * 0.3 + Math.sin(clock * 1.4 + k) * 0.06, 1.6 - k * 1.1);
    });

    // 3: the leaf is scanned
    const scan = smooth(2.6, 2.95, p) * (1 - smooth(3.2, 3.4, p));
    frame.visible = scan > 0.01;
    frame.scale.setScalar(lerp(1.9, 1, scan));
    frame.quaternion.copy(root.getWorldQuaternion(turn).invert()).multiply(camera.quaternion);
    frameMaterial.opacity = scan;
    sweepMaterial.opacity = scan;
    sweep.position.y = Math.sin(clock * 2) * (FH - 0.02);

    // 4: fields take the colour of their status and rise like a chart
    for (const fd of fields) {
      const h = lerp(0.06, fd.def.height * 0.65, status);
      fd.material.color.copy(fd.base).lerp(fd.status, status);
      fd.ground.scale.y = h;
      fd.crops.position.y = h;
      fd.crops.scale.y = Math.max(0.001, 1 - status);
      fd.crops.visible = status < 0.95;
      fd.pin.visible = status > 0.4;
      fd.pin.position.y = h + 0.1 + (1 - smooth(0.4, 1, status)) * 2;
    }

    const cloudSize = 1 - smooth(0.3, 0.8, p);
    clouds.forEach(({ mesh, x, size }, k) => {
      const s = size * cloudSize;
      mesh.visible = s > 0.02;
      mesh.position.x = x + Math.sin(clock * 0.12 + k * 2) * 1.4;
      mesh.scale.set(s, s * 0.7, s);
    });
    time.value = clock;
  }

  // Frame rate guard: on slow devices lower the sharpness, then drop the shadows.
  let slow = 0;
  let frames = 0;
  function guard(dt: number) {
    if (dt > 0.2) return;
    frames++;
    if (dt > 0.034) slow++;
    if (frames < 50) return;
    if (slow > 25) {
      if (maxRatio > 1) {
        maxRatio = 1;
        resize();
      } else sun.castShadow = false;
    }
    frames = slow = 0;
  }

  let ready = false;
  let gone = false;
  function tick(now: number) {
    raf = 0;
    const raw = last ? (now - last) / 1000 : 0.016;
    const dt = Math.min(raw, 0.05);
    last = now;
    guard(raw);
    p = Math.abs(target - p) < 0.0004 ? target : lerp(p, target, 1 - Math.exp(-dt * 7));
    if (!paused) {
      clock += dt;
      drift.lerp(pointer, 1 - Math.exp(-dt * 3));
    }
    pose();
    renderer.render(scene, camera);
    if (!ready) {
      ready = true;
      options.onReady?.();
    }
    // When paused, draw only until the scroll has settled.
    if (!paused || p !== target) request();
    else last = 0;
  }
  function request() {
    if (!raf && visible && !gone && !document.hidden) raf = requestAnimationFrame(tick);
  }

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (shift === "right") camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
    camera.updateProjectionMatrix();
    request();
  }

  const onVisibility = () => {
    last = 0;
    request();
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    gone = true;
    cancelAnimationFrame(raf);
    options.onLost?.();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  document.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("webglcontextlost", onLost);
  resize();

  return {
    setProgress(value, instant) {
      target = Math.min(SHOTS.length - 1, Math.max(0, value));
      if (instant) p = target;
      request();
    },
    setPointer(x, y) {
      pointer.set(x, y);
    },
    setPaused(value) {
      paused = value;
      request();
    },
    setVisible(value) {
      visible = value;
      last = 0;
      request();
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) {
          o.geometry.dispose();
          for (const mat of [o.material].flat()) {
            if (mat instanceof THREE.SpriteMaterial) mat.map?.dispose();
            mat.dispose();
          }
        }
      });
      renderer.dispose();
    },
  };
}
