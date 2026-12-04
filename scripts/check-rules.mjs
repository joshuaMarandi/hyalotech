#!/usr/bin/env node
// Enforces the non-negotiable rules that can be checked mechanically:
// no emoji, no gradients, no blur, no browser alert/confirm/prompt,
// and identical i18n keys in every language file.
// Usage (from the repo root): node scripts/check-rules.mjs
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const skipDirs = new Set(["node_modules", ".next", ".git", ".expo", "dist", "build", "out"]);
const textExt = new Set([".ts", ".tsx", ".js", ".mjs", ".css", ".json", ".md", ".sql", ".sh", ".html"]);
// Generated files that are allowed to contain these words in comments.
const skipFiles = new Set(["scripts/check-rules.mjs", "web/package-lock.json"]);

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
    if (isCode) for (const r of codeRules) if (r.re.test(line)) problems.push(`${rel}:${i + 1} ${r.name}`);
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

if (problems.length) {
  console.error(`Rule check failed (${problems.length}):\n` + problems.join("\n"));
  process.exit(1);
}
console.log(`Rule check passed: ${base.size} i18n keys in ${files.length} languages, no emoji, gradients, blur, heavy shadows or browser dialogs.`);
