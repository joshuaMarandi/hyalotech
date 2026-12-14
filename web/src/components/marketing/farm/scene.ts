import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  beanGeometry,
  grassGeometry,
  hatGeometry,
  houseGeometry,
  landGeometry,
  larvaGeometry,
  leafGeometry,
  leafPoint,
  lerp,
  maizeGeometry,
  patch,
  random,
  type Rect,
  smooth,
  soilWalls,
  treeGeometry,
  type LeafShape,
  type V3,
} from "./models";

/**
 * The 3D farm on the landing page: a small Tanzanian farm, in metres, that
 * tells the product story as the visitor scrolls. Story position `p`:
 *   0 an officer meets a farmer   1 the officer walks the field boundary
 *   2 a block of soil lifts out   3 a maize leaf is scanned
 *   4 the fields take the colour of their review status
 * Loaded on demand by farm-story.tsx.
 */
export type FarmScene = {
  setProgress: (p: number, instant?: boolean) => void;
  setPointer: (x: number, y: number) => void;
  setPaused: (paused: boolean) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
};

/** Points of the scene that carry a label on the page. */
export type Anchor = "area" | "n" | "p" | "k" | "pest" | `field${number}`;

type Options = {
  /** Where the text is: beside the farm, or below it on phones */
  text: "left" | "below" | "none";
  /** Pixels of the picture left free above the text at a step, when it is below */
  space?: (step: number) => number;
  /** Place a label: position in pixels, and how visible it is (0 to 1) */
  onAnchor?: (name: Anchor, x: number, y: number, show: number) => void;
  lowPower?: boolean;
  onReady?: () => void;
  /** Share of the files downloaded so far, 0 to 1 */
  onProgress?: (share: number) => void;
  onLost?: () => void;
  base?: string;
};

type Crop = "maize" | "young" | "beans";
type Field = { area: Rect; crop: Crop; status: keyof typeof STATUS; near?: boolean };

const STATUS = { approved: "#16a34a", waiting: "#d97706", correction: "#dc2626" } as const;

const MAIN: Rect = [-4.6, -4.2, 4.6, 4.2];
/** The block of soil that lifts out of the main field. */
const BLOCK: Rect = [0.1, 0.9, 3.9, 4.2];
const DEPTH = 1.5;

const FIELDS: readonly Field[] = [
  { area: MAIN, crop: "maize", status: "approved", near: true },
  { area: [-16, -4.2, -6.4, 4.2], crop: "beans", status: "waiting" },
  { area: [-4.6, -14, 4.6, -6], crop: "maize", status: "approved" },
  { area: [-16, -14, -6.4, -6], crop: "young", status: "correction" },
  { area: [7.6, -14, 16, -6], crop: "young", status: "approved" },
  { area: [-16, 6.8, -6.4, 13.5], crop: "maize", status: "approved" },
];

const OFFICER: V3 = [5.25, 0, 4.5];
const FARMER: V3 = [6.35, 0, 3.75];
/** The boundary walk starts and ends where the officer stands. */
const WALK: readonly V3[] = [
  [4.9, 0, 4.5],
  [-4.9, 0, 4.55],
  [-4.95, 0, -4.5],
  [4.95, 0, -4.5],
  [4.9, 0, 4.5],
];

/** The maize plant that is scanned, and its sick leaf. */
const PLANT: V3 = [-0.6, 0, 4.75];
const SICK: LeafShape = { length: 0.8, width: 0.075, rise: 0.75, fall: -0.75, wave: 0.008 };
const SICK_HEIGHT = 0.86;
const SICK_TURN = -0.35;

/** Camera stops. `wide` is the picture shape at which the subject just fits. */
const SHOTS: readonly { pos: V3; look: V3; wide: number; tall: number }[] = [
  { pos: [9.6, 1.75, 12.2], look: [5.1, 1.75, 3.6], wide: 1.5, tall: 0.5 },
  { pos: [10, 11, 15.5], look: [0, 0.2, -0.2], wide: 1.6, tall: 1.1 },
  { pos: [7.6, 3.5, 12.3], look: [1.5, 1.1, 2.7], wide: 1.6, tall: 0.95 },
  { pos: [0.2, 1.66, 5.62], look: [-0.24, 1.12, 4.98], wide: 1.4, tall: 0.75 },
  { pos: [8.5, 24, 20.5], look: [-4.6, 0, -2.6], wide: 1.7, tall: 1.15 },
];

/** Turn of the sky photo, so that open country lies behind the farm. */
const SKY_TURN = -1.85;
const SUN = new THREE.Vector3(0.55, 0.8, 0.23);

type Person = { group: THREE.Group; mixer: THREE.AnimationMixer; actions: Record<string, THREE.AnimationAction>; bone: (name: string) => THREE.Object3D | undefined };

export async function createFarmScene(canvas: HTMLCanvasElement, options: Options): Promise<FarmScene> {
  const { lowPower = false, text, base = "/landing/3d/" } = options;

  // Files -----------------------------------------------------------------------
  const FILES = 22;
  let done = 0;
  const counted = async <T,>(job: Promise<T>) => {
    const result = await job;
    options.onProgress?.(++done / FILES);
    return result;
  };
  const loader = new THREE.TextureLoader();
  const picture = async (name: string, repeat = false, colour = true) => {
    const t = await counted(loader.loadAsync(`${base}${name}.webp`));
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = lowPower ? 2 : 6;
    return t;
  };
  const gltf = new GLTFLoader();
  const [grass, soil, soilBumps, path, section, bark, iron, plaster, leaves, maize, maizeSick, sky, light, officerFile, farmerFile, oBody, oBumps, oHead, oHair, fBody, fBumps, fHead] = await Promise.all([
    picture("grass", true),
    picture("soil", true),
    picture("soil-n", true, false),
    picture("path", true),
    picture("section", true),
    picture("bark", true),
    picture("iron", true),
    picture("plaster", true),
    picture("leaves"),
    picture("maize"),
    picture("maize-sick"),
    picture(lowPower ? "sky-small" : "sky"),
    picture("light"),
    counted(gltf.loadAsync(`${base}officer.glb`)),
    counted(gltf.loadAsync(`${base}farmer.glb`)),
    picture("officer-body", true),
    picture("officer-body-n", true, false),
    picture("officer-head", true),
    picture("officer-hair"),
    picture("farmer-body", true),
    picture("farmer-body-n", true, false),
    picture("farmer-head", true),
  ]);

  // Stage ------------------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  let maxRatio = lowPower ? 1.5 : 1.6;

  const scene = new THREE.Scene();
  // Only seen past the edge of the land, below the sky photo
  scene.background = new THREE.Color("#6b7034");
  const camera = new THREE.PerspectiveCamera(30, 1, 0.08, 400);
  scene.add(new THREE.HemisphereLight("#dbe8ff", "#a38b5c", 1.5));
  const sun = new THREE.DirectionalLight("#fff0d6", 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(lowPower ? 1024 : 2048);
  sun.shadow.normalBias = 0.03;
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);

  light.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(light);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.55;
  scene.environmentRotation.y = SKY_TURN;

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(190, 48, 24, 0, Math.PI * 2, THREE.MathUtils.degToRad(28), THREE.MathUtils.degToRad(87)).scale(-1, 1, 1),
    new THREE.MeshBasicMaterial({ map: sky, color: new THREE.Color(1.25, 1.25, 1.25), toneMapped: false, depthWrite: false }),
  );
  dome.rotation.y = SKY_TURN;
  dome.position.y = 1.6;
  dome.scale.y = 0.72;
  dome.renderOrder = -1;
  scene.add(dome);

  const time = { value: 0 };
  const sway = (material: THREE.Material, amount: number) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time;
      shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
        float seed = instanceMatrix[3][0] * 0.9 + instanceMatrix[3][2] * 0.6;
        float bend = ${amount.toFixed(3)} * position.y * position.y;
        transformed.x += (sin(uTime * 1.3 + seed) + 0.4 * sin(uTime * 3.1 + seed * 2.0)) * bend;
        transformed.z += sin(uTime * 1.7 + seed * 1.4) * bend * 0.6;
        #endif`,
      );
    };
    material.customProgramCacheKey = () => `sway${amount}`;
    return material;
  };

  const add = (geo: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], parent: THREE.Object3D = scene, cast = true) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Ground -------------------------------------------------------------------------
  const rnd = random(11);
  const land = new THREE.MeshLambertMaterial({ map: grass, color: "#c3c992", transparent: true });
  land.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec2 vLand;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvLand = position.xz;");
    // Patches of drier grass, and a soft edge into the photo behind.
    shader.fragmentShader = `varying vec2 vLand;\n${shader.fragmentShader}`.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
      float dry = sin(vLand.x * 0.31 + sin(vLand.y * 0.23) * 2.0) * sin(vLand.y * 0.37 + sin(vLand.x * 0.19) * 2.0);
      diffuseColor.rgb *= mix(vec3(0.86, 1.0, 0.8), vec3(1.22, 1.08, 0.86), dry * 0.5 + 0.5);
      diffuseColor.a *= 1.0 - smoothstep(26.0, 63.0, length(vLand));`,
    );
  };
  add(landGeometry(64, 4, BLOCK), land, scene, false);
  const ground = new THREE.MeshLambertMaterial({ map: path });
  add(patch([5, -40, 6.9, 40], 0.012, 2.6, undefined, 0.22), ground, scene, false);
  add(patch([-40, 4.75, 40, 6.2], 0.008, 2.6, undefined, 0.22), ground, scene, false);
  const tilled = new THREE.MeshLambertMaterial({ map: soil, normalMap: soilBumps });

  // The block of soil and the pit it leaves
  const block = new THREE.Group();
  scene.add(block);
  const cut = new THREE.MeshStandardMaterial({ map: section, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.6 });
  add(soilWalls(BLOCK, DEPTH, "block"), cut, block);
  add(patch(BLOCK, 0.02, 2.4, undefined, 0), tilled, block);
  add(soilWalls(BLOCK, DEPTH, "pit"), cut, scene, false);
  add(patch([BLOCK[0] - 0.1, BLOCK[1] - 0.1, BLOCK[2] + 0.1, BLOCK[3] + 0.1], -DEPTH, 2, undefined, 0), new THREE.MeshLambertMaterial({ map: path, color: "#8a7468" }), scene, false);
  // Stones showing in the two sides that face the visitor
  const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: "#a8876c", flatShading: true }), 34);
  stones.castShadow = true;
  const m4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const vec = new THREE.Vector3();
  for (let i = 0; i < 34; i++) {
    const front = i % 2 === 0;
    const size = 0.02 + rnd() * rnd() * 0.07;
    vec.set(front ? lerp(BLOCK[0], BLOCK[2], rnd()) : BLOCK[2] - 0.04, -0.7 - rnd() * 0.75, front ? BLOCK[3] - 0.04 : lerp(BLOCK[1], BLOCK[3], rnd()));
    quat.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3));
    stones.setMatrixAt(i, m4.compose(vec, quat, new THREE.Vector3(size, size * 0.75, size)));
  }
  block.add(stones);

  // Crops ----------------------------------------------------------------------------
  const leafy = (map: THREE.Texture, amount: number, extra: THREE.MeshLambertMaterialParameters = {}) => sway(new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, ...extra }), amount);
  const maizeMaterial = leafy(maize, 0.012);
  const beanMaterial = leafy(leaves, 0.05, { alphaTest: 0.45 });
  const scatter = (geo: THREE.BufferGeometry, material: THREE.Material, spots: readonly (readonly [number, number, number])[], parent: THREE.Object3D, cast: boolean) => {
    const mesh = new THREE.InstancedMesh(geo, material, spots.length);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    spots.forEach(([x, z, s], i) => mesh.setMatrixAt(i, m4.compose(vec.set(x, 0, z), quat.setFromAxisAngle(up, rnd() * 6.3), new THREE.Vector3(s, s * (0.92 + rnd() * 0.16), s))));
    mesh.computeBoundingSphere();
    parent.add(mesh);
    return mesh;
  };
  const inside = ([x0, z0, x1, z1]: Rect, x: number, z: number, margin = 0) => x > x0 - margin && x < x1 + margin && z > z0 - margin && z < z1 + margin;
  const nearMaize = maizeGeometry(1, lowPower ? "far" : "near");
  const otherMaize = maizeGeometry(8, lowPower ? "far" : "near");
  const farMaize = maizeGeometry(2, "far");
  const beans = beanGeometry();

  const borders = FIELDS.map((field) => {
    const [x0, z0, x1, z1] = field.area;
    add(patch(field.area, 0.02, 2.4, field.near ? BLOCK : undefined, field.near ? 0 : 0.14), tilled, scene, false);
    const [row, step] = { maize: field.near ? [0.72, 0.34] : [0.85, 0.5], young: [0.75, 0.45], beans: [0.6, 0.34] }[field.crop];
    const loose: [number, number, number][] = [];
    const lifted: [number, number, number][] = [];
    for (let z = z0 + 0.35; z < z1 - 0.2; z += row)
      for (let x = x0 + 0.3; x < x1 - 0.2; x += step * (lowPower && !field.near ? 1.4 : 1)) {
        const size = (field.crop === "young" ? 0.42 : 1) * (0.86 + rnd() * 0.24);
        const spot: [number, number, number] = [x + (rnd() - 0.5) * 0.1, z + (rnd() - 0.5) * 0.08, size];
        if (!field.near || !inside(BLOCK, spot[0], spot[1], 0.1)) loose.push(spot);
        else if (inside(BLOCK, spot[0], spot[1], -0.15)) lifted.push(spot);
      }
    if (field.crop === "beans") scatter(beans, beanMaterial, loose, scene, false);
    else if (field.near) {
      scatter(nearMaize, maizeMaterial, loose.filter((_, i) => i % 2), scene, true);
      scatter(otherMaize, maizeMaterial, loose.filter((_, i) => !(i % 2)), scene, true);
      scatter(nearMaize, maizeMaterial, lifted, block, true);
    } else scatter(farMaize, maizeMaterial, loose, scene, field.area[2] > -5);

    // Status colour, shown at the last step
    const colour = new THREE.Color(STATUS[field.status]);
    const fill = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const edge = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0, toneMapped: false });
    const height = { maize: 2.2, young: 1, beans: 0.6 }[field.crop];
    const group = new THREE.Group();
    const [cx, cz, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), fill);
    top.renderOrder = 4;
    group.add(top);
    for (const s of [-1, 1]) {
      const a = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.16, 0.16).translate(0, 0, (s * d) / 2), edge);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, d + 0.16).translate((s * w) / 2, 0, 0), edge);
      a.renderOrder = b.renderOrder = 5;
      group.add(a, b);
    }
    group.position.set(cx, height, cz);
    scene.add(group);
    return { group, fill, edge, height, cx, cz };
  });

  // Grass tufts on the open ground near the visitor
  const tufts: [number, number, number][] = [];
  while (tufts.length < (lowPower ? 700 : 1800)) {
    const x = -18 + rnd() * 36;
    const z = -18 + rnd() * 34;
    if ((x > 5.15 && x < 6.75) || (z > 4.95 && z < 6) || FIELDS.some((f) => inside(f.area, x, z, 0.05))) continue;
    tufts.push([x, z, 0.6 + rnd() * 0.8]);
  }
  for (let i = 0; i < 60; i++) {
    // ...and round the edge of the block
    const s = rnd();
    const edge: [number, number] = i % 2 ? [lerp(BLOCK[0], BLOCK[2], s), BLOCK[3] - 0.06] : [BLOCK[2] - 0.06, lerp(BLOCK[1], BLOCK[3], s)];
    tufts.push([edge[0], edge[1], 0.5 + rnd() * 0.4]);
  }
  const blade = sway(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0.2);
  scatter(grassGeometry(), blade, tufts.slice(0, -60), scene, false);
  scatter(grassGeometry(), blade, tufts.slice(-60), block, false);

  // Trees and house
  const tree = treeGeometry(5);
  const treeSpots: [number, number, number][] = [
    [9.2, -3.6, 1],
    [16.4, 2.4, 1.15],
    [17.5, -9, 1.2],
    [-18.5, 1, 1.1],
    [-5.4, -17, 1.2],
    [6.2, -16.8, 1],
    [-18, -15, 1.3],
    [11, -18, 1.25],
  ];
  const barkMaterial = new THREE.MeshLambertMaterial({ map: bark });
  const wood = new THREE.InstancedMesh(tree.wood, barkMaterial, treeSpots.length);
  const crown = new THREE.InstancedMesh(tree.crown, leafy(leaves, 0.002, { alphaTest: 0.4 }), treeSpots.length);
  wood.castShadow = crown.castShadow = true;
  treeSpots.forEach(([x, z, s], i) => {
    m4.compose(vec.set(x, 0, z), quat.setFromAxisAngle(up, i * 1.9), new THREE.Vector3(s, s, s));
    wood.setMatrixAt(i, m4);
    crown.setMatrixAt(i, m4);
  });
  scene.add(wood, crown);

  const house = new THREE.Group();
  const shape = houseGeometry();
  add(shape.walls, new THREE.MeshLambertMaterial({ map: plaster, color: "#f1e2c8" }), house);
  iron.repeat.set(2, 1);
  add(shape.roof, new THREE.MeshLambertMaterial({ map: iron, color: "#b9c2cc" }), house);
  add(shape.openings, new THREE.MeshLambertMaterial({ color: "#3b4a63" }), house);
  house.position.set(12.6, 0, -1.2);
  house.rotation.y = -0.25;
  scene.add(house);

  // People ----------------------------------------------------------------------------
  const skin = (map: THREE.Texture, normalMap?: THREE.Texture, hair = false) => {
    for (const t of [map, normalMap]) if (t) t.flipY = true;
    return new THREE.MeshStandardMaterial({ map, normalMap: normalMap ?? null, roughness: 0.8, metalness: 0, ...(hair ? { alphaTest: 0.4, side: THREE.DoubleSide } : {}) });
  };
  const person = (file: typeof officerFile, materials: Record<string, THREE.Material>, position: V3): Person => {
    const group = new THREE.Group();
    const model = file.scene;
    model.scale.multiplyScalar(0.01);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      const name = (o.material as THREE.Material).name.split("_")[1];
      o.material = materials[name] ?? o.material;
    });
    group.add(model);
    group.position.set(...position);
    scene.add(group);
    const mixer = new THREE.AnimationMixer(model);
    const actions = Object.fromEntries(file.animations.map((clip) => [clip.name, mixer.clipAction(clip).play()]));
    return { group, mixer, actions, bone: (name) => model.getObjectByName(name) };
  };
  const officer = person(officerFile, { body: skin(oBody, oBumps), head: skin(oHead), opacity: skin(oHair, undefined, true) }, OFFICER);
  const farmer = person(farmerFile, { body: skin(fBody, fBumps), head: skin(fHead) }, FARMER);

  const phone = new THREE.Mesh(new THREE.BoxGeometry(7.4, 15, 0.9), new THREE.MeshStandardMaterial({ color: "#16181d", roughness: 0.35 }));
  phone.position.set(9, -4, 3);
  phone.rotation.set(0.3, 0.2, 1.4);
  officer.bone("Bip01_R_Hand")?.add(phone);
  const hat = new THREE.Mesh(hatGeometry(), new THREE.MeshLambertMaterial({ color: "#cda765", side: THREE.DoubleSide }));
  hat.castShadow = true;
  hat.position.set(12.5, 1.5, 0);
  hat.rotation.z = -Math.PI / 2 - 0.1;
  farmer.bone("Bip01_Head")?.add(hat);

  // Boundary walk ---------------------------------------------------------------------
  const boundary = new THREE.Group();
  scene.add(boundary);
  const tape = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true });
  const post = new THREE.MeshBasicMaterial({ color: "#1d4ed8", transparent: true, toneMapped: false });
  const legs = WALK.slice(1).map((b, i) => {
    const a = WALK[i];
    const line = new THREE.Mesh(new THREE.BoxGeometry(1, 0.05, 0.08).translate(0.5, 0, 0), tape);
    line.position.set(a[0], 0.12, a[2]);
    line.rotation.y = -Math.atan2(b[2] - a[2], b[0] - a[0]);
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 14), post);
    marker.position.set(a[0], 0.14, a[2]);
    boundary.add(line, marker);
    return { a, b, length: Math.hypot(b[0] - a[0], b[2] - a[2]), line, marker };
  });
  const distance = legs.reduce((sum, l) => sum + l.length, 0);

  // The scanned plant -------------------------------------------------------------------
  const plant = new THREE.Group();
  plant.position.set(...PLANT);
  scene.add(plant);
  const clear = new THREE.MeshLambertMaterial({ map: maize, vertexColors: true, side: THREE.DoubleSide });
  // Leave out the leaves that would hide the sick one.
  add(maizeGeometry(1, "near", (h, turn) => h > 0.5 && h < 1.3 && Math.cos(turn - SICK_TURN) > 0), clear, plant);
  const sick = new THREE.Group();
  sick.position.y = SICK_HEIGHT;
  sick.rotation.y = SICK_TURN;
  plant.add(sick);
  add(leafGeometry(SICK, 40, 8), new THREE.MeshStandardMaterial({ map: maizeSick, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75 }), sick);
  const onLeaf = (t: number, side: number, lift: number): V3 => {
    const [x, y, z] = leafPoint(SICK, t, side);
    return [x, y + lift, z];
  };
  const larva = [0.5, 0.515, 0.53, 0.545, 0.56].map((t, i) => onLeaf(t, 0.18 + i * 0.04, i === 2 ? 0.014 : 0.007));
  add(larvaGeometry(larva), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), sick);

  const frame = new THREE.Group();
  frame.position.set(...onLeaf(0.54, 0, 0.02));
  sick.add(frame);
  const bracket = new THREE.MeshBasicMaterial({ color: "#ffffff", depthTest: false, transparent: true, toneMapped: false });
  const sweepMaterial = new THREE.MeshBasicMaterial({ color: "#7fd0ff", depthTest: false, transparent: true, toneMapped: false });
  const bar = (w: number, h: number, x: number, y: number, material = bracket) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    m.position.set(x, y, 0);
    m.renderOrder = 10;
    frame.add(m);
    return m;
  };
  const [FW, FH] = [0.2, 0.15];
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      bar(0.07, 0.009, x * (FW - 0.03), y * FH);
      bar(0.009, 0.07, x * FW, y * (FH - 0.03));
    }
  const sweep = bar(FW * 2, 0.006, 0, 0, sweepMaterial);

  // Animation ------------------------------------------------------------------------------
  let target = 0;
  let p = 0;
  let paused = false;
  let visible = true;
  let raf = 0;
  let last = 0;
  let clock = 0;
  let count = 0;
  let walking = 0;
  let walked = 0;
  const pointer = new THREE.Vector2();
  const drift = new THREE.Vector2();
  const look = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const spot = new THREE.Vector3();

  /** How far back a shot must be for its subject to fit the free space. */
  function reach(step: number, w: number, h: number) {
    const shot = SHOTS[step];
    if (text !== "below") return Math.max(1, shot.wide / (w / h));
    const space = Math.max(120, Math.min(h, options.space?.(step) ?? h * 0.6));
    return Math.max(shot.tall / (w / h), (0.8 * h) / space);
  }

  function aim(w: number, h: number) {
    // The camera rests at each stop and travels between them.
    const i = Math.min(SHOTS.length - 2, Math.floor(p));
    const f = smooth(0.14, 0.86, p - i);
    const a = SHOTS[i];
    const b = SHOTS[i + 1];
    look.set(lerp(a.look[0], b.look[0], f), lerp(a.look[1], b.look[1], f), lerp(a.look[2], b.look[2], f));
    eye.set(lerp(a.pos[0], b.pos[0], f), lerp(a.pos[1], b.pos[1], f), lerp(a.pos[2], b.pos[2], f)).sub(look);
    eye.multiplyScalar(lerp(reach(i, w, h), reach(i + 1, w, h), f));
    // Sways gently, and holds still for the close view.
    const free = 1 - 0.85 * smooth(2.4, 2.9, p) * (1 - smooth(3.1, 3.6, p));
    eye.applyAxisAngle(up, (Math.sin(clock * 0.2) * 0.05 + drift.x * 0.05) * free);
    eye.y += drift.y * 0.15 * free;
    camera.position.copy(eye).add(look);
    camera.lookAt(look);
    if (text === "left") camera.setViewOffset(w, h, -w * 0.17, 0, w, h);
    else if (text === "below") {
      const space = lerp(options.space?.(i) ?? h * 0.6, options.space?.(i + 1) ?? h * 0.6, f);
      camera.setViewOffset(w, h, 0, (h - Math.min(h, space)) / 2, w, h);
    } else camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function label(name: Anchor, w: number, h: number, show: number) {
    if (!options.onAnchor) return;
    spot.project(camera);
    options.onAnchor(name, ((spot.x + 1) / 2) * w, ((1 - spot.y) / 2) * h, show);
  }

  function pose(dt: number) {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    aim(w, h);
    const status = smooth(3.4, 3.9, p);
    const close = smooth(2.5, 2.8, p) * (1 - smooth(3.2, 3.5, p));

    // 1: the officer walks round the field
    const along = smooth(0.3, 0.94, p) * distance;
    tape.opacity = post.opacity = 1 - smooth(1.25, 1.5, p);
    boundary.visible = along > 0.001 && p < 1.5;
    let left = along;
    const person = officer.group;
    for (const l of legs) {
      const done = Math.min(Math.max(left, 0), l.length);
      l.line.scale.x = Math.max(done, 0.001);
      l.line.visible = done > 0.001;
      l.marker.visible = left > 0;
      if (left > 0 && left < l.length) {
        person.position.set(lerp(l.a[0], l.b[0], done / l.length), 0, lerp(l.a[2], l.b[2], done / l.length));
        person.rotation.y = Math.atan2(l.b[0] - l.a[0], l.b[2] - l.a[2]);
      }
      left -= l.length;
    }
    if (along <= 0.001 || along >= distance - 0.001) {
      person.position.set(...OFFICER);
      person.rotation.y = Math.atan2(FARMER[0] - OFFICER[0], FARMER[2] - OFFICER[2]) - 0.5;
    }
    const step = along - walked;
    walked = along;
    walking = lerp(walking, Math.abs(step) > 0.002 ? 1 : 0, 1 - Math.exp(-dt * 8));
    officer.actions.walk.setEffectiveWeight(walking).setEffectiveTimeScale(0);
    officer.actions.walk.time = (((along / 1.25) % 1) + 1) % 1 * officer.actions.walk.getClip().duration;
    officer.actions.phone.setEffectiveWeight(1 - walking);
    const listening = smooth(0.2, 0.5, p);
    farmer.actions.talk.setEffectiveWeight(1 - listening);
    farmer.actions.idle.setEffectiveWeight(Math.max(listening, 0.001));
    farmer.group.rotation.y = lerp(Math.atan2(OFFICER[0] - FARMER[0], OFFICER[2] - FARMER[2]) + 0.35, -2.2, smooth(0.9, 1.2, p));
    if (!paused) {
      officer.mixer.update(dt);
      farmer.mixer.update(dt);
    } else officer.mixer.update(0);

    // 2: the soil lifts out of the field
    const lift = smooth(1.45, 1.95, p) * (1 - smooth(2.25, 2.65, p));
    block.position.y = lift * 1.75;

    // 3: the leaf is scanned
    const scan = smooth(2.72, 2.97, p) * (1 - smooth(3.12, 3.3, p));
    frame.visible = scan > 0.01;
    frame.scale.setScalar(lerp(1.7, 1, scan));
    frame.quaternion.copy(sick.getWorldQuaternion(turn).invert()).multiply(camera.quaternion);
    bracket.opacity = sweepMaterial.opacity = scan;
    sweep.position.y = Math.sin(clock * 1.8) * (FH - 0.01);

    // 4: status colours
    for (const b of borders) {
      b.group.visible = status > 0.01;
      b.fill.opacity = status * 0.62;
      b.edge.opacity = status;
      b.group.position.y = b.height * lerp(0.2, 1, status);
    }

    // The shadow picture covers what is in view, so it stays sharp up close.
    const reachOfShadow = lerp(lerp(13, 1.6, close), 24, status);
    const s = sun.shadow.camera;
    if (Math.abs(s.right - reachOfShadow) > 0.01) {
      Object.assign(s, { left: -reachOfShadow, right: reachOfShadow, top: reachOfShadow, bottom: -reachOfShadow, near: 1, far: 90 });
      s.updateProjectionMatrix();
    }
    sun.target.position.copy(look);
    sun.position.copy(SUN).multiplyScalar(45).add(look);
    time.value = clock;

    // Labels on the page follow their place in the scene
    const at = (step: number) => smooth(step - 0.14, step - 0.02, p) * (step === 4 ? 1 : 1 - smooth(step + 0.08, step + 0.2, p));
    label((spot.set(0, 2.3, 0), "area"), w, h, at(1));
    const face = block.position.y;
    label((spot.set(BLOCK[0] + 0.75, face - 0.2, BLOCK[3] + 0.05), "n"), w, h, at(2));
    label((spot.set(BLOCK[0] + 1.75, face - 0.62, BLOCK[3] + 0.05), "p"), w, h, at(2));
    label((spot.set(BLOCK[0] + 2.75, face - 1.06, BLOCK[3] + 0.05), "k"), w, h, at(2));
    label((frame.getWorldPosition(spot).add(vec.set(0, FH, 0).applyQuaternion(camera.quaternion)), "pest"), w, h, at(3));
    borders.forEach((b, k) => label((spot.set(b.cx, b.height, b.cz), `field${k}`), w, h, at(4)));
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
      const next = [1.2, 1, 0.75].find((r) => r < Math.min(maxRatio, window.devicePixelRatio || 1));
      if (next && (next >= 1 || !sun.castShadow)) {
        maxRatio = next;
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
    p = Math.abs(target - p) < 0.0004 ? target : lerp(p, target, 1 - Math.exp(-dt * 6));
    if (!paused) {
      clock += dt;
      drift.lerp(pointer, 1 - Math.exp(-dt * 3));
    }
    pose(dt);
    // Shadows change slowly: redraw them every second frame.
    renderer.shadowMap.needsUpdate = count++ % 2 === 0;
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
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        for (const material of [o.material].flat()) {
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
          material.dispose();
        }
      });
      environment.dispose();
      pmrem.dispose();
      light.dispose();
      renderer.dispose();
    },
  };
}
