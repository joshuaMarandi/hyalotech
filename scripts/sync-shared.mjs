#!/usr/bin/env node
// Copies the dependency-free modules shared by web and Android into the app.
// The web copy is the source; scripts/check-rules.mjs fails if they differ.
// Usage (repo root): node scripts/sync-shared.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
export const SHARED = [
  ["web/src/lib/survey/logic.ts", "mobile/src/lib/shared/survey-logic.ts"],
  ["web/src/lib/sync/contract.ts", "mobile/src/lib/shared/sync-contract.ts"],
  ["web/src/lib/soil/engine.ts", "mobile/src/lib/shared/soil-engine.ts"],
  ["web/src/lib/locations/tz-api.ts", "mobile/src/lib/shared/tz-api.ts"],
];
export const header = (src) => `// GENERATED from ${src} by scripts/sync-shared.mjs. Do not edit here.\n`;

if (process.argv[1] && process.argv[1].endsWith("sync-shared.mjs")) {
  for (const [src, dest] of SHARED) {
    const out = join(root, dest);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, header(src) + readFileSync(join(root, src), "utf8"));
    console.log(`copied ${src} -> ${dest}`);
  }
}
