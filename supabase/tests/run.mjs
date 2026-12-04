// Applies the stub, every migration and seed to a throwaway Postgres 17, then
// runs tests/*.test.sql. Each test file runs in a transaction that is rolled
// back. Assertions raise exceptions; "ok" notices are counted.
// Usage: cd supabase && npm install && npm test
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const dataDir = join(here, ".data");
const sqlFiles = (dir, filter = () => true) =>
  readdirSync(dir).filter((f) => f.endsWith(".sql") && filter(f)).sort().map((f) => join(dir, f));

rmSync(dataDir, { recursive: true, force: true });
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: "postgres", password: "postgres", port: 54329, persistent: false, onLog: () => {} });

let failed = 0;
let passed = 0;
try {
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("hyalotech_test");
  const client = pg.getPgClient("hyalotech_test");
  await client.connect();

  const notices = [];
  client.on("notice", (n) => notices.push(n.message));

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
  console.log("Migrations and seeds applied.");

  await run(join(here, "helpers.sql"));
  for (const f of sqlFiles(here, (n) => n.endsWith(".test.sql"))) {
    notices.length = 0;
    const name = f.replace(here, "").slice(1);
    try {
      await client.query("begin");
      await client.query(readFileSync(f, "utf8"));
      await client.query("rollback");
      const oks = notices.filter((m) => m.startsWith("ok "));
      passed += oks.length;
      console.log(`PASS ${name} (${oks.length} assertions)`);
    } catch (e) {
      await client.query("rollback").catch(() => {});
      failed++;
      console.log(`FAIL ${name}\n  ${e.message}${e.where ? `\n  at ${e.where}` : ""}`);
    }
  }
  // The demo seed must keep applying cleanly as the schema evolves.
  try {
    await client.query("begin");
    for (const f of sqlFiles(join(root, "seed", "demo"))) await run(f);
    const { rows } = await client.query(
      "select (select count(*) from public.farmers)::int as farmers, (select count(*) from public.farm_plots)::int as farms, (select round(avg(abs(boundary_area_ha - size_ha) / size_ha) * 100, 2) from public.farm_plots)::float as area_error_pct");
    await client.query("rollback");
    console.log(`PASS demo seed (${rows[0].farmers} farmers, ${rows[0].farms} farms, boundary area within ${rows[0].area_error_pct}% of size)`);
  } catch (e) {
    await client.query("rollback").catch(() => {});
    failed++;
    console.log(`FAIL demo seed
  ${e.message}`);
  }
  await client.end();
} catch (e) {
  failed++;
  console.error(e.message);
} finally {
  await pg.stop().catch(() => {});
  rmSync(dataDir, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} test file(s) failed, ${passed} assertions passed.` : `\nAll tests passed: ${passed} assertions.`);
process.exitCode = failed ? 1 : 0;
