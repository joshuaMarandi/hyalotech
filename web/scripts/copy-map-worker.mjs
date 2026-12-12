// Copies MapLibre's worker into public/ so the browser can load it.
// The bundler does not include it: MapLibre builds the worker URL at run
// time, next to its own file, which only exists in node_modules.
// Runs before `next dev` and `next build` (predev, prebuild).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(dirname(require.resolve("maplibre-gl/package.json")), "dist", "maplibre-gl-worker.mjs");
const dest = join(web, "public", "vendor", "maplibre-gl-worker.mjs");
mkdirSync(dirname(dest), { recursive: true });
copyFileSync(src, dest);
console.log("Map worker copied to public/vendor.");
