#!/usr/bin/env node
// Enforces the non-negotiable rules that can be checked mechanically:
// no emoji, no browser alert/confirm/prompt, no heavy shadows, gradients and
// blur only in the central glass style files (D-051), and identical i18n keys
// in every language file.
// Usage (from the repo root): node scripts/check-rules.mjs
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const skipDirs = new Set(["node_modules", ".next", ".git", ".expo", "dist", "build", "out"]);
const textExt = new Set([".ts", ".tsx", ".js", ".mjs", ".css", ".json", ".md", ".sql", ".sh", ".html"]);
// Generated files that are allowed to contain these words in comments.
const skipFiles = new Set(["scripts/check-rules.mjs", "web/package-lock.json"]);

// The glass look (D-051) is defined once in these files; everywhere else uses
// their tokens and classes, so gradients and blur stay out of components.
const glassFiles = new Set(["web/src/app/globals.css", "mobile/src/components/glass.tsx", "mobile/src/theme.ts"]);
const glassRules = new Set(["gradient", "blur"]);

const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{1F1E6}-\u{1F1FF}]/u;
const codeRules = [
  { name: "gradient", re: /(linear|radial|conic)-gradient|bg-gradient-|from-\[|bg-linear-|bg-radial-|bg-conic-/ },
  { name: "blur", re: /backdrop-blur|backdrop-filter|filter:\s*blur|\bblur-(xs|sm|md|lg|xl)/ },
  { name: "heavy shadow", re: /\bshadow-(md|lg|xl|2xl)\b/ },
  { name: "browser dialog", re: /\b(window\.)?(alert|confirm|prompt)\(/ },
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skipDirs.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (textExt.has(extname(name))) yield p;
  }
}

const problems = [];
for (const file of walk(root)) {
  const rel = relative(root, file).replaceAll("\\", "/");
  if (skipFiles.has(rel)) continue;
  const lines = readFileSync(file, "utf8").split("\n");
  const isCode = /\.(tsx?|css|mjs|js)$/.test(rel);
  lines.forEach((line, i) => {
    if (emoji.test(line)) problems.push(`${rel}:${i + 1} emoji`);
    if (isCode)
      for (const r of codeRules) {
        if (glassFiles.has(rel) && glassRules.has(r.name)) continue;
        if (r.re.test(line)) problems.push(`${rel}:${i + 1} ${r.name}`);
      }
  });
}

// i18n parity
const msgDir = join(root, "web/src/messages");
const keys = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
const files = readdirSync(msgDir).filter((f) => f.endsWith(".json"));
const sets = Object.fromEntries(files.map((f) => [f, new Set(keys(JSON.parse(readFileSync(join(msgDir, f), "utf8"))))]));
const base = sets["en.json"];
for (const [f, s] of Object.entries(sets)) {
  for (const k of base) if (!s.has(k)) problems.push(`web/src/messages/${f} missing key ${k}`);
  for (const k of s) if (!base.has(k)) problems.push(`web/src/messages/${f} extra key ${k}`);
}

// Shared modules: the Android copies must match the web source.
const { SHARED, header } = await import("./sync-shared.mjs");
for (const [src, dest] of SHARED) {
  let copy = "";
  try { copy = readFileSync(join(root, dest), "utf8"); } catch { problems.push(`${dest} missing (run node scripts/sync-shared.mjs)`); continue; }
  if (copy !== header(src) + readFileSync(join(root, src), "utf8")) problems.push(`${dest} differs from ${src} (run node scripts/sync-shared.mjs)`);
}

// Android messages must have the same keys in every language.
const mobileMsgDir = join(root, "mobile/src/i18n");
try {
  const mFiles = readdirSync(mobileMsgDir).filter((f) => f.endsWith(".json"));
  const mSets = Object.fromEntries(mFiles.map((f) => [f, new Set(keys(JSON.parse(readFileSync(join(mobileMsgDir, f), "utf8"))))]));
  for (const [f, s] of Object.entries(mSets)) {
    for (const k of mSets["en.json"] ?? []) if (!s.has(k)) problems.push(`mobile/src/i18n/${f} missing key ${k}`);
    for (const k of s) if (!mSets["en.json"]?.has(k)) problems.push(`mobile/src/i18n/${f} extra key ${k}`);
  }
} catch { /* no mobile messages yet */ }

if (problems.length) {
  console.error(`Rule check failed (${problems.length}):\n` + problems.join("\n"));
  process.exit(1);
}
console.log(`Rule check passed: ${base.size} i18n keys in ${files.length} languages, no emoji, heavy shadows, browser dialogs, or gradients and blur outside the glass style files.`);
