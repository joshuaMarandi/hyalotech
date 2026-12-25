// Apply migrations or load seeds without psql (same behaviour as
// scripts/db-migrate.sh and scripts/db-seed.sh).
//   npm run migrate              apply new files in migrations/, in order
//   npm run migrate -- --status  list applied and waiting files, change nothing
//   npm run migrate -- --baseline 0024_reports.sql
//                                record every file up to and including that one
//                                as applied, without running them (once, for a
//                                database whose migrations were run by hand)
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

let client;
try {
  client = new pg.Client({ connectionString: url });
  await client.connect();
} catch (e) {
  // Never print the address: it holds the password.
  console.error(
    e.code === "ERR_INVALID_URL"
      ? "DATABASE_URL is not a valid address. Check the port is a number and that @ : / # ? in the password are written as %40 %3A %2F %23 %3F."
      : `Could not connect to the database: ${e.message}`,
  );
  process.exit(1);
}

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
    // One migration run at a time, even if two deploys start together.
    await client.query("select pg_advisory_lock(7342001)");
    await client.query("create table if not exists public.schema_migrations (version text primary key, applied_at timestamptz not null default now())");
    const files = sqlFiles(join(root, "migrations"));
    const done = new Set((await client.query("select version from public.schema_migrations")).rows.map((r) => r.version));

    if (flag === "--baseline") {
      const upTo = process.argv[4];
      const idx = files.findIndex((f) => f.name === upTo);
      if (idx < 0) throw new Error(`No migration named ${upTo}. Give the full file name, e.g. 0024_reports.sql.`);
      for (const f of files.slice(0, idx + 1)) {
        if (done.has(f.name)) continue;
        await client.query("insert into public.schema_migrations (version) values ($1)", [f.name]);
        console.log(`mark  ${f.name}`);
      }
      console.log(`Recorded everything up to ${upTo} as applied. Nothing was run.`);
    } else {
      const waiting = files.filter((f) => !done.has(f.name));
      // Tables exist but nothing is recorded: the migrations were run by hand.
      // Running them again would fail half way, so stop and explain instead.
      const hasData = (await client.query("select to_regclass('public.farmers') is not null as yes")).rows[0].yes;
      if (done.size === 0 && hasData) {
        throw new Error(
          "This database already has Hyalotech tables, but no record of which migrations were applied " +
            "(they were probably run by hand in the SQL editor). Record the last one you ran, once:\n" +
            "  npm run migrate -- --baseline <last-file-you-ran>.sql\n" +
            "then deploy again.",
        );
      }
      if (flag === "--status") {
        for (const f of files) console.log(`${done.has(f.name) ? "done " : "WAIT "} ${f.name}`);
        console.log(waiting.length ? `${waiting.length} waiting.` : "Nothing waiting.");
      } else {
        for (const f of waiting) {
          console.log(`apply ${f.name}`);
          try {
            await runFile(f.path, () => client.query("insert into public.schema_migrations (version) values ($1)", [f.name]));
          } catch (e) {
            throw new Error(`${f.name} was not applied (nothing from it was kept): ${e.message}`);
          }
        }
        console.log(waiting.length ? `Applied ${waiting.length} migration(s).` : "Migrations up to date.");
      }
    }
  } else if (command === "seed") {
    const files = sqlFiles(join(root, "seed"));
    if (flag === "--demo") files.push(...sqlFiles(join(root, "seed", "demo")));
    for (const f of files) {
      console.log(`seed  ${f.name}`);
      await runFile(f.path);
    }
    console.log("Seed complete.");
  } else {
    console.error("Usage: node scripts/db.mjs migrate [--status | --baseline <file>] | seed [--demo]");
    process.exitCode = 1;
  }
} catch (e) {
  console.error(`\nFailed: ${e.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
