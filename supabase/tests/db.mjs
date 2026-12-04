// Starts a throwaway Postgres 17 with the Supabase stub, all migrations and
// seeds applied, runs fn(client, helpers), then removes everything.
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

export const here = dirname(fileURLToPath(import.meta.url));
export const root = join(here, "..");

export const sqlFiles = (dir, filter = () => true) =>
  readdirSync(dir).filter((f) => f.endsWith(".sql") && filter(f)).sort().map((f) => join(dir, f));

export async function withDatabase(fn, { port = 54329 } = {}) {
  const dataDir = join(here, `.data-${port}`);
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: "postgres", password: "postgres", port, persistent: false, onLog: () => {} });
  try {
    await pg.initialise();
    await pg.start();
    await pg.createDatabase("hyalotech_test");
    const client = pg.getPgClient("hyalotech_test");
    await client.connect();
    const run = async (file) => {
      try {
        await client.query(readFileSync(file, "utf8"));
      } catch (e) {
        throw new Error(`${file.replace(root, "")}: ${e.message}${e.where ? `\n  at ${e.where}` : ""}`);
      }
    };
    await run(join(here, "supabase-stub.sql"));
    for (const f of sqlFiles(join(root, "migrations"))) await run(f);
    for (const f of sqlFiles(join(root, "seed"))) await run(f);
    try {
      return await fn(client, { run });
    } finally {
      await client.end();
    }
  } finally {
    await pg.stop().catch(() => {});
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  }
}
