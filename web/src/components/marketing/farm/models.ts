import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Shapes for the landing page farm (scene.ts). Everything is built in code in
// flat colours, so there is no model file to download.

export type P2 = readonly [number, number];
export type V3 = readonly [number, number, number];

export const COLOR = {
  grass: "#6fae58",
  grassDark: "#4c8f45",
  topsoil: "#553521",
  laterite: "#b4592f",
  rock: "#7b6a60",
  road: "#c98655",
  maize: "#3f8f3a",
  maizeLight: "#63b04a",
  tassel: "#e2bd62",
  trunk: "#6f4a2f",
  leaf: "#3d7f3f",
  wall: "#f3ead9",
  blue: "#1d4ed8",
  navy: "#0c1d4e",
  white: "#ffffff",
  skin: "#6b4226",
  straw: "#e3c46b",
  mountain: "#7f8fb0",
  water: "#4f9be8",
  approved: "#16a34a",
  waiting: "#d97706",
  correction: "#dc2626",
} as const;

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

/** Solid colour as vertex colours, so many parts merge into one mesh. */
export function paint(geo: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute("uv");
  const c = new THREE.Color(color);
  const n = g.getAttribute("position").count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return g;
}

export function at(geo: THREE.BufferGeometry, color: string, pos: V3, scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    new THREE.Vector3(...scale),
  );
  return paint(geo, color).applyMatrix4(m);
}

export const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts);
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const ball = (r: number, detail = 1) => new THREE.IcosahedronGeometry(r, detail);
export const cyl = (a: number, b: number, h: number, n = 7) => new THREE.CylinderGeometry(a, b, h, n);

const outline = (points: readonly P2[]) => points.map(([x, z]) => new THREE.Vector2(x, -z));

/** A slab with the given ground outline, from height `top` down by `depth`. */
export function slab(points: readonly P2[] | THREE.Shape, top: number, depth: number, hole?: readonly P2[]) {
  const shape = points instanceof THREE.Shape ? points.clone() : new THREE.Shape(outline(points));
  if (hole) shape.holes.push(new THREE.Path(outline(hole)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, top - depth, 0);
  return g;
}

export function islandShape(half: number, r: number) {
  const s = new THREE.Shape();
  s.moveTo(-half + r, -half);
  s.lineTo(half - r, -half);
  s.quadraticCurveTo(half, -half, half, -half + r);
  s.lineTo(half, half - r);
  s.quadraticCurveTo(half, half, half - r, half);
  s.lineTo(-half + r, half);
  s.quadraticCurveTo(-half, half, -half, half - r);
  s.lineTo(-half, -half + r);
  s.quadraticCurveTo(-half, -half, -half + r, -half);
  return s;
}

/** A point on an arching leaf: t along it, side -1..1 across it. */
export function leafPoint(t: number, side: number, length: number, width: number, base: number): V3 {
  const w = width * Math.sin(Math.PI * Math.pow(t * 0.96 + 0.04, 0.6)) * side;
  const y = base + length * (1.15 * t - 1.35 * t * t) + Math.abs(side) * width * 0.35;
  return [length * t * 0.95, y, w];
}

export function leafGeometry(length: number, width: number, base: number, segments: number) {
  const v: number[] = [];
  const point = (t: number, s: number) => leafPoint(t, s, length, width, base);
  for (let i = 0; i < segments; i++) {
    const a = i / segments;
    const b = (i + 1) / segments;
    for (const s of [-1, 1]) {
      const quad = [point(a, 0), point(b, 0), point(b, s), point(a, 0), point(b, s), point(a, s)];
      // Keep both halves facing up.
      const faces = s > 0 ? [quad[0], quad[2], quad[1], quad[3], quad[5], quad[4]] : quad;
      for (const q of faces) v.push(...q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

export function maizeGeometry(detail: "low" | "high") {
  const high = detail === "high";
  const leaves = high ? 8 : 5;
  const parts = [at(cyl(0.022, 0.035, 0.9, high ? 8 : 5), COLOR.maizeLight, [0, 0.45, 0])];
  for (let i = 0; i < leaves; i++) {
    const g = leafGeometry(0.46 - i * 0.02, 0.055, 0.16 + (i * 0.6) / leaves, high ? 9 : 3);
    g.rotateY(i * 2.4);
    parts.push(paint(g, i % 2 ? COLOR.maize : COLOR.maizeLight));
  }
  parts.push(at(new THREE.ConeGeometry(0.05, 0.22, 5), COLOR.tassel, [0, 0.98, 0]));
  parts.push(at(ball(0.055, 0), COLOR.tassel, [0.06, 0.5, 0.02], [0.8, 2, 0.8]));
  return merge(parts);
}

export function sunflowerGeometry() {
  return merge([
    at(cyl(0.018, 0.024, 0.5, 5), COLOR.leaf, [0, 0.25, 0]),
    at(ball(0.1, 0), COLOR.leaf, [0.07, 0.2, 0], [1, 0.3, 0.6]),
    at(ball(0.1, 0), COLOR.leaf, [-0.07, 0.28, 0], [1, 0.3, 0.6]),
    at(cyl(0.13, 0.13, 0.03, 9), "#f2b632", [0, 0.53, 0.02], [1, 1, 1], [0.6, 0, 0]),
    at(cyl(0.065, 0.065, 0.045, 7), COLOR.trunk, [0, 0.535, 0.025], [1, 1, 1], [0.6, 0, 0]),
  ]);
}

export function cabbageGeometry() {
  return merge([at(ball(0.15, 0), "#8fcb6b", [0, 0.1, 0], [1, 0.75, 1]), at(ball(0.2, 0), "#5aa04e", [0, 0.04, 0], [1, 0.4, 1])]);
}

export function coffeeGeometry() {
  return merge([
    at(ball(0.24, 0), "#2f6f3c", [0, 0.22, 0]),
    at(ball(0.15, 0), "#3f8547", [0.1, 0.38, 0.05]),
    at(ball(0.03, 0), COLOR.correction, [0.18, 0.3, 0.15]),
    at(ball(0.03, 0), COLOR.correction, [-0.05, 0.36, 0.2]),
  ]);
}

export function acaciaParts() {
  return [
    at(cyl(0.06, 0.12, 1, 6), COLOR.trunk, [0, 0.5, 0]),
    at(cyl(0.035, 0.06, 0.75, 5), COLOR.trunk, [0.22, 1.2, 0], [1, 1, 1], [0, 0, -0.65]),
    at(cyl(0.035, 0.06, 0.75, 5), COLOR.trunk, [-0.22, 1.2, 0.05], [1, 1, 1], [0.15, 0, 0.65]),
    at(ball(0.75), COLOR.leaf, [0.35, 1.55, 0], [1.15, 0.28, 1]),
    at(ball(0.6), "#4e9549", [-0.45, 1.62, 0.1], [1.15, 0.28, 1]),
    at(ball(0.45), "#5fa653", [0.02, 1.78, -0.1], [1.1, 0.3, 1]),
  ];
}

export function bananaParts() {
  const parts = [at(cyl(0.06, 0.1, 0.8, 6), "#86a352", [0, 0.4, 0])];
  for (let i = 0; i < 6; i++) {
    const g = leafGeometry(0.75, 0.17, 0.75, 4);
    g.rotateY((i * Math.PI) / 3 + 0.3);
    parts.push(paint(g, i % 2 ? "#4f9d4a" : "#6fbb58"));
  }
  return parts;
}

export function houseParts() {
  const gable = new THREE.Shape([new THREE.Vector2(-0.88, 0), new THREE.Vector2(0.88, 0), new THREE.Vector2(0, 0.7)]);
  const roof = new THREE.ExtrudeGeometry(gable, { depth: 2.4, bevelEnabled: false });
  roof.translate(0, 0, -1.2);
  roof.rotateY(Math.PI / 2);
  return [
    at(box(2, 0.85, 1.3), COLOR.wall, [0, 0.425, 0]),
    at(roof, COLOR.blue, [0, 0.82, 0]),
    at(box(0.34, 0.6, 0.05), COLOR.navy, [0.15, 0.3, 0.66]),
    at(box(0.34, 0.3, 0.05), "#7fb2ea", [0.68, 0.5, 0.66]),
    at(box(0.34, 0.3, 0.05), "#7fb2ea", [-0.45, 0.5, 0.66]),
    at(box(0.05, 0.3, 0.4), "#7fb2ea", [1.01, 0.5, 0]),
    at(box(2.2, 0.06, 1.9), "#d9c6a5", [0, 0.03, 0.15]),
  ];
}

export function personGeometry() {
  return merge([
    at(cyl(0.05, 0.05, 0.24, 6), COLOR.navy, [0.06, 0.12, 0]),
    at(cyl(0.05, 0.05, 0.24, 6), COLOR.navy, [-0.06, 0.12, 0]),
    at(cyl(0.09, 0.13, 0.32, 8), COLOR.blue, [0, 0.4, 0]),
    at(cyl(0.032, 0.032, 0.24, 6), COLOR.skin, [0.12, 0.43, 0.09], [1, 1, 1], [-1.1, 0, 0]),
    at(cyl(0.032, 0.032, 0.24, 6), COLOR.skin, [-0.13, 0.4, 0.02], [1, 1, 1], [-0.2, 0, 0]),
    at(box(0.08, 0.13, 0.02), COLOR.white, [0.12, 0.5, 0.21], [1, 1, 1], [-0.5, 0, 0]),
    at(ball(0.095), COLOR.skin, [0, 0.66, 0]),
    at(cyl(0.18, 0.18, 0.02, 12), COLOR.straw, [0, 0.72, 0]),
    at(cyl(0.07, 0.1, 0.09, 10), COLOR.straw, [0, 0.77, 0]),
  ]);
}

export function pinGeometry(color: string) {
  return merge([
    at(new THREE.ConeGeometry(0.19, 0.42, 14), color, [0, 0.21, 0], [1, 1, 1], [Math.PI, 0, 0]),
    at(ball(0.25, 2), color, [0, 0.5, 0]),
    at(ball(0.14), COLOR.white, [0.08, 0.53, 0.14]),
  ]);
}

export function cloudGeometry() {
  return merge([
    paint(ball(0.7), COLOR.white),
    at(ball(0.5), COLOR.white, [0.75, -0.1, 0.1]),
    at(ball(0.45), COLOR.white, [-0.7, -0.12, 0]),
    at(ball(0.4), COLOR.white, [0.15, -0.1, 0.5]),
  ]);
}

/** A snow-capped mountain standing on y = 0. */
export function mountainGeometry() {
  const cone = new THREE.ConeGeometry(2.5, 3.9, 9, 5);
  const pos = cone.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    // The cone has doubled points along its seam, so shift by angle to keep it closed.
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    const k = 1 + 0.14 * Math.sin(a * 3 + pos.getY(i) * 2) * (r / 2.5);
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
  }
  const g = paint(cone, COLOR.mountain);
  g.computeVertexNormals();
  const p = g.getAttribute("position");
  const c = g.getAttribute("color");
  const snow = new THREE.Color(COLOR.white);
  const rock = new THREE.Color(COLOR.mountain);
  const forest = new THREE.Color("#5f8a56");
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const tone = y > 0.85 ? snow : y > -0.9 ? rock : forest;
    for (let k = 0; k < 3; k++) c.setXYZ(i + k, tone.r, tone.g, tone.b);
  }
  g.translate(0, 1.95, 0);
  return g;
}

/** A round marker with a letter, for the soil nutrients. */
export function letterSprite(letter: string, color: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(64, 64, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLOR.white;
    ctx.font = "700 72px Inter, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(letter, 64, 68);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
}
