import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Shapes for the landing page farm (scene.ts), in metres. Surfaces come from
// the photo textures in public/landing/3d.

export type V3 = readonly [number, number, number];
/** x from, z from, x to, z to */
export type Rect = readonly [number, number, number, number];
type Geo = THREE.BufferGeometry;

export const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Seeded, so the farm looks the same on every visit. */
export function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Same colour on every corner; values above 1 brighten the texture. */
export function tint(geo: Geo, r: number, g: number, b: number): Geo {
  const n = geo.getAttribute("position").count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set([r, g, b], i * 3);
  return geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
}

/** One point of the texture for the whole shape. */
function pinUv(geo: Geo, u: number, v: number): Geo {
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
  return geo;
}

export const merge = (parts: Geo[]) => {
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
  return mergeVertices(g);
};

// Maize -----------------------------------------------------------------------

export type LeafShape = { length: number; width: number; rise: number; fall: number; wave?: number };

/** A point on an arching leaf that grows from the origin towards +x. */
export function leafPoint({ length, width, rise, fall, wave = 0 }: LeafShape, t: number, side: number): V3 {
  let x = 0;
  let y = 0;
  const steps = 14;
  for (let i = 0; i < steps; i++) {
    const a = lerp(rise, fall, Math.pow(((i + 0.5) / steps) * t, 0.85));
    x += (Math.cos(a) * length * t) / steps;
    y += (Math.sin(a) * length * t) / steps;
  }
  const w = width * Math.pow(Math.sin(Math.PI * (0.14 + 0.86 * t)), 0.75) * side;
  const fold = Math.abs(side) * width * 0.3 * (1 - t * 0.6);
  return [x, y + fold + Math.sin(t * 17 + side * 2) * wave * Math.abs(side), w];
}

export function leafGeometry(shape: LeafShape, along: number, across: number): Geo {
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= along; i++)
    for (let k = 0; k <= across; k++) {
      const t = i / along;
      const s = (k / across) * 2 - 1;
      pos.push(...leafPoint(shape, t * 0.995, s));
      uv.push(0.5 + s * 0.48, 1 - t);
      if (i < along && k < across) {
        const a = i * (across + 1) + k;
        index.push(a, a + 1, a + across + 2, a, a + across + 2, a + across + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A maize plant about two metres tall. */
export function maizeGeometry(seed: number, detail: "near" | "far", skip?: (height: number, turn: number) => boolean): Geo {
  const rnd = random(seed);
  const near = detail === "near";
  const n = near ? 10 : 7;
  const parts: Geo[] = [tint(pinUv(new THREE.CylinderGeometry(0.01, 0.019, 1.75, near ? 8 : 4, 1, true).translate(0, 0.875, 0), 0.3, 0.6), 1.15, 1.1, 1)];
  for (let i = 0; i < n; i++) {
    const h = 0.15 + (1.4 * i) / n;
    const middle = 1 - Math.abs(i / (n - 1) - 0.45);
    // Maize leaves grow left and right in turn.
    const turn = i * Math.PI + (rnd() - 0.5) * 0.9;
    if (skip?.(h, turn)) continue;
    const g = leafGeometry({ length: 0.55 + middle * 0.35, width: 0.026 + middle * 0.018, rise: 1.15 - rnd() * 0.2, fall: -0.9 - rnd() * 0.5 + (i / n) * 0.8, wave: near ? 0.012 : 0 }, near ? 9 : 4, 2);
    const shade = 0.85 + rnd() * 0.3;
    const old = i < 2 ? 1.5 : 1; // the lowest leaves turn yellow
    parts.push(tint(g.rotateY(turn).translate(0, h, 0), shade * old, shade * (i < 2 ? 1.1 : 1), shade));
  }
  // Tassel
  for (let i = 0; i < (near ? 7 : 3); i++) {
    const g = new THREE.CylinderGeometry(0.002, 0.005, 0.3, 4, 1, true).translate(0, 0.15, 0).rotateZ(i ? 0.25 + rnd() * 0.5 : 0);
    parts.push(tint(pinUv(g.rotateY(i * 2.4).translate(0, 1.72, 0), 0.3, 0.6), 2.4, 1.5, 1.8));
  }
  // Cob with silk
  if (near) {
    parts.push(tint(new THREE.SphereGeometry(0.03, 8, 8).scale(1, 3.6, 1).rotateZ(-0.3).translate(0.045, 0.92, 0), 1.2, 1.15, 1));
    parts.push(tint(pinUv(new THREE.ConeGeometry(0.014, 0.07, 5).rotateZ(-0.3).translate(0.085, 1.05, 0), 0.3, 0.6), 1.5, 0.55, 0.6));
  }
  return merge(parts);
}

/** A fall armyworm, following the given points. Colours are on the corners. */
export function larvaGeometry(points: readonly V3[]): Geo {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const rings = 44;
  const round = 14;
  const g = new THREE.TubeGeometry(curve, rings, 1, round, false);
  const pos = g.getAttribute("position");
  const colour: number[] = [];
  const c = new THREE.Color();
  const centre = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    curve.getPointAt(t, centre);
    const body = 0.0085 * Math.pow(Math.sin(Math.PI * (0.1 + 0.85 * t)), 0.4) * (1 + 0.09 * Math.sin(t * Math.PI * 24));
    for (let k = 0; k <= round; k++) {
      const j = i * (round + 1) + k;
      const dx = pos.getX(j) - centre.x;
      const dy = pos.getY(j) - centre.y;
      const dz = pos.getZ(j) - centre.z;
      pos.setXYZ(j, centre.x + dx * body, centre.y + dy * body, centre.z + dz * body);
      // Brown head, pale lines along the back, a dark band on each side
      if (t > 0.91) c.set("#3a2414");
      else if (dy > 0.9) c.set("#c9b184");
      else if (dy > 0.55) c.set("#8d7147");
      else if (dy > 0.1) c.set("#4b3826");
      else c.set("#b49a68");
      if (t < 0.91 && Math.sin(t * Math.PI * 24) < -0.75) c.multiplyScalar(0.7);
      colour.push(c.r, c.g, c.b);
    }
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(colour, 3));
  g.computeVertexNormals();
  return g;
}

// Other plants ----------------------------------------------------------------

/** Crossed cards of real leaves, lit as one rounded crown. */
function leafCards(count: number, size: number, radius: V3, seed: number): Geo {
  const rnd = random(seed);
  const parts: Geo[] = [];
  for (let i = 0; i < count; i++) {
    const dir = new THREE.Vector3().randomDirection();
    dir.set(rnd() * 2 - 1, rnd() * 1.7 - 0.7, rnd() * 2 - 1).normalize();
    const r = Math.cbrt(0.25 + 0.75 * rnd());
    // One row of leaves in the picture
    const row = rnd() < 0.6 ? 0.5 : 0;
    const g = new THREE.PlaneGeometry(size * 1.6, size);
    const uv = g.getAttribute("uv");
    for (let k = 0; k < 4; k++) uv.setXY(k, uv.getX(k) * (row ? 0.82 : 0.6), uv.getY(k) * 0.5 + row);
    g.rotateZ(rnd() * 6.3).rotateX(rnd() * 3).rotateY(rnd() * 6.3).translate(dir.x * r * radius[0], dir.y * r * radius[1], dir.z * r * radius[2]);
    const n = g.getAttribute("normal");
    for (let k = 0; k < 4; k++) n.setXYZ(k, dir.x, dir.y * 0.8 + 0.35, dir.z);
    const depth = 0.5 + 0.6 * r * (0.65 + 0.35 * dir.y);
    parts.push(tint(g, depth, depth, depth * 0.85));
  }
  return mergeGeometries(parts);
}

function lighten(g: Geo, k: number) {
  const c = g.getAttribute("color");
  for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * k * 0.8, c.getY(i) * k, c.getZ(i) * k * 0.8);
  return g;
}

export const beanGeometry = () => lighten(leafCards(16, 0.17, [0.17, 0.17, 0.17], 4), 2).translate(0, 0.16, 0);

/** A shade tree: `wood` and `crown`, about five metres tall. */
export function treeGeometry(seed: number) {
  const rnd = random(seed);
  const wood: Geo[] = [new THREE.CylinderGeometry(0.15, 0.26, 2.2, 9, 1, true).translate(0, 1.1, 0)];
  const crown: Geo[] = [];
  for (let i = 0; i < 6; i++) {
    const turn = i * 1.05 + rnd() * 0.5;
    const lean = 0.5 + rnd() * 0.45;
    const length = 1.5 + rnd() * 0.7;
    wood.push(new THREE.CylinderGeometry(0.04, 0.11, length, 6, 1, true).translate(0, length / 2, 0).rotateZ(-lean).rotateY(turn).translate(0, 1.95, 0));
    const x = Math.sin(lean) * length;
    crown.push(leafCards(70, 0.5, [1.1, 0.65, 1.1], seed + i).translate(x * Math.cos(turn), 2.1 + Math.cos(lean) * length, -x * Math.sin(turn)));
  }
  crown.push(leafCards(90, 0.5, [1.3, 0.8, 1.3], seed + 9).translate(0, 4, 0));
  return { wood: mergeGeometries(wood.map((g) => g.toNonIndexed())), crown: mergeGeometries(crown) };
}

/** A tuft of grass blades. */
export function grassGeometry(): Geo {
  const rnd = random(3);
  const pos: number[] = [];
  const colour: number[] = [];
  for (let i = 0; i < 12; i++) {
    const a = rnd() * 6.3;
    const r = rnd() * 0.1;
    const h = 0.1 + rnd() * 0.17;
    const lean = 0.04 + rnd() * 0.1;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const [wx, wz] = [-Math.sin(a) * 0.006, Math.cos(a) * 0.006];
    pos.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean);
    const dry = rnd() < 0.3;
    for (let k = 0; k < 3; k++) colour.push(...(dry ? [0.5, 0.44, 0.2] : [0.2, 0.29, 0.06]).map((c) => c * (k === 2 ? 1.7 : 1)));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colour, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

// Ground ----------------------------------------------------------------------

/** A flat patch with slightly uneven edges; texture size in metres. */
export function patch([x0, z0, x1, z1]: Rect, y: number, metres: number, hole?: Rect, rough = 0.12): Geo {
  const rnd = random(Math.round(x0 * 31 + z0 * 17 + 500));
  const edge: THREE.Vector2[] = [];
  const corners = [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ];
  corners.forEach(([x, z], i) => {
    const [nx, nz] = corners[(i + 1) % 4];
    const n = Math.max(2, Math.round(Math.hypot(nx - x, nz - z) / 0.5));
    for (let k = 0; k < n; k++) edge.push(new THREE.Vector2(lerp(x, nx, k / n) + (rnd() - 0.5) * rough * 2, -lerp(z, nz, k / n) + (rnd() - 0.5) * rough * 2));
  });
  const shape = new THREE.Shape(edge);
  if (hole) shape.holes.push(rectPath(hole));
  const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0);
  return scaleUv(g, metres);
}

const rectPath = ([x0, z0, x1, z1]: Rect) => new THREE.Path([new THREE.Vector2(x0, -z0), new THREE.Vector2(x1, -z0), new THREE.Vector2(x1, -z1), new THREE.Vector2(x0, -z1)]);

function scaleUv(g: Geo, metres: number) {
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / metres, uv.getY(i) / metres);
  return g;
}

/** Open land around the farm. */
export function landGeometry(radius: number, metres: number, hole: Rect): Geo {
  const shape = new THREE.Shape().absarc(0, 0, radius, 0, Math.PI * 2);
  shape.holes.push(rectPath(hole));
  return scaleUv(new THREE.ShapeGeometry(shape, 48).rotateX(-Math.PI / 2), metres);
}

/** The cut sides of a block of ground, or of the pit it leaves behind. */
export function soilWalls([x0, z0, x1, z1]: Rect, depth: number, kind: "block" | "pit"): Geo {
  const rnd = random(12);
  const block = kind === "block";
  const corners: [number, number][] = [
    [x0, z1],
    [x1, z1],
    [x1, z0],
    [x0, z0],
  ];
  const parts: Geo[] = [];
  let walked = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i];
    const [bx, bz] = corners[(i + 1) % 4];
    const length = Math.hypot(bx - ax, bz - az);
    const [ox, oz] = [(bz - az) / -length, (bx - ax) / length]; // outwards
    const cols = block ? Math.round(length * 14) : 1;
    const rows = block ? 22 : 1;
    const g = new THREE.PlaneGeometry(1, 1, cols, rows);
    const pos = g.getAttribute("position");
    const uv = g.getAttribute("uv");
    for (let k = 0; k < pos.count; k++) {
      const s = pos.getX(k) + 0.5;
      const d = 0.5 - pos.getY(k);
      const inner = s > 0.001 && s < 0.999;
      // Crumbly surface, rougher and a little narrower towards the bottom
      const out = block ? (inner ? (rnd() - 0.5) * 0.07 * (0.3 + d) : 0) - d * 0.06 : 0;
      const low = block && d > 0.999 && inner ? (rnd() - 0.3) * 0.16 : 0;
      const pull = block && !inner ? d * 0.06 * (s < 0.5 ? 1 : -1) : 0;
      pos.setXYZ(k, lerp(ax, bx, s) + ox * out + ((bx - ax) / length) * pull, -d * depth + low, lerp(az, bz, s) + oz * out + ((bz - az) / length) * pull);
      uv.setXY(k, (walked + s * length) / (depth * 2), 1 - d);
    }
    g.computeVertexNormals();
    parts.push(g);
    walked += length;
  }
  return mergeGeometries(parts);
}

// Buildings -------------------------------------------------------------------

export function houseGeometry() {
  const [w, d, h, rise] = [5.6, 4, 2.5, 1.15];
  const gable = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise)]);
  const gables = new THREE.ExtrudeGeometry(gable, { depth: w, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-w / 2, h, 0);
  const walls = mergeGeometries([new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0).toNonIndexed(), gables.index ? gables.toNonIndexed() : gables].map(box));
  const slope = Math.hypot(d / 2 + 0.45, rise * ((d / 2 + 0.45) / (d / 2)));
  const side = (s: number) => new THREE.BoxGeometry(w + 0.8, 0.04, slope).translate(0, 0, (slope / 2) * s).rotateX(Math.atan2(rise, d / 2) * s).translate(0, h + rise + 0.03, 0);
  const roof = mergeGeometries([side(1), side(-1)]);
  const block = (bw: number, bh: number, x: number, y: number) => new THREE.BoxGeometry(bw, bh, 0.08).translate(x, y, d / 2 + 0.01);
  const openings = mergeGeometries([block(0.95, 2, 0.3, 1), block(0.9, 0.8, 1.8, 1.5), block(0.9, 0.8, -1.6, 1.5)]);
  return { walls, roof, openings };
}

function box(g: Geo) {
  const pos = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const uv = g.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? pos.getZ(i) : pos.getX(i)) / 2, pos.getY(i) / 2);
  return g;
}

/** Woven straw hat, in centimetres, crown pointing up +y. */
export function hatGeometry(): Geo {
  const outline = [[0.1, 11.5], [5, 11.3], [8, 9.5], [9.6, 4], [10.4, 0.6], [14, -0.3], [19, -1.6], [19.3, -2], [14, -0.9], [10.2, 0]];
  return new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), 28);
}
