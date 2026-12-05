// Apply migrations or load seeds without psql (same behaviour as
// scripts/db-migrate.sh and scripts/db-seed.sh).
//   npm run migrate              apply new files in migrations/, in order
//   npm run seed                 load seed/*.sql (idempotent)
//   npm run seed -- --demo       also load seed/demo/*.sql (never in production)
// Needs DATABASE_URL. Add ?sslmode=require to it if the server requires SSL.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const [command, flag] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL first.");
  process.exit(1);
}

const sqlFiles = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => ({ name: f, path: join(dir, f) }));

const client = new pg.Client({ connectionString: url });
await client.connect();

/** Runs one file in a single transaction, like psql --single-transaction. */
async function runFile(path, after) {
  await client.query("begin");
  try {
    await client.query(readFileSync(path, "utf8"));
    if (after) await after();
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
}

try {
  if (command === "migrate") {
    await client.query("create table if not exists public.schema_migrations (version text primary key, applied_at timestamptz not null default now())");
    const done = new Set((await client.query("select version from public.schema_migrations")).rows.map((r) => r.version));
    for (const f of sqlFiles(join(root, "migrations"))) {
      if (done.has(f.name)) {
        console.log(`skip  ${f.name}`);
        continue;
      }
      console.log(`apply ${f.name}`);
      await runFile(f.path, () => client.query("insert into public.schema_migrations (version) values ($1)", [f.name]));
    }
    console.log("Migrations up to date.");
  } else if (command === "seed") {
    const files = sqlFiles(join(root, "seed"));
    if (flag === "--demo") files.push(...sqlFiles(join(root, "seed", "demo")));
    for (const f of files) {
      console.log(`seed  ${f.name}`);
      await runFile(f.path);
    }
    console.log("Seed complete.");
  } else {
    console.error("Usage: node scripts/db.mjs migrate | seed [--demo]");
    process.exitCode = 1;
  }
} catch (e) {
  console.error(`\nFailed: ${e.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
